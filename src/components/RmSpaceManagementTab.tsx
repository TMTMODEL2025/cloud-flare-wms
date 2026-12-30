import React, { useMemo, useState } from "react";
import {
  Boxes,
  Box,
  Search,
  MapPin,
  Layers,
  AlertTriangle,
  CheckCircle2,
  X,
  Package,
  Scale,
} from "lucide-react";
import type { RmLayoutZone, RmStockRecord } from "../services/rmDataService";
import {
  getFac03GateLayoutSpec,
  parseFac03StackLocation,
} from "./RmWarehouse3DView";

export interface RmSpaceManagementTabProps {
  rmStock: RmStockRecord[];
  rmLayouts: RmLayoutZone[];
  customSlotCodes: string[];
  hiddenSlotCodes: string[];
  isThai: boolean;
  onOpen3DLayout: () => void;
}

interface SlotSummaryItem {
  slotCode: string;
  gate: 1 | 2 | 3 | 0; // 0 = outside FAC03 standard slots
  stackNo: number;
  records: RmStockRecord[];
  totalWeightKg: number;
  totalSheets: number;
  totalHeightMm: number;
  hasBlocked: boolean;
  isCustomSlot: boolean;
}

const FIORI_PANEL =
  "rounded-[6px] bg-white dark:bg-[#0b172a] border border-[#d9e0e5] dark:border-[#1e3a5f] shadow-[0_1px_2px_rgba(29,45,62,0.05)]";

const FIORI_BTN_SECONDARY =
  "inline-flex items-center justify-center gap-1.5 h-[30px] px-2.5 rounded-[4px] text-[11.5px] font-semibold border border-[#c4cdd5] dark:border-[#2a476e] bg-white dark:bg-[#0d1b33] text-[#1d2d3e] dark:text-slate-100 hover:bg-[#f5f7f9] dark:hover:bg-[#132644] transition-colors cursor-pointer whitespace-nowrap";

const FIORI_CONTROL_INPUT =
  "h-[30px] rounded-[4px] text-[12px] border border-[#c4cdd5] dark:border-[#2a476e] bg-white dark:bg-[#071426] text-[#1d2d3e] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0a6ed1] focus:ring-2 focus:ring-[#0a6ed1]/20 transition-colors";

