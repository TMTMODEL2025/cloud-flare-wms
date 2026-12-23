/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect, useRef } from "react";
import {
  Users,
  Plus,
  Search,
  RotateCcw,
  Edit3,
  Eye,
  Power,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Calendar,
  Layers,
  FileText,
  Truck,
  Phone,
  Briefcase,
  Building,
  UserX,
  UserCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  ClipboardList,
  Camera,
  Upload,
  Trash2,
} from "lucide-react";
import {
  Employee,
  EMPLOYEE_GRADES,
  EmployeeGrade,
  EmployeeRole,
  EmploymentStatus,
  VehicleAssignment,
  Vehicle,
  AssignmentStatus,
  WmsSectionId,
} from "../types/officer";
import {
  EMPLOYEE_ROLES,
  isDriverRole,
  isMhDepartment,
  MASTER_DEPARTMENTS,
  normalizeDepartmentName,
} from "../data/officerData";
import {
  getDefaultSectionsForRoleAndDept,
  getSectionMeta,
  resolveEmployeeAllowedSections,
  WMS_SECTIONS,
} from "../utils/sectionPermissions";
import {
  MhDailyDutyRecord,
  loadCachedMhDailyDuties,
  subscribeToMhDailyDuties,
} from "../services/forkliftDataService";
import { DailyDutyAssignmentPanel } from "./DailyDutyAssignmentPanel";
import { EmployeeRbacModal } from "./EmployeeRbacModal";
import { useAuth } from "../contexts/AuthContext";
import { useMenuPermission } from "../hooks/useMenuPermission";
import {
  canAccessSubMenu,
  resolveEmployeeRbacPermissions,
  TOTAL_RBAC_MENU_COUNT,
} from "../utils/rbacRegistry";
import {
  compareEmployeesByPosition,
  comparePositionLabels,
  getEmployeePositionRank,
  getRoleSeniorityRank,
} from "../utils/positionOrder";

/**
 * บีบอัดรูปถ่ายพนักงานให้เป็นขนาดไม่เกิน 320x320 px (JPEG 82%)
 * เพื่อความรวดเร็วในการบันทึกและซิงค์ขึ้น Cloud / localStorage
 */
