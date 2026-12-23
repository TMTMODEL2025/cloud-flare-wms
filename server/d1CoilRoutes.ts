/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Express API routes for the Steel Coil Management (การจัดการเหล็กม้วน) module
 * backed by Cloudflare D1 (SQLite). Never touches Firebase Firestore.
 */

import express from "express";
import {
  D1DatabaseError,
  D1NotConfiguredError,
  d1Query,
  ensureCoilD1Schema,
  isCoilD1SchemaReady,
  isD1Configured,
  type D1Param,
} from "./d1Client.ts";

export interface D1CoilRouterOptions {
  broadcastSse?: (eventName: string, data: unknown) => void;
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SYNC_BATCH = 500;
const MAX_DELETE_IDS = 1000;
const MAX_SAP_CHUNK_ITEMS = 1200;

function sanitizeId(raw: unknown, fallbackPrefix = "COIL"): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

function clampString(raw: unknown, maxLen: number, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  return raw.trim().slice(0, maxLen);
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isSameOriginMutation(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "")
      .split(",")[0]
      .trim();
    if (!forwardedHost) return true;
    return parsedOrigin.host === forwardedHost;
  } catch {
    return false;
  }
}

function handleRouteError(res: express.Response, err: unknown): void {
  if (err instanceof D1NotConfiguredError) {
    res.status(503).json({
      error: "Cloudflare D1 is not configured on the server.",
      code: "D1_NOT_CONFIGURED",
    });
    return;
  }
  if (err instanceof D1DatabaseError) {
    res.status(502).json({
      error: err.message,
      code: "D1_ERROR",
    });
    return;
  }
  console.error("Unhandled D1 coil route error:", err instanceof Error ? err.message : err);
  res.status(500).json({
    error: "Internal server error while processing D1 coil request.",
    code: "INTERNAL_ERROR",
  });
}

function extractYmd(rawDate: unknown, rawTimestamp: unknown): string {
  const d = clampString(rawDate, 32);
  if (YMD_RE.test(d)) return d;
  const ts = clampString(rawTimestamp, 64);
  const isoMatch = ts.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = ts.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  return "";
}

async function deleteByIds(
  tableName: "coil_stock" | "coil_staging" | "coil_sap_chunks" | "coil_inbound_plans",
  ids: string[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(ids.map((id) => sanitizeId(id)).filter(Boolean)));
  if (uniqueIds.length === 0) return 0;
  // SQLite/D1 bound-parameter limit safety: max 80 IDs per statement
  const CHUNK_SIZE = 80;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const slice = uniqueIds.slice(i, i + CHUNK_SIZE);
    const placeholders = slice.map(() => "?").join(", ");
    await d1Query(`DELETE FROM ${tableName} WHERE id IN (${placeholders})`, slice);
  }
  return uniqueIds.length;
}

