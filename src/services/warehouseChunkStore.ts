/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared Firestore Chunk & Daily-Bucket Storage Adapter
 * Used by Coil (`tmt-wms-coil`), RM (`tmt-wms-rm`), and Slit (`tmt-wms-slit`)
 * to keep 3,500-row bulk imports and 110-employee concurrent usage well within
 * Firestore Spark Standard Edition free-tier quotas (50k Reads / 20k Writes / day).
 */

import {
  Firestore,
  collection,
  deleteField,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  where,
  writeBatch,
  Query,
  DocumentData,
} from "firebase/firestore";
import {
  DailyBucketDoc,
  IdentifiableRecord,
  STOCK_HASH_PARTITION_COUNT,
  StockChunkDoc,
  buildDailyBucketDocId,
  buildDirtyStockChunkUpdates,
  extractDateYmdFromTimestamp,
  hashRecordIdToPartition,
  packRecordsIntoStockChunks,
  unpackAndMergeDailyBuckets,
  unpackAndMergeStockChunks,
} from "../utils/warehouseChunkEngine";

/**
 * Writes a full snapshot of stock records into deterministic hash-partitioned chunks
 * (`{prefix}_p00_s01` .. `{prefix}_p15_s01`), keeping bulk SAP uploads at ~16 writes
 * instead of 3,500 writes. Also removes any obsolete surplus chunks if chunk count shrank.
 */
export async function writeFullStockChunksToFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  prefix: string;
  records: T[];
  deletedIds?: Record<string, string>;
  partitionCount?: number;
}): Promise<{ chunkCount: number }> {
  const {
    db,
    collectionName,
    prefix,
    records,
    deletedIds,
    partitionCount = STOCK_HASH_PARTITION_COUNT,
  } = params;

  const chunks = packRecordsIntoStockChunks(prefix, records, {
    partitionCount,
    deletedIds,
  });

  const activeIds = new Set<string>(chunks.map((c) => c.id));
  const CHUNK_BATCH_LIMIT = 8; // Keep total batch payload safely under Firestore's 10 MiB writeBatch limit

  for (let i = 0; i < chunks.length; i += CHUNK_BATCH_LIMIT) {
    const slice = chunks.slice(i, i + CHUNK_BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const chunk of slice) {
      batch.set(doc(db, collectionName, chunk.id), chunk);
    }
    await batch.commit();
  }

  // Prune any surplus chunks (e.g. if an overflow s02 shard is no longer needed)
  try {
    const existingSnap = await getDocs(collection(db, collectionName));
    const surplus = existingSnap.docs.filter((d) => !activeIds.has(d.id));
    for (let i = 0; i < surplus.length; i += 350) {
      const delBatch = writeBatch(db);
      surplus.slice(i, i + 350).forEach((d) => delBatch.delete(d.ref));
      await delBatch.commit();
    }
  } catch {
    // Non-fatal; active chunks already hold latest authoritative state
  }

  return { chunkCount: chunks.length };
}

/**
 * Incrementally upserts and/or tombstone-deletes specific stock records in their
 * deterministic hash-partitioned chunk documents using Firestore merge semantics.
 * Updating 1 record touches ONLY 1 chunk document (1 write, 0 reads).
 */
export async function upsertDirtyStockChunksInFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  prefix: string;
  upserts?: T[];
  deleteIds?: string[];
  partitionCount?: number;
}): Promise<number> {
  const {
    db,
    collectionName,
    prefix,
    upserts = [],
    deleteIds = [],
    partitionCount = STOCK_HASH_PARTITION_COUNT,
  } = params;

  const dirtyChunks = buildDirtyStockChunkUpdates(prefix, upserts, deleteIds, {
    partitionCount,
  });
  if (dirtyChunks.length === 0) return 0;

  const CHUNK_BATCH_LIMIT = 10;
  for (let i = 0; i < dirtyChunks.length; i += CHUNK_BATCH_LIMIT) {
    const slice = dirtyChunks.slice(i, i + CHUNK_BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const entry of slice) {
      const itemsPatch: Record<string, unknown> = { ...entry.itemsToSet };
      const deletedPatch: Record<string, unknown> = {};

      for (const delId of entry.idsToDelete) {
        itemsPatch[delId] = deleteField();
        deletedPatch[delId] = entry.updatedAt;
      }

      // Clear tombstones for any re-inserted IDs so they reappear cleanly
      for (const upsertId of Object.keys(entry.itemsToSet)) {
        deletedPatch[upsertId] = deleteField();
      }

      const payload: Record<string, unknown> = {
        id: entry.docId,
        bucketIndex: entry.bucketIndex,
        shardIndex: entry.shardIndex,
        items: itemsPatch,
        updatedAt: entry.updatedAt,
      };
      if (Object.keys(deletedPatch).length > 0) {
        payload.deletedIds = deletedPatch;
      }

      batch.set(doc(db, collectionName, entry.docId), payload, { merge: true });
    }
    await batch.commit();
  }

  return dirtyChunks.length;
}

