/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-side Cloudflare D1 REST API Client.
 * Reads credentials strictly from process.env (never hardcoded, never exposed to client).
 * Uses parameterized SQL queries with "?" placeholders for all data operations.
 */

export type D1Param = string | number | boolean | null;

export interface D1QueryMeta {
  changes?: number;
  duration?: number;
  last_row_id?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1QueryResult<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta?: D1QueryMeta;
}

interface D1ApiResponse<T = Record<string, unknown>> {
  success: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  messages?: Array<{ code?: number; message?: string }>;
  result?: Array<D1QueryResult<T>>;
}

interface D1Config {
  accountId: string;
  databaseId: string;
  apiToken: string;
}

const ACCOUNT_ID_RE = /^[a-f0-9]{16,64}$/i;
const DATABASE_ID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const REQUEST_TIMEOUT_MS = 15_000;

function readD1Config(): D1Config | null {
  const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const databaseId = String(process.env.CLOUDFLARE_D1_DATABASE_ID || "").trim();
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || "").trim();

  if (!accountId || !databaseId || !apiToken) {
    return null;
  }
  if (!ACCOUNT_ID_RE.test(accountId) || !DATABASE_ID_RE.test(databaseId)) {
    return null;
  }
  return { accountId, databaseId, apiToken };
}

export function isD1Configured(): boolean {
  return readD1Config() !== null;
}

export function getD1ConfigDiagnostic(): {
  configured: boolean;
  hasAccountId: boolean;
  hasDatabaseId: boolean;
  hasApiToken: boolean;
  accountIdFormatValid: boolean;
  databaseIdFormatValid: boolean;
} {
  const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const databaseId = String(process.env.CLOUDFLARE_D1_DATABASE_ID || "").trim();
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || "").trim();
  const accountIdFormatValid = Boolean(accountId) && ACCOUNT_ID_RE.test(accountId);
  const databaseIdFormatValid = Boolean(databaseId) && DATABASE_ID_RE.test(databaseId);
  return {
    configured: Boolean(accountId && databaseId && apiToken && accountIdFormatValid && databaseIdFormatValid),
    hasAccountId: Boolean(accountId),
    hasDatabaseId: Boolean(databaseId),
    hasApiToken: Boolean(apiToken),
    accountIdFormatValid,
    databaseIdFormatValid,
  };
}

export class D1NotConfiguredError extends Error {
  constructor() {
    super("Cloudflare D1 environment variables are not configured on the server.");
    this.name = "D1NotConfiguredError";
  }
}

export class D1DatabaseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "D1DatabaseError";
  }
}

