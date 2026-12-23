/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure Chunking & Daily Bucket Engine for Warehouse Stock & Transactions
 * (Coil, RM Steel Sheet, and Slit Film)
 *
 * Designed for Firestore Spark Free Tier (Standard edition):
 * - 1 document read/write costs 1 unit regardless of document size (up to 1 MiB).
 * - Packing 3,500 stock rows into 16 deterministic hash-partitioned chunks reduces
 *   both SAP upload writes and full-stock reads by >200x (~16 ops vs 3,500 ops).
 * - Single-item scan / relocate / issue / return writes ONLY 1 dirty chunk document
 *   using merge semantics (0 extra reads, 1 write).
 * - Transactions & Slit inbound/outbound are packed into single-field-indexed
 *   Daily Bucket shards (`YYYY-MM-DD_B01`) requiring ZERO composite Firestore indexes.
 */

export const STOCK_HASH_PARTITION_COUNT = 16;
export const STOCK_CHUNK_MAX_ITEMS = 320;
export const STOCK_CHUNK_MAX_BYTES = 620_000; // Safe margin below Firestore's 1,048,576 byte limit

export const DAILY_BUCKET_MAX_ITEMS = 250;
export const DAILY_BUCKET_MAX_BYTES = 620_000;

export interface IdentifiableRecord {
  id: string;
  updatedAt?: string;
}

export interface StockChunkDoc<T extends IdentifiableRecord> {
  id: string;
  bucketIndex: number;
  shardIndex: number;
  itemCount: number;
  approxBytes: number;
  items: Record<string, T>;
  deletedIds?: Record<string, string>;
  updatedAt: string;
}

export interface DailyBucketDoc<T extends IdentifiableRecord> {
  id: string;
  dateYmd: string;
  monthKey: string;
  shardIndex: number;
  itemCount: number;
  approxBytes: number;
  items: Record<string, T>;
  deletedIds?: Record<string, string>;
  updatedAt: string;
}

/**
 * Fast, deterministic FNV-1a 32-bit hash for mapping record IDs to stable stock partitions.
 */
export function hashRecordIdToPartition(
  recordId: string,
  partitionCount = STOCK_HASH_PARTITION_COUNT
): number {
  const safeCount = Math.max(1, Math.floor(partitionCount));
  const str = String(recordId || "").trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % safeCount;
}

/**
 * Estimates UTF-8 JSON byte size quickly (works identically in browser & Node.js).
 */
export function estimateJsonBytes(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    if (!json) return 0;
    // Fast conservative estimate for ASCII + Thai UTF-8 (3 bytes per non-ASCII char)
    let bytes = 0;
    for (let i = 0; i < json.length; i += 1) {
      const code = json.charCodeAt(i);
      bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
    }
    return bytes;
  } catch {
    return 0;
  }
}

/**
 * Formats deterministic Stock Chunk document ID (strictly matching `^[a-zA-Z0-9_\-]+$`).
 */
export function buildStockChunkDocId(
  prefix: string,
  bucketIndex: number,
  shardIndex = 1
): string {
  const cleanPrefix = String(prefix || "stk").replace(/[^a-zA-Z0-9_-]/g, "");
  const bStr = String(Math.max(0, bucketIndex)).padStart(2, "0");
  const sStr = String(Math.max(1, shardIndex)).padStart(2, "0");
  return `${cleanPrefix}_p${bStr}_s${sStr}`;
}

/**
 * Resolves the primary stock chunk ID for a single record (used for O(1) single-item upserts).
 */
export function resolvePrimaryStockChunkId(
  prefix: string,
  recordId: string,
  partitionCount = STOCK_HASH_PARTITION_COUNT
): { docId: string; bucketIndex: number; shardIndex: number } {
  const bucketIndex = hashRecordIdToPartition(recordId, partitionCount);
  return {
    docId: buildStockChunkDocId(prefix, bucketIndex, 1),
    bucketIndex,
    shardIndex: 1,
  };
}

/**
 * Packs an array of stock records into hash-partitioned chunk documents,
 * automatically spilling to shard s02+ if any partition exceeds maxItems or maxBytes.
 */
