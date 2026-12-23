/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Calculator,
  ClipboardCheck,
  Disc,
  Fuel,
  Scale,
  TrendingUp,
  Truck,
  Wrench,
  Zap,
  RotateCcw,
  FileSpreadsheet,
} from "lucide-react";
import {
  AnnualMovingCostSummary,
  MOVING_GROUP_ORDER,
  MonthlyMovingCostRow,
  MovingExpenseCategoryId,
  MovingScope,
  MovingVehicleGroupId,
  getMovingGroupDisplayMeta,
} from "../utils/movingCostReport";

interface MonthlyMovingCostTabProps {
  summary: AnnualMovingCostSummary;
  selectedYear: number;
  onChangeYear: (year: number) => void;
  selectedMonth: number | "all";
  onChangeMonth: (month: number | "all") => void;
  movingScope: MovingScope;
  onChangeScope: (scope: MovingScope) => void;
  isLoadingAnnualTransfers: boolean;
  isEn: boolean;
  onExportExcel: () => void;
}

const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_KPI_CELL =
  "flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 transition-colors";
const FIORI_LABEL =
  "mb-1 block truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200";
const FIORI_CONTROL_SELECT =
  "h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] !font-medium !leading-none text-[#1d2d3e] transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const FIORI_CONTROL_SELECT_COMPACT =
  "h-[28px] rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[12px] !font-semibold !leading-none text-[#1d2d3e] transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const FIORI_SEGMENT_GROUP =
  "inline-flex h-[34px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:divide-[#1e3a5f]";
const FIORI_SEGMENT_GROUP_COMPACT =
  "inline-flex h-[28px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:divide-[#1e3a5f]";
const FIORI_SEGMENT_ITEM_BASE =
  "inline-flex items-center justify-center px-2.5 !text-[12px] !font-semibold !leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#087eaf] dark:focus-visible:ring-[#38bdf8]";
const FIORI_SEGMENT_ITEM_ACTIVE =
  "bg-[#087eaf] text-white dark:bg-[#087eaf] dark:text-white";
const FIORI_SEGMENT_ITEM_INACTIVE =
  "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]";
const FIORI_BTN_COMPACT_SECONDARY =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";

type ViewDimension = "fleet" | "category";

const EXPENSE_CATEGORIES: {
  id: MovingExpenseCategoryId;
  thLabel: string;
  enLabel: string;
  thShort: string;
  enShort: string;
  barClass: string;
  swatchClass: string;
  valueTextClass: string;
  iconColorClass: string;
}[] = [
  {
    id: "repair",
    thLabel: "ค่าซ่อมบำรุง (ใบแจ้งซ่อม)",
    enLabel: "Repair & Maintenance",
    thShort: "ค่าซ่อม",
    enShort: "Repair",
    barClass: "bg-[#087eaf] dark:bg-[#38bdf8]",
    swatchClass: "bg-[#087eaf] dark:bg-[#38bdf8]",
    valueTextClass: "text-[#087eaf] dark:text-[#38bdf8]",
    iconColorClass: "text-[#087eaf] dark:text-[#38bdf8]",
  },
  {
    id: "pm",
    thLabel: "ค่าบำรุงรักษาตามรอบ (PM)",
    enLabel: "Preventive Maintenance (PM)",
    thShort: "ค่า PM",
    enShort: "PM",
    barClass: "bg-[#107e3e] dark:bg-emerald-400",
    swatchClass: "bg-[#107e3e] dark:bg-emerald-400",
    valueTextClass: "text-[#107e3e] dark:text-emerald-400",
    iconColorClass: "text-[#107e3e] dark:text-emerald-400",
  },
  {
    id: "fuel",
    thLabel: "ค่าน้ำมัน / ไฟฟ้า EV",
    enLabel: "Fuel & EV Energy",
    thShort: "น้ำมัน/ไฟฟ้า",
    enShort: "Energy",
    barClass: "bg-[#d97706] dark:bg-amber-400",
    swatchClass: "bg-[#d97706] dark:bg-amber-400",
    valueTextClass: "text-[#c66900] dark:text-amber-400",
    iconColorClass: "text-[#d97706] dark:text-amber-400",
  },
  {
    id: "tire",
    thLabel: "ค่ายาง (เบิกเปลี่ยน)",
    enLabel: "Tire Replacement",
    thShort: "ค่ายาง",
    enShort: "Tires",
    barClass: "bg-[#6d28d9] dark:bg-violet-400",
    swatchClass: "bg-[#6d28d9] dark:bg-violet-400",
    valueTextClass: "text-[#6d28d9] dark:text-violet-400",
    iconColorClass: "text-[#6d28d9] dark:text-violet-400",
  },
];

function formatNumber(n: number, decimals = 0): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatCurrency(n: number): string {
  return `฿${formatNumber(Math.round(n), 0)}`;
}

function formatRate(rate: number | null): string {
  if (rate === null || !isFinite(rate)) return "—";
  return formatNumber(rate, 2);
}

interface VarianceMetric {
  diff: number | null;
  pct: number | null;
  direction: "up" | "down" | "same" | "na";
}

function computeVariance(prevVal: number | null, currVal: number | null): VarianceMetric {
  if (
    prevVal === null ||
    currVal === null ||
    !isFinite(prevVal) ||
    !isFinite(currVal)
  ) {
    return { diff: null, pct: null, direction: "na" };
  }
  const diff = currVal - prevVal;
  if (Math.abs(diff) < 0.005) {
    return { diff: 0, pct: prevVal > 0 ? 0 : null, direction: "same" };
  }
  const pct = prevVal > 0 ? (diff / prevVal) * 100 : null;
  return {
    diff,
    pct,
    direction: diff > 0 ? "up" : "down",
  };
}

