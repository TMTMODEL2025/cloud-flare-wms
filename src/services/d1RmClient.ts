/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side adapter for Cloudflare D1 RM Steel Sheet API routes (/api/d1/rm/*).
 * Includes safe ONE-WAY read-only copy from existing Firestore RM collections into D1
 * (never writes to, modifies, or deletes any document in Firestore).
 */

import { collection, getDocs, type Firestore } from "firebase/firestore";
import { dbRm } from "./firebase";
import { d1FetchJson, getOriginalReadOnlyDb } from "./d1AdminClient";
import {
  fetchDailyBucketsFromFirestore,
  fetchStockChunksFromFirestore,
} from "./warehouseChunkStore";

const RM_STOCK_COLLECTION = "rm_stock";
const RM_STOCK_CHUNKS_COLLECTION = "rm_stock_chunks";
const RM_TRANSACTIONS_COLLECTION = "rm_transactions";
const RM_TX_BUCKETS_COLLECTION = "rm_tx_buckets";
const RM_STAGING_COLLECTION = "rm_staging";
const RM_LAYOUTS_COLLECTION = "rm_layouts";
const RM_SAP_CHUNKS_COLLECTION = "rm_sap_chunks";

export interface D1RmStatusResponse {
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
  };
  error?: string;
}

export interface D1RmLayoutDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface D1RmCopySummary {
  stock: number;
  transactions: number;
  staging: number;
  layouts: number;
  sapChunks: number;
  sapItems: number;
  sourceDb: "current" | "original";
}

// ============================================================================
// Typed Cloudflare D1 RM API Helpers
// ============================================================================
export async function d1RmGetStatus(): Promise<D1RmStatusResponse> {
  return d1FetchJson<D1RmStatusResponse>("/api/d1/rm/status", { method: "GET" }, 10_000);
}

export async function d1RmFetchStock<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ records: T[] }>("/api/d1/rm/stock", { method: "GET" }, 20_000);
  return Array.isArray(res?.records) ? res.records : [];
}

