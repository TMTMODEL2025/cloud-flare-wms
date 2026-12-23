import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDoc,
  getDocs,
  getDocsFromServer,
  query,
  where,
} from "firebase/firestore";
import { dbCoil, handleFirestoreError, OperationType } from "./firebase";
import { getActiveRecorderDisplay } from "./authWorkforceService";
import {
  readFreshIdbCache,
  readIdbCacheEntry,
  writeIdbCache,
  deleteIdbCache,
} from "../utils/idbCache";
import {
  fetchDailyBucketsFromFirestore,
  fetchStockChunksFromFirestore,
  subscribeDailyBucketsFromFirestore,
  subscribeStockChunksFromFirestore,
  upsertDailyBucketRecordsInFirestore,
  upsertDirtyStockChunksInFirestore,
  writeFullStockChunksToFirestore,
} from "./warehouseChunkStore";

import {
  DEFAULT_COIL_MACHINES,
  sanitizeCoilMachineList,
} from "../utils/coilMachineManager";
import { sortCoilStagingOrdersByPasteOrder } from "../utils/coilPickListTable";
import {
  CoilInboundPlanItem,
  CoilInboundPlanDateDoc,
  buildDateShardedInboundDocs,
} from "../utils/coilInboundPlan";

// ============================================================================
// Dedicated Firestore Collections for Steel Coil Management (tmt-wms-coil)
// ============================================================================
export const COIL_STOCK_COLLECTION = "coil_stock";
export const COIL_STOCK_CHUNKS_COLLECTION = "coil_stock_chunks";
export const COIL_TRANSACTIONS_COLLECTION = "coil_transactions";
export const COIL_TX_BUCKETS_COLLECTION = "coil_tx_buckets";
export const COIL_STAGING_COLLECTION = "coil_staging";
export const COIL_LAYOUTS_COLLECTION = "coil_layouts";
export const COIL_SAP_CHUNKS_COLLECTION = "coil_sap_chunks";
export const COIL_INBOUND_PLANS_COLLECTION = "coil_inbound_plans";

const COIL_INBOUND_PLAN_CACHE_KEY = "tmt_wms_coil_inbound_plans_v1";

export const COIL_MACHINES_DOC_ID = "coil_machines_config";
const COIL_MACHINES_BAY_CODE = "COIL_MACHINES_CONFIG";
const COIL_MACHINES_CACHE_KEY = "tmt_wms_coil_machines_v1";
const COIL_MACHINES_MEMORY_KEY = `${COIL_LAYOUTS_COLLECTION}/${COIL_MACHINES_DOC_ID}`;

const COIL_STOCK_CHUNK_PREFIX = "coil_stk";
const COIL_TX_BUCKET_PREFIX = "coil_tx";
const COIL_TX_SHARDS_PER_DAY = 4;

export type CoilModeTab =
  | "inbound"
  | "inbound_plan"
  | "operator_receive"
  | "outbound"
  | "relocate_layout"
  | "stock_balance"
  | "warehouse_3d";

export type CoilStatus = "available" | "staged" | "issued";

export interface CoilStockRecord {
  id: string;
  batch: string; // Primary Barcode / Batch No. (e.g., MC2600125A or 10-char SAP batch)
  coilNo: string; // Mother Coil / Mill Coil No.
  location: string; // Current Layout Bay/Slot (e.g., CL1-A01, CL2-B02)
  previousLocation?: string;
  status: CoilStatus;
  weightKg: number;
  initialWeightKg: number;
  certThickness: string; // e.g. "2.00"
  targetThickness?: string;
  width: string; // e.g. "1219"
  grade: string; // e.g. "SS400", "SPCC", "SGCC"
  manufacturer: string; // e.g. "SSI", "GJ", "POSCO", "JFE"
  supplier?: string;
  machine?: string; // Source or Target Slitting Machine (e.g., SM01, SM02, EXTERNAL)
  inboundType?: "external" | "internal";
  orderNo?: string;
  stagedOrderNo?: string;
  stagedMachineId?: string;
  stagedAt?: string;
  issuedOrderNo?: string;
  issuedMachineId?: string;
  issuedAt?: string;
  materialNo?: string;
  salesDoc?: string;
  qualityClass?: string;
  description?: string;
  skinpass?: string;
  storageLocation?: string;
  conditionText?: string;
  heatNo?: string;
  pieceWeightKg?: number;
  actualWeightKg?: number;
  usageType?: string;
  remark?: string;
  hasSapData?: boolean;
  scanTimestamp: string;
  updatedAt: string;
}

export interface CoilTransactionRecord {
  id: string;
  txType: "inbound" | "staging" | "issue" | "relocate" | "return" | "adjust";
  batch: string;
  coilNo: string;
  weightKg: number;
  fromLocation: string;
  toLocation: string;
  machineId?: string;
  orderNo?: string;
  grade?: string;
  thickness?: string;
  width?: string;
  manufacturer?: string;
  operator?: string;
  remark?: string;
  timestamp: string; // YYYY-MM-DD HH:mm:ss
  dateYmd: string; // YYYY-MM-DD
  updatedAt: string;
}

export interface CoilStagingItem {
  id: string;
  batch: string;
  coilNo: string;
  grade: string;
  thickness: string;
  width: string;
  weightKg: number;
  sourceLocation: string;
  status: "pending" | "staged" | "issued";
  stagedAt?: string;
  issuedAt?: string;
  description?: string;
  material?: string;
  bomItem?: string;
  unit?: string;
  storageLocation?: string;
  isTemporary?: boolean;
  tempOrderRef?: string;
  deliveryStatus?: "in_transit" | "delivered";
  mhTransferId?: string;
  deliveredAt?: string;
  deliveredBy?: string;
  deliveredVehicle?: string;
  // Extended fields for 16-column Excel Production Plan paste
  aiming?: string;
  coilQty?: number;
  plannedTotalWeightKg?: number;
  manufacturer?: string;
  autoSkin?: string;
  customer?: string;
  customerWeightKg?: number;
  remark?: string;
  whStatus?: string;
  isPlanLockedBatch?: boolean;
}

export interface CoilFloorCandidateBatch {
  batch: string;
  weightKg: number;
  layout: string;
  conditionText?: string;
  isPlanLockedBatch?: boolean;
}

export interface CoilStagingOrder {
  id: string;
  orderNo: string;
  machineId: string; // e.g. CL01-CL06, SM01-SM04
  createdDate: string; // YYYY-MM-DD
  createdAt: string; // HH:mm:ss
  status: "pending" | "in_progress" | "completed";
  items: CoilStagingItem[];
  plannedCoilQty?: number;
  remark?: string;
  isTemporary?: boolean;
  matchedOrderNo?: string;
  operatorDismissed?: boolean;
  excludedBatches?: string[];
  sentToFloor?: boolean;
  sentToFloorAt?: string;
  floorCandidateBatches?: CoilFloorCandidateBatch[];
  floorSelectedBatches?: string[];
  officeConfirmed?: boolean;
  officeConfirmedAt?: string;
  officeConfirmedBy?: string;
  officeConfirmedBatches?: string[];
  pasteSequence?: number;
  updatedAt: string;
}

export interface CoilLayoutZone {
  id: string;
  bayCode: string; // e.g. "CL1-A01", "CL1-A02", "CL2-A01"
  bayGroup: "CL1" | "CL2" | "BUFFER" | string;
  zoneName: string;
  maxCapacityTons: number;
  maxCoils: number;
  description?: string;
  updatedAt: string;
}

export interface CoilQueryOptions {
  onlyPositiveStock?: boolean;
  dateFilter?: string;
  endDateFilter?: string;
  forceRefresh?: boolean;
}

export interface CoilSapMasterItem {
  materialNo?: string;
  description?: string;
  batch: string;
  certThickness: string;
  targetThickness: string;
  width: string;
  grade: string;
  manufacturer: string;
  skinpass?: string;
  storageLocation: string;
  weightKg: number;
  unrestricted: string;
  coilNo?: string;
  conditionText?: string;
  heatNo?: string;
  pieceWeightKg?: number;
  actualWeightKg?: number;
  usageType?: string;
  salesDoc?: string;
  qualityClass?: string;
}

export const COIL_SAP_CHUNK_SIZE = 350;

export const DEFAULT_COIL_LAYOUT_ZONES: CoilLayoutZone[] = [
  {
    id: "LAYOUT-CL1-A01",
    bayCode: "CL1-A01",
    bayGroup: "CL1",
    zoneName: "Bay CL1 โซน A1 (Hot Rolled SS400)",
    maxCapacityTons: 350,
    maxCoils: 25,
    description: "พื้นที่จัดเก็บเหล็กม้วนดำ HR ใกล้เครื่องสลิต SM01-SM02",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "LAYOUT-CL1-A02",
    bayCode: "CL1-A02",
    bayGroup: "CL1",
    zoneName: "Bay CL1 โซน A2 (Hot Rolled Pickled)",
    maxCapacityTons: 350,
    maxCoils: 25,
    description: "พื้นที่จัดเก็บเหล็กม้วนหลัก โซนกลางอาคาร CL1",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "LAYOUT-CL1-B01",
    bayCode: "CL1-B01",
    bayGroup: "CL1",
    zoneName: "Bay CL1 โซน B1 (Heavy Gauge Coil)",
    maxCapacityTons: 400,
    maxCoils: 30,
    description: "พื้นที่รับน้ำหนักสูงสำหรับม้วนเหล็กหนาพิเศษ",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "LAYOUT-CL2-A01",
    bayCode: "CL2-A01",
    bayGroup: "CL2",
    zoneName: "Bay CL2 โซน A1 (Cold Rolled SPCC)",
    maxCapacityTons: 350,
    maxCoils: 25,
    description: "พื้นที่จัดเก็บเหล็กม้วนขาว CR และ GI",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "LAYOUT-CL2-B01",
    bayCode: "CL2-B01",
    bayGroup: "CL2",
    zoneName: "Bay CL2 โซน B1 (Galvanized SGCC)",
    maxCapacityTons: 350,
    maxCoils: 25,
    description: "พื้นที่จัดเก็บเหล็กม้วนชุบซิงค์และรอจ่าย SM03-SM04",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "LAYOUT-STG-SM",
    bayCode: "STG-SM01",
    bayGroup: "BUFFER",
    zoneName: "จุดพักม้วนรอเข้าเครื่องสลิต (Coil Staging Buffer)",
    maxCapacityTons: 200,
    maxCoils: 15,
    description: "จุดพักเหล็กม้วนที่เตรียมเบิกหน้าเครื่องสลิต",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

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

export function formatNowTimestamp(): { timestamp: string; dateYmd: string; timeHms: string } {
  const now = new Date();
  const dateYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const timeHms = now.toTimeString().slice(0, 8);
  return {
    timestamp: `${dateYmd} ${timeHms}`,
    dateYmd,
    timeHms,
  };
}

// ============================================================================
// Write Circuit Breaker & Quota Guard for dbCoil
// ============================================================================
let coilQuotaExhaustedUntil = 0;
const COIL_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;

function isCoilWritePaused(): boolean {
  return Date.now() < coilQuotaExhaustedUntil;
}

function markCoilWriteExhausted(): void {
  coilQuotaExhaustedUntil = Date.now() + COIL_QUOTA_COOLDOWN_MS;
}

// ============================================================================
// Persistent Session + IndexedDB Cache for Steel Coil Collections
// Operational collections: 15-min TTL (survives page refresh F5)
// Static / multi-MB SAP chunks & Layouts: 4-hour TTL (avoids ~650+ Read Units/reload)
// ============================================================================
const COIL_MEMORY_CACHE_TTL_MS = 15 * 60 * 1000;
const COIL_STATIC_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const COIL_TX_DEFAULT_LOOKBACK_DAYS = 14;
const COIL_IDB_PREFIX = "coil:";

function getCoilTxDefaultCutoffYmd(daysBack = COIL_TX_DEFAULT_LOOKBACK_DAYS): string {
  const d = new Date();
  d.setDate(d.getDate() - daysBack);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function getCoilCacheTtlMs(key: string): number {
  if (key === COIL_SAP_CHUNKS_COLLECTION || key === COIL_LAYOUTS_COLLECTION) {
    return COIL_STATIC_CACHE_TTL_MS;
  }
  return COIL_MEMORY_CACHE_TTL_MS;
}

interface CoilCacheEntry<T = unknown> {
  data: T;
  fetchedAt: number;
}
const coilMemoryCache = new Map<string, CoilCacheEntry>();

function getFreshCoilCache<T>(key: string): T | null {
  const entry = coilMemoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > getCoilCacheTtlMs(key)) {
    return null;
  }
  return entry.data as T;
}

function getAnyCoilCache<T>(key: string): T | null {
  const entry = coilMemoryCache.get(key);
  return entry ? (entry.data as T) : null;
}

function setCoilCache<T>(key: string, data: T): void {
  coilMemoryCache.set(key, { data, fetchedAt: Date.now() });
  void writeIdbCache(`${COIL_IDB_PREFIX}${key}`, data);
}

export function invalidateCoilMemoryCache(
  keyOrPrefix?: string,
  options?: { preserveStatic?: boolean }
): void {
  if (!keyOrPrefix) {
    if (options?.preserveStatic) {
      for (const k of Array.from(coilMemoryCache.keys())) {
        if (k !== COIL_SAP_CHUNKS_COLLECTION && k !== COIL_LAYOUTS_COLLECTION) {
          coilMemoryCache.delete(k);
          void deleteIdbCache(`${COIL_IDB_PREFIX}${k}`);
        }
      }
      return;
    }
    coilMemoryCache.clear();
    void deleteIdbCache(COIL_IDB_PREFIX);
    return;
  }
  const rootCollection = keyOrPrefix.split("/")[0];
  for (const k of Array.from(coilMemoryCache.keys())) {
    if (k === keyOrPrefix || k === rootCollection || k.startsWith(`${rootCollection}/`)) {
      coilMemoryCache.delete(k);
    }
  }
  void deleteIdbCache(`${COIL_IDB_PREFIX}${rootCollection}`);
}

// ============================================================================
// Local Stock Override Store (Quota-Resilient Cache for Scanned Layouts)
// Preserves inbound Layouts, relocations, and issues locally when Firestore
// write quota is temporarily exhausted or in non-realtime mode.
// ============================================================================
const COIL_LOCAL_STOCK_OVERRIDES_KEY = "tmt_wms_coil_local_stock_overrides_v1";
const MAX_LOCAL_COIL_OVERRIDES = 500;

function readLocalCoilStockOverrides(): Record<string, CoilStockRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(COIL_LOCAL_STOCK_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, CoilStockRecord>;
    }
    return {};
  } catch {
    return {};
  }
}

