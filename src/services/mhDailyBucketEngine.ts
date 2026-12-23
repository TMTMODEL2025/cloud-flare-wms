/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteField,
  doc,
  getDocs,
  getDocsFromCache,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { dbForklift, handleFirestoreError, OperationType } from "./firebase";

// ============================================================================
// Material Handling Daily Bucket, Write Buffer & Monthly Summary Engine
// Designed for Firebase Free Tier (Spark / AI Shared Quota)
// ============================================================================
export const MH_DAILY_BUCKETS_COLLECTION = "mh_daily_buckets";
export const MH_MONTHLY_SUMMARIES_COLLECTION = "mh_monthly_summaries";

export type MhBucketDomain =
  | "transfers"
  | "fuel"
  | "tire"
  | "daily_duty"
  | "prestart";

export const MH_BUCKET_DOMAINS: readonly MhBucketDomain[] = [
  "transfers",
  "fuel",
  "tire",
  "daily_duty",
  "prestart",
] as const;

export interface MhDailyBucketDoc<T = Record<string, unknown>> {
  id: string; // {domain}_{YYYY-MM-DD}_B{NN}
  domain: MhBucketDomain;
  dateYmd: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  shardIndex: number; // 1..99
  itemCount?: number;
  approxBytes?: number;
  items?: Record<string, T>;
  deletedIds?: Record<string, string>;
  updatedAt: string;
  updatedBy?: string;
}

export interface MhMonthlySummaryGroupCost {
  repairCost: number;
  pmCost: number;
  fuelCost: number;
  tireCost: number;
}

export interface MhMonthlySummaryDoc {
  id: string; // MH_SUMMARY_YYYY-MM
  monthKey: string; // YYYY-MM
  year: number;
  month: number; // 1..12
  transfers?: {
    tripsCount: number;
    fgTrips: number;
    rmTrips: number;
    fgWeightKg: number;
    rmWeightKg: number;
    totalWeightKg: number;
    totalBundles: number;
    slaEvaluated: number;
    slaOnTime: number;
    slaOverdue: number;
  };
  movingCostByGroup?: {
    tt_sc: MhMonthlySummaryGroupCost;
    ttev: MhMonthlySummaryGroupCost;
    fl: MhMonthlySummaryGroupCost;
    ttl: MhMonthlySummaryGroupCost;
    unassigned: MhMonthlySummaryGroupCost;
  };
  fuel?: {
    inboundLiters: number;
    outboundLiters: number;
    dieselOut: number;
    gasolineOut: number;
    outboundCost: number;
    outboundTxCount: number;
  };
  tire?: {
    inboundQty: number;
    outboundQty: number;
    inboundCost: number;
    outboundCost: number;
  };
  maintenance?: {
    totalJobs: number;
    completedJobs: number;
    repairCost: number;
    pmCompleted: number;
    pmCost: number;
  };
  dailyDutyCount?: number;
  preStart?: {
    total: number;
    passed: number;
    grounded: number;
  };
  migratedDomains?: Partial<Record<MhBucketDomain, boolean>>;
  updatedAt: string;
  updatedBy?: string;
}

// ============================================================================
// Constants & Limits (Safely under Firestore 1 MiB document cap)
// ============================================================================
export const MH_WRITE_BUFFER_INTERVAL_MS = 7000; // 7s coalescing window (within 5–10s spec)
export const MH_BUCKET_MAX_ITEMS_PER_SHARD = 200;
export const MH_BUCKET_MAX_BYTES_PER_SHARD = 600_000; // ~600KB JSON budget (< 1MiB Firestore limit)

const PENDING_QUEUE_STORAGE_KEY = "tmt_mh_daily_bucket_write_queue_v1";
const MONTHLY_SUMMARY_CACHE_KEY = "tmt_mh_monthly_summaries_cache_v1";
const SKIP_MIGRATED_LEGACY_KEY = "tmt_mh_skip_migrated_legacy_reads_v1";

