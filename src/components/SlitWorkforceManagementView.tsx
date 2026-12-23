/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";
import {
  Users,
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  Check,
  FileSpreadsheet,
  Sun,
  Moon,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Calendar,
  CalendarClock,
  RefreshCw,
  BarChart3,
} from "lucide-react";
import { SlitWorkforceInfographicReport } from "./SlitWorkforceInfographicReport";
import {
  subscribeToWmsEmployees,
  getActiveRecorderDisplay,
} from "../services/authWorkforceService";
import {
  SlitWorkforceAssignment,
  SlitWorkforceMachineGroup,
  SlitWorkforceShift,
  SlitWorkforceStatus,
  getAssignmentMachineGroups,
  inferMachineGroupFromCode,
  loadCachedSlitWorkforceAssignments,
  subscribeSlitWorkforceAssignments,
  saveSlitWorkforceAssignment,
  deleteSlitWorkforceAssignment,
} from "../services/slitWorkforceService";
import {
  addDaysToYmd,
  fetchWeeklyShiftSchedule,
  getWeekStartYmd,
  loadCachedWeeklyShiftSchedule,
  parseLocalYmd,
  subscribeWeeklyShiftSchedule,
  WeeklyShiftScheduleDoc,
} from "../services/weeklyShiftScheduleService";
import {
  AdminResolvedShiftSource,
  AdminResolvedShiftState,
  AdminResolvedShiftValue,
  buildNormalizedWeeklyShiftMap,
  resolveAdminShiftForDate,
  resolveEffectiveSlitRowShift,
} from "../utils/slitAdminShiftSync";
import type { Employee } from "../types/officer";
import { isMhDepartment } from "../data/officerData";
import { compareEmployeesByPosition } from "../utils/positionOrder";

interface SlitWorkforceManagementViewProps {
  isThai?: boolean;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
  onNavigateToAdminShiftSchedule?: () => void;
}

const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";

const FIORI_PANEL_HEADER =
  "flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-2.5 py-2 sm:px-3.5 sm:py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";

const FIORI_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;

const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_SUCCESS = `${FIORI_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0d6933] hover:border-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:text-white dark:hover:bg-emerald-700 dark:hover:border-emerald-700`;

const FIORI_BTN_DATE_ICON =
  "inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_ICON_BASE =
  "inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border !text-[11px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_ICON_SECONDARY = `${FIORI_BTN_ICON_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_ICON_DANGER = `${FIORI_BTN_ICON_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;

const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[24px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;

const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_CONTROL_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] px-2.5 !text-[12px] font-medium text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";

const FIORI_INLINE_SELECT =
  "h-[28px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] px-2 !text-[11.5px] font-medium text-[#1d2d3e] dark:text-slate-100 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";

const FIORI_MODAL_LABEL =
  "block text-[11px] font-semibold text-[#324a62] dark:text-slate-300 mb-1";

const MACHINE_GROUP_OPTIONS: {
  key: SlitWorkforceMachineGroup;
  labelTh: string;
  labelEn: string;
  machines: string[];
}[] = [
  {
    key: "TM",
    labelTh: "เครื่องผลิตท่อ (TM)",
    labelEn: "Pipe Mill (TM)",
    machines: [
      "TM01",
      "TM02",
      "TM03",
      "TM04",
      "TM05",
      "TM06",
      "TM07",
      "TM08",
      "TM09",
      "TM10",
      "TM11",
      "TM12",
      "TM13",
      "TM14",
    ],
  },
  {
    key: "CF",
    labelTh: "เครื่องตัวซี (CF)",
    labelEn: "C-Channel (CF)",
    machines: ["CF01", "CF02", "CF03", "CF04", "CF05"],
  },
  {
    key: "ML",
    labelTh: "เครื่องมินิ (ML)",
    labelEn: "Mini Line (ML)",
    machines: ["ML01", "ML02"],
  },
  {
    key: "ZF",
    labelTh: "ตัวซีมีขอบ (ZF)",
    labelEn: "Lip Channel (ZF)",
    machines: ["ZF01", "ZF02"],
  },
];

const ALL_SLIT_MACHINE_GROUPS: SlitWorkforceMachineGroup[] = ["TM", "CF", "ML", "ZF"];

const ALL_SLIT_MACHINE_CODES: string[] = MACHINE_GROUP_OPTIONS.flatMap((g) => g.machines);

const GROUP_TO_MACHINES_MAP: Record<SlitWorkforceMachineGroup, string[]> = {
  TM: MACHINE_GROUP_OPTIONS[0].machines,
  CF: MACHINE_GROUP_OPTIONS[1].machines,
  ML: MACHINE_GROUP_OPTIONS[2].machines,
  ZF: MACHINE_GROUP_OPTIONS[3].machines,
};

function sortMachineGroupsCanonical(
  groups: Iterable<SlitWorkforceMachineGroup>
): SlitWorkforceMachineGroup[] {
  const set = new Set<SlitWorkforceMachineGroup>(groups);
  return ALL_SLIT_MACHINE_GROUPS.filter((g) => set.has(g));
}