export function packRecordsIntoStockChunks<T extends IdentifiableRecord>(
  prefix: string,
  records: T[],
  options?: {
    partitionCount?: number;
    maxItemsPerShard?: number;
    maxBytesPerShard?: number;
    deletedIds?: Record<string, string>;
    nowIso?: string;
  }
): StockChunkDoc<T>[] {
  const partitionCount = options?.partitionCount ?? STOCK_HASH_PARTITION_COUNT;
  const maxItems = options?.maxItemsPerShard ?? STOCK_CHUNK_MAX_ITEMS;
  const maxBytes = options?.maxBytesPerShard ?? STOCK_CHUNK_MAX_BYTES;
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const deletedMap = options?.deletedIds ?? {};

  const groupedByPartition = new Map<number, T[]>();
  const seenIds = new Set<string>();

  for (const rec of records) {
    if (!rec || !rec.id) continue;
    const id = String(rec.id).trim();
    if (!id || seenIds.has(id) || deletedMap[id]) continue;
    seenIds.add(id);
    const pIdx = hashRecordIdToPartition(id, partitionCount);
    const list = groupedByPartition.get(pIdx) || [];
    list.push(rec);
    groupedByPartition.set(pIdx, list);
  }

  // Group deletedIds by their natural partition so tombstones stay localized
  const deletedByPartition = new Map<number, Record<string, string>>();
  for (const [delId, delAt] of Object.entries(deletedMap)) {
    const cleanId = String(delId || "").trim();
    if (!cleanId) continue;
    const pIdx = hashRecordIdToPartition(cleanId, partitionCount);
    const bucketDels = deletedByPartition.get(pIdx) || {};
    bucketDels[cleanId] = delAt || nowIso;
    deletedByPartition.set(pIdx, bucketDels);
  }

  const allPartitions = new Set<number>([
    ...groupedByPartition.keys(),
    ...deletedByPartition.keys(),
  ]);

  const chunks: StockChunkDoc<T>[] = [];
  const sortedPartitions = Array.from(allPartitions).sort((a, b) => a - b);

  for (const pIdx of sortedPartitions) {
    const list = (groupedByPartition.get(pIdx) || []).sort((a, b) =>
      String(a.id).localeCompare(String(b.id))
    );
    const partDeletes = deletedByPartition.get(pIdx);

    if (list.length === 0 && partDeletes) {
      chunks.push({
        id: buildStockChunkDocId(prefix, pIdx, 1),
        bucketIndex: pIdx,
        shardIndex: 1,
        itemCount: 0,
        approxBytes: estimateJsonBytes(partDeletes) + 128,
        items: {},
        deletedIds: partDeletes,
        updatedAt: nowIso,
      });
      continue;
    }

    let shardIndex = 1;
    let currentItems: Record<string, T> = {};
    let currentCount = 0;
    let currentBytes = 256;

    const flushShard = () => {
      const docId = buildStockChunkDocId(prefix, pIdx, shardIndex);
      const chunkDoc: StockChunkDoc<T> = {
        id: docId,
        bucketIndex: pIdx,
        shardIndex,
        itemCount: currentCount,
        approxBytes: currentBytes,
        items: currentItems,
        updatedAt: nowIso,
      };
      if (shardIndex === 1 && partDeletes && Object.keys(partDeletes).length > 0) {
        chunkDoc.deletedIds = partDeletes;
      }
      chunks.push(chunkDoc);
      shardIndex += 1;
      currentItems = {};
      currentCount = 0;
      currentBytes = 256;
    };

    for (const rec of list) {
      const recBytes = estimateJsonBytes(rec) + rec.id.length + 16;
      if (
        currentCount > 0 &&
        (currentCount >= maxItems || currentBytes + recBytes > maxBytes)
      ) {
        flushShard();
      }
      currentItems[rec.id] = rec;
      currentCount += 1;
      currentBytes += recBytes;
    }

    if (currentCount > 0) {
      flushShard();
    }
  }

  return chunks;
}

/**
 * Unpacks stock chunk documents and merges optional legacy records,
 * respecting tombstone deletions and keeping the freshest `updatedAt` per ID.
 */
