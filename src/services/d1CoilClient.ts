/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side adapter for Cloudflare D1 Steel Coil API routes (/api/d1/coil/*).
 * Includes safe ONE-WAY read-only copy from existing Firestore Steel Coil collections into D1
 * (never writes to, modifies, or deletes any document in Firestore).
 */

import { collection, getDocs, type Firestore } from "firebase/firestore";
import { dbCoil } from "./firebase";
import { d1FetchJson, getOriginalReadOnlyDb } from "./d1AdminClient";
import {
  fetchDailyBucketsFromFirestore,
  fetchStockChunksFromFirestore,
} from "./warehouseChunkStore";

const COIL_STOCK_COLLECTION = "coil_stock";
const COIL_STOCK_CHUNKS_COLLECTION = "coil_stock_chunks";
const COIL_TRANSACTIONS_COLLECTION = "coil_transactions";
const COIL_TX_BUCKETS_COLLECTION = "coil_tx_buckets";
const COIL_STAGING_COLLECTION = "coil_staging";
const COIL_LAYOUTS_COLLECTION = "coil_layouts";
const COIL_SAP_CHUNKS_COLLECTION = "coil_sap_chunks";
const COIL_INBOUND_PLANS_COLLECTION = "coil_inbound_plans";

export interface D1CoilStatusResponse {
  configured: boolean;
  connected: boolean;
  tablesReady: boolean;
  counts?: {
    stock: number;
    transactions: number;
    staging: number;
    layouts: number;
    sapChunks: number;
    sapItems: number;
    inboundPlans: number;
  };
  error?: string;
}

export interface D1CoilLayoutDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface D1CoilCopySummary {
  stock: number;
  transactions: number;
  staging: number;
  layouts: number;
  sapChunks: number;
  sapItems: number;
  inboundPlans: number;
  sourceDb: "current" | "original";
}

export interface D1CoilClearResult {
  deletedCounts: {
    stock: number;
    transactions: number;
    staging: number;
    sapChunks: number;
  };
  totalDeleted: number;
  errors: string[];
}

// ============================================================================
// Typed Cloudflare D1 Steel Coil API Helpers
// ============================================================================
export async function d1CoilGetStatus(): Promise<D1CoilStatusResponse> {
  return d1FetchJson<D1CoilStatusResponse>("/api/d1/coil/status", { method: "GET" }, 10_000);
}

export async function d1CoilFetchStock<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ records: T[] }>("/api/d1/coil/stock", { method: "GET" }, 25_000);
  return Array.isArray(res?.records) ? res.records : [];
}

export async function d1CoilSyncStock<T extends object>(params: {
  upserts?: T[];
  deleteIds?: string[];
  silent?: boolean;
}): Promise<{ upsertedCount: number; deletedCount: number }> {
  const upserts = params.upserts || [];
  const deleteIds = params.deleteIds || [];
  let upsertedCount = 0;
  let deletedCount = 0;

  const BATCH_SIZE = 150;
  for (let i = 0; i < upserts.length; i += BATCH_SIZE) {
    const slice = upserts.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/coil/stock/sync",
      {
        method: "POST",
        body: JSON.stringify({
          upserts: slice,
          deleteIds: [],
          silent: params.silent || i + BATCH_SIZE < upserts.length,
        }),
      },
      30_000
    );
    upsertedCount += Number(res?.upsertedCount || 0);
  }

  for (let i = 0; i < deleteIds.length; i += BATCH_SIZE) {
    const slice = deleteIds.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/coil/stock/sync",
      {
        method: "POST",
        body: JSON.stringify({
          upserts: [],
          deleteIds: slice,
          silent: params.silent || i + BATCH_SIZE < deleteIds.length,
        }),
      },
      30_000
    );
    deletedCount += Number(res?.deletedCount || 0);
  }

  return { upsertedCount, deletedCount };
}

export async function d1CoilPruneStock(params: {
  keepIds: string[];
  silent?: boolean;
}): Promise<number> {
  const res = await d1FetchJson<{ deletedCount: number }>(
    "/api/d1/coil/stock/prune",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
    30_000
  );
  return Number(res?.deletedCount || 0);
}

export async function d1CoilDeleteStock(id: string): Promise<void> {
  await d1FetchJson(`/api/d1/coil/stock/${encodeURIComponent(id)}`, { method: "DELETE" }, 15_000);
}

