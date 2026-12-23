import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  getDocsFromCache,
  writeBatch,
  query,
  where,
  QueryConstraint,
} from "firebase/firestore";
import {
  dbForklift,
  getFirebaseConsoleDataUrl,
  getFirestoreRestBase,
  handleFirestoreError,
  OperationType,
} from "./firebase";
import { resolveVehicleType } from "../utils/vehicleHelpers";
import {
  MH_DAILY_BUCKETS_COLLECTION,
  MH_MONTHLY_SUMMARIES_COLLECTION,
  MhBucketDomain,
  MhMonthlySummaryDoc,
  MhWriteBufferState,
  applyPendingBucketOverlay,
  enqueueMhBucketDelete,
  enqueueMhBucketUpsert,
  enqueueMhBucketUpsertsBatch,
  fetchMhDailyBuckets,
  fetchMhMonthlySummariesForYear,
  flushMhBucketWriteBuffer,
  getCachedMonthlySummariesForYear,
  getMhWriteBufferState,
  getSkipMigratedLegacyReadsEnabled,
  isRangeMarkedMigratedForDomain,
  markMonthDomainsMigrated,
  mergeHybridBucketAndLegacyRecords,
  normalizeBucketDateYmd,
  registerMhBucketQuotaCallback,
  saveMhMonthlySummaryToCloud,
  setSkipMigratedLegacyReadsEnabled,
  subscribeMhWriteBufferState,
} from "./mhDailyBucketEngine";

export {
  MH_DAILY_BUCKETS_COLLECTION,
  MH_MONTHLY_SUMMARIES_COLLECTION,
  fetchMhMonthlySummariesForYear,
  flushMhBucketWriteBuffer,
  getCachedMonthlySummariesForYear,
  getMhWriteBufferState,
  getSkipMigratedLegacyReadsEnabled,
  markMonthDomainsMigrated,
  saveMhMonthlySummaryToCloud,
  setSkipMigratedLegacyReadsEnabled,
  subscribeMhWriteBufferState,
};
export type { MhBucketDomain, MhMonthlySummaryDoc, MhWriteBufferState };

// ============================================================================
// Dedicated Firestore Collections for Material Handling (Forklift) (100% Isolated)
// NEVER connects or mixes with Slit Steel or Steel Coil collections
// ============================================================================
export const MH_TRANSFERS_COLLECTION = "mh_transfers";
export const MH_MAINTENANCE_COLLECTION = "mh_maintenance";
export const MH_FUEL_STOCK_COLLECTION = "mh_fuel_stock";
export const MH_TIRE_STOCK_COLLECTION = "mh_tire_stock";
export const MH_TIRE_STOCK_POLICIES_COLLECTION = "mh_tire_stock_policies";
export const MH_DAILY_DUTY_COLLECTION = "mh_daily_duty";
export const MH_DELIVERY_POINTS_COLLECTION = "mh_delivery_points";
export const MH_PM_SCHEDULES_COLLECTION = "mh_pm_schedules";
export const MH_PM_MATRIX_COLLECTION = "mh_pm_matrix";
export const MH_PRESTART_INSPECTIONS_COLLECTION = "mh_prestart_inspections";
export const MH_PRESTART_TEMPLATES_COLLECTION = "mh_prestart_templates";
export const MH_EQUIPMENT_CHECKS_COLLECTION = "mh_equipment_checks";
export const MH_FG_QUICK_OPTIONS_COLLECTION = "mh_fg_quick_options";

export type MhFgQuickOptionType = "product" | "origin" | "destination" | "transfer_type";

export interface MhFgQuickOptionRecord {
  id: string;
  optionType: MhFgQuickOptionType;
  value: string;
  defaultTransferType?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 1. Transport Operation (mh_transfers) Types
// ============================================================================
export type MhTransferStatus = "Pending" | "In Transit" | "Completed" | "Cancelled";
export type MhPriorityLevel = "Normal" | "Urgent" | "Express";
export type MhTransferScope = "FG" | "RM";
export type MhRmProductType = "slit" | "coil";

export interface MhTransferRecord {
  id: string;
  transferCode: string;
  transferScope?: MhTransferScope; // FG (สินค้าผลิตเสร็จ) | RM (เหล็กม้วนสลิต / เหล็กม้วนคอล์ย)
  rmProductType?: MhRmProductType; // slit | coil
  sourceOrderNo?: string; // เลขที่ใบสั่งเบิกต้นทาง (งาน RM)
  sourceOrderDocId?: string; // Firestore Doc ID ของใบสั่งเบิกต้นทาง
  sourceMachineId?: string; // เครื่องจักรปลายทาง เช่น TM01, CF01, SM01, CL01
  sourceCollection?: "slit_picklists" | "coil_staging";
  sourceRoundNo?: number; // รอบการสแกนส่งของใบสั่งเบิกนั้น (1, 2, ...)
  sourceBatches?: string[]; // รายชื่อ Batch ในรอบนี้ (เก็บภายในเพื่อสะสมน้ำหนัก & ซิงค์สถานะกลับ)
  sourceOrigins?: string[]; // รวม Location ต้นทางจาก Stock คงคลังของรอบนี้
  originFacility: string;
  destinationFacility: string;
  sku: string;
  itemName: string;
  productCategory: string;
  transferType?: string; // งาน Stock | ทั่วไป | งานฝาก | อื่นๆ
  batchNumber: string;
  palletId: string;
  quantity: number;
  unit: string;
  weightTon: number;
  // 3-field Weight Breakdown
  fullBundles?: number; // จำนวนมัด (มัดเต็ม)
  weightPerBundleKg?: number; // น้ำหนักต่อมัด (กก.)
  remainderWeightKg?: number; // น้ำหนักเศษ (กก.)
  totalBundles?: number; // รวมมัดทั้งหมด (มัดเต็ม + 1 ถ้ามีเศษ)
  totalWeightKg?: number; // น้ำหนักรวมสุทธิ (กก.)
  // SLA 20-minute Real-time Timing
  startTime?: string; // HH:mm:ss
  startTimeMs?: number; // epoch ms
  endTime?: string; // HH:mm:ss
  endTimeMs?: number; // epoch ms
  durationSeconds?: number;
  durationMinutes?: number;
  isSlaOverdue?: boolean; // true when durationSeconds > 1200 (> 20 min)
  // Multi-trip Batch
  tripIndex?: number;
  totalTrips?: number;
  batchGroupId?: string;
  recorderName: string;
  workingDate: string;
  status: MhTransferStatus;
  priority: MhPriorityLevel;
  vehicleNumber: string;
  trailerNumber?: string;
  driverName: string;
  workArea?: string; // พื้นที่การทำงานหลัก เช่น อาคาร A, อาคาร B, ลานพักสินค้า
  shift?: string; // กะทำงาน เช่น กะเช้า, กะดึก
  team?: string; // ทีม A | ทีม B | ทีม C
  transportCost?: number;
  notes?: string;
  delayReason?: string; // หมายเหตุสาเหตุเมื่อใช้เวลาส่งเกิน 20 นาที (SLA)
  delayReasonUpdatedBy?: string; // ผู้บันทึกสาเหตุส่งล่าช้า
  delayReasonUpdatedAt?: string; // วันเวลาที่บันทึกสาเหตุส่งล่าช้า
  createdAt: string;
  updatedAt?: string;
}

export const RM_MACHINE_FAC_MAP: Record<string, string> = {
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
  TM13: "FAC F",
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
  CL01: "FAC Cut-to-Length",
  CL02: "FAC Cut-to-Length",
  CL03: "FAC Cut-to-Length",
  CL04: "FAC Cut-to-Length",
  CL05: "FAC Cut-to-Length",
  CL06: "FAC Cut-to-Length",
  SM01: "FAC Slitting",
  SM02: "FAC Slitting",
  SM03: "FAC Slitting",
  SM04: "FAC Slitting",
};

export function resolveMachineFacDestination(
  machineId?: string,
  rmProductType?: MhRmProductType
): string {
  const cleanMachine = String(machineId || "").trim().toUpperCase();
  if (!cleanMachine) {
    return rmProductType === "coil" ? "หน้าเครื่องคอล์ย" : "หน้าเครื่องสลิต";
  }
  const fac = RM_MACHINE_FAC_MAP[cleanMachine];
  if (fac) {
    return `${fac} (${cleanMachine})`;
  }
  if (cleanMachine.startsWith("CL")) {
    return `FAC Cut-to-Length (${cleanMachine})`;
  }
  if (cleanMachine.startsWith("SM")) {
    return `FAC Slitting (${cleanMachine})`;
  }
  return cleanMachine;
}

export function isRmTransferRecord(record?: Partial<MhTransferRecord> | null): boolean {
  if (!record) return false;
  return record.transferScope === "RM" || Boolean(record.rmProductType);
}

// ============================================================================
// 1B. Daily Duty Assignment (mh_daily_duty) Types & Constants
// ============================================================================
export const MH_TEAMS = ["ทีม A", "ทีม B", "ทีม C"] as const;
export const MH_SHIFTS = ["กะเช้า", "กะดึก"] as const;
export const MH_WORK_AREAS = [
  "อาคาร A",
  "อาคาร B",
  "อาคาร C",
  "ลานพักสินค้า",
  "คลังสินค้า 1",
] as const;

export const MH_END_TIMES_BY_SHIFT: Record<string, readonly string[]> = {
  กะเช้า: ["17:00", "18:30", "19:30", "20:30"],
  กะดึก: ["05:00", "08:30"],
};

export const MH_END_TIME_PRESETS = [
  { time: "17:00", shift: "กะเช้า", label: "17:00 น. (กะเช้า)" },
  { time: "18:30", shift: "กะเช้า", label: "18:30 น. (กะเช้า)" },
  { time: "19:30", shift: "กะเช้า", label: "19:30 น. (กะเช้า)" },
  { time: "20:30", shift: "กะเช้า", label: "20:30 น. (กะเช้า)" },
  { time: "05:00", shift: "กะดึก", label: "05:00 น. (กะดึก)" },
  { time: "08:30", shift: "กะดึก", label: "08:30 น. (กะดึก)" },
] as const;

export interface MhDailyDutyRecord {
  id: string;
  workingDate: string; // YYYY-MM-DD
  employeeId?: string;
  employeeName: string;
  workArea: string;
  vehicleNumber: string;
  shift: string;
  team: string;
  endTime?: string; // เวลาเลิกงาน กะเช้า: 17:00, 18:30, 19:30, 20:30 | กะดึก: 05:00, 08:30
  supervisorName?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 1C. Delivery Points & Gates (mh_delivery_points) Types
// ============================================================================
export interface MhDeliveryPointRecord {
  id: string;
  deliveryPoint: string; // จุดส่งสินค้า เช่น "อาคาร A"
  gate: string; // ประตู เช่น "ประตู A2"
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// 2. Maintenance / Fix & Flush (mh_maintenance) Types
// ============================================================================
export const MH_REPAIR_CATEGORIES = [
  "ซ่อมเชิงป้องกัน (PM)",
  "ซ่อมทั่วไป (MN)",
  "ระบบส่งกำลัง",
  "ระบบเบรค",
  "ยางเสื่อมสภาพ",
  "PM ไฮดรอลิค",
  "ยางรั่ว",
  "ระบบระบายความร้อน",
  "ระบบแบตเตอร์รี่",
  "ระบบไฟรถ",
  "เครื่องยนต์",
  "ตู้ชาร์จไฟ",
  "ไฮดรอลิค",
  "ระบบช่วงล่าง",
  "ระบบไดสตาร์ท",
  "ระบบไดชาร์จ",
  "ระบบเชื้อเพลิง",
  "มอเตอร์",
  "โครงสร้าง",
  "ระบบปรับอากาศ",
  "ระบบเซนเซอร์",
  "เคส อุบัติเหตุ",
  "พัดลม",
  "อื่นๆ",
] as const;

export type MhRepairType = (typeof MH_REPAIR_CATEGORIES)[number] | string;

export type MhWorkflowStage =
  | "Submitted"
  | "SupervisorChecked"
  | "ManagerApproved"
  | "InRepair"
  | "Rejected"
  | "Completed";

export type MhSupervisorStatus = "Pending" | "Checked" | "Returned";

export type MhManagerApprovalStatus =
  | "Pending Manager Approval"
  | "Approved"
  | "More Info Requested"
  | "Rejected";

export type MhWorkOrderProgress =
  | "Awaiting Approval"
  | "In Progress"
  | "Completed"
  | "On Hold";

export interface MhSparePartItem {
  id?: string;
  partCode: string;
  partName: string;
  qty: number;
  unit?: string;
  unitCost: number;
}

export interface MhRepairPhotoItem {
  id: string;
  name: string;
  dataUrl: string;
  sizeBytes?: number;
  uploadedAt?: string;
}

export interface MhFeedbackComment {
  id: string;
  author: string;
  role: "Manager" | "Supervisor" | "Technician" | "Requester";
  timestamp: string;
  queryType?: string;
  message: string;
}

export type MhMaintenanceStatus =
  | "Pending Inspection"
  | "In Workshop"
  | "Testing"
  | "Approved"
  | "Completed";

export interface MhMaintenanceRecord {
  id: string;
  workOrderNo: string;
  requesterName?: string;
  vehicleId: string;
  vehicleNumber?: string;
  vehicleType?: string;
  vehicleDescription: string;
  repairType: string;
  repairDescription: string;
  workflowStage?: MhWorkflowStage;
  status: MhMaintenanceStatus;
  workingDate: string;
  spareParts: MhSparePartItem[];
  partsCost?: number;
  laborCost?: number;
  estimatedCost: number;
  actualCost?: number;
  technicianName: string;
  vendorName?: string;
  workshopBay: string;
  operatingHours: number;
  createdAt: string;
  completedAt?: string;
  supervisorStatus?: MhSupervisorStatus;
  supervisorName?: string;
  supervisorCheckedAt?: string;
  supervisorNotes?: string;
  managerStatus: MhManagerApprovalStatus;
  managerName?: string;
  managerApprovedAt?: string;
  managerDecisionNote?: string;
  progressStatus?: MhWorkOrderProgress;
  photos?: MhRepairPhotoItem[];
  feedbackThread: MhFeedbackComment[];
  notes?: string;
  updatedAt?: string;
}

// ============================================================================
// 3. Fuel Stock (mh_fuel_stock) Types
// ============================================================================
export type MhFuelType = "Diesel (ดีเซล)" | "Gasoline (เบนซิน)";
export type MhFuelTransactionType =
  | "Inbound Receipt (รับเข้า)"
  | "Outbound Withdrawal (เบิกออก)";

export interface MhFuelStockRecord {
  id: string;
  transactionNo: string;
  type: MhFuelTransactionType;
  fuelType: MhFuelType;
  qty: number;
  pricePerLiter?: number;
  totalCost?: number;
  meterStart: number;
  meterEnd: number;
  recorderName: string;
  referenceSource: string; // Supplier for inbound, Vehicle ID for outbound
  purposeOrNotes: string;
  workingDate: string;
  timestamp: string;
  updatedAt?: string;
}

// ============================================================================
// 4. Tire Stock (mh_tire_stock) Types
// ============================================================================
export type MhTireSize =
  | "6.00-9 (ยางตันหน้า/หลัง 2.5T)"
  | "7.00-12 (ยางตันหน้า 2.5T-3.0T)"
  | "28x9-15 (ยางตันหน้า 3.0T-3.5T)"
  | "6.50-10 (ยางตันหลัง 3.0T-3.5T)"
  | "250-15 (ยางตันหน้า 4.0T-5.0T)"
  | "300-15 (ยางตันหน้า 5.0T-7.0T)"
  | "8.25-15 (ยางตันรถลากจูง/เทรลเลอร์)";

export type MhTireTransactionType = "Inbound" | "Outbound";

export const MH_TIRE_COMPONENT_TYPES = ["ยางนอก", "ยางใน", "ยางรอง"] as const;
export type MhTireComponentType = (typeof MH_TIRE_COMPONENT_TYPES)[number];

export interface MhTireQtyByType {
  outer: number; // ยางนอก
  inner: number; // ยางใน
  flap: number; // ยางรอง
}

export interface MhTireUnitCostByType {
  outer: number; // ราคาต่อเส้น ยางนอก (บาท)
  inner: number; // ราคาต่อเส้น ยางใน (บาท)
  flap: number; // ราคาต่อเส้น ยางรอง (บาท)
}

export interface MhTireStockRecord {
  id: string;
  transactionNo: string;
  date: string;
  time: string;
  transactionType: MhTireTransactionType;
  tireSize: MhTireSize | string;
  brand: string;
  tireTypes?: MhTireComponentType[]; // ประเภทยางที่รับเข้า/เบิกออก: ยางนอก, ยางใน, ยางรอง
  qtyByType?: MhTireQtyByType; // จำนวน (เส้น) แยกตามประเภทยาง
  unitCostByType?: MhTireUnitCostByType; // ราคาต่อเส้น (บาท) แยกตามประเภทยาง
  qty: number;
  unitCost: number;
  totalCost: number;
  supplierOrInvoice?: string;
  compatibleVehicles?: string[]; // รายการรถและหางลากที่ใช้ยางขนาดนี้ (เช่น FL-01, TT-01, TTL-01)
  vehicleId?: string;
  vehicleNumber?: string;
  wheelPosition?: string; // e.g. "ล้อหน้าซ้าย (FL)", "ล้อหน้าขวา (FR)", "ล้อหลังซ้าย (RL)", "ล้อหลังขวา (RR)", "ครบชุด 4 ล้อ"
  operatingHours?: number;
  dotCode?: string; // รหัส DOT สัปดาห์/ปีผลิต เช่น 2625 (สัปดาห์ที่ 26 ปี 2025)
  manufactureDate?: string; // วันที่ผลิต YYYY-MM-DD (สำหรับคำนวณอายุเก็บ FIFO)
  lotNo?: string; // เลข Lot / Batch รับเข้า
  storageLocation?: string; // ตำแหน่งจัดเก็บ เช่น Rack A-01
  technicianOrReceiver: string;
  workOrderRef?: string;
  notes?: string;
  updatedAt?: string;
}

export type MhTireProcurementStatus = "PR_OPEN" | "PO_ISSUED";

export interface MhTireActiveOrder {
  status: MhTireProcurementStatus;
  prNo?: string;
  poNo?: string;
  orderedQty: number;
  orderDate: string; // YYYY-MM-DD
  expectedArrivalDate?: string; // YYYY-MM-DD (ETA)
  supplier?: string;
  notes?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface MhTireGlobalPolicy {
  id: "GLOBAL_TIRE_POLICY";
  policyScope: "global";
  defaultMinStock: number; // สต๊อกขั้นต่ำวิกฤต (Safety Stock)
  defaultReorderPoint: number; // จุดสั่งซื้อ (ROP)
  defaultMaxStock: number; // สต๊อกสูงสุดเป้าหมาย (Max / Par Level)
  defaultReorderWindowDays: number; // ระยะเวลาต้องสั่งซื้อเพิ่มหลังการเบิก (วัน) เช่น 90 วัน = 3 เดือน
  defaultWarningBeforeDays: number; // แจ้งเตือนล่วงหน้าก่อนครบกำหนดสั่งซื้อ (วัน)
  defaultLeadTimeDays: number; // ระยะเวลารอสินค้าจากผู้ขาย (Lead Time วัน)
  defaultMaxShelfLifeMonths: number; // อายุเก็บสูงสุดในคลัง (เดือน) เช่น 48 เดือน
  defaultShelfWarningMonths: number; // แจ้งเตือนก่อนหมดอายุเก็บ (เดือน) เช่น 6 เดือน
  defaultMaxServiceLifeMonths: number; // อายุใช้งานมาตรฐานบนรถ (เดือน) เช่น 24 เดือน
  defaultMaxServiceLifeHours: number; // อายุใช้งานมาตรฐานบนรถ (ชม.) เช่น 2000 ชม.
  updatedBy?: string;
  updatedAt: string;
}

export interface MhTireSkuPolicy {
  id: string; // SKU_<safeHash>
  policyScope: "sku";
  skuKey: string; // `${tireSize}|||${brand}`
  tireSize: string;
  brand: string;
  minStock?: number;
  reorderPoint?: number;
  maxStock?: number;
  reorderWindowDays?: number;
  warningBeforeDays?: number;
  leadTimeDays?: number;
  maxShelfLifeMonths?: number;
  maxServiceLifeMonths?: number;
  maxServiceLifeHours?: number;
  storageLocation?: string;
  preferredSupplier?: string;
  activeOrder?: MhTireActiveOrder | null;
  notes?: string;
  updatedBy?: string;
  updatedAt: string;
}

export type MhTireStockPolicyDoc = MhTireGlobalPolicy | MhTireSkuPolicy;

export const GLOBAL_TIRE_POLICY_DOC_ID = "GLOBAL_TIRE_POLICY" as const;

export const DEFAULT_TIRE_GLOBAL_POLICY: MhTireGlobalPolicy = {
  id: GLOBAL_TIRE_POLICY_DOC_ID,
  policyScope: "global",
  defaultMinStock: 2,
  defaultReorderPoint: 4,
  defaultMaxStock: 8,
  defaultReorderWindowDays: 90,
  defaultWarningBeforeDays: 14,
  defaultLeadTimeDays: 14,
  defaultMaxShelfLifeMonths: 48,
  defaultShelfWarningMonths: 6,
  defaultMaxServiceLifeMonths: 24,
  defaultMaxServiceLifeHours: 2000,
  updatedAt: "",
};

// ============================================================================
// 5. Preventive Maintenance Schedule (mh_pm_schedules) Types & Constants
// ============================================================================
export const MH_PM_CATEGORIES = [
  "PM 1 (ตรวจเช็คตามระยะพื้นฐาน)",
  "PM 2 (เปลี่ยนถ่ายน้ำมันเครื่อง/กรอง)",
  "PM ไฮดรอลิค / ระบบส่งกำลัง",
  "PM แบตเตอรี่ / ระบบไฟฟ้า",
  "PM ระบบเบรค / ช่วงล่าง",
  "PM ใหญ่ประจำปี (Major Overhaul)",
] as const;

export type MhPmCategory = (typeof MH_PM_CATEGORIES)[number] | string;

export type MhPm3dModelType = "diesel_tractor" | "ev_tractor" | "forklift" | "trailer";

export interface MhPm3dZoneSnapshot {
  zoneId: string;
  zoneLabel: string;
  status: "pending" | "ok" | "issue" | "replaced";
  cost?: number;
  notes?: string;
  photoCount?: number;
  itemsSummary?: string;
  linkedRepairNo?: string;
}

export interface MhPm3dSummary {
  totalZones: number;
  checkedZones: number;
  okCount: number;
  issueCount: number;
  replacedCount: number;
  zoneSnapshots: MhPm3dZoneSnapshot[];
}

export interface MhPmHistoryEntry {
  id: string;
  pmNo?: string;
  completedDate: string; // YYYY-MM-DD
  previousDueDate?: string; // YYYY-MM-DD
  nextDueDate?: string; // YYYY-MM-DD
  performedBy: string;
  operatingHours?: number;
  mileageKm?: number;
  cost?: number;
  notes?: string;
  recordedAt: string;
  pm3dModelType?: MhPm3dModelType;
  pm3dCoupledTrailer?: boolean;
  pm3dSummary?: MhPm3dSummary;
  linkedRepairNos?: string[];
}

export interface MhPmScheduleRecord {
  id: string;
  pmNo?: string;
  vehicleId: string;
  vehicleNumber?: string;
  vehicleType: string;
  vehicleDescription?: string;
  pmTitle: string;
  pmCategory: MhPmCategory;
  cycleDays?: number;
  cycleHours?: number;
  currentHours?: number;
  cycleMileageKm?: number;
  startMileageKm?: number;
  targetMileageKm?: number;
  currentMileageKm?: number;
  mileageDueDate?: string; // YYYY-MM-DD when mileage reached target
  lastPmDate: string; // YYYY-MM-DD
  nextPmDate?: string; // YYYY-MM-DD (optional when using mileage-only PM)
  warningDaysBefore: number;
  responsibleTech: string;
  checklistSummary?: string;
  estimatedCost?: number;
  scheduleStatus: "Active" | "Paused";
  notes?: string;
  history?: MhPmHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type MhPmMatrixCategory = "forklift" | "ev_tractor" | "diesel_tractor" | "sc_clamp";

export interface MhPmMatrixColumnDef {
  key: string;
  titleLine1: string;
  titleLine2: string;
}

export interface MhPmMatrixRowDef {
  id: string;
  label: string;
  section?: string;
}

export interface MhPmMatrixRecord {
  id: string;
  vehicleCategory: MhPmMatrixCategory;
  targetKey: string; // "TEMPLATE" or specific vehicleId e.g. "FL-01"
  vehicleId?: string;
  itemColumnTitle?: string;
  columns?: MhPmMatrixColumnDef[];
  rows?: MhPmMatrixRowDef[];
  checks: Record<string, string[]>; // itemId -> checked column keys (e.g. ["REPLACE", "INSPECT", "D", "250H"])
  status: "draft" | "submitted";
  notes?: string;
  updatedBy?: string;
  updatedAt: string;
  submittedAt?: string;
  submittedBy?: string;
}

// ============================================================================
// 6. Pre-Start Daily Inspection (mh_prestart_inspections) Types
// ============================================================================
export interface MhPreStartChecklistItem {
  id: string;
  categoryThai: string;
  categoryEnglish: string;
  status: "Pass" | "Fail" | "NA";
  remark?: string;
  imageUrl?: string;
  abnormalPhotoUrl?: string;
  isCustom?: boolean;
  sectionId?: string;
  sectionTitle?: string;
}

export interface MhPreStartInspectionRecord {
  id: string;
  vehicleId: string;
  vehicleDescription: string;
  operatorName: string;
  shift: string;
  operatingHours: number;
  mileageKm: number;
  items: MhPreStartChecklistItem[];
  overallResult: "Passed (พร้อมใช้งาน)" | "Grounded / Needs Repair (งดใช้ชั่วคราว)";
  inspectorSignature: string;
  inspectionDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt?: string;
  supervisorConfirmed?: boolean;
  supervisorConfirmedBy?: string;
  supervisorConfirmedById?: string;
  supervisorConfirmedAt?: string;
  supervisorComment?: string;
}

// ============================================================================
// 7. Tractor & Trailer Assigned Equipment Check (mh_equipment_checks) Types
// ============================================================================
export interface MhEquipmentCheckItem {
  id: string;
  targetType: "tractor" | "trailer";
  vehicleId: string;
  label: string;
  detail?: string;
  status: "Pass" | "Fail" | "NA";
  remark?: string;
}

export type MhEquipmentCheckStatus = "Pending" | "Passed" | "Defect";

export interface MhEquipmentCheckAssignmentRecord {
  id: string;
  checkDate: string; // YYYY-MM-DD
  shift: string; // กะเช้า | กะดึก
  team: string; // ทีม A | ทีม B | ทีม C
  assignedEmployeeId?: string;
  assignedEmployeeName: string;
  supervisorName: string;
  supervisorNote?: string;
  tractorId?: string;
  tractorDescription?: string;
  trailerIds: string[];
  trailerDescriptions?: string[];
  status: MhEquipmentCheckStatus;
  tractorMileageKm?: number;
  checkItems: MhEquipmentCheckItem[];
  inspectorNote?: string;
  checkedBy?: string;
  checkedAt?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// Helpers & Sanitizers
// ============================================================================
function sanitizeDocId(id: string): string {
  return String(id || "")
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
}

function stripUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (obj !== null && typeof obj === "object") {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value !== undefined) {
        cleaned[key] = stripUndefinedDeep(value);
      }
    }
    return cleaned as T;
  }
  return obj;
}

export function formatForkliftNowTimestamp(): {
  timestamp: string;
  dateYmd: string;
  timeHm: string;
  timeHms: string;
} {
  const now = new Date();
  const dateYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const timeHms = now.toTimeString().slice(0, 8);
  const timeHm = now.toTimeString().slice(0, 5);
  return {
    timestamp: `${dateYmd} ${timeHms}`,
    dateYmd,
    timeHm,
    timeHms,
  };
}

// ============================================================================
// Write/Read Circuit Breaker & Quota Guard for dbForklift
// ============================================================================
let forkliftQuotaExhaustedUntil = 0;
let forkliftReadQuotaExhaustedUntil = 0;
const FORKLIFT_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;

export const FORKLIFT_FIREBASE_UPGRADE_URL = getFirebaseConsoleDataUrl("fleet");

function isForkliftWritePaused(): boolean {
  return Date.now() < forkliftQuotaExhaustedUntil;
}

function markForkliftWriteExhausted(): void {
  forkliftQuotaExhaustedUntil = Date.now() + FORKLIFT_QUOTA_COOLDOWN_MS;
}

function markForkliftReadQuotaExhausted(): void {
  forkliftReadQuotaExhaustedUntil = Date.now() + FORKLIFT_QUOTA_COOLDOWN_MS;
}

export function isForkliftQuotaLimited(): boolean {
  return (
    Date.now() < forkliftReadQuotaExhaustedUntil ||
    Date.now() < forkliftQuotaExhaustedUntil
  );
}

registerMhBucketQuotaCallback(() => {
  markForkliftReadQuotaExhausted();
});

function checkAndMarkForkliftQuotaError(error: unknown): boolean {
  const errMsg = error instanceof Error ? error.message : String(error || "");
  const errCode = (error as { code?: string })?.code || "";
  const isQuota =
    errCode === "resource-exhausted" ||
    errMsg.includes("resource-exhausted") ||
    errMsg.includes("RESOURCE_EXHAUSTED") ||
    errMsg.includes("Quota limit exceeded") ||
    errMsg.includes("429");
  if (isQuota) {
    markForkliftReadQuotaExhausted();
  }
  return isQuota;
}

// ============================================================================
// In-Memory Session Cache (5-min TTL) + Persistent localStorage Cache
// Prevents redundant Firestore getDocs() reads and preserves data during quota limits
// ============================================================================
const MH_MEMORY_CACHE_TTL_MS = 15 * 60 * 1000;
interface MhCacheEntry<T = unknown> {
  data: T;
  fetchedAt: number;
}
const mhMemoryCache = new Map<string, MhCacheEntry>();

function getFreshMhCache<T>(collectionKey: string): T | null {
  const entry = mhMemoryCache.get(collectionKey);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > MH_MEMORY_CACHE_TTL_MS) {
    return null;
  }
  return entry.data as T;
}

function getAnyMhCache<T>(collectionKey: string): T | null {
  const entry = mhMemoryCache.get(collectionKey);
  return entry ? (entry.data as T) : null;
}

function setMhCache<T>(collectionKey: string, data: T): void {
  mhMemoryCache.set(collectionKey, { data, fetchedAt: Date.now() });
}

function getMhLocalStorageKey(collectionName: string): string {
  return `tmt_mh_local_cache_v1_${collectionName}`;
}

function loadMhCollectionLocalCache<T>(collectionName: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getMhLocalStorageKey(collectionName));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function saveMhCollectionLocalCache<T extends { id?: string }>(
  collectionName: string,
  records: T[],
  mergeWithExisting = false,
  maxItems = 2500
): void {
  if (typeof window === "undefined" || !Array.isArray(records) || records.length === 0) {
    return;
  }
  try {
    let toSave = records;
    if (mergeWithExisting) {
      const existing = loadMhCollectionLocalCache<T>(collectionName);
      if (existing.length > 0) {
        const mergedMap = new Map<string, T>();
        for (const item of existing) {
          if (item && item.id) mergedMap.set(item.id, item);
        }
        for (const item of records) {
          if (item && item.id) mergedMap.set(item.id, item);
        }
        toSave = Array.from(mergedMap.values());
      }
    }
    window.localStorage.setItem(
      getMhLocalStorageKey(collectionName),
      JSON.stringify(toSave.slice(0, maxItems))
    );
  } catch {
    // ignore storage quota errors
  }
}

function getMergedMhMemoryRecords<T extends { id?: string }>(
  collectionName: string
): T[] {
  const full = getAnyMhCache<T[]>(collectionName);
  const merged = new Map<string, T>();
  if (Array.isArray(full)) {
    for (const item of full) {
      if (item && item.id) merged.set(item.id, item);
    }
  }
  const prefix = `${collectionName}::`;
  for (const [key, entry] of mhMemoryCache.entries()) {
    if (key.startsWith(prefix) && Array.isArray(entry.data)) {
      for (const item of entry.data as T[]) {
        if (item && item.id) merged.set(item.id, item);
      }
    }
  }
  return Array.from(merged.values());
}

async function fetchMhCollectionFromIndexedDbCache<T>(
  collectionName: string,
  dateField: string,
  startDate?: string,
  endDate?: string,
  getDateYmd?: (item: T) => string
): Promise<T[]> {
  try {
    const scopedQuery = buildMhDateRangeQuery(
      collectionName,
      dateField,
      startDate,
      endDate
    );
    const snap = await withForkliftTimeout(
      getDocsFromCache(scopedQuery),
      2500,
      `getDocsFromCache(${collectionName})`
    );
    const items: T[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as T & { id?: string };
      if (data) {
        items.push(data.id ? data : ({ ...data, id: docSnap.id } as T));
      }
    });
    if (items.length > 0) return items;
  } catch {
    // fallback to full collection cache query below
  }

