/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { MhTransferRecord } from "../services/forkliftDataService";

export type ChartMetric = "weightTon" | "trips" | "bundles";

export interface VehicleChartRow {
  vehicleNumber: string;
  isAssigned: boolean;
  vehicleType: string;
  drivers: Set<string>;
  trips: number;
  bundles: number;
  weightKg: number;
  overdueCount: number;
}

export interface DriverChartRow {
  driverName: string;
  isAssigned: boolean;
  vehicles: Set<string>;
  trips: number;
  completedTrips: number;
  bundles: number;
  weightKg: number;
  overdueCount: number;
}

export interface ProductChartRow {
  itemName: string;
  trips: number;
  bundles: number;
  weightKg: number;
}

export interface TransferTypeChartRow {
  transferType: string;
  trips: number;
  bundles: number;
  weightKg: number;
}

export interface RouteChartRow {
  origin: string;
  destination: string;
  trips: number;
  bundles: number;
  weightKg: number;
}

export interface DailyChartRow {
  dateYmd: string;
  vehicles: Set<string>;
  drivers: Set<string>;
  trips: number;
  bundles: number;
  weightKg: number;
  overdueCount: number;
}

interface TransportStatisticsChartsProps {
  mode: "overview" | "vehicles" | "drivers" | "products";
  transfers: MhTransferRecord[];
  vehicleRows: VehicleChartRow[];
  driverRows: DriverChartRow[];
  productRows: ProductChartRow[];
  transferTypeRows: TransferTypeChartRow[];
  routeRows: RouteChartRow[];
  dailyRows: DailyChartRow[];
  totalWeightKg: number;
  totalTrips: number;
  totalBundles: number;
  slaEvaluatedCount: number;
  overdueCount: number;
  statusSummary: {
    completed: number;
    inTransit: number;
    pending: number;
    cancelled: number;
  };
  getRecordWeightKg: (r: MhTransferRecord) => number;
  getRecordBundles: (r: MhTransferRecord) => number;
}

const PALETTE = [
  "#1B90FF", // SAP Fiori Horizon / Quartz Blue
  "#36A41D", // SAP Fiori Positive Green
  "#E78C07", // SAP Fiori Critical Amber
  "#6C5CE7", // SAP Qualitative Violet
  "#0092D1", // SAP Qualitative Cyan
  "#E04646", // SAP Fiori Negative Red
  "#16A085", // SAP Qualitative Teal
  "#6B7B8C", // SAP Neutral Slate
];

const FIORI_CHART_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_CHART_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_SEGMENT_GROUP =
  "inline-flex h-[34px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:divide-[#1e3a5f]";
const FIORI_SEGMENT_ITEM_BASE =
  "inline-flex items-center justify-center px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A6ED1] dark:focus-visible:ring-[#4DB1FF]";
const FIORI_SEGMENT_ITEM_ACTIVE =
  "bg-[#0A6ED1] text-white dark:bg-[#1B90FF] dark:text-white";
const FIORI_SEGMENT_ITEM_INACTIVE =
  "bg-white text-[#1D2D3E] hover:bg-[#EEF4FA] dark:bg-[#0C1930] dark:text-[#D1D9E2] dark:hover:bg-[#152646]";