function writeLocalCoilStockOverrides(map: Record<string, CoilStockRecord>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map);
    if (entries.length === 0) {
      window.localStorage.removeItem(COIL_LOCAL_STOCK_OVERRIDES_KEY);
      return;
    }
    const trimmed =
      entries.length > MAX_LOCAL_COIL_OVERRIDES
        ? Object.fromEntries(
            entries
              .sort((a, b) =>
                String(b[1].updatedAt || b[1].scanTimestamp || "").localeCompare(
                  String(a[1].updatedAt || a[1].scanTimestamp || "")
                )
              )
              .slice(0, MAX_LOCAL_COIL_OVERRIDES)
          )
        : map;
    window.localStorage.setItem(COIL_LOCAL_STOCK_OVERRIDES_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function upsertLocalCoilStockOverrides(records: CoilStockRecord[]): void {
  if (!records || records.length === 0) return;
  const current = readLocalCoilStockOverrides();
  for (const rec of records) {
    const key = String(rec.batch || "").trim().toUpperCase();
    if (key) {
      current[key] = rec;
    }
  }
  writeLocalCoilStockOverrides(current);
}

function removeLocalCoilStockOverrides(batches: string[]): void {
  if (!batches || batches.length === 0) return;
  const current = readLocalCoilStockOverrides();
  let changed = false;
  for (const b of batches) {
    const key = String(b || "").trim().toUpperCase();
    if (key && key in current) {
      delete current[key];
      changed = true;
    }
  }
  if (changed) {
    writeLocalCoilStockOverrides(current);
  }
}

function clearLocalCoilStockOverrides(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(COIL_LOCAL_STOCK_OVERRIDES_KEY);
  } catch {
    // ignore storage error
  }
}

function hasAssignedLayout(loc: unknown): boolean {
  const s = String(loc ?? "").trim().toUpperCase();
  return Boolean(s && s !== "-");
}

function mergeLocalCoilStockOverrides(baseRecords: CoilStockRecord[]): CoilStockRecord[] {
  const overrides = readLocalCoilStockOverrides();
  const overrideKeys = Object.keys(overrides);
  if (overrideKeys.length === 0) return baseRecords;

  const byBatch = new Map<string, CoilStockRecord>();
  for (const rec of baseRecords) {
    const key = String(rec.batch || "").trim().toUpperCase();
    if (key) byBatch.set(key, rec);
  }

  for (const [key, localRec] of Object.entries(overrides)) {
    const cloudRec = byBatch.get(key);
    if (!cloudRec) {
      byBatch.set(key, localRec);
      continue;
    }
    const localUpdated = String(localRec.updatedAt || "");
    const cloudUpdated = String(cloudRec.updatedAt || "");
    const localHasLayout = hasAssignedLayout(localRec.location);
    const cloudHasLayout = hasAssignedLayout(cloudRec.location);

    if (
      (localUpdated && (!cloudUpdated || localUpdated >= cloudUpdated)) ||
      (localHasLayout && !cloudHasLayout)
    ) {
      byBatch.set(key, {
        ...cloudRec,
        ...localRec,
        location: localHasLayout ? localRec.location : cloudRec.location,
      });
    }
  }

  return Array.from(byBatch.values());
}

function upsertCoilStockMemoryCache(records: CoilStockRecord[]): void {
  if (!records || records.length === 0) return;
  const existing = getAnyCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION);
  if (!existing) return;
  const byBatch = new Map<string, CoilStockRecord>();
  for (const rec of existing) {
    const key = String(rec.batch || "").trim().toUpperCase();
    if (key) byBatch.set(key, rec);
  }
  for (const rec of records) {
    const key = String(rec.batch || "").trim().toUpperCase();
    if (key) byBatch.set(key, rec);
  }
  setCoilCache(COIL_STOCK_COLLECTION, Array.from(byBatch.values()));
}

function prependCoilTxMemoryCache(txs: CoilTransactionRecord[]): void {
  if (!txs || txs.length === 0) return;
  const existing = getAnyCoilCache<CoilTransactionRecord[]>(COIL_TRANSACTIONS_COLLECTION);
  if (!existing) return;
  const byId = new Map<string, CoilTransactionRecord>();
  for (const tx of txs) {
    byId.set(tx.id, tx);
  }
  for (const tx of existing) {
    if (!byId.has(tx.id)) byId.set(tx.id, tx);
  }
  setCoilCache(COIL_TRANSACTIONS_COLLECTION, Array.from(byId.values()).slice(0, 300));
}

// ============================================================================
// Local Staging Override Store (Quota-Resilient Cache for Pick List Orders)
// ============================================================================
const COIL_LOCAL_STAGING_OVERRIDES_KEY = "tmt_wms_coil_local_staging_overrides_v1";
const COIL_LOCAL_STAGING_DELETED_KEY = "tmt_wms_coil_local_staging_deleted_v1";
const MAX_LOCAL_STAGING_OVERRIDES = 200;

function readLocalCoilStagingOverrides(): Record<string, CoilStagingOrder> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(COIL_LOCAL_STAGING_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, CoilStagingOrder>;
    }
    return {};
  } catch {
    return {};
  }
}

function writeLocalCoilStagingOverrides(map: Record<string, CoilStagingOrder>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map);
    if (entries.length === 0) {
      window.localStorage.removeItem(COIL_LOCAL_STAGING_OVERRIDES_KEY);
      return;
    }
    const trimmed =
      entries.length > MAX_LOCAL_STAGING_OVERRIDES
        ? Object.fromEntries(
            entries
              .sort((a, b) =>
                String(b[1].updatedAt || "").localeCompare(String(a[1].updatedAt || ""))
              )
              .slice(0, MAX_LOCAL_STAGING_OVERRIDES)
          )
        : map;
    window.localStorage.setItem(COIL_LOCAL_STAGING_OVERRIDES_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

function readLocalDeletedStagingOrderNos(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(COIL_LOCAL_STAGING_DELETED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map((s) => String(s).toUpperCase())) : new Set();
  } catch {
    return new Set();
  }
}

function writeLocalDeletedStagingOrderNos(set: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    const arr = Array.from(set).slice(-200);
    if (arr.length === 0) {
      window.localStorage.removeItem(COIL_LOCAL_STAGING_DELETED_KEY);
    } else {
      window.localStorage.setItem(COIL_LOCAL_STAGING_DELETED_KEY, JSON.stringify(arr));
    }
  } catch {
    // ignore storage errors
  }
}

function upsertLocalCoilStagingOverrides(orders: CoilStagingOrder[]): void {
  if (!orders || orders.length === 0) return;
  const current = readLocalCoilStagingOverrides();
  const deleted = readLocalDeletedStagingOrderNos();
  let deletedChanged = false;
  for (const ord of orders) {
    const key = String(ord.orderNo || "").trim().toUpperCase();
    if (!key) continue;
    current[key] = ord;
    if (deleted.delete(key)) deletedChanged = true;
  }
  writeLocalCoilStagingOverrides(current);
  if (deletedChanged) writeLocalDeletedStagingOrderNos(deleted);
}

function removeLocalCoilStagingOverrides(orderNos: string[]): void {
  if (!orderNos || orderNos.length === 0) return;
  const current = readLocalCoilStagingOverrides();
  let changed = false;
  for (const ordNo of orderNos) {
    const key = String(ordNo || "").trim().toUpperCase();
    if (key && key in current) {
      delete current[key];
      changed = true;
    }
  }
  if (changed) writeLocalCoilStagingOverrides(current);
}

function markLocalCoilStagingDeleted(orderNo: string): void {
  const key = String(orderNo || "").trim().toUpperCase();
  if (!key) return;
  removeLocalCoilStagingOverrides([key]);
  const deleted = readLocalDeletedStagingOrderNos();
  deleted.add(key);
  writeLocalDeletedStagingOrderNos(deleted);
}

function clearLocalCoilStagingOverrides(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(COIL_LOCAL_STAGING_OVERRIDES_KEY);
    window.localStorage.removeItem(COIL_LOCAL_STAGING_DELETED_KEY);
  } catch {
    // ignore storage errors
  }
}

function mergeLocalCoilStagingOverrides(baseOrders: CoilStagingOrder[]): CoilStagingOrder[] {
  const overrides = readLocalCoilStagingOverrides();
  const deleted = readLocalDeletedStagingOrderNos();
  if (Object.keys(overrides).length === 0 && deleted.size === 0) return baseOrders;

  const byOrderNo = new Map<string, CoilStagingOrder>();
  for (const ord of baseOrders) {
    const key = String(ord.orderNo || "").trim().toUpperCase();
    if (!key || deleted.has(key)) continue;
    byOrderNo.set(key, ord);
  }

  for (const [key, localOrd] of Object.entries(overrides)) {
    if (deleted.has(key)) continue;
    const cloudOrd = byOrderNo.get(key);
    if (!cloudOrd) {
      byOrderNo.set(key, localOrd);
      continue;
    }
    if (
      String(localOrd.updatedAt || "") >= String(cloudOrd.updatedAt || "")
    ) {
      byOrderNo.set(key, localOrd);
    }
  }

  return Array.from(byOrderNo.values());
}

function upsertCoilStagingMemoryCache(orders: CoilStagingOrder[]): void {
  if (!orders || orders.length === 0) return;
  const existing = getAnyCoilCache<CoilStagingOrder[]>(COIL_STAGING_COLLECTION);
  if (!existing) return;
  const byOrderNo = new Map<string, CoilStagingOrder>();
  for (const ord of existing) {
    const key = String(ord.orderNo || "").trim().toUpperCase();
    if (key) byOrderNo.set(key, ord);
  }
  for (const ord of orders) {
    const key = String(ord.orderNo || "").trim().toUpperCase();
    if (key) byOrderNo.set(key, ord);
  }
  setCoilCache(COIL_STAGING_COLLECTION, Array.from(byOrderNo.values()));
}

function removeCoilStagingMemoryCache(orderNo: string): void {
  const key = String(orderNo || "").trim().toUpperCase();
  if (!key) return;
  const existing = getAnyCoilCache<CoilStagingOrder[]>(COIL_STAGING_COLLECTION);
  if (!existing) return;
  setCoilCache(
    COIL_STAGING_COLLECTION,
    existing.filter((o) => String(o.orderNo || "").trim().toUpperCase() !== key)
  );
}

async function runCoilFirestoreWriteWithGuard(
  writeFn: () => Promise<void>,
  opType: OperationType,
  path: string,
  timeoutMs = 15000
): Promise<boolean> {
  if (isCoilWritePaused()) {
    return false;
  }
  try {
    const timeoutPromise = new Promise<"timeout">((resolve) =>
      setTimeout(() => resolve("timeout"), timeoutMs)
    );
    const result = await Promise.race([
      writeFn().then(() => "ok" as const),
      timeoutPromise,
    ]);
    if (result === "timeout") {
      console.warn(`Firestore write timed out after ${timeoutMs}ms on ${path}`);
      return false;
    }
    invalidateCoilMemoryCache(path);
    return true;
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    if (
      errMsg.includes("resource-exhausted") ||
      errMsg.includes("RESOURCE_EXHAUSTED") ||
      errMsg.includes("Quota limit exceeded")
    ) {
      markCoilWriteExhausted();
    }
    handleFirestoreError(error, opType, path);
    return false;
  }
}

// ============================================================================
// Isolated Listener Registry & Cloud Real-Time Mode Manager for Coil
// Prevents Read quota leaks when user switches away from Coil Management
// ============================================================================
const COIL_CLOUD_REALTIME_STORAGE_KEY = "tmt_wms_coil_cloud_realtime_enabled_v1";
const activeCoilFirestoreListeners = new Map<string, () => void>();
const coilRealtimeModeSubscribers = new Set<(enabled: boolean) => void>();

let coilCloudRealtimeEnabled: boolean = (() => {
  if (typeof window === "undefined") return false;
  try {
    const saved = window.localStorage.getItem(COIL_CLOUD_REALTIME_STORAGE_KEY);
    return saved === "true";
  } catch {
    return false;
  }
})();

function registerCoilFirestoreListener(channelKey: string, unsubFn: () => void): () => void {
  const existing = activeCoilFirestoreListeners.get(channelKey);
  if (existing) {
    try {
      existing();
    } catch {
      // ignore cleanup error
    }
    activeCoilFirestoreListeners.delete(channelKey);
  }
  activeCoilFirestoreListeners.set(channelKey, unsubFn);
  return () => {
    try {
      unsubFn();
    } catch {
      // ignore cleanup error
    }
    if (activeCoilFirestoreListeners.get(channelKey) === unsubFn) {
      activeCoilFirestoreListeners.delete(channelKey);
    }
  };
}

/**
 * Immediately clears all active Firestore listeners for Coil Management.
 * Must be called when unmounting CoilManagement or switching to another menu.
 */
export function unsubscribeAllCoilFirestoreListeners(): void {
  activeCoilFirestoreListeners.forEach((unsub) => {
    try {
      unsub();
    } catch {
      // ignore cleanup error
    }
  });
  activeCoilFirestoreListeners.clear();
}

/**
 * Alias for unsubscribeAllCoilFirestoreListeners() to satisfy strict unsubscribe() contract
 */
export const unsubscribe = unsubscribeAllCoilFirestoreListeners;

export function getActiveCoilListenerCount(): number {
  return activeCoilFirestoreListeners.size;
}

export function getCoilCloudRealtimeEnabled(): boolean {
  return coilCloudRealtimeEnabled;
}

export function setCoilCloudRealtimeEnabled(enabled: boolean): void {
  if (coilCloudRealtimeEnabled === enabled) return;
  coilCloudRealtimeEnabled = enabled;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COIL_CLOUD_REALTIME_STORAGE_KEY, enabled ? "true" : "false");
    } catch {
      // ignore storage error
    }
  }
  if (!enabled) {
    unsubscribeAllCoilFirestoreListeners();
  }
  coilRealtimeModeSubscribers.forEach((cb) => {
    try {
      cb(enabled);
    } catch {
      // ignore callback error
    }
  });
}

export function subscribeCoilCloudRealtimeMode(cb: (enabled: boolean) => void): () => void {
  coilRealtimeModeSubscribers.add(cb);
  return () => {
    coilRealtimeModeSubscribers.delete(cb);
  };
}

