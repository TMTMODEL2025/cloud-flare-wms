/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Slit / Film Management data service backed by Cloudflare D1 + SSE live updates.
 * Zero Firebase Firestore imports, reads, or writes.
 */

import { subscribeD1AdminEvent } from "./d1AdminClient";
import {
  d1SlitClearAll,
  d1SlitClearSap,
  d1SlitDeletePickList,
  d1SlitFetchConfig,
  d1SlitFetchInbound,
  d1SlitFetchOutbound,
  d1SlitFetchPickLists,
  d1SlitFetchSap,
  d1SlitFinalizeSapChunks,
  d1SlitLookupPickList,
  d1SlitPutConfig,
  d1SlitPutSapChunk,
  d1SlitSyncInbound,
  d1SlitSyncOutbound,
  d1SlitSyncPickLists,
} from "./d1SlitClient";
import { readIdbCacheEntry, writeIdbCache, deleteIdbCache } from "../utils/idbCache";
import type { SlitBarcodeRecord, PickListOrder, SapMasterItem } from "../components/SlitFilmManagement";
import type { MasterBuildingLayout } from "../data/masterBasketStorage";
import type { MachineStagingConfig } from "../data/machineStagingStorage";

const INBOUND_COLLECTION = "slit_inbound";
const OUTBOUND_COLLECTION = "slit_outbound";
const PICKLIST_COLLECTION = "slit_picklists";
export const SAP_CHUNKS_COLLECTION = "slit_sap_chunks";
export const SAP_CHUNK_SIZE = 800;
export const SPACE_CONFIG_COLLECTION = "slit_space_config";
export const SPACE_CONFIG_DOC_ID = "warehouse_space_state";
export const MACHINE_STAGING_DOC_ID = "machine_staging_state";

function sanitizeDocId(id: string): string {
  return String(id || "").replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 128);
}

function stripUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (obj !== null && typeof obj === "object") {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value !== undefined) {
        cleaned[key] = stripUndefinedDeep(value);
      }
    }
    return cleaned as T;
  }
  return obj;
}

// ============================================================================
// Persistent Session + IndexedDB Cache
// Operational: 15-min TTL | SAP Chunks: 4-hour persistent IndexedDB TTL
// ============================================================================
const SLIT_MEMORY_CACHE_TTL_MS = 15 * 60 * 1000;
const SLIT_STATIC_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const SLIT_IDB_PREFIX = "slit:";
interface SlitCacheEntry<T = unknown> {
  data: T;
  fetchedAt: number;
}
const slitMemoryCache = new Map<string, SlitCacheEntry>();

function getSlitCacheTtlMs(key: string): number {
  if (key === SAP_CHUNKS_COLLECTION) {
    return SLIT_STATIC_CACHE_TTL_MS;
  }
  return SLIT_MEMORY_CACHE_TTL_MS;
}

function getFreshSlitCache<T>(key: string): T | null {
  const entry = slitMemoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > getSlitCacheTtlMs(key)) {
    return null;
  }
  return entry.data as T;
}

function getAnySlitCache<T>(key: string): T | null {
  const entry = slitMemoryCache.get(key);
  return entry ? (entry.data as T) : null;
}

function setSlitCache<T>(key: string, data: T): void {
  slitMemoryCache.set(key, { data, fetchedAt: Date.now() });
  if (key === SAP_CHUNKS_COLLECTION) {
    void writeIdbCache(`${SLIT_IDB_PREFIX}${key}`, data);
  }
}

export function invalidateSlitMemoryCache(keyOrPrefix?: string): void {
  if (!keyOrPrefix) {
    for (const k of Array.from(slitMemoryCache.keys())) {
      if (k !== SAP_CHUNKS_COLLECTION) {
        slitMemoryCache.delete(k);
      }
    }
    return;
  }
  const rootCollection = keyOrPrefix.split("/")[0];
  for (const k of Array.from(slitMemoryCache.keys())) {
    if (k === keyOrPrefix || k === rootCollection || k.startsWith(`${rootCollection}/`)) {
      slitMemoryCache.delete(k);
    }
  }
  if (rootCollection === SAP_CHUNKS_COLLECTION) {
    void deleteIdbCache(`${SLIT_IDB_PREFIX}${SAP_CHUNKS_COLLECTION}`);
  }
}

async function runSlitD1WriteWithGuard(
  writeFn: () => Promise<void>,
  path: string
): Promise<boolean> {
  try {
    const timeoutPromise = new Promise<"timeout">((resolve) =>
      setTimeout(() => resolve("timeout"), 25_000)
    );
    const result = await Promise.race([
      writeFn().then(() => "ok" as const),
      timeoutPromise,
    ]);
    if (result === "timeout") {
      return false;
    }
    invalidateSlitMemoryCache(path);
    return true;
  } catch (error) {
    console.warn(`D1 slit write failed (${path}):`, error);
    return false;
  }
}

// ============================================================================
// Shared Real-Time Mode & TMT Recheck Stream
// ============================================================================
const CLOUD_REALTIME_STORAGE_KEY = "tmt_wms_cloud_realtime_enabled_v1";
const activeSlitListeners = new Map<string, () => void>();
const realtimeModeSubscribers = new Set<(enabled: boolean) => void>();

let cloudRealtimeEnabled: boolean = (() => {
  if (typeof window === "undefined") return false;
  try {
    const saved = window.localStorage.getItem(CLOUD_REALTIME_STORAGE_KEY);
    return saved === "true";
  } catch {
    return false;
  }
})();

export function unsubscribeAllFirestoreListeners(): void {
  activeSlitListeners.forEach((unsub) => {
    try {
      unsub();
    } catch {
      // ignore cleanup error
    }
  });
  activeSlitListeners.clear();
}

export function getCloudRealtimeEnabled(): boolean {
  return cloudRealtimeEnabled;
}

export function setCloudRealtimeEnabled(enabled: boolean): void {
  if (cloudRealtimeEnabled === enabled) return;
  cloudRealtimeEnabled = enabled;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CLOUD_REALTIME_STORAGE_KEY, enabled ? "true" : "false");
    } catch {
      // ignore storage error
    }
  }
  if (!enabled) {
    unsubscribeAllFirestoreListeners();
    if (sharedPollInterval) {
      clearInterval(sharedPollInterval);
      sharedPollInterval = null;
    }
  } else {
    ensureSharedRealtimeStream();
  }
  realtimeModeSubscribers.forEach((cb) => {
    try {
      cb(enabled);
    } catch {
      // ignore
    }
  });
}

export function subscribeCloudRealtimeMode(cb: (enabled: boolean) => void): () => void {
  realtimeModeSubscribers.add(cb);
  return () => {
    realtimeModeSubscribers.delete(cb);
  };
}

