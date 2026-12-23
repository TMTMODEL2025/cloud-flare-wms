/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { d1FetchJson, subscribeD1AdminEvent } from "./d1AdminClient";
import { scheduleLocalStorageJsonWrite } from "../utils/asyncStorageCache";
import {
  addDaysToYmd,
  formatLocalYmd,
  parseLocalYmd,
  PrimaryShift,
} from "./weeklyShiftScheduleService";

export const WMS_DAILY_ATTENDANCE_COLLECTION = "wms_daily_attendance";
export const WMS_ATTENDANCE_SETTINGS_COLLECTION = "wms_attendance_settings";
export const LEAVE_TYPES_CONFIG_DOC_ID = "leave_types";

const STORAGE_KEY_PREFIX = "tmt_wms_daily_attendance_v1_";
const CUSTOM_LEAVE_TYPES_STORAGE_KEY = "tmt_wms_custom_leave_types_v1";

export const DEFAULT_LEAVE_TYPES: readonly string[] = [
  "ลาป่วย",
  "ลากิจ",
  "ลาพักร้อน",
  "ลาคลอดบุตร",
  "ลาอุปสมบท",
  "ลาคล้ายวันเกิด",
  "ลาดูแลภรรยาคลอดบุตร",
  "อุบัติเหตุในงาน",
  "พักงาน",
  "อื่นๆ",
] as const;

export type DailyAttendanceStatus = "present" | "late" | "leave" | "absent" | "off";
export type LeaveNoticeType = "advance" | "emergency";
export const DEFAULT_OFF_LABEL = "วันหยุดประจำสัปดาห์";

export function getLeaveNoticeLabel(notice?: LeaveNoticeType): string {
  if (notice === "emergency") return "ลาฉุกเฉิน";
  if (notice === "advance") return "ลาล่วงหน้า";
  return "";
}

export interface EmployeeDailyAttendanceEntry {
  status: DailyAttendanceStatus;
  shift?: PrimaryShift | "off";
  leaveType?: string;
  leaveNoticeType?: LeaveNoticeType;
  offType?: string;
  checkInTime?: string; // "HH:mm"
  note?: string;
  checkedBy?: string;
  updatedAt?: string;
}

export interface DailyAttendanceDoc {
  id: string; // YYYY-MM-DD
  dateYmd: string; // YYYY-MM-DD
  entries: Record<string, EmployeeDailyAttendanceEntry>; // keyed by employeeId
  updatedAt: string;
  updatedBy?: string;
}

export interface AttendanceLeaveTypeConfigDoc {
  id: string; // "leave_types"
  customLeaveTypes: string[];
  updatedAt: string;
  updatedBy?: string;
}

const THAI_DAYS_FULL = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
];

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

export function isValidYmd(ymd: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd);
}

export function getSafeDateYmd(dateOrYmd?: Date | string): string {
  if (!dateOrYmd) return formatLocalYmd(new Date());
  if (typeof dateOrYmd === "string") {
    return isValidYmd(dateOrYmd) ? dateOrYmd : formatLocalYmd(new Date());
  }
  return formatLocalYmd(dateOrYmd);
}

export function formatThaiDateHeader(dateYmd: string): string {
  const d = parseLocalYmd(dateYmd);
  const dayName = THAI_DAYS_FULL[d.getDay()] || "";
  const monthName = THAI_MONTHS_SHORT[d.getMonth()] || "";
  const buddhistYear = d.getFullYear() + 543;
  return `วัน${dayName}ที่ ${d.getDate()} ${monthName} ${buddhistYear}`;
}

export function getCurrentHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function sanitizeStatus(val: unknown): DailyAttendanceStatus | null {
  if (
    val === "present" ||
    val === "late" ||
    val === "leave" ||
    val === "absent" ||
    val === "off"
  ) {
    return val;
  }
  return null;
}

function sanitizeShift(val: unknown): PrimaryShift | "off" | undefined {
  if (val === "day" || val === "night" || val === "off") return val;
  return undefined;
}

