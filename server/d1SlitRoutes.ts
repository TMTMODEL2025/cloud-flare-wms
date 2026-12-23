/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Express API routes for the Slit / Film Management (เหล็กสลิต / ฟิล์ม) module
 * backed by Cloudflare D1 (SQLite). Never touches Firebase Firestore.
 */

import express from "express";
import {
  D1DatabaseError,
  D1NotConfiguredError,
  d1Query,
  ensureSlitD1Schema,
  isD1Configured,
  isSlitD1SchemaReady,
  type D1Param,
} from "./d1Client.ts";

export interface D1SlitRouterOptions {
  broadcastSse?: (eventName: string, data: unknown) => void;
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SYNC_BATCH = 500;
const MAX_DELETE_IDS = 1000;
const MAX_SAP_CHUNK_ITEMS = 1200;

function sanitizeId(raw: unknown, fallbackPrefix = "SLIT"): string {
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
  console.error("Unhandled D1 slit route error:", err instanceof Error ? err.message : err);
  res.status(500).json({
    error: "Internal server error while processing D1 slit request.",
    code: "INTERNAL_ERROR",
  });
}

function extractYmd(rawDate: unknown, rawTimestamp: unknown): string {
  const d = clampString(rawDate, 32);
  if (YMD_RE.test(d)) return d;
  const ts = clampString(rawTimestamp, 64);
  const isoMatch = ts.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    let y = parseInt(isoMatch[1], 10);
    if (y > 2400) y -= 543;
    return `${y}-${String(parseInt(isoMatch[2], 10)).padStart(2, "0")}-${String(
      parseInt(isoMatch[3], 10)
    ).padStart(2, "0")}`;
  }
  const dmyMatch = ts.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    let y = parseInt(dmyMatch[3], 10);
    if (y > 2400) y -= 543;
    return `${y}-${String(parseInt(dmyMatch[2], 10)).padStart(2, "0")}-${String(
      parseInt(dmyMatch[1], 10)
    ).padStart(2, "0")}`;
  }
  return "";
}

type SlitDeletableTable =
  | "slit_inbound"
  | "slit_outbound"
  | "slit_picklists"
  | "slit_sap_chunks"
  | "slit_equipment_items"
  | "slit_equipment_logs"
  | "slit_workforce_assignments";