export interface SlitQueryOptions {
  onlyPositiveStock?: boolean;
  dateFilter?: string;
  endDateFilter?: string;
  forceRefresh?: boolean;
}

function normalizeScanTimestampYMD(rawTs?: string): string {
  const now = new Date();
  const fallbackYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const fallbackTime = now.toTimeString().slice(0, 8);
  if (!rawTs || !rawTs.trim() || rawTs.trim() === "-") {
    return `${fallbackYmd} ${fallbackTime}`;
  }
  const s = rawTs.trim();
  const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(.*)$/);
  if (mIso) {
    let y = parseInt(mIso[1], 10);
    if (y > 2400) y -= 543;
    const mm = String(parseInt(mIso[2], 10)).padStart(2, "0");
    const dd = String(parseInt(mIso[3], 10)).padStart(2, "0");
    const rest = (mIso[4] || "").trim() || fallbackTime;
    return `${y}-${mm}-${dd} ${rest}`;
  }
  const mDmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(.*)$/);
  if (mDmy) {
    let y = parseInt(mDmy[3], 10);
    if (y > 2400) y -= 543;
    const mm = String(parseInt(mDmy[2], 10)).padStart(2, "0");
    const dd = String(parseInt(mDmy[1], 10)).padStart(2, "0");
    const rest = (mDmy[4] || "").trim() || fallbackTime;
    return `${y}-${mm}-${dd} ${rest}`;
  }
  if (/^\d{1,2}:\d{2}/.test(s)) {
    return `${fallbackYmd} ${s}`;
  }
  return s;
}

// ============================================================================
// TMT Recheck legacy local Express stream (unchanged behavior)
// ============================================================================
type TmtRecheckPayload = { activeVehicles: any[]; completedReports: any[]; updatedAt: string };
const tmtRecheckListeners = new Set<(data: TmtRecheckPayload) => void>();
let latestTmtRecheckPayload: TmtRecheckPayload | null = null;
let sharedPollInterval: ReturnType<typeof setInterval> | null = null;
let backendApiAvailable = true;

function pollTmtRecheck(): void {
  if (typeof window === "undefined" || !backendApiAvailable) return;
  fetch("/api/tmt-recheck", { cache: "no-store" })
    .then((res) => {
      const ct = res.headers.get("content-type") || "";
      if (!res.ok || !ct.includes("application/json")) {
        backendApiAvailable = false;
        if (sharedPollInterval) {
          clearInterval(sharedPollInterval);
          sharedPollInterval = null;
        }
        return null;
      }
      return res.json();
    })
    .then((data) => {
      if (!data || typeof data !== "object") return;
      const payload: TmtRecheckPayload = {
        activeVehicles: Array.isArray(data.activeVehicles) ? data.activeVehicles : [],
        completedReports: Array.isArray(data.completedReports) ? data.completedReports : [],
        updatedAt: String(data.updatedAt || ""),
      };
      latestTmtRecheckPayload = payload;
      tmtRecheckListeners.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // ignore
        }
      });
    })
    .catch(() => {
      backendApiAvailable = false;
    });
}

function ensureSharedRealtimeStream(): void {
  if (typeof window === "undefined" || !backendApiAvailable || !cloudRealtimeEnabled) return;
  if (tmtRecheckListeners.size === 0) return;
  pollTmtRecheck();
  if (!sharedPollInterval) {
    sharedPollInterval = setInterval(pollTmtRecheck, 5000);
  }
}

// ============================================================================
// Payload Sanitizers
// ============================================================================
function sanitizeRecordPayload(r: SlitBarcodeRecord): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: String(r.id || `REC-${Date.now()}`),
    mode: r.mode || "inbound",
    scanTimestamp: normalizeScanTimestampYMD(r.scanTimestamp),
    batch: String(r.batch || "").trim().toUpperCase().slice(0, 32),
    machine: String(r.machine || "SM01").slice(0, 32),
    location: String(r.location || "WH1").slice(0, 64),
    weightKg: typeof r.weightKg === "number" && !isNaN(r.weightKg) ? r.weightKg : 0,
    hasSapData: Boolean(r.hasSapData),
    updatedAt: new Date().toISOString(),
  };

  payload.previousLocation = r.previousLocation ? String(r.previousLocation).slice(0, 64) : "";
  payload.orderNo = r.orderNo ? String(r.orderNo).slice(0, 64) : "";
  if (r.transferDocNo) payload.transferDocNo = String(r.transferDocNo).trim().slice(0, 64);
  if (r.certThickness) payload.certThickness = String(r.certThickness).slice(0, 32);
  if (r.width) payload.width = String(r.width).slice(0, 32);
  if (r.unrestricted) payload.unrestricted = String(r.unrestricted).slice(0, 64);
  if (r.grade) payload.grade = String(r.grade).slice(0, 64);
  if (r.manufacturer) payload.manufacturer = String(r.manufacturer).slice(0, 64);
  if (r.storageLocation) payload.storageLocation = String(r.storageLocation).slice(0, 64);
  if (r.salesDoc) payload.salesDoc = String(r.salesDoc).slice(0, 64);
  if (r.materialNo) payload.materialNo = String(r.materialNo).slice(0, 64);
  if (r.targetThickness) payload.targetThickness = String(r.targetThickness).slice(0, 32);
  if (r.qualityClass) payload.qualityClass = String(r.qualityClass).slice(0, 32);
  if (r.description) payload.description = String(r.description).slice(0, 256);
  if (r.coilNo) payload.coilNo = String(r.coilNo).slice(0, 64);
  if (r.scannedBy) payload.scannedBy = String(r.scannedBy).trim().slice(0, 128);
  payload.conditionText = r.conditionText ? String(r.conditionText).slice(0, 128) : "";

  return stripUndefinedDeep(payload);
}

const LEGACY_SLIT_LOCAL_STORAGE_KEYS = [
  "tmt_wms_slit_inbound_records",
  "tmt_wms_slit_outbound_records",
  "tmt_wms_slit_pick_lists",
  "tmt_wms_space_management_data_v1",
  "tmt_wms_synced_picklist_orders_v1",
  "tmt_wms_cloud_picklists_init_v1",
  "tmt_wms_cloud_outbound_init_v1",
  "tmt_wms_cloud_inbound_init_v1",
  "tmt_wms_slit_deleted_return_batches",
];

export function clearLegacySlitLocalStorage(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      for (const key of LEGACY_SLIT_LOCAL_STORAGE_KEYS) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore
  }
}