// ============================================================================
// Payload Sanitizers
// ============================================================================
function sanitizeCoilStockPayload(r: Partial<CoilStockRecord> & { batch: string; location: string }): CoilStockRecord {
  const { timestamp } = formatNowTimestamp();
  const cleanBatch = String(r.batch || "").trim().toUpperCase().slice(0, 64);
  const docId = sanitizeDocId(r.id || `COIL-${cleanBatch}`);
  const safeWeight = typeof r.weightKg === "number" && !isNaN(r.weightKg) ? Math.max(0, r.weightKg) : 0;
  const safeInitWeight =
    typeof r.initialWeightKg === "number" && !isNaN(r.initialWeightKg) && r.initialWeightKg > 0
      ? r.initialWeightKg
      : safeWeight;

  const cleanCoilNo = String(r.coilNo ?? "").trim().toUpperCase();
  const cleanCertThick = String(r.certThickness ?? "").trim();
  const cleanTargetThick = String(r.targetThickness ?? "").trim();
  const cleanWidth = String(r.width ?? "").trim();
  const cleanGrade = String(r.grade ?? "").trim().toUpperCase();
  const cleanMfg = String(r.manufacturer ?? "").trim().toUpperCase();
  const cleanSupplier = String(r.supplier ?? "").trim();

  const cleanLocation = String(r.location ?? "").trim().toUpperCase();

  const payload: CoilStockRecord = {
    id: docId,
    batch: cleanBatch,
    coilNo: (cleanCoilNo || "-").slice(0, 64),
    location: (cleanLocation || "-").slice(0, 64),
    previousLocation: String(r.previousLocation || "").trim().toUpperCase().slice(0, 64),
    status: r.status === "staged" || r.status === "issued" ? r.status : "available",
    weightKg: safeWeight,
    initialWeightKg: safeInitWeight,
    certThickness: (cleanCertThick || "-").slice(0, 32),
    targetThickness: (cleanTargetThick || cleanCertThick || "-").slice(0, 32),
    width: (cleanWidth || "-").slice(0, 32),
    grade: (cleanGrade || "-").slice(0, 64),
    manufacturer: (cleanMfg || "-").slice(0, 64),
    supplier: (cleanSupplier || cleanMfg || "-").slice(0, 64),
    machine: String(r.machine || "EXTERNAL").trim().toUpperCase().slice(0, 32),
    inboundType: r.inboundType === "internal" ? "internal" : "external",
    orderNo: String(r.orderNo || "").trim().slice(0, 64),
    stagedOrderNo: String(r.stagedOrderNo || "").trim().slice(0, 64),
    stagedMachineId: String(r.stagedMachineId || "").trim().slice(0, 32),
    stagedAt: String(r.stagedAt || "").trim().slice(0, 64),
    issuedOrderNo: String(r.issuedOrderNo || "").trim().slice(0, 64),
    issuedMachineId: String(r.issuedMachineId || "").trim().slice(0, 32),
    issuedAt: String(r.issuedAt || "").trim().slice(0, 64),
    materialNo: String(r.materialNo || "").trim().slice(0, 64),
    salesDoc: String(r.salesDoc || "").trim().slice(0, 64),
    qualityClass: String(r.qualityClass || "-").trim().slice(0, 32),
    description: String(r.description || "").trim().slice(0, 256),
    skinpass: String(r.skinpass || "").trim().slice(0, 64),
    storageLocation: String(r.storageLocation || "").trim().slice(0, 64),
    conditionText: String(r.conditionText || "").trim().slice(0, 256),
    heatNo: String(r.heatNo || "").trim().slice(0, 64),
    pieceWeightKg:
      typeof r.pieceWeightKg === "number" && !isNaN(r.pieceWeightKg)
        ? Math.max(0, r.pieceWeightKg)
        : 0,
    actualWeightKg:
      typeof r.actualWeightKg === "number" && !isNaN(r.actualWeightKg)
        ? Math.max(0, r.actualWeightKg)
        : 0,
    usageType: String(r.usageType || "").trim().slice(0, 128),
    remark: String(r.remark || "").trim().slice(0, 256),
    hasSapData: Boolean(r.hasSapData),
    scanTimestamp: String(r.scanTimestamp || timestamp).trim().slice(0, 64),
    updatedAt: new Date().toISOString(),
  };

  return stripUndefinedDeep(payload);
}

function sanitizeCoilTransactionPayload(
  tx: Partial<CoilTransactionRecord> & { batch: string; txType: CoilTransactionRecord["txType"] }
): CoilTransactionRecord {
  const { timestamp, dateYmd } = formatNowTimestamp();
  const cleanBatch = String(tx.batch || "").trim().toUpperCase().slice(0, 64);
  const docId = sanitizeDocId(tx.id || `CTX-${tx.txType.toUpperCase()}-${cleanBatch}-${Date.now()}`);

  const payload: CoilTransactionRecord = {
    id: docId,
    txType: tx.txType,
    batch: cleanBatch,
    coilNo: String(tx.coilNo || "-").trim().toUpperCase().slice(0, 64),
    weightKg: typeof tx.weightKg === "number" && !isNaN(tx.weightKg) ? tx.weightKg : 0,
    fromLocation: String(tx.fromLocation || "-").trim().slice(0, 64),
    toLocation: String(tx.toLocation || "-").trim().slice(0, 64),
    machineId: String(tx.machineId || "").trim().slice(0, 32),
    orderNo: String(tx.orderNo || "").trim().slice(0, 64),
    grade: String(tx.grade || "-").trim().slice(0, 64),
    thickness: String(tx.thickness || "-").trim().slice(0, 32),
    width: String(tx.width || "-").trim().slice(0, 32),
    manufacturer: String(tx.manufacturer || "-").trim().slice(0, 64),
    operator: String(tx.operator || getActiveRecorderDisplay("ADMIN").label).trim().slice(0, 64),
    remark: String(tx.remark || "").trim().slice(0, 256),
    timestamp: String(tx.timestamp || timestamp).trim().slice(0, 64),
    dateYmd: String(tx.dateYmd || (tx.timestamp ? tx.timestamp.slice(0, 10) : dateYmd)).trim().slice(0, 16),
    updatedAt: new Date().toISOString(),
  };

  return stripUndefinedDeep(payload);
}

function sanitizeCoilStagingPayload(order: CoilStagingOrder): CoilStagingOrder {
  const { dateYmd, timeHms } = formatNowTimestamp();
  const cleanOrderNo = String(order.orderNo || `STG-${Date.now()}`).trim().toUpperCase().slice(0, 64);
  const docId = sanitizeDocId(order.id || `CSTG-${cleanOrderNo}`);

  const cleanItems: CoilStagingItem[] = (Array.isArray(order.items) ? order.items : []).map((itm, idx) => ({
    id: String(itm.id || `CSI-${docId}-${idx}`),
    batch: String(itm.batch || "").trim().toUpperCase().slice(0, 64),
    coilNo: String(itm.coilNo || "-").trim().toUpperCase().slice(0, 64),
    grade: String(itm.grade || "-").trim().slice(0, 64),
    thickness: String(itm.thickness || "-").trim().slice(0, 32),
    width: String(itm.width || "-").trim().slice(0, 32),
    weightKg: typeof itm.weightKg === "number" && !isNaN(itm.weightKg) ? itm.weightKg : 0,
    sourceLocation: String(itm.sourceLocation || "-").trim().slice(0, 64),
    status: itm.status === "issued" ? "issued" : itm.status === "staged" ? "staged" : "pending",
    stagedAt: String(itm.stagedAt || ""),
    issuedAt: String(itm.issuedAt || ""),
    description: String(itm.description || ""),
    material: itm.material ? String(itm.material).trim().slice(0, 64) : undefined,
    bomItem: itm.bomItem ? String(itm.bomItem).trim().slice(0, 32) : undefined,
    unit: itm.unit ? String(itm.unit).trim().slice(0, 16) : undefined,
    storageLocation: itm.storageLocation ? String(itm.storageLocation).trim().slice(0, 64) : undefined,
    isTemporary: Boolean(itm.isTemporary),
    tempOrderRef: itm.tempOrderRef ? String(itm.tempOrderRef).trim().slice(0, 64) : undefined,
    deliveryStatus:
      itm.deliveryStatus === "in_transit" || itm.deliveryStatus === "delivered"
        ? itm.deliveryStatus
        : undefined,
    mhTransferId: itm.mhTransferId ? String(itm.mhTransferId).trim().slice(0, 128) : undefined,
    deliveredAt: itm.deliveredAt ? String(itm.deliveredAt).trim().slice(0, 64) : undefined,
    deliveredBy: itm.deliveredBy ? String(itm.deliveredBy).trim().slice(0, 128) : undefined,
    deliveredVehicle: itm.deliveredVehicle
      ? String(itm.deliveredVehicle).trim().slice(0, 64)
      : undefined,
    aiming: itm.aiming ? String(itm.aiming).trim().slice(0, 32) : undefined,
    coilQty:
      typeof itm.coilQty === "number" && Number.isFinite(itm.coilQty) && itm.coilQty > 0
        ? Math.round(itm.coilQty)
        : undefined,
    plannedTotalWeightKg:
      typeof itm.plannedTotalWeightKg === "number" &&
      Number.isFinite(itm.plannedTotalWeightKg) &&
      itm.plannedTotalWeightKg > 0
        ? itm.plannedTotalWeightKg
        : undefined,
    manufacturer: itm.manufacturer ? String(itm.manufacturer).trim().slice(0, 64) : undefined,
    autoSkin: itm.autoSkin ? String(itm.autoSkin).trim().slice(0, 64) : undefined,
    customer: itm.customer ? String(itm.customer).trim().slice(0, 128) : undefined,
    customerWeightKg:
      typeof itm.customerWeightKg === "number" &&
      Number.isFinite(itm.customerWeightKg) &&
      itm.customerWeightKg > 0
        ? itm.customerWeightKg
        : undefined,
    remark: itm.remark ? String(itm.remark).trim().slice(0, 256) : undefined,
    whStatus: itm.whStatus ? String(itm.whStatus).trim().toUpperCase().slice(0, 32) : undefined,
    isPlanLockedBatch: itm.isPlanLockedBatch ? true : undefined,
  }));

  const allIssued = cleanItems.length > 0 && cleanItems.every((i) => i.status === "issued");
  const someActive = cleanItems.some((i) => i.status === "staged" || i.status === "issued");

  const resolvedStatus: CoilStagingOrder["status"] =
    order.status === "completed" || allIssued
      ? "completed"
      : order.status === "in_progress" || someActive
      ? "in_progress"
      : "pending";

  const cleanExcludedBatches = Array.isArray(order.excludedBatches)
    ? Array.from(
        new Set(
          order.excludedBatches
            .map((b) => String(b || "").trim().toUpperCase().slice(0, 64))
            .filter(Boolean)
        )
      )
    : [];

  const cleanFloorCandidates: CoilFloorCandidateBatch[] = [];
  if (Array.isArray(order.floorCandidateBatches)) {
    const seenFloorBatches = new Set<string>();
    order.floorCandidateBatches.forEach((cand) => {
      const b = String(cand?.batch || "").trim().toUpperCase().slice(0, 64);
      if (!b || seenFloorBatches.has(b)) return;
      seenFloorBatches.add(b);
      cleanFloorCandidates.push({
        batch: b,
        weightKg:
          typeof cand.weightKg === "number" && Number.isFinite(cand.weightKg) && cand.weightKg >= 0
            ? cand.weightKg
            : 0,
        layout: String(cand.layout || "-").trim().slice(0, 64) || "-",
        conditionText: cand.conditionText
          ? String(cand.conditionText).trim().slice(0, 256)
          : undefined,
        isPlanLockedBatch: cand.isPlanLockedBatch ? true : undefined,
      });
    });
  }

  const cleanFloorSelectedBatches = Array.isArray(order.floorSelectedBatches)
    ? Array.from(
        new Set(
          order.floorSelectedBatches
            .map((b) => String(b || "").trim().toUpperCase().slice(0, 64))
            .filter(Boolean)
        )
      )
    : [];

  const cleanOfficeConfirmedBatches = Array.isArray(order.officeConfirmedBatches)
    ? Array.from(
        new Set(
          order.officeConfirmedBatches
            .map((b) => String(b || "").trim().toUpperCase().slice(0, 64))
            .filter(Boolean)
        )
      )
    : [];

  const resolvedPlannedCoilQty =
    typeof order.plannedCoilQty === "number" &&
    Number.isFinite(order.plannedCoilQty) &&
    order.plannedCoilQty > 0
      ? Math.round(order.plannedCoilQty)
      : undefined;

  return stripUndefinedDeep({
    id: docId,
    orderNo: cleanOrderNo,
    machineId: String(order.machineId || "CL01").trim().toUpperCase().slice(0, 32),
    createdDate: String(order.createdDate || dateYmd).slice(0, 32),
    createdAt: String(order.createdAt || timeHms).slice(0, 64),
    status: resolvedStatus,
    items: cleanItems,
    plannedCoilQty: resolvedPlannedCoilQty,
    remark: String(order.remark || "").slice(0, 256),
    isTemporary: Boolean(order.isTemporary || cleanOrderNo.startsWith("TEMP-")),
    matchedOrderNo: order.matchedOrderNo ? String(order.matchedOrderNo).trim().slice(0, 64) : undefined,
    operatorDismissed: Boolean(order.operatorDismissed),
    excludedBatches: cleanExcludedBatches.length > 0 ? cleanExcludedBatches : undefined,
    sentToFloor: order.sentToFloor ? true : undefined,
    sentToFloorAt: order.sentToFloorAt ? String(order.sentToFloorAt).trim().slice(0, 64) : undefined,
    floorCandidateBatches: cleanFloorCandidates.length > 0 ? cleanFloorCandidates : undefined,
    floorSelectedBatches:
      cleanFloorSelectedBatches.length > 0 ? cleanFloorSelectedBatches : undefined,
    officeConfirmed:
      order.officeConfirmed && cleanOfficeConfirmedBatches.length > 0 ? true : undefined,
    officeConfirmedAt:
      order.officeConfirmed && cleanOfficeConfirmedBatches.length > 0 && order.officeConfirmedAt
        ? String(order.officeConfirmedAt).trim().slice(0, 64)
        : undefined,
    officeConfirmedBy:
      order.officeConfirmed && cleanOfficeConfirmedBatches.length > 0 && order.officeConfirmedBy
        ? String(order.officeConfirmedBy).trim().slice(0, 64)
        : undefined,
    officeConfirmedBatches:
      order.officeConfirmed && cleanOfficeConfirmedBatches.length > 0
        ? cleanOfficeConfirmedBatches
        : undefined,
    pasteSequence:
      typeof order.pasteSequence === "number" && Number.isFinite(order.pasteSequence)
        ? order.pasteSequence
        : undefined,
    updatedAt: new Date().toISOString(),
  });
}

// ============================================================================
// Subscriptions (Active ONLY when Coil Management UI is mounted)
// ============================================================================

