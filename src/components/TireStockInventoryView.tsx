/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Package,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Search,
  Truck,
  X,
  RotateCcw,
} from "lucide-react";
import {
  MhTireActiveOrder,
  MhTireGlobalPolicy,
  MhTireProcurementStatus,
  MhTireSkuPolicy,
  MhTireStockPolicyDoc,
  buildTireSkuPolicyDocId,
  GLOBAL_TIRE_POLICY_DOC_ID,
} from "../services/forkliftDataService";
import {
  InServiceTireItem,
  TireStockSkuSummary,
  addDaysToYmd,
  exportTireReorderCsv,
  formatThaiDurationFromDays,
  formatThaiShortDate,
  getTodayLocalYmd,
} from "../utils/tireStockEngine";

// SAP Fiori Horizon / Quartz Tokens (matched with TransportOperations)
const FIORI_PANEL =
  "bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] rounded-[6px] shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden";
const FIORI_LABEL =
  "block text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300 mb-1 leading-tight";
const FIORI_CONTROL_INPUT =
  "w-full h-[34px] px-2.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] !text-[12.5px] !font-medium text-[#1d2d3e] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8] transition-colors";
const FIORI_CONTROL_SELECT =
  "h-[34px] px-2.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] !text-[12.5px] !font-medium text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8] transition-colors cursor-pointer";
const FIORI_BTN_PRIMARY =
  "inline-flex items-center justify-center gap-1.5 h-[34px] px-3 rounded-[4px] !text-[12.5px] !font-semibold !leading-none bg-[#087eaf] hover:bg-[#075985] text-white border border-[#087eaf] hover:border-[#075985] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_SUCCESS =
  "inline-flex items-center justify-center gap-1.5 h-[34px] px-3 rounded-[4px] !text-[12.5px] !font-semibold !leading-none bg-[#107e3e] hover:bg-[#0d6832] text-white border border-[#107e3e] hover:border-[#0d6832] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_SECONDARY =
  "inline-flex items-center justify-center gap-1.5 h-[34px] px-3 rounded-[4px] !text-[12.5px] !font-semibold !leading-none bg-white dark:bg-[#0d1b33] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] text-[#075985] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] hover:border-[#087eaf] dark:hover:border-[#38bdf8] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT =
  "inline-flex items-center justify-center gap-1 h-[28px] px-2.5 rounded-[4px] !text-[12px] !font-semibold !leading-none border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const REORDER_WINDOW_PRESETS = [
  { days: 30, label: "30 วัน (1 เดือน)" },
  { days: 60, label: "60 วัน (2 เดือน)" },
  { days: 90, label: "90 วัน (3 เดือน)" },
  { days: 120, label: "120 วัน (4 เดือน)" },
  { days: 180, label: "180 วัน (6 เดือน)" },
];

type InventorySubView = "stock_master" | "in_service";
type StockStatusFilter =
  | "all"
  | "needs_order"
  | "low_stock"
  | "reorder_cycle"
  | "on_order"
  | "aging"
  | "normal";

interface TireStockInventoryViewProps {
  skuSummaries: TireStockSkuSummary[];
  inServiceTires: InServiceTireItem[];
  globalPolicy: MhTireGlobalPolicy;
  currentUserName: string;
  onSavePolicy: (policy: MhTireStockPolicyDoc) => Promise<boolean>;
  onDeleteSkuPolicy: (docId: string) => Promise<boolean>;
  onOpenInboundGeneral: () => void;
  onOpenInboundFromSku: (sku: TireStockSkuSummary) => void;
  onOpenOutboundForSlot: (vehicleId: string, wheelPosition: string) => void;
}