function formatNum(val: number, decimals = 0): string {
  return val.toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatShortThaiDate(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [, m, d] = ymd.split("-");
  return `${d}/${m}`;
}

function getMetricValue(
  item: { weightKg: number; trips: number; bundles: number },
  metric: ChartMetric
): number {
  if (metric === "weightTon") return item.weightKg / 1000;
  if (metric === "trips") return item.trips;
  return item.bundles;
}

function formatMetricLabel(val: number, metric: ChartMetric): string {
  if (metric === "weightTon") return `${formatNum(val, val >= 10 ? 1 : 2)} ตัน`;
  if (metric === "trips") return `${formatNum(val)} เที่ยว`;
  return `${formatNum(val)} มัด`;
}

function getMetricUnitName(metric: ChartMetric): string {
  if (metric === "weightTon") return "ตัน";
  if (metric === "trips") return "เที่ยว";
  return "มัด";
}

function extractRecordHour(r: MhTransferRecord): number | null {
  if (r.startTime && /^\d{1,2}:\d{2}/.test(r.startTime.trim())) {
    const h = Number(r.startTime.trim().split(":")[0]);
    if (!isNaN(h) && h >= 0 && h <= 23) return h;
  }
  if (typeof r.startTimeMs === "number" && r.startTimeMs > 0) {
    return new Date(r.startTimeMs).getHours();
  }
  if (r.createdAt) {
    const match = r.createdAt.match(/[\sT](\d{2}):\d{2}/);
    if (match) {
      const h = Number(match[1]);
      if (!isNaN(h) && h >= 0 && h <= 23) return h;
    }
  }
  return null;
}

export function TransportStatisticsCharts({
  mode,
  transfers,
  vehicleRows,
  driverRows,
  productRows,
  transferTypeRows,
  routeRows,
  dailyRows,
  totalWeightKg,
  totalTrips,
  totalBundles,
  slaEvaluatedCount,
  overdueCount,
  statusSummary,
  getRecordWeightKg,
  getRecordBundles,
}: TransportStatisticsChartsProps) {
  const [metric, setMetric] = useState<ChartMetric>("weightTon");
  const [hoveredTimeIdx, setHoveredTimeIdx] = useState<number | null>(null);
  const [hoveredProductIdx, setHoveredProductIdx] = useState<number | null>(null);

  // Time-series data: Hourly when single day, Daily ascending when multi-day
  const isHourlyMode = dailyRows.length <= 1;

  const timeSeriesPoints = useMemo(() => {
    if (isHourlyMode) {
      const hourMap = new Map<
        number,
        { label: string; trips: number; bundles: number; weightKg: number }
      >();
      let minHour = 7;
      let maxHour = 19;

      for (const r of transfers) {
        const h = extractRecordHour(r);
        if (h === null) continue;
        if (h < minHour) minHour = h;
        if (h > maxHour) maxHour = h;
        const curr = hourMap.get(h) || {
          label: `${String(h).padStart(2, "0")}:00`,
          trips: 0,
          bundles: 0,
          weightKg: 0,
        };
        curr.trips++;
        curr.bundles += getRecordBundles(r);
        curr.weightKg += getRecordWeightKg(r);
        hourMap.set(h, curr);
      }

      const pts: Array<{
        key: string;
        label: string;
        trips: number;
        bundles: number;
        weightKg: number;
        extra?: string;
      }> = [];
      for (let h = minHour; h <= maxHour; h++) {
        const entry = hourMap.get(h);
        pts.push({
          key: `h-${h}`,
          label: `${String(h).padStart(2, "0")}:00`,
          trips: entry?.trips || 0,
          bundles: entry?.bundles || 0,
          weightKg: entry?.weightKg || 0,
        });
      }
      return pts;
    }

    // Multi-day chronological ascending
    return [...dailyRows]
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.dateYmd))
      .sort((a, b) => a.dateYmd.localeCompare(b.dateYmd))
      .map((d) => ({
        key: d.dateYmd,
        label: formatShortThaiDate(d.dateYmd),
        trips: d.trips,
        bundles: d.bundles,
        weightKg: d.weightKg,
        extra: `รถ ${d.vehicles.size} คัน · คนขับ ${d.drivers.size} คน`,
      }));
  }, [isHourlyMode, transfers, dailyRows, getRecordBundles, getRecordWeightKg]);

  const maxTimeValue = useMemo(() => {
    let maxVal = 0;
    for (const pt of timeSeriesPoints) {
      const v = getMetricValue(pt, metric);
      if (v > maxVal) maxVal = v;
    }
    return maxVal > 0 ? maxVal : 1;
  }, [timeSeriesPoints, metric]);

  // Donut data for Products (group items beyond top 6 into "อื่นๆ")
  const donutProducts = useMemo(() => {
    const sorted = [...productRows].sort(
      (a, b) => getMetricValue(b, metric) - getMetricValue(a, metric)
    );
    const top = sorted.slice(0, 6);
    const rest = sorted.slice(6);
    const items = top.map((p, idx) => ({
      name: p.itemName,
      trips: p.trips,
      bundles: p.bundles,
      weightKg: p.weightKg,
      value: getMetricValue(p, metric),
      color: PALETTE[idx % PALETTE.length],
    }));

    if (rest.length > 0) {
      const sumTrips = rest.reduce((acc, r) => acc + r.trips, 0);
      const sumBundles = rest.reduce((acc, r) => acc + r.bundles, 0);
      const sumKg = rest.reduce((acc, r) => acc + r.weightKg, 0);
      items.push({
        name: `อื่นๆ (${rest.length} รายการ)`,
        trips: sumTrips,
        bundles: sumBundles,
        weightKg: sumKg,
        value: getMetricValue({ trips: sumTrips, bundles: sumBundles, weightKg: sumKg }, metric),
        color: "#94a3b8",
      });
    }
    const total = items.reduce((acc, it) => acc + it.value, 0);
    return { items, total };
  }, [productRows, metric]);

  // Top vehicles / drivers sorted by selected metric
  const sortedVehicles = useMemo(() => {
    return [...vehicleRows]
      .sort((a, b) => getMetricValue(b, metric) - getMetricValue(a, metric))
      .slice(0, mode === "vehicles" ? 20 : 8);
  }, [vehicleRows, metric, mode]);

  const maxVehicleVal = useMemo(() => {
    const m = sortedVehicles.reduce(
      (acc, v) => Math.max(acc, getMetricValue(v, metric)),
      0
    );
    return m > 0 ? m : 1;
  }, [sortedVehicles, metric]);

  const sortedDrivers = useMemo(() => {
    return [...driverRows]
      .sort((a, b) => getMetricValue(b, metric) - getMetricValue(a, metric))
      .slice(0, mode === "drivers" ? 20 : 8);
  }, [driverRows, metric, mode]);

  const maxDriverVal = useMemo(() => {
    const m = sortedDrivers.reduce(
      (acc, d) => Math.max(acc, getMetricValue(d, metric)),
      0
    );
    return m > 0 ? m : 1;
  }, [sortedDrivers, metric]);

  const topRoutes = useMemo(() => {
    return [...routeRows]
      .sort((a, b) => getMetricValue(b, metric) - getMetricValue(a, metric))
      .slice(0, 8);
  }, [routeRows, metric]);

  const maxRouteVal = useMemo(() => {
    const m = topRoutes.reduce(
      (acc, r) => Math.max(acc, getMetricValue(r, metric)),
      0
    );
    return m > 0 ? m : 1;
  }, [topRoutes, metric]);

  // Donut SVG math
  const donutSegments = useMemo(() => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let accumulatedPct = 0;
    return donutProducts.items.map((item) => {
      const pct = donutProducts.total > 0 ? item.value / donutProducts.total : 0;
      const dashLen = pct * circumference;
      const offset = -accumulatedPct * circumference;
      accumulatedPct += pct;
      return {
        ...item,
        pct,
        dashArray: `${dashLen} ${circumference}`,
        dashOffset: offset,
      };
    });
  }, [donutProducts]);

  const metricTotalDisplay =
    metric === "weightTon"
      ? `${formatNum(totalWeightKg / 1000, 2)}`
      : metric === "trips"
      ? `${formatNum(totalTrips)}`
      : `${formatNum(totalBundles)}`;

  // SLA breakdown numbers
  const onTimeCount = Math.max(0, slaEvaluatedCount - overdueCount);
  const slaTotalForBar = Math.max(1, onTimeCount + overdueCount + statusSummary.inTransit + statusSummary.pending);

  return (
    <div className="space-y-3">
      {/* Shared SAP Fiori Chart Metric Control Bar */}
      <div className={`${FIORI_CHART_PANEL} flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5`}>
        <div className="flex min-w-0 items-center gap-2">
          <BarChart3 size={15} className="shrink-0 text-[#0A6ED1] dark:text-[#4DB1FF]" />
          <span className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
            กราฟวิเคราะห์สถิติการย้ายงาน
          </span>
          <span className="hidden text-[11.5px] text-[#5B738B] md:inline dark:text-[#8D99A6]">
            · แสดงผลตามตัวกรองปัจจุบัน
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-semibold text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
            แกนเปรียบเทียบ:
          </span>
          <div className={FIORI_SEGMENT_GROUP} role="group" aria-label="แกนเปรียบเทียบกราฟ">
            {[
              { id: "weightTon" as ChartMetric, label: "น้ำหนัก (ตัน)" },
              { id: "trips" as ChartMetric, label: "จำนวนเที่ยว" },
              { id: "bundles" as ChartMetric, label: "จำนวนมัด" },
            ].map((opt) => {
              const active = metric === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMetric(opt.id)}
                  className={`${FIORI_SEGMENT_ITEM_BASE} ${
                    active ? FIORI_SEGMENT_ITEM_ACTIVE : FIORI_SEGMENT_ITEM_INACTIVE
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* OVERVIEW MODE: Trend + Product Donut + Vehicle Bar + Driver Bar + SLA/TransferType */}
      {mode === "overview" && (
        <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-12">
          {/* 1. Time Series Bar Chart (7 cols) */}
          <div className={`xl:col-span-7 ${FIORI_CHART_PANEL} flex flex-col`}>
            <div className={FIORI_CHART_HEADER}>
              <div>
                <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                  {isHourlyMode
                    ? `ปริมาณงานย้ายสินค้ารายชั่วโมง (${getMetricUnitName(metric)})`
                    : `แนวโน้มการขนย้ายรายวัน (${getMetricUnitName(metric)})`}
                </h3>
                <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                  {isHourlyMode
                    ? "แสดงช่วงเวลาที่มีการจ่ายงานหนาแน่นตลอดวัน"
                    : `เปรียบเทียบปริมาณงาน ${timeSeriesPoints.length} วันตามลำดับเวลา`}
                </p>
              </div>
              {hoveredTimeIdx !== null && timeSeriesPoints[hoveredTimeIdx] && (
                <div className="shrink-0 rounded-[6px] border border-[#0A6ED1]/30 bg-[#EEF4FA] px-2.5 py-1 text-right text-[11.5px] dark:border-[#1E3A5F] dark:bg-[#1A2F52]">
                  <div className="font-mono font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                    {timeSeriesPoints[hoveredTimeIdx].label} ·{" "}
                    <span className="text-[#0A6ED1] dark:text-[#4DB1FF]">
                      {formatMetricLabel(
                        getMetricValue(timeSeriesPoints[hoveredTimeIdx], metric),
                        metric
                      )}
                    </span>
                  </div>
                  <div className="font-mono text-[10.5px] text-[#475E75] dark:text-[#A3B1BF]">
                    {timeSeriesPoints[hoveredTimeIdx].trips} เที่ยว ·{" "}
                    {formatNum(timeSeriesPoints[hoveredTimeIdx].weightKg / 1000, 2)} ตัน
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-1 flex-col p-4">
              {timeSeriesPoints.length === 0 ? (
                <div className="flex flex-1 items-center justify-center py-12 text-xs text-[#788FA6] dark:text-[#8D99A6]">
                  ไม่มีข้อมูลช่วงเวลาสำหรับแสดงกราฟ
                </div>
              ) : (
                <div className="flex flex-1 flex-col justify-end pt-2">
                  <div className="relative flex h-52 items-end gap-1.5 border-b border-[#DCE2E8] px-1 pb-2 dark:border-[#1E3A5F]">
                    {/* Horizontal Gridlines */}
                    <div className="pointer-events-none absolute inset-x-0 top-0 bottom-2 flex flex-col justify-between">
                      {[1, 0.75, 0.5, 0.25, 0].map((ratio) => (
                        <div
                          key={ratio}
                          className="relative w-full border-t border-dashed border-[#E5E9EE] dark:border-[#1E3A5F]"
                        >
                          <span className="absolute -top-2.5 left-0 bg-white pr-1 font-mono text-[10px] tabular-nums text-[#788FA6] dark:bg-[#111E38] dark:text-[#8D99A6]">
                            {ratio === 0
                              ? "0"
                              : metric === "weightTon"
                              ? formatNum(maxTimeValue * ratio, maxTimeValue < 5 ? 1 : 0)
                              : formatNum(Math.round(maxTimeValue * ratio))}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Bars */}
                    <div className="relative z-10 flex h-full flex-1 items-end gap-1.5 pl-7">
                      {timeSeriesPoints.map((pt, idx) => {
                        const val = getMetricValue(pt, metric);
                        const heightPct = val > 0 ? Math.max(4, (val / maxTimeValue) * 100) : 0;
                        const isHovered = hoveredTimeIdx === idx;
                        return (
                          <div
                            key={pt.key}
                            onMouseEnter={() => setHoveredTimeIdx(idx)}
                            onMouseLeave={() => setHoveredTimeIdx(null)}
                            className="group flex h-full min-w-[14px] flex-1 cursor-pointer flex-col items-center justify-end"
                            title={`${pt.label}: ${formatMetricLabel(val, metric)} (${pt.trips} เที่ยว)`}
                          >
                            {val > 0 && (
                              <span
                                className={`mb-1 font-mono text-[10px] tabular-nums transition-opacity ${
                                  isHovered
                                    ? "font-bold text-[#0A6ED1] opacity-100 dark:text-[#4DB1FF]"
                                    : "text-[#5B738B] opacity-0 sm:opacity-85 dark:text-[#8D99A6]"
                                }`}
                              >
                                {metric === "weightTon"
                                  ? formatNum(val, val >= 10 ? 0 : 1)
                                  : formatNum(val)}
                              </span>
                            )}
                            <div
                              className={`w-full max-w-[32px] rounded-t-[3px] transition-colors ${
                                val === 0
                                  ? "h-[2px] bg-[#E5E9EE] dark:bg-[#1A2F52]"
                                  : isHovered
                                  ? "bg-[#085CAF] dark:bg-[#4DB1FF]"
                                  : "bg-[#0A6ED1] dark:bg-[#1B90FF]"
                              }`}
                              style={val > 0 ? { height: `${heightPct}%` } : undefined}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* X-axis Labels */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pl-8 pr-1 pt-2">
                    {timeSeriesPoints.map((pt, idx) => {
                      const showLabel =
                        timeSeriesPoints.length <= 12 ||
                        idx % 2 === 0 ||
                        idx === timeSeriesPoints.length - 1;
                      return (
                        <div
                          key={pt.key}
                          className="min-w-[14px] flex-1 whitespace-nowrap text-center font-mono text-[10px] text-[#5B738B] dark:text-[#8D99A6]"
                        >
                          {showLabel ? pt.label : ""}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Product Share Donut Chart (5 cols) */}
          <div className={`xl:col-span-5 ${FIORI_CHART_PANEL} flex flex-col`}>
            <div className={FIORI_CHART_HEADER}>
              <div>
                <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                  สัดส่วนแยกตามสินค้า ({getMetricUnitName(metric)})
                </h3>
                <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                  ชี้ที่กราฟหรือชื่อสินค้าเพื่อดูรายละเอียดแต่ละรายการ
                </p>
              </div>
            </div>

            <div className="flex flex-1 flex-col items-center gap-4 p-3.5 sm:flex-row">
              {/* SVG Donut */}
              <div className="relative h-40 w-40 shrink-0">
                <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                  <circle
                    cx="70"
                    cy="70"
                    r="56"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="18"
                    className="text-[#EAEFF3] dark:text-[#1A2F52]"
                  />
                  {donutSegments.map((seg, idx) => {
                    const isHovered = hoveredProductIdx === idx;
                    return (
                      <circle
                        key={seg.name}
                        cx="70"
                        cy="70"
                        r="56"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isHovered ? 22 : 18}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        className="cursor-pointer transition-all duration-200"
                        onMouseEnter={() => setHoveredProductIdx(idx)}
                        onMouseLeave={() => setHoveredProductIdx(null)}
                      />
                    );
                  })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
                  <span className="max-w-[90px] truncate text-[11px] text-[#5B738B] dark:text-[#8D99A6]">
                    {hoveredProductIdx !== null && donutSegments[hoveredProductIdx]
                      ? donutSegments[hoveredProductIdx].name
                      : "รวมทั้งหมด"}
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums text-[#1D2D3E] dark:text-[#F5F6F7]">
                    {hoveredProductIdx !== null && donutSegments[hoveredProductIdx]
                      ? metric === "weightTon"
                        ? formatNum(donutSegments[hoveredProductIdx].value, 2)
                        : formatNum(donutSegments[hoveredProductIdx].value)
                      : metricTotalDisplay}
                  </span>
                  <span className="text-[11px] text-[#5B738B] dark:text-[#8D99A6]">
                    {hoveredProductIdx !== null && donutSegments[hoveredProductIdx]
                      ? `${formatNum(donutSegments[hoveredProductIdx].pct * 100, 1)}%`
                      : getMetricUnitName(metric)}
                  </span>
                </div>
              </div>

              {/* Legend */}
              <div className="w-full flex-1 space-y-1">
                {donutSegments.map((seg, idx) => {
                  const isHovered = hoveredProductIdx === idx;
                  return (
                    <div
                      key={seg.name}
                      onMouseEnter={() => setHoveredProductIdx(idx)}
                      onMouseLeave={() => setHoveredProductIdx(null)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-[5px] px-2.5 py-1.5 text-[12px] transition-colors ${
                        isHovered ? "bg-[#EEF4FA] dark:bg-[#1A2F52]" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="truncate font-semibold text-[#1D2D3E] dark:text-[#D1D9E2]">
                          {seg.name}
                        </span>
                      </div>
                      <div className="shrink-0 font-mono tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                        <span className="font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                          {metric === "weightTon"
                            ? `${formatNum(seg.value, 2)} ต.`
                            : metric === "trips"
                            ? `${formatNum(seg.value)} ท.`
                            : `${formatNum(seg.value)} ม.`}
                        </span>
                        <span className="ml-1.5 text-[11px] text-[#788FA6] dark:text-[#8D99A6]">
                          ({formatNum(seg.pct * 100, 0)}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Vehicle Horizontal Bar Chart (6 cols) */}
          <div className={`xl:col-span-6 ${FIORI_CHART_PANEL}`}>
            <div className={FIORI_CHART_HEADER}>
              <div>
                <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                  อันดับผลงานรายรถโฟล์คลิฟท์ ({getMetricUnitName(metric)})
                </h3>
                <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                  เปรียบเทียบปริมาณการขนย้ายแยกตามรหัสรถ (สูงสุด 8 อันดับแรก)
                </p>
              </div>
            </div>

            <div className="space-y-2.5 p-3.5">
              {sortedVehicles.map((v) => {
                const val = getMetricValue(v, metric);
                const pct = maxVehicleVal > 0 ? (val / maxVehicleVal) * 100 : 0;
                return (
                  <div key={v.vehicleNumber} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="font-mono font-bold text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                          {v.vehicleNumber}
                        </span>
                        <span className="truncate text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                          {v.drivers.size > 0 ? Array.from(v.drivers).join(", ") : "-"}
                        </span>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                        {formatMetricLabel(val, metric)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                      <div
                        className="h-full rounded-[2px] bg-[#0A6ED1] transition-all duration-200 dark:bg-[#1B90FF]"
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Driver Horizontal Bar Chart (6 cols) */}
          <div className={`xl:col-span-6 ${FIORI_CHART_PANEL}`}>
            <div className={FIORI_CHART_HEADER}>
              <div>
                <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                  อันดับผลงานรายพนักงานขับรถ ({getMetricUnitName(metric)})
                </h3>
                <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                  เปรียบเทียบปริมาณงานของพนักงานขับรถแต่ละคน (สูงสุด 8 อันดับแรก)
                </p>
              </div>
            </div>

            <div className="space-y-2.5 p-3.5">
              {sortedDrivers.map((d) => {
                const val = getMetricValue(d, metric);
                const pct = maxDriverVal > 0 ? (val / maxDriverVal) * 100 : 0;
                return (
                  <div key={d.driverName} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="truncate font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                          {d.driverName}
                        </span>
                        <span className="font-mono text-[11.5px] text-[#5B738B] whitespace-nowrap dark:text-[#8D99A6]">
                          ({d.trips} เที่ยว)
                        </span>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                        {formatMetricLabel(val, metric)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                      <div
                        className="h-full rounded-[2px] bg-[#0092D1] transition-all duration-200 dark:bg-[#4DB1FF]"
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5. SLA & Transfer Type Stacked Visual Summary (12 cols) */}
          <div className={`xl:col-span-12 ${FIORI_CHART_PANEL}`}>
            <div className="grid grid-cols-1 divide-y divide-[#E5E9EE] lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-[#1E3A5F]">
              {/* SLA Stacked Bar */}
              <div className="p-4">
                <h4 className="mb-2.5 text-[13px] font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                  สัดส่วนสถานะ SLA 20 นาที &amp; ความคืบหน้างาน
                </h4>
                <div className="flex h-3 w-full overflow-hidden rounded-[3px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                  {onTimeCount > 0 && (
                    <div
                      className="h-full bg-[#107E3E] dark:bg-[#36A41D]"
                      style={{ width: `${(onTimeCount / slaTotalForBar) * 100}%` }}
                      title={`ตรงเวลา SLA: ${onTimeCount} เที่ยว`}
                    />
                  )}
                  {overdueCount > 0 && (
                    <div
                      className="h-full bg-[#BB0000] dark:bg-[#E04646]"
                      style={{ width: `${(overdueCount / slaTotalForBar) * 100}%` }}
                      title={`เกินเวลา SLA (>20 นาที): ${overdueCount} เที่ยว`}
                    />
                  )}
                  {statusSummary.inTransit + statusSummary.pending > 0 && (
                    <div
                      className="h-full bg-[#C35500] dark:bg-[#E78C07]"
                      style={{
                        width: `${
                          ((statusSummary.inTransit + statusSummary.pending) / slaTotalForBar) * 100
                        }%`,
                      }}
                      title={`กำลังขนส่ง/รอดำเนินการ: ${statusSummary.inTransit + statusSummary.pending} เที่ยว`}
                    />
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[12px] tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[#107E3E] dark:bg-[#36A41D]" />
                    ตรงเวลา ≤20น.: <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">{onTimeCount}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[#BB0000] dark:bg-[#E04646]" />
                    เกิน SLA: <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">{overdueCount}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[#C35500] dark:bg-[#E78C07]" />
                    กำลังส่ง: <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">{statusSummary.inTransit + statusSummary.pending}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#788FA6] dark:text-[#8D99A6]">
                    ยกเลิก: {statusSummary.cancelled}
                  </span>
                </div>
              </div>

              {/* Transfer Type Stacked Bar */}
              <div className="p-4">
                <h4 className="mb-2.5 text-[13px] font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                  สัดส่วนประเภทงานย้ายสินค้า ({getMetricUnitName(metric)})
                </h4>
                <div className="flex h-3 w-full overflow-hidden rounded-[3px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                  {transferTypeRows.map((tt, idx) => {
                    const totalMetricAll = transferTypeRows.reduce(
                      (acc, r) => acc + getMetricValue(r, metric),
                      0
                    );
                    const val = getMetricValue(tt, metric);
                    const pct = totalMetricAll > 0 ? (val / totalMetricAll) * 100 : 0;
                    if (pct <= 0) return null;
                    return (
                      <div
                        key={tt.transferType}
                        className="h-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: PALETTE[idx % PALETTE.length],
                        }}
                        title={`${tt.transferType}: ${formatMetricLabel(val, metric)} (${formatNum(pct, 1)}%)`}
                      />
                    );
                  })}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[12px] tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                  {transferTypeRows.map((tt, idx) => {
                    const val = getMetricValue(tt, metric);
                    return (
                      <span key={tt.transferType} className="inline-flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-[2px]"
                          style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                        />
                        {tt.transferType}:{" "}
                        <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">
                          {formatMetricLabel(val, metric)}
                        </strong>
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VEHICLES TAB CHART */}
      {mode === "vehicles" && (
        <div className={FIORI_CHART_PANEL}>
          <div className={FIORI_CHART_HEADER}>
            <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
              กราฟเปรียบเทียบปริมาณงานรายรถโฟล์คลิฟท์ ({getMetricUnitName(metric)})
            </h3>
          </div>
          <div className="space-y-2.5 p-3.5">
            {sortedVehicles.map((v) => {
              const val = getMetricValue(v, metric);
              const pct = maxVehicleVal > 0 ? (val / maxVehicleVal) * 100 : 0;
              return (
                <div key={v.vehicleNumber} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-mono font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                      {v.vehicleNumber}{" "}
                      <span className="font-sans font-normal text-[#5B738B] dark:text-[#8D99A6]">
                        ({v.vehicleType !== "-" ? v.vehicleType : "ไม่ระบุ"})
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                      <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">
                        {formatMetricLabel(val, metric)}
                      </strong>{" "}
                      · {v.trips} เที่ยว · {v.bundles} มัด
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                    <div
                      className="h-full rounded-[2px] bg-[#0A6ED1] transition-all duration-200 dark:bg-[#1B90FF]"
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* DRIVERS TAB CHART */}
      {mode === "drivers" && (
        <div className={FIORI_CHART_PANEL}>
          <div className={FIORI_CHART_HEADER}>
            <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
              กราฟเปรียบเทียบผลงานพนักงานขับรถ ({getMetricUnitName(metric)})
            </h3>
          </div>
          <div className="space-y-2.5 p-3.5">
            {sortedDrivers.map((d) => {
              const val = getMetricValue(d, metric);
              const pct = maxDriverVal > 0 ? (val / maxDriverVal) * 100 : 0;
              return (
                <div key={d.driverName} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                      {d.driverName}
                    </span>
                    <span className="font-mono tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                      <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">
                        {formatMetricLabel(val, metric)}
                      </strong>{" "}
                      · {d.trips} เที่ยว · รถ {d.vehicles.size > 0 ? Array.from(d.vehicles).join(", ") : "-"}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                    <div
                      className="h-full rounded-[2px] bg-[#0092D1] transition-all duration-200 dark:bg-[#4DB1FF]"
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PRODUCTS & ROUTES TAB CHARTS */}
      {mode === "products" && (
        <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-2">
          <div className={FIORI_CHART_PANEL}>
            <div className={FIORI_CHART_HEADER}>
              <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                กราฟเปรียบเทียบสินค้าที่ย้าย ({getMetricUnitName(metric)})
              </h3>
            </div>
            <div className="space-y-2.5 p-3.5">
              {donutProducts.items.map((item) => {
                const pct = donutProducts.total > 0 ? (item.value / donutProducts.total) * 100 : 0;
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="truncate font-semibold text-[#1D2D3E] dark:text-[#D1D9E2]">
                        {item.name}
                      </span>
                      <span className="font-mono tabular-nums text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                        <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">
                          {formatMetricLabel(item.value, metric)}
                        </strong>{" "}
                        ({formatNum(pct, 1)}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                      <div
                        className="h-full rounded-[2px] transition-all duration-200"
                        style={{
                          width: `${Math.max(2, pct)}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={FIORI_CHART_PANEL}>
            <div className={FIORI_CHART_HEADER}>
              <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                กราฟเส้นทางขนย้ายยอดนิยม ({getMetricUnitName(metric)})
              </h3>
            </div>
            <div className="space-y-2.5 p-3.5">
              {topRoutes.map((rt) => {
                const val = getMetricValue(rt, metric);
                const pct = maxRouteVal > 0 ? (val / maxRouteVal) * 100 : 0;
                return (
                  <div key={`${rt.origin}-${rt.destination}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="truncate font-semibold text-[#1D2D3E] dark:text-[#D1D9E2]">
                        {rt.origin} → {rt.destination}
                      </span>
                      <span className="font-mono tabular-nums text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                        <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">
                          {formatMetricLabel(val, metric)}
                        </strong>{" "}
                        · {rt.trips} เที่ยว
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E5E9EE] dark:bg-[#1A2F52]">
                      <div
                        className="h-full rounded-[2px] bg-[#E78C07] transition-all duration-200"
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