export function subscribeToCoilStock(
  onData: (records: CoilStockRecord[]) => void,
  onError?: (err: unknown) => void,
  options?: CoilQueryOptions
): () => void {
  let isDisposed = false;

  const sortAndEmit = (raw: CoilStockRecord[]) => {
    if (isDisposed) return;
    const mergedRaw = mergeLocalCoilStockOverrides(raw);
    const filtered = options?.onlyPositiveStock
      ? mergedRaw.filter((r) => (Number(r.weightKg) || 0) > 0 && r.status !== "issued")
      : mergedRaw;
    const sorted = [...filtered].sort((a, b) =>
      String(b.scanTimestamp || "").localeCompare(String(a.scanTimestamp || ""))
    );
    onData(sorted);
  };

  const isFullStockQuery = !options?.onlyPositiveStock;

  if (!coilCloudRealtimeEnabled) {
    const cached = !options?.forceRefresh
      ? getFreshCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION)
      : null;
    if (cached) {
      sortAndEmit(cached);
      return () => {
        isDisposed = true;
      };
    }

    void (async () => {
      if (!options?.forceRefresh && isFullStockQuery) {
        const idbEntry = await readIdbCacheEntry<CoilStockRecord[]>(
          `${COIL_IDB_PREFIX}${COIL_STOCK_COLLECTION}`
        );
        if (isDisposed) return;
        if (idbEntry && Array.isArray(idbEntry.data)) {
          coilMemoryCache.set(COIL_STOCK_COLLECTION, {
            data: idbEntry.data,
            fetchedAt: idbEntry.fetchedAt,
          });
          sortAndEmit(idbEntry.data);
          if (Date.now() - idbEntry.fetchedAt <= COIL_MEMORY_CACHE_TTL_MS) {
            return;
          }
        }
      }

      try {
        const list = await fetchStockChunksFromFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          forceServer: Boolean(options?.forceRefresh),
        });
        if (isDisposed) return;
        setCoilCache(COIL_STOCK_COLLECTION, list);
        sortAndEmit(list);
      } catch (error) {
        if (isDisposed) return;
        const fallback = getAnyCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION) || [];
        const mergedFallback = mergeLocalCoilStockOverrides(fallback);
        if (mergedFallback.length > 0) {
          sortAndEmit(mergedFallback);
        }
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_STOCK_CHUNKS_COLLECTION);
      }
    })();

    return () => {
      isDisposed = true;
    };
  }

  const warmStock = getAnyCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION);
  if (warmStock) {
    sortAndEmit(warmStock);
  }

  const unsub = registerCoilFirestoreListener(
    COIL_STOCK_CHUNKS_COLLECTION,
    subscribeStockChunksFromFirestore<CoilStockRecord>({
      db: dbCoil,
      collectionName: COIL_STOCK_CHUNKS_COLLECTION,
      onData: (list) => {
        if (isDisposed) return;
        setCoilCache(COIL_STOCK_COLLECTION, list);
        sortAndEmit(list);
      },
      onError: (error) => {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_STOCK_CHUNKS_COLLECTION);
      },
    })
  );

  return () => {
    isDisposed = true;
    unsub();
  };
}

export function subscribeToCoilTransactions(
  onData: (records: CoilTransactionRecord[]) => void,
  onError?: (err: unknown) => void,
  options?: CoilQueryOptions
): () => void {
  let isDisposed = false;

  const explicitDateFilter =
    options?.dateFilter && options.dateFilter.trim() ? options.dateFilter.trim() : "";
  const explicitEndDate = explicitDateFilter
    ? (options?.endDateFilter || explicitDateFilter).trim()
    : undefined;
  const defaultCutoffYmd = getCoilTxDefaultCutoffYmd(COIL_TX_DEFAULT_LOOKBACK_DAYS);
  const startDate = explicitDateFilter || defaultCutoffYmd;

  const sortAndEmit = (raw: CoilTransactionRecord[]) => {
    if (isDisposed) return;
    const filtered = explicitDateFilter
      ? raw.filter((r) => {
          const d = (r.dateYmd || "").trim();
          return d >= explicitDateFilter && d <= (explicitEndDate || explicitDateFilter);
        })
      : raw;
    const sorted = [...filtered].sort((a, b) =>
      String(b.timestamp || "").localeCompare(String(a.timestamp || ""))
    );
    onData(sorted);
  };

  const isDefaultTxQuery = !explicitDateFilter;

  if (!coilCloudRealtimeEnabled) {
    const cached = !options?.forceRefresh
      ? getFreshCoilCache<CoilTransactionRecord[]>(COIL_TRANSACTIONS_COLLECTION)
      : null;
    if (cached) {
      sortAndEmit(cached);
      return () => {
        isDisposed = true;
      };
    }

    void (async () => {
      if (!options?.forceRefresh && isDefaultTxQuery) {
        const idbEntry = await readIdbCacheEntry<CoilTransactionRecord[]>(
          `${COIL_IDB_PREFIX}${COIL_TRANSACTIONS_COLLECTION}`
        );
        if (isDisposed) return;
        if (idbEntry && Array.isArray(idbEntry.data)) {
          coilMemoryCache.set(COIL_TRANSACTIONS_COLLECTION, {
            data: idbEntry.data,
            fetchedAt: idbEntry.fetchedAt,
          });
          sortAndEmit(idbEntry.data);
          if (Date.now() - idbEntry.fetchedAt <= COIL_MEMORY_CACHE_TTL_MS) {
            return;
          }
        }
      }

      try {
        const list = await fetchDailyBucketsFromFirestore<CoilTransactionRecord>({
          db: dbCoil,
          collectionName: COIL_TX_BUCKETS_COLLECTION,
          startDate,
          endDate: explicitEndDate,
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          forceServer: Boolean(options?.forceRefresh),
        });
        if (isDisposed) return;
        if (isDefaultTxQuery) {
          setCoilCache(COIL_TRANSACTIONS_COLLECTION, list);
        }
        sortAndEmit(list);
      } catch (error) {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_TX_BUCKETS_COLLECTION);
      }
    })();

    return () => {
      isDisposed = true;
    };
  }

  const warmTx = getAnyCoilCache<CoilTransactionRecord[]>(COIL_TRANSACTIONS_COLLECTION);
  if (warmTx) {
    sortAndEmit(warmTx);
  }

  const unsub = registerCoilFirestoreListener(
    COIL_TX_BUCKETS_COLLECTION,
    subscribeDailyBucketsFromFirestore<CoilTransactionRecord>({
      db: dbCoil,
      collectionName: COIL_TX_BUCKETS_COLLECTION,
      startDate,
      endDate: explicitEndDate,
      getDateYmd: (r) => r.dateYmd || r.timestamp,
      onData: (list) => {
        if (isDisposed) return;
        if (isDefaultTxQuery) {
          setCoilCache(COIL_TRANSACTIONS_COLLECTION, list);
        }
        sortAndEmit(list);
      },
      onError: (error) => {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_TX_BUCKETS_COLLECTION);
      },
    })
  );

  return () => {
    isDisposed = true;
    unsub();
  };
}

export function subscribeToCoilStaging(
  onData: (orders: CoilStagingOrder[]) => void,
  onError?: (err: unknown) => void,
  options?: { forceRefresh?: boolean }
): () => void {
  let isDisposed = false;
  const colRef = collection(dbCoil, COIL_STAGING_COLLECTION);

  const sortAndEmit = (raw: CoilStagingOrder[]) => {
    if (isDisposed) return;
    const mergedRaw = mergeLocalCoilStagingOverrides(raw);
    const sorted = sortCoilStagingOrdersByPasteOrder(mergedRaw);
    onData(sorted);
  };

  if (!coilCloudRealtimeEnabled) {
    const cached = !options?.forceRefresh
      ? getFreshCoilCache<CoilStagingOrder[]>(COIL_STAGING_COLLECTION)
      : null;
    if (cached) {
      sortAndEmit(cached);
      return () => {
        isDisposed = true;
      };
    }

    void (async () => {
      if (!options?.forceRefresh) {
        const idbEntry = await readIdbCacheEntry<CoilStagingOrder[]>(
          `${COIL_IDB_PREFIX}${COIL_STAGING_COLLECTION}`
        );
        if (isDisposed) return;
        if (idbEntry && Array.isArray(idbEntry.data)) {
          coilMemoryCache.set(COIL_STAGING_COLLECTION, {
            data: idbEntry.data,
            fetchedAt: idbEntry.fetchedAt,
          });
          sortAndEmit(idbEntry.data);
          if (Date.now() - idbEntry.fetchedAt <= COIL_MEMORY_CACHE_TTL_MS) {
            return;
          }
        }
      }

      try {
        const snapshot = await getDocs(colRef);
        if (isDisposed) return;
        const list: CoilStagingOrder[] = [];
        snapshot.forEach((d) => list.push(d.data() as CoilStagingOrder));
        setCoilCache(COIL_STAGING_COLLECTION, list);
        sortAndEmit(list);
      } catch (error) {
        if (isDisposed) return;
        const fallback = getAnyCoilCache<CoilStagingOrder[]>(COIL_STAGING_COLLECTION) || [];
        const mergedFallback = mergeLocalCoilStagingOverrides(fallback);
        if (mergedFallback.length > 0) {
          sortAndEmit(mergedFallback);
        }
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_STAGING_COLLECTION);
      }
    })();

    return () => {
      isDisposed = true;
    };
  }

  const warmStaging = getAnyCoilCache<CoilStagingOrder[]>(COIL_STAGING_COLLECTION);
  if (warmStaging) {
    sortAndEmit(warmStaging);
  }

  const unsub = registerCoilFirestoreListener(
    COIL_STAGING_COLLECTION,
    onSnapshot(
      colRef,
      (snapshot) => {
        if (isDisposed) return;
        const list: CoilStagingOrder[] = [];
        snapshot.forEach((d) => list.push(d.data() as CoilStagingOrder));
        setCoilCache(COIL_STAGING_COLLECTION, list);
        sortAndEmit(list);
      },
      (error) => {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_STAGING_COLLECTION);
      }
    )
  );

  return () => {
    isDisposed = true;
    unsub();
  };
}

export function subscribeToCoilLayouts(
  onData: (zones: CoilLayoutZone[]) => void,
  onError?: (err: unknown) => void,
  options?: { forceRefresh?: boolean }
): () => void {
  let isDisposed = false;
  const colRef = collection(dbCoil, COIL_LAYOUTS_COLLECTION);

  const emitOrSeed = (raw: CoilLayoutZone[]) => {
    if (isDisposed) return;
    if (raw.length === 0) {
      onData(DEFAULT_COIL_LAYOUT_ZONES);
      seedDefaultCoilLayoutsIfEmpty().catch(() => {});
      return;
    }
    const sorted = [...raw].sort((a, b) => a.bayCode.localeCompare(b.bayCode));
    onData(sorted);
  };

  if (!coilCloudRealtimeEnabled) {
    const cached = !options?.forceRefresh
      ? getFreshCoilCache<CoilLayoutZone[]>(COIL_LAYOUTS_COLLECTION)
      : null;
    if (cached) {
      emitOrSeed(cached);
      return () => {
        isDisposed = true;
      };
    }

    void (async () => {
      if (!options?.forceRefresh) {
        const idbFresh = await readFreshIdbCache<CoilLayoutZone[]>(
          `${COIL_IDB_PREFIX}${COIL_LAYOUTS_COLLECTION}`,
          COIL_STATIC_CACHE_TTL_MS
        );
        if (isDisposed) return;
        if (idbFresh && idbFresh.length > 0) {
          coilMemoryCache.set(COIL_LAYOUTS_COLLECTION, {
            data: idbFresh,
            fetchedAt: Date.now(),
          });
          emitOrSeed(idbFresh);
          return;
        }
      }

      try {
        const snapshot = await getDocs(colRef);
        if (isDisposed) return;
        const list: CoilLayoutZone[] = [];
        snapshot.forEach((d) => {
          const data = d.data() as CoilLayoutZone & { bayCode?: string };
          if (d.id === COIL_MACHINES_DOC_ID || data.bayCode === COIL_MACHINES_BAY_CODE) {
            return;
          }
          list.push(data);
        });
        setCoilCache(COIL_LAYOUTS_COLLECTION, list);
        emitOrSeed(list);
      } catch (error) {
        if (isDisposed) return;
        onError?.(error);
        onData(DEFAULT_COIL_LAYOUT_ZONES);
        handleFirestoreError(error, OperationType.GET, COIL_LAYOUTS_COLLECTION);
      }
    })();

    return () => {
      isDisposed = true;
    };
  }

  const warmLayouts = getAnyCoilCache<CoilLayoutZone[]>(COIL_LAYOUTS_COLLECTION);
  if (warmLayouts) {
    emitOrSeed(
      warmLayouts.filter(
        (z) => z.id !== COIL_MACHINES_DOC_ID && z.bayCode !== COIL_MACHINES_BAY_CODE
      )
    );
  }

  const unsub = registerCoilFirestoreListener(
    COIL_LAYOUTS_COLLECTION,
    onSnapshot(
      colRef,
      (snapshot) => {
        if (isDisposed) return;
        const list: CoilLayoutZone[] = [];
        snapshot.forEach((d) => {
          const data = d.data() as CoilLayoutZone & { bayCode?: string };
          if (d.id === COIL_MACHINES_DOC_ID || data.bayCode === COIL_MACHINES_BAY_CODE) {
            return;
          }
          list.push(data);
        });
        setCoilCache(COIL_LAYOUTS_COLLECTION, list);
        emitOrSeed(list);
      },
      (error) => {
        if (isDisposed) return;
        onError?.(error);
        onData(DEFAULT_COIL_LAYOUT_ZONES);
        handleFirestoreError(error, OperationType.GET, COIL_LAYOUTS_COLLECTION);
      }
    )
  );

  return () => {
    isDisposed = true;
    unsub();
  };
}

// ============================================================================
// Dynamic Coil Machine List Sync (stored in coil_layouts/coil_machines_config)
// ============================================================================
const coilMachinesLocalSubscribers = new Set<(machines: string[]) => void>();

function readLocalCoilMachines(): string[] | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(COIL_MACHINES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return sanitizeCoilMachineList(parsed);
  } catch {
    return null;
  }
}

function writeLocalCoilMachines(machines: string[], notifySubscribers = true): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(COIL_MACHINES_CACHE_KEY, JSON.stringify(machines));
    }
  } catch {
    // Ignore storage quota errors
  }
  setCoilCache(COIL_MACHINES_MEMORY_KEY, machines);
  if (notifySubscribers) {
    coilMachinesLocalSubscribers.forEach((cb) => {
      try {
        cb(machines);
      } catch {
        // Ignore subscriber errors
      }
    });
  }
}

