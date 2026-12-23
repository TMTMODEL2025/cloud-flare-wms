/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Express API routes for the Admin & Workforce (งานบริหารและกำลังพล) module
 * backed by Cloudflare D1 (SQLite). Never touches Firebase Firestore.
 */

import express from "express";
import {
  D1DatabaseError,
  D1NotConfiguredError,
  d1Query,
  ensureAdminD1Schema,
  getD1ConfigDiagnostic,
  isAdminD1SchemaReady,
  isD1Configured,
} from "./d1Client.ts";

export interface D1AdminRouterOptions {
  broadcastSse?: (eventName: string, data: unknown) => void;
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;
const ALLOWED_SETTINGS_KEYS = new Set(["leave_types", "ot_task_presets"]);
const MAX_EMPLOYEES_SYNC = 1000;
const MAX_PDF_CHUNKS = 24;
const MAX_PDF_CHUNK_LEN = 480_000;

function sanitizeId(raw: unknown, fallbackPrefix = "ID"): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

function isValidYmd(raw: unknown): raw is string {
  return typeof raw === "string" && YMD_RE.test(raw.trim());
}

function isSameOriginMutation(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser / same-origin fetch without Origin header
  try {
    const parsedOrigin = new URL(origin);
    const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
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
  console.error("Unhandled D1 admin route error:", err instanceof Error ? err.message : err);
  res.status(500).json({
    error: "Internal server error while processing D1 request.",
    code: "INTERNAL_ERROR",
  });
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function clampString(raw: unknown, maxLen: number, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  return raw.trim().slice(0, maxLen);
}

interface NormalizedEmployeePayload {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  jobPosition: string;
  role: string;
  employeeGrade: string | null;
  phoneNumber: string;
  employmentStatus: "Active" | "Inactive";
  rbacMode: "default" | "custom";
  allowedSectionsJson: string;
  menuPermissionsJson: string | null;
  dataJson: string;
  createdAt: string;
  updatedAt: string;
}

function normalizeEmployeeForD1(input: Record<string, unknown>): NormalizedEmployeePayload | null {
  const empIdRaw = clampString(input.employeeId || input.id, 64).toUpperCase();
  if (!empIdRaw) return null;
  const docId = sanitizeId(empIdRaw, "EMP");
  const nowIso = new Date().toISOString();
  const employmentStatus = input.employmentStatus === "Inactive" ? "Inactive" : "Active";
  const rbacMode = input.rbacMode === "custom" ? "custom" : "default";
  const allowedSections = Array.isArray(input.allowedSections)
    ? input.allowedSections.filter((s): s is string => typeof s === "string").slice(0, 32)
    : [];
  const menuPermissions =
    rbacMode === "custom" && input.menuPermissions && typeof input.menuPermissions === "object"
      ? input.menuPermissions
      : undefined;
  const gradeRaw = clampString(input.employeeGrade, 32).toUpperCase();
  const normalizedObj: Record<string, unknown> = {
    ...input,
    id: docId,
    employeeId: empIdRaw,
    employeeName: clampString(input.employeeName, 160),
    department: clampString(input.department, 128, "-"),
    jobPosition: clampString(input.jobPosition, 128, "-"),
    role: clampString(input.role, 64, "Operator"),
    phoneNumber: clampString(input.phoneNumber, 64),
    employmentStatus,
    rbacMode,
    allowedSections,
    ...(gradeRaw ? { employeeGrade: gradeRaw } : {}),
    ...(menuPermissions ? { menuPermissions } : {}),
    createdAt: clampString(input.createdAt, 64, nowIso),
    updatedAt: clampString(input.updatedAt, 64, nowIso),
  };
  if (!gradeRaw) delete normalizedObj.employeeGrade;
  if (!menuPermissions) delete normalizedObj.menuPermissions;

  return {
    id: docId,
    employeeId: empIdRaw,
    employeeName: String(normalizedObj.employeeName),
    department: String(normalizedObj.department),
    jobPosition: String(normalizedObj.jobPosition),
    role: String(normalizedObj.role),
    employeeGrade: gradeRaw || null,
    phoneNumber: String(normalizedObj.phoneNumber),
    employmentStatus,
    rbacMode,
    allowedSectionsJson: JSON.stringify(allowedSections),
    menuPermissionsJson: menuPermissions ? JSON.stringify(menuPermissions) : null,
    dataJson: JSON.stringify(normalizedObj),
    createdAt: String(normalizedObj.createdAt),
    updatedAt: String(normalizedObj.updatedAt),
  };
}

async function upsertEmployeeRow(emp: NormalizedEmployeePayload): Promise<void> {
  await d1Query(
    `INSERT INTO wms_employees (
      id, employee_id, employee_name, department, job_position, role,
      employee_grade, phone_number, employment_status, rbac_mode,
      allowed_sections_json, menu_permissions_json, data_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      employee_id = excluded.employee_id,
      employee_name = excluded.employee_name,
      department = excluded.department,
      job_position = excluded.job_position,
      role = excluded.role,
      employee_grade = excluded.employee_grade,
      phone_number = excluded.phone_number,
      employment_status = excluded.employment_status,
      rbac_mode = excluded.rbac_mode,
      allowed_sections_json = excluded.allowed_sections_json,
      menu_permissions_json = excluded.menu_permissions_json,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at`,
    [
      emp.id,
      emp.employeeId,
      emp.employeeName,
      emp.department,
      emp.jobPosition,
      emp.role,
      emp.employeeGrade,
      emp.phoneNumber,
      emp.employmentStatus,
      emp.rbacMode,
      emp.allowedSectionsJson,
      emp.menuPermissionsJson,
      emp.dataJson,
      emp.createdAt,
      emp.updatedAt,
    ]
  );
}

async function readAdminTableCounts(): Promise<{
  employees: number;
  shiftSchedules: number;
  dailyAttendance: number;
  dailyOtPlans: number;
  warningLetters: number;
  settings: number;
}> {
  const [emp, shift, att, ot, wl, settings] = await Promise.all([
    d1Query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM wms_employees`),
    d1Query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM wms_weekly_shift_schedules`),
    d1Query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM wms_daily_attendance`),
    d1Query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM wms_daily_ot_plans`),
    d1Query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM wms_warning_letters`),
    d1Query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM wms_settings`),
  ]);
  return {
    employees: Number(emp.results[0]?.cnt || 0),
    shiftSchedules: Number(shift.results[0]?.cnt || 0),
    dailyAttendance: Number(att.results[0]?.cnt || 0),
    dailyOtPlans: Number(ot.results[0]?.cnt || 0),
    warningLetters: Number(wl.results[0]?.cnt || 0),
    settings: Number(settings.results[0]?.cnt || 0),
  };
}

