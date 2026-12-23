/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  Calendar,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileSpreadsheet,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { Employee } from "../types/officer";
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
  PrimaryShift,
  WEEK_DAY_META,
  WeeklyShiftScheduleDoc,
} from "../services/weeklyShiftScheduleService";
import {
  DailyAttendanceDoc,
  DEFAULT_OFF_LABEL,
  EmployeeDailyAttendanceEntry,
  formatThaiDateHeader,
  getLeaveNoticeLabel,
  loadCachedDailyAttendance,
  subscribeDailyAttendance,
} from "../services/dailyAttendanceService";
import {
  calculateOtHours,
  DailyOtPlanDoc,
  EmployeeDailyOtPlanEntry,
  fetchDailyOtPlan,
  getDefaultOtTimes,
  getSundayOtBreakdown,
  isSundayYmd,
  loadCachedDailyOtPlan,
  loadCachedOtTaskPresets,
  OtTaskPresetsDoc,
  saveDailyOtPlan,
  saveOtTaskPresets,
  subscribeDailyOtPlan,
  subscribeOtTaskPresets,
} from "../services/dailyOtPlanService";

interface DailyOtPlanViewProps {
  employees: Employee[];
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

// ============================================================================
// SAP Fiori Horizon Compact Tokens (Harmonized with DailyAttendanceView)
// ============================================================================
const OT_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const OT_INPUT =
  "h-[32px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const OT_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const OT_BTN_PRIMARY = `${OT_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const OT_BTN_SECONDARY = `${OT_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const OT_BTN_EXCEL = `${OT_BTN_BASE} border-[#b9c9d2] bg-white text-[#107e3e] hover:border-[#107e3e] hover:bg-[#f0fdf4] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40`;
const OT_KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5 sm:py-2.5";
const OT_KPI_LABEL =
  "truncate text-[11px] font-semibold leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";

function getDayKeyForYmd(dateYmd: string): DayKey {
  const d = parseLocalYmd(dateYmd);
  const jsDay = d.getDay();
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

function formatHours(hours: number): string {
  if (!hours || hours <= 0) return "0.0";
  return Number.isInteger(hours) ? `${hours}.0` : hours.toFixed(2).replace(/0$/, "");
}

function getAttendanceSyncInfo(attEntry?: EmployeeDailyAttendanceEntry): {
  blocked: boolean;
  shortStatusLabel: string;
  remarkText: string;
} {
  if (!attEntry) {
    return { blocked: false, shortStatusLabel: "", remarkText: "" };
  }
  const extraNote = (attEntry.note || "").trim();

  if (attEntry.status === "leave") {
    const leaveLabel = attEntry.leaveType?.trim() || "ลา";
    const noticeLabel = getLeaveNoticeLabel(attEntry.leaveNoticeType);
    const base = noticeLabel ? `${leaveLabel} (${noticeLabel})` : leaveLabel;
    return {
      blocked: true,
      shortStatusLabel: base,
      remarkText: extraNote ? `${base} — ${extraNote}` : base,
    };
  }

  if (attEntry.status === "off") {
    const base = attEntry.offType?.trim() || DEFAULT_OFF_LABEL;
    return {
      blocked: true,
      shortStatusLabel: base,
      remarkText: extraNote ? `${base} — ${extraNote}` : base,
    };
  }

  return {
    blocked: false,
    shortStatusLabel: "",
    remarkText: extraNote,
  };
}

function getAttendanceStatusExportText(attEntry?: EmployeeDailyAttendanceEntry): string {
  if (!attEntry) return "ยังไม่เช็ค";
  switch (attEntry.status) {
    case "present":
      return "มาทำงาน";
    case "late":
      return "มาสาย";
    case "leave": {
      const leaveLabel = attEntry.leaveType?.trim() || "ลา";
      const noticeLabel = getLeaveNoticeLabel(attEntry.leaveNoticeType);
      return noticeLabel ? `${leaveLabel} (${noticeLabel})` : leaveLabel;
    }
    case "absent":
      return "ขาดงาน";
    case "off":
      return attEntry.offType?.trim() || DEFAULT_OFF_LABEL;
    default:
      return "ยังไม่เช็ค";
  }
}

interface OtSectionGroup {
  sectionName: string;
  employees: Employee[];
  plannedCount: number;
  dayOtCount: number;
  nightOtCount: number;
  totalHours: number;
}

export function DailyOtPlanView({
  employees,
  onLogTransaction,
}: DailyOtPlanViewProps) {
  const todayYmd = useMemo(() => formatLocalYmd(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);

  const [otPlanDoc, setOtPlanDoc] = useState<DailyOtPlanDoc | null>(() =>
    loadCachedDailyOtPlan(todayYmd)
  );
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyShiftScheduleDoc | null>(() =>
    loadCachedWeeklyShiftSchedule(getWeekStartYmd(todayYmd))
  );
  const [attendanceDoc, setAttendanceDoc] = useState<DailyAttendanceDoc | null>(() =>
    loadCachedDailyAttendance(todayYmd)
  );
  const [isLoadingDate, setIsLoadingDate] = useState<boolean>(false);
  const [isCopyingPrev, setIsCopyingPrev] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sectionFilter, setSectionFilter] = useState<string>("all");
  const [shiftFilter, setShiftFilter] = useState<"all" | DailyShiftValue>("all");
  const [planFilter, setPlanFilter] = useState<"all" | "planned" | "unplanned">("all");
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});

  // Local draft map for task/note inputs
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // Reusable OT task presets + per-employee latest assigned task memory
  const [taskPresets, setTaskPresets] = useState<OtTaskPresetsDoc>(() =>
    loadCachedOtTaskPresets()
  );
  const [taskPickerEmployee, setTaskPickerEmployee] = useState<Employee | null>(null);
  const [newTaskTopicInput, setNewTaskTopicInput] = useState<string>("");
  const [isSavingTaskPreset, setIsSavingTaskPreset] = useState<boolean>(false);

  const savedTasks = taskPresets.savedTasks;
  const lastTaskByEmployee = taskPresets.lastTaskByEmployee;