export function subscribeToCoilMachines(
  onData: (machines: string[]) => void,
  onError?: (error: unknown) => void,
  options?: { forceRefresh?: boolean }
): () => void {
  let isDisposed = false;
  const docRef = doc(dbCoil, COIL_LAYOUTS_COLLECTION, COIL_MACHINES_DOC_ID);

  const subscriber = (machines: string[]) => {
    if (!isDisposed) {
      onData(machines);
    }
  };
  coilMachinesLocalSubscribers.add(subscriber);

  const warmMem = getAnyCoilCache<string[]>(COIL_MACHINES_MEMORY_KEY);
  const warmLocal = readLocalCoilMachines();
  const initialList = warmMem && warmMem.length > 0
    ? sanitizeCoilMachineList(warmMem)
    : warmLocal && warmLocal.length > 0
    ? warmLocal
    : [...DEFAULT_COIL_MACHINES];
  onData(initialList);

  const applyDocData = (raw: unknown) => {
    if (isDisposed) return;
    const payload = raw as { machines?: unknown } | undefined;
    if (payload && Array.isArray(payload.machines) && payload.machines.length > 0) {
      const cleaned = sanitizeCoilMachineList(payload.machines);
      writeLocalCoilMachines(cleaned, false);
      onData(cleaned);
    }
  };

  if (!coilCloudRealtimeEnabled) {
    const freshMem = !options?.forceRefresh
      ? getFreshCoilCache<string[]>(COIL_MACHINES_MEMORY_KEY)
      : null;
    if (freshMem && freshMem.length > 0) {
      return () => {
        isDisposed = true;
        coilMachinesLocalSubscribers.delete(subscriber);
      };
    }

    void (async () => {
      if (!options?.forceRefresh) {
        const idbFresh = await readFreshIdbCache<string[]>(
          `${COIL_IDB_PREFIX}${COIL_MACHINES_MEMORY_KEY}`,
          COIL_STATIC_CACHE_TTL_MS
        );
        if (isDisposed) return;
        if (idbFresh && idbFresh.length > 0) {
          const cleaned = sanitizeCoilMachineList(idbFresh);
          coilMemoryCache.set(COIL_MACHINES_MEMORY_KEY, {
            data: cleaned,
            fetchedAt: Date.now(),
          });
          onData(cleaned);
          return;
        }
      }

      try {
        const snap = await getDoc(docRef);
        if (isDisposed) return;
        if (snap.exists()) {
          applyDocData(snap.data());
        } else {
          setCoilCache(COIL_MACHINES_MEMORY_KEY, initialList);
        }
      } catch (error) {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_MACHINES_MEMORY_KEY);
      }
    })();

    return () => {
      isDisposed = true;
      coilMachinesLocalSubscribers.delete(subscriber);
    };
  }

  const unsub = registerCoilFirestoreListener(
    COIL_MACHINES_MEMORY_KEY,
    onSnapshot(
      docRef,
      (snap) => {
        if (isDisposed) return;
        if (snap.exists()) {
          applyDocData(snap.data());
        }
      },
      (error) => {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_MACHINES_MEMORY_KEY);
      }
    )
  );

  return () => {
    isDisposed = true;
    coilMachinesLocalSubscribers.delete(subscriber);
    unsub();
  };
}

export async function saveCoilMachinesToCloud(machines: string[]): Promise<string[]> {
  const finalList = sanitizeCoilMachineList(machines);
  writeLocalCoilMachines(finalList, true);

  const docRef = doc(dbCoil, COIL_LAYOUTS_COLLECTION, COIL_MACHINES_DOC_ID);
  await runCoilFirestoreWriteWithGuard(
    () =>
      setDoc(
        docRef,
        {
          id: COIL_MACHINES_DOC_ID,
          bayCode: COIL_MACHINES_BAY_CODE,
          machines: finalList,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ),
    OperationType.WRITE,
    COIL_MACHINES_MEMORY_KEY
  );

  // Re-warm cache after runCoilFirestoreWriteWithGuard invalidation
  setCoilCache(COIL_MACHINES_MEMORY_KEY, finalList);
  return finalList;
}

// ============================================================================
// Mutations for Tab 1: +รับเข้า (Inbound Coil)
// ============================================================================

export async function saveCoilInboundToCloud(
  record: Partial<CoilStockRecord> & { batch: string; location: string }
): Promise<CoilStockRecord> {
  const stockPayload = sanitizeCoilStockPayload({
    ...record,
    status: "available",
  });

  const txPayload = sanitizeCoilTransactionPayload({
    txType: "inbound",
    batch: stockPayload.batch,
    coilNo: stockPayload.coilNo,
    weightKg: stockPayload.weightKg,
    fromLocation: stockPayload.inboundType === "internal" ? stockPayload.machine || "SM01" : stockPayload.manufacturer || "SUPPLIER",
    toLocation: stockPayload.location,
    machineId: stockPayload.machine,
    orderNo: stockPayload.orderNo,
    grade: stockPayload.grade,
    thickness: stockPayload.certThickness,
    width: stockPayload.width,
    manufacturer: stockPayload.manufacturer,
    remark: stockPayload.remark || "รับเข้าเหล็กม้วนเข้าคลัง",
    timestamp: stockPayload.scanTimestamp,
  });

  // Persist locally & warm memory cache immediately so Layout shows even when offline or quota-paused
  upsertLocalCoilStockOverrides([stockPayload]);
  upsertCoilStockMemoryCache([stockPayload]);
  prependCoilTxMemoryCache([txPayload]);

  const committed = await runCoilFirestoreWriteWithGuard(
    async () => {
      await Promise.all([
        upsertDirtyStockChunksInFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          prefix: COIL_STOCK_CHUNK_PREFIX,
          upserts: [stockPayload],
        }),
        upsertDailyBucketRecordsInFirestore<CoilTransactionRecord>({
          db: dbCoil,
          collectionName: COIL_TX_BUCKETS_COLLECTION,
          prefix: COIL_TX_BUCKET_PREFIX,
          records: [txPayload],
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: COIL_TX_SHARDS_PER_DAY,
        }),
      ]);
    },
    OperationType.WRITE,
    `${COIL_STOCK_CHUNKS_COLLECTION}/${stockPayload.id}`
  );

  if (committed) {
    removeLocalCoilStockOverrides([stockPayload.batch]);
  }

  return stockPayload;
}

export async function batchSaveCoilInboundToCloud(
  records: Array<Partial<CoilStockRecord> & { batch: string; location: string }>
): Promise<CoilStockRecord[]> {
  if (records.length === 0) return [];
  const stockPayloads = records.map((r) =>
    sanitizeCoilStockPayload({
      ...r,
      status: "available",
    })
  );
  const txPayloads = stockPayloads.map((s) =>
    sanitizeCoilTransactionPayload({
      txType: "inbound",
      batch: s.batch,
      coilNo: s.coilNo,
      weightKg: s.weightKg,
      fromLocation: s.manufacturer || "SUPPLIER",
      toLocation: s.location,
      machineId: s.machine,
      orderNo: s.orderNo,
      grade: s.grade,
      thickness: s.certThickness,
      width: s.width,
      manufacturer: s.manufacturer,
      remark: "นำเข้าข้อมูลเหล็กม้วนแบบกลุ่ม (Batch Import)",
      timestamp: s.scanTimestamp,
    })
  );

  upsertLocalCoilStockOverrides(stockPayloads);
  upsertCoilStockMemoryCache(stockPayloads);
  prependCoilTxMemoryCache(txPayloads);

  const committed = await runCoilFirestoreWriteWithGuard(
    async () => {
      await Promise.all([
        upsertDirtyStockChunksInFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          prefix: COIL_STOCK_CHUNK_PREFIX,
          upserts: stockPayloads,
        }),
        upsertDailyBucketRecordsInFirestore<CoilTransactionRecord>({
          db: dbCoil,
          collectionName: COIL_TX_BUCKETS_COLLECTION,
          prefix: COIL_TX_BUCKET_PREFIX,
          records: txPayloads,
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: COIL_TX_SHARDS_PER_DAY,
        }),
      ]);
    },
    OperationType.WRITE,
    COIL_STOCK_CHUNKS_COLLECTION
  );

  if (committed) {
    removeLocalCoilStockOverrides(stockPayloads.map((s) => s.batch));
  }

  return stockPayloads;
}

// ============================================================================
// Mutations for Tab 3: -เตรียมเบิก (Staging / PickList Preparation)
// ============================================================================

function resolveSafeCoilStockLocationForSync(batch: string, sourceLocation?: string): {
  location: string;
  existsInLocalStock: boolean;
} {
  const cleanBatch = String(batch || "").trim().toUpperCase();
  const cleanSource = String(sourceLocation || "").trim();
  if (
    cleanSource &&
    cleanSource !== "-" &&
    !cleanSource.includes("รอสแกน") &&
    !cleanSource.includes("รอระบุ")
  ) {
    return { location: cleanSource.toUpperCase().slice(0, 64), existsInLocalStock: true };
  }

  const localOverrides = readLocalCoilStockOverrides();
  const overrideRec = cleanBatch ? localOverrides[cleanBatch] : undefined;
  if (overrideRec) {
    const loc = String(overrideRec.location || "").trim();
    return {
      location: loc ? loc.toUpperCase().slice(0, 64) : "-",
      existsInLocalStock: true,
    };
  }

  const cachedStock = getAnyCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION) || [];
  const cachedRec = cleanBatch
    ? cachedStock.find((r) => String(r.batch || "").trim().toUpperCase() === cleanBatch)
    : undefined;
  if (cachedRec) {
    const loc = String(cachedRec.location || "").trim();
    return {
      location: loc ? loc.toUpperCase().slice(0, 64) : "-",
      existsInLocalStock: true,
    };
  }

  return { location: "-", existsInLocalStock: false };
}

export async function saveCoilStagingOrderToCloud(
  order: CoilStagingOrder,
  syncStockStatus = true
): Promise<CoilStagingOrder> {
  const cleanOrder = sanitizeCoilStagingPayload(order);
  const { timestamp } = formatNowTimestamp();

  upsertLocalCoilStagingOverrides([cleanOrder]);
  upsertCoilStagingMemoryCache([cleanOrder]);

  const committed = await runCoilFirestoreWriteWithGuard(
    async () => {
      await setDoc(doc(dbCoil, COIL_STAGING_COLLECTION, cleanOrder.id), cleanOrder, { merge: true });

      if (syncStockStatus) {
        const cachedStock = getAnyCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION) || [];
        const cachedByBatch = new Map<string, CoilStockRecord>();
        cachedStock.forEach((r) => {
          if (r.batch) cachedByBatch.set(String(r.batch).trim().toUpperCase(), r);
        });

        const stockUpserts: CoilStockRecord[] = [];
        const txPayloads: CoilTransactionRecord[] = [];

        for (const item of cleanOrder.items) {
          if (item.status === "staged" && item.batch && item.batch !== "-") {
            const batchKey = String(item.batch).trim().toUpperCase();
            const existingStock = cachedByBatch.get(batchKey);
            const { location: safeLocation } = resolveSafeCoilStockLocationForSync(
              item.batch,
              item.sourceLocation
            );
            const stockPayload = sanitizeCoilStockPayload({
              ...(existingStock || {}),
              id: existingStock?.id || sanitizeDocId(`COIL-${batchKey}`),
              batch: batchKey,
              coilNo: existingStock?.coilNo || item.coilNo || "-",
              location: safeLocation,
              weightKg: existingStock?.weightKg ?? item.weightKg ?? 0,
              grade: existingStock?.grade || item.grade || "-",
              certThickness: existingStock?.certThickness || item.thickness || "-",
              width: existingStock?.width || item.width || "-",
              status: "staged",
              stagedOrderNo: cleanOrder.orderNo,
              stagedMachineId: cleanOrder.machineId,
              stagedAt: item.stagedAt || timestamp,
            });
            stockUpserts.push(stockPayload);

            txPayloads.push(
              sanitizeCoilTransactionPayload({
                id: `CTX-STG-${cleanOrder.orderNo}-${batchKey}`,
                txType: "staging",
                batch: batchKey,
                coilNo: item.coilNo,
                weightKg: item.weightKg,
                fromLocation: safeLocation,
                toLocation: `STAGING (${cleanOrder.machineId})`,
                machineId: cleanOrder.machineId,
                orderNo: cleanOrder.orderNo,
                grade: item.grade,
                thickness: item.thickness,
                width: item.width,
                remark: `เตรียมเบิกเหล็กม้วนเข้าเครื่อง ${cleanOrder.machineId}`,
                timestamp,
              })
            );
          }
        }

        if (stockUpserts.length > 0) {
          upsertCoilStockMemoryCache(stockUpserts);
          await upsertDirtyStockChunksInFirestore<CoilStockRecord>({
            db: dbCoil,
            collectionName: COIL_STOCK_CHUNKS_COLLECTION,
            prefix: COIL_STOCK_CHUNK_PREFIX,
            upserts: stockUpserts,
          });
        }
        if (txPayloads.length > 0) {
          prependCoilTxMemoryCache(txPayloads);
          await upsertDailyBucketRecordsInFirestore<CoilTransactionRecord>({
            db: dbCoil,
            collectionName: COIL_TX_BUCKETS_COLLECTION,
            prefix: COIL_TX_BUCKET_PREFIX,
            records: txPayloads,
            getDateYmd: (r) => r.dateYmd || r.timestamp,
            shardsPerDay: COIL_TX_SHARDS_PER_DAY,
          });
        }
      }
    },
    OperationType.WRITE,
    `${COIL_STAGING_COLLECTION}/${cleanOrder.id}`
  );

  if (committed) {
    removeLocalCoilStagingOverrides([cleanOrder.orderNo]);
  }

  return cleanOrder;
}

/**
 * Mark staged RM Coil batches as delivered when Material Handling driver confirms delivery
 */