// ============================================================================
// Inbound (Cloudflare D1 + SSE)
// ============================================================================
export function subscribeToSlitInbound(
  onData: (records: SlitBarcodeRecord[]) => void,
  onError?: (err: unknown) => void,
  options?: SlitQueryOptions
): () => void {
  let isDisposed = false;
  let lastSerialized = "";

  const applyClientFilterSafety = (rawRecords: SlitBarcodeRecord[]): SlitBarcodeRecord[] => {
    let filtered = rawRecords;
    if (options?.onlyPositiveStock) {
      filtered = filtered.filter((r) => (Number(r.weightKg) || 0) > 0);
    }
    if (options?.dateFilter && options.dateFilter.trim()) {
      const startD = options.dateFilter.trim();
      const endD = (options.endDateFilter || startD).trim();
      filtered = filtered.filter((r) => {
        const norm = normalizeScanTimestampYMD(r.scanTimestamp).slice(0, 10);
        return norm >= startD && norm <= endD;
      });
    }
    return filtered;
  };

  const emitSorted = (rawRecords: SlitBarcodeRecord[]) => {
    if (isDisposed) return;
    const filtered = applyClientFilterSafety(rawRecords);
    const sorted = [...filtered].sort((a, b) =>
      (b.scanTimestamp || "").localeCompare(a.scanTimestamp || "")
    );
    const serialized = JSON.stringify(sorted);
    if (serialized !== lastSerialized) {
      lastSerialized = serialized;
      onData(sorted);
    }
  };

  const startDate = options?.dateFilter?.trim() || undefined;
  const endDate = startDate ? (options?.endDateFilter || startDate).trim() : undefined;
  const isFullQuery = !options?.onlyPositiveStock && !startDate;

  const fetchFromD1 = () => {
    d1SlitFetchInbound<SlitBarcodeRecord>({
      onlyPositive: Boolean(options?.onlyPositiveStock),
      startDate,
      endDate,
    })
      .then((records) => {
        if (isDisposed) return;
        if (isFullQuery) {
          setSlitCache(INBOUND_COLLECTION, records);
        }
        emitSorted(records);
      })
      .catch((error) => {
        if (isDisposed) return;
        onError?.(error);
      });
  };

  const cachedFull = !options?.forceRefresh
    ? getFreshSlitCache<SlitBarcodeRecord[]>(INBOUND_COLLECTION)
    : null;
  if (cachedFull) {
    emitSorted(cachedFull);
    if (!cloudRealtimeEnabled) {
      return () => {
        isDisposed = true;
      };
    }
  } else {
    const warmInbound = getAnySlitCache<SlitBarcodeRecord[]>(INBOUND_COLLECTION);
    if (warmInbound) {
      emitSorted(warmInbound);
    }
  }

  fetchFromD1();

  const unsubSse = cloudRealtimeEnabled
    ? subscribeD1AdminEvent("d1_slit_inbound_updated", () => {
        if (!isDisposed) fetchFromD1();
      })
    : () => {};

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

// ============================================================================
// Outbound (Cloudflare D1 + SSE)
// ============================================================================
export function subscribeToSlitOutbound(
  onData: (records: SlitBarcodeRecord[]) => void,
  onError?: (err: unknown) => void,
  options?: SlitQueryOptions
): () => void {
  let isDisposed = false;
  let lastSerialized = "";

  const applyClientFilterSafety = (rawRecords: SlitBarcodeRecord[]): SlitBarcodeRecord[] => {
    if (options?.dateFilter && options.dateFilter.trim()) {
      const startD = options.dateFilter.trim();
      const endD = (options.endDateFilter || startD).trim();
      return rawRecords.filter((r) => {
        const norm = normalizeScanTimestampYMD(r.scanTimestamp).slice(0, 10);
        return norm >= startD && norm <= endD;
      });
    }
    return rawRecords;
  };

  const emitSorted = (rawRecords: SlitBarcodeRecord[]) => {
    if (isDisposed) return;
    const filtered = applyClientFilterSafety(rawRecords);
    const sorted = [...filtered].sort((a, b) =>
      (b.scanTimestamp || "").localeCompare(a.scanTimestamp || "")
    );
    const serialized = JSON.stringify(sorted);
    if (serialized !== lastSerialized) {
      lastSerialized = serialized;
      onData(sorted);
    }
  };

  const startDate = options?.dateFilter?.trim() || undefined;
  const endDate = startDate ? (options?.endDateFilter || startDate).trim() : undefined;
  const isFullQuery = !startDate;

  const fetchFromD1 = () => {
    d1SlitFetchOutbound<SlitBarcodeRecord>({ startDate, endDate })
      .then((records) => {
        if (isDisposed) return;
        if (isFullQuery) {
          setSlitCache(OUTBOUND_COLLECTION, records);
        }
        emitSorted(records);
      })
      .catch((error) => {
        if (isDisposed) return;
        onError?.(error);
      });
  };

  const cachedFull = !options?.forceRefresh
    ? getFreshSlitCache<SlitBarcodeRecord[]>(OUTBOUND_COLLECTION)
    : null;
  if (cachedFull) {
    emitSorted(cachedFull);
    if (!cloudRealtimeEnabled) {
      return () => {
        isDisposed = true;
      };
    }
  } else {
    const warmOutbound = getAnySlitCache<SlitBarcodeRecord[]>(OUTBOUND_COLLECTION);
    if (warmOutbound) {
      emitSorted(warmOutbound);
    }
  }

  fetchFromD1();

  const unsubSse = cloudRealtimeEnabled
    ? subscribeD1AdminEvent("d1_slit_outbound_updated", () => {
        if (!isDisposed) fetchFromD1();
      })
    : () => {};

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

// ============================================================================
// Pick Lists (Cloudflare D1 + SSE)
// ============================================================================
function getPickListVerifiedScore(order: PickListOrder): number {
  const items = Array.isArray(order.items) ? order.items : [];
  let score = order.status === "completed" ? 10000 : order.status === "in_progress" ? 100 : 0;
  for (const item of items) {
    if (item.machineIssued) score += 10;
    else if (item.status === "verified") score += 2;
    else if (item.status === "scanned") score += 1;
  }
  return score;
}

function dedupeAndSortPickLists(rawOrders: PickListOrder[]): PickListOrder[] {
  const byOrderNo = new Map<string, PickListOrder>();
  for (const ord of rawOrders) {
    if (!ord) continue;
    const key = (ord.orderNo || ord.id || "").trim().toUpperCase();
    if (!key) continue;
    const existing = byOrderNo.get(key);
    if (!existing) {
      byOrderNo.set(key, ord);
      continue;
    }
    const existingUpdated = String((existing as PickListOrder & { updatedAt?: string }).updatedAt || "");
    const incomingUpdated = String((ord as PickListOrder & { updatedAt?: string }).updatedAt || "");
    if (incomingUpdated && existingUpdated) {
      if (incomingUpdated > existingUpdated) {
        byOrderNo.set(key, ord);
      } else if (
        incomingUpdated === existingUpdated &&
        getPickListVerifiedScore(ord) > getPickListVerifiedScore(existing)
      ) {
        byOrderNo.set(key, ord);
      }
    } else if (incomingUpdated && !existingUpdated) {
      byOrderNo.set(key, ord);
    } else if (getPickListVerifiedScore(ord) >= getPickListVerifiedScore(existing)) {
      byOrderNo.set(key, ord);
    }
  }
  return Array.from(byOrderNo.values()).sort((a, b) => {
    const timeA = `${a.createdDate || ""} ${a.createdAt || ""}`;
    const timeB = `${b.createdDate || ""} ${b.createdAt || ""}`;
    return timeB.localeCompare(timeA);
  });
}

export function subscribeToSlitPickLists(
  onData: (orders: PickListOrder[]) => void,
  onError?: (err: unknown) => void,
  options?: SlitQueryOptions
): () => void {
  let isDisposed = false;
  let lastSerialized = "";

  const applyClientFilterSafety = (rawOrders: PickListOrder[]): PickListOrder[] => {
    if (options?.dateFilter && options.dateFilter.trim()) {
      const startD = options.dateFilter.trim();
      const endD = (options.endDateFilter || startD).trim();
      return rawOrders.filter((o) => {
        const dStr = (o.createdDate || "").trim().slice(0, 10);
        return !dStr || (dStr >= startD && dStr <= endD);
      });
    }
    return rawOrders;
  };

  const emitSorted = (rawOrders: PickListOrder[]) => {
    if (isDisposed) return;
    const filtered = applyClientFilterSafety(rawOrders);
    const sorted = dedupeAndSortPickLists(filtered);
    const serialized = JSON.stringify(sorted);
    if (serialized !== lastSerialized) {
      lastSerialized = serialized;
      onData(sorted);
    }
  };

  const startDate = options?.dateFilter?.trim() || undefined;
  const endDate = startDate ? (options?.endDateFilter || startDate).trim() : undefined;
  const isFullQuery = !startDate;

  const fetchFromD1 = () => {
    d1SlitFetchPickLists<PickListOrder>({ startDate, endDate })
      .then((orders) => {
        if (isDisposed) return;
        const deduped = dedupeAndSortPickLists(orders);
        if (isFullQuery) {
          setSlitCache(PICKLIST_COLLECTION, deduped);
        }
        emitSorted(deduped);
      })
      .catch((error) => {
        if (isDisposed) return;
        onError?.(error);
      });
  };

  const cachedFull = !options?.forceRefresh
    ? getFreshSlitCache<PickListOrder[]>(PICKLIST_COLLECTION)
    : null;
  if (cachedFull) {
    emitSorted(cachedFull);
    if (!cloudRealtimeEnabled) {
      return () => {
        isDisposed = true;
      };
    }
  } else {
    const warmPickLists = getAnySlitCache<PickListOrder[]>(PICKLIST_COLLECTION);
    if (warmPickLists) {
      emitSorted(warmPickLists);
    }
  }

  fetchFromD1();

  const unsubSse = cloudRealtimeEnabled
    ? subscribeD1AdminEvent("d1_slit_picklists_updated", () => {
        if (!isDisposed) fetchFromD1();
      })
    : () => {};

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

// ============================================================================
// Inbound / Outbound / PickList Mutations (Cloudflare D1)
// ============================================================================
export async function saveInboundRecordToCloud(record: SlitBarcodeRecord): Promise<void> {
  const docId = sanitizeDocId(record.id || `IN-${record.batch}-${Date.now()}`);
  const payload = sanitizeRecordPayload({ ...record, id: docId });
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncInbound({ upserts: [payload] });
    },
    `${INBOUND_COLLECTION}/${docId}`
  );
}

export async function saveOutboundRecordToCloud(record: SlitBarcodeRecord): Promise<void> {
  const docId = sanitizeDocId(record.id || `OUT-${record.batch}-${Date.now()}`);
  const payload = sanitizeRecordPayload({ ...record, id: docId, mode: "outbound" });
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncOutbound({ upserts: [payload] });
    },
    `${OUTBOUND_COLLECTION}/${docId}`
  );
}

