/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side adapter for Cloudflare D1 Slit / Film API routes (/api/d1/slit/*).
 * Includes safe ONE-WAY read-only copy from existing Firestore Slit/Film collections into D1
 * (never writes to, modifies, or deletes any document in Firestore).
 */

import { collection, getDocs, type Firestore } from "firebase/firestore";
import { dbSlit } from "./firebase";
import { d1FetchJson, getOriginalReadOnlyDb } from "./d1AdminClient";
import { fetchDailyBucketsFromFirestore } from "./warehouseChunkStore";

const INBOUND_COLLECTION = "slit_inbound";
const INBOUND_BUCKETS_COLLECTION = "slit_inbound_buckets";
const OUTBOUND_COLLECTION = "slit_outbound";
const OUTBOUND_BUCKETS_COLLECTION = "slit_outbound_buckets";
const PICKLIST_COLLECTION = "slit_picklists";
const SAP_CHUNKS_COLLECTION = "slit_sap_chunks";
const SPACE_CONFIG_COLLECTION = "slit_space_config";
const EQUIPMENT_ITEMS_COLLECTION = "slit_equipment_items";
const EQUIPMENT_LOGS_COLLECTION = "slit_equipment_logs";
const WORKFORCE_COLLECTION = "slit_workforce_assignments";

export interface D1SlitStatusResponse {
  configured: boolean;
  connected: boolean;
  tablesReady: boolean;
  counts?: {
    inbound: number;
    outbound: number;
    pickLists: number;
    sapChunks: number;
    sapItems: number;
    configs: number;
    equipmentItems: number;
    equipmentLogs: number;
    workforce: number;
  };
  error?: string;
}

export interface D1SlitConfigDoc {
  id: string;
  updatedAt: string;
  data: Record<string, unknown>;
}

export interface D1SlitSapChunk {
  id: string;
  chunkIndex: number;
  totalChunks: number;
  totalItems: number;
  itemCount: number;
  items: unknown[];
  updatedAt: string;
}

export interface D1SlitCopySummary {
  inbound: number;
  outbound: number;
  pickLists: number;
  sapChunks: number;
  sapItems: number;
  configs: number;
  equipmentItems: number;
  equipmentLogs: number;
  workforce: number;
  sourceDb: "current" | "original";
}

// ============================================================================
// Typed Cloudflare D1 Slit / Film API Helpers
// ============================================================================
export async function d1SlitGetStatus(): Promise<D1SlitStatusResponse> {
  return d1FetchJson<D1SlitStatusResponse>("/api/d1/slit/status", { method: "GET" }, 10_000);
}

export async function d1SlitClearAll(): Promise<void> {
  await d1FetchJson("/api/d1/slit/clear", { method: "POST" }, 30_000);
}

// Inbound
export async function d1SlitFetchInbound<T = Record<string, unknown>>(options?: {
  onlyPositive?: boolean;
  startDate?: string;
  endDate?: string;
}): Promise<T[]> {
  const params = new URLSearchParams();
  if (options?.onlyPositive) params.set("onlyPositive", "1");
  if (options?.startDate) params.set("startDate", options.startDate);
  if (options?.endDate) params.set("endDate", options.endDate);
  const qs = params.toString();
  const res = await d1FetchJson<{ records: T[] }>(
    `/api/d1/slit/inbound${qs ? `?${qs}` : ""}`,
    { method: "GET" },
    25_000
  );
  return Array.isArray(res?.records) ? res.records : [];
}

export async function d1SlitSyncInbound<T extends object>(params: {
  upserts?: T[];
  deleteIds?: string[];
  deleteBatches?: string[];
  silent?: boolean;
}): Promise<{ upsertedCount: number; deletedCount: number }> {
  const upserts = params.upserts || [];
  const deleteIds = params.deleteIds || [];
  const deleteBatches = params.deleteBatches || [];
  let upsertedCount = 0;
  let deletedCount = 0;

  const BATCH_SIZE = 150;
  for (let i = 0; i < upserts.length; i += BATCH_SIZE) {
    const slice = upserts.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/slit/inbound/sync",
      {
        method: "POST",
        body: JSON.stringify({
          upserts: slice,
          deleteIds: [],
          deleteBatches: [],
          silent: params.silent || i + BATCH_SIZE < upserts.length,
        }),
      },
      30_000
    );
    upsertedCount += Number(res?.upsertedCount || 0);
  }

  if (deleteIds.length > 0 || deleteBatches.length > 0) {
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/slit/inbound/sync",
      {
        method: "POST",
        body: JSON.stringify({
          upserts: [],
          deleteIds,
          deleteBatches,
          silent: params.silent,
        }),
      },
      30_000
    );
    deletedCount += Number(res?.deletedCount || 0);
  }

  return { upsertedCount, deletedCount };
}