  if (startDate || endDate) {
    try {
      const fullSnap = await withForkliftTimeout(
        getDocsFromCache(collection(dbForklift, collectionName)),
        2500,
        `getDocsFromCache(${collectionName}:all)`
      );
      const allItems: T[] = [];
      fullSnap.forEach((docSnap) => {
        const data = docSnap.data() as T & { id?: string };
        if (data) {
          allItems.push(data.id ? data : ({ ...data, id: docSnap.id } as T));
        }
      });
      if (allItems.length > 0 && getDateYmd) {
        return filterItemsByDateRange(allItems, getDateYmd, startDate, endDate);
      }
      return allItems;
    } catch {
      return [];
    }
  }
  return [];
}

export interface MhDateRangeQueryOptions {
  startDate?: string; // YYYY-MM-DD (inclusive)
  endDate?: string; // YYYY-MM-DD (inclusive)
  forceRefresh?: boolean;
}

function normalizeMhFetchArgs(
  optionsOrForce?: boolean | MhDateRangeQueryOptions
): { startDate?: string; endDate?: string; forceRefresh: boolean } {
  if (typeof optionsOrForce === "boolean") {
    return { forceRefresh: optionsOrForce };
  }
  const startDate =
    optionsOrForce?.startDate && /^\d{4}-\d{2}-\d{2}/.test(optionsOrForce.startDate)
      ? optionsOrForce.startDate.slice(0, 10)
      : undefined;
  const endDate =
    optionsOrForce?.endDate && /^\d{4}-\d{2}-\d{2}/.test(optionsOrForce.endDate)
      ? optionsOrForce.endDate.slice(0, 10)
      : undefined;
  return {
    startDate,
    endDate,
    forceRefresh: Boolean(optionsOrForce?.forceRefresh),
  };
}

function getMhRangeCacheKey(
  collectionName: string,
  startDate?: string,
  endDate?: string
): string {
  if (!startDate && !endDate) return collectionName;
  return `${collectionName}::${startDate || "*"}..${endDate || "*"}`;
}

function buildMhDateRangeQuery(
  collectionName: string,
  dateField: string,
  startDate?: string,
  endDate?: string
) {
  const colRef = collection(dbForklift, collectionName);
  const constraints: QueryConstraint[] = [];
  if (startDate) {
    constraints.push(where(dateField, ">=", startDate));
  }
  if (endDate) {
    constraints.push(where(dateField, "<=", endDate));
  }
  return constraints.length > 0 ? query(colRef, ...constraints) : colRef;
}

function filterItemsByDateRange<T>(
  items: T[],
  getDateYmd: (item: T) => string,
  startDate?: string,
  endDate?: string
): T[] {
  if (!startDate && !endDate) return items;
  return items.filter((item) => {
    const ymd = getDateYmd(item);
    if (!ymd) return false;
    if (startDate && ymd < startDate) return false;
    if (endDate && ymd > endDate) return false;
    return true;
  });
}

export function invalidateForkliftMemoryCache(keyOrPath?: string): void {
  if (!keyOrPath) {
    mhMemoryCache.clear();
    return;
  }
  const rootCollection = keyOrPath.split("/")[0];
  mhMemoryCache.delete(keyOrPath);
  mhMemoryCache.delete(rootCollection);
  const prefix = `${rootCollection}::`;
  for (const cacheKey of Array.from(mhMemoryCache.keys())) {
    if (cacheKey.startsWith(prefix)) {
      mhMemoryCache.delete(cacheKey);
    }
  }
}

const FIRESTORE_FORKLIFT_REST_BASE = getFirestoreRestBase("fleet");

async function withForkliftTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function decodeForkliftRestValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] })?.values || [];
    return arr.map((item) => decodeForkliftRestValue(item));
  }
  if ("mapValue" in val) {
    const fields =
      (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeForkliftRestValue(v);
    }
    return out;
  }
  return undefined;
}

function encodeForkliftRestValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === "boolean") {
    return { booleanValue: val };
  }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { integerValue: "0" };
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === "string") {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    const values = val
      .filter((item) => item !== undefined)
      .map((item) => encodeForkliftRestValue(item));
    return values.length > 0 ? { arrayValue: { values } } : { arrayValue: {} };
  }
  if (typeof val === "object") {
    return {
      mapValue: {
        fields: encodeForkliftRestFields(val as Record<string, unknown>),
      },
    };
  }
  return { stringValue: String(val) };
}

function encodeForkliftRestFields(
  obj: Record<string, unknown>
): Record<string, Record<string, unknown>> {
  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeForkliftRestValue(v);
    }
  }
  return fields;
}

async function fetchForkliftCollectionViaRest<T>(
  collectionName: string,
  timeoutMs = 8000
): Promise<T[] | null> {
  if (isForkliftQuotaLimited()) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${FIRESTORE_FORKLIFT_REST_BASE}:runQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collectionName }],
        },
      }),
      signal: controller.signal,
    });
    if (res.status === 429) {
      markForkliftReadQuotaExhausted();
      return null;
    }
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, Record<string, unknown>> };
    }>;
    if (!Array.isArray(rows)) return null;
    const docs: T[] = [];
    for (const row of rows) {
      if (!row.document?.fields) continue;
      const docId = String(row.document.name || "").split("/").pop() || "";
      const decoded: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(row.document.fields)) {
        decoded[key] = decodeForkliftRestValue(val);
      }
      if (!decoded.id && docId) {
        decoded.id = docId;
      }
      docs.push(decoded as T);
    }
    return docs;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function upsertForkliftDocViaRest(
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>,
  timeoutMs = 8000
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${FIRESTORE_FORKLIFT_REST_BASE}/${encodeURIComponent(
      collectionName
    )}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: encodeForkliftRestFields(payload),
      }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function deleteForkliftDocViaRest(
  collectionName: string,
  docId: string,
  timeoutMs = 8000
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${FIRESTORE_FORKLIFT_REST_BASE}/${encodeURIComponent(
      collectionName
    )}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      method: "DELETE",
      signal: controller.signal,
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function runForkliftFirestoreWriteWithGuard(
  writeFn: () => Promise<void>,
  opType: OperationType,
  path: string,
  restFallback?: () => Promise<boolean>
): Promise<boolean> {
  if (isForkliftWritePaused()) {
    if (restFallback) {
      const restOk = await restFallback();
      if (restOk) {
        invalidateForkliftMemoryCache(path);
        return true;
      }
    }
    return false;
  }
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), 5000);
    });
    const result = await Promise.race([
      writeFn().then(() => "ok" as const),
      timeoutPromise,
    ]);
    if (timer) clearTimeout(timer);
    if (result === "timeout") {
      // Do NOT trip the 10-min quota breaker on a WebChannel stall; fall back to plain HTTPS REST
      if (restFallback) {
        const restOk = await restFallback();
        if (restOk) {
          invalidateForkliftMemoryCache(path);
          return true;
        }
      }
      return false;
    }
    invalidateForkliftMemoryCache(path);
    return true;
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    const isQuotaError =
      errMsg.includes("resource-exhausted") ||
      errMsg.includes("RESOURCE_EXHAUSTED") ||
      errMsg.includes("Quota limit exceeded");
    if (isQuotaError) {
      markForkliftWriteExhausted();
    } else if (restFallback) {
      const restOk = await restFallback();
      if (restOk) {
        invalidateForkliftMemoryCache(path);
        return true;
      }
    }
    try {
      handleFirestoreError(error, opType, path);
    } catch {
      // Surface failure via boolean return value instead of crashing caller UI
    }
    return false;
  }
}

// ============================================================================
// Isolated Listener Registry & Cloud Real-Time Mode Manager for Material Handling
// Prevents Read quota leaks when user switches away from Material Handling
// ============================================================================
// Default to On-Demand Fetch + Manual Refresh (v2) to preserve Firebase Free Tier Read Quota
const FORKLIFT_CLOUD_REALTIME_STORAGE_KEY = "tmt_wms_forklift_cloud_realtime_enabled_v2";
const activeForkliftFirestoreListeners = new Map<string, () => void>();
const forkliftRealtimeModeSubscribers = new Set<(enabled: boolean) => void>();

let forkliftCloudRealtimeEnabled: boolean = (() => {
  if (typeof window === "undefined") return false;
  try {
    const saved = window.localStorage.getItem(FORKLIFT_CLOUD_REALTIME_STORAGE_KEY);
    return saved === "true";
  } catch {
    return false;
  }
})();

function registerForkliftFirestoreListener(channelKey: string, unsubFn: () => void): () => void {
  const existing = activeForkliftFirestoreListeners.get(channelKey);
  if (existing) {
    try {
      existing();
    } catch {
      // ignore cleanup error
    }
    activeForkliftFirestoreListeners.delete(channelKey);
  }
  activeForkliftFirestoreListeners.set(channelKey, unsubFn);
  return () => {
    try {
      unsubFn();
    } catch {
      // ignore cleanup error
    }
    if (activeForkliftFirestoreListeners.get(channelKey) === unsubFn) {
      activeForkliftFirestoreListeners.delete(channelKey);
    }
  };
}

/**
 * Immediately clears all active Firestore listeners for Material Handling (Forklift).
 * Must be called when unmounting Material Handling components or switching to another menu.
 */
export function unsubscribeAllForkliftFirestoreListeners(): void {
  activeForkliftFirestoreListeners.forEach((unsub) => {
    try {
      unsub();
    } catch {
      // ignore cleanup error
    }
  });
  activeForkliftFirestoreListeners.clear();
}

/**
 * Alias for unsubscribeAllForkliftFirestoreListeners() to satisfy strict unsubscribe() contract
 */
export const unsubscribe = unsubscribeAllForkliftFirestoreListeners;

export function getActiveForkliftListenerCount(): number {
  return activeForkliftFirestoreListeners.size;
}

export function getForkliftCloudRealtimeEnabled(): boolean {
  return forkliftCloudRealtimeEnabled;
}

export function setForkliftCloudRealtimeEnabled(enabled: boolean): void {
  if (forkliftCloudRealtimeEnabled === enabled) return;
  forkliftCloudRealtimeEnabled = enabled;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        FORKLIFT_CLOUD_REALTIME_STORAGE_KEY,
        enabled ? "true" : "false"
      );
    } catch {
      // ignore storage error
    }
  }
  if (!enabled) {
    unsubscribeAllForkliftFirestoreListeners();
  }
  forkliftRealtimeModeSubscribers.forEach((cb) => {
    try {
      cb(enabled);
    } catch {
      // ignore callback error
    }
  });
}

export function subscribeForkliftCloudRealtimeMode(
  cb: (enabled: boolean) => void
): () => void {
  forkliftRealtimeModeSubscribers.add(cb);
  return () => {
    forkliftRealtimeModeSubscribers.delete(cb);
  };
}