export async function batchSaveInboundToCloud(records: SlitBarcodeRecord[]): Promise<void> {
  if (records.length === 0) return;
  const payloads = records.map((r) => {
    const docId = sanitizeDocId(r.id || `IN-${r.batch}-${Date.now()}`);
    return sanitizeRecordPayload({ ...r, id: docId });
  });
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncInbound({ upserts: payloads });
    },
    INBOUND_COLLECTION
  );
}

export async function batchSaveOutboundToCloud(records: SlitBarcodeRecord[]): Promise<void> {
  if (records.length === 0) return;
  const payloads = records.map((r) => {
    const docId = sanitizeDocId(r.id || `OUT-${r.batch}-${Date.now()}`);
    return sanitizeRecordPayload({ ...r, id: docId, mode: "outbound" });
  });
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncOutbound({ upserts: payloads });
    },
    OUTBOUND_COLLECTION
  );
}

export async function deleteRecordFromCloud(
  collectionName: "slit_inbound" | "slit_outbound",
  id: string
): Promise<void> {
  const docId = sanitizeDocId(id);
  await runSlitD1WriteWithGuard(
    async () => {
      if (collectionName === "slit_inbound") {
        await d1SlitSyncInbound({ deleteIds: [docId] });
      } else {
        await d1SlitSyncOutbound({ deleteIds: [docId] });
      }
    },
    `${collectionName}/${docId}`
  );
}