// ============================================================================
// Helpers
// ============================================================================
export function normalizeBucketDateYmd(rawDate?: string): string {
  const cleaned = String(rawDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    return cleaned.slice(0, 10);
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

export function buildDailyBucketDocId(
  domain: MhBucketDomain,
  dateYmd: string,
  shardIndex = 1
): string {
  const safeDate = normalizeBucketDateYmd(dateYmd);
  const safeShard = Math.max(1, Math.min(99, Math.floor(shardIndex || 1)));
  return `${domain}_${safeDate}_B${String(safeShard).padStart(2, "0")}`;
}

export function buildMonthlySummaryDocId(monthKey: string): string {
  const cleanMonth = /^\d{4}-\d{2}$/.test(monthKey)
    ? monthKey
    : normalizeBucketDateYmd().slice(0, 7);
  return `MH_SUMMARY_${cleanMonth}`;
}

function nowStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d} ${now.toTimeString().slice(0, 8)}`;
}

function estimateJsonBytes(val: unknown): number {
  try {
    return new Blob([JSON.stringify(val)]).size;
  } catch {
    try {
      return JSON.stringify(val).length * 2;
    } catch {
      return 1024;
    }
  }
}

function stripUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (obj !== null && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return obj;
}

function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || "");
  const code = (error as { code?: string })?.code || "";
  return (
    code === "resource-exhausted" ||
    msg.includes("resource-exhausted") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("Quota limit exceeded") ||
    msg.includes("429")
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ============================================================================
// Shard Registry (Tracks known shards & record->shard placement in memory)
// ============================================================================
interface ShardMeta {
  shardIndex: number;
  itemIds: Set<string>;
  approxBytes: number;
}

// key: `${domain}::${dateYmd}` -> list of known shards
const knownShardsByDay = new Map<string, Map<number, ShardMeta>>();
// key: `${domain}::${recordId}` -> { dateYmd, shardIndex }
const recordPlacementIndex = new Map<string, { dateYmd: string; shardIndex: number }>();

function registerBucketDocMeta(bucket: MhDailyBucketDoc): void {
  const dayKey = `${bucket.domain}::${bucket.dateYmd}`;
  let dayShards = knownShardsByDay.get(dayKey);
  if (!dayShards) {
    dayShards = new Map();
    knownShardsByDay.set(dayKey, dayShards);
  }
  const shardIdx = Math.max(1, Math.min(99, Number(bucket.shardIndex) || 1));
  const itemsObj = bucket.items && typeof bucket.items === "object" ? bucket.items : {};
  const itemIds = new Set<string>(Object.keys(itemsObj));
  const approxBytes =
    typeof bucket.approxBytes === "number" && bucket.approxBytes > 0
      ? bucket.approxBytes
      : estimateJsonBytes(itemsObj);

  dayShards.set(shardIdx, { shardIndex: shardIdx, itemIds, approxBytes });
  itemIds.forEach((recId) => {
    recordPlacementIndex.set(`${bucket.domain}::${recId}`, {
      dateYmd: bucket.dateYmd,
      shardIndex: shardIdx,
    });
  });
}

function resolveShardForRecord(
  domain: MhBucketDomain,
  dateYmd: string,
  recordId: string,
  recordBytes: number
): number {
  const placed = recordPlacementIndex.get(`${domain}::${recordId}`);
  if (placed && placed.dateYmd === dateYmd) {
    return placed.shardIndex;
  }

  const dayKey = `${domain}::${dateYmd}`;
  let dayShards = knownShardsByDay.get(dayKey);
  if (!dayShards) {
    dayShards = new Map();
    knownShardsByDay.set(dayKey, dayShards);
  }

  const sortedShards = Array.from(dayShards.values()).sort(
    (a, b) => a.shardIndex - b.shardIndex
  );

  for (const shard of sortedShards) {
    if (shard.itemIds.has(recordId)) {
      return shard.shardIndex;
    }
  }

  const lastShard = sortedShards[sortedShards.length - 1];
  if (!lastShard) {
    const initial: ShardMeta = {
      shardIndex: 1,
      itemIds: new Set([recordId]),
      approxBytes: recordBytes,
    };
    dayShards.set(1, initial);
    recordPlacementIndex.set(`${domain}::${recordId}`, { dateYmd, shardIndex: 1 });
    return 1;
  }

  if (
    lastShard.itemIds.size < MH_BUCKET_MAX_ITEMS_PER_SHARD &&
    lastShard.approxBytes + recordBytes <= MH_BUCKET_MAX_BYTES_PER_SHARD
  ) {
    lastShard.itemIds.add(recordId);
    lastShard.approxBytes += recordBytes;
    recordPlacementIndex.set(`${domain}::${recordId}`, {
      dateYmd,
      shardIndex: lastShard.shardIndex,
    });
    return lastShard.shardIndex;
  }

  const nextIdx = Math.min(99, lastShard.shardIndex + 1);
  const nextShard = dayShards.get(nextIdx) || {
    shardIndex: nextIdx,
    itemIds: new Set<string>(),
    approxBytes: 0,
  };
  nextShard.itemIds.add(recordId);
  nextShard.approxBytes += recordBytes;
  dayShards.set(nextIdx, nextShard);
  recordPlacementIndex.set(`${domain}::${recordId}`, { dateYmd, shardIndex: nextIdx });
  return nextIdx;
}

/**
 * Compact pre-start inspection records before packing into Daily Buckets:
 * strips duplicate template reference photos (`imageUrl`) while keeping
 * defect evidence photos (`abnormalPhotoUrl`) under tight size caps.
 */
function compactRecordForBucket<T extends Record<string, unknown>>(
  domain: MhBucketDomain,
  record: T
): T {
  const cleaned = stripUndefinedDeep(record);
  if (domain !== "prestart") return cleaned;

  const rawItems = Array.isArray(cleaned.items) ? cleaned.items : null;
  if (!rawItems) return cleaned;

  const compactedItems = rawItems.map((item) => {
    if (!item || typeof item !== "object") return item;
    const copy = { ...(item as Record<string, unknown>) };
    // Template reference photos live in mh_prestart_templates; no need to duplicate them in daily buckets
    if (typeof copy.imageUrl === "string" && copy.imageUrl.length > 256) {
      delete copy.imageUrl;
    }
    return copy;
  });

  return {
    ...cleaned,
    items: compactedItems,
  };
}

// ============================================================================
// 5–10s Coalescing Write Buffer (Optimistic Local UI + Batch Cloud Flush)
// ============================================================================
interface PendingBucketMutation {
  bucketId: string;
  domain: MhBucketDomain;
  dateYmd: string;
  shardIndex: number;
  upserts: Record<string, Record<string, unknown>>;
  deletes: Record<string, string>;
  queuedAt: number;
}

export interface MhWriteBufferState {
  pendingRecordCount: number;
  pendingBucketCount: number;
  pendingByDomain: Record<MhBucketDomain, number>;
  isFlushing: boolean;
  lastFlushedAt: string | null;
  lastFlushedWrites: number;
  totalWritesSavedEstimate: number;
  lastError: string | null;
  nextFlushAtMs: number | null;
}

const pendingBucketQueue = new Map<string, PendingBucketMutation>();
const writeBufferSubscribers = new Set<(state: MhWriteBufferState) => void>();
const onQuotaErrorCallbacks = new Set<() => void>();

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let isFlushingBuffer = false;
let nextFlushAtMs: number | null = null;
let lastFlushedAt: string | null = null;
let lastFlushedWrites = 0;
let totalWritesSavedEstimate = 0;
let lastFlushError: string | null = null;
let lifecycleListenersAttached = false;

export function registerMhBucketQuotaCallback(cb: () => void): () => void {
  onQuotaErrorCallbacks.add(cb);
  return () => onQuotaErrorCallbacks.delete(cb);
}

function notifyQuotaError(): void {
  onQuotaErrorCallbacks.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
}

function loadPendingQueueFromStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as PendingBucketMutation[];
    if (!Array.isArray(parsed)) return;
    for (const entry of parsed) {
      if (entry && entry.bucketId && entry.domain && entry.dateYmd) {
        pendingBucketQueue.set(entry.bucketId, {
          bucketId: entry.bucketId,
          domain: entry.domain,
          dateYmd: entry.dateYmd,
          shardIndex: entry.shardIndex || 1,
          upserts: entry.upserts && typeof entry.upserts === "object" ? entry.upserts : {},
          deletes: entry.deletes && typeof entry.deletes === "object" ? entry.deletes : {},
          queuedAt: entry.queuedAt || Date.now(),
        });
      }
    }
  } catch {
    // ignore corrupt queue
  }
}

function persistPendingQueueToStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Array.from(pendingBucketQueue.values());
    if (entries.length === 0) {
      window.localStorage.removeItem(PENDING_QUEUE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PENDING_QUEUE_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // ignore storage quota
  }
}

export function getMhWriteBufferState(): MhWriteBufferState {
  const pendingByDomain: Record<MhBucketDomain, number> = {
    transfers: 0,
    fuel: 0,
    tire: 0,
    daily_duty: 0,
    prestart: 0,
  };
  let pendingRecordCount = 0;
  pendingBucketQueue.forEach((entry) => {
    const count =
      Object.keys(entry.upserts).length + Object.keys(entry.deletes).length;
    pendingRecordCount += count;
    pendingByDomain[entry.domain] = (pendingByDomain[entry.domain] || 0) + count;
  });

  return {
    pendingRecordCount,
    pendingBucketCount: pendingBucketQueue.size,
    pendingByDomain,
    isFlushing: isFlushingBuffer,
    lastFlushedAt,
    lastFlushedWrites,
    totalWritesSavedEstimate,
    lastError: lastFlushError,
    nextFlushAtMs,
  };
}

function emitWriteBufferState(): void {
  const snapshot = getMhWriteBufferState();
  writeBufferSubscribers.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // ignore subscriber error
    }
  });
}

export function subscribeMhWriteBufferState(
  cb: (state: MhWriteBufferState) => void
): () => void {
  writeBufferSubscribers.add(cb);
  cb(getMhWriteBufferState());
  return () => {
    writeBufferSubscribers.delete(cb);
  };
}

function attachBrowserLifecycleFlushHooks(): void {
  if (lifecycleListenersAttached || typeof window === "undefined") return;
  lifecycleListenersAttached = true;

  const flushOnLeave = () => {
    if (pendingBucketQueue.size > 0) {
      void flushMhBucketWriteBuffer();
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        flushOnLeave();
      }
    });
  }
  window.addEventListener("pagehide", flushOnLeave);
  window.addEventListener("beforeunload", flushOnLeave);
  window.addEventListener("online", () => {
    if (pendingBucketQueue.size > 0) {
      void flushMhBucketWriteBuffer();
    }
  });
}

function scheduleWriteBufferFlush(delayMs = MH_WRITE_BUFFER_INTERVAL_MS): void {
  attachBrowserLifecycleFlushHooks();
  if (flushTimer !== null) return; // Fixed-window coalescing: guaranteed flush every ~7s
  nextFlushAtMs = Date.now() + delayMs;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    nextFlushAtMs = null;
    void flushMhBucketWriteBuffer();
  }, delayMs);
}

// Hydrate any leftover unsent queue items from previous session
loadPendingQueueFromStorage();
if (pendingBucketQueue.size > 0) {
  scheduleWriteBufferFlush(2500);
}

/**
 * Enqueues a record upsert into the 7-second coalescing Daily Bucket Write Buffer.
 * Updates local memory + localStorage immediately for instant Optimistic UI.
 */
export function enqueueMhBucketUpsert<T extends { id: string }>(
  domain: MhBucketDomain,
  dateYmd: string,
  record: T
): { bucketId: string; shardIndex: number } {
  const safeDate = normalizeBucketDateYmd(dateYmd);
  const compacted = compactRecordForBucket(
    domain,
    record as unknown as Record<string, unknown>
  );
  const recId = String(compacted.id || record.id);
  const recBytes = estimateJsonBytes(compacted);
  const shardIndex = resolveShardForRecord(domain, safeDate, recId, recBytes);
  const bucketId = buildDailyBucketDocId(domain, safeDate, shardIndex);

  let entry = pendingBucketQueue.get(bucketId);
  if (!entry) {
    entry = {
      bucketId,
      domain,
      dateYmd: safeDate,
      shardIndex,
      upserts: {},
      deletes: {},
      queuedAt: Date.now(),
    };
    pendingBucketQueue.set(bucketId, entry);
  }
  entry.upserts[recId] = compacted;
  delete entry.deletes[recId];

  lastFlushError = null;
  persistPendingQueueToStorage();
  scheduleWriteBufferFlush();
  emitWriteBufferState();

  return { bucketId, shardIndex };
}

/**
 * Enqueues multiple record upserts (e.g. multi-trip batch or daily duty batch)
 * into the Daily Bucket Write Buffer.
 */
export function enqueueMhBucketUpsertsBatch<T extends { id: string }>(
  domain: MhBucketDomain,
  records: Array<{ dateYmd: string; record: T }>
): void {
  if (records.length === 0) return;
  for (const item of records) {
    const safeDate = normalizeBucketDateYmd(item.dateYmd);
    const compacted = compactRecordForBucket(
      domain,
      item.record as unknown as Record<string, unknown>
    );
    const recId = String(compacted.id || item.record.id);
    const recBytes = estimateJsonBytes(compacted);
    const shardIndex = resolveShardForRecord(domain, safeDate, recId, recBytes);
    const bucketId = buildDailyBucketDocId(domain, safeDate, shardIndex);

    let entry = pendingBucketQueue.get(bucketId);
    if (!entry) {
      entry = {
        bucketId,
        domain,
        dateYmd: safeDate,
        shardIndex,
        upserts: {},
        deletes: {},
        queuedAt: Date.now(),
      };
      pendingBucketQueue.set(bucketId, entry);
    }
    entry.upserts[recId] = compacted;
    delete entry.deletes[recId];
  }

  lastFlushError = null;
  persistPendingQueueToStorage();
  scheduleWriteBufferFlush();
  emitWriteBufferState();
}

/**
 * Enqueues a record deletion tombstone into the Daily Bucket Write Buffer.
 * Uses the record's known date/shard if tracked, or defaults to the supplied dateYmd.
 */
export function enqueueMhBucketDelete(
  domain: MhBucketDomain,
  recordId: string,
  fallbackDateYmd?: string
): { bucketId: string } {
  const placed = recordPlacementIndex.get(`${domain}::${recordId}`);
  const safeDate = normalizeBucketDateYmd(placed?.dateYmd || fallbackDateYmd);
  const shardIndex = placed?.shardIndex || 1;
  const bucketId = buildDailyBucketDocId(domain, safeDate, shardIndex);

  let entry = pendingBucketQueue.get(bucketId);
  if (!entry) {
    entry = {
      bucketId,
      domain,
      dateYmd: safeDate,
      shardIndex,
      upserts: {},
      deletes: {},
      queuedAt: Date.now(),
    };
    pendingBucketQueue.set(bucketId, entry);
  }
  delete entry.upserts[recordId];
  entry.deletes[recordId] = nowStamp();

  lastFlushError = null;
  persistPendingQueueToStorage();
  scheduleWriteBufferFlush();
  emitWriteBufferState();

  return { bucketId };
}

/**
 * Immediately flushes all coalesced pending Daily Bucket mutations to Firestore.
 * Writes 1 Firestore document per dirty bucket using conflict-safe `{ merge: true }`.
 */
export async function flushMhBucketWriteBuffer(): Promise<{
  flushedBuckets: number;
  flushedRecords: number;
  failedBuckets: number;
}> {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
    nextFlushAtMs = null;
  }

  if (isFlushingBuffer) {
    return { flushedBuckets: 0, flushedRecords: 0, failedBuckets: 0 };
  }

  if (pendingBucketQueue.size === 0) {
    emitWriteBufferState();
    return { flushedBuckets: 0, flushedRecords: 0, failedBuckets: 0 };
  }

  isFlushingBuffer = true;
  emitWriteBufferState();

  // Snapshot current dirty buckets so new mutations arriving during async write stay queued safely
  const snapshotEntries: PendingBucketMutation[] = [];
  pendingBucketQueue.forEach((entry) => {
    snapshotEntries.push({
      ...entry,
      upserts: { ...entry.upserts },
      deletes: { ...entry.deletes },
    });
  });

  let flushedBuckets = 0;
  let flushedRecords = 0;
  let failedBuckets = 0;

  try {
    for (const entry of snapshotEntries) {
      const upsertIds = Object.keys(entry.upserts);
      const deleteIds = Object.keys(entry.deletes);
      if (upsertIds.length === 0 && deleteIds.length === 0) {
        pendingBucketQueue.delete(entry.bucketId);
        continue;
      }

      const stamp = nowStamp();
      const itemsPatch: Record<string, unknown> = {};
      const deletedPatch: Record<string, unknown> = {};

      for (const id of upsertIds) {
        itemsPatch[id] = entry.upserts[id];
      }
      for (const id of deleteIds) {
        itemsPatch[id] = deleteField();
        deletedPatch[id] = entry.deletes[id];
      }

      const payload: Record<string, unknown> = {
        id: entry.bucketId,
        domain: entry.domain,
        dateYmd: entry.dateYmd,
        monthKey: entry.dateYmd.slice(0, 7),
        shardIndex: entry.shardIndex,
        updatedAt: stamp,
      };
      if (Object.keys(itemsPatch).length > 0) {
        payload.items = itemsPatch;
      }
      if (Object.keys(deletedPatch).length > 0) {
        payload.deletedIds = deletedPatch;
      }

      try {
        const bucketRef = doc(dbForklift, MH_DAILY_BUCKETS_COLLECTION, entry.bucketId);
        await withTimeout(
          setDoc(bucketRef, payload, { merge: true }),
          6000,
          `setDoc(${MH_DAILY_BUCKETS_COLLECTION}/${entry.bucketId})`
        );

        // Remove only the exact flushed keys from live queue (preserving any newer edits!)
        const liveEntry = pendingBucketQueue.get(entry.bucketId);
        if (liveEntry) {
          for (const id of upsertIds) {
            if (liveEntry.upserts[id] === entry.upserts[id]) {
              delete liveEntry.upserts[id];
            }
          }
          for (const id of deleteIds) {
            if (liveEntry.deletes[id] === entry.deletes[id]) {
              delete liveEntry.deletes[id];
            }
          }
          if (
            Object.keys(liveEntry.upserts).length === 0 &&
            Object.keys(liveEntry.deletes).length === 0
          ) {
            pendingBucketQueue.delete(entry.bucketId);
          }
        }

        const countInBucket = upsertIds.length + deleteIds.length;
        flushedBuckets += 1;
        flushedRecords += countInBucket;
        if (countInBucket > 1) {
          totalWritesSavedEstimate += countInBucket - 1;
        }
      } catch (error) {
        failedBuckets += 1;
        if (isQuotaError(error)) {
          notifyQuotaError();
          lastFlushError = "Firebase quota limit exceeded — queued safely on this device.";
          break; // Stop hammering Firestore when quota is hit
        } else {
          lastFlushError =
            error instanceof Error ? error.message : "Failed to sync bucket batch";
          try {
            handleFirestoreError(
              error,
              OperationType.WRITE,
              `${MH_DAILY_BUCKETS_COLLECTION}/${entry.bucketId}`
            );
          } catch {
            // Keep items queued for retry
          }
        }
      }
    }

    if (flushedBuckets > 0) {
      lastFlushedAt = nowStamp().slice(11, 19);
      lastFlushedWrites = flushedBuckets;
      if (failedBuckets === 0) {
        lastFlushError = null;
      }
    }
  } finally {
    isFlushingBuffer = false;
    persistPendingQueueToStorage();
    // If new items arrived during flush and no quota error, schedule next coalesced flush
    if (pendingBucketQueue.size > 0 && failedBuckets === 0) {
      scheduleWriteBufferFlush();
    }
    emitWriteBufferState();
  }

  return { flushedBuckets, flushedRecords, failedBuckets };
}

/**
 * Applies locally queued (unsent) upserts and deletes on top of any loaded record list
 * so Optimistic UI remains 100% consistent before the 7s flush completes.
 */
export function applyPendingBucketOverlay<T extends { id: string }>(
  domain: MhBucketDomain,
  records: T[],
  startDate?: string,
  endDate?: string
): T[] {
  let hasRelevant = false;
  pendingBucketQueue.forEach((entry) => {
    if (entry.domain === domain) hasRelevant = true;
  });
  if (!hasRelevant) return records;

  const merged = new Map<string, T>();
  for (const item of records) {
    if (item && item.id) merged.set(item.id, item);
  }

  pendingBucketQueue.forEach((entry) => {
    if (entry.domain !== domain) return;
    if (startDate && entry.dateYmd < startDate) return;
    if (endDate && entry.dateYmd > endDate) return;

    for (const [id, rec] of Object.entries(entry.upserts)) {
      merged.set(id, rec as unknown as T);
    }
    for (const id of Object.keys(entry.deletes)) {
      merged.delete(id);
    }
  });

  return Array.from(merged.values());
}

// ============================================================================
// Daily Bucket Reader (Single-field index range query on `id` — ZERO composite indexes!)
// ============================================================================
export interface MhBucketFetchResult<T> {
  records: T[];
  deletedIds: Record<string, string>;
  bucketDocCount: number;
  fromCache: boolean;
}

export async function fetchMhDailyBuckets<T extends { id: string }>(
  domain: MhBucketDomain,
  options?: {
    startDate?: string;
    endDate?: string;
    preferCacheOnly?: boolean;
  }
): Promise<MhBucketFetchResult<T>> {
  const startDate =
    options?.startDate && /^\d{4}-\d{2}-\d{2}/.test(options.startDate)
      ? options.startDate.slice(0, 10)
      : undefined;
  const endDate =
    options?.endDate && /^\d{4}-\d{2}-\d{2}/.test(options.endDate)
      ? options.endDate.slice(0, 10)
      : undefined;

  const lowerBound = startDate ? `${domain}_${startDate}_` : `${domain}_`;
  const upperBound = endDate ? `${domain}_${endDate}_\uf8ff` : `${domain}_\uf8ff`;

  const bucketQuery = query(
    collection(dbForklift, MH_DAILY_BUCKETS_COLLECTION),
    where("id", ">=", lowerBound),
    where("id", "<=", upperBound)
  );

  const extractFromSnap = (
    snap: Awaited<ReturnType<typeof getDocs>>
  ): MhBucketFetchResult<T> => {
    const recordsMap = new Map<string, T>();
    const deletedIds: Record<string, string> = {};
    let bucketDocCount = 0;

    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhDailyBucketDoc<T>;
      if (!data || data.domain !== domain) return;
      bucketDocCount += 1;
      registerBucketDocMeta(data as unknown as MhDailyBucketDoc);

      if (data.deletedIds && typeof data.deletedIds === "object") {
        for (const [delId, delTs] of Object.entries(data.deletedIds)) {
          if (!deletedIds[delId] || String(delTs) > deletedIds[delId]) {
            deletedIds[delId] = String(delTs || "");
          }
        }
      }

      if (data.items && typeof data.items === "object") {
        for (const [recId, rawRec] of Object.entries(data.items)) {
          if (rawRec && typeof rawRec === "object") {
            const rec = (rawRec as T).id
              ? (rawRec as T)
              : ({ ...(rawRec as Record<string, unknown>), id: recId } as T);
            recordsMap.set(rec.id, rec);
          }
        }
      }
    });

    // Remove records explicitly tombstoned in deletedIds
    for (const [delId, delTs] of Object.entries(deletedIds)) {
      const existing = recordsMap.get(delId) as (T & { updatedAt?: string }) | undefined;
      if (existing) {
        const recUpdated = String(existing.updatedAt || "");
        if (!recUpdated || delTs >= recUpdated) {
          recordsMap.delete(delId);
        }
      }
    }

    return {
      records: Array.from(recordsMap.values()),
      deletedIds,
      bucketDocCount,
      fromCache: snap.metadata.fromCache,
    };
  };

  if (options?.preferCacheOnly) {
    try {
      const cachedSnap = await withTimeout(
        getDocsFromCache(bucketQuery),
        2500,
        `getDocsFromCache(${MH_DAILY_BUCKETS_COLLECTION}:${domain})`
      );
      return extractFromSnap(cachedSnap);
    } catch {
      return { records: [], deletedIds: {}, bucketDocCount: 0, fromCache: true };
    }
  }

  try {
    const snap = await withTimeout(
      getDocs(bucketQuery),
      12000,
      `getDocs(${MH_DAILY_BUCKETS_COLLECTION}:${domain})`
    );
    return extractFromSnap(snap);
  } catch (error) {
    if (isQuotaError(error)) {
      notifyQuotaError();
    } else {
      try {
        handleFirestoreError(error, OperationType.LIST, MH_DAILY_BUCKETS_COLLECTION);
      } catch {
        // Fallback to IndexedDB cache
      }
    }
    try {
      const cachedSnap = await withTimeout(
        getDocsFromCache(bucketQuery),
        2500,
        `getDocsFromCache(${MH_DAILY_BUCKETS_COLLECTION}:${domain})`
      );
      return extractFromSnap(cachedSnap);
    } catch {
      return { records: [], deletedIds: {}, bucketDocCount: 0, fromCache: true };
    }
  }
}

/**
 * Merges Hybrid Read results: Legacy records + Daily Bucket records + Deleted tombstones + Pending local buffer.
 * Bucket records always take precedence over Legacy records with the same ID.
 */
export function mergeHybridBucketAndLegacyRecords<T extends { id: string; updatedAt?: string }>(
  domain: MhBucketDomain,
  legacyRecords: T[],
  bucketResult: MhBucketFetchResult<T>,
  startDate?: string,
  endDate?: string
): T[] {
  const merged = new Map<string, T>();

  for (const leg of legacyRecords) {
    if (leg && leg.id) {
      merged.set(leg.id, leg);
    }
  }

  for (const bRec of bucketResult.records) {
    if (bRec && bRec.id) {
      merged.set(bRec.id, bRec);
    }
  }

  for (const [delId, delTs] of Object.entries(bucketResult.deletedIds)) {
    const existing = merged.get(delId);
    if (existing) {
      const recUpdated = String(existing.updatedAt || "");
      if (!recUpdated || !delTs || delTs >= recUpdated) {
        merged.delete(delId);
      }
    }
  }

  return applyPendingBucketOverlay(domain, Array.from(merged.values()), startDate, endDate);
}

/**
 * Directly writes a full chunk of records for a single (domain, dateYmd) into size-safe
 * Daily Bucket shards. Used by the One-Click Legacy Migration tool so legacy documents are
 * packed cleanly at up to 200 records / 600KB per shard (1 write per shard!).
 */
export async function writeRecordsIntoDailyBucketsDirect<T extends { id: string }>(
  domain: MhBucketDomain,
  dateYmd: string,
  records: T[],
  updatedBy = "Legacy Migration"
): Promise<{ shardsWritten: number; recordsWritten: number }> {
  if (records.length === 0) return { shardsWritten: 0, recordsWritten: 0 };
  const safeDate = normalizeBucketDateYmd(dateYmd);
  const monthKey = safeDate.slice(0, 7);
  const stamp = nowStamp();

  // Partition into size-safe shards (max 200 items or ~600KB each)
  const shards: Array<{ items: Record<string, unknown>; approxBytes: number }> = [];
  let currentItems: Record<string, unknown> = {};
  let currentCount = 0;
  let currentBytes = 0;

  for (const rec of records) {
    const compacted = compactRecordForBucket(
      domain,
      rec as unknown as Record<string, unknown>
    );
    const recId = String(compacted.id || rec.id);
    const bytes = estimateJsonBytes(compacted);
    if (
      currentCount > 0 &&
      (currentCount >= MH_BUCKET_MAX_ITEMS_PER_SHARD ||
        currentBytes + bytes > MH_BUCKET_MAX_BYTES_PER_SHARD)
    ) {
      shards.push({ items: currentItems, approxBytes: currentBytes });
      currentItems = {};
      currentCount = 0;
      currentBytes = 0;
    }
    currentItems[recId] = compacted;
    currentCount += 1;
    currentBytes += bytes;
  }
  if (currentCount > 0) {
    shards.push({ items: currentItems, approxBytes: currentBytes });
  }

  let shardsWritten = 0;
  let recordsWritten = 0;

  for (let i = 0; i < shards.length; i += 1) {
    const shardIndex = Math.min(99, i + 1);
    const shard = shards[i];
    const bucketId = buildDailyBucketDocId(domain, safeDate, shardIndex);
    const count = Object.keys(shard.items).length;

    const payload: MhDailyBucketDoc = {
      id: bucketId,
      domain,
      dateYmd: safeDate,
      monthKey,
      shardIndex,
      itemCount: count,
      approxBytes: shard.approxBytes,
      items: shard.items as Record<string, Record<string, unknown>>,
      updatedAt: stamp,
      updatedBy: String(updatedBy || "Legacy Migration").slice(0, 128),
    };

    const bucketRef = doc(dbForklift, MH_DAILY_BUCKETS_COLLECTION, bucketId);
    await withTimeout(
      setDoc(bucketRef, payload, { merge: true }),
      8000,
      `migrate setDoc(${bucketId})`
    );
    registerBucketDocMeta(payload);
    shardsWritten += 1;
    recordsWritten += count;
  }

  return { shardsWritten, recordsWritten };
}

// ============================================================================
// Monthly Summaries Store (12 reads/year for Executive & Baht/Ton Reports)
// ============================================================================
const monthlySummaryMemoryCache = new Map<string, MhMonthlySummaryDoc>();
const monthlySummaryYearFetchedAt = new Map<number, number>();
const MONTHLY_SUMMARY_TTL_MS = 5 * 60 * 1000;

function loadMonthlySummariesLocalCache(): Record<string, MhMonthlySummaryDoc> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(MONTHLY_SUMMARY_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, MhMonthlySummaryDoc>)
      : {};
  } catch {
    return {};
  }
}

function saveMonthlySummariesLocalCache(docs: MhMonthlySummaryDoc[]): void {
  if (typeof window === "undefined" || docs.length === 0) return;
  try {
    const existing = loadMonthlySummariesLocalCache();
    for (const d of docs) {
      if (d && d.monthKey) {
        existing[d.monthKey] = d;
        monthlySummaryMemoryCache.set(d.monthKey, d);
      }
    }
    window.localStorage.setItem(MONTHLY_SUMMARY_CACHE_KEY, JSON.stringify(existing));
  } catch {
    // ignore storage quota
  }
}

// Hydrate memory map from localStorage on module load
(() => {
  const saved = loadMonthlySummariesLocalCache();
  for (const [k, v] of Object.entries(saved)) {
    if (v && v.monthKey) {
      monthlySummaryMemoryCache.set(k, v);
    }
  }
})();

export function getSkipMigratedLegacyReadsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(SKIP_MIGRATED_LEGACY_KEY);
    return raw === null ? true : raw !== "false";
  } catch {
    return true;
  }
}

export function setSkipMigratedLegacyReadsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SKIP_MIGRATED_LEGACY_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

/**
 * Checks whether every month spanning [startDate, endDate] has already been marked
 * as migrated into Daily Buckets for `domain`. When true and skip-migrated mode is on,
 * Hybrid Read skips querying the legacy collection completely (0 legacy reads!).
 */
export function isRangeMarkedMigratedForDomain(
  domain: MhBucketDomain,
  startDate?: string,
  endDate?: string
): boolean {
  if (!getSkipMigratedLegacyReadsEnabled()) return false;
  if (!startDate || !endDate) return false;
  if (!/^\d{4}-\d{2}-\d{2}/.test(startDate) || !/^\d{4}-\d{2}-\d{2}/.test(endDate)) {
    return false;
  }

  const startY = Number(startDate.slice(0, 4));
  const startM = Number(startDate.slice(5, 7));
  const endY = Number(endDate.slice(0, 4));
  const endM = Number(endDate.slice(5, 7));
  if (!startY || !startM || !endY || !endM) return false;

  let y = startY;
  let m = startM;
  let monthsChecked = 0;
  while (y < endY || (y === endY && m <= endM)) {
    const mk = `${y}-${String(m).padStart(2, "0")}`;
    const summary = monthlySummaryMemoryCache.get(mk);
    if (!summary?.migratedDomains?.[domain]) {
      return false;
    }
    monthsChecked += 1;
    if (monthsChecked > 36) return false;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  return monthsChecked > 0;
}

export function getCachedMonthlySummariesForYear(year: number): MhMonthlySummaryDoc[] {
  const prefix = `${year}-`;
  const result: MhMonthlySummaryDoc[] = [];
  monthlySummaryMemoryCache.forEach((docItem, key) => {
    if (key.startsWith(prefix)) result.push(docItem);
  });
  return result.sort((a, b) => a.month - b.month);
}

export async function fetchMhMonthlySummariesForYear(
  year: number,
  forceRefresh = false
): Promise<MhMonthlySummaryDoc[]> {
  const lastFetched = monthlySummaryYearFetchedAt.get(year) || 0;
  if (!forceRefresh && Date.now() - lastFetched < MONTHLY_SUMMARY_TTL_MS) {
    const cached = getCachedMonthlySummariesForYear(year);
    if (cached.length > 0) return cached;
  }

  const q = query(
    collection(dbForklift, MH_MONTHLY_SUMMARIES_COLLECTION),
    where("monthKey", ">=", `${year}-01`),
    where("monthKey", "<=", `${year}-12`)
  );

  try {
    const snap = await withTimeout(
      getDocs(q),
      12000,
      `getDocs(${MH_MONTHLY_SUMMARIES_COLLECTION}:${year})`
    );
    const docs: MhMonthlySummaryDoc[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhMonthlySummaryDoc;
      if (data && data.monthKey) {
        docs.push(data);
        monthlySummaryMemoryCache.set(data.monthKey, data);
      }
    });
    monthlySummaryYearFetchedAt.set(year, Date.now());
    if (docs.length > 0) {
      saveMonthlySummariesLocalCache(docs);
    }
    return docs.sort((a, b) => a.month - b.month);
  } catch (error) {
    if (isQuotaError(error)) {
      notifyQuotaError();
    }
    try {
      const cachedSnap = await withTimeout(
        getDocsFromCache(q),
        2000,
        `getDocsFromCache(${MH_MONTHLY_SUMMARIES_COLLECTION}:${year})`
      );
      const cachedDocs: MhMonthlySummaryDoc[] = [];
      cachedSnap.forEach((docSnap) => {
        const data = docSnap.data() as MhMonthlySummaryDoc;
        if (data && data.monthKey) {
          cachedDocs.push(data);
          monthlySummaryMemoryCache.set(data.monthKey, data);
        }
      });
      if (cachedDocs.length > 0) return cachedDocs.sort((a, b) => a.month - b.month);
    } catch {
      // fallback to localStorage
    }
    return getCachedMonthlySummariesForYear(year);
  }
}

export async function saveMhMonthlySummaryToCloud(
  summary: MhMonthlySummaryDoc
): Promise<boolean> {
  const cleanMonthKey = /^\d{4}-\d{2}$/.test(summary.monthKey)
    ? summary.monthKey
    : normalizeBucketDateYmd().slice(0, 7);
  const year = Number(cleanMonthKey.slice(0, 4)) || new Date().getFullYear();
  const month = Number(cleanMonthKey.slice(5, 7)) || 1;
  const docId = buildMonthlySummaryDocId(cleanMonthKey);

  const payload = stripUndefinedDeep<MhMonthlySummaryDoc>({
    ...summary,
    id: docId,
    monthKey: cleanMonthKey,
    year,
    month,
    updatedAt: summary.updatedAt || nowStamp(),
  });

  monthlySummaryMemoryCache.set(cleanMonthKey, payload);
  saveMonthlySummariesLocalCache([payload]);

  try {
    const ref = doc(dbForklift, MH_MONTHLY_SUMMARIES_COLLECTION, docId);
    await withTimeout(
      setDoc(ref, payload, { merge: true }),
      6000,
      `setDoc(${MH_MONTHLY_SUMMARIES_COLLECTION}/${docId})`
    );
    return true;
  } catch (error) {
    if (isQuotaError(error)) {
      notifyQuotaError();
    } else {
      try {
        handleFirestoreError(
          error,
          OperationType.WRITE,
          `${MH_MONTHLY_SUMMARIES_COLLECTION}/${docId}`
        );
      } catch {
        // return false
      }
    }
    return false;
  }
}

export async function markMonthDomainsMigrated(
  monthKey: string,
  domains: MhBucketDomain[],
  updatedBy = "Legacy Migration"
): Promise<boolean> {
  if (!/^\d{4}-\d{2}$/.test(monthKey) || domains.length === 0) return false;
  const existing = monthlySummaryMemoryCache.get(monthKey);
  const migratedDomains: Partial<Record<MhBucketDomain, boolean>> = {
    ...(existing?.migratedDomains || {}),
  };
  for (const d of domains) {
    migratedDomains[d] = true;
  }
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));

  return saveMhMonthlySummaryToCloud({
    ...(existing || {
      id: buildMonthlySummaryDocId(monthKey),
      monthKey,
      year,
      month,
      updatedAt: nowStamp(),
    }),
    migratedDomains,
    updatedAt: nowStamp(),
    updatedBy: updatedBy.slice(0, 128),
  });
}
