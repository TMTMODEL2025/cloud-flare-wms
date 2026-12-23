/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Wrench,
  Zap,
} from "lucide-react";
import { Vehicle } from "../types/officer";
import {
  EvChargerBayConfig,
  EvChargingSessionRecord,
  EvChargingSessionStatus,
} from "../services/evChargingService";
import {
  EV_TARIFF_META,
  EV_TARIFF_RATES,
  EvChargerBayCode,
  EvTariffPeriod,
  computeRealTimeChargingMetrics,
  formatBayRangeLabel,
  formatCountdownHms,
  formatMinutesAsHm,
  formatShortDateTime,
  formatTimeHm,
  getLocalMonthKey,
  sortChargerBayCodes,
} from "../utils/evChargingCalculations";

interface EvChargingSupervisorViewProps {
  vehicles: Vehicle[];
  bays: EvChargerBayConfig[];
  activeSessions: EvChargingSessionRecord[];
  allSessions: EvChargingSessionRecord[];
  nowMs: number;
  isEn: boolean;
  isLoading: boolean;
  onRefresh: () => void;
  onOpenAddBayModal: () => void;
  onOpenBayModal: (bay: EvChargerBayConfig) => void;
  onOpenForceStopModal: (session: EvChargingSessionRecord) => void;
  onOpenEditModal: (session: EvChargingSessionRecord) => void;
  onDeleteSession: (session: EvChargingSessionRecord) => void;
}

const PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const LABEL_CLS =
  "mb-1 block truncate text-[11px] font-semibold leading-tight text-[#4a5568] dark:text-slate-300";
const INPUT_CLS =
  "h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] !leading-none text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const SELECT_CLS =
  "h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[12px] !leading-none text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const BTN_PRIMARY =
  "inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] bg-[#087eaf] px-3 !text-[12px] font-semibold !leading-none text-white transition-colors hover:bg-[#076a94] cursor-pointer whitespace-nowrap shrink-0";
const BTN_SECONDARY =
  "inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-semibold !leading-none text-[#1d2d3e] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer whitespace-nowrap shrink-0 dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const BTN_COMPACT_SECONDARY =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold !leading-none text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer whitespace-nowrap shrink-0 dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const BTN_COMPACT_DANGER =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#f5c2c7] bg-[#fff5f5] px-2 !text-[11px] font-semibold !leading-none text-[#bb0000] transition-colors hover:bg-[#ffe4e6] cursor-pointer whitespace-nowrap shrink-0 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60";
const KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2.5";
const KPI_LABEL = "truncate text-[11px] font-semibold text-[#5b6770] dark:text-slate-400";
const THEAD_ROW =
  "border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300";
const TBODY_DIVIDE = "divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]";

