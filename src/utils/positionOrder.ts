/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Employee } from "../types/officer";

/**
 * Standard WMS job position hierarchy (top to bottom):
 *  1. Senior Warehouse Manager
 *  2. Asistant Warehouse Manager / Assistant Warehouse Manager
 *  3. Warehouse Supervisor
 *  4. Sr.Warehouse Officer
 *  5. Warehouse Officer
 *  6. Sr.Forklift Driver
 *  7. Technical Service Forklift
 *  8. Forklift Driver
 *  9. Sr.Inspector
 * 10. Inspector
 * 11. Operator
 */
export const STANDARD_JOB_POSITIONS: readonly string[] = [
  "Senior Warehouse Manager",
  "Asistant Warehouse Manager",
  "Warehouse Supervisor",
  "Sr.Warehouse Officer",
  "Warehouse Officer",
  "Sr.Forklift Driver",
  "Technical Service Forklift",
  "Forklift Driver",
  "Sr.Inspector",
  "Inspector",
  "Operator",
] as const;

export const ROLE_SENIORITY_RANK: Record<string, number> = {
  Manager: 10,
  "Assistant Manager": 20,
  Supervisor: 30,
  "Sr.Warehouse Officer": 40,
  Officer: 50,
  "Sr.Forklift Driver": 60,
  "Technical Service Forklift": 70,
  "Forklift Driver": 80,
  "Tractor Driver": 82,
  Driver: 85,
  "Sr.Inspector": 90,
  Inspector: 100,
  Operator: 110,
  Other: 120,
};

export function getRoleSeniorityRank(role?: string): number {
  if (!role) return 130;
  return ROLE_SENIORITY_RANK[role] ?? 125;
}

export function getJobPositionTextRank(jobPosition?: string): number | null {
  const pos = String(jobPosition || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!pos || pos === "-") return null;

  const isSeniorPrefix =
    pos.includes("sr.") ||
    pos.startsWith("sr ") ||
    pos.includes(" sr ") ||
    pos.includes("senior") ||
    pos.includes("อาวุโส");

  // 2. Asistant / Assistant Warehouse Manager (must precede plain Manager)
  if (
    pos.includes("ผู้ช่วยผู้จัดการ") ||
    pos.includes("asistant warehouse manager") ||
    pos.includes("assistant warehouse manager") ||
    pos.includes("asistant manager") ||
    pos.includes("assistant manager") ||
    pos.includes("asst. manager") ||
    pos.includes("asst manager") ||
    pos.includes("asst.warehouse manager")
  ) {
    return 20;
  }

  // 1. Senior Warehouse Manager / Manager
  if (pos.includes("ผู้จัดการ") || pos.includes("manager")) {
    return 10;
  }

  // 3. Warehouse Supervisor
  if (
    pos.includes("supervisor") ||
    pos.includes("หัวหน้า") ||
    pos.includes("foreman") ||
    pos.includes("leader") ||
    pos.includes("chief")
  ) {
    return 30;
  }

  // 4. Sr.Warehouse Officer (must precede Warehouse Officer)
  if (
    isSeniorPrefix &&
    (pos.includes("officer") || pos.includes("เจ้าหน้าที่") || pos.includes("warehouse"))
  ) {
    return 40;
  }

  // 5. Warehouse Officer
  if (
    pos.includes("officer") ||
    pos.includes("เจ้าหน้าที่") ||
    pos.includes("admin") ||
    pos.includes("ธุรการ") ||
    pos.includes("ประสานงาน")
  ) {
    return 50;
  }

  // 7. Technical Service Forklift (must precede Forklift Driver because it contains "forklift")
  if (
    pos.includes("technical service") ||
    pos.includes("technician") ||
    pos.includes("mechanic") ||
    pos.includes("ช่าง")
  ) {
    return 70;
  }

  // 6. Sr.Forklift Driver (must precede Forklift Driver)
  if (
    isSeniorPrefix &&
    (pos.includes("forklift") ||
      pos.includes("driver") ||
      pos.includes("ขับรถ") ||
      pos.includes("โฟล์คลิฟ") ||
      pos.includes("โฟล์กลิฟ") ||
      pos.includes("รถยก"))
  ) {
    return 60;
  }

  // 8. Forklift Driver / Tractor Driver / Driver
  if (
    pos.includes("forklift") ||
    pos.includes("โฟล์คลิฟ") ||
    pos.includes("โฟล์กลิฟ") ||
    pos.includes("รถยก")
  ) {
    return 80;
  }
  if (pos.includes("tractor") || pos.includes("รถลาก")) {
    return 82;
  }
  if (pos.includes("driver") || pos.includes("ขับรถ") || pos.includes("เครน") || pos.includes("crane")) {
    return 85;
  }

  // 9. Sr.Inspector (must precede Inspector)
  if (
    isSeniorPrefix &&
    (pos.includes("inspector") || pos.includes("ตรวจ") || pos.includes("qc"))
  ) {
    return 90;
  }

  // 10. Inspector
  if (pos.includes("inspector") || pos.includes("ตรวจ") || pos.includes("qc")) {
    return 100;
  }

  // 11. Operator
  if (pos.includes("operator") || pos.includes("ปฏิบัติการ")) {
    return 110;
  }

  return null;
}

export function getEmployeePositionRank(
  emp?: Pick<Employee, "jobPosition" | "role"> | null
): number {
  if (!emp) return 130;

  const textRank = getJobPositionTextRank(emp.jobPosition);
  if (textRank !== null) {
    return textRank;
  }

  return getRoleSeniorityRank(emp.role);
}

export function comparePositionLabels(a: string, b: string): number {
  const rankA = getJobPositionTextRank(a) ?? getRoleSeniorityRank(a);
  const rankB = getJobPositionTextRank(b) ?? getRoleSeniorityRank(b);
  if (rankA !== rankB) return rankA - rankB;
  return a.localeCompare(b, "th", { numeric: true });
}

export function compareEmployeesByPosition(
  a?: Pick<Employee, "jobPosition" | "role" | "employeeName" | "employeeId"> | null,
  b?: Pick<Employee, "jobPosition" | "role" | "employeeName" | "employeeId"> | null
): number {
  const rankDiff = getEmployeePositionRank(a) - getEmployeePositionRank(b);
  if (rankDiff !== 0) return rankDiff;

  const posA = (a?.jobPosition || a?.role || "").trim();
  const posB = (b?.jobPosition || b?.role || "").trim();
  const posComp = posA.localeCompare(posB, "th", { numeric: true });
  if (posComp !== 0) return posComp;

  const nameComp = (a?.employeeName || "").localeCompare(b?.employeeName || "", "th", {
    numeric: true,
  });
  if (nameComp !== 0) return nameComp;

  return String(a?.employeeId || "").localeCompare(String(b?.employeeId || ""), undefined, {
    numeric: true,
  });
}
