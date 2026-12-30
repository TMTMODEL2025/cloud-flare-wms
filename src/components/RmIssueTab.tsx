import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Barcode,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Cpu,
  Layers,
  MapPin,
  Package,
  Search,
  X,
} from "lucide-react";
import { CameraBarcodeScanner } from "./CameraBarcodeScanner";
import { cleanBarcode } from "../utils/barcodeUtils";
import { showErrorAlert, showToast } from "../utils/swalUtils";
import { formatNowTimestamp } from "../services/coilDataService";
import {
  RmSapBatchCategory,
  RmSapMasterItem,
  RmStagingItem,
  RmStagingItemProgress,
  RmStagingOrder,
  RmStockRecord,
  RmTransactionRecord,
  isRmItemBlocked,
  getRmBlockedQty,
  issueRmStockToCloud,
  resolveRmStagingItemProgress,
  sanitizeRmDocId,
  parseRmDescDimensions as parseDimensionsFromDesc,
  calcRmFormulaWeightKg as calculateFormulaWeightKg,
} from "../services/rmDataService";

// ============================================================================
// SAP Fiori Horizon / Quartz Enterprise Control Tokens
// ============================================================================
const FIORI_PANEL =
  "bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
const FIORI_LABEL =
  "flex items-center gap-1 text-[11px] font-semibold text-[#32363a] dark:text-slate-200 leading-tight";
const FIORI_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;
const FIORI_BTN_CRITICAL = `${FIORI_BTN_BASE} border-[#b45309] bg-[#b45309] text-white hover:bg-[#92400e] hover:border-[#92400e] dark:border-amber-600 dark:bg-amber-600 dark:text-white dark:hover:bg-amber-700`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_COMPACT_SECONDARY =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold leading-none text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] transition-colors cursor-pointer whitespace-nowrap";
const FIORI_CONTROL_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] !text-[11.5px] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";
const FIORI_SEARCH_INPUT =
  "w-full h-[30px] pl-7 pr-2.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] !text-[11.5px] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";
const FIORI_SELECT_COMPACT =
  "h-[26px] px-2 rounded-[4px] !text-[11px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#1d2d3e] dark:text-slate-100 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none cursor-pointer";

export interface RmBatchStockViewRow {
  key: string;
  recordId?: string;
  sapCategory: RmSapBatchCategory;
  compareStatus: "matched" | "unscanned" | "no_sap";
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
}

export interface RmBundleStockViewRow {
  key: string;
  recordId?: string;
  compareStatus: "matched" | "unscanned" | "no_sap";
  scannedLocation: string;
  machine: string;
  batch: string;
  batchHu: string;
  inboundQty: number;
  weightKg: number;
  description: string;
  thickness: string;
  width: string;
  length: string;
  locationHeightMm: number | null;
  isBlocked?: boolean;
  blockedQty?: number;
  blockRemark?: string;
}