// ============================================================================
// 1. mh_transfers (Transport Operations) CRUD & Subscription
// ============================================================================
function sanitizeMhTransferPayload(
  r: Partial<MhTransferRecord> & { id: string }
): MhTransferRecord {
  const { timestamp, dateYmd, timeHms } = formatForkliftNowTimestamp();
  const docId = sanitizeDocId(r.id || r.transferCode || `TRF-${Date.now()}`);

  const fullBundles =
    typeof r.fullBundles === "number" && !isNaN(r.fullBundles)
      ? Math.max(0, Math.floor(r.fullBundles))
      : undefined;
  const weightPerBundleKg =
    typeof r.weightPerBundleKg === "number" && !isNaN(r.weightPerBundleKg)
      ? Math.max(0, r.weightPerBundleKg)
      : undefined;
  const remainderWeightKg =
    typeof r.remainderWeightKg === "number" && !isNaN(r.remainderWeightKg)
      ? Math.max(0, r.remainderWeightKg)
      : undefined;
  const computedTotalKg =
    fullBundles !== undefined && weightPerBundleKg !== undefined
      ? fullBundles * weightPerBundleKg + (remainderWeightKg || 0)
      : typeof r.totalWeightKg === "number" && !isNaN(r.totalWeightKg)
      ? Math.max(0, r.totalWeightKg)
      : undefined;
  const computedTotalBundles =
    fullBundles !== undefined
      ? fullBundles + ((remainderWeightKg || 0) > 0 ? 1 : 0)
      : typeof r.totalBundles === "number" && !isNaN(r.totalBundles)
      ? Math.max(0, r.totalBundles)
      : undefined;

  const weightTon =
    typeof r.weightTon === "number" && !isNaN(r.weightTon) && r.weightTon > 0
      ? Math.max(0, r.weightTon)
      : computedTotalKg !== undefined
      ? Number((computedTotalKg / 1000).toFixed(3))
      : 0;

  const cleanSourceBatches = Array.isArray(r.sourceBatches)
    ? Array.from(
        new Set(
          r.sourceBatches
            .map((b) => String(b || "").trim().toUpperCase().slice(0, 32))
            .filter(Boolean)
        )
      ).slice(0, 200)
    : undefined;

  const cleanSourceOrigins = Array.isArray(r.sourceOrigins)
    ? Array.from(
        new Set(
          r.sourceOrigins
            .map((loc) => String(loc || "").trim().slice(0, 64))
            .filter(Boolean)
        )
      ).slice(0, 40)
    : undefined;

  return stripUndefinedDeep({
    id: docId,
    transferCode: String(r.transferCode || docId).trim().slice(0, 64),
    transferScope:
      r.transferScope === "RM" || r.rmProductType === "slit" || r.rmProductType === "coil"
        ? "RM"
        : r.transferScope === "FG"
        ? "FG"
        : undefined,
    rmProductType:
      r.rmProductType === "slit" || r.rmProductType === "coil" ? r.rmProductType : undefined,
    sourceOrderNo: r.sourceOrderNo ? String(r.sourceOrderNo).trim().slice(0, 64) : undefined,
    sourceOrderDocId: r.sourceOrderDocId
      ? String(r.sourceOrderDocId).trim().slice(0, 128)
      : undefined,
    sourceMachineId: r.sourceMachineId
      ? String(r.sourceMachineId).trim().toUpperCase().slice(0, 32)
      : undefined,
    sourceCollection:
      r.sourceCollection === "slit_picklists" || r.sourceCollection === "coil_staging"
        ? r.sourceCollection
        : undefined,
    sourceRoundNo:
      typeof r.sourceRoundNo === "number" && !isNaN(r.sourceRoundNo)
        ? Math.max(1, Math.floor(r.sourceRoundNo))
        : undefined,
    sourceBatches: cleanSourceBatches,
    sourceOrigins: cleanSourceOrigins,
    originFacility: String(r.originFacility || "-").trim().slice(0, 128),
    destinationFacility: String(r.destinationFacility || "-").trim().slice(0, 128),
    sku: String(r.sku || "-").trim().slice(0, 64),
    itemName: String(r.itemName || "-").trim().slice(0, 128),
    productCategory: String(r.productCategory || r.transferType || "งาน Stock").trim().slice(0, 64),
    transferType: r.transferType ? String(r.transferType).trim().slice(0, 64) : undefined,
    batchNumber: String(r.batchNumber || "-").trim().slice(0, 64),
    palletId: String(r.palletId || "-").trim().slice(0, 64),
    quantity:
      typeof r.quantity === "number" && !isNaN(r.quantity)
        ? Math.max(0, r.quantity)
        : computedTotalBundles ?? 1,
    unit: String(r.unit || "มัด").trim().slice(0, 32),
    weightTon,
    fullBundles,
    weightPerBundleKg,
    remainderWeightKg,
    totalBundles: computedTotalBundles,
    totalWeightKg: computedTotalKg,
    startTime: r.startTime ? String(r.startTime).trim().slice(0, 32) : timeHms,
    startTimeMs:
      typeof r.startTimeMs === "number" && !isNaN(r.startTimeMs) ? r.startTimeMs : undefined,
    endTime: r.endTime ? String(r.endTime).trim().slice(0, 32) : undefined,
    endTimeMs: typeof r.endTimeMs === "number" && !isNaN(r.endTimeMs) ? r.endTimeMs : undefined,
    durationSeconds:
      typeof r.durationSeconds === "number" && !isNaN(r.durationSeconds)
        ? Math.max(0, Math.round(r.durationSeconds))
        : undefined,
    durationMinutes:
      typeof r.durationMinutes === "number" && !isNaN(r.durationMinutes)
        ? Math.max(0, r.durationMinutes)
        : undefined,
    isSlaOverdue: typeof r.isSlaOverdue === "boolean" ? r.isSlaOverdue : undefined,
    tripIndex:
      typeof r.tripIndex === "number" && !isNaN(r.tripIndex) ? Math.max(1, r.tripIndex) : undefined,
    totalTrips:
      typeof r.totalTrips === "number" && !isNaN(r.totalTrips)
        ? Math.max(1, r.totalTrips)
        : undefined,
    batchGroupId: r.batchGroupId ? String(r.batchGroupId).trim().slice(0, 64) : undefined,
    recorderName: String(r.recorderName || r.driverName || "-").trim().slice(0, 128),
    workingDate: String(r.workingDate || dateYmd).trim().slice(0, 32),
    status:
      r.status === "Pending" ||
      r.status === "In Transit" ||
      r.status === "Completed" ||
      r.status === "Cancelled"
        ? r.status
        : "In Transit",
    priority:
      r.priority === "Urgent" || r.priority === "Express" ? r.priority : "Normal",
    vehicleNumber: String(r.vehicleNumber || "-").trim().slice(0, 64),
    trailerNumber: r.trailerNumber ? String(r.trailerNumber).trim().slice(0, 64) : undefined,
    driverName: String(r.driverName || "-").trim().slice(0, 128),
    workArea: r.workArea ? String(r.workArea).trim().slice(0, 128) : undefined,
    shift: r.shift ? String(r.shift).trim().slice(0, 64) : undefined,
    team: r.team ? String(r.team).trim().slice(0, 64) : undefined,
    transportCost:
      typeof r.transportCost === "number" && !isNaN(r.transportCost)
        ? Math.max(0, r.transportCost)
        : 0,
    notes: r.notes ? String(r.notes).trim().slice(0, 500) : undefined,
    delayReason:
      typeof r.delayReason === "string" ? r.delayReason.trim().slice(0, 500) : undefined,
    delayReasonUpdatedBy: r.delayReasonUpdatedBy
      ? String(r.delayReasonUpdatedBy).trim().slice(0, 128)
      : undefined,
    delayReasonUpdatedAt: r.delayReasonUpdatedAt
      ? String(r.delayReasonUpdatedAt).trim().slice(0, 64)
      : undefined,
    createdAt: String(r.createdAt || timestamp.slice(0, 16)).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhTransfers(items: MhTransferRecord[]): MhTransferRecord[] {
  return [...items].sort((a, b) => {
    const msA = typeof a.startTimeMs === "number" ? a.startTimeMs : 0;
    const msB = typeof b.startTimeMs === "number" ? b.startTimeMs : 0;
    if (msA !== msB) return msB - msA;
    const dtA = a.createdAt || a.workingDate || a.updatedAt || "";
    const dtB = b.createdAt || b.workingDate || b.updatedAt || "";
    if (dtA !== dtB) return dtB.localeCompare(dtA);
    return (b.updatedAt || "").localeCompare(a.updatedAt || "");
  });
}

export async function fetchMhTransfersOnce(
  optionsOrForce: boolean | MhDateRangeQueryOptions = false
): Promise<MhTransferRecord[]> {
  const { startDate, endDate, forceRefresh } = normalizeMhFetchArgs(optionsOrForce);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_TRANSFERS_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhTransferRecord) => (r.workingDate || r.createdAt || "").slice(0, 10);

  if (!forceRefresh) {
    const exactCached = getFreshMhCache<MhTransferRecord[]>(cacheKey);
    if (exactCached && exactCached.length > 0) {
      return sortMhTransfers(
        applyPendingBucketOverlay("transfers", exactCached, startDate, endDate)
      );
    }
    if (isScoped) {
      const fullCached = getFreshMhCache<MhTransferRecord[]>(MH_TRANSFERS_COLLECTION);
      if (fullCached && fullCached.length > 0) {
        return sortMhTransfers(
          applyPendingBucketOverlay(
            "transfers",
            filterItemsByDateRange(fullCached, getDateYmd, startDate, endDate),
            startDate,
            endDate
          )
        );
      }
    }
  }

  const recoverTransfersFallback = async (): Promise<MhTransferRecord[]> => {
    const [bucketCache, idbDocs] = await Promise.all([
      fetchMhDailyBuckets<MhTransferRecord>("transfers", {
        startDate,
        endDate,
        preferCacheOnly: true,
      }),
      fetchMhCollectionFromIndexedDbCache<MhTransferRecord>(
        MH_TRANSFERS_COLLECTION,
        "workingDate",
        startDate,
        endDate,
        getDateYmd
      ),
    ]);
    if (bucketCache.records.length > 0 || idbDocs.length > 0) {
      const mergedIdb = sortMhTransfers(
        mergeHybridBucketAndLegacyRecords(
          "transfers",
          idbDocs.filter((d) => Boolean(d && d.id)),
          bucketCache,
          startDate,
          endDate
        )
      );
      setMhCache(cacheKey, mergedIdb);
      saveMhCollectionLocalCache(MH_TRANSFERS_COLLECTION, mergedIdb, true);
      return mergedIdb;
    }
    const exactFallback = getAnyMhCache<MhTransferRecord[]>(cacheKey);
    if (exactFallback && exactFallback.length > 0) {
      return sortMhTransfers(
        applyPendingBucketOverlay("transfers", exactFallback, startDate, endDate)
      );
    }
    const mergedMem = getMergedMhMemoryRecords<MhTransferRecord>(MH_TRANSFERS_COLLECTION);
    if (mergedMem.length > 0) {
      return sortMhTransfers(
        applyPendingBucketOverlay(
          "transfers",
          filterItemsByDateRange(mergedMem, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    const localSaved = loadMhCollectionLocalCache<MhTransferRecord>(MH_TRANSFERS_COLLECTION);
    if (localSaved.length > 0) {
      return sortMhTransfers(
        applyPendingBucketOverlay(
          "transfers",
          filterItemsByDateRange(localSaved, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    return sortMhTransfers(applyPendingBucketOverlay("transfers", [], startDate, endDate));
  };

  if (isForkliftQuotaLimited() && !forceRefresh) {
    return recoverTransfersFallback();
  }

  try {
    const skipLegacy = isRangeMarkedMigratedForDomain("transfers", startDate, endDate);
    const bucketPromise = fetchMhDailyBuckets<MhTransferRecord>("transfers", {
      startDate,
      endDate,
    });
    const legacyPromise = skipLegacy
      ? Promise.resolve<MhTransferRecord[]>([])
      : (async () => {
          const targetQuery = buildMhDateRangeQuery(
            MH_TRANSFERS_COLLECTION,
            "workingDate",
            startDate,
            endDate
          );
          const snap = await withForkliftTimeout(
            getDocs(targetQuery),
            12000,
            "getDocs(mh_transfers)"
          );
          const records: MhTransferRecord[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as MhTransferRecord;
            if (data && (data.id || docSnap.id)) {
              records.push(data.id ? data : { ...data, id: docSnap.id });
            }
          });
          return records;
        })();

    const [bucketRes, legacyRes] = await Promise.allSettled([bucketPromise, legacyPromise]);
    const bucketData =
      bucketRes.status === "fulfilled"
        ? bucketRes.value
        : { records: [], deletedIds: {}, bucketDocCount: 0, fromCache: true };
    let legacyRecords: MhTransferRecord[] = [];
    if (legacyRes.status === "fulfilled") {
      legacyRecords = legacyRes.value;
    } else {
      checkAndMarkForkliftQuotaError(legacyRes.reason);
      try {
        handleFirestoreError(legacyRes.reason, OperationType.LIST, MH_TRANSFERS_COLLECTION);
      } catch {
        // Continue with bucket + local fallback
      }
      legacyRecords = await fetchMhCollectionFromIndexedDbCache<MhTransferRecord>(
        MH_TRANSFERS_COLLECTION,
        "workingDate",
        startDate,
        endDate,
        getDateYmd
      );
    }

    const sorted = sortMhTransfers(
      mergeHybridBucketAndLegacyRecords(
        "transfers",
        legacyRecords,
        bucketData,
        startDate,
        endDate
      )
    );
    if (sorted.length > 0) {
      setMhCache(cacheKey, sorted);
      saveMhCollectionLocalCache(MH_TRANSFERS_COLLECTION, sorted, isScoped);
      return sorted;
    }
    if (bucketData.fromCache) {
      const fallback = await recoverTransfersFallback();
      if (fallback.length > 0) return fallback;
    }
    setMhCache(cacheKey, sorted);
    return sorted;
  } catch (error) {
    checkAndMarkForkliftQuotaError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, MH_TRANSFERS_COLLECTION);
    } catch {
      // Fallback to cached records
    }
    return recoverTransfersFallback();
  }
}

export function subscribeToMhTransfers(
  onData: (records: MhTransferRecord[]) => void,
  onError?: (error: unknown) => void,
  options?: MhDateRangeQueryOptions
): () => void {
  const channelKey = "mh_transfers_listener";
  const { startDate, endDate } = normalizeMhFetchArgs(options);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_TRANSFERS_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhTransferRecord) => (r.workingDate || r.createdAt || "").slice(0, 10);

  if (!forkliftCloudRealtimeEnabled) {
    fetchMhTransfersOnce({ startDate, endDate, forceRefresh: false })
      .then(onData)
      .catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhTransferRecord[]>(cacheKey);
  if (warm && warm.length > 0) {
    onData(sortMhTransfers(applyPendingBucketOverlay("transfers", warm, startDate, endDate)));
  } else {
    const mergedWarm = getMergedMhMemoryRecords<MhTransferRecord>(MH_TRANSFERS_COLLECTION);
    const baseWarm =
      mergedWarm.length > 0
        ? mergedWarm
        : loadMhCollectionLocalCache<MhTransferRecord>(MH_TRANSFERS_COLLECTION);
    if (baseWarm.length > 0) {
      onData(
        sortMhTransfers(
          applyPendingBucketOverlay(
            "transfers",
            filterItemsByDateRange(baseWarm, getDateYmd, startDate, endDate),
            startDate,
            endDate
          )
        )
      );
    }
  }

  let legacySnapshot: MhTransferRecord[] = [];
  if (!isRangeMarkedMigratedForDomain("transfers", startDate, endDate)) {
    const legacyQuery = buildMhDateRangeQuery(
      MH_TRANSFERS_COLLECTION,
      "workingDate",
      startDate,
      endDate
    );
    void getDocs(legacyQuery)
      .then((snap) => {
        const rows: MhTransferRecord[] = [];
        snap.forEach((d) => {
          const data = d.data() as MhTransferRecord;
          if (data && (data.id || d.id)) rows.push(data.id ? data : { ...data, id: d.id });
        });
        legacySnapshot = rows;
      })
      .catch(() => {
        // non-blocking
      });
  }

  const lowerBound = startDate ? `transfers_${startDate}_` : "transfers_";
  const upperBound = endDate ? `transfers_${endDate}_\uf8ff` : "transfers_\uf8ff";
  const bucketQuery = query(
    collection(dbForklift, MH_DAILY_BUCKETS_COLLECTION),
    where("id", ">=", lowerBound),
    where("id", "<=", upperBound)
  );
  const unsub = onSnapshot(
    bucketQuery,
    (snapshot) => {
      const bucketRecords: MhTransferRecord[] = [];
      const deletedIds: Record<string, string> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as {
          domain?: string;
          items?: Record<string, MhTransferRecord>;
          deletedIds?: Record<string, string>;
        };
        if (!data || data.domain !== "transfers") return;
        if (data.deletedIds) Object.assign(deletedIds, data.deletedIds);
        if (data.items) {
          for (const [recId, rec] of Object.entries(data.items)) {
            if (rec) bucketRecords.push(rec.id ? rec : { ...rec, id: recId });
          }
        }
      });
      const sorted = sortMhTransfers(
        mergeHybridBucketAndLegacyRecords(
          "transfers",
          legacySnapshot,
          {
            records: bucketRecords,
            deletedIds,
            bucketDocCount: snapshot.size,
            fromCache: snapshot.metadata.fromCache,
          },
          startDate,
          endDate
        )
      );
      setMhCache(cacheKey, sorted);
      if (sorted.length > 0) {
        saveMhCollectionLocalCache(MH_TRANSFERS_COLLECTION, sorted, isScoped);
      }
      onData(sorted);
    },
    (error) => {
      checkAndMarkForkliftQuotaError(error);
      handleFirestoreError(error, OperationType.LIST, MH_DAILY_BUCKETS_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhTransferToCloud(record: MhTransferRecord): Promise<boolean> {
  const payload = sanitizeMhTransferPayload(record);
  const dateYmd = normalizeBucketDateYmd(payload.workingDate || payload.createdAt);
  saveMhCollectionLocalCache(MH_TRANSFERS_COLLECTION, [payload], true);
  enqueueMhBucketUpsert("transfers", dateYmd, payload);
  invalidateForkliftMemoryCache(MH_TRANSFERS_COLLECTION);
  return true;
}

export async function saveMhTransfersBatchToCloud(
  records: MhTransferRecord[]
): Promise<boolean> {
  if (records.length === 0) return true;
  if (records.length === 1) return saveMhTransferToCloud(records[0]);
  const payloads = records.map((rec) => sanitizeMhTransferPayload(rec));
  saveMhCollectionLocalCache(MH_TRANSFERS_COLLECTION, payloads, true);
  enqueueMhBucketUpsertsBatch(
    "transfers",
    payloads.map((p) => ({
      dateYmd: normalizeBucketDateYmd(p.workingDate || p.createdAt),
      record: p,
    }))
  );
  invalidateForkliftMemoryCache(MH_TRANSFERS_COLLECTION);
  return true;
}

export async function deleteMhTransferFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const localSaved = loadMhCollectionLocalCache<MhTransferRecord>(MH_TRANSFERS_COLLECTION);
  const targetRec =
    localSaved.find((r) => r.id === cleanId) ||
    getMergedMhMemoryRecords<MhTransferRecord>(MH_TRANSFERS_COLLECTION).find(
      (r) => r.id === cleanId
    );
  const fallbackDate = normalizeBucketDateYmd(
    targetRec?.workingDate || targetRec?.createdAt
  );
  if (localSaved.length > 0) {
    saveMhCollectionLocalCache(
      MH_TRANSFERS_COLLECTION,
      localSaved.filter((r) => r.id !== cleanId),
      false
    );
  }
  enqueueMhBucketDelete("transfers", cleanId, fallbackDate);
  invalidateForkliftMemoryCache(MH_TRANSFERS_COLLECTION);
  return true;
}

// ============================================================================
// 1A. Automated RM Pick List -> Material Handling Transfer Sync
// ============================================================================
export interface RmPickListDispatchItemInput {
  batch: string;
  weightKg: number;
  originLocation?: string;
}

export interface RmPickListDispatchInput {
  rmProductType: MhRmProductType;
  sourceCollection: "slit_picklists" | "coil_staging";
  sourceOrderNo: string;
  sourceOrderDocId?: string;
  machineId: string;
  recorderName?: string;
  items: RmPickListDispatchItemInput[];
}

function formatAggregatedOriginLocations(
  origins: string[],
  rmProductType: MhRmProductType
): string {
  const valid = Array.from(
    new Set(
      origins
        .map((loc) => String(loc || "").trim())
        .filter(
          (loc) =>
            loc.length > 0 &&
            loc !== "-" &&
            loc !== "ไม่ระบุ" &&
            !loc.includes("รอสแกน")
        )
    )
  );
  if (valid.length === 0) {
    return rmProductType === "coil" ? "คลังเหล็กม้วน RM" : "คลังเหล็กสลิต";
  }
  if (valid.length <= 3) {
    return valid.join(", ");
  }
  return `${valid.slice(0, 3).join(", ")} (+${valid.length - 3})`;
}

// Serialize concurrent RM upserts per order so rapid consecutive barcode scans never race
const rmUpsertQueueByOrder = new Map<string, Promise<MhTransferRecord | null>>();

export function upsertRmTransferFromPickListScan(
  input: RmPickListDispatchInput
): Promise<MhTransferRecord | null> {
  const cleanOrderNo = String(input.sourceOrderNo || "").trim().toUpperCase();
  const queueKey = `${input.sourceCollection}::${cleanOrderNo}`;
  const prevPromise = rmUpsertQueueByOrder.get(queueKey) || Promise.resolve(null);

  const nextPromise = prevPromise
    .catch(() => null)
    .then(() => runUpsertRmTransferFromPickListScan(input));

  rmUpsertQueueByOrder.set(queueKey, nextPromise);
  return nextPromise;
}

async function runUpsertRmTransferFromPickListScan(
  input: RmPickListDispatchInput
): Promise<MhTransferRecord | null> {
  const cleanOrderNo = String(input.sourceOrderNo || "").trim().toUpperCase();
  if (!cleanOrderNo) return null;

  const incomingUnique = new Map<string, RmPickListDispatchItemInput>();
  for (const itm of input.items || []) {
    const cleanBatch = String(itm.batch || "").trim().toUpperCase();
    if (!cleanBatch) continue;
    if (!incomingUnique.has(cleanBatch)) {
      incomingUnique.set(cleanBatch, {
        batch: cleanBatch,
        weightKg: Math.max(0, Number(itm.weightKg) || 0),
        originLocation: String(itm.originLocation || "").trim(),
      });
    }
  }
  if (incomingUnique.size === 0) return null;

  const existingTransfers = await fetchMhTransfersOnce();
  const matchingOrderTransfers = existingTransfers.filter(
    (tr) =>
      isRmTransferRecord(tr) &&
      tr.sourceCollection === input.sourceCollection &&
      String(tr.sourceOrderNo || "").trim().toUpperCase() === cleanOrderNo &&
      tr.status !== "Cancelled"
  );

  // Check if there is an active ("In Transit" / "Pending") round for this order
  const activeRound = matchingOrderTransfers.find(
    (tr) => tr.status === "In Transit" || tr.status === "Pending"
  );

  const now = new Date();
  const nowMs = now.getTime();
  const { timestamp, dateYmd, timeHms } = formatForkliftNowTimestamp();
  const destinationFacility = resolveMachineFacDestination(
    input.machineId,
    input.rmProductType
  );
  const itemName =
    input.rmProductType === "coil" ? "เหล็กม้วนคอล์ย" : "เหล็กม้วนสลิต";
  const transferType =
    input.rmProductType === "coil"
      ? "เหล็กม้วนคอล์ย (RM)"
      : "เหล็กม้วนสลิต (RM)";

  if (activeRound) {
    const existingBatches = new Set(
      (activeRound.sourceBatches || []).map((b) => String(b).trim().toUpperCase())
    );
    const newlyAddedItems: RmPickListDispatchItemInput[] = [];
    incomingUnique.forEach((itm, bKey) => {
      if (!existingBatches.has(bKey)) {
        newlyAddedItems.push(itm);
        existingBatches.add(bKey);
      }
    });

    if (newlyAddedItems.length === 0) {
      return activeRound;
    }

    const addedWeightKg = newlyAddedItems.reduce((sum, i) => sum + i.weightKg, 0);
    const prevWeightKg =
      typeof activeRound.totalWeightKg === "number" && !isNaN(activeRound.totalWeightKg)
        ? activeRound.totalWeightKg
        : Math.round((activeRound.weightTon || 0) * 1000);
    const nextTotalWeightKg = Math.round((prevWeightKg + addedWeightKg) * 100) / 100;
    const nextBatches = Array.from(existingBatches);
    const nextOrigins = Array.from(
      new Set([
        ...(activeRound.sourceOrigins || []),
        ...newlyAddedItems
          .map((i) => String(i.originLocation || "").trim())
          .filter(
            (loc) =>
              loc.length > 0 &&
              loc !== "-" &&
              loc !== "ไม่ระบุ" &&
              !loc.includes("รอสแกน")
          ),
      ])
    );

    const updatedRecord: MhTransferRecord = {
      ...activeRound,
      transferScope: "RM",
      rmProductType: input.rmProductType,
      sourceOrderNo: cleanOrderNo,
      sourceOrderDocId:
        activeRound.sourceOrderDocId || input.sourceOrderDocId || undefined,
      sourceMachineId: String(input.machineId || activeRound.sourceMachineId || "")
        .trim()
        .toUpperCase(),
      sourceCollection: input.sourceCollection,
      sourceBatches: nextBatches,
      sourceOrigins: nextOrigins,
      originFacility: formatAggregatedOriginLocations(
        nextOrigins,
        input.rmProductType
      ),
      destinationFacility,
      quantity: nextBatches.length,
      totalBundles: nextBatches.length,
      totalWeightKg: nextTotalWeightKg,
      weightTon: Number((nextTotalWeightKg / 1000).toFixed(3)),
      updatedAt: timestamp,
    };

    await saveMhTransferToCloud(updatedRecord);
    return updatedRecord;
  }

  // Otherwise start a fresh round (Round 1, or Round N+1 if earlier round already Completed)
  const maxRoundNo = matchingOrderTransfers.reduce(
    (max, tr) => Math.max(max, tr.sourceRoundNo || 1),
    0
  );
  const nextRoundNo = maxRoundNo + 1;
  const newItemsArr = Array.from(incomingUnique.values());
  const totalWeightKg =
    Math.round(newItemsArr.reduce((sum, i) => sum + i.weightKg, 0) * 100) / 100;
  const sourceBatches = newItemsArr.map((i) => i.batch);
  const sourceOrigins = Array.from(
    new Set(
      newItemsArr
        .map((i) => String(i.originLocation || "").trim())
        .filter(
          (loc) =>
            loc.length > 0 &&
            loc !== "-" &&
            loc !== "ไม่ระบุ" &&
            !loc.includes("รอสแกน")
        )
    )
  );
  const originFacility = formatAggregatedOriginLocations(
    sourceOrigins,
    input.rmProductType
  );
  const safeOrderSuffix = cleanOrderNo.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 48);
  const docId = sanitizeDocId(
    `RM_${input.rmProductType.toUpperCase()}_${safeOrderSuffix}_R${nextRoundNo}_${nowMs
      .toString(36)
      .slice(-4)
      .toUpperCase()}`
  );
  const transferCode = (
    nextRoundNo > 1 ? `RM-${cleanOrderNo}-R${nextRoundNo}` : `RM-${cleanOrderNo}`
  ).slice(0, 64);

  const newRecord: MhTransferRecord = {
    id: docId,
    transferCode,
    transferScope: "RM",
    rmProductType: input.rmProductType,
    sourceOrderNo: cleanOrderNo,
    sourceOrderDocId: input.sourceOrderDocId,
    sourceMachineId: String(input.machineId || "").trim().toUpperCase(),
    sourceCollection: input.sourceCollection,
    sourceRoundNo: nextRoundNo,
    sourceBatches,
    sourceOrigins,
    originFacility,
    destinationFacility,
    sku: String(input.machineId || "-").trim().toUpperCase(),
    itemName,
    productCategory: "ย้ายงาน RM",
    transferType,
    batchNumber: cleanOrderNo,
    palletId: `R${nextRoundNo}`,
    quantity: sourceBatches.length,
    totalBundles: sourceBatches.length,
    unit: input.rmProductType === "coil" ? "ม้วน" : "แถบ",
    totalWeightKg,
    weightTon: Number((totalWeightKg / 1000).toFixed(3)),
    startTime: timeHms,
    startTimeMs: nowMs,
    recorderName: String(input.recorderName || "ระบบเตรียมเบิก").trim().slice(0, 128),
    workingDate: dateYmd,
    status: "In Transit",
    priority: "Normal",
    vehicleNumber: "-",
    driverName: "รอคนขับยืนยัน",
    notes: `เชื่อมอัตโนมัติจากหน้าเตรียมเบิก ${itemName} · ใบสั่ง ${cleanOrderNo}${
      nextRoundNo > 1 ? ` (รอบที่ ${nextRoundNo})` : ""
    }`,
    createdAt: `${dateYmd} ${timeHms.slice(0, 5)}`,
    updatedAt: timestamp,
  };

  await saveMhTransferToCloud(newRecord);
  return newRecord;
}

// ============================================================================
// 2. mh_maintenance (Fix & Flush / Maintenance) CRUD & Subscription
// ============================================================================
export function generateNextRepairRequestNo(
  existingRecords: MhMaintenanceRecord[],
  targetDate: Date = new Date()
): string {
  const year = targetDate.getFullYear();
  const month = String(targetDate.getMonth() + 1).padStart(2, "0");
  const prefix = `TMT-${year}-${month}-`;
  let maxSeq = 0;

  for (const rec of existingRecords) {
    const code = String(rec.workOrderNo || rec.id || "").trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const tail = code.slice(prefix.length);
      const parsed = parseInt(tail, 10);
      if (!isNaN(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  let nextSeq = maxSeq + 1;
  let candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;
  const existingSet = new Set(
    existingRecords.map((r) => String(r.workOrderNo || r.id || "").trim().toUpperCase())
  );
  while (existingSet.has(candidate)) {
    nextSeq += 1;
    candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;
  }
  return candidate;
}

export function inferMhWorkflowStage(r: MhMaintenanceRecord): MhWorkflowStage {
  if (
    r.workflowStage === "Submitted" ||
    r.workflowStage === "SupervisorChecked" ||
    r.workflowStage === "ManagerApproved" ||
    r.workflowStage === "InRepair" ||
    r.workflowStage === "Rejected" ||
    r.workflowStage === "Completed"
  ) {
    return r.workflowStage;
  }
  if (r.managerStatus === "Rejected") return "Rejected";
  if (r.status === "Completed") return "Completed";
  if (r.managerStatus === "Approved") return "ManagerApproved";
  if (r.supervisorStatus === "Checked") return "SupervisorChecked";
  if (r.supervisorStatus === "Pending" || r.supervisorStatus === "Returned") return "Submitted";
  // Legacy records created before 3-stage workflow
  return "SupervisorChecked";
}

function sanitizeMhMaintenancePayload(r: MhMaintenanceRecord): MhMaintenanceRecord {
  const { timestamp, dateYmd } = formatForkliftNowTimestamp();
  const docId = sanitizeDocId(r.id || r.workOrderNo || `TMT-${Date.now()}`);
  const safeParts: MhSparePartItem[] = Array.isArray(r.spareParts)
    ? r.spareParts.slice(0, 100).map((sp, idx) => ({
        id: String(sp.id || `SP-${idx + 1}`).slice(0, 64),
        partCode: String(sp.partCode || "-").trim().slice(0, 64),
        partName: String(sp.partName || "-").trim().slice(0, 128),
        qty: typeof sp.qty === "number" && !isNaN(sp.qty) ? Math.max(0, sp.qty) : 1,
        unit: String(sp.unit || "ชิ้น").trim().slice(0, 32),
        unitCost: typeof sp.unitCost === "number" && !isNaN(sp.unitCost) ? Math.max(0, sp.unitCost) : 0,
      }))
    : [];

  const computedPartsFromRows = safeParts.reduce(
    (sum, sp) => sum + (Number(sp.qty) || 0) * (Number(sp.unitCost) || 0),
    0
  );
  const partsCost =
    typeof r.partsCost === "number" && !isNaN(r.partsCost)
      ? Math.max(0, r.partsCost)
      : computedPartsFromRows;
  const laborCost =
    typeof r.laborCost === "number" && !isNaN(r.laborCost)
      ? Math.max(0, r.laborCost)
      : 0;
  const estimatedCost =
    typeof r.estimatedCost === "number" && !isNaN(r.estimatedCost) && r.estimatedCost > 0
      ? Math.max(0, r.estimatedCost)
      : partsCost + laborCost;

  const safeFeedback: MhFeedbackComment[] = Array.isArray(r.feedbackThread)
    ? r.feedbackThread.map((fb, idx) =>
        stripUndefinedDeep({
          id: String(fb.id || `FB-${idx + 1}`).slice(0, 64),
          author: String(fb.author || "-").trim().slice(0, 128),
          role:
            fb.role === "Manager" ||
            fb.role === "Supervisor" ||
            fb.role === "Requester"
              ? fb.role
              : "Technician",
          timestamp: String(fb.timestamp || timestamp).slice(0, 64),
          queryType: fb.queryType ? String(fb.queryType).slice(0, 128) : undefined,
          message: String(fb.message || "").trim().slice(0, 500),
        })
      )
    : [];

  const safePhotos: MhRepairPhotoItem[] = [];
  let accumulatedPhotoBytes = 0;
  const MAX_TOTAL_PHOTO_BYTES = 720 * 1024;
  if (Array.isArray(r.photos)) {
    for (let i = 0; i < Math.min(9, r.photos.length); i++) {
      const ph = r.photos[i];
      if (!ph || typeof ph.dataUrl !== "string") continue;
      if (!ph.dataUrl.startsWith("data:image/")) continue;
      if (ph.dataUrl.length > 340000) continue;
      if (accumulatedPhotoBytes + ph.dataUrl.length > MAX_TOTAL_PHOTO_BYTES) break;
      accumulatedPhotoBytes += ph.dataUrl.length;
      safePhotos.push(
        stripUndefinedDeep({
          id: String(ph.id || `PH-${i + 1}`).slice(0, 64),
          name: String(ph.name || `photo_${i + 1}.jpg`).slice(0, 128),
          dataUrl: ph.dataUrl,
          sizeBytes:
            typeof ph.sizeBytes === "number" && !isNaN(ph.sizeBytes)
              ? ph.sizeBytes
              : ph.dataUrl.length,
          uploadedAt: ph.uploadedAt ? String(ph.uploadedAt).slice(0, 64) : timestamp,
        })
      );
    }
  }

  const workflowStage = inferMhWorkflowStage(r);
  const supervisorStatus: MhSupervisorStatus =
    r.supervisorStatus === "Checked" ||
    r.supervisorStatus === "Returned" ||
    r.supervisorStatus === "Pending"
      ? r.supervisorStatus
      : workflowStage === "Submitted"
      ? "Pending"
      : "Checked";

  return stripUndefinedDeep({
    id: docId,
    workOrderNo: String(r.workOrderNo || docId).trim().slice(0, 64),
    requesterName: r.requesterName
      ? String(r.requesterName).trim().slice(0, 128)
      : r.technicianName
      ? String(r.technicianName).trim().slice(0, 128)
      : "-",
    vehicleId: String(r.vehicleId || "").trim().slice(0, 64),
    vehicleNumber: String(r.vehicleNumber || r.vehicleId || "").trim().slice(0, 64),
    vehicleType: String(
      resolveVehicleType({
        vehicleId: r.vehicleId,
        number: r.vehicleNumber,
        vehicleDescription: r.vehicleDescription,
        vehicleType: r.vehicleType || "Forklift",
      })
    ).slice(0, 64),
    vehicleDescription: String(r.vehicleDescription || "-").trim().slice(0, 256),
    repairType: String(r.repairType || "ซ่อมทั่วไป (MN)").trim().slice(0, 128),
    repairDescription: String(r.repairDescription || "-").trim().slice(0, 1000),
    workflowStage,
    status:
      r.status === "Pending Inspection" ||
      r.status === "In Workshop" ||
      r.status === "Testing" ||
      r.status === "Approved" ||
      r.status === "Completed"
        ? r.status
        : "Pending Inspection",
    workingDate: String(r.workingDate || dateYmd).trim().slice(0, 32),
    spareParts: safeParts,
    partsCost,
    laborCost,
    estimatedCost,
    actualCost:
      typeof r.actualCost === "number" && !isNaN(r.actualCost)
        ? Math.max(0, r.actualCost)
        : undefined,
    technicianName: String(r.technicianName || "-").trim().slice(0, 128),
    vendorName: r.vendorName ? String(r.vendorName).trim().slice(0, 128) : undefined,
    workshopBay: String(r.workshopBay || "-").trim().slice(0, 128),
    operatingHours:
      typeof r.operatingHours === "number" && !isNaN(r.operatingHours)
        ? Math.max(0, r.operatingHours)
        : 0,
    createdAt: String(r.createdAt || timestamp.slice(0, 16)).slice(0, 64),
    completedAt: r.completedAt ? String(r.completedAt).slice(0, 64) : undefined,
    supervisorStatus,
    supervisorName: r.supervisorName ? String(r.supervisorName).trim().slice(0, 128) : undefined,
    supervisorCheckedAt: r.supervisorCheckedAt
      ? String(r.supervisorCheckedAt).slice(0, 64)
      : undefined,
    supervisorNotes: r.supervisorNotes
      ? String(r.supervisorNotes).trim().slice(0, 1000)
      : undefined,
    managerStatus: r.managerStatus || "Pending Manager Approval",
    managerName: r.managerName ? String(r.managerName).trim().slice(0, 128) : undefined,
    managerApprovedAt: r.managerApprovedAt ? String(r.managerApprovedAt).slice(0, 64) : undefined,
    managerDecisionNote: r.managerDecisionNote
      ? String(r.managerDecisionNote).trim().slice(0, 1000)
      : undefined,
    progressStatus: r.progressStatus || "Awaiting Approval",
    photos: safePhotos,
    feedbackThread: safeFeedback,
    notes: r.notes ? String(r.notes).trim().slice(0, 1000) : undefined,
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhMaintenance(items: MhMaintenanceRecord[]): MhMaintenanceRecord[] {
  return [...items].sort((a, b) => {
    const dtA = a.createdAt || a.updatedAt || "";
    const dtB = b.createdAt || b.updatedAt || "";
    if (dtA !== dtB) return dtB.localeCompare(dtA);
    return (b.workOrderNo || "").localeCompare(a.workOrderNo || "");
  });
}

function normalizeMhMaintenanceRecord(data: MhMaintenanceRecord): MhMaintenanceRecord {
  const spareParts = Array.isArray(data.spareParts) ? data.spareParts : [];
  const photos = Array.isArray(data.photos) ? data.photos : [];
  const feedbackThread = Array.isArray(data.feedbackThread) ? data.feedbackThread : [];
  const workflowStage = inferMhWorkflowStage(data);
  return {
    ...data,
    spareParts,
    photos,
    feedbackThread,
    workflowStage,
    requesterName: data.requesterName || data.technicianName || "-",
    partsCost:
      typeof data.partsCost === "number"
        ? data.partsCost
        : spareParts.reduce((s, sp) => s + (Number(sp.qty) || 0) * (Number(sp.unitCost) || 0), 0),
    laborCost: typeof data.laborCost === "number" ? data.laborCost : 0,
    supervisorStatus:
      data.supervisorStatus ||
      (workflowStage === "Submitted" ? "Pending" : "Checked"),
  };
}

export async function fetchMhMaintenanceOnce(
  optionsOrForce: boolean | MhDateRangeQueryOptions = false
): Promise<MhMaintenanceRecord[]> {
  const { startDate, endDate, forceRefresh } = normalizeMhFetchArgs(optionsOrForce);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_MAINTENANCE_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhMaintenanceRecord) => (r.workingDate || r.createdAt || "").slice(0, 10);

  if (!forceRefresh) {
    const exactCached = getFreshMhCache<MhMaintenanceRecord[]>(cacheKey);
    if (exactCached && exactCached.length > 0) return exactCached;
    if (isScoped) {
      const fullCached = getFreshMhCache<MhMaintenanceRecord[]>(MH_MAINTENANCE_COLLECTION);
      if (fullCached && fullCached.length > 0) {
        return filterItemsByDateRange(fullCached, getDateYmd, startDate, endDate);
      }
    }
  }

  const recoverMaintenanceFallback = async (): Promise<MhMaintenanceRecord[]> => {
    const idbDocs = await fetchMhCollectionFromIndexedDbCache<MhMaintenanceRecord>(
      MH_MAINTENANCE_COLLECTION,
      "workingDate",
      startDate,
      endDate,
      getDateYmd
    );
    if (idbDocs.length > 0) {
      const sortedIdb = sortMhMaintenance(
        idbDocs.filter((d) => Boolean(d && d.id)).map(normalizeMhMaintenanceRecord)
      );
      setMhCache(cacheKey, sortedIdb);
      saveMhCollectionLocalCache(MH_MAINTENANCE_COLLECTION, sortedIdb, true);
      return sortedIdb;
    }
    const exactFallback = getAnyMhCache<MhMaintenanceRecord[]>(cacheKey);
    if (exactFallback && exactFallback.length > 0) return exactFallback;
    const mergedMem = getMergedMhMemoryRecords<MhMaintenanceRecord>(MH_MAINTENANCE_COLLECTION);
    if (mergedMem.length > 0) {
      return sortMhMaintenance(filterItemsByDateRange(mergedMem, getDateYmd, startDate, endDate));
    }
    const localSaved = loadMhCollectionLocalCache<MhMaintenanceRecord>(MH_MAINTENANCE_COLLECTION);
    if (localSaved.length > 0) {
      return sortMhMaintenance(filterItemsByDateRange(localSaved, getDateYmd, startDate, endDate));
    }
    return [];
  };

  if (isForkliftQuotaLimited() && !forceRefresh) {
    return recoverMaintenanceFallback();
  }

  try {
    const targetQuery = buildMhDateRangeQuery(
      MH_MAINTENANCE_COLLECTION,
      "workingDate",
      startDate,
      endDate
    );
    const snap = await withForkliftTimeout(
      getDocs(targetQuery),
      12000,
      "getDocs(mh_maintenance)"
    );
    const records: MhMaintenanceRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhMaintenanceRecord;
      if (data && (data.id || docSnap.id)) {
        records.push(normalizeMhMaintenanceRecord(data.id ? data : { ...data, id: docSnap.id }));
      }
    });
    const sorted = sortMhMaintenance(records);
    if (sorted.length > 0) {
      setMhCache(cacheKey, sorted);
      saveMhCollectionLocalCache(MH_MAINTENANCE_COLLECTION, sorted, isScoped);
      return sorted;
    }
    if (snap.metadata.fromCache) {
      const fallback = await recoverMaintenanceFallback();
      if (fallback.length > 0) return fallback;
    }
    setMhCache(cacheKey, sorted);
    return sorted;
  } catch (error) {
    checkAndMarkForkliftQuotaError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, MH_MAINTENANCE_COLLECTION);
    } catch {
      // Fallback to cached records
    }
    return recoverMaintenanceFallback();
  }
}

export function subscribeToMhMaintenance(
  onData: (records: MhMaintenanceRecord[]) => void,
  onError?: (error: unknown) => void,
  options?: MhDateRangeQueryOptions
): () => void {
  const channelKey = "mh_maintenance_listener";
  const { startDate, endDate } = normalizeMhFetchArgs(options);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_MAINTENANCE_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhMaintenanceRecord) => (r.workingDate || r.createdAt || "").slice(0, 10);

  if (!forkliftCloudRealtimeEnabled) {
    fetchMhMaintenanceOnce({ startDate, endDate, forceRefresh: false })
      .then(onData)
      .catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhMaintenanceRecord[]>(cacheKey);
  if (warm && warm.length > 0) {
    onData(warm);
  } else {
    const mergedWarm = getMergedMhMemoryRecords<MhMaintenanceRecord>(MH_MAINTENANCE_COLLECTION);
    const baseWarm =
      mergedWarm.length > 0
        ? mergedWarm
        : loadMhCollectionLocalCache<MhMaintenanceRecord>(MH_MAINTENANCE_COLLECTION);
    if (baseWarm.length > 0) {
      onData(sortMhMaintenance(filterItemsByDateRange(baseWarm, getDateYmd, startDate, endDate)));
    }
  }

  const targetQuery = buildMhDateRangeQuery(
    MH_MAINTENANCE_COLLECTION,
    "workingDate",
    startDate,
    endDate
  );
  const unsub = onSnapshot(
    targetQuery,
    (snapshot) => {
      const records: MhMaintenanceRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MhMaintenanceRecord;
        if (data && (data.id || docSnap.id)) {
          records.push(normalizeMhMaintenanceRecord(data.id ? data : { ...data, id: docSnap.id }));
        }
      });
      const sorted = sortMhMaintenance(records);
      setMhCache(cacheKey, sorted);
      if (sorted.length > 0) {
        saveMhCollectionLocalCache(MH_MAINTENANCE_COLLECTION, sorted, isScoped);
      }
      onData(sorted);
    },
    (error) => {
      checkAndMarkForkliftQuotaError(error);
      handleFirestoreError(error, OperationType.LIST, MH_MAINTENANCE_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhMaintenanceToCloud(record: MhMaintenanceRecord): Promise<boolean> {
  const payload = sanitizeMhMaintenancePayload(record);
  saveMhCollectionLocalCache(MH_MAINTENANCE_COLLECTION, [payload], true);
  const docRef = doc(dbForklift, MH_MAINTENANCE_COLLECTION, payload.id);
  return runForkliftFirestoreWriteWithGuard(
    () => setDoc(docRef, payload, { merge: true }),
    OperationType.WRITE,
    `${MH_MAINTENANCE_COLLECTION}/${payload.id}`
  );
}

export async function deleteMhMaintenanceFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const localSaved = loadMhCollectionLocalCache<MhMaintenanceRecord>(MH_MAINTENANCE_COLLECTION);
  if (localSaved.length > 0) {
    saveMhCollectionLocalCache(
      MH_MAINTENANCE_COLLECTION,
      localSaved.filter((r) => r.id !== cleanId),
      false
    );
  }
  const docRef = doc(dbForklift, MH_MAINTENANCE_COLLECTION, cleanId);
  return runForkliftFirestoreWriteWithGuard(
    () => deleteDoc(docRef),
    OperationType.DELETE,
    `${MH_MAINTENANCE_COLLECTION}/${cleanId}`
  );
}

// ============================================================================
// 3. mh_fuel_stock (Fuel Stock & Transactions) CRUD & Subscription
// ============================================================================
function sanitizeMhFuelStockPayload(r: MhFuelStockRecord): MhFuelStockRecord {
  const { timestamp, dateYmd } = formatForkliftNowTimestamp();
  const docId = sanitizeDocId(r.id || r.transactionNo || `FUEL-${Date.now()}`);
  const safeQty = typeof r.qty === "number" && !isNaN(r.qty) ? Math.max(0, r.qty) : 0;
  const safePricePerLiter =
    typeof r.pricePerLiter === "number" && !isNaN(r.pricePerLiter) && r.pricePerLiter >= 0
      ? Number(r.pricePerLiter.toFixed(2))
      : undefined;
  const safeTotalCost =
    typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost >= 0
      ? Number(r.totalCost.toFixed(2))
      : safePricePerLiter !== undefined
      ? Number((safeQty * safePricePerLiter).toFixed(2))
      : undefined;
  const safeStart =
    typeof r.meterStart === "number" && !isNaN(r.meterStart) ? Math.max(0, r.meterStart) : 0;
  const safeEnd =
    typeof r.meterEnd === "number" && !isNaN(r.meterEnd) ? Math.max(0, r.meterEnd) : safeStart;

  return stripUndefinedDeep({
    id: docId,
    transactionNo: String(r.transactionNo || docId).trim().slice(0, 64),
    type: r.type?.includes("Outbound")
      ? "Outbound Withdrawal (เบิกออก)"
      : "Inbound Receipt (รับเข้า)",
    fuelType: r.fuelType?.includes("Gasoline") || r.fuelType?.includes("เบนซิน")
      ? "Gasoline (เบนซิน)"
      : "Diesel (ดีเซล)",
    qty: safeQty,
    pricePerLiter: safePricePerLiter,
    totalCost: safeTotalCost,
    meterStart: safeStart,
    meterEnd: safeEnd,
    recorderName: String(r.recorderName || "WMS Storekeeper").trim().slice(0, 128),
    referenceSource: String(r.referenceSource || "-").trim().slice(0, 128),
    purposeOrNotes: String(r.purposeOrNotes || "-").trim().slice(0, 500),
    workingDate: String(r.workingDate || dateYmd).trim().slice(0, 32),
    timestamp: String(r.timestamp || timestamp.slice(0, 16)).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhFuelStock(items: MhFuelStockRecord[]): MhFuelStockRecord[] {
  return [...items].sort((a, b) => {
    const dtA = a.timestamp || a.workingDate || a.updatedAt || "";
    const dtB = b.timestamp || b.workingDate || b.updatedAt || "";
    if (dtA !== dtB) return dtB.localeCompare(dtA);
    return (b.updatedAt || "").localeCompare(a.updatedAt || "");
  });
}

export async function fetchMhFuelStockOnce(
  optionsOrForce: boolean | MhDateRangeQueryOptions = false
): Promise<MhFuelStockRecord[]> {
  const { startDate, endDate, forceRefresh } = normalizeMhFetchArgs(optionsOrForce);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_FUEL_STOCK_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhFuelStockRecord) => (r.workingDate || r.timestamp || "").slice(0, 10);

  if (!forceRefresh) {
    const exactCached = getFreshMhCache<MhFuelStockRecord[]>(cacheKey);
    if (exactCached && exactCached.length > 0) {
      return sortMhFuelStock(applyPendingBucketOverlay("fuel", exactCached, startDate, endDate));
    }
    if (isScoped) {
      const fullCached = getFreshMhCache<MhFuelStockRecord[]>(MH_FUEL_STOCK_COLLECTION);
      if (fullCached && fullCached.length > 0) {
        return sortMhFuelStock(
          applyPendingBucketOverlay(
            "fuel",
            filterItemsByDateRange(fullCached, getDateYmd, startDate, endDate),
            startDate,
            endDate
          )
        );
      }
    }
  }

  const recoverFuelFallback = async (): Promise<MhFuelStockRecord[]> => {
    const [bucketCache, idbDocs] = await Promise.all([
      fetchMhDailyBuckets<MhFuelStockRecord>("fuel", {
        startDate,
        endDate,
        preferCacheOnly: true,
      }),
      fetchMhCollectionFromIndexedDbCache<MhFuelStockRecord>(
        MH_FUEL_STOCK_COLLECTION,
        "workingDate",
        startDate,
        endDate,
        getDateYmd
      ),
    ]);
    if (bucketCache.records.length > 0 || idbDocs.length > 0) {
      const mergedIdb = sortMhFuelStock(
        mergeHybridBucketAndLegacyRecords(
          "fuel",
          idbDocs.filter((d) => Boolean(d && d.id)),
          bucketCache,
          startDate,
          endDate
        )
      );
      setMhCache(cacheKey, mergedIdb);
      saveMhCollectionLocalCache(MH_FUEL_STOCK_COLLECTION, mergedIdb, true);
      return mergedIdb;
    }
    const exactFallback = getAnyMhCache<MhFuelStockRecord[]>(cacheKey);
    if (exactFallback && exactFallback.length > 0) {
      return sortMhFuelStock(applyPendingBucketOverlay("fuel", exactFallback, startDate, endDate));
    }
    const mergedMem = getMergedMhMemoryRecords<MhFuelStockRecord>(MH_FUEL_STOCK_COLLECTION);
    if (mergedMem.length > 0) {
      return sortMhFuelStock(
        applyPendingBucketOverlay(
          "fuel",
          filterItemsByDateRange(mergedMem, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    const localSaved = loadMhCollectionLocalCache<MhFuelStockRecord>(MH_FUEL_STOCK_COLLECTION);
    if (localSaved.length > 0) {
      return sortMhFuelStock(
        applyPendingBucketOverlay(
          "fuel",
          filterItemsByDateRange(localSaved, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    return sortMhFuelStock(applyPendingBucketOverlay("fuel", [], startDate, endDate));
  };

  if (isForkliftQuotaLimited() && !forceRefresh) {
    return recoverFuelFallback();
  }

  try {
    const skipLegacy = isRangeMarkedMigratedForDomain("fuel", startDate, endDate);
    const bucketPromise = fetchMhDailyBuckets<MhFuelStockRecord>("fuel", {
      startDate,
      endDate,
    });
    const legacyPromise = skipLegacy
      ? Promise.resolve<MhFuelStockRecord[]>([])
      : (async () => {
          const targetQuery = buildMhDateRangeQuery(
            MH_FUEL_STOCK_COLLECTION,
            "workingDate",
            startDate,
            endDate
          );
          const snap = await withForkliftTimeout(
            getDocs(targetQuery),
            12000,
            "getDocs(mh_fuel_stock)"
          );
          const records: MhFuelStockRecord[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as MhFuelStockRecord;
            if (data && (data.id || docSnap.id)) {
              records.push(data.id ? data : { ...data, id: docSnap.id });
            }
          });
          return records;
        })();

    const [bucketRes, legacyRes] = await Promise.allSettled([bucketPromise, legacyPromise]);
    const bucketData =
      bucketRes.status === "fulfilled"
        ? bucketRes.value
        : { records: [], deletedIds: {}, bucketDocCount: 0, fromCache: true };
    let legacyRecords: MhFuelStockRecord[] = [];
    if (legacyRes.status === "fulfilled") {
      legacyRecords = legacyRes.value;
    } else {
      checkAndMarkForkliftQuotaError(legacyRes.reason);
      try {
        handleFirestoreError(legacyRes.reason, OperationType.LIST, MH_FUEL_STOCK_COLLECTION);
      } catch {
        // continue with fallback
      }
      legacyRecords = await fetchMhCollectionFromIndexedDbCache<MhFuelStockRecord>(
        MH_FUEL_STOCK_COLLECTION,
        "workingDate",
        startDate,
        endDate,
        getDateYmd
      );
    }

    const sorted = sortMhFuelStock(
      mergeHybridBucketAndLegacyRecords("fuel", legacyRecords, bucketData, startDate, endDate)
    );
    if (sorted.length > 0) {
      setMhCache(cacheKey, sorted);
      saveMhCollectionLocalCache(MH_FUEL_STOCK_COLLECTION, sorted, isScoped);
      return sorted;
    }
    if (bucketData.fromCache) {
      const fallback = await recoverFuelFallback();
      if (fallback.length > 0) return fallback;
    }
    setMhCache(cacheKey, sorted);
    return sorted;
  } catch (error) {
    checkAndMarkForkliftQuotaError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, MH_FUEL_STOCK_COLLECTION);
    } catch {
      // Fallback to cached records
    }
    return recoverFuelFallback();
  }
}

export function subscribeToMhFuelStock(
  onData: (records: MhFuelStockRecord[]) => void,
  onError?: (error: unknown) => void,
  options?: MhDateRangeQueryOptions
): () => void {
  const channelKey = "mh_fuel_stock_listener";
  const { startDate, endDate } = normalizeMhFetchArgs(options);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_FUEL_STOCK_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhFuelStockRecord) => (r.workingDate || r.timestamp || "").slice(0, 10);

  if (!forkliftCloudRealtimeEnabled) {
    fetchMhFuelStockOnce({ startDate, endDate, forceRefresh: false })
      .then(onData)
      .catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhFuelStockRecord[]>(cacheKey);
  if (warm && warm.length > 0) {
    onData(sortMhFuelStock(applyPendingBucketOverlay("fuel", warm, startDate, endDate)));
  } else {
    const mergedWarm = getMergedMhMemoryRecords<MhFuelStockRecord>(MH_FUEL_STOCK_COLLECTION);
    const baseWarm =
      mergedWarm.length > 0
        ? mergedWarm
        : loadMhCollectionLocalCache<MhFuelStockRecord>(MH_FUEL_STOCK_COLLECTION);
    if (baseWarm.length > 0) {
      onData(
        sortMhFuelStock(
          applyPendingBucketOverlay(
            "fuel",
            filterItemsByDateRange(baseWarm, getDateYmd, startDate, endDate),
            startDate,
            endDate
          )
        )
      );
    }
  }

  let legacySnapshot: MhFuelStockRecord[] = [];
  if (!isRangeMarkedMigratedForDomain("fuel", startDate, endDate)) {
    const legacyQuery = buildMhDateRangeQuery(
      MH_FUEL_STOCK_COLLECTION,
      "workingDate",
      startDate,
      endDate
    );
    void getDocs(legacyQuery)
      .then((snap) => {
        const rows: MhFuelStockRecord[] = [];
        snap.forEach((d) => {
          const data = d.data() as MhFuelStockRecord;
          if (data && (data.id || d.id)) rows.push(data.id ? data : { ...data, id: d.id });
        });
        legacySnapshot = rows;
      })
      .catch(() => {
        // non-blocking
      });
  }

  const lowerBound = startDate ? `fuel_${startDate}_` : "fuel_";
  const upperBound = endDate ? `fuel_${endDate}_\uf8ff` : "fuel_\uf8ff";
  const bucketQuery = query(
    collection(dbForklift, MH_DAILY_BUCKETS_COLLECTION),
    where("id", ">=", lowerBound),
    where("id", "<=", upperBound)
  );
  const unsub = onSnapshot(
    bucketQuery,
    (snapshot) => {
      const bucketRecords: MhFuelStockRecord[] = [];
      const deletedIds: Record<string, string> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as {
          domain?: string;
          items?: Record<string, MhFuelStockRecord>;
          deletedIds?: Record<string, string>;
        };
        if (!data || data.domain !== "fuel") return;
        if (data.deletedIds) Object.assign(deletedIds, data.deletedIds);
        if (data.items) {
          for (const [recId, rec] of Object.entries(data.items)) {
            if (rec) bucketRecords.push(rec.id ? rec : { ...rec, id: recId });
          }
        }
      });
      const sorted = sortMhFuelStock(
        mergeHybridBucketAndLegacyRecords(
          "fuel",
          legacySnapshot,
          {
            records: bucketRecords,
            deletedIds,
            bucketDocCount: snapshot.size,
            fromCache: snapshot.metadata.fromCache,
          },
          startDate,
          endDate
        )
      );
      setMhCache(cacheKey, sorted);
      if (sorted.length > 0) {
        saveMhCollectionLocalCache(MH_FUEL_STOCK_COLLECTION, sorted, isScoped);
      }
      onData(sorted);
    },
    (error) => {
      checkAndMarkForkliftQuotaError(error);
      handleFirestoreError(error, OperationType.LIST, MH_DAILY_BUCKETS_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhFuelTransactionToCloud(
  record: MhFuelStockRecord
): Promise<boolean> {
  const payload = sanitizeMhFuelStockPayload(record);
  const dateYmd = normalizeBucketDateYmd(payload.workingDate || payload.timestamp);
  saveMhCollectionLocalCache(MH_FUEL_STOCK_COLLECTION, [payload], true);
  enqueueMhBucketUpsert("fuel", dateYmd, payload);
  invalidateForkliftMemoryCache(MH_FUEL_STOCK_COLLECTION);
  return true;
}

export async function deleteMhFuelTransactionFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const localSaved = loadMhCollectionLocalCache<MhFuelStockRecord>(MH_FUEL_STOCK_COLLECTION);
  const targetRec =
    localSaved.find((r) => r.id === cleanId) ||
    getMergedMhMemoryRecords<MhFuelStockRecord>(MH_FUEL_STOCK_COLLECTION).find(
      (r) => r.id === cleanId
    );
  const fallbackDate = normalizeBucketDateYmd(
    targetRec?.workingDate || targetRec?.timestamp
  );
  if (localSaved.length > 0) {
    saveMhCollectionLocalCache(
      MH_FUEL_STOCK_COLLECTION,
      localSaved.filter((r) => r.id !== cleanId),
      false
    );
  }
  enqueueMhBucketDelete("fuel", cleanId, fallbackDate);
  invalidateForkliftMemoryCache(MH_FUEL_STOCK_COLLECTION);
  return true;
}

// ============================================================================
// 4. mh_tire_stock (Tire Stock & Replacement Logs) CRUD & Subscription
// ============================================================================
function sanitizeMhTireStockPayload(r: MhTireStockRecord): MhTireStockRecord {
  const { timestamp, dateYmd, timeHm } = formatForkliftNowTimestamp();
  const docId = sanitizeDocId(r.id || r.transactionNo || `TIRE-${Date.now()}`);
  const safeQty = typeof r.qty === "number" && !isNaN(r.qty) ? Math.max(1, r.qty) : 1;
  const safeUnitCost =
    typeof r.unitCost === "number" && !isNaN(r.unitCost) ? Math.max(0, r.unitCost) : 0;
  const safeTotalCost =
    typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost > 0
      ? r.totalCost
      : safeQty * safeUnitCost;

  const safeCompatibleVehicles = Array.isArray(r.compatibleVehicles)
    ? Array.from(
        new Set(
          r.compatibleVehicles
            .map((v) => String(v || "").trim().slice(0, 64))
            .filter(Boolean)
        )
      ).slice(0, 100)
    : [];

  const validTireTypeSet = new Set<string>(MH_TIRE_COMPONENT_TYPES);
  const safeTireTypes = Array.isArray(r.tireTypes)
    ? MH_TIRE_COMPONENT_TYPES.filter((t) =>
        r.tireTypes!.some((item) => String(item || "").trim() === t && validTireTypeSet.has(t))
      )
    : [];

  let safeQtyByType: MhTireQtyByType | undefined;
  if (r.qtyByType && typeof r.qtyByType === "object") {
    const outer =
      typeof r.qtyByType.outer === "number" && !isNaN(r.qtyByType.outer)
        ? Math.max(0, Math.floor(r.qtyByType.outer))
        : 0;
    const inner =
      typeof r.qtyByType.inner === "number" && !isNaN(r.qtyByType.inner)
        ? Math.max(0, Math.floor(r.qtyByType.inner))
        : 0;
    const flap =
      typeof r.qtyByType.flap === "number" && !isNaN(r.qtyByType.flap)
        ? Math.max(0, Math.floor(r.qtyByType.flap))
        : 0;
    if (outer + inner + flap > 0) {
      safeQtyByType = { outer, inner, flap };
    }
  }

  let safeUnitCostByType: MhTireUnitCostByType | undefined;
  if (r.unitCostByType && typeof r.unitCostByType === "object") {
    const outer =
      typeof r.unitCostByType.outer === "number" && !isNaN(r.unitCostByType.outer)
        ? Math.max(0, r.unitCostByType.outer)
        : 0;
    const inner =
      typeof r.unitCostByType.inner === "number" && !isNaN(r.unitCostByType.inner)
        ? Math.max(0, r.unitCostByType.inner)
        : 0;
    const flap =
      typeof r.unitCostByType.flap === "number" && !isNaN(r.unitCostByType.flap)
        ? Math.max(0, r.unitCostByType.flap)
        : 0;
    if (safeQtyByType || outer + inner + flap > 0) {
      safeUnitCostByType = { outer, inner, flap };
    }
  }

  const computedTotalCost =
    typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost >= 0
      ? r.totalCost
      : safeQtyByType && safeUnitCostByType
        ? safeQtyByType.outer * safeUnitCostByType.outer +
          safeQtyByType.inner * safeUnitCostByType.inner +
          safeQtyByType.flap * safeUnitCostByType.flap
        : safeTotalCost;

  return stripUndefinedDeep({
    id: docId,
    transactionNo: String(r.transactionNo || docId).trim().slice(0, 64),
    date: String(r.date || dateYmd).trim().slice(0, 32),
    time: String(r.time || timeHm).trim().slice(0, 32),
    transactionType: r.transactionType === "Outbound" ? "Outbound" : "Inbound",
    tireSize: String(r.tireSize || "-").trim().slice(0, 128),
    brand: String(r.brand || "-").trim().slice(0, 64),
    tireTypes: safeTireTypes.length > 0 ? safeTireTypes : undefined,
    qtyByType: safeQtyByType,
    unitCostByType: safeUnitCostByType,
    qty: safeQty,
    unitCost: safeUnitCost,
    totalCost: computedTotalCost,
    supplierOrInvoice: r.supplierOrInvoice
      ? String(r.supplierOrInvoice).trim().slice(0, 128)
      : undefined,
    compatibleVehicles:
      safeCompatibleVehicles.length > 0 ? safeCompatibleVehicles : undefined,
    vehicleId: r.vehicleId ? String(r.vehicleId).trim().slice(0, 64) : undefined,
    vehicleNumber: r.vehicleNumber ? String(r.vehicleNumber).trim().slice(0, 64) : undefined,
    wheelPosition: r.wheelPosition ? String(r.wheelPosition).trim().slice(0, 64) : undefined,
    operatingHours:
      typeof r.operatingHours === "number" && !isNaN(r.operatingHours)
        ? Math.max(0, r.operatingHours)
        : undefined,
    dotCode: r.dotCode ? String(r.dotCode).trim().toUpperCase().slice(0, 16) : undefined,
    manufactureDate: r.manufactureDate
      ? String(r.manufactureDate).trim().slice(0, 32)
      : undefined,
    lotNo: r.lotNo ? String(r.lotNo).trim().slice(0, 64) : undefined,
    storageLocation: r.storageLocation
      ? String(r.storageLocation).trim().slice(0, 64)
      : undefined,
    technicianOrReceiver: String(r.technicianOrReceiver || "-").trim().slice(0, 128),
    workOrderRef: r.workOrderRef ? String(r.workOrderRef).trim().slice(0, 64) : undefined,
    notes: r.notes ? String(r.notes).trim().slice(0, 500) : undefined,
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhTireStock(items: MhTireStockRecord[]): MhTireStockRecord[] {
  return [...items].sort((a, b) => {
    const dtA = `${a.date || ""} ${a.time || ""}`;
    const dtB = `${b.date || ""} ${b.time || ""}`;
    if (dtA !== dtB) return dtB.localeCompare(dtA);
    return (b.updatedAt || "").localeCompare(a.updatedAt || "");
  });
}

export async function fetchMhTireStockOnce(
  optionsOrForce: boolean | MhDateRangeQueryOptions = false
): Promise<MhTireStockRecord[]> {
  const { startDate, endDate, forceRefresh } = normalizeMhFetchArgs(optionsOrForce);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_TIRE_STOCK_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhTireStockRecord) => (r.date || r.updatedAt || "").slice(0, 10);

  if (!forceRefresh) {
    const exactCached = getFreshMhCache<MhTireStockRecord[]>(cacheKey);
    if (exactCached && exactCached.length > 0) {
      return sortMhTireStock(applyPendingBucketOverlay("tire", exactCached, startDate, endDate));
    }
    if (isScoped) {
      const fullCached = getFreshMhCache<MhTireStockRecord[]>(MH_TIRE_STOCK_COLLECTION);
      if (fullCached && fullCached.length > 0) {
        return sortMhTireStock(
          applyPendingBucketOverlay(
            "tire",
            filterItemsByDateRange(fullCached, getDateYmd, startDate, endDate),
            startDate,
            endDate
          )
        );
      }
    }
  }

  const recoverTireFallback = async (): Promise<MhTireStockRecord[]> => {
    const [bucketCache, idbDocs] = await Promise.all([
      fetchMhDailyBuckets<MhTireStockRecord>("tire", {
        startDate,
        endDate,
        preferCacheOnly: true,
      }),
      fetchMhCollectionFromIndexedDbCache<MhTireStockRecord>(
        MH_TIRE_STOCK_COLLECTION,
        "date",
        startDate,
        endDate,
        getDateYmd
      ),
    ]);
    if (bucketCache.records.length > 0 || idbDocs.length > 0) {
      const mergedIdb = sortMhTireStock(
        mergeHybridBucketAndLegacyRecords(
          "tire",
          idbDocs.filter((d) => Boolean(d && d.id)),
          bucketCache,
          startDate,
          endDate
        )
      );
      setMhCache(cacheKey, mergedIdb);
      saveMhCollectionLocalCache(MH_TIRE_STOCK_COLLECTION, mergedIdb, true);
      return mergedIdb;
    }
    const exactFallback = getAnyMhCache<MhTireStockRecord[]>(cacheKey);
    if (exactFallback && exactFallback.length > 0) {
      return sortMhTireStock(applyPendingBucketOverlay("tire", exactFallback, startDate, endDate));
    }
    const mergedMem = getMergedMhMemoryRecords<MhTireStockRecord>(MH_TIRE_STOCK_COLLECTION);
    if (mergedMem.length > 0) {
      return sortMhTireStock(
        applyPendingBucketOverlay(
          "tire",
          filterItemsByDateRange(mergedMem, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    const localSaved = loadMhCollectionLocalCache<MhTireStockRecord>(MH_TIRE_STOCK_COLLECTION);
    if (localSaved.length > 0) {
      return sortMhTireStock(
        applyPendingBucketOverlay(
          "tire",
          filterItemsByDateRange(localSaved, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    return sortMhTireStock(applyPendingBucketOverlay("tire", [], startDate, endDate));
  };

  if (isForkliftQuotaLimited() && !forceRefresh) {
    return recoverTireFallback();
  }

  try {
    const skipLegacy = isRangeMarkedMigratedForDomain("tire", startDate, endDate);
    const bucketPromise = fetchMhDailyBuckets<MhTireStockRecord>("tire", {
      startDate,
      endDate,
    });
    const legacyPromise = skipLegacy
      ? Promise.resolve<MhTireStockRecord[]>([])
      : (async () => {
          const targetQuery = buildMhDateRangeQuery(
            MH_TIRE_STOCK_COLLECTION,
            "date",
            startDate,
            endDate
          );
          const snap = await withForkliftTimeout(
            getDocs(targetQuery),
            12000,
            "getDocs(mh_tire_stock)"
          );
          const records: MhTireStockRecord[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as MhTireStockRecord;
            if (data && (data.id || docSnap.id)) {
              records.push(data.id ? data : { ...data, id: docSnap.id });
            }
          });
          return records;
        })();

    const [bucketRes, legacyRes] = await Promise.allSettled([bucketPromise, legacyPromise]);
    const bucketData =
      bucketRes.status === "fulfilled"
        ? bucketRes.value
        : { records: [], deletedIds: {}, bucketDocCount: 0, fromCache: true };
    let legacyRecords: MhTireStockRecord[] = [];
    if (legacyRes.status === "fulfilled") {
      legacyRecords = legacyRes.value;
    } else {
      checkAndMarkForkliftQuotaError(legacyRes.reason);
      try {
        handleFirestoreError(legacyRes.reason, OperationType.LIST, MH_TIRE_STOCK_COLLECTION);
      } catch {
        // continue with fallback
      }
      legacyRecords = await fetchMhCollectionFromIndexedDbCache<MhTireStockRecord>(
        MH_TIRE_STOCK_COLLECTION,
        "date",
        startDate,
        endDate,
        getDateYmd
      );
    }

    const sorted = sortMhTireStock(
      mergeHybridBucketAndLegacyRecords("tire", legacyRecords, bucketData, startDate, endDate)
    );
    if (sorted.length > 0) {
      setMhCache(cacheKey, sorted);
      saveMhCollectionLocalCache(MH_TIRE_STOCK_COLLECTION, sorted, isScoped);
      return sorted;
    }
    const fallback = await recoverTireFallback();
    if (fallback.length > 0) return fallback;
    setMhCache(cacheKey, sorted);
    return sorted;
  } catch (error) {
    checkAndMarkForkliftQuotaError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, MH_TIRE_STOCK_COLLECTION);
    } catch {
      // Keep UI responsive with cached fallback
    }
    return recoverTireFallback();
  }
}

export function subscribeToMhTireStock(
  onData: (records: MhTireStockRecord[]) => void,
  onError?: (error: unknown) => void,
  options?: MhDateRangeQueryOptions
): () => void {
  const channelKey = "mh_tire_stock_listener";
  const { startDate, endDate } = normalizeMhFetchArgs(options);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_TIRE_STOCK_COLLECTION, startDate, endDate);

  if (!forkliftCloudRealtimeEnabled) {
    fetchMhTireStockOnce({ startDate, endDate, forceRefresh: false })
      .then(onData)
      .catch((err) => onError?.(err));
    return () => {};
  }

  let isDisposed = false;
  const warm = getAnyMhCache<MhTireStockRecord[]>(cacheKey);
  if (warm) {
    onData(sortMhTireStock(applyPendingBucketOverlay("tire", warm, startDate, endDate)));
  }

  let legacySnapshot: MhTireStockRecord[] = [];
  if (!isRangeMarkedMigratedForDomain("tire", startDate, endDate)) {
    const legacyQuery = buildMhDateRangeQuery(
      MH_TIRE_STOCK_COLLECTION,
      "date",
      startDate,
      endDate
    );
    void getDocs(legacyQuery)
      .then((snap) => {
        const rows: MhTireStockRecord[] = [];
        snap.forEach((d) => {
          const data = d.data() as MhTireStockRecord;
          if (data && (data.id || d.id)) rows.push(data.id ? data : { ...data, id: d.id });
        });
        legacySnapshot = rows;
      })
      .catch(() => {
        // non-blocking
      });
  }

  const lowerBound = startDate ? `tire_${startDate}_` : "tire_";
  const upperBound = endDate ? `tire_${endDate}_\uf8ff` : "tire_\uf8ff";
  const bucketQuery = query(
    collection(dbForklift, MH_DAILY_BUCKETS_COLLECTION),
    where("id", ">=", lowerBound),
    where("id", "<=", upperBound)
  );
  const unsub = onSnapshot(
    bucketQuery,
    (snapshot) => {
      if (isDisposed) return;
      const bucketRecords: MhTireStockRecord[] = [];
      const deletedIds: Record<string, string> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as {
          domain?: string;
          items?: Record<string, MhTireStockRecord>;
          deletedIds?: Record<string, string>;
        };
        if (!data || data.domain !== "tire") return;
        if (data.deletedIds) Object.assign(deletedIds, data.deletedIds);
        if (data.items) {
          for (const [recId, rec] of Object.entries(data.items)) {
            if (rec) bucketRecords.push(rec.id ? rec : { ...rec, id: recId });
          }
        }
      });
      const sorted = sortMhTireStock(
        mergeHybridBucketAndLegacyRecords(
          "tire",
          legacySnapshot,
          {
            records: bucketRecords,
            deletedIds,
            bucketDocCount: snapshot.size,
            fromCache: snapshot.metadata.fromCache,
          },
          startDate,
          endDate
        )
      );
      setMhCache(cacheKey, sorted);
      if (sorted.length > 0) {
        saveMhCollectionLocalCache(MH_TIRE_STOCK_COLLECTION, sorted, isScoped);
      }
      onData(sorted);
    },
    (error) => {
      if (isDisposed) return;
      checkAndMarkForkliftQuotaError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, MH_DAILY_BUCKETS_COLLECTION);
      } catch {
        // surfaced via onError
      }
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, () => {
    isDisposed = true;
    unsub();
  });
}

export async function saveMhTireTransactionToCloud(
  record: MhTireStockRecord
): Promise<boolean> {
  const payload = sanitizeMhTireStockPayload(record);
  const dateYmd = normalizeBucketDateYmd(payload.date || payload.updatedAt);
  saveMhCollectionLocalCache(MH_TIRE_STOCK_COLLECTION, [payload], true);
  enqueueMhBucketUpsert("tire", dateYmd, payload);
  const existing = getAnyMhCache<MhTireStockRecord[]>(MH_TIRE_STOCK_COLLECTION) || [];
  const next = sortMhTireStock([
    payload,
    ...existing.filter((item) => item.id !== payload.id),
  ]);
  invalidateForkliftMemoryCache(MH_TIRE_STOCK_COLLECTION);
  setMhCache(MH_TIRE_STOCK_COLLECTION, next);
  return true;
}

export async function deleteMhTireTransactionFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const localSaved = loadMhCollectionLocalCache<MhTireStockRecord>(MH_TIRE_STOCK_COLLECTION);
  const existing = getAnyMhCache<MhTireStockRecord[]>(MH_TIRE_STOCK_COLLECTION) || [];
  const targetRec =
    localSaved.find((r) => r.id === cleanId) || existing.find((r) => r.id === cleanId);
  const fallbackDate = normalizeBucketDateYmd(targetRec?.date || targetRec?.updatedAt);
  if (localSaved.length > 0) {
    saveMhCollectionLocalCache(
      MH_TIRE_STOCK_COLLECTION,
      localSaved.filter((r) => r.id !== cleanId),
      false
    );
  }
  enqueueMhBucketDelete("tire", cleanId, fallbackDate);
  invalidateForkliftMemoryCache(MH_TIRE_STOCK_COLLECTION);
  if (existing.length > 0) {
    setMhCache(
      MH_TIRE_STOCK_COLLECTION,
      existing.filter((item) => item.id !== cleanId)
    );
  }
  return true;
}

// ============================================================================
// 4B. mh_tire_stock_policies (Global & Per-SKU Inventory Policy + PR/PO Status)
// ============================================================================
export function buildTireSkuPolicyDocId(tireSize: string, brand: string): string {
  const raw = `${tireSize.trim()}|||${brand.trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0");
  const slug = `${tireSize}_${brand}`
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return sanitizeDocId(`SKU_${slug || "TIRE"}_${hex}`);
}

function clampSafeNum(
  val: unknown,
  min: number,
  max: number,
  fallback?: number
): number | undefined {
  if (val === undefined || val === null || val === "") return fallback;
  const n = Number(val);
  if (isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function sanitizeMhTirePolicyPayload(docData: MhTireStockPolicyDoc): MhTireStockPolicyDoc {
  const { timestamp, dateYmd } = formatForkliftNowTimestamp();
  if (docData.policyScope === "global") {
    const cleanGlobal: MhTireGlobalPolicy = {
      id: GLOBAL_TIRE_POLICY_DOC_ID,
      policyScope: "global",
      defaultMinStock: clampSafeNum(docData.defaultMinStock, 0, 10000, 2) ?? 2,
      defaultReorderPoint: clampSafeNum(docData.defaultReorderPoint, 0, 10000, 4) ?? 4,
      defaultMaxStock: clampSafeNum(docData.defaultMaxStock, 0, 10000, 8) ?? 8,
      defaultReorderWindowDays: clampSafeNum(docData.defaultReorderWindowDays, 1, 3650, 90) ?? 90,
      defaultWarningBeforeDays: clampSafeNum(docData.defaultWarningBeforeDays, 0, 365, 14) ?? 14,
      defaultLeadTimeDays: clampSafeNum(docData.defaultLeadTimeDays, 0, 365, 14) ?? 14,
      defaultMaxShelfLifeMonths: clampSafeNum(docData.defaultMaxShelfLifeMonths, 1, 240, 48) ?? 48,
      defaultShelfWarningMonths: clampSafeNum(docData.defaultShelfWarningMonths, 0, 120, 6) ?? 6,
      defaultMaxServiceLifeMonths:
        clampSafeNum(docData.defaultMaxServiceLifeMonths, 1, 240, 24) ?? 24,
      defaultMaxServiceLifeHours:
        clampSafeNum(docData.defaultMaxServiceLifeHours, 0, 100000, 2000) ?? 2000,
      updatedBy: docData.updatedBy ? String(docData.updatedBy).trim().slice(0, 128) : undefined,
      updatedAt: String(docData.updatedAt || timestamp).slice(0, 64),
    };
    return stripUndefinedDeep(cleanGlobal);
  }

  const docId = sanitizeDocId(
    docData.id || buildTireSkuPolicyDocId(docData.tireSize || "", docData.brand || "")
  );
  let safeActiveOrder: MhTireActiveOrder | null | undefined = undefined;
  if (docData.activeOrder === null) {
    safeActiveOrder = null;
  } else if (docData.activeOrder && typeof docData.activeOrder === "object") {
    const ao = docData.activeOrder;
    safeActiveOrder = stripUndefinedDeep({
      status: ao.status === "PO_ISSUED" ? "PO_ISSUED" : "PR_OPEN",
      prNo: ao.prNo ? String(ao.prNo).trim().slice(0, 64) : undefined,
      poNo: ao.poNo ? String(ao.poNo).trim().slice(0, 64) : undefined,
      orderedQty: clampSafeNum(ao.orderedQty, 1, 10000, 1) ?? 1,
      orderDate: String(ao.orderDate || dateYmd).trim().slice(0, 32),
      expectedArrivalDate: ao.expectedArrivalDate
        ? String(ao.expectedArrivalDate).trim().slice(0, 32)
        : undefined,
      supplier: ao.supplier ? String(ao.supplier).trim().slice(0, 128) : undefined,
      notes: ao.notes ? String(ao.notes).trim().slice(0, 300) : undefined,
      updatedBy: ao.updatedBy ? String(ao.updatedBy).trim().slice(0, 128) : undefined,
      updatedAt: String(ao.updatedAt || timestamp).slice(0, 64),
    });
  }

  const cleanSku: MhTireSkuPolicy = {
    id: docId,
    policyScope: "sku",
    skuKey: String(docData.skuKey || `${docData.tireSize}|||${docData.brand}`)
      .trim()
      .slice(0, 200),
    tireSize: String(docData.tireSize || "-").trim().slice(0, 128),
    brand: String(docData.brand || "-").trim().slice(0, 64),
    minStock: clampSafeNum(docData.minStock, 0, 10000),
    reorderPoint: clampSafeNum(docData.reorderPoint, 0, 10000),
    maxStock: clampSafeNum(docData.maxStock, 0, 10000),
    reorderWindowDays: clampSafeNum(docData.reorderWindowDays, 1, 3650),
    warningBeforeDays: clampSafeNum(docData.warningBeforeDays, 0, 365),
    leadTimeDays: clampSafeNum(docData.leadTimeDays, 0, 365),
    maxShelfLifeMonths: clampSafeNum(docData.maxShelfLifeMonths, 1, 240),
    maxServiceLifeMonths: clampSafeNum(docData.maxServiceLifeMonths, 1, 240),
    maxServiceLifeHours: clampSafeNum(docData.maxServiceLifeHours, 0, 100000),
    storageLocation: docData.storageLocation
      ? String(docData.storageLocation).trim().slice(0, 64)
      : undefined,
    preferredSupplier: docData.preferredSupplier
      ? String(docData.preferredSupplier).trim().slice(0, 128)
      : undefined,
    activeOrder: safeActiveOrder,
    notes: docData.notes ? String(docData.notes).trim().slice(0, 500) : undefined,
    updatedBy: docData.updatedBy ? String(docData.updatedBy).trim().slice(0, 128) : undefined,
    updatedAt: String(docData.updatedAt || timestamp).slice(0, 64),
  };
  return stripUndefinedDeep(cleanSku);
}

export async function fetchMhTireStockPoliciesOnce(
  forceRefresh = false
): Promise<MhTireStockPolicyDoc[]> {
  if (!forceRefresh) {
    const cached = getFreshMhCache<MhTireStockPolicyDoc[]>(MH_TIRE_STOCK_POLICIES_COLLECTION);
    if (cached) return cached;
  }
  try {
    const snap = await withForkliftTimeout(
      getDocs(collection(dbForklift, MH_TIRE_STOCK_POLICIES_COLLECTION)),
      12000,
      "getDocs(mh_tire_stock_policies)"
    );
    const docs: MhTireStockPolicyDoc[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhTireStockPolicyDoc;
      if (data && data.id && (data.policyScope === "global" || data.policyScope === "sku")) {
        docs.push(data);
      }
    });
    if (snap.metadata.fromCache || (docs.length === 0 && forceRefresh)) {
      const restDocs = await fetchForkliftCollectionViaRest<MhTireStockPolicyDoc>(
        MH_TIRE_STOCK_POLICIES_COLLECTION,
        6500
      );
      if (restDocs) {
        const validRest = restDocs.filter(
          (d) => d && d.id && (d.policyScope === "global" || d.policyScope === "sku")
        );
        setMhCache(MH_TIRE_STOCK_POLICIES_COLLECTION, validRest);
        return validRest;
      }
    }
    setMhCache(MH_TIRE_STOCK_POLICIES_COLLECTION, docs);
    return docs;
  } catch (error) {
    const restDocs = await fetchForkliftCollectionViaRest<MhTireStockPolicyDoc>(
      MH_TIRE_STOCK_POLICIES_COLLECTION,
      7000
    );
    if (restDocs) {
      const validRest = restDocs.filter(
        (d) => d && d.id && (d.policyScope === "global" || d.policyScope === "sku")
      );
      setMhCache(MH_TIRE_STOCK_POLICIES_COLLECTION, validRest);
      return validRest;
    }
    try {
      handleFirestoreError(error, OperationType.LIST, MH_TIRE_STOCK_POLICIES_COLLECTION);
    } catch {
      // fallback to cache
    }
    return getAnyMhCache<MhTireStockPolicyDoc[]>(MH_TIRE_STOCK_POLICIES_COLLECTION) || [];
  }
}

export function subscribeToMhTireStockPolicies(
  onData: (policies: MhTireStockPolicyDoc[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const channelKey = "mh_tire_stock_policies_listener";
  if (!forkliftCloudRealtimeEnabled) {
    fetchMhTireStockPoliciesOnce(false).then(onData).catch((err) => onError?.(err));
    return () => {};
  }

  let isDisposed = false;
  let receivedServerData = false;

  const warm = getAnyMhCache<MhTireStockPolicyDoc[]>(MH_TIRE_STOCK_POLICIES_COLLECTION);
  if (warm) onData(warm);

  const watchdogTimer = setTimeout(() => {
    if (isDisposed || receivedServerData) return;
    void fetchMhTireStockPoliciesOnce(true)
      .then((docs) => {
        if (isDisposed || receivedServerData) return;
        receivedServerData = true;
        onData(docs);
      })
      .catch((err) => {
        if (!isDisposed) onError?.(err);
      });
  }, 4000);

  const colRef = collection(dbForklift, MH_TIRE_STOCK_POLICIES_COLLECTION);
  const unsub = onSnapshot(
    colRef,
    (snapshot) => {
      if (isDisposed) return;
      const docs: MhTireStockPolicyDoc[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MhTireStockPolicyDoc;
        if (data && data.id && (data.policyScope === "global" || data.policyScope === "sku")) {
          docs.push(data);
        }
      });
      if (docs.length === 0 && snapshot.metadata.fromCache) {
        return;
      }
      if (!snapshot.metadata.fromCache || docs.length > 0) {
        receivedServerData = true;
        clearTimeout(watchdogTimer);
      }
      setMhCache(MH_TIRE_STOCK_POLICIES_COLLECTION, docs);
      onData(docs);
    },
    (error) => {
      if (isDisposed) return;
      clearTimeout(watchdogTimer);
      void fetchMhTireStockPoliciesOnce(true)
        .then((docs) => {
          if (!isDisposed) onData(docs);
        })
        .catch(() => {
          try {
            handleFirestoreError(error, OperationType.LIST, MH_TIRE_STOCK_POLICIES_COLLECTION);
          } catch {
            // surfaced via onError
          }
          onError?.(error);
        });
    }
  );

  return registerForkliftFirestoreListener(channelKey, () => {
    isDisposed = true;
    clearTimeout(watchdogTimer);
    unsub();
  });
}

export async function saveMhTireStockPolicyToCloud(
  policy: MhTireStockPolicyDoc
): Promise<boolean> {
  const payload = sanitizeMhTirePolicyPayload(policy);
  const docRef = doc(dbForklift, MH_TIRE_STOCK_POLICIES_COLLECTION, payload.id);
  const ok = await runForkliftFirestoreWriteWithGuard(
    () => setDoc(docRef, payload),
    OperationType.WRITE,
    `${MH_TIRE_STOCK_POLICIES_COLLECTION}/${payload.id}`,
    () =>
      upsertForkliftDocViaRest(
        MH_TIRE_STOCK_POLICIES_COLLECTION,
        payload.id,
        payload as unknown as Record<string, unknown>
      )
  );
  if (ok) {
    const existing = getAnyMhCache<MhTireStockPolicyDoc[]>(MH_TIRE_STOCK_POLICIES_COLLECTION) || [];
    const next = [...existing.filter((p) => p.id !== payload.id), payload];
    setMhCache(MH_TIRE_STOCK_POLICIES_COLLECTION, next);
  }
  return ok;
}

export async function deleteMhTireStockPolicyFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const docRef = doc(dbForklift, MH_TIRE_STOCK_POLICIES_COLLECTION, cleanId);
  const ok = await runForkliftFirestoreWriteWithGuard(
    () => deleteDoc(docRef),
    OperationType.DELETE,
    `${MH_TIRE_STOCK_POLICIES_COLLECTION}/${cleanId}`,
    () => deleteForkliftDocViaRest(MH_TIRE_STOCK_POLICIES_COLLECTION, cleanId)
  );
  if (ok) {
    const existing = getAnyMhCache<MhTireStockPolicyDoc[]>(MH_TIRE_STOCK_POLICIES_COLLECTION) || [];
    setMhCache(
      MH_TIRE_STOCK_POLICIES_COLLECTION,
      existing.filter((p) => p.id !== cleanId)
    );
  }
  return ok;
}

// ============================================================================
// 5. mh_daily_duty (Daily Duty Assignments) CRUD, Local Cache & Subscription
// ============================================================================
const MH_DAILY_DUTY_CACHE_KEY = "tmt_mh_daily_duty_cache_v1";

export function buildMhDailyDutyDocId(workingDate: string, employeeKey: string): string {
  const cleanDate = String(workingDate || "").replace(/[^0-9\-]/g, "");
  let hash = 0;
  const raw = String(employeeKey || "").trim().toLowerCase();
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  const asciiPart = raw.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 48);
  return sanitizeDocId(`DUTY_${cleanDate}_${asciiPart || "emp"}_${hash.toString(36)}`);
}

function sanitizeMhDailyDutyPayload(
  r: Partial<MhDailyDutyRecord> & { workingDate: string; employeeName: string }
): MhDailyDutyRecord {
  const { timestamp, dateYmd } = formatForkliftNowTimestamp();
  const cleanDate = String(r.workingDate || dateYmd).trim().slice(0, 32);
  const cleanName = String(r.employeeName || "-").trim().slice(0, 128);
  const keyForId = String(r.employeeId || cleanName).trim();
  const docId = sanitizeDocId(r.id || buildMhDailyDutyDocId(cleanDate, keyForId));

  return stripUndefinedDeep({
    id: docId,
    workingDate: cleanDate,
    employeeId: r.employeeId ? String(r.employeeId).trim().slice(0, 64) : undefined,
    employeeName: cleanName,
    workArea: String(r.workArea || "อาคาร A").trim().slice(0, 128),
    vehicleNumber: String(r.vehicleNumber || "-").trim().slice(0, 64),
    shift: String(r.shift || "กะเช้า").trim().slice(0, 64),
    team: String(r.team || "ทีม A").trim().slice(0, 64),
    endTime: r.endTime ? String(r.endTime).trim().slice(0, 32) : undefined,
    supervisorName: r.supervisorName
      ? String(r.supervisorName).trim().slice(0, 128)
      : undefined,
    notes: typeof r.notes === "string" ? r.notes.trim().slice(0, 500) : undefined,
    createdAt: String(r.createdAt || timestamp).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhDailyDuties(items: MhDailyDutyRecord[]): MhDailyDutyRecord[] {
  return [...items].sort((a, b) => {
    if (a.workingDate !== b.workingDate) {
      return b.workingDate.localeCompare(a.workingDate);
    }
    if (a.team !== b.team) {
      return a.team.localeCompare(b.team, "th");
    }
    return a.employeeName.localeCompare(b.employeeName, "th");
  });
}

export function loadCachedMhDailyDuties(): MhDailyDutyRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MH_DAILY_DUTY_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortMhDailyDuties(parsed) : [];
  } catch {
    return [];
  }
}

export function saveCachedMhDailyDuties(records: MhDailyDutyRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MH_DAILY_DUTY_CACHE_KEY,
      JSON.stringify(sortMhDailyDuties(records))
    );
  } catch {
    // ignore storage quota error
  }
}

export async function fetchMhDailyDutiesOnce(
  optionsOrForce: boolean | MhDateRangeQueryOptions = false
): Promise<MhDailyDutyRecord[]> {
  const { startDate, endDate, forceRefresh } = normalizeMhFetchArgs(optionsOrForce);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_DAILY_DUTY_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhDailyDutyRecord) => (r.workingDate || r.createdAt || "").slice(0, 10);

  if (!forceRefresh) {
    const exactCached = getFreshMhCache<MhDailyDutyRecord[]>(cacheKey);
    if (exactCached && exactCached.length > 0) {
      return sortMhDailyDuties(
        applyPendingBucketOverlay("daily_duty", exactCached, startDate, endDate)
      );
    }
    if (isScoped) {
      const fullCached = getFreshMhCache<MhDailyDutyRecord[]>(MH_DAILY_DUTY_COLLECTION);
      if (fullCached && fullCached.length > 0) {
        return sortMhDailyDuties(
          applyPendingBucketOverlay(
            "daily_duty",
            filterItemsByDateRange(fullCached, getDateYmd, startDate, endDate),
            startDate,
            endDate
          )
        );
      }
    }
  }

  const recoverDutiesFallback = async (): Promise<MhDailyDutyRecord[]> => {
    const [bucketCache, idbDocs] = await Promise.all([
      fetchMhDailyBuckets<MhDailyDutyRecord>("daily_duty", {
        startDate,
        endDate,
        preferCacheOnly: true,
      }),
      fetchMhCollectionFromIndexedDbCache<MhDailyDutyRecord>(
        MH_DAILY_DUTY_COLLECTION,
        "workingDate",
        startDate,
        endDate,
        getDateYmd
      ),
    ]);
    if (bucketCache.records.length > 0 || idbDocs.length > 0) {
      const sortedIdb = sortMhDailyDuties(
        mergeHybridBucketAndLegacyRecords(
          "daily_duty",
          idbDocs.filter((d) => Boolean(d && d.id)),
          bucketCache,
          startDate,
          endDate
        )
      );
      setMhCache(cacheKey, sortedIdb);
      if (!isScoped) {
        saveCachedMhDailyDuties(sortedIdb);
      }
      return sortedIdb;
    }
    const exactFallback = getAnyMhCache<MhDailyDutyRecord[]>(cacheKey);
    if (exactFallback && exactFallback.length > 0) {
      return sortMhDailyDuties(
        applyPendingBucketOverlay("daily_duty", exactFallback, startDate, endDate)
      );
    }
    const mergedMem = getMergedMhMemoryRecords<MhDailyDutyRecord>(MH_DAILY_DUTY_COLLECTION);
    if (mergedMem.length > 0) {
      return sortMhDailyDuties(
        applyPendingBucketOverlay(
          "daily_duty",
          filterItemsByDateRange(mergedMem, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    const fallback = loadCachedMhDailyDuties();
    return sortMhDailyDuties(
      applyPendingBucketOverlay(
        "daily_duty",
        isScoped ? filterItemsByDateRange(fallback, getDateYmd, startDate, endDate) : fallback,
        startDate,
        endDate
      )
    );
  };

  if (isForkliftQuotaLimited() && !forceRefresh) {
    return recoverDutiesFallback();
  }

  try {
    const skipLegacy = isRangeMarkedMigratedForDomain("daily_duty", startDate, endDate);
    const bucketPromise = fetchMhDailyBuckets<MhDailyDutyRecord>("daily_duty", {
      startDate,
      endDate,
    });
    const legacyPromise = skipLegacy
      ? Promise.resolve<MhDailyDutyRecord[]>([])
      : (async () => {
          const targetQuery = buildMhDateRangeQuery(
            MH_DAILY_DUTY_COLLECTION,
            "workingDate",
            startDate,
            endDate
          );
          const snap = await withForkliftTimeout(
            getDocs(targetQuery),
            12000,
            "getDocs(mh_daily_duty)"
          );
          const records: MhDailyDutyRecord[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as MhDailyDutyRecord;
            if (data && (data.id || docSnap.id)) {
              records.push(data.id ? data : { ...data, id: docSnap.id });
            }
          });
          return records;
        })();

    const [bucketRes, legacyRes] = await Promise.allSettled([bucketPromise, legacyPromise]);
    const bucketData =
      bucketRes.status === "fulfilled"
        ? bucketRes.value
        : { records: [], deletedIds: {}, bucketDocCount: 0, fromCache: true };
    let legacyRecords: MhDailyDutyRecord[] = [];
    if (legacyRes.status === "fulfilled") {
      legacyRecords = legacyRes.value;
    } else {
      checkAndMarkForkliftQuotaError(legacyRes.reason);
      try {
        handleFirestoreError(legacyRes.reason, OperationType.LIST, MH_DAILY_DUTY_COLLECTION);
      } catch {
        // continue with fallback
      }
      legacyRecords = await fetchMhCollectionFromIndexedDbCache<MhDailyDutyRecord>(
        MH_DAILY_DUTY_COLLECTION,
        "workingDate",
        startDate,
        endDate,
        getDateYmd
      );
    }

    const sorted = sortMhDailyDuties(
      mergeHybridBucketAndLegacyRecords(
        "daily_duty",
        legacyRecords,
        bucketData,
        startDate,
        endDate
      )
    );
    if (sorted.length > 0) {
      if (isScoped) {
        setMhCache(cacheKey, sorted);
      } else {
        saveCachedMhDailyDuties(sorted);
        setMhCache(MH_DAILY_DUTY_COLLECTION, sorted);
      }
      return sorted;
    }
    const fallback = await recoverDutiesFallback();
    if (fallback.length > 0) return fallback;
    setMhCache(cacheKey, sorted);
    return sorted;
  } catch (error) {
    checkAndMarkForkliftQuotaError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, MH_DAILY_DUTY_COLLECTION);
    } catch {
      // swallow so UI falls back cleanly to local cache
    }
    return recoverDutiesFallback();
  }
}

export function subscribeToMhDailyDuties(
  onData: (records: MhDailyDutyRecord[]) => void,
  onError?: (error: unknown) => void,
  options?: MhDateRangeQueryOptions
): () => void {
  const channelKey = "mh_daily_duty_listener";
  const { startDate, endDate } = normalizeMhFetchArgs(options);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_DAILY_DUTY_COLLECTION, startDate, endDate);

  if (!forkliftCloudRealtimeEnabled) {
    fetchMhDailyDutiesOnce({ startDate, endDate, forceRefresh: false })
      .then(onData)
      .catch((err) => onError?.(err));
    return () => {};
  }

  let isDisposed = false;
  const warm = getAnyMhCache<MhDailyDutyRecord[]>(cacheKey);
  if (warm) {
    onData(sortMhDailyDuties(applyPendingBucketOverlay("daily_duty", warm, startDate, endDate)));
  }

  let legacySnapshot: MhDailyDutyRecord[] = [];
  if (!isRangeMarkedMigratedForDomain("daily_duty", startDate, endDate)) {
    const legacyQuery = buildMhDateRangeQuery(
      MH_DAILY_DUTY_COLLECTION,
      "workingDate",
      startDate,
      endDate
    );
    void getDocs(legacyQuery)
      .then((snap) => {
        const rows: MhDailyDutyRecord[] = [];
        snap.forEach((d) => {
          const data = d.data() as MhDailyDutyRecord;
          if (data && (data.id || d.id)) rows.push(data.id ? data : { ...data, id: d.id });
        });
        legacySnapshot = rows;
      })
      .catch(() => {
        // non-blocking
      });
  }

  const lowerBound = startDate ? `daily_duty_${startDate}_` : "daily_duty_";
  const upperBound = endDate ? `daily_duty_${endDate}_\uf8ff` : "daily_duty_\uf8ff";
  const bucketQuery = query(
    collection(dbForklift, MH_DAILY_BUCKETS_COLLECTION),
    where("id", ">=", lowerBound),
    where("id", "<=", upperBound)
  );
  const unsub = onSnapshot(
    bucketQuery,
    (snapshot) => {
      if (isDisposed) return;
      const bucketRecords: MhDailyDutyRecord[] = [];
      const deletedIds: Record<string, string> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as {
          domain?: string;
          items?: Record<string, MhDailyDutyRecord>;
          deletedIds?: Record<string, string>;
        };
        if (!data || data.domain !== "daily_duty") return;
        if (data.deletedIds) Object.assign(deletedIds, data.deletedIds);
        if (data.items) {
          for (const [recId, rec] of Object.entries(data.items)) {
            if (rec) bucketRecords.push(rec.id ? rec : { ...rec, id: recId });
          }
        }
      });
      const sorted = sortMhDailyDuties(
        mergeHybridBucketAndLegacyRecords(
          "daily_duty",
          legacySnapshot,
          {
            records: bucketRecords,
            deletedIds,
            bucketDocCount: snapshot.size,
            fromCache: snapshot.metadata.fromCache,
          },
          startDate,
          endDate
        )
      );
      if (isScoped) {
        setMhCache(cacheKey, sorted);
      } else if (sorted.length > 0 || !snapshot.metadata.fromCache) {
        saveCachedMhDailyDuties(sorted);
        setMhCache(MH_DAILY_DUTY_COLLECTION, sorted);
      }
      onData(sorted);
    },
    (error) => {
      if (isDisposed) return;
      checkAndMarkForkliftQuotaError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, MH_DAILY_BUCKETS_COLLECTION);
      } catch {
        // surfaced via onError
      }
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, () => {
    isDisposed = true;
    unsub();
  });
}

export async function saveMhDailyDutyToCloud(
  record: Partial<MhDailyDutyRecord> & { workingDate: string; employeeName: string }
): Promise<boolean> {
  const payload = sanitizeMhDailyDutyPayload(record);
  const dateYmd = normalizeBucketDateYmd(payload.workingDate || payload.createdAt);
  const cached = loadCachedMhDailyDuties();
  const nextCache = [payload, ...cached.filter((item) => item.id !== payload.id)];
  saveCachedMhDailyDuties(nextCache);
  enqueueMhBucketUpsert("daily_duty", dateYmd, payload);
  invalidateForkliftMemoryCache(MH_DAILY_DUTY_COLLECTION);
  return true;
}

export async function saveMhDailyDutiesBatchToCloud(
  records: Array<Partial<MhDailyDutyRecord> & { workingDate: string; employeeName: string }>
): Promise<boolean> {
  if (records.length === 0) return true;
  const payloads = records.map(sanitizeMhDailyDutyPayload);
  const payloadIds = new Set(payloads.map((p) => p.id));
  const cached = loadCachedMhDailyDuties();
  const nextCache = [...payloads, ...cached.filter((item) => !payloadIds.has(item.id))];
  saveCachedMhDailyDuties(nextCache);
  enqueueMhBucketUpsertsBatch(
    "daily_duty",
    payloads.map((p) => ({
      dateYmd: normalizeBucketDateYmd(p.workingDate || p.createdAt),
      record: p,
    }))
  );
  invalidateForkliftMemoryCache(MH_DAILY_DUTY_COLLECTION);
  return true;
}

export async function deleteMhDailyDutyFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const cached = loadCachedMhDailyDuties();
  const targetRec =
    cached.find((item) => item.id === cleanId) ||
    getMergedMhMemoryRecords<MhDailyDutyRecord>(MH_DAILY_DUTY_COLLECTION).find(
      (item) => item.id === cleanId
    );
  const fallbackDate = normalizeBucketDateYmd(
    targetRec?.workingDate || targetRec?.createdAt
  );
  saveCachedMhDailyDuties(cached.filter((item) => item.id !== cleanId));
  enqueueMhBucketDelete("daily_duty", cleanId, fallbackDate);
  invalidateForkliftMemoryCache(MH_DAILY_DUTY_COLLECTION);
  return true;
}

// ============================================================================
// 6. Delivery Points & Gates (mh_delivery_points) Cloud & Local Cache
// ============================================================================
const MH_DELIVERY_POINTS_CACHE_KEY = "tmt_mh_delivery_points_cache_v1";

function buildMhDeliveryPointDocId(deliveryPoint: string, gate: string): string {
  const raw = `${deliveryPoint.trim()}__${gate.trim()}`.toLowerCase();
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  const asciiPart = raw.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 48);
  return sanitizeDocId(`DP_${asciiPart || "point"}_${hash.toString(36)}`);
}

function sanitizeMhDeliveryPointPayload(
  r: Partial<MhDeliveryPointRecord> & { deliveryPoint: string }
): MhDeliveryPointRecord {
  const { timestamp } = formatForkliftNowTimestamp();
  const cleanPoint = String(r.deliveryPoint || "").trim().slice(0, 128);
  const cleanGate = String(r.gate ?? "-").trim().slice(0, 64) || "-";
  const docId = sanitizeDocId(r.id || buildMhDeliveryPointDocId(cleanPoint, cleanGate));

  return stripUndefinedDeep({
    id: docId,
    deliveryPoint: cleanPoint,
    gate: cleanGate,
    createdAt: String(r.createdAt || timestamp).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhDeliveryPoints(items: MhDeliveryPointRecord[]): MhDeliveryPointRecord[] {
  return [...items].sort((a, b) => {
    const pCmp = a.deliveryPoint.localeCompare(b.deliveryPoint, "th", { numeric: true });
    if (pCmp !== 0) return pCmp;
    return a.gate.localeCompare(b.gate, "th", { numeric: true });
  });
}

export function extractUniqueDeliveryPointNames(items: MhDeliveryPointRecord[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const item of items) {
    const name = String(item.deliveryPoint || "").trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

export function loadCachedMhDeliveryPoints(): MhDeliveryPointRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MH_DELIVERY_POINTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortMhDeliveryPoints(parsed) : [];
  } catch {
    return [];
  }
}

export function saveCachedMhDeliveryPoints(records: MhDeliveryPointRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MH_DELIVERY_POINTS_CACHE_KEY,
      JSON.stringify(sortMhDeliveryPoints(records))
    );
  } catch {
    // ignore storage quota error
  }
}

export async function fetchMhDeliveryPointsOnce(
  forceRefresh = false
): Promise<MhDeliveryPointRecord[]> {
  if (!forceRefresh) {
    const cached = getFreshMhCache<MhDeliveryPointRecord[]>(MH_DELIVERY_POINTS_COLLECTION);
    if (cached) return cached;
  }
  try {
    const snap = await getDocs(collection(dbForklift, MH_DELIVERY_POINTS_COLLECTION));
    const records: MhDeliveryPointRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhDeliveryPointRecord;
      if (data && data.id && data.deliveryPoint) {
        records.push(data);
      }
    });
    const sorted = sortMhDeliveryPoints(records);
    if (sorted.length > 0) {
      saveCachedMhDeliveryPoints(sorted);
      setMhCache(MH_DELIVERY_POINTS_COLLECTION, sorted);
      return sorted;
    }
    const fallback = loadCachedMhDeliveryPoints();
    setMhCache(MH_DELIVERY_POINTS_COLLECTION, fallback);
    return fallback;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MH_DELIVERY_POINTS_COLLECTION);
    return loadCachedMhDeliveryPoints();
  }
}

export function subscribeToMhDeliveryPoints(
  onData: (records: MhDeliveryPointRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const channelKey = "mh_delivery_points_listener";
  if (!forkliftCloudRealtimeEnabled) {
    fetchMhDeliveryPointsOnce(false).then(onData).catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhDeliveryPointRecord[]>(MH_DELIVERY_POINTS_COLLECTION);
  if (warm) onData(warm);

  const colRef = collection(dbForklift, MH_DELIVERY_POINTS_COLLECTION);
  const unsub = onSnapshot(
    colRef,
    (snapshot) => {
      const records: MhDeliveryPointRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MhDeliveryPointRecord;
        if (data && data.id && data.deliveryPoint) {
          records.push(data);
        }
      });
      const sorted = sortMhDeliveryPoints(records);
      if (sorted.length > 0 || !snapshot.metadata.fromCache) {
        saveCachedMhDeliveryPoints(sorted);
        setMhCache(MH_DELIVERY_POINTS_COLLECTION, sorted);
      }
      onData(sorted);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, MH_DELIVERY_POINTS_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhDeliveryPointToCloud(
  record: Partial<MhDeliveryPointRecord> & { deliveryPoint: string }
): Promise<boolean> {
  const payload = sanitizeMhDeliveryPointPayload(record);
  const cached = loadCachedMhDeliveryPoints();
  const nextCache = [payload, ...cached.filter((item) => item.id !== payload.id)];
  saveCachedMhDeliveryPoints(nextCache);

  const docRef = doc(dbForklift, MH_DELIVERY_POINTS_COLLECTION, payload.id);
  return runForkliftFirestoreWriteWithGuard(
    () => setDoc(docRef, payload, { merge: true }),
    OperationType.WRITE,
    `${MH_DELIVERY_POINTS_COLLECTION}/${payload.id}`
  );
}

export async function saveMhDeliveryPointsBatchToCloud(
  records: Array<Partial<MhDeliveryPointRecord> & { deliveryPoint: string }>
): Promise<boolean> {
  if (records.length === 0) return true;
  const payloads = records.map(sanitizeMhDeliveryPointPayload);
  const payloadIds = new Set(payloads.map((p) => p.id));
  const cached = loadCachedMhDeliveryPoints();
  const nextCache = [...payloads, ...cached.filter((item) => !payloadIds.has(item.id))];
  saveCachedMhDeliveryPoints(nextCache);

  if (payloads.length === 1) {
    const docRef = doc(dbForklift, MH_DELIVERY_POINTS_COLLECTION, payloads[0].id);
    return runForkliftFirestoreWriteWithGuard(
      () => setDoc(docRef, payloads[0], { merge: true }),
      OperationType.WRITE,
      `${MH_DELIVERY_POINTS_COLLECTION}/${payloads[0].id}`
    );
  }

  return runForkliftFirestoreWriteWithGuard(
    async () => {
      const batch = writeBatch(dbForklift);
      payloads.forEach((payload) => {
        const docRef = doc(dbForklift, MH_DELIVERY_POINTS_COLLECTION, payload.id);
        batch.set(docRef, payload, { merge: true });
      });
      await batch.commit();
    },
    OperationType.WRITE,
    MH_DELIVERY_POINTS_COLLECTION
  );
}

export async function deleteMhDeliveryPointFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const cached = loadCachedMhDeliveryPoints();
  saveCachedMhDeliveryPoints(cached.filter((item) => item.id !== cleanId));

  const docRef = doc(dbForklift, MH_DELIVERY_POINTS_COLLECTION, cleanId);
  return runForkliftFirestoreWriteWithGuard(
    () => deleteDoc(docRef),
    OperationType.DELETE,
    `${MH_DELIVERY_POINTS_COLLECTION}/${cleanId}`
  );
}

// ============================================================================
// 6B. FG Quick Entry Custom Options (mh_fg_quick_options) Cloud & Local Cache
// ============================================================================
const MH_FG_QUICK_OPTIONS_CACHE_KEY = "tmt_mh_fg_quick_options_cache_v1";

function buildMhFgQuickOptionDocId(optionType: MhFgQuickOptionType, value: string): string {
  const normalized = `${optionType}:${value.trim().toLowerCase()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
  }
  const hashPart = `${h1.toString(36)}${h2.toString(36)}`;
  return sanitizeDocId(`FGOPT_${optionType}_${hashPart}`);
}

export function sanitizeMhFgQuickOptionPayload(
  r: Partial<MhFgQuickOptionRecord> & { optionType: MhFgQuickOptionType; value: string }
): MhFgQuickOptionRecord {
  const { timestamp } = formatForkliftNowTimestamp();
  const cleanType: MhFgQuickOptionType =
    r.optionType === "product" ||
    r.optionType === "origin" ||
    r.optionType === "destination" ||
    r.optionType === "transfer_type"
      ? r.optionType
      : "product";
  const cleanValue = String(r.value || "").trim().slice(0, 160);
  const cleanCreatedBy = r.createdBy ? String(r.createdBy).trim().slice(0, 128) : undefined;
  const hasDefaultTransferType = r.defaultTransferType !== undefined;
  const cleanDefaultTransferType = hasDefaultTransferType
    ? String(r.defaultTransferType || "").trim().slice(0, 100)
    : undefined;
  const docId = sanitizeDocId(r.id || buildMhFgQuickOptionDocId(cleanType, cleanValue));

  return stripUndefinedDeep({
    id: docId,
    optionType: cleanType,
    value: cleanValue,
    defaultTransferType: hasDefaultTransferType ? cleanDefaultTransferType : undefined,
    createdBy: cleanCreatedBy || undefined,
    createdAt: String(r.createdAt || timestamp).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhFgQuickOptions(items: MhFgQuickOptionRecord[]): MhFgQuickOptionRecord[] {
  return [...items].sort((a, b) => {
    const typeCmp = a.optionType.localeCompare(b.optionType);
    if (typeCmp !== 0) return typeCmp;
    return a.value.localeCompare(b.value, "th", { numeric: true });
  });
}

export function loadCachedMhFgQuickOptions(): MhFgQuickOptionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MH_FG_QUICK_OPTIONS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? sortMhFgQuickOptions(
          parsed.filter(
            (item): item is MhFgQuickOptionRecord =>
              Boolean(item && typeof item.id === "string" && typeof item.value === "string" && item.value.trim())
          )
        )
      : [];
  } catch {
    return [];
  }
}

export function saveCachedMhFgQuickOptions(records: MhFgQuickOptionRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MH_FG_QUICK_OPTIONS_CACHE_KEY,
      JSON.stringify(sortMhFgQuickOptions(records))
    );
  } catch {
    // ignore storage quota error
  }
}

export async function fetchMhFgQuickOptionsOnce(
  forceRefresh = false
): Promise<MhFgQuickOptionRecord[]> {
  if (!forceRefresh) {
    const cached = getFreshMhCache<MhFgQuickOptionRecord[]>(MH_FG_QUICK_OPTIONS_COLLECTION);
    if (cached) return cached;
  }
  try {
    const snap = await getDocs(collection(dbForklift, MH_FG_QUICK_OPTIONS_COLLECTION));
    const records: MhFgQuickOptionRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhFgQuickOptionRecord;
      if (data && data.id && data.optionType && data.value && data.value.trim()) {
        records.push(data);
      }
    });
    const sorted = sortMhFgQuickOptions(records);
    if (sorted.length > 0) {
      saveCachedMhFgQuickOptions(sorted);
      setMhCache(MH_FG_QUICK_OPTIONS_COLLECTION, sorted);
      return sorted;
    }
    const fallback = loadCachedMhFgQuickOptions();
    setMhCache(MH_FG_QUICK_OPTIONS_COLLECTION, fallback);
    return fallback;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MH_FG_QUICK_OPTIONS_COLLECTION);
    return loadCachedMhFgQuickOptions();
  }
}

export function subscribeToMhFgQuickOptions(
  onData: (records: MhFgQuickOptionRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const channelKey = "mh_fg_quick_options_listener";
  if (!forkliftCloudRealtimeEnabled) {
    fetchMhFgQuickOptionsOnce(false).then(onData).catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhFgQuickOptionRecord[]>(MH_FG_QUICK_OPTIONS_COLLECTION);
  if (warm) onData(warm);

  const colRef = collection(dbForklift, MH_FG_QUICK_OPTIONS_COLLECTION);
  const unsub = onSnapshot(
    colRef,
    (snapshot) => {
      const records: MhFgQuickOptionRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MhFgQuickOptionRecord;
        if (data && data.id && data.optionType && data.value && data.value.trim()) {
          records.push(data);
        }
      });
      const sorted = sortMhFgQuickOptions(records);
      if (sorted.length > 0 || !snapshot.metadata.fromCache) {
        saveCachedMhFgQuickOptions(sorted);
        setMhCache(MH_FG_QUICK_OPTIONS_COLLECTION, sorted);
      }
      onData(sorted);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, MH_FG_QUICK_OPTIONS_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhFgQuickOptionsBatchToCloud(
  records: Array<Partial<MhFgQuickOptionRecord> & { optionType: MhFgQuickOptionType; value: string }>
): Promise<MhFgQuickOptionRecord[]> {
  const cleaned = records
    .map((r) => sanitizeMhFgQuickOptionPayload(r))
    .filter((p) => p.value.length > 0);
  if (cleaned.length === 0) return [];

  // Deduplicate by deterministic ID
  const uniqueMap = new Map<string, MhFgQuickOptionRecord>();
  cleaned.forEach((payload) => {
    uniqueMap.set(payload.id, payload);
  });
  const payloads = Array.from(uniqueMap.values());
  const payloadIds = new Set(payloads.map((p) => p.id));

  const cached = loadCachedMhFgQuickOptions();
  const nextCache = sortMhFgQuickOptions([
    ...payloads,
    ...cached.filter((item) => !payloadIds.has(item.id)),
  ]);
  saveCachedMhFgQuickOptions(nextCache);
  setMhCache(MH_FG_QUICK_OPTIONS_COLLECTION, nextCache);

  if (payloads.length === 1) {
    const docRef = doc(dbForklift, MH_FG_QUICK_OPTIONS_COLLECTION, payloads[0].id);
    await runForkliftFirestoreWriteWithGuard(
      () => setDoc(docRef, payloads[0], { merge: true }),
      OperationType.WRITE,
      `${MH_FG_QUICK_OPTIONS_COLLECTION}/${payloads[0].id}`
    );
    return payloads;
  }

  await runForkliftFirestoreWriteWithGuard(
    async () => {
      const batch = writeBatch(dbForklift);
      payloads.forEach((payload) => {
        const docRef = doc(dbForklift, MH_FG_QUICK_OPTIONS_COLLECTION, payload.id);
        batch.set(docRef, payload, { merge: true });
      });
      await batch.commit();
    },
    OperationType.WRITE,
    MH_FG_QUICK_OPTIONS_COLLECTION
  );
  return payloads;
}

// ============================================================================
// 7. Preventive Maintenance Schedule (mh_pm_schedules) Cloud & Local Cache
// ============================================================================
const MH_PM_SCHEDULES_CACHE_KEY = "tmt_mh_pm_schedules_cache_v1";

export function generateNextPmNo(
  existingRecords: MhPmScheduleRecord[],
  targetDate: Date = new Date(),
  reservedNos?: Iterable<string>
): string {
  const safeDate = isNaN(targetDate.getTime()) ? new Date() : targetDate;
  const year = safeDate.getFullYear();
  const month = String(safeDate.getMonth() + 1).padStart(2, "0");
  const prefix = `PM-${year}-${month}-`;

  const existingSet = new Set<string>();
  let maxSeq = 0;

  const inspectCode = (raw?: string) => {
    const code = String(raw || "").trim().toUpperCase();
    if (!code) return;
    existingSet.add(code);
    if (code.startsWith(prefix)) {
      const tail = code.slice(prefix.length);
      const parsed = parseInt(tail, 10);
      if (!isNaN(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  };

  for (const rec of existingRecords) {
    inspectCode(rec.pmNo);
    if (Array.isArray(rec.history)) {
      for (const h of rec.history) {
        inspectCode(h.pmNo);
      }
    }
  }

  if (reservedNos) {
    for (const rNo of reservedNos) {
      inspectCode(rNo);
    }
  }

  let nextSeq = maxSeq + 1;
  let candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;
  while (existingSet.has(candidate)) {
    nextSeq += 1;
    candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;
  }
  return candidate;
}

export function computeNextPmDate(baseDateYmd: string, cycleDays: number): string {
  const safeDays = Math.max(1, Math.min(3650, Math.round(Number(cycleDays) || 30)));
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(baseDateYmd || "").trim());
  const d = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  d.setDate(d.getDate() + safeDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function sanitizeMhPmSchedulePayload(
  r: Partial<MhPmScheduleRecord> & { vehicleId: string }
): MhPmScheduleRecord {
  const { timestamp, dateYmd } = formatForkliftNowTimestamp();
  const cleanVehicleId = String(r.vehicleId || "").trim().slice(0, 64);
  const cleanVehicleNumber = String(r.vehicleNumber || cleanVehicleId).trim().slice(0, 64);
  const cycleDays =
    typeof r.cycleDays === "number" && !isNaN(r.cycleDays) && r.cycleDays > 0
      ? Math.max(1, Math.min(3650, Math.round(r.cycleDays)))
      : undefined;
  const lastPmDate = String(r.lastPmDate || dateYmd).trim().slice(0, 32);
  const rawNextPmDate = r.nextPmDate !== undefined ? String(r.nextPmDate).trim() : "";
  const nextPmDate = rawNextPmDate
    ? rawNextPmDate.slice(0, 32)
    : cycleDays
    ? computeNextPmDate(lastPmDate, cycleDays)
    : "";
  const docId = sanitizeDocId(r.id || `PM_${cleanVehicleId}_${Date.now()}`);

  const cycleMileageKm =
    typeof r.cycleMileageKm === "number" && !isNaN(r.cycleMileageKm) && r.cycleMileageKm > 0
      ? Math.round(r.cycleMileageKm)
      : undefined;
  const startMileageKm =
    typeof r.startMileageKm === "number" && !isNaN(r.startMileageKm) && r.startMileageKm >= 0
      ? Math.round(r.startMileageKm)
      : undefined;
  const targetMileageKm =
    typeof r.targetMileageKm === "number" && !isNaN(r.targetMileageKm) && r.targetMileageKm > 0
      ? Math.round(r.targetMileageKm)
      : cycleMileageKm !== undefined
      ? (startMileageKm ?? 0) + cycleMileageKm
      : undefined;
  const currentMileageKm =
    typeof r.currentMileageKm === "number" && !isNaN(r.currentMileageKm) && r.currentMileageKm >= 0
      ? Math.round(r.currentMileageKm)
      : undefined;
  const mileageDueDate =
    r.mileageDueDate && String(r.mileageDueDate).trim()
      ? String(r.mileageDueDate).trim().slice(0, 32)
      : undefined;

  const cleanPmNo =
    r.pmNo && String(r.pmNo).trim()
      ? String(r.pmNo).trim().toUpperCase().slice(0, 64)
      : undefined;

  const safeHistory: MhPmHistoryEntry[] = Array.isArray(r.history)
    ? r.history.slice(0, 40).map((h, idx) => {
        const safeZoneSnapshots: MhPm3dZoneSnapshot[] | undefined = Array.isArray(
          h.pm3dSummary?.zoneSnapshots
        )
          ? h.pm3dSummary.zoneSnapshots.slice(0, 20).map((zs) =>
              stripUndefinedDeep({
                zoneId: String(zs.zoneId || "").slice(0, 64),
                zoneLabel: String(zs.zoneLabel || "").slice(0, 128),
                status:
                  zs.status === "ok" ||
                  zs.status === "issue" ||
                  zs.status === "replaced" ||
                  zs.status === "pending"
                    ? zs.status
                    : "pending",
                cost:
                  typeof zs.cost === "number" && !isNaN(zs.cost) && zs.cost >= 0
                    ? zs.cost
                    : undefined,
                notes: zs.notes ? String(zs.notes).trim().slice(0, 300) : undefined,
                photoCount:
                  typeof zs.photoCount === "number" && !isNaN(zs.photoCount) && zs.photoCount > 0
                    ? Math.min(20, Math.round(zs.photoCount))
                    : undefined,
                itemsSummary: zs.itemsSummary
                  ? String(zs.itemsSummary).trim().slice(0, 240)
                  : undefined,
                linkedRepairNo: zs.linkedRepairNo
                  ? String(zs.linkedRepairNo).trim().slice(0, 64)
                  : undefined,
              })
            )
          : undefined;

        const safePm3dSummary: MhPm3dSummary | undefined = h.pm3dSummary
          ? {
              totalZones: Math.max(0, Math.round(Number(h.pm3dSummary.totalZones) || 0)),
              checkedZones: Math.max(0, Math.round(Number(h.pm3dSummary.checkedZones) || 0)),
              okCount: Math.max(0, Math.round(Number(h.pm3dSummary.okCount) || 0)),
              issueCount: Math.max(0, Math.round(Number(h.pm3dSummary.issueCount) || 0)),
              replacedCount: Math.max(0, Math.round(Number(h.pm3dSummary.replacedCount) || 0)),
              zoneSnapshots: safeZoneSnapshots || [],
            }
          : undefined;

        const safeLinkedRepairNos = Array.isArray(h.linkedRepairNos)
          ? h.linkedRepairNos
              .map((rn) => String(rn || "").trim().slice(0, 64))
              .filter(Boolean)
              .slice(0, 10)
          : undefined;

        const safeModelType: MhPm3dModelType | undefined =
          h.pm3dModelType === "diesel_tractor" ||
          h.pm3dModelType === "ev_tractor" ||
          h.pm3dModelType === "forklift" ||
          h.pm3dModelType === "trailer"
            ? h.pm3dModelType
            : undefined;

        return stripUndefinedDeep({
          id: String(h.id || `PMH-${idx + 1}`).slice(0, 64),
          pmNo: h.pmNo ? String(h.pmNo).trim().toUpperCase().slice(0, 64) : undefined,
          completedDate: String(h.completedDate || dateYmd).trim().slice(0, 32),
          previousDueDate: h.previousDueDate ? String(h.previousDueDate).trim().slice(0, 32) : undefined,
          nextDueDate: h.nextDueDate ? String(h.nextDueDate).trim().slice(0, 32) : undefined,
          performedBy: String(h.performedBy || "-").trim().slice(0, 128),
          operatingHours:
            typeof h.operatingHours === "number" && !isNaN(h.operatingHours)
              ? Math.max(0, h.operatingHours)
              : undefined,
          mileageKm:
            typeof h.mileageKm === "number" && !isNaN(h.mileageKm)
              ? Math.max(0, h.mileageKm)
              : undefined,
          cost:
            typeof h.cost === "number" && !isNaN(h.cost) ? Math.max(0, h.cost) : undefined,
          notes: h.notes ? String(h.notes).trim().slice(0, 500) : undefined,
          recordedAt: String(h.recordedAt || timestamp).slice(0, 64),
          pm3dModelType: safeModelType,
          pm3dCoupledTrailer:
            typeof h.pm3dCoupledTrailer === "boolean" ? h.pm3dCoupledTrailer : undefined,
          pm3dSummary: safePm3dSummary,
          linkedRepairNos:
            safeLinkedRepairNos && safeLinkedRepairNos.length > 0
              ? safeLinkedRepairNos
              : undefined,
        });
      })
    : [];

  return stripUndefinedDeep({
    id: docId,
    pmNo: cleanPmNo,
    vehicleId: cleanVehicleId,
    vehicleNumber: cleanVehicleNumber,
    vehicleType: String(
      resolveVehicleType({
        vehicleId: cleanVehicleId,
        number: cleanVehicleNumber,
        vehicleDescription: r.vehicleDescription,
        vehicleType: r.vehicleType || "Forklift",
      })
    ).slice(0, 64),
    vehicleDescription: r.vehicleDescription
      ? String(r.vehicleDescription).trim().slice(0, 256)
      : undefined,
    pmTitle: String(r.pmTitle || r.pmCategory || "PM เชิงป้องกันตามรอบ").trim().slice(0, 128),
    pmCategory: String(r.pmCategory || MH_PM_CATEGORIES[0]).trim().slice(0, 128),
    cycleDays,
    cycleHours:
      typeof r.cycleHours === "number" && !isNaN(r.cycleHours) && r.cycleHours > 0
        ? Math.round(r.cycleHours)
        : undefined,
    currentHours:
      typeof r.currentHours === "number" && !isNaN(r.currentHours) && r.currentHours >= 0
        ? Math.round(r.currentHours)
        : undefined,
    cycleMileageKm,
    startMileageKm,
    targetMileageKm,
    currentMileageKm,
    mileageDueDate,
    lastPmDate,
    nextPmDate: nextPmDate || undefined,
    warningDaysBefore:
      typeof r.warningDaysBefore === "number" && !isNaN(r.warningDaysBefore)
        ? Math.max(1, Math.min(90, Math.round(r.warningDaysBefore)))
        : 7,
    responsibleTech: String(r.responsibleTech || "ทีมช่างซ่อมบำรุง").trim().slice(0, 128),
    checklistSummary: r.checklistSummary
      ? String(r.checklistSummary).trim().slice(0, 500)
      : undefined,
    estimatedCost:
      typeof r.estimatedCost === "number" && !isNaN(r.estimatedCost) && r.estimatedCost >= 0
        ? r.estimatedCost
        : undefined,
    scheduleStatus: r.scheduleStatus === "Paused" ? "Paused" : "Active",
    notes: r.notes ? String(r.notes).trim().slice(0, 500) : undefined,
    history: safeHistory,
    createdAt: String(r.createdAt || timestamp).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhPmSchedules(items: MhPmScheduleRecord[]): MhPmScheduleRecord[] {
  return [...items].sort((a, b) => {
    if (a.scheduleStatus !== b.scheduleStatus) {
      return a.scheduleStatus === "Active" ? -1 : 1;
    }
    const dateA = a.mileageDueDate || a.nextPmDate || "9999-99-99";
    const dateB = b.mileageDueDate || b.nextPmDate || "9999-99-99";
    const dateCmp = dateA.localeCompare(dateB);
    if (dateCmp !== 0) return dateCmp;
    return (a.vehicleId || "").localeCompare(b.vehicleId || "", "th", { numeric: true });
  });
}

export function loadCachedMhPmSchedules(): MhPmScheduleRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MH_PM_SCHEDULES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortMhPmSchedules(parsed) : [];
  } catch {
    return [];
  }
}

export function saveCachedMhPmSchedules(records: MhPmScheduleRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MH_PM_SCHEDULES_CACHE_KEY,
      JSON.stringify(sortMhPmSchedules(records))
    );
  } catch {
    // ignore storage quota error
  }
}

export async function fetchMhPmSchedulesOnce(
  forceRefresh = false
): Promise<MhPmScheduleRecord[]> {
  if (!forceRefresh) {
    const cached = getFreshMhCache<MhPmScheduleRecord[]>(MH_PM_SCHEDULES_COLLECTION);
    if (cached && cached.length > 0) return cached;
  }

  const recoverPmSchedulesFallback = async (): Promise<MhPmScheduleRecord[]> => {
    const idbDocs = await fetchMhCollectionFromIndexedDbCache<MhPmScheduleRecord>(
      MH_PM_SCHEDULES_COLLECTION,
      "nextPmDate"
    );
    if (idbDocs.length > 0) {
      const validIdb = idbDocs
        .filter((d) => Boolean(d && d.id && d.vehicleId))
        .map((d) => ({
          ...d,
          history: Array.isArray(d.history) ? d.history : [],
        }));
      if (validIdb.length > 0) {
        const sortedIdb = sortMhPmSchedules(validIdb);
        saveCachedMhPmSchedules(sortedIdb);
        setMhCache(MH_PM_SCHEDULES_COLLECTION, sortedIdb);
        return sortedIdb;
      }
    }
    const memFallback = getAnyMhCache<MhPmScheduleRecord[]>(MH_PM_SCHEDULES_COLLECTION);
    if (memFallback && memFallback.length > 0) return memFallback;
    return loadCachedMhPmSchedules();
  };

  if (isForkliftQuotaLimited() && !forceRefresh) {
    return recoverPmSchedulesFallback();
  }

  try {
    const snap = await withForkliftTimeout(
      getDocs(collection(dbForklift, MH_PM_SCHEDULES_COLLECTION)),
      12000,
      "getDocs(mh_pm_schedules)"
    );
    const records: MhPmScheduleRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhPmScheduleRecord;
      if (data && (data.id || docSnap.id) && data.vehicleId) {
        records.push({
          ...data,
          id: data.id || docSnap.id,
          history: Array.isArray(data.history) ? data.history : [],
        });
      }
    });
    const sorted = sortMhPmSchedules(records);
    if (sorted.length > 0) {
      saveCachedMhPmSchedules(sorted);
      setMhCache(MH_PM_SCHEDULES_COLLECTION, sorted);
      return sorted;
    }
    const fallback = await recoverPmSchedulesFallback();
    setMhCache(MH_PM_SCHEDULES_COLLECTION, fallback);
    return fallback;
  } catch (error) {
    checkAndMarkForkliftQuotaError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, MH_PM_SCHEDULES_COLLECTION);
    } catch {
      // Fallback to cached records
    }
    return recoverPmSchedulesFallback();
  }
}

export function subscribeToMhPmSchedules(
  onData: (records: MhPmScheduleRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const channelKey = "mh_pm_schedules_listener";
  if (!forkliftCloudRealtimeEnabled) {
    fetchMhPmSchedulesOnce(false).then(onData).catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhPmScheduleRecord[]>(MH_PM_SCHEDULES_COLLECTION);
  if (warm && warm.length > 0) {
    onData(warm);
  } else {
    const localWarm = loadCachedMhPmSchedules();
    if (localWarm.length > 0) onData(localWarm);
  }

  const colRef = collection(dbForklift, MH_PM_SCHEDULES_COLLECTION);
  const unsub = onSnapshot(
    colRef,
    (snapshot) => {
      const records: MhPmScheduleRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MhPmScheduleRecord;
        if (data && (data.id || docSnap.id) && data.vehicleId) {
          records.push({
            ...data,
            id: data.id || docSnap.id,
            history: Array.isArray(data.history) ? data.history : [],
          });
        }
      });
      const sorted = sortMhPmSchedules(records);
      if (sorted.length > 0 || !snapshot.metadata.fromCache) {
        saveCachedMhPmSchedules(sorted);
        setMhCache(MH_PM_SCHEDULES_COLLECTION, sorted);
      }
      onData(sorted);
    },
    (error) => {
      checkAndMarkForkliftQuotaError(error);
      handleFirestoreError(error, OperationType.LIST, MH_PM_SCHEDULES_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhPmScheduleToCloud(
  record: Partial<MhPmScheduleRecord> & { vehicleId: string }
): Promise<boolean> {
  const payload = sanitizeMhPmSchedulePayload(record);
  const cached = loadCachedMhPmSchedules();
  const nextCache = [payload, ...cached.filter((item) => item.id !== payload.id)];
  saveCachedMhPmSchedules(nextCache);

  const docRef = doc(dbForklift, MH_PM_SCHEDULES_COLLECTION, payload.id);
  return runForkliftFirestoreWriteWithGuard(
    () => setDoc(docRef, payload, { merge: true }),
    OperationType.WRITE,
    `${MH_PM_SCHEDULES_COLLECTION}/${payload.id}`
  );
}

export async function saveMhPmSchedulesBatchToCloud(
  records: Array<Partial<MhPmScheduleRecord> & { vehicleId: string }>
): Promise<boolean> {
  if (records.length === 0) return true;
  const payloads = records.map(sanitizeMhPmSchedulePayload);
  const payloadIds = new Set(payloads.map((p) => p.id));
  const cached = loadCachedMhPmSchedules();
  const nextCache = [...payloads, ...cached.filter((item) => !payloadIds.has(item.id))];
  saveCachedMhPmSchedules(nextCache);

  if (payloads.length === 1) {
    const docRef = doc(dbForklift, MH_PM_SCHEDULES_COLLECTION, payloads[0].id);
    return runForkliftFirestoreWriteWithGuard(
      () => setDoc(docRef, payloads[0], { merge: true }),
      OperationType.WRITE,
      `${MH_PM_SCHEDULES_COLLECTION}/${payloads[0].id}`
    );
  }

  return runForkliftFirestoreWriteWithGuard(
    async () => {
      const batch = writeBatch(dbForklift);
      payloads.forEach((payload) => {
        const docRef = doc(dbForklift, MH_PM_SCHEDULES_COLLECTION, payload.id);
        batch.set(docRef, payload, { merge: true });
      });
      await batch.commit();
    },
    OperationType.WRITE,
    MH_PM_SCHEDULES_COLLECTION
  );
}

export async function deleteMhPmScheduleFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const cached = loadCachedMhPmSchedules();
  saveCachedMhPmSchedules(cached.filter((item) => item.id !== cleanId));

  const docRef = doc(dbForklift, MH_PM_SCHEDULES_COLLECTION, cleanId);
  return runForkliftFirestoreWriteWithGuard(
    () => deleteDoc(docRef),
    OperationType.DELETE,
    `${MH_PM_SCHEDULES_COLLECTION}/${cleanId}`
  );
}

// ============================================================================
// 8. Pre-Start Daily Inspection (mh_prestart_inspections) Cloud & Local Cache
// ============================================================================
const MH_PRESTART_INSPECTIONS_CACHE_KEY = "tmt_mh_prestart_inspections_cache_v1";

function sanitizeMhPreStartInspectionPayload(
  r: Partial<MhPreStartInspectionRecord> & { vehicleId: string }
): MhPreStartInspectionRecord {
  const { timestamp, dateYmd } = formatForkliftNowTimestamp();
  const docId = sanitizeDocId(r.id || `INS-${Date.now()}`);
  const cleanVehicleId = String(r.vehicleId || "").trim().slice(0, 64);
  const safeHours =
    typeof r.operatingHours === "number" && !isNaN(r.operatingHours)
      ? Math.max(0, Math.round(r.operatingHours))
      : 0;
  const safeMileage =
    typeof r.mileageKm === "number" && !isNaN(r.mileageKm)
      ? Math.max(0, Math.round(r.mileageKm))
      : safeHours;

  let totalImageChars = 0;
  const MAX_ITEM_IMAGE_CHARS = 120_000;
  const MAX_TOTAL_IMAGE_CHARS = 650_000;

  const sanitizeOptionalImageSrc = (rawValue: unknown): string | undefined => {
    if (typeof rawValue !== "string") return undefined;
    const trimmedImg = rawValue.trim();
    const isSafeSrc =
      trimmedImg.startsWith("data:image/") ||
      trimmedImg.startsWith("https://") ||
      trimmedImg.startsWith("http://") ||
      trimmedImg.startsWith("/");
    if (
      isSafeSrc &&
      trimmedImg.length > 0 &&
      trimmedImg.length <= MAX_ITEM_IMAGE_CHARS &&
      totalImageChars + trimmedImg.length <= MAX_TOTAL_IMAGE_CHARS
    ) {
      totalImageChars += trimmedImg.length;
      return trimmedImg;
    }
    return undefined;
  };

  const safeItems: MhPreStartChecklistItem[] = Array.isArray(r.items)
    ? r.items.slice(0, 60).map((it, idx) => {
        // Prioritize preserving defect evidence photo before reference photo within doc budget
        const safeAbnormalPhotoUrl = sanitizeOptionalImageSrc(it.abnormalPhotoUrl);
        const safeImageUrl = sanitizeOptionalImageSrc(it.imageUrl);
        return stripUndefinedDeep({
          id: String(it.id || `item-${idx}`).slice(0, 64),
          categoryThai: String(it.categoryThai || "-").trim().slice(0, 200),
          categoryEnglish: String(it.categoryEnglish || "").trim().slice(0, 200),
          status: it.status === "Fail" || it.status === "NA" ? it.status : "Pass",
          remark: it.remark ? String(it.remark).trim().slice(0, 300) : undefined,
          imageUrl: safeImageUrl,
          abnormalPhotoUrl: safeAbnormalPhotoUrl,
          isCustom: typeof it.isCustom === "boolean" ? it.isCustom : undefined,
          sectionId: typeof it.sectionId === "string" && it.sectionId.trim() ? it.sectionId.trim().slice(0, 32) : undefined,
          sectionTitle: typeof it.sectionTitle === "string" && it.sectionTitle.trim() ? it.sectionTitle.trim().slice(0, 128) : undefined,
        });
      })
    : [];

  return stripUndefinedDeep({
    id: docId,
    vehicleId: cleanVehicleId,
    vehicleDescription: String(r.vehicleDescription || cleanVehicleId).trim().slice(0, 256),
    operatorName: String(r.operatorName || "WMS Operator").trim().slice(0, 128),
    shift: String(r.shift || "Shift 1 (08:00 - 16:00)").trim().slice(0, 64),
    operatingHours: safeHours,
    mileageKm: safeMileage,
    items: safeItems,
    overallResult:
      r.overallResult && r.overallResult.includes("Grounded")
        ? "Grounded / Needs Repair (งดใช้ชั่วคราว)"
        : "Passed (พร้อมใช้งาน)",
    inspectorSignature: String(r.inspectorSignature || r.operatorName || "WMS Operator")
      .trim()
      .slice(0, 128),
    inspectionDate: String(r.inspectionDate || dateYmd).trim().slice(0, 32),
    createdAt: String(r.createdAt || timestamp.slice(0, 16)).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
    supervisorConfirmed: typeof r.supervisorConfirmed === "boolean" ? r.supervisorConfirmed : undefined,
    supervisorConfirmedBy:
      typeof r.supervisorConfirmedBy === "string" && r.supervisorConfirmedBy.trim()
        ? r.supervisorConfirmedBy.trim().slice(0, 128)
        : undefined,
    supervisorConfirmedById:
      typeof r.supervisorConfirmedById === "string" && r.supervisorConfirmedById.trim()
        ? r.supervisorConfirmedById.trim().slice(0, 64)
        : undefined,
    supervisorConfirmedAt:
      typeof r.supervisorConfirmedAt === "string" && r.supervisorConfirmedAt.trim()
        ? r.supervisorConfirmedAt.trim().slice(0, 64)
        : undefined,
    supervisorComment:
      typeof r.supervisorComment === "string" && r.supervisorComment.trim()
        ? r.supervisorComment.trim().slice(0, 400)
        : undefined,
  });
}

function sortMhPreStartInspections(
  items: MhPreStartInspectionRecord[]
): MhPreStartInspectionRecord[] {
  return [...items].sort((a, b) => {
    const dtA = a.inspectionDate || a.createdAt || "";
    const dtB = b.inspectionDate || b.createdAt || "";
    if (dtA !== dtB) return dtB.localeCompare(dtA);
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });
}

export function loadCachedMhPreStartInspections(): MhPreStartInspectionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MH_PRESTART_INSPECTIONS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortMhPreStartInspections(parsed) : [];
  } catch {
    return [];
  }
}

export function saveCachedMhPreStartInspections(
  records: MhPreStartInspectionRecord[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MH_PRESTART_INSPECTIONS_CACHE_KEY,
      JSON.stringify(sortMhPreStartInspections(records))
    );
  } catch {
    // ignore storage quota error
  }
}

export async function fetchMhPreStartInspectionsOnce(
  optionsOrForce: boolean | MhDateRangeQueryOptions = false
): Promise<MhPreStartInspectionRecord[]> {
  const { startDate, endDate, forceRefresh } = normalizeMhFetchArgs(optionsOrForce);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_PRESTART_INSPECTIONS_COLLECTION, startDate, endDate);
  const getDateYmd = (r: MhPreStartInspectionRecord) =>
    (r.inspectionDate || r.createdAt || "").slice(0, 10);

  const normalizeInspectionDoc = (
    data: MhPreStartInspectionRecord
  ): MhPreStartInspectionRecord => ({
    ...data,
    mileageKm:
      typeof data.mileageKm === "number" && !isNaN(data.mileageKm)
        ? data.mileageKm
        : Number(data.operatingHours) || 0,
    items: Array.isArray(data.items) ? data.items : [],
  });

  if (!forceRefresh) {
    const exactCached = getFreshMhCache<MhPreStartInspectionRecord[]>(cacheKey);
    if (exactCached && exactCached.length > 0) {
      return sortMhPreStartInspections(
        applyPendingBucketOverlay("prestart", exactCached, startDate, endDate)
      );
    }
    if (isScoped) {
      const fullCached = getFreshMhCache<MhPreStartInspectionRecord[]>(
        MH_PRESTART_INSPECTIONS_COLLECTION
      );
      if (fullCached && fullCached.length > 0) {
        return sortMhPreStartInspections(
          applyPendingBucketOverlay(
            "prestart",
            filterItemsByDateRange(fullCached, getDateYmd, startDate, endDate),
            startDate,
            endDate
          )
        );
      }
    }
  }

  const recoverPreStartFallback = async (): Promise<MhPreStartInspectionRecord[]> => {
    const [bucketCache, idbDocs] = await Promise.all([
      fetchMhDailyBuckets<MhPreStartInspectionRecord>("prestart", {
        startDate,
        endDate,
        preferCacheOnly: true,
      }),
      fetchMhCollectionFromIndexedDbCache<MhPreStartInspectionRecord>(
        MH_PRESTART_INSPECTIONS_COLLECTION,
        "inspectionDate",
        startDate,
        endDate,
        getDateYmd
      ),
    ]);
    if (bucketCache.records.length > 0 || idbDocs.length > 0) {
      const mergedIdb = sortMhPreStartInspections(
        mergeHybridBucketAndLegacyRecords(
          "prestart",
          idbDocs.filter((d) => Boolean(d && d.id && d.vehicleId)).map(normalizeInspectionDoc),
          {
            ...bucketCache,
            records: bucketCache.records
              .filter((d) => Boolean(d && d.id && d.vehicleId))
              .map(normalizeInspectionDoc),
          },
          startDate,
          endDate
        )
      );
      if (mergedIdb.length > 0) {
        setMhCache(cacheKey, mergedIdb);
        return mergedIdb;
      }
    }
    const exactFallback = getAnyMhCache<MhPreStartInspectionRecord[]>(cacheKey);
    if (exactFallback && exactFallback.length > 0) {
      return sortMhPreStartInspections(
        applyPendingBucketOverlay("prestart", exactFallback, startDate, endDate)
      );
    }
    const mergedMem = getMergedMhMemoryRecords<MhPreStartInspectionRecord>(
      MH_PRESTART_INSPECTIONS_COLLECTION
    );
    if (mergedMem.length > 0) {
      return sortMhPreStartInspections(
        applyPendingBucketOverlay(
          "prestart",
          filterItemsByDateRange(mergedMem, getDateYmd, startDate, endDate),
          startDate,
          endDate
        )
      );
    }
    const fallback = loadCachedMhPreStartInspections();
    return sortMhPreStartInspections(
      applyPendingBucketOverlay(
        "prestart",
        isScoped ? filterItemsByDateRange(fallback, getDateYmd, startDate, endDate) : fallback,
        startDate,
        endDate
      )
    );
  };

  if (isForkliftQuotaLimited() && !forceRefresh) {
    return recoverPreStartFallback();
  }

  try {
    const skipLegacy = isRangeMarkedMigratedForDomain("prestart", startDate, endDate);
    const bucketPromise = fetchMhDailyBuckets<MhPreStartInspectionRecord>("prestart", {
      startDate,
      endDate,
    });
    const legacyPromise = skipLegacy
      ? Promise.resolve<MhPreStartInspectionRecord[]>([])
      : (async () => {
          const targetQuery = buildMhDateRangeQuery(
            MH_PRESTART_INSPECTIONS_COLLECTION,
            "inspectionDate",
            startDate,
            endDate
          );
          const snap = await withForkliftTimeout(
            getDocs(targetQuery),
            12000,
            "getDocs(mh_prestart_inspections)"
          );
          const records: MhPreStartInspectionRecord[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as MhPreStartInspectionRecord;
            if (data && (data.id || docSnap.id) && data.vehicleId) {
              records.push(
                normalizeInspectionDoc({
                  ...data,
                  id: data.id || docSnap.id,
                })
              );
            }
          });
          return records;
        })();

    const [bucketRes, legacyRes] = await Promise.allSettled([bucketPromise, legacyPromise]);
    const rawBucket =
      bucketRes.status === "fulfilled"
        ? bucketRes.value
        : { records: [], deletedIds: {}, bucketDocCount: 0, fromCache: true };
    const bucketData = {
      ...rawBucket,
      records: rawBucket.records
        .filter((d) => Boolean(d && d.id && d.vehicleId))
        .map(normalizeInspectionDoc),
    };

    let legacyRecords: MhPreStartInspectionRecord[] = [];
    if (legacyRes.status === "fulfilled") {
      legacyRecords = legacyRes.value;
    } else {
      checkAndMarkForkliftQuotaError(legacyRes.reason);
      try {
        handleFirestoreError(
          legacyRes.reason,
          OperationType.LIST,
          MH_PRESTART_INSPECTIONS_COLLECTION
        );
      } catch {
        // continue with fallback
      }
      const idbLegacy = await fetchMhCollectionFromIndexedDbCache<MhPreStartInspectionRecord>(
        MH_PRESTART_INSPECTIONS_COLLECTION,
        "inspectionDate",
        startDate,
        endDate,
        getDateYmd
      );
      legacyRecords = idbLegacy
        .filter((d) => Boolean(d && d.id && d.vehicleId))
        .map(normalizeInspectionDoc);
    }

    const sorted = sortMhPreStartInspections(
      mergeHybridBucketAndLegacyRecords(
        "prestart",
        legacyRecords,
        bucketData,
        startDate,
        endDate
      )
    );
    if (sorted.length > 0) {
      if (isScoped) {
        setMhCache(cacheKey, sorted);
      } else {
        saveCachedMhPreStartInspections(sorted);
        setMhCache(MH_PRESTART_INSPECTIONS_COLLECTION, sorted);
      }
      return sorted;
    }
    const fallback = await recoverPreStartFallback();
    if (fallback.length > 0) return fallback;
    setMhCache(cacheKey, sorted);
    return sorted;
  } catch (error) {
    checkAndMarkForkliftQuotaError(error);
    try {
      handleFirestoreError(error, OperationType.LIST, MH_PRESTART_INSPECTIONS_COLLECTION);
    } catch {
      // Fallback to cached records
    }
    return recoverPreStartFallback();
  }
}

export function subscribeToMhPreStartInspections(
  onData: (records: MhPreStartInspectionRecord[]) => void,
  onError?: (error: unknown) => void,
  options?: MhDateRangeQueryOptions
): () => void {
  const channelKey = "mh_prestart_inspections_listener";
  const { startDate, endDate } = normalizeMhFetchArgs(options);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_PRESTART_INSPECTIONS_COLLECTION, startDate, endDate);

  const cached =
    getAnyMhCache<MhPreStartInspectionRecord[]>(cacheKey) ||
    (isScoped
      ? filterItemsByDateRange(
          getAnyMhCache<MhPreStartInspectionRecord[]>(MH_PRESTART_INSPECTIONS_COLLECTION) ||
            loadCachedMhPreStartInspections(),
          (r) => (r.inspectionDate || r.createdAt || "").slice(0, 10),
          startDate,
          endDate
        )
      : loadCachedMhPreStartInspections());
  if (cached.length > 0) {
    onData(
      sortMhPreStartInspections(
        applyPendingBucketOverlay("prestart", cached, startDate, endDate)
      )
    );
  }
  if (!forkliftCloudRealtimeEnabled) {
    fetchMhPreStartInspectionsOnce({ startDate, endDate, forceRefresh: false })
      .then(onData)
      .catch((err) => onError?.(err));
    return () => {};
  }

  const normalizeInspectionDoc = (data: MhPreStartInspectionRecord): MhPreStartInspectionRecord => ({
    ...data,
    mileageKm:
      typeof data.mileageKm === "number" && !isNaN(data.mileageKm)
        ? data.mileageKm
        : Number(data.operatingHours) || 0,
    items: Array.isArray(data.items) ? data.items : [],
  });

  let disposed = false;
  let legacySnapshot: MhPreStartInspectionRecord[] = [];
  if (!isRangeMarkedMigratedForDomain("prestart", startDate, endDate)) {
    const legacyQuery = buildMhDateRangeQuery(
      MH_PRESTART_INSPECTIONS_COLLECTION,
      "inspectionDate",
      startDate,
      endDate
    );
    void getDocs(legacyQuery)
      .then((snap) => {
        const rows: MhPreStartInspectionRecord[] = [];
        snap.forEach((d) => {
          const data = d.data() as MhPreStartInspectionRecord;
          if (data && (data.id || d.id) && data.vehicleId) {
            rows.push(normalizeInspectionDoc({ ...data, id: data.id || d.id }));
          }
        });
        legacySnapshot = rows;
      })
      .catch(() => {
        // non-blocking
      });
  }

  const lowerBound = startDate ? `prestart_${startDate}_` : "prestart_";
  const upperBound = endDate ? `prestart_${endDate}_\uf8ff` : "prestart_\uf8ff";
  const bucketQuery = query(
    collection(dbForklift, MH_DAILY_BUCKETS_COLLECTION),
    where("id", ">=", lowerBound),
    where("id", "<=", upperBound)
  );
  const unsub = onSnapshot(
    bucketQuery,
    (snapshot) => {
      if (disposed) return;
      const bucketRecords: MhPreStartInspectionRecord[] = [];
      const deletedIds: Record<string, string> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as {
          domain?: string;
          items?: Record<string, MhPreStartInspectionRecord>;
          deletedIds?: Record<string, string>;
        };
        if (!data || data.domain !== "prestart") return;
        if (data.deletedIds) Object.assign(deletedIds, data.deletedIds);
        if (data.items) {
          for (const [recId, rec] of Object.entries(data.items)) {
            if (rec && rec.vehicleId) {
              bucketRecords.push(normalizeInspectionDoc(rec.id ? rec : { ...rec, id: recId }));
            }
          }
        }
      });
      const sorted = sortMhPreStartInspections(
        mergeHybridBucketAndLegacyRecords(
          "prestart",
          legacySnapshot,
          {
            records: bucketRecords,
            deletedIds,
            bucketDocCount: snapshot.size,
            fromCache: snapshot.metadata.fromCache,
          },
          startDate,
          endDate
        )
      );
      if (isScoped) {
        setMhCache(cacheKey, sorted);
      } else if (sorted.length > 0 || !snapshot.metadata.fromCache) {
        saveCachedMhPreStartInspections(sorted);
        setMhCache(MH_PRESTART_INSPECTIONS_COLLECTION, sorted);
      }
      onData(sorted);
    },
    (error) => {
      if (disposed) return;
      checkAndMarkForkliftQuotaError(error);
      handleFirestoreError(error, OperationType.LIST, MH_DAILY_BUCKETS_COLLECTION);
      onError?.(error);
    }
  );

  const unregister = registerForkliftFirestoreListener(channelKey, unsub);
  return () => {
    disposed = true;
    unregister();
  };
}

/**
 * Saves a Pre-Start Inspection record into the Daily Bucket Write Buffer and automatically
 * syncs its latest mileageKm into any active PM Schedules for that vehicle.
 */
export async function saveMhPreStartInspectionToCloud(
  record: Partial<MhPreStartInspectionRecord> & { vehicleId: string }
): Promise<{ saved: boolean; duePmSchedules: MhPmScheduleRecord[] }> {
  const payload = sanitizeMhPreStartInspectionPayload(record);
  const dateYmd = normalizeBucketDateYmd(payload.inspectionDate || payload.createdAt);
  const cached = loadCachedMhPreStartInspections();
  const nextCache = [payload, ...cached.filter((item) => item.id !== payload.id)];
  saveCachedMhPreStartInspections(nextCache);

  enqueueMhBucketUpsert("prestart", dateYmd, payload);
  invalidateForkliftMemoryCache(MH_PRESTART_INSPECTIONS_COLLECTION);
  const saved = true;

  // Sync latest mileage to active PM Schedules for this vehicle
  const duePmSchedules: MhPmScheduleRecord[] = [];
  if (payload.mileageKm > 0) {
    try {
      const allSchedules = await fetchMhPmSchedulesOnce();
      const targetVeh = payload.vehicleId.trim().toUpperCase();
      const matchingSchedules = allSchedules.filter(
        (s) => s.scheduleStatus === "Active" && s.vehicleId.trim().toUpperCase() === targetVeh
      );
      for (const sch of matchingSchedules) {
        const targetKm =
          typeof sch.targetMileageKm === "number" && sch.targetMileageKm > 0
            ? sch.targetMileageKm
            : typeof sch.cycleMileageKm === "number" && sch.cycleMileageKm > 0
            ? (sch.startMileageKm ?? 0) + sch.cycleMileageKm
            : undefined;
        const reachedTarget = targetKm !== undefined && payload.mileageKm >= targetKm;
        const updatedSch: MhPmScheduleRecord = {
          ...sch,
          currentMileageKm: Math.max(sch.currentMileageKm ?? 0, payload.mileageKm),
          currentHours:
            payload.operatingHours > 0
              ? Math.max(sch.currentHours ?? 0, payload.operatingHours)
              : sch.currentHours,
          mileageDueDate: reachedTarget
            ? sch.mileageDueDate || payload.inspectionDate
            : sch.mileageDueDate,
        };
        await saveMhPmScheduleToCloud(updatedSch);
        if (reachedTarget) {
          duePmSchedules.push(updatedSch);
        }
      }
    } catch {
      // Ignore secondary sync error
    }
  }

  return { saved, duePmSchedules };
}

/**
 * Supervisor review & confirmation for a vehicle's daily pre-start inspection record.
 */
export async function confirmMhPreStartInspectionBySupervisorToCloud(
  record: MhPreStartInspectionRecord,
  params: {
    supervisorName: string;
    supervisorEmployeeId?: string;
    supervisorComment?: string;
    confirmedAt?: string;
  }
): Promise<{ saved: boolean; updatedRecord: MhPreStartInspectionRecord }> {
  const now = new Date();
  const localStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
  const confirmedAt = (params.confirmedAt || localStamp).trim().slice(0, 64);
  const updatedAt = now.toISOString().replace("T", " ").slice(0, 19);

  const updatedRecord = sanitizeMhPreStartInspectionPayload({
    ...record,
    supervisorConfirmed: true,
    supervisorConfirmedBy: params.supervisorName.trim().slice(0, 128),
    supervisorConfirmedById: params.supervisorEmployeeId?.trim()
      ? params.supervisorEmployeeId.trim().slice(0, 64)
      : undefined,
    supervisorConfirmedAt: confirmedAt,
    supervisorComment: params.supervisorComment?.trim()
      ? params.supervisorComment.trim().slice(0, 400)
      : undefined,
    updatedAt,
  });

  const dateYmd = normalizeBucketDateYmd(updatedRecord.inspectionDate || updatedRecord.createdAt);
  const cached = loadCachedMhPreStartInspections();
  const nextCache = [
    updatedRecord,
    ...cached.filter((item) => item.id !== updatedRecord.id),
  ];
  saveCachedMhPreStartInspections(nextCache);

  enqueueMhBucketUpsert("prestart", dateYmd, updatedRecord);
  invalidateForkliftMemoryCache(MH_PRESTART_INSPECTIONS_COLLECTION);

  return { saved: true, updatedRecord };
}

// ============================================================================
// 9. Interactive PM Schedule Matrix (mh_pm_matrix) Cloud & Local Cache
// ============================================================================
const MH_PM_MATRIX_CACHE_KEY = "tmt_mh_pm_matrix_cache_v1";

function sanitizeMhPmMatrixPayload(
  r: Partial<MhPmMatrixRecord> & { id: string; vehicleCategory: MhPmMatrixCategory; targetKey: string }
): MhPmMatrixRecord {
  const nowIso = new Date().toISOString().replace("T", " ").slice(0, 19);
  const cleanId = sanitizeDocId(r.id) || `PMM_${r.vehicleCategory}_${Date.now()}`;
  const cleanCategory: MhPmMatrixCategory =
    r.vehicleCategory === "ev_tractor" ||
    r.vehicleCategory === "diesel_tractor" ||
    r.vehicleCategory === "sc_clamp"
      ? r.vehicleCategory
      : "forklift";

  const cleanChecks: Record<string, string[]> = {};
  if (r.checks && typeof r.checks === "object") {
    Object.entries(r.checks).forEach(([rowKey, cols]) => {
      const k = String(rowKey || "").trim().slice(0, 64);
      if (!k) return;
      if (Array.isArray(cols)) {
        const uniqueCols = Array.from(
          new Set(
            cols
              .map((c) => String(c || "").trim().slice(0, 24))
              .filter(Boolean)
          )
        ).slice(0, 20);
        cleanChecks[k] = uniqueCols;
      }
    });
  }

  const payload: MhPmMatrixRecord = {
    id: cleanId,
    vehicleCategory: cleanCategory,
    targetKey: String(r.targetKey || "TEMPLATE").trim().slice(0, 64) || "TEMPLATE",
    checks: cleanChecks,
    status: r.status === "submitted" ? "submitted" : "draft",
    updatedAt: String(r.updatedAt || nowIso).slice(0, 64),
  };

  if (r.itemColumnTitle && String(r.itemColumnTitle).trim()) {
    payload.itemColumnTitle = String(r.itemColumnTitle).trim().slice(0, 128);
  }
  if (Array.isArray(r.columns) && r.columns.length > 0) {
    const cleanCols: MhPmMatrixColumnDef[] = r.columns
      .slice(0, 20)
      .map((col) => ({
        key: String(col?.key || "").trim().slice(0, 24),
        titleLine1: String(col?.titleLine1 || "").trim().slice(0, 64),
        titleLine2: String(col?.titleLine2 || "").trim().slice(0, 64),
      }))
      .filter((col) => col.key.length > 0);
    if (cleanCols.length > 0) {
      payload.columns = cleanCols;
    }
  }
  if (Array.isArray(r.rows) && r.rows.length > 0) {
    const cleanRows: MhPmMatrixRowDef[] = r.rows
      .slice(0, 100)
      .map((row) => {
        const cleanSection = row?.section ? String(row.section).trim().slice(0, 128) : "";
        return cleanSection
          ? {
              id: String(row?.id || "").trim().slice(0, 64),
              label: String(row?.label || "").trim().slice(0, 200),
              section: cleanSection,
            }
          : {
              id: String(row?.id || "").trim().slice(0, 64),
              label: String(row?.label || "").trim().slice(0, 200),
            };
      })
      .filter((row) => row.id.length > 0 && row.label.length > 0);
    if (cleanRows.length > 0) {
      payload.rows = cleanRows;
    }
  }

  if (r.vehicleId && String(r.vehicleId).trim()) {
    payload.vehicleId = String(r.vehicleId).trim().slice(0, 64);
  }
  if (r.notes && String(r.notes).trim()) {
    payload.notes = String(r.notes).trim().slice(0, 500);
  }
  if (r.updatedBy && String(r.updatedBy).trim()) {
    payload.updatedBy = String(r.updatedBy).trim().slice(0, 128);
  }
  if (r.submittedAt && String(r.submittedAt).trim()) {
    payload.submittedAt = String(r.submittedAt).trim().slice(0, 64);
  }
  if (r.submittedBy && String(r.submittedBy).trim()) {
    payload.submittedBy = String(r.submittedBy).trim().slice(0, 128);
  }

  return payload;
}

export function loadCachedMhPmMatrixRecords(): MhPmMatrixRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MH_PM_MATRIX_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedMhPmMatrixRecords(records: MhPmMatrixRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MH_PM_MATRIX_CACHE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota error
  }
}

export async function fetchMhPmMatrixRecordsOnce(
  forceRefresh = false
): Promise<MhPmMatrixRecord[]> {
  if (!forceRefresh) {
    const cached = getFreshMhCache<MhPmMatrixRecord[]>(MH_PM_MATRIX_COLLECTION);
    if (cached) return cached;
  }
  try {
    const snap = await getDocs(collection(dbForklift, MH_PM_MATRIX_COLLECTION));
    const records: MhPmMatrixRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhPmMatrixRecord;
      if (data && data.id && data.vehicleCategory) {
        records.push(data);
      }
    });
    if (records.length > 0) {
      saveCachedMhPmMatrixRecords(records);
      setMhCache(MH_PM_MATRIX_COLLECTION, records);
      return records;
    }
    const fallback = loadCachedMhPmMatrixRecords();
    setMhCache(MH_PM_MATRIX_COLLECTION, fallback);
    return fallback;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MH_PM_MATRIX_COLLECTION);
    return loadCachedMhPmMatrixRecords();
  }
}

export function subscribeToMhPmMatrixRecords(
  onData: (records: MhPmMatrixRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const channelKey = "mh_pm_matrix_listener";
  if (!forkliftCloudRealtimeEnabled) {
    fetchMhPmMatrixRecordsOnce(false).then(onData).catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhPmMatrixRecord[]>(MH_PM_MATRIX_COLLECTION);
  if (warm) onData(warm);

  const colRef = collection(dbForklift, MH_PM_MATRIX_COLLECTION);
  const unsub = onSnapshot(
    colRef,
    (snapshot) => {
      const records: MhPmMatrixRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MhPmMatrixRecord;
        if (data && data.id && data.vehicleCategory) {
          records.push(data);
        }
      });
      if (records.length > 0 || !snapshot.metadata.fromCache) {
        saveCachedMhPmMatrixRecords(records);
        setMhCache(MH_PM_MATRIX_COLLECTION, records);
      }
      onData(records);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, MH_PM_MATRIX_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhPmMatrixRecordToCloud(
  record: Partial<MhPmMatrixRecord> & { id: string; vehicleCategory: MhPmMatrixCategory; targetKey: string }
): Promise<boolean> {
  const payload = sanitizeMhPmMatrixPayload(record);
  const cached = loadCachedMhPmMatrixRecords();
  const nextCache = [payload, ...cached.filter((item) => item.id !== payload.id)];
  saveCachedMhPmMatrixRecords(nextCache);

  const docRef = doc(dbForklift, MH_PM_MATRIX_COLLECTION, payload.id);
  return runForkliftFirestoreWriteWithGuard(
    () => setDoc(docRef, payload, { merge: false }),
    OperationType.WRITE,
    `${MH_PM_MATRIX_COLLECTION}/${payload.id}`
  );
}

export async function deleteMhPmMatrixRecordFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const cached = loadCachedMhPmMatrixRecords();
  saveCachedMhPmMatrixRecords(cached.filter((item) => item.id !== cleanId));

  const docRef = doc(dbForklift, MH_PM_MATRIX_COLLECTION, cleanId);
  return runForkliftFirestoreWriteWithGuard(
    () => deleteDoc(docRef),
    OperationType.DELETE,
    `${MH_PM_MATRIX_COLLECTION}/${cleanId}`
  );
}

// ============================================================================
// 10. Tractor & Trailer Assigned Equipment Check (mh_equipment_checks)
// ============================================================================
const MH_EQUIPMENT_CHECKS_CACHE_KEY = "tmt_mh_equipment_checks_cache_v1";

function sanitizeMhEquipmentCheckPayload(
  r: Partial<MhEquipmentCheckAssignmentRecord> & { assignedEmployeeName: string }
): MhEquipmentCheckAssignmentRecord {
  const { timestamp, dateYmd } = formatForkliftNowTimestamp();
  const cleanId = sanitizeDocId(r.id || `EQC-${Date.now()}`);
  const cleanTrailerIds = Array.isArray(r.trailerIds)
    ? Array.from(
        new Set(
          r.trailerIds
            .map((t) => String(t || "").trim().slice(0, 64))
            .filter(Boolean)
        )
      ).slice(0, 12)
    : [];
  const cleanTrailerDescriptions = Array.isArray(r.trailerDescriptions)
    ? r.trailerDescriptions
        .map((d) => String(d || "").trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 12)
    : undefined;

  const safeItems: MhEquipmentCheckItem[] = Array.isArray(r.checkItems)
    ? r.checkItems.slice(0, 120).map((it, idx) =>
        stripUndefinedDeep({
          id: String(it.id || `eq-item-${idx}`).slice(0, 80),
          targetType: it.targetType === "trailer" ? "trailer" : "tractor",
          vehicleId: String(it.vehicleId || "").trim().slice(0, 64),
          label: String(it.label || "-").trim().slice(0, 200),
          detail: it.detail ? String(it.detail).trim().slice(0, 200) : undefined,
          status: it.status === "Fail" || it.status === "NA" ? it.status : "Pass",
          remark: it.remark ? String(it.remark).trim().slice(0, 300) : undefined,
        })
      )
    : [];

  const safeStatus: MhEquipmentCheckStatus =
    r.status === "Passed" || r.status === "Defect" ? r.status : "Pending";

  const safeMileage =
    typeof r.tractorMileageKm === "number" && !Number.isNaN(r.tractorMileageKm)
      ? Math.max(0, Math.round(r.tractorMileageKm))
      : undefined;

  return stripUndefinedDeep({
    id: cleanId,
    checkDate: String(r.checkDate || dateYmd).trim().slice(0, 32),
    shift: String(r.shift || "กะเช้า").trim().slice(0, 32),
    team: String(r.team || "ทีม A").trim().slice(0, 32),
    assignedEmployeeId: r.assignedEmployeeId
      ? String(r.assignedEmployeeId).trim().slice(0, 64)
      : undefined,
    assignedEmployeeName: String(r.assignedEmployeeName || "-").trim().slice(0, 128),
    supervisorName: String(r.supervisorName || "หัวหน้างาน").trim().slice(0, 128),
    supervisorNote: r.supervisorNote ? String(r.supervisorNote).trim().slice(0, 400) : undefined,
    tractorId: r.tractorId ? String(r.tractorId).trim().slice(0, 64) : undefined,
    tractorDescription: r.tractorDescription
      ? String(r.tractorDescription).trim().slice(0, 200)
      : undefined,
    trailerIds: cleanTrailerIds,
    trailerDescriptions: cleanTrailerDescriptions,
    status: safeStatus,
    tractorMileageKm: safeMileage,
    checkItems: safeItems,
    inspectorNote: r.inspectorNote ? String(r.inspectorNote).trim().slice(0, 400) : undefined,
    checkedBy: r.checkedBy ? String(r.checkedBy).trim().slice(0, 128) : undefined,
    checkedAt: r.checkedAt ? String(r.checkedAt).trim().slice(0, 64) : undefined,
    createdAt: String(r.createdAt || timestamp).slice(0, 64),
    updatedAt: String(r.updatedAt || timestamp).slice(0, 64),
  });
}

function sortMhEquipmentChecks(
  items: MhEquipmentCheckAssignmentRecord[]
): MhEquipmentCheckAssignmentRecord[] {
  return [...items].sort((a, b) => {
    const dtA = a.checkDate || "";
    const dtB = b.checkDate || "";
    if (dtA !== dtB) return dtB.localeCompare(dtA);
    return (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || "");
  });
}

export function loadCachedMhEquipmentChecks(): MhEquipmentCheckAssignmentRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MH_EQUIPMENT_CHECKS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortMhEquipmentChecks(parsed) : [];
  } catch {
    return [];
  }
}

export function saveCachedMhEquipmentChecks(records: MhEquipmentCheckAssignmentRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MH_EQUIPMENT_CHECKS_CACHE_KEY,
      JSON.stringify(sortMhEquipmentChecks(records).slice(0, 500))
    );
  } catch {
    // ignore storage quota errors
  }
}

function clearMhEquipmentChecksMemoryCache(): void {
  for (const key of Array.from(mhMemoryCache.keys())) {
    if (key === MH_EQUIPMENT_CHECKS_COLLECTION || key.startsWith(`${MH_EQUIPMENT_CHECKS_COLLECTION}::`)) {
      mhMemoryCache.delete(key);
    }
  }
}

export async function fetchMhEquipmentChecksOnce(
  optionsOrForce: boolean | MhDateRangeQueryOptions = false,
  rangeArg?: MhDateRangeQueryOptions
): Promise<MhEquipmentCheckAssignmentRecord[]> {
  const normalized = normalizeMhFetchArgs(
    typeof optionsOrForce === "boolean"
      ? { ...rangeArg, forceRefresh: optionsOrForce }
      : optionsOrForce
  );
  const { startDate, endDate, forceRefresh } = normalized;
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_EQUIPMENT_CHECKS_COLLECTION, startDate, endDate);
  if (!forceRefresh) {
    const cached = getFreshMhCache<MhEquipmentCheckAssignmentRecord[]>(cacheKey);
    if (cached) return cached;
    if (isScoped) {
      const fullCached = getFreshMhCache<MhEquipmentCheckAssignmentRecord[]>(
        MH_EQUIPMENT_CHECKS_COLLECTION
      );
      if (fullCached) {
        return filterItemsByDateRange(
          fullCached,
          (r) => (r.checkDate || "").slice(0, 10),
          startDate,
          endDate
        );
      }
    }
  }
  try {
    const targetQuery = buildMhDateRangeQuery(
      MH_EQUIPMENT_CHECKS_COLLECTION,
      "checkDate",
      startDate,
      endDate
    );
    const snap = await getDocs(targetQuery);
    const records: MhEquipmentCheckAssignmentRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as MhEquipmentCheckAssignmentRecord;
      if (data && data.id) {
        records.push(data);
      }
    });
    const sorted = sortMhEquipmentChecks(records);
    setMhCache(cacheKey, sorted);
    if (!isScoped) {
      saveCachedMhEquipmentChecks(sorted);
    } else if (sorted.length > 0) {
      const existing = loadCachedMhEquipmentChecks();
      const map = new Map<string, MhEquipmentCheckAssignmentRecord>();
      existing.forEach((item) => map.set(item.id, item));
      sorted.forEach((item) => map.set(item.id, item));
      saveCachedMhEquipmentChecks(Array.from(map.values()));
    }
    return sorted;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MH_EQUIPMENT_CHECKS_COLLECTION);
    const fallback = loadCachedMhEquipmentChecks();
    return isScoped
      ? filterItemsByDateRange(fallback, (r) => (r.checkDate || "").slice(0, 10), startDate, endDate)
      : fallback;
  }
}

export function subscribeToMhEquipmentChecks(
  onData: (records: MhEquipmentCheckAssignmentRecord[]) => void,
  onError?: (error: unknown) => void,
  options?: MhDateRangeQueryOptions
): () => void {
  const { startDate, endDate } = normalizeMhFetchArgs(options);
  const isScoped = Boolean(startDate || endDate);
  const cacheKey = getMhRangeCacheKey(MH_EQUIPMENT_CHECKS_COLLECTION, startDate, endDate);
  const channelKey = `mh_equipment_checks_listener_${startDate || "all"}_${endDate || "all"}`;
  if (!forkliftCloudRealtimeEnabled) {
    fetchMhEquipmentChecksOnce({ startDate, endDate, forceRefresh: false })
      .then(onData)
      .catch((err) => onError?.(err));
    return () => {};
  }

  const warm = getAnyMhCache<MhEquipmentCheckAssignmentRecord[]>(cacheKey);
  if (warm) {
    onData(warm);
  } else {
    const localWarm = isScoped
      ? filterItemsByDateRange(
          loadCachedMhEquipmentChecks(),
          (r) => (r.checkDate || "").slice(0, 10),
          startDate,
          endDate
        )
      : loadCachedMhEquipmentChecks();
    if (localWarm.length > 0) onData(localWarm);
  }

  const targetQuery = buildMhDateRangeQuery(
    MH_EQUIPMENT_CHECKS_COLLECTION,
    "checkDate",
    startDate,
    endDate
  );
  const unsub = onSnapshot(
    targetQuery,
    (snapshot) => {
      const records: MhEquipmentCheckAssignmentRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MhEquipmentCheckAssignmentRecord;
        if (data && data.id) {
          records.push(data);
        }
      });
      const sorted = sortMhEquipmentChecks(records);
      setMhCache(cacheKey, sorted);
      if (sorted.length > 0 || !snapshot.metadata.fromCache) {
        if (!isScoped) {
          saveCachedMhEquipmentChecks(sorted);
        } else {
          const existing = loadCachedMhEquipmentChecks();
          const map = new Map<string, MhEquipmentCheckAssignmentRecord>();
          existing.forEach((item) => map.set(item.id, item));
          sorted.forEach((item) => map.set(item.id, item));
          saveCachedMhEquipmentChecks(Array.from(map.values()));
        }
      }
      onData(sorted);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, MH_EQUIPMENT_CHECKS_COLLECTION);
      onError?.(error);
    }
  );

  return registerForkliftFirestoreListener(channelKey, unsub);
}

