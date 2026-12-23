import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
  getDocsFromServer,
  query,
  where,
} from "firebase/firestore";
import { dbRm as db, handleFirestoreError, OperationType } from "./firebase";
import { scheduleLocalStorageJsonWrite } from "../utils/asyncStorageCache";
import { readIdbCacheEntry, writeIdbCache, deleteIdbCache } from "../utils/idbCache";
import { getActiveRecorderDisplay } from "./authWorkforceService";
import { formatNowTimestamp } from "./coilDataService";
import {
  fetchDailyBucketsFromFirestore,
  fetchStockChunksFromFirestore,
  subscribeDailyBucketsFromFirestore,
  subscribeStockChunksFromFirestore,
  upsertDailyBucketRecordsInFirestore,
  upsertDirtyStockChunksInFirestore,
} from "./warehouseChunkStore";

// ============================================================================
// Dedicated Firestore Collections for RM Steel Sheet (tmt-wms-rm)
// ============================================================================
export const RM_STOCK_COLLECTION = "rm_stock";
export const RM_STOCK_CHUNKS_COLLECTION = "rm_stock_chunks";
export const RM_TRANSACTIONS_COLLECTION = "rm_transactions";
export const RM_TX_BUCKETS_COLLECTION = "rm_tx_buckets";
export const RM_STAGING_COLLECTION = "rm_staging";
export const RM_LAYOUTS_COLLECTION = "rm_layouts";
export const RM_SAP_CHUNKS_COLLECTION = "rm_sap_chunks";

const RM_STOCK_CHUNK_PREFIX = "rm_stk";
const RM_TX_BUCKET_PREFIX = "rm_tx";
const RM_TX_SHARDS_PER_DAY = 4;

export type RmModeTab =
  | "inbound"
  | "outbound"
  | "operator_receive"
  | "relocate_layout"
  | "layout_3d"
  | "stock_balance"
  | "return_warehouse"
  | "daily_report";

export type RmInboundCategory = "internal" | "external";
export type RmInternalSubMode = "batch" | "bundle";
export type RmStatus = "available" | "staged" | "issued";
export type RmSapBatchCategory = "Batch" | "VM" | "AB" | "STL" | "ฝาก";
export type RmSapCategory = RmSapBatchCategory | "Bundle";

export const RM_INTERNAL_MACHINES = ["CL03", "CL04", "CL05", "CL06"] as const;
export const RM_SAP_BATCH_CATEGORIES: RmSapBatchCategory[] = [
  "Batch",
  "VM",
  "AB",
  "STL",
  "ฝาก",
];

export interface RmStockRecord {
  id: string;
  inboundType: RmInboundCategory; // "internal" | "external"
  internalSubMode: RmInternalSubMode; // "batch" | "bundle"
  sapCategory?: RmSapCategory; // "Batch" | "VM" | "AB" | "STL" | "ฝาก" | "Bundle"
  machine: string; // "CL03" | "CL04" | "CL05" | "CL06" | "EXTERNAL"
  location: string; // พื้นที่จัดเก็บที่พิมพ์หรือสแกนหน้างาน
  previousLocation?: string;
  storageLocation: string; // Storage Location จาก SAP (เช่น 1101, 1201)
  materialNo: string; // Material No.
  description: string; // Description / Material Description
  batch: string; // รหัส Batch (ไม่จำกัดจำนวนหลัก)
  batchHu: string; // รหัส BAHCH HU / BATCH HU สำหรับโหมดรับภายใน Bundle (ไม่จำกัดจำนวนหลัก)
  certThickness: string; // หนา Certificated.
  width: string; // กว้าง
  length: string; // ยาว
  grade: string; // Grade
  unrestricted: string; // Unrestr.
  weightKg: number; // น้ำหนักรับเข้า (KG)
  initialWeightKg: number;
  inboundQty: number; // จำนวนรับเข้า (แผ่น / มัด)
  manufacturer: string; // ผู้ผลิต
  salesDocument?: string; // Sales Document
  salesItem?: string; // Item (เช่น 0)
  conditionText?: string; // Text สภาพสินค้า
  status: RmStatus;
  orderNo?: string;
  stagedOrderNo?: string;
  stagedMachineId?: string;
  stagedAt?: string;
  issuedOrderNo?: string;
  issuedMachineId?: string;
  issuedAt?: string;
  hasSapData?: boolean;
  pendingPreSapQty?: number; // จำนวนที่รับเข้าก่อนอัปโหลด SAP (รอ + เพิ่มเมื่ออัปโหลด SAP)
  pendingPreSapWeightKg?: number; // น้ำหนักที่รับเข้าก่อนอัปโหลด SAP (รอ + เพิ่มเมื่ออัปโหลด SAP)
  remark?: string;
  scanTimestamp: string;
  updatedAt: string;
}

export interface RmTransactionRecord {
  id: string;
  txType: "inbound" | "staging" | "issue" | "relocate" | "return" | "adjust";
  inboundType?: RmInboundCategory;
  internalSubMode?: RmInternalSubMode;
  batch: string;
  batchHu?: string;
  materialNo?: string;
  description?: string;
  weightKg: number;
  inboundQty?: number;
  fromLocation: string;
  toLocation: string;
  machineId?: string;
  orderNo?: string;
  grade?: string;
  thickness?: string;
  width?: string;
  length?: string;
  manufacturer?: string;
  operator?: string;
  remark?: string;
  timestamp: string;
  dateYmd: string;
  updatedAt: string;
}

export interface RmStagingItem {
  id: string;
  batch: string;
  batchHu?: string;
  materialNo?: string;
  rawMaterial?: string;
  description?: string;
  grade: string;
  qualityGrade?: string;
  thickness: string;
  width: string;
  length: string;
  weightKg: number;
  inboundQty?: number;
  issuedQty?: number;
  issuedWeightKg?: number;
  sourceLocation: string;
  storageLocation?: string;
  salesOrder?: string;
  salesItem?: string;
  customerFor?: string;
  planStatus?: string;
  status: "pending" | "staged" | "issued";
  stagedAt?: string;
  issuedAt?: string;
  bomItem?: string;
  unit?: string;
  isTemporary?: boolean;
  tempOrderRef?: string;
}

export interface RmStagingItemProgress {
  plannedQty: number;
  issuedQty: number;
  remainingQty: number;
  isFullyIssued: boolean;
  isPartiallyIssued: boolean;
  effectiveStatus: "pending" | "staged" | "issued";
}

export function resolveRmStagingItemProgress(
  order: RmStagingOrder,
  item: RmStagingItem,
  rmTransactions?: RmTransactionRecord[]
): RmStagingItemProgress {
  const plannedQty = Math.max(0, Number(item.inboundQty) || 0);
  const hasExplicitIssuedQty =
    typeof item.issuedQty === "number" && Number.isFinite(item.issuedQty);

  let issuedQty = hasExplicitIssuedQty ? Math.max(0, Number(item.issuedQty)) : 0;

  // Backward-compatibility recovery for legacy staging items that were marked
  // "issued" on a partial issue before issuedQty tracking existed.
  if (!hasExplicitIssuedQty && item.status === "issued") {
    if (plannedQty > 0 && rmTransactions && rmTransactions.length > 0) {
      const targetOrderNo = (order.orderNo || "").trim().toUpperCase();
      const targetBatch = (item.batch || "").trim().toUpperCase();
      const targetHu = (item.batchHu || "").trim().toUpperCase();
      let txSum = 0;
      for (const tx of rmTransactions) {
        if (tx.txType !== "issue") continue;
        const txOrderNo = (tx.orderNo || "").trim().toUpperCase();
        if (!targetOrderNo || txOrderNo !== targetOrderNo) continue;
        const txBatch = (tx.batch || "").trim().toUpperCase();
        const txHu = (tx.batchHu || "").trim().toUpperCase();
        const batchMatched =
          (targetBatch && (txBatch === targetBatch || txHu === targetBatch)) ||
          (targetHu && (txHu === targetHu || txBatch === targetHu));
        if (batchMatched) {
          txSum += Math.max(0, Number(tx.inboundQty) || 0);
        }
      }
      const roundedTxSum = Number(txSum.toFixed(2));
      if (roundedTxSum > 0 && roundedTxSum < plannedQty - 0.0001) {
        issuedQty = roundedTxSum;
      } else {
        issuedQty = plannedQty;
      }
    } else {
      issuedQty = plannedQty;
    }
  }

  const normalizedIssuedQty = Number(issuedQty.toFixed(2));
  const remainingQty =
    plannedQty > 0
      ? Math.max(0, Number((plannedQty - normalizedIssuedQty).toFixed(2)))
      : 0;

  const isFullyIssued =
    plannedQty > 0
      ? normalizedIssuedQty >= plannedQty - 0.0001
      : item.status === "issued";
  const isPartiallyIssued =
    !isFullyIssued && plannedQty > 0 && normalizedIssuedQty > 0.0001;

  const effectiveStatus: "pending" | "staged" | "issued" = isFullyIssued
    ? "issued"
    : isPartiallyIssued
    ? "staged"
    : item.status === "issued"
    ? "staged"
    : item.status || "pending";

  return {
    plannedQty,
    issuedQty: normalizedIssuedQty,
    remainingQty,
    isFullyIssued,
    isPartiallyIssued,
    effectiveStatus,
  };
}

export interface RmStagingOrder {
  id: string;
  orderNo: string;
  machineId: string;
  createdDate: string;
  createdAt: string;
  status: "pending" | "in_progress" | "completed";
  items: RmStagingItem[];
  isTemporary?: boolean;
  matchedOrderNo?: string;
  operatorDismissed?: boolean;
  updatedAt: string;
}

export interface RmLayoutZone {
  id: string;
  bayCode: string;
  zoneName: string;
  maxCapacityTons: number;
  maxBundles: number;
  description?: string;
  updatedAt: string;
}

export interface RmSapMasterItem {
  sapType?: "batch" | "bundle";
  sapCategory?: RmSapCategory;
  storageLocation: string;
  materialNo: string;
  description: string;
  batch: string;
  batchHu?: string;
  certThickness: string;
  width: string;
  length: string;
  grade: string;
  unrestricted: string;
  weightKg: number;
  inboundQty: number;
  manufacturer: string;
  salesDocument?: string;
  salesItem?: string;
  conditionText?: string;
}

export const RM_SAP_CHUNK_SIZE = 800;

