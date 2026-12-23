import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Filter,
  PackageCheck,
  RotateCcw,
  Search,
  Ship,
  Trash2,
  TrendingUp,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { CoilStockRecord } from "../services/coilDataService";
import {
  CoilInboundPlanItem,
  DailySummaryTableRow,
  InboundCoilType,
  SpaceAdequacyStatus,
  computeCoilInboundCapacityPlan,
  computeVendorReceivingProgress,
  formatYmdToThaiDisplay,
  mergeInboundPlanItems,
  paginateItems,
  parseZmmr010SheetRows,
  parseZmmr010Text,
  resolveInboundTransportInfo,
} from "../utils/coilInboundPlan";
import { showToast } from "../utils/swalUtils";

interface CoilInboundPlanViewProps {
  isThai: boolean;
  coilStock: CoilStockRecord[];
  inboundPlanItems: CoilInboundPlanItem[];
  baseSlotsPerRow: number;
  onSaveInboundPlanItems: (nextItems: CoilInboundPlanItem[]) => Promise<void>;
  isSaving?: boolean;
}

// ============================================================================
// Compact SAP Fiori Control Tokens (Aligned with TransportOperations)
// Note: `!text-[...]` is required because global CSS sets `button, input, select { font: inherit; }`
// ============================================================================
const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";

