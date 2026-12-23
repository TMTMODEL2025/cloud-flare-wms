/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import {
  Calendar,
  Copy,
  Users,
  User,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Search,
  RefreshCw,
  X,
  Check,
  Sun,
  Moon,
  Plus,
  MapPin,
  RotateCcw,
  FileText,
} from "lucide-react";
import { Employee, Vehicle } from "../types/officer";
import { isMhDepartment } from "../data/officerData";
import { compareEmployeesByPosition } from "../utils/positionOrder";
import { isElectricTractorVehicle, isTrailerVehicle } from "../utils/vehicleHelpers";
import { ForkliftTractorOperationReportModal } from "./ForkliftTractorOperationReportModal";
import { ManpowerPlanningEfficiencyReport } from "./ManpowerPlanningEfficiencyReport";
import {
  MH_TEAMS,
  MH_SHIFTS,
  MH_WORK_AREAS,
  MH_END_TIMES_BY_SHIFT,
  MhDailyDutyRecord,
  MhMaintenanceRecord,
  MhPreStartInspectionRecord,
  buildMhDailyDutyDocId,
  loadCachedMhDailyDuties,
  subscribeToMhDailyDuties,
  fetchMhDailyDutiesOnce,
  fetchMhMaintenanceOnce,
  fetchMhPreStartInspectionsOnce,
  saveMhDailyDutyToCloud,
  saveMhDailyDutiesBatchToCloud,
  deleteMhDailyDutyFromCloud,
  formatForkliftNowTimestamp,
} from "../services/forkliftDataService";
import {
  DailyAttendanceDoc,
  EmployeeDailyAttendanceEntry,
  fetchDailyAttendance,
  loadCachedDailyAttendance,
} from "../services/dailyAttendanceService";
import {
  DayKey,
  DailyShiftValue,
  WeeklyShiftScheduleDoc,
  fetchWeeklyShiftSchedule,
  getWeekStartYmd,
  loadCachedWeeklyShiftSchedule,
  parseLocalYmd,
} from "../services/weeklyShiftScheduleService";
import {
  appendWmsActivityLog,
  fetchWmsVehiclesOnce,
  getActiveRecorderDisplay,
} from "../services/authWorkforceService";

interface DailyDutyAssignmentPanelProps {
  employees: Employee[];
  vehicles: Vehicle[];
  duties?: MhDailyDutyRecord[];
  onDutiesChange?: (updated: MhDailyDutyRecord[]) => void;
  defaultDate?: string;
  compact?: boolean;
}

interface RosterTableRow {
  rowKey: string;
  employeeId?: string;
  employeeName: string;
  isAssigned: boolean;
  dutyId: string;
  shift: string;
  scheduledShift?: DailyShiftValue;
  scheduledShiftSource?: "weekly_schedule" | "employee_profile";
  isShiftOutOfSync?: boolean;
  isManualShiftOverride?: boolean;
  vehicleNumber: string;
  workArea: string;
  team: string;
  endTime: string;
  notes: string;
  existingRecord?: MhDailyDutyRecord;
}

// ============================================================================
// SAP Fiori Horizon / Quartz Enterprise Control Tokens (Matched with TransportOperations)
// ============================================================================
const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_CONTROL_INPUT =
  "h-[34px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] !font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const FIORI_CONTROL_SELECT = `${FIORI_CONTROL_INPUT} cursor-pointer`;
const FIORI_CELL_INPUT =
  "h-[28px] rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[12px] !font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const FIORI_CELL_SELECT = `${FIORI_CELL_INPUT} cursor-pointer`;

const FIORI_BTN_BASE =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_COMPACT_DANGER_SOLID = `${FIORI_BTN_COMPACT_BASE} border-[#bb0000] bg-[#bb0000] text-white hover:bg-[#991b1b] hover:border-[#991b1b] dark:border-[#dc2626] dark:bg-[#dc2626] dark:text-white dark:hover:bg-[#b91c1c] dark:hover:border-[#b91c1c]`;

const FIORI_BTN_ICON_BASE =
  "inline-flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[4px] border !text-[12px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_ICON_PRIMARY = `${FIORI_BTN_ICON_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;