export const DEFAULT_RM_LAYOUT_ZONES: RmLayoutZone[] = [
  {
    id: "RM-LAYOUT-E7-A01",
    bayCode: "E7/A01",
    zoneName: "โซนเหล็กแผ่น RM อาคาร E7 แถว A01 (CL03-CL04)",
    maxCapacityTons: 300,
    maxBundles: 120,
    description: "พื้นที่จัดเก็บเหล็กแผ่นตัดจากเครื่อง CL03 และ CL04",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "RM-LAYOUT-E7-A02",
    bayCode: "E7/A02",
    zoneName: "โซนเหล็กแผ่น RM อาคาร E7 แถว A02 (CL05-CL06)",
    maxCapacityTons: 300,
    maxBundles: 120,
    description: "พื้นที่จัดเก็บเหล็กแผ่นตัดจากเครื่อง CL05 และ CL06",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "RM-LAYOUT-E8-B01",
    bayCode: "E8/B01",
    zoneName: "โซนเหล็กแผ่น RM อาคาร E8 แถว B01 (Bundle / HU)",
    maxCapacityTons: 350,
    maxBundles: 150,
    description: "พื้นที่จัดเก็บมัดเหล็กแผ่น Bundle (BATCH HU)",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "RM-LAYOUT-E8-B02",
    bayCode: "E8/B02",
    zoneName: "โซนเหล็กแผ่น RM อาคาร E8 แถว B02 (รับภายนอก)",
    maxCapacityTons: 350,
    maxBundles: 150,
    description: "พื้นที่จัดเก็บเหล็กแผ่น RM รับเข้าจากภายนอก",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

// ============================================================================
// Local Cache Storage Keys & Helpers
// ============================================================================
const RM_STOCK_CACHE_KEY = "tmt_wms_rm_stock_cache_v1";
const RM_TX_CACHE_KEY = "tmt_wms_rm_tx_cache_v1";
const RM_STAGING_CACHE_KEY = "tmt_wms_rm_staging_cache_v1";
const RM_LAYOUTS_CACHE_KEY = "tmt_wms_rm_layouts_cache_v1";
const RM_SAP_CACHE_KEY = "tmt_wms_rm_sap_cache_v1";
const RM_MACHINES_CACHE_KEY = "tmt_wms_rm_machines_cache_v1";
const RM_MACHINES_DOC_ID = "RM-CONFIG-MACHINES";
const RM_FAC03_SLOTS_CACHE_KEY = "tmt_wms_rm_fac03_slots_cache_v1";
const RM_FAC03_SLOTS_DOC_ID = "RM-CONFIG-FAC03-SLOTS";

// ============================================================================
// Quota Guard, In-Memory Session Cache (5-min TTL) & Per-Channel Local Sync
// ============================================================================
const RM_MEMORY_CACHE_TTL_MS = 15 * 60 * 1000;
const RM_STATIC_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const RM_IDB_PREFIX = "rm:";
const RM_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
const RM_TX_LOOKBACK_DAYS = 14;
const RM_CLOUD_REALTIME_KEY = "tmt_wms_rm_cloud_realtime_v1";

type RmCacheChannel =
  | "stock"
  | "transactions"
  | "staging"
  | "layouts"
  | "machines"
  | "fac03Slots"
  | "sap";

let rmQuotaExhaustedUntil = 0;

function isRmQuotaError(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code || "").toLowerCase();
  const msg = String((error as { message?: unknown })?.message || error || "").toLowerCase();
  return (
    code.includes("resource-exhausted") ||
    msg.includes("quota exceeded") ||
    msg.includes("resource_exhausted")
  );
}

function isRmWritePaused(): boolean {
  return Date.now() < rmQuotaExhaustedUntil;
}

function markRmQuotaExhausted(): void {
  rmQuotaExhaustedUntil = Date.now() + RM_QUOTA_COOLDOWN_MS;
}

function handleRmFirestoreError(
  error: unknown,
  op: OperationType,
  path: string
): void {
  if (isRmQuotaError(error)) {
    markRmQuotaExhausted();
  }
  handleFirestoreError(error, op, path);
}

let rmCloudRealtimeEnabled = (() => {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(RM_CLOUD_REALTIME_KEY) === "true";
  } catch {
    return false;
  }
})();

export function getRmCloudRealtimeMode(): boolean {
  return rmCloudRealtimeEnabled;
}

export function setRmCloudRealtimeMode(enabled: boolean): void {
  rmCloudRealtimeEnabled = Boolean(enabled);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RM_CLOUD_REALTIME_KEY, String(rmCloudRealtimeEnabled));
    } catch {
      // ignore
    }
  }
  if (!rmCloudRealtimeEnabled) {
    unsubscribeAllRmFirestoreListeners();
  }
}

function getRmTxCutoffYmd(daysBack = RM_TX_LOOKBACK_DAYS): string {
  const d = new Date();
  d.setDate(d.getDate() - daysBack);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

interface RmCacheEntry<T = unknown> {
  data: T;
  fetchedAt: number;
}

const rmMemoryCache = new Map<string, RmCacheEntry>();
const inFlightRmFetches = new Map<string, Promise<unknown>>();
const rmChannelState = new Map<RmCacheChannel, unknown>();
const localRmChannelListeners = new Map<RmCacheChannel, Set<() => void>>();

function getRmCacheTtlMs(key: string): number {
  if (key === RM_SAP_CHUNKS_COLLECTION || key === RM_LAYOUTS_COLLECTION) {
    return RM_STATIC_CACHE_TTL_MS;
  }
  return RM_MEMORY_CACHE_TTL_MS;
}

function getFreshRmCache<T>(key: string): T | null {
  const entry = rmMemoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > getRmCacheTtlMs(key)) {
    return null;
  }
  return entry.data as T;
}

function setRmCache<T>(key: string, data: T): void {
  rmMemoryCache.set(key, { data, fetchedAt: Date.now() });
  if (key === RM_SAP_CHUNKS_COLLECTION || key === RM_STOCK_COLLECTION || key === RM_STAGING_COLLECTION) {
    void writeIdbCache(`${RM_IDB_PREFIX}${key}`, data);
  }
}

export function invalidateRmMemoryCache(key?: string): void {
  if (!key) {
    for (const k of Array.from(rmMemoryCache.keys())) {
      if (k !== RM_SAP_CHUNKS_COLLECTION && k !== RM_LAYOUTS_COLLECTION) {
        rmMemoryCache.delete(k);
      }
    }
    return;
  }
  rmMemoryCache.delete(key);
  void deleteIdbCache(`${RM_IDB_PREFIX}${key}`);
}

function subscribeLocalChannel(channel: RmCacheChannel, fn: () => void): () => void {
  let set = localRmChannelListeners.get(channel);
  if (!set) {
    set = new Set();
    localRmChannelListeners.set(channel, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
  };
}

function notifyLocalRmChannels(...channels: RmCacheChannel[]): void {
  channels.forEach((channel) => {
    const set = localRmChannelListeners.get(channel);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  });
}

function readLocalCache<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalCache<T>(key: string, data: T): void {
  scheduleLocalStorageJsonWrite(key, () => data);
}

function readChannelCache<T>(channel: RmCacheChannel, storageKey: string, fallback: T): T {
  if (rmChannelState.has(channel)) {
    return rmChannelState.get(channel) as T;
  }
  const fromStorage = readLocalCache<T>(storageKey, fallback);
  rmChannelState.set(channel, fromStorage);
  return fromStorage;
}

function writeChannelCache<T>(channel: RmCacheChannel, storageKey: string, data: T): void {
  rmChannelState.set(channel, data);
  writeLocalCache(storageKey, data);
}

export function sanitizeRmDocId(rawId: string, prefix = "RM"): string {
  const cleaned = String(rawId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!cleaned) {
    return `${prefix}_${Date.now()}`;
  }
  return cleaned.slice(0, 120);
}

export function buildRmBatchLocationDocId(batch: string, location: string): string {
  const cleanBatch = String(batch || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "_");
  const cleanLoc = String(location || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "_");
  if (!cleanLoc) {
    return sanitizeRmDocId(`RM-BATCH-${cleanBatch}`, "RM");
  }
  return sanitizeRmDocId(`RM-BATCH-${cleanBatch}__LOC__${cleanLoc}`, "RM");
}

function sanitizeRmStockPayload(record: RmStockRecord): RmStockRecord {
  const safeId = sanitizeRmDocId(record.id || `RM-${record.batchHu || record.batch}`, "RM");
  const safeBatch = String(record.batch || record.batchHu || "UNKNOWN")
    .trim()
    .slice(0, 64);
  const safeBatchHu = String(record.batchHu || "")
    .trim()
    .slice(0, 64);
  const safeLocation = String(record.location || "-")
    .trim()
    .slice(0, 64);

  return {
    id: safeId,
    inboundType: record.inboundType === "external" ? "external" : "internal",
    internalSubMode: record.internalSubMode === "bundle" ? "bundle" : "batch",
    sapCategory: record.sapCategory || (record.internalSubMode === "bundle" ? "Bundle" : "Batch"),
    machine: String(record.machine || "CL03").slice(0, 32),
    location: safeLocation || "-",
    previousLocation: String(record.previousLocation || "").slice(0, 64),
    storageLocation: String(record.storageLocation || "1101").slice(0, 64),
    materialNo: String(record.materialNo || "-").slice(0, 64),
    description: String(record.description || "-").slice(0, 256),
    batch: safeBatch || "-",
    batchHu: safeBatchHu,
    certThickness: String(record.certThickness || "-").slice(0, 32),
    width: String(record.width || "-").slice(0, 32),
    length: String(record.length || "-").slice(0, 32),
    grade: String(record.grade || "-").slice(0, 64),
    unrestricted: String(
      record.unrestricted || (record.weightKg ? record.weightKg.toLocaleString() : "0")
    ).slice(0, 64),
    weightKg: Number(record.weightKg) || 0,
    initialWeightKg: Number(record.initialWeightKg ?? record.weightKg) || 0,
    inboundQty: Number(record.inboundQty) || 0,
    manufacturer: String(record.manufacturer ?? "").slice(0, 64),
    salesDocument: String(record.salesDocument ?? "").slice(0, 64),
    salesItem: String(record.salesItem ?? "0").slice(0, 32),
    conditionText: String(record.conditionText ?? "").slice(0, 128),
    status: record.status || "available",
    orderNo: String(record.orderNo || "").slice(0, 64),
    stagedOrderNo: String(record.stagedOrderNo || "").slice(0, 64),
    stagedMachineId: String(record.stagedMachineId || "").slice(0, 32),
    stagedAt: String(record.stagedAt || "").slice(0, 64),
    issuedOrderNo: String(record.issuedOrderNo || "").slice(0, 64),
    issuedMachineId: String(record.issuedMachineId || "").slice(0, 32),
    issuedAt: String(record.issuedAt || "").slice(0, 64),
    hasSapData: Boolean(record.hasSapData),
    pendingPreSapQty: Math.max(0, Number(record.pendingPreSapQty) || 0),
    pendingPreSapWeightKg: Math.max(0, Number(record.pendingPreSapWeightKg) || 0),
    remark: String(record.remark || "").slice(0, 256),
    scanTimestamp: String(record.scanTimestamp || formatNowTimestamp().timestamp).slice(0, 64),
    updatedAt: new Date().toISOString(),
  };
}

// ============================================================================
// Subscriptions (Cache-First 5-min TTL + Shared Layouts Fetch + Optional Realtime)
// ============================================================================
const activeRmFirestoreUnsubs = new Set<() => void>();

function registerRmFirestoreUnsub(unsub: (() => void) | null): () => void {
  if (!unsub) return () => {};
  const wrapped = () => {
    activeRmFirestoreUnsubs.delete(wrapped);
    try {
      unsub();
    } catch {
      // ignore
    }
  };
  activeRmFirestoreUnsubs.add(wrapped);
  return wrapped;
}

export function unsubscribeAllRmFirestoreListeners(): void {
  const list = Array.from(activeRmFirestoreUnsubs);
  activeRmFirestoreUnsubs.clear();
  list.forEach((unsub) => {
    try {
      unsub();
    } catch {
      // ignore
    }
  });
}

function runDeduplicatedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightRmFetches.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = fetcher().finally(() => {
    inFlightRmFetches.delete(key);
  });
  inFlightRmFetches.set(key, promise);
  return promise;
}

