/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  ShieldAlert,
  Sun,
  Moon,
  Truck,
  Users,
  Wrench,
} from "lucide-react";
import { Employee, Vehicle } from "../types/officer";
import {
  DailyAttendanceDoc,
  EmployeeDailyAttendanceEntry,
} from "../services/dailyAttendanceService";
import {
  MH_SHIFTS,
  MH_TEAMS,
  MhDailyDutyRecord,
  MhMaintenanceRecord,
  MhPreStartInspectionRecord,
} from "../services/forkliftDataService";
import {
  classifyPreStartVehicleCategory,
  isTrailerVehicle,
} from "../utils/vehicleHelpers";

export interface ManpowerPlanningEfficiencyReportProps {
  selectedDate: string;
  activeEmployees: Employee[];
  allVehicles: Vehicle[];
  drivableVehicles: Vehicle[];
  dutiesForDate: MhDailyDutyRecord[];
  workAreaOptions: string[];
  attendanceDoc: DailyAttendanceDoc | null;
  activeMaintenanceRecords: MhMaintenanceRecord[];
  preStartInspectionsForDate: MhPreStartInspectionRecord[];
  isLoadingSupplemental?: boolean;
  onFilterUnassigned?: () => void;
  onFocusSearch?: (query: string) => void;
}

type ReadinessLevel = "good" | "warning" | "critical";

interface VehicleCategoryMetric {
  key: "diesel_tractor" | "ev_tractor" | "forklift" | "clamp_truck";
  label: string;
  shortCode: string;
  total: number;
  ready: number;
  assigned: number;
  reserve: number;
  unavailable: number;
  readinessPct: number;
}

interface UnavailableVehicleDetail {
  vehicleId: string;
  categoryLabel: string;
  reasons: string[];
}

interface PlanningAlertItem {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
  actionLabel?: string;
  onAction?: () => void;
}