async function batchUpsertStockRows(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const batch = clampString(item.batch ?? "UNKNOWN", 64, "UNKNOWN").toUpperCase();
      const id = sanitizeId(item.id || `COIL-${batch}`, "COIL");
      const status = clampString(item.status, 32, "available");
      const scanTimestamp = clampString(item.scanTimestamp, 64, "");
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const payload = { ...item, id, batch, updatedAt };
      return {
        id,
        batch,
        status,
        scanTimestamp,
        updatedAt,
        dataJson: JSON.stringify(payload),
      };
    })
    .filter((r) => Boolean(r.id));

  // 6 cols per row -> max 15 rows per statement = 90 params (safely under D1's 100-param limit)
  const ROWS_PER_STMT = 15;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(r.id, r.batch, r.status, r.scanTimestamp, r.updatedAt, r.dataJson);
    }
    await d1Query(
      `INSERT INTO coil_stock (id, batch, status, scan_timestamp, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         batch = excluded.batch,
         status = excluded.status,
         scan_timestamp = excluded.scan_timestamp,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

async function batchUpsertTransactionRows(rows: Array<Record<string, unknown>>): Promise<number> {
  if (rows.length === 0) return 0;
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item, idx) => {
      const id = sanitizeId(item.id || `CTX_${Date.now()}_${idx}`, "CTX");
      const txTimestamp = clampString(item.timestamp, 64, nowIso);
      const txDate = extractYmd(item.dateYmd, txTimestamp) || nowIso.slice(0, 10);
      const txType = clampString(item.txType, 32, "inbound");
      const batch = clampString(item.batch, 64, "");
      const orderNo = clampString(item.orderNo, 64, "");
      const payload = { ...item, id, dateYmd: txDate, timestamp: txTimestamp };
      return {
        id,
        txDate,
        txType,
        batch,
        orderNo,
        txTimestamp,
        dataJson: JSON.stringify(payload),
      };
    })
    .filter((r) => Boolean(r.id));

  // 7 cols per row -> max 12 rows per statement = 84 params (safely under D1's 100-param limit)
  const ROWS_PER_STMT = 12;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(r.id, r.txDate, r.txType, r.batch, r.orderNo, r.txTimestamp, r.dataJson);
    }
    await d1Query(
      `INSERT INTO coil_transactions (id, tx_date, tx_type, batch, order_no, tx_timestamp, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         tx_date = excluded.tx_date,
         tx_type = excluded.tx_type,
         batch = excluded.batch,
         order_no = excluded.order_no,
         tx_timestamp = excluded.tx_timestamp,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.length;
}

async function batchUpsertStagingRows(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const orderNo = clampString(item.orderNo, 64, "").toUpperCase();
      const id = sanitizeId(item.id || (orderNo ? `CSTG-${orderNo}` : ""), "CSTG");
      const status = clampString(item.status, 32, "pending");
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const payload = { ...item, id, orderNo, status, updatedAt };
      return {
        id,
        orderNo,
        status,
        updatedAt,
        dataJson: JSON.stringify(payload),
      };
    })
    .filter((r) => Boolean(r.id) && Boolean(r.orderNo));

  // 5 cols per row -> max 15 rows per statement = 75 params (safely under D1's 100-param limit)
  const ROWS_PER_STMT = 15;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(r.id, r.orderNo, r.status, r.updatedAt, r.dataJson);
    }
    await d1Query(
      `INSERT INTO coil_staging (id, order_no, status, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         order_no = excluded.order_no,
         status = excluded.status,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

export function createD1CoilRouter(options: D1CoilRouterOptions = {}): express.Router {
  const router = express.Router();
  const broadcast = (eventName: string, data: unknown) => {
    try {
      options.broadcastSse?.(eventName, data);
    } catch {
      // ignore SSE errors
    }
  };

  // Same-origin protection for all mutating endpoints
  router.use((req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE") {
      if (!isSameOriginMutation(req)) {
        res.status(403).json({ error: "Cross-origin mutation request blocked.", code: "FORBIDDEN" });
        return;
      }
    }
    next();
  });

  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    next();
  });

  // GET /api/d1/coil/status
  router.get("/status", async (_req, res) => {
    if (!isD1Configured()) {
      res.status(503).json({
        configured: false,
        connected: false,
        tablesReady: false,
        error: "Cloudflare D1 is not configured on the server.",
      });
      return;
    }

    try {
      await ensureCoilD1Schema();
      const [stockC, txC, stagingC, layoutC, sapC, inboundC] = await Promise.all([
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_stock"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_transactions"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_staging"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_layouts"),
        d1Query<{ total_items: number | null; cnt: number }>(
          "SELECT COUNT(*) AS cnt, COALESCE(SUM(item_count), 0) AS total_items FROM coil_sap_chunks"
        ),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_inbound_plans"),
      ]);
      res.json({
        configured: true,
        connected: true,
        tablesReady: isCoilD1SchemaReady(),
        counts: {
          stock: Number(stockC.results[0]?.cnt || 0),
          transactions: Number(txC.results[0]?.cnt || 0),
          staging: Number(stagingC.results[0]?.cnt || 0),
          layouts: Number(layoutC.results[0]?.cnt || 0),
          sapChunks: Number(sapC.results[0]?.cnt || 0),
          sapItems: Number(sapC.results[0]?.total_items || 0),
          inboundPlans: Number(inboundC.results[0]?.cnt || 0),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // POST /api/d1/coil/init
  router.post("/init", async (_req, res) => {
    try {
      await ensureCoilD1Schema(true);
      res.json({ ok: true, tablesReady: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // POST /api/d1/coil/clear
  router.post("/clear", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as { includeSapChunks?: boolean };
      const [stockC, txC, stagingC] = await Promise.all([
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_stock"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_transactions"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_staging"),
      ]);
      let sapCount = 0;
      if (body.includeSapChunks) {
        const sapC = await d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM coil_sap_chunks");
        sapCount = Number(sapC.results[0]?.cnt || 0);
      }

      await d1Query("DELETE FROM coil_stock");
      await d1Query("DELETE FROM coil_transactions");
      await d1Query("DELETE FROM coil_staging");
      if (body.includeSapChunks) {
        await d1Query("DELETE FROM coil_sap_chunks");
      }

      const nowIso = new Date().toISOString();
      broadcast("d1_coil_stock_updated", { cleared: true, updatedAt: nowIso });
      broadcast("d1_coil_tx_updated", { cleared: true, updatedAt: nowIso });
      broadcast("d1_coil_staging_updated", { cleared: true, updatedAt: nowIso });
      if (body.includeSapChunks) {
        broadcast("d1_coil_sap_updated", { cleared: true, chunkCount: 0, totalItems: 0, updatedAt: nowIso });
      }

      const deletedCounts = {
        stock: Number(stockC.results[0]?.cnt || 0),
        transactions: Number(txC.results[0]?.cnt || 0),
        staging: Number(stagingC.results[0]?.cnt || 0),
        sapChunks: sapCount,
      };
      res.json({
        ok: true,
        deletedCounts,
        totalDeleted:
          deletedCounts.stock +
          deletedCounts.transactions +
          deletedCounts.staging +
          deletedCounts.sapChunks,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // Stock (/stock)
  // =========================================================================
  router.get("/stock", async (_req, res) => {
    try {
      await ensureCoilD1Schema();
      const result = await d1Query<{ data_json: string }>(
        "SELECT data_json FROM coil_stock ORDER BY scan_timestamp DESC, updated_at DESC"
      );
      const records = result.results
        .map((row) => safeParseJson<Record<string, unknown> | null>(row.data_json, null))
        .filter((item): item is Record<string, unknown> => item !== null);
      res.json({ records, count: records.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/stock/sync", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as {
        upserts?: unknown;
        deleteIds?: unknown;
        silent?: boolean;
      };
      const upsertsRaw = Array.isArray(body.upserts) ? body.upserts : [];
      const deleteIdsRaw = Array.isArray(body.deleteIds) ? body.deleteIds : [];

      if (upsertsRaw.length > MAX_SYNC_BATCH || deleteIdsRaw.length > MAX_DELETE_IDS) {
        res.status(400).json({
          error: `Batch too large (max ${MAX_SYNC_BATCH} upserts, ${MAX_DELETE_IDS} deletes).`,
          code: "PAYLOAD_TOO_LARGE",
        });
        return;
      }

      const validUpserts = upsertsRaw.filter(
        (x): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x)
      );
      const validDeleteIds = deleteIdsRaw.filter((x): x is string => typeof x === "string");

      const savedIds = await batchUpsertStockRows(validUpserts);
      const deletedCount = await deleteByIds("coil_stock", validDeleteIds);

      if (!body.silent) {
        broadcast("d1_coil_stock_updated", {
          upsertedCount: savedIds.length,
          deletedCount,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, upsertedCount: savedIds.length, deletedCount });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/stock/prune", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as { keepIds?: unknown; silent?: boolean };
      const keepList = Array.isArray(body.keepIds)
        ? body.keepIds.filter((x): x is string => typeof x === "string").map((id) => sanitizeId(id, "COIL"))
        : [];
      const keepSet = new Set(keepList);
      const existing = await d1Query<{ id: string }>("SELECT id FROM coil_stock");
      const toDelete = existing.results.map((r) => r.id).filter((id) => !keepSet.has(id));
      const deletedCount = await deleteByIds("coil_stock", toDelete);

      if (!body.silent) {
        broadcast("d1_coil_stock_updated", {
          deletedCount,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, deletedCount });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/stock/:id", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const safeId = sanitizeId(req.params.id, "COIL");
      await d1Query("DELETE FROM coil_stock WHERE id = ?", [safeId]);
      broadcast("d1_coil_stock_updated", {
        deletedId: safeId,
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true, id: safeId });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // Transactions (/transactions)
  // =========================================================================
  router.get("/transactions", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const fetchAll = req.query.all === "1";
      const startDate = typeof req.query.startDate === "string" && YMD_RE.test(req.query.startDate.trim())
        ? req.query.startDate.trim()
        : "";
      const endDate = typeof req.query.endDate === "string" && YMD_RE.test(req.query.endDate.trim())
        ? req.query.endDate.trim()
        : "";

      let result: { results: Array<{ data_json: string }> };

      if (fetchAll) {
        result = await d1Query<{ data_json: string }>(
          "SELECT data_json FROM coil_transactions ORDER BY tx_date DESC, tx_timestamp DESC LIMIT 10000"
        );
      } else if (startDate && endDate) {
        result = await d1Query<{ data_json: string }>(
          "SELECT data_json FROM coil_transactions WHERE tx_date >= ? AND tx_date <= ? ORDER BY tx_date DESC, tx_timestamp DESC LIMIT 5000",
          [startDate, endDate]
        );
      } else if (startDate) {
        result = await d1Query<{ data_json: string }>(
          "SELECT data_json FROM coil_transactions WHERE tx_date >= ? ORDER BY tx_date DESC, tx_timestamp DESC LIMIT 5000",
          [startDate]
        );
      } else {
        const rawDays = Number(req.query.days);
        const days = Number.isFinite(rawDays)
          ? Math.max(1, Math.min(365, Math.round(rawDays)))
          : 14;
        const d = new Date();
        d.setDate(d.getDate() - days);
        const cutoffYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
          d.getDate()
        ).padStart(2, "0")}`;
        result = await d1Query<{ data_json: string }>(
          "SELECT data_json FROM coil_transactions WHERE tx_date >= ? ORDER BY tx_date DESC, tx_timestamp DESC LIMIT 5000",
          [cutoffYmd]
        );
      }

      const records = result.results
        .map((row) => safeParseJson<Record<string, unknown> | null>(row.data_json, null))
        .filter((item): item is Record<string, unknown> => item !== null);
      res.json({ records, count: records.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/transactions/sync", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as { upserts?: unknown; silent?: boolean };
      const upsertsRaw = Array.isArray(body.upserts) ? body.upserts : [];
      if (upsertsRaw.length > MAX_SYNC_BATCH) {
        res.status(400).json({
          error: `Batch too large (max ${MAX_SYNC_BATCH} transactions).`,
          code: "PAYLOAD_TOO_LARGE",
        });
        return;
      }

      const validUpserts = upsertsRaw.filter(
        (x): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x)
      );
      const upsertedCount = await batchUpsertTransactionRows(validUpserts);

      if (!body.silent) {
        broadcast("d1_coil_tx_updated", {
          upsertedCount,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, upsertedCount });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // Staging Orders (/staging)
  // =========================================================================
  router.get("/staging", async (_req, res) => {
    try {
      await ensureCoilD1Schema();
      const result = await d1Query<{ data_json: string }>(
        "SELECT data_json FROM coil_staging ORDER BY updated_at DESC"
      );
      const orders = result.results
        .map((row) => safeParseJson<Record<string, unknown> | null>(row.data_json, null))
        .filter((item): item is Record<string, unknown> => item !== null);
      res.json({ orders, count: orders.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/staging/:id", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "Invalid staging order payload.", code: "INVALID_PAYLOAD" });
        return;
      }
      const safeId = sanitizeId(req.params.id || body.id, "CSTG");
      const orderNo = clampString(body.orderNo, 64, "").toUpperCase();
      if (!orderNo) {
        res.status(400).json({ error: "Staging orderNo is required.", code: "INVALID_PAYLOAD" });
        return;
      }
      const status = clampString(body.status, 32, "pending");
      const updatedAt = clampString(body.updatedAt, 64, "") || new Date().toISOString();
      const payload = { ...body, id: safeId, orderNo, status, updatedAt };

      await d1Query(
        `INSERT INTO coil_staging (id, order_no, status, updated_at, data_json)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           order_no = excluded.order_no,
           status = excluded.status,
           updated_at = excluded.updated_at,
           data_json = excluded.data_json`,
        [safeId, orderNo, status, updatedAt, JSON.stringify(payload)]
      );
      broadcast("d1_coil_staging_updated", { id: safeId, updatedAt });
      res.json({ ok: true, id: safeId });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/staging/sync", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as {
        mode?: "merge" | "replace";
        orders?: unknown;
        deleteIds?: unknown;
        silent?: boolean;
      };
      const mode = body.mode === "replace" ? "replace" : "merge";
      const ordersRaw = Array.isArray(body.orders) ? body.orders : [];
      const deleteIdsRaw = Array.isArray(body.deleteIds) ? body.deleteIds : [];

      if (ordersRaw.length > MAX_SYNC_BATCH || deleteIdsRaw.length > MAX_DELETE_IDS) {
        res.status(400).json({
          error: `Batch too large (max ${MAX_SYNC_BATCH} orders, ${MAX_DELETE_IDS} deletes).`,
          code: "PAYLOAD_TOO_LARGE",
        });
        return;
      }

      const validOrders = ordersRaw.filter(
        (x): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x)
      );
      const savedIds = await batchUpsertStagingRows(validOrders);
      const savedSet = new Set(savedIds);

      let deletedCount = 0;
      if (mode === "replace") {
        const existing = await d1Query<{ id: string }>("SELECT id FROM coil_staging");
        const toDelete = existing.results.map((r) => r.id).filter((id) => !savedSet.has(id));
        deletedCount = await deleteByIds("coil_staging", toDelete);
      } else if (deleteIdsRaw.length > 0) {
        const validDeleteIds = deleteIdsRaw.filter((x): x is string => typeof x === "string");
        deletedCount = await deleteByIds("coil_staging", validDeleteIds);
      }

      if (!body.silent) {
        broadcast("d1_coil_staging_updated", {
          mode,
          upsertedCount: savedIds.length,
          deletedCount,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, upsertedCount: savedIds.length, deletedCount });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/staging/:id", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const safeId = sanitizeId(req.params.id, "CSTG");
      await d1Query("DELETE FROM coil_staging WHERE id = ?", [safeId]);
      broadcast("d1_coil_staging_updated", { deletedId: safeId, updatedAt: new Date().toISOString() });
      res.json({ ok: true, id: safeId });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/staging", async (_req, res) => {
    try {
      await ensureCoilD1Schema();
      await d1Query("DELETE FROM coil_staging");
      broadcast("d1_coil_staging_updated", { cleared: true, updatedAt: new Date().toISOString() });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // Layouts & Machine Config (/layouts)
  // =========================================================================
  router.get("/layouts", async (_req, res) => {
    try {
      await ensureCoilD1Schema();
      const result = await d1Query<{ id: string; data_json: string }>(
        "SELECT id, data_json FROM coil_layouts ORDER BY id ASC"
      );
      const docs = result.results
        .map((row) => ({
          id: row.id,
          data: safeParseJson<Record<string, unknown>>(row.data_json, {}),
        }))
        .filter((item) => Boolean(item.id));
      res.json({ docs, count: docs.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/layouts/:id", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "Invalid layout payload.", code: "INVALID_PAYLOAD" });
        return;
      }
      const safeId = sanitizeId(req.params.id, "CLAY");
      const updatedAt = clampString(body.updatedAt, 64, "") || new Date().toISOString();
      const payload = { ...body, id: safeId, updatedAt };

      await d1Query(
        `INSERT INTO coil_layouts (id, updated_at, data_json)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           updated_at = excluded.updated_at,
           data_json = excluded.data_json`,
        [safeId, updatedAt, JSON.stringify(payload)]
      );
      if (req.query.silent !== "1") {
        broadcast("d1_coil_layouts_updated", { id: safeId, updatedAt });
      }
      res.json({ ok: true, id: safeId });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // SAP Master Chunks (/sap)
  // =========================================================================
  router.get("/sap", async (_req, res) => {
    try {
      await ensureCoilD1Schema();
      const result = await d1Query<{
        chunk_index: number;
        items_json: string;
      }>("SELECT chunk_index, items_json FROM coil_sap_chunks ORDER BY chunk_index ASC");
      const items: unknown[] = [];
      for (const row of result.results) {
        const parsed = safeParseJson<unknown[]>(row.items_json, []);
        if (Array.isArray(parsed)) {
          for (const it of parsed) items.push(it);
        }
      }
      res.json({
        items,
        chunkCount: result.results.length,
        totalItems: items.length,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/sap/chunks/:chunkId", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as {
        chunkIndex?: unknown;
        totalChunks?: unknown;
        totalItems?: unknown;
        items?: unknown;
        updatedAt?: unknown;
      };
      if (!Array.isArray(body.items) || body.items.length > MAX_SAP_CHUNK_ITEMS) {
        res.status(400).json({
          error: `SAP chunk items must be an array (max ${MAX_SAP_CHUNK_ITEMS}).`,
          code: "INVALID_PAYLOAD",
        });
        return;
      }
      const chunkId = sanitizeId(req.params.chunkId, "COIL_SAP_CHUNK");
      const chunkIndex = Math.max(0, Math.round(Number(body.chunkIndex) || 0));
      const totalChunks = Math.max(1, Math.round(Number(body.totalChunks) || 1));
      const totalItems = Math.max(0, Math.round(Number(body.totalItems) || body.items.length));
      const itemCount = body.items.length;
      const updatedAt = clampString(body.updatedAt, 64, "") || new Date().toISOString();

      await d1Query(
        `INSERT INTO coil_sap_chunks (id, chunk_index, total_chunks, total_items, item_count, items_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           chunk_index = excluded.chunk_index,
           total_chunks = excluded.total_chunks,
           total_items = excluded.total_items,
           item_count = excluded.item_count,
           items_json = excluded.items_json,
           updated_at = excluded.updated_at`,
        [
          chunkId,
          chunkIndex,
          totalChunks,
          totalItems,
          itemCount,
          JSON.stringify(body.items),
          updatedAt,
        ]
      );
      res.json({ ok: true, id: chunkId, itemCount });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/sap/finalize", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as { keepIds?: unknown; totalItems?: unknown; silent?: boolean };
      const keepList = Array.isArray(body.keepIds)
        ? body.keepIds.filter((x): x is string => typeof x === "string").map((id) => sanitizeId(id))
        : [];
      const keepSet = new Set(keepList);

      const existing = await d1Query<{ id: string }>("SELECT id FROM coil_sap_chunks");
      const surplusIds = existing.results.map((r) => r.id).filter((id) => !keepSet.has(id));
      const deletedCount = await deleteByIds("coil_sap_chunks", surplusIds);

      if (!body.silent) {
        broadcast("d1_coil_sap_updated", {
          chunkCount: keepSet.size,
          totalItems: Number(body.totalItems) || 0,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, deletedSurplusCount: deletedCount, chunkCount: keepSet.size });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/sap", async (_req, res) => {
    try {
      await ensureCoilD1Schema();
      await d1Query("DELETE FROM coil_sap_chunks");
      broadcast("d1_coil_sap_updated", {
        chunkCount: 0,
        totalItems: 0,
        cleared: true,
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // =========================================================================
  // Inbound Plans (/inbound-plans)
  // =========================================================================
  router.get("/inbound-plans", async (_req, res) => {
    try {
      await ensureCoilD1Schema();
      const result = await d1Query<{ data_json: string }>(
        "SELECT data_json FROM coil_inbound_plans ORDER BY deliv_date_ymd ASC, id ASC"
      );
      const docs = result.results
        .map((row) => safeParseJson<Record<string, unknown> | null>(row.data_json, null))
        .filter((item): item is Record<string, unknown> => item !== null);
      res.json({ docs, count: docs.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/inbound-plans/sync", async (req, res) => {
    try {
      await ensureCoilD1Schema();
      const body = (req.body || {}) as {
        docs?: unknown;
        replaceAll?: boolean;
        silent?: boolean;
      };
      const docsRaw = Array.isArray(body.docs) ? body.docs : [];
      if (docsRaw.length > 365) {
        res.status(400).json({ error: "Too many inbound plan date shards.", code: "PAYLOAD_TOO_LARGE" });
        return;
      }

      const nowIso = new Date().toISOString();
      const normalized = docsRaw
        .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x))
        .map((docItem) => {
          const id = sanitizeId(docItem.id || docItem.delivDateYmd || "PLAN", "INB");
          const delivDateYmd = clampString(docItem.delivDateYmd || docItem.dateYmd, 32, "");
          const updatedAt = clampString(docItem.updatedAt, 64, nowIso) || nowIso;
          return {
            id,
            delivDateYmd,
            updatedAt,
            dataJson: JSON.stringify({ ...docItem, id, updatedAt }),
          };
        });

      const savedIds: string[] = [];
      // 4 cols per row -> max 20 rows per statement = 80 params (safely under D1's 100-param limit)
      const ROWS_PER_STMT = 20;
      for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
        const slice = normalized.slice(i, i + ROWS_PER_STMT);
        const placeholders = slice.map(() => "(?, ?, ?, ?)").join(", ");
        const params: D1Param[] = [];
        for (const r of slice) {
          params.push(r.id, r.delivDateYmd, r.updatedAt, r.dataJson);
          savedIds.push(r.id);
        }
        await d1Query(
          `INSERT INTO coil_inbound_plans (id, deliv_date_ymd, updated_at, data_json)
           VALUES ${placeholders}
           ON CONFLICT(id) DO UPDATE SET
             deliv_date_ymd = excluded.deliv_date_ymd,
             updated_at = excluded.updated_at,
             data_json = excluded.data_json`,
          params
        );
      }

      let deletedCount = 0;
      if (body.replaceAll) {
        const keepSet = new Set(savedIds);
        const existing = await d1Query<{ id: string }>("SELECT id FROM coil_inbound_plans");
        const toDelete = existing.results.map((r) => r.id).filter((id) => !keepSet.has(id));
        deletedCount = await deleteByIds("coil_inbound_plans", toDelete);
      }

      if (!body.silent) {
        broadcast("d1_coil_inbound_plans_updated", {
          savedDocs: savedIds.length,
          deletedDocs: deletedCount,
          updatedAt: nowIso,
        });
      }
      res.json({ ok: true, savedDocs: savedIds.length, deletedDocs: deletedCount });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}