  const flashFeedback = useCallback((msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  // Debounced cloud-save refs to coalesce rapid OT plan toggles into a single Firestore write
  const pendingSaveRef = useRef<{
    doc: DailyOtPlanDoc;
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
      await saveDailyOtPlan(pending.doc);
      if (pending.activities.length > 0) {
        const summary =
          pending.activities.length === 1
            ? pending.activities[0]
            : `อัปเดตแผน OT ${pending.activities.length} รายการ (${pending.doc.dateYmd})`;
        onLogTransaction?.(summary, `OT-${pending.doc.dateYmd}`, "Planned");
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

  // Subscribe to selected date's OT Plan document
  useEffect(() => {
    // Flush edits for the previous date before switching
    if (pendingSaveRef.current && pendingSaveRef.current.doc.dateYmd !== selectedDate) {
      void flushPendingSave();
    }

    const cached = loadCachedDailyOtPlan(selectedDate);
    setOtPlanDoc(cached);
    setNoteDrafts({});
    setIsLoadingDate(true);

    const unsubscribe = subscribeDailyOtPlan(
      selectedDate,
      (cloudDoc) => {
        setIsLoadingDate(false);
        // Avoid clobbering locally queued debounced edits for this same date
        if (pendingSaveRef.current?.doc.dateYmd === selectedDate) {
          return;
        }
        setOtPlanDoc(cloudDoc);
      },
      () => {
        setIsLoadingDate(false);
      }
    );

    return () => unsubscribe();
  }, [selectedDate, flushPendingSave]);

  // Fetch weekly shift schedule (once per week change) for automatic shift & default OT hours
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

  // Subscribe to daily attendance in real time so leave/off updates sync immediately into Plan OT
  useEffect(() => {
    setAttendanceDoc(loadCachedDailyAttendance(selectedDate));
    const unsubscribe = subscribeDailyAttendance(selectedDate, (cloudDoc) => {
      setAttendanceDoc(cloudDoc);
    });
    return () => unsubscribe();
  }, [selectedDate]);

  // Subscribe to shared OT task presets & per-employee last assigned task memory
  useEffect(() => {
    const unsubscribe = subscribeOtTaskPresets((cloudPresets) => {
      setTaskPresets(cloudPresets);
    });
    return () => unsubscribe();
  }, []);

  // Close task picker modal on Escape key
  useEffect(() => {
    if (!taskPickerEmployee) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTaskPickerEmployee(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [taskPickerEmployee]);

  const dayKey = useMemo(() => getDayKeyForYmd(selectedDate), [selectedDate]);
  const isSunday = useMemo(() => isSundayYmd(selectedDate), [selectedDate]);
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

  // Resolve employee's scheduled shift for the selected date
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

  // Resolve primary OT shift ("day" or "night") used for default OT start/end time
  const getEffectiveOtShift = useCallback(
    (emp: Employee, existing?: EmployeeDailyOtPlanEntry): PrimaryShift => {
      if (existing?.shift === "day" || existing?.shift === "night") {
        return existing.shift;
      }
      const scheduled = getScheduledShiftForEmployee(emp);
      if (scheduled === "night") return "night";
      if (scheduled === "day") return "day";
      return emp.workShift === "night" ? "night" : "day";
    },
    [getScheduledShiftForEmployee]
  );

  const entriesMap = useMemo(() => otPlanDoc?.entries ?? {}, [otPlanDoc]);
  const attendanceEntries = useMemo(() => attendanceDoc?.entries ?? {}, [attendanceDoc]);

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
      nextEntries: Record<string, EmployeeDailyOtPlanEntry>,
      logActivity?: string
    ) => {
      const recorder = getActiveRecorderDisplay().label;
      const nextDoc: DailyOtPlanDoc = {
        id: selectedDate,
        dateYmd: selectedDate,
        entries: nextEntries,
        updatedAt: new Date().toISOString(),
        updatedBy: recorder,
      };
      setOtPlanDoc(nextDoc);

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

  // Toggle OT ON/OFF for a single employee (auto-applying shift default 17:30-20:30 or 05:30-08:30)
  const handleToggleOt = useCallback(
    (emp: Employee, enable: boolean) => {
      const attSync = getAttendanceSyncInfo(attendanceEntries[emp.employeeId]);
      if (enable && attSync.blocked) {
        flashFeedback(
          `ไม่สามารถวางแผน OT ให้ ${emp.employeeName} ได้ (${attSync.shortStatusLabel})`
        );
        return;
      }

      const current = entriesMap[emp.employeeId];
      const nextEntries = { ...entriesMap };

      if (!enable) {
        setNoteDrafts((prev) => {
          if (!(emp.employeeId in prev)) return prev;
          const copy = { ...prev };
          delete copy[emp.employeeId];
          return copy;
        });
        if (!current) return;
        delete nextEntries[emp.employeeId];
        persistEntries(nextEntries);
        flashFeedback(`ยกเลิกแผน OT ของ ${emp.employeeName} แล้ว`);
        return;
      }

      const otShift = getEffectiveOtShift(emp, current);
      const defaults = getDefaultOtTimes(otShift, selectedDate);
      const startTime = current?.startTime || defaults.startTime;
      const endTime = current?.endTime || defaults.endTime;
      const hours = calculateOtHours(startTime, endTime, selectedDate);
      const resolvedTask =
        noteDrafts[emp.employeeId] ??
        current?.taskOrNote ??
        lastTaskByEmployee[emp.employeeId] ??
        undefined;

      nextEntries[emp.employeeId] = {
        otEnabled: true,
        shift: otShift,
        startTime,
        endTime,
        hours,
        taskOrNote: resolvedTask ? resolvedTask.trim().slice(0, 200) : undefined,
        plannedBy: getActiveRecorderDisplay().label,
        updatedAt: formatLocalTimestamp().timestamp,
      };

      const shiftLabel = otShift === "night" ? "กะดึก" : "กะเช้า";
      persistEntries(
        nextEntries,
        `วางแผน OT ${emp.employeeName} (${selectedDate} · ${shiftLabel} ${startTime}-${endTime})`
      );
      flashFeedback(
        `วางแผน OT ให้ ${emp.employeeName} (${startTime}–${endTime} น. · ${formatHours(hours)} ชม.)`
      );
    },
    [
      attendanceEntries,
      entriesMap,
      getEffectiveOtShift,
      lastTaskByEmployee,
      noteDrafts,
      persistEntries,
      selectedDate,
      flashFeedback,
    ]
  );

  // Switch OT shift (day <-> night) and reset to that shift's default window
  const handleSwitchOtShift = useCallback(
    (emp: Employee, nextShift: PrimaryShift) => {
      const current = entriesMap[emp.employeeId];
      if (!current?.otEnabled) return;
      if (current.shift === nextShift) return;

      const defaults = getDefaultOtTimes(nextShift, selectedDate);
      const hours = calculateOtHours(defaults.startTime, defaults.endTime, selectedDate);

      const nextEntries: Record<string, EmployeeDailyOtPlanEntry> = {
        ...entriesMap,
        [emp.employeeId]: {
          ...current,
          shift: nextShift,
          startTime: defaults.startTime,
          endTime: defaults.endTime,
          hours,
          plannedBy: getActiveRecorderDisplay().label,
          updatedAt: formatLocalTimestamp().timestamp,
        },
      };

      persistEntries(nextEntries);
      flashFeedback(
        `ปรับช่วงเวลา OT ของ ${emp.employeeName} เป็น${
          nextShift === "night"
            ? `กะดึก (${defaults.startTime}–${defaults.endTime})`
            : `กะเช้า (${defaults.startTime}–${defaults.endTime})`
        }`
      );
    },
    [entriesMap, persistEntries, selectedDate, flashFeedback]
  );

  // Update OT start or end time
  const handleChangeOtTime = useCallback(
    (emp: Employee, field: "startTime" | "endTime", value: string) => {
      if (!value) return;
      const current = entriesMap[emp.employeeId];
      const otShift = getEffectiveOtShift(emp, current);
      const defaults = getDefaultOtTimes(otShift, selectedDate);
      const startTime =
        field === "startTime" ? value : current?.startTime || defaults.startTime;
      const endTime =
        field === "endTime" ? value : current?.endTime || defaults.endTime;
      const hours = calculateOtHours(startTime, endTime, selectedDate);

      const nextEntries: Record<string, EmployeeDailyOtPlanEntry> = {
        ...entriesMap,
        [emp.employeeId]: {
          otEnabled: true,
          shift: otShift,
          startTime,
          endTime,
          hours,
          taskOrNote: noteDrafts[emp.employeeId] ?? current?.taskOrNote,
          plannedBy: getActiveRecorderDisplay().label,
          updatedAt: formatLocalTimestamp().timestamp,
        },
      };
      persistEntries(nextEntries);
    },
    [entriesMap, getEffectiveOtShift, noteDrafts, persistEntries, selectedDate]
  );

  // Reset an employee's OT time back to their shift default
  const handleResetOtTimeToDefault = useCallback(
    (emp: Employee) => {
      const current = entriesMap[emp.employeeId];
      if (!current?.otEnabled) return;
      const defaults = getDefaultOtTimes(current.shift, selectedDate);
      const hours = calculateOtHours(defaults.startTime, defaults.endTime, selectedDate);

      const nextEntries: Record<string, EmployeeDailyOtPlanEntry> = {
        ...entriesMap,
        [emp.employeeId]: {
          ...current,
          startTime: defaults.startTime,
          endTime: defaults.endTime,
          hours,
          plannedBy: getActiveRecorderDisplay().label,
          updatedAt: formatLocalTimestamp().timestamp,
        },
      };
      persistEntries(nextEntries);
      flashFeedback(
        `คืนค่าเวลา OT เริ่มต้น (${defaults.startTime}–${defaults.endTime}) ให้ ${emp.employeeName}`
      );
    },
    [entriesMap, persistEntries, selectedDate, flashFeedback]
  );

  // Persist reusable OT task preset list & employee latest duty memory
  const persistTaskPresets = useCallback(
    async (
      nextSavedTasks: string[],
      nextLastTaskByEmployee: Record<string, string>
    ) => {
      const recorder = getActiveRecorderDisplay().label;
      setTaskPresets((prev) => ({
        ...prev,
        savedTasks: nextSavedTasks,
        lastTaskByEmployee: nextLastTaskByEmployee,
        updatedAt: new Date().toISOString(),
        updatedBy: recorder,
      }));
      try {
        await saveOtTaskPresets(nextSavedTasks, nextLastTaskByEmployee, recorder);
      } catch {
        // cached locally by saveOtTaskPresets
      }
    },
    []
  );

  // Assign a task to an employee: updates today's OT entry (if active), adds to reusable list, and remembers as latest duty
  const applyEmployeeTask = useCallback(
    async (emp: Employee, rawTask: string, closeModal = false) => {
      const trimmed = rawTask.trim().slice(0, 200);
      const current = entriesMap[emp.employeeId];

      // Update reusable savedTasks & lastTaskByEmployee memory
      const nextLastMap = { ...lastTaskByEmployee };
      let nextSavedTasks = savedTasks;

      if (trimmed) {
        nextLastMap[emp.employeeId] = trimmed;
        if (!savedTasks.includes(trimmed)) {
          nextSavedTasks = [trimmed, ...savedTasks].slice(0, 200);
        }
      } else {
        delete nextLastMap[emp.employeeId];
      }

      const presetsChanged =
        nextSavedTasks !== savedTasks ||
        (lastTaskByEmployee[emp.employeeId] || "") !== trimmed;

      if (presetsChanged) {
        await persistTaskPresets(nextSavedTasks, nextLastMap);
      }

      // Update today's OT entry if the employee already has an OT plan for this date
      if (current?.otEnabled) {
        const nextEntries: Record<string, EmployeeDailyOtPlanEntry> = {
          ...entriesMap,
          [emp.employeeId]: {
            ...current,
            taskOrNote: trimmed || undefined,
            plannedBy: getActiveRecorderDisplay().label,
            updatedAt: formatLocalTimestamp().timestamp,
          },
        };
        await persistEntries(nextEntries);
      }

      if (closeModal) {
        setTaskPickerEmployee(null);
        setNewTaskTopicInput("");
      }

      if (trimmed) {
        flashFeedback(`บันทึกหน้าที่ "${trimmed}" ให้ ${emp.employeeName} (จำไว้ใช้ในวันถัดไป)`);
      } else {
        flashFeedback(`ล้างงานที่มอบหมายของ ${emp.employeeName} แล้ว`);
      }
    },
    [
      entriesMap,
      lastTaskByEmployee,
      savedTasks,
      persistTaskPresets,
      persistEntries,
      flashFeedback,
    ]
  );

  // Add a new reusable task topic from the picker modal and assign it to the active employee
  const handleAddAndSelectTaskTopic = useCallback(async () => {
    if (!taskPickerEmployee) return;
    const trimmed = newTaskTopicInput.trim().slice(0, 200);
    if (!trimmed) return;
    setIsSavingTaskPreset(true);
    try {
      await applyEmployeeTask(taskPickerEmployee, trimmed, true);
    } finally {
      setIsSavingTaskPreset(false);
    }
  }, [taskPickerEmployee, newTaskTopicInput, applyEmployeeTask]);

  // Remove a reusable task topic from savedTasks
  const handleRemoveSavedTask = useCallback(
    async (taskToRemove: string) => {
      const nextSaved = savedTasks.filter((t) => t !== taskToRemove);
      await persistTaskPresets(nextSaved, lastTaskByEmployee);
      flashFeedback(`ลบหัวข้องาน "${taskToRemove}" ออกจากรายการใช้ซ้ำแล้ว`);
    },
    [savedTasks, lastTaskByEmployee, persistTaskPresets, flashFeedback]
  );

  // Commit task/note on blur or Enter
  const handleCommitNote = useCallback(
    (emp: Employee) => {
      if (!(emp.employeeId in noteDrafts)) return;
      const trimmed = (noteDrafts[emp.employeeId] || "").trim().slice(0, 200);
      const current = entriesMap[emp.employeeId];
      const existingDisplayed = (
        current?.taskOrNote ||
        lastTaskByEmployee[emp.employeeId] ||
        ""
      ).trim();

      setNoteDrafts((prev) => {
        const copy = { ...prev };
        delete copy[emp.employeeId];
        return copy;
      });

      if (trimmed === existingDisplayed) {
        return;
      }

      applyEmployeeTask(emp, trimmed, false);
    },
    [noteDrafts, entriesMap, lastTaskByEmployee, applyEmployeeTask]
  );

  // Bulk assign default OT to a list of employees (skips scheduled off / leave / absent)
  const handleBulkPlanOt = useCallback(
    (targetEmployees: Employee[], scopeLabel: string) => {
      if (targetEmployees.length === 0) return;
      const recorder = getActiveRecorderDisplay().label;
      const stampedAt = formatLocalTimestamp().timestamp;
      const nextEntries = { ...entriesMap };
      let addedCount = 0;
      let skippedCount = 0;

      targetEmployees.forEach((emp) => {
        const scheduledShift = getScheduledShiftForEmployee(emp);
        const attStatus = attendanceEntries[emp.employeeId]?.status;
        if (
          (!isSunday && scheduledShift === "off") ||
          attStatus === "leave" ||
          attStatus === "absent" ||
          attStatus === "off"
        ) {
          skippedCount += 1;
          return;
        }

        const existing = nextEntries[emp.employeeId];
        const otShift: PrimaryShift =
          scheduledShift === "night"
            ? "night"
            : scheduledShift === "day"
            ? "day"
            : existing?.shift ?? (emp.workShift === "night" ? "night" : "day");
        const defaults = getDefaultOtTimes(otShift, selectedDate);
        const startTime = existing?.otEnabled ? existing.startTime : defaults.startTime;
        const endTime = existing?.otEnabled ? existing.endTime : defaults.endTime;

        nextEntries[emp.employeeId] = {
          otEnabled: true,
          shift: otShift,
          startTime,
          endTime,
          hours: calculateOtHours(startTime, endTime, selectedDate),
          taskOrNote: existing?.taskOrNote ?? lastTaskByEmployee[emp.employeeId],
          plannedBy: recorder,
          updatedAt: stampedAt,
        };
        addedCount += 1;
      });

      if (addedCount === 0) {
        flashFeedback("ไม่พบพนักงานที่พร้อมวางแผน OT ในกลุ่มนี้ (ติดวันหยุด/ลา/ขาด)");
        return;
      }

      persistEntries(
        nextEntries,
        `วางแผน OT ทั้งกลุ่ม (${scopeLabel}) วันที่ ${selectedDate}: ${addedCount} คน`
      );
      flashFeedback(
        `วางแผน OT แล้ว ${addedCount} คน${
          skippedCount > 0 ? ` (ข้ามวันหยุด/ลา/ขาด ${skippedCount} คน)` : ""
        }`
      );
    },
    [
      entriesMap,
      attendanceEntries,
      getScheduledShiftForEmployee,
      isSunday,
      lastTaskByEmployee,
      persistEntries,
      selectedDate,
      flashFeedback,
    ]
  );

  // Copy yesterday's OT plan into selectedDate
  const handleCopyPreviousDay = useCallback(async () => {
    const prevDate = addDaysToYmd(selectedDate, -1);
    setIsCopyingPrev(true);
    try {
      const prevDoc = await fetchDailyOtPlan(prevDate);
      if (!prevDoc || Object.keys(prevDoc.entries).length === 0) {
        flashFeedback(`ไม่พบแผน OT ของวันที่ ${prevDate} สำหรับคัดลอก`);
        return;
      }

      const recorder = getActiveRecorderDisplay().label;
      const stampedAt = formatLocalTimestamp().timestamp;
      const nextEntries: Record<string, EmployeeDailyOtPlanEntry> = { ...entriesMap };
      let copied = 0;

      const empById = new Map(visibleBaseEmployees.map((e) => [e.employeeId, e]));
      Object.entries(prevDoc.entries).forEach(([empId, prevEntry]) => {
        if (!prevEntry.otEnabled) return;
        const emp = empById.get(empId);
        if (!emp) return;
        const scheduledShift = getScheduledShiftForEmployee(emp);
        const attStatus = attendanceEntries[empId]?.status;
        if (
          (!isSunday && scheduledShift === "off") ||
          attStatus === "leave" ||
          attStatus === "off" ||
          attStatus === "absent"
        ) {
          return;
        }

        const targetShift: PrimaryShift =
          scheduledShift === "night"
            ? "night"
            : scheduledShift === "day"
            ? "day"
            : prevEntry.shift;

        // If employee changed shift between yesterday and today (or copying onto Sunday), apply target date defaults
        const useDefaults = targetShift !== prevEntry.shift || isSunday;
        const defaults = getDefaultOtTimes(targetShift, selectedDate);
        const startTime = useDefaults ? defaults.startTime : prevEntry.startTime;
        const endTime = useDefaults ? defaults.endTime : prevEntry.endTime;

        nextEntries[empId] = {
          otEnabled: true,
          shift: targetShift,
          startTime,
          endTime,
          hours: calculateOtHours(startTime, endTime, selectedDate),
          taskOrNote: prevEntry.taskOrNote ?? lastTaskByEmployee[empId],
          plannedBy: recorder,
          updatedAt: stampedAt,
        };
        copied += 1;
      });

      if (copied === 0) {
        flashFeedback(`ไม่มีรายการที่คัดลอกได้จากวันที่ ${prevDate}`);
        return;
      }

      await persistEntries(
        nextEntries,
        `คัดลอกแผน OT จากวันที่ ${prevDate} มาวันที่ ${selectedDate} (${copied} คน)`
      );
      flashFeedback(`คัดลอกแผน OT จากเมื่อวาน (${prevDate}) แล้ว ${copied} คน`);
    } finally {
      setIsCopyingPrev(false);
    }
  }, [
    selectedDate,
    isSunday,
    entriesMap,
    attendanceEntries,
    lastTaskByEmployee,
    visibleBaseEmployees,
    getScheduledShiftForEmployee,
    persistEntries,
    flashFeedback,
  ]);

  // Clear OT plan for a section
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
        flashFeedback(`ส่วนงาน ${sectionName} ยังไม่มีรายการวางแผน OT`);
        return;
      }
      persistEntries(
        nextEntries,
        `ล้างแผน OT ส่วนงาน ${sectionName} วันที่ ${selectedDate} (${removed} คน)`
      );
      flashFeedback(`ล้างแผน OT ส่วนงาน ${sectionName} แล้ว ${removed} คน`);
    },
    [entriesMap, persistEntries, selectedDate, flashFeedback]
  );

  // Filtered employees grouped by section
  const filteredGroups = useMemo<OtSectionGroup[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, Employee[]>();

    visibleBaseEmployees.forEach((emp) => {
      const secName = (emp.department || "ไม่ระบุส่วนงาน").trim() || "ไม่ระบุส่วนงาน";
      if (sectionFilter !== "all" && secName !== sectionFilter) return;

      const entry = entriesMap[emp.employeeId];
      const attSync = getAttendanceSyncInfo(attendanceEntries[emp.employeeId]);
      const isPlanned = !attSync.blocked && Boolean(entry?.otEnabled);
      const scheduledShift = getScheduledShiftForEmployee(emp);

      if (shiftFilter !== "all") {
        if (scheduledShift !== shiftFilter) return;
      }

      if (planFilter === "planned" && !isPlanned) return;
      if (planFilter === "unplanned" && isPlanned) return;

      if (q) {
        const displayedColumnNote = isPlanned
          ? entry?.taskOrNote || lastTaskByEmployee[emp.employeeId] || ""
          : attSync.remarkText;
        const hay = `${emp.employeeName} ${emp.employeeId} ${secName} ${emp.jobPosition || ""} ${emp.role || ""} ${attSync.shortStatusLabel} ${displayedColumnNote} ${entry?.startTime || ""} ${entry?.endTime || ""}`.toLowerCase();
        if (!hay.includes(q)) return;
      }

      if (!map.has(secName)) map.set(secName, []);
      map.get(secName)!.push(emp);
    });

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, "th"))
      .map(([sectionName, emps]) => {
        const sorted = [...emps].sort(compareEmployeesByPosition);
        let plannedCount = 0;
        let dayOtCount = 0;
        let nightOtCount = 0;
        let totalHours = 0;

        sorted.forEach((emp) => {
          const entry = entriesMap[emp.employeeId];
          const attSync = getAttendanceSyncInfo(attendanceEntries[emp.employeeId]);
          if (!attSync.blocked && entry?.otEnabled) {
            plannedCount += 1;
            totalHours += entry.hours || 0;
            if (entry.shift === "night") nightOtCount += 1;
            else dayOtCount += 1;
          }
        });

        return {
          sectionName,
          employees: sorted,
          plannedCount,
          dayOtCount,
          nightOtCount,
          totalHours: Math.round(totalHours * 100) / 100,
        };
      });
  }, [
    visibleBaseEmployees,
    sectionFilter,
    shiftFilter,
    planFilter,
    searchQuery,
    entriesMap,
    attendanceEntries,
    lastTaskByEmployee,
    getScheduledShiftForEmployee,
  ]);