export async function markCoilStagingBatchesDelivered(params: {
  orderDocId?: string;
  orderNo: string;
  batches?: string[];
  mhTransferId: string;
  deliveredBy: string;
  deliveredVehicle: string;
  deliveredAt: string;
}): Promise<boolean> {
  const cleanOrderNo = String(params.orderNo || "").trim().toUpperCase();
  const docId = sanitizeDocId(params.orderDocId || `CSTG-${cleanOrderNo}`);
  const batchSet = new Set(
    (params.batches || []).map((b) => String(b || "").trim().toUpperCase()).filter(Boolean)
  );

  try {
    let targetOrder: CoilStagingOrder | null = null;
    const directSnap = await getDoc(doc(dbCoil, COIL_STAGING_COLLECTION, docId));
    if (directSnap.exists()) {
      targetOrder = directSnap.data() as CoilStagingOrder;
    } else if (cleanOrderNo) {
      const qSnap = await getDocs(
        query(collection(dbCoil, COIL_STAGING_COLLECTION), where("orderNo", "==", cleanOrderNo))
      );
      if (!qSnap.empty) {
        targetOrder = qSnap.docs[0].data() as CoilStagingOrder;
      } else {
        const allSnap = await getDocs(collection(dbCoil, COIL_STAGING_COLLECTION));
        allSnap.forEach((d) => {
          const data = d.data() as CoilStagingOrder;
          if (!targetOrder && String(data?.orderNo || "").trim().toUpperCase() === cleanOrderNo) {
            targetOrder = data;
          }
        });
      }
    }

    if (!targetOrder || !Array.isArray(targetOrder.items)) {
      return false;
    }

    let changed = false;
    const updatedItems: CoilStagingItem[] = targetOrder.items.map((item) => {
      const bKey = String(item.batch || "").trim().toUpperCase();
      const shouldMark =
        batchSet.size > 0
          ? batchSet.has(bKey)
          : item.status === "staged" && item.deliveryStatus !== "delivered";
      if (!shouldMark) return item;
      changed = true;
      return {
        ...item,
        deliveryStatus: "delivered",
        mhTransferId: params.mhTransferId,
        deliveredAt: params.deliveredAt,
        deliveredBy: params.deliveredBy,
        deliveredVehicle: params.deliveredVehicle,
      };
    });

    if (!changed) return true;

    await saveCoilStagingOrderToCloud(
      {
        ...targetOrder,
        items: updatedItems,
        updatedAt: new Date().toISOString(),
      },
      false
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COIL_STAGING_COLLECTION}/${docId}`);
    return false;
  }
}

export async function batchSaveCoilStagingOrdersToCloud(
  orders: CoilStagingOrder[]
): Promise<CoilStagingOrder[]> {
  if (!orders || orders.length === 0) return [];
  const cleaned = orders.map((o) => sanitizeCoilStagingPayload(o));

  upsertLocalCoilStagingOverrides(cleaned);
  upsertCoilStagingMemoryCache(cleaned);

  const committed = await runCoilFirestoreWriteWithGuard(
    async () => {
      const batch = writeBatch(dbCoil);
      for (const ord of cleaned) {
        batch.set(doc(dbCoil, COIL_STAGING_COLLECTION, ord.id), ord, { merge: true });
      }
      await batch.commit();
    },
    OperationType.WRITE,
    COIL_STAGING_COLLECTION
  );

  if (committed) {
    removeLocalCoilStagingOverrides(cleaned.map((o) => o.orderNo));
  }

  return cleaned;
}

export async function deleteCoilStagingOrderFromCloud(
  order: CoilStagingOrder
): Promise<void> {
  const docId = sanitizeDocId(order.id || `CSTG-${order.orderNo}`);
  markLocalCoilStagingDeleted(order.orderNo);
  removeCoilStagingMemoryCache(order.orderNo);

  await runCoilFirestoreWriteWithGuard(
    async () => {
      await deleteDoc(doc(dbCoil, COIL_STAGING_COLLECTION, docId));

      const cachedStock = getAnyCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION) || [];
      const cachedByBatch = new Map<string, CoilStockRecord>();
      cachedStock.forEach((r) => {
        if (r.batch) cachedByBatch.set(String(r.batch).trim().toUpperCase(), r);
      });

      const stockResets: CoilStockRecord[] = [];
      for (const item of order.items || []) {
        if (item.status === "staged" && item.batch && item.batch !== "-") {
          const batchKey = String(item.batch).trim().toUpperCase();
          const { location: safeLocation, existsInLocalStock } =
            resolveSafeCoilStockLocationForSync(item.batch, item.sourceLocation);
          if (!existsInLocalStock) continue;
          const existing = cachedByBatch.get(batchKey);
          stockResets.push(
            sanitizeCoilStockPayload({
              ...(existing || {}),
              id: existing?.id || sanitizeDocId(`COIL-${batchKey}`),
              batch: batchKey,
              location: safeLocation,
              status: "available",
              stagedOrderNo: "",
              stagedMachineId: "",
              stagedAt: "",
            })
          );
        }
      }
      if (stockResets.length > 0) {
        upsertCoilStockMemoryCache(stockResets);
        await upsertDirtyStockChunksInFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          prefix: COIL_STOCK_CHUNK_PREFIX,
          upserts: stockResets,
        });
      }
    },
    OperationType.DELETE,
    `${COIL_STAGING_COLLECTION}/${docId}`
  );
}

// ============================================================================
// Mutations for Tab 2: จ่ายออก (Issue / Operator Receive at Machine)
// ============================================================================

export async function issueCoilToMachineInCloud(params: {
  stockRecord: CoilStockRecord;
  machineId: string;
  orderNo?: string;
  issueWeightKg?: number;
  stagingOrder?: CoilStagingOrder | null;
  remark?: string;
}): Promise<CoilStockRecord> {
  const { stockRecord, machineId, orderNo, issueWeightKg, stagingOrder, remark } = params;
  const { timestamp } = formatNowTimestamp();
  const actualIssuedWeight =
    typeof issueWeightKg === "number" && issueWeightKg > 0 && issueWeightKg <= stockRecord.weightKg
      ? issueWeightKg
      : stockRecord.weightKg;
  const remainingWeight = Math.max(0, Number((stockRecord.weightKg - actualIssuedWeight).toFixed(2)));
  const isFullIssue = remainingWeight <= 0;

  const updatedStock: CoilStockRecord = sanitizeCoilStockPayload({
    ...stockRecord,
    weightKg: remainingWeight,
    status: isFullIssue ? "issued" : "available",
    issuedMachineId: machineId,
    issuedOrderNo: orderNo || stockRecord.stagedOrderNo || `ISS-${Date.now()}`,
    issuedAt: timestamp,
  });

  const txPayload = sanitizeCoilTransactionPayload({
    txType: "issue",
    batch: stockRecord.batch,
    coilNo: stockRecord.coilNo,
    weightKg: actualIssuedWeight,
    fromLocation: stockRecord.location,
    toLocation: `MACHINE ${machineId}`,
    machineId,
    orderNo: updatedStock.issuedOrderNo,
    grade: stockRecord.grade,
    thickness: stockRecord.certThickness,
    width: stockRecord.width,
    manufacturer: stockRecord.manufacturer,
    remark:
      remark ||
      (isFullIssue
        ? `จ่ายออกเหล็กม้วนทั้งม้วนเข้าเครื่อง ${machineId}`
        : `แบ่งจ่ายเหล็กม้วน ${actualIssuedWeight.toLocaleString()} kg (คงเหลือ ${remainingWeight.toLocaleString()} kg)`),
    timestamp,
  });

  upsertLocalCoilStockOverrides([updatedStock]);
  upsertCoilStockMemoryCache([updatedStock]);
  prependCoilTxMemoryCache([txPayload]);

  const committed = await runCoilFirestoreWriteWithGuard(
    async () => {
      const tasks: Promise<unknown>[] = [
        upsertDirtyStockChunksInFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          prefix: COIL_STOCK_CHUNK_PREFIX,
          upserts: [updatedStock],
        }),
        upsertDailyBucketRecordsInFirestore<CoilTransactionRecord>({
          db: dbCoil,
          collectionName: COIL_TX_BUCKETS_COLLECTION,
          prefix: COIL_TX_BUCKET_PREFIX,
          records: [txPayload],
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: COIL_TX_SHARDS_PER_DAY,
        }),
      ];

      if (stagingOrder) {
        const updatedItems = stagingOrder.items.map((itm) =>
          itm.batch.toUpperCase() === stockRecord.batch.toUpperCase()
            ? { ...itm, status: "issued" as const, issuedAt: timestamp }
            : itm
        );
        const cleanStaging = sanitizeCoilStagingPayload({
          ...stagingOrder,
          items: updatedItems,
        });
        tasks.push(
          setDoc(doc(dbCoil, COIL_STAGING_COLLECTION, cleanStaging.id), cleanStaging, {
            merge: true,
          })
        );
      }

      await Promise.all(tasks);
    },
    OperationType.WRITE,
    `${COIL_STOCK_CHUNKS_COLLECTION}/${updatedStock.id}`
  );

  if (committed) {
    removeLocalCoilStockOverrides([updatedStock.batch]);
  }

  return updatedStock;
}

// ============================================================================
// Mutations for Tab 4: ย้าย Layout (Relocate Coil Layout)
// ============================================================================

export async function relocateCoilsInCloud(params: {
  coils: CoilStockRecord[];
  targetLocation: string;
  remark?: string;
}): Promise<CoilStockRecord[]> {
  const { coils, targetLocation, remark } = params;
  if (coils.length === 0 || !targetLocation.trim()) return [];
  const cleanTarget = targetLocation.trim().toUpperCase().slice(0, 64);
  const { timestamp } = formatNowTimestamp();

  const updatedRecords: CoilStockRecord[] = [];
  const txPayloads: CoilTransactionRecord[] = [];

  for (const c of coils) {
    const prevLoc = c.location || "CL1-A01";
    const updatedStock = sanitizeCoilStockPayload({
      ...c,
      previousLocation: prevLoc,
      location: cleanTarget,
      scanTimestamp: timestamp,
    });
    updatedRecords.push(updatedStock);

    txPayloads.push(
      sanitizeCoilTransactionPayload({
        txType: "relocate",
        batch: c.batch,
        coilNo: c.coilNo,
        weightKg: c.weightKg,
        fromLocation: prevLoc,
        toLocation: cleanTarget,
        grade: c.grade,
        thickness: c.certThickness,
        width: c.width,
        manufacturer: c.manufacturer,
        remark: remark || `ย้าย Layout จาก ${prevLoc} ไปยัง ${cleanTarget}`,
        timestamp,
      })
    );
  }

  upsertLocalCoilStockOverrides(updatedRecords);
  upsertCoilStockMemoryCache(updatedRecords);
  prependCoilTxMemoryCache(txPayloads);

  const committed = await runCoilFirestoreWriteWithGuard(
    async () => {
      await Promise.all([
        upsertDirtyStockChunksInFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          prefix: COIL_STOCK_CHUNK_PREFIX,
          upserts: updatedRecords,
        }),
        upsertDailyBucketRecordsInFirestore<CoilTransactionRecord>({
          db: dbCoil,
          collectionName: COIL_TX_BUCKETS_COLLECTION,
          prefix: COIL_TX_BUCKET_PREFIX,
          records: txPayloads,
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: COIL_TX_SHARDS_PER_DAY,
        }),
      ]);
    },
    OperationType.WRITE,
    COIL_STOCK_CHUNKS_COLLECTION
  );

  if (committed) {
    removeLocalCoilStockOverrides(updatedRecords.map((r) => r.batch));
  }

  return updatedRecords;
}

export async function saveCoilLayoutZoneToCloud(zone: CoilLayoutZone): Promise<void> {
  const cleanCode = String(zone.bayCode || "").trim().toUpperCase().slice(0, 64);
  const docId = sanitizeDocId(zone.id || `LAYOUT-${cleanCode}`);
  const payload: CoilLayoutZone = {
    id: docId,
    bayCode: cleanCode,
    bayGroup: String(zone.bayGroup || (cleanCode.startsWith("CL2") ? "CL2" : "CL1")).trim().toUpperCase(),
    zoneName: String(zone.zoneName || cleanCode).trim().slice(0, 128),
    maxCapacityTons: Number(zone.maxCapacityTons) > 0 ? Number(zone.maxCapacityTons) : 300,
    maxCoils: Number(zone.maxCoils) > 0 ? Number(zone.maxCoils) : 25,
    description: String(zone.description || "").trim().slice(0, 256),
    updatedAt: new Date().toISOString(),
  };

  await runCoilFirestoreWriteWithGuard(
    () => setDoc(doc(dbCoil, COIL_LAYOUTS_COLLECTION, docId), payload, { merge: true }),
    OperationType.WRITE,
    `${COIL_LAYOUTS_COLLECTION}/${docId}`
  );
}

export async function seedDefaultCoilLayoutsIfEmpty(): Promise<void> {
  await runCoilFirestoreWriteWithGuard(
    async () => {
      const snap = await getDocs(collection(dbCoil, COIL_LAYOUTS_COLLECTION));
      if (!snap.empty) return;
      const batch = writeBatch(dbCoil);
      for (const z of DEFAULT_COIL_LAYOUT_ZONES) {
        batch.set(doc(dbCoil, COIL_LAYOUTS_COLLECTION, z.id), z, { merge: true });
      }
      await batch.commit();
    },
    OperationType.WRITE,
    COIL_LAYOUTS_COLLECTION
  );
}

// ============================================================================
// Mutations for Tab 5: สต๊อก (Stock Balance Management & Return/Delete)
// ============================================================================

export async function returnCoilToStockInCloud(
  coil: CoilStockRecord,
  returnLocation?: string,
  returnWeightKg?: number
): Promise<CoilStockRecord> {
  const { timestamp } = formatNowTimestamp();
  const targetLoc = (returnLocation || coil.location || "CL1-A01").trim().toUpperCase();
  const restoredWeight =
    typeof returnWeightKg === "number" && returnWeightKg > 0
      ? returnWeightKg
      : coil.weightKg > 0
      ? coil.weightKg
      : coil.initialWeightKg || 5000;

  const updated = sanitizeCoilStockPayload({
    ...coil,
    previousLocation: coil.location,
    location: targetLoc,
    weightKg: restoredWeight,
    status: "available",
    stagedOrderNo: "",
    stagedMachineId: "",
    scanTimestamp: timestamp,
  });

  const tx = sanitizeCoilTransactionPayload({
    txType: "return",
    batch: coil.batch,
    coilNo: coil.coilNo,
    weightKg: restoredWeight,
    fromLocation: coil.issuedMachineId || coil.stagedMachineId || "PRODUCTION",
    toLocation: targetLoc,
    grade: coil.grade,
    thickness: coil.certThickness,
    width: coil.width,
    manufacturer: coil.manufacturer,
    remark: `รับคืนเหล็กม้วนเข้าสต๊อก (${targetLoc})`,
    timestamp,
  });

  upsertLocalCoilStockOverrides([updated]);
  upsertCoilStockMemoryCache([updated]);
  prependCoilTxMemoryCache([tx]);

  const committed = await runCoilFirestoreWriteWithGuard(
    async () => {
      await Promise.all([
        upsertDirtyStockChunksInFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          prefix: COIL_STOCK_CHUNK_PREFIX,
          upserts: [updated],
        }),
        upsertDailyBucketRecordsInFirestore<CoilTransactionRecord>({
          db: dbCoil,
          collectionName: COIL_TX_BUCKETS_COLLECTION,
          prefix: COIL_TX_BUCKET_PREFIX,
          records: [tx],
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: COIL_TX_SHARDS_PER_DAY,
        }),
      ]);
    },
    OperationType.WRITE,
    `${COIL_STOCK_CHUNKS_COLLECTION}/${updated.id}`
  );

  if (committed) {
    removeLocalCoilStockOverrides([updated.batch]);
  }

  return updated;
}

export async function deleteCoilStockFromCloud(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  const batchFromId = docId.replace(/^COIL-/i, "").trim().toUpperCase();
  if (batchFromId) {
    removeLocalCoilStockOverrides([batchFromId]);
  }
  const cached = getAnyCoilCache<CoilStockRecord[]>(COIL_STOCK_COLLECTION);
  if (cached) {
    setCoilCache(
      COIL_STOCK_COLLECTION,
      cached.filter((r) => r.id !== docId && r.id !== id)
    );
  }
  await runCoilFirestoreWriteWithGuard(
    async () => {
      await upsertDirtyStockChunksInFirestore<CoilStockRecord>({
        db: dbCoil,
        collectionName: COIL_STOCK_CHUNKS_COLLECTION,
        prefix: COIL_STOCK_CHUNK_PREFIX,
        deleteIds: [docId],
      });
    },
    OperationType.DELETE,
    `${COIL_STOCK_CHUNKS_COLLECTION}/${docId}`
  );
}

export interface ClearCoilDataResult {
  deletedCounts: {
    stock: number;
    transactions: number;
    staging: number;
    sapChunks: number;
  };
  totalDeleted: number;
  errors: string[];
}

async function deleteCoilCollectionInChunks(
  colName: string
): Promise<{ deleted: number; errors: string[] }> {
  const colRef = collection(dbCoil, colName);
  let snap;
  try {
    snap = await getDocsFromServer(colRef);
  } catch {
    snap = await getDocs(colRef);
  }

  if (snap.empty) {
    return { deleted: 0, errors: [] };
  }

  const docs = snap.docs;
  const CHUNK_LIMIT = 350;
  let deleted = 0;
  const errors: string[] = [];

  for (let i = 0; i < docs.length; i += CHUNK_LIMIT) {
    const slice = docs.slice(i, i + CHUNK_LIMIT);
    try {
      const batch = writeBatch(dbCoil);
      slice.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      deleted += slice.length;
    } catch (batchErr) {
      const batchMsg = batchErr instanceof Error ? batchErr.message : String(batchErr);
      if (
        batchMsg.includes("resource-exhausted") ||
        batchMsg.includes("RESOURCE_EXHAUSTED") ||
        batchMsg.includes("Quota limit exceeded")
      ) {
        markCoilWriteExhausted();
        errors.push(`${colName}: ${batchMsg}`);
        break;
      }
      // Fallback per-doc delete so one malformed legacy doc ID never blocks wiping valid docs
      for (const d of slice) {
        try {
          await deleteDoc(d.ref);
          deleted += 1;
        } catch (docErr) {
          errors.push(
            `${colName}/${d.id}: ${docErr instanceof Error ? docErr.message : String(docErr)}`
          );
        }
      }
    }
  }

  return { deleted, errors };
}

export async function clearAllCoilDataFromCloud(options?: {
  includeSapChunks?: boolean;
}): Promise<ClearCoilDataResult> {
  // Reset any stale cooldown and local caches so user-initiated reset always executes cleanly
  coilQuotaExhaustedUntil = 0;
  clearLocalCoilStockOverrides();
  clearLocalCoilStagingOverrides();
  invalidateCoilMemoryCache();

  const stockChunkRes = await deleteCoilCollectionInChunks(COIL_STOCK_CHUNKS_COLLECTION);
  const stockLegacyRes = await deleteCoilCollectionInChunks(COIL_STOCK_COLLECTION);
  const txBucketRes = await deleteCoilCollectionInChunks(COIL_TX_BUCKETS_COLLECTION);
  const txLegacyRes = await deleteCoilCollectionInChunks(COIL_TRANSACTIONS_COLLECTION);
  const stagingRes = await deleteCoilCollectionInChunks(COIL_STAGING_COLLECTION);
  const sapRes = options?.includeSapChunks
    ? await deleteCoilCollectionInChunks(COIL_SAP_CHUNKS_COLLECTION)
    : { deleted: 0, errors: [] };

  const deletedCounts = {
    stock: stockChunkRes.deleted + stockLegacyRes.deleted,
    transactions: txBucketRes.deleted + txLegacyRes.deleted,
    staging: stagingRes.deleted,
    sapChunks: sapRes.deleted,
  };
  const errors = [
    ...stockChunkRes.errors,
    ...stockLegacyRes.errors,
    ...txBucketRes.errors,
    ...txLegacyRes.errors,
    ...stagingRes.errors,
    ...sapRes.errors,
  ];
  const totalDeleted =
    deletedCounts.stock +
    deletedCounts.transactions +
    deletedCounts.staging +
    deletedCounts.sapChunks;

  return { deletedCounts, totalDeleted, errors };
}

// ============================================================================
// SAP Master Data Chunks & SAP Stock Import for Steel Coils (dbCoil)
// ============================================================================

export function subscribeToCoilSapChunks(
  onData: (items: CoilSapMasterItem[], chunkCount: number) => void,
  onError?: (err: unknown) => void,
  options?: { forceRefresh?: boolean }
): () => void {
  let isDisposed = false;
  const colRef = collection(dbCoil, COIL_SAP_CHUNKS_COLLECTION);

  const emitFromDocs = (docs: Array<{ chunkIndex?: number; items?: CoilSapMasterItem[] }>) => {
    if (isDisposed) return;
    const sorted = [...docs].sort((a, b) => (Number(a.chunkIndex) || 0) - (Number(b.chunkIndex) || 0));
    const merged: CoilSapMasterItem[] = [];
    for (const chunk of sorted) {
      if (Array.isArray(chunk.items)) {
        merged.push(...chunk.items);
      }
    }
    setCoilCache(COIL_SAP_CHUNKS_COLLECTION, { items: merged, chunkCount: sorted.length });
    onData(merged, sorted.length);
  };

  if (!coilCloudRealtimeEnabled) {
    const cached = !options?.forceRefresh
      ? getFreshCoilCache<{ items: CoilSapMasterItem[]; chunkCount: number }>(COIL_SAP_CHUNKS_COLLECTION)
      : null;
    if (cached) {
      onData(cached.items, cached.chunkCount);
      return () => {
        isDisposed = true;
      };
    }

    void (async () => {
      if (!options?.forceRefresh) {
        const idbEntry = await readIdbCacheEntry<{
          items: CoilSapMasterItem[];
          chunkCount: number;
        }>(`${COIL_IDB_PREFIX}${COIL_SAP_CHUNKS_COLLECTION}`);
        if (isDisposed) return;
        if (idbEntry && idbEntry.data && Array.isArray(idbEntry.data.items)) {
          coilMemoryCache.set(COIL_SAP_CHUNKS_COLLECTION, {
            data: idbEntry.data,
            fetchedAt: idbEntry.fetchedAt,
          });
          onData(idbEntry.data.items, idbEntry.data.chunkCount);
          if (Date.now() - idbEntry.fetchedAt <= COIL_STATIC_CACHE_TTL_MS) {
            return;
          }
        }
      }

      try {
        const snapshot = await getDocs(colRef);
        if (isDisposed) return;
        const docs: Array<{ chunkIndex?: number; items?: CoilSapMasterItem[] }> = [];
        snapshot.forEach((d) =>
          docs.push(d.data() as { chunkIndex?: number; items?: CoilSapMasterItem[] })
        );
        emitFromDocs(docs);
      } catch (error) {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_SAP_CHUNKS_COLLECTION);
      }
    })();

    return () => {
      isDisposed = true;
    };
  }

  const warmSap = getAnyCoilCache<{ items: CoilSapMasterItem[]; chunkCount: number }>(
    COIL_SAP_CHUNKS_COLLECTION
  );
  if (warmSap) {
    onData(warmSap.items, warmSap.chunkCount);
  }

  const unsub = registerCoilFirestoreListener(
    COIL_SAP_CHUNKS_COLLECTION,
    onSnapshot(
      colRef,
      (snapshot) => {
        if (isDisposed) return;
        const docs: Array<{ chunkIndex?: number; items?: CoilSapMasterItem[] }> = [];
        snapshot.forEach((d) => docs.push(d.data() as { chunkIndex?: number; items?: CoilSapMasterItem[] }));
        emitFromDocs(docs);
      },
      (error) => {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_SAP_CHUNKS_COLLECTION);
      }
    )
  );

  return () => {
    isDisposed = true;
    unsub();
  };
}

export async function saveCoilSapChunksToCloud(items: CoilSapMasterItem[]): Promise<number> {
  // Explicit user-initiated SAP upload clears any stale transient cooldown
  coilQuotaExhaustedUntil = 0;

  const totalItems = items.length;
  const totalChunks = totalItems === 0 ? 0 : Math.ceil(totalItems / COIL_SAP_CHUNK_SIZE);

  let existingIds: string[] = [];
  try {
    const existingSnap = await getDocs(collection(dbCoil, COIL_SAP_CHUNKS_COLLECTION));
    existingIds = existingSnap.docs.map((d) => d.id);
  } catch (err) {
    console.warn("Could not list existing coil_sap_chunks before overwrite:", err);
  }

  const keepIds = new Set<string>();
  let failedChunks = 0;

  for (let i = 0; i < totalChunks; i++) {
    const chunkId = sanitizeDocId(`COIL_SAP_CHUNK_${i}`);
    keepIds.add(chunkId);
    const slice = items.slice(i * COIL_SAP_CHUNK_SIZE, (i + 1) * COIL_SAP_CHUNK_SIZE).map((item) =>
      stripUndefinedDeep({
        ...item,
        batch: String(item.batch || "").trim().toUpperCase().slice(0, 64),
      })
    );
    const ok = await runCoilFirestoreWriteWithGuard(
      async () => {
        await setDoc(
          doc(dbCoil, COIL_SAP_CHUNKS_COLLECTION, chunkId),
          {
            id: chunkId,
            chunkIndex: i,
            totalChunks,
            totalItems,
            itemCount: slice.length,
            items: slice,
            updatedAt: new Date().toISOString(),
          },
          { merge: false }
        );
      },
      OperationType.WRITE,
      COIL_SAP_CHUNKS_COLLECTION,
      30000
    );
    if (!ok) {
      failedChunks++;
    }
  }

  const staleIds = existingIds.filter((id) => !keepIds.has(id));
  if (staleIds.length > 0 && failedChunks === 0) {
    await runCoilFirestoreWriteWithGuard(
      async () => {
        const batch = writeBatch(dbCoil);
        staleIds.forEach((id) => batch.delete(doc(dbCoil, COIL_SAP_CHUNKS_COLLECTION, id)));
        await batch.commit();
      },
      OperationType.DELETE,
      COIL_SAP_CHUNKS_COLLECTION,
      30000
    );
  }

  if (failedChunks > 0 && failedChunks === totalChunks) {
    throw new Error(
      "ไม่สามารถบันทึกข้อมูล SAP ลงฐานข้อมูลได้ (อาจติดโควตาการเขียนรายวันของ Firestore หรือการเชื่อมต่อขาดหาย)"
    );
  }

  setCoilCache(COIL_SAP_CHUNKS_COLLECTION, { items, chunkCount: totalChunks });
  return totalChunks;
}

export async function clearCoilSapChunksFromCloud(): Promise<void> {
  coilQuotaExhaustedUntil = 0;
  const res = await deleteCoilCollectionInChunks(COIL_SAP_CHUNKS_COLLECTION);
  if (res.errors.length > 0) {
    throw new Error(res.errors[0]);
  }
  setCoilCache(COIL_SAP_CHUNKS_COLLECTION, { items: [], chunkCount: 0 });
}

function isValidScannedCoilLocation(loc: unknown): boolean {
  const s = String(loc ?? "").trim().toUpperCase();
  if (!s || s === "-" || s === "SAP-STOCK" || s === "2E09" || s === "2E07" || /^2000+/.test(s)) {
    return false;
  }
  if (/[\u0E00-\u0E7F]/.test(s)) return false;
  if (/^\d+(\.\d+)?$/.test(s)) return false;
  if (s.length > 24) return false;
  return (
    /^[A-Z0-9]{1,6}([\/\-][A-Z0-9]{1,8}){1,3}$/.test(s) ||
    /^(E7|E8|H7|H8|H9|H10|05|21)$/.test(s)
  );
}

export async function importCoilSapStockToCloud(params: {
  sapItems: CoilSapMasterItem[];
  existingStock: CoilStockRecord[];
  createMissingStock?: boolean;
}): Promise<{
  updatedCount: number;
  insertedCount: number;
  writtenRecords: CoilStockRecord[];
  committedCount: number;
  failedCount: number;
}> {
  const { sapItems, existingStock, createMissingStock = true } = params;
  if (sapItems.length === 0) {
    return { updatedCount: 0, insertedCount: 0, writtenRecords: [], committedCount: 0, failedCount: 0 };
  }

  // Explicit user-initiated SAP import clears any stale transient cooldown
  coilQuotaExhaustedUntil = 0;

  const existingByBatch = new Map<string, CoilStockRecord>();
  existingStock.forEach((rec) => {
    if (rec.batch) {
      existingByBatch.set(rec.batch.trim().toUpperCase(), rec);
    }
  });

  const { timestamp } = formatNowTimestamp();
  const dedupedSap = new Map<string, CoilSapMasterItem>();
  const materialNoSet = new Set<string>();
  sapItems.forEach((item) => {
    const mat = String(item.materialNo || "").trim().toUpperCase();
    if (mat) materialNoSet.add(mat);
  });
  sapItems.forEach((item) => {
    const b = String(item.batch || "").trim().toUpperCase();
    const looksLikeSapMaterialNo = /^[0-9][A-Z]{2}\d{4,}-/.test(b) || materialNoSet.has(b);
    if (b && b !== "-" && !looksLikeSapMaterialNo && b.length <= 20) {
      dedupedSap.set(b, { ...item, batch: b });
    }
  });

  // Identify bogus records (e.g. Material No. saved as Batch, or corrupted unscanned records)
  const bogusDocIdsToDelete: string[] = [];
  existingStock.forEach((rec) => {
    const b = String(rec.batch || "").trim().toUpperCase();
    const isMaterialNoAsBatch =
      /^[0-9][A-Z]{2}\d{4,}-/.test(b) ||
      b.length > 20 ||
      materialNoSet.has(b) ||
      /[\u0E00-\u0E7F]/.test(b);
    const hasCorruptedFields =
      rec.manufacturer === "AUTOSK" ||
      rec.manufacturer === "NONSK" ||
      /[\u0E00-\u0E7F]/.test(String(rec.location || ""));
    if ((isMaterialNoAsBatch || hasCorruptedFields) && !dedupedSap.has(b)) {
      bogusDocIdsToDelete.push(rec.id);
    }
  });

  const payloadsToWrite: CoilStockRecord[] = [];
  let updatedCount = 0;
  let insertedCount = 0;

  dedupedSap.forEach((sap, batchKey) => {
    const existing = existingByBatch.get(batchKey);
    const sapThick = String(sap.certThickness || "").replace(/\s*mm$/i, "").trim();
    const cleanThick =
      sapThick && sapThick !== "-"
        ? sapThick
        : existing?.certThickness && existing.certThickness !== "-" && !existing.certThickness.includes("-")
        ? existing.certThickness
        : "-";
    const sapTargetThick = String(sap.targetThickness || "").replace(/\s*mm$/i, "").trim();
    const cleanTargetThick =
      sapTargetThick && sapTargetThick !== "-" ? sapTargetThick : cleanThick;
    const sapWidth = String(sap.width || "").replace(/\s*mm$/i, "").trim();
    const cleanWidth =
      sapWidth && sapWidth !== "-"
        ? sapWidth
        : existing?.width && existing.width !== "-" && !/[\u0E00-\u0E7F]/.test(existing.width)
        ? existing.width
        : "-";
    const safeWeight =
      typeof sap.weightKg === "number" && sap.weightKg >= 0
        ? sap.weightKg
        : existing?.weightKg || 0;
    const safeActualWeight =
      typeof sap.actualWeightKg === "number" && sap.actualWeightKg >= 0
        ? sap.actualWeightKg
        : existing?.actualWeightKg || 0;
    const safePieceWeight =
      typeof sap.pieceWeightKg === "number" && sap.pieceWeightKg > 0
        ? sap.pieceWeightKg
        : existing?.pieceWeightKg || safeWeight;
    const cleanGrade =
      sap.grade && sap.grade !== "-"
        ? sap.grade.trim().toUpperCase()
        : existing?.grade && existing.grade !== "-"
        ? existing.grade.trim().toUpperCase()
        : "-";
    const cleanMfg =
      sap.manufacturer && sap.manufacturer !== "-"
        ? sap.manufacturer.trim().toUpperCase()
        : existing?.manufacturer &&
          existing.manufacturer !== "-" &&
          existing.manufacturer !== "AUTOSK" &&
          existing.manufacturer !== "NONSK"
        ? existing.manufacturer.trim().toUpperCase()
        : "-";
    const cleanCoilNo =
      sap.coilNo && sap.coilNo !== "-"
        ? sap.coilNo.trim().toUpperCase()
        : existing?.coilNo && existing.coilNo !== "-"
        ? existing.coilNo.trim().toUpperCase()
        : "-";
    const cleanSkinpass =
      sap.skinpass && sap.skinpass !== "-"
        ? sap.skinpass.trim()
        : existing?.skinpass || "";
    const cleanStorageLoc =
      sap.storageLocation && sap.storageLocation !== "-"
        ? sap.storageLocation.trim().toUpperCase()
        : existing?.storageLocation || "";
    const cleanConditionText =
      sap.conditionText !== undefined
        ? sap.conditionText.trim()
        : existing?.conditionText || "";
    const cleanHeatNo =
      sap.heatNo && sap.heatNo !== "-"
        ? sap.heatNo.trim().toUpperCase()
        : existing?.heatNo || "";
    const cleanUsageType =
      sap.usageType !== undefined
        ? sap.usageType.trim()
        : existing?.usageType || "";

    if (existing) {
      // Preserve ONLY genuine shop-floor scanned Location (e.g. E7/7). Never keep SAP Storage Location or corrupted text.
      const preservedScannedLocation = isValidScannedCoilLocation(existing.location)
        ? String(existing.location).trim().toUpperCase()
        : "-";

      updatedCount++;
      payloadsToWrite.push(
        sanitizeCoilStockPayload({
          ...existing,
          location: preservedScannedLocation,
          status: existing.status,
          coilNo: cleanCoilNo,
          weightKg: safeWeight,
          initialWeightKg: safeWeight > 0 ? safeWeight : existing.initialWeightKg || 0,
          pieceWeightKg: safePieceWeight,
          actualWeightKg: safeActualWeight,
          certThickness: cleanThick,
          targetThickness: cleanTargetThick,
          width: cleanWidth,
          grade: cleanGrade,
          manufacturer: cleanMfg,
          supplier: cleanMfg,
          materialNo: sap.materialNo || existing.materialNo || "",
          salesDoc: sap.salesDoc || "",
          qualityClass: sap.qualityClass || "-",
          description: sap.description || existing.description || "",
          skinpass: cleanSkinpass,
          storageLocation: cleanStorageLoc,
          conditionText: cleanConditionText,
          heatNo: cleanHeatNo,
          usageType: cleanUsageType,
          remark: cleanConditionText || existing.remark || "",
          hasSapData: true,
        })
      );
    } else if (createMissingStock) {
      insertedCount++;
      payloadsToWrite.push(
        sanitizeCoilStockPayload({
          id: `COIL-${batchKey}`,
          batch: batchKey,
          coilNo: cleanCoilNo,
          location: "-", // Never overwrite Layout with SAP Storage Location; unscanned SAP items show "-"
          status: "available",
          weightKg: safeWeight,
          initialWeightKg: safeWeight,
          pieceWeightKg: safePieceWeight,
          actualWeightKg: safeActualWeight,
          certThickness: cleanThick,
          targetThickness: cleanTargetThick,
          width: cleanWidth,
          grade: cleanGrade,
          manufacturer: cleanMfg,
          supplier: cleanMfg,
          machine: "EXTERNAL",
          inboundType: "external",
          materialNo: sap.materialNo || "",
          salesDoc: sap.salesDoc || "",
          qualityClass: sap.qualityClass || "-",
          description: sap.description || "",
          skinpass: cleanSkinpass,
          storageLocation: cleanStorageLoc,
          conditionText: cleanConditionText,
          heatNo: cleanHeatNo,
          usageType: cleanUsageType,
          remark: cleanConditionText || "นำเข้าสต็อกจากระบบ SAP",
          hasSapData: true,
          scanTimestamp: timestamp,
        })
      );
    }
  });

  // Pack full merged stock into ~16 hash-partitioned chunk docs (3,500 rows -> ~16 writes instead of 3,500 writes!)
  const bogusSet = new Set(bogusDocIdsToDelete);
  const mergedStockMap = new Map<string, CoilStockRecord>();
  existingStock.forEach((rec) => {
    if (!bogusSet.has(rec.id)) {
      mergedStockMap.set(rec.id, rec);
    }
  });
  payloadsToWrite.forEach((rec) => {
    mergedStockMap.set(rec.id, rec);
  });
  const finalStockList = Array.from(mergedStockMap.values());

  let committedCount = 0;
  let failedCount = 0;

  if (payloadsToWrite.length > 0 || bogusDocIdsToDelete.length > 0) {
    const summaryTx = sanitizeCoilTransactionPayload({
      txType: "inbound",
      batch: `SAP-SYNC-${payloadsToWrite.length}`,
      coilNo: "SAP-IMPORT",
      weightKg: payloadsToWrite.reduce((s, r) => s + (Number(r.weightKg) || 0), 0),
      fromLocation: "SAP",
      toLocation: "COIL_STOCK",
      remark: `นำเข้า/อัปเดตสต็อกเหล็กม้วนจากระบบ SAP (เพิ่มใหม่ ${insertedCount} / อัปเดต ${updatedCount} รายการ)`,
      timestamp,
    });

    const ok = await runCoilFirestoreWriteWithGuard(
      async () => {
        await writeFullStockChunksToFirestore<CoilStockRecord>({
          db: dbCoil,
          collectionName: COIL_STOCK_CHUNKS_COLLECTION,
          prefix: COIL_STOCK_CHUNK_PREFIX,
          records: finalStockList,
        });
        await upsertDailyBucketRecordsInFirestore<CoilTransactionRecord>({
          db: dbCoil,
          collectionName: COIL_TX_BUCKETS_COLLECTION,
          prefix: COIL_TX_BUCKET_PREFIX,
          records: [summaryTx],
          getDateYmd: (r) => r.dateYmd || r.timestamp,
          shardsPerDay: COIL_TX_SHARDS_PER_DAY,
        });
      },
      OperationType.WRITE,
      COIL_STOCK_CHUNKS_COLLECTION,
      30000
    );

    if (ok) {
      committedCount = payloadsToWrite.length;
      prependCoilTxMemoryCache([summaryTx]);
    } else {
      failedCount = payloadsToWrite.length;
    }
  }

  // Update memory cache immediately with merged stock records so non-realtime reads see new data instantly
  setCoilCache(COIL_STOCK_COLLECTION, finalStockList);

  return {
    updatedCount,
    insertedCount,
    writtenRecords: payloadsToWrite,
    committedCount,
    failedCount,
  };
}

// ============================================================================
// SAP ZMMR010 Coil Inbound Plan Sync (Date-Sharded in coil_inbound_plans)
// ============================================================================
const coilInboundPlanLocalSubscribers = new Set<(items: CoilInboundPlanItem[]) => void>();

function readLocalCoilInboundPlans(): CoilInboundPlanItem[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(COIL_INBOUND_PLAN_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CoilInboundPlanItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCoilInboundPlans(
  items: CoilInboundPlanItem[],
  notifySubscribers = true
): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(COIL_INBOUND_PLAN_CACHE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota errors
  }
  setCoilCache(COIL_INBOUND_PLANS_COLLECTION, items);
  if (notifySubscribers) {
    coilInboundPlanLocalSubscribers.forEach((cb) => {
      try {
        cb(items);
      } catch {
        // Ignore subscriber errors
      }
    });
  }
}

function flattenInboundPlanDocs(docs: CoilInboundPlanDateDoc[]): CoilInboundPlanItem[] {
  const all: CoilInboundPlanItem[] = [];
  for (const d of docs) {
    if (Array.isArray(d.items)) {
      all.push(...d.items);
    }
  }
  return all.sort((a, b) => {
    const dt = String(a.delivDateYmd || "").localeCompare(String(b.delivDateYmd || ""));
    if (dt !== 0) return dt;
    return String(a.coilNo || "").localeCompare(String(b.coilNo || ""));
  });
}

export function subscribeToCoilInboundPlans(
  onData: (items: CoilInboundPlanItem[]) => void,
  onError?: (error: unknown) => void,
  options?: { forceRefresh?: boolean }
): () => void {
  let isDisposed = false;
  const colRef = collection(dbCoil, COIL_INBOUND_PLANS_COLLECTION);

  const subscriber = (items: CoilInboundPlanItem[]) => {
    if (!isDisposed) onData(items);
  };
  coilInboundPlanLocalSubscribers.add(subscriber);

  const warmMem = getAnyCoilCache<CoilInboundPlanItem[]>(COIL_INBOUND_PLANS_COLLECTION);
  const warmLocal = readLocalCoilInboundPlans();
  const initialItems = warmMem ?? warmLocal;
  onData(initialItems);

  const applySnap = (docs: CoilInboundPlanDateDoc[]) => {
    if (isDisposed) return;
    const flattened = flattenInboundPlanDocs(docs);
    writeLocalCoilInboundPlans(flattened, false);
    onData(flattened);
  };

  if (!coilCloudRealtimeEnabled) {
    const freshMem = !options?.forceRefresh
      ? getFreshCoilCache<CoilInboundPlanItem[]>(COIL_INBOUND_PLANS_COLLECTION)
      : null;
    if (freshMem) {
      return () => {
        isDisposed = true;
        coilInboundPlanLocalSubscribers.delete(subscriber);
      };
    }

    void (async () => {
      if (!options?.forceRefresh) {
        const idbFresh = await readFreshIdbCache<CoilInboundPlanItem[]>(
          `${COIL_IDB_PREFIX}${COIL_INBOUND_PLANS_COLLECTION}`,
          COIL_STATIC_CACHE_TTL_MS
        );
        if (isDisposed) return;
        if (idbFresh) {
          coilMemoryCache.set(COIL_INBOUND_PLANS_COLLECTION, {
            data: idbFresh,
            fetchedAt: Date.now(),
          });
          onData(idbFresh);
          return;
        }
      }

      try {
        const snap = await getDocs(colRef);
        if (isDisposed) return;
        const docs = snap.docs.map((d) => d.data() as CoilInboundPlanDateDoc);
        applySnap(docs);
      } catch (error) {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_INBOUND_PLANS_COLLECTION);
      }
    })();

    return () => {
      isDisposed = true;
      coilInboundPlanLocalSubscribers.delete(subscriber);
    };
  }

  const unsub = registerCoilFirestoreListener(
    COIL_INBOUND_PLANS_COLLECTION,
    onSnapshot(
      colRef,
      (snap) => {
        if (isDisposed) return;
        const docs = snap.docs.map((d) => d.data() as CoilInboundPlanDateDoc);
        applySnap(docs);
      },
      (error) => {
        if (isDisposed) return;
        onError?.(error);
        handleFirestoreError(error, OperationType.GET, COIL_INBOUND_PLANS_COLLECTION);
      }
    )
  );

  return () => {
    isDisposed = true;
    coilInboundPlanLocalSubscribers.delete(subscriber);
    unsub();
  };
}

export async function saveCoilInboundPlansToCloud(
  allItems: CoilInboundPlanItem[]
): Promise<{ savedDocs: number; deletedDocs: number; syncedToCloud: boolean }> {
  const nowIso = new Date().toISOString();
  const updatedBy = getActiveRecorderDisplay()?.label || "WMS";
  const nextDocs = buildDateShardedInboundDocs(allItems, nowIso, updatedBy);
  const nextDocIds = new Set(nextDocs.map((d) => d.id));

  // Optimistic local update immediately
  writeLocalCoilInboundPlans(allItems, true);

  let deletedDocs = 0;
  const colRef = collection(dbCoil, COIL_INBOUND_PLANS_COLLECTION);

  const syncedToCloud = await runCoilFirestoreWriteWithGuard(
    async () => {
      // Find stale date-shard docs that no longer exist in nextDocs
      const existingSnap = await getDocs(colRef);
      const staleIds: string[] = [];
      existingSnap.forEach((docSnap) => {
        if (!nextDocIds.has(docSnap.id)) {
          staleIds.push(docSnap.id);
        }
      });

      const batch = writeBatch(dbCoil);
      for (const planDoc of nextDocs) {
        const ref = doc(dbCoil, COIL_INBOUND_PLANS_COLLECTION, planDoc.id);
        batch.set(ref, planDoc);
      }
      for (const staleId of staleIds) {
        batch.delete(doc(dbCoil, COIL_INBOUND_PLANS_COLLECTION, staleId));
      }
      deletedDocs = staleIds.length;
      if (nextDocs.length > 0 || staleIds.length > 0) {
        await batch.commit();
      }
    },
    OperationType.WRITE,
    COIL_INBOUND_PLANS_COLLECTION,
    25000
  );

  // Re-warm cache after runCoilFirestoreWriteWithGuard invalidation
  setCoilCache(COIL_INBOUND_PLANS_COLLECTION, allItems);
  return { savedDocs: nextDocs.length, deletedDocs, syncedToCloud };
}