export async function saveMhEquipmentCheckToCloud(
  record: Partial<MhEquipmentCheckAssignmentRecord> & { assignedEmployeeName: string }
): Promise<boolean> {
  const payload = sanitizeMhEquipmentCheckPayload(record);
  const cached = loadCachedMhEquipmentChecks();
  saveCachedMhEquipmentChecks([payload, ...cached.filter((item) => item.id !== payload.id)]);
  clearMhEquipmentChecksMemoryCache();

  const docRef = doc(dbForklift, MH_EQUIPMENT_CHECKS_COLLECTION, payload.id);
  return runForkliftFirestoreWriteWithGuard(
    () => setDoc(docRef, payload, { merge: false }),
    OperationType.WRITE,
    `${MH_EQUIPMENT_CHECKS_COLLECTION}/${payload.id}`
  );
}

export async function saveMhEquipmentChecksBatchToCloud(
  records: (Partial<MhEquipmentCheckAssignmentRecord> & { assignedEmployeeName: string })[]
): Promise<boolean> {
  if (records.length === 0) return true;
  const payloads = records.map((r) => sanitizeMhEquipmentCheckPayload(r));
  const cached = loadCachedMhEquipmentChecks();
  const map = new Map<string, MhEquipmentCheckAssignmentRecord>();
  cached.forEach((item) => map.set(item.id, item));
  payloads.forEach((p) => map.set(p.id, p));
  saveCachedMhEquipmentChecks(Array.from(map.values()));
  clearMhEquipmentChecksMemoryCache();

  try {
    const batch = writeBatch(dbForklift);
    payloads.forEach((p) => {
      const docRef = doc(dbForklift, MH_EQUIPMENT_CHECKS_COLLECTION, p.id);
      batch.set(docRef, p, { merge: false });
    });
    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, MH_EQUIPMENT_CHECKS_COLLECTION);
    return false;
  }
}

