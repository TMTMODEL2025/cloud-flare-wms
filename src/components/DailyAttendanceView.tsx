/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  Calendar,
  CalendarOff,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { Employee, EMPLOYEE_GRADES, EmployeeGrade } from "../types/officer";
import { compareEmployeesByPosition } from "../utils/positionOrder";
import {
  formatLocalTimestamp,
  getActiveRecorderDisplay,
} from "../services/authWorkforceService";
import {
  addDaysToYmd,
  DailyShiftValue,
  DayKey,
  fetchWeeklyShiftSchedule,
  formatLocalYmd,
  getWeekStartYmd,
  loadCachedWeeklyShiftSchedule,
  parseLocalYmd,
  WEEK_DAY_META,
  WeeklyShiftScheduleDoc,
} from "../services/weeklyShiftScheduleService";
import {
  DailyAttendanceDoc,
  DailyAttendanceStatus,
  DEFAULT_LEAVE_TYPES,
  DEFAULT_OFF_LABEL,
  EmployeeDailyAttendanceEntry,
  formatThaiDateHeader,
  getCurrentHm,
  getLeaveNoticeLabel,
  LeaveNoticeType,
  loadCachedCustomLeaveTypes,
  loadCachedDailyAttendance,
  saveCustomLeaveTypes,
  saveDailyAttendance,
  subscribeCustomLeaveTypes,
  subscribeDailyAttendance,
} from "../services/dailyAttendanceService";

type GradeFilterOption = EmployeeGrade | "unassigned";

interface DailyAttendanceViewProps {
  employees: Employee[];
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

// ============================================================================
// SAP Fiori Horizon Compact Tokens (Harmonized with TransportOperations)
// ============================================================================
const ATT_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const ATT_INPUT =
  "h-[32px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const ATT_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const ATT_BTN_PRIMARY = `${ATT_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const ATT_BTN_SECONDARY = `${ATT_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const ATT_BTN_EXCEL = `${ATT_BTN_BASE} border-[#b9c9d2] bg-white text-[#107e3e] hover:border-[#107e3e] hover:bg-[#f0fdf4] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40`;
const ATT_KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5 sm:py-2.5";
const ATT_KPI_LABEL =
  "truncate text-[11px] font-semibold leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";

const STATUS_OPTIONS: {
  id: DailyAttendanceStatus;
  shortLabel: string;
  fullLabel: string;
  activeClass: string;
  hoverClass: string;
}[] = [
  {
    id: "present",
    shortLabel: "มา",
    fullLabel: "มาทำงาน",
    activeClass: "bg-[#107e3e] text-white",
    hoverClass:
      "text-[#4a5568] hover:bg-emerald-50 hover:text-[#107e3e] dark:text-slate-300 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300",
  },
  {
    id: "late",
    shortLabel: "สาย",
    fullLabel: "มาสาย",
    activeClass: "bg-[#c66900] text-white",
    hoverClass:
      "text-[#4a5568] hover:bg-amber-50 hover:text-[#c66900] dark:text-slate-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-300",
  },
  {
    id: "leave",
    shortLabel: "ลา",
    fullLabel: "ลา",
    activeClass: "bg-[#087eaf] text-white",
    hoverClass:
      "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-sky-950/40 dark:hover:text-[#38bdf8]",
  },
  {
    id: "absent",
    shortLabel: "ขาด",
    fullLabel: "ขาดงาน",
    activeClass: "bg-[#bb0000] text-white",
    hoverClass:
      "text-[#4a5568] hover:bg-rose-50 hover:text-[#bb0000] dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300",
  },
  {
    id: "off",
    shortLabel: "หยุด",
    fullLabel: DEFAULT_OFF_LABEL,
    activeClass: "bg-slate-600 text-white dark:bg-slate-500",
    hoverClass:
      "text-[#4a5568] hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-[#162749] dark:hover:text-slate-100",
  },
];

function getStatusFullThai(status?: DailyAttendanceStatus): string {
  switch (status) {
    case "present":
      return "มาทำงาน";
    case "late":
      return "มาสาย";
    case "leave":
      return "ลา";
    case "absent":
      return "ขาดงาน";
    case "off":
      return DEFAULT_OFF_LABEL;
    default:
      return "ยังไม่เช็ค";
  }
}

function getDayKeyForYmd(dateYmd: string): DayKey {
  const d = parseLocalYmd(dateYmd);
  const jsDay = d.getDay(); // 0=Sun, 1=Mon ... 6=Sat
  const offset = jsDay === 0 ? 6 : jsDay - 1;
  return WEEK_DAY_META[offset]?.key ?? "mon";
}

function getEmployeeInitials(name: string): string {
  const cleaned = (name || "").trim();
  if (!cleaned) return "EM";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

interface AttendanceSectionGroup {
  sectionName: string;
  employees: Employee[];
  presentCount: number;
  lateCount: number;
  leaveCount: number;
  absentCount: number;
  offCount: number;
  uncheckedCount: number;
}

export function DailyAttendanceView({
  employees,
  onLogTransaction,
}: DailyAttendanceViewProps) {
  const todayYmd = useMemo(() => formatLocalYmd(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);

  const [attendanceDoc, setAttendanceDoc] = useState<DailyAttendanceDoc | null>(() =>
    loadCachedDailyAttendance(todayYmd)
  );
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyShiftScheduleDoc | null>(() =>
    loadCachedWeeklyShiftSchedule(getWeekStartYmd(todayYmd))
  );
  const [isLoadingDate, setIsLoadingDate] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sectionFilter, setSectionFilter] = useState<string>("all");
  const [selectedGrades, setSelectedGrades] = useState<GradeFilterOption[]>([]);
  const [isGradeDropdownOpen, setIsGradeDropdownOpen] = useState<boolean>(false);
  const gradeDropdownRef = useRef<HTMLDivElement | null>(null);
  const [shiftFilter, setShiftFilter] = useState<"all" | DailyShiftValue>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | DailyAttendanceStatus | "unchecked"
  >("all");
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});

  // Local draft map for note inputs (so typing doesn't trigger Firestore writes on every keystroke)
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // Custom leave types & leave-type picker modal state
  const [customLeaveTypes, setCustomLeaveTypes] = useState<string[]>(() =>
    loadCachedCustomLeaveTypes()
  );
  const [leavePickerEmployee, setLeavePickerEmployee] = useState<Employee | null>(null);
  const [selectedLeaveNoticeType, setSelectedLeaveNoticeType] =
    useState<LeaveNoticeType>("advance");
  const [newLeaveTypeInput, setNewLeaveTypeInput] = useState<string>("");
  const [isSavingCustomLeaveType, setIsSavingCustomLeaveType] = useState<boolean>(false);

  const allLeaveTypes = useMemo(() => {
    const baseWithoutOther = DEFAULT_LEAVE_TYPES.filter((t) => t !== "อื่นๆ");
    return [...baseWithoutOther, ...customLeaveTypes, "อื่นๆ"];
  }, [customLeaveTypes]);

  const flashFeedback = useCallback((msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Debounced cloud-save refs to coalesce rapid attendance clicks into a single Firestore write
  const pendingSaveRef = useRef<{
    doc: DailyAttendanceDoc;
    activities: string[];
  } | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (!pending) return;
    pendingSaveRef.current = null;

    try {
      await saveDailyAttendance(pending.doc);
      if (pending.activities.length > 0) {
        const summary =
          pending.activities.length === 1
            ? pending.activities[0]
            : `อัปเดตเช็คชื่อ ${pending.activities.length} รายการ (${pending.doc.dateYmd})`;
        onLogTransaction?.(summary, `ATT-${pending.doc.dateYmd}`, "Recorded");
      }
    } catch {
      flashFeedback("บันทึกในเครื่องแล้ว (รอเชื่อมต่อระบบคลาวด์)");
    }
  }, [onLogTransaction, flashFeedback]);

  // Flush any pending debounced write on unmount
  useEffect(() => {
    return () => {
      void flushPendingSave();
    };
  }, [flushPendingSave]);