export function createD1AdminRouter(options: D1AdminRouterOptions = {}): express.Router {
  const router = express.Router();
  const broadcast = options.broadcastSse;

  // Enforce no-store on all D1 API responses
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    next();
  });

  // Same-origin protection for mutating endpoints
  router.use((req, res, next) => {
    if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH" || req.method === "DELETE") {
      if (!isSameOriginMutation(req)) {
        res.status(403).json({ error: "Cross-origin mutation request denied." });
        return;
      }
    }
    next();
  });

  // Safe connection status endpoint (never returns secrets or IDs)
  router.get("/status", async (_req, res) => {
    const diag = getD1ConfigDiagnostic();
    if (!diag.configured) {
      res.json({
        configured: false,
        connected: false,
        tablesReady: false,
        diagnostics: {
          hasAccountId: diag.hasAccountId,
          hasDatabaseId: diag.hasDatabaseId,
          hasApiToken: diag.hasApiToken,
          accountIdFormatValid: diag.accountIdFormatValid,
          databaseIdFormatValid: diag.databaseIdFormatValid,
        },
      });
      return;
    }

    try {
      await ensureAdminD1Schema();
      const counts = await readAdminTableCounts();
      res.json({
        configured: true,
        connected: true,
        tablesReady: isAdminD1SchemaReady(),
        counts,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Ensure D1 schema exists (idempotent)
  router.post("/admin/init", async (_req, res) => {
    if (!isD1Configured()) {
      res.status(503).json({ error: "Cloudflare D1 is not configured.", code: "D1_NOT_CONFIGURED" });
      return;
    }
    try {
      await ensureAdminD1Schema(true);
      const counts = await readAdminTableCounts();
      res.json({ ok: true, tablesReady: true, counts });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Check which tables are empty so client can perform safe one-way read-only copy from Firestore
  router.get("/admin/migration-status", async (_req, res) => {
    try {
      await ensureAdminD1Schema();
      const counts = await readAdminTableCounts();
      res.json({
        ok: true,
        counts,
        needsEmployeeSeed: counts.employees === 0,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ==========================================================================
  // Employees (wms_employees)
  // ==========================================================================
  router.get("/admin/employees", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const dept = clampString(req.query.department, 128);
      const status = clampString(req.query.status, 32);
      const search = clampString(req.query.search, 128);

      const conditions: string[] = [];
      const params: Array<string | number | null> = [];

      if (dept) {
        conditions.push("department = ?");
        params.push(dept);
      }
      if (status === "Active" || status === "Inactive") {
        conditions.push("employment_status = ?");
        params.push(status);
      }
      if (search) {
        conditions.push("(employee_id LIKE ? OR employee_name LIKE ? OR job_position LIKE ?)");
        const pattern = `%${search}%`;
        params.push(pattern, pattern, pattern);
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const result = await d1Query<{ data_json: string }>(
        `SELECT data_json FROM wms_employees ${whereSql} ORDER BY employee_id ASC LIMIT 1000`,
        params
      );

      const employees = result.results
        .map((row) => safeParseJson<Record<string, unknown> | null>(row.data_json, null))
        .filter((item): item is Record<string, unknown> => item !== null);

      res.json({
        employees,
        count: employees.length,
        rowsRead: result.meta?.rows_read ?? null,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/admin/employees/:employeeId", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const rawId = clampString(req.params.employeeId, 128).toUpperCase();
      if (!rawId) {
        res.status(400).json({ error: "employeeId required" });
        return;
      }
      const docId = sanitizeId(rawId, "EMP");
      const result = await d1Query<{ data_json: string }>(
        `SELECT data_json FROM wms_employees WHERE id = ? OR employee_id = ? LIMIT 1`,
        [docId, rawId]
      );
      if (result.results.length === 0) {
        res.status(404).json({ error: "Employee not found" });
        return;
      }
      const employee = safeParseJson<Record<string, unknown> | null>(result.results[0].data_json, null);
      res.json({ employee });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/admin/employees/:employeeId", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const body = req.body;
      if (!body || typeof body !== "object") {
        res.status(400).json({ error: "Invalid employee payload" });
        return;
      }
      const mergedInput: Record<string, unknown> = {
        ...(body as Record<string, unknown>),
        employeeId: (body as Record<string, unknown>).employeeId || req.params.employeeId,
      };
      const normalized = normalizeEmployeeForD1(mergedInput);
      if (!normalized) {
        res.status(400).json({ error: "Valid employeeId is required" });
        return;
      }
      await upsertEmployeeRow(normalized);
      const saved = safeParseJson<Record<string, unknown>>(normalized.dataJson, {});
      broadcast?.("d1_admin_employees_updated", { updatedAt: normalized.updatedAt });
      res.json({ ok: true, employee: saved });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post("/admin/employees/sync", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const { upserts, deleteIds, seedOnly } = (req.body || {}) as {
        upserts?: unknown;
        deleteIds?: unknown;
        seedOnly?: boolean;
      };

      if (seedOnly) {
        const countRes = await d1Query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM wms_employees`);
        if (Number(countRes.results[0]?.cnt || 0) > 0) {
          res.json({ ok: true, skipped: true, reason: "already_populated" });
          return;
        }
      }

      const safeUpserts = Array.isArray(upserts) ? upserts.slice(0, MAX_EMPLOYEES_SYNC) : [];
      const safeDeleteIds = Array.isArray(deleteIds)
        ? deleteIds
            .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
            .slice(0, MAX_EMPLOYEES_SYNC)
        : [];

      let upsertedCount = 0;
      for (const raw of safeUpserts) {
        if (!raw || typeof raw !== "object") continue;
        const normalized = normalizeEmployeeForD1(raw as Record<string, unknown>);
        if (!normalized) continue;
        await upsertEmployeeRow(normalized);
        upsertedCount += 1;
      }

      let deletedCount = 0;
      if (!seedOnly) {
        for (const rawId of safeDeleteIds) {
          const docId = sanitizeId(rawId.toUpperCase(), "EMP");
          await d1Query(`DELETE FROM wms_employees WHERE id = ? OR employee_id = ?`, [
            docId,
            rawId.trim().toUpperCase(),
          ]);
          deletedCount += 1;
        }
      }

      broadcast?.("d1_admin_employees_updated", { updatedAt: new Date().toISOString() });
      res.json({ ok: true, upsertedCount, deletedCount });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/admin/employees/:employeeId", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const rawId = clampString(req.params.employeeId, 128).toUpperCase();
      if (!rawId) {
        res.status(400).json({ error: "employeeId required" });
        return;
      }
      const docId = sanitizeId(rawId, "EMP");
      await d1Query(`DELETE FROM wms_employees WHERE id = ? OR employee_id = ?`, [docId, rawId]);
      broadcast?.("d1_admin_employees_updated", { updatedAt: new Date().toISOString() });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ==========================================================================
  // Weekly Shift Schedules (wms_weekly_shift_schedules)
  // ==========================================================================
  router.get("/admin/shift-schedules", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const start = clampString(req.query.start, 10);
      const end = clampString(req.query.end, 10);
      if (!isValidYmd(start) || !isValidYmd(end)) {
        res.status(400).json({ error: "Valid start and end YYYY-MM-DD query params are required" });
        return;
      }
      const result = await d1Query<{
        id: string;
        week_start_ymd: string;
        week_end_ymd: string;
        work_pattern: string;
        entries_json: string;
        updated_at: string;
        updated_by: string | null;
      }>(
        `SELECT id, week_start_ymd, week_end_ymd, work_pattern, entries_json, updated_at, updated_by
         FROM wms_weekly_shift_schedules
         WHERE week_start_ymd >= ? AND week_start_ymd <= ?
         ORDER BY week_start_ymd ASC
         LIMIT 24`,
        [start, end]
      );

      const schedules = result.results.map((row) => ({
        id: row.id,
        weekStartYmd: row.week_start_ymd,
        weekEndYmd: row.week_end_ymd,
        workPattern: row.work_pattern === "mon_sun" ? "mon_sun" : "mon_sat",
        entries: safeParseJson<Record<string, unknown>>(row.entries_json, {}),
        updatedAt: row.updated_at,
        ...(row.updated_by ? { updatedBy: row.updated_by } : {}),
      }));
      res.json({ schedules });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/admin/shift-schedules/:weekStartYmd", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const weekStart = req.params.weekStartYmd;
      if (!isValidYmd(weekStart)) {
        res.status(400).json({ error: "Invalid weekStartYmd format (expected YYYY-MM-DD)" });
        return;
      }
      const result = await d1Query<{
        id: string;
        week_start_ymd: string;
        week_end_ymd: string;
        work_pattern: string;
        entries_json: string;
        updated_at: string;
        updated_by: string | null;
      }>(
        `SELECT id, week_start_ymd, week_end_ymd, work_pattern, entries_json, updated_at, updated_by
         FROM wms_weekly_shift_schedules
         WHERE id = ? OR week_start_ymd = ?
         LIMIT 1`,
        [weekStart, weekStart]
      );
      if (result.results.length === 0) {
        res.json({ schedule: null });
        return;
      }
      const row = result.results[0];
      res.json({
        schedule: {
          id: row.id,
          weekStartYmd: row.week_start_ymd,
          weekEndYmd: row.week_end_ymd,
          workPattern: row.work_pattern === "mon_sun" ? "mon_sun" : "mon_sat",
          entries: safeParseJson<Record<string, unknown>>(row.entries_json, {}),
          updatedAt: row.updated_at,
          ...(row.updated_by ? { updatedBy: row.updated_by } : {}),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/admin/shift-schedules/:weekStartYmd", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const weekStart = req.params.weekStartYmd;
      if (!isValidYmd(weekStart)) {
        res.status(400).json({ error: "Invalid weekStartYmd format" });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const weekEnd = isValidYmd(body.weekEndYmd) ? body.weekEndYmd : weekStart;
      const workPattern = body.workPattern === "mon_sun" ? "mon_sun" : "mon_sat";
      const entries = body.entries && typeof body.entries === "object" ? body.entries : {};
      const updatedAt = clampString(body.updatedAt, 64, new Date().toISOString());
      const updatedBy = clampString(body.updatedBy, 128) || null;

      await d1Query(
        `INSERT INTO wms_weekly_shift_schedules (
          id, week_start_ymd, week_end_ymd, work_pattern, entries_json, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          week_start_ymd = excluded.week_start_ymd,
          week_end_ymd = excluded.week_end_ymd,
          work_pattern = excluded.work_pattern,
          entries_json = excluded.entries_json,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by`,
        [weekStart, weekStart, weekEnd, workPattern, JSON.stringify(entries), updatedAt, updatedBy]
      );

      const saved = {
        id: weekStart,
        weekStartYmd: weekStart,
        weekEndYmd: weekEnd,
        workPattern,
        entries,
        updatedAt,
        ...(updatedBy ? { updatedBy } : {}),
      };
      broadcast?.("d1_admin_shift_updated", { weekStartYmd: weekStart, updatedAt });
      res.json({ ok: true, schedule: saved });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ==========================================================================
  // Daily Attendance (wms_daily_attendance)
  // ==========================================================================
  router.get("/admin/attendance", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const start = clampString(req.query.start, 10);
      const end = clampString(req.query.end, 10);
      if (!isValidYmd(start) || !isValidYmd(end)) {
        res.status(400).json({ error: "Valid start and end YYYY-MM-DD query params are required" });
        return;
      }
      const result = await d1Query<{
        id: string;
        date_ymd: string;
        entries_json: string;
        updated_at: string;
        updated_by: string | null;
      }>(
        `SELECT id, date_ymd, entries_json, updated_at, updated_by
         FROM wms_daily_attendance
         WHERE date_ymd >= ? AND date_ymd <= ?
         ORDER BY date_ymd ASC
         LIMIT 400`,
        [start, end]
      );

      const records = result.results.map((row) => ({
        id: row.id,
        dateYmd: row.date_ymd,
        entries: safeParseJson<Record<string, unknown>>(row.entries_json, {}),
        updatedAt: row.updated_at,
        ...(row.updated_by ? { updatedBy: row.updated_by } : {}),
      }));
      res.json({ records });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/admin/attendance/:dateYmd", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const dateYmd = req.params.dateYmd;
      if (!isValidYmd(dateYmd)) {
        res.status(400).json({ error: "Invalid dateYmd format (expected YYYY-MM-DD)" });
        return;
      }
      const result = await d1Query<{
        id: string;
        date_ymd: string;
        entries_json: string;
        updated_at: string;
        updated_by: string | null;
      }>(
        `SELECT id, date_ymd, entries_json, updated_at, updated_by
         FROM wms_daily_attendance
         WHERE id = ? OR date_ymd = ?
         LIMIT 1`,
        [dateYmd, dateYmd]
      );
      if (result.results.length === 0) {
        res.json({ record: null });
        return;
      }
      const row = result.results[0];
      res.json({
        record: {
          id: row.id,
          dateYmd: row.date_ymd,
          entries: safeParseJson<Record<string, unknown>>(row.entries_json, {}),
          updatedAt: row.updated_at,
          ...(row.updated_by ? { updatedBy: row.updated_by } : {}),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/admin/attendance/:dateYmd", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const dateYmd = req.params.dateYmd;
      if (!isValidYmd(dateYmd)) {
        res.status(400).json({ error: "Invalid dateYmd format" });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const entries = body.entries && typeof body.entries === "object" ? body.entries : {};
      const updatedAt = clampString(body.updatedAt, 64, new Date().toISOString());
      const updatedBy = clampString(body.updatedBy, 128) || null;

      await d1Query(
        `INSERT INTO wms_daily_attendance (id, date_ymd, entries_json, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           date_ymd = excluded.date_ymd,
           entries_json = excluded.entries_json,
           updated_at = excluded.updated_at,
           updated_by = excluded.updated_by`,
        [dateYmd, dateYmd, JSON.stringify(entries), updatedAt, updatedBy]
      );

      const saved = {
        id: dateYmd,
        dateYmd,
        entries,
        updatedAt,
        ...(updatedBy ? { updatedBy } : {}),
      };
      broadcast?.("d1_admin_attendance_updated", { dateYmd, updatedAt });
      res.json({ ok: true, record: saved });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ==========================================================================
  // Daily OT Plans (wms_daily_ot_plans)
  // ==========================================================================
  router.get("/admin/ot-plans", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const start = clampString(req.query.start, 10);
      const end = clampString(req.query.end, 10);
      if (!isValidYmd(start) || !isValidYmd(end)) {
        res.status(400).json({ error: "Valid start and end YYYY-MM-DD query params are required" });
        return;
      }
      const result = await d1Query<{
        id: string;
        date_ymd: string;
        entries_json: string;
        updated_at: string;
        updated_by: string | null;
      }>(
        `SELECT id, date_ymd, entries_json, updated_at, updated_by
         FROM wms_daily_ot_plans
         WHERE date_ymd >= ? AND date_ymd <= ?
         ORDER BY date_ymd ASC
         LIMIT 400`,
        [start, end]
      );

      const records = result.results.map((row) => ({
        id: row.id,
        dateYmd: row.date_ymd,
        entries: safeParseJson<Record<string, unknown>>(row.entries_json, {}),
        updatedAt: row.updated_at,
        ...(row.updated_by ? { updatedBy: row.updated_by } : {}),
      }));
      res.json({ records });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/admin/ot-plans/:dateYmd", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const dateYmd = req.params.dateYmd;
      if (!isValidYmd(dateYmd)) {
        res.status(400).json({ error: "Invalid dateYmd format (expected YYYY-MM-DD)" });
        return;
      }
      const result = await d1Query<{
        id: string;
        date_ymd: string;
        entries_json: string;
        updated_at: string;
        updated_by: string | null;
      }>(
        `SELECT id, date_ymd, entries_json, updated_at, updated_by
         FROM wms_daily_ot_plans
         WHERE id = ? OR date_ymd = ?
         LIMIT 1`,
        [dateYmd, dateYmd]
      );
      if (result.results.length === 0) {
        res.json({ record: null });
        return;
      }
      const row = result.results[0];
      res.json({
        record: {
          id: row.id,
          dateYmd: row.date_ymd,
          entries: safeParseJson<Record<string, unknown>>(row.entries_json, {}),
          updatedAt: row.updated_at,
          ...(row.updated_by ? { updatedBy: row.updated_by } : {}),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/admin/ot-plans/:dateYmd", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const dateYmd = req.params.dateYmd;
      if (!isValidYmd(dateYmd)) {
        res.status(400).json({ error: "Invalid dateYmd format" });
        return;
      }
      const body = (req.body || {}) as Record<string, unknown>;
      const entries = body.entries && typeof body.entries === "object" ? body.entries : {};
      const updatedAt = clampString(body.updatedAt, 64, new Date().toISOString());
      const updatedBy = clampString(body.updatedBy, 128) || null;

      await d1Query(
        `INSERT INTO wms_daily_ot_plans (id, date_ymd, entries_json, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           date_ymd = excluded.date_ymd,
           entries_json = excluded.entries_json,
           updated_at = excluded.updated_at,
           updated_by = excluded.updated_by`,
        [dateYmd, dateYmd, JSON.stringify(entries), updatedAt, updatedBy]
      );

      const saved = {
        id: dateYmd,
        dateYmd,
        entries,
        updatedAt,
        ...(updatedBy ? { updatedBy } : {}),
      };
      broadcast?.("d1_admin_ot_updated", { dateYmd, updatedAt });
      res.json({ ok: true, record: saved });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ==========================================================================
  // Admin Settings (allowlisted keys only: leave_types, ot_task_presets)
  // ==========================================================================
  router.get("/admin/settings/:key", async (req, res) => {
    try {
      const key = String(req.params.key || "").trim();
      if (!ALLOWED_SETTINGS_KEYS.has(key)) {
        res.status(400).json({ error: "Invalid settings key" });
        return;
      }
      await ensureAdminD1Schema();
      const result = await d1Query<{
        id: string;
        value_json: string;
        updated_at: string;
        updated_by: string | null;
      }>(`SELECT id, value_json, updated_at, updated_by FROM wms_settings WHERE id = ? LIMIT 1`, [
        key,
      ]);
      if (result.results.length === 0) {
        res.json({ setting: null });
        return;
      }
      const row = result.results[0];
      res.json({
        setting: {
          ...safeParseJson<Record<string, unknown>>(row.value_json, {}),
          id: row.id,
          updatedAt: row.updated_at,
          ...(row.updated_by ? { updatedBy: row.updated_by } : {}),
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/admin/settings/:key", async (req, res) => {
    try {
      const key = String(req.params.key || "").trim();
      if (!ALLOWED_SETTINGS_KEYS.has(key)) {
        res.status(400).json({ error: "Invalid settings key" });
        return;
      }
      await ensureAdminD1Schema();
      const body = (req.body || {}) as Record<string, unknown>;
      const updatedAt = clampString(body.updatedAt, 64, new Date().toISOString());
      const updatedBy = clampString(body.updatedBy, 128) || null;
      const valueObj = {
        ...body,
        id: key,
        updatedAt,
        ...(updatedBy ? { updatedBy } : {}),
      };

      await d1Query(
        `INSERT INTO wms_settings (id, value_json, updated_at, updated_by)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at,
           updated_by = excluded.updated_by`,
        [key, JSON.stringify(valueObj), updatedAt, updatedBy]
      );
      broadcast?.("d1_admin_settings_updated", { key, updatedAt });
      res.json({ ok: true, setting: valueObj });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ==========================================================================
  // Warning Letters (wms_warning_letters + chunked PDFs wms_warning_letter_files)
  // ==========================================================================
  router.get("/admin/warning-letters", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const limitNum = Math.min(500, Math.max(1, Number(req.query.limit) || 500));
      const employeeId = clampString(req.query.employeeId, 64);

      const result = employeeId
        ? await d1Query<{ data_json: string }>(
            `SELECT data_json FROM wms_warning_letters WHERE employee_id = ? ORDER BY issue_date DESC, created_at DESC LIMIT ?`,
            [employeeId, limitNum]
          )
        : await d1Query<{ data_json: string }>(
            `SELECT data_json FROM wms_warning_letters ORDER BY issue_date DESC, created_at DESC LIMIT ?`,
            [limitNum]
          );

      const records = result.results
        .map((row) => safeParseJson<Record<string, unknown> | null>(row.data_json, null))
        .filter((item): item is Record<string, unknown> => item !== null);
      res.json({ records });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/admin/warning-letters/:id", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const body = (req.body || {}) as Record<string, unknown>;
      const id = sanitizeId(req.params.id || body.id, "WL");
      if (!SAFE_ID_RE.test(id)) {
        res.status(400).json({ error: "Invalid warning letter ID" });
        return;
      }
      const nowIso = new Date().toISOString();
      const issueDate = isValidYmd(body.issueDate) ? body.issueDate : nowIso.slice(0, 10);
      const incidentDate = isValidYmd(body.incidentDate) ? body.incidentDate : issueDate;
      const expiryDate = isValidYmd(body.expiryDate) ? body.expiryDate : issueDate;
      const validityDays = Math.max(1, Math.min(3650, Math.round(Number(body.validityDays) || 365)));
      const status = body.status === "revoked" ? "revoked" : "active";
      const hasPdf = Boolean(body.hasPdf);
      const pdfFileName = hasPdf ? clampString(body.pdfFileName, 255) || null : null;
      const pdfFileSize = hasPdf && typeof body.pdfFileSize === "number" ? Math.min(10485760, Math.max(0, Math.round(body.pdfFileSize))) : null;
      const pdfChunkCount = hasPdf && typeof body.pdfChunkCount === "number" ? Math.min(MAX_PDF_CHUNKS, Math.max(0, Math.round(body.pdfChunkCount))) : null;
      const createdAt = clampString(body.createdAt, 64, nowIso);
      const updatedAt = clampString(body.updatedAt, 64, nowIso);
      const updatedBy = clampString(body.updatedBy, 128) || null;

      const normalized: Record<string, unknown> = {
        ...body,
        id,
        warningNo: clampString(body.warningNo, 64),
        employeeId: clampString(body.employeeId, 64, "-"),
        employeeName: clampString(body.employeeName, 128, "-"),
        department: clampString(body.department, 128),
        warningLevel: clampString(body.warningLevel, 32, "written_1"),
        category: clampString(body.category, 128),
        subject: clampString(body.subject, 200, "-"),
        incidentDate,
        issueDate,
        validityDays,
        expiryDate,
        issuedBy: clampString(body.issuedBy, 128, "Supervisor"),
        status,
        hasPdf,
        createdAt,
        updatedAt,
        ...(updatedBy ? { updatedBy } : {}),
      };
      if (hasPdf) {
        if (pdfFileName) normalized.pdfFileName = pdfFileName;
        if (pdfFileSize !== null) normalized.pdfFileSize = pdfFileSize;
        if (pdfChunkCount !== null) normalized.pdfChunkCount = pdfChunkCount;
      } else {
        delete normalized.pdfFileName;
        delete normalized.pdfFileSize;
        delete normalized.pdfChunkCount;
      }

      await d1Query(
        `INSERT INTO wms_warning_letters (
          id, warning_no, employee_id, employee_name, department, warning_level,
          category, subject, incident_date, issue_date, validity_days, expiry_date,
          issued_by, status, has_pdf, pdf_file_name, pdf_file_size, pdf_chunk_count,
          data_json, created_at, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          warning_no = excluded.warning_no,
          employee_id = excluded.employee_id,
          employee_name = excluded.employee_name,
          department = excluded.department,
          warning_level = excluded.warning_level,
          category = excluded.category,
          subject = excluded.subject,
          incident_date = excluded.incident_date,
          issue_date = excluded.issue_date,
          validity_days = excluded.validity_days,
          expiry_date = excluded.expiry_date,
          issued_by = excluded.issued_by,
          status = excluded.status,
          has_pdf = excluded.has_pdf,
          pdf_file_name = excluded.pdf_file_name,
          pdf_file_size = excluded.pdf_file_size,
          pdf_chunk_count = excluded.pdf_chunk_count,
          data_json = excluded.data_json,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by`,
        [
          id,
          String(normalized.warningNo),
          String(normalized.employeeId),
          String(normalized.employeeName),
          String(normalized.department),
          String(normalized.warningLevel),
          String(normalized.category),
          String(normalized.subject),
          incidentDate,
          issueDate,
          validityDays,
          expiryDate,
          String(normalized.issuedBy),
          status,
          hasPdf ? 1 : 0,
          pdfFileName,
          pdfFileSize,
          pdfChunkCount,
          JSON.stringify(normalized),
          createdAt,
          updatedAt,
          updatedBy,
        ]
      );
      broadcast?.("d1_admin_warnings_updated", { id, updatedAt });
      res.json({ ok: true, record: normalized });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/admin/warning-letters/:id", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const id = sanitizeId(req.params.id, "WL");
      await d1Query(`DELETE FROM wms_warning_letter_files WHERE warning_id = ?`, [id]);
      await d1Query(`DELETE FROM wms_warning_letters WHERE id = ?`, [id]);
      broadcast?.("d1_admin_warnings_updated", { id, deleted: true, updatedAt: new Date().toISOString() });
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.put("/admin/warning-letters/:id/pdf", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const warningId = sanitizeId(req.params.id, "WL");
      const { fileName, chunks } = (req.body || {}) as { fileName?: unknown; chunks?: unknown };
      if (!Array.isArray(chunks) || chunks.length === 0 || chunks.length > MAX_PDF_CHUNKS) {
        res.status(400).json({ error: "PDF chunks array must contain 1 to 24 chunks" });
        return;
      }
      const cleanFileName = clampString(fileName, 255, `${warningId}.pdf`);
      const nowIso = new Date().toISOString();

      // Replace existing chunks atomically (delete then insert each validated chunk)
      await d1Query(`DELETE FROM wms_warning_letter_files WHERE warning_id = ?`, [warningId]);

      for (let i = 0; i < chunks.length; i += 1) {
        const piece = chunks[i];
        if (typeof piece !== "string" || !piece || piece.length > MAX_PDF_CHUNK_LEN) {
          res.status(400).json({ error: "Invalid PDF chunk payload" });
          return;
        }
        const chunkId = sanitizeId(`${warningId}_chunk_${i}`, "WLF");
        await d1Query(
          `INSERT INTO wms_warning_letter_files (
            id, warning_id, chunk_index, total_chunks, file_name, mime_type, data, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [chunkId, warningId, i, chunks.length, cleanFileName, "application/pdf", piece, nowIso]
        );
      }

      res.json({ ok: true, chunkCount: chunks.length, fileName: cleanFileName });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get("/admin/warning-letters/:id/pdf", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const warningId = sanitizeId(req.params.id, "WL");
      const result = await d1Query<{
        chunk_index: number;
        total_chunks: number;
        file_name: string;
        data: string;
      }>(
        `SELECT chunk_index, total_chunks, file_name, data
         FROM wms_warning_letter_files
         WHERE warning_id = ?
         ORDER BY chunk_index ASC`,
        [warningId]
      );
      if (result.results.length === 0) {
        res.status(404).json({ error: "PDF not found" });
        return;
      }
      const fileName = result.results[0].file_name || `${warningId}.pdf`;
      const base64 = result.results.map((r) => r.data).join("");
      res.json({ ok: true, fileName, base64 });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.delete("/admin/warning-letters/:id/pdf", async (req, res) => {
    try {
      await ensureAdminD1Schema();
      const warningId = sanitizeId(req.params.id, "WL");
      await d1Query(`DELETE FROM wms_warning_letter_files WHERE warning_id = ?`, [warningId]);
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}
