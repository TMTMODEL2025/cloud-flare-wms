/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Swal from "sweetalert2";
import {
  showToast,
  showSuccessAlert,
  showWarningAlert,
  showErrorAlert,
  showConfirmDialog,
} from "../utils/swalUtils";
import {
  Layers,
  ArrowDownRight,
  ArrowUpRight,
  Search,
  RotateCcw,

  Trash2,
  Eye,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Zap,
  X,
  FileText,
  Volume2,
  VolumeX,
  Package,
  ShieldCheck,
  Disc,
  Info,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Table as TableIcon,
  Barcode,
  Cpu,
  Check,
  Sparkles,
  Factory,
  Plus,
  Upload,
  Clock,
  ClipboardList,
  CheckSquare,
  Save,
  FileSpreadsheet,
  Database,
  Scale,
  MapPin,
  RefreshCw,
  Loader2,
  Camera,
  Calendar,
  Truck,
  Filter,
  User,
} from "lucide-react";
import { CameraBarcodeScanner } from "./CameraBarcodeScanner";
import { cleanBarcode } from "../utils/barcodeUtils";
import { SpaceManagementView } from "./SpaceManagementView";
import { SlitBlueBasket3DView } from "./slit3d/SlitBlueBasket3DView";
import {
  formatBasketLayerLocation,
  isBlueBasketBuilding,
  parseBasketLocation,
} from "./slit3d/blueBasketLayout";
import {
  detectExplicitLocationLayer,
  evaluateRelocateDestination,
  stripLocationLayerSuffix as stripRelocateLayerSuffix,
} from "../utils/slitRelocateValidation";
import {
  describeScannedExternalLocation,
  normalizeScannedLocationBarcode,
  validateExternalInboundSubmission,
} from "../utils/slitExternalInboundLocation";
import { TmtRecheckView } from "./TmtRecheckView";
import {
  ensureBasketInMasterLayout,
  ensureMasterBasketCloudSync,
  isValidWarehouseBasketLocation,
  parseWarehouseBasketLocation,
} from "../data/masterBasketStorage";
import * as XLSX from "xlsx";
import { useLanguage } from "../contexts/LanguageContext";
import { useAuth } from "../contexts/AuthContext";
import {
  getRacksForMachine,
  addCoilToMachineRack,
  calculateAccumulatedWidthMm,
  MachineRack,
  MACHINE_STAGING_UPDATED_EVENT,
  removeCoilByBatch,
  getAllStagedCoilsWithMachineInfo,
  resetAllMachineStagingToEmpty,
} from "../data/machineStagingStorage";
import { DailyReportView } from "./DailyReportView";
import { EquipmentInspectionView } from "./EquipmentInspectionView";
import { TransferCarReport } from "./TransferCarReport";
import { SlitWorkforceManagementView } from "./SlitWorkforceManagementView";
import {
  subscribeToSlitInbound,
  subscribeToSlitOutbound,
  subscribeToSlitPickLists,
  subscribeToSlitSapMaster,
  saveInboundRecordToCloud,
  saveOutboundRecordToCloud,
  batchSaveInboundToCloud,
  batchSaveOutboundToCloud,
  deleteRecordFromCloud,
  savePickListToCloud,
  batchSavePickListsToCloud,
  deletePickListFromCloud,
  deleteOutboundByOrderOrBatchesFromCloud,
  deleteInboundByBatchesFromCloud,
  saveSapMasterChunksToCloud,
  clearSapMasterChunksFromCloud,
  clearAllSlitDataFromCloud,
  clearLegacySlitLocalStorage,
  getCloudRealtimeEnabled,
  setCloudRealtimeEnabled,
  subscribeCloudRealtimeMode,
  unsubscribeAllFirestoreListeners,
  invalidateSlitMemoryCache,
  SlitQueryOptions,
  SAP_CHUNK_SIZE,
} from "../services/slitDataService";
import { loadProtectedDraft, saveProtectedDraft } from "../utils/draftStorage";

export interface SapMasterItem {
  salesDoc: string;
  materialNo: string;
  certThickness: string;
  storageLocation: string;
  batch: string; // Primary Key
  targetThickness: string;
  width: string;
  weightKg: number;
  unrestricted: string;
  qualityClass: string;
  grade: string;
  manufacturer: string;
  description: string;
  coilNo: string;
  conditionText: string;
}

export interface SlitBarcodeRecord {
  id: string;
  mode: "inbound" | "outbound";
  scanTimestamp: string;
  batch: string; // 10-character scanned barcode (e.g. '26SL00189A')
  machine: string; // 8. รับจากเครื่อง (e.g. SM01, SM02, SM03, SM04 หรือ EXTERNAL)
  inboundType?: "internal" | "external"; // ประเภทการรับเข้า (internal = เครื่องจักร, external = รับเข้าภายนอก/ซื้อลูกค้า)
  location: string; // 9. Location (e.g. H2/A1)
  previousLocation?: string; // Location เดิมก่อนย้าย (Previous Location)
  orderNo?: string; // เลขที่ใบสั่งเบิก (Order No.)
  transferDocNo?: string; // เลขที่ใบโอนย้าย (Transfer Document No.)
  hasSapData?: boolean; // True if mapped with SAP Master Data
  certThickness?: string; // 3. หนา Certificated.(mm)
  width?: string; // 4. กว้าง(mm)
  weightKg?: number; // 5. Unrestricted(น้ำหนักkg)
  unrestricted?: string; // Formatted weight text
  grade?: string; // 6. Grade (e.g. SS400, SPCC)
  manufacturer?: string; // 7. ผู้ผลิต (e.g. SSI, GJ, GS)
  storageLocation?: string;
  salesDoc?: string;
  materialNo?: string;
  targetThickness?: string;
  qualityClass?: string;
  description?: string;
  coilNo?: string;
  conditionText?: string;
  isTemporaryOrder?: boolean; // ระบุว่าเป็นการเบิกฉุกเฉิน (รอเลขที่ใบสั่งจริง)
  tempOrderRef?: string; // เลขที่ใบสั่งชั่วคราวเดิม (เช่น TEMP-TM01-01)
  matchedOrderNo?: string; // เลขที่ใบสั่งจริงที่ผูกย้อนหลังแล้ว
  matchedAt?: string; // วันเวลาที่ทำการผูกย้อนหลัง
  isMachineIssued?: boolean; // ระบุว่าพนักงานที่จ่ายหน้าเครื่องทำการสแกนรับแล้วหรือไม่
  scannedBy?: string; // ชื่อผู้ทำรายการ / ผู้สแกน
}

export interface PickListItem {
  id: string;
  bomItem: string;
  material: string;
  description: string;
  reqQty: number;
  unit: string;
  itemCategory?: string;
  operation?: string;
  sequence?: string;
  plant?: string;
  storageLocation?: string;
  batch: string;
  status: "pending" | "scanned" | "verified";
  scannedAt?: string;
  scannedBy?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  machineIssued?: boolean;
  machineIssuedAt?: string;
  machineIssuedBy?: string;
  isTemporary?: boolean;
  tempOrderRef?: string;
  matchedAt?: string;
  deliveryStatus?: "in_transit" | "delivered";
  mhTransferId?: string;
  deliveredAt?: string;
  deliveredBy?: string;
  deliveredVehicle?: string;
}

export interface PickListOrder {
  id?: string;
  orderNo: string;
  machineId: string;
  machineType: "pipe" | "c_channel" | "mini" | "lip_channel" | string;
  createdAt: string;
  createdDate: string;
  status: "pending" | "in_progress" | "completed";
  items: PickListItem[];
  operatorDismissed?: boolean;
  isTemporary?: boolean;
  matchedOrderNo?: string;
  confirmedBy?: string;
  confirmedAt?: string;
}

export interface MachineDef {
  id: string;
  name: string;
  type: "pipe" | "c_channel" | "mini" | "lip_channel" | string;
  categoryTh: string;
  categoryEn: string;
}

export interface RelocateBatchItem {
  id: string;
  batch: string;
  materialName: string;
  grade: string;
  thicknessWidth: string;
  widthMm?: number;
  weightKg: number;
  sourceLayout: string;
  status: string;
  scannedTimestamp: string;
}

export interface ReturnItemRow {
  id: string;
  batch: string;
  machineId: string;
  machineCode: string;
  orderNo: string;
  rackNameTh: string;
  rackId?: string;
  weightKg: number;
  grade: string;
  spec: string;
  dispatchedAt: string;
  defaultLocation: string;
  returnLocation: string;
  description?: string;
  hasSapData?: boolean;
}

interface SlitFilmManagementProps {
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
  activeMode?: "inbound" | "outbound" | "operator_receive" | "movement_history" | "relocate_layout" | "stock_balance" | "space_management" | "location_3d" | "return_warehouse" | "daily_report" | "equipment_inspection" | "workforce_management" | "transfer_car_report" | "tmt_recheck" | "tmt_recheck_report";
  onModeChange?: (mode: "inbound" | "outbound" | "operator_receive" | "movement_history" | "relocate_layout" | "stock_balance" | "space_management" | "location_3d" | "return_warehouse" | "daily_report" | "equipment_inspection" | "workforce_management" | "transfer_car_report" | "tmt_recheck" | "tmt_recheck_report") => void;
  onNavigateToAdminShiftSchedule?: () => void;
}

const FIORI_BTN_BASE =
  "inline-flex min-h-[34px] items-center justify-center gap-[6px] rounded-[4px] border px-[14px] py-[7px] !text-[14px] font-semibold leading-tight whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;

const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_SUCCESS = `${FIORI_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0d6933] hover:border-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:text-white dark:hover:bg-emerald-700 dark:hover:border-emerald-700`;

const FIORI_BTN_CRITICAL = `${FIORI_BTN_BASE} border-[#b45309] bg-[#b45309] text-white hover:bg-[#92400e] hover:border-[#92400e] dark:border-amber-600 dark:bg-amber-600 dark:text-white dark:hover:bg-amber-700 dark:hover:border-amber-700`;

const FIORI_BTN_DANGER = `${FIORI_BTN_BASE} border-[#b91c1c] bg-[#b91c1c] text-white hover:bg-[#991b1b] hover:border-[#991b1b] dark:border-rose-600 dark:bg-rose-600 dark:text-white dark:hover:bg-rose-700 dark:hover:border-rose-700`;

const FIORI_BTN_DANGER_GHOST = `${FIORI_BTN_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;

const FIORI_BTN_ICON_BASE =
  "inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[4px] border !text-[12px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_ICON_SECONDARY = `${FIORI_BTN_ICON_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_ICON_DANGER = `${FIORI_BTN_ICON_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;

const FIORI_BTN_COMPACT_BASE =
  "inline-flex min-h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 py-1 !text-[12px] font-semibold leading-tight whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;

const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_COMPACT_DANGER = `${FIORI_BTN_COMPACT_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;

const FIORI_CONTROL_INPUT =
  "h-[36px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] !text-[14px] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";

// Compact SAP Fiori Horizon Tokens for Outbound ('สแกน Batch ส่งงาน') — Harmonized with Admin & Manpower (EmployeeManagement)
const OUTBOUND_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const OUTBOUND_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3 py-1.5 sm:px-3.5 sm:py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const OUTBOUND_KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5 sm:py-2.5";
const OUTBOUND_KPI_LABEL =
  "truncate text-[11px] font-semibold leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";
const OUTBOUND_INPUT =
  "h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const OUTBOUND_BTN_BASE =
  "inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[12px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const OUTBOUND_BTN_PRIMARY = `${OUTBOUND_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const OUTBOUND_BTN_SECONDARY = `${OUTBOUND_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const OUTBOUND_BTN_DANGER = `${OUTBOUND_BTN_BASE} border-[#b91c1c] bg-[#b91c1c] text-white hover:border-[#991b1b] hover:bg-[#991b1b] dark:border-rose-600 dark:bg-rose-600 dark:hover:border-rose-700 dark:hover:bg-rose-700`;
const OUTBOUND_BTN_HEADER_BASE =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const OUTBOUND_BTN_HEADER_PRIMARY = `${OUTBOUND_BTN_HEADER_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const OUTBOUND_BTN_HEADER_SECONDARY = `${OUTBOUND_BTN_HEADER_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const OUTBOUND_BTN_HEADER_SUCCESS = `${OUTBOUND_BTN_HEADER_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
const OUTBOUND_BTN_HEADER_DANGER = `${OUTBOUND_BTN_HEADER_BASE} border-[#b91c1c] bg-[#b91c1c] text-white hover:border-[#991b1b] hover:bg-[#991b1b] dark:border-rose-600 dark:bg-rose-600 dark:hover:border-rose-700 dark:hover:bg-rose-700`;
const OUTBOUND_BTN_COMPACT_BASE =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const OUTBOUND_BTN_COMPACT_PRIMARY = `${OUTBOUND_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const OUTBOUND_BTN_COMPACT_SECONDARY = `${OUTBOUND_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const OUTBOUND_BTN_ICON_COMPACT_SECONDARY =
  "inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const OUTBOUND_BTN_ICON_COMPACT_DANGER =
  "inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border border-[#fca5a5] bg-white text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#0d1b33] dark:text-rose-300 dark:hover:border-rose-500 dark:hover:bg-rose-950/40 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const STORAGE_KEY_INBOUND = "tmt_wms_slit_inbound_records";
const STORAGE_KEY_OUTBOUND = "tmt_wms_slit_outbound_records";
const STORAGE_KEY_PICK_LISTS = "tmt_wms_slit_pick_lists";
const STORAGE_KEY_SAP_MASTER = "tmt_wms_slit_sap_master_records";
const STORAGE_KEY_DELETED_RETURN_BATCHES = "tmt_wms_slit_deleted_return_batches";
const STORAGE_KEY_INBOUND_MACHINES = "tmt_wms_slit_inbound_machines";
const STORAGE_KEY_OUTBOUND_MACHINES = "tmt_wms_slit_outbound_machines";

const AVAILABLE_LOCATIONS: string[] = [];

const AVAILABLE_MACHINES = ["SM01", "SM02", "SM03", "SM04"];

// 22 Machines across 4 Categories for Outbound Scan
export const OUTBOUND_MACHINES: MachineDef[] = [
  // Pipe Mills (ท่อ 14 เครื่อง: TM01-TM14)
  ...Array.from({ length: 14 }, (_, i) => {
    const id = `TM${String(i + 1).padStart(2, "0")}`;
    return { id, name: id, type: "pipe" as const, categoryTh: "ผลิตท่อ", categoryEn: "Pipe Mill" };
  }),
  // C-Channel (ตัวซี 4 เครื่อง: CF01, CF02, CF04, CF05)
  { id: "CF01", name: "CF01", type: "c_channel", categoryTh: "ตัวซี", categoryEn: "C-Channel" },
  { id: "CF02", name: "CF02", type: "c_channel", categoryTh: "ตัวซี", categoryEn: "C-Channel" },
  { id: "CF04", name: "CF04", type: "c_channel", categoryTh: "ตัวซี", categoryEn: "C-Channel" },
  { id: "CF05", name: "CF05", type: "c_channel", categoryTh: "ตัวซี", categoryEn: "C-Channel" },
  // Mini Lines (มินิ 2 เครื่อง: ML01, ML02)
  { id: "ML01", name: "ML01", type: "mini", categoryTh: "มินิ", categoryEn: "Mini Line" },
  { id: "ML02", name: "ML02", type: "mini", categoryTh: "มินิ", categoryEn: "Mini Line" },
  // Lip Channel (ZF 2 เครื่อง: ZF01, ZF02)
  { id: "ZF01", name: "ZF01", type: "lip_channel", categoryTh: "ZF", categoryEn: "ZF" },
  { id: "ZF02", name: "ZF02", type: "lip_channel", categoryTh: "ZF", categoryEn: "ZF" },
];

// Factory location (FAC) mapping for machine cards
const MACHINE_FAC_MAP: Record<string, string> = {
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

export const MACHINE_CATEGORIES = [
  { key: "pipe" as const, labelTh: "TM", labelEn: "TM (14)", count: 14 },
  { key: "c_channel" as const, labelTh: "CF", labelEn: "CF (4)", count: 4 },
  { key: "mini" as const, labelTh: "มินิ", labelEn: "Mini (2)", count: 2 },
  { key: "lip_channel" as const, labelTh: "ZF", labelEn: "ZF (2)", count: 2 },
];

export const USER_EXACT_SAP_SAMPLE_TEXT = "";

// Default sample Pick List Orders for testing Outbound flow
const INITIAL_PICK_LISTS: PickListOrder[] = [];

// Helper to parse TSV/Table text pasted from Excel or SAP
function parseRawTableText(text: string): Omit<PickListItem, "id" | "status">[] {
  if (!text || !text.trim()) return [];
  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  const items: Omit<PickListItem, "id" | "status">[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    // Skip header lines
    if (
      lower.includes("sales document") ||
      lower.includes("material description") ||
      lower.includes("requirement quantity") ||
      lower.includes("หนา certificated") ||
      (lower.includes("storage location") && lower.includes("batch")) ||
      lower.startsWith("bom item")
    ) {
      continue;
    }

    // Split by tab FIRST (do NOT trim line before split to preserve empty columns)
    let cols = line.split("\t").map((c) => c.trim());
    if (cols.length < 3) {
      cols = line.trim().split(/\s{2,}/).map((c) => c.trim());
    }

    if (cols.length < 2) continue;

    // Locate 10-character Batch code (e.g. BP00168280, CH00227080, 26SL00189A)
    let B = -1;
    for (let i = 0; i < cols.length; i++) {
      if (/^[A-Za-z0-9]{10}$/.test(cols[i]) && !/^\d{10}$/.test(cols[i])) {
        B = i;
        break;
      }
    }
    if (B === -1) {
      for (let i = 0; i < cols.length; i++) {
        if (/^[A-Za-z0-9]{10}$/.test(cols[i])) {
          B = i;
          break;
        }
      }
    }

    let batch = "";
    let material = "";
    let description = "";
    let reqQty = 0;
    let unit = "KG";
    let storageLocation = "";
    let bomItem = "0010";
    let itemCategory = "L";
    let operation = "0010";
    let sequence = "0";
    let plant = "1200";

    if (B !== -1) {
      batch = cols[B].toUpperCase();

      // Check if SAP Export format (e.g. Batch is at index ~4)
      if (cols.length >= 8 && B >= 3 && B <= 5) {
        material = cols[B - 3] || cols[B - 1] || "";
        storageLocation = cols[B - 1] || "";

        // Find description column (contains Thai description or long text or cols[B+7])
        const descCol = cols.find((c, idx) => idx > B && (c.includes("วัตถุดิบ") || c.includes("ท่อ") || c.includes("Coil") || c.includes("Film") || c.length > 15));
        description = descCol || cols[B + 7] || "";

        // Find weight / reqQty (numeric value > 0 around B+3 or B+2 or in cols)
        let weight = 0;
        if (cols[B + 3]) {
          const parsedW = parseFloat(cols[B + 3].replace(/,/g, ""));
          if (!isNaN(parsedW) && parsedW > 0) weight = parsedW;
        }
        if (weight === 0 && cols[B + 2]) {
          const parsedW = parseFloat(cols[B + 2].replace(/,/g, ""));
          if (!isNaN(parsedW) && parsedW > 0) weight = parsedW;
        }
        if (weight === 0) {
          for (let i = B + 1; i < cols.length; i++) {
            const num = parseFloat(cols[i].replace(/,/g, ""));
            if (!isNaN(num) && num > 50) {
              weight = num;
              break;
            }
          }
        }
        reqQty = weight > 0 ? weight : 0;
        unit = "KG";
      } else if (cols.length >= 11 && B === 10) {
        // Standard BOM 11-column format
        bomItem = cols[0] || "0010";
        material = cols[1] || "";
        description = cols[2] || "";
        reqQty = parseFloat(cols[3]?.replace(/,/g, "") || "0") || 0;
        unit = cols[4] || "KG";
        itemCategory = cols[5] || "L";
        operation = cols[6] || "0010";
        sequence = cols[7] || "0";
        plant = cols[8] || "1200";
        storageLocation = cols[9] || "";
      } else {
        // Generic multi-column layout with batch at B
        material = cols[0] !== batch ? cols[0] : (cols[1] || "");
        description = cols.find((c) => c !== batch && c.length > 10) || "";
        storageLocation = cols.find((c) => /^[0-9][A-Z0-9]{2,4}$/.test(c) || c.startsWith("2E") || c.includes("-")) || "";

        for (let i = 0; i < cols.length; i++) {
          if (i !== B) {
            const num = parseFloat(cols[i].replace(/,/g, ""));
            if (!isNaN(num) && num > 0) {
              reqQty = num;
              break;
            }
          }
        }
      }
    } else {
      // Row has no 10-character batch (e.g. BOM header/summary line), skip it
      continue;
    }

    if (/^[A-Za-z0-9]{10}$/.test(batch)) {
      items.push({
        bomItem,
        material,
        description,
        reqQty: isNaN(reqQty) ? 0 : reqQty,
        unit: unit || "KG",
        itemCategory,
        operation,
        sequence,
        plant,
        storageLocation,
        batch: batch.toUpperCase(),
      });
    }
  }

  return items;
}

// Helper to decode binary file buffer supporting UTF-8 and Windows-874 / TIS-620 (Thai SAP / Excel CSV exports)
export function decodeFileBuffer(buffer: ArrayBuffer): string {
  const uint8 = new Uint8Array(buffer);

  // 1. Try UTF-8 decoding
  const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
  const utf8Text = utf8Decoder.decode(uint8);

  // Count replacement characters (\uFFFD) indicating invalid UTF-8 sequences
  const replacementCount = (utf8Text.match(/\uFFFD/g) || []).length;

  // Check if buffer contains typical Windows-874 / TIS-620 Thai bytes (0xA1 - 0xFB)
  let thaiByteCount = 0;
  for (let i = 0; i < Math.min(uint8.length, 5000); i++) {
    if (uint8[i] >= 0xA1 && uint8[i] <= 0xFB) {
      thaiByteCount++;
    }
  }

  const hasUtf8Thai = /[\u0E00-\u0E7F]/.test(utf8Text);

  // If UTF-8 produced replacement characters () OR buffer contains raw Thai bytes but UTF-8 has no Thai characters:
  if (replacementCount > 0 || (thaiByteCount > 5 && !hasUtf8Thai)) {
    try {
      const thaiDecoder = new TextDecoder("windows-874");
      const thaiText = thaiDecoder.decode(uint8);
      if (/[\u0E00-\u0E7F]/.test(thaiText)) {
        return thaiText;
      }
    } catch {
      try {
        const tisDecoder = new TextDecoder("tis-620");
        const tisText = tisDecoder.decode(uint8);
        if (/[\u0E00-\u0E7F]/.test(tisText)) {
          return tisText;
        }
      } catch {}
    }
  }

  return utf8Text;
}

// Helper to parse and sanitize weight in kg, preventing scientific notation artifacts (e.g. SLoc 2E09 being read as 2,000,000,000 kg)
export function sanitizeWeightKg(val: any, rawStr?: string): number {
  if (val === null || val === undefined) return 0;
  const str = String(rawStr !== undefined ? rawStr : val).trim();
  if (
    !str ||
    str === "-" ||
    str === "0" ||
    str === "0.00" ||
    str.includes("2E09") ||
    str.includes("2e09") ||
    str.includes("2.00E+09") ||
    str.includes("2.00e+09") ||
    str === "2000000000" ||
    str === "2,000,000,000" ||
    /2e09/i.test(str)
  ) {
    return 0;
  }
  const cleanStr = str.replace(/,/g, "").replace(/kg/gi, "").trim();
  const num = typeof val === "number" && !isNaN(val) ? val : parseFloat(cleanStr);
  if (isNaN(num) || num <= 0 || num >= 1000000) {
    // Over 1,000,000 kg is impossible for a steel slit coil (indicates an artifact like 2E09 = 2 billion)
    return 0;
  }
  return num;
}

// Helper to format thickness and width with exactly 2 decimal places (.toFixed(2))
export function formatDimension2Decimals(
  val: string | number | undefined | null,
  defaultIfEmpty?: string
): string {
  if (val === undefined || val === null || val === "") {
    return defaultIfEmpty !== undefined ? defaultIfEmpty : "-";
  }
  if (val === "-") return "-";
  const str = String(val).trim();
  if (str === "-" || str === "รอข้อมูล SAP" || str === "รอระบบ SAP") {
    return str;
  }
  const match = str.match(/-?\d+(?:\.\d+)?/);
  if (!match) return str;
  const num = parseFloat(match[0]);
  if (isNaN(num)) return str;
  return `${num.toFixed(2)} mm`;
}

// Unified parser for SAP rows extracted from Excel (.xlsx/.xls) or parsed CSV/TSV table text
export function parseSapRows(rawRows: any[][]): SapMasterItem[] {
  if (!rawRows || rawRows.length === 0) return [];
  const items: SapMasterItem[] = [];

  // Dynamic Column Indexes
  let batchIdx = -1;
  let salesDocIdx = -1;
  let materialNoIdx = -1;
  let certThicknessIdx = -1;
  let storageLocationIdx = -1;
  let targetThicknessIdx = -1;
  let widthIdx = -1;
  let weightIdx = -1;
  let qualityClassIdx = -1;
  let gradeIdx = -1;
  let manufacturerIdx = -1;
  let descriptionIdx = -1;
  let coilNoIdx = -1;
  let conditionTextIdx = -1;

  let headerRowIdx = -1;

  // 1. Detect header row within the first 15 rows
  for (let r = 0; r < Math.min(rawRows.length, 15); r++) {
    const row = rawRows[r];
    if (!Array.isArray(row) || row.length === 0) continue;
    const rowText = row.map((c) => String(c ?? "").toLowerCase()).join(" ");

    const hasHeaderKeywords =
      rowText.includes("batch") ||
      rowText.includes("แบท") ||
      rowText.includes("เเบต") ||
      rowText.includes("sales") ||
      rowText.includes("material") ||
      rowText.includes("thick") ||
      rowText.includes("หนา") ||
      rowText.includes("width") ||
      rowText.includes("กว้าง") ||
      rowText.includes("unrestricted") ||
      rowText.includes("น้ำหนัก") ||
      rowText.includes("weight") ||
      rowText.includes("grade") ||
      rowText.includes("เกรด") ||
      rowText.includes("storage") ||
      rowText.includes("location") ||
      rowText.includes("คอยล์");

    if (hasHeaderKeywords) {
      headerRowIdx = r;
      row.forEach((col, idx) => {
        const c = String(col ?? "").toLowerCase().trim();
        if (c === "batch" || c.includes("เเบต") || c.includes("แบท") || c.includes("เลขที่ batch") || c.includes("lot") || c.includes("หมายเลขแบท") || c.includes("บาร์โค้ด")) batchIdx = idx;
        else if (c.includes("sales") || c.includes("order") || c.includes("เอกสาร") || c.includes("ใบสั่ง") || c === "so" || c === "s/o") salesDocIdx = idx;
        else if (c.includes("discription") || c.includes("description") || c.includes("รายละเอียด") || c.includes("ชื่อสินค้า") || c === "ชื่อ") descriptionIdx = idx;
        else if (c.includes("material") || c.includes("รหัส") || c.includes("วัตถุดิบ") || (c.includes("item") && materialNoIdx === -1)) materialNoIdx = idx;
        else if (c.includes("cert") || c.includes("หนา certificated") || c.includes("หนาcert") || c.includes("thick") || c === "หนา") certThicknessIdx = idx;
        else if (c.includes("storage") || c.includes("location") || c.includes("คลัง") || c.includes("sloc") || c.includes("ตำแหน่ง") || c.includes("ที่เก็บ")) storageLocationIdx = idx;
        else if (c.includes("เป้าหมาย") || c.includes("target")) targetThicknessIdx = idx;
        else if (c.includes("กว้าง") || c.includes("width")) widthIdx = idx;
        else if (c.includes("unrestricted") || c.includes("น้ำหนัก") || c.includes("weight") || c.includes("kg") || c.includes("กก") || (c.includes("qty") && weightIdx === -1) || c.includes("ปริมาณ")) weightIdx = idx;
        else if (c.includes("ชั้นคุณภาพ") || c.includes("quality") || c.includes("class") || c.includes("เกรดคุณภาพ")) qualityClassIdx = idx;
        else if (c.includes("grade") || c.includes("เกรด") || c === "เหล็ก") gradeIdx = idx;
        else if (c.includes("ผู้ผลิต") || c.includes("manufacturer") || c.includes("maker") || c.includes("vendor") || c.includes("โรงงาน")) manufacturerIdx = idx;
        else if (c.includes("คอยล์") || c.includes("coil") || c.includes("หมายเลขคอยล์") || c.includes("แม่คอยล์")) coilNoIdx = idx;
        else if (c.includes("สภาพ") || c.includes("condition") || c.includes("text") || c.includes("หมายเหตุ") || c.includes("remark") || c.includes("สถานะ")) conditionTextIdx = idx;
      });
      break;
    }
  }

  // 2. Process all data rows (guaranteeing no dropped rows)
  for (let r = 0; r < rawRows.length; r++) {
    if (r <= headerRowIdx) continue;
    const row = rawRows[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    // Convert row items to trimmed strings
    const cells = row.map((cell) => (cell !== null && cell !== undefined ? String(cell).trim() : ""));

    // Check if entire row is empty
    if (cells.every((c) => c.length === 0)) continue;

    // Check if this row is another repeated header row
    const rowStr = cells.join(" ").toLowerCase();
    if (
      rowStr.includes("sales document") ||
      rowStr.includes("material no") ||
      (rowStr.includes("batch") && rowStr.includes("storage"))
    ) {
      continue;
    }

    // Determine Batch column index for this row
    let B = batchIdx;

    if (B === -1 || B >= cells.length || !cells[B]) {
      // 1. Search for standard alphanumeric/numeric batch pattern (8-15 chars)
      for (let i = 0; i < cells.length; i++) {
        const val = cells[i];
        if (/^[A-Za-z0-9\-_]{8,15}$/.test(val)) {
          B = i;
          break;
        }
      }
      // 2. Search for any 6-25 char code containing letters
      if (B === -1) {
        for (let i = 0; i < cells.length; i++) {
          const val = cells[i];
          if (/^[A-Za-z0-9\-_]{6,25}$/.test(val) && /[A-Za-z]/.test(val)) {
            B = i;
            break;
          }
        }
      }
      // 3. Fallback standard SAP batch positions (column 4 or column 0)
      if (B === -1) {
        if (cells.length >= 5 && cells[4]) B = 4;
        else if (cells[0]) B = 0;
      }
    }

    if (B === -1 || !cells[B]) continue;

    const rawBatchCode = cells[B].replace(/[^A-Za-z0-9\-_]/g, "").trim().toUpperCase();
    if (!rawBatchCode || rawBatchCode.length < 3) continue;

    // Extract attributes with robust fallbacks
    const salesDoc = (salesDocIdx !== -1 && cells[salesDocIdx]) || (B >= 4 ? cells[B - 4] : cells[0] || "");
    const materialNo = (materialNoIdx !== -1 && cells[materialNoIdx]) || (B >= 3 ? cells[B - 3] : cells[1] || "");
    
    let certThickness = (certThicknessIdx !== -1 && cells[certThicknessIdx]) || (B >= 2 ? cells[B - 2] : cells[2] || "");
    if (certThickness && !isNaN(Number(certThickness)) && !certThickness.includes("mm")) {
      certThickness = `${certThickness} mm`;
    }

    let storageLocation = (storageLocationIdx !== -1 && cells[storageLocationIdx]) || (B >= 1 ? cells[B - 1] : cells[3] || "");
    if (storageLocation.includes("E+") || storageLocation.includes("e+") || storageLocation === "2000000000" || storageLocation === "2.00E+09") {
      storageLocation = "2E09";
    }

    let targetThickness = (targetThicknessIdx !== -1 && cells[targetThicknessIdx]) || cells[B + 1] || certThickness || "";
    if (targetThickness && !isNaN(Number(targetThickness)) && !targetThickness.includes("mm")) {
      targetThickness = `${targetThickness} mm`;
    }

    let width = (widthIdx !== -1 && cells[widthIdx]) || cells[B + 2] || "";
    if (width && !isNaN(Number(width)) && !width.includes("mm")) {
      width = `${width} mm`;
    }

    // Extract weight / Unrestricted (kg)
    let weightKg = 0;
    if (weightIdx !== -1 && cells[weightIdx] !== undefined) {
      // Prioritize the detected "Unrestricted" column from header (e.g. 0, 1500)
      weightKg = sanitizeWeightKg(cells[weightIdx]);
    } else if (cells[B + 3] !== undefined && sanitizeWeightKg(cells[B + 3]) > 0) {
      // Standard SAP layout position: Column B+3
      weightKg = sanitizeWeightKg(cells[B + 3]);
    } else if (weightIdx === -1) {
      // Fallback only if no header found at all; strictly exclude SLoc (e.g. 2E09) and other columns
      for (let i = 0; i < cells.length; i++) {
        if (
          i !== B &&
          i !== salesDocIdx &&
          i !== materialNoIdx &&
          i !== storageLocationIdx &&
          i !== certThicknessIdx &&
          i !== targetThicknessIdx &&
          i !== widthIdx &&
          i !== coilNoIdx
        ) {
          const w = sanitizeWeightKg(cells[i]);
          if (w > 0 && w < 100000) {
            weightKg = w;
            break;
          }
        }
      }
    }

    const qualityClass = (qualityClassIdx !== -1 && cells[qualityClassIdx]) || cells[B + 4] || "-";
    const grade = (gradeIdx !== -1 && cells[gradeIdx]) || cells[B + 5] || "-";
    const manufacturer = (manufacturerIdx !== -1 && cells[manufacturerIdx]) || cells[B + 6] || "-";
    const description = (descriptionIdx !== -1 && cells[descriptionIdx]) || cells[B + 7] || "";
    const coilNo = (coilNoIdx !== -1 && cells[coilNoIdx]) || cells[B + 8] || "";
    const conditionText = (conditionTextIdx !== -1 && cells[conditionTextIdx]) || cells[B + 9] || "";

    items.push({
      salesDoc,
      materialNo,
      certThickness: certThickness || "-",
      storageLocation: storageLocation || "-",
      batch: rawBatchCode,
      targetThickness: targetThickness || certThickness || "-",
      width: width || "-",
      weightKg,
      unrestricted: `${weightKg.toLocaleString()} kg`,
      qualityClass,
      grade,
      manufacturer,
      description,
      coilNo,
      conditionText,
    });
  }

  return items;
}

// Helper to parse SAP TSV / Table text pasted from SAP / Excel
export function parseRawSapTsvText(rawText: string): SapMasterItem[] {
  if (!rawText || !rawText.trim()) return [];

  // Try using XLSX to parse string directly (handles quotes, commas, tabs, and multiline values natively)
  try {
    const workbook = XLSX.read(rawText, { type: "string" });
    if (workbook.SheetNames.length > 0) {
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
      if (rows && rows.length > 0) {
        const parsed = parseSapRows(rows);
        if (parsed.length > 0) return parsed;
      }
    }
  } catch {
    // fallback to manual line splitting
  }

  // Fallback line & delimiter splitting
  const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const rows: string[][] = [];

  for (const line of lines) {
    let cols: string[];
    if (line.includes("\t")) {
      cols = line.split("\t");
    } else if (line.includes(",") && (line.match(/,/g) || []).length >= 2) {
      // Split by comma respecting quotes
      cols = line.match(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)?.map((c) => c.replace(/^,/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim()) || line.split(",");
    } else if (line.includes(";") && (line.match(/;/g) || []).length >= 2) {
      cols = line.split(";");
    } else if (line.includes("|")) {
      cols = line.split("|");
    } else {
      cols = line.split(/\s{2,}/);
    }
    rows.push(cols.map((c) => c.trim().replace(/^["']|["']$/g, "")));
  }

  return parseSapRows(rows);
}

// Sound alert generator using Web Audio API
function playScanSound(success: boolean) {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    if (success) {
      // Pleasant double-beep (880Hz then 1760Hz)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(880, ctx.currentTime);
      gain1.gain.setValueAtTime(0.12, ctx.currentTime);
      gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(ctx.currentTime);
      osc1.stop(ctx.currentTime + 0.08);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(1760, ctx.currentTime + 0.09);
      gain2.gain.setValueAtTime(0.12, ctx.currentTime + 0.09);
      gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(ctx.currentTime + 0.09);
      osc2.stop(ctx.currentTime + 0.18);
    } else {
      // Low buzz / error tone (180Hz sawtooth)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(180, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.28);
    }
  } catch {
    // AudioContext blocked or not supported
  }
}

export function generate3000SapRecords(): SapMasterItem[] {
  return [];
}

// Format a Date object as local YYYY-MM-DD (avoiding UTC day-shift during 00:00-06:59 local time)
function formatLocalYMD(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Generate record from shopfloor scan (Defaults to 3 shopfloor columns: Batch, Machine, Location; hasSapData: false)
function generateRecordFromBatch(
  batch: string,
  mode: "inbound" | "outbound",
  batchLocation: string = "-",
  batchMachine: string = "SM01",
  sapMap?: Map<string, SapMasterItem>,
  scannedBy?: string
): SlitBarcodeRecord {
  const now = new Date();
  const timestamp = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const dateStr = formatLocalYMD(now);
  
  const matchedSap = sapMap?.get(batch.trim().toUpperCase());

  if (matchedSap) {
    return {
      id: `SLIT-${mode.toUpperCase()}-${Date.now()}-${batch}`,
      mode,
      scanTimestamp: `${dateStr} ${timestamp}`,
      batch,
      machine: batchMachine || "SM01",
      location: batchLocation || "-",
      hasSapData: true,
      certThickness: matchedSap.certThickness,
      width: matchedSap.width,
      weightKg: matchedSap.weightKg,
      unrestricted: matchedSap.unrestricted,
      grade: matchedSap.grade,
      manufacturer: matchedSap.manufacturer,
      storageLocation: matchedSap.storageLocation || batchLocation,
      salesDoc: matchedSap.salesDoc,
      materialNo: matchedSap.materialNo,
      targetThickness: matchedSap.targetThickness,
      qualityClass: matchedSap.qualityClass,
      description: matchedSap.description,
      coilNo: matchedSap.coilNo,
      conditionText: matchedSap.conditionText,
      ...(scannedBy ? { scannedBy } : {}),
    };
  }

  // Shopfloor Scan Record without SAP Master Data
  return {
    id: `SLIT-${mode.toUpperCase()}-${Date.now()}-${batch}`,
    mode,
    scanTimestamp: `${dateStr} ${timestamp}`,
    batch,
    machine: batchMachine || "SM01",
    location: batchLocation || "-",
    hasSapData: false,
    storageLocation: batchLocation || "-",
    ...(scannedBy ? { scannedBy } : {}),
  };
}

// Helper: Merge / Upsert SlitBarcodeRecord by Batch, ensuring no duplicate transaction rows
// and replacing "รอข้อมูล SAP" with real SAP values whenever available.
export function mergeSlitBarcodeRecords(
  existing: SlitBarcodeRecord,
  incoming: Partial<SlitBarcodeRecord>,
  sapMap?: Map<string, SapMasterItem>
): SlitBarcodeRecord {
  const bKey = (incoming.batch || existing.batch || "").trim().toUpperCase();
  const matchedSap = sapMap?.get(bKey);

  const hasIncomingSap = incoming.hasSapData === true || (Boolean(incoming.certThickness) && incoming.certThickness !== "รอข้อมูล SAP");
  const hasExistingSap = existing.hasSapData === true || (Boolean(existing.certThickness) && existing.certThickness !== "รอข้อมูล SAP");
  const hasSap = Boolean(matchedSap) || hasIncomingSap || hasExistingSap;

  // Real SAP data values: prioritize matched SAP Master Data, then incoming with SAP, then existing with SAP
  const certThickness = matchedSap?.certThickness || (hasIncomingSap ? incoming.certThickness : (hasExistingSap ? existing.certThickness : undefined)) || existing.certThickness || incoming.certThickness;
  const width = matchedSap?.width || (hasIncomingSap ? incoming.width : (hasExistingSap ? existing.width : undefined)) || existing.width || incoming.width;
  const weightKg = matchedSap ? matchedSap.weightKg : (hasIncomingSap && incoming.weightKg !== undefined ? incoming.weightKg : (hasExistingSap && existing.weightKg !== undefined ? existing.weightKg : (incoming.weightKg !== undefined ? incoming.weightKg : existing.weightKg)));
  const unrestricted = matchedSap?.unrestricted || (hasIncomingSap ? incoming.unrestricted : (hasExistingSap ? existing.unrestricted : undefined)) || existing.unrestricted || incoming.unrestricted;
  const grade = matchedSap?.grade || (hasIncomingSap ? incoming.grade : (hasExistingSap ? existing.grade : undefined)) || existing.grade || incoming.grade;
  const manufacturer = matchedSap?.manufacturer || (hasIncomingSap ? incoming.manufacturer : (hasExistingSap ? existing.manufacturer : undefined)) || existing.manufacturer || incoming.manufacturer;
  const description = matchedSap?.description || (hasIncomingSap ? incoming.description : (hasExistingSap ? existing.description : undefined)) || existing.description || incoming.description;
  const salesDoc = matchedSap?.salesDoc || incoming.salesDoc || existing.salesDoc;
  const materialNo = matchedSap?.materialNo || incoming.materialNo || existing.materialNo;
  const targetThickness = matchedSap?.targetThickness || incoming.targetThickness || existing.targetThickness;
  const qualityClass = matchedSap?.qualityClass || incoming.qualityClass || existing.qualityClass;
  const coilNo = matchedSap?.coilNo || incoming.coilNo || existing.coilNo;

  // Location tracking: preserve previous location if changing
  const incomingLoc = incoming.location?.trim();
  const existingLoc = existing.location?.trim();
  let prevLoc = incoming.previousLocation || existing.previousLocation;
  if (!prevLoc && incomingLoc && existingLoc && incomingLoc !== existingLoc) {
    prevLoc = existingLoc;
  }
  const finalLoc = incomingLoc || existingLoc || "-";

  // Order No & Transfer Document No: prefer non-empty
  const finalOrderNo = incoming.orderNo || existing.orderNo;
  const finalTransferDocNo = incoming.transferDocNo || existing.transferDocNo;

  return {
    ...existing,
    ...incoming,
    id: existing.id || incoming.id || `SLIT-${Date.now()}-${bKey}`,
    batch: bKey,
    orderNo: finalOrderNo,
    ...(finalTransferDocNo ? { transferDocNo: finalTransferDocNo } : {}),
    mode: incoming.mode || existing.mode || "inbound",
    location: finalLoc,
    storageLocation: incoming.storageLocation || existing.storageLocation || finalLoc,
    previousLocation: prevLoc,
    machine: incoming.machine || existing.machine || "SM01",
    scanTimestamp: incoming.scanTimestamp || existing.scanTimestamp,
    conditionText: incoming.conditionText || existing.conditionText,
    hasSapData: hasSap,
    certThickness,
    width,
    weightKg,
    unrestricted,
    grade,
    manufacturer,
    description,
    salesDoc,
    materialNo,
    targetThickness,
    qualityClass,
    coilNo,
    ...(incoming.scannedBy || existing.scannedBy
      ? { scannedBy: incoming.scannedBy || existing.scannedBy }
      : {}),
  };
}

export function SlitFilmManagement({
  onLogTransaction,
  activeMode: externalMode,
  onModeChange,
  onNavigateToAdminShiftSchedule,
}: SlitFilmManagementProps) {
  const { language } = useLanguage();
  const { canAccessSubMenu, currentUser } = useAuth();
  const isThai = language === "th";
  const currentActorName = currentUser
    ? `${currentUser.employeeName}${currentUser.employeeId ? ` (${currentUser.employeeId})` : ""}`
    : isThai
    ? "ไม่ระบุผู้ใช้"
    : "Unknown User";
  const canReadSlitPickLists =
    canAccessSubMenu("slit.inbound_outbound") ||
    canAccessSubMenu("slit.daily_report") ||
    canAccessSubMenu("slit.movement_history");
  const canAccessSlitInboundOutbound = canAccessSubMenu("slit.inbound_outbound");
  const canAccessSlitReturn = canAccessSubMenu("slit.return_warehouse");

  // Mode: Inbound vs Outbound vs Operator Receive vs Movement History vs Relocate Layout vs Stock Balance vs Space Management vs Return Warehouse vs Equipment Inspection vs Transfer Car Report vs TMT Recheck vs TMT Recheck Report
  const [internalMode, setInternalMode] = useState<"inbound" | "outbound" | "operator_receive" | "movement_history" | "relocate_layout" | "stock_balance" | "space_management" | "location_3d" | "return_warehouse" | "daily_report" | "equipment_inspection" | "workforce_management" | "transfer_car_report" | "tmt_recheck" | "tmt_recheck_report">("inbound");
  const activeMode = externalMode ?? internalMode;
  const setActiveMode = (mode: "inbound" | "outbound" | "operator_receive" | "movement_history" | "relocate_layout" | "stock_balance" | "space_management" | "location_3d" | "return_warehouse" | "daily_report" | "equipment_inspection" | "workforce_management" | "transfer_car_report" | "tmt_recheck" | "tmt_recheck_report") => {
    setInternalMode(mode);
    onModeChange?.(mode);
  };

  // Protected auto-save drafts for in-progress scan rounds (survive reloads & cache pruning)
  const initialInboundDraft = useMemo(() => {
    const loaded = loadProtectedDraft<{
      selectedMachine: string | null;
      selectedLocation: string;
      inboundTransferDocNo: string;
      currentSessionBatches: SlitBarcodeRecord[];
    }>("slit_inbound_session_v1", {
      selectedMachine: null,
      selectedLocation: "",
      inboundTransferDocNo: "",
      currentSessionBatches: [],
    });
    const batches = Array.isArray(loaded.data?.currentSessionBatches)
      ? loaded.data.currentSessionBatches
      : [];
    if (!loaded.restored || batches.length === 0) {
      return {
        restored: false,
        selectedMachine: null as string | null,
        selectedLocation: "",
        inboundTransferDocNo: "",
        currentSessionBatches: [] as SlitBarcodeRecord[],
      };
    }
    return {
      restored: true,
      selectedMachine:
        typeof loaded.data.selectedMachine === "string" ? loaded.data.selectedMachine : null,
      selectedLocation:
        typeof loaded.data.selectedLocation === "string" ? loaded.data.selectedLocation : "",
      inboundTransferDocNo:
        typeof loaded.data.inboundTransferDocNo === "string"
          ? loaded.data.inboundTransferDocNo
          : "",
      currentSessionBatches: batches,
    };
  }, []);

  const initialRelocateDraft = useMemo(() => {
    const loaded = loadProtectedDraft<{
      relocateBatchList: RelocateBatchItem[];
      destinationLayout: string;
    }>("slit_relocate_v1", {
      relocateBatchList: [],
      destinationLayout: "",
    });
    const list = Array.isArray(loaded.data?.relocateBatchList)
      ? loaded.data.relocateBatchList
      : [];
    if (!loaded.restored || list.length === 0) {
      return {
        restored: false,
        relocateBatchList: [] as RelocateBatchItem[],
        destinationLayout: "",
      };
    }
    return {
      restored: true,
      relocateBatchList: list,
      destinationLayout:
        typeof loaded.data.destinationLayout === "string" ? loaded.data.destinationLayout : "",
    };
  }, []);

  // Step 1: Selected Source Machine for Inbound (Starts null so employee picks before scanning)
  const [selectedMachine, setSelectedMachine] = useState<string | null>(
    () => initialInboundDraft.selectedMachine
  );

  // Inbound Source Type: "internal" (SM01-SM04) vs "external" (รับเข้าภายนอก/ซื้อจากลูกค้า)
  const [inboundSourceType, setInboundSourceType] = useState<"internal" | "external">("internal");
  const [externalLocationInput, setExternalLocationInput] = useState<string>("");
  const [externalLocationLayer, setExternalLocationLayer] = useState<1 | 2 | null>(null);
  const [externalLocationLayerPrompt, setExternalLocationLayerPrompt] = useState<string | null>(null);
  const [isExternalLocationCameraActive, setIsExternalLocationCameraActive] = useState<boolean>(false);
  const [externalBatchInput, setExternalBatchInput] = useState<string>("");
  const [externalBatchError, setExternalBatchError] = useState<string | null>(null);
  const [externalScannedSuccessToast, setExternalScannedSuccessToast] = useState<string | null>(null);
  const [isExternalCameraActive, setIsExternalCameraActive] = useState<boolean>(false);
  const externalLocationInputRef = useRef<HTMLInputElement>(null);
  const externalLocationCameraBoxRef = useRef<HTMLDivElement>(null);
  const externalBatchInputRef = useRef<HTMLInputElement>(null);
  const externalCameraBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeMode !== "inbound" || inboundSourceType !== "external") {
      setIsExternalCameraActive(false);
      setIsExternalLocationCameraActive(false);
    }
  }, [activeMode, inboundSourceType]);

  useEffect(() => {
    if (isExternalCameraActive) {
      setTimeout(() => {
        externalCameraBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }, [isExternalCameraActive]);

  useEffect(() => {
    if (isExternalLocationCameraActive) {
      setTimeout(() => {
        externalLocationCameraBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }, [isExternalLocationCameraActive]);

  // Inbound Machines List (Default SM01-SM04, extensible by user and persisted in localStorage)
  const [inboundMachines, setInboundMachines] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_INBOUND_MACHINES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return AVAILABLE_MACHINES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_INBOUND_MACHINES, JSON.stringify(inboundMachines));
    } catch {}
  }, [inboundMachines]);

  // Add New Inbound Machine Modal State
  const [isAddInboundMachineOpen, setIsAddInboundMachineOpen] = useState<boolean>(false);
  const [newInboundMachineCode, setNewInboundMachineCode] = useState<string>("");
  const [addInboundMachineError, setAddInboundMachineError] = useState<string | null>(null);

  const getSuggestedNextInboundMachine = useCallback((machines: string[]) => {
    let maxNum = 0;
    machines.forEach((m) => {
      const match = /^SM(\d+)$/i.exec(m.trim());
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    });
    const nextNum = maxNum > 0 ? maxNum + 1 : machines.length + 1;
    return `SM${String(nextNum).padStart(2, "0")}`;
  }, []);

  const handleOpenAddInboundMachine = () => {
    setAddInboundMachineError(null);
    setNewInboundMachineCode(getSuggestedNextInboundMachine(inboundMachines));
    setIsAddInboundMachineOpen(true);
  };

  const handleAddInboundMachineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newInboundMachineCode.trim().toUpperCase();
    if (!cleaned) {
      setAddInboundMachineError(
        isThai ? "กรุณาระบุรหัสเครื่องจักร (เช่น SM05)" : "Please enter a machine code (e.g. SM05)"
      );
      return;
    }
    if (inboundMachines.some((m) => m.toUpperCase() === cleaned)) {
      setAddInboundMachineError(
        isThai ? `รหัสเครื่องจักร "${cleaned}" มีอยู่ในระบบแล้ว` : `Machine "${cleaned}" already exists`
      );
      return;
    }

    setInboundMachines((prev) => [...prev, cleaned]);
    setIsAddInboundMachineOpen(false);
    setNewInboundMachineCode("");
    setAddInboundMachineError(null);
    setNotificationToast({
      type: "success",
      message: isThai
        ? `เพิ่มเครื่องจักรรับเข้า [ ${cleaned} ] สำเร็จเรียบร้อยแล้ว`
        : `Successfully added inbound machine [ ${cleaned} ]`,
    });
    onLogTransaction?.(`Added Inbound Machine ${cleaned}`, cleaned, "Completed");
  };

  const handleDeleteInboundMachine = async (machineId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const result = await Swal.fire({
      title: isThai ? `ลบเครื่องจักร ${machineId}?` : `Remove Machine ${machineId}?`,
      text: isThai
        ? `ต้องการนำเครื่องจักร [ ${machineId} ] ออกจากรายการหน้า + รับเข้า ใช่หรือไม่?`
        : `Do you want to remove machine [ ${machineId} ] from Inbound selection?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ลบเครื่องจักร" : "Remove",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
      reverseButtons: true,
    });

    if (result.isConfirmed) {
      setInboundMachines((prev) => prev.filter((m) => m !== machineId));
      if (selectedMachine === machineId) {
        setSelectedMachine(null);
      }
      setNotificationToast({
        type: "info",
        message: isThai
          ? `ลบเครื่องจักร [ ${machineId} ] ออกจากรายการแล้ว`
          : `Removed machine [ ${machineId} ]`,
      });
    }
  };

  // Step 2: Location configuration for current Inbound round
  const [selectedLocation, setSelectedLocation] = useState<string>(
    () => initialInboundDraft.selectedLocation
  );

  // Barcode Scanner Modal State (auto-open if an unsaved inbound scan draft was restored)
  const [isScannerModalOpen, setIsScannerModalOpen] = useState<boolean>(
    () =>
      Boolean(
        initialInboundDraft.restored &&
          initialInboundDraft.currentSessionBatches.length > 0 &&
          initialInboundDraft.selectedMachine
      )
  );

  // Current session batches (isolated scan round before committing to storage)
  const [currentSessionBatches, setCurrentSessionBatches] = useState<SlitBarcodeRecord[]>(
    () => initialInboundDraft.currentSessionBatches
  );
  const [inboundTransferDocNo, setInboundTransferDocNo] = useState<string>(
    () => initialInboundDraft.inboundTransferDocNo
  );

  useEffect(() => {
    saveProtectedDraft(
      "slit_inbound_session_v1",
      {
        selectedMachine,
        selectedLocation,
        inboundTransferDocNo,
        currentSessionBatches,
      },
      { isEmpty: currentSessionBatches.length === 0 }
    );
  }, [selectedMachine, selectedLocation, inboundTransferDocNo, currentSessionBatches]);

  // Mandatory Location Scanner Modal State (Chained Modal Workflow)
  const [isLocationModalOpen, setIsLocationModalOpen] = useState<boolean>(false);
  const [isLocationCameraActive, setIsLocationCameraActive] = useState<boolean>(false);
  const [locationBarcode, setLocationBarcode] = useState<string>("");
  const [selectedLocationLayer, setSelectedLocationLayer] = useState<1 | 2 | null>(null);
  const [locationLayerPrompt, setLocationLayerPrompt] = useState<string | null>(null);
  const [locationScanError, setLocationScanError] = useState<string | null>(null);
  const locationInputRef = useRef<HTMLInputElement>(null);

  // Success Notification / Toast State
  const [notificationToast, setNotificationToast] = useState<{
    message: string;
    type: "success" | "info";
  } | null>(null);

  // Auto-dismiss notification toast after 4 seconds
  useEffect(() => {
    if (notificationToast) {
      const timer = setTimeout(() => setNotificationToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notificationToast]);

  // Notify operator once on mount when protected drafts are restored after reload/recovery
  const hasNotifiedDraftRestoreRef = useRef(false);
  useEffect(() => {
    if (hasNotifiedDraftRestoreRef.current) return;
    hasNotifiedDraftRestoreRef.current = true;
    const restoredParts: string[] = [];
    if (initialInboundDraft.restored && initialInboundDraft.currentSessionBatches.length > 0) {
      restoredParts.push(
        isThai
          ? `รับเข้า ${initialInboundDraft.currentSessionBatches.length} ม้วน`
          : `Inbound ${initialInboundDraft.currentSessionBatches.length} coils`
      );
    }
    if (initialRelocateDraft.restored && initialRelocateDraft.relocateBatchList.length > 0) {
      restoredParts.push(
        isThai
          ? `ย้าย Layout ${initialRelocateDraft.relocateBatchList.length} ม้วน`
          : `Relocate ${initialRelocateDraft.relocateBatchList.length} coils`
      );
    }
    if (restoredParts.length > 0) {
      setNotificationToast({
        type: "info",
        message: isThai
          ? `กู้คืนรายการที่สแกนค้างไว้ให้อัตโนมัติ (${restoredParts.join(", ")})`
          : `Auto-restored unsaved scan draft (${restoredParts.join(", ")})`,
      });
    }
  }, [initialInboundDraft, initialRelocateDraft, isThai]);

  // SweetAlert-style Success Modal State
  const [sweetAlertData, setSweetAlertData] = useState<{
    isOpen: boolean;
    machine: string;
    batchCount: number;
    totalWeightKg: number;
    totalWeightTon: string;
    location: string;
    timestamp: string;
  }>({
    isOpen: false,
    machine: "",
    batchCount: 0,
    totalWeightKg: 0,
    totalWeightTon: "0.000",
    location: "",
    timestamp: "",
  });

  // Operator Warning Modal State
  const [operatorWarningModal, setOperatorWarningModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
  }>({
    isOpen: false,
    title: "",
    message: "",
  });

  // SAP Master Data Upload & Mapping State (100% Cloud Firestore Chunked Storage)
  const [isSapModalOpen, setIsSapModalOpen] = useState<boolean>(false);
  const [sapRawText, setSapRawText] = useState<string>("");
  const [sapMasterMap, setSapMasterMap] = useState<Map<string, SapMasterItem>>(() => new Map());
  const [sapChunkCount, setSapChunkCount] = useState<number>(0);
  const legacyLocalSapRef = useRef<SapMasterItem[]>([]);

  // Capture any existing localStorage SAP data once so it can be migrated into Firestore Chunks if Cloud is empty
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SAP_MASTER);
      if (saved) {
        const parsed: SapMasterItem[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          legacyLocalSapRef.current = parsed.map((item) => {
            const safeWeight = sanitizeWeightKg(item.weightKg, item.unrestricted);
            return {
              ...item,
              weightKg: safeWeight,
              unrestricted: `${safeWeight.toLocaleString()} kg`,
            };
          });
        }
        localStorage.removeItem(STORAGE_KEY_SAP_MASTER);
      }
    } catch {}
  }, []);

  // SAP Upload & Processing Animation State
  const [isSapProcessing, setIsSapProcessing] = useState<boolean>(false);
  const [sapProgress, setSapProgress] = useState<number>(0);
  const [sapCurrentStep, setSapCurrentStep] = useState<number>(1);
  const [sapTotalCount, setSapTotalCount] = useState<number>(0);
  const [sapProcessedCount, setSapProcessedCount] = useState<number>(0);
  const sapAnimationTimersRef = useRef<NodeJS.Timeout[]>([]);
  const sapFileInputRef = useRef<HTMLInputElement>(null);
  const sapTextAreaRef = useRef<HTMLTextAreaElement>(null);

  // Clear pending timers on unmount
  useEffect(() => {
    return () => {
      sapAnimationTimersRef.current.forEach((t) => clearTimeout(t));
    };
  }, []);

  // Global paste handler & autofocus when SAP modal opens
  useEffect(() => {
    if (!isSapModalOpen) return;

    const timer = setTimeout(() => {
      sapTextAreaRef.current?.focus();
    }, 80);

    const handleGlobalPasteEvent = (e: ClipboardEvent) => {
      if (!isSapModalOpen || isSapProcessing) return;

      let pasted = e.clipboardData?.getData("text/plain") || e.clipboardData?.getData("text") || "";
      if (!pasted && e.clipboardData?.getData("text/html")) {
        const html = e.clipboardData.getData("text/html");
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const rows = Array.from(doc.querySelectorAll("tr"));
        if (rows.length > 0) {
          pasted = rows
            .map((r) =>
              Array.from(r.querySelectorAll("td, th"))
                .map((c) => c.textContent?.trim() || "")
                .join("\t")
            )
            .join("\n");
        } else {
          pasted = doc.body.textContent || "";
        }
      }

      if (pasted && pasted.trim().length > 0) {
        e.preventDefault();
        handleProcessPastedText(pasted);
      }
    };

    window.addEventListener("paste", handleGlobalPasteEvent);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("paste", handleGlobalPasteEvent);
    };
  }, [isSapModalOpen, isSapProcessing]);

  // Handler to process pasted text immediately with progressive delay animation
  const handleProcessPastedText = (rawText: string) => {
    if (!rawText || !rawText.trim()) return;

    // Immediately trigger progressive animation view so UI never freezes with large data
    setIsSapProcessing(true);
    setSapProgress(8);
    setSapCurrentStep(1);

    // Yield execution to next event loop tick so browser renders animation screen instantly
    setTimeout(() => {
      handlePerformSapMapping(rawText);
    }, 60);
  };

  // Handler to process file uploads (Native Excel .xlsx/.xls or CSV/TSV with Thai encoding support)
  const handleFileUpload = (file: File) => {
    setIsSapProcessing(true);
    setSapProgress(8);
    setSapCurrentStep(1);

    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const buffer = event.target?.result as ArrayBuffer;
        if (!buffer) {
          setIsSapProcessing(false);
          return;
        }

        if (isExcel) {
          // Parse Excel workbook natively using SheetJS (all 2,600+ rows preserved)
          const workbook = XLSX.read(new Uint8Array(buffer), { type: "array" });
          const sheetName = workbook.SheetNames[0];
          const sheet = workbook.Sheets[sheetName];
          const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
          const parsedItems = parseSapRows(rawRows);
          handlePerformSapMapping(parsedItems);
        } else {
          // Parse CSV/TSV/TXT with Windows-874 / TIS-620 and UTF-8 auto-detection
          const decodedText = decodeFileBuffer(buffer);
          if (decodedText && decodedText.trim()) {
            handlePerformSapMapping(decodedText);
          } else {
            setIsSapProcessing(false);
          }
        }
      } catch (err) {
        console.error("File upload parse error:", err);
        setIsSapProcessing(false);
        Swal.fire({
          icon: "error",
          title: isThai ? "เกิดข้อผิดพลาดในการอ่านไฟล์" : "File Read Error",
          text: isThai ? "ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบว่าเป็นไฟล์ Excel หรือ CSV ที่ถูกต้อง" : "Failed to parse file.",
          confirmButtonColor: "#087eaf",
          confirmButtonText: isThai ? "ตกลง" : "OK",
        });
      }
    };

    reader.onerror = () => {
      setIsSapProcessing(false);
    };

    reader.readAsArrayBuffer(file);
  };

  // Function to execute SAP Mapping across shopfloor batches with timed delay animation
  const handlePerformSapMapping = (isDemoOrCustom?: boolean | SapMasterItem[] | string) => {
    let masterData: SapMasterItem[];
    if (Array.isArray(isDemoOrCustom)) {
      masterData = isDemoOrCustom;
    } else if (typeof isDemoOrCustom === "string") {
      masterData = parseRawSapTsvText(isDemoOrCustom);
    } else if (isDemoOrCustom === true) {
      masterData = generate3000SapRecords();
    } else {
      masterData = parseRawSapTsvText(sapRawText);
    }

    if (masterData.length === 0) {
      setIsSapProcessing(false);
      Swal.fire({
        icon: "warning",
        title: isThai ? "ไม่พบข้อมูลในข้อความที่วาง" : "No Valid Records Parsed",
        text: isThai
          ? "ไม่พบข้อมูล Batch ในข้อความที่วาง กรุณาคัดลอกตารางจาก Excel หรือ SAP มาวางในช่องข้อความแล้วลองอีกครั้ง"
          : "No valid Batch items parsed. Please check table formatting and paste again.",
        confirmButtonColor: "#0284c7",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
      return;
    }

    // Clear previous timers
    sapAnimationTimersRef.current.forEach((t) => clearTimeout(t));
    sapAnimationTimersRef.current = [];

    const totalRecords = masterData.length;
    setSapTotalCount(totalRecords);
    setSapProcessedCount(0);
    setSapProgress(12);
    setSapCurrentStep(1);
    setIsSapProcessing(true);

    // Realistic multi-stage progressive delay animation
    // Step 1: 0ms -> 500ms: Validate structure & file header
    const t1 = setTimeout(() => {
      setSapProgress(24);
      setSapProcessedCount(Math.round(totalRecords * 0.24));
      setSapCurrentStep(2);
    }, 500);

    // Step 2: 500ms -> 1100ms: Parse and extract 14 columns
    const t2 = setTimeout(() => {
      setSapProgress(56);
      setSapProcessedCount(Math.round(totalRecords * 0.56));
      setSapCurrentStep(3);
    }, 1100);

    // Step 3: 1100ms -> 1750ms: Cross-match batch barcodes with inventory & machine racks
    const t3 = setTimeout(() => {
      setSapProgress(86);
      setSapProcessedCount(Math.round(totalRecords * 0.86));
      setSapCurrentStep(4);
    }, 1750);

    // Step 4: 1750ms -> 2300ms: Synchronize database and finalize state
    const t4 = setTimeout(() => {
      setSapProgress(100);
      setSapProcessedCount(totalRecords);

      const map = new Map<string, SapMasterItem>(sapMasterMap);
      masterData.forEach((item) => {
        const safeWeight = sanitizeWeightKg(item.weightKg, item.unrestricted);
        map.set(item.batch.trim().toUpperCase(), {
          ...item,
          weightKg: safeWeight,
          unrestricted: `${safeWeight.toLocaleString()} kg`,
        });
      });
      setSapMasterMap(map);
      const bundledItems = Array.from(map.values());
      const calculatedChunks = bundledItems.length === 0 ? 0 : Math.ceil(bundledItems.length / SAP_CHUNK_SIZE);
      setSapChunkCount(calculatedChunks);
      saveSapMasterChunksToCloud(bundledItems).catch(console.error);

      const updatedInboundForCloud: SlitBarcodeRecord[] = [];
      setInboundList((prev) =>
        prev.map((rec) => {
          const match = map.get(rec.batch.trim().toUpperCase());
          if (match) {
            const currentLoc = (rec.location || "").trim();
            const isLocMissing =
              !currentLoc ||
              currentLoc === "-" ||
              currentLoc.toUpperCase() === "PENDING" ||
              currentLoc === "รอระบุ" ||
              currentLoc.includes("รอสแกน");
            const resolvedLocation =
              isLocMissing && match.storageLocation && match.storageLocation !== "-"
                ? match.storageLocation
                : rec.location;
            const enriched: SlitBarcodeRecord = {
              ...rec,
              hasSapData: true,
              salesDoc: match.salesDoc,
              materialNo: match.materialNo,
              certThickness: match.certThickness,
              location: resolvedLocation,
              storageLocation: match.storageLocation || resolvedLocation,
              targetThickness: match.targetThickness,
              width: match.width,
              weightKg: match.weightKg,
              unrestricted: match.unrestricted,
              qualityClass: match.qualityClass,
              grade: match.grade,
              manufacturer: match.manufacturer,
              description: match.description,
              coilNo: match.coilNo,
              conditionText: rec.conditionText || match.conditionText,
            };
            updatedInboundForCloud.push(enriched);
            return enriched;
          }
          return rec;
        })
      );
      if (updatedInboundForCloud.length > 0) {
        batchSaveInboundToCloud(updatedInboundForCloud).catch(console.error);
      }

      const updatedOutboundForCloud: SlitBarcodeRecord[] = [];
      setOutboundList((prev) =>
        prev.map((rec) => {
          const match = map.get(rec.batch.trim().toUpperCase());
          if (match) {
            const enriched: SlitBarcodeRecord = {
              ...rec,
              hasSapData: true,
              salesDoc: match.salesDoc,
              materialNo: match.materialNo,
              certThickness: match.certThickness,
              storageLocation: match.storageLocation || rec.location,
              targetThickness: match.targetThickness,
              width: match.width,
              weightKg: match.weightKg,
              unrestricted: match.unrestricted,
              qualityClass: match.qualityClass,
              grade: match.grade,
              manufacturer: match.manufacturer,
              description: match.description,
              coilNo: match.coilNo,
              conditionText: match.conditionText,
            };
            updatedOutboundForCloud.push(enriched);
            return enriched;
          }
          return rec;
        })
      );
      if (updatedOutboundForCloud.length > 0) {
        batchSaveOutboundToCloud(updatedOutboundForCloud).catch(console.error);
      }

      // Calculate matched count across shopfloor batches
      const allShopfloorBatches = new Set([
        ...inboundList.map((r) => r.batch.trim().toUpperCase()),
        ...outboundList.map((r) => r.batch.trim().toUpperCase()),
      ]);
      let totalMappedShopfloorBatches = 0;
      allShopfloorBatches.forEach((b) => {
        if (map.has(b)) totalMappedShopfloorBatches++;
      });

      // Brief hold at 100% (500ms) to allow operator to visually confirm completion
      const tFinish = setTimeout(() => {
        setIsSapProcessing(false);
        setIsSapModalOpen(false);
        setSapRawText("");

        if (soundEnabled) playScanSound(true);

        Swal.fire({
          icon: "success",
          title: isThai ? "อัปโหลดข้อมูล SAP สำเร็จ!" : "SAP Master Data Saved!",
          html: `
            <div style="text-align: left; font-size: 13px; line-height: 1.6; font-family: 'Noto Sans Thai', sans-serif;">
              <p style="margin-bottom: 8px; color: #334155; font-weight: 600;">
                ${isThai 
                  ? "ระบบบันทึกฐานข้อมูล SAP เรียบร้อยแล้ว พร้อมนำไปจับคู่อัตโนมัติทันทีที่หน้างานสแกนรับเข้า" 
                  : "SAP master data saved successfully. It will automatically match when shopfloor scans inbound."}
              </p>
              <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 12px; border-radius: 10px; font-family: 'Noto Sans Thai', sans-serif; font-variant-numeric: tabular-nums;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                  <span style="color: #166534;">${isThai ? "จำนวนข้อมูล SAP ที่โหลดเข้าระบบ:" : "Parsed SAP Records:"}</span>
                  <span style="font-weight: bold; color: #15803d;">${masterData.length.toLocaleString()} ${isThai ? "รายการ" : "items"}</span>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                  <span style="color: #166534;">${isThai ? "มัดรวมข้อมูลขึ้น Cloud (Chunking):" : "Bundled Cloud Chunks:"}</span>
                  <span style="font-weight: bold; color: #0891b2;">${calculatedChunks} ${isThai ? `ก้อน (รวม ${map.size.toLocaleString()} รายการ)` : `chunks (${map.size.toLocaleString()} total)`}</span>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                  <span style="color: #166534;">${isThai ? "จับคู่กับ Batch ในระบบปัจจุบัน:" : "Matched Existing Batches:"}</span>
                  <span style="font-weight: bold; color: #0284c7;">${totalMappedShopfloorBatches} ${isThai ? "รายการ" : "items"}</span>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span style="color: #166534;">${isThai ? "สถานะการซิงค์ PC & มือถือ:" : "Cloud Sync Status:"}</span>
                  <span style="font-weight: bold; color: #059669;">${isThai ? "ซิงค์ขึ้น Cloud เรียบร้อย (ประหยัดโควต้า)" : "Synced to Cloud"}</span>
                </div>
              </div>
            </div>
          `,
          confirmButtonColor: "#087eaf",
          confirmButtonText: isThai ? "ตกลง (OK)" : "OK",
        });

        onLogTransaction?.(
          `Saved ${masterData.length} SAP master records in ${calculatedChunks} Cloud chunks (${totalMappedShopfloorBatches} existing batches updated)`,
          `SAP-MAP-${Date.now()}`,
          "Completed"
        );
      }, 500);

      sapAnimationTimersRef.current.push(tFinish);
    }, 2300);

    sapAnimationTimersRef.current.push(t1, t2, t3, t4);
  };

  const DEFAULT_INITIAL_INBOUND: SlitBarcodeRecord[] = useMemo(() => [], []);

  // 100% Firebase Firestore Single Source of Truth (no localStorage caching or mock data)
  const [inboundList, setInboundList] = useState<SlitBarcodeRecord[]>([]);
  const [outboundList, setOutboundList] = useState<SlitBarcodeRecord[]>([]);
  const [pickLists, setPickLists] = useState<PickListOrder[]>([]);
  const pickListsRef = useRef<PickListOrder[]>([]);
  pickListsRef.current = pickLists;
  const [isCloudLoading, setIsCloudLoading] = useState<boolean>(true);
  const [isCloudSyncing] = useState<boolean>(true);
  const [isCloudRealtime, setIsCloudRealtime] = useState<boolean>(() => getCloudRealtimeEnabled());
  const [manualRefreshTick, setManualRefreshTick] = useState<number>(0);

  // Default date filter for Daily Movement History & Daily Report (YYYY-MM-DD local time)
  const getLocalTodayYMD = useCallback((): string => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const [historyDateFilter, setHistoryDateFilter] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [dailyReportDate, setDailyReportDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });

  useEffect(() => {
    return subscribeCloudRealtimeMode((enabled) => {
      setIsCloudRealtime(enabled);
    });
  }, []);

  const lastManualRefreshTickRef = useRef<number>(0);

  useEffect(() => {
    let isMounted = true;
    let loadedInbound = false;
    let loadedOutbound = false;
    let loadedPickLists = false;

    const isExplicitManualRefresh = manualRefreshTick > lastManualRefreshTickRef.current;
    lastManualRefreshTickRef.current = manualRefreshTick;

    const checkAllLoaded = () => {
      if (isMounted && loadedInbound && loadedOutbound && loadedPickLists) {
        setIsCloudLoading(false);
      }
    };

    // Purge any legacy localStorage keys so old browser data never contaminates live Firestore state
    clearLegacySlitLocalStorage();

    // Ensure any previous listeners are cleared before attaching listeners
    unsubscribeAllFirestoreListeners();

    // Unified query options (movement_history & reports filter accurately on client side,
    // so switching between sub-tabs never tears down listeners or wastes Firestore read quota)
    const queryOpts: SlitQueryOptions = isExplicitManualRefresh ? { forceRefresh: true } : {};

    // Subscribe to Inbound collection (or cached one-time getDocs when Cloud Real-time is OFF)
    const unsubscribeInbound = subscribeToSlitInbound(
      (cloudInbound) => {
        if (!isMounted || !Array.isArray(cloudInbound)) return;
        loadedInbound = true;
        setInboundList(cloudInbound);
        checkAllLoaded();
      },
      () => {
        loadedInbound = true;
        checkAllLoaded();
      },
      queryOpts
    );

    // Subscribe to Outbound collection (or cached one-time getDocs when Cloud Real-time is OFF)
    const unsubscribeOutbound = subscribeToSlitOutbound(
      (cloudOutbound) => {
        if (!isMounted || !Array.isArray(cloudOutbound)) return;
        loadedOutbound = true;
        setOutboundList(cloudOutbound);
        checkAllLoaded();
      },
      () => {
        loadedOutbound = true;
        checkAllLoaded();
      },
      queryOpts
    );

    // Subscribe to Pick Lists collection ONLY when employee has permission for staging/history/report sub-menus
    let unsubscribePickLists: (() => void) | undefined;
    if (canReadSlitPickLists) {
      unsubscribePickLists = subscribeToSlitPickLists(
        (cloudPickLists) => {
          if (!isMounted || !Array.isArray(cloudPickLists)) return;
          loadedPickLists = true;

          setPickLists((prev) => {
            const cloudOrderNoSet = new Set(
              cloudPickLists.map((o) => (o.orderNo || "").trim().toUpperCase()).filter(Boolean)
            );
            const removedOrders = prev.filter(
              (o) => o.orderNo && !cloudOrderNoSet.has(o.orderNo.trim().toUpperCase())
            );
            if (removedOrders.length > 0) {
              removedOrders.forEach((remOrd) => {
                (remOrd.items || []).forEach((itm) => {
                  if (itm.batch) {
                    removeCoilByBatch(itm.batch.trim().toUpperCase());
                  }
                });
              });
            }
            if (cloudPickLists.length === 0 && prev.length > 0) {
              resetAllMachineStagingToEmpty();
            }
            return cloudPickLists;
          });

          checkAllLoaded();
        },
        () => {
          loadedPickLists = true;
          checkAllLoaded();
        },
        queryOpts
      );
    } else {
      loadedPickLists = true;
      setPickLists([]);
    }

    // Subscribe to Chunked SAP Master Data (or cached one-time getDocs when Cloud Real-time is OFF)
    const unsubscribeSapMaster = subscribeToSlitSapMaster(
      (cloudSapItems, chunkCount) => {
        if (!isMounted || !Array.isArray(cloudSapItems)) return;

        // One-time migration if Cloud is empty and user had local SAP data before this update
        if (cloudSapItems.length === 0 && legacyLocalSapRef.current.length > 0) {
          const toMigrate = [...legacyLocalSapRef.current];
          legacyLocalSapRef.current = [];
          saveSapMasterChunksToCloud(toMigrate).catch(console.error);
          return;
        }

        const nextMap = new Map<string, SapMasterItem>();
        cloudSapItems.forEach((item) => {
          if (!item || !item.batch) return;
          const safeWeight = sanitizeWeightKg(item.weightKg, item.unrestricted);
          nextMap.set(item.batch.trim().toUpperCase(), {
            ...item,
            weightKg: safeWeight,
            unrestricted: `${safeWeight.toLocaleString()} kg`,
          });
        });
        setSapMasterMap(nextMap);
        setSapChunkCount(chunkCount);
      },
      undefined,
      isExplicitManualRefresh ? { forceRefresh: true } : undefined
    );

    // Only show loading spinner if data wasn't already satisfied synchronously from warm cache
    if (!loadedInbound || !loadedOutbound || !loadedPickLists) {
      setIsCloudLoading(true);
    }

    return () => {
      isMounted = false;
      unsubscribeInbound();
      unsubscribeOutbound();
      unsubscribePickLists?.();
      unsubscribeSapMaster();
    };
  }, [isCloudRealtime, manualRefreshTick, canReadSlitPickLists]);

  // Outbound active machine category & active machine selection
  const [activeCategory, setActiveCategory] = useState<string>("pipe");
  const [selectedOutboundMachine, setSelectedOutboundMachine] = useState<string>("TM01");
  const [selectedOrderNo, setSelectedOrderNo] = useState<string | null>(null);

  // Outbound Machines List (Default 22 machines across 4 categories, extensible by user and persisted in localStorage)
  const [outboundMachines, setOutboundMachines] = useState<MachineDef[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_OUTBOUND_MACHINES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return OUTBOUND_MACHINES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_OUTBOUND_MACHINES, JSON.stringify(outboundMachines));
    } catch {}
  }, [outboundMachines]);

  // Dynamic Categories (Predefined + User Custom)
  const availableCategories = useMemo(() => {
    const result = MACHINE_CATEGORIES.map((cat) => ({
      key: cat.key as string,
      labelTh: cat.labelTh,
      labelEn: cat.labelEn,
    }));

    outboundMachines.forEach((m) => {
      if (!result.some((r) => r.key === m.type)) {
        result.push({
          key: m.type,
          labelTh: m.categoryTh || m.type,
          labelEn: m.categoryEn || m.type,
        });
      }
    });

    return result;
  }, [outboundMachines]);

  // Add New Outbound Machine Modal State
  const [isAddOutboundMachineOpen, setIsAddOutboundMachineOpen] = useState<boolean>(false);
  const [newOutboundMachineCategory, setNewOutboundMachineCategory] = useState<string>("pipe");
  const [newOutboundMachineCode, setNewOutboundMachineCode] = useState<string>("");
  const [addOutboundMachineError, setAddOutboundMachineError] = useState<string | null>(null);

  const getSuggestedNextOutboundMachine = useCallback(
    (category: string, machines: MachineDef[]) => {
      let prefix = "MC";
      const lower = category.trim().toLowerCase();
      if (lower.includes("pipe") || lower.includes("tm") || lower === "pipe") prefix = "TM";
      else if (lower.includes("c_channel") || lower.includes("cf") || lower.includes("ตัวซี") || lower === "c_channel") prefix = "CF";
      else if (lower.includes("mini") || lower.includes("ml") || lower.includes("มินิ") || lower === "mini") prefix = "ML";
      else if (lower.includes("lip") || lower.includes("zf") || lower === "lip_channel") prefix = "ZF";
      else if (category.trim()) {
        const clean = category.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
        prefix = clean.slice(0, 3) || "MC";
      }

      let maxNum = 0;
      machines
        .filter((m) => m.type === category || m.categoryTh === category)
        .forEach((m) => {
          const regex = new RegExp(`^${prefix}(\\d+)$`, "i");
          const match = regex.exec(m.id.trim());
          if (match) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxNum) maxNum = num;
          }
        });
      const nextNum = maxNum > 0 ? maxNum + 1 : 1;
      return `${prefix}${String(nextNum).padStart(2, "0")}`;
    },
    []
  );

  const handleOpenAddOutboundMachine = () => {
    setAddOutboundMachineError(null);
    setNewOutboundMachineCategory(activeCategory);
    setNewOutboundMachineCode(getSuggestedNextOutboundMachine(activeCategory, outboundMachines));
    setIsAddOutboundMachineOpen(true);
  };

  const handleAddOutboundMachineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newOutboundMachineCode.trim().toUpperCase();
    if (!cleaned) {
      setAddOutboundMachineError(
        isThai ? "กรุณาระบุรหัสเครื่องจักร (เช่น TM15, CF06, ST01)" : "Please enter a machine code (e.g. TM15, CF06, ST01)"
      );
      return;
    }
    if (outboundMachines.some((m) => m.id.toUpperCase() === cleaned)) {
      setAddOutboundMachineError(
        isThai ? `รหัสเครื่องจักร "${cleaned}" มีอยู่ในระบบแล้ว` : `Machine "${cleaned}" already exists`
      );
      return;
    }

    const cleanedCatInput = newOutboundMachineCategory.trim();
    if (!cleanedCatInput) {
      setAddOutboundMachineError(
        isThai ? "กรุณาระบุกลุ่มประเภทเครื่องจักร" : "Please enter a machine category"
      );
      return;
    }

    const stdMap: Record<string, { typeKey: string; categoryTh: string; categoryEn: string }> = {
      pipe: { typeKey: "pipe", categoryTh: "ผลิตท่อ", categoryEn: "Pipe Mill" },
      tm: { typeKey: "pipe", categoryTh: "ผลิตท่อ", categoryEn: "Pipe Mill" },
      "tm - ผลิตท่อ (pipe mill)": { typeKey: "pipe", categoryTh: "ผลิตท่อ", categoryEn: "Pipe Mill" },
      c_channel: { typeKey: "c_channel", categoryTh: "ตัวซี", categoryEn: "C-Channel" },
      cf: { typeKey: "c_channel", categoryTh: "ตัวซี", categoryEn: "C-Channel" },
      "cf - ตัวซี (c-channel)": { typeKey: "c_channel", categoryTh: "ตัวซี", categoryEn: "C-Channel" },
      mini: { typeKey: "mini", categoryTh: "มินิ", categoryEn: "Mini Line" },
      ml: { typeKey: "mini", categoryTh: "มินิ", categoryEn: "Mini Line" },
      "มินิ - mini line (ml)": { typeKey: "mini", categoryTh: "มินิ", categoryEn: "Mini Line" },
      lip_channel: { typeKey: "lip_channel", categoryTh: "ZF", categoryEn: "ZF" },
      zf: { typeKey: "lip_channel", categoryTh: "ZF", categoryEn: "ZF" },
      "ตัวซีมีขอบ - lip channel (zf)": { typeKey: "lip_channel", categoryTh: "ZF", categoryEn: "ZF" },
      "zf - lip channel": { typeKey: "lip_channel", categoryTh: "ZF", categoryEn: "ZF" },
    };

    const lowerCatInput = cleanedCatInput.toLowerCase();
    const matchedStd = stdMap[lowerCatInput];

    const finalType = matchedStd ? matchedStd.typeKey : lowerCatInput.replace(/\s+/g, "_");
    const finalCatTh = matchedStd ? matchedStd.categoryTh : cleanedCatInput;
    const finalCatEn = matchedStd ? matchedStd.categoryEn : cleanedCatInput;

    const newMachine: MachineDef = {
      id: cleaned,
      name: cleaned,
      type: finalType,
      categoryTh: finalCatTh,
      categoryEn: finalCatEn,
    };

    setOutboundMachines((prev) => [...prev, newMachine]);
    setActiveCategory(finalType);
    setSelectedOutboundMachine(cleaned);
    setIsAddOutboundMachineOpen(false);
    setNewOutboundMachineCode("");
    setAddOutboundMachineError(null);

    setNotificationToast({
      type: "success",
      message: isThai
        ? `เพิ่มเครื่องจักร [ ${cleaned} ] (${newMachine.categoryTh}) สำเร็จเรียบร้อยแล้ว`
        : `Successfully added machine [ ${cleaned} ] (${newMachine.categoryEn})`,
    });
    onLogTransaction?.(`Added Outbound Machine ${cleaned} (${newMachine.categoryEn})`, cleaned, "Completed");
  };

  const handleDeleteOutboundMachine = async (machineId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const result = await Swal.fire({
      title: isThai ? `ลบเครื่องจักร ${machineId}?` : `Remove Machine ${machineId}?`,
      text: isThai
        ? `ต้องการนำเครื่องจักร [ ${machineId} ] ออกจากรายการหน้าเตรียมเบิกใช่หรือไม่?`
        : `Do you want to remove machine [ ${machineId} ] from Outbound selection?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ลบเครื่องจักร" : "Remove",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
      reverseButtons: true,
    });

    if (result.isConfirmed) {
      const updated = outboundMachines.filter((m) => m.id !== machineId);
      setOutboundMachines(updated);
      if (selectedOutboundMachine === machineId) {
        const fallbackInCat = updated.find((m) => m.type === activeCategory) || updated[0];
        if (fallbackInCat) {
          setSelectedOutboundMachine(fallbackInCat.id);
        }
      }
      setNotificationToast({
        type: "info",
        message: isThai
          ? `ลบเครื่องจักร [ ${machineId} ] ออกจากรายการแล้ว`
          : `Removed machine [ ${machineId} ]`,
      });
    }
  };

  // Destination Rack for Operator Receive & Machine Staging Integration
  const [selectedDestinationRackId, setSelectedDestinationRackId] = useState<string>("");
  const [machineStagingVersion, setMachineStagingVersion] = useState<number>(0);

  // Sync staging racks in real-time with "พื้นที่วางวัตถุดิบรอผลิตหน้าเครื่องจักร"
  useEffect(() => {
    const handleSyncStaging = () => {
      setMachineStagingVersion((v) => v + 1);
    };
    window.addEventListener(MACHINE_STAGING_UPDATED_EVENT, handleSyncStaging);
    window.addEventListener("storage", handleSyncStaging);
    return () => {
      window.removeEventListener(MACHINE_STAGING_UPDATED_EVENT, handleSyncStaging);
      window.removeEventListener("storage", handleSyncStaging);
    };
  }, []);

  const destinationRacks = useMemo(() => {
    return getRacksForMachine(selectedOutboundMachine);
  }, [selectedOutboundMachine, machineStagingVersion, activeMode, isScannerModalOpen]);

  // Synchronize default destination rack whenever machine changes or destination racks update
  useEffect(() => {
    if (destinationRacks.length > 0) {
      const match = destinationRacks.find((r) => r.rackId === selectedDestinationRackId);
      if (!match) {
        const firstAvailable = destinationRacks.find((r) => r.status !== "maintenance") || destinationRacks[0];
        setSelectedDestinationRackId(firstAvailable ? firstAvailable.rackId : "");
      }
    } else {
      setSelectedDestinationRackId("");
    }
  }, [destinationRacks, selectedDestinationRackId]);

  // Collapsible state for order cards in machine view (Default: collapsed "แบบหุบไว้")
  const [expandedOrderNos, setExpandedOrderNos] = useState<string[]>([]);

  // Pagination state for Pick List Orders table & Operator Work Receipt table
  const [pickListItemPages, setPickListItemPages] = useState<Record<string, number>>({});
  const [pickListItemPageSize, setPickListItemPageSize] = useState<number>(5);
  const [operatorItemPages, setOperatorItemPages] = useState<Record<string, number>>({});
  const [operatorItemPageSize, setOperatorItemPageSize] = useState<number>(5);

  const toggleOrderExpand = (orderNo: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setExpandedOrderNos((prev) =>
      prev.includes(orderNo) ? prev.filter((o) => o !== orderNo) : [...prev, orderNo]
    );
  };

  const expandAllMachineOrders = () => {
    setExpandedOrderNos(machineOrders.map((o) => o.orderNo));
  };

  const collapseAllMachineOrders = () => {
    setExpandedOrderNos([]);
  };

  // Handler to manually remove an order from the operator queue at machine issue screen
  const handleDeleteMachineOrder = async (orderNo: string, isCompleted: boolean) => {
    const result = await Swal.fire({
      title: isThai ? "ยืนยันการนำใบสั่งเบิกออกจากคิว?" : "Confirm Removing Order?",
      text: isCompleted
        ? (isThai
            ? `ต้องการนำใบสั่งเบิก #${orderNo} (จ่ายเข้าเครื่องครบแล้ว) ออกจากคิวหน้าจ่ายหน้าเครื่องใช่หรือไม่?`
            : `Remove completed order #${orderNo} from machine queue?`)
        : (isThai
            ? `ใบสั่งเบิก #${orderNo} ยังมีรายการที่รอรับงาน ต้องการนำออกจากคิวจ่ายหน้าเครื่องใช่หรือไม่?`
            : `Order #${orderNo} is incomplete. Remove from machine queue?`),
      icon: isCompleted ? "info" : "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ใช่, นำออกจากคิว" : "Yes, remove",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
      reverseButtons: true,
    });

    if (result.isConfirmed) {
      let dismissedOrder: PickListOrder | null = null;
      setPickLists((prev) => {
        const next = prev.map((o) => {
          if (o.orderNo === orderNo) {
            dismissedOrder = { ...o, operatorDismissed: true };
            return dismissedOrder;
          }
          return o;
        });
        try {
          localStorage.setItem(STORAGE_KEY_PICK_LISTS, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      if (dismissedOrder) {
        savePickListToCloud(dismissedOrder).catch(console.error);
      }
      Swal.fire({
        icon: "success",
        title: isThai ? "นำออกจากคิวสำเร็จ" : "Removed successfully",
        text: isThai ? `ใบสั่ง #${orderNo} ถูกนำออกจากคิวหน้าจ่ายหน้าเครื่องแล้ว` : `Order #${orderNo} removed from queue`,
        timer: 1500,
        showConfirmButton: false,
      });
    }
  };

  // Officer Import Pick List Modal State
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [importOrderNo, setImportOrderNo] = useState<string>("");
  const [importMachineId, setImportMachineId] = useState<string>("TM01");
  const [rawTableText, setRawTableText] = useState<string>("");
  const [importError, setImportError] = useState<string | null>(null);

  // Emergency Pre-Staging (เบิกฉุกเฉินไปรอหน้าเครื่องชั่วคราว) States
  const [isEmergencyModalOpen, setIsEmergencyModalOpen] = useState<boolean>(false);
  const [isEmergencyCameraActive, setIsEmergencyCameraActive] = useState<boolean>(false);
  const [emergencyMachineId, setEmergencyMachineId] = useState<string>("");
  const [emergencyTempOrderNo, setEmergencyTempOrderNo] = useState<string>("");
  const [emergencyBarcodeInput, setEmergencyBarcodeInput] = useState<string>("");
  const [emergencyScannedBatches, setEmergencyScannedBatches] = useState<
    Array<{
      id: string;
      batch: string;
      sourceLoc: string;
      weightKg: number;
      width: string;
      certThickness: string;
      grade: string;
      manufacturer: string;
      description: string;
    }>
  >([]);
  const emergencyBarcodeRef = useRef<HTMLInputElement>(null);

  // Outbound Scanner Modal State
  const [isOutboundScannerOpen, setIsOutboundScannerOpen] = useState<boolean>(false);
  const [isOutboundCameraActive, setIsOutboundCameraActive] = useState<boolean>(false);
  const [outboundBarcodeInput, setOutboundBarcodeInput] = useState<string>("");
  const [outboundScanStatus, setOutboundScanStatus] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const outboundScannerInputRef = useRef<HTMLInputElement>(null);

  // Auto-Match Outbound Batch Scanner (สแกน Batch จับคู่ใบสั่งเบิกอัตโนมัติ โดยไม่ต้องเลือกใบสั่งก่อน)
  const [autoMatchBarcodeInput, setAutoMatchBarcodeInput] = useState<string>("");
  const [isAutoMatchCameraActive, setIsAutoMatchCameraActive] = useState<boolean>(false);
  const [autoMatchScanStatus, setAutoMatchScanStatus] = useState<{
    type: "success" | "error" | "info";
    message: string;
    batch?: string;
    orderNo?: string;
    machineId?: string;
    verifiedCount?: number;
    totalCount?: number;
    isCompleted?: boolean;
    isConfirmed?: boolean;
    weightKg?: number;
  } | null>(null);
  const [lastAutoMatchedOrderNo, setLastAutoMatchedOrderNo] = useState<string | null>(null);
  const [autoMatchHistory, setAutoMatchHistory] = useState<
    Array<{
      id: string;
      batch: string;
      orderNo: string;
      machineId: string;
      scannedAt: string;
      verifiedCount: number;
      totalCount: number;
      isCompleted: boolean;
      weightKg: number;
      scannedBy?: string;
    }>
  >([]);
  const autoMatchInputRef = useRef<HTMLInputElement>(null);
  const isAutoMatchAlertOpenRef = useRef<boolean>(false);
  const lastAutoMatchCameraRef = useRef<{ code: string; time: number }>({ code: "", time: 0 });

  // Automatically turn off inline auto-match camera when leaving the Outbound tab
  useEffect(() => {
    if (activeMode !== "outbound") {
      setIsAutoMatchCameraActive(false);
    }
  }, [activeMode]);

  // Auto-focus barcode input when Emergency Pre-Staging Modal opens or camera closes
  useEffect(() => {
    if (isEmergencyModalOpen && !isEmergencyCameraActive) {
      const timer = setTimeout(() => {
        emergencyBarcodeRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isEmergencyModalOpen, isEmergencyCameraActive]);

  // Auto-focus scanner input only when camera is off, and deactivate camera when modal closes
  useEffect(() => {
    if (isOutboundScannerOpen && !isOutboundCameraActive) {
      const timer = setTimeout(() => {
        outboundScannerInputRef.current?.focus();
        outboundScannerInputRef.current?.select();
      }, 120);
      return () => clearTimeout(timer);
    }
    if (!isOutboundScannerOpen) {
      setIsOutboundCameraActive(false);
    }
  }, [isOutboundScannerOpen, isOutboundCameraActive]);

  // Set of batches/orders that have been scanned and issued at "จ่ายหน้าเครื่อง" (Operator Receive / Machine Issue)
  const outboundIssuedBatchSet = useMemo(() => {
    const set = new Set<string>();
    outboundList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      const loc = (r.location || "").trim();
      const upperLoc = loc.toUpperCase();
      const cond = (r.conditionText || "").trim();

      // Temporary emergency records waiting for machine operator scan should not be marked as issued
      const isUnissuedTemp = Boolean(
        (r.isTemporaryOrder || r.orderNo?.startsWith("TEMP-") || r.orderNo?.startsWith("DRAFT-")) &&
        !cond.includes("รับงานหน้าเครื่อง") &&
        !r.isMachineIssued
      );
      if (isUnissuedTemp) {
        return;
      }

      if (r.orderNo) {
        set.add(`${bKey}::${r.orderNo}`);
      }
      if (
        loc.includes("เบิก") ||
        loc.startsWith("เบิก") ||
        ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc) ||
        cond.includes("รับงานหน้าเครื่อง") ||
        r.isMachineIssued
      ) {
        set.add(bKey);
      }
    });
    inboundList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      const loc = (r.location || "").trim();
      const upperLoc = loc.toUpperCase();
      const cond = (r.conditionText || "").trim();
      if (
        loc.includes("เบิก") ||
        loc.startsWith("เบิก") ||
        ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc) ||
        cond.includes("รับงานหน้าเครื่อง")
      ) {
        set.add(bKey);
        if (r.orderNo) {
          set.add(`${bKey}::${r.orderNo}`);
        }
      }
    });
    return set;
  }, [outboundList, inboundList]);

  // Helper to check if all coils in a Pick List Order have been scanned and issued at "จ่ายหน้าเครื่อง"
  const isOrderIssuedAtMachine = useCallback(
    (order: PickListOrder): boolean => {
      const items = order.items || [];
      const validOrderItems = items.filter((i) =>
        Boolean(i.batch && /^[A-Za-z0-9]{10}$/.test(i.batch.trim()))
      );
      const displayItems = validOrderItems.length > 0 ? validOrderItems : items;
      if (displayItems.length === 0) return false;
      return displayItems.every((item) => {
        if (Boolean(item.machineIssued)) return true;
        if (!item.batch) return false;
        const bKey = item.batch.trim().toUpperCase();
        return (
          outboundIssuedBatchSet.has(bKey) ||
          outboundIssuedBatchSet.has(`${bKey}::${order.orderNo}`)
        );
      });
    },
    [outboundIssuedBatchSet]
  );

  // Pick List Orders remaining in "- เตรียมเบิก" (excludes orders that have completed "จ่ายหน้าเครื่อง")
  const outboundPickLists = useMemo(() => {
    return pickLists.filter((o) => !isOrderIssuedAtMachine(o));
  }, [pickLists, isOrderIssuedAtMachine]);

  // Summary counters across all active Pick List Orders for the Auto-Match Scanner header
  const outboundAutoMatchSummary = useMemo(() => {
    let pendingOrders = 0;
    let pendingBatches = 0;
    let verifiedBatches = 0;
    outboundPickLists.forEach((order) => {
      const validItems = (order.items || []).filter((i) =>
        Boolean(i.batch && /^[A-Za-z0-9]{10}$/.test(i.batch.trim()))
      );
      const pool = validItems.length > 0 ? validItems : order.items || [];
      let orderPending = 0;
      pool.forEach((item) => {
        const bKey = (item.batch || "").trim().toUpperCase();
        const issued =
          Boolean(item.machineIssued) ||
          (Boolean(bKey) &&
            (outboundIssuedBatchSet.has(bKey) ||
              outboundIssuedBatchSet.has(`${bKey}::${order.orderNo}`)));
        if (item.status === "verified" || item.status === "scanned" || issued) {
          verifiedBatches += 1;
        } else {
          orderPending += 1;
          pendingBatches += 1;
        }
      });
      if (orderPending > 0) {
        pendingOrders += 1;
      }
    });
    return {
      totalActiveOrders: outboundPickLists.length,
      pendingOrders,
      pendingBatches,
      verifiedBatches,
    };
  }, [outboundPickLists, outboundIssuedBatchSet]);

  // Active Pick List Order derived
  const activePickListOrder = useMemo(() => {
    if (!selectedOrderNo) return null;
    const found = pickLists.find((o) => o.orderNo === selectedOrderNo);
    if (!found) return null;
    return {
      ...found,
      items: found.items.filter((item) => Boolean(item.batch && /^[A-Za-z0-9]{10}$/.test(item.batch.trim()))),
    };
  }, [pickLists, selectedOrderNo]);

  // Orders filtered for selected outbound machine (All orders for Operator Receive queue)
  const machineOrders = useMemo(() => {
    return pickLists.filter((o) => o.machineId === selectedOutboundMachine);
  }, [pickLists, selectedOutboundMachine]);

  // Orders filtered for selected outbound machine in "- เตรียมเบิก" (Excludes orders already completed at "จ่ายหน้าเครื่อง")
  const outboundMachineOrders = useMemo(() => {
    return outboundPickLists.filter((o) => o.machineId === selectedOutboundMachine);
  }, [outboundPickLists, selectedOutboundMachine]);

  // Auto select first remaining order in "- เตรียมเบิก" if machine changes or if current selected order completed machine issue
  useEffect(() => {
    if (outboundMachineOrders.length > 0) {
      const exists = outboundMachineOrders.some((o) => o.orderNo === selectedOrderNo);
      if (!exists) {
        setSelectedOrderNo(outboundMachineOrders[0].orderNo);
      }
    } else {
      setSelectedOrderNo(null);
    }
  }, [outboundMachineOrders, selectedOutboundMachine, selectedOrderNo]);

  // Fast O(1) lookup map for inbound records by batch
  const inboundByBatchMap = useMemo(() => {
    const map = new Map<string, SlitBarcodeRecord>();
    for (let i = inboundList.length - 1; i >= 0; i--) {
      const r = inboundList[i];
      if (r.batch) {
        map.set(r.batch.trim().toUpperCase(), r);
      }
    }
    return map;
  }, [inboundList]);

  // Helper to match batch location from Inbound storage
  const findInboundLocation = (batchCode: string) => {
    if (!batchCode) return null;
    const match = inboundByBatchMap.get(batchCode.trim().toUpperCase());
    return match ? (match.location || match.storageLocation || null) : null;
  };

  // Handler: Open Emergency Pre-Staging Modal (เบิกฉุกเฉินไปรอหน้าเครื่องชั่วคราว)
  const handleOpenEmergencyModal = () => {
    setEmergencyMachineId("");
    setEmergencyTempOrderNo("");
    setEmergencyBarcodeInput("");
    setEmergencyScannedBatches([]);
    setIsEmergencyCameraActive(false);
    setIsEmergencyModalOpen(true);
    setTimeout(() => {
      emergencyBarcodeRef.current?.focus();
    }, 120);
  };

  // Core handler: Process scanned/entered batch barcode for Emergency Pre-Staging
  const processEmergencyBatchCode = (rawCode: string) => {
    if (!emergencyMachineId) {
      showWarningAlert(
        isThai ? "กรุณาเลือกเครื่องจักรเป้าหมาย" : "Select Target Machine",
        isThai ? "กรุณาเลือกเครื่องจักรเป้าหมายก่อนทำการสแกนหรือเพิ่มรายการ" : "Please select target machine first."
      );
      setEmergencyBarcodeInput("");
      return;
    }

    const raw = rawCode.trim();
    if (!raw) return;
    const trimmed = cleanBarcode(raw);
    if (!trimmed) return;

    if (!/^[A-Za-z0-9]{10}$/.test(trimmed)) {
      showErrorAlert(
        isThai ? "รูปแบบบาร์โค้ดไม่ถูกต้อง" : "Invalid Barcode",
        isThai ? "บาร์โค้ด Batch ต้องเป็นรหัส 10 หลักเท่านั้น" : "Batch must be 10 alphanumeric characters."
      );
      setEmergencyBarcodeInput("");
      return;
    }

    // Check duplicate in emergency list
    if (emergencyScannedBatches.some((b) => b.batch.toUpperCase() === trimmed.toUpperCase())) {
      showWarningAlert(
        isThai ? "สแกนบาร์โค้ดซ้ำ" : "Duplicate Barcode",
        isThai ? `Batch [${trimmed}] ถูกสแกนในรายการฉุกเฉินนี้แล้ว` : `Batch [${trimmed}] already scanned in this session.`
      );
      setEmergencyBarcodeInput("");
      return;
    }

    // Find batch details from inboundList or sapMasterMap
    const inboundMatch = inboundList.find((i) => i.batch.toUpperCase() === trimmed.toUpperCase());
    const sapMatch = sapMasterMap.get(trimmed.toUpperCase());

    const weightKg = sapMatch?.weightKg || inboundMatch?.weightKg || 0;
    const width = sapMatch?.width || inboundMatch?.width || "-";
    const certThickness = sapMatch?.certThickness || inboundMatch?.certThickness || "-";
    const grade = sapMatch?.grade || inboundMatch?.grade || "-";
    const manufacturer = sapMatch?.manufacturer || inboundMatch?.manufacturer || "-";
    const description = sapMatch?.description || inboundMatch?.description || "เหล็กสลิต";
    const sourceLoc = inboundMatch?.location || inboundMatch?.storageLocation || "คลังสินค้า";

    setEmergencyScannedBatches((prev) => [
      ...prev,
      {
        id: `EMG-${Date.now()}-${trimmed}`,
        batch: trimmed.toUpperCase(),
        sourceLoc,
        weightKg,
        width,
        certThickness,
        grade,
        manufacturer,
        description,
      },
    ]);

    if (soundEnabled) playScanSound(true);
    setEmergencyBarcodeInput("");
    setTimeout(() => {
      emergencyBarcodeRef.current?.focus();
    }, 50);
  };

  // Handler: Barcode scanned in Emergency Pre-Staging Modal
  const handleEmergencyBarcodeSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    processEmergencyBatchCode(emergencyBarcodeInput);
  };

  // Handler: Remove batch from emergency scanned list
  const handleRemoveEmergencyBatch = (batchId: string) => {
    setEmergencyScannedBatches((prev) => prev.filter((b) => b.id !== batchId));
  };

  // Handler: Confirm Emergency Pre-Staging submission
  const handleConfirmEmergencyStaging = async () => {
    if (!emergencyMachineId) {
      showWarningAlert(
        isThai ? "กรุณาเลือกเครื่องจักรเป้าหมาย" : "Select Target Machine",
        isThai ? "กรุณาเลือกเครื่องจักรเป้าหมายก่อนยืนยันรายการ" : "Please select target machine before confirming."
      );
      return;
    }

    if (emergencyScannedBatches.length === 0) {
      showWarningAlert(
        isThai ? "ยังไม่มีรายการสแกน" : "No Batches Scanned",
        isThai ? "กรุณาสแกนบาร์โค้ด Batch อย่างน้อย 1 รายการ" : "Please scan at least 1 Batch."
      );
      return;
    }

    const tempOrderNo = (emergencyTempOrderNo.trim() || `TEMP-${emergencyMachineId}-${Date.now().toString().slice(-4)}`).toUpperCase();
    const totalKg = emergencyScannedBatches.reduce((sum, b) => sum + b.weightKg, 0);
    const totalTon = (totalKg / 1000).toFixed(3);

    const nowStr = new Date().toLocaleString(isThai ? "th-TH" : "en-GB");
    const mDef = outboundMachines.find((m) => m.id === emergencyMachineId);
    const mType = mDef?.type || "pipe";

    // 1. Remove coils from master layout basket in storage
    emergencyScannedBatches.forEach((b) => {
      removeCoilByBatch(b.batch);
    });

    // 2. Add coils to physical machine staging rack
    const targetRacks = getRacksForMachine(emergencyMachineId);
    const targetRackId =
      targetRacks.find((r) => r.status !== "maintenance")?.rackId ||
      `${emergencyMachineId}-R01`;

    emergencyScannedBatches.forEach((b) => {
      const wMm = parseFloat(b.width) || 150;
      const thkMm = parseFloat(b.certThickness) || 1.5;
      addCoilToMachineRack(emergencyMachineId, targetRackId, {
        batch: b.batch,
        widthMm: wMm,
        thicknessMm: thkMm,
        weightKg: b.weightKg,
        grade: b.grade,
        operator: currentActorName,
        notes: `เบิกฉุกเฉิน #${tempOrderNo}`
      });
    });

    // 3. Create Outbound records marked as temporary emergency
    const newOutboundRecords: SlitBarcodeRecord[] = emergencyScannedBatches.map((item) => ({
      id: `OUT-TEMP-${Date.now()}-${item.batch}`,
      mode: "outbound",
      scanTimestamp: nowStr,
      batch: item.batch,
      machine: emergencyMachineId,
      orderNo: tempOrderNo,
      location: `หน้าเครื่อง ${emergencyMachineId}`,
      storageLocation: `หน้าเครื่อง ${emergencyMachineId}`,
      previousLocation: item.sourceLoc,
      isTemporaryOrder: true,
      tempOrderRef: tempOrderNo,
      weightKg: item.weightKg,
      width: item.width,
      certThickness: item.certThickness,
      grade: item.grade,
      manufacturer: item.manufacturer,
      description: item.description,
      conditionText: `ย้ายรอหน้าเครื่องฉุกเฉิน (รอใบสั่งเบิกจริง: #${tempOrderNo})`,
      hasSapData: true,
      isMachineIssued: false,
      scannedBy: currentActorName,
    }));

    setOutboundList((prev) => [...newOutboundRecords, ...prev]);
    batchSaveOutboundToCloud(newOutboundRecords).catch(console.error);

    // 4. Create PickListOrder marked as temporary emergency (Status: "in_progress" / "เตรียมแล้ว")
    const tempOrderDocId = `ORD-${tempOrderNo.trim().replace(/[^a-zA-Z0-9_\-]/g, "_")}`;
    const tempOrder: PickListOrder = {
      id: tempOrderDocId,
      orderNo: tempOrderNo,
      machineId: emergencyMachineId,
      machineType: mType,
      createdAt: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      createdDate: formatLocalYMD(),
      status: "in_progress",
      isTemporary: true,
      confirmedBy: currentActorName,
      confirmedAt: nowStr,
      items: emergencyScannedBatches.map((b, idx) => ({
        id: `PLI-TEMP-${Date.now()}-${idx}`,
        bomItem: String(idx + 1).padStart(4, "0"),
        material: b.grade,
        description: `${b.description || "เหล็กสลิต"} ${b.certThickness}x${b.width}mm`,
        reqQty: b.weightKg,
        unit: "KG",
        batch: b.batch,
        status: "verified",
        scannedAt: nowStr,
        scannedBy: currentActorName,
        confirmedBy: currentActorName,
        confirmedAt: nowStr,
        machineIssued: false,
        isTemporary: true,
        tempOrderRef: tempOrderNo,
      })),
    };

    setPickLists((prev) => [tempOrder, ...prev]);
    savePickListToCloud(tempOrder).catch(console.error);

    setIsEmergencyModalOpen(false);
    setEmergencyScannedBatches([]);
    setEmergencyBarcodeInput("");
    setSelectedOutboundMachine(emergencyMachineId);
    setSelectedOrderNo(tempOrderNo);

    if (soundEnabled) playScanSound(true);

    showSuccessAlert(
      isThai ? "เบิกฉุกเฉินไปรอหน้าเครื่องสำเร็จ!" : "Emergency Staging Complete!",
      isThai
        ? `ย้ายเหล็กสลิตจำนวน ${emergencyScannedBatches.length} รายการ (${totalKg.toLocaleString()} kg / ${totalTon} ตัน) ไปรอที่หน้าเครื่อง [${emergencyMachineId}] เรียบร้อยแล้ว (อ้างอิงชั่วคราว: #${tempOrderNo}) เมื่อสำนักงานนำเข้าใบสั่งจริง ระบบจะเชื่อมโยงให้อัตโนมัติ`
        : `Staged ${emergencyScannedBatches.length} batches to [${emergencyMachineId}]. Will auto-match when official order is imported.`
    );

    onLogTransaction?.(
      `Emergency Staged ${emergencyScannedBatches.length} batches to Machine ${emergencyMachineId} (Temp Order #${tempOrderNo})`,
      tempOrderNo,
      "Completed"
    );
  };

  // Handler: Manual Link / Match Temporary Order to Real Order No (ปุ่ม "ผูกใบสั่งเบิกจริง" สำรอง)
  const handleManualMatchTempOrder = async (tempOrderNo: string) => {
    const targetOrder = pickLists.find((o) => o.orderNo === tempOrderNo);
    if (!targetOrder) return;

    const { value: realOrderNo } = await Swal.fire({
      title: isThai ? "ผูกเลขที่ใบสั่งเบิกจริงย้อนหลัง" : "Match Real Order No",
      text: isThai ? `ระบุเลขที่ใบสั่งเบิกจริงสำหรับแทนที่ #${tempOrderNo}:` : `Enter official Order No to replace #${tempOrderNo}:`,
      input: "text",
      inputPlaceholder: "เช่น 4500123456",
      showCancelButton: true,
      confirmButtonText: isThai ? "ยืนยันผูกใบสั่ง" : "Confirm Match",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
      confirmButtonColor: "#0284c7",
      cancelButtonColor: "#64748b",
      inputValidator: (val) => {
        if (!val || !val.trim()) {
          return isThai ? "กรุณาระบุเลขที่ใบสั่งจริง" : "Please enter Order No.";
        }
        return null;
      },
    });

    if (!realOrderNo) return;
    const cleanRealOrder = realOrderNo.trim().toUpperCase();
    const nowStr = new Date().toLocaleString(isThai ? "th-TH" : "en-GB");

    // 1. Update outboundList
    const updatedOutboundToSync: SlitBarcodeRecord[] = [];
    setOutboundList((prev) => {
      return prev.map((ob) => {
        if (ob.orderNo === tempOrderNo || ob.tempOrderRef === tempOrderNo) {
          const updated: SlitBarcodeRecord = {
            ...ob,
            orderNo: cleanRealOrder,
            isTemporaryOrder: false,
            tempOrderRef: tempOrderNo,
            matchedOrderNo: cleanRealOrder,
            matchedAt: nowStr,
            conditionText: `ผูกใบสั่งเบิกจริง #${cleanRealOrder} ย้อนหลังเรียบร้อย (เดิม: #${tempOrderNo})`,
          };
          updatedOutboundToSync.push(updated);
          return updated;
        }
        return ob;
      });
    });
    if (updatedOutboundToSync.length > 0) {
      batchSaveOutboundToCloud(updatedOutboundToSync).catch(console.error);
    }

    // 2. Update pickLists
    const updatedOrder: PickListOrder = {
      ...targetOrder,
      orderNo: cleanRealOrder,
      isTemporary: false,
      matchedOrderNo: cleanRealOrder,
      items: targetOrder.items.map((i) => ({
        ...i,
        isTemporary: false,
        tempOrderRef: tempOrderNo,
        matchedAt: nowStr,
      })),
    };

    setPickLists((prev) =>
      prev.map((o) => (o.orderNo === tempOrderNo ? updatedOrder : o))
    );
    deletePickListFromCloud(tempOrderNo).catch(console.error);
    savePickListToCloud(updatedOrder).catch(console.error);

    showSuccessAlert(
      isThai ? "ผูกใบสั่งจริงสำเร็จ!" : "Order Matched!",
      isThai
        ? `ปรับปรุงข้อมูลจาก #${tempOrderNo} เป็นใบสั่งจริง #${cleanRealOrder} เรียบร้อยแล้ว`
        : `Updated #${tempOrderNo} to #${cleanRealOrder}.`
    );
  };

  // Handler: Officer submits imported TSV text (Supports single or multi-orders)
  const handleSaveImportedPickList = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);

    const rawOrderInput = importOrderNo.trim();
    const specifiedOrderNos = rawOrderInput
      ? rawOrderInput.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
      : [];

    if (specifiedOrderNos.length === 0) {
      setImportError(
        isThai
          ? "กรุณาใส่เลขที่ใบสั่งเบิก"
          : "Please enter the Order No."
      );
      showWarningAlert(
        isThai ? "ข้อมูลไม่ครบถ้วน" : "Incomplete Info",
        isThai ? "กรุณาระบุเลขที่ใบสั่งเบิกก่อนดำเนินการ" : "Please specify Order No."
      );
      return;
    }

    const parsedItems = parseRawTableText(rawTableText);

    if (parsedItems.length === 0) {
      setImportError(
        isThai
          ? "ไม่พบข้อมูล Batch ในข้อความที่วาง กรุณาตรวจสอบตารางและคัดลอกใหม่อีกครั้ง"
          : "No valid Batch items parsed. Please check table formatting and paste again."
      );
      showWarningAlert(
        isThai ? "ไม่พบข้อมูล Batch" : "No Batches Found",
        isThai
          ? "ไม่พบข้อมูล Batch ในข้อความที่วาง กรุณาตรวจสอบตารางและคัดลอกใหม่อีกครั้ง"
          : "No valid Batch items parsed. Please check table formatting and paste again."
      );
      return;
    }

    const machineDef = outboundMachines.find((m) => m.id === importMachineId);
    const mType = machineDef?.type || "pipe";

    const formattedItems: PickListItem[] = parsedItems.map((item, idx) => ({
      ...item,
      id: `PLI-${Date.now()}-${idx}`,
      status: "pending",
    }));

    const createdOrders: PickListOrder[] = [];
    const targetOrderNos = specifiedOrderNos;
    const numOrders = targetOrderNos.length;

    // Check for duplicate order numbers in existing pickLists
    const duplicateOrders = targetOrderNos.filter((ordNo) =>
      pickLists.some((o) => o.orderNo.toLowerCase() === ordNo.toLowerCase())
    );

    if (duplicateOrders.length > 0) {
      setImportError(
        isThai
          ? `ไม่สามารถนำเข้าได้: พบเลขที่ใบสั่งซ้ำในระบบ (${duplicateOrders.join(", ")}) กรุณาระบุเลขที่ใบสั่งที่ไม่ซ้ำกัน`
          : `Import rejected: Duplicate order number(s) found (${duplicateOrders.join(", ")}).`
      );
      showErrorAlert(
        isThai ? "พบเลขที่ใบสั่งซ้ำในระบบ" : "Duplicate Order No.",
        isThai
          ? `พบเลขที่ใบสั่งซ้ำ (${duplicateOrders.join(", ")}) กรุณาระบุเลขที่ใบสั่งใหม่`
          : `Duplicate orders: ${duplicateOrders.join(", ")}`
      );
      return;
    }

    if (numOrders === 1) {
      const cleanOrdNo = targetOrderNos[0].trim();
      createdOrders.push({
        id: `ORD-${cleanOrdNo.replace(/[^a-zA-Z0-9_\-]/g, "_")}`,
        orderNo: cleanOrdNo,
        machineId: importMachineId,
        machineType: mType,
        createdAt: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
        createdDate: formatLocalYMD(),
        status: "pending",
        items: formattedItems,
      });
    } else {
      // Chunk items among specified order numbers
      const chunkSize = Math.ceil(formattedItems.length / numOrders);
      targetOrderNos.forEach((ordNo, idx) => {
        const cleanOrdNo = ordNo.trim();
        const chunkItems = formattedItems.slice(idx * chunkSize, (idx + 1) * chunkSize);
        if (chunkItems.length > 0) {
          createdOrders.push({
            id: `ORD-${cleanOrdNo.replace(/[^a-zA-Z0-9_\-]/g, "_")}`,
            orderNo: cleanOrdNo,
            machineId: importMachineId,
            machineType: mType,
            createdAt: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
            createdDate: formatLocalYMD(),
            status: "pending",
            items: chunkItems,
          });
        }
      });
    }

    const confirmed = await showConfirmDialog({
      title: isThai ? "ยืนยันนำเข้าใบสั่งเบิก (Pick List)?" : "Confirm Import Pick List?",
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.6;">
          <p style="margin-bottom: 8px; color: #334155; font-weight: 500;">
            ${isThai ? "ต้องการยืนยันการนำเข้าใบสั่งเบิกเข้าสู่ระบบใช่หรือไม่?" : "Do you want to confirm importing these Pick Lists?"}
          </p>
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "เครื่องจักรเป้าหมาย:" : "Machine:"}</span>
              <span style="font-weight: bold; color: #0284c7;">${importMachineId}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "จำนวนใบสั่ง:" : "Orders Count:"}</span>
              <span style="font-weight: bold; color: #d97706;">${createdOrders.length} ${isThai ? "ใบ" : "orders"} (${targetOrderNos.join(", ")})</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: #64748b;">${isThai ? "จำนวนแถบ (Batches):" : "Batches Count:"}</span>
              <span style="font-weight: bold; color: #059669;">${formattedItems.length} ${isThai ? "รายการ" : "items"}</span>
            </div>
          </div>
        </div>
      `,
      confirmButtonText: isThai ? "ยืนยันนำเข้า" : "Confirm Import",
      icon: "question",
    });

    if (!confirmed) return;

    // =========================================================================
    // AUTOMATIC RETROACTIVE MATCHING ENGINE (ตรวจจับและผูกใบสั่งเบิกจริงย้อนหลัง)
    // =========================================================================
    const nowStr = new Date().toLocaleString(isThai ? "th-TH" : "en-GB");
    const autoMatchedBatches: Array<{
      batch: string;
      tempOrderNo: string;
      newOrderNo: string;
      machineId: string;
    }> = [];

    // Map each batch in the newly imported orders to its real Order No
    const incomingBatchToOrderMap = new Map<string, string>();
    createdOrders.forEach((ord) => {
      ord.items.forEach((item) => {
        if (item.batch) {
          incomingBatchToOrderMap.set(item.batch.trim().toUpperCase(), ord.orderNo);
        }
      });
    });

    // 1. Update outboundList: find records with isTemporaryOrder or orderNo starting with TEMP/DRAFT
    const updatedOutboundToSync: SlitBarcodeRecord[] = [];
    setOutboundList((prev) => {
      let changed = false;
      const next = prev.map((ob) => {
        const bKey = (ob.batch || "").trim().toUpperCase();
        const matchedRealOrderNo = incomingBatchToOrderMap.get(bKey);
        const isTemp =
          ob.isTemporaryOrder ||
          (ob.orderNo && (ob.orderNo.toUpperCase().startsWith("TEMP") || ob.orderNo.toUpperCase().startsWith("DRAFT")));

        if (isTemp && matchedRealOrderNo) {
          changed = true;
          const oldOrder = ob.orderNo || "TEMP";
          autoMatchedBatches.push({
            batch: ob.batch,
            tempOrderNo: oldOrder,
            newOrderNo: matchedRealOrderNo,
            machineId: ob.machine || importMachineId,
          });
          const updatedRecord: SlitBarcodeRecord = {
            ...ob,
            orderNo: matchedRealOrderNo,
            isTemporaryOrder: false,
            tempOrderRef: oldOrder,
            matchedOrderNo: matchedRealOrderNo,
            matchedAt: nowStr,
            conditionText: `ผูกใบสั่งเบิกจริง #${matchedRealOrderNo} ย้อนหลังเรียบร้อย (เดิม: #${oldOrder})`,
          };
          updatedOutboundToSync.push(updatedRecord);
          return updatedRecord;
        }
        return ob;
      });
      return changed ? next : prev;
    });

    if (updatedOutboundToSync.length > 0) {
      batchSaveOutboundToCloud(updatedOutboundToSync).catch(console.error);
    }

    // 2. Mark the matching items in createdOrders as verified (เตรียมแล้ว)
    if (autoMatchedBatches.length > 0) {
      const matchedBatchSet = new Set(autoMatchedBatches.map((m) => m.batch.trim().toUpperCase()));
      createdOrders.forEach((ord) => {
        let verifiedCount = 0;
        let issuedCount = 0;
        ord.items.forEach((item) => {
          const bKey = (item.batch || "").trim().toUpperCase();
          if (matchedBatchSet.has(bKey)) {
            item.status = "verified";
            item.scannedAt = nowStr;
            item.matchedAt = nowStr;
            verifiedCount++;

            // Check if operator at machine already scanned this batch
            const obRec = outboundList.find((ob) => (ob.batch || "").trim().toUpperCase() === bKey);
            const isScannedAtMachine = Boolean(
              obRec?.isMachineIssued ||
              obRec?.conditionText?.includes("รับงานหน้าเครื่อง")
            );

            if (isScannedAtMachine) {
              item.machineIssued = true;
              item.machineIssuedAt = nowStr;
              issuedCount++;
            } else {
              item.machineIssued = false;
            }
          }
        });
        if (issuedCount === ord.items.length && ord.items.length > 0) {
          ord.status = "completed";
        } else if (verifiedCount > 0) {
          ord.status = "in_progress";
        }
      });

      // 3. Dismiss previous temporary pickLists
      setPickLists((prev) => {
        return prev.map((ord) => {
          const isTempOrder =
            ord.isTemporary ||
            (ord.orderNo && (ord.orderNo.toUpperCase().startsWith("TEMP") || ord.orderNo.toUpperCase().startsWith("DRAFT")));
          if (isTempOrder) {
            const hasRemainingUnmatched = ord.items.some(
              (i) => !matchedBatchSet.has((i.batch || "").trim().toUpperCase())
            );
            if (!hasRemainingUnmatched) {
              const dismissed = {
                ...ord,
                operatorDismissed: true,
                matchedOrderNo: targetOrderNos.join(", "),
              };
              savePickListToCloud(dismissed).catch(console.error);
              return dismissed;
            }
          }
          return ord;
        });
      });
    }

    setPickLists((prev) => [...createdOrders, ...prev]);
    if (createdOrders.length > 0) {
      batchSavePickListsToCloud(createdOrders).catch(console.error);
    }
    setSelectedOutboundMachine(importMachineId);
    setActiveCategory(mType);
    if (createdOrders.length > 0) {
      setSelectedOrderNo(createdOrders[0].orderNo);
    }
    setIsImportModalOpen(false);
    setRawTableText("");
    setImportOrderNo("");

    if (soundEnabled) playScanSound(true);

    setNotificationToast({
      type: "success",
      message: isThai
        ? `นำเข้าสำเร็จ! เพิ่ม ${createdOrders.length} ใบสั่งเบิก (${formattedItems.length} รายการ Batch) ประจำเครื่อง [${importMachineId}]`
        : `Successfully imported ${createdOrders.length} Pick Lists (${formattedItems.length} items) for Machine [${importMachineId}]`,
    });

    if (autoMatchedBatches.length > 0) {
      showSuccessAlert({
        title: isThai ? "เชื่อมโยงใบสั่งจริงย้อนหลังสำเร็จ!" : "Retroactive Match Complete!",
        html: `
          <div style="text-align: left; font-size: 13px; line-height: 1.6;">
            <p style="color: #059669; font-weight: bold; margin-bottom: 6px;">
              ${isThai
                ? `ระบบตรวจพบ Batch ที่วางรอหน้าเครื่องฉุกเฉินจำนวน ${autoMatchedBatches.length} รายการ และผูกเลขที่ใบสั่งจริงให้อัตโนมัติเรียบร้อยแล้ว:`
                : `Auto-matched ${autoMatchedBatches.length} emergency pre-staged batches with official order numbers:`}
            </p>
            <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 10px; border-radius: 8px; font-family: monospace; font-size: 12px; margin-bottom: 8px;">
              ${autoMatchedBatches
                .map(
                  (m) =>
                    `<div style="display: flex; justify-content: space-between; margin-bottom: 3px;">
                      <span>Batch <b>${m.batch}</b> (${m.machineId})</span>
                      <span style="color: #0284c7;">${m.tempOrderNo} ➔ <b>#${m.newOrderNo}</b></span>
                    </div>`
                )
                .join("")}
            </div>
            <p style="color: #64748b; font-size: 11px;">
              ${isThai
                ? "* รายการดังกล่าวปรับสถานะเป็นจ่ายหน้าเครื่องแล้วทันที ไม่ต้องเดินไปสแกนซ้ำ"
                : "* These items are already issued at the machine."}
            </p>
          </div>
        `,
      });
    } else {
      showSuccessAlert(
        isThai ? "นำเข้าใบสั่งเบิกสำเร็จ!" : "Pick Lists Imported!",
        isThai
          ? `เพิ่มใบสั่งเบิกจำนวน ${createdOrders.length} ใบ (${formattedItems.length} รายการ Batch) ประจำเครื่อง [${importMachineId}] เรียบร้อย`
          : `Successfully imported ${createdOrders.length} Pick Lists (${formattedItems.length} items) for [${importMachineId}].`
      );
    }

    onLogTransaction?.(
      `Imported ${createdOrders.length} Pick Lists for Machine ${importMachineId} (${formattedItems.length} Batches)` +
        (autoMatchedBatches.length > 0 ? ` [Auto-matched ${autoMatchedBatches.length} pre-staged batches]` : ""),
      createdOrders.map((o) => o.orderNo).join(", "),
      "Completed"
    );
  };

  // Helper: Sync verified Pick List items' inbound reference records in state & Firestore
  const syncVerifiedOrderInboundRefs = useCallback(
    (order: PickListOrder) => {
      const verifiedItems = (order.items || []).filter((i) => i.status === "verified" && i.batch);
      if (verifiedItems.length === 0) return;
      const nowStr = new Date().toLocaleString(isThai ? "th-TH" : "en-GB");
      const verifiedBatchSet = new Set(verifiedItems.map((i) => i.batch.trim().toUpperCase()));
      const updatedInboundToSync: SlitBarcodeRecord[] = [];

      setInboundList((prevInbound) =>
        prevInbound.map((rec) => {
          const bKey = (rec.batch || "").trim().toUpperCase();
          if (!verifiedBatchSet.has(bKey)) return rec;
          const existingLoc = rec.location || rec.storageLocation || "-";
          const expectedCondition = `เตรียมเบิกสำหรับเครื่อง ${order.machineId} (ใบสั่ง #${order.orderNo})`;
          if (rec.orderNo === order.orderNo && rec.conditionText === expectedCondition) {
            return rec;
          }
          const matchedSap = sapMasterMap.get(bKey);
          const updateData: Partial<SlitBarcodeRecord> = {
            orderNo: order.orderNo,
            location: existingLoc,
            storageLocation: existingLoc,
            scanTimestamp: rec.scanTimestamp || nowStr,
            conditionText: expectedCondition,
            ...(matchedSap
              ? {
                  hasSapData: true,
                  certThickness: matchedSap.certThickness,
                  width: matchedSap.width,
                  weightKg: matchedSap.weightKg,
                  unrestricted: matchedSap.unrestricted,
                  grade: matchedSap.grade,
                  manufacturer: matchedSap.manufacturer,
                  description: matchedSap.description,
                  salesDoc: matchedSap.salesDoc,
                  materialNo: matchedSap.materialNo,
                  targetThickness: matchedSap.targetThickness,
                  qualityClass: matchedSap.qualityClass,
                  coilNo: matchedSap.coilNo,
                }
              : {}),
          };
          const merged = mergeSlitBarcodeRecords(rec, updateData, sapMasterMap);
          updatedInboundToSync.push(merged);
          return merged;
        })
      );

      if (updatedInboundToSync.length > 0) {
        batchSaveInboundToCloud(updatedInboundToSync).catch(console.error);
      }
    },
    [isThai, sapMasterMap]
  );

  // Handler: Finish Outbound Scanning modal & persist prepared items directly to Machine Issue (จ่ายหน้าเครื่อง) without Material Handling dispatch
  const handleFinishOutboundScan = async (sendDirectToMachine = false) => {
    setIsOutboundCameraActive(false);
    setIsOutboundScannerOpen(false);

    const targetOrderNo = selectedOrderNo || activePickListOrder?.orderNo;
    if (!targetOrderNo) return;

    const latestOrder =
      pickListsRef.current.find(
        (o) => o.orderNo.trim().toUpperCase() === targetOrderNo.trim().toUpperCase()
      ) || activePickListOrder;
    if (!latestOrder) return;

    const validNextItems = (latestOrder.items || []).filter((itm) =>
      Boolean(itm.batch && /^[A-Za-z0-9]{10}$/.test(itm.batch.trim()))
    );
    const checkPool = validNextItems.length > 0 ? validNextItems : latestOrder.items || [];
    const verifiedCountNow = checkPool.filter((i) => i.status === "verified").length;
    const scannedOrVerifiedCount = checkPool.filter(
      (i) => i.status === "verified" || i.status === "scanned"
    ).length;
    const isAllVerified = checkPool.length > 0 && verifiedCountNow === checkPool.length;
    const resolvedStatus: PickListOrder["status"] = isAllVerified
      ? "completed"
      : scannedOrVerifiedCount > 0
      ? "in_progress"
      : "pending";
    const resolvedOrderDocId =
      latestOrder.id || `ORD-${latestOrder.orderNo.trim().replace(/[^a-zA-Z0-9_\-]/g, "_")}`;

    const syncedOrder: PickListOrder = {
      ...latestOrder,
      id: resolvedOrderDocId,
      status: resolvedStatus,
      items: (latestOrder.items || []).map((itm) => {
        if (itm.status !== "verified" && itm.status !== "scanned") return itm;
        return { ...itm, machineIssued: Boolean(itm.machineIssued) };
      }),
    };

    const nextPickLists = pickListsRef.current.map((o) =>
      o.orderNo.trim().toUpperCase() === syncedOrder.orderNo.trim().toUpperCase()
        ? syncedOrder
        : o
    );
    pickListsRef.current = nextPickLists;
    setPickLists(nextPickLists);

    if (verifiedCountNow > 0) {
      syncVerifiedOrderInboundRefs(syncedOrder);
    }

    try {
      await savePickListToCloud(syncedOrder);
      if (sendDirectToMachine && verifiedCountNow > 0 && isAllVerified) {
        setNotificationToast({
          type: "success",
          message: isThai
            ? `ส่งข้อมูลเตรียมเบิกใบสั่ง [${syncedOrder.orderNo}] (${verifiedCountNow}/${checkPool.length} รายการ) ไปหน้า "จ่ายหน้าเครื่อง" เรียบร้อยแล้ว`
            : `Sent Pick List [${syncedOrder.orderNo}] (${verifiedCountNow}/${checkPool.length} prepared) directly to Machine Issue.`,
        });
      } else if (scannedOrVerifiedCount > 0) {
        setNotificationToast({
          type: "success",
          message: isThai
            ? `บันทึกการสแกนใบสั่ง [${syncedOrder.orderNo}] (${scannedOrVerifiedCount}/${checkPool.length} รายการ) แล้ว — กรุณากดปุ่ม "ครบตามจำนวน/ยืนยัน" เพื่อยืนยันสถานะเตรียมแล้ว`
            : `Saved scanned items for Order [${syncedOrder.orderNo}] (${scannedOrVerifiedCount}/${checkPool.length}) — click "Completed / Confirm" to finalize.`,
        });
      }
    } catch (error) {
      console.error("Failed to sync pick list order after finish scanning:", error);
    }
  };

  // Handler: Process Outbound Barcode Scan
  const processOutboundBarcodeScan = (rawCode: string) => {
    const trimmed = cleanBarcode(rawCode);
    const targetOrderNo = selectedOrderNo || activePickListOrder?.orderNo;
    if (!trimmed || !targetOrderNo) return;

    const latestTargetOrder =
      pickListsRef.current.find(
        (o) => o.orderNo.trim().toUpperCase() === targetOrderNo.trim().toUpperCase()
      ) || activePickListOrder;
    if (!latestTargetOrder) return;

    // Allow outbound Pick List scanning for any Batch listed in the Pick List
    // regardless of whether it already has a warehouse Location or Stock/Inbound record.
    // (Location validation remains strictly enforced at Machine Issue / จ่ายหน้าเครื่อง.)
    // Check if trimmed barcode is in current pick list items
    const matchingItemIndex = latestTargetOrder.items.findIndex(
      (item) => item.batch && item.batch.trim().toUpperCase() === trimmed
    );

    if (matchingItemIndex === -1) {
      if (soundEnabled) playScanSound(false);
      setOutboundScanStatus({
        type: "error",
        message: isThai
          ? `ปฏิเสธ: ไม่พบ Batch [${trimmed}] ในใบสั่งเบิก [${latestTargetOrder.orderNo}]`
          : `Rejected: Batch [${trimmed}] not found in Pick List [${latestTargetOrder.orderNo}]`,
      });
      setOutboundBarcodeInput("");
      outboundScannerInputRef.current?.focus();
      return;
    }

    const matchedItem = latestTargetOrder.items[matchingItemIndex];

    if (matchedItem.status === "verified" || matchedItem.status === "scanned") {
      if (soundEnabled) playScanSound(false);
      setOutboundScanStatus({
        type: "info",
        message: isThai
          ? `แจ้งเตือน: Batch [${trimmed}] สแกนไว้แล้วก่อนหน้านี้`
          : `Notice: Batch [${trimmed}] has already been scanned in this order.`,
      });
      setOutboundBarcodeInput("");
      outboundScannerInputRef.current?.focus();
      return;
    }

    // Mark item as "scanned" (awaiting explicit "ครบตามจำนวน/ยืนยัน" click before showing "เตรียมแล้ว")
    const nowTime = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const nextItems = latestTargetOrder.items.map((itm) => {
      if (itm.batch && itm.batch.trim().toUpperCase() === trimmed) {
        const { machineIssuedAt: _unusedMachineIssuedAt, ...restItm } = itm;
        return {
          ...restItm,
          status: "scanned" as const,
          scannedAt: nowTime,
          scannedBy: currentActorName,
          machineIssued: false,
        };
      }
      return itm;
    });
    const validNextItems = nextItems.filter((itm) =>
      Boolean(itm.batch && /^[A-Za-z0-9]{10}$/.test(itm.batch.trim()))
    );
    const checkPool = validNextItems.length > 0 ? validNextItems : nextItems;
    const scannedCountNow = checkPool.filter(
      (i) => i.status === "scanned" || i.status === "verified"
    ).length;
    const updatedActiveOrder: PickListOrder = {
      ...latestTargetOrder,
      id: latestTargetOrder.id || `ORD-${latestTargetOrder.orderNo.trim().replace(/[^a-zA-Z0-9_\-]/g, "_")}`,
      status: "in_progress" as const,
      items: nextItems,
    };

    // Update ref synchronously so consecutive scans never overwrite each other
    const nextPickLists = pickListsRef.current.map((o) =>
      o.orderNo.trim().toUpperCase() === updatedActiveOrder.orderNo.trim().toUpperCase()
        ? updatedActiveOrder
        : o
    );
    pickListsRef.current = nextPickLists;
    setPickLists(nextPickLists);

    // Immediately persist scanned progress to cloud (still awaiting "ครบตามจำนวน/ยืนยัน")
    void savePickListToCloud(updatedActiveOrder).catch(console.error);

    if (soundEnabled) playScanSound(true);

    setOutboundScanStatus({
      type: "success",
      message: isThai
        ? `สแกนจับคู่สำเร็จ: Batch [${trimmed}] (${scannedCountNow}/${checkPool.length} รายการ) — กดปุ่ม "ครบตามจำนวน/ยืนยัน" เพื่อยืนยันสถานะเตรียมแล้ว`
        : `Scanned: Batch [${trimmed}] (${scannedCountNow}/${checkPool.length}) — click "Completed / Confirm" to finalize`,
    });

    onLogTransaction?.(
      `Outbound Scan Matched (Pending Confirm): Batch ${trimmed} for Pick List ${updatedActiveOrder.orderNo} (Machine: ${updatedActiveOrder.machineId})`,
      trimmed,
      "In-Progress"
    );

    setOutboundBarcodeInput("");
    if (!isOutboundCameraActive) {
      outboundScannerInputRef.current?.focus();
    }
  };

  // Handler: Auto-Match Outbound Batch Scan across ALL active Pick List Orders (no pre-selection required)
  const processAutoMatchOutboundScan = (rawCode: string, fromCamera = false) => {
    const trimmed = cleanBarcode(rawCode);
    if (!trimmed) return;

    // Prevent duplicate scans while a blocking warning modal is visible
    if (isAutoMatchAlertOpenRef.current) return;

    // Short cooldown for identical camera frames to avoid immediate duplicate-scan alerts
    if (fromCamera) {
      const nowMs = Date.now();
      if (
        lastAutoMatchCameraRef.current.code === trimmed &&
        nowMs - lastAutoMatchCameraRef.current.time < 2500
      ) {
        return;
      }
      lastAutoMatchCameraRef.current = { code: trimmed, time: nowMs };
    }

    const isItemAlreadyIssued = (item: PickListItem, orderNo: string): boolean => {
      if (Boolean(item.machineIssued)) return true;
      if (!item.batch) return false;
      const bKey = item.batch.trim().toUpperCase();
      return (
        outboundIssuedBatchSet.has(bKey) ||
        outboundIssuedBatchSet.has(`${bKey}::${orderNo}`)
      );
    };

    // Active Pick List Orders waiting in "- เตรียมเบิก" (prioritize currently selected machine first, then all others)
    const activeOrders = pickListsRef.current.filter((o) => !isOrderIssuedAtMachine(o));
    const prioritizedOrders = [
      ...activeOrders.filter((o) => o.machineId === selectedOutboundMachine),
      ...activeOrders.filter((o) => o.machineId !== selectedOutboundMachine),
    ];

    // Pass 1: Search for an unscanned, unverified, not-yet-issued matching Batch in any active Pick List Order
    let matchedOrder: PickListOrder | null = null;
    let matchedItem: PickListItem | null = null;
    for (const order of prioritizedOrders) {
      const foundItem = (order.items || []).find(
        (item) =>
          item.batch &&
          item.batch.trim().toUpperCase() === trimmed &&
          item.status !== "verified" &&
          item.status !== "scanned" &&
          !isItemAlreadyIssued(item, order.orderNo)
      );
      if (foundItem) {
        matchedOrder = order;
        matchedItem = foundItem;
        break;
      }
    }

    if (matchedOrder && matchedItem) {
      const nowTime = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      // Mark item as "scanned" (NOT "verified" yet — Status will NOT show "เตรียมแล้ว" until user clicks "ครบตามจำนวน/ยืนยัน")
      const nextItems = matchedOrder.items.map((itm) => {
        if (itm.batch && itm.batch.trim().toUpperCase() === trimmed) {
          const { machineIssuedAt: _unusedMachineIssuedAt, ...restItm } = itm;
          return {
            ...restItm,
            status: "scanned" as const,
            scannedAt: nowTime,
            scannedBy: currentActorName,
            machineIssued: false,
          };
        }
        return itm;
      });

      const validNextItems = nextItems.filter((itm) =>
        Boolean(itm.batch && /^[A-Za-z0-9]{10}$/.test(itm.batch.trim()))
      );
      const checkPool = validNextItems.length > 0 ? validNextItems : nextItems;
      const scannedCountNow = checkPool.filter(
        (itm) =>
          itm.status === "scanned" ||
          itm.status === "verified" ||
          isItemAlreadyIssued(itm, matchedOrder!.orderNo)
      ).length;
      const isAllScanned = checkPool.length > 0 && scannedCountNow === checkPool.length;

      const updatedOrder: PickListOrder = {
        ...matchedOrder,
        id:
          matchedOrder.id ||
          `ORD-${matchedOrder.orderNo.trim().replace(/[^a-zA-Z0-9_\-]/g, "_")}`,
        status: "in_progress" as const,
        items: nextItems,
      };

      // Update ref synchronously so rapid consecutive scans never overwrite each other
      const nextPickLists = pickListsRef.current.map((o) =>
        o.orderNo.trim().toUpperCase() === updatedOrder.orderNo.trim().toUpperCase()
          ? updatedOrder
          : o
      );
      pickListsRef.current = nextPickLists;
      setPickLists(nextPickLists);

      // Persist scanned progress to cloud (do NOT mark verified / sync to จ่ายหน้าเครื่อง until "ครบตามจำนวน/ยืนยัน")
      void savePickListToCloud(updatedOrder).catch(console.error);

      // Auto-select the matched machine & order and expand its card for immediate visual verification
      const matchedMachineDef = outboundMachines.find((m) => m.id === updatedOrder.machineId);
      if (matchedMachineDef) {
        setActiveCategory(matchedMachineDef.type);
      }
      setSelectedOutboundMachine(updatedOrder.machineId);
      setSelectedOrderNo(updatedOrder.orderNo);
      setLastAutoMatchedOrderNo(updatedOrder.orderNo);
      setExpandedOrderNos((prev) =>
        prev.includes(updatedOrder.orderNo) ? prev : [...prev, updatedOrder.orderNo]
      );

      if (soundEnabled) playScanSound(true);

      const resolvedWeight =
        Number(matchedItem.reqQty) ||
        Number(sapMasterMap.get(trimmed)?.weightKg) ||
        Number(inboundByBatchMap.get(trimmed)?.weightKg) ||
        0;

      setAutoMatchScanStatus({
        type: "success",
        batch: trimmed,
        orderNo: updatedOrder.orderNo,
        machineId: updatedOrder.machineId,
        verifiedCount: scannedCountNow,
        totalCount: checkPool.length,
        isCompleted: isAllScanned,
        isConfirmed: false,
        weightKg: resolvedWeight,
        message: isAllScanned
          ? isThai
            ? `ครบจำนวนแล้ว (${scannedCountNow}/${checkPool.length} ม้วน • รอยืนยัน)`
            : `All Matched (${scannedCountNow}/${checkPool.length} • Pending Confirm)`
          : isThai
          ? `จับคู่สำเร็จ (${scannedCountNow}/${checkPool.length} ม้วน • รอยืนยัน)`
          : `Auto-Matched (${scannedCountNow}/${checkPool.length} • Pending Confirm)`,
      });

      setAutoMatchHistory((prev) => [
        {
          id: `${trimmed}-${Date.now()}`,
          batch: trimmed,
          orderNo: updatedOrder.orderNo,
          machineId: updatedOrder.machineId,
          scannedAt: nowTime,
          verifiedCount: scannedCountNow,
          totalCount: checkPool.length,
          isCompleted: isAllScanned,
          weightKg: resolvedWeight,
          scannedBy: currentActorName,
        },
        ...prev.filter(
          (entry) => !(entry.batch === trimmed && entry.orderNo === updatedOrder.orderNo)
        ),
      ].slice(0, 15));

      onLogTransaction?.(
        `Outbound Auto-Match Scanned (Pending Confirm): Batch ${trimmed} → Pick List ${updatedOrder.orderNo} (Machine: ${updatedOrder.machineId})`,
        trimmed,
        "In-Progress"
      );

      setAutoMatchBarcodeInput("");
      if (!isAutoMatchCameraActive) {
        autoMatchInputRef.current?.focus();
      }
      return;
    }

    // Pass 2: Check if this Batch was already scanned, confirmed prepared (verified), or issued at machine in any Pick List Order
    let existingOrder: PickListOrder | null = null;
    let existingItem: PickListItem | null = null;
    for (const order of [...prioritizedOrders, ...pickListsRef.current.filter((o) => isOrderIssuedAtMachine(o))]) {
      const foundItem = (order.items || []).find(
        (item) => item.batch && item.batch.trim().toUpperCase() === trimmed
      );
      if (foundItem) {
        existingOrder = order;
        existingItem = foundItem;
        break;
      }
    }

    if (existingOrder && existingItem) {
      const alreadyIssued = isItemAlreadyIssued(existingItem, existingOrder.orderNo);
      if (soundEnabled) playScanSound(false);

      if (!alreadyIssued) {
        const matchedMachineDef = outboundMachines.find((m) => m.id === existingOrder!.machineId);
        if (matchedMachineDef) setActiveCategory(matchedMachineDef.type);
        setSelectedOutboundMachine(existingOrder.machineId);
        setSelectedOrderNo(existingOrder.orderNo);
        setLastAutoMatchedOrderNo(existingOrder.orderNo);
        setExpandedOrderNos((prev) =>
          prev.includes(existingOrder!.orderNo) ? prev : [...prev, existingOrder!.orderNo]
        );
      }

      const duplicateMsg = alreadyIssued
        ? isThai
          ? `ห้ามทำรายการซ้ำ! Batch [${trimmed}] ถูกจ่ายหน้าเครื่องไปแล้วในใบสั่ง #${existingOrder.orderNo} (เครื่อง ${existingOrder.machineId})`
          : `Blocked! Batch [${trimmed}] was already issued at machine for Order #${existingOrder.orderNo} (${existingOrder.machineId}).`
        : existingItem.status === "scanned"
        ? isThai
          ? `Batch [${trimmed}] สแกนจับคู่ไว้แล้วในใบสั่ง #${existingOrder.orderNo} (เครื่อง ${existingOrder.machineId}) — รอกดปุ่ม "ครบตามจำนวน/ยืนยัน"`
          : `Notice: Batch [${trimmed}] is already scanned in Order #${existingOrder.orderNo} (${existingOrder.machineId}) — awaiting confirmation.`
        : isThai
        ? `Batch [${trimmed}] ยืนยันเตรียมเบิกไปแล้วในใบสั่ง #${existingOrder.orderNo} (เครื่อง ${existingOrder.machineId}) — ไม่ต้องสแกนซ้ำ`
        : `Notice: Batch [${trimmed}] is already confirmed prepared in Order #${existingOrder.orderNo} (${existingOrder.machineId}).`;

      setAutoMatchScanStatus({
        type: alreadyIssued ? "error" : "info",
        batch: trimmed,
        orderNo: existingOrder.orderNo,
        machineId: existingOrder.machineId,
        message: duplicateMsg,
      });

      setAutoMatchBarcodeInput("");

      if (alreadyIssued) {
        const safeBatch = trimmed.replace(/[<>&"']/g, "");
        const safeOrder = existingOrder.orderNo.replace(/[<>&"']/g, "");
        const safeMachine = existingOrder.machineId.replace(/[<>&"']/g, "");
        isAutoMatchAlertOpenRef.current = true;
        Swal.fire({
          icon: "warning",
          title: isThai ? "ห้ามทำรายการซ้ำ!" : "Duplicate Action Blocked!",
          html: isThai
            ? `<div class="space-y-2 text-sm">
                <div class="inline-block px-3 py-1 rounded bg-rose-100 text-rose-800 font-mono font-black text-base tracking-wider">${safeBatch}</div>
                <p class="text-slate-700 font-semibold">Batch นี้ถูกจ่ายเข้าเครื่อง <strong>${safeMachine}</strong> (ใบสั่ง <strong>#${safeOrder}</strong>) ไปแล้ว</p>
                <p class="text-rose-600 font-bold">กรุณาตรวจสอบสินค้าและห้ามทำรายการต่อ</p>
              </div>`
            : `Batch <strong>${safeBatch}</strong> was already issued for Order #${safeOrder} (${safeMachine}). Action blocked.`,
          confirmButtonColor: "#dc2626",
          confirmButtonText: isThai ? "รับทราบ" : "OK",
          allowOutsideClick: false,
        }).finally(() => {
          isAutoMatchAlertOpenRef.current = false;
          if (!isAutoMatchCameraActive) {
            autoMatchInputRef.current?.focus();
          }
        });
      } else if (!isAutoMatchCameraActive) {
        autoMatchInputRef.current?.focus();
      }
      return;
    }

    // Pass 3: Strictly REJECT & BLOCK — Batch does not exist in ANY Pick List Order
    if (soundEnabled) playScanSound(false);

    const rejectMessage =
      activeOrders.length === 0
        ? isThai
          ? `ห้ามทำรายการต่อ! ยังไม่มีใบสั่งเบิกวัตถุดิบที่รอเตรียมในระบบ — ไม่สามารถจับคู่ Batch [${trimmed}] ได้`
          : `Action Blocked! No pending Pick List Orders in system — cannot match Batch [${trimmed}].`
        : isThai
        ? `ห้ามทำรายการต่อ! ไม่พบ Batch [${trimmed}] ในใบสั่งเบิกวัตถุดิบใดๆ กรุณาตรวจสอบสินค้าก่อนยกขึ้นรถ`
        : `Action Blocked! Batch [${trimmed}] not found in any Pick List Order. Please verify the coil before loading.`;

    setAutoMatchScanStatus({
      type: "error",
      batch: trimmed,
      message: rejectMessage,
    });
    setAutoMatchBarcodeInput("");

    const safeBatch = trimmed.replace(/[<>&"']/g, "");
    isAutoMatchAlertOpenRef.current = true;
    Swal.fire({
      icon: "error",
      title: isThai ? "ไม่พบ Batch ในใบสั่งเบิก — ห้ามทำรายการต่อ!" : "Batch Not Found — Action Blocked!",
      html: isThai
        ? `<div class="space-y-2 text-sm">
            <div class="inline-block px-3 py-1 rounded bg-rose-100 text-rose-800 font-mono font-black text-base tracking-wider border border-rose-300">${safeBatch}</div>
            <p class="text-slate-700 font-semibold">${
              activeOrders.length === 0
                ? "ยังไม่มีใบสั่งเบิกวัตถุดิบที่นำเข้ามารอเตรียมเบิกในระบบ"
                : "ไม่พบรหัส Batch นี้ในรายการใบสั่งเบิกวัตถุดิบใดๆ ที่รอเตรียมเบิก"
            }</p>
            <p class="text-rose-600 font-bold">กรุณาตรวจสอบป้ายสินค้าและห้ามยกสินค้านี้ขึ้นรถ</p>
          </div>`
        : `<div class="space-y-2 text-sm">
            <div class="inline-block px-3 py-1 rounded bg-rose-100 text-rose-800 font-mono font-black text-base">${safeBatch}</div>
            <p>This Batch does not match any active Pick List Order. Do NOT proceed.</p>
          </div>`,
      confirmButtonColor: "#dc2626",
      confirmButtonText: isThai ? "รับทราบ (ห้ามทำรายการต่อ)" : "Acknowledge (Blocked)",
      allowOutsideClick: false,
    }).finally(() => {
      isAutoMatchAlertOpenRef.current = false;
      if (!isAutoMatchCameraActive) {
        autoMatchInputRef.current?.focus();
      }
    });
  };

  // Handler: Save Draft & In-Progress (Inspector saves incomplete scan state)
  const handleSaveOutboundDraft = (targetOrderNo?: string) => {
    const oNo = targetOrderNo || selectedOrderNo;
    const targetOrder = pickLists.find((o) => o.orderNo === oNo);
    if (!targetOrder) return;

    const updatedOrder: PickListOrder = { ...targetOrder, status: "in_progress" };
    setPickLists((prev) =>
      prev.map((o) =>
        o.orderNo === targetOrder.orderNo
          ? updatedOrder
          : o
      )
    );
    savePickListToCloud(updatedOrder).catch(console.error);

    const validItems = targetOrder.items.filter((i) => Boolean(i.batch && i.batch.trim().length > 0));
    const scannedCount = validItems.filter(
      (i) => i.status === "verified" || i.status === "scanned"
    ).length;

    setNotificationToast({
      type: "success",
      message: isThai
        ? `บันทึกไว้ก่อน: ใบสั่ง [${targetOrder.orderNo}] สถานะ "กำลังเตรียม" (สแกนแล้ว ${scannedCount}/${validItems.length} รายการ)`
        : `Saved Draft: Order [${targetOrder.orderNo}] status "In-Progress" (${scannedCount}/${validItems.length} scanned)`,
    });

    onLogTransaction?.(
      `Outbound Draft Saved: Pick List ${targetOrder.orderNo} (Machine: ${targetOrder.machineId}, ${scannedCount}/${validItems.length} scanned)`,
      targetOrder.orderNo,
      "In-Progress"
    );
  };

  // Handler: Final Confirm Outbound ("ครบตามจำนวน/ยืนยัน")
  const handleConfirmOutboundFinal = async (targetOrderNo?: string) => {
    const oNo = targetOrderNo || selectedOrderNo;
    const targetOrder =
      pickListsRef.current.find((o) => o.orderNo === oNo) ||
      pickLists.find((o) => o.orderNo === oNo);
    if (!targetOrder) return;

    const validItems = targetOrder.items.filter((i) => Boolean(i.batch && i.batch.trim().length > 0));
    const verifiedItems = validItems.filter(
      (i) => i.status === "scanned" || i.status === "verified"
    );

    if (verifiedItems.length === 0) {
      if (soundEnabled) playScanSound(false);
      showWarningAlert(
        isThai ? "ยังไม่มีรายการสแกนเบิก" : "No Items Scanned",
        isThai
          ? "ยังไม่มีรายการสแกนเบิกสำเร็จ กรุณายิงสแกนบาร์โค้ด Batch อย่างน้อย 1 รายการ"
          : "No verified items. Please scan at least 1 Batch barcode."
      );
      setNotificationToast({
        type: "success",
        message: isThai
          ? "ยังไม่มีรายการสแกนเบิกสำเร็จ กรุณายิงสแกนบาร์โค้ด Batch อย่างน้อย 1 รายการ"
          : "No verified items. Please scan at least 1 Batch barcode.",
      });
      return;
    }

    const totalOutboundKg = verifiedItems.reduce((sum, item) => {
      const bKey = item.batch ? item.batch.trim().toUpperCase() : "";
      const sapMatch = sapMasterMap ? sapMasterMap.get(bKey) : null;
      return sum + (sapMatch?.weightKg || item.reqQty || 0);
    }, 0);
    const totalOutboundTon = (totalOutboundKg / 1000).toFixed(3);

    const confirmed = await showConfirmDialog({
      title: isThai ? "ยืนยันการเตรียมเบิก (Pick List)?" : "Confirm Outbound Prep?",
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.6;">
          <p style="margin-bottom: 8px; color: #334155; font-weight: 500;">
            ${isThai ? "ต้องการยืนยันการเตรียมเบิกสินค้าตามใบสั่งนี้ใช่หรือไม่?" : "Confirm outbound preparation for this order?"}
          </p>
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "เลขที่ใบสั่งเบิก:" : "Order No:"}</span>
              <span style="font-weight: bold; color: #d97706;">#${targetOrder.orderNo}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "เครื่องจักรเป้าหมาย:" : "Machine:"}</span>
              <span style="font-weight: bold; color: #0284c7;">${targetOrder.machineId}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "จำนวนที่สแกนเบิก:" : "Verified Items:"}</span>
              <span style="font-weight: bold; color: #059669;">${verifiedItems.length} / ${validItems.length} ${isThai ? "รายการ" : "items"}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: #64748b;">${isThai ? "น้ำหนักรวม:" : "Total Weight:"}</span>
              <span style="font-weight: bold; color: #059669;">${totalOutboundKg.toLocaleString()} kg (${totalOutboundTon} ตัน)</span>
            </div>
          </div>
        </div>
      `,
      confirmButtonText: isThai ? "ยืนยันการเตรียมเบิก" : "Confirm Outbound",
      icon: "question",
    });

    if (!confirmed) return;

    const nowStr = new Date().toLocaleString(isThai ? "th-TH" : "en-GB");

    // Update inboundList records with order reference while preserving warehouse basket location until จ่ายหน้าเครื่อง
    const updatedInboundToSync: SlitBarcodeRecord[] = [];
    setInboundList((prevInbound) => {
      let updated = [...prevInbound];
      verifiedItems.forEach((item) => {
        const bKey = item.batch.trim().toUpperCase();
        const matchedSap = sapMasterMap.get(bKey);
        const idx = updated.findIndex((r) => r.batch.trim().toUpperCase() === bKey);
        if (idx !== -1) {
          const existingLoc = updated[idx].location || updated[idx].storageLocation || "-";
          const updateData: Partial<SlitBarcodeRecord> = {
            orderNo: targetOrder.orderNo,
            location: existingLoc,
            storageLocation: existingLoc,
            scanTimestamp: updated[idx].scanTimestamp || nowStr,
            conditionText: `เตรียมเบิกสำหรับเครื่อง ${targetOrder.machineId} (ใบสั่ง #${targetOrder.orderNo})`,
            ...(matchedSap ? {
              hasSapData: true,
              certThickness: matchedSap.certThickness,
              width: matchedSap.width,
              weightKg: matchedSap.weightKg,
              unrestricted: matchedSap.unrestricted,
              grade: matchedSap.grade,
              manufacturer: matchedSap.manufacturer,
              description: matchedSap.description,
              salesDoc: matchedSap.salesDoc,
              materialNo: matchedSap.materialNo,
              targetThickness: matchedSap.targetThickness,
              qualityClass: matchedSap.qualityClass,
              coilNo: matchedSap.coilNo,
            } : {})
          };
          const merged = mergeSlitBarcodeRecords(updated[idx], updateData, sapMasterMap);
          updated[idx] = merged;
          updatedInboundToSync.push(merged);
        }
      });
      return updated;
    });

    if (updatedInboundToSync.length > 0) {
      batchSaveInboundToCloud(updatedInboundToSync).catch(console.error);
    }

    const latestTargetOrder =
      pickListsRef.current.find((o) => o.orderNo === targetOrder.orderNo) || targetOrder;
    const confirmedItemsList = (latestTargetOrder.items || []).map((itm) => {
      if (itm.status === "scanned" || itm.status === "verified") {
        return {
          ...itm,
          status: "verified" as const,
          scannedBy: itm.scannedBy || currentActorName,
          confirmedBy: currentActorName,
          confirmedAt: nowStr,
          machineIssued: Boolean(itm.machineIssued),
        };
      }
      return itm;
    });
    const updatedOrder: PickListOrder = {
      ...latestTargetOrder,
      id: latestTargetOrder.id || `ORD-${latestTargetOrder.orderNo.trim().replace(/[^a-zA-Z0-9_\-]/g, "_")}`,
      status: "completed",
      confirmedBy: currentActorName,
      confirmedAt: nowStr,
      items: confirmedItemsList,
    };
    const nextPickLists = pickListsRef.current.map((o) =>
      o.orderNo === updatedOrder.orderNo ? updatedOrder : o
    );
    pickListsRef.current = nextPickLists;
    setPickLists(nextPickLists);
    await savePickListToCloud(updatedOrder);

    // Update Auto-Match status banner if it was displaying this order awaiting confirmation
    setAutoMatchScanStatus((prev) =>
      prev && prev.orderNo === updatedOrder.orderNo
        ? {
            ...prev,
            isCompleted: false,
            isConfirmed: true,
            message: isThai
              ? `ยืนยันเตรียมเบิกแล้ว • ใบสั่ง #${updatedOrder.orderNo} (${updatedOrder.machineId})`
              : `Confirmed Prepared • Order #${updatedOrder.orderNo} (${updatedOrder.machineId})`,
          }
        : prev
    );

    setNotificationToast({
      type: "success",
      message: isThai
        ? `ยืนยันการเตรียมเบิกสำเร็จ! ใบสั่ง [${targetOrder.orderNo}] จำนวน ${verifiedItems.length} รายการ พร้อมสำหรับจ่ายหน้าเครื่อง [${targetOrder.machineId}]`
        : `Confirmed Outbound Prep! Pick List [${targetOrder.orderNo}] with ${verifiedItems.length} items ready for [${targetOrder.machineId}]`,
    });

    showSuccessAlert(
      isThai ? "ยืนยันการเตรียมเบิกสำเร็จ!" : "Outbound Confirmed!",
      isThai
        ? `ใบสั่ง [${targetOrder.orderNo}] จำนวน ${verifiedItems.length} รายการ (${totalOutboundKg.toLocaleString()} kg / ${totalOutboundTon} ตัน) พร้อมสำหรับจ่ายหน้าเครื่อง [${targetOrder.machineId}] แล้ว`
        : `Pick List [${targetOrder.orderNo}] with ${verifiedItems.length} items (${totalOutboundKg.toLocaleString()} kg) ready for [${targetOrder.machineId}].`
    );

    onLogTransaction?.(
      `Confirmed Outbound Prep: Pick List ${targetOrder.orderNo} (Machine ${targetOrder.machineId}, ${verifiedItems.length} Batches)`,
      targetOrder.orderNo,
      "Completed"
    );
  };

  // Handler: Delete Pick List Order Confirmation State & Handler
  const [deleteModalOrderNo, setDeleteModalOrderNo] = useState<string | null>(null);

  const handleConfirmDeleteOrder = () => {
    if (!deleteModalOrderNo) return;
    const ordNo = deleteModalOrderNo.trim();
    const cleanOrdNoUpper = ordNo.toUpperCase();

    // Find the target order and its batches before removing
    const targetOrders = pickLists.filter(
      (o) => (o.orderNo || "").trim().toUpperCase() === cleanOrdNoUpper
    );
    const deletedBatchSet = new Set<string>();
    targetOrders.forEach((ord) => {
      (ord.items || []).forEach((itm) => {
        if (itm.batch) {
          deletedBatchSet.add(itm.batch.trim().toUpperCase());
        }
      });
    });
    const deletedBatches = Array.from(deletedBatchSet);

    // 1. Remove order from pickLists & Cloud Firestore
    setPickLists((prev) =>
      prev.filter((o) => (o.orderNo || "").trim().toUpperCase() !== cleanOrdNoUpper)
    );
    if (selectedOrderNo === ordNo) {
      setSelectedOrderNo(null);
    }
    deletePickListFromCloud(ordNo).catch(console.error);

    // 2. Remove any outbound records linked to this orderNo or its batches from outboundList & Cloud Firestore
    setOutboundList((prev) =>
      prev.filter((r) => {
        const rOrd = (r.orderNo || "").trim().toUpperCase();
        const rBatch = (r.batch || "").trim().toUpperCase();
        if (rOrd === cleanOrdNoUpper) return false;
        if (rBatch && deletedBatchSet.has(rBatch)) return false;
        return true;
      })
    );
    deleteOutboundByOrderOrBatchesFromCloud(ordNo, deletedBatches).catch(console.error);

    // 3. Reset any inbound records linked to this orderNo or its batches back to normal available warehouse status
    const resetInboundRecords: SlitBarcodeRecord[] = [];
    setInboundList((prev) => {
      const next = prev.map((r) => {
        const rOrd = (r.orderNo || "").trim().toUpperCase();
        const rBatch = (r.batch || "").trim().toUpperCase();
        const isLinked =
          rOrd === cleanOrdNoUpper ||
          (rBatch && deletedBatchSet.has(rBatch)) ||
          (r.conditionText && r.conditionText.includes(`#${ordNo}`));
        if (!isLinked) return r;

        const curLoc = (r.location || "").trim();
        const upperLoc = curLoc.toUpperCase();
        const isDispatchedLoc =
          curLoc.includes("เบิก") ||
          curLoc.startsWith("เบิก") ||
          ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc);
        const restoredLoc = isDispatchedLoc
          ? (r.previousLocation && !r.previousLocation.includes("เบิก")
              ? r.previousLocation
              : r.storageLocation && !r.storageLocation.includes("เบิก")
              ? r.storageLocation
              : "WH1")
          : curLoc || "WH1";

        const cleanedRecord: SlitBarcodeRecord = {
          ...r,
          orderNo: "",
          location: restoredLoc,
          storageLocation: restoredLoc,
          conditionText: "รับเข้าแล้วพร้อมใช้งาน",
        };
        resetInboundRecords.push(cleanedRecord);
        return cleanedRecord;
      });
      return next;
    });
    if (resetInboundRecords.length > 0) {
      batchSaveInboundToCloud(resetInboundRecords).catch(console.error);
    }

    // 4. Remove any staged coils on machine racks for these batches
    deletedBatches.forEach((b) => {
      removeCoilByBatch(b);
    });

    setDeleteModalOrderNo(null);

    if (soundEnabled) playScanSound(true);

    setNotificationToast({
      type: "success",
      message: isThai
        ? `ลบใบสั่งเบิก [${ordNo}] เรียบร้อยแล้ว`
        : `Successfully deleted Pick List Order [${ordNo}]`,
    });

    onLogTransaction?.(
      `Deleted Pick List Order ${ordNo}`,
      ordNo,
      "Completed"
    );
  };

  // Barcode scanner input state
  const [barcodeInput, setBarcodeInput] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scanStatus, setScanStatus] = useState<{
    type: "success" | "error";
    message: string;
    batch?: string;
  } | null>(null);

  // Search keyword in current table
  const [searchKeyword, setSearchKeyword] = useState("");

  // Inspect detail modal
  const [selectedRecord, setSelectedRecord] = useState<SlitBarcodeRecord | null>(null);

  // Scanner input ref for autofocus
  const modalScannerInputRef = useRef<HTMLInputElement>(null);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(true);

  // When Batch Scanner Modal opens, ensure camera starts without showing virtual keyboard
  useEffect(() => {
    if (isScannerModalOpen) {
      setIsCameraActive(true);
      // Explicitly blur active element so mobile virtual keyboard does not pop up to block the camera
      if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }
  }, [isScannerModalOpen]);

  // Auto-focus location input when Location Scanner Modal opens
  useEffect(() => {
    if (isLocationModalOpen) {
      setLocationScanError(null);
      setLocationLayerPrompt(null);
      setSelectedLocationLayer(null);
      setIsLocationCameraActive(false);
      const timer = setTimeout(() => {
        if (locationInputRef.current) {
          locationInputRef.current.focus();
          locationInputRef.current.select();
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isLocationModalOpen]);

  // Checkbox selection in scanner modal for deleting mistakes from current round
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);

  // Lock state when cumulative width in inbound scanner exceeds or reaches 2.00 meters (2,000 mm)
  const [isInboundWidthLimitLocked, setIsInboundWidthLimitLocked] = useState<boolean>(false);

  // Helper to extract coil width in millimeters (consistent with SpaceManagementView)
  const getBatchWidthMm = (batchCode: string, recordWidth?: string): number => {
    const cleanBatch = batchCode.trim().toUpperCase();
    const sapItem = sapMasterMap.get(cleanBatch);
    const widthSource =
      recordWidth ||
      sapItem?.width ||
      inboundByBatchMap.get(cleanBatch)?.width ||
      "";
    if (widthSource && widthSource !== "-") {
      const m = String(widthSource).match(/[\d.]+/);
      if (m) {
        const val = parseFloat(m[0]);
        if (!isNaN(val) && val > 0) {
          return val < 10 ? val * 1000 : val;
        }
      }
    }
    return 150;
  };

  // Current session weight & cumulative width calculations
  const currentSessionWeightKg = useMemo(() => {
    return currentSessionBatches.reduce((sum, item) => sum + (item.weightKg || 0), 0);
  }, [currentSessionBatches]);

  const currentSessionWidthMm = useMemo(() => {
    return currentSessionBatches.reduce(
      (sum, item) => sum + getBatchWidthMm(item.batch, item.width),
      0
    );
  }, [currentSessionBatches, sapMasterMap, inboundByBatchMap]);

  const currentSessionWidthMeters = (currentSessionWidthMm / 1000).toFixed(2);

  const currentSessionWeightTon = (currentSessionWeightKg / 1000).toFixed(3);

  // Strip optional layer suffix (-L1 / -L2 / /L1 / ชั้น1 etc.) to get base Location code
  const stripLocationLayerSuffix = useCallback((rawLoc: string): string => {
    return String(rawLoc || "")
      .trim()
      .toUpperCase()
      .replace(/[-/_]?(?:L|LAYER|ชั้น)[12]$/i, "")
      .trim();
  }, []);

  // Build final Location string including chosen stack layer (unified with Location 3D format)
  const buildFinalLocationWithLayer = useCallback(
    (rawLoc: string, layer: 1 | 2): string => {
      const trimmed = String(rawLoc || "").trim().toUpperCase();
      if (!trimmed) return "";
      const parsed = parseBasketLocation(trimmed);
      if (parsed) {
        return formatBasketLayerLocation(parsed.basketCode, layer);
      }
      const base = stripLocationLayerSuffix(trimmed);
      return `${base}-L${layer}`;
    },
    [stripLocationLayerSuffix]
  );

  // Live Layer 1 / Layer 2 occupancy stats for the currently scanned inbound Location
  const scannedLocationLayerStats = useMemo(() => {
    const raw = locationBarcode.trim().toUpperCase();
    if (!isLocationModalOpen || activeMode !== "inbound" || !raw) {
      return null;
    }

    const parsedTarget = parseBasketLocation(raw);
    const baseLocation = parsedTarget ? parsedTarget.basketCode : stripLocationLayerSuffix(raw);
    if (!baseLocation) return null;

    const outboundSet = new Set<string>();
    for (const outRec of outboundList) {
      if (outRec.batch) outboundSet.add(outRec.batch.trim().toUpperCase());
    }

    const layer1 = { count: 0, usedWidthMm: 0, totalWeightKg: 0 };
    const layer2 = { count: 0, usedWidthMm: 0, totalWeightKg: 0 };

    for (const rec of inboundList) {
      const bKey = (rec.batch || "").trim().toUpperCase();
      if (!bKey || outboundSet.has(bKey)) continue;
      const recLoc = (rec.location || "").trim().toUpperCase();
      if (!recLoc || recLoc === "-") continue;

      let matchedLayer: 1 | 2 | null = null;
      if (parsedTarget) {
        const recParsed = parseBasketLocation(recLoc);
        if (recParsed && recParsed.basketCode === parsedTarget.basketCode) {
          matchedLayer = recParsed.layer;
        }
      } else if (stripLocationLayerSuffix(recLoc) === baseLocation) {
        matchedLayer = /[-/_]?(?:L|LAYER|ชั้น)2$/i.test(recLoc) ? 2 : 1;
      }

      if (matchedLayer === 1) {
        layer1.count += 1;
        layer1.usedWidthMm += getBatchWidthMm(rec.batch, rec.width);
        layer1.totalWeightKg += rec.weightKg || 0;
      } else if (matchedLayer === 2) {
        layer2.count += 1;
        layer2.usedWidthMm += getBatchWidthMm(rec.batch, rec.width);
        layer2.totalWeightKg += rec.weightKg || 0;
      }
    }

    return {
      baseLocation,
      isBlueBasket: Boolean(
        parsedTarget && isBlueBasketBuilding(parsedTarget.buildingId)
      ),
      layer1,
      layer2,
    };
  }, [
    isLocationModalOpen,
    activeMode,
    locationBarcode,
    inboundList,
    outboundList,
    sapMasterMap,
    inboundByBatchMap,
    stripLocationLayerSuffix,
  ]);

  // Decoded metadata & live Layer 1 / Layer 2 occupancy stats for External Inbound scanned Location
  const externalLocationInfo = useMemo(
    () => describeScannedExternalLocation(externalLocationInput, isThai),
    [externalLocationInput, isThai]
  );

  const externalLocationLayerStats = useMemo(() => {
    const raw = normalizeScannedLocationBarcode(externalLocationInput);
    if (activeMode !== "inbound" || inboundSourceType !== "external" || !raw) {
      return null;
    }

    const parsedTarget = parseBasketLocation(raw);
    const baseLocation = parsedTarget ? parsedTarget.basketCode : stripLocationLayerSuffix(raw);
    if (!baseLocation) return null;

    const outboundSet = new Set<string>();
    for (const outRec of outboundList) {
      if (outRec.batch) outboundSet.add(outRec.batch.trim().toUpperCase());
    }

    const layer1 = { count: 0, usedWidthMm: 0, totalWeightKg: 0 };
    const layer2 = { count: 0, usedWidthMm: 0, totalWeightKg: 0 };

    for (const rec of inboundList) {
      const bKey = (rec.batch || "").trim().toUpperCase();
      if (!bKey || outboundSet.has(bKey)) continue;
      const recLoc = (rec.location || "").trim().toUpperCase();
      if (!recLoc || recLoc === "-") continue;

      let matchedLayer: 1 | 2 | null = null;
      if (parsedTarget) {
        const recParsed = parseBasketLocation(recLoc);
        if (recParsed && recParsed.basketCode === parsedTarget.basketCode) {
          matchedLayer = recParsed.layer;
        }
      } else if (stripLocationLayerSuffix(recLoc) === baseLocation) {
        matchedLayer = /[-/_]?(?:L|LAYER|ชั้น)2$/i.test(recLoc) ? 2 : 1;
      }

      if (matchedLayer === 1) {
        layer1.count += 1;
        layer1.usedWidthMm += getBatchWidthMm(rec.batch, rec.width);
        layer1.totalWeightKg += rec.weightKg || 0;
      } else if (matchedLayer === 2) {
        layer2.count += 1;
        layer2.usedWidthMm += getBatchWidthMm(rec.batch, rec.width);
        layer2.totalWeightKg += rec.weightKg || 0;
      }
    }

    return {
      baseLocation,
      isBlueBasket: Boolean(
        parsedTarget && isBlueBasketBuilding(parsedTarget.buildingId)
      ),
      layer1,
      layer2,
    };
  }, [
    activeMode,
    inboundSourceType,
    externalLocationInput,
    inboundList,
    outboundList,
    sapMasterMap,
    inboundByBatchMap,
    stripLocationLayerSuffix,
  ]);

  const handleExternalLocationBarcodeChange = useCallback(
    (rawInput: string, fromScan = false) => {
      const cleaned = normalizeScannedLocationBarcode(rawInput);
      const prevBase = stripLocationLayerSuffix(externalLocationInput);
      const nextBase = stripLocationLayerSuffix(cleaned);
      setExternalLocationInput(cleaned);
      if (externalBatchError) setExternalBatchError(null);

      if (!cleaned) {
        setExternalLocationLayer(null);
        setExternalLocationLayerPrompt(null);
        return;
      }

      const info = describeScannedExternalLocation(cleaned, isThai);
      if (info?.isSingleTierOnly) {
        setExternalLocationLayer(1);
        setExternalLocationLayerPrompt(null);
      } else if (info?.explicitLayer) {
        setExternalLocationLayer(info.explicitLayer);
        setExternalLocationLayerPrompt(null);
      } else if (nextBase !== prevBase || fromScan) {
        setExternalLocationLayer(null);
        setExternalLocationLayerPrompt(
          fromScan
            ? isThai
              ? `สแกน Location [${info?.baseCode || nextBase}] แล้ว — กรุณาเลือกชั้นที่วางก่อนบันทึก`
              : `Location [${info?.baseCode || nextBase}] scanned — please select a stack layer.`
            : null
        );
      }
    },
    [externalLocationInput, externalBatchError, isThai, stripLocationLayerSuffix]
  );

  // AGENT.MD Compliance: Collapsible Section (Default: Collapsed)
  const [isTableCollapsed, setIsTableCollapsed] = useState<boolean>(true);

  // AGENT.MD Compliance: Pagination (Page Size default 10, page number state)
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Fast O(1) lookup map from batch to orderNo in pickLists
  const pickListOrderByBatchMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pl of pickLists) {
      if (pl.items) {
        for (const item of pl.items) {
          if (item.batch) {
            const bKey = item.batch.trim().toUpperCase();
            if (!map.has(bKey)) {
              map.set(bKey, pl.orderNo);
            }
          }
        }
      }
    }
    return map;
  }, [pickLists]);

  // Movement history consolidated & deduplicated list (Merge / Upsert)
  const movementHistoryList = useMemo(() => {
    const combined = [...inboundList, ...outboundList];
    const map = new Map<string, SlitBarcodeRecord>();

    for (const record of combined) {
      if (!record.batch) continue;
      const bKey = record.batch.trim().toUpperCase();

      // Find orderNo from pickLists if not present
      let orderNo = record.orderNo;
      if (!orderNo) {
        orderNo = pickListOrderByBatchMap.get(bKey);
      }

      const recordWithOrder: SlitBarcodeRecord = orderNo && orderNo !== record.orderNo
        ? { ...record, orderNo }
        : record;

      if (map.has(bKey)) {
        const existing = map.get(bKey)!;
        const merged = mergeSlitBarcodeRecords(existing, recordWithOrder, sapMasterMap);
        map.set(bKey, merged);
      } else {
        const sapMatch = sapMasterMap.get(bKey);
        if (sapMatch && (!recordWithOrder.hasSapData || !recordWithOrder.certThickness || recordWithOrder.certThickness === "รอข้อมูล SAP")) {
          map.set(bKey, mergeSlitBarcodeRecords(recordWithOrder, {}, sapMasterMap));
        } else {
          map.set(bKey, recordWithOrder);
        }
      }
    }

    return Array.from(map.values());
  }, [inboundList, outboundList, sapMasterMap, pickListOrderByBatchMap]);

  // Helper to check if a record represents an outbound movement
  const isOutboundItem = (row: SlitBarcodeRecord) => {
    if (row.mode === "outbound") return true;
    if (row.orderNo && row.orderNo !== "-") return true;
    if (!row.location) return false;
    const loc = row.location.trim();
    const upperLoc = loc.toUpperCase();
    if (loc.startsWith("เบิก") || loc.includes("เบิก")) return true;
    if (["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc)) return true;
    return false;
  };

  // Helper to retrieve Order No. for Movement History table
  const getOrderNoForRecord = (row: SlitBarcodeRecord) => {
    if (row.orderNo && row.orderNo !== "-") return row.orderNo;

    if (row.batch) {
      const cleanB = row.batch.trim().toUpperCase();
      const matchedOrder = pickListOrderByBatchMap.get(cleanB);
      if (matchedOrder) return matchedOrder;
    }

    if (!isOutboundItem(row)) return "-";

    if (row.machine) {
      const pl = pickLists.find((p) => p.machineId === row.machine);
      if (pl) return pl.orderNo;
    }
    return "-";
  };

  // Pre-indexed map of movement history records by batch for O(1) lookup
  const movementHistoryByBatchMap = useMemo(() => {
    const map = new Map<string, SlitBarcodeRecord[]>();
    for (const r of movementHistoryList) {
      if (!r.batch) continue;
      const bKey = r.batch.trim().toUpperCase();
      const arr = map.get(bKey);
      if (arr) {
        arr.push(r);
      } else {
        map.set(bKey, [r]);
      }
    }
    return map;
  }, [movementHistoryList]);

  // Helper to retrieve Previous Location from the latest layout relocation
  const getPreviousLocationForRecord = (row: SlitBarcodeRecord): string => {
    if (row.previousLocation && row.previousLocation.trim()) {
      return row.previousLocation.trim();
    }
    if (row.conditionText && row.conditionText.includes("ย้าย Layout จาก")) {
      const match = row.conditionText.match(/ย้าย Layout จาก\s*([^\s➔]+)/);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
    // Fallback: Check if there is an earlier inbound or outbound record in history for the same batch with a different location
    if (row.batch) {
      const cleanB = row.batch.trim().toUpperCase();
      const allRecordsForBatch = movementHistoryByBatchMap.get(cleanB);
      if (allRecordsForBatch && allRecordsForBatch.length > 0) {
        for (let i = allRecordsForBatch.length - 1; i >= 0; i--) {
          if (allRecordsForBatch[i].id === row.id) continue;
          const pastLoc = allRecordsForBatch[i].location;
          if (pastLoc && pastLoc !== row.location && !pastLoc.startsWith("เบิก")) {
            return pastLoc;
          }
        }
      }
    }
    return "-";
  };

  // Stock Balance States & Derived Lists
  const [stockSearchKeyword, setStockSearchKeyword] = useState<string>("");
  const [stockStatusFilter, setStockStatusFilter] = useState<"all" | "ready" | "preparing" | "pending_location">("all");
  const [stockDateFilter, setStockDateFilter] = useState<string>("");
  const [stockPageSize, setStockPageSize] = useState<number>(10);
  const [stockCurrentPage, setStockCurrentPage] = useState<number>(1);

  const stockList = useMemo(() => {
    const normalizeTsForCompare = (rawTs?: string): string => {
      const s = (rawTs || "").trim();
      if (!s || s === "-") return "";
      const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(.*)$/);
      if (mIso) {
        let y = parseInt(mIso[1], 10);
        if (y > 2400) y -= 543;
        return `${y}-${String(parseInt(mIso[2], 10)).padStart(2, "0")}-${String(parseInt(mIso[3], 10)).padStart(2, "0")}${(mIso[4] || "").trim() ? ` ${(mIso[4] || "").trim()}` : ""}`;
      }
      const mDmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(.*)$/);
      if (mDmy) {
        let y = parseInt(mDmy[3], 10);
        if (y > 2400) y -= 543;
        return `${y}-${String(parseInt(mDmy[2], 10)).padStart(2, "0")}-${String(parseInt(mDmy[1], 10)).padStart(2, "0")}${(mDmy[4] || "").trim() ? ` ${(mDmy[4] || "").trim()}` : ""}`;
      }
      return s;
    };

    const isOutboundLocationStr = (rawLoc?: string): boolean => {
      const loc = (rawLoc || "").trim();
      if (!loc) return false;
      const upperLoc = loc.toUpperCase();
      return loc.includes("เบิก") || loc.startsWith("เบิก") || ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc);
    };

    // Set of batches that have been dispatched to machines (Location contains "เบิก" in Movement History or lists)
    const dispatchedBatchSet = new Set<string>();
    const latestOutboundTsMap = new Map<string, string>();
    const outboundBatchOrderSet = new Set<string>();

    const markDispatched = (bKey: string, ts?: string) => {
      dispatchedBatchSet.add(bKey);
      const norm = normalizeTsForCompare(ts);
      const prevTs = latestOutboundTsMap.get(bKey) || "";
      if (norm && norm > prevTs) {
        latestOutboundTsMap.set(bKey, norm);
      }
    };

    movementHistoryList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (isOutboundLocationStr(r.location)) {
        markDispatched(bKey, r.scanTimestamp);
      }
    });

    inboundList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (isOutboundLocationStr(r.location)) {
        markDispatched(bKey, r.scanTimestamp);
      }
    });

    outboundList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (r.orderNo) {
        outboundBatchOrderSet.add(`${bKey}::${r.orderNo}`);
      }
      const isTempEmergency = Boolean((r.isTemporaryOrder || r.orderNo?.startsWith("TEMP-")) && !r.matchedOrderNo);
      if (isOutboundLocationStr(r.location)) {
        if (!isTempEmergency) {
          markDispatched(bKey, r.scanTimestamp);
        }
      }
    });

    // 1. Gather all batches that have been scanned as prepared in pick lists (item status is verified and not yet dispatched)
    const preparedBatchMap = new Map<string, { orderNo: string; machineId: string; createdDate?: string; isTemporary?: boolean }>();
    pickLists.forEach((pl) => {
      const isPlTemp = Boolean((pl.isTemporary || pl.orderNo?.startsWith("TEMP-")) && !pl.matchedOrderNo && !pl.operatorDismissed);
      (pl.items || []).forEach((item) => {
        if (!item.batch) return;
        const bKey = item.batch.trim().toUpperCase();
        if (item.machineIssued && !isPlTemp) {
          markDispatched(bKey, item.machineIssuedAt || pl.createdDate);
          outboundBatchOrderSet.add(`${bKey}::${pl.orderNo}`);
        }
        if (item.status === "verified" || isPlTemp) {
          // Check if already dispatched to machine in outboundList or movement history
          const isDispatched =
            dispatchedBatchSet.has(bKey) ||
            (!isPlTemp && outboundBatchOrderSet.has(`${bKey}::${pl.orderNo}`));
          if (!isDispatched) {
            preparedBatchMap.set(bKey, {
              orderNo: pl.orderNo,
              machineId: pl.machineId,
              createdDate: pl.createdDate,
              isTemporary: isPlTemp,
            });
          }
        }
      });
    });

    // Map of active shopfloor inbound scans by Batch (keep newest inbound record per batch; re-enable returned or newer inbound scans)
    const activeInboundMap = new Map<string, SlitBarcodeRecord>();
    inboundList.forEach((item) => {
      if (!item.batch || !item.location) return;
      const loc = item.location.trim();
      if (!loc || isOutboundLocationStr(loc)) return;

      const bKey = item.batch.trim().toUpperCase();
      const isReturnedToWarehouse = Boolean(
        item.conditionText && String(item.conditionText).includes("คืนคลัง")
      );
      const inboundNormTs = normalizeTsForCompare(item.scanTimestamp);
      const outboundNormTs = latestOutboundTsMap.get(bKey) || "";
      const isNewerThanOutbound = Boolean(inboundNormTs && (!outboundNormTs || inboundNormTs >= outboundNormTs));

      if (dispatchedBatchSet.has(bKey)) {
        if (isReturnedToWarehouse || isNewerThanOutbound) {
          dispatchedBatchSet.delete(bKey);
        } else {
          return;
        }
      }

      const existing = activeInboundMap.get(bKey);
      if (!existing) {
        activeInboundMap.set(bKey, item);
      } else {
        const existingNormTs = normalizeTsForCompare(existing.scanTimestamp);
        if (inboundNormTs && inboundNormTs > existingNormTs) {
          activeInboundMap.set(bKey, item);
        }
      }
    });

    const resultList: (SlitBarcodeRecord & {
      stockStatus: "ready" | "preparing" | "pending_location";
      preparedOrderNo?: string;
      preparedMachineId?: string;
    })[] = [];
    const processedBatches = new Set<string>();

    // 1. Include ALL SAP Master Data records uploaded by Officer (excluding dispatched batches)
    sapMasterMap.forEach((sapItem, batchKey) => {
      const cleanKey = batchKey.trim().toUpperCase();
      processedBatches.add(cleanKey);

      // Exclude if batch is already dispatched to a machine
      if (dispatchedBatchSet.has(cleanKey)) {
        return;
      }

      const matchedInbound = activeInboundMap.get(cleanKey);
      const prepInfo = preparedBatchMap.get(cleanKey);
      const isTempStaged = Boolean(prepInfo?.isTemporary || prepInfo?.orderNo?.startsWith("TEMP-"));

      const locVal = (matchedInbound?.location || "").trim();
      const isPendingLoc = !locVal || locVal === "รอระบุ" || locVal === "-" || locVal.includes("รอสแกน");
      const currentStatus: "ready" | "preparing" | "pending_location" = prepInfo
        ? "preparing"
        : isPendingLoc
        ? "pending_location"
        : "ready";

      resultList.push({
        id: matchedInbound?.id || `SAP-STOCK-${cleanKey}`,
        mode: "inbound",
        scanTimestamp: matchedInbound?.scanTimestamp || prepInfo?.createdDate || "-",
        batch: sapItem.batch,
        machine: isTempStaged ? (prepInfo?.machineId || "-") : (matchedInbound?.machine || "-"),
        location: isTempStaged ? `หน้าเครื่อง ${prepInfo?.machineId || "-"}` : (matchedInbound?.location || "-"),
        ...(matchedInbound?.transferDocNo ? { transferDocNo: matchedInbound.transferDocNo } : {}),
        hasSapData: true,
        salesDoc: sapItem.salesDoc,
        materialNo: sapItem.materialNo,
        certThickness: sapItem.certThickness,
        storageLocation: isTempStaged ? `หน้าเครื่อง ${prepInfo?.machineId || "-"}` : (sapItem.storageLocation || matchedInbound?.location || "-"),
        targetThickness: sapItem.targetThickness,
        width: sapItem.width,
        weightKg: sanitizeWeightKg(sapItem.weightKg, sapItem.unrestricted),
        unrestricted: `${sanitizeWeightKg(sapItem.weightKg, sapItem.unrestricted).toLocaleString()} kg`,
        qualityClass: sapItem.qualityClass,
        grade: sapItem.grade,
        manufacturer: sapItem.manufacturer,
        description: sapItem.description,
        coilNo: sapItem.coilNo,
        conditionText: isTempStaged
          ? `อยู่หน้าเครื่อง (รอเลขที่ใบสั่ง: #${prepInfo?.orderNo})`
          : prepInfo
          ? `กำลังเตรียมเบิกเข้าเครื่อง ${prepInfo.machineId} (ใบสั่ง #${prepInfo.orderNo})`
          : matchedInbound
          ? (matchedInbound.conditionText || "รับเข้าแล้วพร้อมใช้งาน")
          : "รอพนักงานยิงรับเข้า Location หน้างาน",
        stockStatus: currentStatus,
        preparedOrderNo: prepInfo?.orderNo,
        preparedMachineId: prepInfo?.machineId,
      });
    });

    // 2. Include Shopfloor Inbound scans that are NOT YET in SAP Master Data
    activeInboundMap.forEach((inboundItem, batchKey) => {
      const cleanKey = batchKey.trim().toUpperCase();
      if (!processedBatches.has(cleanKey)) {
        processedBatches.add(cleanKey);

        if (dispatchedBatchSet.has(cleanKey)) {
          return;
        }

        const prepInfo = preparedBatchMap.get(cleanKey);
        const isTempStaged = Boolean(prepInfo?.isTemporary || prepInfo?.orderNo?.startsWith("TEMP-"));
        const locVal = (inboundItem.location || "").trim();
        const isPendingLoc = !locVal || locVal === "รอระบุ" || locVal === "-" || locVal.includes("รอสแกน");
        const currentStatus: "ready" | "preparing" | "pending_location" = prepInfo
          ? "preparing"
          : isPendingLoc
          ? "pending_location"
          : "ready";

        resultList.push({
          ...inboundItem,
          location: isTempStaged ? `หน้าเครื่อง ${prepInfo?.machineId || "-"}` : (inboundItem.location || "-"),
          storageLocation: isTempStaged ? `หน้าเครื่อง ${prepInfo?.machineId || "-"}` : (inboundItem.storageLocation || inboundItem.location || "-"),
          hasSapData: Boolean(inboundItem.hasSapData),
          stockStatus: currentStatus,
          preparedOrderNo: prepInfo?.orderNo,
          preparedMachineId: prepInfo?.machineId,
          conditionText: isTempStaged
            ? `อยู่หน้าเครื่อง (รอเลขที่ใบสั่ง: #${prepInfo?.orderNo})`
            : prepInfo
            ? `กำลังเตรียมเบิกเข้าเครื่อง ${prepInfo.machineId} (ใบสั่ง #${prepInfo.orderNo})`
            : inboundItem.conditionText,
        });
      }
    });

    // 3. Include prepared pick list batches that might not be in sapMasterMap or activeInboundMap yet
    preparedBatchMap.forEach((prepInfo, batchKey) => {
      const cleanKey = batchKey.trim().toUpperCase();
      if (!processedBatches.has(cleanKey)) {
        processedBatches.add(cleanKey);

        if (dispatchedBatchSet.has(cleanKey)) {
          return;
        }

        let foundItem: PickListItem | undefined;
        for (const pl of pickLists) {
          foundItem = (pl.items || []).find(
            (i) => i.batch && i.batch.trim().toUpperCase() === cleanKey
          );
          if (foundItem) break;
        }

        const isTempStaged = Boolean(prepInfo.isTemporary || prepInfo.orderNo?.startsWith("TEMP-"));

        resultList.push({
          id: `PREP-PL-${cleanKey}`,
          mode: "inbound",
          scanTimestamp: prepInfo.createdDate || foundItem?.scannedAt || "-",
          batch: cleanKey,
          machine: prepInfo.machineId || "-",
          location: isTempStaged ? `หน้าเครื่อง ${prepInfo.machineId || "-"}` : (foundItem?.storageLocation || "รอระบุ"),
          hasSapData: false,
          materialNo: foundItem?.material || "",
          certThickness: "-",
          storageLocation: isTempStaged ? `หน้าเครื่อง ${prepInfo.machineId || "-"}` : (foundItem?.storageLocation || "รอระบุ"),
          targetThickness: "-",
          width: "-",
          weightKg: foundItem?.reqQty || 0,
          unrestricted: `${(foundItem?.reqQty || 0).toLocaleString()} kg`,
          qualityClass: "-",
          grade: "-",
          manufacturer: "-",
          description: foundItem?.description || "",
          conditionText: isTempStaged
            ? `อยู่หน้าเครื่อง (รอเลขที่ใบสั่ง: #${prepInfo.orderNo})`
            : `กำลังเตรียมเบิกเข้าเครื่อง ${prepInfo.machineId} (ใบสั่ง #${prepInfo.orderNo})`,
          stockStatus: "preparing",
          preparedOrderNo: prepInfo.orderNo,
          preparedMachineId: prepInfo.machineId,
        });
      }
    });

    // 4. Ensure Temporary Emergency Staged Batches from outboundList waiting for real order are included
    outboundList.forEach((r) => {
      if (!r.batch) return;
      const isTemp = Boolean((r.isTemporaryOrder || r.orderNo?.startsWith("TEMP-")) && !r.matchedOrderNo);
      if (!isTemp) return;
      const cleanKey = r.batch.trim().toUpperCase();

      if (processedBatches.has(cleanKey)) {
        const existingIdx = resultList.findIndex((item) => item.batch.trim().toUpperCase() === cleanKey);
        if (existingIdx !== -1) {
          resultList[existingIdx].location = `หน้าเครื่อง ${r.machine || "-"}`;
          resultList[existingIdx].storageLocation = `หน้าเครื่อง ${r.machine || "-"}`;
          resultList[existingIdx].conditionText = `อยู่หน้าเครื่อง (รอเลขที่ใบสั่ง: #${r.orderNo})`;
          resultList[existingIdx].stockStatus = "preparing";
          resultList[existingIdx].preparedOrderNo = r.orderNo;
          resultList[existingIdx].preparedMachineId = r.machine;
        }
        return;
      }

      processedBatches.add(cleanKey);
      const sapItem = sapMasterMap.get(cleanKey);
      resultList.push({
        id: r.id || `TEMP-STOCK-${cleanKey}`,
        mode: "inbound",
        scanTimestamp: r.scanTimestamp || "-",
        batch: r.batch,
        machine: r.machine || "-",
        location: `หน้าเครื่อง ${r.machine || "-"}`,
        hasSapData: Boolean(sapItem),
        salesDoc: sapItem?.salesDoc || r.salesDoc || "-",
        materialNo: sapItem?.materialNo || r.materialNo || "-",
        certThickness: sapItem?.certThickness || r.certThickness || "-",
        storageLocation: `หน้าเครื่อง ${r.machine || "-"}`,
        targetThickness: sapItem?.targetThickness || r.targetThickness || "-",
        width: sapItem?.width || r.width || "-",
        weightKg: r.weightKg || (sapItem ? sanitizeWeightKg(sapItem.weightKg, sapItem.unrestricted) : 0),
        unrestricted: `${(r.weightKg || (sapItem ? sanitizeWeightKg(sapItem.weightKg, sapItem.unrestricted) : 0)).toLocaleString()} kg`,
        qualityClass: sapItem?.qualityClass || r.qualityClass || "-",
        grade: sapItem?.grade || r.grade || "-",
        manufacturer: sapItem?.manufacturer || r.manufacturer || "-",
        description: sapItem?.description || r.description || "",
        coilNo: sapItem?.coilNo || r.coilNo || "-",
        conditionText: `อยู่หน้าเครื่อง (รอเลขที่ใบสั่ง: #${r.orderNo})`,
        stockStatus: "preparing",
        preparedOrderNo: r.orderNo,
        preparedMachineId: r.machine,
      });
    });

    // Keep items with remaining stock balance > 0 OR active shopfloor inbound scans / prepared items (including newly received coils awaiting SAP weight)
    const visibleStock = resultList.filter((item) => {
      const cleanKey = (item.batch || "").trim().toUpperCase();
      if ((Number(item.weightKg) || 0) > 0) return true;
      if (activeInboundMap.has(cleanKey)) return true;
      if (item.stockStatus === "preparing") return true;
      return false;
    });

    // Surface newly scanned shopfloor inbound items first (newest scanTimestamp on top) so new inbound rounds appear immediately in Stock Balance
    const scannedInboundItems: typeof visibleStock = [];
    const otherStockItems: typeof visibleStock = [];
    visibleStock.forEach((item) => {
      const cleanKey = (item.batch || "").trim().toUpperCase();
      if (activeInboundMap.has(cleanKey)) {
        scannedInboundItems.push(item);
      } else {
        otherStockItems.push(item);
      }
    });
    scannedInboundItems.sort((a, b) =>
      normalizeTsForCompare(b.scanTimestamp).localeCompare(normalizeTsForCompare(a.scanTimestamp))
    );

    return [...scannedInboundItems, ...otherStockItems];
  }, [inboundList, sapMasterMap, pickLists, outboundList, movementHistoryList]);

  const filteredStockList = useMemo(() => {
    const extractDateYMD = (rawTs?: string): string => {
      if (!rawTs) return "";
      const s = rawTs.trim();
      if (!s || s === "-") return "";
      const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (mIso) {
        let y = parseInt(mIso[1], 10);
        if (y > 2400) y -= 543;
        return `${y}-${String(parseInt(mIso[2], 10)).padStart(2, "0")}-${String(parseInt(mIso[3], 10)).padStart(2, "0")}`;
      }
      const mDmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
      if (mDmy) {
        let y = parseInt(mDmy[3], 10);
        if (y > 2400) y -= 543;
        return `${y}-${String(parseInt(mDmy[2], 10)).padStart(2, "0")}-${String(parseInt(mDmy[1], 10)).padStart(2, "0")}`;
      }
      return "";
    };

    return stockList.filter((item) => {
      const locStr = (item.location || "").trim();
      const isPendingLocationItem =
        item.stockStatus === "pending_location" ||
        !locStr ||
        locStr === "-" ||
        locStr === "รอระบุ" ||
        locStr.includes("รอสแกน");

      if (stockStatusFilter === "ready" && (item.stockStatus !== "ready" || isPendingLocationItem)) return false;
      if (stockStatusFilter === "preparing" && item.stockStatus !== "preparing") return false;
      if (stockStatusFilter === "pending_location" && !isPendingLocationItem) return false;

      if (stockDateFilter) {
        const itemDateYMD = extractDateYMD(item.scanTimestamp);
        if (itemDateYMD !== stockDateFilter) return false;
      }

      if (stockSearchKeyword.trim()) {
        const q = stockSearchKeyword.toLowerCase();
        const matchBatch = item.batch.toLowerCase().includes(q);
        const matchLoc =
          locStr.toLowerCase().includes(q) ||
          (isPendingLocationItem && "รอสแกน location".includes(q));
        const matchGrade = (item.grade || "").toLowerCase().includes(q);
        const matchMat = (item.materialNo || "").toLowerCase().includes(q);
        const matchDesc = (item.description || "").toLowerCase().includes(q);
        const matchOrder = (item.preparedOrderNo || "").toLowerCase().includes(q);
        const matchTransfer = (item.transferDocNo || "").toLowerCase().includes(q);
        return matchBatch || matchLoc || matchGrade || matchMat || matchDesc || matchOrder || matchTransfer;
      }

      return true;
    });
  }, [stockList, stockStatusFilter, stockDateFilter, stockSearchKeyword]);

  const stockTotalWeightKg = useMemo(() => {
    return filteredStockList.reduce((sum, item) => sum + (sanitizeWeightKg(item.weightKg, item.unrestricted) || 0), 0);
  }, [filteredStockList]);

  const stockTotalWeightTon = (stockTotalWeightKg / 1000).toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  const stockTotalPages = Math.max(1, Math.ceil(filteredStockList.length / stockPageSize));
  const validStockCurrentPage = Math.min(Math.max(1, stockCurrentPage), stockTotalPages);
  const stockStartIndex = (validStockCurrentPage - 1) * stockPageSize;
  const stockEndIndex = Math.min(stockStartIndex + stockPageSize, filteredStockList.length);

  const paginatedStockList = useMemo(() => {
    return filteredStockList.slice(stockStartIndex, stockEndIndex);
  }, [filteredStockList, stockStartIndex, stockEndIndex]);

  const handleExportStockBalanceExcel = useCallback(() => {
    if (filteredStockList.length === 0) {
      Swal.fire({
        icon: "info",
        title: isThai ? "ไม่มีข้อมูลสำหรับส่งออก" : "No Data to Export",
        text: isThai ? "ไม่พบรายการ Stock คงคลังตามเงื่อนไขปัจจุบัน" : "No stock balance items found to export.",
        confirmButtonColor: "#087eaf",
      });
      return;
    }

    const headers = [
      "ลำดับ",
      "ประตู",
      "กอง",
      "Plan",
      "Sloc",
      "BUNDLE",
      "Material",
      "Material Description",
      "Batch",
      "หนา",
      "กว้าง",
      "ยาว",
      "Grade",
      "QTY",
      "น้ำหนัก",
      "S/O",
      "Item",
      "Customer Name",
      "Text",
    ];

    const rows = filteredStockList.map((row, idx) => {
      const rawLoc = (row.location || "").trim();
      const isValidLoc =
        rawLoc !== "" &&
        rawLoc !== "-" &&
        rawLoc !== "รอระบุ" &&
        !rawLoc.includes("รอสแกน");

      const rawStorageLoc = (row.storageLocation || "").trim();
      const isValidStorageLoc =
        rawStorageLoc !== "" &&
        rawStorageLoc !== "-" &&
        rawStorageLoc !== "รอระบุ" &&
        !rawStorageLoc.includes("รอสแกน");

      let gateVal = "";
      let pileVal = "";
      if (isValidLoc) {
        if (rawLoc.includes("/")) {
          const [gPart, pPart] = rawLoc.split("/", 2);
          gateVal = (gPart || "").trim();
          pileVal = (pPart || "").trim().replace(/^O(?=[A-Z])/i, "");
        } else {
          pileVal = rawLoc;
        }
      }

      const slocVal = isValidLoc ? rawLoc : isValidStorageLoc ? rawStorageLoc : "";
      const materialVal = row.materialNo && row.materialNo !== "-" ? row.materialNo.trim() : "";
      const descVal =
        row.description &&
        row.description !== "-" &&
        !row.description.includes("รอระบบ SAP") &&
        !row.description.includes("รอข้อมูล SAP")
          ? row.description.trim()
          : "";
      const batchVal = row.batch && row.batch !== "-" ? row.batch.trim() : "";

      const rawThick = (row.certThickness && row.certThickness !== "-" ? row.certThickness : row.targetThickness || "")
        .replace(/mm/gi, "")
        .trim();
      const thickVal =
        rawThick && rawThick !== "-"
          ? !isNaN(Number(rawThick))
            ? Number(Number(rawThick).toFixed(2))
            : rawThick
          : "";

      const rawWidth = (row.width || "").replace(/mm/gi, "").trim();
      const widthVal =
        rawWidth && rawWidth !== "-"
          ? !isNaN(Number(rawWidth))
            ? Number(Number(rawWidth).toFixed(2))
            : rawWidth
          : "";

      const gradeVal = row.grade && row.grade !== "-" ? row.grade.trim() : "";
      const weightNum = sanitizeWeightKg(row.weightKg, row.unrestricted);
      const weightVal: number | string = weightNum > 0 ? weightNum : "";
      const soVal =
        row.salesDoc && row.salesDoc !== "-" && row.salesDoc !== "0"
          ? row.salesDoc.trim()
          : "";

      return [
        idx + 1,
        gateVal,
        pileVal,
        "1200",
        slocVal,
        "",
        materialVal,
        descVal,
        batchVal,
        thickVal,
        widthVal,
        "",
        gradeVal,
        "",
        weightVal,
        soVal,
        "",
        "",
        "",
      ];
    });

    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    worksheet["!cols"] = [
      { wch: 8 },
      { wch: 8 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 12 },
      { wch: 18 },
      { wch: 36 },
      { wch: 16 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 10 },
      { wch: 12 },
      { wch: 14 },
      { wch: 10 },
      { wch: 20 },
      { wch: 20 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Stock_Balance");
    const dateStr = formatLocalYMD();
    XLSX.writeFile(workbook, `Stock_Balance_${dateStr}.xlsx`);
  }, [filteredStockList, isThai]);

  // Relocate Layout States
  const [relocateBarcodeInput, setRelocateBarcodeInput] = useState<string>("");
  const [relocateBatchList, setRelocateBatchList] = useState<RelocateBatchItem[]>(
    () => initialRelocateDraft.relocateBatchList
  );
  const [destinationLayout, setDestinationLayout] = useState<string>(
    () => initialRelocateDraft.destinationLayout
  );

  useEffect(() => {
    saveProtectedDraft(
      "slit_relocate_v1",
      {
        relocateBatchList,
        destinationLayout,
      },
      { isEmpty: relocateBatchList.length === 0 }
    );
  }, [relocateBatchList, destinationLayout]);
  const [relocateDestinationLayer, setRelocateDestinationLayer] = useState<1 | 2 | null>(null);
  const [relocateCameraTarget, setRelocateCameraTarget] = useState<"batch" | "destination" | null>(null);
  const relocateInputRef = useRef<HTMLInputElement>(null);
  const destinationLayoutInputRef = useRef<HTMLInputElement>(null);
  const relocateCameraBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (relocateCameraTarget !== null) {
      setTimeout(() => {
        relocateCameraBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }, 60);
    }
  }, [relocateCameraTarget]);

  const handleDestinationLayoutChange = useCallback(
    (rawValue: string) => {
      const cleaned = rawValue.toUpperCase();
      const prevBase = stripRelocateLayerSuffix(destinationLayout);
      const nextBase = stripRelocateLayerSuffix(cleaned);
      setDestinationLayout(cleaned);

      if (!cleaned.trim()) {
        setRelocateDestinationLayer(null);
        return;
      }

      const explicitLayer = detectExplicitLocationLayer(cleaned);
      if (explicitLayer) {
        setRelocateDestinationLayer(explicitLayer);
      } else if (nextBase !== prevBase) {
        setRelocateDestinationLayer(null);
      }
    },
    [destinationLayout]
  );

  // Live Layer 1 / Layer 2 occupancy, full-basket blocking, and width overflow validation for Relocate Layout
  const relocateDestinationEval = useMemo(() => {
    return evaluateRelocateDestination({
      rawDestination: destinationLayout,
      selectedLayer: relocateDestinationLayer,
      relocateBatches: relocateBatchList.map((item) => ({
        batch: item.batch,
        widthMm:
          typeof item.widthMm === "number" && item.widthMm > 0
            ? item.widthMm
            : getBatchWidthMm(item.batch),
      })),
      inboundList,
      outboundList,
      resolveWidthMm: getBatchWidthMm,
    });
  }, [
    destinationLayout,
    relocateDestinationLayer,
    relocateBatchList,
    inboundList,
    outboundList,
    sapMasterMap,
    inboundByBatchMap,
  ]);

  // Auto-focus barcode input when in relocate_layout mode and close camera when leaving
  useEffect(() => {
    if (activeMode === "relocate_layout") {
      const timer = setTimeout(() => {
        relocateInputRef.current?.focus();
      }, 150);
      return () => clearTimeout(timer);
    } else {
      setRelocateCameraTarget(null);
    }
  }, [activeMode]);

  // Handler: Scan & Add Batch to Relocate Accumulation Table
  const handleScanRelocateBatch = (rawCode: string) => {
    const trimmed = cleanBarcode(rawCode);
    if (!trimmed) return;

    // Check if Batch exists in Movement History, Stock Balance, Inbound List, or SAP Master Data
    const matches = movementHistoryList.filter(
      (item) => item.batch.trim().toUpperCase() === trimmed
    );
    const stockMatch = stockList.find(
      (item) => item.batch.trim().toUpperCase() === trimmed
    );
    const inboundMatch = inboundList.find(
      (item) => item.batch.trim().toUpperCase() === trimmed
    );
    const sapMatch = sapMasterMap.get(trimmed);

    if (matches.length === 0 && !stockMatch && !inboundMatch && !sapMatch) {
      if (soundEnabled) playScanSound(false);
      Swal.fire({
        icon: "warning",
        title: isThai ? "ไม่พบข้อมูล Batch ในระบบ" : "Batch Not Found",
        text: isThai
          ? `ไม่พบรหัส Batch [${trimmed}] ในสต็อกคงคลังหรือประวัติการเคลื่อนไหวของระบบ`
          : `Batch [${trimmed}] was not found in Stock or Movement History.`,
        confirmButtonColor: "#087eaf",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
      setRelocateBarcodeInput("");
      relocateInputRef.current?.focus();
      return;
    }

    // Check duplicate in current accumulation table
    const isDuplicate = relocateBatchList.some(
      (item) => item.batch.trim().toUpperCase() === trimmed
    );

    if (isDuplicate) {
      if (soundEnabled) playScanSound(false);
      Swal.fire({
        icon: "info",
        title: isThai ? "รายการซ้ำในตารางสะสม" : "Duplicate Batch",
        text: isThai
          ? `รหัส Batch [${trimmed}] ถูกสแกนเพิ่มในตารางสะสมการย้ายแล้ว`
          : `Batch [${trimmed}] is already in the relocation list.`,
        confirmButtonColor: "#087eaf",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
      setRelocateBarcodeInput("");
      relocateInputRef.current?.focus();
      return;
    }

    // Reference data: Latest Movement Record or Stock Record for this Batch
    const latestRecord = matches[matches.length - 1] || inboundMatch || stockMatch;
    const currentSourceLayout =
      latestRecord?.location ||
      latestRecord?.storageLocation ||
      sapMatch?.storageLocation ||
      "-";

    const newItem: RelocateBatchItem = {
      id: `RELOC-${Date.now()}-${trimmed}`,
      batch: trimmed,
      materialName:
        latestRecord?.description ||
        sapMatch?.description ||
        "-",
      grade: latestRecord?.grade || sapMatch?.grade || "-",
      thicknessWidth: `${formatDimension2Decimals(latestRecord?.certThickness || sapMatch?.certThickness, "-")} x ${formatDimension2Decimals(
        latestRecord?.width || sapMatch?.width,
        "-"
      )}`.trim(),
      widthMm: getBatchWidthMm(trimmed, latestRecord?.width || sapMatch?.width),
      weightKg: latestRecord?.weightKg || sapMatch?.weightKg || 0,
      sourceLayout: currentSourceLayout,
      status: isThai ? "รอย้าย Layout" : "Pending Relocation",
      scannedTimestamp: new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setRelocateBatchList((prev) => [...prev, newItem]);
    setRelocateBarcodeInput("");
    if (soundEnabled) playScanSound(true);
    setNotificationToast({
      type: "success",
      message: isThai
        ? `เพิ่ม Batch [${trimmed}] (ต้นทาง ${currentSourceLayout}) เข้าตารางสะสมย้าย Layout สำเร็จ`
        : `Added Batch [${trimmed}] (From ${currentSourceLayout}) to relocation list`,
    });
    relocateInputRef.current?.focus();
  };

  const handleRemoveRelocateItem = (id: string) => {
    setRelocateBatchList((prev) => prev.filter((item) => item.id !== id));
  };

  const handleConfirmRelocation = () => {
    if (relocateBatchList.length === 0 || !destinationLayout.trim()) return;

    if (
      !relocateDestinationEval ||
      !relocateDestinationEval.canConfirm ||
      !relocateDestinationEval.selectedLayerEval
    ) {
      if (soundEnabled) playScanSound(false);
      Swal.fire({
        icon: "warning",
        title: isThai ? "ไม่สามารถย้ายเข้าตะกร้าปลายทางได้" : "Cannot Relocate to Destination",
        text: isThai
          ? relocateDestinationEval?.confirmBlockReasonTh ||
            "กรุณาเลือกชั้นที่วาง (ชั้นที่ 1 หรือ ชั้นที่ 2) และตรวจสอบความจุตะกร้าก่อนยืนยัน"
          : relocateDestinationEval?.confirmBlockReasonEn ||
            "Please select a valid stack layer and verify basket capacity before confirming.",
        confirmButtonColor: "#bb0000",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
      return;
    }

    const selectedLayerInfo = relocateDestinationEval.selectedLayerEval;
    const destLayout = selectedLayerInfo.finalLocation;
    const chosenLayer = selectedLayerInfo.layer;
    const uniqueSourceLayouts = Array.from(
      new Set(relocateBatchList.map((i) => i.sourceLayout))
    ).join(", ");
    const widthSummaryLine = selectedLayerInfo.isUnlimitedWidth
      ? isThai
        ? `รวม ${selectedLayerInfo.projectedWidthMm.toLocaleString()} มม. (ไม่จำกัดความกว้าง)`
        : `Total ${selectedLayerInfo.projectedWidthMm.toLocaleString()} mm (Unlimited)`
      : `${selectedLayerInfo.projectedWidthMm.toLocaleString()} / ${relocateDestinationEval.maxWidthMm.toLocaleString()} ${isThai ? "มม." : "mm"}`;

    Swal.fire({
      title: isThai ? "ยืนยันการย้าย Layout?" : "Confirm Layout Relocation?",
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.6;">
          <p style="margin-bottom: 8px; color: #334155; font-weight: 500;">
            ${
              isThai
                ? "คุณต้องการยืนยันการย้ายตำแหน่งจัดเก็บวัตถุดิบไปยัง Layout ปลายทางหรือไม่?"
                : "Do you want to confirm relocating these materials to the destination layout?"
            }
          </p>
          <div style="background-color: #f1f5f9; padding: 12px; border-radius: 10px; font-family: 'Noto Sans Thai', sans-serif; font-variant-numeric: tabular-nums;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "จำนวน Batch ทั้งหมด:" : "Total Batches:"}</span>
              <span style="font-weight: bold; color: #d97706;">${relocateBatchList.length} ${isThai ? "รายการ" : "items"}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "Layout ต้นทาง:" : "Source Layout(s):"}</span>
              <span style="font-weight: bold; color: #0284c7;">${uniqueSourceLayouts}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "Layout ปลายทาง:" : "Destination Layout:"}</span>
              <span style="font-weight: bold; color: #059669;">${destLayout} (${isThai ? `ชั้นที่ ${chosenLayer}` : `Layer ${chosenLayer}`})</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: #64748b;">${isThai ? "ความกว้างรวมหลังย้าย:" : "Projected Width:"}</span>
              <span style="font-weight: bold; color: #0f172a;">${widthSummaryLine}</span>
            </div>
          </div>
        </div>
      `,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#087eaf",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ยืนยันย้าย Layout" : "Confirm Relocate",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    }).then((result) => {
      if (result.isConfirmed) {
        const timestamp = `${formatLocalYMD()} ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;

        const relocatedRecordsForCloud: SlitBarcodeRecord[] = [];
        setInboundList((prevInbound) => {
          let updated = [...prevInbound];
          relocateBatchList.forEach((relocItem) => {
            const existsIdx = updated.findIndex((r) => r.batch.toUpperCase() === relocItem.batch.toUpperCase());
            const sourceLoc = relocItem.sourceLayout || (existsIdx !== -1 ? updated[existsIdx].location : "");
            if (existsIdx !== -1) {
              const prevLoc = sourceLoc || updated[existsIdx].location;
              const updatedRecord: SlitBarcodeRecord = {
                ...updated[existsIdx],
                previousLocation: prevLoc,
                location: destLayout,
                storageLocation: destLayout,
                scanTimestamp: timestamp,
                scannedBy: currentActorName,
                conditionText: `ย้าย Layout จาก ${relocItem.sourceLayout} ➔ ${destLayout}`,
              };
              updated[existsIdx] = updatedRecord;
              relocatedRecordsForCloud.push(updatedRecord);
            } else {
              const record = generateRecordFromBatch(relocItem.batch, "inbound", destLayout, "SM01", sapMasterMap, currentActorName);
              record.previousLocation = sourceLoc;
              record.conditionText = `ย้าย Layout จาก ${relocItem.sourceLayout} ➔ ${destLayout}`;
              updated.unshift(record);
              relocatedRecordsForCloud.push(record);
            }
          });
          if (relocatedRecordsForCloud.length > 0) {
            batchSaveInboundToCloud(relocatedRecordsForCloud).catch(console.error);
          }
          return updated;
        });

        if (isValidWarehouseBasketLocation(destLayout)) {
          const { bId, rId, basketId } = parseWarehouseBasketLocation(destLayout);
          ensureBasketInMasterLayout(bId, rId, basketId);
        }

        relocateBatchList.forEach((relocItem) => {
          removeCoilByBatch(relocItem.batch);
        });

        relocateBatchList.forEach((relocItem) => {
          onLogTransaction?.(
            `Relocated Batch ${relocItem.batch} from ${relocItem.sourceLayout} to ${destLayout}`,
            relocItem.batch,
            "Completed"
          );
        });

        if (soundEnabled) playScanSound(true);

        Swal.fire({
          icon: "success",
          title: isThai ? "ย้าย Layout สำเร็จ!" : "Relocated Successfully!",
          text: isThai
            ? `บันทึกการย้าย Batch จำนวน ${relocateBatchList.length} รายการ ไปยัง Layout [${destLayout}] เรียบร้อยแล้ว`
            : `Successfully relocated ${relocateBatchList.length} batch(es) to layout [${destLayout}].`,
          confirmButtonColor: "#087eaf",
          confirmButtonText: isThai ? "ตกลง" : "OK",
        });

        setRelocateBatchList([]);
        setDestinationLayout("");
        setRelocateDestinationLayer(null);
        setRelocateBarcodeInput("");
      }
    });
  };

  // Return to Warehouse (คืนคลัง) States & Handlers
  const [returnSearchKeyword, setReturnSearchKeyword] = useState<string>("");
  const [returnMachineFilter, setReturnMachineFilter] = useState<string>("all");
  const [returnOrderFilter, setReturnOrderFilter] = useState<string>("all");
  const [returnBarcodeInput, setReturnBarcodeInput] = useState<string>("");
  const [returnSelectedBatchIds, setReturnSelectedBatchIds] = useState<string[]>([]);
  const [customReturnLocations, setCustomReturnLocations] = useState<Record<string, string>>({});
  const [bulkReturnLocation, setBulkReturnLocation] = useState<string>("");
  const [returnPageSize, setReturnPageSize] = useState<number>(10);
  const [returnCurrentPage, setReturnCurrentPage] = useState<number>(1);
  const [isReturnCameraActive, setIsReturnCameraActive] = useState<boolean>(false);
  const returnBarcodeInputRef = useRef<HTMLInputElement>(null);

  const [deletedReturnBatchIds, setDeletedReturnBatchIds] = useState<string[]>([]);

  // Auto-focus barcode input when in return_warehouse mode and close camera when leaving
  useEffect(() => {
    if (activeMode === "return_warehouse") {
      const timer = setTimeout(() => {
        returnBarcodeInputRef.current?.focus();
      }, 150);
      return () => clearTimeout(timer);
    } else {
      setIsReturnCameraActive(false);
    }
  }, [activeMode]);

  // Helper to determine if an item has been scanned and received by staff at "จ่ายหน้าเครื่อง"
  const isItemMachineIssued = useCallback(
    (item: PickListItem, orderNo?: string): boolean => {
      if (Boolean(item.machineIssued)) return true;
      if (!item.batch) return false;
      const bKey = item.batch.trim().toUpperCase();
      if (outboundIssuedBatchSet.has(bKey)) return true;
      if (orderNo && outboundIssuedBatchSet.has(`${bKey}::${orderNo}`)) return true;
      return false;
    },
    [outboundIssuedBatchSet]
  );

  // Aggregate returnable batches currently at machines (Only display when staff at จ่ายหน้าเครื่อง has scanned)
  const returnableBatches = useMemo<ReturnItemRow[]>(() => {
    const map = new Map<string, ReturnItemRow>();

    // 1. Physically staged coils on machine racks (Placed during จ่ายหน้าเครื่อง)
    const stagedCoils = getAllStagedCoilsWithMachineInfo();
    const stagedCoilBatchSet = new Set(stagedCoils.map((sc) => sc.coil.batch.trim().toUpperCase()));

    // Pre-index returned inbound records, outbound machine-scanned records, and pick list machine-issued items in O(N)
    const returnedInboundTimestampMap = new Map<string, number>();
    let hasAnyReturnedInbound = false;
    inboundList.forEach((ib) => {
      if (ib.batch && ib.conditionText && ib.conditionText.includes("คืนคลัง")) {
        hasAnyReturnedInbound = true;
        const bKey = ib.batch.trim().toUpperCase();
        const ts = new Date(ib.scanTimestamp).getTime();
        const prev = returnedInboundTimestampMap.get(bKey);
        if (prev === undefined || (!isNaN(ts) && ts > prev)) {
          returnedInboundTimestampMap.set(bKey, isNaN(ts) ? 0 : ts);
        }
      }
    });

    const outboundOrderByBatchMap = new Map<string, string>();
    const outboundMachineScannedSet = new Set<string>();
    outboundList.forEach((ob) => {
      if (!ob.batch) return;
      const bKey = ob.batch.trim().toUpperCase();
      if (ob.orderNo && !outboundOrderByBatchMap.has(bKey)) {
        outboundOrderByBatchMap.set(bKey, ob.orderNo);
      }
      if (ob.conditionText && ob.conditionText.includes("รับงานหน้าเครื่อง")) {
        outboundMachineScannedSet.add(bKey);
      }
    });

    const pickListMachineIssuedSet = new Set<string>();
    pickLists.forEach((pl) => {
      (pl.items || []).forEach((item) => {
        if (item.batch && item.machineIssued) {
          pickListMachineIssuedSet.add(item.batch.trim().toUpperCase());
        }
      });
    });

    stagedCoils.forEach((sc) => {
      const bKey = sc.coil.batch.trim().toUpperCase();
      if (!bKey) return;

      if (hasAnyReturnedInbound && returnedInboundTimestampMap.has(bKey)) {
        const retTs = returnedInboundTimestampMap.get(bKey)!;
        const stagedTs = new Date(sc.coil.stagedAt || 0).getTime();
        if (retTs >= (isNaN(stagedTs) ? 0 : stagedTs)) return;
      }

      const matchedSap = sapMasterMap.get(bKey);
      // Default to cart name (e.g. "01 TM 01") or machine code (e.g. "TM 01")
      const defaultLoc = (sc.rackNameTh && sc.rackNameTh !== "-")
        ? sc.rackNameTh
        : (sc.machineCode || sc.machineId);

      const orderNo =
        pickListOrderByBatchMap.get(bKey) ||
        outboundOrderByBatchMap.get(bKey) ||
        "-";

      map.set(bKey, {
        id: `STAGED-${sc.machineId}-${bKey}`,
        batch: bKey,
        machineId: sc.machineId,
        machineCode: sc.machineCode,
        orderNo,
        rackNameTh: sc.rackNameTh,
        rackId: sc.rackId,
        weightKg: sc.coil.weightKg || 0,
        grade: sc.coil.grade || "-",
        spec: sc.coil.spec || (sc.coil.thicknessMm || sc.coil.widthMm ? `${sc.coil.thicknessMm || 0} x ${sc.coil.widthMm || 0}mm` : "-"),
        dispatchedAt: sc.coil.stagedAt || "-",
        defaultLocation: defaultLoc,
        returnLocation: customReturnLocations[bKey] || defaultLoc,
        description: matchedSap?.description || "",
        hasSapData: Boolean(matchedSap),
      });
    });

    // 2. Pick Lists items: แสดงเฉพาะรายการที่พนักงานจ่ายหน้าเครื่องสแกนรับเข้าเครื่องแล้วเท่านั้น
    pickLists.forEach((pl) => {
      (pl.items || []).forEach((item) => {
        if (!item.batch) return;
        const bKey = item.batch.trim().toUpperCase();

        const isIssuedAtMachine =
          Boolean(item.machineIssued) ||
          stagedCoilBatchSet.has(bKey) ||
          outboundMachineScannedSet.has(bKey);

        // เงื่อนไขหลัก: แสดงก็ต่อเมื่อพนักงานจ่ายหน้าเครื่องสแกนแล้วเท่านั้น
        if (!isIssuedAtMachine) return;

        if (map.has(bKey)) {
          const existing = map.get(bKey)!;
          if (existing.orderNo === "-") existing.orderNo = pl.orderNo;
          return;
        }

        if (hasAnyReturnedInbound && returnedInboundTimestampMap.has(bKey)) {
          return;
        }

        const matchedSap = sapMasterMap.get(bKey);
        const mId = pl.machineId || "TM01";
        const mCode = mId.startsWith("TM") ? `TM ${mId.replace("TM", "")}` : mId;
        const defaultLoc = mCode;

        map.set(bKey, {
          id: `PL-${bKey}`,
          batch: bKey,
          machineId: mId,
          machineCode: mCode,
          orderNo: pl.orderNo,
          rackNameTh: "-",
          weightKg: item.reqQty || 0,
          grade: "-",
          spec: item.description || "-",
          dispatchedAt: item.machineIssuedAt || item.scannedAt || pl.createdAt || "-",
          defaultLocation: defaultLoc,
          returnLocation: customReturnLocations[bKey] || defaultLoc,
          description: item.description,
          hasSapData: Boolean(matchedSap),
        });
      });
    });

    // 3. Outbound list records: เฉพาะรายการที่ได้รับการสแกนจ่ายหน้าเครื่องแล้วเท่านั้น
    outboundList.forEach((ob) => {
      const bKey = ob.batch.trim().toUpperCase();
      if (!bKey) return;
      if (map.has(bKey)) {
        const item = map.get(bKey)!;
        if (item.orderNo === "-" && ob.orderNo) {
          item.orderNo = ob.orderNo;
        }
        return;
      }

      // ต้องได้รับการยืนยันว่าพนักงานจ่ายหน้าเครื่องสแกนแล้วเท่านั้น
      const isMachineScanned =
        outboundMachineScannedSet.has(bKey) ||
        stagedCoilBatchSet.has(bKey) ||
        pickListMachineIssuedSet.has(bKey);

      if (!isMachineScanned) {
        return;
      }

      if (hasAnyReturnedInbound && returnedInboundTimestampMap.has(bKey)) {
        const retTs = returnedInboundTimestampMap.get(bKey)!;
        const obTs = new Date(ob.scanTimestamp).getTime();
        if (retTs >= (isNaN(obTs) ? 0 : obTs)) return;
      }

      const matchedSap = sapMasterMap.get(bKey);
      const mId = ob.machine || "TM01";
      const mCode = mId.startsWith("TM") ? `TM ${mId.replace("TM", "")}` : mId;
      const defaultLoc = mCode;

      map.set(bKey, {
        id: `OB-${bKey}`,
        batch: bKey,
        machineId: mId,
        machineCode: mCode,
        orderNo: ob.orderNo || "-",
        rackNameTh: "-",
        weightKg: ob.weightKg || 0,
        grade: ob.grade || "-",
        spec: `${formatDimension2Decimals(ob.certThickness, "-")} x ${formatDimension2Decimals(ob.width, "-")}`,
        dispatchedAt: ob.scanTimestamp || "-",
        defaultLocation: defaultLoc,
        returnLocation: customReturnLocations[bKey] || defaultLoc,
        description: ob.description || matchedSap?.description,
        hasSapData: Boolean(matchedSap),
      });
    });

    const result = Array.from(map.values());
    if (deletedReturnBatchIds.length === 0) return result;
    const deletedSet = new Set(deletedReturnBatchIds.map((b) => b.trim().toUpperCase()));
    return result.filter((item) => !deletedSet.has(item.batch.trim().toUpperCase()));
  }, [outboundList, inboundList, pickLists, pickListOrderByBatchMap, sapMasterMap, machineStagingVersion, customReturnLocations, deletedReturnBatchIds]);

  // Filtered returnable batches
  const filteredReturnBatches = useMemo(() => {
    return returnableBatches.filter((item) => {
      if (returnMachineFilter !== "all" && item.machineId.toUpperCase() !== returnMachineFilter.toUpperCase()) {
        return false;
      }
      if (returnOrderFilter !== "all" && item.orderNo !== returnOrderFilter) {
        return false;
      }
      if (returnSearchKeyword.trim()) {
        const q = returnSearchKeyword.toLowerCase();
        const matchBatch = item.batch.toLowerCase().includes(q);
        const matchOrder = item.orderNo.toLowerCase().includes(q);
        const matchMachine = item.machineCode.toLowerCase().includes(q) || item.machineId.toLowerCase().includes(q);
        const matchGrade = item.grade.toLowerCase().includes(q);
        const matchSpec = item.spec.toLowerCase().includes(q);
        return matchBatch || matchOrder || matchMachine || matchGrade || matchSpec;
      }
      return true;
    });
  }, [returnableBatches, returnMachineFilter, returnOrderFilter, returnSearchKeyword]);

  const returnableMachineIds = useMemo(() => {
    return Array.from(new Set(returnableBatches.map((i) => i.machineId))).sort();
  }, [returnableBatches]);

  const returnableOrderNos = useMemo(() => {
    return Array.from(new Set(returnableBatches.map((i) => i.orderNo))).filter((o) => o !== "-").sort();
  }, [returnableBatches]);

  // Selected batches list & calculations
  const selectedReturnItems = useMemo(() => {
    return returnableBatches.filter((b) => returnSelectedBatchIds.includes(b.batch));
  }, [returnableBatches, returnSelectedBatchIds]);

  const selectedReturnWeightKg = useMemo(() => {
    return selectedReturnItems.reduce((sum, item) => sum + item.weightKg, 0);
  }, [selectedReturnItems]);

  const selectedReturnWeightTon = (selectedReturnWeightKg / 1000).toFixed(3);

  // Pagination for Return to Warehouse Table
  const returnTotalPages = Math.max(1, Math.ceil(filteredReturnBatches.length / returnPageSize));
  const validReturnCurrentPage = Math.min(Math.max(1, returnCurrentPage), returnTotalPages);
  const returnStartIndex = (validReturnCurrentPage - 1) * returnPageSize;
  const returnEndIndex = Math.min(returnStartIndex + returnPageSize, filteredReturnBatches.length);
  const paginatedReturnBatches = useMemo(() => {
    return filteredReturnBatches.slice(returnStartIndex, returnEndIndex);
  }, [filteredReturnBatches, returnStartIndex, returnEndIndex]);

  // Handler: Scan Batch Barcode to quick-select
  const handleScanReturnBatchBarcode = (code: string) => {
    const trimmed = cleanBarcode(code);
    if (!trimmed) return;

    const matched = returnableBatches.find((b) => b.batch.toUpperCase() === trimmed);
    if (!matched) {
      if (soundEnabled) playScanSound(false);
      const isPendingMachineDispense = pickLists.some((pl) =>
        (pl.items || []).some(
          (i) => i.batch?.trim().toUpperCase() === trimmed && !isItemMachineIssued(i)
        )
      );

      Swal.fire({
        icon: "warning",
        title: isPendingMachineDispense
          ? (isThai ? "รายการยังไม่ผ่านการจ่ายหน้าเครื่อง" : "Machine Dispense Pending")
          : (isThai ? "ไม่พบข้อมูล Batch ที่หน้าเครื่อง" : "Batch Not Found at Machine"),
        text: isPendingMachineDispense
          ? (isThai
              ? `Batch [${trimmed}] ยังอยู่ในขั้นตอนรอ Operator สแกนรับงานที่หน้า 'จ่ายหน้าเครื่อง' (ต้องทำการจ่ายหน้าเครื่องให้สำเร็จก่อนจึงจะสามารถทำเรื่องคืนคลังได้)`
              : `Batch [${trimmed}] has not completed machine dispense yet.`)
          : (isThai
              ? `ไม่พบรหัส Batch [${trimmed}] ในรายการที่จ่ายหน้าเครื่องแล้ว หรืออาจถูกคืนคลังไปแล้ว`
              : `Batch [${trimmed}] was not found among dispatched batches.`),
        confirmButtonColor: "#ea580c",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
      setReturnBarcodeInput("");
      returnBarcodeInputRef.current?.focus();
      return;
    }

    const alreadySelected = returnSelectedBatchIds.includes(matched.batch);
    if (alreadySelected) {
      if (soundEnabled) playScanSound(true);
      setNotificationToast({
        type: "info",
        message: isThai
          ? `Batch [${matched.batch}] ถูกสแกนเลือกไว้แล้ว`
          : `Batch [${matched.batch}] is already scanned`,
      });
      setReturnBarcodeInput("");
      returnBarcodeInputRef.current?.focus();
      return;
    }

    setReturnSelectedBatchIds((prev) =>
      prev.includes(matched.batch) ? prev : [...prev, matched.batch]
    );

    if (soundEnabled) playScanSound(true);
    setNotificationToast({
      type: "success",
      message: isThai
        ? `สแกนเลือกคืนคลัง Batch [${matched.batch}] (เครื่อง ${matched.machineCode}, ใบสั่ง #${matched.orderNo}) สำเร็จ`
        : `Scanned Batch [${matched.batch}] (${matched.machineCode}) for return`,
    });
    setReturnBarcodeInput("");
    returnBarcodeInputRef.current?.focus();
  };

  const handleRemoveScannedReturnBatch = (batch: string) => {
    setReturnSelectedBatchIds((prev) => prev.filter((b) => b !== batch));
  };

  const handleClearScannedReturnBatches = () => {
    setReturnSelectedBatchIds([]);
  };

  const handleSetReturnLocationForBatch = (batch: string, loc: string) => {
    setCustomReturnLocations((prev) => ({
      ...prev,
      [batch]: loc.toUpperCase(),
    }));
  };

  const handleApplyBulkLocation = () => {
    if (!bulkReturnLocation.trim()) return;
    const loc = bulkReturnLocation.trim().toUpperCase();
    setCustomReturnLocations((prev) => {
      const updated = { ...prev };
      returnSelectedBatchIds.forEach((b) => {
        updated[b] = loc;
      });
      return updated;
    });
    setNotificationToast({
      type: "success",
      message: isThai
        ? `กำหนดตำแหน่งรับคืนเป็น [${loc}] ให้กับ ${returnSelectedBatchIds.length} รายการที่สแกนเรียบร้อย`
        : `Applied return location [${loc}] to ${returnSelectedBatchIds.length} scanned items`,
    });
  };

  // Handler: Execute Return to Warehouse (Scan-only batches)
  const handleExecuteReturnToWarehouse = () => {
    const itemsToReturn = returnableBatches.filter((b) =>
      returnSelectedBatchIds.includes(b.batch)
    );

    if (itemsToReturn.length === 0) {
      if (soundEnabled) playScanSound(false);
      Swal.fire({
        icon: "warning",
        title: isThai ? "ยังไม่ได้สแกนรายการคืนคลัง" : "No Batches Scanned",
        text: isThai
          ? "กรุณาสแกนบาร์โค้ด Batch อย่างน้อย 1 รายการเพื่อทำเรื่องคืนคลัง"
          : "Please scan at least 1 batch barcode to return.",
        confirmButtonColor: "#ea580c",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
      return;
    }

    const machineList = Array.from(new Set(itemsToReturn.map((i) => i.machineCode || i.machineId))).join(", ");
    const orderList = Array.from(new Set(itemsToReturn.map((i) => i.orderNo))).filter((o) => o !== "-").join(", ");
    const totalWeight = itemsToReturn.reduce((sum, i) => sum + i.weightKg, 0);

    Swal.fire({
      title: isThai ? "ยืนยันการรับคืนคลัง?" : "Confirm Return to Warehouse?",
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.6;">
          <p style="margin-bottom: 8px; color: #334155; font-weight: 500;">
            ${isThai ? "คุณต้องการยืนยันการรับคืนเหล็กสลิตจากหน้าเครื่องกลับเข้าคลังสินค้าใช่หรือไม่?" : "Do you want to confirm returning these materials to warehouse stock?"}
          </p>
          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px; font-family: 'Noto Sans Thai', sans-serif; font-variant-numeric: tabular-nums;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "จำนวนที่คืน:" : "Items to Return:"}</span>
              <span style="font-weight: bold; color: #ea580c;">${itemsToReturn.length} ${isThai ? "แถบ (Batches)" : "Batches"}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "น้ำหนักรวม:" : "Total Weight:"}</span>
              <span style="font-weight: bold; color: #059669;">${totalWeight.toLocaleString()} kg (${(totalWeight / 1000).toFixed(3)} ตัน)</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "เครื่องจักรต้นทาง:" : "Origin Machine(s):"}</span>
              <span style="font-weight: bold; color: #0284c7;">${machineList}</span>
            </div>
            ${orderList ? `
            <div style="display: flex; justify-content: space-between;">
              <span style="color: #64748b;">${isThai ? "อ้างอิงใบสั่งเบิก:" : "Order Reference(s):"}</span>
              <span style="font-weight: bold; color: #d97706;">#${orderList}</span>
            </div>` : ""}
          </div>
        </div>
      `,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#ea580c",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ยืนยันรับคืนคลัง" : "Confirm Return",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    }).then((result) => {
      if (!result.isConfirmed) return;

      const nowStr = new Date().toLocaleString(isThai ? "th-TH" : "en-GB");
      const returnedBatchesSet = new Set(itemsToReturn.map((i) => i.batch));

      // 1. Remove coils from machine staging racks in localStorage
      itemsToReturn.forEach((item) => {
        removeCoilByBatch(item.batch, item.machineId);
      });

      // 2. Add or update inboundList records so they enter Stock Balance as ready ("พร้อมใช้งาน") and appear in Movement History
      const newInboundRecords: SlitBarcodeRecord[] = itemsToReturn.map((item) => {
        const defaultRackOrMachine = (item.rackNameTh && item.rackNameTh !== "-") ? item.rackNameTh : (item.machineCode || item.machineId);
        const destLocation = customReturnLocations[item.batch] || item.defaultLocation || defaultRackOrMachine;
        const matchedSap = sapMasterMap.get(item.batch);
        return {
          id: `RETURN-${Date.now()}-${item.batch}`,
          mode: "inbound",
          scanTimestamp: nowStr,
          batch: item.batch,
          orderNo: item.orderNo !== "-" ? item.orderNo : undefined,
          location: destLocation,
          storageLocation: destLocation,
          machine: item.machineId,
          hasSapData: Boolean(matchedSap),
          certThickness: matchedSap?.certThickness || item.spec.split("x")[0]?.trim() || "-",
          width: matchedSap?.width || item.spec.split("x")[1]?.trim() || "-",
          weightKg: item.weightKg,
          unrestricted: `${item.weightKg.toLocaleString()} kg`,
          grade: item.grade || matchedSap?.grade || "-",
          manufacturer: matchedSap?.manufacturer || "-",
          description: item.description || matchedSap?.description || "",
          conditionText: `คืนคลังจาก ${item.machineCode || item.machineId}${item.rackNameTh && item.rackNameTh !== "-" ? ` (${item.rackNameTh})` : ""}`,
          scannedBy: currentActorName,
        };
      });

      newInboundRecords.forEach((rec) => {
        if (rec.location && isValidWarehouseBasketLocation(rec.location)) {
          const { bId, rId, basketId } = parseWarehouseBasketLocation(rec.location);
          ensureBasketInMasterLayout(bId, rId, basketId);
        }
      });

      setInboundList((prev) => {
        const filteredPrev = prev.filter((r) => !returnedBatchesSet.has(r.batch.trim().toUpperCase()));
        return [...newInboundRecords, ...filteredPrev];
      });
      deleteInboundByBatchesFromCloud(Array.from(returnedBatchesSet))
        .then(() => batchSaveInboundToCloud(newInboundRecords))
        .catch(console.error);

      // 3. Remove returned items from outboundList so remaining items stay with the machine
      setOutboundList((prev) => prev.filter((o) => !returnedBatchesSet.has(o.batch.trim().toUpperCase())));
      deleteOutboundByOrderOrBatchesFromCloud("", Array.from(returnedBatchesSet)).catch(console.error);

      // 4. Update pickLists: mark items in the order as returned (remaining batches untouched)
      const updatedOrdersForCloud: PickListOrder[] = [];
      setPickLists((prev) => {
        const next = prev.map((ord) => {
          const hasMatch = ord.items.some((i) => returnedBatchesSet.has(i.batch?.trim().toUpperCase()));
          if (!hasMatch) return ord;
          const updatedOrd: PickListOrder = {
            ...ord,
            items: ord.items.map((i) => {
              if (returnedBatchesSet.has(i.batch?.trim().toUpperCase())) {
                const { machineIssuedAt, machineIssuedBy, scannedAt, scannedBy, confirmedBy, confirmedAt, ...restItem } = i;
                return {
                  ...restItem,
                  status: "pending" as const,
                  machineIssued: false,
                };
              }
              return i;
            }),
          };
          updatedOrdersForCloud.push(updatedOrd);
          return updatedOrd;
        });
        if (updatedOrdersForCloud.length > 0) {
          batchSavePickListsToCloud(updatedOrdersForCloud).catch(console.error);
        }
        return next;
      });

      // 5. Clear selections
      setReturnSelectedBatchIds([]);
      if (soundEnabled) playScanSound(true);

      // 6. Log transactions
      itemsToReturn.forEach((item) => {
        onLogTransaction?.(
          `คืนคลังจาก ${item.machineId} (Batch ${item.batch}, ใบสั่ง #${item.orderNo})`,
          item.batch,
          "Completed"
        );
      });

      // 7. Show success SweetAlert
      Swal.fire({
        icon: "success",
        title: isThai ? "รับคืนคลังสำเร็จ" : "Return Successful",
        html: `
          <div style="font-size: 13px; text-align: left; line-height: 1.6;">
            <p style="color: #059669; font-weight: bold; margin-bottom: 6px;">
              ${isThai ? `รับคืนเหล็กสลิตจำนวน ${itemsToReturn.length} แถบ เรียบร้อยแล้ว` : `Successfully returned ${itemsToReturn.length} batches.`}
            </p>
            <ul style="margin: 0; padding-left: 18px; color: #475569;">
              <li>${isThai ? `สถานะอัปเดตเป็น: "คืนคลังจาก ${machineList}"` : `Status updated to "Return from ${machineList}"`}</li>
              <li>${isThai ? "ข้อมูลวิ่งเข้าหน้า [สต็อกคงคลัง] พร้อมใช้งานแล้ว" : "Available in Stock Balance"}</li>
              <li>${isThai ? "บันทึกลงใน [ประวัติการเคลื่อนไหว] เรียบร้อย" : "Recorded in Movement History"}</li>
              <li>${isThai ? "รายการที่เหลือยังคงอยู่ที่เครื่องจักรตามเดิม" : "Remaining items remain at machine"}</li>
            </ul>
          </div>
        `,
        confirmButtonColor: "#087eaf",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
    });
  };

  // Handler: Clear All Return Data
  const handleClearAllReturnData = () => {
    Swal.fire({
      title: isThai ? "ยืนยันล้างข้อมูลคืนคลังทั้งหมด?" : "Confirm Reset All Return Data?",
      text: isThai ? "ต้องการล้างรายการวัตถุดิบทั้งหมดที่ค้างอยู่หน้าเครื่องจักรในตารางคืนคลังใช่หรือไม่?" : "Do you want to clear all returnable items at machines?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ยืนยันล้างข้อมูล" : "Confirm Clear",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    }).then((result) => {
      if (!result.isConfirmed) return;
      resetAllMachineStagingToEmpty();
      setPickLists((prev) => {
        const next = prev.map((ord) => ({
          ...ord,
          status: "pending" as const,
          items: (ord.items || []).map((i) => {
            const { machineIssuedAt, scannedAt, ...restItem } = i;
            return {
              ...restItem,
              machineIssued: false,
              status: "pending" as const,
            };
          }),
        }));
        if (next.length > 0) {
          batchSavePickListsToCloud(next).catch(console.error);
        }
        return next;
      });
      setOutboundList((prev) => {
        const toDeleteIds = prev
          .filter((o) => Boolean(o.conditionText && o.conditionText.includes("รับงานหน้าเครื่อง")))
          .map((o) => o.id);
        toDeleteIds.forEach((id) => {
          deleteRecordFromCloud("slit_outbound", id).catch(console.error);
        });
        return prev.filter((o) => !(o.conditionText && o.conditionText.includes("รับงานหน้าเครื่อง")));
      });
      setReturnSelectedBatchIds([]);
      setDeletedReturnBatchIds([]);
      setCustomReturnLocations({});
      if (soundEnabled) playScanSound(true);
      Swal.fire({
        icon: "success",
        title: isThai ? "ล้างข้อมูลคืนคลังเรียบร้อย" : "Return Data Cleared",
        text: isThai ? "ไม่มีรายการวัตถุดิบค้างในตารางคืนคลังแล้ว" : "All returnable items have been cleared.",
        timer: 1600,
        showConfirmButton: false,
        toast: true,
        position: "top-end",
      });
    });
  };

  // Handler: Delete Single Returnable Item
  const handleDeleteReturnableItem = (row: ReturnItemRow) => {
    Swal.fire({
      title: isThai ? "ยืนยันการลบรายการคืนคลัง?" : "Confirm Delete Return Item?",
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.6;">
          <p style="margin-bottom: 8px; color: #334155; font-weight: 500;">
            ${isThai ? "คุณต้องการลบรายการเหล็กสลิตนี้ออกจากตารางคืนคลังใช่หรือไม่?" : "Are you sure you want to delete this batch from the return warehouse table?"}
          </p>
          <div style="background-color: #fef2f2; border: 1px solid #fecaca; padding: 10px; border-radius: 8px; font-family: 'Noto Sans Thai', sans-serif; font-variant-numeric: tabular-nums;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">Batch:</span>
              <span style="font-weight: bold; color: #dc2626;">${row.batch}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "เครื่องจักร:" : "Machine:"}</span>
              <span style="font-weight: bold; color: #0284c7;">${row.machineCode}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="color: #64748b;">${isThai ? "ใบสั่งเบิก:" : "Order:"}</span>
              <span style="font-weight: bold; color: #d97706;">${row.orderNo !== "-" ? `#${row.orderNo}` : "-"}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="color: #64748b;">${isThai ? "น้ำหนัก:" : "Weight:"}</span>
              <span style="font-weight: bold; color: #059669;">${row.weightKg.toLocaleString()} kg</span>
            </div>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ยืนยันการลบ" : "Confirm Delete",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    }).then((result) => {
      if (!result.isConfirmed) return;

      const bKey = row.batch.trim().toUpperCase();

      // Mark batch as deleted from Return Warehouse
      setDeletedReturnBatchIds((prev) => Array.from(new Set([...prev, bKey])));

      // Deselect batch if selected
      setReturnSelectedBatchIds((prev) => prev.filter((b) => b !== bKey));

      // Remove from physical machine staging rack if present
      removeCoilByBatch(row.batch, row.machineId);

      // Unmark machineIssued from pick lists if item matches and sync to Cloud
      const updatedOrders: PickListOrder[] = [];
      setPickLists((prev) => {
        const next = prev.map((ord) => {
          let changed = false;
          const nextItems = (ord.items || []).map((i) => {
            if (i.batch && i.batch.trim().toUpperCase() === bKey) {
              changed = true;
              const { machineIssuedAt, ...restItem } = i;
              return { ...restItem, machineIssued: false };
            }
            return i;
          });
          if (changed) {
            const updatedOrd = { ...ord, items: nextItems };
            updatedOrders.push(updatedOrd);
            return updatedOrd;
          }
          return ord;
        });
        if (updatedOrders.length > 0) {
          batchSavePickListsToCloud(updatedOrders).catch(console.error);
        }
        return next;
      });

      // Filter out from machine-scanned outbound records and delete from Cloud
      setOutboundList((prev) => {
        prev.forEach((ob) => {
          if (ob.batch.trim().toUpperCase() === bKey && ob.conditionText?.includes("รับงานหน้าเครื่อง")) {
            deleteRecordFromCloud("slit_outbound", ob.id).catch(console.error);
          }
        });
        return prev.filter(
          (ob) => !(ob.batch.trim().toUpperCase() === bKey && ob.conditionText?.includes("รับงานหน้าเครื่อง"))
        );
      });

      if (soundEnabled) playScanSound(true);

      setNotificationToast({
        type: "success",
        message: isThai
          ? `ลบรายการ Batch [${row.batch}] จากตารางคืนคลังเรียบร้อยแล้ว`
          : `Deleted Batch [${row.batch}] from return warehouse list`,
      });

      onLogTransaction?.(
        `Deleted Return Warehouse Item: Batch ${row.batch} (Machine ${row.machineCode})`,
        row.batch,
        "Completed"
      );
    });
  };

  // Handler: Delete Selected Returnable Items
  const handleDeleteSelectedReturnItems = () => {
    if (returnSelectedBatchIds.length === 0) {
      if (soundEnabled) playScanSound(false);
      Swal.fire({
        icon: "warning",
        title: isThai ? "ยังไม่ได้เลือกรายการ" : "No Items Selected",
        text: isThai ? "กรุณาเลือกรายการที่ต้องการลบในตาราง" : "Please select items to delete.",
        confirmButtonColor: "#ef4444",
        confirmButtonText: isThai ? "ตกลง" : "OK",
      });
      return;
    }

    const count = returnSelectedBatchIds.length;

    Swal.fire({
      title: isThai ? "ยืนยันการลบรายการที่เลือก?" : "Confirm Delete Selected Items?",
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.6;">
          <p style="margin-bottom: 8px; color: #334155;">
            ${isThai
              ? `คุณต้องการลบรายการเหล็กสลิตที่เลือกจำนวน <strong style="color: #ef4444;">${count} รายการ</strong> ออกจากตารางคืนคลังใช่หรือไม่?`
              : `Are you sure you want to delete ${count} selected items from the return warehouse list?`}
          </p>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? `ยืนยันการลบ (${count} รายการ)` : `Confirm Delete (${count})`,
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    }).then((result) => {
      if (!result.isConfirmed) return;

      const bKeys = returnSelectedBatchIds.map((b) => b.trim().toUpperCase());
      const bSet = new Set(bKeys);

      setDeletedReturnBatchIds((prev) => Array.from(new Set([...prev, ...bKeys])));

      // Remove from physical machine staging racks
      returnSelectedBatchIds.forEach((b) => {
        const item = returnableBatches.find((rb) => rb.batch === b);
        removeCoilByBatch(b, item?.machineId);
      });

      // Unmark machineIssued in pickLists and sync to Cloud
      const updatedOrders: PickListOrder[] = [];
      setPickLists((prev) => {
        const next = prev.map((ord) => {
          let changed = false;
          const nextItems = (ord.items || []).map((i) => {
            if (i.batch && bSet.has(i.batch.trim().toUpperCase())) {
              changed = true;
              const { machineIssuedAt, ...restItem } = i;
              return { ...restItem, machineIssued: false };
            }
            return i;
          });
          if (changed) {
            const updatedOrd = { ...ord, items: nextItems };
            updatedOrders.push(updatedOrd);
            return updatedOrd;
          }
          return ord;
        });
        if (updatedOrders.length > 0) {
          batchSavePickListsToCloud(updatedOrders).catch(console.error);
        }
        return next;
      });

      // Filter out from machine-scanned outbound records and delete from Cloud
      setOutboundList((prev) => {
        prev.forEach((ob) => {
          if (bSet.has(ob.batch.trim().toUpperCase()) && ob.conditionText?.includes("รับงานหน้าเครื่อง")) {
            deleteRecordFromCloud("slit_outbound", ob.id).catch(console.error);
          }
        });
        return prev.filter(
          (ob) => !(bSet.has(ob.batch.trim().toUpperCase()) && ob.conditionText?.includes("รับงานหน้าเครื่อง"))
        );
      });

      setReturnSelectedBatchIds([]);

      if (soundEnabled) playScanSound(true);

      setNotificationToast({
        type: "success",
        message: isThai
          ? `ลบรายการคืนคลังจำนวน ${count} รายการเรียบร้อยแล้ว`
          : `Deleted ${count} items from return warehouse list`,
      });

      onLogTransaction?.(
        `Deleted ${count} Return Warehouse Items`,
        `BULK-DEL-${Date.now()}`,
        "Completed"
      );
    });
  };

  // Current active list (with merge/upsert and real-time SAP enrichment)
  const currentList = useMemo(() => {
    const rawList = activeMode === "movement_history"
      ? movementHistoryList
      : activeMode === "inbound"
      ? inboundList
      : outboundList;

    const map = new Map<string, SlitBarcodeRecord>();
    for (const record of rawList) {
      if (!record.batch) continue;
      const bKey = record.batch.trim().toUpperCase();

      let enriched = record;
      const sapMatch = sapMasterMap.get(bKey);
      if (sapMatch && (!record.hasSapData || !record.certThickness || record.certThickness === "รอข้อมูล SAP")) {
        enriched = mergeSlitBarcodeRecords(record, {}, sapMasterMap);
      }

      if (map.has(bKey)) {
        const existing = map.get(bKey)!;
        map.set(bKey, mergeSlitBarcodeRecords(existing, enriched, sapMasterMap));
      } else {
        map.set(bKey, enriched);
      }
    }
    return Array.from(map.values());
  }, [activeMode, movementHistoryList, inboundList, outboundList, sapMasterMap]);

  // Reset selected batch IDs when scanner modal toggles or mode changes
  useEffect(() => {
    setSelectedBatchIds([]);
  }, [isScannerModalOpen, activeMode]);

  // Keep selectedBatchIds in sync with current session batches
  useEffect(() => {
    setSelectedBatchIds((prev) => prev.filter((id) => currentSessionBatches.some((r) => r.id === id)));
  }, [currentSessionBatches]);

  // Handle confirming External Inbound (ซื้อจากลูกค้า/Supplier)
  const handleConfirmExternalInbound = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const validation = validateExternalInboundSubmission({
      rawLocation: externalLocationInput,
      selectedLayer: externalLocationLayer,
      rawBatch: externalBatchInput,
      isBlueBasket: Boolean(externalLocationLayerStats?.isBlueBasket),
      layer1Count: externalLocationLayerStats?.layer1.count || 0,
      isThai,
    });

    if (!validation.ok) {
      setExternalBatchError(validation.message);
      if (soundEnabled) playScanSound(false);
      if (validation.field === "location") {
        externalLocationInputRef.current?.focus();
      } else if (validation.field === "batch") {
        externalBatchInputRef.current?.focus();
      }
      return;
    }

    const { cleanBatch: cleanB, finalLocation: locStr } = validation;

    // Ensure target basket exists in master layout so it appears in Space Management
    if (isValidWarehouseBasketLocation(locStr)) {
      const { bId, rId, basketId } = parseWarehouseBasketLocation(locStr);
      ensureBasketInMasterLayout(bId, rId, basketId);
    }

    const matchedSap = sapMasterMap.get(cleanB);
    const dateNow = new Date();
    const dateStr = `${dateNow.getFullYear()}-${String(dateNow.getMonth() + 1).padStart(2, "0")}-${String(
      dateNow.getDate()
    ).padStart(2, "0")}`;
    const timeStr = dateNow.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

    const newRecord: SlitBarcodeRecord = {
      id: `SLIT-INBOUND-EXT-${Date.now()}-${cleanB}`,
      mode: "inbound",
      inboundType: "external",
      scanTimestamp: `${dateStr} ${timeStr}`,
      batch: cleanB,
      machine: "EXTERNAL",
      location: locStr,
      storageLocation: locStr,
      hasSapData: Boolean(matchedSap),
      certThickness: matchedSap?.certThickness || "รอข้อมูล SAP",
      width: matchedSap?.width || "รอข้อมูล SAP",
      weightKg: matchedSap?.weightKg || 0,
      unrestricted: matchedSap?.unrestricted || "0 kg",
      grade: matchedSap?.grade || "รอข้อมูล SAP",
      manufacturer: matchedSap?.manufacturer || "ซื้อภายนอก",
      salesDoc: matchedSap?.salesDoc || "",
      materialNo: matchedSap?.materialNo || "",
      targetThickness: matchedSap?.targetThickness || matchedSap?.certThickness || "-",
      qualityClass: matchedSap?.qualityClass || "-",
      description: matchedSap?.description || "รับเข้าภายนอก",
      coilNo: matchedSap?.coilNo || "",
      conditionText: matchedSap?.conditionText || "รับเข้าภายนอก (ซื้อจากลูกค้า/Supplier)",
      scannedBy: currentActorName,
    };

    // Save/merge into inboundList
    setInboundList((prev) => {
      const existingIdx = prev.findIndex((r) => r.batch === cleanB);
      if (existingIdx !== -1) {
        const updated = [...prev];
        updated[existingIdx] = mergeSlitBarcodeRecords(updated[existingIdx], newRecord, sapMasterMap);
        return updated;
      }
      return [newRecord, ...prev];
    });

    // Cloud Firestore Sync
    await batchSaveInboundToCloud([newRecord]);
    setStockCurrentPage(1);

    if (soundEnabled) playScanSound(true);
    setExternalBatchError(null);
    setExternalLocationLayerPrompt(null);
    setExternalBatchInput("");
    setExternalScannedSuccessToast(
      isThai
        ? `บันทึกรับเข้าภายนอก [ Batch: ${cleanB} ] ลงตำแหน่ง ${locStr} สำเร็จ!`
        : `Saved External Inbound [ Batch: ${cleanB} ] to ${locStr}!`
    );
    setTimeout(() => setExternalScannedSuccessToast(null), 3500);
    onLogTransaction?.(`External Inbound Batch ${cleanB}`, locStr, "Completed");
  };

  // Machine selection action: Employee taps SM01, SM02, SM03, or SM04
  const handleSelectMachineAndOpenScanner = (machineId: string) => {
    const isResumingSameMachineDraft =
      selectedMachine === machineId && currentSessionBatches.length > 0;
    setSelectedMachine(machineId);
    setBarcodeInput("");
    setScanStatus(null);
    if (!isResumingSameMachineDraft) {
      setCurrentSessionBatches([]); // Fresh isolated session when starting a new machine
      setInboundTransferDocNo("");
      setSelectedBatchIds([]);
      setIsInboundWidthLimitLocked(false);
    }
    setIsScannerModalOpen(true);
  };

  // Process barcode input validation & submission
  const processBarcodeSubmission = (rawCode: string) => {
    const trimmed = cleanBarcode(rawCode);

    // STRICT VALIDATION 1: Reject URLs or structured JSON inputs
    const isForbiddenQr =
      trimmed.includes("HTTP://") ||
      trimmed.includes("HTTPS://") ||
      trimmed.includes("{") ||
      trimmed.includes(",") ||
      trimmed.includes(";") ||
      trimmed.includes(" ");

    if (isForbiddenQr) {
      if (soundEnabled) playScanSound(false);
      const msg = isThai
        ? "ปฏิเสธ: ตรวจพบ QR Code! ระบบรองรับเฉพาะบาร์โค้ด Batch 10 หลัก (Barcode-Only)"
        : "Rejected: QR Code detected! System supports Barcode-Only 10 digits.";
      setScanStatus({
        type: "error",
        message: msg,
        batch: trimmed,
      });
      showErrorAlert(
        isThai ? "ตรวจพบ QR Code" : "QR Code Detected",
        msg
      );
      setBarcodeInput("");
      return;
    }

    // STRICT VALIDATION 2: Exactly 10 characters alphanumeric (e.g. '26SL00189A')
    const isExactly10Alphanumeric = /^[A-Za-z0-9]{10}$/.test(trimmed);

    if (!isExactly10Alphanumeric) {
      if (soundEnabled) playScanSound(false);
      const msg = isThai
        ? `ปฏิเสธ: บาร์โค้ดต้องเป็นรหัส Batch 10 หลักเท่านั้น (ตรวจพบ ${trimmed.length} ตัวอักษร เช่น '26SL00189A')`
        : `Rejected: Must be exactly 10-character alphanumeric Batch (received ${trimmed.length} chars).`;
      setScanStatus({
        type: "error",
        message: msg,
        batch: trimmed,
      });
      showErrorAlert(
        isThai ? "รูปแบบบาร์โค้ดไม่ถูกต้อง" : "Invalid Barcode Format",
        msg
      );
      setBarcodeInput("");
      return;
    }

    // If Operator Receive Mode, check pick lists & validate machine cross-check strictly by batch code
    if (activeMode === "operator_receive") {
      // RULE: Check if Batch exists in Stock Balance, Inbound, Outbound, SAP Master, or Pick Lists
      const existsInSystem =
        stockList.some((item) => item.batch.trim().toUpperCase() === trimmed) ||
        inboundList.some((item) => item.batch.trim().toUpperCase() === trimmed) ||
        outboundList.some((item) => item.batch.trim().toUpperCase() === trimmed) ||
        sapMasterMap.has(trimmed) ||
        pickLists.some((ord) =>
          (ord.items || []).some((itm) => itm.batch.trim().toUpperCase() === trimmed)
        );

      if (!existsInSystem) {
        if (soundEnabled) playScanSound(false);
        setScanStatus({
          type: "error",
          message: isThai
            ? `ปฏิเสธ: ไม่พบ Batch [${trimmed}] ในระบบคลังสินค้าหรือใบสั่งเบิก! ไม่สามารถสแกนรับงานหน้าเครื่องได้`
            : `Rejected: Batch [${trimmed}] not found in Stock or Pick Lists! Cannot receive at machine.`,
          batch: trimmed,
        });
        setBarcodeInput("");
        return;
      }

      const targetMachine = selectedOutboundMachine || "TM01";
      const effectiveRackId =
        selectedDestinationRackId ||
        destinationRacks.find((r) => r.status !== "maintenance")?.rackId ||
        `${targetMachine}-R01`;

      let foundOrder: PickListOrder | null = null;
      let foundItem: PickListItem | null = null;
      let isWrongMachine = false;
      let wrongMachineId = "";
      let wrongOrderNo = "";

      for (const ord of pickLists) {
        for (const itm of ord.items) {
          if (itm.batch.trim().toUpperCase() === trimmed) {
            if (ord.machineId === targetMachine) {
              foundOrder = ord;
              foundItem = itm;
              break;
            } else {
              isWrongMachine = true;
              wrongMachineId = ord.machineId;
              wrongOrderNo = ord.orderNo;
            }
          }
        }
        if (foundOrder) break;
      }

      // If batch belongs to a different machine order -> Wrong Machine Warning
      if (!foundOrder && isWrongMachine) {
        if (soundEnabled) playScanSound(false);
        setIsScannerModalOpen(false);
        setOperatorWarningModal({
          isOpen: true,
          title: isThai ? "เตือนภัย: ผิดเครื่องจักร (Wrong Machine)" : "Wrong Machine Warning",
          message: isThai
            ? `เตือนภัย: Batch นี้ [${trimmed}] เป็นของเครื่องจักร ${wrongMachineId} (ใบสั่ง ${wrongOrderNo}) ไม่ใช่เครื่อง ${targetMachine} ที่ท่านเลือกไว้! กรุณาตรวจสอบและเลือกเครื่องให้ถูกต้อง`
            : `Warning: Batch [${trimmed}] belongs to machine ${wrongMachineId} (Order ${wrongOrderNo}), not ${targetMachine}!`,
        });
        setBarcodeInput("");
        return;
      }

      // If batch not found in any pick list at all
      if (!foundOrder) {
        if (soundEnabled) playScanSound(false);
        setScanStatus({
          type: "error",
          message: isThai
            ? `ปฏิเสธ: Batch [${trimmed}] ไม่อยู่ในใบสั่งเบิกของเครื่องจักร ${targetMachine} (กรุณาตรวจสอบใบสั่งเตรียมเบิกออกก่อน)`
            : `Rejected: Batch [${trimmed}] not found in Pick List for machine ${targetMachine}.`,
          batch: trimmed,
        });
        setBarcodeInput("");
        return;
      }

      // ตรวจสอบว่าเคยสแกนรับงานเข้าเครื่องจักรไปแล้วหรือไม่
      if (foundItem && isItemMachineIssued(foundItem, foundOrder.orderNo)) {
        if (soundEnabled) playScanSound(false);
        setScanStatus({
          type: "error",
          message: isThai
            ? `ปฏิเสธ: Batch [${trimmed}] ได้รับการสแกนรับเข้าเครื่อง [${targetMachine}] เรียบร้อยแล้ว`
            : `Rejected: Batch [${trimmed}] has already been received at machine [${targetMachine}].`,
          batch: trimmed,
        });
        setBarcodeInput("");
        return;
      }

      // STRICT RULE: ตรวจสอบข้อมูล Batch ใน "สต็อกคงคลัง" (Stock Balance) ว่ามี Location หรือไม่
      // หากยังไม่ระบุ Location (เช่น เป็นค่าว่าง, "-", "รอระบุ" หรือแสดง "รอสแกน Location") ให้บล็อกทันที
      const stockRecord = stockList.find(
        (item) => item.batch.trim().toUpperCase() === trimmed
      );
      const stockLoc = (stockRecord?.location || "").trim();
      const isTempOrder = Boolean(foundOrder.isTemporary || foundOrder.orderNo?.startsWith("TEMP-"));
      const hasValidInboundLocation = inboundList.some((ib) => {
        if (ib.batch.trim().toUpperCase() !== trimmed) return false;
        const loc = (ib.location || "").trim();
        return Boolean(loc && loc !== "-" && loc !== "รอระบุ" && !loc.includes("รอสแกน"));
      });
      const isMissingStockLocation = stockRecord
        ? !stockLoc ||
          stockLoc === "-" ||
          stockLoc === "รอระบุ" ||
          stockLoc.includes("รอสแกน") ||
          stockRecord.stockStatus === "pending_location"
        : !hasValidInboundLocation && !isTempOrder;

      if (isMissingStockLocation) {
        if (soundEnabled) playScanSound(false);
        setScanStatus({
          type: "error",
          message: isThai
            ? "Batch ยังไม่ถูกรับโอนย้ายเข้าระบบ"
            : `Rejected: Batch [${trimmed}] has not been transferred into stock (Pending Location).`,
          batch: trimmed,
        });
        showErrorAlert(
          isThai ? "Batch ยังไม่ถูกรับโอนย้ายเข้าระบบ" : "Batch Not Transferred",
          isThai
            ? `ไม่สามารถสแกนจ่าย Batch [${trimmed}] ได้ เนื่องจากในหน้า "สต็อกคงคลัง" ยังไม่ระบุ Location (รอสแกน Location)`
            : `Cannot issue Batch [${trimmed}] because Stock Balance Location is still pending scan.`
        );
        setBarcodeInput("");
        return;
      }

      // STRICT RULE: ห้ามให้สแกนผ่านถ้า Status ที่ ตาราง รายการใบสั่งเบิกวัตถุดิบ (Pick List Orders) ที่หน้า เตรียมเบิก ยังไม่ใช่ "เตรียมแล้ว"
      if (!foundItem || foundItem.status !== "verified") {
        if (soundEnabled) playScanSound(false);
        setScanStatus({
          type: "error",
          message: isThai
            ? `ปฏิเสธ: Batch [${trimmed}] ยังไม่ได้รับการเตรียมเบิก! Status ที่ตารางรายการใบสั่งเบิก (${foundOrder.orderNo}) ที่หน้าเตรียมเบิกยังไม่เป็น "เตรียมแล้ว"`
            : `Rejected: Batch [${trimmed}] has not been prepared yet! Status in Pick List Orders table (${foundOrder.orderNo}) at Outbound is not "Prepared".`,
          batch: trimmed,
        });
        setBarcodeInput("");
        return;
      }

      const nowTime = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      const checkOrderItems = foundOrder.items.map((itm) =>
        itm.id === foundItem!.id || itm.batch.trim().toUpperCase() === trimmed
          ? {
              ...itm,
              status: "verified" as const,
              machineIssued: true,
              machineIssuedAt: nowTime,
              machineIssuedBy: currentActorName,
              scannedAt: itm.scannedAt || nowTime,
            }
          : itm
      );
      const validOrderItems = checkOrderItems.filter((i) =>
        Boolean(i.batch && /^[A-Za-z0-9]{10}$/.test(i.batch.trim()))
      );
      const poolToVerify = validOrderItems.length > 0 ? validOrderItems : checkOrderItems;
      const allOrderIssued = poolToVerify.every((i) => i.machineIssued === true);
      const issuedCountNow = poolToVerify.filter((i) => i.machineIssued === true).length;

      // Match correct machine order & update item status to verified
      setPickLists((prev) =>
        prev.map((ord) => {
          if (ord.orderNo === foundOrder!.orderNo) {
            const updatedItems = ord.items.map((itm) => {
              if (itm.id === foundItem!.id || itm.batch.trim().toUpperCase() === trimmed) {
                return {
                  ...itm,
                  status: "verified" as const,
                  machineIssued: true,
                  machineIssuedAt: nowTime,
                  machineIssuedBy: currentActorName,
                  scannedAt: itm.scannedAt || nowTime,
                };
              }
              return itm;
            });
            const updatedOrd: PickListOrder = {
              ...ord,
              status: allOrderIssued ? ("completed" as const) : ("in_progress" as const),
              items: updatedItems,
            };
            savePickListToCloud(updatedOrd).catch(console.error);
            return updatedOrd;
          }
          return ord;
        })
      );

      if (soundEnabled) playScanSound(true);
      setBarcodeInput("");

      const inboundMatch = inboundList.find((r) => r.batch.trim().toUpperCase() === trimmed);
      const totalKg = inboundMatch?.weightKg || foundItem?.reqQty || 0;
      const totalTon = (totalKg / 1000).toFixed(3);
      const machineLoc = `เบิก${targetMachine}`;
      const nowTimestampStr = `${formatLocalYMD()} ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;

      const matchedSap = sapMasterMap.get(trimmed);
      const sourceBasketLoc =
        inboundMatch?.location && !inboundMatch.location.startsWith("เบิก")
          ? inboundMatch.location
          : inboundMatch?.storageLocation && !inboundMatch.storageLocation.startsWith("เบิก")
          ? inboundMatch.storageLocation
          : matchedSap?.storageLocation || "-";

      // Record outbound issuance in outboundList (preserving inboundList's original SM01-SM04 receipt record for Daily Reports)
      setOutboundList((prev) => {
        const existsIdx = prev.findIndex((r) => r.batch.trim().toUpperCase() === trimmed);
        const newOutboundRecord: SlitBarcodeRecord = {
          id: `OUTBOUND-${Date.now()}-${trimmed}`,
          mode: "outbound",
          scanTimestamp: nowTimestampStr,
          batch: trimmed,
          orderNo: foundOrder!.orderNo,
          certThickness: matchedSap?.certThickness || inboundMatch?.certThickness || "-",
          width: matchedSap?.width || inboundMatch?.width || "-",
          weightKg: matchedSap?.weightKg || totalKg,
          unrestricted: matchedSap?.unrestricted || `${totalKg.toLocaleString()} kg`,
          grade: matchedSap?.grade || inboundMatch?.grade || "-",
          manufacturer: matchedSap?.manufacturer || inboundMatch?.manufacturer || "-",
          machine: targetMachine,
          location: machineLoc,
          storageLocation: machineLoc,
          previousLocation: sourceBasketLoc,
          description: matchedSap?.description || foundItem?.description || "",
          conditionText: `รับงานหน้าเครื่อง ${targetMachine} เรียบร้อยแล้ว`,
          hasSapData: Boolean(matchedSap),
          scannedBy: currentActorName,
        };
        if (existsIdx !== -1) {
          const updated = [...prev];
          const mergedOutbound = mergeSlitBarcodeRecords(updated[existsIdx], newOutboundRecord, sapMasterMap);
          updated[existsIdx] = mergedOutbound;
          saveOutboundRecordToCloud(mergedOutbound).catch(console.error);
          return updated;
        } else {
          saveOutboundRecordToCloud(newOutboundRecord).catch(console.error);
          return [newOutboundRecord, ...prev];
        }
      });

      // Integration with Machine Staging: Automatically place coil into destination rack
      const rawWidthStr = inboundMatch?.width || matchedSap?.width || foundItem?.description || "";
      const widthMatch = rawWidthStr.match(/(\d+(?:\.\d+)?)\s*(?:mm|มม|$)/i) || rawWidthStr.match(/[xX]\s*(\d+(?:\.\d+)?)/);
      const widthMm = widthMatch ? parseFloat(widthMatch[1]) : (parseFloat(rawWidthStr.replace(/[^0-9.]/g, "")) || 0);

      const rawThickStr = inboundMatch?.certThickness || matchedSap?.certThickness || matchedSap?.targetThickness || "";
      const thickMatch = rawThickStr.match(/(\d+(?:\.\d+)?)/);
      const thicknessMm = thickMatch ? parseFloat(thickMatch[1]) : 0;

      const grade = inboundMatch?.grade || matchedSap?.grade || "-";
      const spec = thicknessMm > 0 || widthMm > 0 ? `${thicknessMm.toFixed(2)} x ${widthMm}mm` : "-";

      const rackResult = addCoilToMachineRack(targetMachine, effectiveRackId, {
        batch: trimmed,
        widthMm,
        thicknessMm,
        weightKg: totalKg,
        grade,
        spec,
        operator: currentActorName,
        notes: `รับจากใบสั่ง #${foundOrder.orderNo}`
      });

      setScanStatus({
        type: "success",
        message: isThai
          ? `รับงานสำเร็จ: Batch [${trimmed}] วางลงแคร่ [${rackResult.rackNameTh || effectiveRackId}] (${issuedCountNow}/${poolToVerify.length})`
          : `Received: Batch [${trimmed}] staged to [${rackResult.rackNameTh || effectiveRackId}] (${issuedCountNow}/${poolToVerify.length})`,
        batch: trimmed,
      });

      if (allOrderIssued) {
        setIsScannerModalOpen(false);
        setSweetAlertData({
          isOpen: true,
          machine: targetMachine,
          batchCount: poolToVerify.length,
          totalWeightKg: poolToVerify.reduce((s, i) => s + (i.reqQty || totalKg), 0),
          totalWeightTon: (poolToVerify.reduce((s, i) => s + (i.reqQty || totalKg), 0) / 1000).toFixed(3),
          location: `${machineLoc} · แคร่ ${rackResult.rackNameTh || ""}`,
          timestamp: new Date().toLocaleString(isThai ? "th-TH" : "en-GB"),
        });
      }

      setNotificationToast({
        type: "success",
        message: isThai
          ? `รับงานหน้าเครื่องสำเร็จ: Batch [${trimmed}] วางลงแคร่ [${rackResult.rackNameTh || "แคร่หน้าเครื่อง"}] เรียบร้อย (พื้นที่คงเหลือ ${rackResult.remainingMm.toLocaleString()} มม.)`
          : `Operator Receive Success: Batch [${trimmed}] staged to rack [${rackResult.rackNameTh}] (Free ${rackResult.remainingMm.toLocaleString()} mm)`,
      });

      onLogTransaction?.(
        `Operator Receive: Batch ${trimmed} staged to ${rackResult.rackNameTh || targetMachine} (Order ${foundOrder.orderNo})`,
        trimmed,
        "Completed"
      );
      return;
    }

    // Check duplicate in current session list
    const alreadyInSession = currentSessionBatches.some((item) => item.batch.toUpperCase() === trimmed.toUpperCase());
    if (alreadyInSession) {
      if (soundEnabled) playScanSound(false);
      setScanStatus({
        type: "error",
        message: isThai
          ? `แจ้งเตือน: บาร์โค้ด Batch [${trimmed}] ถูกสแกนในรอบนี้แล้ว!`
          : `Notice: Batch [${trimmed}] has already been scanned in this round!`,
        batch: trimmed,
      });
      showWarningAlert(
        isThai ? "สแกนบาร์โค้ดซ้ำในรอบนี้!" : "Duplicate Barcode in Round!",
        isThai
          ? `บาร์โค้ด Batch [${trimmed}] ถูกสแกนอยู่ในรายการรอบนี้แล้ว`
          : `Batch [${trimmed}] has already been scanned in this round!`
      );
      setBarcodeInput("");
      return;
    }

    // Also check duplicate in saved list to prevent double inbound
    const alreadySaved = currentList.some((item) => item.batch.toUpperCase() === trimmed.toUpperCase());
    if (alreadySaved) {
      if (soundEnabled) playScanSound(false);
      setScanStatus({
        type: "error",
        message: isThai
          ? `แจ้งเตือน: บาร์โค้ด Batch [${trimmed}] มีบันทึกอยู่ในระบบแล้ว!`
          : `Notice: Batch [${trimmed}] already exists in the system!`,
        batch: trimmed,
      });
      showWarningAlert(
        isThai ? "บาร์โค้ดนี้มีอยู่ในระบบแล้ว!" : "Barcode Already in System!",
        isThai
          ? `บาร์โค้ด Batch [${trimmed}] ได้ถูกบันทึกรับเข้าไว้ในระบบเรียบร้อยแล้ว`
          : `Batch [${trimmed}] already exists in the system records!`
      );
      setBarcodeInput("");
      return;
    }

    // Determine machine for this batch
    const activeMachineId = selectedMachine || "SM01";

    // Create record with bound Selected Machine (Location will be bound at Step 2)
    const newRecord = generateRecordFromBatch(
      trimmed.toUpperCase(),
      (activeMode === "inbound" ? "inbound" : "outbound") as "inbound" | "outbound",
      "PENDING",
      activeMachineId,
      sapMasterMap,
      currentActorName
    );

    // STRICT VALIDATION (Inbound Mode): Cumulative width must not exceed 2.00 meters (2,000 mm)
    if (activeMode === "inbound") {
      const newBatchWidthMm = getBatchWidthMm(trimmed, newRecord.width);
      const projectedWidthMm = currentSessionWidthMm + newBatchWidthMm;

      if (isInboundWidthLimitLocked || currentSessionWidthMm >= 2000 || projectedWidthMm > 2000) {
        if (soundEnabled) playScanSound(false);
        setIsInboundWidthLimitLocked(true);
        const projectedMeters = (projectedWidthMm / 1000).toFixed(2);
        const currentMeters = (currentSessionWidthMm / 1000).toFixed(2);
        const itemMeters = (newBatchWidthMm / 1000).toFixed(2);

        setScanStatus({
          type: "error",
          message: isThai
            ? `แจ้งเตือน: หน้ากว้างสะสมรวม (${projectedMeters} ม.) เกินพิกัด 2.00 เมตร ไม่สามารถสแกนเพิ่มได้!`
            : `Alert: Cumulative width (${projectedMeters} m) exceeds 2.00 m limit. Cannot scan more!`,
          batch: trimmed,
        });
        setBarcodeInput("");

        Swal.fire({
          icon: "warning",
          title: isThai
            ? "หน้ากว้างสะสมรวมเกิน 2.00 เมตร!"
            : "Cumulative Width Exceeds 2.00m!",
          html: isThai
            ? `<div class="text-sm text-slate-700 space-y-1.5 text-left font-sans">
                <p>ไม่สามารถสแกนเพิ่ม Batch <b class="font-mono text-rose-600">${trimmed}</b> ได้ เนื่องจากหน้ากว้างสะสมรวมเกินพิกัด <b>2.00 เมตร (2,000 mm)</b></p>
                <div class="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs space-y-1 mt-2">
                  <div class="flex justify-between"><span>หน้ากว้างสะสมเดิมในรอบนี้:</span><b class="font-mono">${currentMeters} ม. (${currentSessionWidthMm.toFixed(0)} mm)</b></div>
                  <div class="flex justify-between"><span>หน้ากว้างของ Batch ที่สแกน:</span><b class="font-mono">+${itemMeters} ม. (${newBatchWidthMm.toFixed(0)} mm)</b></div>
                  <div class="flex justify-between text-rose-700 pt-1 border-t border-rose-200"><span>หน้ากว้างสะสมรวม:</span><b class="font-mono">${projectedMeters} / 2.00 ม.</b></div>
                </div>
                <p class="text-xs text-slate-500 pt-1">กรุณากดปุ่ม <b>"สแกนเสร็จสิ้น (เลือกพื้นที่จัดเก็บ)"</b> เพื่อจัดเก็บรายการที่สแกนแล้วลงตะกร้าก่อน</p>
              </div>`
            : `<p>Cannot add Batch <b>${trimmed}</b>. Total cumulative width (${projectedMeters} m) exceeds the 2.00 m limit.</p>`,
          confirmButtonText: isThai ? "รับทราบ" : "OK",
          confirmButtonColor: "#e11d48",
        });
        return;
      }

      if (projectedWidthMm >= 2000) {
        setIsInboundWidthLimitLocked(true);
      }
    }

    // Append to current isolated session only
    setCurrentSessionBatches((prev) => [newRecord, ...prev]);

    if (soundEnabled) playScanSound(true);

    setScanStatus({
      type: "success",
      message: newRecord.batch,
      batch: newRecord.batch,
    });

    onLogTransaction?.(
      `${activeMode === "inbound" ? "Inbound Scan" : "Outbound Scan"}: Batch ${newRecord.batch} (Machine: ${newRecord.machine}) [Session]`,
      newRecord.batch,
      "In-Progress"
    );

    // Auto-clear input
    setBarcodeInput("");
  };

  // Auto-submit when user reaches exactly 10 characters or barcode gun fires
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const val = cleanBarcode(raw);
    setBarcodeInput(val);

    if (val.length === 10) {
      processBarcodeSubmission(val);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanBarcode(barcodeInput);
    if (cleaned) {
      processBarcodeSubmission(cleaned);
    }
  };

  // Global Hardware Scanner Listener: Captures rapid keystrokes from barcode guns even if focus temporarily drifted
  useEffect(() => {
    let keyBuffer = "";
    let lastKeyTime = 0;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";

      if (target === modalScannerInputRef.current || target === outboundScannerInputRef.current) {
        return;
      }

      if (isInput && (target as HTMLInputElement)?.value?.length > 0) {
        return;
      }

      const now = Date.now();
      if (now - lastKeyTime > 120) {
        keyBuffer = "";
      }
      lastKeyTime = now;

      if (e.key === "Enter") {
        if (keyBuffer.length >= 8) {
          const cleaned = cleanBarcode(keyBuffer);
          if (cleaned.length === 10) {
            e.preventDefault();
            if (isScannerModalOpen) {
              processBarcodeSubmission(cleaned);
            } else if (isOutboundScannerOpen) {
              processOutboundBarcodeScan(cleaned);
            }
          }
        }
        keyBuffer = "";
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        keyBuffer += e.key;
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isScannerModalOpen, isOutboundScannerOpen, activePickListOrder, pickLists]);

  // Change machine for a specific row in the table
  const handleMachineChange = (id: string, newMachine: string) => {
    if (activeMode === "inbound") {
      setInboundList((prev) =>
        prev.map((r) => {
          if (r.id === id) {
            const updated = { ...r, machine: newMachine };
            saveInboundRecordToCloud(updated).catch(console.error);
            return updated;
          }
          return r;
        })
      );
    } else {
      setOutboundList((prev) =>
        prev.map((r) => {
          if (r.id === id) {
            const updated = { ...r, machine: newMachine };
            saveOutboundRecordToCloud(updated).catch(console.error);
            return updated;
          }
          return r;
        })
      );
    }
  };

  // Delete a record
  const handleDeleteRecord = async (id: string, batch: string) => {
    const confirmed = await showConfirmDialog({
      title: isThai ? "ยืนยันลบรายการ?" : "Confirm Delete Record?",
      text: isThai ? `ต้องการลบรายการ Batch [${batch}] ออกจากระบบใช่หรือไม่?` : `Do you want to delete Batch [${batch}]?`,
      confirmButtonText: isThai ? "ยืนยันการลบ" : "Delete",
      isDestructive: true,
    });
    if (!confirmed) return;

    if (activeMode === "inbound") {
      setInboundList((prev) => prev.filter((r) => r.id !== id));
      deleteRecordFromCloud("slit_inbound", id);
    } else {
      setOutboundList((prev) => prev.filter((r) => r.id !== id));
      deleteRecordFromCloud("slit_outbound", id);
    }
    if (selectedRecord?.id === id) {
      setSelectedRecord(null);
    }
    showToast(isThai ? `ลบรายการ Batch [${batch}] เรียบร้อย` : `Deleted Batch [${batch}]`, "success");
    onLogTransaction?.(
      `Removed ${activeMode === "inbound" ? "Inbound" : "Outbound"} record Batch ${batch}`,
      batch,
      "Completed"
    );
  };

  // Toggle selection for a specific batch in scanner modal
  const handleToggleSelectBatch = (id: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Toggle select all batches in current session round
  const handleToggleSelectAll = () => {
    if (selectedBatchIds.length === currentSessionBatches.length) {
      setSelectedBatchIds([]);
    } else {
      setSelectedBatchIds(currentSessionBatches.map((item) => item.id));
    }
  };

  // Delete selected batches from current session
  const handleDeleteSelected = async () => {
    if (selectedBatchIds.length === 0) return;
    const count = selectedBatchIds.length;
    const confirmed = await showConfirmDialog({
      title: isThai ? "ยืนยันลบรายการที่เลือก?" : "Confirm Delete Selected?",
      text: isThai ? `ต้องการลบรายการที่เลือกจำนวน ${count} รายการออกจากรอบนี้ใช่หรือไม่?` : `Delete ${count} selected items from this round?`,
      confirmButtonText: isThai ? "ยืนยันการลบ" : "Delete",
      isDestructive: true,
    });
    if (!confirmed) return;

    const remaining = currentSessionBatches.filter((r) => !selectedBatchIds.includes(r.id));
    const remainingWidthMm = remaining.reduce(
      (sum, item) => sum + getBatchWidthMm(item.batch, item.width),
      0
    );
    if (remainingWidthMm < 2000) {
      setIsInboundWidthLimitLocked(false);
    }
    setCurrentSessionBatches(remaining);
    setSelectedBatchIds([]);
    showToast(isThai ? `ลบรายการที่เลือกจำนวน ${count} รายการเรียบร้อย` : `Deleted ${count} items`, "success");
    setScanStatus({
      type: "success",
      message: isThai
        ? `ลบ ${count} รายการที่เลือกออกจากรอบนี้แล้ว`
        : `Deleted ${count} selected items from this round`,
    });
  };

  // Quick individual delete of single batch from current round
  const handleDeleteRecordFromSession = async (id: string, batch: string) => {
    const confirmed = await showConfirmDialog({
      title: isThai ? "ยืนยันลบรายการ?" : "Confirm Delete?",
      text: isThai ? `ต้องการลบ Batch [${batch}] ออกจากรอบนี้ใช่หรือไม่?` : `Remove Batch [${batch}] from this round?`,
      confirmButtonText: isThai ? "ยืนยันการลบ" : "Delete",
      isDestructive: true,
    });
    if (!confirmed) return;

    const remaining = currentSessionBatches.filter((r) => r.id !== id);
    const remainingWidthMm = remaining.reduce(
      (sum, item) => sum + getBatchWidthMm(item.batch, item.width),
      0
    );
    if (remainingWidthMm < 2000) {
      setIsInboundWidthLimitLocked(false);
    }
    setCurrentSessionBatches(remaining);
    setSelectedBatchIds((prev) => prev.filter((x) => x !== id));
    showToast(isThai ? `ลบ Batch [${batch}] ออกจากรอบนี้แล้ว` : `Removed Batch [${batch}]`, "success");
    setScanStatus({
      type: "success",
      message: isThai
        ? `ลบ Batch [${batch}] ออกจากรอบนี้แล้ว`
        : `Removed Batch [${batch}] from this round`,
    });
  };

  // Done Scanning button handler from Batch Barcode Modal -> Launches Mandatory Location Scanner Modal (or closes in Operator Receive mode)
  const handleDoneBatchScanning = () => {
    if (activeMode === "operator_receive") {
      setIsScannerModalOpen(false);
      setScanStatus(null);
      setBarcodeInput("");
      return;
    }

    if (currentSessionBatches.length === 0) {
      if (soundEnabled) playScanSound(false);
      setScanStatus({
        type: "error",
        message: isThai
          ? "ยังไม่มีรายการสแกนในรอบนี้ กรุณาสแกนบาร์โค้ด Batch อย่างน้อย 1 รายการก่อนเสร็จสิ้น"
          : "No items scanned in this round. Please scan at least 1 Batch barcode before finishing.",
      });
      modalScannerInputRef.current?.focus();
      return;
    }

    // Chained Modal Workflow: Close Batch Scanner Modal and immediately launch Location Scanner Modal
    setIsScannerModalOpen(false);
    setLocationBarcode("");
    setSelectedLocationLayer(null);
    setLocationLayerPrompt(null);
    setLocationScanError(null);
    setIsLocationModalOpen(true);
    setTimeout(() => {
      locationInputRef.current?.focus();
    }, 100);
  };

  // Confirm Location Submission: Binds location (and chosen stack layer for inbound) to all batches in this round and commits to storage
  const handleConfirmLocationSubmission = async (overrideLoc?: string) => {
    const rawLocation = (overrideLoc || locationBarcode).trim().toUpperCase();
    if (!rawLocation) {
      const errText = isThai
        ? "กรุณาสแกนหรือระบุตำแหน่งจัดเก็บ (Location ห้ามเว้นว่าง)"
        : "Please scan or specify a storage location (Cannot be empty)";
      setLocationScanError(errText);
      if (locationInputRef.current) {
        locationInputRef.current.focus();
      }
      return;
    }

    if (activeMode === "inbound" && !selectedLocationLayer) {
      const errText = isThai
        ? "กรุณาเลือกชั้นที่วาง (ชั้นที่ 1 หรือ ชั้นที่ 2) ก่อนยืนยันรับเข้า"
        : "Please select a stack layer (Layer 1 or Layer 2) before confirming inbound.";
      setLocationScanError(errText);
      if (soundEnabled) playScanSound(false);
      return;
    }

    const parsedInboundBlueBasket = parseBasketLocation(rawLocation);
    const isBlueBasketInbound = Boolean(
      parsedInboundBlueBasket &&
        isBlueBasketBuilding(parsedInboundBlueBasket.buildingId)
    );
    if (
      activeMode === "inbound" &&
      isBlueBasketInbound &&
      selectedLocationLayer === 2 &&
      scannedLocationLayerStats &&
      scannedLocationLayerStats.layer1.count === 0
    ) {
      const errText = isThai
        ? "ห้ามวางตะกร้าที่มีงานบนชั้น 2 (L2) เนื่องจากชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า กรุณาเลือกวางชั้นที่ 1 (L1) ก่อน"
        : "Cannot place a loaded basket on Layer 2 (L2) while Layer 1 (L1) is empty. Please select Layer 1 (L1) first.";
      setLocationScanError(errText);
      if (soundEnabled) playScanSound(false);
      return;
    }

    const finalLocation =
      activeMode === "inbound" && selectedLocationLayer
        ? buildFinalLocationWithLayer(rawLocation, selectedLocationLayer)
        : rawLocation;

    if (currentSessionBatches.length === 0) {
      const errText = isThai ? "ยังไม่มีรายการสแกนในรอบนี้" : "No items scanned in this round.";
      setLocationScanError(errText);
      return;
    }

    // Calculate totals for summary
    const totalKg = currentSessionBatches.reduce((sum, item) => sum + (item.weightKg || 0), 0);
    const totalTon = (totalKg / 1000).toFixed(3);
    const finalizedMachine = selectedMachine || "SM01";
    const cleanTransferDocNo = activeMode === "inbound" ? inboundTransferDocNo.trim().slice(0, 64) : "";

    // Bind this Location (and Transfer Document No. if provided) to all batches in current inbound round
    const committedBatches: SlitBarcodeRecord[] = currentSessionBatches.map((item) => {
      const sapMatch = !item.hasSapData && sapMasterMap ? sapMasterMap.get(item.batch.trim().toUpperCase()) : null;
      const cleanConditionText =
        item.conditionText && !item.conditionText.includes("รับงานหน้าเครื่อง")
          ? item.conditionText
          : sapMatch?.conditionText || "รับเข้าคลังเรียบร้อย";
      if (sapMatch) {
        return {
          ...item,
          hasSapData: true,
          salesDoc: sapMatch.salesDoc,
          materialNo: sapMatch.materialNo,
          certThickness: sapMatch.certThickness,
          targetThickness: sapMatch.targetThickness,
          width: sapMatch.width,
          weightKg: sapMatch.weightKg,
          unrestricted: sapMatch.unrestricted,
          qualityClass: sapMatch.qualityClass,
          grade: sapMatch.grade,
          manufacturer: sapMatch.manufacturer,
          description: sapMatch.description,
          coilNo: sapMatch.coilNo,
          conditionText: cleanConditionText,
          location: finalLocation,
          storageLocation: finalLocation,
          machine: item.machine || finalizedMachine,
          scannedBy: item.scannedBy || currentActorName,
          ...(cleanTransferDocNo ? { transferDocNo: cleanTransferDocNo } : {}),
          status: "Inbound Completed",
        };
      }
      return {
        ...item,
        conditionText: cleanConditionText,
        location: finalLocation,
        storageLocation: finalLocation,
        machine: item.machine || finalizedMachine,
        scannedBy: item.scannedBy || currentActorName,
        ...(cleanTransferDocNo ? { transferDocNo: cleanTransferDocNo } : {}),
        status: "Inbound Completed",
      };
    });

    if (activeMode === "inbound") {
      if (isValidWarehouseBasketLocation(finalLocation)) {
        const { bId, rId, basketId } = parseWarehouseBasketLocation(finalLocation);
        ensureBasketInMasterLayout(bId, rId, basketId);
      }
      committedBatches.forEach((item) => {
        removeCoilByBatch(item.batch);
      });
      setInboundList((prev) => {
        let updated = [...prev];
        for (const item of committedBatches) {
          const bKey = item.batch.trim().toUpperCase();
          const idx = updated.findIndex((r) => r.batch && r.batch.trim().toUpperCase() === bKey);
          if (idx !== -1) {
            updated[idx] = mergeSlitBarcodeRecords(updated[idx], item, sapMasterMap);
          } else {
            updated.unshift(item);
          }
        }
        return updated;
      });
      await batchSaveInboundToCloud(committedBatches);
      setStockCurrentPage(1);
    } else {
      setOutboundList((prev) => {
        let updated = [...prev];
        for (const item of committedBatches) {
          const bKey = item.batch.trim().toUpperCase();
          const idx = updated.findIndex((r) => r.batch && r.batch.trim().toUpperCase() === bKey);
          if (idx !== -1) {
            updated[idx] = mergeSlitBarcodeRecords(updated[idx], item, sapMasterMap);
          } else {
            updated.unshift(item);
          }
        }
        return updated;
      });
      await batchSaveOutboundToCloud(committedBatches);
    }

    const committedLayer = activeMode === "inbound" ? selectedLocationLayer : null;

    setSelectedLocation(finalLocation);
    setIsLocationModalOpen(false);
    setIsLocationCameraActive(false);
    setLocationScanError(null);
    setLocationLayerPrompt(null);
    setSelectedLocationLayer(null);

    // Auto-expand summary table so employee can inspect the committed batches
    setIsTableCollapsed(false);
    setCurrentPage(1);

    if (soundEnabled) playScanSound(true);

    // Log transaction
    onLogTransaction?.(
      `Confirmed Inbound: Machine ${finalizedMachine}, ${committedBatches.length} Batches (${totalKg.toLocaleString()} kg) stored to Location ${finalLocation}${
        committedLayer ? ` (Layer ${committedLayer})` : ""
      }${cleanTransferDocNo ? ` [Transfer Doc: ${cleanTransferDocNo}]` : ""}`,
      `INBOUND-${Date.now()}`,
      "Completed"
    );

    // Single Success Notification
    showSuccessAlert(
      isThai ? "บันทึกจัดเก็บสำเร็จ!" : "Stored Successfully!",
      isThai
        ? `บันทึกจัดเก็บเหล็กสลิตจำนวน ${committedBatches.length} รายการ (${totalKg.toLocaleString()} kg / ${totalTon} ตัน) เข้า Location [${finalLocation}]${
            committedLayer ? ` (ชั้นที่ ${committedLayer})` : ""
          }${cleanTransferDocNo ? ` · เลขที่ใบโอนย้าย: ${cleanTransferDocNo}` : ""} เรียบร้อยแล้ว`
        : `Successfully stored ${committedBatches.length} items (${totalKg.toLocaleString()} kg / ${totalTon} tons) to [${finalLocation}]${
            committedLayer ? ` (Layer ${committedLayer})` : ""
          }${cleanTransferDocNo ? ` · Transfer Doc: ${cleanTransferDocNo}` : ""}.`
    );

    // Clear session
    setCurrentSessionBatches([]);
    setInboundTransferDocNo("");
    setSelectedBatchIds([]);
    setLocationBarcode("");
  };

  // Confirm Inbound & Trigger Location Modal
  const handleConfirmInbound = () => {
    if (inboundList.length === 0) return;
    setLocationBarcode(selectedLocation ? stripLocationLayerSuffix(selectedLocation) : "");
    setSelectedLocationLayer(null);
    setLocationLayerPrompt(null);
    setLocationScanError(null);
    setIsLocationModalOpen(true);
  };

  // Close SweetAlert and reset ready for next cycle while preserving summary table
  const handleCloseSweetAlert = () => {
    // Log transaction
    onLogTransaction?.(
      `Confirmed Inbound: Machine ${sweetAlertData.machine}, ${sweetAlertData.batchCount} Batches (${sweetAlertData.totalWeightKg.toLocaleString()} kg) stored to Location ${sweetAlertData.location}`,
      `INBOUND-${Date.now()}`,
      "Completed"
    );

    // Reset machine selection ready for next cycle while keeping records in summary table
    setSelectedMachine(null);
    setSweetAlertData((prev) => ({ ...prev, isOpen: false }));
    setScanStatus(null);
  };

  // Filtered rows for current view
  const filteredList = useMemo(() => {
    const extractDateYMD = (rawTs?: string): string => {
      if (!rawTs) return "";
      const s = rawTs.trim();
      if (!s || s === "-") return "";
      const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (mIso) {
        let y = parseInt(mIso[1], 10);
        if (y > 2400) y -= 543;
        return `${y}-${String(parseInt(mIso[2], 10)).padStart(2, "0")}-${String(parseInt(mIso[3], 10)).padStart(2, "0")}`;
      }
      const mDmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
      if (mDmy) {
        let y = parseInt(mDmy[3], 10);
        if (y > 2400) y -= 543;
        return `${y}-${String(parseInt(mDmy[2], 10)).padStart(2, "0")}-${String(parseInt(mDmy[1], 10)).padStart(2, "0")}`;
      }
      return "";
    };

    const query = searchKeyword.trim().toLowerCase();
    return currentList.filter((r) => {
      if (activeMode === "movement_history" && historyDateFilter) {
        const recDateYMD = extractDateYMD(r.scanTimestamp);
        if (recDateYMD !== historyDateFilter) return false;
      }
      if (!query) return true;
      return (
        r.batch.toLowerCase().includes(query) ||
        getOrderNoForRecord(r).toLowerCase().includes(query) ||
        (r.transferDocNo || "").toLowerCase().includes(query) ||
        (r.grade || "").toLowerCase().includes(query) ||
        (r.manufacturer || "").toLowerCase().includes(query) ||
        (r.location || "").toLowerCase().includes(query) ||
        (getPreviousLocationForRecord(r) || "").toLowerCase().includes(query) ||
        (r.machine || "").toLowerCase().includes(query)
      );
    });
  }, [currentList, searchKeyword, historyDateFilter, activeMode, pickLists, movementHistoryList]);

  // Calculate metrics
  const totalWeightKg = useMemo(() => {
    return filteredList.reduce((sum, item) => sum + (item.weightKg || 0), 0);
  }, [filteredList]);

  const totalWeightTon = (totalWeightKg / 1000).toFixed(3);

  // Pagination calculations per AGENT.MD
  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = (validCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredList.length);
  const paginatedList = useMemo(() => {
    return filteredList.slice(startIndex, endIndex);
  }, [filteredList, startIndex, endIndex]);

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
    }
  };

  return (
    <div
      className={
        activeMode === "location_3d"
          ? "slit-film-management flex-1 min-h-0 flex flex-col overflow-hidden relative"
          : "slit-film-management space-y-2 sm:space-y-2.5 pb-16 sm:pb-0 relative"
      }
    >
      {notificationToast && (
        <div className="fixed top-5 right-5 z-[100] max-w-md animate-fade-in shadow-2xl rounded-xl p-3 sm:p-4 bg-emerald-600 text-white flex items-center justify-between gap-3 border border-emerald-400">
          <div className="flex items-center gap-2">
            <div className="p-1 rounded-lg bg-white/20 flex-shrink-0">
              <CheckCircle2 size={18} className="text-white" />
            </div>
            <p className="text-xs sm:text-sm font-bold">{notificationToast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setNotificationToast(null)}
            className="p-1 hover:bg-white/20 rounded text-emerald-100 hover:text-white flex-shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* 1. Mode Switcher & Action Bar (SAP Fiori Style) - Hidden on Mobile (<640px), Visible on Desktop (>=640px) */}
      {activeMode !== "movement_history" && activeMode !== "relocate_layout" && activeMode !== "stock_balance" && activeMode !== "space_management" && activeMode !== "location_3d" && activeMode !== "daily_report" && activeMode !== "equipment_inspection" && activeMode !== "workforce_management" && activeMode !== "transfer_car_report" && activeMode !== "tmt_recheck" && activeMode !== "tmt_recheck_report" && (
        <div className="hidden sm:flex w-full box-border sm:flex-nowrap items-center justify-between gap-2 p-2 rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-xs max-w-full overflow-x-auto slit-top-action-bar">
          <div
            role="tablist"
            className="grid grid-cols-4 sm:flex sm:flex-initial items-center gap-1.5 w-full sm:w-auto flex-1 max-w-full min-w-0"
          >
            {canAccessSlitInboundOutbound && (
              <>
            {/* Inbound Mode Tab (+ รับเข้า) */}
            <button
              type="button"
              role="tab"
              onClick={() => setActiveMode("inbound")}
              className={`col-span-1 w-full sm:w-auto flex-1 sm:flex-initial min-w-0 overflow-hidden ${
                activeMode === "inbound" ? FIORI_BTN_SUCCESS : FIORI_BTN_SECONDARY
              }`}
              title={isThai ? "+ รับเข้า" : "+ Inbound"}
            >
              <ArrowDownRight size={14} className="flex-shrink-0" />
              <span
                className="whitespace-nowrap overflow-hidden text-ellipsis truncate min-w-0"
                style={{ whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}
              >
                {isThai ? "+ รับเข้า" : "+ Inbound"}
              </span>
              {inboundList.length > 0 && (
                <span
                  className={`flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-bold leading-none ${
                    activeMode === "inbound" ? "bg-white/20 text-white" : "bg-[#e8f5ee] text-[#107e3e] dark:bg-emerald-950/60 dark:text-emerald-300"
                  }`}
                >
                  {inboundList.length}
                </span>
              )}
            </button>

            {/* Outbound Mode Tab (- เตรียมเบิก) */}
            <button
              type="button"
              role="tab"
              onClick={() => setActiveMode("outbound")}
              className={`col-span-1 w-full sm:w-auto flex-1 sm:flex-initial min-w-0 overflow-hidden ${
                activeMode === "outbound" ? FIORI_BTN_CRITICAL : FIORI_BTN_SECONDARY
              }`}
              title={isThai ? "- เตรียมเบิก" : "- Outbound"}
            >
              <ArrowUpRight size={14} className="flex-shrink-0" />
              <span
                className="whitespace-nowrap overflow-hidden text-ellipsis truncate min-w-0"
                style={{ whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}
              >
                {isThai ? "- เตรียมเบิก" : "- Outbound"}
              </span>
              {outboundPickLists.length > 0 && (
                <span
                  className={`flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-bold leading-none ${
                    activeMode === "outbound" ? "bg-white/20 text-white" : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                  }`}
                >
                  {outboundPickLists.length}
                </span>
              )}
            </button>

            {/* Machine Issue Mode Tab (จ่ายหน้าเครื่อง) */}
            <button
              type="button"
              role="tab"
              onClick={() => setActiveMode("operator_receive")}
              className={`col-span-1 w-full sm:w-auto flex-1 sm:flex-initial min-w-0 overflow-hidden ${
                activeMode === "operator_receive" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY
              }`}
              title={isThai ? "จ่ายหน้าเครื่อง" : "Machine Issue"}
            >
              <Cpu size={14} className="flex-shrink-0" />
              <span
                className="whitespace-nowrap overflow-hidden text-ellipsis truncate min-w-0"
                style={{ whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}
              >
                {isThai ? "จ่ายหน้าเครื่อง" : "Machine Issue"}
              </span>
              {pickLists.filter((o) => o.status === "completed" || o.status === "in_progress").length > 0 && (
                <span
                  className={`flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-bold leading-none ${
                    activeMode === "operator_receive" ? "bg-white/20 text-white" : "bg-[#edf7fb] text-[#075985] dark:bg-sky-950/60 dark:text-sky-300"
                  }`}
                >
                  {pickLists.filter((o) => o.status === "completed" || o.status === "in_progress").length}
                </span>
              )}
            </button>
              </>
            )}

            {/* Return to Warehouse Mode Tab (↩ คืนคลัง) */}
            {canAccessSlitReturn && (
            <button
              type="button"
              role="tab"
              onClick={() => setActiveMode("return_warehouse")}
              className={`col-span-1 w-full sm:w-auto flex-1 sm:flex-initial min-w-0 overflow-hidden ${
                activeMode === "return_warehouse"
                  ? `${FIORI_BTN_BASE} border-[#c2410c] bg-[#c2410c] text-white hover:bg-[#9a3412] hover:border-[#9a3412]`
                  : FIORI_BTN_SECONDARY
              }`}
              title={isThai ? "↩ คืนคลัง" : "↩ Return"}
            >
              <RotateCcw size={14} className="flex-shrink-0" />
              <span
                className="whitespace-nowrap overflow-hidden text-ellipsis truncate min-w-0"
                style={{ whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}
              >
                {isThai ? "↩ คืนคลัง" : "↩ Return"}
              </span>
              {returnableBatches.length > 0 && (
                <span
                  className={`flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono font-bold leading-none ${
                    activeMode === "return_warehouse" ? "bg-white/20 text-white" : "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300"
                  }`}
                >
                  {returnableBatches.length}
                </span>
              )}
            </button>
            )}
          </div>

          {/* Utilities: Cloudflare D1 Badge, Cloud Status, Sound & Reset */}
          <div className="flex items-center gap-1.5 ml-auto flex-shrink-0 pt-1 sm:pt-0">
            <span
              className="hidden xl:inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-[4px] text-[11px] font-semibold bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/60 text-sky-700 dark:text-sky-300 whitespace-nowrap"
              title="ฐานข้อมูลกลาง Cloudflare D1 สำหรับเหล็กสลิต / ฟิล์ม"
            >
              <Database size={12} />
              <span>Cloudflare D1</span>
            </span>

            <button
              type="button"
              onClick={() => {
                const nextState = !isCloudRealtime;
                setCloudRealtimeEnabled(nextState);
                setIsCloudRealtime(nextState);
                showToast(
                  nextState
                    ? isThai
                      ? "เปิดโหมด Cloud Real-time (ซิงค์ข้อมูลอัตโนมัติ)"
                      : "Cloud Real-time ON"
                    : isThai
                    ? "ปิดโหมด Cloud Real-time (ดึงข้อมูลเฉพาะเมื่อกดโหลดหรือเปลี่ยนหน้า เพื่อประหยัดโควต้า Read)"
                    : "Cloud Real-time OFF (Fetch on demand)",
                  nextState ? "success" : "info"
                );
              }}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-[12px] py-[6px] !text-[13px] font-semibold leading-tight whitespace-nowrap shrink-0 select-none cursor-pointer transition-colors ${
                isCloudRealtime
                  ? "bg-[#edf7f1] dark:bg-emerald-950/40 border-[#107e3e]/40 dark:border-emerald-800/60 text-[#107e3e] dark:text-emerald-400 hover:bg-[#dff2e7] dark:hover:bg-emerald-900/50"
                  : "border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f]"
              }`}
              title={
                isCloudRealtime
                  ? isThai
                    ? "คลิกเพื่อปิด Cloud Real-time (สลับไปใช้ getDocs เมื่อกดโหลดหรือเปลี่ยนหน้า)"
                    : "Click to turn OFF Cloud Real-time (use getDocs on demand)"
                  : isThai
                  ? "คลิกเพื่อเปิด Cloud Real-time (ซิงค์ข้อมูลแบบสด)"
                  : "Click to turn ON Cloud Real-time"
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isCloudRealtime ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                }`}
              />
              <span className="hidden sm:inline">
                {isCloudLoading
                  ? isThai
                    ? "กำลังโหลด Cloud..."
                    : "Syncing Cloud..."
                  : isCloudRealtime
                  ? "Cloud Real-time"
                  : "Cloud Real-time: OFF"}
              </span>
              <span className="sm:hidden">{isCloudRealtime ? "Cloud" : "Cloud OFF"}</span>
            </button>

            {!isCloudRealtime && (
              <button
                type="button"
                onClick={() => {
                  invalidateSlitMemoryCache();
                  setManualRefreshTick((t) => t + 1);
                  showToast(
                    isThai ? "กำลังดึงข้อมูลล่าสุดจาก Cloud..." : "Fetching latest data from Cloud...",
                    "info"
                  );
                }}
                className={`${FIORI_BTN_SECONDARY} px-[12px] !text-[13px]`}
                title={isThai ? "ดึงข้อมูลล่าสุดจาก Cloud (getDocs)" : "Reload Cloud Data (getDocs)"}
              >
                <RefreshCw size={14} className={isCloudLoading ? "animate-spin" : ""} />
                <span className="hidden sm:inline">{isThai ? "โหลดข้อมูล" : "Reload"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`${FIORI_BTN_SECONDARY} px-[12px] !text-[13px]`}
              title={isThai ? "เปิด/ปิดเสียงสแกน" : "Toggle Sound"}
            >
              {soundEnabled ? <Volume2 size={14} className="text-[#107e3e] dark:text-emerald-400" /> : <VolumeX size={14} className="text-slate-400" />}
              <span className="hidden sm:inline">{soundEnabled ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                Swal.fire({
                  title: isThai ? "ล้างข้อมูลธุรกรรมทั้งหมด?" : "Reset All Transactions?",
                  text: isThai ? "การดำเนินการนี้จะลบข้อมูลรับเข้า จ่ายออก และประวัติทั้งหมด เพื่อเริ่มทดสอบใหม่" : "This will clear all inbound, outbound, and history data for fresh testing.",
                  icon: "warning",
                  showCancelButton: true,
                  confirmButtonText: isThai ? "ล้างข้อมูล" : "Reset",
                  cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
                  confirmButtonColor: "#dc2626",
                }).then((result) => {
                  if (result.isConfirmed) {
                    clearLegacySlitLocalStorage();
                    localStorage.removeItem(STORAGE_KEY_SAP_MASTER);
                    resetAllMachineStagingToEmpty();
                    setInboundList([]);
                    setOutboundList([]);
                    setPickLists([]);
                    setSapMasterMap(new Map());
                    clearAllSlitDataFromCloud().catch(console.error);
                    Swal.fire({
                      icon: "success",
                      title: isThai ? "ล้างข้อมูลสำเร็จ" : "Reset Successful",
                      timer: 1500,
                      showConfirmButton: false,
                    });
                  }
                });
              }}
              className={`${FIORI_BTN_DANGER_GHOST} px-[12px] !text-[13px]`}
              title={isThai ? "ล้างข้อมูลธุรกรรมทั้งหมดเพื่อทดสอบ" : "Reset All Transactions"}
            >
              <Trash2 size={14} />
              <span className="hidden sm:inline">{isThai ? "รีเซ็ตข้อมูล" : "Reset Data"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Daily Report View (รายงานประจำวัน) */}
      {activeMode === "daily_report" && (
        <DailyReportView
          inboundList={inboundList}
          outboundList={outboundList}
          movementHistoryList={movementHistoryList}
          pickLists={pickLists}
          sapMasterMap={sapMasterMap}
          onSelectedDateChange={setDailyReportDate}
        />
      )}

      {/* Equipment Inspection View (ตรวจสอบอุปกรณ์) */}
      {activeMode === "equipment_inspection" && (
        <EquipmentInspectionView isThai={isThai} />
      )}

      {/* Workforce Management View (จัดการกำลังพล) */}
      {activeMode === "workforce_management" && (
        <SlitWorkforceManagementView
          isThai={isThai}
          onLogTransaction={onLogTransaction}
          onNavigateToAdminShiftSchedule={onNavigateToAdminShiftSchedule}
        />
      )}

      {/* Space Management View (พื้นที่) */}
      {activeMode === "space_management" && (
        <SpaceManagementView
          isThai={isThai}
          inboundList={inboundList}
          outboundList={outboundList}
          pickLists={pickLists}
          sapMasterMap={sapMasterMap}
        />
      )}

      {/* 3D Blue Basket Location View (Location 3D ตะกร้าฟ้า) */}
      {activeMode === "location_3d" && (
        <SlitBlueBasket3DView
          isThai={isThai}
          inboundList={inboundList}
          outboundList={outboundList}
          sapMasterMap={sapMasterMap}
          onInboundRecordSaved={(savedRecord) => {
            setInboundList((prev) => {
              const idx = prev.findIndex((item) => item.id === savedRecord.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = savedRecord;
                return next;
              }
              return [savedRecord, ...prev];
            });
          }}
          onInboundRecordDeleted={(recordId) => {
            setInboundList((prev) => prev.filter((item) => item.id !== recordId));
          }}
          onLogTransaction={(action, details) => {
            onLogTransaction?.(action, details, "Success");
          }}
        />
      )}

      {/* Transfer Car Monthly Report View (รายงาน Transfer Car ประจำเดือน TM06 & TM07) */}
      {activeMode === "transfer_car_report" && (
        <TransferCarReport
          pickLists={pickLists}
          outboundList={outboundList}
          movementHistoryList={movementHistoryList}
          sapMasterMap={sapMasterMap}
          isThai={isThai}
        />
      )}

      {/* TMT Recheck View (ระบบตรวจสอบการขึ้นสินค้า) */}
      {activeMode === "tmt_recheck" && (
        <TmtRecheckView defaultTab="officer" />
      )}

      {/* Daily Loading Inspection Report View (รายงานการขึ้นสินค้าประจำวัน) */}
      {activeMode === "tmt_recheck_report" && (
        <TmtRecheckView defaultTab="report" />
      )}

      {/* 2. Inbound Workflow: Machine Selection & External Inbound Switcher (SAP Fiori) */}
      {activeMode === "inbound" && (
        <section className="space-y-2.5">
          {/* Mode Switcher Segmented Control */}
          <div className="flex items-center gap-1.5 p-1.5 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0c1930] border border-[#b9c9d2] dark:border-[#1e3a5f]">
            <button
              type="button"
              onClick={() => setInboundSourceType("internal")}
              className={`flex-1 ${
                inboundSourceType === "internal" ? FIORI_BTN_SUCCESS : FIORI_BTN_SECONDARY
              }`}
            >
              <Cpu size={14} />
              <span className="sm:hidden">{isThai ? "รับโอนย้าย" : "Transfer In"}</span>
              <span className="hidden sm:inline">{isThai ? "รับจากเครื่องจักร (SM01 - SM04)" : "Internal Machine (SM01 - SM04)"}</span>
            </button>

            <button
              type="button"
              onClick={() => setInboundSourceType("external")}
              className={`flex-1 ${
                inboundSourceType === "external" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY
              }`}
            >
              <Truck size={14} />
              <span className="sm:hidden">{isThai ? "รับภายนอก" : "External In"}</span>
              <span className="hidden sm:inline">{isThai ? "รับเข้าภายนอก (ซื้อจากลูกค้า/Supplier)" : "External Purchase Inbound"}</span>
            </button>
          </div>

          {inboundSourceType === "internal" ? (
            <div className="p-2.5 sm:p-3 rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-xs">
              {/* Header row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200 dark:border-[#1e3a5f]/60">
                <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Cpu size={15} className="text-[#107e3e] dark:text-emerald-400" />
                  <span>
                    {isThai
                      ? `เลือกเครื่องจักรรับเข้า (${inboundMachines[0] || "SM01"} - ${inboundMachines[inboundMachines.length - 1] || "SM04"}):`
                      : `Select Inbound Machine (${inboundMachines[0] || "SM01"} - ${inboundMachines[inboundMachines.length - 1] || "SM04"}):`}
                  </span>
                </span>

                <div className="hidden sm:flex items-center gap-2">
                  <span className="text-[11px] font-mono font-medium text-slate-400">
                    {isThai ? "แตะเพื่อเริ่มสแกน" : "Tap to scan"}
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenAddInboundMachine}
                    className={FIORI_BTN_PRIMARY}
                  >
                    <Plus size={14} />
                    <span>{isThai ? "เพิ่มเครื่องใหม่" : "Add Machine"}</span>
                  </button>
                </div>
              </div>

              {/* Machine Cards in SAP Fiori Tile Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {inboundMachines.map((machineId) => {
                  const isSelected = selectedMachine === machineId;
                  const machineBatchCount = inboundList.filter((item) => item.machine === machineId).length;
                  const isCustomMachine = !AVAILABLE_MACHINES.includes(machineId);

                  return (
                    <button
                      key={machineId}
                      type="button"
                      onClick={() => handleSelectMachineAndOpenScanner(machineId)}
                      className={`group relative flex flex-col items-center justify-center py-2.5 px-3 rounded-[4px] border transition-colors cursor-pointer min-h-[76px] ${
                        isSelected
                          ? "bg-[#107e3e] text-white border-[#107e3e] dark:bg-emerald-600 dark:border-emerald-500 shadow-xs"
                          : "bg-white dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-800 dark:text-slate-100 hover:border-[#087eaf] hover:bg-[#edf7fb] dark:hover:bg-[#152646]"
                      }`}
                    >
                      {isCustomMachine && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => handleDeleteInboundMachine(machineId, e)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              handleDeleteInboundMachine(machineId, e as unknown as React.MouseEvent);
                            }
                          }}
                          title={isThai ? `ลบเครื่อง ${machineId}` : `Remove ${machineId}`}
                          className={`absolute top-1.5 left-1.5 p-1 rounded-[4px] transition-colors ${
                            isSelected
                              ? "text-emerald-100 hover:bg-white/20 hover:text-white"
                              : "text-slate-400 hover:bg-rose-100 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400"
                          }`}
                        >
                          <Trash2 size={12} />
                        </span>
                      )}

                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className={`text-[11px] font-semibold ${isSelected ? "text-emerald-100" : "text-slate-500 dark:text-slate-400"}`}>
                          {isThai ? "เครื่องจักร" : "Machine"}
                        </span>
                        {machineBatchCount > 0 && (
                          <span className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono font-bold leading-none ${isSelected ? "bg-white/20 text-white" : "bg-[#e8f5ee] dark:bg-emerald-950 text-[#107e3e] dark:text-emerald-300"}`}>
                            {machineBatchCount}
                          </span>
                        )}
                      </div>

                      <div className={`text-lg sm:text-xl font-black font-mono tracking-tight leading-none ${isSelected ? "text-white" : "text-[#075985] dark:text-[#38bdf8]"}`}>
                        {machineId}
                      </div>

                      <div className={`text-[12px] font-semibold mt-1.5 flex items-center gap-1 ${isSelected ? "text-emerald-100" : "text-[#087eaf] dark:text-[#38bdf8]"}`}>
                        <Barcode size={13} />
                        <span>{isThai ? "แตะเพื่อสแกน" : "Scan"}</span>
                      </div>

                      {isSelected && (
                        <div className="absolute top-1.5 right-1.5 p-0.5 rounded-[3px] bg-white/25 text-white">
                          <Check size={11} />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

          {/* Add New Inbound Machine Modal */}
          {isAddInboundMachineOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in"
              onMouseDown={() => setIsAddInboundMachineOpen(false)}
            >
              <div
                className="w-full max-w-sm rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="p-3.5 sm:p-4 border-b flex items-center justify-between bg-[#f5f7fa] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f]">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                      <Cpu size={16} />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isThai ? "เพิ่มเครื่องจักรรับเข้าใหม่" : "Add New Inbound Machine"}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddInboundMachineOpen(false)}
                    className={FIORI_BTN_ICON_SECONDARY}
                    aria-label={isThai ? "ปิด" : "Close"}
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleAddInboundMachineSubmit} className="p-4 space-y-3">
                  {addInboundMachineError && (
                    <div className="p-2.5 rounded-[4px] bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                      <AlertTriangle size={15} className="flex-shrink-0" />
                      <span>{addInboundMachineError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      {isThai ? "รหัสเครื่องจักร (Machine ID):" : "Machine ID:"}
                    </label>
                    <input
                      type="text"
                      value={newInboundMachineCode}
                      onChange={(e) => {
                        setNewInboundMachineCode(e.target.value.toUpperCase());
                        if (addInboundMachineError) setAddInboundMachineError(null);
                      }}
                      placeholder={isThai ? "เช่น SM05, SM06..." : "e.g. SM05, SM06..."}
                      autoFocus
                      maxLength={12}
                      className={`w-full px-3 font-mono font-bold tracking-wider ${FIORI_CONTROL_INPUT}`}
                    />
                  </div>

                  <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-[#1e3a5f]">
                    <button
                      type="button"
                      onClick={() => setIsAddInboundMachineOpen(false)}
                      className={FIORI_BTN_SECONDARY}
                    >
                      {isThai ? "ยกเลิก" : "Cancel"}
                    </button>
                    <button
                      type="submit"
                      className={FIORI_BTN_PRIMARY}
                    >
                      <Plus size={14} />
                      <span>{isThai ? "บันทึกเพิ่มเครื่อง" : "Add Machine"}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Quick Rescan Launcher when Machine is already selected */}
          {selectedMachine && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-[#1e3a5f]/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] text-slate-600 dark:text-slate-300 font-medium">
                <CheckCircle2 size={15} className="text-[#107e3e] dark:text-emerald-400" />
                <span>
                  {isThai
                    ? `เครื่องปัจจุบัน: [ ${selectedMachine} ] · Location: [ ${selectedLocation} ]`
                    : `Machine: [ ${selectedMachine} ] · Location: [ ${selectedLocation} ]`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setBarcodeInput("");
                  setScanStatus(null);
                  setIsScannerModalOpen(true);
                }}
                className={FIORI_BTN_SUCCESS}
              >
                <Barcode size={14} />
                <span>{isThai ? `+ สแกนต่อ [ ${selectedMachine} ]` : `+ Scan [ ${selectedMachine} ]`}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
            /* External Purchase Inbound Form Panel */
            <div className="space-y-2.5">
              {/* Top-Most Primary Camera Viewfinder for External Inbound Location */}
              {isExternalLocationCameraActive && (
                <div
                  ref={externalLocationCameraBoxRef}
                  className="w-full max-w-md mx-auto rounded-xl bg-white dark:bg-[#0c1930] border border-cyan-300 dark:border-[#1e3a5f] p-2 shadow-sm"
                >
                  <CameraBarcodeScanner
                    isThai={isThai}
                    placeholderText={
                      isThai
                        ? "เล็งกล้องไปที่บาร์โค้ด Location จัดเก็บ (เช่น H2/A1)"
                        : "Aim camera at storage Location barcode (e.g. H2/A1)"
                    }
                    onScan={(decoded) => {
                      const cleaned = normalizeScannedLocationBarcode(cleanBarcode(decoded));
                      if (!cleaned) return;
                      handleExternalLocationBarcodeChange(cleaned, true);
                      setIsExternalLocationCameraActive(false);
                      if (soundEnabled) playScanSound(true);
                    }}
                    onClose={() => {
                      setIsExternalLocationCameraActive(false);
                      setTimeout(() => {
                        externalLocationInputRef.current?.focus();
                      }, 100);
                    }}
                  />
                </div>
              )}

              {/* Top-Most Primary Camera Viewfinder for External Inbound Batch (1D Barcode Only) */}
              {isExternalCameraActive && !isExternalLocationCameraActive && (
                <div
                  ref={externalCameraBoxRef}
                  className="w-full max-w-md mx-auto rounded-xl bg-white dark:bg-[#0c1930] border border-purple-200 dark:border-[#1e3a5f] p-2 shadow-sm"
                >
                  <CameraBarcodeScanner
                    isThai={isThai}
                    barcodeOnly
                    placeholderText={
                      isThai
                        ? "เล็งกล้องไปที่บาร์โค้ด Batch 10 หลัก (1D)"
                        : "Aim at the 10-digit Batch 1D barcode"
                    }
                    onScan={(decoded) => {
                      const cleaned = cleanBarcode(decoded).toUpperCase();
                      if (!cleaned) return;
                      setExternalBatchInput(cleaned);
                      if (externalBatchError) setExternalBatchError(null);
                      setIsExternalCameraActive(false);
                      if (soundEnabled) playScanSound(true);
                      setTimeout(() => {
                        externalBatchInputRef.current?.focus();
                      }, 100);
                    }}
                    onClose={() => {
                      setIsExternalCameraActive(false);
                      setTimeout(() => {
                        externalBatchInputRef.current?.focus();
                      }, 100);
                    }}
                  />
                </div>
              )}

              <div className="px-3 py-3 sm:px-[18px] sm:py-3.5 rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-[#1e3a5f] pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
                    <Truck size={18} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {isThai ? "รับเข้าภายนอก (ซื้อจากลูกค้า / Supplier)" : "External Purchase Inbound"}
                  </h3>
                </div>

                <span className="px-2 py-0.5 rounded-[4px] text-[11px] font-mono font-bold bg-[#edf7fb] dark:bg-sky-950 text-[#075985] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
                  EXTERNAL
                </span>
              </div>

              {externalScannedSuccessToast && (
                <div className="p-2.5 rounded-[4px] bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-fade-in">
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                  <span>{externalScannedSuccessToast}</span>
                </div>
              )}

              {externalBatchError && (
                <div className="p-2.5 rounded-[4px] bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle size={16} className="text-rose-500 shrink-0" />
                  <span>{externalBatchError}</span>
                </div>
              )}

              <form onSubmit={handleConfirmExternalInbound} className="space-y-3">
                {/* 1. Batch Barcode Input (Top) */}
                <div className="space-y-2">
                  <label
                    htmlFor="external-batch-barcode-input"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    {isThai ? (
                      <>
                        <span className="sm:hidden">สแกน Batch</span>
                        <span className="hidden sm:inline">สแกนหรือกรอกรหัส Batch 10 หลัก (10-Digit Batch Code):</span>
                      </>
                    ) : (
                      <>
                        <span className="sm:hidden">Scan Batch</span>
                        <span className="hidden sm:inline">Scan/Enter 10-Digit Batch Code:</span>
                      </>
                    )}
                  </label>
                  <div className="relative flex items-center gap-2">
                    <input
                      id="external-batch-barcode-input"
                      ref={externalBatchInputRef}
                      type="text"
                      value={externalBatchInput}
                      onChange={(e) => {
                        setExternalBatchInput(e.target.value.toUpperCase());
                        if (externalBatchError) setExternalBatchError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && externalBatchInput.trim() && !externalLocationInput.trim()) {
                          e.preventDefault();
                          externalLocationInputRef.current?.focus();
                          if (soundEnabled) playScanSound(true);
                        }
                      }}
                      placeholder={isThai ? "เช่น 26SL00189A หรือ CH00227080..." : "e.g. 26SL00189A..."}
                      maxLength={12}
                      className={`flex-1 min-w-0 min-h-[40px] sm:min-h-[36px] px-3 font-mono tracking-wider ${FIORI_CONTROL_INPUT}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsExternalLocationCameraActive(false);
                        setIsExternalCameraActive((prev) => !prev);
                      }}
                      className={
                        isExternalCameraActive
                          ? `${FIORI_BTN_DANGER_GHOST} min-h-[40px] sm:min-h-[36px]`
                          : `${FIORI_BTN_PRIMARY} min-h-[40px] sm:min-h-[36px]`
                      }
                    >
                      <Camera size={14} className="shrink-0" />
                      <span>
                        {isExternalCameraActive
                          ? isThai
                            ? "ปิดกล้อง"
                            : "Close"
                          : isThai
                          ? "สแกน Batch"
                          : "Scan Batch"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Live SAP Spec Preview Card */}
                {externalBatchInput.trim().length >= 8 && (() => {
                  const matched = sapMasterMap.get(cleanBarcode(externalBatchInput).toUpperCase());
                  return (
                    <div className="p-2.5 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0c1930] border border-[#b9c9d2] dark:border-[#1e3a5f] text-xs font-mono space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-600 dark:text-slate-400">
                          {isThai ? "ข้อมูล spec จาก SAP Master:" : "SAP Master Spec:"}
                        </span>
                        {matched ? (
                          <span className="px-1.5 py-0.5 rounded-[3px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                            {isThai ? "พบในระบบ SAP" : "Matched"}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded-[3px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">
                            {isThai ? "ไม่พบใน SAP (จะบันทึกเริ่มต้น)" : "Not in SAP"}
                          </span>
                        )}
                      </div>
                      {matched && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px] text-slate-800 dark:text-slate-200 font-bold">
                          <div>เกรด: <span className="text-[#075985] dark:text-[#38bdf8]">{matched.grade || "-"}</span></div>
                          <div>ความหนา: <span className="text-[#075985] dark:text-[#38bdf8]">{matched.certThickness || "-"}</span></div>
                          <div>ความกว้าง: <span className="text-[#075985] dark:text-[#38bdf8]">{matched.width || "-"}</span></div>
                          <div>น้ำหนัก: <span className="text-[#075985] dark:text-[#38bdf8]">{(matched.weightKg || 0).toLocaleString()} kg</span></div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* 2. Storage Location Barcode Scanner (Below Batch, Single Scan Button) */}
                <div className="px-3 py-2.5 sm:px-[16px] sm:py-3 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0c1930] border border-[#b9c9d2] dark:border-[#1e3a5f] space-y-2.5">
                  <label
                    htmlFor="external-location-barcode-input"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                  >
                    <Barcode size={15} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                    <span>
                      {isThai ? "สแกนบาร์โค้ด Location จัดเก็บ:" : "Scan Location Barcode:"}
                    </span>
                    <span className="text-[10px] text-rose-500 font-bold uppercase shrink-0">
                      {isThai ? "* บังคับ" : "* Req"}
                    </span>
                  </label>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        id="external-location-barcode-input"
                        ref={externalLocationInputRef}
                        type="text"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        value={externalLocationInput}
                        onChange={(e) => handleExternalLocationBarcodeChange(e.target.value, false)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && externalLocationInput.trim()) {
                            e.preventDefault();
                            if (!externalLocationInfo?.isSingleTierOnly && !externalLocationLayer) {
                              externalLocationInputRef.current?.blur();
                              setExternalLocationLayerPrompt(
                                isThai
                                  ? `สแกน Location [${externalLocationInfo?.baseCode || stripLocationLayerSuffix(externalLocationInput)}] แล้ว — กรุณาเลือกชั้นที่วางก่อนบันทึก`
                                  : `Location [${externalLocationInfo?.baseCode || stripLocationLayerSuffix(externalLocationInput)}] scanned — please select a stack layer.`
                              );
                            }
                            if (soundEnabled) playScanSound(true);
                          }
                        }}
                        placeholder={
                          isThai
                            ? "เช่น H2/A1, F-A01..."
                            : "e.g. H2/A1, F-A01..."
                        }
                        className="w-full min-h-[40px] sm:min-h-[38px] pl-3 pr-9 py-2 text-base font-mono font-bold tracking-wider rounded-[6px] bg-white dark:bg-[#0c1930] border-2 border-[#087eaf] dark:border-cyan-500 text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:font-normal placeholder:text-sm placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-4 focus:ring-cyan-500/20"
                      />
                      {externalLocationInput.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setExternalLocationInput("");
                            setExternalLocationLayer(null);
                            setExternalLocationLayerPrompt(null);
                            if (externalBatchError) setExternalBatchError(null);
                            setTimeout(() => externalLocationInputRef.current?.focus(), 40);
                          }}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[30px] min-h-[30px] flex items-center justify-center rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title={isThai ? "ล้างเพื่อสแกน Location ใหม่" : "Clear Location"}
                          aria-label={isThai ? "ล้าง Location" : "Clear Location"}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsExternalCameraActive(false);
                        setIsExternalLocationCameraActive((prev) => !prev);
                      }}
                      className={
                        isExternalLocationCameraActive
                          ? `${FIORI_BTN_DANGER_GHOST} min-h-[40px] sm:min-h-[38px]`
                          : `${FIORI_BTN_SECONDARY} min-h-[40px] sm:min-h-[38px]`
                      }
                    >
                      <Camera size={14} className="shrink-0" />
                      <span>
                        {isExternalLocationCameraActive
                          ? isThai
                            ? "ปิดกล้อง"
                            : "Close"
                          : isThai
                          ? "สแกน Location"
                          : "Scan Location"}
                      </span>
                    </button>
                  </div>

                  {/* Decoded Location Summary & Stack Layer Selection */}
                  {externalLocationInfo && (
                    <div className="space-y-2.5 pt-0.5 animate-fade-in">
                      {/* Human-Readable Decoded Location Badge */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-[4px] bg-white dark:bg-[#111e38] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                        <div className="flex items-center gap-1.5 min-w-0 text-xs font-bold text-slate-700 dark:text-slate-200">
                          <MapPin size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                          <span className="truncate">{externalLocationInfo.summaryText}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-[3px] font-mono text-[11px] font-black border shrink-0 ${
                            externalLocationInfo.isSingleTierOnly || externalLocationLayer
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                          }`}
                        >
                          {externalLocationInfo.isSingleTierOnly
                            ? externalLocationInfo.baseCode
                            : externalLocationLayer
                            ? buildFinalLocationWithLayer(externalLocationInput, externalLocationLayer)
                            : isThai
                            ? "รอเลือกชั้น"
                            : "Choose Layer"}
                        </span>
                      </div>

                      {/* Stack Layer Selection (L1 / L2) for 2-Tier Baskets */}
                      {!externalLocationInfo.isSingleTierOnly && (
                        <div className="p-2.5 rounded-[6px] bg-white dark:bg-[#111e38] border border-cyan-400/70 dark:border-cyan-500/40 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                              <Layers size={14} className="text-cyan-500" />
                              <span>{isThai ? "เลือกชั้นที่วาง:" : "Select Stack Layer:"}</span>
                              <span className="text-[10px] text-rose-500 font-extrabold">
                                {isThai ? "* เลือกก่อนบันทึก" : "* Required"}
                              </span>
                            </span>
                          </div>

                          {externalLocationLayerPrompt && !externalLocationLayer && (
                            <div className="px-2.5 py-1.5 rounded-md bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-300/80 dark:border-cyan-700/60 text-cyan-800 dark:text-cyan-200 text-[11px] font-semibold flex items-center gap-1.5">
                              <Info size={13} className="shrink-0 text-cyan-600 dark:text-cyan-400" />
                              <span>{externalLocationLayerPrompt}</span>
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-2">
                            {([1, 2] as const).map((layerNum) => {
                              const isL2BlockedByEmptyL1 =
                                layerNum === 2 &&
                                Boolean(
                                  externalLocationLayerStats?.isBlueBasket &&
                                    externalLocationLayerStats.layer1.count === 0
                                );
                              const isSelected =
                                !isL2BlockedByEmptyL1 &&
                                externalLocationLayer === layerNum;
                              const stats =
                                layerNum === 1
                                  ? externalLocationLayerStats?.layer1
                                  : externalLocationLayerStats?.layer2;
                              const existingCount = stats?.count || 0;
                              const existingWidthMm = Math.round(stats?.usedWidthMm || 0);
                              const pendingBatchWidthMm =
                                externalBatchInput.trim().length >= 8
                                  ? getBatchWidthMm(cleanBarcode(externalBatchInput).toUpperCase())
                                  : 0;
                              const projectedWidthMm = Math.round(existingWidthMm + pendingBatchWidthMm);
                              const isWidthOverflow = projectedWidthMm > 2000;

                              return (
                                <button
                                  key={layerNum}
                                  type="button"
                                  disabled={isL2BlockedByEmptyL1}
                                  onClick={() => {
                                    if (isL2BlockedByEmptyL1) return;
                                    setExternalLocationLayer(layerNum);
                                    setExternalBatchError(null);
                                    setExternalLocationLayerPrompt(null);
                                  }}
                                  className={`relative p-2.5 rounded-lg border-2 text-left transition-all ${
                                    isL2BlockedByEmptyL1
                                      ? "bg-slate-100/80 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-55 cursor-not-allowed"
                                      : isSelected
                                      ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 ring-2 ring-emerald-500/25 shadow-xs cursor-pointer active:scale-[0.98]"
                                      : "bg-white dark:bg-[#0c1930] border-slate-200 dark:border-[#1e3a5f] hover:border-cyan-400 dark:hover:border-cyan-500/70 cursor-pointer active:scale-[0.98]"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`inline-flex flex-col gap-0.5 p-1 rounded border ${
                                          isSelected
                                            ? "border-emerald-500/50 bg-emerald-500/15"
                                            : "border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800"
                                        }`}
                                      >
                                        <span
                                          className={`block w-3.5 h-1.5 rounded-[2px] ${
                                            layerNum === 2
                                              ? isL2BlockedByEmptyL1
                                                ? "bg-rose-400/60"
                                                : isSelected
                                                ? "bg-emerald-500"
                                                : "bg-cyan-500"
                                              : "bg-slate-300 dark:bg-slate-600"
                                          }`}
                                        />
                                        <span
                                          className={`block w-3.5 h-1.5 rounded-[2px] ${
                                            layerNum === 1
                                              ? isSelected
                                                ? "bg-emerald-500"
                                                : "bg-cyan-500"
                                              : "bg-slate-300 dark:bg-slate-600"
                                          }`}
                                        />
                                      </span>
                                      <div>
                                        <div
                                          className={`text-xs font-black leading-tight ${
                                            isSelected
                                              ? "text-emerald-700 dark:text-emerald-300"
                                              : "text-slate-800 dark:text-slate-100"
                                          }`}
                                        >
                                          {isThai ? `ชั้นที่ ${layerNum}` : `Layer ${layerNum}`}
                                        </div>
                                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                          {layerNum === 1
                                            ? isThai
                                              ? "ชั้นล่าง (L1)"
                                              : "Bottom (L1)"
                                            : isThai
                                            ? "ชั้นบน (L2)"
                                            : "Top (L2)"}
                                        </div>
                                      </div>
                                    </div>
                                    {isL2BlockedByEmptyL1 ? (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/40 text-[9.5px] font-extrabold shrink-0">
                                        {isThai ? "ห้ามวาง" : "Locked"}
                                      </span>
                                    ) : (
                                      isSelected && (
                                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500 text-white shrink-0">
                                          <Check size={12} className="stroke-[3]" />
                                        </span>
                                      )
                                    )}
                                  </div>

                                  <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 dark:border-[#1e3a5f] space-y-0.5">
                                    {isL2BlockedByEmptyL1 ? (
                                      <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                        {isThai ? "ชั้นล่าง (L1) ยังว่าง — วาง L1 ก่อน" : "Layer 1 empty — place L1 first"}
                                      </div>
                                    ) : (
                                      <>
                                        <div className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                                          {existingCount === 0
                                            ? isThai
                                              ? "ว่าง (0 แถบ)"
                                              : "Empty (0)"
                                            : isThai
                                            ? `มีอยู่ ${existingCount} แถบ · ${existingWidthMm.toLocaleString()}/2,000 มม.`
                                            : `${existingCount} coils · ${existingWidthMm.toLocaleString()}/2,000 mm`}
                                        </div>
                                        {isWidthOverflow && (
                                          <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                            <AlertTriangle size={11} className="shrink-0" />
                                            <span>
                                              {isThai
                                                ? `รวม ${projectedWidthMm.toLocaleString()} มม. (>2,000)`
                                                : `Total ${projectedWidthMm.toLocaleString()} mm (>2,000)`}
                                            </span>
                                          </div>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Submit button */}
                <button
                  type="submit"
                  className={`w-full min-h-[40px] sm:min-h-[38px] ${FIORI_BTN_PRIMARY}`}
                >
                  <Truck size={15} />
                  <span>{isThai ? "บันทึกรับเข้าภายนอก" : "Confirm External Inbound"}</span>
                </button>
              </form>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 2. Outbound Workflow: Direct Auto-Match Scanner + Officer Import & Inspector Machine View (SAP Fiori) */}
      {activeMode === "outbound" && (
        <section className="space-y-2.5 sm:space-y-3">
          {/* Outbound Summary KPI Strip (Unified SAP Fiori Strip — Harmonized with Admin & Manpower) */}
          <div className={OUTBOUND_PANEL}>
            <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-4 sm:divide-y-0 dark:divide-[#1e3a5f]">
              <div className={OUTBOUND_KPI_CELL}>
                <span className={OUTBOUND_KPI_LABEL}>
                  {isThai ? "ใบสั่งเบิกทั้งหมด" : "Active Orders"}
                </span>
                <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                  <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                    {outboundAutoMatchSummary.totalActiveOrders}
                  </span>
                  <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                    {isThai ? "ใบสั่ง" : "orders"}
                  </span>
                </div>
              </div>

              <div className={OUTBOUND_KPI_CELL}>
                <span className={OUTBOUND_KPI_LABEL}>
                  {isThai ? "รอเตรียมเบิก" : "Pending Orders"}
                </span>
                <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                  <span
                    className={`font-mono text-[17px] font-bold leading-tight tabular-nums ${
                      outboundAutoMatchSummary.pendingOrders > 0
                        ? "text-[#c66900] dark:text-amber-400"
                        : "text-[#6a6d70] dark:text-slate-400"
                    }`}
                  >
                    {outboundAutoMatchSummary.pendingOrders}
                  </span>
                  <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                    {isThai ? "ใบสั่ง" : "orders"}
                  </span>
                </div>
              </div>

              <div className={OUTBOUND_KPI_CELL}>
                <span className={OUTBOUND_KPI_LABEL}>
                  {isThai ? "รอสแกน Batch" : "Coils Remaining"}
                </span>
                <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                  <span className="font-mono text-[17px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                    {outboundAutoMatchSummary.pendingBatches}
                  </span>
                  <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                    {isThai ? "ม้วน" : "coils"}
                  </span>
                </div>
              </div>

              <div className={OUTBOUND_KPI_CELL}>
                <span className={OUTBOUND_KPI_LABEL}>
                  {isThai ? "สแกนจับคู่แล้ว" : "Matched Coils"}
                </span>
                <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                  <span className="font-mono text-[17px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                    {outboundAutoMatchSummary.verifiedBatches}
                  </span>
                  <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                    {isThai ? "ม้วน" : "coils"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Direct Auto-Match Batch Scanner Panel (สแกน Batch ส่งงาน) */}
          <div className={OUTBOUND_PANEL}>
            {/* Compact Panel Header */}
            <div className={OUTBOUND_PANEL_HEADER}>
              <div className="flex items-center gap-2 min-w-0">
                <Barcode size={14} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <h3 className="truncate text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isThai ? "สแกน Batch ส่งงาน" : "Scan Batch Dispatch"}
                </h3>
                <span className="font-mono text-[11px] font-medium tabular-nums text-[#5b6770] dark:text-slate-400 whitespace-nowrap">
                  ({isThai
                    ? `รอสแกน ${outboundAutoMatchSummary.pendingBatches} ม้วน`
                    : `${outboundAutoMatchSummary.pendingBatches} left`})
                </span>
              </div>
            </div>

            <div className="p-2.5 sm:px-3.5 sm:py-2.5 space-y-2">
            {/* Top-Anchored Camera Scanner Overlay (Pinned to very top of mobile phone screen) */}
            {isAutoMatchCameraActive && (
              <div
                className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex justify-center items-start pt-1.5 sm:pt-4 px-2 sm:px-4 pb-6 overflow-y-auto"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setIsAutoMatchCameraActive(false);
                  }
                }}
              >
                <div className="w-full max-w-md flex flex-col gap-2">
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-[#0d1b33]/95 border border-[#1e3a5f] text-white shadow-sm">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Camera size={14} className="text-[#38bdf8] shrink-0" />
                      <span>{isThai ? "สแกน Batch ส่งงาน" : "Scan Batch Dispatch"}</span>
                    </span>
                    <span className="text-[11px] font-mono text-amber-300 font-bold">
                      {isThai
                        ? `รอสแกน ${outboundAutoMatchSummary.pendingBatches} ม้วน`
                        : `${outboundAutoMatchSummary.pendingBatches} Left`}
                    </span>
                  </div>

                  <CameraBarcodeScanner
                    isThai={isThai}
                    compactTopLayout={true}
                    placeholderText={
                      isThai ? "เล็งกล้องไปที่บาร์โค้ด Batch" : "Point camera at Batch barcode"
                    }
                    onScan={(decoded) => {
                      const cleaned = cleanBarcode(decoded);
                      if (cleaned) {
                        processAutoMatchOutboundScan(cleaned, true);
                      }
                    }}
                    onClose={() => setIsAutoMatchCameraActive(false)}
                  />

                  {/* Live Scan Result Feedback directly below camera viewfinder */}
                  {autoMatchScanStatus && (
                    <div
                      className={`px-2.5 py-2 rounded-[8px] border shadow-lg text-xs ${
                        autoMatchScanStatus.type === "success"
                          ? "bg-emerald-50 dark:bg-emerald-950/95 border-emerald-400 dark:border-emerald-600 text-emerald-900 dark:text-emerald-100"
                          : autoMatchScanStatus.type === "info"
                          ? "bg-amber-50 dark:bg-amber-950/95 border-amber-300 dark:border-amber-600 text-amber-900 dark:text-amber-100"
                          : "bg-rose-50 dark:bg-rose-950/95 border-rose-400 dark:border-rose-600 text-rose-900 dark:text-rose-100"
                      }`}
                    >
                      {autoMatchScanStatus.type === "success" && autoMatchScanStatus.orderNo ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <CheckCircle2
                                size={15}
                                className="text-emerald-600 dark:text-emerald-400 shrink-0"
                              />
                              <span className="font-bold text-[12px] truncate">
                                {autoMatchScanStatus.isConfirmed
                                  ? isThai
                                    ? "ยืนยันเตรียมเบิกแล้ว"
                                    : "Confirmed"
                                  : autoMatchScanStatus.isCompleted
                                  ? isThai
                                    ? "ครบจำนวนแล้ว"
                                    : "All Matched"
                                  : isThai
                                  ? "จับคู่สำเร็จ"
                                  : "Matched"}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono font-bold whitespace-nowrap bg-emerald-200/70 dark:bg-emerald-900/80 text-emerald-900 dark:text-emerald-200">
                                {autoMatchScanStatus.isConfirmed
                                  ? isThai
                                    ? "เตรียมแล้ว"
                                    : "Prepared"
                                  : `${autoMatchScanStatus.verifiedCount ?? 0}/${autoMatchScanStatus.totalCount ?? 0} ${
                                      isThai ? "ม้วน • รอยืนยัน" : "Pending"
                                    }`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setAutoMatchScanStatus(null)}
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
                              aria-label={isThai ? "ปิด" : "Close"}
                            >
                              <X size={14} />
                            </button>
                          </div>

                          <div className="grid grid-cols-3 divide-x divide-emerald-200 dark:divide-emerald-800/80 rounded-[4px] bg-white/85 dark:bg-[#071a14]/70 border border-emerald-200/90 dark:border-emerald-800/80 px-1 py-1 text-center">
                            <div className="px-1 min-w-0">
                              <div className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight">
                                Batch
                              </div>
                              <div className="font-mono font-black text-[11px] text-emerald-800 dark:text-emerald-200 truncate">
                                {autoMatchScanStatus.batch}
                              </div>
                            </div>
                            <div className="px-1 min-w-0">
                              <div className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight">
                                {isThai ? "ใบสั่ง" : "Order"}
                              </div>
                              <div className="font-mono font-bold text-[11px] text-slate-800 dark:text-slate-100 truncate">
                                #{autoMatchScanStatus.orderNo}
                              </div>
                            </div>
                            <div className="px-1 min-w-0">
                              <div className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight">
                                {isThai ? "เครื่อง" : "Machine"}
                              </div>
                              <div className="font-mono font-black text-[11px] text-amber-700 dark:text-amber-300 truncate">
                                {autoMatchScanStatus.machineId}
                              </div>
                            </div>
                          </div>

                          {autoMatchScanStatus.isCompleted && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAutoMatchCameraActive(false);
                                void handleConfirmOutboundFinal(autoMatchScanStatus.orderNo);
                              }}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-[4px] bg-[#107e3e] hover:bg-[#0d6933] text-white text-[11px] font-bold cursor-pointer shadow-xs"
                            >
                              <CheckCircle2 size={13} />
                              <span>{isThai ? "ครบตามจำนวน/ยืนยัน" : "Completed / Confirm"}</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-1.5 min-w-0 flex-1">
                            {autoMatchScanStatus.type === "info" ? (
                              <Info
                                size={15}
                                className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                              />
                            ) : (
                              <AlertTriangle
                                size={15}
                                className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                              />
                            )}
                            <div className="font-bold leading-snug text-[11.5px] min-w-0">
                              {autoMatchScanStatus.message}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAutoMatchScanStatus(null)}
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
                            aria-label={isThai ? "ปิด" : "Close"}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Barcode Input Form + Camera Toggle (Compact SAP Fiori Controls) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (autoMatchBarcodeInput.trim()) {
                  processAutoMatchOutboundScan(autoMatchBarcodeInput, false);
                }
              }}
              className="flex flex-col sm:flex-row gap-1.5 sm:gap-2"
            >
              <div className="relative flex-1 min-w-0">
                <input
                  ref={autoMatchInputRef}
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={autoMatchBarcodeInput}
                  onChange={(e) => {
                    const val = cleanBarcode(e.target.value);
                    setAutoMatchBarcodeInput(val);
                    if (val.length === 10) {
                      processAutoMatchOutboundScan(val, false);
                    }
                  }}
                  placeholder={
                    isThai
                      ? "ยิงบาร์โค้ด หรือพิมพ์รหัส Batch 10 หลัก เพื่อจับคู่ใบสั่งอัตโนมัติ..."
                      : "Scan or type 10-digit Batch to auto-match..."
                  }
                  className={`${OUTBOUND_INPUT} pr-8 font-mono font-semibold tracking-wider border-[#087eaf] dark:border-[#38bdf8]`}
                />
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#087eaf] dark:text-[#38bdf8] pointer-events-none">
                  <Barcode size={14} />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
                <button
                  type="submit"
                  className={`${OUTBOUND_BTN_PRIMARY} justify-center`}
                >
                  <CheckCircle2 size={13} />
                  <span>{isThai ? "จับคู่ Batch" : "Match Batch"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAutoMatchCameraActive((prev) => !prev)}
                  className={`${
                    isAutoMatchCameraActive ? OUTBOUND_BTN_DANGER : OUTBOUND_BTN_SECONDARY
                  } justify-center`}
                >
                  <Camera size={13} />
                  <span>
                    {isAutoMatchCameraActive
                      ? isThai
                        ? "ปิดกล้อง"
                        : "Close Cam"
                      : isThai
                      ? "เปิดกล้องสแกน"
                      : "Camera Scan"}
                  </span>
                </button>
              </div>
            </form>

            {/* Live Auto-Match Result / Blocking Error Banner */}
            {autoMatchScanStatus && (
              <div
                className={`px-2.5 py-2 sm:p-2.5 rounded-[4px] border text-xs ${
                  autoMatchScanStatus.type === "success"
                    ? "bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200"
                    : autoMatchScanStatus.type === "info"
                    ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200"
                    : "bg-rose-50 dark:bg-rose-950/50 border-rose-400 dark:border-rose-700 text-rose-900 dark:text-rose-200"
                }`}
              >
                {autoMatchScanStatus.type === "success" && autoMatchScanStatus.orderNo ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <CheckCircle2
                          size={15}
                          className="text-emerald-600 dark:text-emerald-400 shrink-0"
                        />
                        <span className="font-bold text-[12px] sm:text-[13px]">
                          {autoMatchScanStatus.isConfirmed
                            ? isThai
                              ? "ยืนยันเตรียมเบิกแล้ว"
                              : "Confirmed Prepared"
                            : autoMatchScanStatus.isCompleted
                            ? isThai
                              ? "ครบจำนวนแล้ว"
                              : "All Matched"
                            : isThai
                            ? "จับคู่สำเร็จ"
                            : "Auto-Matched"}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[3px] text-[10px] sm:text-[11px] font-mono font-bold whitespace-nowrap bg-emerald-200/70 dark:bg-emerald-900/70 text-emerald-900 dark:text-emerald-200">
                          {autoMatchScanStatus.isConfirmed
                            ? isThai
                              ? "เตรียมแล้ว"
                              : "Prepared"
                            : `${autoMatchScanStatus.verifiedCount ?? 0}/${autoMatchScanStatus.totalCount ?? 0} ${
                                isThai ? "ม้วน • รอยืนยัน" : "Pending"
                              }`}
                        </span>
                        {typeof autoMatchScanStatus.weightKg === "number" &&
                          autoMatchScanStatus.weightKg > 0 && (
                            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-[3px] text-[11px] font-mono bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 text-slate-700 dark:text-slate-300">
                              {autoMatchScanStatus.weightKg.toLocaleString()} KG
                            </span>
                          )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {autoMatchScanStatus.isCompleted && (
                          <button
                            type="button"
                            onClick={() => handleConfirmOutboundFinal(autoMatchScanStatus.orderNo)}
                            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] bg-[#107e3e] hover:bg-[#0d6933] text-white text-[11px] font-bold cursor-pointer shadow-xs"
                          >
                            <CheckCircle2 size={12} />
                            <span>{isThai ? "ครบตามจำนวน/ยืนยัน" : "Completed / Confirm"}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setAutoMatchScanStatus(null)}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
                          aria-label={isThai ? "ปิดข้อความแจ้งเตือน" : "Dismiss"}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-emerald-200 dark:divide-emerald-800/80 rounded-[4px] bg-white/85 dark:bg-[#071a14]/65 border border-emerald-200/90 dark:border-emerald-800/80 px-1 py-1 text-center sm:text-left sm:flex sm:items-center sm:divide-x-0 sm:gap-3 sm:px-2.5">
                      <div className="px-1 sm:px-0 min-w-0 sm:flex sm:items-center sm:gap-1.5">
                        <div className="text-[9.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                          Batch
                        </div>
                        <div className="font-mono font-black text-[11.5px] sm:text-[12px] text-emerald-800 dark:text-emerald-200 truncate">
                          {autoMatchScanStatus.batch}
                        </div>
                      </div>
                      <div className="px-1 sm:px-0 min-w-0 sm:flex sm:items-center sm:gap-1.5">
                        <div className="text-[9.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                          {isThai ? "ใบสั่ง" : "Order"}
                        </div>
                        <div className="font-mono font-bold text-[11.5px] sm:text-[12px] text-slate-800 dark:text-slate-100 truncate">
                          #{autoMatchScanStatus.orderNo}
                        </div>
                      </div>
                      <div className="px-1 sm:px-0 min-w-0 sm:flex sm:items-center sm:gap-1.5">
                        <div className="text-[9.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                          {isThai ? "เครื่อง" : "Machine"}
                        </div>
                        <div className="font-mono font-black text-[11.5px] sm:text-[12px] text-amber-700 dark:text-amber-300 truncate">
                          {autoMatchScanStatus.machineId}
                        </div>
                      </div>
                    </div>

                    {autoMatchScanStatus.isCompleted && (
                      <button
                        type="button"
                        onClick={() => handleConfirmOutboundFinal(autoMatchScanStatus.orderNo)}
                        className="sm:hidden w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-[4px] bg-[#107e3e] hover:bg-[#0d6933] text-white text-[11.5px] font-bold cursor-pointer shadow-xs"
                      >
                        <CheckCircle2 size={13} />
                        <span>{isThai ? "ครบตามจำนวน/ยืนยัน" : "Completed / Confirm"}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      {autoMatchScanStatus.type === "info" ? (
                        <Info
                          size={16}
                          className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                        />
                      ) : (
                        <AlertTriangle
                          size={16}
                          className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                        />
                      )}
                      <div className="font-bold leading-snug min-w-0">
                        {autoMatchScanStatus.message}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoMatchScanStatus(null)}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 cursor-pointer"
                      aria-label={isThai ? "ปิดข้อความแจ้งเตือน" : "Dismiss"}
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Recent Auto-Matched History Strip (this session) */}
            {autoMatchHistory.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-[#1e3a5f]/60 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {isThai
                        ? `รายการที่จับคู่สำเร็จล่าสุด (${autoMatchHistory.length} ม้วน)`
                        : `Recently Auto-Matched (${autoMatchHistory.length})`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAutoMatchHistory([])}
                    className="text-[11px] font-semibold text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  >
                    {isThai ? "ล้างรายการ" : "Clear"}
                  </button>
                </div>

                <div className="max-h-32 overflow-y-auto divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]/60 rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0c1930]">
                  {autoMatchHistory.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const matchedMachineDef = outboundMachines.find(
                          (m) => m.id === item.machineId
                        );
                        if (matchedMachineDef) setActiveCategory(matchedMachineDef.type);
                        setSelectedOutboundMachine(item.machineId);
                        setSelectedOrderNo(item.orderNo);
                        setLastAutoMatchedOrderNo(item.orderNo);
                        setExpandedOrderNos((prev) =>
                          prev.includes(item.orderNo) ? prev : [...prev, item.orderNo]
                        );
                      }}
                      className="w-full px-2.5 py-1 flex items-center justify-between gap-2 text-left hover:bg-[#edf7fb] dark:hover:bg-[#152646] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="font-mono font-bold text-[11.5px] text-[#075985] dark:text-[#38bdf8]">
                          {item.batch}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200">
                          #{item.orderNo}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono font-bold bg-amber-100 dark:bg-amber-950/70 text-[#b45309] dark:text-amber-300 border border-amber-300/70 dark:border-amber-800">
                          {item.machineId}
                        </span>
                        {item.scannedBy && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-600 dark:text-slate-300 font-medium">
                            <User size={10} className="text-slate-400 shrink-0" />
                            <span>{item.scannedBy}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-[10.5px] font-mono">
                        <span
                          className={`px-1.5 py-0.5 rounded-[3px] font-bold text-[10px] ${
                            item.isCompleted
                              ? "bg-[#107e3e] text-white"
                              : "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300"
                          }`}
                        >
                          {item.verifiedCount}/{item.totalCount}
                        </span>
                        <span className="text-[10px] text-slate-400">{item.scannedAt}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            </div>
          </div>

          {/* Machine Category Tabs (4 Groups) */}
          <div className={OUTBOUND_PANEL}>
            <div className={OUTBOUND_PANEL_HEADER}>
              <div className="flex items-center gap-2 min-w-0">
                <Factory size={14} className="shrink-0 text-[#b45309] dark:text-amber-400" />
                <span className="truncate text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isThai
                    ? `เลือกกลุ่มประเภทเครื่องจักร`
                    : `Select Machine Category`}
                </span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-[#5b6770] dark:text-slate-400 whitespace-nowrap">
                  ({outboundMachines.length} {isThai ? "เครื่อง" : "machines"})
                </span>
              </div>

              <div className="hidden sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenAddOutboundMachine}
                  className={OUTBOUND_BTN_HEADER_PRIMARY}
                >
                  <Plus size={13} />
                  <span>{isThai ? "เพิ่มเครื่องใหม่" : "Add Machine"}</span>
                </button>
              </div>
            </div>

            <div className="p-2.5 sm:px-3.5 sm:py-2.5 space-y-2">
            <div
              className={
                availableCategories.length <= 4
                  ? "grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap"
                  : "flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 sm:flex-wrap"
              }
            >
              {availableCategories.map((cat) => {
                const isActive = activeCategory === cat.key;
                const catCount = outboundMachines.filter((m) => m.type === cat.key).length;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setActiveCategory(cat.key);
                      // Auto pick first machine in this category
                      const firstM = outboundMachines.find((m) => m.type === cat.key);
                      if (firstM) setSelectedOutboundMachine(firstM.id);
                    }}
                    className={`${isActive ? OUTBOUND_BTN_HEADER_PRIMARY : OUTBOUND_BTN_HEADER_SECONDARY} !h-[28px] !px-2 sm:!px-2.5 min-w-0 w-full sm:w-auto !gap-1`}
                  >
                    <span className="truncate">{isThai ? cat.labelTh : cat.labelEn}</span>
                    <span className={`px-1 py-0.5 rounded-[3px] text-[10px] font-mono font-bold leading-none shrink-0 ${isActive ? "bg-white/20 text-white" : "bg-[#edf7fb] dark:bg-slate-800 text-[#075985] dark:text-[#38bdf8]"}`}>
                      {catCount}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Zone Divider Line & Machine Number Header */}
            <div className="pt-1.5 border-t border-[#e5eaee] dark:border-[#1e3a5f]/60 flex items-center justify-between">
              <span className="text-[11.5px] font-semibold text-[#5b6770] dark:text-slate-300 flex items-center gap-1.5">
                <span>{isThai ? "เลือกหมายเลขเครื่องจักร:" : "Select Machine No.:"}</span>
                <span className="text-[#b45309] dark:text-amber-400 font-mono font-bold">
                  [ {availableCategories.find((c) => c.key === activeCategory)?.labelTh || activeCategory} ]
                </span>
              </span>
            </div>

            {/* Compact Machine Buttons for Active Category (SAP Fiori Tiles) */}
            <div className="grid grid-cols-4 sm:grid-cols-7 lg:grid-cols-11 gap-1.5">
              {outboundMachines.filter((m) => m.type === activeCategory).map((m) => {
                const isMSelected = selectedOutboundMachine === m.id;
                const mOrders = outboundPickLists.filter((o) => o.machineId === m.id);
                const activeOrdersCount = mOrders.length;
                const isCustomOutboundMachine = !OUTBOUND_MACHINES.some((def) => def.id === m.id);
                const facLabel = MACHINE_FAC_MAP[m.id.trim().toUpperCase()];

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedOutboundMachine(m.id);
                    }}
                    className={`relative py-1.5 px-1.5 rounded-[4px] border transition-colors cursor-pointer text-center min-h-[48px] flex flex-col justify-center items-center gap-0.5 ${
                      isMSelected
                        ? "bg-[#b45309] text-white border-[#b45309] dark:bg-amber-600 dark:border-amber-500 shadow-xs"
                        : "bg-white dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-800 dark:text-slate-100 hover:border-[#087eaf] hover:bg-[#edf7fb] dark:hover:bg-[#152646]"
                    }`}
                  >
                    {isCustomOutboundMachine && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => handleDeleteOutboundMachine(m.id, e)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            handleDeleteOutboundMachine(m.id, e as unknown as React.MouseEvent);
                          }
                        }}
                        title={isThai ? `ลบเครื่อง ${m.id}` : `Remove ${m.id}`}
                        className={`absolute top-0.5 left-0.5 p-0.5 rounded-[3px] transition-colors ${
                          isMSelected
                            ? "text-amber-100 hover:bg-white/20 hover:text-white"
                            : "text-slate-400 hover:bg-rose-100 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400"
                        }`}
                      >
                        <Trash2 size={9} />
                      </span>
                    )}

                    <div className={`text-[12.5px] sm:text-[13px] font-black font-mono leading-none ${isMSelected ? "text-white" : "text-[#075985] dark:text-[#38bdf8]"}`}>
                      {m.id}
                    </div>

                    {facLabel && (
                      <div
                        className={`text-[9.5px] font-semibold tracking-tight leading-none truncate max-w-full ${
                          isMSelected
                            ? "text-amber-100"
                            : "text-slate-500 dark:text-cyan-400"
                        }`}
                      >
                        {facLabel}
                      </div>
                    )}

                    {/* Badge for Order Count */}
                    <div className="mt-0.5 flex items-center justify-center">
                      <span
                        className={`px-1 py-0.5 rounded-[3px] text-[9.5px] font-bold leading-none ${
                          activeOrdersCount > 0
                            ? isMSelected
                              ? "bg-white text-[#92400e]"
                              : "bg-amber-50 dark:bg-amber-950/80 text-[#b45309] dark:text-amber-300 border border-amber-300 dark:border-amber-800"
                            : isMSelected
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                        }`}
                      >
                        {activeOrdersCount > 0 ? `${activeOrdersCount} ใบ` : "ว่าง"}
                      </span>
                    </div>

                    {isMSelected && (
                      <div className="absolute top-0.5 right-0.5 p-0.5 rounded-[3px] bg-white/20 text-white">
                        <Check size={8} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            </div>
          </div>

          {/* Add New Outbound Machine Modal */}
          {isAddOutboundMachineOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in"
              onMouseDown={() => setIsAddOutboundMachineOpen(false)}
            >
              <div
                className="w-full max-w-sm rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="p-3.5 sm:p-4 border-b flex items-center justify-between bg-[#f5f7fa] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f]">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                      <Factory size={16} />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isThai ? "เพิ่มเครื่องจักรใหม่ (เตรียมเบิก)" : "Add New Outbound Machine"}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddOutboundMachineOpen(false)}
                    className={FIORI_BTN_ICON_SECONDARY}
                    aria-label={isThai ? "ปิด" : "Close"}
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleAddOutboundMachineSubmit} className="p-4 space-y-3">
                  {addOutboundMachineError && (
                    <div className="p-2.5 rounded-[4px] bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                      <AlertTriangle size={15} className="flex-shrink-0" />
                      <span>{addOutboundMachineError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      {isThai
                        ? "กลุ่มประเภทเครื่องจักร (เลือกจากรายการ หรือ พิมพ์ชื่อกลุ่มใหม่ได้อิสระ):"
                        : "Machine Category (Select or type new group freely):"}
                    </label>
                    <input
                      type="text"
                      list="outbound-machine-category-list"
                      value={newOutboundMachineCategory}
                      onChange={(e) => {
                        const nextCat = e.target.value;
                        setNewOutboundMachineCategory(nextCat);
                        setNewOutboundMachineCode(getSuggestedNextOutboundMachine(nextCat, outboundMachines));
                        if (addOutboundMachineError) setAddOutboundMachineError(null);
                      }}
                      placeholder={isThai ? "พิมพ์หรือเลือกกลุ่มเครื่องจักร (เช่น TM, CF, มินิ, ZF, ST...)" : "Type or select category (e.g. TM, CF, Mini, ZF, ST...)"}
                      className={`font-sans ${OUTBOUND_INPUT}`}
                    />
                    <datalist id="outbound-machine-category-list">
                      <option value="TM - ผลิตท่อ (Pipe Mill)">TM - ผลิตท่อ (Pipe Mill)</option>
                      <option value="CF - ตัวซี (C-Channel)">CF - ตัวซี (C-Channel)</option>
                      <option value="มินิ - Mini Line (ML)">มินิ - Mini Line (ML)</option>
                      <option value="ZF - Lip Channel">ZF - Lip Channel</option>
                      {availableCategories.map((cat) => (
                        <option key={cat.key} value={cat.labelTh}>
                          {cat.labelTh} ({cat.labelEn})
                        </option>
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-semibold text-[#32363a] dark:text-slate-200 mb-1">
                      {isThai ? "รหัสเครื่องจักร (Machine ID):" : "Machine ID:"}
                    </label>
                    <input
                      type="text"
                      value={newOutboundMachineCode}
                      onChange={(e) => {
                        setNewOutboundMachineCode(e.target.value.toUpperCase());
                        if (addOutboundMachineError) setAddOutboundMachineError(null);
                      }}
                      placeholder={isThai ? "เช่น TM15, CF06, ML03, ZF03..." : "e.g. TM15, CF06..."}
                      autoFocus
                      maxLength={12}
                      className={`font-mono font-bold tracking-wider ${OUTBOUND_INPUT}`}
                    />
                  </div>

                  <div className="pt-2.5 flex items-center justify-end gap-1.5 border-t border-[#e5eaee] dark:border-[#1e3a5f]">
                    <button
                      type="button"
                      onClick={() => setIsAddOutboundMachineOpen(false)}
                      className={OUTBOUND_BTN_SECONDARY}
                    >
                      {isThai ? "ยกเลิก" : "Cancel"}
                    </button>
                    <button
                      type="submit"
                      className={OUTBOUND_BTN_PRIMARY}
                    >
                      <Plus size={13} />
                      <span>{isThai ? "บันทึกเพิ่มเครื่อง" : "Add Machine"}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Active Machine Orders Collapsible Cards Section (SAP Fiori) */}
          <div className={OUTBOUND_PANEL}>
            {/* Machine Section Toolbar Header */}
            <div className={OUTBOUND_PANEL_HEADER}>
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <ClipboardList size={14} className="shrink-0 text-[#b45309] dark:text-amber-400" />
                <h3 className="truncate text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isThai ? "รายการใบสั่งเบิกวัตถุดิบ (Pick List Orders)" : "Pick List Orders"}
                </h3>
                <span className="font-mono text-[11px] font-bold text-[#b45309] dark:text-amber-400 whitespace-nowrap">
                  [{selectedOutboundMachine}]
                </span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-[#5b6770] dark:text-slate-400 whitespace-nowrap">
                  ({outboundMachineOrders.length} {isThai ? "ใบสั่ง" : "orders"})
                </span>
              </div>

              {/* Action buttons - Compact SAP Fiori (Office Desktop Only; hidden on mobile floor view) */}
              <div className="hidden sm:flex items-center gap-1.5 w-auto justify-end">
                {/* Emergency Pre-Staging Button */}
                <button
                  type="button"
                  onClick={handleOpenEmergencyModal}
                  className={OUTBOUND_BTN_HEADER_DANGER}
                  title={isThai ? "ย้ายเหล็กสลิตไปวางรอหน้าเครื่องแบบฉุกเฉิน (ยังไม่มีเลขที่ใบสั่ง)" : "Emergency Staging to Machine"}
                >
                  <Zap size={12} className="text-yellow-300 shrink-0" />
                  <span>{isThai ? "เบิกฉุกเฉิน (TEMP)" : "Emergency Staging"}</span>
                </button>

                {/* Import Pick List Button */}
                <button
                  type="button"
                  onClick={() => {
                    setImportMachineId(selectedOutboundMachine);
                    setIsImportModalOpen(true);
                  }}
                  className={OUTBOUND_BTN_HEADER_PRIMARY}
                >
                  <Plus size={13} className="shrink-0" />
                  <span>{isThai ? "นำเข้าใบเบิก" : "Import Pick List"}</span>
                </button>
              </div>
            </div>

            <div className="p-2.5 sm:p-3">
            {/* Render Each Order as a Collapsible Card (Accordion Item) */}
            {outboundMachineOrders.length > 0 ? (
              <div className="space-y-2">
                {outboundMachineOrders.map((order) => {
                  const isExpanded = expandedOrderNos.includes(order.orderNo);
                  const validItems = order.items.filter((i) => Boolean(i.batch && /^[A-Za-z0-9]{10}$/.test(i.batch.trim())));
                  const confirmedItems = validItems.filter(
                    (i) => i.status === "verified" || isItemMachineIssued(i, order.orderNo)
                  );
                  const scannedItems = validItems.filter(
                    (i) =>
                      i.status === "scanned" ||
                      i.status === "verified" ||
                      isItemMachineIssued(i, order.orderNo)
                  );
                  const verifiedWeight = scannedItems.reduce((sum, i) => sum + (i.reqQty || 0), 0);
                  const totalWeight = validItems.reduce((sum, i) => sum + (i.reqQty || 0), 0);

                  const scannedCount = scannedItems.length;
                  const confirmedCount = confirmedItems.length;
                  const totalCount = validItems.length;
                  const isTempOrder = Boolean(order.isTemporary || order.orderNo.startsWith("TEMP-"));
                  const hasPendingConfirmation = scannedItems.some((i) => i.status === "scanned");
                  const isOrderConfirmed =
                    totalCount > 0 &&
                    confirmedCount === totalCount &&
                    !hasPendingConfirmation &&
                    order.status === "completed";
                  const dynamicStatus = isOrderConfirmed
                    ? "completed"
                    : scannedCount === totalCount && totalCount > 0 && hasPendingConfirmation
                    ? "ready_to_confirm"
                    : scannedCount > 0 || order.status === "in_progress"
                    ? "in_progress"
                    : "pending";

                  const isAutoMatchHighlighted = lastAutoMatchedOrderNo === order.orderNo;

                  return (
                    <div
                      key={order.orderNo}
                      className={`rounded-[4px] border bg-white dark:bg-[#111e38] shadow-xs overflow-hidden transition-all ${
                        isAutoMatchHighlighted
                          ? "border-emerald-500 dark:border-emerald-500 ring-1 ring-emerald-500/35"
                          : "border-[#b9c9d2] dark:border-[#1e3a5f]"
                      }`}
                    >
                      {/* Card Header (Collapsible Accordion Bar) */}
                        <div
                          onClick={(e) => toggleOrderExpand(order.orderNo, e)}
                          className="py-2 px-2.5 sm:px-3 bg-[#f5f7fa] dark:bg-[#0d1b33] border-b border-[#b9c9d2]/70 dark:border-[#1e3a5f] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 cursor-pointer hover:bg-[#edf7fb] dark:hover:bg-[#122442] transition-colors"
                        >
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            {/* Toggle Arrow Icon */}
                            <div className="p-1 rounded-[3px] bg-white dark:bg-slate-800 border border-[#b9c9d2] dark:border-slate-700 text-[#075985] dark:text-[#38bdf8] flex-shrink-0">
                              {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {`ใบสั่งเบิก: ${order.orderNo}`}
                              </span>

                              {isAutoMatchHighlighted && (
                                <span className="flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold leading-tight bg-[#107e3e] text-white">
                                  {isThai ? "จับคู่อัตโนมัติล่าสุด" : "Auto-Matched"}
                                </span>
                              )}

                              {isTempOrder && (
                                <span className="flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold border leading-tight bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800">
                                  {isThai ? "เบิกฉุกเฉิน (รอเลขที่ใบสั่ง)" : "Emergency Temp"}
                                </span>
                              )}

                              {order.matchedOrderNo && (
                                <span className="flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold border leading-tight bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800">
                                  {isThai ? `ผูกแล้ว: #${order.matchedOrderNo}` : `Linked: #${order.matchedOrderNo}`}
                                </span>
                              )}

                              <span
                                className={`flex-shrink-0 px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold border leading-tight ${
                                  dynamicStatus === "completed"
                                    ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800"
                                    : dynamicStatus === "ready_to_confirm"
                                    ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800"
                                    : dynamicStatus === "in_progress"
                                    ? "bg-sky-50 dark:bg-blue-950/60 text-[#075985] dark:text-blue-300 border-[#b9c9d2] dark:border-blue-800"
                                    : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800"
                                }`}
                              >
                                {dynamicStatus === "completed"
                                  ? "เบิกสำเร็จ"
                                  : dynamicStatus === "ready_to_confirm"
                                  ? "ครบแล้ว (รอยืนยัน)"
                                  : dynamicStatus === "in_progress"
                                  ? "กำลังเตรียม"
                                  : "รอเตรียม"}
                              </span>
                            </div>
                          </div>

                          {/* Card Header Quick Actions (Compact SAP Fiori Buttons) */}
                          <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                            {isTempOrder && (
                              <button
                                type="button"
                                onClick={() => handleManualMatchTempOrder(order.orderNo)}
                                className={OUTBOUND_BTN_COMPACT_SECONDARY}
                                title={isThai ? "ผูกกับเลขที่ใบสั่งเบิกจริงย้อนหลัง" : "Link Real Order No"}
                              >
                                <Zap size={11} className="text-[#087eaf] dark:text-[#38bdf8]" />
                                <span>{isThai ? "ผูกใบสั่งจริง" : "Link Real Order"}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedOrderNo(order.orderNo);
                                setOutboundBarcodeInput("");
                                setOutboundScanStatus(null);
                                setIsOutboundCameraActive(true);
                                setIsOutboundScannerOpen(true);
                              }}
                              className={OUTBOUND_BTN_COMPACT_PRIMARY}
                            >
                              <Barcode size={11} />
                              <span>สแกนบาร์โค้ด</span>
                            </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteModalOrderNo(order.orderNo);
                            }}
                            className={OUTBOUND_BTN_ICON_COMPACT_DANGER}
                            title="ลบใบสั่งนี้"
                          >
                            <Trash2 size={12} />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => toggleOrderExpand(order.orderNo, e)}
                            className="hidden px-2 py-1 rounded-[4px] text-xs font-semibold bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 items-center gap-1 cursor-pointer"
                          >
                            <span>{isExpanded ? "ย่อ" : "ดูรายการ"}</span>
                            {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </button>
                        </div>
                      </div>

                      {/* Card Collapsible Content Body */}
                      {isExpanded && (
                        <div className="p-2 sm:p-2.5 space-y-2 bg-white dark:bg-[#111e38]">
                          {/* Compact Details KPI Strip (Harmonized with Admin & Manpower) */}
                          <div className="overflow-hidden rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0c1930] grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#e5eaee] dark:divide-[#1e3a5f]">
                            <div className="px-2.5 py-1.5 min-w-0">
                              <span className="text-[10px] text-[#6a6d70] dark:text-slate-400 block font-semibold leading-tight">เครื่องจักร</span>
                              <span className="font-mono font-bold text-[#b45309] dark:text-amber-400 text-[11.5px] leading-snug">
                                เครื่อง {order.machineId}
                              </span>
                            </div>

                            <div className="px-2.5 py-1.5 min-w-0">
                              <span className="text-[10px] text-[#6a6d70] dark:text-slate-400 block font-semibold leading-tight">วันที่เวลาบันทึก</span>
                              <span className="font-mono text-[#1d2d3e] dark:text-slate-200 text-[11px] leading-snug">
                                {order.createdDate} {order.createdAt}
                              </span>
                            </div>

                            <div className="px-2.5 py-1.5 min-w-0">
                              <span className="text-[10px] text-[#6a6d70] dark:text-slate-400 block font-semibold leading-tight">จำนวน Batch</span>
                              <span className="font-mono font-bold text-[#1d2d3e] dark:text-slate-100 text-[11.5px] leading-snug tabular-nums">
                                {validItems.length} รายการ (สแกน {scannedItems.length}/{validItems.length})
                              </span>
                            </div>

                            <div className="px-2.5 py-1.5 min-w-0">
                              <span className="text-[10px] text-[#6a6d70] dark:text-slate-400 block font-semibold leading-tight">น้ำหนักเตรียม / ยอดรวม</span>
                              <span className="font-mono font-bold text-[#107e3e] dark:text-emerald-400 text-[11.5px] leading-snug tabular-nums">
                                {verifiedWeight.toLocaleString()} / {totalWeight.toLocaleString()} kg
                              </span>
                            </div>
                          </div>

                          {/* Compact SAP Fiori Items Table */}
                          {(() => {
                            const totalItemsCount = validItems.length;
                            const totalPages = Math.max(1, Math.ceil(totalItemsCount / pickListItemPageSize));
                            const rawPage = pickListItemPages[order.orderNo] || 1;
                            const currentPage = Math.min(Math.max(1, rawPage), totalPages);
                            const startIndex = (currentPage - 1) * pickListItemPageSize;
                            const endIndex = Math.min(startIndex + pickListItemPageSize, totalItemsCount);
                            const paginatedValidItems = validItems.slice(startIndex, endIndex);

                            const setOrderPage = (newPage: number) => {
                              setPickListItemPages((prev) => ({
                                ...prev,
                                [order.orderNo]: Math.min(Math.max(1, newPage), totalPages),
                              }));
                            };

                            return (
                              <div className="overflow-x-auto max-w-full rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                                <table className="w-full border-collapse text-[11px] sm:text-[11.5px] whitespace-nowrap">
                                  <colgroup>
                                    <col className="w-9 sm:w-11" />
                                    <col className="w-24 sm:w-32" />
                                    <col className="w-32 sm:w-44" />
                                    <col className="w-20 sm:w-28" />
                                    <col className="w-24 sm:w-32" />
                                    <col className="w-28 sm:w-36" />
                                    <col className="w-28 sm:w-40" />
                                  </colgroup>
                                  <thead>
                                    <tr className="bg-[#f7f9fb] dark:bg-[#0d1b33] text-[#5b6770] dark:text-slate-300 border-b border-[#d9e0e5] dark:border-[#1e3a5f] font-bold text-[10.5px] sm:text-[11px]">
                                      <th className="!py-1.5 !px-2 !text-center align-middle">No.</th>
                                      <th className="!py-1.5 !px-2 !text-center align-middle">Batch</th>
                                      <th className="!py-1.5 !px-2 !text-center align-middle">
                                        {isThai ? "หนา x กว้าง (mm)" : "Thick x Width"}
                                      </th>
                                      <th className="!py-1.5 !px-2 !text-right align-middle">Req Qty</th>
                                      <th className="!py-1.5 !px-2 !text-center align-middle">Location</th>
                                      <th className="!py-1.5 !px-2 !text-center align-middle">Status</th>
                                      <th className="!py-1.5 !px-2 !text-left align-middle">
                                        {isThai ? "ผู้สแกน" : "Scanned By"}
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f] text-[10.5px] sm:text-[11.5px] leading-tight">
                                    {paginatedValidItems.map((item, idx) => {
                                      const bKey = item.batch.trim().toUpperCase();
                                      const matchedLoc = findInboundLocation(item.batch);
                                      const isIssued = isItemMachineIssued(item, order.orderNo);
                                      const isConfirmedPrepared = item.status === "verified" && !isIssued;
                                      const isScannedPendingConfirm = item.status === "scanned" && !isIssued;
                                      const rowNumber = startIndex + idx + 1;

                                      const sapRec = sapMasterMap.get(bKey);
                                      const inbRec = inboundList.find((r) => r.batch.trim().toUpperCase() === bKey);
                                      const outRec = outboundList.find((r) => r.batch.trim().toUpperCase() === bKey);

                                      const rawThick =
                                        sapRec?.certThickness ||
                                        sapRec?.targetThickness ||
                                        inbRec?.certThickness ||
                                        inbRec?.targetThickness ||
                                        outRec?.certThickness ||
                                        outRec?.targetThickness ||
                                        "";
                                      const rawWidth =
                                        sapRec?.width ||
                                        inbRec?.width ||
                                        outRec?.width ||
                                        "";

                                      const isValidDim = (v: string) =>
                                        Boolean(v && v !== "-" && v !== "รอข้อมูล SAP" && v !== "รอระบบ SAP");

                                      let dimensionDisplay = "-";
                                      if (isValidDim(rawThick) || isValidDim(rawWidth)) {
                                        dimensionDisplay = `${formatDimension2Decimals(
                                          isValidDim(rawThick) ? rawThick : "-",
                                          "-"
                                        )} x ${formatDimension2Decimals(
                                          isValidDim(rawWidth) ? rawWidth : "-",
                                          "-"
                                        )}`;
                                      } else if (item.description) {
                                        const dimMatch = item.description.match(
                                          /(\d+(?:\.\d+)?)\s*(?:mm|มม\.?)?\s*[xX*×]\s*(\d+(?:\.\d+)?)/
                                        );
                                        if (dimMatch) {
                                          dimensionDisplay = `${parseFloat(dimMatch[1]).toFixed(2)} mm x ${parseFloat(dimMatch[2]).toFixed(2)} mm`;
                                        }
                                      }

                                      return (
                                        <tr
                                          key={item.id}
                                          className={`transition-colors ${
                                            isIssued || isConfirmedPrepared
                                              ? "bg-emerald-50/60 dark:bg-emerald-950/20 text-slate-900 dark:text-slate-100"
                                              : isScannedPendingConfirm
                                              ? "bg-sky-50/60 dark:bg-sky-950/20 text-slate-900 dark:text-slate-100"
                                              : "hover:bg-slate-50 dark:hover:bg-[#152646] text-slate-800 dark:text-slate-200"
                                          }`}
                                        >
                                          <td className="!py-1.5 !px-2 !text-center font-mono text-slate-400 align-middle">
                                            {rowNumber}
                                          </td>
                                          <td className="!py-1.5 !px-2 !text-center font-mono font-black text-amber-600 dark:text-amber-400 align-middle">
                                            {item.batch.trim()}
                                          </td>
                                          <td className="!py-1.5 !px-2 !text-center font-mono font-semibold text-slate-700 dark:text-slate-200 align-middle">
                                            {dimensionDisplay}
                                          </td>
                                          <td className="!py-1.5 !px-2 font-mono font-bold !text-right align-middle">
                                            {item.reqQty > 0 ? item.reqQty.toLocaleString() : "-"}
                                          </td>
                                          <td className="!py-1.5 !px-2 !text-center font-mono align-middle">
                                            <div className="inline-flex items-center justify-center">
                                              {matchedLoc ? (
                                                <span className="px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-bold bg-cyan-100 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-300 border border-cyan-300 dark:border-cyan-800">
                                                  📍 {matchedLoc}
                                                </span>
                                              ) : (
                                                <span className="px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-400">
                                                  {item.storageLocation ? `SAP: ${item.storageLocation}` : "ไม่ระบุ"}
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                          <td className="!py-1.5 !px-2 !text-center align-middle">
                                            <div className="inline-flex items-center justify-center">
                                              {isIssued ? (
                                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300">
                                                  <CheckCircle2 size={11} />
                                                  <span>{isThai ? "จ่ายหน้าเครื่องแล้ว" : "Issued"}</span>
                                                </span>
                                              ) : isConfirmedPrepared ? (
                                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-bold bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300">
                                                  <Check size={11} />
                                                  <span>{isThai ? "เตรียมแล้ว" : "Prepared"}</span>
                                                </span>
                                              ) : isScannedPendingConfirm ? (
                                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-bold bg-sky-100 dark:bg-sky-900/60 text-[#075985] dark:text-sky-300 border border-sky-300/70 dark:border-sky-800">
                                                  <Clock size={11} />
                                                  <span>{isThai ? "รอยืนยัน" : "Awaiting Confirm"}</span>
                                                </span>
                                              ) : (
                                                <span className="px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-medium bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                                                  {isThai ? "รอเตรียม" : "Pending"}
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                          <td className="!py-1.5 !px-2 !text-left align-middle text-[10px] sm:text-[11px] text-slate-700 dark:text-slate-300">
                                            {item.scannedBy || item.confirmedBy || item.machineIssuedBy ? (
                                              <div className="space-y-0.5 leading-tight">
                                                {item.scannedBy && (
                                                  <div className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-100">
                                                    <User size={10} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                                                    <span>{item.scannedBy}</span>
                                                  </div>
                                                )}
                                                {item.confirmedBy && item.confirmedBy !== item.scannedBy && (
                                                  <div className="text-[9.5px] text-teal-700 dark:text-teal-300">
                                                    {isThai ? `ยืนยัน: ${item.confirmedBy}` : `Confirmed: ${item.confirmedBy}`}
                                                  </div>
                                                )}
                                                {item.machineIssuedBy && (
                                                  <div className="text-[9.5px] text-emerald-700 dark:text-emerald-300">
                                                    {isThai ? `จ่ายเครื่อง: ${item.machineIssuedBy}` : `Issued: ${item.machineIssuedBy}`}
                                                  </div>
                                                )}
                                              </div>
                                            ) : (
                                              <span className="text-slate-400">-</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>

                                {/* Compact Pagination Footer for Pick List Orders Table */}
                                <div className="px-2 py-1.5 sm:px-3 bg-[#f7f9fb] dark:bg-[#0c1930] border-t border-[#e5eaee] dark:border-[#1e3a5f] flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px] whitespace-nowrap overflow-x-auto">
                                  <div className="text-[#5b6770] dark:text-slate-300 font-medium whitespace-nowrap">
                                    {isThai
                                      ? `แสดง ${totalItemsCount === 0 ? 0 : startIndex + 1}-${endIndex} จาก ${totalItemsCount}`
                                      : `${totalItemsCount === 0 ? 0 : startIndex + 1}-${endIndex} of ${totalItemsCount}`}
                                  </div>

                                  <div className="flex items-center gap-1.5 flex-shrink-0">
                                    <div className="flex items-center gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400">
                                      <span>{isThai ? "แถว:" : "Rows:"}</span>
                                      <select
                                        value={pickListItemPageSize}
                                        onChange={(e) => {
                                          setPickListItemPageSize(Number(e.target.value));
                                          setOrderPage(1);
                                        }}
                                        className="h-[26px] px-1.5 !text-[11px] font-medium rounded-[4px] bg-white dark:bg-[#041029] border border-[#b9c9d2] dark:border-[#1e3a5f] text-[#1d2d3e] dark:text-slate-200 cursor-pointer focus:border-[#087eaf] focus:outline-none"
                                      >
                                        <option value={5}>5</option>
                                        <option value={10}>10</option>
                                        <option value={20}>20</option>
                                      </select>
                                    </div>

                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setOrderPage(1)}
                                        disabled={currentPage <= 1}
                                        className={OUTBOUND_BTN_ICON_COMPACT_SECONDARY}
                                        title={isThai ? "หน้าแรก" : "First page"}
                                      >
                                        <ChevronsLeft size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setOrderPage(currentPage - 1)}
                                        disabled={currentPage <= 1}
                                        className={OUTBOUND_BTN_COMPACT_SECONDARY}
                                      >
                                        <ChevronLeft size={12} />
                                        <span className="hidden sm:inline">{isThai ? "ก่อนหน้า" : "Prev"}</span>
                                      </button>

                                      <div className="h-[26px] inline-flex items-center px-2 rounded-[4px] bg-[#edf7fb] dark:bg-[#111e38] font-mono text-[11px] font-bold text-[#075985] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                                        {currentPage}/{totalPages}
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => setOrderPage(currentPage + 1)}
                                        disabled={currentPage >= totalPages}
                                        className={OUTBOUND_BTN_COMPACT_SECONDARY}
                                      >
                                        <span className="hidden sm:inline">{isThai ? "ถัดไป" : "Next"}</span>
                                        <ChevronRight size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setOrderPage(totalPages)}
                                        disabled={currentPage >= totalPages}
                                        className={OUTBOUND_BTN_ICON_COMPACT_SECONDARY}
                                        title={isThai ? "หน้าสุดท้าย" : "Last page"}
                                      >
                                        <ChevronsRight size={12} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Compact Footer Action Bar for Order */}
                          <div className="px-2.5 py-1.5 rounded-[4px] bg-[#f7f9fb] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11.5px] font-semibold text-[#5b6770] dark:text-slate-300">
                              <span>
                                {isOrderConfirmed
                                  ? isThai
                                    ? "ยอดรวมเตรียมแล้ว: "
                                    : "Verified Weight: "
                                  : isThai
                                  ? "ยอดรวมที่สแกน: "
                                  : "Scanned Weight: "}
                              </span>
                              <span className="font-mono text-[#107e3e] dark:text-emerald-400 font-bold text-[12.5px] ml-1 tabular-nums">
                                {verifiedWeight.toLocaleString()} kg
                              </span>
                              <span className="text-[#6a6d70] dark:text-slate-400 text-[11px] ml-1 font-mono tabular-nums">
                                ({scannedItems.length}/{validItems.length} Batch)
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 ml-auto">
                              {isOrderConfirmed ? (
                                <span className="inline-flex h-[28px] items-center gap-1 px-2.5 rounded-[4px] text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                  <CheckCircle2 size={13} />
                                  <span>{isThai ? "ยืนยันเตรียมเบิกแล้ว" : "Confirmed Prepared"}</span>
                                </span>
                              ) : scannedCount === totalCount && totalCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmOutboundFinal(order.orderNo)}
                                  className={OUTBOUND_BTN_HEADER_SUCCESS}
                                >
                                  <CheckCircle2 size={13} />
                                  <span>{isThai ? "ครบตามจำนวน/ยืนยัน" : "Completed / Confirm"}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleSaveOutboundDraft(order.orderNo)}
                                  className={OUTBOUND_BTN_HEADER_SECONDARY}
                                >
                                  <Save size={13} />
                                  <span>{isThai ? "บันทึกไว้ก่อน" : "Save Draft"}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-5 text-center text-[#6a6d70] dark:text-slate-400 text-[11.5px]">
                <span className="sm:hidden">
                  {isThai ? "ยังไม่มีใบสั่งเบิกในเครื่องจักรนี้" : "No pick list orders for this machine."}
                </span>
                <span className="hidden sm:inline">
                  {isThai ? "ยังไม่มีใบสั่งเบิกในเครื่องจักรนี้ กรุณากดปุ่ม '+ นำเข้าใบเบิกเพิ่ม' ด้านบนเพื่อเริ่มต้น" : "No pick list orders for this machine. Click '+ Import Pick List' above."}
                </span>
              </div>
            )}
            </div>
          </div>
        </section>
      )}

      {/* 3. Operator Receive Workflow: Operator Scan & Receive at Machine Side (SAP Fiori) */}
      {activeMode === "operator_receive" && (
        <section className="space-y-2.5">
          {/* Machine Category Tabs (4 Groups) */}
          <div className="p-2.5 sm:p-3 rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 dark:border-[#1e3a5f]/60 pb-2">
              <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 min-w-0">
                <Cpu size={15} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                <span className="leading-snug">
                  {isThai
                    ? `เลือกเครื่องจักรสำหรับรับงานหน้าเครื่อง (${outboundMachines.length} เครื่อง):`
                    : `Select Machine for Operator Receive (${outboundMachines.length} Machines):`}
                </span>
              </span>
              <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                {isThai ? "รับหน้าเครื่อง" : "Operator Receive"}
              </span>
            </div>

            <div
              className={
                availableCategories.length <= 4
                  ? "grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap"
                  : "flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 sm:flex-wrap"
              }
            >
              {availableCategories.map((cat) => {
                const isActive = activeCategory === cat.key;
                const catCount = outboundMachines.filter((m) => m.type === cat.key).length;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setActiveCategory(cat.key);
                      const firstM = outboundMachines.find((m) => m.type === cat.key);
                      if (firstM) setSelectedOutboundMachine(firstM.id);
                    }}
                    className={`${isActive ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY} !px-1.5 sm:!px-3 min-w-0 w-full sm:w-auto min-h-[38px] sm:min-h-[32px] !gap-1 sm:!gap-1.5`}
                  >
                    <span className="truncate">{isThai ? cat.labelTh : cat.labelEn}</span>
                    <span className={`px-1 sm:px-1.5 py-0.5 rounded-[3px] text-[10.5px] sm:text-[11px] font-mono font-bold leading-none shrink-0 ${isActive ? "bg-white/20 text-white" : "bg-[#edf7fb] dark:bg-slate-800 text-[#075985] dark:text-[#38bdf8]"}`}>
                      {catCount}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Compact Machine Buttons for Active Category (SAP Fiori Tiles) */}
            <div className="grid grid-cols-4 sm:grid-cols-7 lg:grid-cols-11 gap-1.5 pt-0.5">
              {outboundMachines.filter((m) => m.type === activeCategory).map((m) => {
                const isMSelected = selectedOutboundMachine === m.id;
                const mOrders = pickLists.filter((o) => o.machineId === m.id && !o.operatorDismissed);
                const activeOrdersCount = mOrders.length;

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedOutboundMachine(m.id);
                      setBarcodeInput("");
                      setScanStatus(null);
                      setIsScannerModalOpen(true);
                    }}
                    className={`relative py-2 px-1.5 sm:px-2 rounded-[4px] border transition-colors cursor-pointer text-center min-h-[56px] flex flex-col justify-center items-center ${
                      isMSelected
                        ? "bg-[#087eaf] text-white border-[#087eaf] shadow-xs"
                        : "bg-white dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-800 dark:text-slate-100 hover:border-[#087eaf] hover:bg-[#edf7fb] dark:hover:bg-[#152646]"
                    }`}
                  >
                    <div className={`text-sm sm:text-[15px] font-black font-mono leading-none ${isMSelected ? "text-white" : "text-[#075985] dark:text-[#38bdf8]"}`}>
                      {m.id}
                    </div>

                    <div className="mt-1 flex items-center justify-center">
                      <span
                        className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold leading-none ${
                          activeOrdersCount > 0
                            ? isMSelected
                              ? "bg-white text-[#075985]"
                              : "bg-[#edf7fb] dark:bg-blue-950/80 text-[#075985] dark:text-blue-300 border border-[#b9c9d2] dark:border-blue-800"
                            : isMSelected
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                        }`}
                      >
                        {activeOrdersCount > 0 ? `${activeOrdersCount} ใบ` : "ว่าง"}
                      </span>
                    </div>

                    {isMSelected && (
                      <div className="absolute top-1 right-1 p-0.5 rounded-[3px] bg-white/20 text-white">
                        <Check size={9} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Machine Orders for Operator Receive */}
          <div className="p-2.5 sm:p-3 rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-xs space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#1e3a5f]/60">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                  <ShieldCheck size={16} />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-mono font-bold text-[#075985] dark:text-[#38bdf8]">
                      [ เครื่อง {selectedOutboundMachine} ]
                    </span>
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-[3px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {machineOrders.filter((o) => !o.operatorDismissed).length} {isThai ? "ใบสั่งในคิว" : "orders"}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
                    {isThai ? "สถานะการรับงานหน้าเครื่อง (Operator Work Receipt)" : "Operator Work Receipt"}
                  </h3>
                </div>
              </div>
            </div>

            {/* List of Orders and Batches in Queue (Completed orders remain until staff manually removes them) */}
            {(() => {
              const activeMachineOrders = machineOrders.filter((order) => !order.operatorDismissed);

              if (activeMachineOrders.length === 0) {
                return (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    {isThai ? "ยังไม่มีใบสั่งเบิกสำหรับเครื่องจักรนี้ในคิว" : "No orders in queue for this machine."}
                  </div>
                );
              }

              return (
                <div className="space-y-2">
                  {activeMachineOrders.map((order) => {
                    const validOrderItems = order.items.filter((i) => Boolean(i.batch && /^[A-Za-z0-9]{10}$/.test(i.batch.trim())));
                    const displayItems = validOrderItems.length > 0 ? validOrderItems : order.items;
                    const verifiedCount = displayItems.filter((i) => isItemMachineIssued(i)).length;
                    const pendingCount = displayItems.filter((i) => !isItemMachineIssued(i)).length;
                    const totalCount = displayItems.length;
                    const isOrderCompleted = totalCount > 0 && pendingCount === 0;
                    const isExpanded = expandedOrderNos.includes(order.orderNo);
                    return (
                      <div
                        key={order.orderNo}
                        className={`rounded-[4px] border shadow-xs overflow-hidden transition-all ${
                          isOrderCompleted
                            ? "border-emerald-300 dark:border-emerald-800/80 bg-white dark:bg-[#0c1930]"
                            : "border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930]"
                        }`}
                      >
                        <div
                          onClick={(e) => toggleOrderExpand(order.orderNo, e)}
                          className={`p-2 sm:p-2.5 border-b flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isOrderCompleted
                              ? "bg-emerald-50/60 dark:bg-[#0e242b] border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100/50 dark:hover:bg-[#13303a]"
                              : "bg-[#f5f7fa] dark:bg-[#0d1b33] border-[#b9c9d2]/70 dark:border-[#1e3a5f] hover:bg-[#edf7fb] dark:hover:bg-[#13233f]"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-xs sm:text-[13px] font-mono font-bold text-[#075985] dark:text-[#38bdf8]">
                              #{order.orderNo}
                            </span>
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              {isThai ? "เครื่อง:" : "Machine:"} <strong className="font-mono">{order.machineId}</strong>
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {order.createdAt} ({order.createdDate})
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            {isOrderCompleted ? (
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] text-xs font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />
                                <span>{isThai ? `จ่ายครบทุกรายการแล้ว (${verifiedCount}/${totalCount})` : `All Dispensed (${verifiedCount}/${totalCount})`}</span>
                              </span>
                            ) : (
                              <>
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] text-xs font-bold bg-[#edf7fb] dark:bg-blue-950/80 text-[#075985] dark:text-blue-300 border border-[#b9c9d2] dark:border-blue-800 whitespace-nowrap">
                                  <Clock size={12} />
                                  <span>{isThai ? `รอแสกนจ่าย(${pendingCount}/${totalCount})` : `Waiting Scan Issue (${pendingCount}/${totalCount})`}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedOutboundMachine(order.machineId);
                                    setBarcodeInput("");
                                    setScanStatus(null);
                                    setIsScannerModalOpen(true);
                                  }}
                                  className={FIORI_BTN_COMPACT_PRIMARY}
                                >
                                  <Barcode size={13} />
                                  <span>{isThai ? "สแกนจ่าย" : "Scan Issue"}</span>
                                </button>
                              </>
                            )}

                            {/* Manual delete/remove button for staff */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteMachineOrder(order.orderNo, isOrderCompleted);
                              }}
                              title={isThai ? "ลบใบสั่งเบิกนี้ออกจากคิว" : "Remove order from queue"}
                              className={`hidden ${FIORI_BTN_COMPACT_DANGER}`}
                            >
                              <Trash2 size={13} />
                              <span className="hidden sm:inline">{isThai ? "ลบออกจากคิว" : "Remove"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => toggleOrderExpand(order.orderNo, e)}
                              className={`${FIORI_BTN_ICON_SECONDARY} !h-[28px] !w-[28px]`}
                            >
                              {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                {isThai ? "รายการ Batch ที่จัดส่งมายังเครื่องจักร:" : "Batches delivered to machine:"}
                              </div>
                             </div>

                            {(() => {
                              const totalItemsCount = displayItems.length;
                              const totalPages = Math.max(1, Math.ceil(totalItemsCount / operatorItemPageSize));
                              const rawPage = operatorItemPages[order.orderNo] || 1;
                              const currentPage = Math.min(Math.max(1, rawPage), totalPages);
                              const startIndex = (currentPage - 1) * operatorItemPageSize;
                              const endIndex = Math.min(startIndex + operatorItemPageSize, totalItemsCount);
                              const paginatedDisplayItems = displayItems.slice(startIndex, endIndex);

                              const setOperatorOrderPage = (newPage: number) => {
                                setOperatorItemPages((prev) => ({
                                  ...prev,
                                  [order.orderNo]: Math.min(Math.max(1, newPage), totalPages),
                                }));
                              };

                              return (
                                <div className="overflow-x-auto border rounded-lg border-slate-200 dark:border-[#1e3a5f]">
                                  <table className="w-full text-left border-collapse text-[10.5px] sm:text-xs whitespace-nowrap">
                                    <colgroup>
                                      <col className="w-10 sm:w-12" />
                                      <col className="w-24 sm:w-32" />
                                      <col className="w-20 sm:w-28" />
                                      <col className="w-20 sm:w-28" />
                                      <col className="w-20 sm:w-28" />
                                      <col className="w-24 sm:w-36" />
                                      <col className="w-32 sm:w-44" />
                                    </colgroup>
                                    <thead className="bg-slate-100 dark:bg-[#152646] text-slate-700 dark:text-slate-300 font-bold uppercase tracking-wider text-[10px] sm:text-[11px] border-b border-slate-200 dark:border-[#1e3a5f]">
                                      <tr>
                                        <th className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center whitespace-nowrap">No.</th>
                                        <th className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center whitespace-nowrap">Batch</th>
                                        <th className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center whitespace-nowrap">{isThai ? "ความหนา" : "Thickness"}</th>
                                        <th className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center whitespace-nowrap">{isThai ? "หน้ากว้าง" : "Width"}</th>
                                        <th className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center whitespace-nowrap">Req Qty</th>
                                        <th className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center whitespace-nowrap">Status</th>
                                        <th className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-left whitespace-nowrap">
                                          {isThai ? "ผู้สแกน / ผู้จ่าย" : "Scanned / Issued By"}
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200 dark:divide-[#1e3a5f]">
                                      {paginatedDisplayItems.map((item, idx) => {
                                        const isIssuedAtMachine = isItemMachineIssued(item, order.orderNo);
                                        const isPrepared = item.status === "verified" || isIssuedAtMachine;
                                        const rowNumber = startIndex + idx + 1;

                                        const bKey = item.batch.trim().toUpperCase();
                                        const sapRec = sapMasterMap.get(bKey);
                                        const inbRec = inboundList.find((r) => r.batch.trim().toUpperCase() === bKey);
                                        const outRec = outboundList.find((r) => r.batch.trim().toUpperCase() === bKey);

                                        const rawThick =
                                          sapRec?.certThickness ||
                                          sapRec?.targetThickness ||
                                          inbRec?.certThickness ||
                                          inbRec?.targetThickness ||
                                          outRec?.certThickness ||
                                          outRec?.targetThickness ||
                                          "";
                                        const rawWidth =
                                          sapRec?.width ||
                                          inbRec?.width ||
                                          outRec?.width ||
                                          "";

                                        const isValidDim = (v: string) =>
                                          Boolean(v && v !== "-" && v !== "รอข้อมูล SAP" && v !== "รอระบบ SAP");

                                        let thicknessDisplay = "-";
                                        let widthDisplay = "-";

                                        if (isValidDim(rawThick) || isValidDim(rawWidth)) {
                                          thicknessDisplay = isValidDim(rawThick)
                                            ? formatDimension2Decimals(rawThick, "-")
                                            : "-";
                                          widthDisplay = isValidDim(rawWidth)
                                            ? formatDimension2Decimals(rawWidth, "-")
                                            : "-";
                                        } else if (item.description) {
                                          const dimMatch = item.description.match(
                                            /(\d+(?:\.\d+)?)\s*(?:mm|มม\.?)?\s*[xX*×]\s*(\d+(?:\.\d+)?)/
                                          );
                                          if (dimMatch) {
                                            thicknessDisplay = `${parseFloat(dimMatch[1]).toFixed(2)} mm`;
                                            widthDisplay = `${parseFloat(dimMatch[2]).toFixed(2)} mm`;
                                          }
                                        }

                                        return (
                                          <tr
                                            key={item.id}
                                            className={`transition-colors ${
                                              isIssuedAtMachine
                                                ? "bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30"
                                                : isPrepared
                                                ? "bg-blue-50/20 dark:bg-blue-950/10 hover:bg-blue-50/40"
                                                : "hover:bg-slate-50 dark:hover:bg-[#101d35]"
                                            }`}
                                          >
                                            <td className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center font-mono text-slate-500 whitespace-nowrap">{rowNumber}</td>
                                            <td className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center font-mono font-black text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                              {item.batch.trim()}
                                            </td>
                                            <td className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center font-mono font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                              {thicknessDisplay}
                                            </td>
                                            <td className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center font-mono font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                              {widthDisplay}
                                            </td>
                                            <td className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center font-mono font-bold whitespace-nowrap">
                                              {item.reqQty > 0 ? `${item.reqQty.toLocaleString()} ${item.unit || "KG"}` : "-"}
                                            </td>
                                            <td className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-center whitespace-nowrap">
                                              {isIssuedAtMachine ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                                  <Check size={11} />
                                                  {isThai ? "จ่ายแล้ว" : "Issued"}
                                                  {item.machineIssuedAt ? ` (${item.machineIssuedAt})` : ""}
                                                </span>
                                              ) : isPrepared ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-800">
                                                  <Clock size={11} />
                                                  {isThai ? "เตรียมแล้ว (รอรับเข้า)" : "Prepared (Pending Receive)"}
                                                </span>
                                              ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                                  <Clock size={11} />
                                                  {isThai ? "รอเตรียม" : "Pending Prep"}
                                                </span>
                                              )}
                                            </td>
                                            <td className="!py-2 !px-1.5 sm:!p-2.5 sm:!px-3 !text-left whitespace-nowrap text-[10px] sm:text-[11px]">
                                              {(() => {
                                                const prepActor = item.scannedBy || order.confirmedBy;
                                                const issueActor =
                                                  item.machineIssuedBy ||
                                                  (isIssuedAtMachine ? outRec?.scannedBy : undefined);
                                                if (!prepActor && !issueActor) {
                                                  return (
                                                    <span className="text-slate-400 dark:text-slate-500">
                                                      -
                                                    </span>
                                                  );
                                                }
                                                return (
                                                  <div className="flex flex-col gap-0.5 leading-tight">
                                                    {prepActor && (
                                                      <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
                                                        <User size={10} className="text-blue-500 shrink-0" />
                                                        <span>
                                                          {isThai ? "เตรียม:" : "Prep:"} {prepActor}
                                                        </span>
                                                      </span>
                                                    )}
                                                    {issueActor && (
                                                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                                                        <User size={10} className="text-emerald-500 shrink-0" />
                                                        <span>
                                                          {isThai ? "จ่าย:" : "Issued:"} {issueActor}
                                                        </span>
                                                      </span>
                                                    )}
                                                  </div>
                                                );
                                              })()}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>

                                  {/* Pagination Footer for Operator Work Receipt Table */}
                                  <div className="px-1.5 py-1 sm:px-3 sm:py-1.5 bg-slate-50 dark:bg-[#0c1930] border-t border-slate-200 dark:border-[#1e3a5f] flex flex-nowrap items-center justify-between gap-1 sm:gap-2 text-[9.5px] sm:text-xs whitespace-nowrap overflow-x-auto">
                                    <div className="text-slate-600 dark:text-slate-300 font-medium text-[9.5px] sm:text-[11px] whitespace-nowrap">
                                      {isThai
                                        ? `แสดง ${totalItemsCount === 0 ? 0 : startIndex + 1}-${endIndex} จาก ${totalItemsCount}`
                                        : `${totalItemsCount === 0 ? 0 : startIndex + 1}-${endIndex} of ${totalItemsCount}`}
                                    </div>

                                    <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
                                      <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                        <span>{isThai ? "แถว:" : "Rows:"}</span>
                                        <select
                                          value={operatorItemPageSize}
                                          onChange={(e) => {
                                            setOperatorItemPageSize(Number(e.target.value));
                                            setOperatorOrderPage(1);
                                          }}
                                          className="h-[28px] px-2 !text-[12px] rounded-[4px] bg-white dark:bg-[#041029] border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-800 dark:text-slate-200 cursor-pointer focus:border-[#087eaf] focus:outline-none"
                                        >
                                          <option value={5}>5</option>
                                          <option value={10}>10</option>
                                          <option value={20}>20</option>
                                        </select>
                                      </div>

                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => setOperatorOrderPage(1)}
                                          disabled={currentPage <= 1}
                                          className={`${FIORI_BTN_ICON_SECONDARY} !h-[28px] !w-[28px]`}
                                          title={isThai ? "หน้าแรก" : "First page"}
                                        >
                                          <ChevronsLeft size={12} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setOperatorOrderPage(currentPage - 1)}
                                          disabled={currentPage <= 1}
                                          className={FIORI_BTN_COMPACT_SECONDARY}
                                        >
                                          <ChevronLeft size={12} />
                                          <span className="hidden sm:inline">{isThai ? "ก่อนหน้า" : "Prev"}</span>
                                        </button>

                                        <div className="h-[28px] inline-flex items-center px-2.5 rounded-[4px] bg-[#edf7fb] dark:bg-[#111e38] font-mono text-[12px] font-bold text-[#075985] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                                          {currentPage}/{totalPages}
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => setOperatorOrderPage(currentPage + 1)}
                                          disabled={currentPage >= totalPages}
                                          className={FIORI_BTN_COMPACT_SECONDARY}
                                        >
                                          <span className="hidden sm:inline">{isThai ? "ถัดไป" : "Next"}</span>
                                          <ChevronRight size={12} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setOperatorOrderPage(totalPages)}
                                          disabled={currentPage >= totalPages}
                                          className={`${FIORI_BTN_ICON_SECONDARY} !h-[28px] !w-[28px]`}
                                          title={isThai ? "หน้าสุดท้าย" : "Last page"}
                                        >
                                          <ChevronsRight size={12} />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </section>
      )}

      {/* 3. Barcode Scanner Modal (Dedicated 10-Digit Alphanumeric Only Scanner - Top Flush Layout) */}
      {isScannerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm animate-fade-in"
          onMouseDown={() => setIsScannerModalOpen(false)}
        >
          <div
            className="w-full max-w-md h-full sm:h-auto sm:max-h-[94vh] flex flex-col rounded-none sm:rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0c1930] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden font-sans transition-colors"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* 1. Header & Top bar */}
            <div className="px-4 py-3 border-b flex items-center justify-between bg-[#f5f7fa] dark:bg-[#0a1526] border-[#b9c9d2] dark:border-slate-800/80 flex-shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] flex items-center justify-center flex-shrink-0">
                  <Barcode size={18} />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate tracking-tight">
                  {activeMode === "operator_receive"
                    ? (isThai
                        ? `สแกนรับงานเข้าเครื่อง [ ${selectedOutboundMachine} ]`
                        : `Receive at Machine [ ${selectedOutboundMachine} ]`)
                    : isThai
                    ? `สแกนรับเข้าจากเครื่องจักร [ ${selectedMachine || "SM03"} ]`
                    : `Inbound Scan from Machine [ ${selectedMachine || "SM03"} ]`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsScannerModalOpen(false)}
                className={FIORI_BTN_ICON_SECONDARY}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1 bg-white dark:bg-[#0c1930]">
              {/* 1. Camera Viewfinder Section (Top-most) */}
              {isCameraActive ? (
                <div className="w-full">
                  <CameraBarcodeScanner
                    isThai={isThai}
                    placeholderText={isThai ? "เล็งกล้องไปที่บาร์โค้ด Batch 10 หลัก" : "Aim at the 10-digit Batch barcode"}
                    onScan={(decoded) => {
                      const cleaned = cleanBarcode(decoded);
                      if (cleaned) {
                        processBarcodeSubmission(cleaned);
                      }
                    }}
                    onClose={() => setIsCameraActive(false)}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between p-2.5 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0a1526]/80 border border-[#b9c9d2] dark:border-slate-800/80">
                  <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                    {isThai ? "กล้องถูกปิดอยู่ (พร้อมรับการยิงด้วยเครื่องสแกนบาร์โค้ด)" : "Camera is off (Ready for handheld scanner)"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCameraActive(true)}
                    className={FIORI_BTN_SECONDARY}
                  >
                    <Camera size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
                    <span>{isThai ? "เปิดกล้อง" : "Open Camera"}</span>
                  </button>
                </div>
              )}

              {/* 4. Input & Status Section */}
              <form onSubmit={handleFormSubmit} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      ref={modalScannerInputRef}
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      value={barcodeInput}
                      onChange={handleInputChange}
                      maxLength={10}
                      disabled={activeMode === "inbound" && (isInboundWidthLimitLocked || currentSessionWidthMm >= 2000)}
                      placeholder={
                        activeMode === "inbound" && (isInboundWidthLimitLocked || currentSessionWidthMm >= 2000)
                          ? (isThai ? "หน้ากว้างสะสมเกิน 2.00 ม." : "Width limit reached")
                          : (isThai ? "พร้อมรับการยิงบาร์โค้ด" : "Ready for barcode input")
                      }
                      className={`w-full h-[38px] pl-3.5 pr-14 !text-[15px] font-mono rounded-[4px] border transition-colors focus:outline-none ${
                        activeMode === "inbound" && (isInboundWidthLimitLocked || currentSessionWidthMm >= 2000)
                          ? "bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-700/80 text-rose-700 dark:text-rose-300 placeholder-rose-400 dark:placeholder-rose-500/70 cursor-not-allowed"
                          : "bg-white dark:bg-[#041029] border-[#b9c9d2] dark:border-[#1e3a5f] focus:border-[#087eaf] dark:focus:border-[#38bdf8] text-slate-900 dark:text-slate-100 placeholder-slate-400"
                      }`}
                    />
                    {/* Inline counter badge 0/10 */}
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                      <span className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-[3px] ${
                        barcodeInput.length === 10
                          ? "text-[#107e3e] dark:text-emerald-300 bg-[#edf7f1] dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-500/40 font-bold"
                          : "text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60"
                      }`}>
                        {barcodeInput.length}/10
                      </span>
                    </div>
                  </div>

                  {/* SAP Fiori Scan Button */}
                  <button
                    type="submit"
                    disabled={activeMode === "inbound" && (isInboundWidthLimitLocked || currentSessionWidthMm >= 2000)}
                    className={`${FIORI_BTN_PRIMARY} min-h-[38px]`}
                  >
                    <Barcode size={15} />
                    <span>{isThai ? "สแกน" : "Scan"}</span>
                  </button>
                </div>
              </form>

              {/* Real-time Scan Status Banner */}
              {scanStatus && (
                <div
                  className={`p-2.5 rounded-xl flex items-center justify-between text-xs font-semibold ${
                    scanStatus.type === "success"
                      ? "bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700/70 text-emerald-800 dark:text-emerald-300"
                      : "bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700/70 text-rose-800 dark:text-rose-300"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {scanStatus.type === "success" ? (
                      <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    ) : (
                      <AlertTriangle size={15} className="text-rose-600 dark:text-rose-400 flex-shrink-0" />
                    )}
                    <span>{scanStatus.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScanStatus(null)}
                    className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              {/* Operator Receive Checklist (when in operator_receive mode) */}
              {activeMode === "operator_receive" ? (
                (() => {
                  const targetMOrders = pickLists.filter(
                    (o) => o.machineId === selectedOutboundMachine && !o.operatorDismissed
                  );
                  const allMItems = targetMOrders.flatMap((o) =>
                    o.items
                      .filter((i) => Boolean(i.batch && /^[A-Za-z0-9]{10}$/.test(i.batch.trim())))
                      .map((i) => ({ ...i, orderNo: o.orderNo }))
                  );
                  const issuedCount = allMItems.filter((i) => isItemMachineIssued(i, i.orderNo)).length;

                  return (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#0a1526]/80 border border-slate-200 dark:border-slate-800/80">
                        <div className="flex items-center gap-2">
                          <Package size={15} className="text-blue-600 dark:text-blue-400" />
                          <span className="text-xs font-semibold dark:font-medium text-slate-700 dark:text-slate-200">
                            {isThai ? `รายการรอรับเข้าเครื่อง [${selectedOutboundMachine}]:` : `Items for [${selectedOutboundMachine}]:`}
                          </span>
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-blue-700 dark:text-blue-300 font-mono tabular-nums">
                          {issuedCount} / {allMItems.length} {isThai ? "รายการสำเร็จ" : "received"}
                        </div>
                      </div>

                      {allMItems.length > 0 && (
                        <div className="border rounded-xl overflow-hidden bg-white dark:bg-[#0a1526]/60 border-slate-200 dark:border-slate-800/80">
                          <div className="max-h-48 overflow-y-auto">
                            <table className="w-full text-xs text-left border-collapse">
                              <thead className="bg-slate-100 dark:bg-[#111e38] text-slate-700 dark:text-slate-300 font-semibold dark:font-medium border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                                <tr>
                                  <th className="p-2 text-left font-mono font-bold">Batch</th>
                                  <th className="p-2 text-left font-mono font-bold">{isThai ? "ใบสั่ง" : "Order"}</th>
                                  <th className="p-2 text-center font-bold">{isThai ? "สถานะ" : "Status"}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                                {allMItems.map((itm) => {
                                  const isIssued = isItemMachineIssued(itm, itm.orderNo);
                                  const isPrepared = itm.status === "verified" || isIssued;
                                  return (
                                    <tr
                                      key={`${itm.orderNo}-${itm.id}`}
                                      className={`transition-colors select-none ${
                                        isIssued
                                          ? "bg-emerald-50/80 dark:bg-emerald-950/30"
                                          : isPrepared
                                          ? "bg-blue-50/40 dark:bg-[#111e38]/70"
                                          : "bg-white dark:bg-[#0a1526]/40 opacity-85 dark:opacity-70"
                                      }`}
                                    >
                                      <td className="p-2 font-mono font-bold text-cyan-700 dark:text-cyan-400">
                                        {itm.batch}
                                      </td>
                                      <td className="p-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                        #{itm.orderNo}
                                      </td>
                                      <td className="p-2 text-center">
                                        {isIssued ? (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                                            <Check size={10} />
                                            <span>{isThai ? "จ่ายแล้ว" : "Issued"}</span>
                                          </span>
                                        ) : isPrepared ? (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-600 text-white shadow-2xs">
                                            <Barcode size={10} />
                                            <span>{isThai ? "เตรียมแล้ว (รอสแกน)" : "Ready (Wait Scan)"}</span>
                                          </span>
                                        ) : (
                                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold dark:font-medium bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800/60">
                                            {isThai ? "รอเตรียมเบิก" : "Pending Prep"}
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <>
                  {/* 5. Scan Summary / Batch Info: Single unified card */}
                  <div className="rounded-xl bg-slate-50 dark:bg-[#0a1526]/90 border border-slate-200 dark:border-slate-800/80 p-3 flex items-center justify-between gap-3 shadow-xs dark:shadow-sm">
                    {/* Left side: green package icon */}
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="p-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                        <Package size={16} />
                      </div>
                      <span className="text-xs sm:text-sm font-semibold dark:font-medium text-slate-800 dark:text-white truncate">
                        {isThai ? "สแกนแล้วในรอบนี้:" : "Scanned this round:"}
                      </span>
                    </div>

                    {/* Right side: Bold green count + width */}
                    <div className="text-right flex-shrink-0">
                      <div className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                        {currentSessionBatches.length} {isThai ? "รายการ" : "items"} ({currentSessionWeightKg.toLocaleString()} kg)
                      </div>
                      <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400/80 font-medium tabular-nums">
                        {isThai
                          ? `หน้ากว้างสะสม: ${currentSessionWidthMeters} / 2.00 ม.`
                          : `Width: ${currentSessionWidthMeters} / 2.00 m`}
                      </div>
                    </div>
                  </div>

                  {/* Scanned Items List (Directly Below Barcode Input & Summary) */}
                  {currentSessionBatches.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      {/* Selection Toolbar: Select All + Delete Selected Button */}
                      <div className="flex items-center justify-between gap-2 px-1">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={selectedBatchIds.length > 0 && selectedBatchIds.length === currentSessionBatches.length}
                            onChange={handleToggleSelectAll}
                            className="w-4 h-4 accent-rose-600 rounded cursor-pointer"
                          />
                          <span>
                            {isThai ? "เลือกทั้งหมด" : "Select All"} ({selectedBatchIds.length}/{currentSessionBatches.length})
                          </span>
                        </label>

                        {selectedBatchIds.length > 0 && (
                          <button
                            type="button"
                            onClick={handleDeleteSelected}
                            className={FIORI_BTN_COMPACT_DANGER}
                          >
                            <Trash2 size={12} />
                            <span>
                              {isThai
                                ? `ลบที่เลือก (${selectedBatchIds.length})`
                                : `Delete (${selectedBatchIds.length})`}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Clean, Mobile-friendly Scan List */}
                      <div className="max-h-48 overflow-y-auto space-y-1.5 rounded-[4px] p-2 bg-[#f5f7fa] dark:bg-[#0a1526]/60 border border-[#b9c9d2] dark:border-slate-800/80">
                        {currentSessionBatches.map((item, idx) => {
                          const isChecked = selectedBatchIds.includes(item.id);
                          return (
                            <div
                              key={item.id}
                              onClick={() => handleToggleSelectBatch(item.id)}
                              className={`flex items-center justify-between text-xs py-2 px-3 rounded-[4px] border transition-colors cursor-pointer select-none ${
                                isChecked
                                  ? "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800/80 text-rose-950 dark:text-white"
                                  : "bg-white dark:bg-[#111e38]/80 border-[#b9c9d2] dark:border-slate-800/80 text-slate-800 dark:text-slate-200 hover:bg-[#edf7fb] dark:hover:bg-[#16294a]"
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    handleToggleSelectBatch(item.id);
                                  }}
                                  className="w-4 h-4 accent-[#087eaf] rounded cursor-pointer"
                                />
                                <span className="font-mono text-slate-400 dark:text-slate-500 text-[11px] min-w-[20px]">
                                  #{idx + 1}
                                </span>
                                <span className="font-mono font-bold text-sm tracking-wide text-[#075985] dark:text-[#38bdf8]">
                                  {item.batch}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteRecordFromSession(item.id, item.batch);
                                }}
                                className={`${FIORI_BTN_ICON_DANGER} !h-[28px] !w-[28px]`}
                                title={isThai ? "ลบรายการนี้" : "Delete this item"}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Destination Rack Selector for Operator Receive (Bottom Section below Camera / Checklist) */}
              {activeMode === "operator_receive" && (
                <div className="p-3 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0a1526]/80 border border-[#b9c9d2] dark:border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 min-w-0">
                      <Scale size={14} className="text-[#087eaf] dark:text-[#38bdf8] flex-shrink-0" />
                      <span className="truncate">{isThai ? `ระบุแคร่ปลายทางเครื่อง [${selectedOutboundMachine}]:` : `Destination Rack for [${selectedOutboundMachine}]:`}</span>
                      <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold flex-shrink-0">* ({isThai ? "บังคับระบุ" : "Required"})</span>
                    </span>
                    {destinationRacks.find((r) => r.rackId === selectedDestinationRackId) && (
                      <span className="text-[11px] font-mono text-[#075985] dark:text-[#38bdf8] font-bold flex-shrink-0">
                        {isThai ? "แคร่: " : "Rack: "}
                        {destinationRacks.find((r) => r.rackId === selectedDestinationRackId)?.rackNameTh}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    {destinationRacks.map((rack, rIdx) => {
                      const isSelected = selectedDestinationRackId === rack.rackId;
                      const isMaintenance = rack.status === "maintenance";
                      const accWidth = calculateAccumulatedWidthMm(rack.coils);
                      const remainingMm = Math.max(0, rack.maxCapacityMm - accWidth);
                      const percent = Math.min(100, Math.round((accWidth / rack.maxCapacityMm) * 100));

                      return (
                        <button
                          key={`${rack.rackId}-${rIdx}`}
                          type="button"
                          disabled={isMaintenance}
                          onClick={() => setSelectedDestinationRackId(rack.rackId)}
                          className={`p-2 rounded-[4px] border text-left transition-colors relative cursor-pointer ${
                            isMaintenance
                              ? "opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-800"
                              : isSelected
                              ? "bg-[#087eaf] text-white border-[#087eaf] shadow-xs"
                              : "bg-white dark:bg-[#111e38] text-slate-800 dark:text-slate-200 border-[#b9c9d2] dark:border-[#1e3a5f] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:hover:bg-[#16294a]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono font-bold text-[11px] sm:text-xs truncate flex items-center gap-1 min-w-0">
                              {isSelected && (
                                <span className="p-0.5 rounded-[3px] bg-white text-[#087eaf] inline-flex items-center justify-center flex-shrink-0">
                                  <Check size={8} className="stroke-[3]" />
                                </span>
                              )}
                              <span className="truncate">{rack.rackNameTh}</span>
                            </span>
                            {!isMaintenance && (
                              <span className={`text-[9px] font-mono font-bold flex-shrink-0 ${isSelected ? "text-sky-100" : "text-slate-500 dark:text-slate-400"}`}>
                                {percent}%
                              </span>
                            )}
                          </div>
                          <div className={`text-[9.5px] sm:text-[10px] mt-0.5 flex items-center justify-between ${isSelected ? "text-sky-100" : "text-slate-500 dark:text-slate-400"}`}>
                            {isMaintenance ? (
                              <span className="text-amber-600 dark:text-amber-400 font-bold text-[9px]">ซ่อมบำรุง</span>
                            ) : (
                              <>
                                <span className="opacity-80">ว่าง:</span>
                                <span className={`font-mono font-bold ${isSelected ? "text-white" : remainingMm === 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                  {remainingMm.toLocaleString()} mm
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 6. Bottom Primary Buttons: SAP Fiori Footer */}
            <div className="p-3 sm:p-4 border-t bg-[#f5f7fa] dark:bg-[#0a1526] border-[#b9c9d2] dark:border-slate-800/80 flex-shrink-0 mt-auto space-y-2.5">
              {activeMode === "inbound" && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="slit-inbound-transfer-doc-no"
                      className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                    >
                      <FileText size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                      <span>{isThai ? "เลขที่ใบโอนย้าย" : "Transfer Document No."}</span>
                    </label>
                    {inboundTransferDocNo.trim() && (
                      <button
                        type="button"
                        onClick={() => setInboundTransferDocNo("")}
                        className="text-xs font-semibold text-[#075985] dark:text-[#38bdf8] hover:text-rose-600 cursor-pointer"
                      >
                        {isThai ? "ล้าง" : "Clear"}
                      </button>
                    )}
                  </div>
                  <input
                    id="slit-inbound-transfer-doc-no"
                    type="text"
                    maxLength={64}
                    value={inboundTransferDocNo}
                    onChange={(e) => setInboundTransferDocNo(e.target.value)}
                    placeholder={
                      isThai
                        ? "กรอกเลขที่ใบโอนย้ายของรอบนี้..."
                        : "Enter transfer document no. for this round..."
                    }
                    className={`w-full px-3 font-mono font-semibold ${FIORI_CONTROL_INPUT}`}
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsScannerModalOpen(false)}
                  className={`flex-1 min-h-[38px] ${FIORI_BTN_SECONDARY}`}
                >
                  {isThai ? "ปิด / ยกเลิก" : "Close / Cancel"}
                </button>
                <button
                  type="button"
                  onClick={handleDoneBatchScanning}
                  className={`flex-1 min-h-[38px] ${FIORI_BTN_SUCCESS}`}
                >
                  <Check size={15} className="stroke-[2.5]" />
                  <span>{isThai ? "เสร็จสิ้นการสแกน" : "Finish Scanning"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3.1 Mandatory Location Scanner Modal (Chained Modal Workflow - Top Flush Layout) */}
      {isLocationModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-0 pt-0 sm:px-4 sm:pt-0 bg-slate-950/75 backdrop-blur-sm animate-fade-in"
          onMouseDown={() => setIsLocationModalOpen(false)}
        >
          <div
            className="w-full max-w-md mt-0 rounded-b-2xl rounded-t-none border-t-0 border bg-white dark:bg-[#111e38] border-slate-200 dark:border-[#1e3a5f] shadow-2xl overflow-hidden"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-3.5 sm:p-4 border-b flex items-center justify-between bg-[#f5f7fa] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                  <Layers size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isThai ? "สแกน Location จัดเก็บ" : "Scan Storage Location"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLocationModalOpen(false)}
                className={FIORI_BTN_ICON_SECONDARY}
                aria-label={isThai ? "ปิด" : "Close"}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-3">
              {/* Error Message if empty */}
              {locationScanError && (
                <div className="p-2.5 rounded-[4px] bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={15} className="flex-shrink-0" />
                  <span>{locationScanError}</span>
                </div>
              )}

              {/* 1. Location Barcode Input Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleConfirmLocationSubmission();
                }}
                className="space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 min-w-0">
                      <Barcode size={15} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                      <span className="truncate">
                        {isThai ? (
                          <>
                            <span className="sm:hidden">สแกน Location:</span>
                            <span className="hidden sm:inline">สแกนบาร์โค้ด Location จัดเก็บ:</span>
                          </>
                        ) : (
                          <>
                            <span className="sm:hidden">Location:</span>
                            <span className="hidden sm:inline">Scan Location Barcode:</span>
                          </>
                        )}
                      </span>
                      <span className="text-xs sm:text-[10px] text-rose-500 font-bold uppercase shrink-0">
                        *
                        <span className="hidden sm:inline">
                          {isThai ? " บังคับระบุ" : " Required"}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsLocationCameraActive((prev) => !prev)}
                      className={`${isLocationCameraActive ? FIORI_BTN_COMPACT_DANGER : FIORI_BTN_COMPACT_SECONDARY} shrink-0`}
                    >
                      <Camera size={13} />
                      <span>{isLocationCameraActive ? (isThai ? "ปิดกล้อง" : "Close Cam") : (isThai ? "เปิดกล้องสแกน" : "Camera Scan")}</span>
                    </button>
                  </div>

                  {/* Camera Barcode Scanner Viewfinder for Location */}
                  {isLocationCameraActive && (
                    <div className="mb-2">
                      <CameraBarcodeScanner
                        isThai={isThai}
                        placeholderText={isThai ? "เล็งกล้องไปที่บาร์โค้ด Location จัดเก็บ" : "Aim camera at Location barcode"}
                        onScan={(decoded) => {
                          const rawVal = cleanBarcode(decoded)
                            .replace(/[\r\n\t\0\x02\x03\x04]+/g, "")
                            .replace(/^\*+|\*+$/g, "")
                            .toUpperCase();
                          if (rawVal) {
                            setLocationBarcode(rawVal);
                            setSelectedLocationLayer(null);
                            if (locationScanError) setLocationScanError(null);
                            if (activeMode === "inbound") {
                              setLocationLayerPrompt(
                                isThai
                                  ? `สแกน Location [${stripLocationLayerSuffix(rawVal)}] แล้ว — กรุณาเลือกชั้นที่วางก่อนยืนยันรับเข้า`
                                  : `Location [${stripLocationLayerSuffix(rawVal)}] scanned — please select a stack layer before confirming.`
                              );
                            }
                            if (soundEnabled) playScanSound(true);
                            setIsLocationCameraActive(false);
                          }
                        }}
                        onClose={() => {
                          setIsLocationCameraActive(false);
                          setTimeout(() => {
                            if (locationInputRef.current) {
                              locationInputRef.current.focus();
                            }
                          }, 100);
                        }}
                      />
                    </div>
                  )}

                  <div className="relative">
                    <input
                      ref={locationInputRef}
                      type="text"
                      autoFocus
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      value={locationBarcode}
                      onChange={(e) => {
                        const rawVal = e.target.value
                          .replace(/[\r\n\t\0\x02\x03\x04]+/g, "")
                          .replace(/^\*+|\*+$/g, "")
                          .toUpperCase();
                        if (
                          stripLocationLayerSuffix(rawVal) !==
                          stripLocationLayerSuffix(locationBarcode)
                        ) {
                          setSelectedLocationLayer(null);
                          setLocationLayerPrompt(null);
                        }
                        setLocationBarcode(rawVal);
                        if (locationScanError) setLocationScanError(null);
                      }}
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          activeMode === "inbound" &&
                          locationBarcode.trim() &&
                          !selectedLocationLayer
                        ) {
                          e.preventDefault();
                          locationInputRef.current?.blur();
                          setLocationScanError(null);
                          setLocationLayerPrompt(
                            isThai
                              ? `สแกน Location [${stripLocationLayerSuffix(locationBarcode)}] แล้ว — กรุณาเลือกชั้นที่วางก่อนยืนยันรับเข้า`
                              : `Location [${stripLocationLayerSuffix(locationBarcode)}] scanned — please select a stack layer before confirming.`
                          );
                          if (soundEnabled) playScanSound(true);
                        }
                      }}
                      placeholder={isThai ? "ยิงบาร์โค้ด Location จัดเก็บ..." : "Scan Location barcode..."}
                      className="w-full pl-4 pr-11 py-2.5 text-base sm:text-lg font-mono font-black tracking-wider rounded-xl bg-white dark:bg-[#0c1930] border-2 border-cyan-500 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-4 focus:ring-cyan-500/20 shadow-inner"
                    />
                    {locationBarcode.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setLocationBarcode("");
                          setSelectedLocationLayer(null);
                          setLocationLayerPrompt(null);
                          setLocationScanError(null);
                          setTimeout(() => locationInputRef.current?.focus(), 40);
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={isThai ? "ล้างเพื่อสแกน Location ใหม่" : "Clear Location"}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Stack Layer Selection (Shown after scanning Location in Inbound mode before confirming) */}
                {activeMode === "inbound" && locationBarcode.trim().length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-[#0c1930] border-2 border-cyan-400/70 dark:border-cyan-500/40 space-y-2.5 animate-fade-in">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                        <Layers size={14} className="text-cyan-500" />
                        <span>{isThai ? "เลือกชั้นที่วาง:" : "Select Stack Layer:"}</span>
                        <span className="text-[10px] text-rose-500 font-extrabold">
                          {isThai ? "* เลือกก่อนยืนยัน" : "* Required"}
                        </span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-black border ${
                          selectedLocationLayer
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        }`}
                      >
                        {selectedLocationLayer
                          ? buildFinalLocationWithLayer(locationBarcode, selectedLocationLayer)
                          : isThai
                          ? "รอเลือกชั้น"
                          : "Choose Layer"}
                      </span>
                    </div>

                    {locationLayerPrompt && !selectedLocationLayer && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-300/80 dark:border-cyan-700/60 text-cyan-800 dark:text-cyan-200 text-[11px] font-semibold flex items-center gap-1.5">
                        <Info size={13} className="shrink-0 text-cyan-600 dark:text-cyan-400" />
                        <span>{locationLayerPrompt}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      {([1, 2] as const).map((layerNum) => {
                        const isL2BlockedByEmptyL1 =
                          layerNum === 2 &&
                          Boolean(
                            scannedLocationLayerStats?.isBlueBasket &&
                              scannedLocationLayerStats.layer1.count === 0
                          );
                        const isSelected =
                          !isL2BlockedByEmptyL1 &&
                          selectedLocationLayer === layerNum;
                        const stats =
                          layerNum === 1
                            ? scannedLocationLayerStats?.layer1
                            : scannedLocationLayerStats?.layer2;
                        const existingCount = stats?.count || 0;
                        const existingWidthMm = Math.round(stats?.usedWidthMm || 0);
                        const projectedWidthMm = Math.round(existingWidthMm + currentSessionWidthMm);
                        const isWidthOverflow = projectedWidthMm > 2000;

                        return (
                          <button
                            key={layerNum}
                            type="button"
                            disabled={isL2BlockedByEmptyL1}
                            onClick={() => {
                              if (isL2BlockedByEmptyL1) return;
                              setSelectedLocationLayer(layerNum);
                              setLocationScanError(null);
                              setLocationLayerPrompt(null);
                            }}
                            className={`relative p-2.5 rounded-xl border-2 text-left transition-all ${
                              isL2BlockedByEmptyL1
                                ? "bg-slate-100/80 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-55 cursor-not-allowed"
                                : isSelected
                                ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 ring-2 ring-emerald-500/25 shadow-sm cursor-pointer active:scale-[0.98]"
                                : "bg-white dark:bg-[#111e38] border-slate-200 dark:border-[#1e3a5f] hover:border-cyan-400 dark:hover:border-cyan-500/70 cursor-pointer active:scale-[0.98]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`inline-flex flex-col gap-0.5 p-1 rounded border ${
                                    isSelected
                                      ? "border-emerald-500/50 bg-emerald-500/15"
                                      : "border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800"
                                  }`}
                                >
                                  <span
                                    className={`block w-3.5 h-1.5 rounded-[2px] ${
                                      layerNum === 2
                                        ? isL2BlockedByEmptyL1
                                          ? "bg-rose-400/60"
                                          : isSelected
                                          ? "bg-emerald-500"
                                          : "bg-cyan-500"
                                        : "bg-slate-300 dark:bg-slate-600"
                                    }`}
                                  />
                                  <span
                                    className={`block w-3.5 h-1.5 rounded-[2px] ${
                                      layerNum === 1
                                        ? isSelected
                                          ? "bg-emerald-500"
                                          : "bg-cyan-500"
                                        : "bg-slate-300 dark:bg-slate-600"
                                    }`}
                                  />
                                </span>
                                <div>
                                  <div
                                    className={`text-xs font-black leading-tight ${
                                      isSelected
                                        ? "text-emerald-700 dark:text-emerald-300"
                                        : "text-slate-800 dark:text-slate-100"
                                    }`}
                                  >
                                    {isThai ? `ชั้นที่ ${layerNum}` : `Layer ${layerNum}`}
                                  </div>
                                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                    {layerNum === 1
                                      ? isThai
                                        ? "ชั้นล่าง (L1)"
                                        : "Bottom (L1)"
                                      : isThai
                                      ? "ชั้นบน (L2)"
                                      : "Top (L2)"}
                                  </div>
                                </div>
                              </div>
                              {isL2BlockedByEmptyL1 ? (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/40 text-[9.5px] font-extrabold shrink-0">
                                  {isThai ? "ห้ามวาง" : "Locked"}
                                </span>
                              ) : (
                                isSelected && (
                                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500 text-white shrink-0">
                                    <Check size={12} className="stroke-[3]" />
                                  </span>
                                )
                              )}
                            </div>

                            <div className="mt-2 pt-1.5 border-t border-slate-200/80 dark:border-[#1e3a5f] space-y-0.5">
                              {isL2BlockedByEmptyL1 ? (
                                <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                  {isThai
                                    ? "ชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า — วาง L1 ก่อน"
                                    : "Layer 1 is empty — place on L1 first"}
                                </div>
                              ) : (
                                <>
                                  <div className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                                    {existingCount === 0
                                      ? isThai
                                        ? "สถานะ: ว่าง (0 แถบ)"
                                        : "Status: Empty (0)"
                                      : isThai
                                      ? `มีอยู่ ${existingCount} แถบ · ${existingWidthMm.toLocaleString()}/2,000 มม.`
                                      : `${existingCount} coils · ${existingWidthMm.toLocaleString()}/2,000 mm`}
                                  </div>
                                  {isWidthOverflow && (
                                    <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                      <AlertTriangle size={11} className="shrink-0" />
                                      <span>
                                        {isThai
                                          ? `รวมรอบนี้ ${projectedWidthMm.toLocaleString()} มม. (>2,000)`
                                          : `Total ${projectedWidthMm.toLocaleString()} mm (>2,000)`}
                                      </span>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {scannedLocationLayerStats?.isBlueBasket &&
                      scannedLocationLayerStats.layer1.count === 0 && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300/80 dark:border-rose-700/60 text-rose-700 dark:text-rose-200 text-[10.5px] font-semibold flex items-center gap-1.5">
                          <AlertTriangle size={13} className="shrink-0 text-rose-500" />
                          <span>
                            {isThai
                              ? "ตะกร้าฟ้า: ห้ามวางตะกร้าที่มีงานบนชั้น 2 (L2) หากชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า กรุณาเลือกชั้นที่ 1 (L1) ก่อน"
                              : "Blue basket: Cannot place a loaded basket on Layer 2 (L2) while Layer 1 (L1) is empty."}
                          </span>
                        </div>
                      )}

                    {!scannedLocationLayerStats?.isBlueBasket &&
                      selectedLocationLayer === 2 &&
                      scannedLocationLayerStats &&
                      scannedLocationLayerStats.layer1.count === 0 && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-700/60 text-amber-800 dark:text-amber-200 text-[10.5px] font-semibold flex items-center gap-1.5">
                          <AlertTriangle size={13} className="shrink-0 text-amber-500" />
                          <span>
                            {isThai
                              ? "หมายเหตุ: ชั้นที่ 1 ของตำแหน่งนี้ยังว่างอยู่ (สามารถยืนยันวางชั้นที่ 2 ได้)"
                              : "Note: Layer 1 is currently empty (you can still confirm Layer 2)."}
                          </span>
                        </div>
                      )}
                  </div>
                )}

                {/* Summary Cards: Source Machine & Scanned Count & Weight */}
                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                    <span className="text-[9px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-0.5">
                      {isThai ? "เครื่องต้นทาง" : "Machine"}
                    </span>
                    <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 dark:text-emerald-400">
                      {selectedMachine || "SM01"}
                    </span>
                  </div>

                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                    <span className="text-[9px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-0.5">
                      {isThai ? "จำนวนสแกน" : "Coils"}
                    </span>
                    <span className="text-xs sm:text-sm font-black font-mono text-cyan-600 dark:text-cyan-400">
                      {currentSessionBatches.length} {isThai ? "รายการ" : "items"}
                    </span>
                  </div>

                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                    <span className="text-[9px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-0.5">
                      {isThai ? "น้ำหนักรวม" : "Weight"}
                    </span>
                    <span className="text-xs font-black font-mono text-slate-900 dark:text-slate-100 truncate block">
                      {currentSessionWeightKg.toLocaleString()} kg
                    </span>
                  </div>
                </div>

                {/* SAP Fiori Action Buttons */}
                <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-[#1e3a5f]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsLocationModalOpen(false);
                      setIsLocationCameraActive(false);
                      setSelectedLocationLayer(null);
                      setLocationLayerPrompt(null);
                      setIsScannerModalOpen(true);
                    }}
                    className={FIORI_BTN_SECONDARY}
                  >
                    ← ย้อนกลับ
                  </button>

                  <button
                    type="submit"
                    className={`${FIORI_BTN_SUCCESS} ${
                      activeMode === "inbound" && !selectedLocationLayer ? "opacity-75" : ""
                    }`}
                  >
                    <Check size={14} />
                    <span>
                      {activeMode === "inbound"
                        ? selectedLocationLayer
                          ? isThai
                            ? `ยืนยันรับเข้า (ชั้นที่ ${selectedLocationLayer})`
                            : `Confirm Receive (Layer ${selectedLocationLayer})`
                          : isThai
                          ? "ยืนยันรับเข้า"
                          : "Confirm Receive"
                        : isThai
                        ? "บันทึกจัดเก็บ"
                        : "Save Storage"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 4. Table Section: 10-Column Scanned Batch Summary Table (AGENT.MD Standards) */}
      {activeMode === "movement_history" && (
        <section className="w-full max-w-full min-w-0 rounded-[6px] border bg-white dark:bg-[#111e38] border-[#d9e2e8] dark:border-[#1e3a5f] shadow-xs overflow-hidden">
        {/* Collapsible Header with Chevron (SAP Fiori) */}
        <div
          onClick={() => setIsTableCollapsed(!isTableCollapsed)}
          className="py-2.5 px-3 md:px-4 flex flex-nowrap items-center justify-between gap-2 cursor-pointer select-none bg-[#f5f8fa] dark:bg-[#0d1b33] border-b border-[#d9e2e8] dark:border-[#1e3a5f] hover:bg-[#edf7fb]/60 dark:hover:bg-[#142340] transition-colors overflow-hidden"
        >
          <div className="flex items-center gap-2 md:gap-2.5 min-w-0 flex-1 overflow-hidden">
            <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-[#0d2240] text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] flex-shrink-0">
              <TableIcon size={16} />
            </div>
            <div className="flex flex-col justify-center min-w-0 flex-1 overflow-hidden">
              <div className="flex items-center gap-1.5 md:gap-2 whitespace-nowrap flex-nowrap min-w-0 overflow-hidden">
                <h3 className="text-xs md:text-[15px] font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  {isThai ? "ตารางประวัติการเคลื่อนไหว" : "History Summary Table"}
                </h3>
                <span className="px-2 py-0.5 rounded-[4px] text-[11px] font-bold bg-[#edf7fb] dark:bg-[#0d2240] text-[#075985] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] font-mono tabular-nums whitespace-nowrap flex-shrink-0">
                  {filteredList.length} {isThai ? "รายการ" : "items"}
                </span>
                <span className="hidden md:inline-block text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-[4px] bg-white dark:bg-[#0c1930] text-slate-700 dark:text-slate-200 border border-[#b9c9d2] dark:border-[#1e3a5f] tabular-nums whitespace-nowrap flex-shrink-0">
                  {totalWeightKg.toLocaleString()} kg ({totalWeightTon} TON)
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap truncate mt-0.5">
                {isTableCollapsed
                  ? (isThai ? "สถานะ: ย่อไว้ (คลิกเพื่อขยายดูตาราง)" : "Status: Collapsed (click to expand)")
                  : (isThai ? "สถานะ: ขยายตาราง (คลิกเพื่อย่อตาราง)" : "Status: Expanded (click to collapse)")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 whitespace-nowrap ml-1 md:ml-2">
            <span className="hidden md:inline-block text-[13px] font-semibold text-[#075985] dark:text-[#38bdf8] whitespace-nowrap">
              {isTableCollapsed ? (isThai ? "ขยายตาราง" : "Expand Table") : (isThai ? "ย่อตาราง" : "Collapse Table")}
            </span>
            <div className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border bg-white dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f] text-[#075985] dark:text-[#38bdf8] transition-transform duration-200 ${isTableCollapsed ? "" : "rotate-180"}`}>
              <ChevronDown size={15} />
            </div>
          </div>
        </div>

        {/* Collapsible Content */}
        {!isTableCollapsed && (
          <div className="w-full max-w-full min-w-0">
            {/* Table Toolbar & Search & Page Size (SAP Fiori Single Row on Mobile < md + Inline Row on Desktop >= md) */}
            <div className="filterbar w-full max-w-full min-w-0 !p-2.5 md:!px-4 md:!py-2.5 border-b flex !flex-row !flex-nowrap md:!flex-wrap !items-center md:justify-between !gap-2 overflow-x-auto md:overflow-visible bg-[#f5f8fa] dark:bg-[#0c1930] border-[#d9e2e8] dark:border-[#1e3a5f]">
              {/* Search Input */}
              <div className="relative flex-1 min-w-[120px] md:min-w-[220px]">
                <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => {
                    setSearchKeyword(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder={isThai ? "ค้นหา Batch, Grade, เครื่อง, Location..." : "Filter by Batch, Grade, Machine, Location..."}
                  className={`${FIORI_CONTROL_INPUT} field w-full min-w-0 !h-[36px] !min-h-[36px] !py-[7px] !pl-8 !pr-8 !rounded-[4px] !text-[14px] font-normal`}
                />
                {searchKeyword && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchKeyword("");
                      setCurrentPage(1);
                    }}
                    aria-label={isThai ? "ล้างคำค้นหา" : "Clear search"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer transition-colors"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Date Filter & Rows Per Page (Same Single Row on Mobile & Desktop) */}
              <div className="flex items-center gap-2 shrink-0 text-[13px] text-slate-700 dark:text-slate-300">
                {/* Date Picker */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="hidden md:flex items-center gap-1 text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                    <Calendar size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                    <span>{isThai ? "วันที่:" : "Date:"}</span>
                  </label>
                  <div className="relative flex items-center gap-1.5 shrink-0">
                    <input
                      type="date"
                      value={historyDateFilter}
                      onChange={(e) => {
                        setHistoryDateFilter(e.target.value);
                        setCurrentPage(1);
                      }}
                      aria-label={isThai ? "วันที่" : "Date"}
                      title={isThai ? "กรองตามวันที่" : "Filter by date"}
                      className={`${FIORI_CONTROL_INPUT} field w-[124px] sm:w-[144px] md:w-auto !h-[36px] !min-h-[36px] !py-1.5 !px-2.5 !rounded-[4px] !text-[13px] md:!text-[14px] font-mono font-normal dark:[color-scheme:dark] cursor-pointer`}
                    />
                    {historyDateFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryDateFilter("");
                          setCurrentPage(1);
                        }}
                        title={isThai ? "ล้างตัวกรองวันที่ (แสดงทั้งหมด)" : "Clear date filter"}
                        className={`${FIORI_BTN_ICON_DANGER} h-[36px] w-[36px]`}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Page Size Selector */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="hidden md:inline text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                    {isThai ? "แสดง:" : "Show:"}
                  </label>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    aria-label={isThai ? "จำนวนแถวต่อหน้า" : "Rows per page"}
                    className={`${FIORI_CONTROL_INPUT} field w-[92px] sm:w-[106px] md:w-auto !h-[36px] !min-h-[36px] !py-1.5 !px-2.5 !rounded-[4px] !text-[13px] md:!text-[14px] font-normal cursor-pointer`}
                  >
                    <option value={5}>5 {isThai ? "แถว/หน้า" : "/ page"}</option>
                    <option value={10}>10 {isThai ? "แถว/หน้า" : "/ page"}</option>
                    <option value={20}>20 {isThai ? "แถว/หน้า" : "/ page"}</option>
                  </select>
                </div>

                {/* Mobile-only Compact Reset Filters Button (inline on same row when active) */}
                {(searchKeyword || historyDateFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchKeyword("");
                      setHistoryDateFilter("");
                      setCurrentPage(1);
                    }}
                    title={isThai ? "ล้างตัวกรองทั้งหมด" : "Reset All Filters"}
                    aria-label={isThai ? "ล้างตัวกรองทั้งหมด" : "Reset All Filters"}
                    className={`md:hidden ${FIORI_BTN_ICON_SECONDARY} h-[36px] w-[36px]`}
                  >
                    <RotateCcw size={15} />
                  </button>
                )}
              </div>
            </div>

            {/* 12-Column Scanned Batch Summary Table (Compact Mobile View + Full Desktop Table) */}
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
                <thead>
                  <tr className="bg-[#f5f8fa] dark:bg-[#0c1930] text-slate-700 dark:text-slate-200 border-b border-[#d9e2e8] dark:border-[#1e3a5f]">
                    <th className="hidden md:table-cell py-1 px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap">No.</th>
                    <th className="!px-2 !py-2 md:!py-1 md:!px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-cyan-50/50 dark:bg-cyan-950/20 text-cyan-700 dark:text-cyan-300">
                      Batch
                    </th>
                    <th className="hidden md:table-cell py-1 px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300">
                      เลขที่ใบสั่งเบิก
                    </th>
                    <th className="hidden md:table-cell py-1 px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap">หนา(mm)</th>
                    <th className="hidden md:table-cell py-1 px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap">กว้าง(mm)</th>
                    <th className="md:hidden !px-2 !py-2 text-xs font-semibold uppercase tracking-wider whitespace-nowrap">
                      {isThai ? "หนา × กว้าง" : "Thick × Width"}
                    </th>
                    <th className="!px-2 !py-2 md:!py-1 md:!px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                      {isThai ? "น้ำหนัก (kg)" : "Weight (kg)"}
                    </th>
                    <th className="!px-2 !py-2 md:!py-1 md:!px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap">Grade</th>
                    <th className="hidden md:table-cell py-1 px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap">ผู้ผลิต</th>
                    <th className="!px-2 !py-2 md:!py-1 md:!px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">
                      <span className="md:hidden">{isThai ? "เครื่อง" : "M/C"}</span>
                      <span className="hidden md:inline">{isThai ? "รับจากเครื่อง" : "Machine"}</span>
                    </th>
                    <th className="hidden md:table-cell py-1 px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap text-slate-600 dark:text-slate-300 bg-slate-50/60 dark:bg-slate-900/30">
                      {isThai ? "Location เดิม" : "Prev Location"}
                    </th>
                    <th className="!px-2 !py-2 md:!py-1 md:!px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap text-blue-700 dark:text-blue-400">
                      Location
                    </th>
                    <th className="hidden md:table-cell py-1 px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap text-slate-700 dark:text-slate-200">
                      {isThai ? "ผู้สแกน" : "Scanned By"}
                    </th>
                    <th className="!px-2 !py-2 md:!py-1 md:!px-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap text-center">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedList.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="!py-6 !px-3 md:!py-4 text-center text-slate-400 dark:text-slate-500 whitespace-normal md:whitespace-nowrap">
                        <div className="flex flex-col items-center justify-center gap-1.5">
                          <Disc size={24} className="text-slate-300 dark:text-slate-600 animate-pulse" />
                          <div className="font-semibold text-xs">
                            {isThai
                              ? `ยังไม่มีรายการสแกนในรอบนี้`
                              : `No scanned records in current batch`}
                          </div>
                          <p className="text-[11px] md:text-[10px] text-slate-400 max-w-xs md:max-w-md leading-relaxed">
                            {isThai
                              ? "กรุณากดเลือกเครื่องจักร [ SM01 ] - [ SM04 ] ด้านบน เพื่อเปิดหน้าต่างสแกนบาร์โค้ด Batch 10 หลัก"
                              : "Please select a machine [ SM01 ] - [ SM04 ] above to start scanning 10-digit Batch barcodes."}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedList.map((row, idx) => {
                      const rowOrderNo = getOrderNoForRecord(row);
                      const prevLoc = getPreviousLocationForRecord(row);
                      const hasThickness = Boolean(
                        row.hasSapData && row.certThickness && row.certThickness !== "รอข้อมูล SAP"
                      );
                      const hasWidth = Boolean(
                        row.hasSapData && row.width && row.width !== "รอข้อมูล SAP"
                      );
                      const hasAnyDimension = hasThickness || hasWidth;

                      return (
                        <tr
                          key={row.id}
                          className="md:h-5 hover:bg-slate-50/80 dark:hover:bg-[#152646] transition-colors text-slate-800 dark:text-slate-200"
                        >
                          {/* 1. ลำดับ (No.) - Desktop */}
                          <td className="hidden md:table-cell py-0 px-1 font-mono text-slate-400 text-[11px] leading-tight whitespace-nowrap">
                            {startIndex + idx + 1}
                          </td>

                          {/* 2. Batch (10 หลัก) + Mobile grouped Order No & Transfer Doc No */}
                          <td className="!px-2 !py-2 md:!py-0 md:!px-1 font-mono font-bold text-cyan-600 dark:text-cyan-400 bg-cyan-50/40 dark:bg-cyan-950/10 text-xs md:text-[11px] leading-tight whitespace-nowrap align-middle">
                            <div>{row.batch}</div>
                            {row.transferDocNo && (
                              <div className="mt-0.5 text-[9.5px] font-semibold text-indigo-600 dark:text-indigo-300">
                                {isThai ? `ใบโอนย้าย: ${row.transferDocNo}` : `Transfer: ${row.transferDocNo}`}
                              </div>
                            )}
                            {rowOrderNo && rowOrderNo !== "-" && (
                              <div className="md:hidden mt-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                {rowOrderNo}
                              </div>
                            )}
                          </td>

                          {/* 3. เลขที่ใบสั่งเบิก (Order No.) - Desktop */}
                          <td className="hidden md:table-cell py-0 px-1 font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-50/30 dark:bg-amber-950/10 text-[11px] leading-tight whitespace-nowrap">
                            {rowOrderNo}
                          </td>

                          {/* 4. หนา Certificated.(mm) - Desktop */}
                          <td className="hidden md:table-cell py-0 px-1 font-medium text-[11px] leading-tight whitespace-nowrap">
                            {hasThickness ? (
                              formatDimension2Decimals(row.certThickness)
                            ) : (
                              <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold border border-amber-300/80 dark:border-amber-800">
                                รอข้อมูล SAP
                              </span>
                            )}
                          </td>

                          {/* 5. กว้าง(mm) - Desktop */}
                          <td className="hidden md:table-cell py-0 px-1 font-medium text-[11px] leading-tight whitespace-nowrap">
                            {hasWidth ? (
                              formatDimension2Decimals(row.width)
                            ) : (
                              <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold border border-amber-300/80 dark:border-amber-800">
                                รอข้อมูล SAP
                              </span>
                            )}
                          </td>

                          {/* 5b. หนา × กว้าง - Mobile dedicated single-line column */}
                          <td className="md:hidden !px-2 !py-2 font-mono font-medium text-xs leading-tight whitespace-nowrap align-middle text-slate-700 dark:text-slate-200">
                            {hasAnyDimension ? (
                              <span className="inline-block whitespace-nowrap">
                                {`${hasThickness ? formatDimension2Decimals(row.certThickness) : "-"}×${hasWidth ? formatDimension2Decimals(row.width) : "-"}`}
                              </span>
                            ) : (
                              <span className="inline-block whitespace-nowrap px-1.5 py-0.5 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold border border-amber-300/80 dark:border-amber-800">
                                รอข้อมูล SAP
                              </span>
                            )}
                          </td>

                          {/* 6. Unrestricted(น้ำหนักkg) */}
                          <td className="!px-2 !py-2 md:!py-0 md:!px-1 font-bold text-emerald-600 dark:text-emerald-400 font-mono text-xs md:text-[11px] leading-tight whitespace-nowrap align-middle">
                            {row.hasSapData && row.unrestricted && row.unrestricted !== "รอข้อมูล SAP" ? (
                              row.unrestricted
                            ) : (
                              <span className="px-1.5 py-0.5 md:py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold border border-amber-300/80 dark:border-amber-800">
                                รอข้อมูล SAP
                              </span>
                            )}
                          </td>

                          {/* 7. Grade + Mobile grouped Manufacturer */}
                          <td className="!px-2 !py-2 md:!py-0 md:!px-1 font-semibold text-xs md:text-[11px] leading-tight whitespace-nowrap align-middle">
                            <div className="whitespace-nowrap">
                              {row.hasSapData && row.grade && row.grade !== "รอข้อมูล SAP" ? (
                                row.grade
                              ) : (
                                <span className="inline-block whitespace-nowrap px-1.5 py-0.5 md:py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold border border-amber-300/80 dark:border-amber-800">
                                  รอข้อมูล SAP
                                </span>
                              )}
                            </div>
                            {row.hasSapData && row.manufacturer && row.manufacturer !== "รอข้อมูล SAP" && (
                              <div className="md:hidden mt-0.5 text-[10px] font-normal text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {row.manufacturer}
                              </div>
                            )}
                          </td>

                          {/* 8. ผู้ผลิต - Desktop */}
                          <td className="hidden md:table-cell py-0 px-1 text-slate-600 dark:text-slate-400 text-[11px] leading-tight whitespace-nowrap">
                            {row.hasSapData && row.manufacturer && row.manufacturer !== "รอข้อมูล SAP" ? (
                              row.manufacturer
                            ) : (
                              <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold border border-amber-300/80 dark:border-amber-800">
                                รอข้อมูล SAP
                              </span>
                            )}
                          </td>

                          {/* 9. รับจากเครื่อง (Dropdown SM01-SM04 or Machine Badge) */}
                          <td className="!px-2 !py-2 md:!py-1 md:!px-1.5 whitespace-nowrap bg-emerald-50/30 dark:bg-emerald-950/10 align-middle">
                            {AVAILABLE_MACHINES.includes(row.machine) ? (
                              <select
                                value={row.machine}
                                onChange={(e) => handleMachineChange(row.id, e.target.value)}
                                className="h-[28px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] px-2 !text-[12.5px] font-mono font-semibold text-slate-800 dark:text-slate-100 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none cursor-pointer"
                              >
                                {AVAILABLE_MACHINES.map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] font-mono font-bold text-[11px] bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                {row.machine}
                              </span>
                            )}
                          </td>

                          {/* 10. Location เดิม (จากการย้าย Layout ครั้งล่าสุด) - Desktop */}
                          <td className="hidden md:table-cell py-0 px-1 whitespace-nowrap bg-slate-50/30 dark:bg-slate-900/10">
                            {prevLoc !== "-" ? (
                              <span className="px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-mono font-bold text-[11px] leading-none inline-flex items-center gap-1">
                                {prevLoc}
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-500 font-mono text-[11px] px-1">-</span>
                            )}
                          </td>

                          {/* 11. Location + Mobile grouped Prev Location & Scanned By */}
                          <td className="!px-2 !py-2 md:!py-0 md:!px-1 whitespace-nowrap align-middle">
                            <span className="px-1.5 py-0.5 md:px-1 md:py-0 rounded bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-mono font-bold text-xs md:text-[11px] leading-none inline-block">
                              {row.location}
                            </span>
                            {prevLoc !== "-" && (
                              <div className="md:hidden mt-0.5 text-[10px] font-mono text-amber-700 dark:text-amber-400">
                                {isThai ? "เดิม:" : "Prev:"} {prevLoc}
                              </div>
                            )}
                            {row.scannedBy && (
                              <div className="md:hidden mt-0.5 text-[10px] text-slate-600 dark:text-slate-300 flex items-center gap-0.5">
                                <User size={9} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                                <span>{row.scannedBy}</span>
                              </div>
                            )}
                          </td>

                          {/* 11b. ผู้สแกน (Scanned By) - Desktop */}
                          <td className="hidden md:table-cell py-0 px-1.5 whitespace-nowrap align-middle text-[11px] text-slate-700 dark:text-slate-200">
                            {row.scannedBy ? (
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <User size={11} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                                <span>{row.scannedBy}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>

                          {/* 12. จัดการ (ดูรายละเอียด) */}
                          <td className="!px-2 !py-2 md:!py-1 md:!px-1.5 text-center whitespace-nowrap align-middle">
                            <div className="inline-flex items-center justify-center">
                              <button
                                type="button"
                                onClick={() => setSelectedRecord(row)}
                                className={`${FIORI_BTN_ICON_SECONDARY} h-[30px] w-[30px]`}
                                title={isThai ? "ดูรายละเอียด" : "View Details"}
                                aria-label={isThai ? `ดูรายละเอียด ${row.batch}` : `View details ${row.batch}`}
                              >
                                <Eye size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls Bar (SAP Fiori) */}
            <div className="p-3 border-t flex flex-col md:flex-row md:flex-wrap items-center md:justify-between gap-2.5 md:gap-3 text-[13px] bg-[#f5f8fa] dark:bg-[#0c1930] border-[#d9e2e8] dark:border-[#1e3a5f]">
              {/* Pagination Status Text */}
              <div className="text-slate-600 dark:text-slate-300 font-medium text-center md:text-left text-[12px] md:text-[13px]">
                {isThai
                  ? `แสดง ${filteredList.length === 0 ? 0 : startIndex + 1} - ${endIndex} จากทั้งหมด ${filteredList.length} รายการ (หน้าที่ ${validCurrentPage} จาก ${totalPages})`
                  : `Showing ${filteredList.length === 0 ? 0 : startIndex + 1} - ${endIndex} of ${filteredList.length} items (Page ${validCurrentPage} of ${totalPages})`}
              </div>

              {/* Navigation Buttons */}
              <div className="flex items-center justify-center gap-1.5 w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => handlePageChange(1)}
                  disabled={validCurrentPage <= 1}
                  className={FIORI_BTN_ICON_SECONDARY}
                  title={isThai ? "หน้าแรก" : "First Page"}
                >
                  <ChevronsLeft size={15} />
                </button>

                <button
                  type="button"
                  onClick={() => handlePageChange(validCurrentPage - 1)}
                  disabled={validCurrentPage <= 1}
                  className={FIORI_BTN_SECONDARY}
                >
                  <ChevronLeft size={15} />
                  <span>{isThai ? "ก่อนหน้า" : "Previous"}</span>
                </button>

                {/* Page Indicator */}
                <div className="inline-flex min-h-[34px] min-w-[60px] items-center justify-center px-3 rounded-[4px] bg-white dark:bg-[#0d1b33] text-slate-800 dark:text-slate-100 font-mono text-[13.5px] font-bold border border-[#b9c9d2] dark:border-[#1e3a5f] tabular-nums">
                  {validCurrentPage} / {totalPages}
                </div>

                <button
                  type="button"
                  onClick={() => handlePageChange(validCurrentPage + 1)}
                  disabled={validCurrentPage >= totalPages}
                  className={FIORI_BTN_SECONDARY}
                >
                  <span>{isThai ? "ถัดไป" : "Next"}</span>
                  <ChevronRight size={15} />
                </button>

                <button
                  type="button"
                  onClick={() => handlePageChange(totalPages)}
                  disabled={validCurrentPage >= totalPages}
                  className={FIORI_BTN_ICON_SECONDARY}
                  title={isThai ? "หน้าสุดท้าย" : "Last Page"}
                >
                  <ChevronsRight size={15} />
                </button>
              </div>
            </div>

            {/* Table Footer with Structured KG / TON Summary */}
            <div className="p-3 border-t flex flex-wrap items-center justify-between gap-2 md:gap-3 bg-white dark:bg-[#0d1b33] border-[#d9e2e8] dark:border-[#1e3a5f]">
              <div className="w-full md:w-auto flex flex-col gap-1.5 md:flex-row md:items-center md:gap-2 rounded-[4px] md:rounded-none bg-emerald-50/80 dark:bg-emerald-950/30 md:bg-transparent md:dark:bg-transparent border border-emerald-200/80 dark:border-emerald-800/60 md:border-0 px-3 py-2 md:p-0 text-[13px] text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isThai ? "ยอดรวมน้ำหนักรอบนี้:" : "Total Weight:"}
                </span>
                <div className="flex items-center justify-between md:justify-start gap-2">
                  <strong className="text-[#107e3e] dark:text-emerald-400 font-mono text-[14px] font-extrabold tabular-nums">
                    {totalWeightKg.toLocaleString()} <span className="text-xs font-bold">kg</span>
                  </strong>
                  <span className="px-2 py-0.5 md:p-0 rounded-[4px] md:rounded-none bg-white/80 dark:bg-[#0c1930] md:bg-transparent md:dark:bg-transparent border border-emerald-200 dark:border-emerald-800/70 md:border-0 font-mono font-bold md:font-normal text-xs text-[#107e3e] dark:text-emerald-300 md:text-slate-500 tabular-nums">
                    <span className="hidden md:inline">(</span>
                    {totalWeightTon} TON
                    <span className="hidden md:inline">)</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
      )}

      {/* 5. Relocate Layout View (SAP Fiori Horizon Compact — harmonized with TransportOperations) */}
      {activeMode === "relocate_layout" && (() => {
        const relocateTotalWeightKg = relocateBatchList.reduce((sum, item) => sum + (item.weightKg || 0), 0);
        const relocateTotalWidthMm = Math.round(
          relocateBatchList.reduce(
            (sum, item) =>
              sum +
              (typeof item.widthMm === "number" && item.widthMm > 0
                ? item.widthMm
                : getBatchWidthMm(item.batch)),
            0
          ) * 10
        ) / 10;
        const relocateUniqueSources = Array.from(
          new Set(relocateBatchList.map((item) => item.sourceLayout).filter((loc) => loc && loc !== "-"))
        );
        const normalizedDestination = destinationLayout.trim().toUpperCase();
        const resolvedDestinationDisplay =
          relocateDestinationEval?.selectedLayerEval?.finalLocation || normalizedDestination;
        const canConfirmRelocate = Boolean(relocateDestinationEval?.canConfirm);

        const relocatePanelClass =
          "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
        const relocatePanelHeaderClass =
          "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
        const relocateInputClass =
          "h-[38px] sm:h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-mono font-semibold text-[#1d2d3e] placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
        const relocateBtnBase =
          "inline-flex h-[38px] sm:h-[32px] items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
        const relocateBtnSecondary = `${relocateBtnBase} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
        const relocateBtnPrimary = `${relocateBtnBase} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
        const relocateBtnSuccess = `${relocateBtnBase} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
        const relocateBtnDanger = `${relocateBtnBase} border-[#bb0000] bg-[#bb0000] text-white hover:border-[#991b1b] hover:bg-[#991b1b]`;
        const relocateBtnCompactDangerGhost =
          "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#fca5a5] bg-white px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:border-[#ef4444] dark:hover:bg-[#3b121b] transition-colors cursor-pointer";

        return (
          <div className="flex flex-col space-y-3 animate-fade-in text-[#1d2d3e] dark:text-slate-100">
            {/* Top-Most Primary Camera Viewfinder for Batch or Destination Layout */}
            {relocateCameraTarget !== null && (
              <div
                ref={relocateCameraBoxRef}
                className="w-full max-w-md mx-auto rounded-xl bg-white dark:bg-[#0c1930] border border-cyan-300 dark:border-[#1e3a5f] p-2 shadow-sm"
              >
                <CameraBarcodeScanner
                  isThai={isThai}
                  barcodeOnly={relocateCameraTarget === "batch"}
                  placeholderText={
                    relocateCameraTarget === "batch"
                      ? isThai
                        ? "เล็งกล้องไปที่บาร์โค้ด Batch 10 หลัก (1D)"
                        : "Aim at 10-digit Batch 1D barcode"
                      : isThai
                      ? "เล็งกล้องไปที่บาร์โค้ด Location ปลายทาง"
                      : "Aim at Destination Location barcode"
                  }
                  onScan={(decoded) => {
                    if (relocateCameraTarget === "batch") {
                      const cleaned = cleanBarcode(decoded);
                      if (!cleaned) return;
                      setRelocateBarcodeInput(cleaned);
                      setRelocateCameraTarget(null);
                      if (soundEnabled) playScanSound(true);
                      setTimeout(() => {
                        relocateInputRef.current?.focus();
                      }, 100);
                    } else {
                      const cleaned = cleanBarcode(decoded)
                        .replace(/[\r\n\t\0\x02\x03\x04]+/g, "")
                        .replace(/^\*+|\*+$/g, "")
                        .toUpperCase();
                      if (!cleaned) return;
                      handleDestinationLayoutChange(cleaned);
                      setRelocateCameraTarget(null);
                      if (soundEnabled) playScanSound(true);
                      setTimeout(() => {
                        destinationLayoutInputRef.current?.focus();
                      }, 100);
                    }
                  }}
                  onClose={() => {
                    const target = relocateCameraTarget;
                    setRelocateCameraTarget(null);
                    setTimeout(() => {
                      if (target === "destination") {
                        destinationLayoutInputRef.current?.focus();
                      } else {
                        relocateInputRef.current?.focus();
                      }
                    }, 100);
                  }}
                />
              </div>
            )}

            {/* Main 2-Column Workbench: Batch Scan + Accumulated Table (Left) & Destination Confirm (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
              {/* Column 1: Batch Scanner Input & Accumulation Table */}
              <section className={`${relocatePanelClass} lg:col-span-2`}>
                <div className={relocatePanelHeaderClass}>
                  <div className="flex items-center gap-2 min-w-0">
                    <Barcode size={14} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                    <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white truncate">
                      {isThai ? "สแกน Batch ที่ต้องการย้าย Layout" : "Scan Batch to Relocate"}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400 whitespace-nowrap">
                      {isThai ? "เฉพาะ Batch ที่มีในระบบ" : "Existing system batches only"}
                    </span>
                    {relocateBatchList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRelocateBatchList([])}
                        className={relocateBtnCompactDangerGhost}
                      >
                        <Trash2 size={12} />
                        <span>{isThai ? "ล้างรายการ" : "Clear All"}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Compact Scanner Toolbar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleScanRelocateBatch(relocateBarcodeInput);
                  }}
                  className="p-3 sm:px-3.5 sm:py-2.5 bg-white dark:bg-[#111e38]"
                >
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <input
                        ref={relocateInputRef}
                        type="text"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        value={relocateBarcodeInput}
                        onChange={(e) => {
                          const val = cleanBarcode(e.target.value);
                          setRelocateBarcodeInput(val);
                          if (val.length === 10) {
                            handleScanRelocateBatch(val);
                          }
                        }}
                        placeholder={isThai ? "ยิงหรือพิมพ์รหัส Batch 10 หลัก..." : "Scan or enter 10-digit Batch..."}
                        className={`${relocateInputClass} pr-8`}
                      />
                      <Barcode
                        size={14}
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6a6d70] dark:text-slate-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setRelocateCameraTarget((prev) => (prev === "batch" ? null : "batch"))
                      }
                      className={relocateCameraTarget === "batch" ? relocateBtnDanger : relocateBtnSecondary}
                      title={
                        isThai
                          ? relocateCameraTarget === "batch"
                            ? "ปิดกล้องสแกนบาร์โค้ด Batch"
                            : "เปิดกล้องสแกนบาร์โค้ด Batch (เฉพาะ Barcode 1D)"
                          : relocateCameraTarget === "batch"
                            ? "Close Batch camera"
                            : "Open camera to scan Batch barcode (1D Barcode only)"
                      }
                      aria-label={isThai ? "เปิดกล้องสแกนบาร์โค้ด Batch" : "Scan Batch barcode with camera"}
                    >
                      <Camera size={13} className="shrink-0" />
                      <span className="hidden sm:inline">
                        {relocateCameraTarget === "batch"
                          ? isThai ? "ปิดกล้อง" : "Close"
                          : isThai ? "สแกนกล้อง" : "Camera"}
                      </span>
                    </button>
                    <button type="submit" className={relocateBtnPrimary}>
                      <Plus size={13} className="shrink-0" />
                      <span>{isThai ? "เพิ่ม" : "Add"}</span>
                    </button>
                  </div>
                </form>

                {/* Accumulation Table (Direct hairline divider — no nested card box) */}
                <div className="border-t border-[#d9e0e5] dark:border-[#1e3a5f]">
                  <div className="flex items-center justify-between px-3.5 py-1.5 bg-[#fafbfc] dark:bg-[#0c1930] border-b border-[#e5eaee] dark:border-[#1e3a5f] text-[11.5px]">
                    <span className="font-semibold text-[#4a5568] dark:text-slate-300">
                      {isThai ? "ตารางสะสมรายการ Batch ที่จะย้าย" : "Accumulated Relocation Queue"}
                    </span>
                    <span className="font-mono font-semibold text-[#075985] dark:text-[#38bdf8] tabular-nums">
                      {relocateBatchList.length} {isThai ? "รายการ" : "items"} · {relocateTotalWeightKg.toLocaleString()} kg
                    </span>
                  </div>

                  <div className="max-h-72 overflow-x-auto overflow-y-auto">
                    <table className="w-full border-collapse text-left text-[12px] whitespace-nowrap">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                          <th className="px-2.5 py-2 text-center w-10">#</th>
                          <th className="px-3 py-2">Batch</th>
                          <th className="px-3 py-2">{isThai ? "เกรด / ขนาด" : "Grade / Size"}</th>
                          <th className="px-3 py-2 text-right">{isThai ? "น้ำหนัก (kg)" : "Weight"}</th>
                          <th className="px-3 py-2">{isThai ? "Layout ต้นทาง" : "Source Layout"}</th>
                          <th className="px-3 py-2 text-center">{isThai ? "สถานะ" : "Status"}</th>
                          <th className="px-2.5 py-2 text-center w-14">{isThai ? "จัดการ" : "Action"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                        {relocateBatchList.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-7 text-center text-[12px] text-[#6a6d70] dark:text-slate-400">
                              <div className="flex flex-col items-center justify-center gap-1">
                                <Package size={20} className="text-[#94a3b8] dark:text-slate-600" />
                                <span className="font-semibold">
                                  {isThai ? "ยังไม่มีรายการ Batch สะสมสำหรับย้าย Layout" : "No batches accumulated yet"}
                                </span>
                                <span className="text-[11px] text-[#8c96a0] dark:text-slate-500">
                                  {isThai ? "สแกนหรือกรอกรหัส Batch 10 หลักด้านบนเพื่อเพิ่มเข้ารายการ" : "Scan or type a 10-digit batch code above to add"}
                                </span>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          relocateBatchList.map((item, idx) => (
                            <tr
                              key={item.id}
                              className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                            >
                              <td className="px-2.5 py-2 text-center font-mono text-[11.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold text-[#087eaf] dark:text-[#38bdf8]">
                                {item.batch}
                              </td>
                              <td className="px-3 py-2 font-mono text-[11.5px] text-[#32363a] dark:text-slate-300 tabular-nums">
                                <span className="font-semibold">{item.grade}</span>
                                {item.thicknessWidth && item.thicknessWidth !== "- x -" && (
                                  <span className="ml-1.5 text-[#6a6d70] dark:text-slate-400">
                                    · {item.thicknessWidth}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                                {(item.weightKg || 0).toLocaleString()}
                              </td>
                              <td className="px-3 py-2 font-mono">
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-[#edf7fb] dark:bg-[#0d2442] text-[#075985] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] text-[11px] font-bold">
                                  {item.sourceLayout}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-center">
                                <span className="text-[11.5px] font-semibold text-[#b45309] dark:text-amber-400">
                                  {item.status}
                                </span>
                              </td>
                              <td className="px-2.5 py-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRelocateItem(item.id)}
                                  className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-transparent text-[#b91c1c] hover:border-[#fca5a5] hover:bg-[#fee2e2] dark:text-rose-400 dark:hover:border-rose-800 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                                  title={isThai ? "ลบออก" : "Remove"}
                                  aria-label={isThai ? "ลบรายการ" : "Remove item"}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* Column 2: Destination Layout Selection & Confirm Panel */}
              <section className={relocatePanelClass}>
                <div className={relocatePanelHeaderClass}>
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers size={14} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                    <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white truncate">
                      {isThai ? "ระบุ Layout ปลายทาง" : "Destination Layout"}
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-[#bb0000] dark:text-rose-400 whitespace-nowrap">
                    {isThai ? "* บังคับระบุ" : "* Required"}
                  </span>
                </div>

                <div className="p-3 sm:p-3.5 space-y-3">
                  <div>
                    <label
                      htmlFor="slit-relocate-destination"
                      className="mb-1 block text-[12px] font-semibold text-[#32363a] dark:text-slate-200"
                    >
                      {isThai ? "สแกนหรือระบุ Layout ปลายทาง" : "Scan or Enter Destination Layout"}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1 min-w-0">
                        <input
                          id="slit-relocate-destination"
                          ref={destinationLayoutInputRef}
                          type="text"
                          value={destinationLayout}
                          onChange={(e) => handleDestinationLayoutChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && relocateBatchList.length > 0 && normalizedDestination.length > 0) {
                              e.preventDefault();
                              handleConfirmRelocation();
                            }
                          }}
                          placeholder={isThai ? "เช่น H2-A01, E9-A01, F-C03..." : "e.g. H2-A01, E9-A01, F-C03..."}
                          className={`${relocateInputClass} pr-8`}
                        />
                        <Layers
                          size={14}
                          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#107e3e] dark:text-emerald-400"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRelocateCameraTarget((prev) => (prev === "destination" ? null : "destination"))
                        }
                        className={relocateCameraTarget === "destination" ? relocateBtnDanger : relocateBtnSecondary}
                        title={
                          isThai
                            ? relocateCameraTarget === "destination"
                              ? "ปิดกล้องสแกน Layout ปลายทาง"
                              : "เปิดกล้องสแกน Layout ปลายทาง (เฉพาะ Barcode 1D)"
                            : relocateCameraTarget === "destination"
                              ? "Close Destination camera"
                              : "Open camera to scan Destination Layout (1D Barcode only)"
                        }
                        aria-label={isThai ? "เปิดกล้องสแกน Layout ปลายทาง" : "Scan Destination Layout with camera"}
                      >
                        <Camera size={13} className="shrink-0" />
                        <span className="hidden sm:inline">
                          {relocateCameraTarget === "destination"
                            ? isThai ? "ปิดกล้อง" : "Close"
                            : isThai ? "สแกนกล้อง" : "Camera"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Stack Layer Selection (Layer 1 / Layer 2) + Full-Basket & 2,000mm Capacity Guard */}
                  {relocateDestinationEval && (
                    <div
                      data-testid="relocate-layer-selector"
                      className="rounded-[5px] border border-[#b9c9d2] bg-[#f7f9fb] p-2.5 space-y-2 dark:border-[#1e3a5f] dark:bg-[#0c1930]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                          <Layers size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                          <span>{isThai ? "เลือกชั้นที่วาง (L1 / L2)" : "Select Stack Layer (L1 / L2)"}</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[11px] font-bold border ${
                            relocateDestinationEval.selectedLayerEval?.canSelect
                              ? "bg-[#e8f5ee] text-[#107e3e] border-[#a7dfc0] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700"
                              : relocateDestinationEval.selectedLayerEval &&
                                !relocateDestinationEval.selectedLayerEval.canSelect
                              ? "bg-[#fee2e2] text-[#bb0000] border-[#fca5a5] dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700"
                              : "bg-[#fef3c7] text-[#b45309] border-[#fcd34d] dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700"
                          }`}
                        >
                          {relocateDestinationEval.selectedLayerEval
                            ? relocateDestinationEval.selectedLayerEval.finalLocation
                            : isThai
                            ? "รอเลือกชั้น"
                            : "Choose Layer"}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {([1, 2] as const).map((layerNum) => {
                          const layerEval =
                            layerNum === 1
                              ? relocateDestinationEval.layer1
                              : relocateDestinationEval.layer2;
                          const isSelected =
                            relocateDestinationEval.effectiveLayer === layerNum;
                          const isBlocked = !layerEval.canSelect;

                          return (
                            <button
                              key={layerNum}
                              type="button"
                              data-testid={`relocate-layer-btn-${layerNum}`}
                              disabled={isBlocked}
                              onClick={() => {
                                if (isBlocked) return;
                                setRelocateDestinationLayer(layerNum);
                                if (detectExplicitLocationLayer(destinationLayout) !== null) {
                                  setDestinationLayout(layerEval.finalLocation);
                                }
                              }}
                              className={`relative rounded-[5px] border p-2 text-left transition-all ${
                                isBlocked
                                  ? "border-[#fca5a5] bg-[#fff5f5] opacity-80 cursor-not-allowed dark:border-rose-900/70 dark:bg-rose-950/25"
                                  : isSelected
                                  ? "border-[#107e3e] bg-[#edf9f2] ring-1 ring-[#107e3e]/40 cursor-pointer dark:border-emerald-500 dark:bg-emerald-950/45 dark:ring-emerald-500/30"
                                  : "border-[#cbd5e1] bg-white hover:border-[#087eaf] hover:bg-[#f0f9ff] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#111e38] dark:hover:border-[#38bdf8]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className={`inline-flex flex-col gap-0.5 p-0.5 rounded border shrink-0 ${
                                      isBlocked
                                        ? "border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/50"
                                        : isSelected
                                        ? "border-emerald-500/50 bg-emerald-500/15"
                                        : "border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
                                    }`}
                                  >
                                    <span
                                      className={`block w-3 h-1 rounded-[1px] ${
                                        layerNum === 2
                                          ? isBlocked
                                            ? "bg-rose-400"
                                            : isSelected
                                            ? "bg-[#107e3e] dark:bg-emerald-400"
                                            : "bg-[#087eaf] dark:bg-[#38bdf8]"
                                          : "bg-slate-300 dark:bg-slate-600"
                                      }`}
                                    />
                                    <span
                                      className={`block w-3 h-1 rounded-[1px] ${
                                        layerNum === 1
                                          ? isBlocked
                                            ? "bg-rose-400"
                                            : isSelected
                                            ? "bg-[#107e3e] dark:bg-emerald-400"
                                            : "bg-[#087eaf] dark:bg-[#38bdf8]"
                                          : "bg-slate-300 dark:bg-slate-600"
                                      }`}
                                    />
                                  </span>
                                  <div className="min-w-0">
                                    <div
                                      className={`text-[11.5px] font-bold leading-tight ${
                                        isBlocked
                                          ? "text-[#991b1b] dark:text-rose-300"
                                          : isSelected
                                          ? "text-[#107e3e] dark:text-emerald-300"
                                          : "text-[#1d2d3e] dark:text-slate-100"
                                      }`}
                                    >
                                      {isThai ? `ชั้นที่ ${layerNum}` : `Layer ${layerNum}`}
                                    </div>
                                    <div className="text-[10px] font-medium text-[#6a6d70] dark:text-slate-400">
                                      {layerNum === 1
                                        ? isThai ? "ชั้นล่าง (L1)" : "Bottom (L1)"
                                        : isThai ? "ชั้นบน (L2)" : "Top (L2)"}
                                    </div>
                                  </div>
                                </div>

                                {isBlocked ? (
                                  <span className="px-1.5 py-0.5 rounded-[3px] bg-[#fee2e2] text-[#bb0000] border border-[#fca5a5] text-[9.5px] font-bold shrink-0 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-700">
                                    {layerEval.isAlreadyFull
                                      ? isThai ? "เต็มแล้ว" : "Full"
                                      : layerEval.isOverflowAfterMove
                                      ? isThai ? "เกิน 2,000" : "Over"
                                      : isThai ? "ห้ามวาง" : "Locked"}
                                  </span>
                                ) : isSelected ? (
                                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#107e3e] text-white shrink-0 dark:bg-emerald-500">
                                    <Check size={10} className="stroke-[3]" />
                                  </span>
                                ) : null}
                              </div>

                              <div className="mt-1.5 pt-1.5 border-t border-[#e5eaee] dark:border-[#1e3a5f] space-y-0.5">
                                {layerEval.isBlockedSingleTier ? (
                                  <div className="text-[10px] font-semibold text-[#b91c1c] dark:text-rose-400 leading-snug">
                                    {relocateDestinationEval.isOverflow
                                      ? isThai ? "แคร่เสริม OV วางได้เฉพาะชั้น 1" : "OV skids: Layer 1 only"
                                      : isThai ? "E10 วางได้เฉพาะชั้น 1" : "E10: Layer 1 only"}
                                  </div>
                                ) : layerEval.isBlockedEmptyLayer1 ? (
                                  <div className="text-[10px] font-semibold text-[#b91c1c] dark:text-rose-400 leading-snug">
                                    {isThai ? "ชั้น 1 ยังว่าง — วาง L1 ก่อน" : "L1 empty — use L1 first"}
                                  </div>
                                ) : (
                                  <>
                                    <div className="font-mono text-[10px] font-semibold text-[#4a5568] dark:text-slate-300 tabular-nums">
                                      {layerEval.existingCount === 0
                                        ? isThai
                                          ? "ว่าง (0 แถบ)"
                                          : "Empty (0 coils)"
                                        : layerEval.isUnlimitedWidth
                                        ? isThai
                                          ? `มีอยู่ ${layerEval.existingCount} แถบ · ${layerEval.existingUsedWidthMm.toLocaleString()} มม.`
                                          : `${layerEval.existingCount} coils · ${layerEval.existingUsedWidthMm.toLocaleString()} mm`
                                        : isThai
                                        ? `${layerEval.existingCount} แถบ · ${layerEval.existingUsedWidthMm.toLocaleString()}/${relocateDestinationEval.maxWidthMm.toLocaleString()} มม.`
                                        : `${layerEval.existingCount} coils · ${layerEval.existingUsedWidthMm.toLocaleString()}/${relocateDestinationEval.maxWidthMm.toLocaleString()} mm`}
                                    </div>
                                    {layerEval.isAlreadyFull ? (
                                      <div className="text-[10px] font-bold text-[#bb0000] dark:text-rose-400">
                                        {isThai ? "เต็มความจุ 2,000 มม. ห้ามใส่" : "Full (2,000 mm limit)"}
                                      </div>
                                    ) : layerEval.isOverflowAfterMove ? (
                                      <div className="text-[10px] font-bold text-[#bb0000] dark:text-rose-400 tabular-nums">
                                        {isThai
                                          ? `หลังย้าย ${layerEval.projectedWidthMm.toLocaleString()} มม. (เกิน ${layerEval.overflowMm.toLocaleString()})`
                                          : `After move ${layerEval.projectedWidthMm.toLocaleString()} mm (+${layerEval.overflowMm.toLocaleString()})`}
                                      </div>
                                    ) : relocateDestinationEval.incomingWidthMm > 0 ? (
                                      <div className="font-mono text-[10px] font-semibold text-[#107e3e] dark:text-emerald-400 tabular-nums">
                                        {layerEval.isUnlimitedWidth
                                          ? isThai
                                            ? `หลังย้าย ${layerEval.projectedWidthMm.toLocaleString()} มม.`
                                            : `After ${layerEval.projectedWidthMm.toLocaleString()} mm`
                                          : isThai
                                          ? `หลังย้าย ${layerEval.projectedWidthMm.toLocaleString()}/${relocateDestinationEval.maxWidthMm.toLocaleString()} มม.`
                                          : `After ${layerEval.projectedWidthMm.toLocaleString()}/${relocateDestinationEval.maxWidthMm.toLocaleString()} mm`}
                                      </div>
                                    ) : !layerEval.isUnlimitedWidth ? (
                                      <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                                        {isThai
                                          ? `รับได้อีก ${layerEval.remainingWidthMm.toLocaleString()} มม.`
                                          : `${layerEval.remainingWidthMm.toLocaleString()} mm free`}
                                      </div>
                                    ) : null}
                                  </>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Contextual Block / Guidance Alert */}
                      {relocateDestinationEval.layer1.canSelect === false &&
                        relocateDestinationEval.layer2.canSelect === true &&
                        relocateDestinationEval.effectiveLayer !== 2 && (
                          <div className="flex items-start gap-1.5 rounded-[4px] border border-[#fcd34d] bg-[#fffbeb] px-2.5 py-1.5 text-[11px] font-semibold text-[#92400e] dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200">
                            <Info size={13} className="mt-0.5 shrink-0 text-[#d97706] dark:text-amber-400" />
                            <span>
                              {isThai
                                ? "ชั้นที่ 1 เต็มหรือความจุไม่พอ — สามารถคลิกเลือก \"ชั้นที่ 2 (L2)\" ด้านบนเพื่อวางซ้อนได้"
                                : "Layer 1 is full or over capacity — you can select Layer 2 (L2) above."}
                            </span>
                          </div>
                        )}

                      {relocateDestinationEval.selectedLayerEval &&
                        !relocateDestinationEval.selectedLayerEval.canSelect && (
                          <div
                            data-testid="relocate-block-alert"
                            className="flex items-start gap-1.5 rounded-[4px] border border-[#fca5a5] bg-[#fef2f2] px-2.5 py-1.5 text-[11px] font-semibold text-[#991b1b] dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                          >
                            <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[#bb0000] dark:text-rose-400" />
                            <span>
                              {isThai
                                ? relocateDestinationEval.selectedLayerEval.blockReasonTh
                                : relocateDestinationEval.selectedLayerEval.blockReasonEn}
                            </span>
                          </div>
                        )}

                      {!relocateDestinationEval.layer1.canSelect &&
                        !relocateDestinationEval.layer2.canSelect &&
                        !relocateDestinationEval.selectedLayerEval && (
                          <div
                            data-testid="relocate-block-alert"
                            className="flex items-start gap-1.5 rounded-[4px] border border-[#fca5a5] bg-[#fef2f2] px-2.5 py-1.5 text-[11px] font-semibold text-[#991b1b] dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                          >
                            <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[#bb0000] dark:text-rose-400" />
                            <span>
                              {isThai
                                ? "ตะกร้านี้เต็มความจุหรือไม่สามารถรับรายการที่เลือกได้ทั้ง 2 ชั้น กรุณาเลือกตะกร้าปลายทางอื่น"
                                : "Both layers on this basket are full or cannot accept the queued batches. Please choose another destination."}
                            </span>
                          </div>
                        )}

                      {!relocateDestinationEval.isBlueBasket &&
                        relocateDestinationEval.effectiveLayer === 2 &&
                        relocateDestinationEval.layer1.existingCount === 0 &&
                        relocateDestinationEval.layer2.canSelect && (
                          <div className="flex items-start gap-1.5 rounded-[4px] border border-[#fcd34d] bg-[#fffbeb] px-2.5 py-1.5 text-[10.5px] font-semibold text-[#92400e] dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200">
                            <AlertTriangle size={12} className="mt-0.5 shrink-0 text-[#d97706] dark:text-amber-400" />
                            <span>
                              {isThai
                                ? "หมายเหตุ: ชั้นที่ 1 ของตำแหน่งนี้ยังว่างอยู่ (สามารถยืนยันวางชั้นที่ 2 ได้)"
                                : "Note: Layer 1 is currently empty (Layer 2 confirmation is allowed)."}
                            </span>
                          </div>
                        )}
                    </div>
                  )}

                  {/* Clean Hairline-Divided Relocation Summary */}
                  <div className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f] border-y border-[#e5eaee] dark:border-[#1e3a5f] text-[12px]">
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "จำนวนที่จะย้าย" : "Batches to move"}
                      </span>
                      <span className="font-mono font-bold text-[#087eaf] dark:text-[#38bdf8] tabular-nums">
                        {relocateBatchList.length} {isThai ? "รายการ" : "items"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "ความกว้างรวมที่จะย้าย" : "Total width"}
                      </span>
                      <span className="font-mono font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                        {relocateTotalWidthMm.toLocaleString()} {isThai ? "มม." : "mm"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "น้ำหนักรวม" : "Total weight"}
                      </span>
                      <span className="font-mono font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                        {relocateTotalWeightKg.toLocaleString()} kg
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-1.5">
                      <span className="text-[#6a6d70] dark:text-slate-400 shrink-0">
                        {isThai ? "Layout ต้นทาง" : "Source"}
                      </span>
                      <span className="font-mono font-semibold text-[#32363a] dark:text-slate-200 truncate text-right">
                        {relocateUniqueSources.length > 0 ? relocateUniqueSources.join(", ") : "-"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-1.5">
                      <span className="text-[#6a6d70] dark:text-slate-400 shrink-0">
                        {isThai ? "Layout ปลายทาง" : "Destination"}
                      </span>
                      <span
                        className={`font-mono font-bold truncate text-right ${
                          relocateDestinationEval?.selectedLayerEval &&
                          !relocateDestinationEval.selectedLayerEval.canSelect
                            ? "text-[#bb0000] dark:text-rose-400"
                            : resolvedDestinationDisplay
                            ? "text-[#107e3e] dark:text-emerald-400"
                            : "text-[#8c96a0] dark:text-slate-500"
                        }`}
                      >
                        {resolvedDestinationDisplay || "-"}
                      </span>
                    </div>
                  </div>

                  {/* Confirm Relocation Action */}
                  <button
                    type="button"
                    data-testid="relocate-confirm-btn"
                    onClick={handleConfirmRelocation}
                    disabled={!canConfirmRelocate}
                    className={`${relocateBtnSuccess} w-full h-[34px]`}
                  >
                    <Check size={14} className="shrink-0" />
                    <span>
                      {relocateDestinationEval?.selectedLayerEval?.canSelect
                        ? isThai
                          ? `ยืนยันการย้าย Layout (ชั้นที่ ${relocateDestinationEval.selectedLayerEval.layer})`
                          : `Confirm Relocation (Layer ${relocateDestinationEval.selectedLayerEval.layer})`
                        : isThai
                        ? "ยืนยันการย้าย Layout"
                        : "Confirm Relocation"}
                    </span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        );
      })()}

      {/* 6. Stock Balance View (Stock คงคลัง) */}
      {activeMode === "stock_balance" && (() => {
        const stockReadyCount = filteredStockList.filter((item) => {
          const isPendingLoc =
            !item.location ||
            item.location === "-" ||
            item.location === "รอระบุ" ||
            item.location.includes("รอสแกน");
          return item.stockStatus === "ready" && !isPendingLoc;
        }).length;
        const stockPreparingCount = filteredStockList.filter(
          (item) => item.stockStatus === "preparing"
        ).length;
        const stockPendingLocCount = filteredStockList.filter(
          (item) =>
            !item.location ||
            item.location === "-" ||
            item.location === "รอระบุ" ||
            item.location.includes("รอสแกน")
        ).length;

        const stockPanelClass =
          "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
        const stockPanelHeaderClass =
          "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
        const stockInputClass =
          "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
        const stockBtnBase =
          "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
        const stockBtnPrimary = `${stockBtnBase} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
        const stockBtnSuccess = `${stockBtnBase} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
        const stockBtnSecondary = `${stockBtnBase} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
        const stockPageBtnBase =
          "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold leading-none text-[#075985] whitespace-nowrap shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
        const stockPageIconBtn =
          "inline-flex h-[28px] w-[28px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#075985] shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";

        return (
          <>
            {/* Top-Right Compact Action Buttons aligned on the same row as main heading 'เหล็กสลิต / ฟิล์ม' (Desktop only; mobile uses inline buttons inside Stock header) */}
            <div className="hidden sm:flex items-center gap-1.5 absolute -top-[42px] right-0 z-20">
              <button
                type="button"
                onClick={handleExportStockBalanceExcel}
                disabled={filteredStockList.length === 0}
                className={stockBtnSuccess}
              >
                <FileSpreadsheet size={13} className="shrink-0" />
                <span>{isThai ? "Export Excel" : "Export Excel"}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsSapModalOpen(true)}
                className={stockBtnPrimary}
              >
                <FileSpreadsheet size={13} className="shrink-0" />
                <span>{isThai ? "อัปโหลดข้อมูลจาก SAP" : "Upload SAP Data"}</span>
              </button>
            </div>

            <div className="flex flex-col space-y-2.5 font-sans animate-fade-in text-[#1d2d3e] dark:text-slate-100">
              {/* SAP Fiori Unified 4-Column KPI Summary Strip (matches TransportOperations) */}
              <div className={stockPanelClass}>
                <div className="grid grid-cols-2 bg-white lg:grid-cols-4 dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
                  {/* KPI 1: Total Items */}
                  <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                    <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                      {isThai ? "รายการ Stock คงคลัง" : "Stock Items"}
                    </span>
                    <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="font-mono text-[17px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                        {filteredStockList.length.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "รายการ" : "items"}
                      </span>
                    </div>
                  </div>

                  {/* KPI 2: Total Stock Weight */}
                  <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                    <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                      {isThai ? "น้ำหนักคงคลังรวม" : "Total Stock Weight"}
                    </span>
                    <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="font-mono text-[17px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                        {stockTotalWeightTon}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "ตัน" : "TON"}
                        <span className="hidden sm:inline font-mono tabular-nums">
                          {" "}({stockTotalWeightKg.toLocaleString()} kg)
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* KPI 3: Ready to Use */}
                  <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                    <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                      {isThai ? "พร้อมใช้ (Unrestricted)" : "Ready (Unrestricted)"}
                    </span>
                    <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                        {stockReadyCount.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "รายการ" : "ready"}
                      </span>
                    </div>
                  </div>

                  {/* KPI 4: Preparing / Pending Location */}
                  <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                    <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                      {isThai ? "กำลังเตรียม / รอสแกน Location" : "Preparing / Pending Loc"}
                    </span>
                    <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="font-mono text-[17px] font-bold leading-tight text-[#b45309] tabular-nums dark:text-amber-400">
                        {stockPreparingCount.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-mono font-medium text-[#6a6d70] dark:text-slate-400 tabular-nums">
                        / {stockPendingLocCount.toLocaleString()} {isThai ? "รอสแกน" : "pending"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Main Stock Table Panel */}
              <section className={`w-full max-w-full min-w-0 ${stockPanelClass}`}>
                {/* Compact Panel Header */}
                <div className={stockPanelHeaderClass}>
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-7 w-7 rounded-[4px] bg-[#edf7fb] dark:bg-[#0d2240] text-[#087eaf] dark:text-[#38bdf8] border border-[#cde0ec] dark:border-[#1e3a5f] flex items-center justify-center shrink-0">
                      <Package size={15} />
                    </div>
                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                      <h2 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap">
                        {isThai ? "Stock คงคลัง" : "Stock Balance"}
                      </h2>
                      <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400 font-mono tabular-nums">
                        · {filteredStockList.length.toLocaleString()} {isThai ? "รายการ" : "items"} · {stockTotalWeightTon} TON
                      </span>
                    </div>
                  </div>
                </div>

                {/* Compact Filter Toolbar */}
                <div className="w-full max-w-full min-w-0 flex flex-col md:flex-row md:flex-wrap items-stretch md:items-center justify-between gap-2 px-3 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#fbfcfd] dark:bg-[#0c1930]">
                  {/* Row 1 (Mobile < md): Search + Status | Unwrapped on md+ */}
                  <div className="flex items-center gap-1.5 w-full min-w-0 md:contents">
                    {/* Search Input */}
                    <div className="relative flex-1 min-w-0 md:min-w-[220px] md:order-1">
                      <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={stockSearchKeyword}
                        onChange={(e) => {
                          setStockSearchKeyword(e.target.value);
                          setStockCurrentPage(1);
                        }}
                        placeholder={
                          isThai
                            ? "ค้นหา Batch, Location, Grade, Material No..."
                            : "Search by Batch, Location, Grade..."
                        }
                        className={`${stockInputClass} w-full min-w-0 pl-8 pr-7`}
                      />
                      {stockSearchKeyword && (
                        <button
                          type="button"
                          onClick={() => {
                            setStockSearchKeyword("");
                            setStockCurrentPage(1);
                          }}
                          aria-label="Clear search"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded-[3px] text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer transition-colors"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    {/* Status Filter */}
                    <div className="shrink-0 w-[132px] sm:w-[152px] md:w-auto md:order-3 flex items-center md:gap-1.5">
                      <label className="hidden md:inline text-[11.5px] font-semibold text-[#4a5568] dark:text-slate-300 shrink-0">
                        {isThai ? "สถานะ:" : "Status:"}
                      </label>
                      <div className="relative w-full md:w-auto min-w-0">
                        <Filter size={12} className="md:hidden pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[#087eaf] dark:text-[#38bdf8]" />
                        <select
                          value={stockStatusFilter}
                          onChange={(e) => {
                            setStockStatusFilter(e.target.value as "all" | "ready" | "preparing" | "pending_location");
                            setStockCurrentPage(1);
                          }}
                          aria-label={isThai ? "สถานะ" : "Status"}
                          title={isThai ? "สถานะ" : "Status"}
                          className={`${stockInputClass} w-full md:w-auto min-w-0 pl-6 pr-2 md:px-2.5 cursor-pointer`}
                        >
                          <option value="all">{isThai ? "สถานะทั้งหมด" : "All Status"}</option>
                          <option value="ready">{isThai ? "พร้อมใช้ (Unrestricted)" : "Ready"}</option>
                          <option value="preparing">{isThai ? "กำลังเตรียม (Preparing)" : "Preparing"}</option>
                          <option value="pending_location">{isThai ? "รอสแกน Location" : "Pending Location"}</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Row 2 (Mobile < md): Date + Page Size | Unwrapped on md+ */}
                  <div className="flex items-end gap-1.5 w-full min-w-0 md:contents">
                    {/* Date Filter */}
                    <div className="flex-1 min-w-0 md:flex-initial md:w-auto md:order-2 flex flex-col md:flex-row md:items-center gap-1 md:gap-1.5">
                      <label className="flex items-center gap-1 text-[11px] md:text-[11.5px] font-semibold text-[#4a5568] dark:text-slate-300">
                        <Calendar size={12} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                        <span>{isThai ? "วันที่" : "Date"}<span className="hidden md:inline">:</span></span>
                      </label>
                      <div className="relative flex items-center w-full md:w-auto min-w-0 gap-1">
                        <input
                          type="date"
                          value={stockDateFilter}
                          onChange={(e) => {
                            setStockDateFilter(e.target.value);
                            setStockCurrentPage(1);
                          }}
                          className={`${stockInputClass} flex-1 md:flex-initial w-full md:w-auto min-w-0 max-w-full font-mono dark:[color-scheme:dark] cursor-pointer`}
                        />
                        {stockDateFilter && (
                          <button
                            type="button"
                            onClick={() => {
                              setStockDateFilter("");
                              setStockCurrentPage(1);
                            }}
                            title={isThai ? "ล้างตัวกรองวันที่ (แสดงทั้งหมด)" : "Clear date filter"}
                            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] cursor-pointer shrink-0 transition-colors"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Page Size Dropdown */}
                    <div className="shrink-0 w-[132px] sm:w-[152px] md:w-auto md:order-4 flex flex-col md:flex-row md:items-center gap-1">
                      <span className="md:hidden text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "จำนวนแถว" : "Rows"}
                      </span>
                      <select
                        value={stockPageSize}
                        onChange={(e) => {
                          setStockPageSize(Number(e.target.value));
                          setStockCurrentPage(1);
                        }}
                        aria-label="Rows per page"
                        className={`${stockInputClass} w-full md:w-auto min-w-0 px-2 cursor-pointer`}
                      >
                        <option value={10}>10 {isThai ? "แถว" : "rows"}</option>
                        <option value={20}>20 {isThai ? "แถว" : "rows"}</option>
                        <option value={50}>50 {isThai ? "แถว" : "rows"}</option>
                      </select>
                    </div>
                  </div>

                  {/* Reset All Filters Button (when any filter active) */}
                  {(stockSearchKeyword || stockDateFilter || stockStatusFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setStockSearchKeyword("");
                        setStockDateFilter("");
                        setStockStatusFilter("all");
                        setStockCurrentPage(1);
                      }}
                      className={`w-full md:w-auto md:order-5 ${stockBtnSecondary}`}
                      title={isThai ? "ล้างตัวกรองทั้งหมด" : "Reset all filters"}
                    >
                      <RotateCcw size={12} className="shrink-0" />
                      <span>{isThai ? "ล้างตัวกรอง" : "Reset"}</span>
                    </button>
                  )}
                </div>

                {/* SAP Fiori Compact Data Table */}
                <div className="w-full overflow-x-auto bg-white dark:bg-[#111e38]">
                  <table className="w-full text-[11.5px] border-collapse whitespace-nowrap">
                    <colgroup>
                      <col className="w-12" />
                      <col className="w-32" />
                      <col className="w-32" />
                      <col className="w-36" />
                      <col className="w-60" />
                      <col className="w-36" />
                      <col className="w-24" />
                      <col className="w-32" />
                      <col className="w-16" />
                    </colgroup>
                    <thead>
                      <tr className="bg-[#f2f5f7] dark:bg-[#0a162b] text-[#4a5568] dark:text-slate-300 border-b border-[#d9e0e5] dark:border-[#1e3a5f] text-[11px] font-bold">
                        <th className="!py-2 !px-2.5 !text-center w-12 align-middle">No.</th>
                        <th className="!py-2 !px-2.5 !text-center text-[#075985] dark:text-sky-400 align-middle">Location</th>
                        <th className="!py-2 !px-2.5 !text-center text-cyan-800 dark:text-cyan-300 bg-cyan-50/40 dark:bg-cyan-950/20 align-middle">
                          Batch
                        </th>
                        <th className="!py-2 !px-2.5 !text-center align-middle">
                          {isThai ? "สถานะ" : "Status"}
                        </th>
                        <th className="!py-2 !px-2.5 !text-left align-middle">Description</th>
                        <th className="!py-2 !px-2.5 !text-center align-middle">หนา (mm) x กว้าง (mm)</th>
                        <th className="!py-2 !px-2.5 !text-center align-middle">Grade</th>
                        <th className="!py-2 !px-2.5 !text-right text-[#107e3e] dark:text-emerald-400 align-middle">
                          Unrestricted (kg)
                        </th>
                        <th className="!py-2 !px-2.5 !text-center align-middle">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]/70 font-mono">
                      {paginatedStockList.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="!py-7 !px-4 !text-center text-[#6a6d70] dark:text-slate-400 font-sans">
                            <div className="flex flex-col items-center justify-center gap-1">
                              <Package size={24} className="text-slate-300 dark:text-slate-600" />
                              <span className="font-semibold text-[12px]">
                                {isThai ? "ไม่พบข้อมูล Stock คงคลังตรงตามเงื่อนไข" : "No stock items found matching filter"}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        paginatedStockList.map((row, idx) => {
                          return (
                            <tr
                              key={row.id}
                              className="hover:bg-[#f5faff] dark:hover:bg-[#152544] transition-colors text-[#1d2d3e] dark:text-slate-200"
                            >
                              {/* No. */}
                              <td className="!py-1.5 !px-2.5 !text-center text-[#83919c] dark:text-slate-500 text-[11px] tabular-nums align-middle">
                                {stockStartIndex + idx + 1}
                              </td>

                              {/* Location */}
                              <td className="!py-1.5 !px-2.5 !text-center align-middle">
                                <div className="inline-flex items-center justify-center">
                                  {row.location && row.location !== "-" && row.location !== "รอระบุ" && !row.location.includes("รอสแกน") ? (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-[#edf7fb] dark:bg-sky-950/50 border border-[#cde0ec] dark:border-sky-800 text-[#075985] dark:text-sky-300 font-bold text-[11px]">
                                      {row.location}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-sans font-semibold text-[10.5px]">
                                      รอสแกน Location
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Batch */}
                              <td className="!py-1.5 !px-2.5 !text-center font-bold text-cyan-700 dark:text-cyan-400 bg-cyan-50/30 dark:bg-cyan-950/10 text-[11.5px] align-middle">
                                <div>{row.batch}</div>
                                {row.transferDocNo && (
                                  <div className="mt-0.5 text-[9.5px] font-semibold text-indigo-600 dark:text-indigo-300 font-sans">
                                    {isThai ? `ใบโอนย้าย: ${row.transferDocNo}` : `Transfer: ${row.transferDocNo}`}
                                  </div>
                                )}
                              </td>

                              {/* Status Column */}
                              <td className="!py-1.5 !px-2.5 !text-center whitespace-nowrap align-middle font-sans">
                                <div className="inline-flex items-center justify-center">
                                  {row.stockStatus === "preparing" ? (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[10.5px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                      <span>{isThai ? "กำลังเตรียม" : "Preparing"}</span>
                                      {row.preparedOrderNo && (
                                        <span className="font-mono text-[10px] opacity-90">#{row.preparedOrderNo}</span>
                                      )}
                                    </span>
                                  ) : row.stockStatus === "pending_location" ? (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] text-[10.5px] font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                      {isThai ? "รอสแกน Location" : "Pending Location"}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] text-[10.5px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-[#107e3e] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                      {isThai ? "พร้อมใช้" : "Ready"}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Description */}
                              <td className="!py-1.5 !px-2.5 !text-left font-sans text-[11.5px] align-middle">
                                {row.hasSapData && row.description ? (
                                  <span className="font-medium text-[#1d2d3e] dark:text-slate-200">
                                    {row.description}
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded-[3px] text-[10px] bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold border border-amber-200 dark:border-amber-800">
                                    รอระบบ SAP
                                  </span>
                                )}
                              </td>

                              {/* Thickness x Width */}
                              <td className="!py-1.5 !px-2.5 !text-center text-[11.5px] font-semibold tabular-nums align-middle">
                                {row.certThickness || row.width
                                  ? `${formatDimension2Decimals(row.certThickness, "-")} x ${formatDimension2Decimals(row.width, "-")}`
                                  : "-"}
                              </td>

                              {/* Grade */}
                              <td className="!py-1.5 !px-2.5 !text-center font-semibold text-[11.5px] align-middle">
                                {row.grade || "-"}
                              </td>

                              {/* Unrestricted Weight */}
                              <td className="!py-1.5 !px-2.5 !text-right font-bold text-[#107e3e] dark:text-emerald-400 text-[11.5px] tabular-nums align-middle">
                                {sanitizeWeightKg(row.weightKg, row.unrestricted).toLocaleString()} kg
                              </td>

                              {/* Actions */}
                              <td className="!py-1.5 !px-2.5 !text-center font-sans align-middle">
                                <div className="inline-flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedRecord(row)}
                                    className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f] cursor-pointer transition-colors"
                                    title={isThai ? "ดูรายละเอียด" : "View Details"}
                                  >
                                    <Eye size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Compact Footer Summary & Pagination */}
                <div className="px-3 py-2 bg-[#f7f9fb] dark:bg-[#0d1b33] border-t border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="font-medium text-[#4a5568] dark:text-slate-300">
                    {isThai
                      ? `แสดง ${filteredStockList.length === 0 ? 0 : stockStartIndex + 1}–${stockEndIndex} จาก ${filteredStockList.length.toLocaleString()} รายการ`
                      : `Showing ${filteredStockList.length === 0 ? 0 : stockStartIndex + 1}–${stockEndIndex} of ${filteredStockList.length.toLocaleString()}`}
                    <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                    <span>{isThai ? "รวมน้ำหนัก:" : "Total:"}</span>{" "}
                    <span className="font-mono font-bold text-[#107e3e] dark:text-emerald-400 tabular-nums">
                      {stockTotalWeightTon} TON
                    </span>
                  </div>

                  {/* Compact Pagination Controls */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setStockCurrentPage(1)}
                      disabled={validStockCurrentPage <= 1}
                      className={stockPageIconBtn}
                      title={isThai ? "หน้าแรก" : "First page"}
                    >
                      <ChevronsLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStockCurrentPage(validStockCurrentPage - 1)}
                      disabled={validStockCurrentPage <= 1}
                      className={stockPageBtnBase}
                    >
                      <ChevronLeft size={13} />
                      <span>{isThai ? "ก่อนหน้า" : "Prev"}</span>
                    </button>

                    <div className="inline-flex h-[28px] items-center justify-center px-2.5 rounded-[4px] bg-white dark:bg-[#0c1930] font-mono text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100 border border-[#d9e0e5] dark:border-[#1e3a5f] tabular-nums">
                      {validStockCurrentPage} / {stockTotalPages}
                    </div>

                    <button
                      type="button"
                      onClick={() => setStockCurrentPage(validStockCurrentPage + 1)}
                      disabled={validStockCurrentPage >= stockTotalPages}
                      className={stockPageBtnBase}
                    >
                      <span>{isThai ? "ถัดไป" : "Next"}</span>
                      <ChevronRight size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStockCurrentPage(stockTotalPages)}
                      disabled={validStockCurrentPage >= stockTotalPages}
                      className={stockPageIconBtn}
                      title={isThai ? "หน้าสุดท้าย" : "Last page"}
                    >
                      <ChevronsRight size={13} />
                    </button>
                  </div>
                </div>
              </section>
            </div>
          </>
        );
      })()}

      {/* 5. Return to Warehouse (คืนคลัง) View */}
      {activeMode === "return_warehouse" && (() => {
        const returnPanelClass =
          "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
        const returnPanelHeaderClass =
          "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
        const returnInputClass =
          "h-[30px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#c2410c] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-orange-400";
        const returnBtnBase =
          "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
        const returnBtnOrange = `${returnBtnBase} border-[#c2410c] bg-[#c2410c] text-white hover:border-[#9a3412] hover:bg-[#9a3412] dark:border-orange-600 dark:bg-orange-600 dark:hover:border-orange-700 dark:hover:bg-orange-700`;
        const returnBtnSecondary = `${returnBtnBase} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
        const returnBtnDanger = `${returnBtnBase} border-[#b91c1c] bg-[#b91c1c] text-white hover:border-[#991b1b] hover:bg-[#991b1b] dark:border-rose-600 dark:bg-rose-600 dark:hover:border-rose-700 dark:hover:bg-rose-700`;
        const returnPageBtnBase =
          "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold leading-none text-[#075985] whitespace-nowrap shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
        const returnPageIconBtn =
          "inline-flex h-[28px] w-[28px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#075985] shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";

        return (
          <section className="flex flex-col space-y-2.5 font-sans animate-fade-in text-[#1d2d3e] dark:text-slate-100">
            {/* Top-Most Primary Camera Viewfinder when scanning Batch (1D Barcode Only) */}
            {isReturnCameraActive && (
              <div className="w-full max-w-md mx-auto">
                <CameraBarcodeScanner
                  isThai={isThai}
                  barcodeOnly
                  onScan={(decoded) => {
                    const cleaned = cleanBarcode(decoded);
                    if (!cleaned) return;
                    setIsReturnCameraActive(false);
                    handleScanReturnBatchBarcode(cleaned);
                  }}
                  onClose={() => {
                    setIsReturnCameraActive(false);
                    setTimeout(() => {
                      returnBarcodeInputRef.current?.focus();
                    }, 100);
                  }}
                />
              </div>
            )}

            {/* SAP Fiori Unified 4-Column KPI Summary Strip (matches TransportOperations) */}
            <div className={returnPanelClass}>
              <div className="grid grid-cols-2 bg-white lg:grid-cols-4 dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
                {/* KPI 1: Total at Machines */}
                <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                  <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                    {isThai ? "วัตถุดิบหน้าเครื่องทั้งหมด" : "Total at Machines"}
                  </span>
                  <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                      {returnableBatches.length.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                      {isThai ? "แถบ" : "coils"}
                    </span>
                  </div>
                </div>

                {/* KPI 2: Active Machines */}
                <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                  <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                    {isThai ? "เครื่องจักรที่มีงาน" : "Active Machines"}
                  </span>
                  <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className="font-mono text-[17px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                      {returnableMachineIds.length.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                      {isThai ? "เครื่อง" : "machines"}
                    </span>
                  </div>
                </div>

                {/* KPI 3: Pick Lists */}
                <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                  <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                    {isThai ? "ใบสั่งเบิกรอคืน" : "Pick Lists"}
                  </span>
                  <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className="font-mono text-[17px] font-bold leading-tight text-[#b45309] tabular-nums dark:text-amber-400">
                      {returnableOrderNos.length.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                      {isThai ? "ใบสั่ง" : "orders"}
                    </span>
                  </div>
                </div>

                {/* KPI 4: Selected to Return */}
                <div className="flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-4">
                  <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#c2410c] dark:text-orange-400">
                    {isThai ? "สแกนคืนคลังรอบนี้" : "Scanned to Return"}
                  </span>
                  <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className="font-mono text-[17px] font-bold leading-tight text-[#c2410c] tabular-nums dark:text-orange-400">
                      {selectedReturnItems.length.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-mono font-medium text-[#6a6d70] dark:text-slate-400 tabular-nums">
                      ({selectedReturnWeightTon} {isThai ? "ตัน" : "TON"})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Compact Scanner & Filter Panel */}
            <div className={returnPanelClass}>
              {/* Header Bar + Bulk Confirm Return Action (Single Row on Mobile & Desktop) */}
              <div className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-2.5 sm:px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                  <div className="h-6 w-6 sm:h-7 sm:w-7 rounded-[4px] bg-orange-50 dark:bg-orange-950/50 text-[#c2410c] dark:text-orange-400 border border-orange-200 dark:border-orange-900 flex items-center justify-center shrink-0">
                    <RotateCcw size={13} />
                  </div>
                  <div className="min-w-0 flex flex-col sm:flex-row sm:items-baseline sm:gap-x-1.5 leading-tight">
                    <h2 className="text-[12.5px] sm:text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap truncate">
                      {isThai ? "คืนคลัง" : "Return to Warehouse"}
                    </h2>
                    <span className="text-[10.5px] sm:text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400 truncate">
                      · {isThai ? "อ้างอิงใบสั่งเบิก" : "Order Referenced"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {returnableBatches.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllReturnData}
                      className="hidden"
                      title={isThai ? "ล้างรายการทั้งหมดในตารางคืนคลัง" : "Clear all returnable data"}
                    >
                      <Trash2 size={13} />
                      <span>{isThai ? "ล้างข้อมูลคืนคลัง" : "Clear Return Data"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExecuteReturnToWarehouse()}
                    disabled={selectedReturnItems.length === 0}
                    className={`${returnBtnOrange} !px-2 sm:!px-2.5 !text-[11px] sm:!text-[11.5px] !h-[32px] sm:!h-[30px]`}
                  >
                    <RotateCcw size={12} className="shrink-0" />
                    <span>
                      {isThai
                        ? `ยืนยันรับคืนคลัง (${selectedReturnItems.length} รายการ)`
                        : `Confirm Return (${selectedReturnItems.length})`}
                    </span>
                  </button>
                </div>
              </div>

              {/* Scanner + 3-Column Filter + Selection Toolbar */}
              <div className="p-2.5 sm:p-3 space-y-2 bg-white dark:bg-[#111e38]">
                {/* 1. Barcode Scanner Gun Input */}
                <div>
                  <label className="text-[11px] font-semibold text-[#4a5568] dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Barcode size={13} className="text-[#c2410c] dark:text-orange-400 shrink-0" />
                    <span>{isThai ? "สแกนบาร์โค้ด Batch เพื่อคืนคลัง (ใช้การสแกนเท่านั้น):" : "Scan Batch Barcode to Return (Scan Only):"}</span>
                  </label>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleScanReturnBatchBarcode(returnBarcodeInput);
                    }}
                    className="flex gap-1.5"
                  >
                    <div className="relative flex-1 min-w-0">
                      <input
                        ref={returnBarcodeInputRef}
                        type="text"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        value={returnBarcodeInput}
                        onChange={(e) => {
                          const val = cleanBarcode(e.target.value);
                          setReturnBarcodeInput(val);
                          if (val.length === 10) {
                            handleScanReturnBatchBarcode(val);
                          }
                        }}
                        placeholder={isThai ? "ยิงบาร์โค้ด Batch 10 หลัก..." : "Scan 10-char Batch barcode..."}
                        className="h-[34px] sm:h-[30px] w-full pl-2.5 pr-8 rounded-[4px] bg-white dark:bg-[#0c1930] border border-[#c2410c] dark:border-orange-500 !text-[12px] font-mono font-bold text-[#1d2d3e] dark:text-slate-100 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#c2410c]/30 transition-colors"
                      />
                      <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#c2410c] dark:text-orange-400">
                        <Barcode size={14} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsReturnCameraActive((prev) => !prev)}
                      className={`${isReturnCameraActive ? returnBtnDanger : returnBtnSecondary} !h-[34px] sm:!h-[30px]`}
                      title={
                        isThai
                          ? isReturnCameraActive
                            ? "ปิดกล้องสแกนบาร์โค้ด"
                            : "เปิดกล้องสแกนบาร์โค้ด Batch (เฉพาะ Barcode)"
                          : isReturnCameraActive
                            ? "Close barcode camera"
                            : "Open camera to scan Batch barcode (Barcode only)"
                      }
                      aria-label={isThai ? "เปิดกล้องสแกนบาร์โค้ด Batch" : "Scan Batch barcode with camera"}
                    >
                      <Camera size={13} className="shrink-0" />
                      <span className="hidden sm:inline">
                        {isReturnCameraActive
                          ? isThai ? "ปิดกล้อง" : "Close Cam"
                          : isThai ? "สแกนกล้อง" : "Scan Cam"}
                      </span>
                    </button>
                    <button
                      type="submit"
                      className={`${returnBtnOrange} !h-[34px] sm:!h-[30px]`}
                    >
                      <Plus size={13} className="shrink-0" />
                      <span>{isThai ? "เลือก" : "Select"}</span>
                    </button>
                  </form>
                </div>

                {/* 2. Filter Bar: Machine, Order No., Keyword (Single 3-Column Row on Mobile & Desktop) */}
                <div className="pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] grid grid-cols-3 gap-1.5 sm:gap-2">
                  {/* Machine Filter */}
                  <div className="min-w-0">
                    <label className="block text-[10.5px] sm:text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400 mb-0.5 truncate">
                      {isThai ? "เครื่องจักร:" : "Machine:"}
                    </label>
                    <select
                      value={returnMachineFilter}
                      onChange={(e) => {
                        setReturnMachineFilter(e.target.value);
                        setReturnCurrentPage(1);
                      }}
                      className={`${returnInputClass} !h-[34px] sm:!h-[30px] !px-1.5 sm:!px-2.5 !text-[11px] sm:!text-[12px] cursor-pointer`}
                    >
                      <option value="all">{isThai ? "ทุกเครื่อง" : "All"}</option>
                      {returnableMachineIds.map((mId) => (
                        <option key={mId} value={mId}>
                          {mId} ({returnableBatches.filter((b) => b.machineId === mId).length})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Order Number Filter */}
                  <div className="min-w-0">
                    <label className="block text-[10.5px] sm:text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400 mb-0.5 truncate">
                      {isThai ? "เลขที่ใบสั่งเบิก:" : "Pick List:"}
                    </label>
                    <select
                      value={returnOrderFilter}
                      onChange={(e) => {
                        setReturnOrderFilter(e.target.value);
                        setReturnCurrentPage(1);
                      }}
                      className={`${returnInputClass} !h-[34px] sm:!h-[30px] !px-1.5 sm:!px-2.5 !text-[11px] sm:!text-[12px] font-mono cursor-pointer`}
                    >
                      <option value="all">{isThai ? "ทุกใบสั่ง" : "All"}</option>
                      {returnableOrderNos.map((ordNo) => (
                        <option key={ordNo} value={ordNo}>
                          #{ordNo} ({returnableBatches.filter((b) => b.orderNo === ordNo).length})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Search Keyword */}
                  <div className="min-w-0">
                    <label className="block text-[10.5px] sm:text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400 mb-0.5 truncate">
                      {isThai ? "ค้นหาคำค้น:" : "Search:"}
                    </label>
                    <div className="relative">
                      <Search size={12} className="pointer-events-none absolute left-1.5 sm:left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={returnSearchKeyword}
                        onChange={(e) => {
                          setReturnSearchKeyword(e.target.value);
                          setReturnCurrentPage(1);
                        }}
                        placeholder={isThai ? "Batch, เกรด..." : "Batch, grade..."}
                        className={`${returnInputClass} !h-[34px] sm:!h-[30px] !pl-6 sm:!pl-8 !pr-1.5 sm:!pr-2.5 !text-[11px] sm:!text-[12px]`}
                      />
                    </div>
                  </div>
                </div>

                {/* Scanned Summary Toolbar (Scan-Only Mode) */}
                <div className="pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold text-[#4a5568] dark:text-slate-300 font-mono tabular-nums">
                    {isThai
                      ? `สแกนแล้ว: ${selectedReturnItems.length}/${filteredReturnBatches.length} รายการ`
                      : `Scanned: ${selectedReturnItems.length}/${filteredReturnBatches.length}`}
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {selectedReturnItems.length > 0 ? (
                      <>
                        <button
                          type="button"
                          onClick={handleDeleteSelectedReturnItems}
                          className="inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#fca5a5] bg-white px-2 !text-[11px] font-semibold leading-none text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:border-[#ef4444] dark:hover:bg-[#3b121b] cursor-pointer transition-colors whitespace-nowrap shrink-0"
                          title={isThai ? "ลบรายการที่สแกนออกจากตารางคืนคลัง" : "Delete scanned items"}
                        >
                          <Trash2 size={11} className="shrink-0" />
                          <span>{isThai ? `ลบ (${selectedReturnItems.length})` : `Delete (${selectedReturnItems.length})`}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearScannedReturnBatches}
                          className="inline-flex h-[26px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[11px] font-semibold leading-none text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f] cursor-pointer transition-colors whitespace-nowrap shrink-0"
                        >
                          {isThai ? "ล้างที่สแกน" : "Clear Scanned"}
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isThai ? "สแกนบาร์โค้ด Batch เพื่อเพิ่มรายการคืนคลัง" : "Scan Batch barcode to queue return"}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Compact Return Table Panel */}
            <div className={returnPanelClass}>
              <div className="overflow-x-auto bg-white dark:bg-[#111e38]">
                <table className="w-full text-[11.5px] border-collapse whitespace-nowrap">
                  <colgroup>
                    <col className="w-11" />
                    <col className="w-32" />
                    <col className="w-32" />
                    <col className="w-40" />
                    <col className="w-36" />
                    <col className="w-20" />
                    <col className="w-28" />
                    <col className="w-44" />
                    <col className="w-40" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#f2f5f7] dark:bg-[#0a162b] text-[#4a5568] dark:text-slate-300 border-b border-[#d9e0e5] dark:border-[#1e3a5f] text-[11px] font-bold">
                      <th className="!py-2 !px-2 !text-center w-11 text-[#6a6d70] dark:text-slate-400 align-middle">No.</th>
                      <th className="!py-2 !px-2.5 !text-center text-cyan-800 dark:text-cyan-300 bg-cyan-50/40 dark:bg-cyan-950/20 align-middle">
                        Batch
                      </th>
                      <th className="!py-2 !px-2.5 !text-center text-amber-800 dark:text-amber-400 bg-amber-50/40 dark:bg-amber-950/20 align-middle">
                        {isThai ? "เลขที่ใบสั่งเบิก" : "Order No."}
                      </th>
                      <th className="!py-2 !px-2.5 !text-center text-[#075985] dark:text-sky-400 align-middle">
                        {isThai ? "เครื่อง / แคร่" : "Machine / Rack"}
                      </th>
                      <th className="!py-2 !px-2.5 !text-center align-middle">{isThai ? "หนา x กว้าง" : "Spec (Thk x Width)"}</th>
                      <th className="!py-2 !px-2.5 !text-center align-middle">Grade</th>
                      <th className="!py-2 !px-2.5 !text-right text-[#107e3e] dark:text-emerald-400 align-middle">
                        {isThai ? "น้ำหนัก (kg)" : "Weight (kg)"}
                      </th>
                      <th className="!py-2 !px-2.5 !text-center text-[#c2410c] dark:text-orange-400 bg-orange-50/40 dark:bg-orange-950/20 align-middle">
                        {isThai ? "Location รับคืน" : "Return Location"}
                      </th>
                      <th className="!py-2 !px-2.5 !text-center align-middle">{isThai ? "สถานะสแกน / จัดการ" : "Scan Status / Action"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]/70 font-mono text-[11.5px]">
                    {paginatedReturnBatches.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="!py-7 !px-4 !text-center text-[#6a6d70] dark:text-slate-400 font-sans">
                          <div className="flex flex-col items-center justify-center gap-1">
                            <Package size={24} className="text-slate-300 dark:text-slate-600" />
                            <div className="font-semibold text-[12px] text-[#4a5568] dark:text-slate-300">
                              {isThai
                                ? "ไม่มีรายการวัตถุดิบค้างอยู่ที่หน้าเครื่องจักร"
                                : "No materials currently at machines or matching search filter."}
                            </div>
                            <p className="hidden sm:block text-[11px] text-[#83919c] dark:text-slate-500 max-w-md">
                              {isThai
                                ? "เมื่อมีงานที่ถูกเบิกจ่ายหรือรับเข้าหน้าเครื่อง (เช่น TM01, CF01) ข้อมูลจะปรากฏที่นี่เพื่อให้สามารถสแกนคืนคลังได้ทันที"
                                : "Dispatched coils waiting at machine areas will appear here for scan-only warehouse return."}
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedReturnBatches.map((row, idx) => {
                        const isSelected = returnSelectedBatchIds.includes(row.batch);
                        const currentDestLoc = customReturnLocations[row.batch] || row.defaultLocation;

                        return (
                          <tr
                            key={row.id}
                            className={`hover:bg-[#f5faff] dark:hover:bg-[#152544] transition-colors ${
                              isSelected ? "bg-orange-50/50 dark:bg-orange-950/25" : ""
                            }`}
                          >
                            {/* No. */}
                            <td className="!py-1.5 !px-2 !text-center w-11 text-[#83919c] dark:text-slate-500 text-[11px] tabular-nums align-middle">
                              {returnStartIndex + idx + 1}
                            </td>

                            {/* Batch Barcode */}
                            <td className="!py-1.5 !px-2.5 !text-center font-bold text-cyan-700 dark:text-cyan-400 bg-cyan-50/25 dark:bg-cyan-950/10 text-[11.5px] align-middle">
                              {row.batch}
                            </td>

                            {/* Order Number */}
                            <td className="!py-1.5 !px-2.5 !text-center font-bold text-amber-700 dark:text-amber-400 bg-amber-50/20 dark:bg-amber-950/10 text-[11.5px] align-middle">
                              {row.orderNo !== "-" ? `#${row.orderNo}` : "-"}
                            </td>

                            {/* Machine / Rack */}
                            <td className="!py-1.5 !px-2.5 !text-center align-middle">
                              <div className="inline-flex items-center justify-center gap-1">
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] font-bold text-[11px] bg-[#edf7fb] dark:bg-sky-950/60 border border-[#cde0ec] dark:border-sky-800 text-[#075985] dark:text-sky-300">
                                  {row.machineCode}
                                </span>
                                {row.rackNameTh && row.rackNameTh !== "-" && (
                                  <span className="text-[11px] font-sans font-medium text-[#6a6d70] dark:text-slate-400">
                                    · {row.rackNameTh}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Spec */}
                            <td className="!py-1.5 !px-2.5 !text-center font-mono text-[11.5px] text-[#4a5568] dark:text-slate-300 tabular-nums align-middle">
                              {row.spec}
                            </td>

                            {/* Grade */}
                            <td className="!py-1.5 !px-2.5 !text-center font-semibold text-[11.5px] text-[#1d2d3e] dark:text-slate-200 align-middle">
                              {row.grade}
                            </td>

                            {/* Weight */}
                            <td className="!py-1.5 !px-2.5 !text-right font-bold text-[#107e3e] dark:text-emerald-400 text-[11.5px] tabular-nums align-middle">
                              {row.weightKg.toLocaleString()}
                            </td>

                            {/* Return Location (Compact Editable Input) */}
                            <td className="!py-1 !px-2.5 !text-center bg-orange-50/25 dark:bg-orange-950/10 align-middle">
                              <div className="inline-flex items-center justify-center gap-1">
                                <input
                                  type="text"
                                  value={currentDestLoc}
                                  onChange={(e) => handleSetReturnLocationForBatch(row.batch, e.target.value)}
                                  placeholder={row.defaultLocation}
                                  className="h-[26px] w-24 sm:w-28 px-2 !text-[11.5px] font-mono font-bold text-center rounded-[4px] bg-white dark:bg-[#0c1930] border border-orange-400 dark:border-orange-600 text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-[#c2410c]"
                                />
                                <button
                                  type="button"
                                  className="text-[10.5px] text-[#6a6d70] dark:text-slate-400 font-mono cursor-pointer hover:text-[#c2410c] dark:hover:text-orange-400"
                                  onClick={() => handleSetReturnLocationForBatch(row.batch, row.defaultLocation)}
                                  title={isThai ? `รีเซ็ตเป็นค่าเริ่มต้น (${row.defaultLocation})` : "Reset to default"}
                                >
                                  ({row.defaultLocation})
                                </button>
                              </div>
                            </td>

                            {/* Scan Status & Delete Action (Scan-Only Return) */}
                            <td className="!py-1.5 !px-2.5 !text-center font-sans align-middle">
                              <div className="inline-flex items-center justify-center gap-1">
                                {isSelected ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveScannedReturnBatch(row.batch)}
                                    className="inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-orange-400 dark:border-orange-700 bg-orange-100 hover:bg-orange-200 dark:bg-orange-950/80 dark:hover:bg-orange-900 px-2 !text-[11px] font-semibold leading-none text-[#c2410c] dark:text-orange-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                                    title={isThai ? "สแกนแล้ว (คลิกเพื่อยกเลิกออกจากรายการคืนคลัง)" : "Scanned (click to unqueue)"}
                                  >
                                    <CheckCircle2 size={11} className="shrink-0" />
                                    <span>{isThai ? "สแกนแล้ว" : "Scanned"}</span>
                                    <X size={10} className="shrink-0 opacity-75" />
                                  </button>
                                ) : (
                                  <span
                                    className="inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0c1930] px-2 !text-[11px] font-medium leading-none text-[#6a6d70] dark:text-slate-400 whitespace-nowrap shrink-0"
                                    title={isThai ? "กรุณาสแกนบาร์โค้ด Batch เพื่อคืนคลัง" : "Scan Batch barcode to return"}
                                  >
                                    <Barcode size={11} className="shrink-0 opacity-70" />
                                    <span>{isThai ? "รอสแกน" : "Scan Only"}</span>
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteReturnableItem(row)}
                                  className="inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#fca5a5] dark:border-[#7f1d1d] bg-white hover:bg-[#fee2e2] dark:bg-[#0d1b33] dark:hover:bg-[#3b121b] px-2 !text-[11px] font-semibold leading-none text-[#b91c1c] dark:text-[#fca5a5] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                                  title={isThai ? "ลบรายการนี้ออกจากตารางคืนคลัง" : "Delete this item"}
                                >
                                  <Trash2 size={11} className="shrink-0" />
                                  <span>{isThai ? "ลบ" : "Delete"}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Compact Footer with Summary & Pagination */}
              <div className="px-3 py-2 bg-[#f7f9fb] dark:bg-[#0d1b33] border-t border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <div className="flex flex-wrap items-center gap-1.5 text-[#4a5568] dark:text-slate-300 font-medium">
                  <span>
                    {isThai
                      ? `แสดง ${filteredReturnBatches.length === 0 ? 0 : returnStartIndex + 1}–${returnEndIndex} จาก ${filteredReturnBatches.length} รายการ`
                      : `Showing ${filteredReturnBatches.length === 0 ? 0 : returnStartIndex + 1}–${returnEndIndex} of ${filteredReturnBatches.length}`}
                  </span>
                  {selectedReturnItems.length > 0 && (
                    <span className="font-mono font-bold text-[#c2410c] dark:text-orange-400 tabular-nums">
                      · {isThai ? `สแกนแล้ว ${selectedReturnItems.length} (${selectedReturnWeightTon} ตัน)` : `Scanned ${selectedReturnItems.length} (${selectedReturnWeightTon} TON)`}
                    </span>
                  )}
                </div>

                {/* Compact Rows Per Page & Pagination Controls */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400">
                    <span>{isThai ? "แถว:" : "Rows:"}</span>
                    <select
                      value={returnPageSize}
                      onChange={(e) => {
                        setReturnPageSize(Number(e.target.value));
                        setReturnCurrentPage(1);
                      }}
                      className="h-[28px] px-2 !text-[11.5px] rounded-[4px] bg-white dark:bg-[#0c1930] border border-[#b9c9d2] dark:border-[#1e3a5f] text-[#1d2d3e] dark:text-slate-200 cursor-pointer focus:border-[#087eaf] focus:outline-none"
                    >
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setReturnCurrentPage(1)}
                      disabled={validReturnCurrentPage <= 1}
                      className={returnPageIconBtn}
                      title={isThai ? "หน้าแรก" : "First page"}
                    >
                      <ChevronsLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnCurrentPage(validReturnCurrentPage - 1)}
                      disabled={validReturnCurrentPage <= 1}
                      className={returnPageBtnBase}
                    >
                      <ChevronLeft size={13} />
                      <span className="hidden sm:inline">{isThai ? "ก่อนหน้า" : "Prev"}</span>
                    </button>

                    <div className="inline-flex h-[28px] items-center justify-center px-2.5 rounded-[4px] bg-white dark:bg-[#0c1930] font-mono text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100 border border-[#d9e0e5] dark:border-[#1e3a5f] tabular-nums">
                      {validReturnCurrentPage} / {returnTotalPages}
                    </div>

                    <button
                      type="button"
                      onClick={() => setReturnCurrentPage(validReturnCurrentPage + 1)}
                      disabled={validReturnCurrentPage >= returnTotalPages}
                      className={returnPageBtnBase}
                    >
                      <span className="hidden sm:inline">{isThai ? "ถัดไป" : "Next"}</span>
                      <ChevronRight size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnCurrentPage(returnTotalPages)}
                      disabled={validReturnCurrentPage >= returnTotalPages}
                      className={returnPageIconBtn}
                      title={isThai ? "หน้าสุดท้าย" : "Last page"}
                    >
                      <ChevronsRight size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      })()}




      {/* Delete Confirmation SweetAlert Modal */}
      {deleteModalOrderNo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-2xl border bg-white dark:bg-[#111e38] border-slate-200 dark:border-[#1e3a5f] shadow-2xl p-6 text-center transform transition-all animate-scale-in">
            <div className="w-20 h-20 rounded-full border-4 border-rose-500/30 bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center mx-auto mb-4 shadow-inner">
              <AlertTriangle size={40} className="text-rose-500 animate-pulse" />
            </div>

            <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {isThai ? `ยืนยันการลบใบสั่งเบิก [${deleteModalOrderNo}]?` : `Confirm Delete Pick List [${deleteModalOrderNo}]?`}
            </h3>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              {isThai
                ? "การลบใบสั่งเบิกนี้จะนำออกจากระบบถาวร ไม่สามารถย้อนกลับได้"
                : "This action will permanently remove the pick list order from the system."}
            </p>

            <div className="flex items-center gap-3 mt-6">
              <button
                type="button"
                onClick={() => setDeleteModalOrderNo(null)}
                className={`flex-1 min-h-[38px] ${FIORI_BTN_SECONDARY}`}
              >
                {isThai ? "ยกเลิก (Cancel)" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteOrder}
                className={`flex-1 min-h-[38px] ${FIORI_BTN_DANGER}`}
              >
                <Trash2 size={15} />
                <span>{isThai ? "ยืนยันลบ (Delete)" : "Confirm Delete"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Operator Wrong Machine Warning Modal */}
      {operatorWarningModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-[4px] border bg-white dark:bg-[#111e38] border-rose-300 dark:border-rose-900 shadow-2xl p-6 text-center transform transition-all animate-scale-in">
            <div className="w-20 h-20 rounded-full border-4 border-rose-500/30 bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center mx-auto mb-4 shadow-inner">
              <AlertTriangle size={44} className="text-rose-500 animate-pulse" />
            </div>

            <h3 className="text-lg font-extrabold text-rose-600 dark:text-rose-400">
              {operatorWarningModal.title}
            </h3>

            <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 p-3 bg-rose-50/50 dark:bg-rose-950/30 rounded-[4px] border border-rose-200 dark:border-rose-900 font-medium">
              {operatorWarningModal.message}
            </p>

            <button
              type="button"
              onClick={() => {
                setOperatorWarningModal({ isOpen: false, title: "", message: "" });
                modalScannerInputRef.current?.focus();
              }}
              className={`mt-5 w-full min-h-[38px] ${FIORI_BTN_DANGER}`}
            >
              <Check size={16} />
              <span>{isThai ? "รับทราบ / ตรวจสอบใหม่ (OK)" : "Understand & Retry"}</span>
            </button>
          </div>
        </div>
      )}

      {/* 5. SweetAlert2-Style Success Modal (Iconic Animated Checkmark & Confirmation) */}
      {sweetAlertData.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl p-6 text-center transform transition-all animate-scale-in">
            {/* Animated SweetAlert Success Icon */}
            <div className="w-20 h-20 rounded-full border-4 border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center mx-auto mb-4 shadow-inner">
              <CheckCircle2 size={44} className="text-emerald-500 animate-pulse" />
            </div>

            <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {isThai ? "ยืนยันการรับเข้าสำเร็จ!" : "Inbound Confirmed Successfully!"}
            </h3>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isThai
                ? "ข้อมูล Batch ได้รับการบันทึกเข้าสู่คลังสินค้าเรียบร้อยแล้ว"
                : "Batch records have been successfully committed to warehouse storage."}
            </p>

            {/* Inbound Summary Card */}
            <div className="my-5 p-4 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0c1930] border border-[#b9c9d2] dark:border-[#1e3a5f] text-left space-y-2 text-xs">
              {/* Machine */}
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-[#1e3a5f]">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  {isThai ? "เครื่องจักรต้นทาง:" : "Source Machine:"}
                </span>
                <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                  [ {sweetAlertData.machine} ]
                </span>
              </div>

              {/* Batches count */}
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-[#1e3a5f]">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  {isThai ? "จำนวน Batch ที่รับเข้า:" : "Batches Received:"}
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                  {sweetAlertData.batchCount} {isThai ? "รายการ" : "items"}
                </span>
              </div>

              {/* Total Weight */}
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-[#1e3a5f]">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  {isThai ? "น้ำหนักรวม (Unrestricted):" : "Total Net Weight:"}
                </span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {sweetAlertData.totalWeightKg.toLocaleString()} kg ({sweetAlertData.totalWeightTon} TON)
                </span>
              </div>

              {/* Storage Location */}
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-[#1e3a5f]">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  {isThai ? "Location จัดเก็บ:" : "Storage Location:"}
                </span>
                <span className="font-mono font-bold text-[#075985] dark:text-[#38bdf8]">
                  {sweetAlertData.location}
                </span>
              </div>

              {/* Timestamp */}
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  {isThai ? "บันทึกเวลา:" : "Timestamp:"}
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-300 text-[11px]">
                  {sweetAlertData.timestamp}
                </span>
              </div>
            </div>

            {/* SweetAlert Confirm Button */}
            <button
              type="button"
              onClick={handleCloseSweetAlert}
              className={`w-full min-h-[38px] ${FIORI_BTN_SUCCESS}`}
            >
              <Check size={16} />
              <span>{isThai ? "ตกลง / ยืนยันเรียบร้อย (OK)" : "OK, Confirmed"}</span>
            </button>
          </div>
        </div>
      )}

      {/* 6. Detail Inspection Modal */}
      {selectedRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onMouseDown={() => setSelectedRecord(null)}
        >
          <div
            className="w-full max-w-2xl rounded-[6px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b flex items-center justify-between bg-[#f5f8fa] dark:bg-[#0d1b33] border-[#d9e2e8] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <span>{isThai ? "รายละเอียดรายการสแกน Batch" : "Scanned Batch Record Details"}:</span>
                    <span className="font-mono text-[#075985] dark:text-[#38bdf8]">{selectedRecord.batch}</span>
                    {selectedRecord.hasSapData === false ? (
                      <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                        {isThai ? "รอข้อมูล SAP" : "Pending SAP Data"}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                        {isThai ? "จับคู่ SAP แล้ว" : "SAP Mapped"}
                      </span>
                    )}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {isThai ? "บันทึกเวลา" : "Recorded at"}: {selectedRecord.scanTimestamp} ·{" "}
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 uppercase">
                      {selectedRecord.mode}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className={`${FIORI_BTN_ICON_SECONDARY} h-[32px] w-[32px]`}
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-[70vh] overflow-y-auto">
              <div className="p-2.5 rounded bg-cyan-50/50 dark:bg-cyan-950/20 border border-cyan-200 dark:border-cyan-800 sm:col-span-2">
                <span className="font-semibold text-cyan-700 dark:text-cyan-300 block mb-0.5">
                  {isThai ? "1. Batch (10 หลักที่สแกน - Key)" : "1. Batch Barcode (10 Digits - Key)"}
                </span>
                <span className="font-mono text-base font-extrabold text-cyan-600 dark:text-cyan-400">
                  {selectedRecord.batch}
                </span>
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">2. Sales Document</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.salesDoc || "-"}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">3. Material No.</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{selectedRecord.materialNo || "-"}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "4. หนา Certificated." : "4. Cert. Thickness"}</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{formatDimension2Decimals(selectedRecord.certThickness)}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">5. Storage Location</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.storageLocation || "-"}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "6. ความหนาเป้าหมาย" : "6. Target Thickness"}</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{formatDimension2Decimals(selectedRecord.targetThickness)}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "7. กว้าง" : "7. Width"}</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{formatDimension2Decimals(selectedRecord.width)}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">8. Unrestricted (น้ำหนัก)</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                    {sanitizeWeightKg(selectedRecord.weightKg, selectedRecord.unrestricted).toLocaleString()} kg
                  </span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "9. ชั้นคุณภาพ" : "9. Quality Class"}</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.qualityClass || "-"}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">10. Grade</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.grade}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "11. ผู้ผลิต" : "11. Manufacturer"}</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.manufacturer}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "12. รับจากเครื่อง (หน้างาน)" : "12. Machine"}</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{selectedRecord.machine}</span>
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">13. Location (หน้างาน)</span>
                <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{selectedRecord.location}</span>
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "Location เดิม (ก่อนย้าย Layout)" : "Previous Location"}</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  {getPreviousLocationForRecord(selectedRecord)}
                </span>
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f]">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "14. หมายเลขคอยล์" : "14. Coil No."}</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.coilNo || "-"}</span>
                )}
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f] sm:col-span-2">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">
                  {isThai ? "ผู้สแกน / ผู้ทำรายการ" : "Scanned By / Operator"}
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                  <User size={13} className="text-[#087eaf] dark:text-[#38bdf8]" />
                  <span>{selectedRecord.scannedBy || "-"}</span>
                </span>
              </div>

              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f] sm:col-span-2">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">{isThai ? "รายละเอียดสินค้า (Description)" : "Description"}</span>
                {selectedRecord.hasSapData === false ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">รอข้อมูล SAP</span>
                ) : (
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.description}</span>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t flex justify-between items-center gap-2 bg-[#f5f8fa] dark:bg-[#0d1b33] border-[#d9e2e8] dark:border-[#1e3a5f]">
              <button
                type="button"
                onClick={() => handleDeleteRecord(selectedRecord.id, selectedRecord.batch)}
                className={FIORI_BTN_DANGER_GHOST}
              >
                <Trash2 size={14} />
                <span>{isThai ? "ลบรายการนี้" : "Delete Record"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className={FIORI_BTN_PRIMARY}
              >
                {isThai ? "ปิดหน้าต่าง" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Officer Import Pick List Modal (SAP Fiori) */}
      {isImportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in"
          onMouseDown={() => setIsImportModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 border-b flex items-center justify-between bg-[#f5f7fa] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                  <Upload size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isThai ? "นำเข้าข้อมูลใบเบิก (Officer Pick List Import)" : "Officer Pick List Import"}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isThai
                      ? "คัดลอกตารางใบเบิกจาก SAP (CO03 กด F6) แล้วนำมาวางในช่องด้านล่าง"
                      : "Paste tab-delimited table text from Excel or SAP into the form below."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className={FIORI_BTN_ICON_SECONDARY}
                aria-label={isThai ? "ปิด" : "Close"}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSaveImportedPickList} className="p-5 space-y-4 overflow-y-auto flex-1">
              {importError && (
                <div className="p-3 rounded-[4px] bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={16} className="flex-shrink-0" />
                  <span>{importError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isThai ? "ใส่เลขที่ใบสั่งเบิก:" : "Order No.:"}
                  </label>
                  <input
                    type="text"
                    value={importOrderNo}
                    onChange={(e) => {
                      setImportOrderNo(e.target.value);
                      if (importError) setImportError(null);
                    }}
                    className={`w-full px-3 font-mono font-semibold ${FIORI_CONTROL_INPUT}`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isThai ? `เครื่องจักรเป้าหมาย (${outboundMachines.length} เครื่อง):` : "Target Machine:"}
                  </label>
                  <select
                    value={importMachineId}
                    onChange={(e) => setImportMachineId(e.target.value)}
                    className={`w-full px-3 font-mono font-semibold ${FIORI_CONTROL_INPUT}`}
                  >
                    {outboundMachines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id} ({m.categoryTh})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                  <span>{isThai ? "วางข้อความตาราง (Paste Table / TSV Text):" : "Paste Table Text:"}</span>
                  <span className="text-[11px] text-[#075985] dark:text-[#38bdf8] font-normal">
                    {isThai ? "* ประกอบด้วย BOM item, Material, Description, Qty, Unit, Batch..." : "* Tab-delimited TSV supported"}
                  </span>
                </label>
                <textarea
                  rows={6}
                  value={rawTableText}
                  onChange={(e) => setRawTableText(e.target.value)}
                  placeholder={`BOM item\tMaterial\tMaterial Description\tRequirement quantity\tBase Unit of Measure\tItem Category\tOperation\tSequence\tPlant\tStorage Location\tBatch\n0010\t3RMRPTS0-1005025\tวัตถุดิบแป๊บแบน100 X 50 X 2.50MM X FILM\t4081\tKG\tL\t0010\t0\t1200\t2E09\tRP00320002`}
                  className="w-full p-3 font-mono text-xs rounded-[4px] bg-white dark:bg-[#041029] border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#087eaf]"
                />
              </div>

              {/* Preview of Parsed Rows */}
              {rawTableText.trim().length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                    <span>{isThai ? "ตัวอย่างข้อมูลที่ถอดรหัสได้ (Preview Parsed Items):" : "Parsed Preview:"}</span>
                    <span className="font-mono text-[#075985] dark:text-[#38bdf8]">
                      {parseRawTableText(rawTableText).length} {isThai ? "รายการ Batch" : "items"}
                    </span>
                  </div>

                  <div className="max-h-36 overflow-y-auto border rounded-[4px] p-2 bg-[#f5f7fa] dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f]">
                    {parseRawTableText(rawTableText).length > 0 ? (
                      <div className="space-y-1">
                        {parseRawTableText(rawTableText).map((item, idx) => (
                          <div
                            key={idx}
                            className="text-[11px] font-mono flex items-center justify-between py-1 px-2 rounded-[3px] bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f]"
                          >
                            <span className="text-slate-400 min-w-[24px]">#{idx + 1}</span>
                            <span className="font-bold text-[#075985] dark:text-[#38bdf8] min-w-[120px]">{item.material}</span>
                            <span className="truncate max-w-[180px] text-slate-600 dark:text-slate-300">{item.description}</span>
                            <span className="font-bold text-slate-800 dark:text-slate-200">{item.reqQty.toLocaleString()} {item.unit}</span>
                            <span className="font-extrabold text-[#b45309] dark:text-amber-400">{item.batch}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-4 text-xs text-rose-500 font-semibold">
                        {isThai ? "ไม่พบรูปแบบ Batch ในข้อความที่วาง" : "No batch barcodes detected in pasted text."}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Footer Buttons */}
              <div className="pt-3 border-t border-slate-200 dark:border-[#1e3a5f] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className={FIORI_BTN_SECONDARY}
                >
                  {isThai ? "ยกเลิก" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={!importOrderNo.trim() || parseRawTableText(rawTableText).length === 0}
                  className={FIORI_BTN_PRIMARY}
                >
                  <Save size={15} />
                  <span>{isThai ? "บันทึกใบเบิกลงระบบ" : "Save Pick List"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Emergency Pre-Staging Modal (SAP Fiori) */}
      {isEmergencyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in"
          onMouseDown={() => setIsEmergencyModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-[4px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-3.5 sm:p-4 border-b flex items-center justify-between bg-[#f5f7fa] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div className="p-2 rounded-[4px] bg-[#b91c1c] text-white flex-shrink-0">
                  <Zap size={18} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                      {isThai ? "เบิกฉุกเฉินเหล็กสลิตไปรอหน้าเครื่อง (TEMP Staging)" : "Emergency Steel Staging to Machine"}
                    </h3>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                      ฉุกเฉิน / ไม่มีใบสั่ง
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {isThai
                      ? "สแกนย้ายเหล็กสลิตไปรอหน้าเครื่องจักร ระบบจะตัดออกจากคลังทันที และผูกกับใบเบิกจริงให้อัตโนมัติเมื่อนำเข้าภายหลัง"
                      : "Staging steel slit coils to machine rack before real order is released. Auto-links upon import."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEmergencyModalOpen(false);
                  setIsEmergencyCameraActive(false);
                }}
                className={FIORI_BTN_ICON_SECONDARY}
                aria-label={isThai ? "ปิด" : "Close"}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-slate-900 dark:text-slate-100">
              {/* 1. Barcode Scanner Input Form (Moved to TOP for instant scanning) */}
              <form onSubmit={handleEmergencyBarcodeSubmit} className="space-y-2 p-3 rounded-[4px] bg-rose-50/40 dark:bg-rose-950/20 border border-rose-300 dark:border-rose-500/60">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                    {isThai ? "สแกนหรือกรอกรหัสบาร์โค้ด Batch (10 หลัก):" : "Scan Batch Barcode (10 chars):"} <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (!emergencyMachineId) {
                        showWarningAlert(
                          isThai ? "กรุณาเลือกเครื่องจักรเป้าหมาย" : "Select Target Machine",
                          isThai ? "กรุณาเลือกเครื่องจักรเป้าหมายก่อนเปิดกล้องสแกน" : "Please select target machine first."
                        );
                        return;
                      }
                      setIsEmergencyCameraActive((prev) => !prev);
                    }}
                    className={isEmergencyCameraActive ? FIORI_BTN_COMPACT_DANGER : FIORI_BTN_COMPACT_SECONDARY}
                    title={isThai ? (isEmergencyCameraActive ? "ปิดกล้อง" : "สแกนด้วยกล้อง") : (isEmergencyCameraActive ? "Close Camera" : "Camera Scan")}
                    aria-label={isThai ? "สแกนด้วยกล้อง" : "Camera Scan"}
                  >
                    <Camera size={14} />
                    <span>{isEmergencyCameraActive ? (isThai ? "ปิดกล้อง" : "Close") : (isThai ? "กล้อง" : "Camera")}</span>
                  </button>
                </div>

                {/* Camera Scanner View if active */}
                {isEmergencyCameraActive && (
                  <div className="my-2 rounded-[4px] overflow-hidden border border-rose-500 bg-black">
                    <CameraBarcodeScanner
                      onScan={(scannedCode: string) => {
                        processEmergencyBatchCode(scannedCode);
                        // Continuous scanning mode: Keep camera active for sequential scans
                      }}
                      onClose={() => {
                        setIsEmergencyCameraActive(false);
                        setTimeout(() => emergencyBarcodeRef.current?.focus(), 100);
                      }}
                    />
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      ref={emergencyBarcodeRef}
                      type="text"
                      value={emergencyBarcodeInput}
                      onChange={(e) => setEmergencyBarcodeInput(e.target.value)}
                      placeholder={
                        !emergencyMachineId
                          ? (isThai ? "-- เลือกเครื่องจักรเป้าหมายก่อนสแกน --" : "-- Select machine first --")
                          : (isThai ? "ยิงบาร์โค้ด Batch 10 หลัก..." : "Scan 10-char batch barcode...")
                      }
                      className={`w-full pl-3 pr-9 font-mono font-semibold ${FIORI_CONTROL_INPUT}`}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!emergencyMachineId) {
                          showWarningAlert(
                            isThai ? "กรุณาเลือกเครื่องจักรเป้าหมาย" : "Select Target Machine",
                            isThai ? "กรุณาเลือกเครื่องจักรเป้าหมายก่อนเปิดกล้องสแกน" : "Please select target machine first."
                          );
                          return;
                        }
                        setIsEmergencyCameraActive((prev) => !prev);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#087eaf] p-1 rounded-[3px] transition-colors cursor-pointer"
                      title={isThai ? "สแกนด้วยกล้อง" : "Camera Scan"}
                      aria-label="Camera Scan"
                    >
                      <Camera size={15} />
                    </button>
                  </div>
                  <button
                    type="submit"
                    className={`${FIORI_BTN_DANGER} min-h-[36px]`}
                    title={isThai ? "เพิ่มรายการ" : "Add Batch"}
                    aria-label={isThai ? "เพิ่มรายการ" : "Add Batch"}
                  >
                    <Plus size={15} />
                    <span>{isThai ? "เพิ่ม" : "Add"}</span>
                  </button>
                </div>
              </form>

              {/* 2. Machine & Temp Order Settings Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0c1930] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 truncate">
                    {isThai ? "เลือกเครื่องจักรเป้าหมาย:" : "Target Machine:"} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={emergencyMachineId}
                    onChange={(e) => {
                      const newM = e.target.value;
                      setEmergencyMachineId(newM);
                      if (newM) {
                        const dateStr = formatLocalYMD().replace(/-/g, "");
                        const rand4 = Math.floor(1000 + Math.random() * 9000);
                        setEmergencyTempOrderNo(`TEMP-${newM}-${dateStr}-${rand4}`);
                        setTimeout(() => emergencyBarcodeRef.current?.focus(), 100);
                      } else {
                        setEmergencyTempOrderNo("");
                      }
                    }}
                    className={`w-full max-w-full px-3 font-semibold truncate cursor-pointer ${FIORI_CONTROL_INPUT} ${
                      !emergencyMachineId ? "!border-amber-500" : ""
                    }`}
                  >
                    <option value="">{isThai ? "-- กรุณาเลือกเครื่องจักรเป้าหมาย --" : "-- Select Target Machine --"}</option>
                    {outboundMachines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name || `เครื่องจักร ${m.id}`} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 truncate">
                    {isThai ? "เลขที่อ้างอิงชั่วคราว (TEMP Order No):" : "Temp Reference No:"}
                  </label>
                  <input
                    type="text"
                    value={emergencyTempOrderNo}
                    onChange={(e) => setEmergencyTempOrderNo(e.target.value.toUpperCase())}
                    placeholder="TEMP-TM01-YYYYMMDD-XXXX"
                    className={`w-full max-w-full px-3 font-mono font-bold text-rose-600 dark:text-rose-400 truncate ${FIORI_CONTROL_INPUT}`}
                  />
                </div>
              </div>

              {/* 3. Scanned Batches Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {isThai ? "รายการเหล็กสลิตที่จะย้ายไปรอหน้าเครื่อง" : "Batches to Staging Rack"} ({emergencyScannedBatches.length} {isThai ? "แถบ" : "coils"})
                  </span>
                  {emergencyScannedBatches.length > 0 && (
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-400 font-mono">
                      {emergencyScannedBatches.reduce((sum, b) => sum + b.weightKg, 0).toLocaleString()} kg ({(emergencyScannedBatches.reduce((sum, b) => sum + b.weightKg, 0) / 1000).toFixed(2)} ตัน)
                    </span>
                  )}
                </div>

                <div className="max-h-56 overflow-y-auto border rounded-[4px] bg-[#f5f7fa] dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f]">
                  {emergencyScannedBatches.length > 0 ? (
                    <table className="w-full text-[11px] text-left border-collapse">
                      <thead className="bg-slate-200/70 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 sticky top-0 font-bold">
                        <tr>
                          <th className="py-2 px-2.5 text-center w-10">#</th>
                          <th className="py-2 px-2.5">Batch Barcode</th>
                          <th className="py-2 px-2.5">สเปก / ขนาด</th>
                          <th className="py-2 px-2.5">ตำแหน่งเดิมในคลัง</th>
                          <th className="py-2 px-2.5 text-right">น้ำหนัก (kg)</th>
                          <th className="py-2 px-2.5 text-center w-12">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                        {emergencyScannedBatches.map((item, idx) => (
                          <tr key={item.id} className="hover:bg-white/80 dark:hover:bg-[#111e38] transition-colors">
                            <td className="py-1.5 px-2.5 text-center text-slate-400">{idx + 1}</td>
                            <td className="py-1.5 px-2.5 font-black text-rose-600 dark:text-rose-400">{item.batch}</td>
                            <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 font-sans truncate max-w-[150px]">
                              {item.certThickness && item.certThickness !== "-" ? `${item.certThickness} x ${item.width} mm` : item.description}
                              {item.grade && item.grade !== "-" ? ` (${item.grade})` : ""}
                            </td>
                            <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-400 font-sans">{item.sourceLoc}</td>
                            <td className="py-1.5 px-2.5 text-right font-bold text-slate-900 dark:text-slate-100">{item.weightKg.toLocaleString()}</td>
                            <td className="py-1.5 px-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveEmergencyBatch(item.id)}
                                className={`${FIORI_BTN_ICON_DANGER} !h-[28px] !w-[28px]`}
                                title="ลบรายการนี้"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500 space-y-1">
                      <Barcode size={24} className="mx-auto opacity-40 mb-1" />
                      <p className="font-semibold">{isThai ? "ยังไม่มีรายการสแกน" : "No batches scanned"}</p>
                      <p className="text-[10px]">{isThai ? "กรุณาสแกนหรือกรอกรหัส Batch 10 หลักในช่องด้านบน" : "Scan or enter 10-char batch code above"}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 sm:p-4 border-t border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f5f7fa] dark:bg-[#0d1b33] flex items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {emergencyScannedBatches.length > 0 && (
                  <span>
                    {isThai ? "รวมทั้งหมด" : "Total"}: <strong className="text-slate-900 dark:text-slate-100">{emergencyScannedBatches.length}</strong> {isThai ? "รายการ" : "items"} |{" "}
                    <strong className="text-rose-600 dark:text-rose-400">{emergencyScannedBatches.reduce((sum, b) => sum + b.weightKg, 0).toLocaleString()} kg</strong>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEmergencyModalOpen(false);
                    setIsEmergencyCameraActive(false);
                  }}
                  className={FIORI_BTN_SECONDARY}
                >
                  {isThai ? "ยกเลิก" : "Cancel"}
                </button>
                <button
                  type="button"
                  disabled={emergencyScannedBatches.length === 0}
                  onClick={handleConfirmEmergencyStaging}
                  className={FIORI_BTN_DANGER}
                >
                  <Zap size={14} className="text-yellow-300" />
                  <span>{isThai ? "ยืนยันย้ายไปรอหน้าเครื่อง (TEMP)" : "Confirm Emergency Staging"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Outbound Barcode Scanner Modal - SAP Fiori */}
      {isOutboundScannerOpen && activePickListOrder && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center p-0 pt-0 sm:px-4 sm:pt-0 bg-slate-950/75 backdrop-blur-sm animate-fade-in"
          onMouseDown={() => void handleFinishOutboundScan(false)}
        >
          <div
            className="w-full max-w-xl max-h-[95vh] flex flex-col mt-0 rounded-b-[4px] rounded-t-none border-t-0 border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-3 border-b flex items-center justify-between bg-[#f5f7fa] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/50 text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                  <Barcode size={16} />
                </div>
                <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {isThai ? "สแกนบาร์โค้ด" : "Barcode Scanner"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleFinishOutboundScan(false)}
                className={FIORI_BTN_ICON_SECONDARY}
                aria-label={isThai ? "ปิด" : "Close"}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-3 overflow-y-auto">
              {/* 1. Barcode Input Form (At Very Top) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (outboundBarcodeInput.trim()) {
                    processOutboundBarcodeScan(outboundBarcodeInput);
                  }
                }}
                className="space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isThai ? "ยิงบาร์โค้ด Batch" : "Scan Batch Barcode"}
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsOutboundCameraActive((prev) => !prev)}
                    className={isOutboundCameraActive ? FIORI_BTN_COMPACT_DANGER : FIORI_BTN_COMPACT_SECONDARY}
                  >
                    <Camera size={13} />
                    <span>{isOutboundCameraActive ? (isThai ? "ปิดกล้อง" : "Close Cam") : (isThai ? "เปิดกล้องสแกน" : "Camera Scan")}</span>
                  </button>
                </div>

                {isOutboundCameraActive && (
                  <div className="mb-2">
                    <CameraBarcodeScanner
                      isThai={isThai}
                      placeholderText={isThai ? "เล็งกล้องไปที่บาร์โค้ด Batch" : "Point camera at Batch barcode"}
                      onScan={(decoded) => {
                        const cleaned = cleanBarcode(decoded);
                        if (cleaned) {
                          processOutboundBarcodeScan(cleaned);
                        }
                      }}
                      onClose={() => setIsOutboundCameraActive(false)}
                    />
                  </div>
                )}

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      ref={outboundScannerInputRef}
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      value={outboundBarcodeInput}
                      onChange={(e) => {
                        const val = cleanBarcode(e.target.value);
                        setOutboundBarcodeInput(val);
                        if (val.length === 10) {
                          processOutboundBarcodeScan(val);
                        }
                      }}
                      placeholder={isThai ? "พร้อมรับการยิงบาร์โค้ด Batch..." : "Ready for batch scan..."}
                      className="w-full h-[40px] pl-3.5 pr-11 !text-[15px] font-mono font-bold tracking-wider rounded-[4px] bg-white dark:bg-[#041029] border-2 border-[#087eaf] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[#087eaf] dark:text-[#38bdf8]">
                      <Barcode size={18} />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className={`${FIORI_BTN_PRIMARY} min-h-[40px]`}
                  >
                    <Barcode size={15} />
                    <span>{isThai ? "สแกน" : "Scan"}</span>
                  </button>
                </div>
              </form>

              {/* Order Verification Progress */}
              <div className="p-2.5 rounded-[4px] bg-[#f5f7fa] dark:bg-[#0c1930] border border-[#b9c9d2] dark:border-[#1e3a5f] flex items-center justify-between text-xs font-mono">
                <span className="text-slate-500 dark:text-slate-400">
                  {isThai ? "สถานะการสแกน:" : "Progress:"}
                </span>
                <span className="font-bold text-[#075985] dark:text-[#38bdf8] text-xs">
                  {activePickListOrder.items.filter((i) => i.status === "verified" || i.status === "scanned").length} / {activePickListOrder.items.length} {isThai ? "รายการที่สแกน" : "scanned"}
                </span>
              </div>

              {/* Status Banner */}
              {outboundScanStatus && (
                <div
                  className={`p-2.5 rounded-[4px] flex items-center justify-between text-xs font-semibold ${
                    outboundScanStatus.type === "success"
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300"
                      : outboundScanStatus.type === "info"
                      ? "bg-sky-50 dark:bg-blue-950/40 border border-[#b9c9d2] dark:border-blue-700 text-[#075985] dark:text-blue-300"
                      : "bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-300"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {outboundScanStatus.type === "success" ? (
                      <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    ) : outboundScanStatus.type === "info" ? (
                      <Info size={16} className="text-[#087eaf] dark:text-blue-400 flex-shrink-0" />
                    ) : (
                      <AlertTriangle size={16} className="text-rose-600 dark:text-rose-400 flex-shrink-0" />
                    )}
                    <span>{outboundScanStatus.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOutboundScanStatus(null)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* Item checklist preview - 2 columns only (Batch | สถานะ) */}
              <div className="border rounded-[4px] overflow-hidden bg-[#f5f7fa] dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f]">
                <div className="max-h-52 overflow-y-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-[#152646] text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-[#1e3a5f] sticky top-0 z-10">
                      <tr>
                        <th className="p-2 text-left font-mono font-bold">Batch</th>
                        <th className="p-2 text-center font-bold">สถานะ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#1e3a5f]">
                      {activePickListOrder.items.map((item) => {
                        const isVerified = item.status === "verified" || item.status === "scanned";
                        return (
                          <tr
                            key={item.id}
                            className={`transition-colors select-none ${
                              isVerified
                                ? "bg-emerald-50/80 dark:bg-emerald-950/40 text-slate-900 dark:text-slate-100"
                                : "bg-white dark:bg-[#111e38] text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            <td className="p-2 font-mono font-black text-[#075985] dark:text-[#38bdf8] text-xs">
                              {item.batch}
                            </td>
                            <td className="p-2 text-center">
                              {isVerified ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-bold bg-[#107e3e] text-white">
                                  <Check size={10} />
                                  <span>สแกนแล้ว</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                  <Barcode size={10} />
                                  <span>รอสแกน</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="pt-2 border-t border-slate-200 dark:border-[#1e3a5f] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleFinishOutboundScan(true)}
                  className={`w-full min-h-[38px] ${FIORI_BTN_PRIMARY}`}
                >
                  {isThai ? "เสร็จสิ้นการสแกน" : "Done Scanning"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Officer SAP Upload & Mapping Modal */}
      {isSapModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in"
          onMouseDown={() => {
            if (!isSapProcessing) setIsSapModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-3xl rounded-[6px] border bg-white dark:bg-[#111e38] border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col font-sans"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 border-b flex items-center justify-between bg-[#f5f8fa] dark:bg-[#0d1b33] border-[#d9e2e8] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-[4px] border transition-colors ${
                  isSapProcessing 
                    ? "bg-cyan-500/10 text-cyan-500 border-cyan-500/30" 
                    : "bg-[#edf7fb] dark:bg-[#0d2240] text-[#087eaf] dark:text-[#38bdf8] border-[#b9c9d2] dark:border-[#1e3a5f]"
                }`}>
                  <Database size={20} className={isSapProcessing ? "animate-pulse" : ""} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {isThai ? "อัปโหลดและจับคู่ข้อมูล SAP (SAP Master Data Upload)" : "Upload & Map SAP Master Data"}
                    </h3>
                    <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-extrabold bg-[#edf7fb] text-[#075985] dark:bg-[#0d2240] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                      Officer Only
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isSapProcessing
                      ? (isThai ? "ระบบกำลังประมวลผลโครงสร้างข้อมูลและจับคู่ฐานข้อมูล..." : "Processing records and matching layout database...")
                      : (isThai
                          ? "อัปโหลดไฟล์ TSV/Excel จาก SAP จาก คุณภาพม้วน"
                          : "Upload TSV/Excel from SAP")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSapProcessing}
                onClick={() => {
                  if (!isSapProcessing) setIsSapModalOpen(false);
                }}
                className={`${FIORI_BTN_ICON_SECONDARY} h-[32px] w-[32px]`}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            {isSapProcessing ? (
              /* Timed Delay Processing Animation View */
              <div className="p-8 flex flex-col items-center justify-center text-center space-y-6">
                {/* Animated Pulsing Sync Icon */}
                <div className="relative my-2">
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-blue-600/20 to-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-lg shadow-cyan-500/10">
                    <Database size={38} className="animate-pulse" />
                  </div>
                  <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-cyan-500 text-white flex items-center justify-center shadow-md animate-spin">
                    <RefreshCw size={14} />
                  </div>
                  <div className="absolute -inset-2 rounded-3xl bg-cyan-500/10 animate-ping opacity-30 pointer-events-none" />
                </div>

                {/* Animated Stage Header */}
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100 flex items-center justify-center gap-2">
                    <Loader2 size={18} className="animate-spin text-cyan-500" />
                    <span>
                      {sapProgress >= 100
                        ? (isThai ? "จับคู่และบันทึกข้อมูล SAP สำเร็จ!" : "SAP Mapping Completed!")
                        : (isThai ? "กำลังอัปโหลดและจับคู่ข้อมูล SAP..." : "Uploading & Mapping SAP Data...")}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md font-medium">
                    {sapCurrentStep === 1 && (isThai ? "ขั้นตอนที่ 1/4: กำลังตรวจสอบและอ่านโครงสร้างไฟล์ SAP Master Data..." : "Step 1/4: Validating file format and columns...")}
                    {sapCurrentStep === 2 && (isThai ? "ขั้นตอนที่ 2/4: กำลังแยกและจัดรูปแบบ 14 คอลัมน์ (Batch, กว้าง, หนา, Grade, ผู้ผลิต)..." : "Step 2/4: Structuring 14 SAP attributes...")}
                    {sapCurrentStep === 3 && (isThai ? "ขั้นตอนที่ 3/4: กำลังจับคู่รหัส Batch กับประวัติเคลื่อนไหวและแคร่วางหน้าเครื่อง..." : "Step 3/4: Cross-matching Batch barcodes with warehouse inventory...")}
                    {sapCurrentStep === 4 && (isThai ? "ขั้นตอนที่ 4/4: กำลังจัดเก็บฐานข้อมูลและอัปเดตประวัติการเคลื่อนไหว..." : "Step 4/4: Synchronizing local database and movement records...")}
                  </p>
                </div>

                {/* Live Progress Bar with Counter & Percentage */}
                <div className="w-full max-w-lg">
                  <div className="flex justify-between items-center text-xs font-semibold mb-2">
                    <span className="text-cyan-600 dark:text-cyan-400 flex items-center gap-1.5 font-mono">
                      <Database size={13} />
                      {isThai
                        ? `ประมวลผลแล้ว: ${sapProcessedCount.toLocaleString()} / ${sapTotalCount.toLocaleString()} รายการ`
                        : `Processed: ${sapProcessedCount.toLocaleString()} / ${sapTotalCount.toLocaleString()} items`}
                    </span>
                    <span className="text-slate-800 dark:text-slate-100 font-mono font-extrabold text-sm">
                      {sapProgress}%
                    </span>
                  </div>
                  <div className="w-full h-3.5 bg-slate-200 dark:bg-[#0c1930] rounded-full overflow-hidden p-0.5 border border-slate-300 dark:border-[#1e3a5f] shadow-inner">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-emerald-400 rounded-full transition-all duration-300 ease-out shadow-sm shadow-cyan-500/30"
                      style={{ width: `${sapProgress}%` }}
                    />
                  </div>
                </div>

                {/* Multi-step Progressive Checklist */}
                <div className="w-full max-w-lg space-y-2 text-left pt-2">
                  {[
                    { step: 1, textTh: "1. ตรวจสอบความถูกต้องและอ่านโครงสร้างไฟล์ SAP", textEn: "1. Validate and verify SAP file structure" },
                    { step: 2, textTh: "2. แปลงและแยกข้อมูล 14 คอลัมน์ (Batch, กว้าง, หนา, Grade, ผู้ผลิต)", textEn: "2. Parse 14 columns (Batch, Dimensions, Grade, Vendor)" },
                    { step: 3, textTh: "3. จับคู่รหัส Batch กับสต็อกคลังและแคร่จัดเก็บหน้าเครื่อง", textEn: "3. Cross-match Batch barcodes with inventory & staging racks" },
                    { step: 4, textTh: "4. บันทึก Master Data และอัปเดตประวัติการเคลื่อนไหว", textEn: "4. Commit Master Data and sync Movement History" },
                  ].map((s) => {
                    const isDone = sapCurrentStep > s.step || (sapCurrentStep === 4 && sapProgress >= 100);
                    const isCurrent = sapCurrentStep === s.step && sapProgress < 100;
                    return (
                      <div
                        key={s.step}
                        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs transition-all ${
                          isDone
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-medium"
                            : isCurrent
                            ? "bg-cyan-500/10 text-cyan-800 dark:text-cyan-200 border border-cyan-500/40 font-bold shadow-xs"
                            : "bg-slate-50 dark:bg-slate-900/40 text-slate-400 dark:text-slate-500 border border-transparent"
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0" />
                        ) : isCurrent ? (
                          <div className="w-4 h-4 rounded-full border-2 border-cyan-500 border-t-transparent animate-spin flex-shrink-0" />
                        ) : (
                          <div className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 flex-shrink-0" />
                        )}
                        <span className="truncate">{isThai ? s.textTh : s.textEn}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5 font-medium">
                  <Clock size={13} className="text-cyan-400 animate-pulse" />
                  <span>{isThai ? "กำลังหน่วงเวลาเพื่อตรวจสอบและผสานข้อมูลอย่างแม่นยำ..." : "Synchronizing records accurately, please wait..."}</span>
                </div>
              </div>
            ) : (
              /* Normal Upload & Input Form View */
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {/* Hidden File Input for Excel (.xlsx, .xls) and Text (.csv, .tsv, .txt) */}
                <input
                  type="file"
                  ref={sapFileInputRef}
                  accept=".xlsx,.xls,.tsv,.csv,.txt,.tab"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileUpload(file);
                    e.target.value = "";
                  }}
                />

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <FileSpreadsheet size={15} className="text-cyan-500" />
                      <span>{isThai ? "วางข้อมูลตาราง SAP (กดคลิกในช่องแล้วกด Ctrl + V ได้ทันที):" : "Paste SAP Data (Click & press Ctrl+V):"}</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => sapFileInputRef.current?.click()}
                        className={FIORI_BTN_PRIMARY}
                      >
                        <Upload size={14} />
                        <span>{isThai ? "เลือกไฟล์ SAP (Excel .xlsx / .xls หรือ CSV)" : "Choose File (Excel / CSV)"}</span>
                      </button>
                    </div>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        handleFileUpload(file);
                        return;
                      }
                      let droppedText = e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("text");
                      if (!droppedText && e.dataTransfer.getData("text/html")) {
                        const html = e.dataTransfer.getData("text/html");
                        const parser = new DOMParser();
                        const doc = parser.parseFromString(html, "text/html");
                        const rows = Array.from(doc.querySelectorAll("tr"));
                        if (rows.length > 0) {
                          droppedText = rows
                            .map((r) =>
                              Array.from(r.querySelectorAll("td, th"))
                                .map((c) => c.textContent?.trim() || "")
                                .join("\t")
                            )
                            .join("\n");
                        } else {
                          droppedText = doc.body.textContent || "";
                        }
                      }
                      if (droppedText && droppedText.trim()) {
                        handleProcessPastedText(droppedText);
                      }
                    }}
                    className="relative"
                  >
                    <textarea
                      ref={sapTextAreaRef}
                      rows={12}
                      value={sapRawText}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val && val.trim().length > 0) {
                          handleProcessPastedText(val);
                          e.target.value = "";
                        } else {
                          setSapRawText(val);
                        }
                      }}
                      onPaste={(e) => {
                        let pasted = e.clipboardData?.getData("text/plain") || e.clipboardData?.getData("text") || "";
                        if (!pasted && e.clipboardData?.getData("text/html")) {
                          const html = e.clipboardData.getData("text/html");
                          const parser = new DOMParser();
                          const doc = parser.parseFromString(html, "text/html");
                          const rows = Array.from(doc.querySelectorAll("tr"));
                          if (rows.length > 0) {
                            pasted = rows
                              .map((r) =>
                                Array.from(r.querySelectorAll("td, th"))
                                  .map((c) => c.textContent?.trim() || "")
                                  .join("\t")
                              )
                              .join("\n");
                          } else {
                            pasted = doc.body.textContent || "";
                          }
                        }
                        if (pasted && pasted.trim().length > 0) {
                          e.preventDefault();
                          handleProcessPastedText(pasted);
                        }
                      }}
                      placeholder={
                        isThai
                          ? "👉 คลิกในช่องนี้แล้วกด Ctrl + V เพื่อวางข้อมูล (รองรับ 2,600+ รายการ) หรือลากไฟล์ Excel / CSV มาวางได้ทันที\nระบบจะเริ่มตัวหน่วงเวลาประมวลผล 4 ขั้นตอนและบันทึกข้อมูลทันที..."
                          : "👉 Click here and press Ctrl + V to paste SAP data (supports 2,600+ items) or drag & drop Excel / CSV file..."
                      }
                      className="w-full p-3.5 font-mono text-xs rounded-[4px] bg-white dark:bg-[#041029] border border-[#087eaf] dark:border-[#38bdf8] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087eaf]/25"
                      spellCheck={false}
                      autoFocus
                    />
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1.5">
                    <Info size={13} className="text-cyan-500 flex-shrink-0" />
                    <span>
                      {isThai
                        ? "เคล็ดลับ: รองรับทั้งไฟล์ Excel (.xlsx, .xls) และ CSV ภาษาไทย (TIS-620/Windows-874/UTF-8) หรือกด Ctrl + V ได้ทันที"
                        : "Tip: Supports Excel (.xlsx, .xls) and Thai CSV (TIS-620/Windows-874/UTF-8) or press Ctrl + V directly."}
                    </span>
                  </p>
                </div>

                {/* Modal Footer */}
                <div className="pt-3 border-t border-[#e5edf2] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {sapMasterMap.size > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          Swal.fire({
                            title: isThai ? "ล้างข้อมูล SAP บน Cloud?" : "Clear Cloud SAP Data?",
                            text: isThai
                              ? `ต้องการลบข้อมูล SAP ที่มัดรวมไว้บน Cloud ทั้งหมด (${sapMasterMap.size.toLocaleString()} รายการ / ${sapChunkCount || Math.ceil(sapMasterMap.size / SAP_CHUNK_SIZE)} ก้อน) ใช่หรือไม่?`
                              : `Do you want to clear all ${sapMasterMap.size.toLocaleString()} SAP master records from Cloud?`,
                            icon: "warning",
                            showCancelButton: true,
                            confirmButtonColor: "#dc2626",
                            cancelButtonColor: "#64748b",
                            confirmButtonText: isThai ? "ยืนยันล้างข้อมูล SAP" : "Clear SAP Data",
                            cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
                          }).then((res) => {
                            if (res.isConfirmed) {
                              setSapMasterMap(new Map());
                              setSapChunkCount(0);
                              localStorage.removeItem(STORAGE_KEY_SAP_MASTER);
                              clearSapMasterChunksFromCloud().catch(console.error);
                              Swal.fire({
                                icon: "success",
                                title: isThai ? "ล้างข้อมูล SAP สำเร็จ" : "SAP Data Cleared",
                                timer: 1400,
                                showConfirmButton: false,
                              });
                            }
                          });
                        }}
                        className={FIORI_BTN_DANGER_GHOST}
                      >
                        <Trash2 size={14} />
                        <span>
                          {isThai
                            ? `ล้างข้อมูล SAP เดิม (${sapMasterMap.size.toLocaleString()} รายการ)`
                            : `Clear SAP (${sapMasterMap.size.toLocaleString()})`}
                        </span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setIsSapModalOpen(false)}
                      className={FIORI_BTN_SECONDARY}
                    >
                      {isThai ? "ยกเลิก" : "Cancel"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePerformSapMapping(false)}
                      disabled={!sapRawText.trim()}
                      className={FIORI_BTN_PRIMARY}
                    >
                      <Save size={15} />
                      <span>{isThai ? "บันทึกและจับคู่ข้อมูล SAP" : "Save & Map SAP Data"}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