function sanitizePickListOrderPayload(order: PickListOrder): Record<string, unknown> {
  const docId = sanitizeDocId(order.id || `ORD-${order.orderNo}`);
  const rawItems = Array.isArray(order.items) ? order.items : [];
  const cleanItems = rawItems.map((item, idx) => {
    const cleanItem: Record<string, unknown> = {
      id: String(item.id || `PLI-${docId}-${idx}`),
      bomItem: String(item.bomItem || ""),
      material: String(item.material || ""),
      description: String(item.description || ""),
      reqQty: typeof item.reqQty === "number" && !isNaN(item.reqQty) ? item.reqQty : 0,
      unit: String(item.unit || "KG"),
      itemCategory: String(item.itemCategory || ""),
      operation: String(item.operation || ""),
      sequence: String(item.sequence || ""),
      plant: String(item.plant || ""),
      storageLocation: String(item.storageLocation || ""),
      batch: String(item.batch || "").trim().toUpperCase(),
      status:
        item.status === "verified"
          ? "verified"
          : item.status === "scanned"
          ? "scanned"
          : "pending",
      machineIssued: Boolean(item.machineIssued),
    };
    if (item.scannedAt) cleanItem.scannedAt = String(item.scannedAt);
    if (item.scannedBy) cleanItem.scannedBy = String(item.scannedBy).trim().slice(0, 128);
    if (item.confirmedBy) cleanItem.confirmedBy = String(item.confirmedBy).trim().slice(0, 128);
    if (item.confirmedAt) cleanItem.confirmedAt = String(item.confirmedAt).trim().slice(0, 64);
    if (item.machineIssuedAt) cleanItem.machineIssuedAt = String(item.machineIssuedAt);
    if (item.machineIssuedBy) cleanItem.machineIssuedBy = String(item.machineIssuedBy).trim().slice(0, 128);
    if (item.deliveryStatus === "in_transit" || item.deliveryStatus === "delivered") {
      cleanItem.deliveryStatus = item.deliveryStatus;
    }
    if (item.mhTransferId) cleanItem.mhTransferId = String(item.mhTransferId).slice(0, 128);
    if (item.deliveredAt) cleanItem.deliveredAt = String(item.deliveredAt).slice(0, 64);
    if (item.deliveredBy) cleanItem.deliveredBy = String(item.deliveredBy).slice(0, 128);
    if (item.deliveredVehicle) cleanItem.deliveredVehicle = String(item.deliveredVehicle).slice(0, 64);
    return stripUndefinedDeep(cleanItem);
  });

  const validCheckPool = cleanItems.filter((i) =>
    Boolean(i.batch && /^[A-Za-z0-9]{10}$/.test(String(i.batch).trim()))
  );
  const pool = validCheckPool.length > 0 ? validCheckPool : cleanItems;
  const allVerified = pool.length > 0 && pool.every((i) => i.status === "verified");
  const someProgressed = pool.some(
    (i) => i.status === "verified" || i.status === "scanned"
  );

  const resolvedStatus =
    order.status === "completed" || allVerified
      ? "completed"
      : order.status === "in_progress" || someProgressed
      ? "in_progress"
      : "pending";

  const payload: Record<string, unknown> = {
    id: docId,
    orderNo: String(order.orderNo || "").trim().slice(0, 64),
    machineId: String(order.machineId || "TM01").trim(),
    machineType: order.machineType || "pipe",
    createdAt: String(order.createdAt || ""),
    createdDate: String(order.createdDate || ""),
    status: resolvedStatus,
    items: cleanItems,
    operatorDismissed: Boolean(order.operatorDismissed),
    updatedAt: new Date().toISOString(),
  };

  if (order.isTemporary !== undefined) payload.isTemporary = Boolean(order.isTemporary);
  if (order.matchedOrderNo) payload.matchedOrderNo = String(order.matchedOrderNo).slice(0, 64);
  if (order.confirmedBy) payload.confirmedBy = String(order.confirmedBy).trim().slice(0, 128);
  if (order.confirmedAt) payload.confirmedAt = String(order.confirmedAt).trim().slice(0, 64);

  return stripUndefinedDeep(payload);
}

export async function savePickListToCloud(order: PickListOrder): Promise<void> {
  const docId = sanitizeDocId(order.id || `ORD-${order.orderNo}`);
  const payload = sanitizePickListOrderPayload(order);
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncPickLists({ orders: [payload] });
    },
    `${PICKLIST_COLLECTION}/${docId}`
  );
}

export async function markSlitPickListBatchesDelivered(params: {
  orderDocId?: string;
  orderNo: string;
  batches?: string[];
  mhTransferId: string;
  deliveredBy: string;
  deliveredVehicle: string;
  deliveredAt: string;
}): Promise<boolean> {
  const cleanOrderNo = String(params.orderNo || "").trim().toUpperCase();
  const docId = sanitizeDocId(params.orderDocId || `ORD-${cleanOrderNo}`);
  const batchSet = new Set(
    (params.batches || []).map((b) => String(b || "").trim().toUpperCase()).filter(Boolean)
  );

  try {
    const targetOrder = await d1SlitLookupPickList<PickListOrder>({
      id: docId,
      orderNo: cleanOrderNo,
    });
    if (!targetOrder || !Array.isArray(targetOrder.items)) {
      return false;
    }

    let changed = false;
    const updatedItems = targetOrder.items.map((item) => {
      const bKey = String(item.batch || "").trim().toUpperCase();
      const shouldMark =
        batchSet.size > 0
          ? batchSet.has(bKey)
          : item.status === "verified" && item.deliveryStatus !== "delivered";
      if (!shouldMark) return item;
      changed = true;
      return {
        ...item,
        deliveryStatus: "delivered" as const,
        mhTransferId: params.mhTransferId,
        deliveredAt: params.deliveredAt,
        deliveredBy: params.deliveredBy,
        deliveredVehicle: params.deliveredVehicle,
      };
    });

    if (!changed) return true;

    await savePickListToCloud({
      ...targetOrder,
      items: updatedItems,
    });
    return true;
  } catch (error) {
    console.warn("markSlitPickListBatchesDelivered failed:", error);
    return false;
  }
}

export async function batchSavePickListsToCloud(orders: PickListOrder[]): Promise<void> {
  if (orders.length === 0) return;
  const payloads = orders.map((o) => sanitizePickListOrderPayload(o));
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncPickLists({ orders: payloads });
    },
    PICKLIST_COLLECTION
  );
}

export async function deletePickListFromCloud(orderIdOrNo: string): Promise<void> {
  const trimmed = orderIdOrNo.trim();
  if (!trimmed) return;
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitDeletePickList(trimmed);
    },
    PICKLIST_COLLECTION
  );
}

export async function deleteOutboundByOrderOrBatchesFromCloud(
  orderNo: string,
  batches: string[]
): Promise<void> {
  const cleanOrderNo = orderNo.trim().toUpperCase();
  const cleanBatches = batches.map((b) => b.trim().toUpperCase()).filter(Boolean);
  if (!cleanOrderNo && cleanBatches.length === 0) return;
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncOutbound({
        deleteOrderNo: cleanOrderNo || undefined,
        deleteBatches: cleanBatches,
      });
    },
    OUTBOUND_COLLECTION
  );
}

