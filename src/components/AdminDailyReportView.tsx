/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  FileBarChart2,
  Moon,
  Printer,
  RotateCcw,
  Search,
  Sun,
  TrendingUp,
  Users,
} from "lucide-react";
import { Employee } from "../types/officer";
import { normalizeDepartmentName } from "../data/officerData";
import { compareEmployeesByPosition } from "../utils/positionOrder";
import {
  addDaysToYmd,
  DailyShiftValue,
  DayKey,
  formatThaiWeekRangeLabel,
  getWeekStartYmd,
  loadCachedWeeklyShiftSchedule,
  parseLocalYmd,
  subscribeWeeklyShiftSchedule,
  WeeklyShiftScheduleDoc,
} from "../services/weeklyShiftScheduleService";
import {
  DailyAttendanceDoc,
  DailyAttendanceStatus,
  DEFAULT_OFF_LABEL,
  EmployeeDailyAttendanceEntry,
  formatThaiDateHeader,
  getLeaveNoticeLabel,
  getSafeDateYmd,
  loadCachedDailyAttendance,
  subscribeDailyAttendance,
} from "../services/dailyAttendanceService";
import {
  calculateOtHours,
  DailyOtPlanDoc,
  EmployeeDailyOtPlanEntry,
  loadCachedDailyOtPlan,
  subscribeDailyOtPlan,
} from "../services/dailyOtPlanService";
import type { AdminWorkforceTab } from "./AdminWorkforcePortal";
import { AdminWorkforceStatsView } from "./AdminWorkforceStatsView";

type ReportSubTab = "daily" | "performance_stats";