  const flatFilteredEmployees = useMemo(
    () => filteredGroups.flatMap((g) => g.employees),
    [filteredGroups]
  );

  // KPI summary computed over visibleBaseEmployees for the selected date
  const kpi = useMemo(() => {
    const total = visibleBaseEmployees.length;
    let plannedCount = 0;
    let totalHours = 0;
    let dayOtCount = 0;
    let dayOtHours = 0;
    let nightOtCount = 0;
    let nightOtHours = 0;
    const sectionsWithOtSet = new Set<string>();

    visibleBaseEmployees.forEach((emp) => {
      const entry = entriesMap[emp.employeeId];
      const attSync = getAttendanceSyncInfo(attendanceEntries[emp.employeeId]);
      if (!attSync.blocked && entry?.otEnabled) {
        plannedCount += 1;
        const hrs = entry.hours || 0;
        totalHours += hrs;
        if (entry.shift === "night") {
          nightOtCount += 1;
          nightOtHours += hrs;
        } else {
          dayOtCount += 1;
          dayOtHours += hrs;
        }
        const sec = (emp.department || "ไม่ระบุส่วนงาน").trim() || "ไม่ระบุส่วนงาน";
        sectionsWithOtSet.add(sec);
      }
    });

    return {
      total,
      plannedCount,
      unplannedCount: Math.max(0, total - plannedCount),
      totalHours: Math.round(totalHours * 100) / 100,
      dayOtCount,
      dayOtHours: Math.round(dayOtHours * 100) / 100,
      nightOtCount,
      nightOtHours: Math.round(nightOtHours * 100) / 100,
      sectionsWithOt: sectionsWithOtSet.size,
      totalSections: allSectionNames.length,
    };
  }, [visibleBaseEmployees, entriesMap, attendanceEntries, allSectionNames.length]);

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
    shiftFilter !== "all" ||
    planFilter !== "all";