export async function d1CoilFetchTransactions<T = Record<string, unknown>>(params?: {
  days?: number;
  startDate?: string;
  endDate?: string;
  all?: boolean;
}): Promise<T[]> {
  let qs = `?days=${encodeURIComponent(String(params?.days ?? 14))}`;
  if (params?.all) {
    qs = "?all=1";
  } else if (params?.startDate && params?.endDate) {
    qs = `?startDate=${encodeURIComponent(params.startDate)}&endDate=${encodeURIComponent(params.endDate)}`;
  } else if (params?.startDate) {
    qs = `?startDate=${encodeURIComponent(params.startDate)}`;
  }
  const res = await d1FetchJson<{ records: T[] }>(
    `/api/d1/coil/transactions${qs}`,
    { method: "GET" },
    25_000
  );
  return Array.isArray(res?.records) ? res.records : [];
}

export async function d1CoilSyncTransactions<T extends object>(
  upserts: T[],
  options?: { silent?: boolean }
): Promise<number> {
  if (upserts.length === 0) return 0;
  let total = 0;
  const BATCH_SIZE = 150;
  for (let i = 0; i < upserts.length; i += BATCH_SIZE) {
    const slice = upserts.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number }>(
      "/api/d1/coil/transactions/sync",
      {
        method: "POST",
        body: JSON.stringify({
          upserts: slice,
          silent: options?.silent || i + BATCH_SIZE < upserts.length,
        }),
      },
      30_000
    );
    total += Number(res?.upsertedCount || 0);
  }
  return total;
}

export async function d1CoilFetchStaging<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ orders: T[] }>("/api/d1/coil/staging", { method: "GET" }, 20_000);
  return Array.isArray(res?.orders) ? res.orders : [];
}

export async function d1CoilPutStaging<T extends object>(id: string, order: T): Promise<void> {
  await d1FetchJson(
    `/api/d1/coil/staging/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(order),
    },
    20_000
  );
}

export async function d1CoilSyncStaging<T extends object>(params: {
  mode: "merge" | "replace";
  orders: T[];
  deleteIds?: string[];
  silent?: boolean;
}): Promise<{ upsertedCount: number; deletedCount: number }> {
  const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
    "/api/d1/coil/staging/sync",
    {
      method: "POST",
      body: JSON.stringify({
        mode: params.mode,
        orders: params.orders,
        deleteIds: params.deleteIds || [],
        silent: params.silent,
      }),
    },
    30_000
  );
  return {
    upsertedCount: Number(res?.upsertedCount || 0),
    deletedCount: Number(res?.deletedCount || 0),
  };
}

export async function d1CoilDeleteStaging(id: string): Promise<void> {
  await d1FetchJson(`/api/d1/coil/staging/${encodeURIComponent(id)}`, { method: "DELETE" }, 15_000);
}

export async function d1CoilFetchLayouts(): Promise<D1CoilLayoutDoc[]> {
  const res = await d1FetchJson<{ docs: D1CoilLayoutDoc[] }>(
    "/api/d1/coil/layouts",
    { method: "GET" },
    15_000
  );
  return Array.isArray(res?.docs) ? res.docs : [];
}

export async function d1CoilPutLayout(
  id: string,
  data: Record<string, unknown>,
  options?: { silent?: boolean }
): Promise<void> {
  const qs = options?.silent ? "?silent=1" : "";
  await d1FetchJson(
    `/api/d1/coil/layouts/${encodeURIComponent(id)}${qs}`,
    {
      method: "PUT",
      body: JSON.stringify(data),
    },
    20_000
  );
}

export async function d1CoilFetchSap<T = Record<string, unknown>>(): Promise<{
  items: T[];
  chunkCount: number;
}> {
  const res = await d1FetchJson<{ items: T[]; chunkCount: number }>(
    "/api/d1/coil/sap",
    { method: "GET" },
    30_000
  );
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    chunkCount: Number(res?.chunkCount || 0),
  };
}

export async function d1CoilPutSapChunk(params: {
  chunkId: string;
  chunkIndex: number;
  totalChunks: number;
  totalItems: number;
  items: unknown[];
  updatedAt?: string;
}): Promise<void> {
  await d1FetchJson(
    `/api/d1/coil/sap/chunks/${encodeURIComponent(params.chunkId)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        chunkIndex: params.chunkIndex,
        totalChunks: params.totalChunks,
        totalItems: params.totalItems,
        items: params.items,
        updatedAt: params.updatedAt || new Date().toISOString(),
      }),
    },
    30_000
  );
}

export async function d1CoilFinalizeSapChunks(params: {
  keepIds: string[];
  totalItems: number;
  silent?: boolean;
}): Promise<void> {
  await d1FetchJson(
    "/api/d1/coil/sap/finalize",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
    20_000
  );
}