  // Subscribe to selected date's daily attendance document
  useEffect(() => {
    // Flush edits for the previous date before switching
    if (pendingSaveRef.current && pendingSaveRef.current.doc.dateYmd !== selectedDate) {
      void flushPendingSave();
    }

    const cached = loadCachedDailyAttendance(selectedDate);
    setAttendanceDoc(cached);
    setNoteDrafts({});
    setIsLoadingDate(true);

    const unsubscribe = subscribeDailyAttendance(
      selectedDate,
      (cloudDoc) => {
        setIsLoadingDate(false);
        // Avoid clobbering locally queued debounced clicks for this same date
        if (pendingSaveRef.current?.doc.dateYmd === selectedDate) {
          return;
        }
        setAttendanceDoc(cloudDoc);
      },
      () => {
        setIsLoadingDate(false);
      }
    );

    return () => unsubscribe();
  }, [selectedDate, flushPendingSave]);

  // Fetch matching weekly shift schedule (once per week change) to show scheduled shifts
  const selectedWeekStart = useMemo(() => getWeekStartYmd(selectedDate), [selectedDate]);
  useEffect(() => {
    let cancelled = false;
    const cachedWeek = loadCachedWeeklyShiftSchedule(selectedWeekStart);
    setWeeklySchedule(cachedWeek);
    fetchWeeklyShiftSchedule(selectedWeekStart)
      .then((docData) => {
        if (!cancelled) setWeeklySchedule(docData);
      })
      .catch(() => {
        // fallback already loaded from cache
      });
    return () => {
      cancelled = true;
    };
  }, [selectedWeekStart]);

  // Subscribe to shared custom leave types configuration
  useEffect(() => {
    const unsubscribe = subscribeCustomLeaveTypes((cloudTypes) => {
      setCustomLeaveTypes(cloudTypes);
    });
    return () => unsubscribe();
  }, []);