async function deleteByIds(tableName: SlitDeletableTable, ids: string[]): Promise<number> {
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

async function deleteByBatches(
  tableName: "slit_inbound" | "slit_outbound",
  batches: string[]
): Promise<number> {
  const cleanBatches = Array.from(
    new Set(
      batches
        .map((b) => clampString(b, 64).toUpperCase())
        .filter(Boolean)
    )
  ).slice(0, MAX_DELETE_IDS);
  if (cleanBatches.length === 0) return 0;
  let totalChanges = 0;
  const CHUNK_SIZE = 80;
  for (let i = 0; i < cleanBatches.length; i += CHUNK_SIZE) {
    const slice = cleanBatches.slice(i, i + CHUNK_SIZE);
    const placeholders = slice.map(() => "?").join(", ");
    const res = await d1Query(
      `DELETE FROM ${tableName} WHERE UPPER(batch) IN (${placeholders})`,
      slice
    );
    totalChanges += Number(res.meta?.changes || 0);
  }
  return totalChanges;
}

async function batchUpsertInbound(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const batch = clampString(item.batch, 64).toUpperCase();
      const id = sanitizeId(item.id || (batch ? `IN-${batch}-${Date.now()}` : ""), "IN");
      const scanTimestamp = clampString(item.scanTimestamp, 64);
      const scanDate = extractYmd(item.scanDate, scanTimestamp);
      const parsedWeight = Number(item.weightKg);
      const weightKg = Number.isFinite(parsedWeight) ? parsedWeight : 0;
      const location = clampString(item.location, 64);
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const doc = { ...item, id, batch, weightKg, updatedAt };
      return {
        id,
        batch,
        scanDate,
        scanTimestamp,
        weightKg,
        location,
        updatedAt,
        dataJson: JSON.stringify(doc),
      };
    })
    .slice(0, MAX_SYNC_BATCH);

  // 8 columns * 11 rows = 88 bound params (under D1's 100-param limit)
  const ROWS_PER_STMT = 11;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(
        r.id,
        r.batch,
        r.scanDate,
        r.scanTimestamp,
        r.weightKg,
        r.location,
        r.updatedAt,
        r.dataJson
      );
    }
    await d1Query(
      `INSERT INTO slit_inbound (id, batch, scan_date, scan_timestamp, weight_kg, location, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         batch = excluded.batch,
         scan_date = excluded.scan_date,
         scan_timestamp = excluded.scan_timestamp,
         weight_kg = excluded.weight_kg,
         location = excluded.location,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

async function batchUpsertOutbound(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const batch = clampString(item.batch, 64).toUpperCase();
      const id = sanitizeId(item.id || (batch ? `OUT-${batch}-${Date.now()}` : ""), "OUT");
      const orderNo = clampString(item.orderNo, 64).toUpperCase();
      const scanTimestamp = clampString(item.scanTimestamp, 64);
      const scanDate = extractYmd(item.scanDate, scanTimestamp);
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const doc = { ...item, id, batch, orderNo: clampString(item.orderNo, 64), mode: "outbound", updatedAt };
      return {
        id,
        batch,
        orderNo,
        scanDate,
        scanTimestamp,
        updatedAt,
        dataJson: JSON.stringify(doc),
      };
    })
    .slice(0, MAX_SYNC_BATCH);

  // 7 columns * 12 rows = 84 bound params
  const ROWS_PER_STMT = 12;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(
        r.id,
        r.batch,
        r.orderNo,
        r.scanDate,
        r.scanTimestamp,
        r.updatedAt,
        r.dataJson
      );
    }
    await d1Query(
      `INSERT INTO slit_outbound (id, batch, order_no, scan_date, scan_timestamp, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         batch = excluded.batch,
         order_no = excluded.order_no,
         scan_date = excluded.scan_date,
         scan_timestamp = excluded.scan_timestamp,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

async function batchUpsertPickLists(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const orderNo = clampString(item.orderNo, 64).toUpperCase();
      const id = sanitizeId(item.id || (orderNo ? `ORD-${orderNo}` : ""), "ORD");
      const createdDate = extractYmd(item.createdDate, item.createdAt);
      const status = clampString(item.status, 32, "pending") || "pending";
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const doc = { ...item, id, updatedAt };
      return {
        id,
        orderNo,
        createdDate,
        status,
        updatedAt,
        dataJson: JSON.stringify(doc),
      };
    })
    .slice(0, MAX_SYNC_BATCH);

  // 6 columns * 15 rows = 90 bound params
  const ROWS_PER_STMT = 15;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(r.id, r.orderNo, r.createdDate, r.status, r.updatedAt, r.dataJson);
    }
    await d1Query(
      `INSERT INTO slit_picklists (id, order_no, created_date, status, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         order_no = excluded.order_no,
         created_date = excluded.created_date,
         status = excluded.status,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

async function batchUpsertEquipmentItems(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const id = sanitizeId(item.id, "EQ");
      const code = clampString(item.code, 64).toUpperCase();
      const status = clampString(item.status, 32, "ready") || "ready";
      const createdAt = clampString(item.createdAt, 64, nowIso) || nowIso;
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const doc = { ...item, id, updatedAt };
      return { id, code, status, createdAt, updatedAt, dataJson: JSON.stringify(doc) };
    })
    .slice(0, MAX_SYNC_BATCH);

  const ROWS_PER_STMT = 15;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(r.id, r.code, r.status, r.createdAt, r.updatedAt, r.dataJson);
    }
    await d1Query(
      `INSERT INTO slit_equipment_items (id, code, status, created_at, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         status = excluded.status,
         created_at = excluded.created_at,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

async function batchUpsertEquipmentLogs(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const id = sanitizeId(item.id, "LOG");
      const equipmentId = sanitizeId(item.equipmentId, "EQ");
      const inspectionDate = extractYmd(item.inspectionDate, item.timestamp);
      const timestamp = clampString(item.timestamp, 64, nowIso) || nowIso;
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const doc = { ...item, id, equipmentId, updatedAt };
      return { id, equipmentId, inspectionDate, timestamp, updatedAt, dataJson: JSON.stringify(doc) };
    })
    .slice(0, MAX_SYNC_BATCH);

  const ROWS_PER_STMT = 15;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(r.id, r.equipmentId, r.inspectionDate, r.timestamp, r.updatedAt, r.dataJson);
    }
    await d1Query(
      `INSERT INTO slit_equipment_logs (id, equipment_id, inspection_date, timestamp, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         equipment_id = excluded.equipment_id,
         inspection_date = excluded.inspection_date,
         timestamp = excluded.timestamp,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

async function batchUpsertWorkforce(rows: Array<Record<string, unknown>>): Promise<string[]> {
  if (rows.length === 0) return [];
  const nowIso = new Date().toISOString();
  const normalized = rows
    .map((item) => {
      const id = sanitizeId(item.id, "SLIT_WF");
      const workingDate = extractYmd(item.workingDate, item.createdAt);
      const shift = item.shift === "night" ? "night" : "day";
      const status = clampString(item.status, 32, "active") || "active";
      const updatedAt = clampString(item.updatedAt, 64, nowIso) || nowIso;
      const doc = { ...item, id, shift, status, updatedAt };
      return { id, workingDate, shift, status, updatedAt, dataJson: JSON.stringify(doc) };
    })
    .slice(0, MAX_SYNC_BATCH);

  const ROWS_PER_STMT = 15;
  for (let i = 0; i < normalized.length; i += ROWS_PER_STMT) {
    const slice = normalized.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, ?, ?, ?)").join(", ");
    const params: D1Param[] = [];
    for (const r of slice) {
      params.push(r.id, r.workingDate, r.shift, r.status, r.updatedAt, r.dataJson);
    }
    await d1Query(
      `INSERT INTO slit_workforce_assignments (id, working_date, shift, status, updated_at, data_json)
       VALUES ${placeholders}
       ON CONFLICT(id) DO UPDATE SET
         working_date = excluded.working_date,
         shift = excluded.shift,
         status = excluded.status,
         updated_at = excluded.updated_at,
         data_json = excluded.data_json`,
      params
    );
  }
  return normalized.map((r) => r.id);
}

export function createD1SlitRouter(options: D1SlitRouterOptions = {}): express.Router {
  const router = express.Router();
  const emit = (eventName: string, data: unknown) => {
    try {
      options.broadcastSse?.(eventName, data);
    } catch {
      // ignore SSE broadcast error
    }
  };

  // Same-origin protection for all mutating endpoints
  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
      if (!isSameOriginMutation(req)) {
        res.status(403).json({ error: "Cross-origin mutation request blocked.", code: "FORBIDDEN" });
        return;
      }
    }
    next();
  });

  // Ensure schema lazily before hitting tables (except /status which handles unconfigured cleanly)
  const requireSchema: express.RequestHandler = (_req, res, next) => {
    ensureSlitD1Schema()
      .then(() => next())
      .catch((err) => handleRouteError(res, err));
  };

  // --------------------------------------------------------------------------
  // Status & Lifecycle
  // --------------------------------------------------------------------------
  router.get("/status", async (_req, res) => {
    if (!isD1Configured()) {
      res.status(200).json({
        configured: false,
        connected: false,
        tablesReady: false,
      });
      return;
    }
    try {
      await ensureSlitD1Schema();
      const [inC, outC, pickC, sapC, cfgC, eqItemC, eqLogC, wfC] = await Promise.all([
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_inbound"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_outbound"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_picklists"),
        d1Query<{ cnt: number; total_items: number }>(
          "SELECT COUNT(*) AS cnt, COALESCE(SUM(item_count), 0) AS total_items FROM slit_sap_chunks"
        ),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_configs"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_equipment_items"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_equipment_logs"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_workforce_assignments"),
      ]);
      res.json({
        configured: true,
        connected: true,
        tablesReady: isSlitD1SchemaReady(),
        counts: {
          inbound: Number(inC.results[0]?.cnt || 0),
          outbound: Number(outC.results[0]?.cnt || 0),
          pickLists: Number(pickC.results[0]?.cnt || 0),
          sapChunks: Number(sapC.results[0]?.cnt || 0),
          sapItems: Number(sapC.results[0]?.total_items || 0),
          configs: Number(cfgC.results[0]?.cnt || 0),
          equipmentItems: Number(eqItemC.results[0]?.cnt || 0),
          equipmentLogs: Number(eqLogC.results[0]?.cnt || 0),
          workforce: Number(wfC.results[0]?.cnt || 0),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/init", async (_req, res) => {
    try {
      await ensureSlitD1Schema(true);
      res.json({ ok: true, tablesReady: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/clear", requireSchema, async (_req, res) => {
    try {
      const [inC, outC, pickC, sapC, cfgC] = await Promise.all([
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_inbound"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_outbound"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_picklists"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_sap_chunks"),
        d1Query<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM slit_configs"),
      ]);
      await Promise.all([
        d1Query("DELETE FROM slit_inbound"),
        d1Query("DELETE FROM slit_outbound"),
        d1Query("DELETE FROM slit_picklists"),
        d1Query("DELETE FROM slit_sap_chunks"),
        d1Query("DELETE FROM slit_configs"),
      ]);
      const nowIso = new Date().toISOString();
      emit("d1_slit_inbound_updated", { action: "clear", updatedAt: nowIso });
      emit("d1_slit_outbound_updated", { action: "clear", updatedAt: nowIso });
      emit("d1_slit_picklists_updated", { action: "clear", updatedAt: nowIso });
      emit("d1_slit_sap_updated", { action: "clear", updatedAt: nowIso });
      emit("d1_slit_configs_updated", { action: "clear", updatedAt: nowIso });

      res.json({
        ok: true,
        deletedCounts: {
          inbound: Number(inC.results[0]?.cnt || 0),
          outbound: Number(outC.results[0]?.cnt || 0),
          pickLists: Number(pickC.results[0]?.cnt || 0),
          sapChunks: Number(sapC.results[0]?.cnt || 0),
          configs: Number(cfgC.results[0]?.cnt || 0),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --------------------------------------------------------------------------
  // Inbound
  // --------------------------------------------------------------------------
  router.get("/inbound", requireSchema, async (req, res) => {
    try {
      const onlyPositive = req.query.onlyPositive === "1";
      const startDate = clampString(req.query.startDate, 16);
      const endDate = clampString(req.query.endDate, 16);
      const conditions: string[] = [];
      const params: D1Param[] = [];

      if (onlyPositive) {
        conditions.push("weight_kg > 0");
      }
      if (YMD_RE.test(startDate)) {
        conditions.push("scan_date >= ?");
        params.push(startDate);
      }
      if (YMD_RE.test(endDate)) {
        conditions.push("scan_date <= ?");
        params.push(endDate);
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const result = await d1Query<{ data_json: string }>(
        `SELECT data_json FROM slit_inbound ${whereClause} ORDER BY scan_timestamp DESC`,
        params
      );
      const records = result.results
        .map((r) => safeParseJson<Record<string, unknown> | null>(r.data_json, null))
        .filter((r): r is Record<string, unknown> => r !== null);
      res.json({ records });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/inbound/sync", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        upserts?: unknown;
        deleteIds?: unknown;
        deleteBatches?: unknown;
        silent?: boolean;
      };
      const upserts = Array.isArray(body.upserts)
        ? (body.upserts as Array<Record<string, unknown>>).slice(0, MAX_SYNC_BATCH)
        : [];
      const deleteIds = Array.isArray(body.deleteIds)
        ? body.deleteIds.map((id) => String(id)).slice(0, MAX_DELETE_IDS)
        : [];
      const deleteBatches = Array.isArray(body.deleteBatches)
        ? body.deleteBatches.map((b) => String(b)).slice(0, MAX_DELETE_IDS)
        : [];

      const savedIds = upserts.length > 0 ? await batchUpsertInbound(upserts) : [];
      let deletedCount = 0;
      if (deleteIds.length > 0) {
        deletedCount += await deleteByIds("slit_inbound", deleteIds);
      }
      if (deleteBatches.length > 0) {
        deletedCount += await deleteByBatches("slit_inbound", deleteBatches);
      }

      if (!body.silent && (savedIds.length > 0 || deletedCount > 0)) {
        emit("d1_slit_inbound_updated", {
          action: "sync",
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

  // --------------------------------------------------------------------------
  // Outbound
  // --------------------------------------------------------------------------
  router.get("/outbound", requireSchema, async (req, res) => {
    try {
      const startDate = clampString(req.query.startDate, 16);
      const endDate = clampString(req.query.endDate, 16);
      const conditions: string[] = [];
      const params: D1Param[] = [];

      if (YMD_RE.test(startDate)) {
        conditions.push("scan_date >= ?");
        params.push(startDate);
      }
      if (YMD_RE.test(endDate)) {
        conditions.push("scan_date <= ?");
        params.push(endDate);
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const result = await d1Query<{ data_json: string }>(
        `SELECT data_json FROM slit_outbound ${whereClause} ORDER BY scan_timestamp DESC`,
        params
      );
      const records = result.results
        .map((r) => safeParseJson<Record<string, unknown> | null>(r.data_json, null))
        .filter((r): r is Record<string, unknown> => r !== null);
      res.json({ records });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/outbound/sync", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        upserts?: unknown;
        deleteIds?: unknown;
        deleteBatches?: unknown;
        deleteOrderNo?: string;
        silent?: boolean;
      };
      const upserts = Array.isArray(body.upserts)
        ? (body.upserts as Array<Record<string, unknown>>).slice(0, MAX_SYNC_BATCH)
        : [];
      const deleteIds = Array.isArray(body.deleteIds)
        ? body.deleteIds.map((id) => String(id)).slice(0, MAX_DELETE_IDS)
        : [];
      const deleteBatches = Array.isArray(body.deleteBatches)
        ? body.deleteBatches.map((b) => String(b)).slice(0, MAX_DELETE_IDS)
        : [];
      const deleteOrderNo = clampString(body.deleteOrderNo, 64).toUpperCase();

      const savedIds = upserts.length > 0 ? await batchUpsertOutbound(upserts) : [];
      let deletedCount = 0;
      if (deleteIds.length > 0) {
        deletedCount += await deleteByIds("slit_outbound", deleteIds);
      }
      if (deleteBatches.length > 0) {
        deletedCount += await deleteByBatches("slit_outbound", deleteBatches);
      }
      if (deleteOrderNo) {
        const delRes = await d1Query("DELETE FROM slit_outbound WHERE UPPER(order_no) = ?", [
          deleteOrderNo,
        ]);
        deletedCount += Number(delRes.meta?.changes || 0);
      }

      if (!body.silent && (savedIds.length > 0 || deletedCount > 0)) {
        emit("d1_slit_outbound_updated", {
          action: "sync",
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

  // --------------------------------------------------------------------------
  // Pick Lists
  // --------------------------------------------------------------------------
  router.get("/picklists", requireSchema, async (req, res) => {
    try {
      const startDate = clampString(req.query.startDate, 16);
      const endDate = clampString(req.query.endDate, 16);
      const conditions: string[] = [];
      const params: D1Param[] = [];

      if (YMD_RE.test(startDate)) {
        conditions.push("(created_date = '' OR created_date >= ?)");
        params.push(startDate);
      }
      if (YMD_RE.test(endDate)) {
        conditions.push("(created_date = '' OR created_date <= ?)");
        params.push(endDate);
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const result = await d1Query<{ data_json: string }>(
        `SELECT data_json FROM slit_picklists ${whereClause} ORDER BY updated_at DESC`,
        params
      );
      const orders = result.results
        .map((r) => safeParseJson<Record<string, unknown> | null>(r.data_json, null))
        .filter((r): r is Record<string, unknown> => r !== null);
      res.json({ orders });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/picklists/lookup", requireSchema, async (req, res) => {
    try {
      const orderNo = clampString(req.query.orderNo, 64).toUpperCase();
      const id = clampString(req.query.id, 128);
      if (id) {
        const safeId = sanitizeId(id, "ORD");
        const byId = await d1Query<{ data_json: string }>(
          "SELECT data_json FROM slit_picklists WHERE id = ? LIMIT 1",
          [safeId]
        );
        if (byId.results.length > 0) {
          res.json({ order: safeParseJson(byId.results[0].data_json, null) });
          return;
        }
      }
      if (orderNo) {
        const byOrderNo = await d1Query<{ data_json: string }>(
          "SELECT data_json FROM slit_picklists WHERE UPPER(order_no) = ? LIMIT 1",
          [orderNo]
        );
        if (byOrderNo.results.length > 0) {
          res.json({ order: safeParseJson(byOrderNo.results[0].data_json, null) });
          return;
        }
      }
      res.json({ order: null });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/picklists/sync", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        orders?: unknown;
        deleteIds?: unknown;
        silent?: boolean;
      };
      const orders = Array.isArray(body.orders)
        ? (body.orders as Array<Record<string, unknown>>).slice(0, MAX_SYNC_BATCH)
        : [];
      const deleteIds = Array.isArray(body.deleteIds)
        ? body.deleteIds.map((id) => String(id)).slice(0, MAX_DELETE_IDS)
        : [];

      const savedIds = orders.length > 0 ? await batchUpsertPickLists(orders) : [];
      const deletedCount = deleteIds.length > 0 ? await deleteByIds("slit_picklists", deleteIds) : 0;

      if (!body.silent && (savedIds.length > 0 || deletedCount > 0)) {
        emit("d1_slit_picklists_updated", {
          action: "sync",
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

  router.delete("/picklists/:idOrOrder", requireSchema, async (req, res) => {
    try {
      const raw = clampString(req.params.idOrOrder, 128);
      const rawOrderNo = (raw.startsWith("ORD-") ? raw.slice(4) : raw).toUpperCase();
      const primaryId = sanitizeId(raw.startsWith("ORD-") ? raw : `ORD-${raw}`, "ORD");
      const trimmedId = sanitizeId(raw, "ORD");

      await d1Query(
        "DELETE FROM slit_picklists WHERE id = ? OR id = ? OR UPPER(order_no) = ?",
        [primaryId, trimmedId, rawOrderNo]
      );
      emit("d1_slit_picklists_updated", {
        action: "delete",
        id: primaryId,
        orderNo: rawOrderNo,
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --------------------------------------------------------------------------
  // SAP Master Chunks
  // --------------------------------------------------------------------------
  router.get("/sap", requireSchema, async (_req, res) => {
    try {
      const result = await d1Query<{
        id: string;
        chunk_index: number;
        total_chunks: number;
        total_items: number;
        item_count: number;
        items_json: string;
        updated_at: string;
      }>(
        "SELECT id, chunk_index, total_chunks, total_items, item_count, items_json, updated_at FROM slit_sap_chunks ORDER BY chunk_index ASC"
      );
      const chunks = result.results.map((r) => ({
        id: r.id,
        chunkIndex: r.chunk_index,
        totalChunks: r.total_chunks,
        totalItems: r.total_items,
        itemCount: r.item_count,
        items: safeParseJson<unknown[]>(r.items_json, []),
        updatedAt: r.updated_at,
      }));
      res.json({ chunks });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/sap/chunks/:chunkId", requireSchema, async (req, res) => {
    try {
      const chunkId = sanitizeId(req.params.chunkId, "SAP_CHUNK");
      const body = (req.body || {}) as {
        chunkIndex?: number;
        totalChunks?: number;
        totalItems?: number;
        items?: unknown;
        updatedAt?: string;
      };
      const items = Array.isArray(body.items) ? body.items.slice(0, MAX_SAP_CHUNK_ITEMS) : [];
      const chunkIndex = Number.isFinite(Number(body.chunkIndex)) ? Math.floor(Number(body.chunkIndex)) : 0;
      const totalChunks = Number.isFinite(Number(body.totalChunks)) ? Math.max(1, Math.floor(Number(body.totalChunks))) : 1;
      const totalItems = Number.isFinite(Number(body.totalItems)) ? Math.max(0, Math.floor(Number(body.totalItems))) : items.length;
      const updatedAt = clampString(body.updatedAt, 64, new Date().toISOString()) || new Date().toISOString();

      await d1Query(
        `INSERT INTO slit_sap_chunks (id, chunk_index, total_chunks, total_items, item_count, items_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           chunk_index = excluded.chunk_index,
           total_chunks = excluded.total_chunks,
           total_items = excluded.total_items,
           item_count = excluded.item_count,
           items_json = excluded.items_json,
           updated_at = excluded.updated_at`,
        [chunkId, chunkIndex, totalChunks, totalItems, items.length, JSON.stringify(items), updatedAt]
      );
      res.json({ ok: true, id: chunkId, itemCount: items.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/sap/finalize", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as { keepIds?: unknown; totalItems?: number; silent?: boolean };
      const keepIds = Array.isArray(body.keepIds)
        ? Array.from(new Set(body.keepIds.map((id) => sanitizeId(id, "SAP_CHUNK"))))
        : [];
      const existing = await d1Query<{ id: string }>("SELECT id FROM slit_sap_chunks");
      const keepSet = new Set(keepIds);
      const staleIds = existing.results.map((r) => r.id).filter((id) => !keepSet.has(id));
      if (staleIds.length > 0) {
        await deleteByIds("slit_sap_chunks", staleIds);
      }
      if (!body.silent) {
        emit("d1_slit_sap_updated", {
          action: "finalize",
          chunkCount: keepIds.length,
          totalItems: Number(body.totalItems || 0),
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, keptChunks: keepIds.length, deletedStaleChunks: staleIds.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/sap", requireSchema, async (_req, res) => {
    try {
      await d1Query("DELETE FROM slit_sap_chunks");
      emit("d1_slit_sap_updated", { action: "clear", updatedAt: new Date().toISOString() });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --------------------------------------------------------------------------
  // Configs (warehouse_space_state, machine_staging_state, blue_basket_3d_layout_v1, weight_ticket_sequence)
  // --------------------------------------------------------------------------
  router.get("/configs", requireSchema, async (_req, res) => {
    try {
      const result = await d1Query<{ id: string; updated_at: string; data_json: string }>(
        "SELECT id, updated_at, data_json FROM slit_configs"
      );
      const configs = result.results.map((r) => ({
        id: r.id,
        updatedAt: r.updated_at,
        data: safeParseJson<Record<string, unknown>>(r.data_json, {}),
      }));
      res.json({ configs });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/configs/:id", requireSchema, async (req, res) => {
    try {
      const id = sanitizeId(req.params.id, "CFG");
      const result = await d1Query<{ id: string; updated_at: string; data_json: string }>(
        "SELECT id, updated_at, data_json FROM slit_configs WHERE id = ? LIMIT 1",
        [id]
      );
      if (result.results.length === 0) {
        res.json({ config: null });
        return;
      }
      const row = result.results[0];
      res.json({
        config: safeParseJson<Record<string, unknown>>(row.data_json, {}),
        updatedAt: row.updated_at,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/configs/:id", requireSchema, async (req, res) => {
    try {
      const id = sanitizeId(req.params.id, "CFG");
      const body = (req.body || {}) as {
        data?: Record<string, unknown>;
        merge?: boolean;
        silent?: boolean;
      };
      const incomingData = body.data && typeof body.data === "object" ? body.data : {};
      const nowIso = new Date().toISOString();

      let nextData: Record<string, unknown> = { ...incomingData, id };
      if (body.merge !== false) {
        const existingRes = await d1Query<{ data_json: string }>(
          "SELECT data_json FROM slit_configs WHERE id = ? LIMIT 1",
          [id]
        );
        if (existingRes.results.length > 0) {
          const existing = safeParseJson<Record<string, unknown>>(
            existingRes.results[0].data_json,
            {}
          );
          const mergedCaps =
            existing.buildingMaxCapacityTons || incomingData.buildingMaxCapacityTons
              ? {
                  ...((existing.buildingMaxCapacityTons as Record<string, unknown>) || {}),
                  ...((incomingData.buildingMaxCapacityTons as Record<string, unknown>) || {}),
                }
              : undefined;
          nextData = {
            ...existing,
            ...incomingData,
            id,
            ...(mergedCaps ? { buildingMaxCapacityTons: mergedCaps } : {}),
          };
        }
      }
      const updatedAt = clampString(nextData.updatedAt, 64, nowIso) || nowIso;
      nextData.updatedAt = updatedAt;

      await d1Query(
        `INSERT INTO slit_configs (id, updated_at, data_json)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           updated_at = excluded.updated_at,
           data_json = excluded.data_json`,
        [id, updatedAt, JSON.stringify(nextData)]
      );

      if (!body.silent) {
        emit("d1_slit_configs_updated", {
          id,
          updatedAt,
        });
      }

      res.json({ ok: true, id, config: nextData, updatedAt });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --------------------------------------------------------------------------
  // Equipment Items & Inspection Logs
  // --------------------------------------------------------------------------
  router.get("/equipment/items", requireSchema, async (_req, res) => {
    try {
      const result = await d1Query<{ data_json: string }>(
        "SELECT data_json FROM slit_equipment_items ORDER BY created_at DESC LIMIT 500"
      );
      const items = result.results
        .map((r) => safeParseJson<Record<string, unknown> | null>(r.data_json, null))
        .filter((r): r is Record<string, unknown> => r !== null);
      res.json({ items });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/equipment/items/sync", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as { items?: unknown; silent?: boolean };
      const items = Array.isArray(body.items)
        ? (body.items as Array<Record<string, unknown>>).slice(0, MAX_SYNC_BATCH)
        : [];
      const savedIds = items.length > 0 ? await batchUpsertEquipmentItems(items) : [];
      if (!body.silent && savedIds.length > 0) {
        emit("d1_slit_equipment_updated", {
          target: "items",
          upsertedCount: savedIds.length,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, upsertedCount: savedIds.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/equipment/items/:id", requireSchema, async (req, res) => {
    try {
      const id = sanitizeId(req.params.id, "EQ");
      await d1Query("DELETE FROM slit_equipment_items WHERE id = ?", [id]);
      emit("d1_slit_equipment_updated", {
        target: "items",
        action: "delete",
        id,
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/equipment/logs", requireSchema, async (_req, res) => {
    try {
      const result = await d1Query<{ data_json: string }>(
        "SELECT data_json FROM slit_equipment_logs ORDER BY timestamp DESC LIMIT 300"
      );
      const logs = result.results
        .map((r) => safeParseJson<Record<string, unknown> | null>(r.data_json, null))
        .filter((r): r is Record<string, unknown> => r !== null);
      res.json({ logs });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/equipment/logs/sync", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as { logs?: unknown; silent?: boolean };
      const logs = Array.isArray(body.logs)
        ? (body.logs as Array<Record<string, unknown>>).slice(0, MAX_SYNC_BATCH)
        : [];
      const savedIds = logs.length > 0 ? await batchUpsertEquipmentLogs(logs) : [];
      if (!body.silent && savedIds.length > 0) {
        emit("d1_slit_equipment_updated", {
          target: "logs",
          upsertedCount: savedIds.length,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, upsertedCount: savedIds.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/equipment/inspect", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as {
        equipment?: Record<string, unknown>;
        log?: Record<string, unknown>;
      };
      if (!body.equipment || !body.log) {
        res.status(400).json({ error: "Both equipment and log payloads are required.", code: "BAD_REQUEST" });
        return;
      }
      await batchUpsertEquipmentItems([body.equipment]);
      await batchUpsertEquipmentLogs([body.log]);
      emit("d1_slit_equipment_updated", {
        target: "both",
        action: "inspect",
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --------------------------------------------------------------------------
  // Slit Workforce Assignments
  // --------------------------------------------------------------------------
  router.get("/workforce", requireSchema, async (_req, res) => {
    try {
      const result = await d1Query<{ data_json: string }>(
        "SELECT data_json FROM slit_workforce_assignments ORDER BY working_date DESC, updated_at DESC LIMIT 400"
      );
      const items = result.results
        .map((r) => safeParseJson<Record<string, unknown> | null>(r.data_json, null))
        .filter((r): r is Record<string, unknown> => r !== null);
      res.json({ items });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/workforce/sync", requireSchema, async (req, res) => {
    try {
      const body = (req.body || {}) as { items?: unknown; silent?: boolean };
      const items = Array.isArray(body.items)
        ? (body.items as Array<Record<string, unknown>>).slice(0, MAX_SYNC_BATCH)
        : [];
      const savedIds = items.length > 0 ? await batchUpsertWorkforce(items) : [];
      if (!body.silent && savedIds.length > 0) {
        emit("d1_slit_workforce_updated", {
          action: "sync",
          upsertedCount: savedIds.length,
          updatedAt: new Date().toISOString(),
        });
      }
      res.json({ ok: true, upsertedCount: savedIds.length });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/workforce/:id", requireSchema, async (req, res) => {
    try {
      const id = sanitizeId(req.params.id, "SLIT_WF");
      await d1Query("DELETE FROM slit_workforce_assignments WHERE id = ?", [id]);
      emit("d1_slit_workforce_updated", {
        action: "delete",
        id,
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}