export async function d1CoilClearSap(): Promise<void> {
  await d1FetchJson("/api/d1/coil/sap", { method: "DELETE" }, 20_000);
}

export async function d1CoilFetchInboundPlans<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ docs: T[] }>(
    "/api/d1/coil/inbound-plans",
    { method: "GET" },
    25_000
  );
  return Array.isArray(res?.docs) ? res.docs : [];
}

export async function d1CoilSyncInboundPlans<T extends object>(params: {
  docs: T[];
  replaceAll?: boolean;
  silent?: boolean;
}): Promise<{ savedDocs: number; deletedDocs: number }> {
  const res = await d1FetchJson<{ savedDocs: number; deletedDocs: number }>(
    "/api/d1/coil/inbound-plans/sync",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
    30_000
  );
  return {
    savedDocs: Number(res?.savedDocs || 0),
    deletedDocs: Number(res?.deletedDocs || 0),
  };
}

export async function d1CoilClearAll(options?: {
  includeSapChunks?: boolean;
}): Promise<D1CoilClearResult> {
  const res = await d1FetchJson<{
    deletedCounts: D1CoilClearResult["deletedCounts"];
    totalDeleted: number;
  }>(
    "/api/d1/coil/clear",
    {
      method: "POST",
      body: JSON.stringify({ includeSapChunks: Boolean(options?.includeSapChunks) }),
    },
    30_000
  );
  return {
    deletedCounts: res?.deletedCounts || {
      stock: 0,
      transactions: 0,
      staging: 0,
      sapChunks: 0,
    },
    totalDeleted: Number(res?.totalDeleted || 0),
    errors: [],
  };
}

// ============================================================================
// Safe ONE-WAY Read-Only Copy from Firebase Firestore -> Cloudflare D1
// ============================================================================
async function readCoilStockDocsFromDb(
  targetDb: Firestore
): Promise<Array<{ id: string } & Record<string, unknown>>> {
  const chunked = await fetchStockChunksFromFirestore<{ id: string } & Record<string, unknown>>({
    db: targetDb,
    collectionName: COIL_STOCK_CHUNKS_COLLECTION,
  }).catch(() => []);
  if (chunked.length > 0) return chunked;

  const legacySnap = await getDocs(collection(targetDb, COIL_STOCK_COLLECTION)).catch(() => null);
  if (!legacySnap || legacySnap.empty) return [];
  return legacySnap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }));
}