export function unpackAndMergeStockChunks<T extends IdentifiableRecord>(
  chunkDocs: Array<Partial<StockChunkDoc<T>>>,
  legacyRecords: T[] = []
): T[] {
  const deletedIds = new Map<string, string>();
  const merged = new Map<string, T>();

  // 1. Seed legacy records first (lower priority than chunks)
  for (const rec of legacyRecords) {
    if (!rec || !rec.id) continue;
    merged.set(rec.id, rec);
  }

  // 2. Collect all tombstones from chunks
  for (const chunk of chunkDocs) {
    if (chunk?.deletedIds && typeof chunk.deletedIds === "object") {
      for (const [id, ts] of Object.entries(chunk.deletedIds)) {
        const prev = deletedIds.get(id) || "";
        if (!prev || String(ts || "") > prev) {
          deletedIds.set(id, String(ts || "1"));
        }
      }
    }
  }

  // 3. Apply chunk items (higher priority than legacy; newer updatedAt wins across shards)
  for (const chunk of chunkDocs) {
    if (!chunk?.items || typeof chunk.items !== "object") continue;
    for (const [key, rec] of Object.entries(chunk.items)) {
      if (!rec || typeof rec !== "object") continue;
      const id = String(rec.id || key).trim();
      if (!id) continue;
      const delTs = deletedIds.get(id);
      const recTs = String(rec.updatedAt || "");
      // If a tombstone exists and is newer than (or equal to) this record, skip it
      if (delTs && (!recTs || delTs >= recTs)) {
        merged.delete(id);
        continue;
      }
      const existing = merged.get(id);
      if (!existing) {
        merged.set(id, { ...rec, id });
      } else {
        const prevTs = String(existing.updatedAt || "");
        if (!prevTs || recTs >= prevTs) {
          merged.set(id, { ...rec, id });
        }
      }
    }
  }

  // 4. Filter out any legacy records that were tombstoned in chunks
  for (const [delId, delTs] of deletedIds.entries()) {
    const existing = merged.get(delId);
    if (existing) {
      const recTs = String(existing.updatedAt || "");
      if (!recTs || delTs >= recTs) {
        merged.delete(delId);
      }
    }
  }

  return Array.from(merged.values());
}

/**
 * Computes which stock chunks actually changed when updating a subset of records,
 * returning ONLY the dirty partition chunks so partial updates write 1..K docs instead of all 16.
 */
export function buildDirtyStockChunkUpdates<T extends IdentifiableRecord>(
  prefix: string,
  upserts: T[],
  deleteIds: string[] = [],
  options?: {
    partitionCount?: number;
    nowIso?: string;
  }
): Array<{
  docId: string;
  bucketIndex: number;
  shardIndex: number;
  itemsToSet: Record<string, T>;
  idsToDelete: string[];
  updatedAt: string;
}> {
  const partitionCount = options?.partitionCount ?? STOCK_HASH_PARTITION_COUNT;
  const nowIso = options?.nowIso ?? new Date().toISOString();

  const byPartition = new Map<
    number,
    { itemsToSet: Record<string, T>; idsToDelete: Set<string> }
  >();

  const ensurePart = (pIdx: number) => {
    let entry = byPartition.get(pIdx);
    if (!entry) {
      entry = { itemsToSet: {}, idsToDelete: new Set<string>() };
      byPartition.set(pIdx, entry);
    }
    return entry;
  };

  for (const rec of upserts) {
    if (!rec || !rec.id) continue;
    const pIdx = hashRecordIdToPartition(rec.id, partitionCount);
    const entry = ensurePart(pIdx);
    entry.itemsToSet[rec.id] = rec;
    entry.idsToDelete.delete(rec.id);
  }

  for (const rawId of deleteIds) {
    const id = String(rawId || "").trim();
    if (!id) continue;
    const pIdx = hashRecordIdToPartition(id, partitionCount);
    const entry = ensurePart(pIdx);
    delete entry.itemsToSet[id];
    entry.idsToDelete.add(id);
  }

  return Array.from(byPartition.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([bucketIndex, entry]) => ({
      docId: buildStockChunkDocId(prefix, bucketIndex, 1),
      bucketIndex,
      shardIndex: 1,
      itemsToSet: entry.itemsToSet,
      idsToDelete: Array.from(entry.idsToDelete),
      updatedAt: nowIso,
    }));
}

// ============================================================================
// Daily Bucket Helpers (Single-field dateYmd index -> ZERO composite index!)
// ============================================================================

/**
 * Extracts a normalized YYYY-MM-DD key from ISO, Thai DD/MM/YYYY, or YYYY-MM-DD HH:mm:ss timestamps.
 */