export function TireStockInventoryView({
  skuSummaries,
  inServiceTires,
  globalPolicy,
  currentUserName,
  onSavePolicy,
  onDeleteSkuPolicy,
  onOpenInboundGeneral,
  onOpenInboundFromSku,
  onOpenOutboundForSlot,
}: TireStockInventoryViewProps) {
  const [subView, setSubView] = useState<InventorySubView>("stock_master");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>("all");
  const [inServiceFilter, setInServiceFilter] = useState<"all" | "warning_overdue" | "normal">(
    "all"
  );
  const [expandedSkuKey, setExpandedSkuKey] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: "success" | "info" | "warning";
    text: string;
  } | null>(null);

  // Modal states
  const [isGlobalPolicyOpen, setIsGlobalPolicyOpen] = useState<boolean>(false);
  const [editingSkuPolicy, setEditingSkuPolicy] = useState<TireStockSkuSummary | null>(null);
  const [editingOrderSku, setEditingOrderSku] = useState<TireStockSkuSummary | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Global policy form state
  const [gpMin, setGpMin] = useState<string>("");
  const [gpRop, setGpRop] = useState<string>("");
  const [gpMax, setGpMax] = useState<string>("");
  const [gpReorderDays, setGpReorderDays] = useState<string>("");
  const [gpWarnDays, setGpWarnDays] = useState<string>("");
  const [gpLeadDays, setGpLeadDays] = useState<string>("");
  const [gpShelfMonths, setGpShelfMonths] = useState<string>("");
  const [gpShelfWarnMonths, setGpShelfWarnMonths] = useState<string>("");
  const [gpServiceMonths, setGpServiceMonths] = useState<string>("");
  const [gpServiceHours, setGpServiceHours] = useState<string>("");

  // Per-SKU policy form state
  const [skuMin, setSkuMin] = useState<string>("");
  const [skuRop, setSkuRop] = useState<string>("");
  const [skuMax, setSkuMax] = useState<string>("");
  const [skuReorderDays, setSkuReorderDays] = useState<string>("");
  const [skuWarnDays, setSkuWarnDays] = useState<string>("");
  const [skuLeadDays, setSkuLeadDays] = useState<string>("");
  const [skuShelfMonths, setSkuShelfMonths] = useState<string>("");
  const [skuServiceMonths, setSkuServiceMonths] = useState<string>("");
  const [skuBin, setSkuBin] = useState<string>("");
  const [skuSupplier, setSkuSupplier] = useState<string>("");
  const [skuNotes, setSkuNotes] = useState<string>("");

  // PR/PO Procurement form state
  const [orderStatus, setOrderStatus] = useState<MhTireProcurementStatus>("PR_OPEN");
  const [orderPrNo, setOrderPrNo] = useState<string>("");
  const [orderPoNo, setOrderPoNo] = useState<string>("");
  const [orderQty, setOrderQty] = useState<string>("");
  const [orderDate, setOrderDate] = useState<string>("");
  const [orderEta, setOrderEta] = useState<string>("");
  const [orderSupplier, setOrderSupplier] = useState<string>("");
  const [orderNotes, setOrderNotes] = useState<string>("");

  const showFeedback = (tone: "success" | "info" | "warning", text: string) => {
    setFeedbackBanner({ tone, text });
    window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const toggleExpandSku = (skuKey: string) => {
    setExpandedSkuKey((prev) => (prev === skuKey ? null : skuKey));
  };

  // KPI Metrics
  const kpi = useMemo(() => {
    let totalOnHand = 0;
    let totalValue = 0;
    let lowStockCount = 0;
    let reorderAlertCount = 0;
    let needsOrderCount = 0;
    let onOrderCount = 0;
    let onOrderTotalQty = 0;
    let shelfAgingCount = 0;

    skuSummaries.forEach((item) => {
      totalOnHand += item.onHand;
      totalValue += item.stockValue;
      if (item.needsLowStockAction) lowStockCount += 1;
      if (item.needsReorderCycleAction) reorderAlertCount += 1;
      if (item.needsLowStockAction || item.needsReorderCycleAction) needsOrderCount += 1;
      if (item.activeOrder) {
        onOrderCount += 1;
        onOrderTotalQty += item.activeOrder.orderedQty || 0;
      }
      if (item.needsAgingAction) shelfAgingCount += 1;
    });

    const inServiceAlertCount = inServiceTires.filter(
      (t) => t.serviceStatus === "warning" || t.serviceStatus === "overdue"
    ).length;

    return {
      skuCount: skuSummaries.length,
      totalOnHand,
      totalValue,
      lowStockCount,
      reorderAlertCount,
      needsOrderCount,
      onOrderCount,
      onOrderTotalQty,
      shelfAgingCount,
      inServiceAlertCount,
      totalAgingAlerts: shelfAgingCount + inServiceAlertCount,
    };
  }, [skuSummaries, inServiceTires]);

  // Filtered Stock Master rows
  const filteredSkus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return skuSummaries.filter((item) => {
      if (statusFilter === "needs_order") {
        if (!item.needsLowStockAction && !item.needsReorderCycleAction) return false;
      } else if (statusFilter === "low_stock") {
        if (!item.needsLowStockAction) return false;
      } else if (statusFilter === "reorder_cycle") {
        if (
          item.reorderCycleStatus !== "overdue" &&
          item.reorderCycleStatus !== "due_soon" &&
          item.reorderCycleStatus !== "scheduled"
        ) {
          return false;
        }
      } else if (statusFilter === "on_order") {
        if (!item.activeOrder) return false;
      } else if (statusFilter === "aging") {
        if (!item.needsAgingAction) return false;
      } else if (statusFilter === "normal") {
        if (item.needsAttention || item.activeOrder) return false;
      }

      if (!q) return true;
      return (
        item.tireSize.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.effectivePolicy.storageLocation.toLowerCase().includes(q) ||
        item.effectivePolicy.preferredSupplier.toLowerCase().includes(q) ||
        item.compatibleVehicles.join(" ").toLowerCase().includes(q) ||
        (item.activeOrder?.prNo || "").toLowerCase().includes(q) ||
        (item.activeOrder?.poNo || "").toLowerCase().includes(q)
      );
    });
  }, [skuSummaries, searchQuery, statusFilter]);

  // Focused SKU when expanded: show only the selected SKU and hide all others
  const focusedSku = useMemo(
    () => (expandedSkuKey ? filteredSkus.find((item) => item.skuKey === expandedSkuKey) ?? null : null),
    [expandedSkuKey, filteredSkus]
  );

  const visibleSkus = useMemo(
    () => (focusedSku ? [focusedSku] : filteredSkus),
    [focusedSku, filteredSkus]
  );

  // Filtered In-Service rows
  const filteredInService = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inServiceTires.filter((item) => {
      if (inServiceFilter === "warning_overdue" && item.serviceStatus === "normal") {
        return false;
      }
      if (inServiceFilter === "normal" && item.serviceStatus !== "normal") {
        return false;
      }
      if (!q) return true;
      return (
        item.vehicleId.toLowerCase().includes(q) ||
        item.vehicleDescription.toLowerCase().includes(q) ||
        item.wheelPosition.toLowerCase().includes(q) ||
        item.tireSize.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.technician.toLowerCase().includes(q)
      );
    });
  }, [inServiceTires, searchQuery, inServiceFilter]);

  // Open Global Policy Modal
  const openGlobalPolicyModal = () => {
    setGpMin(String(globalPolicy.defaultMinStock));
    setGpRop(String(globalPolicy.defaultReorderPoint));
    setGpMax(String(globalPolicy.defaultMaxStock));
    setGpReorderDays(String(globalPolicy.defaultReorderWindowDays));
    setGpWarnDays(String(globalPolicy.defaultWarningBeforeDays));
    setGpLeadDays(String(globalPolicy.defaultLeadTimeDays));
    setGpShelfMonths(String(globalPolicy.defaultMaxShelfLifeMonths));
    setGpShelfWarnMonths(String(globalPolicy.defaultShelfWarningMonths));
    setGpServiceMonths(String(globalPolicy.defaultMaxServiceLifeMonths));
    setGpServiceHours(String(globalPolicy.defaultMaxServiceLifeHours));
    setIsGlobalPolicyOpen(true);
  };

  const handleSubmitGlobalPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const next: MhTireGlobalPolicy = {
        id: GLOBAL_TIRE_POLICY_DOC_ID,
        policyScope: "global",
        defaultMinStock: Math.max(0, Number(gpMin) || 0),
        defaultReorderPoint: Math.max(0, Number(gpRop) || 0),
        defaultMaxStock: Math.max(1, Number(gpMax) || 1),
        defaultReorderWindowDays: Math.max(1, Number(gpReorderDays) || 90),
        defaultWarningBeforeDays: Math.max(0, Number(gpWarnDays) || 14),
        defaultLeadTimeDays: Math.max(0, Number(gpLeadDays) || 14),
        defaultMaxShelfLifeMonths: Math.max(1, Number(gpShelfMonths) || 48),
        defaultShelfWarningMonths: Math.max(0, Number(gpShelfWarnMonths) || 6),
        defaultMaxServiceLifeMonths: Math.max(1, Number(gpServiceMonths) || 24),
        defaultMaxServiceLifeHours: Math.max(0, Number(gpServiceHours) || 2000),
        updatedBy: currentUserName || "System",
        updatedAt: new Date().toISOString(),
      };
      const ok = await onSavePolicy(next);
      setIsGlobalPolicyOpen(false);
      showFeedback(
        ok ? "success" : "warning",
        ok
          ? `บันทึกเกณฑ์มาตรฐานสต๊อกยางเรียบร้อย (กำหนดสั่งซื้อหลังเบิก ${next.defaultReorderWindowDays} วัน · อายุเก็บสูงสุด ${next.defaultMaxShelfLifeMonths} เดือน)`
          : "บันทึกเกณฑ์กลางไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Open Per-SKU Policy Modal
  const openSkuPolicyModal = (sku: TireStockSkuSummary) => {
    const doc = sku.skuPolicyDoc;
    setSkuMin(doc?.minStock !== undefined ? String(doc.minStock) : "");
    setSkuRop(doc?.reorderPoint !== undefined ? String(doc.reorderPoint) : "");
    setSkuMax(doc?.maxStock !== undefined ? String(doc.maxStock) : "");
    setSkuReorderDays(doc?.reorderWindowDays !== undefined ? String(doc.reorderWindowDays) : "");
    setSkuWarnDays(doc?.warningBeforeDays !== undefined ? String(doc.warningBeforeDays) : "");
    setSkuLeadDays(doc?.leadTimeDays !== undefined ? String(doc.leadTimeDays) : "");
    setSkuShelfMonths(doc?.maxShelfLifeMonths !== undefined ? String(doc.maxShelfLifeMonths) : "");
    setSkuServiceMonths(
      doc?.maxServiceLifeMonths !== undefined ? String(doc.maxServiceLifeMonths) : ""
    );
    setSkuBin(doc?.storageLocation || sku.effectivePolicy.storageLocation || "");
    setSkuSupplier(doc?.preferredSupplier || sku.effectivePolicy.preferredSupplier || "");
    setSkuNotes(doc?.notes || "");
    setEditingSkuPolicy(sku);
  };

  const handleSubmitSkuPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSkuPolicy) return;
    setIsSaving(true);
    try {
      const optNum = (raw: string) =>
        raw.trim() !== "" && !isNaN(Number(raw)) ? Math.max(0, Number(raw)) : undefined;
      const optPosNum = (raw: string) =>
        raw.trim() !== "" && !isNaN(Number(raw)) ? Math.max(1, Number(raw)) : undefined;

      const docId =
        editingSkuPolicy.skuPolicyDoc?.id ||
        buildTireSkuPolicyDocId(editingSkuPolicy.tireSize, editingSkuPolicy.brand);

      const nextDoc: MhTireSkuPolicy = {
        id: docId,
        policyScope: "sku",
        skuKey: editingSkuPolicy.skuKey,
        tireSize: editingSkuPolicy.tireSize,
        brand: editingSkuPolicy.brand,
        minStock: optNum(skuMin),
        reorderPoint: optNum(skuRop),
        maxStock: optPosNum(skuMax),
        reorderWindowDays: optPosNum(skuReorderDays),
        warningBeforeDays: optNum(skuWarnDays),
        leadTimeDays: optNum(skuLeadDays),
        maxShelfLifeMonths: optPosNum(skuShelfMonths),
        maxServiceLifeMonths: optPosNum(skuServiceMonths),
        storageLocation: skuBin.trim() || undefined,
        preferredSupplier: skuSupplier.trim() || undefined,
        activeOrder: editingSkuPolicy.skuPolicyDoc?.activeOrder ?? null,
        notes: skuNotes.trim() || undefined,
        updatedBy: currentUserName || "System",
        updatedAt: new Date().toISOString(),
      };
      const ok = await onSavePolicy(nextDoc);
      setEditingSkuPolicy(null);
      showFeedback(
        ok ? "success" : "warning",
        ok
          ? `อัปเดตเกณฑ์เฉพาะรุ่น ${editingSkuPolicy.tireSize} (${editingSkuPolicy.brand}) เรียบร้อยแล้ว`
          : "ไม่สามารถบันทึกการตั้งค่ารายรุ่นได้"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetSkuPolicyToGlobal = async () => {
    if (!editingSkuPolicy) return;
    setIsSaving(true);
    try {
      const existing = editingSkuPolicy.skuPolicyDoc;
      if (existing?.activeOrder) {
        // Keep active PR/PO order, clear only policy overrides
        await onSavePolicy({
          id: existing.id,
          policyScope: "sku",
          skuKey: editingSkuPolicy.skuKey,
          tireSize: editingSkuPolicy.tireSize,
          brand: editingSkuPolicy.brand,
          activeOrder: existing.activeOrder,
          updatedBy: currentUserName || "System",
          updatedAt: new Date().toISOString(),
        });
      } else if (existing?.id) {
        await onDeleteSkuPolicy(existing.id);
      }
      setEditingSkuPolicy(null);
      showFeedback(
        "info",
        `รีเซ็ตรุ่น ${editingSkuPolicy.tireSize} (${editingSkuPolicy.brand}) กลับไปใช้เกณฑ์มาตรฐานกลางแล้ว`
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Open PR/PO Procurement Modal
  const openOrderModal = (sku: TireStockSkuSummary) => {
    const ao = sku.activeOrder;
    const today = getTodayLocalYmd();
    const defaultEta =
      addDaysToYmd(today, sku.effectivePolicy.leadTimeDays || 14) || today;
    setOrderStatus(ao?.status || "PO_ISSUED");
    setOrderPrNo(ao?.prNo || "");
    setOrderPoNo(ao?.poNo || "");
    setOrderQty(String(ao?.orderedQty || sku.suggestedOrderQty));
    setOrderDate(ao?.orderDate || today);
    setOrderEta(ao?.expectedArrivalDate || defaultEta);
    setOrderSupplier(ao?.supplier || sku.effectivePolicy.preferredSupplier || "");
    setOrderNotes(ao?.notes || "");
    setEditingOrderSku(sku);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrderSku) return;
    setIsSaving(true);
    try {
      const docId =
        editingOrderSku.skuPolicyDoc?.id ||
        buildTireSkuPolicyDocId(editingOrderSku.tireSize, editingOrderSku.brand);
      const activeOrder: MhTireActiveOrder = {
        status: orderStatus,
        prNo: orderPrNo.trim() || undefined,
        poNo: orderPoNo.trim() || undefined,
        orderedQty: Math.max(1, Number(orderQty) || editingOrderSku.suggestedOrderQty),
        orderDate: orderDate || getTodayLocalYmd(),
        expectedArrivalDate: orderEta || undefined,
        supplier: orderSupplier.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        updatedBy: currentUserName || "System",
        updatedAt: new Date().toISOString(),
      };
      const existing = editingOrderSku.skuPolicyDoc;
      const nextDoc: MhTireSkuPolicy = {
        ...(existing || {
          id: docId,
          policyScope: "sku",
          skuKey: editingOrderSku.skuKey,
          tireSize: editingOrderSku.tireSize,
          brand: editingOrderSku.brand,
        }),
        activeOrder,
        updatedBy: currentUserName || "System",
        updatedAt: new Date().toISOString(),
      };
      const ok = await onSavePolicy(nextDoc);
      setEditingOrderSku(null);
      showFeedback(
        ok ? "success" : "warning",
        ok
          ? `บันทึกสถานะ${orderStatus === "PO_ISSUED" ? "สั่งซื้อ (PO)" : "ขอซื้อ (PR)"} รุ่น ${editingOrderSku.tireSize} จำนวน ${activeOrder.orderedQty} เส้น เรียบร้อย`
          : "บันทึกสถานะ PR/PO ไม่สำเร็จ"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearActiveOrder = async () => {
    if (!editingOrderSku) return;
    setIsSaving(true);
    try {
      const existing = editingOrderSku.skuPolicyDoc;
      if (existing) {
        await onSavePolicy({
          ...existing,
          activeOrder: null,
          updatedBy: currentUserName || "System",
          updatedAt: new Date().toISOString(),
        });
      }
      setEditingOrderSku(null);
      showFeedback(
        "info",
        `ยกเลิกสถานะกำลังสั่งซื้อของรุ่น ${editingOrderSku.tireSize} (${editingOrderSku.brand}) แล้ว`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCsv = (onlyNeedingAction: boolean) => {
    const count = exportTireReorderCsv(skuSummaries, onlyNeedingAction);
    if (count === 0) {
      showFeedback(
        "info",
        onlyNeedingAction
          ? "ไม่มีรายการที่เข้าเกณฑ์ต้องสั่งซื้อในขณะนี้ (สามารถกดส่งออกสต๊อกทั้งหมดได้)"
          : "ยังไม่มีข้อมูลสต๊อกยางสำหรับส่งออก"
      );
      return;
    }
    showFeedback(
      "success",
      onlyNeedingAction
        ? `ส่งออกใบรายการสั่งซื้อยาง ${count} รายการเป็นไฟล์ CSV เรียบร้อยแล้ว`
        : `ส่งออกทะเบียนสต๊อกยางทั้งหมด ${count} รายการเป็นไฟล์ CSV เรียบร้อยแล้ว`
    );
  };

  const renderStockLevelCell = (item: TireStockSkuSummary) => {
    const { minStock, reorderPoint, maxStock } = item.effectivePolicy;
    const denom = Math.max(maxStock, reorderPoint, minStock, 1);
    const pct = Math.min(100, Math.round((item.onHand / denom) * 100));

    let barColor = "bg-emerald-500";
    let labelText = "ปกติ";
    let textColor = "text-emerald-700 dark:text-emerald-400";

    if (item.stockLevelStatus === "out_of_stock") {
      barColor = "bg-rose-600";
      labelText = "หมดสต๊อก";
      textColor = "text-rose-700 dark:text-rose-400";
    } else if (item.stockLevelStatus === "critical_min") {
      barColor = "bg-rose-500";
      labelText = "ต่ำกว่า Min";
      textColor = "text-rose-700 dark:text-rose-400";
    } else if (item.stockLevelStatus === "below_rop") {
      barColor = "bg-amber-500";
      labelText = "ถึงจุดสั่งซื้อ";
      textColor = "text-amber-700 dark:text-amber-400";
    } else if (item.stockLevelStatus === "overstock") {
      barColor = "bg-sky-500";
      labelText = "เกิน Max";
      textColor = "text-sky-700 dark:text-sky-400";
    }

    return (
      <div className="min-w-[140px] space-y-1 tabular-nums">
        <div className="flex items-baseline justify-between gap-2">
          <span className={`text-[14px] font-bold ${textColor}`}>
            {item.onHand.toLocaleString()}{" "}
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              เส้น
            </span>
          </span>
          <span className={`text-[11px] font-semibold ${textColor}`}>{labelText}</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1a2f52] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${Math.max(item.onHand > 0 ? 6 : 0, pct)}%` }}
          />
        </div>
        {item.hasTypeBreakdown && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            นอก {item.byType.outer} · ใน {item.byType.inner} · รอง {item.byType.flap}
          </div>
        )}
      </div>
    );
  };

  const renderReorderCycleCell = (item: TireStockSkuSummary) => {
    if (item.activeOrder) {
      const ao = item.activeOrder;
      const isEtaOverdue = item.reorderCycleStatus === "on_order_overdue";
      const refDoc = ao.poNo ? `PO: ${ao.poNo}` : ao.prNo ? `PR: ${ao.prNo}` : "บันทึกสั่งซื้อแล้ว";
      return (
        <div className="min-w-[165px] space-y-0.5 tabular-nums">
          <div
            className={`inline-flex items-center gap-1 text-[11.5px] font-bold ${
              isEtaOverdue
                ? "text-rose-700 dark:text-rose-400"
                : "text-[#087eaf] dark:text-sky-400"
            }`}
          >
            <ShoppingCart size={12} className="shrink-0" />
            <span>
              {isEtaOverdue ? "เลยกำหนดรับของ" : ao.status === "PO_ISSUED" ? "สั่งซื้อแล้ว (PO)" : "ขอซื้อแล้ว (PR)"}
              {" · "}
              {ao.orderedQty} เส้น
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[190px]">
            {refDoc}
          </div>
          {ao.expectedArrivalDate && (
            <div
              className={`text-[10.5px] ${
                isEtaOverdue
                  ? "text-rose-600 dark:text-rose-400 font-semibold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              ETA {formatThaiShortDate(ao.expectedArrivalDate)}
              {item.daysUntilEta !== null &&
                (item.daysUntilEta < 0
                  ? ` (ช้า ${Math.abs(item.daysUntilEta)} วัน)`
                  : ` (อีก ${item.daysUntilEta} วัน)`)}
            </div>
          )}
        </div>
      );
    }

    if (item.reorderCycleStatus === "none" || !item.reorderDueDate) {
      return (
        <div className="min-w-[140px] space-y-0.5 tabular-nums">
          <div className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 size={12} className="shrink-0" />
            <span>ปกติ (ไม่มีค้างสั่ง)</span>
          </div>
          <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
            เกณฑ์สั่งใน {item.effectivePolicy.reorderWindowDays} วันหลังเบิก
          </div>
        </div>
      );
    }

    const days = item.daysUntilReorderDue ?? 0;
    const isOverdue = item.reorderCycleStatus === "overdue";
    const isDueSoon = item.reorderCycleStatus === "due_soon";

    return (
      <div className="min-w-[165px] space-y-0.5 tabular-nums">
        <div
          className={`inline-flex items-center gap-1 text-[11.5px] font-bold ${
            isOverdue
              ? "text-rose-700 dark:text-rose-400"
              : isDueSoon
                ? "text-amber-700 dark:text-amber-400"
                : "text-slate-700 dark:text-slate-200"
          }`}
        >
          <CalendarClock size={12} className="shrink-0" />
          <span>
            {isOverdue
              ? `เกินกำหนดสั่ง ${Math.abs(days)} วัน`
              : isDueSoon
                ? `ต้องสั่งภายใน ${days} วัน`
                : `สั่งภายใน ${days} วัน`}
          </span>
        </div>
        <div className="text-[11px] text-slate-600 dark:text-slate-300">
          กำหนดสั่ง: {formatThaiShortDate(item.reorderDueDate)}
        </div>
        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
          เบิกล่าสุด {formatThaiShortDate(item.unreplenishedOutboundDate)} (+
          {item.effectivePolicy.reorderWindowDays} วัน)
        </div>
      </div>
    );
  };

  const renderShelfAgeCell = (item: TireStockSkuSummary) => {
    if (!item.oldestLot || item.oldestShelfAgeDays === null) {
      return (
        <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
          ไม่มีคงเหลือในคลัง
        </div>
      );
    }

    const lot = item.oldestLot;
    const isExpired = item.shelfAgingStatus === "expired";
    const isWarn = item.shelfAgingStatus === "warning";

    return (
      <div className="min-w-[130px] space-y-0.5 tabular-nums">
        <div
          className={`inline-flex items-center gap-1 text-[12px] font-bold ${
            isExpired
              ? "text-rose-700 dark:text-rose-400"
              : isWarn
                ? "text-amber-700 dark:text-amber-400"
                : "text-slate-800 dark:text-slate-200"
          }`}
        >
          <Clock size={12} className="shrink-0" />
          <span>{formatThaiDurationFromDays(item.oldestShelfAgeDays)}</span>
        </div>
        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
          {lot.dotCode
            ? `DOT ${lot.dotCode}`
            : lot.ageBasis === "manufacture"
              ? `ผลิต ${formatThaiShortDate(lot.manufactureDate)}`
              : `รับเข้า ${formatThaiShortDate(lot.receivedDate)}`}
        </div>
        {(isExpired || isWarn) && (
          <div
            className={`text-[10.5px] font-semibold ${
              isExpired
                ? "text-rose-600 dark:text-rose-400"
                : "text-amber-600 dark:text-amber-400"
            }`}
          >
            {isExpired
              ? `เกินอายุเก็บ ${item.effectivePolicy.maxShelfLifeMonths} ด.`
              : `ใกล้ครบอายุเก็บ (${item.effectivePolicy.maxShelfLifeMonths} ด.)`}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Feedback Message Strip (SAP Fiori) */}
      {feedbackBanner && (
        <div
          role="status"
          className={`px-3.5 py-2 rounded-[6px] border text-[12px] font-semibold flex items-center justify-between gap-3 ${
            feedbackBanner.tone === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
              : feedbackBanner.tone === "warning"
                ? "bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200"
                : "bg-sky-50 border-sky-300 text-sky-900 dark:bg-sky-950/40 dark:border-sky-800 dark:text-sky-200"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={14} className="shrink-0" />
            <span className="truncate">{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] !text-[12px] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* 5-Column SAP Fiori KPI Object Header Strip (Matched with TransportOperations) */}
      <div className={FIORI_PANEL}>
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 sm:divide-x divide-[#e5ebf0] dark:divide-[#1e3a5f]">
          <button
            type="button"
            onClick={() => {
              setSubView("stock_master");
              setStatusFilter("all");
              setExpandedSkuKey(null);
            }}
            className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 text-left !text-[11.5px] !leading-normal hover:bg-[#f7f9fb] dark:hover:bg-[#142442] transition-colors cursor-pointer"
          >
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ยางคงคลังรวม (On Hand)
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {kpi.totalOnHand.toLocaleString()}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                เส้น
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[#6a6d70] dark:text-slate-400 tabular-nums">
              {kpi.skuCount.toLocaleString()} รุ่นยาง (Size / Brand)
            </div>
          </button>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 text-left">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              มูลค่าสต๊อกคงคลัง (Valuation)
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                {kpi.totalValue.toLocaleString()}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                บาท
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-[#6a6d70] dark:text-slate-400">
              คำนวณต้นทุนตามล็อต FIFO
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSubView("stock_master");
              setStatusFilter("needs_order");
              setExpandedSkuKey(null);
            }}
            className={`flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 text-left !text-[11.5px] !leading-normal transition-colors cursor-pointer ${
              statusFilter === "needs_order" && subView === "stock_master"
                ? "bg-amber-50/75 dark:bg-amber-950/30"
                : kpi.needsOrderCount > 0
                  ? "bg-[#fff5f5]/50 hover:bg-[#fff5f5] dark:bg-red-950/15 dark:hover:bg-red-950/30"
                  : "hover:bg-[#f7f9fb] dark:hover:bg-[#142442]"
            }`}
          >
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ต้องสั่งซื้อ / ใกล้ครบกำหนด
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span
                className={`font-mono text-[18px] font-bold leading-tight ${
                  kpi.needsOrderCount > 0
                    ? "text-[#bb0000] dark:text-rose-400"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                {kpi.needsOrderCount.toLocaleString()}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                รุ่น
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[#6a6d70] dark:text-slate-400 tabular-nums">
              สต๊อกต่ำ {kpi.lowStockCount} · รอบหลังเบิก {kpi.reorderAlertCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubView("stock_master");
              setStatusFilter("on_order");
              setExpandedSkuKey(null);
            }}
            className={`flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 text-left !text-[11.5px] !leading-normal transition-colors cursor-pointer ${
              statusFilter === "on_order" && subView === "stock_master"
                ? "bg-[#edf7fb]/75 dark:bg-[#0d2442]"
                : "hover:bg-[#f7f9fb] dark:hover:bg-[#142442]"
            }`}
          >
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              กำลังสั่งซื้อ (On Order)
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                {kpi.onOrderCount.toLocaleString()}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                รายการ
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[#6a6d70] dark:text-slate-400 tabular-nums">
              รวมรอรับเข้า {kpi.onOrderTotalQty.toLocaleString()} เส้น
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setExpandedSkuKey(null);
              if (kpi.shelfAgingCount > 0) {
                setSubView("stock_master");
                setStatusFilter("aging");
              } else {
                setSubView("in_service");
                setInServiceFilter("warning_overdue");
              }
            }}
            className="col-span-2 lg:col-span-1 flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 text-left !text-[11.5px] !leading-normal hover:bg-[#f7f9fb] dark:hover:bg-[#142442] transition-colors cursor-pointer"
          >
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              แจ้งเตือนอายุยาง (Aging)
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span
                className={`font-mono text-[18px] font-bold leading-tight ${
                  kpi.totalAgingAlerts > 0
                    ? "text-[#b45309] dark:text-amber-400"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                {kpi.totalAgingAlerts.toLocaleString()}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                รายการ
              </span>
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[#6a6d70] dark:text-slate-400 tabular-nums">
              ในคลัง {kpi.shelfAgingCount} · บนรถ {kpi.inServiceAlertCount}
            </div>
          </button>
        </div>

        {/* Actionable Alert Strip */}
        {(kpi.needsOrderCount > 0 || kpi.totalAgingAlerts > 0) && (
          <div className="px-4 py-2 border-t border-[#e5ebf0] dark:border-[#1e3a5f] bg-amber-50/75 dark:bg-amber-950/25 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 min-w-0">
              <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-semibold">
                สรุปแจ้งเตือนสต๊อกยาง:
              </span>
              <span className="text-amber-800 dark:text-amber-300 tabular-nums">
                {kpi.needsOrderCount > 0 &&
                  `มี ${kpi.needsOrderCount} รุ่นที่สต๊อกต่ำหรือถึงกำหนดสั่งซื้อหลังเบิก`}
                {kpi.needsOrderCount > 0 && kpi.totalAgingAlerts > 0 && " · "}
                {kpi.totalAgingAlerts > 0 &&
                  `มี ${kpi.totalAgingAlerts} รายการที่อายุเก็บ/อายุใช้งานใกล้ครบหรือเกินเกณฑ์`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {kpi.needsOrderCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSubView("stock_master");
                      setStatusFilter("needs_order");
                      setExpandedSkuKey(null);
                    }}
                    className={`${FIORI_BTN_COMPACT} bg-amber-600 hover:bg-amber-700 text-white border-transparent`}
                  >
                    ดูรายการต้องสั่งซื้อ ({kpi.needsOrderCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCsv(true)}
                    className={`${FIORI_BTN_COMPACT} bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] border-[#b9c9d2] dark:border-[#1e3a5f] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f]`}
                  >
                    <Download size={12} />
                    <span>ส่งออกใบสั่งซื้อ CSV</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Inventory Panel: Toolbar + Table */}
      <div className={FIORI_PANEL}>
        {/* SAP Fiori Filter & Action Toolbar */}
        <div className="px-4 py-2.5 border-b border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Sub-view Segmented Control + Search + Filter */}
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="inline-flex h-[34px] items-center gap-0.5 p-0.5 rounded-[4px] bg-[#f2f5f7] dark:bg-[#0c162c] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
              <button
                type="button"
                onClick={() => setSubView("stock_master")}
                className={`h-[28px] px-2.5 rounded-[3px] !text-[12px] !font-semibold !leading-none transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  subView === "stock_master"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#556b82] dark:text-slate-300 hover:text-[#1d2d3e] dark:hover:text-white"
                }`}
              >
                ทะเบียนสต๊อกคงคลัง ({skuSummaries.length})
              </button>
              <button
                type="button"
                onClick={() => setSubView("in_service")}
                className={`h-[28px] px-2.5 rounded-[3px] !text-[12px] !font-semibold !leading-none transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  subView === "in_service"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#556b82] dark:text-slate-300 hover:text-[#1d2d3e] dark:hover:text-white"
                }`}
              >
                อายุยางบนรถ ({inServiceTires.length})
              </button>
            </div>

            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setExpandedSkuKey(null);
                }}
                placeholder={
                  subView === "stock_master"
                    ? "ค้นหาขนาดยาง, ยี่ห้อ, Bin, รถ, PR/PO..."
                    : "ค้นหาเบอร์รถ, ตำแหน่งล้อ, ขนาดยาง..."
                }
                className={`${FIORI_CONTROL_INPUT} pl-8`}
              />
            </div>

            {subView === "stock_master" ? (
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StockStatusFilter);
                  setExpandedSkuKey(null);
                }}
                className={`${FIORI_CONTROL_SELECT} min-w-[175px]`}
                aria-label="กรองตามสถานะสต๊อกยาง"
              >
                <option value="all">สถานะทั้งหมด ({skuSummaries.length})</option>
                <option value="needs_order">ต้องสั่งซื้อ / ใกล้ครบกำหนด ({kpi.needsOrderCount})</option>
                <option value="low_stock">สต๊อกต่ำ / หมดสต๊อก ({kpi.lowStockCount})</option>
                <option value="reorder_cycle">อยู่ในรอบนับถอยหลังหลังเบิก</option>
                <option value="on_order">กำลังสั่งซื้อ PR/PO ({kpi.onOrderCount})</option>
                <option value="aging">อายุเก็บใกล้ครบ / เกินเกณฑ์ ({kpi.shelfAgingCount})</option>
                <option value="normal">สถานะปกติ</option>
              </select>
            ) : (
              <select
                value={inServiceFilter}
                onChange={(e) =>
                  setInServiceFilter(e.target.value as "all" | "warning_overdue" | "normal")
                }
                className={`${FIORI_CONTROL_SELECT} min-w-[175px]`}
                aria-label="กรองตามสถานะอายุยางบนรถ"
              >
                <option value="all">รถและตำแหน่งล้อทั้งหมด ({inServiceTires.length})</option>
                <option value="warning_overdue">
                  ใกล้ครบ / เกินอายุใช้งาน ({kpi.inServiceAlertCount})
                </option>
                <option value="normal">ใช้งานปกติ</option>
              </select>
            )}
          </div>

          {/* Right: Policy Config & Export */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openGlobalPolicyModal}
              className={FIORI_BTN_SECONDARY}
              title="กำหนดเกณฑ์ Min/ROP/Max ระยะเวลาต้องสั่งซื้อหลังเบิก และอายุยางมาตรฐาน"
            >
              <Settings size={14} />
              <span>เกณฑ์กลาง ({globalPolicy.defaultReorderWindowDays} วัน)</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportCsv(kpi.needsOrderCount > 0)}
              className={FIORI_BTN_SECONDARY}
              title="ส่งออกรายการสั่งซื้อเป็นไฟล์ CSV สำหรับเปิดใน Excel"
            >
              <Download size={14} />
              <span>
                {kpi.needsOrderCount > 0 ? "ส่งออกสั่งซื้อ CSV" : "ส่งออกสต๊อก CSV"}
              </span>
            </button>
          </div>
        </div>

        {/* Sub-view A: Stock Master & FIFO Table */}
        {subView === "stock_master" ? (
          <div>
            {focusedSku && (
              <div className="px-4 py-2 border-b border-[#d5dce0] dark:border-[#1e3a5f] bg-sky-50/80 dark:bg-[#132544] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 min-w-0">
                  <span className="font-bold text-[#087eaf] dark:text-sky-300 truncate">
                    กำลังแสดงรายละเอียด: {focusedSku.tireSize} ({focusedSku.brand})
                  </span>
                  {filteredSkus.length > 1 && (
                    <span className="text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      · ซ่อนรายการอื่นไว้ {(filteredSkus.length - 1).toLocaleString()} รายการ
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedSkuKey(null)}
                  className={`${FIORI_BTN_COMPACT} bg-white dark:bg-[#0d1b33] text-[#087eaf] dark:text-sky-300 border-[#087eaf]/40 dark:border-sky-600/60 hover:bg-sky-100/70 dark:hover:bg-[#1a335c]`}
                >
                  <ArrowLeft size={12} />
                  <span>แสดงรายการทั้งหมด ({filteredSkus.length.toLocaleString()})</span>
                </button>
              </div>
            )}
            <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="bg-[#f7f9fb] dark:bg-[#0d1b33] border-b border-[#d9e0e5] dark:border-[#1e3a5f] text-[11.5px] font-bold text-[#556b82] dark:text-slate-300">
                  <th className="px-3 py-2 text-left whitespace-nowrap">รุ่นยาง / ยี่ห้อ &amp; ตำแหน่งจัดเก็บ</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">คงเหลือ &amp; สถานะสต๊อก</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">เกณฑ์ Min / ROP / Max &amp; DOS</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">รอบสั่งซื้อหลังเบิก / PR-PO</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">อายุเก็บล็อตเก่าสุด (FIFO)</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">มูลค่าสต๊อก (บาท)</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5ebf0] dark:divide-[#1e3a5f]">
                {visibleSkus.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 px-4 text-slate-500 dark:text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2.5">
                        <Package size={26} className="text-slate-400 dark:text-slate-500" />
                        <div className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                          {skuSummaries.length === 0
                            ? "ยังไม่มีรายการยางในทะเบียนสต๊อก"
                            : "ไม่พบรายการยางที่ตรงกับเงื่อนไขการค้นหา"}
                        </div>
                        <div className="text-[12px] text-slate-500 dark:text-slate-400">
                          {skuSummaries.length === 0
                            ? "เริ่มต้นด้วยการบันทึกรับเข้ายางใหม่ ระบบจะคำนวณสต๊อก ล็อต FIFO และรอบสั่งซื้อให้อัตโนมัติ"
                            : "ลองล้างคำค้นหาหรือเปลี่ยนตัวกรองสถานะเป็น 'สถานะทั้งหมด'"}
                        </div>
                        {skuSummaries.length === 0 ? (
                          <button
                            type="button"
                            onClick={onOpenInboundGeneral}
                            className={`${FIORI_BTN_SUCCESS} mt-1`}
                          >
                            <ArrowDownLeft size={14} />
                            <span>+ รับเข้ายางรายการแรก</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery("");
                              setStatusFilter("all");
                              setExpandedSkuKey(null);
                            }}
                            className={`${FIORI_BTN_SECONDARY} mt-1`}
                          >
                            แสดงรายการทั้งหมด
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  visibleSkus.map((item) => {
                    const isExpanded = expandedSkuKey === item.skuKey;
                    const rowUrgentBg =
                      item.reorderCycleStatus === "overdue" ||
                      item.stockLevelStatus === "out_of_stock"
                        ? "bg-rose-50/35 dark:bg-rose-950/15"
                        : item.reorderCycleStatus === "due_soon" ||
                            item.stockLevelStatus === "critical_min"
                          ? "bg-amber-50/30 dark:bg-amber-950/10"
                          : "";

                    return (
                      <React.Fragment key={item.skuKey}>
                        <tr
                          onClick={() => toggleExpandSku(item.skuKey)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded
                              ? "bg-sky-50/55 dark:bg-[#142748]"
                              : `${rowUrgentBg} hover:bg-[#f7f9fb] dark:hover:bg-[#162744]/70`
                          }`}
                        >
                          {/* Col 1: Tire Size, Brand, Bin, Vehicles */}
                          <td className="px-3 py-2 align-middle min-w-[185px]">
                            <div className="font-bold text-[12.5px] text-slate-900 dark:text-slate-100">
                              {item.tireSize}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">
                                {item.brand}
                              </span>
                              {item.effectivePolicy.storageLocation && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Bin: {item.effectivePolicy.storageLocation}</span>
                                </>
                              )}
                              {item.compatibleVehicles.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    ใช้กับ {item.compatibleVehicles.length} คัน
                                  </span>
                                </>
                              )}
                              {item.effectivePolicy.hasCustomOverride && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#087eaf] dark:text-sky-400 font-semibold">
                                    เกณฑ์เฉพาะรุ่น
                                  </span>
                                </>
                              )}
                            </div>
                          </td>

                          {/* Col 2: On Hand & Breakdown */}
                          <td className="px-3 py-2 align-middle">{renderStockLevelCell(item)}</td>

                          {/* Col 3: Min / ROP / Max & DOS */}
                          <td className="px-3 py-2 align-middle min-w-[130px] tabular-nums">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {item.effectivePolicy.minStock} / {item.effectivePolicy.reorderPoint} /{" "}
                              {item.effectivePolicy.maxStock}{" "}
                              <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                                เส้น
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              ใช้เฉลี่ย {item.monthlyUsageRate}/ด.
                              {item.daysOfSupply !== null ? ` · พอใช้ ${item.daysOfSupply} วัน` : ""}
                            </div>
                          </td>

                          {/* Col 4: Post-Withdrawal Reorder Countdown / PR-PO */}
                          <td className="px-3 py-2 align-middle">{renderReorderCycleCell(item)}</td>

                          {/* Col 5: FIFO Oldest Lot Shelf Age */}
                          <td className="px-3 py-2 align-middle">{renderShelfAgeCell(item)}</td>

                          {/* Col 6: Valuation */}
                          <td className="px-3 py-2 align-middle text-right min-w-[110px] tabular-nums whitespace-nowrap">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {item.stockValue.toLocaleString()}
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              @{item.weightedAvgUnitCost.toLocaleString()} บ./เส้น
                            </div>
                          </td>

                          {/* Col 7: Actions */}
                          <td
                            className="px-3 py-2 align-middle text-center whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openOrderModal(item)}
                                className={`${FIORI_BTN_COMPACT} ${
                                  item.activeOrder
                                    ? "bg-sky-50 text-[#087eaf] border-sky-300 hover:bg-sky-100 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-700"
                                    : item.needsLowStockAction || item.needsReorderCycleAction
                                      ? "bg-[#087eaf] hover:bg-[#075985] text-white border-transparent"
                                      : "bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] border-[#b9c9d2] dark:border-[#1e3a5f] hover:bg-[#edf7fb] hover:border-[#087eaf]"
                                }`}
                                title="บันทึกหรืออัปเดตสถานะสั่งซื้อ PR/PO"
                              >
                                <ShoppingCart size={12} />
                                <span>{item.activeOrder ? "อัปเดต PO" : "สั่งซื้อ"}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => openSkuPolicyModal(item)}
                                className={`${FIORI_BTN_COMPACT} bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] border-[#b9c9d2] dark:border-[#1e3a5f] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:hover:bg-[#152b4f]`}
                                title="ตั้งค่า Min/ROP/Max และรอบสั่งซื้อเฉพาะรุ่นนี้"
                              >
                                <SlidersHorizontal size={12} />
                                <span>ตั้งค่า</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleExpandSku(item.skuKey)}
                                className={`${FIORI_BTN_COMPACT} ${
                                  isExpanded
                                    ? "bg-[#087eaf] text-white border-[#087eaf]"
                                    : "bg-white dark:bg-[#0d1b33] text-slate-600 dark:text-slate-300 border-[#b9c9d2] dark:border-[#1e3a5f] hover:border-[#087eaf]"
                                }`}
                                title={isExpanded ? "ซ่อนคิวล็อต FIFO" : "ดูคิวล็อต FIFO และรายละเอียด"}
                              >
                                <span>FIFO</span>
                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Expanded FIFO Lot Queue & Replenishment Detail Drawer */}
                        {isExpanded && (
                          <tr className="bg-[#f8fafc] dark:bg-[#0c1930]">
                            <td colSpan={7} className="px-3.5 py-3">
                              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                                {/* Left (7 cols): FIFO Remaining Lot Queue */}
                                <div className="lg:col-span-7 space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-[12px] font-bold text-slate-800 dark:text-slate-100">
                                      คิวล็อตคงคลังแบบ FIFO (เรียงจากล็อตเก่าสุดที่ควรหยิบเบิกก่อน)
                                    </div>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                      คงเหลือ {item.fifoLots.length} ล็อต · เกณฑ์อายุเก็บสูงสุด{" "}
                                      {item.effectivePolicy.maxShelfLifeMonths} เดือน
                                    </span>
                                  </div>

                                  {item.fifoLots.length === 0 ? (
                                    <div className="p-3 rounded-[4px] border border-[#d5dce0] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] text-[12px] text-slate-500 dark:text-slate-400">
                                      ไม่มียางคงเหลือในคลัง (รับเข้าสะสม {item.inboundTotal} ·
                                      เบิกออกสะสม {item.outboundTotal})
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto rounded-[4px] border border-[#d5dce0] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38]">
                                      <table className="w-full text-[11.5px] border-collapse">
                                        <thead>
                                          <tr className="bg-[#f4f6f8] dark:bg-[#0d1b33] border-b border-[#e4eaee] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300">
                                            <th className="px-2.5 py-2 text-left font-semibold">
                                              ลำดับ / เลขที่รับเข้า
                                            </th>
                                            <th className="px-2.5 py-2 text-left font-semibold">
                                              DOT / วันผลิต / รับเข้า
                                            </th>
                                            <th className="px-2.5 py-2 text-left font-semibold">
                                              อายุเก็บ
                                            </th>
                                            <th className="px-2.5 py-2 text-right font-semibold">
                                              คงเหลือในล็อต
                                            </th>
                                            <th className="px-2.5 py-2 text-right font-semibold">
                                              ราคา/เส้น
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#e4eaee] dark:divide-[#1e3a5f] tabular-nums">
                                          {item.fifoLots.map((lot, idx) => (
                                            <tr key={lot.txId}>
                                              <td className="px-2.5 py-2">
                                                <div className="flex items-center gap-1.5">
                                                  <span className="font-bold text-slate-800 dark:text-slate-100">
                                                    #{idx + 1}
                                                  </span>
                                                  <span className="text-[#087eaf] dark:text-sky-400 font-semibold">
                                                    {lot.lotNo || lot.transactionNo}
                                                  </span>
                                                  {lot.isNextPick && (
                                                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                                      · หยิบเบิกก่อน
                                                    </span>
                                                  )}
                                                </div>
                                                {lot.storageLocation && (
                                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                                    Bin: {lot.storageLocation}
                                                  </div>
                                                )}
                                              </td>
                                              <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">
                                                <div>
                                                  {lot.dotCode ? `DOT ${lot.dotCode} · ` : ""}
                                                  {lot.manufactureDate
                                                    ? `ผลิต ${formatThaiShortDate(lot.manufactureDate)}`
                                                    : "ไม่ระบุวันผลิต"}
                                                </div>
                                                <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                                  รับเข้า {formatThaiShortDate(lot.receivedDate)}
                                                </div>
                                              </td>
                                              <td className="px-2.5 py-2">
                                                <span
                                                  className={`font-semibold ${
                                                    lot.shelfStatus === "expired"
                                                      ? "text-rose-700 dark:text-rose-400"
                                                      : lot.shelfStatus === "warning"
                                                        ? "text-amber-700 dark:text-amber-400"
                                                        : "text-slate-800 dark:text-slate-200"
                                                  }`}
                                                >
                                                  {formatThaiDurationFromDays(lot.shelfAgeDays)}
                                                </span>
                                              </td>
                                              <td className="px-2.5 py-2 text-right font-bold text-slate-900 dark:text-slate-100">
                                                {lot.remainingQty.toLocaleString()}{" "}
                                                <span className="font-normal text-slate-400">
                                                  / {lot.originalQty}
                                                </span>
                                              </td>
                                              <td className="px-2.5 py-2 text-right text-slate-700 dark:text-slate-300">
                                                {lot.unitCost.toLocaleString()} บ.
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>

                                {/* Right (5 cols): Replenishment Cycle, Active PR/PO & Compatible Fleet */}
                                <div className="lg:col-span-5 space-y-3">
                                  <div className="p-3 rounded-[4px] border border-[#d5dce0] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] space-y-2">
                                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#e4eaee] dark:border-[#1e3a5f]">
                                      <span className="text-[12px] font-bold text-slate-800 dark:text-slate-100">
                                        แผนการสั่งซื้อและรอบทดแทนหลังเบิก
                                      </span>
                                      <span className="text-[11px] font-semibold text-[#087eaf] dark:text-sky-400 tabular-nums">
                                        แนะนำสั่ง {item.suggestedOrderQty} เส้น
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 text-[11.5px] tabular-nums">
                                      <div>
                                        <span className="text-slate-500 dark:text-slate-400">
                                          รับเข้าล่าสุด:{" "}
                                        </span>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                          {formatThaiShortDate(item.lastInboundDate)}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500 dark:text-slate-400">
                                          เบิกออกล่าสุด:{" "}
                                        </span>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                          {formatThaiShortDate(item.lastOutboundDate)}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500 dark:text-slate-400">
                                          ระยะเวลาสั่งหลังเบิก:{" "}
                                        </span>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                          {item.effectivePolicy.reorderWindowDays} วัน
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500 dark:text-slate-400">
                                          Lead Time ผู้ขาย:{" "}
                                        </span>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                          {item.effectivePolicy.leadTimeDays} วัน
                                        </span>
                                      </div>
                                    </div>

                                    {item.activeOrder && (
                                      <div className="pt-2 border-t border-[#e4eaee] dark:border-[#1e3a5f] space-y-1 text-[11.5px] tabular-nums">
                                        <div className="font-bold text-[#087eaf] dark:text-sky-300">
                                          คำสั่งซื้อที่เปิดอยู่:{" "}
                                          {item.activeOrder.poNo || item.activeOrder.prNo || "-"} (
                                          {item.activeOrder.orderedQty} เส้น)
                                        </div>
                                        <div className="text-slate-600 dark:text-slate-300">
                                          ผู้ขาย: {item.activeOrder.supplier || "-"} · สั่งวันที่{" "}
                                          {formatThaiShortDate(item.activeOrder.orderDate)} · ETA{" "}
                                          {formatThaiShortDate(item.activeOrder.expectedArrivalDate)}
                                        </div>
                                        {item.activeOrder.notes && (
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                            หมายเหตุ: {item.activeOrder.notes}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    <div className="pt-2 flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => onOpenInboundFromSku(item)}
                                        className={`${FIORI_BTN_COMPACT} bg-emerald-600 hover:bg-emerald-700 text-white border-transparent`}
                                      >
                                        <ArrowDownLeft size={12} />
                                        <span>
                                          {item.activeOrder
                                            ? "รับเข้าตาม PO นี้"
                                            : "รับเข้ายางรุ่นนี้"}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openOrderModal(item)}
                                        className={`${FIORI_BTN_COMPACT} bg-white dark:bg-[#0d1b33] text-slate-700 dark:text-slate-200 border-[#b9c9d2] dark:border-[#1e3a5f] hover:border-[#087eaf]`}
                                      >
                                        <ShoppingCart size={12} />
                                        <span>
                                          {item.activeOrder ? "แก้ไข PR/PO" : "บันทึก PR/PO"}
                                        </span>
                                      </button>
                                    </div>
                                  </div>

                                  {item.compatibleVehicles.length > 0 && (
                                    <div className="p-3 rounded-[4px] border border-[#d5dce0] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] space-y-1.5">
                                      <div className="text-[11.5px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                        <Truck size={13} className="text-[#087eaf]" />
                                        <span>
                                          รถและหางลากที่ใช้ยางรุ่นนี้ ({item.compatibleVehicles.length}{" "}
                                          คัน)
                                        </span>
                                      </div>
                                      <div className="text-[11.5px] text-slate-700 dark:text-slate-300 leading-relaxed tabular-nums">
                                        {item.compatibleVehicles.join(" · ")}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
          </div>
        ) : (
          /* Sub-view B: In-Service Fleet Tire Age Table */
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="bg-[#f7f9fb] dark:bg-[#0d1b33] border-b border-[#d9e0e5] dark:border-[#1e3a5f] text-[11.5px] font-bold text-[#556b82] dark:text-slate-300">
                  <th className="px-3 py-2 text-left whitespace-nowrap">รถ / หางลาก</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">ตำแหน่งล้อ</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">รุ่นยาง &amp; ยี่ห้อที่ติดตั้งล่าสุด</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">วันที่เปลี่ยน &amp; ชม.รถ</th>
                  <th className="px-3 py-2 text-left whitespace-nowrap">อายุใช้งานปัจจุบัน</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">สถานะอายุใช้งาน</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5ebf0] dark:divide-[#1e3a5f]">
                {filteredInService.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 px-4 text-slate-500 dark:text-slate-400">
                      {inServiceTires.length === 0
                        ? "ยังไม่มีประวัติการเบิกเปลี่ยนยางลงรถ (เมื่อมีการเบิกเปลี่ยนยาง ระบบจะติดตามอายุยางของรถแต่ละคันและตำแหน่งล้อให้อัตโนมัติ)"
                        : "ไม่พบรายการรถที่ตรงกับเงื่อนไขการค้นหา"}
                    </td>
                  </tr>
                ) : (
                  filteredInService.map((slot) => {
                    const isOverdue = slot.serviceStatus === "overdue";
                    const isWarn = slot.serviceStatus === "warning";
                    const pct = Math.min(
                      100,
                      Math.round((slot.inServiceMonths / Math.max(1, slot.maxServiceLifeMonths)) * 100)
                    );
                    return (
                      <tr
                        key={slot.key}
                        className={`transition-colors ${
                          isOverdue
                            ? "bg-rose-50/35 dark:bg-rose-950/15"
                            : isWarn
                              ? "bg-amber-50/30 dark:bg-amber-950/10"
                              : "hover:bg-[#f7f9fb] dark:hover:bg-[#162744]/70"
                        }`}
                      >
                        <td className="px-3 py-2 align-middle whitespace-nowrap">
                          <div className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {slot.vehicleId}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[170px]">
                            {slot.vehicleDescription || (slot.isTrailer ? "หางลาก TTL" : "รถใช้งาน")}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-middle font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {slot.wheelPosition}
                        </td>
                        <td className="px-3 py-2 align-middle min-w-[175px]">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {slot.tireSize}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {slot.brand} · {slot.tireTypesSummary}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-middle whitespace-nowrap tabular-nums">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {formatThaiShortDate(slot.installedDate)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {slot.installedOperatingHours !== undefined
                              ? `ชม.รถ ${slot.installedOperatingHours.toLocaleString()} ชม.`
                              : `ช่าง: ${slot.technician}`}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-middle min-w-[150px] tabular-nums">
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`font-bold ${
                                isOverdue
                                  ? "text-rose-700 dark:text-rose-400"
                                  : isWarn
                                    ? "text-amber-700 dark:text-amber-400"
                                    : "text-slate-900 dark:text-slate-100"
                              }`}
                            >
                              {formatThaiDurationFromDays(slot.inServiceDays)}
                            </span>
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              / {slot.maxServiceLifeMonths} ด.
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1a2f52] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isOverdue
                                  ? "bg-rose-600"
                                  : isWarn
                                    ? "bg-amber-500"
                                    : "bg-emerald-500"
                              }`}
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-2 align-middle text-center whitespace-nowrap">
                          <span
                            className={`text-[11.5px] font-bold ${
                              isOverdue
                                ? "text-rose-700 dark:text-rose-400"
                                : isWarn
                                  ? "text-amber-700 dark:text-amber-400"
                                  : "text-emerald-700 dark:text-emerald-400"
                            }`}
                          >
                            {isOverdue
                              ? "เกินอายุมาตรฐาน"
                              : isWarn
                                ? "ใกล้ครบอายุเปลี่ยน"
                                : "ใช้งานปกติ"}
                          </span>
                        </td>
                        <td className="px-3 py-2 align-middle text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenOutboundForSlot(slot.vehicleId, slot.wheelPosition)
                            }
                            className={`${FIORI_BTN_COMPACT} bg-[#087eaf] hover:bg-[#075985] text-white border-transparent`}
                          >
                            <ArrowUpRight size={12} />
                            <span>เบิกเปลี่ยนยาง</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: Global Tire Stock Policy Settings */}
      {isGlobalPolicyOpen && (
        <div className="fixed inset-0 z-[1150] bg-slate-950/60 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#111e38] border border-[#d5dce0] dark:border-[#1e3a5f] rounded-[6px] w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#d5dce0] dark:border-[#1e3a5f] bg-[#f4f6f8] dark:bg-[#0d1b33] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-bold text-slate-900 dark:text-slate-100">
                  ตั้งค่าเกณฑ์มาตรฐานสต๊อกยางทั้งระบบ (Global Policy)
                </h3>
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                  ใช้เป็นค่าเริ่มต้นสำหรับยางทุกรุ่น และสามารถปรับแต่งแยกเฉพาะรายรุ่นได้จากปุ่ม "ตั้งค่า" ในตาราง
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGlobalPolicyOpen(false)}
                className="p-1.5 rounded text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={handleSubmitGlobalPolicy}
              className="flex-1 overflow-y-auto p-5 space-y-4 text-[12.5px]"
            >
              {/* Section 1: Stock Levels */}
              <div className="space-y-2.5">
                <div className="text-[12px] font-bold text-slate-800 dark:text-slate-200 pb-1 border-b border-[#e4eaee] dark:border-[#1e3a5f]">
                  1. ระดับสต๊อกมาตรฐาน (Min / Reorder Point / Max)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={FIORI_LABEL}>สต๊อกขั้นต่ำวิกฤต (Min Stock / เส้น)</label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={gpMin}
                      onChange={(e) => setGpMin(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>จุดแจ้งเตือนสั่งซื้อ (ROP / เส้น)</label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={gpRop}
                      onChange={(e) => setGpRop(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>สต๊อกเป้าหมายสูงสุด (Max Stock / เส้น)</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={gpMax}
                      onChange={(e) => setGpMax(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Post-Withdrawal Reorder Window */}
              <div className="space-y-2.5">
                <div className="text-[12px] font-bold text-slate-800 dark:text-slate-200 pb-1 border-b border-[#e4eaee] dark:border-[#1e3a5f]">
                  2. กำหนดระยะเวลาต้องสั่งซื้อเพิ่มหลังการเบิกใช้งาน
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {REORDER_WINDOW_PRESETS.map((preset) => {
                    const active = Number(gpReorderDays) === preset.days;
                    return (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => setGpReorderDays(String(preset.days))}
                        className={`h-[28px] px-2.5 rounded-[4px] !text-[12px] !font-semibold !leading-none border transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? "bg-[#087eaf] text-white border-[#087eaf]"
                            : "bg-white dark:bg-[#0c1930] text-slate-700 dark:text-slate-200 border-[#b9c9d2] dark:border-[#1e3a5f] hover:border-[#087eaf]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={FIORI_LABEL}>ต้องสั่งเพิ่มภายใน (วันหลังเบิก) *</label>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={gpReorderDays}
                      onChange={(e) => setGpReorderDays(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>แจ้งเตือนล่วงหน้าก่อนครบกำหนด (วัน)</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={gpWarnDays}
                      onChange={(e) => setGpWarnDays(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>ระยะเวลารอสินค้า Lead Time (วัน)</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={gpLeadDays}
                      onChange={(e) => setGpLeadDays(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Tire Aging Thresholds (Shelf FIFO + In-Service) */}
              <div className="space-y-2.5">
                <div className="text-[12px] font-bold text-slate-800 dark:text-slate-200 pb-1 border-b border-[#e4eaee] dark:border-[#1e3a5f]">
                  3. เกณฑ์อายุยางในคลัง (FIFO Shelf Life) และอายุใช้งานบนรถ (In-Service)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className={FIORI_LABEL}>อายุเก็บในคลังสูงสุด (เดือน)</label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={gpShelfMonths}
                      onChange={(e) => setGpShelfMonths(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>เตือนก่อนหมดอายุเก็บ (เดือน)</label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={gpShelfWarnMonths}
                      onChange={(e) => setGpShelfWarnMonths(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>อายุใช้งานบนรถ (เดือน)</label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={gpServiceMonths}
                      onChange={(e) => setGpServiceMonths(e.target.value)}
                      required
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>อายุใช้งานบนรถ (ชั่วโมง)</label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={gpServiceHours}
                      onChange={(e) => setGpServiceHours(e.target.value)}
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#e4eaee] dark:border-[#1e3a5f] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsGlobalPolicyOpen(false)}
                  className={FIORI_BTN_SECONDARY}
                >
                  ยกเลิก
                </button>
                <button type="submit" disabled={isSaving} className={FIORI_BTN_PRIMARY}>
                  {isSaving ? "กำลังบันทึก..." : "บันทึกเกณฑ์มาตรฐานกลาง"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Per-SKU Policy Override Modal */}
      {editingSkuPolicy && (
        <div className="fixed inset-0 z-[1150] bg-slate-950/60 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#111e38] border border-[#d5dce0] dark:border-[#1e3a5f] rounded-[6px] w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#d5dce0] dark:border-[#1e3a5f] bg-[#f4f6f8] dark:bg-[#0d1b33] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[14px] font-bold text-slate-900 dark:text-slate-100 truncate">
                  ตั้งค่าเกณฑ์เฉพาะรุ่น: {editingSkuPolicy.tireSize} ({editingSkuPolicy.brand})
                </h3>
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                  เว้นว่างช่องที่ไม่ต้องการแก้ไข เพื่อสืบทอดค่าจากเกณฑ์มาตรฐานกลางโดยอัตโนมัติ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSkuPolicy(null)}
                className="p-1.5 rounded text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={handleSubmitSkuPolicy}
              className="flex-1 overflow-y-auto p-5 space-y-4 text-[12.5px]"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIORI_LABEL}>Min Stock (เส้น)</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={skuMin}
                    onChange={(e) => setSkuMin(e.target.value)}
                    placeholder={`ค่ากลาง: ${globalPolicy.defaultMinStock}`}
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>จุดสั่งซื้อ ROP (เส้น)</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={skuRop}
                    onChange={(e) => setSkuRop(e.target.value)}
                    placeholder={`ค่ากลาง: ${globalPolicy.defaultReorderPoint}`}
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>Max Stock (เส้น)</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={skuMax}
                    onChange={(e) => setSkuMax(e.target.value)}
                    placeholder={`ค่ากลาง: ${globalPolicy.defaultMaxStock}`}
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                    รอบสั่งซื้อหลังเบิก:
                  </span>
                  {REORDER_WINDOW_PRESETS.map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => setSkuReorderDays(String(preset.days))}
                      className={`h-[28px] px-2.5 rounded-[4px] !text-[12px] !font-semibold !leading-none border transition-colors cursor-pointer ${
                        Number(skuReorderDays) === preset.days
                          ? "bg-[#087eaf] text-white border-[#087eaf]"
                          : "bg-white dark:bg-[#0c1930] text-slate-600 dark:text-slate-300 border-[#b9c9d2] dark:border-[#1e3a5f] hover:border-[#087eaf]"
                      }`}
                    >
                      {preset.days} วัน
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={FIORI_LABEL}>สั่งซื้อภายใน (วันหลังเบิก)</label>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={skuReorderDays}
                      onChange={(e) => setSkuReorderDays(e.target.value)}
                      placeholder={`ค่ากลาง: ${globalPolicy.defaultReorderWindowDays} วัน`}
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>แจ้งเตือนล่วงหน้า (วัน)</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={skuWarnDays}
                      onChange={(e) => setSkuWarnDays(e.target.value)}
                      placeholder={`ค่ากลาง: ${globalPolicy.defaultWarningBeforeDays} วัน`}
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={FIORI_LABEL}>Lead Time ผู้ขาย (วัน)</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={skuLeadDays}
                      onChange={(e) => setSkuLeadDays(e.target.value)}
                      placeholder={`ค่ากลาง: ${globalPolicy.defaultLeadTimeDays} วัน`}
                      className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={FIORI_LABEL}>อายุเก็บในคลังสูงสุด (เดือน)</label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={skuShelfMonths}
                    onChange={(e) => setSkuShelfMonths(e.target.value)}
                    placeholder={`ค่ากลาง: ${globalPolicy.defaultMaxShelfLifeMonths} เดือน`}
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>อายุใช้งานบนรถมาตรฐาน (เดือน)</label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={skuServiceMonths}
                    onChange={(e) => setSkuServiceMonths(e.target.value)}
                    placeholder={`ค่ากลาง: ${globalPolicy.defaultMaxServiceLifeMonths} เดือน`}
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>ตำแหน่งจัดเก็บ (Storage Bin / Rack)</label>
                  <input
                    type="text"
                    value={skuBin}
                    onChange={(e) => setSkuBin(e.target.value)}
                    placeholder="เช่น Rack T-01, Zone ยางหน้า"
                    className={FIORI_CONTROL_INPUT}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>ผู้จัดจำหน่ายหลัก (Preferred Supplier)</label>
                  <input
                    type="text"
                    value={skuSupplier}
                    onChange={(e) => setSkuSupplier(e.target.value)}
                    placeholder="เช่น บจก. สยามไทร์ อินดัสเทรียล"
                    className={FIORI_CONTROL_INPUT}
                  />
                </div>
              </div>

              <div>
                <label className={FIORI_LABEL}>หมายเหตุเฉพาะรุ่น</label>
                <input
                  type="text"
                  value={skuNotes}
                  onChange={(e) => setSkuNotes(e.target.value)}
                  placeholder="เงื่อนไขการจัดซื้อหรือการเก็บรักษาเพิ่มเติม..."
                  className={FIORI_CONTROL_INPUT}
                />
              </div>

              <div className="pt-3 border-t border-[#e4eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                {editingSkuPolicy.effectivePolicy.hasCustomOverride ? (
                  <button
                    type="button"
                    onClick={handleResetSkuPolicyToGlobal}
                    disabled={isSaving}
                    className={`${FIORI_BTN_SECONDARY} text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900`}
                  >
                    <RotateCcw size={13} />
                    <span>รีเซ็ตเป็นค่ากลาง</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSkuPolicy(null)}
                    className={FIORI_BTN_SECONDARY}
                  >
                    ยกเลิก
                  </button>
                  <button type="submit" disabled={isSaving} className={FIORI_BTN_PRIMARY}>
                    {isSaving ? "กำลังบันทึก..." : "บันทึกเกณฑ์เฉพาะรุ่น"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: PR / PO Replenishment Tracking Modal */}
      {editingOrderSku && (
        <div className="fixed inset-0 z-[1150] bg-slate-950/60 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-[#111e38] border border-[#d5dce0] dark:border-[#1e3a5f] rounded-[6px] w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#d5dce0] dark:border-[#1e3a5f] bg-[#f4f6f8] dark:bg-[#0d1b33] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[14px] font-bold text-slate-900 dark:text-slate-100 truncate">
                  บันทึกสถานะการสั่งซื้อ (PR / PO)
                </h3>
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                  {editingOrderSku.tireSize} ({editingOrderSku.brand}) · คงเหลือ{" "}
                  {editingOrderSku.onHand} เส้น · แนะนำสั่ง {editingOrderSku.suggestedOrderQty} เส้น
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrderSku(null)}
                className="p-1.5 rounded text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={handleSubmitOrder}
              className="flex-1 overflow-y-auto p-5 space-y-3.5 text-[12.5px]"
            >
              <div>
                <label className={FIORI_LABEL}>ขั้นตอนการจัดซื้อ *</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "PR_OPEN", label: "เปิดใบขอซื้อ (PR)" },
                      { id: "PO_ISSUED", label: "ออกใบสั่งซื้อแล้ว (PO)" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOrderStatus(opt.id)}
                      className={`h-[34px] px-3 rounded-[4px] border !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer ${
                        orderStatus === opt.id
                          ? "bg-[#087eaf] text-white border-[#087eaf]"
                          : "bg-white dark:bg-[#0c1930] text-slate-700 dark:text-slate-200 border-[#b9c9d2] dark:border-[#1e3a5f]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={FIORI_LABEL}>เลขที่ PR (ใบขอซื้อ)</label>
                  <input
                    type="text"
                    value={orderPrNo}
                    onChange={(e) => setOrderPrNo(e.target.value)}
                    placeholder="เช่น PR-2026-0142"
                    className={FIORI_CONTROL_INPUT}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>เลขที่ PO (ใบสั่งซื้อ)</label>
                  <input
                    type="text"
                    value={orderPoNo}
                    onChange={(e) => setOrderPoNo(e.target.value)}
                    placeholder="เช่น PO-2026-0881"
                    className={FIORI_CONTROL_INPUT}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={FIORI_LABEL}>จำนวนที่สั่ง (เส้น) *</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={orderQty}
                    onChange={(e) => setOrderQty(e.target.value)}
                    required
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>วันที่สั่งซื้อ *</label>
                  <input
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    required
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className={FIORI_LABEL}>วันคาดว่าจะได้รับ (ETA)</label>
                  <input
                    type="date"
                    value={orderEta}
                    onChange={(e) => setOrderEta(e.target.value)}
                    className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label className={FIORI_LABEL}>ผู้จัดจำหน่าย (Supplier)</label>
                <input
                  type="text"
                  value={orderSupplier}
                  onChange={(e) => setOrderSupplier(e.target.value)}
                  placeholder="ชื่อบริษัท/ร้านผู้จำหน่ายยาง"
                  className={FIORI_CONTROL_INPUT}
                />
              </div>

              <div>
                <label className={FIORI_LABEL}>หมายเหตุการจัดซื้อ</label>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="รายละเอียดเพิ่มเติม เช่น นัดส่งรอบเช้า..."
                  className={FIORI_CONTROL_INPUT}
                />
              </div>

              <div className="pt-3 border-t border-[#e4eaee] dark:border-[#1e3a5f] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {editingOrderSku.activeOrder && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const target = editingOrderSku;
                          setEditingOrderSku(null);
                          onOpenInboundFromSku(target);
                        }}
                        className={FIORI_BTN_SUCCESS}
                      >
                        <ArrowDownLeft size={13} />
                        <span>รับเข้าตาม PO</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClearActiveOrder}
                        disabled={isSaving}
                        className={`${FIORI_BTN_SECONDARY} text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900`}
                      >
                        ยกเลิก PO
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setEditingOrderSku(null)}
                    className={FIORI_BTN_SECONDARY}
                  >
                    ปิด
                  </button>
                  <button type="submit" disabled={isSaving} className={FIORI_BTN_PRIMARY}>
                    {isSaving ? "กำลังบันทึก..." : "บันทึกสถานะสั่งซื้อ"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