  // Close leave picker modal on Escape key
  useEffect(() => {
    if (!leavePickerEmployee) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLeavePickerEmployee(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [leavePickerEmployee]);

  // Close multi-select grade dropdown on outside click or Escape key
  useEffect(() => {
    if (!isGradeDropdownOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (
        gradeDropdownRef.current &&
        !gradeDropdownRef.current.contains(e.target as Node)
      ) {
        setIsGradeDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsGradeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isGradeDropdownOpen]);

  const toggleGradeOption = useCallback((option: GradeFilterOption) => {
    setSelectedGrades((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
  }, []);

  const dayKey = useMemo(() => getDayKeyForYmd(selectedDate), [selectedDate]);
  const isViewingToday = selectedDate === todayYmd;
  const formattedDateHeader = useMemo(
    () => formatThaiDateHeader(selectedDate),
    [selectedDate]
  );

  const visibleBaseEmployees = useMemo(() => {
    return employees.filter((e) => showInactive || e.employmentStatus === "Active");
  }, [employees, showInactive]);

  const inactiveCount = useMemo(
    () => employees.filter((e) => e.employmentStatus !== "Active").length,
    [employees]
  );

  const gradeCounts = useMemo(() => {
    const counts: Record<EmployeeGrade, number> & { unassigned: number } = {
      G0: 0,
      G1: 0,
      G2: 0,
      G3: 0,
      G4: 0,
      G5: 0,
      G6: 0,
      G7: 0,
      G8: 0,
      G9: 0,
      unassigned: 0,
    };
    visibleBaseEmployees.forEach((emp) => {
      const g = emp.employeeGrade?.trim().toUpperCase() as EmployeeGrade | undefined;
      if (g && (EMPLOYEE_GRADES as readonly string[]).includes(g)) {
        counts[g] += 1;
      } else {
        counts.unassigned += 1;
      }
    });
    return counts;
  }, [visibleBaseEmployees]);

  const gradeTriggerLabel = useMemo(() => {
    if (selectedGrades.length === 0) return "ทุกระดับ (G0–G9)";
    const orderedLabels: string[] = [];
    EMPLOYEE_GRADES.forEach((g) => {
      if (selectedGrades.includes(g)) orderedLabels.push(g);
    });
    if (selectedGrades.includes("unassigned")) {
      orderedLabels.push("ไม่ระบุ");
    }
    if (orderedLabels.length <= 3) {
      return `ระดับ ${orderedLabels.join(", ")}`;
    }
    return `ระดับ (${orderedLabels.length} รายการ)`;
  }, [selectedGrades]);

  // Resolve each employee's scheduled shift for the selected date
  const getScheduledShiftForEmployee = useCallback(
    (emp: Employee): DailyShiftValue | undefined => {
      const schedEntry = weeklySchedule?.entries?.[emp.employeeId];
      if (schedEntry?.days?.[dayKey]) {
        return schedEntry.days[dayKey];
      }
      if (emp.workShift === "day" || emp.workShift === "night") {
        return emp.workShift;
      }
      return undefined;
    },
    [weeklySchedule, dayKey]
  );

  const entriesMap = useMemo(
    () => attendanceDoc?.entries ?? {},
    [attendanceDoc]
  );

  const allSectionNames = useMemo(() => {
    const set = new Set<string>();
    visibleBaseEmployees.forEach((emp) => {
      set.add((emp.department || "ไม่ระบุส่วนงาน").trim() || "ไม่ระบุส่วนงาน");
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [visibleBaseEmployees]);

  // Persist helper (updates UI immediately and coalesces Firestore writes over 1.2s)
  const persistEntries = useCallback(
    (
      nextEntries: Record<string, EmployeeDailyAttendanceEntry>,
      logActivity?: string
    ) => {
      const recorder = getActiveRecorderDisplay().label;
      const nextDoc: DailyAttendanceDoc = {
        id: selectedDate,
        dateYmd: selectedDate,
        entries: nextEntries,
        updatedAt: new Date().toISOString(),
        updatedBy: recorder,
      };
      setAttendanceDoc(nextDoc);

      const prevActivities =
        pendingSaveRef.current?.doc.dateYmd === selectedDate
          ? pendingSaveRef.current.activities
          : [];
      const nextActivities = logActivity
        ? [...prevActivities, logActivity]
        : prevActivities;

      pendingSaveRef.current = {
        doc: nextDoc,
        activities: nextActivities,
      };

      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        void flushPendingSave();
      }, 1200);
    },
    [selectedDate, flushPendingSave]
  );

  // Helper to open leave type picker pre-populated with current leave notice type
  const openLeavePickerForEmployee = useCallback(
    (emp: Employee) => {
      const existing = entriesMap[emp.employeeId];
      setSelectedLeaveNoticeType(
        existing?.status === "leave" && existing.leaveNoticeType
          ? existing.leaveNoticeType
          : "advance"
      );
      setNewLeaveTypeInput("");
      setLeavePickerEmployee(emp);
    },
    [entriesMap]
  );

  // Set or toggle a single employee's attendance status
  const handleSetStatus = useCallback(
    (emp: Employee, status: DailyAttendanceStatus) => {
      // Clicking "ลา" always opens the leave type picker so user can choose or change leave type
      if (status === "leave") {
        openLeavePickerForEmployee(emp);
        return;
      }

      const current = entriesMap[emp.employeeId];
      const nextEntries = { ...entriesMap };

      // Always clear any draft note when clicking a status option
      setNoteDrafts((prev) => {
        if (!(emp.employeeId in prev)) return prev;
        const copy = { ...prev };
        delete copy[emp.employeeId];
        return copy;
      });

      // Clicking the already active status clears it back to unchecked
      if (current?.status === status) {
        delete nextEntries[emp.employeeId];
        persistEntries(nextEntries);
        flashFeedback(`ล้างสถานะเช็คชื่อของ ${emp.employeeName} แล้ว`);
        return;
      }

      const scheduledShift = getScheduledShiftForEmployee(emp);
      const needsTime = status === "present" || status === "late";
      const existingTime = current?.checkInTime;
      const nextTime = needsTime ? existingTime || getCurrentHm() : undefined;

      const updatedEntry: EmployeeDailyAttendanceEntry = {
        status,
        shift: scheduledShift ?? current?.shift,
        offType: status === "off" ? DEFAULT_OFF_LABEL : undefined,
        checkInTime: nextTime,
        note: undefined,
        checkedBy: getActiveRecorderDisplay().label,
        updatedAt: formatLocalTimestamp().timestamp,
      };

      nextEntries[emp.employeeId] = updatedEntry;
      persistEntries(
        nextEntries,
        `เช็คชื่อ ${emp.employeeName} (${selectedDate}): ${getStatusFullThai(status)}`
      );
      flashFeedback(`บันทึก "${getStatusFullThai(status)}" ให้ ${emp.employeeName} แล้ว`);
    },
    [
      openLeavePickerForEmployee,
      entriesMap,
      getScheduledShiftForEmployee,
      persistEntries,
      selectedDate,
      flashFeedback,
    ]
  );

  // Select a specific leave type & leave notice type for an employee and persist immediately
  const handleSelectLeaveType = useCallback(
    (emp: Employee, leaveType: string, noticeType: LeaveNoticeType = selectedLeaveNoticeType) => {
      const cleanedType = leaveType.trim().slice(0, 80);
      if (!cleanedType) return;

      const current = entriesMap[emp.employeeId];
      const scheduledShift = getScheduledShiftForEmployee(emp);

      setNoteDrafts((prev) => {
        if (!(emp.employeeId in prev)) return prev;
        const copy = { ...prev };
        delete copy[emp.employeeId];
        return copy;
      });

      const nextEntries: Record<string, EmployeeDailyAttendanceEntry> = {
        ...entriesMap,
        [emp.employeeId]: {
          status: "leave",
          shift: scheduledShift ?? current?.shift,
          leaveType: cleanedType,
          leaveNoticeType: noticeType,
          note: undefined,
          checkedBy: getActiveRecorderDisplay().label,
          updatedAt: formatLocalTimestamp().timestamp,
        },
      };

      const noticeLabel = getLeaveNoticeLabel(noticeType);
      persistEntries(
        nextEntries,
        `เช็คชื่อ ${emp.employeeName} (${selectedDate}): ลา (${cleanedType} · ${noticeLabel})`
      );
      flashFeedback(
        `บันทึก "ลา (${cleanedType} · ${noticeLabel})" ให้ ${emp.employeeName} แล้ว`
      );
      setLeavePickerEmployee(null);
      setNewLeaveTypeInput("");
    },
    [
      selectedLeaveNoticeType,
      entriesMap,
      getScheduledShiftForEmployee,
      persistEntries,
      selectedDate,
      flashFeedback,
    ]
  );

  // Clear leave status from the picker modal
  const handleClearLeaveStatus = useCallback(
    (emp: Employee) => {
      setNoteDrafts((prev) => {
        if (!(emp.employeeId in prev)) return prev;
        const copy = { ...prev };
        delete copy[emp.employeeId];
        return copy;
      });
      if (!entriesMap[emp.employeeId]) {
        setLeavePickerEmployee(null);
        return;
      }
      const nextEntries = { ...entriesMap };
      delete nextEntries[emp.employeeId];
      persistEntries(nextEntries);
      flashFeedback(`ล้างสถานะเช็คชื่อของ ${emp.employeeName} แล้ว`);
      setLeavePickerEmployee(null);
    },
    [entriesMap, persistEntries, flashFeedback]
  );

  // Add a custom leave type (persisted across devices) and select it for the active employee
  const handleAddCustomLeaveType = useCallback(async () => {
    if (!leavePickerEmployee) return;
    const trimmed = newLeaveTypeInput.trim().slice(0, 80);
    if (!trimmed) return;

    const alreadyExists =
      DEFAULT_LEAVE_TYPES.includes(trimmed) || customLeaveTypes.includes(trimmed);

    if (alreadyExists) {
      handleSelectLeaveType(leavePickerEmployee, trimmed, selectedLeaveNoticeType);
      return;
    }

    const nextCustom = [...customLeaveTypes, trimmed];
    setCustomLeaveTypes(nextCustom);
    setIsSavingCustomLeaveType(true);
    try {
      await saveCustomLeaveTypes(nextCustom, getActiveRecorderDisplay().label);
    } catch {
      flashFeedback("เพิ่มประเภทการลาในเครื่องแล้ว (รอซิงก์คลาวด์)");
    } finally {
      setIsSavingCustomLeaveType(false);
    }

    handleSelectLeaveType(leavePickerEmployee, trimmed, selectedLeaveNoticeType);
  }, [
    leavePickerEmployee,
    newLeaveTypeInput,
    customLeaveTypes,
    handleSelectLeaveType,
    selectedLeaveNoticeType,
    flashFeedback,
  ]);

  // Remove a custom-added leave type
  const handleRemoveCustomLeaveType = useCallback(
    async (typeToRemove: string) => {
      const nextCustom = customLeaveTypes.filter((t) => t !== typeToRemove);
      setCustomLeaveTypes(nextCustom);
      try {
        await saveCustomLeaveTypes(nextCustom, getActiveRecorderDisplay().label);
        flashFeedback(`ลบประเภทการลา "${typeToRemove}" แล้ว`);
      } catch {
        flashFeedback("ลบประเภทการลาในเครื่องแล้ว (รอซิงก์คลาวด์)");
      }
    },
    [customLeaveTypes, flashFeedback]
  );

  // Commit remark/note on blur or Enter
  const handleCommitNote = useCallback(
    (emp: Employee) => {
      if (!(emp.employeeId in noteDrafts)) return;
      const trimmed = (noteDrafts[emp.employeeId] || "").trim().slice(0, 200);
      const current = entriesMap[emp.employeeId];
      const existingNote = (current?.note || "").trim();

      if (trimmed === existingNote) {
        setNoteDrafts((prev) => {
          const copy = { ...prev };
          delete copy[emp.employeeId];
          return copy;
        });
        return;
      }

      if (!current && !trimmed) {
        setNoteDrafts((prev) => {
          const copy = { ...prev };
          delete copy[emp.employeeId];
          return copy;
        });
        return;
      }

      const scheduledShift = getScheduledShiftForEmployee(emp);
      const nextEntries: Record<string, EmployeeDailyAttendanceEntry> = {
        ...entriesMap,
        [emp.employeeId]: {
          status: current?.status ?? "present",
          shift: scheduledShift ?? current?.shift,
          leaveType: current?.status === "leave" ? current.leaveType : undefined,
          leaveNoticeType:
            current?.status === "leave" ? current.leaveNoticeType : undefined,
          offType: current?.status === "off" ? DEFAULT_OFF_LABEL : undefined,
          checkInTime:
            current?.checkInTime ??
            (!current ? getCurrentHm() : undefined),
          note: trimmed || undefined,
          checkedBy: getActiveRecorderDisplay().label,
          updatedAt: formatLocalTimestamp().timestamp,
        },
      };
      setNoteDrafts((prev) => {
        const copy = { ...prev };
        delete copy[emp.employeeId];
        return copy;
      });
      persistEntries(nextEntries);
      flashFeedback(`บันทึกหมายเหตุของ ${emp.employeeName} แล้ว`);
    },
    [noteDrafts, entriesMap, getScheduledShiftForEmployee, persistEntries, flashFeedback]
  );

  // Bulk mark a list of employees as Present (respecting scheduled "off" days)
  const handleBulkMarkPresent = useCallback(
    (targetEmployees: Employee[], scopeLabel: string) => {
      if (targetEmployees.length === 0) return;
      const nowHm = getCurrentHm();
      const recorder = getActiveRecorderDisplay().label;
      const stampedAt = formatLocalTimestamp().timestamp;
      const nextEntries = { ...entriesMap };
      let markedPresent = 0;
      let markedOff = 0;

      targetEmployees.forEach((emp) => {
        const existing = nextEntries[emp.employeeId];
        const scheduledShift = getScheduledShiftForEmployee(emp);

        if (scheduledShift === "off") {
          if (!existing) {
            nextEntries[emp.employeeId] = {
              status: "off",
              shift: "off",
              offType: DEFAULT_OFF_LABEL,
              checkedBy: recorder,
              updatedAt: stampedAt,
            };
            markedOff += 1;
          }
          return;
        }

        nextEntries[emp.employeeId] = {
          status: "present",
          shift: scheduledShift ?? existing?.shift,
          checkInTime: existing?.checkInTime || nowHm,
          note: existing?.status === "present" ? existing.note : undefined,
          checkedBy: recorder,
          updatedAt: stampedAt,
        };
        markedPresent += 1;
      });

      persistEntries(
        nextEntries,
        `เช็คชื่อมาทำงานทั้งกลุ่ม (${scopeLabel}) วันที่ ${selectedDate}: ${markedPresent} คน`
      );
      flashFeedback(
        `เช็คมาทำงาน ${markedPresent} คน${markedOff > 0 ? ` · ${DEFAULT_OFF_LABEL} ${markedOff} คน` : ""}`
      );
    },
    [entriesMap, getScheduledShiftForEmployee, persistEntries, selectedDate, flashFeedback]
  );

  // Sync scheduled "off" days from weekly shift schedule
  const handleSyncOffDaysFromSchedule = useCallback(() => {
    const recorder = getActiveRecorderDisplay().label;
    const stampedAt = formatLocalTimestamp().timestamp;
    const nextEntries = { ...entriesMap };
    let count = 0;

    visibleBaseEmployees.forEach((emp) => {
      const scheduledShift = getScheduledShiftForEmployee(emp);
      if (scheduledShift === "off" && !nextEntries[emp.employeeId]) {
        nextEntries[emp.employeeId] = {
          status: "off",
          shift: "off",
          offType: DEFAULT_OFF_LABEL,
          checkedBy: recorder,
          updatedAt: stampedAt,
        };
        count += 1;
      }
    });

    if (count === 0) {
      flashFeedback(`ไม่มีพนักงาน${DEFAULT_OFF_LABEL}เพิ่มเติมจากตารางกะสัปดาห์นี้`);
      return;
    }

    persistEntries(
      nextEntries,
      `ซิงก์${DEFAULT_OFF_LABEL}จากตารางกะวันที่ ${selectedDate} (${count} คน)`
    );
    flashFeedback(`อัปเดตสถานะ "${DEFAULT_OFF_LABEL}" ตามตารางกะแล้ว ${count} คน`);
  }, [
    entriesMap,
    visibleBaseEmployees,
    getScheduledShiftForEmployee,
    persistEntries,
    selectedDate,
    flashFeedback,
  ]);

  // Clear all attendance records for a section
  const handleClearSection = useCallback(
    (sectionName: string, sectionEmps: Employee[]) => {
      const nextEntries = { ...entriesMap };
      let removed = 0;
      sectionEmps.forEach((emp) => {
        if (nextEntries[emp.employeeId]) {
          delete nextEntries[emp.employeeId];
          removed += 1;
        }
      });
      if (removed === 0) {
        flashFeedback(`ส่วนงาน ${sectionName} ยังไม่มีรายการเช็คชื่อ`);
        return;
      }
      persistEntries(
        nextEntries,
        `ล้างข้อมูลเช็คชื่อส่วนงาน ${sectionName} วันที่ ${selectedDate} (${removed} คน)`
      );
      flashFeedback(`ล้างเช็คชื่อส่วนงาน ${sectionName} แล้ว ${removed} คน`);
    },
    [entriesMap, persistEntries, selectedDate, flashFeedback]
  );

  // Filtered employees & grouped by section
  const filteredGroups = useMemo<AttendanceSectionGroup[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, Employee[]>();

    visibleBaseEmployees.forEach((emp) => {
      const secName = (emp.department || "ไม่ระบุส่วนงาน").trim() || "ไม่ระบุส่วนงาน";
      if (sectionFilter !== "all" && secName !== sectionFilter) return;

      const empGrade = emp.employeeGrade?.trim().toUpperCase() || "";
      if (selectedGrades.length > 0) {
        const matchesGrade = selectedGrades.some((g) =>
          g === "unassigned" ? !empGrade : empGrade === g
        );
        if (!matchesGrade) return;
      }

      const entry = entriesMap[emp.employeeId];
      const scheduledShift = getScheduledShiftForEmployee(emp);

      if (shiftFilter !== "all") {
        if (scheduledShift !== shiftFilter) return;
      }

      if (statusFilter !== "all") {
        if (statusFilter === "unchecked") {
          if (entry) return;
        } else if (entry?.status !== statusFilter) {
          return;
        }
      }

      if (q) {
        const leaveNoticeText =
          entry?.status === "leave" ? getLeaveNoticeLabel(entry.leaveNoticeType) : "";
        const offText = entry?.status === "off" ? DEFAULT_OFF_LABEL : "";
        const hay = `${emp.employeeName} ${emp.employeeId} ${emp.employeeGrade || ""} ${secName} ${emp.jobPosition || ""} ${emp.role || ""} ${entry?.leaveType || ""} ${leaveNoticeText} ${offText} ${entry?.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return;
      }

      if (!map.has(secName)) map.set(secName, []);
      map.get(secName)!.push(emp);
    });

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, "th"))
      .map(([sectionName, emps]) => {
        const sorted = [...emps].sort(compareEmployeesByPosition);
        let presentCount = 0;
        let lateCount = 0;
        let leaveCount = 0;
        let absentCount = 0;
        let offCount = 0;
        let uncheckedCount = 0;

        sorted.forEach((emp) => {
          const st = entriesMap[emp.employeeId]?.status;
          if (st === "present") presentCount += 1;
          else if (st === "late") lateCount += 1;
          else if (st === "leave") leaveCount += 1;
          else if (st === "absent") absentCount += 1;
          else if (st === "off") offCount += 1;
          else uncheckedCount += 1;
        });

        return {
          sectionName,
          employees: sorted,
          presentCount,
          lateCount,
          leaveCount,
          absentCount,
          offCount,
          uncheckedCount,
        };
      });
  }, [
    visibleBaseEmployees,
    sectionFilter,
    selectedGrades,
    shiftFilter,
    statusFilter,
    searchQuery,
    entriesMap,
    getScheduledShiftForEmployee,
  ]);

  const flatFilteredEmployees = useMemo(
    () => filteredGroups.flatMap((g) => g.employees),
    [filteredGroups]
  );

  // KPI metrics (computed over all visibleBaseEmployees for the selected date)
  const kpi = useMemo(() => {
    let total = visibleBaseEmployees.length;
    let present = 0;
    let late = 0;
    let leave = 0;
    let absent = 0;
    let off = 0;
    let unchecked = 0;

    visibleBaseEmployees.forEach((emp) => {
      const st = entriesMap[emp.employeeId]?.status;
      if (st === "present") present += 1;
      else if (st === "late") late += 1;
      else if (st === "leave") leave += 1;
      else if (st === "absent") absent += 1;
      else if (st === "off") off += 1;
      else unchecked += 1;
    });

    const checked = total - unchecked;
    const workingExpected = Math.max(0, total - off);
    const attendanceRatePct =
      workingExpected > 0 ? Math.round(((present + late) / workingExpected) * 100) : 0;

    return {
      total,
      checked,
      present,
      late,
      leave,
      absent,
      off,
      unchecked,
      workingExpected,
      attendanceRatePct,
    };
  }, [visibleBaseEmployees, entriesMap]);

  const toggleSection = (sectionName: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionName]: !(prev[sectionName] ?? true),
    }));
  };

  const allExpanded = useMemo(
    () =>
      filteredGroups.length > 0 &&
      filteredGroups.every((g) => expandedSections[g.sectionName] ?? true),
    [filteredGroups, expandedSections]
  );

  const toggleExpandCollapseAll = () => {
    const nextVal = !allExpanded;
    const nextState: Record<string, boolean> = { ...expandedSections };
    filteredGroups.forEach((g) => {
      nextState[g.sectionName] = nextVal;
    });
    setExpandedSections(nextState);
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    sectionFilter !== "all" ||
    selectedGrades.length > 0 ||
    shiftFilter !== "all" ||
    statusFilter !== "all";

  // Export daily attendance report to Excel
  const handleExportExcel = () => {
    const rows: Record<string, string | number>[] = [];
    let seq = 1;
    filteredGroups.forEach((group) => {
      group.employees.forEach((emp) => {
        const entry = entriesMap[emp.employeeId];
        const scheduledShift = getScheduledShiftForEmployee(emp);
        const shiftText =
          scheduledShift === "day"
            ? "กะเช้า"
            : scheduledShift === "night"
            ? "กะดึก"
            : scheduledShift === "off"
            ? DEFAULT_OFF_LABEL
            : "-";

        rows.push({
          "ลำดับ": seq++,
          "วันที่": selectedDate,
          "ส่วนงาน": group.sectionName,
          "รหัสพนักงาน": emp.employeeId,
          "ระดับพนักงาน": emp.employeeGrade || "-",
          "ชื่อพนักงาน": emp.employeeName,
          "ตำแหน่ง": emp.jobPosition || emp.role || "-",
          "กะตามตาราง": shiftText,
          "สถานะเช็คชื่อ": getStatusFullThai(entry?.status),
          "ประเภทการลา": entry?.status === "leave" ? entry.leaveType || "ไม่ระบุประเภท" : "-",
          "ลักษณะการลา":
            entry?.status === "leave"
              ? getLeaveNoticeLabel(entry.leaveNoticeType) || "-"
              : "-",
          "เวลาเข้างาน": entry?.checkInTime || "-",
          "หมายเหตุ": entry?.note || "",
          "ผู้บันทึก": entry?.checkedBy || "",
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "DailyAttendance");
    XLSX.writeFile(workbook, `daily_attendance_${selectedDate}.xlsx`);
    flashFeedback(`ส่งออกไฟล์ daily_attendance_${selectedDate}.xlsx แล้ว`);
  };

  return (
    <div className="space-y-3">
      {/* Top Date Selector & Quick Actions Bar */}
      <div className={`${ATT_PANEL} px-3.5 py-2`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Date Navigation */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-[#f7f9fb] dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => addDaysToYmd(d, -1))}
                aria-label="วันก่อนหน้า"
                className="inline-flex h-[30px] cursor-pointer items-center gap-1 whitespace-nowrap px-2 !text-[11.5px] font-semibold !leading-none text-[#32363a] transition-colors hover:bg-white hover:text-[#075985] dark:text-slate-200 dark:hover:bg-[#152b4f] dark:hover:text-[#38bdf8]"
              >
                <ChevronLeft size={13} />
                <span>วันก่อน</span>
              </button>

              <div className="flex h-[30px] items-center gap-1.5 bg-white px-2.5 text-[11.5px] dark:bg-[#111e38]">
                <Calendar size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <span className="whitespace-nowrap font-bold text-[#1d2d3e] dark:text-slate-100">
                  {formattedDateHeader}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#5b6770] dark:text-slate-400">
                  {selectedDate}
                </span>
                {isViewingToday && (
                  <>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="whitespace-nowrap font-semibold text-[#107e3e] dark:text-emerald-400">
                      วันนี้
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedDate((d) => addDaysToYmd(d, 1))}
                aria-label="วันถัดไป"
                className="inline-flex h-[30px] cursor-pointer items-center gap-1 whitespace-nowrap px-2 !text-[11.5px] font-semibold !leading-none text-[#32363a] transition-colors hover:bg-white hover:text-[#075985] dark:text-slate-200 dark:hover:bg-[#152b4f] dark:hover:text-[#38bdf8]"
              >
                <span>วันถัดไป</span>
                <ChevronRight size={13} />
              </button>
            </div>

            {!isViewingToday && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayYmd)}
                className={ATT_BTN_SECONDARY}
              >
                กลับวันนี้
              </button>
            )}

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              aria-label="เลือกวันที่เช็คชื่อ"
              className={`${ATT_INPUT} !h-[30px] !px-2 dark:[color-scheme:dark]`}
            />
          </div>

          {/* Right: Bulk & Export Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={flatFilteredEmployees.length === 0}
              onClick={() =>
                handleBulkMarkPresent(
                  flatFilteredEmployees,
                  sectionFilter === "all" ? "ทั้งหมดที่แสดง" : sectionFilter
                )
              }
              className={ATT_BTN_PRIMARY}
              title="เช็คชื่อมาทำงานให้พนักงานทุกคนที่แสดงอยู่ (เว้นผู้ที่เป็นวันหยุดตามตารางกะ)"
            >
              <CheckCheck size={12} />
              <span>เช็คมาครบที่แสดง ({flatFilteredEmployees.length})</span>
            </button>

            <button
              type="button"
              onClick={handleSyncOffDaysFromSchedule}
              className={ATT_BTN_SECONDARY}
              title="ดึงรายชื่อพนักงานที่เป็นวันหยุดจากตารางกะทำงานของวันนี้"
            >
              <CalendarOff size={12} />
              <span>ดึงวันหยุดจากตารางกะ</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={flatFilteredEmployees.length === 0}
              className={ATT_BTN_EXCEL}
            >
              <FileSpreadsheet size={12} />
              <span>ส่งออก Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unified Compact KPI Strip */}
      <div className={ATT_PANEL}>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 dark:divide-[#1e3a5f]">
          <div className={ATT_KPI_CELL}>
            <div className={ATT_KPI_LABEL}>เช็คชื่อแล้ว / ทั้งหมด</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                {kpi.checked}/{kpi.total}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={ATT_KPI_CELL}>
            <div className={ATT_KPI_LABEL}>มาทำงาน</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
                {kpi.present.toLocaleString("en-US")}
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#6a6d70] dark:text-slate-400">
                ({kpi.attendanceRatePct}%)
              </span>
            </div>
          </div>

          <div className={ATT_KPI_CELL}>
            <div className={ATT_KPI_LABEL}>มาสาย</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#c66900] dark:text-amber-400">
                {kpi.late.toLocaleString("en-US")}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={ATT_KPI_CELL}>
            <div className={ATT_KPI_LABEL}>ลา</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                {kpi.leave.toLocaleString("en-US")}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={ATT_KPI_CELL}>
            <div className={ATT_KPI_LABEL}>ขาดงาน</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`font-mono text-[17px] font-bold leading-tight tabular-nums ${
                  kpi.absent > 0
                    ? "text-[#bb0000] dark:text-rose-400"
                    : "text-[#6a6d70] dark:text-slate-400"
                }`}
              >
                {kpi.absent.toLocaleString("en-US")}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={ATT_KPI_CELL}>
            <div className={ATT_KPI_LABEL}>วันหยุด / ยังไม่เช็ค</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#4a5568] dark:text-slate-200">
                {kpi.off}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">/</span>
              <span
                className={`font-mono text-[17px] font-bold leading-tight tabular-nums ${
                  kpi.unchecked > 0
                    ? "text-[#c66900] dark:text-amber-300"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                {kpi.unchecked}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#d9e0e5] bg-white px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {/* Search Input */}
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
              className={`${ATT_INPUT} w-full pl-8 pr-2.5`}
            />
          </div>

          {/* Section Dropdown */}
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            aria-label="กรองตามส่วนงาน"
            className={`${ATT_INPUT} cursor-pointer`}
          >
            <option value="all">ทุกส่วนงาน ({allSectionNames.length})</option>
            {allSectionNames.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

          {/* Employee Grade Multi-Select Dropdown (G0-G9) */}
          <div ref={gradeDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setIsGradeDropdownOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isGradeDropdownOpen}
              aria-label="กรองตามระดับพนักงาน (เลือกได้หลายรายการ)"
              className={`${ATT_INPUT} inline-flex min-w-[152px] cursor-pointer items-center justify-between gap-2 ${
                selectedGrades.length > 0
                  ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-[#38bdf8] dark:bg-[#152b4f] dark:text-[#38bdf8]"
                  : ""
              }`}
            >
              <span className="truncate whitespace-nowrap">{gradeTriggerLabel}</span>
              <span className="inline-flex items-center gap-1 shrink-0">
                {selectedGrades.length > 0 && (
                  <span className="inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-[3px] bg-[#087eaf] px-1 !text-[10px] font-bold !leading-none text-white dark:bg-[#38bdf8] dark:text-[#0c1930]">
                    {selectedGrades.length}
                  </span>
                )}
                <ChevronDown
                  size={13}
                  className={`text-slate-400 transition-transform duration-150 ${
                    isGradeDropdownOpen ? "rotate-180 text-[#087eaf] dark:text-[#38bdf8]" : ""
                  }`}
                />
              </span>
            </button>

            {isGradeDropdownOpen && (
              <div
                role="listbox"
                aria-multiselectable="true"
                aria-label="เลือกระดับพนักงาน"
                className="absolute left-0 top-full z-40 mt-1 w-[268px] rounded-[6px] border border-[#b9c9d2] bg-white shadow-[0_8px_20px_rgba(15,23,42,0.12)] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
              >
                <div className="flex items-center justify-between border-b border-[#e5ecf1] px-2.5 py-2 dark:border-[#1e3a5f]">
                  <span className="!text-[11px] font-bold !leading-none text-[#1d2d3e] dark:text-slate-200">
                    ระดับพนักงาน (เลือกหลายรายการ)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const allOptions: GradeFilterOption[] = [
                          ...EMPLOYEE_GRADES,
                          ...(gradeCounts.unassigned > 0 ? (["unassigned"] as const) : []),
                        ];
                        setSelectedGrades(allOptions);
                      }}
                      className="cursor-pointer !text-[11px] font-semibold !leading-none text-[#087eaf] hover:underline dark:text-[#38bdf8]"
                    >
                      เลือกทั้งหมด
                    </button>
                    {selectedGrades.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedGrades([])}
                        className="cursor-pointer !text-[11px] font-semibold !leading-none text-slate-500 hover:text-rose-600 hover:underline dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        ล้าง
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1 p-2">
                  {EMPLOYEE_GRADES.map((grade) => {
                    const checked = selectedGrades.includes(grade);
                    const count = gradeCounts[grade] || 0;
                    return (
                      <button
                        key={grade}
                        type="button"
                        role="option"
                        aria-selected={checked}
                        onClick={() => toggleGradeOption(grade)}
                        className={`flex cursor-pointer items-center justify-between rounded-[4px] border px-2 py-1.5 text-left transition-colors ${
                          checked
                            ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-[#38bdf8] dark:bg-[#152b4f] dark:text-[#38bdf8]"
                            : "border-transparent bg-slate-50/70 text-[#1d2d3e] hover:border-[#d9e0e5] hover:bg-slate-100 dark:bg-[#111e38]/70 dark:text-slate-200 dark:hover:border-[#1e3a5f] dark:hover:bg-[#152b4f]/60"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] border transition-colors ${
                              checked
                                ? "border-[#087eaf] bg-[#087eaf] text-white dark:border-[#38bdf8] dark:bg-[#38bdf8] dark:text-[#0c1930]"
                                : "border-[#b9c9d2] bg-white dark:border-[#334e73] dark:bg-[#0c1930]"
                            }`}
                          >
                            {checked && <Check size={10} strokeWidth={3} />}
                          </span>
                          <span className="!text-[11.5px] font-semibold !leading-none">
                            ระดับ {grade}
                          </span>
                        </span>
                        <span className="!text-[10.5px] font-semibold tabular-nums !leading-none text-slate-400 dark:text-slate-400">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {gradeCounts.unassigned > 0 && (
                  <div className="border-t border-[#e5ecf1] px-2 pt-1.5 pb-2 dark:border-[#1e3a5f]">
                    <button
                      type="button"
                      role="option"
                      aria-selected={selectedGrades.includes("unassigned")}
                      onClick={() => toggleGradeOption("unassigned")}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-[4px] border px-2 py-1.5 text-left transition-colors ${
                        selectedGrades.includes("unassigned")
                          ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-[#38bdf8] dark:bg-[#152b4f] dark:text-[#38bdf8]"
                          : "border-transparent bg-slate-50/70 text-[#1d2d3e] hover:border-[#d9e0e5] hover:bg-slate-100 dark:bg-[#111e38]/70 dark:text-slate-200 dark:hover:border-[#1e3a5f] dark:hover:bg-[#152b4f]/60"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] border transition-colors ${
                            selectedGrades.includes("unassigned")
                              ? "border-[#087eaf] bg-[#087eaf] text-white dark:border-[#38bdf8] dark:bg-[#38bdf8] dark:text-[#0c1930]"
                              : "border-[#b9c9d2] bg-white dark:border-[#334e73] dark:bg-[#0c1930]"
                          }`}
                        >
                          {selectedGrades.includes("unassigned") && (
                            <Check size={10} strokeWidth={3} />
                          )}
                        </span>
                        <span className="!text-[11.5px] font-semibold !leading-none">
                          ยังไม่ระบุระดับ
                        </span>
                      </span>
                      <span className="!text-[10.5px] font-semibold tabular-nums !leading-none text-slate-400 dark:text-slate-400">
                        {gradeCounts.unassigned}
                      </span>
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-[#e5ecf1] bg-[#f8fafc] px-2.5 py-1.5 dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                  <span className="!text-[10.5px] !leading-none text-slate-500 dark:text-slate-400">
                    {selectedGrades.length === 0
                      ? "แสดงทุกระดับ (G0–G9)"
                      : `เลือกแล้ว ${selectedGrades.length} ระดับ`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsGradeDropdownOpen(false)}
                    className="cursor-pointer rounded-[3px] bg-[#087eaf] px-2 py-1 !text-[10.5px] font-semibold !leading-none text-white hover:bg-[#075985]"
                  >
                    ตกลง
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Shift Filter */}
          <div
            role="group"
            aria-label="กรองตามกะทำงาน"
            className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
          >
            {(
              [
                { id: "all", label: "ทุกกะ" },
                { id: "day", label: "กะเช้า" },
                { id: "night", label: "กะดึก" },
                { id: "off", label: "หยุด" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setShiftFilter(opt.id)}
                className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                  shiftFilter === opt.id
                    ? "bg-[#087eaf] text-white"
                    : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          <div
            role="group"
            aria-label="กรองตามสถานะเช็คชื่อ"
            className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
          >
            {(
              [
                { id: "all", label: "ทั้งหมด" },
                { id: "present", label: "มา" },
                { id: "late", label: "สาย" },
                { id: "leave", label: "ลา" },
                { id: "absent", label: "ขาด" },
                { id: "off", label: "หยุด" },
                { id: "unchecked", label: "ยังไม่เช็ค" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                  statusFilter === opt.id
                    ? "bg-[#087eaf] text-white"
                    : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSectionFilter("all");
                setSelectedGrades([]);
                setIsGradeDropdownOpen(false);
                setShiftFilter("all");
                setStatusFilter("all");
              }}
              className={ATT_BTN_SECONDARY}
            >
              <RotateCcw size={11} />
              <span>ล้างตัวกรอง</span>
            </button>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {inactiveCount > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap pr-1 text-[11.5px] font-medium text-[#4a5568] dark:text-slate-300">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 accent-[#087eaf]"
              />
              <span>ผู้พ้นสภาพ ({inactiveCount})</span>
            </label>
          )}

          {filteredGroups.length > 0 && (
            <button
              type="button"
              onClick={toggleExpandCollapseAll}
              className={ATT_BTN_SECONDARY}
            >
              {allExpanded ? "ย่อทุกส่วนงาน" : "ขยายทุกส่วนงาน"}
            </button>
          )}
        </div>
      </div>

      {/* Main Daily Attendance Table Grouped by Section */}
      <div className={ATT_PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="flex items-center gap-1.5">
            <ClipboardCheck size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
            <h2 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              เช็คชื่อพนักงานประจำวันแยกตามส่วนงาน
            </h2>
            <span className="font-mono text-[11px] font-medium tabular-nums text-[#5b6770] dark:text-slate-400">
              ({flatFilteredEmployees.length} คน)
            </span>
          </div>

          <div className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
            {isLoadingDate ? (
              <span>กำลังโหลดข้อมูลเช็คชื่อ...</span>
            ) : statusFeedback ? (
              <span className="font-semibold text-[#107e3e] dark:text-emerald-400">
                {statusFeedback}
              </span>
            ) : (
              <span>
                คลิกสถานะ มา / สาย / ลา / ขาด / หยุด เพื่อบันทึกทันที · คลิกซ้ำเพื่อล้างสถานะ
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                <th className="w-[48px] whitespace-nowrap !px-3 !py-1.5">รูป</th>
                <th className="min-w-[180px] whitespace-nowrap !px-2.5 !py-1.5">
                  ชื่อพนักงาน / รหัส
                </th>
                <th className="w-[116px] whitespace-nowrap !px-2.5 !py-1.5">กะตามตาราง</th>
                <th className="w-[248px] whitespace-nowrap !px-2.5 !py-1.5 text-center">
                  สถานะเช็คชื่อ
                </th>
                <th className="min-w-[160px] whitespace-nowrap !px-3 !py-1.5">
                  หมายเหตุเพิ่มเติม
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {filteredGroups.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="!px-4 !py-8 text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                  >
                    {employees.length === 0
                      ? "ยังไม่มีรายชื่อพนักงานในระบบ กรุณาเพิ่มพนักงานในแท็บ ทะเบียนพนักงาน & สิทธิ์ส่วนงาน ก่อน"
                      : "ไม่พบพนักงานที่ตรงกับเงื่อนไขการค้นหา"}
                  </td>
                </tr>
              ) : (
                filteredGroups.map((group) => {
                  const isExpanded = expandedSections[group.sectionName] ?? true;
                  return (
                    <React.Fragment key={group.sectionName}>
                      {/* Section Group Header Row */}
                      <tr className="bg-[#f5f8fa] dark:bg-[#0d1a33]">
                        <td colSpan={5} className="!px-3 !py-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => toggleSection(group.sectionName)}
                              className="inline-flex cursor-pointer items-center gap-1.5 text-left text-[12px] font-bold text-[#1d2d3e] transition hover:text-[#087eaf] dark:text-slate-100 dark:hover:text-[#38bdf8]"
                            >
                              {isExpanded ? (
                                <ChevronDown size={14} className="shrink-0 text-slate-500" />
                              ) : (
                                <ChevronRight size={14} className="shrink-0 text-slate-500" />
                              )}
                              <span className="text-[12.5px] font-bold">
                                {group.sectionName}
                              </span>
                              <span className="font-mono text-[11px] font-medium tabular-nums text-[#6a6d70] dark:text-slate-400">
                                {group.employees.length} คน · มา {group.presentCount}
                                {group.lateCount > 0 ? ` · สาย ${group.lateCount}` : ""}
                                {group.leaveCount > 0 ? ` · ลา ${group.leaveCount}` : ""}
                                {group.absentCount > 0 ? ` · ขาด ${group.absentCount}` : ""}
                                {group.offCount > 0 ? ` · หยุด ${group.offCount}` : ""}
                                {group.uncheckedCount > 0
                                  ? ` · ยังไม่เช็ค ${group.uncheckedCount}`
                                  : ""}
                              </span>
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleBulkMarkPresent(group.employees, group.sectionName)
                                }
                                title="เช็คมาทำงานทั้งส่วนงาน (เว้นวันหยุดตามตารางกะ)"
                                className="inline-flex h-[24px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold !leading-none text-[#107e3e] transition hover:border-[#107e3e] hover:bg-[#f0fdf4] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                              >
                                <CheckCheck size={11} />
                                <span>มาทั้งส่วน</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleClearSection(group.sectionName, group.employees)
                                }
                                title="ล้างข้อมูลเช็คชื่อของส่วนงานนี้"
                                className="inline-flex h-[24px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-[4px] border border-[#fca5a5] bg-white px-2 !text-[11px] font-semibold !leading-none text-[#b91c1c] transition hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#111e38] dark:text-rose-300 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 size={11} />
                                <span>ล้างส่วนนี้</span>
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>

                      {/* Employee Attendance Rows */}
                      {isExpanded &&
                        group.employees.map((emp) => {
                          const showPhoto =
                            Boolean(emp.photoUrl) && !brokenPhotoIds[emp.employeeId];
                          const entry = entriesMap[emp.employeeId];
                          const scheduledShift = getScheduledShiftForEmployee(emp);
                          const draftNote =
                            emp.employeeId in noteDrafts
                              ? noteDrafts[emp.employeeId]
                              : entry?.note || "";

                          return (
                            <tr
                              key={emp.id || emp.employeeId}
                              className="transition-colors hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                            >
                              {/* Col 1: Photo */}
                              <td className="align-top !px-3 !py-1.5">
                                {showPhoto ? (
                                  <img
                                    src={emp.photoUrl}
                                    alt={emp.employeeName}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenPhotoIds((prev) => ({
                                        ...prev,
                                        [emp.employeeId]: true,
                                      }))
                                    }
                                    className="h-8 w-8 rounded-full border border-[#d9e0e5] object-cover dark:border-[#2a4570]"
                                  />
                                ) : (
                                  <div
                                    aria-label={emp.employeeName}
                                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#2a4570] dark:bg-[#162749] dark:text-slate-200"
                                  >
                                    {getEmployeeInitials(emp.employeeName)}
                                  </div>
                                )}
                              </td>

                              {/* Col 2: Name + ID + Role */}
                              <td className="align-top !px-2.5 !py-1.5">
                                <div className="flex min-h-[32px] flex-col justify-center">
                                  <div className="text-[12px] font-semibold leading-tight text-[#1d2d3e] dark:text-slate-100">
                                    {emp.employeeName}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                                    <span className="font-mono tabular-nums">
                                      {emp.employeeId}
                                    </span>
                                    {emp.employeeGrade && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                                          {emp.employeeGrade}
                                        </span>
                                      </>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate max-w-[140px]">
                                      {emp.jobPosition || emp.role}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              {/* Col 3: Scheduled Shift (Unboxed Semantic Text) */}
                              <td className="align-top !px-2.5 !py-1.5 whitespace-nowrap">
                                <div className="flex h-[32px] items-center">
                                  {scheduledShift === "day" ? (
                                    <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-amber-700 dark:text-amber-300">
                                      <Sun size={12} className="shrink-0" />
                                      <span>กะเช้า</span>
                                    </span>
                                  ) : scheduledShift === "night" ? (
                                    <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-indigo-700 dark:text-indigo-300">
                                      <Moon size={12} className="shrink-0" />
                                      <span>กะดึก</span>
                                    </span>
                                  ) : scheduledShift === "off" ? (
                                    <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                                      {DEFAULT_OFF_LABEL}
                                    </span>
                                  ) : (
                                    <span className="text-[11.5px] text-slate-400 dark:text-slate-500">
                                      —
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Col 4: 5-Way Compact Divided Status Selector */}
                              <td className="align-top !px-2.5 !py-1.5 text-center">
                                <div className="flex h-[32px] items-center justify-center">
                                  <div
                                    role="radiogroup"
                                    aria-label={`สถานะเช็คชื่อของ ${emp.employeeName}`}
                                    className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
                                  >
                                    {STATUS_OPTIONS.map((opt) => {
                                      const active = entry?.status === opt.id;
                                      return (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          role="radio"
                                          aria-checked={active}
                                          title={
                                            opt.id === "leave"
                                              ? active && entry?.leaveType
                                                ? `ลา: ${entry.leaveType}${
                                                    entry.leaveNoticeType
                                                      ? ` (${getLeaveNoticeLabel(entry.leaveNoticeType)})`
                                                      : ""
                                                  } — คลิกเพื่อแก้ไข`
                                                : "คลิกเพื่อเลือกประเภทและลักษณะการลา"
                                              : opt.fullLabel
                                          }
                                          onClick={() => handleSetStatus(emp, opt.id)}
                                          className={`inline-flex h-[26px] min-w-[42px] cursor-pointer items-center justify-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                                            active ? opt.activeClass : opt.hoverClass
                                          }`}
                                        >
                                          {opt.shortLabel}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                                {entry?.status === "leave" && (
                                  <div className="mt-0.5 flex justify-center">
                                    <button
                                      type="button"
                                      onClick={() => openLeavePickerForEmployee(emp)}
                                      className="inline-flex cursor-pointer items-center gap-1 text-[10.5px] font-semibold leading-tight text-[#075985] hover:underline dark:text-[#7dd3fc]"
                                    >
                                      <span>{entry.leaveType || "เลือกประเภทลา"}</span>
                                      {entry.leaveNoticeType && (
                                        <>
                                          <span aria-hidden="true" className="opacity-50">
                                            ·
                                          </span>
                                          <span
                                            className={
                                              entry.leaveNoticeType === "emergency"
                                                ? "font-bold text-[#bb0000] dark:text-rose-300"
                                                : "font-semibold text-[#087eaf] dark:text-sky-300"
                                            }
                                          >
                                            {getLeaveNoticeLabel(entry.leaveNoticeType)}
                                          </span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                )}
                                {entry?.status === "off" && (
                                  <div className="mt-0.5 text-[10.5px] font-medium leading-tight text-[#5b6770] dark:text-slate-400">
                                    {DEFAULT_OFF_LABEL}
                                  </div>
                                )}
                              </td>

                              {/* Col 5: Note / Remark (always aligned on the same horizontal line as Status buttons) */}
                              <td className="align-top !px-3 !py-1.5">
                                <div className="flex h-[32px] items-center">
                                  <input
                                    type="text"
                                    value={draftNote}
                                    onChange={(e) =>
                                      setNoteDrafts((prev) => ({
                                        ...prev,
                                        [emp.employeeId]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => handleCommitNote(emp)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    placeholder="ระบุหมายเหตุ..."
                                    aria-label={`หมายเหตุของ ${emp.employeeName}`}
                                    className="h-[28px] w-full min-w-[140px] rounded-[4px] border border-[#d9e0e5] bg-white px-2 !text-[11.5px] font-normal !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#b9c9d2] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:focus:border-[#38bdf8]"
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Leave Type Picker Modal */}
      {leavePickerEmployee && (() => {
        const currentEntry = entriesMap[leavePickerEmployee.employeeId];
        const currentLeaveType =
          currentEntry?.status === "leave" ? currentEntry.leaveType : undefined;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-type-modal-title"
            onClick={() => setLeavePickerEmployee(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] overflow-hidden rounded-[6px] border border-[#b9c9d2] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#111e38]"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                <div className="min-w-0">
                  <h3
                    id="leave-type-modal-title"
                    className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100"
                  >
                    เลือกประเภทการลา
                  </h3>
                  <div className="mt-0.5 truncate text-[11px] text-[#5b6770] dark:text-slate-400">
                    <span className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                      {leavePickerEmployee.employeeName}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      {leavePickerEmployee.employeeId}
                    </span>
                    {leavePickerEmployee.department ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{leavePickerEmployee.department}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setLeavePickerEmployee(null)}
                  aria-label="ปิดหน้าต่างเลือกประเภทการลา"
                  className="inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-transparent text-[#5b6770] transition-colors hover:border-[#b9c9d2] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:border-[#1e3a5f] dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Leave Notice Type + Leave Type Options */}
              <div className="space-y-3 p-3.5">
                {/* Step 1: Leave Notice Type (Advance vs Emergency) */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-[#4a5568] dark:text-slate-300">
                    ลักษณะการลา
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="เลือกลักษณะการลา"
                    className="grid grid-cols-2 gap-1.5"
                  >
                    {(
                      [
                        {
                          id: "advance" as const,
                          label: "ลาล่วงหน้า",
                          sub: "แจ้งล่วงหน้าตามกำหนด",
                          activeClass:
                            "border-[#087eaf] bg-[#087eaf] text-white",
                          inactiveClass:
                            "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]",
                        },
                        {
                          id: "emergency" as const,
                          label: "ลาฉุกเฉิน",
                          sub: "แจ้งกะทันหัน / เร่งด่วน",
                          activeClass:
                            "border-[#bb0000] bg-[#bb0000] text-white",
                          inactiveClass:
                            "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#bb0000] hover:bg-rose-50 dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-rose-400 dark:hover:bg-rose-950/40",
                        },
                      ]
                    ).map((noticeOpt) => {
                      const active = selectedLeaveNoticeType === noticeOpt.id;
                      return (
                        <button
                          key={noticeOpt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSelectedLeaveNoticeType(noticeOpt.id)}
                          className={`flex cursor-pointer flex-col items-start justify-center rounded-[4px] border px-2.5 py-1.5 text-left transition-colors ${
                            active ? noticeOpt.activeClass : noticeOpt.inactiveClass
                          }`}
                        >
                          <span className="text-[12px] font-bold leading-tight">
                            {noticeOpt.label}
                          </span>
                          <span
                            className={`mt-0.5 text-[10.5px] leading-tight ${
                              active
                                ? "text-white/85"
                                : "text-[#6a6d70] dark:text-slate-400"
                            }`}
                          >
                            {noticeOpt.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Leave Type Options Grid */}
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-[#4a5568] dark:text-slate-300">
                    ประเภทการลา (คลิกเพื่อบันทึกทันที)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {allLeaveTypes.map((leaveType) => {
                      const isSelected = currentLeaveType === leaveType;
                      const isCustom = !DEFAULT_LEAVE_TYPES.includes(leaveType);

                      return (
                        <div
                          key={leaveType}
                          className={`flex items-stretch overflow-hidden rounded-[4px] border transition-colors ${
                            isSelected
                              ? "border-[#087eaf] bg-[#087eaf] text-white"
                              : "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectLeaveType(
                                leavePickerEmployee,
                                leaveType,
                                selectedLeaveNoticeType
                              )
                            }
                            className="flex h-[32px] flex-1 cursor-pointer items-center justify-between px-2.5 text-left !text-[12px] font-semibold !leading-tight"
                          >
                            <span className="truncate">{leaveType}</span>
                          </button>
                          {isCustom && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomLeaveType(leaveType)}
                              title={`ลบประเภท "${leaveType}"`}
                              aria-label={`ลบประเภทการลา ${leaveType}`}
                              className={`inline-flex h-[32px] w-[26px] shrink-0 cursor-pointer items-center justify-center border-l transition-colors ${
                                isSelected
                                  ? "border-white/25 text-white/80 hover:bg-[#075985] hover:text-white"
                                  : "border-[#d9e0e5] text-slate-400 hover:bg-rose-50 hover:text-[#bb0000] dark:border-[#1e3a5f] dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                              }`}
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Add New Custom Leave Type */}
                <div className="border-t border-[#e5eaee] pt-3 dark:border-[#1e3a5f]">
                  <label
                    htmlFor="custom-leave-type-input"
                    className="mb-1.5 block text-[11px] font-semibold text-[#4a5568] dark:text-slate-300"
                  >
                    เพิ่มประเภทการลาใหม่ (กรณีไม่อยู่ในรายการด้านบน)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="custom-leave-type-input"
                      type="text"
                      value={newLeaveTypeInput}
                      onChange={(e) => setNewLeaveTypeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddCustomLeaveType();
                        }
                      }}
                      maxLength={80}
                      placeholder="เช่น ลาฌาปนกิจ, ลารับปริญญา, ลาฝึกอบรม..."
                      className={`${ATT_INPUT} flex-1`}
                    />
                    <button
                      type="button"
                      disabled={
                        !newLeaveTypeInput.trim() || isSavingCustomLeaveType
                      }
                      onClick={handleAddCustomLeaveType}
                      className={`${ATT_BTN_PRIMARY} !h-[32px]`}
                    >
                      <Plus size={12} />
                      <span>เพิ่มและเลือก</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                <div>
                  {currentEntry?.status === "leave" && (
                    <button
                      type="button"
                      onClick={() => handleClearLeaveStatus(leavePickerEmployee)}
                      className="inline-flex h-[28px] cursor-pointer items-center gap-1 rounded-[4px] border border-[#fca5a5] bg-white px-2.5 !text-[11px] font-semibold !leading-none text-[#b91c1c] transition-colors hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#111e38] dark:text-rose-300 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 size={11} />
                      <span>ล้างสถานะลา</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {currentLeaveType && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectLeaveType(
                          leavePickerEmployee,
                          currentLeaveType,
                          selectedLeaveNoticeType
                        )
                      }
                      className={`${ATT_BTN_PRIMARY} !h-[28px]`}
                    >
                      บันทึก ({getLeaveNoticeLabel(selectedLeaveNoticeType)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLeavePickerEmployee(null)}
                    className={`${ATT_BTN_SECONDARY} !h-[28px]`}
                  >
                    ปิด
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