export async function deleteInboundByBatchesFromCloud(batches: string[]): Promise<void> {
  const cleanBatches = batches.map((b) => b.trim().toUpperCase()).filter(Boolean);
  if (cleanBatches.length === 0) return;
  await runSlitD1WriteWithGuard(
    async () => {
      await d1SlitSyncInbound({ deleteBatches: cleanBatches });
    },
    INBOUND_COLLECTION
  );
}

// ============================================================================
// SAP Master Chunks (Cloudflare D1 + SSE)
// ============================================================================
function sanitizeSapMasterItem(item: SapMasterItem): SapMasterItem {
  const safeWeight =
    typeof item.weightKg === "number" && !isNaN(item.weightKg) && item.weightKg >= 0 && item.weightKg <= 100000
      ? item.weightKg
      : 0;
  return {
    batch: String(item.batch || "").trim().toUpperCase().slice(0, 32),
    salesDoc: String(item.salesDoc || "").trim().slice(0, 64),
    materialNo: String(item.materialNo || "").trim().slice(0, 64),
    certThickness: String(item.certThickness || "").trim().slice(0, 32),
    storageLocation: String(item.storageLocation || "").trim().slice(0, 64),
    targetThickness: String(item.targetThickness || "").trim().slice(0, 32),
    width: String(item.width || "").trim().slice(0, 32),
    weightKg: safeWeight,
    unrestricted: String(item.unrestricted || `${safeWeight.toLocaleString()} kg`).trim().slice(0, 64),
    qualityClass: String(item.qualityClass || "").trim().slice(0, 32),
    grade: String(item.grade || "").trim().slice(0, 64),
    manufacturer: String(item.manufacturer || "").trim().slice(0, 64),
    description: String(item.description || "").trim().slice(0, 256),
    coilNo: String(item.coilNo || "").trim().slice(0, 64),
    conditionText: String(item.conditionText || "").trim().slice(0, 128),
  };
}

export interface SlitSapChunkDoc {
  id: string;
  chunkIndex: number;
  totalChunks: number;
  totalItems: number;
  itemCount: number;
  items: SapMasterItem[];
  updatedAt: string;
}

