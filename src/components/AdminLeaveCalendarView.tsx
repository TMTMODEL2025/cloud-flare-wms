/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  Calendar as CalendarIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { Employee } from "../types/officer";
import { compareEmployeesByPosition } from "../utils/positionOrder";
import {
  DailyAttendanceDoc,
  DEFAULT_LEAVE_TYPES,
  DEFAULT_OFF_LABEL,
  fetchMonthlyDailyAttendance,
  formatThaiDateHeader,
  getLeaveNoticeLabel,
  LeaveNoticeType,
  loadCachedCustomLeaveTypes,
  subscribeCustomLeaveTypes,
} from "../services/dailyAttendanceService";
import {
  addDaysToYmd,
  DayKey,
  fetchWeeklyShiftSchedulesForRange,
  formatLocalYmd,
  getWeekStartYmd,
  parseLocalYmd,
  WEEK_DAY_META,
  WeeklyShiftScheduleDoc,
} from "../services/weeklyShiftScheduleService";
import type { AdminWorkforceTab } from "./AdminWorkforcePortal";

interface AdminLeaveCalendarViewProps {
  employees: Employee[];
  onNavigateTab?: (tab: AdminWorkforceTab) => void;
}

type EventCategory = "leave" | "off" | "absent";
type CategoryFilter = "all" | EventCategory;
type CalendarViewMode = "calendar" | "department";

interface CalendarDayEvent {
  dateYmd: string;
  employee: Employee;
  department: string;
  category: EventCategory;
  source: "attendance" | "schedule";
  typeLabel: string;
  leaveNoticeType?: LeaveNoticeType;
  note?: string;
}

interface DayDepartmentSummary {
  department: string;
  events: CalendarDayEvent[];
  leaveCount: number;
  offCount: number;
  absentCount: number;
}

interface DepartmentMonthlySummary {
  department: string;
  employeeCount: number;
  leaveDays: number;
  advanceLeaveDays: number;
  emergencyLeaveDays: number;
  offAttendanceDays: number;
  offScheduleDays: number;
  absentDays: number;
  uniqueLeaveEmployees: number;
  leaveTypeBreakdown: { type: string; count: number }[];
  events: CalendarDayEvent[];
}