/**
 * Reads all stock chunk documents from Firestore and unpacks them into a flat array.
 */
export async function fetchStockChunksFromFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  forceServer?: boolean;
}): Promise<T[]> {
  const colRef = collection(params.db, params.collectionName);
  const snap = params.forceServer
    ? await getDocsFromServer(colRef).catch(() => getDocs(colRef))
    : await getDocs(colRef);

  const chunks: Array<Partial<StockChunkDoc<T>>> = [];
  snap.forEach((d) => chunks.push(d.data() as Partial<StockChunkDoc<T>>));
  return unpackAndMergeStockChunks<T>(chunks);
}

/**
 * Subscribes to stock chunk documents in real time (~16 docs instead of 3,500 docs).
 */
export function subscribeStockChunksFromFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  onData: (records: T[]) => void;
  onError?: (err: unknown) => void;
}): () => void {
  const colRef = collection(params.db, params.collectionName);
  return onSnapshot(
    colRef,
    (snap) => {
      const chunks: Array<Partial<StockChunkDoc<T>>> = [];
      snap.forEach((d) => chunks.push(d.data() as Partial<StockChunkDoc<T>>));
      params.onData(unpackAndMergeStockChunks<T>(chunks));
    },
    (error) => {
      params.onError?.(error);
    }
  );
}

// ============================================================================
// Hash-Sharded Daily Buckets (Single-field dateYmd query -> ZERO composite index!)
// ============================================================================

/**
 * Upserts dated records into hash-sharded Daily Buckets (`{prefix}_{YYYY-MM-DD}_B01..B{N}`).
 * Distributing records across `shardsPerDay` (e.g. 4 for Coil/RM tx, 16 for high-volume Slit)
 * guarantees zero 1 MiB overflow even at 3,500+ rows/day while reducing writes/reads by 100x-200x.
 */
export async function upsertDailyBucketRecordsInFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  prefix: string;
  records: T[];
  getDateYmd: (rec: T) => string;
  shardsPerDay?: number;
}): Promise<number> {
  const {
    db,
    collectionName,
    prefix,
    records,
    getDateYmd,
    shardsPerDay = 4,
  } = params;

  if (records.length === 0) return 0;

  const nowIso = new Date().toISOString();
  const grouped = new Map<
    string,
    {
      docId: string;
      dateYmd: string;
      monthKey: string;
      shardIndex: number;
      items: Record<string, T>;
      clearTombstones: Record<string, unknown>;
    }
  >();

  for (const rec of records) {
    if (!rec || !rec.id) continue;
    const dateYmd = extractDateYmdFromTimestamp(getDateYmd(rec));
    const monthKey = dateYmd.slice(0, 7);
    const shardIndex = hashRecordIdToPartition(rec.id, shardsPerDay) + 1;
    const docId = buildDailyBucketDocId(prefix, dateYmd, shardIndex);

    let bucket = grouped.get(docId);
    if (!bucket) {
      bucket = {
        docId,
        dateYmd,
        monthKey,
        shardIndex,
        items: {},
        clearTombstones: {},
      };
      grouped.set(docId, bucket);
    }
    bucket.items[rec.id] = rec;
    bucket.clearTombstones[rec.id] = deleteField();
  }

  const entries = Array.from(grouped.values());
  const BATCH_LIMIT = 10;
  for (let i = 0; i < entries.length; i += BATCH_LIMIT) {
    const slice = entries.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const entry of slice) {
      batch.set(
        doc(db, collectionName, entry.docId),
        {
          id: entry.docId,
          dateYmd: entry.dateYmd,
          monthKey: entry.monthKey,
          shardIndex: entry.shardIndex,
          items: entry.items,
          deletedIds: entry.clearTombstones,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }
    await batch.commit();
  }

  return entries.length;
}

/**
 * Tombstone-deletes specific record IDs from Daily Buckets (either knowing their dateYmd
 * or scanning matching bucket docs cleanly).
 */
export async function deleteDailyBucketRecordsInFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  prefix: string;
  targets: Array<{ id: string; dateYmd?: string }>;
  shardsPerDay?: number;
}): Promise<number> {
  const {
    db,
    collectionName,
    prefix,
    targets,
    shardsPerDay = 4,
  } = params;

  if (targets.length === 0) return 0;

  const nowIso = new Date().toISOString();
  const byBucketDocId = new Map<
    string,
    { dateYmd: string; shardIndex: number; ids: Set<string> }
  >();
  const unknownDateIds = new Set<string>();

  for (const t of targets) {
    const cleanId = String(t.id || "").trim();
    if (!cleanId) continue;
    if (t.dateYmd && /^\d{4}-\d{2}-\d{2}/.test(t.dateYmd)) {
      const dateYmd = t.dateYmd.slice(0, 10);
      const shardIndex = hashRecordIdToPartition(cleanId, shardsPerDay) + 1;
      const docId = buildDailyBucketDocId(prefix, dateYmd, shardIndex);
      let entry = byBucketDocId.get(docId);
      if (!entry) {
        entry = { dateYmd, shardIndex, ids: new Set<string>() };
        byBucketDocId.set(docId, entry);
      }
      entry.ids.add(cleanId);
    } else {
      unknownDateIds.add(cleanId);
    }
  }

  // If any target lacks a known dateYmd, locate its bucket once via collection read
  if (unknownDateIds.size > 0) {
    const snap = await getDocs(collection(db, collectionName));
    snap.forEach((d) => {
      const data = d.data() as Partial<DailyBucketDoc<T>>;
      const items = data?.items;
      if (!items || typeof items !== "object") return;
      for (const id of unknownDateIds) {
        if (id in items) {
          const dateYmd = String(data.dateYmd || extractDateYmdFromTimestamp());
          const shardIndex = Number(data.shardIndex) || 1;
          let entry = byBucketDocId.get(d.id);
          if (!entry) {
            entry = { dateYmd, shardIndex, ids: new Set<string>() };
            byBucketDocId.set(d.id, entry);
          }
          entry.ids.add(id);
        }
      }
    });
  }

  const entries = Array.from(byBucketDocId.entries());
  for (let i = 0; i < entries.length; i += 20) {
    const slice = entries.slice(i, i + 20);
    const batch = writeBatch(db);
    for (const [docId, entry] of slice) {
      const itemsPatch: Record<string, unknown> = {};
      const deletedPatch: Record<string, string> = {};
      for (const id of entry.ids) {
        itemsPatch[id] = deleteField();
        deletedPatch[id] = nowIso;
      }
      batch.set(
        doc(db, collectionName, docId),
        {
          id: docId,
          dateYmd: entry.dateYmd,
          monthKey: entry.dateYmd.slice(0, 7),
          shardIndex: entry.shardIndex,
          items: itemsPatch,
          deletedIds: deletedPatch,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }
    await batch.commit();
  }

  return entries.length;
}

/**
 * Builds a single-field Firestore query over a Daily Bucket collection (ZERO composite index required).
 */
export function buildDailyBucketQuery(params: {
  db: Firestore;
  collectionName: string;
  startDate?: string;
  endDate?: string;
}): Query<DocumentData> {
  const colRef = collection(params.db, params.collectionName);
  const startD = params.startDate?.trim().slice(0, 10);
  const endD = params.endDate?.trim().slice(0, 10);

  if (startD && endD) {
    return query(colRef, where("dateYmd", ">=", startD), where("dateYmd", "<=", endD));
  }
  if (startD) {
    return query(colRef, where("dateYmd", ">=", startD));
  }
  if (endD) {
    return query(colRef, where("dateYmd", "<=", endD));
  }
  return colRef;
}

/**
 * Fetches Daily Bucket documents for a date range (or all) and unpacks them into flat records.
 */
export async function fetchDailyBucketsFromFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  startDate?: string;
  endDate?: string;
  getDateYmd?: (rec: T) => string;
  forceServer?: boolean;
}): Promise<T[]> {
  const targetQuery = buildDailyBucketQuery({
    db: params.db,
    collectionName: params.collectionName,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  const snap = params.forceServer
    ? await getDocsFromServer(targetQuery).catch(() => getDocs(targetQuery))
    : await getDocs(targetQuery);

  const buckets: Array<Partial<DailyBucketDoc<T>>> = [];
  snap.forEach((d) => buckets.push(d.data() as Partial<DailyBucketDoc<T>>));
  return unpackAndMergeDailyBuckets<T>(buckets, [], {
    startDate: params.startDate,
    endDate: params.endDate,
    getDateYmd: params.getDateYmd,
  });
}

/**
 * Subscribes to Daily Bucket documents for a date range (or all) in real time.
 */
export function subscribeDailyBucketsFromFirestore<T extends IdentifiableRecord>(params: {
  db: Firestore;
  collectionName: string;
  startDate?: string;
  endDate?: string;
  getDateYmd?: (rec: T) => string;
  onData: (records: T[]) => void;
  onError?: (err: unknown) => void;
}): () => void {
  const targetQuery = buildDailyBucketQuery({
    db: params.db,
    collectionName: params.collectionName,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  return onSnapshot(
    targetQuery,
    (snap) => {
      const buckets: Array<Partial<DailyBucketDoc<T>>> = [];
      snap.forEach((d) => buckets.push(d.data() as Partial<DailyBucketDoc<T>>));
      params.onData(
        unpackAndMergeDailyBuckets<T>(buckets, [], {
          startDate: params.startDate,
          endDate: params.endDate,
          getDateYmd: params.getDateYmd,
        })
      );
    },
    (error) => {
      params.onError?.(error);
    }
  );
}