// Outbound
export async function d1SlitFetchOutbound<T = Record<string, unknown>>(options?: {
  startDate?: string;
  endDate?: string;
}): Promise<T[]> {
  const params = new URLSearchParams();
  if (options?.startDate) params.set("startDate", options.startDate);
  if (options?.endDate) params.set("endDate", options.endDate);
  const qs = params.toString();
  const res = await d1FetchJson<{ records: T[] }>(
    `/api/d1/slit/outbound${qs ? `?${qs}` : ""}`,
    { method: "GET" },
    25_000
  );
  return Array.isArray(res?.records) ? res.records : [];
}

export async function d1SlitSyncOutbound<T extends object>(params: {
  upserts?: T[];
  deleteIds?: string[];
  deleteBatches?: string[];
  deleteOrderNo?: string;
  silent?: boolean;
}): Promise<{ upsertedCount: number; deletedCount: number }> {
  const upserts = params.upserts || [];
  const deleteIds = params.deleteIds || [];
  const deleteBatches = params.deleteBatches || [];
  let upsertedCount = 0;
  let deletedCount = 0;

  const BATCH_SIZE = 150;
  for (let i = 0; i < upserts.length; i += BATCH_SIZE) {
    const slice = upserts.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/slit/outbound/sync",
      {
        method: "POST",
        body: JSON.stringify({
          upserts: slice,
          deleteIds: [],
          deleteBatches: [],
          silent: params.silent || i + BATCH_SIZE < upserts.length,
        }),
      },
      30_000
    );
    upsertedCount += Number(res?.upsertedCount || 0);
  }

  if (deleteIds.length > 0 || deleteBatches.length > 0 || params.deleteOrderNo) {
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/slit/outbound/sync",
      {
        method: "POST",
        body: JSON.stringify({
          upserts: [],
          deleteIds,
          deleteBatches,
          deleteOrderNo: params.deleteOrderNo,
          silent: params.silent,
        }),
      },
      30_000
    );
    deletedCount += Number(res?.deletedCount || 0);
  }

  return { upsertedCount, deletedCount };
}

// Pick Lists
export async function d1SlitFetchPickLists<T = Record<string, unknown>>(options?: {
  startDate?: string;
  endDate?: string;
}): Promise<T[]> {
  const params = new URLSearchParams();
  if (options?.startDate) params.set("startDate", options.startDate);
  if (options?.endDate) params.set("endDate", options.endDate);
  const qs = params.toString();
  const res = await d1FetchJson<{ orders: T[] }>(
    `/api/d1/slit/picklists${qs ? `?${qs}` : ""}`,
    { method: "GET" },
    25_000
  );
  return Array.isArray(res?.orders) ? res.orders : [];
}

export async function d1SlitLookupPickList<T = Record<string, unknown>>(params: {
  id?: string;
  orderNo?: string;
}): Promise<T | null> {
  const qs = new URLSearchParams();
  if (params.id) qs.set("id", params.id);
  if (params.orderNo) qs.set("orderNo", params.orderNo);
  const res = await d1FetchJson<{ order: T | null }>(
    `/api/d1/slit/picklists/lookup?${qs.toString()}`,
    { method: "GET" },
    15_000
  );
  return res?.order ?? null;
}