export function subscribeToRmStock(onData: (records: RmStockRecord[]) => void): () => void {
  let isDisposed = false;
  const emit = (docs: RmStockRecord[]) => {
    if (!isDisposed) onData(docs);
  };

  emit(readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []));

  const unsubLocal = subscribeLocalChannel("stock", () => {
    emit(readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []));
  });

  let unsubFirestore: (() => void) | null = null;

  if (!rmCloudRealtimeEnabled) {
    const fresh = getFreshRmCache<RmStockRecord[]>(RM_STOCK_COLLECTION);
    if (fresh) {
      emit(fresh);
    } else if (!isRmWritePaused()) {
      void runDeduplicatedFetch(RM_STOCK_COLLECTION, async () => {
        const docs = await fetchStockChunksFromFirestore<RmStockRecord>({
          db,
          collectionName: RM_STOCK_CHUNKS_COLLECTION,
        });
        docs.sort((a, b) => (b.scanTimestamp || "").localeCompare(a.scanTimestamp || ""));
        setRmCache(RM_STOCK_COLLECTION, docs);
        writeChannelCache("stock", RM_STOCK_CACHE_KEY, docs);
        return docs;
      })
        .then((docs) => emit(docs))
        .catch((error) => {
          handleRmFirestoreError(error, OperationType.LIST, RM_STOCK_CHUNKS_COLLECTION);
        });
    }
  } else {
    try {
      unsubFirestore = registerRmFirestoreUnsub(
        subscribeStockChunksFromFirestore<RmStockRecord>({
          db,
          collectionName: RM_STOCK_CHUNKS_COLLECTION,
          onData: (docs) => {
            docs.sort((a, b) => (b.scanTimestamp || "").localeCompare(a.scanTimestamp || ""));
            setRmCache(RM_STOCK_COLLECTION, docs);
            writeChannelCache("stock", RM_STOCK_CACHE_KEY, docs);
            emit(docs);
          },
          onError: (error) => {
            handleRmFirestoreError(error, OperationType.LIST, RM_STOCK_CHUNKS_COLLECTION);
          },
        })
      );
    } catch (error) {
      handleRmFirestoreError(error, OperationType.LIST, RM_STOCK_CHUNKS_COLLECTION);
    }
  }

  return () => {
    isDisposed = true;
    unsubLocal();
    if (unsubFirestore) unsubFirestore();
  };
}

export function subscribeToRmTransactions(
  onData: (records: RmTransactionRecord[]) => void
): () => void {
  let isDisposed = false;
  const emit = (docs: RmTransactionRecord[]) => {
    if (!isDisposed) onData(docs);
  };

  emit(readChannelCache<RmTransactionRecord[]>("transactions", RM_TX_CACHE_KEY, []));

  const unsubLocal = subscribeLocalChannel("transactions", () => {
    emit(readChannelCache<RmTransactionRecord[]>("transactions", RM_TX_CACHE_KEY, []));
  });

  let unsubFirestore: (() => void) | null = null;
  const cutoffYmd = getRmTxCutoffYmd(RM_TX_LOOKBACK_DAYS);
  const txCacheKey = `${RM_TRANSACTIONS_COLLECTION}:${cutoffYmd}`;

  if (!rmCloudRealtimeEnabled) {
    const fresh = getFreshRmCache<RmTransactionRecord[]>(txCacheKey);
    if (fresh) {
      emit(fresh);
    } else if (!isRmWritePaused()) {
      void runDeduplicatedFetch(txCacheKey, async () => {
        const docs = await fetchDailyBucketsFromFirestore<RmTransactionRecord>({
          db,
          collectionName: RM_TX_BUCKETS_COLLECTION,
          startDate: cutoffYmd,
          getDateYmd: (r) => r.dateYmd || r.timestamp,
        });
        docs.sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));
        setRmCache(txCacheKey, docs);
        writeChannelCache("transactions", RM_TX_CACHE_KEY, docs);
        return docs;
      })
        .then((docs) => emit(docs))
        .catch((error) => {
          handleRmFirestoreError(error, OperationType.LIST, RM_TX_BUCKETS_COLLECTION);
        });
    }
  } else {
    try {
      unsubFirestore = registerRmFirestoreUnsub(
        subscribeDailyBucketsFromFirestore<RmTransactionRecord>({
          db,
          collectionName: RM_TX_BUCKETS_COLLECTION,
          startDate: cutoffYmd,
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          onData: (docs) => {
            docs.sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));
            setRmCache(txCacheKey, docs);
            writeChannelCache("transactions", RM_TX_CACHE_KEY, docs);
            emit(docs);
          },
          onError: (error) => {
            handleRmFirestoreError(error, OperationType.LIST, RM_TX_BUCKETS_COLLECTION);
          },
        })
      );
    } catch (error) {
      handleRmFirestoreError(error, OperationType.LIST, RM_TX_BUCKETS_COLLECTION);
    }
  }

  return () => {
    isDisposed = true;
    unsubLocal();
    if (unsubFirestore) unsubFirestore();
  };
}

export function subscribeToRmStaging(onData: (orders: RmStagingOrder[]) => void): () => void {
  let isDisposed = false;
  const emit = (docs: RmStagingOrder[]) => {
    if (!isDisposed) onData(docs);
  };

  emit(readChannelCache<RmStagingOrder[]>("staging", RM_STAGING_CACHE_KEY, []));

  const unsubLocal = subscribeLocalChannel("staging", () => {
    emit(readChannelCache<RmStagingOrder[]>("staging", RM_STAGING_CACHE_KEY, []));
  });

  let unsubFirestore: (() => void) | null = null;

  if (!rmCloudRealtimeEnabled) {
    const fresh = getFreshRmCache<RmStagingOrder[]>(RM_STAGING_COLLECTION);
    if (fresh) {
      emit(fresh);
    } else if (!isRmWritePaused()) {
      void runDeduplicatedFetch(RM_STAGING_COLLECTION, async () => {
        const snapshot = await getDocs(collection(db, RM_STAGING_COLLECTION));
        const docs: RmStagingOrder[] = [];
        snapshot.forEach((d) => {
          docs.push(d.data() as RmStagingOrder);
        });
        docs.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
        setRmCache(RM_STAGING_COLLECTION, docs);
        writeChannelCache("staging", RM_STAGING_CACHE_KEY, docs);
        return docs;
      })
        .then((docs) => emit(docs))
        .catch((error) => {
          handleRmFirestoreError(error, OperationType.LIST, RM_STAGING_COLLECTION);
        });
    }
  } else {
    try {
      const colRef = collection(db, RM_STAGING_COLLECTION);
      unsubFirestore = registerRmFirestoreUnsub(
        onSnapshot(
          colRef,
          (snapshot) => {
            const docs: RmStagingOrder[] = [];
            snapshot.forEach((d) => {
              docs.push(d.data() as RmStagingOrder);
            });
            docs.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
            setRmCache(RM_STAGING_COLLECTION, docs);
            writeChannelCache("staging", RM_STAGING_CACHE_KEY, docs);
            emit(docs);
          },
          (error) => {
            handleRmFirestoreError(error, OperationType.LIST, RM_STAGING_COLLECTION);
          }
        )
      );
    } catch (error) {
      handleRmFirestoreError(error, OperationType.LIST, RM_STAGING_COLLECTION);
    }
  }

  return () => {
    isDisposed = true;
    unsubLocal();
    if (unsubFirestore) unsubFirestore();
  };
}

export interface RmFac03SlotCoord {
  x: number;
  z: number;
}

export interface RmFac03SlotsConfig {
  customSlots: string[];
  hiddenSlots: string[];
  slotPositions?: Record<string, number>;
  slotCoords?: Record<string, RmFac03SlotCoord>;
}

function normalizeFac03SlotList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(
    new Set(
      list
        .map((s: unknown) => String(s || "").trim().toUpperCase())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function normalizeFac03SlotPositions(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
    const key = String(k || "").trim().toUpperCase();
    const num = Number(v);
    if (key && Number.isInteger(num) && num >= 0 && num <= 500) {
      out[key] = num;
    }
  });
  return out;
}

function normalizeFac03SlotCoords(raw: unknown): Record<string, RmFac03SlotCoord> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, RmFac03SlotCoord> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
    const key = String(k || "").trim().toUpperCase();
    if (!key || !v || typeof v !== "object") return;
    const obj = v as { x?: unknown; z?: unknown };
    const x = Number(obj.x);
    const z = Number(obj.z);
    if (Number.isFinite(x) && Number.isFinite(z)) {
      out[key] = {
        x: Math.max(-45, Math.min(45, Number(x.toFixed(2)))),
        z: Math.max(-60, Math.min(12, Number(z.toFixed(2)))),
      };
    }
  });
  return out;
}

function readCachedFac03SlotsConfig(): RmFac03SlotsConfig {
  const raw = readChannelCache<unknown>("fac03Slots", RM_FAC03_SLOTS_CACHE_KEY, {
    customSlots: [],
    hiddenSlots: [],
    slotPositions: {},
    slotCoords: {},
  });
  if (Array.isArray(raw)) {
    return {
      customSlots: normalizeFac03SlotList(raw),
      hiddenSlots: [],
      slotPositions: {},
      slotCoords: {},
    };
  }
  const obj = raw as Partial<RmFac03SlotsConfig> | null;
  return {
    customSlots: normalizeFac03SlotList(obj?.customSlots),
    hiddenSlots: normalizeFac03SlotList(obj?.hiddenSlots),
    slotPositions: normalizeFac03SlotPositions(obj?.slotPositions),
    slotCoords: normalizeFac03SlotCoords(obj?.slotCoords),
  };
}

interface RmLayoutsBundle {
  zones: RmLayoutZone[];
  machines: string[];
  fac03Slots: RmFac03SlotsConfig;
}

function extractRmLayoutsBundle(
  docs: Array<{ id: string; data: Record<string, unknown> }>
): RmLayoutsBundle {
  const zones: RmLayoutZone[] = [];
  let machines = readChannelCache<string[]>("machines", RM_MACHINES_CACHE_KEY, [
    ...RM_INTERNAL_MACHINES,
  ]);
  let fac03Slots = readCachedFac03SlotsConfig();

  docs.forEach(({ id, data }) => {
    if (id === RM_MACHINES_DOC_ID) {
      if (Array.isArray(data?.machines) && data.machines.length > 0) {
        const cleanList = Array.from(
          new Set(
            data.machines
              .map((m: unknown) => String(m || "").trim().toUpperCase())
              .filter(Boolean)
          )
        );
        if (cleanList.length > 0) {
          machines = cleanList;
        }
      }
      return;
    }

    if (id === RM_FAC03_SLOTS_DOC_ID) {
      fac03Slots = {
        customSlots: normalizeFac03SlotList(data?.customSlots),
        hiddenSlots: normalizeFac03SlotList(data?.hiddenSlots),
        slotPositions: normalizeFac03SlotPositions(data?.slotPositions),
        slotCoords: normalizeFac03SlotCoords(data?.slotCoords),
      };
      return;
    }

    const zone = data as unknown as RmLayoutZone;
    if (zone && zone.bayCode) {
      zones.push(zone);
    }
  });

  zones.sort((a, b) => a.bayCode.localeCompare(b.bayCode));
  const finalZones = zones.length > 0 ? zones : DEFAULT_RM_LAYOUT_ZONES;

  writeChannelCache("layouts", RM_LAYOUTS_CACHE_KEY, finalZones);
  writeChannelCache("machines", RM_MACHINES_CACHE_KEY, machines);
  writeChannelCache("fac03Slots", RM_FAC03_SLOTS_CACHE_KEY, fac03Slots);

  const bundle: RmLayoutsBundle = {
    zones: finalZones,
    machines,
    fac03Slots,
  };
  setRmCache(RM_LAYOUTS_COLLECTION, bundle);
  return bundle;
}

// Single shared real-time listener for rm_layouts (prevents 3x duplicate listeners on the same collection)
let sharedLayoutsRefCount = 0;
let sharedLayoutsFirestoreUnsub: (() => void) | null = null;