function buildD1QueryUrl(cfg: D1Config): string {
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database/${encodeURIComponent(cfg.databaseId)}/query`;
}

function normalizeParam(value: D1Param | undefined): string | number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  return value;
}

/**
 * Execute a single parameterized SQL query against Cloudflare D1.
 */
export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: D1Param[] = []
): Promise<D1QueryResult<T>> {
  const cfg = readD1Config();
  if (!cfg) {
    throw new D1NotConfiguredError();
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(buildD1QueryUrl(cfg), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sql,
        params: params.map(normalizeParam),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      console.error("Cloudflare D1 HTTP error:", response.status, errorText.slice(0, 300));
      if (response.status === 401 || response.status === 403) {
        throw new D1DatabaseError("Cloudflare D1 authentication failed. Please check API token permissions.");
      }
      if (response.status === 429) {
        throw new D1DatabaseError("Cloudflare D1 daily quota or rate limit exceeded.");
      }
      throw new D1DatabaseError("Cloudflare D1 query request failed.");
    }

    const payload = (await response.json()) as D1ApiResponse<T>;
    if (!payload?.success || !Array.isArray(payload.result) || payload.result.length === 0) {
      const firstErr = payload?.errors?.[0]?.message || "Unknown D1 error";
      console.error("Cloudflare D1 API error:", firstErr);
      throw new D1DatabaseError("Cloudflare D1 returned an error while executing the query.");
    }

    const first = payload.result[0];
    if (!first.success) {
      console.error("Cloudflare D1 statement failed");
      throw new D1DatabaseError("Cloudflare D1 statement execution failed.");
    }

    return {
      results: Array.isArray(first.results) ? first.results : [],
      success: true,
      meta: first.meta,
    };
  } catch (err) {
    if (err instanceof D1NotConfiguredError || err instanceof D1DatabaseError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new D1DatabaseError("Cloudflare D1 request timed out.", { cause: err });
    }
    console.error("Cloudflare D1 network error:", err instanceof Error ? err.message : err);
    throw new D1DatabaseError("Unable to reach Cloudflare D1.", { cause: err });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Execute multiple SQL statements sequentially using individual parameterized calls
 * so D1 REST API compatibility is preserved across all statement types.
 */
export async function d1RunStatements(
  statements: Array<{ sql: string; params?: D1Param[] }>
): Promise<void> {
  for (const stmt of statements) {
    await d1Query(stmt.sql, stmt.params || []);
  }
}

const ADMIN_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS wms_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS wms_employees (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL UNIQUE,
    employee_name TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '-',
    job_position TEXT NOT NULL DEFAULT '-',
    role TEXT NOT NULL DEFAULT 'Operator',
    employee_grade TEXT,
    phone_number TEXT NOT NULL DEFAULT '',
    employment_status TEXT NOT NULL DEFAULT 'Active',
    rbac_mode TEXT NOT NULL DEFAULT 'default',
    allowed_sections_json TEXT NOT NULL DEFAULT '[]',
    menu_permissions_json TEXT,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wms_employees_department ON wms_employees(department)`,
  `CREATE INDEX IF NOT EXISTS idx_wms_employees_status ON wms_employees(employment_status)`,
  `CREATE INDEX IF NOT EXISTS idx_wms_employees_updated ON wms_employees(updated_at)`,
  `CREATE TABLE IF NOT EXISTS wms_weekly_shift_schedules (
    id TEXT PRIMARY KEY,
    week_start_ymd TEXT NOT NULL UNIQUE,
    week_end_ymd TEXT NOT NULL,
    work_pattern TEXT NOT NULL DEFAULT 'mon_sat',
    entries_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wms_weekly_shift_start ON wms_weekly_shift_schedules(week_start_ymd)`,
  `CREATE TABLE IF NOT EXISTS wms_daily_attendance (
    id TEXT PRIMARY KEY,
    date_ymd TEXT NOT NULL UNIQUE,
    entries_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wms_daily_attendance_date ON wms_daily_attendance(date_ymd)`,
  `CREATE TABLE IF NOT EXISTS wms_daily_ot_plans (
    id TEXT PRIMARY KEY,
    date_ymd TEXT NOT NULL UNIQUE,
    entries_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wms_daily_ot_plans_date ON wms_daily_ot_plans(date_ymd)`,
  `CREATE TABLE IF NOT EXISTS wms_settings (
    id TEXT PRIMARY KEY,
    value_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS wms_warning_letters (
    id TEXT PRIMARY KEY,
    warning_no TEXT NOT NULL DEFAULT '',
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    warning_level TEXT NOT NULL DEFAULT 'written_1',
    category TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    incident_date TEXT NOT NULL DEFAULT '',
    issue_date TEXT NOT NULL,
    validity_days INTEGER NOT NULL DEFAULT 365,
    expiry_date TEXT NOT NULL DEFAULT '',
    issued_by TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    has_pdf INTEGER NOT NULL DEFAULT 0,
    pdf_file_name TEXT,
    pdf_file_size INTEGER,
    pdf_chunk_count INTEGER,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT '',
    updated_by TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wms_warning_letters_emp ON wms_warning_letters(employee_id)`,
  `CREATE INDEX IF NOT EXISTS idx_wms_warning_letters_issue ON wms_warning_letters(issue_date)`,
  `CREATE INDEX IF NOT EXISTS idx_wms_warning_letters_status ON wms_warning_letters(status)`,
  `CREATE TABLE IF NOT EXISTS wms_warning_letter_files (
    id TEXT PRIMARY KEY,
    warning_id TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL,
    file_name TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL DEFAULT 'application/pdf',
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wms_warning_files_warning ON wms_warning_letter_files(warning_id, chunk_index)`,
];

