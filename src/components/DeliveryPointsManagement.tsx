/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  DoorOpen,
  Edit3,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  MhDeliveryPointRecord,
  deleteMhDeliveryPointFromCloud,
  extractUniqueDeliveryPointNames,
  loadCachedMhDeliveryPoints,
  saveMhDeliveryPointToCloud,
  saveMhDeliveryPointsBatchToCloud,
  subscribeToMhDeliveryPoints,
} from "../services/forkliftDataService";
import { appendWmsActivityLog } from "../services/authWorkforceService";

interface DeliveryPointsManagementProps {
  onNavigateToTransport?: () => void;
}

const STARTER_DELIVERY_POINTS: Array<{ deliveryPoint: string; gate: string }> = [
  { deliveryPoint: "อาคาร A", gate: "ประตู A1" },
  { deliveryPoint: "อาคาร A", gate: "ประตู A2" },
  { deliveryPoint: "อาคาร B", gate: "ประตู B1" },
  { deliveryPoint: "อาคาร C", gate: "ประตู C1" },
  { deliveryPoint: "ลานพักสินค้า", gate: "-" },
];

// ============================================================================
// SAP Fiori Horizon / Quartz Enterprise Control Tokens (Matched with TransportOperations)
// ============================================================================
const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_CONTROL_INPUT =
  "h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] !font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const FIORI_CONTROL_SELECT = `${FIORI_CONTROL_INPUT} cursor-pointer`;

const FIORI_BTN_BASE =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;