function sortMachineCodesCanonical(codes: Iterable<string>): string[] {
  const unique = Array.from(
    new Set(
      Array.from(codes)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const orderMap = new Map(ALL_SLIT_MACHINE_CODES.map((code, idx) => [code, idx]));
  return unique.sort((a, b) => {
    const idxA = orderMap.get(a);
    const idxB = orderMap.get(b);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return a.localeCompare(b);
  });
}

function getCoveredMachineCodesForAssignment(
  asn: SlitWorkforceAssignment | undefined
): string[] {
  if (!asn) return [];
  const groups = getAssignmentMachineGroups(asn);
  const specific = sortMachineCodesCanonical(asn.machines || []);
  const covered = new Set<string>(specific);

  groups.forEach((grp) => {
    const hasSpecificInGroup = specific.some(
      (code) => inferMachineGroupFromCode(code) === grp
    );
    if (!hasSpecificInGroup) {
      GROUP_TO_MACHINES_MAP[grp].forEach((code) => covered.add(code));
    }
  });

  return sortMachineCodesCanonical(covered);
}

function doesAssignmentMatchMachineCode(
  asn: SlitWorkforceAssignment | undefined,
  machineCode: string
): boolean {
  if (!asn) return false;
  const target = machineCode.trim().toUpperCase();
  if (!target) return true;
  return getCoveredMachineCodesForAssignment(asn).includes(target);
}

function describeAssignmentMachines(
  asn: SlitWorkforceAssignment | undefined,
  isThai: boolean
): {
  groups: SlitWorkforceMachineGroup[];
  specificCodes: string[];
  isAllMachines: boolean;
  detailText: string;
  compactText: string;
} {
  if (!asn) {
    return {
      groups: [],
      specificCodes: [],
      isAllMachines: false,
      detailText: "",
      compactText: "",
    };
  }
  const groups = getAssignmentMachineGroups(asn);
  const specificCodes = sortMachineCodesCanonical(asn.machines || []);
  const isAllExplicit = ALL_SLIT_MACHINE_CODES.every((c) => specificCodes.includes(c));
  const isAllViaGroups =
    groups.length === ALL_SLIT_MACHINE_GROUPS.length && specificCodes.length === 0;
  const isAllMachines = isAllExplicit || isAllViaGroups;

  if (isAllMachines) {
    const allLabel = isThai
      ? `ทุกเครื่อง (${ALL_SLIT_MACHINE_CODES.length} เครื่อง)`
      : `All Machines (${ALL_SLIT_MACHINE_CODES.length})`;
    return {
      groups,
      specificCodes,
      isAllMachines: true,
      detailText: allLabel,
      compactText: allLabel,
    };
  }

  const segments: string[] = [];
  const fullGroupSegments: string[] = [];

  groups.forEach((grp) => {
    const groupSpecific = specificCodes.filter(
      (code) => inferMachineGroupFromCode(code) === grp
    );
    if (groupSpecific.length > 0) {
      if (groupSpecific.length === GROUP_TO_MACHINES_MAP[grp].length) {
        segments.push(
          isThai ? `${grp} (ครบ ${groupSpecific.length} เครื่อง)` : `${grp} (All ${groupSpecific.length})`
        );
      } else {
        segments.push(groupSpecific.join(", "));
      }
    } else {
      fullGroupSegments.push(grp);
      segments.push(isThai ? `${grp} (ทั้งกลุ่ม)` : `${grp} (Full Group)`);
    }
  });

  // Include any specific machine codes whose prefix didn't match standard groups
  const extraCodes = specificCodes.filter((code) => !inferMachineGroupFromCode(code));
  if (extraCodes.length > 0) {
    segments.push(extraCodes.join(", "));
  }

  const detailText =
    specificCodes.length > 0
      ? fullGroupSegments.length > 0
        ? [
            ...specificCodes,
            ...fullGroupSegments.map((g) => (isThai ? `${g} (ทั้งกลุ่ม)` : `${g} (All)`)),
          ].join(", ")
        : specificCodes.join(", ")
      : groups.length > 0
      ? isThai
        ? `ทั้งกลุ่ม ${groups.join(", ")}`
        : `Full group: ${groups.join(", ")}`
      : "";

  const compactText = segments.join(" · ");

  return {
    groups,
    specificCodes,
    isAllMachines: false,
    detailText,
    compactText,
  };
}

const MACHINE_TO_FAC_AREA: Record<string, string> = {
  TM01: "FAC G",
  TM02: "FAC G",
  TM03: "FAC G",
  TM04: "FAC G",
  TM05: "FAC P",
  TM06: "FAC G",
  TM07: "FAC G",
  TM08: "FAC D",
  TM09: "FAC D",
  TM10: "FAC D",
  TM11: "FAC F",
  TM12: "FAC F",
  TM14: "FAC A",
  CF01: "FAC G",
  CF02: "FAC G",
  CF03: "FAC G",
  CF04: "FAC G",
  CF05: "FAC G",
  ML01: "FAC 21",
  ML02: "FAC 21",
  ZF01: "FAC 21",
  ZF02: "FAC 21",
};

const AREA_BUILDING_OPTIONS = [
  "อาคาร H",
  "อาคาร F",
  "อาคาร E9",
  "อาคาร E10",
  "อาคาร I",
  "FAC A",
  "FAC D",
  "FAC F",
  "FAC G",
  "FAC P",
  "FAC 21",
  "โซนรับเข้า (SM01-SM04)",
  "โซนเตรียมเบิก / หน้าเครื่อง",
];

const DUTY_PRESET_OPTIONS_TH = [
  "รับเข้าเหล็กสลิต (Inbound)",
  "เตรียมเบิกวัตถุดิบ (Pick List / Outbound)",
  "จ่ายงานหน้าเครื่อง (Operator Receive)",
  "ย้าย Layout / จัดเก็บตะกร้า",
  "คืนคลัง / ตรวจสอบสต็อกคงคลัง",
  "ควบคุมเครน / Transfer Car",
  "ตรวจสอบอุปกรณ์และพื้นที่จัดเก็บ",
  "หัวหน้ากะ / ควบคุมการปฏิบัติงาน",
];

const DUTY_PRESET_OPTIONS_EN = [
  "Slit Steel Inbound Receiving",
  "Material Pick List & Outbound Staging",
  "Machine Operator Receiving",
  "Layout Relocation & Basket Storage",
  "Return to Warehouse & Stock Check",
  "Crane / Transfer Car Operation",
  "Equipment & Storage Inspection",
  "Shift Supervisor / Coordination",
];

const THAI_DAY_NAMES = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

function getLocalTodayYMD(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

function getDefaultShift(): SlitWorkforceShift {
  const h = new Date().getHours();
  return h >= 8 && h < 20 ? "day" : "night";
}

function formatThaiDateLabel(ymd: string): string {
  const d = parseLocalYmd(ymd);
  const dayName = THAI_DAY_NAMES[d.getDay()] || "";
  return `วัน${dayName} ${ymd}`;
}

function getEmployeeInitials(name: string): string {
  const cleaned = (name || "").trim();
  if (!cleaned) return "?";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

/**
 * Matches employees belonging to the Film / Slit section from the central employee directory.
 */
function isFilmOrSlitEmployee(emp: Employee): boolean {
  const dept = (emp.department || "").toLowerCase();
  const pos = (emp.jobPosition || "").toLowerCase();

  if (
    dept.includes("ฟิล์ม") ||
    dept.includes("film") ||
    dept.includes("สลิต") ||
    dept.includes("slit")
  ) {
    return true;
  }
  if (
    pos.includes("ฟิล์ม") ||
    pos.includes("film") ||
    pos.includes("สลิต") ||
    pos.includes("slit")
  ) {
    return true;
  }
  // Also include employees explicitly scoped to slit_ops (excluding all-access cross-plant admins)
  if (
    Array.isArray(emp.allowedSections) &&
    emp.allowedSections.includes("slit_ops") &&
    emp.allowedSections.length <= 3 &&
    !dept.includes("coil") &&
    !dept.includes("เหล็กม้วน") &&
    !dept.includes("ssrm") &&
    !dept.includes("rm") &&
    !dept.includes("เหล็กแผ่น") &&
    !isMhDepartment(emp.department) &&
    !dept.includes("fleet") &&
    !dept.includes("material handling")
  ) {
    return true;
  }
  return false;
}

function buildDeterministicAssignmentId(workingDate: string, employeeId: string): string {
  const safeEmp = String(employeeId || "")
    .trim()
    .toUpperCase()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 64);
  const safeDate = String(workingDate || getLocalTodayYMD()).replace(/[^0-9\-]/g, "");
  return `SLIT_WF_${safeDate}_${safeEmp}`.slice(0, 128);
}

interface UnifiedWorkforceRow {
  rowKey: string;
  employee?: Employee;
  employeeId: string;
  employeeName: string;
  department: string;
  photoUrl?: string;
  scheduledShift: AdminResolvedShiftState;
  assignment?: SlitWorkforceAssignment;
  effectiveShift: AdminResolvedShiftValue;
  effectiveShiftSource: AdminResolvedShiftSource;
  isSavedShiftOutOfSync: boolean;
  isExtraAssignmentOnly: boolean;
}

export function SlitWorkforceManagementView({
  isThai = true,
  onLogTransaction,
  onNavigateToAdminShiftSchedule,
}: SlitWorkforceManagementViewProps) {
  const todayYmd = useMemo(() => getLocalTodayYMD(), []);

  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [assignments, setAssignments] = useState<SlitWorkforceAssignment[]>(() =>
    loadCachedSlitWorkforceAssignments()
  );
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyShiftScheduleDoc | null>(() =>
    loadCachedWeeklyShiftSchedule(getWeekStartYmd(todayYmd))
  );
  const [modalWeeklySchedule, setModalWeeklySchedule] =
    useState<WeeklyShiftScheduleDoc | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isSyncingShifts, setIsSyncingShifts] = useState<boolean>(false);
  const [savingRowKeys, setSavingRowKeys] = useState<Record<string, boolean>>({});
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});
  const [inlineFeedback, setInlineFeedback] = useState<string>("");
  const [activeView, setActiveView] = useState<"table" | "infographic">("table");

  // Filter states
  const [departmentScope, setDepartmentScope] = useState<string>("film_slit");
  const [filterShift, setFilterShift] = useState<"all" | AdminResolvedShiftValue>("all");
  const [filterMachineGroup, setFilterMachineGroup] = useState<
    "all" | SlitWorkforceMachineGroup
  >("all");
  const [filterMachineCode, setFilterMachineCode] = useState<string>("all");
  const [filterArea, setFilterArea] = useState<string>("all");
  const [searchKeyword, setSearchKeyword] = useState<string>("");

  // Modal / Form states
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formWorkingDate, setFormWorkingDate] = useState<string>(todayYmd);
  const [formEmployeeMode, setFormEmployeeMode] = useState<"directory" | "custom">("directory");
  const [formSelectedEmpId, setFormSelectedEmpId] = useState<string>("");
  const [formCustomEmpName, setFormCustomEmpName] = useState<string>("");
  const [formCustomEmpId, setFormCustomEmpId] = useState<string>("");
  const [formDepartment, setFormDepartment] = useState<string>("");
  const [formShift, setFormShift] = useState<SlitWorkforceShift>(getDefaultShift());
  const [formAreaMode, setFormAreaMode] = useState<"preset" | "custom">("preset");
  const [formArea, setFormArea] = useState<string>(AREA_BUILDING_OPTIONS[0]);
  const [formCustomArea, setFormCustomArea] = useState<string>("");
  const [formMachineGroups, setFormMachineGroups] = useState<SlitWorkforceMachineGroup[]>(["TM"]);
  const [formSelectedMachines, setFormSelectedMachines] = useState<string[]>([]);
  const [formDutyMode, setFormDutyMode] = useState<"preset" | "custom">("preset");
  const [formDuty, setFormDuty] = useState<string>(DUTY_PRESET_OPTIONS_TH[0]);
  const [formCustomDuty, setFormCustomDuty] = useState<string>("");
  const [formStatus, setFormStatus] = useState<SlitWorkforceStatus>("active");
  const [formNotes, setFormNotes] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);

  const selectedWeekStart = useMemo(() => getWeekStartYmd(selectedDate), [selectedDate]);
  const formWeekStart = useMemo(
    () => getWeekStartYmd(formWorkingDate || selectedDate),
    [formWorkingDate, selectedDate]
  );

  useEffect(() => {
    const unsubWorkforce = subscribeSlitWorkforceAssignments(
      (items) => {
        setAssignments(items);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
    const unsubEmployees = subscribeToWmsEmployees((empList) => {
      setEmployees(empList);
    });
    return () => {
      unsubWorkforce();
      unsubEmployees();
    };
  }, []);

  // Subscribe to Admin Weekly Shift Schedule for the selected date's week
  useEffect(() => {
    const cached = loadCachedWeeklyShiftSchedule(selectedWeekStart);
    setWeeklySchedule(cached);
    const unsubWeek = subscribeWeeklyShiftSchedule(selectedWeekStart, (cloudWeek) => {
      setWeeklySchedule(cloudWeek);
    });
    return () => unsubWeek();
  }, [selectedWeekStart]);

  // Keep modal's shift preview synced with Admin schedule even when editing a different week
  useEffect(() => {
    if (!isFormOpen) return;
    if (formWeekStart === selectedWeekStart) {
      setModalWeeklySchedule(weeklySchedule);
      return;
    }
    let cancelled = false;
    setModalWeeklySchedule(loadCachedWeeklyShiftSchedule(formWeekStart));
    void fetchWeeklyShiftSchedule(formWeekStart).then((doc) => {
      if (!cancelled) setModalWeeklySchedule(doc);
    });
    return () => {
      cancelled = true;
    };
  }, [isFormOpen, formWeekStart, selectedWeekStart, weeklySchedule]);

  useEffect(() => {
    if (!inlineFeedback) return;
    const timer = window.setTimeout(() => setInlineFeedback(""), 2600);
    return () => window.clearTimeout(timer);
  }, [inlineFeedback]);

  const activeEmployees = useMemo(() => {
    return employees
      .filter((e) => e.employmentStatus !== "Inactive")
      .sort(compareEmployeesByPosition);
  }, [employees]);

  const filmSectionEmployees = useMemo(() => {
    return activeEmployees.filter(isFilmOrSlitEmployee);
  }, [activeEmployees]);

  const allEmployeeDepartments = useMemo(() => {
    const set = new Set<string>();
    activeEmployees.forEach((e) => {
      if (e.department?.trim()) set.add(e.department.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [activeEmployees]);

  const employeeLookupById = useMemo(() => {
    const map = new Map<string, Employee>();
    employees.forEach((e) => {
      map.set(e.employeeId.trim().toUpperCase(), e);
    });
    return map;
  }, [employees]);

  const normalizedWeeklyShiftMap = useMemo(
    () => buildNormalizedWeeklyShiftMap(weeklySchedule),
    [weeklySchedule]
  );

  const resolveScheduledShiftForEmployee = useCallback(
    (
      emp: Employee | undefined,
      fallbackEmployeeId?: string
    ): AdminResolvedShiftState => {
      return resolveAdminShiftForDate({
        employee: emp,
        fallbackEmployeeId,
        selectedDate,
        todayYmd,
        weeklySchedule,
        normalizedEntriesMap: normalizedWeeklyShiftMap,
      });
    },
    [selectedDate, todayYmd, weeklySchedule, normalizedWeeklyShiftMap]
  );

  // Resolve Admin shift for the currently selected employee & date inside the modal
  const modalSelectedDirectoryEmployee = useMemo(() => {
    if (formEmployeeMode !== "directory" || !formSelectedEmpId) return undefined;
    return activeEmployees.find((e) => e.employeeId === formSelectedEmpId);
  }, [formEmployeeMode, formSelectedEmpId, activeEmployees]);

  const modalAdminShift = useMemo<AdminResolvedShiftState>(() => {
    if (formEmployeeMode !== "directory") {
      return { shift: formShift, source: "custom_assignment" };
    }
    const activeWeekDoc =
      formWeekStart === selectedWeekStart ? weeklySchedule : modalWeeklySchedule;
    return resolveAdminShiftForDate({
      employee: modalSelectedDirectoryEmployee,
      fallbackEmployeeId: formSelectedEmpId,
      selectedDate: formWorkingDate || selectedDate,
      todayYmd,
      weeklySchedule: activeWeekDoc,
    });
  }, [
    formEmployeeMode,
    formShift,
    formWeekStart,
    selectedWeekStart,
    weeklySchedule,
    modalWeeklySchedule,
    modalSelectedDirectoryEmployee,
    formSelectedEmpId,
    formWorkingDate,
    selectedDate,
    todayYmd,
  ]);

  // Scoped employees displayed directly in the table based on departmentScope
  const scopedRosterEmployees = useMemo(() => {
    if (departmentScope === "film_slit") return filmSectionEmployees;
    if (departmentScope === "all") return activeEmployees;
    return activeEmployees.filter(
      (e) => (e.department || "").trim() === departmentScope
    );
  }, [departmentScope, filmSectionEmployees, activeEmployees]);

  // Assignments strictly for selectedDate
  const assignmentsForDate = useMemo(() => {
    return assignments.filter((a) => a.workingDate === selectedDate);
  }, [assignments, selectedDate]);

  // Build unified rows: every Film/Slit employee appears directly, with shift strictly synced from Admin (งานบริหารและกำลังพล -> จัดตารางกะทำงาน)
  const unifiedRows = useMemo<UnifiedWorkforceRow[]>(() => {
    const matchedAssignmentIds = new Set<string>();
    const rows: UnifiedWorkforceRow[] = [];

    scopedRosterEmployees.forEach((emp) => {
      const empIdUpper = emp.employeeId.trim().toUpperCase();
      const matched = assignmentsForDate.find(
        (a) =>
          (a.employeeId && a.employeeId.trim().toUpperCase() === empIdUpper) ||
          a.employeeName.trim() === emp.employeeName.trim()
      );
      if (matched) matchedAssignmentIds.add(matched.id);

      const scheduled = resolveScheduledShiftForEmployee(emp);
      const resolvedRowShift = resolveEffectiveSlitRowShift({
        adminScheduled: scheduled,
        assignment: matched,
        hasDirectoryEmployee: true,
      });

      rows.push({
        rowKey: `EMP_${empIdUpper}`,
        employee: emp,
        employeeId: emp.employeeId,
        employeeName: emp.employeeName,
        department: emp.department?.trim() || "ส่วนงานฟิล์ม",
        photoUrl: emp.photoUrl,
        scheduledShift: scheduled,
        assignment: matched,
        effectiveShift: resolvedRowShift.effectiveShift,
        effectiveShiftSource: resolvedRowShift.effectiveSource,
        isSavedShiftOutOfSync: resolvedRowShift.isSavedShiftOutOfSync,
        isExtraAssignmentOnly: false,
      });
    });

    // Include any manual/extra assignments saved for selectedDate whose employee is outside the roster filter
    assignmentsForDate.forEach((a) => {
      if (matchedAssignmentIds.has(a.id)) return;
      const empMatch = a.employeeId
        ? employeeLookupById.get(a.employeeId.trim().toUpperCase())
        : undefined;
      const scheduled = resolveScheduledShiftForEmployee(empMatch, a.employeeId);
      const resolvedRowShift = resolveEffectiveSlitRowShift({
        adminScheduled: scheduled,
        assignment: a,
        hasDirectoryEmployee: Boolean(empMatch),
      });
      rows.push({
        rowKey: `ASN_${a.id}`,
        employee: empMatch,
        employeeId: a.employeeId || "",
        employeeName: a.employeeName,
        department: a.department || empMatch?.department?.trim() || "มอบหมายเพิ่มเติม",
        photoUrl: empMatch?.photoUrl,
        scheduledShift: scheduled,
        assignment: a,
        effectiveShift: resolvedRowShift.effectiveShift,
        effectiveShiftSource: resolvedRowShift.effectiveSource,
        isSavedShiftOutOfSync: resolvedRowShift.isSavedShiftOutOfSync,
        isExtraAssignmentOnly: true,
      });
    });

    // Sort: Day shift first, then Night shift, then Unassigned, then Off; within each by standard position hierarchy
    const shiftRank = (s: AdminResolvedShiftValue) =>
      s === "day" ? 0 : s === "night" ? 1 : s === "unassigned" ? 2 : 3;

    return rows.sort((a, b) => {
      const rankDiff = shiftRank(a.effectiveShift) - shiftRank(b.effectiveShift);
      if (rankDiff !== 0) return rankDiff;
      const posDiff = compareEmployeesByPosition(a.employee, b.employee);
      if (posDiff !== 0) return posDiff;
      return a.employeeName.localeCompare(b.employeeName, "th");
    });
  }, [
    scopedRosterEmployees,
    assignmentsForDate,
    resolveScheduledShiftForEmployee,
    employeeLookupById,
  ]);

  const adminShiftSummary = useMemo(() => {
    let day = 0;
    let night = 0;
    let off = 0;
    let unassigned = 0;
    const outOfSyncRows: UnifiedWorkforceRow[] = [];
    unifiedRows.forEach((row) => {
      if (row.effectiveShift === "day") day += 1;
      else if (row.effectiveShift === "night") night += 1;
      else if (row.effectiveShift === "off") off += 1;
      else unassigned += 1;
      if (row.isSavedShiftOutOfSync) outOfSyncRows.push(row);
    });
    return { day, night, off, unassigned, outOfSyncRows };
  }, [unifiedRows]);

  const dutyOptions = isThai ? DUTY_PRESET_OPTIONS_TH : DUTY_PRESET_OPTIONS_EN;

  const availableFilterAreas = useMemo(() => {
    const set = new Set<string>(AREA_BUILDING_OPTIONS);
    assignmentsForDate.forEach((a) => {
      if (a.area && a.area !== "-") set.add(a.area);
    });
    return Array.from(set);
  }, [assignmentsForDate]);

  const filteredRows = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (filterShift !== "all" && row.effectiveShift !== filterShift) return false;

      if (filterMachineGroup !== "all") {
        if (!row.assignment) return false;
        const rowGroups = getAssignmentMachineGroups(row.assignment);
        if (!rowGroups.includes(filterMachineGroup)) return false;
      }

      if (filterMachineCode !== "all") {
        if (!doesAssignmentMatchMachineCode(row.assignment, filterMachineCode)) {
          return false;
        }
      }

      if (filterArea !== "all" && row.assignment?.area !== filterArea) return false;

      if (kw) {
        const rowGroups = row.assignment ? getAssignmentMachineGroups(row.assignment) : [];
        const coveredCodes = getCoveredMachineCodesForAssignment(row.assignment);
        const haystack = [
          row.employeeName,
          row.employeeId,
          row.department,
          row.assignment?.area || "",
          ...rowGroups,
          ...(row.assignment?.machines || []),
          ...coveredCodes,
          row.assignment?.duty || "",
          row.assignment?.notes || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [
    unifiedRows,
    filterShift,
    filterMachineGroup,
    filterMachineCode,
    filterArea,
    searchKeyword,
  ]);

  const summaryStats = useMemo(() => {
    const dayCount = filteredRows.filter((r) => r.effectiveShift === "day").length;
    const nightCount = filteredRows.filter((r) => r.effectiveShift === "night").length;
    const assignedCount = filteredRows.filter((r) => Boolean(r.assignment)).length;
    const groupCounts: Record<SlitWorkforceMachineGroup, number> = {
      TM: 0,
      CF: 0,
      ML: 0,
      ZF: 0,
    };
    filteredRows.forEach((r) => {
      if (!r.assignment) return;
      const groups = getAssignmentMachineGroups(r.assignment);
      groups.forEach((grp) => {
        if (groupCounts[grp] !== undefined) {
          groupCounts[grp] += 1;
        }
      });
    });
    return {
      totalStaff: filteredRows.length,
      assignedCount,
      dayCount,
      nightCount,
      groupCounts,
    };
  }, [filteredRows]);

  // Direct inline save helper for Area / MachineGroups / Duty / Shift on any row
  const handleInlinePatchRow = async (
    row: UnifiedWorkforceRow,
    patch: Partial<{
      shift: SlitWorkforceShift;
      area: string;
      machineGroup: SlitWorkforceMachineGroup;
      machineGroups: SlitWorkforceMachineGroup[];
      machines: string[];
      duty: string;
      status: SlitWorkforceStatus;
    }>,
    feedbackText: string
  ) => {
    const existing = row.assignment;
    const recorder = getActiveRecorderDisplay();
    const nowIso = new Date().toISOString();

    const fallbackShift: SlitWorkforceShift =
      row.effectiveShift === "night"
        ? "night"
        : row.effectiveShift === "day"
        ? "day"
        : getDefaultShift();

    const docId =
      existing?.id ||
      (row.employeeId
        ? buildDeterministicAssignmentId(selectedDate, row.employeeId)
        : `SLIT_WF_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`);

    const existingGroups = existing ? getAssignmentMachineGroups(existing) : (["TM"] as SlitWorkforceMachineGroup[]);
    const resolvedGroups = sortMachineGroupsCanonical(
      patch.machineGroups && patch.machineGroups.length > 0
        ? patch.machineGroups
        : patch.machineGroup
        ? [patch.machineGroup]
        : existingGroups
    );
    const primaryGroup = resolvedGroups[0] || "TM";

    const resolvedMachines = sortMachineCodesCanonical(
      patch.machines !== undefined ? patch.machines : existing?.machines || []
    );

    const adminSyncedShift: SlitWorkforceShift | undefined =
      row.effectiveShift === "night"
        ? "night"
        : row.effectiveShift === "day"
        ? "day"
        : undefined;

    const payload: SlitWorkforceAssignment = {
      id: docId,
      workingDate: selectedDate,
      employeeId: row.employeeId || undefined,
      employeeName: row.employeeName,
      department: row.department || undefined,
      shift: patch.shift ?? adminSyncedShift ?? existing?.shift ?? fallbackShift,
      area: patch.area !== undefined ? patch.area || "-" : existing?.area || "-",
      machineGroup: primaryGroup,
      machineGroups: resolvedGroups,
      machines: resolvedMachines,
      duty: patch.duty !== undefined ? patch.duty || "-" : existing?.duty || "-",
      status: patch.status ?? existing?.status ?? "active",
      notes: existing?.notes,
      assignedBy: existing?.assignedBy || recorder.label,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setSavingRowKeys((prev) => ({ ...prev, [row.rowKey]: true }));
    try {
      await saveSlitWorkforceAssignment(payload);
      setInlineFeedback(feedbackText);
      onLogTransaction?.(
        `มอบหมายกำลังพลสลิต/ฟิล์ม: ${payload.employeeName} · ${payload.area} · ${resolvedGroups.join(", ")} (${payload.duty})`,
        payload.workingDate,
        "Completed"
      );
    } catch (err) {
      console.error(err);
      Swal.fire({
        icon: "error",
        title: isThai ? "บันทึกไม่สำเร็จ" : "Save Failed",
        text: isThai ? "กรุณาลองใหม่อีกครั้ง" : "Please try again.",
      });
    } finally {
      setSavingRowKeys((prev) => ({ ...prev, [row.rowKey]: false }));
    }
  };

  // Batch sync saved slit_workforce_assignments docs whose stored shift differs from Admin's schedule
  const handleSyncOutOfSyncShifts = async () => {
    const targets = adminShiftSummary.outOfSyncRows;
    if (targets.length === 0) return;
    setIsSyncingShifts(true);
    try {
      const nowIso = new Date().toISOString();
      await Promise.all(
        targets.map((row) => {
          if (!row.assignment) return Promise.resolve();
          const nextShift: SlitWorkforceShift =
            row.effectiveShift === "night" ? "night" : "day";
          return saveSlitWorkforceAssignment({
            ...row.assignment,
            shift: nextShift,
            updatedAt: nowIso,
          });
        })
      );
      setInlineFeedback(
        isThai
          ? `อัปเดตกะทำงานตามตารางกะ Admin เรียบร้อย (${targets.length} คน)`
          : `Synced ${targets.length} shifts with Admin schedule`
      );
      onLogTransaction?.(
        `ซิงก์กะทำงานกำลังพลสลิต/ฟิล์มตามตารางกะ Admin จำนวน ${targets.length} คน`,
        selectedDate,
        "Completed"
      );
    } catch (err) {
      console.error(err);
      Swal.fire({
        icon: "error",
        title: isThai ? "ซิงก์กะไม่สำเร็จ" : "Shift Sync Failed",
        text: isThai ? "กรุณาลองใหม่อีกครั้ง" : "Please try again.",
      });
    } finally {
      setIsSyncingShifts(false);
    }
  };

  // Multi-select inline toggle for TM / CF / ML / ZF in the table row
  const handleInlineToggleMachineGroup = async (
    row: UnifiedWorkforceRow,
    grp: SlitWorkforceMachineGroup
  ) => {
    const existing = row.assignment;
    if (!existing) {
      await handleInlinePatchRow(
        row,
        { machineGroup: grp, machineGroups: [grp], machines: [] },
        `บันทึกเครื่องจักร ${row.employeeName} → ${grp}`
      );
      return;
    }

    const currentGroups = getAssignmentMachineGroups(existing);
    const isCurrentlySelected = currentGroups.includes(grp);

    if (isCurrentlySelected) {
      if (currentGroups.length <= 1) {
        setInlineFeedback(
          isThai
            ? `ต้องเลือกอย่างน้อย 1 กลุ่มเครื่องจักร (กดปุ่มดินสอเพื่อระบุรหัสเครื่องย่อย)`
            : `At least 1 machine group is required`
        );
        return;
      }
      const nextGroups = currentGroups.filter((g) => g !== grp);
      const nextMachines = (existing.machines || []).filter(
        (code) => inferMachineGroupFromCode(code) !== grp
      );
      await handleInlinePatchRow(
        row,
        {
          machineGroup: nextGroups[0],
          machineGroups: nextGroups,
          machines: nextMachines,
        },
        `อัปเดตเครื่องจักร ${row.employeeName} → ${nextGroups.join(", ")}`
      );
    } else {
      const nextGroups = sortMachineGroupsCanonical([...currentGroups, grp]);
      await handleInlinePatchRow(
        row,
        {
          machineGroup: nextGroups[0],
          machineGroups: nextGroups,
          machines: existing.machines || [],
        },
        `เพิ่มกลุ่มเครื่องจักร ${row.employeeName} → ${nextGroups.join(", ")}`
      );
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormError(null);
    setFormWorkingDate(selectedDate);
    const defaultList =
      filmSectionEmployees.length > 0 ? filmSectionEmployees : activeEmployees;
    if (defaultList.length > 0) {
      const firstEmp = defaultList[0];
      const resolved = resolveScheduledShiftForEmployee(firstEmp);
      setFormEmployeeMode("directory");
      setFormSelectedEmpId(firstEmp.employeeId);
      setFormDepartment(firstEmp.department || "");
      setFormShift(
        resolved.shift === "day" || resolved.shift === "night"
          ? resolved.shift
          : filterShift === "day" || filterShift === "night"
          ? filterShift
          : getDefaultShift()
      );
      setFormCustomEmpName("");
      setFormCustomEmpId("");
    } else {
      setFormEmployeeMode("custom");
      setFormSelectedEmpId("");
      setFormDepartment("ส่วนงานฟิล์ม");
      setFormShift(
        filterShift === "day" || filterShift === "night" ? filterShift : getDefaultShift()
      );
      setFormCustomEmpName("");
      setFormCustomEmpId("");
    }
    setFormAreaMode("preset");
    setFormArea(
      filterArea !== "all" && AREA_BUILDING_OPTIONS.includes(filterArea)
        ? filterArea
        : AREA_BUILDING_OPTIONS[0]
    );
    setFormCustomArea("");
    const initialMachineCode = filterMachineCode !== "all" ? filterMachineCode : null;
    const initialGroupFromCode = initialMachineCode
      ? inferMachineGroupFromCode(initialMachineCode)
      : null;
    setFormMachineGroups(
      initialGroupFromCode
        ? [initialGroupFromCode]
        : filterMachineGroup !== "all"
        ? [filterMachineGroup]
        : ["TM"]
    );
    setFormSelectedMachines(initialMachineCode ? [initialMachineCode] : []);
    setFormDutyMode("preset");
    setFormDuty(dutyOptions[0]);
    setFormCustomDuty("");
    setFormStatus("active");
    setFormNotes("");
    setIsFormOpen(true);
  };

  const openDetailModalForRow = (row: UnifiedWorkforceRow) => {
    const existing = row.assignment;
    setEditingId(existing?.id || null);
    setFormError(null);
    setFormWorkingDate(existing?.workingDate || selectedDate);

    if (row.employee) {
      setFormEmployeeMode("directory");
      setFormSelectedEmpId(row.employee.employeeId);
      setFormDepartment(row.department);
      setFormCustomEmpName("");
      setFormCustomEmpId("");
    } else {
      setFormEmployeeMode("custom");
      setFormSelectedEmpId("");
      setFormDepartment(row.department);
      setFormCustomEmpName(row.employeeName);
      setFormCustomEmpId(row.employeeId);
    }

    const resolvedShift: SlitWorkforceShift =
      row.effectiveShift === "night"
        ? "night"
        : row.effectiveShift === "day"
        ? "day"
        : existing?.shift || getDefaultShift();
    setFormShift(resolvedShift);

    const existingArea = existing?.area && existing.area !== "-" ? existing.area : "";
    if (!existingArea) {
      setFormAreaMode("preset");
      setFormArea(AREA_BUILDING_OPTIONS[0]);
      setFormCustomArea("");
    } else if (AREA_BUILDING_OPTIONS.includes(existingArea)) {
      setFormAreaMode("preset");
      setFormArea(existingArea);
      setFormCustomArea("");
    } else {
      setFormAreaMode("custom");
      setFormArea(AREA_BUILDING_OPTIONS[0]);
      setFormCustomArea(existingArea);
    }

    setFormMachineGroups(
      existing ? getAssignmentMachineGroups(existing) : ["TM"]
    );
    setFormSelectedMachines(
      Array.isArray(existing?.machines) ? sortMachineCodesCanonical(existing.machines) : []
    );

    const existingDuty = existing?.duty && existing.duty !== "-" ? existing.duty : "";
    if (!existingDuty) {
      setFormDutyMode("preset");
      setFormDuty(dutyOptions[0]);
      setFormCustomDuty("");
    } else if (dutyOptions.includes(existingDuty)) {
      setFormDutyMode("preset");
      setFormDuty(existingDuty);
      setFormCustomDuty("");
    } else {
      setFormDutyMode("custom");
      setFormDuty(dutyOptions[0]);
      setFormCustomDuty(existingDuty);
    }

    setFormStatus(existing?.status || "active");
    setFormNotes(existing?.notes || "");
    setIsFormOpen(true);
  };

  const handleModalSelectEmployee = (empId: string) => {
    setFormSelectedEmpId(empId);
    const emp = activeEmployees.find((e) => e.employeeId === empId);
    if (emp) {
      setFormDepartment(emp.department || "");
      const resolved = resolveScheduledShiftForEmployee(emp);
      if (resolved.shift === "day" || resolved.shift === "night") {
        setFormShift(resolved.shift);
      }
    }
  };

  const handleToggleFormMachineGroup = (group: SlitWorkforceMachineGroup) => {
    setFormMachineGroups((prev) => {
      const exists = prev.includes(group);
      if (exists) {
        // Removing group also clears specific sub-machines from that group
        setFormSelectedMachines((curr) =>
          curr.filter((code) => inferMachineGroupFromCode(code) !== group)
        );
        return prev.filter((g) => g !== group);
      }
      return sortMachineGroupsCanonical([...prev, group]);
    });
  };

  const handleToggleAllMachinesInGroup = (group: SlitWorkforceMachineGroup) => {
    const groupMachines = GROUP_TO_MACHINES_MAP[group];
    const allSelectedInGroup = groupMachines.every((m) =>
      formSelectedMachines.includes(m)
    );

    if (allSelectedInGroup) {
      setFormSelectedMachines((prev) =>
        prev.filter((m) => !groupMachines.includes(m))
      );
    } else {
      setFormMachineGroups((prev) => sortMachineGroupsCanonical([...prev, group]));
      setFormSelectedMachines((prev) =>
        sortMachineCodesCanonical([...prev, ...groupMachines])
      );
    }
  };

  const handleSelectAllSlitMachines = () => {
    const allAlreadySelected = ALL_SLIT_MACHINE_CODES.every((code) =>
      formSelectedMachines.includes(code)
    );
    if (allAlreadySelected) {
      setFormSelectedMachines([]);
      setFormMachineGroups(ALL_SLIT_MACHINE_GROUPS);
    } else {
      setFormMachineGroups(ALL_SLIT_MACHINE_GROUPS);
      setFormSelectedMachines(ALL_SLIT_MACHINE_CODES);
    }
  };

  const handleClearAllFormMachines = () => {
    setFormSelectedMachines([]);
    setFormMachineGroups([]);
  };

  const toggleSpecificMachine = (machineCode: string) => {
    const parentGroup = inferMachineGroupFromCode(machineCode);
    setFormSelectedMachines((prev) => {
      const exists = prev.includes(machineCode);
      const next = exists
        ? prev.filter((m) => m !== machineCode)
        : sortMachineCodesCanonical([...prev, machineCode]);

      if (!exists) {
        if (parentGroup) {
          setFormMachineGroups((curr) =>
            curr.includes(parentGroup)
              ? curr
              : sortMachineGroupsCanonical([...curr, parentGroup])
          );
        }
        if (next.length === 1 && formAreaMode === "preset") {
          const suggestedFac = MACHINE_TO_FAC_AREA[machineCode];
          if (suggestedFac && AREA_BUILDING_OPTIONS.includes(suggestedFac)) {
            setFormArea(suggestedFac);
          }
        }
      }
      return next;
    });
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let resolvedEmpName = "";
    let resolvedEmpId = "";
    let resolvedDept = formDepartment.trim();
    if (formEmployeeMode === "directory") {
      const emp = activeEmployees.find((em) => em.employeeId === formSelectedEmpId);
      if (!emp) {
        setFormError(
          isThai ? "กรุณาเลือกพนักงานที่รับผิดชอบ" : "Please select an employee."
        );
        return;
      }
      resolvedEmpName = emp.employeeName.trim();
      resolvedEmpId = emp.employeeId.trim().toUpperCase();
      resolvedDept = emp.department?.trim() || resolvedDept;
    } else {
      resolvedEmpName = formCustomEmpName.trim();
      resolvedEmpId = formCustomEmpId.trim().toUpperCase();
      if (!resolvedEmpName) {
        setFormError(
          isThai ? "กรุณาระบุชื่อพนักงาน" : "Please enter the employee name."
        );
        return;
      }
    }

    const resolvedArea =
      formAreaMode === "preset" ? formArea.trim() : formCustomArea.trim();
    if (!resolvedArea) {
      setFormError(
        isThai ? "กรุณาระบุพื้นที่ / อาคาร" : "Please specify area / building."
      );
      return;
    }

    const resolvedDuty =
      formDutyMode === "preset" ? formDuty.trim() : formCustomDuty.trim();
    if (!resolvedDuty) {
      setFormError(
        isThai ? "กรุณาระบุหน้าที่รับผิดชอบ" : "Please specify duty / responsibility."
      );
      return;
    }

    const inferredFromMachines = formSelectedMachines
      .map((code) => inferMachineGroupFromCode(code))
      .filter((g): g is SlitWorkforceMachineGroup => Boolean(g));
    const finalMachineGroups = sortMachineGroupsCanonical([
      ...formMachineGroups,
      ...inferredFromMachines,
    ]);
    const finalSelectedMachines = sortMachineCodesCanonical(formSelectedMachines);

    if (finalMachineGroups.length === 0 && finalSelectedMachines.length === 0) {
      setFormError(
        isThai
          ? "กรุณาเลือกเครื่องจักรอย่างน้อย 1 กลุ่ม หรือ 1 รหัสเครื่อง"
          : "Please select at least 1 machine group or machine."
      );
      return;
    }

    const targetDate = formWorkingDate || selectedDate;
    const existing = editingId
      ? assignments.find((a) => a.id === editingId)
      : resolvedEmpId
      ? assignments.find(
          (a) =>
            a.workingDate === targetDate &&
            a.employeeId?.trim().toUpperCase() === resolvedEmpId
        )
      : undefined;

    const recorder = getActiveRecorderDisplay();
    const nowIso = new Date().toISOString();
    const docId =
      existing?.id ||
      (resolvedEmpId
        ? buildDeterministicAssignmentId(targetDate, resolvedEmpId)
        : `SLIT_WF_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`);

    const resolvedPersistShift: SlitWorkforceShift =
      formEmployeeMode === "directory" &&
      (modalAdminShift.shift === "day" || modalAdminShift.shift === "night")
        ? modalAdminShift.shift
        : formShift;

    const payload: SlitWorkforceAssignment = {
      id: docId,
      workingDate: targetDate,
      employeeId: resolvedEmpId || undefined,
      employeeName: resolvedEmpName,
      department: resolvedDept || undefined,
      shift: resolvedPersistShift,
      area: resolvedArea,
      machineGroup: finalMachineGroups[0] || "TM",
      machineGroups: finalMachineGroups.length > 0 ? finalMachineGroups : ["TM"],
      machines: finalSelectedMachines,
      duty: resolvedDuty,
      status: formStatus,
      notes: formNotes.trim() || undefined,
      assignedBy: existing?.assignedBy || recorder.label,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setIsSaving(true);
    try {
      await saveSlitWorkforceAssignment(payload);
      setIsFormOpen(false);
      setEditingId(null);

      const summary = describeAssignmentMachines(payload, isThai);
      const machineLabel =
        summary.isAllMachines
          ? summary.compactText
          : summary.specificCodes.length > 0
          ? `${summary.groups.join(", ")} (${summary.detailText})`
          : summary.groups.join(", ");

      setInlineFeedback(`บันทึก ${payload.employeeName} · ${payload.area} · ${machineLabel}`);
      onLogTransaction?.(
        editingId
          ? `แก้ไขการมอบหมายกำลังพล: ${payload.employeeName} — ${machineLabel} (${payload.duty})`
          : `มอบหมายกำลังพล: ${payload.employeeName} — ${machineLabel} (${payload.duty})`,
        payload.workingDate,
        "Completed"
      );
    } catch (err) {
      console.error(err);
      setFormError(
        isThai
          ? "ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง"
          : "Unable to save assignment. Please try again."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCycleStatus = async (row: UnifiedWorkforceRow) => {
    const existing = row.assignment;
    if (!existing) {
      await handleInlinePatchRow(
        row,
        { status: "active" },
        `เปิดสถานะปฏิบัติงาน: ${row.employeeName}`
      );
      return;
    }
    const nextStatus: SlitWorkforceStatus =
      existing.status === "active"
        ? "completed"
        : existing.status === "completed"
        ? "standby"
        : "active";
    await handleInlinePatchRow(
      row,
      { status: nextStatus },
      `เปลี่ยนสถานะ ${row.employeeName}`
    );
  };

  const handleDeleteAssignment = async (item: SlitWorkforceAssignment) => {
    const result = await Swal.fire({
      title: isThai ? "ยืนยันล้างการมอบหมาย?" : "Clear Assignment?",
      text: isThai
        ? `ต้องการล้างข้อมูลพื้นที่/เครื่องจักร/หน้าที่ของ "${item.employeeName}" ในวันที่ ${item.workingDate} ใช่หรือไม่?`
        : `Clear assignment for "${item.employeeName}" on ${item.workingDate}?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ล้างรายการ" : "Clear",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    });

    if (!result.isConfirmed) return;

    try {
      await deleteSlitWorkforceAssignment(item.id);
      setInlineFeedback(`ล้างการมอบหมายของ ${item.employeeName} แล้ว`);
      onLogTransaction?.(
        `ลบรายการมอบหมายกำลังพล: ${item.employeeName} (${item.machineGroup})`,
        item.workingDate,
        "Completed"
      );
    } catch (err) {
      console.error(err);
      Swal.fire({
        icon: "error",
        title: isThai ? "ลบไม่สำเร็จ" : "Delete Failed",
        text: isThai ? "กรุณาลองใหม่อีกครั้ง" : "Please try again.",
      });
    }
  };

  const handleResetFilters = () => {
    setDepartmentScope("film_slit");
    setFilterShift("all");
    setFilterMachineGroup("all");
    setFilterMachineCode("all");
    setFilterArea("all");
    setSearchKeyword("");
  };

  const handleExportExcel = () => {
    const rows = filteredRows.map((row, idx) => {
      const asn = row.assignment;
      const machineDesc = describeAssignmentMachines(asn, true);
      return {
        "ลำดับ": idx + 1,
        "วันที่ปฏิบัติงาน": selectedDate,
        "รหัสพนักงาน": row.employeeId || "-",
        "ชื่อพนักงาน": row.employeeName,
        "ส่วนงาน": row.department || "-",
        "กะทำงาน":
          row.effectiveShift === "day"
            ? "กะเช้า (08:00-20:00)"
            : row.effectiveShift === "night"
            ? "กะดึก (20:00-08:00)"
            : row.effectiveShift === "off"
            ? "วันหยุด"
            : "ยังไม่ระบุกะ",
        "พื้นที่ / อาคาร": asn?.area && asn.area !== "-" ? asn.area : "-",
        "กลุ่มเครื่องจักร":
          machineDesc.groups.length > 0 ? machineDesc.groups.join(", ") : "-",
        "เครื่องจักรที่รับผิดชอบ": machineDesc.detailText || "-",
        "หน้าที่รับผิดชอบ": asn?.duty && asn.duty !== "-" ? asn.duty : "-",
        "สถานะ": !asn
          ? "ยังไม่มอบหมาย"
          : asn.status === "active"
          ? "ปฏิบัติงาน"
          : asn.status === "standby"
          ? "สแตนด์บาย"
          : "เสร็จสิ้น",
        "หมายเหตุ": asn?.notes || "-",
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Slit_Workforce");
    XLSX.writeFile(wb, `Slit_Workforce_${selectedDate}.xlsx`);
  };

  const renderStatusText = (status?: SlitWorkforceStatus) => {
    if (!status) {
      return (
        <span className="text-[11.5px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
          {isThai ? "รอมอบหมาย" : "Pending"}
        </span>
      );
    }
    if (status === "active") {
      return (
        <span className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          {isThai ? "ปฏิบัติงาน" : "Active"}
        </span>
      );
    }
    if (status === "standby") {
      return (
        <span className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
          {isThai ? "สแตนด์บาย" : "Standby"}
        </span>
      );
    }
    return (
      <span className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
        {isThai ? "เสร็จสิ้น" : "Completed"}
      </span>
    );
  };

  const hasActiveFilters =
    departmentScope !== "film_slit" ||
    filterShift !== "all" ||
    filterMachineGroup !== "all" ||
    filterMachineCode !== "all" ||
    filterArea !== "all" ||
    Boolean(searchKeyword.trim());

  const modalEmployeeList = useMemo(() => {
    const filmSet = new Set(filmSectionEmployees.map((e) => e.employeeId));
    const others = activeEmployees.filter((e) => !filmSet.has(e.employeeId));
    return { film: filmSectionEmployees, others };
  }, [filmSectionEmployees, activeEmployees]);

  if (activeView === "infographic") {
    return (
      <SlitWorkforceInfographicReport
        isThai={isThai}
        selectedDate={selectedDate}
        onChangeDate={setSelectedDate}
        rows={unifiedRows}
        onBackToTable={() => setActiveView("table")}
        onLogTransaction={onLogTransaction}
      />
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Header Bar + Unified Compact KPI Strip */}
      <div className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <Users size={15} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
              <h2 className="text-[13px] sm:text-[13.5px] font-bold text-[#1d2d3e] dark:text-white tracking-tight truncate">
                <span className="sm:hidden">
                  {isThai ? "จัดการกำลังพล" : "Workforce"}
                </span>
                <span className="hidden sm:inline">
                  {isThai
                    ? "จัดการกำลังพล — เหล็กสลิต / ฟิล์ม"
                    : "Workforce Management — Slit / Film"}
                </span>
              </h2>
            </div>

            {selectedDate !== todayYmd && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayYmd)}
                className={FIORI_BTN_COMPACT_SECONDARY.replace("inline-flex", "inline-flex sm:hidden")}
              >
                {isThai ? "วันนี้" : "Today"}
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 w-full sm:w-auto shrink-0">
            {/* Working Date Switcher */}
            <div className="flex sm:inline-flex items-center gap-1 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => addDaysToYmd(d, -1))}
                aria-label={isThai ? "วันก่อนหน้า" : "Previous day"}
                className={FIORI_BTN_DATE_ICON}
              >
                <ChevronLeft size={14} />
              </button>
              <div className="inline-flex flex-1 sm:flex-none justify-center h-[30px] items-center gap-1.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] px-2 focus-within:border-[#087eaf] dark:focus-within:border-[#38bdf8]">
                <Calendar size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label={isThai ? "วันที่ปฏิบัติงาน" : "Working date"}
                  className="bg-transparent !text-[12px] font-mono font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100 outline-none dark:[color-scheme:dark]"
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate((d) => addDaysToYmd(d, 1))}
                aria-label={isThai ? "วันถัดไป" : "Next day"}
                className={FIORI_BTN_DATE_ICON}
              >
                <ChevronRight size={14} />
              </button>

              {selectedDate !== todayYmd && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayYmd)}
                  className={FIORI_BTN_SECONDARY.replace("inline-flex", "hidden sm:inline-flex")}
                >
                  {isThai ? "วันนี้" : "Today"}
                </button>
              )}
            </div>

            {/* Action Buttons: Neat 3-Col Grid on Mobile, Inline Row on Desktop */}
            <div className="grid grid-cols-3 sm:flex sm:items-center gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveView("infographic")}
                className={`${FIORI_BTN_SUCCESS} !px-1.5 sm:!px-2.5 w-full sm:w-auto`}
              >
                <BarChart3 size={13} className="shrink-0" />
                <span className="sm:hidden">{isThai ? "ส่ง LINE" : "LINE"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "รายงาน Infographic (ส่ง LINE)" : "LINE Infographic Report"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredRows.length === 0}
                className={`${FIORI_BTN_SECONDARY} !px-1.5 sm:!px-2.5 w-full sm:w-auto`}
              >
                <FileSpreadsheet size={13} className="shrink-0" />
                <span className="sm:hidden">Excel</span>
                <span className="hidden sm:inline">
                  {isThai ? "ส่งออก Excel" : "Export Excel"}
                </span>
              </button>

              <button
                type="button"
                onClick={openCreateModal}
                className={`${FIORI_BTN_PRIMARY} !px-1.5 sm:!px-2.5 w-full sm:w-auto`}
              >
                <Plus size={13} className="shrink-0" />
                <span className="sm:hidden">{isThai ? "มอบหมาย" : "Assign"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "มอบหมายเพิ่มเติม" : "Assign Extra"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Unified 4-Column Divided KPI Strip */}
        <div className="grid grid-cols-2 bg-white lg:grid-cols-4 dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
          <div className="px-2.5 py-1.5 sm:px-4 sm:py-2">
            <div className="text-[10.5px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400 truncate">
              <span className="sm:hidden">{isThai ? "กำลังพล / มอบหมาย" : "Staff / Assigned"}</span>
              <span className="hidden sm:inline">
                {isThai ? "กำลังพลในตาราง / มอบหมายแล้ว" : "Staff Roster / Assigned"}
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-1.5 sm:gap-2">
              <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-white">
                {summaryStats.totalStaff}
              </span>
              <span className="text-[10.5px] sm:text-[11px] text-emerald-700 dark:text-emerald-400 font-mono font-semibold tabular-nums truncate">
                {isThai
                  ? `กำหนดแล้ว ${summaryStats.assignedCount} คน`
                  : `${summaryStats.assignedCount} assigned`}
              </span>
            </div>
          </div>

          <div className="px-2.5 py-1.5 sm:px-4 sm:py-2">
            <div className="text-[10.5px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400 truncate">
              <span className="sm:hidden">{isThai ? "กะเช้า (08-20)" : "Day (08-20)"}</span>
              <span className="hidden sm:inline">
                {isThai ? "กะเช้า (08:00 - 20:00)" : "Day Shift (08:00 - 20:00)"}
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-amber-600 dark:text-amber-400">
                {summaryStats.dayCount}
              </span>
              <span className="text-[10.5px] sm:text-[11px] text-[#556b82] dark:text-slate-400">
                {isThai ? "คน" : "staff"}
              </span>
            </div>
          </div>

          <div className="px-2.5 py-1.5 sm:px-4 sm:py-2">
            <div className="text-[10.5px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400 truncate">
              <span className="sm:hidden">{isThai ? "กะดึก (20-08)" : "Night (20-08)"}</span>
              <span className="hidden sm:inline">
                {isThai ? "กะดึก (20:00 - 08:00)" : "Night Shift (20:00 - 08:00)"}
              </span>
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-indigo-600 dark:text-indigo-400">
                {summaryStats.nightCount}
              </span>
              <span className="text-[10.5px] sm:text-[11px] text-[#556b82] dark:text-slate-400">
                {isThai ? "คน" : "staff"}
              </span>
            </div>
          </div>

          <div className="px-2.5 py-1.5 sm:px-4 sm:py-2">
            <div className="text-[10.5px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400 truncate">
              <span className="sm:hidden">{isThai ? "กลุ่มเครื่องจักร" : "Machine Groups"}</span>
              <span className="hidden sm:inline">
                {isThai ? "กระจายตามกลุ่มเครื่องจักร" : "Machine Group Coverage"}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-[11.5px] font-mono tabular-nums text-[#324a62] dark:text-slate-200 flex-wrap leading-tight">
              <span>
                TM <strong className="text-[#1d2d3e] dark:text-white">{summaryStats.groupCounts.TM}</strong>
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span>
                CF <strong className="text-[#1d2d3e] dark:text-white">{summaryStats.groupCounts.CF}</strong>
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span>
                ML <strong className="text-[#1d2d3e] dark:text-white">{summaryStats.groupCounts.ML}</strong>
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span>
                ZF <strong className="text-[#1d2d3e] dark:text-white">{summaryStats.groupCounts.ZF}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar + Unified Roster & Assignment Table */}
      <div className={FIORI_PANEL}>
        {/* Filter Controls */}
        <div className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 border-b border-[#e5eaee] dark:border-[#1e3a5f] space-y-1.5 sm:space-y-2 bg-[#fbfcfd] dark:bg-[#0e1a30]">
          {/* Row 1 (Mobile: Search + Reset, then 2-Col Section & Area Selects; Desktop: Single Inline Flex Row) */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5">
            <div className="flex items-center gap-1.5 w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
              {/* Search */}
              <div className="relative flex-1 min-w-0">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder={
                    isThai
                      ? "ค้นหาชื่อพนักงาน, รหัส, เครื่องจักร, พื้นที่..."
                      : "Search employee, ID, machine, area, duty..."
                  }
                  className={`w-full !pl-8 ${FIORI_CONTROL_INPUT}`}
                />
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className={`${FIORI_BTN_SECONDARY.replace("inline-flex", "inline-flex sm:hidden")} !px-2`}
                  title={isThai ? "ล้างตัวกรอง" : "Reset filters"}
                >
                  <RotateCcw size={12} />
                  <span>{isThai ? "ล้าง" : "Reset"}</span>
                </button>
              )}
            </div>

            {/* Section + Area Selects: Compact 2-Col Grid on Mobile, Inline on Desktop */}
            <div className="grid grid-cols-2 gap-1.5 w-full sm:contents">
              {/* Section / Department Scope Filter */}
              <select
                value={departmentScope}
                onChange={(e) => setDepartmentScope(e.target.value)}
                aria-label={isThai ? "เลือกส่วนงานพนักงาน" : "Filter by section"}
                className={`w-full min-w-0 sm:w-auto font-semibold !px-2 sm:!px-2.5 !text-[11.5px] sm:!text-[12px] ${FIORI_CONTROL_INPUT}`}
              >
                <option value="film_slit">
                  {isThai
                    ? `ฟิล์ม / สลิต (${filmSectionEmployees.length})`
                    : `Film / Slit (${filmSectionEmployees.length})`}
                </option>
                <option value="all">
                  {isThai
                    ? `ทุกส่วนงาน (${activeEmployees.length})`
                    : `All Staff (${activeEmployees.length})`}
                </option>
                {allEmployeeDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>

              {/* Area Filter */}
              <select
                value={filterArea}
                onChange={(e) => setFilterArea(e.target.value)}
                aria-label={isThai ? "กรองตามพื้นที่/อาคาร" : "Filter by area"}
                className={`w-full min-w-0 sm:w-auto font-semibold !px-2 sm:!px-2.5 !text-[11.5px] sm:!text-[12px] ${FIORI_CONTROL_INPUT}`}
              >
                <option value="all">
                  {isThai ? "ทุกพื้นที่ / อาคาร" : "All Areas / Buildings"}
                </option>
                {availableFilterAreas.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className={FIORI_BTN_SECONDARY.replace("inline-flex", "hidden sm:inline-flex")}
              >
                <RotateCcw size={13} />
                <span>{isThai ? "ล้างตัวกรอง" : "Reset"}</span>
              </button>
            )}
          </div>

          {/* Row 2: Shift Segmented Filter + Machine Group / Specific Machine Filter */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2">
            {/* Shift Filter Segmented Control (5-Column Full-Width Grid on Mobile — Zero Overflow) */}
            <div className="grid grid-cols-5 sm:inline-flex w-full sm:w-auto h-[30px] items-center gap-0.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f1f5f9] dark:bg-[#091428] p-0.5">
              {(
                [
                  {
                    key: "all",
                    mobileLabel: isThai ? "ทุกกะ" : "All",
                    label: isThai ? "ทุกกะ" : "All",
                  },
                  {
                    key: "day",
                    mobileLabel: isThai
                      ? `เช้า(${adminShiftSummary.day})`
                      : `Day(${adminShiftSummary.day})`,
                    label: isThai
                      ? `กะเช้า (${adminShiftSummary.day})`
                      : `Day (${adminShiftSummary.day})`,
                  },
                  {
                    key: "night",
                    mobileLabel: isThai
                      ? `ดึก(${adminShiftSummary.night})`
                      : `Night(${adminShiftSummary.night})`,
                    label: isThai
                      ? `กะดึก (${adminShiftSummary.night})`
                      : `Night (${adminShiftSummary.night})`,
                  },
                  {
                    key: "off",
                    mobileLabel: isThai
                      ? `หยุด(${adminShiftSummary.off})`
                      : `Off(${adminShiftSummary.off})`,
                    label: isThai
                      ? `วันหยุด (${adminShiftSummary.off})`
                      : `Off (${adminShiftSummary.off})`,
                  },
                  {
                    key: "unassigned",
                    mobileLabel: isThai
                      ? `รอจัด(${adminShiftSummary.unassigned})`
                      : `None(${adminShiftSummary.unassigned})`,
                    label: isThai
                      ? `ยังไม่จัดกะ (${adminShiftSummary.unassigned})`
                      : `Unassigned (${adminShiftSummary.unassigned})`,
                  },
                ] as const
              ).map((tab) => {
                const active = filterShift === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilterShift(tab.key)}
                    className={`inline-flex h-[24px] items-center justify-center gap-1 rounded-[3px] px-1 sm:px-2 !text-[10.5px] sm:!text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? "bg-[#087eaf] text-white shadow-xs"
                        : "text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544]"
                    }`}
                  >
                    {tab.key === "day" && <Sun size={12} className="hidden sm:inline shrink-0" />}
                    {tab.key === "night" && <Moon size={12} className="hidden sm:inline shrink-0" />}
                    <span className="sm:hidden">{tab.mobileLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Machine Group Segmented Filter + Specific Machine Code Filter (Single Neat Row on Mobile) */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <div className="inline-flex h-[30px] items-center gap-0.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f1f5f9] dark:bg-[#091428] p-0.5 shrink-0">
                {(["all", "TM", "CF", "ML", "ZF"] as const).map((grp) => {
                  const active = filterMachineGroup === grp;
                  return (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => {
                        setFilterMachineGroup(grp);
                        if (
                          grp !== "all" &&
                          filterMachineCode !== "all" &&
                          inferMachineGroupFromCode(filterMachineCode) !== grp
                        ) {
                          setFilterMachineCode("all");
                        }
                      }}
                      className={`inline-flex h-[24px] items-center justify-center rounded-[3px] px-1.5 sm:px-2 !text-[10.5px] sm:!text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer ${
                        grp !== "all" ? "font-mono" : ""
                      } ${
                        active
                          ? "bg-[#087eaf] text-white shadow-xs"
                          : "text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544]"
                      }`}
                    >
                      {grp === "all" ? (
                        <>
                          <span className="sm:hidden">{isThai ? "รวม" : "All"}</span>
                          <span className="hidden sm:inline">{isThai ? "ทุกกลุ่ม" : "All"}</span>
                        </>
                      ) : (
                        grp
                      )}
                    </button>
                  );
                })}
              </div>

              <select
                value={filterMachineCode}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterMachineCode(val);
                  if (val !== "all" && filterMachineGroup !== "all") {
                    const codeGroup = inferMachineGroupFromCode(val);
                    if (codeGroup && codeGroup !== filterMachineGroup) {
                      setFilterMachineGroup("all");
                    }
                  }
                }}
                aria-label={isThai ? "กรองตามรหัสเครื่องจักร" : "Filter by machine code"}
                className={`flex-1 min-w-0 sm:flex-none font-mono font-semibold !px-2 sm:!px-2.5 !text-[11.5px] sm:!text-[12px] ${FIORI_CONTROL_INPUT}`}
              >
                <option value="all">
                  {isThai ? "ทุกรหัสเครื่อง (23)" : "All Machines (23)"}
                </option>
                {MACHINE_GROUP_OPTIONS.map((grp) => (
                  <optgroup
                    key={grp.key}
                    label={`${grp.key} — ${isThai ? grp.labelTh : grp.labelEn}`}
                  >
                    {grp.machines.map((mCode) => (
                      <option key={mCode} value={mCode}>
                        {mCode}
                        {MACHINE_TO_FAC_AREA[mCode] ? ` (${MACHINE_TO_FAC_AREA[mCode]})` : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>

          {/* Active Date & Admin Shift Sync Bar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px] text-[#556b82] dark:text-slate-400 pt-0.5">
            <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-1 min-w-0">
              <span className="font-semibold text-[#1d2d3e] dark:text-slate-200 whitespace-nowrap">
                {formatThaiDateLabel(selectedDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#075985] dark:text-[#38bdf8] font-medium">
                <CalendarClock size={12} className="shrink-0" />
                <span className="sm:hidden">
                  {isThai ? "ซิงค์กะจาก Admin" : "Synced from Admin"}
                </span>
                <span className="hidden sm:inline">
                  {isThai
                    ? "กะทำงานแสดงตามการจัดกะของส่วนงาน งานบริหารและกำลังพล (Admin)"
                    : "Shift schedule synced from Admin & Workforce"}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {adminShiftSummary.outOfSyncRows.length > 0 && (
                <button
                  type="button"
                  disabled={isSyncingShifts}
                  onClick={handleSyncOutOfSyncShifts}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                  title={
                    isThai
                      ? "อัปเดตข้อมูลกะในรายการมอบหมายให้ตรงกับตารางกะของส่วนงาน Admin"
                      : "Update stored assignment shifts to match Admin schedule"
                  }
                >
                  <RefreshCw size={11} className={isSyncingShifts ? "animate-spin" : ""} />
                  <span className="sm:hidden">
                    {isThai
                      ? `ซิงค์กะ (${adminShiftSummary.outOfSyncRows.length})`
                      : `Sync (${adminShiftSummary.outOfSyncRows.length})`}
                  </span>
                  <span className="hidden sm:inline">
                    {isThai
                      ? `อัปเดตกะให้ตรง Admin (${adminShiftSummary.outOfSyncRows.length} คน)`
                      : `Sync ${adminShiftSummary.outOfSyncRows.length} Shifts`}
                  </span>
                </button>
              )}
              {onNavigateToAdminShiftSchedule && (
                <button
                  type="button"
                  onClick={onNavigateToAdminShiftSchedule}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  <CalendarClock size={11} />
                  <span className="sm:hidden">{isThai ? "จัดตารางกะ" : "Shift Setup"}</span>
                  <span className="hidden sm:inline">
                    {isThai ? "ไปจัดตารางกะ (Admin)" : "Open Admin Shift Schedule"}
                  </span>
                </button>
              )}
              {inlineFeedback && (
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {inlineFeedback}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] text-[11px] font-semibold text-[#556b82] dark:text-slate-300">
                <th className="!py-2 !px-2 whitespace-nowrap w-8">#</th>
                <th className="!py-2 !px-2 whitespace-nowrap min-w-[165px]">
                  {isThai ? "พนักงาน" : "Employee"}
                </th>
                <th className="!py-2 !px-2 whitespace-nowrap min-w-[72px]">
                  {isThai ? "ส่วนงาน" : "Section"}
                </th>
                <th className="!py-2 !px-2 whitespace-nowrap min-w-[122px]">
                  {isThai ? "กะทำงาน (Admin)" : "Shift (Admin)"}
                </th>
                <th className="!py-2 !px-2 whitespace-nowrap min-w-[125px]">
                  {isThai ? "พื้นที่ / อาคาร" : "Area / Building"}
                </th>
                <th className="!py-2 !px-2 whitespace-nowrap min-w-[180px]">
                  {isThai ? "เครื่องจักร (TM / CF / ML / ZF)" : "Machine"}
                </th>
                <th className="!py-2 !px-2 whitespace-nowrap min-w-[160px]">
                  {isThai ? "หน้าที่รับผิดชอบ" : "Duty"}
                </th>
                <th className="!py-2 !px-2.5 whitespace-nowrap">
                  {isThai ? "สถานะ" : "Status"}
                </th>
                <th className="!py-2 !px-2.5 text-right whitespace-nowrap">
                  {isThai ? "จัดการ" : "Actions"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1f5] dark:divide-[#1a2e4d] text-[11.5px]">
              {isLoading && unifiedRows.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={9} className="!py-2.5 !px-3">
                      <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center">
                    <div className="max-w-md mx-auto space-y-1.5">
                      <p className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
                        {departmentScope === "film_slit" && filmSectionEmployees.length === 0
                          ? isThai
                            ? "ยังไม่มีรายชื่อพนักงานที่ระบุส่วนงานฟิล์ม / สลิตในฐานข้อมูลพนักงาน"
                            : "No employees found in the Film / Slit section"
                          : isThai
                          ? "ไม่พบรายการกำลังพลที่ตรงกับตัวกรอง"
                          : "No workforce rows match the active filters"}
                      </p>
                      <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                        {departmentScope === "film_slit" && filmSectionEmployees.length === 0
                          ? isThai
                            ? "คุณสามารถเพิ่มพนักงานส่วนงานฟิล์มได้ที่หน้า งานบริหารและกำลังพล หรือเลือกดูพนักงานทั้งหมดเพื่อมอบหมายหน้าที่ได้ทันที"
                            : "Add Film/Slit staff in Admin & Workforce, or switch to All Active Employees."
                          : isThai
                          ? "ลองล้างตัวกรอง หรือกดปุ่ม \"มอบหมายเพิ่มเติม\" เพื่อเพิ่มรายการใหม่"
                          : "Try resetting filters or click \"Assign Extra\"."}
                      </p>
                      <div className="pt-2 flex items-center justify-center gap-1.5">
                        {departmentScope === "film_slit" && activeEmployees.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setDepartmentScope("all")}
                            className={FIORI_BTN_SECONDARY}
                          >
                            <span>{isThai ? "แสดงพนักงานทั้งหมด" : "Show All Staff"}</span>
                          </button>
                        )}
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className={FIORI_BTN_PRIMARY}
                          >
                            <RotateCcw size={13} />
                            <span>{isThai ? "ล้างตัวกรอง" : "Clear Filters"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const asn = row.assignment;
                  const isRowSaving = Boolean(savingRowKeys[row.rowKey]);
                  const showPhoto = Boolean(row.photoUrl) && !brokenPhotoIds[row.rowKey];
                  const currentArea = asn?.area && asn.area !== "-" ? asn.area : "";
                  const currentDuty = asn?.duty && asn.duty !== "-" ? asn.duty : "";
                  const machineDesc = describeAssignmentMachines(asn, isThai);
                  const currentGroups = machineDesc.groups;

                  return (
                    <tr
                      key={row.rowKey}
                      className={`transition-colors ${
                        row.effectiveShift === "off"
                          ? "bg-slate-50/70 dark:bg-[#0b1528]/70 opacity-75"
                          : "hover:bg-[#f4f8fb] dark:hover:bg-[#152645]/70"
                      }`}
                    >
                      <td className="!py-1.5 !px-2.5 font-mono tabular-nums text-[11px] text-slate-400">
                        {idx + 1}
                      </td>

                      {/* Employee Photo + Name + ID */}
                      <td className="!py-1.5 !px-2.5">
                        <div className="flex items-center gap-2">
                          {showPhoto ? (
                            <img
                              src={row.photoUrl}
                              alt={row.employeeName}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenPhotoIds((prev) => ({ ...prev, [row.rowKey]: true }))
                              }
                              className="h-7 w-7 rounded-full border border-slate-200 dark:border-[#2a4570] object-cover shrink-0"
                            />
                          ) : (
                            <div
                              aria-label={row.employeeName}
                              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 dark:border-[#2a4570] bg-slate-100 dark:bg-[#162749] text-[10.5px] font-bold text-slate-600 dark:text-slate-200 shrink-0"
                            >
                              {getEmployeeInitials(row.employeeName)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[11.5px] text-[#1d2d3e] dark:text-white leading-tight truncate">
                              {row.employeeName}
                            </div>
                            {row.employeeId && (
                              <div className="text-[10.5px] font-mono tabular-nums text-[#556b82] dark:text-slate-400 leading-tight">
                                {row.employeeId}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Section / Department */}
                      <td className="!py-1.5 !px-2.5">
                        <div className="text-[11.5px] font-medium text-[#324a62] dark:text-slate-200">
                          {row.department}
                        </div>
                      </td>

                      {/* Shift (Strictly synced from Admin -> จัดตารางกะทำงาน) */}
                      <td className="!py-1.5 !px-2.5 whitespace-nowrap">
                        {row.effectiveShift === "day" ? (
                          <div>
                            <div className="inline-flex items-center gap-1 text-[11.5px] font-bold text-amber-700 dark:text-amber-400 leading-tight">
                              <Sun size={12} />
                              <span>{isThai ? "กะเช้า" : "Day Shift"}</span>
                            </div>
                            <div className="text-[10.5px] font-mono tabular-nums text-[#556b82] dark:text-slate-400 leading-tight">
                              08:00 - 20:00
                            </div>
                            <div className="text-[10px] text-[#64748b] dark:text-slate-400 leading-tight mt-0.5">
                              {row.effectiveShiftSource === "admin_weekly"
                                ? isThai
                                  ? "จากจัดตารางกะ Admin"
                                  : "Admin Weekly Schedule"
                                : row.effectiveShiftSource === "admin_profile_fallback"
                                ? isThai
                                  ? "จากกะหลัก Admin"
                                  : "Admin Default Shift"
                                : isThai
                                ? "กำหนดเอง (นอกทะเบียน)"
                                : "Custom Entry"}
                            </div>
                          </div>
                        ) : row.effectiveShift === "night" ? (
                          <div>
                            <div className="inline-flex items-center gap-1 text-[11.5px] font-bold text-indigo-700 dark:text-indigo-400 leading-tight">
                              <Moon size={12} />
                              <span>{isThai ? "กะดึก" : "Night Shift"}</span>
                            </div>
                            <div className="text-[10.5px] font-mono tabular-nums text-[#556b82] dark:text-slate-400 leading-tight">
                              20:00 - 08:00
                            </div>
                            <div className="text-[10px] text-[#64748b] dark:text-slate-400 leading-tight mt-0.5">
                              {row.effectiveShiftSource === "admin_weekly"
                                ? isThai
                                  ? "จากจัดตารางกะ Admin"
                                  : "Admin Weekly Schedule"
                                : row.effectiveShiftSource === "admin_profile_fallback"
                                ? isThai
                                  ? "จากกะหลัก Admin"
                                  : "Admin Default Shift"
                                : isThai
                                ? "กำหนดเอง (นอกทะเบียน)"
                                : "Custom Entry"}
                            </div>
                          </div>
                        ) : row.effectiveShift === "off" ? (
                          <div>
                            <div className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-400 leading-tight">
                              {isThai ? "วันหยุด" : "Day Off"}
                            </div>
                            <div className="text-[10px] text-[#64748b] dark:text-slate-400 leading-tight mt-0.5">
                              {isThai ? "ตามตารางกะ Admin" : "Admin Schedule"}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-[11.5px] font-medium text-slate-400 dark:text-slate-500 leading-tight">
                              {isThai ? "ยังไม่จัดกะ" : "Not Scheduled"}
                            </div>
                            <div className="text-[10px] text-slate-400/90 dark:text-slate-500 leading-tight mt-0.5">
                              {isThai ? "รอจัดกะที่หน้า Admin" : "Set in Admin Shift"}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Area / Building Inline Selector */}
                      <td className="!py-1.5 !px-2.5">
                        <select
                          value={currentArea}
                          disabled={isRowSaving}
                          onChange={(e) =>
                            handleInlinePatchRow(
                              row,
                              { area: e.target.value },
                              `บันทึกพื้นที่ ${row.employeeName} → ${e.target.value || "-"}`
                            )
                          }
                          aria-label={`เลือกพื้นที่สำหรับ ${row.employeeName}`}
                          className={`w-full min-w-[120px] ${FIORI_INLINE_SELECT}`}
                        >
                          <option value="">
                            {isThai ? "— เลือกพื้นที่/อาคาร —" : "— Select Area —"}
                          </option>
                          {AREA_BUILDING_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                          {currentArea && !AREA_BUILDING_OPTIONS.includes(currentArea) && (
                            <option value={currentArea}>{currentArea}</option>
                          )}
                        </select>
                      </td>

                      {/* Machine Groups Multi-Select Inline Toggle (TM, CF, ML, ZF) + Selected Machines */}
                      <td className="!py-1.5 !px-2">
                        <div className="space-y-1 min-w-[175px]">
                          <div className="inline-flex items-center gap-1">
                            {ALL_SLIT_MACHINE_GROUPS.map((grp) => {
                              const selected = currentGroups.includes(grp);
                              return (
                                <button
                                  key={grp}
                                  type="button"
                                  disabled={isRowSaving}
                                  onClick={() => handleInlineToggleMachineGroup(row, grp)}
                                  title={
                                    selected
                                      ? isThai
                                        ? `คลิกเพื่อนำกลุ่ม ${grp} ออก`
                                        : `Remove ${grp}`
                                      : isThai
                                      ? `คลิกเพื่อเพิ่มกลุ่ม ${grp}`
                                      : `Add ${grp}`
                                  }
                                  className={`${
                                    selected
                                      ? FIORI_BTN_COMPACT_PRIMARY
                                      : FIORI_BTN_COMPACT_SECONDARY
                                  } font-mono`}
                                >
                                  {grp}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-between gap-1.5 max-w-[235px]">
                            {machineDesc.isAllMachines ? (
                              <span className="text-[10.5px] font-mono font-semibold text-[#075985] dark:text-[#38bdf8] leading-tight">
                                {machineDesc.compactText}
                              </span>
                            ) : machineDesc.specificCodes.length > 0 ? (
                              <div
                                title={machineDesc.detailText}
                                className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] font-mono font-semibold text-[#075985] dark:text-[#38bdf8] leading-tight"
                              >
                                {machineDesc.specificCodes.slice(0, 6).map((code) => (
                                  <span key={code}>{code}</span>
                                ))}
                                {machineDesc.specificCodes.length > 6 && (
                                  <span className="text-[#556b82] dark:text-slate-400">
                                    +{machineDesc.specificCodes.length - 6}
                                  </span>
                                )}
                                {currentGroups
                                  .filter(
                                    (grp) =>
                                      !machineDesc.specificCodes.some(
                                        (c) => inferMachineGroupFromCode(c) === grp
                                      )
                                  )
                                  .map((fullGrp) => (
                                    <span
                                      key={fullGrp}
                                      className="text-[#556b82] dark:text-slate-400"
                                    >
                                      · {fullGrp} {isThai ? "ทั้งกลุ่ม" : "All"}
                                    </span>
                                  ))}
                              </div>
                            ) : currentGroups.length > 0 ? (
                              <span className="text-[10.5px] text-[#556b82] dark:text-slate-400 leading-tight">
                                {isThai
                                  ? `ทั้งกลุ่ม ${currentGroups.join(", ")}`
                                  : `Full ${currentGroups.join(", ")}`}
                              </span>
                            ) : (
                              <span className="text-[10.5px] text-slate-400 dark:text-slate-500">
                                {isThai ? "ยังไม่ได้ระบุเครื่อง" : "Not assigned"}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => openDetailModalForRow(row)}
                              className="inline-flex h-[22px] items-center px-1.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:hover:bg-[#152b4f] !text-[10.5px] font-semibold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            >
                              {isThai ? "เลือกเครื่อง" : "Pick"}
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Duty Inline Selector */}
                      <td className="!py-1.5 !px-2.5">
                        <select
                          value={currentDuty}
                          disabled={isRowSaving}
                          onChange={(e) =>
                            handleInlinePatchRow(
                              row,
                              { duty: e.target.value },
                              `บันทึกหน้าที่ ${row.employeeName} → ${e.target.value || "-"}`
                            )
                          }
                          aria-label={`เลือกหน้าที่สำหรับ ${row.employeeName}`}
                          className={`w-full min-w-[155px] ${FIORI_INLINE_SELECT}`}
                        >
                          <option value="">
                            {isThai ? "— เลือกหน้าที่ —" : "— Select Duty —"}
                          </option>
                          {dutyOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                          {currentDuty && !dutyOptions.includes(currentDuty) && (
                            <option value={currentDuty}>{currentDuty}</option>
                          )}
                        </select>
                        {asn?.notes && (
                          <div className="text-[10.5px] text-[#556b82] dark:text-slate-400 mt-0.5 max-w-[205px] truncate">
                            {asn.notes}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="!py-1.5 !px-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isRowSaving}
                          onClick={() => handleCycleStatus(row)}
                          title={isThai ? "คลิกเพื่อเปลี่ยนสถานะ" : "Click to toggle status"}
                          className="hover:underline cursor-pointer text-left"
                        >
                          {renderStatusText(asn?.status)}
                        </button>
                      </td>

                      {/* Actions (SAP Fiori Compact Icon Buttons) */}
                      <td className="!py-1.5 !px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetailModalForRow(row)}
                            title={
                              isThai
                                ? "ระบุเครื่องจักรย่อย / แก้ไขรายละเอียด"
                                : "Specify Machines / Edit Details"
                            }
                            className={FIORI_BTN_ICON_SECONDARY}
                          >
                            <Edit2 size={13} />
                          </button>
                          {asn && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAssignment(asn)}
                              title={isThai ? "ล้างการมอบหมาย" : "Clear Assignment"}
                              className={FIORI_BTN_ICON_DANGER}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Detailed Assignment Modal */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-[2px] flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="slit-workforce-modal-title"
        >
          <div className="w-full max-w-2xl bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] shadow-2xl overflow-hidden my-3">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33]">
              <div>
                <h3
                  id="slit-workforce-modal-title"
                  className="text-[13.5px] font-bold text-[#1d2d3e] dark:text-white"
                >
                  {editingId
                    ? isThai
                      ? "แก้ไขรายละเอียดการมอบหมายกำลังพล"
                      : "Edit Workforce Assignment"
                    : isThai
                    ? "มอบหมายหน้าที่รับผิดชอบ — เหล็กสลิต / ฟิล์ม"
                    : "Assign Slit / Film Responsibility"}
                </h3>
                <p className="text-[11px] text-[#556b82] dark:text-slate-400 mt-0.5">
                  {isThai
                    ? "ระบุพนักงาน กะทำงาน พื้นที่/อาคาร เครื่องจักรย่อย (TM, CF, ML, ZF) และหน้าที่"
                    : "Specify employee, shift, area/building, sub-machines, and duty"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className={FIORI_BTN_ICON_SECONDARY}
                aria-label={isThai ? "ปิดหน้าต่าง" : "Close modal"}
              >
                <X size={14} />
              </button>
            </div>

            <form onSubmit={handleSaveAssignment} className="p-4 space-y-3">
              {formError && (
                <div className="px-3 py-2 rounded-[4px] bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[11.5px] font-medium text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              {/* Row 1: Working Date + Shift */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={FIORI_MODAL_LABEL}>
                    {isThai ? "วันที่ปฏิบัติงาน" : "Working Date"}
                  </label>
                  <input
                    type="date"
                    required
                    value={formWorkingDate}
                    onChange={(e) => setFormWorkingDate(e.target.value)}
                    className={`w-full font-mono tabular-nums dark:[color-scheme:dark] ${FIORI_CONTROL_INPUT}`}
                  />
                </div>

                <div>
                  <label className={FIORI_MODAL_LABEL}>
                    {formEmployeeMode === "directory"
                      ? isThai
                        ? "กะทำงาน (ตามตารางกะ Admin)"
                        : "Shift (Admin Schedule)"
                      : isThai
                      ? "กะทำงาน (พนักงานนอกทะเบียน)"
                      : "Shift (Custom Worker)"}
                  </label>
                  {formEmployeeMode === "directory" ? (
                    <div className="flex h-[30px] items-center justify-between gap-2 rounded-[4px] border border-[#b9c9d2] bg-[#f7f9fb] px-2.5 text-[11.5px] font-semibold dark:border-[#1e3a5f] dark:bg-[#0a162b]">
                      {modalAdminShift.shift === "day" ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                          <Sun size={13} />
                          <span>{isThai ? "กะเช้า (08:00 - 20:00)" : "Day (08:00 - 20:00)"}</span>
                        </span>
                      ) : modalAdminShift.shift === "night" ? (
                        <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400">
                          <Moon size={13} />
                          <span>{isThai ? "กะดึก (20:00 - 08:00)" : "Night (20:00 - 08:00)"}</span>
                        </span>
                      ) : modalAdminShift.shift === "off" ? (
                        <span className="text-amber-700 dark:text-amber-400">
                          {isThai ? "วันหยุด (ตามตารางกะ Admin)" : "Day Off (Admin Schedule)"}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {isThai ? "ยังไม่จัดกะในหน้า Admin" : "Not scheduled in Admin"}
                        </span>
                      )}
                      <span className="text-[10px] font-medium text-[#556b82] dark:text-slate-400">
                        Admin
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormShift("day")}
                        className={formShift === "day" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY}
                      >
                        <Sun size={13} />
                        <span>{isThai ? "กะเช้า (08-20)" : "Day (08-20)"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormShift("night")}
                        className={formShift === "night" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY}
                      >
                        <Moon size={13} />
                        <span>{isThai ? "กะดึก (20-08)" : "Night (20-08)"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Employee */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-[#324a62] dark:text-slate-300">
                    {isThai ? "พนักงาน" : "Employee"}
                  </label>
                  {activeEmployees.length > 0 && (
                    <div className="inline-flex items-center gap-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setFormEmployeeMode("directory")}
                        className={`px-1.5 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                          formEmployeeMode === "directory"
                            ? "text-[#087eaf] dark:text-[#38bdf8] underline underline-offset-4"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        {isThai ? "เลือกจากรายชื่อ" : "From Directory"}
                      </button>
                      <span className="text-slate-300 dark:text-slate-600">/</span>
                      <button
                        type="button"
                        onClick={() => setFormEmployeeMode("custom")}
                        className={`px-1.5 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                          formEmployeeMode === "custom"
                            ? "text-[#087eaf] dark:text-[#38bdf8] underline underline-offset-4"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        {isThai ? "ระบุเอง" : "Custom Input"}
                      </button>
                    </div>
                  )}
                </div>

                {formEmployeeMode === "directory" && activeEmployees.length > 0 ? (
                  <select
                    value={formSelectedEmpId}
                    onChange={(e) => handleModalSelectEmployee(e.target.value)}
                    className={`w-full ${FIORI_CONTROL_INPUT}`}
                  >
                    {modalEmployeeList.film.length > 0 && (
                      <optgroup label={isThai ? "ส่วนงานฟิล์ม / สลิต" : "Film / Slit Section"}>
                        {modalEmployeeList.film.map((emp) => (
                          <option key={emp.employeeId} value={emp.employeeId}>
                            {emp.employeeId} — {emp.employeeName}
                            {emp.department ? ` (${emp.department})` : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {modalEmployeeList.others.length > 0 && (
                      <optgroup label={isThai ? "ส่วนงานอื่น" : "Other Sections"}>
                        {modalEmployeeList.others.map((emp) => (
                          <option key={emp.employeeId} value={emp.employeeId}>
                            {emp.employeeId} — {emp.employeeName}
                            {emp.department ? ` (${emp.department})` : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={formCustomEmpId}
                      onChange={(e) => setFormCustomEmpId(e.target.value)}
                      placeholder={isThai ? "รหัสพนักงาน (ไม่บังคับ)" : "Employee ID (optional)"}
                      className={`font-mono ${FIORI_CONTROL_INPUT}`}
                    />
                    <input
                      type="text"
                      required
                      value={formCustomEmpName}
                      onChange={(e) => setFormCustomEmpName(e.target.value)}
                      placeholder={isThai ? "ชื่อ-นามสกุลพนักงาน *" : "Employee Full Name *"}
                      className={`sm:col-span-2 ${FIORI_CONTROL_INPUT}`}
                    />
                  </div>
                )}
              </div>

              {/* Row 3: Multi-Select Machine Groups (TM, CF, ML, ZF) + Cross-Group Specific Machines */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#324a62] dark:text-slate-300">
                      {isThai
                        ? "เครื่องจักร (เลือกได้หลายกลุ่ม / หลายเครื่องข้ามกลุ่มพร้อมกัน)"
                        : "Machines (Multi-Group & Cross-Group Multi-Select)"}
                    </label>
                    <p className="text-[10.5px] text-[#556b82] dark:text-slate-400">
                      {isThai
                        ? "เลือกกลุ่มเครื่องจักร (TM, CF, ML, ZF) หรือคลิกเลือกรหัสเครื่องย่อยข้ามกลุ่มได้ตามต้องการ"
                        : "Select multiple machine groups or pick any combination of specific machines across groups"}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleSelectAllSlitMachines}
                      className={
                        ALL_SLIT_MACHINE_CODES.every((c) => formSelectedMachines.includes(c))
                          ? FIORI_BTN_COMPACT_PRIMARY
                          : FIORI_BTN_COMPACT_SECONDARY
                      }
                    >
                      {ALL_SLIT_MACHINE_CODES.every((c) => formSelectedMachines.includes(c))
                        ? isThai
                          ? `เลือกครบทุกเครื่อง (${ALL_SLIT_MACHINE_CODES.length})`
                          : `All Selected (${ALL_SLIT_MACHINE_CODES.length})`
                        : isThai
                        ? `เลือกทุกเครื่อง (${ALL_SLIT_MACHINE_CODES.length})`
                        : `Select All (${ALL_SLIT_MACHINE_CODES.length})`}
                    </button>
                    {(formSelectedMachines.length > 0 || formMachineGroups.length > 0) && (
                      <button
                        type="button"
                        onClick={handleClearAllFormMachines}
                        className={FIORI_BTN_COMPACT_SECONDARY}
                      >
                        {isThai ? "ล้างทั้งหมด" : "Clear All"}
                      </button>
                    )}
                  </div>
                </div>

                {/* 4 Group Multi-Select Toggle Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {MACHINE_GROUP_OPTIONS.map((grp) => {
                    const isSelected = formMachineGroups.includes(grp.key);
                    const selectedInGrpCount = grp.machines.filter((m) =>
                      formSelectedMachines.includes(m)
                    ).length;
                    return (
                      <button
                        key={grp.key}
                        type="button"
                        onClick={() => handleToggleFormMachineGroup(grp.key)}
                        className={`px-2.5 py-1.5 rounded-[4px] border text-left transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#edf7fb] dark:bg-[#0d2747] border-[#087eaf] text-[#075985] dark:text-[#7dd3fc]"
                            : "bg-white dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-700 dark:text-slate-300 hover:bg-[#edf7fb]/60 dark:hover:bg-[#152b4f]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[12.5px] font-bold font-mono">{grp.key}</span>
                          {isSelected && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                              <Check size={11} />
                              {selectedInGrpCount > 0
                                ? `${selectedInGrpCount}/${grp.machines.length}`
                                : isThai
                                ? "ทั้งกลุ่ม"
                                : "All"}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-[#556b82] dark:text-slate-400 truncate">
                          {isThai ? grp.labelTh : grp.labelEn}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Cross-Group Specific Machines Matrix */}
                <div className="rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#081224] divide-y divide-[#e5eaee] dark:divide-[#1a3154] max-h-[220px] overflow-y-auto">
                  {MACHINE_GROUP_OPTIONS.map((grp) => {
                    const groupSelectedCount = grp.machines.filter((m) =>
                      formSelectedMachines.includes(m)
                    ).length;
                    const allInGroupSelected = groupSelectedCount === grp.machines.length;
                    const isGroupActive = formMachineGroups.includes(grp.key);

                    return (
                      <div key={grp.key} className="p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[11px] font-mono font-bold ${
                                isGroupActive
                                  ? "text-[#087eaf] dark:text-[#38bdf8]"
                                  : "text-[#324a62] dark:text-slate-300"
                              }`}
                            >
                              {grp.key}
                            </span>
                            <span className="text-[11px] font-medium text-[#556b82] dark:text-slate-300 truncate">
                              {isThai ? grp.labelTh : grp.labelEn}
                            </span>
                            <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                              ({groupSelectedCount}/{grp.machines.length})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleAllMachinesInGroup(grp.key)}
                            className="text-[11px] font-semibold text-[#087eaf] dark:text-[#38bdf8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {allInGroupSelected
                              ? isThai
                                ? `ล้าง ${grp.key}`
                                : `Clear ${grp.key}`
                              : isThai
                              ? `เลือกทุกเครื่อง ${grp.key}`
                              : `Select All ${grp.key}`}
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {grp.machines.map((mCode) => {
                            const active = formSelectedMachines.includes(mCode);
                            const fac = MACHINE_TO_FAC_AREA[mCode];
                            return (
                              <button
                                key={mCode}
                                type="button"
                                onClick={() => toggleSpecificMachine(mCode)}
                                className={`${
                                  active ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY
                                } font-mono`}
                              >
                                {active && <Check size={10} />}
                                <span>{mCode}</span>
                                {fac && (
                                  <span
                                    className={`text-[9.5px] font-sans ${
                                      active ? "text-sky-100" : "text-slate-400 dark:text-slate-500"
                                    }`}
                                  >
                                    {fac}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Selection Summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] bg-[#f7f9fb] dark:bg-[#0a162b] border border-[#e5eaee] dark:border-[#1e3a5f] text-[11px]">
                  <span className="font-semibold text-[#556b82] dark:text-slate-300">
                    {isThai ? "สรุปเครื่องจักรที่เลือก:" : "Selected:"}
                  </span>
                  <span className="font-mono font-semibold text-[#075985] dark:text-[#38bdf8] text-right">
                    {ALL_SLIT_MACHINE_CODES.every((c) => formSelectedMachines.includes(c))
                      ? isThai
                        ? `ครบทุกเครื่อง (${ALL_SLIT_MACHINE_CODES.length} เครื่อง · TM, CF, ML, ZF)`
                        : `All ${ALL_SLIT_MACHINE_CODES.length} Machines (TM, CF, ML, ZF)`
                      : formSelectedMachines.length > 0
                      ? `${formMachineGroups.join(", ")} · ${formSelectedMachines.length} ${
                          isThai ? "เครื่อง" : "machines"
                        } (${formSelectedMachines.slice(0, 8).join(", ")}${
                          formSelectedMachines.length > 8
                            ? ` +${formSelectedMachines.length - 8}`
                            : ""
                        })`
                      : formMachineGroups.length > 0
                      ? isThai
                        ? `ทั้งกลุ่ม ${formMachineGroups.join(", ")} (ไม่จำกัดรหัสเครื่องย่อย)`
                        : `Full Groups: ${formMachineGroups.join(", ")}`
                      : isThai
                      ? "ยังไม่ได้เลือกเครื่องจักร"
                      : "None selected"}
                  </span>
                </div>
              </div>

              {/* Row 4: Area / Building + Row 5: Duty */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#324a62] dark:text-slate-300">
                      {isThai ? "พื้นที่ / อาคาร" : "Area / Building"}
                    </label>
                    <div className="inline-flex items-center gap-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setFormAreaMode("preset")}
                        className={`px-1.5 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                          formAreaMode === "preset"
                            ? "text-[#087eaf] dark:text-[#38bdf8] underline underline-offset-4"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        {isThai ? "เลือกจากรายการ" : "Preset"}
                      </button>
                      <span className="text-slate-300 dark:text-slate-600">/</span>
                      <button
                        type="button"
                        onClick={() => setFormAreaMode("custom")}
                        className={`px-1.5 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                          formAreaMode === "custom"
                            ? "text-[#087eaf] dark:text-[#38bdf8] underline underline-offset-4"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        {isThai ? "ระบุเอง" : "Custom"}
                      </button>
                    </div>
                  </div>

                  {formAreaMode === "preset" ? (
                    <select
                      value={formArea}
                      onChange={(e) => setFormArea(e.target.value)}
                      className={`w-full ${FIORI_CONTROL_INPUT}`}
                    >
                      {AREA_BUILDING_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      value={formCustomArea}
                      onChange={(e) => setFormCustomArea(e.target.value)}
                      placeholder={isThai ? "ระบุชื่อพื้นที่ / อาคาร *" : "Enter area / building *"}
                      className={`w-full ${FIORI_CONTROL_INPUT}`}
                    />
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#324a62] dark:text-slate-300">
                      {isThai ? "หน้าที่รับผิดชอบ" : "Duty / Responsibility"}
                    </label>
                    <div className="inline-flex items-center gap-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setFormDutyMode("preset")}
                        className={`px-1.5 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                          formDutyMode === "preset"
                            ? "text-[#087eaf] dark:text-[#38bdf8] underline underline-offset-4"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        {isThai ? "เลือกจากรายการ" : "Preset"}
                      </button>
                      <span className="text-slate-300 dark:text-slate-600">/</span>
                      <button
                        type="button"
                        onClick={() => setFormDutyMode("custom")}
                        className={`px-1.5 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                          formDutyMode === "custom"
                            ? "text-[#087eaf] dark:text-[#38bdf8] underline underline-offset-4"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        {isThai ? "ระบุเอง" : "Custom"}
                      </button>
                    </div>
                  </div>

                  {formDutyMode === "preset" ? (
                    <select
                      value={formDuty}
                      onChange={(e) => setFormDuty(e.target.value)}
                      className={`w-full ${FIORI_CONTROL_INPUT}`}
                    >
                      {dutyOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      value={formCustomDuty}
                      onChange={(e) => setFormCustomDuty(e.target.value)}
                      placeholder={isThai ? "ระบุรายละเอียดหน้าที่รับผิดชอบ *" : "Enter duty details *"}
                      className={`w-full ${FIORI_CONTROL_INPUT}`}
                    />
                  )}
                </div>
              </div>

              {/* Row 6: Status + Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIORI_MODAL_LABEL}>
                    {isThai ? "สถานะ" : "Status"}
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as SlitWorkforceStatus)}
                    className={`w-full ${FIORI_CONTROL_INPUT}`}
                  >
                    <option value="active">{isThai ? "ปฏิบัติงาน" : "Active"}</option>
                    <option value="standby">{isThai ? "สแตนด์บาย" : "Standby"}</option>
                    <option value="completed">{isThai ? "เสร็จสิ้น" : "Completed"}</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className={FIORI_MODAL_LABEL}>
                    {isThai ? "หมายเหตุเพิ่มเติม (ไม่บังคับ)" : "Notes (Optional)"}
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder={
                      isThai
                        ? "เช่น รับผิดชอบงานเร่งด่วน, สแตนด์บายเปลี่ยนกะ..."
                        : "Optional remarks or handoff instructions..."
                    }
                    className={`w-full ${FIORI_CONTROL_INPUT}`}
                  />
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-1.5 pt-2.5 border-t border-[#e5eaee] dark:border-[#1e3a5f]">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  disabled={isSaving}
                  className={FIORI_BTN_SECONDARY}
                >
                  {isThai ? "ยกเลิก" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className={FIORI_BTN_PRIMARY}
                >
                  <Check size={13} />
                  <span>
                    {isSaving
                      ? isThai
                        ? "กำลังบันทึก..."
                        : "Saving..."
                      : editingId
                      ? isThai
                        ? "บันทึกการแก้ไข"
                        : "Save Changes"
                      : isThai
                      ? "บันทึกการมอบหมาย"
                      : "Save Assignment"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
