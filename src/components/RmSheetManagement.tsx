import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";
import {
  Layers,
  ArrowDownRight,
  ArrowUpRight,
  ArrowRightLeft,
  Cpu,
  Package,
  Search,
  RotateCcw,
  Trash2,
  CheckCircle2,
  FileSpreadsheet,
  MapPin,
  Camera,
  Barcode,
  Volume2,
  VolumeX,
  ClipboardList,
  X,
  Factory,
  Database,
  Building2,
  Info,
  Clock,
  ScanLine,
  BarChart3,
  AlertTriangle,
  Plus,
  Box,
  Boxes,
  RefreshCw,
  Lock,
  Unlock,
} from "lucide-react";
import { CameraBarcodeScanner } from "./CameraBarcodeScanner";
import { RmStagingPlanTab } from "./RmStagingPlanTab";
import { RmIssueTab } from "./RmIssueTab";
import { RmSpaceManagementTab } from "./RmSpaceManagementTab";
import {
  RmWarehouse3DView,
  parseFac03StackLocation,
  getFac03GateLayoutSpec,
  isDefaultFac03SlotCode,
} from "./RmWarehouse3DView";
import { cleanBarcode } from "../utils/barcodeUtils";
import { getBaseSwalOptions, showToast } from "../utils/swalUtils";
import { useLanguage } from "../contexts/LanguageContext";
import { useAuth } from "../contexts/AuthContext";
import { formatNowTimestamp } from "../services/coilDataService";
import {
  RmModeTab,
  RmInboundCategory,
  RmInternalSubMode,
  RmStockRecord,
  RmTransactionRecord,
  RmStagingOrder,
  RmLayoutZone,
  RmSapMasterItem,
  RmSapBatchCategory,
  RmSapCategory,
  RmFac03SlotsConfig,
  RM_SAP_BATCH_CATEGORIES,
  RM_INTERNAL_MACHINES,
  RM_SAP_CHUNK_SIZE,
  subscribeToRmStock,
  subscribeToRmTransactions,
  subscribeToRmStaging,
  subscribeToRmLayouts,
  subscribeToRmMachines,
  subscribeToRmFac03SlotsConfig,
  subscribeToRmSapChunks,
  saveRmInboundToCloud,
  deleteRmStockFromCloud,
  relocateRmStockInCloud,
  blockRmStockInCloud,
  unblockRmStockInCloud,
  getRmBlockedQty,
  normalizeRmTransferDocNo,
  findDuplicateRmTransferDoc,
  saveRmSapChunksToCloud,
  clearRmSapChunksFromCloud,
  saveRmMachinesToCloud,
  saveRmFac03SlotsConfigToCloud,
  refreshRmStockAndSapFromCloud,
  refreshAllRmDataFromCloud,
  buildRmBatchLocationDocId,
  parseRmDescDimensions as parseMaterialDescriptionDimensions,
  calcRmFormulaWeightKg as calculateRmFormulaWeightKg,
  calcRmFormulaQtyFromWeightKg as calculateRmQtyFromWeightKg,
  resolveRmSapWeightKg as resolveRmRowWeightKg,
} from "../services/rmDataService";

interface RmSheetManagementProps {
  activeMode?: RmModeTab;
  onModeChange?: (mode: RmModeTab) => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
  onStockSummaryChange?: (records: RmStockRecord[]) => void;
}

const STICKY_RM_LOCATION_KEY = "tmt_wms_rm_sticky_location_v1";

// ============================================================================
// SAP Fiori Horizon / Quartz Enterprise Control Tokens (Matches SlitFilmManagement)
// ============================================================================
const FIORI_PANEL =
  "bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
const FIORI_LABEL =
  "flex items-center gap-1 text-[11px] font-semibold text-[#32363a] dark:text-slate-200 leading-tight";
const FIORI_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_SUCCESS = `${FIORI_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0d6933] hover:border-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:text-white dark:hover:bg-emerald-700 dark:hover:border-emerald-700`;
const FIORI_BTN_BUNDLE = `${FIORI_BTN_BASE} border-[#4338ca] bg-[#4338ca] text-white hover:bg-[#3730a3] hover:border-[#3730a3] dark:border-indigo-600 dark:bg-indigo-600 dark:text-white dark:hover:bg-indigo-700 dark:hover:border-indigo-700`;
const FIORI_BTN_CRITICAL = `${FIORI_BTN_BASE} border-[#b45309] bg-[#b45309] text-white hover:bg-[#92400e] hover:border-[#92400e] dark:border-amber-600 dark:bg-amber-600 dark:text-white dark:hover:bg-amber-700 dark:hover:border-amber-700`;
const FIORI_BTN_DANGER_GHOST = `${FIORI_BTN_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;
const FIORI_BTN_CRITICAL_GHOST = `${FIORI_BTN_BASE} border-[#fcd34d] bg-white text-[#b45309] hover:bg-[#fef3c7] hover:border-[#f59e0b] dark:border-amber-700/70 dark:bg-[#0d1b33] dark:text-amber-300 dark:hover:bg-amber-950/60 dark:hover:border-amber-500`;
const FIORI_BTN_ICON_BASE =
  "inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[4px] border !text-[11px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_ICON_SECONDARY = `${FIORI_BTN_ICON_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_ICON_DANGER = `${FIORI_BTN_ICON_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;
const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;
const FIORI_BTN_COMPACT_SUCCESS = `${FIORI_BTN_COMPACT_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0d6933] hover:border-[#0d6933]`;
const FIORI_BTN_COMPACT_BUNDLE = `${FIORI_BTN_COMPACT_BASE} border-[#4338ca] bg-[#4338ca] text-white hover:bg-[#3730a3] hover:border-[#3730a3]`;
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_CONTROL_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] !text-[11.5px] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";
const FIORI_SEARCH_INPUT =
  "w-full h-[30px] pl-7 pr-2.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] !text-[11.5px] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";
const FIORI_SELECT_COMPACT =
  "h-[26px] px-2 rounded-[4px] !text-[11px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#1d2d3e] dark:text-slate-100 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none cursor-pointer";

// ============================================================================
// Formula Helpers for RM Steel Sheet (shared core math imported from rmDataService):
// 1. น้ำหนัก (Weight) = จำนวน × หนา Certificated. × กว้าง × ยาว × 0.00000785
// 2. จำนวน (Quantity in Stock Table) = น้ำหนัก ÷ หนา Certificated. ÷ กว้าง ÷ ยาว ÷ 0.00000785
// 3. ความสูงของกอง (Stack Height) = จำนวน × หนา Certificated.
// ============================================================================
function resolveRmSapBatchQtyAndWeight(
  sap: Pick<RmSapMasterItem, "unrestricted" | "inboundQty" | "weightKg"> | undefined,
  certThickness: string | number | undefined,
  width: string | number | undefined,
  length: string | number | undefined
): { sapQty: number; sapWeightKg: number } {
  if (!sap) return { sapQty: 0, sapWeightKg: 0 };
  const sapUnrestrNum =
    parseFloat(String(sap.unrestricted || "").replace(/,/g, "")) || 0;
  const sapQty =
    sapUnrestrNum > 0
      ? sapUnrestrNum
      : Number(sap.inboundQty) > 0
      ? Number(sap.inboundQty)
      : 0;
  const formulaWeight = calculateRmFormulaWeightKg(
    sapQty,
    certThickness,
    width,
    length
  );
  const sapWeightKg =
    formulaWeight > 0
      ? formulaWeight
      : Number(sap.weightKg) > 0
      ? Number(Number(sap.weightKg).toFixed(3))
      : 0;
  return { sapQty, sapWeightKg };
}

// ความสูงของกอง (หน่วย: มิลลิเมตร) = จำนวน × หนา Certificated.
function calculateRmStackHeight(
  qty: number,
  certThickness: string | number | undefined
): number {
  const q = Number(qty) || 0;
  const t = parseFloat(String(certThickness ?? "0").replace(/,/g, "")) || 0;
  if (q <= 0 || t <= 0) return 0;
  return Number((q * t).toFixed(2));
}

// แสดงค่ากว้าง / ยาวแบบจำนวนเต็ม (ไม่มีเลขทศนิยม)
function formatRmWholeDimension(val: string | number | undefined | null): string {
  const raw = String(val ?? "").trim();
  if (!raw || raw === "-") return "-";
  const num = parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(num)) return raw;
  return Math.round(num).toLocaleString(undefined, { maximumFractionDigits: 0 });
}

// ============================================================================
// Helper: Normalize & Validate BAHCH HU (Handling Unit)
// BAHCH HU always starts with "10" and contains digits only (no letters), e.g. 1010144701
// ============================================================================
function normalizeRmHuCandidate(raw: string): string {
  let trimmed = String(raw ?? "")
    .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
    .replace(/^"+|"+$/g, "")
    .trim();
  if (!trimmed) return "";

  // Strip surrounding Code 39 asterisks first (e.g. *1010713564* -> 1010713564)
  if (trimmed.startsWith("*") && trimmed.endsWith("*") && trimmed.length > 2) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  // Extract leading 10-digit HU from delimited QR Code payloads, e.g.:
  // "1010713564*วัตถุดิบแผ่นSS400 25.00mmx1525x6120mm.*SPM01*4*7,320.000*17.11.2026" -> "1010713564"
  if (/[*|;,]/.test(trimmed)) {
    const firstSegment = trimmed.split(/[*|;,]/)[0].trim();
    if (/^0*10\d{6,14}$/.test(firstSegment) || /^\d{10}$/.test(firstSegment)) {
      trimmed = firstSegment;
    }
  } else {
    const leadingHuMatch = trimmed.match(/^(0*10\d{8})(?:[^\d]|$)/);
    if (leadingHuMatch && trimmed.length > leadingHuMatch[1].length) {
      trimmed = leadingHuMatch[1];
    }
  }

  trimmed = trimmed.replace(/\s+/g, "").trim();
  if (!trimmed) return "";

  // Convert Excel scientific notation (e.g. 1.010144701E+09 -> 1010144701)
  if (/^1\.0\d*e\+\d+$/i.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num) && Math.abs(num - Math.round(num)) < 1e-6) {
      return Math.round(num).toLocaleString("en-US", {
        useGrouping: false,
        maximumFractionDigits: 0,
      });
    }
  }

  // Strip trailing ".0" / ".00" from float-formatted integer cells
  const noZeroDec = trimmed.replace(/\.0+$/, "");

  // Strip SAP 20-char EXIDV leading zeros if the underlying value is 10xxxxxxxx (8-16 digits)
  if (/^0+10\d{6,14}$/.test(noZeroDec)) {
    return noZeroDec.replace(/^0+(?=10\d{6,14}$)/, "");
  }

  return noZeroDec;
}

function isValidRmBatchHu(raw: string): boolean {
  const clean = normalizeRmHuCandidate(raw);
  return /^10\d{6,14}$/.test(clean);
}

// ============================================================================
// Helper: Parse SAP Master Text / Table for RM Steel Sheet
// Supports 13-column SAP Batch Stock table (Batch, VM, AB, STL, ฝาก):
// Storage Location | Material No. | Discription | Batch | หนา Certificated. | กว้าง | ยาว | Grade | Unrestricted (จำนวน) | ผู้ผลิต | Sales Document | Item | Text สภาพสินค้า
// And Bundle (BAHCH HU / BATCH HU = 10xxxxxxxx pure digits) SAP exports
// ============================================================================
function parseRmSapMasterText(
  rawText: string,
  defaultType: "batch" | "bundle" = "batch",
  sapCategory: RmSapCategory = "Batch"
): RmSapMasterItem[] {
  if (!rawText || !rawText.trim()) return [];
  const lines = rawText
    .split(/\r?\n/)
    .filter((l) => l.replace(/\s+/g, "").length > 0);
  if (lines.length === 0) return [];

  const results: RmSapMasterItem[] = [];
  let headerMap: Record<string, number> | null = null;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx].replace(/\r$/, "");
    const cols = line.includes("\t")
      ? line.split("\t").map((c) => c.trim())
      : line
          .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
          .map((c) => c.replace(/^"|"$/g, "").trim());

    if (cols.length < 2) continue;

    const lowerLine = line.toLowerCase();
    const normLowerLine = lowerLine.replace(/[\s_.\-/]+/g, " ");
    const isHeaderRow =
      lowerLine.includes("material") ||
      lowerLine.includes("storage location") ||
      lowerLine.includes("certificated") ||
      lowerLine.includes("unrestr") ||
      lowerLine.includes("sales document") ||
      lowerLine.includes("สภาพสินค้า") ||
      normLowerLine.includes("bahch hu") ||
      normLowerLine.includes("batch hu") ||
      normLowerLine.includes("bahchhu") ||
      normLowerLine.includes("batchhu") ||
      normLowerLine.includes("handling unit") ||
      normLowerLine.includes("storage unit") ||
      normLowerLine.includes("exidv") ||
      normLowerLine.includes("lenum") ||
      (normLowerLine.includes("batch") &&
        (normLowerLine.includes("grade") ||
          lowerLine.includes("กว้าง") ||
          /\bhu\b/.test(normLowerLine) ||
          normLowerLine.includes("location") ||
          lowerLine.includes("จำนวน") ||
          lowerLine.includes("น้ำหนัก") ||
          normLowerLine.includes("qty") ||
          normLowerLine.includes("quantity") ||
          normLowerLine.includes("weight") ||
          normLowerLine.includes("desc")));

    if (isHeaderRow && !headerMap) {
      headerMap = {};
      cols.forEach((colName, idx) => {
        const c = colName.toLowerCase().trim();
        const nc = c.replace(/[\s_.\-/]+/g, " ").trim();
        if (
          nc.includes("bahch hu") ||
          nc.includes("batch hu") ||
          nc.includes("bahchhu") ||
          nc.includes("batchhu") ||
          nc.includes("handling unit") ||
          nc.includes("storage unit") ||
          nc.includes("bundle hu") ||
          nc.includes("exidv") ||
          nc.includes("venum") ||
          nc.includes("lenum") ||
          nc === "hu" ||
          nc === "su" ||
          /\bhu\b/.test(nc) ||
          c.includes("รหัส hu") ||
          c.includes("เลข hu") ||
          c.includes("หมายเลข hu") ||
          c.includes("เลขที่ hu")
        ) {
          if (headerMap!["batchHu"] === undefined) headerMap!["batchHu"] = idx;
        } else if (c.includes("storage") || c === "sloc" || c.includes("คลัง")) {
          headerMap!["storageLocation"] = idx;
        } else if (
          (c.includes("material") && !c.includes("desc")) ||
          c === "mat." ||
          c === "รหัสสินค้า"
        ) {
          if (headerMap!["materialNo"] === undefined) {
            headerMap!["materialNo"] = idx;
          } else if (headerMap!["batch"] === undefined) {
            // รองรับไฟล์ SAP (AB) ที่หัวคอลัมน์ตำแหน่ง Batch ใช้ชื่อ Material No. ซ้ำ
            headerMap!["batch"] = idx;
          }
        } else if (
          c.includes("description") ||
          c.includes("discription") ||
          c.includes("รายการ") ||
          c.includes("รายละเอียด")
        ) {
          headerMap!["description"] = idx;
        } else if (
          nc === "batch" ||
          (nc.includes("batch") && !nc.includes("hu")) ||
          c.includes("แบทช์")
        ) {
          if (headerMap!["batch"] === undefined) headerMap!["batch"] = idx;
        } else if (c.includes("หนา") || c.includes("thick") || c.includes("cert")) {
          if (headerMap!["certThickness"] === undefined) headerMap!["certThickness"] = idx;
        } else if (c.includes("กว้าง") || c.includes("width")) {
          headerMap!["width"] = idx;
        } else if (c.includes("ยาว") || c.includes("length")) {
          headerMap!["length"] = idx;
        } else if (c.includes("grade") || c.includes("เกรด")) {
          headerMap!["grade"] = idx;
        } else if (c.includes("unrestr")) {
          headerMap!["unrestricted"] = idx;
        } else if (c.includes("น้ำหนัก") || c.includes("weight")) {
          headerMap!["weightKg"] = idx;
        } else if (
          c === "quantity" ||
          nc === "quantity" ||
          c.includes("quantity") ||
          c.includes("จำนวน") ||
          c.includes("qty") ||
          c.includes("แผ่น")
        ) {
          if (
            headerMap!["inboundQty"] === undefined ||
            c === "quantity" ||
            nc === "quantity"
          ) {
            headerMap!["inboundQty"] = idx;
          }
        } else if (
          c.includes("ผู้ผลิต") ||
          c.includes("manufacturer") ||
          c.includes("maker") ||
          c.includes("vendor")
        ) {
          headerMap!["manufacturer"] = idx;
        } else if (c.includes("sales document") || c.includes("sales doc") || c === "so") {
          headerMap!["salesDocument"] = idx;
        } else if (c === "item" || c.includes("sales item")) {
          headerMap!["salesItem"] = idx;
        } else if (c.includes("สภาพสินค้า") || c.includes("text")) {
          headerMap!["conditionText"] = idx;
        } else if (c === "location" || c.includes("สถานที่")) {
          if (headerMap!["storageLocation"] === undefined) headerMap!["storageLocation"] = idx;
        }
      });
      continue;
    }

    if (headerMap && Object.keys(headerMap).length >= 2) {
      const getCol = (key: string) =>
        headerMap![key] !== undefined && cols[headerMap![key]] !== undefined
          ? cols[headerMap![key]].trim()
          : "";

      const rawMappedHu = normalizeRmHuCandidate(getCol("batchHu"));
      const isBundleRow =
        defaultType === "bundle" ||
        sapCategory === "Bundle" ||
        isValidRmBatchHu(rawMappedHu) ||
        headerMap["batchHu"] !== undefined;
      const materialNoVal = getCol("materialNo").toUpperCase();
      const batchVal =
        getCol("batch").toUpperCase() ||
        (!isBundleRow && materialNoVal && materialNoVal !== "-" ? materialNoVal : "");

      // Resolve BAHCH HU: strictly pure numeric 10xxxxxxxx (no letters), never duplicate Batch
      let batchHuVal = isValidRmBatchHu(rawMappedHu) ? rawMappedHu : "";
      if (isBundleRow && !batchHuVal) {
        // Pass 1: check unmapped columns first for a valid 10xxxxxxxx Handling Unit
        const mappedIndices = new Set<number>(Object.values(headerMap));
        for (let i = 0; i < cols.length; i++) {
          if (mappedIndices.has(i)) continue;
          const candidate = normalizeRmHuCandidate(cols[i]);
          if (isValidRmBatchHu(candidate) && candidate !== batchVal) {
            batchHuVal = candidate;
            break;
          }
        }
        // Pass 2: check any non-Batch, non-MaterialNo column (in case HU column had a generic header)
        if (!batchHuVal) {
          const batchIdx = headerMap["batch"];
          const matIdx = headerMap["materialNo"];
          for (let i = 0; i < cols.length; i++) {
            if (i === batchIdx || i === matIdx) continue;
            const candidate = normalizeRmHuCandidate(cols[i]);
            if (isValidRmBatchHu(candidate) && candidate !== batchVal) {
              batchHuVal = candidate;
              break;
            }
          }
        }
      }

      if (!batchVal && !batchHuVal) continue;

      const rawUnrestr = getCol("unrestricted");
      const rawWeightCol = getCol("weightKg");
      // For Bundle uploads, fallback to Excel Column I (index 8) when Quantity header is absent/renamed
      const mappedColIndices = new Set<number>(Object.values(headerMap));
      const fallbackBundleColIQty =
        isBundleRow &&
        headerMap["inboundQty"] === undefined &&
        cols.length >= 9 &&
        !mappedColIndices.has(8)
          ? (cols[8] || "").trim()
          : "";
      const rawQty = getCol("inboundQty") || fallbackBundleColIQty;

      const certThicknessVal = getCol("certThickness") || "-";
      const widthVal = getCol("width") || "-";
      const lengthVal = getCol("length") || "-";

      // Resolve จำนวน (SAP) และคำนวณ น้ำหนัก (SAP) อัตโนมัติ = จำนวน × หนา Certificated. × กว้าง × ยาว × 0.00000785
      const parsedUnrestrNum = parseFloat(rawUnrestr.replace(/,/g, "")) || 0;
      const explicitWeightNum = parseFloat(rawWeightCol.replace(/,/g, "")) || 0;
      const explicitQtyNum = parseFloat(rawQty.replace(/,/g, "")) || 0;
      const hasExplicitQtyCol =
        headerMap["inboundQty"] !== undefined || fallbackBundleColIQty !== "";
      const hasUnrestrCol = headerMap["unrestricted"] !== undefined;
      const descVal = getCol("description") || "-";
      const bundleDims = isBundleRow
        ? parseMaterialDescriptionDimensions(descVal)
        : { thickness: "-", width: "-", length: "-" };
      const hasDimVal = (v: string) => Boolean(v && v.trim() && v.trim() !== "-");
      const effBundleT = hasDimVal(certThicknessVal) ? certThicknessVal : bundleDims.thickness;
      const effBundleW = hasDimVal(widthVal) ? widthVal : bundleDims.width;
      const effBundleL = hasDimVal(lengthVal) ? lengthVal : bundleDims.length;

      const parsedQty = !isBundleRow
        ? explicitQtyNum > 0
          ? explicitQtyNum
          : parsedUnrestrNum
        : explicitQtyNum > 0
        ? explicitQtyNum
        : hasExplicitQtyCol
        ? 0
        : hasUnrestrCol
        ? parsedUnrestrNum
        : 1;
      const batchFormulaWeight = !isBundleRow
        ? calculateRmFormulaWeightKg(parsedQty, certThicknessVal, widthVal, lengthVal)
        : 0;
      const bundleFormulaWeight = isBundleRow
        ? calculateRmFormulaWeightKg(parsedQty, effBundleT, effBundleW, effBundleL)
        : 0;
      const parsedWeight = isBundleRow
        ? explicitWeightNum > 0
          ? explicitWeightNum
          : bundleFormulaWeight > 0
          ? bundleFormulaWeight
          : 0
        : batchFormulaWeight > 0
        ? batchFormulaWeight
        : explicitWeightNum > 0
        ? explicitWeightNum
        : 0;

      // Fallback positional reading for columns 9, 10, 11, 12 if standard 13-col Batch table
      const manufacturerVal =
        headerMap["manufacturer"] !== undefined
          ? getCol("manufacturer")
          : !isBundleRow && cols.length >= 10
          ? (cols[9] || "").trim()
          : "";
      const salesDocVal =
        headerMap["salesDocument"] !== undefined
          ? getCol("salesDocument")
          : !isBundleRow && cols.length >= 11
          ? (cols[10] || "").trim()
          : "";
      const salesItemVal =
        headerMap["salesItem"] !== undefined
          ? getCol("salesItem")
          : !isBundleRow && cols.length >= 12
          ? (cols[11] || "").trim()
          : "0";
      const conditionTextVal =
        headerMap["conditionText"] !== undefined
          ? getCol("conditionText")
          : !isBundleRow && cols.length >= 13
          ? (cols[12] || "").trim()
          : "";

      results.push({
        sapType: isBundleRow ? "bundle" : "batch",
        sapCategory: isBundleRow ? "Bundle" : sapCategory,
        storageLocation: getCol("storageLocation") || "2A06",
        materialNo: getCol("materialNo") || "-",
        description: descVal,
        batch: batchVal || batchHuVal,
        batchHu: isBundleRow ? batchHuVal : "",
        certThickness: certThicknessVal,
        width: widthVal,
        length: lengthVal,
        grade: getCol("grade") || "-",
        unrestricted: !isBundleRow
          ? rawQty || rawUnrestr || (parsedQty > 0 ? String(parsedQty) : "0")
          : rawQty || rawUnrestr || String(parsedQty),
        weightKg: parsedWeight,
        inboundQty: parsedQty,
        manufacturer: manufacturerVal,
        salesDocument: salesDocVal,
        salesItem: salesItemVal !== "" ? salesItemVal : "0",
        conditionText: conditionTextVal,
      });
    } else {
      // Fallback positional parser matching standard 13-column SAP Batch layout:
      // 0: Storage Location | 1: Material No. | 2: Discription | 3: Batch | 4: หนา Certificated. |
      // 5: กว้าง | 6: ยาว | 7: Grade | 8: Unrestricted (จำนวน) | 9: ผู้ผลิต | 10: Sales Document | 11: Item | 12: Text สภาพสินค้า
      if (defaultType === "batch" && cols.length >= 9) {
        const rawUnrestr = (cols[8] || "0").trim();
        const parsedUnrestrNum = parseFloat(rawUnrestr.replace(/,/g, "")) || 0;
        const batchVal = (cols[3] || "").trim().toUpperCase();
        if (!batchVal) continue;
        const certThicknessVal = (cols[4] || "").trim() || "-";
        const widthVal = (cols[5] || "").trim() || "-";
        const lengthVal = (cols[6] || "").trim() || "-";
        const batchQty = parsedUnrestrNum;
        const resolvedWeight = calculateRmFormulaWeightKg(
          batchQty,
          certThicknessVal,
          widthVal,
          lengthVal
        );

        results.push({
          sapType: "batch",
          sapCategory: sapCategory === "Bundle" ? "Batch" : sapCategory,
          storageLocation: (cols[0] || "").trim() || "2A06",
          materialNo: (cols[1] || "").trim() || "-",
          description: (cols[2] || "").trim() || "-",
          batch: batchVal,
          batchHu: "",
          certThickness: certThicknessVal,
          width: widthVal,
          length: lengthVal,
          grade: (cols[7] || "").trim() || "-",
          unrestricted: rawUnrestr || (batchQty > 0 ? String(batchQty) : "0"),
          weightKg: resolvedWeight,
          inboundQty: batchQty,
          manufacturer: (cols[9] ?? "").trim(),
          salesDocument: (cols[10] ?? "").trim(),
          salesItem:
            cols[11] !== undefined && cols[11].trim() !== "" ? cols[11].trim() : "0",
          conditionText: (cols[12] ?? "").trim(),
        });
      } else if (cols.length >= 5) {
        // 6-column Bundle layout (or headerless Bundle export):
        // Location | Batch | BAHCH HU | จำนวนรับเข้า | น้ำหนักรับเข้า | Material Description
        const batchVal = (cols[1] || "").trim().toUpperCase();
        const rawPosHu = normalizeRmHuCandidate(cols[2] || "");
        let batchHuVal = isValidRmBatchHu(rawPosHu) ? rawPosHu : "";
        if (!batchHuVal) {
          for (let i = 0; i < cols.length; i++) {
            if (i === 1) continue;
            const candidate = normalizeRmHuCandidate(cols[i]);
            if (isValidRmBatchHu(candidate) && candidate !== batchVal) {
              batchHuVal = candidate;
              break;
            }
          }
        }
        if (!batchVal && !batchHuVal) continue;
        const col8QtyNum =
          cols.length >= 9 ? parseFloat((cols[8] || "").replace(/,/g, "")) : NaN;
        const col3QtyNum = parseFloat((cols[3] || "").replace(/,/g, ""));
        const parsedQty =
          cols.length >= 9 && !Number.isNaN(col8QtyNum)
            ? col8QtyNum
            : !Number.isNaN(col3QtyNum) && col3QtyNum > 0
            ? col3QtyNum
            : 1;
        const rawWeight = (cols[4] || "0").trim();
        const descVal = (cols[5] || "").trim() || "-";
        const descDims = parseMaterialDescriptionDimensions(descVal);
        const explicitWeight = parseFloat(rawWeight.replace(/,/g, "")) || 0;
        const formulaWeight = calculateRmFormulaWeightKg(
          parsedQty,
          descDims.thickness,
          descDims.width,
          descDims.length
        );
        const parsedWeight = explicitWeight > 0 ? explicitWeight : formulaWeight;

        results.push({
          sapType: "bundle",
          sapCategory: "Bundle",
          storageLocation: (cols[0] || "").trim() || "1101",
          materialNo: "-",
          description: descVal,
          batch: batchVal || batchHuVal,
          batchHu: batchHuVal,
          certThickness: "-",
          width: "-",
          length: "-",
          grade: "-",
          unrestricted: String(parsedQty),
          weightKg: parsedWeight,
          inboundQty: parsedQty,
          manufacturer: "",
          salesDocument: "",
          salesItem: "0",
          conditionText: "",
        });
      }
    }
  }

  return results;
}

export const RmSheetManagement: React.FC<RmSheetManagementProps> = ({
  activeMode: externalMode,
  onModeChange,
  onLogTransaction,
  onStockSummaryChange,
}) => {
  const { language } = useLanguage();
  const { canAccessSubMenu } = useAuth();
  const isThai = language === "th";

  const canReadRmStaging =
    canAccessSubMenu("rm.outbound") ||
    canAccessSubMenu("rm.operator_receive") ||
    canAccessSubMenu("rm.daily_report");
  const canReadRmLayouts =
    canAccessSubMenu("rm.layout_3d") ||
    canAccessSubMenu("rm.space_management") ||
    canAccessSubMenu("rm.relocate_layout") ||
    canAccessSubMenu("rm.inbound") ||
    canAccessSubMenu("rm.stock_balance");
  const canReadRmFac03Slots =
    canAccessSubMenu("rm.layout_3d") ||
    canAccessSubMenu("rm.space_management") ||
    canAccessSubMenu("rm.relocate_layout") ||
    canAccessSubMenu("rm.inbound");

  const [internalMode, setInternalMode] = useState<RmModeTab>("inbound");
  const activeMode = externalMode ?? internalMode;
  const setActiveMode = (mode: RmModeTab) => {
    setInternalMode(mode);
    onModeChange?.(mode);
  };

  // ============================================================================
  // Audio Feedback (Web Audio API Beep — Single Reused AudioContext)
  // ============================================================================
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
      }
      audioCtxRef.current = null;
    };
  }, []);

  const playBeep = (type: "success" | "warning" | "error") => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (type === "success") {
        osc.frequency.value = 1046.5;
        gain.gain.value = 0.14;
        osc.start();
        osc.stop(ctx.currentTime + 0.11);
      } else if (type === "warning") {
        osc.frequency.value = 587.33;
        gain.gain.value = 0.16;
        osc.start();
        osc.stop(ctx.currentTime + 0.22);
      } else {
        osc.frequency.value = 260;
        gain.gain.value = 0.2;
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      }
    } catch {
      // ignore audio context error
    }
  };

  // ============================================================================
  // Real-time Firestore Data State
  // ============================================================================
  const [rmStock, setRmStock] = useState<RmStockRecord[]>([]);
  const [rmTransactions, setRmTransactions] = useState<RmTransactionRecord[]>([]);
  const [rmStagingOrders, setRmStagingOrders] = useState<RmStagingOrder[]>([]);
  const [rmLayouts, setRmLayouts] = useState<RmLayoutZone[]>([]);
  const [rmMachines, setRmMachines] = useState<string[]>([...RM_INTERNAL_MACHINES]);
  const [rmFac03SlotsConfig, setRmFac03SlotsConfig] = useState<RmFac03SlotsConfig>({
    customSlots: [],
    hiddenSlots: [],
    slotPositions: {},
    slotCoords: {},
  });
  const [isAddMachineOpen, setIsAddMachineOpen] = useState<boolean>(false);
  const [newMachineInput, setNewMachineInput] = useState<string>("");
  const [rmSapItems, setRmSapItems] = useState<RmSapMasterItem[]>([]);
  const [rmSapChunkCount, setRmSapChunkCount] = useState<number>(0);
  const [isRefreshingStock, setIsRefreshingStock] = useState<boolean>(false);

  const handleRefreshStockData = async () => {
    if (isRefreshingStock) return;
    setIsRefreshingStock(true);
    try {
      const { stockRecords, sapItems, sapChunkCount } =
        await refreshRmStockAndSapFromCloud();
      setRmStock(stockRecords);
      onStockSummaryChange?.(stockRecords);
      setRmSapItems(sapItems);
      setRmSapChunkCount(sapChunkCount);
      playBeep("success");
      showToast(
        isThai
          ? "รีเฟรชข้อมูลสต๊อกเหล็กแผ่น RM เรียบร้อยแล้ว"
          : "Refreshed RM sheet stock data",
        "success"
      );
    } catch {
      playBeep("error");
      showToast(
        isThai
          ? "รีเฟรชข้อมูลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"
          : "Failed to refresh stock data",
        "error"
      );
    } finally {
      setIsRefreshingStock(false);
    }
  };

  useEffect(() => {
    const unsubStock = subscribeToRmStock((records) => {
      setRmStock(records);
      onStockSummaryChange?.(records);
    });
    const unsubTx = subscribeToRmTransactions(setRmTransactions);
    const unsubStaging = canReadRmStaging
      ? subscribeToRmStaging(setRmStagingOrders)
      : undefined;
    if (!canReadRmStaging) {
      setRmStagingOrders([]);
    }
    const unsubLayouts = canReadRmLayouts
      ? subscribeToRmLayouts(setRmLayouts)
      : undefined;
    const unsubMachines = subscribeToRmMachines((list) => {
      setRmMachines(list);
    });
    const unsubFac03Slots = canReadRmFac03Slots
      ? subscribeToRmFac03SlotsConfig((config) => {
          setRmFac03SlotsConfig(config);
        })
      : undefined;
    const unsubSap = subscribeToRmSapChunks((items, chunkCount) => {
      setRmSapItems(items);
      setRmSapChunkCount(chunkCount);
    });
    return () => {
      unsubStock();
      unsubTx();
      unsubStaging?.();
      unsubLayouts?.();
      unsubMachines();
      unsubFac03Slots?.();
      unsubSap();
    };
  }, [canReadRmStaging, canReadRmLayouts, canReadRmFac03Slots]);

  const handleAddMachine = async () => {
    const clean = newMachineInput
      .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
      .trim()
      .toUpperCase();
    if (!clean) {
      showToast(
        isThai ? "กรุณาระบุชื่อเครื่องจักร" : "Please enter machine name",
        "warning"
      );
      return;
    }
    if (rmMachines.includes(clean)) {
      setInboundMachine(clean);
      setNewMachineInput("");
      setIsAddMachineOpen(false);
      showToast(
        isThai ? `เลือกเครื่องจักร ${clean} แล้ว` : `Selected machine ${clean}`,
        "info"
      );
      return;
    }
    const nextList = [...rmMachines, clean];
    await saveRmMachinesToCloud(nextList);
    setInboundMachine(clean);
    setNewMachineInput("");
    setIsAddMachineOpen(false);
    playBeep("success");
    showToast(
      isThai
        ? `เพิ่มเครื่องจักร ${clean} สำเร็จ`
        : `Added machine ${clean}`,
      "success"
    );
    focusBarcodeInput();
  };

  const handleRemoveMachine = async (machineId: string) => {
    if (rmMachines.length <= 1) {
      showToast(
        isThai
          ? "ต้องมีเครื่องจักรอย่างน้อย 1 เครื่อง"
          : "At least 1 machine is required",
        "warning"
      );
      return;
    }
    const nextList = rmMachines.filter((m) => m !== machineId);
    await saveRmMachinesToCloud(nextList);
    if (inboundMachine === machineId && nextList.length > 0) {
      setInboundMachine(nextList[0]);
    }
    showToast(
      isThai ? `ลบเครื่องจักร ${machineId} แล้ว` : `Removed ${machineId}`,
      "info"
    );
  };

  // Build fast O(1) lookup maps by Batch, BATCH HU, and Material No. (plus fallback from all SAP & Staging)
  const {
    sapByBatch,
    sapByHu,
    sapByMaterialNo,
    sapByAnyMaterialNo,
    knownSapMaterialNos,
  } = useMemo(() => {
    const cleanKey = (val: string | undefined | null) =>
      String(val || "")
        .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
        .trim()
        .toUpperCase();
    const byBatch = new Map<string, RmSapMasterItem>();
    const byHu = new Map<string, RmSapMasterItem>();
    const byMaterialNo = new Map<string, RmSapMasterItem[]>();
    const byAnyMaterialNo = new Map<string, RmSapMasterItem[]>();
    const matSet = new Set<string>();
    rmSapItems.forEach((item) => {
      const normBatch = cleanKey(item.batch);
      const normHu = cleanKey(item.batchHu);
      const canonicalHu = normHu ? normalizeRmHuCandidate(normHu) : "";
      if (normBatch) {
        byBatch.set(normBatch, item);
      }
      if (normHu) {
        byHu.set(normHu, item);
      }
      if (canonicalHu && canonicalHu !== normHu) {
        byHu.set(canonicalHu, item);
      }
      const isBatchSap = (item.sapType || (item.batchHu ? "bundle" : "batch")) === "batch";
      const normMat = cleanKey(item.materialNo);
      if (normMat && normMat !== "-") {
        const anyList = byAnyMaterialNo.get(normMat) || [];
        anyList.push(item);
        byAnyMaterialNo.set(normMat, anyList);
        if (isBatchSap) {
          const list = byMaterialNo.get(normMat) || [];
          list.push(item);
          byMaterialNo.set(normMat, list);
          matSet.add(normMat);
        }
      }
    });
    return {
      sapByBatch: byBatch,
      sapByHu: byHu,
      sapByMaterialNo: byMaterialNo,
      sapByAnyMaterialNo: byAnyMaterialNo,
      knownSapMaterialNos: Array.from(matSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [rmSapItems]);

  // Fallback dimension lookup from Production Staging Plans (e.g. Raw Material / Batch / HU not yet in SAP Master)
  const stagingSpecByCode = useMemo(() => {
    const map = new Map<
      string,
      { thickness: string; width: string; length: string; grade: string; description: string }
    >();
    const cleanDim = (v: string | undefined) => {
      const s = String(v || "").trim();
      return s && s !== "-" ? s : "";
    };
    rmStagingOrders.forEach((order) => {
      (order.items || []).forEach((it) => {
        const t = cleanDim(it.thickness);
        const w = cleanDim(it.width);
        const l = cleanDim(it.length);
        if (!t || !w || !l) return;
        const spec = {
          thickness: t,
          width: w,
          length: l,
          grade: cleanDim(it.grade) || "-",
          description: cleanDim(it.description) || "-",
        };
        const keys = [
          it.rawMaterial,
          it.materialNo,
          it.batch,
          it.batchHu,
          it.batchHu ? normalizeRmHuCandidate(it.batchHu) : "",
        ];
        keys.forEach((rawK) => {
          const k = String(rawK || "")
            .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
            .trim()
            .toUpperCase();
          if (k && k !== "-" && !map.has(k)) {
            map.set(k, spec);
          }
        });
      });
    });
    return map;
  }, [rmStagingOrders]);

  const pickValidRmDim = (...candidates: Array<string | undefined | null>): string => {
    for (const item of candidates) {
      const cleaned = String(item ?? "").trim();
      if (cleaned && cleaned !== "-") return cleaned;
    }
    return "";
  };

  // ============================================================================
  // Tab 1 State: +รับเข้า (Inbound)
  //   1. รับภายใน (Internal: CL03, CL04, CL05, CL06 + เครื่องจักรที่เพิ่มเอง)
  //      - รับภายใน Batch (สแกนบาร์โค้ดจาก Batch)
  //      - รับภายใน Bundle (สแกนบาร์โค้ดจาก BAHCH HU)
  //   2. รับภายนอก (External)
  // ============================================================================
  const [inboundCategory, setInboundCategory] = useState<RmInboundCategory>("internal");
  const [internalSubMode, setInternalSubMode] = useState<RmInternalSubMode | null>(null);
  const [inboundMachine, setInboundMachine] = useState<string>("CL03");
  const [inboundLocation, setInboundLocation] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem(STICKY_RM_LOCATION_KEY) || "";
    }
    return "";
  });
  const [inboundBarcodeInput, setInboundBarcodeInput] = useState<string>("");
  const [selectedMaterialBatch, setSelectedMaterialBatch] = useState<string>("");
  const [inboundQtyInput, setInboundQtyInput] = useState<string>("");
  const [bundleQtyError, setBundleQtyError] = useState<string>("");
  const [bundleWeightInput, setBundleWeightInput] = useState<string>("");
  const [isBundleWeightManual, setIsBundleWeightManual] = useState<boolean>(false);
  const [bundleBatchInput, setBundleBatchInput] = useState<string>("");
  const [externalVendorInput, setExternalVendorInput] = useState<string>("");
  const [externalQtyInput, setExternalQtyInput] = useState<string>("");
  const [externalWeightInput, setExternalWeightInput] = useState<string>("");
  const [isInboundBlocked, setIsInboundBlocked] = useState<boolean>(false);
  const [inboundBlockRemark, setInboundBlockRemark] = useState<string>("");
  const [transferDocInput, setTransferDocInput] = useState<string>("");
  const [transferDocError, setTransferDocError] = useState<string>("");
  const [isInboundCameraOpen, setIsInboundCameraOpen] = useState<boolean>(false);
  const [isInboundSaving, setIsInboundSaving] = useState<boolean>(false);

  const knownExternalVendors = useMemo(() => {
    if (activeMode !== "inbound") return [];
    const set = new Set<string>();
    rmStock.forEach((r) => {
      if (r.manufacturer && r.manufacturer.trim() && r.manufacturer.trim() !== "-") {
        set.add(r.manufacturer.trim());
      }
    });
    rmSapItems.forEach((s) => {
      if (s.manufacturer && s.manufacturer.trim() && s.manufacturer.trim() !== "-") {
        set.add(s.manufacturer.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeMode, rmStock, rmSapItems]);
  const [cameraScanTarget, setCameraScanTarget] = useState<"location" | "barcode">("barcode");
  const [inboundSearch, setInboundSearch] = useState<string>("");
  const [lastScannedBanner, setLastScannedBanner] = useState<{
    type: "idle" | "success" | "warning" | "error";
    message: string;
    detail?: string;
  }>({
    type: "idle",
    message: "ระบุ Location แล้วสแกนบาร์โค้ด Material No. หรือ BAHCH HU เพื่อรับเข้าคลังเหล็กแผ่น RM",
  });

  const transferDocInputRef = useRef<HTMLInputElement | null>(null);
  const locationInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const newMachineInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedTransferDocInput = useMemo(
    () => normalizeRmTransferDocNo(transferDocInput),
    [transferDocInput]
  );

  const duplicateTransferDocInfo = useMemo(() => {
    if (!normalizedTransferDocInput) return null;
    return findDuplicateRmTransferDoc(
      normalizedTransferDocInput,
      rmStock,
      rmTransactions
    );
  }, [normalizedTransferDocInput, rmStock, rmTransactions]);

  useEffect(() => {
    if (typeof window !== "undefined" && inboundLocation.trim()) {
      window.localStorage.setItem(STICKY_RM_LOCATION_KEY, inboundLocation.trim().toUpperCase());
    }
  }, [inboundLocation]);

  const focusBarcodeInput = () => {
    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 60);
  };

  // Pre-indexed O(1) batch lookup maps for fast barcode scan previews
  const { activeBatchStockMap, issuedBatchStockMap } = useMemo(() => {
    const activeMap = new Map<string, RmStockRecord[]>();
    const issuedMap = new Map<string, RmStockRecord>();
    rmStock.forEach((r) => {
      if (r.internalSubMode === "bundle") return;
      const key = (r.batch || "").trim().toUpperCase();
      if (!key) return;
      if (r.status !== "issued") {
        const list = activeMap.get(key);
        if (list) list.push(r);
        else activeMap.set(key, [r]);
      } else if (!issuedMap.has(key)) {
        issuedMap.set(key, r);
      }
    });
    return { activeBatchStockMap: activeMap, issuedBatchStockMap: issuedMap };
  }, [rmStock]);

  // Helper: ตรวจสอบยอดคงเหลือปัจจุบันในหน้า "สต๊อก" สำหรับรหัส Batch ที่สแกน โดยแยกตาม Location (1 Batch มีหลายกองแยก Location ไม่รวมกัน)
  const getBatchCurrentStockInfo = (rawCode: string, targetLocation?: string) => {
    const code = rawCode.trim().toUpperCase();
    const cleanTargetLoc = (targetLocation || "").trim().toUpperCase();
    if (!code) {
      return {
        existsInStock: false,
        certThickness: "",
        width: "",
        length: "",
        grade: "-",
        description: "-",
        materialNo: "-",
        storageLocation: "2A06",
        existingQty: 0,
        existingWeightKg: 0,
        sapMatch: undefined as RmSapMasterItem | undefined,
        existingRec: undefined as RmStockRecord | undefined,
        otherLocationRecs: [] as RmStockRecord[],
      };
    }

    const sapMatch = sapByBatch.get(code) || sapByHu.get(code);
    const activeBatchRecs = activeBatchStockMap.get(code) || [];
    const existingRec = cleanTargetLoc
      ? activeBatchRecs.find(
          (r) => r.location.trim().toUpperCase() === cleanTargetLoc
        )
      : undefined;
    const otherLocationRecs = cleanTargetLoc
      ? activeBatchRecs.filter(
          (r) => r.location.trim().toUpperCase() !== cleanTargetLoc
        )
      : activeBatchRecs;
    const issuedRec =
      activeBatchRecs.length === 0 ? issuedBatchStockMap.get(code) : undefined;

    const refRec = existingRec || otherLocationRecs[0] || issuedRec;
    const resolvedDescription =
      pickValidRmDim(sapMatch?.description, refRec?.description) || "-";
    const parsedDims = parseMaterialDescriptionDimensions(resolvedDescription);
    const stagingSpec = stagingSpecByCode.get(code);
    const certThickness = pickValidRmDim(
      sapMatch?.certThickness,
      refRec?.certThickness,
      parsedDims.thickness,
      stagingSpec?.thickness
    );
    const width = pickValidRmDim(
      sapMatch?.width,
      refRec?.width,
      parsedDims.width,
      stagingSpec?.width
    );
    const length = pickValidRmDim(
      sapMatch?.length,
      refRec?.length,
      parsedDims.length,
      stagingSpec?.length
    );

    // หากยังไม่มีรายการ active ที่ Location นี้เลย ให้ถือว่าสต๊อกเดิมของ Location นี้เป็น 0 (แยกกองตาม Location ไม่ดึงยอดจากกองอื่นหรือ SAP มารวม)
    if (!existingRec) {
      return {
        existsInStock: otherLocationRecs.length > 0,
        certThickness,
        width,
        length,
        grade: pickValidRmDim(sapMatch?.grade, refRec?.grade, stagingSpec?.grade) || "-",
        description:
          resolvedDescription !== "-" ? resolvedDescription : stagingSpec?.description || "-",
        materialNo: sapMatch?.materialNo || refRec?.materialNo || "-",
        storageLocation:
          sapMatch?.storageLocation || refRec?.storageLocation || "2A06",
        existingQty: 0,
        existingWeightKg: 0,
        sapMatch,
        existingRec: undefined,
        otherLocationRecs,
      };
    }

    const isExternalRec = existingRec.inboundType === "external";
    const isPartiallyIssued = Boolean(existingRec.issuedAt);

    const existingWeightKg = isPartiallyIssued
      ? Number((Number(existingRec.weightKg) || 0).toFixed(3))
      : existingRec.weightKg > 0
      ? isExternalRec
        ? Number(existingRec.weightKg.toFixed(3))
        : resolveRmRowWeightKg(existingRec.weightKg, certThickness, width, length)
      : existingRec.inboundQty > 0
      ? calculateRmFormulaWeightKg(
          existingRec.inboundQty,
          certThickness,
          width,
          length
        )
      : 0;

    const formulaExistingQty = calculateRmQtyFromWeightKg(
      existingWeightKg,
      certThickness,
      width,
      length
    );
    const existingQty =
      Number(existingRec.inboundQty) > 0
        ? Number(existingRec.inboundQty)
        : formulaExistingQty > 0
        ? formulaExistingQty
        : 0;

    return {
      existsInStock: existingWeightKg > 0 || existingQty > 0,
      certThickness,
      width,
      length,
      grade: sapMatch?.grade || existingRec.grade || "-",
      description: sapMatch?.description || existingRec.description || "-",
      materialNo: sapMatch?.materialNo || existingRec.materialNo || "-",
      storageLocation:
        sapMatch?.storageLocation || existingRec.storageLocation || "2A06",
      existingQty,
      existingWeightKg,
      sapMatch,
      existingRec,
      otherLocationRecs,
    };
  };

  // Helper: ตรวจสอบยอดคงเหลือและข้อมูล SAP สำหรับโหมด "รับภายใน Batch" โดยสแกนด้วย Material No.
  const getMaterialCurrentStockInfo = (
    rawCode: string,
    targetLocation?: string,
    preferredBatch?: string
  ) => {
    const code = rawCode
      .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
      .trim()
      .toUpperCase();
    const canonicalHuCode = normalizeRmHuCandidate(code);
    const cleanTargetLoc = (targetLocation || "").trim().toUpperCase();
    const cleanPrefBatch = (preferredBatch || "").trim().toUpperCase();
    if (!code) {
      return {
        existsInStock: false,
        certThickness: "",
        width: "",
        length: "",
        grade: "-",
        description: "-",
        materialNo: "-",
        resolvedBatch: "",
        storageLocation: "2A06",
        existingQty: 0,
        existingWeightKg: 0,
        sapMatch: undefined as RmSapMasterItem | undefined,
        matchedSapItems: [] as RmSapMasterItem[],
        existingRec: undefined as RmStockRecord | undefined,
        otherLocationRecs: [] as RmStockRecord[],
      };
    }

    const sapMatches = sapByMaterialNo.get(code) || [];
    const fallbackSapByAnyMat =
      sapMatches.length === 0 ? sapByAnyMaterialNo.get(code) || [] : [];
    const fallbackSapByBatch =
      sapMatches.length === 0 && fallbackSapByAnyMat.length === 0
        ? sapByBatch.get(code) ||
          sapByHu.get(code) ||
          (canonicalHuCode ? sapByHu.get(canonicalHuCode) : undefined)
        : undefined;
    const effectiveSapList =
      sapMatches.length > 0
        ? sapMatches
        : fallbackSapByAnyMat.length > 0
        ? fallbackSapByAnyMat
        : fallbackSapByBatch
        ? [fallbackSapByBatch]
        : [];

    const resolvedMaterialNo =
      sapMatches.length > 0
        ? (sapMatches[0].materialNo || code).trim().toUpperCase()
        : fallbackSapByAnyMat.length > 0
        ? (fallbackSapByAnyMat[0].materialNo || code).trim().toUpperCase()
        : fallbackSapByBatch?.materialNo && fallbackSapByBatch.materialNo !== "-"
        ? fallbackSapByBatch.materialNo.trim().toUpperCase()
        : code;

    // หารายการ active ในสต๊อกที่ตรงกับ Material No. (หรือ Batch กรณีสแกน Fallback)
    const activeMatRecs = rmStock.filter((r) => {
      if (r.internalSubMode === "bundle" || r.status === "issued") return false;
      const rMat = (r.materialNo || "").trim().toUpperCase();
      const rBatch = (r.batch || "").trim().toUpperCase();
      if (sapMatches.length > 0 || fallbackSapByAnyMat.length > 0 || !fallbackSapByBatch) {
        return rMat === resolvedMaterialNo || (rMat === "-" && rBatch === code);
      }
      return rBatch === code;
    });

    const activeAtLocAll = cleanTargetLoc
      ? activeMatRecs.filter((r) => r.location.trim().toUpperCase() === cleanTargetLoc)
      : [];

    // เลือก Batch ที่จะเชื่อมโยงกับ SAP (หากผู้ใช้กดเลือก Batch ให้ยึดตามที่เลือก)
    const selectedSapFromPref = cleanPrefBatch
      ? effectiveSapList.find((it) => (it.batch || "").trim().toUpperCase() === cleanPrefBatch)
      : undefined;

    const existingRec = cleanPrefBatch
      ? activeAtLocAll.find((r) => (r.batch || "").trim().toUpperCase() === cleanPrefBatch)
      : activeAtLocAll[0];

    const selectedSapFromExisting =
      !selectedSapFromPref && existingRec
        ? effectiveSapList.find(
            (it) =>
              (it.batch || "").trim().toUpperCase() ===
              (existingRec.batch || "").trim().toUpperCase()
          )
        : undefined;

    const issuedBatchSet = new Set(
      rmStock
        .filter((r) => {
          if (r.internalSubMode === "bundle" || r.status !== "issued") return false;
          const rMat = (r.materialNo || "").trim().toUpperCase();
          return !rMat || rMat === "-" || rMat === resolvedMaterialNo;
        })
        .map((r) => (r.batch || "").trim().toUpperCase())
    );
    const defaultSapItem =
      effectiveSapList.find(
        (it) => !issuedBatchSet.has((it.batch || "").trim().toUpperCase())
      ) || effectiveSapList[0];

    const sapMatch = selectedSapFromPref || selectedSapFromExisting || defaultSapItem;
    const resolvedBatch =
      cleanPrefBatch ||
      (existingRec?.batch ? existingRec.batch.trim().toUpperCase() : "") ||
      (sapMatch?.batch ? sapMatch.batch.trim().toUpperCase() : "") ||
      resolvedMaterialNo;

    const otherLocationRecs = cleanTargetLoc
      ? activeMatRecs.filter((r) => r.location.trim().toUpperCase() !== cleanTargetLoc)
      : activeMatRecs;

    const issuedRec =
      activeMatRecs.length === 0
        ? rmStock.find(
            (r) =>
              r.internalSubMode !== "bundle" &&
              r.status === "issued" &&
              ((r.materialNo || "").trim().toUpperCase() === resolvedMaterialNo ||
                (r.batch || "").trim().toUpperCase() === code)
          )
        : undefined;

    // Fallback stock record (including bundle records) if needed solely for dimension/spec resolution
    const anyStockSpecRec =
      existingRec ||
      otherLocationRecs[0] ||
      issuedRec ||
      rmStock.find(
        (r) =>
          (r.materialNo || "").trim().toUpperCase() === resolvedMaterialNo ||
          (r.batch || "").trim().toUpperCase() === code
      );
    const sapWithDims = effectiveSapList.find(
      (it) =>
        pickValidRmDim(it.certThickness) &&
        pickValidRmDim(it.width) &&
        pickValidRmDim(it.length)
    );
    const stagingSpec =
      stagingSpecByCode.get(resolvedMaterialNo) ||
      stagingSpecByCode.get(code) ||
      (resolvedBatch ? stagingSpecByCode.get(resolvedBatch) : undefined);

    const refRec = existingRec || otherLocationRecs[0] || issuedRec;
    const resolvedDescription =
      pickValidRmDim(
        sapMatch?.description,
        sapWithDims?.description,
        refRec?.description,
        anyStockSpecRec?.description,
        stagingSpec?.description
      ) || "-";
    const parsedDims = parseMaterialDescriptionDimensions(resolvedDescription);

    const certThickness = pickValidRmDim(
      sapMatch?.certThickness,
      sapWithDims?.certThickness,
      refRec?.certThickness,
      anyStockSpecRec?.certThickness,
      parsedDims.thickness,
      stagingSpec?.thickness
    );
    const width = pickValidRmDim(
      sapMatch?.width,
      sapWithDims?.width,
      refRec?.width,
      anyStockSpecRec?.width,
      parsedDims.width,
      stagingSpec?.width
    );
    const length = pickValidRmDim(
      sapMatch?.length,
      sapWithDims?.length,
      refRec?.length,
      anyStockSpecRec?.length,
      parsedDims.length,
      stagingSpec?.length
    );

    if (!existingRec) {
      return {
        existsInStock: otherLocationRecs.length > 0,
        certThickness,
        width,
        length,
        grade:
          pickValidRmDim(
            sapMatch?.grade,
            sapWithDims?.grade,
            refRec?.grade,
            anyStockSpecRec?.grade,
            stagingSpec?.grade
          ) || "-",
        description: resolvedDescription,
        materialNo: resolvedMaterialNo,
        resolvedBatch,
        storageLocation: sapMatch?.storageLocation || refRec?.storageLocation || "2A06",
        existingQty: 0,
        existingWeightKg: 0,
        sapMatch,
        matchedSapItems: effectiveSapList,
        existingRec: undefined,
        otherLocationRecs,
      };
    }

    const isExternalRec = existingRec.inboundType === "external";
    const isPartiallyIssued = Boolean(existingRec.issuedAt);

    const existingWeightKg = isPartiallyIssued
      ? Number((Number(existingRec.weightKg) || 0).toFixed(3))
      : existingRec.weightKg > 0
      ? isExternalRec
        ? Number(existingRec.weightKg.toFixed(3))
        : resolveRmRowWeightKg(existingRec.weightKg, certThickness, width, length)
      : existingRec.inboundQty > 0
      ? calculateRmFormulaWeightKg(
          existingRec.inboundQty,
          certThickness,
          width,
          length
        )
      : 0;

    const formulaExistingQty = calculateRmQtyFromWeightKg(
      existingWeightKg,
      certThickness,
      width,
      length
    );
    const existingQty =
      Number(existingRec.inboundQty) > 0
        ? Number(existingRec.inboundQty)
        : formulaExistingQty > 0
        ? formulaExistingQty
        : 0;

    return {
      existsInStock: existingWeightKg > 0 || existingQty > 0,
      certThickness,
      width,
      length,
      grade: sapMatch?.grade || existingRec.grade || "-",
      description: sapMatch?.description || existingRec.description || "-",
      materialNo: resolvedMaterialNo,
      resolvedBatch,
      storageLocation: sapMatch?.storageLocation || existingRec.storageLocation || "2A06",
      existingQty,
      existingWeightKg,
      sapMatch,
      matchedSapItems: effectiveSapList,
      existingRec,
      otherLocationRecs,
    };
  };

  // Helper: ตรวจสอบยอดคงเหลือปัจจุบันในหน้า "สต๊อก Bundle" สำหรับรหัส BAHCH HU ที่สแกน
  const getBundleCurrentStockInfo = (rawCode: string, fallbackBatch?: string) => {
    const rawUpper = rawCode
      .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
      .trim()
      .toUpperCase();
    const code = normalizeRmHuCandidate(rawUpper) || rawUpper;
    const cleanFallbackBatch = (fallbackBatch || "").trim().toUpperCase();
    if (!code && !cleanFallbackBatch) {
      return {
        existsInStock: false,
        certThickness: "",
        width: "",
        length: "",
        grade: "-",
        description: "-",
        materialNo: "-",
        storageLocation: "1101",
        existingQty: 0,
        existingWeightKg: 0,
        sapMatch: undefined as RmSapMasterItem | undefined,
        existingRec: undefined as RmStockRecord | undefined,
      };
    }

    const sapMatch =
      (code ? sapByHu.get(code) || sapByBatch.get(code) : undefined) ||
      (rawUpper && rawUpper !== code
        ? sapByHu.get(rawUpper) || sapByBatch.get(rawUpper)
        : undefined) ||
      (cleanFallbackBatch ? sapByBatch.get(cleanFallbackBatch) : undefined);

    const matchesHuRecord = (r: RmStockRecord) => {
      const recHu = r.batchHu ? r.batchHu.trim().toUpperCase() : "";
      const recCanonicalHu = recHu ? normalizeRmHuCandidate(recHu) : "";
      const recBatch = (r.batch || "").trim().toUpperCase();
      return Boolean(
        (code &&
          (recHu === code ||
            recCanonicalHu === code ||
            r.id === `RM-HU-${code}` ||
            (rawUpper && (recHu === rawUpper || r.id === `RM-HU-${rawUpper}`)))) ||
          (cleanFallbackBatch && recBatch === cleanFallbackBatch) ||
          (sapMatch?.batch && recBatch === sapMatch.batch.trim().toUpperCase())
      );
    };

    const existingRec = rmStock.find(
      (r) => r.internalSubMode === "bundle" && r.status !== "issued" && matchesHuRecord(r)
    );
    const issuedRec = !existingRec
      ? rmStock.find(
          (r) => r.internalSubMode === "bundle" && r.status === "issued" && matchesHuRecord(r)
        )
      : undefined;

    const stagingSpec =
      stagingSpecByCode.get(code) ||
      (rawUpper && rawUpper !== code ? stagingSpecByCode.get(rawUpper) : undefined) ||
      (sapMatch?.batch
        ? stagingSpecByCode.get(sapMatch.batch.trim().toUpperCase())
        : undefined) ||
      (sapMatch?.materialNo
        ? stagingSpecByCode.get(sapMatch.materialNo.trim().toUpperCase())
        : undefined) ||
      (cleanFallbackBatch ? stagingSpecByCode.get(cleanFallbackBatch) : undefined);

    const description =
      pickValidRmDim(
        sapMatch?.description,
        existingRec?.description,
        issuedRec?.description,
        stagingSpec?.description
      ) || "-";

    const parsedDims = parseMaterialDescriptionDimensions(description);
    const certThickness = pickValidRmDim(
      sapMatch?.certThickness,
      existingRec?.certThickness,
      issuedRec?.certThickness,
      parsedDims.thickness,
      stagingSpec?.thickness
    );
    const width = pickValidRmDim(
      sapMatch?.width,
      existingRec?.width,
      issuedRec?.width,
      parsedDims.width,
      stagingSpec?.width
    );
    const length = pickValidRmDim(
      sapMatch?.length,
      existingRec?.length,
      issuedRec?.length,
      parsedDims.length,
      stagingSpec?.length
    );

    if (!existingRec && issuedRec) {
      return {
        existsInStock: false,
        certThickness,
        width,
        length,
        grade: sapMatch?.grade || issuedRec.grade || "-",
        description,
        materialNo: sapMatch?.materialNo || issuedRec.materialNo || "-",
        storageLocation: sapMatch?.storageLocation || issuedRec.storageLocation || "1101",
        existingQty: 0,
        existingWeightKg: 0,
        sapMatch,
        existingRec: undefined,
      };
    }

    const needsBundlePreSapMerge = Boolean(
      existingRec &&
        sapMatch &&
        (!existingRec.hasSapData ||
          (Number(existingRec.pendingPreSapQty) || 0) > 0 ||
          (Number(existingRec.pendingPreSapWeightKg) || 0) > 0)
    );

    let existingQty = existingRec
      ? Number(existingRec.inboundQty) || 0
      : sapMatch
      ? Number(sapMatch.inboundQty) || 0
      : 0;
    let existingWeightKg = existingRec
      ? Number(existingRec.weightKg) || 0
      : sapMatch
      ? Number(sapMatch.weightKg) || 0
      : 0;

    if (needsBundlePreSapMerge && existingRec && sapMatch) {
      const sapQty = Number(sapMatch.inboundQty) || 0;
      const sapWeight = Number(sapMatch.weightKg) || 0;
      const preSapQty =
        Number(existingRec.pendingPreSapQty) > 0
          ? Number(existingRec.pendingPreSapQty)
          : Number(existingRec.inboundQty) || 0;
      let preSapWeight =
        Number(existingRec.pendingPreSapWeightKg) > 0
          ? Number(existingRec.pendingPreSapWeightKg)
          : Number(existingRec.weightKg) || 0;
      if (preSapWeight <= 0 && preSapQty > 0) {
        const fw = calculateRmFormulaWeightKg(preSapQty, certThickness, width, length);
        preSapWeight =
          fw > 0
            ? fw
            : sapQty > 0 && sapWeight > 0
            ? Number(((sapWeight / sapQty) * preSapQty).toFixed(3))
            : 0;
      }
      existingQty = Number((sapQty + preSapQty).toFixed(2));
      existingWeightKg = Number((sapWeight + preSapWeight).toFixed(3));
    }

    const existsInStock = Boolean(
      (existingRec && (existingQty > 0 || existingWeightKg > 0)) ||
        (sapMatch && (existingQty > 0 || existingWeightKg > 0))
    );

    return {
      existsInStock,
      certThickness,
      width,
      length,
      grade: sapMatch?.grade || existingRec?.grade || "-",
      description,
      materialNo: sapMatch?.materialNo || existingRec?.materialNo || "-",
      storageLocation: sapMatch?.storageLocation || existingRec?.storageLocation || "1101",
      existingQty,
      existingWeightKg,
      sapMatch,
      existingRec,
    };
  };

  // Resolve active SAP/Stock spec & existing stock in หน้าสต๊อก for current typed/scanned barcode & location
  const activeInboundSpec = useMemo(() => {
    const code = inboundBarcodeInput.trim().toUpperCase();
    const loc = inboundLocation.trim().toUpperCase();
    const bundleBatch = bundleBatchInput.trim().toUpperCase();
    if (inboundCategory === "internal" && internalSubMode === "bundle") {
      const bundleInfo = getBundleCurrentStockInfo(code, bundleBatch);
      return {
        sapMatch: bundleInfo.sapMatch,
        matchedSapItems: [] as RmSapMasterItem[],
        resolvedBatch: bundleInfo.sapMatch?.batch || bundleBatch || "",
        materialNo: bundleInfo.materialNo,
        description: bundleInfo.description,
        grade: bundleInfo.grade,
        existingRec: bundleInfo.existingRec,
        certThickness: bundleInfo.certThickness,
        width: bundleInfo.width,
        length: bundleInfo.length,
        existsInStock: bundleInfo.existsInStock,
        existingQty: bundleInfo.existingQty,
        existingWeightKg: bundleInfo.existingWeightKg,
        otherLocationRecs: [] as RmStockRecord[],
      };
    }
    if (inboundCategory === "internal" && internalSubMode === "batch") {
      const matInfo = getMaterialCurrentStockInfo(code, loc, selectedMaterialBatch);
      return {
        sapMatch: matInfo.sapMatch,
        matchedSapItems: matInfo.matchedSapItems,
        resolvedBatch: matInfo.resolvedBatch,
        materialNo: matInfo.materialNo,
        description: matInfo.description,
        grade: matInfo.grade,
        existingRec: matInfo.existingRec,
        certThickness: matInfo.certThickness,
        width: matInfo.width,
        length: matInfo.length,
        existsInStock: matInfo.existsInStock,
        existingQty: matInfo.existingQty,
        existingWeightKg: matInfo.existingWeightKg,
        otherLocationRecs: matInfo.otherLocationRecs,
      };
    }
    const stockInfo = getBatchCurrentStockInfo(code, loc);
    return {
      sapMatch: stockInfo.sapMatch,
      matchedSapItems: [] as RmSapMasterItem[],
      resolvedBatch: code,
      materialNo: stockInfo.materialNo,
      description: stockInfo.description,
      grade: stockInfo.grade,
      existingRec: stockInfo.existingRec,
      certThickness: stockInfo.certThickness,
      width: stockInfo.width,
      length: stockInfo.length,
      existsInStock: stockInfo.existsInStock,
      existingQty: stockInfo.existingQty,
      existingWeightKg: stockInfo.existingWeightKg,
      otherLocationRecs: stockInfo.otherLocationRecs,
    };
  }, [
    inboundBarcodeInput,
    inboundLocation,
    bundleBatchInput,
    selectedMaterialBatch,
    inboundCategory,
    internalSubMode,
    sapByBatch,
    sapByHu,
    sapByMaterialNo,
    sapByAnyMaterialNo,
    stagingSpecByCode,
    rmStock,
  ]);

  const computeExternalAddition = (
    rawQtyStr: string,
    rawWeightStr: string,
    certThickness: string | number | undefined,
    width: string | number | undefined,
    length: string | number | undefined
  ) => {
    const parsedExtQty =
      rawQtyStr.trim() !== ""
        ? Math.max(0, parseFloat(rawQtyStr.replace(/,/g, "")) || 0)
        : 0;
    const parsedExtWeight =
      rawWeightStr.trim() !== ""
        ? Math.max(0, parseFloat(rawWeightStr.replace(/,/g, "")) || 0)
        : 0;

    let addedQty = parsedExtQty;
    let addedWeightKg = parsedExtWeight;

    if (parsedExtQty > 0 && parsedExtWeight > 0) {
      addedQty = Number(parsedExtQty.toFixed(2));
      addedWeightKg = Number(parsedExtWeight.toFixed(3));
    } else if (parsedExtQty > 0) {
      addedQty = Number(parsedExtQty.toFixed(2));
      addedWeightKg = calculateRmFormulaWeightKg(parsedExtQty, certThickness, width, length);
    } else if (parsedExtWeight > 0) {
      addedWeightKg = Number(parsedExtWeight.toFixed(3));
      addedQty = calculateRmQtyFromWeightKg(addedWeightKg, certThickness, width, length);
    } else {
      addedQty = 1;
      addedWeightKg = calculateRmFormulaWeightKg(1, certThickness, width, length);
    }

    return { addedQty, addedWeightKg };
  };

  const computeInboundWeightWithFallback = (
    qty: number,
    certThickness: string | number | undefined,
    width: string | number | undefined,
    length: string | number | undefined,
    existingQty: number,
    existingWeightKg: number,
    sapMatch?: RmSapMasterItem
  ): number => {
    if (qty <= 0) return 0;
    const formulaWeight = calculateRmFormulaWeightKg(qty, certThickness, width, length);
    if (formulaWeight > 0) return formulaWeight;
    if (existingQty > 0 && existingWeightKg > 0) {
      return Number(((existingWeightKg / existingQty) * qty).toFixed(3));
    }
    if (sapMatch) {
      const { sapQty, sapWeightKg } = resolveRmSapBatchQtyAndWeight(
        sapMatch,
        certThickness,
        width,
        length
      );
      if (sapQty > 0 && sapWeightKg > 0) {
        return Number(((sapWeightKg / sapQty) * qty).toFixed(3));
      }
    }
    return 0;
  };

  const autoCalculatedInboundWeight = useMemo(() => {
    const qty = parseFloat(inboundQtyInput.replace(/,/g, "").trim()) || 0;
    if (qty <= 0) return 0;
    return computeInboundWeightWithFallback(
      qty,
      activeInboundSpec.certThickness,
      activeInboundSpec.width,
      activeInboundSpec.length,
      activeInboundSpec.existingQty,
      activeInboundSpec.existingWeightKg,
      activeInboundSpec.sapMatch
    );
  }, [inboundQtyInput, inboundCategory, internalSubMode, activeInboundSpec]);

  // ============================================================================
  // SAP Master Upload Modal State
  // ============================================================================
  const [isSapModalOpen, setIsSapModalOpen] = useState<boolean>(false);
  const [sapUploadType, setSapUploadType] = useState<"batch" | "bundle">("batch");
  const [sapUploadCategory, setSapUploadCategory] = useState<RmSapCategory>("Batch");
  const [sapRawText, setSapRawText] = useState<string>("");
  const [isSapSaving, setIsSapSaving] = useState<boolean>(false);
  const sapFileInputRef = useRef<HTMLInputElement | null>(null);

  const parsedSapPreview = useMemo(
    () => parseRmSapMasterText(sapRawText, sapUploadType, sapUploadCategory),
    [sapRawText, sapUploadType, sapUploadCategory]
  );

  // ============================================================================
  // Other Tabs State (Stock Search, Batch vs Bundle Table Toggle, Relocate, Return)
  // ============================================================================
  const [stockSearch, setStockSearch] = useState<string>("");
  const [stockTableType, setStockTableType] = useState<"batch" | "bundle">("batch");
  const [stockBatchCategoryFilter, setStockBatchCategoryFilter] = useState<
    "ALL" | RmSapBatchCategory
  >("ALL");
  const [stockCompareFilter, setStockCompareFilter] = useState<
    "ALL" | "matched" | "unscanned" | "no_sap" | "blocked"
  >("ALL");
  const [blockModalState, setBlockModalState] = useState<{
    recordId: string;
    kind: "batch" | "bundle";
    code: string;
    location: string;
    totalQty: number;
    currentBlockedQty: number;
    blockRemark: string;
    mode: "block" | "unblock";
  } | null>(null);
  const [blockQtyInput, setBlockQtyInput] = useState<string>("");
  const [blockRemarkInput, setBlockRemarkInput] = useState<string>("");
  const [isSavingBlock, setIsSavingBlock] = useState<boolean>(false);
  const [stockPage, setStockPage] = useState<number>(1);
  const [stockPageSize, setStockPageSize] = useState<number>(20);
  const [internalBatchPage, setInternalBatchPage] = useState<number>(1);
  const [internalBatchPageSize, setInternalBatchPageSize] = useState<number>(20);
  const [reportPage, setReportPage] = useState<number>(1);
  const [reportPageSize, setReportPageSize] = useState<number>(20);
  const [relocateTargetLoc, setRelocateTargetLoc] = useState<string>("");
  const [relocateScanInput, setRelocateScanInput] = useState<string>("");
  const [relocateSourceRecordId, setRelocateSourceRecordId] = useState<string>("");
  const [isRelocateCameraOpen, setIsRelocateCameraOpen] = useState<boolean>(false);
  const [relocateCameraTarget, setRelocateCameraTarget] = useState<"location" | "batch">("batch");
  const [selectedRelocateIds, setSelectedRelocateIds] = useState<string[]>([]);
  const [returnScanInput, setReturnScanInput] = useState<string>("");
  const [returnLocationInput, setReturnLocationInput] = useState<string>("");
  const [isReturnCameraOpen, setIsReturnCameraOpen] = useState<boolean>(false);
  const [returnCameraTarget, setReturnCameraTarget] = useState<"batch" | "location">("batch");
  const returnBatchInputRef = useRef<HTMLInputElement | null>(null);
  const returnLocationInputRef = useRef<HTMLInputElement | null>(null);

  const checkRmReturnEligibility = useCallback(
    (rawCode: string) => {
      const cleaned = String(rawCode || "")
        .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
        .trim()
        .toUpperCase();
      const normalizedCode = isValidRmBatchHu(cleaned)
        ? normalizeRmHuCandidate(cleaned).toUpperCase()
        : cleaned;
      if (!normalizedCode) {
        return {
          normalizedCode: "",
          wasIssued: false,
          issueTxCount: 0,
          totalIssuedQty: 0,
          latestIssueTx: null as RmTransactionRecord | null,
          latestIssuedStock: null as RmStockRecord | null,
        };
      }

      const matchingIssueTxs = rmTransactions.filter((tx) => {
        if (tx.txType !== "issue") return false;
        const txBatch = (tx.batch || "").trim().toUpperCase();
        const txHu = normalizeRmHuCandidate(tx.batchHu || "").toUpperCase();
        return (
          (txBatch !== "" && txBatch === normalizedCode) ||
          (txHu !== "" && txHu === normalizedCode)
        );
      });

      const matchingIssuedStock = rmStock.filter((r) => {
        if (r.status !== "issued") return false;
        const rBatch = (r.batch || "").trim().toUpperCase();
        const rHu = normalizeRmHuCandidate(r.batchHu || "").toUpperCase();
        return (
          (rBatch !== "" && rBatch === normalizedCode) ||
          (rHu !== "" && rHu === normalizedCode)
        );
      });

      const totalIssuedQty = matchingIssueTxs.reduce(
        (sum, tx) => sum + (Number(tx.inboundQty) || 0),
        0
      );

      return {
        normalizedCode,
        wasIssued: matchingIssueTxs.length > 0 || matchingIssuedStock.length > 0,
        issueTxCount: matchingIssueTxs.length,
        totalIssuedQty: Number(totalIssuedQty.toFixed(2)),
        latestIssueTx: matchingIssueTxs[0] || null,
        latestIssuedStock: matchingIssuedStock[0] || null,
      };
    },
    [rmTransactions, rmStock]
  );

  const returnEligibility = useMemo(
    () => checkRmReturnEligibility(returnScanInput),
    [checkRmReturnEligibility, returnScanInput]
  );

  useEffect(() => {
    setStockPage(1);
  }, [
    stockTableType,
    stockBatchCategoryFilter,
    stockCompareFilter,
    stockSearch,
    stockPageSize,
  ]);

  useEffect(() => {
    setInternalBatchPage(1);
  }, [inboundSearch, internalBatchPageSize]);

  useEffect(() => {
    setReportPage(1);
  }, [reportPageSize]);

  // ============================================================================
  // Inbound Scan Handler (Unlimited Barcode Length for Batch & BAHCH HU)
  // ============================================================================
  const handleInboundSubmit = async (
    e?: React.FormEvent,
    overrideBarcode?: string,
    overrideLocation?: string,
    options?: { forceBatchMode?: boolean; isReturn?: boolean }
  ) => {
    e?.preventDefault();
    if (isInboundSaving) return;

    const isReturnMode = Boolean(options?.isReturn);
    const effectiveCategory: RmInboundCategory =
      options?.forceBatchMode || isReturnMode ? "internal" : inboundCategory;
    const isInternalNonReturn = effectiveCategory === "internal" && !isReturnMode;
    const cleanTransferDoc = normalizeRmTransferDocNo(transferDocInput);

    if (
      !options?.forceBatchMode &&
      !isReturnMode &&
      effectiveCategory === "internal" &&
      !internalSubMode
    ) {
      playBeep("warning");
      showToast(
        isThai
          ? "กรุณากดเลือก 'รับภายใน Batch' หรือ 'รับภายใน HU' ก่อนทำรายการ"
          : "Please select 'Internal Batch' or 'Internal HU' first",
        "warning"
      );
      return;
    }

    if (isInternalNonReturn) {
      if (!cleanTransferDoc) {
        const msg = isThai
          ? "กรุณากรอกเลขใบโอนย้ายก่อนบันทึกรับเข้า"
          : "Transfer Document No. is required";
        setTransferDocError(msg);
        playBeep("warning");
        setLastScannedBanner({
          type: "warning",
          message: msg,
        });
        showToast(msg, "warning");
        transferDocInputRef.current?.focus();
        return;
      }

      const dupInfo = findDuplicateRmTransferDoc(
        cleanTransferDoc,
        rmStock,
        rmTransactions
      );
      if (dupInfo) {
        const msg = isThai
          ? `เลขใบโอนย้าย "${dupInfo.transferDocNo}" ถูกใช้รับเข้าแล้ว (${dupInfo.code} ที่ ${dupInfo.location}${dupInfo.timestamp ? ` • ${dupInfo.timestamp}` : ""}) ห้ามทำรายการซ้ำ`
          : `Duplicate Transfer Doc "${dupInfo.transferDocNo}" already used (${dupInfo.code} at ${dupInfo.location})`;
        setTransferDocError(msg);
        playBeep("error");
        setLastScannedBanner({
          type: "error",
          message: isThai
            ? `ห้ามรับเข้าซ้ำ! เลขใบโอนย้าย "${dupInfo.transferDocNo}" ถูกใช้ไปแล้ว`
            : `Duplicate Transfer Doc "${dupInfo.transferDocNo}"`,
          detail: msg,
        });
        showToast(msg, "error");
        const { background, color, buttonsStyling, customClass } = getBaseSwalOptions();
        await Swal.fire({
          background,
          color,
          buttonsStyling,
          customClass,
          icon: "error",
          title: isThai ? "เลขใบโอนย้ายซ้ำ!" : "Duplicate Transfer Doc",
          text: msg,
          confirmButtonText: isThai ? "ตกลง" : "OK",
          confirmButtonColor: "#bb0000",
        });
        transferDocInputRef.current?.focus();
        transferDocInputRef.current?.select();
        return;
      }
      setTransferDocError("");
    }

    const cleanLoc = String(overrideLocation ?? inboundLocation).trim().toUpperCase();
    if (!cleanLoc) {
      playBeep("warning");
      showToast(
        isThai
          ? "กรุณาพิมพ์หรือสแกนรหัส Location จัดเก็บก่อนสแกนรับเข้า"
          : "Please enter or scan Storage Location first",
        "warning"
      );
      setLastScannedBanner({
        type: "warning",
        message: isThai
          ? "กรุณาพิมพ์หรือสแกนรหัส Location จัดเก็บก่อนสแกนบาร์โค้ดรับเข้า"
          : "Please enter or scan Location before scanning barcode",
      });
      locationInputRef.current?.focus();
      return;
    }

    const rawScannedInput = String(overrideBarcode ?? inboundBarcodeInput)
      .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
      .trim()
      .toUpperCase();

    const effectiveSubMode: RmInternalSubMode =
      options?.forceBatchMode || isReturnMode
        ? "batch"
        : effectiveCategory === "internal"
        ? (internalSubMode as RmInternalSubMode)
        : "batch";
    const rawScanned =
      effectiveSubMode === "bundle"
        ? normalizeRmHuCandidate(rawScannedInput) || rawScannedInput
        : rawScannedInput;
    const isInternalMaterialScan =
      effectiveCategory === "internal" &&
      effectiveSubMode === "batch" &&
      !options?.forceBatchMode &&
      !isReturnMode;

    if (!rawScanned) {
      playBeep("warning");
      showToast(
        isThai
          ? effectiveSubMode === "bundle" && effectiveCategory === "internal"
            ? "กรุณาสแกนบาร์โค้ด BAHCH HU"
            : isInternalMaterialScan
            ? "กรุณาสแกนบาร์โค้ด Material No."
            : "กรุณาสแกนบาร์โค้ด Batch"
          : isInternalMaterialScan
          ? "Please scan Material No."
          : "Please scan barcode",
        "warning"
      );
      focusBarcodeInput();
      return;
    }

    if (isReturnMode) {
      const eligibility = checkRmReturnEligibility(rawScanned);
      if (!eligibility.wasIssued) {
        playBeep("error");
        showToast(
          isThai
            ? `ไม่สามารถคืนคลังได้: รหัส [${eligibility.normalizedCode}] ยังไม่เคยถูกเบิก/จ่ายออก`
            : `Cannot return: [${eligibility.normalizedCode}] has not been issued yet`,
          "error"
        );
        return;
      }
    }

    const { timestamp } = formatNowTimestamp();
    const activeMachine = effectiveCategory === "internal" ? inboundMachine : "EXTERNAL";

    const rawQtyStr = isReturnMode ? "" : inboundQtyInput.trim();
    const parsedStrictQty = rawQtyStr !== "" ? parseFloat(rawQtyStr.replace(/,/g, "")) : NaN;

    if (
      effectiveSubMode === "bundle" &&
      (rawQtyStr === "" || Number.isNaN(parsedStrictQty) || parsedStrictQty <= 0)
    ) {
      if (overrideBarcode) {
        setInboundBarcodeInput(rawScanned);
      }
      setBundleQtyError(
        isThai
          ? "กรุณาระบุจำนวน (แผ่น) มากกว่า 0"
          : "Please enter quantity (> 0)"
      );
      playBeep("warning");
      setLastScannedBanner({
        type: "warning",
        message: isThai
          ? "กรุณาระบุจำนวน (แผ่น) ในโหมดรับภายใน HU ก่อนบันทึก"
          : "Quantity is required for Internal HU Inbound",
      });
      showToast(
        isThai
          ? "กรุณาระบุจำนวน (แผ่น) ก่อนบันทึก"
          : "Please enter Quantity before saving",
        "warning"
      );
      qtyInputRef.current?.focus();
      return;
    }

    setBundleQtyError("");

    const parsedInputQty =
      rawQtyStr !== ""
        ? parseFloat(rawQtyStr.replace(/,/g, "")) || 1
        : 0;

    setIsInboundSaving(true);
    try {
    if (effectiveSubMode === "bundle") {
      // ----------------------------------------------------------------------
      // โหมดรับภายใน Bundle: สแกนบาร์โค้ดจาก BAHCH HU ที่เครื่อง CL03, 04, 05, 06
      // เช็คสต็อกเดิม (จำนวนแผ่น และ น้ำหนัก KG) แล้วนำจำนวน/น้ำหนักที่รับเพิ่มครั้งนี้มาบวกเพิ่ม (+)
      // ----------------------------------------------------------------------
      const scannedHu = rawScanned;
      const cleanBundleBatch = bundleBatchInput.trim().toUpperCase();
      const bundleStockInfo = getBundleCurrentStockInfo(scannedHu, cleanBundleBatch);
      const {
        sapMatch,
        existingRec,
        existingQty,
        existingWeightKg,
        certThickness,
        width,
        length,
        description: resolvedDesc,
      } = bundleStockInfo;

      const resolvedBatch =
        cleanBundleBatch ||
        sapMatch?.batch ||
        existingRec?.batch ||
        scannedHu;

      const addedQty = Number(parsedStrictQty.toFixed(2));
      const autoAddedWeightKg = computeInboundWeightWithFallback(
        addedQty,
        certThickness,
        width,
        length,
        existingQty,
        existingWeightKg,
        sapMatch
      );
      const manualBundleWeightNum =
        isBundleWeightManual && bundleWeightInput.trim() !== ""
          ? parseFloat(bundleWeightInput.replace(/,/g, "").trim())
          : NaN;
      const addedWeightKg =
        !Number.isNaN(manualBundleWeightNum) && manualBundleWeightNum >= 0
          ? Number(manualBundleWeightNum.toFixed(3))
          : autoAddedWeightKg;

      const accumulatedQty = Number((existingQty + addedQty).toFixed(2));
      const accumulatedWeightKg = Number((existingWeightKg + addedWeightKg).toFixed(3));
      const hasSapNow = Boolean(sapMatch || existingRec?.hasSapData);
      const prevPendingPreSapQty = existingRec
        ? Number(existingRec.pendingPreSapQty) > 0
          ? Number(existingRec.pendingPreSapQty)
          : !existingRec.hasSapData
          ? Number(existingRec.inboundQty) || 0
          : 0
        : 0;
      const prevPendingPreSapWeight = existingRec
        ? Number(existingRec.pendingPreSapWeightKg) > 0
          ? Number(existingRec.pendingPreSapWeightKg)
          : !existingRec.hasSapData
          ? Number(existingRec.weightKg) || 0
          : 0
        : 0;
      const nextPendingPreSapQty = hasSapNow
        ? 0
        : Number((prevPendingPreSapQty + addedQty).toFixed(2));
      const nextPendingPreSapWeightKg = hasSapNow
        ? 0
        : Number((prevPendingPreSapWeight + addedWeightKg).toFixed(3));

      const saved = await saveRmInboundToCloud({
        id: `RM-HU-${scannedHu}`,
        inboundType: "internal",
        internalSubMode: "bundle",
        sapCategory: "Bundle",
        machine: activeMachine,
        location: cleanLoc,
        storageLocation: sapMatch?.storageLocation || existingRec?.storageLocation || "1101",
        materialNo: sapMatch?.materialNo || existingRec?.materialNo || "-",
        description: resolvedDesc,
        batch: resolvedBatch,
        batchHu: scannedHu,
        certThickness: certThickness || "-",
        width: width || "-",
        length: length || "-",
        grade: sapMatch?.grade || existingRec?.grade || "-",
        unrestricted: accumulatedWeightKg > 0 ? accumulatedWeightKg.toFixed(3) : "0",
        weightKg: accumulatedWeightKg,
        initialWeightKg:
          existingRec && existingRec.initialWeightKg > 0
            ? existingRec.initialWeightKg
            : existingWeightKg > 0
            ? existingWeightKg
            : accumulatedWeightKg,
        inboundQty: accumulatedQty,
        manufacturer: sapMatch?.manufacturer ?? existingRec?.manufacturer ?? "",
        salesDocument: sapMatch?.salesDocument ?? existingRec?.salesDocument ?? "",
        salesItem: sapMatch?.salesItem ?? existingRec?.salesItem ?? "0",
        conditionText: sapMatch?.conditionText ?? existingRec?.conditionText ?? "",
        status: "available",
        hasSapData: hasSapNow,
        pendingPreSapQty: nextPendingPreSapQty,
        pendingPreSapWeightKg: nextPendingPreSapWeightKg,
        isBlocked: isInboundBlocked || Boolean(existingRec?.isBlocked),
        transferDocNo: cleanTransferDoc,
        remark: isInboundBlocked
          ? inboundBlockRemark.trim() || existingRec?.remark || ""
          : existingRec?.remark || "",
        scanTimestamp: timestamp,
        updatedAt: new Date().toISOString(),
      }, { addedQty, addedWeightKg });
      setStockTableType("bundle");

      const savedBlockNote = isInboundBlocked ? inboundBlockRemark.trim() : "";
      const wasMarkedBlock = isInboundBlocked;
      setInboundBarcodeInput("");
      setInboundLocation("");
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(STICKY_RM_LOCATION_KEY);
      }
      setInboundQtyInput("");
      setBundleWeightInput("");
      setIsBundleWeightManual(false);
      setBundleBatchInput("");
      setTransferDocInput("");
      setTransferDocError("");
      setIsInboundBlocked(false);
      setInboundBlockRemark("");
      setTimeout(() => {
        transferDocInputRef.current?.focus();
      }, 60);
      playBeep("success");
      setLastScannedBanner({
        type: "success",
        message: isThai
          ? `${wasMarkedBlock ? "[BLOCK] " : ""}รับภายใน HU สำเร็จ! ใบโอนย้าย: ${saved.transferDocNo || cleanTransferDoc} • เครื่อง ${activeMachine} • BAHCH HU: [${saved.batchHu}] -> ${saved.location}`
          : `${wasMarkedBlock ? "[BLOCK] " : ""}HU Inbound Saved! Doc: ${saved.transferDocNo || cleanTransferDoc} • ${activeMachine} • [${saved.batchHu}] -> ${saved.location}`,
        detail: isThai
          ? `${savedBlockNote ? `หมายเหตุ Block: ${savedBlockNote} • ` : ""}สต๊อกเดิม ${existingQty.toLocaleString()} + เพิ่ม ${addedQty.toLocaleString()} = รวม ${saved.inboundQty.toLocaleString()} แผ่น • น้ำหนักรวม: ${saved.weightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG (+${addedWeightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG)`
          : `${savedBlockNote ? `Block Note: ${savedBlockNote} • ` : ""}Prev ${existingQty} + ${addedQty} = Total ${saved.inboundQty} pcs • Total Weight: ${saved.weightKg} KG (+${addedWeightKg} KG)`,
      });
      showToast(
        isThai
          ? `${wasMarkedBlock ? "[BLOCK] " : ""}รับเข้า Bundle HU ${saved.batchHu} (ใบโอนย้าย ${saved.transferDocNo || cleanTransferDoc}) -> ${saved.location}`
          : `${wasMarkedBlock ? "[BLOCK] " : ""}Saved Bundle HU ${saved.batchHu} (Doc ${saved.transferDocNo || cleanTransferDoc}) -> ${saved.location}`,
        "success"
      );
      onLogTransaction?.(
        `${wasMarkedBlock ? "[BLOCK] " : ""}RM Internal Bundle Inbound HU ${saved.batchHu} (Doc ${saved.transferDocNo || cleanTransferDoc}, Batch ${saved.batch}) +${addedQty} pcs (+${addedWeightKg} KG) => Total ${saved.inboundQty} pcs / ${saved.weightKg} KG from ${activeMachine} -> ${saved.location}${savedBlockNote ? ` | Remark: ${savedBlockNote}` : ""}`,
        saved.batchHu,
        "Completed"
      );
    } else {
      // ----------------------------------------------------------------------
      // โหมดรับภายใน Batch (สแกนด้วย Material No.) หรือ รับภายนอก/คืนคลัง (สแกนด้วย Batch):
      // ยึด Location ตามที่รับเข้าเป็นหลัก (วางแยกหลายกองได้ตาม Location ไม่นำมารวมกัน)
      // บวกเพิ่มเฉพาะเมื่อรับซ้ำที่ Location เดิมเท่านั้น
      // ----------------------------------------------------------------------
      const useMaterialLookup = isInternalMaterialScan;
      const matInfo = useMaterialLookup
        ? getMaterialCurrentStockInfo(rawScanned, cleanLoc, selectedMaterialBatch)
        : null;
      const batchInfo = !useMaterialLookup
        ? getBatchCurrentStockInfo(rawScanned, cleanLoc)
        : null;

      const sapMatch = matInfo ? matInfo.sapMatch : batchInfo!.sapMatch;
      const existingRec = matInfo ? matInfo.existingRec : batchInfo!.existingRec;
      const otherLocationRecs = matInfo
        ? matInfo.otherLocationRecs
        : batchInfo!.otherLocationRecs;
      const existingQty = matInfo ? matInfo.existingQty : batchInfo!.existingQty;
      const existingWeightKg = matInfo
        ? matInfo.existingWeightKg
        : batchInfo!.existingWeightKg;
      const refRec = existingRec || otherLocationRecs[0];

      const resolvedMaterialNo = useMaterialLookup
        ? matInfo!.materialNo && matInfo!.materialNo !== "-"
          ? matInfo!.materialNo
          : rawScanned
        : sapMatch?.materialNo || refRec?.materialNo || "-";

      const resolvedBatch = useMaterialLookup
        ? matInfo!.resolvedBatch || resolvedMaterialNo
        : rawScanned;

      const certThickness =
        pickValidRmDim(
          matInfo?.certThickness,
          batchInfo?.certThickness,
          sapMatch?.certThickness,
          refRec?.certThickness
        ) || "-";
      const width =
        pickValidRmDim(
          matInfo?.width,
          batchInfo?.width,
          sapMatch?.width,
          refRec?.width
        ) || "-";
      const length =
        pickValidRmDim(
          matInfo?.length,
          batchInfo?.length,
          sapMatch?.length,
          refRec?.length
        ) || "-";
      const resolvedDescription =
        pickValidRmDim(
          matInfo?.description,
          batchInfo?.description,
          sapMatch?.description,
          refRec?.description
        ) || "-";
      const resolvedGrade =
        pickValidRmDim(
          matInfo?.grade,
          batchInfo?.grade,
          sapMatch?.grade,
          refRec?.grade
        ) || "-";

      const docIdentityKey =
        useMaterialLookup &&
        resolvedMaterialNo &&
        resolvedMaterialNo !== "-" &&
        resolvedMaterialNo !== resolvedBatch
          ? `${resolvedMaterialNo}__${resolvedBatch}`
          : resolvedBatch;
      const candidateLocDocId = buildRmBatchLocationDocId(docIdentityKey, cleanLoc);
      const hasConflictingActiveId =
        !existingRec &&
        rmStock.some((r) => r.id === candidateLocDocId && r.status !== "issued");
      const targetDocId =
        existingRec?.id ||
        (hasConflictingActiveId
          ? buildRmBatchLocationDocId(docIdentityKey, `${cleanLoc}_${Date.now()}`)
          : candidateLocDocId);

      if (effectiveCategory === "internal") {
        // จำนวนที่สแกนรับเพิ่มใน Location นี้
        const addedQty = parsedInputQty > 0 ? parsedInputQty : 1;
        const addedWeightKg = computeInboundWeightWithFallback(
          addedQty,
          certThickness,
          width,
          length,
          existingQty,
          existingWeightKg,
          sapMatch
        );

        const accumulatedQty = Number((existingQty + addedQty).toFixed(2));
        const accumulatedWeightKg = Number(
          (existingWeightKg + addedWeightKg).toFixed(3)
        );
        const hasSapNow = Boolean(sapMatch || refRec?.hasSapData);

        const saved = await saveRmInboundToCloud(
          {
            id: targetDocId,
            inboundType: "internal",
            internalSubMode: "batch",
            sapCategory: sapMatch?.sapCategory || refRec?.sapCategory || "Batch",
            machine: activeMachine,
            location: cleanLoc,
            storageLocation:
              sapMatch?.storageLocation || refRec?.storageLocation || "2A06",
            materialNo: resolvedMaterialNo,
            description: resolvedDescription,
            batch: resolvedBatch,
            batchHu: sapMatch?.batchHu || refRec?.batchHu || "",
            certThickness,
            width,
            length,
            grade: resolvedGrade,
            unrestricted: accumulatedWeightKg > 0 ? accumulatedWeightKg.toFixed(3) : "0",
            weightKg: accumulatedWeightKg,
            initialWeightKg:
              existingRec && existingRec.initialWeightKg > 0
                ? existingRec.initialWeightKg
                : existingWeightKg > 0
                ? existingWeightKg
                : accumulatedWeightKg,
            inboundQty: accumulatedQty,
            manufacturer: sapMatch?.manufacturer ?? refRec?.manufacturer ?? "",
            salesDocument: sapMatch?.salesDocument ?? refRec?.salesDocument ?? "",
            salesItem: sapMatch?.salesItem ?? refRec?.salesItem ?? "0",
            conditionText: sapMatch?.conditionText ?? refRec?.conditionText ?? "",
            status: "available",
            hasSapData: hasSapNow,
            pendingPreSapQty: 0,
            pendingPreSapWeightKg: 0,
            isBlocked: isInboundBlocked || Boolean(existingRec?.isBlocked),
            transferDocNo: isReturnMode ? "" : cleanTransferDoc,
            remark: isInboundBlocked
              ? inboundBlockRemark.trim() || existingRec?.remark || ""
              : existingRec?.remark || "",
            scanTimestamp: timestamp,
            updatedAt: new Date().toISOString(),
          },
          { addedQty, addedWeightKg, isReturn: isReturnMode }
        );
        const savedBlockNote = isInboundBlocked ? inboundBlockRemark.trim() : "";
        const wasMarkedBlock = isInboundBlocked;
        setInboundBarcodeInput("");
        setInboundQtyInput("");
        setSelectedMaterialBatch("");
        if (!isReturnMode) {
          setTransferDocInput("");
          setTransferDocError("");
        }
        setIsInboundBlocked(false);
        setInboundBlockRemark("");
        setStockTableType("batch");
        if (!isReturnMode) {
          setTimeout(() => transferDocInputRef.current?.focus(), 60);
        } else {
          focusBarcodeInput();
        }

        const displayCodeLabel = useMaterialLookup
          ? saved.batch && saved.batch !== saved.materialNo
            ? `Material No.: [${saved.materialNo}] (Batch: ${saved.batch})`
            : `Material No.: [${saved.materialNo}]`
          : `Batch: [${saved.batch}]`;

        playBeep("success");
        setLastScannedBanner({
          type: "success",
          message: isThai
            ? `${wasMarkedBlock ? "[BLOCK] " : ""}รับภายใน (${activeMachine})${saved.transferDocNo ? ` • ใบโอนย้าย: ${saved.transferDocNo}` : ""} • ${displayCodeLabel} -> กอง ${saved.location}`
            : `${wasMarkedBlock ? "[BLOCK] " : ""}Internal (${activeMachine})${saved.transferDocNo ? ` • Doc: ${saved.transferDocNo}` : ""} ${displayCodeLabel} saved to ${saved.location}`,
          detail: isThai
            ? `${savedBlockNote ? `หมายเหตุ Block: ${savedBlockNote} • ` : ""}กอง ${saved.location}: เดิม ${existingQty.toLocaleString()} + รับเข้า ${addedQty.toLocaleString()} = ${saved.inboundQty.toLocaleString()} แผ่น (${saved.weightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG)${otherLocationRecs.length > 0 ? ` • แยกกองจาก ${otherLocationRecs.map((o) => o.location).join(", ")}` : ""}`
            : `${savedBlockNote ? `Block Note: ${savedBlockNote} • ` : ""}${saved.location}: Prev ${existingQty} + ${addedQty} = ${saved.inboundQty} pcs (${saved.weightKg} KG)`,
        });
        showToast(
          isThai
            ? `${wasMarkedBlock ? "[BLOCK] " : ""}${useMaterialLookup ? `Material ${saved.materialNo}` : `Batch ${saved.batch}`}${saved.transferDocNo ? ` (${saved.transferDocNo})` : ""}: ${saved.inboundQty.toLocaleString()} แผ่น`
            : `${wasMarkedBlock ? "[BLOCK] " : ""}${useMaterialLookup ? `Material ${saved.materialNo}` : `Batch ${saved.batch}`}: ${saved.inboundQty} pcs`,
          "success"
        );
        onLogTransaction?.(
          `${wasMarkedBlock ? "[BLOCK] " : ""}RM Internal (${activeMachine}) Inbound${saved.transferDocNo ? ` Doc ${saved.transferDocNo}` : ""} Material ${saved.materialNo} / Batch ${saved.batch} (+${addedQty} -> Total ${saved.inboundQty} at ${saved.location})${savedBlockNote ? ` | Remark: ${savedBlockNote}` : ""}`,
          saved.materialNo !== "-" ? saved.materialNo : saved.batch,
          "Completed"
        );
      } else {
        // โหมดรับภายนอก: ยึด Location ตามที่รับเข้าเป็นหลัก (แยกกองตาม Location)
        const cleanVendor = externalVendorInput.trim();
        const { addedQty, addedWeightKg } = computeExternalAddition(
          externalQtyInput,
          externalWeightInput,
          certThickness,
          width,
          length
        );

        const accumulatedQty = Number((existingQty + addedQty).toFixed(2));
        const accumulatedWeightKg = Number((existingWeightKg + addedWeightKg).toFixed(3));

        const resolvedVendor =
          cleanVendor || sapMatch?.manufacturer || refRec?.manufacturer || "";
        const hasSapNow = Boolean(sapMatch || refRec?.hasSapData);

        const saved = await saveRmInboundToCloud({
          id: targetDocId,
          inboundType: "external",
          internalSubMode: "batch",
          sapCategory: sapMatch?.sapCategory || refRec?.sapCategory || "Batch",
          machine: activeMachine,
          location: cleanLoc,
          storageLocation:
            sapMatch?.storageLocation || refRec?.storageLocation || "2A06",
          materialNo: resolvedMaterialNo,
          description: resolvedDescription,
          batch: resolvedBatch,
          batchHu: sapMatch?.batchHu || refRec?.batchHu || "",
          certThickness,
          width,
          length,
          grade: resolvedGrade,
          unrestricted: accumulatedWeightKg > 0 ? accumulatedWeightKg.toFixed(3) : "0",
          weightKg: accumulatedWeightKg,
          initialWeightKg:
            existingRec && existingRec.initialWeightKg > 0
              ? existingRec.initialWeightKg
              : existingWeightKg > 0
              ? existingWeightKg
              : accumulatedWeightKg,
          inboundQty: accumulatedQty,
          manufacturer: resolvedVendor,
          salesDocument: sapMatch?.salesDocument ?? refRec?.salesDocument ?? "",
          salesItem: sapMatch?.salesItem ?? refRec?.salesItem ?? "0",
          conditionText: sapMatch?.conditionText ?? refRec?.conditionText ?? "",
          status: "available",
          hasSapData: hasSapNow,
          pendingPreSapQty: 0,
          pendingPreSapWeightKg: 0,
          scanTimestamp: timestamp,
          updatedAt: new Date().toISOString(),
        }, { addedQty, addedWeightKg });
        setInboundBarcodeInput("");
        setStockTableType("batch");

        setExternalQtyInput("");
        setExternalWeightInput("");
        focusBarcodeInput();

        playBeep("success");
        setLastScannedBanner({
          type: "success",
          message: isThai
            ? `รับภายนอกสำเร็จ! • Batch: [${saved.batch}] -> กอง ${saved.location}`
            : `External Inbound Batch [${saved.batch}] saved to ${saved.location}`,
          detail: isThai
            ? `${saved.manufacturer ? `Vendor: ${saved.manufacturer} • ` : ""}กอง ${saved.location}: เดิม ${existingQty.toLocaleString()} + รับเข้า ${addedQty.toLocaleString()} = ${saved.inboundQty.toLocaleString()} แผ่น (${saved.weightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG)`
            : `${saved.manufacturer ? `Vendor: ${saved.manufacturer} • ` : ""}${saved.location}: ${saved.inboundQty} pcs (${saved.weightKg} KG)`,
        });
        showToast(
          isThai
            ? `รับภายนอก Batch ${saved.batch} (${saved.location}): ${saved.inboundQty.toLocaleString()} แผ่น`
            : `External Batch ${saved.batch} (${saved.location}): ${saved.inboundQty} pcs`,
          "success"
        );
        onLogTransaction?.(
          `RM External Batch Inbound ${saved.batch}${saved.manufacturer ? ` [Vendor: ${saved.manufacturer}]` : ""} (+${addedQty} pcs / +${addedWeightKg} KG -> ${saved.inboundQty} pcs at ${saved.location})`,
          saved.batch,
          "Completed"
        );
      }
    }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      playBeep("warning");
      setLastScannedBanner({
        type: "error",
        message: isThai
          ? `ไม่สามารถบันทึกรายการรับเข้าได้ กรุณาลองใหม่อีกครั้ง`
          : `Failed to save inbound record. Please try again.`,
        detail: msg,
      });
      showToast(
        isThai ? `บันทึกไม่สำเร็จ: ${msg}` : `Save failed: ${msg}`,
        "error"
      );
    } finally {
      setIsInboundSaving(false);
    }
  };

  // ============================================================================
  // SAP Excel / CSV File Upload & Paste Import Handlers
  // ============================================================================
  const openSapUploadModal = (category: RmSapCategory) => {
    setSapUploadCategory(category);
    setSapUploadType(category === "Bundle" ? "bundle" : "batch");
    setSapRawText("");
    setIsSapModalOpen(true);
  };

  const handleSapFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const firstSheetName = wb.SheetNames[0];
      if (!firstSheetName) return;
      const ws = wb.Sheets[firstSheetName];
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        raw: true,
        defval: "",
      });
      const formatExcelCell = (cell: unknown): string => {
        if (cell === null || cell === undefined) return "";
        if (typeof cell === "number") {
          if (!Number.isFinite(cell)) return "";
          if (Number.isInteger(cell)) {
            return cell.toLocaleString("en-US", {
              useGrouping: false,
              maximumFractionDigits: 0,
            });
          }
          return String(cell);
        }
        return String(cell).replace(/[\r\n\t]+/g, " ").trim();
      };
      const tsv = aoa
        .map((row) => (Array.isArray(row) ? row.map(formatExcelCell).join("\t") : ""))
        .filter((line) => line.replace(/\s+/g, "").length > 0)
        .join("\n");
      setSapRawText(tsv);
      showToast(
        isThai
          ? `อ่านไฟล์ ${file.name} สำเร็จ`
          : `Loaded ${file.name}`,
        "info"
      );
    } catch {
      showToast(
        isThai ? "ไม่สามารถอ่านไฟล์ Excel/CSV ได้" : "Failed to read file",
        "error"
      );
    } finally {
      if (sapFileInputRef.current) sapFileInputRef.current.value = "";
    }
  };

  const resolveSapItemCategory = (item: RmSapMasterItem): RmSapCategory => {
    if (item.sapCategory) return item.sapCategory;
    const itemType = item.sapType || (item.batchHu ? "bundle" : "batch");
    return itemType === "bundle" ? "Bundle" : "Batch";
  };

  const handleConfirmSapImport = async () => {
    if (parsedSapPreview.length === 0) {
      showToast(
        isThai ? "ไม่พบข้อมูล SAP ในตารางที่วาง" : "No valid SAP rows found",
        "warning"
      );
      return;
    }
    setIsSapSaving(true);
    try {
      // Keep items of all OTHER sapCategories so Batch, VM, AB, STL, ฝาก, and Bundle uploads don't overwrite each other
      const preservedOtherItems = rmSapItems.filter(
        (item) => resolveSapItemCategory(item) !== sapUploadCategory
      );
      const combinedSapItems = [...preservedOtherItems, ...parsedSapPreview];
      await saveRmSapChunksToCloud(combinedSapItems, undefined, rmStock);
      playBeep("success");
      showToast(
        isThai
          ? `อัปโหลดสต๊อก SAP (${sapUploadCategory}) จำนวน ${parsedSapPreview.length.toLocaleString()} รายการ สำเร็จ!`
          : `Uploaded ${parsedSapPreview.length.toLocaleString()} SAP (${sapUploadCategory}) items!`,
        "success"
      );
      setIsSapModalOpen(false);
      setSapRawText("");
    } finally {
      setIsSapSaving(false);
    }
  };

  // Count of uploaded SAP rows per category
  const sapCountByCategory = useMemo(() => {
    const counts: Record<RmSapCategory, number> = {
      Batch: 0,
      VM: 0,
      AB: 0,
      STL: 0,
      ฝาก: 0,
      Bundle: 0,
    };
    rmSapItems.forEach((item) => {
      const cat = resolveSapItemCategory(item);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [rmSapItems]);

  // ============================================================================
  // Filtered Records for Inbound Tables (gated to inbound tab only)
  // ============================================================================
  const filteredInternalBatchRecords = useMemo(() => {
    if (activeMode !== "inbound") return [];
    const q = inboundSearch.trim().toLowerCase();
    return rmStock.filter((r) => {
      if (r.inboundType !== "internal" || r.internalSubMode !== "batch") return false;
      if (!q) return true;
      return `${r.transferDocNo || ""} ${r.storageLocation} ${r.location} ${r.materialNo} ${r.description} ${r.batch} ${r.grade} ${r.manufacturer} ${r.machine}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeMode, rmStock, inboundSearch]);

  const filteredInternalBundleRecords = useMemo(() => {
    if (activeMode !== "inbound") return [];
    const q = inboundSearch.trim().toLowerCase();
    return rmStock.filter((r) => {
      if (r.inboundType !== "internal" || r.internalSubMode !== "bundle") return false;
      if (!q) return true;
      return `${r.transferDocNo || ""} ${r.location} ${r.batch} ${r.batchHu} ${r.description} ${r.machine}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeMode, rmStock, inboundSearch]);

  const filteredExternalRecords = useMemo(() => {
    if (activeMode !== "inbound") return [];
    const q = inboundSearch.trim().toLowerCase();
    return rmStock.filter((r) => {
      if (r.inboundType !== "external") return false;
      if (!q) return true;
      return `${r.storageLocation} ${r.location} ${r.materialNo} ${r.description} ${r.batch} ${r.grade} ${r.manufacturer}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeMode, rmStock, inboundSearch]);

  // ============================================================================
  // SAP vs Scanned Comparison Datasets for หน้า "สต๊อก", "จ่ายออก", และ "Layout 3D"
  // ============================================================================
  const needsStockComparison =
    activeMode === "stock_balance" ||
    activeMode === "operator_receive" ||
    activeMode === "layout_3d";

  const batchStockComparison = useMemo(() => {
    if (!needsStockComparison) return [];
    const normKey = (val: string | undefined | null) =>
      String(val || "")
        .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
        .trim()
        .toUpperCase();

    const sapBatchItems = rmSapItems.filter(
      (i) => (i.sapType || (i.batchHu ? "bundle" : "batch")) === "batch"
    );
    const scannedByMatBatchMap = new Map<string, RmStockRecord[]>();
    const scannedLegacyBatchMap = new Map<string, RmStockRecord[]>();
    const scannedByMatOnlyMap = new Map<string, RmStockRecord[]>();
    const issuedMatBatchSet = new Set<string>();
    const issuedLegacyBatchSet = new Set<string>();
    rmStock.forEach((r) => {
      if (r.internalSubMode !== "bundle" && r.batch) {
        const rBatch = normKey(r.batch);
        const rMat = normKey(r.materialNo);
        const hasRealMat = Boolean(rMat && rMat !== "-");
        if (r.status !== "issued") {
          if (hasRealMat) {
            const mbKey = `${rMat}::${rBatch}`;
            const mbList = scannedByMatBatchMap.get(mbKey) || [];
            mbList.push(r);
            scannedByMatBatchMap.set(mbKey, mbList);

            if (rBatch === rMat) {
              const moList = scannedByMatOnlyMap.get(rMat) || [];
              moList.push(r);
              scannedByMatOnlyMap.set(rMat, moList);
            }
          } else {
            const legList = scannedLegacyBatchMap.get(rBatch) || [];
            legList.push(r);
            scannedLegacyBatchMap.set(rBatch, legList);
          }
        } else {
          if (hasRealMat) {
            issuedMatBatchSet.add(`${rMat}::${rBatch}`);
          } else {
            issuedLegacyBatchSet.add(rBatch);
          }
        }
      }
    });

    const consumedScanIds = new Set<string>();
    const rows: Array<{
      key: string;
      recordId?: string;
      sapCategory: RmSapBatchCategory;
      compareStatus: "matched" | "unscanned" | "no_sap";
      inboundType: RmInboundCategory | null;
      scannedLocation: string;
      machine: string;
      storageLocation: string;
      materialNo: string;
      description: string;
      batch: string;
      certThickness: string;
      width: string;
      length: string;
      grade: string;
      qtyDisplay: string;
      qtyNum: number;
      weightKg: number;
      sapQtyNum: number | null;
      sapWeightKg: number | null;
      scannedQtyNum: number | null;
      scannedWeightKg: number | null;
      batchTotalScannedQty?: number;
      batchTotalScannedWeightKg?: number;
      stackHeight: number;
      manufacturer: string;
      salesDocument: string;
      salesItem: string;
      conditionText: string;
      isBlocked?: boolean;
      blockedQty?: number;
      blockRemark?: string;
    }> = [];

    const buildScannedMetrics = (
      scanned: RmStockRecord,
      certThickness: string,
      width: string,
      length: string,
      sapBaseQty: number,
      sapResolvedWeight: number,
      singleUnissuedFallback: boolean
    ) => {
      const isScannedExternal = scanned.inboundType === "external";
      const isPartiallyIssued = Boolean(scanned.issuedAt);
      const scannedQtyRaw = Number(scanned.inboundQty) || 0;

      let weightKg = 0;
      if (isPartiallyIssued) {
        weightKg = Number((Number(scanned.weightKg) || 0).toFixed(3));
      } else if (scanned.weightKg > 0) {
        weightKg = isScannedExternal
          ? Number(scanned.weightKg.toFixed(3))
          : resolveRmRowWeightKg(scanned.weightKg, certThickness, width, length);
      } else if (scannedQtyRaw > 0) {
        const calcW = calculateRmFormulaWeightKg(
          scannedQtyRaw,
          certThickness,
          width,
          length
        );
        weightKg =
          calcW > 0
            ? calcW
            : sapBaseQty > 0 && sapResolvedWeight > 0
            ? Number(((sapResolvedWeight / sapBaseQty) * scannedQtyRaw).toFixed(3))
            : 0;
      } else if (singleUnissuedFallback && sapResolvedWeight > 0) {
        weightKg = sapResolvedWeight;
      }

      const formulaQty = calculateRmQtyFromWeightKg(
        weightKg,
        certThickness,
        width,
        length
      );
      const qtyNum =
        scannedQtyRaw > 0
          ? isPartiallyIssued || isExternalOrZeroWeight(isScannedExternal, scanned.weightKg)
            ? scannedQtyRaw
            : formulaQty > 0
            ? formulaQty
            : scannedQtyRaw
          : singleUnissuedFallback
          ? sapBaseQty
          : 0;

      return { qtyNum, weightKg };
    };

    const isExternalOrZeroWeight = (isExt: boolean, rawWeight: number) =>
      isExt || !(Number(rawWeight) > 0);

    // 1. All SAP Batch rows (Batch, VM, AB, STL, ฝาก) — match by (Material No. + Batch) first so distinct Materials sharing a Batch never collide
    sapBatchItems.forEach((sap, idx) => {
      const normBatch = normKey(sap.batch);
      if (!normBatch) return;
      const normMat = normKey(sap.materialNo);
      const hasSapMat = Boolean(normMat && normMat !== "-");

      const exactMatches = hasSapMat
        ? scannedByMatBatchMap.get(`${normMat}::${normBatch}`) || []
        : [];
      const legacyBatchMatches = scannedLegacyBatchMap.get(normBatch) || [];
      const preSapMatMatches =
        exactMatches.length === 0 && hasSapMat
          ? scannedByMatOnlyMap.get(normMat) || []
          : [];

      const seenCandidateIds = new Set<string>();
      const scannedList = [...exactMatches, ...legacyBatchMatches, ...preSapMatMatches].filter(
        (r) => {
          if (consumedScanIds.has(r.id) || seenCandidateIds.has(r.id)) return false;
          seenCandidateIds.add(r.id);
          return true;
        }
      );

      // ถ้าตัดสต๊อกจ่ายออกหมดแล้ว (status === "issued") และไม่มีรายการ active ใหม่ ให้ซ่อนออกจากหน้าสต๊อก
      const isIssuedForRow =
        (hasSapMat && issuedMatBatchSet.has(`${normMat}::${normBatch}`)) ||
        issuedLegacyBatchSet.has(normBatch);
      if (scannedList.length === 0 && isIssuedForRow) return;

      const cat =
        sap.sapCategory && sap.sapCategory !== "Bundle" ? sap.sapCategory : "Batch";

      if (scannedList.length === 0) {
        const certThickness = sap.certThickness || "-";
        const width = sap.width || "-";
        const length = sap.length || "-";
        const { sapQty: sapBaseQty, sapWeightKg: sapResolvedWeight } =
          resolveRmSapBatchQtyAndWeight(sap, certThickness, width, length);
        const qtyNum = sapBaseQty;
        const weightKg = sapResolvedWeight;
        const qtyDisplay =
          qtyNum > 0
            ? qtyNum.toLocaleString(undefined, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              })
            : "0";
        const stackHeight = calculateRmStackHeight(qtyNum, certThickness);

        rows.push({
          key: `SAP-BATCH-${cat}-${normBatch}-${idx}`,
          sapCategory: cat,
          compareStatus: "unscanned",
          inboundType: null,
          scannedLocation: "",
          machine: "",
          storageLocation: sap.storageLocation || "2A06",
          materialNo: sap.materialNo || "-",
          description: sap.description || "-",
          batch: normBatch,
          certThickness,
          width,
          length,
          grade: sap.grade || "-",
          qtyDisplay,
          qtyNum,
          weightKg,
          sapQtyNum: sapBaseQty,
          sapWeightKg: sapResolvedWeight,
          scannedQtyNum: null,
          scannedWeightKg: null,
          stackHeight,
          manufacturer: sap.manufacturer || "",
          salesDocument: sap.salesDocument ?? "",
          salesItem: sap.salesItem ?? "0",
          conditionText: sap.conditionText ?? "",
        });
        return;
      }

      const computedPerLocation = scannedList.map((scanned) => {
        consumedScanIds.add(scanned.id);
        const certThickness = sap.certThickness || scanned.certThickness || "-";
        const width = sap.width || scanned.width || "-";
        const length = sap.length || scanned.length || "-";
        const { sapQty: sapBaseQty, sapWeightKg: sapResolvedWeight } =
          resolveRmSapBatchQtyAndWeight(sap, certThickness, width, length);
        const { qtyNum, weightKg } = buildScannedMetrics(
          scanned,
          certThickness,
          width,
          length,
          sapBaseQty,
          sapResolvedWeight,
          scannedList.length === 1 && !scanned.issuedAt
        );
        return {
          scanned,
          certThickness,
          width,
          length,
          sapBaseQty,
          sapResolvedWeight,
          qtyNum,
          weightKg,
        };
      });

      const batchTotalScannedQty = Number(
        computedPerLocation.reduce((sum, x) => sum + x.qtyNum, 0).toFixed(2)
      );
      const batchTotalScannedWeightKg = Number(
        computedPerLocation.reduce((sum, x) => sum + x.weightKg, 0).toFixed(3)
      );

      computedPerLocation.forEach((entry, locIdx) => {
        const {
          scanned,
          certThickness,
          width,
          length,
          sapBaseQty,
          sapResolvedWeight,
          qtyNum,
          weightKg,
        } = entry;
        const qtyDisplay =
          qtyNum > 0
            ? qtyNum.toLocaleString(undefined, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              })
            : "0";
        const stackHeight = calculateRmStackHeight(qtyNum, certThickness);

        rows.push({
          key: `SAP-BATCH-${cat}-${normBatch}-${idx}-${scanned.id}`,
          recordId: scanned.id,
          sapCategory: cat,
          compareStatus: "matched",
          inboundType: scanned.inboundType,
          scannedLocation: scanned.location || "",
          machine: scanned.machine || "",
          storageLocation: sap.storageLocation || scanned.storageLocation || "2A06",
          materialNo: sap.materialNo || scanned.materialNo || "-",
          description: sap.description || scanned.description || "-",
          batch: normBatch,
          certThickness,
          width,
          length,
          grade: sap.grade || scanned.grade || "-",
          qtyDisplay,
          qtyNum,
          weightKg,
          sapQtyNum: locIdx === 0 ? sapBaseQty : null,
          sapWeightKg: locIdx === 0 ? sapResolvedWeight : null,
          scannedQtyNum: qtyNum,
          scannedWeightKg: weightKg,
          batchTotalScannedQty,
          batchTotalScannedWeightKg,
          stackHeight,
          manufacturer: sap.manufacturer || scanned.manufacturer || "",
          salesDocument: sap.salesDocument ?? scanned.salesDocument ?? "",
          salesItem: sap.salesItem ?? scanned.salesItem ?? "0",
          conditionText: sap.conditionText ?? scanned.conditionText ?? "",
          isBlocked: Boolean(scanned.isBlocked),
          blockedQty: getRmBlockedQty(scanned, qtyNum),
          blockRemark: scanned.remark || "",
        });
      });
    });

    // 2. Scanned Batch rows that are NOT in SAP Batch table (emit every active record/location)
    const noSapRows: typeof rows = [];
    rmStock.forEach((r) => {
      if (r.internalSubMode === "bundle" || r.status === "issued") return;
      if (consumedScanIds.has(r.id)) return;
      const normBatch =
        (r.batch || "").trim().toUpperCase() ||
        (r.materialNo || "").trim().toUpperCase();
      if (!normBatch) return;
      consumedScanIds.add(r.id);

      const cat =
        r.sapCategory && r.sapCategory !== "Bundle" ? r.sapCategory : "Batch";
      const certThickness = r.certThickness || "-";
      const width = r.width || "-";
      const length = r.length || "-";

      // 1) หาน้ำหนัก (weightKg) — กรณีรับเข้าก่อนอัปโหลด SAP (ยังไม่มีขนาดแผ่นและน้ำหนัก=0) ไม่นำจำนวนแผ่นไปแสดงเป็นน้ำหนัก KG
      const isExternalRec = r.inboundType === "external";
      const isPartiallyIssued = Boolean(r.issuedAt);
      const weightFromQty =
        r.inboundQty > 0
          ? calculateRmFormulaWeightKg(r.inboundQty, certThickness, width, length)
          : 0;
      const weightKg = isPartiallyIssued
        ? Number((Number(r.weightKg) || 0).toFixed(3))
        : r.weightKg > 0
        ? isExternalRec
          ? Number(r.weightKg.toFixed(3))
          : resolveRmRowWeightKg(r.weightKg, certThickness, width, length)
        : weightFromQty > 0
        ? weightFromQty
        : 0;

      // 2) หาจำนวน = น้ำหนัก ÷ หนา Certificated. ÷ กว้าง ÷ ยาว ÷ 0.00000785
      //    (สำหรับรับภายนอกหรือรายการที่จ่ายออกบางส่วนหรือยังไม่มี SAP ให้ยึดจำนวนแผ่นที่รับเข้าจริง)
      const formulaQty = calculateRmQtyFromWeightKg(
        weightKg,
        certThickness,
        width,
        length
      );
      const qtyNum = isPartiallyIssued
        ? Number(r.inboundQty) || 0
        : isExternalRec && r.inboundQty > 0
        ? r.inboundQty
        : formulaQty > 0
        ? formulaQty
        : Number(r.inboundQty) || 0;
      const qtyDisplay =
        qtyNum > 0
          ? qtyNum.toLocaleString(undefined, {
              minimumFractionDigits: 0,
              maximumFractionDigits: 2,
            })
          : "0";

      // 3) ความสูงของกอง = จำนวน × หนา Certificated.
      const stackHeight = calculateRmStackHeight(qtyNum, certThickness);

      noSapRows.push({
        key: `SCAN-BATCH-${r.id}`,
        recordId: r.id,
        sapCategory: cat,
        compareStatus: r.hasSapData ? "matched" : "no_sap",
        inboundType: r.inboundType,
        scannedLocation: r.location || "-",
        machine: r.machine || "",
        storageLocation: r.storageLocation || "-",
        materialNo: r.materialNo || "-",
        description: r.description || "-",
        batch: normBatch,
        certThickness,
        width,
        length,
        grade: r.grade || "-",
        qtyDisplay,
        qtyNum,
        weightKg,
        sapQtyNum: null,
        sapWeightKg: null,
        scannedQtyNum: qtyNum,
        scannedWeightKg: weightKg,
        stackHeight,
        manufacturer: r.manufacturer && r.manufacturer !== "-" ? r.manufacturer : "",
        salesDocument: r.salesDocument ?? "",
        salesItem: r.salesItem ?? "0",
        conditionText: r.conditionText ?? "",
        isBlocked: Boolean(r.isBlocked),
        blockedQty: getRmBlockedQty(r, qtyNum),
        blockRemark: r.remark || "",
      });
    });

    // จัดลำดับให้รายการที่สแกนรับเข้าแล้ว (ไม่มีใน SAP / สแกนแล้ว) แสดงด้านบนสุดก่อนรายการรอสแกนจาก SAP
    const matchedRows = rows.filter((row) => row.compareStatus === "matched");
    const unscannedRows = rows.filter((row) => row.compareStatus === "unscanned");
    return [...noSapRows, ...matchedRows, ...unscannedRows];
  }, [needsStockComparison, rmSapItems, rmStock]);

  const categoryFilteredBatchStock = useMemo(() => {
    if (stockBatchCategoryFilter === "ALL") return batchStockComparison;
    return batchStockComparison.filter((r) => r.sapCategory === stockBatchCategoryFilter);
  }, [batchStockComparison, stockBatchCategoryFilter]);

  const handleOpenBlockModal = useCallback(
    (
      row: {
        recordId?: string;
        batch: string;
        batchHu?: string;
        scannedLocation?: string;
        qtyNum?: number;
        inboundQty?: number;
        blockedQty?: number;
        blockRemark?: string;
      },
      kind: "batch" | "bundle",
      mode: "block" | "unblock"
    ) => {
      if (!row.recordId || isSavingBlock) return;
      const linkedRec = rmStock.find((rec) => rec.id === row.recordId);
      const displayQty = kind === "bundle" ? Number(row.inboundQty) || 0 : Number(row.qtyNum) || 0;
      const storedQty = Number(linkedRec?.inboundQty) || 0;
      const totalQty = Math.max(0, storedQty > 0 ? storedQty : displayQty);
      const currentBlockedQty = Math.max(
        0,
        Number(
          linkedRec
            ? getRmBlockedQty(linkedRec, totalQty)
            : row.blockedQty || 0
        )
      );
      const code =
        kind === "bundle" && row.batchHu && row.batchHu !== "-"
          ? row.batchHu
          : row.batch;
      const defaultQty =
        mode === "unblock"
          ? currentBlockedQty > 0
            ? currentBlockedQty
            : totalQty
          : currentBlockedQty > 0
          ? currentBlockedQty
          : totalQty > 0
          ? Math.min(1, totalQty)
          : 1;

      setBlockQtyInput(String(defaultQty));
      setBlockRemarkInput(mode === "block" ? row.blockRemark || "" : "");
      setBlockModalState({
        recordId: row.recordId,
        kind,
        code,
        location: row.scannedLocation || "-",
        totalQty,
        currentBlockedQty,
        blockRemark: row.blockRemark || linkedRec?.remark || "",
        mode,
      });
    },
    [isSavingBlock, rmStock]
  );

  const handleSubmitBlockModal = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!blockModalState || isSavingBlock) return;
      const parsedQty = Number(
        (parseFloat(blockQtyInput.replace(/,/g, "")) || 0).toFixed(2)
      );
      const maxQty =
        blockModalState.mode === "unblock"
          ? blockModalState.currentBlockedQty > 0
            ? blockModalState.currentBlockedQty
            : blockModalState.totalQty
          : blockModalState.totalQty;

      if (parsedQty <= 0) {
        showToast(
          isThai
            ? "กรุณาระบุจำนวนมากกว่า 0 แผ่น"
            : "Please enter a quantity greater than 0",
          "warning"
        );
        return;
      }
      if (maxQty > 0 && parsedQty > maxQty + 0.0001) {
        showToast(
          isThai
            ? `ระบุได้สูงสุด ${maxQty.toLocaleString()} แผ่น`
            : `Maximum allowed is ${maxQty.toLocaleString()}`,
          "warning"
        );
        return;
      }

      setIsSavingBlock(true);
      try {
        if (blockModalState.mode === "block") {
          const updated = await blockRmStockInCloud({
            recordId: blockModalState.recordId,
            blockedQty: parsedQty,
            blockRemark: blockRemarkInput.trim(),
            mode: "set",
          });
          if (updated) {
            onLogTransaction?.(
              "RM_BLOCK",
              `${blockModalState.code} (${parsedQty}/${blockModalState.totalQty})`,
              "SUCCESS"
            );
            showToast(
              isThai
                ? `บันทึก BLOCK ${blockModalState.code} จำนวน ${parsedQty.toLocaleString()} แผ่นเรียบร้อยแล้ว`
                : `Blocked ${parsedQty.toLocaleString()} pcs of ${blockModalState.code}`,
              "success"
            );
            setBlockModalState(null);
          } else {
            showToast(
              isThai ? "ไม่พบรายการสต๊อกที่ต้องการ BLOCK" : "Stock record not found",
              "warning"
            );
          }
        } else {
          const isFullRelease =
            maxQty > 0 && parsedQty >= maxQty - 0.0001;
          const updated = await unblockRmStockInCloud({
            recordId: blockModalState.recordId,
            unblockRemark: blockRemarkInput.trim(),
            unblockQty: isFullRelease ? undefined : parsedQty,
          });
          if (updated) {
            onLogTransaction?.(
              "RM_UNBLOCK",
              `${blockModalState.code} (-${parsedQty})`,
              "SUCCESS"
            );
            showToast(
              isThai
                ? isFullRelease
                  ? `ปลด BLOCK ${blockModalState.code} ทั้งหมดเรียบร้อยแล้ว`
                  : `ปลด BLOCK ${blockModalState.code} จำนวน ${parsedQty.toLocaleString()} แผ่นเรียบร้อยแล้ว`
                : isFullRelease
                ? `Unblocked all of ${blockModalState.code}`
                : `Unblocked ${parsedQty.toLocaleString()} pcs of ${blockModalState.code}`,
              "success"
            );
            setBlockModalState(null);
          } else {
            showToast(
              isThai
                ? "ไม่พบรายการสต๊อกที่ต้องการปลด BLOCK"
                : "Stock record not found",
              "warning"
            );
          }
        }
      } finally {
        setIsSavingBlock(false);
      }
    },
    [
      blockModalState,
      blockQtyInput,
      blockRemarkInput,
      isSavingBlock,
      isThai,
      onLogTransaction,
    ]
  );

  const filteredBatchStockComparison = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return categoryFilteredBatchStock.filter((r) => {
      if (stockCompareFilter === "blocked") {
        if (!r.isBlocked) return false;
      } else if (stockCompareFilter !== "ALL" && r.compareStatus !== stockCompareFilter) {
        return false;
      }
      if (!q) return true;
      const inboundLabel =
        r.inboundType === "internal"
          ? "รับภายใน internal"
          : r.inboundType === "external"
          ? "รับภายนอก external"
          : "";
      return `${r.sapCategory} ${inboundLabel} ${r.machine} ${r.scannedLocation} ${r.storageLocation} ${r.materialNo} ${r.description} ${r.batch} ${r.grade} ${r.manufacturer} ${r.salesDocument} ${r.conditionText} ${r.isBlocked ? "block" : ""} ${r.blockRemark || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [categoryFilteredBatchStock, stockSearch, stockCompareFilter]);

  const bundleStockComparison = useMemo(() => {
    if (!needsStockComparison) return [];
    const sapBundleItems = rmSapItems.filter(
      (i) => (i.sapType || (i.batchHu ? "bundle" : "batch")) === "bundle"
    );

    const hasDim = (v?: string | null) => Boolean(v && v.trim() && v.trim() !== "-");
    const pickDim = (...vals: Array<string | undefined | null>) => {
      for (const v of vals) {
        if (hasDim(v)) return v!.trim();
      }
      return "-";
    };

    // Index dimensions (หนา Certificated. / กว้าง / ยาว) by Batch across all uploaded SAP items
    // so Bundle rows can also inherit col E/F/G dimensions uploaded under Batch/VM/AB/STL/ฝาก
    const sapDimsByBatch = new Map<
      string,
      { certThickness: string; width: string; length: string }
    >();
    rmSapItems.forEach((item) => {
      const bKey = (item.batch || "").trim().toUpperCase();
      if (!bKey) return;
      if (hasDim(item.certThickness) || hasDim(item.width) || hasDim(item.length)) {
        const prev = sapDimsByBatch.get(bKey);
        sapDimsByBatch.set(bKey, {
          certThickness: pickDim(prev?.certThickness, item.certThickness),
          width: pickDim(prev?.width, item.width),
          length: pickDim(prev?.length, item.length),
        });
      }
    });

    const scannedByHu = new Map<string, RmStockRecord>();
    const scannedByBatch = new Map<string, RmStockRecord[]>();
    const issuedBundleHuSet = new Set<string>();
    const issuedBundleBatchSet = new Set<string>();
    rmStock.forEach((r) => {
      if (r.internalSubMode === "bundle") {
        const cleanHu = normalizeRmHuCandidate(r.batchHu || "").toUpperCase();
        const cleanBatch = (r.batch || "").trim().toUpperCase();
        if (r.status !== "issued") {
          if (cleanHu) {
            scannedByHu.set(cleanHu, r);
          }
          if (cleanBatch) {
            const list = scannedByBatch.get(cleanBatch) || [];
            list.push(r);
            scannedByBatch.set(cleanBatch, list);
          }
        } else {
          if (cleanHu) {
            issuedBundleHuSet.add(cleanHu);
          } else if (cleanBatch) {
            issuedBundleBatchSet.add(cleanBatch);
          }
        }
      }
    });

    const consumedScanIds = new Set<string>();
    const rows: Array<{
      key: string;
      recordId?: string;
      compareStatus: "matched" | "unscanned" | "no_sap";
      inboundType: RmInboundCategory | null;
      scannedLocation: string;
      machine: string;
      batch: string;
      batchHu: string;
      inboundQty: number;
      weightKg: number;
      sapQtyNum: number | null;
      sapWeightKg: number | null;
      scannedQtyNum: number | null;
      scannedWeightKg: number | null;
      description: string;
      thickness: string;
      width: string;
      length: string;
      isBlocked?: boolean;
      blockedQty?: number;
      blockRemark?: string;
    }> = [];

    sapBundleItems.forEach((sap, idx) => {
      const normBatch = (sap.batch || "").trim().toUpperCase();
      const rawSapHu = normalizeRmHuCandidate(sap.batchHu || "").toUpperCase();
      // BAHCH HU must start with 10 and contain digits only (e.g. 1010144701); never copy Batch
      const validSapHu = isValidRmBatchHu(rawSapHu) ? rawSapHu : "";

      if (!normBatch && !validSapHu) return;

      let scanned: RmStockRecord | undefined;
      if (validSapHu) {
        scanned = scannedByHu.get(validSapHu);
      }
      if (!scanned && normBatch) {
        const candidates = scannedByBatch.get(normBatch) || [];
        scanned = candidates.find((c) => !consumedScanIds.has(c.id));
      }
      if (!scanned) {
        if (
          (validSapHu && issuedBundleHuSet.has(validSapHu)) ||
          (!validSapHu && normBatch && issuedBundleBatchSet.has(normBatch))
        ) {
          return;
        }
      }
      if (scanned) {
        consumedScanIds.add(scanned.id);
      }

      const scannedHu = normalizeRmHuCandidate(scanned?.batchHu || "").toUpperCase();
      const resolvedHu = validSapHu || scannedHu || "";
      const resolvedBatch = normBatch || (scanned?.batch || "").trim().toUpperCase() || "-";
      const resolvedDescription = sap.description || scanned?.description || "-";
      const descDims = parseMaterialDescriptionDimensions(resolvedDescription);
      const batchSapDims =
        resolvedBatch && resolvedBatch !== "-"
          ? sapDimsByBatch.get(resolvedBatch)
          : undefined;
      const resolvedThickness = pickDim(
        sap.certThickness,
        scanned?.certThickness,
        batchSapDims?.certThickness,
        descDims.thickness
      );
      const resolvedWidth = pickDim(
        sap.width,
        scanned?.width,
        batchSapDims?.width,
        descDims.width
      );
      const resolvedLength = pickDim(
        sap.length,
        scanned?.length,
        batchSapDims?.length,
        descDims.length
      );

      const needsBundlePreSapLiveMerge = Boolean(
        scanned &&
          (!scanned.hasSapData ||
            (Number(scanned.pendingPreSapQty) || 0) > 0 ||
            (Number(scanned.pendingPreSapWeightKg) || 0) > 0)
      );

      const sapUnrestrNum =
        parseFloat(String(sap.unrestricted || "").replace(/,/g, "")) || 0;
      const sapInboundQtyNum = Number(sap.inboundQty);
      const sapBundleQty =
        !Number.isNaN(sapInboundQtyNum) && sapInboundQtyNum > 0
          ? sapInboundQtyNum
          : sapUnrestrNum > 0
          ? sapUnrestrNum
          : 0;
      const sapBundleFormulaWeight = calculateRmFormulaWeightKg(
        sapBundleQty,
        resolvedThickness,
        resolvedWidth,
        resolvedLength
      );
      const sapBundleWeight =
        Number(sap.weightKg) > 0
          ? Number(sap.weightKg)
          : sapBundleFormulaWeight;

      let resolvedQty = scanned ? Number(scanned.inboundQty) || 0 : sapBundleQty || 1;
      let resolvedWeight = scanned ? Number(scanned.weightKg) || 0 : sapBundleWeight;

      if (needsBundlePreSapLiveMerge && scanned) {
        const sapQty = sapBundleQty;
        const sapWeight = sapBundleWeight;
        const preSapQty =
          Number(scanned.pendingPreSapQty) > 0
            ? Number(scanned.pendingPreSapQty)
            : Number(scanned.inboundQty) || 0;
        let preSapWeight =
          Number(scanned.pendingPreSapWeightKg) > 0
            ? Number(scanned.pendingPreSapWeightKg)
            : Number(scanned.weightKg) || 0;
        if (preSapWeight <= 0 && preSapQty > 0) {
          const fw = calculateRmFormulaWeightKg(
            preSapQty,
            resolvedThickness,
            resolvedWidth,
            resolvedLength
          );
          preSapWeight =
            fw > 0
              ? fw
              : sapQty > 0 && sapWeight > 0
              ? Number(((sapWeight / sapQty) * preSapQty).toFixed(3))
              : 0;
        }
        resolvedQty = Number((sapQty + preSapQty).toFixed(2));
        resolvedWeight = Number((sapWeight + preSapWeight).toFixed(3));
      }

      rows.push({
        key: `SAP-BUNDLE-${resolvedHu || normBatch}-${idx}`,
        recordId: scanned?.id,
        compareStatus: scanned ? "matched" : "unscanned",
        inboundType: scanned?.inboundType ?? null,
        scannedLocation: scanned?.location || "",
        machine: scanned?.machine || "",
        batch: resolvedBatch,
        batchHu: resolvedHu,
        inboundQty: resolvedQty,
        weightKg: resolvedWeight,
        sapQtyNum: sapBundleQty,
        sapWeightKg: sapBundleWeight,
        scannedQtyNum: scanned ? resolvedQty : null,
        scannedWeightKg: scanned ? resolvedWeight : null,
        description: resolvedDescription,
        thickness: resolvedThickness,
        width: resolvedWidth,
        length: resolvedLength,
        isBlocked: Boolean(scanned?.isBlocked),
        blockedQty: scanned ? getRmBlockedQty(scanned, resolvedQty) : 0,
        blockRemark: scanned?.remark || "",
      });
    });

    const noSapBundleRows: typeof rows = [];
    rmStock.forEach((r) => {
      if (r.internalSubMode !== "bundle" || r.status === "issued") return;
      if (consumedScanIds.has(r.id)) return;
      consumedScanIds.add(r.id);

      const rawScanHu = normalizeRmHuCandidate(r.batchHu || "").toUpperCase();
      const resolvedHu = rawScanHu || "";
      const normBatch = (r.batch || "").trim().toUpperCase();
      const resolvedDescription = r.description || "-";
      const descDims = parseMaterialDescriptionDimensions(resolvedDescription);
      const batchSapDims = normBatch ? sapDimsByBatch.get(normBatch) : undefined;

      noSapBundleRows.push({
        key: `SCAN-BUNDLE-${r.id}`,
        recordId: r.id,
        compareStatus: r.hasSapData ? "matched" : "no_sap",
        inboundType: r.inboundType,
        scannedLocation: r.location || "-",
        machine: r.machine || "",
        batch: normBatch || "-",
        batchHu: resolvedHu,
        inboundQty: Number(r.inboundQty) || 0,
        weightKg: Number(r.weightKg) || 0,
        sapQtyNum: null,
        sapWeightKg: null,
        scannedQtyNum: Number(r.inboundQty) || 0,
        scannedWeightKg: Number(r.weightKg) || 0,
        description: resolvedDescription,
        thickness: pickDim(r.certThickness, batchSapDims?.certThickness, descDims.thickness),
        width: pickDim(r.width, batchSapDims?.width, descDims.width),
        length: pickDim(r.length, batchSapDims?.length, descDims.length),
        isBlocked: Boolean(r.isBlocked),
        blockedQty: getRmBlockedQty(r, Number(r.inboundQty) || 0),
        blockRemark: r.remark || "",
      });
    });

    const orderedRows = [
      ...noSapBundleRows,
      ...rows.filter((row) => row.compareStatus === "matched"),
      ...rows.filter((row) => row.compareStatus === "unscanned"),
    ];

    const locationHeightMap = new Map<string, number>();
    orderedRows.forEach((row) => {
      const locKey = row.scannedLocation.trim().toUpperCase();
      if (!locKey || locKey === "-") return;
      const t = parseFloat(row.thickness.replace(/,/g, ""));
      if (!Number.isNaN(t) && t > 0) {
        locationHeightMap.set(
          locKey,
          Number(((locationHeightMap.get(locKey) || 0) + t).toFixed(4))
        );
      }
    });

    return orderedRows.map((row) => {
      const locKey = row.scannedLocation.trim().toUpperCase();
      const totalMm = locKey && locKey !== "-" ? locationHeightMap.get(locKey) || 0 : 0;
      return {
        ...row,
        locationHeightMm: totalMm > 0 ? totalMm : null,
      };
    });
  }, [needsStockComparison, rmSapItems, rmStock]);

  const filteredBundleStockComparison = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return bundleStockComparison.filter((r) => {
      if (stockCompareFilter === "blocked") {
        if (!r.isBlocked) return false;
      } else if (stockCompareFilter !== "ALL" && r.compareStatus !== stockCompareFilter) {
        return false;
      }
      if (!q) return true;
      const inboundLabel =
        r.inboundType === "internal"
          ? "รับภายใน internal"
          : r.inboundType === "external"
          ? "รับภายนอก external"
          : "";
      return `${inboundLabel} ${r.scannedLocation} ${r.machine} ${r.batch} ${r.batchHu} ${r.description} ${r.isBlocked ? "block" : ""} ${r.blockRemark || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [bundleStockComparison, stockSearch, stockCompareFilter]);

  const fac03LocationSuggestions = useMemo(() => {
    const hiddenSet = new Set(
      (rmFac03SlotsConfig.hiddenSlots || []).map((c) => {
        const parsed = parseFac03StackLocation(c);
        return parsed ? parsed.canonical : String(c || "").trim().toUpperCase();
      })
    );
    const codeSet = new Set<string>();
    ([1, 2, 3] as const).forEach((gate) => {
      const spec = getFac03GateLayoutSpec(gate);
      for (let i = 1; i <= spec.defaultSlots; i++) {
        const code = `FAC03/${gate}-${String(i).padStart(2, "0")}`;
        if (!hiddenSet.has(code)) codeSet.add(code);
      }
    });
    (rmFac03SlotsConfig.customSlots || []).forEach((c) => {
      const parsed = parseFac03StackLocation(c);
      if (parsed) codeSet.add(parsed.canonical);
    });
    return Array.from(codeSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [rmFac03SlotsConfig.customSlots, rmFac03SlotsConfig.hiddenSlots]);

  // Single-pass active stock metrics (replaces repeated inline .filter() calls)
  const { activeStockCount, totalActiveWeightKg } = useMemo(() => {
    let count = 0;
    let weight = 0;
    for (let i = 0; i < rmStock.length; i++) {
      const r = rmStock[i];
      if (r.status !== "issued") {
        count += 1;
        weight += Number(r.weightKg) || 0;
      }
    }
    return { activeStockCount: count, totalActiveWeightKg: weight };
  }, [rmStock]);

  // Single-pass category & status filter counts for Stock Balance tab
  const batchCategoryCounts = useMemo(() => {
    const counts: Record<RmSapBatchCategory, number> = {
      Batch: 0,
      VM: 0,
      AB: 0,
      STL: 0,
      ฝาก: 0,
    };
    if (activeMode !== "stock_balance") return counts;
    for (let i = 0; i < batchStockComparison.length; i++) {
      const cat = batchStockComparison[i].sapCategory;
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [activeMode, batchStockComparison]);

  const stockCompareStatusCounts = useMemo(() => {
    if (activeMode !== "stock_balance") {
      return { all: 0, matched: 0, unscanned: 0, no_sap: 0, blocked: 0 };
    }
    const source =
      stockTableType === "batch" ? categoryFilteredBatchStock : bundleStockComparison;
    let matched = 0;
    let unscanned = 0;
    let no_sap = 0;
    let blocked = 0;
    for (let i = 0; i < source.length; i++) {
      const row = source[i];
      const st = row.compareStatus;
      if (st === "matched") matched += 1;
      else if (st === "unscanned") unscanned += 1;
      else if (st === "no_sap") no_sap += 1;
      if ("isBlocked" in row && row.isBlocked) blocked += 1;
    }
    return { all: source.length, matched, unscanned, no_sap, blocked };
  }, [activeMode, stockTableType, categoryFilteredBatchStock, bundleStockComparison]);

  // ============================================================================
  // Navigation Tabs (All 7 Standard Tabs matching Coil & Slit/Film)
  // ============================================================================
  const RM_MODE_TABS: Array<{
    id: RmModeTab;
    labelTh: string;
    labelEn: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badgeCount?: number;
  }> = [
    {
      id: "inbound",
      labelTh: "+ รับเข้า",
      labelEn: "+ Inbound",
      icon: ArrowDownRight,
    },
    {
      id: "outbound",
      labelTh: "- เตรียมเบิก",
      labelEn: "- Staging",
      icon: ArrowUpRight,
      badgeCount: rmStagingOrders.length,
    },
    {
      id: "operator_receive",
      labelTh: "จ่ายออก",
      labelEn: "Issue",
      icon: Cpu,
    },
    {
      id: "relocate_layout",
      labelTh: "ย้าย Layout",
      labelEn: "Relocate Layout",
      icon: ArrowRightLeft,
    },
    {
      id: "layout_3d",
      labelTh: "Layout 3D (อาคาร 03)",
      labelEn: "3D Layout (FAC03)",
      icon: Box,
    },
    {
      id: "space_management",
      labelTh: "พื้นที่",
      labelEn: "Space",
      icon: Boxes,
    },
    {
      id: "stock_balance",
      labelTh: "สต๊อก",
      labelEn: "Stock Balance",
      icon: Package,
      badgeCount: activeStockCount,
    },
    {
      id: "return_warehouse",
      labelTh: "คืนคลัง",
      labelEn: "Return",
      icon: RotateCcw,
    },
    {
      id: "daily_report",
      labelTh: "ประวัติการเคลื่อนไหว",
      labelEn: "Movement History",
      icon: BarChart3,
    },
  ];

  const activeTabMeta =
    RM_MODE_TABS.find((t) => t.id === activeMode) || RM_MODE_TABS[0];

  return (
    <div
      className={
        activeMode === "layout_3d"
          ? "rm-fiori-page flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden"
          : "rm-fiori-page space-y-2.5"
      }
    >
      {/* SAP Fiori Object Page Header Bar */}
      <div className={`${FIORI_PANEL} px-2.5 py-1.5 sm:px-3.5 sm:py-2 shrink-0`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-[4px] bg-[#edf7fb] dark:bg-[#0d1b33] border border-[#b9c9d2] dark:border-[#1e3a5f] flex items-center justify-center text-[#087eaf] dark:text-[#38bdf8] shrink-0">
              <Layers size={14} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                <h1 className="text-[13px] sm:text-[14px] font-bold tracking-tight text-[#1d2d3e] dark:text-white m-0 leading-snug whitespace-nowrap">
                  {isThai ? "เหล็กแผ่น RM" : "RM Steel Sheet"}
                </h1>
                <span className="text-[#b9c9d2] dark:text-[#334e74] select-none text-[11px] sm:text-[12px] shrink-0">/</span>
                <span className="text-[11.5px] sm:text-[12.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8] truncate">
                  {isThai ? activeTabMeta.labelTh : activeTabMeta.labelEn}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsSapModalOpen(true)}
              className={
                activeMode === "inbound" ||
                activeMode === "outbound" ||
                activeMode === "operator_receive" ||
                activeMode === "relocate_layout" ||
                activeMode === "layout_3d" ||
                activeMode === "space_management" ||
                activeMode === "stock_balance" ||
                activeMode === "return_warehouse" ||
                activeMode === "daily_report"
                  ? FIORI_BTN_PRIMARY.replace("inline-flex", "hidden sm:inline-flex")
                  : FIORI_BTN_PRIMARY
              }
            >
              <Database size={13} />
              <span className="tabular-nums">
                {isThai
                  ? `อัปโหลด SAP (${rmSapItems.length.toLocaleString()})`
                  : `Upload SAP (${rmSapItems.length.toLocaleString()})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className={`${FIORI_BTN_SECONDARY} !h-[26px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
              title={isThai ? "เปิด/ปิดเสียงแจ้งเตือน" : "Toggle Sound"}
            >
              {soundEnabled ? (
                <Volume2 size={12} className="text-[#107e3e] dark:text-emerald-400" />
              ) : (
                <VolumeX size={12} className="text-slate-400" />
              )}
              <span>{soundEnabled ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          TAB 1: + รับเข้า
         ===================================================================== */}
      {activeMode === "inbound" && (
        <div className="space-y-2 sm:space-y-2.5">
          {/* Top-Anchored Camera Barcode Scanner Overlay (Always pinned to top of screen when opened) */}
          {isInboundCameraOpen && (
            <div
              className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex justify-center items-start pt-2.5 sm:pt-5 px-2.5 sm:px-4 pb-6 overflow-y-auto"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setIsInboundCameraOpen(false);
                }
              }}
            >
              <div className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-[#0d1b33]/95 border border-[#1e3a5f] text-white shadow-sm">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
                    <Camera size={13} className="text-[#38bdf8] shrink-0" />
                    <span>
                      {cameraScanTarget === "location"
                        ? isThai
                          ? "สแกน QR Code / บาร์โค้ด Location"
                          : "Scan Location QR / Barcode"
                        : inboundCategory === "internal" && internalSubMode === "bundle"
                        ? isThai
                          ? "สแกน QR Code / บาร์โค้ด BAHCH HU"
                          : "Scan BAHCH HU QR / Barcode"
                        : inboundCategory === "internal" && internalSubMode === "batch"
                        ? isThai
                          ? "สแกน QR Code / บาร์โค้ด Material No."
                          : "Scan Material No. QR / Barcode"
                        : isThai
                        ? "สแกน QR Code / บาร์โค้ด Batch"
                        : "Scan Batch QR / Barcode"}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono text-sky-300/90">
                    {inboundCategory === "internal"
                      ? internalSubMode
                        ? `${inboundMachine} · ${internalSubMode.toUpperCase()}`
                        : inboundMachine
                      : "EXTERNAL"}
                  </span>
                </div>
                <CameraBarcodeScanner
                  isThai={isThai}
                  barcodeOnly={false}
                  allowQrAndBarcode={true}
                  compactTopLayout={true}
                  preserveFullCode={true}
                  placeholderText={
                    cameraScanTarget === "location"
                      ? "Location"
                      : inboundCategory === "internal" && internalSubMode === "bundle"
                      ? "BAHCH HU"
                      : inboundCategory === "internal" && internalSubMode === "batch"
                      ? "Material No."
                      : "Batch"
                  }
                  onClose={() => setIsInboundCameraOpen(false)}
                  onScan={(decodedText) => {
                    const cleaned = String(decodedText || "")
                      .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
                      .trim()
                      .toUpperCase();
                    if (!cleaned) return;
                    setIsInboundCameraOpen(false);
                    if (cameraScanTarget === "location") {
                      setInboundLocation(cleaned);
                      playBeep("success");
                      setLastScannedBanner({
                        type: "success",
                        message: isThai
                          ? `สแกน Location: [${cleaned}] แล้ว — กรุณาสแกนบาร์โค้ดรายการรับเข้า`
                          : `Location [${cleaned}] scanned — scan item barcode next`,
                      });
                      focusBarcodeInput();
                    } else {
                      const isInternalBundle =
                        inboundCategory === "internal" && internalSubMode === "bundle";
                      const finalCode = isInternalBundle
                        ? normalizeRmHuCandidate(cleaned) || cleaned
                        : cleaned;
                      setInboundBarcodeInput(finalCode);
                      setSelectedMaterialBatch("");
                      setBundleQtyError("");
                      if (isInternalBundle) {
                        setBundleWeightInput("");
                        setIsBundleWeightManual(false);
                      }

                      const hasLoc = inboundLocation.trim() !== "";
                      const existingQtyVal = parseFloat(inboundQtyInput.replace(/,/g, "").trim());
                      const hasValidQty = !Number.isNaN(existingQtyVal) && existingQtyVal > 0;

                      if (inboundCategory === "internal") {
                        const hasTransferDoc = normalizedTransferDocInput !== "";
                        const isTransferDup = Boolean(duplicateTransferDocInfo);
                        // โหมดรับภายในบนมือถือ: หากยังไม่ได้กรอกเลขใบโอนย้าย/จำนวน/Location หรือเลขซ้ำ ให้นำรหัสที่สแกนมาใส่ช่องก่อน
                        if (hasTransferDoc && !isTransferDup && hasLoc && hasValidQty) {
                          void handleInboundSubmit(undefined, finalCode);
                        } else {
                          playBeep(isTransferDup ? "error" : "success");
                          setLastScannedBanner({
                            type: isTransferDup ? "error" : "success",
                            message: isThai
                              ? isTransferDup
                                ? `เลขใบโอนย้าย "${duplicateTransferDocInfo?.transferDocNo}" ซ้ำ! กรุณาเปลี่ยนเลขใหม่ก่อนบันทึก`
                                : !hasTransferDoc
                                ? `สแกนรหัส [${finalCode}] แล้ว — กรุณากรอกเลขใบโอนย้ายก่อนบันทึก`
                                : hasLoc
                                ? `สแกนรหัส [${finalCode}] แล้ว — กรุณาระบุจำนวน (แผ่น) เพื่อคำนวณน้ำหนักแล้วกดบันทึก`
                                : `สแกนรหัส [${finalCode}] แล้ว — กรุณาระบุ Location และจำนวน (แผ่น) แล้วกดบันทึก`
                              : isTransferDup
                              ? `Duplicate Transfer Doc "${duplicateTransferDocInfo?.transferDocNo}"`
                              : !hasTransferDoc
                              ? `Scanned [${finalCode}] — please enter Transfer Doc No. before saving`
                              : hasLoc
                              ? `Scanned [${finalCode}] — enter Quantity to calculate weight and tap Save`
                              : `Scanned [${finalCode}] — enter Location and Quantity, then tap Save`,
                          });
                          setTimeout(() => {
                            if (!hasTransferDoc || isTransferDup) {
                              transferDocInputRef.current?.focus();
                            } else if (!hasLoc) {
                              locationInputRef.current?.focus();
                            } else {
                              qtyInputRef.current?.focus();
                            }
                          }, 80);
                        }
                      } else if (hasLoc) {
                        void handleInboundSubmit(undefined, finalCode);
                      } else {
                        playBeep("success");
                        setLastScannedBanner({
                          type: "warning",
                          message: isThai
                            ? `สแกน Batch [${finalCode}] แล้ว — กรุณาระบุ Location ก่อนกดบันทึก`
                            : `Scanned Batch [${finalCode}] — please enter Location before saving`,
                        });
                        setTimeout(() => locationInputRef.current?.focus(), 80);
                      }
                    }
                  }}
                />
              </div>
            </div>
          )}

          <datalist id="rm-fac03-location-list">
            {fac03LocationSuggestions.map((code) => (
              <option key={code} value={code} />
            ))}
          </datalist>

          <div className={`${FIORI_PANEL} p-2.5 sm:p-3 space-y-2 sm:space-y-2.5`}>
            {/* Inbound Category & Sub-Mode Toolbar (Single Compact Row on Mobile) */}
            <div className="flex items-center justify-between gap-1.5 sm:gap-2 pb-2 sm:pb-2.5 border-b border-[#e5eaee] dark:border-[#1e3a5f]">
              <div className="inline-flex flex-1 sm:flex-none items-center rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f1f5f9] dark:bg-[#091428] p-0.5 h-[28px] sm:h-auto sm:border-0 sm:bg-transparent sm:p-0 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (inboundCategory !== "internal") {
                      setInboundCategory("internal");
                      setInternalSubMode(null);
                      setSelectedMaterialBatch("");
                    }
                  }}
                  className={
                    inboundCategory === "internal"
                      ? "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer bg-[#107e3e] text-white sm:border sm:border-[#107e3e] sm:hover:bg-[#0d6933] dark:bg-emerald-600 dark:sm:border-emerald-600"
                      : "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544] sm:border sm:border-[#b9c9d2] sm:bg-white sm:text-[#075985] sm:hover:bg-[#edf7fb] dark:sm:border-[#1e3a5f] dark:sm:bg-[#0d1b33] dark:sm:text-[#38bdf8]"
                  }
                >
                  <Factory size={12} className="shrink-0" />
                  <span>{isThai ? "รับภายใน" : "Internal"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setInboundCategory("external")}
                  className={
                    inboundCategory === "external"
                      ? "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer bg-[#087eaf] text-white sm:border sm:border-[#087eaf] sm:hover:bg-[#075985]"
                      : "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544] sm:border sm:border-[#b9c9d2] sm:bg-white sm:text-[#075985] sm:hover:bg-[#edf7fb] dark:sm:border-[#1e3a5f] dark:sm:bg-[#0d1b33] dark:sm:text-[#38bdf8]"
                  }
                >
                  <Building2 size={12} className="shrink-0" />
                  <span>{isThai ? "รับภายนอก" : "External"}</span>
                </button>
              </div>

              {inboundCategory === "internal" && (
                <div className="inline-flex flex-1 sm:flex-none items-center rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f1f5f9] dark:bg-[#091428] p-0.5 h-[28px] sm:h-auto sm:border-0 sm:bg-transparent sm:p-0 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setInternalSubMode("batch");
                      setSelectedMaterialBatch("");
                      focusBarcodeInput();
                    }}
                    className={
                      internalSubMode === "batch"
                        ? "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer bg-[#107e3e] text-white sm:border sm:border-[#107e3e] sm:hover:bg-[#0d6933] dark:bg-emerald-600 dark:sm:border-emerald-600"
                        : "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544] sm:border sm:border-[#b9c9d2] sm:bg-white sm:text-[#075985] sm:hover:bg-[#edf7fb] dark:sm:border-[#1e3a5f] dark:sm:bg-[#0d1b33] dark:sm:text-[#38bdf8]"
                    }
                  >
                    <Barcode size={12} className="shrink-0" />
                    <span className="sm:hidden">Batch</span>
                    <span className="hidden sm:inline">
                      {isThai ? "รับภายใน Batch" : "Internal Batch"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setInternalSubMode("bundle");
                      setSelectedMaterialBatch("");
                      focusBarcodeInput();
                    }}
                    className={
                      internalSubMode === "bundle"
                        ? "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer bg-[#4338ca] text-white sm:border sm:border-[#4338ca] sm:hover:bg-[#3730a3] dark:bg-indigo-600 dark:sm:border-indigo-600"
                        : "flex-1 sm:flex-none inline-flex h-full sm:h-[30px] items-center justify-center gap-1 sm:gap-1.5 rounded-[3px] sm:rounded-[4px] px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544] sm:border sm:border-[#b9c9d2] sm:bg-white sm:text-[#075985] sm:hover:bg-[#edf7fb] dark:sm:border-[#1e3a5f] dark:sm:bg-[#0d1b33] dark:sm:text-[#38bdf8]"
                    }
                  >
                    <ScanLine size={12} className="shrink-0" />
                    <span className="sm:hidden">HU</span>
                    <span className="hidden sm:inline">
                      {isThai ? "รับภายใน HU" : "Internal HU"}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Machine Selector: CL03, CL04, CL05, CL06 + เพิ่มเครื่องจักรได้ (Compact Single Row on Mobile) */}
            {inboundCategory === "internal" && (
              <div className="space-y-1.5 sm:space-y-2">
                <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                  <span className="text-[10.5px] sm:text-[11px] font-semibold text-[#556b82] dark:text-slate-300 mr-0.5 sm:mr-1 shrink-0">
                    <span className="sm:hidden">{isThai ? "เครื่อง:" : "M/C:"}</span>
                    <span className="hidden sm:inline">{isThai ? "เครื่องจักร:" : "Machine:"}</span>
                  </span>

                  {rmMachines.map((mId) => {
                    const isSelected = inboundMachine === mId;
                    const isCustomMachine = !(
                      RM_INTERNAL_MACHINES as readonly string[]
                    ).includes(mId);
                    return (
                      <div key={mId} className="relative group flex shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setInboundMachine(mId);
                            focusBarcodeInput();
                          }}
                          className={`${
                            isSelected
                              ? internalSubMode === "bundle"
                                ? FIORI_BTN_COMPACT_BUNDLE
                                : internalSubMode === "batch"
                                ? FIORI_BTN_COMPACT_SUCCESS
                                : FIORI_BTN_COMPACT_PRIMARY
                              : FIORI_BTN_COMPACT_SECONDARY
                          } !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px] min-w-[46px] sm:min-w-[64px] font-mono ${
                            isCustomMachine ? "pl-2 pr-5 sm:pl-2.5 sm:pr-6" : "px-2 sm:px-3"
                          }`}
                        >
                          {mId}
                        </button>
                        {isCustomMachine && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveMachine(mId);
                            }}
                            title={isThai ? `ลบ ${mId}` : `Remove ${mId}`}
                            className={`absolute right-0.5 sm:right-1 top-1/2 -translate-y-1/2 p-0.5 rounded-[3px] transition-colors cursor-pointer ${
                              isSelected
                                ? "text-white/85 hover:text-white hover:bg-black/20"
                                : "text-slate-400 hover:text-[#b91c1c] hover:bg-[#fee2e2]"
                            }`}
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setIsAddMachineOpen((v) => !v);
                      setTimeout(() => newMachineInputRef.current?.focus(), 60);
                    }}
                    className={`${
                      isAddMachineOpen ? FIORI_BTN_COMPACT_PRIMARY : FIORI_BTN_COMPACT_SECONDARY
                    } !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px] !px-2`}
                  >
                    <Plus size={12} />
                    <span className="sm:hidden">{isThai ? "เพิ่ม" : "Add"}</span>
                    <span className="hidden sm:inline">
                      {isThai ? "เพิ่มเครื่องจักร" : "Add Machine"}
                    </span>
                  </button>
                </div>

                {isAddMachineOpen && (
                  <div className="flex items-center gap-1.5 sm:gap-2 p-2 sm:p-2.5 rounded-[4px] bg-[#f5f7f9] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                    <input
                      ref={newMachineInputRef}
                      type="text"
                      value={newMachineInput}
                      onChange={(e) => setNewMachineInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddMachine();
                        } else if (e.key === "Escape") {
                          setIsAddMachineOpen(false);
                        }
                      }}
                      placeholder={
                        isThai
                          ? "ระบุรหัสเครื่องจักร เช่น CL07..."
                          : "Machine code e.g. CL07..."
                      }
                      className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] flex-1 min-w-0 px-2.5 sm:px-3 font-mono font-semibold`}
                    />
                    <button
                      type="button"
                      onClick={handleAddMachine}
                      className={`${
                        internalSubMode === "bundle" ? FIORI_BTN_BUNDLE : FIORI_BTN_SUCCESS
                      } !h-[28px] sm:!h-[30px]`}
                    >
                      {isThai ? "เพิ่ม" : "Add"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddMachineOpen(false);
                        setNewMachineInput("");
                      }}
                      className={`${FIORI_BTN_ICON_SECONDARY} !h-[28px] !w-[28px] sm:!h-[30px] sm:!w-[30px]`}
                      title={isThai ? "ปิด" : "Close"}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Location, Barcode, Quantity & Weight Form */}
            {inboundCategory === "internal" && internalSubMode === null ? (
              <div className="rounded-[4px] border border-dashed border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0c1930]/60 px-3 py-4 text-center space-y-2">
                <div className="text-[12px] font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {isThai
                    ? "กรุณากดเลือกรูปแบบการรับภายในด้านบนก่อนเริ่มสแกนหรือบันทึกข้อมูล"
                    : "Please select an Internal Inbound mode above before scanning or saving"}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInternalSubMode("batch");
                      setSelectedMaterialBatch("");
                      focusBarcodeInput();
                    }}
                    className={FIORI_BTN_SUCCESS}
                  >
                    <Barcode size={13} />
                    <span>{isThai ? "รับภายใน Batch" : "Internal Batch"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInternalSubMode("bundle");
                      setSelectedMaterialBatch("");
                      setBundleWeightInput("");
                      setIsBundleWeightManual(false);
                      focusBarcodeInput();
                    }}
                    className={FIORI_BTN_BUNDLE}
                  >
                    <ScanLine size={13} />
                    <span>{isThai ? "รับภายใน HU" : "Internal HU"}</span>
                  </button>
                </div>
              </div>
            ) : (
            <form noValidate onSubmit={(e) => handleInboundSubmit(e)} className="space-y-2 sm:space-y-2.5">
              {inboundCategory === "internal" && internalSubMode === "batch" ? (
                /* SAP Fiori Balanced Form Row for "รับภายใน Batch" (incl. Required Unique ใบโอนย้าย) */
                <div className="space-y-1.5">
                  <div className="grid grid-cols-12 xl:grid-cols-[minmax(145px,1fr)_minmax(170px,1.1fr)_minmax(215px,1.45fr)_minmax(86px,0.65fr)_minmax(98px,0.75fr)_auto] gap-1.5 sm:gap-2.5 items-end">
                    {/* เลขใบโอนย้าย (บังคับกรอก & ห้ามซ้ำ) */}
                    <div className="col-span-12 sm:col-span-4 xl:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                        <ClipboardList size={11} className="text-[#b45309] dark:text-amber-400 shrink-0" />
                        <span>
                          {isThai ? "เลขใบโอนย้าย" : "Transfer Doc No."}{" "}
                          <span className="text-[#bb0000] dark:text-rose-400">*</span>
                        </span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          ref={transferDocInputRef}
                          type="text"
                          required
                          aria-invalid={Boolean(duplicateTransferDocInfo || transferDocError)}
                          value={transferDocInput}
                          onChange={(e) => {
                            setTransferDocInput(e.target.value.toUpperCase());
                            if (transferDocError) setTransferDocError("");
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (!normalizedTransferDocInput) {
                                setTransferDocError(
                                  isThai ? "กรุณากรอกเลขใบโอนย้าย" : "Required"
                                );
                                playBeep("warning");
                                return;
                              }
                              if (duplicateTransferDocInfo) {
                                playBeep("error");
                                showToast(
                                  isThai
                                    ? `เลขใบโอนย้าย "${duplicateTransferDocInfo.transferDocNo}" ถูกใช้ไปแล้ว ห้ามทำรายการซ้ำ`
                                    : `Duplicate Transfer Doc "${duplicateTransferDocInfo.transferDocNo}"`,
                                  "error"
                                );
                                return;
                              }
                              if (!inboundLocation.trim()) {
                                locationInputRef.current?.focus();
                              } else {
                                focusBarcodeInput();
                              }
                            }
                          }}
                          placeholder={isThai ? "กรอกเลขใบโอนย้าย *" : "Transfer doc *"}
                          className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold uppercase ${
                            duplicateTransferDocInfo || transferDocError
                              ? "!border-[#bb0000] !ring-1 !ring-[#bb0000]/25 !text-[#bb0000] dark:!border-rose-500 dark:!text-rose-300"
                              : ""
                          }`}
                        />
                        {transferDocInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setTransferDocInput("");
                              setTransferDocError("");
                              transferDocInputRef.current?.focus();
                            }}
                            className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Location + สแกน */}
                    <div className="col-span-12 sm:col-span-8 xl:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                        <MapPin size={11} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                        <span>Location</span>
                      </label>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0 flex items-center">
                          <input
                            ref={locationInputRef}
                            type="text"
                            value={inboundLocation}
                            onChange={(e) => setInboundLocation(e.target.value.toUpperCase())}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (inboundLocation.trim()) {
                                  playBeep("success");
                                  focusBarcodeInput();
                                }
                              }
                            }}
                            list="rm-fac03-location-list"
                            placeholder={isThai ? "Location (เช่น FAC03/1-01)" : "Location (e.g. FAC03/1-01)"}
                            className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold`}
                          />
                          {inboundLocation && (
                            <button
                              type="button"
                              onClick={() => {
                                setInboundLocation("");
                                locationInputRef.current?.focus();
                              }}
                              className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setCameraScanTarget("location");
                            setIsInboundCameraOpen((v) =>
                              cameraScanTarget === "location" ? !v : true
                            );
                          }}
                          className={`${FIORI_BTN_SECONDARY} !h-[28px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                        >
                          <Camera size={12} />
                          <span>{isThai ? "สแกน" : "Scan"}</span>
                        </button>
                      </div>
                    </div>

                    {/* Material No. + สแกน Material No. */}
                    <div className="col-span-12 sm:col-span-6 xl:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                        <Barcode size={11} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                        <span>Material No.</span>
                      </label>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0 flex items-center">
                          <input
                            ref={barcodeInputRef}
                            type="text"
                            list="rm-sap-material-list"
                            value={inboundBarcodeInput}
                            onChange={(e) => {
                              setInboundBarcodeInput(e.target.value.toUpperCase());
                              setSelectedMaterialBatch("");
                            }}
                            placeholder="Material No."
                            className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold`}
                          />
                          <datalist id="rm-sap-material-list">
                            {knownSapMaterialNos.map((matNo) => (
                              <option key={matNo} value={matNo} />
                            ))}
                          </datalist>
                          {inboundBarcodeInput && (
                            <button
                              type="button"
                              onClick={() => {
                                setInboundBarcodeInput("");
                                setSelectedMaterialBatch("");
                                focusBarcodeInput();
                              }}
                              className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setCameraScanTarget("barcode");
                            setIsInboundCameraOpen((v) =>
                              cameraScanTarget === "barcode" ? !v : true
                            );
                          }}
                          className={`${FIORI_BTN_SECONDARY} !h-[28px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                        >
                          <Camera size={12} />
                          <span className="sm:hidden">{isThai ? "สแกน" : "Scan"}</span>
                          <span className="hidden sm:inline">
                            {isThai ? "สแกน Material No." : "Scan Material No."}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* จำนวน (แผ่น) */}
                    <div className="col-span-4 sm:col-span-2 xl:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px] truncate`}>
                        <span>{isThai ? "จำนวน (แผ่น)" : "Quantity"}</span>
                      </label>
                      <input
                        ref={qtyInputRef}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={inboundQtyInput}
                        onChange={(e) => setInboundQtyInput(e.target.value)}
                        placeholder="1"
                        className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full px-2 sm:px-2.5 font-mono font-semibold tabular-nums text-right`}
                      />
                    </div>

                    {/* น้ำหนัก (KG) */}
                    <div className="col-span-4 sm:col-span-2 xl:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px] truncate`}>
                        <span>{isThai ? "น้ำหนัก (KG)" : "Weight (KG)"}</span>
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={
                          autoCalculatedInboundWeight > 0
                            ? autoCalculatedInboundWeight.toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 3,
                              })
                            : "0.00"
                        }
                        className="w-full h-[28px] sm:h-[30px] px-2 sm:px-2.5 rounded-[4px] !text-[11.5px] font-mono font-bold tabular-nums text-right border border-[#b7dfc6] dark:border-emerald-700/60 bg-[#f1faf4] dark:bg-emerald-950/30 text-[#107e3e] dark:text-emerald-300 cursor-not-allowed"
                      />
                    </div>

                    {/* ปุ่ม บันทึก */}
                    <div className="col-span-4 sm:col-span-2 xl:col-span-1">
                      <button
                        type="submit"
                        disabled={isInboundSaving || Boolean(duplicateTransferDocInfo)}
                        className={`${FIORI_BTN_SUCCESS} !h-[28px] sm:!h-[30px] !text-[11px] sm:!text-[11.5px] w-full xl:w-auto px-2.5 sm:px-3.5`}
                      >
                        <CheckCircle2 size={13} />
                        <span>
                          {isInboundSaving
                            ? isThai
                              ? "กำลังบันทึก..."
                              : "Saving..."
                            : isThai
                            ? "บันทึก"
                            : "Save"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {(duplicateTransferDocInfo || transferDocError) && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#bb0000] dark:text-rose-400">
                      <AlertTriangle size={12} className="shrink-0" />
                      <span>
                        {duplicateTransferDocInfo
                          ? isThai
                            ? `เลขใบโอนย้าย "${duplicateTransferDocInfo.transferDocNo}" ถูกใช้รับเข้าแล้ว (${duplicateTransferDocInfo.code} ที่ ${duplicateTransferDocInfo.location}${duplicateTransferDocInfo.timestamp ? ` • ${duplicateTransferDocInfo.timestamp}` : ""}) — ห้ามทำรายการซ้ำ`
                            : `Duplicate Transfer Doc "${duplicateTransferDocInfo.transferDocNo}" already used (${duplicateTransferDocInfo.code} at ${duplicateTransferDocInfo.location})`
                          : transferDocError}
                      </span>
                    </div>
                  )}
                </div>
              ) : inboundCategory === "external" ? (
                /* SAP Fiori Form Row for "รับภายนอก": Location, Batch, จำนวน (แผ่น), น้ำหนัก (KG), Vendor + บันทึก */
                <div className="grid grid-cols-12 lg:grid-cols-[minmax(145px,1.1fr)_minmax(195px,1.4fr)_minmax(80px,0.65fr)_minmax(92px,0.75fr)_minmax(135px,1.05fr)_auto] gap-1.5 sm:gap-2.5 items-end">
                  {/* Location + สแกน */}
                  <div className="col-span-12 sm:col-span-5 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                    <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                      <MapPin size={11} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                      <span>Location</span>
                    </label>

                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1 min-w-0 flex items-center">
                        <input
                          ref={locationInputRef}
                          type="text"
                          value={inboundLocation}
                          onChange={(e) => setInboundLocation(e.target.value.toUpperCase())}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (inboundLocation.trim()) {
                                playBeep("success");
                                focusBarcodeInput();
                              }
                            }
                          }}
                          list="rm-fac03-location-list"
                          placeholder={isThai ? "Location (เช่น FAC03/1-01)" : "Location (e.g. FAC03/1-01)"}
                          className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold`}
                        />
                        {inboundLocation && (
                          <button
                            type="button"
                            onClick={() => {
                              setInboundLocation("");
                              locationInputRef.current?.focus();
                            }}
                            className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setCameraScanTarget("location");
                          setIsInboundCameraOpen((v) =>
                            cameraScanTarget === "location" ? !v : true
                          );
                        }}
                        className={`${FIORI_BTN_SECONDARY} !h-[28px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                      >
                        <Camera size={12} />
                        <span>{isThai ? "สแกน" : "Scan"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Batch + สแกน Batch */}
                  <div className="col-span-12 sm:col-span-7 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                    <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                      <Barcode size={11} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                      <span>Batch</span>
                    </label>

                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1 min-w-0 flex items-center">
                        <input
                          ref={barcodeInputRef}
                          type="text"
                          value={inboundBarcodeInput}
                          onChange={(e) => setInboundBarcodeInput(e.target.value.toUpperCase())}
                          placeholder="Batch"
                          className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold`}
                        />
                        {inboundBarcodeInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setInboundBarcodeInput("");
                              focusBarcodeInput();
                            }}
                            className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setCameraScanTarget("barcode");
                          setIsInboundCameraOpen((v) =>
                            cameraScanTarget === "barcode" ? !v : true
                          );
                        }}
                        className={`${FIORI_BTN_SECONDARY} !h-[28px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                      >
                        <Camera size={12} />
                        <span className="sm:hidden">{isThai ? "สแกน" : "Scan"}</span>
                        <span className="hidden sm:inline">
                          {isThai ? "สแกน Batch" : "Scan Batch"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* จำนวนรับเพิ่ม (แผ่น) */}
                  <div className="col-span-6 sm:col-span-3 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                    <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px] truncate`}>
                      <span>{isThai ? "จำนวน (แผ่น)" : "Quantity"}</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={externalQtyInput}
                      onChange={(e) => setExternalQtyInput(e.target.value)}
                      placeholder={isThai ? "+1" : "+1"}
                      className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full px-2 sm:px-2.5 font-mono font-semibold tabular-nums text-right`}
                    />
                  </div>

                  {/* น้ำหนักรับเพิ่ม (KG) */}
                  <div className="col-span-6 sm:col-span-3 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                    <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px] truncate`}>
                      <span>{isThai ? "น้ำหนัก (KG)" : "Weight (KG)"}</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={externalWeightInput}
                      onChange={(e) => setExternalWeightInput(e.target.value)}
                      placeholder={(() => {
                        const q = parseFloat(externalQtyInput.replace(/,/g, "")) || 0;
                        const calc =
                          q > 0
                            ? calculateRmFormulaWeightKg(
                                q,
                                activeInboundSpec.certThickness,
                                activeInboundSpec.width,
                                activeInboundSpec.length
                              )
                            : 0;
                        return calc > 0
                          ? `+${calc.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 3,
                            })}`
                          : "+0.00";
                      })()}
                      className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full px-2 sm:px-2.5 font-mono font-semibold tabular-nums text-right`}
                    />
                  </div>

                  {/* Vendor */}
                  <div className="col-span-8 sm:col-span-4 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                    <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                      <Building2 size={11} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                      <span>Vendor</span>
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        list="rm-external-vendor-list"
                        value={externalVendorInput}
                        onChange={(e) => setExternalVendorInput(e.target.value)}
                        placeholder={isThai ? "ระบุชื่อ Vendor / ผู้ผลิต..." : "Enter Vendor..."}
                        className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-medium`}
                      />
                      {externalVendorInput && (
                        <button
                          type="button"
                          onClick={() => setExternalVendorInput("")}
                          className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                    <datalist id="rm-external-vendor-list">
                      {knownExternalVendors.map((v) => (
                        <option key={v} value={v} />
                      ))}
                    </datalist>
                  </div>

                  {/* ปุ่ม บันทึก */}
                  <div className="col-span-4 sm:col-span-2 lg:col-span-1">
                    <button
                      type="submit"
                      disabled={isInboundSaving}
                      className={`${FIORI_BTN_PRIMARY} !h-[28px] sm:!h-[30px] !text-[11px] sm:!text-[11.5px] w-full lg:w-auto px-2.5 sm:px-3.5`}
                    >
                      <CheckCircle2 size={13} />
                      <span>
                        {isInboundSaving
                          ? isThai
                            ? "กำลังบันทึก..."
                            : "Saving..."
                          : isThai
                          ? "บันทึก"
                          : "Save"}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                /* SAP Fiori Single-Row Form for "รับภายใน Bundle": ใบโอนย้าย → Location → BAHCH HU → จำนวน (แผ่น) → น้ำหนัก (KG) + บันทึก */
                <div className="space-y-1.5">
                  <div className="grid grid-cols-12 lg:grid-cols-[minmax(145px,1fr)_minmax(165px,1.1fr)_minmax(205px,1.4fr)_minmax(86px,0.65fr)_minmax(100px,0.75fr)_auto] gap-1.5 sm:gap-2.5 items-end">
                    {/* 0. เลขใบโอนย้าย (บังคับกรอก & ห้ามซ้ำ) */}
                    <div className="col-span-12 sm:col-span-4 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                        <ClipboardList size={11} className="text-[#b45309] dark:text-amber-400 shrink-0" />
                        <span>
                          {isThai ? "เลขใบโอนย้าย" : "Transfer Doc No."}{" "}
                          <span className="text-[#bb0000] dark:text-rose-400">*</span>
                        </span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          ref={transferDocInputRef}
                          type="text"
                          required
                          aria-invalid={Boolean(duplicateTransferDocInfo || transferDocError)}
                          value={transferDocInput}
                          onChange={(e) => {
                            setTransferDocInput(e.target.value.toUpperCase());
                            if (transferDocError) setTransferDocError("");
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (!normalizedTransferDocInput) {
                                setTransferDocError(
                                  isThai ? "กรุณากรอกเลขใบโอนย้าย" : "Required"
                                );
                                playBeep("warning");
                                return;
                              }
                              if (duplicateTransferDocInfo) {
                                playBeep("error");
                                showToast(
                                  isThai
                                    ? `เลขใบโอนย้าย "${duplicateTransferDocInfo.transferDocNo}" ถูกใช้ไปแล้ว ห้ามทำรายการซ้ำ`
                                    : `Duplicate Transfer Doc "${duplicateTransferDocInfo.transferDocNo}"`,
                                  "error"
                                );
                                return;
                              }
                              if (!inboundLocation.trim()) {
                                locationInputRef.current?.focus();
                              } else {
                                focusBarcodeInput();
                              }
                            }
                          }}
                          placeholder={isThai ? "กรอกเลขใบโอนย้าย *" : "Transfer doc *"}
                          className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold uppercase ${
                            duplicateTransferDocInfo || transferDocError
                              ? "!border-[#bb0000] !ring-1 !ring-[#bb0000]/25 !text-[#bb0000] dark:!border-rose-500 dark:!text-rose-300"
                              : ""
                          }`}
                        />
                        {transferDocInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setTransferDocInput("");
                              setTransferDocError("");
                              transferDocInputRef.current?.focus();
                            }}
                            className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 1. Location + สแกน */}
                    <div className="col-span-12 sm:col-span-8 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                        <MapPin size={11} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                        <span>Location</span>
                      </label>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0 flex items-center">
                          <input
                            ref={locationInputRef}
                            type="text"
                            value={inboundLocation}
                            onChange={(e) => setInboundLocation(e.target.value.toUpperCase())}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (inboundLocation.trim()) {
                                  playBeep("success");
                                  focusBarcodeInput();
                                }
                              }
                            }}
                            list="rm-fac03-location-list"
                            placeholder={isThai ? "Location (เช่น FAC03/1-01)" : "Location (e.g. FAC03/1-01)"}
                            className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold`}
                          />
                          {inboundLocation && (
                            <button
                              type="button"
                              onClick={() => {
                                setInboundLocation("");
                                locationInputRef.current?.focus();
                              }}
                              className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setCameraScanTarget("location");
                            setIsInboundCameraOpen((v) =>
                              cameraScanTarget === "location" ? !v : true
                            );
                          }}
                          className={`${FIORI_BTN_SECONDARY} !h-[28px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                        >
                          <Camera size={12} />
                          <span>{isThai ? "สแกน" : "Scan"}</span>
                        </button>
                      </div>
                    </div>

                    {/* 2. BAHCH HU + สแกน HU */}
                    <div className="col-span-12 sm:col-span-6 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px]`}>
                        <Barcode size={11} className="text-[#4338ca] dark:text-indigo-400 shrink-0" />
                        <span>BAHCH HU</span>
                      </label>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0 flex items-center">
                          <input
                            ref={barcodeInputRef}
                            type="text"
                            value={inboundBarcodeInput}
                            onChange={(e) => {
                              const upper = e.target.value.toUpperCase();
                              const normalized = /[*|;,]/.test(upper)
                                ? normalizeRmHuCandidate(upper) || upper
                                : upper;
                              setInboundBarcodeInput(normalized);
                            }}
                            placeholder="BAHCH HU"
                            className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 font-mono font-semibold`}
                          />
                          {inboundBarcodeInput && (
                            <button
                              type="button"
                              onClick={() => {
                                setInboundBarcodeInput("");
                                setBundleWeightInput("");
                                setIsBundleWeightManual(false);
                                focusBarcodeInput();
                              }}
                              className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setCameraScanTarget("barcode");
                            setIsInboundCameraOpen((v) =>
                              cameraScanTarget === "barcode" ? !v : true
                            );
                          }}
                          className={`${FIORI_BTN_SECONDARY} !h-[28px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                        >
                          <Camera size={12} />
                          <span className="sm:hidden">{isThai ? "สแกน" : "Scan"}</span>
                          <span className="hidden sm:inline">
                            {isThai ? "สแกน HU" : "Scan HU"}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* 3. จำนวน (แผ่น) */}
                    <div className="col-span-4 sm:col-span-2 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px] truncate`}>
                        <span>
                          {isThai ? "จำนวน (แผ่น)" : "Quantity"}{" "}
                          <span className="text-[#bb0000] dark:text-rose-400">*</span>
                        </span>
                      </label>
                      <input
                        ref={qtyInputRef}
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="any"
                        aria-invalid={Boolean(bundleQtyError)}
                        value={inboundQtyInput}
                        onChange={(e) => {
                          setInboundQtyInput(e.target.value);
                          if (bundleQtyError) setBundleQtyError("");
                        }}
                        placeholder={isThai ? "ระบุจำนวน *" : "Enter qty *"}
                        className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full px-2 sm:px-2.5 font-mono font-semibold tabular-nums text-right ${
                          bundleQtyError
                            ? "!border-[#bb0000] !ring-1 !ring-[#bb0000]/25 dark:!border-rose-500"
                            : ""
                        }`}
                      />
                    </div>

                    {/* 4. น้ำหนัก (KG) — คำนวณอัตโนมัติและคีย์ระบุเองได้ */}
                    <div className="col-span-4 sm:col-span-2 lg:col-span-1 space-y-0.5 sm:space-y-1 min-w-0">
                      <label className={`${FIORI_LABEL} !text-[10.5px] sm:!text-[11px] truncate`}>
                        <span>{isThai ? "น้ำหนัก (KG)" : "Weight (KG)"}</span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={
                            isBundleWeightManual
                              ? bundleWeightInput
                              : autoCalculatedInboundWeight > 0
                              ? String(Number(autoCalculatedInboundWeight.toFixed(3)))
                              : ""
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val.trim() === "") {
                              setBundleWeightInput("");
                              setIsBundleWeightManual(false);
                            } else {
                              setBundleWeightInput(val);
                              setIsBundleWeightManual(true);
                            }
                          }}
                          placeholder="0.00"
                          className={`w-full h-[28px] sm:h-[30px] pl-2 ${
                            isBundleWeightManual ? "pr-6" : "pr-2 sm:pr-2.5"
                          } rounded-[4px] !text-[11.5px] font-mono font-bold tabular-nums text-right border transition-colors focus:outline-none focus:ring-2 ${
                            isBundleWeightManual
                              ? "border-[#0a6ed1] dark:border-[#38bdf8] bg-white dark:bg-[#071426] text-[#1d2d3e] dark:text-slate-100 focus:ring-[#0a6ed1]/25"
                              : "border-[#b7dfc6] dark:border-emerald-700/60 bg-[#f1faf4] dark:bg-emerald-950/30 text-[#107e3e] dark:text-emerald-300 focus:border-[#0a6ed1] focus:bg-white dark:focus:bg-[#071426] focus:ring-[#0a6ed1]/25"
                          }`}
                        />
                        {isBundleWeightManual && (
                          <button
                            type="button"
                            onClick={() => {
                              setBundleWeightInput("");
                              setIsBundleWeightManual(false);
                            }}
                            title={
                              isThai
                                ? "ล้างค่าที่คีย์เองเพื่อกลับไปคำนวณอัตโนมัติ"
                                : "Clear manual weight to auto-calculate"
                            }
                            className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* ปุ่ม บันทึก */}
                    <div className="col-span-4 sm:col-span-2 lg:col-span-1">
                      <button
                        type="submit"
                        disabled={isInboundSaving || Boolean(duplicateTransferDocInfo)}
                        className={`${FIORI_BTN_BUNDLE} !h-[28px] sm:!h-[30px] !text-[11px] sm:!text-[11.5px] w-full lg:w-auto px-2.5 sm:px-3.5 whitespace-nowrap`}
                      >
                        <CheckCircle2 size={13} />
                        <span>
                          {isInboundSaving
                            ? isThai
                              ? "กำลังบันทึก..."
                              : "Saving..."
                            : isThai
                            ? "บันทึก"
                            : "Save"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {(duplicateTransferDocInfo || transferDocError) && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#bb0000] dark:text-rose-400">
                      <AlertTriangle size={12} className="shrink-0" />
                      <span>
                        {duplicateTransferDocInfo
                          ? isThai
                            ? `เลขใบโอนย้าย "${duplicateTransferDocInfo.transferDocNo}" ถูกใช้รับเข้าแล้ว (${duplicateTransferDocInfo.code} ที่ ${duplicateTransferDocInfo.location}${duplicateTransferDocInfo.timestamp ? ` • ${duplicateTransferDocInfo.timestamp}` : ""}) — ห้ามทำรายการซ้ำ`
                            : `Duplicate Transfer Doc "${duplicateTransferDocInfo.transferDocNo}" already used (${duplicateTransferDocInfo.code} at ${duplicateTransferDocInfo.location})`
                          : transferDocError}
                      </span>
                    </div>
                  )}

                  {bundleQtyError && (
                    <p className="text-[11px] font-medium text-[#bb0000] dark:text-rose-400">
                      {bundleQtyError}
                    </p>
                  )}
                </div>
              )}

              {/* ตัวเลือกงาน Block + ช่องหมายเหตุ (แสดงเฉพาะเมื่อติ๊ก Block ในโหมดรับภายใน) */}
              {inboundCategory === "internal" && (
                <div
                  className={`rounded-[4px] border px-2.5 py-1.5 transition-colors flex flex-col sm:flex-row sm:items-center gap-2 ${
                    isInboundBlocked
                      ? "bg-[#fef2f2] dark:bg-rose-950/35 border-[#fca5a5] dark:border-rose-800/70"
                      : "bg-[#f7f9fb] dark:bg-[#0d1b33]/70 border-[#d9e0e5] dark:border-[#1e3a5f]"
                  }`}
                >
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none shrink-0">
                    <input
                      type="checkbox"
                      checked={isInboundBlocked}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsInboundBlocked(checked);
                        if (!checked) {
                          setInboundBlockRemark("");
                        }
                      }}
                      className="h-3.5 w-3.5 rounded-[3px] border-[#b9c9d2] text-[#bb0000] accent-[#bb0000] focus:ring-[#bb0000]/30 cursor-pointer"
                    />
                    <span
                      className={`text-[11.5px] font-bold leading-none ${
                        isInboundBlocked
                          ? "text-[#b91c1c] dark:text-rose-300"
                          : "text-[#32363a] dark:text-slate-200"
                      }`}
                    >
                      {isThai ? "Block (รับเข้าเป็นงาน Block)" : "Block Stock"}
                    </span>
                  </label>

                  {isInboundBlocked && (
                    <div className="flex-1 min-w-0 flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#b91c1c] dark:text-rose-300 whitespace-nowrap shrink-0">
                        {isThai ? "หมายเหตุ:" : "Remark:"}
                      </span>
                      <div className="relative flex-1 min-w-0 flex items-center">
                        <input
                          type="text"
                          value={inboundBlockRemark}
                          onChange={(e) => setInboundBlockRemark(e.target.value)}
                          placeholder={
                            isThai
                              ? "ระบุหมายเหตุงาน Block (เช่น แผ่นบิด, ผิวเป็นสนิม, รอตรวจสอบ QC)..."
                              : "Enter Block remark (e.g. bent plate, rust, QC hold)..."
                          }
                          className={`${FIORI_CONTROL_INPUT} !h-[28px] sm:!h-[30px] w-full pl-2.5 pr-6 !text-[11.5px] border-[#fca5a5] dark:border-rose-700/80 focus:!border-[#bb0000] dark:focus:!border-rose-400`}
                        />
                        {inboundBlockRemark && (
                          <button
                            type="button"
                            onClick={() => setInboundBlockRemark("")}
                            className="absolute right-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            aria-label={isThai ? "ล้างหมายเหตุ" : "Clear remark"}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Internal Inbound Spec/Stock Preview */}
              {inboundCategory === "internal" && (
                <div className="space-y-2.5 pt-0.5">

                  {/* แสดงข้อมูล Material No. และตัวเลือก Batch ใน SAP (กรณีมีหลาย Batch สำหรับ Material No. นี้) */}
                  {internalSubMode === "batch" &&
                    inboundBarcodeInput.trim() !== "" &&
                    activeInboundSpec.matchedSapItems.length > 0 && (
                      <div className="px-3 py-2 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/35 border border-[#b9c9d2] dark:border-sky-800/60 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-mono font-bold text-[#075985] dark:text-sky-300">
                            {activeInboundSpec.materialNo}
                          </span>
                          {activeInboundSpec.description &&
                            activeInboundSpec.description !== "-" && (
                              <span className="text-[#32363a] dark:text-slate-200 truncate max-w-[340px]">
                                {activeInboundSpec.description}
                              </span>
                            )}
                          {activeInboundSpec.grade && activeInboundSpec.grade !== "-" && (
                            <span className="px-1.5 py-0.5 rounded-[3px] bg-white dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f] font-mono text-[11px] font-semibold text-[#556b82] dark:text-slate-300">
                              {activeInboundSpec.grade}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
                            {activeInboundSpec.matchedSapItems.length > 1
                              ? isThai
                                ? "เลือก Batch (SAP):"
                                : "SAP Batch:"
                              : "Batch (SAP):"}
                          </span>
                          {activeInboundSpec.matchedSapItems.map((sapItem) => {
                            const bCode = (sapItem.batch || "").trim().toUpperCase();
                            const isSelected = activeInboundSpec.resolvedBatch === bCode;
                            const { sapQty } = resolveRmSapBatchQtyAndWeight(
                              sapItem,
                              sapItem.certThickness || "-",
                              sapItem.width || "-",
                              sapItem.length || "-"
                            );
                            return (
                              <button
                                key={`${sapItem.batch}-${sapItem.storageLocation}`}
                                type="button"
                                onClick={() => setSelectedMaterialBatch(bCode)}
                                className={`px-2 py-0.5 rounded-[4px] font-mono text-[11px] font-bold border transition-colors cursor-pointer ${
                                  isSelected
                                    ? "bg-[#107e3e] text-white border-[#107e3e]"
                                    : "bg-white dark:bg-[#0c1930] text-[#1d2d3e] dark:text-slate-200 border-[#c4cfd8] dark:border-[#1e3a5f] hover:border-[#087eaf]"
                                }`}
                              >
                                {bCode}
                                {sapQty > 0 ? ` (${sapQty.toLocaleString()})` : ""}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {/* แสดงสูตรขนาดแผ่น (ถ้าพบข้อมูลใน SAP/สต๊อก) หรือแจ้งเตือนหากยังไม่พบขนาด */}
                  {Boolean(
                    activeInboundSpec.certThickness &&
                      activeInboundSpec.width &&
                      activeInboundSpec.length &&
                      activeInboundSpec.certThickness !== "-"
                  ) ? (
                    <div className="px-3 py-2 rounded-[4px] bg-[#f5f7f9] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono tabular-nums">
                      <span className="text-[#556b82] dark:text-slate-400">
                        {isThai ? "สเปคแผ่น:" : "Spec:"}{" "}
                        <strong className="text-[#1d2d3e] dark:text-slate-100">
                          {`${activeInboundSpec.certThickness} × ${activeInboundSpec.width} × ${activeInboundSpec.length}`}
                        </strong>
                      </span>
                      <span className="text-[#107e3e] dark:text-emerald-400 font-semibold">
                        {`${Number(inboundQtyInput) > 0 ? Number(inboundQtyInput) : 0} × ${activeInboundSpec.certThickness} × ${activeInboundSpec.width} × ${activeInboundSpec.length} × 0.00000785`}
                      </span>
                    </div>
                  ) : inboundBarcodeInput.trim() !== "" &&
                    autoCalculatedInboundWeight <= 0 &&
                    !(
                      internalSubMode === "bundle" &&
                      isBundleWeightManual &&
                      parseFloat(bundleWeightInput.replace(/,/g, "")) > 0
                    ) ? (
                    <div className="px-3 py-1.5 rounded-[4px] bg-[#fef7ec] dark:bg-amber-950/30 border border-[#f5cfa0] dark:border-amber-700/60 text-[11px] font-medium text-[#b45309] dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle size={13} className="shrink-0" />
                      <span>
                        {isThai
                          ? `ยังไม่พบขนาดแผ่น (หนา × กว้าง × ยาว) ของรหัส "${inboundBarcodeInput.trim()}" ในข้อมูล SAP/สต๊อก — ยังสามารถบันทึกจำนวน${internalSubMode === "bundle" ? "หรือคีย์น้ำหนัก (KG) เองได้" : "ได้ และระบบจะคำนวณน้ำหนักให้อัตโนมัติเมื่ออัปโหลดข้อมูล SAP"}`
                          : `Sheet dimensions not found in SAP/Stock for "${inboundBarcodeInput.trim()}" — you can still save quantity${internalSubMode === "bundle" ? " or enter Weight (KG) manually." : "; weight will auto-calculate once SAP data is uploaded."}`}
                      </span>
                    </div>
                  ) : null}

                  {/* แสดงการเช็คยอดในหน้าสต๊อก + ยอดบวกเพิ่ม (+) สำหรับโหมด รับภายใน Batch และ รับภายใน Bundle */}
                  {inboundBarcodeInput.trim() !== "" &&
                    (() => {
                      const isBundleMode = internalSubMode === "bundle";
                      const parsedQty = parseFloat(inboundQtyInput.replace(/,/g, ""));
                      const addQ = isBundleMode
                        ? !Number.isNaN(parsedQty) && parsedQty > 0
                          ? Number(parsedQty.toFixed(2))
                          : 0
                        : !Number.isNaN(parsedQty) && parsedQty > 0
                        ? parsedQty
                        : 1;
                      const manualBundleW =
                        isBundleMode && isBundleWeightManual && bundleWeightInput.trim() !== ""
                          ? parseFloat(bundleWeightInput.replace(/,/g, "").trim())
                          : NaN;
                      const addW = isBundleMode
                        ? !Number.isNaN(manualBundleW) && manualBundleW >= 0
                          ? Number(manualBundleW.toFixed(3))
                          : addQ > 0
                          ? autoCalculatedInboundWeight
                          : 0
                        : autoCalculatedInboundWeight > 0
                        ? autoCalculatedInboundWeight
                        : calculateRmFormulaWeightKg(
                            addQ,
                            activeInboundSpec.certThickness,
                            activeInboundSpec.width,
                            activeInboundSpec.length
                          );
                      const sumW = Number(
                        (activeInboundSpec.existingWeightKg + addW).toFixed(3)
                      );
                      const sumQ = isBundleMode
                        ? Number((activeInboundSpec.existingQty + addQ).toFixed(2))
                        : calculateRmQtyFromWeightKg(
                            sumW,
                            activeInboundSpec.certThickness,
                            activeInboundSpec.width,
                            activeInboundSpec.length
                          ) || Number((activeInboundSpec.existingQty + addQ).toFixed(2));

                      return (
                        <div className="p-2.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f5f8fa] dark:bg-[#0b172c] space-y-2">
                          {activeInboundSpec.otherLocationRecs.length > 0 && (
                            <div className="px-2.5 py-1.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/40 border border-[#b9c9d2] dark:border-sky-800/60 text-[11px] font-semibold text-[#075985] dark:text-sky-300 flex flex-wrap items-center justify-between gap-1.5">
                              <span>
                                {isThai
                                  ? `${isBundleMode ? "Batch" : "Material No."} นี้มีวางแยกอยู่แล้วที่กองอื่น (${activeInboundSpec.otherLocationRecs
                                      .map(
                                        (o) =>
                                          `${o.location}: ${Number(o.inboundQty || 0).toLocaleString()} แผ่น`
                                      )
                                      .join(" · ")})`
                                  : `${isBundleMode ? "Batch" : "Material No."} also stored at: ${activeInboundSpec.otherLocationRecs
                                      .map((o) => `${o.location} (${Number(o.inboundQty || 0)} pcs)`)
                                      .join(", ")}`}
                              </span>
                              <span className="text-[#107e3e] dark:text-emerald-400">
                                {inboundLocation.trim()
                                  ? isThai
                                    ? `แยกวางกอง ${inboundLocation.trim().toUpperCase()} (ไม่รวมยอด)`
                                    : `Separate stack at ${inboundLocation.trim().toUpperCase()}`
                                  : isThai
                                  ? "แยกเก็บตาม Location"
                                  : "Per-location stack"}
                              </span>
                            </div>
                          )}
                          <div className="rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] grid grid-cols-3 divide-x divide-[#e5eaee] dark:divide-[#1e3a5f] text-center font-mono tabular-nums overflow-hidden">
                            <div className="px-2.5 py-1.5">
                              <div className="text-[10.5px] font-sans font-semibold text-[#556b82] dark:text-slate-400">
                                {inboundLocation.trim()
                                  ? isThai
                                    ? `เดิม (${inboundLocation.trim().toUpperCase()})`
                                    : `At ${inboundLocation.trim().toUpperCase()}`
                                  : isThai
                                  ? "สต๊อกเดิม (กองนี้)"
                                  : "In Stack"}
                              </div>
                              <div className="text-[14px] font-bold text-[#075985] dark:text-[#38bdf8] leading-tight mt-0.5">
                                {activeInboundSpec.existingQty.toLocaleString()}{" "}
                                <span className="text-[10.5px] font-sans font-normal">
                                  {isThai ? "แผ่น" : "pcs"}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-[#556b82] dark:text-slate-400 truncate">
                                {activeInboundSpec.existingWeightKg.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}{" "}
                                KG
                              </div>
                            </div>

                            <div className="px-2.5 py-1.5 bg-[#f1faf4]/70 dark:bg-emerald-950/20">
                              <div className="text-[10.5px] font-sans font-semibold text-[#107e3e] dark:text-emerald-400">
                                {isThai ? "+ รับเข้ากองนี้" : "+ Add"}
                              </div>
                              <div className="text-[14px] font-bold text-[#107e3e] dark:text-emerald-300 leading-tight mt-0.5">
                                +{addQ.toLocaleString()}{" "}
                                <span className="text-[10.5px] font-sans font-normal">
                                  {isThai ? "แผ่น" : "pcs"}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-[#107e3e]/80 dark:text-emerald-400/80 truncate">
                                +
                                {addW.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}{" "}
                                KG
                              </div>
                            </div>

                            <div className="px-2.5 py-1.5 bg-[#fef7ec]/70 dark:bg-amber-950/20">
                              <div className="text-[10.5px] font-sans font-semibold text-[#b45309] dark:text-amber-300">
                                {isThai ? "ยอดกองนี้หลังบันทึก" : "Stack Total"}
                              </div>
                              <div className="text-[14px] font-bold text-[#b45309] dark:text-amber-300 leading-tight mt-0.5">
                                {sumQ.toLocaleString()}{" "}
                                <span className="text-[10.5px] font-sans font-normal">
                                  {isThai ? "แผ่น" : "pcs"}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-[#b45309]/80 dark:text-amber-300/80 truncate">
                                {sumW.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}{" "}
                                KG
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                </div>
              )}

              {/* แสดงการเช็คยอดในหน้าสต๊อก + ยอดบวกเพิ่ม (+) สำหรับโหมด รับภายนอก */}
              {inboundCategory === "external" && inboundBarcodeInput.trim() !== "" && (
                <div className="pt-0.5">
                  {(() => {
                    const { addedQty, addedWeightKg } = computeExternalAddition(
                      externalQtyInput,
                      externalWeightInput,
                      activeInboundSpec.certThickness,
                      activeInboundSpec.width,
                      activeInboundSpec.length
                    );
                    const sumQ = Number((activeInboundSpec.existingQty + addedQty).toFixed(2));
                    const sumW = Number((activeInboundSpec.existingWeightKg + addedWeightKg).toFixed(3));
                    return (
                      <div className="rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] grid grid-cols-3 divide-x divide-[#e5eaee] dark:divide-[#1e3a5f] text-center font-mono tabular-nums overflow-hidden">
                        <div className="px-2.5 py-1.5">
                          <div className="text-[10.5px] font-sans font-semibold text-[#556b82] dark:text-slate-400">
                            {isThai ? "สต๊อกเดิม" : "In Stock"}
                          </div>
                          <div className="text-[14px] font-bold text-[#075985] dark:text-[#38bdf8] leading-tight mt-0.5">
                            {activeInboundSpec.existingQty.toLocaleString()}{" "}
                            <span className="text-[10.5px] font-sans font-normal">
                              {isThai ? "แผ่น" : "pcs"}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#556b82] dark:text-slate-400 truncate">
                            {activeInboundSpec.existingWeightKg.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 3,
                            })}{" "}
                            KG
                          </div>
                        </div>

                        <div className="px-2.5 py-1.5 bg-[#f1faf4]/70 dark:bg-emerald-950/20">
                          <div className="text-[10.5px] font-sans font-semibold text-[#107e3e] dark:text-emerald-400">
                            {isThai ? "+ รับเพิ่ม" : "+ Add"}
                          </div>
                          <div className="text-[14px] font-bold text-[#107e3e] dark:text-emerald-300 leading-tight mt-0.5">
                            +{addedQty.toLocaleString()}{" "}
                            <span className="text-[10.5px] font-sans font-normal">
                              {isThai ? "แผ่น" : "pcs"}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#107e3e]/80 dark:text-emerald-400/80 truncate">
                            +
                            {addedWeightKg.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 3,
                            })}{" "}
                            KG
                          </div>
                        </div>

                        <div className="px-2.5 py-1.5 bg-[#fef7ec]/70 dark:bg-amber-950/20">
                          <div className="text-[10.5px] font-sans font-semibold text-[#b45309] dark:text-amber-300">
                            {isThai ? "รวมในสต๊อกใหม่" : "New Total"}
                          </div>
                          <div className="text-[14px] font-bold text-[#b45309] dark:text-amber-300 leading-tight mt-0.5">
                            {sumQ.toLocaleString()}{" "}
                            <span className="text-[10.5px] font-sans font-normal">
                              {isThai ? "แผ่น" : "pcs"}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[#b45309]/80 dark:text-amber-300/80 truncate">
                            {sumW.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 3,
                            })}{" "}
                            KG
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </form>
            )}

            {/* SAP Fiori MessageStrip: Scan feedback banner */}
            {lastScannedBanner.type !== "idle" && (
              <div
                className={`px-3.5 py-2.5 rounded-[4px] border text-[13px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 ${
                  lastScannedBanner.type === "success"
                    ? "bg-[#f1faf4] dark:bg-emerald-950/30 border-[#b7dfc6] dark:border-emerald-700/60 text-[#107e3e] dark:text-emerald-300"
                    : lastScannedBanner.type === "warning"
                    ? "bg-[#fef7ec] dark:bg-amber-950/30 border-[#f5cfa0] dark:border-amber-700/60 text-[#b45309] dark:text-amber-300"
                    : "bg-[#fef2f2] dark:bg-rose-950/30 border-[#fca5a5] dark:border-rose-700/60 text-[#b91c1c] dark:text-rose-300"
                }`}
              >
                <div className="font-semibold flex items-center gap-2">
                  <CheckCircle2 size={15} className="shrink-0" />
                  <span className="break-all sm:break-normal">{lastScannedBanner.message}</span>
                </div>
                {lastScannedBanner.detail && (
                  <span className="text-[12px] opacity-85 font-mono tabular-nums pl-6 sm:pl-0">
                    {lastScannedBanner.detail}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* =================================================================
              INBOUND DATA TABLES (Mobile Card View + Desktop Table View)
             ================================================================= */}
          {inboundCategory === "internal" &&
            internalSubMode === "batch" &&
            (() => {
              const totalItems = filteredInternalBatchRecords.length;
              const totalPages = Math.max(1, Math.ceil(totalItems / internalBatchPageSize));
              const currentPage = Math.min(internalBatchPage, totalPages);
              const startIdx = (currentPage - 1) * internalBatchPageSize;
              const paginatedRows = filteredInternalBatchRecords.slice(
                startIdx,
                startIdx + internalBatchPageSize
              );

              return (
                <div className={`${FIORI_PANEL} overflow-hidden`}>
                  <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] flex items-center justify-between gap-2 bg-[#f7f9fb] dark:bg-[#0d1b33]">
                    <span className="text-[11.5px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
                      {isThai
                        ? `รับภายใน Batch (${totalItems.toLocaleString()})`
                        : `Internal Batch (${totalItems.toLocaleString()})`}
                    </span>

                    <div className="relative flex-1 max-w-[185px] sm:max-w-none sm:flex-none sm:w-60">
                      <Search
                        size={12}
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={inboundSearch}
                        onChange={(e) => setInboundSearch(e.target.value)}
                        placeholder={
                          isThai ? "ค้นหา Material, Batch, Loc..." : "Search..."
                        }
                        className={`${FIORI_SEARCH_INPUT} !h-[26px] sm:!h-[30px] !pl-6 sm:!pl-7 !text-[11px] sm:!text-[11.5px]`}
                      />
                    </div>
                  </div>

                  {/* โหมดมือถือ: แสดงแบบรายการกระชับ 2 บรรทัด สะอาดตา ไม่กินพื้นที่ */}
                  <div className="md:hidden divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                    {paginatedRows.map((r) => {
                      const primaryCode =
                        r.materialNo && r.materialNo !== "-" ? r.materialNo : r.batch;
                      const showSubBatch =
                        Boolean(r.batch && r.batch !== "-" && r.batch !== primaryCode);
                      const hasDims = Boolean(
                        r.certThickness &&
                          r.certThickness !== "-" &&
                          r.width &&
                          r.width !== "-" &&
                          r.length &&
                          r.length !== "-"
                      );
                      const metaParts: string[] = [];
                      if (showSubBatch) metaParts.push(`Batch ${r.batch}`);
                      if (r.grade && r.grade !== "-") metaParts.push(r.grade);
                      if (r.description && r.description !== "-") metaParts.push(r.description);

                      return (
                        <div
                          key={r.id}
                          className="px-2.5 py-2 hover:bg-[#f7f9fb] dark:hover:bg-[#0d1b33]/60 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-1.5 text-[11.5px] leading-tight">
                              <span className="font-mono font-bold text-[#087eaf] dark:text-sky-300 truncate">
                                {primaryCode}
                              </span>
                              <span className="text-slate-300 dark:text-slate-600 shrink-0">·</span>
                              <span className="font-mono font-semibold text-[#1d2d3e] dark:text-slate-200 shrink-0">
                                {r.location}
                              </span>
                              <span className="font-mono font-semibold text-[10.5px] text-[#107e3e] dark:text-emerald-400 shrink-0">
                                {r.machine}
                              </span>
                              {r.isBlocked && (
                                <span className="px-1 py-0.5 rounded-[3px] bg-[#fee2e2] dark:bg-rose-950/70 border border-[#fca5a5] dark:border-rose-800 text-[#b91c1c] dark:text-rose-300 font-bold text-[9.5px] leading-none shrink-0">
                                  BLOCK
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right font-mono tabular-nums leading-tight">
                                <span className="text-[11.5px] font-bold text-[#075985] dark:text-sky-300">
                                  {Number(r.inboundQty || 1).toLocaleString()}
                                </span>
                                <span className="text-[10px] font-sans text-[#556b82] dark:text-slate-400 ml-0.5">
                                  {isThai ? "แผ่น" : "pcs"}
                                </span>
                                <span className="mx-1 text-slate-300 dark:text-slate-600">|</span>
                                <span className="text-[11px] font-semibold text-[#107e3e] dark:text-emerald-400">
                                  {Number(r.weightKg || 0).toLocaleString(undefined, {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </span>
                                <span className="text-[9.5px] font-sans text-[#556b82] dark:text-slate-400 ml-0.5">
                                  kg
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => deleteRmStockFromCloud(r.id)}
                                className="inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[4px] text-slate-400 hover:text-[#b91c1c] hover:bg-[#fee2e2] dark:hover:text-rose-300 dark:hover:bg-rose-950/60 transition-colors cursor-pointer"
                                title={isThai ? "ลบรายการ" : "Delete"}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          {(metaParts.length > 0 || hasDims) && (
                            <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px] text-[#556b82] dark:text-slate-400 leading-tight">
                              <span className="truncate min-w-0">
                                {metaParts.join(" · ") || "-"}
                              </span>
                              {hasDims && (
                                <span className="font-mono tabular-nums shrink-0 text-[#32363a] dark:text-slate-300">
                                  {r.certThickness}×{formatRmWholeDimension(r.width)}×
                                  {formatRmWholeDimension(r.length)}
                                </span>
                              )}
                            </div>
                          )}

                          {r.isBlocked && r.remark && (
                            <div className="mt-0.5 text-[10px] font-medium text-[#b91c1c] dark:text-rose-300 truncate leading-tight">
                              {isThai ? `หมายเหตุ: ${r.remark}` : `Remark: ${r.remark}`}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {totalItems === 0 && (
                      <div className="text-center py-6 text-[12px] text-slate-400">
                        {isThai ? "ไม่มีข้อมูล" : "No records"}
                      </div>
                    )}
                  </div>

                  {/* โหมดหน้าจอคอมพิวเตอร์ / แท็บเล็ตแนวนอน */}
                  <div className="hidden md:block overflow-x-auto">
                    <table key="rm-inbound-internal-batch-table" className="rm-stock-table w-full text-xs">
                      <thead>
                        <tr>
                          <th className="rm-col-left">{isThai ? "เครื่อง" : "Machine"}</th>
                          <th className="rm-col-left">{isThai ? "ใบโอนย้าย" : "Transfer Doc"}</th>
                          <th className="rm-col-left">Location</th>
                          <th className="rm-col-left">Storage Location</th>
                          <th className="rm-col-left">Material No.</th>
                          <th className="rm-col-left">Discription</th>
                          <th className="rm-col-left">Batch</th>
                          <th className="rm-col-right">หนา Certificated.</th>
                          <th className="rm-col-right">กว้าง</th>
                          <th className="rm-col-right">ยาว</th>
                          <th className="rm-col-left">Grade</th>
                          <th className="rm-col-right">{isThai ? "จำนวน" : "Qty"}</th>
                          <th className="rm-col-right">{isThai ? "น้ำหนัก" : "Weight"}</th>
                          <th className="rm-col-right">Unrestr.</th>
                          <th className="rm-col-left">ผู้ผลิต</th>
                          <th className="rm-col-left">{isThai ? "สถานะ / หมายเหตุ" : "Status / Remark"}</th>
                          <th className="rm-col-center">{isThai ? "ลบ" : "Del"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedRows.map((r) => (
                          <tr key={r.id}>
                            <td className="rm-col-left">
                              <span className="inline-block px-2 py-0.5 rounded-[4px] bg-emerald-500/15 text-[#107e3e] dark:text-emerald-300 font-mono font-bold text-[11px]">
                                {r.machine}
                              </span>
                            </td>
                            <td className="rm-col-left font-mono font-semibold text-[#b45309] dark:text-amber-300 whitespace-nowrap">
                              {r.transferDocNo || <span className="text-slate-400 font-normal">-</span>}
                            </td>
                            <td className="rm-col-left">
                              <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-mono font-bold text-[11px]">
                                {r.location}
                              </span>
                            </td>
                            <td className="rm-col-left font-mono font-semibold">{r.storageLocation}</td>
                            <td className="rm-col-left font-mono font-bold text-[#087eaf] dark:text-sky-400">
                              {r.materialNo}
                            </td>
                            <td className="rm-col-left max-w-[240px] truncate" title={r.description}>
                              {r.description}
                            </td>
                            <td className="rm-col-left">
                              <span className="code font-mono font-bold text-[#107e3e] dark:text-emerald-300">
                                {r.batch}
                              </span>
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">{r.certThickness}</td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {formatRmWholeDimension(r.width)}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {formatRmWholeDimension(r.length)}
                            </td>
                            <td className="rm-col-left font-semibold">{r.grade}</td>
                            <td className="rm-col-right font-mono font-bold tabular-nums text-[#075985] dark:text-sky-300">
                              {Number(r.inboundQty || 1).toLocaleString()}
                            </td>
                            <td className="rm-col-right font-mono font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                              {Number(r.weightKg || 0).toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 3,
                              })}
                            </td>
                            <td className="rm-col-right font-mono font-semibold tabular-nums">
                              {r.unrestricted || "-"}
                            </td>
                            <td className="rm-col-left">{r.manufacturer}</td>
                            <td className="rm-col-left max-w-[220px]" title={r.remark || ""}>
                              {r.isBlocked ? (
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="inline-block px-1.5 py-0.5 rounded-[3px] bg-[#fee2e2] dark:bg-rose-950/70 border border-[#fca5a5] dark:border-rose-800 text-[#b91c1c] dark:text-rose-300 font-bold text-[10px] whitespace-nowrap shrink-0">
                                    BLOCK
                                  </span>
                                  {r.remark && (
                                    <span className="text-[11px] text-[#b91c1c] dark:text-rose-300 truncate">
                                      {r.remark}
                                    </span>
                                  )}
                                </div>
                              ) : r.remark ? (
                                <span className="text-[11px] text-[#556b82] dark:text-slate-300 truncate block">
                                  {r.remark}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-center">
                              <button
                                type="button"
                                onClick={() => deleteRmStockFromCloud(r.id)}
                                className={`${FIORI_BTN_ICON_DANGER} !h-[28px] !w-[28px]`}
                                title={isThai ? "ลบรายการ" : "Delete"}
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        ))}
                        {totalItems === 0 && (
                          <tr>
                            <td colSpan={17} className="rm-col-center py-8 text-[13px] text-slate-400">
                              {isThai ? "ไม่มีข้อมูล" : "No records"}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* SAP Fiori Pagination Footer */}
                  <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/70 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px]">
                    <div className="flex items-center gap-1.5 sm:gap-2 text-[#556b82] dark:text-slate-300 font-semibold tabular-nums">
                      <span>
                        {totalItems > 0
                          ? isThai
                            ? `${(startIdx + 1).toLocaleString()}-${Math.min(
                                startIdx + internalBatchPageSize,
                                totalItems
                              ).toLocaleString()} / ${totalItems.toLocaleString()}`
                            : `${startIdx + 1}-${Math.min(
                                startIdx + internalBatchPageSize,
                                totalItems
                              )} / ${totalItems}`
                          : isThai
                          ? "0 รายการ"
                          : "0 items"}
                      </span>
                      <select
                        value={internalBatchPageSize}
                        onChange={(e) => setInternalBatchPageSize(Number(e.target.value) || 20)}
                        className={`${FIORI_SELECT_COMPACT} !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px]`}
                      >
                        {[10, 20, 50, 100].map((size) => (
                          <option key={size} value={size}>
                            {isThai ? `${size}/หน้า` : `${size}/pg`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() => setInternalBatchPage((p) => Math.max(1, p - 1))}
                        className={`${FIORI_BTN_COMPACT_SECONDARY} !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px]`}
                      >
                        {isThai ? "ก่อนหน้า" : "Prev"}
                      </button>

                      <span className="inline-flex h-[24px] sm:h-[26px] items-center px-2 sm:px-2.5 rounded-[4px] bg-white dark:bg-[#0d1b33] border border-[#d9e0e5] dark:border-[#1e3a5f] font-mono text-[10.5px] sm:text-[11px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                        {`${currentPage} / ${totalPages}`}
                      </span>

                      <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() => setInternalBatchPage((p) => Math.min(totalPages, p + 1))}
                        className={`${FIORI_BTN_COMPACT_PRIMARY} !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px]`}
                      >
                        {isThai ? "ถัดไป" : "Next"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

          {inboundCategory === "internal" && internalSubMode === "bundle" && (
            <div className={`${FIORI_PANEL} overflow-hidden`}>
              <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] flex items-center justify-between gap-2 bg-[#f7f9fb] dark:bg-[#0d1b33]">
                <span className="text-[11.5px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
                  {isThai
                    ? `รับภายใน HU (${filteredInternalBundleRecords.length.toLocaleString()})`
                    : `Internal HU (${filteredInternalBundleRecords.length.toLocaleString()})`}
                </span>

                <div className="relative flex-1 max-w-[180px] sm:max-w-none sm:flex-none sm:w-60">
                  <Search
                    size={12}
                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={inboundSearch}
                    onChange={(e) => setInboundSearch(e.target.value)}
                    placeholder={isThai ? "ค้นหา HU, Batch, Loc..." : "Search..."}
                    className={`${FIORI_SEARCH_INPUT} !h-[26px] sm:!h-[30px] !pl-6 sm:!pl-7 !text-[11px] sm:!text-[11.5px]`}
                  />
                </div>
              </div>

              {/* โหมดมือถือ: แสดงแบบรายการกระชับ 2 บรรทัด สะอาดตา ไม่ต้องเลื่อนซ้าย-ขวา */}
              <div className="md:hidden divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                {filteredInternalBundleRecords.slice(0, 100).map((r) => {
                  const huCode = r.batchHu || r.batch || "-";
                  const showSubBatch = Boolean(r.batch && r.batch !== "-" && r.batch !== huCode);
                  const hasDims = Boolean(
                    r.certThickness &&
                      r.certThickness !== "-" &&
                      r.width &&
                      r.width !== "-" &&
                      r.length &&
                      r.length !== "-"
                  );
                  const metaParts: string[] = [];
                  if (showSubBatch) metaParts.push(`Batch ${r.batch}`);
                  if (r.description && r.description !== "-") metaParts.push(r.description);

                  return (
                    <div
                      key={r.id}
                      className="px-2.5 py-2 hover:bg-[#f7f9fb] dark:hover:bg-[#0d1b33]/60 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-1.5 text-[11.5px] leading-tight">
                          <span className="font-mono font-bold text-[#4338ca] dark:text-indigo-300 truncate">
                            {huCode}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600 shrink-0">·</span>
                          <span className="font-mono font-semibold text-[#1d2d3e] dark:text-slate-200 shrink-0">
                            {r.location}
                          </span>
                          <span className="font-mono font-semibold text-[10.5px] text-[#4338ca] dark:text-indigo-400 shrink-0">
                            {r.machine}
                          </span>
                          {r.isBlocked && (
                            <span className="px-1 py-0.5 rounded-[3px] bg-[#fee2e2] dark:bg-rose-950/70 border border-[#fca5a5] dark:border-rose-800 text-[#b91c1c] dark:text-rose-300 font-bold text-[9.5px] leading-none shrink-0">
                              BLOCK
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right font-mono tabular-nums leading-tight">
                            <span className="text-[11.5px] font-bold text-[#075985] dark:text-sky-300">
                              {Number(r.inboundQty || 1).toLocaleString()}
                            </span>
                            <span className="text-[10px] font-sans text-[#556b82] dark:text-slate-400 ml-0.5">
                              {isThai ? "แผ่น" : "pcs"}
                            </span>
                            <span className="mx-1 text-slate-300 dark:text-slate-600">|</span>
                            <span className="text-[11px] font-semibold text-[#107e3e] dark:text-emerald-400">
                              {Number(r.weightKg || 0).toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            <span className="text-[9.5px] font-sans text-[#556b82] dark:text-slate-400 ml-0.5">
                              kg
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => deleteRmStockFromCloud(r.id)}
                            className="inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[4px] text-slate-400 hover:text-[#b91c1c] hover:bg-[#fee2e2] dark:hover:text-rose-300 dark:hover:bg-rose-950/60 transition-colors cursor-pointer"
                            title={isThai ? "ลบรายการ" : "Delete"}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {(metaParts.length > 0 || hasDims) && (
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px] text-[#556b82] dark:text-slate-400 leading-tight">
                          <span className="truncate min-w-0">
                            {metaParts.join(" · ") || "-"}
                          </span>
                          {hasDims && (
                            <span className="font-mono tabular-nums shrink-0 text-[#32363a] dark:text-slate-300">
                              {r.certThickness}×{formatRmWholeDimension(r.width)}×
                              {formatRmWholeDimension(r.length)}
                            </span>
                          )}
                        </div>
                      )}

                      {r.isBlocked && r.remark && (
                        <div className="mt-0.5 text-[10px] font-medium text-[#b91c1c] dark:text-rose-300 truncate leading-tight">
                          {isThai ? `หมายเหตุ: ${r.remark}` : `Remark: ${r.remark}`}
                        </div>
                      )}
                    </div>
                  );
                })}
                {filteredInternalBundleRecords.length === 0 && (
                  <div className="text-center py-6 text-[12px] text-slate-400">
                    {isThai ? "ไม่มีข้อมูล" : "No records"}
                  </div>
                )}
              </div>

              {/* โหมดหน้าจอคอมพิวเตอร์ / แท็บเล็ตแนวนอน */}
              <div className="hidden md:block overflow-x-auto">
                <table key="rm-inbound-internal-bundle-table" className="rm-stock-table w-full text-xs">
                  <thead>
                    <tr>
                      <th className="rm-col-left">{isThai ? "เครื่อง" : "Machine"}</th>
                      <th className="rm-col-left">{isThai ? "ใบโอนย้าย" : "Transfer Doc"}</th>
                      <th className="rm-col-left">Location</th>
                      <th className="rm-col-left">Batch</th>
                      <th className="rm-col-left">BAHCH HU</th>
                      <th className="rm-col-right">จำนวนรับเข้า</th>
                      <th className="rm-col-right">น้ำหนักรับเข้า</th>
                      <th className="rm-col-left">Material Description</th>
                      <th className="rm-col-left">{isThai ? "สถานะ / หมายเหตุ" : "Status / Remark"}</th>
                      <th className="rm-col-center">{isThai ? "ลบ" : "Del"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInternalBundleRecords.slice(0, 100).map((r) => (
                      <tr key={r.id}>
                        <td className="rm-col-left">
                          <span className="inline-block px-2 py-0.5 rounded-[4px] bg-indigo-500/15 text-[#4338ca] dark:text-indigo-300 font-mono font-bold text-[11px]">
                            {r.machine}
                          </span>
                        </td>
                        <td className="rm-col-left font-mono font-semibold text-[#b45309] dark:text-amber-300 whitespace-nowrap">
                          {r.transferDocNo || <span className="text-slate-400 font-normal">-</span>}
                        </td>
                        <td className="rm-col-left">
                          <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-mono font-bold text-[11px]">
                            {r.location}
                          </span>
                        </td>
                        <td className="rm-col-left font-mono font-semibold text-[#1d2d3e] dark:text-slate-200">
                          {r.batch}
                        </td>
                        <td className="rm-col-left">
                          <span className="code font-mono font-bold text-[#4338ca] dark:text-indigo-300">
                            {r.batchHu || "-"}
                          </span>
                        </td>
                        <td className="rm-col-right font-mono font-bold tabular-nums">
                          {Number(r.inboundQty || 1).toLocaleString()}
                        </td>
                        <td className="rm-col-right font-mono font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                          {Number(r.weightKg || 0).toLocaleString()}
                        </td>
                        <td className="rm-col-left max-w-[280px] truncate" title={r.description}>
                          {r.description}
                        </td>
                        <td className="rm-col-left max-w-[220px]" title={r.remark || ""}>
                          {r.isBlocked ? (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="inline-block px-1.5 py-0.5 rounded-[3px] bg-[#fee2e2] dark:bg-rose-950/70 border border-[#fca5a5] dark:border-rose-800 text-[#b91c1c] dark:text-rose-300 font-bold text-[10px] whitespace-nowrap shrink-0">
                                BLOCK
                              </span>
                              {r.remark && (
                                <span className="text-[11px] text-[#b91c1c] dark:text-rose-300 truncate">
                                  {r.remark}
                                </span>
                              )}
                            </div>
                          ) : r.remark ? (
                            <span className="text-[11px] text-[#556b82] dark:text-slate-300 truncate block">
                              {r.remark}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="rm-col-center">
                          <button
                            type="button"
                            onClick={() => deleteRmStockFromCloud(r.id)}
                            className={`${FIORI_BTN_ICON_DANGER} !h-[28px] !w-[28px]`}
                            title={isThai ? "ลบรายการ" : "Delete"}
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredInternalBundleRecords.length === 0 && (
                      <tr>
                        <td colSpan={10} className="rm-col-center py-8 text-[13px] text-slate-400">
                          {isThai ? "ไม่มีข้อมูล" : "No records"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {inboundCategory === "external" && (
            <div className={`${FIORI_PANEL} overflow-hidden`}>
              <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] flex items-center justify-between gap-2 bg-[#f7f9fb] dark:bg-[#0d1b33]">
                <span className="text-[11.5px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
                  {isThai
                    ? `รับภายนอก (${filteredExternalRecords.length.toLocaleString()})`
                    : `External (${filteredExternalRecords.length.toLocaleString()})`}
                </span>

                <div className="relative flex-1 max-w-[190px] sm:max-w-none sm:flex-none sm:w-60">
                  <Search
                    size={12}
                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={inboundSearch}
                    onChange={(e) => setInboundSearch(e.target.value)}
                    placeholder={isThai ? "ค้นหา Batch, Vendor..." : "Search..."}
                    className={`${FIORI_SEARCH_INPUT} !h-[26px] sm:!h-[30px] !pl-6 sm:!pl-7 !text-[11px] sm:!text-[11.5px]`}
                  />
                </div>
              </div>

              {/* โหมดมือถือ: แสดงแบบรายการกระชับ 2 บรรทัด สะอาดตา ไม่กินพื้นที่ */}
              <div className="md:hidden divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                {filteredExternalRecords.slice(0, 50).map((r) => {
                  const hasDims = Boolean(
                    r.certThickness &&
                      r.certThickness !== "-" &&
                      r.width &&
                      r.width !== "-" &&
                      r.length &&
                      r.length !== "-"
                  );
                  const metaParts: string[] = [];
                  if (r.materialNo && r.materialNo !== "-") metaParts.push(r.materialNo);
                  if (r.grade && r.grade !== "-") metaParts.push(r.grade);
                  if (r.description && r.description !== "-") metaParts.push(r.description);

                  return (
                    <div
                      key={r.id}
                      className="px-2.5 py-2 hover:bg-[#f7f9fb] dark:hover:bg-[#0d1b33]/60 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-1.5 text-[11.5px] leading-tight">
                          <span className="font-mono font-bold text-[#087eaf] dark:text-sky-300 truncate">
                            {r.batch}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600 shrink-0">·</span>
                          <span className="font-mono font-semibold text-[#1d2d3e] dark:text-slate-200 shrink-0">
                            {r.location}
                          </span>
                          {r.manufacturer && r.manufacturer !== "-" && (
                            <>
                              <span className="text-slate-300 dark:text-slate-600 shrink-0">·</span>
                              <span className="font-semibold text-[10.5px] text-[#4338ca] dark:text-indigo-300 truncate max-w-[85px]">
                                {r.manufacturer}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right font-mono tabular-nums leading-tight">
                            <span className="text-[11.5px] font-bold text-[#075985] dark:text-sky-300">
                              {Number(r.inboundQty || 1).toLocaleString()}
                            </span>
                            <span className="text-[10px] font-sans text-[#556b82] dark:text-slate-400 ml-0.5">
                              {isThai ? "แผ่น" : "pcs"}
                            </span>
                            <span className="mx-1 text-slate-300 dark:text-slate-600">|</span>
                            <span className="text-[11px] font-semibold text-[#107e3e] dark:text-emerald-400">
                              {Number(r.weightKg || 0).toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                            <span className="text-[9.5px] font-sans text-[#556b82] dark:text-slate-400 ml-0.5">
                              kg
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => deleteRmStockFromCloud(r.id)}
                            className="inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[4px] text-slate-400 hover:text-[#b91c1c] hover:bg-[#fee2e2] dark:hover:text-rose-300 dark:hover:bg-rose-950/60 transition-colors cursor-pointer"
                            title={isThai ? "ลบรายการ" : "Delete"}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {(metaParts.length > 0 || hasDims) && (
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px] text-[#556b82] dark:text-slate-400 leading-tight">
                          <span className="truncate min-w-0">
                            {metaParts.join(" · ") || "-"}
                          </span>
                          {hasDims && (
                            <span className="font-mono tabular-nums shrink-0 text-[#32363a] dark:text-slate-300">
                              {r.certThickness}×{formatRmWholeDimension(r.width)}×
                              {formatRmWholeDimension(r.length)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {filteredExternalRecords.length === 0 && (
                  <div className="text-center py-6 text-[12px] text-slate-400">
                    {isThai ? "ไม่มีข้อมูล" : "No records"}
                  </div>
                )}
              </div>

              {/* โหมดหน้าจอคอมพิวเตอร์ */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr>
                      <th>Location</th>
                      <th>Vendor</th>
                      <th>Storage Location</th>
                      <th>Material No.</th>
                      <th>Discription</th>
                      <th>Batch</th>
                      <th className="text-right">หนา Certificated.</th>
                      <th className="text-right">กว้าง</th>
                      <th className="text-right">ยาว</th>
                      <th>Grade</th>
                      <th className="text-right">{isThai ? "จำนวน" : "Qty"}</th>
                      <th className="text-right">{isThai ? "น้ำหนัก (KG)" : "Weight (KG)"}</th>
                      <th className="text-center">{isThai ? "ลบ" : "Del"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExternalRecords.slice(0, 100).map((r) => (
                      <tr key={r.id}>
                        <td>
                          <span className="px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-mono font-bold text-[11px]">
                            {r.location}
                          </span>
                        </td>
                        <td className="font-semibold text-[#4338ca] dark:text-indigo-300">
                          {r.manufacturer || "-"}
                        </td>
                        <td className="font-mono font-semibold">{r.storageLocation}</td>
                        <td className="font-mono text-[#087eaf] dark:text-sky-400">
                          {r.materialNo}
                        </td>
                        <td className="max-w-[240px] truncate" title={r.description}>
                          {r.description}
                        </td>
                        <td>
                          <span className="code font-mono font-bold text-[#087eaf] dark:text-sky-300">
                            {r.batch}
                          </span>
                        </td>
                        <td className="font-mono tabular-nums text-right">{r.certThickness}</td>
                        <td className="font-mono tabular-nums text-right">{r.width}</td>
                        <td className="font-mono tabular-nums text-right">{r.length}</td>
                        <td className="font-semibold">{r.grade}</td>
                        <td className="font-mono font-bold tabular-nums text-right text-[#075985] dark:text-sky-300">
                          {Number(r.inboundQty || 1).toLocaleString()}
                        </td>
                        <td className="font-mono font-bold tabular-nums text-right text-[#107e3e] dark:text-emerald-400">
                          {Number(r.weightKg || 0).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 3,
                          })}
                        </td>
                        <td className="text-center">
                          <button
                            type="button"
                            onClick={() => deleteRmStockFromCloud(r.id)}
                            className={`${FIORI_BTN_ICON_DANGER} !h-[28px] !w-[28px]`}
                            title={isThai ? "ลบรายการ" : "Delete"}
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredExternalRecords.length === 0 && (
                      <tr>
                        <td colSpan={13} className="text-center py-8 text-[13px] text-slate-400">
                          {isThai ? "ไม่มีข้อมูล" : "No records"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: - เตรียมเบิก (อัปโหลดแผนผลิต + รายการเตรียมเบิก)
         ===================================================================== */}
      {activeMode === "outbound" && (
        <RmStagingPlanTab
          rmStagingOrders={rmStagingOrders}
          rmStock={rmStock}
          rmTransactions={rmTransactions}
          isThai={isThai}
          playBeep={playBeep}
          onLogTransaction={onLogTransaction}
        />
      )}

      {/* =====================================================================
          TAB 3: จ่ายออก (สแกนบาร์โค้ดและระบุจำนวนตัดออกจากหน้าสต๊อก)
         ===================================================================== */}
      {activeMode === "operator_receive" && (
        <RmIssueTab
          batchStockRows={batchStockComparison}
          bundleStockRows={bundleStockComparison}
          rmStock={rmStock}
          rmSapItems={rmSapItems}
          sapByBatch={sapByBatch}
          sapByHu={sapByHu}
          rmTransactions={rmTransactions}
          rmStagingOrders={rmStagingOrders}
          isThai={isThai}
          playBeep={playBeep}
          onLogTransaction={onLogTransaction}
        />
      )}

      {/* =====================================================================
          TAB 4: ย้าย Layout
         ===================================================================== */}
      {activeMode === "relocate_layout" && (
        <>
          {isRelocateCameraOpen && (
            <div
              className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex justify-center items-start pt-2.5 sm:pt-5 px-2.5 sm:px-4 pb-6 overflow-y-auto"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setIsRelocateCameraOpen(false);
                }
              }}
            >
              <div className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-[#0d1b33]/95 border border-[#1e3a5f] text-white shadow-sm">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
                    <Camera size={13} className="text-[#38bdf8] shrink-0" />
                    <span>
                      {relocateCameraTarget === "location"
                        ? isThai
                          ? "สแกน QR Code / บาร์โค้ด Location ปลายทาง"
                          : "Scan Target Location QR / Barcode"
                        : isThai
                        ? "สแกน QR Code / บาร์โค้ด Batch / BAHCH HU"
                        : "Scan Batch / BAHCH HU QR / Barcode"}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono text-sky-300/90">
                    {isThai ? "ย้าย Layout" : "RELOCATE"}
                  </span>
                </div>
                <CameraBarcodeScanner
                  isThai={isThai}
                  barcodeOnly={false}
                  allowQrAndBarcode={true}
                  compactTopLayout={true}
                  preserveFullCode={true}
                  placeholderText={
                    relocateCameraTarget === "location" ? "Location" : "Batch / BAHCH HU"
                  }
                  onClose={() => setIsRelocateCameraOpen(false)}
                  onScan={(decodedText) => {
                    const cleaned = String(decodedText || "")
                      .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
                      .trim()
                      .toUpperCase();
                    if (!cleaned) return;
                    setIsRelocateCameraOpen(false);
                    if (relocateCameraTarget === "location") {
                      setRelocateTargetLoc(cleaned);
                    } else {
                      const extracted = isValidRmBatchHu(cleaned)
                        ? normalizeRmHuCandidate(cleaned)
                        : cleaned;
                      setRelocateScanInput(extracted);
                      setRelocateSourceRecordId("");
                    }
                    playBeep("success");
                  }}
                />
              </div>
            </div>
          )}

        <div className={`${FIORI_PANEL} overflow-hidden`}>
          <div className="px-3.5 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ArrowRightLeft size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isThai ? "ย้าย Layout" : "Relocate Layout"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveMode("layout_3d")}
              className={FIORI_BTN_SECONDARY}
            >
              <Box size={13} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span>{isThai ? "เปิด Layout 3D (อาคาร 03)" : "Open 3D Layout (FAC03)"}</span>
            </button>
          </div>

          <div className="p-3 grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
            <div className="space-y-1">
              <label className={FIORI_LABEL}>
                <MapPin size={12} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>{isThai ? "Location ปลายทาง (อาคาร 03)" : "Target Location (FAC03)"}</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={relocateTargetLoc}
                  onChange={(e) => setRelocateTargetLoc(e.target.value.toUpperCase())}
                  placeholder={isThai ? "เช่น FAC03/3-01" : "e.g. FAC03/3-01"}
                  className={`${FIORI_CONTROL_INPUT} flex-1 min-w-0 px-2.5 font-mono font-semibold`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setRelocateCameraTarget("location");
                    setIsRelocateCameraOpen(true);
                  }}
                  title={isThai ? "สแกน QR Code / บาร์โค้ด Location" : "Scan Location QR / Barcode"}
                  className={`${FIORI_BTN_SECONDARY} !px-2.5 shrink-0`}
                >
                  <Camera size={13} />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className={FIORI_LABEL}>
                <Barcode size={12} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>Batch / BAHCH HU</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={relocateScanInput}
                  onChange={(e) => {
                    setRelocateScanInput(e.target.value.toUpperCase());
                    setRelocateSourceRecordId("");
                  }}
                  placeholder="Batch / BAHCH HU"
                  className={`${FIORI_CONTROL_INPUT} flex-1 min-w-0 px-2.5 font-mono font-semibold`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setRelocateCameraTarget("batch");
                    setIsRelocateCameraOpen(true);
                  }}
                  title={isThai ? "สแกน QR Code / บาร์โค้ด Batch / HU" : "Scan Batch / HU QR / Barcode"}
                  className={`${FIORI_BTN_SECONDARY} !px-2.5 shrink-0`}
                >
                  <Camera size={13} />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                const code = relocateScanInput.trim().toUpperCase();
                const target = relocateTargetLoc.trim().toUpperCase();
                if (!target || !code) {
                  showToast(
                    isThai ? "ระบุ Location และรหัส" : "Enter location and barcode",
                    "warning"
                  );
                  return;
                }
                const matches = rmStock.filter(
                  (r) =>
                    r.status !== "issued" &&
                    (r.batch.toUpperCase() === code ||
                      (r.batchHu && r.batchHu.toUpperCase() === code))
                );
                if (matches.length === 0) {
                  showToast(isThai ? `ไม่พบรหัส ${code}` : `${code} not found`, "error");
                  return;
                }
                const match =
                  (relocateSourceRecordId
                    ? matches.find((m) => m.id === relocateSourceRecordId)
                    : undefined) || matches[0];
                await relocateRmStockInCloud({
                  recordIds: [match.id],
                  targetLocation: target,
                });
                setRelocateScanInput("");
                setRelocateSourceRecordId("");
                playBeep("success");
                showToast(
                  isThai
                    ? `ย้าย ${code} (${match.location}) -> ${target}`
                    : `Relocated ${code} (${match.location}) -> ${target}`,
                  "success"
                );
              }}
              className={`${FIORI_BTN_PRIMARY} w-full md:w-auto px-3.5`}
            >
              <CheckCircle2 size={13} />
              <span>{isThai ? "บันทึกการย้าย" : "Save"}</span>
            </button>
          </div>

          {(() => {
            const code = relocateScanInput.trim().toUpperCase();
            if (!code) return null;
            const matches = rmStock.filter(
              (r) =>
                r.status !== "issued" &&
                (r.batch.toUpperCase() === code ||
                  (r.batchHu && r.batchHu.toUpperCase() === code))
            );
            if (matches.length <= 1) return null;
            const selectedId = relocateSourceRecordId || matches[0].id;
            return (
              <div className="px-4 pb-4 flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-semibold text-[#075985] dark:text-[#38bdf8]">
                  {isThai
                    ? `พบ ${code} อยู่หลายกอง — เลือกกองต้นทางที่ต้องการย้าย:`
                    : `Multiple stacks for ${code} — choose source location:`}
                </span>
                {matches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setRelocateSourceRecordId(m.id)}
                    className={
                      selectedId === m.id
                        ? FIORI_BTN_COMPACT_PRIMARY
                        : FIORI_BTN_COMPACT_SECONDARY
                    }
                  >
                    <span className="font-mono">
                      {m.location} ({Number(m.inboundQty || 0).toLocaleString()}{" "}
                      {isThai ? "แผ่น" : "pcs"})
                    </span>
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
        </>
      )}

      {/* =====================================================================
          TAB 4B: Layout 3D เหล็กแผ่น RM (อาคาร 03 — ประตู FAC03/1, FAC03/2, FAC03/3)
         ===================================================================== */}
      {activeMode === "layout_3d" && (
        <div className="flex-1 min-h-0 flex flex-col">
          <RmWarehouse3DView
            batchStockRows={batchStockComparison}
            bundleStockRows={bundleStockComparison}
            rmStock={rmStock}
            customSlotCodes={rmFac03SlotsConfig.customSlots}
            hiddenSlotCodes={rmFac03SlotsConfig.hiddenSlots}
            slotPositions={rmFac03SlotsConfig.slotPositions || {}}
            slotCoords={rmFac03SlotsConfig.slotCoords || {}}
            isThai={isThai}
            onRelocateToSlot={async (recordId, targetLocation) => {
              await relocateRmStockInCloud({
                recordIds: [recordId],
                targetLocation,
              });
              playBeep("success");
              showToast(
                isThai
                  ? `ย้ายเหล็กแผ่นลงกอง ${targetLocation} สำเร็จ`
                  : `Moved steel sheets to ${targetLocation}`,
                "success"
              );
            }}
            onAddEmptySlots={async (newCodes) => {
              const normalizedNew = newCodes
                .map((c) => c.trim().toUpperCase())
                .filter(Boolean);
              if (normalizedNew.length === 0) return;
              const newSet = new Set(normalizedNew);
              const customAdditions = normalizedNew.filter(
                (c) => !isDefaultFac03SlotCode(c)
              );
              const nextPositions: Record<string, number> = {
                ...(rmFac03SlotsConfig.slotPositions || {}),
              };

              // Track used grid cells >= baseRowsCapacity per gate so overflow/alphanumeric stacks never shift or collide
              const usedOverflowByGate: Record<1 | 2 | 3, Set<number>> = {
                1: new Set<number>(),
                2: new Set<number>(),
                3: new Set<number>(),
              };
              rmFac03SlotsConfig.customSlots.forEach((rawCode) => {
                const p = parseFac03StackLocation(rawCode);
                if (!p) return;
                const spec = getFac03GateLayoutSpec(p.gate);
                const posIdx = nextPositions[p.canonical];
                if (typeof posIdx === "number" && posIdx >= spec.baseRowsCapacity) {
                  usedOverflowByGate[p.gate].add(posIdx);
                } else if (
                  p.stackNo > spec.baseRowsCapacity &&
                  p.stackNo <= spec.baseRowsCapacity + spec.colsPerRow
                ) {
                  usedOverflowByGate[p.gate].add(p.stackNo - 1);
                }
              });

              normalizedNew.forEach((code) => {
                const p = parseFac03StackLocation(code);
                if (!p) return;
                const spec = getFac03GateLayoutSpec(p.gate);
                if (p.stackNo >= 1 && p.stackNo <= spec.baseRowsCapacity) return;
                if (typeof nextPositions[p.canonical] === "number") return;
                if (
                  p.stackNo > spec.baseRowsCapacity &&
                  p.stackNo <= spec.baseRowsCapacity + spec.colsPerRow &&
                  !usedOverflowByGate[p.gate].has(p.stackNo - 1)
                ) {
                  usedOverflowByGate[p.gate].add(p.stackNo - 1);
                  return;
                }
                let idx = spec.baseRowsCapacity;
                while (usedOverflowByGate[p.gate].has(idx)) {
                  idx += 1;
                }
                usedOverflowByGate[p.gate].add(idx);
                nextPositions[p.canonical] = idx;
              });

              const saved = await saveRmFac03SlotsConfigToCloud({
                customSlots: [...rmFac03SlotsConfig.customSlots, ...customAdditions],
                hiddenSlots: rmFac03SlotsConfig.hiddenSlots.filter(
                  (c) => !newSet.has(c.trim().toUpperCase())
                ),
                slotPositions: nextPositions,
                slotCoords: rmFac03SlotsConfig.slotCoords || {},
              });
              setRmFac03SlotsConfig(saved);
              playBeep("success");
              showToast(
                isThai
                  ? `เพิ่มกองเหล็กเปล่า ${normalizedNew.join(", ")} สำเร็จ`
                  : `Added empty stack(s): ${normalizedNew.join(", ")}`,
                "success"
              );
            }}
            onRemoveEmptySlots={async (slotCodes) => {
              const normalizedRemove = slotCodes
                .map((c) => c.trim().toUpperCase())
                .filter(Boolean);
              if (normalizedRemove.length === 0) return;
              const removeSet = new Set(normalizedRemove);
              const defaultToHide = normalizedRemove.filter((c) =>
                isDefaultFac03SlotCode(c)
              );
              const nextPositions: Record<string, number> = {
                ...(rmFac03SlotsConfig.slotPositions || {}),
              };
              const nextCoords = { ...(rmFac03SlotsConfig.slotCoords || {}) };
              normalizedRemove.forEach((c) => {
                delete nextPositions[c];
                delete nextCoords[c];
              });

              const saved = await saveRmFac03SlotsConfigToCloud({
                customSlots: rmFac03SlotsConfig.customSlots.filter(
                  (c) => !removeSet.has(c.trim().toUpperCase())
                ),
                hiddenSlots: [...rmFac03SlotsConfig.hiddenSlots, ...defaultToHide],
                slotPositions: nextPositions,
                slotCoords: nextCoords,
              });
              setRmFac03SlotsConfig(saved);
              playBeep("success");
              showToast(
                isThai
                  ? normalizedRemove.length === 1
                    ? `ลบกองเปล่า ${normalizedRemove[0]} แล้ว`
                    : `ลบกองเปล่า ${normalizedRemove.length} กองแล้ว (${normalizedRemove.join(", ")})`
                  : normalizedRemove.length === 1
                    ? `Removed empty stack ${normalizedRemove[0]}`
                    : `Removed ${normalizedRemove.length} empty stacks`,
                "success"
              );
            }}
            onUpdateSlotCoord={async (slotCode, coord) => {
              const cleanCode = slotCode.trim().toUpperCase();
              const nextCoords = { ...(rmFac03SlotsConfig.slotCoords || {}) };
              if (coord) {
                nextCoords[cleanCode] = coord;
              } else {
                delete nextCoords[cleanCode];
              }
              const saved = await saveRmFac03SlotsConfigToCloud({
                ...rmFac03SlotsConfig,
                slotCoords: nextCoords,
              });
              setRmFac03SlotsConfig(saved);
              showToast(
                coord
                  ? isThai
                    ? `บันทึกตำแหน่งใหม่ของกอง ${cleanCode} แล้ว`
                    : `Saved new position for ${cleanCode}`
                  : isThai
                    ? `คืนตำแหน่งเดิมของกอง ${cleanCode} แล้ว`
                    : `Reset position for ${cleanCode}`,
                "success"
              );
            }}
            onResetAllSlotCoords={async () => {
              const saved = await saveRmFac03SlotsConfigToCloud({
                ...rmFac03SlotsConfig,
                slotCoords: {},
              });
              setRmFac03SlotsConfig(saved);
              playBeep("success");
              showToast(
                isThai
                  ? "คืนตำแหน่งเดิมของทุกกองเรียบร้อยแล้ว"
                  : "Reset all stack positions to default grid",
                "success"
              );
            }}
          />
        </div>
      )}

      {/* =====================================================================
          TAB 4C: พื้นที่ (สรุปความจุและผังช่องจัดเก็บเหล็กแผ่น RM อาคาร 03)
         ===================================================================== */}
      {activeMode === "space_management" && (
        <RmSpaceManagementTab
          rmStock={rmStock}
          rmLayouts={rmLayouts}
          customSlotCodes={rmFac03SlotsConfig.customSlots}
          hiddenSlotCodes={rmFac03SlotsConfig.hiddenSlots}
          isThai={isThai}
          onOpen3DLayout={() => setActiveMode("layout_3d")}
        />
      )}

      {/* =====================================================================
          TAB 5: สต๊อก (แยกตาราง สต๊อก Batch และ สต๊อก Bundle ชัดเจน + เทียบสต๊อก SAP)
         ===================================================================== */}
      {activeMode === "stock_balance" && (
        <div className={`${FIORI_PANEL} overflow-hidden`}>
          {/* SAP Fiori 2-Row Filter & Action Bar */}
          <div className="px-2.5 py-2 sm:px-3.5 sm:py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] space-y-1.5 sm:space-y-2 bg-[#f7f9fb] dark:bg-[#0d1b33]">
            {/* Row 1: Toggle สต๊อก Batch / สต๊อก Bundle + ปุ่มรีเฟรช + ปุ่มอัปโหลด Bundle SAP (ซ่อนปุ่มอัปโหลดบนมือถือ) */}
            <div className="flex items-center justify-between gap-1.5 sm:gap-2 flex-nowrap sm:flex-wrap">
              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 sm:flex-initial">
                <button
                  type="button"
                  onClick={() => setStockTableType("batch")}
                  className={`${
                    stockTableType === "batch" ? FIORI_BTN_SUCCESS : FIORI_BTN_SECONDARY
                  } flex-1 sm:flex-initial !h-[26px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px] !gap-1 sm:!gap-1.5`}
                >
                  <Barcode size={12} className="shrink-0 sm:w-[13px] sm:h-[13px]" />
                  <span className="tabular-nums truncate">
                    {isThai ? (
                      <>
                        <span className="hidden sm:inline">สต๊อก </span>Batch ({batchStockComparison.length.toLocaleString()})
                      </>
                    ) : (
                      <>
                        Batch<span className="hidden sm:inline"> Stock</span> ({batchStockComparison.length.toLocaleString()})
                      </>
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStockTableType("bundle");
                    if (stockCompareFilter === "blocked") {
                      setStockCompareFilter("ALL");
                    }
                  }}
                  className={`${
                    stockTableType === "bundle" ? FIORI_BTN_BUNDLE : FIORI_BTN_SECONDARY
                  } flex-1 sm:flex-initial !h-[26px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px] !gap-1 sm:!gap-1.5`}
                >
                  <ScanLine size={12} className="shrink-0 sm:w-[13px] sm:h-[13px]" />
                  <span className="tabular-nums truncate">
                    {isThai ? (
                      <>
                        <span className="hidden sm:inline">สต๊อก </span>Bundle ({bundleStockComparison.length.toLocaleString()})
                      </>
                    ) : (
                      <>
                        Bundle<span className="hidden sm:inline"> Stock</span> ({bundleStockComparison.length.toLocaleString()})
                      </>
                    )}
                  </span>
                </button>
              </div>

              {/* Right Action Buttons: Refresh Stock Data + Bundle SAP Upload (Desktop Only) */}
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleRefreshStockData}
                  disabled={isRefreshingStock}
                  className={`${FIORI_BTN_SECONDARY} !h-[26px] sm:!h-[30px] !px-2 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px] !gap-1 sm:!gap-1.5`}
                  title={
                    isThai
                      ? "ดึงข้อมูลสต๊อกและ SAP ล่าสุดจากฐานข้อมูล"
                      : "Fetch latest stock and SAP data"
                  }
                >
                  <RefreshCw
                    size={12}
                    className={`sm:w-[13px] sm:h-[13px] ${isRefreshingStock ? "animate-spin" : ""}`}
                  />
                  <span>
                    {isRefreshingStock ? (
                      isThai ? (
                        <>
                          <span className="hidden sm:inline">กำลัง</span>รีเฟรช...
                        </>
                      ) : (
                        "Refreshing..."
                      )
                    ) : isThai ? (
                      <>
                        รีเฟรช<span className="hidden sm:inline">ข้อมูล</span>
                      </>
                    ) : (
                      <>
                        Refresh<span className="hidden sm:inline"> Data</span>
                      </>
                    )}
                  </span>
                </button>

                {stockTableType === "bundle" && (
                  <button
                    type="button"
                    onClick={() => openSapUploadModal("Bundle")}
                    className={FIORI_BTN_BUNDLE.replace("inline-flex", "hidden sm:inline-flex")}
                  >
                    <FileSpreadsheet size={13} />
                    <span className="tabular-nums">
                      {isThai
                        ? `อัปโหลดสต๊อก SAP (Bundle)${
                            sapCountByCategory.Bundle > 0
                              ? ` (${sapCountByCategory.Bundle.toLocaleString()})`
                              : ""
                          }`
                        : `Upload SAP (Bundle)${
                            sapCountByCategory.Bundle > 0
                              ? ` (${sapCountByCategory.Bundle.toLocaleString()})`
                              : ""
                          }`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Product Group Filter (for Batch) + Comparison Status Filter + Search */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 sm:gap-2 pt-1.5 sm:pt-2 border-t border-[#eef2f5] dark:border-[#1e3a5f]/70">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5">
                {stockTableType === "batch" && (
                  <div className="flex items-center gap-1 flex-wrap sm:pr-2 sm:border-r sm:border-[#d9e0e5] sm:dark:border-[#1e3a5f]">
                    <button
                      type="button"
                      onClick={() => setStockBatchCategoryFilter("ALL")}
                      className={`${
                        stockBatchCategoryFilter === "ALL"
                          ? FIORI_BTN_COMPACT_SUCCESS
                          : FIORI_BTN_COMPACT_SECONDARY
                      } !h-[23px] sm:!h-[26px] !px-1.5 sm:!px-2 !text-[10px] sm:!text-[11px]`}
                    >
                      <span className="tabular-nums">
                        {isThai ? (
                          <>
                            <span className="sm:hidden">ทั้งหมด</span>
                            <span className="hidden sm:inline">ทุกผลิตภัณฑ์</span>
                          </>
                        ) : (
                          "All"
                        )}{" "}
                        ({batchStockComparison.length.toLocaleString()})
                      </span>
                    </button>
                    {RM_SAP_BATCH_CATEGORIES.map((cat) => {
                      const catCount = batchCategoryCounts[cat] || 0;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setStockBatchCategoryFilter(cat)}
                          className={`${
                            stockBatchCategoryFilter === cat
                              ? FIORI_BTN_COMPACT_SUCCESS
                              : FIORI_BTN_COMPACT_SECONDARY
                          } !h-[23px] sm:!h-[26px] !px-1.5 sm:!px-2 !text-[10px] sm:!text-[11px]`}
                        >
                          <span className="tabular-nums">
                            {cat} ({catCount.toLocaleString()})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Comparison Status Filter */}
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      {
                        id: "ALL",
                        label: isThai ? "ทั้งหมด" : "All",
                        mobileLabel: isThai ? "ทั้งหมด" : "All",
                        count: stockCompareStatusCounts.all,
                      },
                      {
                        id: "matched",
                        label: isThai ? "สแกนแล้ว" : "Scanned",
                        mobileLabel: isThai ? "สแกนแล้ว" : "Scanned",
                        count: stockCompareStatusCounts.matched,
                      },
                      {
                        id: "unscanned",
                        label: isThai ? "รอสแกน" : "Unscanned",
                        mobileLabel: isThai ? "รอสแกน" : "Unscanned",
                        count: stockCompareStatusCounts.unscanned,
                      },
                      {
                        id: "no_sap",
                        label: isThai ? "ไม่มีใน SAP" : "Not in SAP",
                        mobileLabel: isThai ? "ไม่มี SAP" : "No SAP",
                        count: stockCompareStatusCounts.no_sap,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStockCompareFilter(f.id)}
                      className={`${
                        stockCompareFilter === f.id
                          ? FIORI_BTN_COMPACT_PRIMARY
                          : FIORI_BTN_COMPACT_SECONDARY
                      } !h-[23px] sm:!h-[26px] !px-1.5 sm:!px-2 !text-[10px] sm:!text-[11px]`}
                    >
                      <span className="tabular-nums">
                        <span className="sm:hidden">{f.mobileLabel}</span>
                        <span className="hidden sm:inline">{f.label}</span> ({f.count.toLocaleString()})
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setStockCompareFilter("blocked")}
                    className={`${
                      stockCompareFilter === "blocked"
                        ? "inline-flex items-center justify-center gap-1 rounded-[4px] border border-[#ea580c] bg-[#f97316] text-white font-semibold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        : stockCompareStatusCounts.blocked > 0
                        ? "inline-flex items-center justify-center gap-1 rounded-[4px] border border-[#fdba74] bg-[#fff7ed] text-[#c2410c] hover:bg-[#ffedd5] dark:border-orange-700/80 dark:bg-orange-950/50 dark:text-orange-300 dark:hover:bg-orange-900/60 font-semibold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        : FIORI_BTN_COMPACT_SECONDARY
                    } !h-[23px] sm:!h-[26px] !px-1.5 sm:!px-2 !text-[10px] sm:!text-[11px]`}
                  >
                    <span className="tabular-nums">
                      Block ({stockCompareStatusCounts.blocked.toLocaleString()})
                    </span>
                  </button>
                </div>
              </div>

              <div className="relative w-full lg:w-60 shrink-0">
                <Search
                  size={12}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder={isThai ? "ค้นหา Batch, Location, Material..." : "Search..."}
                  className={`${FIORI_SEARCH_INPUT} !h-[26px] sm:!h-[30px] !text-[11px] sm:!text-[12px]`}
                />
              </div>
            </div>
          </div>

          {/* TABLE 1: สต๊อก Batch (แสดงคอลัมน์ จำนวน แทน Unrestricted + เพิ่ม น้ำหนัก และ ความสูงของกอง หน่วยเมตร + แบ่งหน้า 20 รายการ/หน้า) */}
          {stockTableType === "batch" &&
            (() => {
              const totalItems = filteredBatchStockComparison.length;
              const totalPages = Math.max(1, Math.ceil(totalItems / stockPageSize));
              const currentPage = Math.min(stockPage, totalPages);
              const startIdx = (currentPage - 1) * stockPageSize;
              const paginatedRows = filteredBatchStockComparison.slice(
                startIdx,
                startIdx + stockPageSize
              );

              return (
                <>
                  <div className="overflow-x-auto">
                    <table key="rm-stock-batch-table" className="rm-stock-table w-full text-xs">
                      <thead>
                        <tr>
                          <th className="rm-col-left">{isThai ? "ประเภท" : "Type"}</th>
                          <th className="rm-col-left">{isThai ? "สถานะ" : "Status"}</th>
                          <th className="rm-col-left">{isThai ? "รับภายใน/ภายนอก" : "Inbound Type"}</th>
                          <th className="rm-col-left">{isThai ? "เครื่องจักร" : "Machine"}</th>
                          <th className="rm-col-left">Location</th>
                          <th className="rm-col-left">Storage Location</th>
                          <th className="rm-col-left">Material No.</th>
                          <th className="rm-col-left">Discription</th>
                          <th className="rm-col-left">Batch</th>
                          <th className="rm-col-right">หนา Certificated.</th>
                          <th className="rm-col-right">กว้าง</th>
                          <th className="rm-col-right">ยาว</th>
                          <th className="rm-col-left">Grade</th>
                          <th className="rm-col-right bg-[#f1f5f9] dark:bg-slate-800/70 text-[#334155] dark:text-slate-200 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "จำนวน (SAP)" : "SAP Qty"}
                          </th>
                          <th className="rm-col-right bg-[#f1f5f9] dark:bg-slate-800/70 text-[#334155] dark:text-slate-200">
                            {isThai ? "น้ำหนัก (SAP)" : "SAP Weight"}
                          </th>
                          <th className="rm-col-right bg-[#edf7fb] dark:bg-sky-950/50 text-[#075985] dark:text-sky-300 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "จำนวน (หน้างาน)" : "Stock Qty"}
                          </th>
                          <th className="rm-col-right bg-[#edf7fb] dark:bg-sky-950/50 text-[#107e3e] dark:text-emerald-300">
                            {isThai ? "น้ำหนัก (หน้างาน)" : "Stock Weight"}
                          </th>
                          <th className="rm-col-center bg-[#fff7ed] dark:bg-orange-950/45 text-[#c2410c] dark:text-orange-300 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            BLOCK
                          </th>
                          <th className="rm-col-right bg-[#fef7ec] dark:bg-amber-950/40 text-[#92400e] dark:text-amber-300 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "ผลต่าง (จำนวน)" : "Qty Diff"}
                          </th>
                          <th className="rm-col-right bg-[#fef7ec] dark:bg-amber-950/40 text-[#92400e] dark:text-amber-300 border-r border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "ผลต่าง (น้ำหนัก)" : "Weight Diff"}
                          </th>
                          <th className="rm-col-right">
                            {isThai ? "ความสูงของกอง (มม.)" : "Stack Height (mm)"}
                          </th>
                          <th className="rm-col-left">ผู้ผลิต</th>
                          <th className="rm-col-left">Text สภาพสินค้า</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedRows.map((r) => (
                          <tr key={r.key}>
                            <td className="rm-col-left">
                              <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-bold text-[11px] whitespace-nowrap">
                                {r.sapCategory}
                              </span>
                            </td>
                            <td className="rm-col-left">
                              {r.compareStatus === "matched" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#f1faf4] dark:bg-emerald-950/50 text-[#107e3e] dark:text-emerald-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "สแกนแล้ว" : "Scanned"}
                                </span>
                              ) : r.compareStatus === "unscanned" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#fef7ec] dark:bg-amber-950/50 text-[#b45309] dark:text-amber-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "รอสแกน" : "Unscanned"}
                                </span>
                              ) : (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#fef2f2] dark:bg-rose-950/50 text-[#b91c1c] dark:text-rose-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "ไม่มีใน SAP" : "No SAP"}
                                </span>
                              )}
                            </td>
                            <td className="rm-col-left">
                              {r.inboundType === "internal" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#f1faf4] dark:bg-emerald-950/50 text-[#107e3e] dark:text-emerald-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "รับภายใน" : "Internal"}
                                </span>
                              ) : r.inboundType === "external" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#087eaf] dark:text-sky-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "รับภายนอก" : "External"}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">-</span>
                              )}
                            </td>
                            <td className="rm-col-left">
                              {r.machine && r.machine !== "-" && r.machine.toUpperCase() !== "EXTERNAL" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-emerald-500/15 text-[#107e3e] dark:text-emerald-300 font-mono font-bold text-[11px] whitespace-nowrap">
                                  {r.machine}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">-</span>
                              )}
                            </td>
                            <td className="rm-col-left">
                              {r.scannedLocation && r.scannedLocation !== "-" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-mono font-bold text-[11px]">
                                  {r.scannedLocation}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">-</span>
                              )}
                            </td>
                            <td className="rm-col-left font-mono font-semibold">
                              {r.storageLocation || "-"}
                            </td>
                            <td className="rm-col-left font-mono text-[#087eaf] dark:text-sky-400">
                              {r.materialNo || "-"}
                            </td>
                            <td
                              className="rm-col-left max-w-[260px] truncate"
                              title={r.description}
                            >
                              {r.description || "-"}
                            </td>
                            <td className="rm-col-left font-mono font-bold text-[#107e3e] dark:text-emerald-300">
                              {r.batch || "-"}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {r.certThickness && r.certThickness !== "-" ? (
                                r.certThickness
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {r.width && r.width !== "-" ? (
                                formatRmWholeDimension(r.width)
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {r.length && r.length !== "-" ? (
                                formatRmWholeDimension(r.length)
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-left font-semibold">
                              {r.grade && r.grade !== "-" ? (
                                r.grade
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono font-semibold tabular-nums bg-[#f8fafc] dark:bg-slate-900/40 text-[#334155] dark:text-slate-300 border-l border-[#e5eaee] dark:border-[#1e3a5f]">
                              {r.sapQtyNum !== null ? (
                                r.sapQtyNum.toLocaleString(undefined, {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono font-semibold tabular-nums bg-[#f8fafc] dark:bg-slate-900/40 text-[#475569] dark:text-slate-300">
                              {r.sapWeightKg !== null ? (
                                r.sapWeightKg.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 3,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td
                              className={`rm-col-right font-mono font-bold tabular-nums bg-[#f4fafe] dark:bg-sky-950/20 border-l border-[#e5eaee] dark:border-[#1e3a5f] ${
                                r.scannedQtyNum !== null &&
                                r.sapQtyNum !== null &&
                                Math.abs(
                                  (r.batchTotalScannedQty ?? r.scannedQtyNum) - r.sapQtyNum
                                ) > 0.001
                                  ? "text-[#b45309] dark:text-amber-300"
                                  : "text-[#075985] dark:text-sky-300"
                              }`}
                            >
                              {r.scannedQtyNum !== null ? (
                                r.scannedQtyNum.toLocaleString(undefined, {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td
                              className={`rm-col-right font-mono font-bold tabular-nums bg-[#f4fafe] dark:bg-sky-950/20 ${
                                r.scannedWeightKg !== null &&
                                r.sapWeightKg !== null &&
                                Math.abs(
                                  (r.batchTotalScannedWeightKg ?? r.scannedWeightKg) -
                                    r.sapWeightKg
                                ) > 0.01
                                  ? "text-[#b45309] dark:text-amber-300"
                                  : "text-[#107e3e] dark:text-emerald-400"
                              }`}
                            >
                              {r.scannedWeightKg !== null ? (
                                r.scannedWeightKg.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 3,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            {(() => {
                              const bQty = Number(r.blockedQty) || 0;
                              const totalQ = Number(r.qtyNum) || 0;
                              const normalQ = Math.max(0, Number((totalQ - bQty).toFixed(2)));
                              const hasBlocked = Boolean(r.isBlocked && bQty > 0);
                              return (
                                <td className="rm-col-center bg-[#fffbf5] dark:bg-orange-950/15 border-l border-[#e5eaee] dark:border-[#1e3a5f] whitespace-nowrap">
                                  <div className="inline-flex items-center justify-center gap-1">
                                    {hasBlocked ? (
                                      <span
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-[#ffedd5] dark:bg-orange-950/75 border border-[#fb923c] dark:border-orange-700 text-[#c2410c] dark:text-orange-300 font-mono font-bold text-[10.5px] tabular-nums"
                                        title={
                                          isThai
                                            ? `ถูก BLOCK ${bQty.toLocaleString()} / ${totalQ.toLocaleString()} แผ่น (พร้อมจ่าย ${normalQ.toLocaleString()} แผ่น)${r.blockRemark ? ` • ${r.blockRemark}` : ""}`
                                            : `Blocked ${bQty.toLocaleString()} / ${totalQ.toLocaleString()} pcs (${normalQ.toLocaleString()} available)`
                                        }
                                      >
                                        {bQty.toLocaleString()}
                                        {totalQ > 0 && bQty < totalQ - 0.0001 && (
                                          <span className="text-[9.5px] font-normal opacity-80">
                                            /{totalQ.toLocaleString()}
                                          </span>
                                        )}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 font-mono text-[11px]">-</span>
                                    )}
                                    {r.recordId && (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={isSavingBlock && blockModalState?.recordId === r.recordId}
                                          onClick={() => handleOpenBlockModal(r, "batch", "block")}
                                          className="inline-flex h-[20px] items-center gap-0.5 px-1.5 rounded-[3px] border border-[#fdba74] bg-[#fff7ed] text-[#c2410c] hover:bg-[#f97316] hover:text-white hover:border-[#ea580c] dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-300 dark:hover:bg-orange-600 dark:hover:text-white text-[10px] font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                                          title={
                                            hasBlocked
                                              ? isThai
                                                ? `ปรับจำนวน BLOCK (${r.batch})`
                                                : `Edit BLOCK qty (${r.batch})`
                                              : isThai
                                              ? `BLOCK ภายหลัง (${r.batch})`
                                              : `Block stock (${r.batch})`
                                          }
                                        >
                                          <Lock size={9.5} className="shrink-0" />
                                          <span>{hasBlocked ? (isThai ? "แก้" : "Edit") : "BLOCK"}</span>
                                        </button>
                                        {hasBlocked && (
                                          <button
                                            type="button"
                                            disabled={isSavingBlock && blockModalState?.recordId === r.recordId}
                                            onClick={() => handleOpenBlockModal(r, "batch", "unblock")}
                                            className="inline-flex h-[20px] items-center gap-0.5 px-1.5 rounded-[3px] border border-[#107e3e] bg-[#f1faf4] text-[#107e3e] hover:bg-[#107e3e] hover:text-white dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white text-[10px] font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                                            title={
                                              isThai
                                                ? `ปลด BLOCK (${r.batch})`
                                                : `Unblock (${r.batch})`
                                            }
                                          >
                                            <Unlock size={9.5} className="shrink-0" />
                                            <span>{isThai ? "ปลด" : "Free"}</span>
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              );
                            })()}
                            {(() => {
                              // กรณี Batch เดียวกันกระจายอยู่หลาย Location: แสดงผลต่างรวมที่แถวแรกที่มีค่า SAP เพื่อไม่นับซ้ำ
                              const isSplitContinuation =
                                r.compareStatus === "matched" &&
                                r.sapQtyNum === null &&
                                r.batchTotalScannedQty !== undefined;
                              if (isSplitContinuation) {
                                return (
                                  <>
                                    <td className="rm-col-right font-mono tabular-nums bg-[#fffdf8] dark:bg-amber-950/15 border-l border-[#e5eaee] dark:border-[#1e3a5f] text-slate-400">
                                      -
                                    </td>
                                    <td className="rm-col-right font-mono tabular-nums bg-[#fffdf8] dark:bg-amber-950/15 border-r border-[#e5eaee] dark:border-[#1e3a5f] text-slate-400">
                                      -
                                    </td>
                                  </>
                                );
                              }
                              const effectiveStockQty =
                                r.scannedQtyNum !== null
                                  ? r.batchTotalScannedQty ?? r.scannedQtyNum
                                  : 0;
                              const effectiveStockWeight =
                                r.scannedWeightKg !== null
                                  ? r.batchTotalScannedWeightKg ?? r.scannedWeightKg
                                  : 0;
                              const diffQty = Number(
                                (effectiveStockQty - (r.sapQtyNum ?? 0)).toFixed(2)
                              );
                              const diffWeight = Number(
                                (effectiveStockWeight - (r.sapWeightKg ?? 0)).toFixed(3)
                              );
                              const isQtyZero = Math.abs(diffQty) < 0.001;
                              const isWeightZero = Math.abs(diffWeight) < 0.01;
                              const qtyClass = isQtyZero
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : diffQty > 0
                                ? "text-[#b45309] dark:text-amber-300"
                                : "text-[#bb0000] dark:text-rose-400";
                              const weightClass = isWeightZero
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : diffWeight > 0
                                ? "text-[#b45309] dark:text-amber-300"
                                : "text-[#bb0000] dark:text-rose-400";
                              return (
                                <>
                                  <td
                                    className={`rm-col-right font-mono font-bold tabular-nums bg-[#fffdf8] dark:bg-amber-950/15 border-l border-[#e5eaee] dark:border-[#1e3a5f] ${qtyClass}`}
                                    title={
                                      isThai
                                        ? "ผลต่างจำนวน = หน้างาน − SAP"
                                        : "Qty Variance = Stock − SAP"
                                    }
                                  >
                                    {isQtyZero
                                      ? "0"
                                      : `${diffQty > 0 ? "+" : ""}${diffQty.toLocaleString(
                                          undefined,
                                          {
                                            minimumFractionDigits: 0,
                                            maximumFractionDigits: 2,
                                          }
                                        )}`}
                                  </td>
                                  <td
                                    className={`rm-col-right font-mono font-bold tabular-nums bg-[#fffdf8] dark:bg-amber-950/15 border-r border-[#e5eaee] dark:border-[#1e3a5f] ${weightClass}`}
                                    title={
                                      isThai
                                        ? "ผลต่างน้ำหนัก = หน้างาน − SAP"
                                        : "Weight Variance = Stock − SAP"
                                    }
                                  >
                                    {isWeightZero
                                      ? "0.00"
                                      : `${diffWeight > 0 ? "+" : ""}${diffWeight.toLocaleString(
                                          undefined,
                                          {
                                            minimumFractionDigits: 2,
                                            maximumFractionDigits: 3,
                                          }
                                        )}`}
                                  </td>
                                </>
                              );
                            })()}
                            <td className="rm-col-right font-mono font-bold tabular-nums text-[#b45309] dark:text-amber-400">
                              {r.stackHeight > 0
                                ? `${r.stackHeight.toLocaleString(undefined, {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })} ${isThai ? "มม." : "mm"}`
                                : isThai
                                ? "0.00 มม."
                                : "0.00 mm"}
                            </td>
                            <td className="rm-col-left">
                              {r.manufacturer ? (
                                r.manufacturer
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-left">
                              {r.isBlocked ? (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-block px-1.5 py-0.5 rounded-[3px] bg-[#ffedd5] dark:bg-orange-950/70 border border-[#fb923c] dark:border-orange-700 text-[#c2410c] dark:text-orange-300 font-bold text-[10px] whitespace-nowrap">
                                    BLOCK
                                    {(Number(r.blockedQty) || 0) > 0 &&
                                      ` ${(Number(r.blockedQty) || 0).toLocaleString()}${
                                        r.qtyNum > 0 && (Number(r.blockedQty) || 0) < r.qtyNum - 0.0001
                                          ? `/${r.qtyNum.toLocaleString()}`
                                          : ""
                                      }`}
                                  </span>
                                  {r.blockRemark && (
                                    <span className="text-[11px] text-[#c2410c] dark:text-orange-300">
                                      {r.blockRemark}
                                    </span>
                                  )}
                                  {r.conditionText && (
                                    <span className="text-[11px] text-[#556b82] dark:text-slate-300">
                                      {r.conditionText}
                                    </span>
                                  )}
                                </div>
                              ) : r.conditionText ? (
                                r.conditionText
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                        {totalItems === 0 && (
                          <tr>
                            <td
                              colSpan={23}
                              className="rm-col-center py-8 text-[13px] text-slate-400"
                            >
                              {isThai ? "ไม่มีข้อมูล" : "No records"}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* SAP Fiori Pagination Footer */}
                  <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/70 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px]">
                    <div className="flex items-center gap-1.5 sm:gap-2 text-[#556b82] dark:text-slate-300 font-semibold tabular-nums">
                      <span>
                        {totalItems > 0 ? (
                          <>
                            <span className="sm:hidden">
                              {(startIdx + 1).toLocaleString()}-
                              {Math.min(startIdx + stockPageSize, totalItems).toLocaleString()} /{" "}
                              {totalItems.toLocaleString()}
                            </span>
                            <span className="hidden sm:inline">
                              {isThai
                                ? `แสดง ${(startIdx + 1).toLocaleString()} - ${Math.min(
                                    startIdx + stockPageSize,
                                    totalItems
                                  ).toLocaleString()} จาก ${totalItems.toLocaleString()} รายการ`
                                : `Showing ${startIdx + 1} - ${Math.min(
                                    startIdx + stockPageSize,
                                    totalItems
                                  )} of ${totalItems}`}
                            </span>
                          </>
                        ) : isThai ? (
                          "0 รายการ"
                        ) : (
                          "0 items"
                        )}
                      </span>
                      <select
                        value={stockPageSize}
                        onChange={(e) => setStockPageSize(Number(e.target.value) || 20)}
                        className={`${FIORI_SELECT_COMPACT} !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px] !px-1.5 sm:!px-2`}
                      >
                        {[20, 50, 100, 200].map((size) => (
                          <option key={size} value={size}>
                            {isThai ? `${size}/หน้า` : `${size}/pg`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() => setStockPage((p) => Math.max(1, p - 1))}
                        className={`${FIORI_BTN_COMPACT_SECONDARY} !h-[24px] sm:!h-[26px] !px-2 !text-[10.5px] sm:!text-[11px]`}
                      >
                        {isThai ? "ก่อนหน้า" : "Prev"}
                      </button>

                      <span className="inline-flex h-[24px] sm:h-[26px] items-center px-2 sm:px-2.5 rounded-[4px] bg-white dark:bg-[#0d1b33] border border-[#d9e0e5] dark:border-[#1e3a5f] font-mono text-[10.5px] sm:text-[11px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                        <span className="sm:hidden">
                          {currentPage}/{totalPages}
                        </span>
                        <span className="hidden sm:inline">
                          {isThai
                            ? `หน้า ${currentPage} / ${totalPages}`
                            : `Page ${currentPage} / ${totalPages}`}
                        </span>
                      </span>

                      <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() => setStockPage((p) => Math.min(totalPages, p + 1))}
                        className={`${FIORI_BTN_COMPACT_PRIMARY} !h-[24px] sm:!h-[26px] !px-2 !text-[10.5px] sm:!text-[11px]`}
                      >
                        {isThai ? (
                          <>
                            <span className="sm:hidden">ถัดไป</span>
                            <span className="hidden sm:inline">หน้าถัดไป</span>
                          </>
                        ) : (
                          "Next"
                        )}
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}

          {/* TABLE 2: สต๊อก Bundle (แยกจากตาราง สต๊อก Batch ชัดเจน + แบ่งหน้า 20 รายการ/หน้า) */}
          {stockTableType === "bundle" &&
            (() => {
              const totalItems = filteredBundleStockComparison.length;
              const totalPages = Math.max(1, Math.ceil(totalItems / stockPageSize));
              const currentPage = Math.min(stockPage, totalPages);
              const startIdx = (currentPage - 1) * stockPageSize;
              const paginatedRows = filteredBundleStockComparison.slice(
                startIdx,
                startIdx + stockPageSize
              );

              return (
                <>
                  <div className="overflow-x-auto">
                    <table key="rm-stock-bundle-table" className="rm-stock-table w-full text-xs">
                      <thead>
                        <tr>
                          <th className="rm-col-left">{isThai ? "สถานะ" : "Status"}</th>
                          <th className="rm-col-left">{isThai ? "รับภายใน/ภายนอก" : "Inbound Type"}</th>
                          <th className="rm-col-left">{isThai ? "เครื่องจักร" : "Machine"}</th>
                          <th className="rm-col-left">Location</th>
                          <th className="rm-col-left">Batch</th>
                          <th className="rm-col-left">BAHCH HU</th>
                          <th className="rm-col-right bg-[#f1f5f9] dark:bg-slate-800/70 text-[#334155] dark:text-slate-200 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "จำนวน (SAP)" : "SAP Qty"}
                          </th>
                          <th className="rm-col-right bg-[#f1f5f9] dark:bg-slate-800/70 text-[#334155] dark:text-slate-200">
                            {isThai ? "น้ำหนัก (SAP)" : "SAP Weight"}
                          </th>
                          <th className="rm-col-right bg-[#edf7fb] dark:bg-sky-950/50 text-[#075985] dark:text-sky-300 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "จำนวน (หน้างาน)" : "Stock Qty"}
                          </th>
                          <th className="rm-col-right bg-[#edf7fb] dark:bg-sky-950/50 text-[#107e3e] dark:text-emerald-300">
                            {isThai ? "น้ำหนัก (หน้างาน)" : "Stock Weight"}
                          </th>
                          <th className="rm-col-center bg-[#fff7ed] dark:bg-orange-950/45 text-[#c2410c] dark:text-orange-300 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            BLOCK
                          </th>
                          <th className="rm-col-right bg-[#fef7ec] dark:bg-amber-950/40 text-[#92400e] dark:text-amber-300 border-l border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "ผลต่าง (จำนวน)" : "Qty Diff"}
                          </th>
                          <th className="rm-col-right bg-[#fef7ec] dark:bg-amber-950/40 text-[#92400e] dark:text-amber-300 border-r border-[#d9e0e5] dark:border-[#1e3a5f]">
                            {isThai ? "ผลต่าง (น้ำหนัก)" : "Weight Diff"}
                          </th>
                          <th className="rm-col-left">Material Description</th>
                          <th className="rm-col-right">
                            {isThai ? "หนา Certificated." : "Cert. Thickness"}
                          </th>
                          <th className="rm-col-right">
                            {isThai ? "กว้าง" : "Width"}
                          </th>
                          <th className="rm-col-right">
                            {isThai ? "ยาว" : "Length"}
                          </th>
                          <th className="rm-col-right">
                            {isThai ? "ความสูงของ Location (มม.)" : "Location Height (mm)"}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedRows.map((r) => (
                          <tr key={r.key}>
                            <td className="rm-col-left">
                              {r.compareStatus === "matched" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#f1faf4] dark:bg-emerald-950/50 text-[#107e3e] dark:text-emerald-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "สแกนแล้ว" : "Scanned"}
                                </span>
                              ) : r.compareStatus === "unscanned" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#fef7ec] dark:bg-amber-950/50 text-[#b45309] dark:text-amber-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "รอสแกน" : "Unscanned"}
                                </span>
                              ) : (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#fef2f2] dark:bg-rose-950/50 text-[#b91c1c] dark:text-rose-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "ไม่มีใน SAP" : "No SAP"}
                                </span>
                              )}
                            </td>
                            <td className="rm-col-left">
                              {r.inboundType === "internal" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#f1faf4] dark:bg-emerald-950/50 text-[#107e3e] dark:text-emerald-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "รับภายใน" : "Internal"}
                                </span>
                              ) : r.inboundType === "external" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#087eaf] dark:text-sky-300 font-bold text-[11px] whitespace-nowrap">
                                  {isThai ? "รับภายนอก" : "External"}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">-</span>
                              )}
                            </td>
                            <td className="rm-col-left">
                              {r.machine && r.machine !== "-" && r.machine.toUpperCase() !== "EXTERNAL" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-indigo-500/15 text-[#4338ca] dark:text-indigo-300 font-mono font-bold text-[11px] whitespace-nowrap">
                                  {r.machine}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">-</span>
                              )}
                            </td>
                            <td className="rm-col-left">
                              {r.scannedLocation && r.scannedLocation !== "-" ? (
                                <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-mono font-bold text-[11px]">
                                  {r.scannedLocation}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono">-</span>
                              )}
                            </td>
                            <td className="rm-col-left font-mono font-semibold">
                              {r.batch || "-"}
                            </td>
                            <td className="rm-col-left font-mono font-bold text-[#4338ca] dark:text-indigo-300">
                              {r.batchHu || <span className="text-slate-400 font-normal">-</span>}
                            </td>
                            <td className="rm-col-right font-mono font-semibold tabular-nums bg-[#f8fafc] dark:bg-slate-900/40 text-[#334155] dark:text-slate-300 border-l border-[#e5eaee] dark:border-[#1e3a5f]">
                              {r.sapQtyNum !== null ? (
                                r.sapQtyNum.toLocaleString(undefined, {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono font-semibold tabular-nums bg-[#f8fafc] dark:bg-slate-900/40 text-[#475569] dark:text-slate-300">
                              {r.sapWeightKg !== null ? (
                                r.sapWeightKg.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 3,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td
                              className={`rm-col-right font-mono font-bold tabular-nums bg-[#f4fafe] dark:bg-sky-950/20 border-l border-[#e5eaee] dark:border-[#1e3a5f] ${
                                r.scannedQtyNum !== null &&
                                r.sapQtyNum !== null &&
                                Math.abs(r.scannedQtyNum - r.sapQtyNum) > 0.001
                                  ? "text-[#b45309] dark:text-amber-300"
                                  : "text-[#075985] dark:text-sky-300"
                              }`}
                            >
                              {r.scannedQtyNum !== null ? (
                                r.scannedQtyNum.toLocaleString(undefined, {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td
                              className={`rm-col-right font-mono font-bold tabular-nums bg-[#f4fafe] dark:bg-sky-950/20 ${
                                r.scannedWeightKg !== null &&
                                r.sapWeightKg !== null &&
                                Math.abs(r.scannedWeightKg - r.sapWeightKg) > 0.01
                                  ? "text-[#b45309] dark:text-amber-300"
                                  : "text-[#107e3e] dark:text-emerald-400"
                              }`}
                            >
                              {r.scannedWeightKg !== null ? (
                                r.scannedWeightKg.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 3,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            {(() => {
                              const bQty = Number(r.blockedQty) || 0;
                              const totalQ = Number(r.inboundQty) || 0;
                              const normalQ = Math.max(0, Number((totalQ - bQty).toFixed(2)));
                              const hasBlocked = Boolean(r.isBlocked && bQty > 0);
                              const codeLabel = r.batchHu || r.batch;
                              return (
                                <td className="rm-col-center bg-[#fffbf5] dark:bg-orange-950/15 border-l border-[#e5eaee] dark:border-[#1e3a5f] whitespace-nowrap">
                                  <div className="inline-flex items-center justify-center gap-1">
                                    {hasBlocked ? (
                                      <span
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-[#ffedd5] dark:bg-orange-950/75 border border-[#fb923c] dark:border-orange-700 text-[#c2410c] dark:text-orange-300 font-mono font-bold text-[10.5px] tabular-nums"
                                        title={
                                          isThai
                                            ? `ถูก BLOCK ${bQty.toLocaleString()} / ${totalQ.toLocaleString()} แผ่น (พร้อมจ่าย ${normalQ.toLocaleString()} แผ่น)${r.blockRemark ? ` • ${r.blockRemark}` : ""}`
                                            : `Blocked ${bQty.toLocaleString()} / ${totalQ.toLocaleString()} pcs (${normalQ.toLocaleString()} available)`
                                        }
                                      >
                                        {bQty.toLocaleString()}
                                        {totalQ > 0 && bQty < totalQ - 0.0001 && (
                                          <span className="text-[9.5px] font-normal opacity-80">
                                            /{totalQ.toLocaleString()}
                                          </span>
                                        )}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 font-mono text-[11px]">-</span>
                                    )}
                                    {r.recordId && (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={isSavingBlock && blockModalState?.recordId === r.recordId}
                                          onClick={() => handleOpenBlockModal(r, "bundle", "block")}
                                          className="inline-flex h-[20px] items-center gap-0.5 px-1.5 rounded-[3px] border border-[#fdba74] bg-[#fff7ed] text-[#c2410c] hover:bg-[#f97316] hover:text-white hover:border-[#ea580c] dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-300 dark:hover:bg-orange-600 dark:hover:text-white text-[10px] font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                                          title={
                                            hasBlocked
                                              ? isThai
                                                ? `ปรับจำนวน BLOCK (${codeLabel})`
                                                : `Edit BLOCK qty (${codeLabel})`
                                              : isThai
                                              ? `BLOCK ภายหลัง (${codeLabel})`
                                              : `Block stock (${codeLabel})`
                                          }
                                        >
                                          <Lock size={9.5} className="shrink-0" />
                                          <span>{hasBlocked ? (isThai ? "แก้" : "Edit") : "BLOCK"}</span>
                                        </button>
                                        {hasBlocked && (
                                          <button
                                            type="button"
                                            disabled={isSavingBlock && blockModalState?.recordId === r.recordId}
                                            onClick={() => handleOpenBlockModal(r, "bundle", "unblock")}
                                            className="inline-flex h-[20px] items-center gap-0.5 px-1.5 rounded-[3px] border border-[#107e3e] bg-[#f1faf4] text-[#107e3e] hover:bg-[#107e3e] hover:text-white dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white text-[10px] font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                                            title={
                                              isThai
                                                ? `ปลด BLOCK (${codeLabel})`
                                                : `Unblock (${codeLabel})`
                                            }
                                          >
                                            <Unlock size={9.5} className="shrink-0" />
                                            <span>{isThai ? "ปลด" : "Free"}</span>
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              );
                            })()}
                            {(() => {
                              const diffQty = Number(
                                ((r.scannedQtyNum ?? 0) - (r.sapQtyNum ?? 0)).toFixed(2)
                              );
                              const diffWeight = Number(
                                ((r.scannedWeightKg ?? 0) - (r.sapWeightKg ?? 0)).toFixed(3)
                              );
                              const isQtyZero = Math.abs(diffQty) < 0.001;
                              const isWeightZero = Math.abs(diffWeight) < 0.01;
                              const qtyClass = isQtyZero
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : diffQty > 0
                                ? "text-[#b45309] dark:text-amber-300"
                                : "text-[#bb0000] dark:text-rose-400";
                              const weightClass = isWeightZero
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : diffWeight > 0
                                ? "text-[#b45309] dark:text-amber-300"
                                : "text-[#bb0000] dark:text-rose-400";
                              return (
                                <>
                                  <td
                                    className={`rm-col-right font-mono font-bold tabular-nums bg-[#fffdf8] dark:bg-amber-950/15 border-l border-[#e5eaee] dark:border-[#1e3a5f] ${qtyClass}`}
                                    title={
                                      isThai
                                        ? "ผลต่างจำนวน = หน้างาน − SAP"
                                        : "Qty Variance = Stock − SAP"
                                    }
                                  >
                                    {isQtyZero
                                      ? "0"
                                      : `${diffQty > 0 ? "+" : ""}${diffQty.toLocaleString(
                                          undefined,
                                          {
                                            minimumFractionDigits: 0,
                                            maximumFractionDigits: 2,
                                          }
                                        )}`}
                                  </td>
                                  <td
                                    className={`rm-col-right font-mono font-bold tabular-nums bg-[#fffdf8] dark:bg-amber-950/15 border-r border-[#e5eaee] dark:border-[#1e3a5f] ${weightClass}`}
                                    title={
                                      isThai
                                        ? "ผลต่างน้ำหนัก = หน้างาน − SAP"
                                        : "Weight Variance = Stock − SAP"
                                    }
                                  >
                                    {isWeightZero
                                      ? "0.00"
                                      : `${diffWeight > 0 ? "+" : ""}${diffWeight.toLocaleString(
                                          undefined,
                                          {
                                            minimumFractionDigits: 2,
                                            maximumFractionDigits: 3,
                                          }
                                        )}`}
                                  </td>
                                </>
                              );
                            })()}
                            <td
                              className="rm-col-left max-w-[280px] truncate"
                              title={r.description}
                            >
                              {r.description || "-"}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {r.thickness !== "-" ? (
                                r.thickness
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {r.width && r.width !== "-" ? (
                                formatRmWholeDimension(r.width)
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {r.length && r.length !== "-" ? (
                                formatRmWholeDimension(r.length)
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono font-bold tabular-nums text-[#075985] dark:text-sky-300">
                              {r.locationHeightMm !== null ? (
                                `${r.locationHeightMm.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 3,
                                })} ${isThai ? "มม." : "mm"}`
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                        {totalItems === 0 && (
                          <tr>
                            <td
                              colSpan={18}
                              className="rm-col-center py-8 text-[13px] text-slate-400"
                            >
                              {isThai ? "ไม่มีข้อมูล" : "No records"}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* SAP Fiori Pagination Footer */}
                  <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/70 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px]">
                    <div className="flex items-center gap-1.5 sm:gap-2 text-[#556b82] dark:text-slate-300 font-semibold tabular-nums">
                      <span>
                        {totalItems > 0 ? (
                          <>
                            <span className="sm:hidden">
                              {(startIdx + 1).toLocaleString()}-
                              {Math.min(startIdx + stockPageSize, totalItems).toLocaleString()} /{" "}
                              {totalItems.toLocaleString()}
                            </span>
                            <span className="hidden sm:inline">
                              {isThai
                                ? `แสดง ${(startIdx + 1).toLocaleString()} - ${Math.min(
                                    startIdx + stockPageSize,
                                    totalItems
                                  ).toLocaleString()} จาก ${totalItems.toLocaleString()} รายการ`
                                : `Showing ${startIdx + 1} - ${Math.min(
                                    startIdx + stockPageSize,
                                    totalItems
                                  )} of ${totalItems}`}
                            </span>
                          </>
                        ) : isThai ? (
                          "0 รายการ"
                        ) : (
                          "0 items"
                        )}
                      </span>
                      <select
                        value={stockPageSize}
                        onChange={(e) => setStockPageSize(Number(e.target.value) || 20)}
                        className={`${FIORI_SELECT_COMPACT} !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px] !px-1.5 sm:!px-2`}
                      >
                        {[20, 50, 100, 200].map((size) => (
                          <option key={size} value={size}>
                            {isThai ? `${size}/หน้า` : `${size}/pg`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() => setStockPage((p) => Math.max(1, p - 1))}
                        className={`${FIORI_BTN_COMPACT_SECONDARY} !h-[24px] sm:!h-[26px] !px-2 !text-[10.5px] sm:!text-[11px]`}
                      >
                        {isThai ? "ก่อนหน้า" : "Prev"}
                      </button>

                      <span className="inline-flex h-[24px] sm:h-[26px] items-center px-2 sm:px-2.5 rounded-[4px] bg-white dark:bg-[#0d1b33] border border-[#d9e0e5] dark:border-[#1e3a5f] font-mono text-[10.5px] sm:text-[11px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                        <span className="sm:hidden">
                          {currentPage}/{totalPages}
                        </span>
                        <span className="hidden sm:inline">
                          {isThai
                            ? `หน้า ${currentPage} / ${totalPages}`
                            : `Page ${currentPage} / ${totalPages}`}
                        </span>
                      </span>

                      <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() => setStockPage((p) => Math.min(totalPages, p + 1))}
                        className={`${FIORI_BTN_COMPACT_BUNDLE} !h-[24px] sm:!h-[26px] !px-2 !text-[10.5px] sm:!text-[11px]`}
                      >
                        {isThai ? (
                          <>
                            <span className="sm:hidden">ถัดไป</span>
                            <span className="hidden sm:inline">หน้าถัดไป</span>
                          </>
                        ) : (
                          "Next"
                        )}
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
        </div>
      )}

      {/* =====================================================================
          TAB 6: คืนคลัง
         ===================================================================== */}
      {activeMode === "return_warehouse" && (
        <>
          {/* Top-Anchored Camera Barcode Scanner Overlay (Always pinned to top of screen when opened) */}
          {isReturnCameraOpen && (
            <div
              className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex justify-center items-start pt-2.5 sm:pt-5 px-2.5 sm:px-4 pb-6 overflow-y-auto"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setIsReturnCameraOpen(false);
                }
              }}
            >
              <div className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex flex-col gap-1.5">
                <div className="flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-[#0d1b33]/95 border border-[#1e3a5f] text-white shadow-sm">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
                    <Camera size={13} className="text-amber-400 shrink-0" />
                    <span>
                      {returnCameraTarget === "location"
                        ? isThai
                          ? "สแกน QR Code / บาร์โค้ด Location"
                          : "Scan Location QR / Barcode"
                        : isThai
                        ? "สแกน QR Code / บาร์โค้ด Batch / BAHCH HU"
                        : "Scan Batch / BAHCH HU QR / Barcode"}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono text-amber-300/90">
                    {isThai ? "คืนคลัง" : "RETURN"}
                  </span>
                </div>
                <CameraBarcodeScanner
                  isThai={isThai}
                  barcodeOnly={false}
                  allowQrAndBarcode={true}
                  compactTopLayout={true}
                  preserveFullCode={true}
                  placeholderText={
                    returnCameraTarget === "location" ? "Location" : "Batch / BAHCH HU"
                  }
                  onClose={() => setIsReturnCameraOpen(false)}
                  onScan={(decodedText) => {
                    const cleaned = String(decodedText || "")
                      .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
                      .trim()
                      .toUpperCase();
                    if (!cleaned) return;
                    setIsReturnCameraOpen(false);
                    if (returnCameraTarget === "location") {
                      setReturnLocationInput(cleaned);
                      playBeep("success");
                    } else {
                      const extracted = isValidRmBatchHu(cleaned)
                        ? normalizeRmHuCandidate(cleaned)
                        : cleaned;
                      setReturnScanInput(extracted);
                      const check = checkRmReturnEligibility(extracted);
                      if (!check.wasIssued) {
                        playBeep("error");
                        showToast(
                          isThai
                            ? `ไม่สามารถคืนคลังได้: รหัส [${check.normalizedCode}] ยังไม่เคยถูกเบิก/จ่ายออก`
                            : `Cannot return: [${check.normalizedCode}] has not been issued yet`,
                          "error"
                        );
                      } else {
                        playBeep("success");
                        if (!returnLocationInput.trim()) {
                          setTimeout(() => returnLocationInputRef.current?.focus(), 60);
                        }
                      }
                    }
                  }}
                />
              </div>
            </div>
          )}

          <div className={`${FIORI_PANEL} overflow-hidden`}>
            <div className="px-2.5 py-2 sm:px-3.5 sm:py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <RotateCcw size={14} className="text-[#b45309] dark:text-amber-400" />
                <span className="text-[12px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isThai ? "คืนคลัง" : "Return to Warehouse"}
                </span>
              </div>
              <span className="text-[10.5px] font-medium text-[#556b82] dark:text-slate-400">
                {isThai
                  ? "* เฉพาะสินค้าที่ถูกเบิก/จ่ายออกแล้วเท่านั้น"
                  : "* Only previously issued items can be returned"}
              </span>
            </div>

            <div className="p-2.5 sm:p-3 grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2 sm:gap-2.5 items-end">
              {/* Field 1 (Top on Mobile): สแกน Batch / BAHCH HU */}
              <div className="space-y-1">
                <label className={FIORI_LABEL}>
                  <Barcode size={12} className="text-[#b45309] dark:text-amber-400" />
                  <span>{isThai ? "สแกน Batch / BAHCH HU" : "Scan Batch / BAHCH HU"}</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={returnBatchInputRef}
                    type="text"
                    value={returnScanInput}
                    onChange={(e) => {
                      const upper = e.target.value.toUpperCase();
                      const normalized = /[*|;,]/.test(upper)
                        ? normalizeRmHuCandidate(upper) || upper
                        : upper;
                      setReturnScanInput(normalized);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && returnScanInput.trim()) {
                        e.preventDefault();
                        const check = checkRmReturnEligibility(returnScanInput);
                        if (!check.wasIssued) {
                          playBeep("error");
                          showToast(
                            isThai
                              ? `ไม่สามารถคืนคลังได้: รหัส [${check.normalizedCode}] ยังไม่เคยถูกเบิก/จ่ายออก`
                              : `Cannot return: [${check.normalizedCode}] has not been issued yet`,
                            "error"
                          );
                        } else if (!returnLocationInput.trim()) {
                          returnLocationInputRef.current?.focus();
                        }
                      }
                    }}
                    placeholder="Batch / BAHCH HU"
                    className={`${FIORI_CONTROL_INPUT} flex-1 min-w-0 px-2.5 font-mono font-semibold`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setReturnCameraTarget("batch");
                      setIsReturnCameraOpen(true);
                    }}
                    className={`${FIORI_BTN_CRITICAL_GHOST} !px-2.5`}
                    title={isThai ? "เปิดกล้องสแกน Batch / BAHCH HU" : "Scan Batch / BAHCH HU"}
                    aria-label={isThai ? "สแกน Batch / BAHCH HU" : "Scan Batch / BAHCH HU"}
                  >
                    <Camera size={13} />
                    <span>{isThai ? "สแกน" : "Scan"}</span>
                  </button>
                </div>
              </div>

              {/* Field 2 (Bottom on Mobile): สแกน Location */}
              <div className="space-y-1">
                <label className={FIORI_LABEL}>
                  <MapPin size={12} className="text-[#b45309] dark:text-amber-400" />
                  <span>{isThai ? "สแกน Location" : "Scan Location"}</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={returnLocationInputRef}
                    type="text"
                    value={returnLocationInput}
                    onChange={(e) => setReturnLocationInput(e.target.value.toUpperCase())}
                    placeholder="Location"
                    className={`${FIORI_CONTROL_INPUT} flex-1 min-w-0 px-2.5 font-mono font-semibold`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setReturnCameraTarget("location");
                      setIsReturnCameraOpen(true);
                    }}
                    className={`${FIORI_BTN_CRITICAL_GHOST} !px-2.5`}
                    title={isThai ? "เปิดกล้องสแกน Location" : "Scan Location"}
                    aria-label={isThai ? "สแกน Location" : "Scan Location"}
                  >
                    <Camera size={13} />
                    <span>{isThai ? "สแกน" : "Scan"}</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={
                  Boolean(returnScanInput.trim()) && !returnEligibility.wasIssued
                }
                onClick={async () => {
                  const targetLoc = returnLocationInput.trim().toUpperCase();
                  const targetCode = returnEligibility.normalizedCode || returnScanInput.trim().toUpperCase();
                  if (!targetLoc || !targetCode) {
                    showToast(isThai ? "ระบุ Location และรหัส" : "Enter Location & Barcode", "warning");
                    return;
                  }
                  const check = checkRmReturnEligibility(targetCode);
                  if (!check.wasIssued) {
                    playBeep("error");
                    showToast(
                      isThai
                        ? `ไม่สามารถคืนคลังได้: รหัส [${check.normalizedCode}] ยังไม่เคยถูกเบิก/จ่ายออก`
                        : `Cannot return: [${check.normalizedCode}] has not been issued yet`,
                      "error"
                    );
                    return;
                  }
                  setInboundLocation(targetLoc);
                  await handleInboundSubmit(undefined, check.normalizedCode, targetLoc, {
                    forceBatchMode: true,
                    isReturn: true,
                  });
                  setReturnScanInput("");
                }}
                className={`${FIORI_BTN_CRITICAL} w-full md:w-auto px-3.5 disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <CheckCircle2 size={13} />
                <span>{isThai ? "บันทึกคืนคลัง" : "Save"}</span>
              </button>
            </div>

            {returnScanInput.trim() !== "" && (
              <div className="px-2.5 pb-2.5 sm:px-3 sm:pb-3">
                {returnEligibility.wasIssued ? (
                  <div className="px-2.5 py-1.5 rounded-[4px] bg-[#f1faf4] dark:bg-emerald-950/35 border border-[#b7dfc6] dark:border-emerald-800/60 text-[11px] font-medium text-[#107e3e] dark:text-emerald-300 flex flex-wrap items-center gap-1.5">
                    <CheckCircle2 size={13} className="shrink-0" />
                    <span>
                      {isThai
                        ? `ตรวจสอบผ่าน: รหัส [${returnEligibility.normalizedCode}] เคยถูกเบิก/จ่ายออกแล้ว${
                            returnEligibility.totalIssuedQty > 0
                              ? ` (ยอดเบิกรวม ${returnEligibility.totalIssuedQty.toLocaleString()} แผ่น${
                                  returnEligibility.latestIssueTx?.machineId
                                    ? ` • เครื่อง ${returnEligibility.latestIssueTx.machineId}`
                                    : ""
                                }${
                                  returnEligibility.latestIssueTx?.timestamp
                                    ? ` • ล่าสุด ${returnEligibility.latestIssueTx.timestamp}`
                                    : ""
                                })`
                              : ""
                          } — สามารถทำรายการคืนคลังได้`
                        : `Verified: [${returnEligibility.normalizedCode}] was previously issued${
                            returnEligibility.totalIssuedQty > 0
                              ? ` (Total issued: ${returnEligibility.totalIssuedQty.toLocaleString()} pcs)`
                              : ""
                          } — eligible for return.`}
                    </span>
                  </div>
                ) : (
                  <div className="px-2.5 py-1.5 rounded-[4px] bg-[#fef2f2] dark:bg-rose-950/40 border border-[#fca5a5] dark:border-rose-800/70 text-[11px] font-semibold text-[#bb0000] dark:text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle size={13} className="shrink-0" />
                    <span>
                      {isThai
                        ? `ไม่สามารถคืนคลังได้: รหัส [${returnEligibility.normalizedCode}] ยังไม่มีประวัติการเบิก/จ่ายออก (สินค้าจะต้องถูกเบิกก่อนจึงจะทำรายการคืนคลังได้)`
                        : `Cannot return: [${returnEligibility.normalizedCode}] has no issue/withdrawal record (item must be issued first).`}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* =====================================================================
          TAB 7: ประวัติการเคลื่อนไหว (รายงานความเคลื่อนไหว)
         ===================================================================== */}
      {activeMode === "daily_report" && (
        <div className={`${FIORI_PANEL} overflow-hidden`}>
          <div className="px-3.5 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <BarChart3 size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100 tabular-nums">
                {isThai
                  ? `รายงานความเคลื่อนไหว (${rmTransactions.length.toLocaleString()})`
                  : `Movement History (${rmTransactions.length.toLocaleString()})`}
              </span>
            </div>
          </div>
          {(() => {
            const totalItems = rmTransactions.length;
            const totalPages = Math.max(1, Math.ceil(totalItems / reportPageSize));
            const currentPage = Math.min(reportPage, totalPages);
            const startIdx = (currentPage - 1) * reportPageSize;
            const pageRows = rmTransactions.slice(startIdx, startIdx + reportPageSize);
            return (
              <>
                <div className="overflow-x-auto">
                  <table key="rm-daily-report-table" className="rm-stock-table w-full text-xs">
                    <thead>
                      <tr>
                        <th className="rm-col-left">{isThai ? "วัน-เวลา" : "Time"}</th>
                        <th className="rm-col-left">{isThai ? "ประเภท" : "Type"}</th>
                        <th className="rm-col-left">Batch</th>
                        <th className="rm-col-left">BAHCH HU</th>
                        <th className="rm-col-left">Location</th>
                        <th className="rm-col-right">{isThai ? "จำนวน" : "Qty"}</th>
                        <th className="rm-col-right">{isThai ? "น้ำหนัก" : "Weight"}</th>
                        <th className="rm-col-left">{isThai ? "ผู้ทำรายการ" : "Operator"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((tx) => (
                        <tr key={tx.id}>
                          <td className="rm-col-left font-mono tabular-nums text-[11px] whitespace-nowrap">
                            {tx.timestamp}
                          </td>
                          <td className="rm-col-left font-bold text-[#107e3e] dark:text-emerald-400 whitespace-nowrap">
                            {tx.txType.toUpperCase()}
                          </td>
                          <td className="rm-col-left font-mono font-semibold whitespace-nowrap">
                            {tx.batch}
                          </td>
                          <td className="rm-col-left font-mono font-semibold text-[#4338ca] dark:text-indigo-300 whitespace-nowrap">
                            {tx.batchHu || "-"}
                          </td>
                          <td className="rm-col-left font-mono whitespace-nowrap">
                            {tx.fromLocation} → {tx.toLocation}
                          </td>
                          <td className="rm-col-right font-mono tabular-nums whitespace-nowrap">
                            {Number(tx.inboundQty || 1).toLocaleString()}
                          </td>
                          <td className="rm-col-right font-mono font-bold tabular-nums whitespace-nowrap">
                            {Number(tx.weightKg || 0).toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 3,
                            })}
                          </td>
                          <td className="rm-col-left whitespace-nowrap font-medium text-[#334155] dark:text-slate-200">
                            {tx.operator && tx.operator.trim() ? (
                              tx.operator
                            ) : (
                              <span className="text-slate-400 font-normal">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {totalItems === 0 && (
                        <tr>
                          <td colSpan={8} className="rm-col-center py-8 text-[13px] text-slate-400">
                            {isThai ? "ไม่มีข้อมูล" : "No records"}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* SAP Fiori Pagination Footer */}
                <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/70 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px]">
                  <div className="flex items-center gap-1.5 sm:gap-2 text-[#556b82] dark:text-slate-300 font-semibold tabular-nums">
                    <span>
                      {totalItems > 0 ? (
                        <>
                          <span className="sm:hidden">
                            {(startIdx + 1).toLocaleString()}-
                            {Math.min(startIdx + reportPageSize, totalItems).toLocaleString()} /{" "}
                            {totalItems.toLocaleString()}
                          </span>
                          <span className="hidden sm:inline">
                            {isThai
                              ? `แสดง ${(startIdx + 1).toLocaleString()} - ${Math.min(
                                  startIdx + reportPageSize,
                                  totalItems
                                ).toLocaleString()} จาก ${totalItems.toLocaleString()} รายการ`
                              : `Showing ${startIdx + 1} - ${Math.min(
                                  startIdx + reportPageSize,
                                  totalItems
                                )} of ${totalItems}`}
                          </span>
                        </>
                      ) : isThai ? (
                        "0 รายการ"
                      ) : (
                        "0 items"
                      )}
                    </span>
                    <select
                      value={reportPageSize}
                      onChange={(e) => setReportPageSize(Number(e.target.value) || 20)}
                      className={`${FIORI_SELECT_COMPACT} !h-[24px] sm:!h-[26px] !text-[10.5px] sm:!text-[11px] !px-1.5 sm:!px-2`}
                    >
                      {[20, 50, 100, 200].map((size) => (
                        <option key={size} value={size}>
                          {isThai ? `${size}/หน้า` : `${size}/pg`}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1 sm:gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                      className={`${FIORI_BTN_COMPACT_SECONDARY} !h-[24px] sm:!h-[26px] !px-2 !text-[10.5px] sm:!text-[11px]`}
                    >
                      {isThai ? "ก่อนหน้า" : "Prev"}
                    </button>

                    <span className="inline-flex h-[24px] sm:h-[26px] items-center px-2 sm:px-2.5 rounded-[4px] bg-white dark:bg-[#0d1b33] border border-[#d9e0e5] dark:border-[#1e3a5f] font-mono text-[10.5px] sm:text-[11px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                      <span className="sm:hidden">
                        {currentPage}/{totalPages}
                      </span>
                      <span className="hidden sm:inline">
                        {isThai
                          ? `หน้า ${currentPage} / ${totalPages}`
                          : `Page ${currentPage} / ${totalPages}`}
                      </span>
                    </span>

                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setReportPage((p) => Math.min(totalPages, p + 1))}
                      className={`${FIORI_BTN_COMPACT_PRIMARY} !h-[24px] sm:!h-[26px] !px-2 !text-[10.5px] sm:!text-[11px]`}
                    >
                      {isThai ? (
                        <>
                          <span className="sm:hidden">ถัดไป</span>
                          <span className="hidden sm:inline">หน้าถัดไป</span>
                        </>
                      ) : (
                        "Next"
                      )}
                    </button>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* =====================================================================
          MODAL: SAP MASTER UPLOAD / PASTE (รองรับ Batch, VM, AB, STL, ฝาก และ Bundle)
         ===================================================================== */}
      {isSapModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-5xl bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[8px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* SAP Fiori Dialog Header */}
            <div className="px-3.5 py-2.5 bg-[#075985] dark:bg-[#0b2a4a] text-white flex items-center justify-between gap-2 shrink-0 border-b border-[#087eaf]/40">
              <div className="flex items-center gap-2">
                <Database size={15} />
                <h3 className="text-[13.5px] font-bold m-0">
                  {isThai
                    ? `อัปโหลดสต๊อก SAP (${sapUploadCategory})`
                    : `Upload SAP Stock (${sapUploadCategory})`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSapModalOpen(false)}
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                title={isThai ? "ปิด" : "Close"}
              >
                <X size={14} />
              </button>
            </div>

            {/* SAP Fiori Dialog Body */}
            <div className="p-3.5 space-y-2.5 overflow-y-auto flex-1">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 pb-2.5 border-b border-[#e5eaee] dark:border-[#1e3a5f]">
                {/* เลือกผลิตภัณฑ์ SAP ที่ต้องการอัปโหลด: Batch, VM, AB, STL, ฝาก หรือ Bundle */}
                <div className="flex flex-wrap items-center gap-1">
                  {RM_SAP_BATCH_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSapUploadCategory(cat);
                        setSapUploadType("batch");
                      }}
                      className={
                        sapUploadCategory === cat
                          ? FIORI_BTN_COMPACT_SUCCESS
                          : FIORI_BTN_COMPACT_SECONDARY
                      }
                    >
                      <Barcode size={12} />
                      <span>
                        {isThai ? `SAP (${cat})` : `SAP (${cat})`}
                      </span>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      setSapUploadCategory("Bundle");
                      setSapUploadType("bundle");
                    }}
                    className={
                      sapUploadCategory === "Bundle"
                        ? FIORI_BTN_COMPACT_BUNDLE
                        : FIORI_BTN_COMPACT_SECONDARY
                    }
                  >
                    <ScanLine size={12} />
                    <span>{isThai ? "สต๊อก Bundle" : "Bundle Stock"}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <input
                    ref={sapFileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    onChange={handleSapFileSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => sapFileInputRef.current?.click()}
                    className={FIORI_BTN_SECONDARY}
                  >
                    <FileSpreadsheet size={13} />
                    <span>{isThai ? "เลือกไฟล์" : "Choose File"}</span>
                  </button>
                  {sapCountByCategory[sapUploadCategory] > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const remaining = rmSapItems.filter(
                          (item) => resolveSapItemCategory(item) !== sapUploadCategory
                        );
                        await saveRmSapChunksToCloud(remaining);
                        showToast(
                          isThai
                            ? `ล้างข้อมูล SAP (${sapUploadCategory}) แล้ว`
                            : `Cleared SAP (${sapUploadCategory})`,
                          "info"
                        );
                      }}
                      className={FIORI_BTN_CRITICAL_GHOST}
                    >
                      <Trash2 size={12} />
                      <span>
                        {isThai ? `ล้าง (${sapUploadCategory})` : `Clear (${sapUploadCategory})`}
                      </span>
                    </button>
                  )}
                  {rmSapItems.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await clearRmSapChunksFromCloud();
                        showToast(isThai ? "ล้างข้อมูล SAP ทั้งหมดแล้ว" : "Cleared all SAP", "info");
                      }}
                      className={FIORI_BTN_DANGER_GHOST}
                    >
                      <Trash2 size={12} />
                      <span>{isThai ? "ล้างทั้งหมด" : "Clear All"}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className={FIORI_LABEL}>
                  <span>
                    {isThai
                      ? "วางข้อมูลจาก Excel / SAP หรือเลือกไฟล์ด้านบน"
                      : "Paste data from Excel / SAP or choose a file above"}
                  </span>
                </label>
                <textarea
                  rows={5}
                  value={sapRawText}
                  onChange={(e) => setSapRawText(e.target.value)}
                  placeholder={
                    sapUploadType === "batch"
                      ? "Storage Location\tMaterial No.\tDiscription\tBatch\tหนา Certificated.\tกว้าง\tยาว\tGrade\tUnrestricted\tผู้ผลิต\tSales Document\tItem\tText สภาพสินค้า"
                      : "Location\tBatch\tBAHCH HU\tจำนวนรับเข้า\tน้ำหนักรับเข้า\tMaterial Description"
                  }
                  className="w-full p-2.5 rounded-[4px] text-[11.5px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f8fafc] dark:bg-[#041029] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8] transition-colors"
                />
              </div>

              {sapRawText.trim().length > 0 && parsedSapPreview.length === 0 && (
                <div className="px-3 py-2 rounded-[4px] border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 text-[11.5px] font-medium text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>
                    {isThai
                      ? "ยังไม่พบรายการที่นำเข้าได้ กรุณาตรวจสอบว่าไฟล์มีคอลัมน์ Batch หรือ Material No. และแบ่งคอลัมน์ด้วย Tab / CSV"
                      : "No importable rows detected. Please verify the file contains a Batch or Material No. column."}
                  </span>
                </div>
              )}

              {parsedSapPreview.length > 0 && (
                <div className="border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f5f7f9] dark:bg-[#0c1930] border-b border-[#e5eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100 tabular-nums">
                    <span>
                      {isThai
                        ? `ตัวอย่างข้อมูล ${sapUploadCategory}: ${parsedSapPreview.length.toLocaleString()} รายการ`
                        : `Preview ${sapUploadCategory}: ${parsedSapPreview.length.toLocaleString()} rows`}
                    </span>
                    {sapUploadType === "bundle" && (
                      <span className="text-[11px] font-semibold text-[#4338ca] dark:text-indigo-300">
                        {isThai
                          ? `พบ BAHCH HU (10xxxxxxxx): ${parsedSapPreview
                              .filter((item) => isValidRmBatchHu(item.batchHu || ""))
                              .length.toLocaleString()} / ${parsedSapPreview.length.toLocaleString()} รายการ`
                          : `Valid BAHCH HU (10xxxxxxxx): ${parsedSapPreview
                              .filter((item) => isValidRmBatchHu(item.batchHu || ""))
                              .length.toLocaleString()} / ${parsedSapPreview.length.toLocaleString()}`}
                      </span>
                    )}
                  </div>
                  <div className="max-h-56 overflow-auto">
                    {sapUploadType === "batch" ? (
                      <table className="w-full text-xs">
                        <thead>
                          <tr>
                            <th>Storage Location</th>
                            <th>Material No.</th>
                            <th>Discription</th>
                            <th>Batch</th>
                            <th className="text-right">หนา Certificated.</th>
                            <th className="text-right">กว้าง</th>
                            <th className="text-right">ยาว</th>
                            <th>Grade</th>
                            <th className="text-right">{isThai ? "จำนวน" : "Quantity"}</th>
                            <th className="text-right">{isThai ? "น้ำหนัก" : "Weight"}</th>
                            <th className="text-right">
                              {isThai ? "ความสูงของกอง (มม.)" : "Stack Height (mm)"}
                            </th>
                            <th>ผู้ผลิต</th>
                            <th>Sales Document</th>
                            <th className="text-center">Item</th>
                            <th>Text สภาพสินค้า</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parsedSapPreview.slice(0, 50).map((item, idx) => {
                            const { sapQty: previewQty, sapWeightKg: previewWeight } =
                              resolveRmSapBatchQtyAndWeight(
                                item,
                                item.certThickness,
                                item.width,
                                item.length
                              );
                            const previewStackHeight = calculateRmStackHeight(
                              previewQty,
                              item.certThickness
                            );
                            return (
                              <tr key={`${item.batch}-${idx}`}>
                                <td className="font-mono">{item.storageLocation}</td>
                                <td className="font-mono">{item.materialNo}</td>
                                <td className="max-w-[220px] truncate">{item.description}</td>
                                <td className="font-mono font-bold text-[#107e3e] dark:text-emerald-400">
                                  {item.batch}
                                </td>
                                <td className="font-mono tabular-nums text-right">
                                  {item.certThickness}
                                </td>
                                <td className="font-mono tabular-nums text-right">{item.width}</td>
                                <td className="font-mono tabular-nums text-right">{item.length}</td>
                                <td className="font-semibold">{item.grade}</td>
                                <td className="font-mono font-bold tabular-nums text-right text-[#075985] dark:text-sky-300">
                                  {previewQty > 0
                                    ? previewQty.toLocaleString(undefined, {
                                        minimumFractionDigits: 0,
                                        maximumFractionDigits: 2,
                                      })
                                    : "0"}
                                </td>
                                <td className="font-mono font-bold tabular-nums text-right text-[#107e3e] dark:text-emerald-400">
                                  {previewWeight > 0
                                    ? previewWeight.toLocaleString(undefined, {
                                        minimumFractionDigits: 2,
                                        maximumFractionDigits: 3,
                                      })
                                    : "0.00"}
                                </td>
                                <td className="font-mono font-bold tabular-nums text-right text-[#b45309] dark:text-amber-400">
                                  {previewStackHeight > 0
                                    ? `${previewStackHeight.toLocaleString(undefined, {
                                        minimumFractionDigits: 2,
                                        maximumFractionDigits: 2,
                                      })} ${isThai ? "มม." : "mm"}`
                                    : isThai
                                    ? "0.00 มม."
                                    : "0.00 mm"}
                                </td>
                                <td>{item.manufacturer}</td>
                                <td className="font-mono">{item.salesDocument}</td>
                                <td className="font-mono text-center">{item.salesItem}</td>
                                <td>{item.conditionText}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-xs">
                        <thead>
                          <tr>
                            <th>Location</th>
                            <th>Batch</th>
                            <th>BAHCH HU</th>
                            <th className="text-right">{isThai ? "จำนวน (SAP)" : "SAP Qty"}</th>
                            <th className="text-right">{isThai ? "น้ำหนัก (SAP)" : "SAP Weight"}</th>
                            <th>Material Description</th>
                            <th className="text-right">หนา Certificated.</th>
                            <th className="text-right">กว้าง</th>
                            <th className="text-right">ยาว</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parsedSapPreview.slice(0, 50).map((item, idx) => {
                            const descDims = parseMaterialDescriptionDimensions(item.description);
                            const previewT =
                              item.certThickness && item.certThickness !== "-"
                                ? item.certThickness
                                : descDims.thickness;
                            const previewW =
                              item.width && item.width !== "-"
                                ? item.width
                                : descDims.width;
                            const previewL =
                              item.length && item.length !== "-"
                                ? item.length
                                : descDims.length;
                            const previewQty = Number(item.inboundQty || 0);
                            const previewWeight =
                              Number(item.weightKg || 0) > 0
                                ? Number(item.weightKg)
                                : calculateRmFormulaWeightKg(previewQty, previewT, previewW, previewL);
                            return (
                              <tr key={`${item.batch}-${item.batchHu}-${idx}`}>
                                <td className="font-mono">{item.storageLocation}</td>
                                <td className="font-mono font-semibold">{item.batch}</td>
                                <td className="font-mono font-bold text-[#4338ca] dark:text-indigo-400">
                                  {item.batchHu || <span className="text-slate-400 font-normal">-</span>}
                                </td>
                                <td className="font-mono tabular-nums text-right">
                                  {previewQty.toLocaleString(undefined, {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 2,
                                  })}
                                </td>
                                <td className="font-mono font-bold tabular-nums text-right">
                                  {previewWeight > 0
                                    ? previewWeight.toLocaleString(undefined, {
                                        minimumFractionDigits: 2,
                                        maximumFractionDigits: 3,
                                      })
                                    : "0.00"}
                                </td>
                                <td className="max-w-[240px] truncate">{item.description}</td>
                                <td className="font-mono tabular-nums text-right">{previewT}</td>
                                <td className="font-mono tabular-nums text-right">{previewW}</td>
                                <td className="font-mono tabular-nums text-right">{previewL}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* SAP Fiori Dialog Footer */}
            <div className="px-3.5 py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/80 flex items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsSapModalOpen(false)}
                className={FIORI_BTN_SECONDARY}
              >
                {isThai ? "ปิด" : "Close"}
              </button>
              <button
                type="button"
                disabled={parsedSapPreview.length === 0 || isSapSaving}
                onClick={handleConfirmSapImport}
                className={FIORI_BTN_PRIMARY}
              >
                <CheckCircle2 size={13} />
                <span>{isThai ? "บันทึกข้อมูล SAP" : "Save"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SAP Fiori Post-Inbound BLOCK / Unblock Quantity Modal
         ===================================================================== */}
      {blockModalState &&
        (() => {
          const isBlockMode = blockModalState.mode === "block";
          const maxQty = isBlockMode
            ? blockModalState.totalQty
            : blockModalState.currentBlockedQty > 0
            ? blockModalState.currentBlockedQty
            : blockModalState.totalQty;
          const parsedInput = Math.max(
            0,
            Number((parseFloat(blockQtyInput.replace(/,/g, "")) || 0).toFixed(2))
          );
          const isInvalid = parsedInput <= 0 || (maxQty > 0 && parsedInput > maxQty + 0.0001);
          const previewBlocked = isBlockMode
            ? isInvalid
              ? blockModalState.currentBlockedQty
              : Math.min(blockModalState.totalQty, parsedInput)
            : isInvalid
            ? blockModalState.currentBlockedQty
            : Math.max(0, Number((blockModalState.currentBlockedQty - parsedInput).toFixed(2)));
          const previewAvailable = Math.max(
            0,
            Number((blockModalState.totalQty - previewBlocked).toFixed(2))
          );

          return (
            <div
              className="fixed inset-0 z-[80] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
              onClick={(e) => {
                if (e.target === e.currentTarget && !isSavingBlock) {
                  setBlockModalState(null);
                }
              }}
            >
              <form
                onSubmit={handleSubmitBlockModal}
                className="w-full max-w-md rounded-[8px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] shadow-[0_16px_40px_rgba(15,23,42,0.28)] overflow-hidden"
              >
                {/* Header */}
                <div
                  className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${
                    isBlockMode
                      ? "bg-[#fff7ed] dark:bg-orange-950/50 border-[#fed7aa] dark:border-orange-800/70"
                      : "bg-[#f1faf4] dark:bg-emerald-950/45 border-[#bbf7d0] dark:border-emerald-800/70"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isBlockMode ? (
                      <Lock size={15} className="text-[#ea580c] dark:text-orange-400 shrink-0" />
                    ) : (
                      <Unlock size={15} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-bold text-[#1d2d3e] dark:text-white leading-tight truncate">
                        {isBlockMode
                          ? isThai
                            ? `บันทึก BLOCK ภายหลัง (${blockModalState.kind === "bundle" ? "Bundle" : "Batch"})`
                            : `Set BLOCK Qty (${blockModalState.kind === "bundle" ? "Bundle" : "Batch"})`
                          : isThai
                          ? `ปลด BLOCK (${blockModalState.kind === "bundle" ? "Bundle" : "Batch"})`
                          : `Release BLOCK Qty`}
                      </h3>
                      <p className="text-[11px] text-[#556b82] dark:text-slate-300 font-mono truncate">
                        {blockModalState.code}
                        {blockModalState.location && blockModalState.location !== "-"
                          ? ` · ${blockModalState.location}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSavingBlock}
                    onClick={() => setBlockModalState(null)}
                    className="p-1 rounded-[4px] text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-black/5 cursor-pointer disabled:opacity-40"
                  >
                    <X size={15} />
                  </button>
                </div>

                {/* Body */}
                <div className="p-4 space-y-3">
                  {/* Current Stock Summary Strip */}
                  <div className="grid grid-cols-3 rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f] divide-x divide-[#e5eaee] dark:divide-[#1e3a5f] overflow-hidden text-center">
                    <div className="py-2 px-2 bg-[#f8fafc] dark:bg-[#0d1b33]">
                      <div className="text-[10px] font-semibold text-[#556b82] dark:text-slate-400">
                        {isThai ? "สต๊อกรวม" : "Total"}
                      </div>
                      <div className="text-[14px] font-mono font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                        {blockModalState.totalQty.toLocaleString()}
                      </div>
                    </div>
                    <div className="py-2 px-2 bg-[#fff7ed] dark:bg-orange-950/30">
                      <div className="text-[10px] font-semibold text-[#c2410c] dark:text-orange-300">
                        {isThai ? "BLOCK หลังบันทึก" : "Blocked After"}
                      </div>
                      <div className="text-[14px] font-mono font-bold text-[#c2410c] dark:text-orange-400 tabular-nums">
                        {previewBlocked.toLocaleString()}
                      </div>
                    </div>
                    <div className="py-2 px-2 bg-[#f1faf4] dark:bg-emerald-950/25">
                      <div className="text-[10px] font-semibold text-[#107e3e] dark:text-emerald-300">
                        {isThai ? "พร้อมจ่ายออก" : "Issuable"}
                      </div>
                      <div className="text-[14px] font-mono font-bold text-[#107e3e] dark:text-emerald-400 tabular-nums">
                        {previewAvailable.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* Quantity Input */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11.5px] font-semibold text-[#32363a] dark:text-slate-200">
                        {isBlockMode
                          ? isThai
                            ? `จำนวนที่ต้องการ BLOCK (แผ่น) *`
                            : `Quantity to BLOCK (pcs) *`
                          : isThai
                          ? `จำนวนที่ต้องการปลด BLOCK (แผ่น) *`
                          : `Quantity to Unblock (pcs) *`}
                      </label>
                      {maxQty > 0 && (
                        <button
                          type="button"
                          onClick={() => setBlockQtyInput(String(maxQty))}
                          className="text-[10.5px] font-bold text-[#087eaf] dark:text-[#38bdf8] hover:underline cursor-pointer"
                        >
                          {isThai
                            ? `ทั้งหมด (${maxQty.toLocaleString()})`
                            : `All (${maxQty.toLocaleString()})`}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      max={maxQty > 0 ? maxQty : undefined}
                      value={blockQtyInput}
                      onChange={(e) => setBlockQtyInput(e.target.value)}
                      autoFocus
                      placeholder={
                        isThai
                          ? `ระบุ 1 - ${maxQty.toLocaleString()}`
                          : `Enter 1 - ${maxQty.toLocaleString()}`
                      }
                      className={`w-full h-[36px] px-3 rounded-[4px] border bg-white dark:bg-[#041029] font-mono text-[14px] font-bold text-right text-[#1d2d3e] dark:text-white focus:outline-none ${
                        isInvalid && blockQtyInput !== ""
                          ? "border-rose-500 focus:border-rose-500"
                          : isBlockMode
                          ? "border-[#fdba74] focus:border-[#ea580c] dark:border-orange-700"
                          : "border-[#86efac] focus:border-[#107e3e] dark:border-emerald-700"
                      }`}
                    />
                    {isInvalid && blockQtyInput !== "" && (
                      <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {isThai
                          ? `กรุณาระบุจำนวนระหว่าง 1 ถึง ${maxQty.toLocaleString()} แผ่น`
                          : `Enter a value between 1 and ${maxQty.toLocaleString()}`}
                      </p>
                    )}
                    {isBlockMode && blockModalState.currentBlockedQty > 0 && (
                      <p className="text-[10.5px] text-[#556b82] dark:text-slate-400">
                        {isThai
                          ? `จำนวน BLOCK เดิม: ${blockModalState.currentBlockedQty.toLocaleString()} แผ่น (ระบุยอดรวมที่ต้องการให้ BLOCK)`
                          : `Current blocked: ${blockModalState.currentBlockedQty.toLocaleString()} pcs (enter total blocked qty)`}
                      </p>
                    )}
                  </div>

                  {/* Remark Input */}
                  <div className="space-y-1">
                    <label className="text-[11.5px] font-semibold text-[#32363a] dark:text-slate-200">
                      {isBlockMode
                        ? isThai
                          ? "สาเหตุ / หมายเหตุ BLOCK (ไม่บังคับ)"
                          : "Block Reason / Remark (optional)"
                        : isThai
                        ? "เหตุผลการปลด BLOCK (ไม่บังคับ)"
                        : "Unblock Reason (optional)"}
                    </label>
                    <input
                      type="text"
                      value={blockRemarkInput}
                      onChange={(e) => setBlockRemarkInput(e.target.value)}
                      placeholder={
                        isBlockMode
                          ? isThai
                            ? "เช่น ผิวมีรอย 2 แผ่น รอตรวจสอบ QC..."
                            : "e.g. Surface scratch pending QC..."
                          : isThai
                          ? "เช่น QC ผ่านแล้ว พร้อมจ่ายออก..."
                          : "e.g. Passed QC inspection..."
                      }
                      className="w-full h-[32px] px-2.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] text-[12px] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Footer */}
                <div className="px-4 py-2.5 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/80 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSavingBlock}
                    onClick={() => setBlockModalState(null)}
                    className={FIORI_BTN_SECONDARY}
                  >
                    {isThai ? "ยกเลิก" : "Cancel"}
                  </button>
                  <button
                    type="submit"
                    disabled={isInvalid || isSavingBlock}
                    className={`inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border px-3 text-[12px] font-semibold leading-none whitespace-nowrap cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                      isBlockMode
                        ? "border-[#ea580c] bg-[#f97316] text-white hover:bg-[#ea580c]"
                        : "border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0b5e2e]"
                    }`}
                  >
                    {isBlockMode ? <Lock size={13} /> : <Unlock size={13} />}
                    <span>
                      {isSavingBlock
                        ? isThai
                          ? "กำลังบันทึก..."
                          : "Saving..."
                        : isBlockMode
                        ? isThai
                          ? "ยืนยัน BLOCK"
                          : "Confirm BLOCK"
                        : isThai
                        ? "ยืนยันปลด BLOCK"
                        : "Confirm Unblock"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
    </div>
  );
};
