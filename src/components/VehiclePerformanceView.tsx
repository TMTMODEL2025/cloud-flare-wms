/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  Edit3,
  FileSpreadsheet,
  FileText,
  Fuel,
  Gauge,
  Info,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Target,
  Truck,
  XCircle,
  Zap,
} from "lucide-react";
import { Vehicle } from "../types/officer";
import { useLanguage } from "../contexts/LanguageContext";
import {
  MhFuelStockRecord,
  MhMaintenanceRecord,
  MhPmScheduleRecord,
  MhPreStartInspectionRecord,
  MhTireStockRecord,
  MhTransferRecord,
  fetchMhFuelStockOnce,
  fetchMhMaintenanceOnce,
  fetchMhPmSchedulesOnce,
  fetchMhPreStartInspectionsOnce,
  fetchMhTireStockOnce,
  fetchMhTransfersOnce,
} from "../services/forkliftDataService";
import {
  EMPTY_TARGET_CONFIG,
  VehicleMonthlyMeterOverrideDoc,
  VehiclePerfGroupKey,
  VehiclePerfTargetConfig,
  fetchVehicleMeterOverridesForYears,
  fetchVehiclePerfTargetConfig,
  saveVehicleMeterOverrideEntry,
  saveVehiclePerfTargetConfig,
} from "../services/vehiclePerformanceService";
import {
  EV_CHARGING_UPDATED_EVENT,
  EvChargingSessionRecord,
  fetchEvChargingSessionsOnce,
} from "../services/evChargingService";
import {
  FleetAggregatedKpis,
  KpiComparisonDelta,
  VehiclePeriodPerformance,
  buildVehiclePerformanceDataset,
  getPerfGroupLabel,
} from "../utils/vehiclePerformanceAnalytics";
import { THAI_MONTHS } from "../utils/movingCostReport";
import { exportVehiclePerformanceExcel } from "../utils/vehiclePerformanceExport";
import {
  MonthlyMeterOverrideModal,
  TargetKmConfigModal,
  VehicleDrilldownDrawer,
} from "./VehiclePerformanceModals";

interface VehiclePerformanceViewProps {
  vehicles: Vehicle[];
  currentUserName?: string;
}

type PerfTabId =
  | "overview"
  | "distance"
  | "trips"
  | "cost"
  | "fuel"
  | "ev"
  | "executive_report";

type VehicleTypeFilter = "all" | "ice" | "ev" | "tt_sc" | "ttev" | "fl" | "ttl";

// ============================================================================
// SAP Fiori Horizon Compact Tokens (Harmonized with TransportOperations)
// ============================================================================
const PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const LABEL_CLS =
  "mb-1 flex items-center gap-1.5 truncate text-[11.5px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200";
const INPUT_CLS =
  "h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const SELECT_CLS = `${INPUT_CLS} cursor-pointer`;
const BTN_BASE =
  "inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[12px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const BTN_PRIMARY = `${BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const BTN_SECONDARY = `${BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const BTN_COMPACT_BASE =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const BTN_COMPACT_PRIMARY = `${BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const BTN_COMPACT_SECONDARY = `${BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const KPI_CELL = "flex min-w-0 flex-col justify-center px-3 py-2 sm:px-3.5 sm:py-2.5";
const KPI_LABEL =
  "truncate text-[11px] font-semibold leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";
const THEAD_ROW =
  "border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300";
const TBODY_DIVIDE = "divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]";