export async function d1RmSyncStock<T extends object>(params: {
  upserts?: T[];
  deleteIds?: string[];
  silent?: boolean;
}): Promise<{ upsertedCount: number; deletedCount: number }> {
  const upserts = params.upserts || [];
  const deleteIds = params.deleteIds || [];
  let upsertedCount = 0;
  let deletedCount = 0;

  // Send in bounded batches so payload & D1 request times stay fast and reliable
  const BATCH_SIZE = 150;
  for (let i = 0; i < upserts.length; i += BATCH_SIZE) {
    const slice = upserts.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
      "/api/d1/rm/stock/sync",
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
      "/api/d1/rm/stock/sync",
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

export async function d1RmDeleteStock(id: string): Promise<void> {
  await d1FetchJson(`/api/d1/rm/stock/${encodeURIComponent(id)}`, { method: "DELETE" }, 15_000);
}

export async function d1RmFetchTransactions<T = Record<string, unknown>>(params?: {
  days?: number;
  all?: boolean;
}): Promise<T[]> {
  const qs = params?.all
    ? "?all=1"
    : `?days=${encodeURIComponent(String(params?.days ?? 14))}`;
  const res = await d1FetchJson<{ records: T[] }>(
    `/api/d1/rm/transactions${qs}`,
    { method: "GET" },
    20_000
  );
  return Array.isArray(res?.records) ? res.records : [];
}

export async function d1RmSyncTransactions<T extends object>(
  upserts: T[],
  options?: { silent?: boolean }
): Promise<number> {
  if (upserts.length === 0) return 0;
  let total = 0;
  const BATCH_SIZE = 150;
  for (let i = 0; i < upserts.length; i += BATCH_SIZE) {
    const slice = upserts.slice(i, i + BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number }>(
      "/api/d1/rm/transactions/sync",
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

export async function d1RmFetchStaging<T = Record<string, unknown>>(): Promise<T[]> {
  const res = await d1FetchJson<{ orders: T[] }>("/api/d1/rm/staging", { method: "GET" }, 20_000);
  return Array.isArray(res?.orders) ? res.orders : [];
}

export async function d1RmPutStaging<T extends object>(id: string, order: T): Promise<void> {
  await d1FetchJson(
    `/api/d1/rm/staging/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(order),
    },
    20_000
  );
}

export async function d1RmSyncStaging<T extends object>(params: {
  mode: "merge" | "replace";
  orders: T[];
  deleteIds?: string[];
  silent?: boolean;
}): Promise<{ upsertedCount: number; deletedCount: number }> {
  const res = await d1FetchJson<{ upsertedCount: number; deletedCount: number }>(
    "/api/d1/rm/staging/sync",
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

export async function d1RmDeleteStaging(id: string): Promise<void> {
  await d1FetchJson(`/api/d1/rm/staging/${encodeURIComponent(id)}`, { method: "DELETE" }, 15_000);
}

export async function d1RmClearStaging(): Promise<void> {
  await d1FetchJson("/api/d1/rm/staging", { method: "DELETE" }, 20_000);
}

export async function d1RmFetchLayouts(): Promise<D1RmLayoutDoc[]> {
  const res = await d1FetchJson<{ docs: D1RmLayoutDoc[] }>(
    "/api/d1/rm/layouts",
    { method: "GET" },
    15_000
  );
  return Array.isArray(res?.docs) ? res.docs : [];
}

export async function d1RmPutLayout(
  id: string,
  data: Record<string, unknown>,
  options?: { silent?: boolean }
): Promise<void> {
  const qs = options?.silent ? "?silent=1" : "";
  await d1FetchJson(
    `/api/d1/rm/layouts/${encodeURIComponent(id)}${qs}`,
    {
      method: "PUT",
      body: JSON.stringify(data),
    },
    20_000
  );
}

export async function d1RmFetchSap<T = Record<string, unknown>>(): Promise<{
  items: T[];
  chunkCount: number;
}> {
  const res = await d1FetchJson<{ items: T[]; chunkCount: number }>(
    "/api/d1/rm/sap",
    { method: "GET" },
    30_000
  );
  return {
    items: Array.isArray(res?.items) ? res.items : [],
    chunkCount: Number(res?.chunkCount || 0),
  };
}

export async function d1RmPutSapChunk(params: {
  chunkId: string;
  chunkIndex: number;
  totalChunks: number;
  totalItems: number;
  items: unknown[];
  updatedAt?: string;
}): Promise<void> {
  await d1FetchJson(
    `/api/d1/rm/sap/chunks/${encodeURIComponent(params.chunkId)}`,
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

export async function d1RmFinalizeSapChunks(params: {
  keepIds: string[];
  totalItems: number;
  silent?: boolean;
}): Promise<void> {
  await d1FetchJson(
    "/api/d1/rm/sap/finalize",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
    20_000
  );
}

export async function d1RmClearSap(): Promise<void> {
  await d1FetchJson("/api/d1/rm/sap", { method: "DELETE" }, 20_000);
}

// ============================================================================
// Safe ONE-WAY Read-Only Copy from Firebase Firestore -> Cloudflare D1
// ============================================================================
async function readStockDocsFromDb(
  targetDb: Firestore
): Promise<Array<{ id: string } & Record<string, unknown>>> {
  const chunked = await fetchStockChunksFromFirestore<{ id: string } & Record<string, unknown>>({
    db: targetDb,
    collectionName: RM_STOCK_CHUNKS_COLLECTION,
  }).catch(() => []);
  if (chunked.length > 0) return chunked;

  const legacySnap = await getDocs(collection(targetDb, RM_STOCK_COLLECTION)).catch(() => null);
  if (!legacySnap || legacySnap.empty) return [];
  return legacySnap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }));
}

export async function copyFirestoreRmToD1ReadOnly(options?: {
  onProgress?: (msg: string) => void;
}): Promise<D1RmCopySummary> {
  const report = (msg: string) => options?.onProgress?.(msg);
  const summary: D1RmCopySummary = {
    stock: 0,
    transactions: 0,
    staging: 0,
    layouts: 0,
    sapChunks: 0,
    sapItems: 0,
    sourceDb: "current",
  };

  report("กำลังเตรียมตารางข้อมูล RM ใน Cloudflare D1...");
  await d1FetchJson("/api/d1/rm/init", { method: "POST" }, 30_000);

  // Check current Remix DB first; fall back to original source DB (strictly read-only) if empty
  let sourceDb: Firestore = dbRm;
  let stockDocs = await readStockDocsFromDb(dbRm);
  let hasAnyCurrentData = stockDocs.length > 0;

  if (!hasAnyCurrentData) {
    const [curStaging, curLayouts, curSap] = await Promise.all([
      getDocs(collection(dbRm, RM_STAGING_COLLECTION)).catch(() => null),
      getDocs(collection(dbRm, RM_LAYOUTS_COLLECTION)).catch(() => null),
      getDocs(collection(dbRm, RM_SAP_CHUNKS_COLLECTION)).catch(() => null),
    ]);
    hasAnyCurrentData = Boolean(
      (curStaging && !curStaging.empty) ||
        (curLayouts && !curLayouts.empty) ||
        (curSap && !curSap.empty)
    );
  }

  if (!hasAnyCurrentData) {
    report("ไม่พบข้อมูล RM ในฐานข้อมูลชุด Remix — กำลังอ่านข้อมูลเดิม (อ่านอย่างเดียว)...");
    const origDb = getOriginalReadOnlyDb();
    const origStock = await readStockDocsFromDb(origDb);
    sourceDb = origDb;
    stockDocs = origStock;
    summary.sourceDb = "original";
  }

  // 1. Stock records
  if (stockDocs.length > 0) {
    report(`กำลังคัดลอกสต๊อกเหล็กแผ่น RM (${stockDocs.length.toLocaleString()} รายการ)...`);
    const res = await d1RmSyncStock({ upserts: stockDocs, deleteIds: [], silent: true });
    summary.stock = res.upsertedCount;
  }

  // 2. Transactions (buckets over last 180 days, or legacy rm_transactions fallback)
  report("กำลังคัดลอกประวัติรับเข้า/จ่ายออก/ย้ายช่อง RM...");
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
    collectionName: RM_TX_BUCKETS_COLLECTION,
    startDate,
    getDateYmd: (r) => String(r.dateYmd || r.timestamp || ""),
  }).catch(() => []);

  if (txDocs.length === 0) {
    const legacyTxSnap = await getDocs(collection(sourceDb, RM_TRANSACTIONS_COLLECTION)).catch(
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
    summary.transactions = await d1RmSyncTransactions(txDocs, { silent: true });
  }

  // 3. Staging orders
  report("กำลังคัดลอกแผนจัดเตรียมจ่าย (Staging Orders)...");
  const stagingSnap = await getDocs(collection(sourceDb, RM_STAGING_COLLECTION)).catch(() => null);
  if (stagingSnap && !stagingSnap.empty) {
    const stagingOrders: Array<Record<string, unknown>> = stagingSnap.docs
      .map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }) as Record<string, unknown>)
      .filter((o) => String(o.orderNo || "").trim().length > 0);
    const BATCH = 150;
    for (let i = 0; i < stagingOrders.length; i += BATCH) {
      const slice = stagingOrders.slice(i, i + BATCH);
      const res = await d1RmSyncStaging({ mode: "merge", orders: slice, silent: true });
      summary.staging += res.upsertedCount;
    }
  }

  // 4. Layouts + Machines + FAC03 slot configs
  report("กำลังคัดลอกผังคลัง รายชื่อเครื่องจักร และตำแหน่งช่อง FAC03...");
  const layoutSnap = await getDocs(collection(sourceDb, RM_LAYOUTS_COLLECTION)).catch(() => null);
  if (layoutSnap && !layoutSnap.empty) {
    for (const d of layoutSnap.docs) {
      await d1RmPutLayout(d.id, d.data() as Record<string, unknown>, { silent: true });
      summary.layouts += 1;
    }
  }

  // 5. SAP Master Chunks
  report("กำลังคัดลอกข้อมูล SAP Master RM...");
  const sapSnap = await getDocs(collection(sourceDb, RM_SAP_CHUNKS_COLLECTION)).catch(() => null);
  if (sapSnap && !sapSnap.empty) {
    const sapDocs = sapSnap.docs
      .map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))
      .filter((docItem) => Array.isArray(docItem.data.items))
      .sort((a, b) => (Number(a.data.chunkIndex) || 0) - (Number(b.data.chunkIndex) || 0));

    const keepIds: string[] = [];
    for (let i = 0; i < sapDocs.length; i++) {
      const item = sapDocs[i];
      const itemsArr = item.data.items as unknown[];
      await d1RmPutSapChunk({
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

    await d1RmFinalizeSapChunks({ keepIds, totalItems: summary.sapItems, silent: true });
  }

  return summary;
}
