/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Employee } from "../types/officer";
import type { SlitWorkforceAssignment, SlitWorkforceShift } from "../services/slitWorkforceService";
import type {
  DailyShiftValue,
  DayKey,
  EmployeeWeeklyShiftEntry,
  PrimaryShift,
  WeeklyShiftScheduleDoc,
  WeeklyWorkPattern,
} from "../services/weeklyShiftScheduleService";

export type AdminResolvedShiftValue = SlitWorkforceShift | "off" | "unassigned";

export type AdminResolvedShiftSource =
  | "admin_weekly"
  | "admin_profile_fallback"
  | "custom_assignment"
  | "none";

export interface AdminResolvedShiftState {
  shift: AdminResolvedShiftValue;
  source: AdminResolvedShiftSource;
}

const DAY_INDEX_TO_KEY: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function parseLocalYmdPure(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

function formatLocalYmdPure(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function getWeekStartYmdPure(ymd: string): string {
  const d = parseLocalYmdPure(ymd);
  const dayOfWeek = d.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  d.setDate(d.getDate() + diffToMonday);
  return formatLocalYmdPure(d);
}

function buildWeekDaysForShiftPure(
  shift: PrimaryShift,
  pattern: WeeklyWorkPattern
): Record<DayKey, DailyShiftValue> {
  return {
    mon: shift,
    tue: shift,
    wed: shift,
    thu: shift,
    fri: shift,
    sat: shift,
    sun: pattern === "mon_sat" ? "off" : shift,
  };
}

export function getDayKeyFromYmd(ymd: string): DayKey {
  const d = parseLocalYmdPure(ymd);
  return DAY_INDEX_TO_KEY[d.getDay()] || "mon";
}

/**
 * Builds a normalized lookup map for a WeeklyShiftScheduleDoc's entries so lookups
 * succeed regardless of whitespace or case differences in employeeId / document id.
 */
export function buildNormalizedWeeklyShiftMap(
  weeklySchedule: WeeklyShiftScheduleDoc | null | undefined
): Map<string, EmployeeWeeklyShiftEntry> {
  const map = new Map<string, EmployeeWeeklyShiftEntry>();
  if (!weeklySchedule?.entries) return map;
  for (const [rawKey, entry] of Object.entries(weeklySchedule.entries)) {
    if (!entry) continue;
    const trimmed = String(rawKey || "").trim();
    if (!trimmed) continue;
    map.set(trimmed, entry);
    map.set(trimmed.toUpperCase(), entry);
  }
  return map;
}

/**
 * Resolves an employee's shift strictly according to Admin's Shift Schedule
 * (`งานบริหารและกำลังพล -> จัดตารางกะทำงาน` / `WorkforceShiftScheduleView.tsx`).
 *
 * Parity rules with `WorkforceShiftScheduleView.tsx`:
 * 1. If `weeklySchedule` exists for the selected date's week:
 *    - Look up by `emp.employeeId`, `emp.id`, or `fallbackEmployeeId` (trimmed & case-insensitive).
 *    - Return `entry.days[dayKey]` (`"day" | "night" | "off"`) or fallback to `entry.shift`.
 *    - If the employee is NOT in `weeklySchedule.entries`, return `"unassigned"` (exactly matching Admin).
 * 2. If `weeklySchedule` does NOT exist yet AND `selectedDate` is in the current week (`todayYmd`):
 *    - Match Admin's seamless current-week fallback using `emp.workShift` with default `mon_sat` pattern
 *      (Mon–Sat = `emp.workShift`, Sun = `"off"`).
 * 3. Otherwise (past/future week with no Admin schedule doc), return `"unassigned"`.
 */
export function resolveAdminShiftForDate(params: {
  employee?: Pick<Employee, "id" | "employeeId" | "workShift"> | null;
  fallbackEmployeeId?: string;
  selectedDate: string;
  todayYmd: string;
  weeklySchedule: WeeklyShiftScheduleDoc | null | undefined;
  normalizedEntriesMap?: Map<string, EmployeeWeeklyShiftEntry>;
}): AdminResolvedShiftState {
  const {
    employee,
    fallbackEmployeeId,
    selectedDate,
    todayYmd,
    weeklySchedule,
    normalizedEntriesMap,
  } = params;

  const dayKey = getDayKeyFromYmd(selectedDate);
  const candidateKeys = [employee?.employeeId, employee?.id, fallbackEmployeeId]
    .map((k) => String(k || "").trim())
    .filter(Boolean);

  if (weeklySchedule) {
    const lookup = normalizedEntriesMap ?? buildNormalizedWeeklyShiftMap(weeklySchedule);
    for (const key of candidateKeys) {
      const entry = lookup.get(key) ?? lookup.get(key.toUpperCase());
      if (!entry) continue;

      const dayVal: DailyShiftValue | undefined = entry.days?.[dayKey];
      if (dayVal === "day" || dayVal === "night" || dayVal === "off") {
        return { shift: dayVal, source: "admin_weekly" };
      }
      if (entry.shift === "day" || entry.shift === "night") {
        return { shift: entry.shift, source: "admin_weekly" };
      }
    }
    return { shift: "unassigned", source: "none" };
  }

  // No weekly document exists yet: mirror Admin's current-week fallback from employee.workShift
  const isCurrentWeek = getWeekStartYmdPure(selectedDate) === getWeekStartYmdPure(todayYmd);
  if (
    isCurrentWeek &&
    (employee?.workShift === "day" || employee?.workShift === "night")
  ) {
    const defaultWeekDays = buildWeekDaysForShiftPure(employee.workShift, "mon_sat");
    return {
      shift: defaultWeekDays[dayKey],
      source: "admin_profile_fallback",
    };
  }

  return { shift: "unassigned", source: "none" };
}

/**
 * Resolves the effective shift displayed on the Slit/Film Workforce page for a row.
 *
 * - For any employee in the Admin directory (or having an employeeId), the displayed shift
 *   ALWAYS follows Admin's shift schedule — stale `assignment.shift` never overrides Admin.
 * - Only for ad-hoc custom workers who have no directory record and no employeeId, fall back
 *   to `assignment.shift` (marked as `"custom_assignment"`).
 */
export function resolveEffectiveSlitRowShift(params: {
  adminScheduled: AdminResolvedShiftState;
  assignment?: Pick<SlitWorkforceAssignment, "shift" | "employeeId"> | null;
  hasDirectoryEmployee: boolean;
}): {
  effectiveShift: AdminResolvedShiftValue;
  effectiveSource: AdminResolvedShiftSource;
  isSavedShiftOutOfSync: boolean;
} {
  const { adminScheduled, assignment, hasDirectoryEmployee } = params;
  const isLinkedToAdminRoster =
    hasDirectoryEmployee || Boolean(assignment?.employeeId?.trim());

  if (isLinkedToAdminRoster) {
    const isSavedShiftOutOfSync = Boolean(
      assignment &&
        (adminScheduled.shift === "day" || adminScheduled.shift === "night") &&
        assignment.shift !== adminScheduled.shift
    );
    return {
      effectiveShift: adminScheduled.shift,
      effectiveSource: adminScheduled.source,
      isSavedShiftOutOfSync,
    };
  }

  // Purely ad-hoc custom entry not in Admin's employee directory
  if (assignment?.shift === "day" || assignment?.shift === "night") {
    return {
      effectiveShift: assignment.shift,
      effectiveSource: "custom_assignment",
      isSavedShiftOutOfSync: false,
    };
  }

  return {
    effectiveShift: "unassigned",
    effectiveSource: "none",
    isSavedShiftOutOfSync: false,
  };
}