export function extractDateYmdFromTimestamp(raw?: string | null, fallbackYmd?: string): string {
  const s = String(raw || "").trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  const dmyMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, "0");
    const mm = dmyMatch[2].padStart(2, "0");
    let yyyy = Number(dmyMatch[3]);
    if (yyyy >= 2400) yyyy -= 543; // Buddhist Era -> Gregorian
    return `${yyyy}-${mm}-${dd}`;
  }
  if (fallbackYmd && /^\d{4}-\d{2}-\d{2}$/.test(fallbackYmd)) {
    return fallbackYmd;
  }
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function buildDailyBucketDocId(
  prefix: string,
  dateYmd: string,
  shardIndex = 1
): string {
  const cleanPrefix = String(prefix || "bkt").replace(/[^a-zA-Z0-9_-]/g, "");
  const cleanDate = extractDateYmdFromTimestamp(dateYmd);
  const shardStr = String(Math.max(1, Math.min(99, shardIndex))).padStart(2, "0");
  return `${cleanPrefix}_${cleanDate}_B${shardStr}`;
}

/**
 * Packs a list of dated records into Daily Bucket documents grouped by YYYY-MM-DD,
 * automatically sharding into B01, B02, ... when a single day exceeds maxItems or maxBytes.
 */
export function packRecordsIntoDailyBuckets<T extends IdentifiableRecord>(
  prefix: string,
  records: T[],
  getDateYmd: (rec: T) => string,
  options?: {
    maxItemsPerShard?: number;
    maxBytesPerShard?: number;
    nowIso?: string;
  }
): DailyBucketDoc<T>[] {
  const maxItems = options?.maxItemsPerShard ?? DAILY_BUCKET_MAX_ITEMS;
  const maxBytes = options?.maxBytesPerShard ?? DAILY_BUCKET_MAX_BYTES;
  const nowIso = options?.nowIso ?? new Date().toISOString();

  const byDate = new Map<string, T[]>();
  const seenIds = new Set<string>();

  for (const rec of records) {
    if (!rec || !rec.id) continue;
    const id = String(rec.id).trim();
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    const ymd = extractDateYmdFromTimestamp(getDateYmd(rec));
    const list = byDate.get(ymd) || [];
    list.push(rec);
    byDate.set(ymd, list);
  }

  const buckets: DailyBucketDoc<T>[] = [];
  const sortedDates = Array.from(byDate.keys()).sort();

  for (const dateYmd of sortedDates) {
    const monthKey = dateYmd.slice(0, 7);
    const list = byDate.get(dateYmd) || [];

    let shardIndex = 1;
    let currentItems: Record<string, T> = {};
    let currentCount = 0;
    let currentBytes = 256;

    const flushShard = () => {
      buckets.push({
        id: buildDailyBucketDocId(prefix, dateYmd, shardIndex),
        dateYmd,
        monthKey,
        shardIndex,
        itemCount: currentCount,
        approxBytes: currentBytes,
        items: currentItems,
        updatedAt: nowIso,
      });
      shardIndex += 1;
      currentItems = {};
      currentCount = 0;
      currentBytes = 256;
    };

    for (const rec of list) {
      const recBytes = estimateJsonBytes(rec) + rec.id.length + 16;
      if (
        currentCount > 0 &&
        (currentCount >= maxItems || currentBytes + recBytes > maxBytes)
      ) {
        flushShard();
      }
      currentItems[rec.id] = rec;
      currentCount += 1;
      currentBytes += recBytes;
    }

    if (currentCount > 0) {
      flushShard();
    }
  }

  return buckets;
}

/**
 * Unpacks Daily Bucket documents and optionally merges legacy records,
 * respecting `deletedIds` tombstones and filtering by an optional date range.
 */
export function unpackAndMergeDailyBuckets<T extends IdentifiableRecord>(
  bucketDocs: Array<Partial<DailyBucketDoc<T>>>,
  legacyRecords: T[] = [],
  options?: {
    startDate?: string;
    endDate?: string;
    getDateYmd?: (rec: T) => string;
  }
): T[] {
  const merged = unpackAndMergeStockChunks<T>(
    bucketDocs.map((b) => ({
      items: b.items,
      deletedIds: b.deletedIds,
    })),
    legacyRecords
  );

  if (!options?.startDate && !options?.endDate) {
    return merged;
  }

  const startD = options.startDate ? options.startDate.trim().slice(0, 10) : "";
  const endD = options.endDate ? options.endDate.trim().slice(0, 10) : "";

  return merged.filter((rec) => {
    const ymd = options.getDateYmd
      ? extractDateYmdFromTimestamp(options.getDateYmd(rec))
      : "";
    if (!ymd) return true;
    if (startD && ymd < startD) return false;
    if (endD && ymd > endD) return false;
    return true;
  });
}