export async function d1SlitSyncPickLists<T extends object>(params: {
  orders?: T[];
  deleteIds?: string[];
  silent?: boolean;
}): Promise<{ upsertedCount: number; deletedCount: number }> {
  const orders = params.orders || [];
  const deleteIds = params.deleteIds || [];
  let upsertedCount = 0;
  let deletedCount = 0;

  const BATCH_SIZE = 100;
  for (let i = 0; i < orders.length; i += BATCH_SIZE) {
    const slice = orders.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/slit/picklists/sync",
      {
        method: "POST",
        body: JSON.stringify({
          orders: slice,
          deleteIds: [],
          silent: params.silent || i + BATCH_SIZE < orders.length,
        }),
      },
      30_000
    );
    upsertedCount += Number(res?.upsertedCount || 0);
  }

  if (deleteIds.length > 0) {
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/slit/picklists/sync",
      {
        method: "POST",
        body: JSON.stringify({ orders: [], deleteIds, silent: params.silent }),
      },
      30_000
    );
    deletedCount += Number(res?.deletedCount || 0);
  }

  return { upsertedCount, deletedCount };
}

export async function d1SlitDeletePickList(idOrOrderNo: string): Promise<void> {
  await d1FetchJson(
    `/api/d1/slit/picklists/${encodeURIComponent(idOrOrderNo)}`,
    { method: "DELETE" },
    15_000
  );
}

// SAP Master Chunks
export async function d1SlitFetchSap(): Promise<D1SlitSapChunk[]> {
  const res = await d1FetchJson<{ chunks: D1SlitSapChunk[] }>(
    "/api/d1/slit/sap",
    { method: "GET" },
    35_000
  );
  return Array.isArray(res?.chunks) ? res.chunks : [];
}

export async function d1SlitPutSapChunk(params: {
  chunkId: string;
  chunkIndex: number;
  totalChunks: number;
  totalItems: number;
  items: unknown[];
  updatedAt?: string;
}): Promise<void> {
  await d1FetchJson(
    `/api/d1/slit/sap/chunks/${encodeURIComponent(params.chunkId)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        chunkIndex: params.chunkIndex,
        totalChunks: params.totalChunks,
        totalItems: params.totalItems,
        items: params.items,
        updatedAt: params.updatedAt,
      }),
    },
    30_000
  );
}

export async function d1SlitFinalizeSapChunks(params: {
  keepIds: string[];
  totalItems: number;
  silent?: boolean;
}): Promise<void> {
  await d1FetchJson(
    "/api/d1/slit/sap/finalize",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
    20_000
  );
}

export async function d1SlitClearSap(): Promise<void> {
  await d1FetchJson("/api/d1/slit/sap", { method: "DELETE" }, 20_000);
}

// Configs (warehouse_space_state, machine_staging_state, blue_basket_3d_layout_v1, weight_ticket_sequence)
export async function d1SlitFetchConfigs(): Promise<D1SlitConfigDoc[]> {
  const res = await d1FetchJson<{ configs: D1SlitConfigDoc[] }>(
    "/api/d1/slit/configs",
    { method: "GET" },
    15_000
  );
  return Array.isArray(res?.configs) ? res.configs : [];
}

export async function d1SlitFetchConfig<T = Record<string, unknown>>(id: string): Promise<T | null> {
  const res = await d1FetchJson<{ config: T | null }>(
    `/api/d1/slit/configs/${encodeURIComponent(id)}`,
    { method: "GET" },
    15_000
  );
  return res?.config ?? null;
}

export async function d1SlitPutConfig<T = Record<string, unknown>>(
  id: string,
  data: Record<string, unknown>,
  options?: { merge?: boolean; silent?: boolean }
): Promise<T | null> {
  const res = await d1FetchJson<{ config: T | null }>(
    `/api/d1/slit/configs/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        data,
        merge: options?.merge !== false,
        silent: Boolean(options?.silent),
      }),
    },
    20_000
  );
  return res?.config ?? null;
}