export function normalizeDailyAttendanceDoc(
  dateYmd: string,
  raw: Partial<DailyAttendanceDoc> | null | undefined
): DailyAttendanceDoc {
  const safeDate = getSafeDateYmd(dateYmd);
  const sanitizedEntries: Record<string, EmployeeDailyAttendanceEntry> = {};

  if (raw?.entries && typeof raw.entries === "object") {
    const keys = Object.keys(raw.entries).slice(0, 1000);
    for (const rawEmpId of keys) {
      const empId = String(rawEmpId).trim().slice(0, 64);
      if (!empId) continue;
      const item = raw.entries[rawEmpId];
      if (!item || typeof item !== "object") continue;
      const status = sanitizeStatus(item.status);
      if (!status) continue;

      const cleanEntry: EmployeeDailyAttendanceEntry = { status };
      const shift = sanitizeShift(item.shift);
      if (shift) cleanEntry.shift = shift;

      if (status === "leave") {
        if (typeof item.leaveType === "string" && item.leaveType.trim()) {
          cleanEntry.leaveType = item.leaveType.trim().slice(0, 80);
        }
        if (item.leaveNoticeType === "advance" || item.leaveNoticeType === "emergency") {
          cleanEntry.leaveNoticeType = item.leaveNoticeType;
        }
      }
      if (status === "off") {
        cleanEntry.offType = DEFAULT_OFF_LABEL;
      }
      if (typeof item.checkInTime === "string" && item.checkInTime.trim()) {
        cleanEntry.checkInTime = item.checkInTime.trim().slice(0, 16);
      }
      if (typeof item.note === "string" && item.note.trim()) {
        cleanEntry.note = item.note.trim().slice(0, 200);
      }
      if (typeof item.checkedBy === "string" && item.checkedBy.trim()) {
        cleanEntry.checkedBy = item.checkedBy.trim().slice(0, 128);
      }
      if (typeof item.updatedAt === "string" && item.updatedAt.trim()) {
        cleanEntry.updatedAt = item.updatedAt.trim().slice(0, 64);
      }

      sanitizedEntries[empId] = cleanEntry;
    }
  }

  const docObj: DailyAttendanceDoc = {
    id: safeDate,
    dateYmd: safeDate,
    entries: sanitizedEntries,
    updatedAt: String(raw?.updatedAt || new Date().toISOString()).slice(0, 64),
  };

  if (raw?.updatedBy && String(raw.updatedBy).trim()) {
    docObj.updatedBy = String(raw.updatedBy).trim().slice(0, 128);
  }

  return docObj;
}

export function loadCachedDailyAttendance(dateYmd: string): DailyAttendanceDoc | null {
  if (typeof window === "undefined") return null;
  const safeDate = getSafeDateYmd(dateYmd);
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${safeDate}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyAttendanceDoc>;
    return normalizeDailyAttendanceDoc(safeDate, parsed);
  } catch {
    return null;
  }
}

function saveCachedDailyAttendance(record: DailyAttendanceDoc): void {
  scheduleLocalStorageJsonWrite(`${STORAGE_KEY_PREFIX}${record.dateYmd}`, () => record);
}