const CAL_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const CAL_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const CAL_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[11.5px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const CAL_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const CAL_BTN_SECONDARY = `${CAL_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const CAL_BTN_EXCEL = `${CAL_BTN_BASE} border-[#b9c9d2] bg-white text-[#107e3e] hover:border-[#107e3e] hover:bg-[#f0fdf4] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40`;
const CAL_KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5 sm:py-2.5";
const CAL_KPI_LABEL =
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

const CALENDAR_WEEKDAYS_TH = [
  { key: "sun", label: "อา.", full: "อาทิตย์", isWeekend: true },
  { key: "mon", label: "จ.", full: "จันทร์", isWeekend: false },
  { key: "tue", label: "อ.", full: "อังคาร", isWeekend: false },
  { key: "wed", label: "พ.", full: "พุธ", isWeekend: false },
  { key: "thu", label: "พฤ.", full: "พฤหัสบดี", isWeekend: false },
  { key: "fri", label: "ศ.", full: "ศุกร์", isWeekend: false },
  { key: "sat", label: "ส.", full: "เสาร์", isWeekend: true },
] as const;

function normalizeDepartmentName(dept?: string): string {
  const cleaned = (dept || "").trim();
  return cleaned || "ไม่ระบุส่วนงาน";
}

function getDayKeyForYmd(dateYmd: string): DayKey {
  const d = parseLocalYmd(dateYmd);
  const jsDay = d.getDay();
  const offset = jsDay === 0 ? 6 : jsDay - 1;
  return WEEK_DAY_META[offset]?.key ?? "mon";
}

function shiftMonthYm(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split("-");
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = parseInt(mStr, 10) || 1;
  const dt = new Date(y, m - 1 + deltaMonths, 1, 12, 0, 0, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function formatThaiMonthHeader(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = parseInt(yStr, 10) || new Date().getFullYear();
  const m = parseInt(mStr, 10) || 1;
  const monthName = THAI_MONTHS_FULL[m - 1] || "";
  return `${monthName} ${y + 543}`;
}

function buildMonthGridMeta(ym: string): {
  monthStartYmd: string;
  monthEndYmd: string;
  gridStartYmd: string;
  gridEndYmd: string;
  gridDates: string[];
  monthDates: string[];
} {
  const [yStr, mStr] = ym.split("-");
  const year = parseInt(yStr, 10) || new Date().getFullYear();
  const monthIdx = (parseInt(mStr, 10) || 1) - 1;

  const firstOfMonth = new Date(year, monthIdx, 1, 12, 0, 0, 0);
  const lastOfMonth = new Date(year, monthIdx + 1, 0, 12, 0, 0, 0);
  const monthStartYmd = formatLocalYmd(firstOfMonth);
  const monthEndYmd = formatLocalYmd(lastOfMonth);

  const monthDates: string[] = [];
  for (let day = 1; day <= lastOfMonth.getDate(); day += 1) {
    monthDates.push(formatLocalYmd(new Date(year, monthIdx, day, 12, 0, 0, 0)));
  }

  // Sunday-first calendar grid (42 cells = 6 rows x 7 columns, or 35 if fits 5 rows)
  const leadingPad = firstOfMonth.getDay(); // 0 (Sun) .. 6 (Sat)
  const totalDaysInMonth = lastOfMonth.getDate();
  const totalCells = leadingPad + totalDaysInMonth <= 35 ? 35 : 42;
  const gridStartYmd = addDaysToYmd(monthStartYmd, -leadingPad);
  const gridDates: string[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    gridDates.push(addDaysToYmd(gridStartYmd, i));
  }
  const gridEndYmd = gridDates[gridDates.length - 1] || monthEndYmd;

  return {
    monthStartYmd,
    monthEndYmd,
    gridStartYmd,
    gridEndYmd,
    gridDates,
    monthDates,
  };
}

export function AdminLeaveCalendarView({
  employees,
  onNavigateTab,
}: AdminLeaveCalendarViewProps) {
  const todayYmd = useMemo(() => formatLocalYmd(new Date()), []);
  const currentMonthYm = useMemo(() => todayYmd.slice(0, 7), [todayYmd]);

  const [selectedMonthYm, setSelectedMonthYm] = useState<string>(currentMonthYm);
  const [selectedDateYmd, setSelectedDateYmd] = useState<string | null>(todayYmd);

  const [attendanceByDate, setAttendanceByDate] = useState<
    Record<string, DailyAttendanceDoc>
  >({});
  const [schedulesByWeek, setSchedulesByWeek] = useState<
    Record<string, WeeklyShiftScheduleDoc>
  >({});
  const [customLeaveTypes, setCustomLeaveTypes] = useState<string[]>(() =>
    loadCachedCustomLeaveTypes()
  );
  const [isLoadingMonth, setIsLoadingMonth] = useState<boolean>(false);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [leaveTypeFilter, setLeaveTypeFilter] = useState<string>("all");
  const [includeScheduledOff, setIncludeScheduledOff] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("calendar");
  const [expandedDeptRows, setExpandedDeptRows] = useState<Record<string, boolean>>({});

  const monthMeta = useMemo(
    () => buildMonthGridMeta(selectedMonthYm),
    [selectedMonthYm]
  );

  // Keep selectedDateYmd aligned inside the selected month when a day is selected
  useEffect(() => {
    if (!selectedDateYmd) return;
    if (selectedDateYmd.startsWith(`${selectedMonthYm}-`)) return;
    if (selectedMonthYm === currentMonthYm) {
      setSelectedDateYmd(todayYmd);
    } else {
      setSelectedDateYmd(monthMeta.monthStartYmd);
    }
  }, [selectedMonthYm, currentMonthYm, todayYmd, monthMeta.monthStartYmd, selectedDateYmd]);

  // Subscribe to custom leave types
  useEffect(() => {
    const unsubscribe = subscribeCustomLeaveTypes((cloudTypes) => {
      setCustomLeaveTypes(cloudTypes);
    });
    return () => unsubscribe();
  }, []);

  // Load month's daily attendance and overlapping weekly shift schedules (2 bounded queries)
  useEffect(() => {
    let cancelled = false;
    setIsLoadingMonth(true);

    const firstWeekStart = getWeekStartYmd(monthMeta.gridStartYmd);
    const lastWeekStart = getWeekStartYmd(monthMeta.gridEndYmd);

    Promise.all([
      fetchMonthlyDailyAttendance(monthMeta.gridStartYmd, monthMeta.gridEndYmd),
      fetchWeeklyShiftSchedulesForRange(firstWeekStart, lastWeekStart),
    ])
      .then(([attMap, schedMap]) => {
        if (cancelled) return;
        setAttendanceByDate(attMap);
        setSchedulesByWeek(schedMap);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMonth(false);
      });

    return () => {
      cancelled = true;
    };
  }, [monthMeta.gridStartYmd, monthMeta.gridEndYmd, refreshNonce]);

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

  // Collect all leave/off/absent events across every date in the visible calendar grid
  const rawEventsByDate = useMemo(() => {
    const map: Record<string, CalendarDayEvent[]> = {};

    monthMeta.gridDates.forEach((dateYmd) => {
      const attDoc = attendanceByDate[dateYmd];
      const weekStart = getWeekStartYmd(dateYmd);
      const weekDoc = schedulesByWeek[weekStart];
      const dayKey = getDayKeyForYmd(dateYmd);
      const isSunday = dayKey === "sun";
      const dayList: CalendarDayEvent[] = [];

      activeEmployees.forEach((emp) => {
        const dept = normalizeDepartmentName(emp.department);
        const attEntry = attDoc?.entries?.[emp.employeeId];

        if (attEntry?.status === "leave") {
          dayList.push({
            dateYmd,
            employee: emp,
            department: dept,
            category: "leave",
            source: "attendance",
            typeLabel: attEntry.leaveType?.trim() || "ลา",
            leaveNoticeType: attEntry.leaveNoticeType,
            note: attEntry.note?.trim() || undefined,
          });
          return;
        }

        if (attEntry?.status === "off") {
          dayList.push({
            dateYmd,
            employee: emp,
            department: dept,
            category: "off",
            source: "attendance",
            typeLabel: attEntry.offType?.trim() || DEFAULT_OFF_LABEL,
            note: attEntry.note?.trim() || undefined,
          });
          return;
        }

        if (attEntry?.status === "absent") {
          dayList.push({
            dateYmd,
            employee: emp,
            department: dept,
            category: "absent",
            source: "attendance",
            typeLabel: "ขาดงาน",
            note: attEntry.note?.trim() || undefined,
          });
          return;
        }

        // On Sundays, only display records coming from Daily Attendance (e.g., Sunday OT attendance).
        // Never display default schedule-derived "off" days on Sundays.
        if (!attEntry && includeScheduledOff && !isSunday) {
          const schedShift = weekDoc?.entries?.[emp.employeeId]?.days?.[dayKey];
          if (schedShift === "off") {
            dayList.push({
              dateYmd,
              employee: emp,
              department: dept,
              category: "off",
              source: "schedule",
              typeLabel: "วันหยุดตามตารางกะ",
            });
          }
        }
      });

      map[dateYmd] = dayList;
    });

    return map;
  }, [
    monthMeta.gridDates,
    attendanceByDate,
    schedulesByWeek,
    activeEmployees,
    includeScheduledOff,
  ]);

  // All available leave type options for filter
  const availableLeaveTypes = useMemo(() => {
    const set = new Set<string>([...DEFAULT_LEAVE_TYPES, ...customLeaveTypes]);
    Object.values(rawEventsByDate).forEach((dayEvents) => {
      dayEvents.forEach((ev) => {
        if (ev.category === "leave" && ev.typeLabel) {
          set.add(ev.typeLabel);
        }
      });
    });
    return Array.from(set);
  }, [customLeaveTypes, rawEventsByDate]);

  // Apply active filters (department, category, leaveType, searchQuery)
  const filteredEventsByDate = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const result: Record<string, CalendarDayEvent[]> = {};

    Object.entries(rawEventsByDate).forEach(([dateYmd, dayEvents]) => {
      result[dateYmd] = dayEvents.filter((ev) => {
        if (departmentFilter !== "all" && ev.department !== departmentFilter) {
          return false;
        }
        if (categoryFilter !== "all" && ev.category !== categoryFilter) {
          return false;
        }
        if (leaveTypeFilter !== "all") {
          if (ev.category !== "leave" || ev.typeLabel !== leaveTypeFilter) {
            return false;
          }
        }
        if (q) {
          const noticeText = getLeaveNoticeLabel(ev.leaveNoticeType);
          const hay = `${ev.employee.employeeName} ${ev.employee.employeeId} ${
            ev.employee.jobPosition || ""
          } ${ev.department} ${ev.typeLabel} ${noticeText} ${ev.note || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    });

    return result;
  }, [
    rawEventsByDate,
    departmentFilter,
    categoryFilter,
    leaveTypeFilter,
    searchQuery,
  ]);

  // Helper to group a day's filtered events by department
  const groupEventsByDepartment = useCallback(
    (events: CalendarDayEvent[]): DayDepartmentSummary[] => {
      const map = new Map<string, DayDepartmentSummary>();
      events.forEach((ev) => {
        if (!map.has(ev.department)) {
          map.set(ev.department, {
            department: ev.department,
            events: [],
            leaveCount: 0,
            offCount: 0,
            absentCount: 0,
          });
        }
        const bucket = map.get(ev.department)!;
        bucket.events.push(ev);
        if (ev.category === "leave") bucket.leaveCount += 1;
        else if (ev.category === "off") bucket.offCount += 1;
        else if (ev.category === "absent") bucket.absentCount += 1;
      });
      return Array.from(map.values()).sort((a, b) =>
        a.department.localeCompare(b.department, "th")
      );
    },
    []
  );

  const selectedDayEvents = useMemo(
    () => (selectedDateYmd ? filteredEventsByDate[selectedDateYmd] || [] : []),
    [filteredEventsByDate, selectedDateYmd]
  );

  const selectedDayGroups = useMemo(
    () => groupEventsByDepartment(selectedDayEvents),
    [groupEventsByDepartment, selectedDayEvents]
  );

  const selectedDayCounts = useMemo(() => {
    let leave = 0;
    let off = 0;
    let absent = 0;
    selectedDayEvents.forEach((ev) => {
      if (ev.category === "leave") leave += 1;
      else if (ev.category === "off") off += 1;
      else if (ev.category === "absent") absent += 1;
    });
    return { leave, off, absent, total: selectedDayEvents.length };
  }, [selectedDayEvents]);

  // Monthly KPIs & Department Summaries (computed strictly over monthDates so leading/trailing days aren't double-counted)
  const monthlySummary = useMemo(() => {
    let totalLeaveDays = 0;
    let advanceLeaveDays = 0;
    let emergencyLeaveDays = 0;
    let totalOffDays = 0;
    let offAttendanceDays = 0;
    let offScheduleDays = 0;
    let totalAbsentDays = 0;
    const uniqueLeaveEmployeeIds = new Set<string>();
    const activeDeptsWithEvents = new Set<string>();

    const deptEmployeeCountMap = new Map<string, number>();
    activeEmployees.forEach((emp) => {
      const dept = normalizeDepartmentName(emp.department);
      if (departmentFilter !== "all" && dept !== departmentFilter) return;
      deptEmployeeCountMap.set(dept, (deptEmployeeCountMap.get(dept) || 0) + 1);
    });

    const deptMap = new Map<string, DepartmentMonthlySummary>();
    const deptLeaveEmployeeSets = new Map<string, Set<string>>();
    const deptLeaveTypeCounts = new Map<string, Map<string, number>>();

    deptEmployeeCountMap.forEach((empCount, dept) => {
      deptMap.set(dept, {
        department: dept,
        employeeCount: empCount,
        leaveDays: 0,
        advanceLeaveDays: 0,
        emergencyLeaveDays: 0,
        offAttendanceDays: 0,
        offScheduleDays: 0,
        absentDays: 0,
        uniqueLeaveEmployees: 0,
        leaveTypeBreakdown: [],
        events: [],
      });
      deptLeaveEmployeeSets.set(dept, new Set<string>());
      deptLeaveTypeCounts.set(dept, new Map<string, number>());
    });

    monthMeta.monthDates.forEach((dateYmd) => {
      const dayEvents = filteredEventsByDate[dateYmd] || [];
      dayEvents.forEach((ev) => {
        activeDeptsWithEvents.add(ev.department);
        if (!deptMap.has(ev.department)) {
          deptMap.set(ev.department, {
            department: ev.department,
            employeeCount: 0,
            leaveDays: 0,
            advanceLeaveDays: 0,
            emergencyLeaveDays: 0,
            offAttendanceDays: 0,
            offScheduleDays: 0,
            absentDays: 0,
            uniqueLeaveEmployees: 0,
            leaveTypeBreakdown: [],
            events: [],
          });
          deptLeaveEmployeeSets.set(ev.department, new Set<string>());
          deptLeaveTypeCounts.set(ev.department, new Map<string, number>());
        }

        const deptRow = deptMap.get(ev.department)!;
        deptRow.events.push(ev);

        if (ev.category === "leave") {
          totalLeaveDays += 1;
          deptRow.leaveDays += 1;
          uniqueLeaveEmployeeIds.add(ev.employee.employeeId);
          deptLeaveEmployeeSets.get(ev.department)!.add(ev.employee.employeeId);
          if (ev.leaveNoticeType === "advance") {
            advanceLeaveDays += 1;
            deptRow.advanceLeaveDays += 1;
          } else if (ev.leaveNoticeType === "emergency") {
            emergencyLeaveDays += 1;
            deptRow.emergencyLeaveDays += 1;
          }
          const ltMap = deptLeaveTypeCounts.get(ev.department)!;
          ltMap.set(ev.typeLabel, (ltMap.get(ev.typeLabel) || 0) + 1);
        } else if (ev.category === "off") {
          totalOffDays += 1;
          if (ev.source === "attendance") {
            offAttendanceDays += 1;
            deptRow.offAttendanceDays += 1;
          } else {
            offScheduleDays += 1;
            deptRow.offScheduleDays += 1;
          }
        } else if (ev.category === "absent") {
          totalAbsentDays += 1;
          deptRow.absentDays += 1;
        }
      });
    });

    const departmentSummaries = Array.from(deptMap.values())
      .map((row) => {
        const ltMap = deptLeaveTypeCounts.get(row.department) || new Map();
        const leaveTypeBreakdown = Array.from(ltMap.entries())
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "th"))
          .map(([type, count]) => ({ type, count }));
        return {
          ...row,
          uniqueLeaveEmployees: deptLeaveEmployeeSets.get(row.department)?.size || 0,
          leaveTypeBreakdown,
        };
      })
      .sort((a, b) => a.department.localeCompare(b.department, "th"));

    return {
      totalLeaveDays,
      advanceLeaveDays,
      emergencyLeaveDays,
      totalOffDays,
      offAttendanceDays,
      offScheduleDays,
      totalAbsentDays,
      uniqueLeaveEmployees: uniqueLeaveEmployeeIds.size,
      activeDeptsCount: activeDeptsWithEvents.size,
      totalDeptsCount: deptEmployeeCountMap.size,
      departmentSummaries,
    };
  }, [
    monthMeta.monthDates,
    filteredEventsByDate,
    activeEmployees,
    departmentFilter,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    departmentFilter !== "all" ||
    categoryFilter !== "all" ||
    leaveTypeFilter !== "all" ||
    !includeScheduledOff;

  const handleExportExcel = () => {
    const rows: Record<string, string | number>[] = [];
    let seq = 1;

    monthMeta.monthDates.forEach((dateYmd) => {
      const dayEvents = filteredEventsByDate[dateYmd] || [];
      dayEvents.forEach((ev) => {
        const noticeLabel =
          ev.category === "leave" ? getLeaveNoticeLabel(ev.leaveNoticeType) || "-" : "-";
        const categoryText =
          ev.category === "leave"
            ? "ลา"
            : ev.category === "off"
            ? "วันหยุด"
            : "ขาดงาน";
        const sourceText =
          ev.source === "attendance" ? "เช็คชื่อประจำวัน" : "ตารางกะทำงาน";

        rows.push({
          "ลำดับ": seq++,
          "วันที่": dateYmd,
          "วัน": formatThaiDateHeader(dateYmd),
          "ส่วนงาน": ev.department,
          "รหัสพนักงาน": ev.employee.employeeId,
          "ชื่อพนักงาน": ev.employee.employeeName,
          "ระดับ": ev.employee.employeeGrade || "-",
          "ตำแหน่ง": ev.employee.jobPosition || ev.employee.role || "-",
          "หมวดหมู่": categoryText,
          "ประเภทการลา / วันหยุด": ev.typeLabel,
          "รูปแบบการแจ้งลา": noticeLabel,
          "แหล่งข้อมูล": sourceText,
          "หมายเหตุ": ev.note || "",
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "CalendarLeaveOff");
    XLSX.writeFile(workbook, `workforce_calendar_${selectedMonthYm}.xlsx`);
  };

  const monthHeaderLabel = useMemo(
    () => formatThaiMonthHeader(selectedMonthYm),
    [selectedMonthYm]
  );

  return (
    <div className="space-y-3">
      {/* Top Month Navigation & Actions Bar */}
      <div className={`${CAL_PANEL} px-3.5 py-2`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-[#f7f9fb] dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
              <button
                type="button"
                onClick={() => setSelectedMonthYm((ym) => shiftMonthYm(ym, -1))}
                aria-label="เดือนก่อนหน้า"
                className="inline-flex h-[30px] cursor-pointer items-center gap-1 whitespace-nowrap px-2 !text-[11.5px] font-semibold !leading-none text-[#32363a] transition-colors hover:bg-white hover:text-[#075985] dark:text-slate-200 dark:hover:bg-[#152b4f] dark:hover:text-[#38bdf8]"
              >
                <ChevronLeft size={13} />
                <span>เดือนก่อน</span>
              </button>

              <div className="flex h-[30px] items-center gap-1.5 bg-white px-2.5 text-[11.5px] dark:bg-[#111e38]">
                <CalendarDays size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <span className="whitespace-nowrap font-bold text-[#1d2d3e] dark:text-slate-100">
                  {monthHeaderLabel}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#5b6770] dark:text-slate-400">
                  {selectedMonthYm}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedMonthYm((ym) => shiftMonthYm(ym, 1))}
                aria-label="เดือนถัดไป"
                className="inline-flex h-[30px] cursor-pointer items-center gap-1 whitespace-nowrap px-2 !text-[11.5px] font-semibold !leading-none text-[#32363a] transition-colors hover:bg-white hover:text-[#075985] dark:text-slate-200 dark:hover:bg-[#152b4f] dark:hover:text-[#38bdf8]"
              >
                <span>เดือนถัดไป</span>
                <ChevronRight size={13} />
              </button>
            </div>

            {selectedMonthYm !== currentMonthYm && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMonthYm(currentMonthYm);
                  setSelectedDateYmd(todayYmd);
                }}
                className={CAL_BTN_SECONDARY}
              >
                เดือนนี้
              </button>
            )}

            <input
              type="month"
              value={selectedMonthYm}
              onChange={(e) => {
                if (e.target.value) setSelectedMonthYm(e.target.value);
              }}
              aria-label="เลือกเดือน"
              className={`${CAL_INPUT} !px-2 dark:[color-scheme:dark]`}
            />

            <button
              type="button"
              onClick={() => setRefreshNonce((n) => n + 1)}
              disabled={isLoadingMonth}
              className={CAL_BTN_SECONDARY}
              title="โหลดข้อมูลปฏิทินประจำเดือนใหม่"
            >
              <RefreshCw size={12} className={isLoadingMonth ? "animate-spin" : ""} />
              <span>{isLoadingMonth ? "กำลังโหลด..." : "รีเฟรช"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="รูปแบบการแสดงผลปฏิทิน"
              className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
            >
              <button
                type="button"
                onClick={() => setViewMode("calendar")}
                className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2.5 !text-[11.5px] font-semibold !leading-none transition-colors ${
                  viewMode === "calendar"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f]"
                }`}
              >
                ปฏิทินรายเดือน
              </button>
              <button
                type="button"
                onClick={() => setViewMode("department")}
                className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2.5 !text-[11.5px] font-semibold !leading-none transition-colors ${
                  viewMode === "department"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f]"
                }`}
              >
                สรุปแยกส่วนงาน
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={
                monthlySummary.totalLeaveDays +
                  monthlySummary.totalOffDays +
                  monthlySummary.totalAbsentDays ===
                0
              }
              className={CAL_BTN_EXCEL}
            >
              <FileSpreadsheet size={12} />
              <span>ส่งออก Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unified Compact KPI Strip */}
      <div className={CAL_PANEL}>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0 dark:divide-[#1e3a5f]">
          <div className={CAL_KPI_CELL}>
            <div className={CAL_KPI_LABEL}>การลาทั้งเดือน (คน-วัน)</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                {monthlySummary.totalLeaveDays}
              </span>
              <span className="font-mono text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                ล่วงหน้า {monthlySummary.advanceLeaveDays} · ฉุกเฉิน{" "}
                {monthlySummary.emergencyLeaveDays}
              </span>
            </div>
          </div>

          <div className={CAL_KPI_CELL}>
            <div className={CAL_KPI_LABEL}>วันหยุดทั้งเดือน (คน-วัน)</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#4a5568] dark:text-slate-200">
                {monthlySummary.totalOffDays}
              </span>
              <span className="font-mono text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                เช็คชื่อ {monthlySummary.offAttendanceDays} · กะ{" "}
                {monthlySummary.offScheduleDays}
              </span>
            </div>
          </div>

          <div className={CAL_KPI_CELL}>
            <div className={CAL_KPI_LABEL}>ขาดงานทั้งเดือน (คน-วัน)</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#bb0000] dark:text-rose-400">
                {monthlySummary.totalAbsentDays}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">รายการ</span>
            </div>
          </div>

          <div className={CAL_KPI_CELL}>
            <div className={CAL_KPI_LABEL}>พนักงานที่ลางานในเดือนนี้</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                {monthlySummary.uniqueLeaveEmployees}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={CAL_KPI_CELL}>
            <div className={CAL_KPI_LABEL}>ส่วนงานที่มีการลา/หยุด</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
                {monthlySummary.activeDeptsCount}/{monthlySummary.totalDeptsCount}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">ส่วนงาน</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className={`${CAL_PANEL} flex flex-wrap items-center justify-between gap-2 px-3.5 py-2`}>
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-[230px]">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อ รหัส ประเภทการลา หรือหมายเหตุ..."
              className={`${CAL_INPUT} w-full pl-8 pr-2.5`}
            />
          </div>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="กรองตามส่วนงาน"
            className={`${CAL_INPUT} cursor-pointer`}
          >
            <option value="all">ทุกส่วนงาน ({allDepartments.length})</option>
            {allDepartments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="กรองตามประเภทเหตุการณ์"
            className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
          >
            {(
              [
                { id: "all", label: "ทั้งหมด" },
                { id: "leave", label: "การลา" },
                { id: "off", label: "วันหยุด" },
                { id: "absent", label: "ขาดงาน" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategoryFilter(opt.id)}
                className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2.5 !text-[11px] font-semibold !leading-none transition-colors ${
                  categoryFilter === opt.id
                    ? "bg-[#087eaf] text-white"
                    : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={leaveTypeFilter}
            onChange={(e) => setLeaveTypeFilter(e.target.value)}
            aria-label="กรองตามประเภทการลา"
            className={`${CAL_INPUT} cursor-pointer`}
          >
            <option value="all">ทุกประเภทการลา</option>
            {availableLeaveTypes.map((lt) => (
              <option key={lt} value={lt}>
                {lt}
              </option>
            ))}
          </select>

          <label
            title="แสดงวันหยุดจากตารางกะทำงาน (จันทร์–เสาร์; วันอาทิตย์แสดงเฉพาะข้อมูลจากการเช็คชื่อประจำวัน)"
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap px-1 text-[11.5px] font-medium text-[#4a5568] dark:text-slate-300"
          >
            <input
              type="checkbox"
              checked={includeScheduledOff}
              onChange={(e) => setIncludeScheduledOff(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-[#087eaf]"
            />
            <span>รวมวันหยุดตามตารางกะ</span>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setDepartmentFilter("all");
                setCategoryFilter("all");
                setLeaveTypeFilter("all");
                setIncludeScheduledOff(true);
              }}
              className={CAL_BTN_SECONDARY}
            >
              <RotateCcw size={11} />
              <span>ล้างตัวกรอง</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#5b6770] dark:text-slate-400">
          <span className="font-semibold text-[#087eaf] dark:text-[#38bdf8]">ลา = สีฟ้า</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-[#5b6770] dark:text-slate-300">
            หยุด = สีเทา
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-[#bb0000] dark:text-rose-400">
            ขาด = สีแดง
          </span>
        </div>
      </div>

      {/* Main Content */}
      {viewMode === "calendar" ? (
        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-12">
          {/* Monthly Calendar Grid */}
          <div
            className={`${CAL_PANEL} ${
              selectedDateYmd ? "xl:col-span-8" : "xl:col-span-12"
            }`}
          >
            <div className={CAL_PANEL_HEADER}>
              <div className="flex items-center gap-1.5">
                <CalendarIcon size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <h2 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  ปฏิทินการลาและวันหยุดแยกตามส่วนงาน — {monthHeaderLabel}
                </h2>
              </div>
              <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
                คลิกวันที่เพื่อดูหรือซ่อนรายชื่อแยกตามส่วนงาน
              </span>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                {/* Weekday Header */}
                <div className="grid grid-cols-7 divide-x divide-[#d9e0e5] border-b border-[#d9e0e5] bg-[#f2f5f7] dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0a162b]">
                  {CALENDAR_WEEKDAYS_TH.map((wd) => (
                    <div
                      key={wd.key}
                      className={`px-2 py-1.5 text-center text-[11px] font-bold ${
                        wd.isWeekend
                          ? "text-[#9f1239] dark:text-rose-300"
                          : "text-[#4a5568] dark:text-slate-300"
                      }`}
                    >
                      {wd.full}
                    </div>
                  ))}
                </div>

                {/* Day Cells Grid */}
                <div className="grid grid-cols-7 divide-x divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                  {monthMeta.gridDates.map((dateYmd) => {
                    const isCurrentMonth = dateYmd.startsWith(`${selectedMonthYm}-`);
                    const isToday = dateYmd === todayYmd;
                    const isSelected = dateYmd === selectedDateYmd;
                    const dt = parseLocalYmd(dateYmd);
                    const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
                    const dayNum = dt.getDate();

                    const dayEvents = filteredEventsByDate[dateYmd] || [];
                    const deptGroups = groupEventsByDepartment(dayEvents);

                    let leaveSum = 0;
                    let offSum = 0;
                    let absentSum = 0;
                    dayEvents.forEach((ev) => {
                      if (ev.category === "leave") leaveSum += 1;
                      else if (ev.category === "off") offSum += 1;
                      else if (ev.category === "absent") absentSum += 1;
                    });

                    const visibleDeptGroups = deptGroups.slice(0, 3);
                    const hiddenDeptCount = Math.max(
                      0,
                      deptGroups.length - visibleDeptGroups.length
                    );

                    return (
                      <button
                        key={dateYmd}
                        type="button"
                        onClick={() =>
                          setSelectedDateYmd((prev) => (prev === dateYmd ? null : dateYmd))
                        }
                        aria-pressed={isSelected}
                        aria-label={`${formatThaiDateHeader(dateYmd)} ลา ${leaveSum} หยุด ${offSum} ขาด ${absentSum}`}
                        className={`flex min-h-[104px] flex-col justify-between p-1.5 text-left align-top transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#edf7fb] ring-2 ring-inset ring-[#087eaf] dark:bg-[#152b4f] dark:ring-[#38bdf8]"
                            : !isCurrentMonth
                            ? "bg-[#f8fafc] text-slate-400 hover:bg-[#f1f5f9] dark:bg-[#0b1528] dark:text-slate-500 dark:hover:bg-[#10203b]"
                            : isWeekend
                            ? "bg-[#fdfcfd] hover:bg-[#f4f8fb] dark:bg-[#0e1b33] dark:hover:bg-[#142544]"
                            : "bg-white hover:bg-[#f7fafc] dark:bg-[#111e38] dark:hover:bg-[#162749]"
                        }`}
                      >
                        {/* Top: Day Number + Total Summary */}
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className={`inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[3px] px-1 font-mono text-[11.5px] font-bold tabular-nums ${
                              isToday
                                ? "bg-[#087eaf] text-white"
                                : isCurrentMonth
                                ? isWeekend
                                  ? "text-[#9f1239] dark:text-rose-300"
                                  : "text-[#1d2d3e] dark:text-slate-100"
                                : "text-slate-400 dark:text-slate-500"
                            }`}
                          >
                            {dayNum}
                          </span>

                          {dayEvents.length > 0 && (
                            <div className="flex items-center gap-1 font-mono text-[10px] font-bold tabular-nums">
                              {leaveSum > 0 && (
                                <span className="text-[#087eaf] dark:text-[#38bdf8]">
                                  ลา {leaveSum}
                                </span>
                              )}
                              {offSum > 0 && (
                                <span className="text-[#5b6770] dark:text-slate-300">
                                  หยุด {offSum}
                                </span>
                              )}
                              {absentSum > 0 && (
                                <span className="text-[#bb0000] dark:text-rose-400">
                                  ขาด {absentSum}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Middle: Department Summary Lines */}
                        <div className="mt-1 flex w-full flex-1 flex-col gap-0.5 overflow-hidden">
                          {visibleDeptGroups.map((dg) => (
                            <div
                              key={dg.department}
                              className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 rounded-[3px] border border-[#e5eaee] bg-[#f8fafc] px-1.5 py-0.5 text-[10px] leading-tight dark:border-[#1e3a5f] dark:bg-[#0c1930]"
                            >
                              <span className="min-w-0 truncate font-semibold text-[#1d2d3e] dark:text-slate-200">
                                {dg.department}
                              </span>
                              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono font-bold tabular-nums">
                                {dg.leaveCount > 0 && (
                                  <span className="text-[#087eaf] dark:text-[#38bdf8]">
                                    ลา {dg.leaveCount}
                                  </span>
                                )}
                                {dg.offCount > 0 && (
                                  <span className="text-[#5b6770] dark:text-slate-300">
                                    หยุด {dg.offCount}
                                  </span>
                                )}
                                {dg.absentCount > 0 && (
                                  <span className="text-[#bb0000] dark:text-rose-400">
                                    ขาด {dg.absentCount}
                                  </span>
                                )}
                              </span>
                            </div>
                          ))}

                          {hiddenDeptCount > 0 && (
                            <div className="px-1 text-[10px] font-semibold text-[#075985] dark:text-[#38bdf8]">
                              +{hiddenDeptCount} ส่วนงาน
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel: Selected Day Detail Grouped by Department */}
          {selectedDateYmd && (
            <div className={`${CAL_PANEL} xl:col-span-4`}>
              <div className={CAL_PANEL_HEADER}>
                <div className="min-w-0">
                  <h2 className="truncate text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {formatThaiDateHeader(selectedDateYmd)}
                  </h2>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] tabular-nums text-[#5b6770] dark:text-slate-400">
                    <span>{selectedDateYmd}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                      ลา {selectedDayCounts.leave}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#4a5568] dark:text-slate-300">
                      หยุด {selectedDayCounts.off}
                    </span>
                    {selectedDayCounts.absent > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#bb0000] dark:text-rose-400">
                          ขาด {selectedDayCounts.absent}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab("daily_attendance")}
                      className={CAL_BTN_SECONDARY}
                    >
                      <ClipboardCheck size={12} />
                      <span>เช็คชื่อ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedDateYmd(null)}
                    aria-label="ซ่อนรายละเอียดวันที่เลือก"
                    title="ซ่อนรายละเอียดวันที่เลือก"
                    className={`${CAL_BTN_SECONDARY} !px-2`}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

            {selectedDayGroups.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12px] text-[#6a6d70] dark:text-slate-400">
                {isLoadingMonth
                  ? "กำลังโหลดข้อมูลการลาและวันหยุด..."
                  : getDayKeyForYmd(selectedDateYmd) === "sun"
                  ? "วันอาทิตย์นี้ไม่มีรายการจากการเช็คชื่อประจำวัน (ไม่แสดงวันหยุดปกติจากตารางกะ)"
                  : "ไม่มีรายการลา หยุด หรือขาดงานในวันที่เลือก (ตามเงื่อนไขที่กรอง)"}
              </div>
            ) : (
              <div className="max-h-[640px] divide-y divide-[#d9e0e5] overflow-y-auto dark:divide-[#1e3a5f]">
                {selectedDayGroups.map((group) => (
                  <div key={group.department}>
                    {/* Department Subheader */}
                    <div className="flex items-center justify-between gap-2 bg-[#f5f8fa] px-3 py-1.5 dark:bg-[#0d1a33]">
                      <span className="truncate text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                        {group.department}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] font-semibold tabular-nums text-[#5b6770] dark:text-slate-400">
                        {group.leaveCount > 0 ? `ลา ${group.leaveCount}` : ""}
                        {group.leaveCount > 0 && group.offCount > 0 ? " · " : ""}
                        {group.offCount > 0 ? `หยุด ${group.offCount}` : ""}
                        {(group.leaveCount > 0 || group.offCount > 0) &&
                        group.absentCount > 0
                          ? " · "
                          : ""}
                        {group.absentCount > 0 ? `ขาด ${group.absentCount}` : ""}
                      </span>
                    </div>

                    {/* Employees in Department */}
                    <div className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]/70">
                      {group.events.map((ev) => {
                        const noticeLabel =
                          ev.category === "leave"
                            ? getLeaveNoticeLabel(ev.leaveNoticeType)
                            : "";
                        return (
                          <div
                            key={`${ev.dateYmd}-${ev.employee.employeeId}`}
                            className="flex items-start justify-between gap-2 px-3 py-2 text-[11.5px]"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#1d2d3e] dark:text-slate-100">
                                {ev.employee.employeeName}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                                <span className="font-mono tabular-nums">
                                  {ev.employee.employeeId}
                                </span>
                                {ev.employee.employeeGrade && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono font-semibold text-[#075985] dark:text-[#38bdf8]">
                                      {ev.employee.employeeGrade}
                                    </span>
                                  </>
                                )}
                                {(ev.employee.jobPosition || ev.employee.role) && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate max-w-[140px]">
                                      {ev.employee.jobPosition || ev.employee.role}
                                    </span>
                                  </>
                                )}
                              </div>
                              {ev.note && (
                                <div className="mt-1 text-[10.5px] text-[#4a5568] dark:text-slate-300">
                                  หมายเหตุ: {ev.note}
                                </div>
                              )}
                            </div>

                            <div className="shrink-0 text-right">
                              <div
                                className={`text-[11px] font-bold ${
                                  ev.category === "leave"
                                    ? "text-[#087eaf] dark:text-[#38bdf8]"
                                    : ev.category === "absent"
                                    ? "text-[#bb0000] dark:text-rose-400"
                                    : "text-[#4a5568] dark:text-slate-300"
                                }`}
                              >
                                {ev.typeLabel}
                              </div>
                              <div className="mt-0.5 text-[10px] text-[#6a6d70] dark:text-slate-400">
                                {ev.category === "leave" && noticeLabel
                                  ? noticeLabel
                                  : ev.source === "schedule"
                                  ? "จากตารางกะ"
                                  : "จากเช็คชื่อ"}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            </div>
          )}
        </div>
      ) : (
        /* Department Monthly Summary & Detailed Records View */
        <div className="space-y-3">
          {/* Table 1: Department Summary Matrix */}
          <div className={CAL_PANEL}>
            <div className={CAL_PANEL_HEADER}>
              <h2 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                สรุปการลาและวันหยุดแยกตามส่วนงาน — {monthHeaderLabel}
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-[#5b6770] dark:text-slate-400">
                {monthlySummary.departmentSummaries.length} ส่วนงาน
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                    <th className="min-w-[160px] whitespace-nowrap !px-3 !py-2">ส่วนงาน</th>
                    <th className="whitespace-nowrap !px-2.5 !py-2 text-right">พนักงาน</th>
                    <th className="whitespace-nowrap !px-2.5 !py-2 text-right">รวมวันลา</th>
                    <th className="whitespace-nowrap !px-2.5 !py-2 text-right">ล่วงหน้า</th>
                    <th className="whitespace-nowrap !px-2.5 !py-2 text-right">ฉุกเฉิน</th>
                    <th className="min-w-[200px] whitespace-nowrap !px-2.5 !py-2">
                      ประเภทการลา
                    </th>
                    <th className="whitespace-nowrap !px-2.5 !py-2 text-right">
                      หยุด (เช็คชื่อ)
                    </th>
                    <th className="whitespace-nowrap !px-2.5 !py-2 text-right">
                      หยุด (ตารางกะ)
                    </th>
                    <th className="whitespace-nowrap !px-3 !py-2 text-right">ขาดงาน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                  {monthlySummary.departmentSummaries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="!px-4 !py-8 text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                      >
                        ไม่พบข้อมูลส่วนงานตามเงื่อนไขที่กรอง
                      </td>
                    </tr>
                  ) : (
                    monthlySummary.departmentSummaries.map((row) => (
                      <tr
                        key={row.department}
                        onClick={() =>
                          setExpandedDeptRows((prev) => ({
                            ...prev,
                            [row.department]: !(prev[row.department] ?? true),
                          }))
                        }
                        className="cursor-pointer transition-colors hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                      >
                        <td className="!px-3 !py-2 font-semibold text-[#1d2d3e] dark:text-slate-100">
                          {row.department}
                        </td>
                        <td className="!px-2.5 !py-2 text-right font-mono tabular-nums text-[#5b6770] dark:text-slate-300">
                          {row.employeeCount}
                        </td>
                        <td className="!px-2.5 !py-2 text-right font-mono font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                          {row.leaveDays}
                        </td>
                        <td className="!px-2.5 !py-2 text-right font-mono tabular-nums text-[#1d2d3e] dark:text-slate-200">
                          {row.advanceLeaveDays}
                        </td>
                        <td className="!px-2.5 !py-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                          {row.emergencyLeaveDays}
                        </td>
                        <td className="!px-2.5 !py-2 text-[11px] text-[#4a5568] dark:text-slate-300">
                          {row.leaveTypeBreakdown.length === 0
                            ? "—"
                            : row.leaveTypeBreakdown
                                .map((item) => `${item.type} (${item.count})`)
                                .join(" · ")}
                        </td>
                        <td className="!px-2.5 !py-2 text-right font-mono tabular-nums text-[#4a5568] dark:text-slate-300">
                          {row.offAttendanceDays}
                        </td>
                        <td className="!px-2.5 !py-2 text-right font-mono tabular-nums text-[#5b6770] dark:text-slate-400">
                          {row.offScheduleDays}
                        </td>
                        <td className="!px-3 !py-2 text-right font-mono font-bold tabular-nums text-[#bb0000] dark:text-rose-400">
                          {row.absentDays}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {monthlySummary.departmentSummaries.length > 0 && (
                  <tfoot>
                    <tr className="border-t border-[#d9e0e5] bg-[#f7f9fb] text-[11.5px] font-bold text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-100">
                      <td className="!px-3 !py-2">รวมทั้งหมด</td>
                      <td className="!px-2.5 !py-2 text-right font-mono tabular-nums">
                        {monthlySummary.departmentSummaries.reduce(
                          (acc, r) => acc + r.employeeCount,
                          0
                        )}
                      </td>
                      <td className="!px-2.5 !py-2 text-right font-mono tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                        {monthlySummary.totalLeaveDays}
                      </td>
                      <td className="!px-2.5 !py-2 text-right font-mono tabular-nums">
                        {monthlySummary.advanceLeaveDays}
                      </td>
                      <td className="!px-2.5 !py-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                        {monthlySummary.emergencyLeaveDays}
                      </td>
                      <td className="!px-2.5 !py-2 text-[11px] font-medium text-[#5b6770] dark:text-slate-400">
                        ลาไม่ซ้ำคน: {monthlySummary.uniqueLeaveEmployees} คน
                      </td>
                      <td className="!px-2.5 !py-2 text-right font-mono tabular-nums">
                        {monthlySummary.offAttendanceDays}
                      </td>
                      <td className="!px-2.5 !py-2 text-right font-mono tabular-nums">
                        {monthlySummary.offScheduleDays}
                      </td>
                      <td className="!px-3 !py-2 text-right font-mono tabular-nums text-[#bb0000] dark:text-rose-400">
                        {monthlySummary.totalAbsentDays}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Table 2: Detailed Monthly Leave & Off Events Grouped by Department */}
          <div className={CAL_PANEL}>
            <div className={CAL_PANEL_HEADER}>
              <h2 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                รายละเอียดการลาและวันหยุดรายบุคคลแยกตามส่วนงาน
              </h2>
              <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
                คลิกชื่อวันเพื่อดูรายละเอียดในปฏิทิน
              </span>
            </div>

            {monthlySummary.departmentSummaries.every((d) => d.events.length === 0) ? (
              <div className="px-4 py-8 text-center text-[12px] text-[#6a6d70] dark:text-slate-400">
                ไม่พบรายการลา หยุด หรือขาดงานในเดือน {monthHeaderLabel}
              </div>
            ) : (
              <div className="divide-y divide-[#d9e0e5] dark:divide-[#1e3a5f]">
                {monthlySummary.departmentSummaries
                  .filter((d) => d.events.length > 0)
                  .map((dept) => {
                    const isExpanded = expandedDeptRows[dept.department] ?? true;
                    return (
                      <div key={dept.department}>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDeptRows((prev) => ({
                              ...prev,
                              [dept.department]: !isExpanded,
                            }))
                          }
                          className="flex w-full cursor-pointer items-center justify-between gap-2 bg-[#f5f8fa] px-3.5 py-2 text-left transition-colors hover:bg-[#edf3f7] dark:bg-[#0d1a33] dark:hover:bg-[#132345]"
                        >
                          <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                            {dept.department}
                          </span>
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-[#5b6770] dark:text-slate-400">
                            ลา {dept.leaveDays} · หยุด{" "}
                            {dept.offAttendanceDays + dept.offScheduleDays} · ขาด{" "}
                            {dept.absentDays}
                          </span>
                        </button>

                        {isExpanded && (
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-[11.5px]">
                              <thead>
                                <tr className="border-y border-[#e5eaee] bg-[#fafbfc] text-[10.5px] font-bold text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-400">
                                  <th className="w-[165px] whitespace-nowrap !px-3 !py-1.5">
                                    วันที่
                                  </th>
                                  <th className="min-w-[170px] whitespace-nowrap !px-2.5 !py-1.5">
                                    พนักงาน / รหัส
                                  </th>
                                  <th className="w-[100px] whitespace-nowrap !px-2.5 !py-1.5">
                                    หมวดหมู่
                                  </th>
                                  <th className="min-w-[160px] whitespace-nowrap !px-2.5 !py-1.5">
                                    ประเภทการลา / วันหยุด
                                  </th>
                                  <th className="w-[120px] whitespace-nowrap !px-2.5 !py-1.5">
                                    แหล่งข้อมูล
                                  </th>
                                  <th className="min-w-[140px] whitespace-nowrap !px-3 !py-1.5">
                                    หมายเหตุ
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]/70">
                                {dept.events.map((ev) => {
                                  const noticeLabel =
                                    ev.category === "leave"
                                      ? getLeaveNoticeLabel(ev.leaveNoticeType)
                                      : "";
                                  return (
                                    <tr
                                      key={`${ev.dateYmd}-${ev.employee.employeeId}`}
                                      className="hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                                    >
                                      <td className="whitespace-nowrap !px-3 !py-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedDateYmd(ev.dateYmd);
                                            setViewMode("calendar");
                                          }}
                                          className="cursor-pointer font-mono text-[11px] font-semibold tabular-nums text-[#087eaf] hover:underline dark:text-[#38bdf8]"
                                        >
                                          {formatThaiDateHeader(ev.dateYmd)}
                                        </button>
                                      </td>
                                      <td className="!px-2.5 !py-1.5">
                                        <span className="font-semibold text-[#1d2d3e] dark:text-slate-100">
                                          {ev.employee.employeeName}
                                        </span>{" "}
                                        <span className="font-mono text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                                          ({ev.employee.employeeId}
                                          {ev.employee.employeeGrade
                                            ? ` · ${ev.employee.employeeGrade}`
                                            : ""}
                                          )
                                        </span>
                                      </td>
                                      <td className="whitespace-nowrap !px-2.5 !py-1.5 font-bold">
                                        <span
                                          className={
                                            ev.category === "leave"
                                              ? "text-[#087eaf] dark:text-[#38bdf8]"
                                              : ev.category === "absent"
                                              ? "text-[#bb0000] dark:text-rose-400"
                                              : "text-[#4a5568] dark:text-slate-300"
                                          }
                                        >
                                          {ev.category === "leave"
                                            ? "ลา"
                                            : ev.category === "off"
                                            ? "วันหยุด"
                                            : "ขาดงาน"}
                                        </span>
                                      </td>
                                      <td className="!px-2.5 !py-1.5 font-medium text-[#1d2d3e] dark:text-slate-200">
                                        {ev.typeLabel}
                                        {noticeLabel ? (
                                          <span className="ml-1 text-[10.5px] text-[#5b6770] dark:text-slate-400">
                                            ({noticeLabel})
                                          </span>
                                        ) : null}
                                      </td>
                                      <td className="whitespace-nowrap !px-2.5 !py-1.5 text-[10.5px] text-[#5b6770] dark:text-slate-400">
                                        {ev.source === "attendance"
                                          ? "เช็คชื่อประจำวัน"
                                          : "ตารางกะทำงาน"}
                                      </td>
                                      <td className="!px-3 !py-1.5 text-[#4a5568] dark:text-slate-300">
                                        {ev.note || "—"}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
