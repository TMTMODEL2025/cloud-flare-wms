import test from "node:test";
import assert from "node:assert/strict";
import {
  buildNormalizedWeeklyShiftMap,
  resolveAdminShiftForDate,
  resolveEffectiveSlitRowShift,
} from "./slitAdminShiftSync";
import type { WeeklyShiftScheduleDoc } from "../services/weeklyShiftScheduleService";

const SAMPLE_WEEK_DOC: WeeklyShiftScheduleDoc = {
  id: "2026-12-14",
  weekStartYmd: "2026-12-14",
  weekEndYmd: "2026-12-20",
  workPattern: "mon_sat",
  updatedAt: "2026-12-14T08:00:00.000Z",
  entries: {
    "54122899": {
      shift: "day",
      days: {
        mon: "day",
        tue: "day",
        wed: "night",
        thu: "day",
        fri: "day",
        sat: "off",
        sun: "off",
      },
    },
    "emp_custom_id": {
      shift: "night",
      days: {
        mon: "night",
        tue: "night",
        wed: "night",
        thu: "night",
        fri: "night",
        sat: "night",
        sun: "off",
      },
    },
  },
};

test("resolveAdminShiftForDate reads exact weekday shift (day/night/off) from Admin weekly schedule", () => {
  const emp = { id: "doc-1", employeeId: "54122899", workShift: "night" as const };
  const map = buildNormalizedWeeklyShiftMap(SAMPLE_WEEK_DOC);

  // Tue 2026-12-15 -> day
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: emp,
      selectedDate: "2026-12-15",
      todayYmd: "2026-12-15",
      weeklySchedule: SAMPLE_WEEK_DOC,
      normalizedEntriesMap: map,
    }),
    { shift: "day", source: "admin_weekly" }
  );

  // Wed 2026-12-16 -> night override
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: emp,
      selectedDate: "2026-12-16",
      todayYmd: "2026-12-15",
      weeklySchedule: SAMPLE_WEEK_DOC,
      normalizedEntriesMap: map,
    }),
    { shift: "night", source: "admin_weekly" }
  );

  // Sat 2026-12-19 -> off
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: emp,
      selectedDate: "2026-12-19",
      todayYmd: "2026-12-15",
      weeklySchedule: SAMPLE_WEEK_DOC,
      normalizedEntriesMap: map,
    }),
    { shift: "off", source: "admin_weekly" }
  );
});

test("resolveAdminShiftForDate matches case-insensitively and via employee.id fallback", () => {
  const empById = { id: "EMP_CUSTOM_ID", employeeId: "99999999" };
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: empById,
      selectedDate: "2026-12-15",
      todayYmd: "2026-12-15",
      weeklySchedule: SAMPLE_WEEK_DOC,
    }),
    { shift: "night", source: "admin_weekly" }
  );
});

test("resolveAdminShiftForDate returns unassigned when weekly doc exists but employee is not scheduled in Admin", () => {
  const unscheduledEmp = {
    id: "doc-2",
    employeeId: "48080427",
    workShift: "day" as const,
  };
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: unscheduledEmp,
      selectedDate: "2026-12-15",
      todayYmd: "2026-12-15",
      weeklySchedule: SAMPLE_WEEK_DOC,
    }),
    { shift: "unassigned", source: "none" }
  );
});

test("resolveAdminShiftForDate mirrors Admin current-week employee.workShift fallback (including Sunday off) when no weekly doc exists", () => {
  const emp = { id: "doc-3", employeeId: "64010004", workShift: "night" as const };

  // Current week Tuesday -> night
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: emp,
      selectedDate: "2026-12-15",
      todayYmd: "2026-12-15",
      weeklySchedule: null,
    }),
    { shift: "night", source: "admin_profile_fallback" }
  );

  // Current week Sunday -> off (mon_sat default pattern)
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: emp,
      selectedDate: "2026-12-20",
      todayYmd: "2026-12-15",
      weeklySchedule: null,
    }),
    { shift: "off", source: "admin_profile_fallback" }
  );

  // Next week with no doc -> unassigned (matches Admin)
  assert.deepEqual(
    resolveAdminShiftForDate({
      employee: emp,
      selectedDate: "2026-12-22",
      todayYmd: "2026-12-15",
      weeklySchedule: null,
    }),
    { shift: "unassigned", source: "none" }
  );
});

test("resolveEffectiveSlitRowShift ensures Admin schedule always wins over stale saved assignment.shift for roster employees", () => {
  // Unscheduled in Admin + stale assignment.shift="day" -> MUST show unassigned, NOT day
  assert.deepEqual(
    resolveEffectiveSlitRowShift({
      adminScheduled: { shift: "unassigned", source: "none" },
      assignment: { shift: "day", employeeId: "54122899" },
      hasDirectoryEmployee: true,
    }),
    {
      effectiveShift: "unassigned",
      effectiveSource: "none",
      isSavedShiftOutOfSync: false,
    }
  );

  // Admin says night + stale assignment.shift="day" -> shows night & flags out-of-sync
  assert.deepEqual(
    resolveEffectiveSlitRowShift({
      adminScheduled: { shift: "night", source: "admin_weekly" },
      assignment: { shift: "day", employeeId: "54122899" },
      hasDirectoryEmployee: true,
    }),
    {
      effectiveShift: "night",
      effectiveSource: "admin_weekly",
      isSavedShiftOutOfSync: true,
    }
  );

  // Admin says off + saved assignment.shift="day" -> shows off
  assert.deepEqual(
    resolveEffectiveSlitRowShift({
      adminScheduled: { shift: "off", source: "admin_weekly" },
      assignment: { shift: "day", employeeId: "54122899" },
      hasDirectoryEmployee: true,
    }),
    {
      effectiveShift: "off",
      effectiveSource: "admin_weekly",
      isSavedShiftOutOfSync: false,
    }
  );

  // Pure custom ad-hoc worker without directory record or employeeId -> keeps custom assignment shift
  assert.deepEqual(
    resolveEffectiveSlitRowShift({
      adminScheduled: { shift: "unassigned", source: "none" },
      assignment: { shift: "night" },
      hasDirectoryEmployee: false,
    }),
    {
      effectiveShift: "night",
      effectiveSource: "custom_assignment",
      isSavedShiftOutOfSync: false,
    }
  );
});