export function MonthlyMovingCostTab({
  summary,
  selectedYear,
  onChangeYear,
  selectedMonth,
  onChangeMonth,
  movingScope,
  onChangeScope,
  isLoadingAnnualTransfers,
  isEn,
  onExportExcel,
}: MonthlyMovingCostTabProps) {
  // Determine sensible default Current vs Previous month pair
  const defaultMonthPair = useMemo(() => {
    const now = new Date();
    const realCurrentMonth =
      selectedYear === now.getFullYear() ? now.getMonth() + 1 : 12;

    if (typeof selectedMonth === "number") {
      const curr = selectedMonth;
      const prev = curr > 1 ? curr - 1 : 1;
      return { prev, curr };
    }

    const activeMonths = summary.months
      .filter((m) => m.hasAnyData)
      .map((m) => m.monthIndex);

    if (activeMonths.length >= 2) {
      const curr = activeMonths[activeMonths.length - 1];
      const prev = activeMonths[activeMonths.length - 2];
      return { prev, curr };
    }
    if (activeMonths.length === 1) {
      const curr = activeMonths[0];
      const prev = curr > 1 ? curr - 1 : Math.min(12, curr + 1);
      return { prev, curr };
    }

    const curr = realCurrentMonth;
    const prev = curr > 1 ? curr - 1 : 1;
    return { prev, curr };
  }, [summary.months, selectedMonth, selectedYear]);

  const [comparePrevMonth, setComparePrevMonth] = useState<number>(
    () => defaultMonthPair.prev
  );
  const [compareCurrMonth, setCompareCurrMonth] = useState<number>(
    () => defaultMonthPair.curr
  );
  const [momViewMode, setMomViewMode] = useState<ViewDimension>("category");
  const [breakdownViewMode, setBreakdownViewMode] = useState<ViewDimension>("fleet");
  const [chartViewMode, setChartViewMode] = useState<ViewDimension>("category");
  const [matrixViewMode, setMatrixViewMode] = useState<ViewDimension>("category");

  // Sync comparison pair when user clicks/selects a specific month or changes year
  useEffect(() => {
    setComparePrevMonth(defaultMonthPair.prev);
    setCompareCurrMonth(defaultMonthPair.curr);
  }, [defaultMonthPair.prev, defaultMonthPair.curr]);

  const prevMonthRow: MonthlyMovingCostRow = useMemo(() => {
    return (
      summary.months.find((m) => m.monthIndex === comparePrevMonth) ||
      summary.months[0]
    );
  }, [summary.months, comparePrevMonth]);

  const currMonthRow: MonthlyMovingCostRow = useMemo(() => {
    return (
      summary.months.find((m) => m.monthIndex === compareCurrMonth) ||
      summary.months[summary.months.length - 1]
    );
  }, [summary.months, compareCurrMonth]);

  const activePeriod = useMemo(() => {
    if (selectedMonth === "all") {
      return {
        label: isEn
          ? `Full Year ${selectedYear} (Jan – Dec)`
          : `ทั้งปี ${selectedYear + 543} (${selectedYear})`,
        shortLabel: isEn ? `FY ${selectedYear}` : `ทั้งปี ${selectedYear + 543}`,
        tripsCount: summary.annual.tripsCount,
        fgTon: summary.annual.fgTon,
        rmTon: summary.annual.rmTon,
        scopedTon: summary.annual.scopedTon,
        groups: summary.annual.groups,
        totalRepairCost: summary.annual.totalRepairCost,
        totalPmCost: summary.annual.totalPmCost,
        totalRepairPmCost: summary.annual.totalRepairPmCost,
        totalFuelCost: summary.annual.totalFuelCost,
        totalTireCost: summary.annual.totalTireCost,
        totalCost: summary.annual.totalCost,
        repairCostPerTon: summary.annual.repairCostPerTon,
        pmCostPerTon: summary.annual.pmCostPerTon,
        repairPmCostPerTon: summary.annual.repairPmCostPerTon,
        fuelCostPerTon: summary.annual.fuelCostPerTon,
        tireCostPerTon: summary.annual.tireCostPerTon,
        totalCostPerTon: summary.annual.totalCostPerTon,
        categoryShares: summary.annual.categoryShares,
      };
    }
    const found = summary.months.find((m) => m.monthIndex === selectedMonth);
    if (!found) {
      return {
        label: isEn ? `Year ${selectedYear}` : `ปี ${selectedYear + 543}`,
        shortLabel: String(selectedYear),
        tripsCount: 0,
        fgTon: 0,
        rmTon: 0,
        scopedTon: 0,
        groups: summary.annual.groups,
        totalRepairCost: 0,
        totalPmCost: 0,
        totalRepairPmCost: 0,
        totalFuelCost: 0,
        totalTireCost: 0,
        totalCost: 0,
        repairCostPerTon: null,
        pmCostPerTon: null,
        repairPmCostPerTon: null,
        fuelCostPerTon: null,
        tireCostPerTon: null,
        totalCostPerTon: null,
        categoryShares: { repairPct: 0, pmPct: 0, fuelPct: 0, tirePct: 0 },
      };
    }
    return {
      label: isEn
        ? `${found.enFull} ${selectedYear}`
        : `${found.thFull} ${selectedYear + 543} (${selectedYear})`,
      shortLabel: isEn ? `${found.enShort} ${selectedYear}` : `${found.thShort} ${selectedYear + 543}`,
      tripsCount: found.tripsCount,
      fgTon: found.fgTon,
      rmTon: found.rmTon,
      scopedTon: found.scopedTon,
      groups: found.groups,
      totalRepairCost: found.totalRepairCost,
      totalPmCost: found.totalPmCost,
      totalRepairPmCost: found.totalRepairPmCost,
      totalFuelCost: found.totalFuelCost,
      totalTireCost: found.totalTireCost,
      totalCost: found.totalCost,
      repairCostPerTon: found.repairCostPerTon,
      pmCostPerTon: found.pmCostPerTon,
      repairPmCostPerTon: found.repairPmCostPerTon,
      fuelCostPerTon: found.fuelCostPerTon,
      tireCostPerTon: found.tireCostPerTon,
      totalCostPerTon: found.totalCostPerTon,
      categoryShares: found.categoryShares,
    };
  }, [summary, selectedMonth, selectedYear, isEn]);

  const scopeLabel = useMemo(() => {
    if (movingScope === "fg") return isEn ? "FG Only" : "เฉพาะ FG";
    if (movingScope === "rm") return isEn ? "RM Only" : "เฉพาะ RM";
    return isEn ? "All (FG + RM)" : "ทั้งหมด (FG + RM)";
  }, [movingScope, isEn]);

  // Top cost driver among active fleet groups
  const topDriver = useMemo(() => {
    const candidates: MovingVehicleGroupId[] = ["tt_sc", "fl", "ttl", "unassigned"];
    let bestId: MovingVehicleGroupId | null = null;
    let bestCost = 0;
    for (const gid of candidates) {
      const c = activePeriod.groups[gid]?.totalCost || 0;
      if (c > bestCost) {
        bestCost = c;
        bestId = gid;
      }
    }
    if (!bestId || bestCost <= 0) return null;
    return {
      groupId: bestId,
      meta: getMovingGroupDisplayMeta(bestId, summary.fleetCounts, isEn),
      bucket: activePeriod.groups[bestId],
    };
  }, [activePeriod.groups, summary.fleetCounts, isEn]);

  // Visible rows for Table 1: always 4 core groups + conditional Unassigned if > 0
  const visibleGroupIds = useMemo<MovingVehicleGroupId[]>(() => {
    const base = [...MOVING_GROUP_ORDER];
    if ((activePeriod.groups.unassigned?.totalCost || 0) > 0) {
      base.push("unassigned");
    }
    return base;
  }, [activePeriod.groups.unassigned]);

  // Visible rows for MoM Comparison Table: 4 core groups + conditional Unassigned if > 0 in either compared month
  const momVisibleGroupIds = useMemo<MovingVehicleGroupId[]>(() => {
    const base = [...MOVING_GROUP_ORDER];
    if (
      (prevMonthRow.groups.unassigned?.totalCost || 0) > 0 ||
      (currMonthRow.groups.unassigned?.totalCost || 0) > 0
    ) {
      base.push("unassigned");
    }
    return base;
  }, [prevMonthRow.groups.unassigned, currMonthRow.groups.unassigned]);

  const showUnassignedColInMonthly = useMemo(() => {
    return summary.months.some((m) => (m.groups.unassigned?.totalCost || 0) > 0);
  }, [summary.months]);

  // Max monthly Baht/Ton for chart scale
  const maxChartRate = useMemo(() => {
    const rates = summary.months
      .map((m) => m.totalCostPerTon || 0)
      .filter((v) => isFinite(v) && v > 0);
    return rates.length > 0 ? Math.max(...rates) : 0;
  }, [summary.months]);

  const activeMonthsCount = useMemo(
    () => summary.months.filter((m) => m.hasAnyData).length,
    [summary.months]
  );

  // MoM Headline variances (Previous Month vs Current Month)
  const momSummary = useMemo(() => {
    return {
      rateVar: computeVariance(
        prevMonthRow.totalCostPerTon,
        currMonthRow.totalCostPerTon
      ),
      costVar: computeVariance(prevMonthRow.totalCost, currMonthRow.totalCost),
      tonVar: computeVariance(prevMonthRow.scopedTon, currMonthRow.scopedTon),
      repairRateVar: computeVariance(
        prevMonthRow.repairCostPerTon,
        currMonthRow.repairCostPerTon
      ),
      pmRateVar: computeVariance(
        prevMonthRow.pmCostPerTon,
        currMonthRow.pmCostPerTon
      ),
      fuelRateVar: computeVariance(
        prevMonthRow.fuelCostPerTon,
        currMonthRow.fuelCostPerTon
      ),
      tireRateVar: computeVariance(
        prevMonthRow.tireCostPerTon,
        currMonthRow.tireCostPerTon
      ),
    };
  }, [prevMonthRow, currMonthRow]);

  // 4-Category structured rows for KPI strip, MoM table, and Breakdown table
  const getCategoryValues = (
    source: {
      totalRepairCost: number;
      totalPmCost: number;
      totalFuelCost: number;
      totalTireCost: number;
      repairCostPerTon: number | null;
      pmCostPerTon: number | null;
      fuelCostPerTon: number | null;
      tireCostPerTon: number | null;
      categoryShares: {
        repairPct: number;
        pmPct: number;
        fuelPct: number;
        tirePct: number;
      };
      groups: MonthlyMovingCostRow["groups"];
    },
    catId: MovingExpenseCategoryId
  ) => {
    switch (catId) {
      case "repair":
        return {
          cost: source.totalRepairCost,
          rate: source.repairCostPerTon,
          sharePct: source.categoryShares.repairPct,
          ttScCost: source.groups.tt_sc.repairCost,
          flCost: source.groups.fl.repairCost,
          ttlCost: source.groups.ttl.repairCost,
          otherCost: source.groups.unassigned.repairCost,
        };
      case "pm":
        return {
          cost: source.totalPmCost,
          rate: source.pmCostPerTon,
          sharePct: source.categoryShares.pmPct,
          ttScCost: source.groups.tt_sc.pmCost,
          flCost: source.groups.fl.pmCost,
          ttlCost: source.groups.ttl.pmCost,
          otherCost: source.groups.unassigned.pmCost,
        };
      case "fuel":
        return {
          cost: source.totalFuelCost,
          rate: source.fuelCostPerTon,
          sharePct: source.categoryShares.fuelPct,
          ttScCost: source.groups.tt_sc.fuelCost,
          flCost: source.groups.fl.fuelCost,
          ttlCost: source.groups.ttl.fuelCost,
          otherCost: source.groups.unassigned.fuelCost,
        };
      case "tire":
        return {
          cost: source.totalTireCost,
          rate: source.tireCostPerTon,
          sharePct: source.categoryShares.tirePct,
          ttScCost: source.groups.tt_sc.tireCost,
          flCost: source.groups.fl.tireCost,
          ttlCost: source.groups.ttl.tireCost,
          otherCost: source.groups.unassigned.tireCost,
        };
    }
  };

  const renderCategoryIcon = (catId: MovingExpenseCategoryId, className: string) => {
    switch (catId) {
      case "repair":
        return <Wrench size={13} className={`shrink-0 ${className}`} />;
      case "pm":
        return <ClipboardCheck size={13} className={`shrink-0 ${className}`} />;
      case "fuel":
        return <Fuel size={13} className={`shrink-0 ${className}`} />;
      case "tire":
        return <Disc size={13} className={`shrink-0 ${className}`} />;
    }
  };

  // Helper to render semantic MoM delta text (for cost metrics, decrease is green/favorable, increase is red/unfavorable; for tonnage, increase is green)
  const renderVarianceText = (
    v: VarianceMetric,
    formatDiffFn: (absVal: number) => string,
    invertPolarity = false
  ) => {
    if (v.direction === "na" || v.diff === null) {
      return <span className="text-[#94a3b8] dark:text-slate-500">—</span>;
    }
    if (v.direction === "same") {
      return (
        <span className="text-[#556b82] dark:text-slate-400">
          0 ({isEn ? "No change" : "คงที่"})
        </span>
      );
    }
    const isUp = v.direction === "up";
    const isGood = invertPolarity ? isUp : !isUp;
    const colorClass = isGood
      ? "text-[#107e3e] dark:text-emerald-400"
      : "text-[#bb0000] dark:text-rose-400";
    const sign = isUp ? "+" : "-";
    const arrow = isUp ? "▲" : "▼";
    const pctText =
      v.pct !== null && isFinite(v.pct)
        ? ` (${sign}${Math.abs(v.pct).toFixed(1)}%)`
        : "";

    return (
      <span className={`font-semibold tabular-nums ${colorClass}`}>
        {arrow} {sign}
        {formatDiffFn(Math.abs(v.diff))}
        {pctText}
      </span>
    );
  };

  return (
    <div className="space-y-3">
      {/* ===================================================================== */}
      {/* 1. Monthly Moving Cost Filter Bar                                     */}
      {/* ===================================================================== */}
      <section className={`${FIORI_PANEL} print:hidden`}>
        <div className="p-3 sm:p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-2.5">
            <div className="flex flex-wrap items-end gap-2.5">
              {/* Year Selector */}
              <div className="w-[144px]">
                <label className={FIORI_LABEL} htmlFor="moving-cost-year">
                  {isEn ? "Report Year" : "ปีรายงาน"}
                </label>
                <select
                  id="moving-cost-year"
                  value={selectedYear}
                  onChange={(e) => onChangeYear(Number(e.target.value))}
                  className={FIORI_CONTROL_SELECT}
                >
                  {summary.availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {isEn ? `${yr}` : `พ.ศ. ${yr + 543} (${yr})`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Month Focus Selector */}
              <div className="w-[172px]">
                <label className={FIORI_LABEL} htmlFor="moving-cost-month">
                  {isEn ? "Focus Period" : "เจาะลึกงวดเดือน"}
                </label>
                <select
                  id="moving-cost-month"
                  value={selectedMonth}
                  onChange={(e) =>
                    onChangeMonth(e.target.value === "all" ? "all" : Number(e.target.value))
                  }
                  className={FIORI_CONTROL_SELECT}
                >
                  <option value="all">
                    {isEn ? "Full Year (12 Months)" : "ทั้งปี 12 เดือน (YTD)"}
                  </option>
                  {summary.months.map((m) => (
                    <option key={m.monthIndex} value={m.monthIndex}>
                      {isEn
                        ? `${m.enFull}${m.hasAnyData ? "" : " (No data)"}`
                        : `${m.thFull}${m.hasAnyData ? "" : " (ไม่มีข้อมูล)"}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Moving Tonnage Scope Toggle (FG + RM / FG / RM) */}
              <div className="flex flex-col">
                <span className={FIORI_LABEL}>
                  {isEn ? "Moving Weight Scope" : "ขอบเขตน้ำหนักย้ายงาน (ตัวหาร)"}
                </span>
                <div
                  className={FIORI_SEGMENT_GROUP}
                  role="group"
                  aria-label="Moving weight scope"
                >
                  {(
                    [
                      { id: "all", label: isEn ? "All (FG+RM)" : "ทั้งหมด (FG+RM)" },
                      { id: "fg", label: isEn ? "FG Only" : "เฉพาะ FG" },
                      { id: "rm", label: isEn ? "RM Only" : "เฉพาะ RM" },
                    ] as { id: MovingScope; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChangeScope(item.id)}
                      className={`${FIORI_SEGMENT_ITEM_BASE} ${
                        movingScope === item.id
                          ? FIORI_SEGMENT_ITEM_ACTIVE
                          : FIORI_SEGMENT_ITEM_INACTIVE
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Action Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {selectedMonth !== "all" && (
                <button
                  type="button"
                  onClick={() => onChangeMonth("all")}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  <RotateCcw size={12} className="shrink-0" />
                  <span>{isEn ? "Show Full Year" : "ดูสรุปทั้งปี"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onExportExcel}
                disabled={isLoadingAnnualTransfers}
                className={FIORI_BTN_COMPACT_SECONDARY}
                title={
                  isEn
                    ? "Export report including Monthly Moving Cost sheets"
                    : "ส่งออก Excel พร้อมชีตสรุปรายเดือน (บาท/ตัน)"
                }
              >
                <FileSpreadsheet size={12.5} className="shrink-0" />
                <span>{isEn ? "Export Excel" : "ส่งออก Excel"}</span>
              </button>
            </div>
          </div>

          {/* Formula Reference Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5eaee] pt-2 text-[11.5px] text-[#6a6d70] dark:border-[#1e3a5f] dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {isEn ? "Formula:" : "สูตรคำนวณ:"}
                </strong>{" "}
                {isEn
                  ? "(Repair + PM + Fuel + Tires) ÷ Total Moving Weight (Ton) = THB / Ton"
                  : "(ค่าซ่อมใบแจ้งซ่อม + ค่า PM + ค่าน้ำมัน + ค่ายาง) ÷ น้ำหนักย้ายรวมของงวดนั้น (ตัน) = บาท/ตัน"}
              </span>
            </div>
            <span className="tabular-nums">
              {isLoadingAnnualTransfers
                ? isEn
                  ? "Loading full-year tonnage…"
                  : "กำลังโหลดน้ำหนักงานย้ายทั้งปี…"
                : isEn
                ? `${activeMonthsCount}/12 active months · Scope: ${scopeLabel}`
                : `มีข้อมูล ${activeMonthsCount}/12 เดือน · ขอบเขต: ${scopeLabel}`}
            </span>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. 4-Column Compact KPI Strip                                         */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className="grid grid-cols-2 bg-white lg:grid-cols-4 dark:bg-[#111e38] [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0">
          {/* KPI 1: Moving Cost / Ton (Primary Highlight) */}
          <div className={`${FIORI_KPI_CELL} bg-[#f4fafe] dark:bg-[#0e223d]`}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#075985] dark:text-[#7dd3fc]">
                {isEn ? "Moving Cost per Ton" : "ต้นทุน Moving เฉลี่ย"}
              </span>
              <Calculator size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                {isLoadingAnnualTransfers ? "…" : formatRate(activePeriod.totalCostPerTon)}
              </span>
              <span className="text-[11.5px] font-medium text-[#556b82] dark:text-slate-300">
                {isEn ? "THB/Ton" : "บาท/ตัน"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#556b82] dark:text-slate-400 tabular-nums">
              <span className="truncate">{activePeriod.shortLabel}</span>
              <span className="shrink-0">{scopeLabel}</span>
            </div>
          </div>

          {/* KPI 2: Total Moving Cost */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Total Moving Cost" : "ค่าใช้จ่าย Moving รวม"}
              </span>
              <TrendingUp size={13} className="shrink-0 text-[#c66900] dark:text-amber-400" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {isLoadingAnnualTransfers ? "…" : formatCurrency(activePeriod.totalCost)}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">
                {isEn ? "Rep+PM" : "ซ่อม+PM"} {formatCurrency(activePeriod.totalRepairPmCost)}
              </span>
              <span className="shrink-0">
                {isEn ? "Fuel" : "น้ำมัน"} {formatCurrency(activePeriod.totalFuelCost)}
              </span>
            </div>
          </div>

          {/* KPI 3: Total Moving Weight (Denominator) */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Total Moving Weight" : "น้ำหนักการย้ายรวม"}
              </span>
              <Scale size={13} className="shrink-0 text-[#107e3e] dark:text-emerald-400" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#107e3e] dark:text-emerald-400">
                {isLoadingAnnualTransfers ? "…" : formatNumber(activePeriod.scopedTon, 2)}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Ton" : "ตัน"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">
                {formatNumber(activePeriod.tripsCount)} {isEn ? "trips" : "เที่ยว"}
              </span>
              <span className="shrink-0">
                FG {formatNumber(activePeriod.fgTon, 0)} · RM {formatNumber(activePeriod.rmTon, 0)} t
              </span>
            </div>
          </div>

          {/* KPI 4: Highest Cost Fleet Group */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Primary Cost Driver" : "กลุ่มรถต้นทุนสูงสุด"}
              </span>
              <Truck size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#1d2d3e] dark:text-white truncate">
                {isLoadingAnnualTransfers
                  ? "…"
                  : topDriver
                  ? topDriver.meta.codeTag
                  : "—"}
              </span>
              {topDriver && !isLoadingAnnualTransfers && (
                <span className="text-[11.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8] tabular-nums">
                  {formatRate(topDriver.bucket.costPerTon)} {isEn ? "฿/t" : "บ./ตัน"}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">
                {topDriver
                  ? `${topDriver.bucket.sharePct.toFixed(1)}% ${isEn ? "of cost" : "ของต้นทุนรวม"}`
                  : isEn
                  ? "No costs recorded"
                  : "ยังไม่มีรายการค่าใช้จ่าย"}
              </span>
              <span className="shrink-0">
                {isEn ? "Tires" : "ยาง"} {formatCurrency(activePeriod.totalTireCost)}
              </span>
            </div>
          </div>
        </div>

        {/* Flush 4-Category Cost per Ton Sub-Strip (Repair / PM / Fuel / Tires) */}
        <div className="border-t border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="grid grid-cols-2 lg:grid-cols-4 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0">
            {EXPENSE_CATEGORIES.map((cat) => {
              const vals = getCategoryValues(activePeriod, cat.id);
              return (
                <div key={cat.id} className={FIORI_KPI_CELL}>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#556b82] dark:text-slate-300">
                      {isEn ? `${cat.enShort} / Ton` : `${cat.thShort} (บาท/ตัน)`}
                    </span>
                    {renderCategoryIcon(cat.id, cat.iconColorClass)}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className={`tabular-nums text-[17px] font-bold leading-tight ${cat.valueTextClass}`}>
                      {isLoadingAnnualTransfers ? "…" : formatRate(vals.rate)}
                    </span>
                    <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                      {isEn ? "THB/t" : "บ./ตัน"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                    <span className="truncate">{formatCurrency(vals.cost)}</span>
                    <span className="shrink-0 font-semibold">
                      {activePeriod.totalCost > 0 ? `${vals.sharePct.toFixed(1)}%` : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2B. Month-over-Month (MoM) Comparison: Previous vs Current Month      */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex items-center gap-2">
            <ArrowLeftRight size={15} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            <div>
              <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                {isEn
                  ? `Month-over-Month (MoM) Moving Cost Comparison — ${prevMonthRow.enFull} vs ${currMonthRow.enFull} ${selectedYear}`
                  : `เปรียบเทียบต้นทุน Moving เดือนที่ผ่านมา vs เดือนปัจจุบัน — ${prevMonthRow.thFull} เทียบกับ ${currMonthRow.thFull} ${selectedYear + 543}`}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                {isEn
                  ? "Compares Moving Cost per Ton (THB/t), total expenditure, and tonnage between any two months."
                  : "วิเคราะห์การเปลี่ยนแปลงต้นทุน (บาท/ตัน), ค่าใช้จ่ายรวม และน้ำหนักการย้าย ระหว่างเดือนก่อนหน้ากับเดือนปัจจุบัน"}
              </p>
            </div>
          </div>

          {/* Month Pair Selectors + Dimension Toggle */}
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className={FIORI_SEGMENT_GROUP_COMPACT} role="group" aria-label="MoM comparison mode">
              <button
                type="button"
                onClick={() => setMomViewMode("category")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  momViewMode === "category"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "4 Expense Categories" : "4 หมวดค่าใช้จ่าย"}
              </button>
              <button
                type="button"
                onClick={() => setMomViewMode("fleet")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  momViewMode === "fleet"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "Fleet Groups" : "กลุ่มรถ"}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="mom-prev-month"
                className="text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300 whitespace-nowrap"
              >
                {isEn ? "Previous:" : "เดือนก่อนหน้า:"}
              </label>
              <select
                id="mom-prev-month"
                value={comparePrevMonth}
                onChange={(e) => setComparePrevMonth(Number(e.target.value))}
                className={FIORI_CONTROL_SELECT_COMPACT}
              >
                {summary.months.map((m) => (
                  <option key={m.monthIndex} value={m.monthIndex}>
                    {isEn ? m.enFull : m.thFull}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-[11.5px] font-bold text-[#6a6d70] dark:text-slate-400">vs</span>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="mom-curr-month"
                className="text-[11.5px] font-semibold text-[#075985] dark:text-[#7dd3fc] whitespace-nowrap"
              >
                {isEn ? "Current:" : "เดือนปัจจุบัน:"}
              </label>
              <select
                id="mom-curr-month"
                value={compareCurrMonth}
                onChange={(e) => setCompareCurrMonth(Number(e.target.value))}
                className={FIORI_CONTROL_SELECT_COMPACT}
              >
                {summary.months.map((m) => (
                  <option key={m.monthIndex} value={m.monthIndex}>
                    {isEn ? m.enFull : m.thFull}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 4-Column MoM Variance Summary Strip */}
        <div className="grid grid-cols-2 border-b border-[#d9e0e5] bg-white lg:grid-cols-4 dark:border-[#1e3a5f] dark:bg-[#111e38] [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0">
          {/* MoM 1: Cost per Ton Delta */}
          <div className={FIORI_KPI_CELL}>
            <div className="text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
              {isEn ? "Moving Rate (THB/Ton)" : "อัตราต้นทุน Moving (บาท/ตัน)"}
            </div>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span className="text-[13px] font-medium text-[#6a6d70] dark:text-slate-400">
                {formatRate(prevMonthRow.totalCostPerTon)}
              </span>
              <span className="text-[11px] text-[#94a3b8]">→</span>
              <span className="text-[16px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                {formatRate(currMonthRow.totalCostPerTon)}
              </span>
            </div>
            <div className="mt-1 text-[11.5px]">
              {renderVarianceText(momSummary.rateVar, (v) => `${formatNumber(v, 2)}`, false)}
            </div>
          </div>

          {/* MoM 2: Total Moving Cost Delta */}
          <div className={FIORI_KPI_CELL}>
            <div className="text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
              {isEn ? "Total Moving Cost (THB)" : "ค่าใช้จ่าย Moving รวม (บาท)"}
            </div>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span className="text-[13px] font-medium text-[#6a6d70] dark:text-slate-400">
                {formatCurrency(prevMonthRow.totalCost)}
              </span>
              <span className="text-[11px] text-[#94a3b8]">→</span>
              <span className="text-[16px] font-bold text-[#1d2d3e] dark:text-white">
                {formatCurrency(currMonthRow.totalCost)}
              </span>
            </div>
            <div className="mt-1 text-[11.5px]">
              {renderVarianceText(momSummary.costVar, (v) => formatCurrency(v), false)}
            </div>
          </div>

          {/* MoM 3: Moving Weight (Ton) Delta */}
          <div className={FIORI_KPI_CELL}>
            <div className="text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
              {isEn ? "Moving Weight (Ton)" : "น้ำหนักการย้ายรวม (ตัน)"}
            </div>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span className="text-[13px] font-medium text-[#6a6d70] dark:text-slate-400">
                {formatNumber(prevMonthRow.scopedTon, 2)}
              </span>
              <span className="text-[11px] text-[#94a3b8]">→</span>
              <span className="text-[16px] font-bold text-[#107e3e] dark:text-emerald-400">
                {formatNumber(currMonthRow.scopedTon, 2)}
              </span>
            </div>
            <div className="mt-1 text-[11.5px]">
              {renderVarianceText(
                momSummary.tonVar,
                (v) => `${formatNumber(v, 2)} ${isEn ? "t" : "ตัน"}`,
                true
              )}
            </div>
          </div>

          {/* MoM 4: 4-Category Rate Shift (THB/Ton) */}
          <div className={FIORI_KPI_CELL}>
            <div className="text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
              {isEn ? "4-Category Rate Shift (฿/t)" : "ส่วนต่าง 4 หมวด (บาท/ตัน)"}
            </div>
            <div className="mt-1 space-y-0.5 text-[11px] tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Repair:" : "ซ่อม:"}
                </span>
                {renderVarianceText(momSummary.repairRateVar, (v) => formatNumber(v, 2), false)}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6a6d70] dark:text-slate-400">PM:</span>
                {renderVarianceText(momSummary.pmRateVar, (v) => formatNumber(v, 2), false)}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Fuel:" : "น้ำมัน:"}
                </span>
                {renderVarianceText(momSummary.fuelRateVar, (v) => formatNumber(v, 2), false)}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Tires:" : "ยาง:"}
                </span>
                {renderVarianceText(momSummary.tireRateVar, (v) => formatNumber(v, 2), false)}
              </div>
            </div>
          </div>
        </div>

        {/* MoM Comparison Table (4 Expense Categories OR 4 Fleet Categories) */}
        <div className="overflow-x-auto">
          <table className="ts-stats-table w-full min-w-[820px] border-collapse text-[12.5px]">
            <colgroup>
              <col className="w-[32%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
            </colgroup>
            <thead>
              <tr>
                <th className="ts-left text-left">
                  {momViewMode === "category"
                    ? isEn
                      ? "Expense Category"
                      : "หมวดค่าใช้จ่าย (4 หมวด)"
                    : isEn
                    ? "Fleet Category"
                    : "ชนิดรถ (กลุ่มฟลีท)"}
                </th>
                <th className="ts-right text-right">
                  {isEn
                    ? `Cost ${prevMonthRow.enShort} (฿)`
                    : `ค่าใช้จ่าย ${prevMonthRow.thShort} (฿)`}
                </th>
                <th className="ts-right text-right">
                  {isEn
                    ? `Cost ${currMonthRow.enShort} (฿)`
                    : `ค่าใช้จ่าย ${currMonthRow.thShort} (฿)`}
                </th>
                <th className="ts-right text-right">
                  {isEn
                    ? `${prevMonthRow.enShort} (฿/Ton)`
                    : `${prevMonthRow.thShort} (บาท/ตัน)`}
                </th>
                <th className="ts-right text-right">
                  {isEn
                    ? `${currMonthRow.enShort} (฿/Ton)`
                    : `${currMonthRow.thShort} (บาท/ตัน)`}
                </th>
                <th className="ts-right text-right">
                  {isEn ? "Diff (฿/Ton)" : "ส่วนต่าง (บาท/ตัน)"}
                </th>
                <th className="ts-right text-right">
                  {isEn ? "Change (%)" : "เปลี่ยนแปลง (%)"}
                </th>
              </tr>
            </thead>
            <tbody>
              {momViewMode === "category"
                ? EXPENSE_CATEGORIES.map((cat, idx) => {
                    const prevV = getCategoryValues(prevMonthRow, cat.id);
                    const currV = getCategoryValues(currMonthRow, cat.id);
                    const v = computeVariance(prevV.rate, currV.rate);
                    const isUp = v.direction === "up";
                    const isDown = v.direction === "down";
                    const deltaColor = isDown
                      ? "text-[#107e3e] dark:text-emerald-400"
                      : isUp
                      ? "text-[#bb0000] dark:text-rose-400"
                      : "text-[#556b82] dark:text-slate-400";

                    return (
                      <tr key={cat.id}>
                        <td className="ts-left text-left">
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                              {idx + 1}.
                            </span>
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${cat.swatchClass}`} />
                            <span className="font-semibold text-[#1d2d3e] dark:text-white">
                              {isEn ? cat.enLabel : cat.thLabel}
                            </span>
                          </div>
                        </td>
                        <td className="ts-right text-right tabular-nums text-[#556b82] dark:text-slate-300">
                          {formatCurrency(prevV.cost)}
                        </td>
                        <td className="ts-right text-right tabular-nums font-medium text-[#1d2d3e] dark:text-white">
                          {formatCurrency(currV.cost)}
                        </td>
                        <td className="ts-right text-right tabular-nums text-[#556b82] dark:text-slate-300">
                          {formatRate(prevV.rate)}
                        </td>
                        <td className={`ts-right text-right tabular-nums font-bold ${cat.valueTextClass}`}>
                          {formatRate(currV.rate)}
                        </td>
                        <td className={`ts-right text-right tabular-nums font-semibold ${deltaColor}`}>
                          {v.diff === null
                            ? "—"
                            : v.direction === "same"
                            ? "0.00"
                            : `${isUp ? "+" : "-"}${formatNumber(Math.abs(v.diff), 2)}`}
                        </td>
                        <td className={`ts-right text-right tabular-nums font-semibold ${deltaColor}`}>
                          {v.pct === null
                            ? "—"
                            : v.direction === "same"
                            ? "0.0%"
                            : `${isUp ? "▲ +" : "▼ -"}${Math.abs(v.pct).toFixed(1)}%`}
                        </td>
                      </tr>
                    );
                  })
                : momVisibleGroupIds.map((gid, idx) => {
                    const prevB = prevMonthRow.groups[gid];
                    const currB = currMonthRow.groups[gid];
                    const meta = getMovingGroupDisplayMeta(gid, summary.fleetCounts, isEn);

                    if (currB.isReservedPlaceholder) {
                      return (
                        <tr
                          key={gid}
                          className="bg-[#f7f9fb]/70 text-[#6a6d70] dark:bg-[#0c1930]/60 dark:text-slate-400"
                        >
                          <td className="ts-left text-left">
                            <div className="flex items-center gap-2">
                              <span className="tabular-nums text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                                {idx + 1}.
                              </span>
                              <div className="flex items-center gap-1.5 font-semibold text-[#556b82] dark:text-slate-300">
                                <Zap size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                                <span>{meta.name}</span>
                                <span className="text-[11px] font-normal text-[#6a6d70] dark:text-slate-400">
                                  ({isEn ? "Reserved" : "เว้นไว้ก่อน"})
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                          <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                          <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                          <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                          <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                          <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                        </tr>
                      );
                    }

                    const v = computeVariance(prevB.costPerTon, currB.costPerTon);
                    const isUp = v.direction === "up";
                    const isDown = v.direction === "down";
                    const deltaColor = isDown
                      ? "text-[#107e3e] dark:text-emerald-400"
                      : isUp
                      ? "text-[#bb0000] dark:text-rose-400"
                      : "text-[#556b82] dark:text-slate-400";

                    return (
                      <tr key={gid}>
                        <td className="ts-left text-left">
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                              {gid === "unassigned" ? "•" : `${idx + 1}.`}
                            </span>
                            <span className="font-semibold text-[#1d2d3e] dark:text-white">
                              {meta.name}
                            </span>
                          </div>
                        </td>
                        <td className="ts-right text-right tabular-nums text-[#556b82] dark:text-slate-300">
                          {formatCurrency(prevB.totalCost)}
                        </td>
                        <td className="ts-right text-right tabular-nums font-medium text-[#1d2d3e] dark:text-white">
                          {formatCurrency(currB.totalCost)}
                        </td>
                        <td className="ts-right text-right tabular-nums text-[#556b82] dark:text-slate-300">
                          {formatRate(prevB.costPerTon)}
                        </td>
                        <td className="ts-right text-right tabular-nums font-bold text-[#087eaf] dark:text-[#38bdf8]">
                          {formatRate(currB.costPerTon)}
                        </td>
                        <td className={`ts-right text-right tabular-nums font-semibold ${deltaColor}`}>
                          {v.diff === null
                            ? "—"
                            : v.direction === "same"
                            ? "0.00"
                            : `${isUp ? "+" : "-"}${formatNumber(Math.abs(v.diff), 2)}`}
                        </td>
                        <td className={`ts-right text-right tabular-nums font-semibold ${deltaColor}`}>
                          {v.pct === null
                            ? "—"
                            : v.direction === "same"
                            ? "0.0%"
                            : `${isUp ? "▲ +" : "▼ -"}${Math.abs(v.pct).toFixed(1)}%`}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
            <tfoot>
              {(() => {
                const totalVar = momSummary.rateVar;
                const isUp = totalVar.direction === "up";
                const isDown = totalVar.direction === "down";
                const totalDeltaColor = isDown
                  ? "text-[#107e3e] dark:text-emerald-400"
                  : isUp
                  ? "text-[#bb0000] dark:text-rose-400"
                  : "text-[#1d2d3e] dark:text-white";

                return (
                  <tr className="border-t-2 border-[#b9c9d2] bg-[#f4f7fa] font-bold dark:border-[#2a4a75] dark:bg-[#0d1b33]">
                    <td className="ts-left text-left text-[#1d2d3e] dark:text-white">
                      {isEn
                        ? `Total Moving Cost (${prevMonthRow.enShort} vs ${currMonthRow.enShort})`
                        : `รวมค่าใช้จ่าย Moving ทั้งหมด (${prevMonthRow.thShort} เทียบกับ ${currMonthRow.thShort})`}
                    </td>
                    <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                      {formatCurrency(prevMonthRow.totalCost)}
                    </td>
                    <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                      {formatCurrency(currMonthRow.totalCost)}
                    </td>
                    <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                      {formatRate(prevMonthRow.totalCostPerTon)}
                    </td>
                    <td className="ts-right text-right tabular-nums text-[13.5px] text-[#087eaf] dark:text-[#38bdf8]">
                      {formatRate(currMonthRow.totalCostPerTon)}
                    </td>
                    <td className={`ts-right text-right tabular-nums ${totalDeltaColor}`}>
                      {totalVar.diff === null
                        ? "—"
                        : totalVar.direction === "same"
                        ? "0.00"
                        : `${isUp ? "+" : "-"}${formatNumber(Math.abs(totalVar.diff), 2)}`}
                    </td>
                    <td className={`ts-right text-right tabular-nums ${totalDeltaColor}`}>
                      {totalVar.pct === null
                        ? "—"
                        : totalVar.direction === "same"
                        ? "0.0%"
                        : `${isUp ? "▲ +" : "▼ -"}${Math.abs(totalVar.pct).toFixed(1)}%`}
                    </td>
                  </tr>
                );
              })()}
            </tfoot>
          </table>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. Table 1: Moving Cost Breakdown by 4 Vehicle Categories             */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex items-center gap-2">
            <Truck size={15} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            <div>
              <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                {breakdownViewMode === "fleet"
                  ? isEn
                    ? `Moving Cost Breakdown by 4 Fleet Categories — ${activePeriod.label}`
                    : `สรุปค่าใช้จ่ายส่วน Moving แยกตาม 4 ชนิดรถ — ${activePeriod.label}`
                  : isEn
                  ? `Moving Cost Breakdown by 4 Expense Categories — ${activePeriod.label}`
                  : `สรุปค่าใช้จ่ายส่วน Moving แยกตาม 4 หมวดค่าใช้จ่าย — ${activePeriod.label}`}
              </h3>
              <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                {breakdownViewMode === "fleet"
                  ? isEn
                    ? "Each group's cost (Repair + PM + Fuel + Tires) is divided by total system moving weight for the selected period."
                    : "คำนวณ บาท/ตัน ของแต่ละกลุ่มรถโดยหารด้วยน้ำหนักการย้ายรวมทั้งระบบของงวดนั้น (ผลรวมกลุ่มย่อยเท่ากับยอดรวมทั้งหมด)"
                  : isEn
                  ? "Breaks down Repair, PM, Fuel, and Tires across fleet groups and divides each category by total moving weight."
                  : "แยกต้นทุนค่าซ่อม, PM, น้ำมัน และยางตามกลุ่มรถ พร้อมคำนวณ บาท/ตัน ของแต่ละหมวด (ผลรวม 4 หมวดเท่ากับต้นทุนรวม)"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className={`${FIORI_SEGMENT_GROUP_COMPACT} print:hidden`} role="group" aria-label="Breakdown view mode">
              <button
                type="button"
                onClick={() => setBreakdownViewMode("fleet")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  breakdownViewMode === "fleet"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "4 Fleet Groups" : "4 ชนิดรถ"}
              </button>
              <button
                type="button"
                onClick={() => setBreakdownViewMode("category")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  breakdownViewMode === "category"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "4 Expense Categories" : "4 หมวดค่าใช้จ่าย"}
              </button>
            </div>
            <div className="flex items-center gap-2 text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300 tabular-nums">
              <span>
                {isEn ? "Denominator:" : "น้ำหนักตัวหาร:"}{" "}
                <strong className="text-[#107e3e] dark:text-emerald-400">
                  {formatNumber(activePeriod.scopedTon, 2)} {isEn ? "t" : "ตัน"}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {isLoadingAnnualTransfers ? (
            <div className="p-4 space-y-2">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-[36px] w-full animate-pulse rounded-[4px] bg-[#edf1f5] dark:bg-[#1a2f52]"
                />
              ))}
            </div>
          ) : breakdownViewMode === "category" ? (
            <table className="ts-stats-table w-full min-w-[820px] border-collapse text-[12.5px]">
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[12%]" />
                <col className="w-[11%]" />
                <col className="w-[11%]" />
                <col className="w-[12%]" />
                <col className="w-[9%]" />
                <col className="w-[11%]" />
              </colgroup>
              <thead>
                <tr>
                  <th className="ts-left text-left">
                    {isEn ? "Expense Category" : "หมวดค่าใช้จ่าย (4 หมวด)"}
                  </th>
                  <th className="ts-right text-right">TT+SC (฿)</th>
                  <th className="ts-right text-right">FL (฿)</th>
                  <th className="ts-right text-right">TTL (฿)</th>
                  <th className="ts-right text-right">
                    {isEn ? "Total Cost (THB)" : "รวมค่าใช้จ่าย (บาท)"}
                  </th>
                  <th className="ts-right text-right">
                    {isEn ? "Share (%)" : "สัดส่วน (%)"}
                  </th>
                  <th className="ts-right text-right">
                    {isEn ? "Cost / Ton (THB/t)" : "ค่าใช้จ่าย (บาท/ตัน)"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {EXPENSE_CATEGORIES.map((cat, idx) => {
                  const vals = getCategoryValues(activePeriod, cat.id);
                  return (
                    <tr key={cat.id}>
                      <td className="ts-left text-left">
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                            {idx + 1}.
                          </span>
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${cat.swatchClass}`} />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1d2d3e] dark:text-white">
                              {isEn ? cat.enLabel : cat.thLabel}
                            </div>
                            {vals.otherCost > 0 && (
                              <div className="mt-0.5 text-[10.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                                {isEn
                                  ? `Includes unassigned vehicle cost ${formatCurrency(vals.otherCost)}`
                                  : `รวมรายการไม่ระบุรหัสรถ ${formatCurrency(vals.otherCost)}`}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatCurrency(vals.ttScCost)}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatCurrency(vals.flCost)}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatCurrency(vals.ttlCost)}
                      </td>
                      <td className="ts-right text-right tabular-nums font-bold text-[#1d2d3e] dark:text-white">
                        {formatCurrency(vals.cost)}
                      </td>
                      <td className="ts-right text-right tabular-nums text-[#556b82] dark:text-slate-300">
                        {activePeriod.totalCost > 0 ? `${vals.sharePct.toFixed(1)}%` : "—"}
                      </td>
                      <td className={`ts-right text-right tabular-nums font-bold ${cat.valueTextClass}`}>
                        {formatRate(vals.rate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#b9c9d2] bg-[#f4f7fa] font-bold dark:border-[#2a4a75] dark:bg-[#0d1b33]">
                  <td className="ts-left text-left text-[#1d2d3e] dark:text-white">
                    {isEn ? "Total Moving Cost (All 4 Categories)" : "รวมค่าใช้จ่าย Moving ทั้ง 4 หมวด"}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.groups.tt_sc.totalCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.groups.fl.totalCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.groups.ttl.totalCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.totalCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {activePeriod.totalCost > 0 ? "100.0%" : "—"}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[13.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                    {formatRate(activePeriod.totalCostPerTon)}
                  </td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="ts-stats-table w-full min-w-[820px] border-collapse text-[12.5px]">
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[13%]" />
                <col className="w-[11%]" />
                <col className="w-[10%]" />
                <col className="w-[12%]" />
                <col className="w-[9%]" />
                <col className="w-[11%]" />
              </colgroup>
              <thead>
                <tr>
                  <th className="ts-left text-left">{isEn ? "Fleet Category" : "ชนิดรถ (กลุ่มฟลีท)"}</th>
                  <th className="ts-right text-right">{isEn ? "Repair + PM (THB)" : "ค่าซ่อม + PM (บาท)"}</th>
                  <th className="ts-right text-right">{isEn ? "Fuel (THB)" : "ค่าน้ำมัน (บาท)"}</th>
                  <th className="ts-right text-right">{isEn ? "Tires (THB)" : "ค่ายาง (บาท)"}</th>
                  <th className="ts-right text-right">{isEn ? "Total Cost (THB)" : "รวมค่าใช้จ่าย (บาท)"}</th>
                  <th className="ts-right text-right">{isEn ? "Share (%)" : "สัดส่วน (%)"}</th>
                  <th className="ts-right text-right">{isEn ? "Cost / Ton (THB/t)" : "ค่าใช้จ่าย (บาท/ตัน)"}</th>
                </tr>
              </thead>
              <tbody>
                {visibleGroupIds.map((gid, idx) => {
                  const bucket = activePeriod.groups[gid];
                  const meta = getMovingGroupDisplayMeta(gid, summary.fleetCounts, isEn);

                  if (bucket.isReservedPlaceholder) {
                    return (
                      <tr
                        key={gid}
                        className="bg-[#f7f9fb]/70 text-[#6a6d70] dark:bg-[#0c1930]/60 dark:text-slate-400"
                      >
                        <td className="ts-left text-left">
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                              {idx + 1}.
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-semibold text-[#556b82] dark:text-slate-300">
                                <Zap size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                                <span>{meta.name}</span>
                              </div>
                              <div className="mt-0.5 text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                                {isEn
                                  ? "Reserved — Pending EV electricity cost module"
                                  : "เว้นไว้ก่อน — รอสร้างระบบบันทึกค่าไฟฟ้าเพิ่มเติม"}
                                {bucket.deferredCostNote && bucket.deferredCostNote > 0
                                  ? isEn
                                    ? ` (Recorded repair/tire ${formatCurrency(bucket.deferredCostNote)} excluded)`
                                    : ` (ยังไม่รวมค่าซ่อม/ยางที่บันทึกไว้ ${formatCurrency(bucket.deferredCostNote)})`
                                  : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                        <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                        <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                        <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                        <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                        <td className="ts-right text-right tabular-nums text-[#94a3b8] dark:text-slate-500">—</td>
                      </tr>
                    );
                  }

                  const isUnassigned = gid === "unassigned";
                  const pmNote =
                    bucket.pmCost > 0
                      ? isEn
                        ? `Repair ${formatCurrency(bucket.repairCost)} + PM ${formatCurrency(bucket.pmCost)}`
                        : `ซ่อม ${formatCurrency(bucket.repairCost)} + PM ${formatCurrency(bucket.pmCost)}`
                      : undefined;

                  return (
                    <tr key={gid}>
                      <td className="ts-left text-left">
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                            {isUnassigned ? "•" : `${idx + 1}.`}
                          </span>
                          <div className="min-w-0">
                            <div
                              className={`font-semibold ${
                                isUnassigned
                                  ? "text-[#6a6d70] dark:text-slate-300"
                                  : "text-[#1d2d3e] dark:text-white"
                              }`}
                            >
                              {meta.name}
                            </div>
                            {isUnassigned && (
                              <div className="mt-0.5 text-[11px] text-[#6a6d70] dark:text-slate-400">
                                {isEn
                                  ? "Cost records without a matching TT/SC/FL/TTL vehicle code"
                                  : "รายการค่าใช้จ่ายที่ไม่ได้ระบุรหัสรถในกลุ่มหลัก (รวมในยอดสุทธิเพื่อกระทบยอด)"}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td
                        className="ts-right text-right tabular-nums"
                        title={pmNote}
                      >
                        <div className="text-right font-medium text-[#1d2d3e] dark:text-slate-100">
                          {formatCurrency(bucket.repairPmCost)}
                        </div>
                        {bucket.pmCost > 0 && (
                          <div className="text-right text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                            PM {formatCurrency(bucket.pmCost)}
                          </div>
                        )}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatCurrency(bucket.fuelCost)}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatCurrency(bucket.tireCost)}
                      </td>
                      <td className="ts-right text-right tabular-nums font-bold text-[#1d2d3e] dark:text-white">
                        {formatCurrency(bucket.totalCost)}
                      </td>
                      <td className="ts-right text-right tabular-nums text-[#556b82] dark:text-slate-300">
                        {activePeriod.totalCost > 0 ? `${bucket.sharePct.toFixed(1)}%` : "—"}
                      </td>
                      <td className="ts-right text-right tabular-nums font-bold text-[#087eaf] dark:text-[#38bdf8]">
                        {formatRate(bucket.costPerTon)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#b9c9d2] bg-[#f4f7fa] font-bold dark:border-[#2a4a75] dark:bg-[#0d1b33]">
                  <td className="ts-left text-left text-[#1d2d3e] dark:text-white">
                    {isEn ? "Total Active Moving Fleet" : "รวมค่าใช้จ่าย Moving ทั้งหมด"}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.totalRepairPmCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.totalFuelCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.totalTireCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(activePeriod.totalCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {activePeriod.totalCost > 0 ? "100.0%" : "—"}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[13.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                    {formatRate(activePeriod.totalCostPerTon)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>

        {!isLoadingAnnualTransfers && activePeriod.scopedTon <= 0 && (
          <div className="border-t border-[#e5eaee] bg-[#fff8eb] px-4 py-2 text-[12px] text-[#8c4a00] dark:border-[#1e3a5f] dark:bg-[#23180a] dark:text-[#fbbf24]">
            {isEn
              ? `No moving tonnage (${scopeLabel}) recorded in ${activePeriod.label} — Cost/Ton displays "—" until weight data is available.`
              : `ยังไม่พบน้ำหนักการย้ายงาน (${scopeLabel}) ในช่วง ${activePeriod.label} จึงแสดงช่อง บาท/ตัน เป็น "—" ชั่วคราว`}
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* 4. Visual Trend Bar Chart: 12-Month Moving Cost per Ton (THB/Ton)     */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div>
            <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
              {isEn
                ? `Monthly Moving Cost Trend (THB / Ton) — ${selectedYear}`
                : `กราฟแนวโน้มต้นทุน Moving รายเดือน (บาท/ตัน) — ปี ${selectedYear + 543} (${selectedYear})`}
            </h3>
            <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
              {chartViewMode === "category"
                ? isEn
                  ? "Stacked by 4 expense categories (Repair, PM, Fuel, Tires). Click any month to drill down."
                  : "แยกสัดส่วนตาม 4 หมวดค่าใช้จ่าย (ซ่อม, PM, น้ำมัน, ยาง) · คลิกที่แท่งกราฟเพื่อเจาะดูรายเดือน"
                : isEn
                ? "Stacked by fleet groups (TT+SC, FL, TTL). Click any month to drill down."
                : "แยกสัดส่วนตามกลุ่มรถ (TT+SC, FL, TTL) · คลิกที่แท่งกราฟเพื่อเจาะดูรายละเอียดเดือนนั้น"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Dimension Toggle: Fleet Group vs 4 Expense Categories */}
            <div className={`${FIORI_SEGMENT_GROUP_COMPACT} print:hidden`} role="group" aria-label="12-month chart dimension">
              <button
                type="button"
                onClick={() => setChartViewMode("category")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  chartViewMode === "category"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "By Expense Category" : "แยกตาม 4 หมวดค่าใช้จ่าย"}
              </button>
              <button
                type="button"
                onClick={() => setChartViewMode("fleet")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  chartViewMode === "fleet"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "By Fleet Group" : "แยกตามกลุ่มรถ"}
              </button>
            </div>

            {/* Clean Color Legend */}
            {chartViewMode === "category" ? (
              <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
                {EXPENSE_CATEGORIES.map((cat) => (
                  <span key={cat.id} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-[2px] ${cat.swatchClass}`} />
                    <span>{isEn ? cat.enShort : cat.thShort}</span>
                  </span>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[#087eaf] dark:bg-[#38bdf8]" />
                  <span>TT+SC</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[#d97706] dark:bg-amber-400" />
                  <span>FL</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[#107e3e] dark:bg-emerald-400" />
                  <span>TTL</span>
                </span>
                {showUnassignedColInMonthly && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[#64748b] dark:bg-slate-400" />
                    <span>{isEn ? "Other" : "อื่นๆ"}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="p-4">
          {isLoadingAnnualTransfers ? (
            <div className="grid h-[176px] grid-cols-12 items-end gap-2">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="animate-pulse rounded-t-[3px] bg-[#edf1f5] dark:bg-[#1a2f52]"
                  style={{ height: `${32 + ((i * 19) % 58)}%` }}
                />
              ))}
            </div>
          ) : maxChartRate <= 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[#6a6d70] dark:text-slate-400">
              {isEn
                ? `No monthly Baht/Ton data available for ${selectedYear} (${scopeLabel}).`
                : `ยังไม่มีข้อมูลต้นทุน บาท/ตัน รายเดือนในปี ${selectedYear + 543} (${scopeLabel})`}
            </div>
          ) : (
            <div className="grid grid-cols-12 items-end gap-1.5 sm:gap-2.5 pt-2">
              {summary.months.map((m) => {
                const isSelected = selectedMonth === m.monthIndex;
                const totalRate = m.totalCostPerTon || 0;
                const barHeightPct =
                  totalRate > 0 ? Math.max(6, (totalRate / maxChartRate) * 100) : 0;

                const segments =
                  chartViewMode === "category"
                    ? [
                        {
                          key: "repair",
                          pct: totalRate > 0 ? ((m.repairCostPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#087eaf] dark:bg-[#38bdf8]",
                        },
                        {
                          key: "pm",
                          pct: totalRate > 0 ? ((m.pmCostPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#107e3e] dark:bg-emerald-400",
                        },
                        {
                          key: "fuel",
                          pct: totalRate > 0 ? ((m.fuelCostPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#d97706] dark:bg-amber-400",
                        },
                        {
                          key: "tire",
                          pct: totalRate > 0 ? ((m.tireCostPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#6d28d9] dark:bg-violet-400",
                        },
                      ]
                    : [
                        {
                          key: "tt_sc",
                          pct: totalRate > 0 ? ((m.groups.tt_sc.costPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#087eaf] dark:bg-[#38bdf8]",
                        },
                        {
                          key: "fl",
                          pct: totalRate > 0 ? ((m.groups.fl.costPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#d97706] dark:bg-amber-400",
                        },
                        {
                          key: "ttl",
                          pct: totalRate > 0 ? ((m.groups.ttl.costPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#107e3e] dark:bg-emerald-400",
                        },
                        {
                          key: "unassigned",
                          pct: totalRate > 0 ? ((m.groups.unassigned.costPerTon || 0) / totalRate) * 100 : 0,
                          color: "bg-[#64748b] dark:bg-slate-400",
                        },
                      ];

                const tooltipDetail =
                  chartViewMode === "category"
                    ? isEn
                      ? `${m.enFull} ${selectedYear}: ${formatRate(m.totalCostPerTon)} THB/t (Repair ${formatRate(m.repairCostPerTon)} · PM ${formatRate(m.pmCostPerTon)} · Fuel ${formatRate(m.fuelCostPerTon)} · Tires ${formatRate(m.tireCostPerTon)}) · Cost ${formatCurrency(m.totalCost)} · Weight ${formatNumber(m.scopedTon, 1)} t`
                      : `${m.thFull} ${selectedYear + 543}: ${formatRate(m.totalCostPerTon)} บ./ตัน (ซ่อม ${formatRate(m.repairCostPerTon)} · PM ${formatRate(m.pmCostPerTon)} · น้ำมัน ${formatRate(m.fuelCostPerTon)} · ยาง ${formatRate(m.tireCostPerTon)}) · รวม ${formatCurrency(m.totalCost)} · น้ำหนัก ${formatNumber(m.scopedTon, 1)} ตัน`
                    : isEn
                    ? `${m.enFull} ${selectedYear}: ${formatRate(m.totalCostPerTon)} THB/t (TT+SC ${formatRate(m.groups.tt_sc.costPerTon)} · FL ${formatRate(m.groups.fl.costPerTon)} · TTL ${formatRate(m.groups.ttl.costPerTon)}) · Cost ${formatCurrency(m.totalCost)} · Weight ${formatNumber(m.scopedTon, 1)} t`
                    : `${m.thFull} ${selectedYear + 543}: ${formatRate(m.totalCostPerTon)} บ./ตัน (TT+SC ${formatRate(m.groups.tt_sc.costPerTon)} · FL ${formatRate(m.groups.fl.costPerTon)} · TTL ${formatRate(m.groups.ttl.costPerTon)}) · รวม ${formatCurrency(m.totalCost)} · น้ำหนัก ${formatNumber(m.scopedTon, 1)} ตัน`;

                return (
                  <button
                    key={m.ym}
                    type="button"
                    onClick={() =>
                      onChangeMonth(isSelected ? "all" : m.monthIndex)
                    }
                    title={tooltipDetail}
                    className={`group flex flex-col items-center rounded-[4px] px-0.5 py-1 transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#edf7fb] ring-1 ring-[#087eaf] dark:bg-[#152b4f] dark:ring-[#38bdf8]"
                        : "hover:bg-[#f7f9fb] dark:hover:bg-[#0d1b33]"
                    }`}
                  >
                    {/* Value above bar */}
                    <span
                      className={`mb-1 tabular-nums text-[10.5px] font-bold leading-none ${
                        totalRate > 0
                          ? isSelected
                            ? "text-[#087eaf] dark:text-[#38bdf8]"
                            : "text-[#1d2d3e] dark:text-slate-200"
                          : "text-[#94a3b8] dark:text-slate-600"
                      }`}
                    >
                      {totalRate > 0 ? formatNumber(totalRate, 1) : "—"}
                    </span>

                    {/* Stacked Vertical Bar Area */}
                    <div className="flex h-[126px] w-full max-w-[34px] items-end justify-center border-b border-[#d9e0e5] dark:border-[#1e3a5f]">
                      {totalRate > 0 ? (
                        <div
                          className="flex w-full flex-col-reverse overflow-hidden rounded-t-[3px] transition-all"
                          style={{ height: `${barHeightPct}%` }}
                        >
                          {segments.map(
                            (seg) =>
                              seg.pct > 0 && (
                                <div
                                  key={seg.key}
                                  className={`w-full ${seg.color}`}
                                  style={{ height: `${seg.pct}%` }}
                                />
                              )
                          )}
                        </div>
                      ) : (
                        <div className="h-[2px] w-full bg-[#e5eaee] dark:bg-[#1e3a5f]" />
                      )}
                    </div>

                    {/* Month label */}
                    <span
                      className={`mt-1.5 text-[11px] font-semibold leading-none ${
                        isSelected
                          ? "text-[#087eaf] dark:text-[#38bdf8]"
                          : "text-[#556b82] group-hover:text-[#1d2d3e] dark:text-slate-400 dark:group-hover:text-white"
                      }`}
                    >
                      {isEn ? m.enShort : m.thShort}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 5. Table 2: 12-Month Comparative Matrix (Jan – Dec)                   */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div>
            <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
              {isEn
                ? `12-Month Moving Cost Summary Table (${selectedYear})`
                : `ตารางสรุปเปรียบเทียบค่าใช้จ่าย Moving รายเดือน 12 เดือน — ปี ${selectedYear + 543} (${selectedYear})`}
            </h3>
            <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
              {matrixViewMode === "category"
                ? isEn
                  ? "Monthly Baht/Ton by 4 expense categories (Repair + PM + Fuel + Tires = Total). Click any row to focus."
                  : "แสดงอัตรา บาท/ตัน รายเดือนแยก 4 หมวด (ซ่อม + PM + น้ำมัน + ยาง = รวม) · คลิกเลือกแถวเดือนเพื่อเจาะดูข้อมูลด้านบน"
                : isEn
                ? "Click any row to filter the 4-group breakdown table above. TTEV- is reserved pending EV electricity tracking."
                : "คลิกเลือกแถวเดือนเพื่อดูรายละเอียดแยกตามกลุ่มรถด้านบน · หัวลากไฟฟ้า TTEV- เว้นไว้รอระบบค่าไฟฟ้า"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className={`${FIORI_SEGMENT_GROUP_COMPACT} print:hidden`} role="group" aria-label="12-month table mode">
              <button
                type="button"
                onClick={() => setMatrixViewMode("category")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  matrixViewMode === "category"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "4 Expense Categories (฿/t)" : "มุมมอง 4 หมวดค่าใช้จ่าย"}
              </button>
              <button
                type="button"
                onClick={() => setMatrixViewMode("fleet")}
                className={`${FIORI_SEGMENT_ITEM_BASE} ${
                  matrixViewMode === "fleet"
                    ? FIORI_SEGMENT_ITEM_ACTIVE
                    : FIORI_SEGMENT_ITEM_INACTIVE
                }`}
              >
                {isEn ? "Fleet Groups (฿/t)" : "มุมมองกลุ่มรถ"}
              </button>
            </div>
            <span className="text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
              {isEn ? "Unit: THB / Ton" : "หน่วยอัตราต้นทุน: บาท/ตัน"}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          {matrixViewMode === "category" ? (
            <table className="ts-stats-table w-full min-w-[920px] border-collapse text-[12.5px]">
              <thead>
                <tr>
                  <th className="ts-left text-left">{isEn ? "Month" : "เดือน"}</th>
                  <th className="ts-right text-right">{isEn ? "Weight (Ton)" : "น้ำหนักย้าย (ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "Total Cost (฿)" : "ค่าใช้จ่ายรวม (฿)"}</th>
                  <th className="ts-right text-right">{isEn ? "Repair (฿/t)" : "ซ่อม (บ./ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "PM (฿/t)" : "PM (บ./ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "Fuel (฿/t)" : "น้ำมัน (บ./ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "Tires (฿/t)" : "ยาง (บ./ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "Total (฿/t)" : "รวม (บาท/ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "vs Prev Month" : "เทียบเดือนก่อน"}</th>
                </tr>
              </thead>
              <tbody>
                {summary.months.map((m, idx) => {
                  const isSelected = selectedMonth === m.monthIndex;
                  const isMuted = !m.hasAnyData;
                  const prevRow = idx > 0 ? summary.months[idx - 1] : null;
                  const seqVar = computeVariance(
                    prevRow ? prevRow.totalCostPerTon : null,
                    m.totalCostPerTon
                  );
                  const isUp = seqVar.direction === "up";
                  const isDown = seqVar.direction === "down";
                  const seqColor = isDown
                    ? "text-[#107e3e] dark:text-emerald-400"
                    : isUp
                    ? "text-[#bb0000] dark:text-rose-400"
                    : "text-[#6a6d70] dark:text-slate-400";

                  return (
                    <tr
                      key={m.ym}
                      onClick={() => onChangeMonth(isSelected ? "all" : m.monthIndex)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "!bg-[#edf7fb] dark:!bg-[#152b4f]"
                          : isMuted
                          ? "text-[#94a3b8] dark:text-slate-500"
                          : ""
                      }`}
                    >
                      <td className="ts-left text-left whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            isSelected
                              ? "text-[#087eaf] dark:text-[#38bdf8]"
                              : isMuted
                              ? "text-[#94a3b8] dark:text-slate-500"
                              : "text-[#1d2d3e] dark:text-white"
                          }`}
                        >
                          {isEn ? m.enShort : m.thShort}
                        </span>
                        <span className="ml-1.5 hidden sm:inline text-[11px] text-[#6a6d70] dark:text-slate-400">
                          {isEn ? "" : m.thFull}
                        </span>
                      </td>
                      <td className="ts-right text-right tabular-nums font-medium">
                        {m.scopedTon > 0 ? formatNumber(m.scopedTon, 2) : "—"}
                      </td>
                      <td className="ts-right text-right tabular-nums font-semibold">
                        {m.totalCost > 0 ? formatCurrency(m.totalCost) : "—"}
                      </td>
                      <td
                        className="ts-right text-right tabular-nums"
                        title={`${isEn ? "Repair" : "ค่าซ่อม"}: ${formatCurrency(m.totalRepairCost)}`}
                      >
                        {formatRate(m.repairCostPerTon)}
                      </td>
                      <td
                        className="ts-right text-right tabular-nums"
                        title={`PM: ${formatCurrency(m.totalPmCost)}`}
                      >
                        {formatRate(m.pmCostPerTon)}
                      </td>
                      <td
                        className="ts-right text-right tabular-nums"
                        title={`${isEn ? "Fuel" : "ค่าน้ำมัน"}: ${formatCurrency(m.totalFuelCost)}`}
                      >
                        {formatRate(m.fuelCostPerTon)}
                      </td>
                      <td
                        className="ts-right text-right tabular-nums"
                        title={`${isEn ? "Tires" : "ค่ายาง"}: ${formatCurrency(m.totalTireCost)}`}
                      >
                        {formatRate(m.tireCostPerTon)}
                      </td>
                      <td className="ts-right text-right tabular-nums font-bold text-[#087eaf] dark:text-[#38bdf8]">
                        {formatRate(m.totalCostPerTon)}
                      </td>
                      <td className={`ts-right text-right tabular-nums font-semibold whitespace-nowrap ${seqColor}`}>
                        {seqVar.diff === null
                          ? "—"
                          : seqVar.direction === "same"
                          ? "0.00 (0%)"
                          : `${isUp ? "▲ +" : "▼ -"}${formatNumber(Math.abs(seqVar.diff), 2)}${
                              seqVar.pct !== null ? ` (${isUp ? "+" : "-"}${Math.abs(seqVar.pct).toFixed(1)}%)` : ""
                            }`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#b9c9d2] bg-[#f4f7fa] font-bold dark:border-[#2a4a75] dark:bg-[#0d1b33]">
                  <td className="ts-left text-left text-[#1d2d3e] dark:text-white whitespace-nowrap">
                    {isEn ? `Annual Total (${selectedYear})` : `รวม / เฉลี่ยทั้งปี ${selectedYear + 543}`}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#107e3e] dark:text-emerald-400">
                    {formatNumber(summary.annual.scopedTon, 2)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(summary.annual.totalCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                    {formatRate(summary.annual.repairCostPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#107e3e] dark:text-emerald-400">
                    {formatRate(summary.annual.pmCostPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#c66900] dark:text-amber-400">
                    {formatRate(summary.annual.fuelCostPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#6d28d9] dark:text-violet-400">
                    {formatRate(summary.annual.tireCostPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[13.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                    {formatRate(summary.annual.totalCostPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#6a6d70] dark:text-slate-400">
                    —
                  </td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="ts-stats-table w-full min-w-[980px] border-collapse text-[12.5px]">
              <thead>
                <tr>
                  <th className="ts-left text-left">{isEn ? "Month" : "เดือน"}</th>
                  <th className="ts-right text-right">{isEn ? "Weight (Ton)" : "น้ำหนักย้าย (ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "Repair+PM" : "ซ่อม+PM (฿)"}</th>
                  <th className="ts-right text-right">{isEn ? "Fuel" : "น้ำมัน (฿)"}</th>
                  <th className="ts-right text-right">{isEn ? "Tires" : "ยาง (฿)"}</th>
                  <th className="ts-right text-right">{isEn ? "Total Cost" : "ค่าใช้จ่ายรวม (฿)"}</th>
                  <th className="ts-right text-right">TT+SC (฿/t)</th>
                  <th className="ts-right text-right">FL (฿/t)</th>
                  <th className="ts-right text-right">TTL (฿/t)</th>
                  <th className="ts-right text-right">{isEn ? "Total (฿/t)" : "รวม (บาท/ตัน)"}</th>
                  <th className="ts-right text-right">{isEn ? "vs Prev Month" : "เทียบเดือนก่อน"}</th>
                </tr>
              </thead>
              <tbody>
                {summary.months.map((m, idx) => {
                  const isSelected = selectedMonth === m.monthIndex;
                  const isMuted = !m.hasAnyData;
                  const prevRow = idx > 0 ? summary.months[idx - 1] : null;
                  const seqVar = computeVariance(
                    prevRow ? prevRow.totalCostPerTon : null,
                    m.totalCostPerTon
                  );
                  const isUp = seqVar.direction === "up";
                  const isDown = seqVar.direction === "down";
                  const seqColor = isDown
                    ? "text-[#107e3e] dark:text-emerald-400"
                    : isUp
                    ? "text-[#bb0000] dark:text-rose-400"
                    : "text-[#6a6d70] dark:text-slate-400";

                  return (
                    <tr
                      key={m.ym}
                      onClick={() => onChangeMonth(isSelected ? "all" : m.monthIndex)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "!bg-[#edf7fb] dark:!bg-[#152b4f]"
                          : isMuted
                          ? "text-[#94a3b8] dark:text-slate-500"
                          : ""
                      }`}
                    >
                      <td className="ts-left text-left whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            isSelected
                              ? "text-[#087eaf] dark:text-[#38bdf8]"
                              : isMuted
                              ? "text-[#94a3b8] dark:text-slate-500"
                              : "text-[#1d2d3e] dark:text-white"
                          }`}
                        >
                          {isEn ? m.enShort : m.thShort}
                        </span>
                        <span className="ml-1.5 hidden sm:inline text-[11px] text-[#6a6d70] dark:text-slate-400">
                          {isEn ? "" : m.thFull}
                        </span>
                      </td>
                      <td className="ts-right text-right tabular-nums font-medium">
                        {m.scopedTon > 0 ? formatNumber(m.scopedTon, 2) : "—"}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {m.totalRepairPmCost > 0 ? formatCurrency(m.totalRepairPmCost) : "—"}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {m.totalFuelCost > 0 ? formatCurrency(m.totalFuelCost) : "—"}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {m.totalTireCost > 0 ? formatCurrency(m.totalTireCost) : "—"}
                      </td>
                      <td className="ts-right text-right tabular-nums font-semibold">
                        {m.totalCost > 0 ? formatCurrency(m.totalCost) : "—"}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatRate(m.groups.tt_sc.costPerTon)}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatRate(m.groups.fl.costPerTon)}
                      </td>
                      <td className="ts-right text-right tabular-nums">
                        {formatRate(m.groups.ttl.costPerTon)}
                      </td>
                      <td className="ts-right text-right tabular-nums font-bold text-[#087eaf] dark:text-[#38bdf8]">
                        {formatRate(m.totalCostPerTon)}
                      </td>
                      <td className={`ts-right text-right tabular-nums font-semibold whitespace-nowrap ${seqColor}`}>
                        {seqVar.diff === null
                          ? "—"
                          : seqVar.direction === "same"
                          ? "0.00 (0%)"
                          : `${isUp ? "▲ +" : "▼ -"}${formatNumber(Math.abs(seqVar.diff), 2)}${
                              seqVar.pct !== null ? ` (${isUp ? "+" : "-"}${Math.abs(seqVar.pct).toFixed(1)}%)` : ""
                            }`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#b9c9d2] bg-[#f4f7fa] font-bold dark:border-[#2a4a75] dark:bg-[#0d1b33]">
                  <td className="ts-left text-left text-[#1d2d3e] dark:text-white whitespace-nowrap">
                    {isEn ? `Annual Total (${selectedYear})` : `รวม / เฉลี่ยทั้งปี ${selectedYear + 543}`}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#107e3e] dark:text-emerald-400">
                    {formatNumber(summary.annual.scopedTon, 2)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(summary.annual.totalRepairPmCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(summary.annual.totalFuelCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(summary.annual.totalTireCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatCurrency(summary.annual.totalCost)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatRate(summary.annual.groups.tt_sc.costPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatRate(summary.annual.groups.fl.costPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#1d2d3e] dark:text-white">
                    {formatRate(summary.annual.groups.ttl.costPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[13.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                    {formatRate(summary.annual.totalCostPerTon)}
                  </td>
                  <td className="ts-right text-right tabular-nums text-[#6a6d70] dark:text-slate-400">
                    —
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