const FIORI_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_ORANGE = `${FIORI_BTN_BASE} border-orange-600 bg-orange-600 text-white hover:border-orange-700 hover:bg-orange-700`;
const FIORI_BTN_SUCCESS = `${FIORI_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_DANGER_GHOST = `${FIORI_BTN_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:border-[#ef4444] dark:hover:bg-[#3b121b]`;

const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;

const FIORI_CONTROL_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[11.5px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const FIORI_CONTROL_SELECT = `${FIORI_CONTROL_INPUT} cursor-pointer`;

const formatNumber = (n: number, decimals = 0): string =>
  Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const formatTons = (kg: number): string => formatNumber((Number(kg) || 0) / 1000, 2);

function getStatusBadgeStyle(status: SpaceAdequacyStatus): {
  bg: string;
  text: string;
  bar: string;
  labelTh: string;
  labelEn: string;
} {
  if (status === "overflow") {
    return {
      bg: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800",
      text: "text-[#bb0000] dark:text-rose-400",
      bar: "bg-rose-500",
      labelTh: "พื้นที่ไม่พอ",
      labelEn: "Overflow",
    };
  }
  if (status === "tight") {
    return {
      bg: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800",
      text: "text-[#b45309] dark:text-amber-400",
      bar: "bg-amber-500",
      labelTh: "พื้นที่ใกล้เต็ม",
      labelEn: "Tight (>=85%)",
    };
  }
  return {
    bg: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800",
    text: "text-[#107e3e] dark:text-emerald-400",
    bar: "bg-emerald-500",
    labelTh: "พื้นที่เพียงพอ",
    labelEn: "Sufficient",
  };
}

const DETAIL_PAGE_SIZE = 10;

function buildPaginationPages(currentPage: number, totalPages: number): (number | "ellipsis")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: (number | "ellipsis")[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

export const CoilInboundPlanView: React.FC<CoilInboundPlanViewProps> = ({
  isThai,
  coilStock,
  inboundPlanItems,
  baseSlotsPerRow,
  onSaveInboundPlanItems,
  isSaving = false,
}) => {
  // Filters
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>("ALL");
  const [selectedVendorFilter, setSelectedVendorFilter] = useState<string>("ALL");
  const [selectedTransportFilter, setSelectedTransportFilter] = useState<string>("ALL");
  const [selectedCoilTypeFilter, setSelectedCoilTypeFilter] = useState<"ALL" | InboundCoilType>(
    "ALL"
  );
  const [selectedArrivalFilter, setSelectedArrivalFilter] = useState<
    "ALL" | "pending" | "received"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [vendorDateFrom, setVendorDateFrom] = useState<string>("");
  const [vendorDateTo, setVendorDateTo] = useState<string>("");

  // Paste & Import Modal state
  const [isPasteModalOpen, setIsPasteModalOpen] = useState<boolean>(false);
  const [pasteText, setPasteText] = useState<string>("");
  const [importMode, setImportMode] = useState<"merge" | "replace_dates" | "replace_all">("merge");
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Compute live warehouse capacity & daily projection (uses standard 4-tier row capacity matching CoilManagement & 3D Warehouse)
  const summary = useMemo(
    () =>
      computeCoilInboundCapacityPlan(inboundPlanItems, coilStock, {
        baseSlotsPerRow,
        stackTier: 4,
      }),
    [inboundPlanItems, coilStock, baseSlotsPerRow]
  );

  // Compute Vendor-level Inbound Receiving & Remaining progress filtered by date range
  const vendorProgress = useMemo(
    () => computeVendorReceivingProgress(summary.enrichedItems, vendorDateFrom, vendorDateTo),
    [summary.enrichedItems, vendorDateFrom, vendorDateTo]
  );

  // Live preview of pasted SAP ZMMR010 text
  const pastePreview = useMemo(() => {
    if (!pasteText.trim()) return null;
    return parseZmmr010Text(pasteText);
  }, [pasteText]);

  // Distinct vendor list for filter dropdown (uses Coil-prefix resolved displayVendorName)
  const vendorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of summary.enrichedItems) {
      if (item.displayVendorName) set.add(item.displayVendorName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [summary.enrichedItems]);

  const hasActiveTableFilters =
    selectedDateFilter !== "ALL" ||
    selectedVendorFilter !== "ALL" ||
    selectedTransportFilter !== "ALL" ||
    selectedCoilTypeFilter !== "ALL" ||
    selectedArrivalFilter !== "ALL" ||
    searchQuery.trim().length > 0;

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

  // Filtered table rows
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.enrichedItems.filter((item) => {
      if (selectedDateFilter !== "ALL" && item.delivDateYmd !== selectedDateFilter) {
        return false;
      }
      if (selectedVendorFilter !== "ALL" && item.displayVendorName !== selectedVendorFilter) {
        return false;
      }
      if (selectedTransportFilter !== "ALL") {
        if (selectedTransportFilter === "SEA_ALL") {
          if (!item.isSsiVendor || item.transportMode !== "sea") return false;
        } else if (selectedTransportFilter === "TRUCK") {
          if (!item.isSsiVendor || item.transportMode !== "truck") return false;
        } else if (selectedTransportFilter.startsWith("SEA::")) {
          const targetRemark2 = selectedTransportFilter.slice("SEA::".length);
          if (
            !item.isSsiVendor ||
            item.transportMode !== "sea" ||
            item.remark2Name !== targetRemark2
          ) {
            return false;
          }
        }
      }
      if (selectedCoilTypeFilter !== "ALL" && item.coilType !== selectedCoilTypeFilter) {
        return false;
      }
      if (selectedArrivalFilter === "pending" && item.arrivalStatus !== "pending") {
        return false;
      }
      if (selectedArrivalFilter === "received" && item.arrivalStatus === "pending") {
        return false;
      }
      if (q) {
        const hay = [
          item.coilNo,
          item.displayVendorName,
          item.vendorName,
          item.vendorCode,
          item.purchDoc,
          item.material,
          item.shortText,
          item.heat,
          item.remark1,
          item.remark2,
          item.coilType,
          item.transportLabelTh,
          item.transportLabelEn,
          item.remark2Name,
          item.jobNo,
          item.delivDateRaw,
          item.delivDateYmd,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    summary.enrichedItems,
    selectedDateFilter,
    selectedVendorFilter,
    selectedTransportFilter,
    selectedCoilTypeFilter,
    selectedArrivalFilter,
    searchQuery,
  ]);

  // Reset pagination to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    selectedDateFilter,
    selectedVendorFilter,
    selectedTransportFilter,
    selectedCoilTypeFilter,
    selectedArrivalFilter,
    searchQuery,
  ]);

  const pagination = useMemo(
    () => paginateItems(filteredItems, currentPage, DETAIL_PAGE_SIZE),
    [filteredItems, currentPage]
  );

  const pageNumbers = useMemo(
    () => buildPaginationPages(pagination.currentPage, pagination.totalPages),
    [pagination.currentPage, pagination.totalPages]
  );

  const filteredWeightKg = useMemo(
    () => filteredItems.reduce((sum, it) => sum + (Number(it.grWeightKg) || 0), 0),
    [filteredItems]
  );

  // ============================================================================
  // Handlers
  // ============================================================================

  const handleResetFilters = () => {
    setSelectedDateFilter("ALL");
    setSelectedVendorFilter("ALL");
    setSelectedTransportFilter("ALL");
    setSelectedCoilTypeFilter("ALL");
    setSelectedArrivalFilter("ALL");
    setSearchQuery("");
    setCurrentPage(1);
  };

  const getRowTransportFilterKey = (row: DailySummaryTableRow): string => {
    if (row.isSsi && row.transportMode === "sea") return `SEA::${row.remark2Name}`;
    if (row.isSsi && row.transportMode === "truck") return "TRUCK";
    return "ALL";
  };

  const isSummaryRowSelected = (row: DailySummaryTableRow): boolean =>
    selectedDateFilter === row.delivDateYmd &&
    selectedVendorFilter === row.vendorName &&
    selectedTransportFilter === getRowTransportFilterKey(row) &&
    selectedCoilTypeFilter === row.coilType;

  const handleToggleSummaryRowFilter = (row: DailySummaryTableRow) => {
    if (isSummaryRowSelected(row)) {
      setSelectedDateFilter("ALL");
      setSelectedVendorFilter("ALL");
      setSelectedTransportFilter("ALL");
      setSelectedCoilTypeFilter("ALL");
    } else {
      setSelectedDateFilter(row.delivDateYmd);
      setSelectedVendorFilter(row.vendorName);
      setSelectedTransportFilter(getRowTransportFilterKey(row));
      setSelectedCoilTypeFilter(row.coilType);
    }
    setCurrentPage(1);
  };

  const handleConfirmPasteImport = async () => {
    if (!pastePreview || pastePreview.items.length === 0) {
      showToast(
        isThai
          ? "ไม่พบรายการม้วนที่ถูกต้อง กรุณาตรวจสอบข้อมูล ZMMR010"
          : "No valid ZMMR010 rows detected",
        "warning"
      );
      return;
    }

    const nextItems = mergeInboundPlanItems(inboundPlanItems, pastePreview.items, importMode);
    await onSaveInboundPlanItems(nextItems);
    setPasteText("");
    setIsPasteModalOpen(false);
    setSelectedDateFilter("ALL");
    setSelectedTransportFilter("ALL");
    showToast(
      isThai
        ? `นำเข้าแผน Inbound สำเร็จ ${pastePreview.items.length} ม้วน (${pastePreview.datesDetected.length} วัน)`
        : `Imported ${pastePreview.items.length} coils across ${pastePreview.datesDetected.length} date(s)`,
      "success"
    );
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const ext = file.name.toLowerCase();
      let parsedResult;

      if (ext.endsWith(".csv") || ext.endsWith(".tsv") || ext.endsWith(".txt")) {
        const text = await file.text();
        parsedResult = parseZmmr010Text(text);
      } else {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });
        const allRows: unknown[][] = [];
        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName];
          const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
            header: 1,
            raw: true,
            defval: "",
          });
          if (rows.length > 0) {
            const candidate = parseZmmr010SheetRows(rows);
            if (candidate.items.length > 0) {
              allRows.push(...rows);
              break;
            }
          }
        }
        parsedResult =
          allRows.length > 0
            ? parseZmmr010SheetRows(allRows)
            : parseZmmr010SheetRows(
                XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], {
                  header: 1,
                  raw: true,
                  defval: "",
                })
              );
      }

      if (parsedResult.items.length === 0) {
        showToast(
          isThai
            ? "ไม่พบข้อมูลแผน ZMMR010 ในไฟล์นี้ กรุณาตรวจสอบคอลัมน์ Deliv. Date และ Coil"
            : "No valid ZMMR010 rows found in file",
          "warning"
        );
        return;
      }

      const nextItems = mergeInboundPlanItems(inboundPlanItems, parsedResult.items, importMode);
      await onSaveInboundPlanItems(nextItems);
      setSelectedDateFilter("ALL");
      setSelectedTransportFilter("ALL");
      showToast(
        isThai
          ? `นำเข้าไฟล์ ${file.name} สำเร็จ ${parsedResult.items.length} ม้วน (${parsedResult.datesDetected.length} วัน)`
          : `Imported ${parsedResult.items.length} coils from ${file.name}`,
        "success"
      );
    } catch (err) {
      console.error("Failed to parse ZMMR010 file:", err);
      showToast(
        isThai ? "ไม่สามารถอ่านไฟล์ Excel ได้ กรุณาลองใหม่" : "Failed to parse Excel file",
        "error"
      );
    }
  };

  const handleDeleteSingleItem = async (itemId: string) => {
    const nextItems = inboundPlanItems.filter((it) => it.id !== itemId);
    await onSaveInboundPlanItems(nextItems);
  };

  const handleClearAllPlans = async () => {
    await onSaveInboundPlanItems([]);
    setConfirmClearAll(false);
    handleResetFilters();
    showToast(
      isThai ? "ล้างข้อมูลแผน Inbound ทั้งหมดเรียบร้อย" : "Cleared all inbound plans",
      "success"
    );
  };

  const handleExportExcel = () => {
    if (summary.enrichedItems.length === 0) return;

    const dailySheetRows = summary.dailySummaryRows.map((r) => ({
      วันที่: r.delivDateDisplay,
      Vendor: r.vendorName,
      ประเภทขนส่ง: r.transportLabelTh || "-",
      "Remark 2": r.remark2Name || "-",
      ประเภทม้วน: r.coilType,
      "จำนวน / Coil": r.totalCoils,
      "น้ำหนัก / Ton": Number((r.totalWeightKg / 1000).toFixed(2)),
      "พื้นที่ว่างคงเหลือ (ช่อง)": r.dateFreeSlotsAfterDay,
      สถานะพื้นที่: getStatusBadgeStyle(r.dateStatus).labelTh,
    }));

    const detailSheetRows = summary.enrichedItems.map((it) => ({
      Status: it.status,
      "Deliv. Date": it.delivDateRaw || formatYmdToThaiDisplay(it.delivDateYmd),
      "Purch.Doc.": it.purchDoc,
      Item: it.item,
      Vendor: it.vendorCode,
      "Account Number of Vendor or Creditor": it.displayVendorName,
      Material: it.material,
      "Short Text": it.shortText,
      Heat: it.heat,
      Coil: it.coilNo,
      "GR Weight": it.grWeightKg,
      "Count.": it.countVal,
      "Remark 1": it.remark1,
      "Remark 2": it.remark2,
      ประเภทขนส่ง: it.transportLabelTh || "-",
      ประเภทม้วน: it.coilType,
      "Group Film": it.groupFilm,
      "Job no": it.jobNo,
      "WMS Match Status":
        it.arrivalStatus === "pending"
          ? "รอรับเข้า"
          : it.arrivalStatus === "already_in_stock"
          ? `รับเข้าแล้ว (${it.matchedStockLocation || "-"})`
          : "จ่ายออกแล้ว",
    }));

    const vendorProgressSheetRows = vendorProgress.rows.map((v) => ({
      Vendor: v.vendorName,
      ประเภทขนส่ง: v.isSsi ? v.transportLabelTh : "-",
      "แจ้งเข้า (Coil)": v.plannedCoils,
      "แจ้งเข้า (Ton)": Number((v.plannedWeightKg / 1000).toFixed(2)),
      "รับเข้าแล้ว (Coil)": v.receivedCoils,
      "รับเข้าแล้ว (Ton)": Number((v.receivedWeightKg / 1000).toFixed(2)),
      "คงเหลือค้างรับ (Coil)": v.pendingCoils,
      "คงเหลือค้างรับ (Ton)": Number((v.pendingWeightKg / 1000).toFixed(2)),
      "ความคืบหน้า (%)": v.completionPct,
      สถานะ:
        v.status === "completed"
          ? "รับครบแล้ว"
          : v.status === "partial"
          ? "กำลังรับเข้า"
          : "รอรับเข้า",
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(dailySheetRows),
      "Daily_Space_Forecast"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(vendorProgressSheetRows),
      "Vendor_Receiving_Progress"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(detailSheetRows),
      "ZMMR010_Inbound_Plan"
    );
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Coil_Inbound_Plan_${stamp}.xlsx`);
    showToast(
      isThai ? "ส่งออกไฟล์ Excel แผน Inbound เรียบร้อย" : "Exported Inbound Plan Excel",
      "success"
    );
  };

  const overallBadge = getStatusBadgeStyle(summary.overallStatus);

  return (
    <div className="space-y-2.5" data-testid="coil-inbound-plan-view">
      {/* ===================================================================== */}
      {/* 1. SAP Fiori Object Header + Flat 5-Column KPI Strip + Sim Controls   */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        {/* Header Bar */}
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-orange-600 bg-orange-600 text-white">
              <Calendar size={14} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="truncate text-[12.5px] sm:text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                  {isThai ? (
                    <>
                      <span className="sm:hidden">วาง Inbound เหล็กม้วน</span>
                      <span className="hidden sm:inline">วาง Inbound เหล็กม้วน (SAP ZMMR010 - Vendor Packing List)</span>
                    </>
                  ) : (
                    "Coil Inbound Capacity Planner (SAP ZMMR010)"
                  )}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap ${overallBadge.text}`}
                  data-testid="overall-space-verdict"
                >
                  {summary.overallStatus === "overflow" ? (
                    <AlertTriangle size={12} />
                  ) : summary.overallStatus === "tight" ? (
                    <TrendingUp size={12} />
                  ) : (
                    <CheckCircle2 size={12} />
                  )}
                  <span>
                    {summary.overallStatus === "overflow"
                      ? isThai
                        ? `พื้นที่ไม่พอ — ขาดอีก ${formatNumber(summary.maxShortageSlots)} ช่อง${
                            summary.firstOverflowDateYmd
                              ? ` (เริ่ม ${formatYmdToThaiDisplay(summary.firstOverflowDateYmd)})`
                              : ""
                          }`
                        : `Shortage: ${formatNumber(summary.maxShortageSlots)} slots`
                      : summary.overallStatus === "tight"
                      ? isThai
                        ? `พื้นที่ใกล้เต็ม (สูงสุด ${summary.peakUtilizationPct}%)`
                        : `Tight Capacity (Peak ${summary.peakUtilizationPct}%)`
                      : isThai
                      ? `พื้นที่พอ (ว่าง ${formatNumber(
                          summary.minFreeSlotsAcrossDays
                        )} ช่อง)`
                      : `Sufficient Space (${formatNumber(summary.minFreeSlotsAcrossDays)} free)`}
                  </span>
                </span>
              </div>
              <p className="hidden sm:block truncate text-[11px] text-[#6a6d70] dark:text-slate-400">
                {isThai
                  ? "นำเข้าแผนแจ้งเข้าม้วนจาก SAP ZMMR010 เพื่อตรวจสอบพื้นที่ว่างคลังรายวันและสะสม พร้อมเช็กม้วนที่รับเข้าแล้วอัตโนมัติ"
                  : "Import SAP ZMMR010 vendor packing lists to verify daily and cumulative Coil warehouse capacity."}
              </p>
            </div>
          </div>

          <div className="hidden sm:flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsPasteModalOpen(true)}
              className={FIORI_BTN_ORANGE}
            >
              <ClipboardPaste size={13} className="shrink-0" />
              <span>{isThai ? "วางข้อมูล SAP ZMMR010" : "Paste SAP ZMMR010"}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.txt"
              onChange={handleExcelFileChange}
              className="hidden"
              aria-label={isThai ? "อัปโหลดไฟล์ Excel ZMMR010" : "Upload ZMMR010 Excel"}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSaving}
              className={FIORI_BTN_SUCCESS}
            >
              <Upload size={13} className="shrink-0" />
              <span>{isThai ? "นำเข้า Excel / CSV" : "Import Excel"}</span>
            </button>

            {inboundPlanItems.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className={FIORI_BTN_SECONDARY}
                >
                  <Download size={13} className="shrink-0" />
                  <span>{isThai ? "ส่งออก Excel" : "Export"}</span>
                </button>

                {!confirmClearAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className={FIORI_BTN_DANGER_GHOST}
                  >
                    <Trash2 size={13} className="shrink-0" />
                    <span>{isThai ? "ล้างแผนทั้งหมด" : "Clear All"}</span>
                  </button>
                ) : (
                  <div className="inline-flex h-[30px] items-center gap-1 rounded-[4px] border border-rose-300 bg-rose-50 px-2 dark:border-rose-700 dark:bg-rose-950/70">
                    <span className="text-[11px] font-bold text-rose-700 dark:text-rose-200 whitespace-nowrap">
                      {isThai ? "ยืนยันลบ?" : "Clear all?"}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearAllPlans}
                      className="inline-flex h-[22px] items-center rounded-[3px] bg-rose-600 px-2 !text-[11px] font-bold leading-none text-white hover:bg-rose-700 cursor-pointer"
                    >
                      {isThai ? "ลบเลย" : "Yes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="inline-flex h-[22px] items-center rounded-[3px] px-1.5 !text-[11px] font-semibold leading-none text-slate-600 hover:bg-white/60 dark:text-slate-300 cursor-pointer"
                    >
                      {isThai ? "ยกเลิก" : "No"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* SAP Fiori Flat 5-Column KPI Summary Strip (Divided Hairline Grid — Matches TransportOperations) */}
        <div className="grid grid-cols-2 bg-white lg:grid-cols-5 dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+4)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
          {/* KPI 1: Effective Capacity */}
          <div className="flex min-w-0 flex-col justify-center px-2.5 py-1.5 sm:px-3.5 sm:py-2.5">
            <span className="truncate text-[10px] sm:text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              {isThai ? (
                <>
                  <span className="sm:hidden">ความจุคลัง</span>
                  <span className="hidden sm:inline">ความจุคลังที่ใช้คำนวณ</span>
                </>
              ) : (
                "Usable Capacity"
              )}
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[15px] sm:text-[17px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                {formatNumber(summary.effectiveCapacitySlots)}
              </span>
              <span className="text-[10px] sm:text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isThai ? "ช่อง" : "slots"}
              </span>
            </div>
            <div className="truncate text-[9.5px] sm:text-[10.5px] text-[#6a6d70] dark:text-slate-400">
              {isThai
                ? `พื้น ${formatNumber(summary.floorCapacitySlots)} · ${baseSlotsPerRow}/แถว`
                : `Floor ${formatNumber(summary.floorCapacitySlots)} · ${baseSlotsPerRow}/row`}
            </div>
          </div>

          {/* KPI 2: Current Stock Occupied */}
          <div className="flex min-w-0 flex-col justify-center px-2.5 py-1.5 sm:px-3.5 sm:py-2.5">
            <span className="truncate text-[10px] sm:text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              {isThai ? (
                <>
                  <span className="sm:hidden">สต็อกปัจจุบัน</span>
                  <span className="hidden sm:inline">สต็อกปัจจุบันในคลัง</span>
                </>
              ) : (
                "Current Stock"
              )}
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[15px] sm:text-[17px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                {formatNumber(summary.startingOccupiedCoils)}
              </span>
              <span className="text-[10px] sm:text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isThai ? "ม้วน" : "coils"}
              </span>
            </div>
            <div className="truncate text-[9.5px] sm:text-[10.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              {formatTons(summary.currentStockWeightKg)} {isThai ? "ตัน" : "T"}
              {summary.currentStagedCoils > 0
                ? isThai
                  ? ` · เบิก ${summary.currentStagedCoils}`
                  : ` · Stgd ${summary.currentStagedCoils}`
                : ""}
            </div>
          </div>

          {/* KPI 3: Free Space Right Now */}
          <div className="flex min-w-0 flex-col justify-center px-2.5 py-1.5 sm:px-3.5 sm:py-2.5">
            <span className="truncate text-[10px] sm:text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              {isThai ? (
                <>
                  <span className="sm:hidden">พื้นที่ว่าง</span>
                  <span className="hidden sm:inline">พื้นที่ว่างตอนนี้</span>
                </>
              ) : (
                "Free Slots"
              )}
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5 whitespace-nowrap">
              <span
                className={`font-mono text-[15px] sm:text-[17px] font-bold leading-tight tabular-nums ${
                  summary.currentFreeSlots < 0
                    ? "text-[#bb0000] dark:text-rose-400"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                {formatNumber(summary.currentFreeSlots)}
              </span>
              <span className="text-[10px] sm:text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isThai ? "ช่อง" : "slots"}
              </span>
            </div>
            <div className="truncate text-[9.5px] sm:text-[10.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              {isThai
                ? `ใช้แล้ว ${summary.currentUtilizationPct}%`
                : `Util. ${summary.currentUtilizationPct}%`}
            </div>
          </div>

          {/* KPI 4: Pending Inbound Coils */}
          <div className="flex min-w-0 flex-col justify-center bg-orange-50/45 px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 dark:bg-orange-950/20">
            <span className="truncate text-[10px] sm:text-[11px] font-semibold whitespace-nowrap text-orange-800 dark:text-orange-300">
              {isThai ? (
                <>
                  <span className="sm:hidden">รอรับ</span>
                  <span className="hidden sm:inline">แผนแจ้งเข้ารอรับ (Pending)</span>
                </>
              ) : (
                "Pending Inbound"
              )}
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5 whitespace-nowrap">
              <span
                className="font-mono text-[15px] sm:text-[17px] font-bold leading-tight text-orange-700 tabular-nums dark:text-orange-300"
                data-testid="kpi-pending-coils"
              >
                {formatNumber(summary.totalPendingCoils)}
              </span>
              <span className="text-[10px] sm:text-[11px] font-medium text-orange-700/80 dark:text-orange-300/80">
                {isThai ? "ม้วน" : "coils"}
              </span>
            </div>
            <div className="truncate text-[9.5px] sm:text-[10.5px] text-orange-800/80 dark:text-orange-300/80 tabular-nums">
              {formatTons(summary.totalPendingWeightKg)} {isThai ? "ตัน" : "T"}
              {summary.totalAlreadyReceivedCoils > 0
                ? isThai
                  ? ` · รับแล้ว ${summary.totalAlreadyReceivedCoils}`
                  : ` · Rcvd ${summary.totalAlreadyReceivedCoils}`
                : ` · ${summary.dailyPlan.length} ${isThai ? "วัน" : "d"}`}
            </div>
          </div>

          {/* KPI 5: Post-Inbound Free Space / Shortage */}
          <div
            className={`col-span-2 flex min-w-0 flex-col justify-center px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 lg:col-span-1 ${
              summary.overallStatus === "overflow"
                ? "bg-[#fff5f5] dark:bg-red-950/30"
                : summary.overallStatus === "tight"
                ? "bg-[#fffbeb]/70 dark:bg-amber-950/20"
                : ""
            }`}
          >
            <span
              className={`truncate text-[10px] sm:text-[11px] font-semibold whitespace-nowrap ${
                summary.overallStatus === "overflow"
                  ? "text-[#bb0000] dark:text-red-300"
                  : summary.overallStatus === "tight"
                  ? "text-[#b45309] dark:text-amber-300"
                  : "text-[#6a6d70] dark:text-slate-400"
              }`}
            >
              {summary.overallStatus === "overflow" ? (
                isThai ? (
                  <>
                    <span className="sm:hidden">พื้นที่ขาดสูงสุด</span>
                    <span className="hidden sm:inline">พื้นที่ขาด (จุดสูงสุด)</span>
                  </>
                ) : (
                  "Peak Shortage"
                )
              ) : isThai ? (
                <>
                  <span className="sm:hidden">ว่างต่ำสุด</span>
                  <span className="hidden sm:inline">พื้นที่ว่างคงเหลือต่ำสุด</span>
                </>
              ) : (
                "Min Free Slots"
              )}
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 sm:gap-1.5 whitespace-nowrap">
              <span
                className={`font-mono text-[15px] sm:text-[17px] font-bold leading-tight tabular-nums ${
                  summary.overallStatus === "overflow"
                    ? "text-[#bb0000] dark:text-rose-400"
                    : summary.overallStatus === "tight"
                    ? "text-[#b45309] dark:text-amber-300"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
                data-testid="kpi-min-free-slots"
              >
                {summary.overallStatus === "overflow"
                  ? `-${formatNumber(summary.maxShortageSlots)}`
                  : formatNumber(summary.minFreeSlotsAcrossDays)}
              </span>
              <span className="text-[10px] sm:text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isThai ? "ช่อง" : "slots"}
              </span>
            </div>
            <div className="truncate text-[9.5px] sm:text-[10.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              {isThai
                ? `สูงสุด ${summary.peakUtilizationPct}% (${formatNumber(
                    summary.peakProjectedOccupiedCoils
                  )}/${formatNumber(summary.effectiveCapacitySlots)})`
                : `Peak ${summary.peakUtilizationPct}% (${formatNumber(
                    summary.peakProjectedOccupiedCoils
                  )}/${formatNumber(summary.effectiveCapacitySlots)})`}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. Building / Bay Real-Time Capacity Strip (Flat Divided Grid)        */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-2.5 sm:px-3.5 py-1.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <h3 className="flex items-center gap-1.5 text-[11.5px] sm:text-[12px] font-bold text-[#1d2d3e] dark:text-white">
            <Building2 size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
            <span>
              {isThai ? (
                <>
                  <span className="sm:hidden">พื้นที่ว่างตามอาคาร</span>
                  <span className="hidden sm:inline">พื้นที่ว่างแยกตามกลุ่มอาคาร (ฐาน {baseSlotsPerRow} ช่อง/แถว)</span>
                </>
              ) : (
                `Space Availability by Building (${baseSlotsPerRow} slots/row)`
              )}
            </span>
          </h3>
          {summary.unlocatedStockCoils > 0 && (
            <span className="text-[10px] sm:text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
              {isThai
                ? `* ไม่ระบุประตู ${formatNumber(summary.unlocatedStockCoils)} ม้วน`
                : `* ${formatNumber(summary.unlocatedStockCoils)} unlocated coils`}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 bg-white sm:grid-cols-3 lg:grid-cols-5 dark:bg-[#111e38] [&>*:not(:last-child)]:border-r [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
          {summary.buildingStats.map((b) => {
            const st = getStatusBadgeStyle(b.status);
            const barWidth = Math.min(100, Math.max(0, b.utilizationPct));
            return (
              <div key={b.groupId} className="px-2.5 py-1.5 sm:px-3 sm:py-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-[11px] sm:text-[11.5px] font-bold text-[#1d2d3e] dark:text-white">
                    {isThai ? b.labelTh : b.labelEn}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-mono text-[9.5px] sm:text-[10px] font-medium text-[#6a6d70] dark:text-slate-400">
                    <span className="hidden sm:inline">{b.doors.join("/")} · </span>
                    {b.rowCount} {isThai ? "แถว" : "rows"}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between text-[11px]">
                  <span className="text-[#6a6d70] dark:text-slate-300">
                    {isThai ? "ปัจจุบัน" : "Now"}:{" "}
                    <strong className="font-mono text-[#1d2d3e] tabular-nums dark:text-white">
                      {formatNumber(b.currentOccupiedCoils)}
                    </strong>
                    {b.allocatedPendingCoils > 0 && (
                      <span className="ml-1 font-mono font-bold text-orange-600 tabular-nums dark:text-orange-400">
                        +{formatNumber(b.allocatedPendingCoils)}
                      </span>
                    )}
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      b.projectedFreeSlots < 0
                        ? "text-[#bb0000] dark:text-rose-400"
                        : "text-[#107e3e] dark:text-emerald-400"
                    }`}
                  >
                    {b.projectedFreeSlots < 0
                      ? isThai
                        ? `ขาด ${formatNumber(b.shortageSlots)}`
                        : `-${formatNumber(b.shortageSlots)}`
                      : isThai
                      ? `ว่าง ${formatNumber(b.projectedFreeSlots)}`
                      : `${formatNumber(b.projectedFreeSlots)} free`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e5eaee] dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${st.bar}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
                <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-[#6a6d70] tabular-nums dark:text-slate-400">
                  <span>
                    {formatNumber(b.projectedOccupiedCoils)} / {formatNumber(b.totalCapacitySlots)}
                  </span>
                  <span>{b.utilizationPct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Empty State OR Daily Space Forecast + Detailed Table */}
      {inboundPlanItems.length === 0 ? (
        <section className={`${FIORI_PANEL} p-4 sm:p-7 text-center`}>
          <div className="mx-auto mb-2 sm:mb-2.5 flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-orange-200 bg-orange-50 text-orange-600 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-400">
            <FileSpreadsheet size={19} />
          </div>
          <h3 className="text-[12.5px] sm:text-[13.5px] font-bold text-[#1d2d3e] dark:text-white">
            {isThai
              ? "ยังไม่มีแผนแจ้งเข้าเหล็กม้วน (SAP ZMMR010)"
              : "No SAP ZMMR010 Inbound Plan Imported Yet"}
          </h3>
          <p className="hidden sm:block mx-auto mt-1 max-w-lg text-[11.5px] text-[#6a6d70] dark:text-slate-400">
            {isThai
              ? "คัดลอกตาราง Vendor Packing List จาก SAP (ZMMR010) มาวาง หรืออัปโหลดไฟล์ Excel (.xlsx / .csv) เพื่อคำนวณความเพียงพอของพื้นที่คลังรายวันทันที"
              : "Paste your SAP ZMMR010 Vendor Packing List table or upload an Excel file to project daily warehouse space availability."}
          </p>
          <div className="hidden sm:flex mt-3.5 flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setIsPasteModalOpen(true)}
              className={FIORI_BTN_ORANGE}
            >
              <ClipboardPaste size={13} />
              <span>{isThai ? "วางข้อมูลจาก SAP / Excel" : "Paste from SAP / Excel"}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={FIORI_BTN_SUCCESS}
            >
              <Upload size={13} />
              <span>{isThai ? "อัปโหลดไฟล์ Excel (.xlsx)" : "Upload Excel (.xlsx)"}</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* ================================================================= */}
          {/* 3. Daily Capacity Projection Table (7 Requested Columns)          */}
          {/* ================================================================= */}
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <Calendar size={14} className="text-orange-600 dark:text-orange-400 shrink-0" />
                <h3 className="text-[12px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-white truncate">
                  {isThai ? (
                    <>
                      <span className="sm:hidden">พื้นที่รายวัน ({summary.dailyPlan.length} วัน)</span>
                      <span className="hidden sm:inline">
                        วิเคราะห์พื้นที่รองรับรายวันตามกำหนดส่งมอบ ({summary.dailyPlan.length} วัน)
                      </span>
                    </>
                  ) : (
                    `Daily Space Adequacy Forecast (${summary.dailyPlan.length} Delivery Dates)`
                  )}
                </h3>
                <span className="hidden sm:inline text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                  {isThai ? "· คลิกแถวเพื่อกรองรายการด้านล่าง" : "· Click a row to filter details"}
                </span>
              </div>

              {hasActiveTableFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  <RotateCcw size={11} />
                  <span>{isThai ? "ล้างตัวกรอง" : "Reset filter"}</span>
                </button>
              )}
            </div>

            {/* 7-Column Compact SAP Fiori Daily Summary Table */}
            <div className="overflow-x-auto">
              <table
                className="w-full border-collapse text-left text-[11.5px]"
                data-testid="daily-summary-table"
              >
                <thead className="border-b border-[#d9e0e5] bg-[#f2f5f7] dark:border-[#1e3a5f] dark:bg-[#0a162b]">
                  <tr>
                    <th className="!px-3 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "วันที่" : "Date"}
                    </th>
                    <th className="!px-3 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      Vendor
                    </th>
                    <th className="!px-3 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "ประเภทขนส่ง" : "Transport"}
                    </th>
                    <th className="!px-3 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      Remark 2
                    </th>
                    <th className="!px-3 !py-2 !text-center font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "ประเภทม้วน" : "Coil Type"}
                    </th>
                    <th className="!px-3 !py-2 !text-right font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "จำนวน / Coil" : "Qty / Coil"}
                    </th>
                    <th className="!px-3 !py-2 !text-right font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "น้ำหนัก / Ton" : "Weight / Ton"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                  {summary.dailySummaryRows.map((row, rowIdx) => {
                    const isSelected = isSummaryRowSelected(row);
                    const isNewDateGroup = row.isFirstRowOfDate && rowIdx > 0;

                    return (
                      <tr
                        key={row.rowKey}
                        onClick={() => handleToggleSummaryRowFilter(row)}
                        className={`cursor-pointer transition-colors ${
                          isNewDateGroup
                            ? "border-t-2 border-[#cfdbe3] dark:border-[#24426b]"
                            : ""
                        } ${
                          isSelected
                            ? "bg-orange-50/80 dark:bg-orange-950/35"
                            : "hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                        }`}
                      >
                        {/* Col 1: วันที่ */}
                        <td className="!px-3 !py-2 !text-left whitespace-nowrap align-middle">
                          <span
                            className={`font-mono tabular-nums ${
                              row.isFirstRowOfDate
                                ? "font-bold text-[#1d2d3e] dark:text-white"
                                : "font-medium text-[#6a6d70] dark:text-slate-400"
                            }`}
                          >
                            {row.delivDateDisplay}
                          </span>
                        </td>

                        {/* Col 2: Vendor */}
                        <td className="!px-3 !py-2 !text-left align-middle">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleSummaryRowFilter(row);
                            }}
                            aria-pressed={isSelected}
                            className="text-left !text-[11.5px] font-semibold text-[#1d2d3e] hover:text-orange-600 dark:text-white dark:hover:text-orange-300 cursor-pointer"
                          >
                            {row.vendorName}
                          </button>
                        </td>

                        {/* Col 3: ประเภทขนส่ง */}
                        <td className="!px-3 !py-2 !text-left whitespace-nowrap align-middle">
                          {row.isSsi && row.transportMode === "sea" ? (
                            <span className="inline-flex items-center gap-1 rounded-[3px] border border-sky-300 bg-sky-100 px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-sky-900 dark:border-sky-700 dark:bg-sky-950/75 dark:text-sky-200">
                              <Ship size={10} />
                              <span>{isThai ? "ทางเรือ" : "Sea"}</span>
                            </span>
                          ) : row.isSsi && row.transportMode === "truck" ? (
                            <span className="inline-flex items-center gap-1 rounded-[3px] border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-amber-900 dark:border-amber-700 dark:bg-amber-950/75 dark:text-amber-200">
                              <Truck size={10} />
                              <span>{isThai ? "ทางรถ" : "Truck"}</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">-</span>
                          )}
                        </td>

                        {/* Col 4: Remark 2 */}
                        <td className="!px-3 !py-2 !text-left whitespace-nowrap align-middle">
                          {row.remark2Name ? (
                            <span className="font-mono text-[11px] font-semibold text-[#1d2d3e] dark:text-sky-200">
                              {row.remark2Name}
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">-</span>
                          )}
                        </td>

                        {/* Col 5: ประเภทม้วน (GI / HRC from Remark 1) */}
                        <td className="!px-3 !py-2 !text-center whitespace-nowrap align-middle">
                          <span
                            className={`inline-flex min-w-[38px] items-center justify-center rounded-[3px] border px-1.5 py-0.5 font-mono text-[10.5px] font-bold leading-none ${
                              row.coilType === "GI"
                                ? "border-teal-300 bg-teal-100 text-teal-900 dark:border-teal-700 dark:bg-teal-950/75 dark:text-teal-200"
                                : "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800/85 dark:text-slate-200"
                            }`}
                          >
                            {row.coilType}
                          </span>
                        </td>

                        {/* Col 6: จำนวน / Coil */}
                        <td className="!px-3 !py-2 !text-right font-mono font-bold whitespace-nowrap text-[#1d2d3e] tabular-nums align-middle dark:text-white">
                          {formatNumber(row.totalCoils)}
                        </td>

                        {/* Col 7: น้ำหนัก / Ton */}
                        <td className="!px-3 !py-2 !text-right font-mono font-bold whitespace-nowrap text-orange-700 tabular-nums align-middle dark:text-orange-300">
                          {formatTons(row.totalWeightKg)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                  <tr>
                    <td
                      colSpan={5}
                      className="!px-3 !py-2 !text-right text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100"
                    >
                      {isThai
                        ? `รวมทั้งหมด (${summary.dailyPlan.length} วันส่งมอบ)`
                        : `Grand Total (${summary.dailyPlan.length} Dates)`}
                    </td>
                    <td className="!px-3 !py-2 !text-right font-mono text-[12px] font-bold whitespace-nowrap text-[#1d2d3e] tabular-nums dark:text-white">
                      {formatNumber(summary.totalPlannedCoils)}
                    </td>
                    <td className="!px-3 !py-2 !text-right font-mono text-[12px] font-bold whitespace-nowrap text-orange-700 tabular-nums dark:text-orange-300">
                      {formatTons(summary.totalPlannedWeightKg)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* ================================================================= */}
          {/* 3.5 Vendor Inbound Receiving & Remaining Progress Panel           */}
          {/* ================================================================= */}
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                <PackageCheck size={14} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                <h3 className="text-[12px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-white truncate">
                  {isThai ? (
                    <>
                      <span className="sm:hidden">สรุป Vendor ({vendorProgress.rows.length})</span>
                      <span className="hidden sm:inline">
                        สรุปรายการรับเข้า Inbound และยอดคงเหลือแยกตาม Vendor ({vendorProgress.rows.length} รายการ)
                      </span>
                    </>
                  ) : (
                    `Vendor Inbound Receiving & Remaining Summary (${vendorProgress.rows.length} Groups)`
                  )}
                </h3>
                <span className="hidden sm:inline text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                  {isThai ? "· คลิกแถวเพื่อกรองรายการด้านล่าง" : "· Click a row to filter details"}
                </span>
              </div>

              {/* Compact Date Range Filter */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 sm:gap-1.5 w-full sm:w-auto">
                <div className="flex flex-nowrap items-center gap-1 sm:gap-1.5 w-full sm:w-auto min-w-0">
                  <span className="shrink-0 whitespace-nowrap text-[10.5px] sm:text-[11px] font-semibold text-[#4a5568] dark:text-slate-300">
                    {isThai ? "ช่วงวันที่:" : "Dates:"}
                  </span>
                  <input
                    type="date"
                    value={vendorDateFrom}
                    min={vendorProgress.minDateYmd || undefined}
                    max={vendorProgress.maxDateYmd || undefined}
                    onChange={(e) => setVendorDateFrom(e.target.value)}
                    aria-label={isThai ? "วันที่เริ่มต้น (สรุปตาม Vendor)" : "Vendor summary start date"}
                    className="min-w-0 flex-1 sm:flex-initial h-[26px] rounded-[4px] border border-[#b9c9d2] bg-white px-1.5 sm:px-2 font-mono !text-[10.5px] sm:!text-[11px] font-semibold text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]"
                  />
                  <span className="shrink-0 text-[10.5px] sm:text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400">
                    –
                  </span>
                  <input
                    type="date"
                    value={vendorDateTo}
                    min={vendorProgress.minDateYmd || undefined}
                    max={vendorProgress.maxDateYmd || undefined}
                    onChange={(e) => setVendorDateTo(e.target.value)}
                    aria-label={isThai ? "วันที่สิ้นสุด (สรุปตาม Vendor)" : "Vendor summary end date"}
                    className="min-w-0 flex-1 sm:flex-initial h-[26px] rounded-[4px] border border-[#b9c9d2] bg-white px-1.5 sm:px-2 font-mono !text-[10.5px] sm:!text-[11px] font-semibold text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]"
                  />
                </div>
                {(vendorDateFrom || vendorDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setVendorDateFrom("");
                      setVendorDateTo("");
                    }}
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    <RotateCcw size={11} />
                    <span>{isThai ? "ล้างช่วงวันที่" : "Clear Dates"}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table
                className="w-full border-collapse text-left text-[11.5px]"
                data-testid="vendor-receiving-progress-table"
              >
                <thead className="border-b border-[#d9e0e5] bg-[#f2f5f7] dark:border-[#1e3a5f] dark:bg-[#0a162b]">
                  <tr>
                    <th className="!px-3 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      Vendor
                    </th>
                    <th className="!px-3 !py-2 !text-right font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "แจ้งเข้าทั้งหมด (Coil / Ton)" : "Planned (Coil / Ton)"}
                    </th>
                    <th className="!px-3 !py-2 !text-right font-bold whitespace-nowrap text-[#107e3e] dark:text-emerald-400">
                      {isThai ? "รับเข้าแล้ว (Coil / Ton)" : "Received (Coil / Ton)"}
                    </th>
                    <th className="!px-3 !py-2 !text-right font-bold whitespace-nowrap text-orange-700 dark:text-orange-300">
                      {isThai ? "คงเหลือค้างรับ (Coil / Ton)" : "Remaining (Coil / Ton)"}
                    </th>
                    <th className="!px-3 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "ความคืบหน้า" : "Progress"}
                    </th>
                    <th className="!px-3 !py-2 !text-center font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "สถานะ" : "Status"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                  {vendorProgress.rows.map((v) => {
                    const targetTransport =
                      v.isSsi && v.transportMode === "sea"
                        ? "SEA_ALL"
                        : v.isSsi && v.transportMode === "truck"
                        ? "TRUCK"
                        : "ALL";
                    const isVendorSelected =
                      selectedVendorFilter === v.vendorName &&
                      selectedTransportFilter === targetTransport;
                    const toggleVendorRowFilter = () => {
                      if (isVendorSelected) {
                        setSelectedVendorFilter("ALL");
                        setSelectedTransportFilter("ALL");
                      } else {
                        setSelectedVendorFilter(v.vendorName);
                        setSelectedDateFilter("ALL");
                        setSelectedTransportFilter(targetTransport);
                        setSelectedCoilTypeFilter("ALL");
                      }
                      setCurrentPage(1);
                    };
                    const barColor =
                      v.status === "completed"
                        ? "bg-emerald-500"
                        : v.status === "partial"
                        ? "bg-[#087eaf] dark:bg-sky-400"
                        : "bg-slate-300 dark:bg-slate-700";

                    return (
                      <tr
                        key={v.vendorKey}
                        onClick={toggleVendorRowFilter}
                        className={`cursor-pointer transition-colors ${
                          isVendorSelected
                            ? "bg-orange-50/80 dark:bg-orange-950/35"
                            : "hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                        }`}
                      >
                        {/* Col 1: Vendor (with SSI Sea/Truck split badge) */}
                        <td className="!px-3 !py-2 !text-left align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleVendorRowFilter();
                              }}
                              aria-pressed={isVendorSelected}
                              className="text-left !text-[11.5px] font-semibold text-[#1d2d3e] hover:text-orange-600 dark:text-white dark:hover:text-orange-300 cursor-pointer"
                            >
                              {v.vendorName}
                            </button>
                            {v.isSsi && v.transportMode === "sea" && (
                              <span className="inline-flex items-center gap-1 rounded-[3px] border border-sky-300 bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-sky-900 dark:border-sky-700 dark:bg-sky-950/75 dark:text-sky-200">
                                <Ship size={10} />
                                <span>{isThai ? "ทางเรือ" : "Sea"}</span>
                              </span>
                            )}
                            {v.isSsi && v.transportMode === "truck" && (
                              <span className="inline-flex items-center gap-1 rounded-[3px] border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-900 dark:border-amber-700 dark:bg-amber-950/75 dark:text-amber-200">
                                <Truck size={10} />
                                <span>{isThai ? "ทางรถ" : "Truck"}</span>
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Col 2: แจ้งเข้าทั้งหมด */}
                        <td className="!px-3 !py-2 text-right whitespace-nowrap align-middle tabular-nums">
                          <div className="font-mono font-bold text-[#1d2d3e] dark:text-white">
                            {formatNumber(v.plannedCoils)}{" "}
                            <span className="font-sans text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                              {isThai ? "ม้วน" : "c"}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                            {formatTons(v.plannedWeightKg)} {isThai ? "ตัน" : "T"}
                          </div>
                        </td>

                        {/* Col 3: รับเข้าแล้ว */}
                        <td className="!px-3 !py-2 text-right whitespace-nowrap align-middle tabular-nums">
                          <div
                            className={`font-mono font-bold ${
                              v.receivedCoils > 0
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : "text-slate-400 dark:text-slate-500"
                            }`}
                          >
                            {formatNumber(v.receivedCoils)}{" "}
                            <span className="font-sans text-[10.5px] font-medium opacity-80">
                              {isThai ? "ม้วน" : "c"}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                            {formatTons(v.receivedWeightKg)} {isThai ? "ตัน" : "T"}
                          </div>
                        </td>

                        {/* Col 4: คงเหลือค้างรับ */}
                        <td className="!px-3 !py-2 text-right whitespace-nowrap align-middle tabular-nums">
                          <div
                            className={`font-mono font-bold ${
                              v.pendingCoils > 0
                                ? "text-orange-700 dark:text-orange-300"
                                : "text-[#107e3e] dark:text-emerald-400"
                            }`}
                          >
                            {formatNumber(v.pendingCoils)}{" "}
                            <span className="font-sans text-[10.5px] font-medium opacity-80">
                              {isThai ? "ม้วน" : "c"}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                            {formatTons(v.pendingWeightKg)} {isThai ? "ตัน" : "T"}
                          </div>
                        </td>

                        {/* Col 5: ความคืบหน้า */}
                        <td className="w-[155px] !px-3 !py-2 align-middle">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e5eaee] dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full transition-all ${barColor}`}
                                style={{ width: `${Math.min(100, Math.max(0, v.completionPct))}%` }}
                              />
                            </div>
                            <span className="w-10 text-right font-mono text-[11px] font-bold text-[#1d2d3e] tabular-nums dark:text-slate-200">
                              {v.completionPct.toFixed(1)}%
                            </span>
                          </div>
                        </td>

                        {/* Col 6: สถานะ */}
                        <td className="!px-3 !py-2 text-center whitespace-nowrap align-middle">
                          {v.status === "completed" ? (
                            <span className="inline-flex items-center gap-1 rounded-[3px] border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/75 dark:text-emerald-200">
                              <CheckCircle2 size={10} />
                              <span>{isThai ? "รับครบแล้ว" : "Completed"}</span>
                            </span>
                          ) : v.status === "partial" ? (
                            <span className="inline-flex items-center rounded-[3px] border border-sky-300 bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-sky-900 dark:border-sky-700 dark:bg-sky-950/75 dark:text-sky-200">
                              {isThai ? "กำลังรับเข้า" : "In Progress"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-[3px] border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-900 dark:border-amber-700 dark:bg-amber-950/75 dark:text-amber-200">
                              {isThai ? "รอรับเข้า" : "Pending"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {vendorProgress.rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-6 text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                      >
                        {isThai
                          ? "ไม่พบข้อมูลแผน Inbound ในช่วงวันที่ที่เลือก"
                          : "No inbound plans found in the selected date range"}
                      </td>
                    </tr>
                  )}
                </tbody>
                {vendorProgress.rows.length > 0 && (
                  <tfoot className="border-t-2 border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                    <tr>
                      <td className="!px-3 !py-2 !text-left text-[11.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                        {isThai
                          ? `รวมทั้งหมด (${vendorProgress.rows.length} รายการ)`
                          : `Grand Total (${vendorProgress.rows.length} Groups)`}
                      </td>
                      <td className="!px-3 !py-2 text-right whitespace-nowrap tabular-nums">
                        <div className="font-mono text-[12px] font-bold text-[#1d2d3e] dark:text-white">
                          {formatNumber(vendorProgress.totalPlannedCoils)}{" "}
                          <span className="font-sans text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                            {isThai ? "ม้วน" : "c"}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                          {formatTons(vendorProgress.totalPlannedWeightKg)}{" "}
                          {isThai ? "ตัน" : "T"}
                        </div>
                      </td>
                      <td className="!px-3 !py-2 text-right whitespace-nowrap tabular-nums">
                        <div className="font-mono text-[12px] font-bold text-[#107e3e] dark:text-emerald-400">
                          {formatNumber(vendorProgress.totalReceivedCoils)}{" "}
                          <span className="font-sans text-[10.5px] font-medium opacity-80">
                            {isThai ? "ม้วน" : "c"}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                          {formatTons(vendorProgress.totalReceivedWeightKg)}{" "}
                          {isThai ? "ตัน" : "T"}
                        </div>
                      </td>
                      <td className="!px-3 !py-2 text-right whitespace-nowrap tabular-nums">
                        <div className="font-mono text-[12px] font-bold text-orange-700 dark:text-orange-300">
                          {formatNumber(vendorProgress.totalPendingCoils)}{" "}
                          <span className="font-sans text-[10.5px] font-medium opacity-80">
                            {isThai ? "ม้วน" : "c"}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                          {formatTons(vendorProgress.totalPendingWeightKg)}{" "}
                          {isThai ? "ตัน" : "T"}
                        </div>
                      </td>
                      <td className="!px-3 !py-2 align-middle">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e5eaee] dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(0, vendorProgress.overallCompletionPct)
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-[11px] font-bold text-[#1d2d3e] tabular-nums dark:text-white">
                            {vendorProgress.overallCompletionPct.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="!px-3 !py-2 text-center font-mono text-[10.5px] font-semibold text-[#6a6d70] tabular-nums dark:text-slate-400">
                        {vendorDateFrom || vendorDateTo
                          ? `${vendorDateFrom ? formatYmdToThaiDisplay(vendorDateFrom) : "..."} – ${
                              vendorDateTo ? formatYmdToThaiDisplay(vendorDateTo) : "..."
                            }`
                          : isThai
                          ? "ทุกวัน"
                          : "All Dates"}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>

          {/* ================================================================= */}
          {/* 4. SAP ZMMR010 Detailed Inbound Table Panel (10 Rows / Page)      */}
          {/* ================================================================= */}
          <section className={FIORI_PANEL}>
            {/* Panel Header (Matches TransportOperations Table Panel Header) */}
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <FileSpreadsheet size={14} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                <h3 className="text-[12px] sm:text-[12.5px] font-bold text-[#1d2d3e] dark:text-white truncate">
                  {isThai ? (
                    <>
                      <span className="sm:hidden">แผนเข้า (ZMMR010)</span>
                      <span className="hidden sm:inline">รายการแผนแจ้งเข้าเหล็กม้วน (SAP ZMMR010)</span>
                    </>
                  ) : (
                    "SAP ZMMR010 Inbound Coil List"
                  )}
                </h3>
                <span className="font-mono text-[11px] sm:text-[11.5px] font-semibold text-[#6a6d70] tabular-nums dark:text-slate-400 shrink-0">
                  ({formatNumber(filteredItems.length)}/{formatNumber(summary.enrichedItems.length)})
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-[11.5px] font-semibold text-[#4a5568] tabular-nums dark:text-slate-300">
                  {isThai ? "น้ำหนักรวม:" : "Weight:"}{" "}
                  <strong className="font-mono text-orange-700 dark:text-orange-300">
                    {formatTons(filteredWeightKg)} {isThai ? "ตัน" : "T"}
                  </strong>
                </span>
                {hasActiveTableFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    <RotateCcw size={11} className="shrink-0" />
                    <span>{isThai ? "ล้างตัวกรอง" : "Reset"}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Uniform 30px Compact Filter Toolbar (Matches TransportOperations) */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 border-b border-[#d9e0e5] bg-white px-2 py-1.5 sm:px-3.5 sm:py-2 dark:border-[#1e3a5f] dark:bg-[#0f1d36]">
              <div className="relative w-full sm:w-auto sm:min-w-[200px] sm:flex-1 sm:max-w-[300px]">
                <Search
                  size={13}
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#6a6d70] dark:text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isThai
                      ? isMobileViewport
                        ? "ค้นหา Coil, ผู้ขาย, PO, Material..."
                        : "ค้นหา Coil, ผู้ขาย, PO, Material, Remark 2..."
                      : "Search Coil, Vendor, PO, Remark 2..."
                  }
                  className={`${FIORI_CONTROL_INPUT} w-full pl-8 !h-[28px] sm:!h-[30px] !text-[11px] sm:!text-[11.5px]`}
                />
              </div>

              <div className="grid grid-cols-2 gap-1 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center sm:gap-1.5">
                <Filter size={12} className="hidden sm:block shrink-0 text-[#6a6d70] dark:text-slate-400" />
                <select
                  value={selectedDateFilter}
                  onChange={(e) => setSelectedDateFilter(e.target.value)}
                  aria-label={isThai ? "กรองตามวันที่แจ้งเข้า" : "Filter by delivery date"}
                  className={`${FIORI_CONTROL_SELECT} min-w-0 w-full sm:w-auto !h-[28px] sm:!h-[30px] !px-1.5 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                >
                  <option value="ALL">
                    {isThai
                      ? isMobileViewport
                        ? "ทุกวันที่"
                        : "ทุกวันที่แจ้งเข้า"
                      : "All Dates"}
                  </option>
                  {summary.dailyPlan.map((d) => (
                    <option key={d.delivDateYmd} value={d.delivDateYmd}>
                      {d.delivDateDisplay} ({d.totalCoils})
                    </option>
                  ))}
                </select>

                <select
                  value={selectedVendorFilter}
                  onChange={(e) => setSelectedVendorFilter(e.target.value)}
                  aria-label={isThai ? "กรองตามผู้ขาย" : "Filter by vendor"}
                  className={`${FIORI_CONTROL_SELECT} min-w-0 w-full sm:w-auto sm:max-w-[200px] !h-[28px] sm:!h-[30px] !px-1.5 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                >
                  <option value="ALL">
                    {isThai
                      ? isMobileViewport
                        ? "ทุกผู้ขาย"
                        : "ทุกผู้ขาย (Vendor)"
                      : "All Vendors"}
                  </option>
                  {vendorOptions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>

                {summary.ssiTransportSummary.totalCoils > 0 && (
                  <select
                    value={selectedTransportFilter}
                    onChange={(e) => setSelectedTransportFilter(e.target.value)}
                    aria-label={isThai ? "กรองตามประเภทขนส่ง สหวิริยา" : "Filter by SSI transport mode"}
                    className={`${FIORI_CONTROL_SELECT} min-w-0 w-full sm:w-auto sm:max-w-[195px] !h-[28px] sm:!h-[30px] !px-1.5 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                  >
                    <option value="ALL">
                      {isThai
                        ? isMobileViewport
                          ? "ทุกขนส่ง"
                          : "ทุกประเภทขนส่ง"
                        : "All Transport"}
                    </option>
                    {summary.ssiTransportSummary.seaTotalCoils > 0 && (
                      <option value="SEA_ALL">
                        {isThai
                          ? `ทางเรือ ทั้งหมด (${summary.ssiTransportSummary.seaTotalCoils})`
                          : `Sea All (${summary.ssiTransportSummary.seaTotalCoils})`}
                      </option>
                    )}
                    {summary.ssiTransportSummary.seaGroupsByRemark2.map((g) => (
                      <option key={`SEA::${g.remark2Name}`} value={`SEA::${g.remark2Name}`}>
                        {isThai
                          ? `ทางเรือ · ${g.remark2Name} (${g.totalCoils})`
                          : `Sea · ${g.remark2Name} (${g.totalCoils})`}
                      </option>
                    ))}
                    {summary.ssiTransportSummary.truckTotalCoils > 0 && (
                      <option value="TRUCK">
                        {isThai
                          ? `ทางรถ (${summary.ssiTransportSummary.truckTotalCoils})`
                          : `Truck (${summary.ssiTransportSummary.truckTotalCoils})`}
                      </option>
                    )}
                  </select>
                )}

                <select
                  value={selectedCoilTypeFilter}
                  onChange={(e) =>
                    setSelectedCoilTypeFilter(e.target.value as "ALL" | InboundCoilType)
                  }
                  aria-label={isThai ? "กรองตามประเภทม้วน" : "Filter by coil type"}
                  className={`${FIORI_CONTROL_SELECT} min-w-0 w-full sm:w-auto !h-[28px] sm:!h-[30px] !px-1.5 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                >
                  <option value="ALL">
                    {isThai
                      ? isMobileViewport
                        ? "ทุกประเภท"
                        : "ทุกประเภทม้วน"
                      : "All Coil Types"}
                  </option>
                  <option value="GI">GI</option>
                  <option value="HRC">HRC</option>
                </select>

                <select
                  value={selectedArrivalFilter}
                  onChange={(e) =>
                    setSelectedArrivalFilter(
                      e.target.value as "ALL" | "pending" | "received"
                    )
                  }
                  aria-label={isThai ? "กรองตามสถานะรับเข้า" : "Filter by arrival status"}
                  className={`${FIORI_CONTROL_SELECT} col-span-2 sm:col-span-1 min-w-0 w-full sm:w-auto !h-[28px] sm:!h-[30px] !px-1.5 sm:!px-2.5 !text-[10.5px] sm:!text-[11.5px]`}
                >
                  <option value="ALL">{isThai ? "ทุกสถานะ" : "All Status"}</option>
                  <option value="pending">{isThai ? "รอรับเข้าเท่านั้น" : "Pending Only"}</option>
                  <option value="received">{isThai ? "รับเข้าคลังแล้ว" : "Already Received"}</option>
                </select>
              </div>
            </div>

            {/* Compact Data Table (10 Rows Per Page + 5 Orange Key Columns, No Door Column) */}
            <div className="overflow-x-auto">
              <table
                className="w-full border-collapse text-left text-[11.5px]"
                data-testid="zmmr010-detail-table"
              >
                <thead className="border-b border-[#d9e0e5] bg-[#f2f5f7] dark:border-[#1e3a5f] dark:bg-[#0a162b]">
                  <tr>
                    <th className="!px-2 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      #
                    </th>
                    <th className="!px-2.5 !py-2 !text-left font-bold whitespace-nowrap !bg-orange-100/90 !text-orange-900 border-b-2 border-orange-400 dark:!bg-orange-950/75 dark:!text-orange-200 dark:border-orange-500">
                      Deliv. Date
                    </th>
                    <th
                      className="!px-2.5 !py-2 !text-left font-bold whitespace-nowrap !bg-orange-100/90 !text-orange-900 border-b-2 border-orange-400 dark:!bg-orange-950/75 dark:!text-orange-200 dark:border-orange-500"
                      title="Account Number of Vendor or Creditor"
                    >
                      {isThai ? "ผู้ขาย (Vendor)" : "Vendor"}
                    </th>
                    <th className="!px-2.5 !py-2 !text-left font-bold whitespace-nowrap !bg-orange-100/90 !text-orange-900 border-b-2 border-orange-400 dark:!bg-orange-950/75 dark:!text-orange-200 dark:border-orange-500">
                      Coil
                    </th>
                    <th className="!px-2.5 !py-2 !text-right font-bold whitespace-nowrap !bg-orange-100/90 !text-orange-900 border-b-2 border-orange-400 dark:!bg-orange-950/75 dark:!text-orange-200 dark:border-orange-500">
                      GR Weight
                    </th>
                    <th className="!px-2.5 !py-2 !text-left font-bold whitespace-nowrap !bg-orange-100/90 !text-orange-900 border-b-2 border-orange-400 dark:!bg-orange-950/75 dark:!text-orange-200 dark:border-orange-500">
                      {isThai ? "Remark 2 / ขนส่ง" : "Remark 2 / Transport"}
                    </th>
                    <th className="!px-2 !py-2 !text-center font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "ประเภทม้วน" : "Type"}
                    </th>
                    <th className="!px-2.5 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      PO / Item
                    </th>
                    <th className="!px-2.5 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      Material / Short Text
                    </th>
                    <th className="!px-2.5 !py-2 !text-left font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      Remark 1 / Job
                    </th>
                    <th className="!px-2 !py-2 !text-center font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "สถานะ" : "Status"}
                    </th>
                    <th className="!px-2 !py-2 !text-center font-bold whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                      {isThai ? "ลบ" : "Del"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                  {pagination.pageItems.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                    >
                      <td className="!px-2 !py-1.5 font-mono text-[11px] text-[#6a6d70] tabular-nums dark:text-slate-400">
                        {pagination.startIndex + idx}
                      </td>

                      {/* Highlighted 1: Deliv. Date */}
                      <td className="!px-2.5 !py-1.5 font-mono font-bold whitespace-nowrap text-orange-900 tabular-nums !bg-orange-50/55 dark:!bg-orange-950/25 dark:text-orange-200">
                        {formatYmdToThaiDisplay(row.delivDateYmd)}
                      </td>

                      {/* Highlighted 2: Vendor Name (with Coil 00* -> G Steel, HB* -> G J Steel) */}
                      <td
                        className="max-w-[175px] !px-2.5 !py-1.5 !bg-orange-50/55 dark:!bg-orange-950/25"
                        title={`${row.displayVendorName}${row.vendorCode ? ` (${row.vendorCode})` : ""}`}
                      >
                        <div className="truncate font-semibold text-[#1d2d3e] dark:text-white">
                          {row.displayVendorName}
                        </div>
                        {row.vendorCode && (
                          <div className="font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                            {row.vendorCode}
                          </div>
                        )}
                      </td>

                      {/* Highlighted 3: Coil No */}
                      <td className="!px-2.5 !py-1.5 font-mono font-bold whitespace-nowrap text-[#1d2d3e] !bg-orange-50/55 dark:!bg-orange-950/25 dark:text-white">
                        {row.coilNo}
                        {row.heat && (
                          <div className="text-[10px] font-normal text-[#6a6d70] dark:text-slate-400">
                            Heat: {row.heat}
                          </div>
                        )}
                      </td>

                      {/* Highlighted 4: GR Weight */}
                      <td className="!px-2.5 !py-1.5 text-right font-mono font-bold whitespace-nowrap text-[#1d2d3e] tabular-nums !bg-orange-50/55 dark:!bg-orange-950/25 dark:text-white">
                        {formatNumber(row.grWeightKg, 0)}
                        <div className="text-[10px] font-normal text-[#6a6d70] dark:text-slate-400">
                          {formatTons(row.grWeightKg)} T
                        </div>
                      </td>

                      {/* Highlighted 5: Remark 2 / SSI Transport Mode */}
                      <td className="!px-2.5 !py-1.5 font-semibold whitespace-nowrap text-orange-900 !bg-orange-50/55 dark:!bg-orange-950/25 dark:text-orange-200">
                        {row.isSsiVendor && row.transportMode === "sea" ? (
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="inline-flex items-center gap-1 rounded-[3px] border border-sky-300 bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-sky-900 dark:border-sky-700 dark:bg-sky-950/75 dark:text-sky-200">
                              <Ship size={10} />
                              <span>{isThai ? "ทางเรือ" : "Sea"}</span>
                            </span>
                            <span className="font-mono text-[10.5px] font-semibold text-[#1d2d3e] dark:text-slate-200">
                              {row.remark2Name}
                            </span>
                          </div>
                        ) : row.isSsiVendor && row.transportMode === "truck" ? (
                          <span className="inline-flex items-center gap-1 rounded-[3px] border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-900 dark:border-amber-700 dark:bg-amber-950/75 dark:text-amber-200">
                            <Truck size={10} />
                            <span>{isThai ? "ทางรถ" : "Truck"}</span>
                          </span>
                        ) : row.remark2 ? (
                          row.remark2
                        ) : (
                          <span className="font-normal text-slate-400">-</span>
                        )}
                      </td>

                      {/* Coil Type (GI / HRC) */}
                      <td className="!px-2 !py-1.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex min-w-[36px] items-center justify-center rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none ${
                            row.coilType === "GI"
                              ? "border-teal-300 bg-teal-100 text-teal-900 dark:border-teal-700 dark:bg-teal-950/75 dark:text-teal-200"
                              : "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800/85 dark:text-slate-200"
                          }`}
                        >
                          {row.coilType}
                        </span>
                      </td>

                      {/* Supporting: Purch.Doc / Item */}
                      <td className="!px-2.5 !py-1.5 font-mono whitespace-nowrap text-[#4a5568] dark:text-slate-300">
                        {row.purchDoc || "-"}
                        {row.item ? <span className="text-slate-400">/{row.item}</span> : null}
                      </td>

                      {/* Supporting: Material & Short Text */}
                      <td
                        className="max-w-[185px] !px-2.5 !py-1.5"
                        title={`${row.shortText} (${row.material})`}
                      >
                        <div className="truncate text-[#1d2d3e] dark:text-slate-100">
                          {row.shortText || "-"}
                        </div>
                        {row.material && (
                          <div className="truncate font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                            {row.material}
                          </div>
                        )}
                      </td>

                      {/* Supporting: Remark 1 & Job no */}
                      <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                        <div className="text-[#1d2d3e] dark:text-slate-200">
                          {row.remark1 || "-"}
                        </div>
                        {row.jobNo && (
                          <div className="font-mono text-[10px] text-[#087eaf] dark:text-sky-400">
                            {row.jobNo}
                          </div>
                        )}
                      </td>

                      {/* Live Stock Cross-Check Status */}
                      <td className="!px-2 !py-1.5 text-center whitespace-nowrap">
                        {row.arrivalStatus === "pending" ? (
                          <span className="inline-flex items-center rounded-[3px] bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                            {isThai ? "รอรับเข้า" : "Pending"}
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 rounded-[3px] bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                            title={row.matchedStockLocation || ""}
                          >
                            <PackageCheck size={10} />
                            <span>
                              {row.arrivalStatus === "already_in_stock"
                                ? isThai
                                  ? `รับแล้ว (${row.matchedStockLocation || "-"})`
                                  : `In Stock`
                                : isThai
                                ? "จ่ายออกแล้ว"
                                : "Issued"}
                            </span>
                          </span>
                        )}
                      </td>

                      {/* Delete Row */}
                      <td className="!px-2 !py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => void handleDeleteSingleItem(row.id)}
                          aria-label={
                            isThai ? `ลบม้วน ${row.coilNo}` : `Delete coil ${row.coilNo}`
                          }
                          className="inline-flex h-[24px] w-[24px] items-center justify-center rounded-[4px] text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredItems.length === 0 && (
                    <tr>
                      <td
                        colSpan={12}
                        className="px-4 py-8 text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                      >
                        {isThai
                          ? "ไม่พบรายการม้วนที่ตรงกับเงื่อนไขการค้นหา"
                          : "No coils match the current filters"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Compact SAP Fiori Pagination Bar (Nextpage · 10 Rows/Page) */}
            {filteredItems.length > 0 && (
              <div
                className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-1.5 sm:gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-2.5 sm:px-3.5 py-1.5 sm:py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]"
                data-testid="zmmr010-pagination"
              >
                <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
                  <div className="text-[10.5px] sm:text-[11px] font-medium text-[#4a5568] tabular-nums dark:text-slate-300 whitespace-nowrap">
                    {isThai ? (
                      <>
                        <span className="sm:hidden">
                          {`${formatNumber(pagination.startIndex)}–${formatNumber(
                            pagination.endIndex
                          )} / ${formatNumber(
                            pagination.totalItems
                          )} (${DETAIL_PAGE_SIZE}/หน้า)`}
                        </span>
                        <span className="hidden sm:inline">
                          {`แสดง ${formatNumber(pagination.startIndex)}–${formatNumber(
                            pagination.endIndex
                          )} จาก ${formatNumber(
                            pagination.totalItems
                          )} รายการ (${DETAIL_PAGE_SIZE} รายการ/หน้า)`}
                        </span>
                      </>
                    ) : (
                      `Showing ${formatNumber(pagination.startIndex)}–${formatNumber(
                        pagination.endIndex
                      )} of ${formatNumber(pagination.totalItems)} (${DETAIL_PAGE_SIZE}/page)`
                    )}
                  </div>
                  <span className="sm:hidden font-mono text-[10.5px] font-bold text-[#075985] tabular-nums whitespace-nowrap dark:text-sky-300">
                    {isThai
                      ? `หน้า ${pagination.currentPage}/${pagination.totalPages}`
                      : `Page ${pagination.currentPage}/${pagination.totalPages}`}
                  </span>
                </div>

                <nav
                  aria-label={isThai ? "แบ่งหน้าตาราง SAP ZMMR010" : "SAP ZMMR010 pagination"}
                  className="flex flex-nowrap items-center justify-center sm:justify-end gap-1 w-full sm:w-auto overflow-x-auto no-scrollbar"
                >
                  <button
                    type="button"
                    onClick={() => setCurrentPage(1)}
                    disabled={pagination.currentPage <= 1}
                    aria-label={isThai ? "หน้าแรก" : "First page"}
                    className="hidden sm:inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white !text-[11px] font-semibold text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-sky-300 dark:hover:border-sky-400 cursor-pointer"
                  >
                    <ChevronsLeft size={13} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={pagination.currentPage <= 1}
                    className="inline-flex h-[26px] shrink-0 whitespace-nowrap items-center gap-0.5 sm:gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-1.5 sm:px-2 !text-[10.5px] sm:!text-[11px] font-semibold leading-none text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-sky-300 dark:hover:border-sky-400 cursor-pointer"
                  >
                    <ChevronLeft size={12} className="shrink-0" />
                    <span>{isThai ? "ก่อนหน้า" : "Prev"}</span>
                  </button>

                  <div className="flex flex-nowrap items-center gap-0.5 px-0.5 shrink-0">
                    {pageNumbers.map((item, idx) =>
                      item === "ellipsis" ? (
                        <span
                          key={`el-${idx}`}
                          className="px-1 sm:px-1.5 text-[10.5px] sm:text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setCurrentPage(item)}
                          aria-current={item === pagination.currentPage ? "page" : undefined}
                          className={`inline-flex h-[26px] min-w-[24px] sm:min-w-[26px] shrink-0 items-center justify-center rounded-[4px] border px-1 sm:px-1.5 font-mono !text-[10.5px] sm:!text-[11px] font-bold leading-none tabular-nums transition-colors cursor-pointer ${
                            item === pagination.currentPage
                              ? "border-[#087eaf] bg-[#087eaf] text-white"
                              : "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-200 dark:hover:border-sky-400"
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))
                    }
                    disabled={pagination.currentPage >= pagination.totalPages}
                    className="inline-flex h-[26px] shrink-0 whitespace-nowrap items-center gap-0.5 sm:gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-1.5 sm:px-2 !text-[10.5px] sm:!text-[11px] font-semibold leading-none text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-sky-300 dark:hover:border-sky-400 cursor-pointer"
                  >
                    <span>{isThai ? "ถัดไป" : "Next"}</span>
                    <ChevronRight size={12} className="shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentPage(pagination.totalPages)}
                    disabled={pagination.currentPage >= pagination.totalPages}
                    aria-label={isThai ? "หน้าสุดท้าย" : "Last page"}
                    className="hidden sm:inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white !text-[11px] font-semibold text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-sky-300 dark:hover:border-sky-400 cursor-pointer"
                  >
                    <ChevronsRight size={13} />
                  </button>

                  <span className="hidden sm:inline ml-1.5 font-mono text-[11px] font-semibold text-[#4a5568] tabular-nums dark:text-slate-300 whitespace-nowrap">
                    {isThai
                      ? `หน้า ${pagination.currentPage}/${pagination.totalPages}`
                      : `Page ${pagination.currentPage}/${pagination.totalPages}`}
                  </span>
                </nav>
              </div>
            )}
          </section>
        </>
      )}

      {/* ===================================================================== */}
      {/* 5. SAP ZMMR010 Paste Modal                                            */}
      {/* ===================================================================== */}
      {isPasteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={isThai ? "วางข้อมูลแผน Inbound SAP ZMMR010" : "Paste SAP ZMMR010 Plan"}
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-2xl dark:border-[#1e3a5f] dark:bg-[#111e38]">
            {/* Modal Header */}
            <div className={FIORI_PANEL_HEADER}>
              <div>
                <h3 className="flex items-center gap-1.5 text-[13.5px] font-bold text-[#1d2d3e] dark:text-white">
                  <ClipboardPaste size={15} className="text-orange-600 dark:text-orange-400" />
                  <span>
                    {isThai
                      ? "วางข้อมูลแผนแจ้งเข้า SAP ZMMR010 (Vendor Packing List)"
                      : "Paste SAP ZMMR010 (Vendor Packing List)"}
                  </span>
                </h3>
                <p className="mt-0.5 text-[11px] text-[#6a6d70] dark:text-slate-400">
                  {isThai
                    ? "คัดลอกตารางจาก Excel / SAP แล้วกด Ctrl+V วางด้านล่าง (รองรับทั้ง 19 คอลัมน์และ Remark 2 แบบขึ้นบรรทัดใหม่)"
                    : "Copy table rows directly from SAP ZMMR010 or Excel and press Ctrl+V below."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPasteModalOpen(false)}
                aria-label={isThai ? "ปิดหน้าต่าง" : "Close modal"}
                className="flex h-[28px] w-[28px] items-center justify-center rounded-[4px] text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={7}
                placeholder={
                  isThai
                    ? "Status\tDeliv. Date\tPurch.Doc.\tItem\tVendor\tAccount Number of Vendor or Creditor\tMaterial\tShort Text\tHeat\tCoil\tGR Weight\tCount.\tRemark 1\tRemark 2..."
                    : "Paste tab-separated or CSV rows from SAP ZMMR010 here..."
                }
                aria-label={isThai ? "ช่องวางข้อมูล SAP ZMMR010" : "SAP ZMMR010 paste area"}
                className="w-full rounded-[4px] border border-[#b9c9d2] bg-[#fafcfd] p-2.5 font-mono !text-[11.5px] text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#091322] dark:text-slate-100"
              />

              {/* Import Mode Selector */}
              <div className="flex flex-wrap items-center gap-3 text-[11.5px]">
                <span className="font-bold text-[#32363a] dark:text-slate-200">
                  {isThai ? "รูปแบบการนำเข้า:" : "Import Mode:"}
                </span>
                {(
                  [
                    {
                      id: "merge",
                      th: "ผสานกับแผนเดิม (อัปเดตม้วนซ้ำ)",
                      en: "Merge with existing",
                    },
                    {
                      id: "replace_dates",
                      th: "แทนที่เฉพาะวันที่ที่มีในข้อมูลนี้",
                      en: "Replace matching dates",
                    },
                    {
                      id: "replace_all",
                      th: "ล้างแผนเดิมทั้งหมดแล้วนำเข้าใหม่",
                      en: "Replace entire plan",
                    },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.id}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-[#32363a] dark:text-slate-300"
                  >
                    <input
                      type="radio"
                      name="zmmr010_import_mode"
                      checked={importMode === opt.id}
                      onChange={() => setImportMode(opt.id)}
                      className="text-orange-600 focus:ring-orange-500"
                    />
                    <span className="font-semibold">{isThai ? opt.th : opt.en}</span>
                  </label>
                ))}
              </div>

              {/* Live Parse Preview */}
              {pastePreview && (
                <div className="space-y-2 rounded-[5px] border border-[#d9e0e5] bg-[#f7f9fb] p-2.5 dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                  <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-bold">
                    <span className="rounded-[4px] bg-emerald-100 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                      {isThai
                        ? `อ่านได้ ${formatNumber(pastePreview.items.length)} ม้วน`
                        : `Parsed ${formatNumber(pastePreview.items.length)} coils`}
                    </span>
                    <span className="rounded-[4px] bg-orange-100 px-2 py-0.5 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200">
                      {pastePreview.datesDetected.length} {isThai ? "วันส่งมอบ" : "dates"} (
                      {pastePreview.datesDetected.map(formatYmdToThaiDisplay).join(", ")})
                    </span>
                    <span className="font-mono text-[#1d2d3e] tabular-nums dark:text-slate-200">
                      {formatTons(pastePreview.totalWeightKg)} {isThai ? "ตัน" : "Tons"}
                    </span>
                  </div>

                  {pastePreview.warnings.length > 0 && (
                    <div className="space-y-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                      {pastePreview.warnings.map((w, idx) => (
                        <div key={idx}>• {w}</div>
                      ))}
                    </div>
                  )}

                  {pastePreview.items.length > 0 && (
                    <div className="max-h-[200px] overflow-x-auto rounded-[4px] border border-[#d9e0e5] bg-white dark:border-[#1e3a5f] dark:bg-[#111e38]">
                      <table className="w-full border-collapse text-[11px]">
                        <thead className="sticky top-0 bg-orange-100/80 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200">
                          <tr>
                            <th className="!px-2 !py-1.5 text-left">Deliv. Date</th>
                            <th className="!px-2 !py-1.5 text-left">Vendor Name</th>
                            <th className="!px-2 !py-1.5 text-left">Coil</th>
                            <th className="!px-2 !py-1.5 text-right">GR Weight</th>
                            <th className="!px-2 !py-1.5 text-left">
                              {isThai ? "Remark 2 / ขนส่ง" : "Remark 2 / Transport"}
                            </th>
                            <th className="!px-2 !py-1.5 text-left">Short Text</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                          {pastePreview.items.slice(0, 8).map((row) => {
                            const transport = resolveInboundTransportInfo(row.vendorName, row.remark2);
                            return (
                              <tr key={row.id}>
                                <td className="!px-2 !py-1 font-mono font-bold whitespace-nowrap">
                                  {formatYmdToThaiDisplay(row.delivDateYmd)}
                                </td>
                                <td className="max-w-[190px] truncate !px-2 !py-1 font-semibold">
                                  {row.vendorName}
                                </td>
                                <td className="!px-2 !py-1 font-mono font-bold whitespace-nowrap">
                                  {row.coilNo}
                                </td>
                                <td className="!px-2 !py-1 text-right font-mono whitespace-nowrap tabular-nums">
                                  {formatNumber(row.grWeightKg, 0)}
                                </td>
                                <td className="!px-2 !py-1 whitespace-nowrap">
                                  {transport.isSsi && transport.transportMode === "sea" ? (
                                    <span className="inline-flex items-center gap-1 text-[10.5px]">
                                      <span className="inline-flex items-center gap-0.5 rounded-[3px] bg-sky-100 px-1.5 py-0.5 font-bold leading-none text-sky-900 dark:bg-sky-950/70 dark:text-sky-200">
                                        <Ship size={10} />
                                        {isThai ? "ทางเรือ" : "Sea"}
                                      </span>
                                      <span className="font-mono font-semibold">
                                        {transport.remark2Name}
                                      </span>
                                    </span>
                                  ) : transport.isSsi && transport.transportMode === "truck" ? (
                                    <span className="inline-flex items-center gap-0.5 rounded-[3px] bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">
                                      <Truck size={10} />
                                      {isThai ? "ทางรถ" : "Truck"}
                                    </span>
                                  ) : (
                                    row.remark2 || "-"
                                  )}
                                </td>
                                <td className="max-w-[190px] truncate !px-2 !py-1 text-slate-500">
                                  {row.shortText}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {pastePreview.items.length > 8 && (
                        <div className="border-t border-[#e5eaee] bg-[#f7f9fb] px-2 py-1 text-[10.5px] text-[#6a6d70] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-400">
                          {isThai
                            ? `... และอีก ${pastePreview.items.length - 8} รายการ`
                            : `... and ${pastePreview.items.length - 8} more rows`}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <button
                type="button"
                onClick={() => setIsPasteModalOpen(false)}
                className={FIORI_BTN_SECONDARY}
              >
                {isThai ? "ยกเลิก" : "Cancel"}
              </button>
              <button
                type="button"
                disabled={!pastePreview || pastePreview.items.length === 0 || isSaving}
                onClick={() => void handleConfirmPasteImport()}
                className={FIORI_BTN_ORANGE}
              >
                <CheckCircle2 size={13} />
                <span>
                  {isThai
                    ? `ยืนยันนำเข้าแผน Inbound${
                        pastePreview && pastePreview.items.length > 0
                          ? ` (${formatNumber(pastePreview.items.length)} ม้วน)`
                          : ""
                      }`
                    : `Import Plan${
                        pastePreview && pastePreview.items.length > 0
                          ? ` (${formatNumber(pastePreview.items.length)} coils)`
                          : ""
                      }`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