export async function deleteMhEquipmentCheckFromCloud(id: string): Promise<boolean> {
  const cleanId = sanitizeDocId(id);
  if (!cleanId) return false;
  const cached = loadCachedMhEquipmentChecks();
  saveCachedMhEquipmentChecks(cached.filter((item) => item.id !== cleanId));
  clearMhEquipmentChecksMemoryCache();

  const docRef = doc(dbForklift, MH_EQUIPMENT_CHECKS_COLLECTION, cleanId);
  return runForkliftFirestoreWriteWithGuard(
    () => deleteDoc(docRef),
    OperationType.DELETE,
    `${MH_EQUIPMENT_CHECKS_COLLECTION}/${cleanId}`
  );
}

// ============================================================================
// 11. mh_prestart_templates (Per-Vehicle-Category Pre-Start Checklist Templates)
// 1 doc per checklist item + 1 config doc per vehicle category (avoids 1MB doc limit)
// ============================================================================
export type MhPreStartCategoryKey =
  | "diesel_tractor"
  | "ev_tractor"
  | "trailer"
  | "forklift"
  | "clamp_truck";

export type MhPreStartSectionId =
  | "before_use"
  | "after_start"
  | "after_use_running";

export interface MhPreStartSectionConfigDoc {
  id: MhPreStartSectionId;
  code: string;
  title: string;
  startOrder: number;
  endOrder: number;
}

