/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Driver, Employee, EmployeeRole, Vehicle, VehicleAssignment } from "../types/officer";
import { scheduleLocalStorageJsonWrite } from "../utils/asyncStorageCache";

export const EMPLOYEE_ROLES: EmployeeRole[] = [
  "Manager",
  "Assistant Manager",
  "Supervisor",
  "Sr.Warehouse Officer",
  "Officer",
  "Sr.Forklift Driver",
  "Technical Service Forklift",
  "Forklift Driver",
  "Tractor Driver",
  "Sr.Inspector",
  "Inspector",
  "Operator",
  "Other",
];

export const DRIVER_ROLES: readonly string[] = [
  "Sr.Forklift Driver",
  "Technical Service Forklift",
  "Forklift Driver",
  "Tractor Driver",
  "Driver", // legacy compatibility for previously saved records
];

export function isDriverRole(role?: string): boolean {
  return Boolean(role && DRIVER_ROLES.includes(role));
}

export const MASTER_DEPARTMENTS: string[] = [
  "Executive",
  "MH",
  "Coil",
  "Film",
  "SSRM",
  "Logistics & Shipping Dock",
  "A&I",
];

export const LEGACY_DEPARTMENT_NAME_MAP: Record<string, string> = {
  "admin & incoming": "A&I",
  "material handling - fleet": "MH",
  "warehouse 1 - coil yard": "Coil",
  "warehouse 1 - rm staging": "SSRM",
  "warehouse 1 - slitting bay": "Film",
};

/**
 * Normalizes legacy department/section labels to the current standard department names
 * (A&I, MH, Coil, SSRM, Film) while preserving any other valid/custom department names.
 */
export function normalizeDepartmentName(dept?: string | null): string {
  const trimmed = String(dept || "").trim();
  if (!trimmed) return "";
  const mapped = LEGACY_DEPARTMENT_NAME_MAP[trimmed.toLowerCase()];
  return mapped ?? trimmed;
}

/**
 * Checks whether a department belongs to the MH (Material Handling - Fleet) section.
 */
export function isMhDepartment(dept?: string | null): boolean {
  const normalized = normalizeDepartmentName(dept).toLowerCase();
  return (
    normalized === "mh" ||
    normalized === "material handling - fleet" ||
    (normalized.includes("material handling") && normalized.includes("fleet"))
  );
}

export const MASTER_EMPLOYEES: Employee[] = [];

export const MASTER_DRIVERS: Driver[] = [];

export const MASTER_VEHICLES: Vehicle[] = [];

export const INITIAL_ASSIGNMENTS: VehicleAssignment[] = [];

const STORAGE_KEY_ASSIGNMENTS = "tmt_wms_officer_assignments_v2";
const STORAGE_KEY_VEHICLES = "tmt_wms_vehicles_v2";
const STORAGE_KEY_EMPLOYEES = "tmt_wms_employees_v2";

export function loadStoredEmployees(): Employee[] {
  try {
    localStorage.removeItem("tmt_wms_employees_v1");
    const data = localStorage.getItem(STORAGE_KEY_EMPLOYEES);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed.map((emp: Employee) => ({
          ...emp,
          department: normalizeDepartmentName(emp.department) || emp.department || "-",
        }));
      }
    }
  } catch (err) {
    console.warn("Could not load stored employees from localStorage", err);
  }
  return MASTER_EMPLOYEES;
}

export function saveStoredEmployees(employees: Employee[]): void {
  scheduleLocalStorageJsonWrite(STORAGE_KEY_EMPLOYEES, () =>
    // Strip heavy base64 photoUrl payloads before writing to localStorage (~2MB+ -> ~45KB)
    // so localStorage never hits QuotaExceededError or blocks login session persistence.
    employees.map((emp) => {
      if (emp.photoUrl && emp.photoUrl.startsWith("data:")) {
        const { photoUrl: _omitPhoto, ...rest } = emp;
        return rest;
      }
      return emp;
    })
  );
}

/**
 * Returns active drivers suitable for Daily Vehicle Assignment.
 * Inactive employees or non-drivers are excluded from new assignments.
 */
export function getActiveDriversFromEmployees(employees: Employee[]): Driver[] {
  return employees
    .filter((emp) => isDriverRole(emp.role) && emp.employmentStatus === "Active")
    .map((emp) => ({
      id: emp.legacyDriverId || emp.employeeId,
      name: emp.employeeName,
      employeeId: emp.employeeId,
      department: normalizeDepartmentName(emp.department) || emp.department,
      licenseType: emp.licenseType || "-",
      phone: emp.phoneNumber,
      status: "Active",
    }));
}

export function loadStoredVehicles(): Vehicle[] {
  try {
    localStorage.removeItem("tmt_wms_vehicles_v1");
    const data = localStorage.getItem(STORAGE_KEY_VEHICLES);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed.map((veh: Vehicle) => ({
          ...veh,
          department: normalizeDepartmentName(veh.department) || veh.department || "MH",
        }));
      }
    }
  } catch (err) {
    console.warn("Could not load stored vehicles from localStorage", err);
  }
  return MASTER_VEHICLES;
}

export function saveStoredVehicles(vehicles: Vehicle[]): void {
  scheduleLocalStorageJsonWrite(STORAGE_KEY_VEHICLES, () => vehicles);
}

export function loadStoredAssignments(): VehicleAssignment[] {
  try {
    localStorage.removeItem("tmt_wms_officer_assignments_v1");
    const data = localStorage.getItem(STORAGE_KEY_ASSIGNMENTS);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed.map((a: VehicleAssignment) => ({
          ...a,
          department: normalizeDepartmentName(a.department) || a.department,
        }));
      }
    }
  } catch (err) {
    console.warn("Could not load stored assignments from localStorage", err);
  }
  return INITIAL_ASSIGNMENTS;
}

export function saveStoredAssignments(assignments: VehicleAssignment[]): void {
  scheduleLocalStorageJsonWrite(STORAGE_KEY_ASSIGNMENTS, () => assignments.slice(0, 400));
}