export function subscribeDailyAttendance(
  dateYmd: string,
  onUpdate: (docData: DailyAttendanceDoc | null) => void,
  onError?: (error: unknown) => void
): () => void {
  const safeDate = getSafeDateYmd(dateYmd);
  let isDisposed = false;

  const refresh = () => {
    void fetchDailyAttendance(safeDate)
      .then((data) => {
        if (!isDisposed) onUpdate(data);
      })
      .catch((error) => {
        if (!isDisposed) onError?.(error);
      });
  };

  refresh();
  const unsubSse = subscribeD1AdminEvent("d1_admin_attendance_updated", (payload) => {
    if (!payload.dateYmd || payload.dateYmd === safeDate) {
      refresh();
    }
  });

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

export async function fetchDailyAttendance(
  dateYmd: string
): Promise<DailyAttendanceDoc | null> {
  const safeDate = getSafeDateYmd(dateYmd);
  try {
    const res = await d1FetchJson<{ record: Partial<DailyAttendanceDoc> | null }>(
      `/api/d1/admin/attendance/${encodeURIComponent(safeDate)}`,
      { method: "GET" }
    );
    if (!res?.record) {
      return loadCachedDailyAttendance(safeDate);
    }
    const normalized = normalizeDailyAttendanceDoc(safeDate, res.record);
    memoryAttendanceCache.set(safeDate, normalized);
    saveCachedDailyAttendance(normalized);
    return normalized;
  } catch (error) {
    console.warn("D1 fetchDailyAttendance fallback to cache:", error);
    return loadCachedDailyAttendance(safeDate);
  }
}

const memoryAttendanceCache = new Map<string, DailyAttendanceDoc>();

export async function fetchMonthlyDailyAttendance(
  startYmd: string,
  endYmd: string
): Promise<Record<string, DailyAttendanceDoc>> {
  const safeStart = getSafeDateYmd(startYmd);
  const safeEnd = getSafeDateYmd(endYmd);
  const result: Record<string, DailyAttendanceDoc> = {};

  // Pre-seed from in-memory & localStorage cache for every date in range (up to 370 days / 1 full year)
  let cursor = safeStart;
  for (let i = 0; i < 370 && cursor <= safeEnd; i += 1) {
    const cached = memoryAttendanceCache.get(cursor) ?? loadCachedDailyAttendance(cursor);
    if (cached) {
      result[cursor] = cached;
    }
    cursor = addDaysToYmd(cursor, 1);
  }

  try {
    const res = await d1FetchJson<{ records: Array<Partial<DailyAttendanceDoc>> }>(
      `/api/d1/admin/attendance?start=${encodeURIComponent(safeStart)}&end=${encodeURIComponent(safeEnd)}`,
      { method: "GET" }
    );
    const fetchedDocs: DailyAttendanceDoc[] = [];
    (res?.records || []).forEach((data) => {
      const docYmd = isValidYmd(String(data?.dateYmd || data?.id))
        ? String(data?.dateYmd || data?.id)
        : null;
      if (!docYmd) return;
      const normalized = normalizeDailyAttendanceDoc(docYmd, data);
      memoryAttendanceCache.set(docYmd, normalized);
      result[docYmd] = normalized;
      fetchedDocs.push(normalized);
    });

    // Only write the newest 14 fetched dates into localStorage so full-year queries never fill 5 MB browser quota
    fetchedDocs
      .sort((a, b) => b.dateYmd.localeCompare(a.dateYmd))
      .slice(0, 14)
      .forEach((docItem) => saveCachedDailyAttendance(docItem));
  } catch (error) {
    console.warn("D1 fetchMonthlyDailyAttendance fallback to cache:", error);
  }

  return result;
}

export async function saveDailyAttendance(
  record: DailyAttendanceDoc
): Promise<DailyAttendanceDoc> {
  const normalized = normalizeDailyAttendanceDoc(record.dateYmd, {
    ...record,
    updatedAt: new Date().toISOString(),
  });
  memoryAttendanceCache.set(normalized.dateYmd, normalized);
  saveCachedDailyAttendance(normalized);

  await d1FetchJson(`/api/d1/admin/attendance/${encodeURIComponent(normalized.id)}`, {
    method: "PUT",
    body: JSON.stringify(normalized),
  });
  return normalized;
}

export function sanitizeCustomLeaveTypes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const defaultSet = new Set(DEFAULT_LEAVE_TYPES);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim().slice(0, 80);
    if (!cleaned || defaultSet.has(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= 100) break;
  }

  return result;
}

export function loadCachedCustomLeaveTypes(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_LEAVE_TYPES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return sanitizeCustomLeaveTypes(parsed);
  } catch {
    return [];
  }
}

function saveCachedCustomLeaveTypes(types: string[]): void {
  scheduleLocalStorageJsonWrite(CUSTOM_LEAVE_TYPES_STORAGE_KEY, () => types);
}

export function subscribeCustomLeaveTypes(
  onUpdate: (customLeaveTypes: string[]) => void,
  onError?: (error: unknown) => void
): () => void {
  let isDisposed = false;

  const refresh = () => {
    void d1FetchJson<{ setting: Partial<AttendanceLeaveTypeConfigDoc> | null }>(
      `/api/d1/admin/settings/${encodeURIComponent(LEAVE_TYPES_CONFIG_DOC_ID)}`,
      { method: "GET" }
    )
      .then((res) => {
        if (isDisposed) return;
        const sanitized = sanitizeCustomLeaveTypes(res?.setting?.customLeaveTypes);
        saveCachedCustomLeaveTypes(sanitized);
        onUpdate(sanitized);
      })
      .catch((error) => {
        if (!isDisposed) onError?.(error);
      });
  };

  refresh();
  const unsubSse = subscribeD1AdminEvent("d1_admin_settings_updated", (payload) => {
    if (!payload.key || payload.key === LEAVE_TYPES_CONFIG_DOC_ID) {
      refresh();
    }
  });

  return () => {
    isDisposed = true;
    unsubSse();
  };
}

export async function saveCustomLeaveTypes(
  customLeaveTypes: string[],
  updatedBy?: string
): Promise<string[]> {
  const sanitized = sanitizeCustomLeaveTypes(customLeaveTypes);
  saveCachedCustomLeaveTypes(sanitized);

  const payload: AttendanceLeaveTypeConfigDoc = {
    id: LEAVE_TYPES_CONFIG_DOC_ID,
    customLeaveTypes: sanitized,
    updatedAt: new Date().toISOString(),
  };

  if (updatedBy && updatedBy.trim()) {
    payload.updatedBy = updatedBy.trim().slice(0, 128);
  }

  await d1FetchJson(`/api/d1/admin/settings/${encodeURIComponent(LEAVE_TYPES_CONFIG_DOC_ID)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  return sanitized;
}