export function subscribeToSlitSapMaster(
  onData: (items: SapMasterItem[], chunkCount: number) => void,
  onError?: (err: unknown) => void,
  options?: { forceRefresh?: boolean }
): () => void {
  let isDisposed = false;

  const fetchFromD1 = async () => {
    try {
      const chunks = await d1SlitFetchSap();
      if (isDisposed) return;
      const allItems: SapMasterItem[] = [];
      for (const ch of chunks) {
        if (Array.isArray(ch.items)) {
          for (const itm of ch.items as SapMasterItem[]) {
            if (itm && itm.batch) {
              allItems.push(itm);
            }
          }
        }
      }
      setSlitCache(SAP_CHUNKS_COLLECTION, { items: allItems, chunkCount: chunks.length });
      onData(allItems, chunks.length);
    } catch (error) {
      if (isDisposed) return;
      onError?.(error);
    }
  };

  const cachedSap = !options?.forceRefresh
    ? getFreshSlitCache<{ items: SapMasterItem[]; chunkCount: number }>(SAP_CHUNKS_COLLECTION)
    : null;

  if (cachedSap) {
    onData(cachedSap.items, cachedSap.chunkCount);
    if (!cloudRealtimeEnabled) {
      return () => {
        isDisposed = true;
      };
    }
  } else {
    void (async () => {
      const idbEntry = await readIdbCacheEntry<{ items: SapMasterItem[]; chunkCount: number }>(
        `${SLIT_IDB_PREFIX}${SAP_CHUNKS_COLLECTION}`
      );
      if (isDisposed) return;
      if (idbEntry && idbEntry.data && Array.isArray(idbEntry.data.items)) {
        slitMemoryCache.set(SAP_CHUNKS_COLLECTION, {
          data: idbEntry.data,
          fetchedAt: idbEntry.fetchedAt,
        });
        onData(idbEntry.data.items, idbEntry.data.chunkCount);
        if (!options?.forceRefresh && Date.now() - idbEntry.fetchedAt <= SLIT_STATIC_CACHE_TTL_MS) {
          return;
        }
      }
      await fetchFromD1();
    })();
  }

  const unsubSse = cloudRealtimeEnabled
    ? subscribeD1AdminEvent("d1_slit_sap_updated", () => {
        if (!isDisposed) void fetchFromD1();
      })
    : () => {};

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

export async function saveSapMasterChunksToCloud(
  items: SapMasterItem[]
): Promise<{ chunkCount: number; itemCount: number }> {
  const dedupMap = new Map<string, SapMasterItem>();
  for (const raw of items) {
    if (!raw || !raw.batch) continue;
    const cleaned = sanitizeSapMasterItem(raw);
    if (cleaned.batch) {
      dedupMap.set(cleaned.batch, cleaned);
    }
  }
  const cleanItems = Array.from(dedupMap.values());
  const totalItems = cleanItems.length;
  const totalChunks = totalItems === 0 ? 0 : Math.ceil(totalItems / SAP_CHUNK_SIZE);
  const nowIso = new Date().toISOString();

  await runSlitD1WriteWithGuard(async () => {
    const keepIds: string[] = [];
    for (let idx = 0; idx < totalChunks; idx++) {
      const slice = cleanItems.slice(idx * SAP_CHUNK_SIZE, (idx + 1) * SAP_CHUNK_SIZE);
      const docId = `SAP_CHUNK_${String(idx + 1).padStart(4, "0")}`;
      keepIds.push(docId);
      await d1SlitPutSapChunk({
        chunkId: docId,
        chunkIndex: idx,
        totalChunks,
        totalItems,
        items: slice,
        updatedAt: nowIso,
      });
    }
    await d1SlitFinalizeSapChunks({ keepIds, totalItems });
  }, SAP_CHUNKS_COLLECTION);

  return { chunkCount: totalChunks, itemCount: totalItems };
}

export async function clearSapMasterChunksFromCloud(): Promise<void> {
  await runSlitD1WriteWithGuard(async () => {
    await d1SlitClearSap();
  }, SAP_CHUNKS_COLLECTION);
}

// ============================================================================
// Warehouse Space Config (Cloudflare D1 + SSE)
// ============================================================================
export interface SlitWarehouseSpaceSummaryBuilding {
  buildingId: "H" | "F" | "E9" | "E10" | "I";
  buildingNameTh: string;
  maxCapacityTons: number;
  usedSpaceTons: number;
  remainingSpaceTons: number;
  totalBaskets: number;
  usedBaskets: number;
  totalCoils: number;
  percent: number;
  spaceUsagePercent: number;
}

export interface SlitWarehouseSpaceSummarySnapshot {
  totalMaxCapacityTons: number;
  totalUsedSpaceTons: number;
  totalRemainingSpaceTons: number;
  totalBaskets: number;
  totalUsedBaskets: number;
  totalCoils: number;
  basketPercent: number;
  spacePercent: number;
  buildings: SlitWarehouseSpaceSummaryBuilding[];
}

export interface SlitWarehouseSpaceCloudDoc {
  id: string;
  buildingMaxCapacityTons?: Record<"H" | "F" | "E9" | "E10" | "I", number>;
  masterLayout?: MasterBuildingLayout[];
  statusOverrides?: Record<string, { status: string; notes?: string; lastUpdated?: string }>;
  summarySnapshot?: SlitWarehouseSpaceSummarySnapshot;
  updatedAt: string;
}

const LOCAL_CAP_STORAGE_KEY = "tmt_wms_building_max_capacity_tons_v1";
const LOCAL_CAP_UPDATED_AT_KEY = "tmt_wms_building_max_capacity_updated_at_v1";

export function subscribeToSlitSpaceConfig(
  onData: (config: SlitWarehouseSpaceCloudDoc | null) => void,
  onError?: (err: unknown) => void
): () => void {
  let isDisposed = false;

  const fetchConfig = () => {
    d1SlitFetchConfig<SlitWarehouseSpaceCloudDoc>(SPACE_CONFIG_DOC_ID)
      .then((doc) => {
        if (isDisposed) return;
        if (doc?.buildingMaxCapacityTons && typeof window !== "undefined" && window.localStorage) {
          try {
            window.localStorage.setItem(
              LOCAL_CAP_STORAGE_KEY,
              JSON.stringify(doc.buildingMaxCapacityTons)
            );
            window.localStorage.setItem(LOCAL_CAP_UPDATED_AT_KEY, doc.updatedAt || new Date().toISOString());
          } catch {
            // ignore
          }
        }
        onData(doc);
      })
      .catch((error) => {
        if (isDisposed) return;
        onError?.(error);
      });
  };

  fetchConfig();

  const unsubSse = cloudRealtimeEnabled
    ? subscribeD1AdminEvent("d1_slit_configs_updated", (payload) => {
        if (!isDisposed && (!payload?.id || payload.id === SPACE_CONFIG_DOC_ID)) {
          fetchConfig();
        }
      })
    : () => {};

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

let pendingSpacePayload: Record<string, unknown> | null = null;
let spaceDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export async function saveSlitSpaceConfigToCloud(
  partial: Partial<Omit<SlitWarehouseSpaceCloudDoc, "id" | "updatedAt">>
): Promise<void> {
  const nowIso = new Date().toISOString();
  const payload = stripUndefinedDeep({
    id: SPACE_CONFIG_DOC_ID,
    ...partial,
    updatedAt: nowIso,
  });

  if (partial.buildingMaxCapacityTons && typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(LOCAL_CAP_UPDATED_AT_KEY, nowIso);
    } catch {
      // ignore
    }
  }

  pendingSpacePayload = {
    ...(pendingSpacePayload || {}),
    ...payload,
    ...(partial.buildingMaxCapacityTons
      ? {
          buildingMaxCapacityTons: {
            ...((pendingSpacePayload?.buildingMaxCapacityTons as Record<string, unknown>) || {}),
            ...partial.buildingMaxCapacityTons,
          },
        }
      : {}),
    updatedAt: nowIso,
  };

  if (spaceDebounceTimer) {
    clearTimeout(spaceDebounceTimer);
  }

  spaceDebounceTimer = setTimeout(() => {
    spaceDebounceTimer = null;
    const toWrite = pendingSpacePayload;
    pendingSpacePayload = null;
    if (!toWrite) return;

    void runSlitD1WriteWithGuard(async () => {
      await d1SlitPutConfig(SPACE_CONFIG_DOC_ID, toWrite, { merge: true });
    }, `${SPACE_CONFIG_COLLECTION}/${SPACE_CONFIG_DOC_ID}`);
  }, 600);
}

// ============================================================================
// Machine Staging Config (Cloudflare D1 + SSE)
// ============================================================================
export interface SlitMachineStagingGroupSummary {
  totalMachines: number;
  totalRacks: number;
  totalCapacityMeters: number;
  totalCapacityTons: number;
  usedRacks: number;
  occupiedRacks: number;
  fullRacks: number;
  usedMeters: number;
  usedTons: number;
  availableRacks: number;
  availableMeters: number;
  availableTons: number;
  maintenanceRacks: number;
  maintenanceMeters: number;
  maintenanceTons: number;
  usagePercent: number;
}

export interface SlitMachineStagingSummarySnapshot {
  all: SlitMachineStagingGroupSummary;
  tm: SlitMachineStagingGroupSummary;
  cf: SlitMachineStagingGroupSummary;
}

export interface SlitMachineStagingCloudDoc {
  id: string;
  machines: MachineStagingConfig[];
  summarySnapshot?: SlitMachineStagingSummarySnapshot;
  productionStatus?: Record<
    string,
    {
      waitingMoveInActive: boolean;
      waitingMoveInCoils: number;
      waitingSlitActive: boolean;
      waitingSlitCoils: number;
    }
  >;
  updatedAt: string;
}

export function subscribeToSlitMachineStaging(
  onData: (docData: SlitMachineStagingCloudDoc | null) => void,
  onError?: (err: unknown) => void
): () => void {
  let isDisposed = false;

  const fetchConfig = () => {
    d1SlitFetchConfig<SlitMachineStagingCloudDoc>(MACHINE_STAGING_DOC_ID)
      .then((doc) => {
        if (isDisposed) return;
        onData(doc);
      })
      .catch((error) => {
        if (isDisposed) return;
        onError?.(error);
      });
  };

  fetchConfig();

  const unsubSse = cloudRealtimeEnabled
    ? subscribeD1AdminEvent("d1_slit_configs_updated", (payload) => {
        if (!isDisposed && (!payload?.id || payload.id === MACHINE_STAGING_DOC_ID)) {
          fetchConfig();
        }
      })
    : () => {};

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

let pendingMachinePayload: Record<string, unknown> | null = null;
let machineDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export async function saveSlitMachineStagingToCloud(
  partial: Partial<Omit<SlitMachineStagingCloudDoc, "id" | "updatedAt">>
): Promise<void> {
  const nowIso = new Date().toISOString();
  const payload = stripUndefinedDeep({
    id: MACHINE_STAGING_DOC_ID,
    ...partial,
    updatedAt: nowIso,
  });

  pendingMachinePayload = {
    ...(pendingMachinePayload || {}),
    ...payload,
    updatedAt: nowIso,
  };

  if (machineDebounceTimer) {
    clearTimeout(machineDebounceTimer);
  }

  machineDebounceTimer = setTimeout(() => {
    machineDebounceTimer = null;
    const toWrite = pendingMachinePayload;
    pendingMachinePayload = null;
    if (!toWrite) return;

    void runSlitD1WriteWithGuard(async () => {
      await d1SlitPutConfig(MACHINE_STAGING_DOC_ID, toWrite, { merge: true });
    }, `${SPACE_CONFIG_COLLECTION}/${MACHINE_STAGING_DOC_ID}`);
  }, 600);
}

// ============================================================================
// Full Reset & Legacy Compatibility Helpers
// ============================================================================
export async function clearAllSlitDataFromCloud(): Promise<void> {
  clearLegacySlitLocalStorage();
  invalidateSlitMemoryCache();
  await deleteIdbCache(`${SLIT_IDB_PREFIX}${SAP_CHUNKS_COLLECTION}`);
  await d1SlitClearAll();
}

export async function syncLocalDataToFirestoreIfEmpty(
  _localInbound?: SlitBarcodeRecord[],
  _localOutbound?: SlitBarcodeRecord[],
  _localPickLists?: PickListOrder[]
): Promise<void> {
  clearLegacySlitLocalStorage();
}

export function subscribeToTmtRecheck(
  callback: (data: { activeVehicles: any[]; completedReports: any[]; updatedAt: string }) => void
): () => void {
  tmtRecheckListeners.add(callback);
  ensureSharedRealtimeStream();
  if (latestTmtRecheckPayload) {
    try {
      callback(latestTmtRecheckPayload);
    } catch {
      // ignore
    }
  }
  return () => {
    tmtRecheckListeners.delete(callback);
  };
}

export async function syncTmtRecheckState(
  activeVehicles: any[],
  completedReports: any[]
): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      await fetch("/api/tmt-recheck/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activeVehicles, completedReports }),
      });
    } catch {
      // ignore
    }
  }
}

