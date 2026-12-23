/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-side adapter for Cloudflare D1 Admin & Workforce API routes (/api/d1/*).
 * Includes SSE live update subscription and safe ONE-WAY read-only copy from
 * existing Firestore Admin collections into D1 (never writes to or deletes Firestore).
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  memoryLocalCache,
  query,
  type Firestore,
} from "firebase/firestore";
import { app, dbAdmin as db } from "./firebase";

const ORIGINAL_SOURCE_DB_ID = "ai-studio-remixtmtwmswareh-7d0f7add-9811-478f-92f1-4628735ba81d";
let cachedOriginalReadOnlyDb: Firestore | null = null;

export function getOriginalReadOnlyDb(): Firestore {
  if (cachedOriginalReadOnlyDb) return cachedOriginalReadOnlyDb;
  try {
    cachedOriginalReadOnlyDb = initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
      },
      ORIGINAL_SOURCE_DB_ID
    );
  } catch {
    cachedOriginalReadOnlyDb = getFirestore(app, ORIGINAL_SOURCE_DB_ID);
  }
  return cachedOriginalReadOnlyDb;
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let index = 0;
  const count = Math.min(concurrency, items.length);
  const runners = Array.from({ length: count }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

export interface D1StatusResponse {
  configured: boolean;
  connected: boolean;
  tablesReady: boolean;
  counts?: {
    employees: number;
    shiftSchedules: number;
    dailyAttendance: number;
    dailyOtPlans: number;
    warningLetters: number;
    settings: number;
  };
  diagnostics?: {
    hasAccountId: boolean;
    hasDatabaseId: boolean;
    hasApiToken: boolean;
    accountIdFormatValid: boolean;
    databaseIdFormatValid: boolean;
  };
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 12_000;
let cachedStatus: { data: D1StatusResponse; fetchedAt: number } | null = null;
const STATUS_TTL_MS = 60_000;

export async function d1FetchJson<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const errMsg =
        (json as { error?: string } | null)?.error ||
        `D1 API request failed (${res.status})`;
      const err = new Error(errMsg) as Error & { status?: number; code?: string };
      err.status = res.status;
      err.code = (json as { code?: string } | null)?.code;
      throw err;
    }
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getD1AdminStatus(forceRefresh = false): Promise<D1StatusResponse> {
  if (!forceRefresh && cachedStatus && Date.now() - cachedStatus.fetchedAt < STATUS_TTL_MS) {
    return cachedStatus.data;
  }
  try {
    const data = await d1FetchJson<D1StatusResponse>("/api/d1/status", { method: "GET" }, 10_000);
    cachedStatus = { data, fetchedAt: Date.now() };
    return data;
  } catch (err) {
    const fallback: D1StatusResponse = {
      configured: false,
      connected: false,
      tablesReady: false,
      error: err instanceof Error ? err.message : "Unable to check Cloudflare D1 status",
    };
    return fallback;
  }
}

export function invalidateD1StatusCache(): void {
  cachedStatus = null;
}

// Shared SSE listener for Admin & Workforce live updates via server.ts (0 Firestore reads!)
type D1EventCallback = (payload: Record<string, unknown>) => void;
const sseListeners = new Map<string, Set<D1EventCallback>>();
let sharedEventSource: EventSource | null = null;
const ADMIN_SSE_EVENTS = [
  "d1_admin_employees_updated",
  "d1_admin_shift_updated",
  "d1_admin_attendance_updated",
  "d1_admin_ot_updated",
  "d1_admin_settings_updated",
  "d1_admin_warnings_updated",
  "d1_rm_stock_updated",
  "d1_rm_tx_updated",
  "d1_rm_staging_updated",
  "d1_rm_layouts_updated",
  "d1_rm_sap_updated",
  "d1_coil_stock_updated",
  "d1_coil_tx_updated",
  "d1_coil_staging_updated",
  "d1_coil_layouts_updated",
  "d1_coil_sap_updated",
  "d1_coil_inbound_plans_updated",
  "d1_slit_inbound_updated",
  "d1_slit_outbound_updated",
  "d1_slit_picklists_updated",
  "d1_slit_sap_updated",
  "d1_slit_configs_updated",
  "d1_slit_equipment_updated",
  "d1_slit_workforce_updated",
];

function ensureSharedEventSource(): void {
  if (typeof window === "undefined" || typeof EventSource === "undefined") return;
  if (sharedEventSource) return;

  try {
    const es = new EventSource("/api/space-config/stream");
    for (const eventName of ADMIN_SSE_EVENTS) {
      es.addEventListener(eventName, (ev) => {
        const set = sseListeners.get(eventName);
        if (!set || set.size === 0) return;
        let payload: Record<string, unknown> = {};
        try {
          payload = JSON.parse((ev as MessageEvent).data || "{}") as Record<string, unknown>;
        } catch {
          payload = {};
        }
        set.forEach((cb) => {
          try {
            cb(payload);
          } catch {
            // ignore listener error
          }
        });
      });
    }
    es.onerror = () => {
      // Browser auto-reconnects EventSource automatically
    };
    sharedEventSource = es;
  } catch {
    // Ignore SSE setup error in restricted environments
  }
}

export function subscribeD1AdminEvent(eventName: string, cb: D1EventCallback): () => void {
  let set = sseListeners.get(eventName);
  if (!set) {
    set = new Set();
    sseListeners.set(eventName, set);
  }
  set.add(cb);
  ensureSharedEventSource();

  return () => {
    set?.delete(cb);
  };
}

export interface D1CopySummary {
  employees: number;
  shiftSchedules: number;
  dailyAttendance: number;
  dailyOtPlans: number;
  warningLetters: number;
  warningPdfs: number;
  settings: number;
  sourceDb: "current" | "original";
}

/**
 * Safe ONE-WAY copy from existing Firebase Firestore Admin & Workforce collections
 * into Cloudflare D1. ONLY performs read calls (`getDocs`/`getDoc`) on Firestore —
 * NEVER writes, modifies, or deletes any document in Firestore.
 *
 * When the remixed database has no employee records yet, automatically reads
 * (strictly read-only, memory cache only) from the original Firestore database.
 */
export async function copyFirestoreAdminToD1ReadOnly(options?: {
  onProgress?: (msg: string) => void;
}): Promise<D1CopySummary> {
  const report = (msg: string) => options?.onProgress?.(msg);
  const summary: D1CopySummary = {
    employees: 0,
    shiftSchedules: 0,
    dailyAttendance: 0,
    dailyOtPlans: 0,
    warningLetters: 0,
    warningPdfs: 0,
    settings: 0,
    sourceDb: "current",
  };

  report("กำลังเตรียมตารางข้อมูลใน Cloudflare D1...");
  await d1FetchJson("/api/d1/admin/init", { method: "POST" }, 30_000);

  // Determine read-only source DB (check current remix DB first; fall back to original DB if empty)
  let sourceDb: Firestore = db;
  let empSnap = await getDocs(collection(db, "wms_employees")).catch(() => null);
  if (!empSnap || empSnap.empty) {
    report("ไม่พบข้อมูลในฐานข้อมูลชุด Remix — กำลังอ่านข้อมูลเดิม (อ่านอย่างเดียว)...");
    const origDb = getOriginalReadOnlyDb();
    const origEmpSnap = await getDocs(collection(origDb, "wms_employees"));
    if (!origEmpSnap.empty) {
      sourceDb = origDb;
      empSnap = origEmpSnap;
      summary.sourceDb = "original";
    } else if (!empSnap) {
      empSnap = origEmpSnap;
    }
  }

  // 1. Employees (read-only from Firestore -> D1 in small batches to avoid timeouts)
  report("กำลังคัดลอกทะเบียนพนักงานและสิทธิ์ RBAC (อ่านอย่างเดียวจาก Firebase)...");
  const empRows = empSnap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id }));
  const EMP_BATCH_SIZE = 20;
  for (let i = 0; i < empRows.length; i += EMP_BATCH_SIZE) {
    const batch = empRows.slice(i, i + EMP_BATCH_SIZE);
    const res = await d1FetchJson<{ upsertedCount: number }>(
      "/api/d1/admin/employees/sync",
      {
        method: "POST",
        body: JSON.stringify({ upserts: batch, deleteIds: [] }),
      },
      30_000
    );
    summary.employees += res.upsertedCount || batch.length;
  }

  // 2. Weekly Shift Schedules
  report("กำลังคัดลอกตารางกะทำงานรายสัปดาห์...");
  const shiftSnap = await getDocs(query(collection(sourceDb, "wms_weekly_shift_schedules"), limit(120)));
  await runWithConcurrency(shiftSnap.docs, 4, async (d) => {
    const data = d.data() as Record<string, unknown>;
    const weekStart = String(data.weekStartYmd || d.id).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return;
    await d1FetchJson(`/api/d1/admin/shift-schedules/${encodeURIComponent(weekStart)}`, {
      method: "PUT",
      body: JSON.stringify({ ...data, id: weekStart, weekStartYmd: weekStart }),
    });
    summary.shiftSchedules += 1;
  });

  // 3. Daily Attendance
  report("กำลังคัดลอกประวัติเช็คชื่อประจำวัน...");
  const attSnap = await getDocs(query(collection(sourceDb, "wms_daily_attendance"), limit(500)));
  await runWithConcurrency(attSnap.docs, 4, async (d) => {
    const data = d.data() as Record<string, unknown>;
    const dateYmd = String(data.dateYmd || d.id).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) return;
    await d1FetchJson(`/api/d1/admin/attendance/${encodeURIComponent(dateYmd)}`, {
      method: "PUT",
      body: JSON.stringify({ ...data, id: dateYmd, dateYmd }),
    });
    summary.dailyAttendance += 1;
  });

  // 4. Daily OT Plans
  report("กำลังคัดลอกแผนทำงานล่วงเวลา (OT)...");
  const otSnap = await getDocs(query(collection(sourceDb, "wms_daily_ot_plans"), limit(500)));
  await runWithConcurrency(otSnap.docs, 4, async (d) => {
    const data = d.data() as Record<string, unknown>;
    const dateYmd = String(data.dateYmd || d.id).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) return;
    await d1FetchJson(`/api/d1/admin/ot-plans/${encodeURIComponent(dateYmd)}`, {
      method: "PUT",
      body: JSON.stringify({ ...data, id: dateYmd, dateYmd }),
    });
    summary.dailyOtPlans += 1;
  });

  // 5. Settings (leave_types & ot_task_presets)
  report("กำลังคัดลอกการตั้งค่าประเภทการลาและตัวเลือกงาน OT...");
  const leaveSnap = await getDoc(doc(sourceDb, "wms_attendance_settings", "leave_types"));
  if (leaveSnap.exists()) {
    await d1FetchJson("/api/d1/admin/settings/leave_types", {
      method: "PUT",
      body: JSON.stringify(leaveSnap.data()),
    });
    summary.settings += 1;
  }
  const otPresetSnap = await getDoc(doc(sourceDb, "wms_ot_plan_settings", "task_presets"));
  if (otPresetSnap.exists()) {
    await d1FetchJson("/api/d1/admin/settings/ot_task_presets", {
      method: "PUT",
      body: JSON.stringify(otPresetSnap.data()),
    });
    summary.settings += 1;
  }

  // 6. Warning Letters (+ PDF chunks if present)
  report("กำลังคัดลอกข้อมูลใบเตือน...");
  const wlSnap = await getDocs(query(collection(sourceDb, "wms_warning_letters"), limit(500)));
  for (const d of wlSnap.docs) {
    const data = d.data() as Record<string, unknown>;
    const id = d.id;
    await d1FetchJson(`/api/d1/admin/warning-letters/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ ...data, id }),
    });
    summary.warningLetters += 1;

    const chunkCount = Math.min(24, Math.max(0, Math.round(Number(data.pdfChunkCount) || 0)));
    if (data.hasPdf && chunkCount > 0) {
      const pieces: string[] = [];
      let fileName = String(data.pdfFileName || `${id}.pdf`);
      let ok = true;
      for (let idx = 0; idx < chunkCount; idx += 1) {
        const chunkDocId = `${id}_chunk_${idx}`.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 100);
        const chunkSnap = await getDoc(doc(sourceDb, "wms_warning_letter_files", chunkDocId));
        if (!chunkSnap.exists()) {
          ok = false;
          break;
        }
        const cData = chunkSnap.data() as { data?: string; fileName?: string };
        if (!cData.data) {
          ok = false;
          break;
        }
        if (idx === 0 && cData.fileName) fileName = cData.fileName;
        pieces.push(cData.data);
      }
      if (ok && pieces.length === chunkCount) {
        await d1FetchJson(
          `/api/d1/admin/warning-letters/${encodeURIComponent(id)}/pdf`,
          {
            method: "PUT",
            body: JSON.stringify({ fileName, chunks: pieces }),
          },
          30_000
        );
        summary.warningPdfs += 1;
      }
    }
  }

  invalidateD1StatusCache();
  return summary;
}