interface RmIssueTabProps {
  batchStockRows: RmBatchStockViewRow[];
  bundleStockRows: RmBundleStockViewRow[];
  rmStock: RmStockRecord[];
  rmSapItems: RmSapMasterItem[];
  sapByBatch?: Map<string, RmSapMasterItem>;
  sapByHu?: Map<string, RmSapMasterItem>;
  rmTransactions: RmTransactionRecord[];
  rmStagingOrders: RmStagingOrder[];
  isThai: boolean;
  playBeep: (type: "success" | "warning" | "error") => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

interface ResolvedIssueTarget {
  kind: "batch" | "bundle";
  displayCode: string;
  batch: string;
  batchHu: string;
  location: string;
  storageLocation: string;
  machine: string;
  materialNo: string;
  description: string;
  certThickness: string;
  width: string;
  length: string;
  grade: string;
  sapCategory: RmSapBatchCategory | "Bundle";
  manufacturer: string;
  salesDocument: string;
  salesItem: string;
  conditionText: string;
  isBlocked: boolean;
  blockedQty: number;
  issuableQty: number;
  isFullyBlocked: boolean;
  blockRemark: string;
  availableQty: number;
  availableWeightKg: number;
  recordId?: string;
  existingRec?: RmStockRecord;
  sapMatch?: RmSapMasterItem;
}

function normalizeScanCode(raw: string): string {
  let rawClean = String(raw || "")
    .replace(/[\x00-\x1F\x7F\u00A0\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toUpperCase();
  if (rawClean.startsWith("*") && rawClean.endsWith("*") && rawClean.length > 2) {
    rawClean = rawClean.slice(1, -1).trim();
  }
  if (/[*|;,]/.test(rawClean)) {
    const firstSegment = rawClean.split(/[*|;,]/)[0].trim();
    if (/^0*10\d{6,14}$/.test(firstSegment) || /^\d{10}$/.test(firstSegment)) {
      rawClean = firstSegment;
    }
  }
  const cleaned = cleanBarcode(rawClean)
    .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toUpperCase();
  if (/^0+10\d{6,14}$/.test(cleaned)) {
    return cleaned.replace(/^0+(?=10\d{6,14}$)/, "");
  }
  return cleaned;
}

function formatWholeDim(val: string | number | undefined | null): string {
  const raw = String(val ?? "").trim();
  if (!raw || raw === "-") return "-";
  const num = parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(num)) return raw;
  return Math.round(num).toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function computeIssuedWeightKg(
  issueQty: number,
  availableQty: number,
  availableWeightKg: number,
  certThickness: string,
  width: string,
  length: string,
  description: string
): number {
  if (issueQty <= 0) return 0;
  if (availableQty > 0 && issueQty >= availableQty - 0.0001) {
    return Number(availableWeightKg.toFixed(3));
  }

  const parsed = parseDimensionsFromDesc(description);
  const effT = certThickness && certThickness !== "-" ? certThickness : parsed.thickness;
  const effW = width && width !== "-" ? width : parsed.width;
  const effL = length && length !== "-" ? length : parsed.length;

  const formulaWeight = calculateFormulaWeightKg(issueQty, effT, effW, effL);
  if (formulaWeight > 0) {
    if (availableWeightKg > 0 && formulaWeight > availableWeightKg) {
      return Number(availableWeightKg.toFixed(3));
    }
    return formulaWeight;
  }

  if (availableQty > 0 && availableWeightKg > 0) {
    return Number(((availableWeightKg / availableQty) * issueQty).toFixed(3));
  }

  return 0;
}

export const RmIssueTab: React.FC<RmIssueTabProps> = ({
  batchStockRows,
  bundleStockRows,
  rmStock,
  rmSapItems,
  sapByBatch: sapByBatchProp,
  sapByHu: sapByHuProp,
  rmTransactions,
  rmStagingOrders,
  isThai,
  playBeep,
  onLogTransaction,
}) => {
  const [scanInput, setScanInput] = useState<string>("");
  const [selectedIssueRecordId, setSelectedIssueRecordId] = useState<string>("");
  const [selectedStagingItemId, setSelectedStagingItemId] = useState<string>("");
  const [issueQtyInput, setIssueQtyInput] = useState<string>("");
  const [orderNoInput, setOrderNoInput] = useState<string>("");
  const [machineInput, setMachineInput] = useState<string>("");
  const [remarkInput, setRemarkInput] = useState<string>("");
  const [showCameraScanner, setShowCameraScanner] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [lastIssuedBanner, setLastIssuedBanner] = useState<{
    type: "success" | "warning" | "error";
    message: string;
    detail?: string;
  } | null>(null);

  const [historySearch, setHistorySearch] = useState<string>("");
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [historyPageSize, setHistoryPageSize] = useState<number>(20);
  const [planSearch, setPlanSearch] = useState<string>("");
  const [showScanDropdown, setShowScanDropdown] = useState<boolean>(false);
  const [activeDropdownIdx, setActiveDropdownIdx] = useState<number>(0);

  const scanComboRef = useRef<HTMLDivElement>(null);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const machineInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        scanComboRef.current &&
        !scanComboRef.current.contains(event.target as Node)
      ) {
        setShowScanDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // ============================================================================
  // Lookup Indexes (Exact Sync with หน้าสต๊อก)
  // ============================================================================
  const {
    batchRowsByBatchMap,
    batchRowsByMaterialMap,
    bundleByHuMap,
    bundleByBatchMap,
  } = useMemo(() => {
    const bMap = new Map<string, RmBatchStockViewRow[]>();
    const mMap = new Map<string, RmBatchStockViewRow[]>();
    batchStockRows.forEach((row) => {
      const key = normalizeScanCode(row.batch || "");
      if (key && key !== "-") {
        const list = bMap.get(key) || [];
        list.push(row);
        bMap.set(key, list);
      }
      const matKey = normalizeScanCode(row.materialNo || "");
      if (matKey && matKey !== "-") {
        const mList = mMap.get(matKey) || [];
        mList.push(row);
        mMap.set(matKey, mList);
      }
    });

    const huMap = new Map<string, RmBundleStockViewRow>();
    const bBundleMap = new Map<string, RmBundleStockViewRow>();
    bundleStockRows.forEach((row) => {
      const hu = normalizeScanCode(row.batchHu);
      if (hu && !huMap.has(hu)) huMap.set(hu, row);
      const b = normalizeScanCode(row.batch || "");
      if (b && b !== "-" && !bBundleMap.has(b)) bBundleMap.set(b, row);
    });

    return {
      batchRowsByBatchMap: bMap,
      batchRowsByMaterialMap: mMap,
      bundleByHuMap: huMap,
      bundleByBatchMap: bBundleMap,
    };
  }, [batchStockRows, bundleStockRows]);

  const { sapByBatch, sapByHu } = useMemo(() => {
    if (sapByBatchProp && sapByHuProp) {
      return { sapByBatch: sapByBatchProp, sapByHu: sapByHuProp };
    }
    const byBatch = new Map<string, RmSapMasterItem>();
    const byHu = new Map<string, RmSapMasterItem>();
    rmSapItems.forEach((item) => {
      const b = (item.batch || "").trim().toUpperCase();
      if (b && !byBatch.has(b)) byBatch.set(b, item);
      const hu = normalizeScanCode(item.batchHu || "");
      if (hu && !byHu.has(hu)) byHu.set(hu, item);
    });
    return { sapByBatch: byBatch, sapByHu: byHu };
  }, [sapByBatchProp, sapByHuProp, rmSapItems]);

  // Active Staging / Production Plan Items (Step 1 -> Step 2 integration)
  const pendingPlanRows = useMemo(() => {
    const pickDim = (...vals: Array<string | undefined | null>): string => {
      for (const v of vals) {
        const s = String(v ?? "").trim();
        if (s && s !== "-") return s;
      }
      return "-";
    };
    const list: Array<{
      order: RmStagingOrder;
      item: RmStagingItem;
      progress: RmStagingItemProgress;
      stockAvailableQty: number;
      stockAvailableWeightKg: number;
      isAllStockBlocked: boolean;
      blockedStockCount: number;
      stockLocation: string;
      salesOrder: string;
      rawMaterial: string;
      thickness: string;
      width: string;
      length: string;
      planWeightKg: number;
      remainingWeightKg: number;
      pickCode: string;
    }> = [];
    rmStagingOrders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const progress = resolveRmStagingItemProgress(order, item, rmTransactions);
        if (progress.isFullyIssued) return;
        const itemBatchCode = normalizeScanCode(item.batch || "");
        const itemHuCode = normalizeScanCode(item.batchHu || "");
        const itemRawMatCode = normalizeScanCode(item.rawMaterial || item.materialNo || "");
        const hasExplicitBatchOrHu = Boolean(
          (itemHuCode && itemHuCode !== "-") || (itemBatchCode && itemBatchCode !== "-")
        );
        const code = itemHuCode || itemBatchCode || itemRawMatCode;

        let bRows = code ? batchRowsByBatchMap.get(code) || [] : [];
        if (bRows.length === 0 && !hasExplicitBatchOrHu && itemRawMatCode && itemRawMatCode !== "-") {
          bRows = batchRowsByMaterialMap.get(itemRawMatCode) || [];
        }
        const huRow = code ? bundleByHuMap.get(code) || bundleByBatchMap.get(code) : undefined;
        const huExistingRec = huRow
          ? rmStock.find(
              (r) =>
                r.internalSubMode === "bundle" &&
                r.status !== "issued" &&
                ((huRow.batchHu &&
                  normalizeScanCode(r.batchHu || "") === normalizeScanCode(huRow.batchHu)) ||
                  (huRow.batch &&
                    huRow.batch !== "-" &&
                    normalizeScanCode(r.batch || "") === normalizeScanCode(huRow.batch)))
            )
          : undefined;
        const huSapMatch = huRow
          ? (huRow.batchHu ? sapByHu.get(normalizeScanCode(huRow.batchHu)) : undefined) ||
            (huRow.batch && huRow.batch !== "-"
              ? sapByBatch.get(normalizeScanCode(huRow.batch))
              : undefined)
          : undefined;
        const huTotalQty = Number(huRow?.inboundQty) || 0;
        const huBlockedQty = huRow
          ? Math.max(
              Number(huRow.blockedQty) || 0,
              getRmBlockedQty(huExistingRec, huTotalQty, huSapMatch?.conditionText)
            )
          : 0;
        const huClampedBlockedQty = Math.min(huTotalQty, huBlockedQty);
        const huIssuableQty = Math.max(
          0,
          Number((huTotalQty - huClampedBlockedQty).toFixed(2))
        );
        const isHuBlocked = Boolean(
          huRow && (huRow.isBlocked || isRmItemBlocked(huExistingRec, huSapMatch?.conditionText))
        );
        const isHuFullyBlocked = Boolean(isHuBlocked && huIssuableQty <= 0.0001);

        const batchAvailability = bRows.map((r) => {
          const rec = r.recordId
            ? rmStock.find((s) => s.id === r.recordId)
            : rmStock.find(
                (s) =>
                  s.internalSubMode !== "bundle" &&
                  s.status !== "issued" &&
                  normalizeScanCode(s.batch || "") === normalizeScanCode(r.batch || "") &&
                  (s.location || "-").trim().toUpperCase() ===
                    (r.scannedLocation || "-").trim().toUpperCase()
              );
          const sap = sapByBatch.get(normalizeScanCode(r.batch || ""));
          const totalQ = Number(r.qtyNum) || 0;
          const condText = r.conditionText || sap?.conditionText || "";
          const blockedFlag = Boolean(r.isBlocked || isRmItemBlocked(rec, condText));
          const bQty = blockedFlag
            ? Math.min(
                totalQ,
                Math.max(
                  Number(r.blockedQty) || 0,
                  getRmBlockedQty(rec, totalQ, condText)
                )
              )
            : 0;
          const issuableQ = Math.max(0, Number((totalQ - bQty).toFixed(2)));
          const issuableW =
            totalQ > 0 ? Number(((Number(r.weightKg) || 0) * (issuableQ / totalQ)).toFixed(3)) : 0;
          return { blockedFlag, bQty, issuableQ, issuableW };
        });

        const blockedBatchCount = batchAvailability.filter((x) => x.blockedFlag).length;
        const totalBatchIssuableQty = Number(
          batchAvailability.reduce((sum, x) => sum + x.issuableQ, 0).toFixed(2)
        );
        const totalBatchIssuableWeight = Number(
          batchAvailability.reduce((sum, x) => sum + x.issuableW, 0).toFixed(3)
        );
        const blockedStockCount = bRows.length > 0 ? blockedBatchCount : isHuBlocked ? 1 : 0;
        const isAllStockBlocked =
          bRows.length > 0
            ? totalBatchIssuableQty <= 0.0001 && blockedBatchCount > 0
            : isHuFullyBlocked;
        const stockAvailableQty =
          bRows.length > 0 ? totalBatchIssuableQty : huRow ? huIssuableQty : 0;
        const stockAvailableWeightKg =
          bRows.length > 0
            ? totalBatchIssuableWeight
            : huRow && huTotalQty > 0
            ? Number(((Number(huRow.weightKg) || 0) * (huIssuableQty / huTotalQty)).toFixed(3))
            : 0;
        const batchLocations = Array.from(
          new Set(bRows.map((r) => r.scannedLocation).filter((loc) => loc && loc !== "-"))
        );
        const stockLocation =
          batchLocations.join(", ") ||
          (huRow?.scannedLocation && huRow.scannedLocation !== "-" ? huRow.scannedLocation : "") ||
          item.sourceLocation ||
          "-";
        const planSalesOrder = (item.salesOrder || "").trim();
        const sapMatch =
          (code ? sapByHu.get(code) || sapByBatch.get(code) : undefined) ||
          (bRows[0]?.batch ? sapByBatch.get(normalizeScanCode(bRows[0].batch)) : undefined);
        const sapSalesDoc = (sapMatch?.salesDocument || "").trim();
        const salesOrder =
          planSalesOrder && planSalesOrder !== "-" && planSalesOrder !== "0"
            ? planSalesOrder
            : sapSalesDoc && sapSalesDoc !== "-" && sapSalesDoc !== "0"
            ? sapSalesDoc
            : "";
        const rawMaterial = pickDim(
          item.rawMaterial,
          item.materialNo,
          sapMatch?.materialNo,
          bRows[0]?.materialNo
        );
        const thickness = pickDim(
          item.thickness,
          sapMatch?.certThickness,
          bRows[0]?.certThickness,
          huRow?.thickness
        );
        const width = pickDim(item.width, sapMatch?.width, bRows[0]?.width, huRow?.width);
        const length = pickDim(item.length, sapMatch?.length, bRows[0]?.length, huRow?.length);
        const explicitWeightKg = Number(item.weightKg) || 0;
        const planWeightKg =
          explicitWeightKg > 0
            ? explicitWeightKg
            : calculateFormulaWeightKg(progress.plannedQty, thickness, width, length) || 0;
        const issuedWeightKg = Math.max(0, Number(item.issuedWeightKg) || 0);
        const remainingWeightKg =
          progress.issuedQty > 0 && progress.plannedQty > 0
            ? issuedWeightKg > 0 && planWeightKg > issuedWeightKg
              ? Number((planWeightKg - issuedWeightKg).toFixed(2))
              : planWeightKg > 0
              ? Number(((planWeightKg * progress.remainingQty) / progress.plannedQty).toFixed(2))
              : calculateFormulaWeightKg(progress.remainingQty, thickness, width, length) || 0
            : planWeightKg;
        const pickCode =
          item.batchHu ||
          item.batch ||
          bRows[0]?.batch ||
          huRow?.batchHu ||
          huRow?.batch ||
          (rawMaterial !== "-" ? rawMaterial : "");
        list.push({
          order,
          item,
          progress,
          stockAvailableQty,
          stockAvailableWeightKg,
          isAllStockBlocked,
          blockedStockCount,
          stockLocation,
          salesOrder,
          rawMaterial,
          thickness,
          width,
          length,
          planWeightKg,
          remainingWeightKg,
          pickCode,
        });
      });
    });
    return list;
  }, [
    rmStagingOrders,
    rmTransactions,
    rmStock,
    batchRowsByBatchMap,
    batchRowsByMaterialMap,
    bundleByHuMap,
    bundleByBatchMap,
    sapByHu,
    sapByBatch,
  ]);

  const filteredPendingPlanRows = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    if (!q) return pendingPlanRows;
    return pendingPlanRows.filter(({ order, item, stockLocation, salesOrder, rawMaterial }) =>
      `${order.orderNo} ${salesOrder} ${order.machineId} ${rawMaterial} ${item.batch} ${item.batchHu || ""} ${item.grade} ${item.customerFor || ""} ${stockLocation}`
        .toLowerCase()
        .includes(q)
    );
  }, [pendingPlanRows, planSearch]);

  // ============================================================================
  // Resolve Currently Scanned / Typed Code
  // ============================================================================
  const normalizedCode = useMemo(() => normalizeScanCode(scanInput), [scanInput]);

  const resolvedTarget: ResolvedIssueTarget | null = useMemo(() => {
    if (!normalizedCode) return null;

    // 1. Check Bundle by BAHCH HU first (digits starting with 10...)
    const bundleHuRow = bundleByHuMap.get(normalizedCode);
    if (bundleHuRow) {
      const existingRec = rmStock.find(
        (r) =>
          r.internalSubMode === "bundle" &&
          r.status !== "issued" &&
          (normalizeScanCode(r.batchHu || "") === normalizedCode ||
            r.id === `RM-HU-${normalizedCode}`)
      );
      const sapMatch =
        sapByHu.get(normalizedCode) ||
        (bundleHuRow.batch && bundleHuRow.batch !== "-"
          ? sapByBatch.get(bundleHuRow.batch.trim().toUpperCase())
          : undefined);
      const resolvedConditionText = existingRec?.conditionText || sapMatch?.conditionText || "";
      const isBlocked = Boolean(
        bundleHuRow.isBlocked || isRmItemBlocked(existingRec, resolvedConditionText)
      );
      const availQty = Number(bundleHuRow.inboundQty) || 0;
      const blockedQty = isBlocked
        ? Math.min(
            availQty,
            Math.max(
              Number(bundleHuRow.blockedQty) || 0,
              getRmBlockedQty(existingRec, availQty, resolvedConditionText)
            )
          )
        : 0;
      const issuableQty = Math.max(0, Number((availQty - blockedQty).toFixed(2)));
      const isFullyBlocked = isBlocked && issuableQty <= 0.0001;
      const blockRemark = String(
        bundleHuRow.blockRemark || existingRec?.remark || (isBlocked ? resolvedConditionText : "")
      ).trim();
      return {
        kind: "bundle",
        displayCode: bundleHuRow.batchHu || normalizedCode,
        batch: bundleHuRow.batch !== "-" ? bundleHuRow.batch : existingRec?.batch || normalizedCode,
        batchHu: bundleHuRow.batchHu || normalizedCode,
        location: bundleHuRow.scannedLocation || existingRec?.location || "-",
        storageLocation: existingRec?.storageLocation || sapMatch?.storageLocation || "1101",
        machine: bundleHuRow.machine || existingRec?.machine || "CL03",
        materialNo: existingRec?.materialNo || sapMatch?.materialNo || "-",
        description: bundleHuRow.description || existingRec?.description || sapMatch?.description || "-",
        certThickness: bundleHuRow.thickness || existingRec?.certThickness || sapMatch?.certThickness || "-",
        width: bundleHuRow.width || existingRec?.width || sapMatch?.width || "-",
        length: bundleHuRow.length || existingRec?.length || sapMatch?.length || "-",
        grade: existingRec?.grade || sapMatch?.grade || "-",
        sapCategory: "Bundle",
        manufacturer: existingRec?.manufacturer || sapMatch?.manufacturer || "",
        salesDocument: existingRec?.salesDocument || sapMatch?.salesDocument || "",
        salesItem: existingRec?.salesItem || sapMatch?.salesItem || "0",
        conditionText: resolvedConditionText,
        isBlocked,
        blockedQty,
        issuableQty,
        isFullyBlocked,
        blockRemark,
        availableQty: availQty,
        availableWeightKg: Number(bundleHuRow.weightKg) || 0,
        recordId: bundleHuRow.recordId || existingRec?.id,
        existingRec,
        sapMatch,
      };
    }

    // 2. Check Batch Stock (supports multiple stacks/locations for same Batch)
    const batchRows = batchRowsByBatchMap.get(normalizedCode) || [];
    if (batchRows.length > 0) {
      const batchRow =
        (selectedIssueRecordId
          ? batchRows.find(
              (r) => r.recordId === selectedIssueRecordId || r.key === selectedIssueRecordId
            )
          : undefined) || batchRows[0];
      const existingRec = rmStock.find(
        (r) =>
          r.internalSubMode !== "bundle" &&
          r.status !== "issued" &&
          (batchRow.recordId
            ? r.id === batchRow.recordId
            : r.batch.trim().toUpperCase() === normalizedCode &&
              (r.location || "-").trim().toUpperCase() ===
                (batchRow.scannedLocation || "-").trim().toUpperCase())
      );
      const sapMatch = sapByBatch.get(normalizedCode);
      const resolvedConditionText =
        batchRow.conditionText || existingRec?.conditionText || sapMatch?.conditionText || "";
      const isBlocked = Boolean(
        batchRow.isBlocked || isRmItemBlocked(existingRec, resolvedConditionText)
      );
      const availQty = Number(batchRow.qtyNum) || 0;
      const blockedQty = isBlocked
        ? Math.min(
            availQty,
            Math.max(
              Number(batchRow.blockedQty) || 0,
              getRmBlockedQty(existingRec, availQty, resolvedConditionText)
            )
          )
        : 0;
      const issuableQty = Math.max(0, Number((availQty - blockedQty).toFixed(2)));
      const isFullyBlocked = isBlocked && issuableQty <= 0.0001;
      const blockRemark = String(
        batchRow.blockRemark || existingRec?.remark || (isBlocked ? resolvedConditionText : "")
      ).trim();
      return {
        kind: "batch",
        displayCode: batchRow.batch,
        batch: batchRow.batch,
        batchHu: existingRec?.batchHu || sapMatch?.batchHu || "",
        location: batchRow.scannedLocation || existingRec?.location || "-",
        storageLocation: batchRow.storageLocation || existingRec?.storageLocation || sapMatch?.storageLocation || "2A06",
        machine: batchRow.machine || existingRec?.machine || "CL03",
        materialNo: batchRow.materialNo || existingRec?.materialNo || sapMatch?.materialNo || "-",
        description: batchRow.description || existingRec?.description || sapMatch?.description || "-",
        certThickness: batchRow.certThickness || existingRec?.certThickness || sapMatch?.certThickness || "-",
        width: batchRow.width || existingRec?.width || sapMatch?.width || "-",
        length: batchRow.length || existingRec?.length || sapMatch?.length || "-",
        grade: batchRow.grade || existingRec?.grade || sapMatch?.grade || "-",
        sapCategory: batchRow.sapCategory || "Batch",
        manufacturer: batchRow.manufacturer || existingRec?.manufacturer || sapMatch?.manufacturer || "",
        salesDocument: batchRow.salesDocument || existingRec?.salesDocument || sapMatch?.salesDocument || "",
        salesItem: batchRow.salesItem || existingRec?.salesItem || sapMatch?.salesItem || "0",
        conditionText: resolvedConditionText,
        isBlocked,
        blockedQty,
        issuableQty,
        isFullyBlocked,
        blockRemark,
        availableQty: availQty,
        availableWeightKg: Number(batchRow.weightKg) || 0,
        recordId: batchRow.recordId || existingRec?.id,
        existingRec,
        sapMatch,
      };
    }

    // 3. Fallback: Check Bundle Stock by Batch
    const bundleBatchRow = bundleByBatchMap.get(normalizedCode);
    if (bundleBatchRow) {
      const huCode = normalizeScanCode(bundleBatchRow.batchHu);
      const existingRec = rmStock.find(
        (r) =>
          r.internalSubMode === "bundle" &&
          r.status !== "issued" &&
          ((huCode && normalizeScanCode(r.batchHu || "") === huCode) ||
            r.batch.trim().toUpperCase() === normalizedCode)
      );
      const sapMatch = (huCode ? sapByHu.get(huCode) : undefined) || sapByBatch.get(normalizedCode);
      const resolvedConditionText = existingRec?.conditionText || sapMatch?.conditionText || "";
      const isBlocked = Boolean(
        bundleBatchRow.isBlocked || isRmItemBlocked(existingRec, resolvedConditionText)
      );
      const availQty = Number(bundleBatchRow.inboundQty) || 0;
      const blockedQty = isBlocked
        ? Math.min(
            availQty,
            Math.max(
              Number(bundleBatchRow.blockedQty) || 0,
              getRmBlockedQty(existingRec, availQty, resolvedConditionText)
            )
          )
        : 0;
      const issuableQty = Math.max(0, Number((availQty - blockedQty).toFixed(2)));
      const isFullyBlocked = isBlocked && issuableQty <= 0.0001;
      const blockRemark = String(
        bundleBatchRow.blockRemark || existingRec?.remark || (isBlocked ? resolvedConditionText : "")
      ).trim();
      return {
        kind: "bundle",
        displayCode: bundleBatchRow.batchHu || bundleBatchRow.batch,
        batch: bundleBatchRow.batch,
        batchHu: bundleBatchRow.batchHu || "",
        location: bundleBatchRow.scannedLocation || existingRec?.location || "-",
        storageLocation: existingRec?.storageLocation || sapMatch?.storageLocation || "1101",
        machine: bundleBatchRow.machine || existingRec?.machine || "CL03",
        materialNo: existingRec?.materialNo || sapMatch?.materialNo || "-",
        description: bundleBatchRow.description || existingRec?.description || sapMatch?.description || "-",
        certThickness: bundleBatchRow.thickness || existingRec?.certThickness || sapMatch?.certThickness || "-",
        width: bundleBatchRow.width || existingRec?.width || sapMatch?.width || "-",
        length: bundleBatchRow.length || existingRec?.length || sapMatch?.length || "-",
        grade: existingRec?.grade || sapMatch?.grade || "-",
        sapCategory: "Bundle",
        manufacturer: existingRec?.manufacturer || sapMatch?.manufacturer || "",
        salesDocument: existingRec?.salesDocument || sapMatch?.salesDocument || "",
        salesItem: existingRec?.salesItem || sapMatch?.salesItem || "0",
        conditionText: resolvedConditionText,
        isBlocked,
        blockedQty,
        issuableQty,
        isFullyBlocked,
        blockRemark,
        availableQty: availQty,
        availableWeightKg: Number(bundleBatchRow.weightKg) || 0,
        recordId: bundleBatchRow.recordId || existingRec?.id,
        existingRec,
        sapMatch,
      };
    }

    return null;
  }, [
    normalizedCode,
    selectedIssueRecordId,
    batchRowsByBatchMap,
    bundleByHuMap,
    bundleByBatchMap,
    rmStock,
    sapByBatch,
    sapByHu,
  ]);

  const matchingBatchRows = useMemo(() => {
    if (!normalizedCode || bundleByHuMap.has(normalizedCode)) {
      return [] as RmBatchStockViewRow[];
    }
    return batchRowsByBatchMap.get(normalizedCode) || [];
  }, [normalizedCode, bundleByHuMap, batchRowsByBatchMap]);

  // Check if already fully issued previously
  const alreadyIssuedRecord = useMemo(() => {
    if (!normalizedCode || resolvedTarget) return null;
    return (
      rmStock.find(
        (r) =>
          r.status === "issued" &&
          (r.batch.trim().toUpperCase() === normalizedCode ||
            normalizeScanCode(r.batchHu || "") === normalizedCode)
      ) || null
    );
  }, [normalizedCode, resolvedTarget, rmStock]);

  // Check if scanned code matches a pending Production Plan item from Step 1
  const matchedStagingMatch = useMemo(() => {
    if (!normalizedCode) return null;
    const targetBatch = resolvedTarget ? normalizeScanCode(resolvedTarget.batch) : "";
    const targetHu = resolvedTarget ? normalizeScanCode(resolvedTarget.batchHu || "") : "";
    const targetMat = resolvedTarget ? normalizeScanCode(resolvedTarget.materialNo || "") : "";

    const exactCandidates = pendingPlanRows.filter(({ item }) => {
      const itemBatch = normalizeScanCode(item.batch || "");
      const itemHu = normalizeScanCode(item.batchHu || "");
      return (
        (itemBatch && itemBatch !== "-" && itemBatch === normalizedCode) ||
        (itemHu && itemHu !== "-" && itemHu === normalizedCode) ||
        Boolean(
          resolvedTarget &&
            ((targetBatch &&
              targetBatch !== "-" &&
              ((itemBatch && itemBatch === targetBatch) || (itemHu && itemHu === targetBatch))) ||
              (targetHu &&
                targetHu !== "-" &&
                ((itemHu && itemHu === targetHu) || (itemBatch && itemBatch === targetHu))))
        )
      );
    });

    const materialFallbackCandidates =
      exactCandidates.length > 0
        ? exactCandidates
        : pendingPlanRows.filter(({ item }) => {
            const itemBatch = normalizeScanCode(item.batch || "");
            const itemHu = normalizeScanCode(item.batchHu || "");
            if ((itemBatch && itemBatch !== "-") || (itemHu && itemHu !== "-")) return false;
            const itemRawMat = normalizeScanCode(item.rawMaterial || item.materialNo || "");
            if (!itemRawMat || itemRawMat === "-") return false;
            return (
              itemRawMat === normalizedCode ||
              (targetBatch && targetBatch !== "-" && itemRawMat === targetBatch) ||
              (targetMat && targetMat !== "-" && itemRawMat === targetMat)
            );
          });

    const candidates = materialFallbackCandidates;
    if (candidates.length === 0) return null;

    if (selectedStagingItemId) {
      const bySelectedId = candidates.find((c) => c.item.id === selectedStagingItemId);
      if (bySelectedId) {
        return {
          order: bySelectedId.order,
          item: bySelectedId.item,
          progress: bySelectedId.progress,
        };
      }
    }

    const cleanTypedOrder = orderNoInput.trim().toUpperCase();
    if (cleanTypedOrder) {
      const byOrderNo = candidates.find(
        (c) => (c.order.orderNo || "").trim().toUpperCase() === cleanTypedOrder
      );
      if (byOrderNo) {
        return {
          order: byOrderNo.order,
          item: byOrderNo.item,
          progress: byOrderNo.progress,
        };
      }
    }

    const cleanTypedMachine = machineInput.trim().toUpperCase();
    if (cleanTypedMachine) {
      const byMachine = candidates.find(
        (c) => (c.order.machineId || "").trim().toUpperCase() === cleanTypedMachine
      );
      if (byMachine) {
        return {
          order: byMachine.order,
          item: byMachine.item,
          progress: byMachine.progress,
        };
      }
    }

    return {
      order: candidates[0].order,
      item: candidates[0].item,
      progress: candidates[0].progress,
    };
  }, [
    normalizedCode,
    pendingPlanRows,
    resolvedTarget,
    selectedStagingItemId,
    orderNoInput,
    machineInput,
  ]);

  // ============================================================================
  // Deduction Calculation Preview
  // ============================================================================
  const parsedIssueQty = useMemo(() => {
    const raw = issueQtyInput.trim();
    if (!raw) return 0;
    const n = parseFloat(raw.replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : 0;
  }, [issueQtyInput]);

  const deductionPreview = useMemo(() => {
    const planLimitQty =
      matchedStagingMatch && matchedStagingMatch.progress.plannedQty > 0
        ? matchedStagingMatch.progress.remainingQty
        : null;
    const exceedsPlan =
      planLimitQty !== null && parsedIssueQty > planLimitQty + 0.0001;

    if (!resolvedTarget) {
      return {
        issuedWeightKg: 0,
        remainingQty: 0,
        remainingWeightKg: 0,
        isFullIssue: false,
        exceedsStock: false,
        exceedsPlan,
        planLimitQty,
      };
    }

    const availQty = resolvedTarget.availableQty;
    const issuableQty = resolvedTarget.issuableQty;
    const availWeight = resolvedTarget.availableWeightKg;
    const exceedsStock = parsedIssueQty > issuableQty + 0.0001;
    const effectiveQty = exceedsStock || exceedsPlan ? 0 : parsedIssueQty;
    const isFullIssue =
      effectiveQty > 0 && availQty > 0 && effectiveQty >= availQty - 0.0001;

    const issuedWeightKg = computeIssuedWeightKg(
      effectiveQty,
      availQty,
      availWeight,
      resolvedTarget.certThickness,
      resolvedTarget.width,
      resolvedTarget.length,
      resolvedTarget.description
    );

    const remainingQty = isFullIssue
      ? 0
      : Math.max(0, Number((availQty - effectiveQty).toFixed(2)));
    const remainingWeightKg = isFullIssue
      ? 0
      : Math.max(0, Number((availWeight - issuedWeightKg).toFixed(3)));

    return {
      issuedWeightKg,
      remainingQty,
      remainingWeightKg,
      isFullIssue,
      exceedsStock,
      exceedsPlan,
      planLimitQty,
    };
  }, [resolvedTarget, parsedIssueQty, matchedStagingMatch]);

  // ============================================================================
  // Searchable Stock Batch / Bundle Options Dropdown (Synced with สต๊อก Batch)
  // ============================================================================
  interface ScanStockOption {
    id: string;
    kind: "batch" | "bundle";
    code: string;
    batch: string;
    recordId: string;
    category: string;
    compareStatus: "matched" | "unscanned" | "no_sap";
    location: string;
    materialNo: string;
    description: string;
    dimensions: string;
    grade: string;
    qty: number;
    isBlocked: boolean;
    blockedQty: number;
    issuableQty: number;
    isFullyBlocked: boolean;
    blockRemark: string;
  }

  const allScanStockOptions = useMemo<ScanStockOption[]>(() => {
    const list: ScanStockOption[] = [];
    batchStockRows.forEach((row) => {
      if (!row.batch || row.batch === "-") return;
      const linkedRec = row.recordId
        ? rmStock.find((r) => r.id === row.recordId)
        : undefined;
      const sap = sapByBatch.get(normalizeScanCode(row.batch || ""));
      const condText = row.conditionText || sap?.conditionText || "";
      const isBlocked = Boolean(row.isBlocked || isRmItemBlocked(linkedRec, condText));
      const qty = Number(row.qtyNum) || 0;
      const blockedQty = isBlocked
        ? Math.min(
            qty,
            Math.max(Number(row.blockedQty) || 0, getRmBlockedQty(linkedRec, qty, condText))
          )
        : 0;
      const issuableQty = Math.max(0, Number((qty - blockedQty).toFixed(2)));
      list.push({
        id: row.key,
        kind: "batch",
        code: row.batch,
        batch: row.batch,
        recordId: row.recordId || row.key,
        category: row.sapCategory || "Batch",
        compareStatus: row.compareStatus,
        location:
          row.scannedLocation && row.scannedLocation !== "-"
            ? row.scannedLocation
            : "-",
        materialNo: row.materialNo || "-",
        description: row.description || "-",
        dimensions: `${row.certThickness || "-"} × ${row.width || "-"} × ${row.length || "-"}`,
        grade: row.grade || "-",
        qty,
        isBlocked,
        blockedQty,
        issuableQty,
        isFullyBlocked: isBlocked && issuableQty <= 0.0001,
        blockRemark: String(row.blockRemark || linkedRec?.remark || "").trim(),
      });
    });

    bundleStockRows.forEach((row) => {
      const code = row.batchHu || row.batch;
      if (!code || code === "-") return;
      const huNorm = normalizeScanCode(row.batchHu || "");
      const linkedRec = rmStock.find(
        (r) =>
          r.internalSubMode === "bundle" &&
          r.status !== "issued" &&
          ((huNorm && normalizeScanCode(r.batchHu || "") === huNorm) ||
            (row.batch &&
              row.batch !== "-" &&
              normalizeScanCode(r.batch || "") === normalizeScanCode(row.batch)))
      );
      const sap =
        (huNorm ? sapByHu.get(huNorm) : undefined) ||
        (row.batch && row.batch !== "-"
          ? sapByBatch.get(normalizeScanCode(row.batch))
          : undefined);
      const condText = sap?.conditionText || "";
      const isBlocked = Boolean(row.isBlocked || isRmItemBlocked(linkedRec, condText));
      const qty = Number(row.inboundQty) || 0;
      const blockedQty = isBlocked
        ? Math.min(
            qty,
            Math.max(Number(row.blockedQty) || 0, getRmBlockedQty(linkedRec, qty, condText))
          )
        : 0;
      const issuableQty = Math.max(0, Number((qty - blockedQty).toFixed(2)));
      list.push({
        id: row.key,
        kind: "bundle",
        code,
        batch: row.batch || "-",
        recordId: row.recordId || linkedRec?.id || "",
        category: "Bundle",
        compareStatus: row.compareStatus,
        location:
          row.scannedLocation && row.scannedLocation !== "-"
            ? row.scannedLocation
            : "-",
        materialNo: "-",
        description: row.description || "-",
        dimensions: `${row.thickness || "-"} × ${row.width || "-"} × ${row.length || "-"}`,
        grade: "-",
        qty,
        isBlocked,
        blockedQty,
        issuableQty,
        isFullyBlocked: isBlocked && issuableQty <= 0.0001,
        blockRemark: String(row.blockRemark || linkedRec?.remark || "").trim(),
      });
    });

    return list;
  }, [batchStockRows, bundleStockRows, rmStock, sapByBatch, sapByHu]);

  const filteredScanOptions = useMemo(() => {
    const q = scanInput.trim().toLowerCase();
    if (!q) return allScanStockOptions;
    const normQ = normalizeScanCode(scanInput).toLowerCase();
    return allScanStockOptions.filter((opt) => {
      const haystack =
        `${opt.code} ${opt.batch} ${opt.location} ${opt.materialNo} ${opt.grade} ${opt.description} ${opt.category}`.toLowerCase();
      return haystack.includes(q) || (normQ && haystack.includes(normQ));
    });
  }, [allScanStockOptions, scanInput]);

  useEffect(() => {
    setActiveDropdownIdx(0);
  }, [scanInput, showScanDropdown]);

  // ============================================================================
  // Handlers
  // ============================================================================
  const applyScannedCode = (
    rawCode: string,
    presetOrderNo?: string,
    presetMachine?: string,
    presetQty?: number,
    stagingItemId?: string
  ) => {
    const cleaned = normalizeScanCode(rawCode);
    setScanInput(cleaned);
    setSelectedIssueRecordId("");
    setSelectedStagingItemId(stagingItemId || "");
    setShowScanDropdown(false);
    if (presetOrderNo !== undefined) setOrderNoInput(presetOrderNo);
    if (presetMachine !== undefined) setMachineInput(presetMachine);
    if (presetQty !== undefined && presetQty > 0) {
      setIssueQtyInput(String(presetQty));
    } else {
      setIssueQtyInput("");
    }
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 60);
  };

  const handleSelectDropdownOption = (opt: ScanStockOption) => {
    const cleaned = normalizeScanCode(opt.code);
    setScanInput(cleaned);
    setSelectedIssueRecordId(opt.kind === "batch" ? opt.recordId : "");
    setSelectedStagingItemId("");
    setShowScanDropdown(false);

    // Auto-fill order & machine from matched pending staging plan if empty
    const optBatch = normalizeScanCode(opt.batch || "");
    const optMat = normalizeScanCode(opt.materialNo || "");
    const matchPlan =
      pendingPlanRows.find(({ item }) => {
        const itemBatch = normalizeScanCode(item.batch || "");
        const itemHu = normalizeScanCode(item.batchHu || "");
        return (
          (itemBatch && itemBatch !== "-" && itemBatch === cleaned) ||
          (itemHu && itemHu !== "-" && itemHu === cleaned) ||
          (optBatch &&
            optBatch !== "-" &&
            ((itemBatch && itemBatch === optBatch) || (itemHu && itemHu === optBatch)))
        );
      }) ||
      pendingPlanRows.find(({ item }) => {
        const itemBatch = normalizeScanCode(item.batch || "");
        const itemHu = normalizeScanCode(item.batchHu || "");
        if ((itemBatch && itemBatch !== "-") || (itemHu && itemHu !== "-")) return false;
        const itemRawMat = normalizeScanCode(item.rawMaterial || item.materialNo || "");
        if (!itemRawMat || itemRawMat === "-") return false;
        return (
          itemRawMat === cleaned ||
          (optBatch && optBatch !== "-" && itemRawMat === optBatch) ||
          (optMat && optMat !== "-" && itemRawMat === optMat)
        );
      });
    if (matchPlan) {
      setSelectedStagingItemId(matchPlan.item.id);
      if (!orderNoInput.trim()) setOrderNoInput(matchPlan.order.orderNo);
      if (!machineInput.trim()) setMachineInput(matchPlan.order.machineId);
    }

    if (opt.isFullyBlocked) {
      playBeep("error");
      showToast(
        isThai
          ? `ห้ามจ่ายออก! ${opt.code} ถูก BLOCK ทั้งหมด${opt.blockRemark ? ` (${opt.blockRemark})` : ""}`
          : `BLOCKED! Cannot issue ${opt.code}`,
        "error"
      );
      return;
    }

    if (opt.blockedQty > 0) {
      playBeep("warning");
      showToast(
        isThai
          ? `${opt.code} ถูก BLOCK ${opt.blockedQty.toLocaleString()} แผ่น — จ่ายออกได้สูงสุด ${opt.issuableQty.toLocaleString()} แผ่น`
          : `${opt.code} has ${opt.blockedQty.toLocaleString()} blocked — max issuable ${opt.issuableQty.toLocaleString()}`,
        "warning"
      );
    } else {
      playBeep("success");
    }
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 40);
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!showScanDropdown) {
        setShowScanDropdown(true);
        setActiveDropdownIdx(0);
      } else if (filteredScanOptions.length > 0) {
        setActiveDropdownIdx((prev) =>
          Math.min(prev + 1, Math.min(filteredScanOptions.length, 80) - 1)
        );
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (showScanDropdown && filteredScanOptions.length > 0) {
        setActiveDropdownIdx((prev) => Math.max(prev - 1, 0));
      }
      return;
    }

    if (e.key === "Escape") {
      if (showScanDropdown) {
        e.preventDefault();
        setShowScanDropdown(false);
      }
      return;
    }

    if (e.key !== "Enter") return;
    e.preventDefault();

    if (!normalizedCode) {
      if (showScanDropdown && filteredScanOptions.length > 0) {
        handleSelectDropdownOption(
          filteredScanOptions[activeDropdownIdx] || filteredScanOptions[0]
        );
        return;
      }
      playBeep("warning");
      return;
    }

    // If user typed partial Batch text and dropdown has a highlighted match, select it directly
    if (!resolvedTarget && showScanDropdown && filteredScanOptions.length > 0) {
      handleSelectDropdownOption(
        filteredScanOptions[activeDropdownIdx] || filteredScanOptions[0]
      );
      return;
    }

    setShowScanDropdown(false);

    if (!resolvedTarget) {
      playBeep("error");
      showToast(
        alreadyIssuedRecord
          ? isThai
            ? `รหัส ${normalizedCode} ถูกจ่ายออกตัดสต๊อกหมดแล้ว`
            : `${normalizedCode} has already been fully issued`
          : isThai
          ? `ไม่พบรหัส ${normalizedCode} ในหน้าสต๊อก`
          : `Code ${normalizedCode} not found in stock`,
        "warning"
      );
      return;
    }

    // Auto-fill order & machine from matched staging plan if empty
    if (matchedStagingMatch) {
      if (!orderNoInput.trim()) setOrderNoInput(matchedStagingMatch.order.orderNo);
      if (!machineInput.trim()) setMachineInput(matchedStagingMatch.order.machineId);
    }

    if (resolvedTarget.isFullyBlocked) {
      playBeep("error");
      showToast(
        isThai
          ? `ห้ามจ่ายออก! รายการ ${resolvedTarget.displayCode} ถูก BLOCK ทั้งหมดโดยเด็ดขาด`
          : `BLOCKED! Cannot issue ${resolvedTarget.displayCode}`,
        "error"
      );
      return;
    }

    if (resolvedTarget.blockedQty > 0) {
      playBeep("warning");
      showToast(
        isThai
          ? `${resolvedTarget.displayCode} ถูก BLOCK ${resolvedTarget.blockedQty.toLocaleString()} แผ่น — จ่ายได้สูงสุด ${resolvedTarget.issuableQty.toLocaleString()} แผ่น`
          : `${resolvedTarget.displayCode} has ${resolvedTarget.blockedQty.toLocaleString()} blocked — max issuable ${resolvedTarget.issuableQty.toLocaleString()}`,
        "warning"
      );
    } else {
      playBeep("success");
    }
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 40);
  };

  const handleCameraScan = (scannedText: string) => {
    const cleaned = normalizeScanCode(scannedText);
    if (!cleaned) return;
    setShowCameraScanner(false);
    applyScannedCode(cleaned);
    const scannedBatchRows = batchRowsByBatchMap.get(cleaned) || [];
    const scannedHuRow = bundleByHuMap.get(cleaned) || bundleByBatchMap.get(cleaned);
    const scannedRec = rmStock.find(
      (r) =>
        r.status !== "issued" &&
        (normalizeScanCode(r.batchHu || "") === cleaned ||
          normalizeScanCode(r.batch || "") === cleaned)
    );
    const isFullyBlockedScan =
      (scannedBatchRows.length > 0 &&
        scannedBatchRows.every((r) => {
          const rec = r.recordId ? rmStock.find((s) => s.id === r.recordId) : undefined;
          const totalQ = Number(r.qtyNum) || 0;
          const blk = r.isBlocked || isRmItemBlocked(rec, r.conditionText);
          if (!blk) return false;
          const bQty = Math.min(
            totalQ,
            Math.max(Number(r.blockedQty) || 0, getRmBlockedQty(rec, totalQ, r.conditionText))
          );
          return totalQ - bQty <= 0.0001;
        })) ||
      (Boolean(scannedHuRow) &&
        (() => {
          const totalQ = Number(scannedHuRow?.inboundQty) || 0;
          const blk = Boolean(scannedHuRow?.isBlocked) || isRmItemBlocked(scannedRec);
          if (!blk) return false;
          const bQty = Math.min(
            totalQ,
            Math.max(Number(scannedHuRow?.blockedQty) || 0, getRmBlockedQty(scannedRec, totalQ))
          );
          return totalQ - bQty <= 0.0001;
        })());
    if (isFullyBlockedScan) {
      playBeep("error");
      showToast(
        isThai
          ? `ห้ามจ่ายออก! รายการ ${cleaned} ถูก BLOCK ทั้งหมดโดยเด็ดขาด`
          : `BLOCKED! Cannot issue ${cleaned}`,
        "error"
      );
      return;
    }
    playBeep("success");
  };

  const handleConfirmIssue = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;

    if (!normalizedCode) {
      playBeep("warning");
      showToast(
        isThai ? "กรุณาสแกนหรือพิมพ์รหัส Batch / BAHCH HU" : "Please scan or enter Batch / BAHCH HU",
        "warning"
      );
      scanInputRef.current?.focus();
      return;
    }

    if (!resolvedTarget) {
      playBeep("error");
      showToast(
        alreadyIssuedRecord
          ? isThai
            ? `รหัส ${normalizedCode} ถูกจ่ายออกตัดสต๊อกหมดแล้ว`
            : `${normalizedCode} is already fully issued`
          : isThai
          ? `ไม่พบรหัส ${normalizedCode} ในสต๊อก`
          : `Code ${normalizedCode} not found in stock`,
        "error"
      );
      scanInputRef.current?.focus();
      return;
    }

    if (resolvedTarget.isFullyBlocked) {
      playBeep("error");
      const reasonText = resolvedTarget.blockRemark || resolvedTarget.conditionText || "";
      setLastIssuedBanner({
        type: "error",
        message: isThai
          ? `ห้ามจ่ายออกโดยเด็ดขาด! ${resolvedTarget.displayCode} อยู่ในสถานะ BLOCK ทั้งหมด`
          : `Strictly Blocked: Cannot issue ${resolvedTarget.displayCode}`,
        detail: isThai
          ? `${reasonText ? `หมายเหตุ: ${reasonText} • ` : ""}กรุณาปลด BLOCK ที่หน้า สต๊อก ก่อนทำรายการจ่ายออก`
          : `${reasonText ? `Note: ${reasonText} • ` : ""}Please unblock this item in Stock first.`,
      });
      await showErrorAlert({
        title: isThai ? "ห้ามจ่ายออกสินค้าที่ถูก BLOCK" : "Blocked Item Cannot Be Issued",
        text: isThai
          ? `รายการ ${resolvedTarget.displayCode} (${resolvedTarget.location || "-"}) ถูก BLOCK ทั้งหมด${reasonText ? `\nหมายเหตุ: ${reasonText}` : ""}\nระบบไม่อนุญาตให้จ่ายออกโดยเด็ดขาด กรุณาปลด BLOCK ที่หน้า สต๊อก ก่อน`
          : `Item ${resolvedTarget.displayCode} (${resolvedTarget.location || "-"}) is fully BLOCKED${reasonText ? `\nNote: ${reasonText}` : ""}.\nIssuing blocked stock is strictly prohibited.`,
      });
      scanInputRef.current?.focus();
      return;
    }

    if (parsedIssueQty <= 0) {
      playBeep("warning");
      showToast(
        isThai ? "กรุณาระบุจำนวนจ่ายออก (แผ่น) มากกว่า 0" : "Please enter issue quantity (> 0)",
        "warning"
      );
      qtyInputRef.current?.focus();
      return;
    }

    if (deductionPreview.exceedsStock) {
      playBeep("error");
      showToast(
        resolvedTarget.blockedQty > 0
          ? isThai
            ? `จำนวนจ่ายออก (${parsedIssueQty.toLocaleString()} แผ่น) เกินจำนวนที่พร้อมจ่าย (สต๊อก ${resolvedTarget.availableQty.toLocaleString()} − BLOCK ${resolvedTarget.blockedQty.toLocaleString()} = จ่ายได้สูงสุด ${resolvedTarget.issuableQty.toLocaleString()} แผ่น)`
            : `Issue qty (${parsedIssueQty}) exceeds issuable qty (${resolvedTarget.issuableQty} of ${resolvedTarget.availableQty}, ${resolvedTarget.blockedQty} blocked)`
          : isThai
          ? `จำนวนจ่ายออก (${parsedIssueQty.toLocaleString()} แผ่น) เกินสต๊อกคงเหลือ (${resolvedTarget.availableQty.toLocaleString()} แผ่น)`
          : `Issue qty (${parsedIssueQty}) exceeds available stock (${resolvedTarget.availableQty})`,
        "error"
      );
      qtyInputRef.current?.focus();
      return;
    }

    if (deductionPreview.exceedsPlan && matchedStagingMatch) {
      playBeep("error");
      const planRem = matchedStagingMatch.progress.remainingQty;
      const planTotal = matchedStagingMatch.progress.plannedQty;
      showToast(
        isThai
          ? `ห้ามจ่ายเกินจำนวนในแผนเตรียมเบิก (จ่ายได้สูงสุด ${planRem.toLocaleString()} จากแผน ${planTotal.toLocaleString()} แผ่น — สามารถจ่ายน้อยกว่าได้)`
          : `Cannot exceed planned quantity (max ${planRem.toLocaleString()} of ${planTotal.toLocaleString()} pcs; partial issue is allowed)`,
        "error"
      );
      qtyInputRef.current?.focus();
      return;
    }

    if (!machineInput.trim()) {
      playBeep("warning");
      showToast(
        isThai ? "กรุณาระบุเครื่องจักร (เช่น SL01)" : "Please enter Machine (e.g. SL01)",
        "warning"
      );
      machineInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const { timestamp } = formatNowTimestamp();
      const isBundle = resolvedTarget.kind === "bundle";
      const recordId =
        resolvedTarget.existingRec?.id ||
        resolvedTarget.recordId ||
        sanitizeRmDocId(
          isBundle
            ? `RM-HU-${resolvedTarget.batchHu || resolvedTarget.batch}`
            : `RM-BATCH-${resolvedTarget.batch}`,
          "RM"
        );

      const effectiveOrderNo =
        orderNoInput.trim().toUpperCase() || matchedStagingMatch?.order.orderNo || "";
      const effectiveMachine =
        machineInput.trim().toUpperCase() || matchedStagingMatch?.order.machineId || "";

      const updatedStockRecord: RmStockRecord = {
        id: recordId,
        inboundType: resolvedTarget.existingRec?.inboundType || "internal",
        internalSubMode: isBundle ? "bundle" : "batch",
        sapCategory: resolvedTarget.sapCategory,
        machine: resolvedTarget.machine || "CL03",
        location: resolvedTarget.location || "-",
        previousLocation: resolvedTarget.existingRec?.previousLocation || "",
        storageLocation: resolvedTarget.storageLocation || (isBundle ? "1101" : "2A06"),
        materialNo: resolvedTarget.materialNo || "-",
        description: resolvedTarget.description || "-",
        batch: resolvedTarget.batch,
        batchHu: resolvedTarget.batchHu || "",
        certThickness: resolvedTarget.certThickness || "-",
        width: resolvedTarget.width || "-",
        length: resolvedTarget.length || "-",
        grade: resolvedTarget.grade || "-",
        unrestricted: deductionPreview.remainingWeightKg.toFixed(3),
        weightKg: deductionPreview.remainingWeightKg,
        initialWeightKg:
          resolvedTarget.existingRec?.initialWeightKg &&
          resolvedTarget.existingRec.initialWeightKg > 0
            ? resolvedTarget.existingRec.initialWeightKg
            : resolvedTarget.availableWeightKg,
        inboundQty: deductionPreview.remainingQty,
        manufacturer: resolvedTarget.manufacturer || "",
        salesDocument: resolvedTarget.salesDocument || "",
        salesItem: resolvedTarget.salesItem || "0",
        conditionText: resolvedTarget.conditionText || "",
        status: deductionPreview.isFullIssue ? "issued" : "available",
        orderNo: effectiveOrderNo,
        stagedOrderNo: resolvedTarget.existingRec?.stagedOrderNo || "",
        stagedMachineId: resolvedTarget.existingRec?.stagedMachineId || "",
        stagedAt: resolvedTarget.existingRec?.stagedAt || "",
        issuedOrderNo: effectiveOrderNo,
        issuedMachineId: effectiveMachine,
        issuedAt: timestamp,
        hasSapData: Boolean(resolvedTarget.existingRec?.hasSapData || resolvedTarget.sapMatch),
        isBlocked: Boolean(resolvedTarget.isBlocked && resolvedTarget.blockedQty > 0),
        blockedQty:
          resolvedTarget.isBlocked && resolvedTarget.blockedQty > 0
            ? resolvedTarget.blockedQty
            : 0,
        remark:
          resolvedTarget.isBlocked && resolvedTarget.blockedQty > 0
            ? resolvedTarget.blockRemark || resolvedTarget.existingRec?.remark || remarkInput.trim()
            : remarkInput.trim(),
        scanTimestamp: resolvedTarget.existingRec?.scanTimestamp || timestamp,
        updatedAt: new Date().toISOString(),
      };

      await issueRmStockToCloud({
        record: updatedStockRecord,
        issuedQty: parsedIssueQty,
        issuedWeightKg: deductionPreview.issuedWeightKg,
        orderNo: effectiveOrderNo,
        machineId: effectiveMachine,
        remark: remarkInput.trim(),
        matchedStagingOrder: matchedStagingMatch?.order,
        matchedStagingItemId: matchedStagingMatch?.item.id,
        baseStagingIssuedQty: matchedStagingMatch?.progress.issuedQty,
      });

      playBeep("success");
      const statusSummaryTh = deductionPreview.isFullIssue
        ? "ตัดออกจากหน้าสต๊อกทั้งหมดแล้ว (คงเหลือ 0 แผ่น)"
        : `คงเหลือในสต๊อก ${deductionPreview.remainingQty.toLocaleString()} แผ่น (${deductionPreview.remainingWeightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG)`;
      const statusSummaryEn = deductionPreview.isFullIssue
        ? "Removed from stock completely (0 pcs remaining)"
        : `Remaining in stock: ${deductionPreview.remainingQty.toLocaleString()} pcs (${deductionPreview.remainingWeightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG)`;

      let planSummaryTh = "";
      let planSummaryEn = "";
      if (matchedStagingMatch && matchedStagingMatch.progress.plannedQty > 0) {
        const planned = matchedStagingMatch.progress.plannedQty;
        const nextPlanIssued = Number(
          (matchedStagingMatch.progress.issuedQty + parsedIssueQty).toFixed(2)
        );
        const nextPlanRemaining = Math.max(0, Number((planned - nextPlanIssued).toFixed(2)));
        planSummaryTh =
          nextPlanRemaining > 0.0001
            ? ` • แผน ${matchedStagingMatch.order.orderNo}: จ่ายแล้ว ${nextPlanIssued.toLocaleString()}/${planned.toLocaleString()} แผ่น (คงเหลือรอจ่าย ${nextPlanRemaining.toLocaleString()} แผ่น)`
            : ` • แผน ${matchedStagingMatch.order.orderNo}: จ่ายครบตามแผนแล้ว (${planned.toLocaleString()} แผ่น)`;
        planSummaryEn =
          nextPlanRemaining > 0.0001
            ? ` • Plan ${matchedStagingMatch.order.orderNo}: issued ${nextPlanIssued.toLocaleString()}/${planned.toLocaleString()} pcs (${nextPlanRemaining.toLocaleString()} pcs remaining)`
            : ` • Plan ${matchedStagingMatch.order.orderNo}: completed (${planned.toLocaleString()} pcs)`;
      }

      setLastIssuedBanner({
        type: "success",
        message: isThai
          ? `จ่ายออกสำเร็จ! ${isBundle ? "Bundle HU" : "Batch"}: [${resolvedTarget.displayCode}] จำนวน -${parsedIssueQty.toLocaleString()} แผ่น (-${deductionPreview.issuedWeightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} KG)`
          : `Issued ${isBundle ? "Bundle HU" : "Batch"} [${resolvedTarget.displayCode}]: -${parsedIssueQty} pcs (-${deductionPreview.issuedWeightKg} KG)`,
        detail: isThai
          ? `${statusSummaryTh}${planSummaryTh}`
          : `${statusSummaryEn}${planSummaryEn}`,
      });

      showToast(
        isThai
          ? `ตัดสต๊อก ${resolvedTarget.displayCode} ออก ${parsedIssueQty.toLocaleString()} แผ่น สำเร็จ`
          : `Deducted ${parsedIssueQty} pcs from ${resolvedTarget.displayCode}`,
        "success"
      );

      onLogTransaction?.(
        `RM Issue ${isBundle ? "Bundle" : "Batch"} ${resolvedTarget.displayCode}: -${parsedIssueQty} pcs (-${deductionPreview.issuedWeightKg} KG) | Remaining: ${deductionPreview.remainingQty} pcs${effectiveMachine ? ` -> ${effectiveMachine}` : ""}${effectiveOrderNo ? ` (${effectiveOrderNo})` : ""}`,
        resolvedTarget.displayCode,
        "Completed"
      );

      // Clear scan & quantity for next barcode scan immediately
      setScanInput("");
      setSelectedIssueRecordId("");
      setSelectedStagingItemId("");
      setIssueQtyInput("");
      setOrderNoInput("");
      setMachineInput("");
      setRemarkInput("");
      setTimeout(() => {
        scanInputRef.current?.focus();
      }, 60);
    } catch {
      playBeep("error");
      showToast(
        isThai ? "บันทึกการจ่ายออกไม่สำเร็จ กรุณาลองใหม่" : "Failed to save issue transaction",
        "error"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // ============================================================================
  // Issue History Table Data
  // ============================================================================
  const issueHistory = useMemo(() => {
    return rmTransactions.filter((t) => t.txType === "issue");
  }, [rmTransactions]);

  const filteredIssueHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return issueHistory;
    return issueHistory.filter((tx) =>
      `${tx.batch} ${tx.batchHu || ""} ${tx.materialNo || ""} ${tx.description || ""} ${tx.fromLocation} ${tx.toLocation} ${tx.machineId || ""} ${tx.orderNo || ""} ${tx.grade || ""} ${tx.operator || ""} ${tx.remark || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [issueHistory, historySearch]);

  const historyTotals = useMemo(() => {
    let totalQty = 0;
    let totalWeightKg = 0;
    filteredIssueHistory.forEach((tx) => {
      totalQty += Number(tx.inboundQty) || 0;
      totalWeightKg += Number(tx.weightKg) || 0;
    });
    return {
      count: filteredIssueHistory.length,
      totalQty: Number(totalQty.toFixed(2)),
      totalWeightKg: Number(totalWeightKg.toFixed(3)),
    };
  }, [filteredIssueHistory]);

  const totalHistoryPages = Math.max(
    1,
    Math.ceil(filteredIssueHistory.length / historyPageSize)
  );
  const safeHistoryPage = Math.min(historyPage, totalHistoryPages);
  const pagedHistory = useMemo(() => {
    const start = (safeHistoryPage - 1) * historyPageSize;
    return filteredIssueHistory.slice(start, start + historyPageSize);
  }, [filteredIssueHistory, safeHistoryPage, historyPageSize]);

  const hasMachineInput = Boolean(machineInput.trim());

  const maxAllowedQty = resolvedTarget
    ? deductionPreview.planLimitQty !== null
      ? Math.min(resolvedTarget.issuableQty, deductionPreview.planLimitQty)
      : resolvedTarget.issuableQty
    : 0;

  const canSubmit =
    Boolean(resolvedTarget) &&
    !resolvedTarget?.isFullyBlocked &&
    parsedIssueQty > 0 &&
    !deductionPreview.exceedsStock &&
    !deductionPreview.exceedsPlan &&
    hasMachineInput &&
    !isSubmitting;

  return (
    <div className="space-y-2.5">
      {/* Top-Anchored Camera Barcode Scanner Overlay (Always pinned to top of screen when opened) */}
      {showCameraScanner && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex justify-center items-start pt-2.5 sm:pt-5 px-2.5 sm:px-4 pb-6 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowCameraScanner(false);
            }
          }}
        >
          <div className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-[#0d1b33]/95 border border-[#1e3a5f] text-white shadow-sm">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold">
                <Camera size={13} className="text-[#38bdf8] shrink-0" />
                <span>
                  {isThai
                    ? "สแกน QR Code / บาร์โค้ด Batch / BAHCH HU"
                    : "Scan Batch / BAHCH HU QR / Barcode"}
                </span>
              </span>
              <span className="text-[10px] font-mono text-amber-300/90">
                {isThai ? "จ่ายออก RM" : "RM ISSUE"}
              </span>
            </div>
            <CameraBarcodeScanner
              onScan={handleCameraScan}
              onClose={() => setShowCameraScanner(false)}
              isThai={isThai}
              barcodeOnly={false}
              allowQrAndBarcode={true}
              preserveFullCode={true}
              compactTopLayout={true}
            />
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 1: Scan & Issue Deduction Form
         ===================================================================== */}
      <div className={`${FIORI_PANEL} overflow-visible`}>
        <div className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex items-center justify-between gap-2 rounded-t-[6px]">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <ArrowUpRight size={14} className="text-[#b45309] dark:text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-[12.5px] sm:text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 m-0 leading-tight truncate">
                <span className="sm:hidden">{isThai ? "จ่ายออก RM" : "RM Issue"}</span>
                <span className="hidden sm:inline">
                  {isThai
                    ? "จ่ายออกเหล็กแผ่น RM (สแกนและระบุจำนวนตัดสต๊อก)"
                    : "RM Sheet Issue (Scan & Deduct Stock)"}
                </span>
              </h3>
              <p className="hidden sm:block text-[11px] text-[#556b82] dark:text-slate-400 m-0 mt-0.5">
                {isThai
                  ? "สแกนบาร์โค้ด Batch หรือ BAHCH HU แล้วระบุจำนวนแผ่นที่จ่ายออก ระบบจะตัดยอดและน้ำหนักออกจากหน้าสต๊อกทันที"
                  : "Scan Batch or BAHCH HU barcode, specify issue quantity, and stock will be deducted automatically."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px] text-[#556b82] dark:text-slate-300 font-semibold tabular-nums whitespace-nowrap shrink-0">
            <span className="sm:hidden">
              {`Batch ${batchStockRows.length.toLocaleString()} · Bundle ${bundleStockRows.length.toLocaleString()}`}
            </span>
            <span className="hidden sm:inline">
              {isThai
                ? `สต๊อกพร้อมจ่าย: Batch ${batchStockRows.length.toLocaleString()} • Bundle ${bundleStockRows.length.toLocaleString()}`
                : `Available: Batch ${batchStockRows.length.toLocaleString()} • Bundle ${bundleStockRows.length.toLocaleString()}`}
            </span>
          </div>
        </div>

        <form onSubmit={handleConfirmIssue} className="p-3 space-y-2.5">
          {/* Primary Single-Row Scan & Issue Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[1.5fr_1fr_0.9fr_1fr_auto] gap-2.5 items-end">
            {/* 1. Scan Barcode (Batch / BAHCH HU) with Live Stock Batch Dropdown */}
            <div className="space-y-1" ref={scanComboRef}>
              <label className={FIORI_LABEL}>
                <Barcode size={12} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>
                  {isThai ? "สแกน Batch / BAHCH HU *" : "Scan Batch / BAHCH HU *"}
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <input
                    ref={scanInputRef}
                    type="text"
                    value={scanInput}
                    onClick={() => setShowScanDropdown(true)}
                    onChange={(e) => {
                      setScanInput(e.target.value);
                      setSelectedIssueRecordId("");
                      setSelectedStagingItemId("");
                      setShowScanDropdown(true);
                    }}
                    onKeyDown={handleBarcodeKeyDown}
                    placeholder={
                      isThai
                        ? "ยิงสแกน พิมพ์ หรือคลิกเลือก Batch ที่มีในระบบ..."
                        : "Scan, type, or select Batch / BAHCH HU..."
                    }
                    className={`${FIORI_CONTROL_INPUT} w-full pl-3 ${
                      scanInput ? "pr-14" : "pr-8"
                    } font-mono font-bold uppercase`}
                    autoComplete="off"
                    autoFocus
                  />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                    {scanInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setScanInput("");
                          setSelectedIssueRecordId("");
                          setSelectedStagingItemId("");
                          setIssueQtyInput("");
                          setShowScanDropdown(true);
                          scanInputRef.current?.focus();
                        }}
                        className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={isThai ? "ล้างช่องสแกน" : "Clear"}
                      >
                        <X size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowScanDropdown((prev) => !prev);
                        scanInputRef.current?.focus();
                      }}
                      className="p-1 text-[#556b82] dark:text-slate-400 hover:text-[#087eaf] dark:hover:text-[#38bdf8] cursor-pointer"
                      title={
                        isThai
                          ? "แสดงรายการสต๊อก Batch ในระบบ"
                          : "Show available Batch stock list"
                      }
                    >
                      <ChevronDown
                        size={14}
                        className={`transition-transform duration-150 ${
                          showScanDropdown ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  </div>

                  {/* Searchable Stock Batch Dropdown Menu */}
                  {showScanDropdown && (
                    <div className="absolute left-0 top-[calc(100%+4px)] z-40 w-[min(600px,calc(100vw-32px))] rounded-[6px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] shadow-[0_8px_24px_rgba(15,23,42,0.18)] overflow-hidden">
                      <div className="px-3 py-1.5 bg-[#f5f7f9] dark:bg-[#081326] border-b border-[#e5eaee] dark:border-[#1e3a5f] flex items-center justify-between gap-2 text-[11px] font-semibold text-[#556b82] dark:text-slate-300">
                        <span>
                          {isThai
                            ? `ตัวเลือกสต๊อก Batch ในระบบ (${filteredScanOptions.length.toLocaleString()} รายการ)`
                            : `Available Stock Batches (${filteredScanOptions.length.toLocaleString()})`}
                        </span>
                        <span className="text-[10px] font-normal text-[#6a6d70] dark:text-slate-400">
                          {isThai ? "คลิกเลือก หรือกด ↑↓ + Enter" : "Click or ↑↓ + Enter"}
                        </span>
                      </div>

                      {filteredScanOptions.length === 0 ? (
                        <div className="px-3 py-4 text-center text-[12px] text-[#556b82] dark:text-slate-400">
                          {isThai
                            ? `ไม่พบ Batch ที่ตรงกับ "${scanInput}" ในสต๊อก`
                            : `No matching Batch found for "${scanInput}"`}
                        </div>
                      ) : (
                        <div className="max-h-[290px] overflow-y-auto">
                          <table className="w-full text-[11px] border-collapse">
                            <thead className="sticky top-0 z-10 bg-[#f8fafc] dark:bg-[#0b1528] text-[#556b82] dark:text-slate-300 border-b border-[#e5eaee] dark:border-[#1e3a5f]">
                              <tr>
                                <th className="text-left px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                  Batch
                                </th>
                                <th className="text-left px-2 py-1.5 font-semibold whitespace-nowrap">
                                  {isThai ? "สถานะ / Location" : "Status / Loc"}
                                </th>
                                <th className="text-left px-2 py-1.5 font-semibold whitespace-nowrap">
                                  {isThai ? "ขนาด / Grade" : "Spec / Grade"}
                                </th>
                                <th className="text-right px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                  {isThai ? "คงเหลือ (แผ่น)" : "Qty"}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#eef2f5] dark:divide-[#1e3a5f]">
                              {filteredScanOptions.slice(0, 80).map((opt, idx) => {
                                const isActive = idx === activeDropdownIdx;
                                const statusLabel =
                                  opt.compareStatus === "matched"
                                    ? isThai
                                      ? "สแกนแล้ว"
                                      : "Scanned"
                                    : opt.compareStatus === "unscanned"
                                    ? isThai
                                      ? "รอสแกน"
                                      : "Pending"
                                    : isThai
                                    ? "ไม่มีใน SAP"
                                    : "No SAP";
                                return (
                                  <tr
                                    key={opt.id}
                                    onMouseEnter={() => setActiveDropdownIdx(idx)}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      handleSelectDropdownOption(opt);
                                    }}
                                    className={`cursor-pointer transition-colors ${
                                      opt.isBlocked
                                        ? "bg-[#fff7ed] dark:bg-orange-950/35 hover:bg-[#ffedd5] dark:hover:bg-orange-950/55"
                                        : isActive
                                        ? "bg-[#edf7fb] dark:bg-[#152b4f]"
                                        : "hover:bg-[#f5f9fc] dark:hover:bg-[#132544]"
                                    }`}
                                  >
                                    <td className="px-2.5 py-1.5 whitespace-nowrap">
                                      <div className="flex items-center gap-1.5">
                                        <span
                                          className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold ${
                                            opt.kind === "bundle"
                                              ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
                                              : "bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300"
                                          }`}
                                        >
                                          {opt.category}
                                        </span>
                                        <span className="font-mono font-bold text-[#1d2d3e] dark:text-white text-[12px]">
                                          {opt.code}
                                        </span>
                                        {opt.isBlocked && (
                                          <span className="px-1.5 py-0.5 rounded-[3px] bg-[#f97316] text-white text-[9.5px] font-bold leading-none tabular-nums">
                                            {opt.isFullyBlocked
                                              ? "BLOCK"
                                              : `BLOCK ${opt.blockedQty.toLocaleString()}/${opt.qty.toLocaleString()}`}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="px-2 py-1.5 whitespace-nowrap">
                                      <div className="flex items-center gap-1.5">
                                        <span
                                          className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-semibold ${
                                            opt.isBlocked
                                              ? "bg-[#ffedd5] text-[#c2410c] dark:bg-orange-950/70 dark:text-orange-300"
                                              : opt.compareStatus === "matched"
                                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                              : opt.compareStatus === "unscanned"
                                              ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                          }`}
                                        >
                                          {opt.isFullyBlocked
                                            ? isThai
                                              ? "ห้ามจ่าย"
                                              : "Blocked"
                                            : opt.blockedQty > 0
                                            ? isThai
                                              ? `จ่ายได้ ${opt.issuableQty.toLocaleString()}`
                                              : `Avail ${opt.issuableQty.toLocaleString()}`
                                            : statusLabel}
                                        </span>
                                        <span className="font-mono font-semibold text-[#075985] dark:text-[#38bdf8]">
                                          {opt.location}
                                        </span>
                                      </div>
                                    </td>
                                    <td
                                      className="px-2 py-1.5 text-[#556b82] dark:text-slate-300 whitespace-nowrap"
                                      title={opt.description}
                                    >
                                      <span className="font-mono">{opt.dimensions}</span>
                                      {opt.grade && opt.grade !== "-" && (
                                        <span className="ml-1.5 font-semibold text-[#1d2d3e] dark:text-slate-200">
                                          {opt.grade}
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-1.5 text-right font-mono font-bold text-[#1d2d3e] dark:text-white whitespace-nowrap tabular-nums">
                                      {opt.blockedQty > 0 ? (
                                        <span>
                                          <span className={opt.isFullyBlocked ? "text-[#c2410c] dark:text-orange-400" : "text-emerald-700 dark:text-emerald-400"}>
                                            {opt.issuableQty.toLocaleString()}
                                          </span>
                                          <span className="text-[10px] font-normal text-slate-400">
                                            /{opt.qty.toLocaleString()}
                                          </span>
                                        </span>
                                      ) : (
                                        opt.qty.toLocaleString()
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {filteredScanOptions.length > 80 && (
                            <div className="px-3 py-1.5 text-center text-[10px] text-[#556b82] dark:text-slate-400 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f8fafc] dark:bg-[#0b1528]">
                              {isThai
                                ? `แสดง 80 จาก ${filteredScanOptions.length.toLocaleString()} รายการ — พิมพ์รหัส Batch เพิ่มเติมเพื่อกรอง`
                                : `Showing 80 of ${filteredScanOptions.length.toLocaleString()} — type to narrow results`}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCameraScanner((prev) => !prev)}
                  className={`${FIORI_BTN_SECONDARY} !px-2`}
                  title={isThai ? "สแกนด้วยกล้อง" : "Camera Scanner"}
                >
                  <Camera size={13} />
                </button>
              </div>
            </div>

            {/* 2. Issue Quantity (Sheets) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <label className={FIORI_LABEL}>
                  <Layers size={12} className="text-[#b45309] dark:text-amber-400" />
                  <span>{isThai ? "จำนวนจ่ายออก (แผ่น) *" : "Issue Qty (Sheets) *"}</span>
                </label>
                {resolvedTarget && !resolvedTarget.isFullyBlocked && maxAllowedQty > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIssueQtyInput(String(maxAllowedQty));
                      qtyInputRef.current?.focus();
                    }}
                    className="text-[10.5px] font-bold text-[#087eaf] dark:text-[#38bdf8] hover:underline cursor-pointer"
                  >
                    {deductionPreview.planLimitQty !== null
                      ? isThai
                        ? `สูงสุดตามแผน (${maxAllowedQty.toLocaleString()})`
                        : `Max Plan (${maxAllowedQty.toLocaleString()})`
                      : resolvedTarget.blockedQty > 0
                      ? isThai
                        ? `พร้อมจ่าย (${maxAllowedQty.toLocaleString()})`
                        : `Issuable (${maxAllowedQty.toLocaleString()})`
                      : isThai
                      ? `ทั้งหมด (${maxAllowedQty.toLocaleString()})`
                      : `All (${maxAllowedQty.toLocaleString()})`}
                  </button>
                )}
              </div>
              <input
                ref={qtyInputRef}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                disabled={Boolean(resolvedTarget?.isFullyBlocked)}
                max={resolvedTarget ? maxAllowedQty : undefined}
                value={issueQtyInput}
                onChange={(e) => setIssueQtyInput(e.target.value)}
                placeholder={
                  resolvedTarget?.isFullyBlocked
                    ? isThai
                      ? "ห้ามจ่าย — สินค้าถูก BLOCK ทั้งหมด"
                      : "BLOCKED — Cannot issue"
                    : resolvedTarget
                    ? isThai
                      ? `สูงสุด ${maxAllowedQty.toLocaleString()} แผ่น`
                      : `Max ${maxAllowedQty.toLocaleString()}`
                    : isThai
                    ? "ระบุจำนวนแผ่น..."
                    : "Enter qty..."
                }
                className={`${FIORI_CONTROL_INPUT} w-full px-2.5 font-mono font-bold text-right disabled:bg-orange-50 dark:disabled:bg-orange-950/30 disabled:cursor-not-allowed disabled:opacity-75 ${
                  resolvedTarget?.isFullyBlocked || deductionPreview.exceedsStock || deductionPreview.exceedsPlan
                    ? "!border-rose-500 !text-rose-600 dark:!text-rose-400"
                    : ""
                }`}
              />
            </div>

            {/* 3. Auto-Calculated Weight to Deduct (KG) */}
            <div className="space-y-1">
              <label className={FIORI_LABEL}>
                <Package size={12} className="text-[#556b82] dark:text-slate-400" />
                <span>{isThai ? "น้ำหนักตัดออก (KG)" : "Deduct Weight (KG)"}</span>
              </label>
              <div className="h-[30px] px-2.5 rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f5f6f7] dark:bg-[#0a162b] flex items-center justify-end font-mono text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {deductionPreview.issuedWeightKg > 0
                  ? `-${deductionPreview.issuedWeightKg.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 3,
                    })}`
                  : "0.00"}
              </div>
            </div>

            {/* 4. Machine (Required) */}
            <div className="space-y-1">
              <label className={FIORI_LABEL}>
                <Cpu size={12} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>{isThai ? "เครื่องจักร *" : "Machine *"}</span>
              </label>
              <input
                ref={machineInputRef}
                type="text"
                required
                value={machineInput}
                onChange={(e) => setMachineInput(e.target.value)}
                placeholder={isThai ? "ระบุเครื่องจักร * (เช่น SL01)" : "Enter Machine * (e.g. SL01)"}
                className={`${FIORI_CONTROL_INPUT} w-full px-2.5 font-mono uppercase ${
                  resolvedTarget && parsedIssueQty > 0 && !hasMachineInput
                    ? "!border-amber-500 dark:!border-amber-400"
                    : ""
                }`}
              />
            </div>

            {/* 5. Confirm Button */}
            <button
              type="submit"
              disabled={!canSubmit}
              className={`${FIORI_BTN_CRITICAL} px-3.5`}
            >
              <ArrowUpRight size={13} />
              <span>
                {isSubmitting
                  ? isThai
                    ? "กำลังตัดสต๊อก..."
                    : "Issuing..."
                  : isThai
                  ? "ยืนยันจ่ายออก"
                  : "Confirm Issue"}
              </span>
            </button>
          </div>

          {/* Live Stock Lookup & 3-Card Deduction Preview */}
          {normalizedCode && (
            <div className="pt-1">
              {resolvedTarget ? (
                <div className="rounded-[6px] border border-[#cbd5e1] dark:border-[#1e3a5f] bg-[#f8fafc] dark:bg-[#0a162b] p-3.5 space-y-3">
                  {/* Matched Item Header Info */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#e2e8f0] dark:border-[#1e3a5f]">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span
                        className={`px-2 py-0.5 rounded-[4px] font-bold text-[11px] ${
                          resolvedTarget.kind === "bundle"
                            ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
                            : "bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300"
                        }`}
                      >
                        {resolvedTarget.kind === "bundle"
                          ? "Bundle (BAHCH HU)"
                          : `Batch (${resolvedTarget.sapCategory})`}
                      </span>
                      <span className="font-mono font-bold text-[#1d2d3e] dark:text-slate-100 text-[13px]">
                        {resolvedTarget.displayCode}
                      </span>
                      {resolvedTarget.isBlocked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#f97316] text-white font-bold text-[10.5px] leading-none tabular-nums">
                          <AlertTriangle size={11} />
                          {resolvedTarget.isFullyBlocked
                            ? isThai
                              ? "BLOCK — ห้ามจ่ายออก"
                              : "BLOCK — DO NOT ISSUE"
                            : isThai
                            ? `BLOCK ${resolvedTarget.blockedQty.toLocaleString()}/${resolvedTarget.availableQty.toLocaleString()} — จ่ายได้ ${resolvedTarget.issuableQty.toLocaleString()}`
                            : `BLOCK ${resolvedTarget.blockedQty.toLocaleString()}/${resolvedTarget.availableQty.toLocaleString()} — AVAIL ${resolvedTarget.issuableQty.toLocaleString()}`}
                        </span>
                      )}
                      {resolvedTarget.kind === "bundle" &&
                        resolvedTarget.batch &&
                        resolvedTarget.batch !== resolvedTarget.displayCode && (
                          <span className="text-[#556b82] dark:text-slate-400 font-mono">
                            Batch: {resolvedTarget.batch}
                          </span>
                        )}
                      <span className="inline-flex items-center gap-1 text-[#075985] dark:text-[#38bdf8] font-semibold">
                        <MapPin size={12} />
                        {resolvedTarget.location || "-"}
                      </span>
                      <span className="text-[#556b82] dark:text-slate-300">
                        {resolvedTarget.certThickness} × {resolvedTarget.width} ×{" "}
                        {resolvedTarget.length}
                      </span>
                      {resolvedTarget.grade && resolvedTarget.grade !== "-" && (
                        <span className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                          Grade: {resolvedTarget.grade}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-[#556b82] dark:text-slate-400 truncate max-w-[420px]">
                      {resolvedTarget.description}
                    </div>
                  </div>

                  {/* Hard BLOCK Prohibition Banner (Full) or Partial BLOCK Warning Banner */}
                  {resolvedTarget.isFullyBlocked ? (
                    <div className="flex flex-wrap items-start gap-2 px-3 py-2.5 rounded-[4px] bg-[#fef2f2] dark:bg-rose-950/60 border border-[#f87171] dark:border-rose-700 text-[#b91c1c] dark:text-rose-200 text-[12px]">
                      <AlertTriangle size={15} className="shrink-0 mt-0.5 text-[#ea580c]" />
                      <div className="min-w-0">
                        <div className="font-bold">
                          {isThai
                            ? `ห้ามจ่ายเหล็กแผ่นที่ถูก BLOCK (${resolvedTarget.displayCode}) โดยเด็ดขาด`
                            : `Strictly Prohibited: Cannot issue BLOCKED item (${resolvedTarget.displayCode})`}
                        </div>
                        <div className="text-[11px] mt-0.5 text-[#991b1b] dark:text-rose-300">
                          {resolvedTarget.blockRemark && (
                            <span className="font-semibold mr-2">
                              {isThai ? "หมายเหตุ Block:" : "Block note:"} {resolvedTarget.blockRemark}
                            </span>
                          )}
                          <span>
                            {isThai
                              ? "กรุณาปลด BLOCK ที่หน้า สต๊อก ก่อนจึงจะสามารถทำรายการจ่ายออกได้"
                              : "Please unblock this item under Stock before issuing."}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : resolvedTarget.blockedQty > 0 ? (
                    <div className="flex flex-wrap items-start gap-2 px-3 py-2 rounded-[4px] bg-[#fff7ed] dark:bg-orange-950/50 border border-[#fb923c] dark:border-orange-700 text-[#c2410c] dark:text-orange-200 text-[12px]">
                      <AlertTriangle size={15} className="shrink-0 mt-0.5 text-[#ea580c]" />
                      <div className="min-w-0">
                        <div className="font-bold tabular-nums">
                          {isThai
                            ? `มีสินค้าถูก BLOCK ${resolvedTarget.blockedQty.toLocaleString()} แผ่น (จาก ${resolvedTarget.availableQty.toLocaleString()} แผ่น) — สามารถจ่ายออกได้สูงสุด ${resolvedTarget.issuableQty.toLocaleString()} แผ่น`
                            : `${resolvedTarget.blockedQty.toLocaleString()} of ${resolvedTarget.availableQty.toLocaleString()} pcs are BLOCKED — max issuable ${resolvedTarget.issuableQty.toLocaleString()} pcs`}
                        </div>
                        {resolvedTarget.blockRemark && (
                          <div className="text-[11px] mt-0.5 text-[#9a3412] dark:text-orange-300">
                            {isThai ? "หมายเหตุ Block:" : "Block note:"} {resolvedTarget.blockRemark}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Multi-location Batch selector (when Batch is split across multiple stacks) */}
                  {resolvedTarget.kind === "batch" && matchingBatchRows.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-[4px] bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-[12px]">
                      <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                        <MapPin size={13} />
                        {isThai
                          ? `Batch นี้วางแยก ${matchingBatchRows.length} กอง กรุณาเลือกกองที่จะตัดสต๊อก:`
                          : `Batch is stored across ${matchingBatchRows.length} locations — select stack to issue:`}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {matchingBatchRows.map((row) => {
                          const rowIdentifier = row.recordId || row.key;
                          const activeIdentifier =
                            selectedIssueRecordId ||
                            matchingBatchRows[0]?.recordId ||
                            matchingBatchRows[0]?.key;
                          const isSelected = rowIdentifier === activeIdentifier;
                          const linkedRec = row.recordId
                            ? rmStock.find((s) => s.id === row.recordId)
                            : undefined;
                          const isRowBlocked = Boolean(
                            row.isBlocked || isRmItemBlocked(linkedRec, row.conditionText)
                          );
                          const rowTotalQ = Number(row.qtyNum) || 0;
                          const rowBlkQ = isRowBlocked
                            ? Math.min(
                                rowTotalQ,
                                Math.max(
                                  Number(row.blockedQty) || 0,
                                  getRmBlockedQty(linkedRec, rowTotalQ, row.conditionText)
                                )
                              )
                            : 0;
                          const isRowFullyBlocked = isRowBlocked && rowTotalQ - rowBlkQ <= 0.0001;
                          return (
                            <button
                              key={row.key}
                              type="button"
                              onClick={() => {
                                setSelectedIssueRecordId(rowIdentifier);
                                if (isRowFullyBlocked) {
                                  playBeep("error");
                                } else {
                                  qtyInputRef.current?.focus();
                                }
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] font-mono text-[11px] font-bold border transition-colors cursor-pointer ${
                                isRowBlocked
                                  ? isSelected
                                    ? "border-[#ea580c] bg-[#f97316] text-white"
                                    : "border-[#fb923c] bg-[#fff7ed] dark:bg-orange-950/50 text-[#c2410c] dark:text-orange-300"
                                  : isSelected
                                  ? "border-[#087eaf] bg-[#087eaf] text-white"
                                  : "border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-[#1d2d3e] dark:text-slate-200 hover:border-[#087eaf]"
                              }`}
                            >
                              <span>
                                {row.scannedLocation || "-"} ({row.qtyNum.toLocaleString()}{" "}
                                {isThai ? "แผ่น" : "pcs"})
                              </span>
                              {isRowBlocked && (
                                <span className="px-1 py-0.5 rounded-[2px] bg-[#c2410c] text-white text-[9px] leading-none tabular-nums">
                                  {isRowFullyBlocked
                                    ? "BLOCK"
                                    : `BLOCK ${rowBlkQ.toLocaleString()}/${rowTotalQ.toLocaleString()}`}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Matched Production Plan Banner (if exists in Step 1) */}
                  {matchedStagingMatch && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[4px] bg-[#edf7fb] dark:bg-[#0d223d] border border-[#b9d9eb] dark:border-[#1e4976] text-[12px]">
                      <div className="flex flex-wrap items-center gap-2 text-[#075985] dark:text-[#7dd3fc]">
                        <ClipboardList size={14} />
                        <span className="font-bold">
                          {isThai ? "ตรงกับแผนเตรียมเบิก:" : "Matched Production Plan:"}
                        </span>
                        <span className="font-mono font-bold">
                          Order {matchedStagingMatch.order.orderNo}
                        </span>
                        <span>•</span>
                        <span className="font-mono font-bold">
                          {matchedStagingMatch.order.machineId || "-"}
                        </span>
                        {matchedStagingMatch.progress.plannedQty > 0 ? (
                          <>
                            <span>•</span>
                            <span>
                              {isThai
                                ? `ตามแผน: ${matchedStagingMatch.progress.plannedQty.toLocaleString()} แผ่น`
                                : `Planned: ${matchedStagingMatch.progress.plannedQty.toLocaleString()} pcs`}
                            </span>
                            {matchedStagingMatch.progress.issuedQty > 0 && (
                              <>
                                <span>•</span>
                                <span className="font-semibold text-amber-700 dark:text-amber-300">
                                  {isThai
                                    ? `จ่ายแล้ว: ${matchedStagingMatch.progress.issuedQty.toLocaleString()} แผ่น`
                                    : `Issued: ${matchedStagingMatch.progress.issuedQty.toLocaleString()} pcs`}
                                </span>
                              </>
                            )}
                            <span>•</span>
                            <span className="font-bold text-[#0c4a6e] dark:text-white">
                              {isThai
                                ? `คงเหลือรอจ่าย: ${matchedStagingMatch.progress.remainingQty.toLocaleString()} แผ่น`
                                : `Remaining: ${matchedStagingMatch.progress.remainingQty.toLocaleString()} pcs`}
                            </span>
                          </>
                        ) : null}
                        {matchedStagingMatch.item.customerFor && (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[260px]">
                              {matchedStagingMatch.item.customerFor}
                            </span>
                          </>
                        )}
                      </div>
                      {!resolvedTarget.isFullyBlocked && matchedStagingMatch.progress.remainingQty > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const targetQty = Math.min(
                              matchedStagingMatch.progress.remainingQty,
                              resolvedTarget.issuableQty
                            );
                            setIssueQtyInput(String(targetQty));
                            setOrderNoInput(matchedStagingMatch.order.orderNo);
                            setMachineInput(matchedStagingMatch.order.machineId);
                            setSelectedStagingItemId(matchedStagingMatch.item.id);
                            qtyInputRef.current?.focus();
                          }}
                          className={FIORI_BTN_COMPACT_SECONDARY}
                        >
                          {isThai
                            ? `${
                                matchedStagingMatch.progress.issuedQty > 0
                                  ? "ใช้ยอดคงเหลือตามแผน"
                                  : "ใช้ยอดตามแผน"
                              } (${Math.min(
                                matchedStagingMatch.progress.remainingQty,
                                resolvedTarget.issuableQty
                              ).toLocaleString()} แผ่น)`
                            : `Use ${
                                matchedStagingMatch.progress.issuedQty > 0
                                  ? "Remaining Plan"
                                  : "Planned"
                              } Qty (${Math.min(
                                matchedStagingMatch.progress.remainingQty,
                                resolvedTarget.issuableQty
                              ).toLocaleString()})`}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Unified Compact 3-Column Stock Deduction Strip */}
                  <div className="rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#e5eaee] dark:divide-[#1e3a5f] overflow-hidden">
                    {/* Cell 1: Current Stock */}
                    <div className="px-3.5 py-2">
                      <div className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
                        {isThai ? "สต๊อกคงเหลือเดิม" : "Current Stock"}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-[15px] font-bold font-mono text-[#1d2d3e] dark:text-slate-100 leading-tight">
                          {resolvedTarget.availableQty.toLocaleString()} {isThai ? "แผ่น" : "pcs"}
                        </span>
                        <span className="text-[11px] font-mono text-[#556b82] dark:text-slate-300">
                          {resolvedTarget.availableWeightKg.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 3,
                          })}{" "}
                          KG
                        </span>
                      </div>
                    </div>

                    {/* Cell 2: Deducting Now */}
                    <div className="px-3.5 py-2 bg-amber-50/50 dark:bg-amber-950/20">
                      <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        {isThai ? "- จ่ายออกครั้งนี้" : "- Issuing Now"}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-[15px] font-bold font-mono text-amber-800 dark:text-amber-300 leading-tight">
                          {parsedIssueQty > 0 &&
                          !deductionPreview.exceedsStock &&
                          !deductionPreview.exceedsPlan
                            ? `-${parsedIssueQty.toLocaleString()}`
                            : "0"}{" "}
                          {isThai ? "แผ่น" : "pcs"}
                        </span>
                        <span className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                          {deductionPreview.issuedWeightKg > 0
                            ? `-${deductionPreview.issuedWeightKg.toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 3,
                              })}`
                            : "0.00"}{" "}
                          KG
                        </span>
                      </div>
                    </div>

                    {/* Cell 3: Remaining After Issue */}
                    <div
                      className={`px-3.5 py-2 ${
                        deductionPreview.exceedsStock || deductionPreview.exceedsPlan
                          ? "bg-rose-50/70 dark:bg-rose-950/30"
                          : deductionPreview.isFullIssue
                          ? "bg-emerald-50/70 dark:bg-emerald-950/25"
                          : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
                          {isThai ? "คงเหลือหลังตัดสต๊อก" : "Remaining After Issue"}
                        </span>
                        {deductionPreview.isFullIssue &&
                          !deductionPreview.exceedsStock &&
                          !deductionPreview.exceedsPlan && (
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              {isThai ? "ตัดออกจากหน้าสต๊อกหมด" : "Fully Cleared"}
                            </span>
                          )}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-2 tabular-nums">
                        <span
                          className={`text-[15px] font-bold font-mono leading-tight ${
                            deductionPreview.exceedsStock || deductionPreview.exceedsPlan
                              ? "text-rose-600 dark:text-rose-400"
                              : deductionPreview.isFullIssue
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-[#075985] dark:text-[#38bdf8]"
                          }`}
                        >
                          {deductionPreview.exceedsStock
                            ? isThai
                              ? "เกินสต๊อก"
                              : "Exceeds Stock"
                            : deductionPreview.exceedsPlan
                            ? isThai
                              ? "เกินแผนจ่าย"
                              : "Exceeds Plan"
                            : `${deductionPreview.remainingQty.toLocaleString()} ${
                                isThai ? "แผ่น" : "pcs"
                              }`}
                        </span>
                        {!deductionPreview.exceedsStock && !deductionPreview.exceedsPlan && (
                          <span className="text-[11px] font-mono text-[#556b82] dark:text-slate-300">
                            {deductionPreview.remainingWeightKg.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 3,
                            })}{" "}
                            KG
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Over-stock Error */}
                  {deductionPreview.exceedsStock && (
                    <div className="flex items-center gap-2 text-[11.5px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-[4px] px-3 py-1.5">
                      <AlertTriangle size={13} className="shrink-0" />
                      <span>
                        {resolvedTarget.blockedQty > 0
                          ? isThai
                            ? `จำนวนจ่ายออก (${parsedIssueQty.toLocaleString()} แผ่น) เกินจำนวนที่พร้อมจ่าย (สต๊อก ${resolvedTarget.availableQty.toLocaleString()} − BLOCK ${resolvedTarget.blockedQty.toLocaleString()} = จ่ายได้สูงสุด ${resolvedTarget.issuableQty.toLocaleString()} แผ่น)`
                            : `Issue quantity (${parsedIssueQty.toLocaleString()}) exceeds issuable stock (${resolvedTarget.issuableQty.toLocaleString()} of ${resolvedTarget.availableQty.toLocaleString()}, ${resolvedTarget.blockedQty.toLocaleString()} blocked).`
                          : isThai
                          ? `จำนวนจ่ายออก (${parsedIssueQty.toLocaleString()} แผ่น) เกินยอดคงเหลือในสต๊อก (สูงสุด ${resolvedTarget.availableQty.toLocaleString()} แผ่น)`
                          : `Issue quantity (${parsedIssueQty.toLocaleString()}) exceeds available stock (max ${resolvedTarget.availableQty.toLocaleString()}).`}
                      </span>
                    </div>
                  )}

                  {/* Over-plan Error */}
                  {deductionPreview.exceedsPlan && matchedStagingMatch && (
                    <div className="flex items-center gap-2 text-[11.5px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-[4px] px-3 py-1.5">
                      <AlertTriangle size={13} className="shrink-0" />
                      <span>
                        {matchedStagingMatch.progress.issuedQty > 0
                          ? isThai
                            ? `ห้ามจ่ายเกินจำนวนในแผนเตรียมเบิก: ตามแผน ${matchedStagingMatch.progress.plannedQty.toLocaleString()} แผ่น (จ่ายแล้ว ${matchedStagingMatch.progress.issuedQty.toLocaleString()} แผ่น • จ่ายได้สูงสุดอีก ${matchedStagingMatch.progress.remainingQty.toLocaleString()} แผ่น สามารถจ่ายน้อยกว่าได้)`
                            : `Cannot exceed planned quantity: planned ${matchedStagingMatch.progress.plannedQty.toLocaleString()} pcs (${matchedStagingMatch.progress.issuedQty.toLocaleString()} already issued • max remaining ${matchedStagingMatch.progress.remainingQty.toLocaleString()} pcs; partial issue allowed).`
                          : isThai
                          ? `ห้ามจ่ายเกินจำนวนที่ระบุในแผนเตรียมเบิก (${parsedIssueQty.toLocaleString()} / สูงสุด ${matchedStagingMatch.progress.plannedQty.toLocaleString()} แผ่น — สามารถจ่ายน้อยกว่าได้)`
                          : `Issue quantity (${parsedIssueQty.toLocaleString()}) exceeds planned quantity (max ${matchedStagingMatch.progress.plannedQty.toLocaleString()} pcs; partial issue allowed).`}
                      </span>
                    </div>
                  )}

                  {/* Optional Remark Input */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400 whitespace-nowrap">
                      {isThai ? "หมายเหตุ (ถ้ามี):" : "Remark (optional):"}
                    </span>
                    <input
                      type="text"
                      value={remarkInput}
                      onChange={(e) => setRemarkInput(e.target.value)}
                      placeholder={
                        isThai ? "ระบุหมายเหตุการจ่ายออก..." : "Add issue remark..."
                      }
                      className="flex-1 h-[28px] px-2.5 rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] text-[11.5px] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] focus:outline-none"
                    />
                  </div>
                </div>
              ) : alreadyIssuedRecord ? (
                <div className="flex items-center gap-2.5 rounded-[6px] border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5 text-[12px] text-amber-800 dark:text-amber-300">
                  <AlertTriangle size={16} className="shrink-0" />
                  <div>
                    <span className="font-bold">
                      {isThai
                        ? `รหัส [${normalizedCode}] ถูกจ่ายออกตัดสต๊อกหมดแล้ว`
                        : `Code [${normalizedCode}] has already been fully issued`}
                    </span>
                    {alreadyIssuedRecord.issuedAt && (
                      <span className="ml-2 opacity-80">
                        ({isThai ? "จ่ายออกล่าสุด:" : "Last issued:"}{" "}
                        {alreadyIssuedRecord.issuedAt})
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-[6px] border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-[12px] text-rose-700 dark:text-rose-300">
                  <AlertTriangle size={16} className="shrink-0" />
                  <span>
                    {isThai
                      ? `ไม่พบรหัส [${normalizedCode}] ในหน้าสต๊อก Batch หรือ Bundle กรุณาตรวจสอบรหัสบาร์โค้ดอีกครั้ง`
                      : `Code [${normalizedCode}] was not found in Batch or Bundle stock.`}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Last Issued Feedback Banner */}
          {lastIssuedBanner && (
            <div
              className={`flex items-start justify-between gap-2 rounded-[6px] border px-3.5 py-2.5 text-[12px] ${
                lastIssuedBanner.type === "success"
                  ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200"
                  : "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200"
              }`}
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">{lastIssuedBanner.message}</div>
                  {lastIssuedBanner.detail && (
                    <div className="text-[11px] opacity-90 mt-0.5">
                      {lastIssuedBanner.detail}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLastIssuedBanner(null)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </form>
      </div>

      {/* =====================================================================
          SECTION 2: Quick-Pick Pending Production Plan Items (From Step 1)
         ===================================================================== */}
      {pendingPlanRows.length > 0 && (
        <div className={`${FIORI_PANEL} overflow-hidden`}>
          <div className="px-3.5 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ClipboardList size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isThai
                  ? `รายการรอจ่ายออกตามแผนเตรียมเบิก (${pendingPlanRows.length} รายการ)`
                  : `Pending Production Plan Items (${pendingPlanRows.length})`}
              </span>
            </div>
            <div className="relative w-full sm:w-[240px]">
              <Search
                size={12}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={planSearch}
                onChange={(e) => setPlanSearch(e.target.value)}
                placeholder={
                  isThai ? "ค้นหา Order / Machine / Material / Batch..." : "Search plan..."
                }
                className={FIORI_SEARCH_INPUT}
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
            <table className="rm-stock-table w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="rm-col-left">Order</th>
                  <th className="rm-col-center">Machine</th>
                  <th className="rm-col-left">Raw Material</th>
                  <th className="rm-col-left">Batch no.</th>
                  <th className="rm-col-right">{isThai ? "หนา" : "Thick"}</th>
                  <th className="rm-col-right">{isThai ? "กว้าง" : "Width"}</th>
                  <th className="rm-col-right">{isThai ? "ยาว" : "Length"}</th>
                  <th className="rm-col-right">{isThai ? "จำนวน" : "Qty"}</th>
                  <th className="rm-col-right">{isThai ? "น้ำหนัก" : "Weight"}</th>
                  <th className="rm-col-left">Location</th>
                  <th className="rm-col-right">{isThai ? "คงเหลือในสต๊อก" : "In Stock"}</th>
                  <th className="rm-col-center">{isThai ? "เลือก" : "Action"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f5] dark:divide-[#1e3a5f]">
                {filteredPendingPlanRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={12}
                      className="rm-col-center py-5 text-[#556b82] dark:text-slate-400"
                    >
                      {isThai ? "ไม่พบรายการที่ค้นหา" : "No matching plan items"}
                    </td>
                  </tr>
                ) : (
                  filteredPendingPlanRows
                    .slice(0, 30)
                    .map(
                      ({
                        order,
                        item,
                        progress,
                        stockAvailableQty,
                        isAllStockBlocked,
                        blockedStockCount,
                        stockLocation,
                        salesOrder,
                        rawMaterial,
                        thickness,
                        width,
                        length,
                        planWeightKg,
                        remainingWeightKg,
                        pickCode,
                      }) => {
                        const plannedQty = progress.plannedQty;
                        const remainingPlanQty = progress.remainingQty;
                        const issuedPlanQty = progress.issuedQty;
                        const canPick = stockAvailableQty > 0 && Boolean(pickCode) && !isAllStockBlocked;
                        return (
                          <tr
                            key={`${order.id}-${item.id}`}
                            className={`transition-colors ${
                              isAllStockBlocked
                                ? "bg-[#fff7ed]/80 dark:bg-orange-950/25 hover:bg-[#ffedd5]/80 dark:hover:bg-orange-950/40"
                                : "hover:bg-[#f8fbfd] dark:hover:bg-[#152542]"
                            }`}
                          >
                            <td className="rm-col-left font-mono font-semibold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap">
                              <div>{order.orderNo}</div>
                              {salesOrder && salesOrder !== order.orderNo && (
                                <div className="text-[10px] font-medium text-[#0f766e] dark:text-teal-300">
                                  SO: {salesOrder}
                                </div>
                              )}
                            </td>
                            <td className="rm-col-center font-mono font-bold text-[#075985] dark:text-[#38bdf8] whitespace-nowrap">
                              {order.machineId || "-"}
                            </td>
                            <td className="rm-col-left font-mono font-medium text-[#1d2d3e] dark:text-slate-200 whitespace-nowrap">
                              {rawMaterial !== "-" ? (
                                rawMaterial
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-left font-mono font-bold text-[#107e3e] dark:text-emerald-300 whitespace-nowrap">
                              {item.batchHu || item.batch || "-"}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums whitespace-nowrap">
                              {thickness !== "-" ? (
                                thickness
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums whitespace-nowrap">
                              {width !== "-" ? (
                                formatWholeDim(width)
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums whitespace-nowrap">
                              {length !== "-" ? (
                                formatWholeDim(length)
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums whitespace-nowrap">
                              <div
                                className={`font-bold ${
                                  issuedPlanQty > 0
                                    ? "text-amber-700 dark:text-amber-300"
                                    : "text-[#075985] dark:text-sky-300"
                                }`}
                              >
                                {plannedQty > 0 ? remainingPlanQty.toLocaleString() : "-"}
                              </div>
                              {issuedPlanQty > 0 && plannedQty > 0 && (
                                <div className="text-[10px] font-semibold text-[#556b82] dark:text-slate-400">
                                  {isThai
                                    ? `จ่ายแล้ว ${issuedPlanQty.toLocaleString()} / แผน ${plannedQty.toLocaleString()}`
                                    : `${issuedPlanQty.toLocaleString()} / ${plannedQty.toLocaleString()} issued`}
                                </div>
                              )}
                            </td>
                            <td
                              className="rm-col-right font-mono font-semibold tabular-nums text-[#107e3e] dark:text-emerald-400 whitespace-nowrap"
                              title={
                                issuedPlanQty > 0 && planWeightKg > 0
                                  ? isThai
                                    ? `น้ำหนักตามแผนเดิม: ${planWeightKg.toLocaleString(undefined, {
                                        minimumFractionDigits: 2,
                                        maximumFractionDigits: 2,
                                      })} KG`
                                    : `Original plan weight: ${planWeightKg.toLocaleString(undefined, {
                                        minimumFractionDigits: 2,
                                        maximumFractionDigits: 2,
                                      })} KG`
                                  : undefined
                              }
                            >
                              {remainingWeightKg > 0 ? (
                                remainingWeightKg.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })
                              ) : (
                                <span className="text-slate-400 font-normal">-</span>
                              )}
                            </td>
                            <td className="rm-col-left font-mono text-[#075985] dark:text-[#38bdf8] whitespace-nowrap">
                              {stockLocation}
                            </td>
                            <td
                              className={`rm-col-right font-mono font-bold tabular-nums whitespace-nowrap ${
                                isAllStockBlocked
                                  ? "text-[#c2410c] dark:text-orange-400"
                                  : canPick
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              <div className="inline-flex items-center justify-end gap-1">
                                <span>{stockAvailableQty.toLocaleString()}</span>
                                {blockedStockCount > 0 && (
                                  <span className="px-1 py-0.5 rounded-[2px] bg-[#f97316] text-white text-[9px] font-bold leading-none">
                                    BLOCK
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="rm-col-center whitespace-nowrap">
                              <button
                                type="button"
                                disabled={!canPick}
                                title={
                                  isAllStockBlocked
                                    ? isThai
                                      ? "ห้ามจ่าย — สินค้าถูก BLOCK"
                                      : "Blocked — Cannot issue"
                                    : undefined
                                }
                                onClick={() => {
                                  if (isAllStockBlocked) {
                                    playBeep("error");
                                    return;
                                  }
                                  const suggestedQty =
                                    remainingPlanQty > 0
                                      ? Math.min(remainingPlanQty, stockAvailableQty)
                                      : undefined;
                                  applyScannedCode(
                                    pickCode,
                                    order.orderNo,
                                    order.machineId,
                                    suggestedQty,
                                    item.id
                                  );
                                }}
                                className={`${FIORI_BTN_COMPACT_SECONDARY} disabled:opacity-40 disabled:cursor-not-allowed`}
                              >
                                {isAllStockBlocked
                                  ? isThai
                                    ? "ถูก BLOCK"
                                    : "Blocked"
                                  : isThai
                                  ? "เลือกจ่ายออก"
                                  : "Select"}
                              </button>
                            </td>
                          </tr>
                        );
                      }
                    )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 3: Issue History Table (ประวัติการจ่ายออก)
         ===================================================================== */}
      <div className={`${FIORI_PANEL} overflow-hidden`}>
        <div className="px-3.5 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <Clock size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isThai ? "ประวัติการจ่ายออก (ตัดสต๊อกแล้ว)" : "Issue History"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[#556b82] dark:text-slate-300 tabular-nums">
              <span>
                {isThai ? "รายการ:" : "Records:"}{" "}
                <strong className="font-mono text-[#1d2d3e] dark:text-slate-100">
                  {historyTotals.count.toLocaleString()}
                </strong>
              </span>
              <span>
                {isThai ? "จ่ายออกรวม:" : "Total Issued:"}{" "}
                <strong className="font-mono text-amber-700 dark:text-amber-300">
                  {historyTotals.totalQty.toLocaleString()} {isThai ? "แผ่น" : "pcs"}
                </strong>
              </span>
              <span>
                {isThai ? "น้ำหนักรวม:" : "Total Weight:"}{" "}
                <strong className="font-mono text-[#075985] dark:text-[#38bdf8]">
                  {historyTotals.totalWeightKg.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 3,
                  })}{" "}
                  KG
                </strong>
              </span>
            </div>
          </div>

          <div className="relative w-full sm:w-[240px]">
            <Search
              size={12}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => {
                setHistorySearch(e.target.value);
                setHistoryPage(1);
              }}
              placeholder={
                isThai
                  ? "ค้นหา Batch / HU / Order / เครื่องจักร..."
                  : "Search Batch / HU / Order..."
              }
              className={FIORI_SEARCH_INPUT}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="rm-stock-table w-full text-xs border-collapse">
            <thead>
              <tr>
                <th className="rm-col-left">{isThai ? "วัน-เวลา" : "Timestamp"}</th>
                <th className="rm-col-center">{isThai ? "ประเภท" : "Type"}</th>
                <th className="rm-col-left">Batch / BAHCH HU</th>
                <th className="rm-col-left">Location</th>
                <th className="rm-col-left">{isThai ? "เครื่องจักร / Order" : "Machine / Order"}</th>
                <th className="rm-col-left">{isThai ? "ขนาด (หนา×กว้าง×ยาว)" : "Spec (T×W×L)"}</th>
                <th className="rm-col-left">Grade</th>
                <th className="rm-col-right">{isThai ? "จำนวนจ่ายออก (แผ่น)" : "Issued Qty"}</th>
                <th className="rm-col-right">{isThai ? "น้ำหนัก (KG)" : "Weight (KG)"}</th>
                <th className="rm-col-left">{isThai ? "ผู้บันทึก" : "Operator"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef2f5] dark:divide-[#1e3a5f]">
              {pagedHistory.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="rm-col-center py-6 text-[#556b82] dark:text-slate-400"
                  >
                    {isThai
                      ? "ยังไม่มีประวัติการจ่ายออกเหล็กแผ่น RM"
                      : "No RM sheet issue history yet."}
                  </td>
                </tr>
              ) : (
                pagedHistory.map((tx) => {
                  const isBundle = tx.internalSubMode === "bundle";
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-[#f8fbfd] dark:hover:bg-[#152542] transition-colors"
                    >
                      <td className="rm-col-left font-mono text-[#556b82] dark:text-slate-300 whitespace-nowrap">
                        {tx.timestamp}
                      </td>
                      <td className="rm-col-center whitespace-nowrap">
                        <span
                          className={`px-1.5 py-0.5 rounded-[4px] text-[10.5px] font-bold ${
                            isBundle
                              ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
                              : "bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300"
                          }`}
                        >
                          {isBundle ? "Bundle" : "Batch"}
                        </span>
                      </td>
                      <td className="rm-col-left font-mono font-bold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap">
                        {isBundle && tx.batchHu ? tx.batchHu : tx.batch}
                        {isBundle && tx.batchHu && tx.batch && tx.batch !== tx.batchHu && (
                          <div className="text-[10px] font-normal text-[#556b82] dark:text-slate-400">
                            Batch: {tx.batch}
                          </div>
                        )}
                      </td>
                      <td className="rm-col-left font-mono text-[#075985] dark:text-[#38bdf8] whitespace-nowrap">
                        {tx.fromLocation || "-"}
                      </td>
                      <td className="rm-col-left font-mono text-[#1d2d3e] dark:text-slate-200 whitespace-nowrap">
                        {tx.machineId || tx.orderNo
                          ? `${tx.machineId || "-"} ${tx.orderNo ? `/ ${tx.orderNo}` : ""}`
                          : tx.toLocation || "-"}
                      </td>
                      <td className="rm-col-left font-mono text-[#556b82] dark:text-slate-300 whitespace-nowrap">
                        {tx.thickness || "-"} × {tx.width || "-"} × {tx.length || "-"}
                      </td>
                      <td className="rm-col-left text-[#1d2d3e] dark:text-slate-200 whitespace-nowrap">
                        {tx.grade || "-"}
                      </td>
                      <td className="rm-col-right font-mono font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap tabular-nums">
                        -{(Number(tx.inboundQty) || 0).toLocaleString()}
                      </td>
                      <td className="rm-col-right font-mono font-semibold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap tabular-nums">
                        {(Number(tx.weightKg) || 0).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 3,
                        })}
                      </td>
                      <td className="rm-col-left text-[#556b82] dark:text-slate-300 whitespace-nowrap">
                        {tx.operator || "-"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filteredIssueHistory.length > 0 && (
          <div className="px-3.5 py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#556b82] dark:text-slate-300">
            <div className="flex items-center gap-2 font-semibold">
              <span>{isThai ? "แสดงต่อหน้า:" : "Rows:"}</span>
              <select
                value={historyPageSize}
                onChange={(e) => {
                  setHistoryPageSize(Number(e.target.value));
                  setHistoryPage(1);
                }}
                className={FIORI_SELECT_COMPACT}
              >
                {[10, 20, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeHistoryPage <= 1}
                onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                className={`${FIORI_BTN_COMPACT_SECONDARY} disabled:opacity-40`}
              >
                {isThai ? "ก่อนหน้า" : "Prev"}
              </button>
              <span className="inline-flex h-[26px] items-center px-2.5 rounded-[4px] bg-white dark:bg-[#0d1b33] border border-[#d9e0e5] dark:border-[#1e3a5f] font-mono text-[11px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                {isThai
                  ? `หน้า ${safeHistoryPage} / ${totalHistoryPages}`
                  : `Page ${safeHistoryPage} / ${totalHistoryPages}`}
              </span>
              <button
                type="button"
                disabled={safeHistoryPage >= totalHistoryPages}
                onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                className={`${FIORI_BTN_COMPACT_SECONDARY} disabled:opacity-40`}
              >
                {isThai ? "ถัดไป" : "Next"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