let schemaReadyPromise: Promise<void> | null = null;
let schemaInitialized = false;

/**
 * Lazily ensures all Admin & Workforce tables and indexes exist in Cloudflare D1.
 * Safe and idempotent (`CREATE TABLE IF NOT EXISTS`). Never runs on startup before a request arrives.
 */
export async function ensureAdminD1Schema(force = false): Promise<void> {
  if (!isD1Configured()) {
    throw new D1NotConfiguredError();
  }
  if (schemaInitialized && !force) {
    return;
  }
  if (schemaReadyPromise && !force) {
    return schemaReadyPromise;
  }

  schemaReadyPromise = (async () => {
    try {
      for (const sql of ADMIN_SCHEMA_STATEMENTS) {
        await d1Query(sql);
      }
      await d1Query(
        `INSERT INTO wms_meta (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        ["admin_schema_version", "1", new Date().toISOString()]
      );
      schemaInitialized = true;
    } finally {
      schemaReadyPromise = null;
    }
  })();

  return schemaReadyPromise;
}

export function isAdminD1SchemaReady(): boolean {
  return schemaInitialized;
}

const RM_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS wms_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rm_stock (
    id TEXT PRIMARY KEY,
    batch TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    scan_timestamp TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rm_stock_status ON rm_stock(status)`,
  `CREATE INDEX IF NOT EXISTS idx_rm_stock_batch ON rm_stock(batch)`,
  `CREATE INDEX IF NOT EXISTS idx_rm_stock_updated ON rm_stock(updated_at)`,
  `CREATE TABLE IF NOT EXISTS rm_transactions (
    id TEXT PRIMARY KEY,
    tx_date TEXT NOT NULL DEFAULT '',
    tx_type TEXT NOT NULL DEFAULT '',
    batch TEXT NOT NULL DEFAULT '',
    order_no TEXT NOT NULL DEFAULT '',
    tx_timestamp TEXT NOT NULL DEFAULT '',
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rm_tx_date ON rm_transactions(tx_date)`,
  `CREATE INDEX IF NOT EXISTS idx_rm_tx_timestamp ON rm_transactions(tx_timestamp)`,
  `CREATE TABLE IF NOT EXISTS rm_staging (
    id TEXT PRIMARY KEY,
    order_no TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rm_staging_order_no ON rm_staging(order_no)`,
  `CREATE INDEX IF NOT EXISTS idx_rm_staging_updated ON rm_staging(updated_at)`,
  `CREATE TABLE IF NOT EXISTS rm_layouts (
    id TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rm_sap_chunks (
    id TEXT PRIMARY KEY,
    chunk_index INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL DEFAULT 1,
    total_items INTEGER NOT NULL DEFAULT 0,
    item_count INTEGER NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rm_sap_chunks_idx ON rm_sap_chunks(chunk_index)`,
];

let rmSchemaReadyPromise: Promise<void> | null = null;
let rmSchemaInitialized = false;

/**
 * Lazily ensures all RM Steel Sheet tables and indexes exist in Cloudflare D1.
 * Safe and idempotent (`CREATE TABLE IF NOT EXISTS`). Never runs on startup before a request arrives.
 */
export async function ensureRmD1Schema(force = false): Promise<void> {
  if (!isD1Configured()) {
    throw new D1NotConfiguredError();
  }
  if (rmSchemaInitialized && !force) {
    return;
  }
  if (rmSchemaReadyPromise && !force) {
    return rmSchemaReadyPromise;
  }

  rmSchemaReadyPromise = (async () => {
    try {
      for (const sql of RM_SCHEMA_STATEMENTS) {
        await d1Query(sql);
      }
      await d1Query(
        `INSERT INTO wms_meta (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        ["rm_schema_version", "1", new Date().toISOString()]
      );
      rmSchemaInitialized = true;
    } finally {
      rmSchemaReadyPromise = null;
    }
  })();

  return rmSchemaReadyPromise;
}

export function isRmD1SchemaReady(): boolean {
  return rmSchemaInitialized;
}

const COIL_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS wms_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS coil_stock (
    id TEXT PRIMARY KEY,
    batch TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    scan_timestamp TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coil_stock_status ON coil_stock(status)`,
  `CREATE INDEX IF NOT EXISTS idx_coil_stock_batch ON coil_stock(batch)`,
  `CREATE INDEX IF NOT EXISTS idx_coil_stock_updated ON coil_stock(updated_at)`,
  `CREATE TABLE IF NOT EXISTS coil_transactions (
    id TEXT PRIMARY KEY,
    tx_date TEXT NOT NULL DEFAULT '',
    tx_type TEXT NOT NULL DEFAULT '',
    batch TEXT NOT NULL DEFAULT '',
    order_no TEXT NOT NULL DEFAULT '',
    tx_timestamp TEXT NOT NULL DEFAULT '',
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coil_tx_date ON coil_transactions(tx_date)`,
  `CREATE INDEX IF NOT EXISTS idx_coil_tx_timestamp ON coil_transactions(tx_timestamp)`,
  `CREATE TABLE IF NOT EXISTS coil_staging (
    id TEXT PRIMARY KEY,
    order_no TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coil_staging_order_no ON coil_staging(order_no)`,
  `CREATE INDEX IF NOT EXISTS idx_coil_staging_updated ON coil_staging(updated_at)`,
  `CREATE TABLE IF NOT EXISTS coil_layouts (
    id TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS coil_sap_chunks (
    id TEXT PRIMARY KEY,
    chunk_index INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL DEFAULT 1,
    total_items INTEGER NOT NULL DEFAULT 0,
    item_count INTEGER NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coil_sap_chunks_idx ON coil_sap_chunks(chunk_index)`,
  `CREATE TABLE IF NOT EXISTS coil_inbound_plans (
    id TEXT PRIMARY KEY,
    deliv_date_ymd TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coil_inbound_date ON coil_inbound_plans(deliv_date_ymd)`,
];

let coilSchemaReadyPromise: Promise<void> | null = null;
let coilSchemaInitialized = false;

/**
 * Lazily ensures all Steel Coil tables and indexes exist in Cloudflare D1.
 * Safe and idempotent (`CREATE TABLE IF NOT EXISTS`). Never runs on startup before a request arrives.
 */
export async function ensureCoilD1Schema(force = false): Promise<void> {
  if (!isD1Configured()) {
    throw new D1NotConfiguredError();
  }
  if (coilSchemaInitialized && !force) {
    return;
  }
  if (coilSchemaReadyPromise && !force) {
    return coilSchemaReadyPromise;
  }

  coilSchemaReadyPromise = (async () => {
    try {
      for (const sql of COIL_SCHEMA_STATEMENTS) {
        await d1Query(sql);
      }
      await d1Query(
        `INSERT INTO wms_meta (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        ["coil_schema_version", "1", new Date().toISOString()]
      );
      coilSchemaInitialized = true;
    } finally {
      coilSchemaReadyPromise = null;
    }
  })();

  return coilSchemaReadyPromise;
}

export function isCoilD1SchemaReady(): boolean {
  return coilSchemaInitialized;
}

const SLIT_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS wms_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS slit_inbound (
    id TEXT PRIMARY KEY,
    batch TEXT NOT NULL DEFAULT '',
    scan_date TEXT NOT NULL DEFAULT '',
    scan_timestamp TEXT NOT NULL DEFAULT '',
    weight_kg REAL NOT NULL DEFAULT 0,
    location TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_slit_inbound_date ON slit_inbound(scan_date)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_inbound_ts ON slit_inbound(scan_timestamp)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_inbound_batch ON slit_inbound(batch)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_inbound_weight ON slit_inbound(weight_kg)`,
  `CREATE TABLE IF NOT EXISTS slit_outbound (
    id TEXT PRIMARY KEY,
    batch TEXT NOT NULL DEFAULT '',
    order_no TEXT NOT NULL DEFAULT '',
    scan_date TEXT NOT NULL DEFAULT '',
    scan_timestamp TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_slit_outbound_date ON slit_outbound(scan_date)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_outbound_ts ON slit_outbound(scan_timestamp)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_outbound_batch ON slit_outbound(batch)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_outbound_order ON slit_outbound(order_no)`,
  `CREATE TABLE IF NOT EXISTS slit_picklists (
    id TEXT PRIMARY KEY,
    order_no TEXT NOT NULL DEFAULT '',
    created_date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_slit_picklists_order ON slit_picklists(order_no)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_picklists_date ON slit_picklists(created_date)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_picklists_updated ON slit_picklists(updated_at)`,
  `CREATE TABLE IF NOT EXISTS slit_sap_chunks (
    id TEXT PRIMARY KEY,
    chunk_index INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL DEFAULT 1,
    total_items INTEGER NOT NULL DEFAULT 0,
    item_count INTEGER NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_slit_sap_chunks_idx ON slit_sap_chunks(chunk_index)`,
  `CREATE TABLE IF NOT EXISTS slit_configs (
    id TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS slit_equipment_items (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ready',
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_slit_eq_items_status ON slit_equipment_items(status)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_eq_items_created ON slit_equipment_items(created_at)`,
  `CREATE TABLE IF NOT EXISTS slit_equipment_logs (
    id TEXT PRIMARY KEY,
    equipment_id TEXT NOT NULL DEFAULT '',
    inspection_date TEXT NOT NULL DEFAULT '',
    timestamp TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_slit_eq_logs_ts ON slit_equipment_logs(timestamp)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_eq_logs_eq ON slit_equipment_logs(equipment_id)`,
  `CREATE TABLE IF NOT EXISTS slit_workforce_assignments (
    id TEXT PRIMARY KEY,
    working_date TEXT NOT NULL DEFAULT '',
    shift TEXT NOT NULL DEFAULT 'day',
    status TEXT NOT NULL DEFAULT 'active',
    updated_at TEXT NOT NULL,
    data_json TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_slit_wf_date ON slit_workforce_assignments(working_date)`,
  `CREATE INDEX IF NOT EXISTS idx_slit_wf_updated ON slit_workforce_assignments(updated_at)`,
];

let slitSchemaReadyPromise: Promise<void> | null = null;
let slitSchemaInitialized = false;

/**
 * Lazily ensures all Slit/Film tables and indexes exist in Cloudflare D1.
 * Safe and idempotent (`CREATE TABLE IF NOT EXISTS`). Never runs on startup before a request arrives.
 */
export async function ensureSlitD1Schema(force = false): Promise<void> {
  if (!isD1Configured()) {
    throw new D1NotConfiguredError();
  }
  if (slitSchemaInitialized && !force) {
    return;
  }
  if (slitSchemaReadyPromise && !force) {
    return slitSchemaReadyPromise;
  }

  slitSchemaReadyPromise = (async () => {
    try {
      for (const sql of SLIT_SCHEMA_STATEMENTS) {
        await d1Query(sql);
      }
      await d1Query(
        `INSERT INTO wms_meta (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        ["slit_schema_version", "1", new Date().toISOString()]
      );
      slitSchemaInitialized = true;
    } finally {
      slitSchemaReadyPromise = null;
    }
  })();

  return slitSchemaReadyPromise;
}

export function isSlitD1SchemaReady(): boolean {
  return slitSchemaInitialized;
}