export async function copyFirestoreCoilToD1ReadOnly(options?: {
  onProgress?: (msg: string) => void;
}): Promise<D1CoilCopySummary> {
  const report = (msg: string) => options?.onProgress?.(msg);
  const summary: D1CoilCopySummary = {
    stock: 0,
    transactions: 0,
    staging: 0,
    layouts: 0,
    sapChunks: 0,
    sapItems: 0,
    inboundPlans: 0,
    sourceDb: "current",
  };

  report("กำลังเตรียมตารางข้อมูลเหล็กม้วนใน Cloudflare D1...");
  await d1FetchJson("/api/d1/coil/init", { method: "POST" }, 30_000);

  // Check current Remix DB first; fall back to original source DB (strictly read-only) if empty
  let sourceDb: Firestore = dbCoil;
  let stockDocs = await readCoilStockDocsFromDb(dbCoil);
  let hasAnyCurrentData = stockDocs.length > 0;

  if (!hasAnyCurrentData) {
    const [curStaging, curLayouts, curSap, curInbound] = await Promise.all([
      getDocs(collection(dbCoil, COIL_STAGING_COLLECTION)).catch(() => null),
      getDocs(collection(dbCoil, COIL_LAYOUTS_COLLECTION)).catch(() => null),
      getDocs(collection(dbCoil, COIL_SAP_CHUNKS_COLLECTION)).catch(() => null),
      getDocs(collection(dbCoil, COIL_INBOUND_PLANS_COLLECTION)).catch(() => null),
    ]);
    hasAnyCurrentData = Boolean(
      (curStaging && !curStaging.empty) ||
        (curLayouts && !curLayouts.empty) ||
        (curSap && !curSap.empty) ||
        (curInbound && !curInbound.empty)
    );
  }

  if (!hasAnyCurrentData) {
    report("ไม่พบข้อมูลเหล็กม้วนในฐานข้อมูลชุด Remix — กำลังอ่านข้อมูลเดิม (อ่านอย่างเดียว)...");
    const origDb = getOriginalReadOnlyDb();
    stockDocs = await readCoilStockDocsFromDb(origDb);
    sourceDb = origDb;
    summary.sourceDb = "original";
  }

  // 1. Stock records
  if (stockDocs.length > 0) {
    report(`กำลังคัดลอกสต๊อกเหล็กม้วน (${stockDocs.length.toLocaleString()} รายการ)...`);
    const res = await d1CoilSyncStock({ upserts: stockDocs, deleteIds: [], silent: true });
    summary.stock = res.upsertedCount;
  }

  // 2. Transactions (daily buckets last 180 days, or legacy coil_transactions fallback)
  report("กำลังคัดลอกประวัติรับเข้า/เตรียมเบิก/จ่ายออก/ย้ายช่องเหล็กม้วน...");
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 180);
  const startDate = `${cutoffDate.getFullYear()}-${String(cutoffDate.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(cutoffDate.getDate()).padStart(2, "0")}`;

  let txDocs = await fetchDailyBucketsFromFirestore<
    { id: string; dateYmd?: string; timestamp?: string } & Record<string, unknown>
  >({
    db: sourceDb,
    collectionName: COIL_TX_BUCKETS_COLLECTION,
    startDate,
    getDateYmd: (r) => String(r.dateYmd || r.timestamp || ""),
  }).catch(() => []);

  if (txDocs.length === 0) {
    const legacyTxSnap = await getDocs(collection(sourceDb, COIL_TRANSACTIONS_COLLECTION)).catch(
      () => null
    );
    if (legacyTxSnap && !legacyTxSnap.empty) {
      txDocs = legacyTxSnap.docs.map((d) => ({
        ...(d.data() as Record<string, unknown>),
        id: d.id,
      }));
    }
  }
  if (txDocs.length > 0) {
    summary.transactions = await d1CoilSyncTransactions(txDocs, { silent: true });
  }

  // 3. Staging orders
  report("กำลังคัดลอกใบเตรียมเบิก (Staging Orders)...");
  const stagingSnap = await getDocs(collection(sourceDb, COIL_STAGING_COLLECTION)).catch(() => null);
  if (stagingSnap && !stagingSnap.empty) {
    const stagingOrders: Array<Record<string, unknown>> = stagingSnap.docs
      .map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>)
      .filter((o) => String(o.orderNo || "").trim().length > 0);
    const BATCH = 150;
    for (let i = 0; i < stagingOrders.length; i += BATCH) {
      const slice = stagingOrders.slice(i, i + BATCH);
      const res = await d1CoilSyncStaging({ mode: "merge", orders: slice, silent: true });
      summary.staging += res.upsertedCount;
    }
  }

  // 4. Layouts + Machine Config
  report("กำลังคัดลอกผังคลังและรายชื่อเครื่องจักร...");
  const layoutSnap = await getDocs(collection(sourceDb, COIL_LAYOUTS_COLLECTION)).catch(() => null);
  if (layoutSnap && !layoutSnap.empty) {
    for (const d of layoutSnap.docs) {
      await d1CoilPutLayout(d.id, d.data() as Record<string, unknown>, { silent: true });
      summary.layouts += 1;
    }
  }

  // 5. SAP Master Chunks
  report("กำลังคัดลอกข้อมูล SAP Master เหล็กม้วน...");
  const sapSnap = await getDocs(collection(sourceDb, COIL_SAP_CHUNKS_COLLECTION)).catch(() => null);
  if (sapSnap && !sapSnap.empty) {
    const sapDocs = sapSnap.docs
      .map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))
      .filter((docItem) => Array.isArray(docItem.data.items))
      .sort((a, b) => (Number(a.data.chunkIndex) || 0) - (Number(b.data.chunkIndex) || 0));

    const keepIds: string[] = [];
    for (let i = 0; i < sapDocs.length; i++) {
      const item = sapDocs[i];
      const itemsArr = item.data.items as unknown[];
      await d1CoilPutSapChunk({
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

    await d1CoilFinalizeSapChunks({ keepIds, totalItems: summary.sapItems, silent: true });
  }

  // 6. Inbound Plans (ZMMR010 date shards)
  report("กำลังคัดลอกแผนรับเข้า (Inbound Plans)...");
  const inboundSnap = await getDocs(collection(sourceDb, COIL_INBOUND_PLANS_COLLECTION)).catch(
    () => null
  );
  if (inboundSnap && !inboundSnap.empty) {
    const docs = inboundSnap.docs.map(
      (d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>
    );
    const BATCH = 50;
    for (let i = 0; i < docs.length; i += BATCH) {
      const slice = docs.slice(i, i + BATCH);
      const res = await d1CoilSyncInboundPlans({ docs: slice, replaceAll: false, silent: true });
      summary.inboundPlans += res.savedDocs;
    }
  }

  return summary;
}