function retainSharedLayoutsRealtime(): () => void {
  sharedLayoutsRefCount += 1;
  if (sharedLayoutsRefCount === 1 && !sharedLayoutsFirestoreUnsub) {
    try {
      const colRef = collection(db, RM_LAYOUTS_COLLECTION);
      sharedLayoutsFirestoreUnsub = registerRmFirestoreUnsub(
        onSnapshot(
          colRef,
          (snapshot) => {
            const rawDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
            snapshot.forEach((d) => {
              rawDocs.push({ id: d.id, data: d.data() as Record<string, unknown> });
            });
            extractRmLayoutsBundle(rawDocs);
            notifyLocalRmChannels("layouts", "machines", "fac03Slots");
          },
          (error) => {
            handleRmFirestoreError(error, OperationType.LIST, RM_LAYOUTS_COLLECTION);
          }
        )
      );
    } catch (error) {
      handleRmFirestoreError(error, OperationType.LIST, RM_LAYOUTS_COLLECTION);
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    sharedLayoutsRefCount = Math.max(0, sharedLayoutsRefCount - 1);
    if (sharedLayoutsRefCount === 0 && sharedLayoutsFirestoreUnsub) {
      const unsub = sharedLayoutsFirestoreUnsub;
      sharedLayoutsFirestoreUnsub = null;
      unsub();
    }
  };
}

function fetchRmLayoutsBundleOnce(): Promise<RmLayoutsBundle> {
  const fresh = getFreshRmCache<RmLayoutsBundle>(RM_LAYOUTS_COLLECTION);
  if (fresh) return Promise.resolve(fresh);

  return runDeduplicatedFetch(RM_LAYOUTS_COLLECTION, async () => {
    const snapshot = await getDocs(collection(db, RM_LAYOUTS_COLLECTION));
    const rawDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
    snapshot.forEach((d) => {
      rawDocs.push({ id: d.id, data: d.data() as Record<string, unknown> });
    });
    return extractRmLayoutsBundle(rawDocs);
  });
}

export function subscribeToRmLayouts(onData: (zones: RmLayoutZone[]) => void): () => void {
  let isDisposed = false;
  const emit = (zones: RmLayoutZone[]) => {
    if (!isDisposed) onData(zones.length > 0 ? zones : DEFAULT_RM_LAYOUT_ZONES);
  };

  emit(readChannelCache<RmLayoutZone[]>("layouts", RM_LAYOUTS_CACHE_KEY, DEFAULT_RM_LAYOUT_ZONES));

  const unsubLocal = subscribeLocalChannel("layouts", () => {
    emit(
      readChannelCache<RmLayoutZone[]>("layouts", RM_LAYOUTS_CACHE_KEY, DEFAULT_RM_LAYOUT_ZONES)
    );
  });

  let releaseShared: (() => void) | null = null;
  if (!rmCloudRealtimeEnabled) {
    if (!isRmWritePaused()) {
      void fetchRmLayoutsBundleOnce()
        .then((bundle) => emit(bundle.zones))
        .catch((error) => {
          handleRmFirestoreError(error, OperationType.LIST, RM_LAYOUTS_COLLECTION);
        });
    }
  } else {
    releaseShared = retainSharedLayoutsRealtime();
  }

  return () => {
    isDisposed = true;
    unsubLocal();
    if (releaseShared) releaseShared();
  };
}

export function subscribeToRmMachines(onData: (machines: string[]) => void): () => void {
  let isDisposed = false;
  const defaultList = [...RM_INTERNAL_MACHINES];
  const emit = (list: string[]) => {
    if (!isDisposed) onData(list.length > 0 ? list : defaultList);
  };

  emit(readChannelCache<string[]>("machines", RM_MACHINES_CACHE_KEY, defaultList));

  const unsubLocal = subscribeLocalChannel("machines", () => {
    emit(readChannelCache<string[]>("machines", RM_MACHINES_CACHE_KEY, defaultList));
  });

  let releaseShared: (() => void) | null = null;
  if (!rmCloudRealtimeEnabled) {
    if (!isRmWritePaused()) {
      void fetchRmLayoutsBundleOnce()
        .then((bundle) => emit(bundle.machines))
        .catch(() => {
          // fallback to local cache silently
        });
    }
  } else {
    releaseShared = retainSharedLayoutsRealtime();
  }

  return () => {
    isDisposed = true;
    unsubLocal();
    if (releaseShared) releaseShared();
  };
}

export async function saveRmMachinesToCloud(machines: string[]): Promise<string[]> {
  const cleanList = Array.from(
    new Set(
      machines
        .map((m) => String(m || "").trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const finalList = cleanList.length > 0 ? cleanList : [...RM_INTERNAL_MACHINES];
  writeChannelCache("machines", RM_MACHINES_CACHE_KEY, finalList);
  const cachedBundle = getFreshRmCache<RmLayoutsBundle>(RM_LAYOUTS_COLLECTION);
  if (cachedBundle) {
    setRmCache(RM_LAYOUTS_COLLECTION, { ...cachedBundle, machines: finalList });
  }
  notifyLocalRmChannels("machines");

  if (!isRmWritePaused()) {
    try {
      await setDoc(
        doc(db, RM_LAYOUTS_COLLECTION, RM_MACHINES_DOC_ID),
        {
          id: RM_MACHINES_DOC_ID,
          machines: finalList,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (error) {
      handleRmFirestoreError(
        error,
        OperationType.WRITE,
        `${RM_LAYOUTS_COLLECTION}/${RM_MACHINES_DOC_ID}`
      );
    }
  }

  return finalList;
}

export function subscribeToRmFac03SlotsConfig(
  onData: (config: RmFac03SlotsConfig) => void
): () => void {
  let isDisposed = false;
  const emit = (config: RmFac03SlotsConfig) => {
    if (!isDisposed) onData(config);
  };

  emit(readCachedFac03SlotsConfig());

  const unsubLocal = subscribeLocalChannel("fac03Slots", () => {
    emit(readCachedFac03SlotsConfig());
  });

  let releaseShared: (() => void) | null = null;
  if (!rmCloudRealtimeEnabled) {
    if (!isRmWritePaused()) {
      void fetchRmLayoutsBundleOnce()
        .then((bundle) => emit(bundle.fac03Slots))
        .catch((error) => {
          handleRmFirestoreError(
            error,
            OperationType.GET,
            `${RM_LAYOUTS_COLLECTION}/${RM_FAC03_SLOTS_DOC_ID}`
          );
        });
    }
  } else {
    releaseShared = retainSharedLayoutsRealtime();
  }

  return () => {
    isDisposed = true;
    unsubLocal();
    if (releaseShared) releaseShared();
  };
}

export async function saveRmFac03SlotsConfigToCloud(
  config: RmFac03SlotsConfig
): Promise<RmFac03SlotsConfig> {
  const cleanConfig: RmFac03SlotsConfig = {
    customSlots: normalizeFac03SlotList(config.customSlots),
    hiddenSlots: normalizeFac03SlotList(config.hiddenSlots),
    slotPositions: normalizeFac03SlotPositions(config.slotPositions),
    slotCoords: normalizeFac03SlotCoords(config.slotCoords),
  };

  writeChannelCache("fac03Slots", RM_FAC03_SLOTS_CACHE_KEY, cleanConfig);
  const cachedBundle = getFreshRmCache<RmLayoutsBundle>(RM_LAYOUTS_COLLECTION);
  if (cachedBundle) {
    setRmCache(RM_LAYOUTS_COLLECTION, { ...cachedBundle, fac03Slots: cleanConfig });
  }
  notifyLocalRmChannels("fac03Slots");

  if (!isRmWritePaused()) {
    try {
      await setDoc(doc(db, RM_LAYOUTS_COLLECTION, RM_FAC03_SLOTS_DOC_ID), {
        id: RM_FAC03_SLOTS_DOC_ID,
        bayCode: "FAC03-SLOTS",
        customSlots: cleanConfig.customSlots,
        hiddenSlots: cleanConfig.hiddenSlots,
        slotPositions: cleanConfig.slotPositions,
        slotCoords: cleanConfig.slotCoords,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      handleRmFirestoreError(
        error,
        OperationType.WRITE,
        `${RM_LAYOUTS_COLLECTION}/${RM_FAC03_SLOTS_DOC_ID}`
      );
    }
  }

  return cleanConfig;
}

export function subscribeToRmSapChunks(
  onData: (items: RmSapMasterItem[], chunkCount: number) => void
): () => void {
  let isDisposed = false;
  const emit = (items: RmSapMasterItem[], chunkCount?: number) => {
    if (!isDisposed) {
      onData(items, chunkCount ?? Math.ceil(items.length / RM_SAP_CHUNK_SIZE));
    }
  };

  const cached = readChannelCache<RmSapMasterItem[]>("sap", RM_SAP_CACHE_KEY, []);
  emit(cached);

  const unsubLocal = subscribeLocalChannel("sap", () => {
    emit(readChannelCache<RmSapMasterItem[]>("sap", RM_SAP_CACHE_KEY, []));
  });

  let unsubFirestore: (() => void) | null = null;

  if (!rmCloudRealtimeEnabled) {
    const fresh = getFreshRmCache<{ items: RmSapMasterItem[]; chunkCount: number }>(
      RM_SAP_CHUNKS_COLLECTION
    );
    if (fresh) {
      emit(fresh.items, fresh.chunkCount);
    } else if (!isRmWritePaused()) {
      void (async () => {
        const idbEntry = await readIdbCacheEntry<{
          items: RmSapMasterItem[];
          chunkCount: number;
        }>(`${RM_IDB_PREFIX}${RM_SAP_CHUNKS_COLLECTION}`);
        if (isDisposed) return;
        if (idbEntry && idbEntry.data && Array.isArray(idbEntry.data.items)) {
          rmMemoryCache.set(RM_SAP_CHUNKS_COLLECTION, {
            data: idbEntry.data,
            fetchedAt: idbEntry.fetchedAt,
          });
          emit(idbEntry.data.items, idbEntry.data.chunkCount);
          if (Date.now() - idbEntry.fetchedAt <= RM_STATIC_CACHE_TTL_MS) {
            return;
          }
        }

        try {
          const payload = await runDeduplicatedFetch(RM_SAP_CHUNKS_COLLECTION, async () => {
            const snapshot = await getDocs(collection(db, RM_SAP_CHUNKS_COLLECTION));
            const chunks: Array<{ chunkIndex: number; items: RmSapMasterItem[] }> = [];
            snapshot.forEach((d) => {
              const data = d.data();
              if (Array.isArray(data.items)) {
                chunks.push({
                  chunkIndex: Number(data.chunkIndex) || 0,
                  items: data.items as RmSapMasterItem[],
                });
              }
            });
            chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
            const flat = chunks.flatMap((c) => c.items);
            if (flat.length > 0 || snapshot.size === 0) {
              writeChannelCache("sap", RM_SAP_CACHE_KEY, flat);
              const res = { items: flat, chunkCount: chunks.length };
              setRmCache(RM_SAP_CHUNKS_COLLECTION, res);
              return res;
            }
            return {
              items: readChannelCache<RmSapMasterItem[]>("sap", RM_SAP_CACHE_KEY, []),
              chunkCount: chunks.length,
            };
          });
          emit(payload.items, payload.chunkCount);
        } catch (error) {
          handleRmFirestoreError(error, OperationType.LIST, RM_SAP_CHUNKS_COLLECTION);
        }
      })();
    }
  } else {
    try {
      const colRef = collection(db, RM_SAP_CHUNKS_COLLECTION);
      unsubFirestore = registerRmFirestoreUnsub(
        onSnapshot(
          colRef,
          (snapshot) => {
            const chunks: Array<{ chunkIndex: number; items: RmSapMasterItem[] }> = [];
            snapshot.forEach((d) => {
              const data = d.data();
              if (Array.isArray(data.items)) {
                chunks.push({
                  chunkIndex: Number(data.chunkIndex) || 0,
                  items: data.items as RmSapMasterItem[],
                });
              }
            });
            chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
            const flat = chunks.flatMap((c) => c.items);
            if (flat.length > 0 || snapshot.size === 0) {
              writeChannelCache("sap", RM_SAP_CACHE_KEY, flat);
              setRmCache(RM_SAP_CHUNKS_COLLECTION, { items: flat, chunkCount: chunks.length });
              emit(flat, chunks.length);
            }
          },
          (error) => {
            handleRmFirestoreError(error, OperationType.LIST, RM_SAP_CHUNKS_COLLECTION);
          }
        )
      );
    } catch (error) {
      handleRmFirestoreError(error, OperationType.LIST, RM_SAP_CHUNKS_COLLECTION);
    }
  }

  return () => {
    isDisposed = true;
    unsubLocal();
    if (unsubFirestore) unsubFirestore();
  };
}

export async function refreshRmStockAndSapFromCloud(): Promise<{
  stockRecords: RmStockRecord[];
  sapItems: RmSapMasterItem[];
  sapChunkCount: number;
}> {
  const fetchCollectionFresh = async (colName: string) => {
    const colRef = collection(db, colName);
    try {
      return await getDocsFromServer(colRef);
    } catch {
      return await getDocs(colRef);
    }
  };

  let stockRecords = readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []);
  if (!isRmWritePaused()) {
    try {
      const docs = await fetchStockChunksFromFirestore<RmStockRecord>({
        db,
        collectionName: RM_STOCK_CHUNKS_COLLECTION,
        forceServer: true,
      });
      docs.sort((a, b) => (b.scanTimestamp || "").localeCompare(a.scanTimestamp || ""));
      stockRecords = docs;
      setRmCache(RM_STOCK_COLLECTION, docs);
      writeChannelCache("stock", RM_STOCK_CACHE_KEY, docs);
    } catch (error) {
      handleRmFirestoreError(error, OperationType.LIST, RM_STOCK_CHUNKS_COLLECTION);
    }
  }

  let sapItems = readChannelCache<RmSapMasterItem[]>("sap", RM_SAP_CACHE_KEY, []);
  let sapChunkCount = Math.ceil(sapItems.length / RM_SAP_CHUNK_SIZE);
  if (!isRmWritePaused()) {
    try {
      const sapSnap = await fetchCollectionFresh(RM_SAP_CHUNKS_COLLECTION);
      const chunks: Array<{ chunkIndex: number; items: RmSapMasterItem[] }> = [];
      sapSnap.forEach((d) => {
        const data = d.data();
        if (Array.isArray(data.items)) {
          chunks.push({
            chunkIndex: Number(data.chunkIndex) || 0,
            items: data.items as RmSapMasterItem[],
          });
        }
      });
      chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
      const flat = chunks.flatMap((c) => c.items);
      if (flat.length > 0 || sapSnap.size === 0) {
        sapItems = flat;
        sapChunkCount = chunks.length;
        setRmCache(RM_SAP_CHUNKS_COLLECTION, { items: flat, chunkCount: chunks.length });
        writeChannelCache("sap", RM_SAP_CACHE_KEY, flat);
      }
    } catch (error) {
      handleRmFirestoreError(error, OperationType.LIST, RM_SAP_CHUNKS_COLLECTION);
    }
  }

  notifyLocalRmChannels("stock", "sap");
  return { stockRecords, sapItems, sapChunkCount };
}

// ============================================================================
// Mutations: Inbound (รับภายใน Batch, รับภายใน Bundle / BATCH HU, รับภายนอก)
// ============================================================================
export async function saveRmInboundToCloud(
  record: RmStockRecord,
  txMeta?: { addedQty?: number; addedWeightKg?: number; isReturn?: boolean }
): Promise<RmStockRecord> {
  const cleanRecord = sanitizeRmStockPayload(record);
  const { dateYmd, timestamp } = formatNowTimestamp();

  const txQty =
    txMeta?.addedQty !== undefined && txMeta.addedQty > 0
      ? Number(txMeta.addedQty)
      : cleanRecord.inboundQty;
  const txWeightKg =
    txMeta?.addedWeightKg !== undefined && txMeta.addedWeightKg >= 0
      ? Number(txMeta.addedWeightKg)
      : cleanRecord.weightKg;
  const isReturnTx = Boolean(txMeta?.isReturn);

  const txId = sanitizeRmDocId(
    `RMTX-${isReturnTx ? "RET" : "IN"}-${cleanRecord.batchHu || cleanRecord.batch}-${Date.now()}`,
    "RMTX"
  );
  const matBatchLabel =
    cleanRecord.materialNo &&
    cleanRecord.materialNo !== "-" &&
    cleanRecord.materialNo !== cleanRecord.batch
      ? `Material: ${cleanRecord.materialNo} / Batch: ${cleanRecord.batch}`
      : cleanRecord.materialNo && cleanRecord.materialNo !== "-"
      ? `Material: ${cleanRecord.materialNo}`
      : `Batch: ${cleanRecord.batch}`;

  const txRecord: RmTransactionRecord = {
    id: txId,
    txType: isReturnTx ? "return" : "inbound",
    inboundType: cleanRecord.inboundType,
    internalSubMode: cleanRecord.internalSubMode,
    batch: cleanRecord.batch,
    batchHu: cleanRecord.batchHu || "",
    materialNo: cleanRecord.materialNo,
    description: cleanRecord.description,
    weightKg: txWeightKg,
    inboundQty: txQty,
    fromLocation: isReturnTx
      ? "PRODUCTION"
      : cleanRecord.inboundType === "internal"
      ? cleanRecord.machine
      : "EXTERNAL",
    toLocation: cleanRecord.location,
    machineId: cleanRecord.machine,
    grade: cleanRecord.grade,
    thickness: cleanRecord.certThickness,
    width: cleanRecord.width,
    length: cleanRecord.length,
    manufacturer: cleanRecord.manufacturer,
    operator: getActiveRecorderDisplay().label,
    remark: isReturnTx
      ? `คืนคลัง (${matBatchLabel}) +${txQty.toLocaleString()} แผ่น -> ${cleanRecord.location} (รวม ${cleanRecord.inboundQty.toLocaleString()} แผ่น)`
      : cleanRecord.inboundType === "internal"
      ? cleanRecord.internalSubMode === "bundle"
        ? `รับภายใน Bundle (BATCH HU: ${cleanRecord.batchHu}) +${txQty.toLocaleString()} แผ่น จากเครื่อง ${cleanRecord.machine} -> ${cleanRecord.location}`
        : `รับภายใน (${matBatchLabel}) +${txQty.toLocaleString()} แผ่น จากเครื่อง ${cleanRecord.machine} -> ${cleanRecord.location} (รวมกอง ${cleanRecord.inboundQty.toLocaleString()} แผ่น)`
      : `รับภายนอก (Batch: ${cleanRecord.batch}) +${txQty.toLocaleString()} แผ่น -> ${cleanRecord.location} (รวมกอง ${cleanRecord.inboundQty.toLocaleString()} แผ่น)`,
    timestamp: cleanRecord.scanTimestamp || timestamp,
    dateYmd,
    updatedAt: new Date().toISOString(),
  };

  // Update Local Cache immediately for instant UI response (only notify affected channels)
  const currentStock = readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []);
  const nextStock = [
    cleanRecord,
    ...currentStock.filter((item) => item.id !== cleanRecord.id),
  ];
  writeChannelCache("stock", RM_STOCK_CACHE_KEY, nextStock);
  setRmCache(RM_STOCK_COLLECTION, nextStock);

  const currentTx = readChannelCache<RmTransactionRecord[]>("transactions", RM_TX_CACHE_KEY, []);
  const nextTx = [txRecord, ...currentTx];
  writeChannelCache("transactions", RM_TX_CACHE_KEY, nextTx);
  setRmCache(`${RM_TRANSACTIONS_COLLECTION}:${getRmTxCutoffYmd(RM_TX_LOOKBACK_DAYS)}`, nextTx);
  notifyLocalRmChannels("stock", "transactions");

  if (!isRmWritePaused()) {
    try {
      await Promise.all([
        upsertDirtyStockChunksInFirestore<RmStockRecord>({
          db,
          collectionName: RM_STOCK_CHUNKS_COLLECTION,
          prefix: RM_STOCK_CHUNK_PREFIX,
          upserts: [cleanRecord],
        }),
        upsertDailyBucketRecordsInFirestore<RmTransactionRecord>({
          db,
          collectionName: RM_TX_BUCKETS_COLLECTION,
          prefix: RM_TX_BUCKET_PREFIX,
          records: [txRecord],
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: RM_TX_SHARDS_PER_DAY,
        }),
      ]);
    } catch (error) {
      handleRmFirestoreError(
        error,
        OperationType.WRITE,
        `${RM_STOCK_CHUNKS_COLLECTION}/${cleanRecord.id}`
      );
    }
  }

  return cleanRecord;
}

export async function deleteRmStockFromCloud(id: string): Promise<void> {
  const safeId = sanitizeRmDocId(id, "RM");
  const current = readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []);
  const nextStock = current.filter((r) => r.id !== safeId && r.id !== id);
  writeChannelCache("stock", RM_STOCK_CACHE_KEY, nextStock);
  setRmCache(RM_STOCK_COLLECTION, nextStock);
  notifyLocalRmChannels("stock");

  if (!isRmWritePaused()) {
    try {
      await upsertDirtyStockChunksInFirestore<RmStockRecord>({
        db,
        collectionName: RM_STOCK_CHUNKS_COLLECTION,
        prefix: RM_STOCK_CHUNK_PREFIX,
        deleteIds: [safeId],
      });
    } catch (error) {
      handleRmFirestoreError(
        error,
        OperationType.DELETE,
        `${RM_STOCK_CHUNKS_COLLECTION}/${safeId}`
      );
    }
  }
}

export interface IssueRmStockParams {
  record: RmStockRecord;
  issuedQty: number;
  issuedWeightKg: number;
  orderNo?: string;
  machineId?: string;
  remark?: string;
  matchedStagingOrder?: RmStagingOrder;
  matchedStagingItemId?: string;
  baseStagingIssuedQty?: number;
}

export async function issueRmStockToCloud(
  params: IssueRmStockParams
): Promise<{ record: RmStockRecord; transaction: RmTransactionRecord }> {
  const {
    record,
    issuedQty,
    issuedWeightKg,
    orderNo = "",
    machineId = "",
    remark = "",
    matchedStagingOrder,
    matchedStagingItemId,
    baseStagingIssuedQty,
  } = params;

  const { dateYmd, timestamp } = formatNowTimestamp();
  const cleanOrderNo = String(orderNo || "").trim().toUpperCase().slice(0, 64);
  const cleanMachine = String(machineId || "").trim().toUpperCase().slice(0, 32);

  const cleanRecord = sanitizeRmStockPayload({
    ...record,
    issuedOrderNo: cleanOrderNo || record.issuedOrderNo || "",
    issuedMachineId: cleanMachine || record.issuedMachineId || "",
    issuedAt: timestamp,
    updatedAt: new Date().toISOString(),
  });

  const isBundle = cleanRecord.internalSubMode === "bundle";
  const displayCode = isBundle && cleanRecord.batchHu ? cleanRecord.batchHu : cleanRecord.batch;
  const txId = sanitizeRmDocId(
    `RMTX-OUT-${displayCode}-${Date.now()}`,
    "RMTX"
  );

  const autoRemark =
    remark.trim() ||
    `${isBundle ? "จ่ายออก Bundle" : "จ่ายออก Batch"} (${displayCode}) จำนวน ${issuedQty.toLocaleString()} แผ่น (${issuedWeightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG)${
      cleanRecord.status === "issued"
        ? " [ตัดสต๊อกหมด]"
        : ` [คงเหลือ ${cleanRecord.inboundQty.toLocaleString()} แผ่น]`
    }${cleanMachine ? ` -> เครื่อง ${cleanMachine}` : ""}${
      cleanOrderNo ? ` • Order: ${cleanOrderNo}` : ""
    }`;

  const txRecord: RmTransactionRecord = {
    id: txId,
    txType: "issue",
    inboundType: cleanRecord.inboundType,
    internalSubMode: cleanRecord.internalSubMode,
    batch: cleanRecord.batch,
    batchHu: cleanRecord.batchHu || "",
    materialNo: cleanRecord.materialNo,
    description: cleanRecord.description,
    weightKg: Number(issuedWeightKg) || 0,
    inboundQty: Number(issuedQty) || 0,
    fromLocation: cleanRecord.location || "-",
    toLocation: cleanMachine || cleanOrderNo || "PRODUCTION",
    machineId: cleanMachine,
    orderNo: cleanOrderNo,
    grade: cleanRecord.grade,
    thickness: cleanRecord.certThickness,
    width: cleanRecord.width,
    length: cleanRecord.length,
    manufacturer: cleanRecord.manufacturer,
    operator: getActiveRecorderDisplay().label,
    remark: autoRemark.slice(0, 256),
    timestamp,
    dateYmd,
    updatedAt: new Date().toISOString(),
  };

  let updatedStagingOrder: RmStagingOrder | null = null;
  if (matchedStagingOrder && matchedStagingItemId) {
    const nextItems = matchedStagingOrder.items.map((item) => {
      if (item.id !== matchedStagingItemId) return item;
      const plannedQty = Math.max(0, Number(item.inboundQty) || 0);
      const prevIssuedQty =
        typeof item.issuedQty === "number" && Number.isFinite(item.issuedQty)
          ? Math.max(0, item.issuedQty)
          : typeof baseStagingIssuedQty === "number" && Number.isFinite(baseStagingIssuedQty)
          ? Math.max(0, baseStagingIssuedQty)
          : 0;
      const nextIssuedQty = Number(
        (prevIssuedQty + Math.max(0, Number(issuedQty) || 0)).toFixed(2)
      );
      const prevIssuedWeightKg = Math.max(0, Number(item.issuedWeightKg) || 0);
      const nextIssuedWeightKg = Number(
        (prevIssuedWeightKg + Math.max(0, Number(issuedWeightKg) || 0)).toFixed(3)
      );
      const isItemFullyIssued =
        plannedQty <= 0 || nextIssuedQty >= plannedQty - 0.0001;

      return {
        ...item,
        issuedQty: nextIssuedQty,
        issuedWeightKg: nextIssuedWeightKg,
        status: isItemFullyIssued ? ("issued" as const) : ("staged" as const),
        issuedAt: timestamp,
      };
    });
    const allIssued = nextItems.length > 0 && nextItems.every((i) => i.status === "issued");
    updatedStagingOrder = sanitizeRmStagingOrderPayload({
      ...matchedStagingOrder,
      items: nextItems,
      status: allIssued ? "completed" : "in_progress",
      updatedAt: new Date().toISOString(),
    });
  }

  // Update Local Caches immediately for instant UI synchronization (channel-scoped)
  const currentStock = readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []);
  const nextStock = [
    cleanRecord,
    ...currentStock.filter((item) => item.id !== cleanRecord.id),
  ];
  writeChannelCache("stock", RM_STOCK_CACHE_KEY, nextStock);
  setRmCache(RM_STOCK_COLLECTION, nextStock);

  const currentTx = readChannelCache<RmTransactionRecord[]>("transactions", RM_TX_CACHE_KEY, []);
  const nextTx = [txRecord, ...currentTx];
  writeChannelCache("transactions", RM_TX_CACHE_KEY, nextTx);
  setRmCache(`${RM_TRANSACTIONS_COLLECTION}:${getRmTxCutoffYmd(RM_TX_LOOKBACK_DAYS)}`, nextTx);

  const changedChannels: RmCacheChannel[] = ["stock", "transactions"];
  if (updatedStagingOrder) {
    const currentOrders = readChannelCache<RmStagingOrder[]>("staging", RM_STAGING_CACHE_KEY, []);
    const nextOrders = [
      updatedStagingOrder,
      ...currentOrders.filter(
        (o) => o.id !== updatedStagingOrder!.id && o.orderNo !== updatedStagingOrder!.orderNo
      ),
    ];
    writeChannelCache("staging", RM_STAGING_CACHE_KEY, nextOrders);
    setRmCache(RM_STAGING_COLLECTION, nextOrders);
    changedChannels.push("staging");
  }

  notifyLocalRmChannels(...changedChannels);

  if (!isRmWritePaused()) {
    try {
      const tasks: Promise<unknown>[] = [
        upsertDirtyStockChunksInFirestore<RmStockRecord>({
          db,
          collectionName: RM_STOCK_CHUNKS_COLLECTION,
          prefix: RM_STOCK_CHUNK_PREFIX,
          upserts: [cleanRecord],
        }),
        upsertDailyBucketRecordsInFirestore<RmTransactionRecord>({
          db,
          collectionName: RM_TX_BUCKETS_COLLECTION,
          prefix: RM_TX_BUCKET_PREFIX,
          records: [txRecord],
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: RM_TX_SHARDS_PER_DAY,
        }),
      ];
      if (updatedStagingOrder) {
        tasks.push(
          setDoc(
            doc(db, RM_STAGING_COLLECTION, updatedStagingOrder.id),
            updatedStagingOrder,
            { merge: true }
          )
        );
      }
      await Promise.all(tasks);
    } catch (error) {
      handleRmFirestoreError(
        error,
        OperationType.WRITE,
        `${RM_STOCK_CHUNKS_COLLECTION}/${cleanRecord.id}`
      );
    }
  }

  return { record: cleanRecord, transaction: txRecord };
}

export async function saveRmStagingOrderToCloud(
  order: RmStagingOrder
): Promise<RmStagingOrder> {
  const cleanOrder = sanitizeRmStagingOrderPayload(order);

  const currentOrders = readChannelCache<RmStagingOrder[]>("staging", RM_STAGING_CACHE_KEY, []);
  const existsIdx = currentOrders.findIndex(
    (o) => o.id === cleanOrder.id || o.orderNo === cleanOrder.orderNo
  );
  const nextOrders =
    existsIdx >= 0
      ? currentOrders.map((o, idx) => (idx === existsIdx ? cleanOrder : o))
      : [cleanOrder, ...currentOrders];
  writeChannelCache("staging", RM_STAGING_CACHE_KEY, nextOrders);
  setRmCache(RM_STAGING_COLLECTION, nextOrders);
  notifyLocalRmChannels("staging");

  if (!isRmWritePaused()) {
    try {
      await setDoc(doc(db, RM_STAGING_COLLECTION, cleanOrder.id), cleanOrder, {
        merge: true,
      });
    } catch (error) {
      handleRmFirestoreError(
        error,
        OperationType.WRITE,
        `${RM_STAGING_COLLECTION}/${cleanOrder.id}`
      );
    }
  }

  return cleanOrder;
}

export async function deleteRmStagingOrderFromCloud(order: RmStagingOrder): Promise<void> {
  const safeId = sanitizeRmDocId(order.id || `RMSTG-${order.orderNo}`, "RMSTG");
  const currentOrders = readChannelCache<RmStagingOrder[]>("staging", RM_STAGING_CACHE_KEY, []);
  const nextOrders = currentOrders.filter((o) => o.id !== safeId && o.orderNo !== order.orderNo);
  writeChannelCache("staging", RM_STAGING_CACHE_KEY, nextOrders);
  setRmCache(RM_STAGING_COLLECTION, nextOrders);
  notifyLocalRmChannels("staging");

  if (!isRmWritePaused()) {
    try {
      await deleteDoc(doc(db, RM_STAGING_COLLECTION, safeId));
    } catch (error) {
      handleRmFirestoreError(error, OperationType.DELETE, `${RM_STAGING_COLLECTION}/${safeId}`);
    }
  }
}

function sanitizeRmStagingOrderPayload(order: RmStagingOrder): RmStagingOrder {
  const safeOrderNo = String(order.orderNo || "").trim().toUpperCase().slice(0, 64);
  const safeId = sanitizeRmDocId(order.id || `RMSTG-${safeOrderNo}`, "RMSTG").slice(0, 128);
  const cleanItems: RmStagingItem[] = (order.items || []).map((item, idx) => {
    const cleanItem: RmStagingItem = {
      id: String(item.id || `${safeId}-ITEM-${idx + 1}`),
      batch: String(item.batch || "").trim().toUpperCase(),
      grade: String(item.grade || "").trim(),
      thickness: String(item.thickness || "").trim(),
      width: String(item.width || "").trim(),
      length: String(item.length || "").trim(),
      weightKg: Number(item.weightKg) || 0,
      inboundQty: Number(item.inboundQty) || 0,
      sourceLocation: String(item.sourceLocation || "").trim(),
      status: item.status || "pending",
    };
    if (typeof item.issuedQty === "number" && Number.isFinite(item.issuedQty)) {
      cleanItem.issuedQty = Math.max(0, Number(item.issuedQty.toFixed(2)));
    }
    if (typeof item.issuedWeightKg === "number" && Number.isFinite(item.issuedWeightKg)) {
      cleanItem.issuedWeightKg = Math.max(0, Number(item.issuedWeightKg.toFixed(3)));
    }
    if (item.batchHu) cleanItem.batchHu = String(item.batchHu).trim();
    if (item.materialNo) cleanItem.materialNo = String(item.materialNo).trim();
    if (item.rawMaterial) cleanItem.rawMaterial = String(item.rawMaterial).trim();
    if (item.description) cleanItem.description = String(item.description).trim();
    if (item.qualityGrade) cleanItem.qualityGrade = String(item.qualityGrade).trim();
    if (item.storageLocation) cleanItem.storageLocation = String(item.storageLocation).trim();
    if (item.salesOrder) cleanItem.salesOrder = String(item.salesOrder).trim();
    if (item.salesItem) cleanItem.salesItem = String(item.salesItem).trim();
    if (item.customerFor) cleanItem.customerFor = String(item.customerFor).trim();
    if (item.planStatus) cleanItem.planStatus = String(item.planStatus).trim();
    if (item.stagedAt) cleanItem.stagedAt = item.stagedAt;
    if (item.issuedAt) cleanItem.issuedAt = item.issuedAt;
    if (item.bomItem) cleanItem.bomItem = item.bomItem;
    if (item.unit) cleanItem.unit = item.unit;
    if (item.isTemporary !== undefined) cleanItem.isTemporary = Boolean(item.isTemporary);
    if (item.tempOrderRef) cleanItem.tempOrderRef = item.tempOrderRef;
    return cleanItem;
  });

  const cleanOrder: RmStagingOrder = {
    id: safeId,
    orderNo: safeOrderNo,
    machineId: String(order.machineId || "").trim().toUpperCase(),
    createdDate: String(order.createdDate || ""),
    createdAt: String(order.createdAt || ""),
    status: order.status || "pending",
    items: cleanItems,
    updatedAt: new Date().toISOString(),
  };
  if (order.isTemporary !== undefined) cleanOrder.isTemporary = Boolean(order.isTemporary);
  if (order.matchedOrderNo) cleanOrder.matchedOrderNo = order.matchedOrderNo;
  if (order.operatorDismissed !== undefined) {
    cleanOrder.operatorDismissed = Boolean(order.operatorDismissed);
  }
  return cleanOrder;
}

export async function saveRmStagingOrdersBatchToCloud(
  incomingOrders: RmStagingOrder[],
  mode: "merge" | "replace" = "merge"
): Promise<RmStagingOrder[]> {
  const cleanIncoming = incomingOrders
    .filter((o) => String(o.orderNo || "").trim().length > 0 && (o.items?.length || 0) > 0)
    .map(sanitizeRmStagingOrderPayload);

  const currentOrders = readChannelCache<RmStagingOrder[]>("staging", RM_STAGING_CACHE_KEY, []);
  const incomingIdSet = new Set(cleanIncoming.map((o) => o.id));
  const incomingOrderNoSet = new Set(cleanIncoming.map((o) => o.orderNo));

  const nextOrders: RmStagingOrder[] =
    mode === "replace"
      ? cleanIncoming
      : [
          ...cleanIncoming,
          ...currentOrders.filter(
            (o) => !incomingIdSet.has(o.id) && !incomingOrderNoSet.has(o.orderNo)
          ),
        ];

  writeChannelCache("staging", RM_STAGING_CACHE_KEY, nextOrders);
  setRmCache(RM_STAGING_COLLECTION, nextOrders);
  notifyLocalRmChannels("staging");

  if (!isRmWritePaused()) {
    try {
      const ops: Array<{ type: "set"; order: RmStagingOrder } | { type: "delete"; id: string }> =
        [];

      if (mode === "replace") {
        const snap = await getDocs(collection(db, RM_STAGING_COLLECTION));
        snap.forEach((d) => {
          if (!incomingIdSet.has(d.id)) {
            ops.push({ type: "delete", id: d.id });
          }
        });
      }

      cleanIncoming.forEach((order) => {
        ops.push({ type: "set", order });
      });

      const BATCH_LIMIT = 400;
      for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
        const slice = ops.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        slice.forEach((op) => {
          if (op.type === "delete") {
            batch.delete(doc(db, RM_STAGING_COLLECTION, op.id));
          } else {
            batch.set(doc(db, RM_STAGING_COLLECTION, op.order.id), op.order, { merge: true });
          }
        });
        await batch.commit();
      }
    } catch (error) {
      handleRmFirestoreError(error, OperationType.WRITE, RM_STAGING_COLLECTION);
    }
  }

  return nextOrders;
}

export async function clearRmStagingOrdersFromCloud(): Promise<void> {
  writeChannelCache("staging", RM_STAGING_CACHE_KEY, []);
  setRmCache(RM_STAGING_COLLECTION, []);
  notifyLocalRmChannels("staging");

  if (!isRmWritePaused()) {
    try {
      const snap = await getDocs(collection(db, RM_STAGING_COLLECTION));
      const ids = snap.docs.map((d) => d.id);
      const BATCH_LIMIT = 400;
      for (let i = 0; i < ids.length; i += BATCH_LIMIT) {
        const batch = writeBatch(db);
        ids.slice(i, i + BATCH_LIMIT).forEach((id) => {
          batch.delete(doc(db, RM_STAGING_COLLECTION, id));
        });
        await batch.commit();
      }
    } catch (error) {
      handleRmFirestoreError(error, OperationType.DELETE, RM_STAGING_COLLECTION);
    }
  }
}

export async function relocateRmStockInCloud(params: {
  recordIds: string[];
  targetLocation: string;
}): Promise<number> {
  const { recordIds, targetLocation } = params;
  const cleanLoc = targetLocation.trim().toUpperCase();
  if (!cleanLoc || recordIds.length === 0) return 0;

  const { dateYmd, timestamp } = formatNowTimestamp();
  const currentStock = readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []);
  const currentTx = readChannelCache<RmTransactionRecord[]>("transactions", RM_TX_CACHE_KEY, []);
  const recordIdSet = new Set(recordIds);
  const updatedRecords: RmStockRecord[] = [];
  const newTxs: RmTransactionRecord[] = [];

  const nextStock = currentStock.map((rec) => {
    if (!recordIdSet.has(rec.id)) return rec;
    const prevLoc = rec.location;
    const updated: RmStockRecord = {
      ...rec,
      previousLocation: prevLoc,
      location: cleanLoc,
      scanTimestamp: timestamp,
      updatedAt: new Date().toISOString(),
    };
    updatedRecords.push(updated);
    newTxs.push({
      id: sanitizeRmDocId(`RMTX-REL-${rec.batch}-${Date.now()}-${updatedRecords.length}`, "RMTX"),
      txType: "relocate",
      batch: rec.batch,
      batchHu: rec.batchHu,
      materialNo: rec.materialNo,
      description: rec.description,
      weightKg: rec.weightKg,
      inboundQty: rec.inboundQty,
      fromLocation: prevLoc,
      toLocation: cleanLoc,
      operator: getActiveRecorderDisplay().label,
      remark: `ย้าย Layout ${rec.batchHu || rec.batch}: ${prevLoc} -> ${cleanLoc}`,
      timestamp,
      dateYmd,
      updatedAt: new Date().toISOString(),
    });
    return updated;
  });

  writeChannelCache("stock", RM_STOCK_CACHE_KEY, nextStock);
  setRmCache(RM_STOCK_COLLECTION, nextStock);
  const nextTx = [...newTxs, ...currentTx];
  writeChannelCache("transactions", RM_TX_CACHE_KEY, nextTx);
  setRmCache(`${RM_TRANSACTIONS_COLLECTION}:${getRmTxCutoffYmd(RM_TX_LOOKBACK_DAYS)}`, nextTx);
  notifyLocalRmChannels("stock", "transactions");

  if (!isRmWritePaused()) {
    try {
      await Promise.all([
        upsertDirtyStockChunksInFirestore<RmStockRecord>({
          db,
          collectionName: RM_STOCK_CHUNKS_COLLECTION,
          prefix: RM_STOCK_CHUNK_PREFIX,
          upserts: updatedRecords,
        }),
        upsertDailyBucketRecordsInFirestore<RmTransactionRecord>({
          db,
          collectionName: RM_TX_BUCKETS_COLLECTION,
          prefix: RM_TX_BUCKET_PREFIX,
          records: newTxs,
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: RM_TX_SHARDS_PER_DAY,
        }),
      ]);
    } catch (error) {
      handleRmFirestoreError(error, OperationType.WRITE, RM_STOCK_CHUNKS_COLLECTION);
    }
  }

  return updatedRecords.length;
}

export function parseRmDescDimensions(
  description: string | undefined | null
): { thickness: string; width: string; length: string } {
  const text = String(description ?? "").trim();
  if (!text || text === "-") return { thickness: "-", width: "-", length: "-" };
  const match = text.match(
    /(?:^|[^\d.])(\d+(?:,\d{3})*(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:,\d{3})*(?:\.\d+)?)(?=$|[^\d])/
  );
  if (!match) return { thickness: "-", width: "-", length: "-" };
  return { thickness: match[1], width: match[2], length: match[3] };
}

export function calcRmFormulaWeightKg(
  qty: number,
  tStr: string | number | undefined,
  wStr: string | number | undefined,
  lStr: string | number | undefined
): number {
  const q = Number(qty) || 0;
  const t = parseFloat(String(tStr ?? "0").replace(/,/g, "")) || 0;
  const w = parseFloat(String(wStr ?? "0").replace(/,/g, "")) || 0;
  const l = parseFloat(String(lStr ?? "0").replace(/,/g, "")) || 0;
  if (q <= 0 || t <= 0 || w <= 0 || l <= 0) return 0;
  return Number((q * t * w * l * 0.00000785).toFixed(3));
}

export function calcRmFormulaQtyFromWeightKg(
  weightKg: number,
  tStr: string | number | undefined,
  wStr: string | number | undefined,
  lStr: string | number | undefined
): number {
  const weight = Number(weightKg) || 0;
  const t = parseFloat(String(tStr ?? "0").replace(/,/g, "")) || 0;
  const w = parseFloat(String(wStr ?? "0").replace(/,/g, "")) || 0;
  const l = parseFloat(String(lStr ?? "0").replace(/,/g, "")) || 0;
  if (weight <= 0 || t <= 0 || w <= 0 || l <= 0) return 0;
  const rawQty = weight / t / w / l / 0.00000785;
  if (Math.abs(rawQty - Math.round(rawQty)) < 0.01) {
    return Math.round(rawQty);
  }
  return Number(rawQty.toFixed(2));
}

export function resolveRmSapWeightKg(
  rawVal: number,
  tStr: string | number | undefined,
  wStr: string | number | undefined,
  lStr: string | number | undefined
): number {
  const val = Number(rawVal) || 0;
  if (val <= 0) return 0;
  const unitSheetWeight = calcRmFormulaWeightKg(1, tStr, wStr, lStr);
  if (unitSheetWeight <= 0) return val;
  const isAlreadyWeightKg =
    val >= unitSheetWeight * 0.9 ||
    Math.abs(val - Math.round(val)) > 0.001 ||
    val * unitSheetWeight > 25000;
  return isAlreadyWeightKg
    ? Number(val.toFixed(3))
    : Number((val * unitSheetWeight).toFixed(3));
}

function hasRmStockChangedForEnrichment(a: RmStockRecord, b: RmStockRecord): boolean {
  return (
    a.batch !== b.batch ||
    (a.batchHu || "") !== (b.batchHu || "") ||
    a.sapCategory !== b.sapCategory ||
    a.storageLocation !== b.storageLocation ||
    a.materialNo !== b.materialNo ||
    a.description !== b.description ||
    a.certThickness !== b.certThickness ||
    a.width !== b.width ||
    a.length !== b.length ||
    a.grade !== b.grade ||
    a.unrestricted !== b.unrestricted ||
    a.weightKg !== b.weightKg ||
    a.initialWeightKg !== b.initialWeightKg ||
    a.inboundQty !== b.inboundQty ||
    a.manufacturer !== b.manufacturer ||
    (a.salesDocument || "") !== (b.salesDocument || "") ||
    (a.salesItem || "0") !== (b.salesItem || "0") ||
    (a.conditionText || "") !== (b.conditionText || "") ||
    Boolean(a.hasSapData) !== Boolean(b.hasSapData) ||
    (Number(a.pendingPreSapQty) || 0) !== (Number(b.pendingPreSapQty) || 0) ||
    (Number(a.pendingPreSapWeightKg) || 0) !== (Number(b.pendingPreSapWeightKg) || 0)
  );
}

export async function saveRmSapChunksToCloud(
  items: RmSapMasterItem[],
  onProgress?: (currentChunk: number, totalChunks: number) => void,
  liveStockRecords?: RmStockRecord[]
): Promise<number> {
  writeChannelCache("sap", RM_SAP_CACHE_KEY, items);

  // Enrich any existing scanned rmStock records that match (Material No. + Batch), Batch, Material No., or BAHCH HU
  // Separate Batch vs Bundle lookup maps so Batch and Bundle records match accurately
  const byMatBatch = new Map<string, RmSapMasterItem>();
  const byBatch = new Map<string, RmSapMasterItem>();
  const byBundleBatch = new Map<string, RmSapMasterItem>();
  const byHu = new Map<string, RmSapMasterItem>();
  const byMaterialNo = new Map<string, RmSapMasterItem>();
  items.forEach((it) => {
    const isBundleSap = (it.sapType || (it.batchHu ? "bundle" : "batch")) === "bundle";
    const normBatch = (it.batch || "").trim().toUpperCase();
    const normHu = (it.batchHu || "").trim().toUpperCase().replace(/^0+(?=10\d{6,14}$)/, "");
    const normMat = (it.materialNo || "").trim().toUpperCase();
    if (normHu) byHu.set(normHu, it);
    if (normBatch) {
      if (isBundleSap) {
        if (!byBundleBatch.has(normBatch)) byBundleBatch.set(normBatch, it);
      } else {
        if (!byBatch.has(normBatch)) byBatch.set(normBatch, it);
        if (normMat && normMat !== "-") {
          const mbKey = `${normMat}::${normBatch}`;
          if (!byMatBatch.has(mbKey)) byMatBatch.set(mbKey, it);
        }
      }
    }
    if (!isBundleSap && normMat && normMat !== "-") {
      if (!byMaterialNo.has(normMat)) byMaterialNo.set(normMat, it);
    }
  });

  const cachedStock = readChannelCache<RmStockRecord[]>("stock", RM_STOCK_CACHE_KEY, []);
  const currentStock =
    liveStockRecords && liveStockRecords.length > 0 ? liveStockRecords : cachedStock;
  const enrichedDocs: RmStockRecord[] = [];
  const nextStock = currentStock.map((rec) => {
    const isBundleRec = rec.internalSubMode === "bundle";
    const normRecHu = (rec.batchHu || "").trim().toUpperCase().replace(/^0+(?=10\d{6,14}$)/, "");
    const normRecBatch = (rec.batch || "").trim().toUpperCase();
    const normRecMat = (rec.materialNo || "").trim().toUpperCase();
    const hasRecMat = Boolean(normRecMat && normRecMat !== "-");
    const match = isBundleRec
      ? (normRecHu ? byHu.get(normRecHu) : undefined) ||
        (normRecBatch ? byBundleBatch.get(normRecBatch) : undefined)
      : (hasRecMat && normRecBatch ? byMatBatch.get(`${normRecMat}::${normRecBatch}`) : undefined) ||
        (hasRecMat ? byMaterialNo.get(normRecMat) : undefined) ||
        (!hasRecMat && normRecBatch ? byBatch.get(normRecBatch) : undefined) ||
        (normRecBatch ? byMaterialNo.get(normRecBatch) : undefined) ||
        (normRecHu ? byHu.get(normRecHu) : undefined);

    if (!match) return rec;

    const sapMatchHu = (match.batchHu || "").trim();
    const isValidSapHu = /^10\d{6,14}$/.test(sapMatchHu);

    // Resolve dimensions from SAP (or parse from Material Description for Bundle)
    const descForDims =
      match.description && match.description !== "-" ? match.description : rec.description;
    const parsedDescDims = parseRmDescDimensions(descForDims);
    const pickDim = (a?: string, b?: string, c?: string) => {
      for (const candidate of [a, b, c]) {
        const clean = String(candidate || "").trim();
        if (clean && clean !== "-") return clean;
      }
      return "-";
    };
    const effThickness = pickDim(match.certThickness, rec.certThickness, parsedDescDims.thickness);
    const effWidth = pickDim(match.width, rec.width, parsedDescDims.width);
    const effLength = pickDim(match.length, rec.length, parsedDescDims.length);

    // Determine SAP base quantity & weight
    const sapUnrestrNum =
      parseFloat(String(match.unrestricted || "").replace(/,/g, "")) || 0;
    const sapBaseQty = isBundleRec
      ? Number(match.inboundQty) || 0
      : sapUnrestrNum > 0
      ? sapUnrestrNum
      : Number(match.inboundQty) > 0
      ? Number(match.inboundQty)
      : 0;
    const sapFormulaWeightKg = calcRmFormulaWeightKg(
      sapBaseQty,
      effThickness,
      effWidth,
      effLength
    );
    const sapBaseWeightKg = isBundleRec
      ? Number(match.weightKg) > 0
        ? Number(match.weightKg)
        : sapFormulaWeightKg
      : sapFormulaWeightKg > 0
      ? sapFormulaWeightKg
      : Number(match.weightKg) > 0
      ? Number(Number(match.weightKg).toFixed(3))
      : 0;

    // Enrich spec & compute weight while strictly preserving each Location's scanned sheet count
    const isActive = rec.status !== "issued";
    let finalQty = Number(rec.inboundQty) || 0;
    let finalWeightKg = Number(rec.weightKg) || 0;
    let finalInitialWeightKg = Number(rec.initialWeightKg) || 0;
    let finalUnrestricted = rec.unrestricted || "0";

    if (isActive) {
      if (
        isBundleRec &&
        (!rec.hasSapData ||
          (Number(rec.pendingPreSapQty) || 0) > 0 ||
          (Number(rec.pendingPreSapWeightKg) || 0) > 0) &&
        sapBaseQty > 0
      ) {
        const preSapQty =
          Number(rec.pendingPreSapQty) > 0
            ? Number(rec.pendingPreSapQty)
            : Number(rec.inboundQty) || 0;
        let preSapWeight =
          Number(rec.pendingPreSapWeightKg) > 0
            ? Number(rec.pendingPreSapWeightKg)
            : Number(rec.weightKg) || 0;
        if (preSapWeight <= 0 && preSapQty > 0) {
          const calcW = calcRmFormulaWeightKg(preSapQty, effThickness, effWidth, effLength);
          preSapWeight =
            calcW > 0
              ? calcW
              : sapBaseQty > 0 && sapBaseWeightKg > 0
              ? Number(((sapBaseWeightKg / sapBaseQty) * preSapQty).toFixed(3))
              : 0;
        }
        finalQty = Number((sapBaseQty + preSapQty).toFixed(2));
        finalWeightKg = Number((sapBaseWeightKg + preSapWeight).toFixed(3));
        finalUnrestricted =
          finalWeightKg > 0 ? finalWeightKg.toFixed(3) : finalQty.toFixed(3);
      } else {
        if (finalQty > 0 && finalWeightKg <= 0) {
          const calcW = calcRmFormulaWeightKg(finalQty, effThickness, effWidth, effLength);
          if (calcW > 0) {
            finalWeightKg = calcW;
            finalUnrestricted = calcW.toFixed(3);
          } else if (sapBaseQty > 0 && sapBaseWeightKg > 0) {
            finalWeightKg = Number(((sapBaseWeightKg / sapBaseQty) * finalQty).toFixed(3));
            finalUnrestricted = finalWeightKg.toFixed(3);
          }
        }
        if (finalQty <= 0 && !rec.issuedAt && sapBaseQty > 0) {
          finalQty = sapBaseQty;
          finalWeightKg = sapBaseWeightKg;
          finalUnrestricted =
            finalWeightKg > 0 ? finalWeightKg.toFixed(3) : finalQty.toFixed(3);
        }
      }
      if (finalInitialWeightKg <= 0) {
        finalInitialWeightKg = finalWeightKg > 0 ? finalWeightKg : sapBaseWeightKg;
      }
    }

    const updated = sanitizeRmStockPayload({
      ...rec,
      batch:
        match.batch &&
        (!rec.batch ||
          rec.batch === "UNKNOWN" ||
          (rec.internalSubMode === "bundle" && rec.batch === rec.batchHu) ||
          (rec.internalSubMode !== "bundle" &&
            !byBatch.has(normRecBatch) &&
            normRecMat !== "" &&
            normRecMat !== "-" &&
            normRecBatch === normRecMat))
          ? match.batch
          : rec.batch,
      batchHu:
        rec.internalSubMode === "bundle" &&
        isValidSapHu &&
        (!rec.batchHu || rec.batchHu === rec.batch || !/^10\d{6,14}$/.test(rec.batchHu))
          ? sapMatchHu
          : rec.batchHu,
      sapCategory: match.sapCategory || rec.sapCategory,
      storageLocation: match.storageLocation || rec.storageLocation,
      materialNo: match.materialNo && match.materialNo !== "-" ? match.materialNo : rec.materialNo,
      description:
        match.description && match.description !== "-" ? match.description : rec.description,
      certThickness: effThickness,
      width: effWidth,
      length: effLength,
      grade: match.grade && match.grade !== "-" ? match.grade : rec.grade,
      unrestricted: finalUnrestricted,
      weightKg: finalWeightKg,
      initialWeightKg: finalInitialWeightKg,
      inboundQty: finalQty,
      manufacturer:
        match.manufacturer !== undefined && match.manufacturer !== "-"
          ? match.manufacturer
          : rec.manufacturer,
      salesDocument: match.salesDocument ?? rec.salesDocument ?? "",
      salesItem: match.salesItem ?? rec.salesItem ?? "0",
      conditionText: match.conditionText ?? rec.conditionText ?? "",
      hasSapData: true,
      pendingPreSapQty: 0,
      pendingPreSapWeightKg: 0,
    });
    if (!hasRmStockChangedForEnrichment(rec, updated)) {
      return rec;
    }
    enrichedDocs.push(updated);
    return updated;
  });

  const totalChunks = Math.max(1, Math.ceil(items.length / RM_SAP_CHUNK_SIZE));
  setRmCache(RM_SAP_CHUNKS_COLLECTION, { items, chunkCount: totalChunks });

  if (enrichedDocs.length > 0) {
    writeChannelCache("stock", RM_STOCK_CACHE_KEY, nextStock);
    setRmCache(RM_STOCK_COLLECTION, nextStock);
    notifyLocalRmChannels("sap", "stock");
  } else {
    notifyLocalRmChannels("sap");
  }

  if (!isRmWritePaused()) {
    try {
      // Only write dirty stock chunk docs for records that actually changed during SAP enrichment
      if (enrichedDocs.length > 0) {
        await upsertDirtyStockChunksInFirestore<RmStockRecord>({
          db,
          collectionName: RM_STOCK_CHUNKS_COLLECTION,
          prefix: RM_STOCK_CHUNK_PREFIX,
          upserts: enrichedDocs,
        });
      }

      // Overwrite deterministic chunk IDs in batches (eliminates unnecessary delete-all + sequential setDoc)
      const activeChunkIds = new Set<string>();
      const CHUNK_BATCH_SIZE = 10; // Keep total batch payload safely under 10MB Firestore limit
      const nowIso = new Date().toISOString();
      for (let start = 0; start < totalChunks; start += CHUNK_BATCH_SIZE) {
        const end = Math.min(totalChunks, start + CHUNK_BATCH_SIZE);
        const chunkBatch = writeBatch(db);
        for (let idx = start; idx < end; idx++) {
          const slice = items.slice(idx * RM_SAP_CHUNK_SIZE, (idx + 1) * RM_SAP_CHUNK_SIZE);
          const chunkId = `rm_sap_chunk_${String(idx).padStart(4, "0")}`;
          activeChunkIds.add(chunkId);
          chunkBatch.set(doc(db, RM_SAP_CHUNKS_COLLECTION, chunkId), {
            id: chunkId,
            chunkIndex: idx,
            totalChunks,
            totalItems: items.length,
            itemCount: slice.length,
            items: slice,
            updatedAt: nowIso,
          });
        }
        await chunkBatch.commit();
        onProgress?.(end, totalChunks);
      }

      // Delete only obsolete surplus chunks (if previous upload had more chunks than current)
      const existingSnap = await getDocs(collection(db, RM_SAP_CHUNKS_COLLECTION));
      const surplusDocs = existingSnap.docs.filter((d) => !activeChunkIds.has(d.id));
      for (let i = 0; i < surplusDocs.length; i += 400) {
        const delBatch = writeBatch(db);
        surplusDocs.slice(i, i + 400).forEach((d) => delBatch.delete(d.ref));
        await delBatch.commit();
      }
    } catch (error) {
      handleRmFirestoreError(error, OperationType.WRITE, RM_SAP_CHUNKS_COLLECTION);
    }
  }

  return totalChunks;
}

export async function clearRmSapChunksFromCloud(): Promise<void> {
  writeChannelCache("sap", RM_SAP_CACHE_KEY, []);
  setRmCache(RM_SAP_CHUNKS_COLLECTION, { items: [], chunkCount: 0 });
  notifyLocalRmChannels("sap");

  if (!isRmWritePaused()) {
    try {
      const snap = await getDocs(collection(db, RM_SAP_CHUNKS_COLLECTION));
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const b = writeBatch(db);
        docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
        await b.commit();
      }
    } catch (error) {
      handleRmFirestoreError(error, OperationType.DELETE, RM_SAP_CHUNKS_COLLECTION);
    }
  }
}