async function compressEmployeePhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WEBP)");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("ไฟล์รูปภาพไม่ถูกต้อง"));
      img.onload = () => {
        const maxSize = 320;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.82);
        resolve(compressedDataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

interface EmployeeManagementProps {
  employees: Employee[];
  vehicles: Vehicle[];
  assignments: VehicleAssignment[];
  onUpdateEmployees: (updated: Employee[]) => void;
  onUpdateAssignments: (updated: VehicleAssignment[]) => void;
  onNavigateToAssignment?: () => void;
  onNavigateToVehicles?: () => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
  hideSubTabs?: boolean;
  hideAssignedVehicleColumn?: boolean;
  lockedDepartment?: string;
  groupBy?: "department" | "position";
}

// ============================================================================
// SAP Fiori Horizon Compact Tokens (Harmonized with TransportOperations)
// ============================================================================
const EMP_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const EMP_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const EMP_INPUT =
  "h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const EMP_SELECT = `${EMP_INPUT} cursor-pointer`;
const EMP_BTN_BASE =
  "inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[12px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const EMP_BTN_PRIMARY = `${EMP_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const EMP_BTN_SECONDARY = `${EMP_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const EMP_BTN_COMPACT_BASE =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const EMP_BTN_COMPACT_SECONDARY = `${EMP_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const EMP_BTN_COMPACT_DANGER_GHOST = `${EMP_BTN_COMPACT_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#0d1b33] dark:text-rose-300 dark:hover:border-rose-500 dark:hover:bg-rose-950/40`;
const EMP_BTN_COMPACT_DANGER_SOLID = `${EMP_BTN_COMPACT_BASE} border-[#bb0000] bg-[#bb0000] text-white hover:border-[#991b1b] hover:bg-[#991b1b]`;
const EMP_BTN_COMPACT_ACTIVE = `${EMP_BTN_COMPACT_BASE} border-[#86efac] bg-white text-[#107e3e] hover:border-[#107e3e] hover:bg-[#f0fdf4] dark:border-emerald-700/80 dark:bg-[#0d1b33] dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40`;
const EMP_KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5 sm:py-2.5";
const EMP_KPI_LABEL =
  "truncate text-[11px] font-semibold leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";
const EMP_MODAL_LABEL =
  "mb-1 block text-[11.5px] font-semibold leading-tight text-[#32363a] dark:text-slate-200";

function matchesLockedDepartment(dept?: string, lockedDepartment?: string): boolean {
  if (!lockedDepartment) return true;
  const clean = normalizeDepartmentName(dept).toLowerCase();
  const target = normalizeDepartmentName(lockedDepartment).toLowerCase();
  if (clean === target) return true;
  if (isMhDepartment(target)) {
    return isMhDepartment(clean);
  }
  return false;
}

export function EmployeeManagement({
  employees,
  vehicles,
  assignments,
  onUpdateEmployees,
  onUpdateAssignments,
  onNavigateToAssignment,
  onNavigateToVehicles,
  onLogTransaction,
  hideSubTabs = false,
  hideAssignedVehicleColumn = false,
  lockedDepartment,
  groupBy = "department",
}: EmployeeManagementProps) {
  const isPositionMode = groupBy === "position";
  const tableColSpan = hideAssignedVehicleColumn ? 9 : 10;
  const { currentUser } = useAuth();
  const activeRbacSubMenuId = lockedDepartment ? "mh.employees" : "admin.workforce";
  const menuPerm = useMenuPermission(activeRbacSubMenuId);
  const canMutateEmployees = menuPerm.canOperate || menuPerm.canApprove;
  const canManageRbac = !lockedDepartment && (menuPerm.canOperate || menuPerm.canApprove);

  // Search & Filter state
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [filterDepartment, setFilterDepartment] = useState<string>("All");
  const [filterRole, setFilterRole] = useState<string>("All");
  const [filterPosition, setFilterPosition] = useState<string>("All");
  const [filterStatus, setFilterStatus] = useState<string>("All");

  // Sorting state (defaults to standard job position hierarchy)
  const [sortKey, setSortKey] = useState<keyof Employee>("jobPosition");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  // Collapsible Group Overrides (Department mode defaults collapsed; Position mode defaults expanded)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Modals state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [viewingEmployee, setViewingEmployee] = useState<Employee | null>(null);
  const [rbacModalEmployee, setRbacModalEmployee] = useState<Employee | null>(null);
  const [assigningVehicleEmployee, setAssigningVehicleEmployee] = useState<Employee | null>(null);

  // Quick photo upload from table row
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPhotoTargetEmp, setQuickPhotoTargetEmp] = useState<Employee | null>(null);

  // In-place confirmation state for Deactivation
  const [confirmingDeactivateId, setConfirmingDeactivateId] = useState<string | null>(null);

  // Active Sub-Tab: Employee Registry vs Daily Duty Assignment (Supervisor)
  const [activeSubTab, setActiveSubTab] = useState<"registry" | "daily_duty">("registry");
  const [dailyDuties, setDailyDuties] = useState<MhDailyDutyRecord[]>(() =>
    loadCachedMhDailyDuties()
  );

  useEffect(() => {
    const unsub = subscribeToMhDailyDuties((cloudRecords) => {
      setDailyDuties(cloudRecords);
    });
    return () => unsub();
  }, []);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const todayDate = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);

  // Today's Daily Duty lookup by employeeId / employeeName
  const todayDailyDutyMap = useMemo(() => {
    const map = new Map<string, MhDailyDutyRecord>();
    dailyDuties
      .filter((d) => d.workingDate === todayDate)
      .forEach((d) => {
        if (d.employeeId) map.set(d.employeeId.trim().toLowerCase(), d);
        if (d.employeeName) map.set(d.employeeName.trim().toLowerCase(), d);
      });
    return map;
  }, [dailyDuties, todayDate]);

  // Active assignment lookup for drivers on today's working date
  const activeDriverAssignmentMap = useMemo(() => {
    const map = new Map<string, VehicleAssignment>();
    assignments.forEach((a) => {
      if (
        a.workingDate === todayDate &&
        (a.status === "Assigned" || a.status === "In Progress")
      ) {
        map.set(a.driverEmployeeId, a);
        map.set(a.driverId, a);
      }
    });
    return map;
  }, [assignments, todayDate]);

  // Overall assignment count by employee
  const employeeAssignmentCountMap = useMemo(() => {
    const map = new Map<string, number>();
    assignments.forEach((a) => {
      const idKey = a.driverEmployeeId || a.driverId;
      map.set(idKey, (map.get(idKey) || 0) + 1);
    });
    return map;
  }, [assignments]);

  // Employees scoped to lockedDepartment when opened inside a department-specific menu (e.g. Material Handling - Fleet)
  const scopedEmployees = useMemo(
    () =>
      lockedDepartment
        ? employees.filter((e) => matchesLockedDepartment(e.department, lockedDepartment))
        : employees,
    [employees, lockedDepartment]
  );

  // Distinct job positions for filter dropdown (always ordered by standard position hierarchy)
  const availablePositions = useMemo(() => {
    const positionRankMap = new Map<string, number>();
    scopedEmployees.forEach((e) => {
      if (e.jobPosition) {
        const rank = getEmployeePositionRank(e);
        const existing = positionRankMap.get(e.jobPosition);
        if (existing === undefined || rank < existing) {
          positionRankMap.set(e.jobPosition, rank);
        }
      }
    });
    return Array.from(positionRankMap.keys()).sort((a, b) => {
      const rankDiff = (positionRankMap.get(a) ?? 130) - (positionRankMap.get(b) ?? 130);
      if (rankDiff !== 0) return rankDiff;
      return comparePositionLabels(a, b);
    });
  }, [scopedEmployees]);

  // Distinct departments for filter dropdown
  const availableDepartments = useMemo(() => {
    if (lockedDepartment) {
      return [normalizeDepartmentName(lockedDepartment) || lockedDepartment];
    }
    const depts = new Set<string>(MASTER_DEPARTMENTS);
    employees.forEach((e) => {
      const normalized = normalizeDepartmentName(e.department);
      if (normalized && normalized !== "-") depts.add(normalized);
    });
    return Array.from(depts).sort();
  }, [employees, lockedDepartment]);

  const hasActiveAdmin = useMemo(
    () =>
      employees.some(
        (e) =>
          e.employmentStatus === "Active" &&
          resolveEmployeeAllowedSections(e).includes("admin_hr")
      ),
    [employees]
  );

  // Workforce KPI Metrics
  const metrics = useMemo(() => {
    const total = scopedEmployees.length;
    const active = scopedEmployees.filter((e) => e.employmentStatus === "Active").length;
    const inactive = scopedEmployees.filter((e) => e.employmentStatus === "Inactive").length;
    const activeDrivers = scopedEmployees.filter((e) => isDriverRole(e.role) && e.employmentStatus === "Active").length;
    const onDutyDriversToday = Array.from(activeDriverAssignmentMap.keys()).length;
    const officersAndSupervisors = scopedEmployees.filter(
      (e) =>
        (e.role === "Officer" ||
          e.role === "Sr.Warehouse Officer" ||
          e.role === "Supervisor" ||
          e.role === "Assistant Manager" ||
          e.role === "Manager") &&
        e.employmentStatus === "Active"
    ).length;

    return {
      total,
      active,
      inactive,
      activeDrivers,
      onDutyDriversToday,
      officersAndSupervisors,
    };
  }, [scopedEmployees, activeDriverAssignmentMap]);

  // Filtered and Sorted employees
  const filteredEmployees = useMemo(() => {
    return scopedEmployees
      .filter((emp) => {
        if (searchKeyword.trim()) {
          const q = searchKeyword.toLowerCase();
          const searchable = [
            emp.employeeId,
            emp.employeeName,
            emp.department,
            emp.jobPosition,
            emp.role,
            emp.employeeGrade || "",
            emp.phoneNumber,
            emp.notes || "",
          ]
            .join(" ")
            .toLowerCase();

          if (!searchable.includes(q)) return false;
        }

        if (!lockedDepartment && filterDepartment !== "All" && emp.department !== filterDepartment) {
          return false;
        }

        if (filterRole !== "All" && emp.role !== filterRole) {
          return false;
        }

        if (filterPosition !== "All" && emp.jobPosition !== filterPosition) {
          return false;
        }

        if (filterStatus !== "All" && emp.employmentStatus !== filterStatus) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortKey === "jobPosition") {
          const cmp = compareEmployeesByPosition(a, b);
          return sortOrder === "asc" ? cmp : -cmp;
        }

        if (sortKey === "role") {
          const roleDiff = getRoleSeniorityRank(a.role) - getRoleSeniorityRank(b.role);
          if (roleDiff !== 0) return sortOrder === "asc" ? roleDiff : -roleDiff;

          const posComp = String(a.jobPosition ?? "").localeCompare(String(b.jobPosition ?? ""), "th", { numeric: true });
          if (posComp !== 0) return sortOrder === "asc" ? posComp : -posComp;

          return String(a.employeeId ?? "").localeCompare(String(b.employeeId ?? ""), undefined, { numeric: true });
        }

        const valA = a[sortKey] ?? "";
        const valB = b[sortKey] ?? "";
        const comp = String(valA).localeCompare(String(valB), undefined, { numeric: true });
        return sortOrder === "asc" ? comp : -comp;
      });
  }, [scopedEmployees, lockedDepartment, searchKeyword, filterDepartment, filterRole, filterPosition, filterStatus, sortKey, sortOrder]);

  // Group filtered employees by Department / Section OR by Position (Job Position)
  const groupedEmployees = useMemo(() => {
    const groupMap = new Map<string, Employee[]>();
    filteredEmployees.forEach((emp) => {
      const groupKey = isPositionMode
        ? emp.jobPosition?.trim() || emp.role || "ไม่ระบุตำแหน่ง / Unassigned"
        : emp.department?.trim() || "ไม่ระบุแผนก / Unassigned";
      const list = groupMap.get(groupKey);
      if (list) {
        list.push(emp);
      } else {
        groupMap.set(groupKey, [emp]);
      }
    });

    const groups = Array.from(groupMap.entries()).map(([groupKey, list]) => {
      const activeCount = list.filter((e) => e.employmentStatus === "Active").length;
      const inactiveCount = list.length - activeCount;
      const driverCount = list.filter((e) => isDriverRole(e.role)).length;
      const minPositionRank = Math.min(...list.map((e) => getEmployeePositionRank(e)));
      return {
        groupKey,
        groupLabel: groupKey,
        employees: list,
        activeCount,
        inactiveCount,
        driverCount,
        minPositionRank,
      };
    });

    if (isPositionMode) {
      groups.sort((a, b) => {
        const rankDiff = a.minPositionRank - b.minPositionRank;
        if (rankDiff !== 0) {
          return (sortKey === "jobPosition" || sortKey === "role") && sortOrder === "desc"
            ? -rankDiff
            : rankDiff;
        }
        const labelComp = a.groupLabel.localeCompare(b.groupLabel, "th", { numeric: true });
        return (sortKey === "jobPosition" || sortKey === "role") && sortOrder === "desc"
          ? -labelComp
          : labelComp;
      });
    } else {
      groups.sort((a, b) => {
        const comp = a.groupLabel.localeCompare(b.groupLabel, undefined, { numeric: true });
        return sortKey === "department" && sortOrder === "desc" ? -comp : comp;
      });
    }

    return groups;
  }, [filteredEmployees, isPositionMode, sortKey, sortOrder]);

  const isGroupExpanded = (groupKey: string) => expandedGroups[groupKey] ?? isPositionMode;

  const expandedGroupCount = useMemo(
    () => groupedEmployees.filter((g) => expandedGroups[g.groupKey] ?? isPositionMode).length,
    [groupedEmployees, expandedGroups, isPositionMode]
  );

  const toggleGroup = (groupKey: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [groupKey]: !(prev[groupKey] ?? isPositionMode),
    }));
  };

  const handleExpandAllGroups = () => {
    const next: Record<string, boolean> = {};
    groupedEmployees.forEach((g) => {
      next[g.groupKey] = true;
    });
    setExpandedGroups(next);
  };

  const handleCollapseAllGroups = () => {
    const next: Record<string, boolean> = {};
    groupedEmployees.forEach((g) => {
      next[g.groupKey] = false;
    });
    setExpandedGroups(next);
  };

  // Sort click helper
  const handleSort = (key: keyof Employee) => {
    if (sortKey === key) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortOrder("asc");
    }
  };

  // HANDLER: ADD EMPLOYEE
  const handleAddEmployee = (form: {
    employeeId: string;
    employeeName: string;
    department: string;
    jobPosition: string;
    role: EmployeeRole;
    employeeGrade?: EmployeeGrade;
    phoneNumber: string;
    employmentStatus: EmploymentStatus;
    allowedSections: WmsSectionId[];
    photoUrl?: string;
    licenseType?: string;
    notes?: string;
  }) => {
    const trimmedId = form.employeeId.trim().toUpperCase();

    const exists = employees.some(
      (e) => e.employeeId.toUpperCase() === trimmedId || e.id.toUpperCase() === trimmedId
    );

    if (exists) {
      return {
        success: false,
        error: `Employee ID "${trimmedId}" is already registered. Employee ID must be unique across the organization.`,
      };
    }

    if (!form.allowedSections || form.allowedSections.length === 0) {
      return {
        success: false,
        error: "กรุณาเลือกส่วนงานที่อนุญาตให้พนักงานเข้าใช้งานอย่างน้อย 1 ส่วนงาน",
      };
    }

    const cleanPhone = form.phoneNumber.trim();
    if (cleanPhone) {
      const phoneDigits = cleanPhone.replace(/[^0-9]/g, "");
      if (phoneDigits.length < 9 || phoneDigits.length > 12) {
        return {
          success: false,
          error: "Please provide a valid phone number with 9 to 11 digits (e.g. 081-456-7890).",
        };
      }
    }

    const now = new Date();
    const timestampStr =
      now.toLocaleDateString("en-CA") +
      " " +
      now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

    const newEmp: Employee = {
      id: trimmedId,
      employeeId: trimmedId,
      employeeName: form.employeeName.trim(),
      department: lockedDepartment ? lockedDepartment : form.department.trim(),
      jobPosition: form.jobPosition.trim(),
      role: form.role,
      employeeGrade: form.employeeGrade || undefined,
      phoneNumber: cleanPhone,
      employmentStatus: form.employmentStatus,
      allowedSections: form.allowedSections,
      photoUrl: form.photoUrl || undefined,
      licenseType: isDriverRole(form.role) ? form.licenseType?.trim() || "Class 2 Industrial Heavy Equipment" : undefined,
      notes: form.notes?.trim() || undefined,
      legacyDriverId: isDriverRole(form.role) ? trimmedId : undefined,
      createdAt: timestampStr,
      updatedAt: timestampStr,
    };

    const updatedList = [newEmp, ...employees];
    onUpdateEmployees(updatedList);
    setShowAddModal(false);
    showToast(`Employee "${newEmp.employeeName}" (${newEmp.employeeId}) registered successfully.`);

    onLogTransaction?.(
      `Registered employee ${newEmp.employeeId} (${newEmp.employeeName} · ${newEmp.role})`,
      newEmp.employeeId,
      "Completed"
    );

    return { success: true };
  };

  // Count active users with admin.workforce access so we never lock out Admin & Workforce
  const countOtherActiveAdmins = (excludeEmployeeId: string) =>
    employees.filter((e) => {
      if (e.employeeId === excludeEmployeeId || e.employmentStatus !== "Active") {
        return false;
      }
      const resolved = resolveEmployeeRbacPermissions(e);
      return canAccessSubMenu(resolved.permissions, "admin.workforce");
    }).length;

  const handleSaveEmployeeRbac = (updatedEmployee: Employee) => {
    const updatedList = employees.map((e) =>
      e.employeeId === updatedEmployee.employeeId ? updatedEmployee : e
    );
    onUpdateEmployees(updatedList);
    setRbacModalEmployee(null);
    const resolved = resolveEmployeeRbacPermissions(updatedEmployee);
    const modeLabel = resolved.rbacMode === "custom" ? "Custom" : "Default";
    showToast(
      `บันทึกสิทธิ์เมนูย่อยของ ${updatedEmployee.employeeName} (${modeLabel} · ${resolved.enabledMenuCount}/${TOTAL_RBAC_MENU_COUNT} เมนู) เรียบร้อยแล้ว`
    );
    onLogTransaction?.(
      `Updated RBAC menu permissions for ${updatedEmployee.employeeId} (${updatedEmployee.employeeName}) → ${modeLabel} (${resolved.enabledMenuCount}/${TOTAL_RBAC_MENU_COUNT} sub-menus)`,
      updatedEmployee.employeeId,
      "Completed"
    );
  };

  // HANDLER: EDIT EMPLOYEE
  const handleEditEmployee = (form: {
    employeeName: string;
    department: string;
    jobPosition: string;
    role: EmployeeRole;
    employeeGrade?: EmployeeGrade;
    phoneNumber: string;
    employmentStatus: EmploymentStatus;
    allowedSections: WmsSectionId[];
    photoUrl?: string;
    licenseType?: string;
    notes?: string;
  }) => {
    if (!editingEmployee) return { success: false, error: "No employee selected for editing." };

    if (!form.allowedSections || form.allowedSections.length === 0) {
      return {
        success: false,
        error: "กรุณาเลือกส่วนงานที่อนุญาตให้พนักงานเข้าใช้งานอย่างน้อย 1 ส่วนงาน",
      };
    }

    const wasActiveAdmin =
      editingEmployee.employmentStatus === "Active" &&
      resolveEmployeeAllowedSections(editingEmployee).includes("admin_hr");
    const willBeActiveAdmin =
      form.employmentStatus === "Active" && form.allowedSections.includes("admin_hr");

    if (wasActiveAdmin && !willBeActiveAdmin && countOtherActiveAdmins(editingEmployee.employeeId) === 0) {
      return {
        success: false,
        error: "ไม่สามารถปิดใช้งานหรือถอดสิทธิ์งานบริหารและกำลังพลจากผู้ดูแลระบบคนสุดท้ายได้",
      };
    }

    const cleanPhone = form.phoneNumber.trim();
    if (cleanPhone) {
      const phoneDigits = cleanPhone.replace(/[^0-9]/g, "");
      if (phoneDigits.length < 9 || phoneDigits.length > 12) {
        return {
          success: false,
          error: "Please provide a valid phone number with 9 to 11 digits (e.g. 081-456-7890).",
        };
      }
    }

    const now = new Date();
    const timestampStr =
      now.toLocaleDateString("en-CA") +
      " " +
      now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

    const updatedList = employees.map((emp) => {
      if (emp.employeeId === editingEmployee.employeeId) {
        return {
          ...emp,
          employeeName: form.employeeName.trim(),
          department: form.department.trim(),
          jobPosition: form.jobPosition.trim(),
          role: form.role,
          employeeGrade: form.employeeGrade || undefined,
          phoneNumber: cleanPhone,
          employmentStatus: form.employmentStatus,
          allowedSections: form.allowedSections,
          photoUrl: form.photoUrl || undefined,
          licenseType: isDriverRole(form.role) ? form.licenseType?.trim() || emp.licenseType : undefined,
          notes: form.notes?.trim() || undefined,
          updatedAt: timestampStr,
        };
      }
      return emp;
    });

    onUpdateEmployees(updatedList);
    setEditingEmployee(null);
    showToast(`Updated employee details for ${editingEmployee.employeeId} (${form.employeeName}).`);

    onLogTransaction?.(
      `Updated profile for employee ${editingEmployee.employeeId} (${form.employeeName})`,
      editingEmployee.employeeId,
      "Completed"
    );

    return { success: true };
  };

  // HANDLER: QUICK PHOTO UPLOAD / UPDATE FOR AN EMPLOYEE
  const handleUpdateEmployeePhoto = (targetEmployee: Employee, newPhotoUrl?: string) => {
    const now = new Date();
    const timestampStr =
      now.toLocaleDateString("en-CA") +
      " " +
      now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

    const updatedList = employees.map((emp) => {
      if (emp.employeeId === targetEmployee.employeeId) {
        return {
          ...emp,
          photoUrl: newPhotoUrl || undefined,
          updatedAt: timestampStr,
        };
      }
      return emp;
    });

    onUpdateEmployees(updatedList);

    if (viewingEmployee && viewingEmployee.employeeId === targetEmployee.employeeId) {
      setViewingEmployee({
        ...viewingEmployee,
        photoUrl: newPhotoUrl || undefined,
        updatedAt: timestampStr,
      });
    }

    showToast(
      newPhotoUrl
        ? `อัปเดตรูปถ่ายของ ${targetEmployee.employeeName} (${targetEmployee.employeeId}) เรียบร้อยแล้ว`
        : `ลบรูปถ่ายของ ${targetEmployee.employeeName} (${targetEmployee.employeeId}) เรียบร้อยแล้ว`
    );

    onLogTransaction?.(
      `${newPhotoUrl ? "Uploaded" : "Removed"} employee photo for ${targetEmployee.employeeId} (${targetEmployee.employeeName})`,
      targetEmployee.employeeId,
      "Completed"
    );
  };

  const handleTriggerQuickPhotoUpload = (targetEmployee: Employee) => {
    setQuickPhotoTargetEmp(targetEmployee);
    if (quickPhotoInputRef.current) {
      quickPhotoInputRef.current.value = "";
      quickPhotoInputRef.current.click();
    }
  };

  const handleQuickPhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !quickPhotoTargetEmp) return;
    try {
      const compressed = await compressEmployeePhoto(file);
      handleUpdateEmployeePhoto(quickPhotoTargetEmp, compressed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "อัปโหลดรูปภาพไม่สำเร็จ", "error");
    } finally {
      setQuickPhotoTargetEmp(null);
      e.target.value = "";
    }
  };

  // HANDLER: IN-PLACE ACTIVATE / DEACTIVATE
  const handleDirectToggleStatus = (targetEmployee: Employee) => {
    const targetStatus: EmploymentStatus =
      targetEmployee.employmentStatus === "Active" ? "Inactive" : "Active";

    if (
      targetStatus === "Inactive" &&
      resolveEmployeeAllowedSections(targetEmployee).includes("admin_hr") &&
      countOtherActiveAdmins(targetEmployee.employeeId) === 0
    ) {
      setConfirmingDeactivateId(null);
      showToast(
        "ไม่สามารถระงับผู้ดูแลงานบริหารและกำลังพลคนสุดท้ายได้ กรุณาแต่งตั้งผู้ดูแลเพิ่มก่อน",
        "error"
      );
      return;
    }

    const now = new Date();
    const timestampStr =
      now.toLocaleDateString("en-CA") +
      " " +
      now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

    const updatedList = employees.map((emp) => {
      if (emp.employeeId === targetEmployee.employeeId) {
        return {
          ...emp,
          employmentStatus: targetStatus,
          updatedAt: timestampStr,
        };
      }
      return emp;
    });

    onUpdateEmployees(updatedList);
    setConfirmingDeactivateId(null);

    const actionText = targetStatus === "Active" ? "activated" : "deactivated";
    showToast(`Employee ${targetEmployee.employeeId} (${targetEmployee.employeeName}) has been ${actionText}.`);

    onLogTransaction?.(
      `Employment status changed: ${targetEmployee.employeeId} (${targetEmployee.employeeName}) set to ${targetStatus}`,
      targetEmployee.employeeId,
      targetStatus === "Active" ? "Completed" : "Attention"
    );
  };

  return (
    <div className="space-y-3">
      {/* Toast Feedback Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-5 right-5 z-[9999] flex items-center gap-2 rounded-[5px] border px-3.5 py-2 text-[12px] font-semibold text-white shadow-lg ${
            toastMessage.type === "success"
              ? "border-[#107e3e] bg-[#1e3a2b]"
              : "border-[#bb0000] bg-[#4a1e1e]"
          }`}
        >
          {toastMessage.type === "success" ? (
            <CheckCircle2 size={15} className="shrink-0 text-emerald-300" />
          ) : (
            <AlertTriangle size={15} className="shrink-0 text-rose-300" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Sub-Navigation Tabs: Registry vs Daily Duty Assignment */}
      {!hideSubTabs && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#d9e0e5] bg-white px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none">
          <div
            role="tablist"
            aria-label="Employee Management Views"
            className="inline-flex h-[30px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:divide-[#1e3a5f]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === "registry"}
              onClick={() => setActiveSubTab("registry")}
              className={`inline-flex items-center gap-1.5 px-3 !text-[12px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeSubTab === "registry"
                  ? "bg-[#087eaf] text-white"
                  : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
              }`}
            >
              <Users size={13} />
              <span>ทำเนียบพนักงาน (Employee Registry)</span>
              <span className="font-mono text-[11px] font-semibold opacity-85 tabular-nums">
                ({scopedEmployees.length})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeSubTab === "daily_duty"}
              onClick={() => setActiveSubTab("daily_duty")}
              className={`inline-flex items-center gap-1.5 px-3 !text-[12px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeSubTab === "daily_duty"
                  ? "bg-[#087eaf] text-white"
                  : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
              }`}
            >
              <ClipboardList size={13} />
              <span>มอบหมายงานประจำวัน (หัวหน้างาน)</span>
              <span className="font-mono text-[11px] font-semibold opacity-85 tabular-nums">
                ({dailyDuties.filter((d) => d.workingDate === todayDate).length} คน)
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11.5px] text-[#5b6770] dark:text-slate-400">
            <span>วันที่ปัจจุบัน:</span>
            <span className="font-mono font-semibold text-[#1d2d3e] tabular-nums dark:text-slate-200">
              {todayDate}
            </span>
          </div>
        </div>
      )}

      {!hideSubTabs && activeSubTab === "daily_duty" ? (
        <DailyDutyAssignmentPanel
          employees={employees}
          vehicles={vehicles}
          duties={dailyDuties}
          onDutiesChange={setDailyDuties}
          defaultDate={todayDate}
        />
      ) : (
        <>
      {!hasActiveAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[6px] border border-amber-300 bg-amber-50 px-3.5 py-2 text-[12px] text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck size={15} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>ยังไม่มีพนักงานที่มีสิทธิ์เข้าเมนู งานบริหารและกำลังพล (Admin & HR):</strong>{" "}
              ทะเบียนพนักงานนี้ใช้ฐานข้อมูลเดียวกับหน้างานบริหารและกำลังพล คุณสามารถกดแก้ไขพนักงานหรือเพิ่มพนักงานใหม่แล้วเลือกสิทธิ์ <strong>บริหาร/กำลังพล</strong> (หรือตำแหน่ง Manager / Supervisor) เพื่อปลดล็อกได้ทันที
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] bg-amber-600 px-2.5 !text-[11.5px] font-semibold !leading-none text-white transition-colors hover:bg-amber-700 cursor-pointer"
          >
            <Plus size={13} />
            <span>เพิ่มพนักงาน / ผู้ดูแล</span>
          </button>
        </div>
      )}

      {/* Workforce Summary KPI Strip (Unified SAP Fiori Strip) */}
      <div className={EMP_PANEL}>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0 dark:divide-[#1e3a5f]">
          <div className={EMP_KPI_CELL}>
            <span className={EMP_KPI_LABEL}>Total Employees</span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                {metrics.total}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={EMP_KPI_CELL}>
            <span className={EMP_KPI_LABEL}>Active Workforce</span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                {metrics.active}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={EMP_KPI_CELL}>
            <span className={EMP_KPI_LABEL}>Eligible Drivers</span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                {metrics.activeDrivers}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={EMP_KPI_CELL}>
            <span className={EMP_KPI_LABEL}>Officers &amp; Supervisors</span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                {metrics.officersAndSupervisors}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>

          <div className={EMP_KPI_CELL}>
            <span className={EMP_KPI_LABEL}>Inactive / On Leave</span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`font-mono text-[17px] font-bold leading-tight tabular-nums ${
                  metrics.inactive > 0
                    ? "text-[#c66900] dark:text-amber-400"
                    : "text-[#6a6d70] dark:text-slate-400"
                }`}
              >
                {metrics.inactive}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">คน</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Employee Registry Panel */}
      <section className={EMP_PANEL}>
        <div className={EMP_PANEL_HEADER}>
          <div className="flex items-center gap-2 min-w-0">
            <Users size={14} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            <h2 className="truncate text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
              Employee Registry &amp; Operational Roles
            </h2>
            <span className="font-mono text-[11px] font-medium tabular-nums text-[#5b6770] dark:text-slate-400">
              ({filteredEmployees.length} / {scopedEmployees.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {groupedEmployees.length > 0 && (
              <>
                <button
                  type="button"
                  className={EMP_BTN_COMPACT_SECONDARY}
                  onClick={handleExpandAllGroups}
                  disabled={expandedGroupCount === groupedEmployees.length}
                  title={isPositionMode ? "ขยายทุกตำแหน่ง" : "ขยายทุกแผนก"}
                >
                  <ChevronDown size={12} />
                  <span>ขยายทั้งหมด</span>
                </button>
                <button
                  type="button"
                  className={EMP_BTN_COMPACT_SECONDARY}
                  onClick={handleCollapseAllGroups}
                  disabled={expandedGroupCount === 0}
                  title={isPositionMode ? "ย่อทุกตำแหน่ง" : "ย่อทุกแผนก"}
                >
                  <ChevronRight size={12} />
                  <span>ย่อทั้งหมด</span>
                </button>
              </>
            )}
            {canMutateEmployees && (
              <button
                type="button"
                className="inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-2.5 !text-[11.5px] font-semibold !leading-none text-white whitespace-nowrap shrink-0 transition-colors hover:border-[#075985] hover:bg-[#075985] cursor-pointer"
                onClick={() => setShowAddModal(true)}
              >
                <Plus size={13} />
                <span>Add Employee</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Filter and Search Bar */}
        <div className="grid grid-cols-1 gap-2 border-b border-[#e5eaee] bg-white px-3.5 py-2.5 sm:grid-cols-2 lg:grid-cols-12 items-center dark:border-[#1e3a5f] dark:bg-[#111e38]">
          {/* Search box */}
          <div className="relative sm:col-span-2 lg:col-span-3">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6a6d70] dark:text-slate-400"
            />
            <input
              className={`${EMP_INPUT} pl-7`}
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="Search ID, name, position, phone..."
              aria-label="Search employees"
            />
          </div>

          {/* Department Filter */}
          <div className="lg:col-span-2">
            {lockedDepartment ? (
              <select
                className={`${EMP_SELECT} opacity-85`}
                value={lockedDepartment}
                disabled
                aria-label="Locked Department"
                title={`แสดงเฉพาะส่วนงาน ${lockedDepartment}`}
              >
                <option value={lockedDepartment}>{lockedDepartment}</option>
              </select>
            ) : (
              <select
                className={EMP_SELECT}
                value={filterDepartment}
                onChange={(e) => setFilterDepartment(e.target.value)}
                aria-label="Filter Department"
                title="Filter by Department"
              >
                <option value="All">All Departments</option>
                {availableDepartments.map((dept) => (
                  <option value={dept} key={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Role Filter */}
          <div className="lg:col-span-2">
            <select
              className={EMP_SELECT}
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              aria-label="Filter Role"
              title="Filter by Employee Role"
            >
              <option value="All">All Roles</option>
              {EMPLOYEE_ROLES.map((r) => (
                <option value={r} key={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {/* Position Filter */}
          <div className="lg:col-span-2">
            <select
              className={EMP_SELECT}
              value={filterPosition}
              onChange={(e) => setFilterPosition(e.target.value)}
              aria-label="Filter Job Position"
              title="Filter by Job Position"
            >
              <option value="All">All Positions</option>
              {availablePositions.map((pos) => (
                <option value={pos} key={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="lg:col-span-2">
            <select
              className={EMP_SELECT}
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter Status"
              title="Filter by Employment Status"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active Only</option>
              <option value="Inactive">Inactive Only</option>
            </select>
          </div>

          {/* Reset Filters */}
          <div className="flex justify-end lg:col-span-1">
            <button
              type="button"
              className={`${EMP_BTN_SECONDARY} w-full`}
              onClick={() => {
                setSearchKeyword("");
                setFilterDepartment("All");
                setFilterRole("All");
                setFilterPosition("All");
                setFilterStatus("All");
              }}
              title="Reset all filters"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Hidden File Input for Quick Photo Upload from Table */}
        <input
          ref={quickPhotoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleQuickPhotoFileSelected}
        />

        {/* Compact Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                <th className="w-[40px] !px-2.5 !py-1.5 whitespace-nowrap">No.</th>
                <th className="!px-2.5 !py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-bold !text-[11px] text-inherit hover:text-[#087eaf] cursor-pointer dark:hover:text-[#38bdf8]"
                    onClick={() => handleSort("employeeId")}
                  >
                    Employee ID {sortKey === "employeeId" ? (sortOrder === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="!px-2.5 !py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-bold !text-[11px] text-inherit hover:text-[#087eaf] cursor-pointer dark:hover:text-[#38bdf8]"
                    onClick={() => handleSort("employeeName")}
                  >
                    Employee Name &amp; Photo {sortKey === "employeeName" ? (sortOrder === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="!px-2.5 !py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-bold !text-[11px] text-inherit hover:text-[#087eaf] cursor-pointer dark:hover:text-[#38bdf8]"
                    onClick={() => handleSort("department")}
                  >
                    Department / Section {sortKey === "department" ? (sortOrder === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="!px-2.5 !py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-bold !text-[11px] text-inherit hover:text-[#087eaf] cursor-pointer dark:hover:text-[#38bdf8]"
                    onClick={() => handleSort("jobPosition")}
                  >
                    Job Position {sortKey === "jobPosition" ? (sortOrder === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="!px-2.5 !py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-bold !text-[11px] text-inherit hover:text-[#087eaf] cursor-pointer dark:hover:text-[#38bdf8]"
                    onClick={() => handleSort("role")}
                  >
                    Employee Role {sortKey === "role" ? (sortOrder === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="!px-2.5 !py-1.5 whitespace-nowrap">Phone</th>
                {!hideAssignedVehicleColumn && (
                  <th className="!px-2.5 !py-1.5 whitespace-nowrap">Assigned Vehicle (Today)</th>
                )}
                <th className="!px-2.5 !py-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-bold !text-[11px] text-inherit hover:text-[#087eaf] cursor-pointer dark:hover:text-[#38bdf8]"
                    onClick={() => handleSort("employmentStatus")}
                  >
                    Status {sortKey === "employmentStatus" ? (sortOrder === "asc" ? "↑" : "↓") : ""}
                  </button>
                </th>
                <th className="!px-3 !py-1.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {groupedEmployees.map((group) => {
                const isExpanded = isGroupExpanded(group.groupKey);

                return (
                  <React.Fragment key={group.groupKey}>
                    {/* Compact Collapsible Group Header Row */}
                    <tr
                      onClick={() => toggleGroup(group.groupKey)}
                      className="cursor-pointer select-none border-y border-[#d9e0e5] bg-[#f7f9fb] transition-colors hover:bg-[#edf4f8] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:hover:bg-[#132647]"
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleGroup(group.groupKey);
                        }
                      }}
                    >
                      <td colSpan={tableColSpan} className="!px-3 !py-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                                isExpanded
                                  ? "border-[#087eaf] bg-[#087eaf] text-white"
                                  : "border-[#b9c9d2] bg-white text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-300"
                              }`}
                            >
                              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                            </span>
                            {isPositionMode ? (
                              <Briefcase size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                            ) : (
                              <Building size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                            )}
                            <span className="truncate text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                              {group.groupLabel}
                            </span>
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#087eaf] whitespace-nowrap dark:text-[#38bdf8]">
                              · {group.employees.length} คน
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#5b6770] dark:text-slate-400">
                            <span className="font-semibold text-[#107e3e] dark:text-emerald-400">
                              Active {group.activeCount}
                            </span>
                            {group.driverCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                                  Driver {group.driverCount}
                                </span>
                              </>
                            )}
                            {group.inactiveCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#c66900] dark:text-amber-400">
                                  Inactive {group.inactiveCount}
                                </span>
                              </>
                            )}
                            <span className="hidden sm:inline font-sans text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400 ml-1">
                              ({isExpanded ? "คลิกเพื่อย่อ" : "คลิกเพื่อขยาย"})
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>

                    {isExpanded &&
                      group.employees.map((emp, index) => {
                        const isInactive = emp.employmentStatus === "Inactive";
                        const todayAssignment = activeDriverAssignmentMap.get(emp.employeeId);
                        const todayDuty =
                          todayDailyDutyMap.get((emp.employeeId || "").trim().toLowerCase()) ||
                          todayDailyDutyMap.get((emp.employeeName || "").trim().toLowerCase());
                        const rowNumber = index + 1;
                        const isConfirming = confirmingDeactivateId === emp.employeeId;

                        return (
                          <tr
                            key={emp.employeeId}
                            className={`transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544] ${
                              isInactive ? "opacity-75" : ""
                            }`}
                          >
                            <td className="!px-2.5 !py-1.5 font-mono text-[11.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                              {rowNumber}
                            </td>

                            <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                              <div className="font-mono text-[11.5px] font-bold text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                                {emp.employeeId}
                              </div>
                              {emp.employeeGrade && (
                                <div className="font-mono text-[10.5px] font-semibold tabular-nums text-[#5b6770] dark:text-slate-400">
                                  ระดับ {emp.employeeGrade}
                                </div>
                              )}
                            </td>

                            <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleTriggerQuickPhotoUpload(emp)}
                                  title="คลิกเพื่ออัปโหลดหรือเปลี่ยนรูปถ่ายพนักงาน"
                                  className="group relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[#d9e0e5] bg-[#087eaf] text-[11px] font-bold text-white transition hover:ring-2 hover:ring-[#087eaf]/50 dark:border-[#1e3a5f]"
                                >
                                  {emp.photoUrl ? (
                                    <img
                                      src={emp.photoUrl}
                                      alt={emp.employeeName}
                                      referrerPolicy="no-referrer"
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <span>{(emp.employeeName || "").trim().charAt(0).toUpperCase() || "E"}</span>
                                  )}
                                  <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
                                    <Camera size={12} className="text-white" />
                                  </span>
                                </button>

                                <div className="min-w-0">
                                  <div className="text-[12px] font-semibold leading-snug text-[#1d2d3e] dark:text-slate-100">
                                    {emp.employeeName}
                                  </div>
                                  {todayDuty && (
                                    <div className="text-[10.5px] font-semibold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                                      {todayDuty.team} · {todayDuty.shift} · {todayDuty.workArea}
                                      {todayDuty.vehicleNumber && todayDuty.vehicleNumber !== "-"
                                        ? ` · รถ ${todayDuty.vehicleNumber}`
                                        : ""}
                                    </div>
                                  )}
                                  {!todayDuty && isDriverRole(emp.role) && todayAssignment && (
                                    <div className="flex items-center gap-1 text-[10.5px] font-medium leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                                      <Truck size={10} />
                                      <span>
                                        On Duty: <strong>{todayAssignment.vehicleNumber}</strong> ({todayAssignment.status})
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                              {(() => {
                                const rbacInfo = resolveEmployeeRbacPermissions(emp);
                                const isCustomRbac = rbacInfo.rbacMode === "custom";
                                return (
                                  <>
                                    <div className="flex items-center gap-1.5 text-[12px] font-medium leading-snug text-[#1d2d3e] dark:text-slate-200">
                                      <span>{emp.department}</span>
                                      <span
                                        data-testid={`emp-rbac-mode-${emp.employeeId}`}
                                        className={`inline-flex items-center rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                                          isCustomRbac
                                            ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-300"
                                            : "border-[#cbd5e1] bg-[#f8fafc] text-[#475569] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-300"
                                        }`}
                                        title={
                                          isCustomRbac
                                            ? `กำหนดสิทธิ์เมนูย่อยเอง (${rbacInfo.enabledMenuCount}/${TOTAL_RBAC_MENU_COUNT} เมนู)`
                                            : `ใช้สิทธิ์เริ่มต้นตามแผนก/ตำแหน่ง (${rbacInfo.enabledMenuCount}/${TOTAL_RBAC_MENU_COUNT} เมนู)`
                                        }
                                      >
                                        {isCustomRbac ? "Custom" : "Default"} · {rbacInfo.enabledMenuCount}/{TOTAL_RBAC_MENU_COUNT}
                                      </span>
                                    </div>
                                    <div className="text-[10.5px] font-medium leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                                      สิทธิ์:{" "}
                                      {rbacInfo.allowedSections
                                        .map((sid) => getSectionMeta(sid).shortLabelTh)
                                        .join(" · ")}
                                    </div>
                                  </>
                                );
                              })()}
                            </td>

                            <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                              <div className="text-[12px] text-[#32363a] dark:text-slate-200">
                                {emp.jobPosition || (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </div>
                              {emp.licenseType && (
                                <div className="text-[10.5px] leading-tight text-[#6a6d70] dark:text-slate-400">
                                  {emp.licenseType}
                                </div>
                              )}
                            </td>

                            <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                              <RoleBadge role={emp.role} />
                            </td>

                            <td className="!px-2.5 !py-1.5 font-mono text-[11.5px] tabular-nums whitespace-nowrap text-[#32363a] dark:text-slate-200">
                              {emp.phoneNumber || (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>

                            {!hideAssignedVehicleColumn && (
                              <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                                {todayDuty ? (
                                  <div className="leading-tight">
                                    <div className="inline-flex items-center gap-1 font-mono text-[11.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                                      <Truck size={11} />
                                      <span>
                                        {todayDuty.vehicleNumber && todayDuty.vehicleNumber !== "-"
                                          ? todayDuty.vehicleNumber
                                          : "ไม่ระบุรถ"}
                                      </span>
                                    </div>
                                    <div className="text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                                      {todayDuty.team} · {todayDuty.shift} · {todayDuty.workArea}
                                    </div>
                                  </div>
                                ) : isDriverRole(emp.role) ? (
                                  todayAssignment ? (
                                    <div className="leading-tight">
                                      <div className="inline-flex items-center gap-1 font-mono text-[11.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                                        <Truck size={11} />
                                        <span>{todayAssignment.vehicleNumber}</span>
                                      </div>
                                      <div className="text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                                        {todayAssignment.status} ({todayAssignment.workingDate})
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">Unassigned</span>
                                  )
                                ) : (
                                  <span className="text-[11px] text-slate-400">N/A (Staff)</span>
                                )}
                              </td>
                            )}

                            <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                              <EmploymentStatusBadge status={emp.employmentStatus} />
                            </td>

                            <td className="!px-3 !py-1.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {/* View Details */}
                                <button
                                  type="button"
                                  className={EMP_BTN_COMPACT_SECONDARY}
                                  onClick={() => setViewingEmployee(emp)}
                                  title="View Employee Profile"
                                >
                                  <Eye size={11} />
                                  <span>View</span>
                                </button>

                                {/* Sub-Menu RBAC Permissions Modal */}
                                {canManageRbac && (
                                  <button
                                    type="button"
                                    data-testid={`emp-rbac-btn-${emp.employeeId}`}
                                    className="inline-flex h-[24px] items-center justify-center gap-1 rounded-[4px] border border-[#087eaf]/50 bg-[#edf7fb] px-2 !text-[11px] font-semibold !leading-none text-[#087eaf] transition-colors hover:border-[#087eaf] hover:bg-[#087eaf] hover:text-white dark:border-[#38bdf8]/40 dark:bg-[#0c2340] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#0284c7] dark:hover:text-white cursor-pointer"
                                    onClick={() => setRbacModalEmployee(emp)}
                                    title="กำหนดสิทธิ์เมนูย่อย (Master RBAC)"
                                  >
                                    <ShieldCheck size={11} />
                                    <span>สิทธิ์เมนู</span>
                                  </button>
                                )}

                                {/* Edit Employee */}
                                {canMutateEmployees && (
                                  <button
                                    type="button"
                                    className={EMP_BTN_COMPACT_SECONDARY}
                                    onClick={() => setEditingEmployee(emp)}
                                    title="Edit Employee Information"
                                  >
                                    <Edit3 size={11} />
                                    <span>Edit</span>
                                  </button>
                                )}

                                {/* In-place Activate / Deactivate Toggle */}
                                {menuPerm.canApprove && (
                                  <button
                                    type="button"
                                    className={
                                      isInactive
                                        ? EMP_BTN_COMPACT_ACTIVE
                                        : isConfirming
                                        ? EMP_BTN_COMPACT_DANGER_SOLID
                                        : EMP_BTN_COMPACT_DANGER_GHOST
                                    }
                                    onClick={() => {
                                      if (isInactive) {
                                        handleDirectToggleStatus(emp);
                                      } else if (isConfirming) {
                                        handleDirectToggleStatus(emp);
                                      } else {
                                        setConfirmingDeactivateId(emp.employeeId);
                                        setTimeout(
                                          () =>
                                            setConfirmingDeactivateId((prev) =>
                                              prev === emp.employeeId ? null : prev
                                            ),
                                          4000
                                        );
                                      }
                                    }}
                                    title={
                                      isInactive ? "Activate employee" : "Deactivate employee"
                                    }
                                  >
                                    <Power size={11} />
                                    <span>
                                      {isInactive
                                        ? "Activate"
                                        : isConfirming
                                        ? "Confirm?"
                                        : "Deactivate"}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })}

              {filteredEmployees.length === 0 && (
                <tr>
                  <td colSpan={tableColSpan} className="!px-4 !py-8 text-center">
                    <UserX size={28} className="mx-auto mb-1.5 text-slate-400" />
                    <div className="text-[12px] font-semibold text-[#5b6770] dark:text-slate-400">
                      No employee records found
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Grouped Summary Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 text-[11px] text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-400">
          <div>
            {isPositionMode
              ? "จัดกลุ่มและเรียงตามตำแหน่ง (Job Position): "
              : "จัดกลุ่มตาม Department / Section: "}
            <strong className="font-mono tabular-nums text-[#1d2d3e] dark:text-slate-100">
              {groupedEmployees.length}
            </strong>{" "}
            {isPositionMode ? "ตำแหน่ง" : "แผนก"} · แสดง{" "}
            <strong className="font-mono tabular-nums text-[#1d2d3e] dark:text-slate-100">
              {filteredEmployees.length}
            </strong>{" "}
            คน (Total: {scopedEmployees.length})
          </div>

          <div className="font-medium">
            กำลังขยาย{" "}
            <strong className="font-mono tabular-nums text-[#1d2d3e] dark:text-slate-100">
              {expandedGroupCount} / {groupedEmployees.length}
            </strong>{" "}
            {isPositionMode ? "ตำแหน่ง" : "แผนก"}
          </div>
        </div>
      </section>
      </>
      )}

      {/* MODAL: ADD EMPLOYEE */}
      {showAddModal && (
        <AddEmployeeModal
          existingCount={employees.length}
          departments={availableDepartments}
          onClose={() => setShowAddModal(false)}
          onSave={handleAddEmployee}
        />
      )}

      {/* MODAL: EDIT EMPLOYEE */}
      {editingEmployee && (
        <EditEmployeeModal
          employee={editingEmployee}
          departments={availableDepartments}
          onClose={() => setEditingEmployee(null)}
          onSave={handleEditEmployee}
        />
      )}

      {/* MODAL: VIEW EMPLOYEE DETAILS */}
      {viewingEmployee && (
        <ViewEmployeeDetailsModal
          employee={viewingEmployee}
          activeAssignment={activeDriverAssignmentMap.get(viewingEmployee.employeeId)}
          assignmentCount={employeeAssignmentCountMap.get(viewingEmployee.employeeId) || 0}
          onClose={() => setViewingEmployee(null)}
          onUpdatePhoto={(newPhotoUrl) => handleUpdateEmployeePhoto(viewingEmployee, newPhotoUrl)}
          onEdit={() => {
            const target = viewingEmployee;
            setViewingEmployee(null);
            if (canMutateEmployees) {
              setEditingEmployee(target);
            }
          }}
        />
      )}

      {/* MODAL: EMPLOYEE SUB-MENU RBAC PERMISSIONS */}
      {rbacModalEmployee && (
        <EmployeeRbacModal
          employee={rbacModalEmployee}
          isSelf={
            Boolean(currentUser) &&
            currentUser!.employeeId.toUpperCase() ===
              rbacModalEmployee.employeeId.toUpperCase()
          }
          isLastActiveAdmin={
            rbacModalEmployee.employmentStatus === "Active" &&
            canAccessSubMenu(
              resolveEmployeeRbacPermissions(rbacModalEmployee).permissions,
              "admin.workforce"
            ) &&
            countOtherActiveAdmins(rbacModalEmployee.employeeId) === 0
          }
          editorLabel={
            currentUser
              ? `${currentUser.employeeName} (${currentUser.employeeId})`
              : "Admin"
          }
          onClose={() => setRbacModalEmployee(null)}
          onSave={handleSaveEmployeeRbac}
        />
      )}
    </div>
  );
}

// ROLE BADGE COMPONENT (Clean unboxed semantic text matching zero-pill discipline)
function RoleBadge({ role }: { role: EmployeeRole }) {
  switch (role) {
    case "Sr.Forklift Driver":
    case "Forklift Driver":
    case "Tractor Driver":
    case "Driver":
      return (
        <span className="text-[11.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8]">
          {role}
        </span>
      );
    case "Technical Service Forklift":
    case "Inspector":
    case "Sr.Inspector":
      return (
        <span className="text-[11.5px] font-semibold text-[#c66900] dark:text-amber-400">
          {role}
        </span>
      );
    case "Officer":
    case "Sr.Warehouse Officer":
      return (
        <span className="text-[11.5px] font-semibold text-[#1d2d3e] dark:text-slate-200">
          {role}
        </span>
      );
    case "Supervisor":
    case "Assistant Manager":
    case "Manager":
      return (
        <span className="text-[11.5px] font-bold text-[#6d28d9] dark:text-violet-300">
          {role}
        </span>
      );
    default:
      return (
        <span className="text-[11.5px] font-medium text-[#5b6770] dark:text-slate-400">
          {role}
        </span>
      );
  }
}

// EMPLOYMENT STATUS BADGE (Clean unboxed semantic status text)
function EmploymentStatusBadge({ status }: { status: EmploymentStatus }) {
  if (status === "Active") {
    return (
      <span className="text-[11.5px] font-bold text-[#107e3e] dark:text-emerald-400">
        Active
      </span>
    );
  }

  return (
    <span className="text-[11.5px] font-bold text-[#c66900] dark:text-amber-400">
      Inactive
    </span>
  );
}

// REUSABLE EMPLOYEE PHOTO PICKER COMPONENT
function EmployeePhotoPicker({
  photoUrl,
  employeeName,
  onChangePhoto,
  onError,
}: {
  photoUrl?: string;
  employeeName: string;
  onChangePhoto: (newPhotoUrl?: string) => void;
  onError?: (errText: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const compressed = await compressEmployeePhoto(file);
      onChangePhoto(compressed);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "อัปโหลดรูปภาพไม่สำเร็จ");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] p-2.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="คลิกเพื่อเลือกรูปถ่ายพนักงาน"
          className="group relative flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-[#087eaf]/50 bg-[#087eaf] text-base font-bold text-white transition hover:border-[#087eaf]"
        >
          {photoUrl ? (
            <img src={photoUrl} alt={employeeName || "Employee"} className="h-full w-full object-cover" />
          ) : (
            <span>{(employeeName || "E").trim().charAt(0).toUpperCase() || "E"}</span>
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
            <Camera size={16} className="text-white" />
          </span>
        </button>

        <div>
          <div className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
            รูปถ่ายพนักงาน (Employee Photo)
          </div>
          <div className="mt-0.5 text-[11px] text-[#6a6d70] dark:text-slate-400">
            รองรับไฟล์ JPG, PNG, WEBP ระบบจะปรับขนาดอัตโนมัติ
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className={EMP_BTN_PRIMARY}
        >
          <Upload size={12} />
          <span>{isUploading ? "กำลังประมวลผล..." : photoUrl ? "เปลี่ยนรูปถ่าย" : "อัปโหลดรูปถ่าย"}</span>
        </button>

        {photoUrl && (
          <button
            type="button"
            onClick={() => onChangePhoto(undefined)}
            className={`${EMP_BTN_COMPACT_DANGER_GHOST} !h-[32px] !px-2.5 !text-[12px]`}
            title="ลบรูปถ่ายพนักงาน"
          >
            <Trash2 size={12} />
            <span>ลบรูป</span>
          </button>
        )}
      </div>
    </div>
  );
}

// MODAL: ADD EMPLOYEE
function AddEmployeeModal({
  existingCount: _existingCount,
  departments,
  onClose,
  onSave,
}: {
  existingCount: number;
  departments: string[];
  onClose: () => void;
  onSave: (form: {
    employeeId: string;
    employeeName: string;
    department: string;
    jobPosition: string;
    role: EmployeeRole;
    employeeGrade?: EmployeeGrade;
    phoneNumber: string;
    employmentStatus: EmploymentStatus;
    allowedSections: WmsSectionId[];
    photoUrl?: string;
    licenseType?: string;
    notes?: string;
  }) => { success: boolean; error?: string };
}) {
  const defaultDept = departments.includes("MH") ? "MH" : departments[0] || "MH";
  const [employeeId, setEmployeeId] = useState<string>("");
  const [employeeName, setEmployeeName] = useState<string>("");
  const [department, setDepartment] = useState<string>(defaultDept);
  const [jobPosition, setJobPosition] = useState<string>("");
  const [role, setRole] = useState<EmployeeRole>("Forklift Driver");
  const [employeeGrade, setEmployeeGrade] = useState<EmployeeGrade | "">("");
  const [phoneNumber, setPhoneNumber] = useState<string>("");
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>("Active");
  const [allowedSections, setAllowedSections] = useState<WmsSectionId[]>(() =>
    getDefaultSectionsForRoleAndDept("Forklift Driver", defaultDept)
  );
  const [hasCustomizedSections, setHasCustomizedSections] = useState<boolean>(false);
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [licenseType, setLicenseType] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleToggleSection = (secId: WmsSectionId) => {
    setHasCustomizedSections(true);
    setAllowedSections((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!employeeId.trim()) {
      setErrorMessage("Employee ID is required and must be unique.");
      return;
    }
    if (!employeeName.trim()) {
      setErrorMessage("Employee Name is required.");
      return;
    }
    if (allowedSections.length === 0) {
      setErrorMessage("กรุณาเลือกส่วนงานที่อนุญาตให้เข้าใช้งานอย่างน้อย 1 ส่วนงาน");
      return;
    }

    const res = onSave({
      employeeId: employeeId.trim().toUpperCase(),
      employeeName: employeeName.trim(),
      department: department.trim(),
      jobPosition: jobPosition.trim(),
      role,
      employeeGrade: employeeGrade || undefined,
      phoneNumber: phoneNumber.trim(),
      employmentStatus,
      allowedSections,
      photoUrl,
      licenseType: isDriverRole(role) ? licenseType : undefined,
      notes: notes.trim() || undefined,
    });

    if (!res.success && res.error) {
      setErrorMessage(res.error);
    }
  };

  return (
    <div className="modal-backdrop !p-3 sm:!p-4" onMouseDown={onClose}>
      <form
        className="modal vehicle-modal-card !flex min-h-0 !w-[min(620px,100%)] !max-h-[90vh] flex-col !rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]"
        onSubmit={handleSubmit}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
            Add New Employee
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-[#162749] dark:hover:text-slate-100"
          >
            ✕
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
          {errorMessage && (
            <div className="flex items-center gap-2 rounded-[4px] border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertTriangle size={15} className="shrink-0" />
              <div>
                <strong>Validation Error:</strong> {errorMessage}
              </div>
            </div>
          )}

          {/* Employee Photo Upload */}
          <EmployeePhotoPicker
            photoUrl={photoUrl}
            employeeName={employeeName}
            onChangePhoto={setPhotoUrl}
            onError={setErrorMessage}
          />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className={EMP_MODAL_LABEL}>Employee ID *</label>
              <input
                className={EMP_INPUT}
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="e.g. EMP-101"
                required
                autoFocus
              />
            </div>

            <div className="sm:col-span-2">
              <label className={EMP_MODAL_LABEL}>Employee Full Name *</label>
              <input
                className={EMP_INPUT}
                value={employeeName}
                onChange={(e) => setEmployeeName(e.target.value)}
                placeholder="e.g. Wichai Srisuk"
                required
              />
            </div>
          </div>

          {/* Department / Section */}
          <div className="rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] p-2.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[#32363a] dark:text-slate-200">
                Department / Section *
              </span>
              <span className="truncate text-[11px] font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                {department}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {departments.map((dept) => {
                const checked = department === dept;
                return (
                  <label
                    key={dept}
                    className={`flex cursor-pointer items-center gap-2 rounded-[4px] border px-2 py-1 text-[11.5px] transition ${
                      checked
                        ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100"
                        : "border-[#d9e0e5] bg-white text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setDepartment(dept);
                        if (!hasCustomizedSections) {
                          setAllowedSections(getDefaultSectionsForRoleAndDept(role, dept));
                        }
                      }}
                      className="h-3.5 w-3.5 shrink-0 accent-[#087eaf]"
                    />
                    <span className="truncate font-semibold">{dept}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Operational Role */}
          <div className="rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] p-2.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[#32363a] dark:text-slate-200">
                Operational Role *
              </span>
              <span className="truncate text-[11px] font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                {role}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {EMPLOYEE_ROLES.map((r) => {
                const checked = role === r;
                return (
                  <label
                    key={r}
                    title={r}
                    className={`flex cursor-pointer items-center gap-2 rounded-[4px] border px-2 py-1 text-[11.5px] transition ${
                      checked
                        ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100"
                        : "border-[#d9e0e5] bg-white text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setRole(r);
                        if (!hasCustomizedSections) {
                          setAllowedSections(getDefaultSectionsForRoleAndDept(r, department));
                        }
                      }}
                      className="h-3.5 w-3.5 shrink-0 accent-[#087eaf]"
                    />
                    <span className="truncate font-semibold">{r}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Employee Grade (G0-G9) */}
          <div className="rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] p-2.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[#32363a] dark:text-slate-200">
                ระดับพนักงาน (Employee Grade: G0–G9)
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                  {employeeGrade ? `เกรด ${employeeGrade}` : "ยังไม่ระบุ"}
                </span>
                {employeeGrade && (
                  <button
                    type="button"
                    onClick={() => setEmployeeGrade("")}
                    className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:underline dark:text-slate-400 dark:hover:text-rose-400"
                  >
                    ล้างค่า
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {EMPLOYEE_GRADES.map((grade) => {
                const selected = employeeGrade === grade;
                return (
                  <button
                    key={grade}
                    type="button"
                    onClick={() => setEmployeeGrade(selected ? "" : grade)}
                    aria-pressed={selected}
                    className={`flex h-[28px] cursor-pointer items-center justify-center rounded-[4px] border font-mono text-[11.5px] font-bold tabular-nums transition ${
                      selected
                        ? "border-[#087eaf] bg-[#087eaf] text-white"
                        : "border-[#d9e0e5] bg-white text-[#32363a] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-200 dark:hover:border-sky-600 dark:hover:bg-sky-950/50"
                    }`}
                  >
                    {grade}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className={EMP_MODAL_LABEL}>Job Position</label>
              <input
                className={EMP_INPUT}
                value={jobPosition}
                onChange={(e) => setJobPosition(e.target.value)}
                placeholder="e.g. Forklift Operator (ไม่บังคับ)"
              />
            </div>

            <div>
              <label className={EMP_MODAL_LABEL}>Phone Number</label>
              <input
                className={EMP_INPUT}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="e.g. 081-234-5678"
              />
            </div>
          </div>

          {/* Section Access Permissions */}
          <div className="rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] p-2.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[#32363a] dark:text-slate-200">
                สิทธิ์การเข้าใช้งานส่วนงาน (Login & Menu Permissions) *
              </span>
              <button
                type="button"
                onClick={() => {
                  setHasCustomizedSections(false);
                  setAllowedSections(getDefaultSectionsForRoleAndDept(role, department));
                }}
                className="cursor-pointer text-[11px] font-semibold text-[#087eaf] hover:underline dark:text-[#38bdf8]"
              >
                รีเซ็ตตามแผนก/ตำแหน่ง
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {WMS_SECTIONS.map((sec) => {
                const checked = allowedSections.includes(sec.id);
                return (
                  <label
                    key={sec.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-[4px] border px-2 py-1 text-[11.5px] transition ${
                      checked
                        ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100"
                        : "border-[#d9e0e5] bg-white text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleSection(sec.id)}
                      className="h-3.5 w-3.5 accent-[#087eaf]"
                    />
                    <span className="truncate font-semibold">{sec.shortLabelTh}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {isDriverRole(role) && (
            <div>
              <label className={EMP_MODAL_LABEL}>Industrial Equipment Driver License</label>
              <input
                className={EMP_INPUT}
                value={licenseType}
                onChange={(e) => setLicenseType(e.target.value)}
                placeholder="e.g. Class 2 Industrial Heavy Equipment"
              />
            </div>
          )}

          <div>
            <label className={EMP_MODAL_LABEL}>Employment Status *</label>
            <select
              className={EMP_SELECT}
              value={employmentStatus}
              onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
              required
            >
              <option value="Active">Active (Eligible for assignment)</option>
              <option value="Inactive">Inactive (Restricted from assignment)</option>
            </select>
          </div>

          <div>
            <label className={EMP_MODAL_LABEL}>Notes</label>
            <textarea
              className="min-h-[56px] w-full resize-y rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 py-1.5 !text-[12px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Shift preference, certifications..."
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <button type="button" className={EMP_BTN_SECONDARY} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={EMP_BTN_PRIMARY}>
            Save Employee
          </button>
        </div>
      </form>
    </div>
  );
}

// MODAL: EDIT EMPLOYEE
function EditEmployeeModal({
  employee,
  departments,
  onClose,
  onSave,
}: {
  employee: Employee;
  departments: string[];
  onClose: () => void;
  onSave: (form: {
    employeeName: string;
    department: string;
    jobPosition: string;
    role: EmployeeRole;
    employeeGrade?: EmployeeGrade;
    phoneNumber: string;
    employmentStatus: EmploymentStatus;
    allowedSections: WmsSectionId[];
    photoUrl?: string;
    licenseType?: string;
    notes?: string;
  }) => { success: boolean; error?: string };
}) {
  const [employeeName, setEmployeeName] = useState<string>(employee.employeeName);
  const [department, setDepartment] = useState<string>(employee.department);
  const [jobPosition, setJobPosition] = useState<string>(employee.jobPosition);
  const [role, setRole] = useState<EmployeeRole>(() =>
    EMPLOYEE_ROLES.includes(employee.role) ? employee.role : "Forklift Driver"
  );
  const [employeeGrade, setEmployeeGrade] = useState<EmployeeGrade | "">(
    employee.employeeGrade || ""
  );
  const [phoneNumber, setPhoneNumber] = useState<string>(employee.phoneNumber || "");
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>(employee.employmentStatus);
  const [allowedSections, setAllowedSections] = useState<WmsSectionId[]>(() =>
    resolveEmployeeAllowedSections(employee)
  );
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(employee.photoUrl);
  const [licenseType, setLicenseType] = useState<string>(employee.licenseType || "Class 2 Industrial Heavy Equipment");
  const [notes, setNotes] = useState<string>(employee.notes || "");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleToggleSection = (secId: WmsSectionId) => {
    setAllowedSections((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!employeeName.trim()) {
      setErrorMessage("Employee Name is required.");
      return;
    }
    if (allowedSections.length === 0) {
      setErrorMessage("กรุณาเลือกส่วนงานที่อนุญาตให้เข้าใช้งานอย่างน้อย 1 ส่วนงาน");
      return;
    }

    const res = onSave({
      employeeName: employeeName.trim(),
      department: department.trim(),
      jobPosition: jobPosition.trim(),
      role,
      employeeGrade: employeeGrade || undefined,
      phoneNumber: phoneNumber.trim(),
      employmentStatus,
      allowedSections,
      photoUrl,
      licenseType: isDriverRole(role) ? licenseType : undefined,
      notes: notes.trim() || undefined,
    });

    if (!res.success && res.error) {
      setErrorMessage(res.error);
    }
  };

  return (
    <div className="modal-backdrop !p-3 sm:!p-4" onMouseDown={onClose}>
      <form
        className="modal vehicle-modal-card !flex min-h-0 !w-[min(620px,100%)] !max-h-[90vh] flex-col !rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]"
        onSubmit={handleSubmit}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
            Edit Employee: <span className="font-mono">{employee.employeeId}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-[#162749] dark:hover:text-slate-100"
          >
            ✕
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
          {errorMessage && (
            <div className="flex items-center gap-2 rounded-[4px] border border-rose-300 bg-rose-50 px-3 py-2 text-[12px] text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertTriangle size={15} className="shrink-0" />
              <div>
                <strong>Validation Error:</strong> {errorMessage}
              </div>
            </div>
          )}

          {/* Employee Photo Upload */}
          <EmployeePhotoPicker
            photoUrl={photoUrl}
            employeeName={employeeName}
            onChangePhoto={setPhotoUrl}
            onError={setErrorMessage}
          />

          <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 text-[11px] text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0c162c] dark:text-slate-300">
            <div>
              Employee ID: <strong className="font-mono text-[#1d2d3e] dark:text-slate-100">{employee.employeeId}</strong>
            </div>
            <div>
              Active Status: <strong className="text-[#1d2d3e] dark:text-slate-100">{employee.employmentStatus}</strong>
            </div>
            <div>
              Current Role: <strong className="text-[#1d2d3e] dark:text-slate-100">{employee.role}</strong>
            </div>
            <div>
              Registered: <strong className="font-mono text-[#1d2d3e] dark:text-slate-100">{employee.createdAt || "N/A"}</strong>
            </div>
          </div>

          <div>
            <label className={EMP_MODAL_LABEL}>Employee Full Name *</label>
            <input
              className={EMP_INPUT}
              value={employeeName}
              onChange={(e) => setEmployeeName(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className={EMP_MODAL_LABEL}>Department / Section *</label>
              <select
                className={EMP_SELECT}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                required
              >
                {departments.map((dept) => (
                  <option value={dept} key={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={EMP_MODAL_LABEL}>Operational Role *</label>
              <select
                className={EMP_SELECT}
                value={role}
                onChange={(e) => setRole(e.target.value as EmployeeRole)}
                required
              >
                {EMPLOYEE_ROLES.map((r) => (
                  <option value={r} key={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className={EMP_MODAL_LABEL}>Job Position</label>
              <input
                className={EMP_INPUT}
                value={jobPosition}
                onChange={(e) => setJobPosition(e.target.value)}
                placeholder="ไม่บังคับ"
              />
            </div>

            <div>
              <label className={EMP_MODAL_LABEL}>Phone Number</label>
              <input
                className={EMP_INPUT}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>
          </div>

          {isDriverRole(role) && (
            <div>
              <label className={EMP_MODAL_LABEL}>Industrial Equipment License</label>
              <input
                className={EMP_INPUT}
                value={licenseType}
                onChange={(e) => setLicenseType(e.target.value)}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className={EMP_MODAL_LABEL}>ระดับพนักงาน (Employee Grade)</label>
              <select
                className={EMP_SELECT}
                value={employeeGrade}
                onChange={(e) => setEmployeeGrade(e.target.value as EmployeeGrade | "")}
              >
                <option value="">— ยังไม่ระบุเกรด —</option>
                {EMPLOYEE_GRADES.map((grade) => (
                  <option value={grade} key={grade}>
                    ระดับ {grade}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={EMP_MODAL_LABEL}>Employment Status *</label>
              <select
                className={EMP_SELECT}
                value={employmentStatus}
                onChange={(e) => setEmploymentStatus(e.target.value as EmploymentStatus)}
                required
              >
                <option value="Active">Active (Eligible for assignment)</option>
                <option value="Inactive">Inactive (Restricted from assignment)</option>
              </select>
            </div>
          </div>

          {/* Section Access Permissions */}
          <div className="rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] p-2.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-[#32363a] dark:text-slate-200">
                สิทธิ์การเข้าใช้งานส่วนงาน (Login & Menu Permissions) *
              </span>
              <button
                type="button"
                onClick={() =>
                  setAllowedSections(getDefaultSectionsForRoleAndDept(role, department))
                }
                className="cursor-pointer text-[11px] font-semibold text-[#087eaf] hover:underline dark:text-[#38bdf8]"
              >
                ตั้งค่าตามแผนก/ตำแหน่ง
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {WMS_SECTIONS.map((sec) => {
                const checked = allowedSections.includes(sec.id);
                return (
                  <label
                    key={sec.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-[4px] border px-2 py-1 text-[11.5px] transition ${
                      checked
                        ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100"
                        : "border-[#d9e0e5] bg-white text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleSection(sec.id)}
                      className="h-3.5 w-3.5 accent-[#087eaf]"
                    />
                    <span className="truncate font-semibold">{sec.shortLabelTh}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className={EMP_MODAL_LABEL}>Notes</label>
            <textarea
              className="min-h-[56px] w-full resize-y rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 py-1.5 !text-[12px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <button type="button" className={EMP_BTN_SECONDARY} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={EMP_BTN_PRIMARY}>
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}

// MODAL: VIEW EMPLOYEE DETAILS
function ViewEmployeeDetailsModal({
  employee,
  activeAssignment,
  assignmentCount,
  onClose,
  onUpdatePhoto,
  onEdit,
}: {
  employee: Employee;
  activeAssignment?: VehicleAssignment;
  assignmentCount: number;
  onClose: () => void;
  onUpdatePhoto: (newPhotoUrl?: string) => void;
  onEdit: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressEmployeePhoto(file);
      onUpdatePhoto(compressed);
    } catch {
      // handled by parent or ignored
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="modal-backdrop !p-3 sm:!p-4" onMouseDown={onClose}>
      <div
        className="modal vehicle-modal-card !flex min-h-0 !w-[min(560px,100%)] !max-h-[90vh] flex-col !rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
            Employee Profile Inspection
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[4px] text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-[#162749] dark:hover:text-slate-100"
          >
            ✕
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4">
          {/* Header Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
            <div className="flex items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="คลิกเพื่ออัปโหลดหรือเปลี่ยนรูปถ่ายพนักงาน"
                className="group relative flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-[#087eaf]/60 bg-[#087eaf] text-base font-bold text-white transition hover:border-[#087eaf]"
              >
                {employee.photoUrl ? (
                  <img
                    src={employee.photoUrl}
                    alt={employee.employeeName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{employee.employeeName.charAt(0)}</span>
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera size={16} className="text-white" />
                </span>
              </button>
              <div>
                <div className="text-[14px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {employee.employeeName}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6a6d70] dark:text-slate-400">
                  {employee.jobPosition ? `${employee.jobPosition} · ` : ""}ID:{" "}
                  <span className="font-mono">{employee.employeeId}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-[24px] cursor-pointer items-center gap-1 rounded-[4px] bg-[#087eaf] px-2 !text-[10.5px] font-semibold !leading-none text-white transition hover:bg-[#075985]"
                  >
                    <Camera size={11} />
                    <span>{employee.photoUrl ? "เปลี่ยนรูปถ่าย" : "อัปโหลดรูปถ่าย"}</span>
                  </button>
                  {employee.photoUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdatePhoto(undefined)}
                      className={`${EMP_BTN_COMPACT_DANGER_GHOST} !h-[24px] !px-2 !text-[10.5px]`}
                    >
                      <Trash2 size={10} />
                      <span>ลบรูป</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <RoleBadge role={employee.role} />
              <EmploymentStatusBadge status={employee.employmentStatus} />
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-2 rounded-[5px] border border-[#d9e0e5] bg-white px-3.5 py-2.5 text-[11.5px] dark:border-[#1e3a5f] dark:bg-[#111e38]">
            <div>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">Department:</span>
              <div className="mt-0.5 font-semibold text-[#1d2d3e] dark:text-slate-100">
                {employee.department}
              </div>
            </div>

            <div>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                ระดับพนักงาน (Grade):
              </span>
              <div className="mt-0.5 font-mono font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                {employee.employeeGrade ? `เกรด ${employee.employeeGrade}` : "ยังไม่ระบุ"}
              </div>
            </div>

            <div>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">Phone Number:</span>
              <div className="mt-0.5 font-mono font-semibold text-[#1d2d3e] dark:text-slate-100">
                {employee.phoneNumber || "Not provided"}
              </div>
            </div>

            {isDriverRole(employee.role) && (
              <div className="col-span-2">
                <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                  Industrial License:
                </span>
                <div className="mt-0.5 font-semibold text-[#1d2d3e] dark:text-slate-100">
                  {employee.licenseType || "Class 2 Industrial Heavy Equipment"}
                </div>
              </div>
            )}

            <div>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                Record Created:
              </span>
              <div className="mt-0.5 font-mono text-[#32363a] dark:text-slate-200">
                {employee.createdAt || "N/A"}
              </div>
            </div>

            <div>
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                Last Profile Update:
              </span>
              <div className="mt-0.5 font-mono text-[#32363a] dark:text-slate-200">
                {employee.updatedAt || "N/A"}
              </div>
            </div>

            <div className="col-span-2">
              <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                ส่วนงานที่อนุญาตให้เข้าใช้งาน:
              </span>
              <div className="mt-0.5 font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                {resolveEmployeeAllowedSections(employee)
                  .map((sid) => getSectionMeta(sid).shortLabelTh)
                  .join(" · ")}
              </div>
            </div>
          </div>

          {/* Operational Assignment Status Card */}
          {isDriverRole(employee.role) && (
            <div
              className={`rounded-[5px] border px-3.5 py-2.5 ${
                activeAssignment
                  ? "border-emerald-300 bg-emerald-50/50 dark:border-emerald-800/70 dark:bg-emerald-950/20"
                  : "border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0c162c]"
              }`}
            >
              <div className="mb-1 text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                Daily Dispatch Activity (Today)
              </div>
              {activeAssignment ? (
                <div className="text-[11px] text-[#107e3e] dark:text-emerald-300">
                  Currently assigned to Vehicle <strong>{activeAssignment.vehicleNumber}</strong> (
                  {activeAssignment.id}) on {activeAssignment.workingDate}. Status:{" "}
                  <strong>{activeAssignment.status}</strong>.
                </div>
              ) : (
                <div className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                  No active vehicle dispatch assigned for today.
                </div>
              )}
              <div className="mt-1 text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                Lifetime assignment records: <strong className="font-mono">{assignmentCount}</strong>
              </div>
            </div>
          )}

          {/* Notes */}
          {employee.notes && (
            <div className="rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 text-[11px] text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0c162c] dark:text-slate-300">
              <span className="font-semibold">Notes: </span>
              <em>{employee.notes}</em>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <button type="button" className={EMP_BTN_PRIMARY} onClick={onEdit}>
            Edit Profile
          </button>
          <button type="button" className={EMP_BTN_SECONDARY} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