function fmt(val: number | null | undefined, decimals = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtCurrency(val: number | null | undefined, decimals = 0): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return `฿${val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function DeltaBadge({
  diff,
  unit = "",
  label,
  lowerIsBetter = false,
  decimals = 1,
}: {
  diff: number | null | undefined;
  unit?: string;
  label: string;
  lowerIsBetter?: boolean;
  decimals?: number;
}) {
  if (diff === null || diff === undefined || !Number.isFinite(diff)) {
    return (
      <span className="text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
        {label}: —
      </span>
    );
  }
  const isPositive = diff > 0;
  const isZero = Math.abs(diff) < 0.005;
  const isGood = isZero ? null : lowerIsBetter ? !isPositive : isPositive;
  const colorCls =
    isGood === null
      ? "text-slate-500 dark:text-slate-400"
      : isGood
      ? "text-emerald-700 dark:text-emerald-400"
      : "text-rose-700 dark:text-rose-400";

  return (
    <span className={`inline-flex items-center gap-0.5 text-[10.5px] font-semibold tabular-nums ${colorCls}`}>
      <span className="text-[10px] font-medium text-[#556b82] dark:text-slate-400">{label}</span>
      {!isZero && (isPositive ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />)}
      <span>
        {isPositive ? "+" : ""}
        {fmt(diff, decimals)}
        {unit}
      </span>
    </span>
  );
}

function AchievementStatusTag({
  pct,
  hasTarget,
  isEn,
}: {
  pct: number | null;
  hasTarget: boolean;
  isEn: boolean;
}) {
  if (!hasTarget) {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
        <Info size={11} />
        {isEn ? "No Target" : "ยังไม่ตั้งเป้า"}
      </span>
    );
  }
  if (pct === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        <AlertTriangle size={11} />
        {isEn ? "No Meter" : "ไม่มีเลขไมล์"}
      </span>
    );
  }
  if (pct >= 100) {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
        <CheckCircle2 size={11} />
        {isEn ? "On Target" : "บรรลุเป้า"}
      </span>
    );
  }
  if (pct >= 80) {
    return (
      <span className="inline-flex items-center gap-1 rounded-[4px] border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
        <AlertTriangle size={11} />
        {isEn ? "Near Target" : "ใกล้เป้า"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-[4px] border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
      <XCircle size={11} />
      {isEn ? "Below Target" : "ต่ำกว่าเป้า"}
    </span>
  );
}

export function VehiclePerformanceView({
  vehicles,
  currentUserName = "WMS User",
}: VehiclePerformanceViewProps) {
  const { language } = useLanguage();
  const isEn = language === "en";

  const now = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState<number>(() => now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number | "all">(
    () => now.getMonth() + 1
  );
  const [typeFilter, setTypeFilter] = useState<VehicleTypeFilter>("all");
  const [vehicleSearch, setVehicleSearch] = useState<string>("");
  const [selectedVehicleIdFilter, setSelectedVehicleIdFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<PerfTabId>("overview");
  const [showAnomaliesDetail, setShowAnomaliesDetail] = useState<boolean>(false);

  // Modals & Drawers
  const [isTargetModalOpen, setIsTargetModalOpen] = useState<boolean>(false);
  const [meterModalState, setMeterModalState] = useState<{
    isOpen: boolean;
    month: number;
    vehicleId?: string;
  }>({ isOpen: false, month: now.getMonth() + 1 });
  const [drilldownVehicleId, setDrilldownVehicleId] = useState<string | null>(null);

  // Live Operational Data
  const [transfers, setTransfers] = useState<MhTransferRecord[]>([]);
  const [preStartRecords, setPreStartRecords] = useState<MhPreStartInspectionRecord[]>([]);
  const [fuelRecords, setFuelRecords] = useState<MhFuelStockRecord[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MhMaintenanceRecord[]>([]);
  const [pmSchedules, setPmSchedules] = useState<MhPmScheduleRecord[]>([]);
  const [tireRecords, setTireRecords] = useState<MhTireStockRecord[]>([]);
  const [evChargingSessions, setEvChargingSessions] = useState<EvChargingSessionRecord[]>([]);
  const [targetConfig, setTargetConfig] = useState<VehiclePerfTargetConfig>(EMPTY_TARGET_CONFIG);
  const [meterOverrides, setMeterOverrides] = useState<
    Record<string, VehicleMonthlyMeterOverrideDoc>
  >({});

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");
  const [loadWarning, setLoadWarning] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setIsRefreshing(true);
      else setIsLoading(true);
      setLoadWarning(null);

      // Scoped range covers selectedYear and selectedYear - 1 (for YoY), plus Dec of selectedYear - 2 for Jan continuity
      const startTwoYear = `${selectedYear - 1}-01-01`;
      const endTwoYear = `${selectedYear}-12-31`;
      const preStartFrom = `${selectedYear - 2}-12-01`;

      try {
        // Wave 1: Primary operational telemetry + config/overrides
        const wave1 = await Promise.allSettled([
          fetchMhTransfersOnce({ startDate: startTwoYear, endDate: endTwoYear, forceRefresh }),
          fetchMhPreStartInspectionsOnce({
            startDate: preStartFrom,
            endDate: endTwoYear,
            forceRefresh,
          }),
          fetchVehiclePerfTargetConfig(forceRefresh),
          fetchVehicleMeterOverridesForYears(
            [selectedYear, selectedYear - 1, selectedYear - 2],
            forceRefresh
          ),
        ]);

        // Wave 2: Direct cost & EV energy datasets
        const wave2 = await Promise.allSettled([
          fetchMhFuelStockOnce({ startDate: startTwoYear, endDate: endTwoYear, forceRefresh }),
          fetchMhMaintenanceOnce({ startDate: startTwoYear, endDate: endTwoYear, forceRefresh }),
          fetchMhPmSchedulesOnce(forceRefresh),
          fetchMhTireStockOnce({ startDate: startTwoYear, endDate: endTwoYear, forceRefresh }),
          fetchEvChargingSessionsOnce({ forceRefresh, maxDocs: 1000 }),
        ]);

        let failedCount = 0;
        if (wave1[0].status === "fulfilled") setTransfers(wave1[0].value);
        else failedCount++;
        if (wave1[1].status === "fulfilled") setPreStartRecords(wave1[1].value);
        else failedCount++;
        if (wave1[2].status === "fulfilled") setTargetConfig(wave1[2].value);
        else failedCount++;
        if (wave1[3].status === "fulfilled") setMeterOverrides(wave1[3].value);
        else failedCount++;

        if (wave2[0].status === "fulfilled") setFuelRecords(wave2[0].value);
        else failedCount++;
        if (wave2[1].status === "fulfilled") setMaintenanceRecords(wave2[1].value);
        else failedCount++;
        if (wave2[2].status === "fulfilled") setPmSchedules(wave2[2].value);
        else failedCount++;
        if (wave2[3].status === "fulfilled") setTireRecords(wave2[3].value);
        else failedCount++;
        if (wave2[4].status === "fulfilled") setEvChargingSessions(wave2[4].value);
        else failedCount++;

        if (failedCount > 0) {
          setLoadWarning(
            isEn
              ? `${failedCount} dataset(s) responded slowly; showing latest available cached records.`
              : `มีข้อมูล ${failedCount} ส่วนโหลดช้ากว่าปกติ ระบบแสดงข้อมูลล่าสุดที่มีในแคชบางส่วน`
          );
        }

        const ts = new Date();
        setLastSyncedAt(ts.toTimeString().slice(0, 8));
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [selectedYear, isEn]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    const handleEvUpdated = () => {
      fetchEvChargingSessionsOnce({ forceRefresh: true, maxDocs: 1000 })
        .then((rows) => setEvChargingSessions(rows))
        .catch(() => {
          // Non-blocking refresh
        });
    };
    window.addEventListener(EV_CHARGING_UPDATED_EVENT, handleEvUpdated);
    return () => window.removeEventListener(EV_CHARGING_UPDATED_EVENT, handleEvUpdated);
  }, []);

  // Compute full dataset from real WMS records
  const fullDataset = useMemo(() => {
    return buildVehiclePerformanceDataset({
      year: selectedYear,
      selectedMonth,
      vehicles,
      preStartRecords,
      transfers,
      fuelRecords,
      maintenanceRecords,
      pmSchedules,
      tireRecords,
      evChargingSessions,
      targetConfig,
      meterOverrides,
    });
  }, [
    selectedYear,
    selectedMonth,
    vehicles,
    preStartRecords,
    transfers,
    fuelRecords,
    maintenanceRecords,
    pmSchedules,
    tireRecords,
    evChargingSessions,
    targetConfig,
    meterOverrides,
  ]);

  // Apply Vehicle Type & Vehicle ID filters consistently across all 7 tabs
  const filteredVehicles = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    return fullDataset.vehicles.filter((v) => {
      if (typeFilter === "ice" && v.profile.powerType !== "ice") return false;
      if (typeFilter === "ev" && v.profile.powerType !== "ev") return false;
      if (
        (typeFilter === "tt_sc" ||
          typeFilter === "ttev" ||
          typeFilter === "fl" ||
          typeFilter === "ttl") &&
        v.profile.groupId !== typeFilter
      ) {
        return false;
      }
      if (
        selectedVehicleIdFilter !== "all" &&
        v.profile.vehicleId !== selectedVehicleIdFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${v.profile.vehicleId} ${v.profile.description} ${v.profile.vehicleType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [fullDataset.vehicles, typeFilter, selectedVehicleIdFilter, vehicleSearch]);

  const filteredVehicleIdSet = useMemo(
    () => new Set(filteredVehicles.map((v) => v.profile.vehicleId)),
    [filteredVehicles]
  );

  const filteredAnomalies = useMemo(() => {
    return fullDataset.anomalies.filter((a) => filteredVehicleIdSet.has(a.vehicleId));
  }, [fullDataset.anomalies, filteredVehicleIdSet]);

  const isFilteredSubset =
    typeFilter !== "all" ||
    selectedVehicleIdFilter !== "all" ||
    vehicleSearch.trim().length > 0;

  // Dynamic Fleet KPIs matching current filter selection
  const scopedFleetSummary: FleetAggregatedKpis = useMemo(() => {
    if (!isFilteredSubset) return fullDataset.fleetSummary;
    // Re-aggregate over filteredVehicles
    let activeWithDataCount = 0;
    let vehiclesWithDistanceCount = 0;
    let vehiclesWithHoursCount = 0;
    let vehiclesMeetingTargetCount = 0;
    let vehiclesWithTargetCount = 0;
    let sumDist = 0;
    let sumTarget = 0;
    let sumTrips = 0;
    let sumHours = 0;
    let sumTripsOnHours = 0;
    let sumTon = 0;
    let sumTransferMins = 0;
    let sumTimedTrips = 0;
    let sumFuelLiters = 0;
    let sumIceFuelWithHrs = 0;
    let sumIceHrsWithFuel = 0;
    let sumIceDistWithFuel = 0;
    let sumIceFuelWithDist = 0;
    let sumEvEnergyKwh = 0;
    let hasEvEnergyData = false;
    let sumEvKwhWithHrs = 0;
    let sumEvHrsWithKwh = 0;
    let sumFuelCost = 0;
    let sumEvEnergyCost = 0;
    let hasEvCostData = false;
    let sumRepairCost = 0;
    let sumPmCost = 0;
    let sumTireCost = 0;
    let sumTotalCost = 0;

    filteredVehicles.forEach((v) => {
      if (v.hasAnyActivity) activeWithDataCount++;
      if (v.targetDistanceKm > 0) {
        vehiclesWithTargetCount++;
        sumTarget += v.targetDistanceKm;
      }
      if (v.actualDistanceKm !== null) {
        vehiclesWithDistanceCount++;
        sumDist += v.actualDistanceKm;
        if (v.targetDistanceKm > 0 && v.actualDistanceKm >= v.targetDistanceKm) {
          vehiclesMeetingTargetCount++;
        }
      }
      sumTrips += v.totalTrips;
      if (v.operatingHours !== null && v.operatingHours > 0) {
        vehiclesWithHoursCount++;
        sumHours += v.operatingHours;
        sumTripsOnHours += v.totalTrips;
      }
      sumTon += v.totalTon;
      sumTransferMins += v.transferDurationMinutes;
      sumTimedTrips += v.timedTripsCount;
      sumFuelLiters += v.fuelLiters;
      if (v.profile.powerType === "ice") {
        if (v.fuelLiters > 0 && v.operatingHours !== null && v.operatingHours > 0) {
          sumIceFuelWithHrs += v.fuelLiters;
          sumIceHrsWithFuel += v.operatingHours;
        }
        if (v.fuelLiters > 0 && v.actualDistanceKm !== null && v.actualDistanceKm > 0) {
          sumIceDistWithFuel += v.actualDistanceKm;
          sumIceFuelWithDist += v.fuelLiters;
        }
      }
      if (v.evEnergyKwh !== null && v.evEnergyKwh > 0) {
        hasEvEnergyData = true;
        sumEvEnergyKwh += v.evEnergyKwh;
        if (v.operatingHours !== null && v.operatingHours > 0) {
          sumEvKwhWithHrs += v.evEnergyKwh;
          sumEvHrsWithKwh += v.operatingHours;
        }
      }
      if (v.evEnergyCost !== null && v.evEnergyCost > 0) {
        hasEvCostData = true;
        sumEvEnergyCost += v.evEnergyCost;
      }
      sumFuelCost += v.fuelCost;
      sumRepairCost += v.repairCost;
      sumPmCost += v.pmCost;
      sumTireCost += v.tireCost;
      sumTotalCost += v.totalCost;
    });

    const actualDistanceKm = vehiclesWithDistanceCount > 0 ? sumDist : null;
    const performanceGapKm =
      actualDistanceKm !== null && sumTarget > 0 ? actualDistanceKm - sumTarget : null;
    const achievementPct =
      actualDistanceKm !== null && sumTarget > 0 ? (actualDistanceKm / sumTarget) * 100 : null;
    const operatingHours = vehiclesWithHoursCount > 0 ? sumHours : null;

    return {
      vehicleCount: filteredVehicles.length,
      activeWithDataCount,
      vehiclesWithDistanceCount,
      vehiclesWithHoursCount,
      vehiclesMeetingTargetCount,
      vehiclesWithTargetCount,
      actualDistanceKm,
      targetDistanceKm: sumTarget,
      performanceGapKm,
      achievementPct,
      totalTrips: sumTrips,
      operatingHours,
      tripsPerHour:
        operatingHours !== null && operatingHours > 0 ? sumTripsOnHours / operatingHours : null,
      totalTon: sumTon,
      transferDurationMinutes: sumTransferMins,
      avgTripMinutes: sumTimedTrips > 0 ? sumTransferMins / sumTimedTrips : null,
      fuelLiters: sumFuelLiters,
      fuelLitersPerHour:
        sumIceHrsWithFuel > 0 ? sumIceFuelWithHrs / sumIceHrsWithFuel : null,
      kmPerLiter:
        sumIceFuelWithDist > 0 ? sumIceDistWithFuel / sumIceFuelWithDist : null,
      evEnergyKwh: hasEvEnergyData ? sumEvEnergyKwh : null,
      evKwhPerHour: sumEvHrsWithKwh > 0 ? sumEvKwhWithHrs / sumEvHrsWithKwh : null,
      fuelCost: sumFuelCost,
      evEnergyCost: hasEvCostData ? sumEvEnergyCost : null,
      repairCost: sumRepairCost,
      pmCost: sumPmCost,
      tireCost: sumTireCost,
      totalCost: sumTotalCost,
      costPerTon: sumTon > 0 ? sumTotalCost / sumTon : null,
      repairCostPerTon: sumTon > 0 ? sumRepairCost / sumTon : null,
      pmCostPerTon: sumTon > 0 ? sumPmCost / sumTon : null,
      fuelCostPerTon: sumTon > 0 ? (sumFuelCost + sumEvEnergyCost) / sumTon : null,
      tireCostPerTon: sumTon > 0 ? sumTireCost / sumTon : null,
    };
  }, [isFilteredSubset, fullDataset.fleetSummary, filteredVehicles]);

  const drilldownVehicle = useMemo(() => {
    if (!drilldownVehicleId) return null;
    return (
      fullDataset.vehicles.find((v) => v.profile.vehicleId === drilldownVehicleId) || null
    );
  }, [drilldownVehicleId, fullDataset.vehicles]);

  const showToast = (msg: string) => {
    setSaveToast(msg);
    setTimeout(() => setSaveToast(null), 3200);
  };

  const handleSaveTargets = async (next: {
    groupDefaults: Record<VehiclePerfGroupKey, number>;
    vehicleTargets: Record<string, number>;
  }) => {
    const saved = await saveVehiclePerfTargetConfig({
      ...next,
      updatedBy: currentUserName,
    });
    setTargetConfig(saved);
    showToast(
      isEn ? "Saved monthly Target KM settings." : "บันทึกเป้าหมายระยะทาง (Target KM) เรียบร้อยแล้ว"
    );
  };

  const handleSaveMeterOverride = async (params: {
    monthKey: string;
    vehicleId: string;
    startKm: number | null;
    endKm: number | null;
    startHours: number | null;
    endHours: number | null;
    notes: string;
    clearEntry?: boolean;
  }) => {
    const savedDoc = await saveVehicleMeterOverrideEntry({
      ...params,
      updatedBy: currentUserName,
      existingDoc: meterOverrides[params.monthKey],
    });
    setMeterOverrides((prev) => ({
      ...prev,
      [savedDoc.monthKey]: savedDoc,
    }));
    showToast(
      params.clearEntry
        ? isEn
          ? `Reverted ${params.vehicleId} (${params.monthKey}) to auto Pre-Start meters.`
          : `ล้างค่าปิดงวดของ ${params.vehicleId} (${params.monthKey}) แล้ว`
        : isEn
        ? `Saved closing meter for ${params.vehicleId} (${params.monthKey}).`
        : `บันทึกปิดงวดมิเตอร์ ${params.vehicleId} (${params.monthKey}) เรียบร้อยแล้ว`
    );
  };

  const handleExportExcel = () => {
    const filterLabel = [
      typeFilter === "all" ? (isEn ? "All Types" : "ทุกประเภทรถ") : typeFilter.toUpperCase(),
      selectedVehicleIdFilter === "all" ? "" : selectedVehicleIdFilter,
    ]
      .filter(Boolean)
      .join(" / ");
    exportVehiclePerformanceExcel({
      dataset: {
        ...fullDataset,
        vehicles: filteredVehicles,
        fleetSummary: scopedFleetSummary,
        anomalies: filteredAnomalies,
      },
      isEn,
      filterSummary: filterLabel,
    });
  };

  const handlePrintPdf = () => {
    if (activeTab !== "executive_report") {
      setActiveTab("executive_report");
      setTimeout(() => window.print(), 140);
    } else {
      window.print();
    }
  };

  const openMeterModal = (vehicleId?: string, monthIdx?: number) => {
    const m =
      monthIdx ??
      (selectedMonth === "all" ? now.getMonth() + 1 : selectedMonth);
    setMeterModalState({ isOpen: true, month: m, vehicleId });
  };

  const periodTitle =
    selectedMonth === "all"
      ? isEn
        ? `Full Year ${selectedYear} (YTD)`
        : `ทั้งปี ${selectedYear} (สะสม YTD)`
      : isEn
      ? `${THAI_MONTHS[selectedMonth - 1].enFull} ${selectedYear}`
      : `${THAI_MONTHS[selectedMonth - 1].thFull} ${selectedYear}`;

  const tabs: Array<{ id: PerfTabId; labelTh: string; labelEn: string; icon: React.ComponentType<{ size?: number }> }> = [
    { id: "overview", labelTh: "ภาพรวม Fleet", labelEn: "Fleet Overview", icon: BarChart3 },
    { id: "distance", labelTh: "ระยะทาง & เป้าหมาย", labelEn: "Distance & Gap", icon: Target },
    { id: "trips", labelTh: "เที่ยววิ่ง & เวลา", labelEn: "Trip & Time", icon: Clock },
    { id: "cost", labelTh: "ต้นทุนต่อตัน", labelEn: "Cost per Ton", icon: DollarSign },
    { id: "fuel", labelTh: "น้ำมันรถเครื่องยนต์", labelEn: "Fuel (ICE)", icon: Fuel },
    { id: "ev", labelTh: "พลังงานไฟฟ้ารถ EV", labelEn: "EV Energy", icon: Zap },
    { id: "executive_report", labelTh: "รายงานผู้บริหาร", labelEn: "Executive Report", icon: FileText },
  ];

  // Derived lists for specialized tabs
  const iceVehicles = useMemo(
    () => filteredVehicles.filter((v) => v.profile.powerType === "ice"),
    [filteredVehicles]
  );
  const evVehicles = useMemo(
    () => filteredVehicles.filter((v) => v.profile.powerType === "ev"),
    [filteredVehicles]
  );

  const errorAnomalyCount = filteredAnomalies.filter((a) => a.severity === "error").length;
  const warningAnomalyCount = filteredAnomalies.filter((a) => a.severity === "warning").length;

  const fleetMom: KpiComparisonDelta | null = isFilteredSubset ? null : fullDataset.fleetMom;
  const fleetYoy: KpiComparisonDelta | null = isFilteredSubset ? null : fullDataset.fleetYoy;

  return (
    <div className="space-y-2.5">
      {/* Toast Notification */}
      {saveToast && (
        <div className="print:hidden flex items-center justify-between rounded-[6px] border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[12px] font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />
            {saveToast}
          </span>
          <button
            type="button"
            onClick={() => setSaveToast(null)}
            className="inline-flex h-[24px] items-center px-1.5 !text-[11px] font-semibold leading-none underline cursor-pointer"
          >
            {isEn ? "Dismiss" : "ปิด"}
          </button>
        </div>
      )}

      {/* Global Filter & Action Toolbar (hidden when printing PDF) */}
      <div className={`${PANEL} print:hidden`}>
        <div className="p-2.5 sm:p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <label className={LABEL_CLS}>
                {isEn ? "Year" : "ปีรายงาน"}
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className={SELECT_CLS}
              >
                {fullDataset.availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y} ({isEn ? `BE ${y + 543}` : `พ.ศ. ${y + 543}`})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>
                {isEn ? "Month / Period" : "เดือน / ช่วงเวลา"}
              </label>
              <select
                value={selectedMonth}
                onChange={(e) =>
                  setSelectedMonth(e.target.value === "all" ? "all" : Number(e.target.value))
                }
                className={SELECT_CLS}
              >
                <option value="all">
                  {isEn ? `Full Year ${selectedYear} (YTD)` : `ภาพรวมทั้งปี ${selectedYear} (YTD)`}
                </option>
                {THAI_MONTHS.map((m) => (
                  <option key={m.index} value={m.index}>
                    {isEn ? `${m.enFull} ${selectedYear}` : `${m.thFull} ${selectedYear}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>
                {isEn ? "Power / Vehicle Group" : "ประเภทรถ / กลุ่มพลังงาน"}
              </label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as VehicleTypeFilter)}
                className={SELECT_CLS}
              >
                <option value="all">{isEn ? "All Fleet Vehicles" : "รถทั้งหมดใน Fleet"}</option>
                <option value="ice">{isEn ? "ICE Engine Vehicles Only" : "เฉพาะรถเครื่องยนต์ (ICE)"}</option>
                <option value="ev">{isEn ? "Electric Vehicles Only (EV)" : "เฉพาะรถไฟฟ้า (EV)"}</option>
                <option value="tt_sc">{getPerfGroupLabel("tt_sc", isEn)}</option>
                <option value="ttev">{getPerfGroupLabel("ttev", isEn)}</option>
                <option value="fl">{getPerfGroupLabel("fl", isEn)}</option>
                <option value="ttl">{getPerfGroupLabel("ttl", isEn)}</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>
                {isEn ? "Specific Vehicle" : "เลือกรหัสรถเฉพาะคัน"}
              </label>
              <select
                value={selectedVehicleIdFilter}
                onChange={(e) => setSelectedVehicleIdFilter(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="all">
                  {isEn ? `All (${fullDataset.vehicles.length})` : `ทุกคัน (${fullDataset.vehicles.length} คัน)`}
                </option>
                {fullDataset.vehicles.map((v) => (
                  <option key={v.profile.vehicleId} value={v.profile.vehicleId}>
                    {v.profile.vehicleId}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2">
              <label className={LABEL_CLS}>
                {isEn ? "Quick Search Vehicle" : "ค้นหารหัสรถ / รายละเอียด"}
              </label>
              <div className="relative">
                <Search
                  size={13}
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                  placeholder={isEn ? "e.g. TT-01, TTEV-02, FL-01..." : "เช่น TT-01, TTEV-02, FL-01..."}
                  className={`${INPUT_CLS} pl-8`}
                />
              </div>
            </div>
          </div>

          {/* Action Buttons Row */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5eaee] pt-2.5 dark:border-[#1e3a5f]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsTargetModalOpen(true)}
                className={BTN_PRIMARY}
              >
                <SlidersHorizontal size={13} />
                {isEn ? "Target KM Setup" : "ตั้งค่าเป้าหมาย KM"}
              </button>
              <button
                type="button"
                onClick={() => openMeterModal()}
                className={BTN_SECONDARY}
              >
                <Gauge size={13} />
                {isEn ? "Closing Meter Override" : "บันทึกปิดงวดมิเตอร์"}
              </button>
              <button type="button" onClick={handleExportExcel} className={BTN_SECONDARY}>
                <FileSpreadsheet size={13} />
                {isEn ? "Export Excel" : "ส่งออก Excel"}
              </button>
              <button type="button" onClick={handlePrintPdf} className={BTN_SECONDARY}>
                <Printer size={13} />
                {isEn ? "Print / PDF" : "พิมพ์ / PDF"}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {isFilteredSubset && (
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter("all");
                    setSelectedVehicleIdFilter("all");
                    setVehicleSearch("");
                  }}
                  className={BTN_SECONDARY}
                >
                  <RotateCcw size={12} />
                  {isEn ? "Reset" : "ล้างตัวกรอง"}
                </button>
              )}
              <button
                type="button"
                onClick={() => loadData(true)}
                disabled={isRefreshing}
                className={BTN_SECONDARY}
              >
                <RefreshCw size={12} className={isRefreshing ? "animate-spin" : ""} />
                {isEn ? "Refresh" : "รีเฟรช"}
              </button>
              {lastSyncedAt && (
                <span className="hidden text-[11px] tabular-nums text-[#6a6d70] sm:inline dark:text-slate-400">
                  {isEn ? "Synced" : "อัปเดต"} {lastSyncedAt}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Load Warning if any wave had transient timeout */}
      {loadWarning && (
        <div className="print:hidden flex items-center gap-2 rounded-[6px] border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11.5px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{loadWarning}</span>
        </div>
      )}

      {/* Target KM Prompt Banner if no targets configured yet */}
      {!isLoading && scopedFleetSummary.targetDistanceKm === 0 && (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#b9dce8] bg-[#edf7fb] px-3 py-1.5 text-[11.5px] text-[#075985] dark:border-[#1e496e] dark:bg-[#0d2238] dark:text-[#7dd3fc]">
          <div className="flex items-center gap-2">
            <Info size={14} className="shrink-0" />
            <span>
              {isEn
                ? "Monthly Target Distance (KM) has not been configured yet. Set group defaults or per-vehicle targets to compute Gap & Achievement %."
                : "ยังไม่ได้กำหนดเป้าหมายระยะทางต่อเดือน (Target KM) กรุณากดตั้งค่าเป้าหมายรายกลุ่มหรือรายคันเพื่อคำนวณ Gap และ % ความสำเร็จ"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsTargetModalOpen(true)}
            className={BTN_COMPACT_PRIMARY}
          >
            {isEn ? "Configure Now" : "ตั้งค่าเป้าหมายทันที"}
          </button>
        </div>
      )}

      {/* Data Quality & Anomaly Diagnostics Banner */}
      {!isLoading && filteredAnomalies.length > 0 && (
        <div className="print:hidden overflow-hidden rounded-[6px] border border-amber-300 bg-amber-50/80 dark:border-amber-800/80 dark:bg-amber-950/30">
          <button
            type="button"
            onClick={() => setShowAnomaliesDetail((p) => !p)}
            className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left !text-[11.5px] leading-tight cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-amber-950 dark:text-amber-200">
              <AlertTriangle size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {isEn
                  ? `Data Quality Checks: ${filteredAnomalies.length} item(s) detected`
                  : `ระบบตรวจสอบคุณภาพข้อมูล: พบ ${filteredAnomalies.length} รายการควรตรวจสอบ`}
              </span>
              {errorAnomalyCount > 0 && (
                <span className="rounded-[4px] border border-rose-300 bg-rose-100 px-1.5 py-0.5 text-[10.5px] font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300">
                  {errorAnomalyCount} {isEn ? "Meter Errors" : "มิเตอร์ผิดปกติ"}
                </span>
              )}
              {warningAnomalyCount > 0 && (
                <span className="rounded-[4px] border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-900 dark:border-amber-700 dark:bg-amber-900/60 dark:text-amber-200">
                  {warningAnomalyCount} {isEn ? "Warnings" : "ข้อมูลไม่ครบ/ผิดปกติ"}
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              {showAnomaliesDetail
                ? isEn
                  ? "Hide"
                  : "ซ่อนรายการ"
                : isEn
                ? "Inspect"
                : "ดูรายละเอียด"}
              {showAnomaliesDetail ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </span>
          </button>

          {showAnomaliesDetail && (
            <div className="max-h-52 overflow-y-auto border-t border-amber-200 bg-white/90 px-3 py-1.5 dark:border-amber-900/60 dark:bg-[#0d1b33]/90">
              <div className="divide-y divide-amber-100 dark:divide-[#1a2e52]">
                {filteredAnomalies.slice(0, 40).map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1 text-[11.5px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          a.severity === "error"
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                            : a.severity === "warning"
                            ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {a.vehicleId}
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                        {a.monthKey}
                      </span>
                      <span className="text-[#1d2d3e] dark:text-slate-200">
                        {isEn ? a.messageEn : a.messageTh}
                      </span>
                    </div>
                    {(a.code === "negative_km_delta" ||
                      a.code === "negative_hour_delta" ||
                      a.code === "missing_hours_with_trips" ||
                      a.code === "missing_km_with_trips" ||
                      a.code === "single_meter_reading") && (
                      <button
                        type="button"
                        onClick={() => {
                          const mNum = Number(a.monthKey.slice(5, 7)) || now.getMonth() + 1;
                          openMeterModal(a.vehicleId, mNum);
                        }}
                        className={BTN_COMPACT_SECONDARY}
                      >
                        <Edit3 size={11} />
                        {isEn ? "Fix Meter" : "กรอกปิดงวด"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7-Tab Navigation Strip (hidden when printing) */}
      <div className="print:hidden overflow-x-auto rounded-t-[6px] border border-[#d9e0e5] bg-white px-1 dark:border-[#1e3a5f] dark:bg-[#111e38]">
        <div className="flex min-w-max items-stretch">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex h-[34px] items-center gap-1.5 border-b-2 px-3 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? "border-[#087eaf] bg-[#edf7fb]/60 text-[#087eaf] dark:border-[#38bdf8] dark:bg-[#0d2238] dark:text-[#38bdf8]"
                    : "border-transparent text-[#475e75] hover:bg-[#f7f9fb] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#152646]/60 dark:hover:text-white"
                }`}
              >
                <Icon size={13} />
                <span>{isEn ? tab.labelEn : tab.labelTh}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading State */}
      {isLoading ? (
        <div className={`${PANEL} flex min-h-[260px] flex-col items-center justify-center gap-3 p-8`}>
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#087eaf] border-t-transparent dark:border-[#38bdf8] dark:border-t-transparent" />
          <p className="text-[12.5px] font-medium text-[#556b82] dark:text-slate-300">
            {isEn
              ? `Loading real operational data for ${selectedYear} & ${selectedYear - 1}...`
              : `กำลังประมวลผลข้อมูลปฏิบัติงานจริงปี ${selectedYear} และ ${selectedYear - 1}...`}
          </p>
        </div>
      ) : (
        <>
          {/* =================================================================
              TAB 1: FLEET OVERVIEW
          ================================================================== */}
          {activeTab === "overview" && (
            <div className="space-y-2.5">
              {/* 10-KPI Executive Strip (2 rows x 5 columns) */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <div className="flex items-center gap-2">
                    <Activity size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
                    <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                      {isEn
                        ? `10 Core Fleet Performance KPIs — ${periodTitle}`
                        : `สรุป 10 KPI ประสิทธิภาพการทำงานรถ — ${periodTitle}`}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                    {isEn
                      ? `${scopedFleetSummary.vehicleCount} vehicles (${scopedFleetSummary.activeWithDataCount} active with records)`
                      : `รถในขอบเขต ${scopedFleetSummary.vehicleCount} คัน (มีข้อมูลปฏิบัติงาน ${scopedFleetSummary.activeWithDataCount} คัน)`}
                  </span>
                </div>

                <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-5 dark:divide-[#1e3a5f]">
                  {/* KPI 1: Actual Distance */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      1. {isEn ? "Actual Distance" : "ระยะทางวิ่งจริง"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                        {fmt(scopedFleetSummary.actualDistanceKm, 1)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">KM</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <DeltaBadge diff={fleetMom?.actualDistanceKmDiff} label="MoM" />
                      <DeltaBadge diff={fleetYoy?.actualDistanceKmDiff} label="YoY" />
                    </div>
                  </div>

                  {/* KPI 2: Target Distance */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      2. {isEn ? "Target Distance" : "เป้าหมายระยะทาง"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                        {scopedFleetSummary.targetDistanceKm > 0
                          ? fmt(scopedFleetSummary.targetDistanceKm, 0)
                          : "—"}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">KM</span>
                    </div>
                    <div className="mt-0.5 truncate text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                      {isEn
                        ? `${scopedFleetSummary.vehiclesWithTargetCount} vehicles with target`
                        : `ตั้งเป้าแล้ว ${scopedFleetSummary.vehiclesWithTargetCount} คัน`}
                    </div>
                  </div>

                  {/* KPI 3: Performance Gap */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      3. {isEn ? "Performance Gap" : "ระยะห่างเป้าหมาย (Gap)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span
                        className={`font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums ${
                          scopedFleetSummary.performanceGapKm === null
                            ? "text-slate-400"
                            : scopedFleetSummary.performanceGapKm >= 0
                            ? "text-[#107e3e] dark:text-emerald-400"
                            : "text-[#bb0000] dark:text-rose-400"
                        }`}
                      >
                        {scopedFleetSummary.performanceGapKm !== null
                          ? `${scopedFleetSummary.performanceGapKm >= 0 ? "+" : ""}${fmt(
                              scopedFleetSummary.performanceGapKm,
                              1
                            )}`
                          : "—"}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">KM</span>
                    </div>
                    <div className="mt-0.5 truncate text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                      {isEn ? "Actual − Target" : "ระยะทางจริง − เป้าหมาย"}
                    </div>
                  </div>

                  {/* KPI 4: Achievement % */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      4. {isEn ? "Achievement" : "เปอร์เซ็นต์ความสำเร็จ"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                        {scopedFleetSummary.achievementPct !== null
                          ? `${fmt(scopedFleetSummary.achievementPct, 1)}%`
                          : "—"}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <DeltaBadge diff={fleetMom?.achievementPctDiff} unit="%" label="MoM" />
                      <DeltaBadge diff={fleetYoy?.achievementPctDiff} unit="%" label="YoY" />
                    </div>
                  </div>

                  {/* KPI 5: Total Trips */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      5. {isEn ? "Total Trips" : "จำนวนเที่ยววิ่ง"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                        {scopedFleetSummary.totalTrips.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "Trips" : "เที่ยว"}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <DeltaBadge diff={fleetMom?.totalTripsDiff} decimals={0} label="MoM" />
                      <DeltaBadge diff={fleetYoy?.totalTripsDiff} decimals={0} label="YoY" />
                    </div>
                  </div>

                  {/* KPI 6: Operating Hours */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      6. {isEn ? "Operating Hours" : "เวลาวิ่งจริง (ชม.มิเตอร์)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                        {fmt(scopedFleetSummary.operatingHours, 1)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "Hrs" : "ชม."}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <DeltaBadge diff={fleetMom?.operatingHoursDiff} label="MoM" />
                      <DeltaBadge diff={fleetYoy?.operatingHoursDiff} label="YoY" />
                    </div>
                  </div>

                  {/* KPI 7: Trips / Hour */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      7. {isEn ? "Trips / Hour" : "จำนวนเที่ยวต่อชั่วโมง"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                        {fmt(scopedFleetSummary.tripsPerHour, 2)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "trips/hr" : "เที่ยว/ชม."}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <DeltaBadge diff={fleetMom?.tripsPerHourDiff} decimals={2} label="MoM" />
                      <DeltaBadge diff={fleetYoy?.tripsPerHourDiff} decimals={2} label="YoY" />
                    </div>
                  </div>

                  {/* KPI 8: Cost per Ton */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      8. {isEn ? "Cost per Ton" : "ต้นทุนต่อการขนส่ง"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                        {scopedFleetSummary.costPerTon !== null
                          ? fmtCurrency(scopedFleetSummary.costPerTon, 2)
                          : "—"}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "/Ton" : "บ./ตัน"}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <DeltaBadge
                        diff={fleetMom?.costPerTonDiff}
                        decimals={2}
                        lowerIsBetter
                        label="MoM"
                      />
                      <DeltaBadge
                        diff={fleetYoy?.costPerTonDiff}
                        decimals={2}
                        lowerIsBetter
                        label="YoY"
                      />
                    </div>
                  </div>

                  {/* KPI 9: Fuel Consumption (ICE) */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      9. {isEn ? "Fuel Rate (ICE)" : "อัตราใช้น้ำมัน (ICE)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                        {fmt(scopedFleetSummary.fuelLitersPerHour, 2)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "L/Hr" : "ลิตร/ชม."}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <DeltaBadge
                        diff={fleetMom?.fuelLitersPerHourDiff}
                        decimals={2}
                        lowerIsBetter
                        label="MoM"
                      />
                      <DeltaBadge
                        diff={fleetYoy?.fuelLitersPerHourDiff}
                        decimals={2}
                        lowerIsBetter
                        label="YoY"
                      />
                    </div>
                  </div>

                  {/* KPI 10: EV Energy Consumption */}
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      10. {isEn ? "EV Energy Rate" : "อัตราใช้ไฟฟ้า (EV)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span
                        className={`font-mono text-[16px] sm:text-[17px] font-bold leading-tight tabular-nums ${
                          scopedFleetSummary.evKwhPerHour !== null
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {fmt(scopedFleetSummary.evKwhPerHour, 2)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "kWh/Hr" : "kWh/ชม."}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[10.5px] font-medium text-[#087eaf] dark:text-[#38bdf8]">
                      {scopedFleetSummary.evEnergyKwh !== null
                        ? `${fmt(scopedFleetSummary.evEnergyKwh, 1)} kWh (${fmtCurrency(
                            scopedFleetSummary.evEnergyCost || 0
                          )})`
                        : isEn
                        ? "Synced with EV Charging"
                        : "เชื่อมระบบชาร์จไฟ EV อัตโนมัติ"}
                    </div>
                  </div>
                </div>
              </div>

              {/* ICE vs EV Comparison + Group Performance Summary */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className={PANEL}>
                  <div className={PANEL_HEADER}>
                    <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                      {isEn
                        ? "ICE Engine vs Electric (EV) Fleet Comparison"
                        : "เปรียบเทียบประสิทธิภาพ รถเครื่องยนต์ (ICE) vs รถไฟฟ้า (EV)"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 divide-y divide-[#e5eaef] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#1e3a5f]">
                    <div className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                          <Fuel size={14} className="text-amber-600 dark:text-amber-400" />
                          {isEn ? "ICE Engine Fleet" : "รถเครื่องยนต์ (ICE)"}
                        </span>
                        <span className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
                          {fullDataset.iceSummary.vehicleCount} {isEn ? "units" : "คัน"}
                        </span>
                      </div>
                      <div className="space-y-1 text-[12px]">
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "Actual Distance" : "ระยะทางวิ่งจริง"}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {fmt(fullDataset.iceSummary.actualDistanceKm, 1)} KM
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "Trips / Hours" : "เที่ยววิ่ง / ชม.มิเตอร์"}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {fullDataset.iceSummary.totalTrips.toLocaleString()} /{" "}
                            {fmt(fullDataset.iceSummary.operatingHours, 1)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "Fuel Consumed" : "น้ำมันเบิกใช้รวม"}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {fmt(fullDataset.iceSummary.fuelLiters, 1)} {isEn ? "L" : "ลิตร"} (
                            {fmt(fullDataset.iceSummary.fuelLitersPerHour, 2)}{" "}
                            {isEn ? "L/Hr" : "ล./ชม."})
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "Cost per Ton" : "ต้นทุนต่อตัน"}
                          </span>
                          <span className="font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                            {fullDataset.iceSummary.costPerTon !== null
                              ? `${fmtCurrency(fullDataset.iceSummary.costPerTon, 2)}/${
                                  isEn ? "Ton" : "ตัน"
                                }`
                              : "—"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                          <Zap size={14} className="text-emerald-600 dark:text-emerald-400" />
                          {isEn ? "Electric Fleet (EV)" : "รถไฟฟ้า (EV)"}
                        </span>
                        <span className="text-[11px] font-semibold text-[#556b82] dark:text-slate-400">
                          {fullDataset.evSummary.vehicleCount} {isEn ? "units" : "คัน"}
                        </span>
                      </div>
                      <div className="space-y-1 text-[12px]">
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "Actual Distance" : "ระยะทางวิ่งจริง"}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {fmt(fullDataset.evSummary.actualDistanceKm, 1)} KM
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "Trips / Hours" : "เที่ยววิ่ง / ชม.มิเตอร์"}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {fullDataset.evSummary.totalTrips.toLocaleString()} /{" "}
                            {fmt(fullDataset.evSummary.operatingHours, 1)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "EV Energy (kWh)" : "พลังงานไฟฟ้า (kWh)"}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {fullDataset.evSummary.evEnergyKwh !== null
                              ? `${fmt(fullDataset.evSummary.evEnergyKwh, 1)} kWh (${fmt(
                                  fullDataset.evSummary.evKwhPerHour,
                                  2
                                )} ${isEn ? "kWh/Hr" : "kWh/ชม."})`
                              : "—"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#556b82] dark:text-slate-400">
                            {isEn ? "Cost per Ton (Incl. EV Power)" : "ต้นทุนต่อตัน (รวมค่าไฟ EV)"}
                          </span>
                          <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {fullDataset.evSummary.costPerTon !== null
                              ? `${fmtCurrency(fullDataset.evSummary.costPerTon, 2)}/${
                                  isEn ? "Ton" : "ตัน"
                                }`
                              : "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Group Breakdown Table */}
                <div className={PANEL}>
                  <div className={PANEL_HEADER}>
                    <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                      {isEn ? "Performance Summary by Vehicle Group" : "สรุปผลการทำงานแยกตามกลุ่มรถ"}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[11.5px]">
                      <thead>
                        <tr className={THEAD_ROW}>
                          <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "Group" : "กลุ่มรถ"}</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Units" : "คัน"}</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Dist KM" : "ระยะทาง"}</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Ach %" : "สำเร็จ%"}</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips" : "เที่ยว"}</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Hrs" : "ชม."}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? "Cost/Ton" : "บาท/ตัน"}</th>
                        </tr>
                      </thead>
                      <tbody className={TBODY_DIVIDE}>
                        {(["tt_sc", "ttev", "fl", "ttl"] as VehiclePerfGroupKey[]).map((gk) => {
                          const g = fullDataset.groupSummaries[gk];
                          return (
                            <tr key={gk} className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]">
                              <td className="px-3 py-1.5 font-semibold whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                                {getPerfGroupLabel(gk, isEn)}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                                {g.vehicleCount}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                                {fmt(g.actualDistanceKm, 1)}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {g.achievementPct !== null ? `${fmt(g.achievementPct, 1)}%` : "—"}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {g.totalTrips.toLocaleString()}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {fmt(g.operatingHours, 1)}
                              </td>
                              <td className="px-3 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                                {g.costPerTon !== null ? fmtCurrency(g.costPerTon, 2) : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* All Vehicles Performance Table (Clickable for 12-Month Drilldown) */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <div>
                    <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                      {isEn
                        ? "Per-Vehicle Performance Matrix (Click any row for 12-month history)"
                        : "ตารางประสิทธิภาพการทำงานรถรายคัน (คลิกที่แถวรถเพื่อดูประวัติเจาะลึก 12 เดือน)"}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                    {filteredVehicles.length} {isEn ? "vehicles shown" : "คัน"}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11.5px]">
                    <thead>
                      <tr className={THEAD_ROW}>
                        <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "Vehicle" : "รหัสรถ"}</th>
                        <th className="px-2.5 py-2 text-left whitespace-nowrap">{isEn ? "Type" : "กลุ่ม/พลังงาน"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Actual KM" : "ระยะทางจริง"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Target KM" : "เป้าหมาย"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Gap KM" : "Gap"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Ach %" : "สำเร็จ%"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips" : "เที่ยว"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Hours" : "ชม."}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips/Hr" : "เที่ยว/ชม."}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Cost/Ton" : "บาท/ตัน"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "L/Hr | kWh/Hr" : "ล./ชม. | kWh/ชม."}</th>
                        <th className="px-3 py-2 text-center whitespace-nowrap">{isEn ? "Status" : "สถานะ"}</th>
                      </tr>
                    </thead>
                    <tbody className={TBODY_DIVIDE}>
                      {filteredVehicles.map((v) => (
                        <tr
                          key={v.profile.vehicleId}
                          onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                          className="cursor-pointer transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                        >
                          <td className="px-3 py-1.5 font-bold whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                            {v.profile.vehicleId}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap text-[#556b82] dark:text-slate-300">
                            {v.profile.powerType === "ev"
                              ? "EV"
                              : v.profile.powerType === "trailer"
                              ? isEn
                                ? "Trailer"
                                : "หางลาก"
                              : "ICE"}{" "}
                            · {v.profile.groupId.toUpperCase()}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {fmt(v.actualDistanceKm, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                            {v.targetDistanceKm > 0 ? fmt(v.targetDistanceKm, 0) : "—"}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                              v.performanceGapKm === null
                                ? "text-slate-400"
                                : v.performanceGapKm >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400"
                            }`}
                          >
                            {v.performanceGapKm !== null
                              ? `${v.performanceGapKm >= 0 ? "+" : ""}${fmt(v.performanceGapKm, 1)}`
                              : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {v.achievementPct !== null ? `${fmt(v.achievementPct, 1)}%` : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {v.totalTrips > 0 ? v.totalTrips.toLocaleString() : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {fmt(v.operatingHours, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {fmt(v.tripsPerHour, 2)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {v.costPerTon !== null ? fmtCurrency(v.costPerTon, 2) : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {v.profile.powerType === "ev"
                              ? "—"
                              : v.fuelLitersPerHour !== null
                              ? `${fmt(v.fuelLitersPerHour, 2)}`
                              : "—"}
                          </td>
                          <td className="px-3 py-1.5 text-center whitespace-nowrap">
                            <AchievementStatusTag
                              pct={v.achievementPct}
                              hasTarget={v.targetDistanceKm > 0}
                              isEn={isEn}
                            />
                          </td>
                        </tr>
                      ))}
                      {filteredVehicles.length === 0 && (
                        <tr>
                          <td
                            colSpan={12}
                            className="px-4 py-6 text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                          >
                            {isEn
                              ? "No vehicles match the current filter."
                              : "ไม่พบข้อมูลรถที่ตรงตามตัวกรองที่เลือก"}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 2: DISTANCE & GAP ANALYSIS
          ================================================================== */}
          {activeTab === "distance" && (
            <div className="space-y-3">
              {/* 12-Month Distance vs Target & YoY Chart */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn
                      ? `Monthly Fleet Distance vs Target & YoY (${selectedYear} vs ${selectedYear - 1})`
                      : `แนวโน้มระยะทางวิ่งจริงเทียบเป้าหมายและปีก่อน 12 เดือน (ปี ${selectedYear} เทียบ ${selectedYear - 1})`}
                  </span>
                  <div className="flex items-center gap-3 text-[11px] text-[#556b82] dark:text-slate-400">
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#087eaf]" />
                      {isEn ? `Actual ${selectedYear}` : `จริง ${selectedYear}`}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-slate-300 dark:bg-slate-600" />
                      {isEn ? "Target KM" : "เป้าหมาย"}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-400 dark:bg-amber-500" />
                      {isEn ? `YoY ${selectedYear - 1}` : `ปีก่อน ${selectedYear - 1}`}
                    </span>
                  </div>
                </div>
                <div className="p-4">
                  {(() => {
                    const maxDist = Math.max(
                      1,
                      ...fullDataset.monthlyTrend.map((m) =>
                        Math.max(
                          m.actualDistanceKm || 0,
                          m.targetDistanceKm || 0,
                          m.yoyActualDistanceKm || 0
                        )
                      )
                    );
                    return (
                      <div className="grid grid-cols-12 items-end gap-2 h-44 pt-4">
                        {fullDataset.monthlyTrend.map((m) => {
                          const actH = m.actualDistanceKm
                            ? Math.min(100, (m.actualDistanceKm / maxDist) * 100)
                            : 0;
                          const tgtH =
                            m.targetDistanceKm > 0
                              ? Math.min(100, (m.targetDistanceKm / maxDist) * 100)
                              : 0;
                          const yoyH = m.yoyActualDistanceKm
                            ? Math.min(100, (m.yoyActualDistanceKm / maxDist) * 100)
                            : 0;
                          const isSelected = selectedMonth === m.monthIndex;

                          return (
                            <button
                              key={m.monthKey}
                              type="button"
                              onClick={() => setSelectedMonth(m.monthIndex)}
                              className={`flex h-full flex-col items-center justify-end gap-1 rounded-[4px] p-1 !text-[10.5px] leading-none transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-[#edf7fb] ring-1 ring-[#087eaf] dark:bg-[#0d2238] dark:ring-[#38bdf8]"
                                  : "hover:bg-[#f7f9fb] dark:hover:bg-[#152646]/50"
                              }`}
                            >
                              <div className="flex h-32 w-full items-end justify-center gap-0.5">
                                {yoyH > 0 && (
                                  <div
                                    title={`${selectedYear - 1}: ${fmt(m.yoyActualDistanceKm, 1)} KM`}
                                    style={{ height: `${Math.max(4, yoyH)}%` }}
                                    className="w-2 rounded-t-[2px] bg-amber-400/80 dark:bg-amber-500/80"
                                  />
                                )}
                                {tgtH > 0 && (
                                  <div
                                    title={`Target: ${fmt(m.targetDistanceKm, 0)} KM`}
                                    style={{ height: `${Math.max(4, tgtH)}%` }}
                                    className="w-2 rounded-t-[2px] bg-slate-300 dark:bg-slate-600"
                                  />
                                )}
                                <div
                                  title={`${selectedYear}: ${fmt(m.actualDistanceKm, 1)} KM`}
                                  style={{
                                    height: `${
                                      m.actualDistanceKm !== null && m.actualDistanceKm > 0
                                        ? Math.max(4, actH)
                                        : 0
                                    }%`,
                                  }}
                                  className={`w-3 rounded-t-[2px] ${
                                    m.performanceGapKm !== null && m.performanceGapKm >= 0
                                      ? "bg-emerald-600 dark:bg-emerald-500"
                                      : "bg-[#087eaf] dark:bg-[#38bdf8]"
                                  }`}
                                />
                              </div>
                              <span className="text-[10.5px] font-semibold text-[#32363a] dark:text-slate-300">
                                {isEn ? m.enShort : m.thShort}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Per-Vehicle Distance & Gap Table */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn
                      ? `Per-Vehicle Odometer, Distance & Gap Analysis — ${periodTitle}`
                      : `วิเคราะห์ระยะทางจริง เลขไมล์ต้น–ปลาย และ Gap เป้าหมายรายคัน — ${periodTitle}`}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11.5px]">
                    <thead>
                      <tr className={THEAD_ROW}>
                        <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "Vehicle" : "รหัสรถ"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Start KM" : "เลขไมล์เริ่ม"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "End KM" : "เลขไมล์สิ้นสุด"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Actual KM" : "ระยะทางจริง"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Target KM" : "เป้าหมาย"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Gap KM" : "Gap (KM)"}</th>
                        <th className="px-3 py-2 text-left w-36 whitespace-nowrap">{isEn ? "Achievement" : "ความสำเร็จ (%)"}</th>
                        <th className="px-2.5 py-2 text-center whitespace-nowrap">{isEn ? "Source" : "แหล่งมิเตอร์"}</th>
                        <th className="px-2.5 py-2 text-center whitespace-nowrap">{isEn ? "Action" : "ปิดงวด"}</th>
                      </tr>
                    </thead>
                    <tbody className={TBODY_DIVIDE}>
                      {filteredVehicles.map((v) => {
                        const pctBar =
                          v.achievementPct !== null ? Math.min(100, Math.max(0, v.achievementPct)) : 0;
                        return (
                          <tr
                            key={v.profile.vehicleId}
                            className="transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                          >
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                                className="inline-flex items-center p-0 !text-[11.5px] font-bold leading-none text-[#087eaf] hover:underline dark:text-[#38bdf8] cursor-pointer"
                              >
                                {v.profile.vehicleId}
                              </button>
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                              {fmt(v.startKm, 1)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                              {fmt(v.endKm, 1)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-bold tabular-nums whitespace-nowrap">
                              {fmt(v.actualDistanceKm, 1)}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {v.targetDistanceKm > 0 ? fmt(v.targetDistanceKm, 0) : "—"}
                            </td>
                            <td
                              className={`px-2.5 py-1.5 text-right font-bold tabular-nums whitespace-nowrap ${
                                v.performanceGapKm === null
                                  ? "text-slate-400"
                                  : v.performanceGapKm >= 0
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-700 dark:text-rose-400"
                              }`}
                            >
                              {v.performanceGapKm !== null
                                ? `${v.performanceGapKm >= 0 ? "+" : ""}${fmt(
                                    v.performanceGapKm,
                                    1
                                  )}`
                                : "—"}
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              {v.achievementPct !== null ? (
                                <div className="flex items-center gap-2">
                                  <div className="h-2 flex-1 overflow-hidden rounded-[2px] bg-slate-200 dark:bg-slate-700">
                                    <div
                                      style={{ width: `${pctBar}%` }}
                                      className={`h-full ${
                                        v.achievementPct >= 100
                                          ? "bg-emerald-600"
                                          : v.achievementPct >= 80
                                          ? "bg-amber-500"
                                          : "bg-rose-600"
                                      }`}
                                    />
                                  </div>
                                  <span className="w-11 text-right text-[11px] font-bold tabular-nums">
                                    {fmt(v.achievementPct, 1)}%
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                              <span className="rounded-[4px] border border-[#d9e0e5] bg-[#f8fafc] px-1.5 py-0.5 text-[10px] font-semibold text-[#556b82] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300">
                                {v.meterSource === "override"
                                  ? isEn
                                    ? "Closing Override"
                                    : "ปิดงวดเสริม"
                                  : v.meterSource === "mixed"
                                  ? isEn
                                    ? "Mixed"
                                    : "ใบเช็ค+ปิดงวด"
                                  : v.meterSource === "prestart"
                                  ? isEn
                                    ? "Pre-Start"
                                    : "ใบเช็ครถ"
                                  : "—"}
                              </span>
                            </td>
                            <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openMeterModal(v.profile.vehicleId)}
                                className={BTN_COMPACT_SECONDARY}
                              >
                                <Edit3 size={11} />
                                {isEn ? "Edit" : "ปิดงวด"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 3: TRIP & TIME ANALYSIS
          ================================================================== */}
          {activeTab === "trips" && (
            <div className="space-y-3">
              {/* Rule Explanation Notice */}
              <div className="flex items-center gap-2 rounded-[6px] border border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 text-[11.5px] text-[#475e75] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300">
                <Info size={14} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <span>
                  {isEn
                    ? "Operating Hours & Trips/Hour strictly use Hour-Meter delta (End − Start) from Pre-Start Inspections or Closing Overrides. Transfer run-time is shown separately as supplementary trip duration."
                    : "เกณฑ์ชั่วโมงทำงานและ เที่ยว/ชม. คำนวณจากผลต่างชั่วโมงมิเตอร์ใบเช็ครถ (หรือปิดงวดเสริม) เท่านั้น ส่วนเวลาวิ่งงานย้ายแสดงเป็นข้อมูลเสริมแยกคอลัมน์"}
                </span>
              </div>

              {/* Trips/Hour Top Bar Visual */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn
                      ? `Trips / Hour Efficiency Ranking — ${periodTitle}`
                      : `เปรียบเทียบประสิทธิภาพจำนวนเที่ยวต่อชั่วโมง (Trips/Hour) — ${periodTitle}`}
                  </span>
                </div>
                <div className="p-4">
                  {(() => {
                    const ranked = [...filteredVehicles]
                      .filter((v) => v.tripsPerHour !== null && v.tripsPerHour > 0)
                      .sort((a, b) => (b.tripsPerHour || 0) - (a.tripsPerHour || 0))
                      .slice(0, 12);
                    if (ranked.length === 0) {
                      return (
                        <div className="py-6 text-center text-[12px] text-[#556b82] dark:text-slate-400">
                          {isEn
                            ? "No vehicles have both completed trips and positive hour-meter delta in this period."
                            : "ยังไม่มีรถที่มีทั้งจำนวนเที่ยววิ่งและผลต่างชั่วโมงมิเตอร์ในงวดนี้"}
                        </div>
                      );
                    }
                    const maxRate = Math.max(0.1, ranked[0].tripsPerHour || 1);
                    return (
                      <div className="space-y-2">
                        {ranked.map((v) => {
                          const wPct = Math.min(100, ((v.tripsPerHour || 0) / maxRate) * 100);
                          return (
                            <div
                              key={v.profile.vehicleId}
                              onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                              className="grid grid-cols-12 items-center gap-2 text-[11.5px] cursor-pointer hover:bg-[#f8fafc] dark:hover:bg-[#152646]/50 rounded-[4px] px-1 py-0.5"
                            >
                              <div className="col-span-2 font-bold text-[#087eaf] dark:text-[#38bdf8]">
                                {v.profile.vehicleId}
                              </div>
                              <div className="col-span-7">
                                <div className="h-3.5 w-full overflow-hidden rounded-[3px] bg-slate-100 dark:bg-slate-800">
                                  <div
                                    style={{ width: `${wPct}%` }}
                                    className="h-full bg-[#087eaf] dark:bg-[#38bdf8]"
                                  />
                                </div>
                              </div>
                              <div className="col-span-3 text-right font-semibold tabular-nums">
                                {fmt(v.tripsPerHour, 2)} {isEn ? "trips/hr" : "เที่ยว/ชม."}{" "}
                                <span className="font-normal text-[#556b82]">
                                  ({v.totalTrips} / {fmt(v.operatingHours, 1)}h)
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Detailed Trip & Time Table */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn ? "Per-Vehicle Trips, Hour-Meter & Capacity Analysis" : "ตารางวิเคราะห์เที่ยววิ่ง ชั่วโมงมิเตอร์ และอัตราบรรทุก"}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11.5px]">
                    <thead>
                      <tr className={THEAD_ROW}>
                        <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "Vehicle" : "รหัสรถ"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips" : "จำนวนเที่ยว"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Tonnage" : "น้ำหนักรวม (ตัน)"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Start Hr" : "ชม.เริ่ม"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "End Hr" : "ชม.สิ้นสุด"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Op. Hours" : "ชั่วโมงมิเตอร์"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips/Hr" : "เที่ยว/ชม."}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Avg Trip (Min)*" : "เฉลี่ย/เที่ยว (น.)*"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Avg Load/Trip" : "ตัน/เที่ยว"}</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? "Cap. Util %" : "ใช้ความจุ %"}</th>
                      </tr>
                    </thead>
                    <tbody className={TBODY_DIVIDE}>
                      {filteredVehicles.map((v) => (
                        <tr
                          key={v.profile.vehicleId}
                          onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                          className="cursor-pointer transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                        >
                          <td className="px-3 py-1.5 font-bold whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                            {v.profile.vehicleId}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {v.totalTrips > 0 ? v.totalTrips.toLocaleString() : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {v.totalTon > 0 ? fmt(v.totalTon, 2) : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                            {fmt(v.startHours, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                            {fmt(v.endHours, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-bold tabular-nums whitespace-nowrap">
                            {fmt(v.operatingHours, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-bold tabular-nums whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                            {fmt(v.tripsPerHour, 2)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                            {v.avgTripMinutes !== null ? `${fmt(v.avgTripMinutes, 1)}` : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {fmt(v.avgLoadTonPerTrip, 2)}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {v.capacityUtilizationPct !== null
                              ? `${fmt(v.capacityUtilizationPct, 1)}%`
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 4: COST PER TON ANALYSIS
          ================================================================== */}
          {activeTab === "cost" && (
            <div className="space-y-2.5">
              {/* Cost Structure Strip */}
              <div className={PANEL}>
                <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-5 sm:divide-y-0 dark:divide-[#1e3a5f]">
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Total Direct Cost" : "ต้นทุนรวมทุกหมวด"}
                    </div>
                    <div className="mt-0.5 font-mono text-[16px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-slate-100">
                      {fmtCurrency(scopedFleetSummary.totalCost)}
                    </div>
                    <div className="mt-0.5 text-[11px] font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                      {scopedFleetSummary.costPerTon !== null
                        ? `${fmtCurrency(scopedFleetSummary.costPerTon, 2)}/${isEn ? "Ton" : "ตัน"}`
                        : "—"}
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Fuel Cost" : "ค่าน้ำมัน"}
                    </div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold leading-tight tabular-nums">
                      {fmtCurrency(scopedFleetSummary.fuelCost)}
                    </div>
                    <div className="mt-0.5 text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                      {scopedFleetSummary.fuelCostPerTon !== null
                        ? `${fmtCurrency(scopedFleetSummary.fuelCostPerTon, 2)}/${isEn ? "T" : "ตัน"}`
                        : "—"}
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Repair Cost" : "ค่าซ่อมบำรุง"}
                    </div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold leading-tight tabular-nums">
                      {fmtCurrency(scopedFleetSummary.repairCost)}
                    </div>
                    <div className="mt-0.5 text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                      {scopedFleetSummary.repairCostPerTon !== null
                        ? `${fmtCurrency(scopedFleetSummary.repairCostPerTon, 2)}/${isEn ? "T" : "ตัน"}`
                        : "—"}
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "PM Cost" : "ค่าบำรุงรักษา (PM)"}
                    </div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold leading-tight tabular-nums">
                      {fmtCurrency(scopedFleetSummary.pmCost)}
                    </div>
                    <div className="mt-0.5 text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                      {scopedFleetSummary.pmCostPerTon !== null
                        ? `${fmtCurrency(scopedFleetSummary.pmCostPerTon, 2)}/${isEn ? "T" : "ตัน"}`
                        : "—"}
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Tire Cost" : "ค่ายางเปลี่ยน"}
                    </div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold leading-tight tabular-nums">
                      {fmtCurrency(scopedFleetSummary.tireCost)}
                    </div>
                    <div className="mt-0.5 text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                      {scopedFleetSummary.tireCostPerTon !== null
                        ? `${fmtCurrency(scopedFleetSummary.tireCostPerTon, 2)}/${isEn ? "T" : "ตัน"}`
                        : "—"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Ranked Per-Vehicle Cost/Ton Stacked Bar Chart */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn
                      ? "Cost per Ton Ranking by Vehicle (Highest to Lowest)"
                      : "จัดอันดับต้นทุนต่อตันรายคัน (บาท/ตัน — สูงไปต่ำ)"}
                  </span>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#556b82] dark:text-slate-400">
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-500" />
                      {isEn ? "Fuel" : "น้ำมัน"}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-rose-500" />
                      {isEn ? "Repair" : "ซ่อม"}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#087eaf]" />
                      PM
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-slate-500" />
                      {isEn ? "Tire" : "ยาง"}
                    </span>
                  </div>
                </div>
                <div className="p-3.5">
                  {(() => {
                    const ranked = [...filteredVehicles]
                      .filter((v) => v.costPerTon !== null && v.costPerTon > 0)
                      .sort((a, b) => (b.costPerTon || 0) - (a.costPerTon || 0))
                      .slice(0, 12);
                    if (ranked.length === 0) {
                      return (
                        <div className="py-5 text-center text-[12px] text-[#556b82] dark:text-slate-400">
                          {isEn
                            ? "No vehicles have both direct costs and hauled tonnage in this period."
                            : "ยังไม่มีรถที่มีทั้งข้อมูลต้นทุนและน้ำหนักบรรทุก (ตัน) ในงวดนี้"}
                        </div>
                      );
                    }
                    const maxCpt = Math.max(1, ranked[0].costPerTon || 1);
                    return (
                      <div className="space-y-1.5">
                        {ranked.map((v) => {
                          const totalW = Math.min(100, ((v.costPerTon || 0) / maxCpt) * 100);
                          const sumC = v.totalCost || 1;
                          const fW = (v.fuelCost / sumC) * totalW;
                          const rW = (v.repairCost / sumC) * totalW;
                          const pW = (v.pmCost / sumC) * totalW;
                          const tW = (v.tireCost / sumC) * totalW;
                          return (
                            <div
                              key={v.profile.vehicleId}
                              onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                              className="grid grid-cols-12 items-center gap-2 text-[11.5px] cursor-pointer hover:bg-[#f5faff] dark:hover:bg-[#152544] rounded-[4px] px-1 py-0.5"
                            >
                              <div className="col-span-2 font-bold text-[#087eaf] dark:text-[#38bdf8]">
                                {v.profile.vehicleId}
                              </div>
                              <div className="col-span-7">
                                <div className="flex h-3 w-full overflow-hidden rounded-[3px] bg-slate-100 dark:bg-slate-800">
                                  <div style={{ width: `${fW}%` }} className="h-full bg-amber-500" />
                                  <div style={{ width: `${rW}%` }} className="h-full bg-rose-500" />
                                  <div style={{ width: `${pW}%` }} className="h-full bg-[#087eaf]" />
                                  <div style={{ width: `${tW}%` }} className="h-full bg-slate-500" />
                                </div>
                              </div>
                              <div className="col-span-3 text-right font-bold tabular-nums">
                                {fmtCurrency(v.costPerTon, 2)}/{isEn ? "T" : "ตัน"}{" "}
                                <span className="font-normal text-[#556b82]">
                                  ({fmt(v.totalTon, 1)}T)
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Detailed Per-Vehicle Cost Table */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn ? "Per-Vehicle Direct Cost & Cost/Ton Breakdown" : "ตารางต้นทุนแยกหมวดและบาท/ตันรายคัน"}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11.5px]">
                    <thead>
                      <tr className={THEAD_ROW}>
                        <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "Vehicle" : "รหัสรถ"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Tonnage" : "น้ำหนัก (ตัน)"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Fuel" : "ค่าน้ำมัน"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Repair" : "ค่าซ่อม"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">PM</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Tire" : "ค่ายาง"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Total Cost" : "ต้นทุนรวม"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Cost/Ton" : "บาท/ตัน"}</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? "MoM / YoY" : "เทียบ MoM / YoY"}</th>
                      </tr>
                    </thead>
                    <tbody className={TBODY_DIVIDE}>
                      {[...filteredVehicles]
                        .sort((a, b) => (b.costPerTon || -1) - (a.costPerTon || -1))
                        .map((v) => (
                          <tr
                            key={v.profile.vehicleId}
                            onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                            className="cursor-pointer transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                          >
                            <td className="px-3 py-1.5 font-bold whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                              {v.profile.vehicleId}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {v.totalTon > 0 ? fmt(v.totalTon, 2) : "—"}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {v.fuelCost > 0 ? fmtCurrency(v.fuelCost) : "—"}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {v.repairCost > 0 ? fmtCurrency(v.repairCost) : "—"}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {v.pmCost > 0 ? fmtCurrency(v.pmCost) : "—"}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {v.tireCost > 0 ? fmtCurrency(v.tireCost) : "—"}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                              {v.totalCost > 0 ? fmtCurrency(v.totalCost) : "—"}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-bold tabular-nums whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                              {v.costPerTon !== null ? fmtCurrency(v.costPerTon, 2) : "—"}
                            </td>
                            <td className="px-3 py-1.5 text-right whitespace-nowrap">
                              <div className="flex flex-col items-end">
                                <DeltaBadge
                                  diff={v.mom?.costPerTonDiff}
                                  decimals={2}
                                  lowerIsBetter
                                  label="MoM"
                                />
                                <DeltaBadge
                                  diff={v.yoy?.costPerTonDiff}
                                  decimals={2}
                                  lowerIsBetter
                                  label="YoY"
                                />
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 5: FUEL CONSUMPTION ANALYSIS (ICE ONLY)
          ================================================================== */}
          {activeTab === "fuel" && (
            <div className="space-y-2.5">
              {/* ICE Fuel KPI Strip */}
              <div className={PANEL}>
                <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-5 sm:divide-y-0 dark:divide-[#1e3a5f]">
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "ICE Vehicles" : "รถเครื่องยนต์ (ICE)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums">
                        {iceVehicles.length}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "units" : "คัน"}
                      </span>
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Total Fuel Issued" : "น้ำมันเบิกใช้รวม"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums">
                        {fmt(
                          iceVehicles.reduce((s, v) => s + v.fuelLiters, 0),
                          1
                        )}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "L" : "ลิตร"}
                      </span>
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Total Fuel Cost" : "ค่าน้ำมันรวม"}
                    </div>
                    <div className="mt-0.5 font-mono text-[16px] font-bold leading-tight tabular-nums">
                      {fmtCurrency(iceVehicles.reduce((s, v) => s + v.fuelCost, 0))}
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Fleet Avg Rate" : "อัตราสิ้นเปลืองเฉลี่ย"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                        {fmt(fullDataset.iceSummary.fuelLitersPerHour, 2)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "L/Hr" : "ลิตร/ชม."}
                      </span>
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Distance Efficiency" : "ระยะทางต่อลิตร"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums">
                        {fmt(fullDataset.iceSummary.kmPerLiter, 2)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "KM/L" : "กม./ลิตร"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* ICE Fuel Table */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn
                      ? `ICE Vehicle Fuel Consumption Analysis (Liters / Operating Hour) — ${periodTitle}`
                      : `วิเคราะห์อัตราการใช้น้ำมันรถเครื่องยนต์รายคัน (ลิตร/ชม.มิเตอร์) — ${periodTitle}`}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11.5px]">
                    <thead>
                      <tr className={THEAD_ROW}>
                        <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "Vehicle" : "รหัสรถ"}</th>
                        <th className="px-2.5 py-2 text-left whitespace-nowrap">{isEn ? "Group" : "กลุ่มรถ"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Fuel (L)" : "น้ำมัน (ลิตร)"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Fuel Cost" : "ค่าน้ำมัน"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Op. Hours" : "ชม.มิเตอร์"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Rate (L/Hr)" : "อัตรา (ลิตร/ชม.)"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Group Avg" : "เฉลี่ยกลุ่ม"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "KM/L" : "กม./ลิตร"}</th>
                        <th className="px-3 py-2 text-center whitespace-nowrap">{isEn ? "Check" : "ประเมิน"}</th>
                      </tr>
                    </thead>
                    <tbody className={TBODY_DIVIDE}>
                      {[...iceVehicles]
                        .sort((a, b) => (b.fuelLitersPerHour || -1) - (a.fuelLitersPerHour || -1))
                        .map((v) => {
                          const grpAvg = fullDataset.groupAvgFuelRate[v.profile.groupId] ?? null;
                          const isOutlier = v.anomalies.some((a) => a.code === "fuel_rate_outlier");
                          return (
                            <tr
                              key={v.profile.vehicleId}
                              onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                              className="cursor-pointer transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                            >
                              <td className="px-3 py-1.5 font-bold whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                                {v.profile.vehicleId}
                              </td>
                              <td className="px-2.5 py-1.5 whitespace-nowrap text-[#556b82] dark:text-slate-300">
                                {getPerfGroupLabel(v.profile.groupId, isEn)}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                                {v.fuelLiters > 0 ? fmt(v.fuelLiters, 1) : "—"}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {v.fuelCost > 0 ? fmtCurrency(v.fuelCost) : "—"}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {fmt(v.operatingHours, 1)}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-bold tabular-nums whitespace-nowrap">
                                {v.fuelLitersPerHour !== null
                                  ? `${fmt(v.fuelLitersPerHour, 2)}`
                                  : "—"}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                                {grpAvg !== null ? fmt(grpAvg, 2) : "—"}
                              </td>
                              <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {fmt(v.kmPerLiter, 2)}
                              </td>
                              <td className="px-3 py-1.5 text-center whitespace-nowrap">
                                {isOutlier ? (
                                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                                    <AlertTriangle size={11} />
                                    {isEn ? "High Usage" : "กินน้ำมันสูง"}
                                  </span>
                                ) : v.fuelLitersPerHour !== null ? (
                                  <span className="inline-flex items-center gap-1 rounded-[4px] border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                    <CheckCircle2 size={11} />
                                    {isEn ? "Normal" : "ปกติ"}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 6: EV ENERGY ANALYSIS
          ================================================================== */}
          {activeTab === "ev" && (
            <div className="space-y-2.5">
              {/* Live EV Charging Sync Banner */}
              <div className="flex items-start gap-2.5 rounded-[6px] border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-[11.5px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <Zap size={15} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <div className="font-bold">
                    {isEn
                      ? "EV Charging Telemetry (kWh & TOU Electricity Cost) — Connected Live"
                      : "เชื่อมต่อข้อมูลพลังงานไฟฟ้ารถ EV (kWh และค่าไฟฟ้าตามช่วงเวลา TOU) อัตโนมัติ"}
                  </div>
                  <p className="mt-0.5 text-[11px] opacity-90">
                    {isEn
                      ? "Completed sessions from all EV Charging station bays automatically feed kWh, electricity cost (Peak / Off-Peak / Normal), kWh/Hr, and EV Cost/Ton into this analysis."
                      : "ข้อมูลพลังงานไฟฟ้า (kWh) และค่าไฟฟ้าสุทธิจากตู้ชาร์จไฟรถไฟฟ้าทุกตู้ที่ชาร์จเสร็จสิ้นแล้ว จะถูกดึงมาคำนวณอัตราใช้ไฟฟ้า (kWh/ชม.) และต้นทุนบาท/ตัน ของรถ EV แต่ละคันอัตโนมัติ"}
                  </p>
                </div>
              </div>

              {/* EV Fleet Real KPIs */}
              <div className={PANEL}>
                <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 dark:divide-[#1e3a5f]">
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "EV Fleet Count" : "จำนวนรถไฟฟ้า (EV)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums">
                        {evVehicles.length}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "units" : "คัน"}
                      </span>
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "EV Actual Distance" : "ระยะทางวิ่งจริง EV"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums">
                        {fmt(fullDataset.evSummary.actualDistanceKm, 1)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">KM</span>
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "EV Trips / Hours" : "เที่ยววิ่ง / ชม.มิเตอร์"}
                    </div>
                    <div className="mt-0.5 font-mono text-[16px] font-bold leading-tight tabular-nums">
                      {fullDataset.evSummary.totalTrips.toLocaleString()} /{" "}
                      {fmt(fullDataset.evSummary.operatingHours, 1)}
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "EV Energy (kWh)" : "ไฟฟ้าที่ใช้ (kWh)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums text-emerald-700 dark:text-emerald-400">
                        {fmt(fullDataset.evSummary.evEnergyKwh, 1)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">kWh</span>
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "Electricity Cost" : "ค่าไฟฟ้าสะสม EV"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                        {fullDataset.evSummary.evEnergyCost !== null
                          ? fmtCurrency(fullDataset.evSummary.evEnergyCost, 0)
                          : "—"}
                      </span>
                    </div>
                  </div>
                  <div className={KPI_CELL}>
                    <div className={KPI_LABEL}>
                      {isEn ? "EV Rate (kWh/Hr)" : "อัตราใช้ไฟฟ้า (kWh/ชม.)"}
                    </div>
                    <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
                      <span className="font-mono text-[16px] font-bold leading-tight tabular-nums text-emerald-700 dark:text-emerald-400">
                        {fmt(fullDataset.evSummary.evKwhPerHour, 2)}
                      </span>
                      <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">kWh/ชม.</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* EV Per-Vehicle Table */}
              <div className={PANEL}>
                <div className={PANEL_HEADER}>
                  <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn ? `EV Fleet Performance Detail — ${periodTitle}` : `รายละเอียดประสิทธิภาพรถไฟฟ้ารายคัน (EV) — ${periodTitle}`}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11.5px]">
                    <thead>
                      <tr className={THEAD_ROW}>
                        <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "EV Vehicle" : "รหัสรถ EV"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Actual KM" : "ระยะทางจริง"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Target KM" : "เป้าหมาย"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Gap KM" : "Gap"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips" : "เที่ยว"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Op. Hours" : "ชม.มิเตอร์"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Trips/Hr" : "เที่ยว/ชม."}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "kWh" : "ไฟฟ้า (kWh)"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Elec. Cost" : "ค่าไฟฟ้า"}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "kWh/Hr" : "kWh/ชม."}</th>
                        <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "Total Cost" : "ต้นทุนรวม"}</th>
                        <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? "Cost/Ton" : "บาท/ตัน"}</th>
                      </tr>
                    </thead>
                    <tbody className={TBODY_DIVIDE}>
                      {evVehicles.map((v) => (
                        <tr
                          key={v.profile.vehicleId}
                          onClick={() => setDrilldownVehicleId(v.profile.vehicleId)}
                          className="cursor-pointer transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                        >
                          <td className="px-3 py-1.5 font-bold whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                            {v.profile.vehicleId}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {fmt(v.actualDistanceKm, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                            {v.targetDistanceKm > 0 ? fmt(v.targetDistanceKm, 0) : "—"}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                              v.performanceGapKm === null
                                ? "text-slate-400"
                                : v.performanceGapKm >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400"
                            }`}
                          >
                            {v.performanceGapKm !== null
                              ? `${v.performanceGapKm >= 0 ? "+" : ""}${fmt(v.performanceGapKm, 1)}`
                              : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {v.totalTrips > 0 ? v.totalTrips.toLocaleString() : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {fmt(v.operatingHours, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {fmt(v.tripsPerHour, 2)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                            {fmt(v.evEnergyKwh, 1)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap text-[#087eaf] dark:text-[#38bdf8]">
                            {v.evEnergyCost !== null && v.evEnergyCost > 0
                              ? fmtCurrency(v.evEnergyCost, 0)
                              : "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {fmt(v.evKwhPerHour, 2)}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {v.totalCost > 0 ? fmtCurrency(v.totalCost) : "—"}
                          </td>
                          <td className="px-3 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                            {v.costPerTon !== null ? fmtCurrency(v.costPerTon, 2) : "—"}
                          </td>
                        </tr>
                      ))}
                      {evVehicles.length === 0 && (
                        <tr>
                          <td colSpan={12} className="px-4 py-6 text-center text-[12px] text-[#6a6d70]">
                            {isEn ? "No EV vehicles found in current filter." : "ไม่พบรถไฟฟ้า (EV) ในตัวกรองปัจจุบัน"}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-[#e5eaee] bg-[#f8fafc] px-3.5 py-1.5 text-[11px] text-[#6a6d70] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-400">
                  {isEn
                    ? "Total Cost & Cost/Ton for EV vehicles automatically include completed EV Charging electricity costs plus Maintenance, PM, and Tire costs."
                    : "ต้นทุนรวมและบาท/ตัน ของรถ EV คำนวณรวมค่าไฟฟ้าจากการชาร์จจริง พร้อมค่าซ่อมบำรุง ค่า PM และค่ายางครบทั้ง 4 หมวดอัตโนมัติ"}
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 7: MONTHLY EXECUTIVE REPORT (PRINT-TO-PDF & EXCEL READY)
          ================================================================== */}
          {activeTab === "executive_report" && (
            <div className="space-y-3">
              {/* Executive Print Header */}
              <div className={`${PANEL} p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[#d9e0e5] pb-3 dark:border-[#1e3a5f]">
                  <div>
                    <div className="text-[10.5px] font-bold tracking-wider uppercase text-[#087eaf] dark:text-[#38bdf8]">
                      WMS MATERIAL HANDLING · EXECUTIVE PERFORMANCE REPORT
                    </div>
                    <h2 className="mt-0.5 text-[16px] font-bold text-[#1d2d3e] dark:text-slate-100">
                      {isEn
                        ? `Vehicle Performance Executive Report — ${periodTitle}`
                        : `รายงานวิเคราะห์ประสิทธิภาพการทำงานรถสำหรับผู้บริหาร — ${periodTitle}`}
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                      {isEn
                        ? `Scope: ${scopedFleetSummary.vehicleCount} vehicles | Real WMS Operational Data (Zero Mock Data)`
                        : `ขอบเขต: รถจำนวน ${scopedFleetSummary.vehicleCount} คัน | แหล่งข้อมูลปฏิบัติงานจริงจากระบบ WMS 100%`}
                    </p>
                  </div>
                  <div className="print:hidden flex items-center gap-1.5">
                    <button type="button" onClick={handleExportExcel} className={BTN_SECONDARY}>
                      <FileSpreadsheet size={13} />
                      {isEn ? "Download Excel" : "ดาวน์โหลด Excel"}
                    </button>
                    <button type="button" onClick={() => window.print()} className={BTN_PRIMARY}>
                      <Printer size={13} />
                      {isEn ? "Print / Save PDF" : "พิมพ์ / บันทึก PDF"}
                    </button>
                  </div>
                </div>

                {/* 10-KPI Executive Scorecard Table */}
                <div className="mt-3.5">
                  <h3 className="mb-1.5 text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn ? "1. Executive 10-KPI Scorecard (MoM & YoY)" : "1. ตารางสรุป 10 KPI หลัก (เทียบเดือนก่อน MoM และปีก่อน YoY)"}
                  </h3>
                  <div className="overflow-x-auto rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                    <table className="w-full border-collapse text-[11.5px]">
                      <thead>
                        <tr className={THEAD_ROW}>
                          <th className="px-3 py-2 text-left whitespace-nowrap">#</th>
                          <th className="px-3 py-2 text-left whitespace-nowrap">{isEn ? "KPI Metric" : "ตัวชี้วัดประสิทธิภาพ (KPI)"}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? "Actual Result" : "ผลการดำเนินงานจริง"}</th>
                          <th className="px-3 py-2 text-center whitespace-nowrap">{isEn ? "Unit" : "หน่วย"}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? "vs Prev Month (MoM)" : "เทียบเดือนก่อน (MoM)"}</th>
                          <th className="px-3 py-2 text-right whitespace-nowrap">{isEn ? `vs ${selectedYear - 1} (YoY)` : `เทียบปี ${selectedYear - 1} (YoY)`}</th>
                        </tr>
                      </thead>
                      <tbody className={TBODY_DIVIDE}>
                        {[
                          {
                            no: 1,
                            name: isEn ? "Actual Distance" : "ระยะทางวิ่งจริง (Actual Distance)",
                            val: fmt(scopedFleetSummary.actualDistanceKm, 1),
                            unit: "KM",
                            mom: <DeltaBadge diff={fleetMom?.actualDistanceKmDiff} label="" />,
                            yoy: <DeltaBadge diff={fleetYoy?.actualDistanceKmDiff} label="" />,
                          },
                          {
                            no: 2,
                            name: isEn ? "Target Distance" : "เป้าหมายระยะทาง (Target Distance)",
                            val:
                              scopedFleetSummary.targetDistanceKm > 0
                                ? fmt(scopedFleetSummary.targetDistanceKm, 0)
                                : "—",
                            unit: "KM",
                            mom: "—",
                            yoy: "—",
                          },
                          {
                            no: 3,
                            name: isEn ? "Performance Gap" : "ระยะห่างจากเป้าหมาย (Performance Gap)",
                            val:
                              scopedFleetSummary.performanceGapKm !== null
                                ? `${scopedFleetSummary.performanceGapKm >= 0 ? "+" : ""}${fmt(
                                    scopedFleetSummary.performanceGapKm,
                                    1
                                  )}`
                                : "—",
                            unit: "KM",
                            mom: "—",
                            yoy: "—",
                          },
                          {
                            no: 4,
                            name: isEn ? "Achievement" : "เปอร์เซ็นต์ความสำเร็จ (Achievement)",
                            val:
                              scopedFleetSummary.achievementPct !== null
                                ? `${fmt(scopedFleetSummary.achievementPct, 1)}%`
                                : "—",
                            unit: "%",
                            mom: <DeltaBadge diff={fleetMom?.achievementPctDiff} unit="%" label="" />,
                            yoy: <DeltaBadge diff={fleetYoy?.achievementPctDiff} unit="%" label="" />,
                          },
                          {
                            no: 5,
                            name: isEn ? "Total Trips" : "จำนวนเที่ยววิ่ง (Total Trips)",
                            val: scopedFleetSummary.totalTrips.toLocaleString(),
                            unit: isEn ? "Trips" : "เที่ยว",
                            mom: <DeltaBadge diff={fleetMom?.totalTripsDiff} decimals={0} label="" />,
                            yoy: <DeltaBadge diff={fleetYoy?.totalTripsDiff} decimals={0} label="" />,
                          },
                          {
                            no: 6,
                            name: isEn ? "Operating Hours (Hour-Meter)" : "เวลาวิ่งจริง (ชั่วโมงมิเตอร์)",
                            val: fmt(scopedFleetSummary.operatingHours, 1),
                            unit: isEn ? "Hours" : "ชั่วโมง",
                            mom: <DeltaBadge diff={fleetMom?.operatingHoursDiff} label="" />,
                            yoy: <DeltaBadge diff={fleetYoy?.operatingHoursDiff} label="" />,
                          },
                          {
                            no: 7,
                            name: isEn ? "Trips per Hour" : "จำนวนเที่ยวต่อชั่วโมง (Trips/Hour)",
                            val: fmt(scopedFleetSummary.tripsPerHour, 2),
                            unit: isEn ? "Trips/Hr" : "เที่ยว/ชม.",
                            mom: <DeltaBadge diff={fleetMom?.tripsPerHourDiff} decimals={2} label="" />,
                            yoy: <DeltaBadge diff={fleetYoy?.tripsPerHourDiff} decimals={2} label="" />,
                          },
                          {
                            no: 8,
                            name: isEn ? "Cost per Ton" : "ต้นทุนต่อการขนส่ง (Cost per Ton)",
                            val:
                              scopedFleetSummary.costPerTon !== null
                                ? fmtCurrency(scopedFleetSummary.costPerTon, 2)
                                : "—",
                            unit: isEn ? "THB/Ton" : "บาท/ตัน",
                            mom: (
                              <DeltaBadge
                                diff={fleetMom?.costPerTonDiff}
                                decimals={2}
                                lowerIsBetter
                                label=""
                              />
                            ),
                            yoy: (
                              <DeltaBadge
                                diff={fleetYoy?.costPerTonDiff}
                                decimals={2}
                                lowerIsBetter
                                label=""
                              />
                            ),
                          },
                          {
                            no: 9,
                            name: isEn ? "Fuel Consumption (ICE)" : "อัตราการใช้น้ำมันรถเครื่องยนต์ (Fuel Consumption)",
                            val: fmt(scopedFleetSummary.fuelLitersPerHour, 2),
                            unit: isEn ? "L/Hr" : "ลิตร/ชม.",
                            mom: (
                              <DeltaBadge
                                diff={fleetMom?.fuelLitersPerHourDiff}
                                decimals={2}
                                lowerIsBetter
                                label=""
                              />
                            ),
                            yoy: (
                              <DeltaBadge
                                diff={fleetYoy?.fuelLitersPerHourDiff}
                                decimals={2}
                                lowerIsBetter
                                label=""
                              />
                            ),
                          },
                          {
                            no: 10,
                            name: isEn ? "EV Energy Consumption" : "อัตราการใช้ไฟฟ้ารถ EV (EV Energy Consumption)",
                            val:
                              scopedFleetSummary.evKwhPerHour !== null
                                ? fmt(scopedFleetSummary.evKwhPerHour, 2)
                                : scopedFleetSummary.evEnergyKwh !== null
                                ? `${fmt(scopedFleetSummary.evEnergyKwh, 1)} kWh`
                                : "—",
                            unit: isEn ? "kWh/Hr" : "kWh/ชม.",
                            mom: "—",
                            yoy: "—",
                          },
                        ].map((row) => (
                          <tr key={row.no} className="hover:bg-[#f5faff] dark:hover:bg-[#152544]">
                            <td className="px-3 py-1.5 font-semibold tabular-nums whitespace-nowrap text-[#556b82]">
                              {row.no}
                            </td>
                            <td className="px-3 py-1.5 font-semibold whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                              {row.name}
                            </td>
                            <td className="px-3 py-1.5 text-right font-bold tabular-nums whitespace-nowrap">
                              {row.val}
                            </td>
                            <td className="px-3 py-1.5 text-center whitespace-nowrap text-[#556b82]">{row.unit}</td>
                            <td className="px-3 py-1.5 text-right whitespace-nowrap">{row.mom}</td>
                            <td className="px-3 py-1.5 text-right whitespace-nowrap">{row.yoy}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Top Performing vs Attention Vehicles */}
                <div className="mt-3.5 grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div className="rounded-[6px] border border-[#d9e0e5] p-3 dark:border-[#1e3a5f]">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold text-emerald-800 dark:text-emerald-400">
                      <CheckCircle2 size={13} />
                      {isEn ? "2A. Top 5 Performing Vehicles (Distance / Trips)" : "2A. รถที่ทำผลงานสูงสุด 5 อันดับแรก"}
                    </div>
                    <table className="w-full border-collapse text-[11.5px]">
                      <thead>
                        <tr className="border-b border-[#e5eaee] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:text-slate-300">
                          <th className="py-1.5 pr-2 text-left whitespace-nowrap">{isEn ? "Vehicle" : "รหัสรถ"}</th>
                          <th className="px-2 py-1.5 text-right whitespace-nowrap">{isEn ? "KM" : "ระยะทาง"}</th>
                          <th className="px-2 py-1.5 text-right whitespace-nowrap">{isEn ? "Ach%" : "สำเร็จ%"}</th>
                          <th className="px-2 py-1.5 text-right whitespace-nowrap">{isEn ? "Trips" : "เที่ยว"}</th>
                          <th className="py-1.5 pl-2 text-right whitespace-nowrap">{isEn ? "Cost/T" : "บาท/ตัน"}</th>
                        </tr>
                      </thead>
                      <tbody className={TBODY_DIVIDE}>
                        {[...filteredVehicles]
                          .filter((v) => v.hasAnyActivity)
                          .sort(
                            (a, b) =>
                              (b.achievementPct ?? -1) - (a.achievementPct ?? -1) ||
                              (b.actualDistanceKm ?? -1) - (a.actualDistanceKm ?? -1) ||
                              b.totalTrips - a.totalTrips
                          )
                          .slice(0, 5)
                          .map((v) => (
                            <tr key={v.profile.vehicleId}>
                              <td className="py-1.5 pr-2 font-bold whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                                {v.profile.vehicleId}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {fmt(v.actualDistanceKm, 1)}
                              </td>
                              <td className="px-2 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                                {v.achievementPct !== null ? `${fmt(v.achievementPct, 1)}%` : "—"}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {v.totalTrips.toLocaleString()}
                              </td>
                              <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap">
                                {v.costPerTon !== null ? fmtCurrency(v.costPerTon, 2) : "—"}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="rounded-[6px] border border-[#d9e0e5] p-3 dark:border-[#1e3a5f]">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold text-rose-800 dark:text-rose-400">
                      <AlertTriangle size={13} />
                      {isEn ? "2B. Top 5 Attention Vehicles (Highest Cost/Ton or Lowest Gap)" : "2B. รถที่ควรติดตามแก้ไข 5 อันดับ (ต้นทุน/ตันสูง หรือ Gap ต่ำสุด)"}
                    </div>
                    <table className="w-full border-collapse text-[11.5px]">
                      <thead>
                        <tr className="border-b border-[#e5eaee] text-[10.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:text-slate-300">
                          <th className="py-1.5 pr-2 text-left whitespace-nowrap">{isEn ? "Vehicle" : "รหัสรถ"}</th>
                          <th className="px-2 py-1.5 text-right whitespace-nowrap">{isEn ? "Gap KM" : "Gap (KM)"}</th>
                          <th className="px-2 py-1.5 text-right whitespace-nowrap">{isEn ? "Cost/T" : "บาท/ตัน"}</th>
                          <th className="px-2 py-1.5 text-right whitespace-nowrap">{isEn ? "L/Hr" : "ลิตร/ชม."}</th>
                          <th className="py-1.5 pl-2 text-right whitespace-nowrap">{isEn ? "Alerts" : "แจ้งเตือน"}</th>
                        </tr>
                      </thead>
                      <tbody className={TBODY_DIVIDE}>
                        {[...filteredVehicles]
                          .filter((v) => v.hasAnyActivity || v.anomalies.length > 0)
                          .sort(
                            (a, b) =>
                              (b.costPerTon ?? -1) - (a.costPerTon ?? -1) ||
                              (a.performanceGapKm ?? 999999) - (b.performanceGapKm ?? 999999)
                          )
                          .slice(0, 5)
                          .map((v) => (
                            <tr key={v.profile.vehicleId}>
                              <td className="py-1.5 pr-2 font-bold whitespace-nowrap text-[#1d2d3e] dark:text-slate-100">
                                {v.profile.vehicleId}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-rose-700 dark:text-rose-400">
                                {v.performanceGapKm !== null
                                  ? `${v.performanceGapKm >= 0 ? "+" : ""}${fmt(
                                      v.performanceGapKm,
                                      1
                                    )}`
                                  : "—"}
                              </td>
                              <td className="px-2 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">
                                {v.costPerTon !== null ? fmtCurrency(v.costPerTon, 2) : "—"}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                                {fmt(v.fuelLitersPerHour, 2)}
                              </td>
                              <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap text-amber-700 dark:text-amber-300">
                                {v.anomalies.length}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 12-Month Summary Table */}
                <div className="mt-3.5">
                  <h3 className="mb-1.5 text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {isEn
                      ? `3. 12-Month Fleet Performance Summary (${selectedYear})`
                      : `3. ตารางสรุปผลงานกองรถรายเดือนตลอดปี ${selectedYear}`}
                  </h3>
                  <div className="overflow-x-auto rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr className={THEAD_ROW}>
                          <th className="px-2.5 py-2 text-left whitespace-nowrap">{isEn ? "Month" : "เดือน"}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Actual KM" : "ระยะทาง"}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Target KM" : "เป้าหมาย"}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Gap KM" : "Gap"}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Ach %" : "สำเร็จ%"}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Trips" : "เที่ยว"}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Hours" : "ชม."}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Trips/Hr" : "เที่ยว/ชม."}</th>
                          <th className="px-2 py-2 text-right whitespace-nowrap">{isEn ? "Cost/Ton" : "บาท/ตัน"}</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">{isEn ? "ICE L/Hr" : "ลิตร/ชม."}</th>
                        </tr>
                      </thead>
                      <tbody className={TBODY_DIVIDE}>
                        {fullDataset.monthlyTrend.map((m) => (
                          <tr
                            key={m.monthKey}
                            className={
                              selectedMonth === m.monthIndex
                                ? "bg-[#edf7fb]/70 font-semibold dark:bg-[#0d2238]/70"
                                : "hover:bg-[#f5faff] dark:hover:bg-[#152544]"
                            }
                          >
                            <td className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                              {isEn ? m.enShort : m.thShort}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {fmt(m.actualDistanceKm, 1)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-[#556b82]">
                              {m.targetDistanceKm > 0 ? fmt(m.targetDistanceKm, 0) : "—"}
                            </td>
                            <td
                              className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${
                                m.performanceGapKm === null
                                  ? "text-slate-400"
                                  : m.performanceGapKm >= 0
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-700 dark:text-rose-400"
                              }`}
                            >
                              {m.performanceGapKm !== null
                                ? `${m.performanceGapKm >= 0 ? "+" : ""}${fmt(
                                    m.performanceGapKm,
                                    1
                                  )}`
                                : "—"}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {m.achievementPct !== null ? `${fmt(m.achievementPct, 1)}%` : "—"}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {m.totalTrips > 0 ? m.totalTrips.toLocaleString() : "—"}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {fmt(m.operatingHours, 1)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {fmt(m.tripsPerHour, 2)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {m.costPerTon !== null ? fmtCurrency(m.costPerTon, 2) : "—"}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {fmt(m.fuelLitersPerHour, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals & Per-Vehicle 12-Month Drilldown Drawer */}
      <TargetKmConfigModal
        isOpen={isTargetModalOpen}
        onClose={() => setIsTargetModalOpen(false)}
        targetConfig={targetConfig}
        profiles={fullDataset.vehicles.map((v) => v.profile)}
        isEn={isEn}
        onSave={handleSaveTargets}
      />

      <MonthlyMeterOverrideModal
        isOpen={meterModalState.isOpen}
        onClose={() => setMeterModalState((p) => ({ ...p, isOpen: false }))}
        year={selectedYear}
        initialMonth={meterModalState.month}
        initialVehicleId={meterModalState.vehicleId}
        vehiclesData={fullDataset.vehicles}
        meterOverrides={meterOverrides}
        isEn={isEn}
        onSaveEntry={handleSaveMeterOverride}
      />

      <VehicleDrilldownDrawer
        vehicle={drilldownVehicle}
        year={selectedYear}
        isEn={isEn}
        onClose={() => setDrilldownVehicleId(null)}
        onEditMeter={(vid, mIdx) => openMeterModal(vid, mIdx)}
      />
    </div>
  );
}