export interface MhPreStartTemplateDoc {
  id: string;
  recordKind: "item" | "category_config";
  category: MhPreStartCategoryKey;
  // For recordKind === "item"
  itemId?: string;
  orderNo?: number;
  categoryThai?: string;
  categoryEnglish?: string;
  criteriaLines?: string[];
  imageUrl?: string;
  photoCleared?: boolean;
  isCustom?: boolean;
  sectionId?: MhPreStartSectionId;
  // For recordKind === "category_config"
  initialized?: boolean;
  sections?: MhPreStartSectionConfigDoc[];
  // Audit
  updatedAt: string;
  updatedBy?: string;
}

const VALID_PRESTART_CATEGORIES: ReadonlySet<string> = new Set([
  "diesel_tractor",
  "ev_tractor",
  "trailer",
  "forklift",
  "clamp_truck",
]);

const VALID_PRESTART_SECTIONS: ReadonlySet<string> = new Set([
  "before_use",
  "after_start",
  "after_use_running",
]);

export function buildPreStartTemplateItemDocId(
  category: MhPreStartCategoryKey,
  itemId: string
): string {
  const safeItem = sanitizeDocId(itemId || `item_${Date.now()}`).slice(0, 88);
  return sanitizeDocId(`ITEM_${category}_${safeItem}`).slice(0, 128);
}

