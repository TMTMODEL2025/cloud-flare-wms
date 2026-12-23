import React, { useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  MapPin,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  RmStagingItem,
  RmStagingItemProgress,
  RmStagingOrder,
  RmStockRecord,
  RmTransactionRecord,
  clearRmStagingOrdersFromCloud,
  deleteRmStagingOrderFromCloud,
  resolveRmStagingItemProgress,
  saveRmStagingOrderToCloud,
  saveRmStagingOrdersBatchToCloud,
} from "../services/rmDataService";
import { formatNowTimestamp } from "../services/coilDataService";
import { showToast } from "../utils/swalUtils";

interface RmStagingPlanTabProps {
  rmStagingOrders: RmStagingOrder[];
  rmStock: RmStockRecord[];
  rmTransactions?: RmTransactionRecord[];
  isThai: boolean;
  playBeep: (type: "success" | "warning" | "error") => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

export interface ParsedRmPlanRow {
  planStatus: string;
  productionOrder: string;
  machine: string;
  rawMaterial: string;
  batch: string;
  thickness: string;
  width: string;
  length: string;
  qty: number;
  weightKg: number;
  grade: string;
  qualityGrade: string;
  salesOrder: string;
  salesItem: string;
  customerFor: string;
}

const FIORI_PANEL =
  "bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
const FIORI_LABEL =
  "flex items-center gap-1 text-[11px] font-semibold text-[#32363a] dark:text-slate-200 leading-tight";
const FIORI_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_SUCCESS = `${FIORI_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0d6933] hover:border-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-700`;
const FIORI_BTN_DANGER_GHOST = `${FIORI_BTN_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;
const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_SEARCH_INPUT =
  "w-full h-[30px] pl-7 pr-2.5 rounded-[4px] !text-[11.5px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8] transition-colors";
const FIORI_SELECT_COMPACT =
  "h-[26px] px-2 rounded-[4px] !text-[11px] font-semibold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8] cursor-pointer";

/**
 * Quote-aware TSV / CSV grid parser so multi-line Excel headers like "Production\norder"
 * stay inside a single cell when pasted directly from Excel.
 */
function parseDelimitedGrid(rawText: string): string[][] {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (!normalized.trim()) return [];

  const delimiter = normalized.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.replace(/[\r\n\t]+/g, " ").trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.replace(/[\r\n\t]+/g, " ").trim());
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.replace(/[\r\n\t]+/g, " ").trim());
    rows.push(row);
  }
  return rows;
}

function formatExcelCell(cell: unknown): string {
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
}

function parsePlanNumber(raw: string): number {
  const cleaned = String(raw || "").replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parses RM Steel Sheet Production Plan table (Excel / TSV / CSV):
 * Status | Production order | Machine | Raw Material | Batch no. | หนา | กว้าง | ยาว |
 * จำนวน | น้ำหนัก | Grade | ชั้นคุณภาพ | Sales Order | Item | For
 */
function parseRmProductionPlanRows(rawText: string): ParsedRmPlanRow[] {
  const grid = parseDelimitedGrid(rawText);
  if (grid.length === 0) return [];

  type HeaderKey =
    | "planStatus"
    | "productionOrder"
    | "machine"
    | "rawMaterial"
    | "batch"
    | "thickness"
    | "width"
    | "length"
    | "qty"
    | "weight"
    | "grade"
    | "qualityGrade"
    | "salesOrder"
    | "salesItem"
    | "customerFor";

  let headerMap: Partial<Record<HeaderKey, number>> | null = null;
  let dataStartRow = 0;

  // Scan first 15 rows to locate the header row (e.g. Row 3 in Excel template)
  const scanLimit = Math.min(grid.length, 15);
  for (let r = 0; r < scanLimit; r++) {
    const cols = grid[r];
    const candidate: Partial<Record<HeaderKey, number>> = {};

    cols.forEach((rawCell, idx) => {
      const c = rawCell.toLowerCase().replace(/\s+/g, " ").trim();
      const compact = c.replace(/[^a-z0-9ก-๙]/g, "");
      if (!c) return;

      if (c === "status" || c === "สถานะ") {
        if (candidate.planStatus === undefined) candidate.planStatus = idx;
      } else if (
        c.includes("production order") ||
        compact === "productionorder" ||
        c.includes("prod order") ||
        c.includes("ใบสั่งผลิต")
      ) {
        candidate.productionOrder = idx;
      } else if (c === "machine" || c === "m/c" || c.includes("เครื่อง")) {
        candidate.machine = idx;
      } else if (
        c.includes("raw material") ||
        compact === "rawmaterial" ||
        (c.includes("material") && !c.includes("desc")) ||
        c.includes("วัตถุดิบ")
      ) {
        candidate.rawMaterial = idx;
      } else if (c.includes("batch") || c.includes("แบทช์")) {
        candidate.batch = idx;
      } else if (c.includes("หนา") || c.includes("thick")) {
        candidate.thickness = idx;
      } else if (c.includes("กว้าง") || c.includes("width")) {
        candidate.width = idx;
      } else if (c.includes("ยาว") || c.includes("length")) {
        candidate.length = idx;
      } else if (c.includes("จำนวน") || c === "qty" || c.includes("quantity")) {
        candidate.qty = idx;
      } else if (c.includes("น้ำหนัก") || c.includes("weight")) {
        candidate.weight = idx;
      } else if (c === "grade" || c === "เกรด") {
        candidate.grade = idx;
      } else if (c.includes("ชั้นคุณภาพ") || c.includes("quality")) {
        candidate.qualityGrade = idx;
      } else if (
        c.includes("sales order") ||
        compact === "salesorder" ||
        c.includes("sales doc") ||
        c === "so"
      ) {
        candidate.salesOrder = idx;
      } else if (c === "item" || c.includes("sales item")) {
        candidate.salesItem = idx;
      } else if (c === "for" || c.includes("ลูกค้า") || c.includes("customer")) {
        candidate.customerFor = idx;
      }
    });

    if (Object.keys(candidate).length >= 3 && (candidate.productionOrder !== undefined || candidate.batch !== undefined)) {
      headerMap = candidate;
      dataStartRow = r + 1;
      break;
    }
  }

  const results: ParsedRmPlanRow[] = [];

  for (let r = dataStartRow; r < grid.length; r++) {
    const cols = grid[r];
    if (!cols || cols.every((c) => !c.trim())) continue;

    let planStatus = "";
    let productionOrder = "";
    let machine = "";
    let rawMaterial = "";
    let batch = "";
    let thickness = "";
    let width = "";
    let length = "";
    let qtyRaw = "";
    let weightRaw = "";
    let grade = "";
    let qualityGrade = "";
    let salesOrder = "";
    let salesItem = "";
    let customerFor = "";

    if (headerMap) {
      const get = (k: HeaderKey) => {
        const idx = headerMap![k];
        return idx !== undefined && cols[idx] !== undefined ? cols[idx].trim() : "";
      };
      planStatus = get("planStatus");
      productionOrder = get("productionOrder");
      machine = get("machine");
      rawMaterial = get("rawMaterial");
      batch = get("batch");
      thickness = get("thickness");
      width = get("width");
      length = get("length");
      qtyRaw = get("qty");
      weightRaw = get("weight");
      grade = get("grade");
      qualityGrade = get("qualityGrade");
      salesOrder = get("salesOrder");
      salesItem = get("salesItem");
      customerFor = get("customerFor");
    } else {
      // Headerless paste fallback: detect whether col 0 is empty Status column or Production Order
      const hasLeadingStatus =
        cols.length >= 15 ||
        (cols[0] === "" && /^\d{6,}$/.test((cols[1] || "").trim()));
      const offset = hasLeadingStatus ? 1 : 0;
      planStatus = hasLeadingStatus ? (cols[0] || "").trim() : "";
      productionOrder = (cols[offset] || "").trim();
      machine = (cols[offset + 1] || "").trim();
      rawMaterial = (cols[offset + 2] || "").trim();
      batch = (cols[offset + 3] || "").trim();
      thickness = (cols[offset + 4] || "").trim();
      width = (cols[offset + 5] || "").trim();
      length = (cols[offset + 6] || "").trim();
      qtyRaw = (cols[offset + 7] || "").trim();
      weightRaw = (cols[offset + 8] || "").trim();
      grade = (cols[offset + 9] || "").trim();
      qualityGrade = (cols[offset + 10] || "").trim();
      salesOrder = (cols[offset + 11] || "").trim();
      salesItem = (cols[offset + 12] || "").trim();
      customerFor = (cols[offset + 13] || "").trim();
    }

    // Handle merged Grade + ชั้นคุณภาพ cell (e.g. "SS400/HA250") if clipboard dropped empty L cell
    if (
      /^\d{8,12}$/.test(qualityGrade) &&
      /^\d{1,4}$/.test(salesOrder) &&
      salesItem &&
      !customerFor
    ) {
      customerFor = salesItem;
      salesItem = salesOrder;
      salesOrder = qualityGrade;
      qualityGrade = "";
    }

    // Skip separator rows, repeated headers, or empty rows
    const cleanOrder = productionOrder.toUpperCase();
    const cleanBatch = batch.toUpperCase();
    if (!cleanOrder && !cleanBatch) continue;
    if (
      cleanOrder.includes("PRODUCTION") ||
      cleanBatch.includes("BATCH NO") ||
      cleanOrder === "ORDER"
    ) {
      continue;
    }

    results.push({
      planStatus,
      productionOrder: cleanOrder || cleanBatch,
      machine: machine.toUpperCase(),
      rawMaterial: rawMaterial.toUpperCase(),
      batch: cleanBatch,
      thickness,
      width,
      length,
      qty: parsePlanNumber(qtyRaw),
      weightKg: parsePlanNumber(weightRaw),
      grade,
      qualityGrade,
      salesOrder,
      salesItem,
      customerFor,
    });
  }

  return results;
}

export const RmStagingPlanTab: React.FC<RmStagingPlanTabProps> = ({
  rmStagingOrders,
  rmStock,
  rmTransactions,
  isThai,
  playBeep,
  onLogTransaction,
}) => {
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [planRawText, setPlanRawText] = useState<string>("");
  const [uploadMode, setUploadMode] = useState<"merge" | "replace">("replace");
  const [isSavingPlan, setIsSavingPlan] = useState<boolean>(false);
  const [selectedFileName, setSelectedFileName] = useState<string>("");

  const [machineFilter, setMachineFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "pending" | "staged" | "issued">("ALL");
  const [planSearch, setPlanSearch] = useState<string>("");
  const [planPage, setPlanPage] = useState<number>(1);
  const [planPageSize, setPlanPageSize] = useState<number>(20);

  const [editingBatchRowKey, setEditingBatchRowKey] = useState<string | null>(null);
  const [editingBatchValue, setEditingBatchValue] = useState<string>("");
  const [savingBatchRowKey, setSavingBatchRowKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Map active RM stock Location(s) by Batch so staging table shows current warehouse location(s)
  const stockLocationByBatch = useMemo(() => {
    const locSetMap = new Map<string, Set<string>>();
    rmStock.forEach((rec) => {
      if (rec.status === "issued") return;
      const b = (rec.batch || "").trim().toUpperCase();
      if (b && rec.location && rec.location !== "-") {
        const set = locSetMap.get(b) || new Set<string>();
        set.add(rec.location.trim().toUpperCase());
        locSetMap.set(b, set);
      }
    });
    const map = new Map<string, string>();
    locSetMap.forEach((set, b) => {
      map.set(b, Array.from(set).join(", "));
    });
    return map;
  }, [rmStock]);

  // Flatten all uploaded orders into rows matching the Excel production plan table
  const flattenedPlanRows = useMemo(() => {
    const list: Array<{
      order: RmStagingOrder;
      item: RmStagingItem;
      progress: RmStagingItemProgress;
      rowKey: string;
      warehouseLocation: string;
    }> = [];

    rmStagingOrders.forEach((order) => {
      (order.items || []).forEach((item, idx) => {
        const cleanBatch = (item.batch || "").trim().toUpperCase();
        const primaryBatchToken = cleanBatch.split(/[\s,+/]+/).find(Boolean) || "";
        const warehouseLocation =
          stockLocationByBatch.get(cleanBatch) ||
          (primaryBatchToken ? stockLocationByBatch.get(primaryBatchToken) : undefined) ||
          (item.sourceLocation && item.sourceLocation !== "-" ? item.sourceLocation : "");
        const progress = resolveRmStagingItemProgress(order, item, rmTransactions);
        list.push({
          order,
          item,
          progress,
          rowKey: `${order.id}-${item.id}-${idx}`,
          warehouseLocation,
        });
      });
    });

    return list;
  }, [rmStagingOrders, stockLocationByBatch, rmTransactions]);

  const availableMachines = useMemo(() => {
    const set = new Set<string>();
    rmStagingOrders.forEach((o) => {
      if (o.machineId && o.machineId.trim()) {
        set.add(o.machineId.trim().toUpperCase());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rmStagingOrders]);

  const filteredPlanRows = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return flattenedPlanRows.filter(({ order, item, progress, warehouseLocation }) => {
      if (machineFilter !== "ALL" && (order.machineId || "").toUpperCase() !== machineFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && progress.effectiveStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return `${order.orderNo} ${order.machineId} ${item.rawMaterial || ""} ${item.batch} ${item.grade} ${item.qualityGrade || ""} ${item.salesOrder || ""} ${item.salesItem || ""} ${item.customerFor || ""} ${warehouseLocation}`
        .toLowerCase()
        .includes(q);
    });
  }, [flattenedPlanRows, machineFilter, statusFilter, planSearch]);

  const summaryStats = useMemo(() => {
    const totalOrders = rmStagingOrders.length;
    const totalItems = flattenedPlanRows.length;
    const totalQty = flattenedPlanRows.reduce(
      (acc, r) => acc + (Number(r.item.inboundQty) || 0),
      0
    );
    const totalWeightKg = flattenedPlanRows.reduce(
      (acc, r) => acc + (Number(r.item.weightKg) || 0),
      0
    );
    return { totalOrders, totalItems, totalQty, totalWeightKg };
  }, [rmStagingOrders, flattenedPlanRows]);

  const parsedPreviewRows = useMemo(
    () => parseRmProductionPlanRows(planRawText),
    [planRawText]
  );

  const previewSummary = useMemo(() => {
    const orderSet = new Set<string>();
    let qty = 0;
    let weightKg = 0;
    parsedPreviewRows.forEach((r) => {
      orderSet.add(r.productionOrder);
      qty += r.qty;
      weightKg += r.weightKg;
    });
    return {
      orderCount: orderSet.size,
      rowCount: parsedPreviewRows.length,
      qty,
      weightKg,
    };
  }, [parsedPreviewRows]);

  const handlePlanFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setSelectedFileName(file.name);
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      if (wb.SheetNames.length === 0) return;

      // Pick first sheet that looks like a production plan, else first sheet
      let chosenSheetName = wb.SheetNames[0];
      for (const name of wb.SheetNames) {
        const ws = wb.Sheets[name];
        const previewAoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          raw: true,
          defval: "",
        });
        const sample = previewAoa
          .slice(0, 15)
          .map((r) => (Array.isArray(r) ? r.map(formatExcelCell).join(" ") : ""))
          .join(" ")
          .toLowerCase();
        if (
          sample.includes("production") ||
          sample.includes("batch") ||
          sample.includes("sales order")
        ) {
          chosenSheetName = name;
          break;
        }
      }

      const ws = wb.Sheets[chosenSheetName];
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        raw: true,
        defval: "",
      });

      const tsv = aoa
        .map((row) => (Array.isArray(row) ? row.map(formatExcelCell).join("\t") : ""))
        .filter((line) => line.replace(/\s+/g, "").length > 0)
        .join("\n");

      setPlanRawText(tsv);
      showToast(
        isThai
          ? `อ่านไฟล์แผนผลิต ${file.name} สำเร็จ`
          : `Loaded production plan file ${file.name}`,
        "success"
      );
    } catch {
      showToast(
        isThai ? "ไม่สามารถอ่านไฟล์แผนผลิตได้" : "Failed to read production plan file",
        "error"
      );
    } finally {
      e.target.value = "";
    }
  };

  const handleConfirmUploadPlan = async () => {
    if (parsedPreviewRows.length === 0) {
      showToast(
        isThai
          ? "ไม่พบข้อมูลแผนผลิตที่ถูกต้อง กรุณาตรวจสอบไฟล์หรือข้อมูลที่วาง"
          : "No valid production plan rows found",
        "warning"
      );
      return;
    }

    setIsSavingPlan(true);
    try {
      const { dateYmd, timestamp } = formatNowTimestamp();
      const grouped = new Map<string, ParsedRmPlanRow[]>();
      parsedPreviewRows.forEach((row) => {
        const key = row.productionOrder;
        const list = grouped.get(key) || [];
        list.push(row);
        grouped.set(key, list);
      });

      const ordersToSave: RmStagingOrder[] = [];
      grouped.forEach((rows, orderNo) => {
        const machineId = rows.find((r) => r.machine)?.machine || "-";
        const items: RmStagingItem[] = rows.map((row, idx) => {
          const matchedLoc = stockLocationByBatch.get(row.batch) || "";
          return {
            id: `RMSTG-${orderNo}-${row.batch || idx + 1}-${idx + 1}`,
            batch: row.batch,
            rawMaterial: row.rawMaterial,
            materialNo: row.rawMaterial,
            grade: row.grade || "-",
            qualityGrade: row.qualityGrade,
            thickness: row.thickness || "-",
            width: row.width || "-",
            length: row.length || "-",
            inboundQty: row.qty,
            weightKg: row.weightKg,
            salesOrder: row.salesOrder,
            salesItem: row.salesItem,
            customerFor: row.customerFor,
            planStatus: row.planStatus,
            sourceLocation: matchedLoc,
            status: "pending",
          };
        });

        ordersToSave.push({
          id: `RMSTG-${orderNo}`,
          orderNo,
          machineId,
          createdDate: dateYmd,
          createdAt: timestamp,
          status: "pending",
          items,
          updatedAt: new Date().toISOString(),
        });
      });

      await saveRmStagingOrdersBatchToCloud(ordersToSave, uploadMode);
      playBeep("success");
      showToast(
        isThai
          ? `อัปโหลดแผนผลิตสำเร็จ ${ordersToSave.length.toLocaleString()} ใบสั่งผลิต (${parsedPreviewRows.length.toLocaleString()} รายการ)`
          : `Uploaded ${ordersToSave.length} orders (${parsedPreviewRows.length} items)`,
        "success"
      );
      onLogTransaction?.(
        `RM Production Plan Uploaded (${uploadMode}): ${ordersToSave.length} orders, ${parsedPreviewRows.length} items`,
        ordersToSave[0]?.orderNo || "RM-PLAN",
        "Completed"
      );
      setPlanRawText("");
      setSelectedFileName("");
      setIsUploadModalOpen(false);
      setPlanPage(1);
    } finally {
      setIsSavingPlan(false);
    }
  };

  const handleDeletePlanItem = async (order: RmStagingOrder, itemId: string, batchLabel: string) => {
    const res = await Swal.fire({
      title: isThai ? "ยืนยันลบรายการแผนผลิต?" : "Delete plan item?",
      text: isThai
        ? `Production order: ${order.orderNo} • Batch: ${batchLabel || "-"}`
        : `Order ${order.orderNo} • Batch ${batchLabel || "-"}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#b91c1c",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ลบรายการ" : "Delete",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    });
    if (!res.isConfirmed) return;

