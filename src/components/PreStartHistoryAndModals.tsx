/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  Loader2,
  Search,
  ShieldCheck,
  UserCheck,
  X,
  ZoomIn,
} from "lucide-react";
import { Vehicle } from "../types/officer";
import {
  MhPreStartInspectionRecord,
} from "../services/forkliftDataService";
import {
  getVehicleSearchableText,
  PreStartVehicleCategoryKey,
} from "../utils/vehicleHelpers";

export interface PreStartGuidePreviewItem {
  id?: string;
  orderNo?: number;
  categoryThai: string;
  categoryEnglish?: string;
  criteriaLines?: string[];
  imageUrl?: string;
  sectionId?: string;
}

export interface PreStartSectionMeta {
  id: "before_use" | "after_start" | "after_use_running";
  title: string;
  shortTitle: string;
  startOrder: number;
  endOrder: number;
}

export interface PreStartCategoryTabMeta {
  key: PreStartVehicleCategoryKey;
  label: string;
  shortCode: string;
}

export interface LightboxImageData {
  src: string;
  title: string;
  subtitle?: string;
  criteriaLines?: string[];
  badgeText?: string;
  badgeTone?: "neutral" | "fail";
}

function SafeContainThumb({
  src,
  alt,
  className = "h-24 w-full",
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-[4px] border border-dashed border-[#d9e0e5] bg-[#f7f9fb] text-[#788FA6] dark:border-[#1e3a5f] dark:bg-[#0b172b] dark:text-slate-500 ${className}`}
      >
        <ImageIcon size={16} />
        <span className="mt-1 text-[10.5px] font-medium">ไม่มีรูปภาพ</span>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center overflow-hidden rounded-[4px] border border-[#e5ebf0] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#081326] ${className}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

export interface PreStartSupervisorSessionInfo {
  employeeId: string;
  employeeName: string;
  role?: string;
  jobPosition?: string;
}

interface PreStartHistoryPanelProps {
  inspections: MhPreStartInspectionRecord[];
  vehicles: Vehicle[];
  categoryTabs: PreStartCategoryTabMeta[];
  historyCategoryFilter: "all" | PreStartVehicleCategoryKey;
  onChangeHistoryCategoryFilter: (val: "all" | PreStartVehicleCategoryKey) => void;
  searchQuery: string;
  onChangeSearchQuery: (val: string) => void;
  resultFilter: string;
  onChangeResultFilter: (val: string) => void;
  supervisorFilter: "all" | "pending" | "confirmed";
  onChangeSupervisorFilter: (val: "all" | "pending" | "confirmed") => void;
  canSupervisorVerify: boolean;
  getInspectionCategory: (ins: MhPreStartInspectionRecord) => PreStartVehicleCategoryKey;
  onSelectInspection: (ins: MhPreStartInspectionRecord) => void;
}

export function PreStartHistoryPanel({
  inspections,
  vehicles,
  categoryTabs,
  historyCategoryFilter,
  onChangeHistoryCategoryFilter,
  searchQuery,
  onChangeSearchQuery,
  resultFilter,
  onChangeResultFilter,
  supervisorFilter,
  onChangeSupervisorFilter,
  canSupervisorVerify,
  getInspectionCategory,
  onSelectInspection,
}: PreStartHistoryPanelProps) {
  const categoryLabelMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const tab of categoryTabs) {
      map[tab.key] = tab.label;
    }
    return map;
  }, [categoryTabs]);

  const scopedByCategory = useMemo(() => {
    if (historyCategoryFilter === "all") return inspections;
    return inspections.filter((ins) => getInspectionCategory(ins) === historyCategoryFilter);
  }, [inspections, historyCategoryFilter, getInspectionCategory]);

  const countsByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tab of categoryTabs) counts[tab.key] = 0;
    for (const ins of inspections) {
      const cat = getInspectionCategory(ins);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [inspections, categoryTabs, getInspectionCategory]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedByCategory.filter((ins) => {
      const matchedVeh = vehicles.find((v) => v.vehicleId === ins.vehicleId);
      const catLabel = (categoryLabelMap[getInspectionCategory(ins)] || "").toLowerCase();
      const matchesSearch =
        !q ||
        ins.id.toLowerCase().includes(q) ||
        ins.vehicleId.toLowerCase().includes(q) ||
        ins.operatorName.toLowerCase().includes(q) ||
        (ins.supervisorConfirmedBy || "").toLowerCase().includes(q) ||
        ins.vehicleDescription.toLowerCase().includes(q) ||
        catLabel.includes(q) ||
        getVehicleSearchableText({
          vehicleId: ins.vehicleId,
          vehicleDescription: ins.vehicleDescription,
          vehicleType: matchedVeh?.vehicleType,
          description: matchedVeh?.description,
        }).includes(q);
      const matchesResult = resultFilter === "All" || ins.overallResult.includes(resultFilter);
      const matchesSupervisor =
        supervisorFilter === "all" ||
        (supervisorFilter === "confirmed" && Boolean(ins.supervisorConfirmed)) ||
        (supervisorFilter === "pending" && !ins.supervisorConfirmed);
      return matchesSearch && matchesResult && matchesSupervisor;
    });
  }, [
    scopedByCategory,
    searchQuery,
    resultFilter,
    supervisorFilter,
    vehicles,
    categoryLabelMap,
    getInspectionCategory,
  ]);

  const passedCount = scopedByCategory.filter((i) => i.overallResult.includes("Passed")).length;
  const groundedCount = scopedByCategory.filter((i) => i.overallResult.includes("Grounded")).length;
  const defectItemTotal = scopedByCategory.reduce(
    (sum, rec) => sum + rec.items.filter((it) => it.status === "Fail").length,
    0
  );
  const confirmedCount = scopedByCategory.filter((i) => Boolean(i.supervisorConfirmed)).length;
  const pendingVerifyCount = scopedByCategory.length - confirmedCount;

  return (
    <div className="space-y-3">
      {/* SAP Fiori Compact 4-Column KPI Strip (matching TransportOperations) */}
      <div className="overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]">
        <div className="grid grid-cols-2 divide-y divide-[#e5ebf0] sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-[#1e3a5f]">
          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#556B82] dark:text-[#9CB3CC]">
              ใบตรวจเช็คทั้งหมด
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-[18px] font-bold leading-tight text-[#1D2D3E] tabular-nums dark:text-[#F5F6F7]">
                {scopedByCategory.length}
              </span>
              <span className="text-[11.5px] text-[#6A8098] dark:text-[#8BA3BE]">รายการ</span>
            </div>
          </div>

          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#107E3E] dark:text-emerald-400">
              ผ่านเกณฑ์พร้อมใช้งาน
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-[18px] font-bold leading-tight text-[#107E3E] tabular-nums dark:text-emerald-400">
                {passedCount}
              </span>
              <span className="text-[11.5px] text-[#6A8098] dark:text-[#8BA3BE]">รายการ</span>
            </div>
          </div>

          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#BB0000] dark:text-rose-400">
              พบผิดปกติ / งดใช้ชั่วคราว
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-[18px] font-bold leading-tight text-[#BB0000] tabular-nums dark:text-rose-400">
                {groundedCount}
              </span>
              <span className="text-[11.5px] text-[#6A8098] tabular-nums dark:text-[#8BA3BE]">
                รายการ{defectItemTotal > 0 ? ` · ${defectItemTotal} ข้อ` : ""}
              </span>
            </div>
          </div>

          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#0057C2] dark:text-[#7DD3FC]">
              หัวหน้างานยืนยันแล้ว
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="text-[18px] font-bold leading-tight text-[#0070F2] tabular-nums dark:text-[#4DB1FF]">
                {confirmedCount}
              </span>
              <span className="text-[11.5px] text-[#6A8098] tabular-nums dark:text-[#8BA3BE]">
                / {scopedByCategory.length} คัน
              </span>
              {pendingVerifyCount > 0 && (
                <span className="text-[11px] font-semibold text-[#C2570A] tabular-nums dark:text-amber-400">
                  · รอยืนยัน {pendingVerifyCount}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]">
        <div className="flex flex-col gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 lg:flex-row lg:items-center lg:justify-between dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          {/* Category Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeHistoryCategoryFilter("all")}
              className={`inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                historyCategoryFilter === "all"
                  ? "border-[#0070F2] bg-[#EBF5FE] text-[#0057C2] dark:border-[#1B90FF] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                  : "border-[#b9c9d2] bg-white text-[#475E75] hover:bg-[#F5F6F7] dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#9CB3CC] dark:hover:bg-[#152646]"
              }`}
            >
              ทั้งหมด <span className="tabular-nums opacity-75">({inspections.length})</span>
            </button>
            {categoryTabs.map((tab) => {
              const active = historyCategoryFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onChangeHistoryCategoryFilter(tab.key)}
                  className={`inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? "border-[#0070F2] bg-[#EBF5FE] text-[#0057C2] dark:border-[#1B90FF] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                      : "border-[#b9c9d2] bg-white text-[#475E75] hover:bg-[#F5F6F7] dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#9CB3CC] dark:hover:bg-[#152646]"
                  }`}
                >
                  {tab.label}
                  <span className="tabular-nums opacity-75">({countsByCategory[tab.key] || 0})</span>
                </button>
              );
            })}
          </div>

          {/* Search & Status Filters */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative min-w-[200px] flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6A8098]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                placeholder="ค้นหารหัสรถ, ผู้ตรวจ, หัวหน้างาน..."
                className="h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white pl-8 pr-2.5 !text-[12.5px] !font-medium text-[#1D2D3E] placeholder:text-slate-400 hover:border-[#0070F2] focus:border-[#0070F2] focus:outline-none dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#F5F6F7] dark:placeholder:text-[#6E86A3] dark:focus:border-[#38bdf8]"
              />
            </div>

            <div className="relative">
              <Filter
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6A8098]"
              />
              <select
                value={resultFilter}
                onChange={(e) => onChangeResultFilter(e.target.value)}
                className="h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white pl-7 pr-7 !text-[12.5px] !font-medium text-[#1D2D3E] hover:border-[#0070F2] focus:border-[#0070F2] focus:outline-none sm:w-auto dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#F5F6F7] dark:focus:border-[#38bdf8]"
              >
                <option value="All">ทุกผลตรวจ</option>
                <option value="Passed">พร้อมใช้งาน (ปกติ)</option>
                <option value="Grounded">งดใช้ชั่วคราว (ผิดปกติ)</option>
              </select>
            </div>

            <div className="relative">
              <ShieldCheck
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6A8098]"
              />
              <select
                value={supervisorFilter}
                onChange={(e) =>
                  onChangeSupervisorFilter(e.target.value as "all" | "pending" | "confirmed")
                }
                className="h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white pl-7 pr-7 !text-[12.5px] !font-medium text-[#1D2D3E] hover:border-[#0070F2] focus:border-[#0070F2] focus:outline-none sm:w-auto dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#F5F6F7] dark:focus:border-[#38bdf8]"
              >
                <option value="all">การยืนยันหัวหน้างาน: ทั้งหมด</option>
                <option value="pending">รอหัวหน้างานยืนยัน ({pendingVerifyCount})</option>
                <option value="confirmed">หัวหน้างานยืนยันแล้ว ({confirmedCount})</option>
              </select>
            </div>
          </div>
        </div>

        {/* Table / Mobile Cards */}
        <div className="p-3.5 sm:p-4">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[6px] border border-dashed border-[#d9e0e5] bg-[#f7f9fb] px-4 py-10 text-center dark:border-[#1E3A5F] dark:bg-[#0B172B]">
              <ClipboardList size={24} className="text-[#788FA6] dark:text-slate-500" />
              <div className="mt-2 text-[13px] font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                ยังไม่มีประวัติการตรวจเช็คที่ตรงกับเงื่อนไข
              </div>
              <div className="mt-0.5 text-[12px] text-[#556B82] dark:text-[#8BA3BE]">
                บันทึกผลตรวจเช็คจากแท็บ &ldquo;แบบตรวจสอบประจำวัน&rdquo; เพื่อแสดงรายการที่นี่
              </div>
            </div>
          ) : (
            <>
              {/* Desktop SAP Fiori Compact Table */}
              <div className="hidden overflow-x-auto rounded-[4px] border border-[#d9e0e5] md:block dark:border-[#1E3A5F]">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#d9e0e5] bg-[#f7f9fb] text-[11.5px] font-semibold text-[#556B82] dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#9CB3CC]">
                      <th className="px-3.5 py-2">วันที่ / เลขที่ใบตรวจ</th>
                      <th className="px-3.5 py-2">รถ / ชนิดรถ</th>
                      <th className="px-3.5 py-2">ผู้ตรวจ / กะทำงาน</th>
                      <th className="px-3.5 py-2 text-right">เลขไมล์ (กม.)</th>
                      <th className="px-3.5 py-2">สรุปรายการ</th>
                      <th className="px-3.5 py-2">ผลตรวจ</th>
                      <th className="px-3.5 py-2">การยืนยันหัวหน้างาน</th>
                      <th className="px-3.5 py-2 text-right">ตรวจสอบ / ยืนยัน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5ebf0] bg-white dark:divide-[#1B2F4E] dark:bg-[#111E38]">
                    {filtered.map((ins) => {
                      const isGrounded = ins.overallResult.includes("Grounded");
                      const isSupervisorConfirmed = Boolean(ins.supervisorConfirmed);
                      const passN = ins.items.filter((x) => x.status === "Pass").length;
                      const failN = ins.items.filter((x) => x.status === "Fail").length;
                      const defectPhotosN = ins.items.filter((x) => Boolean(x.abnormalPhotoUrl)).length;
                      const catLabel = categoryLabelMap[getInspectionCategory(ins)] || "";

                      return (
                        <tr
                          key={ins.id}
                          className="transition-colors hover:bg-[#F7FAFD] dark:hover:bg-[#152646]/70"
                        >
                          <td className="px-3.5 py-2.5 align-middle">
                            <div className="font-semibold text-[#1D2D3E] tabular-nums dark:text-[#F5F6F7]">
                              {ins.inspectionDate}
                            </div>
                            <div className="text-[11px] text-[#6A8098] tabular-nums dark:text-[#8BA3BE]">
                              {ins.id}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 align-middle">
                            <div className="font-bold text-[#0070F2] dark:text-[#4DB1FF]">
                              {ins.vehicleId}
                            </div>
                            <div className="text-[11px] text-[#556B82] dark:text-[#9CB3CC]">
                              {catLabel}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 align-middle">
                            <div className="font-medium text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {ins.operatorName}
                            </div>
                            <div className="text-[11px] text-[#6A8098] dark:text-[#8BA3BE]">
                              {ins.shift}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-right align-middle font-semibold text-[#1D2D3E] tabular-nums dark:text-[#F5F6F7]">
                            {ins.mileageKm > 0 ? ins.mileageKm.toLocaleString() : "-"}
                          </td>
                          <td className="px-3.5 py-2.5 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] tabular-nums">
                              <span className="font-semibold text-[#107E3E] dark:text-emerald-400">
                                ปกติ {passN}
                              </span>
                              {failN > 0 && (
                                <span className="font-semibold text-[#BB0000] dark:text-rose-400">
                                  · ผิดปกติ {failN}
                                </span>
                              )}
                              {defectPhotosN > 0 && (
                                <span className="text-[#556B82] dark:text-[#9CB3CC]">
                                  · แนบรูป {defectPhotosN}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 align-middle">
                            {isGrounded ? (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#F5B7B1] bg-[#FFF2F2] px-2 py-0.5 text-[11.5px] font-semibold text-[#BB0000] dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                                <AlertTriangle size={12} />
                                ผิดปกติ / งดใช้
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#B5E6C7] bg-[#EDF9F1] px-2 py-0.5 text-[11.5px] font-semibold text-[#107E3E] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                                <CheckCircle2 size={12} />
                                ปกติ / พร้อมใช้
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 align-middle">
                            {isSupervisorConfirmed ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#B5E6C7] bg-[#EDF9F1] px-2 py-0.5 text-[11px] font-semibold text-[#107E3E] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  <ShieldCheck size={12} />
                                  ยืนยันแล้ว
                                </span>
                                <div className="text-[11.5px] font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                                  {ins.supervisorConfirmedBy || "-"}
                                </div>
                                {ins.supervisorConfirmedAt && (
                                  <div className="text-[10.5px] text-[#6A8098] tabular-nums dark:text-[#8BA3BE]">
                                    {ins.supervisorConfirmedAt}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#F3C69F] bg-[#FFF6EB] px-2 py-0.5 text-[11px] font-semibold text-[#C2570A] dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                <Clock size={12} />
                                รอหัวหน้างานยืนยัน
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right align-middle">
                            {!isSupervisorConfirmed && canSupervisorVerify ? (
                              <button
                                type="button"
                                onClick={() => onSelectInspection(ins)}
                                className="inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#0070F2] bg-[#0070F2] px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 text-white transition-colors hover:border-[#0057C2] hover:bg-[#0057C2] cursor-pointer dark:border-[#1B90FF] dark:bg-[#1B90FF] dark:hover:bg-[#339CFF]"
                              >
                                <ShieldCheck size={13} />
                                ตรวจและยืนยัน
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSelectInspection(ins)}
                                className="inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 text-[#0070F2] transition-colors hover:border-[#0070F2] hover:bg-[#EBF5FE] cursor-pointer dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#4DB1FF] dark:hover:bg-[#152646]"
                              >
                                <Eye size={13} />
                                เปิดดู
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Card List */}
              <div className="space-y-2 md:hidden">
                {filtered.map((ins) => {
                  const isGrounded = ins.overallResult.includes("Grounded");
                  const isSupervisorConfirmed = Boolean(ins.supervisorConfirmed);
                  const passN = ins.items.filter((x) => x.status === "Pass").length;
                  const failN = ins.items.filter((x) => x.status === "Fail").length;
                  const catLabel = categoryLabelMap[getInspectionCategory(ins)] || "";

                  return (
                    <div
                      key={ins.id}
                      onClick={() => onSelectInspection(ins)}
                      className="rounded-[6px] border border-[#d9e0e5] bg-white p-3 transition-colors active:bg-[#F5F6F7] dark:border-[#1E3A5F] dark:bg-[#0E1B33]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[13.5px] font-bold text-[#0070F2] dark:text-[#4DB1FF]">
                              {ins.vehicleId}
                            </span>
                            <span className="text-[11.5px] text-[#556B82] dark:text-[#9CB3CC]">
                              {catLabel}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-[#6A8098] tabular-nums dark:text-[#8BA3BE]">
                            {ins.inspectionDate} · {ins.shift}
                          </div>
                        </div>
                        {isGrounded ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[#F5B7B1] bg-[#FFF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#BB0000] dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                            <AlertTriangle size={11} />
                            ผิดปกติ
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-[#B5E6C7] bg-[#EDF9F1] px-2 py-0.5 text-[11px] font-semibold text-[#107E3E] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                            <CheckCircle2 size={11} />
                            ปกติ
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5ebf0] pt-2 text-[11.5px] text-[#475E75] dark:border-[#1B2F4E] dark:text-[#9CB3CC]">
                        <span>ผู้ตรวจ: {ins.operatorName}</span>
                        <span className="tabular-nums">
                          ปกติ {passN}
                          {failN > 0 ? ` · ผิดปกติ ${failN}` : ""}
                          {ins.mileageKm > 0 ? ` · ${ins.mileageKm.toLocaleString()} กม.` : ""}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5ebf0] pt-2 dark:border-[#1B2F4E]">
                        {isSupervisorConfirmed ? (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#B5E6C7] bg-[#EDF9F1] px-1.5 py-0.5 font-semibold text-[#107E3E] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                              <ShieldCheck size={11} />
                              ยืนยันแล้ว
                            </span>
                            <span className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {ins.supervisorConfirmedBy}
                            </span>
                            {ins.supervisorConfirmedAt && (
                              <span className="text-[#6A8098] tabular-nums dark:text-[#8BA3BE]">
                                · {ins.supervisorConfirmedAt}
                              </span>
                            )}
                          </div>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#F3C69F] bg-[#FFF6EB] px-1.5 py-0.5 text-[11px] font-semibold text-[#C2570A] dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                              <Clock size={11} />
                              รอหัวหน้างานยืนยัน
                            </span>
                            {canSupervisorVerify && (
                              <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#0070F2] dark:text-[#4DB1FF]">
                                <ShieldCheck size={12} />
                                แตะเพื่อตรวจและยืนยัน
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface PreStartDetailModalProps {
  inspection: MhPreStartInspectionRecord | null;
  currentUser: PreStartSupervisorSessionInfo | null;
  canSupervisorVerify: boolean;
  isConfirmingSupervisor: boolean;
  onConfirmSupervisor: (
    inspection: MhPreStartInspectionRecord,
    comment: string
  ) => Promise<boolean> | void;
  onClose: () => void;
  onOpenLightbox: (img: LightboxImageData) => void;
}

export function PreStartDetailModal({
  inspection,
  currentUser,
  canSupervisorVerify,
  isConfirmingSupervisor,
  onConfirmSupervisor,
  onClose,
  onOpenLightbox,
}: PreStartDetailModalProps) {
  const [supervisorComment, setSupervisorComment] = React.useState("");

  React.useEffect(() => {
    setSupervisorComment(inspection?.supervisorComment || "");
  }, [inspection?.id, inspection?.supervisorComment]);

  if (!inspection) return null;

  const isGrounded = inspection.overallResult.includes("Grounded");
  const isSupervisorConfirmed = Boolean(inspection.supervisorConfirmed);
  const passCount = inspection.items.filter((i) => i.status === "Pass").length;
  const failCount = inspection.items.filter((i) => i.status === "Fail").length;
  const naCount = inspection.items.filter((i) => i.status === "NA").length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1329]/60 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[8px] border border-[#d9e0e5] bg-white shadow-2xl dark:border-[#1E3A5F] dark:bg-[#111E38]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-3 dark:border-[#1E3A5F] dark:bg-[#0C1930]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FileText size={16} className="shrink-0 text-[#0070F2] dark:text-[#4DB1FF]" />
              <h3 className="text-[14.5px] font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                รายละเอียดใบตรวจเช็ครถประจำวัน · {inspection.vehicleId}
              </h3>
              {isGrounded ? (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#F5B7B1] bg-[#FFF2F2] px-2 py-0.5 text-[11.5px] font-semibold text-[#BB0000] dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                  <AlertTriangle size={12} />
                  งดใช้ชั่วคราว (พบผิดปกติ {failCount} ข้อ)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#B5E6C7] bg-[#EDF9F1] px-2 py-0.5 text-[11.5px] font-semibold text-[#107E3E] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 size={12} />
                  พร้อมใช้งาน
                </span>
              )}
              {isSupervisorConfirmed ? (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#B5E6C7] bg-[#EDF9F1] px-2 py-0.5 text-[11.5px] font-semibold text-[#107E3E] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <ShieldCheck size={12} />
                  หัวหน้างานยืนยันแล้ว
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#F3C69F] bg-[#FFF6EB] px-2 py-0.5 text-[11.5px] font-semibold text-[#C2570A] dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <Clock size={12} />
                  รอหัวหน้างานยืนยัน
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[11.5px] text-[#556B82] tabular-nums dark:text-[#9CB3CC]">
              เลขที่: {inspection.id} · วันที่: {inspection.inspectionDate} · บันทึกเมื่อ: {inspection.createdAt}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#475E75] hover:bg-[#F5F6F7] cursor-pointer dark:border-[#1E3A5F] dark:bg-[#111E38] dark:text-slate-300 dark:hover:bg-[#152646]"
            aria-label="ปิดหน้าต่าง"
          >
            <X size={16} />
          </button>
        </div>

        {/* Summary Attributes */}
        <div className="grid grid-cols-2 gap-3 border-b border-[#e5ebf0] bg-white px-4 py-3 text-[12px] sm:grid-cols-4 dark:border-[#1E3A5F] dark:bg-[#111E38]">
          <div>
            <div className="text-[11px] text-[#6A8098] dark:text-[#8BA3BE]">รถ / รายละเอียด</div>
            <div className="mt-0.5 font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
              {inspection.vehicleDescription}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6A8098] dark:text-[#8BA3BE]">ผู้ตรวจสอบ</div>
            <div className="mt-0.5 font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
              {inspection.operatorName}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6A8098] dark:text-[#8BA3BE]">กะทำงาน</div>
            <div className="mt-0.5 font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
              {inspection.shift}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6A8098] dark:text-[#8BA3BE]">เลขไมล์ / สรุปผล</div>
            <div className="mt-0.5 font-semibold text-[#1D2D3E] tabular-nums dark:text-[#F5F6F7]">
              {inspection.mileageKm > 0 ? `${inspection.mileageKm.toLocaleString()} กม.` : "-"} · ปกติ{" "}
              {passCount} / ผิดปกติ {failCount}
              {naCount > 0 ? ` / ไม่เกี่ยว ${naCount}` : ""}
            </div>
          </div>
        </div>

        {/* Checklist Items */}
        <div className="flex-1 space-y-2 overflow-y-auto bg-[#F5F6F7] p-3.5 sm:p-4 dark:bg-[#0B1329]">
          {inspection.items.map((item, idx) => {
            const isFail = item.status === "Fail";
            const isPass = item.status === "Pass";
            return (
              <div
                key={item.id || idx}
                className={`rounded-[6px] border p-3 ${
                  isFail
                    ? "border-[#F5B7B1] bg-[#FFF8F8] dark:border-rose-800/80 dark:bg-rose-950/25"
                    : "border-[#d9e0e5] bg-white dark:border-[#1E3A5F] dark:bg-[#111E38]"
                }`}
              >
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="inline-flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded-[4px] bg-[#EFF3F7] px-1 text-[11.5px] font-bold text-[#1D2D3E] tabular-nums dark:bg-[#192D4D] dark:text-[#E2ECF7]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                        {item.categoryThai}
                      </div>
                      {item.categoryEnglish && (
                        <div className="mt-0.5 text-[11.5px] text-[#556B82] dark:text-[#9CB3CC]">
                          {item.categoryEnglish}
                        </div>
                      )}
                      {item.sectionTitle && (
                        <div className="mt-0.5 text-[11px] font-medium text-[#6A8098] dark:text-[#8BA3BE]">
                          กลุ่ม: {item.sectionTitle}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {item.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLightbox({
                            src: item.imageUrl!,
                            title: item.categoryThai,
                            subtitle: item.categoryEnglish,
                            badgeText: "ภาพคู่มือจุดตรวจ",
                            badgeTone: "neutral",
                          })
                        }
                        className="group relative h-11 w-14 overflow-hidden rounded-[4px] border border-[#d9e0e5] bg-[#F5F6F7] cursor-pointer dark:border-[#1E3A5F] dark:bg-[#081326]"
                        title="ดูรูปภาพคู่มือขนาดเต็ม"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.categoryThai}
                          className="h-full w-full object-contain"
                        />
                      </button>
                    )}

                    {isPass ? (
                      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#B5E6C7] bg-[#EDF9F1] px-2 py-0.5 text-[11.5px] font-semibold text-[#107E3E] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                        <CheckCircle2 size={12} />
                        ปกติ
                      </span>
                    ) : isFail ? (
                      <span className="inline-flex items-center gap-1 rounded-[4px] border border-[#F5B7B1] bg-[#FFF2F2] px-2 py-0.5 text-[11.5px] font-semibold text-[#BB0000] dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                        <AlertTriangle size={12} />
                        ผิดปกติ
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-[4px] border border-[#d9e0e5] bg-[#F5F6F7] px-2 py-0.5 text-[11.5px] font-semibold text-[#556B82] dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#9CB3CC]">
                        ไม่เกี่ยวข้อง
                      </span>
                    )}
                  </div>
                </div>

                {(item.remark || item.abnormalPhotoUrl) && (
                  <div className="mt-2.5 flex flex-col gap-2.5 rounded-[4px] border border-[#F5B7B1]/80 bg-white p-2.5 sm:flex-row sm:items-start dark:border-rose-800/60 dark:bg-[#0E1B33]">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-[#BB0000] dark:text-rose-300">
                        หมายเหตุ / อาการผิดปกติที่บันทึก
                      </div>
                      <div className="mt-0.5 text-[12.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                        {item.remark || "ไม่ได้ระบุข้อความหมายเหตุเพิ่มเติม"}
                      </div>
                    </div>
                    {item.abnormalPhotoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLightbox({
                            src: item.abnormalPhotoUrl!,
                            title: `ภาพความผิดปกติ: ${item.categoryThai}`,
                            subtitle: item.remark || undefined,
                            badgeText: "หลักฐานจุดผิดปกติ",
                            badgeTone: "fail",
                          })
                        }
                        className="group relative h-22 w-32 shrink-0 overflow-hidden rounded-[4px] border border-[#F5B7B1] bg-[#FFF5F5] cursor-pointer dark:border-rose-800 dark:bg-[#081326]"
                      >
                        <img
                          src={item.abnormalPhotoUrl}
                          alt={`หลักฐานความผิดปกติ ${item.categoryThai}`}
                          className="h-full w-full object-contain"
                        />
                        <span className="absolute bottom-1 right-1 inline-flex items-center gap-1 rounded-[3px] bg-[#0B1329]/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                          <ZoomIn size={10} />
                          ขยาย
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Supervisor Verification & Confirmation Section */}
        {isSupervisorConfirmed ? (
          <div className="border-t border-[#b5e6c7] bg-[#edf9f1] px-4 py-3 dark:border-emerald-800/70 dark:bg-emerald-950/35">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12.5px] font-bold text-[#107E3E] dark:text-emerald-300">
                <ShieldCheck size={16} className="shrink-0" />
                <span>หัวหน้างานตรวจสอบและยืนยันการตรวจเช็ครถคันนี้แล้ว</span>
              </div>
              {inspection.supervisorConfirmedAt && (
                <span className="text-[11.5px] font-medium text-[#107E3E] tabular-nums dark:text-emerald-300/90">
                  ยืนยันเมื่อ: {inspection.supervisorConfirmedAt}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#1D2D3E] dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <UserCheck size={13} className="text-[#107E3E] dark:text-emerald-400" />
                <span>
                  ผู้ยืนยัน:{" "}
                  <strong>{inspection.supervisorConfirmedBy || "-"}</strong>
                  {inspection.supervisorConfirmedById
                    ? ` (รหัส ${inspection.supervisorConfirmedById})`
                    : ""}
                </span>
              </span>
              {inspection.supervisorComment && (
                <span className="text-[#475E75] dark:text-slate-300">
                  หมายเหตุหัวหน้างาน:{" "}
                  <strong className="font-semibold text-[#1D2D3E] dark:text-white">
                    {inspection.supervisorComment}
                  </strong>
                </span>
              )}
            </div>
          </div>
        ) : canSupervisorVerify && currentUser ? (
          <div className="border-t border-[#b9d7f5] bg-[#f4f9ff] px-4 py-3 dark:border-[#1e4675] dark:bg-[#0d1e3b]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-[#0057C2] dark:text-[#7DD3FC]">
                <ShieldCheck size={15} className="shrink-0" />
                <span>การตรวจสอบและยืนยันโดยหัวหน้างาน</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#b9d7f5] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#1D2D3E] dark:border-[#1e4675] dark:bg-[#0c1930] dark:text-slate-100">
                <UserCheck size={13} className="shrink-0 text-[#0070F2] dark:text-[#4DB1FF]" />
                <span>
                  ผู้ยืนยัน (จากระบบ Login):{" "}
                  <strong className="text-[#0057C2] dark:text-[#7DD3FC]">
                    {currentUser.employeeName}
                  </strong>
                  {currentUser.employeeId ? ` (${currentUser.employeeId})` : ""}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={supervisorComment}
                onChange={(e) => setSupervisorComment(e.target.value)}
                maxLength={400}
                disabled={isConfirmingSupervisor}
                placeholder="หมายเหตุหัวหน้างาน (ไม่บังคับ) เช่น รับทราบผลตรวจ / อนุมัติใช้งาน / ส่งแจ้งซ่อมแล้ว..."
                className="h-[34px] flex-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] !font-medium text-[#1D2D3E] placeholder:text-slate-400 focus:border-[#0070F2] focus:outline-none disabled:opacity-60 dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#F5F6F7] dark:placeholder:text-[#6E86A3] dark:focus:border-[#38bdf8]"
              />
              <button
                type="button"
                disabled={isConfirmingSupervisor}
                onClick={() => void onConfirmSupervisor(inspection, supervisorComment)}
                className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border border-[#107E3E] bg-[#107E3E] px-3.5 !text-[12.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 text-white transition-colors hover:border-[#0c6632] hover:bg-[#0c6632] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer dark:border-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {isConfirmingSupervisor ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ShieldCheck size={14} />
                )}
                <span>ยืนยันการตรวจเช็ครถคันนี้</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 border-t border-[#F3C69F] bg-[#FFF8EE] px-4 py-2.5 text-[12px] font-medium text-[#9A4207] dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
            <Clock size={14} className="shrink-0" />
            <span>
              รอหัวหน้างานเข้าสู่ระบบเพื่อตรวจสอบและยืนยันการตรวจเช็ครถคันนี้
              {currentUser?.employeeName
                ? ` (ผู้ใช้งานปัจจุบัน: ${currentUser.employeeName} · ${currentUser.role || "-"})`
                : ""}
            </span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[#d9e0e5] bg-white px-4 py-2.5 dark:border-[#1E3A5F] dark:bg-[#0C1930]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-[34px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white px-3.5 !text-[12.5px] !font-semibold !leading-none text-[#1D2D3E] hover:bg-[#F5F6F7] cursor-pointer dark:border-[#1E3A5F] dark:bg-[#111E38] dark:text-[#F5F6F7] dark:hover:bg-[#152646]"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
}

interface PreStartGuideModalProps {
  open: boolean;
  onClose: () => void;
  activeCategoryLabel: string;
  items: PreStartGuidePreviewItem[];
  sections: PreStartSectionMeta[];
  resolveSection: (item: PreStartGuidePreviewItem, idx: number) => PreStartSectionMeta["id"];
  getItemSeqNo: (item: PreStartGuidePreviewItem, idx: number) => number;
  posterVariant: "standard" | "ev" | "trailer" | "forklift";
  onChangePosterVariant: (v: "standard" | "ev" | "trailer" | "forklift") => void;
  posterUrls: {
    standard: string;
    ev: string;
    trailer: string;
    forklift: string;
  };
  onOpenLightbox: (img: LightboxImageData) => void;
}

export function PreStartGuideModal({
  open,
  onClose,
  activeCategoryLabel,
  items,
  sections,
  resolveSection,
  getItemSeqNo,
  posterVariant,
  onChangePosterVariant,
  posterUrls,
  onOpenLightbox,
}: PreStartGuideModalProps) {
  const [guideTab, setGuideTab] = React.useState<"items" | "poster">("items");

  if (!open) return null;

  const grouped = sections.map((sec) => ({
    section: sec,
    entries: items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item, idx }) => resolveSection(item, idx) === sec.id),
  }));

  const posterUrl =
    posterVariant === "ev"
      ? posterUrls.ev
      : posterVariant === "trailer"
      ? posterUrls.trailer
      : posterVariant === "forklift"
      ? posterUrls.forklift
      : posterUrls.standard;

  const posterTitle =
    posterVariant === "ev"
      ? "ผังภาพคู่มือจุดตรวจสอบประจำวัน — หัวลากไฟฟ้า EV"
      : posterVariant === "trailer"
      ? "ผังภาพคู่มือจุดตรวจสอบประจำวัน — หางลาก"
      : posterVariant === "forklift"
      ? "ผังภาพคู่มือจุดตรวจสอบประจำวัน — โฟล์คลิฟท์"
      : "ผังภาพคู่มือจุดตรวจสอบประจำวัน — รถหัวลากดีเซล";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1329]/65 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-[8px] border border-[#d9e0e5] bg-white shadow-2xl dark:border-[#1E3A5F] dark:bg-[#111E38]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-3 dark:border-[#1E3A5F] dark:bg-[#0C1930]">
          <div>
            <h3 className="text-[14.5px] font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
              คู่มือภาพจุดตรวจประจำวัน · {activeCategoryLabel}
            </h3>
            <p className="text-[11.5px] text-[#556B82] dark:text-[#9CB3CC]">
              แสดงรูปภาพเต็มไม่ถูกตัดขอบ แยกตามกลุ่มหัวข้อและผังภาพต้นฉบับ กดที่รูปเพื่อขยายเต็มหน้าจอ
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-[4px] border border-[#b9c9d2] bg-white p-0.5 dark:border-[#1E3A5F] dark:bg-[#111E38]">
              <button
                type="button"
                onClick={() => setGuideTab("items")}
                className={`inline-flex h-[28px] items-center justify-center rounded-[3px] px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap transition-colors cursor-pointer ${
                  guideTab === "items"
                    ? "bg-[#0070F2] text-white dark:bg-[#1B90FF]"
                    : "text-[#475E75] hover:bg-[#F5F6F7] dark:text-[#9CB3CC] dark:hover:bg-[#152646]"
                }`}
              >
                ภาพรายข้อ ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setGuideTab("poster")}
                className={`inline-flex h-[28px] items-center justify-center rounded-[3px] px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap transition-colors cursor-pointer ${
                  guideTab === "poster"
                    ? "bg-[#0070F2] text-white dark:bg-[#1B90FF]"
                    : "text-[#475E75] hover:bg-[#F5F6F7] dark:text-[#9CB3CC] dark:hover:bg-[#152646]"
                }`}
              >
                ผังภาพต้นฉบับ
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#475E75] hover:bg-[#F5F6F7] cursor-pointer dark:border-[#1E3A5F] dark:bg-[#111E38] dark:text-slate-300"
              aria-label="ปิดคู่มือภาพ"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-[#F5F6F7] p-3.5 sm:p-4 dark:bg-[#0B1329]">
          {guideTab === "items" ? (
            <div className="space-y-4">
              {items.length === 0 ? (
                <div className="rounded-[6px] border border-dashed border-[#d9e0e5] bg-white py-10 text-center text-[12.5px] text-[#556B82] dark:border-[#1E3A5F] dark:bg-[#111E38] dark:text-[#9CB3CC]">
                  ยังไม่มีหัวข้อและรูปภาพจุดตรวจในหมวด {activeCategoryLabel}
                </div>
              ) : (
                grouped.map(({ section, entries }) => {
                  if (entries.length === 0) return null;
                  return (
                    <div key={section.id} className="space-y-2.5">
                      <div className="flex items-center justify-between border-b border-[#d9e0e5] pb-1.5 dark:border-[#1E3A5F]">
                        <h4 className="text-[13px] font-bold text-[#0057C2] dark:text-[#4DB1FF]">
                          {section.title}
                        </h4>
                        <span className="text-[11.5px] font-medium text-[#6A8098] tabular-nums dark:text-[#8BA3BE]">
                          {entries.length} รายการ
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {entries.map(({ item, idx }) => {
                          const seqNo = getItemSeqNo(item, idx);
                          return (
                            <div
                              key={item.id || idx}
                              className="flex flex-col rounded-[6px] border border-[#d9e0e5] bg-white p-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1E3A5F] dark:bg-[#111E38]"
                            >
                              <div className="mb-2 flex items-start gap-2">
                                <span className="inline-flex h-6 min-w-[24px] shrink-0 items-center justify-center rounded-[4px] bg-[#EBF5FE] px-1 text-[11px] font-bold text-[#0057C2] tabular-nums dark:bg-[#152D52] dark:text-[#7DD3FC]">
                                  {seqNo}
                                </span>
                                <div className="min-w-0 text-[12.5px] font-semibold leading-snug text-[#1D2D3E] dark:text-[#F5F6F7]">
                                  {item.categoryThai}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!item.imageUrl}
                                onClick={() => {
                                  if (!item.imageUrl) return;
                                  onOpenLightbox({
                                    src: item.imageUrl,
                                    title: item.categoryThai,
                                    subtitle: item.categoryEnglish,
                                    criteriaLines: item.criteriaLines,
                                    badgeText: `ข้อที่ ${seqNo} · ${activeCategoryLabel}`,
                                  });
                                }}
                                className="group relative w-full text-left disabled:cursor-default cursor-pointer"
                              >
                                <SafeContainThumb
                                  src={item.imageUrl}
                                  alt={item.categoryThai}
                                  className="h-40 w-full"
                                />
                                {item.imageUrl && (
                                  <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-[3px] bg-[#0B1329]/75 px-1.5 py-0.5 text-[10.5px] font-medium text-white opacity-90 transition-opacity group-hover:opacity-100">
                                    <ZoomIn size={11} />
                                    ขยายดูเต็มภาพ
                                  </span>
                                )}
                              </button>
                              {item.categoryEnglish &&
                                item.categoryEnglish !== "เกณฑ์ตรวจสอบเพิ่มเติม" && (
                                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#556B82] dark:text-[#9CB3CC]">
                                    {item.categoryEnglish}
                                  </p>
                                )}
                              {(() => {
                                const engKey =
                                  item.categoryEnglish &&
                                  item.categoryEnglish !== "เกณฑ์ตรวจสอบเพิ่มเติม"
                                    ? item.categoryEnglish.trim().toLowerCase()
                                    : "";
                                const extraLines = (item.criteriaLines || [])
                                  .map((l) => String(l || "").trim())
                                  .filter(
                                    (l) =>
                                      l.length > 0 &&
                                      l !== "เกณฑ์ตรวจสอบเพิ่มเติม" &&
                                      l.toLowerCase() !== engKey
                                  );
                                if (extraLines.length === 0) return null;
                                return (
                                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-[#475E75] dark:text-[#9CB3CC]">
                                    {extraLines.map((line, lIdx) => (
                                      <li key={lIdx}>{line}</li>
                                    ))}
                                  </ul>
                                );
                              })()}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "standard", label: "รถหัวลากดีเซล" },
                    { key: "ev", label: "หัวลากไฟฟ้า EV" },
                    { key: "trailer", label: "หางลาก" },
                    { key: "forklift", label: "โฟล์คลิฟท์" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onChangePosterVariant(opt.key)}
                    className={`inline-flex h-[28px] items-center justify-center rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      posterVariant === opt.key
                        ? "border-[#0070F2] bg-[#0070F2] text-white dark:border-[#1B90FF] dark:bg-[#1B90FF]"
                        : "border-[#b9c9d2] bg-white text-[#475E75] hover:bg-[#EEF4FA] dark:border-[#1E3A5F] dark:bg-[#111E38] dark:text-[#9CB3CC]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white p-3 dark:border-[#1E3A5F] dark:bg-[#081326]">
                <div className="mb-2 text-[12.5px] font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                  {posterTitle}
                </div>
                <img
                  src={posterUrl}
                  alt={posterTitle}
                  className="mx-auto max-h-[68vh] w-full object-contain"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PreStartImageLightbox({
  data,
  onClose,
}: {
  data: LightboxImageData | null;
  onClose: () => void;
}) {
  if (!data) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1329]/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[8px] border border-[#2C476E] bg-white shadow-2xl dark:bg-[#111E38]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-3 dark:border-[#1E3A5F] dark:bg-[#0C1930]">
          <div className="min-w-0">
            {data.badgeText && (
              <span
                className={`mb-1 inline-flex items-center rounded-[4px] px-2 py-0.5 text-[11px] font-semibold ${
                  data.badgeTone === "fail"
                    ? "bg-[#FFF2F2] text-[#BB0000] dark:bg-rose-950/70 dark:text-rose-300"
                    : "bg-[#EBF5FE] text-[#0057C2] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                }`}
              >
                {data.badgeText}
              </span>
            )}
            <h4 className="text-[14px] font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
              {data.title}
            </h4>
            {data.subtitle && (
              <p className="mt-0.5 text-[12px] text-[#556B82] dark:text-[#9CB3CC]">
                {data.subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#475E75] hover:bg-[#F5F6F7] cursor-pointer dark:border-[#1E3A5F] dark:bg-[#111E38] dark:text-slate-300"
            aria-label="ปิดภาพขยาย"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#F5F6F7] p-4 dark:bg-[#081326]">
          <img
            src={data.src}
            alt={data.title}
            className="max-h-[70vh] w-auto max-w-full rounded-[4px] object-contain"
          />
        </div>

        {data.criteriaLines && data.criteriaLines.length > 0 && (
          <div className="border-t border-[#d9e0e5] bg-white px-4 py-2.5 text-[12px] text-[#475E75] dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#9CB3CC]">
            <div className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">เกณฑ์การตรวจสอบ:</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {data.criteriaLines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