const PANEL_CLASS =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const PANEL_HEADER_CLASS =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const COMPACT_BTN_SECONDARY =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 text-[11px] font-semibold leading-none text-[#075985] whitespace-nowrap shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";

const CATEGORY_DEFS: ReadonlyArray<{
  key: VehicleCategoryMetric["key"];
  label: string;
  shortCode: string;
}> = [
  { key: "diesel_tractor", label: "รถหัวลากดีเซล", shortCode: "TT" },
  { key: "ev_tractor", label: "หัวลากไฟฟ้า EV", shortCode: "TTEV" },
  { key: "forklift", label: "รถโฟล์คลิฟท์", shortCode: "FL" },
  { key: "clamp_truck", label: "รถคีบ", shortCode: "SC" },
];

function normalizeVehicleCode(value?: string): string {
  return String(value || "").trim().toUpperCase();
}

function isMaintenanceRecordActive(rec: MhMaintenanceRecord): boolean {
  if (rec.status === "Completed") return false;
  if (rec.progressStatus === "Completed") return false;
  if (rec.workflowStage === "Completed") return false;
  return true;
}

function isDutyOvertime(duty: MhDailyDutyRecord): boolean {
  const endTime = String(duty.endTime || "").trim();
  if (!endTime) return false;
  if (duty.shift === "กะดึก") return endTime !== "05:00";
  return endTime !== "17:00";
}

function getAttendanceStatusThai(entry?: EmployeeDailyAttendanceEntry): string {
  if (!entry) return "";
  switch (entry.status) {
    case "present":
      return "มาทำงาน";
    case "late":
      return "มาสาย";
    case "leave":
      return entry.leaveType ? `ลา (${entry.leaveType})` : "ลา";
    case "absent":
      return "ขาดงาน";
    case "off":
      return entry.offType || "วันหยุด";
    default:
      return "";
  }
}

function getStatusColorClasses(level: ReadinessLevel): {
  text: string;
  bar: string;
} {
  if (level === "good") {
    return {
      text: "text-[#107e3e] dark:text-emerald-400",
      bar: "bg-[#107e3e] dark:bg-emerald-400",
    };
  }
  if (level === "warning") {
    return {
      text: "text-[#b45309] dark:text-amber-400",
      bar: "bg-[#d97706] dark:bg-amber-400",
    };
  }
  return {
    text: "text-[#bb0000] dark:text-rose-400",
    bar: "bg-[#dc2626] dark:bg-rose-400",
  };
}

export function ManpowerPlanningEfficiencyReport({
  selectedDate,
  activeEmployees,
  allVehicles,
  drivableVehicles,
  dutiesForDate,
  workAreaOptions,
  attendanceDoc,
  activeMaintenanceRecords,
  preStartInspectionsForDate,
  isLoadingSupplemental = false,
  onFilterUnassigned,
  onFocusSearch,
}: ManpowerPlanningEfficiencyReportProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);

  const report = useMemo(() => {
    const entries = attendanceDoc?.entries || {};
    const hasAttendanceData = Object.keys(entries).length > 0;

    // 1. Attendance & Manpower Sufficiency
    let presentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    let absentCount = 0;
    let offCount = 0;
    let attendanceRecordedForMh = 0;

    const employeeAttendanceById = new Map<string, EmployeeDailyAttendanceEntry>();
    const employeeAttendanceByName = new Map<string, EmployeeDailyAttendanceEntry>();
    const unavailableEmployees: Array<{ employee: Employee; entry: EmployeeDailyAttendanceEntry }> =
      [];

    activeEmployees.forEach((emp) => {
      const empIdKey = String(emp.employeeId || emp.id || "").trim();
      const entry = entries[empIdKey] || entries[emp.id];
      if (!entry) return;

      attendanceRecordedForMh += 1;
      employeeAttendanceById.set(empIdKey.toLowerCase(), entry);
      employeeAttendanceByName.set(emp.employeeName.trim().toLowerCase(), entry);

      if (entry.status === "present") presentCount += 1;
      else if (entry.status === "late") lateCount += 1;
      else if (entry.status === "leave") {
        leaveCount += 1;
        unavailableEmployees.push({ employee: emp, entry });
      } else if (entry.status === "absent") {
        absentCount += 1;
        unavailableEmployees.push({ employee: emp, entry });
      } else if (entry.status === "off") {
        offCount += 1;
        unavailableEmployees.push({ employee: emp, entry });
      }
    });

    const totalStaff = activeEmployees.length;
    const awayCount = leaveCount + absentCount + offCount;
    const availableStaffCount = Math.max(0, totalStaff - awayCount);
    const assignedStaffCount = dutiesForDate.length;

    const assignedEmployeeKeySet = new Set<string>();
    dutiesForDate.forEach((d) => {
      if (d.employeeId) assignedEmployeeKeySet.add(d.employeeId.trim().toLowerCase());
      if (d.employeeName) assignedEmployeeKeySet.add(d.employeeName.trim().toLowerCase());
    });

    // Staff who are available (not leave/absent/off) but not yet assigned to a duty today
    const unassignedAvailableEmployees = activeEmployees.filter((emp) => {
      const idKey = String(emp.employeeId || emp.id || "").trim().toLowerCase();
      const nameKey = emp.employeeName.trim().toLowerCase();
      if (assignedEmployeeKeySet.has(idKey) || assignedEmployeeKeySet.has(nameKey)) {
        return false;
      }
      const entry = employeeAttendanceById.get(idKey) || employeeAttendanceByName.get(nameKey);
      if (entry && (entry.status === "leave" || entry.status === "absent" || entry.status === "off")) {
        return false;
      }
      return true;
    });

    // Conflict: Staff marked leave / absent / off in attendance today, yet still assigned in duty plan
    const awayButAssignedConflicts: Array<{
      duty: MhDailyDutyRecord;
      statusLabel: string;
    }> = [];
    dutiesForDate.forEach((duty) => {
      const idKey = String(duty.employeeId || "").trim().toLowerCase();
      const nameKey = duty.employeeName.trim().toLowerCase();
      const entry =
        (idKey ? employeeAttendanceById.get(idKey) : undefined) ||
        employeeAttendanceByName.get(nameKey);
      if (
        entry &&
        (entry.status === "leave" || entry.status === "absent" || entry.status === "off")
      ) {
        awayButAssignedConflicts.push({
          duty,
          statusLabel: getAttendanceStatusThai(entry),
        });
      }
    });

    const effectiveAssignedCount = Math.max(0, assignedStaffCount - awayButAssignedConflicts.length);
    const staffingPlanPct =
      availableStaffCount > 0
        ? Math.min(100, Math.round((effectiveAssignedCount / availableStaffCount) * 100))
        : 0;
    const workforcePresencePct =
      totalStaff > 0 ? Math.round((availableStaffCount / totalStaff) * 100) : 0;

    // 2. Vehicle Readiness (combining Master status + Active Repair WO + Today's Pre-Start Inspection)
    const activeMaintenanceByVehicle = new Map<string, MhMaintenanceRecord[]>();
    activeMaintenanceRecords.forEach((rec) => {
      if (!isMaintenanceRecordActive(rec)) return;
      const code = normalizeVehicleCode(rec.vehicleId || rec.vehicleNumber);
      if (!code) return;
      const list = activeMaintenanceByVehicle.get(code) || [];
      list.push(rec);
      activeMaintenanceByVehicle.set(code, list);
    });

    const preStartByVehicle = new Map<string, MhPreStartInspectionRecord>();
    preStartInspectionsForDate.forEach((rec) => {
      const code = normalizeVehicleCode(rec.vehicleId);
      if (!code) return;
      // Keep latest inspection for the day (grounded takes precedence if multiple on same day)
      const prev = preStartByVehicle.get(code);
      if (!prev || rec.overallResult.includes("Grounded")) {
        preStartByVehicle.set(code, rec);
      }
    });

    const assignedVehicleCodesAll = new Set<string>();
    const assignedVehiclesByShift: Record<string, Map<string, MhDailyDutyRecord[]>> = {
      กะเช้า: new Map(),
      กะดึก: new Map(),
    };

    dutiesForDate.forEach((d) => {
      const vCode = normalizeVehicleCode(d.vehicleNumber);
      if (!vCode || vCode === "-") return;
      assignedVehicleCodesAll.add(vCode);
      const shiftKey = d.shift === "กะดึก" ? "กะดึก" : "กะเช้า";
      const shiftMap = assignedVehiclesByShift[shiftKey];
      const existing = shiftMap.get(vCode) || [];
      existing.push(d);
      shiftMap.set(vCode, existing);
    });

    // Duplicate vehicle assignments in the exact same shift
    const duplicateVehicleConflicts: Array<{
      shift: string;
      vehicleCode: string;
      drivers: string[];
    }> = [];
    Object.entries(assignedVehiclesByShift).forEach(([shift, vMap]) => {
      vMap.forEach((dutyList, vCode) => {
        if (dutyList.length > 1) {
          duplicateVehicleConflicts.push({
            shift,
            vehicleCode: vCode,
            drivers: dutyList.map((d) => d.employeeName),
          });
        }
      });
    });

    // Analyze every drivable vehicle
    const unavailableVehicleMap = new Map<string, UnavailableVehicleDetail>();
    const categoryTotals: Record<
      VehicleCategoryMetric["key"],
      { total: number; ready: number; assigned: number; unavailable: number }
    > = {
      diesel_tractor: { total: 0, ready: 0, assigned: 0, unavailable: 0 },
      ev_tractor: { total: 0, ready: 0, assigned: 0, unavailable: 0 },
      forklift: { total: 0, ready: 0, assigned: 0, unavailable: 0 },
      clamp_truck: { total: 0, ready: 0, assigned: 0, unavailable: 0 },
    };

    let totalDrivable = 0;
    let readyDrivable = 0;
    let assignedReadyDrivable = 0;
    let preStartCheckedDrivable = 0;
    let preStartGroundedDrivable = 0;

    drivableVehicles.forEach((v) => {
      const code = normalizeVehicleCode(v.vehicleId || v.number);
      if (!code) return;
      const catKey = classifyPreStartVehicleCategory(v);
      const bucketKey: VehicleCategoryMetric["key"] =
        catKey === "trailer" ? "diesel_tractor" : catKey;
      const catDef = CATEGORY_DEFS.find((c) => c.key === bucketKey);

      const reasons: string[] = [];
      if (v.operationalStatus === "Maintenance" || v.status === "Maintenance") {
        reasons.push("สถานะซ่อมบำรุง");
      } else if (v.operationalStatus === "Out of Service") {
        reasons.push("งดใช้งาน");
      }

      const openWos = activeMaintenanceByVehicle.get(code);
      if (openWos && openWos.length > 0) {
        const stageLabel = openWos[0].status === "In Workshop" ? "อยู่ในอู่ซ่อม" : "มีใบแจ้งซ่อมค้าง";
        if (!reasons.includes(stageLabel)) reasons.push(stageLabel);
      }

      const preStart = preStartByVehicle.get(code);
      if (preStart) {
        preStartCheckedDrivable += 1;
        if (preStart.overallResult.includes("Grounded")) {
          preStartGroundedDrivable += 1;
          reasons.push("ไม่ผ่านตรวจเช็คก่อนใช้");
        }
      }

      const isUnavailable = reasons.length > 0;
      const isAssignedToday = assignedVehicleCodesAll.has(code);

      totalDrivable += 1;
      categoryTotals[bucketKey].total += 1;
      if (isAssignedToday) {
        categoryTotals[bucketKey].assigned += 1;
      }

      if (isUnavailable) {
        categoryTotals[bucketKey].unavailable += 1;
        unavailableVehicleMap.set(code, {
          vehicleId: code,
          categoryLabel: catDef?.shortCode || "MH",
          reasons,
        });
      } else {
        readyDrivable += 1;
        categoryTotals[bucketKey].ready += 1;
        if (isAssignedToday) {
          assignedReadyDrivable += 1;
        }
      }
    });

    const unavailableVehiclesList = Array.from(unavailableVehicleMap.values()).sort((a, b) =>
      a.vehicleId.localeCompare(b.vehicleId, undefined, { numeric: true })
    );
    const unavailableDrivable = unavailableVehiclesList.length;
    const reserveReadyDrivable = Math.max(0, readyDrivable - assignedReadyDrivable);
    const fleetReadinessPct =
      totalDrivable > 0 ? Math.round((readyDrivable / totalDrivable) * 100) : 0;

    // Trailers summary (TTL-)
    const activeTrailers = allVehicles.filter(
      (v) => v.activeStatus !== "Inactive" && isTrailerVehicle(v)
    );
    const unavailableTrailers = activeTrailers.filter((v) => {
      const code = normalizeVehicleCode(v.vehicleId || v.number);
      return (
        v.operationalStatus === "Maintenance" ||
        v.operationalStatus === "Out of Service" ||
        v.status === "Maintenance" ||
        activeMaintenanceByVehicle.has(code) ||
        Boolean(preStartByVehicle.get(code)?.overallResult.includes("Grounded"))
      );
    });
    const readyTrailers = Math.max(0, activeTrailers.length - unavailableTrailers.length);

    // Conflict: Unavailable vehicle assigned to a driver today
    const unavailableAssignedConflicts: Array<{
      duty: MhDailyDutyRecord;
      reasons: string[];
    }> = [];
    dutiesForDate.forEach((duty) => {
      const vCode = normalizeVehicleCode(duty.vehicleNumber);
      if (!vCode || vCode === "-") return;
      const unavail = unavailableVehicleMap.get(vCode);
      if (unavail) {
        unavailableAssignedConflicts.push({
          duty,
          reasons: unavail.reasons,
        });
      }
    });

    // Category metrics array
    const categoryMetrics: VehicleCategoryMetric[] = CATEGORY_DEFS.map((def) => {
      const stats = categoryTotals[def.key];
      const readinessPct = stats.total > 0 ? Math.round((stats.ready / stats.total) * 100) : 0;
      const reserve = Math.max(0, stats.ready - Math.min(stats.ready, stats.assigned));
      return {
        key: def.key,
        label: def.label,
        shortCode: def.shortCode,
        total: stats.total,
        ready: stats.ready,
        assigned: stats.assigned,
        reserve,
        unavailable: stats.unavailable,
        readinessPct,
      };
    }).filter((c) => c.total > 0);

    // 3. Work Area Coverage & Shift Balance
    const coveredAreaKeys = new Set<string>();
    dutiesForDate.forEach((d) => {
      const cleanArea = String(d.workArea || "").trim();
      if (cleanArea && cleanArea !== "-") {
        coveredAreaKeys.add(cleanArea.toLowerCase());
      }
    });

    const totalWorkAreas = workAreaOptions.length;
    const uncoveredWorkAreas = workAreaOptions.filter(
      (area) => !coveredAreaKeys.has(area.trim().toLowerCase())
    );
    const coveredAreasCount = Math.max(0, totalWorkAreas - uncoveredWorkAreas.length);
    const areaCoveragePct =
      totalWorkAreas > 0 ? Math.round((coveredAreasCount / totalWorkAreas) * 100) : 0;

    const shiftStats = MH_SHIFTS.map((shiftName) => {
      const shiftDuties = dutiesForDate.filter((d) => d.shift === shiftName);
      const uniqueVehicles = new Set(
        shiftDuties
          .map((d) => normalizeVehicleCode(d.vehicleNumber))
          .filter((v) => v && v !== "-")
      ).size;
      const otCount = shiftDuties.filter(isDutyOvertime).length;
      const teamBreakdown = MH_TEAMS.map((t) => ({
        team: t,
        count: shiftDuties.filter((d) => d.team === t).length,
      }));
      const vehicleShortage = Math.max(0, shiftDuties.length - readyDrivable);
      return {
        shiftName,
        staffCount: shiftDuties.length,
        uniqueVehicles,
        otCount,
        teamBreakdown,
        vehicleShortage,
      };
    });

    const totalOtCount = shiftStats.reduce((sum, s) => sum + s.otCount, 0);
    const maxShiftDemand = Math.max(...shiftStats.map((s) => s.staffCount), 0);
    const hasVehicleShortageForShift = maxShiftDemand > readyDrivable && readyDrivable > 0;

    // 4. Overall Verdicts (Deterministic, real-data driven)
    // Manpower verdict
    let manpowerLevel: ReadinessLevel = "good";
    let manpowerVerdict = "กำลังคนเพียงพอ";
    if (totalStaff === 0) {
      manpowerLevel = "warning";
      manpowerVerdict = "ไม่พบรายชื่อพนักงาน";
    } else if (assignedStaffCount === 0) {
      manpowerLevel = "critical";
      manpowerVerdict = "ยังไม่ได้วางแผนวันนี้";
    } else if (awayButAssignedConflicts.length > 0 || workforcePresencePct < 75) {
      manpowerLevel = "critical";
      manpowerVerdict =
        awayButAssignedConflicts.length > 0 ? "พบคนลา/หยุดในแผน" : "กำลังคนขาด/ตึงตัวสูง";
    } else if (
      unassignedAvailableEmployees.length > 0 ||
      workforcePresencePct < 85 ||
      areaCoveragePct < 70
    ) {
      manpowerLevel = "warning";
      manpowerVerdict =
        unassignedAvailableEmployees.length > 0 ? "จัดทีมยังไม่ครบ" : "กำลังคนตึงตัว";
    }

    // Fleet readiness verdict
    let fleetLevel: ReadinessLevel = "good";
    let fleetVerdict = "รถพร้อมใช้งานสูง";
    if (totalDrivable === 0) {
      fleetLevel = "warning";
      fleetVerdict = "ไม่พบข้อมูลรถ";
    } else if (
      unavailableAssignedConflicts.length > 0 ||
      hasVehicleShortageForShift ||
      fleetReadinessPct < 70
    ) {
      fleetLevel = "critical";
      fleetVerdict = hasVehicleShortageForShift
        ? "รถไม่เพียงพอต่อกะ"
        : unavailableAssignedConflicts.length > 0
        ? "มีรถซ่อมถูกจัดขับ"
        : "รถพร้อมใช้ต่ำ";
    } else if (fleetReadinessPct < 85 || duplicateVehicleConflicts.length > 0) {
      fleetLevel = "warning";
      fleetVerdict =
        duplicateVehicleConflicts.length > 0 ? "พบจัดรถซ้ำในกะ" : "รถพร้อมใช้ระดับเฝ้าระวัง";
    }

    // Area coverage verdict
    let areaLevel: ReadinessLevel = "good";
    if (totalWorkAreas > 0) {
      if (areaCoveragePct < 50) areaLevel = "critical";
      else if (areaCoveragePct < 80) areaLevel = "warning";
    }

    // 5. Actionable Alerts List
    const alerts: PlanningAlertItem[] = [];

    if (awayButAssignedConflicts.length > 0) {
      const sample = awayButAssignedConflicts
        .slice(0, 3)
        .map((c) => `${c.duty.employeeName} (${c.statusLabel})`)
        .join(", ");
      const extra =
        awayButAssignedConflicts.length > 3
          ? ` และอีก ${awayButAssignedConflicts.length - 3} คน`
          : "";
      alerts.push({
        id: "away-assigned",
        severity: "critical",
        title: `พนักงานลา/ขาด/หยุด แต่ยังมีชื่อลงเวร (${awayButAssignedConflicts.length} คน)`,
        detail: `${sample}${extra}`,
        actionLabel: "ค้นหาในตาราง",
        onAction: onFocusSearch
          ? () => onFocusSearch(awayButAssignedConflicts[0].duty.employeeName)
          : undefined,
      });
    }

    if (unavailableAssignedConflicts.length > 0) {
      const sample = unavailableAssignedConflicts
        .slice(0, 3)
        .map((c) => `${c.duty.vehicleNumber} → ${c.duty.employeeName} (${c.reasons[0]})`)
        .join(", ");
      const extra =
        unavailableAssignedConflicts.length > 3
          ? ` และอีก ${unavailableAssignedConflicts.length - 3} คัน`
          : "";
      alerts.push({
        id: "unavail-vehicle-assigned",
        severity: "critical",
        title: `รถซ่อม/งดใช้ แต่ถูกมอบหมายให้ขับ (${unavailableAssignedConflicts.length} คัน)`,
        detail: `${sample}${extra}`,
        actionLabel: "ดูรถในตาราง",
        onAction: onFocusSearch
          ? () => onFocusSearch(unavailableAssignedConflicts[0].duty.vehicleNumber)
          : undefined,
      });
    }

    if (duplicateVehicleConflicts.length > 0) {
      const sample = duplicateVehicleConflicts
        .slice(0, 2)
        .map((c) => `${c.vehicleCode} (${c.shift}: ${c.drivers.join(" / ")})`)
        .join(", ");
      alerts.push({
        id: "duplicate-vehicle",
        severity: "warning",
        title: `รถถูกจัดซ้ำในกะเดียวกัน (${duplicateVehicleConflicts.length} คัน)`,
        detail: sample,
        actionLabel: "ตรวจสอบรถ",
        onAction: onFocusSearch
          ? () => onFocusSearch(duplicateVehicleConflicts[0].vehicleCode)
          : undefined,
      });
    }

    if (hasVehicleShortageForShift) {
      alerts.push({
        id: "vehicle-shortage",
        severity: "critical",
        title: `จำนวนคนขึ้นกะสูงกว่ารถพร้อมใช้งาน`,
        detail: `กะที่มีคนมากสุด ${maxShiftDemand} คน แต่รถพร้อมใช้มี ${readyDrivable} คัน (ขาด ${
          maxShiftDemand - readyDrivable
        } คัน)`,
      });
    }

    if (unassignedAvailableEmployees.length > 0) {
      const sample = unassignedAvailableEmployees
        .slice(0, 3)
        .map((e) => e.employeeName)
        .join(", ");
      const extra =
        unassignedAvailableEmployees.length > 3
          ? ` และอีก ${unassignedAvailableEmployees.length - 3} คน`
          : "";
      alerts.push({
        id: "unassigned-available",
        severity: "warning",
        title: `พนักงานพร้อมทำงานแต่ยังไม่ได้จัดทีม (${unassignedAvailableEmployees.length} คน)`,
        detail: `${sample}${extra}`,
        actionLabel: "กรองยังไม่จัดทีม",
        onAction: onFilterUnassigned,
      });
    }

    if (uncoveredWorkAreas.length > 0 && dutiesForDate.length > 0) {
      const sample = uncoveredWorkAreas.slice(0, 4).join(", ");
      const extra =
        uncoveredWorkAreas.length > 4 ? ` และอีก ${uncoveredWorkAreas.length - 4} พื้นที่` : "";
      alerts.push({
        id: "uncovered-areas",
        severity: "info",
        title: `พื้นที่รับผิดชอบที่ยังไม่มีคนลงประจำ (${uncoveredWorkAreas.length} พื้นที่)`,
        detail: `${sample}${extra}`,
      });
    }

    const criticalCount = alerts.filter((a) => a.severity === "critical").length;
    const warningCount = alerts.filter((a) => a.severity === "warning").length;
    const overallLevel: ReadinessLevel =
      criticalCount > 0 || manpowerLevel === "critical" || fleetLevel === "critical"
        ? "critical"
        : warningCount > 0 || manpowerLevel === "warning" || fleetLevel === "warning"
        ? "warning"
        : "good";

    const overallLabel =
      overallLevel === "good"
        ? "พร้อมปฏิบัติงาน"
        : overallLevel === "warning"
        ? "ควรตรวจสอบเพิ่มเติม"
        : "พบจุดต้องแก้ไขเร่งด่วน";

    return {
      hasAttendanceData,
      attendanceRecordedForMh,
      totalStaff,
      presentCount,
      lateCount,
      leaveCount,
      absentCount,
      offCount,
      awayCount,
      availableStaffCount,
      assignedStaffCount,
      effectiveAssignedCount,
      unassignedAvailableCount: unassignedAvailableEmployees.length,
      staffingPlanPct,
      workforcePresencePct,
      totalDrivable,
      readyDrivable,
      assignedReadyDrivable,
      reserveReadyDrivable,
      unavailableDrivable,
      fleetReadinessPct,
      preStartCheckedDrivable,
      preStartGroundedDrivable,
      unavailableVehiclesList,
      categoryMetrics,
      activeTrailersCount: activeTrailers.length,
      readyTrailers,
      unavailableTrailersCount: unavailableTrailers.length,
      totalWorkAreas,
      coveredAreasCount,
      areaCoveragePct,
      shiftStats,
      totalOtCount,
      manpowerLevel,
      manpowerVerdict,
      fleetLevel,
      fleetVerdict,
      areaLevel,
      alerts,
      criticalCount,
      warningCount,
      overallLevel,
      overallLabel,
    };
  }, [
    activeEmployees,
    allVehicles,
    drivableVehicles,
    dutiesForDate,
    workAreaOptions,
    attendanceDoc,
    activeMaintenanceRecords,
    preStartInspectionsForDate,
    onFilterUnassigned,
    onFocusSearch,
  ]);

  const overallColors = getStatusColorClasses(report.overallLevel);
  const manpowerColors = getStatusColorClasses(report.manpowerLevel);
  const fleetColors = getStatusColorClasses(report.fleetLevel);
  const areaColors = getStatusColorClasses(report.areaLevel);
  const issueTotal = report.criticalCount + report.warningCount;
  const issueLevel: ReadinessLevel =
    report.criticalCount > 0 ? "critical" : report.warningCount > 0 ? "warning" : "good";
  const issueColors = getStatusColorClasses(issueLevel);

  return (
    <section
      aria-label="รายงานประสิทธิภาพการวางแผนประจำวัน"
      className={PANEL_CLASS}
    >
      {/* Header Bar */}
      <div className={PANEL_HEADER_CLASS}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <Activity size={14} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
          <h2 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
            รายงานประสิทธิภาพการวางแผนประจำวัน
          </h2>
          <span className="text-[11px] text-slate-400 dark:text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[11.5px] font-bold text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
            {selectedDate}
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500" aria-hidden="true">
            ·
          </span>
          <span
            className={`inline-flex items-center gap-1 text-[11.5px] font-semibold ${overallColors.text}`}
          >
            {report.overallLevel === "good" ? (
              <CheckCircle2 size={12} className="shrink-0" />
            ) : report.overallLevel === "warning" ? (
              <AlertTriangle size={12} className="shrink-0" />
            ) : (
              <ShieldAlert size={12} className="shrink-0" />
            )}
            <span>{report.overallLabel}</span>
          </span>
          {isLoadingSupplemental && (
            <span className="text-[11px] text-[#5b738b] dark:text-slate-400">
              (กำลังอัปเดตข้อมูลเช็คชื่อ/ซ่อมบำรุง...)
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className={COMPACT_BTN_SECONDARY}
          aria-expanded={isExpanded}
        >
          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          <span>{isExpanded ? "ย่อรายงาน" : "แสดงรายงาน"}</span>
        </button>
      </div>

      {/* 4-Column Executive Readiness Strip (Always visible even when detailed section is collapsed) */}
      <div className="grid grid-cols-1 divide-y divide-[#e5ebf0] sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0 dark:divide-[#1e3a5f]">
        {/* Metric 1: Manpower Sufficiency */}
        <div className="px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
            <span className="inline-flex items-center gap-1 truncate">
              <Users size={11.5} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
              <span>ความเพียงพอของกำลังคน</span>
            </span>
            <span className={`shrink-0 font-semibold ${manpowerColors.text}`}>
              {report.manpowerVerdict}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {report.effectiveAssignedCount}
              </span>
              <span className="text-[11px] font-medium text-[#5b738b] dark:text-slate-400">
                / {report.availableStaffCount} คนพร้อมงาน
              </span>
            </div>
            <span className={`font-mono text-[11.5px] font-bold ${manpowerColors.text}`}>
              {report.staffingPlanPct}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#e5ebf0] dark:bg-[#1e3a5f]">
            <div
              className={`h-full transition-all ${manpowerColors.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, report.staffingPlanPct))}%` }}
            />
          </div>
          <p className="mt-1.5 truncate text-[10.5px] text-[#5b738b] tabular-nums dark:text-slate-400">
            {report.hasAttendanceData && report.attendanceRecordedForMh > 0 ? (
              <>
                ทั้งหมด {report.totalStaff} · ลา {report.leaveCount} · ขาด {report.absentCount} ·
                หยุด {report.offCount}
              </>
            ) : (
              <>
                กำลังพลทั้งหมด {report.totalStaff} คน · รอจัดทีม {report.unassignedAvailableCount} คน
              </>
            )}
          </p>
        </div>

        {/* Metric 2: Vehicle Readiness */}
        <div className="px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
            <span className="inline-flex items-center gap-1 truncate">
              <Truck size={11.5} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
              <span>ความพร้อมใช้งานของรถ</span>
            </span>
            <span className={`shrink-0 font-semibold ${fleetColors.text}`}>
              {report.fleetVerdict}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {report.readyDrivable}
              </span>
              <span className="text-[11px] font-medium text-[#5b738b] dark:text-slate-400">
                / {report.totalDrivable} คันพร้อมใช้
              </span>
            </div>
            <span className={`font-mono text-[11.5px] font-bold ${fleetColors.text}`}>
              {report.fleetReadinessPct}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#e5ebf0] dark:bg-[#1e3a5f]">
            <div
              className={`h-full transition-all ${fleetColors.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, report.fleetReadinessPct))}%` }}
            />
          </div>
          <p className="mt-1.5 truncate text-[10.5px] text-[#5b738b] tabular-nums dark:text-slate-400">
            จัดขับ {report.assignedReadyDrivable} · สำรอง {report.reserveReadyDrivable} · ซ่อม/งดใช้{" "}
            {report.unavailableDrivable} คัน
          </p>
        </div>

        {/* Metric 3: Area Coverage & Shift Balance */}
        <div className="px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin size={11.5} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
              <span>ความครอบคลุมพื้นที่ & กะ</span>
            </span>
            <span className={`shrink-0 font-semibold ${areaColors.text}`}>
              {report.totalWorkAreas > 0 ? `${report.areaCoveragePct}%` : "-"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {report.coveredAreasCount}
              </span>
              <span className="text-[11px] font-medium text-[#5b738b] dark:text-slate-400">
                / {report.totalWorkAreas} พื้นที่
              </span>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#5b738b] dark:text-slate-300">
              OT {report.totalOtCount} คน
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#e5ebf0] dark:bg-[#1e3a5f]">
            <div
              className={`h-full transition-all ${areaColors.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, report.areaCoveragePct))}%` }}
            />
          </div>
          <p className="mt-1.5 truncate text-[10.5px] text-[#5b738b] tabular-nums dark:text-slate-400">
            กะเช้า {report.shiftStats[0]?.staffCount || 0} คน · กะดึก{" "}
            {report.shiftStats[1]?.staffCount || 0} คน
          </p>
        </div>

        {/* Metric 4: Pre-Start Check & Plan Integrity */}
        <div className="px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#5b738b] dark:text-[#a3b1bf]">
            <span className="inline-flex items-center gap-1 truncate">
              <Wrench size={11.5} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
              <span>ตรวจเช็คก่อนใช้ & ข้อขัดแย้ง</span>
            </span>
            <span className={`shrink-0 font-semibold ${issueColors.text}`}>
              {issueTotal === 0 ? "ปกติ" : `${issueTotal} จุดต้องดู`}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className={`font-mono text-[17px] font-bold leading-tight ${issueColors.text}`}>
                {issueTotal}
              </span>
              <span className="text-[11px] font-medium text-[#5b738b] dark:text-slate-400">
                รายการแจ้งเตือน
              </span>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#075985] dark:text-[#38bdf8]">
              เช็ครถ {report.preStartCheckedDrivable}/{report.totalDrivable}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[2px] bg-[#e5ebf0] dark:bg-[#1e3a5f]">
            <div
              className="h-full bg-[#087eaf] transition-all dark:bg-[#38bdf8]"
              style={{
                width: `${
                  report.totalDrivable > 0
                    ? Math.min(
                        100,
                        Math.round((report.preStartCheckedDrivable / report.totalDrivable) * 100)
                      )
                    : 0
                }%`,
              }}
            />
          </div>
          <p className="mt-1.5 truncate text-[10.5px] text-[#5b738b] tabular-nums dark:text-slate-400">
            {report.preStartGroundedDrivable > 0
              ? `ไม่ผ่านตรวจเช็ค ${report.preStartGroundedDrivable} คัน · `
              : ""}
            เร่งด่วน {report.criticalCount} · เฝ้าระวัง {report.warningCount}
          </p>
        </div>
      </div>

      {/* Expandable 2-Column Analytical Detail */}
      {isExpanded && (
        <div className="grid grid-cols-1 divide-y divide-[#e5ebf0] border-t border-[#e5ebf0] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#1e3a5f] dark:border-[#1e3a5f]">
          {/* Left 7 cols: Fleet Readiness by Vehicle Category */}
          <div className="p-3.5 lg:col-span-7">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                ความพร้อมรถแยกตามประเภท
              </h3>
              {report.activeTrailersCount > 0 && (
                <span className="text-[11px] text-[#5b738b] tabular-nums dark:text-slate-400">
                  หางลาก (TTL) พร้อมใช้ {report.readyTrailers}/{report.activeTrailersCount} คัน
                  {report.unavailableTrailersCount > 0
                    ? ` · ซ่อม/งดใช้ ${report.unavailableTrailersCount} คัน`
                    : ""}
                </span>
              )}
            </div>

            {report.categoryMetrics.length === 0 ? (
              <p className="py-4 text-center text-[11.5px] text-[#5b738b] dark:text-slate-400">
                ยังไม่มีข้อมูลรถในระบบสำหรับคำนวณความพร้อมใช้งาน
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <thead>
                    <tr className="border-b border-[#d9e0e5] text-[10.5px] font-semibold text-[#5b738b] dark:border-[#1e3a5f] dark:text-slate-400">
                      <th className="py-1.5 pr-2">ประเภทรถ</th>
                      <th className="px-2 py-1.5 text-right">ทั้งหมด</th>
                      <th className="px-2 py-1.5 text-right">พร้อมใช้</th>
                      <th className="px-2 py-1.5 text-right">จัดขับ</th>
                      <th className="px-2 py-1.5 text-right">สำรอง</th>
                      <th className="px-2 py-1.5 text-right">ซ่อม/งดใช้</th>
                      <th className="w-[120px] py-1.5 pl-2 text-right">อัตราพร้อมใช้</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]/70">
                    {report.categoryMetrics.map((cat) => {
                      const catLevel: ReadinessLevel =
                        cat.readinessPct >= 85
                          ? "good"
                          : cat.readinessPct >= 70
                          ? "warning"
                          : "critical";
                      const catColors = getStatusColorClasses(catLevel);
                      return (
                        <tr
                          key={cat.key}
                          className="hover:bg-[#f7f9fb] dark:hover:bg-[#152646]/60"
                        >
                          <td className="py-1.5 pr-2 font-medium text-[#1d2d3e] whitespace-nowrap dark:text-slate-100">
                            <span>{cat.label}</span>
                            <span className="ml-1.5 font-mono text-[10.5px] text-[#5b738b] dark:text-slate-400">
                              ({cat.shortCode})
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[#32363a] dark:text-slate-200">
                            {cat.total}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                            {cat.ready}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-[#075985] dark:text-[#38bdf8]">
                            {cat.assigned}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-[#5b738b] dark:text-slate-300">
                            {cat.reserve}
                          </td>
                          <td
                            className={`px-2 py-1.5 text-right font-mono tabular-nums ${
                              cat.unavailable > 0
                                ? "font-bold text-[#bb0000] dark:text-rose-400"
                                : "text-[#788fa6] dark:text-slate-500"
                            }`}
                          >
                            {cat.unavailable}
                          </td>
                          <td className="py-1.5 pl-2">
                            <div className="flex items-center justify-end gap-2">
                              <div className="h-1.5 w-14 overflow-hidden rounded-[2px] bg-[#e5ebf0] dark:bg-[#1e3a5f]">
                                <div
                                  className={`h-full ${catColors.bar}`}
                                  style={{ width: `${cat.readinessPct}%` }}
                                />
                              </div>
                              <span
                                className={`w-9 text-right font-mono text-[11px] font-bold tabular-nums ${catColors.text}`}
                              >
                                {cat.readinessPct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Unavailable Vehicles Detail Footer */}
            {report.unavailableVehiclesList.length > 0 && (
              <div className="mt-2.5 border-t border-[#edf1f4] pt-2 text-[11px] dark:border-[#1e3a5f]/70">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[#5b738b] dark:text-slate-400">
                  <span className="font-semibold text-[#bb0000] dark:text-rose-400">
                    รถที่ไม่พร้อมใช้ ({report.unavailableVehiclesList.length} คัน):
                  </span>
                  {report.unavailableVehiclesList.map((uv, idx) => (
                    <span key={uv.vehicleId} className="inline-flex items-baseline gap-1">
                      <button
                        type="button"
                        onClick={() => onFocusSearch?.(uv.vehicleId)}
                        className="font-mono font-semibold text-[#1d2d3e] underline decoration-dotted underline-offset-2 hover:text-[#087eaf] cursor-pointer dark:text-slate-200 dark:hover:text-[#38bdf8]"
                        title={`คลิกเพื่อค้นหา ${uv.vehicleId} ในตารางมอบหมายงาน`}
                      >
                        {uv.vehicleId}
                      </button>
                      <span className="text-[10.5px]">({uv.reasons[0]})</span>
                      {idx < report.unavailableVehiclesList.length - 1 && (
                        <span aria-hidden="true">·</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right 5 cols: Shift Balance & Actionable Planning Checklist */}
          <div className="flex flex-col divide-y divide-[#edf1f4] lg:col-span-5 dark:divide-[#1e3a5f]/70">
            {/* Shift & Attendance Breakdown */}
            <div className="p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  สมดุลกำลังคนรายกะ & สถานะเข้างาน
                </h3>
                <span className="text-[10.5px] text-[#5b738b] tabular-nums dark:text-slate-400">
                  {report.hasAttendanceData && report.attendanceRecordedForMh > 0
                    ? `เช็คชื่อแล้ว ${report.attendanceRecordedForMh}/${report.totalStaff} คน`
                    : "ยังไม่บันทึกเช็คชื่อวันนี้"}
                </span>
              </div>

              <div className="space-y-1.5 text-[11.5px]">
                {report.shiftStats.map((st) => {
                  const isMorning = st.shiftName === "กะเช้า";
                  const teamText = st.teamBreakdown
                    .filter((t) => t.count > 0)
                    .map((t) => `${t.team.replace("ทีม ", "")}:${t.count}`)
                    .join(" · ");
                  return (
                    <div
                      key={st.shiftName}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#edf1f4] bg-[#f9fbfc] px-2.5 py-1.5 dark:border-[#1e3a5f]/80 dark:bg-[#0d1930]"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-[#1d2d3e] dark:text-slate-100">
                        {isMorning ? (
                          <Sun size={12} className="shrink-0 text-[#b45309] dark:text-amber-400" />
                        ) : (
                          <Moon size={12} className="shrink-0 text-[#075985] dark:text-[#38bdf8]" />
                        )}
                        <span>{st.shiftName}</span>
                        <span className="font-mono font-bold text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                          {st.staffCount} คน
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#5b738b] tabular-nums dark:text-slate-400">
                        <span>รถ {st.uniqueVehicles} คัน</span>
                        {teamText && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{teamText}</span>
                          </>
                        )}
                        {st.otCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-[#b45309] dark:text-amber-400">
                              <Clock size={10.5} />
                              OT {st.otCount}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {report.hasAttendanceData && report.attendanceRecordedForMh > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#5b738b] tabular-nums dark:text-slate-400">
                  <span>
                    มาปกติ{" "}
                    <strong className="font-mono text-[#107e3e] dark:text-emerald-400">
                      {report.presentCount}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    สาย{" "}
                    <strong className="font-mono text-[#b45309] dark:text-amber-400">
                      {report.lateCount}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    ลา{" "}
                    <strong className="font-mono text-[#075985] dark:text-[#38bdf8]">
                      {report.leaveCount}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    ขาด{" "}
                    <strong className="font-mono text-[#bb0000] dark:text-rose-400">
                      {report.absentCount}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    หยุด{" "}
                    <strong className="font-mono text-[#5b738b] dark:text-slate-300">
                      {report.offCount}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            {/* Actionable Planning Alerts */}
            <div className="p-3.5">
              <h3 className="mb-2 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                รายการตรวจสอบและข้อเสนอแนะวันนี้
              </h3>

              {report.alerts.length === 0 ? (
                <div className="flex items-start gap-2 rounded-[4px] border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-2 text-[11.5px] text-[#166534] dark:border-emerald-800/60 dark:bg-emerald-950/35 dark:text-emerald-300">
                  <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold">แผนประจำวันที่ {selectedDate} พร้อมปฏิบัติงาน</p>
                    <p className="text-[11px] opacity-85">
                      ไม่พบคนลาที่ยังมีชื่อลงเวร ไม่พบรถซ่อมหรือรถซ้ำในกะเดียวกัน และจัดทีมครบทุกคนแล้ว
                    </p>
                  </div>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {report.alerts.map((alert) => {
                    const boxStyle =
                      alert.severity === "critical"
                        ? "border-[#fecaca] bg-[#fef2f2] text-[#991b1b] dark:border-rose-800/60 dark:bg-rose-950/35 dark:text-rose-200"
                        : alert.severity === "warning"
                        ? "border-[#fde68a] bg-[#fffbeb] text-[#92400e] dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
                        : "border-[#d9e0e5] bg-[#f7f9fb] text-[#354a5f] dark:border-[#1e3a5f] dark:bg-[#0d1930] dark:text-slate-300";
                    return (
                      <li
                        key={alert.id}
                        className={`flex items-start justify-between gap-2 rounded-[4px] border px-2.5 py-1.5 text-[11px] ${boxStyle}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 font-semibold">
                            {alert.severity === "critical" ? (
                              <ShieldAlert size={12} className="shrink-0" />
                            ) : alert.severity === "warning" ? (
                              <AlertTriangle size={12} className="shrink-0" />
                            ) : (
                              <MapPin size={12} className="shrink-0" />
                            )}
                            <span className="truncate">{alert.title}</span>
                          </div>
                          <p className="mt-0.5 text-[10.5px] opacity-90">{alert.detail}</p>
                        </div>

                        {alert.actionLabel && alert.onAction && (
                          <button
                            type="button"
                            onClick={alert.onAction}
                            className="mt-0.5 shrink-0 rounded-[3px] border border-current/25 bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold transition-colors hover:bg-white cursor-pointer dark:bg-[#111e38]/80 dark:hover:bg-[#152b4f]"
                          >
                            {alert.actionLabel}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