const FIORI_BTN_ICON_SECONDARY = `${FIORI_BTN_ICON_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_ICON_DANGER = `${FIORI_BTN_ICON_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;

function getTodayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getYesterdayYmd(fromYmd: string): string {
  const parsed = new Date(`${fromYmd}T12:00:00`);
  if (isNaN(parsed.getTime())) return getTodayYmd();
  parsed.setDate(parsed.getDate() - 1);
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
}

function getEndTimesForShift(shiftVal: string): readonly string[] {
  return MH_END_TIMES_BY_SHIFT[shiftVal] || MH_END_TIMES_BY_SHIFT["กะเช้า"];
}

function normalizeEndTimeForShift(shiftVal: string, currentEndTime?: string): string {
  const allowed = getEndTimesForShift(shiftVal);
  const clean = String(currentEndTime || "").trim();
  return allowed.includes(clean) ? clean : allowed[0];
}

const JS_DAY_TO_DAY_KEY: readonly DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function getDayKeyForDateYmd(dateYmd: string): DayKey {
  const parsed = parseLocalYmd(dateYmd);
  return JS_DAY_TO_DAY_KEY[parsed.getDay()] || "mon";
}

function mapScheduledShiftToThai(val?: DailyShiftValue): string | null {
  if (val === "day") return "กะเช้า";
  if (val === "night") return "กะดึก";
  return null;
}

const CUSTOM_ADDED_WORK_AREAS_STORAGE_KEY = "tmt_wms_mh_custom_added_work_areas_v2";
const HIDDEN_TRAILER_WORK_AREAS_STORAGE_KEY = "tmt_wms_mh_hidden_trailer_work_areas_v2";

function loadStringArrayFromStorage(storageKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .map((item) => String(item || "").trim())
        .filter((item) => item && item !== "-");
      return Array.from(new Set(cleaned));
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveStringArrayToStorage(storageKey: string, items: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function DailyDutyAssignmentPanel({
  employees,
  vehicles,
  duties: externalDuties,
  onDutiesChange,
  defaultDate,
  compact = false,
}: DailyDutyAssignmentPanelProps) {
  const [internalDuties, setInternalDuties] = useState<MhDailyDutyRecord[]>(() =>
    loadCachedMhDailyDuties()
  );
  const [fallbackVehicles, setFallbackVehicles] = useState<Vehicle[]>([]);
  const effectiveVehicles = vehicles.length > 0 ? vehicles : fallbackVehicles;
  const allDuties = externalDuties ?? internalDuties;

  // Ensure vehicle fleet (for column 2: รถที่ขึ้นขับ and column 3: พื้นที่รับผิดชอบ) is loaded from cloud
  useEffect(() => {
    if (vehicles.length > 0) return;
    let active = true;
    void fetchWmsVehiclesOnce(true).then((fetched) => {
      if (active && fetched.length > 0) {
        setFallbackVehicles(fetched);
      }
    });
    return () => {
      active = false;
    };
  }, [vehicles.length]);

  const setAllDuties = (
    updater: MhDailyDutyRecord[] | ((prev: MhDailyDutyRecord[]) => MhDailyDutyRecord[])
  ) => {
    const next = typeof updater === "function" ? updater(allDuties) : updater;
    if (!externalDuties) {
      setInternalDuties(next);
    }
    onDutiesChange?.(next);
  };

  const [selectedDate, setSelectedDate] = useState<string>(() => defaultDate || getTodayYmd());

  const dutyWindowOptions = useMemo(() => {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) ? selectedDate : getTodayYmd();
    const [y, m, d] = base.split("-").map(Number);
    const startDt = new Date(y, (m || 1) - 1, (d || 1) - 30);
    const endDt = new Date(y, (m || 1) - 1, (d || 1) + 7);
    const fmt = (dt: Date) =>
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
        dt.getDate()
      ).padStart(2, "0")}`;
    return { startDate: fmt(startDt), endDate: fmt(endDt) };
  }, [selectedDate]);

  // Subscribe only if parent is not already managing duties externally (scoped around selectedDate)
  useEffect(() => {
    if (externalDuties) return;
    const unsub = subscribeToMhDailyDuties(
      (cloudRecords) => {
        setInternalDuties(cloudRecords);
        onDutiesChange?.(cloudRecords);
      },
      undefined,
      dutyWindowOptions
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(externalDuties), dutyWindowOptions]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterTeam, setFilterTeam] = useState<string>("All");
  const [filterShift, setFilterShift] = useState<string>("All");
  const [filterStatus, setFilterStatus] = useState<"all" | "assigned" | "unassigned">("all");
  const [draftNotesByKey, setDraftNotesByKey] = useState<Record<string, string>>({});
  const [customAddedWorkAreas, setCustomAddedWorkAreas] = useState<string[]>(() =>
    loadStringArrayFromStorage(CUSTOM_ADDED_WORK_AREAS_STORAGE_KEY)
  );
  const [hiddenWorkAreaKeys, setHiddenWorkAreaKeys] = useState<string[]>(() =>
    loadStringArrayFromStorage(HIDDEN_TRAILER_WORK_AREAS_STORAGE_KEY)
  );
  const [addingWorkAreaForRow, setAddingWorkAreaForRow] = useState<string | null>(null);
  const [newWorkAreaText, setNewWorkAreaText] = useState<string>("");
  const [isManageWorkAreasOpen, setIsManageWorkAreasOpen] = useState<boolean>(false);
  const [headerNewWorkAreaText, setHeaderNewWorkAreaText] = useState<string>("");
  const [isOperationReportOpen, setIsOperationReportOpen] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Supplemental data for Daily Planning Efficiency Report & Weekly Shift Schedule (cached & quota-friendly)
  const [attendanceDoc, setAttendanceDoc] = useState<DailyAttendanceDoc | null>(() =>
    loadCachedDailyAttendance(defaultDate || getTodayYmd())
  );
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyShiftScheduleDoc | null>(() =>
    loadCachedWeeklyShiftSchedule(getWeekStartYmd(defaultDate || getTodayYmd()))
  );
  const [manualShiftOverrides, setManualShiftOverrides] = useState<Record<string, string>>({});
  const [maintenanceRecords, setMaintenanceRecords] = useState<MhMaintenanceRecord[]>([]);
  const [preStartForDate, setPreStartForDate] = useState<MhPreStartInspectionRecord[]>([]);
  const [isLoadingReportData, setIsLoadingReportData] = useState<boolean>(false);

  const selectedWeekStart = useMemo(() => getWeekStartYmd(selectedDate), [selectedDate]);
  const selectedDayKey = useMemo(() => getDayKeyForDateYmd(selectedDate), [selectedDate]);

  // Load daily attendance + weekly shift schedule + pre-start checks for selectedDate and active maintenance records (cached)
  useEffect(() => {
    let active = true;
    const cachedAtt = loadCachedDailyAttendance(selectedDate);
    const cachedWeek = loadCachedWeeklyShiftSchedule(selectedWeekStart);
    setAttendanceDoc(cachedAtt);
    setWeeklySchedule(cachedWeek);
    setIsLoadingReportData(true);

    void Promise.all([
      fetchDailyAttendance(selectedDate).catch(() => cachedAtt),
      fetchWeeklyShiftSchedule(selectedWeekStart).catch(() => cachedWeek),
      fetchMhPreStartInspectionsOnce({
        startDate: selectedDate,
        endDate: selectedDate,
        forceRefresh: false,
      }).catch(() => [] as MhPreStartInspectionRecord[]),
      fetchMhMaintenanceOnce(false).catch(() => [] as MhMaintenanceRecord[]),
    ]).then(([att, weekSched, preStarts, maints]) => {
      if (!active) return;
      setAttendanceDoc(att);
      setWeeklySchedule(weekSched);
      setPreStartForDate(preStarts);
      setMaintenanceRecords(maints);
      setIsLoadingReportData(false);
    });

    return () => {
      active = false;
    };
  }, [selectedDate, selectedWeekStart]);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const isMhFleetDepartment = (dept?: string): boolean => isMhDepartment(dept);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter(
          (e) => e.employmentStatus === "Active" && isMhFleetDepartment(e.department)
        )
        .sort(compareEmployeesByPosition),
    [employees]
  );

  // Exclude employees known to belong to other departments
  const nonMhFleetEmployeeSet = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (!isMhFleetDepartment(e.department)) {
        if (e.employeeName) set.add(e.employeeName.trim().toLowerCase());
        if (e.employeeId) set.add(e.employeeId.trim().toLowerCase());
      }
    });
    return set;
  }, [employees]);

  const isDutyAllowedForMhFleet = (d: MhDailyDutyRecord): boolean => {
    const nameKey = String(d.employeeName || "").trim().toLowerCase();
    const idKey = String(d.employeeId || "").trim().toLowerCase();
    if (nameKey && nonMhFleetEmployeeSet.has(nameKey)) return false;
    if (idKey && nonMhFleetEmployeeSet.has(idKey)) return false;
    return true;
  };

  const activeVehicles = useMemo(
    () =>
      effectiveVehicles
        .filter((v) => {
          if (v.activeStatus === "Inactive") return false;
          const code = String(v.vehicleId || v.number || "").trim().toUpperCase();
          if (!code || isTrailerVehicle(v)) {
            return false;
          }
          return (
            isElectricTractorVehicle(v) ||
            code.startsWith("TT-") ||
            code.startsWith("TTEV") ||
            code.startsWith("FL-") ||
            code.startsWith("SC") ||
            v.vehicleType === "Tractor" ||
            v.vehicleType === "ElectricTractor" ||
            v.vehicleType === "Forklift" ||
            v.vehicleType === "Tugger" ||
            String(v.vehicleType || "") === "ReachTruck"
          );
        })
        .sort((a, b) =>
          String(a.vehicleId || a.number || "").localeCompare(
            String(b.vehicleId || b.number || ""),
            undefined,
            { numeric: true, sensitivity: "base" }
          )
        ),
    [effectiveVehicles]
  );

  // Quick lookup for unavailable vehicles (maintenance / out of service / open WO / grounded pre-start)
  const unavailableVehicleReasonMap = useMemo(() => {
    const map = new Map<string, string>();
    const openWoSet = new Set<string>();
    maintenanceRecords.forEach((rec) => {
      if (
        rec.status === "Completed" ||
        rec.progressStatus === "Completed" ||
        rec.workflowStage === "Completed"
      ) {
        return;
      }
      const code = String(rec.vehicleId || rec.vehicleNumber || "").trim().toUpperCase();
      if (code) openWoSet.add(code);
    });

    const groundedSet = new Set<string>();
    preStartForDate.forEach((rec) => {
      if (rec.overallResult.includes("Grounded")) {
        const code = String(rec.vehicleId || "").trim().toUpperCase();
        if (code) groundedSet.add(code);
      }
    });

    activeVehicles.forEach((v) => {
      const code = String(v.vehicleId || v.number || "").trim().toUpperCase();
      if (!code) return;
      if (v.operationalStatus === "Out of Service") {
        map.set(code, "งดใช้งาน");
      } else if (v.operationalStatus === "Maintenance" || v.status === "Maintenance") {
        map.set(code, "ซ่อมบำรุง");
      } else if (groundedSet.has(code)) {
        map.set(code, "ไม่ผ่านตรวจเช็ค");
      } else if (openWoSet.has(code)) {
        map.set(code, "แจ้งซ่อมค้าง");
      }
    });
    return map;
  }, [activeVehicles, maintenanceRecords, preStartForDate]);

  // Quick lookup for employee attendance status on selectedDate
  const attendanceEntryByKey = useMemo(() => {
    const map = new Map<string, EmployeeDailyAttendanceEntry>();
    const entries = attendanceDoc?.entries;
    if (!entries) return map;
    activeEmployees.forEach((emp) => {
      const idKey = String(emp.employeeId || emp.id || "").trim();
      const entry = entries[idKey] || entries[emp.id];
      if (!entry) return;
      if (idKey) map.set(idKey.toLowerCase(), entry);
      if (emp.employeeName) map.set(emp.employeeName.trim().toLowerCase(), entry);
    });
    return map;
  }, [attendanceDoc, activeEmployees]);

  // Pull Vehicle Description group headers from trailers (หางลาก TTL-) matching VehicleManagement grouping
  const trailerDescriptionGroups = useMemo(() => {
    const groupMap = new Map<string, string>();
    effectiveVehicles.forEach((v) => {
      if (!isTrailerVehicle(v)) return;
      const cleanDesc = (v.description || "").trim().replace(/\s+/g, " ");
      if (!cleanDesc || cleanDesc === "-") return;
      const key = cleanDesc.toLowerCase();
      if (!groupMap.has(key)) {
        groupMap.set(key, cleanDesc);
      }
    });
    return Array.from(groupMap.values()).sort((a, b) =>
      a.localeCompare(b, "th", { numeric: true, sensitivity: "base" })
    );
  }, [effectiveVehicles]);

  // Unified work area options: trailer Vehicle Description groups + manually added custom areas (excluding hidden)
  const workAreaOptions = useMemo(() => {
    const hiddenSet = new Set(hiddenWorkAreaKeys.map((k) => k.trim().toLowerCase()));
    const baseGroups =
      trailerDescriptionGroups.length > 0 ? trailerDescriptionGroups : [...MH_WORK_AREAS];

    const seen = new Set<string>();
    const merged: string[] = [];

    baseGroups.forEach((area) => {
      const key = area.trim().toLowerCase();
      if (!key || hiddenSet.has(key) || seen.has(key)) return;
      seen.add(key);
      merged.push(area);
    });

    customAddedWorkAreas.forEach((area) => {
      const clean = area.trim();
      const key = clean.toLowerCase();
      if (!clean || clean === "-" || seen.has(key)) return;
      seen.add(key);
      merged.push(clean);
    });

    return merged;
  }, [trailerDescriptionGroups, customAddedWorkAreas, hiddenWorkAreaKeys]);

  const dutiesForDate = useMemo(
    () =>
      allDuties.filter(
        (d) => d.workingDate === selectedDate && isDutyAllowedForMhFleet(d)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allDuties, selectedDate, nonMhFleetEmployeeSet]
  );

  // Resolve each employee's scheduled shift for selectedDate from งานบริหารและกำลังพล -> จัดตารางกะทำงาน
  const resolveScheduledShiftForEmployee = (
    emp?: Pick<Employee, "id" | "employeeId" | "workShift"> | null,
    fallbackEmployeeId?: string
  ): { value: DailyShiftValue; source: "weekly_schedule" | "employee_profile" } | undefined => {
    const entries = weeklySchedule?.entries;
    const candidateKeys = [emp?.employeeId, emp?.id, fallbackEmployeeId]
      .map((k) => String(k || "").trim())
      .filter(Boolean);

    if (entries) {
      for (const key of candidateKeys) {
        const schedEntry = entries[key];
        if (schedEntry?.days?.[selectedDayKey]) {
          return { value: schedEntry.days[selectedDayKey], source: "weekly_schedule" };
        }
        if (schedEntry?.shift === "day" || schedEntry?.shift === "night") {
          return { value: schedEntry.shift, source: "weekly_schedule" };
        }
      }
    }

    if (emp?.workShift === "day" || emp?.workShift === "night") {
      return { value: emp.workShift, source: "employee_profile" };
    }
    return undefined;
  };

  // Build unified roster rows combining all Material Handling - Fleet employees + any saved duty for selectedDate
  // Shift ("กะทำงาน") is pulled directly from งานบริหารและกำลังพล -> จัดตารางกะทำงาน
  const allRosterRows = useMemo<RosterTableRow[]>(() => {
    const rows: RosterTableRow[] = [];
    const seenNameKeys = new Set<string>();
    const defaultVehicle = activeVehicles[0]?.vehicleId || "-";
    const defaultArea = workAreaOptions[0] || "-";

    activeEmployees.forEach((emp) => {
      const cleanName = emp.employeeName.trim();
      const nameKey = cleanName.toLowerCase();
      seenNameKeys.add(nameKey);

      const matchedDuty = dutiesForDate.find(
        (d) =>
          d.employeeName.trim().toLowerCase() === nameKey ||
          (emp.employeeId && d.employeeId === emp.employeeId)
      );

      const rowKey = emp.employeeId || cleanName;
      const overrideKey = `${selectedDate}::${rowKey}`;
      const manualOverrideShift = manualShiftOverrides[overrideKey];
      const scheduledInfo = resolveScheduledShiftForEmployee(emp);
      const scheduledShiftTh = mapScheduledShiftToThai(scheduledInfo?.value);

      // Pull shift from จัดตารางกะทำงาน by default; allow explicit manual override in this session
      const shiftVal =
        manualOverrideShift ||
        scheduledShiftTh ||
        matchedDuty?.shift ||
        MH_SHIFTS[0];

      const isShiftOutOfSync = Boolean(
        matchedDuty &&
          !manualOverrideShift &&
          scheduledShiftTh &&
          matchedDuty.shift !== scheduledShiftTh
      );
      const isManualShiftOverride = Boolean(
        manualOverrideShift && scheduledShiftTh && manualOverrideShift !== scheduledShiftTh
      );

      const dutyId =
        matchedDuty?.id || buildMhDailyDutyDocId(selectedDate, emp.employeeId || cleanName);

      rows.push({
        rowKey,
        employeeId: emp.employeeId,
        employeeName: cleanName,
        isAssigned: Boolean(matchedDuty),
        dutyId,
        shift: shiftVal,
        scheduledShift: scheduledInfo?.value,
        scheduledShiftSource: scheduledInfo?.source,
        isShiftOutOfSync,
        isManualShiftOverride,
        vehicleNumber: matchedDuty?.vehicleNumber || defaultVehicle,
        workArea: matchedDuty?.workArea || defaultArea,
        team: matchedDuty?.team || MH_TEAMS[0],
        endTime: normalizeEndTimeForShift(shiftVal, matchedDuty?.endTime),
        notes: matchedDuty?.notes || "",
        existingRecord: matchedDuty,
      });
    });

    // Also include any saved duty on selectedDate not already in activeEmployees
    dutiesForDate.forEach((d) => {
      const cleanName = d.employeeName.trim();
      const nameKey = cleanName.toLowerCase();
      if (seenNameKeys.has(nameKey)) return;
      seenNameKeys.add(nameKey);

      const rowKey = d.id;
      const overrideKey = `${selectedDate}::${rowKey}`;
      const manualOverrideShift = manualShiftOverrides[overrideKey];
      const scheduledInfo = resolveScheduledShiftForEmployee(null, d.employeeId);
      const scheduledShiftTh = mapScheduledShiftToThai(scheduledInfo?.value);
      const shiftVal = manualOverrideShift || scheduledShiftTh || d.shift || MH_SHIFTS[0];

      rows.push({
        rowKey,
        employeeId: d.employeeId,
        employeeName: cleanName,
        isAssigned: true,
        dutyId: d.id,
        shift: shiftVal,
        scheduledShift: scheduledInfo?.value,
        scheduledShiftSource: scheduledInfo?.source,
        isShiftOutOfSync: Boolean(
          !manualOverrideShift && scheduledShiftTh && d.shift !== scheduledShiftTh
        ),
        isManualShiftOverride: Boolean(
          manualOverrideShift && scheduledShiftTh && manualOverrideShift !== scheduledShiftTh
        ),
        vehicleNumber: d.vehicleNumber || defaultVehicle,
        workArea: d.workArea || defaultArea,
        team: d.team || MH_TEAMS[0],
        endTime: normalizeEndTimeForShift(shiftVal, d.endTime),
        notes: d.notes || "",
        existingRecord: d,
      });
    });

    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeEmployees,
    dutiesForDate,
    activeVehicles,
    selectedDate,
    workAreaOptions,
    weeklySchedule,
    selectedDayKey,
    manualShiftOverrides,
  ]);

  // Effective duties for selectedDate with shift synced from จัดตารางกะทำงาน (used by KPI counters & reports)
  const effectiveDutiesForDate = useMemo<MhDailyDutyRecord[]>(() => {
    return allRosterRows
      .filter((r) => r.isAssigned && r.existingRecord)
      .map((r) => ({
        ...r.existingRecord!,
        shift: r.shift,
        endTime: r.endTime,
      }));
  }, [allRosterRows]);

  const outOfSyncShiftRows = useMemo(
    () => allRosterRows.filter((r) => r.isAssigned && r.isShiftOutOfSync),
    [allRosterRows]
  );

  const scheduledShiftSummary = useMemo(() => {
    let day = 0;
    let night = 0;
    let off = 0;
    let fromWeeklyCount = 0;
    allRosterRows.forEach((r) => {
      if (r.scheduledShiftSource === "weekly_schedule") fromWeeklyCount += 1;
      if (r.scheduledShift === "day") day += 1;
      else if (r.scheduledShift === "night") night += 1;
      else if (r.scheduledShift === "off") off += 1;
    });
    return { day, night, off, fromWeeklyCount };
  }, [allRosterRows]);

  const totalEmployeeCount = allRosterRows.length;
  const assignedCount = useMemo(
    () => allRosterRows.filter((r) => r.isAssigned).length,
    [allRosterRows]
  );
  const unassignedCount = Math.max(0, totalEmployeeCount - assignedCount);
  const unassignedAssignableCount = useMemo(
    () => allRosterRows.filter((r) => !r.isAssigned && r.scheduledShift !== "off").length,
    [allRosterRows]
  );

  const assignedPercent = useMemo(() => {
    if (totalEmployeeCount === 0) return 0;
    return Math.min(100, Math.round((assignedCount / totalEmployeeCount) * 100));
  }, [totalEmployeeCount, assignedCount]);

  // Determine source date available to copy from (yesterday first, else latest date < selectedDate)
  const previousCopySource = useMemo(() => {
    const yesterday = getYesterdayYmd(selectedDate);
    const yesterdayRows = allDuties.filter(
      (d) => d.workingDate === yesterday && isDutyAllowedForMhFleet(d)
    );
    if (yesterdayRows.length > 0) {
      return { date: yesterday, rows: yesterdayRows };
    }
    const priorDates = Array.from(
      new Set(
        allDuties
          .filter((d) => isDutyAllowedForMhFleet(d))
          .map((d) => d.workingDate)
          .filter((dt) => dt && dt < selectedDate)
      )
    ).sort((a, b) => b.localeCompare(a));

    if (priorDates.length > 0) {
      const latestPrior = priorDates[0];
      return {
        date: latestPrior,
        rows: allDuties.filter(
          (d) => d.workingDate === latestPrior && isDutyAllowedForMhFleet(d)
        ),
      };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDuties, selectedDate, nonMhFleetEmployeeSet]);

  // Summary counters for selectedDate
  const teamCounts = useMemo(() => {
    const counts: Record<string, number> = { "ทีม A": 0, "ทีม B": 0, "ทีม C": 0 };
    effectiveDutiesForDate.forEach((d) => {
      counts[d.team] = (counts[d.team] || 0) + 1;
    });
    return counts;
  }, [effectiveDutiesForDate]);

  const shiftCounts = useMemo(() => {
    const counts: Record<string, number> = { กะเช้า: 0, กะดึก: 0 };
    effectiveDutiesForDate.forEach((d) => {
      counts[d.shift] = (counts[d.shift] || 0) + 1;
    });
    return counts;
  }, [effectiveDutiesForDate]);

  const filteredRosterRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRosterRows.filter((row) => {
      if (filterStatus === "assigned" && !row.isAssigned) return false;
      if (filterStatus === "unassigned" && row.isAssigned) return false;
      if (filterTeam !== "All") {
        if (!row.isAssigned || row.team !== filterTeam) return false;
      }
      if (filterShift !== "All") {
        if (!row.isAssigned || row.shift !== filterShift) return false;
      }
      if (!q) return true;
      return (
        row.employeeName.toLowerCase().includes(q) ||
        row.workArea.toLowerCase().includes(q) ||
        row.vehicleNumber.toLowerCase().includes(q) ||
        row.team.toLowerCase().includes(q) ||
        row.shift.toLowerCase().includes(q) ||
        (row.notes || "").toLowerCase().includes(q)
      );
    });
  }, [allRosterRows, filterStatus, filterTeam, filterShift, searchQuery]);

  // Save or update an employee row directly from the table
  const handleUpsertRosterRow = async (
    row: RosterTableRow,
    patch: Partial<
      Pick<
        MhDailyDutyRecord,
        "team" | "shift" | "workArea" | "vehicleNumber" | "endTime" | "notes"
      >
    >
  ) => {
    const { timestamp } = formatForkliftNowTimestamp();
    const supervisorLabel = getActiveRecorderDisplay("Supervisor").label;
    const nextShift = patch.shift ?? row.shift;
    const nextEndTime =
      patch.endTime !== undefined
        ? patch.endTime
        : patch.shift
        ? normalizeEndTimeForShift(patch.shift, row.endTime)
        : row.endTime;

    const updatedRecord: MhDailyDutyRecord = {
      id: row.dutyId,
      workingDate: selectedDate,
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      shift: nextShift,
      vehicleNumber: patch.vehicleNumber ?? row.vehicleNumber,
      workArea: patch.workArea ?? row.workArea,
      team: patch.team ?? row.team,
      endTime: nextEndTime,
      notes:
        patch.notes !== undefined
          ? patch.notes.trim() || undefined
          : row.notes.trim() || undefined,
      supervisorName: supervisorLabel,
      createdAt: row.existingRecord?.createdAt || timestamp,
      updatedAt: timestamp,
    };

    const cleanNameKey = row.employeeName.trim().toLowerCase();
    setAllDuties((prev) => {
      const remaining = prev.filter(
        (d) =>
          d.id !== updatedRecord.id &&
          !(
            d.workingDate === selectedDate &&
            d.employeeName.trim().toLowerCase() === cleanNameKey
          )
      );
      return [updatedRecord, ...remaining];
    });

    const savedOk = await saveMhDailyDutyToCloud(updatedRecord);
    if (!savedOk) {
      setFeedback({
        type: "error",
        text: `ไม่สามารถบันทึกการเปลี่ยนแปลงของ ${row.employeeName} ลงฐานข้อมูลกลางได้ กรุณาลองใหม่อีกครั้ง`,
      });
    }
    void appendWmsActivityLog({
      module: "Manpower Planning",
      sectionId: "fleet_ops",
      reference: selectedDate,
      activity: `กำหนดงาน ${row.employeeName} (${updatedRecord.team} · ${updatedRecord.shift} · รถ ${updatedRecord.vehicleNumber} · ${updatedRecord.workArea} · เลิกงาน ${updatedRecord.endTime})`,
      status: "Completed",
    });
  };

  // Add a new work area option (from a row cell or from the header manager)
  const handleAddWorkAreaOption = async (rawAreaName: string, targetRow?: RosterTableRow) => {
    const cleanArea = rawAreaName.trim().replace(/\s+/g, " ");
    if (!cleanArea || cleanArea === "-") {
      setFeedback({ type: "error", text: "กรุณาระบุชื่อพื้นที่รับผิดชอบที่ต้องการเพิ่ม" });
      return;
    }

    const lowerKey = cleanArea.toLowerCase();
    const existingVisible = workAreaOptions.find(
      (opt) => opt.trim().toLowerCase() === lowerKey
    );
    const matchedTrailerGroup = trailerDescriptionGroups.find(
      (opt) => opt.trim().toLowerCase() === lowerKey
    );
    const resolvedArea = existingVisible || matchedTrailerGroup || cleanArea;

    // Unhide if it was previously hidden
    if (hiddenWorkAreaKeys.some((k) => k.trim().toLowerCase() === lowerKey)) {
      const nextHidden = hiddenWorkAreaKeys.filter((k) => k.trim().toLowerCase() !== lowerKey);
      setHiddenWorkAreaKeys(nextHidden);
      saveStringArrayToStorage(HIDDEN_TRAILER_WORK_AREAS_STORAGE_KEY, nextHidden);
    }

    // Add to custom list only if not already provided by trailer groups
    if (
      !matchedTrailerGroup &&
      !customAddedWorkAreas.some((opt) => opt.trim().toLowerCase() === lowerKey)
    ) {
      const nextCustom = [...customAddedWorkAreas, cleanArea];
      setCustomAddedWorkAreas(nextCustom);
      saveStringArrayToStorage(CUSTOM_ADDED_WORK_AREAS_STORAGE_KEY, nextCustom);
    }

    setAddingWorkAreaForRow(null);
    setNewWorkAreaText("");
    setHeaderNewWorkAreaText("");

    if (targetRow) {
      await handleUpsertRosterRow(targetRow, { workArea: resolvedArea });
      setFeedback({
        type: "success",
        text: `เพิ่มพื้นที่รับผิดชอบ "${resolvedArea}" และกำหนดให้ ${targetRow.employeeName} เรียบร้อยแล้ว`,
      });
    } else {
      setFeedback({
        type: "success",
        text: `เพิ่มพื้นที่รับผิดชอบ "${resolvedArea}" เข้าในรายการเรียบร้อยแล้ว`,
      });
    }
  };

  // Delete a work area option from the list (and clear/update the row if triggered from a row)
  const handleDeleteWorkAreaOption = async (areaToDelete: string, targetRow?: RosterTableRow) => {
    const cleanTarget = String(areaToDelete || "").trim();
    if (!cleanTarget || cleanTarget === "-") {
      if (targetRow && targetRow.workArea !== "-") {
        await handleUpsertRosterRow(targetRow, { workArea: "-" });
      }
      return;
    }

    const lowerKey = cleanTarget.toLowerCase();
    const nextCustom = customAddedWorkAreas.filter(
      (opt) => opt.trim().toLowerCase() !== lowerKey
    );
    if (nextCustom.length !== customAddedWorkAreas.length) {
      setCustomAddedWorkAreas(nextCustom);
      saveStringArrayToStorage(CUSTOM_ADDED_WORK_AREAS_STORAGE_KEY, nextCustom);
    }

    const baseGroups =
      trailerDescriptionGroups.length > 0 ? trailerDescriptionGroups : [...MH_WORK_AREAS];
    if (
      baseGroups.some((opt) => opt.trim().toLowerCase() === lowerKey) &&
      !hiddenWorkAreaKeys.some((k) => k.trim().toLowerCase() === lowerKey)
    ) {
      const nextHidden = [...hiddenWorkAreaKeys, lowerKey];
      setHiddenWorkAreaKeys(nextHidden);
      saveStringArrayToStorage(HIDDEN_TRAILER_WORK_AREAS_STORAGE_KEY, nextHidden);
    }

    if (targetRow) {
      const remainingOptions = workAreaOptions.filter(
        (opt) => opt.trim().toLowerCase() !== lowerKey
      );
      const fallbackArea = remainingOptions[0] || "-";
      await handleUpsertRosterRow(targetRow, { workArea: fallbackArea });
    }

    setFeedback({
      type: "success",
      text: `ลบพื้นที่รับผิดชอบ "${cleanTarget}" ออกจากตัวเลือกเรียบร้อยแล้ว`,
    });
  };

  const handleRestoreDefaultWorkAreas = () => {
    setCustomAddedWorkAreas([]);
    setHiddenWorkAreaKeys([]);
    saveStringArrayToStorage(CUSTOM_ADDED_WORK_AREAS_STORAGE_KEY, []);
    saveStringArrayToStorage(HIDDEN_TRAILER_WORK_AREAS_STORAGE_KEY, []);
    setFeedback({
      type: "success",
      text: "คืนค่าตัวเลือกพื้นที่รับผิดชอบตามกลุ่ม Vehicle Description ของหางลาก TTL- เรียบร้อยแล้ว",
    });
  };

  const handleAssignAllUnassigned = async () => {
    const unassignedRows = allRosterRows.filter(
      (r) => !r.isAssigned && r.scheduledShift !== "off"
    );
    const skippedOffCount = allRosterRows.filter(
      (r) => !r.isAssigned && r.scheduledShift === "off"
    ).length;

    if (unassignedRows.length === 0) {
      if (skippedOffCount > 0) {
        setFeedback({
          type: "success",
          text: `พนักงานที่เหลือ ${skippedOffCount} คน เป็นวันหยุดตามตารางกะทำงาน`,
        });
      }
      return;
    }

    setIsSaving(true);
    try {
      const { timestamp } = formatForkliftNowTimestamp();
      const supervisorLabel = getActiveRecorderDisplay("Supervisor").label;
      const newRecords: MhDailyDutyRecord[] = unassignedRows.map((row) => ({
        id: row.dutyId,
        workingDate: selectedDate,
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        shift: row.shift,
        vehicleNumber: row.vehicleNumber,
        workArea: row.workArea,
        team: row.team,
        endTime: row.endTime,
        notes: row.notes.trim() || undefined,
        supervisorName: supervisorLabel,
        createdAt: timestamp,
        updatedAt: timestamp,
      }));

      const newIds = new Set(newRecords.map((r) => r.id));
      setAllDuties((prev) => [...newRecords, ...prev.filter((d) => !newIds.has(d.id))]);
      await saveMhDailyDutiesBatchToCloud(newRecords);
      setFeedback({
        type: "success",
        text:
          skippedOffCount > 0
            ? `มอบหมายงานตามตารางกะให้พนักงาน ${newRecords.length} คน เรียบร้อยแล้ว (ข้ามวันหยุดตามตารางกะ ${skippedOffCount} คน)`
            : `มอบหมายงานตามตารางกะให้พนักงานที่เหลือ ${newRecords.length} คน เรียบร้อยแล้ว`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncAssignedShiftsFromSchedule = async () => {
    if (outOfSyncShiftRows.length === 0) return;
    setIsSaving(true);
    try {
      const { timestamp } = formatForkliftNowTimestamp();
      const supervisorLabel = getActiveRecorderDisplay("Supervisor").label;
      const updatedRecords: MhDailyDutyRecord[] = outOfSyncShiftRows.map((row) => ({
        id: row.dutyId,
        workingDate: selectedDate,
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        shift: row.shift,
        vehicleNumber: row.vehicleNumber,
        workArea: row.workArea,
        team: row.team,
        endTime: row.endTime,
        notes: row.notes.trim() || undefined,
        supervisorName: supervisorLabel,
        createdAt: row.existingRecord?.createdAt || timestamp,
        updatedAt: timestamp,
      }));

      const updatedIds = new Set(updatedRecords.map((r) => r.id));
      setAllDuties((prev) => [...updatedRecords, ...prev.filter((d) => !updatedIds.has(d.id))]);
      await saveMhDailyDutiesBatchToCloud(updatedRecords);
      setFeedback({
        type: "success",
        text: `บันทึกกะทำงานตามหน้าจัดตารางกะทำงานลงระบบครบ ${updatedRecords.length} คน เรียบร้อยแล้ว`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyPreviousDay = async () => {
    if (!previousCopySource || previousCopySource.rows.length === 0) {
      setFeedback({
        type: "error",
        text: "ไม่พบข้อมูลตารางมอบหมายงานของวันก่อนหน้าสำหรับคัดลอก",
      });
      return;
    }

    setIsSaving(true);
    try {
      const { timestamp } = formatForkliftNowTimestamp();
      const existingNames = new Set(
        dutiesForDate.map((d) => d.employeeName.trim().toLowerCase())
      );

      const newRecords: MhDailyDutyRecord[] = [];
      let skippedOffCount = 0;

      previousCopySource.rows.forEach((src) => {
        const cleanNameKey = src.employeeName.trim().toLowerCase();
        if (existingNames.has(cleanNameKey)) {
          return;
        }
        const matchedEmp = activeEmployees.find(
          (e) =>
            (src.employeeId && e.employeeId === src.employeeId) ||
            e.employeeName.trim().toLowerCase() === cleanNameKey
        );
        const scheduledInfo = resolveScheduledShiftForEmployee(matchedEmp, src.employeeId);
        if (scheduledInfo?.value === "off") {
          skippedOffCount += 1;
          return;
        }
        const resolvedShift = mapScheduledShiftToThai(scheduledInfo?.value) || src.shift;
        const resolvedEndTime = normalizeEndTimeForShift(resolvedShift, src.endTime);

        const newId = buildMhDailyDutyDocId(
          selectedDate,
          src.employeeId || src.employeeName
        );
        newRecords.push({
          id: newId,
          workingDate: selectedDate,
          employeeId: src.employeeId,
          employeeName: src.employeeName,
          workArea: src.workArea,
          vehicleNumber: src.vehicleNumber,
          shift: resolvedShift,
          team: src.team,
          endTime: resolvedEndTime,
          notes: src.notes,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
      });

      if (newRecords.length === 0) {
        setFeedback({
          type: "success",
          text:
            skippedOffCount > 0
              ? `ไม่มีรายการเพิ่มเติมสำหรับคัดลอก (วันหยุดตามตารางกะ ${skippedOffCount} คน)`
              : `พนักงานทุกคนจากวันที่ ${previousCopySource.date} ถูกมอบหมายงานในวันที่ ${selectedDate} ครบแล้ว`,
        });
        return;
      }

      setAllDuties([...newRecords, ...allDuties]);
      await saveMhDailyDutiesBatchToCloud(newRecords);
      setFeedback({
        type: "success",
        text:
          skippedOffCount > 0
            ? `คัดลอกรถและพื้นที่จากวันที่ ${previousCopySource.date} จำนวน ${newRecords.length} คน พร้อมดึงกะทำงานจากจัดตารางกะทำงานแล้ว (ข้ามวันหยุด ${skippedOffCount} คน)`
            : `คัดลอกรถและพื้นที่จากวันที่ ${previousCopySource.date} จำนวน ${newRecords.length} คน พร้อมดึงกะทำงานจากจัดตารางกะทำงานเรียบร้อยแล้ว`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDuty = async (id: string) => {
    setAllDuties(allDuties.filter((d) => d.id !== id));
    setConfirmDeleteId(null);
    await deleteMhDailyDutyFromCloud(id);
    setFeedback({ type: "success", text: "ยกเลิกการมอบหมายงานของพนักงานเรียบร้อยแล้ว" });
  };

  const handleRefreshCloud = async () => {
    setIsRefreshing(true);
    try {
      const [
        latestDuties,
        latestVehicles,
        latestAttendance,
        latestWeekSchedule,
        latestPreStarts,
        latestMaints,
      ] = await Promise.all([
        fetchMhDailyDutiesOnce({
          ...dutyWindowOptions,
          forceRefresh: true,
        }),
        fetchWmsVehiclesOnce(true),
        fetchDailyAttendance(selectedDate).catch(() => attendanceDoc),
        fetchWeeklyShiftSchedule(selectedWeekStart).catch(() => weeklySchedule),
        fetchMhPreStartInspectionsOnce({
          startDate: selectedDate,
          endDate: selectedDate,
          forceRefresh: true,
        }).catch(() => preStartForDate),
        fetchMhMaintenanceOnce(true).catch(() => maintenanceRecords),
      ]);
      setAllDuties(latestDuties);
      if (latestVehicles.length > 0) {
        setFallbackVehicles(latestVehicles);
      }
      setAttendanceDoc(latestAttendance);
      setWeeklySchedule(latestWeekSchedule);
      setPreStartForDate(latestPreStarts);
      setMaintenanceRecords(latestMaints);
      setFeedback({
        type: "success",
        text: `ซิงค์ข้อมูลมอบหมายงาน ตารางกะทำงาน รายงานความพร้อม และตัวเลือกรถ/พื้นที่ล่าสุดแล้ว (${latestVehicles.length} คัน)`,
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="space-y-3 text-[#1d2d3e] dark:text-slate-100">
      {/* Feedback Alert Toast */}
      {feedback && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-2.5 rounded-[6px] border px-3.5 py-2 text-[12px] font-semibold transition ${
            feedback.type === "error"
              ? "border-[#fca5a5] bg-[#fef2f2] text-[#991b1b] dark:border-rose-700/60 dark:bg-rose-950/70 dark:text-rose-200"
              : "border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46] dark:border-emerald-700/60 dark:bg-emerald-950/70 dark:text-emerald-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertTriangle size={14} className="shrink-0 text-[#bb0000] dark:text-rose-400" />
            ) : (
              <CheckCircle2 size={14} className="shrink-0 text-[#107e3e] dark:text-emerald-400" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-[4px] p-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 cursor-pointer dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* =====================================================================
          SECTION 1: COMPACT SAP FIORI HEADER & CONTROL BAR
      ===================================================================== */}
      <section className={FIORI_PANEL}>
        {!compact && (
          <div className={FIORI_PANEL_HEADER}>
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[#087eaf] text-white">
                <Users size={15} />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-[13px] font-bold sm:text-[13.5px] text-[#1d2d3e] dark:text-white">
                  วางแผนกำลังคน
                </h1>
                <p className="truncate text-[11.5px] text-[#556b82] dark:text-slate-400">
                  กำหนดหน้าที่รับผิดชอบพนักงานประจำวันในตารางได้ทันที: 1.กะทำงาน 2.รถที่ขึ้นขับ 3.พื้นที่รับผิดชอบ 4.ทีม A/B/C และ 5.เวลาเลิกงาน
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsOperationReportOpen(true)}
                className={FIORI_BTN_PRIMARY}
                title="เปิดหน้ารายงานการปฏิบัติงานรถยกและรถลาก (Dashboard / Sheet พร้อมพิมพ์ PDF)"
              >
                <FileText size={13} className="shrink-0" />
                <span>รายงานการปฏิบัติงานรถยกและรถลาก</span>
              </button>

              <button
                type="button"
                onClick={handleCopyPreviousDay}
                disabled={isSaving || !previousCopySource}
                title={
                  previousCopySource
                    ? `คัดลอกข้อมูลจากวันที่ ${previousCopySource.date} (${previousCopySource.rows.length} คน)`
                    : "ยังไม่มีข้อมูลวันก่อนหน้าให้คัดลอก"
                }
                className={FIORI_BTN_SECONDARY}
              >
                <Copy size={13} className="shrink-0" />
                <span>คัดลอกวันก่อนหน้า</span>
                {previousCopySource && (
                  <span className="font-mono text-[11px] opacity-80 tabular-nums">
                    ({previousCopySource.date})
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleRefreshCloud}
                disabled={isRefreshing}
                className={FIORI_BTN_SECONDARY}
              >
                <RefreshCw size={13} className={isRefreshing ? "animate-spin shrink-0" : "shrink-0"} />
                <span>รีเฟรช</span>
              </button>
            </div>
          </div>
        )}

        {/* Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white px-4 py-2.5 dark:bg-[#111e38]">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-4">
            {/* Working Date Picker */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="duty-working-date"
                className="flex items-center gap-1.5 text-[12px] font-semibold text-[#32363a] dark:text-slate-200 whitespace-nowrap"
              >
                <Calendar size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <span>วันที่ปฏิบัติงาน</span>
              </label>
              <input
                id="duty-working-date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className={`${FIORI_CONTROL_INPUT} w-[142px] font-mono tabular-nums dark:[color-scheme:dark]`}
              />
              {selectedDate !== getTodayYmd() && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(getTodayYmd())}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  วันนี้
                </button>
              )}
            </div>

            {/* Shift Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setFilterShift((prev) => (prev === "กะเช้า" ? "All" : "กะเช้า"))
                }
                className={filterShift === "กะเช้า" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY}
                title="คลิกเพื่อกรองตารางเฉพาะกะเช้า"
              >
                <Sun size={13} className="shrink-0" />
                <span className="tabular-nums">
                  กะเช้า ({shiftCounts["กะเช้า"] || 0} คน)
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFilterShift((prev) => (prev === "กะดึก" ? "All" : "กะดึก"))
                }
                className={filterShift === "กะดึก" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY}
                title="คลิกเพื่อกรองตารางเฉพาะกะดึก"
              >
                <Moon size={13} className="shrink-0" />
                <span className="tabular-nums">
                  กะดึก ({shiftCounts["กะดึก"] || 0} คน)
                </span>
              </button>
            </div>
          </div>

          {compact && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsOperationReportOpen(true)}
                className={FIORI_BTN_PRIMARY}
                title="เปิดหน้ารายงานการปฏิบัติงานรถยกและรถลาก"
              >
                <FileText size={13} className="shrink-0" />
                <span>รายงานรถยก/รถลาก</span>
              </button>
              <button
                type="button"
                onClick={handleCopyPreviousDay}
                disabled={isSaving || !previousCopySource}
                className={FIORI_BTN_SECONDARY}
              >
                <Copy size={13} className="shrink-0" />
                <span>คัดลอกวันก่อนหน้า</span>
              </button>
              <button
                type="button"
                onClick={handleRefreshCloud}
                disabled={isRefreshing}
                className={FIORI_BTN_SECONDARY}
              >
                <RefreshCw size={13} className={isRefreshing ? "animate-spin shrink-0" : "shrink-0"} />
                <span>รีเฟรช</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          SECTION 2: COMPACT 5-COLUMN SAP FIORI KPI STRIP (Matched with TransportOperations)
      ===================================================================== */}
      <section aria-label="สรุปกำลังคนประจำวัน" className={FIORI_PANEL}>
        <div className="grid grid-cols-2 divide-y divide-[#e5ebf0] sm:divide-x sm:divide-y-0 lg:grid-cols-5 dark:divide-[#1e3a5f]">
          {/* KPI 1: มอบหมายงานแล้ว */}
          <button
            type="button"
            onClick={() => {
              setFilterTeam("All");
              setFilterShift("All");
              setFilterStatus((prev) => (prev === "assigned" ? "all" : "assigned"));
            }}
            className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer sm:px-4 sm:py-3 ${
              filterStatus === "assigned"
                ? "bg-[#edf7fb] dark:bg-[#152b4f]"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
              <span className="truncate">
                มอบหมายงานแล้ว {filterStatus === "assigned" ? "(กรอง)" : ""}
              </span>
              <span className="shrink-0 font-mono text-[11px] font-bold text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                {assignedPercent}%
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                {assignedCount}
              </span>
              <span className="text-[11.5px] font-medium text-[#5b738b] dark:text-[#8d99a6]">
                / {totalEmployeeCount} คน
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#e5ebf0] dark:bg-[#1e3a5f]">
              <div
                className="h-full bg-[#087eaf] transition-all dark:bg-[#38bdf8]"
                style={{ width: `${Math.min(100, Math.max(0, assignedPercent))}%` }}
              />
            </div>
          </button>

          {/* KPI 2: ยังไม่ได้จัดทีม */}
          <button
            type="button"
            onClick={() => {
              setFilterTeam("All");
              setFilterShift("All");
              setFilterStatus((prev) => (prev === "unassigned" ? "all" : "unassigned"));
            }}
            className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer sm:px-4 sm:py-3 ${
              filterStatus === "unassigned"
                ? "bg-[#fffbeb] dark:bg-amber-950/40"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className="truncate text-[11.5px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
              ยังไม่ได้จัดทีม {filterStatus === "unassigned" ? "(กรอง)" : ""}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#c35500] dark:text-amber-400">
                {unassignedCount}
              </span>
              <span className="text-[11.5px] font-medium text-[#5b738b] dark:text-[#8d99a6]">
                คน
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-[#5b738b] dark:text-[#8d99a6]">
              คลิกเพื่อกรองพนักงานรอมอบหมาย
            </p>
          </button>

          {/* KPI 3: ทีม A */}
          <button
            type="button"
            onClick={() => {
              setFilterStatus("all");
              setFilterTeam((prev) => (prev === "ทีม A" ? "All" : "ทีม A"));
            }}
            className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer sm:px-4 sm:py-3 ${
              filterTeam === "ทีม A"
                ? "bg-[#edf7fb] dark:bg-[#152b4f]"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className="truncate text-[11.5px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
              ทีม A {filterTeam === "ทีม A" ? "(กรอง)" : ""}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#075985] dark:text-sky-300">
                {teamCounts["ทีม A"] || 0}
              </span>
              <span className="text-[11.5px] font-medium text-[#5b738b] dark:text-[#8d99a6]">
                คน
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-[#5b738b] dark:text-[#8d99a6]">
              คลิกเพื่อกรองเฉพาะทีม A
            </p>
          </button>

          {/* KPI 4: ทีม B */}
          <button
            type="button"
            onClick={() => {
              setFilterStatus("all");
              setFilterTeam((prev) => (prev === "ทีม B" ? "All" : "ทีม B"));
            }}
            className={`px-3.5 py-2.5 text-left transition-colors cursor-pointer sm:px-4 sm:py-3 ${
              filterTeam === "ทีม B"
                ? "bg-[#f3f0ff] dark:bg-indigo-950/40"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className="truncate text-[11.5px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
              ทีม B {filterTeam === "ทีม B" ? "(กรอง)" : ""}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#5b21b6] dark:text-indigo-300">
                {teamCounts["ทีม B"] || 0}
              </span>
              <span className="text-[11.5px] font-medium text-[#5b738b] dark:text-[#8d99a6]">
                คน
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-[#5b738b] dark:text-[#8d99a6]">
              คลิกเพื่อกรองเฉพาะทีม B
            </p>
          </button>

          {/* KPI 5: ทีม C */}
          <button
            type="button"
            onClick={() => {
              setFilterStatus("all");
              setFilterTeam((prev) => (prev === "ทีม C" ? "All" : "ทีม C"));
            }}
            className={`col-span-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer sm:px-4 sm:py-3 lg:col-span-1 ${
              filterTeam === "ทีม C"
                ? "bg-[#ecfdf5] dark:bg-emerald-950/40"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className="truncate text-[11.5px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
              ทีม C {filterTeam === "ทีม C" ? "(กรอง)" : ""}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#107e3e] dark:text-emerald-400">
                {teamCounts["ทีม C"] || 0}
              </span>
              <span className="text-[11.5px] font-medium text-[#5b738b] dark:text-[#8d99a6]">
                คน
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-[#5b738b] dark:text-[#8d99a6]">
              คลิกเพื่อกรองเฉพาะทีม C
            </p>
          </button>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2B: DAILY MANPOWER & FLEET PLANNING EFFICIENCY REPORT
      ===================================================================== */}
      <ManpowerPlanningEfficiencyReport
        selectedDate={selectedDate}
        activeEmployees={activeEmployees}
        allVehicles={effectiveVehicles}
        drivableVehicles={activeVehicles}
        dutiesForDate={effectiveDutiesForDate}
        workAreaOptions={workAreaOptions}
        attendanceDoc={attendanceDoc}
        activeMaintenanceRecords={maintenanceRecords}
        preStartInspectionsForDate={preStartForDate}
        isLoadingSupplemental={isLoadingReportData}
        onFilterUnassigned={() => {
          setFilterTeam("All");
          setFilterShift("All");
          setSearchQuery("");
          setFilterStatus("unassigned");
        }}
        onFocusSearch={(query) => {
          setFilterTeam("All");
          setFilterShift("All");
          setFilterStatus("all");
          setSearchQuery(query);
        }}
      />

      {/* =====================================================================
          SECTION 3: FULL ROSTER & DAILY DUTY ASSIGNMENT TABLE
      ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1d2d3e] dark:text-white">
              ตารางมอบหมายงานประจำวัน
            </h3>
            <span className="text-[11.5px] text-slate-400 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[11.5px] font-bold text-[#087eaf] dark:text-[#38bdf8] tabular-nums">
              {selectedDate}
            </span>
            <span className="text-[11.5px] text-slate-400 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="text-[11.5px] font-medium text-[#556b82] dark:text-slate-400 tabular-nums">
              แสดง {filteredRosterRows.length} / {totalEmployeeCount} คน
            </span>
            {scheduledShiftSummary.fromWeeklyCount > 0 && (
              <>
                <span className="text-[11.5px] text-slate-400 dark:text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-medium text-[#075985] tabular-nums dark:text-[#38bdf8]">
                  ดึงกะจากจัดตารางกะทำงาน (เช้า {scheduledShiftSummary.day} · ดึก {scheduledShiftSummary.night}
                  {scheduledShiftSummary.off > 0 ? ` · หยุด ${scheduledShiftSummary.off}` : ""})
                </span>
              </>
            )}

            {outOfSyncShiftRows.length > 0 && (
              <button
                type="button"
                onClick={handleSyncAssignedShiftsFromSchedule}
                disabled={isSaving}
                className={FIORI_BTN_COMPACT_SECONDARY}
                title="บันทึกกะทำงานที่ดึงมาจากหน้าจัดตารางกะทำงานลงฐานข้อมูลมอบหมายงานทันที"
              >
                <RefreshCw size={11.5} className="shrink-0" />
                <span>บันทึกกะตามตารางกะ ({outOfSyncShiftRows.length} คน)</span>
              </button>
            )}

            {unassignedAssignableCount > 0 && (
              <button
                type="button"
                onClick={handleAssignAllUnassigned}
                disabled={isSaving}
                className={`ml-1 ${FIORI_BTN_COMPACT_PRIMARY}`}
                title="กดเพื่อบันทึกมอบหมายงานตามตารางกะทำงานให้พนักงานที่ยังไม่ได้จัดทีมทั้งหมดทันที"
              >
                <Check size={12} className="shrink-0" />
                <span>มอบหมายทั้งหมด ({unassignedAssignableCount} คน)</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Status Filter Buttons */}
            <div className="inline-flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterStatus("all")}
                className={filterStatus === "all" ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY}
              >
                ทั้งหมด ({totalEmployeeCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus("assigned")}
                className={filterStatus === "assigned" ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY}
              >
                มอบหมายแล้ว ({assignedCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterStatus("unassigned")}
                className={filterStatus === "unassigned" ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY}
              >
                ยังไม่จัดทีม ({unassignedCount})
              </button>
            </div>

            {/* Team Filter Buttons */}
            <div className="inline-flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterTeam("All")}
                className={filterTeam === "All" ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY}
              >
                ทุกทีม
              </button>
              {MH_TEAMS.map((tOpt) => (
                <button
                  key={`flt-${tOpt}`}
                  type="button"
                  onClick={() => setFilterTeam(tOpt)}
                  className={filterTeam === tOpt ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY}
                >
                  {tOpt}
                </button>
              ))}
            </div>

            <select
              value={filterShift}
              onChange={(e) => setFilterShift(e.target.value)}
              aria-label="กรองตามกะทำงาน"
              className={`${FIORI_CONTROL_SELECT} h-[28px] !text-[12px]`}
            >
              <option value="All">ทุกกะทำงาน</option>
              {MH_SHIFTS.map((sOpt) => (
                <option key={sOpt} value={sOpt}>
                  {sOpt}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400 dark:text-slate-400"
              />
              <input
                type="text"
                placeholder="ค้นหาชื่อพนักงาน, รถ, พื้นที่..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`${FIORI_CONTROL_INPUT} h-[28px] w-48 pr-7 pl-7 !text-[12px]`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="ล้างคำค้นหา"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer dark:hover:text-white"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Expandable Work Area Management Bar (เพิ่ม / ลบ พื้นที่รับผิดชอบ) */}
        {isManageWorkAreasOpen && (
          <div className="border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1930]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#075985] dark:text-[#38bdf8]">
                <MapPin size={13} className="shrink-0" />
                <span>
                  จัดการรายการพื้นที่รับผิดชอบ (ดึงจากกลุ่ม Vehicle Description หางลาก TTL- · เพิ่ม / ลบ ตัวเลือกในตาราง)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRestoreDefaultWorkAreas}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                  title="คืนค่าตามกลุ่ม Vehicle Description ของหางลาก TTL-"
                >
                  <RotateCcw size={12} className="shrink-0" />
                  <span>คืนค่าเริ่มต้น</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsManageWorkAreasOpen(false)}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  ปิด
                </button>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {workAreaOptions.map((area) => (
                <span
                  key={`mgr-area-${area}`}
                  className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-2 text-[12px] font-medium text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-100"
                >
                  <span>{area}</span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteWorkAreaOption(area)}
                    className="rounded-[3px] p-0.5 text-[#b91c1c] transition-colors hover:bg-[#fee2e2] cursor-pointer dark:text-[#fca5a5] dark:hover:bg-[#3b121b]"
                    title={`ลบพื้นที่ "${area}"`}
                    aria-label={`ลบพื้นที่ ${area}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}

              <div className="inline-flex items-center gap-1.5">
                <input
                  type="text"
                  value={headerNewWorkAreaText}
                  onChange={(e) => setHeaderNewWorkAreaText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleAddWorkAreaOption(headerNewWorkAreaText);
                    }
                  }}
                  placeholder="พิมพ์ชื่อพื้นที่ใหม่..."
                  className={`${FIORI_CELL_INPUT} w-44`}
                />
                <button
                  type="button"
                  onClick={() => void handleAddWorkAreaOption(headerNewWorkAreaText)}
                  className={FIORI_BTN_COMPACT_PRIMARY}
                >
                  <Plus size={12} className="shrink-0" />
                  <span>เพิ่มพื้นที่</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <div className={`overflow-x-auto ${compact ? "max-h-96 overflow-y-auto" : ""}`}>
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f7f9fb] text-[11.5px] font-semibold text-[#354a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-[#93c5fd]">
                <th className="w-10 px-3 py-2 text-center">#</th>
                <th className="px-3 py-2 whitespace-nowrap">พนักงาน</th>
                <th className="px-3 py-2 whitespace-nowrap">1. กะทำงาน</th>
                <th className="px-3 py-2 whitespace-nowrap">2. รถที่ขึ้นขับ</th>
                <th className="px-3 py-2 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span>3. พื้นที่รับผิดชอบ</span>
                    <button
                      type="button"
                      onClick={() => setIsManageWorkAreasOpen((prev) => !prev)}
                      className={isManageWorkAreasOpen ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY}
                      title="เพิ่มหรือลบรายการพื้นที่รับผิดชอบ"
                    >
                      <Plus size={12} className="shrink-0" />
                      <span>เพิ่ม/ลบ</span>
                    </button>
                  </div>
                </th>
                <th className="px-3 py-2 whitespace-nowrap">4. ทีม A / B / C</th>
                <th className="px-3 py-2 whitespace-nowrap">5. เวลาเลิกงาน</th>
                <th className="px-3 py-2 whitespace-nowrap">หมายเหตุ</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]/70">
              {filteredRosterRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-8 text-center text-[12.5px] text-[#556b82] dark:text-slate-400"
                  >
                    ไม่พบรายชื่อพนักงานที่ตรงกับเงื่อนไขการค้นหาหรือตัวกรอง
                  </td>
                </tr>
              ) : (
                (() => {
                  const renderEmployeeRow = (row: RosterTableRow, indexInGroup: number) => {
                    const noteDraft =
                      draftNotesByKey[row.rowKey] !== undefined
                        ? draftNotesByKey[row.rowKey]
                        : row.notes;

                    return (
                      <tr
                        key={row.rowKey}
                        className={`transition-colors hover:bg-[#eef4fa] dark:hover:bg-[#152646] ${
                          row.isAssigned ? "bg-white dark:bg-[#111e38]" : "bg-[#fafbfc] dark:bg-[#0d1930]/50"
                        }`}
                      >
                        <td className="px-3 py-2 text-center font-mono text-[11.5px] text-[#788fa6] tabular-nums dark:text-slate-400">
                          {indexInGroup}
                        </td>

                        {/* พนักงาน */}
                        <td className="px-3 py-2">
                          {(() => {
                            const attEntry =
                              (row.employeeId
                                ? attendanceEntryByKey.get(row.employeeId.trim().toLowerCase())
                                : undefined) ||
                              attendanceEntryByKey.get(row.employeeName.trim().toLowerCase());
                            const isAway =
                              attEntry &&
                              (attEntry.status === "leave" ||
                                attEntry.status === "absent" ||
                                attEntry.status === "off");
                            const awayText = isAway
                              ? attEntry.status === "leave"
                                ? attEntry.leaveType
                                  ? `ลา (${attEntry.leaveType})`
                                  : "ลา"
                                : attEntry.status === "absent"
                                ? "ขาดงาน"
                                : attEntry.offType || "วันหยุด"
                              : null;

                            return (
                              <div className="flex items-center gap-2">
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                    isAway
                                      ? "border-rose-300 bg-rose-50 text-[#bb0000] dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
                                      : row.isAssigned
                                      ? "border-emerald-300 bg-emerald-50 text-[#107e3e] dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                                      : "border-amber-300 bg-amber-50 text-[#c35500] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
                                  }`}
                                  title={
                                    awayText
                                      ? `สถานะวันนี้: ${awayText}`
                                      : row.isAssigned
                                      ? "มอบหมายงานแล้ว"
                                      : "ยังไม่ได้จัดทีม"
                                  }
                                >
                                  <User size={11} />
                                </span>
                                <div className="min-w-0">
                                  <span className="block text-[12.5px] font-semibold text-[#1d2d3e] whitespace-nowrap dark:text-slate-100">
                                    {row.employeeName}
                                  </span>
                                  {awayText && (
                                    <span className="block text-[10.5px] font-semibold text-[#bb0000] whitespace-nowrap dark:text-rose-400">
                                      {awayText}
                                      {row.isAssigned ? " · มีชื่อในแผน" : ""}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </td>

                        {/* 1. กะทำงาน (ดึงจาก งานบริหารและกำลังพล -> จัดตารางกะทำงาน) */}
                        <td className="px-3 py-2">
                          {(() => {
                            const scheduledTh = mapScheduledShiftToThai(row.scheduledShift);
                            const overrideKey = `${selectedDate}::${row.rowKey}`;
                            return (
                              <div className="flex flex-col gap-0.5">
                                <div className="inline-flex items-center gap-1">
                                  {MH_SHIFTS.map((sOpt) => {
                                    const isMorning = sOpt === "กะเช้า";
                                    const active = row.isAssigned && row.shift === sOpt;
                                    const isScheduledPreview =
                                      !row.isAssigned && scheduledTh === sOpt;
                                    return (
                                      <button
                                        key={`${row.rowKey}-${sOpt}`}
                                        type="button"
                                        onClick={() => {
                                          setManualShiftOverrides((prev) => ({
                                            ...prev,
                                            [overrideKey]: sOpt,
                                          }));
                                          void handleUpsertRosterRow(row, {
                                            shift: sOpt,
                                            endTime: normalizeEndTimeForShift(sOpt, row.endTime),
                                          });
                                        }}
                                        className={
                                          active
                                            ? FIORI_BTN_COMPACT_PRIMARY
                                            : isScheduledPreview
                                            ? `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#edf7fb] text-[#075985] hover:bg-[#dceff8] dark:border-[#38bdf8] dark:bg-[#152b4f] dark:text-[#38bdf8] dark:hover:bg-[#1c3966]`
                                            : FIORI_BTN_COMPACT_SECONDARY
                                        }
                                        title={
                                          isScheduledPreview
                                            ? `กะตามหน้าจัดตารางกะทำงาน (${sOpt}) · คลิกเพื่อมอบหมายงาน`
                                            : `เปลี่ยนเป็น${sOpt}`
                                        }
                                      >
                                        {isMorning ? (
                                          <Sun size={12} className="shrink-0" />
                                        ) : (
                                          <Moon size={12} className="shrink-0" />
                                        )}
                                        <span>{sOpt}</span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {row.scheduledShift === "off" ? (
                                  <span className="text-[10px] font-semibold text-[#b45309] whitespace-nowrap dark:text-amber-400">
                                    ตารางกะ: วันหยุด
                                  </span>
                                ) : row.isManualShiftOverride && scheduledTh ? (
                                  <div className="flex items-center gap-1.5 text-[10px] text-[#b45309] whitespace-nowrap dark:text-amber-400">
                                    <span>ปรับเอง (ตารางกะ: {scheduledTh})</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setManualShiftOverrides((prev) => {
                                          const next = { ...prev };
                                          delete next[overrideKey];
                                          return next;
                                        });
                                        void handleUpsertRosterRow(row, {
                                          shift: scheduledTh,
                                          endTime: normalizeEndTimeForShift(
                                            scheduledTh,
                                            row.endTime
                                          ),
                                        });
                                      }}
                                      className="font-semibold text-[#087eaf] underline underline-offset-2 hover:text-[#075985] cursor-pointer dark:text-[#38bdf8]"
                                    >
                                      คืนค่า
                                    </button>
                                  </div>
                                ) : row.scheduledShiftSource === "weekly_schedule" &&
                                  scheduledTh ? (
                                  <span className="text-[10px] font-medium text-[#5b738b] whitespace-nowrap dark:text-slate-400">
                                    จากจัดตารางกะทำงาน
                                  </span>
                                ) : row.scheduledShiftSource === "employee_profile" &&
                                  scheduledTh ? (
                                  <span className="text-[10px] font-medium text-[#788fa6] whitespace-nowrap dark:text-slate-500">
                                    จากกะหลักพนักงาน
                                  </span>
                                ) : null}
                              </div>
                            );
                          })()}
                        </td>

                        {/* 2. รถที่ขึ้นขับ */}
                        <td className="px-3 py-2">
                          {(() => {
                            const selectedVehCode = String(row.vehicleNumber || "")
                              .trim()
                              .toUpperCase();
                            const selectedVehIssue =
                              row.isAssigned && selectedVehCode && selectedVehCode !== "-"
                                ? unavailableVehicleReasonMap.get(selectedVehCode)
                                : undefined;

                            return (
                              <div>
                                <select
                                  value={row.vehicleNumber}
                                  onChange={(e) =>
                                    handleUpsertRosterRow(row, { vehicleNumber: e.target.value })
                                  }
                                  aria-label={`รถที่ขึ้นขับของ ${row.employeeName}`}
                                  className={`${FIORI_CELL_SELECT} font-mono !font-semibold ${
                                    selectedVehIssue
                                      ? "border-[#ef4444] text-[#bb0000] dark:border-rose-500 dark:text-rose-300"
                                      : row.isAssigned
                                      ? "border-[#8ec5de] text-[#075985] dark:border-[#2a5485] dark:text-[#38bdf8]"
                                      : "text-[#556b82] dark:text-slate-300"
                                  }`}
                                >
                                  <option value="-">-- ไม่ระบุรถ --</option>
                                  {row.vehicleNumber &&
                                    row.vehicleNumber !== "-" &&
                                    !activeVehicles.some(
                                      (v) => v.vehicleId === row.vehicleNumber
                                    ) && (
                                      <option value={row.vehicleNumber}>
                                        {row.vehicleNumber}
                                      </option>
                                    )}
                                  {activeVehicles.map((v) => {
                                    const issue = unavailableVehicleReasonMap.get(
                                      String(v.vehicleId || v.number || "").trim().toUpperCase()
                                    );
                                    return (
                                      <option key={v.id} value={v.vehicleId}>
                                        {issue ? `${v.vehicleId} (${issue})` : v.vehicleId}
                                      </option>
                                    );
                                  })}
                                </select>
                                {selectedVehIssue && (
                                  <span className="mt-0.5 block text-[10px] font-semibold text-[#bb0000] whitespace-nowrap dark:text-rose-400">
                                    รถไม่พร้อม: {selectedVehIssue}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* 3. พื้นที่รับผิดชอบ */}
                        <td className="px-3 py-2">
                          {addingWorkAreaForRow === row.rowKey ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={newWorkAreaText}
                                onChange={(e) => setNewWorkAreaText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void handleAddWorkAreaOption(newWorkAreaText, row);
                                  } else if (e.key === "Escape") {
                                    setAddingWorkAreaForRow(null);
                                    setNewWorkAreaText("");
                                  }
                                }}
                                placeholder="ระบุพื้นที่ใหม่..."
                                autoFocus
                                className={`${FIORI_CELL_INPUT} w-32 border-[#087eaf] dark:border-[#38bdf8]`}
                              />
                              <button
                                type="button"
                                onClick={() => void handleAddWorkAreaOption(newWorkAreaText, row)}
                                className={FIORI_BTN_ICON_PRIMARY}
                                title="บันทึกพื้นที่ใหม่"
                              >
                                <Check size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingWorkAreaForRow(null);
                                  setNewWorkAreaText("");
                                }}
                                className={FIORI_BTN_ICON_SECONDARY}
                                title="ยกเลิก"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <select
                                value={row.workArea}
                                onChange={(e) =>
                                  handleUpsertRosterRow(row, { workArea: e.target.value })
                                }
                                title={row.workArea !== "-" ? row.workArea : "เลือกพื้นที่รับผิดชอบ"}
                                aria-label={`พื้นที่รับผิดชอบของ ${row.employeeName}`}
                                className={`${FIORI_CELL_SELECT} max-w-[230px] !font-semibold ${
                                  row.isAssigned
                                    ? "border-[#8ec5de] text-[#1d2d3e] dark:border-[#2a5485] dark:text-slate-100"
                                    : "text-[#556b82] dark:text-slate-300"
                                }`}
                              >
                                <option value="-">-- ไม่ระบุพื้นที่ --</option>
                                {row.workArea &&
                                  row.workArea !== "-" &&
                                  !workAreaOptions.includes(row.workArea) && (
                                    <option value={row.workArea}>{row.workArea}</option>
                                  )}
                                {workAreaOptions.map((area) => (
                                  <option key={area} value={area}>
                                    {area}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() => {
                                  setAddingWorkAreaForRow(row.rowKey);
                                  setNewWorkAreaText("");
                                }}
                                className={FIORI_BTN_ICON_SECONDARY}
                                title="เพิ่มพื้นที่รับผิดชอบใหม่"
                                aria-label={`เพิ่มพื้นที่รับผิดชอบใหม่ให้ ${row.employeeName}`}
                              >
                                <Plus size={12} />
                              </button>

                              {row.workArea && row.workArea !== "-" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteWorkAreaOption(row.workArea, row)
                                  }
                                  className={FIORI_BTN_ICON_DANGER}
                                  title={`ลบพื้นที่ "${row.workArea}"`}
                                  aria-label={`ลบพื้นที่ ${row.workArea}`}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* 4. ทีม A / B / C */}
                        <td className="px-3 py-2">
                          <div className="inline-flex items-center gap-1">
                            {MH_TEAMS.map((tOpt) => {
                              const active = row.isAssigned && row.team === tOpt;
                              return (
                                <button
                                  key={`${row.rowKey}-${tOpt}`}
                                  type="button"
                                  onClick={() => handleUpsertRosterRow(row, { team: tOpt })}
                                  className={active ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY}
                                >
                                  {tOpt}
                                </button>
                              );
                            })}
                          </div>
                        </td>

                        {/* 5. เวลาเลิกงาน */}
                        <td className="px-3 py-2">
                          <select
                            value={
                              getEndTimesForShift(row.shift).includes(row.endTime || "")
                                ? row.endTime
                                : normalizeEndTimeForShift(row.shift, row.endTime)
                            }
                            onChange={(e) =>
                              handleUpsertRosterRow(row, { endTime: e.target.value })
                            }
                            aria-label={`เวลาเลิกงานของ ${row.employeeName}`}
                            className={`${FIORI_CELL_SELECT} font-mono !font-semibold ${
                              row.isAssigned
                                ? "border-[#8ec5de] text-[#b45309] dark:border-[#2a5485] dark:text-amber-300"
                                : "text-[#556b82] dark:text-slate-300"
                            }`}
                          >
                            {row.endTime &&
                              !getEndTimesForShift(row.shift).includes(row.endTime) && (
                                <option value={row.endTime}>{row.endTime} น.</option>
                              )}
                            {getEndTimesForShift(row.shift).map((timeOpt) => (
                              <option key={`${row.rowKey}-${timeOpt}`} value={timeOpt}>
                                {timeOpt} น.
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* หมายเหตุ */}
                        <td className="min-w-[150px] px-3 py-2">
                          <input
                            type="text"
                            value={noteDraft}
                            placeholder="ระบุหมายเหตุ..."
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftNotesByKey((prev) => ({
                                ...prev,
                                [row.rowKey]: val,
                              }));
                            }}
                            onBlur={() => {
                              if (
                                draftNotesByKey[row.rowKey] !== undefined &&
                                draftNotesByKey[row.rowKey] !== row.notes
                              ) {
                                void handleUpsertRosterRow(row, {
                                  notes: draftNotesByKey[row.rowKey],
                                });
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                            }}
                            className={`${FIORI_CELL_INPUT} w-full`}
                          />
                        </td>

                        {/* จัดการ */}
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {row.isAssigned ? (
                            <div className="inline-flex items-center gap-1">
                              <span className="inline-flex h-[28px] items-center gap-1 rounded-[4px] border border-emerald-300 bg-emerald-50 px-2.5 text-[11.5px] font-semibold text-[#107e3e] dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                                <Check size={12} className="shrink-0" />
                                <span>จัดทีมแล้ว</span>
                              </span>

                              {confirmDeleteId === row.dutyId ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDuty(row.dutyId)}
                                  className={FIORI_BTN_COMPACT_DANGER_SOLID}
                                >
                                  ยืนยันยกเลิก
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(row.dutyId)}
                                  className={FIORI_BTN_ICON_DANGER}
                                  title="ยกเลิกการมอบหมายงานของพนักงานคนนี้"
                                  aria-label={`ยกเลิกงานของ ${row.employeeName}`}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleUpsertRosterRow(row, {})}
                              className={FIORI_BTN_COMPACT_PRIMARY}
                              title="กดเพื่อยืนยันการมอบหมายงานตามค่าในแถวนี้"
                            >
                              <Check size={12} className="shrink-0" />
                              <span>มอบหมาย</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  };

                  const shiftGroups = MH_SHIFTS.map((shiftName) => {
                    const shiftRows = filteredRosterRows.filter(
                      (r) => r.isAssigned && r.shift === shiftName
                    );
                    const teamSubgroups = MH_TEAMS.map((teamName) => ({
                      teamName,
                      rows: shiftRows.filter((r) => r.team === teamName),
                    })).filter((tg) => tg.rows.length > 0);
                    return {
                      shiftName,
                      totalInShift: shiftRows.length,
                      teamSubgroups,
                    };
                  }).filter((sg) => sg.totalInShift > 0);

                  const unassignedRows = filteredRosterRows.filter((r) => !r.isAssigned);

                  return (
                    <>
                      {/* 1. กลุ่มหลักตามกะทำงาน -> กลุ่มย่อยตามทีม A / B / C */}
                      {shiftGroups.map((sg) => {
                        const isMorning = sg.shiftName === "กะเช้า";
                        return (
                          <React.Fragment key={`shift-grp-${sg.shiftName}`}>
                            {/* Main Group Header: กะทำงาน */}
                            <tr
                              className={
                                isMorning
                                  ? "border-y border-[#cce4f2] bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0f2445]"
                                  : "border-y border-[#d6d3f5] bg-[#f3f2fd] dark:border-[#2a3166] dark:bg-[#151e45]"
                              }
                            >
                              <td colSpan={9} className="px-3.5 py-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`flex h-6 w-6 items-center justify-center rounded-[4px] border ${
                                        isMorning
                                          ? "border-amber-300 bg-amber-50 text-[#b45309] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
                                          : "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300"
                                      }`}
                                    >
                                      {isMorning ? <Sun size={13} /> : <Moon size={13} />}
                                    </span>
                                    <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
                                      กลุ่มกะทำงาน: {sg.shiftName}
                                    </span>
                                    <span className="rounded-[4px] border border-[#b9c9d2] bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#075985] tabular-nums dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-[#38bdf8]">
                                      รวม {sg.totalInShift} คน
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                                    {sg.teamSubgroups.map((tg) => {
                                      const pillClass =
                                        tg.teamName === "ทีม A"
                                          ? "border-sky-300 bg-white text-[#075985] dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200"
                                          : tg.teamName === "ทีม B"
                                          ? "border-indigo-300 bg-white text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200"
                                          : "border-emerald-300 bg-white text-[#107e3e] dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200";
                                      return (
                                        <span
                                          key={`summary-${sg.shiftName}-${tg.teamName}`}
                                          className={`rounded-[4px] border px-2 py-0.5 tabular-nums ${pillClass}`}
                                        >
                                          {tg.teamName}: {tg.rows.length} คน
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              </td>
                            </tr>

                            {/* Sub-groups: ทีม A / ทีม B / ทีม C */}
                            {sg.teamSubgroups.map((tg) => {
                              const teamLetter = tg.teamName.replace("ทีม ", "").trim();
                              const subHeaderStyle =
                                tg.teamName === "ทีม A"
                                  ? {
                                      rowBg: "border-y border-[#e2edf4] bg-[#f7fbfe] dark:border-[#1e3a5f] dark:bg-[#0d1f3d]",
                                      badge: "border-[#087eaf] bg-[#087eaf] text-white",
                                      text: "text-[#075985] dark:text-sky-300",
                                      countBadge:
                                        "border-[#b9c9d2] bg-white text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-sky-300",
                                    }
                                  : tg.teamName === "ทีม B"
                                  ? {
                                      rowBg: "border-y border-[#e7e4f8] bg-[#faf9ff] dark:border-[#262b5c] dark:bg-[#13193b]",
                                      badge: "border-indigo-600 bg-indigo-600 text-white",
                                      text: "text-indigo-800 dark:text-indigo-300",
                                      countBadge:
                                        "border-indigo-200 bg-white text-indigo-700 dark:border-indigo-500/40 dark:bg-[#0c1930] dark:text-indigo-300",
                                    }
                                  : {
                                      rowBg: "border-y border-[#d8f1e5] bg-[#f5fcf8] dark:border-[#17403a] dark:bg-[#0b232a]",
                                      badge: "border-[#107e3e] bg-[#107e3e] text-white",
                                      text: "text-[#107e3e] dark:text-emerald-300",
                                      countBadge:
                                        "border-emerald-200 bg-white text-[#107e3e] dark:border-emerald-500/40 dark:bg-[#0c1930] dark:text-emerald-300",
                                    };

                              return (
                                <React.Fragment
                                  key={`team-subgrp-${sg.shiftName}-${tg.teamName}`}
                                >
                                  <tr className={subHeaderStyle.rowBg}>
                                    <td colSpan={9} className="py-1.5 pr-3 pl-6">
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[3px] border font-mono text-[10.5px] font-bold ${subHeaderStyle.badge}`}
                                        >
                                          {teamLetter}
                                        </span>
                                        <span className={`text-[12px] font-bold ${subHeaderStyle.text}`}>
                                          กลุ่มย่อย{tg.teamName} ({sg.shiftName})
                                        </span>
                                        <span
                                          className={`rounded-[4px] border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums ${subHeaderStyle.countBadge}`}
                                        >
                                          {tg.rows.length} คน
                                        </span>
                                      </div>
                                    </td>
                                  </tr>

                                  {tg.rows.map((row, idx) =>
                                    renderEmployeeRow(row, idx + 1)
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </React.Fragment>
                        );
                      })}

                      {/* 2. กลุ่มพนักงานที่ยังไม่ได้จัดทีม / รอมอบหมายงาน */}
                      {unassignedRows.length > 0 && (
                        <React.Fragment key="unassigned-group">
                          <tr className="border-y border-amber-200 bg-[#fffbeb] dark:border-amber-700/50 dark:bg-amber-950/35">
                            <td colSpan={9} className="px-3.5 py-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="flex h-6 w-6 items-center justify-center rounded-[4px] border border-amber-300 bg-amber-100 text-[#b45309] dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300">
                                    <Clock size={13} />
                                  </span>
                                  <span className="text-[12.5px] font-bold text-amber-900 dark:text-amber-200">
                                    ยังไม่ได้จัดทีม / รอมอบหมายงาน
                                  </span>
                                  <span className="rounded-[4px] border border-amber-300 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#b45309] tabular-nums dark:border-amber-500/40 dark:bg-[#0c1930] dark:text-amber-300">
                                    {unassignedRows.length} คน
                                  </span>
                                </div>
                                <span className="text-[11px] font-medium text-amber-800/80 dark:text-amber-300/80">
                                  คลิกเลือกกะทำงาน หรือ ทีม A / B / C ในแถวเพื่อจัดเข้ากลุ่มทันที
                                </span>
                              </div>
                            </td>
                          </tr>

                          {unassignedRows.map((row, idx) =>
                            renderEmployeeRow(row, idx + 1)
                          )}
                        </React.Fragment>
                      )}
                    </>
                  );
                })()
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: หน้ารายงานการปฏิบัติงานรถยกและรถลาก */}
      <ForkliftTractorOperationReportModal
        isOpen={isOperationReportOpen}
        onClose={() => setIsOperationReportOpen(false)}
        selectedDate={selectedDate}
        initialShift={filterShift === "กะดึก" ? "กะดึก" : "กะเช้า"}
        dutiesForDate={effectiveDutiesForDate}
        allEmployees={activeEmployees}
        vehicles={vehicles}
        onUpdateDutyNote={(dutyId, notes) => {
          setAllDuties((prev) =>
            prev.map((d) => (d.id === dutyId ? { ...d, notes } : d))
          );
        }}
      />
    </div>
  );
}