const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_COMPACT_SUCCESS = `${FIORI_BTN_COMPACT_BASE} border-[#a7d7bc] bg-[#f1f8f4] text-[#107e3e] hover:bg-[#e2f3ea] hover:border-[#107e3e] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60`;
const FIORI_BTN_COMPACT_DANGER = `${FIORI_BTN_COMPACT_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;
const FIORI_BTN_COMPACT_DANGER_SOLID = `${FIORI_BTN_COMPACT_BASE} border-[#bb0000] bg-[#bb0000] text-white hover:bg-[#991b1b] hover:border-[#991b1b] dark:border-[#dc2626] dark:bg-[#dc2626] dark:text-white dark:hover:bg-[#b91c1c] dark:hover:border-[#b91c1c]`;

export function DeliveryPointsManagement({
  onNavigateToTransport,
}: DeliveryPointsManagementProps) {
  const [points, setPoints] = useState<MhDeliveryPointRecord[]>(() =>
    loadCachedMhDeliveryPoints()
  );
  const [deliveryPointInput, setDeliveryPointInput] = useState<string>("");
  const [gateInput, setGateInput] = useState<string>("");
  const [editingRecord, setEditingRecord] = useState<MhDeliveryPointRecord | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [pointFilter, setPointFilter] = useState<string>("All");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    text: string;
    type: "success" | "error";
  } | null>(null);

  useEffect(() => {
    const unsub = subscribeToMhDeliveryPoints((cloudPoints) => {
      setPoints(cloudPoints);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const uniqueDeliveryPoints = useMemo(
    () => extractUniqueDeliveryPointNames(points),
    [points]
  );

  const specifiedGateCount = useMemo(
    () => points.filter((p) => p.gate && p.gate.trim() !== "" && p.gate.trim() !== "-").length,
    [points]
  );

  const filteredPoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return points.filter((p) => {
      if (pointFilter !== "All" && p.deliveryPoint !== pointFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.deliveryPoint.toLowerCase().includes(q) ||
        p.gate.toLowerCase().includes(q)
      );
    });
  }, [points, searchQuery, pointFilter]);

  const hasActiveFilters = searchQuery.trim() !== "" || pointFilter !== "All";

  const resetForm = () => {
    setDeliveryPointInput("");
    setGateInput("");
    setEditingRecord(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPoint = deliveryPointInput.trim();
    const cleanGate = gateInput.trim() || "-";

    if (!cleanPoint) {
      setFeedback({ text: "กรุณาระบุชื่อจุดส่งสินค้า / อาคาร", type: "error" });
      return;
    }

    const isDuplicate = points.some(
      (p) =>
        p.id !== editingRecord?.id &&
        p.deliveryPoint.trim().toLowerCase() === cleanPoint.toLowerCase() &&
        p.gate.trim().toLowerCase() === cleanGate.toLowerCase()
    );
    if (isDuplicate) {
      setFeedback({
        text: `จุดส่งสินค้า "${cleanPoint}" (${cleanGate}) มีอยู่ในรายการแล้ว`,
        type: "error",
      });
      return;
    }

    setIsSaving(true);
    try {
      const ok = await saveMhDeliveryPointToCloud({
        id: editingRecord?.id,
        deliveryPoint: cleanPoint,
        gate: cleanGate,
        createdAt: editingRecord?.createdAt,
      });

      if (!ok) {
        setFeedback({
          text: "บันทึกข้อมูลลงเครื่องแล้ว (กำลังรอเชื่อมต่อ Cloud)",
          type: "success",
        });
      } else {
        setFeedback({
          text: editingRecord
            ? `แก้ไขจุดส่งสินค้า "${cleanPoint} (${cleanGate})" เรียบร้อย`
            : `เพิ่มจุดส่งสินค้า "${cleanPoint} (${cleanGate})" เรียบร้อย`,
          type: "success",
        });
      }

      // Optimistically reflect local cache immediately
      setPoints(loadCachedMhDeliveryPoints());

      void appendWmsActivityLog({
        module: "Delivery Points",
        sectionId: "fleet_ops",
        reference: cleanPoint,
        activity: editingRecord
          ? `แก้ไขจุดส่งสินค้า: ${cleanPoint} · ${cleanGate}`
          : `เพิ่มจุดส่งสินค้า: ${cleanPoint} · ${cleanGate}`,
        status: "Completed",
      });

      resetForm();
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditClick = (record: MhDeliveryPointRecord) => {
    setEditingRecord(record);
    setDeliveryPointInput(record.deliveryPoint);
    setGateInput(record.gate === "-" ? "" : record.gate);
    setConfirmDeleteId(null);
  };

  const handleDelete = async (record: MhDeliveryPointRecord) => {
    await deleteMhDeliveryPointFromCloud(record.id);
    setPoints(loadCachedMhDeliveryPoints());
    setConfirmDeleteId(null);
    if (editingRecord?.id === record.id) {
      resetForm();
    }
    setFeedback({
      text: `ลบจุดส่งสินค้า "${record.deliveryPoint} (${record.gate})" เรียบร้อย`,
      type: "success",
    });

    void appendWmsActivityLog({
      module: "Delivery Points",
      sectionId: "fleet_ops",
      reference: record.deliveryPoint,
      activity: `ลบจุดส่งสินค้า: ${record.deliveryPoint} · ${record.gate}`,
      status: "Completed",
    });
  };

  const handleSeedStarterPoints = async () => {
    setIsSaving(true);
    try {
      await saveMhDeliveryPointsBatchToCloud(STARTER_DELIVERY_POINTS);
      setPoints(loadCachedMhDeliveryPoints());
      setFeedback({
        text: "เพิ่มจุดส่งสินค้าตัวอย่างเรียบร้อยแล้ว",
        type: "success",
      });
      void appendWmsActivityLog({
        module: "Delivery Points",
        sectionId: "fleet_ops",
        reference: "STARTER",
        activity: `เพิ่มจุดส่งสินค้าเริ่มต้น ${STARTER_DELIVERY_POINTS.length} รายการ`,
        status: "Completed",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-3 text-[#1d2d3e] dark:text-slate-100">
      {/* Feedback Toast */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-[6px] border px-3.5 py-2 text-[12px] font-semibold ${
            feedback.type === "success"
              ? "border-[#a7d7bc] bg-[#f1f8f4] text-[#107e3e] dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-[#fca5a5] bg-[#fff5f5] text-[#bb0000] dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 size={14} className="shrink-0 text-[#107e3e] dark:text-emerald-400" />
            ) : (
              <AlertTriangle size={14} className="shrink-0 text-[#bb0000] dark:text-rose-400" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] !text-[12px] opacity-75 transition-opacity hover:opacity-100 cursor-pointer"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. SAP FIORI OBJECT HEADER + COMPACT KPI STRIP                        */}
      {/* ===================================================================== */}
      <section aria-label="สรุปจุดส่งสินค้าและประตู" className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-[#b9d9eb] bg-[#edf7fb] text-[#087eaf] dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
              <MapPin size={14} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[13px] font-bold text-[#1d2d3e] sm:text-[13.5px] dark:text-white">
                กำหนดจุดส่งสินค้าและประตู (Delivery Points &amp; Gates)
              </h2>
              <p className="truncate text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                รายชื่อในคอลัมน์ &quot;จุดส่งสินค้า&quot; จะถูกดึงไปใช้เป็นตัวเลือก ต้นทาง และ ปลายทาง ในฟอร์มบันทึกงานย้ายสินค้าอัตโนมัติ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onNavigateToTransport && (
              <button
                type="button"
                onClick={onNavigateToTransport}
                className={FIORI_BTN_COMPACT_SECONDARY}
              >
                <span>ไปหน้าบันทึกงานย้ายสินค้า</span>
                <ArrowRight size={12} className="shrink-0" />
              </button>
            )}
          </div>
        </div>

        {/* 3-Column Compact KPI Strip (Matched with TransportOperations) */}
        <div className="grid grid-cols-2 divide-y divide-[#e5ebf0] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#1e3a5f]">
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              จุดส่งสินค้า / อาคาร
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                {uniqueDeliveryPoints.length}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                จุด
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              รายการจุดและประตูทั้งหมด
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                {points.length}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                รายการ
              </span>
            </div>
          </div>

          <div className="col-span-2 flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:col-span-1 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ประตูที่กำหนดหมายเลข
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                {specifiedGateCount}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                ประตู
                {hasActiveFilters && (
                  <span className="ml-1 text-[#087eaf] dark:text-[#38bdf8]">
                    (แสดง {filteredPoints.length})
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. ADD / EDIT FORM PANEL                                              */}
      {/* ===================================================================== */}
      <form onSubmit={handleSubmit} className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-[#b9d9eb] bg-[#edf7fb] text-[#087eaf] dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
              <Plus size={13} />
            </div>
            <h3 className="truncate text-[13px] font-bold text-[#1d2d3e] dark:text-white">
              {editingRecord
                ? `แก้ไขข้อมูล: ${editingRecord.deliveryPoint} (${editingRecord.gate})`
                : "เพิ่มจุดส่งสินค้า / อาคาร และประตู"}
            </h3>
          </div>
          {editingRecord && (
            <button
              type="button"
              onClick={resetForm}
              className={FIORI_BTN_COMPACT_SECONDARY}
            >
              <X size={12} className="shrink-0" />
              <span>ยกเลิกการแก้ไข</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 px-4 py-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <label
              htmlFor="dp-name-input"
              className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300"
            >
              <Building2 size={12} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span>จุดส่งสินค้า *</span>
            </label>
            <input
              id="dp-name-input"
              type="text"
              value={deliveryPointInput}
              onChange={(e) => setDeliveryPointInput(e.target.value)}
              placeholder="เช่น อาคาร A, อาคาร B, ลานพักสินค้า"
              list="existing-delivery-points-list"
              required
              className={FIORI_CONTROL_INPUT}
            />
            <datalist id="existing-delivery-points-list">
              {uniqueDeliveryPoints.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-4">
            <label
              htmlFor="dp-gate-input"
              className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300"
            >
              <DoorOpen size={12} className="text-[#107e3e] dark:text-emerald-400" />
              <span>ประตู</span>
            </label>
            <input
              id="dp-gate-input"
              type="text"
              value={gateInput}
              onChange={(e) => setGateInput(e.target.value)}
              placeholder="เช่น ประตู A2, ประตู B1"
              className={FIORI_CONTROL_INPUT}
            />
          </div>

          <div className="flex gap-2 sm:col-span-3">
            <button
              type="submit"
              disabled={isSaving}
              className={`${FIORI_BTN_PRIMARY} w-full`}
            >
              <Plus size={13} className="shrink-0" />
              <span>{editingRecord ? "บันทึกการแก้ไข" : "เพิ่มจุดส่งสินค้า"}</span>
            </button>
          </div>
        </div>
      </form>

      {/* ===================================================================== */}
      {/* 3. DELIVERY POINTS TABLE PANEL                                        */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-[13px] font-bold whitespace-nowrap text-[#1d2d3e] sm:text-[13.5px] dark:text-white">
              ตารางกำหนดจุดส่งสินค้าและประตู
            </h3>
            <span className="shrink-0 font-mono text-[12px] font-semibold text-[#6a6d70] tabular-nums whitespace-nowrap dark:text-slate-400">
              ({filteredPoints.length}/{points.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {points.length === 0 && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSeedStarterPoints}
                className={FIORI_BTN_COMPACT_SUCCESS}
              >
                <Sparkles size={12} className="shrink-0" />
                <span>เพิ่มจุดตัวอย่างเริ่มต้น</span>
              </button>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setPointFilter("All");
                }}
                className={FIORI_BTN_COMPACT_SECONDARY}
              >
                <RotateCcw size={12} className="shrink-0" />
                <span>ล้างตัวกรอง</span>
              </button>
            )}
          </div>
        </div>

        {/* SAP Fiori Filter Toolbar: Uniform 34px Control Row */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-[#d9e0e5] bg-white px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0f1d36]">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#6a6d70] dark:text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาจุดส่งสินค้า / ประตู..."
              className={`${FIORI_CONTROL_INPUT} pl-8`}
            />
          </div>

          {uniqueDeliveryPoints.length > 0 && (
            <div className="w-full sm:w-[220px]">
              <select
                aria-label="กรองตามจุดส่งสินค้า"
                value={pointFilter}
                onChange={(e) => setPointFilter(e.target.value)}
                className={FIORI_CONTROL_SELECT}
              >
                <option value="All">จุดส่งสินค้าทั้งหมด ({uniqueDeliveryPoints.length})</option>
                {uniqueDeliveryPoints.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f7f9fb] text-[11.5px] font-bold text-[#556b82] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300">
                <th className="whitespace-nowrap px-3 py-2">จุดส่งสินค้า</th>
                <th className="whitespace-nowrap px-3 py-2">ประตู</th>
                <th className="whitespace-nowrap px-3 py-2 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ebf0] text-[12.5px] dark:divide-[#1e3a5f]">
              {filteredPoints.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-8 text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                  >
                    {points.length === 0
                      ? 'ยังไม่มีข้อมูลจุดส่งสินค้า — กรุณาเพิ่มด้านบน หรือกด "เพิ่มจุดตัวอย่างเริ่มต้น"'
                      : "ไม่พบรายการจุดส่งสินค้าที่ตรงกับคำค้นหา"}
                  </td>
                </tr>
              ) : (
                filteredPoints.map((row) => {
                  const isConfirmingDelete = confirmDeleteId === row.id;
                  const isEditingThis = editingRecord?.id === row.id;
                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isEditingThis
                          ? "bg-[#edf7fb]/70 dark:bg-[#0d2442]/70"
                          : "hover:bg-[#f7f9fb] dark:hover:bg-[#162749]/40"
                      }`}
                    >
                      <td className="whitespace-nowrap px-3 py-2 font-semibold text-[#1d2d3e] dark:text-slate-100">
                        <span className="inline-flex items-center gap-1.5">
                          <Building2
                            size={13}
                            className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]"
                          />
                          <span>{row.deliveryPoint}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-medium text-[#374759] dark:text-slate-200">
                        <span className="inline-flex items-center gap-1.5">
                          <DoorOpen
                            size={13}
                            className="shrink-0 text-[#107e3e] dark:text-emerald-400"
                          />
                          <span>{row.gate}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditClick(row)}
                            className={FIORI_BTN_COMPACT_SECONDARY}
                          >
                            <Edit3 size={12} className="shrink-0" />
                            <span>แก้ไข</span>
                          </button>

                          {isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(row)}
                                className={FIORI_BTN_COMPACT_DANGER_SOLID}
                              >
                                <Trash2 size={12} className="shrink-0" />
                                <span>ยืนยันลบ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className={FIORI_BTN_COMPACT_SECONDARY}
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(row.id)}
                              className={FIORI_BTN_COMPACT_DANGER}
                            >
                              <Trash2 size={12} className="shrink-0" />
                              <span>ลบ</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