    const remainingItems = (order.items || []).filter((it) => it.id !== itemId);
    if (remainingItems.length === 0) {
      await deleteRmStagingOrderFromCloud(order);
    } else {
      await saveRmStagingOrderToCloud({
        ...order,
        items: remainingItems,
      });
    }
    showToast(isThai ? "ลบรายการแผนผลิตแล้ว" : "Plan item deleted", "info");
  };

  const handleStartEditBatch = (rowKey: string, currentBatch: string) => {
    setEditingBatchRowKey(rowKey);
    setEditingBatchValue(currentBatch && currentBatch !== "-" ? currentBatch : "");
  };

  const handleCancelEditBatch = () => {
    setEditingBatchRowKey(null);
    setEditingBatchValue("");
  };

  const handleSaveEditBatch = async (
    order: RmStagingOrder,
    item: RmStagingItem,
    rowKey: string
  ) => {
    const normalizedBatch = editingBatchValue.trim().toUpperCase();
    const prevBatch = (item.batch || "").trim().toUpperCase();
    if (normalizedBatch === prevBatch) {
      handleCancelEditBatch();
      return;
    }

    setSavingBatchRowKey(rowKey);
    try {
      const primaryToken = normalizedBatch.split(/[\s,+/]+/).find(Boolean) || "";
      const matchedLoc =
        (normalizedBatch ? stockLocationByBatch.get(normalizedBatch) : undefined) ||
        (primaryToken ? stockLocationByBatch.get(primaryToken) : undefined) ||
        "";

      const nextItems = (order.items || []).map((it) =>
        it.id === item.id
          ? {
              ...it,
              batch: normalizedBatch,
              sourceLocation: matchedLoc || (normalizedBatch ? it.sourceLocation || "" : ""),
            }
          : it
      );

      await saveRmStagingOrderToCloud({
        ...order,
        items: nextItems,
      });

      playBeep("success");
      showToast(
        isThai
          ? `บันทึก Batch no. ${normalizedBatch || "-"} เรียบร้อยแล้ว`
          : `Saved Batch no. ${normalizedBatch || "-"}`,
        "success"
      );
      onLogTransaction?.(
        `RM Staging Batch Updated (${order.orderNo}): ${prevBatch || "-"} -> ${normalizedBatch || "-"}`,
        normalizedBatch || order.orderNo,
        "Completed"
      );
      setEditingBatchRowKey(null);
      setEditingBatchValue("");
    } finally {
      setSavingBatchRowKey(null);
    }
  };

  const handleClearAllPlans = async () => {
    const res = await Swal.fire({
      title: isThai ? "ล้างแผนผลิตทั้งหมด?" : "Clear all production plans?",
      text: isThai
        ? `จะลบใบสั่งผลิตทั้งหมด ${rmStagingOrders.length.toLocaleString()} รายการออกจากหน้าเตรียมเบิก`
        : `This will remove all ${rmStagingOrders.length} staging orders.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#b91c1c",
      cancelButtonColor: "#64748b",
      confirmButtonText: isThai ? "ล้างทั้งหมด" : "Clear All",
      cancelButtonText: isThai ? "ยกเลิก" : "Cancel",
    });
    if (!res.isConfirmed) return;

    await clearRmStagingOrdersFromCloud();
    setMachineFilter("ALL");
    setStatusFilter("ALL");
    setPlanSearch("");
    setPlanPage(1);
    showToast(isThai ? "ล้างแผนผลิตทั้งหมดแล้ว" : "Cleared all production plans", "info");
  };

  const totalItems = filteredPlanRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / planPageSize));
  const currentPage = Math.min(planPage, totalPages);
  const startIdx = (currentPage - 1) * planPageSize;
  const paginatedRows = filteredPlanRows.slice(startIdx, startIdx + planPageSize);

  const renderStatusBadge = (item: RmStagingItem, progress: RmStagingItemProgress) => {
    if (progress.isFullyIssued) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-bold text-[11px] whitespace-nowrap">
          {isThai ? "จ่ายออกแล้ว" : "Issued"}
        </span>
      );
    }
    if (progress.isPartiallyIssued) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-[4px] bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700/60 text-amber-800 dark:text-amber-300 font-bold text-[11px] whitespace-nowrap">
          {isThai
            ? `จ่ายบางส่วน (${progress.issuedQty.toLocaleString()}/${progress.plannedQty.toLocaleString()})`
            : `Partial (${progress.issuedQty.toLocaleString()}/${progress.plannedQty.toLocaleString()})`}
        </span>
      );
    }
    if (progress.effectiveStatus === "staged") {
      return (
        <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#f1faf4] dark:bg-emerald-950/50 text-[#107e3e] dark:text-emerald-300 font-bold text-[11px] whitespace-nowrap">
          {isThai ? "เตรียมเบิกแล้ว" : "Staged"}
        </span>
      );
    }
    return (
      <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#fef7ec] dark:bg-amber-950/50 text-[#b45309] dark:text-amber-300 font-bold text-[11px] whitespace-nowrap">
        {item.planStatus || (isThai ? "รอเตรียมเบิก" : "Pending")}
      </span>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Step 1 Header & Production Plan Upload Action Bar */}
      <div className={`${FIORI_PANEL} overflow-hidden`}>
        <div className="px-3.5 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-[4px] bg-[#edf7fb] dark:bg-[#0d1b33] border border-[#b9c9d2] dark:border-[#1e3a5f] flex items-center justify-center text-[#087eaf] dark:text-[#38bdf8] shrink-0">
              <ClipboardList size={14} />
            </div>
            <div className="min-w-0">
              <h2 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 m-0 leading-tight">
                {isThai
                  ? "เตรียมเบิก • แผนผลิตเหล็กแผ่น RM"
                  : "Staging • RM Steel Sheet Production Plan"}
              </h2>
              <p className="text-[11px] text-[#556b82] dark:text-slate-400 m-0 mt-0.5">
                {isThai
                  ? "ขั้นตอนที่ 1: อัปโหลดแผนผลิตจากไฟล์ Excel หรือวางตารางแผนผลิตเพื่อสร้างรายการเตรียมเบิก"
                  : "Step 1: Upload production plan from Excel or paste table data"}
              </p>
            </div>
          </div>

          <div
            className={`${
              rmStagingOrders.length > 0 ? "flex" : "hidden sm:flex"
            } flex-wrap items-center gap-1.5`}
          >
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className={FIORI_BTN_PRIMARY.replace("inline-flex", "hidden sm:inline-flex")}
            >
              <Upload size={13} />
              <span>{isThai ? "อัปโหลดแผนผลิต" : "Upload Plan"}</span>
            </button>

            {rmStagingOrders.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllPlans}
                className={FIORI_BTN_DANGER_GHOST}
              >
                <Trash2 size={12} />
                <span>{isThai ? "ล้างแผนทั้งหมด" : "Clear Plan"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Unified Compact KPI Strip */}
        <div className="bg-white dark:bg-[#0d1b33]/70 border-b border-[#e5eaee] dark:border-[#1e3a5f] grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#e5eaee] dark:divide-[#1e3a5f] font-mono tabular-nums">
          <div className="px-3.5 py-2">
            <div className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400 font-sans">
              {isThai ? "ใบสั่งผลิต (Production Order)" : "Production Orders"}
            </div>
            <div className="text-[16px] sm:text-[17px] font-bold text-[#075985] dark:text-[#38bdf8] leading-tight mt-0.5">
              {summaryStats.totalOrders.toLocaleString()}
            </div>
          </div>
          <div className="px-3.5 py-2">
            <div className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400 font-sans">
              {isThai ? "รายการเบิกทั้งหมด (Batch)" : "Total Plan Rows"}
            </div>
            <div className="text-[16px] sm:text-[17px] font-bold text-[#1d2d3e] dark:text-slate-100 leading-tight mt-0.5">
              {summaryStats.totalItems.toLocaleString()}
            </div>
          </div>
          <div className="px-3.5 py-2">
            <div className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400 font-sans">
              {isThai ? "จำนวนแผ่นรวม" : "Total Sheets"}
            </div>
            <div className="text-[16px] sm:text-[17px] font-bold text-[#b45309] dark:text-amber-300 leading-tight mt-0.5">
              {summaryStats.totalQty.toLocaleString()}
            </div>
          </div>
          <div className="px-3.5 py-2">
            <div className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400 font-sans">
              {isThai ? "น้ำหนักรวม (KG)" : "Total Weight (KG)"}
            </div>
            <div className="text-[16px] sm:text-[17px] font-bold text-[#107e3e] dark:text-emerald-400 leading-tight mt-0.5">
              {summaryStats.totalWeightKg.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        {flattenedPlanRows.length > 0 && (
          <div className="px-3.5 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setMachineFilter("ALL");
                  setPlanPage(1);
                }}
                className={
                  machineFilter === "ALL"
                    ? FIORI_BTN_COMPACT_PRIMARY
                    : FIORI_BTN_COMPACT_SECONDARY
                }
              >
                <span>
                  {isThai
                    ? `ทุกเครื่อง (${flattenedPlanRows.length.toLocaleString()})`
                    : `All Machines (${flattenedPlanRows.length})`}
                </span>
              </button>
              {availableMachines.map((mc) => {
                const count = flattenedPlanRows.filter(
                  (r) => (r.order.machineId || "").toUpperCase() === mc
                ).length;
                return (
                  <button
                    key={mc}
                    type="button"
                    onClick={() => {
                      setMachineFilter(mc);
                      setPlanPage(1);
                    }}
                    className={
                      machineFilter === mc
                        ? FIORI_BTN_COMPACT_PRIMARY
                        : FIORI_BTN_COMPACT_SECONDARY
                    }
                  >
                    <span className="font-mono tabular-nums">
                      {mc} ({count})
                    </span>
                  </button>
                );
              })}

              <span className="hidden sm:inline-block w-px h-5 bg-[#d9e0e5] dark:bg-[#1e3a5f] mx-1" />

              {(
                [
                  { id: "ALL", label: isThai ? "ทุกสถานะ" : "All Status" },
                  { id: "pending", label: isThai ? "รอเตรียมเบิก" : "Pending" },
                  { id: "staged", label: isThai ? "เตรียมเบิกแล้ว" : "Staged" },
                  { id: "issued", label: isThai ? "จ่ายออกแล้ว" : "Issued" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st.id);
                    setPlanPage(1);
                  }}
                  className={
                    statusFilter === st.id
                      ? FIORI_BTN_COMPACT_PRIMARY
                      : FIORI_BTN_COMPACT_SECONDARY
                  }
                >
                  <span>{st.label}</span>
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-64 shrink-0">
              <Search
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={planSearch}
                onChange={(e) => {
                  setPlanSearch(e.target.value);
                  setPlanPage(1);
                }}
                placeholder={
                  isThai
                    ? "ค้นหา Order, Machine, Batch, Sales Order, ลูกค้า..."
                    : "Search Order, Machine, Batch, Customer..."
                }
                className={FIORI_SEARCH_INPUT}
              />
            </div>
          </div>
        )}

        {/* Production Plan Table or Empty State */}
        {flattenedPlanRows.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-[6px] mx-auto bg-[#edf7fb] dark:bg-[#0d1b33] border border-[#b9c9d2] dark:border-[#1e3a5f] flex items-center justify-center text-[#087eaf] dark:text-[#38bdf8]">
              <FileSpreadsheet size={24} />
            </div>
            <div className="space-y-1">
              <h3 className="text-[15px] font-bold text-[#1d2d3e] dark:text-slate-100 m-0">
                {isThai ? "ยังไม่มีแผนผลิตสำหรับเตรียมเบิก" : "No production plan uploaded yet"}
              </h3>
              <p className="text-[13px] text-[#556b82] dark:text-slate-400 m-0 max-w-xl mx-auto">
                {isThai
                  ? "อัปโหลดไฟล์ Excel (.xlsx / .xls / .csv) หรือคัดลอกตารางแผนผลิต (Status, Production order, Machine, Raw Material, Batch no., หนา, กว้าง, ยาว, จำนวน, น้ำหนัก, Grade, ชั้นคุณภาพ, Sales Order, Item, For) มาวางได้เลย"
                  : "Upload an Excel file (.xlsx/.xls/.csv) or paste your production plan table to begin staging."}
              </p>
            </div>
            <div className="hidden sm:block pt-1">
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className={FIORI_BTN_PRIMARY.replace("inline-flex", "hidden sm:inline-flex")}
              >
                <Upload size={15} />
                <span>{isThai ? "อัปโหลดแผนผลิต (Excel / วางตาราง)" : "Upload Production Plan"}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table key="rm-staging-plan-table" className="rm-stock-table w-full text-xs">
                <thead>
                  <tr>
                    <th className="rm-col-left">Status</th>
                    <th className="rm-col-left">Production order</th>
                    <th className="rm-col-left">Machine</th>
                    <th className="rm-col-left">Raw Material</th>
                    <th
                      className="rm-col-left"
                      title={
                        isThai
                          ? "คลิกที่ช่อง Batch no. เพื่อเพิ่มหรือแก้ไขข้อมูล"
                          : "Click Batch no. cell to add or edit"
                      }
                    >
                      <span className="inline-flex items-center gap-1">
                        <span>Batch no.</span>
                        <Pencil size={11} className="text-[#087eaf] dark:text-[#38bdf8] opacity-80" />
                      </span>
                    </th>
                    <th className="rm-col-right">หนา</th>
                    <th className="rm-col-right">กว้าง</th>
                    <th className="rm-col-right">ยาว</th>
                    <th className="rm-col-right">จำนวน</th>
                    <th className="rm-col-right">น้ำหนัก</th>
                    <th className="rm-col-left">Grade</th>
                    <th className="rm-col-left">ชั้นคุณภาพ</th>
                    <th className="rm-col-left">Sales Order</th>
                    <th className="rm-col-right">Item</th>
                    <th className="rm-col-left">For</th>
                    <th className="rm-col-left">
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={12} />
                        {isThai ? "Location คลัง" : "Stock Loc"}
                      </span>
                    </th>
                    <th className="rm-col-center">{isThai ? "ลบ" : "Del"}</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map(({ order, item, progress, rowKey, warehouseLocation }) => {
                    const isEditingBatch = editingBatchRowKey === rowKey;
                    const isSavingBatch = savingBatchRowKey === rowKey;
                    return (
                    <tr key={rowKey}>
                      <td className="rm-col-left">{renderStatusBadge(item, progress)}</td>
                      <td className="rm-col-left font-mono font-bold text-[#075985] dark:text-[#38bdf8]">
                        {order.orderNo}
                      </td>
                      <td className="rm-col-left">
                        <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#fef9c3] dark:bg-amber-950/50 border border-[#fde047] dark:border-amber-700/60 text-[#854d0e] dark:text-amber-300 font-mono font-bold text-[11px]">
                          {order.machineId || "-"}
                        </span>
                      </td>
                      <td className="rm-col-left font-mono font-medium">
                        {item.rawMaterial || item.materialNo || "-"}
                      </td>
                      <td className="rm-col-left">
                        {isEditingBatch ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={editingBatchValue}
                              autoFocus
                              disabled={isSavingBatch}
                              onChange={(e) => setEditingBatchValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSaveEditBatch(order, item, rowKey);
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  handleCancelEditBatch();
                                }
                              }}
                              placeholder={isThai ? "ระบุ Batch no." : "Enter Batch no."}
                              className="h-[26px] w-[148px] px-2 rounded-[4px] border border-[#087eaf] dark:border-[#38bdf8] bg-white dark:bg-[#041029] text-[12px] font-mono font-bold text-[#107e3e] dark:text-emerald-300 uppercase focus:outline-none focus:ring-1 focus:ring-[#087eaf]"
                            />
                            <button
                              type="button"
                              disabled={isSavingBatch}
                              onClick={() => void handleSaveEditBatch(order, item, rowKey)}
                              className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] bg-[#107e3e] text-white hover:bg-[#0d6933] disabled:opacity-50 transition-colors cursor-pointer"
                              title={isThai ? "บันทึก (Enter)" : "Save (Enter)"}
                            >
                              <Check size={13} />
                            </button>
                            <button
                              type="button"
                              disabled={isSavingBatch}
                              onClick={handleCancelEditBatch}
                              className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-slate-500 hover:bg-slate-100 dark:hover:bg-[#152b4f] disabled:opacity-50 transition-colors cursor-pointer"
                              title={isThai ? "ยกเลิก (Esc)" : "Cancel (Esc)"}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartEditBatch(rowKey, item.batch || "")}
                            className={`group inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] border font-mono text-[12px] transition-colors cursor-pointer ${
                              item.batch
                                ? "border-transparent hover:border-[#b9c9d2] dark:hover:border-[#1e3a5f] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] font-bold text-[#107e3e] dark:text-emerald-300"
                                : "border-dashed border-[#087eaf]/50 dark:border-[#38bdf8]/50 bg-[#edf7fb]/60 dark:bg-sky-950/30 text-[#075985] dark:text-[#38bdf8] hover:border-[#087eaf] hover:bg-[#edf7fb] font-semibold"
                            }`}
                            title={
                              isThai
                                ? "คลิกเพื่อเพิ่มหรือแก้ไข Batch no."
                                : "Click to add or edit Batch no."
                            }
                          >
                            <span>
                              {item.batch || (isThai ? "+ ใส่ Batch no." : "+ Add Batch")}
                            </span>
                            <Pencil
                              size={11}
                              className={
                                item.batch
                                  ? "opacity-45 group-hover:opacity-100 text-[#087eaf] dark:text-[#38bdf8] transition-opacity"
                                  : "opacity-80 text-[#087eaf] dark:text-[#38bdf8]"
                              }
                            />
                          </button>
                        )}
                      </td>
                      <td className="rm-col-right font-mono tabular-nums">
                        {item.thickness && item.thickness !== "-" ? (
                          item.thickness
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="rm-col-right font-mono tabular-nums">
                        {item.width && item.width !== "-" ? (
                          item.width
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="rm-col-right font-mono tabular-nums">
                        {item.length && item.length !== "-" ? (
                          item.length
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="rm-col-right font-mono font-bold tabular-nums text-[#075985] dark:text-sky-300">
                        <div>{Number(item.inboundQty || 0).toLocaleString()}</div>
                        {progress.isPartiallyIssued && (
                          <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                            {isThai
                              ? `จ่าย ${progress.issuedQty.toLocaleString()} • เหลือ ${progress.remainingQty.toLocaleString()}`
                              : `Iss ${progress.issuedQty.toLocaleString()} • Rem ${progress.remainingQty.toLocaleString()}`}
                          </div>
                        )}
                      </td>
                      <td className="rm-col-right font-mono font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                        {Number(item.weightKg || 0).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="rm-col-left font-semibold">
                        {item.grade && item.grade !== "-" ? (
                          item.grade
                        ) : (
                          <span className="text-slate-400 font-normal">-</span>
                        )}
                      </td>
                      <td className="rm-col-left">
                        {item.qualityGrade ? (
                          item.qualityGrade
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="rm-col-left font-mono font-medium text-[#0f766e] dark:text-teal-300">
                        {item.salesOrder ? (
                          item.salesOrder
                        ) : (
                          <span className="text-slate-400 font-normal">-</span>
                        )}
                      </td>
                      <td className="rm-col-right font-mono tabular-nums">
                        {item.salesItem ? (
                          item.salesItem
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td
                        className="rm-col-left max-w-[260px] truncate"
                        title={item.customerFor || ""}
                      >
                        {item.customerFor ? (
                          item.customerFor
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="rm-col-left">
                        {warehouseLocation ? (
                          <span className="inline-block px-2 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300 font-mono font-bold text-[11px]">
                            {warehouseLocation}
                          </span>
                        ) : (
                          <span className="text-slate-400 font-mono">-</span>
                        )}
                      </td>
                      <td className="rm-col-center">
                        <button
                          type="button"
                          onClick={() => handleDeletePlanItem(order, item.id, item.batch)}
                          className="inline-flex h-[24px] w-[24px] items-center justify-center rounded-[4px] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                          title={isThai ? "ลบรายการนี้" : "Delete row"}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                  {totalItems === 0 && (
                    <tr>
                      <td colSpan={17} className="rm-col-center py-6 text-[12px] text-slate-400">
                        {isThai ? "ไม่พบรายการตามเงื่อนไขที่ค้นหา" : "No matching plan rows"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-3.5 py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2 text-[#556b82] dark:text-slate-300 font-semibold tabular-nums">
                <span>
                  {totalItems > 0
                    ? isThai
                      ? `แสดง ${(startIdx + 1).toLocaleString()} - ${Math.min(
                          startIdx + planPageSize,
                          totalItems
                        ).toLocaleString()} จาก ${totalItems.toLocaleString()} รายการ`
                      : `Showing ${startIdx + 1} - ${Math.min(
                          startIdx + planPageSize,
                          totalItems
                        )} of ${totalItems}`
                    : isThai
                    ? "0 รายการ"
                    : "0 items"}
                </span>
                <select
                  value={planPageSize}
                  onChange={(e) => {
                    setPlanPageSize(Number(e.target.value) || 20);
                    setPlanPage(1);
                  }}
                  className={FIORI_SELECT_COMPACT}
                >
                  {[20, 50, 100, 200].map((size) => (
                    <option key={size} value={size}>
                      {isThai ? `${size} รายการ/หน้า` : `${size} / page`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPlanPage((p) => Math.max(1, p - 1))}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  {isThai ? "ก่อนหน้า" : "Prev"}
                </button>
                <span className="inline-flex h-[26px] items-center px-2.5 rounded-[4px] bg-white dark:bg-[#0d1b33] border border-[#d9e0e5] dark:border-[#1e3a5f] font-mono text-[11px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                  {isThai
                    ? `หน้า ${currentPage} / ${totalPages}`
                    : `Page ${currentPage} / ${totalPages}`}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPlanPage((p) => Math.min(totalPages, p + 1))}
                  className={FIORI_BTN_COMPACT_PRIMARY}
                >
                  {isThai ? "หน้าถัดไป" : "Next"}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modal: Upload / Paste Production Plan */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-6xl bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[8px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="px-3.5 py-2.5 bg-[#075985] dark:bg-[#0b2a4a] text-white flex items-center justify-between gap-2 shrink-0 border-b border-[#087eaf]/40">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={15} />
                <h3 className="text-[13.5px] font-bold m-0">
                  {isThai
                    ? "อัปโหลดแผนผลิต (เตรียมเบิกเหล็กแผ่น RM)"
                    : "Upload Production Plan (RM Staging)"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(false)}
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                title={isThai ? "ปิด" : "Close"}
              >
                <X size={14} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-3.5 space-y-2.5 overflow-y-auto flex-1">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-[#e5eaee] dark:border-[#1e3a5f]">
                {/* Upload Mode Toggle */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setUploadMode("replace")}
                    className={
                      uploadMode === "replace"
                        ? FIORI_BTN_COMPACT_PRIMARY
                        : FIORI_BTN_COMPACT_SECONDARY
                    }
                  >
                    <span>
                      {isThai ? "แทนที่แผนเดิมทั้งหมด" : "Replace Existing Plan"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode("merge")}
                    className={
                      uploadMode === "merge"
                        ? FIORI_BTN_COMPACT_PRIMARY
                        : FIORI_BTN_COMPACT_SECONDARY
                    }
                  >
                    <span>
                      {isThai ? "เพิ่ม / อัปเดตต่อจากแผนเดิม" : "Merge / Append to Plan"}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    onChange={handlePlanFileSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={FIORI_BTN_SECONDARY}
                  >
                    <FileSpreadsheet size={13} />
                    <span>
                      {selectedFileName
                        ? selectedFileName
                        : isThai
                        ? "เลือกไฟล์ Excel / CSV"
                        : "Choose Excel / CSV"}
                    </span>
                  </button>
                  {planRawText && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlanRawText("");
                        setSelectedFileName("");
                      }}
                      className={FIORI_BTN_DANGER_GHOST}
                    >
                      <X size={12} />
                      <span>{isThai ? "ล้างช่องวาง" : "Clear Input"}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className={FIORI_LABEL}>
                  <span>
                    {isThai
                      ? "คัดลอกตารางแผนผลิตจาก Excel มาวาง หรือเลือกไฟล์ Excel ด้านบน (รองรับแถวคั่นว่างและคอลัมน์ Status → For)"
                      : "Paste production plan table from Excel or select a file above"}
                  </span>
                </label>
                <textarea
                  rows={5}
                  value={planRawText}
                  onChange={(e) => setPlanRawText(e.target.value)}
                  placeholder={
                    "Status\tProduction order\tMachine\tRaw Material\tBatch no.\tหนา\tกว้าง\tยาว\tจำนวน\tน้ำหนัก\tGrade\tชั้นคุณภาพ\tSales Order\tItem\tFor"
                  }
                  className="w-full p-2.5 rounded-[4px] text-[11.5px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f8fafc] dark:bg-[#041029] text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8] transition-colors"
                />
              </div>

              {/* Parsed Preview Table */}
              {parsedPreviewRows.length > 0 && (
                <div className="border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f5f7f9] dark:bg-[#0c1930] border-b border-[#e5eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100 tabular-nums">
                    <span>
                      {isThai
                        ? `ตัวอย่างข้อมูลที่อ่านได้: ${previewSummary.orderCount.toLocaleString()} ใบสั่งผลิต • ${previewSummary.rowCount.toLocaleString()} รายการ`
                        : `Parsed Preview: ${previewSummary.orderCount} Orders • ${previewSummary.rowCount} Rows`}
                    </span>
                    <span className="text-[#107e3e] dark:text-emerald-400 font-mono">
                      {isThai
                        ? `รวม ${previewSummary.qty.toLocaleString()} แผ่น • ${previewSummary.weightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} KG`
                        : `Total ${previewSummary.qty.toLocaleString()} pcs • ${previewSummary.weightKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} KG`}
                    </span>
                  </div>

                  <div className="overflow-x-auto max-h-[300px]">
                    <table key="rm-staging-preview-table" className="rm-stock-table w-full text-xs">
                      <thead>
                        <tr>
                          <th className="rm-col-left">Status</th>
                          <th className="rm-col-left">Production order</th>
                          <th className="rm-col-left">Machine</th>
                          <th className="rm-col-left">Raw Material</th>
                          <th className="rm-col-left">Batch no.</th>
                          <th className="rm-col-right">หนา</th>
                          <th className="rm-col-right">กว้าง</th>
                          <th className="rm-col-right">ยาว</th>
                          <th className="rm-col-right">จำนวน</th>
                          <th className="rm-col-right">น้ำหนัก</th>
                          <th className="rm-col-left">Grade</th>
                          <th className="rm-col-left">ชั้นคุณภาพ</th>
                          <th className="rm-col-left">Sales Order</th>
                          <th className="rm-col-right">Item</th>
                          <th className="rm-col-left">For</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedPreviewRows.slice(0, 100).map((row, idx) => (
                          <tr key={`${row.productionOrder}-${row.batch}-${idx}`}>
                            <td className="rm-col-left">
                              {row.planStatus || (
                                <span className="text-slate-400">
                                  {isThai ? "รอเตรียมเบิก" : "Pending"}
                                </span>
                              )}
                            </td>
                            <td className="rm-col-left font-mono font-bold text-[#075985] dark:text-[#38bdf8]">
                              {row.productionOrder}
                            </td>
                            <td className="rm-col-left font-mono font-bold">{row.machine || "-"}</td>
                            <td className="rm-col-left font-mono">{row.rawMaterial || "-"}</td>
                            <td className="rm-col-left font-mono font-bold text-[#107e3e] dark:text-emerald-300">
                              {row.batch || "-"}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {row.thickness || "-"}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {row.width || "-"}
                            </td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {row.length || "-"}
                            </td>
                            <td className="rm-col-right font-mono font-bold tabular-nums">
                              {row.qty.toLocaleString()}
                            </td>
                            <td className="rm-col-right font-mono font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                              {row.weightKg.toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                            <td className="rm-col-left font-semibold">{row.grade || "-"}</td>
                            <td className="rm-col-left">{row.qualityGrade || "-"}</td>
                            <td className="rm-col-left font-mono">{row.salesOrder || "-"}</td>
                            <td className="rm-col-right font-mono tabular-nums">
                              {row.salesItem || "-"}
                            </td>
                            <td className="rm-col-left max-w-[240px] truncate" title={row.customerFor}>
                              {row.customerFor || "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-3.5 py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0c1930]/80 flex flex-wrap items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(false)}
                className={FIORI_BTN_SECONDARY}
              >
                <span>{isThai ? "ยกเลิก" : "Cancel"}</span>
              </button>
              <button
                type="button"
                disabled={isSavingPlan || parsedPreviewRows.length === 0}
                onClick={handleConfirmUploadPlan}
                className={FIORI_BTN_SUCCESS}
              >
                <CheckCircle2 size={13} />
                <span>
                  {isSavingPlan
                    ? isThai
                      ? "กำลังบันทึกแผนผลิต..."
                      : "Saving Plan..."
                    : isThai
                    ? `บันทึกแผนผลิต (${parsedPreviewRows.length.toLocaleString()} รายการ)`
                    : `Save Plan (${parsedPreviewRows.length} rows)`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