  // Export OT plan to Excel
  const handleExportExcel = () => {
    const rows: Record<string, string | number>[] = [];
    let seq = 1;
    filteredGroups.forEach((group) => {
      group.employees.forEach((emp) => {
        const entry = entriesMap[emp.employeeId];
        const attEntry = attendanceEntries[emp.employeeId];
        const attSync = getAttendanceSyncInfo(attEntry);
        const scheduledShift = getScheduledShiftForEmployee(emp);
        const shiftText =
          scheduledShift === "day"
            ? "กะเช้า"
            : scheduledShift === "night"
            ? "กะดึก"
            : scheduledShift === "off"
            ? DEFAULT_OFF_LABEL
            : "-";
        const isPlanned = !attSync.blocked && Boolean(entry?.otEnabled);

        rows.push({
          "ลำดับ": seq++,
          "วันที่": selectedDate,
          "ส่วนงาน": group.sectionName,
          "รหัสพนักงาน": emp.employeeId,
          "ชื่อพนักงาน": emp.employeeName,
          "ตำแหน่ง": emp.jobPosition || emp.role || "-",
          "กะตามตาราง": shiftText,
          "สถานะเช็คชื่อ": getAttendanceStatusExportText(attEntry),
          "สถานะแผน OT": isPlanned ? "วางแผนทำ OT" : "ไม่ทำ OT",
          "กะ OT": isPlanned ? (entry!.shift === "night" ? "กะดึก" : "กะเช้า") : "-",
          "เวลาเริ่ม OT": isPlanned ? entry!.startTime : "-",
          "เวลาสิ้นสุด OT": isPlanned ? entry!.endTime : "-",
          "จำนวนชั่วโมง OT": isPlanned ? entry!.hours : 0,
          "งานที่มอบหมาย / หมายเหตุ": isPlanned
            ? entry?.taskOrNote || lastTaskByEmployee[emp.employeeId] || ""
            : attSync.remarkText,
          "ผู้วางแผน": isPlanned ? entry?.plannedBy || "" : "",
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "PlanOT");
    XLSX.writeFile(workbook, `ot_plan_${selectedDate}.xlsx`);
    flashFeedback(`ส่งออกไฟล์ ot_plan_${selectedDate}.xlsx แล้ว`);
  };

  return (
    <div className="space-y-3">
      {/* Top Date Navigation & Quick Actions Bar */}
      <div className={`${OT_PANEL} px-3.5 py-2`}>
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
                className={OT_BTN_SECONDARY}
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
              aria-label="เลือกวันที่วางแผน OT"
              className={`${OT_INPUT} !h-[30px] !px-2 dark:[color-scheme:dark]`}
            />
          </div>

          {/* Right: Bulk & Export Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={flatFilteredEmployees.length === 0}
              onClick={() =>
                handleBulkPlanOt(
                  flatFilteredEmployees,
                  sectionFilter === "all" ? "ทั้งหมดที่แสดง" : sectionFilter
                )
              }
              className={OT_BTN_PRIMARY}
              title={
                isSunday
                  ? "กำหนดแผน OT วันอาทิตย์ (กะเช้า 08:00-17:00 = 8 ชม. + หลัง 17:30 นับจริง / กะดึก 05:30-08:30)"
                  : "กำหนดแผน OT ค่าเริ่มต้น (กะเช้า 17:30-20:30 / กะดึก 05:30-08:30) ให้ทุกคนที่แสดงอยู่ (เว้นผู้ติดวันหยุด/ลา/ขาด)"
              }
            >
              <CheckCheck size={12} />
              <span>วางแผน OT ที่แสดง ({flatFilteredEmployees.length})</span>
            </button>

            <button
              type="button"
              disabled={isCopyingPrev}
              onClick={handleCopyPreviousDay}
              className={OT_BTN_SECONDARY}
              title="คัดลอกรายชื่อและช่วงเวลา OT จากวันก่อนหน้ามาวางแผนวันนี้"
            >
              <Copy size={12} />
              <span>{isCopyingPrev ? "กำลังคัดลอก..." : "คัดลอกแผนเมื่อวาน"}</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={flatFilteredEmployees.length === 0}
              className={OT_BTN_EXCEL}
            >
              <FileSpreadsheet size={12} />
              <span>ส่งออก Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unified Compact KPI Strip */}
      <div className={OT_PANEL}>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 dark:divide-[#1e3a5f]">
          <div className={OT_KPI_CELL}>
            <div className={OT_KPI_LABEL}>วางแผน OT / ทั้งหมด</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                {kpi.plannedCount}/{kpi.total}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={OT_KPI_CELL}>
            <div className={OT_KPI_LABEL}>รวมชั่วโมง OT</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
                {formatHours(kpi.totalHours)}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">ชม.</span>
            </div>
          </div>

          <div className={OT_KPI_CELL}>
            <div className={OT_KPI_LABEL}>
              {isSunday ? "กะเช้า (อาทิตย์ 08:00–17:00+)" : "กะเช้า (17:30–20:30)"}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-amber-700 dark:text-amber-400">
                {kpi.dayOtCount}
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#6a6d70] dark:text-slate-400">
                คน · {formatHours(kpi.dayOtHours)} ชม.
              </span>
            </div>
          </div>

          <div className={OT_KPI_CELL}>
            <div className={OT_KPI_LABEL}>กะดึก (05:30–08:30)</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-indigo-700 dark:text-indigo-300">
                {kpi.nightOtCount}
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#6a6d70] dark:text-slate-400">
                คน · {formatHours(kpi.nightOtHours)} ชม.
              </span>
            </div>
          </div>

          <div className={OT_KPI_CELL}>
            <div className={OT_KPI_LABEL}>ยังไม่ได้วางแผน OT</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#4a5568] dark:text-slate-300">
                {kpi.unplannedCount}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={OT_KPI_CELL}>
            <div className={OT_KPI_LABEL}>ส่วนงานที่มีแผน OT</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                {kpi.sectionsWithOt}/{kpi.totalSections}
              </span>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">ส่วน</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className={`${OT_PANEL} flex flex-wrap items-center justify-between gap-2 px-3.5 py-2`}>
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
              placeholder="ค้นหาชื่อ รหัส หรือรายละเอียดงาน OT..."
              className={`${OT_INPUT} w-full pl-8 pr-2.5`}
            />
          </div>

          {/* Section Dropdown */}
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            aria-label="กรองตามส่วนงาน"
            className={`${OT_INPUT} cursor-pointer`}
          >
            <option value="all">ทุกส่วนงาน ({allSectionNames.length})</option>
            {allSectionNames.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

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

          {/* OT Plan Status Filter */}
          <div
            role="group"
            aria-label="กรองตามสถานะวางแผน OT"
            className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
          >
            {(
              [
                { id: "all", label: "ทั้งหมด" },
                { id: "planned", label: "มีแผน OT" },
                { id: "unplanned", label: "ยังไม่วางแผน" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPlanFilter(opt.id)}
                className={`inline-flex h-[30px] cursor-pointer items-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                  planFilter === opt.id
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
                setShiftFilter("all");
                setPlanFilter("all");
              }}
              className={OT_BTN_SECONDARY}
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
              className={OT_BTN_SECONDARY}
            >
              {allExpanded ? "ย่อทุกส่วนงาน" : "ขยายทุกส่วนงาน"}
            </button>
          )}
        </div>
      </div>

      {/* Main OT Plan Table Grouped by Section */}
      <div className={OT_PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="flex items-center gap-1.5">
            <Clock size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
            <h2 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              วางแผนการทำงานล่วงเวลา (Plan OT) แยกตามส่วนงาน
            </h2>
            <span className="font-mono text-[11px] font-medium tabular-nums text-[#5b6770] dark:text-slate-400">
              ({flatFilteredEmployees.length} คน)
            </span>
          </div>

          <div className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
            {isLoadingDate ? (
              <span>กำลังโหลดข้อมูลแผน OT...</span>
            ) : statusFeedback ? (
              <span className="font-semibold text-[#107e3e] dark:text-emerald-400">
                {statusFeedback}
              </span>
            ) : isSunday ? (
              <span>
                <span className="font-semibold text-[#075985] dark:text-[#38bdf8]">
                  OT วันอาทิตย์:
                </span>{" "}
                ช่วงที่ 1{" "}
                <span className="font-mono font-semibold text-[#1d2d3e] dark:text-slate-200">
                  08:00–17:00 = 8 ชม.
                </span>{" "}
                · ช่วงที่ 2{" "}
                <span className="font-mono font-semibold text-[#1d2d3e] dark:text-slate-200">
                  17:30 เป็นต้นไป
                </span>{" "}
                นับตามจริง + ช่วงที่ 1
              </span>
            ) : (
              <span>
                ค่าเริ่มต้น: กะเช้า{" "}
                <span className="font-mono font-semibold text-[#1d2d3e] dark:text-slate-200">
                  17:30–20:30 น.
                </span>{" "}
                · กะดึก{" "}
                <span className="font-mono font-semibold text-[#1d2d3e] dark:text-slate-200">
                  05:30–08:30 น.
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                <th className="w-[48px] whitespace-nowrap !px-3 !py-1.5">รูป</th>
                <th className="min-w-[170px] whitespace-nowrap !px-2.5 !py-1.5">
                  ชื่อพนักงาน / รหัส
                </th>
                <th className="w-[126px] whitespace-nowrap !px-2.5 !py-1.5">
                  กะ / สถานะวันนี้
                </th>
                <th className="w-[116px] whitespace-nowrap !px-2.5 !py-1.5 text-center">
                  วางแผน OT
                </th>
                <th className="w-[238px] whitespace-nowrap !px-2.5 !py-1.5 text-center">
                  ช่วงเวลา OT (เริ่ม – สิ้นสุด)
                </th>
                <th className="w-[68px] whitespace-nowrap !px-2 !py-1.5 text-right">
                  ชม. OT
                </th>
                <th className="min-w-[160px] whitespace-nowrap !px-3 !py-1.5">
                  งานที่มอบหมาย / หมายเหตุ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {filteredGroups.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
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
                        <td colSpan={7} className="!px-3 !py-1.5">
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
                                {group.employees.length} คน · แผน OT {group.plannedCount} คน
                                {group.totalHours > 0
                                  ? ` · ${formatHours(group.totalHours)} ชม.`
                                  : ""}
                                {group.dayOtCount > 0 ? ` (เช้า ${group.dayOtCount}` : ""}
                                {group.dayOtCount > 0 && group.nightOtCount > 0
                                  ? ` / ดึก ${group.nightOtCount})`
                                  : group.dayOtCount > 0
                                  ? ")"
                                  : group.nightOtCount > 0
                                  ? ` (ดึก ${group.nightOtCount})`
                                  : ""}
                              </span>
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleBulkPlanOt(group.employees, group.sectionName)
                                }
                                title="วางแผน OT ค่าเริ่มต้นให้พนักงานทุกคนในส่วนงานนี้ (เว้นวันหยุด/ลา/ขาด)"
                                className="inline-flex h-[24px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold !leading-none text-[#075985] transition hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-[#38bdf8] dark:hover:bg-[#152b4f]"
                              >
                                <CheckCheck size={11} />
                                <span>OT ทั้งส่วน</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleClearSection(group.sectionName, group.employees)
                                }
                                title="ล้างแผน OT ของส่วนงานนี้"
                                className="inline-flex h-[24px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-[4px] border border-[#fca5a5] bg-white px-2 !text-[11px] font-semibold !leading-none text-[#b91c1c] transition hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#111e38] dark:text-rose-300 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 size={11} />
                                <span>ล้างส่วนนี้</span>
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>

                      {/* Employee OT Plan Rows */}
                      {isExpanded &&
                        group.employees.map((emp) => {
                          const showPhoto =
                            Boolean(emp.photoUrl) && !brokenPhotoIds[emp.employeeId];
                          const entry = entriesMap[emp.employeeId];
                          const attEntry = attendanceEntries[emp.employeeId];
                          const attSync = getAttendanceSyncInfo(attEntry);
                          const isPlanned = !attSync.blocked && Boolean(entry?.otEnabled);
                          const scheduledShift = getScheduledShiftForEmployee(emp);
                          const effectiveShift = getEffectiveOtShift(emp, entry);
                          const shiftDefaults = getDefaultOtTimes(effectiveShift, selectedDate);
                          const isCustomTime =
                            isPlanned &&
                            (entry!.startTime !== shiftDefaults.startTime ||
                              entry!.endTime !== shiftDefaults.endTime);

                          const rememberedTask = lastTaskByEmployee[emp.employeeId] || "";
                          const effectiveDisplayedNote = isPlanned
                            ? entry?.taskOrNote || rememberedTask
                            : attSync.remarkText;
                          const isInheritedMemory =
                            isPlanned && !entry?.taskOrNote && Boolean(rememberedTask);
                          const draftNote =
                            emp.employeeId in noteDrafts
                              ? noteDrafts[emp.employeeId]
                              : effectiveDisplayedNote;

                          return (
                            <tr
                              key={emp.id || emp.employeeId}
                              className={`transition-colors hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40 ${
                                isPlanned
                                  ? "bg-[#f8fcff] dark:bg-[#0e203d]/45"
                                  : attSync.blocked
                                  ? "bg-[#fafbfc] dark:bg-[#0c172b]/50"
                                  : ""
                              }`}
                            >
                              {/* Col 1: Photo */}
                              <td className="!px-3 !py-1.5">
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
                              <td className="!px-2.5 !py-1.5">
                                <div className="text-[12px] font-semibold leading-tight text-[#1d2d3e] dark:text-slate-100">
                                  {emp.employeeName}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                                  <span className="font-mono tabular-nums">
                                    {emp.employeeId}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate max-w-[130px]">
                                    {emp.jobPosition || emp.role}
                                  </span>
                                </div>
                              </td>

                              {/* Col 3: Scheduled Shift + Attendance Context */}
                              <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                                <div className="flex flex-col leading-tight">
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

                                  {attEntry?.status === "leave" && (
                                    <span className="mt-0.5 text-[10.5px] font-semibold text-[#087eaf] dark:text-sky-300">
                                      {attSync.shortStatusLabel}
                                    </span>
                                  )}
                                  {attEntry?.status === "off" && scheduledShift !== "off" && (
                                    <span className="mt-0.5 text-[10.5px] font-semibold text-[#5b6770] dark:text-slate-300">
                                      {DEFAULT_OFF_LABEL}
                                    </span>
                                  )}
                                  {attEntry?.status === "absent" && (
                                    <span className="mt-0.5 text-[10.5px] font-semibold text-[#bb0000] dark:text-rose-400">
                                      ขาดงาน
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Col 4: OT Plan Toggle (ทำ OT / ไม่ทำ) */}
                              <td className="!px-2.5 !py-1.5 text-center">
                                <div
                                  role="radiogroup"
                                  aria-label={`วางแผน OT ของ ${emp.employeeName}`}
                                  className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
                                >
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={isPlanned}
                                    disabled={attSync.blocked}
                                    title={
                                      attSync.blocked
                                        ? `งด OT ตามสถานะเช็คชื่อ: ${attSync.shortStatusLabel}`
                                        : "กำหนดแผนทำ OT"
                                    }
                                    onClick={() => handleToggleOt(emp, true)}
                                    className={`inline-flex h-[26px] min-w-[52px] items-center justify-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                                      attSync.blocked
                                        ? "cursor-not-allowed bg-[#f5f7f9] text-slate-400 opacity-60 dark:bg-[#0a1529] dark:text-slate-500"
                                        : isPlanned
                                        ? "cursor-pointer bg-[#087eaf] text-white"
                                        : "cursor-pointer text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f] dark:hover:text-[#38bdf8]"
                                    }`}
                                  >
                                    ทำ OT
                                  </button>
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={!isPlanned}
                                    onClick={() => handleToggleOt(emp, false)}
                                    className={`inline-flex h-[26px] min-w-[46px] cursor-pointer items-center justify-center whitespace-nowrap px-2 !text-[11px] font-semibold !leading-none transition-colors ${
                                      !isPlanned
                                        ? "bg-slate-200 text-[#1d2d3e] dark:bg-[#1c3156] dark:text-slate-100"
                                        : "text-[#4a5568] hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-[#152b4f]"
                                    }`}
                                  >
                                    ไม่ทำ
                                  </button>
                                </div>
                              </td>

                              {/* Col 5: OT Start - End Time + Shift Preset */}
                              <td className="!px-2.5 !py-1.5 text-center">
                                {isPlanned ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSwitchOtShift(
                                          emp,
                                          entry!.shift === "day" ? "night" : "day"
                                        )
                                      }
                                      title={(() => {
                                        const dayDef = getDefaultOtTimes("day", selectedDate);
                                        const nightDef = getDefaultOtTimes("night", selectedDate);
                                        return `สลับค่าเริ่มต้นช่วงเวลา OT (${
                                          entry!.shift === "day"
                                            ? `กำลังใช้กะเช้า ${dayDef.startTime}-${dayDef.endTime} · คลิกสลับเป็นกะดึก ${nightDef.startTime}-${nightDef.endTime}`
                                            : `กำลังใช้กะดึก ${nightDef.startTime}-${nightDef.endTime} · คลิกสลับเป็นกะเช้า ${dayDef.startTime}-${dayDef.endTime}`
                                        })`;
                                      })()}
                                      className={`inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border transition-colors ${
                                        entry!.shift === "night"
                                          ? "border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                                          : "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                      }`}
                                    >
                                      {entry!.shift === "night" ? (
                                        <Moon size={12} />
                                      ) : (
                                        <Sun size={12} />
                                      )}
                                    </button>

                                    <input
                                      type="time"
                                      value={entry!.startTime}
                                      onChange={(e) =>
                                        handleChangeOtTime(emp, "startTime", e.target.value)
                                      }
                                      aria-label={`เวลาเริ่ม OT ของ ${emp.employeeName}`}
                                      className="h-[26px] w-[78px] rounded-[4px] border border-[#b9c9d2] bg-white px-1.5 font-mono !text-[11px] font-semibold !leading-none tabular-nums text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:[color-scheme:dark] dark:focus:border-[#38bdf8]"
                                    />

                                    <span className="text-[11px] font-semibold text-slate-400">
                                      –
                                    </span>

                                    <input
                                      type="time"
                                      value={entry!.endTime}
                                      onChange={(e) =>
                                        handleChangeOtTime(emp, "endTime", e.target.value)
                                      }
                                      aria-label={`เวลาสิ้นสุด OT ของ ${emp.employeeName}`}
                                      className="h-[26px] w-[78px] rounded-[4px] border border-[#b9c9d2] bg-white px-1.5 font-mono !text-[11px] font-semibold !leading-none tabular-nums text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:[color-scheme:dark] dark:focus:border-[#38bdf8]"
                                    />

                                    {isCustomTime && (
                                      <button
                                        type="button"
                                        onClick={() => handleResetOtTimeToDefault(emp)}
                                        title={`คืนค่าเริ่มต้น (${shiftDefaults.startTime}–${shiftDefaults.endTime})`}
                                        aria-label={`คืนค่าเวลา OT เริ่มต้นของ ${emp.employeeName}`}
                                        className="inline-flex h-[26px] w-[22px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-[#d9e0e5] bg-white text-[#5b6770] transition-colors hover:border-[#087eaf] hover:text-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-400 dark:hover:text-[#38bdf8]"
                                      >
                                        <RotateCcw size={11} />
                                      </button>
                                    )}
                                  </div>
                                ) : attSync.blocked ? (
                                  <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                                    งด OT ({attEntry?.status === "leave" ? "ลา" : "วันหยุด"})
                                  </span>
                                ) : (
                                  <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                                    ค่าเริ่มต้น {shiftDefaults.startTime}–{shiftDefaults.endTime}
                                  </span>
                                )}
                              </td>

                              {/* Col 6: Calculated OT Hours */}
                              <td className="!px-2 !py-1.5 text-right whitespace-nowrap">
                                {isPlanned ? (() => {
                                  const sundayBreakdown = isSunday
                                    ? getSundayOtBreakdown(entry!.startTime, entry!.endTime)
                                    : null;
                                  const hoursTooltip = sundayBreakdown
                                    ? `OT วันอาทิตย์: ช่วงที่ 1 (${formatHours(sundayBreakdown.period1Hours)} ชม.) + ช่วงที่ 2 (${formatHours(sundayBreakdown.period2Hours)} ชม.)`
                                    : undefined;
                                  return (
                                    <span
                                      title={hoursTooltip}
                                      className="font-mono text-[12px] font-bold tabular-nums text-[#107e3e] dark:text-emerald-400"
                                    >
                                      {formatHours(entry!.hours)} ชม.
                                    </span>
                                  );
                                })() : (
                                  <span className="font-mono text-[11.5px] tabular-nums text-slate-400 dark:text-slate-500">
                                    —
                                  </span>
                                )}
                              </td>

                              {/* Col 7: Task / Note (when OT is ไม่ทำ: blank or synced Daily Attendance remark; when ทำ OT: editable + remembered latest duty) */}
                              <td className="!px-3 !py-1.5">
                                {!isPlanned ? (
                                  attSync.remarkText ? (
                                    <div
                                      title={`ซิงก์จากเช็คชื่อประจำวัน: ${attSync.remarkText}`}
                                      className="flex h-[26px] w-full min-w-[165px] items-center truncate rounded-[4px] border border-[#d9e0e5] bg-[#f2f5f7] px-2 text-[11.5px] font-medium text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300"
                                    >
                                      <span className="truncate">{attSync.remarkText}</span>
                                    </div>
                                  ) : (
                                    <div
                                      aria-label={`งานที่มอบหมาย / หมายเหตุ ของ ${emp.employeeName} (ว่าง)`}
                                      title="ไม่ทำ OT (ไม่มีหมายเหตุจากหน้าเช็คชื่อ)"
                                      className="h-[26px] w-full min-w-[165px] rounded-[4px] border border-[#e5eaee] bg-[#f9fbfc] dark:border-[#1e3a5f]/70 dark:bg-[#0a1529]/50"
                                    />
                                  )
                                ) : (
                                  <div className="flex items-center gap-1 min-w-[165px]">
                                    <input
                                      type="text"
                                      list="ot-saved-tasks-datalist"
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
                                      title={
                                        isInheritedMemory
                                          ? `หน้าที่ล่าสุดที่จำไว้: ${rememberedTask} (นำมาใช้ต่ออัตโนมัติในวันถัดไป)`
                                          : draftNote || "พิมพ์หรือเลือกหัวข้องานที่มอบหมาย"
                                      }
                                      placeholder="ระบุหรือเลือกงานที่มอบหมาย..."
                                      aria-label={`รายละเอียดงาน OT ของ ${emp.employeeName}`}
                                      className="h-[26px] flex-1 min-w-[130px] rounded-[4px] border border-[#d9e0e5] bg-white px-2 !text-[11.5px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#b9c9d2] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:focus:border-[#38bdf8]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setNewTaskTopicInput("");
                                        setTaskPickerEmployee(emp);
                                      }}
                                      title="เลือกหัวข้องานที่บันทึกไว้ หรือเพิ่มหัวข้อใหม่"
                                      aria-label={`เลือกหัวข้องาน OT ของ ${emp.employeeName}`}
                                      className="inline-flex h-[26px] w-[24px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#5b6770] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] hover:text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:text-[#38bdf8]"
                                    >
                                      <ChevronDown size={12} />
                                    </button>
                                  </div>
                                )}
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

      {/* Shared Native Autocomplete Datalist for Quick Keyboard Input */}
      <datalist id="ot-saved-tasks-datalist">
        {savedTasks.map((task) => (
          <option key={task} value={task} />
        ))}
      </datalist>

      {/* Reusable OT Task / Assignment Picker Modal */}
      {taskPickerEmployee && (() => {
        const currentEntry = entriesMap[taskPickerEmployee.employeeId];
        const rememberedTask = lastTaskByEmployee[taskPickerEmployee.employeeId] || "";
        const activeTask = currentEntry?.taskOrNote || rememberedTask;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ot-task-modal-title"
            onClick={() => setTaskPickerEmployee(null)}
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
                    id="ot-task-modal-title"
                    className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100"
                  >
                    เลือกหัวข้องานที่มอบหมาย (OT)
                  </h3>
                  <div className="mt-0.5 truncate text-[11px] text-[#5b6770] dark:text-slate-400">
                    <span className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                      {taskPickerEmployee.employeeName}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      {taskPickerEmployee.employeeId}
                    </span>
                    {taskPickerEmployee.department ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{taskPickerEmployee.department}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setTaskPickerEmployee(null)}
                  aria-label="ปิดหน้าต่างเลือกหัวข้องาน"
                  className="inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-transparent text-[#5b6770] transition-colors hover:border-[#b9c9d2] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:border-[#1e3a5f] dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="space-y-3 p-3.5">
                {/* Current Remembered Duty Indicator */}
                {rememberedTask && (
                  <div className="flex items-center justify-between gap-2 rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] px-2.5 py-1.5 text-[11.5px] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                    <span className="text-[#5b6770] dark:text-slate-400">
                      หน้าที่ล่าสุดที่จำไว้:
                    </span>
                    <span className="truncate font-semibold text-[#075985] dark:text-[#38bdf8]">
                      {rememberedTask}
                    </span>
                  </div>
                )}

                {/* Add New Task Topic */}
                <div>
                  <label
                    htmlFor="ot-new-task-input"
                    className="mb-1.5 block text-[11px] font-semibold text-[#4a5568] dark:text-slate-300"
                  >
                    เพิ่มหัวข้องานใหม่ (บันทึกไว้ใช้ซ้ำในวันถัดไปอัตโนมัติ)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="ot-new-task-input"
                      type="text"
                      value={newTaskTopicInput}
                      onChange={(e) => setNewTaskTopicInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddAndSelectTaskTopic();
                        }
                      }}
                      maxLength={200}
                      placeholder="เช่น โหลดสินค้าขึ้นรถ, จัดเรียงคอยล์, ขับรถโฟล์คลิฟท์..."
                      className={`${OT_INPUT} flex-1`}
                    />
                    <button
                      type="button"
                      disabled={!newTaskTopicInput.trim() || isSavingTaskPreset}
                      onClick={handleAddAndSelectTaskTopic}
                      className={`${OT_BTN_PRIMARY} !h-[32px]`}
                    >
                      <Plus size={12} />
                      <span>เพิ่มและเลือก</span>
                    </button>
                  </div>
                </div>

                {/* Saved Reusable Task Topics */}
                <div className="border-t border-[#e5eaee] pt-3 dark:border-[#1e3a5f]">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#4a5568] dark:text-slate-300">
                    <span>หัวข้องานที่เคยบันทึกไว้ ({savedTasks.length})</span>
                    <span className="font-normal text-[#6a6d70] dark:text-slate-400">
                      คลิกเพื่อเลือกใช้ทันที
                    </span>
                  </div>

                  {savedTasks.length === 0 ? (
                    <div className="rounded-[4px] border border-dashed border-[#d9e0e5] px-3 py-4 text-center text-[11.5px] text-[#6a6d70] dark:border-[#1e3a5f] dark:text-slate-400">
                      ยังไม่มีหัวข้องานที่บันทึกไว้ พิมพ์เพิ่มด้านบนหรือพิมพ์ในตารางเพื่อเริ่มบันทึก
                    </div>
                  ) : (
                    <div className="grid max-h-[220px] grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
                      {savedTasks.map((task) => {
                        const isSelected = activeTask === task;
                        return (
                          <div
                            key={task}
                            className={`flex items-stretch overflow-hidden rounded-[4px] border transition-colors ${
                              isSelected
                                ? "border-[#087eaf] bg-[#087eaf] text-white"
                                : "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                applyEmployeeTask(taskPickerEmployee, task, true)
                              }
                              title={task}
                              className="flex h-[32px] flex-1 cursor-pointer items-center px-2.5 text-left !text-[12px] font-semibold !leading-tight"
                            >
                              <span className="truncate">{task}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSavedTask(task)}
                              title={`ลบหัวข้อ "${task}"`}
                              aria-label={`ลบหัวข้องาน ${task}`}
                              className={`inline-flex h-[32px] w-[26px] shrink-0 cursor-pointer items-center justify-center border-l transition-colors ${
                                isSelected
                                  ? "border-white/25 text-white/80 hover:bg-[#075985] hover:text-white"
                                  : "border-[#d9e0e5] text-slate-400 hover:bg-rose-50 hover:text-[#bb0000] dark:border-[#1e3a5f] dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                              }`}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                <div>
                  {activeTask && (
                    <button
                      type="button"
                      onClick={() => applyEmployeeTask(taskPickerEmployee, "", true)}
                      className="inline-flex h-[28px] cursor-pointer items-center gap-1 rounded-[4px] border border-[#fca5a5] bg-white px-2.5 !text-[11px] font-semibold !leading-none text-[#b91c1c] transition-colors hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#111e38] dark:text-rose-300 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 size={11} />
                      <span>ล้างหน้าที่คนนี้</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setTaskPickerEmployee(null)}
                  className={`${OT_BTN_SECONDARY} !h-[28px]`}
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