export function buildPreStartCategoryConfigDocId(
  category: MhPreStartCategoryKey
): string {
  return sanitizeDocId(`CFG_${category}`).slice(0, 128);
}

function sanitizeMhPreStartTemplatePayload(
  raw: Partial<MhPreStartTemplateDoc> & {
    recordKind: "item" | "category_config";
    category: MhPreStartCategoryKey;
  }
): MhPreStartTemplateDoc {
  const { timestamp } = formatForkliftNowTimestamp();
  const category: MhPreStartCategoryKey = VALID_PRESTART_CATEGORIES.has(raw.category)
    ? raw.category
    : "diesel_tractor";
  const recordKind: "item" | "category_config" =
    raw.recordKind === "category_config" ? "category_config" : "item";

  const cleanUpdatedAt = String(raw.updatedAt || timestamp).trim().slice(0, 64);
  const cleanUpdatedBy = raw.updatedBy
    ? String(raw.updatedBy).trim().slice(0, 128)
    : undefined;

  if (recordKind === "category_config") {
    const docId = sanitizeDocId(
      raw.id || buildPreStartCategoryConfigDocId(category)
    ).slice(0, 128);
    const cleanSections: MhPreStartSectionConfigDoc[] | undefined = Array.isArray(raw.sections)
      ? raw.sections
          .slice(0, 10)
          .filter(
            (s): s is MhPreStartSectionConfigDoc =>
              Boolean(s && typeof s === "object" && VALID_PRESTART_SECTIONS.has(s.id))
          )
          .map((s) => ({
            id: s.id,
            code: String(s.code || "").trim().slice(0, 16),
            title: String(s.title || "").trim().slice(0, 200),
            startOrder: Math.max(1, Math.min(500, Number(s.startOrder) || 1)),
            endOrder: Math.max(1, Math.min(500, Number(s.endOrder) || 1)),
          }))
      : undefined;

    return stripUndefinedDeep({
      id: docId,
      recordKind: "category_config",
      category,
      initialized: raw.initialized !== false,
      sections: cleanSections,
      updatedAt: cleanUpdatedAt,
      updatedBy: cleanUpdatedBy,
    });
  }

  const cleanItemId = sanitizeDocId(
    raw.itemId || raw.id || `custom_${Date.now()}`
  ).slice(0, 128);
  const docId = sanitizeDocId(
    raw.id || buildPreStartTemplateItemDocId(category, cleanItemId)
  ).slice(0, 128);
  const cleanCriteria = Array.isArray(raw.criteriaLines)
    ? raw.criteriaLines
        .map((line) => String(line || "").trim().slice(0, 300))
        .filter(Boolean)
        .slice(0, 20)
    : undefined;
  const cleanImageUrl =
    typeof raw.imageUrl === "string" && raw.imageUrl.trim().length > 0
      ? raw.imageUrl.trim().slice(0, 450000)
      : undefined;
  const cleanSectionId =
    raw.sectionId && VALID_PRESTART_SECTIONS.has(raw.sectionId)
      ? raw.sectionId
      : undefined;

  return stripUndefinedDeep({
    id: docId,
    recordKind: "item",
    category,
    itemId: cleanItemId,
    orderNo: Math.max(0, Math.min(500, Number(raw.orderNo) || 0)),
    categoryThai: String(raw.categoryThai || "หัวข้อตรวจเช็ค").trim().slice(0, 300),
    categoryEnglish:
      typeof raw.categoryEnglish === "string" && raw.categoryEnglish.trim()
        ? raw.categoryEnglish.trim().slice(0, 500)
        : undefined,
    criteriaLines: cleanCriteria !== undefined ? cleanCriteria : undefined,
    imageUrl: cleanImageUrl,
    photoCleared: raw.photoCleared === true ? true : undefined,
    isCustom: raw.isCustom === true ? true : undefined,
    sectionId: cleanSectionId,
    updatedAt: cleanUpdatedAt,
    updatedBy: cleanUpdatedBy,
  });
}

