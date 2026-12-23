import React, { useState, useEffect, useMemo, useRef } from "react";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";
import {
  Disc,
  ArrowDownRight,
  ArrowUpRight,
  ArrowRightLeft,
  Cpu,
  Package,
  Search,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Plus,
  Upload,
  FileSpreadsheet,
  MapPin,
  RefreshCw,
  Camera,
  Barcode,
  Volume2,
  VolumeX,
  ClipboardList,
  Layers,
  Check,
  X,
  Sparkles,
  Scale,
  Factory,
  Database,
  Building2,
  Lock,
  Info,
  Loader2,
  Clock,
  Zap,
  Save,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ScanLine,
  Box,
  Minus,
  Keyboard,
  Truck,
  Send,
  Filter,
  Settings2,
  Pencil,
  Calendar,
} from "lucide-react";
import { CameraBarcodeScanner } from "./CameraBarcodeScanner";
import { CoilWarehouse3DView } from "./coil3d/CoilWarehouse3DView";
import { CoilInboundPlanView } from "./CoilInboundPlanView";
import {
  BUILDING_GROUPS,
  BuildingGroupId,
  DEFAULT_BASE_SLOTS_PER_ROW,
  MAX_BASE_SLOTS_PER_ROW,
  MAX_STACK_LEVEL,
  MIN_BASE_SLOTS_PER_ROW,
  STACK_LEVELS,
  StackLevel,
  clampBaseSlotsPerRow,
  getMaxCoilsPerRow,
  getRowLevelOccupancy,
  hasAssignedWarehouseLocation,
  parseCoilLocationTo3D,
  validateCoilPlacementLocation,
} from "./coil3d/coilWarehouseLayout";
import {
  PYRAMID_LEVELS_TOP_DOWN,
  buildRelocateLocationCode,
  computeRelocateOccupancyCounts,
  evaluateRelocatePickerRow,
  getBuildingGroupById,
  getRowsForBuildingGroup,
} from "../utils/coilRelocatePicker";
import {
  splitConditionTextByStorage,
  pairRowsByStorage,
  buildStorageDisplayLayout,
} from "../utils/coilConditionSplit";
import {
  getFloorOrderStatusTone,
  getStagingOrderStatusTone,
  getConfirmedBatchTextTone,
  getOrderHeaderToneClasses,
} from "../utils/coilOrderStatusStyle";
import { validateFloorBatchSelection } from "../utils/coilFloorValidation";
import { buildStagingExportSheetModel } from "../utils/coilStagingExport";
import { formatStagingBatchNoDisplay } from "../utils/coilStagingBatchDisplay";
import {
  filterRelocateCoils,
  findRelocateAutoSelectMatch,
  hasSelectedRelocateBatches,
  normalizeRelocateQuery,
} from "../utils/coilRelocateFilter";
import { cleanBarcode } from "../utils/barcodeUtils";
import { showToast } from "../utils/swalUtils";
import { loadProtectedDraft, saveProtectedDraft } from "../utils/draftStorage";
import { useLanguage } from "../contexts/LanguageContext";
import { useAuth } from "../contexts/AuthContext";
import {
  CoilModeTab,
  CoilStockRecord,
  CoilTransactionRecord,
  CoilStagingOrder,
  CoilStagingItem,
  CoilFloorCandidateBatch,
  CoilLayoutZone,
  CoilSapMasterItem,
  COIL_SAP_CHUNK_SIZE,
  DEFAULT_COIL_LAYOUT_ZONES,
  subscribeToCoilStock,
  subscribeToCoilTransactions,
  subscribeToCoilStaging,
  subscribeToCoilLayouts,
  subscribeToCoilMachines,
  subscribeToCoilSapChunks,
  subscribeToCoilInboundPlans,
  saveCoilInboundToCloud,
  batchSaveCoilInboundToCloud,
  saveCoilStagingOrderToCloud,
  batchSaveCoilStagingOrdersToCloud,
  deleteCoilStagingOrderFromCloud,
  issueCoilToMachineInCloud,
  relocateCoilsInCloud,
  saveCoilLayoutZoneToCloud,
  saveCoilMachinesToCloud,
  saveCoilInboundPlansToCloud,
  returnCoilToStockInCloud,
  deleteCoilStockFromCloud,
  clearAllCoilDataFromCloud,
  saveCoilSapChunksToCloud,
  clearCoilSapChunksFromCloud,
  importCoilSapStockToCloud,
  getCoilCloudRealtimeEnabled,
  setCoilCloudRealtimeEnabled,
  subscribeCoilCloudRealtimeMode,
  unsubscribeAllCoilFirestoreListeners,
  invalidateCoilMemoryCache,
  formatNowTimestamp,
} from "../services/coilDataService";
import { copyFirestoreCoilToD1ReadOnly } from "../services/d1CoilClient";
import { CoilInboundPlanItem } from "../utils/coilInboundPlan";
import {
  resolveCoilStockDisplayStatus,
  getCoilStockDisplayStatusLabel,
} from "../utils/coilStockStatus";
import {
  DEFAULT_COIL_MACHINES,
  addCoilMachineToList,
  removeCoilMachineFromList,
  renameCoilMachineInList,
  buildCoilMachineCategories,
} from "../utils/coilMachineManager";
import {
  buildPickListTableRow,
  buildOfficeConfirmedOrderPayload,
  computeNextPasteSequenceBase,
  getEffectiveFloorCandidateBatches,
  getPendingOfficeConfirmBatches,
  isOrderOfficeConfirmed,
  sortCoilStagingOrdersByPasteOrder,
  OfficeConfirmBatchSnapshot,
} from "../utils/coilPickListTable";

interface CoilManagementProps {
  activeMode?: CoilModeTab;
  onModeChange?: (mode: CoilModeTab) => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
  onStockSummaryChange?: (coils: CoilStockRecord[]) => void;
}

interface ParsedCoilPickListItem {
  orderNo?: string;
  machineId?: string;
  bomItem: string;
  material: string;
  materialDescription: string;
  requirementQty: number;
  unit: string;
  storageLocation: string;
  batch: string;
  // 16-column Excel Production Plan fields
  certThickness?: string;
  aiming?: string;
  width?: string;
  coilQty?: number;
  manufacturer?: string;
  autoSkin?: string;
  grade?: string;
  customer?: string;
  customerWeightKg?: number;
  remark?: string;
  whStatus?: string;
  isExcelPlan?: boolean;
}

function cleanExcelCell(val: unknown): string {
  return String(val ?? "")
    .replace(/\u00A0/g, " ")
    .replace(/^["']|["']$/g, "")
    .trim();
}

function parseExcelNumber(val: unknown): number {
  const cleaned = cleanExcelCell(val).replace(/,/g, "");
  if (!cleaned) return 0;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseRawCoilPickListText(text: string): ParsedCoilPickListItem[] {
  if (!text || !text.trim()) return [];
  const rawLines = text
    .split(/\r?\n/)
    .filter((l) => l.replace(/\u00A0/g, " ").trim().length > 0);
  if (rawLines.length === 0) return [];

  // 1. Detect 16-column Excel Production Plan pattern:
  //    ใบสั่งผลิต | เครื่องจักร | Material Code | Batch no. | หนา Cert. | Aiming | กว้าง | จำนวน | น้ำหนัก | ผู้ผลิต | Auto skin | Grade | Customer | น้ำหนัก | หมายเหตุ | WH
  let isExcelPlanFormat = false;
  let planColMap = {
    order: 0,
    machine: 1,
    material: 2,
    batch: 3,
    certThick: 4,
    aiming: 5,
    width: 6,
    qty: 7,
    weight: 8,
    mfg: 9,
    autoSkin: 10,
    grade: 11,
    customer: 12,
    customerWeight: 13,
    remark: 14,
    wh: 15,
  };

  for (const line of rawLines.slice(0, 5)) {
    const cols = line.split("\t").map(cleanExcelCell);
    const lowerLine = line.replace(/\u00A0/g, " ").toLowerCase();
    const hasPlanHeader =
      (lowerLine.includes("ใบสั่งผลิต") &&
        (lowerLine.includes("เครื่องจักร") ||
          lowerLine.includes("material code") ||
          lowerLine.includes("aiming") ||
          lowerLine.includes("หนา cert"))) ||
      (lowerLine.includes("material code") &&
        lowerLine.includes("aiming") &&
        lowerLine.includes("auto skin"));

    if (hasPlanHeader && cols.length >= 8) {
      isExcelPlanFormat = true;
      let firstWeightIdx = -1;
      let secondWeightIdx = -1;
      cols.forEach((col, idx) => {
        const h = col.toLowerCase().replace(/\s+/g, " ").trim();
        if (h.includes("ใบสั่งผลิต") || h === "order" || h === "order no") planColMap.order = idx;
        else if (h.includes("เครื่องจักร") || h === "machine" || h === "mc") planColMap.machine = idx;
        else if (h.includes("material code") || h === "material") planColMap.material = idx;
        else if (h.includes("batch")) planColMap.batch = idx;
        else if (h.includes("หนา") || h.includes("cert")) planColMap.certThick = idx;
        else if (h.includes("aiming") || h.includes("เป้าหมาย")) planColMap.aiming = idx;
        else if (h.includes("กว้าง") || h === "width") planColMap.width = idx;
        else if (h.includes("จำนวน") || h === "qty") planColMap.qty = idx;
        else if (h.includes("น้ำหนัก") || h === "weight") {
          if (firstWeightIdx === -1) firstWeightIdx = idx;
          else if (secondWeightIdx === -1) secondWeightIdx = idx;
        } else if (h.includes("ผู้ผลิต") || h === "mill" || h === "maker") planColMap.mfg = idx;
        else if (h.includes("auto skin") || h.includes("skin")) planColMap.autoSkin = idx;
        else if (h === "grade" || h.includes("เกรด")) planColMap.grade = idx;
        else if (h.includes("customer") || h.includes("ลูกค้า")) planColMap.customer = idx;
        else if (h.includes("หมายเหตุ") || h.includes("remark")) planColMap.remark = idx;
        else if (h === "wh" || h.includes("คลัง")) planColMap.wh = idx;
      });
      if (firstWeightIdx !== -1) planColMap.weight = firstWeightIdx;
      if (secondWeightIdx !== -1) planColMap.customerWeight = secondWeightIdx;
      break;
    }

    // Headerless detection: Col 0 = Order No (6-12 digits), Col 1 = Machine code (CL03, CL04, SM01...), >= 9 tab cols
    if (
      cols.length >= 9 &&
      /^\d{6,12}$/.test(cols[0]) &&
      /^[A-Z]{2,4}\d{1,2}$/i.test(cols[1])
    ) {
      isExcelPlanFormat = true;
      break;
    }
  }

  if (isExcelPlanFormat) {
    const planItems: ParsedCoilPickListItem[] = [];
    for (const line of rawLines) {
      const cols = line.split("\t").map(cleanExcelCell);
      if (cols.length < 4) continue;
      const lowerLine = line.replace(/\u00A0/g, " ").toLowerCase();
      if (
        lowerLine.includes("ใบสั่งผลิต") ||
        (lowerLine.includes("material code") && lowerLine.includes("batch"))
      ) {
        continue;
      }

      const orderNo = (cols[planColMap.order] || "").toUpperCase();
      const machineId = (cols[planColMap.machine] || "").toUpperCase();
      const material = (cols[planColMap.material] || "").toUpperCase();
      const batch = (cols[planColMap.batch] || "").toUpperCase();

      // Skip blank / summary rows without orderNo and material
      if (!orderNo && !material) continue;
      if (orderNo && !/^[A-Z0-9\-]{4,20}$/.test(orderNo)) continue;

      const certThickness = cols[planColMap.certThick] || "-";
      const aiming = cols[planColMap.aiming] || "";
      const rawWidth = cols[planColMap.width] || "-";
      const cleanWidth = rawWidth !== "-" ? rawWidth.replace(/,/g, "") : "-";
      const parsedQty = Math.round(parseExcelNumber(cols[planColMap.qty]));
      const coilQty = parsedQty > 0 ? parsedQty : 1;
      const requirementQty = parseExcelNumber(cols[planColMap.weight]);
      const manufacturer = (cols[planColMap.mfg] || "").toUpperCase();
      const autoSkin = (cols[planColMap.autoSkin] || "").toUpperCase();
      const grade = (cols[planColMap.grade] || "-").toUpperCase();
      const customer = cols[planColMap.customer] || "";
      const customerWeightKg = parseExcelNumber(cols[planColMap.customerWeight]);
      const remark = cols[planColMap.remark] || "";
      const whStatus = (cols[planColMap.wh] || "").toUpperCase();

      const specParts: string[] = [];
      if (grade && grade !== "-") specParts.push(grade);
      if (certThickness && certThickness !== "-") {
        const aimPart = aiming && aiming !== certThickness ? ` (Aim ${aiming})` : "";
        specParts.push(`${certThickness}${aimPart} x ${cleanWidth} mm`);
      } else if (cleanWidth && cleanWidth !== "-") {
        specParts.push(`W ${cleanWidth} mm`);
      }
      if (manufacturer) specParts.push(manufacturer);
      if (autoSkin) specParts.push(autoSkin);

      planItems.push({
        orderNo: orderNo || undefined,
        machineId: machineId || undefined,
        bomItem: String((planItems.length + 1) * 10).padStart(4, "0"),
        material: material || "-",
        materialDescription: specParts.join(" · ") || material || "-",
        requirementQty,
        unit: "KG",
        storageLocation: whStatus || "1101",
        batch,
        certThickness,
        aiming,
        width: cleanWidth,
        coilQty,
        manufacturer,
        autoSkin,
        grade,
        customer,
        customerWeightKg,
        remark,
        whStatus,
        isExcelPlan: true,
      });
    }
    return planItems;
  }

  // 2. Fallback: Legacy SAP Pick List parser (Order | Item | Material | Description | Req Qty | Unit | Batch | SLoc)
  const items: ParsedCoilPickListItem[] = [];
  const seenOrderBatch = new Set<string>();

  for (const line of rawLines) {
    const lower = line.toLowerCase();
    if (
      lower.includes("sales document") ||
      lower.includes("material description") ||
      lower.includes("requirement quantity") ||
      lower.includes("หนา certificated") ||
      (lower.includes("storage location") && lower.includes("batch")) ||
      lower.startsWith("bom item") ||
      (lower.startsWith("order") && lower.includes("batch"))
    ) {
      continue;
    }

    let cols = line.split("\t").map(cleanExcelCell);
    if (cols.length < 2) {
      cols = line.trim().split(/[\s,;]+/).map(cleanExcelCell);
    }
    if (cols.length === 0) continue;

    // Detect if col[0] is a 7-12 digit SAP Order number when there are multiple columns
    let rowOrderNo: string | undefined = undefined;
    let startOffset = 0;
    if (
      cols.length >= 6 &&
      /^\d{7,12}$/.test(cols[0]) &&
      /^\d{2,4}$/.test(cols[1])
    ) {
      rowOrderNo = cols[0];
      startOffset = 1;
    }

    // 1. Find 10-character alphanumeric Batch code
    let B = -1;
    for (let i = startOffset; i < cols.length; i++) {
      const token = cols[i];
      if (/^[A-Za-z0-9]{10}$/.test(token) && !/^\d{10}$/.test(token)) {
        B = i;
        break;
      }
    }
    if (B === -1) {
      for (let i = startOffset; i < cols.length; i++) {
        const token = cols[i];
        if (/^[A-Za-z0-9]{10}$/.test(token)) {
          B = i;
          break;
        }
      }
    }

    if (B === -1) continue;

    const batch = cols[B].toUpperCase();
    const dedupeKey = `${rowOrderNo || "DEFAULT"}_${batch}`;
    if (!batch || seenOrderBatch.has(dedupeKey)) continue;
    seenOrderBatch.add(dedupeKey);

    let bomItem = String((items.length + 1) * 10).padStart(4, "0");
    let material = "-";
    let materialDescription = "-";
    let requirementQty = 0;
    let unit = "KG";
    let storageLocation = "1101";

    const workCols = startOffset > 0 ? cols.slice(startOffset) : cols;
    const workB = B - startOffset;

    if (workCols.length >= 11 && workB === 10) {
      bomItem = workCols[0] || bomItem;
      material = workCols[1] || "-";
      materialDescription = workCols[2] || "-";
      requirementQty = parseFloat((workCols[3] || "0").replace(/,/g, "")) || 0;
      unit = workCols[4] || "KG";
      storageLocation = workCols[9] || "1101";
    } else if (workCols.length >= 7 && workB >= 4) {
      bomItem = /^\d{2,4}$/.test(workCols[0]) ? workCols[0] : bomItem;
      material = workCols[1] || "-";
      materialDescription = workCols[2] || "-";
      requirementQty = parseFloat((workCols[3] || "0").replace(/,/g, "")) || 0;
      unit = workCols[4] && /^[A-Za-z]{1,4}$/.test(workCols[4]) ? workCols[4].toUpperCase() : "KG";
      storageLocation =
        workCols.find(
          (c, idx) => idx !== workB && (/^[0-9][A-Z0-9]{3}$/i.test(c) || /^2E/i.test(c))
        ) || "1101";
    } else {
      material = workCols[0] !== batch ? workCols[0] : workCols[1] || "-";
      materialDescription = workCols.find((c) => c !== batch && c.length > 10) || "-";
      storageLocation =
        workCols.find((c) => /^[0-9][A-Z0-9]{2,4}$/i.test(c) || /^2E/i.test(c)) || "1101";
      for (let i = 0; i < workCols.length; i++) {
        if (i !== workB) {
          const num = parseFloat(workCols[i].replace(/,/g, ""));
          if (!isNaN(num) && num > 0 && num < 1000000) {
            requirementQty = num;
            break;
          }
        }
      }
    }

    items.push({
      orderNo: rowOrderNo,
      bomItem,
      material,
      materialDescription,
      requirementQty: isNaN(requirementQty) ? 0 : requirementQty,
      unit: unit || "KG",
      storageLocation: storageLocation || "1101",
      batch,
    });
  }

  return items;
}

// ============================================================================
// Stock-to-Production-Plan Batch Matching Engine
// Matches available Stock coils to Excel Production Plan rows using:
// Material Code, หนา Cert., Aiming, กว้าง, ผู้ผลิต, Auto skin, Grade
// (Rows that already specify Batch no. in the plan are locked to that Batch)
// ============================================================================
interface PlanBatchMatchCriteria {
  material?: string;
  certThickness?: string;
  aiming?: string;
  width?: string;
  manufacturer?: string;
  autoSkin?: string;
  grade?: string;
  plannedPerCoilWeightKg?: number;
}

interface StockBatchCandidate {
  coil: CoilStockRecord;
  score: number;
  exactMaterial: boolean;
  exactAiming: boolean;
  aimDiff: number | null;
  hasWarehouseLocation: boolean;
  autoSkinStatus: "exact" | "compatible" | "none";
}

function parseCoilSpecNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const cleaned = String(val)
    .replace(/\u00A0/g, " ")
    .replace(/,/g, "")
    .replace(/mm$/i, "")
    .trim();
  if (!cleaned || cleaned === "-") return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function extractCoilMaterialFamily(materialCode?: string): string {
  const clean = String(materialCode || "")
    .trim()
    .toUpperCase();
  if (!clean || clean === "-") return "";
  if (clean.startsWith("1HC")) return "1HC";
  if (clean.startsWith("4STL") || clean.startsWith("STL")) return "4STL";
  if (clean.startsWith("1CR")) return "1CR";
  if (clean.startsWith("1GI")) return "1GI";
  if (clean.startsWith("1GA")) return "1GA";
  if (clean.startsWith("1EG")) return "1EG";
  if (clean.startsWith("1HR")) return "1HR";
  const m = clean.match(/^(\d?[A-Z]{2,4})/);
  return m ? m[1] : clean.slice(0, 4);
}

function matchesCoilGradeSpec(planGrade?: string, stockGrade?: string): {
  matched: boolean;
  exact: boolean;
} {
  const p = String(planGrade || "")
    .trim()
    .toUpperCase();
  if (!p || p === "-") return { matched: true, exact: false };
  const s = String(stockGrade || "")
    .trim()
    .toUpperCase();
  if (!s || s === "-") return { matched: false, exact: false };

  const pCompact = p.replace(/[\s\-_]/g, "");
  const sCompact = s.replace(/[\s\-_]/g, "");
  if (p === s || pCompact === sCompact) return { matched: true, exact: true };

  const sTokens = s
    .split(/[\/,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (sTokens.some((t) => t === p || t.replace(/[\s\-_]/g, "") === pCompact)) {
    return { matched: true, exact: false };
  }
  if (sCompact.includes(pCompact) || pCompact.includes(sCompact)) {
    return { matched: true, exact: false };
  }
  return { matched: false, exact: false };
}

function findMatchingStockCoilsForPlanRow(
  criteria: PlanBatchMatchCriteria,
  stockPool: CoilStockRecord[],
  options?: { relaxed?: boolean }
): StockBatchCandidate[] {
  const relaxed = Boolean(options?.relaxed);
  const planMat = String(criteria.material || "")
    .trim()
    .toUpperCase();
  const planFamily = extractCoilMaterialFamily(planMat);
  const planCert = parseCoilSpecNumber(criteria.certThickness);
  const planAim = parseCoilSpecNumber(criteria.aiming);
  const planWidth = parseCoilSpecNumber(criteria.width);
  const planMfg = String(criteria.manufacturer || "")
    .trim()
    .toUpperCase();
  const planSkin = String(criteria.autoSkin || "")
    .trim()
    .toUpperCase();
  const planGrade = String(criteria.grade || "")
    .trim()
    .toUpperCase();
  const targetWeight =
    criteria.plannedPerCoilWeightKg && criteria.plannedPerCoilWeightKg > 0
      ? criteria.plannedPerCoilWeightKg
      : null;

  const candidates: StockBatchCandidate[] = [];

  for (const coil of stockPool) {
    if (coil.status !== "available") continue;
    const batchCode = String(coil.batch || "").trim().toUpperCase();
    if (!batchCode || batchCode === "-") continue;

    let score = 0;

    // 1. Material Code (Exact match or same steel family e.g. 1HC / 4STL)
    const stockMat = String(coil.materialNo || "")
      .trim()
      .toUpperCase();
    const stockFamily = extractCoilMaterialFamily(stockMat);
    let exactMaterial = false;
    if (planMat && planMat !== "-") {
      if (stockMat && stockMat === planMat) {
        exactMaterial = true;
        score += 45;
      } else if (stockFamily && planFamily && stockFamily === planFamily) {
        score += 18;
      } else if (!stockMat) {
        score += 0;
      } else if (!relaxed) {
        continue;
      } else {
        score -= 25;
      }
    }

    // 2. หนา Cert. (Cert Thickness)
    const stockCert =
      parseCoilSpecNumber(coil.certThickness) ?? parseCoilSpecNumber(coil.targetThickness);
    if (planCert !== null) {
      if (stockCert === null) {
        if (!relaxed) continue;
      } else {
        const certDiff = Math.abs(stockCert - planCert);
        const maxCertTol = relaxed ? 0.5 : 0.15;
        if (certDiff > maxCertTol) continue;
        if (certDiff <= 0.01) score += 32;
        else if (certDiff <= 0.05) score += 24;
        else score += 12;
      }
    }

    // 3. Aiming (Target Thickness)
    const stockTarget =
      parseCoilSpecNumber(coil.targetThickness) ?? parseCoilSpecNumber(coil.certThickness);
    let aimDiff: number | null = null;
    let exactAiming = false;
    if (planAim !== null && stockTarget !== null) {
      aimDiff = Number(Math.abs(stockTarget - planAim).toFixed(3));
      const strictAimTol = planAim >= 10 ? 0.35 : planAim >= 4 ? 0.25 : 0.15;
      const maxAimTol = relaxed ? 1.0 : strictAimTol;
      if (aimDiff > maxAimTol) continue;
      if (aimDiff <= 0.05) {
        exactAiming = true;
        score += 30;
      } else if (aimDiff <= 0.15) {
        score += 20;
      } else {
        score += 10;
      }
    }

    // 4. กว้าง (Width)
    const stockWidth = parseCoilSpecNumber(coil.width);
    if (planWidth !== null) {
      if (stockWidth === null) {
        if (!relaxed) continue;
      } else {
        const widthDiff = Math.abs(stockWidth - planWidth);
        const maxWidthTol = relaxed ? 30 : 5;
        if (widthDiff > maxWidthTol) continue;
        if (widthDiff <= 1) score += 28;
        else if (widthDiff <= 5) score += 16;
        else score += 5;
      }
    }

    // 5. ผู้ผลิต (Manufacturer)
    const stockMfg = String(coil.manufacturer || "")
      .trim()
      .toUpperCase();
    if (planMfg && planMfg !== "-") {
      if (stockMfg && stockMfg !== "-") {
        if (stockMfg === planMfg) {
          score += 24;
        } else if (!relaxed) {
          continue;
        } else {
          score -= 10;
        }
      } else if (!relaxed) {
        continue;
      }
    }

    // 6. Auto skin (Skinpass)
    let autoSkinStatus: "exact" | "compatible" | "none" = "none";
    if (planSkin && planSkin !== "-") {
      const skinHaystack = [
        coil.skinpass || "",
        coil.conditionText || "",
        coil.description || "",
        coil.usageType || "",
      ]
        .join(" ")
        .toUpperCase();
      const wantsAutoSkin = planSkin.includes("AUTO") || planSkin.includes("SKIN");
      const hasNonSkin = skinHaystack.includes("NONSK") || skinHaystack.includes("NO SKIN");
      const hasAutoSkin =
        skinHaystack.includes("AUTOSK") ||
        skinHaystack.includes("SKINPASS") ||
        skinHaystack.includes("SKIN");

      if (wantsAutoSkin) {
        if (hasNonSkin && !relaxed) continue;
        if (hasAutoSkin) {
          autoSkinStatus = "exact";
          score += 24;
        } else {
          autoSkinStatus = "compatible";
        }
      } else if (skinHaystack.includes(planSkin)) {
        autoSkinStatus = "exact";
        score += 24;
      } else {
        autoSkinStatus = "compatible";
      }
    }

    // 7. Grade
    if (planGrade && planGrade !== "-") {
      const gradeRes = matchesCoilGradeSpec(planGrade, coil.grade);
      if (!gradeRes.matched) {
        if (!relaxed) continue;
        score -= 15;
      } else {
        score += gradeRes.exact ? 28 : 20;
      }
    }

    // 8. Prefer coils already received into a real warehouse Location
    const hasWhLoc = hasAssignedWarehouseLocation(coil.location);
    if (hasWhLoc) score += 26;

    // 9. Mild preference for weight close to planned per-coil weight
    if (targetWeight && Number(coil.weightKg) > 0) {
      const wtDiffRatio = Math.abs(Number(coil.weightKg) - targetWeight) / targetWeight;
      if (wtDiffRatio <= 0.15) score += 8;
      else if (wtDiffRatio <= 0.3) score += 4;
    }

    candidates.push({
      coil,
      score,
      exactMaterial,
      exactAiming,
      aimDiff,
      hasWarehouseLocation: hasWhLoc,
      autoSkinStatus,
    });
  }

  return candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aAim = a.aimDiff ?? 99;
    const bAim = b.aimDiff ?? 99;
    if (aAim !== bAim) return aAim - bAim;
    if (targetWeight) {
      const aWtDiff = Math.abs((Number(a.coil.weightKg) || 0) - targetWeight);
      const bWtDiff = Math.abs((Number(b.coil.weightKg) || 0) - targetWeight);
      if (aWtDiff !== bWtDiff) return aWtDiff - bWtDiff;
    }
    return a.coil.batch.localeCompare(b.coil.batch);
  });
}

const COMMON_GRADES = ["SS400", "SPCC", "SGCC", "SAPH440", "SPHC", "STKR400"];
const COMMON_MANUFACTURERS = ["SSI", "GJ", "POSCO", "JFE", "NIPPON", "SYS", "CSC"];
const INBOUND_BUILDINGS = BUILDING_GROUPS.flatMap((g) => g.doors);
const INBOUND_QUICK_ROWS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
const WAREHOUSE_BASE_SLOTS_KEY = "tmt_wms_coil_base_slots_per_row_v1";

// ============================================================================
// SAP Data Decoders & Parsers for Coil Stock Upload (UTF-8 / Windows-874 / Excel)
// ============================================================================
function decodeCoilSapBuffer(buffer: ArrayBuffer): string {
  const uint8 = new Uint8Array(buffer);
  if (uint8.length >= 2 && uint8[0] === 0xff && uint8[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(uint8);
  }
  if (uint8.length >= 2 && uint8[0] === 0xfe && uint8[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(uint8);
  }
  if (uint8.length >= 3 && uint8[0] === 0xef && uint8[1] === 0xbb && uint8[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(uint8);
  }
  const utf8Text = new TextDecoder("utf-8").decode(uint8);
  const replacementCount = (utf8Text.match(/\uFFFD/g) || []).length;
  let thaiByteCount = 0;
  for (let i = 0; i < Math.min(uint8.length, 5000); i++) {
    if (uint8[i] >= 0xa1 && uint8[i] <= 0xfb) {
      thaiByteCount++;
    }
  }
  const hasUtf8Thai = /[\u0E00-\u0E7F]/.test(utf8Text);

  if (replacementCount > 0 || (thaiByteCount > 5 && !hasUtf8Thai)) {
    try {
      const thaiText = new TextDecoder("windows-874").decode(uint8);
      if (/[\u0E00-\u0E7F]/.test(thaiText)) return thaiText;
    } catch {
      try {
        const tisText = new TextDecoder("tis-620").decode(uint8);
        if (/[\u0E00-\u0E7F]/.test(tisText)) return tisText;
      } catch {
        // fallback to utf-8
      }
    }
  }
  return utf8Text;
}

function sanitizeCoilWeightKg(val: unknown, rawStr?: string): number {
  if (val === null || val === undefined) return 0;
  const str = String(rawStr !== undefined ? rawStr : val).trim();
  if (
    !str ||
    str === "-" ||
    str === "0" ||
    str === "0.00" ||
    /2e09/i.test(str) ||
    str.includes("2.00E+09") ||
    str.includes("2.00e+09") ||
    str === "2000000000" ||
    str === "2,000,000,000"
  ) {
    return 0;
  }
  const cleanStr = str.replace(/,/g, "").replace(/kg/gi, "").replace(/\s+/g, "").trim();
  const num = typeof val === "number" && !isNaN(val) ? val : parseFloat(cleanStr);
  if (isNaN(num) || num <= 0 || num >= 1000000) {
    return 0;
  }
  return num;
}

function formatSapThickness(val: unknown): string {
  if (val === null || val === undefined) return "-";
  const raw = String(val).replace(/,/g, "").replace(/\s*mm$/i, "").trim();
  if (!raw || raw === "-") return "-";
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num >= 200) return "-";
  return num.toFixed(2);
}

function formatSapWidth(val: unknown): string {
  if (val === null || val === undefined) return "-";
  const raw = String(val).replace(/,/g, "").replace(/\s*mm$/i, "").trim();
  if (!raw || raw === "-") return "-";
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num >= 10000) return "-";
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

function splitCsvLine(line: string, delimiter = ","): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

interface SapHeaderColumnMap {
  batch: number;
  materialNo?: number;
  description?: number;
  certThickness?: number;
  targetThickness?: number;
  width?: number;
  grade?: number;
  manufacturer?: number;
  skinpass?: number;
  storageLocation?: number;
  weightKg?: number;
  pieceWeightKg?: number;
  coilNo?: number;
  conditionText?: number;
  heatNo?: number;
  actualWeightKg?: number;
  usageType?: number;
}

function normalizeSapHeaderCell(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .toLowerCase()
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectSapHeaderColumnMap(cells: string[]): SapHeaderColumnMap | null {
  let batchIdx = -1;
  const map: Partial<SapHeaderColumnMap> = {};
  let matchedCount = 0;

  let weightMatchedExplicitUnrestr = false;

  for (let i = 0; i < cells.length; i++) {
    const h = normalizeSapHeaderCell(cells[i] || "");
    if (!h) continue;
    const compact = h.replace(/[\s()._\-:/]/g, "");

    if (
      batchIdx === -1 &&
      (h === "batch" ||
        h === "batch no." ||
        h === "batch no" ||
        h.includes("batch") ||
        compact.includes("batchno") ||
        h.includes("แบตช์") ||
        h.includes("รหัส batch"))
    ) {
      batchIdx = i;
      matchedCount++;
      continue;
    }

    // Check targetThickness BEFORE certThickness so "ความหนาเป้าหมาย" never maps to "ความหนา"
    if (
      map.targetThickness === undefined &&
      (h.includes("ความหนาเป้าหมาย") ||
        h.includes("หนาเป้าหมาย") ||
        (h.includes("เป้าหมาย") && (h.includes("หนา") || h.includes("thick"))) ||
        (h.includes("target") && h.includes("thick")))
    ) {
      map.targetThickness = i;
      matchedCount++;
      continue;
    }

    if (
      map.certThickness === undefined &&
      (h.includes("certificated") ||
        h.includes("ความหนา") ||
        h === "หนา" ||
        h.startsWith("หนา ") ||
        h.startsWith("หนา(") ||
        h.includes("thickness") ||
        h === "thick")
    ) {
      map.certThickness = i;
      matchedCount++;
      continue;
    }

    if (
      map.width === undefined &&
      (h === "กว้าง" ||
        h.includes("ความกว้าง") ||
        h.startsWith("กว้าง") ||
        h.includes("width"))
    ) {
      map.width = i;
      matchedCount++;
      continue;
    }

    if (
      map.grade === undefined &&
      (h === "grade" ||
        h.includes("grade") ||
        h.includes("เกรด"))
    ) {
      map.grade = i;
      matchedCount++;
      continue;
    }

    // Check actualWeightKg BEFORE pieceWeightKg and weightKg so "นน. ชั่งจริง" never maps elsewhere
    if (
      map.actualWeightKg === undefined &&
      (h.includes("ชั่งจริง") ||
        compact.includes("นนชั่งจริง") ||
        (h.includes("actual") && (h.includes("weight") || h.includes("wt"))))
    ) {
      map.actualWeightKg = i;
      matchedCount++;
      continue;
    }

    // Check pieceWeightKg ("น้ำหนักต่อชิ้น") BEFORE generic weightKg so it never steals "Unrestricted"
    if (
      map.pieceWeightKg === undefined &&
      (h.includes("น้ำหนักต่อชิ้น") ||
        h.includes("น้ำหนัก/ชิ้น") ||
        h.includes("ต่อชิ้น") ||
        compact.includes("นนต่อชิ้น") ||
        (h.includes("piece") && (h.includes("weight") || h.includes("wt"))) ||
        compact === "wtpc")
    ) {
      map.pieceWeightKg = i;
      matchedCount++;
      continue;
    }

    // Explicit Unrestricted column ALWAYS wins for weightKg
    if (h.includes("unrestr")) {
      if (map.weightKg === undefined) matchedCount++;
      map.weightKg = i;
      weightMatchedExplicitUnrestr = true;
      continue;
    }

    if (
      map.weightKg === undefined &&
      !weightMatchedExplicitUnrestr &&
      (h.includes("น้ำหนัก") ||
        h === "นน." ||
        h === "นน" ||
        h.includes("weight"))
    ) {
      map.weightKg = i;
      matchedCount++;
      continue;
    }

    if (
      map.usageType === undefined &&
      (h.includes("ประเภทการใช้งาน") ||
        h.includes("ประเภทใช้งาน") ||
        h.includes("การใช้งาน") ||
        h.includes("usage type") ||
        h === "usage")
    ) {
      map.usageType = i;
      matchedCount++;
      continue;
    }

    if (
      map.materialNo === undefined &&
      (h.includes("material") || compact.startsWith("matno") || h.includes("รหัสวัตถุดิบ"))
    ) {
      map.materialNo = i;
      matchedCount++;
      continue;
    }

    if (
      map.description === undefined &&
      (h.includes("discription") || h.includes("description") || h.includes("รายละเอียด"))
    ) {
      map.description = i;
      matchedCount++;
      continue;
    }

    if (
      map.manufacturer === undefined &&
      (h.includes("ผู้ผลิต") || h.includes("manufacturer") || h.includes("maker") || h.includes("mill"))
    ) {
      map.manufacturer = i;
      matchedCount++;
      continue;
    }

    if (map.skinpass === undefined && compact.includes("skinpass")) {
      map.skinpass = i;
      matchedCount++;
      continue;
    }

    if (
      map.storageLocation === undefined &&
      (h.includes("storage loc") || h === "sloc" || h.includes("storage location"))
    ) {
      map.storageLocation = i;
      matchedCount++;
      continue;
    }

    if (
      map.coilNo === undefined &&
      (h.includes("หมายเลขคอยล์") || h.includes("coil no") || h.includes("coil number") || h.includes("เลขคอยล์"))
    ) {
      map.coilNo = i;
      matchedCount++;
      continue;
    }

    if (
      map.conditionText === undefined &&
      (h.includes("สภาพสินค้า") || h.includes("text สภาพ") || h.includes("สภาพ") || h.includes("condition") || h.includes("หมายเหตุ"))
    ) {
      map.conditionText = i;
      matchedCount++;
      continue;
    }

    if (map.heatNo === undefined && (h.includes("heat no") || h === "heat")) {
      map.heatNo = i;
      matchedCount++;
      continue;
    }

    // Recognize scanned location header so header row detection stays strong without overwriting scanned locations
    if (h.includes("ตำแหน่งที่สแกน") || h.includes("ตำแหน่งจัดเก็บ") || h === "location") {
      matchedCount++;
      continue;
    }
  }

  // Require Batch column + at least 1 other recognized SAP column to confirm a genuine header row
  if (batchIdx !== -1 && matchedCount >= 2) {
    return { ...map, batch: batchIdx };
  }
  return null;
}

function normalizeSapStorageLocation(rawVal: string): string {
  const storageLocation = rawVal.trim() || "-";
  const sciMatch = storageLocation.match(/^(\d)(?:\.0+)?[eE]\+0?(\d)$/);
  if (sciMatch) {
    return `${sciMatch[1]}E0${sciMatch[2]}`;
  }
  const zeroMatch = storageLocation.match(/^([1-9])(0{5,9})$/);
  if (zeroMatch) {
    return `${zeroMatch[1]}E0${zeroMatch[2].length}`;
  }
  return storageLocation;
}

// Supports both:
// 1) Dynamic header-mapped SAP tables (e.g. "Batch No.", "น้ำหนัก (Unrestr.)", "นน. ชั่งจริง",
//    "ความหนา", "ความหนาเป้าหมาย", "กว้าง", "Grade", or full 15-column SAP headers in any order)
// 2) Legacy headerless 15-column SAP format ([0] Material No. .. [14] นน. ชั่งจริง)
function parseCoilSapRows(rawRows: unknown[][]): CoilSapMasterItem[] {
  if (!rawRows || rawRows.length === 0) return [];
  const items: CoilSapMasterItem[] = [];

  const cleanRows: string[][] = rawRows
    .filter((row) => Array.isArray(row) && row.length >= 2)
    .map((row) =>
      row.map((cell) =>
        cell !== null && cell !== undefined
          ? String(cell)
              .replace(/^\uFEFF/, "")
              .trim()
              .replace(/^["']|["']$/g, "")
          : ""
      )
    )
    .filter((cells) => cells.some((c) => c.length > 0));

  if (cleanRows.length === 0) return [];

  // Scan top rows for a recognized SAP header row (up to 60 non-empty rows, including 2-row merged headers)
  let headerRowIdx = -1;
  let headerMap: SapHeaderColumnMap | null = null;
  let headerColCount = 0;

  const scanLimit = Math.min(cleanRows.length, 60);
  for (let r = 0; r < scanLimit; r++) {
    const detected = detectSapHeaderColumnMap(cleanRows[r]);
    if (detected) {
      headerRowIdx = r;
      headerMap = detected;
      headerColCount = cleanRows[r].length;
      break;
    }
    // Check 2-row combined headers (common when Excel wraps/merges header cells across 2 rows)
    if (r + 1 < scanLimit) {
      const maxCols = Math.max(cleanRows[r].length, cleanRows[r + 1].length);
      const mergedRow = Array.from({ length: maxCols }, (_, ci) =>
        `${cleanRows[r][ci] || ""} ${cleanRows[r + 1][ci] || ""}`.trim()
      );
      const mergedDetected = detectSapHeaderColumnMap(mergedRow);
      if (mergedDetected) {
        headerRowIdx = r + 1;
        headerMap = mergedDetected;
        headerColCount = maxCols;
        break;
      }
    }
  }

  // Mode 1: Dynamic header-mapped parsing (handles 16-col new SAP format, 7-col custom SAP format & 15-col legacy SAP headers)
  if (headerMap && headerRowIdx !== -1) {
    for (let r = headerRowIdx + 1; r < cleanRows.length; r++) {
      let cells = [...cleanRows[r]];

      // Skip repeated header rows inside multi-page exports
      if (detectSapHeaderColumnMap(cells)) continue;

      // Repair unquoted CSV thousand-separator splits on numeric weight columns when extra cells appear
      if (cells.length > headerColCount) {
        const numericCandidates = [
          headerMap.pieceWeightKg,
          headerMap.actualWeightKg,
          headerMap.weightKg,
        ]
          .filter((idx): idx is number => idx !== undefined)
          .sort((a, b) => a - b);
        for (const numIdx of numericCandidates) {
          if (
            cells.length > headerColCount &&
            numIdx + 1 < cells.length &&
            /^\d{1,3}$/.test(cells[numIdx] || "") &&
            /^\d{3}(\.\d+)?$/.test(cells[numIdx + 1] || "")
          ) {
            cells = [
              ...cells.slice(0, numIdx),
              `${cells[numIdx]},${cells[numIdx + 1]}`,
              ...cells.slice(numIdx + 2),
            ];
          }
        }
      }

      const readCell = (idx?: number): string =>
        idx !== undefined && idx >= 0 && idx < cells.length ? (cells[idx] || "").trim() : "";

      const materialNo = readCell(headerMap.materialNo);
      const rawBatchCell = readCell(headerMap.batch).toUpperCase();
      if (!rawBatchCell || rawBatchCell === "-" || /[\u0E00-\u0E7F]/.test(rawBatchCell)) {
        continue;
      }
      if (materialNo && rawBatchCell === materialNo.toUpperCase()) {
        continue;
      }
      if (/^[0-9][A-Z]{2}\d{4,}-/.test(rawBatchCell)) {
        continue;
      }
      const rawBatchCode = rawBatchCell.replace(/[^A-Z0-9\-_]/g, "");
      if (
        !rawBatchCode ||
        rawBatchCode.length < 3 ||
        rawBatchCode.length > 20 ||
        rawBatchCode === "BATCH" ||
        rawBatchCode === "BATCHNO" ||
        rawBatchCode === "TOTAL" ||
        rawBatchCode === "SUM"
      ) {
        continue;
      }

      const description = readCell(headerMap.description);

      const rawCertThick = formatSapThickness(readCell(headerMap.certThickness));
      const rawTargetThick = formatSapThickness(readCell(headerMap.targetThickness));
      const certThickness = rawCertThick !== "-" ? rawCertThick : rawTargetThick;
      const targetThickness = rawTargetThick !== "-" ? rawTargetThick : certThickness;

      const width = formatSapWidth(readCell(headerMap.width));
      const rawGrade = readCell(headerMap.grade).toUpperCase();
      const grade = rawGrade || "-";

      const rawManufacturer = readCell(headerMap.manufacturer).toUpperCase();
      const manufacturer =
        rawManufacturer && rawManufacturer !== "AUTOSK" && rawManufacturer !== "NONSK"
          ? rawManufacturer
          : "-";

      const skinpass = readCell(headerMap.skinpass);
      const storageLocation =
        headerMap.storageLocation !== undefined
          ? normalizeSapStorageLocation(readCell(headerMap.storageLocation))
          : "-";

      const pieceWeightKg =
        headerMap.pieceWeightKg !== undefined
          ? sanitizeCoilWeightKg(readCell(headerMap.pieceWeightKg))
          : 0;
      const actualWeightKg =
        headerMap.actualWeightKg !== undefined
          ? sanitizeCoilWeightKg(readCell(headerMap.actualWeightKg))
          : 0;
      const rawUnrestrCell = readCell(headerMap.weightKg);
      const rawUnrestrWeight =
        headerMap.weightKg !== undefined
          ? sanitizeCoilWeightKg(rawUnrestrCell)
          : 0;
      const weightKg =
        headerMap.weightKg !== undefined
          ? rawUnrestrCell !== ""
            ? rawUnrestrWeight
            : pieceWeightKg > 0
            ? pieceWeightKg
            : actualWeightKg
          : pieceWeightKg > 0
          ? pieceWeightKg
          : actualWeightKg;

      const coilNo = readCell(headerMap.coilNo).toUpperCase() || "-";
      const conditionText =
        headerMap.conditionText !== undefined ? readCell(headerMap.conditionText) : undefined;
      const heatNo = readCell(headerMap.heatNo).toUpperCase();
      const usageType =
        headerMap.usageType !== undefined ? readCell(headerMap.usageType) : undefined;

      items.push({
        materialNo,
        description,
        batch: rawBatchCode,
        certThickness,
        targetThickness,
        width,
        grade,
        manufacturer,
        skinpass,
        storageLocation,
        weightKg,
        pieceWeightKg: pieceWeightKg > 0 ? pieceWeightKg : weightKg,
        unrestricted: `${weightKg.toLocaleString()} kg`,
        coilNo,
        conditionText,
        heatNo,
        actualWeightKg,
        usageType,
        salesDoc: "",
        qualityClass: "-",
      });
    }

    return items;
  }

  // Mode 2: Headerless SAP format
  // Supports BOTH:
  //   A) New 16-column SAP pattern:
  //      [0] Material No. | [1] Batch | [2] หนา Certificated. | [3] กว้าง | [4] น้ำหนักต่อชิ้น |
  //      [5] Text สภาพสินค้า | [6] Grade | [7] ผู้ผลิต | [8] HEAT NO. | [9] หมายเลขคอยล์ |
  //      [10] Storage Location | [11] Discription | [12] ความหนาเป้าหมาย | [13] นน. ชั่งจริง |
  //      [14] Unrestricted | [15] ประเภทการใช้งาน
  //   B) Legacy 15-column SAP pattern ([0] Material No. | [1] Discription | [2] Batch | ... | [14] นน. ชั่งจริง)
  for (let r = 0; r < cleanRows.length; r++) {
    let cells = [...cleanRows[r]];
    if (cells.length < 3) continue;

    // Strip leading empty column(s) before Material No. if present
    while (cells.length > 16 && cells[0] === "") {
      cells = cells.slice(1);
    }

    // Skip any header row that fell through to Mode 2
    const c0Lower = (cells[0] || "").toLowerCase();
    const c1Lower = (cells[1] || "").toLowerCase();
    const c2Lower = (cells[2] || "").toLowerCase();
    if (
      c0Lower.includes("material") ||
      c1Lower === "batch" ||
      c1Lower.includes("batch") ||
      c2Lower === "batch" ||
      c2Lower.includes("batch") ||
      c1Lower.includes("discription") ||
      c1Lower.includes("description") ||
      c2Lower.includes("certificated")
    ) {
      continue;
    }

    // Detect Pattern A (New 16-column SAP format: [1] = Batch, [2] = หนา Certificated., [3] = กว้าง)
    const rawCell1 = (cells[1] || "").trim().toUpperCase();
    const cleanCell1Batch = rawCell1.replace(/[^A-Z0-9]/g, "");
    const c1LooksLikeBatch =
      rawCell1.length >= 3 &&
      rawCell1.length <= 12 &&
      !rawCell1.includes("-") &&
      !rawCell1.includes(" ") &&
      !/[\u0E00-\u0E7F]/.test(rawCell1) &&
      cleanCell1Batch.length >= 3 &&
      cleanCell1Batch.length <= 12 &&
      cleanCell1Batch === rawCell1;
    const c2AsThick = formatSapThickness(cells[2]);
    const c3AsWidth = formatSapWidth(cells[3]);

    if (cells.length >= 14 && c1LooksLikeBatch && c2AsThick !== "-" && c3AsWidth !== "-") {
      const materialNo = (cells[0] || "").trim();
      const certThickness = c2AsThick;
      const width = c3AsWidth;
      const pieceWeightKg = sanitizeCoilWeightKg(cells[4]);
      const conditionText = (cells[5] || "").trim();
      const grade = (cells[6] || "").trim().toUpperCase() || "-";
      const rawMfg = (cells[7] || "").trim().toUpperCase();
      const manufacturer =
        rawMfg && rawMfg !== "AUTOSK" && rawMfg !== "NONSK" ? rawMfg : "-";
      const heatNo = (cells[8] || "").trim().toUpperCase();
      const coilNo = (cells[9] || "").trim().toUpperCase() || "-";
      const storageLocation = normalizeSapStorageLocation(cells[10] || "");
      const description = (cells[11] || "").trim();
      const rawTargetThick = formatSapThickness(cells[12]);
      const targetThickness = rawTargetThick !== "-" ? rawTargetThick : certThickness;
      const actualWeightKg = cells[13] !== undefined ? sanitizeCoilWeightKg(cells[13]) : 0;
      const rawUnrestrCell = (cells[14] || "").trim();
      const rawUnrestrWeight = rawUnrestrCell ? sanitizeCoilWeightKg(rawUnrestrCell) : 0;
      const weightKg =
        rawUnrestrCell !== ""
          ? rawUnrestrWeight
          : pieceWeightKg > 0
          ? pieceWeightKg
          : actualWeightKg;
      const usageType = (cells[15] || "").trim();

      items.push({
        materialNo,
        description,
        batch: cleanCell1Batch,
        certThickness,
        targetThickness,
        width,
        grade,
        manufacturer,
        skinpass: "",
        storageLocation,
        weightKg,
        pieceWeightKg: pieceWeightKg > 0 ? pieceWeightKg : weightKg,
        unrestricted: `${weightKg.toLocaleString()} kg`,
        coilNo,
        conditionText,
        heatNo,
        actualWeightKg,
        usageType,
        salesDoc: "",
        qualityClass: "-",
      });
      continue;
    }

    // Pattern B: Legacy headerless 15-column SAP format ([0] Material No. .. [14] นน. ชั่งจริง)
    while (cells.length > 15 && cells[0] === "") {
      cells = cells.slice(1);
    }

    // If leading column [0] is a scanned location (e.g. H7/6/3/1) shifting the 15 SAP columns right by 1, align to [0] = Material No.
    if (cells.length >= 16) {
      const c2Upper = (cells[2] || "").trim().toUpperCase();
      const c3Clean = (cells[3] || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      const c2LooksNonBatch =
        !c2Upper ||
        c2Upper.includes("-") ||
        c2Upper.includes(" ") ||
        /[\u0E00-\u0E7F]/.test(c2Upper);
      const c3LooksBatch =
        c3Clean.length >= 3 &&
        c3Clean.length <= 12 &&
        !(cells[3] || "").includes("-") &&
        !/[\u0E00-\u0E7F]/.test(cells[3] || "");
      if (c2LooksNonBatch && c3LooksBatch) {
        cells = cells.slice(1);
      }
    }

    // Skip legacy header rows
    const c3 = (cells[3] || "").toLowerCase();
    const c6 = (cells[6] || "").toLowerCase();
    const c10 = (cells[10] || "").toLowerCase();
    if (c3.includes("certificated") || c6 === "grade" || c10.includes("unrestr")) {
      continue;
    }

    // If an unquoted CSV line split [10] Unrestr. (e.g. "12,018" -> "12" and "018"), merge them back
    if (
      cells.length >= 16 &&
      /^\d{1,3}$/.test(cells[10] || "") &&
      /^\d{3}$/.test(cells[11] || "")
    ) {
      cells = [
        ...cells.slice(0, 10),
        `${cells[10]},${cells[11]}`,
        ...cells.slice(12),
      ];
    }

    // [2] Batch ONLY (never use [0] Material No. which contains '-' or >10 chars)
    const rawCell2 = (cells[2] || "").trim().toUpperCase();
    if (!rawCell2 || rawCell2.includes("-") || /[\u0E00-\u0E7F]/.test(rawCell2)) {
      continue;
    }
    const rawBatchCode = rawCell2.replace(/[^A-Z0-9]/g, "");
    if (!rawBatchCode || rawBatchCode.length < 3 || rawBatchCode.length > 10) continue;

    // [0] Material No.
    const materialNo = (cells[0] || "").trim();
    // [1] Discription
    const description = (cells[1] || "").trim();
    // [3] หนา Certificated.
    const certThickness = formatSapThickness(cells[3]);
    // [4] ความหนาเป้าหมาย
    const targetThickness =
      formatSapThickness(cells[4]) !== "-" ? formatSapThickness(cells[4]) : certThickness;
    // [5] กว้าง
    const width = formatSapWidth(cells[5]);
    // [6] Grade
    const rawGrade = (cells[6] || "").trim().toUpperCase();
    const grade = rawGrade || "-";
    // [7] ผู้ผลิต (never [8] Skinpass)
    const rawManufacturer = (cells[7] || "").trim().toUpperCase();
    const manufacturer =
      rawManufacturer && rawManufacturer !== "AUTOSK" && rawManufacturer !== "NONSK"
        ? rawManufacturer
        : "-";
    // [8] Skinpass
    const skinpass = (cells[8] || "").trim();
    // [9] Storage Location
    const storageLocation = normalizeSapStorageLocation(cells[9] || "");
    // [10] Unrestr. (น้ำหนักคงเหลือ kg - strip commas, never [5] กว้าง)
    const weightKg = sanitizeCoilWeightKg(cells[10]);
    // [11] หมายเลขคอยล์ (Coil No.)
    const coilNo = (cells[11] || "").trim().toUpperCase() || "-";
    // [12] Text สภาพสินค้า
    const conditionText = (cells[12] || "").trim();
    // [13] HEAT NO.
    const heatNo = (cells[13] || "").trim().toUpperCase();
    // [14] นน. ชั่งจริง
    const actualWeightKg = cells[14] !== undefined ? sanitizeCoilWeightKg(cells[14]) : 0;

    items.push({
      materialNo,
      description,
      batch: rawBatchCode,
      certThickness,
      targetThickness,
      width,
      grade,
      manufacturer,
      skinpass,
      storageLocation,
      weightKg,
      pieceWeightKg: weightKg,
      unrestricted: `${weightKg.toLocaleString()} kg`,
      coilNo,
      conditionText,
      heatNo,
      actualWeightKg,
      salesDoc: "",
      qualityClass: "-",
    });
  }

  return items;
}

function parseRawCoilSapText(rawText: string): CoilSapMasterItem[] {
  if (!rawText || !rawText.trim()) return [];

  // 1. Tab-Separated (TSV) from Excel/SAP copy-paste: preserve exact tab positions
  if (rawText.includes("\t")) {
    const tsvLines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const tsvRows = tsvLines.map((line) =>
      line.split("\t").map((c) => c.replace(/^\uFEFF/, "").trim().replace(/^["']|["']$/g, ""))
    );
    const parsedTsv = parseCoilSapRows(tsvRows);
    if (parsedTsv.length > 0) return parsedTsv;
  }

  // 2. CSV / Semicolon / Pipe / Space-aligned lines (detect table-level delimiter so "12,450" in space-aligned text is not split by ',')
  const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const firstLine = lines[0] || "";
  const isSpaceAlignedTable =
    !firstLine.includes("\t") &&
    !firstLine.includes(";") &&
    !firstLine.includes("|") &&
    !firstLine.includes(",") &&
    firstLine.trim().split(/\s{2,}/).length >= 3;

  const rows: string[][] = [];
  for (const line of lines) {
    let cols: string[];
    if (line.includes("\t")) {
      cols = line.split("\t");
    } else if (isSpaceAlignedTable) {
      cols = line.trim().split(/\s{2,}/);
    } else if (line.includes(";") && (line.match(/;/g) || []).length >= 2) {
      cols = splitCsvLine(line, ";");
    } else if (line.includes("|") && (line.match(/\|/g) || []).length >= 2) {
      cols = line.split("|");
    } else if (line.includes(",")) {
      cols = splitCsvLine(line, ",");
    } else {
      cols = line.trim().split(/\s{2,}/);
    }
    rows.push(cols.map((c) => c.replace(/^\uFEFF/, "").trim().replace(/^["']|["']$/g, "")));
  }
  const parsedFromLines = parseCoilSapRows(rows);
  if (parsedFromLines.length > 0) return parsedFromLines;

  // 3. Fallback via HTML table extraction (for SAP/Excel HTML exports) or XLSX parser
  if (/<tr[\s>]/i.test(rawText) && /<t[dh][\s>]/i.test(rawText)) {
    try {
      const docHtml = new DOMParser().parseFromString(rawText, "text/html");
      const trNodes = Array.from(docHtml.querySelectorAll("tr"));
      if (trNodes.length > 0) {
        const htmlRows = trNodes.map((tr) =>
          Array.from(tr.querySelectorAll("td, th")).map((cell) =>
            (cell.textContent || "").replace(/\s+/g, " ").trim()
          )
        );
        const parsedHtml = parseCoilSapRows(htmlRows);
        if (parsedHtml.length > 0) return parsedHtml;
      }
    } catch {
      // ignore HTML fallback error
    }
  }

  try {
    const workbook = XLSX.read(rawText, { type: "string", raw: true });
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
      if (sheetRows && sheetRows.length > 0) {
        const parsedSheet = parseCoilSapRows(sheetRows);
        if (parsedSheet.length > 0) return parsedSheet;
      }
    }
  } catch {
    // ignore fallback error
  }

  return [];
}

function repairWorksheetRefRange(sheet: XLSX.WorkSheet): void {
  let minR = Infinity;
  let minC = Infinity;
  let maxR = -1;
  let maxC = -1;
  for (const key of Object.keys(sheet)) {
    if (key.startsWith("!")) continue;
    const cell = XLSX.utils.decode_cell(key);
    if (!Number.isFinite(cell.r) || !Number.isFinite(cell.c)) continue;
    if (cell.r < minR) minR = cell.r;
    if (cell.c < minC) minC = cell.c;
    if (cell.r > maxR) maxR = cell.r;
    if (cell.c > maxC) maxC = cell.c;
  }
  if (maxR >= 0 && maxC >= 0) {
    const computedRef = XLSX.utils.encode_range({
      s: { r: minR, c: minC },
      e: { r: maxR, c: maxC },
    });
    if (!sheet["!ref"]) {
      sheet["!ref"] = computedRef;
    } else {
      const existing = XLSX.utils.decode_range(sheet["!ref"]);
      const merged = {
        s: { r: Math.min(existing.s.r, minR), c: Math.min(existing.s.c, minC) },
        e: { r: Math.max(existing.e.r, maxR), c: Math.max(existing.e.c, maxC) },
      };
      sheet["!ref"] = XLSX.utils.encode_range(merged);
    }
  }
}

function parseCoilSapWorkbook(workbook: XLSX.WorkBook): CoilSapMasterItem[] {
  const allItems: CoilSapMasterItem[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    repairWorksheetRefRange(sheet);

    const formattedRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
      blankrows: false,
    });
    let sheetItems = parseCoilSapRows(formattedRows);

    if (sheetItems.length === 0) {
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: "",
        raw: true,
        blankrows: false,
      });
      sheetItems = parseCoilSapRows(rawRows);
    }

    if (sheetItems.length > 0) {
      allItems.push(...sheetItems);
    }
  }
  return allItems;
}

export const CoilManagement: React.FC<CoilManagementProps> = ({
  activeMode: controlledMode,
  onModeChange,
  onLogTransaction,
  onStockSummaryChange,
}) => {
  const { language } = useLanguage();
  const { canAccessSubMenu } = useAuth();
  const isThai = language === "th";

  const canReadCoilStaging =
    canAccessSubMenu("coil.outbound") ||
    canAccessSubMenu("coil.operator_receive") ||
    canAccessSubMenu("coil.stock_balance");
  const canReadCoilLayouts =
    canAccessSubMenu("coil.relocate_layout") ||
    canAccessSubMenu("coil.warehouse_3d") ||
    canAccessSubMenu("coil.inbound") ||
    canAccessSubMenu("coil.stock_balance");
  const canReadCoilInboundPlans = canAccessSubMenu("coil.inbound_plan");

  const [internalMode, setInternalMode] = useState<CoilModeTab>("inbound");
  const activeMode: CoilModeTab = controlledMode || internalMode;

  const setActiveMode = (next: CoilModeTab) => {
    setInternalMode(next);
    onModeChange?.(next);
  };

  // ============================================================================
  // Live Firestore State (100% Isolated in dbCoil)
  // ============================================================================
  const [coilStock, setCoilStock] = useState<CoilStockRecord[]>([]);
  const [coilTransactions, setCoilTransactions] = useState<CoilTransactionRecord[]>([]);
  const [stagingOrders, setStagingOrders] = useState<CoilStagingOrder[]>([]);
  const [layoutZones, setLayoutZones] = useState<CoilLayoutZone[]>(DEFAULT_COIL_LAYOUT_ZONES);
  const [isCloudLoading, setIsCloudLoading] = useState<boolean>(true);
  const [isCloudRealtime, setIsCloudRealtime] = useState<boolean>(() =>
    getCoilCloudRealtimeEnabled()
  );
  const [manualRefreshTick, setManualRefreshTick] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [isCopyingToD1, setIsCopyingToD1] = useState<boolean>(false);

  const canCopyCoilToD1 =
    canAccessSubMenu("coil.inbound") || canAccessSubMenu("admin.workforce");

  const handleOneWayCopyToD1 = async () => {
    if (isCopyingToD1) return;
    const confirm = await Swal.fire({
      title: isThai
        ? "คัดลอกข้อมูลเหล็กม้วนเดิมเข้า Cloudflare D1"
        : "Copy Existing Coil Data to Cloudflare D1",
      html: `<div style="font-size:13px;line-height:1.6;text-align:left">
        ${
          isThai
            ? `ระบบจะ<b>อ่านข้อมูลอย่างเดียว</b>จากฐานข้อมูลเดิม (Firebase) เพื่อนำมาคัดลอกลง Cloudflare D1:<br/>
        • สต๊อกเหล็กม้วนทั้งหมด<br/>
        • ประวัติรับเข้า / เตรียมเบิก / จ่ายออก / ย้ายช่อง (ย้อนหลัง 180 วัน)<br/>
        • ใบเตรียมเบิก (Staging Orders)<br/>
        • ผังคลังและรายชื่อเครื่องจักร<br/>
        • ข้อมูล SAP Master เหล็กม้วน &amp; แผนรับเข้า (Inbound Plans)<br/><br/>
        <span style="color:#107e3e;font-weight:600">✓ ไม่แก้ไข ไม่ลบ และไม่กระทบข้อมูลใน Firebase เดิม</span>`
            : `This performs a <b>read-only</b> one-way copy from Firebase to Cloudflare D1:<br/>
        • All steel coil stock<br/>
        • Transaction history (last 180 days)<br/>
        • Staging orders<br/>
        • Layouts &amp; machine list<br/>
        • SAP Master Coil chunks &amp; Inbound Plans<br/><br/>
        <span style="color:#107e3e;font-weight:600">✓ Never modifies or deletes existing Firebase data</span>`
        }
      </div>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: isThai ? "เริ่มคัดลอก" : "Start Copy",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
      confirmButtonColor: "#087eaf",
    });
    if (!confirm.isConfirmed) return;

    setIsCopyingToD1(true);
    try {
      const summary = await copyFirestoreCoilToD1ReadOnly();
      invalidateCoilMemoryCache();
      setManualRefreshTick((t) => t + 1);
      onLogTransaction?.(
        `คัดลอกข้อมูลเหล็กม้วนเข้า Cloudflare D1 (${summary.stock} สต๊อก, ${summary.transactions} ประวัติ, ${summary.staging} Staging, ${summary.layouts} ผัง/เครื่อง, SAP ${summary.sapItems} รายการ, แผนรับเข้า ${summary.inboundPlans} วัน)`,
        "D1-COIL-MIGRATION",
        "Completed"
      );
      await Swal.fire({
        title: isThai ? "คัดลอกข้อมูลเหล็กม้วนเรียบร้อย" : "Coil Data Copied Successfully",
        html: `<div style="font-size:13px;line-height:1.65;text-align:left">
          • ${isThai ? "สต๊อกเหล็กม้วน" : "Coil stock"}: <b>${summary.stock.toLocaleString()}</b> ${isThai ? "รายการ" : ""}<br/>
          • ${isThai ? "ประวัติรายการ" : "Transactions"}: <b>${summary.transactions.toLocaleString()}</b> ${isThai ? "รายการ" : ""}<br/>
          • ${isThai ? "ใบเตรียมเบิก (Staging)" : "Staging orders"}: <b>${summary.staging.toLocaleString()}</b> ${isThai ? "รายการ" : ""}<br/>
          • ${isThai ? "ผังคลัง / เครื่องจักร" : "Layouts & machines"}: <b>${summary.layouts.toLocaleString()}</b> ${isThai ? "รายการ" : ""}<br/>
          • SAP Master: <b>${summary.sapItems.toLocaleString()}</b> ${isThai ? `รายการ (${summary.sapChunks} ชิ้น)` : `items (${summary.sapChunks} chunks)`}<br/>
          • ${isThai ? "แผนรับเข้า (Inbound Plans)" : "Inbound plans"}: <b>${summary.inboundPlans.toLocaleString()}</b> ${isThai ? "วัน" : "days"}<br/>
          <span style="color:#64748b;font-size:12px">${
            isThai ? "แหล่งข้อมูลต้นทาง: " : "Source: "
          }${
            summary.sourceDb === "original"
              ? isThai
                ? "ฐานข้อมูลเดิม (อ่านอย่างเดียว)"
                : "Original database (read-only)"
              : isThai
              ? "ฐานข้อมูลปัจจุบัน (อ่านอย่างเดียว)"
              : "Current database (read-only)"
          }</span>
        </div>`,
        icon: "success",
        confirmButtonColor: "#087eaf",
      });
    } catch (err) {
      await Swal.fire({
        title: isThai ? "คัดลอกไม่สำเร็จ" : "Copy Failed",
        text:
          err instanceof Error
            ? err.message
            : isThai
            ? "กรุณาตรวจสอบการตั้งค่า Cloudflare D1"
            : "Please check Cloudflare D1 configuration",
        icon: "error",
        confirmButtonColor: "#087eaf",
      });
    } finally {
      setIsCopyingToD1(false);
    }
  };

  // Sync Cloud Realtime mode toggle
  useEffect(() => {
    return subscribeCoilCloudRealtimeMode((enabled) => {
      setIsCloudRealtime(enabled);
    });
  }, []);

  const onStockSummaryChangeRef = useRef(onStockSummaryChange);
  useEffect(() => {
    onStockSummaryChangeRef.current = onStockSummaryChange;
  }, [onStockSummaryChange]);

  const [coilMachines, setCoilMachines] = useState<string[]>(() => [...DEFAULT_COIL_MACHINES]);
  const [inboundPlanItems, setInboundPlanItems] = useState<CoilInboundPlanItem[]>([]);
  const [isSavingInboundPlan, setIsSavingInboundPlan] = useState<boolean>(false);
  const lastManualRefreshTickRef = useRef<number>(0);

  // Connect to coilDataService ONLY when CoilManagement is mounted, and unsubscribe immediately on unmount
  useEffect(() => {
    let isMounted = true;
    let stockLoaded = false;
    let txLoaded = false;
    let stagingLoaded = false;

    const isExplicitManualRefresh = manualRefreshTick > lastManualRefreshTickRef.current;
    lastManualRefreshTickRef.current = manualRefreshTick;
    const refreshOpts = isExplicitManualRefresh ? { forceRefresh: true } : undefined;

    const checkLoaded = () => {
      if (isMounted && stockLoaded && txLoaded && stagingLoaded) {
        setIsCloudLoading(false);
      }
    };

    // Clear any stale listeners before attaching current Coil listeners
    unsubscribeAllCoilFirestoreListeners();

    const unsubStock = subscribeToCoilStock(
      (records) => {
        if (!isMounted) return;
        stockLoaded = true;
        setCoilStock(records);
        checkLoaded();
      },
      () => {
        stockLoaded = true;
        checkLoaded();
      },
      refreshOpts
    );

    const unsubTx = subscribeToCoilTransactions(
      (records) => {
        if (!isMounted) return;
        txLoaded = true;
        setCoilTransactions(records);
        checkLoaded();
      },
      () => {
        txLoaded = true;
        checkLoaded();
      },
      refreshOpts
    );

    let unsubStaging: (() => void) | undefined;
    if (canReadCoilStaging) {
      unsubStaging = subscribeToCoilStaging(
        (orders) => {
          if (!isMounted) return;
          stagingLoaded = true;
          setStagingOrders(orders);
          checkLoaded();
        },
        () => {
          stagingLoaded = true;
          checkLoaded();
        },
        refreshOpts
      );
    } else {
      stagingLoaded = true;
      setStagingOrders([]);
    }

    const unsubLayouts = canReadCoilLayouts
      ? subscribeToCoilLayouts(
          (zones) => {
            if (!isMounted) return;
            if (zones && zones.length > 0) {
              setLayoutZones(zones);
            }
          },
          undefined,
          undefined
        )
      : undefined;

    const unsubMachines = subscribeToCoilMachines(
      (machines) => {
        if (!isMounted) return;
        if (machines && machines.length > 0) {
          setCoilMachines(machines);
        }
      },
      undefined,
      refreshOpts
    );

    const unsubSap = subscribeToCoilSapChunks(
      (items, chunkCount) => {
        if (!isMounted) return;
        const nextMap = new Map<string, CoilSapMasterItem>();
        items.forEach((itm) => {
          const key = String(itm.batch || "").trim().toUpperCase();
          if (key) nextMap.set(key, itm);
        });
        setCoilSapMap(nextMap);
        setCoilSapChunkCount(chunkCount);
      },
      undefined,
      undefined
    );

    const unsubInboundPlans = canReadCoilInboundPlans
      ? subscribeToCoilInboundPlans(
          (items) => {
            if (!isMounted) return;
            setInboundPlanItems(items);
          },
          undefined,
          refreshOpts
        )
      : undefined;

    if (!stockLoaded || !txLoaded || !stagingLoaded) {
      setIsCloudLoading(true);
    }

    return () => {
      isMounted = false;
      unsubStock();
      unsubTx();
      unsubStaging?.();
      unsubLayouts?.();
      unsubMachines();
      unsubSap();
      unsubInboundPlans?.();
      // Strict Rule 3: Immediately clear all Coil Firestore listeners when leaving Coil Management
      unsubscribeAllCoilFirestoreListeners();
    };
  }, [
    isCloudRealtime,
    manualRefreshTick,
    canReadCoilStaging,
    canReadCoilLayouts,
    canReadCoilInboundPlans,
  ]);

  const playBeep = (type: "success" | "warning" | "error" = "success") => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = type === "error" ? "sawtooth" : "sine";
      osc.frequency.setValueAtTime(
        type === "success" ? 880 : type === "warning" ? 540 : 240,
        ctx.currentTime
      );
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + (type === "error" ? 0.25 : 0.12));
    } catch {
      // ignore audio error
    }
  };

  // ============================================================================
  // Tab 1 State: +รับเข้า (Inbound - Fast Shop-Floor Scanner)
  // ============================================================================
  const [inboundSourceType, setInboundSourceType] = useState<"external" | "internal">("external");
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const [inboundMachine, setInboundMachine] = useState<string>("CL01");
  const [inboundScanInput, setInboundScanInput] = useState<string>("");
  const [showInboundManualBatchInput, setShowInboundManualBatchInput] = useState<boolean>(false);
  const [inboundLocation, setInboundLocation] = useState<string>("");
  const [inboundBuilding, setInboundBuilding] = useState<string>("");
  const [inboundRow, setInboundRow] = useState<string>("");
  const [inboundLevel, setInboundLevel] = useState<StackLevel | null>(null);
  const [inboundManualLocationOverride, setInboundManualLocationOverride] = useState<string | null>(null);
  const [inboundSearch, setInboundSearch] = useState<string>("");
  const INBOUND_PAGE_SIZE = 20;
  const [inboundPage, setInboundPage] = useState<number>(1);
  const [warehouseBaseSlotsPerRow, setWarehouseBaseSlotsPerRow] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem(WAREHOUSE_BASE_SLOTS_KEY);
      if (saved) return clampBaseSlotsPerRow(Number(saved));
    }
    return DEFAULT_BASE_SLOTS_PER_ROW;
  });
  const inboundBatchInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightInboundBatchesRef = useRef<Set<string>>(new Set());

  const handleChangeWarehouseBaseSlots = (nextVal: number) => {
    const clamped = clampBaseSlotsPerRow(nextVal);
    setWarehouseBaseSlotsPerRow(clamped);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(WAREHOUSE_BASE_SLOTS_KEY, String(clamped));
      } catch {
        // ignore storage error
      }
    }
  };

  const focusInboundBatchInput = () => {
    setTimeout(() => {
      inboundBatchInputRef.current?.focus();
    }, 20);
  };

  useEffect(() => {
    if (activeMode === "inbound" && !isCameraOpen && showInboundManualBatchInput) {
      focusInboundBatchInput();
    }
  }, [activeMode, inboundSourceType, isCameraOpen, showInboundManualBatchInput]);

  const handleSelectInboundBuilding = (building: string) => {
    const cleanB = building.trim().toUpperCase();
    if (cleanB !== inboundBuilding) {
      setInboundBuilding(cleanB);
      setInboundRow("");
      setInboundLevel(null);
      setInboundManualLocationOverride(null);
      setInboundLocation("");
    }
    focusInboundBatchInput();
  };

  const handleSelectInboundRow = (rowVal: string, shouldFocusBatch = true) => {
    const cleanR = rowVal.replace(/^\//, "").replace(/[^0-9A-Za-z]/g, "").trim().toUpperCase();
    if (cleanR !== inboundRow) {
      setInboundRow(cleanR);
      setInboundLevel(null);
      setInboundManualLocationOverride(null);
      setInboundLocation("");
    }
    if (shouldFocusBatch) {
      focusInboundBatchInput();
    }
  };

  // (handleSelectInboundLevel is declared below after inboundRowOccupancy so it can validate Level 2 base support live)

  // ============================================================================
  // Shared Machine & Order State for Tab 3 (เตรียมเบิก) and Tab 2 (จ่ายออก)
  // ============================================================================
  const [activeMachineCategory, setActiveMachineCategory] = useState<string>("ALL");
  const [selectedMachineId, setSelectedMachineId] = useState<string>("CL01");
  const [selectedOrderNo, setSelectedOrderNo] = useState<string>("");
  const [expandedOrderNos, setExpandedOrderNos] = useState<string[]>([]);
  const [pickListItemPages, setPickListItemPages] = useState<Record<string, number>>({});
  const [pickListItemPageSize, setPickListItemPageSize] = useState<number>(10);
  const [operatorItemPages, setOperatorItemPages] = useState<Record<string, number>>({});
  const [operatorItemPageSize, setOperatorItemPageSize] = useState<number>(10);

  // Outbound Pick List Scanner Modal State (เตรียมเบิก)
  const [isOutboundScannerOpen, setIsOutboundScannerOpen] = useState<boolean>(false);
  const [isOutboundCameraActive, setIsOutboundCameraActive] = useState<boolean>(false);
  const [outboundBarcodeInput, setOutboundBarcodeInput] = useState<string>("");
  const [outboundScanStatus, setOutboundScanStatus] = useState<{
    type: "idle" | "success" | "error" | "warning";
    message: string;
    scannedBatch?: string;
  }>({ type: "idle", message: "พร้อมสแกนบาร์โค้ด Batch เหล็กม้วน (10 หลัก)" });
  const outboundScannerInputRef = useRef<HTMLInputElement | null>(null);

  // Officer Import Pick List Modal State (+ เพิ่มใบสั่งเบิก)
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [importOrderNo, setImportOrderNo] = useState<string>("");
  const [importMachineId, setImportMachineId] = useState<string>("CL01");
  const [rawTableText, setRawTableText] = useState<string>("");
  const [importError, setImportError] = useState<string>("");
  // Stock Batch selection per pasted Excel row (for rows where Batch no. is blank)
  const [importSelectedBatches, setImportSelectedBatches] = useState<Record<number, string[]>>({});
  const [expandedImportMatchRowIdx, setExpandedImportMatchRowIdx] = useState<number | null>(null);
  const [importRelaxedMatchRows, setImportRelaxedMatchRows] = useState<Record<number, boolean>>({});
  const [importPickerSearch, setImportPickerSearch] = useState<string>("");
  // Stock Batch Picker Modal for saved pending items in Tab 3 (- เตรียมเบิก)
  const [batchPickerTarget, setBatchPickerTarget] = useState<{
    orderNo: string;
    itemId: string;
  } | null>(null);
  const [batchPickerSearch, setBatchPickerSearch] = useState<string>("");
  const [batchPickerRelaxed, setBatchPickerRelaxed] = useState<boolean>(false);
  const [inlineOrderRelaxedMap, setInlineOrderRelaxedMap] = useState<Record<string, boolean>>({});
  const [pickListFloorPickedOnlyGlobal, setPickListFloorPickedOnlyGlobal] = useState<boolean>(false);
  const [inlineOrderFloorPickedOnlyMap, setInlineOrderFloorPickedOnlyMap] = useState<
    Record<string, boolean>
  >({});
  const [expandedPickListOrders, setExpandedPickListOrders] = useState<Record<string, boolean>>({});
  // Protected auto-save drafts for in-progress Coil selections & emergency scans
  const initialCoilDrafts = useMemo(() => {
    const normalizeBatchMap = (raw: unknown): Record<string, string[]> => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
      const out: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (Array.isArray(v)) {
          const clean = v.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
          if (clean.length > 0) out[k] = clean;
        }
      }
      return out;
    };

    const pendingDeleteLoaded = loadProtectedDraft<Record<string, string[]>>(
      "coil_staging_pending_delete_v1",
      {}
    );
    const floorSelectionLoaded = loadProtectedDraft<Record<string, string[]>>(
      "coil_floor_selection_v1",
      {}
    );
    const emergencyLoaded = loadProtectedDraft<
      Array<{
        batch: string;
        coilNo: string;
        grade: string;
        thickness: string;
        width: string;
        weightKg: number;
        sourceLocation: string;
        description: string;
        inStock: boolean;
      }>
    >("coil_emergency_scans_v1", []);

    const pendingDelete = pendingDeleteLoaded.restored
      ? normalizeBatchMap(pendingDeleteLoaded.data)
      : {};
    const floorSelection = floorSelectionLoaded.restored
      ? normalizeBatchMap(floorSelectionLoaded.data)
      : {};
    const emergencyScans =
      emergencyLoaded.restored && Array.isArray(emergencyLoaded.data)
        ? emergencyLoaded.data
        : [];

    return {
      pendingDelete,
      floorSelection,
      emergencyScans,
      restoredCount:
        Object.values(pendingDelete).reduce((sum, arr) => sum + arr.length, 0) +
        Object.values(floorSelection).reduce((sum, arr) => sum + arr.length, 0) +
        emergencyScans.length,
    };
  }, []);

  const [pendingDeleteBatchesByOrder, setPendingDeleteBatchesByOrder] = useState<
    Record<string, string[]>
  >(() => initialCoilDrafts.pendingDelete);
  // Shop floor (หน้างาน) instant local Checkbox selection draft per Order (allows selecting more than plan qty)
  const [floorSelectedDraftByOrder, setFloorSelectedDraftByOrder] = useState<
    Record<string, string[]>
  >(() => initialCoilDrafts.floorSelection);

  // Emergency Pre-Staging Modal State (เบิกฉุกเฉิน (TEMP) - เตรียมเบิกก่อนมี Order)
  const [isEmergencyModalOpen, setIsEmergencyModalOpen] = useState<boolean>(false);
  const [emergencyMachineId, setEmergencyMachineId] = useState<string>("CL01");
  const [emergencyTempOrderNo, setEmergencyTempOrderNo] = useState<string>("");
  const [emergencyBarcodeInput, setEmergencyBarcodeInput] = useState<string>("");
  const [emergencyScannedBatches, setEmergencyScannedBatches] = useState<
    Array<{
      batch: string;
      coilNo: string;
      grade: string;
      thickness: string;
      width: string;
      weightKg: number;
      sourceLocation: string;
      description: string;
      inStock: boolean;
    }>
  >(() => initialCoilDrafts.emergencyScans);
  const [isEmergencyCameraActive, setIsEmergencyCameraActive] = useState<boolean>(false);
  const emergencyBarcodeRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const isEmpty = Object.values(pendingDeleteBatchesByOrder).every(
      (arr) => !Array.isArray(arr) || arr.length === 0
    );
    saveProtectedDraft("coil_staging_pending_delete_v1", pendingDeleteBatchesByOrder, {
      isEmpty,
    });
  }, [pendingDeleteBatchesByOrder]);

  useEffect(() => {
    const isEmpty = Object.values(floorSelectedDraftByOrder).every(
      (arr) => !Array.isArray(arr) || arr.length === 0
    );
    saveProtectedDraft("coil_floor_selection_v1", floorSelectedDraftByOrder, {
      isEmpty,
    });
  }, [floorSelectedDraftByOrder]);

  useEffect(() => {
    saveProtectedDraft("coil_emergency_scans_v1", emergencyScannedBatches, {
      isEmpty: emergencyScannedBatches.length === 0,
    });
  }, [emergencyScannedBatches]);

  const hasNotifiedCoilDraftRef = useRef(false);
  useEffect(() => {
    if (hasNotifiedCoilDraftRef.current) return;
    hasNotifiedCoilDraftRef.current = true;
    if (initialCoilDrafts.restoredCount > 0) {
      showToast({
        title: `กู้คืนรายการที่เลือกค้างไว้ให้อัตโนมัติ (${initialCoilDrafts.restoredCount} ม้วน)`,
        icon: "info",
        timer: 3500,
      });
    }
  }, [initialCoilDrafts]);

  // Operator Receive / Machine Issue Scanner Modal State (จ่ายออก)
  const [isOperatorScannerOpen, setIsOperatorScannerOpen] = useState<boolean>(false);
  const [isOperatorCameraActive, setIsOperatorCameraActive] = useState<boolean>(false);
  const [operatorBarcodeInput, setOperatorBarcodeInput] = useState<string>("");
  const [operatorScanStatus, setOperatorScanStatus] = useState<{
    type: "idle" | "success" | "error" | "warning";
    message: string;
    scannedBatch?: string;
  }>({ type: "idle", message: "พร้อมสแกนบาร์โค้ด Batch รับงานเข้าเครื่องจักร" });
  const operatorScannerInputRef = useRef<HTMLInputElement | null>(null);
  const [operatorWarningModal, setOperatorWarningModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    detail?: string;
  }>({ isOpen: false, title: "", message: "" });
  const [deleteModalOrderNo, setDeleteModalOrderNo] = useState<string | null>(null);
  const [editOrderModalNo, setEditOrderModalNo] = useState<string | null>(null);
  const [editOrderForm, setEditOrderForm] = useState<{
    machineId: string;
    material: string;
    thickness: string;
    aiming: string;
    width: string;
    plannedCoilQty: string;
    plannedWeightKg: string;
    manufacturer: string;
    autoSkin: string;
    grade: string;
    customer: string;
    remark: string;
  }>({
    machineId: "CL01",
    material: "",
    thickness: "",
    aiming: "",
    width: "",
    plannedCoilQty: "",
    plannedWeightKg: "",
    manufacturer: "",
    autoSkin: "",
    grade: "",
    customer: "",
    remark: "",
  });
  const [isSavingEditOrder, setIsSavingEditOrder] = useState<boolean>(false);
  const [unlockedConfirmedOrdersMap, setUnlockedConfirmedOrdersMap] = useState<
    Record<string, boolean>
  >({});
  const [floorConfirmedLockedMap, setFloorConfirmedLockedMap] = useState<
    Record<string, boolean>
  >(() => {
    try {
      const raw = localStorage.getItem("tmt_wms_coil_floor_locked_v1");
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const setFloorOrderLocked = (orderKey: string, locked: boolean) => {
    const cleanKey = orderKey.trim().toUpperCase();
    setFloorConfirmedLockedMap((prev) => {
      const next = { ...prev };
      if (locked) {
        next[cleanKey] = true;
      } else {
        delete next[cleanKey];
      }
      try {
        localStorage.setItem("tmt_wms_coil_floor_locked_v1", JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };
  const [dismissedOperatorOrders, setDismissedOperatorOrders] = useState<string[]>([]);
  const [issueMachineId, setIssueMachineId] = useState<string>("CL01");
  const [stagingMachineId, setStagingMachineId] = useState<string>("CL01");

  // Dynamic Coil Machine Management State (Shared across จ่ายออก & เตรียมเบิก)
  const [isManageMachinesMode, setIsManageMachinesMode] = useState<boolean>(false);
  const [newCoilMachineInput, setNewCoilMachineInput] = useState<string>("");
  const [editingMachineId, setEditingMachineId] = useState<string | null>(null);
  const [editMachineInput, setEditMachineInput] = useState<string>("");
  const [pendingDeleteMachineId, setPendingDeleteMachineId] = useState<string | null>(null);
  const [isSavingCoilMachines, setIsSavingCoilMachines] = useState<boolean>(false);
  const newCoilMachineInputRef = useRef<HTMLInputElement | null>(null);
  const editMachineInputRef = useRef<HTMLInputElement | null>(null);

  const coilMachineCategories = useMemo(
    () => buildCoilMachineCategories(coilMachines, isThai),
    [coilMachines, isThai]
  );

  useEffect(() => {
    const fallbackMachine = coilMachines[0] || DEFAULT_COIL_MACHINES[0];
    if (!coilMachines.includes(selectedMachineId)) {
      setSelectedMachineId(fallbackMachine);
    }
    if (!coilMachines.includes(inboundMachine)) {
      setInboundMachine(fallbackMachine);
    }
    if (!coilMachines.includes(importMachineId)) {
      setImportMachineId(fallbackMachine);
    }
    if (!coilMachines.includes(emergencyMachineId)) {
      setEmergencyMachineId(fallbackMachine);
    }
    if (!coilMachines.includes(issueMachineId)) {
      setIssueMachineId(fallbackMachine);
    }
    if (!coilMachines.includes(stagingMachineId)) {
      setStagingMachineId(fallbackMachine);
    }
    if (!coilMachineCategories.some((cat) => cat.id === activeMachineCategory)) {
      setActiveMachineCategory("ALL");
    }
  }, [
    coilMachines,
    coilMachineCategories,
    selectedMachineId,
    inboundMachine,
    importMachineId,
    emergencyMachineId,
    issueMachineId,
    stagingMachineId,
    activeMachineCategory,
  ]);

  const handleToggleManageMachinesMode = () => {
    setIsManageMachinesMode((prev) => {
      const next = !prev;
      setPendingDeleteMachineId(null);
      setEditingMachineId(null);
      setEditMachineInput("");
      if (!next) {
        setNewCoilMachineInput("");
      } else {
        setTimeout(() => newCoilMachineInputRef.current?.focus(), 40);
      }
      return next;
    });
  };

  const handleStartRenameCoilMachine = (machineId: string) => {
    setPendingDeleteMachineId(null);
    if (editingMachineId === machineId) {
      setEditingMachineId(null);
      setEditMachineInput("");
      return;
    }
    setEditingMachineId(machineId);
    setEditMachineInput(machineId);
    setTimeout(() => {
      editMachineInputRef.current?.focus();
      editMachineInputRef.current?.select();
    }, 40);
  };

  const handleAddCoilMachine = async () => {
    if (isSavingCoilMachines) return;
    const result = addCoilMachineToList(coilMachines, newCoilMachineInput);
    if (result.error || !result.added) {
      const errText =
        result.error === "duplicate"
          ? isThai
            ? `มีชื่อเครื่อง "${newCoilMachineInput.trim().toUpperCase()}" อยู่ในระบบแล้ว`
            : `Machine "${newCoilMachineInput.trim().toUpperCase()}" already exists`
          : isThai
          ? "กรุณาระบุชื่อเครื่องจักร เช่น CL07 หรือ SM05"
          : "Please enter a machine name (e.g. CL07 or SM05)";
      showToast(errText, "warning");
      return;
    }

    const addedMachine = result.added;
    setIsSavingCoilMachines(true);
    try {
      const saved = await saveCoilMachinesToCloud(result.nextList);
      setCoilMachines(saved);
      setActiveMachineCategory("ALL");
      setSelectedMachineId(addedMachine);
      setNewCoilMachineInput("");
      setPendingDeleteMachineId(null);
      setEditingMachineId(null);
      showToast(
        isThai
          ? `เพิ่มเครื่องจักร ${addedMachine} เรียบร้อยแล้ว`
          : `Added machine ${addedMachine}`,
        "success"
      );
      onLogTransaction?.("เพิ่มเครื่องจักรเหล็กม้วน", addedMachine, "Completed");
    } finally {
      setIsSavingCoilMachines(false);
    }
  };

  const handleConfirmRenameCoilMachine = async () => {
    if (isSavingCoilMachines || !editingMachineId) return;
    const result = renameCoilMachineInList(coilMachines, editingMachineId, editMachineInput);
    if (result.error || !result.renamedTo) {
      if (result.error === "unchanged") {
        setEditingMachineId(null);
        setEditMachineInput("");
        return;
      }
      const errText =
        result.error === "duplicate"
          ? isThai
            ? `มีชื่อเครื่อง "${editMachineInput.trim().toUpperCase()}" อยู่ในระบบแล้ว`
            : `Machine "${editMachineInput.trim().toUpperCase()}" already exists`
          : isThai
          ? "กรุณาระบุชื่อเครื่องจักรใหม่ให้ถูกต้อง"
          : "Please enter a valid new machine name";
      showToast(errText, "warning");
      return;
    }

    const fromName = result.renamedFrom || editingMachineId;
    const toName = result.renamedTo;
    setIsSavingCoilMachines(true);
    try {
      const saved = await saveCoilMachinesToCloud(result.nextList);
      setCoilMachines(saved);
      setEditingMachineId(null);
      setEditMachineInput("");
      if (selectedMachineId === fromName) {
        setSelectedMachineId(toName);
      }
      showToast(
        isThai
          ? `เปลี่ยนชื่อเครื่อง ${fromName} เป็น ${toName} เรียบร้อยแล้ว`
          : `Renamed machine ${fromName} to ${toName}`,
        "success"
      );
      onLogTransaction?.("แก้ไขชื่อเครื่องจักรเหล็กม้วน", `${fromName} → ${toName}`, "Completed");
    } finally {
      setIsSavingCoilMachines(false);
    }
  };

  const handleConfirmDeleteCoilMachine = async (machineId: string) => {
    if (isSavingCoilMachines) return;
    const result = removeCoilMachineFromList(coilMachines, machineId);
    if (result.error || !result.removed) {
      showToast(
        isThai
          ? "ต้องเหลือชื่อเครื่องจักรอย่างน้อย 1 เครื่อง"
          : "At least 1 machine must remain",
        "warning"
      );
      setPendingDeleteMachineId(null);
      return;
    }

    const removedMachine = result.removed;
    setIsSavingCoilMachines(true);
    try {
      const saved = await saveCoilMachinesToCloud(result.nextList);
      setCoilMachines(saved);
      setPendingDeleteMachineId(null);
      if (editingMachineId === removedMachine) {
        setEditingMachineId(null);
        setEditMachineInput("");
      }
      if (selectedMachineId === removedMachine) {
        setSelectedMachineId(saved[0] || DEFAULT_COIL_MACHINES[0]);
      }
      showToast(
        isThai
          ? `ลบเครื่องจักร ${removedMachine} เรียบร้อยแล้ว`
          : `Removed machine ${removedMachine}`,
        "success"
      );
      onLogTransaction?.("ลบเครื่องจักรเหล็กม้วน", removedMachine, "Completed");
    } finally {
      setIsSavingCoilMachines(false);
    }
  };

  const renderCoilMachineManageBars = (accent: "indigo" | "blue") => {
    if (!isManageMachinesMode) return null;

    const pendingOrdersCount = pendingDeleteMachineId
      ? stagingOrders.filter((o) => o.machineId === pendingDeleteMachineId).length
      : 0;
    const focusBorderClass =
      accent === "indigo"
        ? "focus:border-indigo-500 focus:ring-indigo-500/20"
        : "focus:border-blue-500 focus:ring-blue-500/20";
    const primaryBtnClass =
      accent === "indigo"
        ? "bg-indigo-600 hover:bg-indigo-500"
        : "bg-blue-600 hover:bg-blue-500";
    const panelAccentBorder =
      accent === "indigo"
        ? "border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/55 dark:bg-[#0c1930]"
        : "border-blue-200 dark:border-blue-500/35 bg-blue-50/55 dark:bg-[#0c1930]";
    const iconAccentClass =
      accent === "indigo"
        ? "text-indigo-600 dark:text-indigo-400"
        : "text-blue-600 dark:text-blue-400";

    return (
      <div className="space-y-2">
        {/* Unified Manage Machines Toolbar: Mode Context + Inline Add Machine */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-[5px] border ${panelAccentBorder}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Settings2 size={14} className={`${iconAccentClass} shrink-0`} />
            <div className="min-w-0">
              <div className="text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100 leading-tight">
                {isThai ? "โหมดจัดการเครื่องจักร" : "Manage Machines Mode"}
                <span className="ml-1.5 font-normal text-[11px] text-[#556b82] dark:text-slate-400">
                  ({coilMachines.length} {isThai ? "เครื่อง" : "machines"})
                </span>
              </div>
              <div className="text-[10.5px] text-[#556b82] dark:text-slate-400 leading-tight mt-0.5">
                {isThai
                  ? "เพิ่มชื่อเครื่องใหม่ด้านขวา หรือกดปุ่ม แก้ไข / ลบ บนการ์ดเครื่องจักรด้านล่าง"
                  : "Add a machine on the right, or use Edit / Delete actions on any card below"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={newCoilMachineInputRef}
              type="text"
              aria-label={isThai ? "ชื่อเครื่องจักรใหม่" : "New machine name"}
              value={newCoilMachineInput}
              onChange={(e) => setNewCoilMachineInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAddCoilMachine();
                } else if (e.key === "Escape") {
                  setNewCoilMachineInput("");
                }
              }}
              maxLength={16}
              placeholder={isThai ? "เพิ่มชื่อเครื่อง เช่น CL07, SM05" : "Add machine e.g. CL07"}
              className={`h-[28px] w-48 sm:w-52 px-2.5 rounded-[4px] !text-[11.5px] font-mono font-semibold bg-white dark:bg-[#111e38] text-[#1d2d3e] dark:text-white border border-[#b9c9d2] dark:border-[#2a4a75] focus:outline-none focus:ring-2 ${focusBorderClass}`}
            />
            <button
              type="button"
              disabled={isSavingCoilMachines}
              onClick={() => void handleAddCoilMachine()}
              className={`h-[28px] px-3 rounded-[4px] !text-[11px] font-semibold leading-none text-white flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap ${primaryBtnClass}`}
            >
              {isSavingCoilMachines ? <Loader2 size={11} className="animate-spin" /> : <Plus size={12} />}
              <span>{isThai ? "เพิ่มเครื่อง" : "Add Machine"}</span>
            </button>
          </div>
        </div>

        {/* Inline Rename Machine Bar */}
        {editingMachineId && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-[5px] bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-amber-900 dark:text-amber-200">
              <Pencil size={13} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {isThai ? "แก้ไขชื่อเครื่องจักร" : "Rename machine"}{" "}
                <strong className="font-mono font-bold">{editingMachineId}</strong>
                {isThai ? " เป็น:" : " to:"}
              </span>
              <input
                ref={editMachineInputRef}
                type="text"
                aria-label={isThai ? `แก้ไขชื่อเครื่อง ${editingMachineId}` : `Rename machine ${editingMachineId}`}
                value={editMachineInput}
                onChange={(e) => setEditMachineInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleConfirmRenameCoilMachine();
                  } else if (e.key === "Escape") {
                    setEditingMachineId(null);
                    setEditMachineInput("");
                  }
                }}
                maxLength={16}
                className="h-[26px] w-40 px-2 rounded-[4px] !text-[11.5px] font-mono font-bold bg-white dark:bg-[#111e38] text-[#1d2d3e] dark:text-white border border-amber-400 dark:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/25"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditingMachineId(null);
                  setEditMachineInput("");
                }}
                className="h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-white dark:bg-[#111e38] text-slate-700 dark:text-slate-200 border border-[#d9e0e5] dark:border-[#1e3a5f] hover:bg-slate-100 dark:hover:bg-[#18294a] cursor-pointer transition-colors"
              >
                {isThai ? "ยกเลิก" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={isSavingCoilMachines}
                onClick={() => void handleConfirmRenameCoilMachine()}
                className="h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
              >
                {isSavingCoilMachines ? <Loader2 size={11} className="animate-spin" /> : <Check size={12} />}
                <span>{isThai ? "บันทึกชื่อใหม่" : "Save Name"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Delete Confirmation Bar */}
        {pendingDeleteMachineId && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-[5px] bg-rose-50 dark:bg-rose-950/35 border border-rose-300 dark:border-rose-800/70">
            <div className="flex items-center gap-2 text-[11.5px] text-rose-800 dark:text-rose-200">
              <AlertTriangle size={14} className="text-rose-600 dark:text-rose-400 shrink-0" />
              <span>
                {isThai ? (
                  <>
                    ยืนยันลบชื่อเครื่องจักร{" "}
                    <strong className="font-mono font-bold">{pendingDeleteMachineId}</strong> ออกจากรายการ?
                    {pendingOrdersCount > 0 && (
                      <span className="ml-1.5 text-[11px] text-rose-700 dark:text-rose-300">
                        (เครื่องนี้มีใบสั่งเบิกค้างอยู่ {pendingOrdersCount} ใบ — ข้อมูลประวัติจะยังคงอยู่)
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    Confirm deleting machine{" "}
                    <strong className="font-mono font-bold">{pendingDeleteMachineId}</strong>?
                    {pendingOrdersCount > 0 && (
                      <span className="ml-1.5 text-[11px] text-rose-700 dark:text-rose-300">
                        ({pendingOrdersCount} active order(s) exist — history will remain preserved)
                      </span>
                    )}
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPendingDeleteMachineId(null)}
                className="h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-white dark:bg-[#111e38] text-slate-700 dark:text-slate-200 border border-[#d9e0e5] dark:border-[#1e3a5f] hover:bg-slate-100 dark:hover:bg-[#18294a] cursor-pointer transition-colors"
              >
                {isThai ? "ยกเลิก" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={isSavingCoilMachines}
                onClick={() => void handleConfirmDeleteCoilMachine(pendingDeleteMachineId)}
                className="h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
              >
                {isSavingCoilMachines ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                <span>{isThai ? "ยืนยันลบเครื่อง" : "Confirm Delete"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // Tab 4 State: ย้าย Layout (Relocate Layout)
  // ============================================================================
  const [relocateTargetLocation, setRelocateTargetLocation] = useState<string>("");
  const [relocateScanInput, setRelocateScanInput] = useState<string>("");
  const [relocateCameraTarget, setRelocateCameraTarget] = useState<"batch" | "location">("batch");
  const [relocateMethod, setRelocateMethod] = useState<"scan_input" | "guided_popup">("scan_input");
  const [isRelocatePickerOpen, setIsRelocatePickerOpen] = useState<boolean>(false);
  const [relocatePickerGroup, setRelocatePickerGroup] = useState<BuildingGroupId | "">("");
  const [relocatePickerDoor, setRelocatePickerDoor] = useState<string>("");
  const [relocatePickerRow, setRelocatePickerRow] = useState<number | null>(null);
  const [relocatePickerLevel, setRelocatePickerLevel] = useState<StackLevel | null>(null);
  const [relocatePickerSeq, setRelocatePickerSeq] = useState<number | null>(null);
  const relocateScanInputRef = useRef<HTMLInputElement | null>(null);
  const relocateTargetInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedRelocateBatches, setSelectedRelocateBatches] = useState<string[]>([]);
  const RELOCATE_PAGE_SIZE = 20;
  const [relocatePage, setRelocatePage] = useState<number>(1);
  const [newZoneCode, setNewZoneCode] = useState<string>("");
  const [newZoneName, setNewZoneName] = useState<string>("");
  const [newZoneCapTons, setNewZoneCapTons] = useState<string>("350");
  const [isAddZoneModalOpen, setIsAddZoneModalOpen] = useState<boolean>(false);

  // ============================================================================
  // Tab 5 State: สต๊อก (Stock Balance & SAP Stock Upload)
  // ============================================================================
  const [stockSearch, setStockSearch] = useState<string>("");
  const [stockBayFilter, setStockBayFilter] = useState<string>("ALL");
  const [stockGradeFilter, setStockGradeFilter] = useState<string>("ALL");
  const [stockStatusFilter, setStockStatusFilter] = useState<
    "ACTIVE" | "available" | "pending_inbound" | "waiting_sap" | "staged" | "issued" | "ALL"
  >("ACTIVE");
  const STOCK_PAGE_SIZE = 25;
  const [stockPage, setStockPage] = useState<number>(1);
  const [coilSapMap, setCoilSapMap] = useState<Map<string, CoilSapMasterItem>>(() => new Map());
  const [coilSapChunkCount, setCoilSapChunkCount] = useState<number>(0);
  const [isSapModalOpen, setIsSapModalOpen] = useState<boolean>(false);
  const [sapRawText, setSapRawText] = useState<string>("");
  const [sapQueuedFiles, setSapQueuedFiles] = useState<
    Array<{ id: string; fileName: string; items: CoilSapMasterItem[] }>
  >([]);
  const [sapUploadMode, setSapUploadMode] = useState<"append" | "replace">("append");
  const [isSapProcessing, setIsSapProcessing] = useState<boolean>(false);
  const [sapProgress, setSapProgress] = useState<number>(0);
  const [sapCurrentStep, setSapCurrentStep] = useState<number>(1);
  const [sapTotalCount, setSapTotalCount] = useState<number>(0);
  const [sapProcessedCount, setSapProcessedCount] = useState<number>(0);
  const [createMissingStockOnSapImport, setCreateMissingStockOnSapImport] = useState<boolean>(true);
  const sapFileInputRef = useRef<HTMLInputElement | null>(null);
  const sapTextAreaRef = useRef<HTMLTextAreaElement | null>(null);

  // ============================================================================
  // Derived Metrics & Filtered Lists
  // ============================================================================
  const activeStockCoils = useMemo(
    () => coilStock.filter((c) => c.status !== "issued"),
    [coilStock]
  );

  const hasSelectedInboundDoor = Boolean(inboundBuilding.trim());
  const hasSelectedInboundRow = hasSelectedInboundDoor && Boolean(inboundRow.trim());

  // Live Door/Row/Level/Seq occupancy & automatic recommendation (computed only after Door + Row are selected)
  const inboundRowOccupancy = useMemo(() => {
    if (!hasSelectedInboundDoor || !hasSelectedInboundRow) return null;
    return getRowLevelOccupancy(
      inboundBuilding,
      inboundRow,
      activeStockCoils,
      warehouseBaseSlotsPerRow
    );
  }, [
    hasSelectedInboundDoor,
    hasSelectedInboundRow,
    inboundBuilding,
    inboundRow,
    activeStockCoils,
    warehouseBaseSlotsPerRow,
  ]);

  // Quick occupancy counts per Door and per Row (for Step 2 & Step 3 badges; only coils with assigned Location)
  const inboundDoorCoilCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of activeStockCoils) {
      if (!hasAssignedWarehouseLocation(c.location)) continue;
      const p = parseCoilLocationTo3D(c.location);
      counts[p.door] = (counts[p.door] || 0) + 1;
    }
    return counts;
  }, [activeStockCoils]);

  const inboundSelectedDoorRowCounts = useMemo(() => {
    if (!hasSelectedInboundDoor) return {};
    const targetDoor = inboundBuilding.trim().toUpperCase();
    const counts: Record<number, number> = {};
    for (const c of activeStockCoils) {
      if (!hasAssignedWarehouseLocation(c.location)) continue;
      const p = parseCoilLocationTo3D(c.location);
      if (p.door === targetDoor) {
        counts[p.row] = (counts[p.row] || 0) + 1;
      }
    }
    return counts;
  }, [activeStockCoils, hasSelectedInboundDoor, inboundBuilding]);

  const effectiveInboundLevel: StackLevel | null = useMemo(() => {
    if (!inboundRowOccupancy || inboundLevel === null) {
      return null;
    }
    // Strictly enforce base support for upper levels (2..4): never stay on an unsupported level
    if (inboundLevel >= 2 && !inboundRowOccupancy.levels[inboundLevel].canPlace) {
      return inboundRowOccupancy.recommendedLevel;
    }
    // If operator chose a level that just became completely full, auto-advance to recommended level
    if (
      inboundRowOccupancy.levels[inboundLevel].isFull &&
      inboundRowOccupancy.recommendedLevel !== inboundLevel &&
      !inboundRowOccupancy.isRowCompletelyFull
    ) {
      return inboundRowOccupancy.recommendedLevel;
    }
    return inboundLevel;
  }, [inboundLevel, inboundRowOccupancy]);

  const effectiveInboundSeq: number | null =
    inboundRowOccupancy && effectiveInboundLevel !== null
      ? inboundRowOccupancy.levels[effectiveInboundLevel].nextSeq ??
        inboundRowOccupancy.level1.nextSeq
      : null;

  const autoComposedInboundLocation =
    inboundRowOccupancy && effectiveInboundLevel !== null && effectiveInboundSeq !== null
      ? `${inboundRowOccupancy.door}/${inboundRowOccupancy.row}/${effectiveInboundLevel}/${effectiveInboundSeq}`
      : "";

  const effectiveInboundLocation =
    inboundRowOccupancy && effectiveInboundLevel !== null
      ? inboundManualLocationOverride !== null && inboundManualLocationOverride.trim() !== ""
        ? inboundManualLocationOverride.trim().toUpperCase()
        : autoComposedInboundLocation
      : "";

  const isInboundLocationComplete = Boolean(
    hasSelectedInboundDoor &&
      hasSelectedInboundRow &&
      effectiveInboundLevel !== null &&
      effectiveInboundLocation
  );

  // Synced active coordinates (Door / Row / Level / Seq) derived from effectiveInboundLocation
  const selectedInboundCoords = useMemo(() => {
    if (!inboundRowOccupancy || !effectiveInboundLocation || effectiveInboundLevel === null) {
      return null;
    }
    const raw = effectiveInboundLocation.trim().toUpperCase();
    const parsed = parseCoilLocationTo3D(raw);
    const parts = raw.includes("/") ? raw.split("/").map((p) => p.trim()) : [];
    const rawLvNum = parts[2] ? parseInt(parts[2].replace(/\D/g, ""), 10) : NaN;
    const rawSeqNum = parts[3] ? parseInt(parts[3].replace(/\D/g, ""), 10) : NaN;

    const levelNum =
      Number.isFinite(rawLvNum) && rawLvNum >= 1
        ? rawLvNum
        : parsed.explicitLevel ?? effectiveInboundLevel;

    const validLevel: StackLevel | null =
      levelNum >= 1 && levelNum <= MAX_STACK_LEVEL ? (levelNum as StackLevel) : null;

    const seqNum =
      Number.isFinite(rawSeqNum) && rawSeqNum >= 1
        ? rawSeqNum
        : parsed.explicitSlotIndex ??
          (validLevel
            ? inboundRowOccupancy.levels[validLevel].nextSeq ?? effectiveInboundSeq
            : null);

    const matchesCurrentRow =
      parsed.door === inboundRowOccupancy.door && parsed.row === inboundRowOccupancy.row;

    const isAutoRecommended =
      matchesCurrentRow &&
      validLevel === inboundRowOccupancy.recommendedLevel &&
      seqNum === inboundRowOccupancy.recommendedSeq;

    const isOccupiedSlot =
      matchesCurrentRow &&
      validLevel !== null &&
      seqNum !== null &&
      inboundRowOccupancy.levels[validLevel].occupiedSlots.includes(seqNum);

    return {
      door: parsed.door,
      row: parsed.row,
      level: levelNum,
      validLevel,
      seq: seqNum,
      matchesCurrentRow,
      isAutoRecommended,
      isOccupiedSlot,
      fullCode: raw || autoComposedInboundLocation,
    };
  }, [
    effectiveInboundLocation,
    autoComposedInboundLocation,
    effectiveInboundLevel,
    effectiveInboundSeq,
    inboundRowOccupancy,
  ]);

  const inboundPlacementValidation = useMemo(() => {
    if (!isInboundLocationComplete) return null;
    return validateCoilPlacementLocation(
      effectiveInboundLocation,
      activeStockCoils,
      inboundScanInput.trim() ? [inboundScanInput.trim()] : [],
      warehouseBaseSlotsPerRow
    );
  }, [
    isInboundLocationComplete,
    effectiveInboundLocation,
    activeStockCoils,
    inboundScanInput,
    warehouseBaseSlotsPerRow,
  ]);

  const filteredRelocateCoils = useMemo(
    () => filterRelocateCoils(activeStockCoils, relocateScanInput),
    [activeStockCoils, relocateScanInput]
  );

  const relocatePlacementValidation = useMemo(() => {
    const target = relocateTargetLocation.trim().toUpperCase();
    if (!target) return null;
    return validateCoilPlacementLocation(
      target,
      activeStockCoils,
      selectedRelocateBatches,
      warehouseBaseSlotsPerRow
    );
  }, [relocateTargetLocation, activeStockCoils, selectedRelocateBatches, warehouseBaseSlotsPerRow]);

  const relocateOccupancyCounts = useMemo(() => {
    if (!isRelocatePickerOpen) {
      return { byGroup: {}, byDoor: {}, byDoorRow: {} } as {
        byGroup: Record<string, number>;
        byDoor: Record<string, number>;
        byDoorRow: Record<string, number>;
      };
    }
    return computeRelocateOccupancyCounts(activeStockCoils, selectedRelocateBatches);
  }, [isRelocatePickerOpen, activeStockCoils, selectedRelocateBatches]);

  const relocatePickerRowInfo = useMemo(() => {
    if (!isRelocatePickerOpen || !relocatePickerDoor || !relocatePickerRow) return null;
    return evaluateRelocatePickerRow(
      relocatePickerDoor,
      relocatePickerRow,
      activeStockCoils,
      selectedRelocateBatches,
      warehouseBaseSlotsPerRow
    );
  }, [
    isRelocatePickerOpen,
    relocatePickerDoor,
    relocatePickerRow,
    activeStockCoils,
    selectedRelocateBatches,
    warehouseBaseSlotsPerRow,
  ]);

  const relocatePickerComposedLocation = useMemo(
    () =>
      buildRelocateLocationCode(
        relocatePickerDoor,
        relocatePickerRow,
        relocatePickerLevel,
        relocatePickerSeq
      ),
    [relocatePickerDoor, relocatePickerRow, relocatePickerLevel, relocatePickerSeq]
  );

  const warnSelectRelocateBatchFirst = () => {
    showToast(
      isThai
        ? "กรุณาติ๊กเลือก Batch ที่ต้องการย้ายอย่างน้อย 1 ม้วนก่อนเลือกพิกัดปลายทาง"
        : "Please select at least 1 Batch before choosing a target Layout",
      "warning"
    );
    relocateScanInputRef.current?.focus();
  };

  const openRelocatePickerModal = () => {
    if (!hasSelectedRelocateBatches(selectedRelocateBatches)) {
      warnSelectRelocateBatchFirst();
      return;
    }
    setRelocateMethod("guided_popup");
    const existing = relocateTargetLocation.trim().toUpperCase();
    if (existing && hasAssignedWarehouseLocation(existing)) {
      const parsed = parseCoilLocationTo3D(existing);
      setRelocatePickerGroup(parsed.groupId);
      setRelocatePickerDoor(parsed.door);
      setRelocatePickerRow(parsed.row || null);
      const lv =
        parsed.explicitLevel && parsed.explicitLevel >= 1 && parsed.explicitLevel <= 4
          ? (parsed.explicitLevel as StackLevel)
          : null;
      setRelocatePickerLevel(lv);
      setRelocatePickerSeq(parsed.explicitSlotIndex || null);
    } else {
      setRelocatePickerGroup("");
      setRelocatePickerDoor("");
      setRelocatePickerRow(null);
      setRelocatePickerLevel(null);
      setRelocatePickerSeq(null);
    }
    setIsRelocatePickerOpen(true);
  };

  const handleSelectInboundLevel = (level: StackLevel) => {
    if (!inboundRowOccupancy) return;
    const lvInfo = inboundRowOccupancy.levels[level];
    if (level >= 2 && !lvInfo.canPlace) {
      const lowerLv = level - 1;
      playBeep("error");
      showToast(
        isThai
          ? lvInfo.isFull
            ? `ไม่สามารถวางชั้นที่ ${level} แถว ${inboundRowOccupancy.door}/${inboundRowOccupancy.row} ได้ — ชั้นที่ ${level} เต็มแล้ว`
            : `ไม่สามารถวางชั้นที่ ${level} ได้ — ต้องมีฐานชั้นที่ ${lowerLv} วางติดกันอย่างน้อย 2 ลูกก่อน (เช่น ชั้น ${lowerLv} ลูกที่ 1 และลูกที่ 2)`
          : lvInfo.isFull
          ? `Level ${level} in ${inboundRowOccupancy.door}/${inboundRowOccupancy.row} is full`
          : `Cannot select Level ${level} — requires at least 2 adjacent Level ${lowerLv} base coils`,
        "error"
      );
      focusInboundBatchInput();
      return;
    }
    setInboundLevel(level);
    setInboundManualLocationOverride(null);
    focusInboundBatchInput();
  };

  // Keep already-selected inboundLevel valid if live stock changes (never auto-selects when null)
  useEffect(() => {
    if (!inboundRowOccupancy || inboundLevel === null) return;
    if (inboundLevel >= 2 && !inboundRowOccupancy.levels[inboundLevel].canPlace) {
      setInboundLevel(inboundRowOccupancy.recommendedLevel);
    } else if (
      inboundRowOccupancy.levels[inboundLevel].isFull &&
      inboundRowOccupancy.recommendedLevel !== inboundLevel &&
      !inboundRowOccupancy.isRowCompletelyFull
    ) {
      setInboundLevel(inboundRowOccupancy.recommendedLevel);
    }
  }, [inboundLevel, inboundRowOccupancy]);

  useEffect(() => {
    if (inboundManualLocationOverride === null) {
      setInboundLocation(autoComposedInboundLocation);
    }
  }, [autoComposedInboundLocation, inboundManualLocationOverride]);

  const availableCoils = useMemo(
    () => activeStockCoils.filter((c) => c.status === "available"),
    [activeStockCoils]
  );

  const stagedCoils = useMemo(
    () => activeStockCoils.filter((c) => c.status === "staged"),
    [activeStockCoils]
  );

  const totalActiveWeightKg = useMemo(
    () => activeStockCoils.reduce((sum, c) => sum + (Number(c.weightKg) || 0), 0),
    [activeStockCoils]
  );

  const totalActiveTons = useMemo(
    () => Number((totalActiveWeightKg / 1000).toFixed(2)),
    [totalActiveWeightKg]
  );

  const bayUtilizationList = useMemo(() => {
    return layoutZones.map((zone) => {
      const coilsInZone = activeStockCoils.filter(
        (c) => (c.location || "").toUpperCase() === zone.bayCode.toUpperCase()
      );
      const weightKg = coilsInZone.reduce((s, c) => s + (Number(c.weightKg) || 0), 0);
      const weightTons = Number((weightKg / 1000).toFixed(2));
      const percent =
        zone.maxCapacityTons > 0
          ? Math.min(100, Math.round((weightTons / zone.maxCapacityTons) * 100))
          : 0;
      return {
        ...zone,
        coilCount: coilsInZone.length,
        weightKg,
        weightTons,
        percent,
      };
    });
  }, [layoutZones, activeStockCoils]);

  // ============================================================================
  // Handlers for Tab 1: +รับเข้า (Inbound)
  // ============================================================================
  const handleInboundSubmit = async (e?: React.FormEvent, scannedBarcodeOverride?: string) => {
    e?.preventDefault();
    const rawSubmitted = String(scannedBarcodeOverride ?? inboundScanInput)
      .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
      .toUpperCase();

    if (!rawSubmitted) {
      showToast(isThai ? "กรุณาสแกนหรือระบุรหัส Batch" : "Please scan or enter Batch barcode", "warning");
      playBeep("warning");
      focusInboundBatchInput();
      return;
    }

    if (rawSubmitted.length > 10) {
      showToast(
        isThai
          ? `รหัส Batch เกิน 10 หลัก (${rawSubmitted.length} หลัก) — ระบบจำกัดไม่เกิน 10 หลัก`
          : `Batch code exceeds 10 characters (${rawSubmitted.length})`,
        "error"
      );
      playBeep("error");
      focusInboundBatchInput();
      return;
    }

    if (!/^[A-Z0-9]{1,10}$/.test(rawSubmitted)) {
      showToast(
        isThai
          ? "รูปแบบรหัส Batch ไม่ถูกต้อง (รับเฉพาะตัวอักษรภาษาอังกฤษ A-Z และตัวเลข 0-9 ไม่รับอักษรพิเศษหรือช่องว่าง)"
          : "Invalid Batch format (only A-Z and 0-9 allowed, no spaces or special characters)",
        "error"
      );
      playBeep("error");
      focusInboundBatchInput();
      return;
    }

    // Strictly block saving if Door, Row, or Level has not been selected yet
    if (!hasSelectedInboundDoor) {
      showToast(
        isThai
          ? "กรุณาเลือกประตูที่วาง (ขั้นตอนที่ 2) ก่อนบันทึกรับเข้า"
          : "Please select a Door (Step 2) before saving",
        "warning"
      );
      playBeep("warning");
      focusInboundBatchInput();
      return;
    }
    if (!hasSelectedInboundRow) {
      showToast(
        isThai
          ? `กรุณาเลือกแถวที่จะวางของประตู ${inboundBuilding} (ขั้นตอนที่ 3) ก่อนบันทึกรับเข้า`
          : `Please select a Row in Door ${inboundBuilding} (Step 3) before saving`,
        "warning"
      );
      playBeep("warning");
      focusInboundBatchInput();
      return;
    }
    if (!isInboundLocationComplete || !effectiveInboundLocation) {
      showToast(
        isThai
          ? `กรุณาเลือกชั้นหรือช่องวางในแถว ${inboundBuilding}/${inboundRow} (ขั้นตอนที่ 4) ก่อนบันทึกรับเข้า`
          : `Please select a Level or Slot in ${inboundBuilding}/${inboundRow} (Step 4) before saving`,
        "warning"
      );
      playBeep("warning");
      focusInboundBatchInput();
      return;
    }

    const rawCode = rawSubmitted;
    const finalLocation = effectiveInboundLocation;

    let resolvedBatch = rawCode;
    let existingRecord = coilStock.find((c) => c.batch.toUpperCase() === rawCode);
    let sapMaster = coilSapMap.get(rawCode);

    // Fallback: if operator scanned a Coil No. instead of Batch, resolve to matching SAP/Stock Batch
    if (!existingRecord && !sapMaster) {
      const byCoilNoStock = coilStock.find(
        (c) => c.coilNo && c.coilNo !== "-" && c.coilNo.toUpperCase() === rawCode
      );
      if (byCoilNoStock) {
        existingRecord = byCoilNoStock;
        resolvedBatch = byCoilNoStock.batch.toUpperCase();
        sapMaster = coilSapMap.get(resolvedBatch);
      } else {
        for (const [bKey, sapItem] of coilSapMap.entries()) {
          if (sapItem.coilNo && sapItem.coilNo !== "-" && sapItem.coilNo.toUpperCase() === rawCode) {
            sapMaster = sapItem;
            resolvedBatch = bKey;
            existingRecord = coilStock.find((c) => c.batch.toUpperCase() === resolvedBatch);
            break;
          }
        }
      }
    }

    // Strictly block duplicate inbound scanning for coils already received into a warehouse Location (or staged/issued)
    const isAlreadyReceived = Boolean(
      inFlightInboundBatchesRef.current.has(resolvedBatch) ||
        (existingRecord &&
          (hasAssignedWarehouseLocation(existingRecord.location) ||
            existingRecord.status === "staged" ||
            existingRecord.status === "issued"))
    );

    if (isAlreadyReceived) {
      playBeep("error");
      setInboundScanInput("");
      const existingLoc =
        existingRecord && hasAssignedWarehouseLocation(existingRecord.location)
          ? existingRecord.location
          : "-";
      const dupMessage =
        existingRecord?.status === "issued"
          ? isThai
            ? `Batch ${resolvedBatch} เคยรับเข้าและจ่ายออกไปแล้ว${
                existingRecord.issuedMachineId ? ` (เครื่อง ${existingRecord.issuedMachineId})` : ""
              } ไม่สามารถสแกนรับเข้าซ้ำได้`
            : `Batch ${resolvedBatch} was already received and issued. Duplicate inbound scan is not allowed.`
          : existingRecord?.status === "staged"
          ? isThai
            ? `Batch ${resolvedBatch} เคยรับเข้าแล้ว (Layout: ${existingLoc} · สถานะเตรียมเบิก) ห้ามสแกนรับเข้าซ้ำ`
            : `Batch ${resolvedBatch} was already received (Layout: ${existingLoc}, Staged). Duplicate scan blocked.`
          : isThai
          ? `Batch ${resolvedBatch} เคยสแกนรับเข้าแล้วที่ Layout ${existingLoc} ห้ามสแกนรับเข้าซ้ำ (หากต้องการเปลี่ยนตำแหน่ง กรุณาใช้เมนู "ย้าย Layout")`
          : `Batch ${resolvedBatch} is already received at Layout ${existingLoc}. Duplicate scan is not allowed (use "Relocate Layout" to move it).`;

      showToast(dupMessage, "error");
      await Swal.fire({
        icon: "warning",
        title: isThai ? "ห้ามสแกนรับเข้าซ้ำ!" : "Duplicate Inbound Blocked",
        text: dupMessage,
        confirmButtonText: isThai ? "รับทราบ" : "OK",
        confirmButtonColor: "#dc2626",
      });
      focusInboundBatchInput();
      return;
    }

    // Strictly enforce Level 2+ pyramid base-support rule before saving
    const placementValidation = validateCoilPlacementLocation(
      finalLocation,
      activeStockCoils,
      [resolvedBatch],
      warehouseBaseSlotsPerRow
    );
    if (!placementValidation.valid) {
      playBeep("error");
      showToast(
        isThai
          ? placementValidation.reasonTh ||
              "ไม่สามารถวางชั้นที่ 2 ได้ — ต้องมีฐานชั้นที่ 1 รองรับครบ 2 ลูกก่อน"
          : placementValidation.reasonEn ||
              "Cannot place on Level 2 — requires 2 supporting Level 1 base coils",
        "error"
      );
      focusInboundBatchInput();
      return;
    }

    const hasExistingSap = Boolean(existingRecord?.hasSapData || sapMaster);
    const preservedWeight =
      sapMaster && sapMaster.weightKg > 0
        ? sapMaster.weightKg
        : hasExistingSap && existingRecord?.weightKg && existingRecord.weightKg > 0
        ? existingRecord.weightKg
        : 0;

    // Immediately clear input & reset manual location override so next scan auto-advances sequence
    setInboundScanInput("");
    setInboundManualLocationOverride(null);
    focusInboundBatchInput();

    inFlightInboundBatchesRef.current.add(resolvedBatch);
    try {
      const { timestamp, dateYmd } = formatNowTimestamp();
      const saved = await saveCoilInboundToCloud({
        id: `COIL-${resolvedBatch}`,
        batch: resolvedBatch,
        coilNo:
          sapMaster?.coilNo && sapMaster.coilNo !== "-"
            ? sapMaster.coilNo
            : hasExistingSap && existingRecord?.coilNo
            ? existingRecord.coilNo
            : "-",
        location: finalLocation,
        status: "available",
        weightKg: preservedWeight,
        initialWeightKg:
          hasExistingSap && existingRecord?.initialWeightKg && existingRecord.initialWeightKg > 0
            ? existingRecord.initialWeightKg
            : preservedWeight,
        certThickness:
          sapMaster?.certThickness && sapMaster.certThickness !== "-"
            ? sapMaster.certThickness
            : hasExistingSap && existingRecord?.certThickness
            ? formatSapThickness(existingRecord.certThickness)
            : "-",
        targetThickness:
          sapMaster?.targetThickness && sapMaster.targetThickness !== "-"
            ? sapMaster.targetThickness
            : hasExistingSap && existingRecord?.targetThickness
            ? formatSapThickness(existingRecord.targetThickness)
            : "-",
        width:
          sapMaster?.width && sapMaster.width !== "-"
            ? sapMaster.width
            : hasExistingSap && existingRecord?.width
            ? formatSapWidth(existingRecord.width)
            : "-",
        grade:
          sapMaster?.grade && sapMaster.grade !== "-"
            ? sapMaster.grade
            : hasExistingSap && existingRecord?.grade
            ? existingRecord.grade
            : "-",
        manufacturer:
          sapMaster?.manufacturer && sapMaster.manufacturer !== "-"
            ? sapMaster.manufacturer
            : hasExistingSap && existingRecord?.manufacturer
            ? existingRecord.manufacturer
            : "-",
        supplier:
          sapMaster?.manufacturer && sapMaster.manufacturer !== "-"
            ? sapMaster.manufacturer
            : hasExistingSap && existingRecord?.supplier
            ? existingRecord.supplier
            : "-",
        machine: inboundSourceType === "internal" ? inboundMachine : "EXTERNAL",
        inboundType: inboundSourceType,
        orderNo: existingRecord?.orderNo || "",
        materialNo: sapMaster?.materialNo || (hasExistingSap ? existingRecord?.materialNo || "" : ""),
        salesDoc: sapMaster?.salesDoc || (hasExistingSap ? existingRecord?.salesDoc || "" : ""),
        qualityClass:
          sapMaster?.qualityClass || (hasExistingSap ? existingRecord?.qualityClass || "-" : "-"),
        description:
          sapMaster?.description || (hasExistingSap ? existingRecord?.description || "" : ""),
        skinpass: sapMaster?.skinpass || (hasExistingSap ? existingRecord?.skinpass || "" : ""),
        storageLocation:
          sapMaster?.storageLocation || (hasExistingSap ? existingRecord?.storageLocation || "" : ""),
        conditionText:
          sapMaster?.conditionText || (hasExistingSap ? existingRecord?.conditionText || "" : ""),
        heatNo: sapMaster?.heatNo || (hasExistingSap ? existingRecord?.heatNo || "" : ""),
        pieceWeightKg:
          sapMaster?.pieceWeightKg || (hasExistingSap ? existingRecord?.pieceWeightKg || 0 : 0),
        actualWeightKg:
          sapMaster?.actualWeightKg || (hasExistingSap ? existingRecord?.actualWeightKg || 0 : 0),
        usageType:
          sapMaster?.usageType || (hasExistingSap ? existingRecord?.usageType || "" : ""),
        hasSapData: hasExistingSap,
        scanTimestamp: timestamp,
      });

      // Immediately update local React state so Stock, Layout occupancy, and 3D Warehouse reflect the new Layout right away
      setCoilStock((prev) => {
        const savedKey = saved.batch.toUpperCase();
        const filtered = prev.filter((c) => c.batch.toUpperCase() !== savedKey);
        return [saved, ...filtered];
      });
      setCoilTransactions((prev) => [
        {
          id: `CTX-INBOUND-${saved.batch}-${Date.now()}`,
          txType: "inbound",
          batch: saved.batch,
          coilNo: saved.coilNo,
          weightKg: saved.weightKg,
          fromLocation:
            saved.inboundType === "internal" ? saved.machine || "SM01" : saved.manufacturer || "SUPPLIER",
          toLocation: saved.location,
          machineId: saved.machine,
          orderNo: saved.orderNo,
          grade: saved.grade,
          thickness: saved.certThickness,
          width: saved.width,
          manufacturer: saved.manufacturer,
          operator: "ADMIN",
          remark: saved.remark || "รับเข้าเหล็กม้วนเข้าคลัง",
          timestamp: saved.scanTimestamp,
          dateYmd,
          updatedAt: saved.updatedAt,
        },
        ...prev.slice(0, 299),
      ]);

      playBeep("success");
      showToast(
        isThai
          ? `รับเข้า Batch ${saved.batch} -> Location ${saved.location} สำเร็จ`
          : `Inbound Batch ${saved.batch} saved to ${saved.location}`,
        "success"
      );
      onLogTransaction?.(
        `Inbound Coil ${saved.batch} -> ${saved.location}`,
        saved.batch,
        "Completed"
      );
      focusInboundBatchInput();
    } finally {
      inFlightInboundBatchesRef.current.delete(resolvedBatch);
    }
  };

  // ============================================================================
  // Derived Lists & Helpers for Tab 3 (-เตรียมเบิก) and Tab 2 (จ่ายออก)
  // ============================================================================
  const machineFilteredOrders = useMemo(
    () => stagingOrders.filter((o) => o.machineId === selectedMachineId),
    [stagingOrders, selectedMachineId]
  );

  // Sync selectedOrderNo when machine changes or orders update
  useEffect(() => {
    const ordersForMachine = stagingOrders.filter((o) => o.machineId === selectedMachineId);
    if (ordersForMachine.length === 0) {
      if (selectedOrderNo !== "") setSelectedOrderNo("");
    } else if (!ordersForMachine.some((o) => o.orderNo === selectedOrderNo)) {
      setSelectedOrderNo(ordersForMachine[0].orderNo);
    }
  }, [selectedMachineId, stagingOrders, selectedOrderNo]);

  const activeOrder = useMemo(
    () =>
      machineFilteredOrders.find((o) => o.orderNo === selectedOrderNo) ||
      machineFilteredOrders[0] ||
      null,
    [machineFilteredOrders, selectedOrderNo]
  );

  const toggleOrderExpand = (orderNo: string) => {
    setExpandedOrderNos((prev) =>
      prev.includes(orderNo) ? prev.filter((no) => no !== orderNo) : [...prev, orderNo]
    );
  };

  const parsedPreviewItems = useMemo(() => {
    return parseRawCoilPickListText(rawTableText);
  }, [rawTableText]);

  // Reset selected stock batches when pasted Excel table changes and auto-expand the first row needing Batch selection
  useEffect(() => {
    setImportSelectedBatches({});
    setImportRelaxedMatchRows({});
    setImportPickerSearch("");
    const firstUnassignedIdx = parsedPreviewItems.findIndex(
      (itm) => !itm.batch || !itm.batch.trim() || itm.batch.trim() === "-"
    );
    setExpandedImportMatchRowIdx(firstUnassignedIdx >= 0 ? firstUnassignedIdx : null);
  }, [rawTableText, parsedPreviewItems]);

  // Auto-focus scanner inputs when modals open
  useEffect(() => {
    if (isOutboundScannerOpen) {
      const t = setTimeout(() => outboundScannerInputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [isOutboundScannerOpen]);

  useEffect(() => {
    if (isOperatorScannerOpen) {
      const t = setTimeout(() => operatorScannerInputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [isOperatorScannerOpen]);

  useEffect(() => {
    if (isEmergencyModalOpen) {
      const t = setTimeout(() => emergencyBarcodeRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [isEmergencyModalOpen]);

  const enrichBatchFromCoilStockOrSap = (batchCode: string) => {
    const clean = batchCode.trim().toUpperCase();
    const stockRec = coilStock.find((c) => c.batch.toUpperCase() === clean);
    const sapRec = coilSapMap.get(clean);
    const hasRealLocation =
      stockRec &&
      stockRec.location &&
      stockRec.location.trim() !== "" &&
      stockRec.location.trim() !== "-" &&
      !stockRec.location.includes("รอระบุ") &&
      !stockRec.location.includes("รอสแกน");

    return {
      stockRec,
      sapRec,
      coilNo: stockRec?.coilNo && stockRec.coilNo !== "-" ? stockRec.coilNo : sapRec?.coilNo || "-",
      grade: stockRec?.grade && stockRec.grade !== "-" ? stockRec.grade : sapRec?.grade || "-",
      thickness:
        stockRec?.certThickness && stockRec.certThickness !== "-"
          ? stockRec.certThickness
          : sapRec?.certThickness || "-",
      width: stockRec?.width && stockRec.width !== "-" ? stockRec.width : sapRec?.width || "-",
      weightKg:
        stockRec && Number(stockRec.weightKg) > 0
          ? Number(stockRec.weightKg)
          : sapRec && Number(sapRec.weightKg) > 0
          ? Number(sapRec.weightKg)
          : 0,
      sourceLocation: hasRealLocation ? stockRec!.location : "-",
      description: stockRec?.description || sapRec?.description || "",
      materialNo: stockRec?.materialNo || sapRec?.materialNo || "-",
      storageLocation: stockRec?.storageLocation || sapRec?.storageLocation || "1101",
    };
  };

  // ============================================================================
  // Handlers for Tab 3: -เตรียมเบิก (Pick List Staging & Emergency TEMP)
  // ============================================================================
  const processOutboundBarcodeScan = async (rawCode: string) => {
    const cleanCode = cleanBarcode(rawCode).toUpperCase();
    if (!cleanCode) return;

    if (!/^[A-Z0-9]{10}$/.test(cleanCode)) {
      playBeep("error");
      setOutboundScanStatus({
        type: "error",
        message: isThai
          ? `ปฏิเสธ: รหัส "${cleanCode}" (${cleanCode.length} หลัก) ไม่ใช่รหัส Batch 10 หลัก`
          : `Invalid 10-digit Batch code: "${cleanCode}"`,
        scannedBatch: cleanCode,
      });
      setOutboundBarcodeInput("");
      setTimeout(() => outboundScannerInputRef.current?.focus(), 60);
      return;
    }

    if (!activeOrder) {
      playBeep("error");
      setOutboundScanStatus({
        type: "error",
        message: isThai ? "กรุณาเลือกใบสั่งเบิก (Order) ก่อนทำการสแกน" : "Please select a Pick List Order first",
      });
      setOutboundBarcodeInput("");
      return;
    }

    if (
      Array.isArray(activeOrder.excludedBatches) &&
      activeOrder.excludedBatches.some((b) => b.toUpperCase() === cleanCode)
    ) {
      playBeep("error");
      setOutboundScanStatus({
        type: "error",
        message: isThai
          ? `ปฏิเสธ: Batch [${cleanCode}] ถูกลบ/คัดออกจากการใช้งานในใบสั่ง Order ${activeOrder.orderNo} แล้ว`
          : `Rejected: Batch [${cleanCode}] was excluded from Order ${activeOrder.orderNo}`,
        scannedBatch: cleanCode,
      });
      setOutboundBarcodeInput("");
      setTimeout(() => outboundScannerInputRef.current?.focus(), 60);
      return;
    }

    const exactMatchItem = activeOrder.items.find(
      (item) => item.batch && item.batch.toUpperCase() === cleanCode
    );

    if (exactMatchItem && (exactMatchItem.status === "staged" || exactMatchItem.status === "issued")) {
      playBeep("warning");
      setOutboundScanStatus({
        type: "warning",
        message: isThai
          ? `แจ้งเตือน: รหัส Batch [${cleanCode}] ถูกสแกนเตรียมเบิกไปแล้ว (${
              exactMatchItem.status === "issued" ? "จ่ายแล้ว" : "เตรียมแล้ว"
            })`
          : `Batch [${cleanCode}] was already scanned (${exactMatchItem.status})`,
        scannedBatch: cleanCode,
      });
      setOutboundBarcodeInput("");
      setTimeout(() => outboundScannerInputRef.current?.focus(), 60);
      return;
    }

    // If not matched by pre-assigned Batch, check if this Order has an open unassigned slot (from Excel plan without Batch no.)
    const openSlotItem = !exactMatchItem
      ? activeOrder.items.find(
          (item) =>
            item.status === "pending" &&
            (!item.batch || item.batch.trim() === "" || item.batch.trim() === "-")
        )
      : undefined;

    const targetItem = exactMatchItem || openSlotItem;

    if (!targetItem) {
      playBeep("error");
      setOutboundScanStatus({
        type: "error",
        message: isThai
          ? `ไม่พบรหัส Batch [${cleanCode}] หรือช่องรอสแกนที่ว่างในใบสั่งเบิก Order ${activeOrder.orderNo} (เครื่อง ${activeOrder.machineId})!`
          : `Batch [${cleanCode}] is not in Order ${activeOrder.orderNo}!`,
        scannedBatch: cleanCode,
      });
      setOutboundBarcodeInput("");
      setTimeout(() => outboundScannerInputRef.current?.focus(), 60);
      return;
    }

    // Enrich with latest stock location/weight if available, without blocking if location is not yet scanned
    const enriched = enrichBatchFromCoilStockOrSap(cleanCode);
    const { timestamp } = formatNowTimestamp();

    const updatedItems: CoilStagingItem[] = activeOrder.items.map((itm) =>
      itm.id === targetItem.id
        ? {
            ...itm,
            batch: cleanCode,
            status: "staged",
            stagedAt: timestamp,
            coilNo: itm.coilNo && itm.coilNo !== "-" ? itm.coilNo : enriched.coilNo,
            grade: itm.grade && itm.grade !== "-" ? itm.grade : enriched.grade,
            thickness: itm.thickness && itm.thickness !== "-" ? itm.thickness : enriched.thickness,
            width: itm.width && itm.width !== "-" ? itm.width : enriched.width,
            weightKg:
              enriched.weightKg > 0 && (!itm.batch || itm.batch === "-")
                ? enriched.weightKg
                : Number(itm.weightKg) > 0
                ? Number(itm.weightKg)
                : enriched.weightKg,
            sourceLocation:
              enriched.sourceLocation !== "-" ? enriched.sourceLocation : itm.sourceLocation || "-",
            description: itm.description || enriched.description,
          }
        : itm
    );

    const updatedOrder: CoilStagingOrder = {
      ...activeOrder,
      status: "in_progress",
      items: updatedItems,
      updatedAt: new Date().toISOString(),
    };

    // Keep local state synchronously updated so clicking "เสร็จสิ้นการสแกน" right away includes this batch
    setStagingOrders((prev) =>
      prev.map((o) =>
        o.orderNo.toUpperCase() === updatedOrder.orderNo.toUpperCase() ? updatedOrder : o
      )
    );

    // Expand this order table so user sees the updated status
    setExpandedOrderNos((prev) =>
      prev.includes(activeOrder.orderNo) ? prev : [...prev, activeOrder.orderNo]
    );

    const remainingCount = updatedItems.filter((i) => i.status === "pending").length;
    playBeep("success");
    setOutboundScanStatus({
      type: "success",
      message: isThai
        ? `สแกนสำเร็จ! Batch [${cleanCode}] -> เตรียมแล้ว (กด "เสร็จสิ้นการสแกน" เพื่อส่งงานให้คนขับ · เหลือรอเตรียม ${remainingCount} รายการ)`
        : `Scanned Batch [${cleanCode}] -> Staged (${remainingCount} remaining)`,
      scannedBatch: cleanCode,
    });
    setOutboundBarcodeInput("");
    setTimeout(() => outboundScannerInputRef.current?.focus(), 60);

    await saveCoilStagingOrderToCloud(updatedOrder);

    onLogTransaction?.(
      `Prepared Coil PickList Batch ${cleanCode} for Order ${activeOrder.orderNo} (${activeOrder.machineId})`,
      cleanCode,
      "Completed"
    );
  };

  const handleOutboundBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    processOutboundBarcodeScan(outboundBarcodeInput);
  };

  const handleFinishOutboundScan = async (dispatchToMh = false) => {
    setIsOutboundCameraActive(false);
    setIsOutboundScannerOpen(false);
    if (!activeOrder) return;

    const latestOrder =
      stagingOrders.find((o) => o.orderNo.toUpperCase() === activeOrder.orderNo.toUpperCase()) ||
      activeOrder;

    const preparedCount = latestOrder.items.filter(
      (i) => i.status === "staged" || i.status === "issued"
    ).length;

    // Dispatch undispatched staged coils to Material Handling ONLY when user presses "เสร็จสิ้นการสแกน"
    const undispatchedItems = dispatchToMh
      ? latestOrder.items.filter(
          (itm) =>
            itm.status === "staged" &&
            itm.deliveryStatus !== "delivered" &&
            !itm.mhTransferId &&
            Boolean(itm.batch && itm.batch.trim())
        )
      : [];

    // Material Handling module has been decoupled; mark staged items locally without dispatching to MH
    if (dispatchToMh && undispatchedItems.length > 0) {
      const undispatchedBatchSet = new Set(
        undispatchedItems.map((itm) => itm.batch.trim().toUpperCase())
      );

      const syncedOrder: CoilStagingOrder = {
        ...latestOrder,
        items: latestOrder.items.map((itm) =>
          undispatchedBatchSet.has(itm.batch.trim().toUpperCase())
            ? {
                ...itm,
                deliveryStatus: "in_transit" as const,
              }
            : itm
        ),
        updatedAt: new Date().toISOString(),
      };

      setStagingOrders((prev) =>
        prev.map((o) =>
          o.orderNo.toUpperCase() === syncedOrder.orderNo.toUpperCase() ? syncedOrder : o
        )
      );
      await saveCoilStagingOrderToCloud(syncedOrder, false);

      showToast(
        isThai
          ? `ส่งงานย้าย RM Order ${syncedOrder.orderNo} (${undispatchedItems.length} ม้วน) ไปยังตารางคนขับรถ Material Handling เรียบร้อยแล้ว`
          : `Dispatched Coil RM transfer Order ${syncedOrder.orderNo} (${undispatchedItems.length} coils) to Material Handling.`,
        "success"
      );
      return;
    }

    showToast(
      isThai
        ? `บันทึกการสแกนเตรียมเบิก Order ${latestOrder.orderNo} เรียบร้อย (${preparedCount}/${latestOrder.items.length} รายการ)`
        : `Saved Pick List scan progress (${preparedCount}/${latestOrder.items.length})`,
      "success"
    );
  };

  const handleSaveOutboundDraft = async (orderNo: string) => {
    const targetOrd = stagingOrders.find((o) => o.orderNo === orderNo);
    if (!targetOrd) return;
    const preparedCount = targetOrd.items.filter(
      (i) => i.status === "staged" || i.status === "issued"
    ).length;
    await saveCoilStagingOrderToCloud({
      ...targetOrd,
      status: "in_progress",
      updatedAt: new Date().toISOString(),
    });
    playBeep("success");
    showToast(
      isThai
        ? `บันทึกใบสั่งเบิก Order ${orderNo} สำเร็จ (เตรียมแล้ว ${preparedCount}/${targetOrd.items.length} รายการ) สามารถกลับมาสแกนต่อได้`
        : `Saved Draft Order ${orderNo} (${preparedCount}/${targetOrd.items.length} items)`,
      "success"
    );
  };

  const handleConfirmOutboundFinal = async (orderNo: string) => {
    const targetOrd = stagingOrders.find((o) => o.orderNo === orderNo);
    if (!targetOrd) return;
    const preparedCount = targetOrd.items.filter(
      (i) => i.status === "staged" || i.status === "issued"
    ).length;
    const totalCount = targetOrd.items.length;

    await saveCoilStagingOrderToCloud({
      ...targetOrd,
      status: "in_progress",
      updatedAt: new Date().toISOString(),
    });
    playBeep("success");
    onLogTransaction?.(
      `Confirmed Coil Outbound Order ${orderNo} (${preparedCount}/${totalCount} items) for ${targetOrd.machineId}`,
      orderNo,
      "Completed"
    );

    await Swal.fire({
      icon: "success",
      title: isThai ? "ยืนยันการเตรียมเบิกสำเร็จ!" : "Staging Confirmed!",
      html: isThai
        ? `<div class="text-xs text-left space-y-1">
            <div><b>เลขที่ใบสั่งเบิก (Order):</b> ${orderNo}</div>
            <div><b>เครื่องจักร (Machine):</b> ${targetOrd.machineId}</div>
            <div><b>รายการที่เตรียมแล้ว:</b> <span class="text-emerald-600 font-bold">${preparedCount} / ${totalCount} รายการ</span></div>
            <div class="text-slate-500 pt-1">ส่งข้อมูลไปยังหน้า "จ่ายออก" ของเครื่อง ${targetOrd.machineId} เรียบร้อยแล้ว</div>
          </div>`
        : `Order ${orderNo} confirmed (${preparedCount}/${totalCount} items) for ${targetOrd.machineId}.`,
      confirmButtonColor: "#10b981",
      confirmButtonText: isThai ? "รับทราบ" : "OK",
    });
  };

  // Save Imported Pick List Order(s) (+ เพิ่มใบสั่งเบิก) with Multi-Machine & Excel Plan Support
  const handleSaveImportedPickList = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError("");

    const defaultOrderNo = importOrderNo.trim().toUpperCase();
    const hasPerRowOrders =
      parsedPreviewItems.length > 0 &&
      parsedPreviewItems.every((item) => Boolean(item.orderNo && item.orderNo.trim()));

    if (!defaultOrderNo && !hasPerRowOrders) {
      setImportError(
        isThai
          ? "กรุณาระบุหมายเลขใบสั่งเบิก (Order No.) หรือวางข้อมูลตารางที่มีคอลัมน์ ใบสั่งผลิต / Order"
          : "Please enter Order No. or paste table containing Production Order column"
      );
      return;
    }

    if (parsedPreviewItems.length === 0) {
      setImportError(
        isThai
          ? "ไม่พบข้อมูลรายการแผนผลิต / ใบสั่งเบิกในตารางที่วาง กรุณาตรวจสอบข้อมูลอีกครั้ง"
          : "No valid production plan or Pick List rows found in the pasted table"
      );
      return;
    }

    const groupedByOrder = new Map<
      string,
      {
        machineId: string;
        items: Array<{ parsed: ParsedCoilPickListItem; previewIdx: number }>;
      }
    >();
    parsedPreviewItems.forEach((item, previewIdx) => {
      const ordKey = (item.orderNo?.trim() || defaultOrderNo).toUpperCase();
      if (!ordKey) return;
      const rowMachine = (item.machineId?.trim() || importMachineId || "CL01").toUpperCase();
      if (!groupedByOrder.has(ordKey)) {
        groupedByOrder.set(ordKey, { machineId: rowMachine, items: [] });
      }
      groupedByOrder.get(ordKey)!.items.push({ parsed: item, previewIdx });
    });

    if (groupedByOrder.size === 0) {
      setImportError(isThai ? "ไม่สามารถระบุหมายเลข Order ได้" : "Could not determine Order No.");
      return;
    }

    // Build lookup of emergency TEMP pre-staged batches across all machines
    const tempOrderItemsByMachineBatch = new Map<
      string,
      { tempOrderNo: string; item: CoilStagingItem }
    >();
    stagingOrders
      .filter((o) => o.isTemporary)
      .forEach((tempOrd) => {
        tempOrd.items.forEach((itm) => {
          if (itm.batch) {
            tempOrderItemsByMachineBatch.set(
              `${tempOrd.machineId.toUpperCase()}::${itm.batch.toUpperCase()}`,
              {
                tempOrderNo: tempOrd.orderNo,
                item: itm,
              }
            );
          }
        });
      });

    let autoMatchedBatchCount = 0;
    let newOrderCount = 0;
    let updatedOrderCount = 0;
    const matchedTempOrderNos = new Set<string>();
    const allImportedBatches = new Set<string>();
    const newOrdersToAdd: CoilStagingOrder[] = [];
    const { dateYmd, timeHms, timestamp } = formatNowTimestamp();
    const pasteSequenceBase = computeNextPasteSequenceBase(stagingOrders);
    let orderPasteIndex = 0;

    groupedByOrder.forEach(({ machineId: orderMachineId, items: itemsForOrder }, ordNo) => {
      const assignedPasteSequence = pasteSequenceBase + orderPasteIndex;
      orderPasteIndex += 1;
      const existingOrder = stagingOrders.find(
        (o) => o.orderNo.toUpperCase() === ordNo.toUpperCase()
      );
      const existingStagedOrIssued = existingOrder
        ? existingOrder.items.filter((i) => i.status === "staged" || i.status === "issued")
        : [];
      const existingDoneBatches = new Set(
        existingStagedOrIssued.map((i) => i.batch.toUpperCase()).filter(Boolean)
      );

      const stagingItems: CoilStagingItem[] = [...existingStagedOrIssued];
      let slotCounter = existingStagedOrIssued.length;

      itemsForOrder.forEach(({ parsed, previewIdx }, idx) => {
        const cleanPlanBatch = (parsed.batch || "").trim().toUpperCase();
        const qty = parsed.coilQty && parsed.coilQty > 0 ? parsed.coilQty : 1;
        const perCoilWeight =
          parsed.requirementQty > 0 ? Math.round(parsed.requirementQty / qty) : 0;

        if (cleanPlanBatch && cleanPlanBatch !== "-") {
          // Plan explicitly specified Batch no. -> ALWAYS use & lock this exact Batch no.
          allImportedBatches.add(cleanPlanBatch);
          if (existingDoneBatches.has(cleanPlanBatch)) {
            const idxExisting = stagingItems.findIndex(
              (i) => i.batch.toUpperCase() === cleanPlanBatch
            );
            if (idxExisting !== -1) {
              stagingItems[idxExisting] = {
                ...stagingItems[idxExisting],
                aiming: parsed.aiming || stagingItems[idxExisting].aiming,
                manufacturer: parsed.manufacturer || stagingItems[idxExisting].manufacturer,
                autoSkin: parsed.autoSkin || stagingItems[idxExisting].autoSkin,
                customer: parsed.customer || stagingItems[idxExisting].customer,
                customerWeightKg:
                  parsed.customerWeightKg || stagingItems[idxExisting].customerWeightKg,
                remark: parsed.remark || stagingItems[idxExisting].remark,
                whStatus: parsed.whStatus || stagingItems[idxExisting].whStatus,
                isPlanLockedBatch: true,
              };
            }
            return;
          }

          const preStagedMatch = tempOrderItemsByMachineBatch.get(
            `${orderMachineId}::${cleanPlanBatch}`
          );
          const enriched = enrichBatchFromCoilStockOrSap(cleanPlanBatch);

          if (preStagedMatch) {
            autoMatchedBatchCount++;
            matchedTempOrderNos.add(preStagedMatch.tempOrderNo);
          }

          const resolvedWeight =
            Number(parsed.requirementQty) > 0
              ? Number(parsed.requirementQty)
              : enriched.weightKg > 0
              ? enriched.weightKg
              : preStagedMatch?.item.weightKg || 0;

          slotCounter += 1;
          stagingItems.push({
            id: `CSI-${ordNo}-${cleanPlanBatch}-${slotCounter}`,
            batch: cleanPlanBatch,
            coilNo: enriched.coilNo,
            grade: parsed.grade && parsed.grade !== "-" ? parsed.grade : enriched.grade,
            thickness:
              parsed.certThickness && parsed.certThickness !== "-"
                ? parsed.certThickness
                : enriched.thickness,
            width: parsed.width && parsed.width !== "-" ? parsed.width : enriched.width,
            weightKg: resolvedWeight,
            sourceLocation:
              preStagedMatch?.item.sourceLocation && preStagedMatch.item.sourceLocation !== "-"
                ? preStagedMatch.item.sourceLocation
                : enriched.sourceLocation,
            status: preStagedMatch
              ? preStagedMatch.item.status === "issued"
                ? "issued"
                : "staged"
              : "pending",
            stagedAt: preStagedMatch?.item.stagedAt || (preStagedMatch ? timestamp : undefined),
            issuedAt: preStagedMatch?.item.issuedAt,
            description:
              parsed.materialDescription && parsed.materialDescription !== "-"
                ? parsed.materialDescription
                : enriched.description,
            material:
              parsed.material && parsed.material !== "-" ? parsed.material : enriched.materialNo,
            bomItem: parsed.bomItem || String((idx + 1) * 10).padStart(4, "0"),
            unit: parsed.unit || "KG",
            storageLocation: parsed.storageLocation || enriched.storageLocation || "1101",
            tempOrderRef: preStagedMatch ? preStagedMatch.tempOrderNo : undefined,
            aiming: parsed.aiming || undefined,
            coilQty: qty,
            plannedTotalWeightKg: parsed.requirementQty > 0 ? parsed.requirementQty : undefined,
            manufacturer: parsed.manufacturer || undefined,
            autoSkin: parsed.autoSkin || undefined,
            customer: parsed.customer || undefined,
            customerWeightKg: parsed.customerWeightKg || undefined,
            remark: parsed.remark || undefined,
            whStatus: parsed.whStatus || undefined,
            isPlanLockedBatch: true,
          });
        } else {
          // Batch no. is blank in Excel plan -> use user-selected Batches from Stock first, then open slots for remaining qty
          const pickedBatches = (importSelectedBatches[previewIdx] || [])
            .map((b) => b.trim().toUpperCase())
            .filter((b) => b && b !== "-" && !existingDoneBatches.has(b));

          const remainingSlotsNeeded = Math.max(0, qty - existingStagedOrIssued.length);
          const pickedUsed = pickedBatches.slice(0, remainingSlotsNeeded);

          pickedUsed.forEach((pickedBatch, pIdx) => {
            allImportedBatches.add(pickedBatch);
            const preStagedMatch = tempOrderItemsByMachineBatch.get(
              `${orderMachineId}::${pickedBatch}`
            );
            const enriched = enrichBatchFromCoilStockOrSap(pickedBatch);

            if (preStagedMatch) {
              autoMatchedBatchCount++;
              matchedTempOrderNos.add(preStagedMatch.tempOrderNo);
            }

            slotCounter += 1;
            const slotLabel =
              qty > 1 ? `${existingStagedOrIssued.length + pIdx + 1}/${qty}` : "1/1";

            stagingItems.push({
              id: `CSI-${ordNo}-${pickedBatch}-${slotCounter}`,
              batch: pickedBatch,
              coilNo: enriched.coilNo,
              grade: parsed.grade && parsed.grade !== "-" ? parsed.grade : enriched.grade,
              thickness:
                parsed.certThickness && parsed.certThickness !== "-"
                  ? parsed.certThickness
                  : enriched.thickness,
              width: parsed.width && parsed.width !== "-" ? parsed.width : enriched.width,
              weightKg: enriched.weightKg > 0 ? enriched.weightKg : perCoilWeight,
              sourceLocation:
                preStagedMatch?.item.sourceLocation && preStagedMatch.item.sourceLocation !== "-"
                  ? preStagedMatch.item.sourceLocation
                  : enriched.sourceLocation,
              status: preStagedMatch
                ? preStagedMatch.item.status === "issued"
                  ? "issued"
                  : "staged"
                : "pending",
              stagedAt: preStagedMatch?.item.stagedAt || (preStagedMatch ? timestamp : undefined),
              issuedAt: preStagedMatch?.item.issuedAt,
              description:
                parsed.materialDescription && parsed.materialDescription !== "-"
                  ? parsed.materialDescription
                  : enriched.description,
              material:
                parsed.material && parsed.material !== "-" ? parsed.material : enriched.materialNo,
              bomItem: slotLabel,
              unit: parsed.unit || "KG",
              storageLocation: parsed.whStatus || enriched.storageLocation || "1101",
              tempOrderRef: preStagedMatch ? preStagedMatch.tempOrderNo : undefined,
              aiming: parsed.aiming || undefined,
              coilQty: qty,
              plannedTotalWeightKg: parsed.requirementQty > 0 ? parsed.requirementQty : undefined,
              manufacturer: parsed.manufacturer || undefined,
              autoSkin: parsed.autoSkin || undefined,
              customer: parsed.customer || undefined,
              customerWeightKg: parsed.customerWeightKg || undefined,
              remark: parsed.remark || undefined,
              whStatus: parsed.whStatus || undefined,
              isPlanLockedBatch: false,
            });
          });

          const openSlotsCount = Math.max(0, remainingSlotsNeeded - pickedUsed.length);
          for (let qIdx = 0; qIdx < openSlotsCount; qIdx++) {
            slotCounter += 1;
            const slotNumber = existingStagedOrIssued.length + pickedUsed.length + qIdx + 1;
            const slotLabel = qty > 1 ? `${slotNumber}/${qty}` : "1/1";
            stagingItems.push({
              id: `CSI-${ordNo}-OPEN-${idx + 1}-${slotNumber}`,
              batch: "",
              coilNo: "-",
              grade: parsed.grade || "-",
              thickness: parsed.certThickness || "-",
              width: parsed.width || "-",
              weightKg: perCoilWeight,
              sourceLocation: "-",
              status: "pending",
              description: parsed.materialDescription || parsed.material || "-",
              material: parsed.material || "-",
              bomItem: slotLabel,
              unit: parsed.unit || "KG",
              storageLocation: parsed.whStatus || parsed.storageLocation || "-",
              aiming: parsed.aiming || undefined,
              coilQty: qty,
              plannedTotalWeightKg: parsed.requirementQty > 0 ? parsed.requirementQty : undefined,
              manufacturer: parsed.manufacturer || undefined,
              autoSkin: parsed.autoSkin || undefined,
              customer: parsed.customer || undefined,
              customerWeightKg: parsed.customerWeightKg || undefined,
              remark: parsed.remark || undefined,
              whStatus: parsed.whStatus || undefined,
              isPlanLockedBatch: false,
            });
          }
        }
      });

      if (existingOrder) updatedOrderCount++;
      else newOrderCount++;

      const allIssued = stagingItems.length > 0 && stagingItems.every((i) => i.status === "issued");
      const firstRowRemark = itemsForOrder.map((r) => r.parsed.remark).filter(Boolean).join(" / ");
      newOrdersToAdd.push({
        id: existingOrder?.id || `CSTG-${ordNo}`,
        orderNo: ordNo,
        machineId: orderMachineId,
        createdDate: existingOrder?.createdDate || dateYmd,
        createdAt: existingOrder?.createdAt || timeHms,
        status: allIssued ? "completed" : "in_progress",
        items: stagingItems,
        plannedCoilQty: stagingItems.length,
        remark: firstRowRemark || existingOrder?.remark || "",
        excludedBatches: existingOrder?.excludedBatches,
        sentToFloor: existingOrder?.sentToFloor,
        sentToFloorAt: existingOrder?.sentToFloorAt,
        floorCandidateBatches: existingOrder?.floorCandidateBatches,
        floorSelectedBatches: existingOrder?.floorSelectedBatches,
        officeConfirmed: existingOrder?.officeConfirmed,
        officeConfirmedAt: existingOrder?.officeConfirmedAt,
        officeConfirmedBy: existingOrder?.officeConfirmedBy,
        officeConfirmedBatches: existingOrder?.officeConfirmedBatches,
        pasteSequence: assignedPasteSequence,
        updatedAt: new Date().toISOString(),
      });
    });

    // If any TEMP orders had items matched into the newly imported real orders, update or remove the TEMP orders
    const ordersToPersist: CoilStagingOrder[] = [...newOrdersToAdd];
    const tempOrdersToDelete: CoilStagingOrder[] = [];

    if (matchedTempOrderNos.size > 0) {
      const firstNewOrderNo = newOrdersToAdd[0]?.orderNo || defaultOrderNo;
      const importedBatchesSet = allImportedBatches;

      stagingOrders
        .filter((o) => o.isTemporary && matchedTempOrderNos.has(o.orderNo))
        .forEach((tempOrd) => {
          const remainingUnmatched = tempOrd.items.filter(
            (i) => !importedBatchesSet.has(i.batch.toUpperCase())
          );
          if (remainingUnmatched.length === 0) {
            tempOrdersToDelete.push(tempOrd);
          } else {
            ordersToPersist.push({
              ...tempOrd,
              matchedOrderNo: firstNewOrderNo,
              items: remainingUnmatched,
              updatedAt: new Date().toISOString(),
            });
          }
        });
    }

    const savedOrders = await batchSaveCoilStagingOrdersToCloud(ordersToPersist);
    for (const delOrd of tempOrdersToDelete) {
      await deleteCoilStagingOrderFromCloud(delOrd);
    }

    // Immediately update React state so all imported machines/orders appear right away even in non-realtime or quota-full mode
    const deletedOrderNoSet = new Set(tempOrdersToDelete.map((d) => d.orderNo.toUpperCase()));
    setStagingOrders((prev) => {
      const byOrder = new Map<string, CoilStagingOrder>();
      prev.forEach((o) => {
        const k = o.orderNo.toUpperCase();
        if (!deletedOrderNoSet.has(k)) byOrder.set(k, o);
      });
      savedOrders.forEach((o) => {
        byOrder.set(o.orderNo.toUpperCase(), o);
      });
      return sortCoilStagingOrdersByPasteOrder(Array.from(byOrder.values()));
    });

    const firstImportedOrder = newOrdersToAdd[0];
    const importedMachines = Array.from(new Set(newOrdersToAdd.map((o) => o.machineId)));
    const totalCoilsPlanned = newOrdersToAdd.reduce((acc, o) => acc + o.items.length, 0);

    if (firstImportedOrder) {
      setSelectedMachineId(firstImportedOrder.machineId);
      setSelectedOrderNo(firstImportedOrder.orderNo);
      setExpandedOrderNos((prev) =>
        Array.from(new Set([...prev, ...newOrdersToAdd.map((o) => o.orderNo)]))
      );
    }

    setIsImportModalOpen(false);
    setImportOrderNo("");
    setRawTableText("");

    playBeep("success");
    if (autoMatchedBatchCount > 0) {
      showToast(
        isThai
          ? `นำเข้า ${newOrdersToAdd.length} ใบสั่งผลิต (${totalCoilsPlanned} ม้วน) เครื่อง ${importedMachines.join(", ")} และจับคู่ใบเบิกฉุกเฉินอัตโนมัติ ${autoMatchedBatchCount} ม้วน!`
          : `Imported ${newOrdersToAdd.length} Order(s) & auto-matched ${autoMatchedBatchCount} TEMP batches!`,
        "success"
      );
    } else {
      showToast(
        isThai
          ? `นำเข้าแผนผลิตสำเร็จ: ใหม่ ${newOrderCount} ใบ${
              updatedOrderCount > 0 ? ` · อัปเดต ${updatedOrderCount} ใบ` : ""
            } (${totalCoilsPlanned} ม้วน) · เครื่อง ${importedMachines.join(", ")}`
          : `Imported ${newOrderCount} new${
              updatedOrderCount > 0 ? `, updated ${updatedOrderCount}` : ""
            } Order(s) (${totalCoilsPlanned} coils) for ${importedMachines.join(", ")}`,
        "success"
      );
    }

    onLogTransaction?.(
      `Imported Coil Plan ${newOrdersToAdd.map((o) => o.orderNo).join(", ")} (${importedMachines.join(", ")})`,
      firstImportedOrder?.orderNo || "PICKLIST",
      "Completed"
    );
  };

  // Emergency Pre-Staging Handlers (เบิกฉุกเฉิน (TEMP))
  const handleOpenEmergencyModal = () => {
    const now = new Date();
    const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const timePart = `${String(now.getHours()).padStart(2, "0")}${String(
      now.getMinutes()
    ).padStart(2, "0")}`;
    setEmergencyMachineId(selectedMachineId);
    setEmergencyTempOrderNo(`TEMP-${selectedMachineId}-${datePart}-${timePart}`);
    setEmergencyBarcodeInput("");
    setEmergencyScannedBatches([]);
    setIsEmergencyCameraActive(false);
    setIsEmergencyModalOpen(true);
  };

  const processEmergencyBatchCode = (rawInput: string) => {
    const cleanB = cleanBarcode(rawInput).toUpperCase();
    if (!cleanB) return;

    if (!/^[A-Z0-9]{10}$/.test(cleanB)) {
      playBeep("error");
      showToast(
        isThai
          ? `รหัส "${cleanB}" (${cleanB.length} หลัก) ไม่ถูกต้อง — ต้องเป็นรหัส Batch 10 หลัก (A-Z, 0-9)`
          : `Invalid 10-digit Batch code: "${cleanB}"`,
        "error"
      );
      setEmergencyBarcodeInput("");
      return;
    }

    if (emergencyScannedBatches.some((b) => b.batch === cleanB)) {
      playBeep("warning");
      showToast(
        isThai ? `รหัส Batch [${cleanB}] ถูกสแกนอยู่ในรายการเบิกฉุกเฉินนี้แล้ว` : `Batch [${cleanB}] already scanned`,
        "warning"
      );
      setEmergencyBarcodeInput("");
      return;
    }

    const enriched = enrichBatchFromCoilStockOrSap(cleanB);
    setEmergencyScannedBatches((prev) => [
      ...prev,
      {
        batch: cleanB,
        coilNo: enriched.coilNo,
        grade: enriched.grade,
        thickness: enriched.thickness,
        width: enriched.width,
        weightKg: enriched.weightKg,
        sourceLocation: enriched.sourceLocation,
        description:
          enriched.description || "เบิกฉุกเฉิน (รอจับคู่ใบสั่งเบิก Order จริง)",
        inStock: Boolean(enriched.stockRec || enriched.sapRec),
      },
    ]);
    setEmergencyBarcodeInput("");
    playBeep("success");
    setTimeout(() => emergencyBarcodeRef.current?.focus(), 60);
  };

  const handleAddEmergencyBatch = (e: React.FormEvent) => {
    e.preventDefault();
    processEmergencyBatchCode(emergencyBarcodeInput);
  };

  const handleConfirmEmergencyStaging = async () => {
    if (emergencyScannedBatches.length === 0) {
      showToast(
        isThai ? "กรุณาสแกนรหัส Batch อย่างน้อย 1 รายการ" : "Please scan at least 1 Batch",
        "warning"
      );
      return;
    }

    const tempOrdNo =
      emergencyTempOrderNo.trim().toUpperCase() ||
      `TEMP-${emergencyMachineId}-${Date.now().toString().slice(-6)}`;
    const { dateYmd, timeHms, timestamp } = formatNowTimestamp();

    const tempOrder: CoilStagingOrder = {
      id: `CSTG-${tempOrdNo}`,
      orderNo: tempOrdNo,
      machineId: emergencyMachineId,
      createdDate: dateYmd,
      createdAt: timeHms,
      status: "in_progress",
      isTemporary: true,
      pasteSequence: computeNextPasteSequenceBase(stagingOrders),
      items: emergencyScannedBatches.map((b, idx) => ({
        id: `CSI-${tempOrdNo}-${b.batch}-${idx + 1}`,
        batch: b.batch,
        coilNo: b.coilNo,
        grade: b.grade,
        thickness: b.thickness,
        width: b.width,
        weightKg: b.weightKg,
        sourceLocation: b.sourceLocation,
        status: "staged",
        deliveryStatus: "in_transit" as const,
        stagedAt: timestamp,
        description: b.description,
        bomItem: String((idx + 1) * 10).padStart(4, "0"),
        unit: "KG",
        storageLocation: "1101",
        isTemporary: true,
        tempOrderRef: tempOrdNo,
      })),
      updatedAt: new Date().toISOString(),
    };

    setSelectedMachineId(emergencyMachineId);
    setSelectedOrderNo(tempOrdNo);
    setExpandedOrderNos((prev) => (prev.includes(tempOrdNo) ? prev : [...prev, tempOrdNo]));
    setIsEmergencyCameraActive(false);
    setIsEmergencyModalOpen(false);

    await saveCoilStagingOrderToCloud(tempOrder);

    playBeep("success");
    showToast(
      isThai
        ? `สร้างใบเบิกฉุกเฉิน ${tempOrdNo} (${emergencyScannedBatches.length} ม้วน) สถานะ "เตรียมแล้ว" พร้อมจ่ายออกทันที!`
        : `Created Emergency TEMP Order ${tempOrdNo} (${emergencyScannedBatches.length} coils)!`,
      "success"
    );
    onLogTransaction?.(
      `Emergency Coil Pre-Staged ${tempOrdNo} (${emergencyScannedBatches.length} coils) for ${emergencyMachineId}`,
      tempOrdNo,
      "Completed"
    );
  };

  const handleManualMatchTempOrder = async (tempOrderNo: string) => {
    const tempOrd = stagingOrders.find((o) => o.orderNo === tempOrderNo);
    if (!tempOrd) return;

    const { value: realOrderInput, isConfirmed } = await Swal.fire({
      title: isThai ? "ผูกเลขที่ Order จริง (Match Real Order)" : "Match Real Order No.",
      html: isThai
        ? `<div class="text-xs text-slate-600 text-left space-y-1">
            <div>ใบเบิกฉุกเฉิน: <b class="font-mono text-amber-600">${tempOrderNo}</b> (${tempOrd.items.length} ม้วน)</div>
            <div>เครื่องจักร: <b>${tempOrd.machineId}</b></div>
            <div class="pt-1">กรอกเลขที่ใบสั่งเบิก (Order No.) จริงที่ได้รับจากวางแผน/SAP เพื่อเปลี่ยนรหัสใบเบิก หรือรวมเข้ากับ Order จริงที่มีอยู่แล้ว:</div>
          </div>`
        : `Enter real SAP Order No. for ${tempOrderNo}:`,
      input: "text",
      inputPlaceholder: isThai ? "เช่น 1020045890" : "e.g. 1020045890",
      showCancelButton: true,
      confirmButtonText: isThai ? "ยืนยันผูกเลข Order" : "Confirm Match",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
      confirmButtonColor: "#d97706",
    });

    if (!isConfirmed || !realOrderInput || !String(realOrderInput).trim()) return;
    const targetOrderNo = String(realOrderInput).trim().toUpperCase();
    if (targetOrderNo === tempOrderNo) return;

    const existingRealOrder = stagingOrders.find(
      (o) => o.orderNo.toUpperCase() === targetOrderNo
    );

    if (existingRealOrder) {
      // Merge temp items into existing real order
      const tempByBatch = new Map<string, CoilStagingItem>();
      tempOrd.items.forEach((i) => tempByBatch.set(i.batch.toUpperCase(), i));

      const mergedItems = existingRealOrder.items.map((item) => {
        const matched = tempByBatch.get(item.batch.toUpperCase());
        if (matched) {
          tempByBatch.delete(item.batch.toUpperCase());
          return {
            ...item,
            status: matched.status === "issued" ? ("issued" as const) : ("staged" as const),
            stagedAt: matched.stagedAt || item.stagedAt,
            issuedAt: matched.issuedAt || item.issuedAt,
            tempOrderRef: tempOrderNo,
          };
        }
        return item;
      });

      const extraItems = Array.from(tempByBatch.values()).map((extra) => ({
        ...extra,
        isTemporary: false,
        tempOrderRef: tempOrderNo,
      }));

      await saveCoilStagingOrderToCloud({
        ...existingRealOrder,
        items: [...mergedItems, ...extraItems],
        updatedAt: new Date().toISOString(),
      });
      await deleteCoilStagingOrderFromCloud(tempOrd);
    } else {
      // Convert TEMP order into the real order number
      const convertedOrder: CoilStagingOrder = {
        ...tempOrd,
        id: `CSTG-${targetOrderNo}`,
        orderNo: targetOrderNo,
        isTemporary: false,
        matchedOrderNo: targetOrderNo,
        items: tempOrd.items.map((i) => ({
          ...i,
          isTemporary: false,
          tempOrderRef: tempOrderNo,
        })),
        updatedAt: new Date().toISOString(),
      };
      await saveCoilStagingOrderToCloud(convertedOrder);
      await deleteCoilStagingOrderFromCloud(tempOrd);
    }

    setSelectedOrderNo(targetOrderNo);
    playBeep("success");
    showToast(
      isThai
        ? `ผูกใบเบิกฉุกเฉิน ${tempOrderNo} เข้ากับ Order จริง [${targetOrderNo}] สำเร็จ!`
        : `Matched ${tempOrderNo} -> Order [${targetOrderNo}]!`,
      "success"
    );
  };

  const handleConfirmDeleteOrder = async () => {
    if (!deleteModalOrderNo) return;
    const targetOrd = stagingOrders.find((o) => o.orderNo === deleteModalOrderNo);
    setDeleteModalOrderNo(null);
    if (!targetOrd) return;

    setStagingOrders((prev) =>
      prev.filter((o) => o.orderNo.toUpperCase() !== targetOrd.orderNo.toUpperCase())
    );
    await deleteCoilStagingOrderFromCloud(targetOrd);
    playBeep("warning");
    showToast(
      isThai
        ? `ลบใบสั่งเบิก Order ${targetOrd.orderNo} เรียบร้อยแล้ว`
        : `Deleted Pick List Order ${targetOrd.orderNo}`,
      "info"
    );
  };

  const handleOpenEditOrder = (ord: CoilStagingOrder, fallbackPlannedQty?: number) => {
    const planRow = buildPickListTableRow(ord, fallbackPlannedQty);
    const norm = (val?: string | null) => (!val || val === "-" ? "" : String(val).trim());
    setEditOrderForm({
      machineId: ord.machineId || coilMachines[0] || DEFAULT_COIL_MACHINES[0],
      material: norm(planRow.materialCode),
      thickness: norm(planRow.certThickness),
      aiming: norm(planRow.aiming),
      width: norm(planRow.width),
      plannedCoilQty: planRow.qty > 0 ? String(planRow.qty) : "1",
      plannedWeightKg: planRow.weightKg > 0 ? String(planRow.weightKg) : "",
      manufacturer: norm(planRow.manufacturer),
      autoSkin: norm(planRow.autoSkin),
      grade: norm(planRow.grade),
      customer: norm(planRow.customer),
      remark: ord.remark ? String(ord.remark) : "",
    });
    setEditOrderModalNo(ord.orderNo);
  };

  const handleSaveEditOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOrderModalNo) return;
    const targetOrd = stagingOrders.find(
      (o) => o.orderNo.toUpperCase() === editOrderModalNo.toUpperCase()
    );
    if (!targetOrd) {
      setEditOrderModalNo(null);
      return;
    }

    const parsedQty = Number.parseInt(editOrderForm.plannedCoilQty.trim(), 10);
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      showToast(
        isThai ? "กรุณาระบุจำนวนม้วนตั้งแต่ 1 ขึ้นไป" : "Please enter a valid quantity (>= 1)",
        "warning"
      );
      return;
    }

    const rawWeight = editOrderForm.plannedWeightKg.replace(/,/g, "").trim();
    const parsedWeight = rawWeight === "" ? 0 : Number(rawWeight);
    if (!Number.isFinite(parsedWeight) || parsedWeight < 0) {
      showToast(
        isThai ? "กรุณาระบุน้ำหนักให้ถูกต้อง" : "Please enter a valid weight",
        "warning"
      );
      return;
    }

    const cleanField = (v: string) => v.trim();
    const nextMachine = editOrderForm.machineId.trim() || targetOrd.machineId;
    const nextMaterial = cleanField(editOrderForm.material);
    const nextThickness = cleanField(editOrderForm.thickness);
    const nextAiming = cleanField(editOrderForm.aiming);
    const nextWidth = cleanField(editOrderForm.width);
    const nextMfg = cleanField(editOrderForm.manufacturer);
    const nextAutoSkin = cleanField(editOrderForm.autoSkin);
    const nextGrade = cleanField(editOrderForm.grade);
    const nextCustomer = cleanField(editOrderForm.customer);
    const nextRemark = cleanField(editOrderForm.remark);
    const hasLockedItems = targetOrd.items.some((i) => Boolean(i.isPlanLockedBatch));

    const updatedItems: CoilStagingItem[] = targetOrd.items.map((itm) => ({
      ...itm,
      material: nextMaterial || undefined,
      thickness: nextThickness || itm.thickness,
      aiming: nextAiming || undefined,
      width: nextWidth || itm.width,
      manufacturer: nextMfg || undefined,
      autoSkin: nextAutoSkin || undefined,
      grade: nextGrade || itm.grade,
      customer: nextCustomer || undefined,
      coilQty: parsedQty,
      plannedTotalWeightKg: parsedWeight > 0 ? parsedWeight : undefined,
      ...(!hasLockedItems || targetOrd.items.length === 1
        ? { weightKg: parsedWeight > 0 ? parsedWeight : itm.weightKg }
        : {}),
    }));

    const updatedOrder: CoilStagingOrder = {
      ...targetOrd,
      machineId: nextMachine,
      plannedCoilQty: parsedQty,
      remark: nextRemark || undefined,
      items: updatedItems,
      updatedAt: new Date().toISOString(),
    };

    setIsSavingEditOrder(true);
    try {
      const editedKey = targetOrd.orderNo.toUpperCase();
      setStagingOrders((prev) =>
        prev.map((o) =>
          o.orderNo.toUpperCase() === editedKey ? updatedOrder : o
        )
      );
      setFloorOrderLocked(editedKey, false);
      setEditOrderModalNo(null);
      await saveCoilStagingOrderToCloud(updatedOrder);
      playBeep("success");
      showToast(
        isThai
          ? `บันทึกการแก้ไขใบสั่งผลิต ${targetOrd.orderNo} เรียบร้อยแล้ว`
          : `Updated Pick List Order ${targetOrd.orderNo}`,
        "success"
      );
    } finally {
      setIsSavingEditOrder(false);
    }
  };

  // ============================================================================
  // Handlers for Tab 2: จ่ายออก (Operator Receive / Machine Issue by Scan)
  // ============================================================================
  const processOperatorIssueScan = async (rawCode: string) => {
    const cleanCode = cleanBarcode(rawCode).toUpperCase();
    if (!cleanCode) return;

    if (!/^[A-Z0-9]{10}$/.test(cleanCode)) {
      playBeep("error");
      setOperatorScanStatus({
        type: "error",
        message: isThai
          ? `ปฏิเสธ: รหัส "${cleanCode}" (${cleanCode.length} หลัก) ไม่ใช่รหัส Batch 10 หลัก`
          : `Invalid 10-digit Batch code: "${cleanCode}"`,
        scannedBatch: cleanCode,
      });
      setOperatorBarcodeInput("");
      setTimeout(() => operatorScannerInputRef.current?.focus(), 60);
      return;
    }

    // Search in orders for the currently selected machine
    let foundInCurrentMachineOrder: CoilStagingOrder | null = null;
    let foundItem: CoilStagingItem | null = null;

    for (const ord of machineFilteredOrders) {
      const match = ord.items.find((i) => i.batch.toUpperCase() === cleanCode);
      if (match) {
        foundInCurrentMachineOrder = ord;
        foundItem = match;
        break;
      }
    }

    // Check if Batch belongs to another machine's order
    if (!foundInCurrentMachineOrder || !foundItem) {
      const otherMachineOrder = stagingOrders.find(
        (o) =>
          o.machineId !== selectedMachineId &&
          o.items.some((i) => i.batch.toUpperCase() === cleanCode)
      );

      playBeep("error");
      if (otherMachineOrder) {
        setOperatorScanStatus({
          type: "error",
          message: isThai
            ? `ผิดเครื่องจักร! Batch [${cleanCode}] อยู่ในใบสั่งเบิก Order ${otherMachineOrder.orderNo} ของเครื่อง [${otherMachineOrder.machineId}] (ไม่ใช่เครื่อง ${selectedMachineId})`
            : `Wrong Machine! Batch [${cleanCode}] belongs to ${otherMachineOrder.machineId} (Order ${otherMachineOrder.orderNo})`,
          scannedBatch: cleanCode,
        });
        setOperatorWarningModal({
          isOpen: true,
          title: isThai ? "เตือนภัย: ผิดเครื่องจักร (Wrong Machine)" : "Warning: Wrong Machine",
          message: isThai
            ? `รหัส Batch [${cleanCode}] ถูกจัดเตรียมไว้สำหรับเครื่องจักร [${otherMachineOrder.machineId}] ในใบสั่งเบิก Order ${otherMachineOrder.orderNo}`
            : `Batch [${cleanCode}] is assigned to Machine [${otherMachineOrder.machineId}] (Order ${otherMachineOrder.orderNo})`,
          detail: isThai
            ? `ขณะนี้คุณกำลังเลือกหน้าจอจ่ายออกของเครื่อง [${selectedMachineId}] กรุณาตรวจสอบม้วนเหล็กหรือสลับเครื่องจักรให้ถูกต้อง`
            : `Current active machine is [${selectedMachineId}].`,
        });
      } else {
        setOperatorScanStatus({
          type: "error",
          message: isThai
            ? `ไม่พบรหัส Batch [${cleanCode}] ในใบสั่งเบิกใดๆ ของเครื่อง ${selectedMachineId}`
            : `Batch [${cleanCode}] not found in any Pick List for ${selectedMachineId}`,
          scannedBatch: cleanCode,
        });
      }
      setOperatorBarcodeInput("");
      setTimeout(() => operatorScannerInputRef.current?.focus(), 60);
      return;
    }

    if (foundItem.status === "issued") {
      playBeep("warning");
      setOperatorScanStatus({
        type: "warning",
        message: isThai
          ? `แจ้งเตือน: รหัส Batch [${cleanCode}] ถูกสแกนจ่ายออกเข้าเครื่อง ${selectedMachineId} ไปเรียบร้อยแล้ว`
          : `Batch [${cleanCode}] has already been issued to ${selectedMachineId}`,
        scannedBatch: cleanCode,
      });
      setOperatorBarcodeInput("");
      setTimeout(() => operatorScannerInputRef.current?.focus(), 60);
      return;
    }

    // Strict Rule 0: Order Batches must be confirmed by Office before Shop Floor can scan-issue
    if (!isOrderOfficeConfirmed(foundInCurrentMachineOrder)) {
      playBeep("error");
      const notConfirmedMsg = isThai
        ? `ปฏิเสธ: ใบสั่ง ${foundInCurrentMachineOrder.orderNo} (Batch ${cleanCode}) ยังไม่ได้รับการยืนยันจาก Office`
        : `Rejected: Order ${foundInCurrentMachineOrder.orderNo} (Batch ${cleanCode}) has not been confirmed by Office yet.`;
      setOperatorScanStatus({
        type: "error",
        message: notConfirmedMsg,
        scannedBatch: cleanCode,
      });
      setOperatorWarningModal({
        isOpen: true,
        title: isThai
          ? "รอ Office ยืนยัน Batch (Pending Office Confirmation)"
          : "Pending Office Confirmation",
        message: notConfirmedMsg,
        detail: isThai
          ? `กรุณาให้เจ้าหน้าที่ Office กดปุ่ม "ยืนยัน Batch กลับหน้างาน" ในหน้า "- เตรียมเบิก" สำหรับ Order ${foundInCurrentMachineOrder.orderNo} ก่อน จึงจะสามารถสแกนจ่ายออกได้`
          : `Please have Office confirm the Batches for Order ${foundInCurrentMachineOrder.orderNo} in Staging first.`,
      });
      setOperatorBarcodeInput("");
      setTimeout(() => operatorScannerInputRef.current?.focus(), 60);
      return;
    }

    // Strict Rule 1: Must have a valid Location in Stock (unless it's a TEMP emergency order with known location or operator override)
    const stockRecord = coilStock.find((c) => c.batch.toUpperCase() === cleanCode);
    const currentLoc = (stockRecord?.location || foundItem.sourceLocation || "").trim();
    const isMissingLocation =
      !currentLoc ||
      currentLoc === "-" ||
      currentLoc.includes("รอระบุ") ||
      currentLoc.includes("รอสแกน");

    if (isMissingLocation && !foundInCurrentMachineOrder.isTemporary) {
      playBeep("error");
      const locErrMsg = isThai
        ? `ไม่สามารถสแกนจ่าย Batch [${cleanCode}] ได้ เนื่องจากในหน้า "สต๊อก" ยังไม่ระบุ Location (รอสแกน Location)`
        : `Cannot issue Batch [${cleanCode}]: Location is not yet assigned in Stock.`;
      setOperatorScanStatus({
        type: "error",
        message: locErrMsg,
        scannedBatch: cleanCode,
      });
      setOperatorWarningModal({
        isOpen: true,
        title: isThai
          ? "Batch ยังไม่ถูกรับโอนย้ายเข้าระบบ (Missing Stock Location)"
          : "Missing Stock Location",
        message: locErrMsg,
        detail: isThai
          ? `กรุณานำ Batch [${cleanCode}] ไปสแกนระบุพื้นที่จัดเก็บ (Location) ในเมนู "+รับเข้า" หรือ "ย้าย Layout" ก่อน จึงจะสามารถสแกนจ่ายออกเข้าเครื่องจักรได้`
          : `Please scan Batch [${cleanCode}] into a storage location before issuing.`,
      });
      setOperatorBarcodeInput("");
      setTimeout(() => operatorScannerInputRef.current?.focus(), 60);
      return;
    }

    // Strict Rule 2: Must be prepared ('staged' = เตรียมแล้ว) in Outbound (เตรียมเบิก) before issuing
    if (foundItem.status !== "staged") {
      playBeep("error");
      const notPreparedMsg = isThai
        ? `ปฏิเสธ: Batch [${cleanCode}] ยังไม่ได้รับการเตรียมเบิก! Status ที่ตารางรายการใบสั่งเบิกที่หน้าเตรียมเบิกยังไม่เป็น "เตรียมแล้ว"`
        : `Rejected: Batch [${cleanCode}] has not been staged in Outbound yet!`;
      setOperatorScanStatus({
        type: "error",
        message: notPreparedMsg,
        scannedBatch: cleanCode,
      });
      setOperatorWarningModal({
        isOpen: true,
        title: isThai
          ? "ยังไม่ได้สแกนเตรียมเบิก (Not Staged Yet)"
          : "Batch Not Staged Yet",
        message: notPreparedMsg,
        detail: isThai
          ? `กรุณาให้เจ้าหน้าที่คลังสแกนบาร์โค้ด Batch [${cleanCode}] ในเมนู "-เตรียมเบิก" (Order: ${foundInCurrentMachineOrder.orderNo}) ให้สถานะเปลี่ยนเป็น "เตรียมแล้ว" ก่อนนำมาสแกนจ่ายออก`
          : `Please scan Batch [${cleanCode}] in Outbound (Order ${foundInCurrentMachineOrder.orderNo}) first.`,
      });
      setOperatorBarcodeInput("");
      setTimeout(() => operatorScannerInputRef.current?.focus(), 60);
      return;
    }

    // Passed all validations -> Issue to Machine and deduct from active stock
    const { timestamp } = formatNowTimestamp();
    const issueWeightKg =
      Number(foundItem.weightKg) > 0
        ? Number(foundItem.weightKg)
        : Number(stockRecord?.weightKg) || 0;

    const effectiveStockRecord: CoilStockRecord = stockRecord || {
      id: `COIL-${cleanCode}`,
      batch: cleanCode,
      coilNo: foundItem.coilNo || "-",
      location: currentLoc || "STAGE",
      status: "staged",
      weightKg: issueWeightKg,
      initialWeightKg: issueWeightKg,
      certThickness: foundItem.thickness || "-",
      targetThickness: foundItem.thickness || "-",
      width: foundItem.width || "-",
      grade: foundItem.grade || "-",
      manufacturer: "-",
      supplier: "-",
      machine: selectedMachineId,
      inboundType: "external",
      orderNo: foundInCurrentMachineOrder.orderNo,
      description: foundItem.description || "",
      scanTimestamp: timestamp,
      updatedAt: new Date().toISOString(),
    };

    setExpandedOrderNos((prev) =>
      prev.includes(foundInCurrentMachineOrder!.orderNo)
        ? prev
        : [...prev, foundInCurrentMachineOrder!.orderNo]
    );

    const remainingToIssue = foundInCurrentMachineOrder.items.filter(
      (i) => i.batch.toUpperCase() !== cleanCode && i.status !== "issued"
    ).length;

    playBeep("success");
    setOperatorScanStatus({
      type: "success",
      message: isThai
        ? `จ่ายออกสำเร็จ! Batch [${cleanCode}] (${issueWeightKg.toLocaleString()} kg) เข้าเครื่อง ${selectedMachineId} • ตัดสต๊อกเรียบร้อย (เหลือรอรับอีก ${remainingToIssue} รายการ)`
        : `Issued Batch [${cleanCode}] (${issueWeightKg.toLocaleString()} kg) to ${selectedMachineId} (${remainingToIssue} remaining)`,
      scannedBatch: cleanCode,
    });
    setOperatorBarcodeInput("");
    setTimeout(() => operatorScannerInputRef.current?.focus(), 60);

    const updatedIssuedStock = await issueCoilToMachineInCloud({
      stockRecord: effectiveStockRecord,
      machineId: selectedMachineId,
      orderNo: foundInCurrentMachineOrder.orderNo,
      issueWeightKg,
      stagingOrder: foundInCurrentMachineOrder,
    });

    setCoilStock((prev) => {
      const issuedKey = updatedIssuedStock.batch.toUpperCase();
      return [
        updatedIssuedStock,
        ...prev.filter((c) => c.batch.toUpperCase() !== issuedKey),
      ];
    });

    onLogTransaction?.(
      `Issued Coil ${cleanCode} (${issueWeightKg.toLocaleString()} kg) to ${selectedMachineId} (Order ${foundInCurrentMachineOrder.orderNo})`,
      cleanCode,
      "Completed"
    );
  };

  const handleOperatorBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    processOperatorIssueScan(operatorBarcodeInput);
  };

  const handleDismissCompletedOrder = async (order: CoilStagingOrder) => {
    setDismissedOperatorOrders((prev) =>
      prev.includes(order.orderNo) ? prev : [...prev, order.orderNo]
    );
    await saveCoilStagingOrderToCloud({
      ...order,
      status: "completed",
      operatorDismissed: true,
      updatedAt: new Date().toISOString(),
    });
    showToast(
      isThai
        ? `ซ่อนใบสั่งเบิก Order ${order.orderNo} ที่จ่ายครบแล้วออกจากหน้าจอจ่ายออก`
        : `Hidden completed Order ${order.orderNo} from Operator view`,
      "info"
    );
  };

  // ============================================================================
  // Handlers for Tab 4: ย้าย Layout (Relocate Layout)
  // ============================================================================
  const handleRelocateScanAdd = (e?: React.FormEvent, overrideCode?: string) => {
    e?.preventDefault();
    const cleaned = cleanBarcode(overrideCode ?? relocateScanInput);
    const code = normalizeRelocateQuery(cleaned);
    if (!code) return;

    // Keep the scanned/typed query in the input so the table below remains filtered immediately
    setRelocateScanInput(code);
    setRelocatePage(1);

    const matches = filterRelocateCoils(activeStockCoils, code);
    if (matches.length === 0) {
      playBeep("error");
      showToast(
        isThai ? `ไม่พบรหัสเหล็กม้วน ${code} ในสต๊อกปัจจุบัน` : `Coil ${code} not found in active stock`,
        "error"
      );
      return;
    }

    const autoMatch = findRelocateAutoSelectMatch(matches, code);
    if (!autoMatch) {
      showToast(
        isThai
          ? `พบ ${matches.length} รายการที่ตรงกับ "${code}" — กรุณาติ๊กเลือก Batch ในตารางด้านล่าง`
          : `Found ${matches.length} matches for "${code}" — please tick the Batch checkbox below`,
        "info"
      );
      return;
    }

    const alreadySelected = selectedRelocateBatches.includes(autoMatch.batch);
    if (!alreadySelected) {
      setSelectedRelocateBatches((prev) =>
        prev.includes(autoMatch.batch) ? prev : [...prev, autoMatch.batch]
      );
    }
    playBeep("success");
    showToast(
      isThai
        ? alreadySelected
          ? `ม้วน ${autoMatch.batch} (จาก ${autoMatch.location}) อยู่ในคิวย้ายแล้ว`
          : `เลือกม้วน ${autoMatch.batch} (จาก ${autoMatch.location}) เข้าคิวย้าย Layout แล้ว`
        : alreadySelected
        ? `Coil ${autoMatch.batch} (${autoMatch.location}) is already selected`
        : `Selected ${autoMatch.batch} (from ${autoMatch.location}) for relocation`,
      "info"
    );
  };

  const handleConfirmRelocate = async (overrideTargetLocation?: string) => {
    const coilsToMove = activeStockCoils.filter((c) =>
      selectedRelocateBatches.includes(c.batch)
    );
    if (coilsToMove.length === 0) {
      warnSelectRelocateBatchFirst();
      return;
    }
    const target = (overrideTargetLocation ?? relocateTargetLocation).trim().toUpperCase();
    if (!target) {
      showToast(isThai ? "กรุณาเลือกหรือระบุ Layout ปลายทาง" : "Please specify target Layout", "warning");
      return;
    }

    // Strictly enforce Level 2+ pyramid base-support rule on relocation target
    const relocateCheck = validateCoilPlacementLocation(
      target,
      activeStockCoils,
      coilsToMove.map((c) => c.batch),
      warehouseBaseSlotsPerRow
    );
    if (!relocateCheck.valid) {
      playBeep("error");
      showToast(
        isThai
          ? relocateCheck.reasonTh ||
              "ไม่สามารถย้ายไปวางชั้นที่ 2 ได้ — ต้องมีฐานชั้นที่ 1 รองรับครบ 2 ลูกก่อน"
          : relocateCheck.reasonEn ||
              "Cannot relocate to Level 2 — requires 2 supporting Level 1 base coils",
        "error"
      );
      return;
    }

    const movedRecords = await relocateCoilsInCloud({
      coils: coilsToMove,
      targetLocation: target,
    });

    if (movedRecords.length > 0) {
      setCoilStock((prev) => {
        const movedMap = new Map<string, CoilStockRecord>();
        movedRecords.forEach((rec) => movedMap.set(rec.batch.toUpperCase(), rec));
        const untouched = prev.filter((c) => !movedMap.has(c.batch.toUpperCase()));
        return [...movedRecords, ...untouched];
      });
    }

    setSelectedRelocateBatches([]);
    setRelocateTargetLocation("");
    setIsRelocatePickerOpen(false);
    playBeep("success");
    showToast(
      isThai
        ? `ย้าย Layout เหล็กม้วนจำนวน ${coilsToMove.length} ม้วน ไปยัง ${target} สำเร็จ!`
        : `Relocated ${coilsToMove.length} coils to ${target}`,
      "success"
    );
    onLogTransaction?.(
      `Relocated ${coilsToMove.length} coils to Layout ${target}`,
      target,
      "Completed"
    );
  };

  const handleAddNewLayoutZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = newZoneCode.trim().toUpperCase();
    if (!code) return;
    await saveCoilLayoutZoneToCloud({
      id: `LAYOUT-${code}`,
      bayCode: code,
      bayGroup: code.startsWith("CL2") ? "CL2" : "CL1",
      zoneName: newZoneName.trim() || `Bay ${code}`,
      maxCapacityTons: parseFloat(newZoneCapTons) || 350,
      maxCoils: 25,
      updatedAt: new Date().toISOString(),
    });
    setRelocateTargetLocation(code);
    setInboundLocation(code);
    setNewZoneCode("");
    setNewZoneName("");
    setIsAddZoneModalOpen(false);
    showToast(isThai ? `เพิ่มโซน Layout ${code} สำเร็จ` : `Added Layout Zone ${code}`, "success");
  };

  // ============================================================================
  // Handlers for Tab 5: สต๊อก (Stock Balance & Export)
  // Unifies scanned/synced coil_stock with uploaded SAP Master (coilSapMap) so
  // every uploaded HC + STL coil displays immediately with full SAP details
  // ============================================================================
  const stockBalanceRecords = useMemo<CoilStockRecord[]>(() => {
    const byBatch = new Map<string, CoilStockRecord>();

    for (const rec of coilStock) {
      const key = String(rec.batch || "").trim().toUpperCase();
      if (!key) continue;
      const sap = coilSapMap.get(key);
      if (sap) {
        byBatch.set(key, {
          ...rec,
          materialNo: rec.materialNo || sap.materialNo || "",
          description: rec.description || sap.description || "",
          certThickness: rec.certThickness && rec.certThickness !== "-" ? rec.certThickness : sap.certThickness || "-",
          targetThickness:
            rec.targetThickness && rec.targetThickness !== "-"
              ? rec.targetThickness
              : sap.targetThickness || sap.certThickness || "-",
          width: rec.width && rec.width !== "-" ? rec.width : sap.width || "-",
          grade: rec.grade && rec.grade !== "-" ? rec.grade : sap.grade || "-",
          manufacturer: rec.manufacturer && rec.manufacturer !== "-" ? rec.manufacturer : sap.manufacturer || "-",
          coilNo: rec.coilNo && rec.coilNo !== "-" ? rec.coilNo : sap.coilNo || "-",
          storageLocation: rec.storageLocation || sap.storageLocation || "",
          conditionText: rec.conditionText || sap.conditionText || "",
          heatNo: rec.heatNo || sap.heatNo || "",
          pieceWeightKg: rec.pieceWeightKg || sap.pieceWeightKg || rec.weightKg || sap.weightKg || 0,
          actualWeightKg: rec.actualWeightKg || sap.actualWeightKg || 0,
          usageType: rec.usageType || sap.usageType || "",
          skinpass: rec.skinpass || sap.skinpass || "",
          weightKg: Number(rec.weightKg) > 0 ? rec.weightKg : sap.weightKg || 0,
          hasSapData: true,
        });
      } else {
        byBatch.set(key, rec);
      }
    }

    coilSapMap.forEach((sap, batchKey) => {
      if (byBatch.has(batchKey)) return;
      byBatch.set(batchKey, {
        id: `COIL-${batchKey}`,
        batch: batchKey,
        coilNo: sap.coilNo || "-",
        location: "-",
        status: "available",
        weightKg: Number(sap.weightKg) || 0,
        initialWeightKg: Number(sap.weightKg) || 0,
        pieceWeightKg: Number(sap.pieceWeightKg) || Number(sap.weightKg) || 0,
        actualWeightKg: Number(sap.actualWeightKg) || 0,
        certThickness: sap.certThickness || "-",
        targetThickness: sap.targetThickness || sap.certThickness || "-",
        width: sap.width || "-",
        grade: sap.grade || "-",
        manufacturer: sap.manufacturer || "-",
        supplier: sap.manufacturer || "-",
        machine: "EXTERNAL",
        inboundType: "external",
        materialNo: sap.materialNo || "",
        description: sap.description || "",
        skinpass: sap.skinpass || "",
        storageLocation: sap.storageLocation || "",
        conditionText: sap.conditionText || "",
        heatNo: sap.heatNo || "",
        usageType: sap.usageType || "",
        salesDoc: sap.salesDoc || "",
        qualityClass: sap.qualityClass || "-",
        remark: sap.conditionText || "นำเข้าสต็อกจากระบบ SAP",
        hasSapData: true,
        scanTimestamp: "",
        updatedAt: "",
      });
    });

    return Array.from(byBatch.values()).sort((a, b) => {
      const aHasLoc = Boolean(a.location && a.location.trim() && a.location.trim() !== "-");
      const bHasLoc = Boolean(b.location && b.location.trim() && b.location.trim() !== "-");
      if (aHasLoc !== bHasLoc) return aHasLoc ? -1 : 1;
      const aTime = String(a.scanTimestamp || a.updatedAt || "");
      const bTime = String(b.scanTimestamp || b.updatedAt || "");
      if (aTime !== bTime) return bTime.localeCompare(aTime);
      return a.batch.localeCompare(b.batch);
    });
  }, [coilStock, coilSapMap]);

  const stockBalanceActiveCoils = useMemo(
    () => stockBalanceRecords.filter((c) => c.status !== "issued"),
    [stockBalanceRecords]
  );
  const stockBalanceAvailableCoils = useMemo(
    () => stockBalanceActiveCoils.filter((c) => c.status === "available"),
    [stockBalanceActiveCoils]
  );
  const stockBalanceStagedCoils = useMemo(
    () => stockBalanceActiveCoils.filter((c) => c.status === "staged"),
    [stockBalanceActiveCoils]
  );

  // ============================================================================
  // Stock-to-Plan Batch Lookup & Selection Helpers (Import Modal + Tab 3 Table)
  // ============================================================================
  const stockBalanceByBatchMap = useMemo(() => {
    const map = new Map<string, CoilStockRecord>();
    stockBalanceRecords.forEach((rec) => {
      const key = String(rec.batch || "").trim().toUpperCase();
      if (key) map.set(key, rec);
    });
    return map;
  }, [stockBalanceRecords]);

  // Batches already assigned to active (pending/staged) staging orders
  const reservedBatchesInStagingMap = useMemo(() => {
    const map = new Map<string, { orderNo: string; itemId: string; status: string }>();
    stagingOrders.forEach((ord) => {
      ord.items.forEach((itm) => {
        const b = String(itm.batch || "").trim().toUpperCase();
        if (b && b !== "-" && itm.status !== "issued") {
          map.set(b, { orderNo: ord.orderNo, itemId: itm.id, status: itm.status });
        }
      });
    });
    return map;
  }, [stagingOrders]);

  // Batches explicitly specified (locked) in the pasted Excel plan
  const importPlanLockedBatchesMap = useMemo(() => {
    const map = new Map<string, { rowIdx: number; orderNo: string }>();
    parsedPreviewItems.forEach((itm, idx) => {
      const b = String(itm.batch || "").trim().toUpperCase();
      if (b && b !== "-") {
        map.set(b, { rowIdx: idx, orderNo: itm.orderNo || importOrderNo || `#${idx + 1}` });
      }
    });
    return map;
  }, [parsedPreviewItems, importOrderNo]);

  // Batches currently selected by the user across all rows in the Import Modal
  const importSelectedBatchOwnerMap = useMemo(() => {
    const map = new Map<string, { rowIdx: number; orderNo: string }>();
    Object.entries(importSelectedBatches).forEach(([idxStr, batches]) => {
      const rowIdx = Number(idxStr);
      const ordNo = parsedPreviewItems[rowIdx]?.orderNo || importOrderNo || `#${rowIdx + 1}`;
      (batches || []).forEach((b) => {
        const clean = String(b || "").trim().toUpperCase();
        if (clean) map.set(clean, { rowIdx, orderNo: ordNo });
      });
    });
    return map;
  }, [importSelectedBatches, parsedPreviewItems, importOrderNo]);

  // Pre-compute strict & relaxed matching Stock candidates for every blank-Batch row in the Import Modal
  const importRowStockCandidatesMap = useMemo(() => {
    const map = new Map<
      number,
      { strict: StockBatchCandidate[]; relaxed: StockBatchCandidate[] }
    >();
    parsedPreviewItems.forEach((itm, idx) => {
      const hasPlanBatch = Boolean(itm.batch && itm.batch.trim() && itm.batch.trim() !== "-");
      if (hasPlanBatch) return;
      const qty = itm.coilQty && itm.coilQty > 0 ? itm.coilQty : 1;
      const criteria: PlanBatchMatchCriteria = {
        material: itm.material,
        certThickness: itm.certThickness,
        aiming: itm.aiming,
        width: itm.width,
        manufacturer: itm.manufacturer,
        autoSkin: itm.autoSkin,
        grade: itm.grade,
        plannedPerCoilWeightKg: itm.requirementQty > 0 ? itm.requirementQty / qty : undefined,
      };
      map.set(idx, {
        strict: findMatchingStockCoilsForPlanRow(criteria, stockBalanceAvailableCoils, {
          relaxed: false,
        }),
        relaxed: findMatchingStockCoilsForPlanRow(criteria, stockBalanceAvailableCoils, {
          relaxed: true,
        }),
      });
    });
    return map;
  }, [parsedPreviewItems, stockBalanceAvailableCoils]);

  const handleToggleImportBatchSelection = (
    rowIdx: number,
    batchCode: string,
    maxQty: number
  ) => {
    const clean = batchCode.trim().toUpperCase();
    if (!clean) return;
    setImportSelectedBatches((prev) => {
      const current = prev[rowIdx] || [];
      if (current.includes(clean)) {
        return { ...prev, [rowIdx]: current.filter((b) => b !== clean) };
      }
      if (current.length >= maxQty) {
        if (maxQty === 1) {
          return { ...prev, [rowIdx]: [clean] };
        }
        showToast(
          isThai
            ? `แถวนี้ต้องการจำนวน ${maxQty} ม้วน (เลือกครบแล้ว กรุณายกเลิกม้วนเดิมก่อนเปลี่ยน)`
            : `This row requires ${maxQty} coil(s). Deselect one before adding another.`,
          "warning"
        );
        return prev;
      }
      return { ...prev, [rowIdx]: [...current, clean] };
    });
  };

  const handleAutoPickImportBatches = () => {
    const used = new Set<string>();
    // Reserve plan-locked Batches & existing active staging Batches first
    importPlanLockedBatchesMap.forEach((_v, k) => used.add(k));
    reservedBatchesInStagingMap.forEach((_v, k) => used.add(k));

    const nextSelected: Record<number, string[]> = {};
    let pickedCount = 0;

    parsedPreviewItems.forEach((itm, idx) => {
      const hasPlanBatch = Boolean(itm.batch && itm.batch.trim() && itm.batch.trim() !== "-");
      if (hasPlanBatch) return;
      const qty = itm.coilQty && itm.coilQty > 0 ? itm.coilQty : 1;
      const existingPicked = (importSelectedBatches[idx] || []).filter((b) => !used.has(b));
      existingPicked.forEach((b) => used.add(b));
      const rowPicks = [...existingPicked];

      const strictCandidates = importRowStockCandidatesMap.get(idx)?.strict || [];
      for (const cand of strictCandidates) {
        if (rowPicks.length >= qty) break;
        const b = cand.coil.batch.trim().toUpperCase();
        if (!b || used.has(b)) continue;
        rowPicks.push(b);
        used.add(b);
        pickedCount++;
      }
      if (rowPicks.length > 0) {
        nextSelected[idx] = rowPicks;
      }
    });

    setImportSelectedBatches(nextSelected);
    playBeep(pickedCount > 0 ? "success" : "warning");
    showToast(
      pickedCount > 0
        ? isThai
          ? `เลือก Batch จากสต๊อกตรงตามเงื่อนไขอัตโนมัติ ${pickedCount} ม้วนแล้ว`
          : `Auto-picked ${pickedCount} matching coil(s) from stock`
        : isThai
        ? "ไม่มีม้วนสต๊อกตรงเงื่อนไขเพิ่มเติมให้เลือกอัตโนมัติ"
        : "No additional matching stock coils available to auto-pick",
      pickedCount > 0 ? "success" : "info"
    );
  };

  // Assign or clear a Stock Batch on a saved pending item in Tab 3 (- เตรียมเบิก)
  const handleAssignStockBatchToStagingItem = async (
    orderNo: string,
    itemId: string,
    coil: CoilStockRecord | null
  ) => {
    const targetOrd = stagingOrders.find(
      (o) => o.orderNo.toUpperCase() === orderNo.toUpperCase()
    );
    if (!targetOrd) return;

    const updatedItems = targetOrd.items.map((itm) => {
      if (itm.id !== itemId) return itm;
      if (!coil) {
        return {
          ...itm,
          batch: "",
          coilNo: "-",
          sourceLocation: "-",
        };
      }
      const cleanB = coil.batch.trim().toUpperCase();
      const loc = hasAssignedWarehouseLocation(coil.location) ? coil.location : "-";
      return {
        ...itm,
        batch: cleanB,
        coilNo: coil.coilNo && coil.coilNo !== "-" ? coil.coilNo : "-",
        sourceLocation: loc,
        weightKg: Number(coil.weightKg) > 0 ? Number(coil.weightKg) : itm.weightKg,
        storageLocation: coil.storageLocation || itm.storageLocation || "1101",
        isPlanLockedBatch: false,
      };
    });

    const updatedOrder: CoilStagingOrder = {
      ...targetOrd,
      items: updatedItems,
      updatedAt: new Date().toISOString(),
    };

    await saveCoilStagingOrderToCloud(updatedOrder);
    setStagingOrders((prev) =>
      prev.map((o) =>
        o.orderNo.toUpperCase() === updatedOrder.orderNo.toUpperCase() ? updatedOrder : o
      )
    );
    setBatchPickerTarget(null);
    playBeep("success");
    showToast(
      coil
        ? isThai
          ? `เลือก Batch ${coil.batch} ให้ใบสั่ง ${orderNo} เรียบร้อยแล้ว`
          : `Assigned Batch ${coil.batch} to Order ${orderNo}`
        : isThai
        ? `ยกเลิก Batch ในใบสั่ง ${orderNo} แล้ว`
        : `Cleared Batch assignment on Order ${orderNo}`,
      "success"
    );
  };

  // Memoized matching Stock Batch list for ALL stacked Pick List Orders of the selected machine (Tab 3: - เตรียมเบิก)
  // Does NOT depend on pendingDeleteBatchesByOrder -> clicking checkboxes has 0ms lag across all stacked orders
  const machineOrdersInlineBatchDataMap = useMemo(() => {
    const result = new Map<
      string,
      {
        ordKey: string;
        isRelaxed: boolean;
        hasEditablePending: boolean;
        allPlanLocked: boolean;
        rows: Array<{
          batch: string;
          weightKg: number;
          layout: string;
          conditionText: string;
          assignedItem?: CoilStagingItem;
          reservedOrderNo?: string;
          canRemove: boolean;
        }>;
        removableBatches: string[];
        plannedCoilQty: number;
        strictTotalCount: number;
        relaxedTotalCount: number;
        excludedCount: number;
      }
    >();
    if (activeMode !== "outbound" || machineFilteredOrders.length === 0) return result;

    // Cache matching stock coils per unique specKey across orders on this machine
    const strictSpecCache = new Map<string, StockBatchCandidate[]>();
    const relaxedSpecCache = new Map<string, StockBatchCandidate[]>();

    machineFilteredOrders.forEach((order) => {
      const ordKey = order.orderNo.toUpperCase();
      const isRelaxed = Boolean(inlineOrderRelaxedMap[ordKey]);
      const excludedSet = new Set(
        (order.excludedBatches || []).map((b) => String(b || "").trim().toUpperCase())
      );
      const hasEditablePending = order.items.some(
        (i) => i.status !== "issued" && !i.isPlanLockedBatch
      );
      const allPlanLocked =
        order.items.length > 0 &&
        order.items.every((i) => Boolean(i.isPlanLockedBatch));

      const strictByBatch = new Map<string, StockBatchCandidate>();
      const relaxedByBatch = new Map<string, StockBatchCandidate>();
      if (hasEditablePending) {
        const seenSpecKeys = new Set<string>();
        order.items
          .filter((i) => i.status !== "issued" && !i.isPlanLockedBatch)
          .forEach((itm) => {
            const specKey = [
              itm.material || "",
              itm.thickness || "",
              itm.aiming || "",
              itm.width || "",
              itm.manufacturer || "",
              itm.autoSkin || "",
              itm.grade || "",
            ].join("|");
            if (seenSpecKeys.has(specKey)) return;
            seenSpecKeys.add(specKey);

            let strictCands = strictSpecCache.get(specKey);
            let relaxedCands = relaxedSpecCache.get(specKey);
            if (!strictCands || !relaxedCands) {
              const criteria: PlanBatchMatchCriteria = {
                material: itm.material,
                certThickness: itm.thickness,
                aiming: itm.aiming,
                width: itm.width,
                manufacturer: itm.manufacturer,
                autoSkin: itm.autoSkin,
                grade: itm.grade,
                plannedPerCoilWeightKg: itm.weightKg,
              };
              strictCands = findMatchingStockCoilsForPlanRow(
                criteria,
                stockBalanceAvailableCoils,
                { relaxed: false }
              );
              relaxedCands = findMatchingStockCoilsForPlanRow(
                criteria,
                stockBalanceAvailableCoils,
                { relaxed: true }
              );
              strictSpecCache.set(specKey, strictCands);
              relaxedSpecCache.set(specKey, relaxedCands);
            }

            strictCands.forEach((cand) => {
              const bk = cand.coil.batch.trim().toUpperCase();
              if (excludedSet.has(bk)) return;
              const prev = strictByBatch.get(bk);
              if (!prev || cand.score > prev.score) strictByBatch.set(bk, cand);
            });
            relaxedCands.forEach((cand) => {
              const bk = cand.coil.batch.trim().toUpperCase();
              if (excludedSet.has(bk)) return;
              const prev = relaxedByBatch.get(bk);
              if (!prev || cand.score > prev.score) relaxedByBatch.set(bk, cand);
            });
          });
      }

      const activeCandidateList = Array.from(
        (isRelaxed ? relaxedByBatch : strictByBatch).values()
      ).sort((a, b) => b.score - a.score || a.coil.batch.localeCompare(b.coil.batch));

      const rows: Array<{
        batch: string;
        weightKg: number;
        layout: string;
        conditionText: string;
        assignedItem?: CoilStagingItem;
        reservedOrderNo?: string;
        canRemove: boolean;
      }> = [];
      const seenBatches = new Set<string>();

      // 1) Assigned Batches on this Order (unless excluded & editable)
      order.items.forEach((itm) => {
        const b = String(itm.batch || "").trim().toUpperCase();
        if (!b || b === "-" || seenBatches.has(b)) return;
        if (excludedSet.has(b) && !itm.isPlanLockedBatch && itm.status !== "issued") {
          return;
        }
        seenBatches.add(b);
        const stockRec = stockBalanceByBatchMap.get(b);
        const layoutVal =
          stockRec && hasAssignedWarehouseLocation(stockRec.location)
            ? stockRec.location
            : hasAssignedWarehouseLocation(itm.sourceLocation)
            ? itm.sourceLocation
            : "-";
        const isLocked = Boolean(
          itm.isPlanLockedBatch || itm.status === "issued"
        );
        rows.push({
          batch: b,
          weightKg:
            stockRec && Number(stockRec.weightKg) > 0
              ? Number(stockRec.weightKg)
              : Number(itm.weightKg || 0),
          layout: layoutVal,
          conditionText: stockRec?.conditionText || "-",
          assignedItem: itm,
          canRemove: !isLocked,
        });
      });

      // 2) Remaining matching Stock Batches
      activeCandidateList.forEach((cand) => {
        const b = cand.coil.batch.trim().toUpperCase();
        if (!b || seenBatches.has(b) || excludedSet.has(b)) return;
        seenBatches.add(b);
        const reserved = reservedBatchesInStagingMap.get(b);
        const reservedElsewhere =
          reserved && reserved.orderNo.toUpperCase() !== ordKey ? reserved.orderNo : undefined;
        rows.push({
          batch: b,
          weightKg: Number(cand.coil.weightKg || 0),
          layout: cand.hasWarehouseLocation ? cand.coil.location : "-",
          conditionText: cand.coil.conditionText || "-",
          reservedOrderNo: reservedElsewhere,
          canRemove: true,
        });
      });

      const plannedCoilQty =
        order.plannedCoilQty && order.plannedCoilQty > 0
          ? order.plannedCoilQty
          : order.items[0]?.coilQty && order.items[0].coilQty > 0
          ? order.items[0].coilQty
          : order.items.length;

      result.set(ordKey, {
        ordKey,
        isRelaxed,
        hasEditablePending,
        allPlanLocked,
        rows,
        removableBatches: rows.filter((r) => r.canRemove).map((r) => r.batch),
        plannedCoilQty,
        strictTotalCount: strictByBatch.size,
        relaxedTotalCount: relaxedByBatch.size,
        excludedCount: excludedSet.size,
      });
    });

    return result;
  }, [
    activeMode,
    machineFilteredOrders,
    inlineOrderRelaxedMap,
    stockBalanceAvailableCoils,
    stockBalanceByBatchMap,
    reservedBatchesInStagingMap,
  ]);

  // Instant synchronous toggle of a Batch checkbox for deletion review (zero delay)
  const handleTogglePendingDeleteBatch = (ordKey: string, batchCode: string) => {
    const clean = batchCode.trim().toUpperCase();
    if (!clean) return;
    setPendingDeleteBatchesByOrder((prev) => {
      const current = prev[ordKey] || [];
      const exists = current.includes(clean);
      const nextList = exists ? current.filter((b) => b !== clean) : [...current, clean];
      return { ...prev, [ordKey]: nextList };
    });
  };

  // Confirm deletion of all checked Batches for an Order (optimistic immediate UI update + background persist)
  const handleConfirmExcludeSelectedBatches = (
    order: CoilStagingOrder,
    batchCodes: string[]
  ) => {
    const ordKey = order.orderNo.toUpperCase();
    const toRemove = Array.from(
      new Set(batchCodes.map((b) => String(b || "").trim().toUpperCase()).filter(Boolean))
    );
    if (toRemove.length === 0) return;

    const lockedSet = new Set(
      order.items
        .filter((i) => i.isPlanLockedBatch || i.status === "issued")
        .map((i) => String(i.batch || "").trim().toUpperCase())
        .filter(Boolean)
    );
    const removable = toRemove.filter((b) => !lockedSet.has(b));
    if (removable.length === 0) return;

    const removeSet = new Set(removable);
    const nextExcluded = Array.from(
      new Set([...(order.excludedBatches || []).map((b) => b.toUpperCase()), ...removable])
    );

    const updatedItems = order.items.map((itm) => {
      const b = String(itm.batch || "").trim().toUpperCase();
      if (!removeSet.has(b)) return itm;
      const restoredPerCoilWeight =
        itm.plannedTotalWeightKg && itm.coilQty && itm.coilQty > 0
          ? Math.round(itm.plannedTotalWeightKg / itm.coilQty)
          : itm.weightKg;
      return {
        ...itm,
        batch: "",
        coilNo: "-",
        sourceLocation: "-",
        status: "pending" as const,
        weightKg: restoredPerCoilWeight,
      };
    });

    const nextFloorCandidates = Array.isArray(order.floorCandidateBatches)
      ? order.floorCandidateBatches.filter((c) => !removeSet.has(c.batch.toUpperCase()))
      : undefined;
    const nextFloorSelected = Array.isArray(order.floorSelectedBatches)
      ? order.floorSelectedBatches.filter((b) => !removeSet.has(b.toUpperCase()))
      : undefined;
    const prevConfirmedBatches = Array.isArray(order.officeConfirmedBatches)
      ? order.officeConfirmedBatches
      : [];
    const nextConfirmedBatches = prevConfirmedBatches.filter(
      (b) => !removeSet.has(b.toUpperCase())
    );
    const removedAnyConfirmed = nextConfirmedBatches.length !== prevConfirmedBatches.length;

    const updatedOrder: CoilStagingOrder = {
      ...order,
      items: updatedItems,
      excludedBatches: nextExcluded,
      floorCandidateBatches: nextFloorCandidates,
      floorSelectedBatches: nextFloorSelected,
      officeConfirmed: removedAnyConfirmed ? undefined : order.officeConfirmed,
      officeConfirmedAt: removedAnyConfirmed ? undefined : order.officeConfirmedAt,
      officeConfirmedBy: removedAnyConfirmed ? undefined : order.officeConfirmedBy,
      officeConfirmedBatches: removedAnyConfirmed ? undefined : order.officeConfirmedBatches,
      updatedAt: new Date().toISOString(),
    };

    // Optimistically update UI right away so delete feels instantaneous
    setPendingDeleteBatchesByOrder((prev) => ({ ...prev, [ordKey]: [] }));
    setFloorOrderLocked(ordKey, false);
    setStagingOrders((prev) =>
      prev.map((o) =>
        o.orderNo.toUpperCase() === ordKey ? updatedOrder : o
      )
    );
    playBeep("warning");
    showToast(
      isThai
        ? `ลบออกแล้ว ${removable.length} Batch จากรายการที่ใช้ได้ของใบสั่ง ${order.orderNo}`
        : `Removed ${removable.length} Batch(es) from Order ${order.orderNo}`,
      "info"
    );

    // Persist in background (saves to local cache immediately + Firestore coil_staging only)
    void saveCoilStagingOrderToCloud(updatedOrder, false);
  };

  // Restore all previously excluded Batches for an Order (optimistic immediate UI update)
  const handleRestoreExcludedBatchesForOrder = (order: CoilStagingOrder) => {
    if (!order.excludedBatches || order.excludedBatches.length === 0) return;
    const ordKey = order.orderNo.toUpperCase();
    const restoredCount = order.excludedBatches.length;
    const updatedOrder: CoilStagingOrder = {
      ...order,
      excludedBatches: [],
      updatedAt: new Date().toISOString(),
    };

    setPendingDeleteBatchesByOrder((prev) => ({ ...prev, [ordKey]: [] }));
    setFloorOrderLocked(ordKey, false);
    setStagingOrders((prev) =>
      prev.map((o) =>
        o.orderNo.toUpperCase() === ordKey ? updatedOrder : o
      )
    );
    playBeep("success");
    showToast(
      isThai
        ? `กู้คืน Batch ที่ลบออกแล้ว ${restoredCount} รายการกลับเข้าสู่ใบสั่ง ${order.orderNo}`
        : `Restored ${restoredCount} removed Batch(es) for Order ${order.orderNo}`,
      "success"
    );

    void saveCoilStagingOrderToCloud(updatedOrder, false);
  };

  // Build updated order payload sending remaining usable Batches to Shop Floor (หน้างาน)
  const buildOrderSentToFloorPayload = (order: CoilStagingOrder): CoilStagingOrder | null => {
    const ordKey = order.orderNo.toUpperCase();
    const inlineData = machineOrdersInlineBatchDataMap.get(ordKey);
    if (!inlineData) return null;

    const { timestamp } = formatNowTimestamp();
    const candidateSnapshots: CoilFloorCandidateBatch[] = inlineData.rows.map((r) => ({
      batch: r.batch,
      weightKg: r.weightKg,
      layout: r.layout || "-",
      conditionText: r.conditionText && r.conditionText !== "-" ? r.conditionText : undefined,
      isPlanLockedBatch: r.assignedItem?.isPlanLockedBatch ? true : undefined,
    }));
    const candidateSet = new Set(candidateSnapshots.map((c) => c.batch));

    const preservedFloorSelected = Array.from(
      new Set([
        ...(order.floorSelectedBatches || [])
          .map((b) => String(b || "").trim().toUpperCase())
          .filter((b) => candidateSet.has(b)),
        ...order.items
          .filter((i) => i.isPlanLockedBatch || i.status === "issued")
          .map((i) => String(i.batch || "").trim().toUpperCase())
          .filter((b) => b && candidateSet.has(b)),
      ])
    );

    return {
      ...order,
      status: "in_progress",
      plannedCoilQty: inlineData.plannedCoilQty,
      sentToFloor: true,
      sentToFloorAt: timestamp,
      floorCandidateBatches: candidateSnapshots,
      floorSelectedBatches: preservedFloorSelected.length > 0 ? preservedFloorSelected : undefined,
      officeConfirmed: undefined,
      officeConfirmedAt: undefined,
      officeConfirmedBy: undefined,
      officeConfirmedBatches: undefined,
      updatedAt: new Date().toISOString(),
    };
  };

  // Send a single Pick List Order's remaining filtered Batches to Shop Floor (หน้างาน / จ่ายออก)
  const handleSendOrderToFloor = (order: CoilStagingOrder) => {
    const updatedOrder = buildOrderSentToFloorPayload(order);
    if (!updatedOrder) return;
    const ordKey = order.orderNo.toUpperCase();
    const candidateCount = updatedOrder.floorCandidateBatches?.length || 0;

    if (candidateCount === 0) {
      playBeep("warning");
      showToast(
        isThai
          ? `ใบสั่ง ${order.orderNo} ไม่มี Batch คงเหลือสำหรับส่งให้หน้างาน`
          : `Order ${order.orderNo} has no remaining Batches to send`,
        "warning"
      );
      return;
    }

    setPendingDeleteBatchesByOrder((prev) => ({ ...prev, [ordKey]: [] }));
    setFloorOrderLocked(ordKey, false);
    setUnlockedConfirmedOrdersMap((prev) => {
      if (!prev[ordKey]) return prev;
      const next = { ...prev };
      delete next[ordKey];
      return next;
    });
    setStagingOrders((prev) =>
      prev.map((o) => (o.orderNo.toUpperCase() === ordKey ? updatedOrder : o))
    );
    playBeep("success");
    showToast(
      isThai
        ? `ส่ง ${candidateCount} Batch ของใบสั่ง ${order.orderNo} ไปให้หน้างานเลือก (เครื่อง ${order.machineId}) เรียบร้อยแล้ว`
        : `Sent ${candidateCount} Batch(es) of Order ${order.orderNo} to Shop Floor (${order.machineId})`,
      "success"
    );

    void saveCoilStagingOrderToCloud(updatedOrder, false);
    onLogTransaction?.(
      `Sent ${candidateCount} usable Batches of Order ${order.orderNo} to Shop Floor (${order.machineId})`,
      order.orderNo,
      "Completed"
    );
  };

  // Build snapshot lookup for Office confirmation of floor-selected Batches
  const buildOfficeConfirmSnapshotMap = (
    order: CoilStagingOrder,
    batches: string[]
  ): Map<string, OfficeConfirmBatchSnapshot> => {
    const ordKey = order.orderNo.toUpperCase();
    const inlineData = machineOrdersInlineBatchDataMap.get(ordKey);
    const inlineRowByBatch = new Map(
      (inlineData?.rows || []).map((r) => [r.batch.trim().toUpperCase(), r])
    );
    const snapshotByBatch = new Map<string, OfficeConfirmBatchSnapshot>();

    batches.forEach((batchCode) => {
      const stockRec = stockBalanceByBatchMap.get(batchCode);
      const inlineRow = inlineRowByBatch.get(batchCode);
      const enriched = enrichBatchFromCoilStockOrSap(batchCode);

      const weightKg =
        stockRec && Number(stockRec.weightKg) > 0
          ? Number(stockRec.weightKg)
          : inlineRow && inlineRow.weightKg > 0
          ? inlineRow.weightKg
          : enriched.weightKg;

      const layout =
        stockRec && hasAssignedWarehouseLocation(stockRec.location)
          ? stockRec.location
          : inlineRow?.layout && inlineRow.layout !== "-"
          ? inlineRow.layout
          : enriched.sourceLocation || "-";

      const conditionText =
        stockRec?.conditionText ||
        (inlineRow?.conditionText && inlineRow.conditionText !== "-"
          ? inlineRow.conditionText
          : undefined);

      snapshotByBatch.set(batchCode, {
        weightKg,
        layout,
        conditionText,
        isPlanLockedBatch: inlineRow?.assignedItem?.isPlanLockedBatch ? true : undefined,
        coilNo: stockRec?.coilNo || enriched.coilNo,
        grade: stockRec?.grade || enriched.grade,
        thickness: stockRec?.certThickness || enriched.thickness,
        width: stockRec?.width || enriched.width,
        materialNo: stockRec?.materialNo || enriched.materialNo,
        manufacturer: stockRec?.manufacturer,
        description: enriched.description,
        storageLocation: enriched.storageLocation,
      });
    });

    return snapshotByBatch;
  };

  // Office confirms Shop Floor's returned Batches and sends ONLY those confirmed Batches back to จ่ายออก
  const handleOfficeConfirmOrderToFloor = (order: CoilStagingOrder) => {
    const pendingBatches = getPendingOfficeConfirmBatches(order);
    if (pendingBatches.length === 0) {
      playBeep("warning");
      showToast(
        isThai
          ? `ใบสั่ง ${order.orderNo} ยังไม่มี Batch ที่หน้างานเลือกส่งกลับมาให้ยืนยัน`
          : `Order ${order.orderNo} has no Floor-selected Batches to confirm`,
        "warning"
      );
      return;
    }

    const { timestamp } = formatNowTimestamp();
    const snapshotByBatch = buildOfficeConfirmSnapshotMap(order, pendingBatches);
    const confirmedOrder = buildOfficeConfirmedOrderPayload(order, {
      timestamp,
      confirmedBy: "Office",
      snapshotByBatch,
    });
    if (!confirmedOrder) return;

    const ordKey = order.orderNo.toUpperCase();
    const confirmedCount = confirmedOrder.officeConfirmedBatches?.length || 0;

    setPendingDeleteBatchesByOrder((prev) => ({ ...prev, [ordKey]: [] }));
    setUnlockedConfirmedOrdersMap((prev) => {
      if (!prev[ordKey]) return prev;
      const next = { ...prev };
      delete next[ordKey];
      return next;
    });
    setFloorSelectedDraftByOrder((prev) => {
      const next = { ...prev };
      delete next[ordKey];
      return next;
    });
    setStagingOrders((prev) =>
      prev.map((o) => (o.orderNo.toUpperCase() === ordKey ? confirmedOrder : o))
    );

    playBeep("success");
    showToast(
      isThai
        ? `Office ยืนยัน ${confirmedCount} Batch ของใบสั่ง ${order.orderNo} กลับไปหน้าจ่ายออกเรียบร้อยแล้ว (เหลือเฉพาะ Batch ที่ยืนยัน)`
        : `Office confirmed ${confirmedCount} Batch(es) for Order ${order.orderNo} back to Shop Floor`,
      "success"
    );

    void saveCoilStagingOrderToCloud(confirmedOrder, false);
    onLogTransaction?.(
      `Office confirmed ${confirmedCount} Batch(es) for Order ${order.orderNo} (${order.machineId}) back to Shop Floor`,
      order.orderNo,
      "Completed"
    );
  };

  // Office confirms ALL pending Floor-returned Pick List Orders for the currently selected machine
  const handleOfficeConfirmAllMachineOrdersToFloor = () => {
    const { timestamp } = formatNowTimestamp();
    const confirmedOrders: CoilStagingOrder[] = [];

    machineFilteredOrders.forEach((ord) => {
      if (isOrderOfficeConfirmed(ord)) return;
      const pendingBatches = getPendingOfficeConfirmBatches(ord);
      if (pendingBatches.length === 0) return;
      const snapshotByBatch = buildOfficeConfirmSnapshotMap(ord, pendingBatches);
      const payload = buildOfficeConfirmedOrderPayload(ord, {
        timestamp,
        confirmedBy: "Office",
        snapshotByBatch,
      });
      if (payload) confirmedOrders.push(payload);
    });

    if (confirmedOrders.length === 0) {
      playBeep("warning");
      showToast(
        isThai
          ? `ไม่มีใบสั่งที่หน้างานส่ง Batch กลับมารอ Office ยืนยันสำหรับเครื่อง ${selectedMachineId}`
          : `No Floor-returned orders pending Office confirmation for ${selectedMachineId}`,
        "warning"
      );
      return;
    }

    const updatedByOrder = new Map(confirmedOrders.map((o) => [o.orderNo.toUpperCase(), o]));
    setStagingOrders((prev) =>
      prev.map((o) => updatedByOrder.get(o.orderNo.toUpperCase()) || o)
    );
    setFloorSelectedDraftByOrder((prev) => {
      const next = { ...prev };
      confirmedOrders.forEach((o) => {
        delete next[o.orderNo.toUpperCase()];
      });
      return next;
    });

    const totalConfirmedBatches = confirmedOrders.reduce(
      (sum, o) => sum + (o.officeConfirmedBatches?.length || 0),
      0
    );
    playBeep("success");
    showToast(
      isThai
        ? `Office ยืนยัน ${confirmedOrders.length} ใบสั่ง (${totalConfirmedBatches} Batch) กลับไปหน้าจ่ายออกของเครื่อง ${selectedMachineId} เรียบร้อยแล้ว`
        : `Office confirmed ${confirmedOrders.length} Order(s) (${totalConfirmedBatches} Batches) back to Shop Floor for ${selectedMachineId}`,
      "success"
    );

    void batchSaveCoilStagingOrdersToCloud(confirmedOrders);
    onLogTransaction?.(
      `Office confirmed ${confirmedOrders.length} Orders (${totalConfirmedBatches} Batches) for Machine ${selectedMachineId}`,
      selectedMachineId,
      "Completed"
    );
  };

  // Send ALL stacked Pick List Orders for the currently selected machine to Shop Floor (หน้างาน)
  // Preserves already Office-confirmed orders so batch-sending new orders never undoes confirmation.
  const handleSendAllMachineOrdersToFloor = () => {
    const updatedList: CoilStagingOrder[] = [];
    const changedToWrite: CoilStagingOrder[] = [];
    machineFilteredOrders.forEach((ord) => {
      if (isOrderOfficeConfirmed(ord)) return;
      const payload = buildOrderSentToFloorPayload(ord);
      if (payload && (payload.floorCandidateBatches?.length || 0) > 0) {
        updatedList.push(payload);
        const prevCandidatesKey = JSON.stringify(ord.floorCandidateBatches || []);
        const nextCandidatesKey = JSON.stringify(payload.floorCandidateBatches || []);
        const prevSelectedKey = JSON.stringify(ord.floorSelectedBatches || []);
        const nextSelectedKey = JSON.stringify(payload.floorSelectedBatches || []);
        if (
          !ord.sentToFloor ||
          prevCandidatesKey !== nextCandidatesKey ||
          prevSelectedKey !== nextSelectedKey
        ) {
          changedToWrite.push(payload);
        }
      }
    });

    if (updatedList.length === 0) {
      playBeep("warning");
      showToast(
        isThai
          ? `ไม่มีใบสั่งที่รอส่งให้หน้างานของเครื่อง ${selectedMachineId}`
          : `No pending orders with usable Batches to send for ${selectedMachineId}`,
        "warning"
      );
      return;
    }

    if (changedToWrite.length === 0) {
      showToast(
        isThai
          ? `ทุกใบสั่งของเครื่อง ${selectedMachineId} ถูกส่งให้หน้างานครบถ้วนแล้ว (ไม่มีรายการเปลี่ยนแปลง)`
          : `All orders for ${selectedMachineId} are already up-to-date on Shop Floor`,
        "info"
      );
      return;
    }

    const updatedByOrder = new Map(changedToWrite.map((o) => [o.orderNo.toUpperCase(), o]));
    setStagingOrders((prev) =>
      prev.map((o) => updatedByOrder.get(o.orderNo.toUpperCase()) || o)
    );
    const totalBatchesSent = changedToWrite.reduce(
      (sum, o) => sum + (o.floorCandidateBatches?.length || 0),
      0
    );
    playBeep("success");
    showToast(
      isThai
        ? `ส่ง ${changedToWrite.length} ใบสั่งที่อัปเดต (${totalBatchesSent} Batch) ไปให้หน้างานเลือกที่เครื่อง ${selectedMachineId} เรียบร้อยแล้ว`
        : `Sent ${changedToWrite.length} updated Order(s) (${totalBatchesSent} Batches) to Shop Floor for ${selectedMachineId}`,
      "success"
    );

    void batchSaveCoilStagingOrdersToCloud(changedToWrite);
  };

  // Helper: locked Batches on Shop Floor (issued or plan-locked cannot be unchecked)
  const getFloorLockedBatchesForOrder = (order: CoilStagingOrder): Set<string> => {
    const locked = new Set<string>();
    order.items.forEach((i) => {
      const b = String(i.batch || "").trim().toUpperCase();
      if (b && (i.status === "issued" || i.isPlanLockedBatch)) {
        locked.add(b);
      }
    });
    (order.floorCandidateBatches || []).forEach((c) => {
      if (c.isPlanLockedBatch) {
        const b = String(c.batch || "").trim().toUpperCase();
        if (b) locked.add(b);
      }
    });
    return locked;
  };

  // Helper: current effective selected Batches on Shop Floor (zero-lag local draft OR saved floorSelectedBatches)
  const getFloorEffectiveSelectedBatches = (order: CoilStagingOrder): string[] => {
    const ordKey = order.orderNo.toUpperCase();
    const lockedSet = getFloorLockedBatchesForOrder(order);
    const base =
      floorSelectedDraftByOrder[ordKey] !== undefined
        ? floorSelectedDraftByOrder[ordKey]
        : order.floorSelectedBatches || [];
    return Array.from(
      new Set([
        ...Array.from(lockedSet),
        ...base.map((b) => String(b || "").trim().toUpperCase()).filter(Boolean),
      ])
    );
  };

  // Instant synchronous Checkbox toggle on Shop Floor (หน้างาน) — NO upper limit (can exceed plannedCoilQty!)
  const handleToggleFloorSelectBatch = (order: CoilStagingOrder, batchCode: string) => {
    const ordKey = order.orderNo.toUpperCase();
    if (isOrderOfficeConfirmed(order) || floorConfirmedLockedMap[ordKey]) return;
    const clean = batchCode.trim().toUpperCase();
    if (!clean) return;
    const lockedSet = getFloorLockedBatchesForOrder(order);
    if (lockedSet.has(clean)) return;

    setFloorSelectedDraftByOrder((prev) => {
      const current =
        prev[ordKey] !== undefined
          ? prev[ordKey]
          : Array.from(
              new Set([
                ...Array.from(lockedSet),
                ...(order.floorSelectedBatches || []).map((b) => b.toUpperCase()),
              ])
            );
      const exists = current.includes(clean);
      const nextList = exists ? current.filter((b) => b !== clean) : [...current, clean];
      return { ...prev, [ordKey]: nextList };
    });
  };

  // Instant Select-All / Clear-All on Shop Floor (หน้างาน)
  const handleToggleAllFloorSelectBatches = (
    order: CoilStagingOrder,
    selectableBatches: string[],
    selectAll: boolean
  ) => {
    const ordKey = order.orderNo.toUpperCase();
    if (isOrderOfficeConfirmed(order) || floorConfirmedLockedMap[ordKey]) return;
    const lockedList = Array.from(getFloorLockedBatchesForOrder(order));
    setFloorSelectedDraftByOrder((prev) => ({
      ...prev,
      [ordKey]: selectAll
        ? Array.from(new Set([...lockedList, ...selectableBatches]))
        : lockedList,
    }));
  };

  // Confirm Shop Floor (หน้างาน) Batch selection — allows selecting MORE than plannedCoilQty!
  const handleConfirmFloorSelectedBatches = (
    order: CoilStagingOrder,
    candidateRows: Array<{
      batch: string;
      weightKg: number;
      layout: string;
      conditionText: string;
      isPlanLockedBatch?: boolean;
    }>
  ) => {
    const ordKey = order.orderNo.toUpperCase();
    const candidateByBatch = new Map(
      candidateRows.map((c) => [c.batch.trim().toUpperCase(), c])
    );
    const effectiveSelected = getFloorEffectiveSelectedBatches(order).filter((b) =>
      candidateByBatch.has(b) ||
      order.items.some((i) => i.batch.toUpperCase() === b && i.status === "issued")
    );

    const plannedQty =
      order.plannedCoilQty && order.plannedCoilQty > 0
        ? order.plannedCoilQty
        : order.items[0]?.coilQty && order.items[0].coilQty > 0
        ? order.items[0].coilQty
        : Math.max(1, order.items.length);

    const floorCheck = validateFloorBatchSelection(effectiveSelected.length, plannedQty);
    if (!floorCheck.isValid) {
      playBeep("warning");
      showToast(
        isThai
          ? `เลือก Batch ไม่ครบจำนวนเบิก (เลือกแล้ว ${floorCheck.selectedCount}/${floorCheck.plannedQty} ม้วน · ขาดอีก ${floorCheck.missingCount} ม้วน) กรุณาเลือกให้ครบก่อนยืนยัน`
          : `Incomplete batch selection (${floorCheck.selectedCount}/${floorCheck.plannedQty} · missing ${floorCheck.missingCount}). Please select enough batches before confirming.`,
        "warning"
      );
      return;
    }

    const templateItem = order.items[0];
    const existingItemByBatch = new Map<string, CoilStagingItem>();
    order.items.forEach((itm) => {
      const b = String(itm.batch || "").trim().toUpperCase();
      if (b && b !== "-") existingItemByBatch.set(b, itm);
    });

    const { timestamp } = formatNowTimestamp();
    const nextItems: CoilStagingItem[] = [];

    if (effectiveSelected.length > 0) {
      effectiveSelected.forEach((batchCode, idx) => {
        const existing = existingItemByBatch.get(batchCode);
        const cand = candidateByBatch.get(batchCode);
        const stockRec = stockBalanceByBatchMap.get(batchCode);
        const enriched = enrichBatchFromCoilStockOrSap(batchCode);
        const weightVal =
          stockRec && Number(stockRec.weightKg) > 0
            ? Number(stockRec.weightKg)
            : cand && cand.weightKg > 0
            ? cand.weightKg
            : existing && Number(existing.weightKg) > 0
            ? Number(existing.weightKg)
            : enriched.weightKg;
        const locVal =
          stockRec && hasAssignedWarehouseLocation(stockRec.location)
            ? stockRec.location
            : cand?.layout && cand.layout !== "-"
            ? cand.layout
            : existing?.sourceLocation && existing.sourceLocation !== "-"
            ? existing.sourceLocation
            : enriched.sourceLocation || "-";

        const isExtra = idx + 1 > plannedQty;
        const slotLabel = isExtra
          ? `เสริม +${idx + 1 - plannedQty}`
          : `${idx + 1}/${plannedQty}`;

        if (existing) {
          nextItems.push({
            ...existing,
            batch: batchCode,
            weightKg: weightVal,
            sourceLocation: locVal,
            bomItem: slotLabel,
            status: existing.status === "issued" ? "issued" : "staged",
            stagedAt: existing.stagedAt || timestamp,
          });
        } else {
          nextItems.push({
            id: `CSI-${order.orderNo}-FLR-${batchCode}-${idx + 1}`,
            batch: batchCode,
            coilNo: stockRec?.coilNo || enriched.coilNo || "-",
            grade: templateItem?.grade && templateItem.grade !== "-"
              ? templateItem.grade
              : stockRec?.grade || enriched.grade || "-",
            thickness: templateItem?.thickness && templateItem.thickness !== "-"
              ? templateItem.thickness
              : stockRec?.certThickness || enriched.thickness || "-",
            width: templateItem?.width && templateItem.width !== "-"
              ? templateItem.width
              : stockRec?.width || enriched.width || "-",
            weightKg: weightVal,
            sourceLocation: locVal,
            status: "staged",
            stagedAt: timestamp,
            description: templateItem?.description || enriched.description || "-",
            material: templateItem?.material || stockRec?.materialNo || enriched.materialNo,
            bomItem: slotLabel,
            unit: templateItem?.unit || "KG",
            storageLocation: templateItem?.storageLocation || enriched.storageLocation || "1101",
            aiming: templateItem?.aiming,
            coilQty: plannedQty,
            plannedTotalWeightKg: templateItem?.plannedTotalWeightKg,
            manufacturer: templateItem?.manufacturer || stockRec?.manufacturer,
            autoSkin: templateItem?.autoSkin,
            customer: templateItem?.customer,
            customerWeightKg: templateItem?.customerWeightKg,
            remark: templateItem?.remark,
            whStatus: templateItem?.whStatus,
            isPlanLockedBatch: cand?.isPlanLockedBatch ? true : undefined,
          });
        }
      });
    } else if (templateItem) {
      // Keep open pending slot(s) if floor cleared all selections
      for (let i = 0; i < plannedQty; i++) {
        nextItems.push({
          ...templateItem,
          id: `CSI-${order.orderNo}-OPEN-${i + 1}`,
          batch: "",
          coilNo: "-",
          sourceLocation: "-",
          status: "pending",
          stagedAt: undefined,
          issuedAt: undefined,
          bomItem: plannedQty > 1 ? `${i + 1}/${plannedQty}` : "1/1",
          isPlanLockedBatch: false,
        });
      }
    }

    const updatedOrder: CoilStagingOrder = {
      ...order,
      status:
        nextItems.length > 0 && nextItems.every((i) => i.status === "issued")
          ? "completed"
          : "in_progress",
      plannedCoilQty: plannedQty,
      items: nextItems,
      floorSelectedBatches: effectiveSelected,
      officeConfirmed: undefined,
      officeConfirmedAt: undefined,
      officeConfirmedBy: undefined,
      officeConfirmedBatches: undefined,
      updatedAt: new Date().toISOString(),
    };

    // Clear dirty draft, lock confirmed order on จ่ายออก until edited from - เตรียมเบิก
    setFloorSelectedDraftByOrder((prev) => {
      const next = { ...prev };
      delete next[ordKey];
      return next;
    });
    setFloorOrderLocked(ordKey, true);
    setStagingOrders((prev) =>
      prev.map((o) => (o.orderNo.toUpperCase() === ordKey ? updatedOrder : o))
    );

    const overCount = Math.max(0, effectiveSelected.length - plannedQty);
    playBeep("success");
    showToast(
      isThai
        ? `หน้างานยืนยันเลือก ${effectiveSelected.length} Batch สำหรับ Order ${order.orderNo} เรียบร้อย${
            overCount > 0 ? ` (เลือกเกินจำนวนเบิก +${overCount} ม้วน)` : ""
          }`
        : `Floor confirmed ${effectiveSelected.length} Batch(es) for Order ${order.orderNo}`,
      "success"
    );

    void saveCoilStagingOrderToCloud(updatedOrder, false);
    onLogTransaction?.(
      `Shop Floor selected ${effectiveSelected.length} Batch(es) for Order ${order.orderNo} (${order.machineId})`,
      order.orderNo,
      "Completed"
    );
  };

  const stockBalanceTotalWeightKg = useMemo(
    () => stockBalanceActiveCoils.reduce((sum, c) => sum + (Number(c.weightKg) || 0), 0),
    [stockBalanceActiveCoils]
  );
  const stockBalanceTotalTons = useMemo(
    () => Number((stockBalanceTotalWeightKg / 1000).toFixed(2)),
    [stockBalanceTotalWeightKg]
  );

  const stockAvailableGrades = useMemo(() => {
    const set = new Set<string>(COMMON_GRADES);
    stockBalanceRecords.forEach((c) => {
      const g = String(c.grade || "").trim().toUpperCase();
      if (g && g !== "-") set.add(g);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [stockBalanceRecords]);

  useEffect(() => {
    onStockSummaryChangeRef.current?.(stockBalanceRecords);
  }, [stockBalanceRecords]);

  useEffect(() => {
    setStockPage(1);
  }, [stockStatusFilter, stockBayFilter, stockGradeFilter, stockSearch]);

  const filteredStockRows = useMemo(() => {
    return stockBalanceRecords.filter((c) => {
      if (stockStatusFilter === "ACTIVE") {
        if (c.status === "issued") return false;
      } else if (stockStatusFilter !== "ALL") {
        if (resolveCoilStockDisplayStatus(c) !== stockStatusFilter) return false;
      }
      if (stockBayFilter !== "ALL" && c.location.toUpperCase() !== stockBayFilter.toUpperCase()) {
        return false;
      }
      if (stockGradeFilter !== "ALL" && c.grade.toUpperCase() !== stockGradeFilter.toUpperCase()) {
        return false;
      }
      if (stockSearch.trim()) {
        const q = stockSearch.trim().toLowerCase();
        const hay = `${c.batch} ${c.coilNo} ${c.grade} ${c.certThickness} ${c.targetThickness || ""} ${c.width} ${c.location} ${c.manufacturer} ${c.materialNo || ""} ${c.description || ""} ${c.skinpass || ""} ${c.storageLocation || ""} ${c.conditionText || ""} ${c.heatNo || ""} ${c.usageType || ""} ${c.orderNo || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stockBalanceRecords, stockStatusFilter, stockBayFilter, stockGradeFilter, stockSearch]);

  const handleExportStockExcel = () => {
    const exportRows = filteredStockRows.map((c, i) => ({
      "ลำดับ (No.)": i + 1,
      "Material No.": c.materialNo || "-",
      "Batch": c.batch,
      "หนา Certificated.": c.certThickness,
      "กว้าง": c.width,
      "น้ำหนักต่อชิ้น": c.pieceWeightKg || c.weightKg || 0,
      "Text สภาพสินค้า": c.conditionText || c.remark || "-",
      "Grade": c.grade,
      "ผู้ผลิต": c.manufacturer,
      "HEAT NO.": c.heatNo || "-",
      "หมายเลขคอยล์": c.coilNo,
      "Storage Location": c.storageLocation || "-",
      "Discription": c.description || "-",
      "ความหนาเป้าหมาย": c.targetThickness || c.certThickness,
      "นน. ชั่งจริง": c.actualWeightKg || 0,
      "Unrestricted": c.weightKg,
      "ประเภทการใช้งาน": c.usageType || "",
      "สถานที่จัดเก็บ (Layout อาคาร/แถว)": c.location,
      "Layout เดิม": c.previousLocation || "-",
      "สถานะ (Status)": getCoilStockDisplayStatusLabel(c, true),
      "วันเวลาสแกนล่าสุด": c.scanTimestamp,
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Coil_Stock");
    XLSX.writeFile(wb, `TMT_Coil_Stock_${formatNowTimestamp().dateYmd}.xlsx`);
  };

  // ============================================================================
  // Handlers for SAP Stock Upload & Sync (coil_sap_chunks + coil_stock)
  // Supports multi-file queue (e.g. HC + STL) & consecutive Append/Merge uploads
  // ============================================================================
  const parsedSapTextItems = useMemo(() => {
    if (!sapRawText.trim()) return [];
    return parseRawCoilSapText(sapRawText);
  }, [sapRawText]);

  const parsedSapPreviewItems = useMemo(() => {
    const dedup = new Map<string, CoilSapMasterItem>();
    for (const qf of sapQueuedFiles) {
      for (const itm of qf.items) {
        const key = String(itm.batch || "").trim().toUpperCase();
        if (key) dedup.set(key, itm);
      }
    }
    for (const itm of parsedSapTextItems) {
      const key = String(itm.batch || "").trim().toUpperCase();
      if (key) dedup.set(key, itm);
    }
    return Array.from(dedup.values());
  }, [sapQueuedFiles, parsedSapTextItems]);

  const sapQueuedSourceLabel = useMemo(() => {
    const names = sapQueuedFiles.map((f) => f.fileName);
    if (parsedSapTextItems.length > 0) {
      names.push(isThai ? "ตารางที่วาง" : "Paste/Table");
    }
    return names.length > 0 ? names.join(" + ") : "Paste/Table";
  }, [sapQueuedFiles, parsedSapTextItems.length, isThai]);

  const parseSingleSapFile = async (file: File): Promise<CoilSapMasterItem[]> => {
    const lower = file.name.toLowerCase();
    const buffer = await file.arrayBuffer();
    const uint8 = new Uint8Array(buffer);
    let parsed: CoilSapMasterItem[] = [];

    const isExcelExt = /\.(xlsx|xls|xlsm|xlsb|ods)$/i.test(lower);
    if (isExcelExt) {
      try {
        const workbook = XLSX.read(uint8, { type: "array" });
        parsed = parseCoilSapWorkbook(workbook);
      } catch (xlsxErr) {
        console.warn("XLSX binary read failed, trying text/HTML fallback:", xlsxErr);
      }

      // Fallback for SAP .xls exports that are actually HTML tables or UTF-16/Windows-874/UTF-8 TSV
      if (parsed.length === 0) {
        const textFallback = decodeCoilSapBuffer(buffer);
        parsed = parseRawCoilSapText(textFallback);
      }
    } else {
      const text = decodeCoilSapBuffer(buffer);
      parsed = parseRawCoilSapText(text);

      // If user renamed an Excel file to .csv/.txt, try XLSX binary read as fallback
      if (parsed.length === 0) {
        try {
          const workbook = XLSX.read(uint8, { type: "array" });
          parsed = parseCoilSapWorkbook(workbook);
        } catch {
          // ignore binary fallback error
        }
      }
    }
    return parsed;
  };

  const executeCoilSapImport = async (parsedItems: CoilSapMasterItem[], sourceLabel: string) => {
    if (!parsedItems || parsedItems.length === 0) {
      playBeep("warning");
      Swal.fire({
        icon: "warning",
        title: isThai ? "ไม่พบข้อมูลที่ถูกต้องจากระบบ SAP" : "No valid SAP rows detected",
        text: isThai
          ? "กรุณาตรวจสอบว่าไฟล์หรือข้อมูลที่วางมีคอลัมน์ Batch / น้ำหนัก / สเปคเหล็กม้วนครบถ้วน"
          : "Please check that your file or pasted data contains valid SAP columns (Batch, Weight, Spec).",
      });
      return;
    }

    const isAppendMode = sapUploadMode === "append" && coilSapMap.size > 0;

    setIsSapProcessing(true);
    setSapTotalCount(parsedItems.length);
    setSapProcessedCount(0);
    setSapCurrentStep(1);
    setSapProgress(15);

    try {
      await new Promise((r) => setTimeout(r, 150));
      setSapCurrentStep(2);
      setSapProgress(35);
      setSapProcessedCount(Math.round(parsedItems.length * 0.35));

      // Build final SAP Master map (append merges with existing HC/STL items; replace starts fresh)
      const nextMap = new Map<string, CoilSapMasterItem>(isAppendMode ? coilSapMap : undefined);
      parsedItems.forEach((itm) => {
        const key = String(itm.batch || "").trim().toUpperCase();
        if (key) nextMap.set(key, { ...itm, batch: key });
      });
      const masterItemsToSave = Array.from(nextMap.values());

      await new Promise((r) => setTimeout(r, 150));
      setSapCurrentStep(3);
      setSapProgress(60);
      const chunksSaved = await saveCoilSapChunksToCloud(masterItemsToSave);

      setSapCurrentStep(4);
      setSapProgress(82);
      setSapProcessedCount(Math.round(parsedItems.length * 0.85));

      // Only write the newly uploaded items to coil_stock (preserving all prior HC/STL records & saving quota)
      const { updatedCount, insertedCount, writtenRecords, committedCount, failedCount } =
        await importCoilSapStockToCloud({
          sapItems: parsedItems,
          existingStock: coilStock,
          createMissingStock: createMissingStockOnSapImport,
        });

      setCoilSapMap(nextMap);
      setCoilSapChunkCount(chunksSaved);

      // Update coilStock React state immediately so newly imported rows appear without waiting for a reload
      if (writtenRecords.length > 0) {
        setCoilStock((prev) => {
          const merged = new Map<string, CoilStockRecord>();
          prev.forEach((rec) => {
            const k = String(rec.batch || "").trim().toUpperCase();
            if (k) merged.set(k, rec);
          });
          writtenRecords.forEach((rec) => {
            const k = String(rec.batch || "").trim().toUpperCase();
            if (k) merged.set(k, rec);
          });
          const nextList = Array.from(merged.values()).sort((a, b) =>
            String(b.scanTimestamp || "").localeCompare(String(a.scanTimestamp || ""))
          );
          return nextList;
        });
      }

      setSapProcessedCount(parsedItems.length);
      setSapProgress(100);

      if (!isCloudRealtime && committedCount > 0 && failedCount === 0) {
        setManualRefreshTick((t) => t + 1);
      }

      onLogTransaction?.(
        `SAP Coil Stock Upload [${isAppendMode ? "Append" : "Replace"}] (${sourceLabel}): ${parsedItems.length} rows (New: ${insertedCount}, Updated: ${updatedCount}, Cloud Committed: ${committedCount}, Total SAP: ${nextMap.size})`,
        `SAP-${parsedItems.length}`,
        "Completed"
      );

      await new Promise((r) => setTimeout(r, 250));
      setIsSapProcessing(false);
      setIsSapModalOpen(false);
      setSapRawText("");
      setSapQueuedFiles([]);
      playBeep("success");

      const result = await Swal.fire({
        icon: failedCount > 0 ? "warning" : "success",
        title:
          failedCount > 0
            ? isThai
              ? "บันทึก SAP Master สำเร็จ (บางส่วนรอซิงค์ coil_stock)"
              : "SAP Master Saved (Partial coil_stock Sync)"
            : isThai
            ? "อัปโหลดและจับคู่สต็อก SAP สำเร็จ"
            : "SAP Stock Merge Completed",
        html: isThai
          ? `<div style="text-align:left;font-size:13px;line-height:1.75;">
              <div>• แหล่งข้อมูลรอบนี้: <b>${sourceLabel}</b></div>
              <div>• โหมดการนำเข้า: <b style="color:${isAppendMode ? "#0284c7" : "#d97706"};">${
                isAppendMode ? "เพิ่มสะสมต่อจากข้อมูลเดิม (Append / Merge)" : "แทนที่ SAP Master เดิม (Replace)"
              }</b></div>
              <div>• นำเข้ารอบนี้: <b>${parsedItems.length.toLocaleString()}</b> รายการ (อัปเดต <b style="color:#0284c7;">${updatedCount.toLocaleString()}</b> / เพิ่มใหม่ <b style="color:#10b981;">${insertedCount.toLocaleString()}</b>)</div>
              <div>• ยอด SAP Master สะสมทั้งหมดในระบบ: <b style="color:#0f766e;">${nextMap.size.toLocaleString()}</b> รายการ</div>
              ${
                failedCount > 0
                  ? `<div style="color:#b45309;font-size:12px;margin-top:4px;">⚠️ ซิงค์ลงคอลเลกชัน coil_stock สำเร็จ ${committedCount.toLocaleString()} รายการ / ติดข้อจำกัดเครือข่ายหรือโควตา ${failedCount.toLocaleString()} รายการ (ข้อมูลทั้งหมดถูกเก็บใน SAP Master และแสดงบนหน้าสต๊อกครบถ้วนแล้ว)</div>`
                  : insertedCount === 0
                  ? `<div style="color:#64748b;font-size:12px;">(คงค่า Location อาคาร/แถว และสถานะเดิมที่สแกนไว้ทั้งหมด)</div>`
                  : ""
              }
            </div>`
          : `Source: <b>${sourceLabel}</b><br/>Imported: <b>${parsedItems.length.toLocaleString()}</b> items (Updated: <b>${updatedCount}</b>, Inserted: <b>${insertedCount}</b>)<br/>Total SAP Master: <b>${nextMap.size.toLocaleString()}</b>`,
        showDenyButton: true,
        confirmButtonText: isThai ? "เสร็จสิ้น" : "Done",
        denyButtonText: isThai ? "+ อัปโหลดไฟล์ถัดไปต่อ (เช่น STL / HC)" : "+ Upload Next File",
        denyButtonColor: "#0284c7",
      });

      if (result.isDenied) {
        setSapUploadMode("append");
        setIsSapModalOpen(true);
      }
    } catch (err) {
      console.error("Coil SAP Import Error:", err);
      setIsSapProcessing(false);
      playBeep("error");
      Swal.fire({
        icon: "error",
        title: isThai ? "เกิดข้อผิดพลาดในการนำเข้า SAP" : "SAP Import Error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleSapFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const addedEntries: Array<{ id: string; fileName: string; items: CoilSapMasterItem[] }> = [];
    const failedNames: string[] = [];

    for (const file of files) {
      try {
        const parsed = await parseSingleSapFile(file);
        if (parsed.length > 0) {
          addedEntries.push({
            id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            fileName: file.name,
            items: parsed,
          });
        } else {
          failedNames.push(file.name);
        }
      } catch (err) {
        console.error("Failed to read SAP file:", file.name, err);
        failedNames.push(file.name);
      }
    }

    if (addedEntries.length > 0) {
      setSapQueuedFiles((prev) => {
        const next = [...prev];
        for (const entry of addedEntries) {
          const existingIdx = next.findIndex((f) => f.fileName === entry.fileName);
          if (existingIdx >= 0) {
            next[existingIdx] = entry;
          } else {
            next.push(entry);
          }
        }
        return next;
      });
      playBeep("success");
      const totalAddedRows = addedEntries.reduce((s, f) => s + f.items.length, 0);
      showToast(
        isThai
          ? `เพิ่ม ${addedEntries.map((f) => f.fileName).join(", ")} เข้าคิวแล้ว (${totalAddedRows.toLocaleString()} รายการ) — เพิ่มไฟล์ถัดไปหรือกดยืนยันนำเข้าได้เลย`
          : `Queued ${addedEntries.length} file(s) (${totalAddedRows.toLocaleString()} rows)`,
        "success"
      );
    }

    if (failedNames.length > 0) {
      playBeep("error");
      showToast(
        isThai
          ? `ไม่พบข้อมูล SAP ที่ถูกต้องในไฟล์: ${failedNames.join(", ")}`
          : `No valid SAP rows found in: ${failedNames.join(", ")}`,
        "error"
      );
    }
  };

  const TABS: Array<{
    id: CoilModeTab;
    labelTh: string;
    labelEn: string;
    icon: React.ElementType;
    badgeCount?: number;
    activeColor: string;
  }> = [
    {
      id: "inbound",
      labelTh: "+ รับเข้า",
      labelEn: "+ Inbound",
      icon: ArrowDownRight,
      badgeCount: coilTransactions.filter((t) => t.txType === "inbound").length,
      activeColor: "bg-emerald-600 text-white border-emerald-500 shadow-sm",
    },
    {
      id: "outbound",
      labelTh: "- เตรียมเบิก",
      labelEn: "- Staging",
      icon: ArrowUpRight,
      badgeCount: stagingOrders.filter((o) => o.status !== "completed").length,
      activeColor: "bg-amber-600 text-white border-amber-500 shadow-sm",
    },
    {
      id: "operator_receive",
      labelTh: "จ่ายออก",
      labelEn: "Issue",
      icon: Cpu,
      badgeCount: stagedCoils.length,
      activeColor: "bg-blue-600 text-white border-blue-500 shadow-sm",
    },
    {
      id: "relocate_layout",
      labelTh: "ย้าย Layout",
      labelEn: "Relocate",
      icon: ArrowRightLeft,
      badgeCount: selectedRelocateBatches.length || undefined,
      activeColor: "bg-purple-600 text-white border-purple-500 shadow-sm",
    },
    {
      id: "warehouse_3d",
      labelTh: "ผังคลัง 3D",
      labelEn: "3D Warehouse",
      icon: Box,
      activeColor: "bg-indigo-600 text-white border-indigo-500 shadow-sm",
    },
    {
      id: "stock_balance",
      labelTh: "สต๊อก",
      labelEn: "Stock",
      icon: Package,
      badgeCount: stockBalanceActiveCoils.length,
      activeColor: "bg-cyan-600 text-white border-cyan-500 shadow-sm",
    },
    {
      id: "inbound_plan",
      labelTh: "วาง Inbound",
      labelEn: "Inbound Plan",
      icon: Calendar,
      badgeCount: inboundPlanItems.length || undefined,
      activeColor: "bg-orange-600 text-white border-orange-500 shadow-sm",
    },
  ];

  return (
    <div
      className={
        activeMode === "warehouse_3d"
          ? "coil-fiori-page flex-1 min-h-0 flex flex-col gap-2 overflow-hidden"
          : "coil-fiori-page space-y-2.5 pb-12"
      }
    >
      {/* Top Control Bar: Single-row scrollable Sub-Tabs on Mobile, Compact Wrap on Desktop */}
      <div className="shrink-0 bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] p-1.5 sm:p-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-wrap items-center justify-between gap-1 sm:gap-1.5">
        {/* Primary Sub-Tabs */}
        <div
          role="tablist"
          className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1 w-full lg:w-auto pb-0.5 sm:pb-0"
        >
          {TABS.filter((tab) => canAccessSubMenu(`coil.${tab.id}`)).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveMode(tab.id)}
                className={`inline-flex shrink-0 items-center justify-center gap-1 sm:gap-1.5 h-[28px] sm:h-[30px] px-2 sm:px-2.5 rounded-[4px] !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none transition-colors cursor-pointer border whitespace-nowrap ${
                  isActive
                    ? tab.activeColor
                    : "bg-[#f5f7f9] text-[#334155] hover:bg-[#eaf0f4] dark:bg-[#0c1930] dark:text-slate-300 dark:hover:bg-[#152646] border-transparent"
                }`}
              >
                <Icon size={12} className="flex-shrink-0 sm:w-[13px] sm:h-[13px]" />
                <span className="truncate">{isThai ? tab.labelTh : tab.labelEn}</span>
                {typeof tab.badgeCount === "number" && tab.badgeCount > 0 && (
                  <span
                    className={`px-1 sm:px-1.5 py-0.5 rounded-[3px] text-[9px] sm:text-[9.5px] font-bold leading-none ${
                      isActive
                        ? "bg-white/25 text-white"
                        : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {tab.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Utilities: Cloudflare D1 Badge, One-Way Copy, Cloud Real-time Toggle, Reload, Sound, Reset */}
        <div className="flex items-center gap-1 sm:gap-1.5 ml-auto flex-nowrap sm:flex-wrap">
          <span
            className="hidden xl:inline-flex items-center gap-1 h-[28px] px-2 rounded-[4px] text-[10px] font-semibold bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/60 text-sky-700 dark:text-sky-300 whitespace-nowrap"
            title="ฐานข้อมูลกลาง Cloudflare D1 สำหรับเหล็กม้วน (coil_stock, coil_transactions, coil_staging, coil_layouts, coil_sap_chunks, coil_inbound_plans)"
          >
            <Database size={11} />
            <span>Cloudflare D1</span>
          </span>

          {canCopyCoilToD1 && (
            <button
              type="button"
              onClick={() => void handleOneWayCopyToD1()}
              disabled={isCopyingToD1}
              className="hidden md:inline-flex items-center gap-1 h-[28px] px-2 rounded-[4px] !text-[10.5px] font-semibold leading-none border bg-white dark:bg-[#0c1930] border-[#b9c9d2] dark:border-[#1e3a5f] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap"
              title={
                isThai
                  ? "คัดลอกข้อมูลเหล็กม้วนเดิมจาก Firebase (อ่านอย่างเดียว) มายัง Cloudflare D1"
                  : "Read-only copy of existing Coil data from Firebase into Cloudflare D1"
              }
            >
              <RefreshCw size={11} className={isCopyingToD1 ? "animate-spin" : ""} />
              <span>
                {isCopyingToD1
                  ? isThai
                    ? "กำลังคัดลอก..."
                    : "Copying..."
                  : isThai
                  ? "คัดลอกข้อมูลเดิมเข้า D1"
                  : "Copy to D1"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const nextState = !isCloudRealtime;
              setCoilCloudRealtimeEnabled(nextState);
              setIsCloudRealtime(nextState);
              showToast(
                nextState
                  ? isThai
                    ? "เปิดโหมด Cloud Real-time (เหล็กม้วน)"
                    : "Coil Cloud Real-time ON"
                  : isThai
                  ? "ปิดโหมด Cloud Real-time (ดึงข้อมูลเฉพาะเมื่อกดโหลด เพื่อประหยัดโควต้า Read)"
                  : "Coil Cloud Real-time OFF",
                nextState ? "success" : "info"
              );
            }}
            className={`inline-flex items-center gap-1.5 h-[28px] px-2 rounded-[4px] !text-[10.5px] font-semibold leading-none border cursor-pointer transition-colors whitespace-nowrap ${
              isCloudRealtime
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
                : "bg-slate-100 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            }`}
            title={
              isCloudRealtime
                ? isThai
                  ? "คลิกเพื่อปิด Cloud Real-time ของส่วนงานเหล็กม้วน"
                  : "Click to turn OFF Cloud Real-time"
                : isThai
                ? "คลิกเพื่อเปิด Cloud Real-time ของส่วนงานเหล็กม้วน"
                : "Click to turn ON Cloud Real-time"
            }
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isCloudRealtime ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
              }`}
            />
            <span>{isCloudRealtime ? "ON" : "OFF"}</span>
          </button>

          {!isCloudRealtime && (
            <button
              type="button"
              onClick={() => {
                invalidateCoilMemoryCache(undefined, { preserveStatic: true });
                setManualRefreshTick((t) => t + 1);
                showToast(
                  isThai ? "กำลังดึงข้อมูลสต๊อก/ใบสั่งเบิกล่าสุดจาก Cloud..." : "Reloading live Coil data...",
                  "info"
                );
              }}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw size={12} className={isCloudLoading ? "animate-spin" : ""} />
              <span>{isThai ? "โหลดข้อมูล" : "Reload"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="inline-flex items-center justify-center h-[28px] w-[28px] rounded-[4px] border bg-slate-50 dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 cursor-pointer"
            title={isThai ? "เปิด/ปิดเสียงแจ้งเตือนสแกน" : "Toggle Sound"}
          >
            {soundEnabled ? (
              <Volume2 size={13} className="text-emerald-500" />
            ) : (
              <VolumeX size={13} className="text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              Swal.fire({
                title: isThai ? "ล้างข้อมูลส่วนงานเหล็กม้วนทั้งหมด?" : "Reset All Coil Data?",
                html: isThai
                  ? `<div style="text-align:left;font-size:13px;line-height:1.6;">
                      <div>จะลบข้อมูลในฐานข้อมูล <b>dbCoil</b> (<code>coil_stock</code>, <code>coil_transactions</code>, <code>coil_staging</code>) ทั้งหมดเพื่อเริ่มต้นทดสอบระบบใหม่ โดยไม่กระทบส่วนงานเหล็กสลิต</div>
                      <label style="display:flex;align-items:center;gap:8px;margin-top:12px;padding:8px 10px;border-radius:8px;background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.25);cursor:pointer;font-weight:600;">
                        <input id="swal-reset-include-sap" type="checkbox" style="width:15px;height:15px;cursor:pointer;" />
                        <span>ล้างข้อมูลฐาน SAP Master (<code>coil_sap_chunks</code>) ด้วย</span>
                      </label>
                    </div>`
                  : `<div style="text-align:left;font-size:13px;line-height:1.6;">
                      <div>Clears <b>dbCoil</b> collections (<code>coil_stock</code>, <code>coil_transactions</code>, <code>coil_staging</code>) without affecting Slit data.</div>
                      <label style="display:flex;align-items:center;gap:8px;margin-top:12px;cursor:pointer;font-weight:600;">
                        <input id="swal-reset-include-sap" type="checkbox" />
                        <span>Also clear SAP Master (<code>coil_sap_chunks</code>)</span>
                      </label>
                    </div>`,
                icon: "warning",
                showCancelButton: true,
                confirmButtonColor: "#dc2626",
                confirmButtonText: isThai ? "ยืนยันล้างข้อมูล" : "Reset Coil DB",
                cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
                preConfirm: () => {
                  const cb = document.getElementById("swal-reset-include-sap") as HTMLInputElement | null;
                  return { includeSapChunks: Boolean(cb?.checked) };
                },
              }).then(async (res) => {
                if (!res.isConfirmed) return;
                const includeSapChunks = Boolean(res.value?.includeSapChunks);

                Swal.fire({
                  title: isThai ? "กำลังล้างข้อมูล dbCoil..." : "Clearing dbCoil...",
                  text: isThai
                    ? "กำลังลบข้อมูลทีละชุดจากฐานข้อมูล กรุณารอสักครู่"
                    : "Deleting documents in batches, please wait...",
                  allowOutsideClick: false,
                  allowEscapeKey: false,
                  didOpen: () => {
                    Swal.showLoading();
                  },
                });

                try {
                  const result = await clearAllCoilDataFromCloud({ includeSapChunks });

                  if (result.errors.length > 0 && result.totalDeleted === 0) {
                    Swal.fire({
                      icon: "error",
                      title: isThai ? "ล้างข้อมูลไม่สำเร็จ" : "Reset Failed",
                      text: result.errors[0],
                    });
                    return;
                  }

                  // Immediately sync local state (works in both Real-Time and Low-Read modes)
                  if (result.errors.length === 0) {
                    setCoilStock([]);
                    setCoilTransactions([]);
                    setStagingOrders([]);
                    if (includeSapChunks) {
                      setCoilSapMap(new Map());
                      setCoilSapChunkCount(0);
                    }
                  }
                  setManualRefreshTick((t) => t + 1);

                  Swal.fire({
                    icon: result.errors.length > 0 ? "warning" : "success",
                    title:
                      result.errors.length > 0
                        ? isThai
                          ? "ล้างข้อมูลเสร็จสิ้นบางส่วน"
                          : "Partial Reset Completed"
                        : isThai
                        ? "ล้างข้อมูลเหล็กม้วนเรียบร้อย"
                        : "Coil DB Cleared",
                    html: isThai
                      ? `<div style="text-align:left;font-size:13px;line-height:1.7;">
                          <div>• สต๊อกเหล็กม้วน (<code>coil_stock</code>): <b>${result.deletedCounts.stock.toLocaleString()}</b> รายการ</div>
                          <div>• ประวัติเคลื่อนไหว (<code>coil_transactions</code>): <b>${result.deletedCounts.transactions.toLocaleString()}</b> รายการ</div>
                          <div>• รายการเตรียมเบิก (<code>coil_staging</code>): <b>${result.deletedCounts.staging.toLocaleString()}</b> รายการ</div>
                          ${
                            includeSapChunks
                              ? `<div>• ฐาน SAP Master (<code>coil_sap_chunks</code>): <b>${result.deletedCounts.sapChunks.toLocaleString()}</b> ชุด</div>`
                              : ""
                          }
                          ${
                            result.errors.length > 0
                              ? `<div style="margin-top:8px;color:#dc2626;font-size:12px;">พบข้อผิดพลาด ${result.errors.length} รายการ: ${String(result.errors[0]).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>`
                              : `<div style="margin-top:8px;color:#10b981;font-weight:600;">พร้อมเริ่มต้นทดสอบระบบใหม่ตั้งแต่รับเข้าจนถึงผังคลัง 3D แล้ว</div>`
                          }
                        </div>`
                      : `Deleted Stock: <b>${result.deletedCounts.stock}</b>, Transactions: <b>${result.deletedCounts.transactions}</b>, Staging: <b>${result.deletedCounts.staging}</b>`,
                  });
                } catch (err) {
                  console.error("Failed to reset coil DB:", err);
                  Swal.fire({
                    icon: "error",
                    title: isThai ? "เกิดข้อผิดพลาดในการรีเซ็ตข้อมูล" : "Reset Error",
                    text: err instanceof Error ? err.message : String(err),
                  });
                }
              });
            }}
            className="inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 cursor-pointer whitespace-nowrap"
          >
            <Trash2 size={12} />
            <span className="hidden sm:inline">{isThai ? "รีเซ็ต" : "Reset"}</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          TAB 1B: วาง Inbound (SAP ZMMR010 INBOUND CAPACITY PLANNER)
         ===================================================================== */}
      {activeMode === "inbound_plan" && (
        <CoilInboundPlanView
          isThai={isThai}
          coilStock={coilStock}
          inboundPlanItems={inboundPlanItems}
          baseSlotsPerRow={warehouseBaseSlotsPerRow}
          isSaving={isSavingInboundPlan}
          onSaveInboundPlanItems={async (nextItems) => {
            setIsSavingInboundPlan(true);
            setInboundPlanItems(nextItems);
            try {
              await saveCoilInboundPlansToCloud(nextItems);
              onLogTransaction?.(
                "วาง Inbound เหล็กม้วน (ZMMR010)",
                `${nextItems.length} รายการ`,
                "Completed"
              );
            } finally {
              setIsSavingInboundPlan(false);
            }
          }}
        />
      )}

      {/* =====================================================================
          TAB 1: + รับเข้า (INBOUND COIL)
         ===================================================================== */}
      {activeMode === "inbound" && (
        <div className="space-y-2 sm:space-y-2.5">
          {/* Inbound Source Type Switcher */}
          <div className="grid grid-cols-2 gap-1 sm:gap-1.5 p-1 rounded-[6px] bg-slate-100 dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f]">
            <button
              type="button"
              onClick={() => setInboundSourceType("external")}
              className={`h-[28px] sm:h-[30px] px-2 sm:px-2.5 rounded-[4px] !text-[11px] sm:!text-[11.5px] font-semibold leading-none transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                inboundSourceType === "external"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-[#132240]"
              }`}
            >
              <Factory size={12} className="sm:w-[13px] sm:h-[13px] shrink-0" />
              <span>{isThai ? "รับเข้าเหล็กม้วน" : "Supplier Mother Coil Inbound"}</span>
            </button>
            <button
              type="button"
              onClick={() => setInboundSourceType("internal")}
              className={`h-[28px] sm:h-[30px] px-2 sm:px-2.5 rounded-[4px] !text-[11px] sm:!text-[11.5px] font-semibold leading-none transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                inboundSourceType === "internal"
                  ? "bg-teal-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-[#132240]"
              }`}
            >
              <Cpu size={12} className="sm:w-[13px] sm:h-[13px] shrink-0" />
              <span>{isThai ? "คืนคลัง" : "Return from Machine"}</span>
            </button>
          </div>

          {/* Inbound Entry & Fast Shop-Floor Scanner Card */}
          <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] p-2.5 sm:p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2 sm:space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] pb-1.5 sm:pb-2">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-[4px] bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                  <ArrowDownRight size={14} />
                </div>
                <div>
                  <h2 className="text-[12.5px] sm:text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 m-0 leading-tight">
                    {inboundSourceType === "internal" ? (
                      isThai ? (
                        <>
                          <span className="sm:hidden">รับคืนคลัง</span>
                          <span className="hidden sm:inline">สแกนรับเหล็กม้วนคืนคลัง</span>
                        </>
                      ) : (
                        "Scan Coil Return to Warehouse"
                      )
                    ) : isThai ? (
                      <>
                        <span className="sm:hidden">รับเข้าเหล็กม้วน</span>
                        <span className="hidden sm:inline">สแกนรับเข้าเหล็กม้วน (+รับเข้า)</span>
                      </>
                    ) : (
                      "Scan Coil Inbound"
                    )}
                  </h2>
                  <p className="hidden sm:block text-[11px] text-[#556b82] dark:text-slate-400 m-0 mt-0.5">
                    {isThai
                      ? "ทำตาม 4 ขั้นตอน: สแกน Batch → เลือกประตู → เลือกแถว → เลือกชั้น (ระบบแนะนำชั้นและลำดับวางต่ออัตโนมัติ)"
                      : "4-Step Inbound: Scan Batch → Select Door → Select Row → Select Level (Auto-recommended Slot)"}
                  </p>
                </div>
              </div>

            </div>

            {/* Machine Selector when in Return to Warehouse ("คืนคลัง") mode */}
            {inboundSourceType === "internal" && (
              <div className="p-2.5 rounded-[6px] bg-teal-50/60 dark:bg-[#0c1930] border border-teal-200 dark:border-teal-900/60 space-y-1.5">
                <label className="text-[11.5px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Cpu size={13} className="text-teal-500" />
                  <span>{isThai ? "รับคืนจากเครื่องจักร:" : "Return from Machine:"}</span>
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {coilMachines.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setInboundMachine(m);
                        focusInboundBatchInput();
                      }}
                      className={`h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border cursor-pointer transition-colors ${
                        inboundMachine === m
                          ? "bg-teal-600 text-white border-teal-500 shadow-xs"
                          : "bg-white dark:bg-[#111e38] text-slate-700 dark:text-slate-300 border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-teal-400"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 1: Barcode Scan Primary + Optional Manual Batch Entry */}
            <form onSubmit={(e) => handleInboundSubmit(e)} className="pt-0.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                <label className="text-[11.5px] sm:text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 flex-nowrap whitespace-nowrap shrink-0">
                  <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-emerald-600 text-white text-[10px] sm:text-[11px] font-black inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    {isThai ? (
                      <>
                        <span className="sm:hidden">สแกน / รหัส Batch</span>
                        <span className="hidden sm:inline">สแกนบาร์โค้ด / รหัส Batch</span>
                      </>
                    ) : (
                      "Step 1: Scan Barcode / Batch No."
                    )}
                  </span>
                </label>
                <div
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg border text-[10px] sm:text-[11px] font-bold whitespace-nowrap ${
                    !isInboundLocationComplete
                      ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300"
                      : inboundPlacementValidation && !inboundPlacementValidation.valid
                      ? "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
                      : "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  <MapPin
                    size={11}
                    className={`shrink-0 sm:w-[12px] sm:h-[12px] ${
                      !isInboundLocationComplete
                        ? "text-amber-500"
                        : inboundPlacementValidation && !inboundPlacementValidation.valid
                        ? "text-red-500"
                        : "text-emerald-500"
                    }`}
                  />
                  <span>
                    {isThai ? (
                      <>
                        <span className="sm:hidden">ปลายทาง:</span>
                        <span className="hidden sm:inline">ตำแหน่งปลายทาง:</span>
                      </>
                    ) : (
                      "Target:"
                    )}
                  </span>
                  <span className="font-mono font-black">
                    {isInboundLocationComplete
                      ? effectiveInboundLocation
                      : isThai
                      ? (
                        <>
                          <span className="sm:hidden">ยังไม่ครบ</span>
                          <span className="hidden sm:inline">ยังเลือกพิกัดไม่ครบ</span>
                        </>
                      )
                      : "Incomplete"}
                  </span>
                </div>
              </div>

              {/* Primary Action Row: Scan Button First + Optional Manual Key-in Toggle (Single clean row on mobile) */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsCameraOpen(true)}
                  className="flex-1 min-w-0 h-[32px] px-2.5 sm:px-3.5 rounded-[4px] !text-[11px] sm:!text-[11.5px] font-semibold leading-none bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white shadow-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Camera size={13} className="shrink-0 sm:w-[14px] sm:h-[14px]" />
                  <span className="truncate">
                    {isInboundLocationComplete ? (
                      isThai ? (
                        <>
                          <span className="sm:hidden">สแกน ({effectiveInboundLocation})</span>
                          <span className="hidden sm:inline">สแกนบาร์โค้ด Batch (เข้าที่ {effectiveInboundLocation})</span>
                        </>
                      ) : (
                        `Scan Batch (${effectiveInboundLocation})`
                      )
                    ) : isThai ? (
                      <>
                        <span className="sm:hidden">สแกน Batch</span>
                        <span className="hidden sm:inline">สแกนบาร์โค้ด Batch</span>
                      </>
                    ) : (
                      "Scan Batch Barcode"
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !showInboundManualBatchInput;
                    setShowInboundManualBatchInput(next);
                    if (next) {
                      focusInboundBatchInput();
                    }
                  }}
                  className={`h-[32px] px-2.5 sm:px-3 rounded-[4px] !text-[11px] sm:!text-[11.5px] font-semibold leading-none border flex items-center justify-center gap-1 sm:gap-1.5 shrink-0 transition-colors cursor-pointer whitespace-nowrap ${
                    showInboundManualBatchInput
                      ? "bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600"
                      : "bg-[#f5f7f9] dark:bg-[#0c1930] text-slate-700 dark:text-slate-200 border-[#b9c9d2] dark:border-[#1e3a5f] hover:border-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                  }`}
                >
                  <Keyboard size={13} className="shrink-0" />
                  <span>
                    {showInboundManualBatchInput ? (
                      isThai ? (
                        <>
                          <span className="sm:hidden">ซ่อน</span>
                          <span className="hidden sm:inline">ซ่อนช่องคีย์มือ</span>
                        </>
                      ) : (
                        "Hide Manual"
                      )
                    ) : isThai ? (
                      <>
                        <span className="sm:hidden">คีย์มือ</span>
                        <span className="hidden sm:inline">คีย์มือ (บาร์โค้ดชำรุด)</span>
                      </>
                    ) : (
                      "Manual Key-in"
                    )}
                  </span>
                  {showInboundManualBatchInput ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>

              {/* Pending Scanned Batch Bar (when scanned before selecting location while manual input is hidden) */}
              {!showInboundManualBatchInput && inboundScanInput.trim() && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 p-2 rounded-[6px] bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70">
                  <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Barcode size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-[11.5px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                        {isThai ? "Batch ที่สแกนได้:" : "Scanned Batch:"}
                      </span>
                      <span className="font-mono text-[12.5px] font-bold text-emerald-700 dark:text-emerald-300 truncate">
                        {inboundScanInput}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInboundScanInput("")}
                      title={isThai ? "ล้างรหัส Batch" : "Clear Batch"}
                      className="p-1 rounded-[4px] text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer shrink-0"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={!isInboundLocationComplete}
                    className={`h-[30px] px-3 rounded-[4px] !text-[11px] font-semibold leading-none flex items-center justify-center gap-1.5 shrink-0 transition-colors whitespace-nowrap ${
                      isInboundLocationComplete
                        ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer"
                        : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700 cursor-not-allowed"
                    }`}
                  >
                    {isInboundLocationComplete ? <Plus size={13} /> : <Lock size={12} />}
                    <span>
                      {isInboundLocationComplete
                        ? isThai
                          ? `บันทึกรับเข้า (${effectiveInboundLocation})`
                          : `Save (${effectiveInboundLocation})`
                        : isThai
                        ? "กรุณาเลือกพิกัดให้ครบ"
                        : "Select Location First"}
                    </span>
                  </button>
                </div>
              )}

              {/* Collapsible Manual Batch Key-in Panel (for damaged / unreadable barcodes) */}
              {showInboundManualBatchInput && (
                <div className="p-2.5 rounded-[6px] bg-[#f7f9fb] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f] space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Keyboard size={12} className="text-emerald-500" />
                      {isThai
                        ? "โหมดคีย์รหัส Batch ด้วยมือ (ใช้เมื่อบาร์โค้ดชำรุดหรือสแกนไม่ติด)"
                        : "Manual Batch Entry (for damaged or unreadable barcodes)"}
                    </span>
                    {inboundScanInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setInboundScanInput("");
                          focusInboundBatchInput();
                        }}
                        className="text-[11px] font-semibold text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        {isThai ? "ล้างช่อง" : "Clear"}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                    <div className="relative flex-1 flex items-center">
                      <Barcode size={15} className="absolute left-2.5 text-emerald-500" />
                      <input
                        ref={inboundBatchInputRef}
                        type="text"
                        maxLength={10}
                        value={inboundScanInput}
                        onChange={(e) => setInboundScanInput(e.target.value.toUpperCase())}
                        placeholder={
                          isInboundLocationComplete
                            ? isThai
                              ? `พิมพ์รหัส Batch (A-Z, 0-9 ไม่เกิน 10 หลัก) เข้าที่ ${effectiveInboundLocation}...`
                              : `Type Batch (A-Z, 0-9 max 10 chars) into ${effectiveInboundLocation}...`
                            : isThai
                            ? "พิมพ์รหัส Batch แล้วเลือก ประตู → แถว → ชั้น ด้านล่างให้ครบก่อนบันทึก..."
                            : "Type Batch, then select Door → Row → Level below before saving..."
                        }
                        className="w-full h-[40px] sm:h-[32px] pl-8 pr-3 rounded-[4px] !text-[13px] sm:!text-[12px] font-mono font-bold border border-emerald-500 dark:border-emerald-500 bg-white dark:bg-[#111e38] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!isInboundLocationComplete}
                      title={
                        !isInboundLocationComplete
                          ? isThai
                            ? "กรุณาเลือก ประตู แถว และชั้น ให้ครบก่อนบันทึกรับเข้า"
                            : "Select Door, Row, and Level before saving"
                          : undefined
                      }
                      className={`h-[40px] sm:h-[32px] px-3.5 rounded-[4px] !text-[12.5px] sm:!text-[11.5px] font-semibold leading-none shadow-xs flex items-center justify-center gap-1.5 shrink-0 transition-colors whitespace-nowrap ${
                        isInboundLocationComplete
                          ? "bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700 cursor-not-allowed"
                      }`}
                    >
                      {isInboundLocationComplete ? <Plus size={14} /> : <Lock size={13} />}
                      <span>
                        {isInboundLocationComplete
                          ? isThai
                            ? `บันทึกรับเข้า (${effectiveInboundLocation})`
                            : `Save (${effectiveInboundLocation})`
                          : isThai
                          ? "กรุณาเลือกพิกัดให้ครบ"
                          : "Select Location First"}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </form>

            {/* STEPS 2, 3, 4: Guided Door -> Row -> Level (Sequential Selection) */}
            <div className="p-2.5 rounded-[6px] bg-[#f7f9fb] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f] space-y-2.5">
              {/* STEP 2: Select Door (Synced with 3D Warehouse: E7, E8, H9, H10, H7, 05, 21) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 mb-1.5">
                  <label className="text-[11.5px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 flex-nowrap whitespace-nowrap shrink-0">
                    <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                      2
                    </span>
                    <Building2 size={13} className="text-emerald-500 shrink-0" />
                    <span>
                      {isThai ? (
                        <>
                          <span className="sm:hidden">เลือกประตู</span>
                          <span className="hidden sm:inline">เลือกประตูที่วาง (เช่น E7 หรือ E8):</span>
                        </>
                      ) : (
                        "Step 2: Select Door (e.g. E7, E8):"
                      )}
                    </span>
                  </label>
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-[4px] border text-[10px] sm:text-[10.5px] font-semibold whitespace-nowrap ${
                      isInboundLocationComplete
                        ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                        : "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    <Lock size={10} className="shrink-0" />
                    <span>
                      {isInboundLocationComplete
                        ? isThai
                          ? (
                            <>
                              <span className="sm:hidden">{effectiveInboundLocation}</span>
                              <span className="hidden sm:inline">พิกัดปัจจุบัน: {effectiveInboundLocation}</span>
                            </>
                          )
                          : `Active Slot: ${effectiveInboundLocation}`
                        : hasSelectedInboundRow
                        ? isThai
                          ? (
                            <>
                              <span className="sm:hidden">{inboundBuilding}/{inboundRow} · รอเลือกชั้น</span>
                              <span className="hidden sm:inline">ประตู {inboundBuilding} แถว {inboundRow} · รอเลือกชั้น</span>
                            </>
                          )
                          : `Door ${inboundBuilding} Row ${inboundRow} · Select Level`
                        : hasSelectedInboundDoor
                        ? isThai
                          ? (
                            <>
                              <span className="sm:hidden">{inboundBuilding} · รอเลือกแถว</span>
                              <span className="hidden sm:inline">ประตู {inboundBuilding} · รอเลือกแถว</span>
                            </>
                          )
                          : `Door ${inboundBuilding} · Select Row`
                        : isThai
                        ? "ยังไม่เลือกประตู"
                        : "No Door Selected"}
                    </span>
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-7 gap-1.5">
                  {INBOUND_BUILDINGS.map((doorCode) => {
                    const isSelected = hasSelectedInboundDoor && inboundBuilding.toUpperCase() === doorCode;
                    const doorCount = inboundDoorCoilCounts[doorCode] || 0;
                    return (
                      <button
                        key={doorCode}
                        type="button"
                        onClick={() => handleSelectInboundBuilding(doorCode)}
                        className={`h-[36px] sm:h-[30px] px-2 rounded-[4px] !text-[12px] sm:!text-[11.5px] font-bold leading-none border transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                          isSelected
                            ? "bg-emerald-600 text-white border-emerald-500 shadow-xs ring-1 ring-emerald-500/30"
                            : "bg-white dark:bg-[#111e38] text-slate-700 dark:text-slate-200 border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-emerald-400"
                        }`}
                      >
                        <MapPin size={12} className={isSelected ? "text-white" : "text-emerald-500"} />
                        <span>{doorCode}</span>
                        <span
                          className={`text-[9.5px] px-1 py-0.5 rounded-[3px] font-semibold leading-none ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-slate-100 dark:bg-[#0a1428] text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {doorCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 3: Select Row (Revealed only after Door is selected) */}
              <div className="pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f]/80">
                <label className="text-[11.5px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 flex-nowrap whitespace-nowrap mb-1.5">
                  <span
                    className={`w-4 h-4 rounded-full text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0 ${
                      hasSelectedInboundDoor ? "bg-emerald-600" : "bg-slate-400 dark:bg-slate-600"
                    }`}
                  >
                    3
                  </span>
                  <span>
                    {hasSelectedInboundDoor
                      ? isThai
                        ? (
                          <>
                            <span className="sm:hidden">เลือกแถว ({inboundBuilding})</span>
                            <span className="hidden sm:inline">เลือกแถวที่จะวาง ประตู {inboundBuilding} (เช่น แถว 1):</span>
                          </>
                        )
                        : `Step 3: Select Row in Door ${inboundBuilding}:`
                      : isThai
                      ? (
                        <>
                          <span className="sm:hidden">เลือกแถว</span>
                          <span className="hidden sm:inline">เลือกแถวที่จะวาง:</span>
                        </>
                      )
                      : "Step 3: Select Row:"}
                  </span>
                </label>
                {!hasSelectedInboundDoor ? (
                  <div className="px-2.5 py-1.5 sm:py-2 rounded-[4px] border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-[#0f1c33]/60 text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Info size={13} className="text-amber-500 shrink-0" />
                    <span>
                      {isThai ? (
                        <>
                          <span className="sm:hidden">เลือกประตูก่อน</span>
                          <span className="hidden sm:inline">กรุณาเลือกประตูที่วางในขั้นตอนที่ 2 ก่อน เพื่อแสดงรายการแถวและจำนวนม้วนของประตูนั้น</span>
                        </>
                      ) : (
                        "Select a Door in Step 2 first to view available rows and occupancy."
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    {INBOUND_QUICK_ROWS.map((r) => {
                      const rowNum = parseInt(r, 10);
                      const isRowActive = hasSelectedInboundRow && inboundRow.toUpperCase() === r;
                      const countInRow = inboundSelectedDoorRowCounts[rowNum] || 0;
                      const maxRowCap = getMaxCoilsPerRow(warehouseBaseSlotsPerRow);
                      const isFullRow = countInRow >= maxRowCap;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => handleSelectInboundRow(r, true)}
                          className={`min-w-[46px] h-[34px] px-2 rounded-[4px] !text-[11px] font-bold border transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight ${
                            isRowActive
                              ? "bg-emerald-600 text-white border-emerald-500 shadow-xs ring-1 ring-emerald-500/25"
                              : isFullRow
                              ? "bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-300 border-red-200 dark:border-red-800/60"
                              : "bg-white dark:bg-[#111e38] text-slate-700 dark:text-slate-200 border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-emerald-400"
                          }`}
                        >
                          <span>{isThai ? `แถว ${r}` : `R${r}`}</span>
                          <span
                            className={`text-[9px] font-semibold ${
                              isRowActive
                                ? "text-emerald-100"
                                : isFullRow
                                ? "text-red-500 dark:text-red-400"
                                : countInRow > 0
                                ? "text-sky-600 dark:text-sky-400"
                                : "text-slate-400"
                            }`}
                          >
                            {countInRow > 0 ? `${countInRow}/${maxRowCap}` : isThai ? "ว่าง" : "Empty"}
                          </span>
                        </button>
                      );
                    })}
                    <input
                      type="text"
                      value={inboundRow}
                      onChange={(e) => handleSelectInboundRow(e.target.value, false)}
                      placeholder={isThai ? "ระบุแถว..." : "Row..."}
                      className="w-20 h-[34px] px-2 rounded-[4px] !text-[11px] font-mono font-bold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-slate-900 dark:text-white"
                      title={isThai ? "พิมพ์เลขแถวที่วางเองได้" : "Type custom row"}
                    />
                  </div>
                )}
              </div>

              {/* STEP 4: Select Level (Revealed only after Door & Row are selected) */}
              <div className="pt-2 sm:pt-2.5 border-t border-slate-200/70 dark:border-[#1e3a5f]/80 space-y-2 sm:space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                  <label className="text-[11.5px] sm:text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 flex-nowrap whitespace-nowrap shrink-0">
                    <span
                      className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full text-white text-[10px] sm:text-[11px] font-black inline-flex items-center justify-center shrink-0 ${
                        inboundRowOccupancy ? "bg-emerald-600" : "bg-slate-400 dark:bg-slate-600"
                      }`}
                    >
                      4
                    </span>
                    <Layers
                      size={13}
                      className={`shrink-0 sm:w-[14px] sm:h-[14px] ${inboundRowOccupancy ? "text-emerald-500" : "text-slate-400"}`}
                    />
                    <span>
                      {isThai ? (
                        <>
                          <span className="sm:hidden">เลือกชั้น</span>
                          <span className="hidden sm:inline">เลือกชั้นที่จะวาง (ระบบแนะนำอัตโนมัติตามสถานะว่างของแถว):</span>
                        </>
                      ) : (
                        "Step 4: Select Level (Auto-Recommended):"
                      )}
                    </span>
                  </label>
                  {inboundRowOccupancy && (
                    <span
                      className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-bold border ${
                        inboundRowOccupancy.isRowCompletelyFull
                          ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800"
                          : "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/70"
                      }`}
                    >
                      <Sparkles size={11} className="shrink-0 sm:w-[12px] sm:h-[12px]" />
                      <span>
                        {isThai
                          ? inboundRowOccupancy.reasonTh
                          : inboundRowOccupancy.reasonEn}
                      </span>
                    </span>
                  )}
                </div>

                {!inboundRowOccupancy ? (
                  <div className="px-2.5 py-1.5 sm:px-3 sm:py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-[#0f1c33]/60 text-[10.5px] sm:text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 sm:gap-2">
                    <Info size={13} className="text-amber-500 shrink-0 sm:w-[14px] sm:h-[14px]" />
                    <span>
                      {!hasSelectedInboundDoor
                        ? isThai
                          ? (
                            <>
                              <span className="sm:hidden">เลือกประตูและแถวก่อน</span>
                              <span className="hidden sm:inline">กรุณาเลือกประตู (ขั้นตอนที่ 2) และแถว (ขั้นตอนที่ 3) ก่อน เพื่อคำนวณสถานะชั้นและแสดงผังช่องวางปัจจุบัน</span>
                            </>
                          )
                          : "Select a Door (Step 2) and Row (Step 3) first to calculate level status and live row map."
                        : isThai
                        ? (
                          <>
                            <span className="sm:hidden">เลือกแถวก่อน</span>
                            <span className="hidden sm:inline">กรุณาเลือกแถวในขั้นตอนที่ 3 ของประตู {inboundBuilding} ก่อน เพื่อคำนวณสถานะชั้นและแสดงผังช่องวางปัจจุบัน</span>
                          </>
                        )
                        : `Select a Row in Door ${inboundBuilding} (Step 3) first to calculate level status and live row map.`}
                    </span>
                  </div>
                ) : (
                  <>

                {/* Level 1 to Level 4 Cards (Strictly Max 4 Levels) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                  {STACK_LEVELS.map((lv) => {
                    const info = inboundRowOccupancy.levels[lv];
                    const isBase = lv === 1;
                    const isLocked = !isBase && !info.canPlace;
                    const isSelected = effectiveInboundLevel === lv && (isBase || info.canPlace);
                    const isRecommended =
                      inboundRowOccupancy.recommendedLevel === lv &&
                      (isBase || info.canPlace) &&
                      !inboundRowOccupancy.isRowCompletelyFull;
                    const pct =
                      info.capacity > 0
                        ? Math.min(100, Math.round((info.occupiedCount / info.capacity) * 100))
                        : 100;

                    const themeMap: Record<
                      StackLevel,
                      {
                        subtitleTh: string;
                        subtitleEn: string;
                        selectedCard: string;
                        hoverCard: string;
                        badgeSelected: string;
                        readyBadge: string;
                        barColor: string;
                        nextText: string;
                      }
                    > = {
                      1: {
                        subtitleTh: "วางฐานพื้น",
                        subtitleEn: "Floor Base",
                        selectedCard:
                          "bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-500 ring-2 ring-emerald-500/25 shadow-xs",
                        hoverCard: "hover:border-emerald-400",
                        badgeSelected: "bg-emerald-600 text-white",
                        readyBadge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                        barColor: "bg-emerald-500",
                        nextText: "text-emerald-700 dark:text-emerald-300",
                      },
                      2: {
                        subtitleTh: "ซ้อนบนชั้น 1",
                        subtitleEn: "Above L1",
                        selectedCard:
                          "bg-indigo-50/90 dark:bg-indigo-950/40 border-indigo-500 ring-2 ring-indigo-500/25 shadow-xs",
                        hoverCard: "hover:border-indigo-400",
                        badgeSelected: "bg-indigo-600 text-white",
                        readyBadge: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
                        barColor: "bg-indigo-500",
                        nextText: "text-indigo-700 dark:text-indigo-300",
                      },
                      3: {
                        subtitleTh: "ซ้อนบนชั้น 2",
                        subtitleEn: "Above L2",
                        selectedCard:
                          "bg-violet-50/90 dark:bg-violet-950/40 border-violet-500 ring-2 ring-violet-500/25 shadow-xs",
                        hoverCard: "hover:border-violet-400",
                        badgeSelected: "bg-violet-600 text-white",
                        readyBadge: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
                        barColor: "bg-violet-500",
                        nextText: "text-violet-700 dark:text-violet-300",
                      },
                      4: {
                        subtitleTh: "ชั้นสูงสุด",
                        subtitleEn: "Top (Max)",
                        selectedCard:
                          "bg-amber-50/90 dark:bg-amber-950/35 border-amber-500 ring-2 ring-amber-500/25 shadow-xs",
                        hoverCard: "hover:border-amber-400",
                        badgeSelected: "bg-amber-600 text-white",
                        readyBadge: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                        barColor: "bg-amber-500",
                        nextText: "text-amber-700 dark:text-amber-300",
                      },
                    };
                    const t = themeMap[lv];

                    return (
                      <button
                        key={`level-card-${lv}`}
                        type="button"
                        aria-disabled={isLocked}
                        onClick={() => handleSelectInboundLevel(lv)}
                        className={`text-left p-2 rounded-[6px] border transition-colors space-y-1.5 ${
                          isLocked
                            ? "bg-slate-50/80 dark:bg-[#0c162b] border-[#d9e0e5] dark:border-slate-800 opacity-75 cursor-not-allowed"
                            : isSelected
                            ? `${t.selectedCard} cursor-pointer`
                            : `bg-white dark:bg-[#111e38] border-[#d9e0e5] dark:border-[#1e3a5f] ${t.hoverCard} cursor-pointer`
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-black inline-flex items-center gap-1 shrink-0 ${
                                isSelected
                                  ? t.badgeSelected
                                  : isLocked
                                  ? "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                                  : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                              }`}
                            >
                              {isLocked && <Lock size={10} />}
                              {isThai ? `ชั้นที่ ${lv}` : `Level ${lv}`}
                            </span>
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                              {isThai ? t.subtitleTh : t.subtitleEn}
                            </span>
                          </div>
                          {isRecommended && (
                            <span className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/40 shrink-0">
                              {isThai ? "แนะนำ" : "Auto"}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-slate-500 dark:text-slate-400">
                            {info.occupiedCount}/{info.capacity} {isThai ? "ม้วน" : "coils"}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-extrabold ${
                              info.isFull
                                ? "bg-red-500/15 text-red-600 dark:text-red-300"
                                : isBase
                                ? t.readyBadge
                                : info.canPlace
                                ? t.readyBadge
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {info.isFull
                              ? isThai
                                ? "เต็มแล้ว"
                                : "Full"
                              : isBase
                              ? isThai
                                ? `ว่าง ${info.availableCount}`
                                : `${info.availableCount} Free`
                              : info.canPlace
                              ? isThai
                                ? `ซ้อนได้ ${info.availableSupportedSlots.length}`
                                : `${info.availableSupportedSlots.length} Ready`
                              : isThai
                              ? `ขาดฐานชั้น ${lv - 1}`
                              : `Needs L${lv - 1}`}
                          </span>
                        </div>

                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              info.isFull ? "bg-red-500" : isLocked ? "bg-slate-400" : t.barColor
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[10.5px] gap-1">
                          {(isBase || info.canPlace) && info.nextSeq !== null ? (
                            <span className={`font-mono font-extrabold ${t.nextText}`}>
                              {isThai ? "ถัดไป:" : "Next:"}{" "}
                              {inboundRowOccupancy.door}/{inboundRowOccupancy.row}/{lv}/{info.nextSeq}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 truncate">
                              {info.isFull
                                ? isThai
                                  ? `ชั้น ${lv} เต็มแล้ว`
                                  : `L${lv} Full`
                                : isThai
                                ? `ต้องมีชั้น ${lv - 1} ติดกัน 2 ลูก`
                                : `Needs 2 adjacent L${lv - 1}`}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Live Mini Pyramid Slot Map (4 Tiers Max: L4 down to L1) */}
                <div className="pt-1">
                  {/* Visual Row Slot Occupancy Map */}
                  <div className="p-2 sm:p-2.5 rounded-lg bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] sm:text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span>
                          {isThai
                            ? `ผังช่องวางปัจจุบัน (สูงสุด ${MAX_STACK_LEVEL} ชั้น): ประตู ${inboundRowOccupancy.door} แถว ${inboundRowOccupancy.row}`
                            : `Live Row Map (Max ${MAX_STACK_LEVEL} Levels): ${inboundRowOccupancy.door} Row ${inboundRowOccupancy.row}`}
                        </span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0a1428] border border-slate-200 dark:border-[#1e3a5f] text-[9.5px] sm:text-[10px]">
                          <span className="text-slate-500 dark:text-slate-400">
                            {isThai ? "ฐาน/แถว:" : "Base/Row:"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleChangeWarehouseBaseSlots(warehouseBaseSlotsPerRow - 1)}
                            disabled={warehouseBaseSlotsPerRow <= MIN_BASE_SLOTS_PER_ROW}
                            className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                            title={isThai ? "ลดจำนวนลูกต่อแถว" : "Decrease coils per row"}
                          >
                            <Minus size={10} />
                          </button>
                          <span className="font-mono font-black text-emerald-700 dark:text-emerald-300 px-0.5">
                            {warehouseBaseSlotsPerRow}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleChangeWarehouseBaseSlots(warehouseBaseSlotsPerRow + 1)}
                            disabled={warehouseBaseSlotsPerRow >= MAX_BASE_SLOTS_PER_ROW}
                            className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                            title={isThai ? "เพิ่มจำนวนลูกต่อแถว" : "Increase coils per row"}
                          >
                            <Plus size={10} />
                          </button>
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-2 text-[9.5px] sm:text-[10px]">
                        <span className="inline-flex items-center gap-1 font-extrabold text-fuchsia-700 dark:text-fuchsia-300">
                          <span className="w-2.5 h-2.5 rounded-xs bg-fuchsia-600 ring-1 ring-fuchsia-300" />
                          {isThai ? "กำลังเลือก" : "Selected"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-xs bg-sky-500" />
                          {isThai ? "มีม้วน" : "Used"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-xs bg-emerald-500" />
                          {isThai ? "ตำแหน่งถัดไป" : "Next"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-xs bg-indigo-400" />
                          {isThai ? "ซ้อนได้" : "Ready"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-600 sm:text-slate-500 dark:text-slate-200 dark:sm:text-slate-400">
                          <span className="w-2 h-2 rounded-xs border border-dashed border-slate-500 sm:border-slate-400 dark:border-slate-300/90 dark:sm:border-slate-500 bg-slate-200 dark:bg-[#1a2d4f] dark:sm:bg-slate-800" />
                          {isThai ? "ล็อก (ขาดฐาน)" : "No Base"}
                        </span>
                      </div>
                    </div>

                    {/* Pyramid Tiers from Level 4 (Top) down to Level 1 (Floor Base) */}
                    {([4, 3, 2, 1] as StackLevel[]).map((lv) => {
                      const lvInfo = inboundRowOccupancy.levels[lv];
                      const lowerInfo = lv >= 2 ? inboundRowOccupancy.levels[(lv - 1) as StackLevel] : null;
                      const isActiveSelectedTier = Boolean(
                        selectedInboundCoords &&
                          selectedInboundCoords.matchesCurrentRow &&
                          selectedInboundCoords.validLevel === lv
                      );
                      const labelColorClass = isActiveSelectedTier
                        ? "text-fuchsia-700 dark:text-fuchsia-300 font-black"
                        : lv === 1
                        ? "text-emerald-600 dark:text-emerald-400"
                        : lv === 2
                        ? "text-indigo-500"
                        : lv === 3
                        ? "text-violet-500"
                        : "text-amber-500";
                      const readySlotClass =
                        lv === 1
                          ? "bg-slate-100 dark:bg-[#0a1428] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-fuchsia-400 cursor-pointer"
                          : lv === 2
                          ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 border-indigo-400 dark:border-indigo-600 hover:bg-indigo-100 cursor-pointer"
                          : lv === 3
                          ? "bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-300 border-violet-400 dark:border-violet-600 hover:bg-violet-100 cursor-pointer"
                          : "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 border-amber-400 dark:border-amber-600 hover:bg-amber-100 cursor-pointer";
                      const indentPx = (lv - 1) * 14;
                      const maxBaseCount = Math.max(1, inboundRowOccupancy.levels[1].capacity);
                      const isValidationValid = inboundPlacementValidation
                        ? inboundPlacementValidation.valid
                        : true;

                      return (
                        <div
                          key={`tier-${lv}`}
                          className={`flex items-center gap-1 sm:gap-1.5 rounded-md px-1 py-0.5 transition-colors ${
                            isActiveSelectedTier
                              ? "bg-fuchsia-50/75 dark:bg-fuchsia-950/25"
                              : ""
                          }`}
                        >
                          <span className={`w-[30px] sm:w-10 text-[9.5px] sm:text-[10px] font-bold shrink-0 whitespace-nowrap ${labelColorClass}`}>
                            {isThai ? `ชั้น ${lv}` : `L${lv}`}
                          </span>
                          <div
                            className="flex flex-1 min-w-0 items-center justify-center sm:flex-none sm:justify-start gap-[2px] sm:gap-1 flex-nowrap sm:flex-wrap sm:pl-[var(--tier-indent)]"
                            style={{ "--tier-indent": `${indentPx}px` } as React.CSSProperties}
                          >
                            {Array.from({ length: lvInfo.capacity }, (_, i) => i + 1).map((slotNum) => {
                              const isUsed = lvInfo.occupiedSlots.includes(slotNum);
                              const isSupported = lv === 1 || lvInfo.supportedSlots.includes(slotNum);
                              const isSelectedSlot = Boolean(
                                selectedInboundCoords &&
                                  selectedInboundCoords.matchesCurrentRow &&
                                  selectedInboundCoords.validLevel === lv &&
                                  selectedInboundCoords.seq === slotNum
                              );
                              const isNextTarget =
                                inboundRowOccupancy.recommendedLevel === lv &&
                                inboundRowOccupancy.recommendedSeq === slotNum &&
                                isSupported;
                              const isLockedSlot = lv >= 2 && !isUsed && !isSupported;
                              const missingBase =
                                lowerInfo !== null
                                  ? [slotNum, slotNum + 1].filter(
                                      (s) => !lowerInfo.occupiedSlots.includes(s)
                                    )
                                  : [];

                              const slotStateClass = isSelectedSlot
                                ? isValidationValid
                                  ? "bg-fuchsia-600 text-white border-fuchsia-300 ring-[1.5px] sm:ring-2 ring-fuchsia-400/90 sm:ring-fuchsia-400/75 ring-offset-1 ring-offset-white dark:ring-offset-[#111e38] shadow-[0_0_8px_rgba(217,70,239,0.65)] sm:shadow-sm scale-105 z-10 cursor-pointer"
                                  : "bg-red-600 text-white border-red-300 ring-[1.5px] sm:ring-2 ring-red-400/90 sm:ring-red-400/75 ring-offset-1 ring-offset-white dark:ring-offset-[#111e38] shadow-[0_0_8px_rgba(239,68,68,0.65)] sm:shadow-sm scale-105 z-10 cursor-pointer"
                                : isNextTarget
                                ? "bg-emerald-600 text-white border-emerald-400 ring-2 ring-emerald-500/30 cursor-pointer"
                                : isUsed
                                ? "bg-sky-600 text-white border-sky-500 cursor-pointer"
                                : isSupported
                                ? readySlotClass
                                : "bg-slate-200/80 sm:bg-slate-100/70 dark:bg-[#132240] dark:sm:bg-[#091224] text-slate-600 sm:text-slate-400/70 dark:text-slate-200/95 dark:sm:text-slate-400/70 border-dashed border-slate-500 sm:border-slate-300 dark:border-slate-400/85 dark:sm:border-slate-700 cursor-not-allowed opacity-100 sm:opacity-65";

                              return (
                                <button
                                  key={`L${lv}-${slotNum}`}
                                  type="button"
                                  aria-pressed={isSelectedSlot}
                                  aria-disabled={isLockedSlot}
                                  onClick={() => {
                                    if (lv >= 2 && !isSupported) {
                                      playBeep("error");
                                      showToast(
                                        isThai
                                          ? `ไม่สามารถวางชั้นที่ ${lv} ลูกที่ ${slotNum} (${inboundRowOccupancy.door}/${inboundRowOccupancy.row}/${lv}/${slotNum}) ได้ — ต้องมีฐานชั้นที่ ${lv - 1} ลูกที่ ${slotNum} และลูกที่ ${slotNum + 1} รองรับก่อน (ยังขาดลูกที่ ${missingBase.join(" และ ")})`
                                          : `Cannot place on Level ${lv} Slot ${slotNum} — requires Level ${lv - 1} base coils #${slotNum} and #${slotNum + 1}`,
                                        "error"
                                      );
                                      focusInboundBatchInput();
                                      return;
                                    }
                                    const nextLoc = `${inboundRowOccupancy.door}/${inboundRowOccupancy.row}/${lv}/${slotNum}`;
                                    setInboundLevel(lv);
                                    setInboundManualLocationOverride(nextLoc);
                                    setInboundLocation(nextLoc);
                                    focusInboundBatchInput();
                                  }}
                                  title={
                                    isSelectedSlot
                                      ? isThai
                                        ? `กำลังเลือก: ${inboundRowOccupancy.door}/${inboundRowOccupancy.row}/${lv}/${slotNum} (ชั้น ${lv} ลำดับ ${slotNum})`
                                        : `Selected: ${inboundRowOccupancy.door}/${inboundRowOccupancy.row}/${lv}/${slotNum}`
                                      : isLockedSlot
                                      ? isThai
                                        ? `วางไม่ได้: ชั้น ${lv} ลูกที่ ${slotNum} ต้องมีฐานชั้น ${lv - 1} ลูกที่ ${slotNum} และลูกที่ ${slotNum + 1} รองรับก่อน`
                                        : `Locked: L${lv} #${slotNum} requires L${lv - 1} #${slotNum} & #${slotNum + 1}`
                                      : `${inboundRowOccupancy.door}/${inboundRowOccupancy.row}/${lv}/${slotNum}`
                                  }
                                  style={
                                    {
                                      "--slot-w-mobile": `calc((100% - ${(maxBaseCount - 1) * 2}px) / ${maxBaseCount})`,
                                    } as React.CSSProperties
                                  }
                                  className={`relative shrink-0 w-[var(--slot-w-mobile)] max-w-[26px] sm:w-7 sm:max-w-none h-[22px] sm:h-6 rounded-[4px] sm:rounded text-[9.5px] sm:text-[10px] leading-none font-mono font-black border transition-all inline-flex items-center justify-center ${slotStateClass}`}
                                >
                                  {slotNum}
                                  {isSelectedSlot && isNextTarget && isValidationValid && (
                                    <span
                                      className="absolute -top-[3px] -right-[3px] sm:-top-1 sm:-right-1 w-[7px] h-[7px] sm:w-2 sm:h-2 rounded-full bg-emerald-400 border border-white dark:border-[#111e38]"
                                      title={isThai ? "ตรงกับตำแหน่งถัดไป" : "Auto next slot"}
                                    />
                                  )}
                                  {isSelectedSlot && isUsed && isValidationValid && (
                                    <span
                                      className="absolute -top-[3px] -right-[3px] sm:-top-1 sm:-right-1 w-[7px] h-[7px] sm:w-2 sm:h-2 rounded-full bg-sky-300 border border-white dark:border-[#111e38]"
                                      title={isThai ? "ช่องนี้มีม้วนอยู่แล้ว" : "Slot already occupied"}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {/* Selected Coordinate Summary Strip */}
                    {!selectedInboundCoords ? (
                      <div className="mt-1 px-2 py-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[10px] sm:text-[11px]">
                        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-black bg-amber-500 text-white">
                            <MapPin size={10} />
                            {isThai ? "รอเลือกชั้น/ช่อง" : "Select Level/Slot"}
                          </span>
                          <span className="font-bold">
                            {isThai
                              ? `ประตู ${inboundRowOccupancy.door} · แถว ${inboundRowOccupancy.row} — กรุณาเลือกชั้นด้านบน หรือคลิกช่องที่ต้องการบนผัง`
                              : `Door ${inboundRowOccupancy.door} · Row ${inboundRowOccupancy.row} — Select a level above or click a slot on the map`}
                          </span>
                        </div>
                        {!inboundRowOccupancy.isRowCompletelyFull && (
                          <button
                            type="button"
                            onClick={() => {
                              setInboundLevel(inboundRowOccupancy.recommendedLevel);
                              setInboundManualLocationOverride(null);
                              focusInboundBatchInput();
                            }}
                            className="text-[10px] sm:text-[10.5px] font-extrabold underline text-emerald-700 dark:text-emerald-300 hover:opacity-80 cursor-pointer"
                          >
                            {isThai
                              ? `ใช้ตำแหน่งแนะนำ (${inboundRowOccupancy.recommendedLocation})`
                              : `Use Recommended (${inboundRowOccupancy.recommendedLocation})`}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div
                        className={`mt-1 px-2 py-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] ${
                          inboundPlacementValidation && !inboundPlacementValidation.valid
                            ? "bg-red-50/90 dark:bg-red-950/35 border-red-200 dark:border-red-800/80 text-red-700 dark:text-red-300"
                            : "bg-fuchsia-50/90 dark:bg-fuchsia-950/30 border-fuchsia-300/80 dark:border-fuchsia-700/70 text-fuchsia-900 dark:text-fuchsia-100"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] sm:text-[10px] font-black text-white ${
                              inboundPlacementValidation && !inboundPlacementValidation.valid
                                ? "bg-red-600"
                                : "bg-fuchsia-600"
                            }`}
                          >
                            <MapPin size={10} />
                            {isThai ? "กำลังเลือก" : "Selected"}
                          </span>
                          <span className="font-mono font-black text-[11px] sm:text-xs">
                            {selectedInboundCoords.fullCode}
                          </span>
                          <span className="text-[9.5px] sm:text-[10.5px] opacity-90">
                            {isThai
                              ? `(ประตู ${selectedInboundCoords.door} · แถว ${selectedInboundCoords.row} · ชั้น ${selectedInboundCoords.level} · ลำดับ ${selectedInboundCoords.seq ?? "-"})`
                              : `(Door ${selectedInboundCoords.door} · Row ${selectedInboundCoords.row} · L${selectedInboundCoords.level} · #${selectedInboundCoords.seq ?? "-"})`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {inboundPlacementValidation && !inboundPlacementValidation.valid ? (
                            <>
                              <span className="px-1.5 py-0.5 rounded bg-red-600/15 text-red-700 dark:text-red-300 text-[10px] font-extrabold">
                                {isThai ? "พิกัดไม่ผ่านเงื่อนไข" : "Invalid Slot"}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setInboundLevel(inboundRowOccupancy.recommendedLevel);
                                  setInboundManualLocationOverride(null);
                                  focusInboundBatchInput();
                                }}
                                className="text-[10px] font-extrabold underline text-red-700 dark:text-red-200 hover:opacity-80 cursor-pointer"
                              >
                                {isThai
                                  ? `ใช้พิกัดแนะนำ (${inboundPlacementValidation.recommendedLocation})`
                                  : `Use Recommended (${inboundPlacementValidation.recommendedLocation})`}
                              </button>
                            </>
                          ) : selectedInboundCoords.isOccupiedSlot ? (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-700 dark:text-sky-300 text-[10px] font-extrabold">
                              {isThai ? "ช่องนี้มีม้วนอยู่แล้ว" : "Occupied"}
                            </span>
                          ) : selectedInboundCoords.isAutoRecommended ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                              {isThai ? "ตำแหน่งถัดไปอัตโนมัติ" : "Auto Next"}
                            </span>
                          ) : (
                            <>
                              <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-300 text-[10px] font-extrabold">
                                {isThai ? "เลือกช่องเอง" : "Custom Slot"}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setInboundLevel(inboundRowOccupancy.recommendedLevel);
                                  setInboundManualLocationOverride(null);
                                  focusInboundBatchInput();
                                }}
                                className="text-[10px] font-extrabold underline text-emerald-700 dark:text-emerald-300 hover:opacity-80 cursor-pointer"
                              >
                                {isThai
                                  ? `กลับตำแหน่งถัดไป (${inboundRowOccupancy.recommendedLocation})`
                                  : `Use Next (${inboundRowOccupancy.recommendedLocation})`}
                              </button>
                            </>
                          )}
                        </div>
                        {inboundPlacementValidation && !inboundPlacementValidation.valid && (
                          <div className="w-full pt-1 border-t border-red-200/70 dark:border-red-800/60 flex items-start gap-1.5 text-[10.5px] font-bold">
                            <AlertTriangle size={13} className="shrink-0 mt-0.5 text-red-500" />
                            <span>
                              {isThai
                                ? inboundPlacementValidation.reasonTh
                                : inboundPlacementValidation.reasonEn}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-0.5 flex items-center gap-1">
                      <ShieldCheck size={11} className="text-indigo-500 shrink-0" />
                      <span>
                        {isThai
                          ? `จำกัดความสูงสูงสุด ${MAX_STACK_LEVEL} ชั้น · การวางชั้น 2–${MAX_STACK_LEVEL} ลูกที่ k ต้องมีฐานชั้นล่างลูกที่ k และ k+1 รองรับครบทั้ง 2 ลูก`
                          : `Max ${MAX_STACK_LEVEL} levels · Upper levels (L2–L${MAX_STACK_LEVEL}) slot k require BOTH lower-level coils #k and #(k+1).`}
                      </span>
                    </p>
                  </div>
                </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Recent Inbound Coils Table (4 Columns: วัน-เวลารับเข้า, Batch, Location, สถานะ — Available & Scanned only, 20 items/page) */}
          {(() => {
            const availableInboundCoils = coilStock.filter((c) => {
              if (c.status !== "available") return false;
              if (!c.location || c.location === "-") return false;
              if (!inboundSearch.trim()) return true;
              const q = inboundSearch.toLowerCase();
              return `${c.batch} ${c.location}`.toLowerCase().includes(q);
            });
            const totalInboundPages = Math.max(
              1,
              Math.ceil(availableInboundCoils.length / INBOUND_PAGE_SIZE)
            );
            const safeInboundPage = Math.min(Math.max(1, inboundPage), totalInboundPages);
            const startIdx = (safeInboundPage - 1) * INBOUND_PAGE_SIZE;
            const pagedInboundCoils = availableInboundCoils.slice(
              startIdx,
              startIdx + INBOUND_PAGE_SIZE
            );
            const startNum = availableInboundCoils.length === 0 ? 0 : startIdx + 1;
            const endNum = Math.min(
              safeInboundPage * INBOUND_PAGE_SIZE,
              availableInboundCoils.length
            );
            const maxPageButtons = 5;
            let pageStart = Math.max(1, safeInboundPage - Math.floor(maxPageButtons / 2));
            const pageEnd = Math.min(totalInboundPages, pageStart + maxPageButtons - 1);
            pageStart = Math.max(1, pageEnd - maxPageButtons + 1);
            const pageNumbers: number[] = [];
            for (let p = pageStart; p <= pageEnd; p++) {
              pageNumbers.push(p);
            }

            return (
              <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="px-3.5 py-2 bg-[#f7f9fb] dark:bg-[#0d1b33] border-b border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Layers size={14} className="text-emerald-500" />
                    <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                      {isThai
                        ? `รายการรับเข้าล่าสุด (${availableInboundCoils.length.toLocaleString()} รายการ)`
                        : `Recent Inbound Coils (${availableInboundCoils.length.toLocaleString()})`}
                    </span>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={inboundSearch}
                      onChange={(e) => {
                        setInboundSearch(e.target.value);
                        setInboundPage(1);
                      }}
                      placeholder={isThai ? "ค้นหา Batch หรือ Location..." : "Search Batch or Location..."}
                      className="field w-full !h-[30px] !min-h-[30px] !pl-8 !pr-2.5 !py-0 !rounded-[4px] !text-[11.5px] font-medium border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr>
                        <th>{isThai ? "วัน-เวลารับเข้า" : "Timestamp"}</th>
                        <th>Batch</th>
                        <th>Location</th>
                        <th>{isThai ? "สถานะ" : "Status"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedInboundCoils.map((c) => (
                        <tr key={c.id}>
                          <td className="font-mono text-[11px]">{c.scanTimestamp}</td>
                          <td>
                            <span className="code font-mono font-bold">{c.batch}</span>
                          </td>
                          <td>
                            <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 font-mono font-bold text-[11px]">
                              {c.location}
                            </span>
                          </td>
                          <td>
                            <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-emerald-500/20 text-emerald-400">
                              {isThai ? "พร้อมใช้" : "Available"}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {availableInboundCoils.length === 0 && (
                        <tr>
                          <td colSpan={4} className="text-center py-8 text-slate-400">
                            {isThai
                              ? "ยังไม่มีรายการเหล็กม้วนสถานะพร้อมใช้ กรุณาเลือก Location และสแกนรหัส Batch เพื่อเริ่มรับเข้า"
                              : "No available inbound coil records yet."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {availableInboundCoils.length > 0 && (
                  <div className="px-3.5 py-2.5 border-t border-[#e5eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 bg-[#f9fbfc] dark:bg-[#0d1b33]">
                    <span>
                      {isThai
                        ? `แสดง ${startNum.toLocaleString()}–${endNum.toLocaleString()} จากทั้งหมด ${availableInboundCoils.length.toLocaleString()} รายการ (หน้า ${safeInboundPage.toLocaleString()} / ${totalInboundPages.toLocaleString()} • 20 รายการ/หน้า)`
                        : `Showing ${startNum.toLocaleString()}–${endNum.toLocaleString()} of ${availableInboundCoils.length.toLocaleString()} items (Page ${safeInboundPage.toLocaleString()} / ${totalInboundPages.toLocaleString()} • 20/page)`}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={safeInboundPage <= 1}
                        onClick={() => setInboundPage(1)}
                        title={isThai ? "หน้าแรก" : "First page"}
                        className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center cursor-pointer"
                      >
                        <ChevronsLeft size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={safeInboundPage <= 1}
                        onClick={() => setInboundPage((p) => Math.max(1, p - 1))}
                        className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <ChevronLeft size={13} />
                        <span>{isThai ? "ก่อนหน้า" : "Prev"}</span>
                      </button>

                      {pageNumbers.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setInboundPage(p)}
                          className={`h-[26px] min-w-[26px] px-2 rounded-[4px] font-mono font-bold cursor-pointer ${
                            p === safeInboundPage
                              ? "bg-emerald-600 text-white"
                              : "border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646]"
                          }`}
                        >
                          {p}
                        </button>
                      ))}

                      <button
                        type="button"
                        disabled={safeInboundPage >= totalInboundPages}
                        onClick={() =>
                          setInboundPage((p) => Math.min(totalInboundPages, p + 1))
                        }
                        className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>{isThai ? "ถัดไป" : "Next"}</span>
                        <ChevronRight size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={safeInboundPage >= totalInboundPages}
                        onClick={() => setInboundPage(totalInboundPages)}
                        title={isThai ? "หน้าสุดท้าย" : "Last page"}
                        className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center cursor-pointer"
                      >
                        <ChevronsRight size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* =====================================================================
          TAB 2: จ่ายออก (ISSUE / OPERATOR RECEIVE AT MACHINE)
         ===================================================================== */}
      {activeMode === "operator_receive" && (
        <div className="space-y-2 sm:space-y-2.5">
          {/* Machine Selection Grid Card for Operator */}
          <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] p-2.5 sm:p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2 sm:space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-500 dark:text-indigo-400 text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="min-w-0">
                  <span className="text-[12px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isThai ? (
                      <>
                        <span className="sm:hidden">เลือกเครื่องจักร</span>
                        <span className="hidden sm:inline">หน้างาน — เลือกเครื่องจักรและเลือก Batch ที่เหลือ (Shop Floor Selection)</span>
                      </>
                    ) : (
                      "Shop Floor — Machine & Batch Selection"
                    )}
                  </span>
                  <p className="hidden sm:block text-[11px] text-[#556b82] dark:text-slate-400 m-0">
                    {isThai
                      ? "เลือกเครื่องจักรเพื่อดูรายการ Batch ที่คลังคัดกรองส่งมา ติ๊ก Checkbox เลือก Batch ที่ต้องการใช้งาน (เลือกได้มากกว่าจำนวนเบิกตามแผน) และสแกนจ่ายออกเข้าเครื่อง"
                      : "Select machine to pick from warehouse-filtered Batches via checkboxes (no quantity limit) and scan to issue coils"}
                  </p>
                </div>
              </div>

              {/* Machine Category Filter Buttons + Add Machine */}
              <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap w-full sm:w-auto">
                <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1 w-full sm:w-auto sm:flex-initial">
                  {coilMachineCategories.map((cat) => {
                    const isActive = activeMachineCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setActiveMachineCategory(cat.id);
                          if (!cat.machines.includes(selectedMachineId) && cat.machines.length > 0) {
                            setSelectedMachineId(cat.machines[0]);
                          }
                        }}
                        className={`h-[28px] sm:h-[26px] px-2 sm:px-2.5 rounded-[4px] !text-[10.5px] sm:!text-[11px] font-semibold leading-none border transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center ${
                          isActive
                            ? "bg-indigo-600 text-white border-indigo-500 shadow-xs"
                            : "bg-[#f5f7f9] dark:bg-[#0c1930] text-slate-600 dark:text-slate-300 border-[#d9e0e5] dark:border-[#1e3a5f]"
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handleToggleManageMachinesMode}
                  aria-pressed={isManageMachinesMode}
                  className={`hidden sm:flex h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    isManageMachinesMode
                      ? "bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500 shadow-xs"
                      : "bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-200 border-[#cbd7e4] dark:border-[#2a4a75] hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300"
                  }`}
                >
                  {isManageMachinesMode ? <Check size={12} /> : <Settings2 size={12} />}
                  <span>
                    {isManageMachinesMode
                      ? isThai
                        ? "เสร็จสิ้น"
                        : "Done"
                      : isThai
                      ? "จัดการเครื่องจักร"
                      : "Manage Machines"}
                  </span>
                </button>
              </div>
            </div>

            {renderCoilMachineManageBars("indigo")}

            {/* Machine Cards Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5">
              {(
                coilMachineCategories.find((c) => c.id === activeMachineCategory)?.machines ||
                coilMachines
              ).map((mId) => {
                const isSelected = selectedMachineId === mId;
                const isEditing = isManageMachinesMode && editingMachineId === mId;
                const isPendingDelete = isManageMachinesMode && pendingDeleteMachineId === mId;
                const mOrders = stagingOrders.filter((o) => o.machineId === mId);
                const sentOrdersCount = mOrders.filter((o) => o.sentToFloor).length;
                const readyCount = mOrders.reduce(
                  (acc, o) => acc + o.items.filter((i) => i.status === "staged").length,
                  0
                );
                const issuedCount = mOrders.reduce(
                  (acc, o) => acc + o.items.filter((i) => i.status === "issued").length,
                  0
                );
                const totalCount = mOrders.reduce((acc, o) => acc + o.items.length, 0);
                const officeConfirmedOrdersCount = mOrders.filter((o) =>
                  isOrderOfficeConfirmed(o)
                ).length;

                return (
                  <div
                    key={mId}
                    className={`rounded-[5px] border flex flex-col overflow-hidden transition-colors ${
                      isPendingDelete
                        ? "bg-rose-50 dark:bg-rose-950/40 border-rose-500 ring-1 ring-rose-500/40"
                        : isEditing
                        ? "bg-amber-50 dark:bg-amber-950/35 border-amber-500 ring-1 ring-amber-500/40"
                        : isSelected
                        ? "bg-indigo-600/15 dark:bg-indigo-500/20 border-indigo-500 ring-1 ring-indigo-500/30"
                        : isManageMachinesMode
                        ? "bg-white dark:bg-[#0c1930] border-dashed border-indigo-300 dark:border-indigo-500/50 hover:border-indigo-500"
                        : "bg-[#f7f9fb] dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-indigo-400"
                    }`}
                  >
                    <button
                      type="button"
                      data-rbac-allow="true"
                      onClick={() => setSelectedMachineId(mId)}
                      className="w-full flex-1 p-1.5 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span
                          className={`text-[11.5px] font-bold font-mono truncate ${
                            isSelected
                              ? "text-indigo-600 dark:text-indigo-300"
                              : "text-[#1d2d3e] dark:text-slate-100"
                          }`}
                        >
                          {mId}
                        </span>
                        {officeConfirmedOrdersCount > 0 ? (
                          <span className="px-1 py-0.5 rounded-[3px] bg-emerald-600 text-white text-[9px] font-bold leading-none shrink-0">
                            {isThai
                              ? `ยืนยัน ${officeConfirmedOrdersCount}`
                              : `OK ${officeConfirmedOrdersCount}`}
                          </span>
                        ) : sentOrdersCount > 0 ? (
                          <span className="px-1 py-0.5 rounded-[3px] bg-indigo-600 text-white text-[9px] font-bold leading-none shrink-0">
                            {sentOrdersCount} {isThai ? "ใบ" : "Ord"}
                          </span>
                        ) : readyCount > 0 ? (
                          <span className="px-1 py-0.5 rounded-[3px] bg-amber-500 text-white text-[9px] font-bold leading-none shrink-0">
                            {readyCount}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {officeConfirmedOrdersCount > 0
                          ? isThai
                            ? `Office ยืนยัน ${officeConfirmedOrdersCount}/${sentOrdersCount || mOrders.length} ใบ`
                            : `Office OK ${officeConfirmedOrdersCount}/${sentOrdersCount || mOrders.length}`
                          : sentOrdersCount > 0
                          ? `${isThai ? "ส่งหน้างาน" : "Floor"} ${sentOrdersCount} · ${readyCount} ${
                              isThai ? "เลือก" : "Sel"
                            }`
                          : totalCount > 0
                          ? `${issuedCount}/${totalCount} ${isThai ? "จ่ายแล้ว" : "Issued"}`
                          : isThai
                          ? "ไม่มี Order"
                          : "No Order"}
                      </div>
                    </button>

                    {isManageMachinesMode && (
                      <div className="grid grid-cols-2 border-t border-[#e2e8f0] dark:border-[#1e3a5f] bg-white/80 dark:bg-[#091426]/80">
                        <button
                          type="button"
                          aria-label={isThai ? `แก้ไขเครื่อง ${mId}` : `Rename machine ${mId}`}
                          title={isThai ? `แก้ไขชื่อเครื่อง ${mId}` : `Rename machine ${mId}`}
                          onClick={() => handleStartRenameCoilMachine(mId)}
                          className={`h-[22px] flex items-center justify-center gap-1 !text-[10px] font-semibold border-r border-[#e2e8f0] dark:border-[#1e3a5f] transition-colors cursor-pointer ${
                            isEditing
                              ? "bg-amber-500 text-white"
                              : "text-slate-600 dark:text-slate-300 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-500/20 dark:hover:text-amber-300"
                          }`}
                        >
                          <Pencil size={10} />
                          <span>{isThai ? "แก้" : "Edit"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={coilMachines.length <= 1}
                          aria-label={isThai ? `ลบเครื่อง ${mId}` : `Delete machine ${mId}`}
                          title={
                            coilMachines.length <= 1
                              ? isThai
                                ? "ต้องเหลืออย่างน้อย 1 เครื่อง"
                                : "At least 1 machine required"
                              : isThai
                              ? `ลบเครื่อง ${mId}`
                              : `Delete machine ${mId}`
                          }
                          onClick={() => {
                            setEditingMachineId(null);
                            setEditMachineInput("");
                            setPendingDeleteMachineId((prev) => (prev === mId ? null : mId));
                          }}
                          className={`h-[22px] flex items-center justify-center gap-1 !text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            isPendingDelete
                              ? "bg-rose-600 text-white"
                              : "text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                          }`}
                        >
                          <Trash2 size={10} />
                          <span>{isThai ? "ลบ" : "Del"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Shop Floor Batch Selection & Issue Table */}
          <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e5eaee] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="w-5 h-5 rounded-full bg-indigo-500/20 text-indigo-500 dark:text-indigo-400 text-[11px] font-bold flex items-center justify-center">
                  2
                </span>
                <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isThai
                    ? `รายการใบสั่งเบิกหน้างานสำหรับเครื่อง:`
                    : `Shop Floor Pick Lists for Machine:`}
                </span>
                <span className="px-2 py-0.5 rounded-[4px] bg-indigo-500/15 border border-indigo-500/35 text-indigo-600 dark:text-indigo-300 font-mono font-bold text-[11.5px]">
                  {selectedMachineId}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  ({machineFilteredOrders.length} {isThai ? "ใบสั่งเบิก" : "Orders"})
                </span>
              </div>

              {machineFilteredOrders.some(
                (ord) =>
                  !ord.operatorDismissed &&
                  !dismissedOperatorOrders.includes(ord.orderNo) &&
                  isOrderOfficeConfirmed(ord)
              ) && (
                <button
                  type="button"
                  data-testid="operator-machine-scan-btn"
                  onClick={() => {
                    setOperatorBarcodeInput("");
                    setOperatorScanStatus({
                      type: "idle",
                      message: isThai
                        ? `พร้อมสแกนบาร์โค้ด Batch (10 หลัก) เพื่อจ่ายออกเข้าเครื่อง ${selectedMachineId}`
                        : `Ready to scan 10-digit Batch for ${selectedMachineId}`,
                    });
                    setIsOperatorCameraActive(true);
                    setIsOperatorScannerOpen(true);
                  }}
                  className="h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none flex items-center gap-1.5 transition-colors whitespace-nowrap bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs cursor-pointer"
                >
                  <ScanLine size={13} />
                  <span>
                    {isThai
                      ? `สแกนจ่ายเข้าเครื่อง ${selectedMachineId}`
                      : `Scan Issue to ${selectedMachineId}`}
                  </span>
                </button>
              )}
            </div>

            {(() => {
              const visibleOperatorOrders = machineFilteredOrders.filter(
                (ord) =>
                  !ord.operatorDismissed && !dismissedOperatorOrders.includes(ord.orderNo)
              );

              if (machineFilteredOrders.length === 0) {
                return (
                  <div className="py-10 text-center space-y-1.5">
                    <Cpu size={28} className="mx-auto text-slate-400 opacity-50" />
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-300">
                      {isThai
                        ? `ยังไม่มีใบสั่งเบิกที่ส่งมาสำหรับเครื่องจักร ${selectedMachineId}`
                        : `No Pick List orders prepared for Machine ${selectedMachineId}`}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isThai
                        ? "กรุณาให้เจ้าหน้าที่คลังคัดกรอง Batch และกดส่งข้อมูลให้หน้างานในเมนู '- เตรียมเบิก' ก่อน"
                        : "Please filter Batches and send to floor in '- Staging' first."}
                    </div>
                  </div>
                );
              }

              if (visibleOperatorOrders.length === 0) {
                return (
                  <div className="py-8 text-center space-y-2">
                    <CheckCircle2 size={28} className="mx-auto text-emerald-500" />
                    <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {isThai
                        ? `ใบสั่งเบิกของเครื่อง ${selectedMachineId} ถูกจ่ายออกครบและซ่อนไว้แล้ว`
                        : `All completed orders for ${selectedMachineId} are hidden`}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDismissedOperatorOrders([])}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-[#0c1930] border border-slate-300 dark:border-[#1e3a5f] text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {isThai ? "แสดงใบสั่งเบิกทั้งหมดอีกครั้ง" : "Show All Orders"}
                    </button>
                  </div>
                );
              }

              return (
                <div className="space-y-4">
                  {visibleOperatorOrders.map((ord) => {
                    const ordKey = ord.orderNo.toUpperCase();
                    const excludedSet = new Set(
                      (ord.excludedBatches || []).map((b) => String(b || "").trim().toUpperCase())
                    );
                    const plannedQty =
                      ord.plannedCoilQty && ord.plannedCoilQty > 0
                        ? ord.plannedCoilQty
                        : ord.items[0]?.coilQty && ord.items[0].coilQty > 0
                        ? ord.items[0].coilQty
                        : Math.max(1, ord.items.length);
                    const firstItm = ord.items[0];
                    const readyToReceiveCount = ord.items.filter(
                      (i) => i.status === "staged"
                    ).length;
                    const issuedCount = ord.items.filter(
                      (i) => i.status === "issued"
                    ).length;
                    const isAllIssued =
                      ord.items.length > 0 &&
                      ord.items.every((i) => i.status === "issued");

                    const isOfficeConfirmed = isOrderOfficeConfirmed(ord);
                    const isFloorLocked =
                      isOfficeConfirmed || Boolean(floorConfirmedLockedMap[ordKey]);
                    const effectiveCandidates = getEffectiveFloorCandidateBatches(ord);

                    // Build enriched candidate rows sent from Warehouse (- เตรียมเบิก)
                    // Once Office confirms, ONLY Office-confirmed Batches remain here.
                    const candidateRows = effectiveCandidates.map((c) => {
                      const b = c.batch.trim().toUpperCase();
                      const stockRec = stockBalanceByBatchMap.get(b);
                      const itemMatch = ord.items.find(
                        (i) => i.batch.trim().toUpperCase() === b
                      );
                      const layoutVal =
                        stockRec && hasAssignedWarehouseLocation(stockRec.location)
                          ? stockRec.location
                          : c.layout && c.layout !== "-"
                          ? c.layout
                          : itemMatch?.sourceLocation && itemMatch.sourceLocation !== "-"
                          ? itemMatch.sourceLocation
                          : "-";
                      const weightVal =
                        stockRec && Number(stockRec.weightKg) > 0
                          ? Number(stockRec.weightKg)
                          : Number(c.weightKg || itemMatch?.weightKg || 0);
                      const condVal =
                        stockRec?.conditionText || c.conditionText || "-";
                      const isIssued = itemMatch?.status === "issued";
                      const isPlanLocked = Boolean(
                        c.isPlanLockedBatch || itemMatch?.isPlanLockedBatch
                      );
                      return {
                        batch: b,
                        weightKg: weightVal,
                        layout: layoutVal,
                        conditionText: condVal,
                        isIssued,
                        isStaged: itemMatch?.status === "staged",
                        isPlanLockedBatch: isPlanLocked,
                        isLocked: isIssued || isPlanLocked || isFloorLocked,
                      };
                    });

                    const hasFloorCandidates = Boolean(
                      (ord.sentToFloor || isOfficeConfirmed) && candidateRows.length > 0
                    );
                    const effectiveSelected = isOfficeConfirmed
                      ? candidateRows.map((r) => r.batch)
                      : getFloorEffectiveSelectedBatches(ord);
                    const effectiveSelectedSet = new Set(effectiveSelected);
                    const savedSelected = Array.from(
                      new Set([
                        ...Array.from(getFloorLockedBatchesForOrder(ord)),
                        ...(ord.floorSelectedBatches || []).map((b) => b.toUpperCase()),
                      ])
                    );
                    const isDirtySelection =
                      !isOfficeConfirmed &&
                      (effectiveSelected.length !== savedSelected.length ||
                        effectiveSelected.some((b) => !savedSelected.includes(b)));

                    const selectableCandidateBatches = candidateRows
                      .filter((r) => !r.isLocked)
                      .map((r) => r.batch);
                    const isAllSelectableChecked =
                      selectableCandidateBatches.length > 0 &&
                      selectableCandidateBatches.every((b) => effectiveSelectedSet.has(b));
                    const selectedRowsInOrder = candidateRows.filter((r) =>
                      effectiveSelectedSet.has(r.batch)
                    );
                    const selectedTotalWeightKg = selectedRowsInOrder.reduce(
                      (sum, r) => sum + (Number(r.weightKg) || 0),
                      0
                    );
                    const overPlanCount = Math.max(0, selectedRowsInOrder.length - plannedQty);

                    const hasLegacyActiveItems =
                      !hasFloorCandidates &&
                      (ord.isTemporary ||
                        ord.items.some(
                          (i) =>
                            (i.status === "staged" || i.status === "issued") &&
                            Boolean(i.batch && i.batch.trim() && i.batch.trim() !== "-")
                        ));
                    const isLegacyExpanded = expandedOrderNos.includes(ord.orderNo);

                    const floorPlanRow = buildPickListTableRow(ord, plannedQty);
                    const floorValidation = validateFloorBatchSelection(
                      selectedRowsInOrder.length,
                      plannedQty
                    );
                    const floorStatusTone = getFloorOrderStatusTone({
                      isOfficeConfirmed,
                      hasFloorSelection:
                        hasFloorCandidates &&
                        (selectedRowsInOrder.length > 0 || savedSelected.length > 0),
                      isFloorLocked,
                    });
                    const floorHeaderClasses = getOrderHeaderToneClasses(floorStatusTone);
                    const pairedFloor = pairRowsByStorage(candidateRows);
                    const floorLayout = buildStorageDisplayLayout(pairedFloor);
                    const hasFloorRightCol = Boolean(floorLayout.rightColumn);
                    const floorLeftSelectable = (floorLayout.leftColumn?.rows || [])
                      .filter((r) => !r.isLocked)
                      .map((r) => r.batch);
                    const floorRightSelectable = (floorLayout.rightColumn?.rows || [])
                      .filter((r) => !r.isLocked)
                      .map((r) => r.batch);
                    const isAllFloorLeftChecked =
                      floorLeftSelectable.length > 0 &&
                      floorLeftSelectable.every((b) => effectiveSelectedSet.has(b));
                    const isAllFloorRightChecked =
                      floorRightSelectable.length > 0 &&
                      floorRightSelectable.every((b) => effectiveSelectedSet.has(b));

                    const renderFloorSideCells = (
                      row: (typeof candidateRows)[number] | undefined,
                      showDivider: boolean
                    ) => {
                      const dividerCls = showDivider
                        ? "border-l-[3px] border-solid border-l-slate-400 dark:border-l-slate-500"
                        : "";
                      const emptyBg =
                        "bg-white dark:bg-[#0d1a33] border-b border-[#edf1f5] dark:border-[#162846] text-slate-300 dark:text-slate-600";

                      if (!row) {
                        return (
                          <>
                            <td className={`px-1.5 py-1.5 text-center ${emptyBg} ${dividerCls}`}>
                              -
                            </td>
                            <td className={`px-2 py-1.5 ${emptyBg}`}>-</td>
                            <td className={`px-2 py-1.5 text-right ${emptyBg}`}>-</td>
                            <td className={`px-2 py-1.5 ${emptyBg}`}>-</td>
                          </>
                        );
                      }

                      const isChecked = effectiveSelectedSet.has(row.batch);
                      const isRowDisabled = row.isLocked || isFloorLocked;
                      const isConfirmedChecked = isChecked && isRowDisabled;
                      const floorBatchTextTone = getConfirmedBatchTextTone({
                        isConfirmedContext: isOfficeConfirmed,
                        isIssued: Boolean(row.isIssued),
                      });
                      const cellBg =
                        floorBatchTextTone === "green"
                          ? "bg-emerald-50/75 dark:bg-emerald-950/35 border-b border-emerald-200/80 dark:border-emerald-900/60 cursor-default"
                          : floorBatchTextTone === "red"
                          ? "bg-rose-50/45 dark:bg-rose-950/20 border-b border-rose-200/70 dark:border-rose-900/50 cursor-default"
                          : isConfirmedChecked
                          ? "bg-emerald-50/75 dark:bg-emerald-950/35 border-b border-emerald-200/80 dark:border-emerald-900/60 cursor-default"
                          : isRowDisabled
                          ? "bg-slate-50/80 dark:bg-[#0b172b] border-b border-[#e5eaf0] dark:border-[#162846] cursor-not-allowed"
                          : isChecked
                          ? "bg-emerald-50/50 dark:bg-emerald-950/25 border-b border-emerald-200/70 dark:border-emerald-900/50 cursor-pointer"
                          : "bg-white dark:bg-[#0d1a33] border-b border-[#e5eaf0] dark:border-[#182d4d] cursor-pointer";
                      const checkedEdgeCls = isChecked
                        ? isRowDisabled
                          ? "shadow-[inset_3px_0_0_#059669]"
                          : "shadow-[inset_3px_0_0_#10b981]"
                        : "";
                      const handleClick = () => {
                        if (isRowDisabled) return;
                        handleToggleFloorSelectBatch(ord, row.batch);
                      };

                      return (
                        <>
                          <td
                            onClick={handleClick}
                            className={`px-1.5 py-1.5 text-center align-middle ${cellBg} ${dividerCls} ${checkedEdgeCls}`}
                          >
                            {isRowDisabled ? (
                              <span
                                className="inline-flex items-center justify-center relative"
                                title={
                                  isChecked
                                    ? isThai
                                      ? "เลือกและยืนยันแล้ว"
                                      : "Selected & Confirmed"
                                    : isThai
                                    ? "ไม่ได้เลือก (ล็อก)"
                                    : "Not selected (Locked)"
                                }
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled
                                  readOnly
                                  aria-label={row.batch}
                                  className="sr-only"
                                />
                                {isChecked ? (
                                  <span className="w-4 h-4 rounded-[3px] bg-emerald-600 border border-emerald-700 text-white inline-flex items-center justify-center shadow-xs">
                                    <Check size={11} strokeWidth={3} />
                                  </span>
                                ) : (
                                  <span className="w-4 h-4 rounded-[3px] bg-white dark:bg-[#0d1a33] border border-slate-300 dark:border-slate-600 inline-flex items-center justify-center" />
                                )}
                              </span>
                            ) : (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onClick={(e) => e.stopPropagation()}
                                onChange={handleClick}
                                className="w-4 h-4 accent-emerald-600 cursor-pointer align-middle"
                              />
                            )}
                          </td>
                          <td
                            onClick={handleClick}
                            className={`px-2 py-1.5 align-middle font-mono ${cellBg}`}
                          >
                            <div className="flex items-center gap-1 flex-wrap">
                              <span
                                className={`font-bold text-[11px] ${
                                  floorBatchTextTone === "green"
                                    ? "text-emerald-700 dark:text-emerald-300"
                                    : floorBatchTextTone === "red"
                                    ? "text-rose-600 dark:text-rose-400"
                                    : isChecked
                                    ? "text-emerald-800 dark:text-emerald-200"
                                    : isRowDisabled
                                    ? "text-slate-500 dark:text-slate-400"
                                    : "text-slate-800 dark:text-slate-100"
                                }`}
                              >
                                {row.batch}
                              </span>
                              {row.isPlanLockedBatch && (
                                <span className="px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[9px] font-bold inline-flex items-center gap-0.5 leading-none">
                                  <Lock size={8} />
                                  <span>{isThai ? "ตามแผน" : "Plan"}</span>
                                </span>
                              )}
                              {row.isIssued ? (
                                <span className="px-1 py-0.5 rounded bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold leading-none">
                                  {isThai ? "จ่ายแล้ว" : "Issued"}
                                </span>
                              ) : isOfficeConfirmed ? (
                                <span className="px-1 py-0.5 rounded bg-emerald-600/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 text-[9px] font-bold inline-flex items-center gap-0.5 leading-none">
                                  <ShieldCheck size={8} />
                                  <span>{isThai ? "ยืนยันแล้ว" : "Confirmed"}</span>
                                </span>
                              ) : isChecked ? (
                                <span className="px-1 py-0.5 rounded bg-emerald-600/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 text-[9px] font-bold leading-none">
                                  {isFloorLocked
                                    ? isThai
                                      ? "ส่งยืนยันแล้ว"
                                      : "Submitted"
                                    : isThai
                                    ? "เลือกใช้"
                                    : "Selected"}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td
                            onClick={handleClick}
                            className={`px-2 py-1.5 text-right align-middle font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                              floorBatchTextTone === "green"
                                ? "!text-emerald-700 dark:!text-emerald-300"
                                : floorBatchTextTone === "red"
                                ? "!text-rose-600 dark:!text-rose-400"
                                : isChecked
                                ? "text-slate-900 dark:text-slate-100"
                                : isRowDisabled
                                ? "text-slate-500 dark:text-slate-400"
                                : "text-slate-700 dark:text-slate-200"
                            } ${cellBg}`}
                          >
                            {row.weightKg > 0 ? `${row.weightKg.toLocaleString()} kg` : "-"}
                          </td>
                          <td
                            onClick={handleClick}
                            className={`px-2 py-1.5 align-middle font-mono text-[11px] whitespace-nowrap truncate ${cellBg}`}
                          >
                            {row.layout && row.layout !== "-" ? (
                              <span
                                className={
                                  isChecked
                                    ? "font-semibold text-sky-800 dark:text-sky-300"
                                    : isRowDisabled
                                    ? "text-slate-500 dark:text-slate-400"
                                    : "font-semibold text-sky-700 dark:text-sky-300"
                                }
                              >
                                {row.layout}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                        </>
                      );
                    };

                    return (
                      <div
                        key={ord.orderNo}
                        data-testid={`floor-order-card-${ord.orderNo}`}
                        data-office-confirmed={isOfficeConfirmed ? "true" : "false"}
                        data-floor-locked={isFloorLocked ? "true" : "false"}
                        data-status-tone={floorStatusTone}
                        className={`rounded-[6px] border overflow-hidden bg-white dark:bg-[#0d1a33] ${floorHeaderClasses.cardBorder}`}
                      >
                        {/* Mobile Compact Status Strip (matching - เตรียมเบิก) */}
                        <div
                          className={`sm:hidden w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left border-b ${floorHeaderClasses.theadBorder} ${floorHeaderClasses.mobileStripBg}`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-mono text-[11px] font-bold truncate ${floorHeaderClasses.orderNoText}`}
                            >
                              {floorPlanRow.orderNo}
                            </span>
                            {ord.isTemporary && (
                              <span className="px-1 py-0.5 rounded-[3px] bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[8.5px] font-bold leading-none shrink-0">
                                TEMP
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 tabular-nums text-[10px] font-semibold">
                            <span className="text-slate-700 dark:text-slate-200">
                              {floorPlanRow.qty} {isThai ? "ม้วน" : "c"}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {(floorPlanRow.weightKg / 1000).toFixed(1)}T
                            </span>
                            {isOfficeConfirmed ? (
                              <span className="px-1.5 py-0.5 rounded-[3px] bg-emerald-600 text-white text-[9px] font-bold leading-none">
                                {isThai ? "ยืนยันแล้ว" : "OK"}
                              </span>
                            ) : isFloorLocked ? (
                              <span className="px-1.5 py-0.5 rounded-[3px] bg-slate-500/20 text-slate-600 dark:text-slate-300 text-[9px] font-bold leading-none">
                                {isThai ? "ล็อก" : "Locked"}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Per-Order 13-Column Header Table (matching - เตรียมเบิก) */}
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-[11px]">
                            <thead
                              className={`border-b ${floorHeaderClasses.theadBorder} ${floorHeaderClasses.theadBg}`}
                            >
                              <tr className={floorHeaderClasses.theadText}>
                                <th className={`!px-2 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  ใบสั่งผลิต
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-center text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  เครื่องจักร
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  Material Code
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  Batch no.
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  หนา Cert.
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  Aiming
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  กว้าง
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  จำนวน
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  น้ำหนัก
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  ผู้ผลิต
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-center text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  Auto skin
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  Grade
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  Customer
                                </th>
                                <th className={`!px-1.5 !py-1.5 !text-center text-[10px] font-bold whitespace-nowrap ${floorHeaderClasses.theadBg} ${floorHeaderClasses.theadText} ${floorHeaderClasses.theadBorder}`}>
                                  {isThai ? "จัดการ" : "Actions"}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="bg-white dark:bg-[#0d1a33]">
                                <td className="!px-2 !py-1.5 !text-left whitespace-nowrap align-middle">
                                  <div className="flex items-center gap-1">
                                    {hasLegacyActiveItems && (
                                      <button
                                        type="button"
                                        onClick={() => toggleOrderExpand(ord.orderNo)}
                                        className="w-5 h-5 rounded-[4px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                                      >
                                        {isLegacyExpanded ? (
                                          <ChevronUp size={12} />
                                        ) : (
                                          <ChevronDown size={12} />
                                        )}
                                      </button>
                                    )}
                                    <div>
                                      <div className="flex items-center gap-1">
                                        <span
                                          className={`font-mono font-bold ${floorHeaderClasses.orderNoText}`}
                                        >
                                          {floorPlanRow.orderNo}
                                        </span>
                                        {ord.isTemporary && (
                                          <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-amber-400/50 bg-amber-500/15 px-1 py-0.5 text-[9px] font-bold leading-none text-amber-700 dark:text-amber-300">
                                            TEMP
                                          </span>
                                        )}
                                      </div>
                                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                        {isOfficeConfirmed && (
                                          <span
                                            data-testid={`floor-office-confirmed-badge-${ord.orderNo}`}
                                            className="inline-flex items-center gap-0.5 rounded-[3px] bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold leading-none text-white"
                                          >
                                            <ShieldCheck size={9} />
                                            <span>
                                              {isThai
                                                ? `Office ยืนยันแล้ว (${candidateRows.length})`
                                                : `Confirmed (${candidateRows.length})`}
                                            </span>
                                          </span>
                                        )}
                                        {!isOfficeConfirmed && isFloorLocked && (
                                          <span className="inline-flex items-center gap-0.5 rounded-[3px] bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[9px] font-bold leading-none text-slate-700 dark:text-slate-200">
                                            <Lock size={9} />
                                            <span>
                                              {isThai ? "ยืนยันแล้ว (ล็อก)" : "Locked"}
                                            </span>
                                          </span>
                                        )}
                                        <span className="text-[9px] font-semibold text-amber-700 dark:text-amber-300">
                                          {isThai
                                            ? `พร้อมจ่าย ${readyToReceiveCount}`
                                            : `Ready ${readyToReceiveCount}`}
                                        </span>
                                        <span className="text-[9px] font-semibold text-indigo-600 dark:text-indigo-300">
                                          ·{" "}
                                          {isThai
                                            ? `จ่ายแล้ว ${issuedCount}`
                                            : `Issued ${issuedCount}`}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-center whitespace-nowrap align-middle">
                                  <span className="inline-flex rounded-[3px] bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                    {floorPlanRow.machineId}
                                  </span>
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-left font-mono font-semibold whitespace-nowrap text-sky-800 align-middle dark:text-sky-300">
                                  {floorPlanRow.materialCode}
                                </td>
                                <td
                                  className="!px-1.5 !py-1.5 !text-left font-mono font-semibold whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-100"
                                  title={floorPlanRow.batchNoTooltip || undefined}
                                >
                                  {floorPlanRow.batchNoDisplay !== "-" ? (
                                    <span className="text-blue-700 dark:text-blue-300">
                                      {floorPlanRow.batchNoDisplay}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 dark:text-slate-500">-</span>
                                  )}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-right font-mono whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-slate-200">
                                  {floorPlanRow.certThickness}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-right font-mono whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-slate-200">
                                  {floorPlanRow.aiming}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-right font-mono whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-slate-200">
                                  {floorPlanRow.width}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-right font-mono font-bold whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-white">
                                  {floorPlanRow.qty.toLocaleString()}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-right font-mono font-bold whitespace-nowrap text-orange-700 tabular-nums align-middle dark:text-orange-300">
                                  {floorPlanRow.weightKg > 0
                                    ? floorPlanRow.weightKg.toLocaleString()
                                    : "-"}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-left whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-200">
                                  {floorPlanRow.manufacturer}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-center whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-200">
                                  {floorPlanRow.autoSkin}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-left font-semibold whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-100">
                                  {floorPlanRow.grade}
                                </td>
                                <td
                                  className="max-w-[115px] truncate !px-1.5 !py-1.5 !text-left text-[#1d2d3e] align-middle dark:text-slate-200"
                                  title={
                                    floorPlanRow.customer !== "-"
                                      ? floorPlanRow.customer
                                      : undefined
                                  }
                                >
                                  {floorPlanRow.customer}
                                </td>
                                <td className="!px-1.5 !py-1.5 !text-center whitespace-nowrap align-middle">
                                  <div className="inline-flex items-center justify-center gap-1">
                                    {isOfficeConfirmed && (
                                      <button
                                        type="button"
                                        data-testid={`operator-order-scan-btn-${ord.orderNo}`}
                                        onClick={() => {
                                          setSelectedOrderNo(ord.orderNo);
                                          setOperatorBarcodeInput("");
                                          setOperatorScanStatus({
                                            type: "idle",
                                            message: isThai
                                              ? `พร้อมสแกนบาร์โค้ด Batch จ่ายออก Order ${ord.orderNo} เข้าเครื่อง ${selectedMachineId}`
                                              : `Ready to scan Batch for Order ${ord.orderNo}`,
                                          });
                                          setIsOperatorCameraActive(true);
                                          setIsOperatorScannerOpen(true);
                                        }}
                                        className="h-[23px] px-2 rounded-[4px] bg-indigo-600 hover:bg-indigo-500 text-white !text-[10px] font-semibold leading-none inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                      >
                                        <ScanLine size={11} />
                                        <span>{isThai ? "สแกนจ่าย" : "Scan"}</span>
                                      </button>
                                    )}
                                    {isAllIssued && (
                                      <button
                                        type="button"
                                        onClick={() => handleDismissCompletedOrder(ord)}
                                        className="h-[23px] px-2 rounded-[4px] bg-emerald-600 hover:bg-emerald-500 text-white !text-[10px] font-semibold leading-none inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                      >
                                        <CheckCircle2 size={11} />
                                        <span>{isThai ? "เสร็จสิ้น" : "Done"}</span>
                                      </button>
                                    )}
                                    {!isOfficeConfirmed && !isAllIssued && (
                                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                        {candidateRows.length} Batch
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {/* Shop Floor Side-by-Side Storage E / H Table (NO Condition Text column) */}
                        {hasFloorCandidates ? (
                          <div className="border-t border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33]">
                            {(() => {
                              const showFloorLeftMeta =
                                overPlanCount > 0 ||
                                (!isFloorLocked && !floorValidation.isValid) ||
                                (isFloorLocked && !isOfficeConfirmed);
                              const showFloorRightActions = !isOfficeConfirmed;
                              if (!showFloorLeftMeta && !showFloorRightActions) return null;
                              return (
                                <div className="px-3 py-1.5 bg-white dark:bg-[#0d1a33] border-b border-[#e2e8f0] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {overPlanCount > 0 && (
                                      <span className="px-2 py-0.5 rounded-[3px] text-[10.5px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300">
                                        {isThai
                                          ? `เกินยอด +${overPlanCount} ม้วน (อนุญาต)`
                                          : `+${overPlanCount} Over`}
                                      </span>
                                    )}
                                    {!isFloorLocked && !floorValidation.isValid && (
                                      <span
                                        data-testid={`floor-incomplete-warning-${ord.orderNo}`}
                                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-rose-600 dark:text-rose-400"
                                      >
                                        <AlertTriangle size={11} />
                                        <span>
                                          {isThai
                                            ? `ยังไม่ครบจำนวนเบิก (ขาดอีก ${floorValidation.missingCount} ม้วน)`
                                            : `Incomplete (missing ${floorValidation.missingCount})`}
                                        </span>
                                      </span>
                                    )}
                                    {isFloorLocked && !isOfficeConfirmed && (
                                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                                        <Lock size={10} />
                                        <span>
                                          {isThai
                                            ? 'ยืนยันแล้ว (ล็อกแก้ไข) — แก้ไขได้จากหน้า "- เตรียมเบิก"'
                                            : 'Confirmed & Locked — Edit from "- Staging"'}
                                        </span>
                                      </span>
                                    )}
                                  </div>

                                  {showFloorRightActions && (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      {isFloorLocked ? (
                                        <span className="h-[24px] px-2.5 rounded-[4px] bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10.5px] font-bold inline-flex items-center gap-1">
                                          <Lock size={11} />
                                          <span>
                                            {isThai
                                              ? `ยืนยันส่งแล้ว (${savedSelected.length} Batch)`
                                              : `Submitted (${savedSelected.length})`}
                                          </span>
                                        </span>
                                      ) : (
                                        <>
                                          {selectableCandidateBatches.length > 0 &&
                                            selectedRowsInOrder.some((r) => !r.isLocked) && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleToggleAllFloorSelectBatches(
                                                    ord,
                                                    selectableCandidateBatches,
                                                    false
                                                  )
                                                }
                                                className="h-[24px] px-2 rounded-[4px] border border-slate-300 dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 !text-[10.5px] font-semibold cursor-pointer"
                                              >
                                                {isThai ? "ล้างที่เลือก" : "Clear"}
                                              </button>
                                            )}
                                          <button
                                            type="button"
                                            data-testid={`floor-confirm-btn-${ord.orderNo}`}
                                            onClick={() =>
                                              handleConfirmFloorSelectedBatches(ord, candidateRows)
                                            }
                                            className={`h-[25px] px-3 rounded-[4px] !text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                                              !floorValidation.isValid
                                                ? "bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-600"
                                                : isDirtySelection
                                                ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs"
                                                : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs"
                                            }`}
                                          >
                                            <CheckCircle2 size={12} />
                                            <span>
                                              {isThai
                                                ? `ยืนยันส่งกลับ Office (${selectedRowsInOrder.length}/${plannedQty})`
                                                : `Confirm to Office (${selectedRowsInOrder.length}/${plannedQty})`}
                                            </span>
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {/* Dynamic Storage E / H Table — balanced 2-col for single storage (>=2), clean 1-col for 1 item, NO Condition Text */}
                            <div className="max-h-72 overflow-auto bg-white dark:bg-[#0d1a33]">
                              <table
                                data-testid={`floor-batch-table-${ord.orderNo}`}
                                data-storage-mode={floorLayout.mode}
                                className={`${
                                  hasFloorRightCol
                                    ? "!w-full min-w-[780px]"
                                    : "!w-full sm:!w-1/2 min-w-[390px] sm:!border-r sm:border-[#d9e0e5] dark:sm:border-[#1e3a5f]"
                                } table-fixed border-collapse text-[11px]`}
                              >
                                <colgroup>
                                  <col className="w-[36px]" />
                                  <col />
                                  <col className="w-[96px]" />
                                  <col className="w-[84px]" />
                                  {hasFloorRightCol && (
                                    <>
                                      <col className="w-[36px]" />
                                      <col />
                                      <col className="w-[96px]" />
                                      <col className="w-[84px]" />
                                    </>
                                  )}
                                </colgroup>
                                <thead>
                                  {floorLayout.leftColumn && (
                                    <tr className="h-[28px]">
                                      <th
                                        colSpan={4}
                                        data-testid={`floor-storage-header-${ord.orderNo}-left`}
                                        className={`sticky top-0 z-20 px-2.5 py-1 text-left text-[11px] font-bold bg-[#f8fafc] dark:bg-[#0f1f3a] border-b-2 ${
                                          floorLayout.leftColumn.storage === "E"
                                            ? "text-sky-800 dark:text-sky-300 border-b-sky-500/80"
                                            : "text-amber-800 dark:text-amber-300 border-b-amber-500/80"
                                        }`}
                                      >
                                        {floorLayout.leftColumn.label}
                                      </th>
                                      {floorLayout.rightColumn && (
                                        <th
                                          colSpan={4}
                                          data-testid={`floor-storage-header-${ord.orderNo}-right`}
                                          className={`sticky top-0 z-20 px-2.5 py-1 text-left text-[11px] font-bold bg-[#f8fafc] dark:bg-[#0f1f3a] border-l-[3px] border-solid border-l-slate-400 dark:border-l-slate-500 border-b-2 ${
                                            floorLayout.rightColumn.storage === "E"
                                              ? "text-sky-800 dark:text-sky-300 border-b-sky-500/80"
                                              : "text-amber-800 dark:text-amber-300 border-b-amber-500/80"
                                          }`}
                                        >
                                          {floorLayout.rightColumn.label}
                                        </th>
                                      )}
                                    </tr>
                                  )}
                                  <tr className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                    <th
                                      className={`sticky ${
                                        floorLayout.leftColumn ? "top-[28px]" : "top-0"
                                      } z-10 px-1.5 py-1.5 text-center bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f]`}
                                    >
                                      {!isFloorLocked && floorLeftSelectable.length > 0 ? (
                                        <input
                                          type="checkbox"
                                          checked={isAllFloorLeftChecked}
                                          onChange={(e) =>
                                            handleToggleAllFloorSelectBatches(
                                              ord,
                                              floorLeftSelectable,
                                              e.target.checked
                                            )
                                          }
                                          title={
                                            isThai
                                              ? `เลือก/ยกเลิก ${floorLayout.leftColumn?.label || "ทั้งหมด"}`
                                              : `Select all ${floorLayout.leftColumn?.label || ""}`
                                          }
                                          className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer align-middle"
                                        />
                                      ) : (
                                        <span
                                          className={
                                            isFloorLocked &&
                                            (floorLayout.leftColumn?.rows.length || 0) > 0
                                              ? "text-emerald-600 dark:text-emerald-400 font-bold"
                                              : "text-slate-400"
                                          }
                                        >
                                          {isFloorLocked ? "✓" : "-"}
                                        </span>
                                      )}
                                    </th>
                                    <th
                                      className={`sticky ${
                                        floorLayout.leftColumn ? "top-[28px]" : "top-0"
                                      } z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap`}
                                    >
                                      Batch
                                    </th>
                                    <th
                                      className={`sticky ${
                                        floorLayout.leftColumn ? "top-[28px]" : "top-0"
                                      } z-10 px-2 py-1.5 text-right bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap`}
                                    >
                                      {isThai ? "น้ำหนัก" : "Weight"}
                                    </th>
                                    <th
                                      className={`sticky ${
                                        floorLayout.leftColumn ? "top-[28px]" : "top-0"
                                      } z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap`}
                                    >
                                      Layout
                                    </th>

                                    {hasFloorRightCol && (
                                      <>
                                        <th className="sticky top-[28px] z-10 px-1.5 py-1.5 text-center bg-[#f1f5f9] dark:bg-[#112442] border-l-[3px] border-solid border-l-slate-400 dark:border-l-slate-500 border-b border-[#d9e0e5] dark:border-[#1e3a5f]">
                                          {!isFloorLocked && floorRightSelectable.length > 0 ? (
                                            <input
                                              type="checkbox"
                                              checked={isAllFloorRightChecked}
                                              onChange={(e) =>
                                                handleToggleAllFloorSelectBatches(
                                                  ord,
                                                  floorRightSelectable,
                                                  e.target.checked
                                                )
                                              }
                                              title={
                                                isThai
                                                  ? `เลือก/ยกเลิก ${floorLayout.rightColumn?.label || "ทั้งหมด"}`
                                                  : `Select all ${floorLayout.rightColumn?.label || ""}`
                                              }
                                              className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer align-middle"
                                            />
                                          ) : (
                                            <span
                                              className={
                                                isFloorLocked &&
                                                (floorLayout.rightColumn?.rows.length || 0) > 0
                                                  ? "text-emerald-600 dark:text-emerald-400 font-bold"
                                                  : "text-slate-400"
                                              }
                                            >
                                              {isFloorLocked ? "✓" : "-"}
                                            </span>
                                          )}
                                        </th>
                                        <th className="sticky top-[28px] z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                                          Batch
                                        </th>
                                        <th className="sticky top-[28px] z-10 px-2 py-1.5 text-right bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                                          {isThai ? "น้ำหนัก" : "Weight"}
                                        </th>
                                        <th className="sticky top-[28px] z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                                          Layout
                                        </th>
                                      </>
                                    )}
                                  </tr>
                                </thead>
                                <tbody>
                                  {Array.from({ length: floorLayout.rowCount }).map((_, idx) => (
                                    <tr key={`${ordKey}-floor-pair-${idx}`}>
                                      {renderFloorSideCells(
                                        floorLayout.leftColumn?.rows[idx],
                                        false
                                      )}
                                      {hasFloorRightCol &&
                                        renderFloorSideCells(
                                          floorLayout.rightColumn?.rows[idx],
                                          true
                                        )}
                                    </tr>
                                  ))}
                                  {floorLayout.otherRows.length > 0 && (
                                    <>
                                      <tr>
                                        <td
                                          colSpan={hasFloorRightCol ? 8 : 4}
                                          className="px-2.5 py-1 text-[10px] font-bold bg-[#f8fafc] dark:bg-[#0f1f3a] text-slate-600 dark:text-slate-300 border-b border-[#d9e0e5] dark:border-[#1e3a5f]"
                                        >
                                          {isThai
                                            ? `อื่นๆ (${floorLayout.otherRows.length})`
                                            : `Other (${floorLayout.otherRows.length})`}
                                        </td>
                                      </tr>
                                      {pairedFloor.otherRows.map((row) => {
                                        const isChecked = effectiveSelectedSet.has(row.batch);
                                        const isRowDisabled = row.isLocked || isFloorLocked;
                                        const isConfirmedChecked = isChecked && isRowDisabled;
                                        const otherFloorBatchTextTone = getConfirmedBatchTextTone({
                                          isConfirmedContext: isOfficeConfirmed,
                                          isIssued: Boolean(row.isIssued),
                                        });
                                        const handleOtherClick = () => {
                                          if (isRowDisabled) return;
                                          handleToggleFloorSelectBatch(ord, row.batch);
                                        };
                                        return (
                                          <tr
                                            key={`${ordKey}-floor-other-${row.batch}`}
                                            onClick={handleOtherClick}
                                            className={`border-b border-[#e5eaf0] dark:border-[#182d4d] ${
                                              otherFloorBatchTextTone === "green"
                                                ? "bg-emerald-50/75 dark:bg-emerald-950/35 cursor-default"
                                                : otherFloorBatchTextTone === "red"
                                                ? "bg-rose-50/45 dark:bg-rose-950/20 cursor-default"
                                                : isConfirmedChecked
                                                ? "bg-emerald-50/75 dark:bg-emerald-950/35 cursor-default"
                                                : isRowDisabled
                                                ? "bg-slate-50/80 dark:bg-[#0b172b] cursor-not-allowed"
                                                : isChecked
                                                ? "bg-emerald-50/50 dark:bg-emerald-950/25 cursor-pointer"
                                                : "bg-white dark:bg-[#0d1a33] cursor-pointer"
                                            }`}
                                          >
                                            <td
                                              className={`px-1.5 py-1.5 text-center ${
                                                isChecked
                                                  ? isRowDisabled
                                                    ? "shadow-[inset_3px_0_0_#059669]"
                                                    : "shadow-[inset_3px_0_0_#10b981]"
                                                  : ""
                                              }`}
                                            >
                                              {isRowDisabled ? (
                                                <span className="inline-flex items-center justify-center relative">
                                                  <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    disabled
                                                    readOnly
                                                    aria-label={row.batch}
                                                    className="sr-only"
                                                  />
                                                  {isChecked ? (
                                                    <span className="w-4 h-4 rounded-[3px] bg-emerald-600 border border-emerald-700 text-white inline-flex items-center justify-center shadow-xs">
                                                      <Check size={11} strokeWidth={3} />
                                                    </span>
                                                  ) : (
                                                    <span className="w-4 h-4 rounded-[3px] bg-white dark:bg-[#0d1a33] border border-slate-300 dark:border-slate-600 inline-flex items-center justify-center" />
                                                  )}
                                                </span>
                                              ) : (
                                                <input
                                                  type="checkbox"
                                                  checked={isChecked}
                                                  onClick={(e) => e.stopPropagation()}
                                                  onChange={handleOtherClick}
                                                  className="w-4 h-4 accent-emerald-600 cursor-pointer align-middle"
                                                />
                                              )}
                                            </td>
                                            <td className="px-2 py-1.5 font-mono font-bold">
                                              <span
                                                className={
                                                  otherFloorBatchTextTone === "green"
                                                    ? "text-emerald-700 dark:text-emerald-300"
                                                    : otherFloorBatchTextTone === "red"
                                                    ? "text-rose-600 dark:text-rose-400"
                                                    : isChecked
                                                    ? "text-emerald-800 dark:text-emerald-200"
                                                    : isRowDisabled
                                                    ? "text-slate-500 dark:text-slate-400"
                                                    : "text-slate-800 dark:text-slate-100"
                                                }
                                              >
                                                {row.batch}
                                              </span>
                                            </td>
                                            <td
                                              className={`px-2 py-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                                otherFloorBatchTextTone === "green"
                                                  ? "!text-emerald-700 dark:!text-emerald-300"
                                                  : otherFloorBatchTextTone === "red"
                                                  ? "!text-rose-600 dark:!text-rose-400"
                                                  : isChecked
                                                  ? "text-slate-900 dark:text-slate-100"
                                                  : isRowDisabled
                                                  ? "text-slate-500 dark:text-slate-400"
                                                  : "text-slate-700 dark:text-slate-200"
                                              }`}
                                            >
                                              {row.weightKg > 0
                                                ? `${row.weightKg.toLocaleString()} kg`
                                                : "-"}
                                            </td>
                                            <td
                                              colSpan={hasFloorRightCol ? 5 : 1}
                                              className="px-2 py-1.5 font-mono whitespace-nowrap"
                                            >
                                              {row.layout && row.layout !== "-" ? (
                                                <span
                                                  className={
                                                    isChecked
                                                      ? "font-semibold text-sky-800 dark:text-sky-300"
                                                      : isRowDisabled
                                                      ? "text-slate-500 dark:text-slate-400"
                                                      : "font-semibold text-sky-700 dark:text-sky-300"
                                                  }
                                                >
                                                  {row.layout}
                                                </span>
                                              ) : (
                                                <span className="text-slate-400">-</span>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : hasLegacyActiveItems ? (
                          isLegacyExpanded &&
                          (() => {
                            const totalItems = ord.items.length;
                            const totalPages = Math.max(
                              1,
                              Math.ceil(totalItems / operatorItemPageSize)
                            );
                            const currentPage = Math.min(
                              operatorItemPages[ord.orderNo] || 1,
                              totalPages
                            );
                            const pagedItems = ord.items.slice(
                              (currentPage - 1) * operatorItemPageSize,
                              currentPage * operatorItemPageSize
                            );

                            return (
                              <>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr>
                                        <th>Order</th>
                                        <th>Batch (10 หลัก)</th>
                                        <th className="text-right">
                                          {isThai ? "น้ำหนัก" : "Weight"}
                                        </th>
                                        <th>Layout</th>
                                        <th>Status</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {pagedItems.map((item, idx) => {
                                        const stockMatch = coilStock.find(
                                          (s) =>
                                            s.batch.toUpperCase() === item.batch.toUpperCase()
                                        );
                                        const locText =
                                          stockMatch?.location && stockMatch.location !== "-"
                                            ? stockMatch.location
                                            : item.sourceLocation || "-";
                                        return (
                                          <tr
                                            key={`${ord.orderNo}-${item.batch}-${idx}`}
                                            className={
                                              item.status === "issued"
                                                ? "bg-indigo-500/10 dark:bg-indigo-950/30"
                                                : item.status === "staged"
                                                ? "bg-amber-500/5 dark:bg-amber-950/15"
                                                : ""
                                            }
                                          >
                                            <td className="font-mono font-bold">{ord.orderNo}</td>
                                            <td>
                                              <span className="code font-mono font-extrabold text-indigo-600 dark:text-indigo-300">
                                                {item.batch || "-"}
                                              </span>
                                            </td>
                                            <td className="font-mono font-bold text-right">
                                              {Number(item.weightKg || 0).toLocaleString()} kg
                                            </td>
                                            <td className="font-mono font-bold text-sky-500">
                                              {locText}
                                            </td>
                                            <td>
                                              {item.status === "issued" ? (
                                                <span className="px-2 py-0.5 rounded text-[10.5px] font-extrabold bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 inline-flex items-center gap-1">
                                                  <CheckCircle2 size={11} />
                                                  {isThai ? "จ่ายแล้ว" : "Issued"}
                                                </span>
                                              ) : item.status === "staged" ? (
                                                <span className="px-2 py-0.5 rounded text-[10.5px] font-extrabold bg-amber-500/20 text-amber-600 dark:text-amber-400">
                                                  {isThai
                                                    ? "เตรียมแล้ว (รอสแกนจ่าย)"
                                                    : "Staged (Ready)"}
                                                </span>
                                              ) : (
                                                <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-slate-500/15 text-slate-500 dark:text-slate-400">
                                                  {isThai
                                                    ? "รอคลังเตรียมเบิก"
                                                    : "Waiting Prep"}
                                                </span>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>

                                {totalItems > operatorItemPageSize && (
                                  <div className="px-3.5 py-2 border-t border-slate-200 dark:border-[#1e3a5f] flex items-center justify-between text-[11px] text-slate-500">
                                    <span>
                                      {isThai
                                        ? `หน้า ${currentPage} / ${totalPages} (ทั้งหมด ${totalItems} รายการ)`
                                        : `Page ${currentPage} / ${totalPages}`}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={currentPage <= 1}
                                        onClick={() =>
                                          setOperatorItemPages((p) => ({
                                            ...p,
                                            [ord.orderNo]: Math.max(1, currentPage - 1),
                                          }))
                                        }
                                        className="p-1 rounded border border-slate-300 dark:border-[#1e3a5f] disabled:opacity-40 cursor-pointer"
                                      >
                                        <ChevronLeft size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={currentPage >= totalPages}
                                        onClick={() =>
                                          setOperatorItemPages((p) => ({
                                            ...p,
                                            [ord.orderNo]: Math.min(totalPages, currentPage + 1),
                                          }))
                                        }
                                        className="p-1 rounded border border-slate-300 dark:border-[#1e3a5f] disabled:opacity-40 cursor-pointer"
                                      >
                                        <ChevronRight size={13} />
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </>
                            );
                          })()
                        ) : (
                          <div className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-[#0b162c]">
                            <span>
                              {isThai
                                ? "รอเจ้าหน้าที่คลังคัดกรอง Batch ที่ใช้ได้ และกดปุ่ม 'ส่งข้อมูลให้หน้างาน' ในหน้า - เตรียมเบิก"
                                : "Waiting for warehouse to filter Batches and send to Shop Floor in '- Staging'."}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveMode("outbound")}
                              className="h-[24px] px-2.5 rounded-[4px] border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-300 font-semibold text-[10.5px] cursor-pointer"
                            >
                              {isThai ? "ไปหน้า - เตรียมเบิก" : "Go to - Staging"}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Issue History Table */}
          <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="px-3.5 py-2 bg-[#f7f9fb] dark:bg-[#0d1b33] border-b border-[#d9e0e5] dark:border-[#1e3a5f]">
              <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isThai ? "ประวัติการตัดจ่ายออกเหล็กม้วนล่าสุด" : "Recent Coil Issue History"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th>{isThai ? "เวลาจ่ายออก" : "Issued At"}</th>
                    <th>Batch</th>
                    <th>{isThai ? "เครื่องจักร" : "Machine"}</th>
                    <th>{isThai ? "เลขที่ใบเบิก" : "Order No."}</th>
                    <th>{isThai ? "น้ำหนักที่จ่าย (kg)" : "Issued Weight"}</th>
                    <th>{isThai ? "หมายเหตุ" : "Remark"}</th>
                  </tr>
                </thead>
                <tbody>
                  {coilTransactions
                    .filter((tx) => tx.txType === "issue")
                    .slice(0, 25)
                    .map((tx) => (
                      <tr key={tx.id}>
                        <td className="font-mono text-[11px]">{tx.timestamp}</td>
                        <td>
                          <span className="code font-mono font-bold">{tx.batch}</span>
                        </td>
                        <td className="font-bold text-blue-400">{tx.machineId || "-"}</td>
                        <td className="font-mono">{tx.orderNo || "-"}</td>
                        <td className="font-mono font-bold text-emerald-400">
                          {Number(tx.weightKg).toLocaleString()} kg
                        </td>
                        <td className="text-[11px] text-slate-400">{tx.remark}</td>
                      </tr>
                    ))}
                  {coilTransactions.filter((tx) => tx.txType === "issue").length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-6 text-slate-400">
                        {isThai ? "ยังไม่มีประวัติการจ่ายออก" : "No issue transactions yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: - เตรียมเบิก (OUTBOUND STAGING / PICKLIST PREP)
         ===================================================================== */}
      {activeMode === "outbound" && (
        <div className="space-y-2.5">
          {/* Step 1: Machine Selection & Officer Import / Emergency TEMP Actions */}
          <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] p-2 sm:p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2 sm:space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-blue-500/20 text-blue-500 dark:text-blue-400 text-[10px] sm:text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="min-w-0">
                  <span className="text-[12px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap">
                    {isThai ? (
                      <>
                        <span className="sm:hidden">เลือกเครื่องจักร</span>
                        <span className="hidden sm:inline">เลือกเครื่องจักรที่จะนำใบสั่งเบิกไปใช้ (Target Machine Selection)</span>
                      </>
                    ) : (
                      "Select Target Machine for Pick List"
                    )}
                  </span>
                  <p className="hidden sm:block text-[11px] text-[#556b82] dark:text-slate-400 m-0">
                    {isThai
                      ? "เพิ่มใบสั่งเบิกจากตาราง SAP หรือเบิกฉุกเฉิน (TEMP) แล้วสแกนบาร์โค้ด Batch เพื่อเปลี่ยนสถานะเป็น 'เตรียมแล้ว'"
                      : "Import SAP Pick List or Emergency TEMP staging, then scan Batches to mark as Staged"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                {/* Machine Category Filter Buttons (Always visible on mobile & desktop) */}
                <div className="flex flex-wrap gap-1 min-w-0">
                  {coilMachineCategories.map((cat) => {
                    const isActive = activeMachineCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setActiveMachineCategory(cat.id);
                          if (!cat.machines.includes(selectedMachineId) && cat.machines.length > 0) {
                            setSelectedMachineId(cat.machines[0]);
                          }
                        }}
                        className={`h-[26px] px-2.5 rounded-[4px] !text-[10.5px] sm:!text-[11px] font-semibold leading-none border transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? "bg-blue-600 text-white border-blue-500 shadow-xs"
                            : "bg-[#f5f7f9] dark:bg-[#0c1930] text-slate-600 dark:text-slate-300 border-[#d9e0e5] dark:border-[#1e3a5f]"
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                {/* Manage Machines Toggle Button (Desktop only) */}
                <button
                  type="button"
                  onClick={handleToggleManageMachinesMode}
                  aria-pressed={isManageMachinesMode}
                  className={`hidden sm:flex h-[28px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    isManageMachinesMode
                      ? "bg-blue-600 hover:bg-blue-500 text-white border-blue-500 shadow-xs"
                      : "bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-200 border-[#cbd7e4] dark:border-[#2a4a75] hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300"
                  }`}
                >
                  {isManageMachinesMode ? <Check size={12} /> : <Settings2 size={12} />}
                  <span>
                    {isManageMachinesMode
                      ? isThai
                        ? "เสร็จสิ้น"
                        : "Done"
                      : isThai
                      ? "จัดการเครื่องจักร"
                      : "Manage Machines"}
                  </span>
                </button>

                {/* Emergency Pre-Staging Button (Desktop only) */}
                <button
                  type="button"
                  onClick={handleOpenEmergencyModal}
                  className="hidden sm:flex h-[28px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-amber-600 hover:bg-amber-500 text-white shadow-xs items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                  title={
                    isThai
                      ? "เตรียมเบิกฉุกเฉินก่อนได้รับเลข Order จากวางแผน (ระบบจะจับคู่ให้อัตโนมัติเมื่อนำเข้าใบสั่งเบิกภายหลัง)"
                      : "Emergency Pre-Staging before receiving SAP Order"
                  }
                >
                  <Zap size={12} className="shrink-0" />
                  <span>{isThai ? "เบิกฉุกเฉิน (TEMP)" : "Emergency (TEMP)"}</span>
                </button>

                {/* Officer Button: Import Pick List Table (Desktop only) */}
                <button
                  type="button"
                  onClick={() => {
                    setImportMachineId(selectedMachineId);
                    setImportOrderNo("");
                    setRawTableText("");
                    setImportError("");
                    setIsImportModalOpen(true);
                  }}
                  className="hidden sm:flex h-[28px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet size={12} className="shrink-0" />
                  <span>
                    {isThai
                      ? "+ เพิ่มใบสั่งเบิก (สำหรับเจ้าหน้าที่)"
                      : "+ Import Pick List (Officer)"}
                  </span>
                </button>
              </div>
            </div>

            {renderCoilMachineManageBars("blue")}

            {/* Machine Cards Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5">
              {(
                coilMachineCategories.find((c) => c.id === activeMachineCategory)?.machines ||
                coilMachines
              ).map((mId) => {
                const isSelected = selectedMachineId === mId;
                const isEditing = isManageMachinesMode && editingMachineId === mId;
                const isPendingDelete = isManageMachinesMode && pendingDeleteMachineId === mId;
                const mOrders = stagingOrders.filter((o) => o.machineId === mId);
                const pendingCount = mOrders.reduce(
                  (acc, o) => acc + o.items.filter((i) => i.status === "pending").length,
                  0
                );
                const stagedCount = mOrders.reduce(
                  (acc, o) =>
                    acc +
                    o.items.filter((i) => i.status === "staged" || i.status === "issued").length,
                  0
                );

                return (
                  <div
                    key={mId}
                    className={`rounded-[5px] border flex flex-col overflow-hidden transition-colors ${
                      isPendingDelete
                        ? "bg-rose-50 dark:bg-rose-950/40 border-rose-500 ring-1 ring-rose-500/40"
                        : isEditing
                        ? "bg-amber-50 dark:bg-amber-950/35 border-amber-500 ring-1 ring-amber-500/40"
                        : isSelected
                        ? "bg-blue-600/15 dark:bg-blue-500/20 border-blue-500 ring-1 ring-blue-500/30"
                        : isManageMachinesMode
                        ? "bg-white dark:bg-[#0c1930] border-dashed border-blue-300 dark:border-blue-500/50 hover:border-blue-500"
                        : "bg-[#f7f9fb] dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-blue-400"
                    }`}
                  >
                    <button
                      type="button"
                      data-rbac-allow="true"
                      onClick={() => setSelectedMachineId(mId)}
                      className="w-full flex-1 px-2 py-1.5 sm:p-1.5 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span
                          className={`text-[12px] sm:text-[11.5px] font-bold font-mono truncate ${
                            isSelected
                              ? "text-blue-600 dark:text-blue-300"
                              : "text-[#1d2d3e] dark:text-slate-100"
                          }`}
                        >
                          {mId}
                        </span>
                        {mOrders.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded-[3px] bg-blue-500/20 text-blue-600 dark:text-blue-300 text-[9.5px] sm:text-[9px] font-bold leading-none shrink-0 tabular-nums">
                            {mOrders.length} {isThai ? "ใบ" : "Ord"}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[10.5px] sm:text-[10px] mt-0.5 truncate tabular-nums ${
                          mOrders.length > 0
                            ? stagedCount === stagedCount + pendingCount && pendingCount === 0
                              ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                              : "text-slate-700 dark:text-slate-200 font-medium"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {mOrders.length > 0
                          ? `${stagedCount}/${stagedCount + pendingCount} ${
                              isThai ? "เตรียมแล้ว" : "Staged"
                            }`
                          : isThai
                          ? "ว่าง"
                          : "Empty"}
                      </div>
                    </button>

                    {isManageMachinesMode && (
                      <div className="grid grid-cols-2 border-t border-[#e2e8f0] dark:border-[#1e3a5f] bg-white/80 dark:bg-[#091426]/80">
                        <button
                          type="button"
                          aria-label={isThai ? `แก้ไขเครื่อง ${mId}` : `Rename machine ${mId}`}
                          title={isThai ? `แก้ไขชื่อเครื่อง ${mId}` : `Rename machine ${mId}`}
                          onClick={() => handleStartRenameCoilMachine(mId)}
                          className={`h-[22px] flex items-center justify-center gap-1 !text-[10px] font-semibold border-r border-[#e2e8f0] dark:border-[#1e3a5f] transition-colors cursor-pointer ${
                            isEditing
                              ? "bg-amber-500 text-white"
                              : "text-slate-600 dark:text-slate-300 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-500/20 dark:hover:text-amber-300"
                          }`}
                        >
                          <Pencil size={10} />
                          <span>{isThai ? "แก้" : "Edit"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={coilMachines.length <= 1}
                          aria-label={isThai ? `ลบเครื่อง ${mId}` : `Delete machine ${mId}`}
                          title={
                            coilMachines.length <= 1
                              ? isThai
                                ? "ต้องเหลืออย่างน้อย 1 เครื่อง"
                                : "At least 1 machine required"
                              : isThai
                              ? `ลบเครื่อง ${mId}`
                              : `Delete machine ${mId}`
                          }
                          onClick={() => {
                            setEditingMachineId(null);
                            setEditMachineInput("");
                            setPendingDeleteMachineId((prev) => (prev === mId ? null : mId));
                          }}
                          className={`h-[22px] flex items-center justify-center gap-1 !text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            isPendingDelete
                              ? "bg-rose-600 text-white"
                              : "text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                          }`}
                        >
                          <Trash2 size={10} />
                          <span>{isThai ? "ลบ" : "Del"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 2: Stacked Pick List Orders for Selected Machine (No top Order tabs; upper Checkbox table only) */}
          <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] p-2 sm:p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2 sm:space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 pb-1.5 sm:pb-2 border-b border-[#e5eaee] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-1.5 flex-nowrap whitespace-nowrap">
                <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-amber-500/20 text-amber-500 dark:text-amber-400 text-[10px] sm:text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="text-[12px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isThai ? (
                    <>
                      <span className="sm:hidden">Pick List</span>
                      <span className="hidden sm:inline">รายการใบสั่งเบิก (Pick List) ของเครื่อง:</span>
                    </>
                  ) : (
                    "Pick List Orders for Machine:"
                  )}
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 rounded-[4px] bg-blue-500/15 border border-blue-500/35 text-blue-600 dark:text-blue-300 font-mono font-bold text-[11px] sm:text-[11.5px]">
                  {selectedMachineId}
                </span>
                <span className="text-[10.5px] sm:text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  ({machineFilteredOrders.length}{" "}
                  {isThai ? (
                    <>
                      <span className="sm:hidden">ใบ</span>
                      <span className="hidden sm:inline">ใบสั่งผลิต</span>
                    </>
                  ) : (
                    "Orders"
                  )}
                  )
                </span>
              </div>

              {/* Machine-wide Actions */}
              {(() => {
                const pendingOfficeConfirmOrdersCount = machineFilteredOrders.filter(
                  (o) =>
                    getPendingOfficeConfirmBatches(o).length > 0 && !isOrderOfficeConfirmed(o)
                ).length;
                const hasPendingConfirm = pendingOfficeConfirmOrdersCount > 0;
                const hasSentToFloor = machineFilteredOrders.some((o) => o.sentToFloor);
                const hasOrders = machineFilteredOrders.length > 0;
                const mobileControlCount =
                  (hasOrders ? 2 : 0) +
                  (hasPendingConfirm ? 1 : 0) +
                  (hasSentToFloor ? 1 : 0) +
                  (hasOrders ? 1 : 0);
                const sendAllMobileSpanCls =
                  mobileControlCount % 2 === 1 ? "col-span-2 sm:col-span-1" : "";

                if (!hasOrders && !hasSentToFloor) return null;

                return (
                  <div
                    data-testid="staging-picklist-header-actions"
                    className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto"
                  >
                    {hasOrders &&
                      (() => {
                        const allExpanded = machineFilteredOrders.every((o) =>
                          Boolean(expandedPickListOrders[o.orderNo.toUpperCase()])
                        );
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (allExpanded) {
                                setExpandedPickListOrders({});
                              } else {
                                const next: Record<string, boolean> = {};
                                machineFilteredOrders.forEach((o) => {
                                  next[o.orderNo.toUpperCase()] = true;
                                });
                                setExpandedPickListOrders(next);
                              }
                            }}
                            className="h-[30px] sm:h-[28px] px-2 sm:px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white hover:bg-[#edf5fa] dark:bg-[#0d1b33] dark:hover:bg-[#152544] text-[#1d2d3e] dark:text-slate-200 flex items-center justify-center sm:justify-start gap-1 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            {allExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            <span>
                              {allExpanded
                                ? isThai
                                  ? (
                                    <>
                                      <span className="sm:hidden">ยุบทั้งหมด</span>
                                      <span className="hidden sm:inline">ยุบ Batch ทั้งหมด</span>
                                    </>
                                  )
                                  : "Collapse All"
                                : isThai
                                ? (
                                  <>
                                    <span className="sm:hidden">ขยายทั้งหมด</span>
                                    <span className="hidden sm:inline">ขยาย Batch ทั้งหมด</span>
                                  </>
                                )
                                : "Expand All Batches"}
                            </span>
                          </button>
                        );
                      })()}
                    {hasOrders &&
                      (() => {
                        const totalMachineFloorPicked = machineFilteredOrders.reduce(
                          (sum, o) => sum + (o.floorSelectedBatches || []).length,
                          0
                        );
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setPickListFloorPickedOnlyGlobal((prev) => !prev);
                              setInlineOrderFloorPickedOnlyMap({});
                            }}
                            className={`h-[30px] sm:h-[28px] px-2 sm:px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                              pickListFloorPickedOnlyGlobal
                                ? "bg-indigo-600 hover:bg-indigo-500 border-indigo-600 text-white shadow-xs"
                                : "border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                            }`}
                            title={
                              isThai
                                ? "กรองแสดงเฉพาะ Batch ที่หน้างานเลือกแล้วทุกใบสั่งของเครื่องนี้"
                                : "Filter all orders to show only Floor-Picked Batches"
                            }
                          >
                            <Filter size={11} />
                            <span>
                              {isThai ? (
                                <>
                                  <span className="sm:hidden">กรองหน้างาน ({totalMachineFloorPicked})</span>
                                  <span className="hidden sm:inline">กรอง: หน้างานเลือกแล้ว ({totalMachineFloorPicked})</span>
                                </>
                              ) : (
                                `Filter: Floor Picked (${totalMachineFloorPicked})`
                              )}
                            </span>
                          </button>
                        );
                      })()}
                    {hasOrders && hasPendingConfirm && (
                      <button
                        type="button"
                        data-testid="office-confirm-all-btn"
                        onClick={handleOfficeConfirmAllMachineOrdersToFloor}
                        className="h-[30px] sm:h-[28px] px-2.5 sm:px-3 rounded-[4px] !text-[11px] font-bold leading-none bg-teal-600 hover:bg-teal-500 text-white shadow-xs flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <ShieldCheck size={12} />
                        <span>
                          {isThai ? (
                            <>
                              <span className="sm:hidden">ยืนยัน ({pendingOfficeConfirmOrdersCount})</span>
                              <span className="hidden sm:inline">ยืนยัน Batch กลับหน้างาน ({pendingOfficeConfirmOrdersCount} ใบ)</span>
                            </>
                          ) : (
                            `Office Confirm All (${pendingOfficeConfirmOrdersCount})`
                          )}
                        </span>
                      </button>
                    )}
                    {hasSentToFloor && (
                      <button
                        type="button"
                        onClick={() => setActiveMode("operator_receive")}
                        className="h-[30px] sm:h-[28px] px-2 sm:px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Cpu size={12} />
                        <span>
                          {isThai ? (
                            <>
                              <span className="sm:hidden">เปิดหน้างาน</span>
                              <span className="hidden sm:inline">เปิดหน้างาน (จ่ายออก)</span>
                            </>
                          ) : (
                            "Open Shop Floor"
                          )}
                        </span>
                      </button>
                    )}
                    {hasOrders && (
                      <button
                        type="button"
                        data-testid="staging-export-excel-btn"
                        onClick={() => {
                          const exportEntries = machineFilteredOrders.map((ord) => {
                            const ordKey = ord.orderNo.toUpperCase();
                            const inlineData = machineOrdersInlineBatchDataMap.get(ordKey);
                            const planRow = buildPickListTableRow(ord, inlineData?.plannedCoilQty);
                            const isConf = isOrderOfficeConfirmed(ord);
                            const confSet = new Set(
                              (ord.officeConfirmedBatches || []).map((b) =>
                                String(b || "").trim().toUpperCase()
                              )
                            );

                            return {
                              machineId: planRow.machineId,
                              orderNo: planRow.orderNo,
                              materialCode: planRow.materialCode,
                              batchNoDisplay: planRow.batchNoDisplay,
                              certThickness: planRow.certThickness,
                              aiming: planRow.aiming,
                              width: planRow.width,
                              plannedQty: planRow.qty,
                              plannedWeightKg: planRow.weightKg,
                              manufacturer: planRow.manufacturer,
                              autoSkin: planRow.autoSkin,
                              grade: planRow.grade,
                              customer: planRow.customer,
                              batches: (inlineData?.rows || []).map((r) => {
                                const bUpper = r.batch.trim().toUpperCase();
                                return {
                                  batch: r.batch,
                                  weightKg: r.weightKg,
                                  layout: r.layout || "-",
                                  conditionText: r.conditionText || "-",
                                  isConfirmedForIssue: Boolean(isConf && confSet.has(bUpper)),
                                };
                              }),
                            };
                          });

                          const { dateYmd } = formatNowTimestamp();
                          const sheetModel = buildStagingExportSheetModel(exportEntries, {
                            machineId: selectedMachineId,
                            exportDate: dateYmd,
                          });
                          const ws = XLSX.utils.aoa_to_sheet(sheetModel.aoa);
                          ws["!merges"] = sheetModel.merges;
                          ws["!cols"] = sheetModel.colWidths.map((wch) => ({ wch }));
                          const wb = XLSX.utils.book_new();
                          XLSX.utils.book_append_sheet(wb, ws, "Coil_Staging");
                          XLSX.writeFile(
                            wb,
                            `TMT_Coil_Staging_${selectedMachineId}_${dateYmd}.xlsx`
                          );
                          playBeep("success");
                          showToast(
                            isThai
                              ? `ส่งออก Excel เรียบร้อย (${sheetModel.orderCount} ใบสั่ง · ${sheetModel.batchCount} Batch · เครื่อง ${selectedMachineId})`
                              : `Exported Excel (${sheetModel.orderCount} orders · ${sheetModel.batchCount} batches · ${selectedMachineId})`,
                            "success"
                          );
                        }}
                        className="hidden sm:flex h-[28px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <FileSpreadsheet size={12} />
                        <span>{isThai ? "Export Excel" : "Export Excel"}</span>
                      </button>
                    )}
                    {hasOrders && (
                      <button
                        type="button"
                        onClick={handleSendAllMachineOrdersToFloor}
                        className={`${sendAllMobileSpanCls} h-[30px] sm:h-[28px] px-2.5 sm:px-3 rounded-[4px] !text-[11px] font-semibold leading-none bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 cursor-pointer transition-colors whitespace-nowrap`}
                      >
                        <Send size={12} />
                        <span>
                          {isThai ? (
                            <>
                              <span className="sm:hidden">ส่งทั้งหมด ({machineFilteredOrders.length})</span>
                              <span className="hidden sm:inline">ส่งทั้งหมดให้หน้างาน ({machineFilteredOrders.length} ใบ)</span>
                            </>
                          ) : (
                            `Send All to Floor (${machineFilteredOrders.length})`
                          )}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Per-Order 13-Column Pick List Cards (Every Order Displays Full Column Headers) */}
            {machineFilteredOrders.length === 0 ? (
              <div className="py-5 sm:py-8 text-center space-y-1.5">
                <ClipboardList size={22} className="mx-auto text-slate-400 opacity-50 sm:w-[26px] sm:h-[26px]" />
                <div className="text-[11.5px] sm:text-xs font-bold text-slate-500 dark:text-slate-300">
                  {isThai ? (
                    <>
                      <span className="sm:hidden">0 ใบสั่งผลิต ({selectedMachineId})</span>
                      <span className="hidden sm:inline">ยังไม่มีใบสั่งเบิกสำหรับเครื่องจักร {selectedMachineId}</span>
                    </>
                  ) : (
                    `No Pick List Order for Machine ${selectedMachineId}`
                  )}
                </div>
                <div className="hidden sm:block text-[11px] text-slate-400">
                  {isThai
                    ? "กดปุ่ม '+ เพิ่มใบสั่งเบิก (สำหรับเจ้าหน้าที่)' เพื่อวางตารางแผนผลิต หรือกด 'เบิกฉุกเฉิน (TEMP)' ด้านบน"
                    : "Click '+ Import Pick List (Officer)' or 'Emergency (TEMP)' above to start."}
                </div>
              </div>
            ) : (
              (() => {
                const orderTableEntries = machineFilteredOrders
                  .map((ord) => {
                    const ordKey = ord.orderNo.toUpperCase();
                    const inlineData = machineOrdersInlineBatchDataMap.get(ordKey);
                    if (!inlineData) return null;
                    const planRow = buildPickListTableRow(ord, inlineData.plannedCoilQty);
                    return { ord, ordKey, inlineData, planRow };
                  })
                  .filter(
                    (
                      entry
                    ): entry is {
                      ord: CoilStagingOrder;
                      ordKey: string;
                      inlineData: NonNullable<
                        ReturnType<typeof machineOrdersInlineBatchDataMap.get>
                      >;
                      planRow: ReturnType<typeof buildPickListTableRow>;
                    } => entry !== null
                  );

                const totalPlanQty = orderTableEntries.reduce(
                  (sum, e) => sum + e.planRow.qty,
                  0
                );
                const totalPlanWeightKg = orderTableEntries.reduce(
                  (sum, e) => sum + e.planRow.weightKg,
                  0
                );
                const officeConfirmedTotalOrders = orderTableEntries.filter(({ ord }) =>
                  isOrderOfficeConfirmed(ord)
                ).length;

                return (
                  <div className="space-y-2.5" data-testid="coil-picklist-table">
                    {orderTableEntries.map(({ ord, ordKey, inlineData, planRow }) => {
                      const {
                        isRelaxed,
                        hasEditablePending,
                        allPlanLocked,
                        rows,
                        removableBatches,
                        plannedCoilQty,
                        strictTotalCount,
                        relaxedTotalCount,
                        excludedCount,
                      } = inlineData;

                      const isExpanded = Boolean(expandedPickListOrders[ordKey]);
                      const toggleExpanded = () =>
                        setExpandedPickListOrders((prev) => ({
                          ...prev,
                          [ordKey]: !prev[ordKey],
                        }));

                      const removableSet = new Set(removableBatches);
                      const selectedToDelete = (
                        pendingDeleteBatchesByOrder[ordKey] || []
                      ).filter((b) => removableSet.has(b));
                      const selectedToDeleteSet = new Set(selectedToDelete);

                      const pendingConfirmBatches = getPendingOfficeConfirmBatches(ord);
                      const isOfficeConfirmed = isOrderOfficeConfirmed(ord);
                      const isPlanBatchOrder = allPlanLocked;
                      const isUnlockedConfirmed = Boolean(unlockedConfirmedOrdersMap[ordKey]);
                      const isOrderLockedByConfirm =
                        !isPlanBatchOrder &&
                        isOfficeConfirmed &&
                        !isUnlockedConfirmed;
                      const isExpandedLocked =
                        isPlanBatchOrder || isOrderLockedByConfirm;
                      const isResendOrUpdateMode =
                        isOfficeConfirmed || Boolean(ord.sentToFloor);
                      const isSendToFloorDisabled =
                        rows.length === 0 ||
                        (isResendOrUpdateMode &&
                          (isPlanBatchOrder || !isUnlockedConfirmed));
                      const officeConfirmedSet = new Set(
                        (ord.officeConfirmedBatches || []).map((b) => b.trim().toUpperCase())
                      );
                      const confirmedCount = officeConfirmedSet.size;
                      const pendingConfirmCount = pendingConfirmBatches.length;

                      const floorSelectedSet = new Set(
                        (ord.floorSelectedBatches || []).map((b) => b.trim().toUpperCase())
                      );
                      const batchNoDisplayInfo = formatStagingBatchNoDisplay({
                        hasSpecifiedPlanBatch: isPlanBatchOrder,
                        planBatchDisplay: planRow.batchNoDisplay,
                        batchTooltip: planRow.batchNoTooltip,
                        selectedOrConfirmedCount: isOfficeConfirmed
                          ? officeConfirmedSet.size
                          : floorSelectedSet.size,
                        plannedQty: planRow.qty,
                      });
                      const floorPickedRowsCount = rows.filter((r) =>
                        floorSelectedSet.has(r.batch.trim().toUpperCase())
                      ).length;
                      const isFloorPickedOnly =
                        inlineOrderFloorPickedOnlyMap[ordKey] ??
                        pickListFloorPickedOnlyGlobal;
                      const displayedRows = isFloorPickedOnly
                        ? rows.filter((r) =>
                            floorSelectedSet.has(r.batch.trim().toUpperCase())
                          )
                        : rows;
                      const visibleRemovableBatches = displayedRows
                        .filter((r) => r.canRemove)
                        .map((r) => r.batch);
                      const visibleRemovableSet = new Set(visibleRemovableBatches);
                      const isAllVisibleRemovableChecked =
                        visibleRemovableBatches.length > 0 &&
                        visibleRemovableBatches.every((b) => selectedToDeleteSet.has(b));

                      const sentBatchCount = (ord.floorCandidateBatches || []).length;
                      const stagingStatusTone = getStagingOrderStatusTone({
                        isOfficeConfirmed,
                        isSentToFloor: Boolean(ord.sentToFloor),
                        pendingConfirmCount,
                      });
                      const stagingHeaderClasses = getOrderHeaderToneClasses(stagingStatusTone);

                      return (
                        <div
                          key={ord.orderNo}
                          data-testid={`picklist-order-card-${ord.orderNo}`}
                          data-status-tone={stagingStatusTone}
                          className={`overflow-hidden rounded-[6px] border bg-white dark:bg-[#0d1a33] transition-colors ${stagingHeaderClasses.cardBorder}`}
                        >
                          {/* Mobile Compact Status Strip per Pick List Order */}
                          <button
                            type="button"
                            onClick={toggleExpanded}
                            className={`sm:hidden w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left border-b ${stagingHeaderClasses.theadBorder} ${stagingHeaderClasses.mobileStripBg}`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {isExpanded ? (
                                <ChevronDown size={13} className="text-slate-500 shrink-0" />
                              ) : (
                                <ChevronRight size={13} className="text-slate-500 shrink-0" />
                              )}
                              <span
                                className={`font-mono text-[11px] font-bold truncate ${stagingHeaderClasses.orderNoText}`}
                              >
                                {planRow.orderNo}
                              </span>
                              {ord.isTemporary && (
                                <span className="px-1 py-0.5 rounded-[3px] bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[8.5px] font-bold leading-none shrink-0">
                                  TEMP
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 tabular-nums text-[10px] font-semibold">
                              <span className="text-slate-700 dark:text-slate-200">
                                {planRow.qty} {isThai ? "ม้วน" : "c"}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {(planRow.weightKg / 1000).toFixed(1)}T
                              </span>
                              {isOfficeConfirmed ? (
                                <span className="px-1.5 py-0.5 rounded-[3px] bg-emerald-600 text-white text-[9px] font-bold leading-none">
                                  {isThai ? `ยืนยัน ${confirmedCount}` : `OK ${confirmedCount}`}
                                </span>
                              ) : pendingConfirmCount > 0 ? (
                                <span className="px-1.5 py-0.5 rounded-[3px] bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] font-bold leading-none">
                                  {isThai ? `รอ ${pendingConfirmCount}` : `Pend ${pendingConfirmCount}`}
                                </span>
                              ) : ord.sentToFloor ? (
                                <span className="px-1.5 py-0.5 rounded-[3px] bg-sky-500/20 text-sky-700 dark:text-sky-300 text-[9px] font-bold leading-none">
                                  {isThai ? `ส่ง ${sentBatchCount}` : `Sent ${sentBatchCount}`}
                                </span>
                              ) : null}
                            </div>
                          </button>

                          {/* Per-Order 13-Column Table with Header Row on EVERY Order */}
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-[11px]">
                              <thead
                                className={`border-b ${stagingHeaderClasses.theadBorder} ${stagingHeaderClasses.theadBg}`}
                              >
                                <tr className={stagingHeaderClasses.theadText}>
                                  <th className={`!px-2 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    ใบสั่งผลิต
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-center text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    เครื่องจักร
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    Material Code
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    Batch no.
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    หนา Cert.
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    Aiming
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    กว้าง
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    จำนวน
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-right text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    น้ำหนัก
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    ผู้ผลิต
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-center text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    Auto skin
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    Grade
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-left text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    Customer
                                  </th>
                                  <th className={`!px-1.5 !py-1.5 !text-center text-[10px] font-bold whitespace-nowrap ${stagingHeaderClasses.theadBg} ${stagingHeaderClasses.theadText} ${stagingHeaderClasses.theadBorder}`}>
                                    {isThai ? "จัดการ" : "Actions"}
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                <tr
                                  onClick={toggleExpanded}
                                  className={`cursor-pointer transition-colors ${
                                    isExpanded
                                      ? "bg-blue-50/75 dark:bg-[#13284a]"
                                      : "bg-white hover:bg-[#f5faff] dark:bg-[#0d1a33] dark:hover:bg-[#152544]"
                                  }`}
                                >
                                  {/* 1. ใบสั่งผลิต */}
                                  <td className="!px-2 !py-1.5 !text-left whitespace-nowrap align-middle">
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleExpanded();
                                        }}
                                        aria-expanded={isExpanded}
                                        aria-label={
                                          isThai
                                            ? `แสดง/ซ่อนรายการ Batch ของใบสั่งผลิต ${planRow.orderNo}`
                                            : `Toggle batches for order ${planRow.orderNo}`
                                        }
                                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:bg-slate-700/70"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown size={13} />
                                        ) : (
                                          <ChevronRight size={13} />
                                        )}
                                      </button>
                                      <div>
                                        <div className="flex items-center gap-1">
                                          <span
                                            className={`font-mono font-bold ${stagingHeaderClasses.orderNoText}`}
                                          >
                                            {planRow.orderNo}
                                          </span>
                                          {ord.isTemporary && (
                                            <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-amber-400/50 bg-amber-500/15 px-1 py-0.5 text-[9px] font-bold leading-none text-amber-700 dark:text-amber-300">
                                              <Zap size={8} />
                                              TEMP
                                            </span>
                                          )}
                                        </div>
                                        {(ord.sentToFloor ||
                                          pendingConfirmCount > 0 ||
                                          isOfficeConfirmed ||
                                          ord.matchedOrderNo) && (
                                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                            {isOfficeConfirmed ? (
                                              <span
                                                title={
                                                  ord.officeConfirmedAt
                                                    ? isThai
                                                      ? `Office ยืนยันแล้วเมื่อ ${ord.officeConfirmedAt}`
                                                      : `Confirmed at ${ord.officeConfirmedAt}`
                                                    : undefined
                                                }
                                                className="inline-flex items-center gap-0.5 rounded-[3px] bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold leading-none text-white"
                                              >
                                                <ShieldCheck size={9} />
                                                {isThai
                                                  ? `Office ยืนยันแล้ว (${confirmedCount})`
                                                  : `Confirmed (${confirmedCount})`}
                                              </span>
                                            ) : (
                                              <>
                                                {ord.sentToFloor && (
                                                  <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                                                    <CheckCircle2 size={9} />
                                                    {isThai
                                                      ? `ส่ง (${sentBatchCount})`
                                                      : `Sent (${sentBatchCount})`}
                                                  </span>
                                                )}
                                                {pendingConfirmCount > 0 && (
                                                  <span
                                                    title={
                                                      isThai
                                                        ? `หน้างานส่ง Batch กลับมาแล้ว ${pendingConfirmCount} Batch รอ Office ยืนยัน`
                                                        : `Floor returned ${pendingConfirmCount} Batch(es) pending Office confirmation`
                                                    }
                                                    className="inline-flex items-center gap-0.5 rounded-[3px] bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold leading-none text-amber-700 dark:text-amber-300"
                                                  >
                                                    {isThai
                                                      ? `รอยืนยัน (${pendingConfirmCount})`
                                                      : `Pending (${pendingConfirmCount})`}
                                                  </span>
                                                )}
                                              </>
                                            )}
                                            {ord.matchedOrderNo && (
                                              <span className="text-[9px] font-semibold text-emerald-600 dark:text-emerald-300">
                                                · {ord.matchedOrderNo}
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </td>

                                  {/* 2. เครื่องจักร */}
                                  <td className="!px-1.5 !py-1.5 !text-center whitespace-nowrap align-middle">
                                    <span className="inline-flex rounded-[3px] bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                      {planRow.machineId}
                                    </span>
                                  </td>

                                  {/* 3. Material Code */}
                                  <td className="!px-1.5 !py-1.5 !text-left font-mono font-semibold whitespace-nowrap text-sky-800 align-middle dark:text-sky-300">
                                    {planRow.materialCode}
                                  </td>

                                  {/* 4. Batch no. */}
                                  <td
                                    className="!px-1.5 !py-1.5 !text-left font-mono font-semibold whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-100"
                                    title={batchNoDisplayInfo.tooltip || undefined}
                                  >
                                    {batchNoDisplayInfo.isCountSummary ? (
                                      <span
                                        data-testid={`staging-batch-count-${ord.orderNo}`}
                                        className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-emerald-500/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 font-bold text-[10.5px]"
                                      >
                                        {batchNoDisplayInfo.text}
                                      </span>
                                    ) : batchNoDisplayInfo.text !== "-" ? (
                                      <span className="text-blue-700 dark:text-blue-300">
                                        {batchNoDisplayInfo.text}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 dark:text-slate-500">-</span>
                                    )}
                                  </td>

                                  {/* 5. หนา Cert. */}
                                  <td className="!px-1.5 !py-1.5 !text-right font-mono whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-slate-200">
                                    {planRow.certThickness}
                                  </td>

                                  {/* 6. Aiming */}
                                  <td className="!px-1.5 !py-1.5 !text-right font-mono whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-slate-200">
                                    {planRow.aiming}
                                  </td>

                                  {/* 7. กว้าง */}
                                  <td className="!px-1.5 !py-1.5 !text-right font-mono whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-slate-200">
                                    {planRow.width}
                                  </td>

                                  {/* 8. จำนวน */}
                                  <td className="!px-1.5 !py-1.5 !text-right font-mono font-bold whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-white">
                                    {planRow.qty.toLocaleString()}
                                  </td>

                                  {/* 9. น้ำหนัก */}
                                  <td className="!px-1.5 !py-1.5 !text-right font-mono font-bold whitespace-nowrap text-orange-700 tabular-nums align-middle dark:text-orange-300">
                                    {planRow.weightKg > 0
                                      ? planRow.weightKg.toLocaleString()
                                      : "-"}
                                  </td>

                                  {/* 10. ผู้ผลิต */}
                                  <td className="!px-1.5 !py-1.5 !text-left whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-200">
                                    {planRow.manufacturer}
                                  </td>

                                  {/* 11. Auto skin */}
                                  <td className="!px-1.5 !py-1.5 !text-center whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-200">
                                    {planRow.autoSkin}
                                  </td>

                                  {/* 12. Grade */}
                                  <td className="!px-1.5 !py-1.5 !text-left font-semibold whitespace-nowrap text-[#1d2d3e] align-middle dark:text-slate-100">
                                    {planRow.grade}
                                  </td>

                                  {/* 13. Customer */}
                                  <td
                                    className="max-w-[115px] truncate !px-1.5 !py-1.5 !text-left text-[#1d2d3e] align-middle dark:text-slate-200"
                                    title={planRow.customer !== "-" ? planRow.customer : undefined}
                                  >
                                    {planRow.customer}
                                  </td>

                                  {/* 14. จัดการ */}
                                  <td
                                    className="!px-1.5 !py-1.5 !text-center whitespace-nowrap align-middle"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="inline-flex items-center justify-center gap-1">
                                      {pendingConfirmCount > 0 && !isOfficeConfirmed && (
                                        <button
                                          type="button"
                                          data-testid={`office-confirm-btn-${ord.orderNo}`}
                                          onClick={() => handleOfficeConfirmOrderToFloor(ord)}
                                          title={
                                            isThai
                                              ? `ยืนยัน ${pendingConfirmCount} Batch ที่หน้างานส่งกลับ ส่งกลับไปหน้าจ่ายออก`
                                              : `Confirm ${pendingConfirmCount} Floor-returned Batch(es) back to Shop Floor`
                                          }
                                          className="h-[23px] px-2 rounded-[4px] bg-teal-600 hover:bg-teal-500 text-white !text-[10px] font-bold leading-none inline-flex items-center gap-1 shadow-xs cursor-pointer transition-colors whitespace-nowrap"
                                        >
                                          <ShieldCheck size={10} />
                                          <span>
                                            {isThai
                                              ? `ยืนยัน (${pendingConfirmCount})`
                                              : `Confirm (${pendingConfirmCount})`}
                                          </span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={toggleExpanded}
                                        className={`h-[23px] px-1.5 rounded-[4px] !text-[10px] font-bold leading-none border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                          isExpanded
                                            ? "bg-blue-600 border-blue-600 text-white"
                                            : "border-blue-500/35 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300"
                                        }`}
                                        title={
                                          isThai
                                            ? "เปิด/ปิดรายการ Batch ที่ใช้ได้และส่งหน้างาน"
                                            : "Toggle usable Batches & send to floor"
                                        }
                                      >
                                        <span>Batch ({rows.length})</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditOrder(ord, plannedCoilQty)}
                                        aria-label={
                                          isThai
                                            ? `แก้ไขใบสั่งผลิต ${ord.orderNo}`
                                            : `Edit order ${ord.orderNo}`
                                        }
                                        title={
                                          isThai
                                            ? "แก้ไขรายละเอียดใบสั่งผลิต"
                                            : "Edit order details"
                                        }
                                        className="h-[23px] px-1.5 rounded-[4px] !text-[10px] font-semibold leading-none border border-slate-300 dark:border-[#2c466e] bg-white hover:bg-slate-100 dark:bg-[#13223e] dark:hover:bg-[#1a2f55] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                                      >
                                        <Pencil size={10} />
                                        <span>{isThai ? "แก้ไข" : "Edit"}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedOrderNo(ord.orderNo);
                                          setOutboundBarcodeInput("");
                                          setOutboundScanStatus({
                                            type: "idle",
                                            message: isThai
                                              ? `พร้อมสแกนบาร์โค้ด Batch (10 หลัก) สำหรับ Order ${ord.orderNo}`
                                              : `Ready to scan 10-digit Batch for Order ${ord.orderNo}`,
                                          });
                                          setIsOutboundCameraActive(true);
                                          setIsOutboundScannerOpen(true);
                                        }}
                                        aria-label={
                                          isThai
                                            ? `สแกนบาร์โค้ด Order ${ord.orderNo}`
                                            : `Scan barcode for ${ord.orderNo}`
                                        }
                                        title={isThai ? "สแกนบาร์โค้ด" : "Scan"}
                                        className="inline-flex h-[23px] w-[23px] items-center justify-center rounded-[4px] bg-blue-600 hover:bg-blue-500 text-white cursor-pointer transition-colors"
                                      >
                                        <ScanLine size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeleteModalOrderNo(ord.orderNo)}
                                        aria-label={
                                          isThai
                                            ? `ลบใบสั่งเบิก ${ord.orderNo}`
                                            : `Delete order ${ord.orderNo}`
                                        }
                                        title={isThai ? "ลบใบสั่งเบิก" : "Delete"}
                                        className="inline-flex h-[23px] w-[23px] items-center justify-center rounded-[4px] border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-300 cursor-pointer transition-colors"
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>

                          {/* Expandable Per-Order Batch Selection Sub-Panel */}
                          {isExpanded && (
                            <div className="border-t border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#0b172e]">
                              {/* Batch Filter Toolbar */}
                              <div
                                className={`px-3 py-1.5 bg-white dark:bg-[#0d1a33] border-b border-[#e2e8f0] dark:border-[#1e3a5f] flex flex-wrap items-center ${
                                  !allPlanLocked || selectedToDelete.length > 0
                                    ? "justify-between"
                                    : "justify-end"
                                } gap-2 text-[11px]`}
                              >
                                {(!allPlanLocked || selectedToDelete.length > 0) && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    {!allPlanLocked && (
                                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                                        {isFloorPickedOnly
                                          ? isThai
                                            ? `รายการ Batch ที่ใช้ได้ — Order ${ord.orderNo} (หน้างานเลือกแล้ว ${displayedRows.length}/${rows.length} Batch)`
                                            : `Usable Stock Batches — ${ord.orderNo} (Floor Picked ${displayedRows.length}/${rows.length})`
                                          : isThai
                                          ? `รายการ Batch ที่ใช้ได้ — Order ${ord.orderNo} (มี ${rows.length} Batch)`
                                          : `Usable Stock Batches — ${ord.orderNo} (${rows.length} Batches)`}
                                      </span>
                                    )}
                                    {!allPlanLocked && selectedToDelete.length === 0 && (
                                      <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                        {isThai
                                          ? "· ติ๊ก Checkbox ที่ไม่ต้องการ แล้วกดปุ่ม ลบ Batch ที่เลือก ก่อนส่งให้หน้างาน"
                                          : "· Check unwanted rows, delete them, then send remaining Batches to Shop Floor"}
                                      </span>
                                    )}
                                    {selectedToDelete.length > 0 && (
                                      <span className="px-2 py-0.5 rounded-[3px] text-[10.5px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-300">
                                        {isThai
                                          ? `ติ๊กเตรียมลบ ${selectedToDelete.length} Batch`
                                          : `${selectedToDelete.length} marked to remove`}
                                      </span>
                                    )}
                                  </div>
                                )}

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {ord.isTemporary && (
                                    <button
                                      type="button"
                                      onClick={() => handleManualMatchTempOrder(ord.orderNo)}
                                      className="h-[24px] px-2 rounded-[4px] bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-semibold !text-[10.5px] leading-none flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                                    >
                                      <CheckCircle2 size={10} />
                                      <span>
                                        {isThai ? "ผูกเลข Order จริง" : "Match Real Order"}
                                      </span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInlineOrderFloorPickedOnlyMap((prev) => ({
                                        ...prev,
                                        [ordKey]: !isFloorPickedOnly,
                                      }))
                                    }
                                    className={`h-[24px] px-2 rounded-[4px] border !text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                                      isFloorPickedOnly
                                        ? "bg-indigo-600 hover:bg-indigo-500 border-indigo-600 text-white shadow-xs"
                                        : "border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300"
                                    }`}
                                  >
                                    <Filter size={10} />
                                    <span>
                                      {isThai
                                        ? `หน้างานเลือกแล้ว (${floorPickedRowsCount})`
                                        : `Floor Picked (${floorPickedRowsCount})`}
                                    </span>
                                  </button>
                                  {isPlanBatchOrder ? null : isOrderLockedByConfirm ||
                                    (Boolean(ord.sentToFloor) && !isUnlockedConfirmed) ? (
                                    <>
                                      {isOrderLockedByConfirm && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-emerald-500/12 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-[10.5px] font-semibold">
                                          <ShieldCheck size={10} />
                                          <span>
                                            {isThai
                                              ? 'ยืนยันส่งให้จ่ายออกแล้ว (ล็อก) — กด "แก้ไข" เพื่อปลดล็อก'
                                              : 'Confirmed for Issue (Locked) — Click "Edit" to unlock'}
                                          </span>
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        data-testid={`staging-unlock-btn-${ord.orderNo}`}
                                        onClick={() => {
                                          setUnlockedConfirmedOrdersMap((prev) => ({
                                            ...prev,
                                            [ordKey]: true,
                                          }));
                                          if (isOrderLockedByConfirm) {
                                            setFloorOrderLocked(ordKey, false);
                                          }
                                          showToast(
                                            isThai
                                              ? `ปลดล็อกแก้ไข Batch สำหรับ Order ${ord.orderNo} แล้ว สามารถเลือกเปลี่ยนหรือส่ง Batch ใหม่ให้หน้างานได้`
                                              : `Unlocked batch editing for Order ${ord.orderNo}`,
                                            "info"
                                          );
                                        }}
                                        className="h-[24px] px-2.5 rounded-[4px] border border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 !text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                      >
                                        <Pencil size={10} />
                                        <span>{isThai ? "แก้ไข" : "Edit"}</span>
                                      </button>
                                    </>
                                  ) : isOfficeConfirmed || Boolean(ord.sentToFloor) ? (
                                    <button
                                      type="button"
                                      data-testid={`staging-relock-btn-${ord.orderNo}`}
                                      onClick={() => {
                                        setUnlockedConfirmedOrdersMap((prev) => {
                                          const next = { ...prev };
                                          delete next[ordKey];
                                          return next;
                                        });
                                      }}
                                      className="h-[24px] px-2 rounded-[4px] border border-slate-300 dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 !text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Lock size={10} />
                                      <span>{isThai ? "ล็อกกลับ" : "Re-lock"}</span>
                                    </button>
                                  ) : null}
                                  {!isPlanBatchOrder && (
                                    <>
                                      {selectedToDelete.length > 0 && !isExpandedLocked && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPendingDeleteBatchesByOrder((prev) => ({
                                              ...prev,
                                              [ordKey]: [],
                                            }))
                                          }
                                          className="h-[24px] px-2 rounded-[4px] border border-slate-300 dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 !text-[10.5px] font-semibold cursor-pointer"
                                        >
                                          {isThai ? "ล้างที่ติ๊ก" : "Clear"}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={isExpandedLocked || selectedToDelete.length === 0}
                                        onClick={() =>
                                          handleConfirmExcludeSelectedBatches(
                                            ord,
                                            selectedToDelete
                                          )
                                        }
                                        className={`h-[24px] px-2.5 rounded-[4px] !text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                          !isExpandedLocked && selectedToDelete.length > 0
                                            ? "bg-rose-600 hover:bg-rose-500 text-white shadow-xs cursor-pointer"
                                            : "bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                                        }`}
                                      >
                                        <Trash2 size={11} />
                                        <span>
                                          {isThai
                                            ? `ลบ Batch ที่เลือก (${selectedToDelete.length})`
                                            : `Delete Selected (${selectedToDelete.length})`}
                                        </span>
                                      </button>
                                    </>
                                  )}
                                  {!isPlanBatchOrder && excludedCount > 0 && (
                                    <button
                                      type="button"
                                      disabled={isExpandedLocked}
                                      onClick={() =>
                                        handleRestoreExcludedBatchesForOrder(ord)
                                      }
                                      className="h-[24px] px-2 rounded-[4px] bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 !text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                    >
                                      <RotateCcw size={10} />
                                      <span>
                                        {isThai
                                          ? `กู้คืนที่ลบ (${excludedCount})`
                                          : `Restore (${excludedCount})`}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Inner Split Storage E / Storage H Side-by-Side Batch Table */}
                              {(() => {
                                const paired = pairRowsByStorage(displayedRows);
                                const stagingLayout = buildStorageDisplayLayout(paired);
                                const hasStagingRightCol = Boolean(stagingLayout.rightColumn);
                                const leftRemovableBatches = (
                                  stagingLayout.leftColumn?.rows || []
                                )
                                  .filter((r) => r.canRemove)
                                  .map((r) => r.batch);
                                const rightRemovableBatches = (
                                  stagingLayout.rightColumn?.rows || []
                                )
                                  .filter((r) => r.canRemove)
                                  .map((r) => r.batch);
                                const isAllLeftRemovableChecked =
                                  leftRemovableBatches.length > 0 &&
                                  leftRemovableBatches.every((b) => selectedToDeleteSet.has(b));
                                const isAllRightRemovableChecked =
                                  rightRemovableBatches.length > 0 &&
                                  rightRemovableBatches.every((b) => selectedToDeleteSet.has(b));

                                const toggleSideBatches = (
                                  batches: string[],
                                  checked: boolean
                                ) => {
                                  const batchSet = new Set(batches);
                                  setPendingDeleteBatchesByOrder((prev) => {
                                    const current = prev[ordKey] || [];
                                    if (checked) {
                                      return {
                                        ...prev,
                                        [ordKey]: Array.from(new Set([...current, ...batches])),
                                      };
                                    }
                                    return {
                                      ...prev,
                                      [ordKey]: current.filter((b) => !batchSet.has(b)),
                                    };
                                  });
                                };

                                const renderSideCells = (
                                  row: (typeof displayedRows)[number] | undefined,
                                  showDivider: boolean
                                ) => {
                                  const dividerCls = showDivider
                                    ? "border-l-[3px] border-solid border-l-slate-400 dark:border-l-slate-500"
                                    : "";

                                  if (!row) {
                                    return (
                                      <>
                                        <td
                                          className={`px-1.5 py-1.5 text-center border-b border-[#edf1f5] dark:border-[#162846] bg-white dark:bg-[#0d1a33] text-slate-300 dark:text-slate-600 ${dividerCls}`}
                                        >
                                          -
                                        </td>
                                        <td className="px-2 py-1.5 border-b border-[#edf1f5] dark:border-[#162846] bg-white dark:bg-[#0d1a33] text-slate-300 dark:text-slate-600">
                                          -
                                        </td>
                                        <td className="px-2 py-1.5 text-right border-b border-[#edf1f5] dark:border-[#162846] bg-white dark:bg-[#0d1a33] text-slate-300 dark:text-slate-600">
                                          -
                                        </td>
                                        <td className="px-2 py-1.5 border-b border-[#edf1f5] dark:border-[#162846] bg-white dark:bg-[#0d1a33] text-slate-300 dark:text-slate-600">
                                          -
                                        </td>
                                        <td className="px-2 py-1.5 border-b border-[#edf1f5] dark:border-[#162846] bg-white dark:bg-[#0d1a33] text-slate-300 dark:text-slate-600">
                                          -
                                        </td>
                                      </>
                                    );
                                  }

                                  const batchUpper = row.batch.trim().toUpperCase();
                                  const isChecked = selectedToDeleteSet.has(row.batch);
                                  const isPickedByFloor = floorSelectedSet.has(batchUpper);
                                  const isConfirmedByOffice =
                                    isOfficeConfirmed && officeConfirmedSet.has(batchUpper);
                                  const isSelectedOrConfirmed =
                                    isConfirmedByOffice || isPickedByFloor;
                                  const stagingBatchTextTone = getConfirmedBatchTextTone({
                                    isConfirmedContext: isConfirmedByOffice,
                                    isIssued: row.assignedItem?.status === "issued",
                                  });
                                  const isRowDisabled = isExpandedLocked || !row.canRemove;
                                  const handleSideClick = () => {
                                    if (isRowDisabled) return;
                                    handleTogglePendingDeleteBatch(ordKey, row.batch);
                                  };
                                  const cellBg =
                                    stagingBatchTextTone === "green"
                                      ? "bg-emerald-50/75 dark:bg-emerald-950/35 border-b border-emerald-200/80 dark:border-emerald-900/60"
                                      : stagingBatchTextTone === "red"
                                      ? "bg-rose-50/45 dark:bg-rose-950/20 border-b border-rose-200/70 dark:border-rose-900/50"
                                      : isExpandedLocked && isSelectedOrConfirmed
                                      ? "bg-emerald-50/75 dark:bg-emerald-950/35 border-b border-emerald-200/80 dark:border-emerald-900/60"
                                      : isExpandedLocked
                                      ? "bg-slate-50/70 dark:bg-[#0b172b] border-b border-[#e5eaf0] dark:border-[#162846]"
                                      : isSelectedOrConfirmed && !isChecked
                                      ? "bg-emerald-50/40 dark:bg-emerald-950/20 border-b border-emerald-200/60 dark:border-emerald-900/50"
                                      : "bg-white dark:bg-[#0d1a33] border-b border-[#e5eaf0] dark:border-[#182d4d]";
                                  const interactiveCls = !isRowDisabled
                                    ? "cursor-pointer"
                                    : "cursor-not-allowed";
                                  const checkedEdgeCls =
                                    isChecked && !isExpandedLocked
                                      ? "shadow-[inset_3px_0_0_#e11d48]"
                                      : isSelectedOrConfirmed
                                      ? "shadow-[inset_3px_0_0_#059669]"
                                      : "";

                                  return (
                                    <>
                                      <td
                                        onClick={handleSideClick}
                                        className={`px-1.5 py-1.5 text-center align-middle ${cellBg} ${interactiveCls} ${dividerCls} ${checkedEdgeCls}`}
                                      >
                                        {isExpandedLocked ? (
                                          <span
                                            className="inline-flex items-center justify-center relative"
                                            title={
                                              isPlanBatchOrder
                                                ? isThai
                                                  ? 'ระบุ Batch ในใบสั่งผลิตแล้ว — แก้ไขได้ที่ปุ่ม "แก้ไข" ของใบสั่งผลิต'
                                                  : 'Plan Batch specified — edit via order "Edit" button'
                                                : isConfirmedByOffice
                                                ? isThai
                                                  ? 'ยืนยันส่งให้จ่ายออกแล้ว (ล็อก) — กดปุ่ม "แก้ไข" เพื่อปลดล็อก'
                                                  : 'Confirmed for Issue (Locked) — click "Edit" to unlock'
                                                : isThai
                                                ? 'ล็อกไว้จนกว่าจะกดปุ่ม "แก้ไข" เพื่อปลดล็อก'
                                                : 'Locked until "Edit" is clicked'
                                            }
                                          >
                                            <input
                                              type="checkbox"
                                              checked={isSelectedOrConfirmed}
                                              disabled
                                              readOnly
                                              aria-label={row.batch}
                                              className="sr-only"
                                            />
                                            {isSelectedOrConfirmed ? (
                                              <span className="w-4 h-4 rounded-[3px] bg-emerald-600 border border-emerald-700 text-white inline-flex items-center justify-center shadow-xs">
                                                <Check size={11} strokeWidth={3} />
                                              </span>
                                            ) : (
                                              <span className="w-4 h-4 rounded-[3px] bg-white dark:bg-[#0d1a33] border border-slate-300 dark:border-slate-600 inline-flex items-center justify-center" />
                                            )}
                                          </span>
                                        ) : (
                                          <input
                                            type="checkbox"
                                            checked={isChecked}
                                            disabled={isRowDisabled}
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={handleSideClick}
                                            className="w-4 h-4 accent-rose-600 cursor-pointer align-middle disabled:opacity-45 disabled:cursor-not-allowed"
                                          />
                                        )}
                                      </td>
                                      <td
                                        onClick={handleSideClick}
                                        className={`px-2 py-1.5 align-middle font-mono ${cellBg} ${interactiveCls}`}
                                      >
                                        <div className="flex items-center gap-1 flex-wrap">
                                          <span
                                            className={`font-bold text-[11px] ${
                                              isChecked && !isExpandedLocked
                                                ? "line-through text-rose-600 dark:text-rose-400"
                                                : stagingBatchTextTone === "green"
                                                ? "text-emerald-700 dark:text-emerald-300"
                                                : stagingBatchTextTone === "red"
                                                ? "text-rose-600 dark:text-rose-400"
                                                : isConfirmedByOffice
                                                ? "text-emerald-800 dark:text-emerald-200"
                                                : isPickedByFloor
                                                ? "text-indigo-800 dark:text-indigo-200"
                                                : isExpandedLocked
                                                ? "text-slate-600 dark:text-slate-300"
                                                : "text-slate-800 dark:text-slate-100"
                                            }`}
                                          >
                                            {row.batch}
                                          </span>
                                          {row.assignedItem?.isPlanLockedBatch && (
                                            <span className="px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[9px] font-bold inline-flex items-center gap-0.5 leading-none">
                                              <Lock size={8} />
                                              <span>{isThai ? "ตามแผน" : "Plan"}</span>
                                            </span>
                                          )}
                                          {isConfirmedByOffice ? (
                                            <span className="px-1 py-0.5 rounded bg-emerald-600/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 text-[9px] font-bold inline-flex items-center gap-0.5 leading-none">
                                              <ShieldCheck size={8} />
                                              <span>
                                                {isThai ? "ยืนยันแล้ว" : "Confirmed"}
                                              </span>
                                            </span>
                                          ) : isPickedByFloor ? (
                                            <span className="px-1 py-0.5 rounded bg-indigo-500/15 border border-indigo-400/35 text-indigo-800 dark:text-indigo-200 text-[9px] font-bold inline-flex items-center gap-0.5 leading-none">
                                              <Check size={8} strokeWidth={3} />
                                              <span>
                                                {isThai ? "หน้างานเลือก" : "Floor"}
                                              </span>
                                            </span>
                                          ) : null}
                                          {row.assignedItem?.status === "issued" && (
                                            <span className="px-1 py-0.5 rounded bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold leading-none">
                                              {isThai ? "จ่ายแล้ว" : "Issued"}
                                            </span>
                                          )}
                                          {row.reservedOrderNo && (
                                            <span className="px-1 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[9px] font-bold leading-none">
                                              {isThai
                                                ? `ใช้ใน ${row.reservedOrderNo}`
                                                : `In ${row.reservedOrderNo}`}
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td
                                        onClick={handleSideClick}
                                        className={`px-2 py-1.5 text-right align-middle font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                                          stagingBatchTextTone === "green"
                                            ? "!text-emerald-700 dark:!text-emerald-300"
                                            : stagingBatchTextTone === "red"
                                            ? "!text-rose-600 dark:!text-rose-400"
                                            : isSelectedOrConfirmed
                                            ? "text-slate-900 dark:text-slate-100"
                                            : isExpandedLocked
                                            ? "text-slate-600 dark:text-slate-300"
                                            : "text-slate-700 dark:text-slate-200"
                                        } ${cellBg} ${interactiveCls}`}
                                      >
                                        {row.weightKg > 0
                                          ? `${row.weightKg.toLocaleString()} kg`
                                          : "-"}
                                      </td>
                                      <td
                                        onClick={handleSideClick}
                                        className={`px-2 py-1.5 align-middle font-mono text-[11px] whitespace-nowrap truncate ${cellBg} ${interactiveCls}`}
                                      >
                                        {row.layout && row.layout !== "-" ? (
                                          <span className="font-semibold text-sky-700 dark:text-sky-300">
                                            {row.layout}
                                          </span>
                                        ) : (
                                          <span className="text-slate-400">-</span>
                                        )}
                                      </td>
                                      <td
                                        onClick={handleSideClick}
                                        className={`px-2 py-1.5 align-middle font-mono text-[10.5px] leading-snug break-words ${
                                          isSelectedOrConfirmed
                                            ? "text-slate-800 dark:text-slate-100"
                                            : isExpandedLocked
                                            ? "text-slate-600 dark:text-slate-300"
                                            : "text-slate-700 dark:text-slate-200"
                                        } ${cellBg} ${interactiveCls}`}
                                      >
                                        {row.conditionText || "-"}
                                      </td>
                                    </>
                                  );
                                };

                                return (
                                  <div className="max-h-72 overflow-auto bg-white dark:bg-[#0d1a33]">
                                    <table
                                      data-testid={`staging-batch-table-${ord.orderNo}`}
                                      data-storage-mode={stagingLayout.mode}
                                      className={`${
                                        hasStagingRightCol
                                          ? "!w-full min-w-[1160px]"
                                          : "!w-full sm:!w-1/2 min-w-[580px] sm:!border-r sm:border-[#d9e0e5] dark:sm:border-[#1e3a5f]"
                                      } table-fixed border-collapse text-[11px]`}
                                    >
                                      <colgroup>
                                        <col className="w-[36px]" />
                                        <col className="w-[164px]" />
                                        <col className="w-[84px]" />
                                        <col className="w-[74px]" />
                                        <col />
                                        {hasStagingRightCol && (
                                          <>
                                            <col className="w-[36px]" />
                                            <col className="w-[164px]" />
                                            <col className="w-[84px]" />
                                            <col className="w-[74px]" />
                                            <col />
                                          </>
                                        )}
                                      </colgroup>
                                      <thead>
                                        {stagingLayout.leftColumn && (
                                          <tr className="h-[28px]">
                                            <th
                                              colSpan={5}
                                              data-testid={`staging-storage-header-${ord.orderNo}-left`}
                                              className={`sticky top-0 z-20 px-2.5 py-1 text-left text-[11px] font-bold bg-[#f8fafc] dark:bg-[#0f1f3a] border-b-2 ${
                                                stagingLayout.leftColumn.storage === "E"
                                                  ? "text-sky-800 dark:text-sky-300 border-b-sky-500/80"
                                                  : "text-amber-800 dark:text-amber-300 border-b-amber-500/80"
                                              }`}
                                            >
                                              {stagingLayout.leftColumn.label}
                                            </th>
                                            {stagingLayout.rightColumn && (
                                              <th
                                                colSpan={5}
                                                data-testid={`staging-storage-header-${ord.orderNo}-right`}
                                                className={`sticky top-0 z-20 px-2.5 py-1 text-left text-[11px] font-bold bg-[#f8fafc] dark:bg-[#0f1f3a] border-l-[3px] border-solid border-l-slate-400 dark:border-l-slate-500 border-b-2 ${
                                                  stagingLayout.rightColumn.storage === "E"
                                                    ? "text-sky-800 dark:text-sky-300 border-b-sky-500/80"
                                                    : "text-amber-800 dark:text-amber-300 border-b-amber-500/80"
                                                }`}
                                              >
                                                {stagingLayout.rightColumn.label}
                                              </th>
                                            )}
                                          </tr>
                                        )}
                                        <tr className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                          {/* Left column sub-headers */}
                                          <th
                                            className={`sticky ${
                                              stagingLayout.leftColumn ? "top-[28px]" : "top-0"
                                            } z-10 px-1.5 py-1.5 text-center bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f]`}
                                          >
                                            {!isExpandedLocked &&
                                            leftRemovableBatches.length > 0 ? (
                                              <input
                                                type="checkbox"
                                                checked={isAllLeftRemovableChecked}
                                                onChange={(e) =>
                                                  toggleSideBatches(
                                                    leftRemovableBatches,
                                                    e.target.checked
                                                  )
                                                }
                                                title={
                                                  isThai
                                                    ? `เลือก/ยกเลิก ${stagingLayout.leftColumn?.label || "ทั้งหมด"}`
                                                    : `Select all ${stagingLayout.leftColumn?.label || ""}`
                                                }
                                                className="w-3.5 h-3.5 accent-rose-600 cursor-pointer align-middle"
                                              />
                                            ) : (
                                              <span
                                                className={
                                                  isExpandedLocked &&
                                                  (stagingLayout.leftColumn?.rows.length || 0) > 0
                                                    ? "text-emerald-600 dark:text-emerald-400 font-bold"
                                                    : "text-slate-400"
                                                }
                                              >
                                                {isExpandedLocked ? "✓" : "-"}
                                              </span>
                                            )}
                                          </th>
                                          <th
                                            className={`sticky ${
                                              stagingLayout.leftColumn ? "top-[28px]" : "top-0"
                                            } z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap`}
                                          >
                                            Batch
                                          </th>
                                          <th
                                            className={`sticky ${
                                              stagingLayout.leftColumn ? "top-[28px]" : "top-0"
                                            } z-10 px-2 py-1.5 text-right bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap`}
                                          >
                                            {isThai ? "น้ำหนัก" : "Weight"}
                                          </th>
                                          <th
                                            className={`sticky ${
                                              stagingLayout.leftColumn ? "top-[28px]" : "top-0"
                                            } z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap`}
                                          >
                                            Layout
                                          </th>
                                          <th
                                            className={`sticky ${
                                              stagingLayout.leftColumn ? "top-[28px]" : "top-0"
                                            } z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap`}
                                          >
                                            {isThai ? "(Text) สภาพสินค้า" : "Condition Text"}
                                          </th>
                                          {/* Right column sub-headers */}
                                          {hasStagingRightCol && (
                                            <>
                                              <th className="sticky top-[28px] z-10 px-1.5 py-1.5 text-center bg-[#f1f5f9] dark:bg-[#112442] border-l-[3px] border-solid border-l-slate-400 dark:border-l-slate-500 border-b border-[#d9e0e5] dark:border-[#1e3a5f]">
                                                {!isExpandedLocked &&
                                                rightRemovableBatches.length > 0 ? (
                                                  <input
                                                    type="checkbox"
                                                    checked={isAllRightRemovableChecked}
                                                    onChange={(e) =>
                                                      toggleSideBatches(
                                                        rightRemovableBatches,
                                                        e.target.checked
                                                      )
                                                    }
                                                    title={
                                                      isThai
                                                        ? `เลือก/ยกเลิก ${stagingLayout.rightColumn?.label || "ทั้งหมด"}`
                                                        : `Select all ${stagingLayout.rightColumn?.label || ""}`
                                                    }
                                                    className="w-3.5 h-3.5 accent-rose-600 cursor-pointer align-middle"
                                                  />
                                                ) : (
                                                  <span
                                                    className={
                                                      isExpandedLocked &&
                                                      (stagingLayout.rightColumn?.rows.length || 0) >
                                                        0
                                                        ? "text-emerald-600 dark:text-emerald-400 font-bold"
                                                        : "text-slate-400"
                                                    }
                                                  >
                                                    {isExpandedLocked ? "✓" : "-"}
                                                  </span>
                                                )}
                                              </th>
                                              <th className="sticky top-[28px] z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                                                Batch
                                              </th>
                                              <th className="sticky top-[28px] z-10 px-2 py-1.5 text-right bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                                                {isThai ? "น้ำหนัก" : "Weight"}
                                              </th>
                                              <th className="sticky top-[28px] z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                                                Layout
                                              </th>
                                              <th className="sticky top-[28px] z-10 px-2 py-1.5 text-left bg-[#f1f5f9] dark:bg-[#112442] border-b border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                                                {isThai ? "(Text) สภาพสินค้า" : "Condition Text"}
                                              </th>
                                            </>
                                          )}
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {Array.from({ length: stagingLayout.rowCount }).map(
                                          (_, idx) => {
                                            const leftRow = stagingLayout.leftColumn?.rows[idx];
                                            const rightRow = stagingLayout.rightColumn?.rows[idx];
                                            return (
                                              <tr key={`${ordKey}-pair-${idx}`}>
                                                {renderSideCells(leftRow, false)}
                                                {hasStagingRightCol &&
                                                  renderSideCells(rightRow, true)}
                                              </tr>
                                            );
                                          }
                                        )}

                                        {stagingLayout.otherRows.length > 0 && (
                                          <>
                                            <tr>
                                              <td
                                                colSpan={hasStagingRightCol ? 10 : 5}
                                                className="px-2.5 py-1 text-[10px] font-bold bg-[#f8fafc] dark:bg-[#0f1f3a] text-slate-600 dark:text-slate-300 border-b border-[#d9e0e5] dark:border-[#1e3a5f]"
                                              >
                                                {isThai
                                                  ? `อื่นๆ / ไม่ระบุคลัง E หรือ H (${stagingLayout.otherRows.length})`
                                                  : `Other / Unclassified Storage (${stagingLayout.otherRows.length})`}
                                              </td>
                                            </tr>
                                            {paired.otherRows.map((row) => {
                                              const batchUpper = row.batch.trim().toUpperCase();
                                              const isChecked = selectedToDeleteSet.has(row.batch);
                                              const isPickedByFloor = floorSelectedSet.has(batchUpper);
                                              const isConfirmedByOffice =
                                                isOfficeConfirmed &&
                                                officeConfirmedSet.has(batchUpper);
                                              const isSelectedOrConfirmed =
                                                isConfirmedByOffice || isPickedByFloor;
                                              const otherStagingBatchTextTone =
                                                getConfirmedBatchTextTone({
                                                  isConfirmedContext: isConfirmedByOffice,
                                                  isIssued: row.assignedItem?.status === "issued",
                                                });
                                              const isOtherDisabled =
                                                isExpandedLocked || !row.canRemove;
                                              const handleOtherClick = () => {
                                                if (isOtherDisabled) return;
                                                handleTogglePendingDeleteBatch(ordKey, row.batch);
                                              };
                                              return (
                                                <tr
                                                  key={`${ordKey}-other-${row.batch}`}
                                                  onClick={handleOtherClick}
                                                  className={`border-b border-[#e5eaf0] dark:border-[#182d4d] ${
                                                    otherStagingBatchTextTone === "green"
                                                      ? "bg-emerald-50/75 dark:bg-emerald-950/35 cursor-not-allowed"
                                                      : otherStagingBatchTextTone === "red"
                                                      ? "bg-rose-50/45 dark:bg-rose-950/20 cursor-not-allowed"
                                                      : isExpandedLocked && isSelectedOrConfirmed
                                                      ? "bg-emerald-50/75 dark:bg-emerald-950/35 cursor-not-allowed"
                                                      : isExpandedLocked
                                                      ? "bg-slate-50/70 dark:bg-[#0b172b] cursor-not-allowed"
                                                      : !isOtherDisabled
                                                      ? "bg-white dark:bg-[#0d1a33] cursor-pointer"
                                                      : "bg-white dark:bg-[#0d1a33]"
                                                  }`}
                                                >
                                                  <td
                                                    className={`px-1.5 py-1.5 text-center ${
                                                      isChecked && !isExpandedLocked
                                                        ? "shadow-[inset_3px_0_0_#e11d48]"
                                                        : isSelectedOrConfirmed
                                                        ? "shadow-[inset_3px_0_0_#059669]"
                                                        : ""
                                                    }`}
                                                  >
                                                    {isExpandedLocked ? (
                                                      <span className="inline-flex items-center justify-center relative">
                                                        <input
                                                          type="checkbox"
                                                          checked={isSelectedOrConfirmed}
                                                          disabled
                                                          readOnly
                                                          aria-label={row.batch}
                                                          className="sr-only"
                                                        />
                                                        {isSelectedOrConfirmed ? (
                                                          <span className="w-4 h-4 rounded-[3px] bg-emerald-600 border border-emerald-700 text-white inline-flex items-center justify-center shadow-xs">
                                                            <Check size={11} strokeWidth={3} />
                                                          </span>
                                                        ) : (
                                                          <span className="w-4 h-4 rounded-[3px] bg-white dark:bg-[#0d1a33] border border-slate-300 dark:border-slate-600 inline-flex items-center justify-center" />
                                                        )}
                                                      </span>
                                                    ) : (
                                                      <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        disabled={isOtherDisabled}
                                                        onClick={(e) => e.stopPropagation()}
                                                        onChange={handleOtherClick}
                                                        className="w-4 h-4 accent-rose-600 cursor-pointer align-middle disabled:opacity-45 disabled:cursor-not-allowed"
                                                      />
                                                    )}
                                                  </td>
                                                  <td className="px-2 py-1.5 font-mono font-bold">
                                                    <span
                                                      className={
                                                        isChecked && !isExpandedLocked
                                                          ? "line-through text-rose-600 dark:text-rose-400"
                                                          : otherStagingBatchTextTone === "green"
                                                          ? "text-emerald-700 dark:text-emerald-300"
                                                          : otherStagingBatchTextTone === "red"
                                                          ? "text-rose-600 dark:text-rose-400"
                                                          : isConfirmedByOffice
                                                          ? "text-emerald-800 dark:text-emerald-200"
                                                          : isExpandedLocked
                                                          ? "text-slate-600 dark:text-slate-300"
                                                          : "text-slate-800 dark:text-slate-100"
                                                      }
                                                    >
                                                      {row.batch}
                                                    </span>
                                                  </td>
                                                  <td
                                                    className={`px-2 py-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                                      otherStagingBatchTextTone === "green"
                                                        ? "!text-emerald-700 dark:!text-emerald-300"
                                                        : otherStagingBatchTextTone === "red"
                                                        ? "!text-rose-600 dark:!text-rose-400"
                                                        : "text-slate-800 dark:text-slate-100"
                                                    }`}
                                                  >
                                                    {row.weightKg > 0
                                                      ? `${row.weightKg.toLocaleString()} kg`
                                                      : "-"}
                                                  </td>
                                                  <td className="px-2 py-1.5 font-mono whitespace-nowrap">
                                                    {row.layout && row.layout !== "-" ? (
                                                      <span className="font-semibold text-sky-700 dark:text-sky-300">
                                                        {row.layout}
                                                      </span>
                                                    ) : (
                                                      <span className="text-slate-400">-</span>
                                                    )}
                                                  </td>
                                                  <td
                                                    colSpan={hasStagingRightCol ? 6 : 1}
                                                    className="px-2 py-1.5 font-mono text-[10.5px] break-words text-slate-700 dark:text-slate-200"
                                                  >
                                                    {row.conditionText || "-"}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </>
                                        )}

                                        {displayedRows.length === 0 && (
                                          <tr>
                                            <td
                                              colSpan={hasStagingRightCol ? 10 : 5}
                                              className="py-4 text-center text-[11px] text-slate-400 bg-white dark:bg-[#0d1a33]"
                                            >
                                              {isFloorPickedOnly && rows.length > 0 ? (
                                                <div className="inline-flex items-center gap-2">
                                                  <span>
                                                    {isThai
                                                      ? "ยังไม่มี Batch ที่หน้างานเลือกในใบสั่งนี้"
                                                      : "No Floor-Picked Batches for this order yet"}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setInlineOrderFloorPickedOnlyMap((prev) => ({
                                                        ...prev,
                                                        [ordKey]: false,
                                                      }))
                                                    }
                                                    className="px-2 py-0.5 rounded bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300 font-bold cursor-pointer"
                                                  >
                                                    {isThai ? "แสดงทั้งหมด" : "Show All"}
                                                  </button>
                                                </div>
                                              ) : isThai ? (
                                                "ไม่มี Batch คงเหลือในรายการที่ใช้ได้ของใบสั่งนี้"
                                              ) : (
                                                "No usable Batches remaining for this order"
                                              )}
                                            </td>
                                          </tr>
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                );
                              })()}

                              {/* Per-Order Footer Action Bar */}
                              <div className="px-3 py-2 bg-[#f7f9fb] dark:bg-[#0c1930] border-t border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {isOfficeConfirmed ? (
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                      {isThai
                                        ? `Office ยืนยันส่งกลับหน้างานแล้ว (${confirmedCount} Batch) เมื่อ ${
                                            ord.officeConfirmedAt || "-"
                                          } · หน้าจ่ายออกแสดงเฉพาะ Batch ที่ยืนยัน`
                                        : `Office confirmed ${confirmedCount} Batch(es) back to Shop Floor at ${
                                            ord.officeConfirmedAt || "-"
                                          }`}
                                    </span>
                                  ) : pendingConfirmCount > 0 ? (
                                    <span className="font-semibold text-teal-700 dark:text-teal-300">
                                      {isThai
                                        ? `หน้างานส่ง Batch กลับมาแล้ว ${pendingConfirmCount} Batch — กดปุ่มยืนยันเพื่อส่งกลับไปหน้าจ่ายออกให้เหลือเฉพาะ ${pendingConfirmCount} Batch นี้`
                                        : `Shop Floor returned ${pendingConfirmCount} Batch(es) — Click Confirm to lock & send back to Shop Floor`}
                                    </span>
                                  ) : ord.sentToFloor ? (
                                    <span>
                                      {isThai
                                        ? `ส่งให้หน้างานเลือกแล้ว (${sentBatchCount} Batch) เมื่อ ${
                                            ord.sentToFloorAt || "-"
                                          }`
                                        : `Sent ${sentBatchCount} Batch(es) to Shop Floor at ${
                                            ord.sentToFloorAt || "-"
                                          }`}
                                    </span>
                                  ) : (
                                    <span>
                                      {isThai
                                        ? `Batch ที่เหลือพร้อมส่งให้หน้างานเลือก: ${rows.length} Batch (จำนวนเบิกตามแผน ${plannedCoilQty} ม้วน)`
                                        : `Ready to send ${rows.length} Batch(es) to Shop Floor (Plan Qty: ${plannedCoilQty})`}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveOutboundDraft(ord.orderNo)}
                                    className="h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-white hover:bg-[#e8eef3] dark:bg-[#111e38] dark:hover:bg-[#162a4a] text-slate-700 dark:text-slate-200 border border-[#b9c9d2] dark:border-[#1e3a5f] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                                  >
                                    <Save size={11} className="text-blue-500" />
                                    <span>{isThai ? "บันทึกพักไว้" : "Save Draft"}</span>
                                  </button>
                                  {pendingConfirmCount > 0 && (
                                    <button
                                      type="button"
                                      data-testid={`office-confirm-footer-btn-${ord.orderNo}`}
                                      onClick={() => handleOfficeConfirmOrderToFloor(ord)}
                                      className={`h-[26px] px-3 rounded-[4px] !text-[11px] font-bold leading-none flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                                        isOfficeConfirmed
                                          ? "bg-emerald-600/15 border border-emerald-500/45 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25"
                                          : "bg-teal-600 hover:bg-teal-500 text-white shadow-xs"
                                      }`}
                                    >
                                      <ShieldCheck size={12} />
                                      <span>
                                        {isOfficeConfirmed
                                          ? isThai
                                            ? `Office ยืนยันแล้ว (${confirmedCount} Batch)`
                                            : `Office Confirmed (${confirmedCount})`
                                          : isThai
                                          ? `ยืนยัน Batch กลับหน้างาน (${pendingConfirmCount} Batch)`
                                          : `Confirm Back to Floor (${pendingConfirmCount})`}
                                      </span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    data-testid={`staging-send-floor-btn-${ord.orderNo}`}
                                    disabled={isSendToFloorDisabled}
                                    onClick={() => handleSendOrderToFloor(ord)}
                                    title={
                                      isSendToFloorDisabled && isResendOrUpdateMode
                                        ? isPlanBatchOrder
                                          ? isThai
                                            ? 'ระบุ Batch ในใบสั่งผลิตแล้ว — แก้ไขได้ที่ปุ่ม "แก้ไข" ของใบสั่งผลิต'
                                            : 'Plan Batch specified — edit via order "Edit" button'
                                          : isThai
                                          ? 'กดปุ่ม "แก้ไข" ด้านบนเพื่อปลดล็อกก่อนส่งหรืออัปเดต Batch'
                                          : 'Click "Edit" above to unlock before resending/updating'
                                        : undefined
                                    }
                                    className={`h-[26px] px-3 rounded-[4px] !text-[11px] font-bold leading-none flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                      isSendToFloorDisabled
                                        ? "bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                                        : isOfficeConfirmed
                                        ? "bg-white hover:bg-slate-100 dark:bg-[#111e38] dark:hover:bg-[#162a4a] text-slate-700 dark:text-slate-200 border border-[#b9c9d2] dark:border-[#1e3a5f] cursor-pointer"
                                        : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer"
                                    }`}
                                  >
                                    <Send size={11} />
                                    <span>
                                      {isOfficeConfirmed
                                        ? isThai
                                          ? `ส่ง Batch ใหม่ทั้งหมด (${rows.length})`
                                          : `Re-send All (${rows.length})`
                                        : ord.sentToFloor
                                        ? isThai
                                          ? `อัปเดตส่งให้หน้างาน (${rows.length} Batch)`
                                          : `Update Floor (${rows.length})`
                                        : isThai
                                        ? `ส่งข้อมูลให้หน้างานเลือก (${rows.length} Batch)`
                                        : `Send to Shop Floor (${rows.length})`}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Grand Total Summary Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 text-[11.5px] dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                      <div className="flex flex-wrap items-center gap-2 font-bold text-[#1d2d3e] dark:text-slate-100">
                        <span>
                          {isThai
                            ? `รวมทั้งหมด (${orderTableEntries.length} ใบสั่งผลิต)`
                            : `Grand Total (${orderTableEntries.length} Orders)`}
                        </span>
                        {officeConfirmedTotalOrders > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-[3px] bg-emerald-600/15 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                            <ShieldCheck size={11} />
                            {isThai
                              ? `Office ยืนยันแล้ว ${officeConfirmedTotalOrders} ใบ`
                              : `Office Confirmed: ${officeConfirmedTotalOrders}`}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                        <span className="text-slate-600 dark:text-slate-300">
                          {isThai ? "จำนวนรวม:" : "Total Qty:"}{" "}
                          <strong className="text-[#1d2d3e] dark:text-white">
                            {totalPlanQty.toLocaleString()}
                          </strong>{" "}
                          {isThai ? "ม้วน" : "coils"}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {isThai ? "น้ำหนักรวม:" : "Total Weight:"}{" "}
                          <strong className="text-orange-700 dark:text-orange-300">
                            {totalPlanWeightKg > 0 ? totalPlanWeightKg.toLocaleString() : "-"}
                          </strong>{" "}
                          kg
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: ย้าย LAYOUT (RELOCATE COIL LAYOUT & BAY CAPACITY)
         ===================================================================== */}
      {activeMode === "relocate_layout" && (() => {
        const selectedRelocateSet = new Set(selectedRelocateBatches);
        const selectedRelocateWeightKg = activeStockCoils.reduce(
          (sum, c) => (selectedRelocateSet.has(c.batch) ? sum + (Number(c.weightKg) || 0) : sum),
          0
        );
        const selectedRelocateTons = Number((selectedRelocateWeightKg / 1000).toFixed(2));
        const trimmedTargetLoc = relocateTargetLocation.trim();
        const isTargetLocInvalid = Boolean(
          relocatePlacementValidation && !relocatePlacementValidation.valid
        );

        const hasSelectedForRelocate = hasSelectedRelocateBatches(selectedRelocateBatches);
        const relocateQueryText = normalizeRelocateQuery(relocateScanInput);
        const totalRelocatePages = Math.max(
          1,
          Math.ceil(filteredRelocateCoils.length / RELOCATE_PAGE_SIZE)
        );
        const safeRelocatePage = Math.min(Math.max(1, relocatePage), totalRelocatePages);
        const startIdx = (safeRelocatePage - 1) * RELOCATE_PAGE_SIZE;
        const pagedRelocateCoils = filteredRelocateCoils.slice(
          startIdx,
          startIdx + RELOCATE_PAGE_SIZE
        );
        const startNum = filteredRelocateCoils.length === 0 ? 0 : startIdx + 1;
        const endNum = Math.min(
          safeRelocatePage * RELOCATE_PAGE_SIZE,
          filteredRelocateCoils.length
        );
        const maxPageButtons = 5;
        let pageStart = Math.max(1, safeRelocatePage - Math.floor(maxPageButtons / 2));
        const pageEnd = Math.min(totalRelocatePages, pageStart + maxPageButtons - 1);
        pageStart = Math.max(1, pageEnd - maxPageButtons + 1);
        const pageNumbers: number[] = [];
        for (let p = pageStart; p <= pageEnd; p++) {
          pageNumbers.push(p);
        }

        return (
        <div className="space-y-2">
          {/* Unified Compact SAP Fiori 4-Column KPI Strip (aligned with Transport Operations) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
            <div className="px-3 py-1.5 sm:px-3.5 sm:py-2 min-w-0">
              <div className="truncate text-[10.5px] font-semibold text-[#556b82] dark:text-slate-400">
                {isThai ? "เหล็กม้วนพร้อมย้าย" : "Relocatable Coils"}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span className="font-mono text-[15px] sm:text-[16px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-white">
                  {activeStockCoils.length.toLocaleString()}
                </span>
                <span className="text-[10.5px] font-medium text-[#556b82] dark:text-slate-400">
                  {isThai ? "ม้วน" : "coils"}
                </span>
              </div>
            </div>

            <div
              className={`px-3 py-1.5 sm:px-3.5 sm:py-2 min-w-0 ${
                selectedRelocateBatches.length > 0 ? "bg-purple-50/60 dark:bg-purple-950/25" : ""
              }`}
            >
              <div className="truncate text-[10.5px] font-semibold text-[#556b82] dark:text-slate-400">
                {isThai ? "เลือกเข้าคิวย้าย" : "Selected Queue"}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span
                  data-testid="relocate-selected-count"
                  className={`font-mono text-[15px] sm:text-[16px] font-bold leading-tight tabular-nums ${
                    selectedRelocateBatches.length > 0
                      ? "text-purple-600 dark:text-purple-400"
                      : "text-[#6a6d70] dark:text-slate-400"
                  }`}
                >
                  {selectedRelocateBatches.length.toLocaleString()}
                </span>
                <span className="text-[10.5px] font-medium text-[#556b82] dark:text-slate-400">
                  {isThai ? "ม้วน" : "coils"}
                </span>
              </div>
            </div>

            <div className="px-3 py-1.5 sm:px-3.5 sm:py-2 min-w-0">
              <div className="truncate text-[10.5px] font-semibold text-[#556b82] dark:text-slate-400">
                {isThai ? "น้ำหนักคิวย้ายรวม" : "Selected Weight"}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span
                  data-testid="relocate-selected-weight"
                  className="font-mono text-[15px] sm:text-[16px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]"
                >
                  {selectedRelocateTons.toLocaleString()}
                </span>
                <span className="text-[10.5px] font-medium text-[#556b82] dark:text-slate-400 truncate">
                  {isThai
                    ? `ตัน (${selectedRelocateWeightKg.toLocaleString()} kg)`
                    : `T (${selectedRelocateWeightKg.toLocaleString()} kg)`}
                </span>
              </div>
            </div>

            <div
              className={`px-3 py-1.5 sm:px-3.5 sm:py-2 min-w-0 ${
                isTargetLocInvalid ? "bg-[#fff5f5] dark:bg-red-950/30" : ""
              }`}
            >
              <div className="truncate text-[10.5px] font-semibold text-[#556b82] dark:text-slate-400">
                {isThai ? "Layout ปลายทาง" : "Target Layout"}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                <span
                  className={`font-mono text-[14px] sm:text-[15px] font-bold leading-tight truncate ${
                    !trimmedTargetLoc
                      ? "text-slate-400 dark:text-slate-500"
                      : isTargetLocInvalid
                      ? "text-[#bb0000] dark:text-red-400"
                      : "text-[#107e3e] dark:text-emerald-400"
                  }`}
                >
                  {trimmedTargetLoc || (isThai ? "ยังไม่ระบุ" : "Not set")}
                </span>
              </div>
            </div>
          </div>

          {/* Scan & Select Coils to Relocate + Flush Compact Table */}
          <div className="overflow-hidden bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <form onSubmit={(e) => handleRelocateScanAdd(e)} className="p-2.5 sm:p-3 space-y-2">
              {/* Step 1: Scan or Key-in Coil Barcode */}
              <div>
                <label className="block text-[10.5px] font-semibold text-[#556b82] dark:text-slate-300 mb-1">
                  {isThai ? "1. สแกนบาร์โค้ดม้วนเหล็กที่ต้องการย้าย" : "1. Scan Coil Barcode"}
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <input
                      ref={relocateScanInputRef}
                      data-testid="relocate-scan-input"
                      type="text"
                      value={relocateScanInput}
                      onChange={(e) => {
                        setRelocateScanInput(e.target.value);
                        setRelocatePage(1);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleRelocateScanAdd(undefined, e.currentTarget.value);
                        }
                      }}
                      placeholder={
                        isThai
                          ? "สแกนหรือพิมพ์เลข Batch/Barcode เพื่อกรองและเลือก..."
                          : "Scan or type Batch/Barcode to filter..."
                      }
                      className="w-full h-[38px] sm:h-[28px] pl-2.5 sm:pl-2 pr-8 sm:pr-7 rounded-[4px] !text-[13px] sm:!text-[11px] font-mono font-bold border border-purple-400 dark:border-purple-700 bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-100 placeholder:font-normal placeholder:text-slate-400 focus:border-purple-600 focus:outline-none"
                    />
                    {relocateScanInput && (
                      <button
                        type="button"
                        data-testid="relocate-scan-clear"
                        onClick={() => {
                          setRelocateScanInput("");
                          setRelocatePage(1);
                          relocateScanInputRef.current?.focus();
                        }}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                        title={isThai ? "ล้างคำค้นหา" : "Clear search"}
                        aria-label={isThai ? "ล้างคำค้นหา" : "Clear search"}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRelocateCameraTarget("batch");
                      setIsCameraOpen(true);
                    }}
                    className="h-[38px] sm:h-[28px] px-3 sm:px-2.5 rounded-[4px] !text-[12px] sm:!text-[11px] font-semibold leading-none bg-purple-600 hover:bg-purple-500 active:scale-[0.98] text-white inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer whitespace-nowrap shadow-xs"
                    title={isThai ? "เปิดกล้องสแกนบาร์โค้ด Batch" : "Open camera to scan Batch"}
                  >
                    <Camera size={14} className="sm:w-3 sm:h-3" />
                    <span>{isThai ? "สแกน" : "Scan"}</span>
                  </button>
                </div>
                {relocateQueryText && (
                  <div
                    data-testid="relocate-filter-status"
                    className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10.5px]"
                  >
                    <span
                      className={
                        filteredRelocateCoils.length > 0
                          ? "font-medium text-purple-700 dark:text-purple-300"
                          : "font-semibold text-red-600 dark:text-red-400"
                      }
                    >
                      {filteredRelocateCoils.length > 0
                        ? isThai
                          ? `กรองแสดง ${filteredRelocateCoils.length.toLocaleString()} รายการที่ตรงกับ "${relocateQueryText}"`
                          : `Showing ${filteredRelocateCoils.length.toLocaleString()} matches for "${relocateQueryText}"`
                        : isThai
                        ? `ไม่พบรายการที่ตรงกับ "${relocateQueryText}"`
                        : `No matches found for "${relocateQueryText}"`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRelocateScanInput("");
                        setRelocatePage(1);
                      }}
                      className="text-[10.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8] hover:underline cursor-pointer"
                    >
                      {isThai ? "แสดงทั้งหมด" : "Show all"}
                    </button>
                  </div>
                )}
              </div>

              {/* Shown immediately after scanning or selecting coil(s): 2 Relocation Method Options */}
              {selectedRelocateBatches.length > 0 && (
                <div className="p-2 rounded-[5px] bg-purple-50/70 dark:bg-purple-950/25 border border-purple-200 dark:border-purple-800/70 space-y-2">
                  {/* Selected Coils Queue Chips */}
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10.5px] font-bold text-purple-700 dark:text-purple-300">
                        {isThai
                          ? `ม้วนที่เลือกย้าย (${selectedRelocateBatches.length}):`
                          : `Selected (${selectedRelocateBatches.length}):`}
                      </span>
                      {selectedRelocateBatches.map((batchCode) => {
                        const rec = activeStockCoils.find((c) => c.batch === batchCode);
                        return (
                          <span
                            key={batchCode}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-white dark:bg-[#0c1930] border border-purple-300 dark:border-purple-700 text-[10.5px] font-mono font-bold text-purple-700 dark:text-purple-200 leading-none"
                          >
                            <span>{batchCode}</span>
                            {rec?.location && rec.location !== "-" && (
                              <span className="text-[9.5px] font-normal text-slate-400">
                                ({rec.location})
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedRelocateBatches((prev) =>
                                  prev.filter((b) => b !== batchCode)
                                )
                              }
                              className="text-slate-400 hover:text-red-500 cursor-pointer ml-0.5 inline-flex items-center"
                              title={isThai ? "นำออก" : "Remove"}
                            >
                              <X size={10} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedRelocateBatches([])}
                      className="h-[22px] px-1.5 rounded-[3px] !text-[10px] font-semibold leading-none text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      {isThai ? "ล้างทั้งหมด" : "Clear all"}
                    </button>
                  </div>

                  {/* 2 Relocation Destination Methods */}
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-bold text-[#32363a] dark:text-slate-200">
                      {isThai ? "เลือกวิธีกำหนด Layout ปลายทาง (2 แบบ):" : "Choose Relocation Method (2 Options):"}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRelocateMethod("scan_input");
                          setTimeout(() => relocateTargetInputRef.current?.focus(), 60);
                        }}
                        className={`px-2.5 py-1.5 rounded-[4px] border text-left transition-all cursor-pointer flex items-center gap-2 ${
                          relocateMethod === "scan_input"
                            ? "border-[#087eaf] bg-white dark:bg-[#0f1d38] ring-1 ring-[#087eaf]/30 shadow-xs"
                            : "border-[#d9e0e5] dark:border-[#1e3a5f] bg-white/80 dark:bg-[#0c1930]/80 hover:border-[#087eaf]"
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-[#087eaf] text-white !text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                          1
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="!text-[11px] font-bold leading-tight text-[#1d2d3e] dark:text-white flex items-center gap-1">
                            <Camera size={12} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                            <span className="truncate">
                              {isThai
                                ? "สแกน / เลือกหรือพิมพ์ Layout ปลายทาง"
                                : "Scan or Type Target Layout"}
                            </span>
                          </div>
                          <div className="!text-[10px] leading-tight text-[#6a6d70] dark:text-slate-400 mt-0.5 truncate">
                            {isThai
                              ? "กรอกหรือเปิดกล้องสแกนป้าย Layout ปลายทางโดยตรง"
                              : "Direct input or camera scan for target Layout"}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={openRelocatePickerModal}
                        className={`px-2.5 py-1.5 rounded-[4px] border text-left transition-all cursor-pointer flex items-center gap-2 ${
                          relocateMethod === "guided_popup"
                            ? "border-purple-500 bg-white dark:bg-[#0f1d38] ring-1 ring-purple-500/30 shadow-xs"
                            : "border-[#d9e0e5] dark:border-[#1e3a5f] bg-white/80 dark:bg-[#0c1930]/80 hover:border-purple-400"
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-purple-600 text-white !text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                          2
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="!text-[11px] font-bold leading-tight text-[#1d2d3e] dark:text-white flex items-center gap-1">
                            <Building2 size={12} className="text-purple-500 shrink-0" />
                            <span className="truncate">
                              {isThai
                                ? "เลือกจากป๊อปอัพผัง 2D (อาคาร → ประตู → แถว → กดเลือก 2D)"
                                : "Guided 2D Popup (Building → Door → Row → Pick on 2D)"}
                            </span>
                          </div>
                          <div className="!text-[10px] leading-tight text-[#6a6d70] dark:text-slate-400 mt-0.5 truncate">
                            {isThai
                              ? "แสดงผัง 2D ของแถวที่เลือก พร้อมกดเลือกชั้นและลำดับที่ว่างได้ทันที"
                              : "Shows 2D row layout to tap open level & slot directly"}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 2: Target Layout Input (Method 1) + Confirm Button */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-end">
                <div className="sm:col-span-8">
                  <label className="block text-[10.5px] font-semibold text-[#556b82] dark:text-slate-300 mb-1">
                    {isThai ? "2. เลือกหรือพิมพ์ Layout ปลายทาง" : "2. Target Layout Bay"}
                  </label>
                  <div className="flex items-center gap-1.5 sm:gap-1">
                    <input
                      ref={relocateTargetInputRef}
                      data-testid="relocate-target-input"
                      type="text"
                      readOnly={!hasSelectedForRelocate}
                      value={relocateTargetLocation}
                      onClick={() => {
                        if (!hasSelectedForRelocate) {
                          warnSelectRelocateBatchFirst();
                        }
                      }}
                      onChange={(e) => {
                        if (!hasSelectedForRelocate) {
                          warnSelectRelocateBatchFirst();
                          return;
                        }
                        setRelocateMethod("scan_input");
                        setRelocateTargetLocation(e.target.value.toUpperCase());
                      }}
                      placeholder={
                        !hasSelectedForRelocate
                          ? isThai
                            ? "เลือก Batch ในตารางด้านล่างก่อน..."
                            : "Select Batch below first..."
                          : isThai
                          ? "ระบุ Layout ปลายทาง..."
                          : "Enter target Layout..."
                      }
                      className={`flex-1 min-w-0 h-[38px] sm:h-[28px] px-2.5 sm:px-2 rounded-[4px] !text-[13px] sm:!text-[11px] font-mono font-bold border text-[#1d2d3e] dark:text-slate-100 placeholder:font-normal placeholder:text-slate-400 focus:outline-none ${
                        !hasSelectedForRelocate
                          ? "border-slate-300 dark:border-[#1e3a5f] bg-slate-50 dark:bg-[#0a162b] opacity-70 cursor-not-allowed"
                          : isTargetLocInvalid
                          ? "border-red-500 bg-white dark:bg-[#0c1930] text-red-600 dark:text-red-400"
                          : "border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] focus:border-[#087eaf] dark:focus:border-[#38bdf8]"
                      }`}
                    />
                    <button
                      type="button"
                      data-testid="relocate-scan-location-btn"
                      onClick={() => {
                        if (!hasSelectedForRelocate) {
                          warnSelectRelocateBatchFirst();
                          return;
                        }
                        setRelocateMethod("scan_input");
                        setRelocateCameraTarget("location");
                        setIsCameraOpen(true);
                      }}
                      className={`h-[38px] sm:h-[28px] px-2.5 sm:px-2 rounded-[4px] !text-[12px] sm:!text-[11px] font-semibold leading-none text-white inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap shadow-xs ${
                        !hasSelectedForRelocate
                          ? "bg-[#087eaf]/50 cursor-not-allowed"
                          : "bg-[#087eaf] hover:bg-[#075985] active:scale-[0.98] cursor-pointer"
                      }`}
                      title={
                        !hasSelectedForRelocate
                          ? isThai
                            ? "กรุณาเลือก Batch ก่อนสแกน Layout ปลายทาง"
                            : "Select a Batch before scanning target Layout"
                          : isThai
                          ? "เปิดกล้องสแกนบาร์โค้ด Layout ปลายทาง"
                          : "Open camera to scan target Layout"
                      }
                    >
                      <Camera size={14} className="sm:w-3 sm:h-3" />
                      <span>{isThai ? "สแกน" : "Scan"}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="relocate-pick-location-btn"
                      onClick={openRelocatePickerModal}
                      className={`h-[38px] sm:h-[28px] px-2.5 sm:px-2 rounded-[4px] !text-[12px] sm:!text-[11px] font-semibold leading-none border inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap ${
                        !hasSelectedForRelocate
                          ? "border-slate-300 dark:border-[#1e3a5f] bg-slate-50 dark:bg-[#0d1b33]/60 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                          : "border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] active:scale-[0.98] cursor-pointer"
                      }`}
                      title={
                        !hasSelectedForRelocate
                          ? isThai
                            ? "กรุณาเลือก Batch ก่อนกดเลือกพิกัดปลายทาง"
                            : "Select a Batch before picking target location"
                          : isThai
                          ? "เปิดป๊อปอัพเลือก อาคาร → ประตู → แถว → ชั้น → ลำดับ"
                          : "Open guided location picker"
                      }
                    >
                      <Building2 size={14} className="sm:w-3 sm:h-3" />
                      <span>{isThai ? "เลือกพิกัด" : "Pick"}</span>
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-4">
                  <button
                    type="button"
                    onClick={() => handleConfirmRelocate()}
                    className="w-full h-[40px] sm:h-[28px] px-3 sm:px-2.5 rounded-[4px] !text-[12.5px] sm:!text-[11px] font-semibold leading-none bg-purple-600 hover:bg-purple-500 text-white cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap shadow-xs"
                  >
                    <ArrowRightLeft size={13} className="shrink-0 sm:w-3 sm:h-3" />
                    <span className="truncate">
                      {isThai
                        ? trimmedTargetLoc
                          ? `ยืนยันย้าย (${selectedRelocateBatches.length} ม้วน → ${trimmedTargetLoc})`
                          : `ยืนยันย้าย Layout (${selectedRelocateBatches.length} ม้วน)`
                        : `Confirm Relocate (${selectedRelocateBatches.length})`}
                    </span>
                  </button>
                </div>
              </div>
              {!hasSelectedForRelocate && (
                <p
                  data-testid="relocate-step2-guard"
                  className="-mt-1 text-[10.5px] font-medium text-amber-700 dark:text-amber-300 flex items-center gap-1"
                >
                  <AlertTriangle size={11} className="shrink-0" />
                  <span>
                    {isThai
                      ? "กรุณาติ๊กเลือก Checkbox ของ Batch ในตารางด้านล่างอย่างน้อย 1 ม้วนก่อนระบุพิกัดย้าย"
                      : "Select at least 1 Batch checkbox in the table below before choosing a target Layout."}
                  </span>
                </p>
              )}
              {relocatePlacementValidation && !relocatePlacementValidation.valid && (
                <p className="-mt-1 text-[10px] font-bold text-red-600 dark:text-red-400 flex items-start gap-1">
                  <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                  <span>
                    {isThai
                      ? relocatePlacementValidation.reasonTh
                      : relocatePlacementValidation.reasonEn}
                  </span>
                </p>
              )}
            </form>

            {/* Selectable Stock Coils for Relocation (20 items/page, Flush Compact SAP Fiori Table) */}
            <div className="border-t border-[#d9e0e5] dark:border-[#1e3a5f]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] dark:border-[#1e3a5f] dark:bg-[#0a162b]">
                      <th className="w-9 text-center !px-2 !py-1.5 !text-[10.5px] font-bold whitespace-nowrap">
                        {isThai ? "เลือก" : "Sel"}
                      </th>
                      <th className="!px-2.5 !py-1.5 !text-[10.5px] font-bold whitespace-nowrap">
                        Batch / Barcode
                      </th>
                      <th className="!px-2.5 !py-1.5 !text-[10.5px] font-bold whitespace-nowrap">
                        {isThai ? "เกรด & ขนาด" : "Spec"}
                      </th>
                      <th className="!px-2.5 !py-1.5 !text-[10.5px] font-bold whitespace-nowrap">
                        {isThai ? "น้ำหนัก (kg)" : "Weight"}
                      </th>
                      <th className="!px-2.5 !py-1.5 !text-[10.5px] font-bold whitespace-nowrap">
                        {isThai ? "Layout ปัจจุบัน" : "Current Layout"}
                      </th>
                      <th className="!px-2.5 !py-1.5 !text-[10.5px] font-bold whitespace-nowrap">
                        {isThai ? "Layout เดิม" : "Previous Layout"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                    {pagedRelocateCoils.map((c) => {
                      const isSelected = selectedRelocateSet.has(c.batch);
                      const toggleRelocateRow = () =>
                        setSelectedRelocateBatches((prev) =>
                          prev.includes(c.batch)
                            ? prev.filter((b) => b !== c.batch)
                            : [...prev, c.batch]
                        );
                      return (
                        <tr
                          key={c.id}
                          data-testid={`relocate-table-row-${c.batch}`}
                          onClick={toggleRelocateRow}
                          className={`cursor-pointer transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544] ${
                            isSelected ? "bg-purple-50/70 dark:bg-purple-950/25" : ""
                          }`}
                        >
                          <td className="text-center !px-2 !py-1.5">
                            <input
                              type="checkbox"
                              data-testid={`relocate-table-checkbox-${c.batch}`}
                              aria-label={`${isThai ? "เลือกย้าย Batch" : "Select Batch"} ${c.batch}`}
                              checked={isSelected}
                              onClick={(e) => e.stopPropagation()}
                              onChange={toggleRelocateRow}
                              className="h-3.5 w-3.5 accent-purple-600 cursor-pointer"
                            />
                          </td>
                          <td className="!px-2.5 !py-1.5 !text-[11px] whitespace-nowrap">
                            <span className="code font-mono font-bold text-[#1d2d3e] dark:text-slate-100">
                              {c.batch}
                            </span>
                          </td>
                          <td className="!px-2.5 !py-1.5 !text-[11px] whitespace-nowrap text-[#32363a] dark:text-slate-200">
                            <span className="font-bold">{c.grade}</span> • {c.certThickness} x {c.width} mm
                          </td>
                          <td className="!px-2.5 !py-1.5 !text-[11px] font-mono font-bold tabular-nums whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                            {Number(c.weightKg).toLocaleString()} kg
                          </td>
                          <td className="!px-2.5 !py-1.5 !text-[11px] whitespace-nowrap">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] border border-[#b9d9eb] bg-[#edf7fb] text-[#075985] dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 font-mono text-[10.5px] font-bold leading-none">
                              {c.location}
                            </span>
                          </td>
                          <td className="!px-2.5 !py-1.5 !text-[11px] font-mono text-slate-400 whitespace-nowrap">
                            {c.previousLocation || "-"}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredRelocateCoils.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="text-center !py-6 !text-[11.5px] text-[#6a6d70] dark:text-slate-400"
                        >
                          {relocateQueryText ? (
                            <div className="inline-flex flex-col items-center gap-1.5">
                              <span>
                                {isThai
                                  ? `ไม่พบรายการเหล็กม้วนที่ตรงกับ "${relocateQueryText}"`
                                  : `No coils matching "${relocateQueryText}"`}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setRelocateScanInput("");
                                  setRelocatePage(1);
                                }}
                                className="h-[26px] px-2.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[11px] font-semibold text-[#087eaf] dark:text-[#38bdf8] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] cursor-pointer"
                              >
                                {isThai ? "ล้างคำค้นหาและแสดงทั้งหมด" : "Clear search"}
                              </button>
                            </div>
                          ) : isThai ? (
                            "ไม่มีรายการเหล็กม้วนสำหรับย้าย Layout"
                          ) : (
                            "No coils available to relocate."
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {filteredRelocateCoils.length > 0 && (
                <div className="px-3 py-1.5 border-t border-[#e5eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#6a6d70] dark:text-slate-400 bg-[#f7f9fb] dark:bg-[#0d1b33]">
                  <span className="tabular-nums">
                    {isThai
                      ? `แสดง ${startNum.toLocaleString()}–${endNum.toLocaleString()} จากทั้งหมด ${filteredRelocateCoils.length.toLocaleString()} รายการ${
                          relocateQueryText
                            ? ` (กรองจาก ${activeStockCoils.length.toLocaleString()})`
                            : ""
                        } (หน้า ${safeRelocatePage.toLocaleString()} / ${totalRelocatePages.toLocaleString()} • 20 รายการ/หน้า)`
                      : `Showing ${startNum.toLocaleString()}–${endNum.toLocaleString()} of ${filteredRelocateCoils.length.toLocaleString()}${
                          relocateQueryText
                            ? ` (filtered from ${activeStockCoils.length.toLocaleString()})`
                            : ""
                        } (Page ${safeRelocatePage.toLocaleString()} / ${totalRelocatePages.toLocaleString()} • 20/page)`}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeRelocatePage <= 1}
                      onClick={() => setRelocatePage(1)}
                      title={isThai ? "หน้าแรก" : "First page"}
                      className="h-[24px] px-1.5 rounded-[4px] !text-[10.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center cursor-pointer"
                    >
                      <ChevronsLeft size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={safeRelocatePage <= 1}
                      onClick={() => setRelocatePage((p) => Math.max(1, p - 1))}
                      className="h-[24px] px-2 rounded-[4px] !text-[10.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <ChevronLeft size={12} />
                      <span>{isThai ? "ก่อนหน้า" : "Prev"}</span>
                    </button>

                    {pageNumbers.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setRelocatePage(p)}
                        className={`h-[24px] min-w-[24px] px-1.5 rounded-[4px] font-mono !text-[10.5px] font-bold leading-none tabular-nums cursor-pointer ${
                          p === safeRelocatePage
                            ? "bg-[#087eaf] text-white"
                            : "border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646]"
                        }`}
                      >
                        {p}
                      </button>
                    ))}

                    <button
                      type="button"
                      disabled={safeRelocatePage >= totalRelocatePages}
                      onClick={() =>
                        setRelocatePage((p) => Math.min(totalRelocatePages, p + 1))
                      }
                      className="h-[24px] px-2 rounded-[4px] !text-[10.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>{isThai ? "ถัดไป" : "Next"}</span>
                      <ChevronRight size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={safeRelocatePage >= totalRelocatePages}
                      onClick={() => setRelocatePage(totalRelocatePages)}
                      title={isThai ? "หน้าสุดท้าย" : "Last page"}
                      className="h-[24px] px-1.5 rounded-[4px] !text-[10.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center cursor-pointer"
                    >
                      <ChevronsRight size={12} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* =====================================================================
          TAB 5: สต๊อก (COIL STOCK BALANCE & INVENTORY OVERVIEW)
         ===================================================================== */}
      {activeMode === "stock_balance" && (
        <div className="space-y-2.5">
          {/* Unified Compact SAP Fiori 4-Column KPI Strip (aligned with Transport Operations) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
            <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5">
              <div className="text-[10px] sm:text-[11px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                {isThai ? (
                  <>
                    <span className="sm:hidden">คงเหลือรวม</span>
                    <span className="hidden sm:inline">สต๊อกเหล็กม้วนคงเหลือรวม</span>
                  </>
                ) : (
                  "Total Active Coils"
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5">
                <span className="font-mono text-[15px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-white">
                  {stockBalanceActiveCoils.length.toLocaleString()}
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400">
                  {isThai ? "ม้วน" : "Coils"}
                </span>
              </div>
            </div>

            <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5">
              <div className="text-[10px] sm:text-[11px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                {isThai ? (
                  <>
                    <span className="sm:hidden">น้ำหนักรวม</span>
                    <span className="hidden sm:inline">น้ำหนักสต๊อกรวม (ตัน / kg)</span>
                  </>
                ) : (
                  "Total Stock Weight"
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5 flex-wrap">
                <span className="font-mono text-[15px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
                  {stockBalanceTotalTons.toLocaleString()}
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400">
                  TON <span className="hidden sm:inline">({stockBalanceTotalWeightKg.toLocaleString()} kg)</span>
                </span>
              </div>
            </div>

            <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5">
              <div className="text-[10px] sm:text-[11px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                {isThai ? (
                  <>
                    <span className="sm:hidden">พร้อมใช้</span>
                    <span className="hidden sm:inline">พร้อมเบิกใช้งาน (Available)</span>
                  </>
                ) : (
                  "Available Ready"
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5">
                <span className="font-mono text-[15px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#0070f2] dark:text-sky-400">
                  {stockBalanceAvailableCoils.length.toLocaleString()}
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400">
                  {isThai ? "ม้วน" : "Coils"}
                </span>
              </div>
            </div>

            <div className="px-2.5 py-1.5 sm:px-4 sm:py-2.5">
              <div className="text-[10px] sm:text-[11px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                {isThai ? (
                  <>
                    <span className="sm:hidden">รอจ่าย</span>
                    <span className="hidden sm:inline">เตรียมเบิกรอจ่าย (Staged)</span>
                  </>
                ) : (
                  "Staged for Machine"
                )}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5">
                <span className="font-mono text-[15px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#b45309] dark:text-amber-400">
                  {stockBalanceStagedCoils.length.toLocaleString()}
                </span>
                <span className="text-[10px] sm:text-[11px] font-medium text-[#556b82] dark:text-slate-400">
                  {isThai ? "ม้วน" : "Coils"}
                </span>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="filterbar !p-2 sm:!p-2.5 flex flex-wrap items-center gap-1.5">
              <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder={
                    isThai
                      ? isMobileViewport
                        ? "ค้นหา Batch, Coil, เกรด, Location..."
                        : "ค้นหาด้วย Batch, Coil No., เกรด, ขนาด, ผู้ผลิต, Location..."
                      : "Search Batch, Coil No., Grade, Location..."
                  }
                  className="field w-full !h-[30px] !min-h-[30px] !pl-8 !pr-2.5 !py-0 !rounded-[4px] !text-[11px] sm:!text-[11.5px] font-medium border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 w-full sm:contents">
                <select
                  value={stockStatusFilter}
                  onChange={(e) =>
                    setStockStatusFilter(e.target.value as typeof stockStatusFilter)
                  }
                  className="field min-w-0 w-full sm:w-auto !h-[28px] sm:!h-[30px] !min-h-[28px] sm:!min-h-[30px] !px-1.5 sm:!px-2.5 !py-0 !rounded-[4px] !text-[10.5px] sm:!text-[11.5px] font-medium border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-cyan-500 sm:max-w-[220px]"
                >
                  <option value="ACTIVE">
                    {isThai
                      ? isMobileViewport
                        ? "สต๊อกคงเหลือ"
                        : "สต๊อกคงเหลือ (ทั้งหมดยังไม่จ่ายออก)"
                      : "Active Stock (All Unissued)"}
                  </option>
                  <option value="available">
                    {isThai
                      ? isMobileViewport
                        ? "พร้อมใช้"
                        : "เฉพาะพร้อมใช้ (Available)"
                      : "Available Only"}
                  </option>
                  <option value="pending_inbound">
                    {isThai
                      ? isMobileViewport
                        ? "รอรับเข้า"
                        : "รอรับเข้า (ยังไม่สแกน Layout)"
                      : "Pending Inbound (No Layout)"}
                  </option>
                  <option value="waiting_sap">
                    {isThai
                      ? isMobileViewport
                        ? "รอ SAP"
                        : "รอข้อมูลSAP (สแกนแล้ว ยังไม่มี SAP)"
                      : "Waiting SAP Data"}
                  </option>
                  <option value="staged">
                    {isThai
                      ? isMobileViewport
                        ? "เตรียมเบิก"
                        : "เฉพาะเตรียมเบิก (Staged)"
                      : "Staged Only"}
                  </option>
                  <option value="issued">
                    {isThai
                      ? isMobileViewport
                        ? "จ่ายออกแล้ว"
                        : "จ่ายออกแล้ว (Issued)"
                      : "Issued"}
                  </option>
                  <option value="ALL">
                    {isThai
                      ? isMobileViewport
                        ? "ทั้งหมด"
                        : "ทั้งหมด (All Records)"
                      : "All Records"}
                  </option>
                </select>

                <select
                  value={stockBayFilter}
                  onChange={(e) => setStockBayFilter(e.target.value)}
                  className="field min-w-0 w-full sm:w-auto !h-[28px] sm:!h-[30px] !min-h-[28px] sm:!min-h-[30px] !px-1.5 sm:!px-2.5 !py-0 !rounded-[4px] !text-[10.5px] sm:!text-[11.5px] font-medium border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  <option value="ALL">{isThai ? "ทุก Layout Bay" : "All Layout Bays"}</option>
                  {layoutZones.map((z) => (
                    <option key={z.id} value={z.bayCode}>
                      {z.bayCode}
                    </option>
                  ))}
                </select>

                <select
                  value={stockGradeFilter}
                  onChange={(e) => setStockGradeFilter(e.target.value)}
                  className="field min-w-0 w-full sm:w-auto !h-[28px] sm:!h-[30px] !min-h-[28px] sm:!min-h-[30px] !px-1.5 sm:!px-2.5 !py-0 !rounded-[4px] !text-[10.5px] sm:!text-[11.5px] font-medium border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  <option value="ALL">{isThai ? "ทุกเกรดเหล็ก" : "All Grades"}</option>
                  {stockAvailableGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsSapModalOpen(true);
                  setTimeout(() => sapTextAreaRef.current?.focus(), 80);
                }}
                className="hidden sm:inline-flex h-[30px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-cyan-600 hover:bg-cyan-500 text-white items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
                title={
                  isThai
                    ? "อัปโหลดไฟล์สต็อก SAP (Excel/CSV/TSV) เพื่อจับคู่ Batch และเติมข้อมูลสต๊อกอัตโนมัติ"
                    : "Upload SAP Stock (Excel/CSV/TSV) to match Batch and update stock fields"
                }
              >
                <Upload size={12} />
                <span>{isThai ? "อัปโหลดสต็อก SAP" : "Upload SAP Stock"}</span>
                {coilSapMap.size > 0 && (
                  <span className="px-1.5 py-0.5 rounded-[3px] text-[9.5px] bg-white/25 text-white font-mono leading-none">
                    {coilSapMap.size.toLocaleString()}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportStockExcel}
                className="hidden sm:inline-flex h-[30px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-emerald-600 hover:bg-emerald-500 text-white items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet size={12} />
                <span>Export Excel</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th>Batch / Barcode</th>
                    <th>Coil No. / Heat</th>
                    <th>{isThai ? "เกรด" : "Grade"}</th>
                    <th>{isThai ? "หนา x กว้าง (mm)" : "Spec (mm)"}</th>
                    <th>{isThai ? "ผู้ผลิต / SLoc" : "Mill / SLoc"}</th>
                    <th>{isThai ? "Unrestricted / ชั่งจริง" : "Weight (kg)"}</th>
                    <th>{isThai ? "สภาพสินค้า / การใช้งาน" : "Condition / Usage"}</th>
                    <th>Layout</th>
                    <th>{isThai ? "สถานะ" : "Status"}</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const totalStockPages = Math.max(1, Math.ceil(filteredStockRows.length / STOCK_PAGE_SIZE));
                    const safeStockPage = Math.min(Math.max(1, stockPage), totalStockPages);
                    const startIdx = (safeStockPage - 1) * STOCK_PAGE_SIZE;
                    return filteredStockRows.slice(startIdx, startIdx + STOCK_PAGE_SIZE);
                  })().map((c) => {
                    const formattedThick = formatSapThickness(c.certThickness);
                    const formattedTarget = formatSapThickness(c.targetThickness);
                    const formattedWidth = formatSapWidth(c.width);
                    const hasThick = formattedThick !== "-";
                    const hasWidth = formattedWidth !== "-";
                    const specDisplay =
                      hasThick && hasWidth
                        ? `${formattedThick} x ${formattedWidth}`
                        : hasThick
                        ? formattedThick
                        : hasWidth
                        ? formattedWidth
                        : "-";
                    const weightNum = Number(c.weightKg) || 0;
                    const actualNum = Number(c.actualWeightKg) || 0;
                    const layoutDisplay = c.location && c.location.trim() && c.location !== "-" ? c.location : "-";
                    return (
                      <tr key={c.id}>
                        <td>
                          <span className="code font-mono font-bold">{c.batch}</span>
                          {c.materialNo && (
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">{c.materialNo}</div>
                          )}
                        </td>
                        <td className="font-mono">
                          <div>{c.coilNo || "-"}</div>
                          {c.heatNo && (
                            <div className="text-[10px] text-slate-400">Heat: {c.heatNo}</div>
                          )}
                        </td>
                        <td className="font-bold">{c.grade || "-"}</td>
                        <td className="font-mono">
                          <div>{specDisplay}</div>
                          {formattedTarget !== "-" && formattedTarget !== formattedThick && (
                            <div className="text-[10px] text-slate-400">
                              {isThai ? `เป้าหมาย ${formattedTarget}` : `Target ${formattedTarget}`}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="font-semibold">{c.manufacturer || "-"}</div>
                          {c.storageLocation && c.storageLocation !== "-" && (
                            <div className="text-[10px] font-mono text-slate-400">{c.storageLocation}</div>
                          )}
                        </td>
                        <td className="font-mono">
                          <div className="font-bold">
                            {weightNum > 0 ? `${weightNum.toLocaleString()} kg` : "0"}
                          </div>
                          {actualNum > 0 && actualNum !== weightNum && (
                            <div className="text-[10px] text-slate-400">
                              {isThai ? `ชั่งจริง ${actualNum.toLocaleString()}` : `Act ${actualNum.toLocaleString()}`}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
                            {c.conditionText || "-"}
                          </div>
                          {c.usageType && (
                            <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400 mt-0.5">
                              {c.usageType}
                            </div>
                          )}
                        </td>
                        <td>
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-bold ${
                              layoutDisplay !== "-"
                                ? "bg-sky-500/20 text-sky-400"
                                : "bg-slate-500/15 text-slate-400"
                            }`}
                          >
                            {layoutDisplay}
                          </span>
                        </td>
                        <td>
                          {(() => {
                            const displayStatus = resolveCoilStockDisplayStatus(c);
                            const badgeClass =
                              displayStatus === "available"
                                ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                                : displayStatus === "pending_inbound"
                                ? "bg-sky-500/20 text-sky-600 dark:text-sky-300"
                                : displayStatus === "waiting_sap"
                                ? "bg-orange-500/20 text-orange-600 dark:text-orange-300"
                                : displayStatus === "staged"
                                ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                                : "bg-slate-500/20 text-slate-500 dark:text-slate-400";
                            return (
                              <span
                                className={`px-2 py-0.5 rounded text-[10.5px] font-bold whitespace-nowrap ${badgeClass}`}
                              >
                                {getCoilStockDisplayStatusLabel(c, isThai)}
                              </span>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredStockRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-slate-400">
                        {isThai ? "ไม่พบรายการสต๊อกเหล็กม้วนที่ค้นหา" : "No matching coil stock records."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {filteredStockRows.length > 0 && (() => {
              const totalStockPages = Math.max(1, Math.ceil(filteredStockRows.length / STOCK_PAGE_SIZE));
              const safeStockPage = Math.min(Math.max(1, stockPage), totalStockPages);
              const startNum = (safeStockPage - 1) * STOCK_PAGE_SIZE + 1;
              const endNum = Math.min(safeStockPage * STOCK_PAGE_SIZE, filteredStockRows.length);

              const maxPageButtons = 5;
              let pageStart = Math.max(1, safeStockPage - Math.floor(maxPageButtons / 2));
              const pageEnd = Math.min(totalStockPages, pageStart + maxPageButtons - 1);
              pageStart = Math.max(1, pageEnd - maxPageButtons + 1);
              const pageNumbers: number[] = [];
              for (let p = pageStart; p <= pageEnd; p++) {
                pageNumbers.push(p);
              }

              return (
                <div className="px-3.5 py-2.5 border-t border-[#e5eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 bg-[#f9fbfc] dark:bg-[#0d1b33]">
                  <span>
                    {isThai
                      ? `แสดง ${startNum.toLocaleString()}–${endNum.toLocaleString()} จากทั้งหมด ${filteredStockRows.length.toLocaleString()} รายการ (หน้า ${safeStockPage.toLocaleString()} / ${totalStockPages.toLocaleString()} • 25 รายการ/หน้า)`
                      : `Showing ${startNum.toLocaleString()}–${endNum.toLocaleString()} of ${filteredStockRows.length.toLocaleString()} items (Page ${safeStockPage.toLocaleString()} / ${totalStockPages.toLocaleString()} • 25/page)`}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeStockPage <= 1}
                      onClick={() => setStockPage(1)}
                      title={isThai ? "หน้าแรก" : "First page"}
                      className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center cursor-pointer"
                    >
                      <ChevronsLeft size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={safeStockPage <= 1}
                      onClick={() => setStockPage((p) => Math.max(1, p - 1))}
                      className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <ChevronLeft size={13} />
                      <span>{isThai ? "ก่อนหน้า" : "Prev"}</span>
                    </button>

                    {pageNumbers.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setStockPage(p)}
                        className={`h-[26px] min-w-[26px] px-2 rounded-[4px] font-mono font-bold cursor-pointer ${
                          p === safeStockPage
                            ? "bg-cyan-600 text-white"
                            : "border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646]"
                        }`}
                      >
                        {p}
                      </button>
                    ))}

                    <button
                      type="button"
                      disabled={safeStockPage >= totalStockPages}
                      onClick={() => setStockPage((p) => Math.min(totalStockPages, p + 1))}
                      className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>{isThai ? "ถัดไป" : "Next"}</span>
                      <ChevronRight size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={safeStockPage >= totalStockPages}
                      onClick={() => setStockPage(totalStockPages)}
                      title={isThai ? "หน้าสุดท้าย" : "Last page"}
                      className="h-[26px] px-2 rounded-[4px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center cursor-pointer"
                    >
                      <ChevronsRight size={13} />
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* SAP Stock Upload & Import Modal */}
      {isSapModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          onMouseDown={() => {
            if (!isSapProcessing) setIsSapModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-5xl rounded-[8px] border bg-white dark:bg-[#111e38] border-[#d9e0e5] dark:border-[#1e3a5f] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-4 py-2.5 border-b flex items-center justify-between bg-[#f7f9fb] dark:bg-[#0d1b33] border-[#d9e0e5] dark:border-[#1e3a5f]">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-1.5 rounded-[4px] border ${
                    isSapProcessing
                      ? "bg-cyan-500/15 text-cyan-500 border-cyan-500/30"
                      : "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20"
                  }`}
                >
                  <Database size={16} className={isSapProcessing ? "animate-pulse" : ""} />
                </div>
                <div>
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 m-0 leading-tight">
                    {isThai
                      ? "นำเข้าสต๊อกเหล็กม้วนจากระบบ SAP (Upload SAP Stock)"
                      : "Import Coil Stock from SAP"}
                  </h3>
                  <p className="text-[11px] text-[#556b82] dark:text-slate-400 m-0 mt-0.5">
                    {isThai
                      ? "รองรับไฟล์ Excel (.xlsx, .xls), CSV/TSV จาก SAP หรือคลิกแล้วกด Ctrl+V เพื่อวางตารางข้อมูลทันที"
                      : "Supports Excel (.xlsx, .xls), CSV/TSV from SAP, or paste table data (Ctrl+V)"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSapProcessing}
                onClick={() => {
                  if (!isSapProcessing) setIsSapModalOpen(false);
                }}
                className={`p-1 rounded-[4px] transition-colors ${
                  isSapProcessing
                    ? "text-slate-300 dark:text-slate-700 cursor-not-allowed"
                    : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                }`}
              >
                <X size={16} />
              </button>
            </div>

            {isSapProcessing ? (
              <div className="p-8 flex flex-col items-center justify-center text-center space-y-5">
                <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                  <Loader2 size={32} className="animate-spin" />
                </div>
                <div>
                  <h4 className="text-base font-extrabold text-slate-900 dark:text-slate-100 m-0">
                    {sapProgress >= 100
                      ? isThai
                        ? "นำเข้าและอัปเดตสต๊อก SAP สำเร็จ!"
                        : "SAP Stock Import Completed!"
                      : isThai
                      ? "กำลังประมวลผลและนำเข้าสต๊อก SAP..."
                      : "Processing & Syncing SAP Stock..."}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {sapCurrentStep === 1 && (isThai ? "ขั้นตอนที่ 1/4: ตรวจสอบโครงสร้างข้อมูล SAP..." : "Step 1/4: Validating SAP structure...")}
                    {sapCurrentStep === 2 && (isThai ? "ขั้นตอนที่ 2/4: แยกคอลัมน์ Batch, Spec, น้ำหนัก, SLoc..." : "Step 2/4: Parsing Batch, Spec, Weight, SLoc...")}
                    {sapCurrentStep === 3 && (isThai ? "ขั้นตอนที่ 3/4: บันทึกข้อมูล SAP Master ลง Cloud (coil_sap_chunks)..." : "Step 3/4: Saving SAP Master chunks...")}
                    {sapCurrentStep === 4 && (isThai ? "ขั้นตอนที่ 4/4: อัปเดตสต๊อกเหล็กม้วนคงเหลือ (coil_stock)..." : "Step 4/4: Updating coil_stock records...")}
                  </p>
                </div>

                <div className="w-full max-w-md space-y-1.5">
                  <div className="flex justify-between text-xs font-mono font-bold">
                    <span className="text-cyan-500">
                      {sapProcessedCount.toLocaleString()} / {sapTotalCount.toLocaleString()} {isThai ? "รายการ" : "items"}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200">{sapProgress}%</span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-[#0c1930] overflow-hidden border border-slate-300 dark:border-[#1e3a5f]">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
                      style={{ width: `${sapProgress}%` }}
                    />
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Clock size={13} className="text-cyan-400 animate-pulse" />
                  <span>{isThai ? "กำลังบันทึกลงฐานข้อมูล dbCoil กรุณารอสักครู่..." : "Syncing to dbCoil..."}</span>
                </div>
              </div>
            ) : (
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                <input
                  ref={sapFileInputRef}
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.tab"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleSapFilesSelected(e.target.files);
                    }
                    e.target.value = "";
                  }}
                />

                {/* Upload Mode Selector: Append/Merge vs Replace */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSapUploadMode("append")}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      sapUploadMode === "append"
                        ? "bg-cyan-500/10 border-cyan-500 text-slate-900 dark:text-slate-100 ring-1 ring-cyan-500/40"
                        : "bg-slate-50 dark:bg-[#0c1930] border-slate-200 dark:border-[#1e3a5f] text-slate-600 dark:text-slate-400 hover:border-cyan-500/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        {isThai ? "เพิ่มต่อจากข้อมูลเดิม (Append / Merge)" : "Append / Merge with Existing"}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          sapUploadMode === "append"
                            ? "bg-cyan-600 text-white"
                            : "bg-slate-200 dark:bg-slate-800 text-slate-500"
                        }`}
                      >
                        {isThai ? "แนะนำสำหรับ HC + STL" : "Recommended"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0 mt-1">
                      {isThai
                        ? "อัปโหลดไฟล์ HC แล้วอัปโหลดไฟล์ STL ต่อกันได้ทันทีโดยไม่ลบของเดิม (Batch ซ้ำจะอัปเดตเป็นค่าล่าสุด)"
                        : "Upload HC then STL consecutively without wiping previous SAP records."}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSapUploadMode("replace")}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      sapUploadMode === "replace"
                        ? "bg-amber-500/10 border-amber-500 text-slate-900 dark:text-slate-100 ring-1 ring-amber-500/40"
                        : "bg-slate-50 dark:bg-[#0c1930] border-slate-200 dark:border-[#1e3a5f] text-slate-600 dark:text-slate-400 hover:border-amber-500/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        {isThai ? "เริ่มชุดใหม่แทนที่ SAP Master เดิม (Replace)" : "Replace Existing SAP Master"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 m-0 mt-1">
                      {isThai
                        ? "ล้างชุด SAP Master เดิมแล้วใช้เฉพาะไฟล์ที่เลือกในรอบนี้ (เหมาะเมื่อเริ่มอัปโหลดชุดใหม่ประจำวันพร้อมกัน)"
                        : "Replaces saved SAP Master chunks with only the files imported in this batch."}
                    </p>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <FileSpreadsheet size={15} className="text-cyan-500" />
                    <span>
                      {isThai
                        ? "เลือกได้หลายไฟล์พร้อมกันหรือเพิ่มต่อกัน (เช่น HC + STL) หรือวางตารางด้านล่าง (Ctrl+V):"
                        : "Select multiple SAP files (e.g. HC + STL) or paste tables below (Ctrl+V):"}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => sapFileInputRef.current?.click()}
                    className="h-[30px] px-3 rounded-[4px] !text-[11px] font-semibold leading-none bg-cyan-600 hover:bg-cyan-500 text-white inline-flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
                  >
                    <Upload size={13} />
                    <span>
                      {sapQueuedFiles.length > 0
                        ? isThai
                          ? "+ เพิ่มไฟล์ SAP อีก (HC / STL)"
                          : "+ Add More SAP Files"
                        : isThai
                        ? "เลือกไฟล์ SAP (เลือกได้หลายไฟล์)"
                        : "Choose SAP File(s) (.xlsx / .csv)"}
                    </span>
                  </button>
                </div>

                {/* Queued Files List (HC + STL) */}
                {sapQueuedFiles.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/30 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {isThai
                          ? `คิวไฟล์ที่พร้อมนำเข้ารวมกัน (${sapQueuedFiles.length} ไฟล์)`
                          : `Queued SAP Files (${sapQueuedFiles.length})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSapQueuedFiles([])}
                        className="text-[11px] font-semibold text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        {isThai ? "ล้างคิวไฟล์ทั้งหมด" : "Clear All Files"}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {sapQueuedFiles.map((qf) => (
                        <div
                          key={qf.id}
                          className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-white dark:bg-[#0c1930] border border-emerald-500/40 text-xs"
                        >
                          <FileSpreadsheet size={13} className="text-emerald-500 flex-shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-100 max-w-[220px] truncate" title={qf.fileName}>
                            {qf.fileName}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-cyan-600 dark:text-cyan-400">
                            {qf.items.length.toLocaleString()} {isThai ? "รายการ" : "rows"}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSapQueuedFiles((prev) => prev.filter((item) => item.id !== qf.id))
                            }
                            className="text-slate-400 hover:text-rose-500 cursor-pointer"
                            title={isThai ? "ลบไฟล์นี้ออกจากคิว" : "Remove file"}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      handleSapFilesSelected(e.dataTransfer.files);
                      return;
                    }
                    let dropped = e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("text");
                    if (!dropped && e.dataTransfer.getData("text/html")) {
                      const html = e.dataTransfer.getData("text/html");
                      const docHtml = new DOMParser().parseFromString(html, "text/html");
                      const rows = Array.from(docHtml.querySelectorAll("tr"));
                      dropped =
                        rows.length > 0
                          ? rows
                              .map((r) =>
                                Array.from(r.querySelectorAll("td, th"))
                                  .map((c) => c.textContent?.trim() || "")
                                  .join("\t")
                              )
                              .join("\n")
                          : docHtml.body.textContent || "";
                    }
                    if (dropped?.trim()) {
                      setSapRawText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${dropped}` : dropped));
                    }
                  }}
                >
                  <textarea
                    ref={sapTextAreaRef}
                    rows={7}
                    value={sapRawText}
                    onChange={(e) => setSapRawText(e.target.value)}
                    onPaste={(e) => {
                      let pasted =
                        e.clipboardData?.getData("text/plain") ||
                        e.clipboardData?.getData("text") ||
                        "";
                      if (!pasted && e.clipboardData?.getData("text/html")) {
                        const html = e.clipboardData.getData("text/html");
                        const docHtml = new DOMParser().parseFromString(html, "text/html");
                        const rows = Array.from(docHtml.querySelectorAll("tr"));
                        if (rows.length > 0) {
                          pasted = rows
                            .map((r) =>
                              Array.from(r.querySelectorAll("td, th"))
                                .map((c) => c.textContent?.trim() || "")
                                .join("\t")
                            )
                            .join("\n");
                        }
                      }
                      if (pasted?.trim()) {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const isAllSelected =
                          target.selectionStart === 0 && target.selectionEnd === sapRawText.length;
                        setSapRawText((prev) => {
                          if (!prev.trim() || isAllSelected) return pasted;
                          return `${prev.trimEnd()}\n${pasted}`;
                        });
                      }
                    }}
                    placeholder={
                      isThai
                        ? "ลากไฟล์ HC และ STL มาวางพร้อมกันหรือทีละไฟล์ที่นี่ หรือคลิกแล้วกด Ctrl+V เพื่อวางตารางจาก SAP / Excel ต่อกันได้เลย..."
                        : "Drag & drop HC + STL files together or consecutively here, or press Ctrl+V to paste tables..."
                    }
                    className="w-full p-3.5 font-mono text-xs rounded-xl bg-slate-50 dark:bg-[#0c1930] border-2 border-cyan-500/70 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
                    spellCheck={false}
                  />
                </div>

                {(sapRawText.trim() || sapQueuedFiles.length > 0) && (
                  <div className="space-y-2">
                    <div className="px-3 py-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-cyan-600 dark:text-cyan-400">
                        {isThai
                          ? `ตรวจพบข้อมูล SAP พร้อมนำเข้าทั้งหมด: ${parsedSapPreviewItems.length.toLocaleString()} รายการ${
                              sapQueuedFiles.length > 0 ? ` (${sapQueuedFiles.length} ไฟล์${parsedSapTextItems.length > 0 ? " + ตารางที่วาง" : ""})` : ""
                            }`
                          : `Detected SAP items ready to import: ${parsedSapPreviewItems.length.toLocaleString()}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSapRawText("");
                          setSapQueuedFiles([]);
                        }}
                        className="text-slate-400 hover:text-rose-400 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                      >
                        {isThai ? "ล้างทั้งหมด" : "Clear All"}
                      </button>
                    </div>

                    {parsedSapPreviewItems.length > 0 && (
                      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#1e3a5f]">
                        <table className="w-full text-[11px] whitespace-nowrap">
                          <thead>
                            <tr>
                              <th>Material No.</th>
                              <th>Batch</th>
                              <th>หนา Cert.</th>
                              <th>กว้าง</th>
                              <th>น้ำหนักต่อชิ้น</th>
                              <th>Text สภาพสินค้า</th>
                              <th>Grade</th>
                              <th>ผู้ผลิต</th>
                              <th>HEAT NO.</th>
                              <th>หมายเลขคอยล์</th>
                              <th>SLoc</th>
                              <th>Discription</th>
                              <th>หนาเป้าหมาย</th>
                              <th>นน. ชั่งจริง</th>
                              <th>Unrestricted</th>
                              <th>ประเภทการใช้งาน</th>
                            </tr>
                          </thead>
                          <tbody>
                            {parsedSapPreviewItems.slice(0, 5).map((itm, idx) => (
                              <tr key={`${itm.batch}-${idx}`}>
                                <td className="font-mono text-slate-600 dark:text-slate-300">{itm.materialNo || "-"}</td>
                                <td className="font-mono font-bold text-cyan-500 dark:text-cyan-400">{itm.batch}</td>
                                <td className="font-mono">{itm.certThickness}</td>
                                <td className="font-mono">{itm.width}</td>
                                <td className="font-mono">
                                  {itm.pieceWeightKg && itm.pieceWeightKg > 0
                                    ? itm.pieceWeightKg.toLocaleString()
                                    : "-"}
                                </td>
                                <td className="font-mono">{itm.conditionText || "-"}</td>
                                <td className="font-bold">{itm.grade}</td>
                                <td>{itm.manufacturer}</td>
                                <td className="font-mono">{itm.heatNo || "-"}</td>
                                <td className="font-mono">{itm.coilNo || "-"}</td>
                                <td className="font-mono">{itm.storageLocation || "-"}</td>
                                <td className="max-w-[200px] truncate" title={itm.description || ""}>
                                  {itm.description || "-"}
                                </td>
                                <td className="font-mono">{itm.targetThickness}</td>
                                <td className="font-mono">
                                  {itm.actualWeightKg && itm.actualWeightKg > 0
                                    ? itm.actualWeightKg.toLocaleString()
                                    : "-"}
                                </td>
                                <td className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                  {itm.weightKg > 0 ? itm.weightKg.toLocaleString() : "0"}
                                </td>
                                <td className="font-mono text-cyan-600 dark:text-cyan-400">
                                  {itm.usageType || "-"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createMissingStockOnSapImport}
                    onChange={(e) => setCreateMissingStockOnSapImport(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                  />
                  <div className="text-xs">
                    <div className="font-bold text-slate-800 dark:text-slate-100">
                      {isThai
                        ? "เพิ่มรายการเหล็กม้วนใหม่จาก SAP เข้าสต๊อกคงเหลือ (coil_stock) ทันที"
                        : "Insert new SAP coils directly into Active Stock (coil_stock)"}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isThai
                        ? "หากเปิดไว้ ระบบจะทั้งอัปเดตม้วนที่สแกนรับเข้าแล้ว และเพิ่มม้วนจาก SAP ที่ยังไม่มีในสต๊อกให้แสดงในตารางสต๊อกทันที (ไม่ทับ Location ที่พนักงานสแกนหน้างานไว้)"
                        : "Updates already-scanned coils and adds missing SAP coils to stock without overwriting shop-floor locations."}
                    </div>
                  </div>
                </label>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 m-0">
                  <Info size={13} className="text-cyan-500 flex-shrink-0" />
                  <span>
                    {isThai
                      ? "รองรับการเลือกหลายไฟล์พร้อมกัน (เช่น HC + STL) หรืออัปโหลดต่อกันทีละไฟล์ในโหมด Append/Merge โดยไม่ลบข้อมูลของไฟล์ก่อนหน้า"
                      : "Supports multi-file queue (HC + STL) or consecutive Append/Merge uploads without overwriting previous files."}
                  </span>
                </p>

                {/* Modal Footer */}
                <div className="pt-3 border-t border-slate-200 dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {coilSapMap.size > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          Swal.fire({
                            title: isThai ? "ล้างข้อมูล SAP Master เดิม?" : "Clear Cloud SAP Data?",
                            text: isThai
                              ? `ต้องการลบข้อมูล SAP Master ที่จัดเก็บไว้ (${coilSapMap.size.toLocaleString()} รายการ / ${coilSapChunkCount || Math.ceil(coilSapMap.size / COIL_SAP_CHUNK_SIZE)} chunks) ใช่หรือไม่? (ไม่ลบรายการในสต๊อกปัจจุบัน)`
                              : `Clear ${coilSapMap.size.toLocaleString()} SAP master records from Cloud?`,
                            icon: "warning",
                            showCancelButton: true,
                            confirmButtonColor: "#dc2626",
                            confirmButtonText: isThai ? "ยืนยันล้างข้อมูล SAP" : "Clear SAP",
                            cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
                          }).then(async (res) => {
                            if (res.isConfirmed) {
                              await clearCoilSapChunksFromCloud();
                              setCoilSapMap(new Map());
                              setCoilSapChunkCount(0);
                              showToast(isThai ? "ล้างข้อมูล SAP สำเร็จ" : "SAP data cleared", "success");
                            }
                          });
                        }}
                        className="h-[30px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 size={12} />
                        <span>
                          {isThai
                            ? `ล้างข้อมูล SAP เดิม (${coilSapMap.size.toLocaleString()})`
                            : `Clear SAP (${coilSapMap.size.toLocaleString()})`}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => setIsSapModalOpen(false)}
                      className="h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#152646] cursor-pointer"
                    >
                      {isThai ? "ปิด" : "Close"}
                    </button>
                    <button
                      type="button"
                      disabled={parsedSapPreviewItems.length === 0}
                      onClick={() => executeCoilSapImport(parsedSapPreviewItems, sapQueuedSourceLabel)}
                      className={`h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        parsedSapPreviewItems.length > 0
                          ? "bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-xs"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                      }`}
                    >
                      <CheckCircle2 size={13} />
                      <span>
                        {isThai
                          ? `ยืนยันนำเข้าสต๊อก SAP (${parsedSapPreviewItems.length.toLocaleString()})`
                          : `Upload & Import (${parsedSapPreviewItems.length.toLocaleString()})`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 6: 3D COIL WAREHOUSE LAYOUT (ผังคลัง 3D — Live Sync)
         ===================================================================== */}
      {activeMode === "warehouse_3d" && (
        <CoilWarehouse3DView
          activeCoils={activeStockCoils}
          coilSapMap={coilSapMap}
          isThai={isThai}
          isCloudLoading={isCloudLoading}
          baseSlotsPerRow={warehouseBaseSlotsPerRow}
          onChangeBaseSlotsPerRow={handleChangeWarehouseBaseSlots}
        />
      )}

      {/* =====================================================================
          MODAL 1: OUTBOUND PICK LIST BARCODE SCANNER (-เตรียมเบิก)
         ===================================================================== */}
      {isOutboundScannerOpen && activeOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-blue-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanLine size={18} />
                <div>
                  <h3 className="text-sm font-extrabold m-0">
                    {isThai
                      ? `สแกนบาร์โค้ดเตรียมเบิกเหล็กม้วน (Order: ${activeOrder.orderNo})`
                      : `Scan Batch to Stage (Order: ${activeOrder.orderNo})`}
                  </h3>
                  <p className="text-[11px] text-blue-100 m-0">
                    {isThai
                      ? `เครื่องจักรเป้าหมาย: ${activeOrder.machineId} • เตรียมแล้ว ${
                          activeOrder.items.filter(
                            (i) => i.status === "staged" || i.status === "issued"
                          ).length
                        }/${activeOrder.items.length} รายการ`
                      : `Target Machine: ${activeOrder.machineId}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleFinishOutboundScan(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Camera Scanner Toggle */}
              {isOutboundCameraActive && (
                <div className="rounded-xl overflow-hidden border border-blue-500/40">
                  <CameraBarcodeScanner
                    isThai={isThai}
                    barcodeOnly={true}
                    onClose={() => setIsOutboundCameraActive(false)}
                    onScan={(code) => processOutboundBarcodeScan(code)}
                  />
                </div>
              )}

              <form onSubmit={handleOutboundBarcodeScan} className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                    {isThai
                      ? "สแกนหรือกรอกรหัส Batch 10 หลัก (10-Digit Batch Code):"
                      : "Scan or enter 10-Digit Batch Code:"}
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsOutboundCameraActive((v) => !v)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Camera size={13} />
                    <span>
                      {isOutboundCameraActive
                        ? isThai
                          ? "ปิดกล้องสแกน"
                          : "Close Camera"
                        : isThai
                        ? "เปิดกล้องสแกน"
                        : "Open Camera"}
                    </span>
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    ref={outboundScannerInputRef}
                    type="text"
                    maxLength={10}
                    value={outboundBarcodeInput}
                    onChange={(e) => setOutboundBarcodeInput(e.target.value.toUpperCase())}
                    placeholder={isThai ? "เช่น 23A0967518" : "e.g. 23A0967518"}
                    className="flex-1 h-[32px] px-3 rounded-[4px] !text-[12px] font-mono font-bold border border-blue-500 bg-white dark:bg-[#0c1930] text-slate-900 dark:text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-[32px] px-3.5 rounded-[4px] bg-blue-600 hover:bg-blue-500 text-white !text-[11.5px] font-semibold leading-none cursor-pointer whitespace-nowrap"
                  >
                    {isThai ? "ยืนยันสแกน" : "Submit"}
                  </button>
                </div>
              </form>

              {/* Scan Status Feedback Banner */}
              <div
                className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  outboundScanStatus.type === "success"
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300"
                    : outboundScanStatus.type === "error"
                    ? "bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-300"
                    : outboundScanStatus.type === "warning"
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300"
                    : "bg-slate-100 dark:bg-[#0c1930] border-slate-200 dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300"
                }`}
              >
                {outboundScanStatus.type === "success" ? (
                  <CheckCircle2 size={16} className="shrink-0" />
                ) : outboundScanStatus.type === "error" ||
                  outboundScanStatus.type === "warning" ? (
                  <AlertTriangle size={16} className="shrink-0" />
                ) : (
                  <Barcode size={16} className="shrink-0" />
                )}
                <span>{outboundScanStatus.message}</span>
              </div>

              {/* Quick Checklist of Batches in Active Order */}
              <div className="border border-slate-200 dark:border-[#1e3a5f] rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 dark:bg-[#0c1930] border-b border-slate-200 dark:border-[#1e3a5f] flex items-center justify-between text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                  <span>
                    {isThai
                      ? `รายการ Batch ในใบสั่งเบิก (${activeOrder.items.length} รายการ)`
                      : `Batches in Order (${activeOrder.items.length})`}
                  </span>
                  <span className="text-emerald-500">
                    {isThai ? "เตรียมแล้ว:" : "Staged:"}{" "}
                    {
                      activeOrder.items.filter(
                        (i) => i.status === "staged" || i.status === "issued"
                      ).length
                    }{" "}
                    / {activeOrder.items.length}
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-200/70 dark:divide-[#1e3a5f]">
                  {activeOrder.items.map((itm, i) => (
                    <div
                      key={`${itm.id}-${i}`}
                      className="px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-extrabold text-blue-600 dark:text-blue-300">
                          {itm.batch && itm.batch !== "-"
                            ? itm.batch
                            : isThai
                            ? `รอสแกน (${itm.bomItem || `#${i + 1}`})`
                            : `Scan (${itm.bomItem || `#${i + 1}`})`}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate max-w-[210px]">
                          {itm.description || `${itm.grade} (${itm.thickness}x${itm.width})`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">
                          {Number(itm.weightKg || 0).toLocaleString()} {itm.unit || "KG"}
                        </span>
                        {itm.status === "staged" || itm.status === "issued" ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-500 text-[10.5px] font-extrabold">
                            {itm.status === "issued"
                              ? isThai
                                ? "จ่ายแล้ว"
                                : "Issued"
                              : isThai
                              ? "เตรียมแล้ว"
                              : "Staged"}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-500 text-[10.5px] font-bold">
                            {isThai ? "รอเตรียม" : "Pending"}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => void handleFinishOutboundScan(true)}
                  className="h-[30px] px-3.5 rounded-[4px] bg-emerald-600 hover:bg-emerald-500 text-white !text-[11.5px] font-semibold leading-none cursor-pointer"
                >
                  {isThai ? "เสร็จสิ้นการสแกน" : "Done"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: OFFICER IMPORT PICK LIST MODAL (+ เพิ่มใบสั่งเบิก)
         ===================================================================== */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-6xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-emerald-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={18} />
                <div>
                  <h3 className="text-sm font-extrabold m-0">
                    {isThai
                      ? "เพิ่มใบสั่งเบิก / อัปโหลดแผนผลิตจาก Excel และเลือก Batch จากสต๊อก"
                      : "Import Excel Production Plan & Select Stock Batches"}
                  </h3>
                  <p className="text-[11px] text-emerald-100 m-0">
                    {isThai
                      ? "วางตารางแผนผลิต 16 คอลัมน์จาก Excel — แถวที่ระบุ Batch no. จะล็อกใช้ตามแผนทันที ส่วนแถวที่ว่างจะดึง Batch จากหน้า สต๊อก ที่ตรงเงื่อนไขมาให้เลือกใช้งาน"
                      : "Paste 16-column Excel plan — plan-specified Batches are locked; blank Batches match available Stock"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleSaveImportedPickList}
              className="p-4 sm:p-5 space-y-3.5 max-h-[88vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {isThai
                      ? "1. เครื่องจักรเริ่มต้น (ใช้เฉพาะกรณีในตารางไม่มีคอลัมน์ เครื่องจักร):"
                      : "1. Fallback Machine (if table has no Machine column):"}
                  </label>
                  <select
                    value={importMachineId}
                    onChange={(e) => setImportMachineId(e.target.value)}
                    className="w-full h-[30px] px-2.5 rounded-[4px] !text-[11.5px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-slate-900 dark:text-white"
                  >
                    {coilMachines.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {isThai
                      ? "2. เลขที่ใบสั่งผลิตเริ่มต้น (เว้นว่างได้เมื่อมีคอลัมน์ ใบสั่งผลิต):"
                      : "2. Fallback Order No. (Optional if table has Order column):"}
                  </label>
                  <input
                    type="text"
                    value={importOrderNo}
                    onChange={(e) => setImportOrderNo(e.target.value.toUpperCase())}
                    placeholder={
                      isThai
                        ? "เว้นว่างได้ — ระบบดึงจากคอลัมน์ ใบสั่งผลิต อัตโนมัติ"
                        : "Auto-detected from table"
                    }
                    className="w-full h-[30px] px-2.5 rounded-[4px] !text-[11.5px] font-mono font-bold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                  {isThai
                    ? "3. วางข้อมูลตารางจาก Excel (ใบสั่งผลิต | เครื่องจักร | Material Code | Batch no. | หนา Cert. | Aiming | กว้าง | จำนวน | น้ำหนัก | ผู้ผลิต | Auto skin | Grade | Customer | น้ำหนัก | หมายเหตุ | WH):"
                    : "3. Paste Excel Production Plan Table (16 columns):"}
                </label>
                <textarea
                  rows={5}
                  value={rawTableText}
                  onChange={(e) => setRawTableText(e.target.value)}
                  placeholder={
                    isThai
                      ? "คัดลอกจาก Excel (รวมหัวตารางหรือไม่รวมก็ได้) แล้วกด Ctrl+V วางที่นี่...\nตัวอย่าง:\nใบสั่งผลิต\tเครื่องจักร\tMaterial Code\tBatch no.\tหนา Cert.\tAiming\tกว้าง\tจำนวน\tน้ำหนัก\tผู้ผลิต\tAuto skin\tGrade\tCustomer\tน้ำหนัก\tหมายเหตุ\tWH\n1020176423\tCL03\t4STLCOIL\tLEE0002176\t5\t5\t1,524\t1\t20,775\t\t\t304 NO.1\tลีแอนด์สตีล\t3,589\tสแตนเลสจ้างตัด\t"
                      : "Copy from Excel and paste (Ctrl+V) here..."
                  }
                  className="w-full p-2.5 rounded-xl text-xs font-mono border border-slate-300 dark:border-[#1e3a5f] bg-slate-50 dark:bg-[#0c1930] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {importError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-300 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle size={15} />
                  <span>{importError}</span>
                </div>
              )}

              {/* Live Preview Table + Inline Stock Batch Selector */}
              {(() => {
                const detectedMachines = Array.from(
                  new Set(parsedPreviewItems.map((i) => i.machineId || importMachineId))
                );
                const totalCoilsInPreview = parsedPreviewItems.reduce(
                  (sum, itm) => sum + (itm.coilQty && itm.coilQty > 0 ? itm.coilQty : 1),
                  0
                );
                const lockedCoilsCount = parsedPreviewItems.reduce(
                  (sum, itm) =>
                    itm.batch && itm.batch.trim() && itm.batch.trim() !== "-" ? sum + 1 : sum,
                  0
                );
                const openCoilsNeeded = Math.max(0, totalCoilsInPreview - lockedCoilsCount);
                const totalPickedFromStock = Object.values(importSelectedBatches).reduce(
                  (sum, list) => sum + (list?.length || 0),
                  0
                );

                return (
                  <div className="border border-slate-200 dark:border-[#1e3a5f] rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-100 dark:bg-[#0c1930] border-b border-slate-200 dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-800 dark:text-slate-100">
                          {isThai
                            ? `แผนผลิตที่ตรวจพบ (${parsedPreviewItems.length} ใบสั่ง · ${totalCoilsInPreview} ม้วน)`
                            : `Detected Plan (${parsedPreviewItems.length} rows · ${totalCoilsInPreview} coils)`}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10.5px] font-bold">
                          {isThai ? "เครื่อง:" : "MC:"}{" "}
                          {detectedMachines.length > 0 ? detectedMachines.join(", ") : importMachineId}
                        </span>
                        {parsedPreviewItems.length > 0 && (
                          <>
                            <span className="px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10.5px] font-bold">
                              {isThai ? `ตามแผน: ${lockedCoilsCount}` : `Plan: ${lockedCoilsCount}`}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10.5px] font-bold">
                              {isThai
                                ? `เลือกจากสต๊อก: ${totalPickedFromStock}/${openCoilsNeeded}`
                                : `Stock Picked: ${totalPickedFromStock}/${openCoilsNeeded}`}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10.5px] font-semibold">
                              {isThai
                                ? `สต๊อกพร้อมใช้: ${stockBalanceAvailableCoils.length.toLocaleString()} ม้วน`
                                : `Avail Stock: ${stockBalanceAvailableCoils.length.toLocaleString()}`}
                            </span>
                          </>
                        )}
                      </div>

                      {openCoilsNeeded > 0 && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleAutoPickImportBatches}
                            className="h-[26px] px-2.5 rounded-[4px] bg-blue-600 hover:bg-blue-500 text-white !text-[11px] font-semibold leading-none inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-xs"
                          >
                            <Sparkles size={11} />
                            <span>
                              {isThai ? "เลือก Batch อัตโนมัติ" : "Auto-Pick Batches"}
                            </span>
                          </button>
                          {totalPickedFromStock > 0 && (
                            <button
                              type="button"
                              onClick={() => setImportSelectedBatches({})}
                              className="h-[26px] px-2 rounded-[4px] border border-slate-300 dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 !text-[11px] font-semibold leading-none cursor-pointer whitespace-nowrap"
                            >
                              {isThai ? "ล้างที่เลือก" : "Clear Picks"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="max-h-[46vh] overflow-auto">
                      <table className="w-full text-[11px]">
                        <thead>
                          <tr>
                            <th>{isThai ? "ใบสั่งผลิต" : "Order"}</th>
                            <th>{isThai ? "เครื่อง" : "MC"}</th>
                            <th>Material Code</th>
                            <th className="min-w-[230px]">
                              {isThai ? "Batch no. (ตามแผน / เลือกจากสต๊อก)" : "Batch no. (Plan / Stock)"}
                            </th>
                            <th>{isThai ? "หนา / Aim" : "Thick/Aim"}</th>
                            <th>{isThai ? "กว้าง" : "Width"}</th>
                            <th>{isThai ? "จำนวน" : "Qty"}</th>
                            <th>{isThai ? "น้ำหนัก" : "Weight"}</th>
                            <th>{isThai ? "ผู้ผลิต / Skin" : "Mill/Skin"}</th>
                            <th>Grade</th>
                            <th>Customer</th>
                            <th>{isThai ? "นน.ลูกค้า" : "Cust Wt"}</th>
                            <th>{isThai ? "หมายเหตุ" : "Remark"}</th>
                            <th>WH</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parsedPreviewItems.slice(0, 100).map((itm, idx) => {
                            const hasPlanBatch = Boolean(
                              itm.batch && itm.batch.trim() && itm.batch.trim() !== "-"
                            );
                            const planBatchCode = hasPlanBatch ? itm.batch.trim().toUpperCase() : "";
                            const planStockInfo = planBatchCode
                              ? stockBalanceByBatchMap.get(planBatchCode)
                              : undefined;
                            const qty = itm.coilQty && itm.coilQty > 0 ? itm.coilQty : 1;
                            const selectedForRow = importSelectedBatches[idx] || [];
                            const candidateBucket = importRowStockCandidatesMap.get(idx);
                            const strictCount = candidateBucket?.strict.length || 0;
                            const relaxedCount = candidateBucket?.relaxed.length || 0;
                            const isExpanded = !hasPlanBatch && expandedImportMatchRowIdx === idx;
                            const isRelaxed = Boolean(importRelaxedMatchRows[idx]);
                            const activeCandidates = isRelaxed
                              ? candidateBucket?.relaxed || []
                              : candidateBucket?.strict || [];
                            const qSearch = importPickerSearch.trim().toUpperCase();
                            const filteredCandidates = qSearch
                              ? activeCandidates.filter(
                                  (c) =>
                                    c.coil.batch.toUpperCase().includes(qSearch) ||
                                    (c.coil.location || "").toUpperCase().includes(qSearch) ||
                                    (c.coil.materialNo || "").toUpperCase().includes(qSearch) ||
                                    (c.coil.coilNo || "").toUpperCase().includes(qSearch) ||
                                    (c.coil.manufacturer || "").toUpperCase().includes(qSearch) ||
                                    (c.coil.grade || "").toUpperCase().includes(qSearch)
                                )
                              : activeCandidates;

                            return (
                              <React.Fragment key={`${itm.orderNo || "ORD"}-${itm.batch || "OPEN"}-${idx}`}>
                                <tr
                                  className={
                                    isExpanded
                                      ? "bg-blue-50/70 dark:bg-blue-950/30"
                                      : selectedForRow.length >= qty && !hasPlanBatch
                                      ? "bg-emerald-500/5 dark:bg-emerald-950/15"
                                      : ""
                                  }
                                >
                                  <td className="font-mono font-bold whitespace-nowrap">
                                    {itm.orderNo || importOrderNo || "-"}
                                  </td>
                                  <td className="font-mono font-bold text-amber-500 whitespace-nowrap">
                                    {itm.machineId || importMachineId}
                                  </td>
                                  <td className="font-mono whitespace-nowrap">{itm.material}</td>
                                  <td className="font-mono">
                                    {hasPlanBatch ? (
                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-1 flex-wrap">
                                          <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                                            {planBatchCode}
                                          </span>
                                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-bold inline-flex items-center gap-0.5">
                                            <Lock size={9} />
                                            <span>{isThai ? "ตามแผน" : "Plan"}</span>
                                          </span>
                                        </div>
                                        {planStockInfo && (
                                          <div className="text-[9.5px] text-slate-500 dark:text-slate-400">
                                            Loc:{" "}
                                            <strong className="text-sky-600 dark:text-sky-400">
                                              {hasAssignedWarehouseLocation(planStockInfo.location)
                                                ? planStockInfo.location
                                                : isThai
                                                ? "ยังไม่รับเข้าคลัง"
                                                : "Unlocated"}
                                            </strong>
                                            {Number(planStockInfo.weightKg) > 0 &&
                                              ` · ${Number(planStockInfo.weightKg).toLocaleString()} kg`}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <div className="space-y-1">
                                        {selectedForRow.length > 0 && (
                                          <div className="flex flex-wrap gap-1">
                                            {selectedForRow.map((selB) => {
                                              const selRec = stockBalanceByBatchMap.get(selB);
                                              return (
                                                <span
                                                  key={selB}
                                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600/15 border border-blue-500/35 text-blue-700 dark:text-blue-300 text-[10px] font-bold"
                                                >
                                                  <span>{selB}</span>
                                                  {selRec && hasAssignedWarehouseLocation(selRec.location) && (
                                                    <span className="text-[9px] text-sky-600 dark:text-sky-400">
                                                      ({selRec.location})
                                                    </span>
                                                  )}
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleToggleImportBatchSelection(idx, selB, qty)
                                                    }
                                                    className="hover:text-red-500 cursor-pointer"
                                                    title={isThai ? "ยกเลิก Batch นี้" : "Remove"}
                                                  >
                                                    <X size={10} />
                                                  </button>
                                                </span>
                                              );
                                            })}
                                          </div>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setImportPickerSearch("");
                                            setExpandedImportMatchRowIdx(isExpanded ? null : idx);
                                          }}
                                          className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                                            selectedForRow.length >= qty
                                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                                              : strictCount > 0
                                              ? "bg-blue-600 hover:bg-blue-500 text-white border-blue-500"
                                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                                          }`}
                                        >
                                          <Database size={10} />
                                          <span>
                                            {isThai
                                              ? `เลือก Batch (${selectedForRow.length}/${qty} · พบ ${strictCount})`
                                              : `Pick (${selectedForRow.length}/${qty} · ${strictCount} found)`}
                                          </span>
                                          {isExpanded ? (
                                            <ChevronUp size={11} />
                                          ) : (
                                            <ChevronDown size={11} />
                                          )}
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                  <td className="font-mono whitespace-nowrap">
                                    {itm.certThickness || "-"}
                                    {itm.aiming ? ` / ${itm.aiming}` : ""}
                                  </td>
                                  <td className="font-mono whitespace-nowrap">{itm.width || "-"}</td>
                                  <td className="font-mono font-bold text-center">{qty}</td>
                                  <td className="font-mono font-bold text-right whitespace-nowrap">
                                    {Number(itm.requirementQty || 0).toLocaleString()}
                                  </td>
                                  <td className="font-mono whitespace-nowrap">
                                    {[itm.manufacturer, itm.autoSkin].filter(Boolean).join(" / ") || "-"}
                                  </td>
                                  <td className="font-bold whitespace-nowrap">{itm.grade || "-"}</td>
                                  <td className="max-w-[130px] truncate">{itm.customer || "-"}</td>
                                  <td className="font-mono text-right whitespace-nowrap">
                                    {itm.customerWeightKg && itm.customerWeightKg > 0
                                      ? itm.customerWeightKg.toLocaleString()
                                      : "-"}
                                  </td>
                                  <td className="max-w-[140px] truncate">{itm.remark || "-"}</td>
                                  <td className="font-mono font-bold text-center">
                                    {itm.whStatus ? (
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] ${
                                          itm.whStatus === "OK"
                                            ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                                            : "bg-slate-500/15 text-slate-400"
                                        }`}
                                      >
                                        {itm.whStatus}
                                      </span>
                                    ) : (
                                      "-"
                                    )}
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr>
                                    <td
                                      colSpan={14}
                                      className="p-2.5 bg-slate-50 dark:bg-[#09152a] border-y border-blue-500/30"
                                    >
                                      <div className="space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                                            <span className="font-extrabold text-blue-600 dark:text-blue-300">
                                              {isThai
                                                ? `สต๊อกที่ตรงเงื่อนไขสำหรับ Order ${itm.orderNo || importOrderNo || `#${idx + 1}`}:`
                                                : `Matching Stock for Order ${itm.orderNo || importOrderNo || `#${idx + 1}`}:`}
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                                              Mat: <b>{itm.material || "-"}</b>
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                                              Cert/Aim: <b>{itm.certThickness || "-"}/{itm.aiming || "-"}</b>
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                                              {isThai ? "กว้าง:" : "W:"} <b>{itm.width || "-"}</b>
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                                              {isThai ? "ผู้ผลิต:" : "Mill:"} <b>{itm.manufacturer || "-"}</b>
                                            </span>
                                            {itm.autoSkin && (
                                              <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                                                Skin: <b>{itm.autoSkin}</b>
                                              </span>
                                            )}
                                            <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                                              Grade: <b>{itm.grade || "-"}</b>
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold">
                                              {isThai
                                                ? `เลือกแล้ว ${selectedForRow.length}/${qty} ม้วน`
                                                : `Picked ${selectedForRow.length}/${qty}`}
                                            </span>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-2">
                                            <input
                                              type="text"
                                              value={importPickerSearch}
                                              onChange={(e) => setImportPickerSearch(e.target.value)}
                                              placeholder={
                                                isThai ? "ค้นหา Batch / Location..." : "Filter Batch / Loc..."
                                              }
                                              className="h-[24px] w-44 px-2 rounded border border-slate-300 dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-[10.5px] font-mono"
                                            />
                                            <label className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                                              <input
                                                type="checkbox"
                                                checked={isRelaxed}
                                                onChange={(e) =>
                                                  setImportRelaxedMatchRows((prev) => ({
                                                    ...prev,
                                                    [idx]: e.target.checked,
                                                  }))
                                                }
                                              />
                                              <span>
                                                {isThai
                                                  ? `ผ่อนเงื่อนไข (${relaxedCount})`
                                                  : `Relaxed (${relaxedCount})`}
                                              </span>
                                            </label>
                                          </div>
                                        </div>

                                        {filteredCandidates.length === 0 ? (
                                          <div className="py-4 px-3 rounded-lg border border-dashed border-slate-300 dark:border-[#1e3a5f] text-center text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                                            <div>
                                              {isThai
                                                ? "ไม่พบ Batch ในหน้า สต๊อก ที่ตรงตามเงื่อนไขทั้งหมดของใบสั่งนี้"
                                                : "No matching available Batch found in Stock for these criteria"}
                                            </div>
                                            {!isRelaxed && relaxedCount > 0 && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setImportRelaxedMatchRows((prev) => ({
                                                    ...prev,
                                                    [idx]: true,
                                                  }))
                                                }
                                                className="px-2.5 py-1 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-[10.5px] cursor-pointer"
                                              >
                                                {isThai
                                                  ? `ดูสต๊อกใกล้เคียง (ผ่อนเงื่อนไขพบ ${relaxedCount} ม้วน)`
                                                  : `Show relaxed matches (${relaxedCount})`}
                                              </button>
                                            )}
                                          </div>
                                        ) : (
                                          <div className="max-h-48 overflow-auto rounded-lg border border-slate-200 dark:border-[#1e3a5f] bg-white dark:bg-[#111e38]">
                                            <table className="w-full text-[10.5px]">
                                              <thead>
                                                <tr className="bg-slate-100/80 dark:bg-[#0d1b33]">
                                                  <th className="w-10 text-center">{isThai ? "เลือก" : "Pick"}</th>
                                                  <th>Batch no.</th>
                                                  <th>Location</th>
                                                  <th>Material No.</th>
                                                  <th>{isThai ? "หนา Cert. / เป้าหมาย" : "Cert / Target"}</th>
                                                  <th>{isThai ? "กว้าง" : "Width"}</th>
                                                  <th className="text-right">{isThai ? "น้ำหนัก (kg)" : "Weight"}</th>
                                                  <th>{isThai ? "ผู้ผลิต" : "Mill"}</th>
                                                  <th>Grade</th>
                                                  <th>{isThai ? "ความตรง / สถานะ" : "Match / Status"}</th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {filteredCandidates.slice(0, 60).map((cand) => {
                                                  const cBatch = cand.coil.batch.trim().toUpperCase();
                                                  const isPickedHere = selectedForRow.includes(cBatch);
                                                  const lockedByPlan = importPlanLockedBatchesMap.get(cBatch);
                                                  const pickedByOtherRow = importSelectedBatchOwnerMap.get(cBatch);
                                                  const reservedInOrder = reservedBatchesInStagingMap.get(cBatch);
                                                  const isTakenElsewhere = Boolean(
                                                    lockedByPlan ||
                                                      (pickedByOtherRow && pickedByOtherRow.rowIdx !== idx) ||
                                                      reservedInOrder
                                                  );

                                                  return (
                                                    <tr
                                                      key={cBatch}
                                                      onClick={() => {
                                                        if (isTakenElsewhere && !isPickedHere) return;
                                                        handleToggleImportBatchSelection(idx, cBatch, qty);
                                                      }}
                                                      className={`${
                                                        isPickedHere
                                                          ? "bg-blue-500/15 dark:bg-blue-900/35"
                                                          : isTakenElsewhere
                                                          ? "opacity-50 cursor-not-allowed"
                                                          : "hover:bg-slate-100 dark:hover:bg-[#162849] cursor-pointer"
                                                      }`}
                                                    >
                                                      <td className="text-center">
                                                        <input
                                                          type="checkbox"
                                                          checked={isPickedHere}
                                                          disabled={isTakenElsewhere && !isPickedHere}
                                                          onChange={() => {}}
                                                          className="cursor-pointer"
                                                        />
                                                      </td>
                                                      <td className="font-mono font-extrabold text-blue-600 dark:text-blue-300 whitespace-nowrap">
                                                        {cBatch}
                                                      </td>
                                                      <td className="font-mono font-bold whitespace-nowrap">
                                                        {cand.hasWarehouseLocation ? (
                                                          <span className="text-sky-600 dark:text-sky-400">
                                                            {cand.coil.location}
                                                          </span>
                                                        ) : (
                                                          <span className="text-slate-400 font-normal">
                                                            {isThai ? "ยังไม่รับเข้า" : "Unlocated"}
                                                          </span>
                                                        )}
                                                      </td>
                                                      <td className="font-mono whitespace-nowrap">
                                                        {cand.coil.materialNo || "-"}
                                                      </td>
                                                      <td className="font-mono whitespace-nowrap">
                                                        {cand.coil.certThickness || "-"}
                                                        {cand.coil.targetThickness &&
                                                        cand.coil.targetThickness !== "-"
                                                          ? ` / ${cand.coil.targetThickness}`
                                                          : ""}
                                                      </td>
                                                      <td className="font-mono whitespace-nowrap">
                                                        {cand.coil.width || "-"}
                                                      </td>
                                                      <td className="font-mono font-bold text-right whitespace-nowrap">
                                                        {Number(cand.coil.weightKg || 0).toLocaleString()}
                                                      </td>
                                                      <td className="font-mono whitespace-nowrap">
                                                        {cand.coil.manufacturer || "-"}
                                                      </td>
                                                      <td className="font-bold whitespace-nowrap">
                                                        {cand.coil.grade || "-"}
                                                      </td>
                                                      <td className="whitespace-nowrap">
                                                        <div className="flex items-center gap-1 flex-wrap">
                                                          {lockedByPlan && (
                                                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[9.5px] font-bold">
                                                              {isThai
                                                                ? `ล็อกตามแผน (${lockedByPlan.orderNo})`
                                                                : `Plan Locked (${lockedByPlan.orderNo})`}
                                                            </span>
                                                          )}
                                                          {!lockedByPlan &&
                                                            pickedByOtherRow &&
                                                            pickedByOtherRow.rowIdx !== idx && (
                                                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9.5px] font-bold">
                                                                {isThai
                                                                  ? `เลือกแล้วใน ${pickedByOtherRow.orderNo}`
                                                                  : `Picked in ${pickedByOtherRow.orderNo}`}
                                                              </span>
                                                            )}
                                                          {!lockedByPlan &&
                                                            !pickedByOtherRow &&
                                                            reservedInOrder && (
                                                              <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-600 dark:text-purple-300 text-[9.5px] font-bold">
                                                                {isThai
                                                                  ? `จองในใบสั่ง ${reservedInOrder.orderNo}`
                                                                  : `In Order ${reservedInOrder.orderNo}`}
                                                              </span>
                                                            )}
                                                          {!isTakenElsewhere && (
                                                            <>
                                                              {cand.exactMaterial && (
                                                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9.5px] font-bold">
                                                                  Mat ตรง
                                                                </span>
                                                              )}
                                                              {cand.aimDiff !== null && (
                                                                <span
                                                                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                                                    cand.exactAiming
                                                                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                                                      : "bg-sky-500/15 text-sky-600 dark:text-sky-300"
                                                                  }`}
                                                                >
                                                                  {cand.exactAiming
                                                                    ? "Aim ตรง"
                                                                    : `Aim ±${cand.aimDiff}`}
                                                                </span>
                                                              )}
                                                              {cand.autoSkinStatus === "exact" && (
                                                                <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 text-[9.5px] font-bold">
                                                                  Skin ตรง
                                                                </span>
                                                              )}
                                                            </>
                                                          )}
                                                        </div>
                                                      </td>
                                                    </tr>
                                                  );
                                                })}
                                              </tbody>
                                            </table>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                          {parsedPreviewItems.length === 0 && (
                            <tr>
                              <td colSpan={14} className="text-center py-6 text-slate-400">
                                {isThai
                                  ? "วางข้อมูลตารางแผนผลิตจาก Excel ด้านบนเพื่อดูตัวอย่างรายการและเลือก Batch จากสต๊อก"
                                  : "Paste Excel plan table above to preview items and select Stock Batches"}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {isThai ? "ยกเลิก" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="h-[30px] px-3.5 rounded-[4px] !text-[11.5px] font-semibold leading-none bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                >
                  <CheckCircle2 size={13} />
                  <span>
                    {isThai
                      ? `บันทึกแผนเตรียมเบิก (${parsedPreviewItems.length} ใบสั่ง)`
                      : `Save Plan (${parsedPreviewItems.length})`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: EMERGENCY PRE-STAGING MODAL (เบิกฉุกเฉิน TEMP ก่อนมี Order)
         ===================================================================== */}
      {isEmergencyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-amber-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap size={18} />
                <div>
                  <h3 className="text-sm font-extrabold m-0">
                    {isThai
                      ? "เบิกฉุกเฉิน (Emergency Pre-Staging / TEMP Order)"
                      : "Emergency Pre-Staging (TEMP Order)"}
                  </h3>
                  <p className="text-[11px] text-amber-100 m-0">
                    {isThai
                      ? "สแกนเตรียมเบิกเหล็กม้วนล่วงหน้าก่อนได้รับเลข Order จริง (ระบบจะจับคู่ให้อัตโนมัติเมื่อนำเข้าใบสั่งเบิกภายหลัง)"
                      : "Pre-stage coils before receiving a real SAP Order No."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEmergencyCameraActive(false);
                  setIsEmergencyModalOpen(false);
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {isThai ? "1. เลือกเครื่องจักร (Machine):" : "1. Target Machine:"}
                  </label>
                  <select
                    value={emergencyMachineId}
                    onChange={(e) => {
                      const nextM = e.target.value;
                      setEmergencyMachineId(nextM);
                      setEmergencyTempOrderNo((prev) =>
                        prev.replace(/^TEMP-[A-Z0-9]+-/, `TEMP-${nextM}-`)
                      );
                    }}
                    className="w-full h-[30px] px-2.5 rounded-[4px] !text-[11.5px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-slate-900 dark:text-white"
                  >
                    {coilMachines.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {isThai ? "2. รหัสใบเบิกชั่วคราว (TEMP Order No.):" : "2. TEMP Order No.:"}
                  </label>
                  <input
                    type="text"
                    value={emergencyTempOrderNo}
                    onChange={(e) => setEmergencyTempOrderNo(e.target.value.toUpperCase())}
                    className="w-full h-[30px] px-2.5 rounded-[4px] !text-[11.5px] font-mono font-bold border border-amber-400 dark:border-amber-700 bg-amber-50/40 dark:bg-[#0c1930] text-amber-700 dark:text-amber-300"
                  />
                </div>
              </div>

              {isEmergencyCameraActive && (
                <div className="rounded-[6px] overflow-hidden border border-amber-500/40">
                  <CameraBarcodeScanner
                    isThai={isThai}
                    barcodeOnly={true}
                    onClose={() => setIsEmergencyCameraActive(false)}
                    onScan={(code) => processEmergencyBatchCode(code)}
                  />
                </div>
              )}

              <form onSubmit={handleAddEmergencyBatch} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                    {isThai
                      ? "3. สแกนบาร์โค้ด Batch 10 หลัก ที่ต้องการเบิกฉุกเฉิน:"
                      : "3. Scan 10-Digit Batch Barcode:"}
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsEmergencyCameraActive((v) => !v)}
                    className="h-[26px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Camera size={12} />
                    <span>
                      {isEmergencyCameraActive
                        ? isThai
                          ? "ปิดกล้องสแกน"
                          : "Close Camera"
                        : isThai
                        ? "เปิดกล้องสแกน"
                        : "Open Camera"}
                    </span>
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    ref={emergencyBarcodeRef}
                    type="text"
                    maxLength={10}
                    value={emergencyBarcodeInput}
                    onChange={(e) => setEmergencyBarcodeInput(e.target.value.toUpperCase())}
                    placeholder={isThai ? "สแกนรหัส Batch 10 หลัก..." : "Scan 10-digit Batch..."}
                    className="flex-1 h-[32px] px-3 rounded-[4px] !text-[12px] font-mono font-bold border border-amber-500 bg-white dark:bg-[#0c1930] text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="h-[32px] px-3 rounded-[4px] bg-amber-600 hover:bg-amber-500 text-white !text-[11.5px] font-semibold leading-none cursor-pointer whitespace-nowrap"
                  >
                    {isThai ? "+ เพิ่ม Batch" : "+ Add Batch"}
                  </button>
                </div>
              </form>

              {/* Scanned Emergency Batches List */}
              <div className="border border-slate-200 dark:border-[#1e3a5f] rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-100 dark:bg-[#0c1930] border-b border-slate-200 dark:border-[#1e3a5f] flex items-center justify-between text-xs font-extrabold">
                  <span>
                    {isThai
                      ? `รายการ Batch ที่สแกนเบิกฉุกเฉิน (${emergencyScannedBatches.length} ม้วน)`
                      : `Scanned Emergency Batches (${emergencyScannedBatches.length})`}
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Batch</th>
                        <th>Spec / Description</th>
                        <th>Weight (KG)</th>
                        <th>Location</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {emergencyScannedBatches.map((b, idx) => (
                        <tr key={b.batch}>
                          <td className="font-mono">{idx + 1}</td>
                          <td className="font-mono font-extrabold text-amber-600 dark:text-amber-400">
                            {b.batch}
                          </td>
                          <td className="max-w-[200px] truncate">
                            {b.description || `${b.grade} (${b.thickness}x${b.width})`}
                          </td>
                          <td className="font-mono font-bold">
                            {Number(b.weightKg || 0).toLocaleString()}
                          </td>
                          <td className="font-mono">{b.sourceLocation}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setEmergencyScannedBatches((prev) =>
                                  prev.filter((x) => x.batch !== b.batch)
                                )
                              }
                              className="p-1 text-red-500 hover:bg-red-500/10 rounded cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {emergencyScannedBatches.length === 0 && (
                        <tr>
                          <td colSpan={6} className="text-center py-6 text-slate-400">
                            {isThai
                              ? "ยังไม่มีรายการที่สแกน กรุณาสแกนบาร์โค้ด Batch ด้านบน"
                              : "No batches scanned yet"}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsEmergencyCameraActive(false);
                    setIsEmergencyModalOpen(false);
                  }}
                  className="h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {isThai ? "ยกเลิก" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmEmergencyStaging}
                  disabled={emergencyScannedBatches.length === 0}
                  className={`h-[30px] px-3.5 rounded-[4px] !text-[11.5px] font-semibold leading-none flex items-center gap-1.5 whitespace-nowrap ${
                    emergencyScannedBatches.length > 0
                      ? "bg-amber-600 hover:bg-amber-500 text-white cursor-pointer shadow-xs"
                      : "bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                  }`}
                >
                  <CheckCircle2 size={13} />
                  <span>
                    {isThai
                      ? `ยืนยันสร้างใบเบิกฉุกเฉิน (${emergencyScannedBatches.length} ม้วน)`
                      : `Confirm Emergency Staging (${emergencyScannedBatches.length})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: OPERATOR RECEIVE / MACHINE ISSUE BARCODE SCANNER (จ่ายออก)
         ===================================================================== */}
      {isOperatorScannerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 bg-indigo-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanLine size={18} />
                <div>
                  <h3 className="text-sm font-extrabold m-0">
                    {isThai
                      ? `สแกนบาร์โค้ดจ่ายออกเหล็กม้วนเข้าเครื่อง [${selectedMachineId}]`
                      : `Scan Batch to Issue to Machine [${selectedMachineId}]`}
                  </h3>
                  <p className="text-[11px] text-indigo-100 m-0">
                    {isThai
                      ? "สแกนได้เฉพาะรายการที่สถานะเป็น 'เตรียมแล้ว' และมี Location ในสต๊อก"
                      : "Only staged items with a valid Stock Location can be issued"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsOperatorCameraActive(false);
                  setIsOperatorScannerOpen(false);
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {isOperatorCameraActive && (
                <div className="rounded-xl overflow-hidden border border-indigo-500/40">
                  <CameraBarcodeScanner
                    isThai={isThai}
                    barcodeOnly={true}
                    onClose={() => setIsOperatorCameraActive(false)}
                    onScan={(code) => processOperatorIssueScan(code)}
                  />
                </div>
              )}

              <form onSubmit={handleOperatorBarcodeScan} className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                    {isThai
                      ? "สแกนหรือกรอกรหัส Batch 10 หลัก เพื่อจ่ายออกและตัดสต๊อก:"
                      : "Scan or enter 10-Digit Batch Code to Issue:"}
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsOperatorCameraActive((v) => !v)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Camera size={13} />
                    <span>
                      {isOperatorCameraActive
                        ? isThai
                          ? "ปิดกล้องสแกน"
                          : "Close Camera"
                        : isThai
                        ? "เปิดกล้องสแกน"
                        : "Open Camera"}
                    </span>
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    ref={operatorScannerInputRef}
                    type="text"
                    maxLength={10}
                    value={operatorBarcodeInput}
                    onChange={(e) => setOperatorBarcodeInput(e.target.value.toUpperCase())}
                    placeholder={isThai ? "เช่น 23A0967518" : "e.g. 23A0967518"}
                    className="flex-1 h-[32px] px-3 rounded-[4px] !text-[12px] font-mono font-bold border border-indigo-500 bg-white dark:bg-[#0c1930] text-slate-900 dark:text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-[32px] px-3.5 rounded-[4px] bg-indigo-600 hover:bg-indigo-500 text-white !text-[11.5px] font-semibold leading-none cursor-pointer whitespace-nowrap"
                  >
                    {isThai ? "ยืนยันจ่ายออก" : "Issue"}
                  </button>
                </div>
              </form>

              <div
                className={`p-2.5 rounded-[6px] border text-xs font-semibold flex items-center gap-2 ${
                  operatorScanStatus.type === "success"
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300"
                    : operatorScanStatus.type === "error"
                    ? "bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-300"
                    : operatorScanStatus.type === "warning"
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300"
                    : "bg-slate-100 dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300"
                }`}
              >
                {operatorScanStatus.type === "success" ? (
                  <CheckCircle2 size={15} className="shrink-0" />
                ) : operatorScanStatus.type === "error" ||
                  operatorScanStatus.type === "warning" ? (
                  <AlertTriangle size={15} className="shrink-0" />
                ) : (
                  <Barcode size={15} className="shrink-0" />
                )}
                <span>{operatorScanStatus.message}</span>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsOperatorCameraActive(false);
                    setIsOperatorScannerOpen(false);
                  }}
                  className="h-[30px] px-3.5 rounded-[4px] bg-slate-700 hover:bg-slate-600 text-white !text-[11.5px] font-semibold leading-none cursor-pointer"
                >
                  {isThai ? "ปิดหน้าต่างสแกน" : "Close"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 5: OPERATOR WARNING MODAL (Wrong Machine / Missing Location / Not Staged)
         ===================================================================== */}
      {operatorWarningModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111e38] border-2 border-red-500 rounded-[8px] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-4 py-2.5 bg-red-600 text-white flex items-center gap-2">
              <AlertTriangle size={16} />
              <h3 className="text-[13px] font-bold m-0">{operatorWarningModal.title}</h3>
            </div>
            <div className="p-4 space-y-2.5">
              <p className="text-xs font-bold text-red-600 dark:text-red-400 m-0 leading-relaxed">
                {operatorWarningModal.message}
              </p>
              {operatorWarningModal.detail && (
                <p className="text-xs text-slate-600 dark:text-slate-300 m-0 leading-relaxed bg-slate-100 dark:bg-[#0c1930] p-2.5 rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                  {operatorWarningModal.detail}
                </p>
              )}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setOperatorWarningModal({ isOpen: false, title: "", message: "" });
                    setTimeout(() => operatorScannerInputRef.current?.focus(), 60);
                  }}
                  className="h-[30px] px-3.5 rounded-[4px] bg-red-600 hover:bg-red-500 text-white !text-[11.5px] font-semibold leading-none cursor-pointer"
                >
                  {isThai ? "รับทราบ" : "Acknowledge"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 6: DELETE PICK LIST ORDER CONFIRMATION MODAL
         ===================================================================== */}
      {deleteModalOrderNo && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[8px] shadow-2xl overflow-hidden p-4 space-y-3">
            <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <Trash2 size={17} />
              <h3 className="text-[13px] font-bold m-0">
                {isThai ? "ยืนยันการลบใบสั่งเบิก" : "Confirm Delete Pick List Order"}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 m-0 leading-relaxed">
              {isThai
                ? `คุณต้องการลบใบสั่งเบิก Order [${deleteModalOrderNo}] ออกจากระบบใช่หรือไม่? (รายการที่ยังไม่จ่ายออกจะถูกปลดล็อกกลับเป็นสถานะพร้อมใช้)`
                : `Are you sure you want to delete Order [${deleteModalOrderNo}]?`}
            </p>
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setDeleteModalOrderNo(null)}
                className="h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {isThai ? "ยกเลิก" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteOrder}
                className="h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none bg-red-600 hover:bg-red-500 text-white cursor-pointer"
              >
                {isThai ? "ยืนยันลบใบสั่งเบิก" : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: EDIT PICK LIST ORDER DETAILS (- เตรียมเบิก)
         ===================================================================== */}
      {editOrderModalNo && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditOrder}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[8px] shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[#d9e0e5] dark:border-[#1e3a5f] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                <Pencil size={15} className="text-blue-600 dark:text-blue-400" />
                <h3 className="text-[13px] font-bold m-0">
                  {isThai
                    ? `แก้ไขรายละเอียดใบสั่งผลิต — ${editOrderModalNo}`
                    : `Edit Pick List Order — ${editOrderModalNo}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditOrderModalNo(null)}
                aria-label={isThai ? "ปิดหน้าต่าง" : "Close"}
                className="w-7 h-7 rounded-[4px] flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isThai ? "เครื่องจักร" : "Machine"}
                </span>
                <select
                  value={editOrderForm.machineId}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, machineId: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                >
                  {coilMachines.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 sm:col-span-1 lg:col-span-2">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Material Code
                </span>
                <input
                  type="text"
                  value={editOrderForm.material}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, material: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isThai ? "หนา Cert." : "Cert. Thickness"}
                </span>
                <input
                  type="text"
                  value={editOrderForm.thickness}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, thickness: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Aiming
                </span>
                <input
                  type="text"
                  value={editOrderForm.aiming}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, aiming: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isThai ? "กว้าง" : "Width"}
                </span>
                <input
                  type="text"
                  value={editOrderForm.width}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, width: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isThai ? "จำนวนม้วน" : "Coil Qty"}
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={editOrderForm.plannedCoilQty}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({
                      ...prev,
                      plannedCoilQty: e.target.value,
                    }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isThai ? "น้ำหนักตามแผน (kg)" : "Planned Weight (kg)"}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={editOrderForm.plannedWeightKg}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({
                      ...prev,
                      plannedWeightKg: e.target.value,
                    }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isThai ? "ผู้ผลิต" : "Manufacturer"}
                </span>
                <input
                  type="text"
                  value={editOrderForm.manufacturer}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({
                      ...prev,
                      manufacturer: e.target.value,
                    }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Auto skin
                </span>
                <input
                  type="text"
                  value={editOrderForm.autoSkin}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, autoSkin: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Grade
                </span>
                <input
                  type="text"
                  value={editOrderForm.grade}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, grade: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Customer
                </span>
                <input
                  type="text"
                  value={editOrderForm.customer}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, customer: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1 sm:col-span-2 lg:col-span-3">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {isThai ? "หมายเหตุ" : "Remark"}
                </span>
                <input
                  type="text"
                  value={editOrderForm.remark}
                  onChange={(e) =>
                    setEditOrderForm((prev) => ({ ...prev, remark: e.target.value }))
                  }
                  className="w-full h-[32px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1a33] text-slate-800 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="px-4 py-3 border-t border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
              <div>
                {(() => {
                  const modalOrd = stagingOrders.find(
                    (o) => o.orderNo.toUpperCase() === editOrderModalNo.toUpperCase()
                  );
                  const modalKey = editOrderModalNo.toUpperCase();
                  if (!modalOrd || !isOrderOfficeConfirmed(modalOrd)) return null;
                  if (unlockedConfirmedOrdersMap[modalKey]) {
                    return (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        {isThai ? "ปลดล็อกแก้ไข Batch แล้ว" : "Batch editing unlocked"}
                      </span>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setUnlockedConfirmedOrdersMap((prev) => ({
                          ...prev,
                          [modalKey]: true,
                        }));
                        setFloorOrderLocked(modalKey, false);
                        setEditOrderModalNo(null);
                        showToast(
                          isThai
                            ? `ปลดล็อกแก้ไข Batch สำหรับ Order ${editOrderModalNo} แล้ว`
                            : `Unlocked batch editing for Order ${editOrderModalNo}`,
                          "info"
                        );
                      }}
                      className="h-[30px] px-3 rounded-[4px] !text-[11px] font-bold leading-none border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil size={11} />
                      <span>
                        {isThai ? "ปลดล็อกแก้ไข Batch" : "Unlock Batch Editing"}
                      </span>
                    </button>
                  );
                })()}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditOrderModalNo(null)}
                  className="h-[30px] px-3 rounded-[4px] !text-[11.5px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {isThai ? "ยกเลิก" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEditOrder}
                  className="h-[30px] px-3.5 rounded-[4px] !text-[11.5px] font-bold leading-none bg-blue-600 hover:bg-blue-500 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save size={12} />
                  <span>{isThai ? "บันทึกการแก้ไข" : "Save Changes"}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL: STOCK BATCH PICKER FOR SAVED PENDING ORDER ITEM (- เตรียมเบิก)
         ===================================================================== */}
      {batchPickerTarget &&
        (() => {
          const targetOrd = stagingOrders.find(
            (o) => o.orderNo.toUpperCase() === batchPickerTarget.orderNo.toUpperCase()
          );
          const targetItm = targetOrd?.items.find((i) => i.id === batchPickerTarget.itemId);
          if (!targetOrd || !targetItm) return null;

          const criteria: PlanBatchMatchCriteria = {
            material: targetItm.material,
            certThickness: targetItm.thickness,
            aiming: targetItm.aiming,
            width: targetItm.width,
            manufacturer: targetItm.manufacturer,
            autoSkin: targetItm.autoSkin,
            grade: targetItm.grade,
            plannedPerCoilWeightKg: targetItm.weightKg,
          };

          const strictList = findMatchingStockCoilsForPlanRow(
            criteria,
            stockBalanceAvailableCoils,
            { relaxed: false }
          );
          const relaxedList = findMatchingStockCoilsForPlanRow(
            criteria,
            stockBalanceAvailableCoils,
            { relaxed: true }
          );
          const baseList = batchPickerRelaxed ? relaxedList : strictList;
          const q = batchPickerSearch.trim().toUpperCase();
          const displayList = q
            ? baseList.filter(
                (c) =>
                  c.coil.batch.toUpperCase().includes(q) ||
                  (c.coil.location || "").toUpperCase().includes(q) ||
                  (c.coil.materialNo || "").toUpperCase().includes(q) ||
                  (c.coil.manufacturer || "").toUpperCase().includes(q) ||
                  (c.coil.grade || "").toUpperCase().includes(q)
              )
            : baseList;
          const currentBatch = String(targetItm.batch || "").trim().toUpperCase();

          return (
            <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="w-full max-w-4xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                <div className="px-5 py-3.5 bg-blue-600 text-white flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database size={18} />
                    <div>
                      <h3 className="text-sm font-extrabold m-0">
                        {isThai
                          ? `เลือก Batch จากหน้า สต๊อก — ใบสั่ง ${targetOrd.orderNo} (${targetOrd.machineId})`
                          : `Select Stock Batch — Order ${targetOrd.orderNo} (${targetOrd.machineId})`}
                      </h3>
                      <p className="text-[11px] text-blue-100 m-0">
                        {isThai
                          ? "กรองจาก Material Code, หนา Cert., Aiming, กว้าง, ผู้ผลิต, Auto skin และ Grade"
                          : "Filtered by Material Code, Cert Thickness, Aiming, Width, Mill, Auto skin & Grade"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBatchPickerTarget(null)}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="p-4 space-y-3 max-h-[82vh] overflow-y-auto">
                  {/* Criteria Summary Strip */}
                  <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-lg bg-slate-100 dark:bg-[#0c1930] border border-slate-200 dark:border-[#1e3a5f] text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                      Mat: <b>{targetItm.material || "-"}</b>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                      Cert: <b>{targetItm.thickness || "-"}</b>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                      Aim: <b>{targetItm.aiming || "-"}</b>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                      {isThai ? "กว้าง:" : "W:"} <b>{targetItm.width || "-"}</b>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                      {isThai ? "ผู้ผลิต:" : "Mill:"} <b>{targetItm.manufacturer || "-"}</b>
                    </span>
                    {targetItm.autoSkin && (
                      <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                        Auto skin: <b>{targetItm.autoSkin}</b>
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] font-mono">
                      Grade: <b>{targetItm.grade || "-"}</b>
                    </span>
                  </div>

                  {/* Filter Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                      <Search size={14} className="text-slate-400" />
                      <input
                        type="text"
                        value={batchPickerSearch}
                        onChange={(e) => setBatchPickerSearch(e.target.value)}
                        placeholder={
                          isThai
                            ? "ค้นหา Batch no. / Location / Material..."
                            : "Search Batch / Location / Material..."
                        }
                        className="flex-1 h-[30px] px-2.5 rounded border border-slate-300 dark:border-[#1e3a5f] bg-slate-50 dark:bg-[#0c1930] text-xs font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={batchPickerRelaxed}
                          onChange={(e) => setBatchPickerRelaxed(e.target.checked)}
                        />
                        <span>
                          {isThai
                            ? `แสดงสต๊อกใกล้เคียง (ผ่อนเงื่อนไข ${relaxedList.length} ม้วน)`
                            : `Relaxed match (${relaxedList.length})`}
                        </span>
                      </label>
                      {currentBatch && (
                        <button
                          type="button"
                          onClick={() =>
                            handleAssignStockBatchToStagingItem(
                              targetOrd.orderNo,
                              targetItm.id,
                              null
                            )
                          }
                          className="h-[28px] px-2.5 rounded border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-300 text-[11px] font-bold cursor-pointer"
                        >
                          {isThai ? "ล้าง Batch เดิม" : "Clear Batch"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Candidates Table */}
                  <div className="max-h-[48vh] overflow-auto rounded-xl border border-slate-200 dark:border-[#1e3a5f]">
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr>
                          <th>Batch no.</th>
                          <th>Location</th>
                          <th>Material No.</th>
                          <th>{isThai ? "หนา Cert. / เป้าหมาย" : "Cert / Target"}</th>
                          <th>{isThai ? "กว้าง" : "Width"}</th>
                          <th className="text-right">{isThai ? "น้ำหนัก (kg)" : "Weight"}</th>
                          <th>{isThai ? "ผู้ผลิต" : "Mill"}</th>
                          <th>Grade</th>
                          <th>{isThai ? "สถานะ" : "Status"}</th>
                          <th className="text-center">{isThai ? "ใช้งาน" : "Action"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayList.slice(0, 80).map((cand) => {
                          const cBatch = cand.coil.batch.trim().toUpperCase();
                          const isCurrent = cBatch === currentBatch;
                          const reserved = reservedBatchesInStagingMap.get(cBatch);
                          const reservedElsewhere = Boolean(
                            reserved &&
                              !(
                                reserved.orderNo.toUpperCase() === targetOrd.orderNo.toUpperCase() &&
                                reserved.itemId === targetItm.id
                              )
                          );

                          return (
                            <tr
                              key={cBatch}
                              className={
                                isCurrent
                                  ? "bg-blue-500/15 dark:bg-blue-900/30"
                                  : reservedElsewhere
                                  ? "opacity-55"
                                  : ""
                              }
                            >
                              <td className="font-mono font-extrabold text-blue-600 dark:text-blue-300 whitespace-nowrap">
                                {cBatch}
                              </td>
                              <td className="font-mono font-bold whitespace-nowrap">
                                {cand.hasWarehouseLocation ? (
                                  <span className="text-sky-600 dark:text-sky-400">
                                    {cand.coil.location}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-normal">
                                    {isThai ? "ยังไม่รับเข้า" : "Unlocated"}
                                  </span>
                                )}
                              </td>
                              <td className="font-mono whitespace-nowrap">
                                {cand.coil.materialNo || "-"}
                              </td>
                              <td className="font-mono whitespace-nowrap">
                                {cand.coil.certThickness || "-"}
                                {cand.coil.targetThickness && cand.coil.targetThickness !== "-"
                                  ? ` / ${cand.coil.targetThickness}`
                                  : ""}
                              </td>
                              <td className="font-mono whitespace-nowrap">
                                {cand.coil.width || "-"}
                              </td>
                              <td className="font-mono font-bold text-right whitespace-nowrap">
                                {Number(cand.coil.weightKg || 0).toLocaleString()}
                              </td>
                              <td className="font-mono whitespace-nowrap">
                                {cand.coil.manufacturer || "-"}
                              </td>
                              <td className="font-bold whitespace-nowrap">
                                {cand.coil.grade || "-"}
                              </td>
                              <td className="whitespace-nowrap">
                                {reservedElsewhere ? (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-600 dark:text-purple-300 text-[9.5px] font-bold">
                                    {isThai
                                      ? `ใช้ใน ${reserved!.orderNo}`
                                      : `Used in ${reserved!.orderNo}`}
                                  </span>
                                ) : cand.aimDiff !== null ? (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                      cand.exactAiming
                                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                        : "bg-sky-500/15 text-sky-600 dark:text-sky-300"
                                    }`}
                                  >
                                    {cand.exactAiming ? "Aim ตรง" : `Aim ±${cand.aimDiff}`}
                                  </span>
                                ) : (
                                  <span className="text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                                    {isThai ? "พร้อมใช้" : "Available"}
                                  </span>
                                )}
                              </td>
                              <td className="text-center">
                                <button
                                  type="button"
                                  disabled={reservedElsewhere}
                                  onClick={() =>
                                    handleAssignStockBatchToStagingItem(
                                      targetOrd.orderNo,
                                      targetItm.id,
                                      cand.coil
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded text-[10.5px] font-bold transition-colors ${
                                    isCurrent
                                      ? "bg-emerald-600 text-white cursor-pointer"
                                      : reservedElsewhere
                                      ? "bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                                      : "bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                                  }`}
                                >
                                  {isCurrent
                                    ? isThai
                                      ? "ใช้อยู่"
                                      : "Selected"
                                    : isThai
                                    ? "เลือกใช้"
                                    : "Select"}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {displayList.length === 0 && (
                          <tr>
                            <td colSpan={10} className="text-center py-6 text-slate-400">
                              {isThai
                                ? "ไม่พบ Batch ที่ตรงเงื่อนไขในสต๊อก (ลองติ๊ก 'แสดงสต๊อกใกล้เคียง' ด้านบน)"
                                : "No matching stock Batch found (try Relaxed match above)"}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Guided Relocate Destination Picker Modal with Interactive 2D Row Layout (Compact SAP Fiori Density) */}
      {isRelocatePickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-start sm:items-center justify-center p-2 sm:p-3 overflow-y-auto">
          <div className="w-full max-w-[680px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] shadow-2xl overflow-hidden my-auto max-h-[calc(100dvh-1.25rem)] flex flex-col">
            {/* Compact Fiori Modal Header */}
            <div className="px-3 py-2 bg-[#f7f9fb] dark:bg-[#0d1b33] border-b border-[#d9e0e5] dark:border-[#1e3a5f] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#1d2d3e] dark:text-white leading-tight">
                  <Building2 size={14} className="text-purple-500 shrink-0" />
                  <span className="truncate">
                    {isThai
                      ? "เลือกตำแหน่งปลายทางสำหรับย้าย Layout"
                      : "Select Target Layout Location"}
                  </span>
                </div>
                <div className="text-[10px] text-[#6a6d70] dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1 leading-tight">
                  <span className={relocatePickerGroup ? "font-bold text-purple-600 dark:text-purple-300" : ""}>
                    {isThai ? "1. อาคารปลายทาง" : "1. Building"}
                  </span>
                  <span>→</span>
                  <span className={relocatePickerDoor ? "font-bold text-purple-600 dark:text-purple-300" : ""}>
                    {isThai ? "2. ประตู" : "2. Door"}
                  </span>
                  <span>→</span>
                  <span className={relocatePickerRow ? "font-bold text-purple-600 dark:text-purple-300" : ""}>
                    {isThai ? "3. แถว" : "3. Row"}
                  </span>
                  <span>→</span>
                  <span className={relocatePickerSeq ? "font-bold text-[#107e3e] dark:text-emerald-400" : ""}>
                    {isThai ? "4. เลือกชั้น & ลำดับจากผัง 2D" : "4. Pick Level & Slot on 2D Layout"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRelocatePickerOpen(false)}
                className="w-[26px] h-[26px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] text-slate-500 hover:text-slate-800 dark:hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                title={isThai ? "ปิด" : "Close"}
              >
                <X size={13} />
              </button>
            </div>

            {/* Compact 3-Column SAP Fiori KPI Strip inside Modal */}
            <div className="grid grid-cols-3 border-b border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] divide-x divide-[#e5eaee] dark:divide-[#1e3a5f] shrink-0">
              <div className="px-2.5 py-1.5 min-w-0">
                <div className="truncate text-[10px] font-semibold text-[#556b82] dark:text-slate-400">
                  {isThai ? "ม้วนที่กำลังย้าย" : "Moving Coils"}
                </div>
                <div className="mt-0.5 flex items-baseline gap-1 min-w-0">
                  <span className="font-mono text-[12px] font-bold tabular-nums text-purple-600 dark:text-purple-400 shrink-0">
                    {selectedRelocateBatches.length} {isThai ? "ม้วน" : "coils"}
                  </span>
                  {selectedRelocateBatches.length > 0 && (
                    <span className="truncate font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                      ({selectedRelocateBatches.join(", ")})
                    </span>
                  )}
                </div>
              </div>
              <div className="px-2.5 py-1.5 min-w-0">
                <div className="truncate text-[10px] font-semibold text-[#556b82] dark:text-slate-400">
                  {isThai ? "ตำแหน่งที่กำลังเลือก" : "Current Selection"}
                </div>
                <div className="mt-0.5 truncate font-mono text-[12px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                  {relocatePickerDoor
                    ? `${relocatePickerDoor}${relocatePickerRow ? ` · R${relocatePickerRow}` : ""}${relocatePickerLevel ? ` · L${relocatePickerLevel}` : ""}`
                    : relocatePickerGroup || (isThai ? "ยังไม่เลือก" : "None")}
                </div>
              </div>
              <div className="px-2.5 py-1.5 min-w-0">
                <div className="truncate text-[10px] font-semibold text-[#556b82] dark:text-slate-400">
                  {isThai ? "พิกัดปลายทาง" : "Target Code"}
                </div>
                <div
                  className={`mt-0.5 truncate font-mono text-[12px] font-bold ${
                    relocatePickerComposedLocation
                      ? "text-[#107e3e] dark:text-emerald-400"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                >
                  {relocatePickerComposedLocation || (isThai ? "กดเลือกบนผัง 2D" : "Pick on 2D")}
                </div>
              </div>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-2.5 sm:p-3 space-y-2.5 overflow-y-auto flex-1">
              {/* STEP 1: อาคารปลายทาง */}
              <div className="space-y-1">
                <div className="text-[10.5px] font-bold text-[#32363a] dark:text-slate-100 flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-purple-600 text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>{isThai ? "เลือกอาคารปลายทาง" : "Step 1: Select Destination Building"}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1">
                  {BUILDING_GROUPS.map((grp) => {
                    const isSelected = relocatePickerGroup === grp.id;
                    const count = relocateOccupancyCounts.byGroup[grp.id] || 0;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => {
                          setRelocatePickerGroup(grp.id);
                          setRelocatePickerDoor(grp.doors.length === 1 ? grp.doors[0] : "");
                          setRelocatePickerRow(null);
                          setRelocatePickerLevel(null);
                          setRelocatePickerSeq(null);
                        }}
                        className={`px-2 py-1.5 rounded-[4px] border text-left transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-purple-600 text-white border-purple-500 shadow-xs"
                            : "bg-[#f8fafc] dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-200 border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-purple-400"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="!text-[10.5px] font-bold leading-tight truncate">
                            {isThai ? grp.labelTh : grp.labelEn}
                          </span>
                          <span
                            className={`text-[9px] font-mono font-bold px-1 py-0.5 rounded-[3px] leading-none shrink-0 ${
                              isSelected
                                ? "bg-white/20 text-white"
                                : "bg-slate-200/80 dark:bg-[#152646] text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {count}
                          </span>
                        </div>
                        <div
                          className={`text-[9.5px] leading-tight mt-0.5 truncate ${
                            isSelected ? "text-purple-100" : "text-[#6a6d70] dark:text-slate-400"
                          }`}
                        >
                          {isThai ? `ประตู ${grp.doors.join(", ")}` : `Door ${grp.doors.join(", ")}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 2: ประตู */}
              {(() => {
                const selectedGroupCfg = getBuildingGroupById(relocatePickerGroup);
                if (!selectedGroupCfg) return null;
                return (
                  <div className="pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] space-y-1">
                    <div className="text-[10.5px] font-bold text-[#32363a] dark:text-slate-100 flex items-center gap-1.5">
                      <span className="w-3.5 h-3.5 rounded-full bg-purple-600 text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span>
                        {isThai
                          ? `เลือกประตู (${selectedGroupCfg.labelTh})`
                          : `Step 2: Select Door (${selectedGroupCfg.labelEn})`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {selectedGroupCfg.doors.map((doorCode) => {
                        const isSelected = relocatePickerDoor === doorCode;
                        const count = relocateOccupancyCounts.byDoor[doorCode] || 0;
                        return (
                          <button
                            key={doorCode}
                            type="button"
                            onClick={() => {
                              setRelocatePickerDoor(doorCode);
                              setRelocatePickerRow(null);
                              setRelocatePickerLevel(null);
                              setRelocatePickerSeq(null);
                            }}
                            className={`h-[28px] px-2.5 rounded-[4px] border !text-[11px] font-semibold leading-none inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              isSelected
                                ? "bg-purple-600 text-white border-purple-500 shadow-xs"
                                : "bg-[#f8fafc] dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-200 border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-purple-400"
                            }`}
                          >
                            <MapPin size={11} className="shrink-0" />
                            <span>{isThai ? `ประตู ${doorCode}` : `Door ${doorCode}`}</span>
                            <span
                              className={`text-[9.5px] font-mono px-1 py-0.5 rounded-[3px] leading-none ${
                                isSelected
                                  ? "bg-white/20 text-white"
                                  : "bg-slate-200/80 dark:bg-[#152646] text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              {count} {isThai ? "ม้วน" : "coils"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* STEP 3: แถว */}
              {relocatePickerGroup && relocatePickerDoor && (
                <div className="pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] space-y-1">
                  <div className="text-[10.5px] font-bold text-[#32363a] dark:text-slate-100 flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded-full bg-purple-600 text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                      3
                    </span>
                    <span>
                      {isThai
                        ? `เลือกแถว (ประตู ${relocatePickerDoor}) เพื่อแสดงผัง 2D`
                        : `Step 3: Select Row (Door ${relocatePickerDoor}) to View 2D Layout`}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-1">
                    {getRowsForBuildingGroup(relocatePickerGroup).map((rowNum) => {
                      const isSelected = relocatePickerRow === rowNum;
                      const count =
                        relocateOccupancyCounts.byDoorRow[`${relocatePickerDoor}::${rowNum}`] || 0;
                      const maxRowCap = getMaxCoilsPerRow(warehouseBaseSlotsPerRow);
                      const isFull = count >= maxRowCap;
                      return (
                        <button
                          key={rowNum}
                          type="button"
                          onClick={() => {
                            setRelocatePickerRow(rowNum);
                            setRelocatePickerLevel(null);
                            setRelocatePickerSeq(null);
                          }}
                          className={`h-[32px] px-1.5 rounded-[4px] border flex flex-col items-center justify-center leading-none gap-0.5 cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-purple-600 text-white border-purple-500 shadow-xs"
                              : isFull
                              ? "bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-300 border-red-200 dark:border-red-800/60"
                              : "bg-[#f8fafc] dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-200 border-[#d9e0e5] dark:border-[#1e3a5f] hover:border-purple-400"
                          }`}
                        >
                          <span className="!text-[10.5px] font-bold">
                            {isThai ? `แถว ${rowNum}` : `Row ${rowNum}`}
                          </span>
                          <span
                            className={`text-[9px] font-mono tabular-nums ${
                              isSelected
                                ? "text-purple-100"
                                : isFull
                                ? "text-red-500"
                                : count > 0
                                ? "text-[#087eaf] dark:text-sky-400"
                                : "text-slate-400"
                            }`}
                          >
                            {count > 0 ? `${count}/${maxRowCap}` : isThai ? "ว่าง" : "Empty"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 4: INTERACTIVE 2D ROW PYRAMID LAYOUT (เลือกชั้น & ลำดับจากผัง 2D ได้เลย) */}
              {relocatePickerRowInfo && (
                <div className="pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="text-[10.5px] font-bold text-[#32363a] dark:text-slate-100 flex items-center gap-1.5">
                      <span className="w-3.5 h-3.5 rounded-full bg-[#107e3e] text-white text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                        4
                      </span>
                      <span>
                        {isThai
                          ? `ผัง 2D ประตู ${relocatePickerDoor} แถว ${relocatePickerRow} — กดเลือกตำแหน่งว่างได้ทันที`
                          : `2D Layout: Door ${relocatePickerDoor} Row ${relocatePickerRow} — Tap Open Slot`}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-semibold ${
                        relocatePickerRowInfo.totalAvailableSlots > 0
                          ? "text-[#107e3e] dark:text-emerald-400"
                          : "text-[#bb0000] dark:text-red-400"
                      }`}
                    >
                      {relocatePickerRowInfo.totalAvailableSlots > 0
                        ? isThai
                          ? `วางได้ ${relocatePickerRowInfo.totalAvailableSlots} ช่อง (${relocatePickerRowInfo.availableLevels.map((l) => `ชั้น ${l}`).join(", ")})`
                          : `${relocatePickerRowInfo.totalAvailableSlots} open (${relocatePickerRowInfo.availableLevels.map((l) => `L${l}`).join(", ")})`
                        : isThai
                        ? "แถวนี้เต็มแล้ว"
                        : "Row Full"}
                    </span>
                  </div>

                  {/* Quick Level Availability Summary Strip (click to quick-pick first open slot on level) */}
                  <div className="grid grid-cols-4 gap-1">
                    {STACK_LEVELS.map((lv) => {
                      const lvInfo = relocatePickerRowInfo.occupancy.levels[lv];
                      const openSlots = relocatePickerRowInfo.levelSlots[lv].filter(
                        (s) => s.state === "available"
                      );
                      const isDisabled = openSlots.length === 0;
                      const isLevelSelected = relocatePickerLevel === lv && !isDisabled;
                      const isRecommended =
                        relocatePickerRowInfo.occupancy.recommendedLevel === lv && !isDisabled;
                      return (
                        <button
                          key={`lv-pill-${lv}`}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => {
                            setRelocatePickerLevel(lv);
                            setRelocatePickerSeq(openSlots[0]?.seq ?? null);
                          }}
                          className={`px-2 py-1 rounded-[4px] border text-left transition-colors ${
                            isDisabled
                              ? "bg-slate-100 dark:bg-[#091224] text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-65"
                              : isLevelSelected
                              ? "bg-[#107e3e] text-white border-[#107e3e] shadow-xs cursor-pointer"
                              : "bg-[#f1f8f4] dark:bg-emerald-950/20 text-[#1d2d3e] dark:text-slate-200 border-[#a7d7bc] dark:border-emerald-800/70 hover:border-[#107e3e] cursor-pointer"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="!text-[10px] font-bold leading-none">
                              {isThai ? `ชั้น ${lv}` : `L${lv}`}
                            </span>
                            {isRecommended && (
                              <span
                                className={`text-[8px] font-bold px-1 py-0.5 rounded-[2px] leading-none ${
                                  isLevelSelected
                                    ? "bg-white/20 text-white"
                                    : "bg-emerald-500/20 text-[#107e3e] dark:text-emerald-300"
                                }`}
                              >
                                {isThai ? "แนะนำ" : "Rec"}
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[9px] font-mono leading-tight mt-0.5 tabular-nums truncate ${
                              isLevelSelected
                                ? "text-emerald-100"
                                : isDisabled
                                ? "text-slate-400"
                                : "text-[#107e3e] dark:text-emerald-400"
                            }`}
                          >
                            {isDisabled
                              ? lvInfo.isFull
                                ? isThai
                                  ? `เต็ม (${lvInfo.occupiedCount}/${lvInfo.capacity})`
                                  : `Full`
                                : isThai
                                ? "ไม่มีฐาน"
                                : "Locked"
                              : isThai
                              ? `ว่าง ${openSlots.length}/${lvInfo.capacity}`
                              : `${openSlots.length}/${lvInfo.capacity} open`}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Interactive 2D Cross-Section Pyramid Canvas */}
                  <div className="rounded-[5px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f8fafc] dark:bg-[#091529] p-2 space-y-2">
                    {/* Compact 2D Legend */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[9.5px] text-[#556b82] dark:text-slate-400 pb-1.5 border-b border-[#e5eaee] dark:border-[#1e3a5f]">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#e8f7ee] border border-[#107e3e] inline-block" />
                          <span>{isThai ? "ว่าง (กดเลือกได้)" : "Available (Tap)"}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#107e3e] border border-[#0d6933] inline-block" />
                          <span>{isThai ? "ตำแหน่งที่เลือก" : "Selected"}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-200 dark:bg-sky-900 border border-sky-500 inline-block" />
                          <span>{isThai ? "มีม้วนวางอยู่" : "Occupied"}</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-800 border border-dashed border-slate-400 inline-block" />
                          <span>{isThai ? "ยังไม่มีฐานรองรับ" : "No Base"}</span>
                        </span>
                      </div>
                      <span className="font-mono text-[9.5px] text-[#087eaf] dark:text-[#38bdf8]">
                        {isThai
                          ? `รวมวางอยู่ ${relocatePickerRowInfo.totalOccupiedSlots}/${relocatePickerRowInfo.occupancy.totalRowCapacity} ม้วน`
                          : `${relocatePickerRowInfo.totalOccupiedSlots}/${relocatePickerRowInfo.occupancy.totalRowCapacity} coils`}
                      </span>
                    </div>

                    {/* 2D Pyramid Rows (Level 4 top -> Level 1 ground) */}
                    <div className="overflow-x-auto pb-1">
                      <div className="min-w-max mx-auto space-y-1">
                        {PYRAMID_LEVELS_TOP_DOWN.map((lv) => {
                          const slots = relocatePickerRowInfo.levelSlots[lv];
                          const openCount = slots.filter((s) => s.state === "available").length;
                          const isRecLevel =
                            relocatePickerRowInfo.occupancy.recommendedLevel === lv && openCount > 0;
                          return (
                            <div key={`pyramid-lv-${lv}`} className="flex items-center gap-2">
                              {/* Level Label */}
                              <div className="w-[54px] shrink-0 text-right pr-1 leading-none">
                                <div className="text-[10px] font-bold text-[#32363a] dark:text-slate-200 flex items-center justify-end gap-0.5">
                                  {isRecLevel && (
                                    <span
                                      className="w-1.5 h-1.5 rounded-full bg-[#107e3e] shrink-0"
                                      title={isThai ? "ชั้นแนะนำ" : "Recommended"}
                                    />
                                  )}
                                  <span>{isThai ? `ชั้น ${lv}` : `L${lv}`}</span>
                                </div>
                                <div
                                  className={`text-[8.5px] font-mono mt-0.5 ${
                                    openCount > 0
                                      ? "text-[#107e3e] dark:text-emerald-400 font-bold"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {openCount > 0
                                    ? isThai
                                      ? `ว่าง ${openCount}`
                                      : `${openCount} open`
                                    : relocatePickerRowInfo.occupancy.levels[lv].isFull
                                    ? isThai
                                      ? "เต็ม"
                                      : "Full"
                                    : isThai
                                    ? "ล็อก"
                                    : "Lock"}
                                </div>
                              </div>

                              {/* Centered Pyramid Coil Circles */}
                              <div className="flex-1 flex items-center justify-center gap-1">
                                {slots.map((slot) => {
                                  const isAvailable = slot.state === "available";
                                  const isOccupied = slot.state === "occupied";
                                  const isSelected =
                                    isAvailable &&
                                    relocatePickerLevel === lv &&
                                    relocatePickerSeq === slot.seq;
                                  const shortBatch = slot.occupiedBatch
                                    ? slot.occupiedBatch.slice(-4)
                                    : "";
                                  const tooltipText = isSelected
                                    ? isThai
                                      ? `ตำแหน่งที่เลือก: ${slot.locationCode}`
                                      : `Selected: ${slot.locationCode}`
                                    : isAvailable
                                    ? isThai
                                      ? `คลิกเพื่อเลือก ${slot.locationCode} (ชั้น ${lv} ลำดับ ${slot.seq})`
                                      : `Tap to select ${slot.locationCode}`
                                    : isOccupied
                                    ? isThai
                                      ? `ไม่ว่าง (${slot.locationCode}) · Batch: ${slot.occupiedBatch || "-"}${slot.occupiedGrade ? ` · เกรด ${slot.occupiedGrade}` : ""}`
                                      : `Occupied (${slot.locationCode}) · Batch: ${slot.occupiedBatch || "-"}`
                                    : isThai
                                    ? `ยังวางไม่ได้ (${slot.locationCode}) ต้องมีม้วนรองรับที่ชั้น ${lv - 1} ลำดับ ${slot.seq} และ ${slot.seq + 1}`
                                    : `Needs base coils at L${lv - 1} #${slot.seq} & #${slot.seq + 1}`;

                                  return (
                                    <button
                                      key={`slot-${lv}-${slot.seq}`}
                                      type="button"
                                      disabled={!isAvailable}
                                      onClick={() => {
                                        if (!isAvailable) return;
                                        setRelocatePickerLevel(lv);
                                        setRelocatePickerSeq(slot.seq);
                                      }}
                                      title={tooltipText}
                                      className={`relative w-[38px] h-[38px] sm:w-[40px] sm:h-[40px] rounded-full border-2 flex flex-col items-center justify-center leading-none transition-all shrink-0 ${
                                        isSelected
                                          ? "bg-[#107e3e] border-[#0a5a2c] text-white ring-2 ring-emerald-400/70 shadow-md scale-105 cursor-pointer z-10"
                                          : isAvailable
                                          ? "bg-[#e8f7ee] dark:bg-emerald-950/45 border-[#107e3e] dark:border-emerald-500 text-[#0d6933] dark:text-emerald-300 hover:bg-[#107e3e] hover:text-white hover:scale-105 cursor-pointer"
                                          : isOccupied
                                          ? "bg-sky-100/90 dark:bg-sky-950/60 border-sky-500/75 text-[#075985] dark:text-sky-300 cursor-not-allowed"
                                          : "bg-slate-100/70 dark:bg-[#0d1b33]/70 border-dashed border-slate-300 dark:border-slate-700 text-slate-400/70 cursor-not-allowed opacity-55"
                                      }`}
                                    >
                                      {/* Inner concentric coil eye ring */}
                                      <span
                                        aria-hidden="true"
                                        className={`pointer-events-none absolute inset-[3px] rounded-full border ${
                                          isSelected
                                            ? "border-white/30"
                                            : isAvailable
                                            ? "border-emerald-500/25"
                                            : isOccupied
                                            ? "border-sky-500/30"
                                            : "border-transparent"
                                        }`}
                                      />
                                      {isSelected ? (
                                        <>
                                          <Check size={11} strokeWidth={3} className="shrink-0" />
                                          <span className="font-mono !text-[9px] font-extrabold mt-0.5">
                                            #{slot.seq}
                                          </span>
                                        </>
                                      ) : isAvailable ? (
                                        <>
                                          <span className="font-mono !text-[10px] font-extrabold">
                                            #{slot.seq}
                                          </span>
                                          <span className="!text-[8px] font-bold mt-0.5">
                                            {isThai ? "ว่าง" : "OK"}
                                          </span>
                                        </>
                                      ) : isOccupied ? (
                                        <>
                                          <span className="font-mono !text-[9px] font-bold">
                                            #{slot.seq}
                                          </span>
                                          <span className="font-mono !text-[7.5px] opacity-85 truncate max-w-[30px] mt-0.5">
                                            {shortBatch || (isThai ? "เต็ม" : "Used")}
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <Lock size={9} className="opacity-70 shrink-0" />
                                          <span className="font-mono !text-[8.5px] mt-0.5">
                                            #{slot.seq}
                                          </span>
                                        </>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}

                        {/* Warehouse Ground Base Line */}
                        <div className="flex items-center gap-2 pt-0.5">
                          <div className="w-[54px] shrink-0 text-right pr-1 text-[8.5px] font-semibold text-slate-400">
                            {isThai ? "พื้นคลัง" : "Floor"}
                          </div>
                          <div className="flex-1 h-[5px] rounded-full bg-slate-300/80 dark:bg-slate-700/80" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Compact Fiori Modal Footer */}
            <div className="px-3 py-2 bg-[#f7f9fb] dark:bg-[#0d1b33] border-t border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="text-[10.5px] flex items-center gap-1.5">
                <span className="text-[#6a6d70] dark:text-slate-400">
                  {isThai ? "พิกัดที่เลือก:" : "Selected:"}
                </span>
                {relocatePickerComposedLocation ? (
                  <span className="px-1.5 py-0.5 rounded-[3px] border border-[#a7d7bc] bg-[#f1f8f4] text-[#107e3e] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 font-mono text-[11px] font-bold leading-none">
                    {relocatePickerComposedLocation}
                  </span>
                ) : (
                  <span className="text-slate-400 font-semibold">
                    {isThai ? "กดเลือกตำแหน่งว่างบนผัง 2D" : "Tap open slot on 2D layout"}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsRelocatePickerOpen(false)}
                  className="h-[36px] sm:h-[28px] px-3 sm:px-2.5 rounded-[4px] !text-[12px] sm:!text-[11px] font-semibold leading-none border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] cursor-pointer whitespace-nowrap"
                >
                  {isThai ? "ยกเลิก" : "Cancel"}
                </button>
                <button
                  type="button"
                  disabled={!relocatePickerComposedLocation}
                  onClick={() => {
                    if (!relocatePickerComposedLocation) return;
                    setRelocateTargetLocation(relocatePickerComposedLocation);
                    setIsRelocatePickerOpen(false);
                  }}
                  className="flex-1 sm:flex-initial h-[36px] sm:h-[28px] px-3 sm:px-2.5 rounded-[4px] !text-[12px] sm:!text-[11px] font-semibold leading-none bg-[#087eaf] hover:bg-[#075985] disabled:opacity-45 disabled:cursor-not-allowed text-white cursor-pointer whitespace-nowrap inline-flex items-center justify-center"
                >
                  {isThai ? "ใช้พิกัดนี้" : "Use Location"}
                </button>
                <button
                  type="button"
                  disabled={!relocatePickerComposedLocation || selectedRelocateBatches.length === 0}
                  onClick={() => {
                    if (!relocatePickerComposedLocation) return;
                    setRelocateTargetLocation(relocatePickerComposedLocation);
                    void handleConfirmRelocate(relocatePickerComposedLocation);
                  }}
                  className="flex-1 sm:flex-initial h-[36px] sm:h-[28px] px-3 sm:px-2.5 rounded-[4px] !text-[12px] sm:!text-[11px] font-semibold leading-none bg-[#107e3e] hover:bg-[#0d6933] disabled:opacity-45 disabled:cursor-not-allowed text-white inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shadow-xs"
                >
                  <ArrowRightLeft size={12} className="shrink-0" />
                  <span>
                    {isThai ? "ยืนยันย้ายทันที" : "Confirm Now"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* General Camera Barcode Scanner Modal (Inbound / Relocate / Stock Search) */}
      {isCameraOpen && (
        <div
          className={`fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-center overflow-y-auto ${
            activeMode === "inbound" || activeMode === "relocate_layout"
              ? "items-start pt-3 sm:pt-5 px-3 sm:px-4 pb-6"
              : "items-center p-4"
          }`}
        >
          <div
            className={`w-full max-w-md ${
              activeMode === "inbound" || activeMode === "relocate_layout"
                ? "max-h-[calc(100dvh-1.5rem)] flex flex-col"
                : ""
            }`}
          >
            <CameraBarcodeScanner
              isThai={isThai}
              compactTopLayout={activeMode === "inbound" || activeMode === "relocate_layout"}
              onClose={() => setIsCameraOpen(false)}
              onScan={(decodedText) => {
                setIsCameraOpen(false);
                if (activeMode === "inbound") {
                  const rawInbound = String(decodedText || "")
                    .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
                    .toUpperCase();
                  setInboundScanInput(rawInbound.slice(0, 10));
                  handleInboundSubmit(undefined, rawInbound);
                  return;
                }
                if (activeMode === "relocate_layout" && relocateCameraTarget === "location") {
                  let locCode = String(decodedText || "")
                    .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF\r\n\t\s]+/g, "")
                    .replace(/^\][A-Z0-9]{2,3}/i, "")
                    .trim()
                    .toUpperCase();
                  if (locCode.startsWith("*") && locCode.endsWith("*") && locCode.length > 2) {
                    locCode = locCode.slice(1, -1);
                  }
                  if (!locCode) return;
                  setRelocateTargetLocation(locCode);
                  playBeep("success");
                  showToast(
                    isThai
                      ? `ตั้งค่า Layout ปลายทาง: ${locCode}`
                      : `Target Layout set: ${locCode}`,
                    "info"
                  );
                  return;
                }
                const code = cleanBarcode(decodedText).toUpperCase();
                if (!code) return;
                if (activeMode === "operator_receive") {
                  processOperatorIssueScan(code);
                } else if (activeMode === "outbound") {
                  processOutboundBarcodeScan(code);
                } else if (activeMode === "relocate_layout") {
                  setRelocateScanInput(code);
                  handleRelocateScanAdd(undefined, code);
                } else {
                  setStockSearch(code);
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