interface AdminDailyReportViewProps {
  employees: Employee[];
  onNavigateTab?: (tab: AdminWorkforceTab) => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

// ============================================================================
// SAP Fiori Horizon Compact Tokens (Harmonized with TransportOperations)
// ============================================================================
const REPORT_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const REPORT_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const REPORT_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[11.5px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const REPORT_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const REPORT_BTN_SECONDARY = `${REPORT_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const REPORT_BTN_SUCCESS = `${REPORT_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
const REPORT_BTN_COMPACT =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold !leading-none whitespace-nowrap shrink-0 text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const REPORT_KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5";
const REPORT_KPI_LABEL =
  "truncate text-[11px] font-semibold leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";

type FocusFilter =
  | "all"
  | "working"
  | "leave"
  | "exceptions"
  | "unchecked"
  | "ot_planned"
  | "ot_conflict";

interface UnifiedEmployeeDailyRow {
  employee: Employee;
  department: string;
  scheduledShift: DailyShiftValue;
  shiftFromWeeklyDoc: boolean;
  attendanceEntry?: EmployeeDailyAttendanceEntry;
  attendanceStatus: DailyAttendanceStatus | "unchecked";
  attendanceDetailText: string;
  otEntry?: EmployeeDailyOtPlanEntry;
  otEnabled: boolean;
  otHours: number;
  otTimeRange: string;
  otTaskOrRemark: string;
  hasOtConflict: boolean;
}

interface DepartmentSummaryRow {
  department: string;
  total: number;
  shiftDay: number;
  shiftNight: number;
  shiftOff: number;
  present: number;
  late: number;
  leave: number;
  leaveAdvance: number;
  leaveEmergency: number;
  absent: number;
  off: number;
  unchecked: number;
  attendanceRate: number | null;
  otCount: number;
  otDayCount: number;
  otNightCount: number;
  otHours: number;
}

function getDayKeyFromYmd(ymd: string): DayKey {
  const dayIndex = parseLocalYmd(ymd).getDay(); // 0=Sun..6=Sat
  const map: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return map[dayIndex] || "mon";
}

function formatShiftLabel(shift: DailyShiftValue): string {
  if (shift === "day") return "กะเช้า";
  if (shift === "night") return "กะดึก";
  return "วันหยุด";
}

function formatAttendanceStatusLabel(status: DailyAttendanceStatus | "unchecked"): string {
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
      return "ยังไม่เช็คชื่อ";
  }
}

function formatUpdatedAtShort(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} น.`;
}

function buildAttendanceRemarkText(entry?: EmployeeDailyAttendanceEntry): string {
  if (!entry) return "";
  const parts: string[] = [];
  if (entry.status === "leave") {
    const leaveLabel = entry.leaveType || "ลางาน";
    const noticeLabel = getLeaveNoticeLabel(entry.leaveNoticeType);
    parts.push(noticeLabel ? `${leaveLabel} (${noticeLabel})` : leaveLabel);
  } else if (entry.status === "absent") {
    parts.push("ขาดงาน");
  } else if (entry.status === "off") {
    parts.push(entry.offType || DEFAULT_OFF_LABEL);
  } else if (entry.status === "late") {
    parts.push(entry.checkInTime ? `มาสาย (${entry.checkInTime})` : "มาสาย");
  }
  if (entry.note && entry.note.trim()) {
    parts.push(entry.note.trim());
  }
  return parts.join(" · ");
}

export function AdminDailyReportView({
  employees,
  onNavigateTab,
  onLogTransaction,
}: AdminDailyReportViewProps) {
  const [reportSubTab, setReportSubTab] = useState<ReportSubTab>("daily");
  const todayYmd = useMemo(() => getSafeDateYmd(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);

  const weekStartYmd = useMemo(() => getWeekStartYmd(selectedDate), [selectedDate]);
  const dayKey = useMemo(() => getDayKeyFromYmd(selectedDate), [selectedDate]);
  const weekRangeMeta = useMemo(() => formatThaiWeekRangeLabel(weekStartYmd), [weekStartYmd]);
  const thaiDateHeader = useMemo(() => formatThaiDateHeader(selectedDate), [selectedDate]);

  // Read-only Firestore subscriptions initialized from localStorage cache
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyShiftScheduleDoc | null>(() =>
    loadCachedWeeklyShiftSchedule(getWeekStartYmd(todayYmd))
  );
  const [attendanceDoc, setAttendanceDoc] = useState<DailyAttendanceDoc | null>(() =>
    loadCachedDailyAttendance(todayYmd)
  );
  const [otPlanDoc, setOtPlanDoc] = useState<DailyOtPlanDoc | null>(() =>
    loadCachedDailyOtPlan(todayYmd)
  );

  // Filters for the unified employee daily ledger
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState<string>("all");
  const [selectedShiftFilter, setSelectedShiftFilter] = useState<"all" | DailyShiftValue>("all");
  const [focusFilter, setFocusFilter] = useState<FocusFilter>("all");

  // Filters for the Leave-by-Department section
  const [showAllDeptsInLeave, setShowAllDeptsInLeave] = useState<boolean>(false);
  const [selectedLeaveTypeFilter, setSelectedLeaveTypeFilter] = useState<string>("all");

  useEffect(() => {
    setWeeklySchedule(loadCachedWeeklyShiftSchedule(weekStartYmd));
    const unsub = subscribeWeeklyShiftSchedule(weekStartYmd, (docData) => {
      setWeeklySchedule(docData);
    });
    return () => unsub();
  }, [weekStartYmd]);

  useEffect(() => {
    setAttendanceDoc(loadCachedDailyAttendance(selectedDate));
    const unsubAttendance = subscribeDailyAttendance(selectedDate, (docData) => {
      setAttendanceDoc(docData);
    });

    setOtPlanDoc(loadCachedDailyOtPlan(selectedDate));
    const unsubOt = subscribeDailyOtPlan(selectedDate, (docData) => {
      setOtPlanDoc(docData);
    });

    return () => {
      unsubAttendance();
      unsubOt();
    };
  }, [selectedDate]);

  const activeEmployees = useMemo(() => {
    return employees
      .filter((emp) => emp.employmentStatus !== "Inactive")
      .sort(compareEmployeesByPosition);
  }, [employees]);

  const unifiedRows = useMemo<UnifiedEmployeeDailyRow[]>(() => {
    return activeEmployees.map((emp) => {
      const dept = normalizeDepartmentName(emp.department);
      const weeklyEntry = weeklySchedule?.entries?.[emp.employeeId];
      const fallbackShift: DailyShiftValue = emp.workShift === "night" ? "night" : "day";
      const scheduledShift: DailyShiftValue = weeklyEntry?.days?.[dayKey] ?? fallbackShift;
      const shiftFromWeeklyDoc = Boolean(weeklyEntry);

      const attEntry = attendanceDoc?.entries?.[emp.employeeId];
      const attendanceStatus: DailyAttendanceStatus | "unchecked" = attEntry?.status ?? "unchecked";
      const attendanceDetailText = buildAttendanceRemarkText(attEntry);

      const otEntry = otPlanDoc?.entries?.[emp.employeeId];
      const otEnabled = Boolean(otEntry?.otEnabled);
      const otHours = otEnabled
        ? otEntry?.startTime && otEntry?.endTime
          ? calculateOtHours(otEntry.startTime, otEntry.endTime, selectedDate)
          : Number(otEntry?.hours || 0)
        : 0;
      const otTimeRange =
        otEnabled && otEntry?.startTime && otEntry?.endTime
          ? `${otEntry.startTime}–${otEntry.endTime}`
          : "-";

      // When OT is disabled, display attendance remark if any, else blank
      const otTaskOrRemark = otEnabled
        ? otEntry?.taskOrNote?.trim() || "-"
        : attendanceDetailText || "-";

      const hasOtConflict =
        otEnabled &&
        (attendanceStatus === "leave" ||
          attendanceStatus === "absent" ||
          attendanceStatus === "off");

      return {
        employee: emp,
        department: dept,
        scheduledShift,
        shiftFromWeeklyDoc,
        attendanceEntry: attEntry,
        attendanceStatus,
        attendanceDetailText,
        otEntry,
        otEnabled,
        otHours,
        otTimeRange,
        otTaskOrRemark,
        hasOtConflict,
      };
    });
  }, [activeEmployees, weeklySchedule, dayKey, attendanceDoc, otPlanDoc]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    unifiedRows.forEach((r) => set.add(r.department));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [unifiedRows]);

  // Overall KPI metrics across all 3 modules
  const summary = useMemo(() => {
    let total = 0;
    let shiftDay = 0;
    let shiftNight = 0;
    let shiftOff = 0;

    let present = 0;
    let late = 0;
    let leave = 0;
    let leaveAdvance = 0;
    let leaveEmergency = 0;
    let absent = 0;
    let off = 0;
    let unchecked = 0;

    let otCount = 0;
    let otDayCount = 0;
    let otNightCount = 0;
    let otHours = 0;
    let otDayHours = 0;
    let otNightHours = 0;
    let otConflictCount = 0;

    const shiftStats = {
      day: { scheduled: 0, working: 0, exception: 0, unchecked: 0, otCount: 0, otHours: 0 },
      night: { scheduled: 0, working: 0, exception: 0, unchecked: 0, otCount: 0, otHours: 0 },
    };

    const leaveTypeCounts = new Map<string, { total: number; advance: number; emergency: number }>();
    const otSlotCounts = new Map<string, { count: number; hours: number }>();
    const otTaskCounts = new Map<string, { count: number; hours: number }>();

    unifiedRows.forEach((row) => {
      total += 1;

      if (row.scheduledShift === "day") {
        shiftDay += 1;
        shiftStats.day.scheduled += 1;
      } else if (row.scheduledShift === "night") {
        shiftNight += 1;
        shiftStats.night.scheduled += 1;
      } else {
        shiftOff += 1;
      }

      if (row.attendanceStatus === "present") present += 1;
      else if (row.attendanceStatus === "late") late += 1;
      else if (row.attendanceStatus === "leave") {
        leave += 1;
        const notice = row.attendanceEntry?.leaveNoticeType;
        if (notice === "emergency") leaveEmergency += 1;
        else if (notice === "advance") leaveAdvance += 1;

        const lt = row.attendanceEntry?.leaveType?.trim() || "ไม่ระบุประเภทลา";
        const cur = leaveTypeCounts.get(lt) || { total: 0, advance: 0, emergency: 0 };
        cur.total += 1;
        if (notice === "emergency") cur.emergency += 1;
        else if (notice === "advance") cur.advance += 1;
        leaveTypeCounts.set(lt, cur);
      } else if (row.attendanceStatus === "absent") absent += 1;
      else if (row.attendanceStatus === "off") off += 1;
      else unchecked += 1;

      if (row.scheduledShift === "day" || row.scheduledShift === "night") {
        const bucket = shiftStats[row.scheduledShift];
        if (row.attendanceStatus === "present" || row.attendanceStatus === "late") {
          bucket.working += 1;
        } else if (row.attendanceStatus === "leave" || row.attendanceStatus === "absent") {
          bucket.exception += 1;
        } else if (row.attendanceStatus === "unchecked") {
          bucket.unchecked += 1;
        }
      }

      if (row.otEnabled) {
        otCount += 1;
        otHours += row.otHours;
        const otShift = row.otEntry?.shift || (row.scheduledShift === "night" ? "night" : "day");
        if (otShift === "night") {
          otNightCount += 1;
          otNightHours += row.otHours;
          shiftStats.night.otCount += 1;
          shiftStats.night.otHours += row.otHours;
        } else {
          otDayCount += 1;
          otDayHours += row.otHours;
          shiftStats.day.otCount += 1;
          shiftStats.day.otHours += row.otHours;
        }

        const slotKey = row.otTimeRange !== "-" ? row.otTimeRange : "ไม่ระบุเวลา";
        const slotCur = otSlotCounts.get(slotKey) || { count: 0, hours: 0 };
        slotCur.count += 1;
        slotCur.hours += row.otHours;
        otSlotCounts.set(slotKey, slotCur);

        const taskKey = row.otEntry?.taskOrNote?.trim() || "ไม่ระบุงานที่มอบหมาย";
        const taskCur = otTaskCounts.get(taskKey) || { count: 0, hours: 0 };
        taskCur.count += 1;
        taskCur.hours += row.otHours;
        otTaskCounts.set(taskKey, taskCur);
      }

      if (row.hasOtConflict) {
        otConflictCount += 1;
      }
    });

    const workingTotal = present + late;
    const effectiveOff = Math.max(off, shiftOff);
    const expectedWorking = Math.max(0, total - effectiveOff);
    const attendanceRate =
      expectedWorking > 0 ? Math.round((workingTotal / expectedWorking) * 1000) / 10 : null;
    const checkedCount = total - unchecked;
    const checkedRate = total > 0 ? Math.round((checkedCount / total) * 1000) / 10 : 0;
    const avgOtHours = otCount > 0 ? Math.round((otHours / otCount) * 10) / 10 : 0;

    return {
      total,
      shiftDay,
      shiftNight,
      shiftOff,
      present,
      late,
      workingTotal,
      leave,
      leaveAdvance,
      leaveEmergency,
      absent,
      off,
      unchecked,
      checkedCount,
      checkedRate,
      expectedWorking,
      attendanceRate,
      otCount,
      otDayCount,
      otNightCount,
      otHours: Math.round(otHours * 100) / 100,
      otDayHours: Math.round(otDayHours * 100) / 100,
      otNightHours: Math.round(otNightHours * 100) / 100,
      avgOtHours,
      otConflictCount,
      shiftStats,
      leaveBreakdown: Array.from(leaveTypeCounts.entries())
        .map(([label, stats]) => ({ label, ...stats }))
        .sort((a, b) => b.total - a.total),
      otSlotBreakdown: Array.from(otSlotCounts.entries())
        .map(([slot, stats]) => ({
          slot,
          count: stats.count,
          hours: Math.round(stats.hours * 100) / 100,
        }))
        .sort((a, b) => b.count - a.count),
      otTaskBreakdown: Array.from(otTaskCounts.entries())
        .map(([task, stats]) => ({
          task,
          count: stats.count,
          hours: Math.round(stats.hours * 100) / 100,
        }))
        .sort((a, b) => b.count - a.count),
    };
  }, [unifiedRows]);

  // Department Breakdown Matrix
  const departmentMatrix = useMemo<DepartmentSummaryRow[]>(() => {
    const map = new Map<string, DepartmentSummaryRow>();
    unifiedRows.forEach((row) => {
      let d = map.get(row.department);
      if (!d) {
        d = {
          department: row.department,
          total: 0,
          shiftDay: 0,
          shiftNight: 0,
          shiftOff: 0,
          present: 0,
          late: 0,
          leave: 0,
          leaveAdvance: 0,
          leaveEmergency: 0,
          absent: 0,
          off: 0,
          unchecked: 0,
          attendanceRate: null,
          otCount: 0,
          otDayCount: 0,
          otNightCount: 0,
          otHours: 0,
        };
        map.set(row.department, d);
      }
      d.total += 1;
      if (row.scheduledShift === "day") d.shiftDay += 1;
      else if (row.scheduledShift === "night") d.shiftNight += 1;
      else d.shiftOff += 1;

      if (row.attendanceStatus === "present") d.present += 1;
      else if (row.attendanceStatus === "late") d.late += 1;
      else if (row.attendanceStatus === "leave") {
        d.leave += 1;
        if (row.attendanceEntry?.leaveNoticeType === "emergency") d.leaveEmergency += 1;
        else if (row.attendanceEntry?.leaveNoticeType === "advance") d.leaveAdvance += 1;
      } else if (row.attendanceStatus === "absent") d.absent += 1;
      else if (row.attendanceStatus === "off") d.off += 1;
      else d.unchecked += 1;

      if (row.otEnabled) {
        d.otCount += 1;
        d.otHours = Math.round((d.otHours + row.otHours) * 100) / 100;
        const otShift = row.otEntry?.shift || (row.scheduledShift === "night" ? "night" : "day");
        if (otShift === "night") d.otNightCount += 1;
        else d.otDayCount += 1;
      }
    });

    return Array.from(map.values())
      .map((d) => {
        const expected = Math.max(0, d.total - Math.max(d.off, d.shiftOff));
        return {
          ...d,
          attendanceRate:
            expected > 0 ? Math.round(((d.present + d.late) / expected) * 1000) / 10 : null,
        };
      })
      .sort((a, b) => a.department.localeCompare(b.department));
  }, [unifiedRows]);

  // Leave rows only (status === "leave"), grouped clearly by Department / Section
  const leaveRows = useMemo(() => {
    return unifiedRows.filter((r) => r.attendanceStatus === "leave");
  }, [unifiedRows]);

  const leaveTypesAvailable = useMemo(() => {
    const set = new Set<string>();
    leaveRows.forEach((r) => {
      set.add(r.attendanceEntry?.leaveType?.trim() || "ไม่ระบุประเภทลา");
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [leaveRows]);

  const leaveByDepartment = useMemo(() => {
    const deptTotalMap = new Map<string, number>();
    unifiedRows.forEach((r) => {
      deptTotalMap.set(r.department, (deptTotalMap.get(r.department) || 0) + 1);
    });

    const filteredLeaveRows =
      selectedLeaveTypeFilter === "all"
        ? leaveRows
        : leaveRows.filter(
            (r) =>
              (r.attendanceEntry?.leaveType?.trim() || "ไม่ระบุประเภทลา") ===
              selectedLeaveTypeFilter
          );

    const grouped = new Map<string, UnifiedEmployeeDailyRow[]>();
    filteredLeaveRows.forEach((r) => {
      const list = grouped.get(r.department) || [];
      list.push(r);
      grouped.set(r.department, list);
    });

    const targetDepts = showAllDeptsInLeave
      ? departments
      : Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b));

    return targetDepts.map((dept) => {
      const rows = [...(grouped.get(dept) || [])].sort((a, b) =>
        compareEmployeesByPosition(a.employee, b.employee)
      );
      const typeCounts = new Map<
        string,
        { label: string; total: number; advance: number; emergency: number }
      >();
      let advanceCount = 0;
      let emergencyCount = 0;

      rows.forEach((r) => {
        const leaveLabel = r.attendanceEntry?.leaveType?.trim() || "ไม่ระบุประเภทลา";
        const notice = r.attendanceEntry?.leaveNoticeType;
        if (notice === "emergency") emergencyCount += 1;
        else if (notice === "advance") advanceCount += 1;

        const cur = typeCounts.get(leaveLabel) || {
          label: leaveLabel,
          total: 0,
          advance: 0,
          emergency: 0,
        };
        cur.total += 1;
        if (notice === "emergency") cur.emergency += 1;
        else if (notice === "advance") cur.advance += 1;
        typeCounts.set(leaveLabel, cur);
      });

      return {
        department: dept,
        totalStaff: deptTotalMap.get(dept) || 0,
        leaveCount: rows.length,
        advanceCount,
        emergencyCount,
        leaveTypes: Array.from(typeCounts.values()).sort((a, b) => b.total - a.total),
        employees: rows,
      };
    });
  }, [unifiedRows, leaveRows, departments, showAllDeptsInLeave, selectedLeaveTypeFilter]);

  // Absent & Late rows (separate from Leave)
  const absentAndLateRows = useMemo(() => {
    const priority: Record<string, number> = { absent: 0, late: 1 };
    return unifiedRows
      .filter((r) => r.attendanceStatus === "absent" || r.attendanceStatus === "late")
      .sort((a, b) => {
        const pa = priority[a.attendanceStatus] ?? 9;
        const pb = priority[b.attendanceStatus] ?? 9;
        if (pa !== pb) return pa - pb;
        return compareEmployeesByPosition(a.employee, b.employee);
      });
  }, [unifiedRows]);

  // Attendance exception rows (leave / absent / late)
  const attendanceExceptionRows = useMemo(() => {
    const priority: Record<string, number> = { absent: 0, leave: 1, late: 2 };
    return unifiedRows
      .filter(
        (r) =>
          r.attendanceStatus === "absent" ||
          r.attendanceStatus === "leave" ||
          r.attendanceStatus === "late"
      )
      .sort((a, b) => {
        const pa = priority[a.attendanceStatus] ?? 9;
        const pb = priority[b.attendanceStatus] ?? 9;
        if (pa !== pb) return pa - pb;
        return compareEmployeesByPosition(a.employee, b.employee);
      });
  }, [unifiedRows]);

  // Planned OT rows
  const plannedOtRows = useMemo(() => {
    return unifiedRows.filter((r) => r.otEnabled);
  }, [unifiedRows]);

  // Filtered rows for the unified ledger table
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (selectedDepartment !== "all" && row.department !== selectedDepartment) {
        return false;
      }
      if (selectedShiftFilter !== "all" && row.scheduledShift !== selectedShiftFilter) {
        return false;
      }
      if (focusFilter === "working") {
        if (row.attendanceStatus !== "present" && row.attendanceStatus !== "late") return false;
      } else if (focusFilter === "leave") {
        if (row.attendanceStatus !== "leave") return false;
      } else if (focusFilter === "exceptions") {
        if (
          row.attendanceStatus !== "leave" &&
          row.attendanceStatus !== "absent" &&
          row.attendanceStatus !== "late"
        ) {
          return false;
        }
      } else if (focusFilter === "unchecked") {
        if (row.attendanceStatus !== "unchecked") return false;
      } else if (focusFilter === "ot_planned") {
        if (!row.otEnabled) return false;
      } else if (focusFilter === "ot_conflict") {
        if (!row.hasOtConflict) return false;
      }

      if (q) {
        const haystack = [
          row.employee.employeeName,
          row.employee.employeeId,
          row.employee.employeeGrade || "",
          row.employee.jobPosition,
          row.department,
          row.attendanceDetailText,
          row.otTaskOrRemark,
          formatShiftLabel(row.scheduledShift),
          formatAttendanceStatusLabel(row.attendanceStatus),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedRows, selectedDepartment, selectedShiftFilter, focusFilter, searchQuery]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedDepartment !== "all" ||
    selectedShiftFilter !== "all" ||
    focusFilter !== "all";

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedDepartment("all");
    setSelectedShiftFilter("all");
    setFocusFilter("all");
  };

  const handleShiftDate = (delta: number) => {
    setSelectedDate((prev) => addDaysToYmd(prev, delta));
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Summary by Department
    const summaryRows = [
      {
        "ส่วนงาน": `รายงานประจำวัน งานบริหารและกำลังพล — ${thaiDateHeader} (สัปดาห์ที่ ${weekRangeMeta.weekNumber}: ${weekRangeMeta.rangeText})`,
      },
      {},
      ...departmentMatrix.map((d) => ({
        "ส่วนงาน": d.department,
        "กำลังพลทั้งหมด": d.total,
        "ตารางกะ: เช้า": d.shiftDay,
        "ตารางกะ: ดึก": d.shiftNight,
        "ตารางกะ: หยุด": d.shiftOff,
        "มาทำงาน (ปกติ)": d.present,
        "มาสาย": d.late,
        "ลางาน (รวม)": d.leave,
        "ลาล่วงหน้า": d.leaveAdvance,
        "ลาฉุกเฉิน": d.leaveEmergency,
        "ขาดงาน": d.absent,
        "วันหยุด (เช็คชื่อ)": d.off,
        "ยังไม่เช็คชื่อ": d.unchecked,
        "อัตรามาทำงาน (%)": d.attendanceRate !== null ? `${d.attendanceRate}%` : "-",
        "ทำ OT (คน)": d.otCount,
        "OT กะเช้า (คน)": d.otDayCount,
        "OT กะดึก (คน)": d.otNightCount,
        "ชั่วโมง OT รวม": d.otHours,
      })),
      {
        "ส่วนงาน": "รวมทั้งหมด",
        "กำลังพลทั้งหมด": summary.total,
        "ตารางกะ: เช้า": summary.shiftDay,
        "ตารางกะ: ดึก": summary.shiftNight,
        "ตารางกะ: หยุด": summary.shiftOff,
        "มาทำงาน (ปกติ)": summary.present,
        "มาสาย": summary.late,
        "ลางาน (รวม)": summary.leave,
        "ลาล่วงหน้า": summary.leaveAdvance,
        "ลาฉุกเฉิน": summary.leaveEmergency,
        "ขาดงาน": summary.absent,
        "วันหยุด (เช็คชื่อ)": summary.off,
        "ยังไม่เช็คชื่อ": summary.unchecked,
        "อัตรามาทำงาน (%)":
          summary.attendanceRate !== null ? `${summary.attendanceRate}%` : "-",
        "ทำ OT (คน)": summary.otCount,
        "OT กะเช้า (คน)": summary.otDayCount,
        "OT กะดึก (คน)": summary.otNightCount,
        "ชั่วโมง OT รวม": summary.otHours,
      },
    ];
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, "สรุปภาพรวมรายส่วนงาน");

    // Sheet 2: Unified Employee Daily Ledger
    const ledgerData = unifiedRows.map((row, idx) => ({
      "ลำดับ": idx + 1,
      "รหัสพนักงาน": row.employee.employeeId,
      "ชื่อ-นามสกุล": row.employee.employeeName,
      "ส่วนงาน": row.department,
      "ตำแหน่ง": row.employee.jobPosition,
      "ตารางกะประจำวัน": formatShiftLabel(row.scheduledShift),
      "แหล่งข้อมูลกะ": row.shiftFromWeeklyDoc ? "ตารางกะสัปดาห์" : "ค่าเริ่มต้นพนักงาน",
      "สถานะเช็คชื่อ": formatAttendanceStatusLabel(row.attendanceStatus),
      "เวลาเข้างาน": row.attendanceEntry?.checkInTime || "-",
      "ประเภทการลา / วันหยุด":
        row.attendanceStatus === "leave"
          ? row.attendanceEntry?.leaveType || "-"
          : row.attendanceStatus === "off"
          ? row.attendanceEntry?.offType || DEFAULT_OFF_LABEL
          : "-",
      "รูปแบบการแจ้งลา":
        row.attendanceStatus === "leave"
          ? getLeaveNoticeLabel(row.attendanceEntry?.leaveNoticeType) || "-"
          : "-",
      "หมายเหตุเช็คชื่อ": row.attendanceEntry?.note || "-",
      "วางแผน OT": row.otEnabled ? "ทำ OT" : "ไม่ทำ OT",
      "กะ OT": row.otEnabled
        ? row.otEntry?.shift === "night"
          ? "กะดึก"
          : "กะเช้า"
        : "-",
      "ช่วงเวลา OT": row.otTimeRange,
      "ชั่วโมง OT": row.otEnabled ? row.otHours : 0,
      "งานที่มอบหมาย OT / หมายเหตุ": row.otTaskOrRemark,
      "แจ้งเตือนความขัดแย้ง": row.hasOtConflict ? "วางแผน OT แต่สถานะลา/ขาด/หยุด" : "-",
    }));
    const wsLedger = XLSX.utils.json_to_sheet(ledgerData);
    XLSX.utils.book_append_sheet(wb, wsLedger, "รายละเอียดรายบุคคล");

    // Sheet 3: Leave Breakdown by Department (ส่วนงานไหน ลาอะไร ชื่ออะไร)
    const leaveDeptRows: Array<Record<string, string | number>> = [];
    leaveRows
      .slice()
      .sort((a, b) => {
        const dComp = a.department.localeCompare(b.department);
        if (dComp !== 0) return dComp;
        return compareEmployeesByPosition(a.employee, b.employee);
      })
      .forEach((row, idx) => {
        leaveDeptRows.push({
          "ลำดับ": idx + 1,
          "ส่วนงาน": row.department,
          "รหัสพนักงาน": row.employee.employeeId,
          "ชื่อ-นามสกุล": row.employee.employeeName,
          "ตำแหน่ง": row.employee.jobPosition,
          "ตารางกะ": formatShiftLabel(row.scheduledShift),
          "ประเภทการลา": row.attendanceEntry?.leaveType || "ไม่ระบุประเภทลา",
          "รูปแบบการแจ้งลา": getLeaveNoticeLabel(row.attendanceEntry?.leaveNoticeType) || "-",
          "หมายเหตุ": row.attendanceEntry?.note || "-",
          "ผู้บันทึก": row.attendanceEntry?.checkedBy || "-",
        });
      });
    const wsLeaveByDept = XLSX.utils.json_to_sheet(
      leaveDeptRows.length > 0
        ? leaveDeptRows
        : [{ "หมายเหตุ": "ไม่มีพนักงานลางานในวันนี้" }]
    );
    XLSX.utils.book_append_sheet(wb, wsLeaveByDept, "สรุปลาแยกตามส่วนงาน");

    // Sheet 4: Attendance Exceptions (Leave / Absent / Late)
    const exceptionData = attendanceExceptionRows.map((row, idx) => ({
      "ลำดับ": idx + 1,
      "รหัสพนักงาน": row.employee.employeeId,
      "ชื่อ-นามสกุล": row.employee.employeeName,
      "ส่วนงาน": row.department,
      "ตำแหน่ง": row.employee.jobPosition,
      "ตารางกะ": formatShiftLabel(row.scheduledShift),
      "สถานะ": formatAttendanceStatusLabel(row.attendanceStatus),
      "ประเภทลา": row.attendanceEntry?.leaveType || "-",
      "การแจ้งลา": getLeaveNoticeLabel(row.attendanceEntry?.leaveNoticeType) || "-",
      "เวลาเข้างาน": row.attendanceEntry?.checkInTime || "-",
      "หมายเหตุ": row.attendanceEntry?.note || "-",
      "ผู้บันทึก": row.attendanceEntry?.checkedBy || "-",
    }));
    const wsExceptions = XLSX.utils.json_to_sheet(
      exceptionData.length > 0
        ? exceptionData
        : [{ "หมายเหตุ": "ไม่มีรายการลา ขาด หรือมาสายในวันนี้" }]
    );
    XLSX.utils.book_append_sheet(wb, wsExceptions, "รายการลา-ขาด-สาย");

    // Sheet 4: Daily OT Plan
    const otData = plannedOtRows.map((row, idx) => ({
      "ลำดับ": idx + 1,
      "รหัสพนักงาน": row.employee.employeeId,
      "ชื่อ-นามสกุล": row.employee.employeeName,
      "ส่วนงาน": row.department,
      "ตำแหน่ง": row.employee.jobPosition,
      "กะ OT": row.otEntry?.shift === "night" ? "กะดึก" : "กะเช้า",
      "เวลาเริ่ม": row.otEntry?.startTime || "-",
      "เวลาสิ้นสุด": row.otEntry?.endTime || "-",
      "จำนวนชั่วโมง": row.otHours,
      "งานที่มอบหมาย": row.otEntry?.taskOrNote || "-",
      "สถานะเช็คชื่อวันนี้": formatAttendanceStatusLabel(row.attendanceStatus),
      "หมายเหตุความขัดแย้ง": row.hasOtConflict ? "ตรวจสอบ: สถานะลา/ขาด/หยุด" : "ปกติ",
      "ผู้วางแผน": row.otEntry?.plannedBy || "-",
    }));
    const wsOt = XLSX.utils.json_to_sheet(
      otData.length > 0 ? otData : [{ "หมายเหตุ": "ยังไม่มีแผน OT ในวันนี้" }]
    );
    XLSX.utils.book_append_sheet(wb, wsOt, "แผน OT ประจำวัน");

    XLSX.writeFile(wb, `Admin_Daily_Report_${selectedDate}.xlsx`);
    onLogTransaction?.(
      "Export Admin Daily Report (Excel)",
      `Date: ${selectedDate} (${summary.total} staff, ${summary.otCount} OT)`,
      "Completed"
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Sub-Tab Bar inside Daily Report: รายงานประจำวัน | สถิติการปฎิบัติงาน */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#d9e0e5] bg-white px-3.5 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none print:hidden">
        <div
          role="tablist"
          aria-label="แท็บย่อยรายงานประจำวัน"
          className="inline-flex h-[28px] items-stretch divide-x divide-[#b9c9d2] overflow-hidden rounded-[4px] border border-[#b9c9d2] dark:divide-[#1e3a5f] dark:border-[#1e3a5f]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={reportSubTab === "daily"}
            onClick={() => setReportSubTab("daily")}
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap px-3 !text-[11.5px] font-semibold !leading-none transition-colors ${
              reportSubTab === "daily"
                ? "bg-[#087eaf] text-white"
                : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
            }`}
          >
            <FileBarChart2 size={12} />
            <span>รายงานประจำวัน</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={reportSubTab === "performance_stats"}
            onClick={() => setReportSubTab("performance_stats")}
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap px-3 !text-[11.5px] font-semibold !leading-none transition-colors ${
              reportSubTab === "performance_stats"
                ? "bg-[#087eaf] text-white"
                : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
            }`}
          >
            <TrendingUp size={12} />
            <span>สถิติการปฎิบัติงาน</span>
          </button>
        </div>

        <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
          {reportSubTab === "daily"
            ? "มุมมองสรุปรายวัน (ตารางกะ · เช็คชื่อ · แผน OT)"
            : "มุมมองวิเคราะห์สถิติสะสมรายบุคคลและรายส่วนงาน (ขาด · ลา · มาสาย · OT)"}
        </span>
      </div>

      {reportSubTab === "performance_stats" ? (
        <AdminWorkforceStatsView
          employees={employees}
          onLogTransaction={onLogTransaction}
        />
      ) : (
        <>
      {/* Top Control Header + Unified Divided KPI Strip */}
      <div className={REPORT_PANEL}>
        {/* Header Bar */}
        <div className={REPORT_PANEL_HEADER}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[#087eaf]/10 text-[#087eaf] dark:bg-sky-500/15 dark:text-sky-400">
              <FileBarChart2 size={15} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="!m-0 text-[13px] font-bold leading-tight tracking-tight text-[#1d2d3e] dark:text-slate-100">
                  รายงานประจำวัน — งานบริหารและกำลังพล
                </h2>
                <span className="font-mono text-[11px] font-semibold text-[#087eaf] dark:text-sky-400">
                  W{weekRangeMeta.weekNumber} · {weekRangeMeta.rangeText}
                </span>
              </div>
              <p className="!m-0 mt-0.5 text-[11px] leading-tight text-[#5b6770] dark:text-slate-400">
                {thaiDateHeader} · สรุปข้อมูลรวม 3 ระบบ (จัดตารางกะ · เช็คชื่อประจำวัน · วางแผน OT)
              </p>
            </div>
          </div>

          {/* Date Switcher & Export/Print Actions */}
          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <div className="inline-flex h-[30px] items-stretch rounded-[4px] border border-[#b9c9d2] bg-white divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:divide-[#1e3a5f]">
              <button
                type="button"
                onClick={() => handleShiftDate(-1)}
                title="วันก่อนหน้า"
                className="inline-flex items-center justify-center px-1.5 text-[#1d2d3e] hover:bg-[#edf7fb] cursor-pointer dark:text-slate-200 dark:hover:bg-[#152b4f]"
              >
                <ChevronLeft size={13} />
              </button>
              <label className="relative inline-flex items-center gap-1.5 px-2 text-[11.5px] font-semibold text-[#1d2d3e] dark:text-slate-100">
                <Calendar size={12} className="text-[#087eaf] dark:text-sky-400 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(getSafeDateYmd(e.target.value));
                  }}
                  aria-label="เลือกวันที่รายงาน"
                  className="bg-transparent font-mono !text-[11.5px] font-semibold !leading-none text-[#1d2d3e] outline-none cursor-pointer dark:text-slate-100 dark:[color-scheme:dark]"
                />
              </label>
              <button
                type="button"
                onClick={() => handleShiftDate(1)}
                title="วันถัดไป"
                className="inline-flex items-center justify-center px-1.5 text-[#1d2d3e] hover:bg-[#edf7fb] cursor-pointer dark:text-slate-200 dark:hover:bg-[#152b4f]"
              >
                <ChevronRight size={13} />
              </button>
            </div>

            {selectedDate !== todayYmd && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayYmd)}
                className={REPORT_BTN_SECONDARY}
              >
                วันนี้
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className={REPORT_BTN_SUCCESS}
            >
              <Download size={12} className="shrink-0" />
              <span>ส่งออก Excel</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className={REPORT_BTN_SECONDARY}
            >
              <Printer size={12} className="shrink-0" />
              <span>พิมพ์</span>
            </button>
          </div>
        </div>

        {/* Source Module Sync Metadata Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5eaef] bg-[#fafbfc] px-3.5 py-1 text-[10.5px] text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#0c1930]/60 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5">
            <span className="inline-flex items-center gap-1">
              <CalendarClock size={11} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                ตารางกะ:
              </strong>
              {weeklySchedule ? (
                <span>
                  {weeklySchedule.workPattern === "mon_sun" ? "จ.-อา." : "จ.-ส."} · อัปเดต{" "}
                  <span className="font-mono tabular-nums">
                    {formatUpdatedAtShort(weeklySchedule.updatedAt)}
                  </span>
                </span>
              ) : (
                <span className="text-amber-700 dark:text-amber-400">
                  ยังไม่บันทึกสัปดาห์นี้ (ใช้กะเริ่มต้น)
                </span>
              )}
            </span>

            <span className="inline-flex items-center gap-1">
              <ClipboardCheck size={11} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                เช็คชื่อ:
              </strong>
              {attendanceDoc ? (
                <span>
                  บันทึกแล้ว{" "}
                  <span className="font-mono font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                    {summary.checkedCount}/{summary.total}
                  </span>{" "}
                  คน ({summary.checkedRate}%) · อัปเดต{" "}
                  <span className="font-mono tabular-nums">
                    {formatUpdatedAtShort(attendanceDoc.updatedAt)}
                  </span>
                </span>
              ) : (
                <span className="text-amber-700 dark:text-amber-400">ยังไม่มีข้อมูลเช็คชื่อวันนี้</span>
              )}
            </span>

            <span className="inline-flex items-center gap-1">
              <Clock size={11} className="text-purple-600 dark:text-purple-400 shrink-0" />
              <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                แผน OT:
              </strong>
              {otPlanDoc ? (
                <span>
                  วางแผน{" "}
                  <span className="font-mono font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                    {summary.otCount}
                  </span>{" "}
                  คน ({summary.otHours} ชม.) · อัปเดต{" "}
                  <span className="font-mono tabular-nums">
                    {formatUpdatedAtShort(otPlanDoc.updatedAt)}
                  </span>
                </span>
              ) : (
                <span className="text-[#5b6770] dark:text-slate-400">ยังไม่มีแผน OT วันนี้</span>
              )}
            </span>
          </div>

          {summary.otConflictCount > 0 && (
            <button
              type="button"
              onClick={() => setFocusFilter("ot_conflict")}
              className="inline-flex items-center gap-1 !text-[10.5px] font-semibold text-rose-700 hover:underline cursor-pointer dark:text-rose-400 print:hidden"
            >
              <AlertTriangle size={11} />
              <span>พบ OT ขัดแย้งกับสถานะลา/ขาด/หยุด {summary.otConflictCount} คน</span>
            </button>
          )}
        </div>

        {/* Unified 6-Column Divided KPI Strip (Harmonized with TransportOperations) */}
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 xl:grid-cols-6 xl:divide-y-0 dark:divide-[#1e3a5f]">
          {/* KPI 1: Active Workforce & Shift Split */}
          <div className={REPORT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={REPORT_KPI_LABEL}>กำลังพลทั้งหมด</span>
              <Users size={12} className="text-[#087eaf] dark:text-sky-400 shrink-0" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                {summary.total}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              เช้า <strong className="text-amber-700 dark:text-amber-400">{summary.shiftDay}</strong>{" "}
              · ดึก{" "}
              <strong className="text-indigo-700 dark:text-indigo-400">{summary.shiftNight}</strong>{" "}
              · หยุด <strong>{summary.shiftOff}</strong>
            </div>
          </div>

          {/* KPI 2: Working & Attendance Rate */}
          <div className={REPORT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={REPORT_KPI_LABEL}>มาทำงานจริง</span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                {summary.attendanceRate !== null ? `${summary.attendanceRate}%` : "-"}
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
                {summary.workingTotal}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] tabular-nums dark:text-slate-400">
                / {summary.expectedWorking} คน
              </span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              ปกติ <strong>{summary.present}</strong> · สาย{" "}
              <strong className="text-amber-700 dark:text-amber-400">{summary.late}</strong> · รอเช็ค{" "}
              <strong>{summary.unchecked}</strong>
            </div>
          </div>

          {/* KPI 3: Leave & Absent */}
          <div className={REPORT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={REPORT_KPI_LABEL}>ลางาน / ขาดงาน</span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                ขาด {summary.absent}
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-rose-700 dark:text-rose-400">
                {summary.leave + summary.absent}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              ล่วงหน้า <strong>{summary.leaveAdvance}</strong> · ฉุกเฉิน{" "}
              <strong className="text-rose-700 dark:text-rose-400">{summary.leaveEmergency}</strong>
            </div>
          </div>

          {/* KPI 4: Weekly Off */}
          <div className={REPORT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={REPORT_KPI_LABEL}>วันหยุดประจำสัปดาห์</span>
              <Calendar size={12} className="text-slate-500 dark:text-slate-400 shrink-0" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                {Math.max(summary.off, summary.shiftOff)}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              ตารางกะ <strong>{summary.shiftOff}</strong> · เช็คชื่อ <strong>{summary.off}</strong>
            </div>
          </div>

          {/* KPI 5: Planned OT Headcount */}
          <div className={REPORT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={REPORT_KPI_LABEL}>วางแผนทำ OT</span>
              <Clock size={12} className="text-purple-600 dark:text-purple-400 shrink-0" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-purple-700 dark:text-purple-400">
                {summary.otCount}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              เช้า <strong>{summary.otDayCount}</strong> · ดึก{" "}
              <strong>{summary.otNightCount}</strong> คน
            </div>
          </div>

          {/* KPI 6: Total OT Hours */}
          <div className={REPORT_KPI_CELL}>
            <div className="flex items-center justify-between gap-1">
              <span className={REPORT_KPI_LABEL}>ชั่วโมง OT รวม</span>
              <span className="font-mono text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400 whitespace-nowrap">
                เฉลี่ย {summary.avgOtHours} ชม.
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-sky-400">
                {summary.otHours.toLocaleString("en-US", { maximumFractionDigits: 2 })}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">ชม.</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-tight text-[#6a6d70] tabular-nums dark:text-slate-400">
              เช้า <strong>{summary.otDayHours}</strong> · ดึก{" "}
              <strong>{summary.otNightHours}</strong> ชม.
            </div>
          </div>
        </div>
      </div>

      {/* Section 1: Department / Section Summary Matrix + Shift Summary Bar */}
      <div className={REPORT_PANEL}>
        <div className={REPORT_PANEL_HEADER}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="!m-0 text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              1. สรุปภาพรวมแยกตามส่วนงาน (ตารางกะ · เช็คชื่อ · แผน OT)
            </h3>
            <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
              คลิกแถวส่วนงานเพื่อกรองรายชื่อด้านล่าง
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {/* Compact Day vs Night Shift Quick Telemetry */}
            <div className="hidden items-center gap-2.5 text-[11px] text-[#5b6770] lg:flex dark:text-slate-400">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Sun size={11} className="text-amber-600 dark:text-amber-400" />
                กะเช้า: <strong className="text-[#1d2d3e] dark:text-slate-200">{summary.shiftStats.day.working}/{summary.shiftStats.day.scheduled}</strong> มาทำงาน · OT{" "}
                <strong className="text-purple-700 dark:text-purple-400">{summary.shiftStats.day.otCount}</strong> คน ({summary.shiftStats.day.otHours} ชม.)
              </span>
              <span className="text-[#d9e0e5] dark:text-[#1e3a5f]">|</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Moon size={11} className="text-indigo-600 dark:text-indigo-400" />
                กะดึก: <strong className="text-[#1d2d3e] dark:text-slate-200">{summary.shiftStats.night.working}/{summary.shiftStats.night.scheduled}</strong> มาทำงาน · OT{" "}
                <strong className="text-purple-700 dark:text-purple-400">{summary.shiftStats.night.otCount}</strong> คน ({summary.shiftStats.night.otHours} ชม.)
              </span>
            </div>

            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab("shift_schedule")}
                className={REPORT_BTN_COMPACT}
              >
                <span>ไปจัดตารางกะ</span>
                <ArrowUpRight size={11} />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">ส่วนงาน</th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap">กำลังพล</th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-amber-700 dark:text-amber-400">
                  กะเช้า
                </th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-indigo-700 dark:text-indigo-400">
                  กะดึก
                </th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-[#107e3e] dark:text-emerald-400">
                  มาปกติ
                </th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-amber-700 dark:text-amber-400">
                  มาสาย
                </th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-orange-700 dark:text-orange-400">
                  ลางาน
                </th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-rose-700 dark:text-rose-400">
                  ขาดงาน
                </th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap">% มาทำงาน</th>
                <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-purple-700 dark:text-purple-400">
                  ทำ OT (คน)
                </th>
                <th className="!py-1.5 !px-2.5 !text-right whitespace-nowrap text-[#087eaf] dark:text-sky-400">
                  ชม. OT รวม
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1f5] dark:divide-[#1e3a5f]/70">
              {departmentMatrix.map((row) => {
                const isSelected = selectedDepartment === row.department;
                return (
                  <tr
                    key={row.department}
                    onClick={() =>
                      setSelectedDepartment((prev) =>
                        prev === row.department ? "all" : row.department
                      )
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#e6f4fa] dark:bg-[#152b4f]"
                        : "hover:bg-[#f5faff] dark:hover:bg-[#152b4f]/50"
                    }`}
                  >
                    <td className="!py-1 !px-2.5 !text-left font-semibold text-[#1d2d3e] whitespace-nowrap dark:text-slate-100">
                      {row.department}
                      {isSelected && (
                        <span className="ml-1.5 text-[10px] font-semibold text-[#087eaf] dark:text-sky-400">
                          (กำลังกรอง)
                        </span>
                      )}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                      {row.total}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {row.shiftDay}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                      {row.shiftNight}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono font-semibold tabular-nums text-[#107e3e] dark:text-emerald-400">
                      {row.present}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {row.late || "-"}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono tabular-nums text-orange-700 dark:text-orange-400">
                      {row.leave || "-"}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {row.absent || "-"}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono font-semibold tabular-nums">
                      {row.attendanceRate !== null ? (
                        <span
                          className={
                            row.attendanceRate >= 90
                              ? "text-[#107e3e] dark:text-emerald-400"
                              : row.attendanceRate >= 75
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-rose-700 dark:text-rose-400"
                          }
                        >
                          {row.attendanceRate}%
                        </span>
                      ) : (
                        <span className="text-[#94a3b8]">-</span>
                      )}
                    </td>
                    <td className="!py-1 !px-2 !text-right font-mono font-semibold tabular-nums text-purple-700 dark:text-purple-400">
                      {row.otCount || "-"}
                    </td>
                    <td className="!py-1 !px-2.5 !text-right font-mono font-semibold tabular-nums text-[#087eaf] dark:text-sky-400">
                      {row.otHours > 0 ? row.otHours : "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-[#cbd5e1] bg-[#f7f9fb] font-bold text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-100">
                <td className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">
                  รวมทั้งหมด ({departmentMatrix.length} ส่วนงาน)
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums">{summary.total}</td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {summary.shiftDay}
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                  {summary.shiftNight}
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-[#107e3e] dark:text-emerald-400">
                  {summary.present}
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {summary.late}
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-orange-700 dark:text-orange-400">
                  {summary.leave}
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                  {summary.absent}
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-[#107e3e] dark:text-emerald-400">
                  {summary.attendanceRate !== null ? `${summary.attendanceRate}%` : "-"}
                </td>
                <td className="!py-1.5 !px-2 !text-right font-mono tabular-nums text-purple-700 dark:text-purple-400">
                  {summary.otCount}
                </td>
                <td className="!py-1.5 !px-2.5 !text-right font-mono tabular-nums text-[#087eaf] dark:text-sky-400">
                  {summary.otHours}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Section 2: Leave Breakdown Separated Clearly by Department / Section */}
      <div className={REPORT_PANEL}>
        <div className={REPORT_PANEL_HEADER}>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ClipboardCheck size={14} className="text-orange-600 dark:text-orange-400 shrink-0" />
            <h3 className="!m-0 text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              2. สรุปการลางานแยกตามส่วนงาน (ส่วนงานไหน · ลาอะไร · ชื่ออะไร)
            </h3>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-orange-700 dark:text-orange-400">
              รวมลา {summary.leave} คน (ล่วงหน้า {summary.leaveAdvance} · ฉุกเฉิน {summary.leaveEmergency})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <select
              value={selectedLeaveTypeFilter}
              onChange={(e) => setSelectedLeaveTypeFilter(e.target.value)}
              disabled={leaveTypesAvailable.length === 0}
              aria-label="กรองตามประเภทการลา"
              className={`${REPORT_INPUT} cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <option value="all">ทุกประเภทการลา ({leaveRows.length})</option>
              {leaveTypesAvailable.map((lt) => (
                <option key={lt} value={lt}>
                  {lt}
                </option>
              ))}
            </select>

            <div className="inline-flex h-[30px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:divide-[#1e3a5f]">
              <button
                type="button"
                onClick={() => setShowAllDeptsInLeave(false)}
                className={`px-2.5 !text-[11px] font-semibold !leading-none whitespace-nowrap cursor-pointer transition-colors ${
                  !showAllDeptsInLeave
                    ? "bg-[#087eaf] text-white"
                    : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
                }`}
              >
                เฉพาะส่วนงานที่มีคนลา
              </button>
              <button
                type="button"
                onClick={() => setShowAllDeptsInLeave(true)}
                className={`px-2.5 !text-[11px] font-semibold !leading-none whitespace-nowrap cursor-pointer transition-colors ${
                  showAllDeptsInLeave
                    ? "bg-[#087eaf] text-white"
                    : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
                }`}
              >
                แสดงทุกส่วนงาน ({departments.length})
              </button>
            </div>

            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab("daily_attendance")}
                className={REPORT_BTN_SECONDARY}
              >
                <span>ไปเช็คชื่อ</span>
                <ArrowUpRight size={11} />
              </button>
            )}
          </div>
        </div>

        {/* Overall Leave-Type Breakdown Bar */}
        {summary.leaveBreakdown.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5 border-b border-[#edf1f5] bg-[#fafbfc] px-3.5 py-1 text-[10.5px] text-[#475569] dark:border-[#1e3a5f]/70 dark:bg-[#0c1930]/50 dark:text-slate-300">
            <span className="font-semibold text-[#1d2d3e] dark:text-slate-200">
              สรุปประเภทการลาทั้งหมด:
            </span>
            {summary.leaveBreakdown.map((item) => (
              <span key={item.label} className="tabular-nums">
                {item.label}{" "}
                <strong className="font-mono text-[#1d2d3e] dark:text-slate-100">
                  {item.total}
                </strong>{" "}
                คน
                {item.emergency > 0 && (
                  <span className="text-rose-700 dark:text-rose-400">
                    {" "}
                    (ฉุกเฉิน {item.emergency})
                  </span>
                )}
              </span>
            ))}
          </div>
        )}

        {/* Separated Department Cards Grid */}
        <div className="p-2.5">
          {leaveByDepartment.length === 0 ? (
            <div className="flex min-h-[80px] items-center justify-center rounded-[5px] border border-dashed border-[#d9e0e5] bg-[#fafbfc] px-4 py-5 text-[11.5px] text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#0c1930]/40 dark:text-slate-400">
              {selectedLeaveTypeFilter !== "all"
                ? `ไม่มีพนักงานลางานประเภท "${selectedLeaveTypeFilter}" ในวันที่เลือก`
                : "ไม่มีพนักงานลางานในวันที่เลือก"}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {leaveByDepartment.map((deptBlock) => (
                <div
                  key={deptBlock.department}
                  className="flex flex-col overflow-hidden rounded-[5px] border border-[#d9e0e5] bg-[#fcfdfe] dark:border-[#1e3a5f] dark:bg-[#0c1930]/70"
                >
                  {/* Department Block Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5eaef] bg-[#f7f9fb] px-3 py-1.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDepartment(deptBlock.department);
                          setFocusFilter("leave");
                        }}
                        title="คลิกเพื่อกรองส่วนงานนี้ในตารางรายบุคคลด้านล่าง"
                        className="!text-[12px] font-bold text-[#1d2d3e] hover:text-[#087eaf] hover:underline cursor-pointer dark:text-slate-100 dark:hover:text-sky-400"
                      >
                        ส่วนงาน {deptBlock.department}
                      </button>
                      <span className="font-mono text-[10.5px] font-semibold tabular-nums text-orange-700 dark:text-orange-400">
                        ลา {deptBlock.leaveCount} / {deptBlock.totalStaff} คน
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[10.5px] tabular-nums text-[#5b6770] dark:text-slate-400">
                      {deptBlock.leaveCount > 0 ? (
                        <>
                          <span>ล่วงหน้า {deptBlock.advanceCount}</span>
                          {deptBlock.emergencyCount > 0 && (
                            <span className="font-semibold text-rose-700 dark:text-rose-400">
                              · ฉุกเฉิน {deptBlock.emergencyCount}
                            </span>
                          )}
                        </>
                      ) : (
                        <span>ไม่มีคนลา</span>
                      )}
                    </div>
                  </div>

                  {/* Per-Department Leave Type Summary Strip */}
                  {deptBlock.leaveTypes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-[#edf1f5] bg-white px-3 py-1 text-[10.5px] text-[#475569] dark:border-[#1e3a5f]/70 dark:bg-[#111e38]/60 dark:text-slate-300">
                      <span className="font-semibold text-[#5b6770] dark:text-slate-400">
                        ประเภทลา:
                      </span>
                      {deptBlock.leaveTypes.map((lt) => (
                        <span key={lt.label} className="tabular-nums">
                          <strong className="font-semibold text-[#1d2d3e] dark:text-slate-100">
                            {lt.label}
                          </strong>{" "}
                          <span className="font-mono">{lt.total}</span> คน
                          {lt.emergency > 0 && (
                            <span className="text-rose-700 dark:text-rose-400">
                              {" "}
                              (ฉุกเฉิน {lt.emergency})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Employee Names & Leave Details Table for this Department */}
                  {deptBlock.employees.length === 0 ? (
                    <div className="px-3 py-2 text-[11px] text-[#94a3b8] dark:text-slate-500">
                      ไม่มีพนักงานลางานในส่วนงานนี้
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-[11.5px]">
                        <thead>
                          <tr className="border-b border-[#e5eaef] bg-[#f2f5f7] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f]/70 dark:bg-[#0a162b] dark:text-slate-300">
                            <th className="!py-1 !px-2.5 w-7 !text-center">#</th>
                            <th className="!py-1 !px-2 !text-left">ชื่อพนักงาน (รหัส · กะ)</th>
                            <th className="!py-1 !px-2 !text-left">ประเภทลา / การแจ้ง</th>
                            <th className="!py-1 !px-2.5 !text-left">หมายเหตุ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#edf1f5] dark:divide-[#1e3a5f]/50">
                          {deptBlock.employees.map((row, idx) => {
                            const leaveLabel =
                              row.attendanceEntry?.leaveType?.trim() || "ไม่ระบุประเภทลา";
                            const noticeLabel = getLeaveNoticeLabel(
                              row.attendanceEntry?.leaveNoticeType
                            );
                            const isEmergency =
                              row.attendanceEntry?.leaveNoticeType === "emergency";
                            return (
                              <tr
                                key={row.employee.employeeId}
                                className="hover:bg-[#f5faff] dark:hover:bg-[#152b4f]/40"
                              >
                                <td className="!py-1 !px-2.5 !text-center font-mono text-[10.5px] tabular-nums text-[#64748b] dark:text-slate-400">
                                  {idx + 1}
                                </td>
                                <td className="!py-1 !px-2">
                                  <div className="font-semibold leading-snug text-[#1d2d3e] dark:text-slate-100">
                                    {row.employee.employeeName}
                                  </div>
                                  <div className="font-mono text-[10px] leading-tight text-[#5b6770] dark:text-slate-400">
                                    {row.employee.employeeId}
                                    {row.employee.employeeGrade
                                      ? ` · ${row.employee.employeeGrade}`
                                      : ""}{" "}
                                    · {formatShiftLabel(row.scheduledShift)}
                                  </div>
                                </td>
                                <td className="!py-1 !px-2 whitespace-nowrap">
                                  <div className="font-semibold leading-snug text-orange-700 dark:text-orange-400">
                                    {leaveLabel}
                                  </div>
                                  {noticeLabel && (
                                    <div
                                      className={`text-[10px] font-semibold leading-tight ${
                                        isEmergency
                                          ? "text-rose-700 dark:text-rose-400"
                                          : "text-[#087eaf] dark:text-sky-400"
                                      }`}
                                    >
                                      {noticeLabel}
                                    </div>
                                  )}
                                </td>
                                <td className="!py-1 !px-2.5 text-[#475569] dark:text-slate-300">
                                  {row.attendanceEntry?.note?.trim() || (
                                    <span className="text-[#94a3b8] dark:text-slate-500">-</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Two-Column Operational Highlights (Absent/Late & OT Breakdown) */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 items-stretch">
        {/* Left: Absent & Late Summary (Separated from Leave) */}
        <div className={`flex flex-col ${REPORT_PANEL}`}>
          <div className={REPORT_PANEL_HEADER}>
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={14} className="text-rose-600 dark:text-rose-400 shrink-0" />
              <h3 className="!m-0 text-[12.5px] font-bold text-[#1d2d3e] truncate dark:text-slate-100">
                3. รายการขาดงาน · มาสาย ({absentAndLateRows.length} คน)
              </h3>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab("daily_attendance")}
                className={`${REPORT_BTN_COMPACT} print:hidden`}
              >
                <span>ไปเช็คชื่อ</span>
                <ArrowUpRight size={11} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-b border-[#edf1f5] bg-[#fafbfc] px-3.5 py-1 text-[10.5px] text-[#475569] dark:border-[#1e3a5f]/70 dark:bg-[#0c1930]/50 dark:text-slate-300">
            <span className="tabular-nums">
              ขาดงาน:{" "}
              <strong className="font-mono text-rose-700 dark:text-rose-400">
                {summary.absent}
              </strong>{" "}
              คน
            </span>
            <span className="tabular-nums">
              มาสาย:{" "}
              <strong className="font-mono text-amber-700 dark:text-amber-400">
                {summary.late}
              </strong>{" "}
              คน
            </span>
          </div>

          <div className="flex-1 overflow-x-auto max-h-[250px] overflow-y-auto">
            {absentAndLateRows.length === 0 ? (
              <div className="flex h-full min-h-[100px] items-center justify-center px-4 py-5 text-[11.5px] text-[#5b6770] dark:text-slate-400">
                ไม่มีรายการขาดงานหรือมาสายในวันที่เลือก
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-[11.5px]">
                <thead className="sticky top-0 z-10 bg-[#f2f5f7] dark:bg-[#0a162b]">
                  <tr className="border-b border-[#d9e0e5] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:text-slate-300">
                    <th className="!py-1.5 !px-2.5 !text-left">พนักงาน</th>
                    <th className="!py-1.5 !px-2 !text-left">ส่วนงาน</th>
                    <th className="!py-1.5 !px-2 !text-left">สถานะ</th>
                    <th className="!py-1.5 !px-2.5 !text-left">รายละเอียด / หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1f5] dark:divide-[#1e3a5f]/70">
                  {absentAndLateRows.map((row) => (
                    <tr
                      key={row.employee.employeeId}
                      className="hover:bg-[#f5faff] dark:hover:bg-[#152b4f]/40"
                    >
                      <td className="!py-1 !px-2.5">
                        <div className="font-semibold leading-snug text-[#1d2d3e] dark:text-slate-100">
                          {row.employee.employeeName}
                        </div>
                        <div className="font-mono text-[10px] leading-tight text-[#5b6770] dark:text-slate-400">
                          {row.employee.employeeId} · {formatShiftLabel(row.scheduledShift)}
                        </div>
                      </td>
                      <td className="!py-1 !px-2 whitespace-nowrap font-medium text-[#475569] dark:text-slate-300">
                        {row.department}
                      </td>
                      <td className="!py-1 !px-2 whitespace-nowrap font-semibold">
                        <span
                          className={
                            row.attendanceStatus === "absent"
                              ? "text-rose-700 dark:text-rose-400"
                              : "text-amber-700 dark:text-amber-400"
                          }
                        >
                          {formatAttendanceStatusLabel(row.attendanceStatus)}
                        </span>
                      </td>
                      <td className="!py-1 !px-2.5 text-[#475569] dark:text-slate-300">
                        {row.attendanceDetailText || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right: Daily OT Plan Summary by Department */}
        <div className={`flex flex-col ${REPORT_PANEL}`}>
          <div className={REPORT_PANEL_HEADER}>
            <div className="flex items-center gap-2 min-w-0">
              <Clock size={14} className="text-purple-600 dark:text-purple-400 shrink-0" />
              <h3 className="!m-0 text-[12.5px] font-bold text-[#1d2d3e] truncate dark:text-slate-100">
                4. สรุปแผน OT ประจำวัน ({summary.otCount} คน · {summary.otHours} ชม.)
              </h3>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab("ot_plan")}
                className={`${REPORT_BTN_COMPACT} print:hidden`}
              >
                <span>ไปวางแผน OT</span>
                <ArrowUpRight size={11} />
              </button>
            )}
          </div>

          {/* OT Time Slots strip */}
          {summary.otSlotBreakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-[#edf1f5] bg-[#fafbfc] px-3.5 py-1 text-[10.5px] text-[#475569] dark:border-[#1e3a5f]/70 dark:bg-[#0c1930]/50 dark:text-slate-300">
              <span className="font-semibold text-[#1d2d3e] dark:text-slate-200">ช่วงเวลา:</span>
              {summary.otSlotBreakdown.map((item) => (
                <span key={item.slot} className="font-mono tabular-nums">
                  {item.slot} (<strong>{item.count}</strong> คน · {item.hours} ชม.)
                </span>
              ))}
            </div>
          )}

          <div className="flex-1 overflow-x-auto max-h-[250px] overflow-y-auto">
            {departmentMatrix.length === 0 ? (
              <div className="flex h-full min-h-[100px] items-center justify-center px-4 py-5 text-[11.5px] text-[#5b6770] dark:text-slate-400">
                ยังไม่มีข้อมูลพนักงานในระบบ
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-[11.5px]">
                <thead className="sticky top-0 z-10 bg-[#f2f5f7] dark:bg-[#0a162b]">
                  <tr className="border-b border-[#d9e0e5] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:text-slate-300">
                    <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">ชื่อส่วนงาน</th>
                    <th className="!py-1.5 !px-2 !text-right whitespace-nowrap text-purple-700 dark:text-purple-400">
                      ทำโอที
                    </th>
                    <th className="!py-1.5 !px-2 !text-right whitespace-nowrap">ไม่ทำโอที</th>
                    <th className="!py-1.5 !px-2 !text-right whitespace-nowrap">จำนวนคน</th>
                    <th className="!py-1.5 !px-2.5 !text-right whitespace-nowrap text-[#087eaf] dark:text-sky-400">
                      ชม. รวม
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1f5] dark:divide-[#1e3a5f]/70">
                  {departmentMatrix.map((row) => {
                    const noOtCount = Math.max(0, row.total - row.otCount);
                    return (
                      <tr
                        key={row.department}
                        className="hover:bg-[#f5faff] dark:hover:bg-[#152b4f]/40"
                      >
                        <td className="!py-1 !px-2.5 !text-left whitespace-nowrap font-semibold text-[#1d2d3e] dark:text-slate-100">
                          {row.department}
                        </td>
                        <td className="!py-1 !px-2 !text-right whitespace-nowrap font-mono font-semibold tabular-nums text-purple-700 dark:text-purple-400">
                          {row.otCount || "-"}
                        </td>
                        <td className="!py-1 !px-2 !text-right whitespace-nowrap font-mono tabular-nums text-[#5b6770] dark:text-slate-400">
                          {noOtCount || "-"}
                        </td>
                        <td className="!py-1 !px-2 !text-right whitespace-nowrap font-mono font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                          {row.total}
                        </td>
                        <td className="!py-1 !px-2.5 !text-right whitespace-nowrap font-mono font-semibold tabular-nums text-[#087eaf] dark:text-sky-400">
                          {row.otHours > 0 ? row.otHours : "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[#cbd5e1] bg-[#f7f9fb] font-bold text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-100">
                    <td className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">
                      รวมทั้งหมด ({departmentMatrix.length} ส่วนงาน)
                    </td>
                    <td className="!py-1.5 !px-2 !text-right whitespace-nowrap font-mono tabular-nums text-purple-700 dark:text-purple-400">
                      {summary.otCount}
                    </td>
                    <td className="!py-1.5 !px-2 !text-right whitespace-nowrap font-mono tabular-nums text-[#5b6770] dark:text-slate-400">
                      {Math.max(0, summary.total - summary.otCount)}
                    </td>
                    <td className="!py-1.5 !px-2 !text-right whitespace-nowrap font-mono tabular-nums">
                      {summary.total}
                    </td>
                    <td className="!py-1.5 !px-2.5 !text-right whitespace-nowrap font-mono tabular-nums text-[#087eaf] dark:text-sky-400">
                      {summary.otHours}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Section 4: Unified Employee Daily Ledger (All 3 Modules Combined) */}
      <div className={REPORT_PANEL}>
        <div className={REPORT_PANEL_HEADER}>
          <div className="flex items-center gap-2">
            <h3 className="!m-0 text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              5. ตารางรายละเอียดรายบุคคลครบทั้ง 3 ระบบ
            </h3>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#5b6770] dark:text-slate-400">
              แสดง {filteredRows.length} / {unifiedRows.length} คน
            </span>
          </div>

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <div className="relative">
              <Search
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#64748b]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อ, รหัส, ตำแหน่ง, หมายเหตุ..."
                className={`${REPORT_INPUT} w-[195px] !pl-7`}
              />
            </div>

            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              aria-label="กรองตามส่วนงาน"
              className={`${REPORT_INPUT} cursor-pointer`}
            >
              <option value="all">ทุกส่วนงาน ({departments.length})</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              value={selectedShiftFilter}
              onChange={(e) =>
                setSelectedShiftFilter(e.target.value as "all" | DailyShiftValue)
              }
              aria-label="กรองตามกะทำงาน"
              className={`${REPORT_INPUT} cursor-pointer`}
            >
              <option value="all">ทุกกะทำงาน</option>
              <option value="day">กะเช้า ({summary.shiftDay})</option>
              <option value="night">กะดึก ({summary.shiftNight})</option>
              <option value="off">วันหยุด ({summary.shiftOff})</option>
            </select>

            <div className="inline-flex h-[30px] items-stretch overflow-x-auto rounded-[4px] border border-[#b9c9d2] divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:divide-[#1e3a5f]">
              {(
                [
                  { id: "all", label: "ทั้งหมด" },
                  { id: "working", label: `มาทำงาน (${summary.workingTotal})` },
                  { id: "leave", label: `ลางาน (${summary.leave})` },
                  { id: "exceptions", label: `ลา/ขาด/สาย (${attendanceExceptionRows.length})` },
                  { id: "unchecked", label: `รอเช็ค (${summary.unchecked})` },
                  { id: "ot_planned", label: `ทำ OT (${summary.otCount})` },
                ] as { id: FocusFilter; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFocusFilter(item.id)}
                  className={`px-2 !text-[11px] font-semibold !leading-none whitespace-nowrap transition-colors cursor-pointer ${
                    focusFilter === item.id
                      ? "bg-[#087eaf] text-white"
                      : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className={REPORT_BTN_SECONDARY}
              >
                <RotateCcw size={11} className="shrink-0" />
                <span>ล้างตัวกรอง</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                <th className="!py-1.5 !px-2.5 w-9 !text-center">#</th>
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">พนักงาน</th>
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">ส่วนงาน / ตำแหน่ง</th>
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">ตารางกะ</th>
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">สถานะเช็คชื่อ</th>
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">รายละเอียดเช็คชื่อ / หมายเหตุ</th>
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">แผน OT (เวลา · ชม.)</th>
                <th className="!py-1.5 !px-2.5 !text-left whitespace-nowrap">งานที่มอบหมาย OT / หมายเหตุ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1f5] dark:divide-[#1e3a5f]/70">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="!py-6 !text-center text-[11.5px] text-[#5b6770] dark:text-slate-400"
                  >
                    ไม่พบข้อมูลพนักงานตามเงื่อนไขที่กรอง
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, index) => (
                  <tr
                    key={row.employee.employeeId}
                    className={`transition-colors ${
                      row.hasOtConflict
                        ? "bg-rose-50/70 dark:bg-rose-950/20"
                        : "hover:bg-[#f5faff] dark:hover:bg-[#152b4f]/40"
                    }`}
                  >
                    <td className="!py-1 !px-2.5 !text-center font-mono text-[10.5px] tabular-nums text-[#64748b] dark:text-slate-400">
                      {index + 1}
                    </td>

                    <td className="!py-1 !px-2.5 whitespace-nowrap">
                      <div className="font-semibold leading-snug text-[#1d2d3e] dark:text-slate-100">
                        {row.employee.employeeName}
                      </div>
                      <div className="font-mono text-[10px] leading-tight text-[#5b6770] dark:text-slate-400">
                        {row.employee.employeeId}
                      </div>
                    </td>

                    <td className="!py-1 !px-2.5">
                      <div className="font-semibold leading-snug text-[#1d2d3e] dark:text-slate-200">
                        {row.department}
                      </div>
                      <div className="text-[10px] leading-tight text-[#5b6770] dark:text-slate-400">
                        {row.employee.jobPosition}
                      </div>
                    </td>

                    <td className="!py-1 !px-2.5 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1 font-semibold">
                        {row.scheduledShift === "day" ? (
                          <>
                            <Sun size={11} className="text-amber-600 dark:text-amber-400" />
                            <span className="text-amber-700 dark:text-amber-400">กะเช้า</span>
                          </>
                        ) : row.scheduledShift === "night" ? (
                          <>
                            <Moon size={11} className="text-indigo-600 dark:text-indigo-400" />
                            <span className="text-indigo-700 dark:text-indigo-400">กะดึก</span>
                          </>
                        ) : (
                          <span className="text-[#5b6770] dark:text-slate-400">วันหยุด</span>
                        )}
                      </div>
                      {!row.shiftFromWeeklyDoc && (
                        <div className="text-[10px] leading-tight text-[#94a3b8]">ค่าเริ่มต้น</div>
                      )}
                    </td>

                    <td className="!py-1 !px-2.5 whitespace-nowrap">
                      <div
                        className={`font-semibold leading-snug ${
                          row.attendanceStatus === "present"
                            ? "text-[#107e3e] dark:text-emerald-400"
                            : row.attendanceStatus === "late"
                            ? "text-amber-700 dark:text-amber-400"
                            : row.attendanceStatus === "leave"
                            ? "text-orange-700 dark:text-orange-400"
                            : row.attendanceStatus === "absent"
                            ? "text-rose-700 dark:text-rose-400"
                            : row.attendanceStatus === "off"
                            ? "text-[#5b6770] dark:text-slate-400"
                            : "text-[#94a3b8] dark:text-slate-500"
                        }`}
                      >
                        {formatAttendanceStatusLabel(row.attendanceStatus)}
                      </div>
                      {row.attendanceEntry?.checkInTime && (
                        <div className="font-mono text-[10px] leading-tight tabular-nums text-[#5b6770] dark:text-slate-400">
                          เข้า {row.attendanceEntry.checkInTime} น.
                        </div>
                      )}
                    </td>

                    <td className="!py-1 !px-2.5 max-w-[220px] text-[#475569] dark:text-slate-300">
                      {row.attendanceDetailText || (
                        <span className="text-[#94a3b8] dark:text-slate-500">-</span>
                      )}
                    </td>

                    <td className="!py-1 !px-2.5 whitespace-nowrap">
                      {row.otEnabled ? (
                        <div>
                          <div className="inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums text-purple-700 dark:text-purple-400">
                            <span>{row.otTimeRange}</span>
                            <span className="text-[#087eaf] dark:text-sky-400">
                              ({row.otHours} ชม.)
                            </span>
                          </div>
                          {row.hasOtConflict && (
                            <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                              <AlertTriangle size={10} />
                              <span>ขัดแย้งกับเช็คชื่อ</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#94a3b8] dark:text-slate-500">ไม่ทำ OT</span>
                      )}
                    </td>

                    <td className="!py-1 !px-2.5 max-w-[240px] text-[#475569] dark:text-slate-300">
                      {row.otTaskOrRemark !== "-" ? (
                        row.otTaskOrRemark
                      ) : (
                        <span className="text-[#94a3b8] dark:text-slate-500">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