function extractLeadingTemplateNumber(title?: string): number | null {
  const clean = String(title || "").trim();
  const match = clean.match(/^(\d+)\s*(?:[.):\-]|\s|$)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) && num >= 1 ? num : null;
}

function sortMhPreStartTemplates(
  docs: MhPreStartTemplateDoc[]
): MhPreStartTemplateDoc[] {
  return [...docs].sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    if (a.recordKind !== b.recordKind) {
      return a.recordKind === "category_config" ? -1 : 1;
    }
    const orderDiff = (a.orderNo || 0) - (b.orderNo || 0);
    if (orderDiff !== 0) return orderDiff;
    const numA = extractLeadingTemplateNumber(a.categoryThai);
    const numB = extractLeadingTemplateNumber(b.categoryThai);
    if (numA !== null && numB !== null && numA !== numB) return numA - numB;
    if (numA !== null && numB === null) return -1;
    if (numA === null && numB !== null) return 1;
    const timeDiff = String(a.updatedAt || "").localeCompare(String(b.updatedAt || ""));
    if (timeDiff !== 0) return timeDiff;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}

function isValidPreStartTemplateDocShape(
  data: unknown
): data is MhPreStartTemplateDoc {
  if (!data || typeof data !== "object") return false;
  const d = data as Partial<MhPreStartTemplateDoc>;
  return (
    typeof d.id === "string" &&
    d.id.length > 0 &&
    (d.recordKind === "item" || d.recordKind === "category_config") &&
    typeof d.category === "string" &&
    VALID_PRESTART_CATEGORIES.has(d.category)
  );
}

const preStartTemplateLocalSubscribers = new Set<
  (docs: MhPreStartTemplateDoc[]) => void
>();

// Durable in-memory mirror of mh_prestart_templates that is NOT cleared by
// invalidateForkliftMemoryCache(path) during single-doc writes.
const preStartTemplateStore = new Map<string, MhPreStartTemplateDoc>();

function replacePreStartTemplateStore(docs: MhPreStartTemplateDoc[]): MhPreStartTemplateDoc[] {
  const sorted = sortMhPreStartTemplates(docs);
  preStartTemplateStore.clear();
  sorted.forEach((d) => preStartTemplateStore.set(d.id, d));
  setMhCache(MH_PRESTART_TEMPLATES_COLLECTION, sorted);
  return sorted;
}

function broadcastMhPreStartTemplates(docs: MhPreStartTemplateDoc[]): void {
  const sorted = replacePreStartTemplateStore(docs);
  preStartTemplateLocalSubscribers.forEach((cb) => {
    try {
      cb(sorted);
    } catch {
      // ignore subscriber callback error
    }
  });
}

function applyPreStartTemplateCacheMutation(
  upserts: MhPreStartTemplateDoc[],
  deleteIds: string[]
): void {
  if (preStartTemplateStore.size === 0) {
    const cached =
      getAnyMhCache<MhPreStartTemplateDoc[]>(MH_PRESTART_TEMPLATES_COLLECTION) || [];
    cached.forEach((d) => preStartTemplateStore.set(d.id, d));
  }
  deleteIds.forEach((id) => preStartTemplateStore.delete(id));
  upserts.forEach((d) => preStartTemplateStore.set(d.id, d));
  broadcastMhPreStartTemplates(Array.from(preStartTemplateStore.values()));
}

export async function fetchMhPreStartTemplatesOnce(
  forceRefresh = false
): Promise<MhPreStartTemplateDoc[]> {
  if (!forceRefresh) {
    const cached = getFreshMhCache<MhPreStartTemplateDoc[]>(
      MH_PRESTART_TEMPLATES_COLLECTION
    );
    if (cached) return cached;
  }

  // Try REST directly if WebChannel SDK is slow or stalled, or SDK with short timeout
  const tryRest = async (): Promise<MhPreStartTemplateDoc[] | null> => {
    const restDocs = await fetchForkliftCollectionViaRest<MhPreStartTemplateDoc>(
      MH_PRESTART_TEMPLATES_COLLECTION,
      15000
    );
    if (!restDocs) return null;
    return sortMhPreStartTemplates(restDocs.filter(isValidPreStartTemplateDocShape));
  };

  try {
    const snap = await withForkliftTimeout(
      getDocs(collection(dbForklift, MH_PRESTART_TEMPLATES_COLLECTION)),
      12000,
      MH_PRESTART_TEMPLATES_COLLECTION
    );
    const docs: MhPreStartTemplateDoc[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (isValidPreStartTemplateDocShape(data)) {
        docs.push(data);
      }
    });
    return replacePreStartTemplateStore(docs);
  } catch (error) {
    const restResult = await tryRest();
    if (restResult !== null) {
      return replacePreStartTemplateStore(restResult);
    }
    try {
      handleFirestoreError(
        error,
        OperationType.LIST,
        MH_PRESTART_TEMPLATES_COLLECTION
      );
    } catch {
      // swallow so UI doesn't crash
    }
    return (
      getAnyMhCache<MhPreStartTemplateDoc[]>(MH_PRESTART_TEMPLATES_COLLECTION) ||
      sortMhPreStartTemplates(Array.from(preStartTemplateStore.values()))
    );
  }
}

export function subscribeToMhPreStartTemplates(
  onData: (docs: MhPreStartTemplateDoc[], fromCloud: boolean) => void,
  onError?: (error: unknown) => void
): () => void {
  const channelKey = "mh_prestart_templates_listener";
  let disposed = false;
  let receivedServerSnapshot = false;

  const localCb = (docs: MhPreStartTemplateDoc[]) => {
    if (!disposed) {
      onData(docs, true);
    }
  };
  preStartTemplateLocalSubscribers.add(localCb);

  const warm =
    getAnyMhCache<MhPreStartTemplateDoc[]>(MH_PRESTART_TEMPLATES_COLLECTION) ||
    (preStartTemplateStore.size > 0
      ? sortMhPreStartTemplates(Array.from(preStartTemplateStore.values()))
      : null);
  if (warm) {
    onData(warm, true);
  }

  const runRestHydration = () => {
    fetchForkliftCollectionViaRest<MhPreStartTemplateDoc>(
      MH_PRESTART_TEMPLATES_COLLECTION,
      15000
    )
      .then((restDocs) => {
        if (disposed || !restDocs) return;
        const valid = replacePreStartTemplateStore(
          restDocs.filter(isValidPreStartTemplateDocShape)
        );
        onData(valid, true);
      })
      .catch((err) => {
        if (!disposed) onError?.(err);
      });
  };

  if (!forkliftCloudRealtimeEnabled) {
    fetchMhPreStartTemplatesOnce(true)
      .then((docs) => {
        if (!disposed) onData(docs, true);
      })
      .catch((err) => {
        if (!disposed) onError?.(err);
      });
    return () => {
      disposed = true;
      preStartTemplateLocalSubscribers.delete(localCb);
    };
  }

  // Watchdog: if Firestore WebChannel onSnapshot does not deliver server data in 3.5s,
  // hydrate immediately via HTTPS REST so custom items & photos always load reliably.
  const watchdogTimer = setTimeout(() => {
    if (!receivedServerSnapshot && !disposed) {
      runRestHydration();
    }
  }, 3500);

  const unsubSnapshot = onSnapshot(
    collection(dbForklift, MH_PRESTART_TEMPLATES_COLLECTION),
    (snapshot) => {
      if (disposed) return;
      if (!snapshot.metadata.fromCache) {
        receivedServerSnapshot = true;
        clearTimeout(watchdogTimer);
      }
      const docs: MhPreStartTemplateDoc[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (isValidPreStartTemplateDocShape(data)) {
          docs.push(data);
        }
      });
      const sorted = sortMhPreStartTemplates(docs);
      if (sorted.length > 0 || !snapshot.metadata.fromCache) {
        replacePreStartTemplateStore(sorted);
        onData(sorted, !snapshot.metadata.fromCache || sorted.length > 0);
      }
    },
    (error) => {
      if (disposed) return;
      clearTimeout(watchdogTimer);
      runRestHydration();
      onError?.(error);
    }
  );

  const registeredUnsub = registerForkliftFirestoreListener(channelKey, () => {
    disposed = true;
    clearTimeout(watchdogTimer);
    preStartTemplateLocalSubscribers.delete(localCb);
    unsubSnapshot();
  });

  return registeredUnsub;
}

export async function saveMhPreStartTemplateDocToCloud(
  docInput: Partial<MhPreStartTemplateDoc> & {
    recordKind: "item" | "category_config";
    category: MhPreStartCategoryKey;
  }
): Promise<boolean> {
  const payload = sanitizeMhPreStartTemplatePayload(docInput);
  const docRef = doc(dbForklift, MH_PRESTART_TEMPLATES_COLLECTION, payload.id);
  const ok = await runForkliftFirestoreWriteWithGuard(
    () => setDoc(docRef, payload, { merge: false }),
    OperationType.WRITE,
    `${MH_PRESTART_TEMPLATES_COLLECTION}/${payload.id}`,
    () =>
      upsertForkliftDocViaRest(
        MH_PRESTART_TEMPLATES_COLLECTION,
        payload.id,
        payload as unknown as Record<string, unknown>,
        15000
      )
  );
  if (ok) {
    applyPreStartTemplateCacheMutation([payload], []);
  }
  return ok;
}

export async function deleteMhPreStartTemplateDocFromCloud(
  docId: string
): Promise<boolean> {
  const cleanId = sanitizeDocId(docId);
  if (!cleanId) return false;
  const docRef = doc(dbForklift, MH_PRESTART_TEMPLATES_COLLECTION, cleanId);
  const ok = await runForkliftFirestoreWriteWithGuard(
    () => deleteDoc(docRef),
    OperationType.DELETE,
    `${MH_PRESTART_TEMPLATES_COLLECTION}/${cleanId}`,
    () => deleteForkliftDocViaRest(MH_PRESTART_TEMPLATES_COLLECTION, cleanId, 12000)
  );
  if (ok) {
    applyPreStartTemplateCacheMutation([], [cleanId]);
  }
  return ok;
}

/**
 * Syncs an entire category's checklist items + section config doc to Firestore.
 * Uses chunked concurrency with SDK + REST fallback so every document is reliably written
 * without hitting Firestore's 1MB single-document limit or stalling on WebChannel timeouts.
 */
export async function syncMhPreStartCategoryTemplatesToCloud(params: {
  category: MhPreStartCategoryKey;
  items: Array<{
    itemId: string;
    orderNo: number;
    categoryThai: string;
    categoryEnglish?: string;
    criteriaLines?: string[];
    imageUrl?: string;
    photoCleared?: boolean;
    isCustom?: boolean;
    sectionId?: MhPreStartSectionId;
  }>;
  sections?: MhPreStartSectionConfigDoc[];
  existingCloudItemDocIds: string[];
  updatedBy?: string;
}): Promise<{ ok: boolean; savedCount: number; failedCount: number }> {
  const { category, items, sections, existingCloudItemDocIds, updatedBy } = params;
  const { timestamp } = formatForkliftNowTimestamp();

  const itemPayloads: MhPreStartTemplateDoc[] = items.map((item, idx) =>
    sanitizeMhPreStartTemplatePayload({
      id: buildPreStartTemplateItemDocId(category, item.itemId),
      recordKind: "item",
      category,
      itemId: item.itemId,
      orderNo: typeof item.orderNo === "number" ? item.orderNo : idx + 1,
      categoryThai: item.categoryThai,
      categoryEnglish: item.categoryEnglish,
      criteriaLines: item.criteriaLines,
      imageUrl: item.imageUrl,
      photoCleared: item.photoCleared,
      isCustom: item.isCustom,
      sectionId: item.sectionId,
      updatedAt: timestamp,
      updatedBy,
    })
  );

  const configPayload = sanitizeMhPreStartTemplatePayload({
    id: buildPreStartCategoryConfigDocId(category),
    recordKind: "category_config",
    category,
    initialized: true,
    sections,
    updatedAt: timestamp,
    updatedBy,
  });

  const keepItemDocIds = new Set(itemPayloads.map((d) => d.id));
  const toDeleteDocIds = existingCloudItemDocIds.filter(
    (docId) => docId && !keepItemDocIds.has(docId)
  );

  // Write all item docs + config doc in controlled parallel chunks (6 at a time)
  const allUpserts: MhPreStartTemplateDoc[] = [...itemPayloads, configPayload];
  const savedPayloads: MhPreStartTemplateDoc[] = [];
  const deletedDocIds: string[] = [];
  let failedCount = 0;

  const CHUNK_SIZE = 6;
  for (let i = 0; i < allUpserts.length; i += CHUNK_SIZE) {
    const chunk = allUpserts.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map(async (payload) => {
        // Use direct REST if write is paused or try SDK with REST fallback
        const docRef = doc(dbForklift, MH_PRESTART_TEMPLATES_COLLECTION, payload.id);
        const ok = await runForkliftFirestoreWriteWithGuard(
          () => setDoc(docRef, payload, { merge: false }),
          OperationType.WRITE,
          `${MH_PRESTART_TEMPLATES_COLLECTION}/${payload.id}`,
          () =>
            upsertForkliftDocViaRest(
              MH_PRESTART_TEMPLATES_COLLECTION,
              payload.id,
              payload as unknown as Record<string, unknown>,
              15000
            )
        );
        return { payload, ok };
      })
    );
    results.forEach(({ payload, ok }) => {
      if (ok) {
        savedPayloads.push(payload);
      } else {
        failedCount += 1;
      }
    });
  }

  for (let i = 0; i < toDeleteDocIds.length; i += CHUNK_SIZE) {
    const chunk = toDeleteDocIds.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map(async (docId) => {
        const docRef = doc(dbForklift, MH_PRESTART_TEMPLATES_COLLECTION, docId);
        const ok = await runForkliftFirestoreWriteWithGuard(
          () => deleteDoc(docRef),
          OperationType.DELETE,
          `${MH_PRESTART_TEMPLATES_COLLECTION}/${docId}`,
          () => deleteForkliftDocViaRest(MH_PRESTART_TEMPLATES_COLLECTION, docId, 12000)
        );
        return { docId, ok };
      })
    );
    results.forEach(({ docId, ok }) => {
      if (ok) {
        deletedDocIds.push(docId);
      } else {
        failedCount += 1;
      }
    });
  }

  if (savedPayloads.length > 0 || deletedDocIds.length > 0) {
    applyPreStartTemplateCacheMutation(savedPayloads, deletedDocIds);
  }

  return {
    ok: failedCount === 0,
    savedCount: savedPayloads.length,
    failedCount,
  };
}




