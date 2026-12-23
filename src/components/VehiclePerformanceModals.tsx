/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
  Fuel,
  Truck,
  Edit3,
} from "lucide-react";
import {
  VehicleMonthlyMeterOverrideDoc,
  VehiclePerfGroupKey,
  VehiclePerfTargetConfig,
} from "../services/vehiclePerformanceService";
import {
  VehiclePeriodPerformance,
  VehicleProfile,
  getPerfGroupLabel,
} from "../utils/vehiclePerformanceAnalytics";
import { THAI_MONTHS } from "../utils/movingCostReport";

const MODAL_LABEL =
  "mb-1 flex items-center gap-1.5 truncate text-[11.5px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200";
const MODAL_INPUT =
  "h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium leading-none text-[#1d2d3e] tabular-nums placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const MODAL_SELECT = `${MODAL_INPUT} cursor-pointer`;
const BTN_BASE =
  "inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const BTN_PRIMARY = `${BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const BTN_SECONDARY = `${BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const BTN_COMPACT_SECONDARY =
  "inline-flex h-[24px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold leading-none text-[#075985] whitespace-nowrap shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const BTN_ICON_CLOSE =
  "inline-flex h-[28px] w-[28px] items-center justify-center rounded-[4px] p-0 !text-[12px] leading-none text-slate-500 transition-colors hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-[#1a2e52] cursor-pointer";
const THEAD_ROW =
  "border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300";
const TBODY_DIVIDE = "divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]";

const GROUP_KEYS: VehiclePerfGroupKey[] = ["tt_sc", "ttev", "fl", "ttl"];

function fmtNum(val: number | null | undefined, decimals = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// ============================================================================
// 1. Target Distance (KM/Month) Configuration Modal
// ============================================================================
interface TargetKmConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetConfig: VehiclePerfTargetConfig;
  profiles: VehicleProfile[];
  isEn: boolean;
  onSave: (next: {
    groupDefaults: Record<VehiclePerfGroupKey, number>;
    vehicleTargets: Record<string, number>;
  }) => Promise<void>;
}