function fmtNum(n: number, decimals = 2): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export const EvChargingSupervisorView: React.FC<EvChargingSupervisorViewProps> = ({
  bays,
  activeSessions,
  allSessions,
  nowMs,
  isEn,
  isLoading,
  onRefresh,
  onOpenAddBayModal,
  onOpenBayModal,
  onOpenForceStopModal,
  onOpenEditModal,
  onDeleteSession,
}) => {
  const currentMonthKey = useMemo(() => getLocalMonthKey(), []);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [vehicleFilter, setVehicleFilter] = useState<string>("all");
  const [bayFilter, setBayFilter] = useState<string>("all");
  const [tariffFilter, setTariffFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [breakdownMode, setBreakdownMode] = useState<"vehicle" | "bay">("vehicle");

  const activeByBay = useMemo(() => {
    const map = new Map<EvChargerBayCode, EvChargingSessionRecord>();
    activeSessions.forEach((s) => map.set(s.chargerId, s));
    return map;
  }, [activeSessions]);

  // Alert list: active bays that hit 100% or overdue
  const fullOrOverdueList = useMemo(() => {
    return activeSessions
      .map((s) => ({
        session: s,
        live: computeRealTimeChargingMetrics({
          startTimeMs: s.startTimeMs,
          startBatteryPct: s.startBatteryPct,
          tariffRatePerKwh: s.tariffRatePerKwh,
          nowMs,
          chargerPowerKw: s.chargerPowerKw,
        }),
      }))
      .filter((item) => item.live.isFull || item.live.isOverdue);
  }, [activeSessions, nowMs]);

  // Available months & vehicles for filters
  const monthOptions = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    allSessions.forEach((s) => {
      if (s.monthKey) set.add(s.monthKey);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allSessions, currentMonthKey]);

  const vehicleOptions = useMemo(() => {
    const set = new Set<string>();
    allSessions.forEach((s) => {
      if (s.vehicleId) set.add(s.vehicleId);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allSessions]);

  const bayFilterOptions = useMemo(() => {
    const set = new Set<string>();
    bays.forEach((b) => set.add(b.bayCode));
    allSessions.forEach((s) => {
      if (s.chargerId) set.add(s.chargerId);
    });
    return Array.from(set).sort(sortChargerBayCodes);
  }, [bays, allSessions]);

  const bayRangeLabel = useMemo(
    () => formatBayRangeLabel(bays.map((b) => b.bayCode), isEn),
    [bays, isEn]
  );

  // Filtered sessions
  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSessions.filter((s) => {
      if (selectedMonth !== "all" && s.monthKey !== selectedMonth) return false;
      if (vehicleFilter !== "all" && s.vehicleId !== vehicleFilter) return false;
      if (bayFilter !== "all" && s.chargerId !== bayFilter) return false;
      if (tariffFilter !== "all" && s.tariffPeriod !== tariffFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (q) {
        const hay = `${s.sessionCode} ${s.chargerId} ${s.vehicleId} ${s.driverName} ${s.notes || ""} ${s.meterOverrideReason || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allSessions, selectedMonth, vehicleFilter, bayFilter, tariffFilter, statusFilter, searchQuery]);

  // KPI & Tariff analytics over completed sessions in current filter
  const analytics = useMemo(() => {
    const completed = filteredSessions.filter((s) => s.status === "completed");
    let totalKwh = 0;
    let totalCost = 0;
    let totalMinutes = 0;
    let overtimeCount = 0;
    let overrideCount = 0;

    const byTariff: Record<
      EvTariffPeriod,
      { count: number; kwh: number; cost: number; minutes: number }
    > = {
      peak: { count: 0, kwh: 0, cost: 0, minutes: 0 },
      normal: { count: 0, kwh: 0, cost: 0, minutes: 0 },
      off_peak: { count: 0, kwh: 0, cost: 0, minutes: 0 },
    };

    const byVehicle = new Map<
      string,
      { key: string; count: number; kwh: number; cost: number; minutes: number; pctGainSum: number; peakKwh: number }
    >();
    const byBay = new Map<
      string,
      { key: string; count: number; kwh: number; cost: number; minutes: number; pctGainSum: number; peakKwh: number }
    >();
    bays.forEach((b) => {
      byBay.set(b.bayCode, {
        key: b.bayCode,
        count: 0,
        kwh: 0,
        cost: 0,
        minutes: 0,
        pctGainSum: 0,
        peakKwh: 0,
      });
    });

    for (const s of filteredSessions) {
      if (s.meterOverrideUsed) overrideCount += 1;
    }

    for (const s of completed) {
      const kwh = Number(s.energyKwh) || 0;
      const cost = Number(s.netCostThb) || 0;
      const mins = Number(s.totalChargingMinutes) || 0;
      const gain = Math.max(0, (Number(s.endBatteryPct) || s.startBatteryPct) - s.startBatteryPct);

      totalKwh += kwh;
      totalCost += cost;
      totalMinutes += mins;
      if ((Number(s.overtimeMinutes) || 0) >= 1) overtimeCount += 1;

      const t = byTariff[s.tariffPeriod];
      t.count += 1;
      t.kwh += kwh;
      t.cost += cost;
      t.minutes += mins;

      const vEntry = byVehicle.get(s.vehicleId) || {
        key: s.vehicleId,
        count: 0,
        kwh: 0,
        cost: 0,
        minutes: 0,
        pctGainSum: 0,
        peakKwh: 0,
      };
      vEntry.count += 1;
      vEntry.kwh += kwh;
      vEntry.cost += cost;
      vEntry.minutes += mins;
      vEntry.pctGainSum += gain;
      if (s.tariffPeriod === "peak") vEntry.peakKwh += kwh;
      byVehicle.set(s.vehicleId, vEntry);

      const bEntry = byBay.get(s.chargerId) || {
        key: s.chargerId,
        count: 0,
        kwh: 0,
        cost: 0,
        minutes: 0,
        pctGainSum: 0,
        peakKwh: 0,
      };
      bEntry.count += 1;
      bEntry.kwh += kwh;
      bEntry.cost += cost;
      bEntry.minutes += mins;
      bEntry.pctGainSum += gain;
      if (s.tariffPeriod === "peak") bEntry.peakKwh += kwh;
      byBay.set(s.chargerId, bEntry);
    }

    const avgRate = totalKwh > 0 ? totalCost / totalKwh : 0;
    const avgMinutes = completed.length > 0 ? totalMinutes / completed.length : 0;
    const peakSharePct = totalCost > 0 ? (byTariff.peak.cost / totalCost) * 100 : 0;
    const potentialPeakSavings =
      byTariff.peak.kwh * (EV_TARIFF_RATES.peak - EV_TARIFF_RATES.off_peak);

    return {
      completedCount: completed.length,
      totalKwh,
      totalCost,
      avgRate,
      avgMinutes,
      peakSharePct,
      potentialPeakSavings,
      overtimeCount,
      overrideCount,
      byTariff,
      vehicleRows: Array.from(byVehicle.values()).sort((a, b) => b.cost - a.cost),
      bayRows: Array.from(byBay.values()).sort((a, b) => sortChargerBayCodes(a.key, b.key)),
    };
  }, [filteredSessions, bays]);

  const handleExportExcel = () => {
    const rows = filteredSessions.map((s, idx) => ({
      "#": idx + 1,
      SessionCode: s.sessionCode,
      Date: s.workDate,
      ChargerBay: s.chargerId,
      VehicleID: s.vehicleId,
      Driver: s.driverName,
      StartTime: formatShortDateTime(s.startTimeMs),
      EndTime: s.endTimeMs ? formatShortDateTime(s.endTimeMs) : "-",
      StartOdometerKM: s.startOdometerKm,
      StartHourMeter: s.startHourMeter,
      MeterOverride: s.meterOverrideUsed ? `Yes (${s.meterOverrideReason || "-"})` : "No",
      StartBatteryPct: s.startBatteryPct,
      EndBatteryPct: s.endBatteryPct ?? "-",
      ChargingMinutes: s.totalChargingMinutes ?? "-",
      OvertimeMinutes: s.overtimeMinutes ?? 0,
      TariffPeriod: EV_TARIFF_META[s.tariffPeriod].shortLabel,
      TariffRateTHB: s.tariffRatePerKwh,
      EnergyKwh: s.energyKwh ?? 0,
      NetCostTHB: s.netCostThb ?? 0,
      Status: s.status,
      StoppedBy: s.stoppedBy || "-",
      StopMethod: s.stopMethod || "-",
      Notes: s.notes || "",
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "EV_Charging_Log");
    XLSX.writeFile(wb, `EV_Charging_Report_${selectedMonth}.xlsx`);
  };

  const breakdownRows = breakdownMode === "vehicle" ? analytics.vehicleRows : analytics.bayRows;

  return (
    <div className="space-y-3.5">
      {/* 1. Real-Time Alert Strip for Full 100% Bays (Calculation Stopped — Waiting for Stop Press) */}
      {fullOrOverdueList.length > 0 && (
        <div className="rounded-[6px] border border-[#b7e4c7] bg-[#f0fdf4] px-3.5 py-2.5 dark:border-emerald-500/40 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12px] text-[#0f5132] dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#107e3e] dark:text-emerald-400" />
              <span className="font-bold">
                {isEn
                  ? "100% Full (Calculation Stopped — Awaiting Stop Press):"
                  : "เต็ม 100% แล้ว (หยุดคำนวณอัตโนมัติ — รอพนักงานกดหยุดชาร์จ):"}
              </span>
              {fullOrOverdueList.map(({ session, live }, i) => (
                <span key={session.id} className="font-mono tabular-nums">
                  {i > 0 ? " · " : ""}
                  <strong>{session.chargerId}</strong> ({session.vehicleId}{" "}
                  {isEn
                    ? `100% @ ${formatTimeHm(live.estimatedFullTimeMs)}`
                    : `เต็ม ${formatTimeHm(live.estimatedFullTimeMs)} น.`}
                  )
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {fullOrOverdueList.map(({ session }) => (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => onOpenForceStopModal(session)}
                  className={BTN_COMPACT_DANGER}
                >
                  <Square className="h-3 w-3" />
                  {isEn ? `Force Stop ${session.chargerId}` : `สั่งหยุด ${session.chargerId}`}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. Dynamic Supervisor Control Deck */}
      <div className={PANEL}>
        <div className={PANEL_HEADER}>
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#087eaf] dark:text-[#38bdf8]" />
            <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              {isEn
                ? `Live Charger Station Control (${bayRangeLabel} · ${bays.length} Bays)`
                : `แผงควบคุมสถานะตู้ชาร์จ ${bayRangeLabel} (${bays.length} ตู้ · เรียลไทม์)`}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[11.5px] text-[#5b6770] dark:text-slate-300">
            <div className="flex items-center gap-2">
              <span>
                {isEn ? "Active:" : "กำลังชาร์จ:"}{" "}
                <strong className="font-mono tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                  {activeSessions.length}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isEn ? "Ready:" : "ว่าง:"}{" "}
                <strong className="font-mono tabular-nums text-[#107e3e] dark:text-emerald-400">
                  {bays.filter((b) => b.bayStatus === "available" && !activeByBay.has(b.bayCode)).length}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isEn ? "Maint:" : "ซ่อมบำรุง:"}{" "}
                <strong className="font-mono tabular-nums text-[#bb0000] dark:text-rose-400">
                  {bays.filter((b) => b.bayStatus === "maintenance").length}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAddBayModal}
              className="inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] bg-[#087eaf] px-2.5 !text-[11px] font-semibold !leading-none text-white transition-colors hover:bg-[#076a94] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {isEn ? "Add Charger" : "เพิ่มตู้ชาร์จ"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2 lg:grid-cols-5">
          {bays.map((bay) => {
            const active = activeByBay.get(bay.bayCode);
            const isMaint = bay.bayStatus === "maintenance";
            const live = active
              ? computeRealTimeChargingMetrics({
                  startTimeMs: active.startTimeMs,
                  startBatteryPct: active.startBatteryPct,
                  tariffRatePerKwh: active.tariffRatePerKwh,
                  nowMs,
                  chargerPowerKw: active.chargerPowerKw,
                })
              : null;

            return (
              <div
                key={bay.bayCode}
                className={`flex flex-col justify-between rounded-[5px] border p-3 ${
                  isMaint
                    ? "border-[#f5c2c7] bg-[#fff5f5]/50 dark:border-rose-500/35 dark:bg-rose-950/20"
                    : active
                    ? live?.isFull
                      ? "border-[#b7e4c7] bg-[#f0fdf4]/60 dark:border-emerald-500/40 dark:bg-emerald-950/20"
                      : "border-[#b8dff0] bg-[#edf7fb]/50 dark:border-[#087eaf]/50 dark:bg-[#0f294a]/40"
                    : "border-[#d9e0e5] bg-white dark:border-[#1e3a5f] dark:bg-[#0c1930]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="font-mono text-[13.5px] font-bold text-[#1d2d3e] dark:text-slate-100"
                      title={bay.label}
                    >
                      {bay.bayCode}
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        isMaint
                          ? "text-[#bb0000] dark:text-rose-400"
                          : active
                          ? live?.isFull
                            ? "text-[#107e3e] dark:text-emerald-400"
                            : "text-[#087eaf] dark:text-[#38bdf8]"
                          : "text-[#107e3e] dark:text-emerald-400"
                      }`}
                    >
                      {isMaint
                        ? isEn
                          ? "Maintenance"
                          : "ชำรุด/ซ่อม"
                        : active
                        ? live?.isFull
                          ? isEn
                            ? "Full 100%"
                            : "เต็ม 100%"
                          : isEn
                          ? "Charging"
                          : "กำลังชาร์จ"
                        : isEn
                        ? "Available"
                        : "พร้อมใช้"}
                    </span>
                  </div>

                  {active && live ? (
                    <div className="mt-2 space-y-1.5 text-[11.5px]">
                      <div className="flex items-center justify-between font-mono font-bold text-[#1d2d3e] dark:text-slate-100">
                        <span>{active.vehicleId}</span>
                        <span className="tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                          {active.startBatteryPct}%→{live.currentBatteryPct.toFixed(0)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e5eaee] dark:bg-[#1e3a5f]">
                        <div
                          className={`h-full ${
                            live.isFull
                              ? "bg-[#107e3e]"
                              : "bg-[#087eaf] dark:bg-[#38bdf8]"
                          }`}
                          style={{ width: `${Math.min(100, live.progressPct)}%` }}
                        />
                      </div>
                      <div className="truncate text-[11px] text-[#5b6770] dark:text-slate-300">
                        {active.driverName} · {formatTimeHm(active.startTimeMs)}
                      </div>
                      <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#5b6770] dark:text-slate-400">
                        <span>{live.accumulatedKwh.toFixed(2)} kWh</span>
                        <span className="font-semibold text-[#107e3e] dark:text-emerald-400">
                          ฿{live.accumulatedCostThb.toFixed(2)}
                        </span>
                      </div>
                      <div
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          live.isFull
                            ? "text-[#107e3e] dark:text-emerald-400"
                            : "text-[#32363a] dark:text-slate-200"
                        }`}
                      >
                        {live.isFull
                          ? isEn
                            ? `100% Frozen (${formatTimeHm(live.estimatedFullTimeMs)})`
                            : `เต็ม 100% · หยุดคำนวณแล้ว`
                          : `${isEn ? "Left" : "เหลือ"} ${formatCountdownHms(live.remainingMinutes)}`}
                      </div>
                    </div>
                  ) : isMaint ? (
                    <div className="mt-2 text-[11.5px] text-[#7a0000] dark:text-rose-300">
                      {bay.maintenanceNote || (isEn ? "Out of service" : "ปิดซ่อมบำรุงชั่วคราว")}
                    </div>
                  ) : (
                    <div className="mt-2 text-[11.5px] text-[#5b6770] dark:text-slate-400">
                      {bay.powerKw} kW · {isEn ? "Standby & ready" : "ว่างพร้อมให้บริการ"}
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f]">
                  {active ? (
                    <button
                      type="button"
                      onClick={() => onOpenForceStopModal(active)}
                      className={`${BTN_COMPACT_DANGER} w-full`}
                    >
                      <Square className="h-3 w-3" />
                      {isEn ? "Force Stop" : "สั่งหยุดชาร์จแทน"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenBayModal(bay)}
                      className={`${BTN_COMPACT_SECONDARY} w-full`}
                    >
                      {isMaint ? (
                        <>
                          <CheckCircle2 className="h-3 w-3 text-[#107e3e] dark:text-emerald-400" />
                          {isEn ? "Manage / Enable" : "เปิดใช้งาน / ตั้งค่า"}
                        </>
                      ) : (
                        <>
                          <Wrench className="h-3 w-3" />
                          {isEn ? "Manage Bay" : "ตั้งค่า / แจ้งชำรุด"}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Compact Filter Bar & Actions */}
      <div className={PANEL}>
        <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-3 lg:grid-cols-12 items-end">
          <div className="lg:col-span-2">
            <label className={LABEL_CLS}>{isEn ? "Month" : "เดือน"}</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className={SELECT_CLS}
            >
              <option value="all">{isEn ? "All Months" : "ทุกเดือนทั้งหมด"}</option>
              {monthOptions.map((ym) => (
                <option key={ym} value={ym}>
                  {ym}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className={LABEL_CLS}>{isEn ? "Vehicle" : "เบอร์รถ"}</label>
            <select
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              className={SELECT_CLS}
            >
              <option value="all">{isEn ? "All Vehicles" : "รถทุกคัน"}</option>
              {vehicleOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1">
            <label className={LABEL_CLS}>{isEn ? "Bay" : "ตู้ชาร์จ"}</label>
            <select
              value={bayFilter}
              onChange={(e) => setBayFilter(e.target.value)}
              className={SELECT_CLS}
            >
              <option value="all">{isEn ? "All" : "ทุกตู้"}</option>
              {bayFilterOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className={LABEL_CLS}>{isEn ? "Tariff" : "ช่วงค่าไฟ"}</label>
            <select
              value={tariffFilter}
              onChange={(e) => setTariffFilter(e.target.value)}
              className={SELECT_CLS}
            >
              <option value="all">{isEn ? "All Tariffs" : "ทุกช่วงเวลา"}</option>
              <option value="peak">Peak (4.1839 ฿)</option>
              <option value="normal">Normal (3.5000 ฿)</option>
              <option value="off_peak">Off-Peak (2.6037 ฿)</option>
            </select>
          </div>

          <div className="lg:col-span-1">
            <label className={LABEL_CLS}>{isEn ? "Status" : "สถานะ"}</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={SELECT_CLS}
            >
              <option value="all">{isEn ? "All" : "ทั้งหมด"}</option>
              <option value="charging">{isEn ? "Charging" : "กำลังชาร์จ"}</option>
              <option value="completed">{isEn ? "Completed" : "เสร็จสิ้น"}</option>
              <option value="cancelled">{isEn ? "Cancelled" : "ยกเลิก"}</option>
            </select>
          </div>

          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <label className={LABEL_CLS}>{isEn ? "Search" : "ค้นหา"}</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5b6770] dark:text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEn ? "Driver, vehicle, code..." : "คนขับ, รถ, รหัสรอบ..."}
                className={`${INPUT_CLS} pl-8`}
              />
            </div>
          </div>

          <div className="col-span-2 flex items-center justify-end gap-1.5 sm:col-span-3 lg:col-span-2">
            <button
              type="button"
              onClick={onRefresh}
              className={BTN_SECONDARY}
              title={isEn ? "Refresh data" : "รีเฟรชข้อมูล"}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              {isEn ? "Sync" : "รีเฟรช"}
            </button>
            <button type="button" onClick={handleExportExcel} className={BTN_PRIMARY}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </button>
          </div>
        </div>
      </div>

      {/* 4. Unified 6-KPI Strip */}
      <div className={PANEL}>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 dark:divide-[#1e3a5f]">
          <div className={KPI_CELL}>
            <span className={KPI_LABEL}>{isEn ? "Total Energy" : "พลังงานไฟฟ้ารวม"}</span>
            <span className="mt-1 font-mono text-[16px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
              {fmtNum(analytics.totalKwh, 2)} kWh
            </span>
            <span className="mt-0.5 text-[10.5px] text-[#5b6770] dark:text-slate-400">
              {analytics.completedCount} {isEn ? "completed sessions" : "รอบชาร์จเสร็จสิ้น"}
            </span>
          </div>

          <div className={KPI_CELL}>
            <span className={KPI_LABEL}>{isEn ? "Net Electricity Cost" : "ค่าไฟฟ้าสุทธิรวม"}</span>
            <span className="mt-1 font-mono text-[16px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
              ฿{fmtNum(analytics.totalCost, 2)}
            </span>
            <span className="mt-0.5 text-[10.5px] text-[#5b6770] dark:text-slate-400">
              {isEn ? "Auto-synced to ฿/Ton" : "เชื่อมรายงานบาท/ตันแล้ว"}
            </span>
          </div>

          <div className={KPI_CELL}>
            <span className={KPI_LABEL}>{isEn ? "Avg Rate / kWh" : "ต้นทุนเฉลี่ยต่อหน่วย"}</span>
            <span className="mt-1 font-mono text-[16px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
              {analytics.avgRate > 0 ? `฿${fmtNum(analytics.avgRate, 4)}` : "—"}
            </span>
            <span className="mt-0.5 text-[10.5px] text-[#5b6770] dark:text-slate-400">
              {isEn ? "Blended TOU rate" : "เฉลี่ยตามช่วงเวลา"}
            </span>
          </div>

          <div className={KPI_CELL}>
            <span className={KPI_LABEL}>{isEn ? "Avg Charge Duration" : "เวลาชาร์จเฉลี่ย"}</span>
            <span className="mt-1 font-mono text-[16px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
              {analytics.avgMinutes > 0 ? `${fmtNum(analytics.avgMinutes, 1)} ${isEn ? "min" : "นาที"}` : "—"}
            </span>
            <span className="mt-0.5 text-[10.5px] text-[#5b6770] dark:text-slate-400">
              {isEn ? "Per completed session" : "ต่อรอบที่ชาร์จเสร็จ"}
            </span>
          </div>

          <div className={KPI_CELL}>
            <span className={KPI_LABEL}>{isEn ? "Peak Cost Share" : "สัดส่วนค่าไฟช่วง Peak"}</span>
            <span
              className={`mt-1 font-mono text-[16px] font-bold leading-tight tabular-nums ${
                analytics.peakSharePct > 30
                  ? "text-[#bb0000] dark:text-rose-400"
                  : "text-[#1d2d3e] dark:text-slate-100"
              }`}
            >
              {fmtNum(analytics.peakSharePct, 1)}%
            </span>
            <span className="mt-0.5 text-[10.5px] text-[#5b6770] dark:text-slate-400">
              {isEn ? "Saveable:" : "ประหยัดได้หากย้าย:"} ฿{fmtNum(analytics.potentialPeakSavings, 0)}
            </span>
          </div>

          <div className={KPI_CELL}>
            <span className={KPI_LABEL}>{isEn ? "Overtime / Unlocks" : "เลยเวลา / ปลดล็อกไมล์"}</span>
            <span className="mt-1 font-mono text-[16px] font-bold leading-tight tabular-nums text-[#c66900] dark:text-amber-400">
              {analytics.overtimeCount} / {analytics.overrideCount}
            </span>
            <span className="mt-0.5 text-[10.5px] text-[#5b6770] dark:text-slate-400">
              {isEn ? "Overtime · Meter overrides" : "เกินเวลา · ปลดล็อกไมล์"}
            </span>
          </div>
        </div>
      </div>

      {/* 5. Tariff Optimization & Per-Vehicle / Per-Bay Breakdown */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        {/* TOU Tariff Breakdown */}
        <div className={`${PANEL} lg:col-span-5`}>
          <div className={PANEL_HEADER}>
            <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              {isEn ? "TOU Electricity Tariff Breakdown" : "โครงสร้างค่าไฟฟ้าตามช่วงเวลา (TOU Tariff)"}
            </h3>
            <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
              Peak · Normal · Off-Peak
            </span>
          </div>
          <div className="space-y-3 p-3.5">
            {(["peak", "normal", "off_peak"] as EvTariffPeriod[]).map((period) => {
              const meta = EV_TARIFF_META[period];
              const stat = analytics.byTariff[period];
              const sharePct = analytics.totalCost > 0 ? (stat.cost / analytics.totalCost) * 100 : 0;
              const barColor =
                period === "peak"
                  ? "bg-[#bb0000] dark:bg-rose-400"
                  : period === "off_peak"
                  ? "bg-[#107e3e] dark:bg-emerald-400"
                  : "bg-[#d97706] dark:bg-amber-400";
              return (
                <div key={period} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-[12px]">
                    <div className="min-w-0">
                      <span className="font-bold text-[#1d2d3e] dark:text-slate-100">
                        {meta.shortLabel}
                      </span>{" "}
                      <span className="font-mono text-[11px] text-[#5b6770] dark:text-slate-400">
                        ({meta.ratePerKwh.toFixed(4)} ฿) · {stat.count} {isEn ? "chgs" : "รอบ"}
                      </span>
                    </div>
                    <div className="shrink-0 font-mono text-[12px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                      ฿{fmtNum(stat.cost, 2)}{" "}
                      <span className="text-[11px] font-normal text-[#5b6770] dark:text-slate-400">
                        ({fmtNum(sharePct, 1)}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e5eaee] dark:bg-[#1e3a5f]">
                    <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, sharePct)}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#5b6770] dark:text-slate-400">
                    <span>{isEn ? meta.windowDescEn : meta.windowDescTh}</span>
                    <span className="font-mono tabular-nums">{fmtNum(stat.kwh, 2)} kWh</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Per-Vehicle / Per-Bay Utilization Table */}
        <div className={`${PANEL} lg:col-span-7`}>
          <div className={PANEL_HEADER}>
            <div className="flex items-center gap-2">
              <BatteryCharging className="h-4 w-4 text-[#087eaf] dark:text-[#38bdf8]" />
              <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {breakdownMode === "vehicle"
                  ? isEn
                    ? "Consumption by EV Vehicle"
                    : "สรุปการใช้ไฟฟ้าแยกตามเบอร์รถ"
                  : isEn
                  ? `Utilization by Charger Bay (${bayRangeLabel})`
                  : `สรุปการใช้งานแยกตามตู้ชาร์จ (${bayRangeLabel} · ${bays.length} ตู้)`}
              </h3>
            </div>
            <div className="inline-flex h-[26px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:divide-[#1e3a5f]">
              <button
                type="button"
                onClick={() => setBreakdownMode("vehicle")}
                className={`px-2.5 !text-[11px] font-semibold !leading-none cursor-pointer ${
                  breakdownMode === "vehicle"
                    ? "bg-[#087eaf] text-white"
                    : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200"
                }`}
              >
                {isEn ? "By Vehicle" : "รายคัน"}
              </button>
              <button
                type="button"
                onClick={() => setBreakdownMode("bay")}
                className={`px-2.5 !text-[11px] font-semibold !leading-none cursor-pointer ${
                  breakdownMode === "bay"
                    ? "bg-[#087eaf] text-white"
                    : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200"
                }`}
              >
                {isEn ? "By Bay" : "รายตู้"}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className={THEAD_ROW}>
                  <th className="px-3 py-1.5 whitespace-nowrap">
                    {breakdownMode === "vehicle"
                      ? isEn
                        ? "Vehicle ID"
                        : "เบอร์รถ"
                      : isEn
                      ? "Bay"
                      : "ตู้ชาร์จ"}
                  </th>
                  <th className="px-2.5 py-1.5 text-right whitespace-nowrap">
                    {isEn ? "Sessions" : "จำนวนรอบ"}
                  </th>
                  <th className="px-2.5 py-1.5 text-right whitespace-nowrap">
                    {isEn ? "Avg +% SoC" : "เฉลี่ย +%แบต"}
                  </th>
                  <th className="px-2.5 py-1.5 text-right whitespace-nowrap">
                    {isEn ? "Energy (kWh)" : "พลังงาน (kWh)"}
                  </th>
                  <th className="px-2.5 py-1.5 text-right whitespace-nowrap">
                    {isEn ? "Peak kWh" : "Peak kWh"}
                  </th>
                  <th className="px-3 py-1.5 text-right whitespace-nowrap">
                    {isEn ? "Net Cost (฿)" : "ค่าไฟสุทธิ (฿)"}
                  </th>
                </tr>
              </thead>
              <tbody className={TBODY_DIVIDE}>
                {breakdownRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[#5b6770] dark:text-slate-400">
                      {isEn ? "No completed sessions in selected filter." : "ไม่มีข้อมูลรอบชาร์จที่เสร็จสิ้นในช่วงที่เลือก"}
                    </td>
                  </tr>
                ) : (
                  breakdownRows.map((row) => (
                    <tr
                      key={row.key}
                      className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                    >
                      <td className="px-3 py-1.5 font-mono font-bold whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                        {row.key}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                        {row.count}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap text-[#5b6770] dark:text-slate-300">
                        {row.count > 0 ? `+${fmtNum(row.pctGainSum / row.count, 1)}%` : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                        {fmtNum(row.kwh, 2)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap text-[#bb0000] dark:text-rose-400">
                        {row.peakKwh > 0 ? fmtNum(row.peakKwh, 2) : "—"}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono font-bold tabular-nums whitespace-nowrap text-[#107e3e] dark:text-emerald-400">
                        ฿{fmtNum(row.cost, 2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 6. Full Charging Session Ledger Table */}
      <div className={PANEL}>
        <div className={PANEL_HEADER}>
          <div className="flex items-center gap-2">
            <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
              {isEn ? "Complete EV Charging Session Log" : "ประวัติและรายการชาร์จไฟรถไฟฟ้าทั้งหมด"}
            </h3>
            <span className="font-mono text-[11px] tabular-nums text-[#5b6770] dark:text-slate-400">
              ({filteredSessions.length} {isEn ? "records" : "รายการ"})
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className={THEAD_ROW}>
                <th className="px-3 py-1.5 whitespace-nowrap">{isEn ? "Date / Time" : "วันที่ / เวลา"}</th>
                <th className="px-2.5 py-1.5 whitespace-nowrap">{isEn ? "Bay" : "ตู้"}</th>
                <th className="px-2.5 py-1.5 whitespace-nowrap">{isEn ? "Vehicle" : "เบอร์รถ"}</th>
                <th className="px-2.5 py-1.5 whitespace-nowrap">{isEn ? "Driver" : "พนักงาน"}</th>
                <th className="px-2.5 py-1.5 text-right whitespace-nowrap">{isEn ? "KM / Hr" : "ไมล์ KM / ชม."}</th>
                <th className="px-2.5 py-1.5 text-right whitespace-nowrap">{isEn ? "Battery %" : "แบต (%)"}</th>
                <th className="px-2.5 py-1.5 text-right whitespace-nowrap">{isEn ? "Duration" : "เวลาชาร์จ"}</th>
                <th className="px-2.5 py-1.5 whitespace-nowrap">{isEn ? "Tariff" : "ช่วงค่าไฟ"}</th>
                <th className="px-2.5 py-1.5 text-right whitespace-nowrap">kWh</th>
                <th className="px-2.5 py-1.5 text-right whitespace-nowrap">{isEn ? "Cost (฿)" : "ค่าไฟ (฿)"}</th>
                <th className="px-2.5 py-1.5 whitespace-nowrap">{isEn ? "Status" : "สถานะ"}</th>
                <th className="px-3 py-1.5 text-right whitespace-nowrap">{isEn ? "Actions" : "จัดการ"}</th>
              </tr>
            </thead>
            <tbody className={TBODY_DIVIDE}>
              {filteredSessions.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-[#5b6770] dark:text-slate-400">
                    {isEn
                      ? "No charging sessions match the current filters."
                      : "ไม่พบประวัติการชาร์จไฟตามเงื่อนไขที่เลือก"}
                  </td>
                </tr>
              ) : (
                filteredSessions.map((s) => {
                  const isCharging = s.status === "charging";
                  const live = isCharging
                    ? computeRealTimeChargingMetrics({
                        startTimeMs: s.startTimeMs,
                        startBatteryPct: s.startBatteryPct,
                        tariffRatePerKwh: s.tariffRatePerKwh,
                        nowMs,
                        chargerPowerKw: s.chargerPowerKw,
                      })
                    : null;

                  const endPctDisplay = isCharging
                    ? live!.currentBatteryPct
                    : s.endBatteryPct ?? s.startBatteryPct;
                  const durationDisplay = isCharging
                    ? live!.elapsedMinutes
                    : s.totalChargingMinutes ?? 0;
                  const kwhDisplay = isCharging ? live!.accumulatedKwh : s.energyKwh ?? 0;
                  const costDisplay = isCharging ? live!.accumulatedCostThb : s.netCostThb ?? 0;

                  const statusLabel = (st: EvChargingSessionStatus) => {
                    if (st === "charging") return isEn ? "Charging" : "กำลังชาร์จ";
                    if (st === "completed") return isEn ? "Completed" : "เสร็จสิ้น";
                    return isEn ? "Cancelled" : "ยกเลิก";
                  };

                  return (
                    <tr
                      key={s.id}
                      className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                    >
                      <td className="px-3 py-1.5 font-mono text-[11.5px] tabular-nums whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                        <div>{s.workDate}</div>
                        <div className="text-[10.5px] text-[#5b6770] dark:text-slate-400">
                          {formatTimeHm(s.startTimeMs)} → {s.endTimeMs ? formatTimeHm(s.endTimeMs) : "..."}
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 font-mono font-bold whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                        {s.chargerId}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono font-semibold whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                        {s.vehicleId}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-[#32363a] dark:text-slate-200">
                        <div>{s.driverName}</div>
                        {s.stopMethod === "supervisor_force" && (
                          <div className="text-[10.5px] text-[#c66900] dark:text-amber-400">
                            {isEn ? `Force-stopped by ${s.stoppedBy}` : `หัวหน้าหยุดแทน: ${s.stoppedBy}`}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-[11.5px] tabular-nums whitespace-nowrap text-[#32363a] dark:text-slate-200">
                        <div>{s.startOdometerKm.toLocaleString("en-US")} KM</div>
                        <div className="text-[10.5px] text-[#5b6770] dark:text-slate-400">
                          {s.startHourMeter.toLocaleString("en-US")} Hr
                          {s.meterOverrideUsed && (
                            <span className="ml-1 font-sans font-semibold text-[#c66900] dark:text-amber-400">
                              · {isEn ? "Unlocked" : "ปลดล็อก"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                        {s.startBatteryPct}% → <strong>{endPctDisplay.toFixed(0)}%</strong>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap text-[#32363a] dark:text-slate-200">
                        <div>
                          {durationDisplay.toFixed(1)} {isEn ? "m" : "น."}
                        </div>
                        {(s.overtimeMinutes ?? 0) >= 1 && (
                          <div className="text-[10.5px] font-semibold text-[#bb0000] dark:text-rose-400">
                            +{(s.overtimeMinutes ?? 0).toFixed(0)} {isEn ? "m over" : "น. เกิน"}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span
                          className={`font-semibold text-[11.5px] ${
                            s.tariffPeriod === "peak"
                              ? "text-[#bb0000] dark:text-rose-400"
                              : s.tariffPeriod === "off_peak"
                              ? "text-[#107e3e] dark:text-emerald-400"
                              : "text-[#c66900] dark:text-amber-400"
                          }`}
                        >
                          {EV_TARIFF_META[s.tariffPeriod].shortLabel}
                        </span>
                        <div className="font-mono text-[10.5px] tabular-nums text-[#5b6770] dark:text-slate-400">
                          {s.tariffRatePerKwh.toFixed(4)}
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                        {fmtNum(kwhDisplay, 2)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold tabular-nums whitespace-nowrap text-[#107e3e] dark:text-emerald-400">
                        ฿{fmtNum(costDisplay, 2)}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span
                          className={`text-[11.5px] font-bold ${
                            s.status === "charging"
                              ? live?.isFull
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : "text-[#087eaf] dark:text-[#38bdf8]"
                              : s.status === "completed"
                              ? "text-[#107e3e] dark:text-emerald-400"
                              : "text-[#5b6770] dark:text-slate-400"
                          }`}
                        >
                          {s.status === "charging" && live?.isFull
                            ? isEn
                              ? "100% (Awaiting Stop)"
                              : "เต็ม 100% (รอกดหยุด)"
                            : statusLabel(s.status)}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {isCharging && (
                            <button
                              type="button"
                              onClick={() => onOpenForceStopModal(s)}
                              className={BTN_COMPACT_DANGER}
                              title={isEn ? "Force Stop" : "สั่งหยุดชาร์จแทน"}
                            >
                              <Square className="h-3 w-3" />
                              {isEn ? "Stop" : "หยุด"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenEditModal(s)}
                            className={BTN_COMPACT_SECONDARY}
                            title={isEn ? "Edit / Unlock" : "แก้ไข / ปลดล็อก"}
                          >
                            <Edit3 className="h-3 w-3" />
                            {isEn ? "Edit" : "แก้ไข"}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSession(s)}
                            className={BTN_COMPACT_DANGER}
                            title={isEn ? "Delete record" : "ลบรายการ"}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