function parseThicknessMm(val: string | undefined | null): number {
  const cleaned = String(val || "")
    .replace(/,/g, "")
    .replace(/mm\.?/gi, "")
    .trim();
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const RmSpaceManagementTab: React.FC<RmSpaceManagementTabProps> = ({
  rmStock,
  rmLayouts,
  customSlotCodes,
  hiddenSlotCodes,
  isThai,
  onOpen3DLayout,
}) => {
  const [selectedGate, setSelectedGate] = useState<"ALL" | 1 | 2 | 3 | 0>("ALL");
  const [occupancyFilter, setOccupancyFilter] = useState<
    "all" | "occupied" | "empty" | "blocked"
  >("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedSlotCode, setSelectedSlotCode] = useState<string | null>(null);

  const activeRecords = useMemo(
    () => rmStock.filter((r) => r.status !== "issued"),
    [rmStock]
  );

  const totalCapacityTons = useMemo(() => {
    const sum = rmLayouts.reduce(
      (acc, z) => acc + (Number(z.maxCapacityTons) || 0),
      0
    );
    return sum > 0 ? sum : 1300;
  }, [rmLayouts]);

  const { allSlots, gateStats, outsideRecords } = useMemo(() => {
    const hiddenSet = new Set(
      (hiddenSlotCodes || []).map((c) => {
        const p = parseFac03StackLocation(c);
        return p ? p.canonical : String(c || "").trim().toUpperCase();
      })
    );
    const customSet = new Set<string>();
    const slotMap = new Map<string, SlotSummaryItem>();

    // 1. Seed default FAC03 Gate 1, 2, 3 slots
    ([1, 2, 3] as const).forEach((gate) => {
      const spec = getFac03GateLayoutSpec(gate);
      for (let i = 1; i <= spec.defaultSlots; i++) {
        const code = `FAC03/${gate}-${String(i).padStart(2, "0")}`;
        if (hiddenSet.has(code)) continue;
        slotMap.set(code, {
          slotCode: code,
          gate,
          stackNo: i,
          records: [],
          totalWeightKg: 0,
          totalSheets: 0,
          totalHeightMm: 0,
          hasBlocked: false,
          isCustomSlot: false,
        });
      }
    });

    // 2. Add custom FAC03 slots
    (customSlotCodes || []).forEach((raw) => {
      const p = parseFac03StackLocation(raw);
      if (!p) return;
      customSet.add(p.canonical);
      if (!slotMap.has(p.canonical)) {
        slotMap.set(p.canonical, {
          slotCode: p.canonical,
          gate: p.gate,
          stackNo: p.stackNo,
          records: [],
          totalWeightKg: 0,
          totalSheets: 0,
          totalHeightMm: 0,
          hasBlocked: false,
          isCustomSlot: true,
        });
      }
    });

    // 3. Assign active RM stock records into slots
    const outside: RmStockRecord[] = [];
    for (const rec of activeRecords) {
      const parsed = parseFac03StackLocation(rec.location);
      const wt = Number(rec.weightKg) || 0;
      const qty = Number(rec.inboundQty) || 0;
      const tMm = parseThicknessMm(rec.certThickness);
      const stackH = tMm > 0 && qty > 0 ? tMm * qty : 0;

      if (parsed) {
        let entry = slotMap.get(parsed.canonical);
        if (!entry) {
          entry = {
            slotCode: parsed.canonical,
            gate: parsed.gate,
            stackNo: parsed.stackNo,
            records: [],
            totalWeightKg: 0,
            totalSheets: 0,
            totalHeightMm: 0,
            hasBlocked: false,
            isCustomSlot: customSet.has(parsed.canonical),
          };
          slotMap.set(parsed.canonical, entry);
        }
        entry.records.push(rec);
        entry.totalWeightKg = Number((entry.totalWeightKg + wt).toFixed(3));
        entry.totalSheets = Number((entry.totalSheets + qty).toFixed(2));
        entry.totalHeightMm = Number((entry.totalHeightMm + stackH).toFixed(2));
        if (rec.isBlocked) entry.hasBlocked = true;
      } else {
        outside.push(rec);
        const locKey = (rec.location || "").trim().toUpperCase() || "UNASSIGNED";
        let entry = slotMap.get(locKey);
        if (!entry) {
          entry = {
            slotCode: locKey,
            gate: 0,
            stackNo: 0,
            records: [],
            totalWeightKg: 0,
            totalSheets: 0,
            totalHeightMm: 0,
            hasBlocked: false,
            isCustomSlot: false,
          };
          slotMap.set(locKey, entry);
        }
        entry.records.push(rec);
        entry.totalWeightKg = Number((entry.totalWeightKg + wt).toFixed(3));
        entry.totalSheets = Number((entry.totalSheets + qty).toFixed(2));
        entry.totalHeightMm = Number((entry.totalHeightMm + stackH).toFixed(2));
        if (rec.isBlocked) entry.hasBlocked = true;
      }
    }

    const sortedSlots = Array.from(slotMap.values()).sort((a, b) => {
      if (a.gate !== b.gate) {
        if (a.gate === 0) return 1;
        if (b.gate === 0) return -1;
        return a.gate - b.gate;
      }
      return a.slotCode.localeCompare(b.slotCode, undefined, { numeric: true });
    });

    const stats: Record<
      1 | 2 | 3,
      {
        gate: 1 | 2 | 3;
        totalSlots: number;
        occupiedSlots: number;
        emptySlots: number;
        totalWeightKg: number;
        totalSheets: number;
        recordCount: number;
        maxHeightMm: number;
        blockedSlots: number;
      }
    > = {
      1: {
        gate: 1,
        totalSlots: 0,
        occupiedSlots: 0,
        emptySlots: 0,
        totalWeightKg: 0,
        totalSheets: 0,
        recordCount: 0,
        maxHeightMm: 0,
        blockedSlots: 0,
      },
      2: {
        gate: 2,
        totalSlots: 0,
        occupiedSlots: 0,
        emptySlots: 0,
        totalWeightKg: 0,
        totalSheets: 0,
        recordCount: 0,
        maxHeightMm: 0,
        blockedSlots: 0,
      },
      3: {
        gate: 3,
        totalSlots: 0,
        occupiedSlots: 0,
        emptySlots: 0,
        totalWeightKg: 0,
        totalSheets: 0,
        recordCount: 0,
        maxHeightMm: 0,
        blockedSlots: 0,
      },
    };

    for (const s of sortedSlots) {
      if (s.gate === 1 || s.gate === 2 || s.gate === 3) {
        const g = stats[s.gate];
        g.totalSlots += 1;
        if (s.records.length > 0) {
          g.occupiedSlots += 1;
          g.totalWeightKg = Number((g.totalWeightKg + s.totalWeightKg).toFixed(3));
          g.totalSheets = Number((g.totalSheets + s.totalSheets).toFixed(2));
          g.recordCount += s.records.length;
          if (s.totalHeightMm > g.maxHeightMm) g.maxHeightMm = s.totalHeightMm;
          if (s.hasBlocked) g.blockedSlots += 1;
        } else {
          g.emptySlots += 1;
        }
      }
    }

    return {
      allSlots: sortedSlots,
      gateStats: stats,
      outsideRecords: outside,
    };
  }, [activeRecords, customSlotCodes, hiddenSlotCodes]);

  const fac03Slots = useMemo(
    () => allSlots.filter((s) => s.gate !== 0),
    [allSlots]
  );
  const totalFac03SlotCount = fac03Slots.length;
  const occupiedFac03SlotCount = fac03Slots.filter(
    (s) => s.records.length > 0
  ).length;
  const emptyFac03SlotCount = totalFac03SlotCount - occupiedFac03SlotCount;
  const slotUsagePct =
    totalFac03SlotCount > 0
      ? Math.round((occupiedFac03SlotCount / totalFac03SlotCount) * 100)
      : 0;

  const totalActiveWeightTons = useMemo(() => {
    const kg = activeRecords.reduce((acc, r) => acc + (Number(r.weightKg) || 0), 0);
    return kg / 1000;
  }, [activeRecords]);
  const totalActiveSheets = useMemo(
    () => activeRecords.reduce((acc, r) => acc + (Number(r.inboundQty) || 0), 0),
    [activeRecords]
  );
  const weightUsagePct =
    totalCapacityTons > 0
      ? Math.round((totalActiveWeightTons / totalCapacityTons) * 100)
      : 0;

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSlots.filter((slot) => {
      if (selectedGate !== "ALL" && slot.gate !== selectedGate) return false;
      if (occupancyFilter === "occupied" && slot.records.length === 0) return false;
      if (occupancyFilter === "empty" && slot.records.length > 0) return false;
      if (occupancyFilter === "blocked" && !slot.hasBlocked) return false;
      if (!q) return true;
      if (slot.slotCode.toLowerCase().includes(q)) return true;
      return slot.records.some((r) =>
        `${r.batch} ${r.batchHu || ""} ${r.materialNo || ""} ${r.description || ""} ${r.grade || ""} ${r.remark || ""}`
          .toLowerCase()
          .includes(q)
      );
    });
  }, [allSlots, selectedGate, occupancyFilter, searchQuery]);

  const selectedSlot = useMemo(
    () => allSlots.find((s) => s.slotCode === selectedSlotCode) || null,
    [allSlots, selectedSlotCode]
  );

  return (
    <div className="space-y-2.5">
      {/* 1. Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className={`${FIORI_PANEL} p-2.5 sm:p-3`}>
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
            <span className="truncate">
              {isThai ? "ช่องจัดเก็บทั้งหมด (อาคาร 03)" : "Total Slots (FAC03)"}
            </span>
            <Boxes size={14} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[18px] sm:text-[20px] font-bold font-mono text-[#1d2d3e] dark:text-white leading-none">
              {totalFac03SlotCount.toLocaleString()}
            </span>
            <span className="text-[11px] text-[#556b82] dark:text-slate-400">
              {isThai ? "ช่อง" : "slots"}
            </span>
          </div>
          <div className="mt-1.5 text-[10.5px] text-[#556b82] dark:text-slate-400 tabular-nums">
            {isThai
              ? `ความจุรองรับรวม ${totalCapacityTons.toLocaleString()} ตัน`
              : `Max Capacity ${totalCapacityTons.toLocaleString()} T`}
          </div>
        </div>

        <div className={`${FIORI_PANEL} p-2.5 sm:p-3`}>
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
            <span className="truncate">
              {isThai ? "ช่องใช้งานแล้ว" : "Occupied Slots"}
            </span>
            <Layers size={14} className="text-[#0a6ed1] dark:text-sky-400 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5 tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className="text-[18px] sm:text-[20px] font-bold font-mono text-[#0a6ed1] dark:text-sky-300 leading-none">
                {occupiedFac03SlotCount.toLocaleString()}
              </span>
              <span className="text-[11px] text-[#556b82] dark:text-slate-400">
                / {totalFac03SlotCount.toLocaleString()}
              </span>
            </div>
            <span className="text-[11px] font-mono font-bold text-[#0a6ed1] dark:text-sky-300">
              {slotUsagePct}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                slotUsagePct >= 90
                  ? "bg-rose-500"
                  : slotUsagePct >= 75
                  ? "bg-amber-500"
                  : "bg-[#0a6ed1]"
              }`}
              style={{ width: `${Math.min(100, slotUsagePct)}%` }}
            />
          </div>
        </div>

        <div className={`${FIORI_PANEL} p-2.5 sm:p-3`}>
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
            <span className="truncate">
              {isThai ? "ช่องว่างพร้อมวาง" : "Available Slots"}
            </span>
            <CheckCircle2 size={14} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[18px] sm:text-[20px] font-bold font-mono text-[#107e3e] dark:text-emerald-400 leading-none">
              {emptyFac03SlotCount.toLocaleString()}
            </span>
            <span className="text-[11px] text-[#556b82] dark:text-slate-400">
              {isThai ? "ช่องว่าง" : "empty"}
            </span>
          </div>
          <div className="mt-1.5 text-[10.5px] text-[#556b82] dark:text-slate-400 tabular-nums">
            {outsideRecords.length > 0
              ? isThai
                ? `นอกช่อง FAC03: ${outsideRecords.length.toLocaleString()} รายการ`
                : `Outside FAC03: ${outsideRecords.length.toLocaleString()}`
              : isThai
              ? "จัดเก็บในช่อง FAC03 ครบทุกรายการ"
              : "All active items in FAC03"}
          </div>
        </div>

        <div className={`${FIORI_PANEL} p-2.5 sm:p-3`}>
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
            <span className="truncate">
              {isThai ? "น้ำหนักคงคลังรวม" : "Active Stock Weight"}
            </span>
            <Scale size={14} className="text-[#b45309] dark:text-amber-400 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5 tabular-nums">
            <div className="flex items-baseline gap-1">
              <span className="text-[18px] sm:text-[20px] font-bold font-mono text-[#1d2d3e] dark:text-white leading-none">
                {totalActiveWeightTons.toLocaleString(undefined, {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-[11px] text-[#556b82] dark:text-slate-400">
                {isThai ? "ตัน" : "T"}
              </span>
            </div>
            <span className="text-[11px] font-mono font-bold text-[#b45309] dark:text-amber-300">
              {weightUsagePct}%
            </span>
          </div>
          <div className="mt-1.5 text-[10.5px] text-[#556b82] dark:text-slate-400 tabular-nums truncate">
            {isThai
              ? `${activeRecords.length.toLocaleString()} กอง • ${totalActiveSheets.toLocaleString()} แผ่น`
              : `${activeRecords.length.toLocaleString()} stacks • ${totalActiveSheets.toLocaleString()} pcs`}
          </div>
        </div>
      </div>

      {/* 2. Gate Breakdown Cards (FAC03/1, FAC03/2, FAC03/3) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {([1, 2, 3] as const).map((gate) => {
          const g = gateStats[gate];
          const pct =
            g.totalSlots > 0
              ? Math.round((g.occupiedSlots / g.totalSlots) * 100)
              : 0;
          const isSelected = selectedGate === gate;
          return (
            <button
              key={gate}
              type="button"
              onClick={() =>
                setSelectedGate((prev) => (prev === gate ? "ALL" : gate))
              }
              className={`${FIORI_PANEL} p-2.5 sm:p-3 text-left transition-all cursor-pointer ${
                isSelected
                  ? "ring-2 ring-[#0a6ed1] dark:ring-[#38bdf8] border-[#0a6ed1] dark:border-[#38bdf8] bg-[#f4fafe] dark:bg-sky-950/30"
                  : "hover:border-[#0a6ed1]/60 dark:hover:border-[#38bdf8]/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <MapPin
                    size={13}
                    className="text-[#087eaf] dark:text-[#38bdf8] shrink-0"
                  />
                  <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isThai
                      ? `อาคาร 03 ประตู ${gate} (FAC03/${gate})`
                      : `Building 03 Gate ${gate} (FAC03/${gate})`}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                  {g.occupiedSlots}/{g.totalSlots} ({pct}%)
                </span>
              </div>

              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    pct >= 90
                      ? "bg-rose-500"
                      : pct >= 75
                      ? "bg-amber-500"
                      : "bg-[#087eaf]"
                  }`}
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>

              <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10.5px] tabular-nums">
                <div className="rounded-[4px] bg-[#f7f9fb] dark:bg-[#0d1b33] px-2 py-1 border border-[#e5eaee] dark:border-[#1e3a5f]">
                  <div className="text-[#556b82] dark:text-slate-400">
                    {isThai ? "น้ำหนัก" : "Weight"}
                  </div>
                  <div className="font-mono font-bold text-[#1d2d3e] dark:text-slate-100">
                    {(g.totalWeightKg / 1000).toLocaleString(undefined, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 2,
                    })}{" "}
                    {isThai ? "ตัน" : "T"}
                  </div>
                </div>
                <div className="rounded-[4px] bg-[#f7f9fb] dark:bg-[#0d1b33] px-2 py-1 border border-[#e5eaee] dark:border-[#1e3a5f]">
                  <div className="text-[#556b82] dark:text-slate-400">
                    {isThai ? "จำนวน" : "Qty"}
                  </div>
                  <div className="font-mono font-bold text-[#1d2d3e] dark:text-slate-100">
                    {g.totalSheets.toLocaleString()} {isThai ? "แผ่น" : "pcs"}
                  </div>
                </div>
                <div className="rounded-[4px] bg-[#f7f9fb] dark:bg-[#0d1b33] px-2 py-1 border border-[#e5eaee] dark:border-[#1e3a5f]">
                  <div className="text-[#556b82] dark:text-slate-400">
                    {isThai ? "ช่องว่าง" : "Empty"}
                  </div>
                  <div className="font-mono font-bold text-[#107e3e] dark:text-emerald-400">
                    {g.emptySlots} {isThai ? "ช่อง" : "slots"}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Filter Toolbar + Slot Grid */}
      <div className={`${FIORI_PANEL} overflow-hidden`}>
        <div className="px-2.5 py-2 sm:px-3.5 sm:py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0d1b33] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Boxes size={14} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
            <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              {isThai
                ? `ผังพื้นที่จัดเก็บเหล็กแผ่น RM (${filteredSlots.length.toLocaleString()} ช่อง)`
                : `RM Sheet Storage Space Map (${filteredSlots.length.toLocaleString()} slots)`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search
                size={12}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isThai ? "ค้นหาช่อง / Batch / HU..." : "Search slot / Batch / HU..."
                }
                className={`${FIORI_CONTROL_INPUT} pl-7 pr-6 w-[180px] sm:w-[210px]`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <select
              value={String(selectedGate)}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedGate(
                  v === "ALL" ? "ALL" : (Number(v) as 1 | 2 | 3 | 0)
                );
              }}
              className={`${FIORI_CONTROL_INPUT} px-2 font-semibold`}
            >
              <option value="ALL">{isThai ? "ทุกประตู (FAC03)" : "All Gates"}</option>
              <option value="1">{isThai ? "ประตู 1 (FAC03/1)" : "Gate 1 (FAC03/1)"}</option>
              <option value="2">{isThai ? "ประตู 2 (FAC03/2)" : "Gate 2 (FAC03/2)"}</option>
              <option value="3">{isThai ? "ประตู 3 (FAC03/3)" : "Gate 3 (FAC03/3)"}</option>
              {outsideRecords.length > 0 && (
                <option value="0">
                  {isThai ? "นอกช่อง FAC03" : "Outside FAC03"}
                </option>
              )}
            </select>

            <select
              value={occupancyFilter}
              onChange={(e) =>
                setOccupancyFilter(
                  e.target.value as "all" | "occupied" | "empty" | "blocked"
                )
              }
              className={`${FIORI_CONTROL_INPUT} px-2 font-semibold`}
            >
              <option value="all">{isThai ? "สถานะ: ทั้งหมด" : "Status: All"}</option>
              <option value="occupied">{isThai ? "มีสินค้าวางอยู่" : "Occupied"}</option>
              <option value="empty">{isThai ? "ช่องว่าง" : "Empty"}</option>
              <option value="blocked">{isThai ? "มีงาน Block" : "Has Block"}</option>
            </select>

            <button
              type="button"
              onClick={onOpen3DLayout}
              className={FIORI_BTN_SECONDARY}
            >
              <Box size={13} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span>{isThai ? "ดู Layout 3D" : "3D Layout"}</span>
            </button>
          </div>
        </div>

        {/* Selected Slot Detail Drawer */}
        {selectedSlot && (
          <div className="p-2.5 sm:p-3 border-b border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#f4fafe] dark:bg-[#0d1f3a]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#0a6ed1] text-white font-mono text-[11.5px] font-bold">
                  <MapPin size={11} />
                  {selectedSlot.slotCode}
                </span>
                <span className="text-[11.5px] font-semibold text-[#1d2d3e] dark:text-slate-200 tabular-nums">
                  {selectedSlot.records.length > 0
                    ? isThai
                      ? `${selectedSlot.records.length} กอง • ${selectedSlot.totalSheets.toLocaleString()} แผ่น • ${(selectedSlot.totalWeightKg / 1000).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} ตัน${selectedSlot.totalHeightMm > 0 ? ` • สูงรวม ${selectedSlot.totalHeightMm.toLocaleString(undefined, { maximumFractionDigits: 1 })} มม.` : ""}`
                      : `${selectedSlot.records.length} stacks • ${selectedSlot.totalSheets.toLocaleString()} pcs • ${(selectedSlot.totalWeightKg / 1000).toFixed(2)} T`
                    : isThai
                    ? "ช่องว่าง — ยังไม่มีสินค้าจัดเก็บ"
                    : "Empty slot — no active stock"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlotCode(null)}
                className="p-1 rounded-[4px] text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer"
                title={isThai ? "ปิดรายละเอียด" : "Close details"}
              >
                <X size={14} />
              </button>
            </div>

            {selectedSlot.records.length > 0 && (
              <div className="overflow-x-auto rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-white dark:bg-[#0b172a]">
                <table className="w-full text-[11.5px]">
                  <thead>
                    <tr className="bg-[#f7f9fb] dark:bg-[#0d1b33] border-b border-[#e5eaee] dark:border-[#1e3a5f] text-[#556b82] dark:text-slate-400">
                      <th className="text-left px-2.5 py-1.5 font-semibold">Batch / HU</th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">
                        {isThai ? "รายละเอียด" : "Description"}
                      </th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">
                        {isThai ? "ขนาด (หนา×กว้าง×ยาว)" : "Spec"}
                      </th>
                      <th className="text-right px-2.5 py-1.5 font-semibold">
                        {isThai ? "จำนวน (แผ่น)" : "Qty"}
                      </th>
                      <th className="text-right px-2.5 py-1.5 font-semibold">
                        {isThai ? "น้ำหนัก (KG)" : "Weight (KG)"}
                      </th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">
                        {isThai ? "สถานะ" : "Status"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1f5] dark:divide-[#1e3a5f]/60">
                    {selectedSlot.records.map((rec) => (
                      <tr key={rec.id} className="hover:bg-[#f7f9fb] dark:hover:bg-[#10203a]">
                        <td className="px-2.5 py-1.5 font-mono font-bold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap">
                          {rec.batchHu ? (
                            <span className="text-[#4338ca] dark:text-indigo-300">
                              {rec.batchHu}
                            </span>
                          ) : (
                            rec.batch
                          )}
                          {rec.batchHu && rec.batch && rec.batch !== rec.batchHu && (
                            <span className="ml-1 text-[10px] font-normal text-slate-400">
                              ({rec.batch})
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-1.5 text-[#1d2d3e] dark:text-slate-200 max-w-[240px] truncate">
                          {rec.description || "-"}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-[#556b82] dark:text-slate-300 whitespace-nowrap">
                          {rec.certThickness} × {rec.width} × {rec.length}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono font-bold tabular-nums text-right text-[#075985] dark:text-sky-300 whitespace-nowrap">
                          {Number(rec.inboundQty || 0).toLocaleString()}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono font-bold tabular-nums text-right text-[#107e3e] dark:text-emerald-400 whitespace-nowrap">
                          {Number(rec.weightKg || 0).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 3,
                          })}
                        </td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">
                          {rec.isBlocked ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-rose-100 dark:bg-rose-950/60 text-[#bb0000] dark:text-rose-300 font-bold text-[10.5px]">
                              <AlertTriangle size={10} />
                              BLOCK{rec.remark ? ` · ${rec.remark}` : ""}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-emerald-50 dark:bg-emerald-950/50 text-[#107e3e] dark:text-emerald-300 font-semibold text-[10.5px]">
                              {isThai ? "ปกติ" : "OK"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Responsive Slot Cards Grid */}
        <div className="p-2.5 sm:p-3">
          {filteredSlots.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-slate-400">
              <Package size={24} className="mx-auto mb-1.5 opacity-50" />
              {isThai
                ? "ไม่พบช่องจัดเก็บที่ตรงกับเงื่อนไขการค้นหา"
                : "No storage slots match the current filter"}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-1.5 sm:gap-2">
              {filteredSlots.map((slot) => {
                const isOccupied = slot.records.length > 0;
                const isSelected = selectedSlotCode === slot.slotCode;
                return (
                  <button
                    key={slot.slotCode}
                    type="button"
                    onClick={() =>
                      setSelectedSlotCode((prev) =>
                        prev === slot.slotCode ? null : slot.slotCode
                      )
                    }
                    className={`rounded-[5px] p-2 text-left border transition-all cursor-pointer flex flex-col justify-between min-h-[70px] ${
                      isSelected
                        ? "ring-2 ring-[#0a6ed1] dark:ring-[#38bdf8] border-[#0a6ed1] bg-[#e8f4fd] dark:bg-sky-950/50"
                        : slot.hasBlocked
                        ? "border-[#fca5a5] dark:border-rose-800/70 bg-[#fef2f2] dark:bg-rose-950/30 hover:border-[#bb0000]"
                        : isOccupied
                        ? "border-[#b9d9eb] dark:border-sky-800/70 bg-[#f4fafe] dark:bg-sky-950/25 hover:border-[#0a6ed1]"
                        : "border-dashed border-[#cfd8df] dark:border-[#1e3a5f] bg-[#fafbfc] dark:bg-[#091324] hover:border-slate-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-bold text-[#1d2d3e] dark:text-slate-100 truncate">
                        {slot.slotCode}
                      </span>
                      {slot.hasBlocked ? (
                        <span className="px-1 py-0.2 rounded-[3px] bg-rose-600 text-white text-[9px] font-bold leading-tight">
                          BLK
                        </span>
                      ) : isOccupied ? (
                        <span className="px-1 py-0.2 rounded-[3px] bg-[#0a6ed1]/15 text-[#0a6ed1] dark:text-sky-300 font-mono text-[9.5px] font-bold leading-tight">
                          {slot.records.length}
                        </span>
                      ) : null}
                    </div>

                    {isOccupied ? (
                      <div className="mt-1.5 space-y-0.5 tabular-nums">
                        <div className="font-mono text-[11px] font-bold text-[#075985] dark:text-sky-300 leading-tight">
                          {(slot.totalWeightKg / 1000).toLocaleString(undefined, {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 2,
                          })}{" "}
                          <span className="text-[9.5px] font-normal">
                            {isThai ? "ตัน" : "T"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[9.5px] text-[#556b82] dark:text-slate-400 font-mono">
                          <span>
                            {slot.totalSheets.toLocaleString()}{" "}
                            {isThai ? "แผ่น" : "p"}
                          </span>
                          {slot.totalHeightMm > 0 && (
                            <span>
                              {Math.round(slot.totalHeightMm).toLocaleString()}
                              {isThai ? "มม." : "mm"}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                        {isThai ? "ว่าง" : "Empty"}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RmSpaceManagementTab;