export function TargetKmConfigModal({
  isOpen,
  onClose,
  targetConfig,
  profiles,
  isEn,
  onSave,
}: TargetKmConfigModalProps) {
  const [groupDraft, setGroupDraft] = useState<Record<VehiclePerfGroupKey, string>>({
    tt_sc: "",
    ttev: "",
    fl: "",
    ttl: "",
  });
  const [vehicleDraft, setVehicleDraft] = useState<Record<string, string>>({});
  const [searchText, setSearchText] = useState("");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setGroupDraft({
      tt_sc: targetConfig.groupDefaults.tt_sc > 0 ? String(targetConfig.groupDefaults.tt_sc) : "",
      ttev: targetConfig.groupDefaults.ttev > 0 ? String(targetConfig.groupDefaults.ttev) : "",
      fl: targetConfig.groupDefaults.fl > 0 ? String(targetConfig.groupDefaults.fl) : "",
      ttl: targetConfig.groupDefaults.ttl > 0 ? String(targetConfig.groupDefaults.ttl) : "",
    });
    const vMap: Record<string, string> = {};
    Object.entries(targetConfig.vehicleTargets || {}).forEach(([k, v]) => {
      if (v > 0) vMap[k] = String(v);
    });
    setVehicleDraft(vMap);
    setSearchText("");
    setGroupFilter("all");
  }, [isOpen, targetConfig]);

  const filteredProfiles = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return profiles.filter((p) => {
      if (groupFilter !== "all" && p.groupId !== groupFilter) return false;
      if (!q) return true;
      return (
        p.vehicleId.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [profiles, searchText, groupFilter]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const groupDefaults: Record<VehiclePerfGroupKey, number> = {
        tt_sc: Math.max(0, Number(groupDraft.tt_sc) || 0),
        ttev: Math.max(0, Number(groupDraft.ttev) || 0),
        fl: Math.max(0, Number(groupDraft.fl) || 0),
        ttl: Math.max(0, Number(groupDraft.ttl) || 0),
      };
      const vehicleTargets: Record<string, number> = {};
      Object.entries(vehicleDraft).forEach(([vid, raw]) => {
        const num = Number(raw);
        if (Number.isFinite(num) && num > 0) {
          vehicleTargets[vid] = num;
        }
      });
      await onSave({ groupDefaults, vehicleTargets });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#111e38]">
        <div className="flex items-center justify-between border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
            <div>
              <h3 className="text-[13.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isEn
                  ? "Monthly Target Distance Configuration (KM/Month)"
                  : "ตั้งค่าเป้าหมายระยะทางต่อเดือน (Target KM)"}
              </h3>
              <p className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                {isEn
                  ? "Set group defaults and optional per-vehicle overrides. Blank per-vehicle rows inherit the group default."
                  : "กำหนดค่าเริ่มต้นตามกลุ่มรถ และระบุเป้าหมายเฉพาะรายคันได้ (หากเว้นว่างจะใช้ค่าเริ่มต้นของกลุ่มอัตโนมัติ)"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={BTN_ICON_CLOSE}
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
            {/* Group Defaults */}
            <div className="rounded-[6px] border border-[#d9e0e5] bg-[#f8fafc] p-3 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <div className="mb-2 text-[12px] font-bold text-[#1d2d3e] dark:text-slate-200">
                {isEn ? "1. Default Monthly Target by Vehicle Group (KM/Month)" : "1. ค่าเป้าหมายเริ่มต้นตามกลุ่มรถ (กม./เดือน)"}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {GROUP_KEYS.map((gk) => (
                  <div key={gk}>
                    <label className={MODAL_LABEL}>
                      {getPerfGroupLabel(gk, isEn)}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      step="1"
                      placeholder={isEn ? "e.g. 1200" : "เช่น 1200"}
                      value={groupDraft[gk]}
                      onChange={(e) =>
                        setGroupDraft((prev) => ({ ...prev, [gk]: e.target.value }))
                      }
                      className={MODAL_INPUT}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Per-Vehicle Overrides */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-200">
                  {isEn ? "2. Per-Vehicle Target Overrides (Optional)" : "2. กำหนดเป้าหมายเฉพาะรายคัน (ไม่บังคับ)"}
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="h-[28px] cursor-pointer rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11.5px] font-medium leading-none text-[#1d2d3e] hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-200"
                  >
                    <option value="all">{isEn ? "All Groups" : "ทุกกลุ่มรถ"}</option>
                    {GROUP_KEYS.map((gk) => (
                      <option key={gk} value={gk}>
                        {getPerfGroupLabel(gk, isEn)}
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Search
                      size={12}
                      className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder={isEn ? "Search ID..." : "ค้นหารหัสรถ..."}
                      className="h-[28px] w-36 rounded-[4px] border border-[#b9c9d2] bg-white pr-2 pl-6.5 !text-[11.5px] font-medium leading-none text-[#1d2d3e] hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-200"
                    />
                  </div>
                </div>
              </div>

              <div className="max-h-[300px] overflow-y-auto rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <thead className="sticky top-0 z-10">
                    <tr className={THEAD_ROW}>
                      <th className="px-3 py-2 whitespace-nowrap">{isEn ? "Vehicle ID" : "รหัสรถ"}</th>
                      <th className="px-2.5 py-2 whitespace-nowrap">{isEn ? "Group" : "กลุ่มรถ"}</th>
                      <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Group Default" : "ค่ากลุ่ม (KM)"}</th>
                      <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Custom Target (KM)" : "เป้าหมายเฉพาะคัน (KM)"}</th>
                      <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? "Effective" : "ค่าที่ใช้จริง"}</th>
                    </tr>
                  </thead>
                  <tbody className={TBODY_DIVIDE}>
                    {filteredProfiles.map((p) => {
                      const grpDefault =
                        p.groupId !== "other" ? Math.max(0, Number(groupDraft[p.groupId]) || 0) : 0;
                      const customVal = vehicleDraft[p.vehicleId] ?? "";
                      const customNum = Number(customVal);
                      const effective =
                        customVal !== "" && Number.isFinite(customNum) && customNum > 0
                          ? customNum
                          : grpDefault;

                      return (
                        <tr key={p.vehicleId} className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]">
                          <td className="px-3 py-1.5 font-semibold whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                            {p.vehicleId}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap text-[#556b82] dark:text-slate-300">
                            {getPerfGroupLabel(p.groupId, isEn)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82] dark:text-slate-400">
                            {grpDefault > 0 ? grpDefault.toLocaleString() : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                            <input
                              type="number"
                              min={0}
                              max={1000000}
                              step="1"
                              placeholder={isEn ? "Use group default" : "ใช้ค่ากลุ่ม"}
                              value={customVal}
                              onChange={(e) =>
                                setVehicleDraft((prev) => ({
                                  ...prev,
                                  [p.vehicleId]: e.target.value,
                                }))
                              }
                              className="h-[26px] w-32 rounded-[4px] border border-[#b9c9d2] bg-white px-2 text-right !text-[11.5px] font-medium leading-none tabular-nums text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100"
                            />
                          </td>
                          <td className="px-3 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                            {effective > 0 ? `${effective.toLocaleString()} KM` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
            <span className="text-[11.5px] text-[#556b82] dark:text-slate-400">
              {targetConfig.updatedAt
                ? `${isEn ? "Last updated" : "อัปเดตล่าสุด"}: ${targetConfig.updatedAt}${
                    targetConfig.updatedBy ? ` (${targetConfig.updatedBy})` : ""
                  }`
                : isEn
                ? "Not configured yet"
                : "ยังไม่ได้บันทึกค่าเป้าหมาย"}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className={BTN_SECONDARY}>
                {isEn ? "Cancel" : "ยกเลิก"}
              </button>
              <button type="submit" disabled={isSaving} className={BTN_PRIMARY}>
                <Save size={14} />
                {isSaving
                  ? isEn
                    ? "Saving..."
                    : "กำลังบันทึก..."
                  : isEn
                  ? "Save Targets"
                  : "บันทึกเป้าหมาย"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 2. Monthly Closing Meter Override Modal
// ============================================================================
interface MonthlyMeterOverrideModalProps {
  isOpen: boolean;
  onClose: () => void;
  year: number;
  initialMonth: number;
  initialVehicleId?: string;
  vehiclesData: VehiclePeriodPerformance[];
  meterOverrides: Record<string, VehicleMonthlyMeterOverrideDoc>;
  isEn: boolean;
  onSaveEntry: (params: {
    monthKey: string;
    vehicleId: string;
    startKm: number | null;
    endKm: number | null;
    startHours: number | null;
    endHours: number | null;
    notes: string;
    clearEntry?: boolean;
  }) => Promise<void>;
}

export function MonthlyMeterOverrideModal({
  isOpen,
  onClose,
  year,
  initialMonth,
  initialVehicleId,
  vehiclesData,
  meterOverrides,
  isEn,
  onSaveEntry,
}: MonthlyMeterOverrideModalProps) {
  const [monthNum, setMonthNum] = useState<number>(initialMonth);
  const [vehicleId, setVehicleId] = useState<string>(initialVehicleId || "");
  const [startKm, setStartKm] = useState<string>("");
  const [endKm, setEndKm] = useState<string>("");
  const [startHours, setStartHours] = useState<string>("");
  const [endHours, setEndHours] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);

  const monthKey = `${year}-${String(monthNum).padStart(2, "0")}`;

  useEffect(() => {
    if (!isOpen) return;
    setMonthNum(initialMonth);
    const defaultVid =
      initialVehicleId ||
      vehiclesData.find((v) => v.profile.powerType !== "trailer")?.profile.vehicleId ||
      vehiclesData[0]?.profile.vehicleId ||
      "";
    setVehicleId(defaultVid);
  }, [isOpen, initialMonth, initialVehicleId, vehiclesData]);

  // Selected vehicle's monthly auto data & existing override
  const selectedVehicleMonthly = useMemo(() => {
    const vObj = vehiclesData.find((v) => v.profile.vehicleId === vehicleId);
    if (!vObj) return null;
    return vObj.monthlySeries[monthNum - 1] || null;
  }, [vehiclesData, vehicleId, monthNum]);

  const existingOverride = useMemo(() => {
    return meterOverrides[monthKey]?.vehicles?.[vehicleId] || null;
  }, [meterOverrides, monthKey, vehicleId]);

  useEffect(() => {
    if (!isOpen || !vehicleId) return;
    setStartKm(existingOverride?.startKm != null ? String(existingOverride.startKm) : "");
    setEndKm(existingOverride?.endKm != null ? String(existingOverride.endKm) : "");
    setStartHours(
      existingOverride?.startHours != null ? String(existingOverride.startHours) : ""
    );
    setEndHours(existingOverride?.endHours != null ? String(existingOverride.endHours) : "");
    setNotes(existingOverride?.notes || "");
  }, [isOpen, vehicleId, monthKey, existingOverride]);

  if (!isOpen) return null;

  const parseOptNum = (raw: string): number | null => {
    if (raw.trim() === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const resolvedStartKm = parseOptNum(startKm) ?? selectedVehicleMonthly?.autoStartKm ?? null;
  const resolvedEndKm = parseOptNum(endKm) ?? selectedVehicleMonthly?.autoEndKm ?? null;
  const resolvedStartHrs =
    parseOptNum(startHours) ?? selectedVehicleMonthly?.autoStartHours ?? null;
  const resolvedEndHrs = parseOptNum(endHours) ?? selectedVehicleMonthly?.autoEndHours ?? null;

  const previewDistKm =
    resolvedStartKm !== null && resolvedEndKm !== null ? resolvedEndKm - resolvedStartKm : null;
  const previewHours =
    resolvedStartHrs !== null && resolvedEndHrs !== null
      ? resolvedEndHrs - resolvedStartHrs
      : null;

  const hasValidationError =
    (previewDistKm !== null && previewDistKm < 0) ||
    (previewHours !== null && previewHours < 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId || hasValidationError) return;
    setIsSaving(true);
    try {
      await onSaveEntry({
        monthKey,
        vehicleId,
        startKm: parseOptNum(startKm),
        endKm: parseOptNum(endKm),
        startHours: parseOptNum(startHours),
        endHours: parseOptNum(endHours),
        notes: notes.trim(),
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = async () => {
    if (!vehicleId) return;
    setIsSaving(true);
    try {
      await onSaveEntry({
        monthKey,
        vehicleId,
        startKm: null,
        endKm: null,
        startHours: null,
        endHours: null,
        notes: "",
        clearEntry: true,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#111e38]">
        <div className="flex items-center justify-between border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="flex items-center gap-2">
            <Gauge size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
            <div>
              <h3 className="text-[13.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isEn
                  ? "Monthly Closing Meter Override (KM & Hour-Meter)"
                  : "บันทึกปิดงวดเลขไมล์และชั่วโมงมิเตอร์เสริมรายเดือน"}
              </h3>
              <p className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                {isEn
                  ? "Leave any field blank to keep the auto-pulled Pre-Start Inspection reading. Enter values only when correcting or closing missing meters."
                  : "ช่องที่เว้นว่างจะใช้ค่าอัตโนมัติจากใบเช็ครถก่อนเริ่มงาน กรอกเฉพาะช่องที่ต้องการปิดงวดหรือแก้ไข"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={BTN_ICON_CLOSE}
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
            {/* Month & Vehicle Selector */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className={MODAL_LABEL}>
                  {isEn ? "Month" : "เดือนที่ต้องการปิดงวด"} ({year})
                </label>
                <select
                  value={monthNum}
                  onChange={(e) => setMonthNum(Number(e.target.value))}
                  className={MODAL_SELECT}
                >
                  {THAI_MONTHS.map((m) => (
                    <option key={m.index} value={m.index}>
                      {isEn ? `${m.enFull} ${year}` : `${m.thFull} ${year}`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={MODAL_LABEL}>
                  {isEn ? "Vehicle" : "เลือกรหัสรถ"}
                </label>
                <select
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className={MODAL_SELECT}
                >
                  {vehiclesData.map((v) => (
                    <option key={v.profile.vehicleId} value={v.profile.vehicleId}>
                      {v.profile.vehicleId} — {getPerfGroupLabel(v.profile.groupId, isEn)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Auto-pulled Pre-Start Reference Box */}
            <div className="rounded-[6px] border border-[#d9e0e5] bg-[#f8fafc] p-3 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-200">
                  {isEn
                    ? "Auto-Pulled from Pre-Start Inspections"
                    : "ค่าที่ระบบดึงอัตโนมัติจากใบเช็ครถ (อ้างอิง)"}
                </span>
                <span className="text-[11px] font-medium text-[#556b82] dark:text-slate-400">
                  {isEn
                    ? `${selectedVehicleMonthly?.preStartReadingCount || 0} readings in ${monthKey}`
                    : `พบใบเช็ครถ ${selectedVehicleMonthly?.preStartReadingCount || 0} รายการในเดือน ${monthKey}`}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-[4px] border border-[#e5eaef] bg-white px-2.5 py-1.5 dark:border-[#1e3a5f] dark:bg-[#111e38]">
                  <div className="text-[10.5px] text-[#556b82] dark:text-slate-400">
                    {isEn ? "Auto Start KM" : "เลขไมล์เริ่มต้น"}
                  </div>
                  <div className="text-[13px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                    {fmtNum(selectedVehicleMonthly?.autoStartKm, 1)}
                  </div>
                </div>
                <div className="rounded-[4px] border border-[#e5eaef] bg-white px-2.5 py-1.5 dark:border-[#1e3a5f] dark:bg-[#111e38]">
                  <div className="text-[10.5px] text-[#556b82] dark:text-slate-400">
                    {isEn ? "Auto End KM" : "เลขไมล์สิ้นสุด"}
                  </div>
                  <div className="text-[13px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                    {fmtNum(selectedVehicleMonthly?.autoEndKm, 1)}
                  </div>
                </div>
                <div className="rounded-[4px] border border-[#e5eaef] bg-white px-2.5 py-1.5 dark:border-[#1e3a5f] dark:bg-[#111e38]">
                  <div className="text-[10.5px] text-[#556b82] dark:text-slate-400">
                    {isEn ? "Auto Start Hrs" : "ชม.มิเตอร์เริ่ม"}
                  </div>
                  <div className="text-[13px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                    {fmtNum(selectedVehicleMonthly?.autoStartHours, 1)}
                  </div>
                </div>
                <div className="rounded-[4px] border border-[#e5eaef] bg-white px-2.5 py-1.5 dark:border-[#1e3a5f] dark:bg-[#111e38]">
                  <div className="text-[10.5px] text-[#556b82] dark:text-slate-400">
                    {isEn ? "Auto End Hrs" : "ชม.มิเตอร์สิ้นสุด"}
                  </div>
                  <div className="text-[13px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                    {fmtNum(selectedVehicleMonthly?.autoEndHours, 1)}
                  </div>
                </div>
              </div>
            </div>

            {/* Override Inputs */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className={MODAL_LABEL}>
                  {isEn ? "Override Start KM" : "เลขไมล์เริ่มต้นปิดงวด (KM)"}
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.1"
                  placeholder={
                    selectedVehicleMonthly?.autoStartKm != null
                      ? String(selectedVehicleMonthly.autoStartKm)
                      : isEn
                      ? "Leave blank for auto"
                      : "เว้นว่างเพื่อใช้ค่าอัตโนมัติ"
                  }
                  value={startKm}
                  onChange={(e) => setStartKm(e.target.value)}
                  className={MODAL_INPUT}
                />
              </div>
              <div>
                <label className={MODAL_LABEL}>
                  {isEn ? "Override End KM" : "เลขไมล์สิ้นสุดปิดงวด (KM)"}
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.1"
                  placeholder={
                    selectedVehicleMonthly?.autoEndKm != null
                      ? String(selectedVehicleMonthly.autoEndKm)
                      : isEn
                      ? "Leave blank for auto"
                      : "เว้นว่างเพื่อใช้ค่าอัตโนมัติ"
                  }
                  value={endKm}
                  onChange={(e) => setEndKm(e.target.value)}
                  className={MODAL_INPUT}
                />
              </div>
              <div>
                <label className={MODAL_LABEL}>
                  {isEn ? "Override Start Hour-Meter" : "ชั่วโมงมิเตอร์เริ่มต้น (ชม.)"}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  step="0.1"
                  placeholder={
                    selectedVehicleMonthly?.autoStartHours != null
                      ? String(selectedVehicleMonthly.autoStartHours)
                      : isEn
                      ? "Leave blank for auto"
                      : "เว้นว่างเพื่อใช้ค่าอัตโนมัติ"
                  }
                  value={startHours}
                  onChange={(e) => setStartHours(e.target.value)}
                  className={MODAL_INPUT}
                />
              </div>
              <div>
                <label className={MODAL_LABEL}>
                  {isEn ? "Override End Hour-Meter" : "ชั่วโมงมิเตอร์สิ้นสุด (ชม.)"}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  step="0.1"
                  placeholder={
                    selectedVehicleMonthly?.autoEndHours != null
                      ? String(selectedVehicleMonthly.autoEndHours)
                      : isEn
                      ? "Leave blank for auto"
                      : "เว้นว่างเพื่อใช้ค่าอัตโนมัติ"
                  }
                  value={endHours}
                  onChange={(e) => setEndHours(e.target.value)}
                  className={MODAL_INPUT}
                />
              </div>
            </div>

            <div>
              <label className={MODAL_LABEL}>
                {isEn ? "Closing Note / Reason (Optional)" : "หมายเหตุการปิดงวด / เหตุผลในการปรับแก้"}
              </label>
              <input
                type="text"
                maxLength={300}
                placeholder={
                  isEn
                    ? "e.g. Month-end meter inspection / meter replacement"
                    : "เช่น บันทึกปิดงวดสิ้นเดือน หรือปรับแก้เลขไมล์จากหน้าปัดจริง"
                }
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={MODAL_INPUT}
              />
            </div>

            {/* Live Delta Preview */}
            <div
              className={`rounded-[6px] border p-2.5 ${
                hasValidationError
                  ? "border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40"
                  : "border-[#b9dce8] bg-[#edf7fb] dark:border-[#1e496e] dark:bg-[#0d2238]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <div className="flex items-center gap-1.5 font-semibold text-[#1d2d3e] dark:text-slate-100">
                  {hasValidationError ? (
                    <AlertTriangle size={14} className="text-rose-600 dark:text-rose-400" />
                  ) : (
                    <CheckCircle2 size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
                  )}
                  <span>
                    {hasValidationError
                      ? isEn
                        ? "End reading cannot be less than Start reading"
                        : "ค่าสิ้นสุดต้องไม่น้อยกว่าค่าเริ่มต้น"
                      : isEn
                      ? "Calculated Monthly Output Preview"
                      : "ผลการคำนวณประจำเดือนที่จะแสดงในรายงาน"}
                  </span>
                </div>
                <div className="flex items-center gap-4 tabular-nums">
                  <span>
                    {isEn ? "Distance:" : "ระยะทางจริง:"}{" "}
                    <strong className={previewDistKm !== null && previewDistKm < 0 ? "text-rose-600" : "text-[#087eaf] dark:text-[#38bdf8]"}>
                      {previewDistKm !== null ? `${fmtNum(previewDistKm, 1)} KM` : "—"}
                    </strong>
                  </span>
                  <span>
                    {isEn ? "Hours:" : "ชั่วโมงมิเตอร์:"}{" "}
                    <strong className={previewHours !== null && previewHours < 0 ? "text-rose-600" : "text-[#087eaf] dark:text-[#38bdf8]"}>
                      {previewHours !== null ? `${fmtNum(previewHours, 1)} ${isEn ? "Hrs" : "ชม."}` : "—"}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
            <div>
              {existingOverride && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleClear}
                  className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border border-[#fca5a5] bg-white px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap text-[#b91c1c] transition-colors hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] cursor-pointer"
                >
                  <Trash2 size={12} />
                  {isEn ? "Revert to Auto" : "ล้างค่าปิดงวด (กลับไปใช้อัตโนมัติ)"}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className={BTN_SECONDARY}>
                {isEn ? "Cancel" : "ยกเลิก"}
              </button>
              <button
                type="submit"
                disabled={isSaving || hasValidationError || !vehicleId}
                className={BTN_PRIMARY}
              >
                <Save size={14} />
                {isSaving
                  ? isEn
                    ? "Saving..."
                    : "กำลังบันทึก..."
                  : isEn
                  ? "Save Closing Meter"
                  : "บันทึกปิดงวด"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 3. Per-Vehicle 12-Month Drilldown Drawer
// ============================================================================
interface VehicleDrilldownDrawerProps {
  vehicle: VehiclePeriodPerformance | null;
  year: number;
  isEn: boolean;
  onClose: () => void;
  onEditMeter: (vehicleId: string, monthIndex: number) => void;
}

export function VehicleDrilldownDrawer({
  vehicle,
  year,
  isEn,
  onClose,
  onEditMeter,
}: VehicleDrilldownDrawerProps) {
  if (!vehicle) return null;

  const maxMonthlyDist = Math.max(
    1,
    ...vehicle.monthlySeries.map((m) =>
      Math.max(m.actualDistanceKm || 0, m.targetDistanceKm || 0)
    )
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-4xl flex-col border-l border-[#d9e0e5] bg-white shadow-2xl dark:border-[#1e3a5f] dark:bg-[#111e38]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#b9dce8] bg-[#edf7fb] text-[#087eaf] dark:border-[#1e496e] dark:bg-[#0d2238] dark:text-[#38bdf8]">
              {vehicle.profile.powerType === "ev" ? (
                <Zap size={16} />
              ) : vehicle.profile.powerType === "ice" ? (
                <Fuel size={16} />
              ) : (
                <Truck size={16} />
              )}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-[14px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {vehicle.profile.vehicleId}
                </h3>
                <span className="rounded-[4px] border border-[#d9e0e5] bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-[#556b82] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-300">
                  {getPerfGroupLabel(vehicle.profile.groupId, isEn)}
                </span>
                <span className="rounded-[4px] border border-[#d9e0e5] bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-[#38bdf8]">
                  {vehicle.profile.powerType === "ev"
                    ? "EV"
                    : vehicle.profile.powerType === "trailer"
                    ? isEn
                      ? "Trailer"
                      : "หางลาก"
                    : "ICE"}
                </span>
              </div>
              <p className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                {vehicle.profile.description || vehicle.profile.vehicleType} •{" "}
                {isEn ? vehicle.periodLabelEn : vehicle.periodLabelTh}
                {vehicle.profile.capacityTon > 0
                  ? ` • ${isEn ? "Max Load" : "บรรทุกสูงสุด"} ${vehicle.profile.capacityTon} ${
                      isEn ? "Ton" : "ตัน"
                    }`
                  : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={BTN_ICON_CLOSE}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* Summary KPI Strip */}
          <div className="overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
            <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-5 sm:divide-y-0 dark:divide-[#1e3a5f]">
              <div className="flex min-w-0 flex-col justify-center px-3 py-2">
                <div className="truncate text-[11px] font-semibold leading-tight text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Actual / Target" : "ระยะทางจริง / เป้า"}
                </div>
                <div className="mt-0.5 font-mono text-[14px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                  {fmtNum(vehicle.actualDistanceKm, 0)} /{" "}
                  {vehicle.targetDistanceKm > 0 ? fmtNum(vehicle.targetDistanceKm, 0) : "—"} KM
                </div>
                <div className="mt-0.5 text-[10.5px] font-semibold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                  {vehicle.achievementPct !== null ? `${fmtNum(vehicle.achievementPct, 1)}%` : "—"}
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center px-3 py-2">
                <div className="truncate text-[11px] font-semibold leading-tight text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Trips / Hours" : "เที่ยววิ่ง / ชม.มิเตอร์"}
                </div>
                <div className="mt-0.5 font-mono text-[14px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                  {vehicle.totalTrips.toLocaleString()} / {fmtNum(vehicle.operatingHours, 1)}
                </div>
                <div className="mt-0.5 text-[10.5px] font-semibold tabular-nums text-[#6a6d70] dark:text-slate-300">
                  {vehicle.tripsPerHour !== null
                    ? `${fmtNum(vehicle.tripsPerHour, 2)} ${isEn ? "trips/hr" : "เที่ยว/ชม."}`
                    : "—"}
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center px-3 py-2">
                <div className="truncate text-[11px] font-semibold leading-tight text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Cost / Ton" : "ต้นทุนต่อตัน"}
                </div>
                <div className="mt-0.5 font-mono text-[14px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                  {vehicle.costPerTon !== null ? `฿${fmtNum(vehicle.costPerTon, 2)}` : "—"}
                </div>
                <div className="mt-0.5 text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                  {fmtNum(vehicle.totalTon, 1)} {isEn ? "Ton" : "ตัน"}
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center px-3 py-2">
                <div className="truncate text-[11px] font-semibold leading-tight text-[#6a6d70] dark:text-slate-400">
                  {vehicle.profile.powerType === "ev"
                    ? isEn
                      ? "EV Energy Rate"
                      : "อัตราใช้ไฟฟ้า"
                    : isEn
                    ? "Fuel Rate (L/Hr)"
                    : "อัตราใช้น้ำมัน"}
                </div>
                <div className="mt-0.5 font-mono text-[14px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                  {vehicle.profile.powerType === "ev"
                    ? vehicle.evKwhPerHour !== null
                      ? `${fmtNum(vehicle.evKwhPerHour, 2)} ${isEn ? "kWh/Hr" : "kWh/ชม."}`
                      : "—"
                    : vehicle.fuelLitersPerHour !== null
                    ? `${fmtNum(vehicle.fuelLitersPerHour, 2)} ${isEn ? "L/Hr" : "ลิตร/ชม."}`
                    : "—"}
                </div>
                <div className="mt-0.5 truncate text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                  {vehicle.profile.powerType === "ev"
                    ? vehicle.evEnergyKwh !== null
                      ? `${fmtNum(vehicle.evEnergyKwh, 1)} kWh`
                      : isEn
                      ? "No charge logs"
                      : "ยังไม่มีรอบชาร์จ"
                    : `${fmtNum(vehicle.fuelLiters, 1)} ${isEn ? "L" : "ลิตร"}`}
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center px-3 py-2">
                <div className="truncate text-[11px] font-semibold leading-tight text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Total Direct Cost" : "ต้นทุนรวมทุกหมวด"}
                </div>
                <div className="mt-0.5 font-mono text-[14px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                  ฿{Math.round(vehicle.totalCost).toLocaleString()}
                </div>
                <div className="mt-0.5 truncate text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "R:" : "ซ่อม:"}
                  {Math.round(vehicle.repairCost).toLocaleString()} ·{" "}
                  {vehicle.profile.powerType === "ev"
                    ? `${isEn ? "EV:" : "ค่าไฟ:"}${Math.round(vehicle.evEnergyCost || 0).toLocaleString()}`
                    : `${isEn ? "F:" : "น้ำมัน:"}${Math.round(vehicle.fuelCost).toLocaleString()}`}
                </div>
              </div>
            </div>
          </div>

          {/* 12-Month Distance vs Target Visual Chart */}
          <div className="rounded-[6px] border border-[#d9e0e5] bg-white p-3.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isEn
                  ? `12-Month Distance Trend vs Target (${year})`
                  : `แนวโน้มระยะทางวิ่งจริงเทียบเป้าหมาย 12 เดือน (ปี ${year})`}
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#556b82] dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#087eaf]" />
                  {isEn ? "Actual KM" : "ระยะทางจริง"}
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-slate-300 dark:bg-slate-600" />
                  {isEn ? "Target KM" : "เป้าหมาย"}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-12 items-end gap-1.5 h-32 pt-2">
              {vehicle.monthlySeries.map((m, idx) => {
                const actPct = m.actualDistanceKm
                  ? Math.min(100, (m.actualDistanceKm / maxMonthlyDist) * 100)
                  : 0;
                const tgtPct =
                  m.targetDistanceKm > 0
                    ? Math.min(100, (m.targetDistanceKm / maxMonthlyDist) * 100)
                    : 0;
                const met =
                  m.actualDistanceKm !== null &&
                  m.targetDistanceKm > 0 &&
                  m.actualDistanceKm >= m.targetDistanceKm;
                return (
                  <div key={m.monthKey} className="flex h-full flex-col items-center justify-end gap-1">
                    <div className="relative flex h-24 w-full items-end justify-center gap-0.5">
                      {tgtPct > 0 && (
                        <div
                          title={`Target: ${fmtNum(m.targetDistanceKm, 0)} KM`}
                          style={{ height: `${Math.max(4, tgtPct)}%` }}
                          className="w-2.5 rounded-t-[2px] bg-slate-200 dark:bg-slate-700"
                        />
                      )}
                      <div
                        title={`Actual: ${fmtNum(m.actualDistanceKm, 1)} KM`}
                        style={{ height: `${m.actualDistanceKm !== null && m.actualDistanceKm > 0 ? Math.max(4, actPct) : 0}%` }}
                        className={`w-3.5 rounded-t-[2px] ${
                          met
                            ? "bg-emerald-600 dark:bg-emerald-500"
                            : "bg-[#087eaf] dark:bg-[#38bdf8]"
                        }`}
                      />
                    </div>
                    <span className="text-[10.5px] font-medium text-[#556b82] dark:text-slate-400">
                      {isEn ? THAI_MONTHS[idx].enShort : THAI_MONTHS[idx].thShort}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 12-Month Detailed Table */}
          <div className="overflow-hidden rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
            <div className="border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 text-[12px] font-bold text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-100">
              {isEn ? `Monthly Breakdown (${year})` : `รายละเอียดผลงานรายเดือน ปี ${year}`}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11.5px]">
                <thead>
                  <tr className={THEAD_ROW}>
                    <th className="px-2.5 py-2 text-left whitespace-nowrap">{isEn ? "Month" : "เดือน"}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Actual KM" : "ระยะทาง"}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Gap KM" : "Gap"}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Ach %" : "สำเร็จ%"}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips" : "เที่ยว"}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Hours" : "ชม."}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips/Hr" : "เที่ยว/ชม."}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Cost/Ton" : "บาท/ตัน"}</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">
                      {vehicle.profile.powerType === "ev" ? "kWh/Hr" : isEn ? "L/Hr" : "ลิตร/ชม."}
                    </th>
                    <th className="px-2.5 py-2 text-center whitespace-nowrap">{isEn ? "Meter" : "ปิดงวด"}</th>
                  </tr>
                </thead>
                <tbody className={TBODY_DIVIDE}>
                  {vehicle.monthlySeries.map((m, idx) => (
                    <tr key={m.monthKey} className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]">
                      <td className="px-2.5 py-1.5 font-semibold whitespace-nowrap text-[#1d2d3e] dark:text-slate-200">
                        {isEn ? THAI_MONTHS[idx].enShort : THAI_MONTHS[idx].thShort}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {fmtNum(m.actualDistanceKm, 1)}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                          m.performanceGapKm === null
                            ? "text-slate-400"
                            : m.performanceGapKm >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {m.performanceGapKm !== null
                          ? `${m.performanceGapKm >= 0 ? "+" : ""}${fmtNum(m.performanceGapKm, 1)}`
                          : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {m.achievementPct !== null ? `${fmtNum(m.achievementPct, 1)}%` : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {m.totalTrips > 0 ? m.totalTrips.toLocaleString() : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {fmtNum(m.operatingHours, 1)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {fmtNum(m.tripsPerHour, 2)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {m.costPerTon !== null ? `฿${fmtNum(m.costPerTon, 2)}` : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                        {vehicle.profile.powerType === "ev"
                          ? fmtNum(m.evKwhPerHour, 2)
                          : fmtNum(m.fuelLitersPerHour, 2)}
                      </td>
                      <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onEditMeter(vehicle.profile.vehicleId, m.monthIndex)}
                          className={BTN_COMPACT_SECONDARY}
                        >
                          <Edit3 size={11} />
                          {m.meterSource === "override" || m.meterSource === "mixed"
                            ? isEn
                              ? "Edited"
                              : "ปิดงวดแล้ว"
                            : isEn
                            ? "Edit"
                            : "กรอก"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vehicle-specific anomalies */}
          {vehicle.anomalies.length > 0 && (
            <div className="rounded-[6px] border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-800 dark:bg-amber-950/30">
              <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold text-amber-900 dark:text-amber-300">
                <AlertTriangle size={14} />
                {isEn ? "Data Quality Alerts for this Vehicle" : "รายการแจ้งเตือนคุณภาพข้อมูลของรถคันนี้"}
              </div>
              <ul className="space-y-1 text-[11.5px] text-amber-900/90 dark:text-amber-200/90">
                {vehicle.anomalies.map((a) => (
                  <li key={a.id} className="flex items-start gap-2">
                    <span className="font-mono text-[11px] font-semibold">[{a.monthKey}]</span>
                    <span>{isEn ? a.messageEn : a.messageTh}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
