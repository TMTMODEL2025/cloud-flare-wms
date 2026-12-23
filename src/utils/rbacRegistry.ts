/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Master RBAC Registry (Single Source of Truth)
 * Covers all 6 WMS module groups, 50 granular sub-menus, 4 action levels
 * (view / operate / approve / export), Department Default Matrix, Role Overlays,
 * Custom Per-Employee Overrides, and Self-Lockout Protection.
 */

import {
  ALL_RBAC_ACTIONS,
  Employee,
  EmployeeRole,
  RbacAction,
  RbacMode,
  RbacPermissionMap,
  WmsSectionId,
} from "../types/officer";
import { isDriverRole } from "../data/officerData";
import { normalizeAllowedSections } from "./sectionPermissions";

export type RbacGroupId = WmsSectionId;

export interface RbacMenuItem {
  id: string;
  group: RbacGroupId;
  labelTh: string;
  labelEn: string;
  activeMenu: string;
  subTab?: string;
  matchSubTabs?: readonly string[];
  defaultDepartments: readonly string[];
  actions: readonly RbacAction[];
}

export interface RbacGroupMeta {
  id: RbacGroupId;
  labelTh: string;
  labelEn: string;
  shortLabelTh: string;
}

export const RBAC_ACTION_META: ReadonlyArray<{
  id: RbacAction;
  labelTh: string;
  shortTh: string;
  labelEn: string;
  descriptionTh: string;
}> = [
  {
    id: "view",
    labelTh: "ดูข้อมูล",
    shortTh: "View",
    labelEn: "View",
    descriptionTh: "เข้าถึงและดูข้อมูลในเมนูได้",
  },
  {
    id: "operate",
    labelTh: "ปฏิบัติงาน",
    shortTh: "Operate",
    labelEn: "Operate",
    descriptionTh: "สแกน บันทึก เพิ่ม หรือแก้ไขรายการประจำวัน",
  },
  {
    id: "approve",
    labelTh: "อนุมัติ/ลบ",
    shortTh: "Approve",
    labelEn: "Approve",
    descriptionTh: "อนุมัติรายการ ยืนยันขั้นสุดท้าย ลบ หรือรีเซ็ตข้อมูล",
  },
  {
    id: "export",
    labelTh: "ส่งออก",
    shortTh: "Export",
    labelEn: "Export",
    descriptionTh: "ดาวน์โหลดไฟล์ Excel / พิมพ์รายงาน",
  },
];

export const RBAC_GROUPS: readonly RbacGroupMeta[] = [
  {
    id: "overview",
    labelTh: "ภาพรวม",
    labelEn: "Executive Overview",
    shortLabelTh: "ภาพรวม",
  },
  {
    id: "fleet_ops",
    labelTh: "การจัดการขนย้ายวัสดุ",
    labelEn: "Material Handling & Fleet",
    shortLabelTh: "ขนย้ายวัสดุ",
  },
  {
    id: "slit_ops",
    labelTh: "เหล็กสลิต / ฟิล์ม",
    labelEn: "Slit / Film & Recheck",
    shortLabelTh: "สลิต/ฟิล์ม",
  },
  {
    id: "rm_ops",
    labelTh: "เหล็กแผ่น RM",
    labelEn: "RM Steel Sheet",
    shortLabelTh: "เหล็กแผ่น RM",
  },
  {
    id: "coil_ops",
    labelTh: "การจัดการเหล็กม้วน",
    labelEn: "Steel Coil Management",
    shortLabelTh: "เหล็กม้วน",
  },
  {
    id: "admin_hr",
    labelTh: "งานบริหารและกำลังพล",
    labelEn: "Admin & Workforce",
    shortLabelTh: "บริหาร/กำลังพล",
  },
] as const;

const FULL_ACTIONS: readonly RbacAction[] = ["view", "operate", "approve", "export"];

/**
 * Single Source of Truth: 50 granular sub-menus across 6 WMS groups.
 */