// Equipment Items & Inspection Logs
export async function d1SlitFetchEquipmentItems<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ items: T[] }>(
    "/api/d1/slit/equipment/items",
    { method: "GET" },
    20_000
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function d1SlitSyncEquipmentItems<T extends object>(
  items: T[],
  options?: { silent?: boolean }
): Promise<number> {
  let saved = 0;
  const BATCH_SIZE = 150;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const slice = items.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number }>(
      "/api/d1/slit/equipment/items/sync",
      {
        method: "POST",
        body: JSON.stringify({
          items: slice,
          silent: options?.silent || i + BATCH_SIZE < items.length,
        }),
      },
      25_000
    );
    saved += Number(res?.upsertedCount || 0);
  }
  return saved;
}

export async function d1SlitDeleteEquipmentItem(id: string): Promise<void> {
  await d1FetchJson(
    `/api/d1/slit/equipment/items/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    15_000
  );
}

export async function d1SlitFetchEquipmentLogs<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ logs: T[] }>(
    "/api/d1/slit/equipment/logs",
    { method: "GET" },
    20_000
  );
  return Array.isArray(res?.logs) ? res.logs : [];
}

export async function d1SlitSyncEquipmentLogs<T extends object>(
  logs: T[],
  options?: { silent?: boolean }
): Promise<number> {
  let saved = 0;
  const BATCH_SIZE = 150;
  for (let i = 0; i < logs.length; i += BATCH_SIZE) {
    const slice = logs.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number }>(
      "/api/d1/slit/equipment/logs/sync",
      {
        method: "POST",
        body: JSON.stringify({
          logs: slice,
          silent: options?.silent || i + BATCH_SIZE < logs.length,
        }),
      },
      25_000
    );
    saved += Number(res?.upsertedCount || 0);
  }
  return saved;
}

export async function d1SlitRecordEquipmentInspection<E extends object, L extends object>(
  equipment: E,
  log: L
): Promise<void> {
  await d1FetchJson(
    "/api/d1/slit/equipment/inspect",
    {
      method: "POST",
      body: JSON.stringify({ equipment, log }),
    },
    20_000
  );
}

// Workforce Assignments
export async function d1SlitFetchWorkforce<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ items: T[] }>(
    "/api/d1/slit/workforce",
    { method: "GET" },
    20_000
  );
  return Array.isArray(res?.items) ? res.items : [];
}

export async function d1SlitSyncWorkforce<T extends object>(
  items: T[],
  options?: { silent?: boolean }
): Promise<number> {
  let saved = 0;
  const BATCH_SIZE = 150;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const slice = items.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number }>(
      "/api/d1/slit/workforce/sync",
      {
        method: "POST",
        body: JSON.stringify({
          items: slice,
          silent: options?.silent || i + BATCH_SIZE < items.length,
        }),
      },
      25_000
    );
    saved += Number(res?.upsertedCount || 0);
  }
  return saved;
}

export async function d1SlitDeleteWorkforce(id: string): Promise<void> {
  await d1FetchJson(
    `/api/d1/slit/workforce/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    15_000
  );
}

