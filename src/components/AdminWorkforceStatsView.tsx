/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  Award,
  BarChart3,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { Employee, EMPLOYEE_GRADES, EmployeeGrade } from "../types/officer";
import { compareEmployeesByPosition } from "../utils/positionOrder";
import {
  DailyAttendanceDoc,
  DailyAttendanceStatus,
  DEFAULT_OFF_LABEL,
  fetchMonthlyDailyAttendance,
  formatThaiDateHeader,
  getLeaveNoticeLabel,
  getSafeDateYmd,
} from "../services/dailyAttendanceService";
import {
  calculateOtHours,
  DailyOtPlanDoc,
  fetchDailyOtPlansForRange,
} from "../services/dailyOtPlanService";
import {
  addDaysToYmd,
  formatLocalYmd,
} from "../services/weeklyShiftScheduleService";

interface AdminWorkforceStatsViewProps {
  employees: Employee[];
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

type RangePreset = "this_month" | "prev_month" | "last_7" | "last_30" | "custom";
type IndividualFocus = "all" | "issues" | "leave" | "ot" | "perfect";
type IndividualSortKey =
  | "position"
  | "ot_hours_desc"
  | "absent_desc"
  | "late_desc"
  | "leave_desc"
  | "attendance_rate_asc"
  | "attendance_rate_desc";
type HighlightTab = "top_ot" | "risk_watch" | "top_leave" | "perfect";

interface DailyEmployeeLogRow {
  dateYmd: string;
  status: DailyAttendanceStatus | "unchecked";
  checkInTime?: string;
  leaveType?: string;
  leaveNoticeLabel?: string;
  note?: string;
  otEnabled: boolean;
  otShift?: "day" | "night";
  otTimeRange?: string;
  otHours: number;
  otTask?: string;
}

interface EmployeeStatRow {
  employee: Employee;
  department: string;
  presentDays: number;
  lateDays: number;
  workingDays: number; // present + late
  leaveDays: number;
  leaveAdvanceDays: number;
  leaveEmergencyDays: number;
  leaveTypeCounts: { type: string; count: number }[];
  absentDays: number;
  offDays: number;
  recordedDays: number;
  expectedWorkDays: number; // present + late + leave + absent
  attendanceRate: number | null; // workingDays / expectedWorkDays * 100
  onTimeRate: number | null; // presentDays / workingDays * 100
  otDays: number;
  otDayShiftDays: number;
  otNightShiftDays: number;
  otHours: number;
  avgOtHoursPerOtDay: number;
  isAtRisk: boolean; // absent >= 1 || late >= 3 || emergencyLeave >= 2
  isPerfect: boolean; // workingDays > 0 && late === 0 && absent === 0 && leave === 0
  dailyLogs: DailyEmployeeLogRow[];
}

interface DepartmentStatRow {
  department: string;
  headcount: number;
  presentDays: number;
  lateDays: number;
  workingDays: number;
  leaveDays: number;
  leaveAdvanceDays: number;
  leaveEmergencyDays: number;
  absentDays: number;
  offDays: number;
  expectedWorkDays: number;
  attendanceRate: number | null;
  onTimeRate: number | null;
  otDays: number;
  otEmployeesCount: number;
  otHours: number;
  avgOtHoursPerHead: number;
  atRiskCount: number;
}

const STAT_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const STAT_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const STAT_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[11.5px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const STAT_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const STAT_BTN_SECONDARY = `${STAT_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const STAT_BTN_EXCEL = `${STAT_BTN_BASE} border-[#b9c9d2] bg-white text-[#107e3e] hover:border-[#107e3e] hover:bg-[#f0fdf4] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40`;
const STAT_KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5 sm:py-2.5";
const STAT_KPI_LABEL =
  "truncate text-[11px] font-semibold leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";

const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

function normalizeDepartmentName(dept?: string): string {
  const cleaned = (dept || "").trim();
  return cleaned || "ไม่ระบุส่วนงาน";
}

function shiftMonthYm(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split("-");
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = parseInt(mStr, 10) || 1;
  const dt = new Date(y, m - 1 + deltaMonths, 1, 12, 0, 0, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function getMonthBounds(ym: string): { startYmd: string; endYmd: string } {
  const [yStr, mStr] = ym.split("-");
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = (parseInt(mStr, 10) || 1) - 1;
  const first = new Date(y, m, 1, 12, 0, 0, 0);
  const last = new Date(y, m + 1, 0, 12, 0, 0, 0);
  return {
    startYmd: formatLocalYmd(first),
    endYmd: formatLocalYmd(last),
  };
}

function formatThaiMonthHeader(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = parseInt(mStr, 10) || 1;
  return `${THAI_MONTHS_FULL[m - 1] || ""} ${y + 543}`;
}

function listDatesInRange(startYmd: string, endYmd: string): string[] {
  const dates: string[] = [];
  let cursor = startYmd;
  for (let i = 0; i < 370 && cursor <= endYmd; i += 1) {
    dates.push(cursor);
    cursor = addDaysToYmd(cursor, 1);
  }
  return dates;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function formatHours(hours: number): string {
  if (!hours || hours <= 0) return "0";
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace(/\.0$/, "");
}

function getStatusThaiLabel(status: DailyAttendanceStatus | "unchecked"): string {
  switch (status) {
    case "present":
      return "มาทำงาน";
    case "late":
      return "มาสาย";
    case "leave":
      return "ลางาน";
    case "absent":
      return "ขาดงาน";
    case "off":
      return "วันหยุด";
    default:
      return "ยังไม่เช็ค";
  }
}

export function AdminWorkforceStatsView({
  employees,
  onLogTransaction,
}: AdminWorkforceStatsViewProps) {
  const todayYmd = useMemo(() => getSafeDateYmd(), []);
  const currentMonthYm = useMemo(() => todayYmd.slice(0, 7), [todayYmd]);

  const [preset, setPreset] = useState<RangePreset>("this_month");
  const [selectedMonthYm, setSelectedMonthYm] = useState<string>(currentMonthYm);
  const [customStartYmd, setCustomStartYmd] = useState<string>(
    () => getMonthBounds(todayYmd.slice(0, 7)).startYmd
  );
  const [customEndYmd, setCustomEndYmd] = useState<string>(todayYmd);

  const [attendanceByDate, setAttendanceByDate] = useState<
    Record<string, DailyAttendanceDoc>
  >({});
  const [otPlansByDate, setOtPlansByDate] = useState<Record<string, DailyOtPlanDoc>>({});
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);

  // Filters & interactive views
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [gradeFilter, setGradeFilter] = useState<"all" | EmployeeGrade | "unassigned">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [individualFocus, setIndividualFocus] = useState<IndividualFocus>("all");
  const [sortBy, setSortBy] = useState<IndividualSortKey>("ot_hours_desc");
  const [highlightTab, setHighlightTab] = useState<HighlightTab>("top_ot");
  const [detailEmployeeId, setDetailEmployeeId] = useState<string | null>(null);

  // Resolve effective start/end YMD (supports up to 1 full year / 366 days for custom ranges)
  const dateRange = useMemo(() => {
    if (preset === "this_month" || preset === "prev_month") {
      const bounds = getMonthBounds(selectedMonthYm);
      return {
        startYmd: bounds.startYmd,
        endYmd: bounds.endYmd,
        label: formatThaiMonthHeader(selectedMonthYm),
      };
    }
    if (preset === "last_7") {
      const start = addDaysToYmd(todayYmd, -6);
      return {
        startYmd: start,
        endYmd: todayYmd,
        label: `7 วันล่าสุด (${start} ถึง ${todayYmd})`,
      };
    }
    if (preset === "last_30") {
      const start = addDaysToYmd(todayYmd, -29);
      return {
        startYmd: start,
        endYmd: todayYmd,
        label: `30 วันล่าสุด (${start} ถึง ${todayYmd})`,
      };
    }
    const safeStart = getSafeDateYmd(customStartYmd);
    const safeEnd = getSafeDateYmd(customEndYmd);
    const orderedStart = safeStart <= safeEnd ? safeStart : safeEnd;
    const rawEnd = safeStart <= safeEnd ? safeEnd : safeStart;
    const maxAllowedEnd = addDaysToYmd(orderedStart, 365);
    const cappedEnd = rawEnd <= maxAllowedEnd ? rawEnd : maxAllowedEnd;
    return {
      startYmd: orderedStart,
      endYmd: cappedEnd,
      label: `${orderedStart} ถึง ${cappedEnd}`,
    };
  }, [preset, selectedMonthYm, todayYmd, customStartYmd, customEndYmd]);

  const datesInRange = useMemo(
    () => listDatesInRange(dateRange.startYmd, dateRange.endYmd),
    [dateRange.startYmd, dateRange.endYmd]
  );

  // Fetch bounded Attendance + OT documents for the selected period
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    Promise.all([
      fetchMonthlyDailyAttendance(dateRange.startYmd, dateRange.endYmd),
      fetchDailyOtPlansForRange(dateRange.startYmd, dateRange.endYmd),
    ])
      .then(([attMap, otMap]) => {
        if (cancelled) return;
        setAttendanceByDate(attMap);
        setOtPlansByDate(otMap);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dateRange.startYmd, dateRange.endYmd, refreshNonce]);

  // Close employee detail modal on Escape
  useEffect(() => {
    if (!detailEmployeeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailEmployeeId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailEmployeeId]);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.employmentStatus !== "Inactive")
        .sort(compareEmployeesByPosition),
    [employees]
  );

  const allDepartments = useMemo(() => {
    const set = new Set<string>();
    activeEmployees.forEach((emp) => set.add(normalizeDepartmentName(emp.department)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [activeEmployees]);

  // Compute full statistics per employee across the date range
  const allEmployeeStats = useMemo<EmployeeStatRow[]>(() => {
    return activeEmployees.map((emp) => {
      const dept = normalizeDepartmentName(emp.department);
      let presentDays = 0;
      let lateDays = 0;
      let leaveDays = 0;
      let leaveAdvanceDays = 0;
      let leaveEmergencyDays = 0;
      let absentDays = 0;
      let offDays = 0;
      let otDays = 0;
      let otDayShiftDays = 0;
      let otNightShiftDays = 0;
      let otHours = 0;

      const leaveTypeMap = new Map<string, number>();
      const dailyLogs: DailyEmployeeLogRow[] = [];

      datesInRange.forEach((dateYmd) => {
        const attEntry = attendanceByDate[dateYmd]?.entries?.[emp.employeeId];
        const otEntry = otPlansByDate[dateYmd]?.entries?.[emp.employeeId];

        const status: DailyAttendanceStatus | "unchecked" = attEntry?.status ?? "unchecked";
        const otEnabled = Boolean(otEntry?.otEnabled);
        const resolvedOtHours = otEnabled
          ? otEntry?.startTime && otEntry?.endTime
            ? calculateOtHours(otEntry.startTime, otEntry.endTime, dateYmd)
            : Number(otEntry?.hours || 0)
          : 0;

        if (status === "present") presentDays += 1;
        else if (status === "late") lateDays += 1;
        else if (status === "leave") {
          leaveDays += 1;
          if (attEntry?.leaveNoticeType === "emergency") leaveEmergencyDays += 1;
          else if (attEntry?.leaveNoticeType === "advance") leaveAdvanceDays += 1;
          const lt = attEntry?.leaveType?.trim() || "ลางาน";
          leaveTypeMap.set(lt, (leaveTypeMap.get(lt) || 0) + 1);
        } else if (status === "absent") absentDays += 1;
        else if (status === "off") offDays += 1;

        if (otEnabled) {
          otDays += 1;
          if (otEntry?.shift === "night") otNightShiftDays += 1;
          else otDayShiftDays += 1;
          otHours += resolvedOtHours;
        }

        if (attEntry || otEnabled) {
          dailyLogs.push({
            dateYmd,
            status,
            checkInTime: attEntry?.checkInTime,
            leaveType: attEntry?.leaveType,
            leaveNoticeLabel:
              status === "leave" ? getLeaveNoticeLabel(attEntry?.leaveNoticeType) : undefined,
            note: attEntry?.note,
            otEnabled,
            otShift: otEntry?.shift,
            otTimeRange:
              otEnabled && otEntry?.startTime && otEntry?.endTime
                ? `${otEntry.startTime}–${otEntry.endTime}`
                : undefined,
            otHours: resolvedOtHours,
            otTask: otEntry?.taskOrNote,
          });
        }
      });

      const workingDays = presentDays + lateDays;
      const recordedDays = workingDays + leaveDays + absentDays + offDays;
      const expectedWorkDays = workingDays + leaveDays + absentDays;
      const attendanceRate =
        expectedWorkDays > 0 ? round1((workingDays / expectedWorkDays) * 100) : null;
      const onTimeRate = workingDays > 0 ? round1((presentDays / workingDays) * 100) : null;
      const roundedOtHours = round2(otHours);
      const avgOtHoursPerOtDay = otDays > 0 ? round1(roundedOtHours / otDays) : 0;

      const leaveTypeCounts = Array.from(leaveTypeMap.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "th"))
        .map(([type, count]) => ({ type, count }));

      const isAtRisk = absentDays >= 1 || lateDays >= 3 || leaveEmergencyDays >= 2;
      const isPerfect =
        workingDays > 0 && lateDays === 0 && absentDays === 0 && leaveDays === 0;

      return {
        employee: emp,
        department: dept,
        presentDays,
        lateDays,
        workingDays,
        leaveDays,
        leaveAdvanceDays,
        leaveEmergencyDays,
        leaveTypeCounts,
        absentDays,
        offDays,
        recordedDays,
        expectedWorkDays,
        attendanceRate,
        onTimeRate,
        otDays,
        otDayShiftDays,
        otNightShiftDays,
        otHours: roundedOtHours,
        avgOtHoursPerOtDay,
        isAtRisk,
        isPerfect,
        dailyLogs: dailyLogs.reverse(), // most recent first in detail drawer
      };
    });
  }, [activeEmployees, datesInRange, attendanceByDate, otPlansByDate]);

  // Aggregate department statistics across all departments (for comparison & matrix)
  const departmentStats = useMemo<DepartmentStatRow[]>(() => {
    const map = new Map<string, DepartmentStatRow>();

    allEmployeeStats.forEach((row) => {
      if (!map.has(row.department)) {
        map.set(row.department, {
          department: row.department,
          headcount: 0,
          presentDays: 0,
          lateDays: 0,
          workingDays: 0,
          leaveDays: 0,
          leaveAdvanceDays: 0,
          leaveEmergencyDays: 0,
          absentDays: 0,
          offDays: 0,
          expectedWorkDays: 0,
          attendanceRate: null,
          onTimeRate: null,
          otDays: 0,
          otEmployeesCount: 0,
          otHours: 0,
          avgOtHoursPerHead: 0,
          atRiskCount: 0,
        });
      }
      const d = map.get(row.department)!;
      d.headcount += 1;
      d.presentDays += row.presentDays;
      d.lateDays += row.lateDays;
      d.workingDays += row.workingDays;
      d.leaveDays += row.leaveDays;
      d.leaveAdvanceDays += row.leaveAdvanceDays;
      d.leaveEmergencyDays += row.leaveEmergencyDays;
      d.absentDays += row.absentDays;
      d.offDays += row.offDays;
      d.expectedWorkDays += row.expectedWorkDays;
      d.otDays += row.otDays;
      if (row.otDays > 0) d.otEmployeesCount += 1;
      d.otHours = round2(d.otHours + row.otHours);
      if (row.isAtRisk) d.atRiskCount += 1;
    });

    return Array.from(map.values())
      .map((d) => ({
        ...d,
        attendanceRate:
          d.expectedWorkDays > 0 ? round1((d.workingDays / d.expectedWorkDays) * 100) : null,
        onTimeRate: d.workingDays > 0 ? round1((d.presentDays / d.workingDays) * 100) : null,
        avgOtHoursPerHead: d.headcount > 0 ? round1(d.otHours / d.headcount) : 0,
      }))
      .sort((a, b) => a.department.localeCompare(b.department, "th"));
  }, [allEmployeeStats]);

  // Scoped employees (respecting departmentFilter & gradeFilter for KPIs + Insights)
  const scopedEmployeeStats = useMemo(() => {
    return allEmployeeStats.filter((row) => {
      if (departmentFilter !== "all" && row.department !== departmentFilter) return false;
      if (gradeFilter !== "all") {
        const g = row.employee.employeeGrade?.trim().toUpperCase() || "";
        if (gradeFilter === "unassigned") {
          if (g) return false;
        } else if (g !== gradeFilter) {
          return false;
        }
      }
      return true;
    });
  }, [allEmployeeStats, departmentFilter, gradeFilter]);

  // Active data days count in range
  const dataCoverage = useMemo(() => {
    let attendanceDaysCount = 0;
    let otDaysCount = 0;
    datesInRange.forEach((ymd) => {
      if (attendanceByDate[ymd] && Object.keys(attendanceByDate[ymd].entries).length > 0) {
        attendanceDaysCount += 1;
      }
      if (otPlansByDate[ymd] && Object.keys(otPlansByDate[ymd].entries).length > 0) {
        otDaysCount += 1;
      }
    });
    return {
      totalSpanDays: datesInRange.length,
      attendanceDaysCount,
      otDaysCount,
    };
  }, [datesInRange, attendanceByDate, otPlansByDate]);

  // Overall KPI metrics for scoped employees
  const kpi = useMemo(() => {
    let headcount = scopedEmployeeStats.length;
    let presentDays = 0;
    let lateDays = 0;
    let lateEmployees = 0;
    let workingDays = 0;
    let leaveDays = 0;
    let leaveAdvanceDays = 0;
    let leaveEmergencyDays = 0;
    let absentDays = 0;
    let offDays = 0;
    let expectedWorkDays = 0;
    let otDays = 0;
    let otEmployees = 0;
    let otHours = 0;
    let atRiskCount = 0;
    let perfectCount = 0;

    const leaveTypeMap = new Map<string, number>();

    scopedEmployeeStats.forEach((row) => {
      presentDays += row.presentDays;
      lateDays += row.lateDays;
      if (row.lateDays > 0) lateEmployees += 1;
      workingDays += row.workingDays;
      leaveDays += row.leaveDays;
      leaveAdvanceDays += row.leaveAdvanceDays;
      leaveEmergencyDays += row.leaveEmergencyDays;
      absentDays += row.absentDays;
      offDays += row.offDays;
      expectedWorkDays += row.expectedWorkDays;
      otDays += row.otDays;
      if (row.otDays > 0) otEmployees += 1;
      otHours += row.otHours;
      if (row.isAtRisk) atRiskCount += 1;
      if (row.isPerfect) perfectCount += 1;

      row.leaveTypeCounts.forEach(({ type, count }) => {
        leaveTypeMap.set(type, (leaveTypeMap.get(type) || 0) + count);
      });
    });

    const leaveTypeBreakdown = Array.from(leaveTypeMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "th"))
      .map(([type, count]) => ({
        type,
        count,
        pct: leaveDays > 0 ? Math.round((count / leaveDays) * 100) : 0,
      }));

    const roundedOtHours = round2(otHours);
    return {
      headcount,
      presentDays,
      lateDays,
      lateEmployees,
      workingDays,
      leaveDays,
      leaveAdvanceDays,
      leaveEmergencyDays,
      absentDays,
      offDays,
      expectedWorkDays,
      attendanceRate:
        expectedWorkDays > 0 ? round1((workingDays / expectedWorkDays) * 100) : null,
      onTimeRate: workingDays > 0 ? round1((presentDays / workingDays) * 100) : null,
      otDays,
      otEmployees,
      otHours: roundedOtHours,
      avgOtHoursPerHead: headcount > 0 ? round1(roundedOtHours / headcount) : 0,
      atRiskCount,
      perfectCount,
      leaveTypeBreakdown,
    };
  }, [scopedEmployeeStats]);

  // Ranking highlights for the Insights card
  const highlightList = useMemo(() => {
    if (highlightTab === "top_ot") {
      return [...scopedEmployeeStats]
        .filter((r) => r.otHours > 0)
        .sort((a, b) => b.otHours - a.otHours || b.otDays - a.otDays)
        .slice(0, 6);
    }
    if (highlightTab === "risk_watch") {
      return [...scopedEmployeeStats]
        .filter((r) => r.absentDays > 0 || r.lateDays > 0 || r.leaveEmergencyDays > 0)
        .sort(
          (a, b) =>
            b.absentDays * 5 +
            b.lateDays * 2 +
            b.leaveEmergencyDays * 2 -
            (a.absentDays * 5 + a.lateDays * 2 + a.leaveEmergencyDays * 2)
        )
        .slice(0, 6);
    }
    if (highlightTab === "top_leave") {
      return [...scopedEmployeeStats]
        .filter((r) => r.leaveDays > 0)
        .sort((a, b) => b.leaveDays - a.leaveDays || b.leaveEmergencyDays - a.leaveEmergencyDays)
        .slice(0, 6);
    }
    return [...scopedEmployeeStats]
      .filter((r) => r.isPerfect)
      .sort((a, b) => b.workingDays - a.workingDays || b.otHours - a.otHours)
      .slice(0, 6);
  }, [scopedEmployeeStats, highlightTab]);

  const maxDeptOtHours = useMemo(
    () => Math.max(1, ...departmentStats.map((d) => d.otHours)),
    [departmentStats]
  );

  // Filtered & sorted individual rows
  const filteredIndividualRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = scopedEmployeeStats.filter((row) => {
      if (individualFocus === "issues") {
        if (row.absentDays === 0 && row.lateDays === 0) return false;
      } else if (individualFocus === "leave") {
        if (row.leaveDays === 0) return false;
      } else if (individualFocus === "ot") {
        if (row.otDays === 0) return false;
      } else if (individualFocus === "perfect") {
        if (!row.isPerfect) return false;
      }

      if (q) {
        const leaveText = row.leaveTypeCounts.map((l) => l.type).join(" ");
        const hay = `${row.employee.employeeName} ${row.employee.employeeId} ${
          row.employee.employeeGrade || ""
        } ${row.department} ${row.employee.jobPosition || ""} ${
          row.employee.role || ""
        } ${leaveText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case "ot_hours_desc":
          return b.otHours - a.otHours || b.otDays - a.otDays || compareEmployeesByPosition(a.employee, b.employee);
        case "absent_desc":
          return b.absentDays - a.absentDays || b.lateDays - a.lateDays || compareEmployeesByPosition(a.employee, b.employee);
        case "late_desc":
          return b.lateDays - a.lateDays || b.absentDays - a.absentDays || compareEmployeesByPosition(a.employee, b.employee);
        case "leave_desc":
          return b.leaveDays - a.leaveDays || b.leaveEmergencyDays - a.leaveEmergencyDays || compareEmployeesByPosition(a.employee, b.employee);
        case "attendance_rate_asc":
          return (a.attendanceRate ?? 101) - (b.attendanceRate ?? 101) || b.absentDays - a.absentDays;
        case "attendance_rate_desc":
          return (b.attendanceRate ?? -1) - (a.attendanceRate ?? -1) || b.workingDays - a.workingDays;
        default:
          return compareEmployeesByPosition(a.employee, b.employee);
      }
    });
    return sorted;
  }, [scopedEmployeeStats, individualFocus, searchQuery, sortBy]);

  const detailEmployeeRow = useMemo(
    () =>
      detailEmployeeId
        ? allEmployeeStats.find((r) => r.employee.employeeId === detailEmployeeId) || null
        : null,
    [allEmployeeStats, detailEmployeeId]
  );

  const hasActiveFilters =
    departmentFilter !== "all" ||
    gradeFilter !== "all" ||
    Boolean(searchQuery.trim()) ||
    individualFocus !== "all";

  const handleSelectPreset = (next: RangePreset) => {
    setPreset(next);
    if (next === "this_month") {
      setSelectedMonthYm(currentMonthYm);
    } else if (next === "prev_month") {
      setSelectedMonthYm(shiftMonthYm(currentMonthYm, -1));
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Department Statistics
    const deptRows = departmentStats.map((d, idx) => ({
      "ลำดับ": idx + 1,
      "ช่วงเวลา": dateRange.label,
      "ส่วนงาน": d.department,
      "กำลังพล (คน)": d.headcount,
      "มาปกติ (วัน)": d.presentDays,
      "มาสาย (วัน)": d.lateDays,
      "รวมวันทำงาน (วัน)": d.workingDays,
      "ลารวม (วัน)": d.leaveDays,
      "ลาล่วงหน้า (วัน)": d.leaveAdvanceDays,
      "ลาฉุกเฉิน (วัน)": d.leaveEmergencyDays,
      "ขาดงาน (วัน)": d.absentDays,
      "วันหยุด (วัน)": d.offDays,
      "อัตราการมา (%)": d.attendanceRate ?? "-",
      "ความตรงต่อเวลา (%)": d.onTimeRate ?? "-",
      "ทำ OT (คน-วัน)": d.otDays,
      "ชม. OT รวม": d.otHours,
      "เฉลี่ย OT/คน (ชม.)": d.avgOtHoursPerHead,
      "เฝ้าระวัง (คน)": d.atRiskCount,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(deptRows), "สถิติรายส่วนงาน");

    // Sheet 2: Individual Statistics
    const empRows = filteredIndividualRows.map((r, idx) => ({
      "ลำดับ": idx + 1,
      "ช่วงเวลา": dateRange.label,
      "รหัสพนักงาน": r.employee.employeeId,
      "ชื่อ-นามสกุล": r.employee.employeeName,
      "ระดับ": r.employee.employeeGrade || "-",
      "ส่วนงาน": r.department,
      "ตำแหน่ง": r.employee.jobPosition || r.employee.role || "-",
      "มาปกติ (วัน)": r.presentDays,
      "มาสาย (วัน)": r.lateDays,
      "รวมวันทำงาน (วัน)": r.workingDays,
      "ลารวม (วัน)": r.leaveDays,
      "ลาล่วงหน้า": r.leaveAdvanceDays,
      "ลาฉุกเฉิน": r.leaveEmergencyDays,
      "ประเภทการลา":
        r.leaveTypeCounts.map((l) => `${l.type}(${l.count})`).join(", ") || "-",
      "ขาดงาน (วัน)": r.absentDays,
      "วันหยุด (วัน)": r.offDays,
      "อัตราการมา (%)": r.attendanceRate ?? "-",
      "ความตรงต่อเวลา (%)": r.onTimeRate ?? "-",
      "ทำ OT (วัน)": r.otDays,
      "ชม. OT รวม": r.otHours,
      "เฉลี่ย OT/วันทำ OT": r.avgOtHoursPerOtDay,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(empRows), "สถิติรายบุคคล");

    // Sheet 3: Daily Log (for filtered employees)
    const dailyRows: Record<string, string | number>[] = [];
    let seq = 1;
    filteredIndividualRows.forEach((r) => {
      [...r.dailyLogs].reverse().forEach((log) => {
        dailyRows.push({
          "ลำดับ": seq++,
          "วันที่": log.dateYmd,
          "รหัสพนักงาน": r.employee.employeeId,
          "ชื่อพนักงาน": r.employee.employeeName,
          "ส่วนงาน": r.department,
          "สถานะ": getStatusThaiLabel(log.status),
          "เวลาเข้า / ประเภทลา":
            log.status === "leave"
              ? `${log.leaveType || "ลางาน"}${log.leaveNoticeLabel ? ` (${log.leaveNoticeLabel})` : ""}`
              : log.status === "off"
              ? DEFAULT_OFF_LABEL
              : log.checkInTime || "-",
          "ทำ OT": log.otEnabled ? "ทำ OT" : "ไม่ทำ",
          "ช่วงเวลา OT": log.otTimeRange || "-",
          "ชม. OT": log.otEnabled ? log.otHours : 0,
          "งาน OT / หมายเหตุ": log.otTask || log.note || "",
        });
      });
    });
    if (dailyRows.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(dailyRows),
        "รายละเอียดรายวัน"
      );
    }

    const fileTag =
      preset === "this_month" || preset === "prev_month"
        ? selectedMonthYm
        : `${dateRange.startYmd}_to_${dateRange.endYmd}`;
    XLSX.writeFile(wb, `Workforce_Performance_Stats_${fileTag}.xlsx`);
    onLogTransaction?.(
      "Export Workforce Performance Statistics (Excel)",
      `Period: ${dateRange.label} (${filteredIndividualRows.length} staff)`,
      "Completed"
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Period Selector & Unified KPI Panel */}
      <div className={STAT_PANEL}>
        {/* Header Bar */}
        <div className={STAT_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[#087eaf]/10 text-[#087eaf] dark:bg-sky-500/15 dark:text-sky-400">
              <TrendingUp size={15} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="!m-0 text-[13px] font-bold leading-tight tracking-tight text-[#1d2d3e] dark:text-slate-100">
                  สถิติการปฎิบัติงาน — รายบุคคล & รายส่วนงาน
                </h2>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#087eaf] dark:text-sky-400">
                  {dateRange.label}
                </span>
              </div>
              <p className="!m-0 mt-0.5 text-[11px] leading-tight text-[#5b6770] dark:text-slate-400">
                สรุปการทำงาน มาปกติ · สาย · ลา · ขาดงาน · วันหยุด · OT สะสม (ครอบคลุม{" "}
                <span className="font-mono font-semibold tabular-nums">
                  {dataCoverage.totalSpanDays}
                </span>{" "}
                วัน · มีบันทึกเช็คชื่อ{" "}
                <span className="font-mono font-semibold tabular-nums">
                  {dataCoverage.attendanceDaysCount}
                </span>{" "}
                วัน · แผน OT{" "}
                <span className="font-mono font-semibold tabular-nums">
                  {dataCoverage.otDaysCount}
                </span>{" "}
                วัน)
              </p>
            </div>
          </div>

          {/* Right Controls: Presets + Date Controls + Export */}
          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <div
              role="group"
              aria-label="เลือกช่วงเวลาสถิติ"
              className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
            >
              {(
                [
                  { id: "this_month", label: "เดือนนี้" },
                  { id: "prev_month", label: "เดือนที่แล้ว" },
                  { id: "last_7", label: "7 วัน" },
                  { id: "last_30", label: "30 วัน" },
                  { id: "custom", label: "กำหนดเอง" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectPreset(opt.id)}
                  className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                    preset === opt.id
                      ? "bg-[#087eaf] text-white"
                      : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {(preset === "this_month" || preset === "prev_month") && (
              <div className="inline-flex h-[30px] items-stretch divide-x divide-[#b9c9d2] rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                <button
                  type="button"
                  onClick={() => {
                    const next = shiftMonthYm(selectedMonthYm, -1);
                    setSelectedMonthYm(next);
                    setPreset(next === currentMonthYm ? "this_month" : "prev_month");
                  }}
                  title="เดือนก่อนหน้า"
                  className="inline-flex cursor-pointer items-center justify-center px-1.5 text-[#1d2d3e] hover:bg-[#edf7fb] dark:text-slate-200 dark:hover:bg-[#152b4f]"
                >
                  <ChevronLeft size={13} />
                </button>
                <input
                  type="month"
                  value={selectedMonthYm}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setSelectedMonthYm(e.target.value);
                    setPreset(
                      e.target.value === currentMonthYm ? "this_month" : "prev_month"
                    );
                  }}
                  aria-label="เลือกเดือนสถิติ"
                  className="bg-transparent px-2 font-mono !text-[11.5px] font-semibold !leading-none text-[#1d2d3e] outline-none cursor-pointer dark:text-slate-100 dark:[color-scheme:dark]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = shiftMonthYm(selectedMonthYm, 1);
                    setSelectedMonthYm(next);
                    setPreset(next === currentMonthYm ? "this_month" : "prev_month");
                  }}
                  title="เดือนถัดไป"
                  className="inline-flex cursor-pointer items-center justify-center px-1.5 text-[#1d2d3e] hover:bg-[#edf7fb] dark:text-slate-200 dark:hover:bg-[#152b4f]"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            )}

            {preset === "custom" && (
              <div className="inline-flex items-center gap-1">
                <input
                  type="date"
                  value={customStartYmd}
                  onChange={(e) => {
                    if (e.target.value) setCustomStartYmd(e.target.value);
                  }}
                  aria-label="วันที่เริ่มต้น"
                  className={`${STAT_INPUT} !px-2 font-mono dark:[color-scheme:dark]`}
                />
                <span className="text-[11px] font-semibold text-slate-400">–</span>
                <input
                  type="date"
                  value={customEndYmd}
                  onChange={(e) => {
                    if (e.target.value) setCustomEndYmd(e.target.value);
                  }}
                  aria-label="วันที่สิ้นสุด"
                  className={`${STAT_INPUT} !px-2 font-mono dark:[color-scheme:dark]`}
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setRefreshNonce((n) => n + 1)}
              disabled={isLoading}
              className={STAT_BTN_SECONDARY}
              title="โหลดข้อมูลสถิติใหม่"
            >
              <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
              <span>{isLoading ? "กำลังโหลด..." : "รีเฟรช"}</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredIndividualRows.length === 0}
              className={STAT_BTN_EXCEL}
            >
              <Download size={12} />
              <span>ส่งออก Excel</span>
            </button>
          </div>
        </div>

        {/* Unified 6-Column Divided KPI Strip */}
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 xl:grid-cols-6 xl:divide-y-0 dark:divide-[#1e3a5f]">
          {/* KPI 1: Workforce Scope */}
          <div className={STAT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={STAT_KPI_LABEL}>กำลังพลที่วิเคราะห์</span>
              <Users size={12} className="shrink-0 text-[#087eaf] dark:text-sky-400" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                {kpi.headcount}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              มาครบ 100%:{" "}
              <strong className="text-[#107e3e] dark:text-emerald-400">
                {kpi.perfectCount}
              </strong>{" "}
              คน · หยุด <strong>{kpi.offDays}</strong> วัน
            </div>
          </div>

          {/* KPI 2: Attendance Rate */}
          <div className={STAT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={STAT_KPI_LABEL}>อัตราการมาทำงาน</span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                {kpi.workingDays} วัน
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
                {kpi.attendanceRate !== null ? `${kpi.attendanceRate}%` : "-"}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              ปกติ <strong>{kpi.presentDays}</strong> · สาย{" "}
              <strong className="text-amber-700 dark:text-amber-400">{kpi.lateDays}</strong>{" "}
              / {kpi.expectedWorkDays} วัน
            </div>
          </div>

          {/* KPI 3: Punctuality / On-Time */}
          <div className={STAT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={STAT_KPI_LABEL}>ความตรงต่อเวลา</span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                สาย {kpi.lateDays} ครั้ง
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                {kpi.onTimeRate !== null ? `${kpi.onTimeRate}%` : "-"}
              </span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              ผู้เคยมาสาย <strong>{kpi.lateEmployees}</strong> คน
            </div>
          </div>

          {/* KPI 4: Leave & Absent */}
          <div className={STAT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={STAT_KPI_LABEL}>ลางาน / ขาดงานรวม</span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                ขาด {kpi.absentDays}
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-rose-700 dark:text-rose-400">
                {kpi.leaveDays + kpi.absentDays}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน-วัน</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              ล่วงหน้า <strong>{kpi.leaveAdvanceDays}</strong> · ฉุกเฉิน{" "}
              <strong className="text-rose-700 dark:text-rose-400">
                {kpi.leaveEmergencyDays}
              </strong>
            </div>
          </div>

          {/* KPI 5: Accumulated OT Hours */}
          <div className={STAT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={STAT_KPI_LABEL}>ชั่วโมง OT สะสม</span>
              <Clock size={12} className="shrink-0 text-purple-600 dark:text-purple-400" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-purple-700 dark:text-purple-400">
                {kpi.otHours.toLocaleString("en-US", { maximumFractionDigits: 2 })}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">ชม.</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              <strong>{kpi.otEmployees}</strong> คน · <strong>{kpi.otDays}</strong> วัน ·
              เฉลี่ย <strong>{kpi.avgOtHoursPerHead}</strong> ชม./คน
            </div>
          </div>

          {/* KPI 6: Watchlist / Risk */}
          <div className={STAT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={STAT_KPI_LABEL}>กลุ่มเฝ้าระวัง</span>
              <AlertTriangle
                size={12}
                className="shrink-0 text-amber-600 dark:text-amber-400"
              />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-amber-700 dark:text-amber-400">
                {kpi.atRiskCount}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] dark:text-slate-400">
              ขาด ≥1 หรือ สาย ≥3 หรือ ฉุกเฉิน ≥2
            </div>
          </div>
        </div>
      </div>

      {/* Comparative Charts & Highlights Row */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
        {/* Left: Department Comparison Bars */}
        <div className={`${STAT_PANEL} lg:col-span-7`}>
          <div className={STAT_PANEL_HEADER}>
            <div className="flex items-center gap-1.5">
              <BarChart3 size={13} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <h3 className="!m-0 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                เปรียบเทียบอัตราการมาทำงาน & ชั่วโมง OT รายส่วนงาน
              </h3>
            </div>
            <span className="text-[10.5px] text-[#5b6770] dark:text-slate-400">
              คลิกส่วนงานเพื่อกรองตารางด้านล่าง
            </span>
          </div>

          <div className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]/70">
            {departmentStats.length === 0 ? (
              <div className="px-4 py-8 text-center text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                ยังไม่มีข้อมูลส่วนงานในช่วงเวลาที่เลือก
              </div>
            ) : (
              departmentStats.map((d) => {
                const isActiveDept = departmentFilter === d.department;
                const attPct = d.attendanceRate ?? 0;
                const otWidthPct =
                  d.otHours > 0 ? Math.max(4, Math.round((d.otHours / maxDeptOtHours) * 100)) : 0;

                return (
                  <button
                    key={d.department}
                    type="button"
                    onClick={() =>
                      setDepartmentFilter((prev) =>
                        prev === d.department ? "all" : d.department
                      )
                    }
                    className={`flex w-full cursor-pointer flex-col gap-1 px-3.5 py-2 text-left transition-colors ${
                      isActiveDept
                        ? "bg-[#edf7fb] dark:bg-[#152b4f]"
                        : "hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="truncate font-semibold text-[#1d2d3e] dark:text-slate-100">
                          {d.department}
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                          ({d.headcount} คน)
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 font-mono text-[10.5px] tabular-nums">
                        <span className="font-semibold text-[#107e3e] dark:text-emerald-400">
                          มา {d.attendanceRate !== null ? `${d.attendanceRate}%` : "-"}
                        </span>
                        <span className="text-[#5b6770] dark:text-slate-400">
                          ลา {d.leaveDays} · สาย {d.lateDays} · ขาด{" "}
                          <strong className="text-rose-700 dark:text-rose-400">
                            {d.absentDays}
                          </strong>
                        </span>
                        <span className="font-bold text-purple-700 dark:text-purple-400">
                          OT {formatHours(d.otHours)} ชม.
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {/* Attendance % Bar */}
                      <div className="h-[6px] w-full overflow-hidden rounded-[2px] bg-[#edf1f4] dark:bg-[#0c1930]">
                        <div
                          className={`h-full transition-all ${
                            attPct >= 95
                              ? "bg-[#107e3e]"
                              : attPct >= 85
                              ? "bg-[#087eaf]"
                              : "bg-amber-600"
                          }`}
                          style={{ width: `${Math.min(100, attPct)}%` }}
                        />
                      </div>

                      {/* OT Hours Relative Bar */}
                      <div className="h-[6px] w-full overflow-hidden rounded-[2px] bg-[#edf1f4] dark:bg-[#0c1930]">
                        <div
                          className="h-full bg-purple-600 transition-all dark:bg-purple-400"
                          style={{ width: `${otWidthPct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Top Rankings + Leave Type Breakdown */}
        <div className={`${STAT_PANEL} flex flex-col lg:col-span-5`}>
          <div className={STAT_PANEL_HEADER}>
            <div className="flex items-center gap-1.5">
              <Award size={13} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <h3 className="!m-0 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                อันดับเด่น & สัดส่วนประเภทการลา
              </h3>
            </div>

            <div
              role="group"
              aria-label="เลือกหมวดอันดับ"
              className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
            >
              {(
                [
                  { id: "top_ot", label: "OT สูงสุด" },
                  { id: "risk_watch", label: "ขาด/สาย" },
                  { id: "top_leave", label: "ลามากสุด" },
                  { id: "perfect", label: "มาครบ" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHighlightTab(tab.id)}
                  className={`inline-flex h-[24px] cursor-pointer items-center whitespace-nowrap px-2 !text-[10.5px] font-semibold !leading-none transition-colors ${
                    highlightTab === tab.id
                      ? "bg-[#087eaf] text-white"
                      : "text-[#4a5568] hover:bg-[#edf7fb] dark:text-slate-300 dark:hover:bg-[#152b4f]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]/70">
            {highlightList.length === 0 ? (
              <div className="px-3.5 py-6 text-center text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                ไม่มีข้อมูลในหมวดนี้สำหรับช่วงเวลาที่เลือก
              </div>
            ) : (
              highlightList.map((row, idx) => (
                <button
                  key={row.employee.employeeId}
                  type="button"
                  onClick={() => setDetailEmployeeId(row.employee.employeeId)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-1.5 text-left !text-[11px] transition-colors hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-[16px] shrink-0 font-mono text-[10.5px] font-bold tabular-nums text-slate-400">
                      {idx + 1}.
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold leading-tight text-[#1d2d3e] dark:text-slate-100">
                        {row.employee.employeeName}
                      </div>
                      <div className="truncate text-[10px] leading-tight text-[#6a6d70] dark:text-slate-400">
                        {row.department} · {row.employee.employeeId}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono text-[11px] font-bold tabular-nums">
                    {highlightTab === "top_ot" && (
                      <span className="text-purple-700 dark:text-purple-400">
                        {formatHours(row.otHours)} ชม. ({row.otDays} วัน)
                      </span>
                    )}
                    {highlightTab === "risk_watch" && (
                      <span className="text-rose-700 dark:text-rose-400">
                        ขาด {row.absentDays} · สาย {row.lateDays} · ฉุกเฉิน{" "}
                        {row.leaveEmergencyDays}
                      </span>
                    )}
                    {highlightTab === "top_leave" && (
                      <span className="text-[#087eaf] dark:text-[#38bdf8]">
                        ลา {row.leaveDays} วัน
                      </span>
                    )}
                    {highlightTab === "perfect" && (
                      <span className="text-[#107e3e] dark:text-emerald-400">
                        มาครบ {row.workingDays} วัน
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Leave Type Distribution Footer */}
          <div className="mt-auto border-t border-[#d9e0e5] bg-[#f8fafc] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0c1930]/80">
            <div className="mb-1 flex items-center justify-between text-[10.5px] font-bold text-[#4a5568] dark:text-slate-300">
              <span>สัดส่วนประเภทการลาในช่วงเวลานี้</span>
              <span className="font-mono tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                รวม {kpi.leaveDays} วัน
              </span>
            </div>
            {kpi.leaveTypeBreakdown.length === 0 ? (
              <div className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                ไม่มีรายการลางานในช่วงเวลาที่เลือก
              </div>
            ) : (
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#1d2d3e] dark:text-slate-200">
                {kpi.leaveTypeBreakdown.slice(0, 6).map((item) => (
                  <span key={item.type} className="whitespace-nowrap">
                    <span className="font-semibold">{item.type}</span>{" "}
                    <span className="font-mono text-[10.5px] tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                      {item.count} วัน ({item.pct}%)
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Section 1: Department Statistics Matrix */}
      <div className={STAT_PANEL}>
        <div className={STAT_PANEL_HEADER}>
          <div className="flex items-center gap-1.5">
            <Building2 size={13} className="text-[#087eaf] dark:text-[#38bdf8]" />
            <h3 className="!m-0 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
              1. สถิติการปฎิบัติงานรายส่วนงาน ({departmentStats.length} ส่วนงาน)
            </h3>
          </div>
          {departmentFilter !== "all" && (
            <button
              type="button"
              onClick={() => setDepartmentFilter("all")}
              className="cursor-pointer !text-[11px] font-semibold text-[#087eaf] hover:underline dark:text-[#38bdf8]"
            >
              แสดงทุกส่วนงาน
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                <th className="min-w-[155px] whitespace-nowrap !px-3 !py-2 !text-left">ส่วนงาน</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">กำลังพล</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">มาปกติ</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">สาย</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">ลา (ล่วง/ฉุก)</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">ขาด</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">หยุด</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">อัตราการมา</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">ตรงเวลา</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">OT (คน-วัน)</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">ชม. OT รวม</th>
                <th className="whitespace-nowrap !px-3 !py-2 !text-right">เฉลี่ย OT/คน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {departmentStats.map((d) => {
                const isSelected = departmentFilter === d.department;
                return (
                  <tr
                    key={d.department}
                    onClick={() =>
                      setDepartmentFilter((prev) =>
                        prev === d.department ? "all" : d.department
                      )
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#edf7fb] dark:bg-[#152b4f]"
                        : "hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                    }`}
                  >
                    <td className="!px-3 !py-1.5 !text-left font-semibold text-[#1d2d3e] dark:text-slate-100">
                      {d.department}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums text-[#5b6770] dark:text-slate-300">
                      {d.headcount}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-semibold tabular-nums text-[#107e3e] dark:text-emerald-400">
                      {d.presentDays}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      {d.lateDays}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                      <strong>{d.leaveDays}</strong>
                      {d.leaveDays > 0 && (
                        <span className="ml-1 text-[10px] text-[#5b6770] dark:text-slate-400">
                          ({d.leaveAdvanceDays}/{d.leaveEmergencyDays})
                        </span>
                      )}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-bold tabular-nums text-rose-700 dark:text-rose-400">
                      {d.absentDays}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums text-[#5b6770] dark:text-slate-400">
                      {d.offDays}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                      {d.attendanceRate !== null ? `${d.attendanceRate}%` : "-"}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums text-[#4a5568] dark:text-slate-300">
                      {d.onTimeRate !== null ? `${d.onTimeRate}%` : "-"}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums text-[#4a5568] dark:text-slate-300">
                      {d.otDays}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-bold tabular-nums text-purple-700 dark:text-purple-400">
                      {formatHours(d.otHours)}
                    </td>
                    <td className="!px-3 !py-1.5 !text-right font-mono tabular-nums text-[#5b6770] dark:text-slate-300">
                      {d.avgOtHoursPerHead}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {departmentStats.length > 0 && (
              <tfoot>
                <tr className="border-t border-[#d9e0e5] bg-[#f7f9fb] text-[11.5px] font-bold text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-100">
                  <td className="!px-3 !py-2 !text-left">รวมทุกส่วนงาน</td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums">
                    {allEmployeeStats.length}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums text-[#107e3e] dark:text-emerald-400">
                    {departmentStats.reduce((s, d) => s + d.presentDays, 0)}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {departmentStats.reduce((s, d) => s + d.lateDays, 0)}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                    {departmentStats.reduce((s, d) => s + d.leaveDays, 0)}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    {departmentStats.reduce((s, d) => s + d.absentDays, 0)}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums">
                    {departmentStats.reduce((s, d) => s + d.offDays, 0)}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums">
                    {(() => {
                      const w = departmentStats.reduce((s, d) => s + d.workingDays, 0);
                      const e = departmentStats.reduce((s, d) => s + d.expectedWorkDays, 0);
                      return e > 0 ? `${round1((w / e) * 100)}%` : "-";
                    })()}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums">
                    {(() => {
                      const p = departmentStats.reduce((s, d) => s + d.presentDays, 0);
                      const w = departmentStats.reduce((s, d) => s + d.workingDays, 0);
                      return w > 0 ? `${round1((p / w) * 100)}%` : "-";
                    })()}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums">
                    {departmentStats.reduce((s, d) => s + d.otDays, 0)}
                  </td>
                  <td className="!px-2 !py-2 !text-right font-mono tabular-nums text-purple-700 dark:text-purple-400">
                    {formatHours(
                      round2(departmentStats.reduce((s, d) => s + d.otHours, 0))
                    )}
                  </td>
                  <td className="!px-3 !py-2 !text-right font-mono tabular-nums">
                    {allEmployeeStats.length > 0
                      ? round1(
                          departmentStats.reduce((s, d) => s + d.otHours, 0) /
                            allEmployeeStats.length
                        )
                      : 0}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Section 2: Individual Performance Statistics Table */}
      <div className={STAT_PANEL}>
        <div className={STAT_PANEL_HEADER}>
          <div className="flex items-center gap-1.5">
            <Users size={13} className="text-[#087eaf] dark:text-[#38bdf8]" />
            <h3 className="!m-0 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
              2. สถิติการปฎิบัติงานรายบุคคล ({filteredIndividualRows.length} คน)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative min-w-[165px] sm:w-[205px]">
              <Search
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อ รหัส ระดับ ประเภทลา..."
                className={`${STAT_INPUT} w-full pl-7 pr-2`}
              />
            </div>

            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="กรองตามส่วนงาน"
              className={`${STAT_INPUT} cursor-pointer`}
            >
              <option value="all">ทุกส่วนงาน ({allDepartments.length})</option>
              {allDepartments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              value={gradeFilter}
              onChange={(e) =>
                setGradeFilter(e.target.value as "all" | EmployeeGrade | "unassigned")
              }
              aria-label="กรองตามระดับพนักงาน"
              className={`${STAT_INPUT} cursor-pointer`}
            >
              <option value="all">ทุกระดับ (G0–G9)</option>
              {EMPLOYEE_GRADES.map((g) => (
                <option key={g} value={g}>
                  ระดับ {g}
                </option>
              ))}
              <option value="unassigned">ยังไม่ระบุระดับ</option>
            </select>

            <div
              role="group"
              aria-label="กรองกลุ่มพนักงาน"
              className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
            >
              {(
                [
                  { id: "all", label: "ทั้งหมด" },
                  { id: "issues", label: "ขาด/สาย" },
                  { id: "leave", label: "มีการลา" },
                  { id: "ot", label: "ทำ OT" },
                  { id: "perfect", label: "มาครบ" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIndividualFocus(opt.id)}
                  className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                    individualFocus === opt.id
                      ? "bg-[#087eaf] text-white"
                      : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as IndividualSortKey)}
              aria-label="เรียงลำดับ"
              className={`${STAT_INPUT} cursor-pointer`}
            >
              <option value="ot_hours_desc">เรียง: ชม. OT มาก→น้อย</option>
              <option value="absent_desc">เรียง: ขาดงาน มาก→น้อย</option>
              <option value="late_desc">เรียง: มาสาย มาก→น้อย</option>
              <option value="leave_desc">เรียง: ลางาน มาก→น้อย</option>
              <option value="attendance_rate_asc">เรียง: อัตราการมา น้อย→มาก</option>
              <option value="attendance_rate_desc">เรียง: อัตราการมา มาก→น้อย</option>
              <option value="position">เรียง: ตามตำแหน่ง/ชื่อ</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setDepartmentFilter("all");
                  setGradeFilter("all");
                  setSearchQuery("");
                  setIndividualFocus("all");
                }}
                className={STAT_BTN_SECONDARY}
              >
                <RotateCcw size={11} />
                <span>ล้าง</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                <th className="w-[40px] whitespace-nowrap !px-2.5 !py-2 !text-center">#</th>
                <th className="min-w-[180px] whitespace-nowrap !px-2.5 !py-2 !text-left">
                  ชื่อพนักงาน / รหัส / ระดับ
                </th>
                <th className="min-w-[125px] whitespace-nowrap !px-2.5 !py-2 !text-left">ส่วนงาน</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">มาปกติ</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">สาย</th>
                <th className="min-w-[130px] whitespace-nowrap !px-2 !py-2 !text-left">
                  ลา (จำนวน · ประเภท)
                </th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">ขาด</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">หยุด</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">อัตราการมา</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">ตรงเวลา</th>
                <th className="whitespace-nowrap !px-2 !py-2 !text-right">OT (วัน / ชม.)</th>
                <th className="w-[74px] whitespace-nowrap !px-2.5 !py-2 !text-center">
                  รายวัน
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {filteredIndividualRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={12}
                    className="!px-4 !py-8 !text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                  >
                    ไม่พบรายชื่อพนักงานที่ตรงกับเงื่อนไขการกรอง
                  </td>
                </tr>
              ) : (
                filteredIndividualRows.map((row, idx) => (
                  <tr
                    key={row.employee.employeeId}
                    className={`transition-colors hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40 ${
                      row.isAtRisk ? "bg-rose-50/40 dark:bg-rose-950/15" : ""
                    }`}
                  >
                    <td className="!px-2.5 !py-1.5 !text-center font-mono text-[10.5px] tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="!px-2.5 !py-1.5 !text-left">
                      <div className="font-semibold leading-tight text-[#1d2d3e] dark:text-slate-100">
                        {row.employee.employeeName}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-[#6a6d70] dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {row.employee.employeeId}
                        </span>
                        {row.employee.employeeGrade && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-semibold text-[#075985] dark:text-[#38bdf8]">
                              {row.employee.employeeGrade}
                            </span>
                          </>
                        )}
                        {(row.employee.jobPosition || row.employee.role) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[125px]">
                              {row.employee.jobPosition || row.employee.role}
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="!px-2.5 !py-1.5 !text-left text-[#32363a] dark:text-slate-200">
                      {row.department}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-semibold tabular-nums text-[#107e3e] dark:text-emerald-400">
                      {row.presentDays}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      {row.lateDays > 0 ? row.lateDays : "-"}
                    </td>
                    <td className="!px-2 !py-1.5 !text-left text-[11px]">
                      {row.leaveDays === 0 ? (
                        <span className="font-mono text-slate-400">-</span>
                      ) : (
                        <div>
                          <span className="font-mono font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                            {row.leaveDays} วัน
                          </span>{" "}
                          <span className="text-[10.5px] text-[#5b6770] dark:text-slate-400">
                            ·{" "}
                            {row.leaveTypeCounts
                              .slice(0, 2)
                              .map((l) => `${l.type}(${l.count})`)
                              .join(", ")}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-bold tabular-nums text-rose-700 dark:text-rose-400">
                      {row.absentDays > 0 ? row.absentDays : "-"}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums text-[#5b6770] dark:text-slate-400">
                      {row.offDays > 0 ? row.offDays : "-"}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono font-bold tabular-nums">
                      {row.attendanceRate !== null ? (
                        <span
                          className={
                            row.attendanceRate >= 95
                              ? "text-[#107e3e] dark:text-emerald-400"
                              : row.attendanceRate >= 85
                              ? "text-[#087eaf] dark:text-[#38bdf8]"
                              : "text-rose-700 dark:text-rose-400"
                          }
                        >
                          {row.attendanceRate}%
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums text-[#4a5568] dark:text-slate-300">
                      {row.onTimeRate !== null ? `${row.onTimeRate}%` : "-"}
                    </td>
                    <td className="!px-2 !py-1.5 !text-right font-mono tabular-nums whitespace-nowrap">
                      {row.otDays > 0 ? (
                        <span className="font-bold text-purple-700 dark:text-purple-400">
                          {row.otDays} วัน · {formatHours(row.otHours)} ชม.
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="!px-2.5 !py-1.5 !text-center">
                      <button
                        type="button"
                        onClick={() => setDetailEmployeeId(row.employee.employeeId)}
                        className="inline-flex h-[24px] cursor-pointer items-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[10.5px] font-semibold !leading-none text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-[#38bdf8] dark:hover:bg-[#152b4f]"
                      >
                        <Eye size={11} />
                        <span>ดู</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Individual Daily Breakdown Modal */}
      {detailEmployeeRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-stats-modal-title"
          onClick={() => setDetailEmployeeId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-[760px] flex-col overflow-hidden rounded-[6px] border border-[#b9c9d2] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#111e38]"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <div className="min-w-0">
                <h3
                  id="emp-stats-modal-title"
                  className="!m-0 truncate text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100"
                >
                  ประวัติการปฎิบัติงานรายวัน — {detailEmployeeRow.employee.employeeName}
                </h3>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#5b6770] dark:text-slate-400">
                  <span className="font-mono tabular-nums">
                    {detailEmployeeRow.employee.employeeId}
                  </span>
                  {detailEmployeeRow.employee.employeeGrade && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-[#075985] dark:text-[#38bdf8]">
                        ระดับ {detailEmployeeRow.employee.employeeGrade}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{detailEmployeeRow.department}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{dateRange.label}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDetailEmployeeId(null)}
                aria-label="ปิดหน้าต่าง"
                className="inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-[#5b6770] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
              >
                <X size={14} />
              </button>
            </div>

            {/* Modal Compact KPI Strip */}
            <div className="grid grid-cols-3 divide-x divide-y divide-[#e5eaee] border-b border-[#d9e0e5] bg-[#fafbfc] sm:grid-cols-6 sm:divide-y-0 dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
              <div className="px-3 py-2">
                <div className="text-[10px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  มาปกติ
                </div>
                <div className="font-mono text-[15px] font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                  {detailEmployeeRow.presentDays}
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[10px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  มาสาย
                </div>
                <div className="font-mono text-[15px] font-bold tabular-nums text-amber-700 dark:text-amber-400">
                  {detailEmployeeRow.lateDays}
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[10px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  ลางาน
                </div>
                <div className="font-mono text-[15px] font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                  {detailEmployeeRow.leaveDays}
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[10px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  ขาดงาน
                </div>
                <div className="font-mono text-[15px] font-bold tabular-nums text-rose-700 dark:text-rose-400">
                  {detailEmployeeRow.absentDays}
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[10px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  อัตราการมา
                </div>
                <div className="font-mono text-[15px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                  {detailEmployeeRow.attendanceRate !== null
                    ? `${detailEmployeeRow.attendanceRate}%`
                    : "-"}
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-[10px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  OT สะสม
                </div>
                <div className="font-mono text-[15px] font-bold tabular-nums text-purple-700 dark:text-purple-400">
                  {formatHours(detailEmployeeRow.otHours)} ชม.
                </div>
              </div>
            </div>

            {/* Daily Records Table */}
            <div className="flex-1 overflow-y-auto">
              {detailEmployeeRow.dailyLogs.length === 0 ? (
                <div className="px-4 py-10 text-center text-[12px] text-[#6a6d70] dark:text-slate-400">
                  ยังไม่มีบันทึกเช็คชื่อหรือแผน OT ของพนักงานท่านนี้ในช่วงเวลาที่เลือก
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <thead className="sticky top-0 z-10 border-b border-[#d9e0e5] bg-[#f2f5f7] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                    <tr>
                      <th className="whitespace-nowrap !px-3.5 !py-1.5 !text-left">วันที่</th>
                      <th className="whitespace-nowrap !px-2.5 !py-1.5 !text-left">สถานะ</th>
                      <th className="whitespace-nowrap !px-2.5 !py-1.5 !text-left">
                        รายละเอียด (เวลาเข้า / ประเภทลา)
                      </th>
                      <th className="whitespace-nowrap !px-2.5 !py-1.5 !text-right">
                        OT (ช่วงเวลา · ชม.)
                      </th>
                      <th className="whitespace-nowrap !px-3.5 !py-1.5 !text-left">งาน OT / หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]/70">
                    {detailEmployeeRow.dailyLogs.map((log) => (
                      <tr
                        key={log.dateYmd}
                        className="hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                      >
                        <td className="whitespace-nowrap !px-3.5 !py-1.5 !text-left font-mono text-[11px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                          {formatThaiDateHeader(log.dateYmd)}
                        </td>
                        <td className="whitespace-nowrap !px-2.5 !py-1.5 !text-left font-bold">
                          <span
                            className={
                              log.status === "present"
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : log.status === "late"
                                ? "text-amber-700 dark:text-amber-400"
                                : log.status === "leave"
                                ? "text-[#087eaf] dark:text-[#38bdf8]"
                                : log.status === "absent"
                                ? "text-rose-700 dark:text-rose-400"
                                : "text-[#5b6770] dark:text-slate-400"
                            }
                          >
                            {getStatusThaiLabel(log.status)}
                          </span>
                        </td>
                        <td className="!px-2.5 !py-1.5 !text-left text-[#32363a] dark:text-slate-200">
                          {log.status === "leave"
                            ? `${log.leaveType || "ลางาน"}${
                                log.leaveNoticeLabel ? ` (${log.leaveNoticeLabel})` : ""
                              }`
                            : log.status === "off"
                            ? DEFAULT_OFF_LABEL
                            : log.checkInTime
                            ? `เข้า ${log.checkInTime} น.`
                            : "—"}
                        </td>
                        <td className="whitespace-nowrap !px-2.5 !py-1.5 !text-right font-mono tabular-nums">
                          {log.otEnabled ? (
                            <span className="font-bold text-purple-700 dark:text-purple-400">
                              {log.otTimeRange} ({formatHours(log.otHours)} ชม.)
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="!px-3.5 !py-1.5 !text-left text-[#4a5568] dark:text-slate-300">
                          {log.otTask || log.note || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
                พบข้อมูลบันทึก{" "}
                <strong className="font-mono tabular-nums">
                  {detailEmployeeRow.dailyLogs.length}
                </strong>{" "}
                วัน
              </span>
              <button
                type="button"
                onClick={() => setDetailEmployeeId(null)}
                className={STAT_BTN_SECONDARY}
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