export const RBAC_MENU_REGISTRY: readonly RbacMenuItem[] = [
  // 1. ภาพรวม (1)
  {
    id: "overview.dashboard",
    group: "overview",
    labelTh: "ภาพรวม",
    labelEn: "Executive Overview",
    activeMenu: "dashboard",
    defaultDepartments: ["Coil", "Film", "A&I", "Admin & Workforce", "Executive"],
    actions: ["view", "export"],
  },

  // 2. การจัดการขนย้ายวัสดุ (14)
  {
    id: "mh.transport",
    group: "fleet_ops",
    labelTh: "การปฏิบัติการขนย้าย",
    labelEn: "Transport Operations",
    activeMenu: "transport",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.transport_stats",
    group: "fleet_ops",
    labelTh: "สถิติการย้ายงาน",
    labelEn: "Transport Statistics",
    activeMenu: "transport-stats",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.mh_report",
    group: "fleet_ops",
    labelTh: "รายงานการขนย้ายวัสดุ",
    labelEn: "Material Handling Report",
    activeMenu: "mh-report",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.vehicle_performance",
    group: "fleet_ops",
    labelTh: "ประสิทธิภาพการทำงานรถ",
    labelEn: "Vehicle Performance",
    activeMenu: "vehicle-performance",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.manpower_planning",
    group: "fleet_ops",
    labelTh: "วางแผนกำลังคน",
    labelEn: "Manpower Planning",
    activeMenu: "manpower-planning",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.delivery_points",
    group: "fleet_ops",
    labelTh: "จุดส่งสินค้า",
    labelEn: "Delivery Points",
    activeMenu: "delivery-points",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.fix_flush",
    group: "fleet_ops",
    labelTh: "ระบบแจ้งซ่อม",
    labelEn: "Maintenance & Repair",
    activeMenu: "fix-flush",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.pm_schedule",
    group: "fleet_ops",
    labelTh: "กำหนดการPM",
    labelEn: "PM Schedule",
    activeMenu: "pm-schedule",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.tire_stock",
    group: "fleet_ops",
    labelTh: "สต๊อกยางโฟล์คลิฟท์",
    labelEn: "Forklift Tire Stock",
    activeMenu: "tire-stock",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.pre_start",
    group: "fleet_ops",
    labelTh: "ตรวจเช็ครถประจำวัน",
    labelEn: "Daily Pre-Start Inspection",
    activeMenu: "pre-start",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.vehicles",
    group: "fleet_ops",
    labelTh: "การจัดการยานพาหนะ",
    labelEn: "Vehicle Management",
    activeMenu: "vehicles",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.employees",
    group: "fleet_ops",
    labelTh: "การจัดการพนักงาน",
    labelEn: "Fleet Staff Management",
    activeMenu: "employees",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.fuel",
    group: "fleet_ops",
    labelTh: "การจัดการน้ำมันเชื้อเพลิง",
    labelEn: "Fuel Management",
    activeMenu: "fuel",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "mh.ev_charging",
    group: "fleet_ops",
    labelTh: "ชาร์จไฟรถไฟฟ้า",
    labelEn: "EV Charging",
    activeMenu: "ev-charging",
    defaultDepartments: ["MH", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },

  // 3. เหล็กสลิต / ฟิล์ม (13)
  {
    id: "slit.inbound_outbound",
    group: "slit_ops",
    labelTh: "รับเข้า เบิกออก",
    labelEn: "Inbound / Outbound",
    activeMenu: "slit",
    subTab: "inbound",
    matchSubTabs: ["inbound", "outbound", "operator_receive"],
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.relocate_layout",
    group: "slit_ops",
    labelTh: "ย้าย Layout",
    labelEn: "Relocate Layout",
    activeMenu: "slit",
    subTab: "relocate_layout",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.return_warehouse",
    group: "slit_ops",
    labelTh: "คืนคลัง",
    labelEn: "Return to Warehouse",
    activeMenu: "slit",
    subTab: "return_warehouse",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.stock_balance",
    group: "slit_ops",
    labelTh: "สต็อกคงคลัง",
    labelEn: "Stock Balance",
    activeMenu: "slit",
    subTab: "stock_balance",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.movement_history",
    group: "slit_ops",
    labelTh: "ประวัติการเคลื่อนไหว",
    labelEn: "Movement History",
    activeMenu: "slit",
    subTab: "movement_history",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.space_management",
    group: "slit_ops",
    labelTh: "พื้นที่",
    labelEn: "Space Management",
    activeMenu: "slit",
    subTab: "space_management",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.location_3d",
    group: "slit_ops",
    labelTh: "Location 3D ตะกร้าฟ้า",
    labelEn: "3D Blue Basket",
    activeMenu: "slit",
    subTab: "location_3d",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.daily_report",
    group: "slit_ops",
    labelTh: "รายงาน",
    labelEn: "Daily Report",
    activeMenu: "slit",
    subTab: "daily_report",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.transfer_car_report",
    group: "slit_ops",
    labelTh: "รายงาน Transfer Car",
    labelEn: "Transfer Car Report",
    activeMenu: "slit",
    subTab: "transfer_car_report",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.equipment_inspection",
    group: "slit_ops",
    labelTh: "ตรวจสอบอุปกรณ์",
    labelEn: "Equipment Inspection",
    activeMenu: "slit",
    subTab: "equipment_inspection",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.workforce_management",
    group: "slit_ops",
    labelTh: "จัดการกำลังพล",
    labelEn: "Workforce Management",
    activeMenu: "slit",
    subTab: "workforce_management",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.tmt_recheck",
    group: "slit_ops",
    labelTh: "TMT Recheck",
    labelEn: "TMT Recheck",
    activeMenu: "slit",
    subTab: "tmt_recheck",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "slit.tmt_recheck_report",
    group: "slit_ops",
    labelTh: "รายงานการขึ้นสินค้าประจำวัน",
    labelEn: "Daily Loading Report",
    activeMenu: "slit",
    subTab: "tmt_recheck_report",
    defaultDepartments: ["Film", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },

  // 4. เหล็กแผ่น RM (8)
  {
    id: "rm.inbound",
    group: "rm_ops",
    labelTh: "+ รับเข้า",
    labelEn: "+ Inbound",
    activeMenu: "rm",
    subTab: "inbound",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "rm.outbound",
    group: "rm_ops",
    labelTh: "- เตรียมเบิก",
    labelEn: "- Staging",
    activeMenu: "rm",
    subTab: "outbound",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "rm.operator_receive",
    group: "rm_ops",
    labelTh: "จ่ายออก",
    labelEn: "Issue",
    activeMenu: "rm",
    subTab: "operator_receive",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "rm.relocate_layout",
    group: "rm_ops",
    labelTh: "ย้าย Layout",
    labelEn: "Relocate Layout",
    activeMenu: "rm",
    subTab: "relocate_layout",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "rm.layout_3d",
    group: "rm_ops",
    labelTh: "Layout 3D (อาคาร 03)",
    labelEn: "3D Layout (FAC03)",
    activeMenu: "rm",
    subTab: "layout_3d",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "rm.stock_balance",
    group: "rm_ops",
    labelTh: "สต็อก",
    labelEn: "Stock Balance",
    activeMenu: "rm",
    subTab: "stock_balance",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "rm.return_warehouse",
    group: "rm_ops",
    labelTh: "คืนคลัง",
    labelEn: "Return Warehouse",
    activeMenu: "rm",
    subTab: "return_warehouse",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "rm.daily_report",
    group: "rm_ops",
    labelTh: "รายงาน",
    labelEn: "Daily Report",
    activeMenu: "rm",
    subTab: "daily_report",
    defaultDepartments: ["SSRM", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },

  // 5. การจัดการเหล็กม้วน (7)
  {
    id: "coil.inbound",
    group: "coil_ops",
    labelTh: "+ รับเข้า",
    labelEn: "+ Inbound",
    activeMenu: "coil",
    subTab: "inbound",
    defaultDepartments: ["Coil", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "coil.outbound",
    group: "coil_ops",
    labelTh: "- เตรียมเบิก",
    labelEn: "- Staging",
    activeMenu: "coil",
    subTab: "outbound",
    defaultDepartments: ["Coil", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "coil.operator_receive",
    group: "coil_ops",
    labelTh: "จ่ายออก",
    labelEn: "Issue",
    activeMenu: "coil",
    subTab: "operator_receive",
    defaultDepartments: ["Coil", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "coil.relocate_layout",
    group: "coil_ops",
    labelTh: "ย้าย Layout",
    labelEn: "Relocate Layout",
    activeMenu: "coil",
    subTab: "relocate_layout",
    defaultDepartments: ["Coil", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "coil.warehouse_3d",
    group: "coil_ops",
    labelTh: "ผังคลัง 3D",
    labelEn: "3D Warehouse",
    activeMenu: "coil",
    subTab: "warehouse_3d",
    defaultDepartments: ["Coil", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "coil.stock_balance",
    group: "coil_ops",
    labelTh: "สต็อก",
    labelEn: "Stock Balance",
    activeMenu: "coil",
    subTab: "stock_balance",
    defaultDepartments: ["Coil", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "coil.inbound_plan",
    group: "coil_ops",
    labelTh: "วาง Inbound",
    labelEn: "Inbound Plan",
    activeMenu: "coil",
    subTab: "inbound_plan",
    defaultDepartments: ["Coil", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },

  // 6. งานบริหารและกำลังพล (7)
  {
    id: "admin.workforce",
    group: "admin_hr",
    labelTh: "ทะเบียนพนักงาน & สิทธิ์ส่วนงาน",
    labelEn: "Employee Roster & Access",
    activeMenu: "admin",
    subTab: "workforce",
    defaultDepartments: ["A&I", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "admin.shift_schedule",
    group: "admin_hr",
    labelTh: "จัดตารางกะทำงาน",
    labelEn: "Shift Schedule",
    activeMenu: "admin",
    subTab: "shift_schedule",
    defaultDepartments: ["A&I", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "admin.daily_attendance",
    group: "admin_hr",
    labelTh: "เช็คชื่อประจำวัน",
    labelEn: "Daily Attendance",
    activeMenu: "admin",
    subTab: "daily_attendance",
    defaultDepartments: ["A&I", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "admin.ot_plan",
    group: "admin_hr",
    labelTh: "วางแผน OT (Plan OT)",
    labelEn: "Plan OT",
    activeMenu: "admin",
    subTab: "ot_plan",
    defaultDepartments: ["A&I", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "admin.daily_report",
    group: "admin_hr",
    labelTh: "รายงานประจำวัน",
    labelEn: "Daily Report",
    activeMenu: "admin",
    subTab: "daily_report",
    defaultDepartments: ["A&I", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "admin.leave_calendar",
    group: "admin_hr",
    labelTh: "ปฎิทิน",
    labelEn: "Leave Calendar",
    activeMenu: "admin",
    subTab: "leave_calendar",
    defaultDepartments: ["A&I", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
  {
    id: "admin.warning_letters",
    group: "admin_hr",
    labelTh: "ข้อมูลใบเตือน",
    labelEn: "Warning Letters",
    activeMenu: "admin",
    subTab: "warning_letters",
    defaultDepartments: ["A&I", "Admin & Workforce", "Executive"],
    actions: FULL_ACTIONS,
  },
] as const;

export const RBAC_MENU_BY_ID: ReadonlyMap<string, RbacMenuItem> = new Map(
  RBAC_MENU_REGISTRY.map((item) => [item.id, item])
);

export const RBAC_MENUS_BY_GROUP: Readonly<Record<RbacGroupId, RbacMenuItem[]>> = {
  overview: RBAC_MENU_REGISTRY.filter((m) => m.group === "overview"),
  fleet_ops: RBAC_MENU_REGISTRY.filter((m) => m.group === "fleet_ops"),
  slit_ops: RBAC_MENU_REGISTRY.filter((m) => m.group === "slit_ops"),
  rm_ops: RBAC_MENU_REGISTRY.filter((m) => m.group === "rm_ops"),
  coil_ops: RBAC_MENU_REGISTRY.filter((m) => m.group === "coil_ops"),
  admin_hr: RBAC_MENU_REGISTRY.filter((m) => m.group === "admin_hr"),
};

export const TOTAL_RBAC_MENU_COUNT = RBAC_MENU_REGISTRY.length;

export function getRbacMenuMeta(menuId: string): RbacMenuItem | undefined {
  return RBAC_MENU_BY_ID.get(menuId);
}

/**
 * Normalizes action arrays for a given sub-menu:
 * - Filters invalid actions and restricts to menu-supported actions
 * - Automatically ensures "view" is present if any higher action is granted
 */
export function normalizeMenuActions(
  menuId: string,
  actions?: readonly string[] | null
): RbacAction[] {
  const meta = RBAC_MENU_BY_ID.get(menuId);
  if (!meta || !Array.isArray(actions) || actions.length === 0) return [];
  const supported = new Set<RbacAction>(meta.actions);
  const granted = new Set<RbacAction>();
  for (const act of actions) {
    if (supported.has(act as RbacAction)) {
      granted.add(act as RbacAction);
    }
  }
  if (granted.size > 0 && supported.has("view")) {
    granted.add("view");
  }
  return ALL_RBAC_ACTIONS.filter((a) => granted.has(a));
}

export function normalizeRbacPermissionMap(
  raw?: RbacPermissionMap | null
): RbacPermissionMap {
  if (!raw || typeof raw !== "object") return {};
  const result: RbacPermissionMap = {};
  for (const item of RBAC_MENU_REGISTRY) {
    const acts = normalizeMenuActions(item.id, raw[item.id]);
    if (acts.length > 0) {
      result[item.id] = acts;
    }
  }
  return result;
}

export function isAdminOrExecutiveProfile(
  role: EmployeeRole | string,
  department: string
): boolean {
  const dept = (department || "").trim().toLowerCase();
  if (
    dept === "executive" ||
    dept.includes("executive") ||
    dept === "admin & workforce" ||
    dept.includes("admin & workforce")
  ) {
    return true;
  }
  return role === "Manager" || role === "Assistant Manager" || role === "Supervisor";
}

export function buildAdminFullPermissions(): RbacPermissionMap {
  const map: RbacPermissionMap = {};
  for (const item of RBAC_MENU_REGISTRY) {
    map[item.id] = [...item.actions];
  }
  return map;
}

function addGroupPermissions(
  target: RbacPermissionMap,
  group: RbacGroupId,
  actions: readonly RbacAction[]
): void {
  for (const item of RBAC_MENUS_BY_GROUP[group]) {
    const existing = new Set<RbacAction>(target[item.id] || []);
    for (const act of actions) {
      if (item.actions.includes(act)) {
        existing.add(act);
      }
    }
    if (existing.size > 0) {
      existing.add("view");
      target[item.id] = ALL_RBAC_ACTIONS.filter((a) => existing.has(a));
    }
  }
}

/**
 * Computes Default Department Matrix + Role Overlay (ignoring Custom Override).
 * - Coil: all Coil sub-menus (view+operate) + Overview (view)
 * - Film: all Slit/Film sub-menus (view+operate) + Overview (view)
 * - MH: all MH sub-menus (view+operate)
 * - SSRM: all RM sub-menus (view+operate)
 * - A&I: all Admin & Workforce sub-menus (view+export; +operate for Officer/Sr.Warehouse Officer) + Overview (view)
 * - Admin & Workforce / Executive / Manager / Assistant Manager / Supervisor: ALL 50 menus, ALL actions
 */
export function buildDefaultPermissionsForEmployee(
  employee: Pick<Employee, "role" | "department">
): RbacPermissionMap {
  const role = employee.role;
  const dept = (employee.department || "").trim().toLowerCase();

  // Admin & Workforce / Executive / Management roles: full access to every menu & action
  if (isAdminOrExecutiveProfile(role, employee.department)) {
    return buildAdminFullPermissions();
  }

  const perms: RbacPermissionMap = {};
  const isOfficerRole = role === "Officer" || role === "Sr.Warehouse Officer";
  const opsActions: RbacAction[] = isOfficerRole
    ? ["view", "operate", "export"]
    : ["view", "operate"];

  let matchedDept = false;

  // Coil
  if (dept.includes("coil")) {
    matchedDept = true;
    addGroupPermissions(perms, "coil_ops", opsActions);
    addGroupPermissions(perms, "overview", ["view"]);
  }

  // Film / Slit
  if (
    dept === "film" ||
    dept.includes("film") ||
    dept.includes("ฟิล์ม") ||
    dept.includes("slit") ||
    dept.includes("shipping") ||
    dept.includes("logistics")
  ) {
    matchedDept = true;
    addGroupPermissions(perms, "slit_ops", opsActions);
    addGroupPermissions(perms, "overview", ["view"]);
  }

  // MH (Material Handling)
  if (
    dept === "mh" ||
    dept.includes("material handling") ||
    dept.includes("fleet") ||
    isDriverRole(role)
  ) {
    matchedDept = true;
    addGroupPermissions(perms, "fleet_ops", opsActions);
  }

  // SSRM (Steel Sheet RM)
  if (
    dept.includes("ssrm") ||
    dept === "rm" ||
    dept.includes("staging") ||
    dept.includes("sheet")
  ) {
    matchedDept = true;
    addGroupPermissions(perms, "rm_ops", opsActions);
  }

  // A&I (Admin & Incoming: view/report on Admin & Workforce + Overview read-only)
  if (dept === "a&i" || dept.includes("a&i") || dept.includes("admin") || dept.includes("incoming")) {
    matchedDept = true;
    const aiAdminActions: RbacAction[] = isOfficerRole
      ? ["view", "operate", "export"]
      : ["view", "export"];
    addGroupPermissions(perms, "admin_hr", aiAdminActions);
    addGroupPermissions(perms, "overview", ["view"]);
  }

  // Role Overlay: Officers get Overview read-only if not already granted
  if (isOfficerRole && !perms["overview.dashboard"]) {
    addGroupPermissions(perms, "overview", ["view"]);
  }

  // Fallback for unmapped departments -> MH operations
  if (!matchedDept && Object.keys(perms).length === 0) {
    addGroupPermissions(perms, "fleet_ops", opsActions);
  }

  return perms;
}

/**
 * Ensures an active Admin/Executive editing themselves (or the last active admin)
 * cannot lock themselves out of Employee Registry & Operational Roles.
 */
export function applySelfLockoutProtection(
  permissions: RbacPermissionMap,
  options: { isSelf?: boolean; isAdminAccount?: boolean; isLastActiveAdmin?: boolean }
): RbacPermissionMap {
  if (!(options.isSelf && options.isAdminAccount) && !options.isLastActiveAdmin) {
    return permissions;
  }
  const next: RbacPermissionMap = { ...permissions };
  next["admin.workforce"] = [...FULL_ACTIONS];
  return next;
}

export function deriveAllowedSectionsFromPermissions(
  permissions: RbacPermissionMap
): WmsSectionId[] {
  const sectionSet = new Set<WmsSectionId>();
  for (const item of RBAC_MENU_REGISTRY) {
    const acts = permissions[item.id];
    if (Array.isArray(acts) && acts.length > 0) {
      sectionSet.add(item.group);
    }
  }
  return RBAC_GROUPS.map((g) => g.id).filter((id) => sectionSet.has(id));
}

export interface ResolvedEmployeeRbac {
  rbacMode: RbacMode;
  permissions: RbacPermissionMap;
  allowedSections: WmsSectionId[];
  enabledMenuCount: number;
  totalMenuCount: number;
}

/**
 * Precedence Resolution:
 * 1. Custom Override (employee.rbacMode === "custom" with menuPermissions)
 * 2. Legacy explicit allowedSections override (when rbacMode is unset and allowedSections differs from default)
 * 3. Role Overlay + Default Department Matrix
 */
export function resolveEmployeeRbacPermissions(
  employee: Pick<
    Employee,
    "role" | "department" | "allowedSections" | "rbacMode" | "menuPermissions"
  >
): ResolvedEmployeeRbac {
  const isAdminDeptOrRole = isAdminOrExecutiveProfile(employee.role, employee.department);

  // 1. Custom Override has highest precedence
  if (employee.rbacMode === "custom" && employee.menuPermissions) {
    let customPerms = normalizeRbacPermissionMap(employee.menuPermissions);
    if (isAdminDeptOrRole && !customPerms["admin.workforce"]) {
      customPerms = applySelfLockoutProtection(customPerms, {
        isSelf: true,
        isAdminAccount: true,
      });
    }
    const allowedSections = deriveAllowedSectionsFromPermissions(customPerms);
    return {
      rbacMode: "custom",
      permissions: customPerms,
      allowedSections,
      enabledMenuCount: Object.keys(customPerms).length,
      totalMenuCount: TOTAL_RBAC_MENU_COUNT,
    };
  }

  // 2. Compute Department Default + Role Overlay
  const defaultPerms = buildDefaultPermissionsForEmployee(employee);
  const explicitSections = normalizeAllowedSections(employee.allowedSections);
  const defaultSections = deriveAllowedSectionsFromPermissions(defaultPerms);

  // Preserve legacy section-level customizations for existing employees saved before v2.75.0
  const hasLegacySectionDiff =
    explicitSections.length > 0 &&
    (explicitSections.length !== defaultSections.length ||
      explicitSections.some((sec) => !defaultSections.includes(sec)));

  if (hasLegacySectionDiff) {
    const legacyPerms: RbacPermissionMap = {};
    const isOfficerRole =
      employee.role === "Officer" || employee.role === "Sr.Warehouse Officer";
    const opsActions: RbacAction[] = isAdminDeptOrRole
      ? [...FULL_ACTIONS]
      : isOfficerRole
      ? ["view", "operate", "export"]
      : ["view", "operate"];

    for (const sec of explicitSections) {
      if (sec === "overview") {
        addGroupPermissions(
          legacyPerms,
          "overview",
          isAdminDeptOrRole ? ["view", "export"] : ["view"]
        );
      } else if (sec === "admin_hr" && !isAdminDeptOrRole) {
        addGroupPermissions(
          legacyPerms,
          "admin_hr",
          isOfficerRole ? ["view", "operate", "export"] : ["view", "export"]
        );
      } else {
        addGroupPermissions(legacyPerms, sec, opsActions);
      }
    }

    return {
      rbacMode: "default",
      permissions: legacyPerms,
      allowedSections: deriveAllowedSectionsFromPermissions(legacyPerms),
      enabledMenuCount: Object.keys(legacyPerms).length,
      totalMenuCount: TOTAL_RBAC_MENU_COUNT,
    };
  }

  return {
    rbacMode: "default",
    permissions: defaultPerms,
    allowedSections: defaultSections,
    enabledMenuCount: Object.keys(defaultPerms).length,
    totalMenuCount: TOTAL_RBAC_MENU_COUNT,
  };
}

export function canAccessSubMenu(
  permissions: RbacPermissionMap | null | undefined,
  subMenuId: string
): boolean {
  if (!permissions) return false;
  const acts = permissions[subMenuId];
  return Array.isArray(acts) && acts.includes("view");
}

export function canPerformSubMenuAction(
  permissions: RbacPermissionMap | null | undefined,
  subMenuId: string,
  action: RbacAction
): boolean {
  if (!permissions) return false;
  const acts = permissions[subMenuId];
  if (!Array.isArray(acts) || acts.length === 0) return false;
  if (action === "view") return acts.includes("view");
  return acts.includes("view") && acts.includes(action);
}

export interface MenuActionFlags {
  canView: boolean;
  canOperate: boolean;
  canApprove: boolean;
  canExport: boolean;
  isReadOnly: boolean;
}

export function getSubMenuActionFlags(
  permissions: RbacPermissionMap | null | undefined,
  subMenuId: string
): MenuActionFlags {
  const canView = canPerformSubMenuAction(permissions, subMenuId, "view");
  const canOperate = canPerformSubMenuAction(permissions, subMenuId, "operate");
  const canApprove = canPerformSubMenuAction(permissions, subMenuId, "approve");
  const canExport = canPerformSubMenuAction(permissions, subMenuId, "export");
  return {
    canView,
    canOperate,
    canApprove,
    canExport,
    isReadOnly: canView && !canOperate && !canApprove,
  };
}

export function hasAnySubMenuInGroup(
  permissions: RbacPermissionMap | null | undefined,
  group: RbacGroupId
): boolean {
  if (!permissions) return false;
  return RBAC_MENUS_BY_GROUP[group].some((item) => canAccessSubMenu(permissions, item.id));
}

export function getPermittedSubTabsForModule(
  permissions: RbacPermissionMap | null | undefined,
  activeMenu: "slit" | "coil" | "rm" | "admin"
): string[] {
  if (!permissions) return [];
  const tabs: string[] = [];
  for (const item of RBAC_MENU_REGISTRY) {
    if (item.activeMenu !== activeMenu) continue;
    if (!canAccessSubMenu(permissions, item.id)) continue;
    if (item.matchSubTabs && item.matchSubTabs.length > 0) {
      for (const tab of item.matchSubTabs) {
        if (!tabs.includes(tab)) tabs.push(tab);
      }
    } else if (item.subTab && !tabs.includes(item.subTab)) {
      tabs.push(item.subTab);
    }
  }
  return tabs;
}

export function resolveSubMenuIdFromNavigation(params: {
  activeMenu: string;
  slitMode?: string;
  coilMode?: string;
  rmMode?: string;
  adminTab?: string;
}): string | null {
  const { activeMenu, slitMode, coilMode, rmMode, adminTab } = params;
  if (activeMenu === "dashboard" || activeMenu === "overview") {
    return "overview.dashboard";
  }

  if (activeMenu === "slit") {
    const tab = slitMode || "inbound";
    const found = RBAC_MENU_REGISTRY.find(
      (m) =>
        m.activeMenu === "slit" &&
        (m.subTab === tab || (m.matchSubTabs && m.matchSubTabs.includes(tab)))
    );
    return found?.id || "slit.inbound_outbound";
  }

  if (activeMenu === "coil") {
    const tab = coilMode || "inbound";
    const found = RBAC_MENU_REGISTRY.find(
      (m) => m.activeMenu === "coil" && m.subTab === tab
    );
    return found?.id || "coil.inbound";
  }

  if (activeMenu === "rm") {
    const tab = rmMode || "inbound";
    const found = RBAC_MENU_REGISTRY.find(
      (m) => m.activeMenu === "rm" && m.subTab === tab
    );
    return found?.id || "rm.inbound";
  }

  if (activeMenu === "admin") {
    const tab = adminTab || "workforce";
    const found = RBAC_MENU_REGISTRY.find(
      (m) => m.activeMenu === "admin" && m.subTab === tab
    );
    return found?.id || "admin.workforce";
  }

  const direct = RBAC_MENU_REGISTRY.find((m) => m.activeMenu === activeMenu);
  return direct?.id || null;
}

export interface PermittedDestination {
  subMenuId: string;
  activeMenu: string;
  subTab?: string;
  group: RbacGroupId;
  labelTh: string;
}

/**
 * Returns the first permitted sub-menu destination for login / Access Denied redirect.
 * Prioritizes:
 * 1. Preferred loginSection (if specified and not "all")
 * 2. Operational department sub-menus first (fleet_ops, slit_ops, rm_ops, coil_ops, admin_hr)
 *    before overview.dashboard so operators land directly on their work screen (saving Dashboard reads!).
 */
export function getFirstPermittedDestination(
  permissions: RbacPermissionMap | null | undefined,
  preferredSection?: WmsSectionId | "all"
): PermittedDestination {
  const orderedGroups: RbacGroupId[] =
    preferredSection && preferredSection !== "all"
      ? [
          preferredSection,
          ...(["fleet_ops", "slit_ops", "rm_ops", "coil_ops", "admin_hr", "overview"] as RbacGroupId[]).filter(
            (g) => g !== preferredSection
          ),
        ]
      : ["coil_ops", "slit_ops", "rm_ops", "fleet_ops", "admin_hr", "overview"];

  for (const group of orderedGroups) {
    for (const item of RBAC_MENUS_BY_GROUP[group]) {
      if (canAccessSubMenu(permissions, item.id)) {
        return {
          subMenuId: item.id,
          activeMenu: item.activeMenu,
          subTab: item.subTab,
          group: item.group,
          labelTh: item.labelTh,
        };
      }
    }
  }

  return {
    subMenuId: "overview.dashboard",
    activeMenu: "dashboard",
    group: "overview",
    labelTh: "ภาพรวม",
  };
}

// ============================================================================
// Pure State Helpers for the RBAC Editor Modal
// ============================================================================

export function toggleSubMenuInDraft(
  current: RbacPermissionMap,
  menuId: string,
  enabled: boolean,
  defaultActions: readonly RbacAction[] = ["view", "operate"]
): RbacPermissionMap {
  const next: RbacPermissionMap = { ...current };
  if (!enabled) {
    delete next[menuId];
    return next;
  }
  const normalized = normalizeMenuActions(menuId, defaultActions);
  if (normalized.length > 0) {
    next[menuId] = normalized;
  }
  return next;
}

export function toggleActionInDraft(
  current: RbacPermissionMap,
  menuId: string,
  action: RbacAction
): RbacPermissionMap {
  const meta = RBAC_MENU_BY_ID.get(menuId);
  if (!meta || !meta.actions.includes(action)) return current;

  const next: RbacPermissionMap = { ...current };
  const existing = new Set<RbacAction>(next[menuId] || []);

  if (action === "view") {
    if (existing.has("view")) {
      // Turning off view disables the entire menu
      delete next[menuId];
    } else {
      next[menuId] = ["view"];
    }
    return next;
  }

  if (existing.has(action)) {
    existing.delete(action);
  } else {
    existing.add("view");
    existing.add(action);
  }

  const normalized = normalizeMenuActions(menuId, Array.from(existing));
  if (normalized.length === 0) {
    delete next[menuId];
  } else {
    next[menuId] = normalized;
  }
  return next;
}

export function toggleGroupInDraft(
  current: RbacPermissionMap,
  group: RbacGroupId,
  enabled: boolean,
  defaultActions: readonly RbacAction[] = ["view", "operate", "export"]
): RbacPermissionMap {
  const next: RbacPermissionMap = { ...current };
  for (const item of RBAC_MENUS_BY_GROUP[group]) {
    if (enabled) {
      next[item.id] = normalizeMenuActions(item.id, defaultActions);
    } else {
      delete next[item.id];
    }
  }
  return next;
}