// ============================================================================
// STRICTLY READ-ONLY One-Way Copy from Firestore -> Cloudflare D1
// Never writes, modifies, or deletes any document in Firestore.
// ============================================================================
async function readDailyOrLegacyRecords(
  targetDb: Firestore,
  bucketCollection: string,
  legacyCollection: string
): Promise<Array<Record<string, unknown>>> {
  const bucketRows = await fetchDailyBucketsFromFirestore<
    { id: string; scanTimestamp?: string } & Record<string, unknown>
  >({
    db: targetDb,
    collectionName: bucketCollection,
    getDateYmd: (r) => String(r.scanTimestamp || "").slice(0, 10),
  }).catch(() => []);

  if (bucketRows.length > 0) {
    return bucketRows;
  }

  const legacySnap = await getDocs(collection(targetDb, legacyCollection)).catch(() => null);
  if (!legacySnap || legacySnap.empty) return [];
  return legacySnap.docs.map(
    (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>
  );
}

export async function copyFirestoreSlitToD1ReadOnly(options?: {
  onProgress?: (msg: string) => void;
}): Promise<D1SlitCopySummary> {
  const report = (msg: string) => options?.onProgress?.(msg);
  const summary: D1SlitCopySummary = {
    inbound: 0,
    outbound: 0,
    pickLists: 0,
    sapChunks: 0,
    sapItems: 0,
    configs: 0,
    equipmentItems: 0,
    equipmentLogs: 0,
    workforce: 0,
    sourceDb: "current",
  };

  report("กำลังเตรียมตารางข้อมูลเหล็กสลิต / ฟิล์ม ใน Cloudflare D1...");
  await d1FetchJson("/api/d1/slit/init", { method: "POST" }, 30_000);

  // Check current Remix DB first; fall back to original source DB (strictly read-only) if empty
  let sourceDb: Firestore = dbSlit;
  let inboundDocs = await readDailyOrLegacyRecords(
    dbSlit,
    INBOUND_BUCKETS_COLLECTION,
    INBOUND_COLLECTION
  );
  let hasAnyCurrentData = inboundDocs.length > 0;

  if (!hasAnyCurrentData) {
    const [curPick, curSap, curCfg, curEq, curWf] = await Promise.all([
      getDocs(collection(dbSlit, PICKLIST_COLLECTION)).catch(() => null),
      getDocs(collection(dbSlit, SAP_CHUNKS_COLLECTION)).catch(() => null),
      getDocs(collection(dbSlit, SPACE_CONFIG_COLLECTION)).catch(() => null),
      getDocs(collection(dbSlit, EQUIPMENT_ITEMS_COLLECTION)).catch(() => null),
      getDocs(collection(dbSlit, WORKFORCE_COLLECTION)).catch(() => null),
    ]);
    hasAnyCurrentData = Boolean(
      (curPick && !curPick.empty) ||
        (curSap && !curSap.empty) ||
        (curCfg && !curCfg.empty) ||
        (curEq && !curEq.empty) ||
        (curWf && !curWf.empty)
    );
  }

  if (!hasAnyCurrentData) {
    report("ไม่พบข้อมูลเหล็กสลิตในฐานข้อมูลชุด Remix — กำลังอ่านข้อมูลเดิม (อ่านอย่างเดียว)...");
    const origDb = getOriginalReadOnlyDb();
    inboundDocs = await readDailyOrLegacyRecords(
      origDb,
      INBOUND_BUCKETS_COLLECTION,
      INBOUND_COLLECTION
    );
    sourceDb = origDb;
    summary.sourceDb = "original";
  }

  // 1. Inbound records
  if (inboundDocs.length > 0) {
    report(`กำลังคัดลอกรายการรับเข้า (${inboundDocs.length.toLocaleString()} รายการ)...`);
    const res = await d1SlitSyncInbound({ upserts: inboundDocs, silent: true });
    summary.inbound = res.upsertedCount;
  }

  // 2. Outbound records
  report("กำลังคัดลอกรายการเบิกจ่าย...");
  const outboundDocs = await readDailyOrLegacyRecords(
    sourceDb,
    OUTBOUND_BUCKETS_COLLECTION,
    OUTBOUND_COLLECTION
  );
  if (outboundDocs.length > 0) {
    const res = await d1SlitSyncOutbound({ upserts: outboundDocs, silent: true });
    summary.outbound = res.upsertedCount;
  }

  // 3. Pick lists
  report("กำลังคัดลอกใบเตรียมเบิก (Pick Lists)...");
  const pickSnap = await getDocs(collection(sourceDb, PICKLIST_COLLECTION)).catch(() => null);
  if (pickSnap && !pickSnap.empty) {
    const orders: Array<Record<string, unknown>> = pickSnap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>
    );
    const res = await d1SlitSyncPickLists({ orders, silent: true });
    summary.pickLists = res.upsertedCount;
  }

  // 4. SAP Master chunks
  report("กำลังคัดลอกข้อมูล SAP Master เหล็กสลิต / ฟิล์ม...");
  const sapSnap = await getDocs(collection(sourceDb, SAP_CHUNKS_COLLECTION)).catch(() => null);
  if (sapSnap && !sapSnap.empty) {
    const sapDocs = sapSnap.docs
      .map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))
      .filter((docItem) => Array.isArray(docItem.data.items))
      .sort((a, b) => (Number(a.data.chunkIndex) || 0) - (Number(b.data.chunkIndex) || 0));

    const keepIds: string[] = [];
    for (let i = 0; i < sapDocs.length; i++) {
      const item = sapDocs[i];
      const itemsArr = item.data.items as unknown[];
      await d1SlitPutSapChunk({
        chunkId: item.id,
        chunkIndex: Number(item.data.chunkIndex ?? i),
        totalChunks: Number(item.data.totalChunks ?? sapDocs.length),
        totalItems: Number(item.data.totalItems ?? 0),
        items: itemsArr,
        updatedAt: typeof item.data.updatedAt === "string" ? item.data.updatedAt : undefined,
      });
      keepIds.push(item.id);
      summary.sapChunks += 1;
      summary.sapItems += itemsArr.length;
    }

    await d1SlitFinalizeSapChunks({ keepIds, totalItems: summary.sapItems, silent: true });
  }

  // 5. Space configs (warehouse_space_state, machine_staging_state, blue_basket_3d_layout_v1, weight_ticket_sequence)
  report("กำลังคัดลอกการตั้งค่าผังคลัง / ตะกร้า 3D / ลำดับใบชั่ง...");
  const cfgSnap = await getDocs(collection(sourceDb, SPACE_CONFIG_COLLECTION)).catch(() => null);
  if (cfgSnap && !cfgSnap.empty) {
    for (const d of cfgSnap.docs) {
      await d1SlitPutConfig(d.id, d.data() as Record<string, unknown>, {
        merge: false,
        silent: true,
      });
      summary.configs += 1;
    }
  }

  // 6. Equipment items & logs
  report("กำลังคัดลอกรายการตรวจสอบอุปกรณ์...");
  const eqItemsSnap = await getDocs(collection(sourceDb, EQUIPMENT_ITEMS_COLLECTION)).catch(
    () => null
  );
  if (eqItemsSnap && !eqItemsSnap.empty) {
    const items: Array<Record<string, unknown>> = eqItemsSnap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>
    );
    summary.equipmentItems = await d1SlitSyncEquipmentItems(items, { silent: true });
  }

  const eqLogsSnap = await getDocs(collection(sourceDb, EQUIPMENT_LOGS_COLLECTION)).catch(
    () => null
  );
  if (eqLogsSnap && !eqLogsSnap.empty) {
    const logs: Array<Record<string, unknown>> = eqLogsSnap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>
    );
    summary.equipmentLogs = await d1SlitSyncEquipmentLogs(logs, { silent: true });
  }

  // 7. Slit Workforce Assignments
  report("กำลังคัดลอกตารางกำลังพลแผนกสลิต...");
  const wfSnap = await getDocs(collection(sourceDb, WORKFORCE_COLLECTION)).catch(() => null);
  if (wfSnap && !wfSnap.empty) {
    const items: Array<Record<string, unknown>> = wfSnap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>
    );
    summary.workforce = await d1SlitSyncWorkforce(items, { silent: true });
  }

  return summary;
}