// ============================================================================
// Weight Ticket Running Sequence Persistence (localStorage + Cloudflare D1)
// ============================================================================
export const WEIGHT_TICKET_SEQ_DOC_ID = "weight_ticket_sequence";
const WEIGHT_TICKET_SEQ_LOCAL_KEY = "tmt_weight_ticket_sequence_v1";

export interface WeightTicketSequenceState {
  id: string;
  dateKey: string;
  lastSeq: number;
  lastTicketNo: string;
  updatedAt: string;
}

export function getTodayDdMmKey(date = new Date()): string {
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${d}${m}`;
}

export function parseTicketSequenceNumber(ticketNo: string, expectedDateKey = getTodayDdMmKey()): number {
  const raw = String(ticketNo || "").trim();
  if (!raw) return 0;
  if (raw.startsWith(expectedDateKey)) {
    const suffix = raw.slice(expectedDateKey.length);
    const parsed = parseInt(suffix, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  return 0;
}

export function getLocalWeightTicketSequence(dateKey = getTodayDdMmKey()): WeightTicketSequenceState {
  const emptyState: WeightTicketSequenceState = {
    id: WEIGHT_TICKET_SEQ_DOC_ID,
    dateKey,
    lastSeq: 0,
    lastTicketNo: "",
    updatedAt: "",
  };
  if (typeof window === "undefined") return emptyState;
  try {
    const raw = localStorage.getItem(WEIGHT_TICKET_SEQ_LOCAL_KEY);
    if (!raw) return emptyState;
    const parsed = JSON.parse(raw) as Partial<WeightTicketSequenceState>;
    if (parsed.dateKey !== dateKey) {
      return emptyState;
    }
    const seq =
      typeof parsed.lastSeq === "number" && Number.isFinite(parsed.lastSeq) && parsed.lastSeq > 0
        ? Math.floor(parsed.lastSeq)
        : 0;
    return {
      id: WEIGHT_TICKET_SEQ_DOC_ID,
      dateKey,
      lastSeq: seq,
      lastTicketNo: String(parsed.lastTicketNo || ""),
      updatedAt: String(parsed.updatedAt || ""),
    };
  } catch {
    return emptyState;
  }
}

function writeLocalWeightTicketSequence(state: WeightTicketSequenceState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(WEIGHT_TICKET_SEQ_LOCAL_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export async function loadWeightTicketSequence(dateKey = getTodayDdMmKey()): Promise<WeightTicketSequenceState> {
  const local = getLocalWeightTicketSequence(dateKey);
  try {
    const data = await d1SlitFetchConfig<Partial<WeightTicketSequenceState>>(WEIGHT_TICKET_SEQ_DOC_ID);
    if (data && data.dateKey === dateKey) {
      const cloudSeq =
        typeof data.lastSeq === "number" && Number.isFinite(data.lastSeq) && data.lastSeq > 0
          ? Math.floor(data.lastSeq)
          : 0;
      const mergedSeq = Math.max(local.lastSeq, cloudSeq);
      const mergedState: WeightTicketSequenceState = {
        id: WEIGHT_TICKET_SEQ_DOC_ID,
        dateKey,
        lastSeq: mergedSeq,
        lastTicketNo:
          cloudSeq >= local.lastSeq
            ? String(data.lastTicketNo || local.lastTicketNo)
            : local.lastTicketNo,
        updatedAt: String(data.updatedAt || local.updatedAt || ""),
      };
      writeLocalWeightTicketSequence(mergedState);
      return mergedState;
    }
  } catch {
    // fallback silently to local state if offline
  }
  return local;
}

export async function saveWeightTicketSequence(
  lastSeq: number,
  lastTicketNo: string,
  dateKey = getTodayDdMmKey()
): Promise<WeightTicketSequenceState> {
  const local = getLocalWeightTicketSequence(dateKey);
  const safeSeq = Math.max(local.lastSeq, Math.max(0, Math.floor(lastSeq)));
  const nowIso = new Date().toISOString();
  const state: WeightTicketSequenceState = {
    id: WEIGHT_TICKET_SEQ_DOC_ID,
    dateKey,
    lastSeq: safeSeq,
    lastTicketNo: safeSeq > local.lastSeq || !local.lastTicketNo ? lastTicketNo : local.lastTicketNo,
    updatedAt: nowIso,
  };

  writeLocalWeightTicketSequence(state);

  await runSlitD1WriteWithGuard(async () => {
    await d1SlitPutConfig(
      WEIGHT_TICKET_SEQ_DOC_ID,
      state as unknown as Record<string, unknown>,
      { merge: true }
    );
  }, `${SPACE_CONFIG_COLLECTION}/${WEIGHT_TICKET_SEQ_DOC_ID}`);

  return state;
}
