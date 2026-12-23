/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  BarChart3,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { Employee, Vehicle } from "../types/officer";
import {
  MH_SHIFTS,
  MH_TEAMS,
  MhTransferRecord,
  fetchMhTransfersOnce,
  subscribeToMhTransfers,
  isRmTransferRecord,
} from "../services/forkliftDataService";
import { TransportStatisticsCharts } from "./TransportStatisticsCharts";

interface TransportStatisticsViewProps {
  vehicles: Vehicle[];
  employees?: Employee[];
}

type DatePreset = "today" | "yesterday" | "last7" | "thisMonth" | "all" | "custom";
type StatusScope = "active" | "completed" | "all";
type TransferScopeFilter = "all" | "FG" | "RM";
type StatsTab = "overview" | "vehicles" | "drivers" | "products" | "trips";

const SLA_LIMIT_SECONDS = 20 * 60;
const TRIPS_PAGE_SIZE = 20;

// ============================================================================
// SAP Fiori Horizon / Quartz Enterprise Design Tokens (Matched with TransportOperations)
// ============================================================================
const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_LABEL =
  "mb-1 block text-[12px] font-semibold leading-tight text-[#32363a] dark:text-slate-200";
const FIORI_CONTROL_INPUT =
  "h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] !font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#0A6ED1] focus:border-[#0A6ED1] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const FIORI_CONTROL_SELECT = `${FIORI_CONTROL_INPUT} cursor-pointer`;
const FIORI_BTN_BASE =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3.5 !text-[12.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A6ED1] dark:focus-visible:outline-[#4DB1FF] disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_EMPHASIZED = `${FIORI_BTN_BASE} border-[#0A6ED1] bg-[#0A6ED1] text-white hover:border-[#085CAF] hover:bg-[#085CAF] active:bg-[#074D93] dark:border-[#1B90FF] dark:bg-[#1B90FF] dark:text-white dark:hover:border-[#339CFF] dark:hover:bg-[#339CFF] dark:active:bg-[#0A6ED1]`;
const FIORI_BTN_GHOST = `${FIORI_BTN_BASE} border-transparent bg-transparent text-[#0A6ED1] hover:border-[#0A6ED1]/25 hover:bg-[#EBF5FE] active:bg-[#DDEEFD] dark:text-[#4DB1FF] dark:hover:border-[#1E3A5F] dark:hover:bg-[#152646] dark:active:bg-[#1A2F52]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_COMPACT_SECONDARY =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] !font-semibold !leading-none text-[#075985] whitespace-nowrap shrink-0 transition-colors cursor-pointer hover:border-[#087eaf] hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const FIORI_SEGMENT_GROUP =
  "inline-flex h-[34px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:divide-[#1e3a5f]";
const FIORI_SEGMENT_ITEM_BASE =
  "inline-flex items-center justify-center px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A6ED1] dark:focus-visible:ring-[#4DB1FF]";
const FIORI_SEGMENT_ITEM_ACTIVE =
  "bg-[#0A6ED1] text-white dark:bg-[#1B90FF] dark:text-white";
const FIORI_SEGMENT_ITEM_INACTIVE =
  "bg-white text-[#1D2D3E] hover:bg-[#EEF4FA] dark:bg-[#0C1930] dark:text-[#D1D9E2] dark:hover:bg-[#152646]";
const FIORI_TABLE_HEAD_ROW =
  "border-b border-[#d9e0e5] bg-[#f7f9fb] text-[11.5px] font-semibold text-[#354A5F] dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#93C5FD]";

function getLocalDateYmd(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysYmd(baseYmd: string, offsetDays: number): string {
  const [y, m, d] = baseYmd.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + offsetDays);
  return getLocalDateYmd(dt);
}

function getMonthStartYmd(baseYmd: string): string {
  return `${baseYmd.slice(0, 7)}-01`;
}

function normalizeDateYmd(record: MhTransferRecord): string {
  if (record.workingDate && /^\d{4}-\d{2}-\d{2}/.test(record.workingDate)) {
    return record.workingDate.slice(0, 10);
  }
  if (record.createdAt && /^\d{4}-\d{2}-\d{2}/.test(record.createdAt)) {
    return record.createdAt.slice(0, 10);
  }
  return "";
}

function getRecordWeightKg(record: MhTransferRecord): number {
  if (typeof record.totalWeightKg === "number" && !isNaN(record.totalWeightKg)) {
    return Math.max(0, record.totalWeightKg);
  }
  if (
    typeof record.fullBundles === "number" &&
    typeof record.weightPerBundleKg === "number"
  ) {
    return Math.max(
      0,
      record.fullBundles * record.weightPerBundleKg + (record.remainderWeightKg || 0)
    );
  }
  if (typeof record.weightTon === "number" && !isNaN(record.weightTon)) {
    return Math.max(0, Math.round(record.weightTon * 1000));
  }
  return 0;
}

function getRecordBundles(record: MhTransferRecord): number {
  if (typeof record.totalBundles === "number" && !isNaN(record.totalBundles)) {
    return Math.max(0, record.totalBundles);
  }
  if (typeof record.quantity === "number" && !isNaN(record.quantity)) {
    return Math.max(0, record.quantity);
  }
  return 0;
}

function getRecordDurationSeconds(record: MhTransferRecord): number | null {
  if (record.status === "Cancelled") return null;
  if (typeof record.durationSeconds === "number" && !isNaN(record.durationSeconds)) {
    return Math.max(0, Math.round(record.durationSeconds));
  }
  if (typeof record.startTimeMs === "number" && typeof record.endTimeMs === "number") {
    return Math.max(0, Math.round((record.endTimeMs - record.startTimeMs) / 1000));
  }
  if (typeof record.durationMinutes === "number" && !isNaN(record.durationMinutes)) {
    return Math.max(0, Math.round(record.durationMinutes * 60));
  }
  return null;
}

function isRecordOverdue(record: MhTransferRecord): boolean {
  if (record.status === "Cancelled") return false;
  if (typeof record.isSlaOverdue === "boolean") return record.isSlaOverdue;
  const secs = getRecordDurationSeconds(record);
  return secs !== null && secs > SLA_LIMIT_SECONDS;
}

function formatDurationMinutesText(avgSeconds: number | null): string {
  if (avgSeconds === null || !isFinite(avgSeconds) || avgSeconds <= 0) return "-";
  const mins = Math.floor(avgSeconds / 60);
  const secs = Math.round(avgSeconds % 60);
  if (mins === 0) return `${secs} วินาที`;
  if (secs === 0) return `${mins} นาที`;
  return `${mins} น. ${secs} วิ`;
}

function formatNumber(val: number, decimals = 0): string {
  return val.toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatThaiDateLabel(ymd: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || "-";
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

function extractRecordHour(record: MhTransferRecord): number | null {
  if (record.startTime && /^\d{1,2}:\d{2}/.test(record.startTime.trim())) {
    const h = Number(record.startTime.trim().split(":")[0]);
    if (!isNaN(h) && h >= 0 && h <= 23) return h;
  }
  if (typeof record.startTimeMs === "number" && record.startTimeMs > 0) {
    return new Date(record.startTimeMs).getHours();
  }
  if (record.createdAt) {
    const match = record.createdAt.match(/[\sT](\d{2}):\d{2}/);
    if (match) {
      const h = Number(match[1]);
      if (!isNaN(h) && h >= 0 && h <= 23) return h;
    }
  }
  return null;
}

interface ProductivityAverageRow {
  key: string;
  label: string;
  isTotal: boolean;
  trips: number;
  driverCount: number;
  operatingHours: number;
  weightTon: number;
  avgTonPerTrip: number | null;
  avgTonPerPerson: number | null;
  avgTonPerHour: number | null;
  avgTripsPerHour: number | null;
}

function computeProductivityAverageRow(
  key: string,
  label: string,
  records: MhTransferRecord[],
  isTotal: boolean
): ProductivityAverageRow {
  let weightKg = 0;
  const driverSet = new Set<string>();
  const activeHourKeys = new Set<string>();

  for (const r of records) {
    weightKg += getRecordWeightKg(r);
    const rawDrv = (r.driverName || "").trim();
    if (rawDrv && rawDrv !== "-") {
      driverSet.add(rawDrv.toLowerCase());
    }
    const hour = extractRecordHour(r);
    if (hour !== null) {
      const ymd = normalizeDateYmd(r) || "unknown";
      activeHourKeys.add(`${ymd}|${hour}`);
    }
  }

  const trips = records.length;
  const driverCount = driverSet.size;
  const operatingHours = activeHourKeys.size;
  const weightTon = weightKg / 1000;

  return {
    key,
    label,
    isTotal,
    trips,
    driverCount,
    operatingHours,
    weightTon,
    avgTonPerTrip: trips > 0 ? weightTon / trips : null,
    avgTonPerPerson: driverCount > 0 ? weightTon / driverCount : null,
    avgTonPerHour: operatingHours > 0 ? weightTon / operatingHours : null,
    avgTripsPerHour: operatingHours > 0 ? trips / operatingHours : null,
  };
}

export function TransportStatisticsView({
  vehicles,
  employees = [],
}: TransportStatisticsViewProps) {
  const todayYmd = useMemo(() => getLocalDateYmd(), []);

  const [transfers, setTransfers] = useState<MhTransferRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [headingActionsEl, setHeadingActionsEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHeadingActionsEl(document.getElementById("page-heading-actions"));
  }, []);

  // Filters (Date-first)
  const [datePreset, setDatePreset] = useState<DatePreset>("today");
  const [startDate, setStartDate] = useState<string>(todayYmd);
  const [endDate, setEndDate] = useState<string>(todayYmd);
  const [statusScope, setStatusScope] = useState<StatusScope>("active");
  const [transferScopeFilter, setTransferScopeFilter] = useState<TransferScopeFilter>("all");
  const [selectedTeam, setSelectedTeam] = useState<string>("all");
  const [selectedShift, setSelectedShift] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeTab, setActiveTab] = useState<StatsTab>("overview");
  const [tripsPage, setTripsPage] = useState<number>(1);

  const transferQueryOptions = useMemo(
    () =>
      datePreset === "all"
        ? undefined
        : {
            startDate: startDate || undefined,
            endDate: endDate || undefined,
          },
    [datePreset, startDate, endDate]
  );

  useEffect(() => {
    let cancelled = false;
    let resolved = false;

    const unsub = subscribeToMhTransfers(
      (records) => {
        if (cancelled) return;
        resolved = true;
        setTransfers(records);
        setIsLoading(false);
      },
      () => {
        if (cancelled) return;
        resolved = true;
        setIsLoading(false);
      },
      transferQueryOptions
    );

    if (!resolved) {
      setIsLoading(true);
    }

    const safetyTimer = window.setTimeout(() => {
      if (!cancelled && !resolved) {
        resolved = true;
        setIsLoading(false);
      }
    }, 6000);

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      unsub();
    };
  }, [transferQueryOptions]);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const latest = await fetchMhTransfersOnce({
        ...(transferQueryOptions || {}),
        forceRefresh: true,
      });
      setTransfers(latest);
    } finally {
      setIsRefreshing(false);
    }
  };

  const applyDatePreset = (preset: DatePreset) => {
    const nowYmd = getLocalDateYmd();
    setDatePreset(preset);
    if (preset === "today") {
      setStartDate(nowYmd);
      setEndDate(nowYmd);
    } else if (preset === "yesterday") {
      const yest = addDaysYmd(nowYmd, -1);
      setStartDate(yest);
      setEndDate(yest);
    } else if (preset === "last7") {
      setStartDate(addDaysYmd(nowYmd, -6));
      setEndDate(nowYmd);
    } else if (preset === "thisMonth") {
      setStartDate(getMonthStartYmd(nowYmd));
      setEndDate(nowYmd);
    } else if (preset === "all") {
      setStartDate("");
      setEndDate("");
    }
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    setDatePreset("custom");
    if (endDate && val && val > endDate) {
      setEndDate(val);
    }
  };

  const handleEndDateChange = (val: string) => {
    setEndDate(val);
    setDatePreset("custom");
    if (startDate && val && val < startDate) {
      setStartDate(val);
    }
  };

  // Lookup maps from vehicles and employees props
  const vehicleMetaMap = useMemo(() => {
    const map = new Map<string, Vehicle>();
    for (const v of vehicles) {
      if (v.vehicleId) map.set(v.vehicleId.trim().toUpperCase(), v);
      if (v.number) map.set(v.number.trim().toUpperCase(), v);
    }
    return map;
  }, [vehicles]);

  const employeeMetaMap = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) {
      if (emp.employeeName) {
        map.set(emp.employeeName.trim().toLowerCase(), emp);
      }
    }
    return map;
  }, [employees]);

  // Distinct team & shift options combining constants + live records
  const availableTeams = useMemo(() => {
    const set = new Set<string>(MH_TEAMS);
    transfers.forEach((r) => {
      if (r.team && r.team.trim()) set.add(r.team.trim());
    });
    return Array.from(set);
  }, [transfers]);

  const availableShifts = useMemo(() => {
    const set = new Set<string>(MH_SHIFTS);
    transfers.forEach((r) => {
      if (r.shift && r.shift.trim()) set.add(r.shift.trim());
    });
    return Array.from(set);
  }, [transfers]);

  // 1. Records matching Date + Team + Shift + Search (before statusScope filter so we can show status counts accurately)
  const dateFilteredTransfers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transfers.filter((r) => {
      const ymd = normalizeDateYmd(r);
      if (datePreset !== "all") {
        if (startDate && ymd && ymd < startDate) return false;
        if (endDate && ymd && ymd > endDate) return false;
        if ((startDate || endDate) && !ymd) return false;
      }
      if (transferScopeFilter === "FG" && isRmTransferRecord(r)) {
        return false;
      }
      if (transferScopeFilter === "RM" && !isRmTransferRecord(r)) {
        return false;
      }
      if (selectedTeam !== "all" && (r.team || "").trim() !== selectedTeam) {
        return false;
      }
      if (selectedShift !== "all" && (r.shift || "").trim() !== selectedShift) {
        return false;
      }
      if (q) {
        const haystack = [
          r.transferCode,
          r.sourceOrderNo,
          r.sourceMachineId,
          r.vehicleNumber,
          r.trailerNumber,
          r.driverName,
          r.itemName,
          r.transferType,
          r.originFacility,
          r.destinationFacility,
          r.team,
          r.shift,
          r.workArea,
          r.notes,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    transfers,
    datePreset,
    startDate,
    endDate,
    transferScopeFilter,
    selectedTeam,
    selectedShift,
    searchQuery,
  ]);

  // Status counts in the selected date/filter window
  const statusSummary = useMemo(() => {
    let completed = 0;
    let inTransit = 0;
    let pending = 0;
    let cancelled = 0;
    for (const r of dateFilteredTransfers) {
      if (r.status === "Completed") completed++;
      else if (r.status === "In Transit") inTransit++;
      else if (r.status === "Pending") pending++;
      else if (r.status === "Cancelled") cancelled++;
    }
    return {
      totalAll: dateFilteredTransfers.length,
      activeCount: completed + inTransit + pending,
      completed,
      inTransit,
      pending,
      cancelled,
    };
  }, [dateFilteredTransfers]);

  // 2. Final scoped records according to statusScope
  const scopedTransfers = useMemo(() => {
    if (statusScope === "completed") {
      return dateFilteredTransfers.filter((r) => r.status === "Completed");
    }
    if (statusScope === "active") {
      return dateFilteredTransfers.filter((r) => r.status !== "Cancelled");
    }
    return dateFilteredTransfers;
  }, [dateFilteredTransfers, statusScope]);

  // Reset Trips table pagination back to page 1 when filters change
  useEffect(() => {
    setTripsPage(1);
  }, [
    datePreset,
    startDate,
    endDate,
    statusScope,
    transferScopeFilter,
    selectedTeam,
    selectedShift,
    searchQuery,
  ]);

  const tripsTotalPages = Math.max(1, Math.ceil(scopedTransfers.length / TRIPS_PAGE_SIZE));
  const safeTripsPage = Math.min(Math.max(1, tripsPage), tripsTotalPages);
  const tripsStartIdx = (safeTripsPage - 1) * TRIPS_PAGE_SIZE;
  const paginatedScopedTransfers = useMemo(
    () => scopedTransfers.slice(tripsStartIdx, tripsStartIdx + TRIPS_PAGE_SIZE),
    [scopedTransfers, tripsStartIdx]
  );
  const tripsRangeStart = scopedTransfers.length === 0 ? 0 : tripsStartIdx + 1;
  const tripsRangeEnd = Math.min(tripsStartIdx + TRIPS_PAGE_SIZE, scopedTransfers.length);

  const visibleTripsPageNumbers = useMemo(() => {
    const pages: (number | "ellipsis")[] = [];
    if (tripsTotalPages <= 7) {
      for (let i = 1; i <= tripsTotalPages; i++) pages.push(i);
      return pages;
    }
    pages.push(1);
    const start = Math.max(2, safeTripsPage - 1);
    const end = Math.min(tripsTotalPages - 1, safeTripsPage + 1);
    if (start > 2) pages.push("ellipsis");
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < tripsTotalPages - 1) pages.push("ellipsis");
    pages.push(tripsTotalPages);
    return pages;
  }, [tripsTotalPages, safeTripsPage]);

  // 3. Aggregated Statistics
  const stats = useMemo(() => {
    const vehicleMap = new Map<
      string,
      {
        vehicleNumber: string;
        isAssigned: boolean;
        vehicleType: string;
        registrationNumber: string;
        drivers: Set<string>;
        products: Set<string>;
        trips: number;
        completedTrips: number;
        inTransitTrips: number;
        bundles: number;
        weightKg: number;
        durationSumSec: number;
        durationCount: number;
        overdueCount: number;
      }
    >();

    const driverMap = new Map<
      string,
      {
        driverName: string;
        isAssigned: boolean;
        employeeId: string;
        vehicles: Set<string>;
        teams: Set<string>;
        shifts: Set<string>;
        trips: number;
        completedTrips: number;
        inTransitTrips: number;
        bundles: number;
        weightKg: number;
        durationSumSec: number;
        durationCount: number;
        overdueCount: number;
      }
    >();

    const productMap = new Map<
      string,
      {
        itemName: string;
        transferTypes: Set<string>;
        vehicles: Set<string>;
        drivers: Set<string>;
        trips: number;
        bundles: number;
        weightKg: number;
      }
    >();

    const transferTypeMap = new Map<
      string,
      {
        transferType: string;
        trips: number;
        bundles: number;
        weightKg: number;
      }
    >();

    const routeMap = new Map<
      string,
      {
        origin: string;
        destination: string;
        trips: number;
        bundles: number;
        weightKg: number;
        durationSumSec: number;
        durationCount: number;
      }
    >();

    const teamShiftMap = new Map<
      string,
      {
        team: string;
        shift: string;
        vehicles: Set<string>;
        drivers: Set<string>;
        trips: number;
        bundles: number;
        weightKg: number;
        overdueCount: number;
      }
    >();

    const dailyMap = new Map<
      string,
      {
        dateYmd: string;
        vehicles: Set<string>;
        drivers: Set<string>;
        trips: number;
        bundles: number;
        weightKg: number;
        completedWithSla: number;
        overdueCount: number;
      }
    >();

    let totalBundles = 0;
    let totalWeightKg = 0;
    let totalDurationSec = 0;
    let durationMeasurableCount = 0;
    let overdueCount = 0;
    let slaEvaluatedCount = 0;

    for (const r of scopedTransfers) {
      const weightKg = getRecordWeightKg(r);
      const bundles = getRecordBundles(r);
      const durSec = getRecordDurationSeconds(r);
      const overdue = isRecordOverdue(r);

      totalBundles += bundles;
      totalWeightKg += weightKg;

      if (r.status === "Completed" && durSec !== null) {
        totalDurationSec += durSec;
        durationMeasurableCount++;
      }
      if (r.status === "Completed") {
        slaEvaluatedCount++;
        if (overdue) overdueCount++;
      } else if (r.status === "In Transit" && overdue) {
        overdueCount++;
      }

      // Vehicle key
      const rawVeh = (r.vehicleNumber || "").trim();
      const isVehAssigned = rawVeh !== "" && rawVeh !== "-";
      const vehKey = isVehAssigned ? rawVeh : "ไม่ระบุรหัสรถ (-)";
      const rawDrv = (r.driverName || "").trim();
      const isDrvAssigned = rawDrv !== "" && rawDrv !== "-";
      const drvKey = isDrvAssigned ? rawDrv : "ไม่ระบุพนักงาน (-)";
      const itemKey = (r.itemName || "").trim() || "ไม่ระบุสินค้า";
      const typeKey = (r.transferType || "").trim() || "ไม่ระบุประเภท";
      const originKey = (r.originFacility || "").trim() || "-";
      const destKey = (r.destinationFacility || "").trim() || "-";
      const routeKey = `${originKey}|||${destKey}`;
      const teamKey = (r.team || "").trim() || "ไม่ระบุทีม";
      const shiftKey = (r.shift || "").trim() || "ไม่ระบุกะ";
      const tsKey = `${teamKey}|||${shiftKey}`;
      const dateYmd = normalizeDateYmd(r) || "ไม่ระบุวันที่";

      // 1. Vehicle aggregate
      let vEntry = vehicleMap.get(vehKey);
      if (!vEntry) {
        const meta = isVehAssigned ? vehicleMetaMap.get(vehKey.toUpperCase()) : undefined;
        vEntry = {
          vehicleNumber: vehKey,
          isAssigned: isVehAssigned,
          vehicleType: meta?.vehicleType || meta?.type || "-",
          registrationNumber: meta?.registrationNumber || "-",
          drivers: new Set<string>(),
          products: new Set<string>(),
          trips: 0,
          completedTrips: 0,
          inTransitTrips: 0,
          bundles: 0,
          weightKg: 0,
          durationSumSec: 0,
          durationCount: 0,
          overdueCount: 0,
        };
        vehicleMap.set(vehKey, vEntry);
      }
      vEntry.trips++;
      if (r.status === "Completed") vEntry.completedTrips++;
      if (r.status === "In Transit") vEntry.inTransitTrips++;
      vEntry.bundles += bundles;
      vEntry.weightKg += weightKg;
      if (isDrvAssigned) vEntry.drivers.add(drvKey);
      vEntry.products.add(itemKey);
      if (r.status === "Completed" && durSec !== null) {
        vEntry.durationSumSec += durSec;
        vEntry.durationCount++;
      }
      if (overdue) vEntry.overdueCount++;

      // 2. Driver aggregate
      let dEntry = driverMap.get(drvKey);
      if (!dEntry) {
        const empMeta = isDrvAssigned ? employeeMetaMap.get(drvKey.toLowerCase()) : undefined;
        dEntry = {
          driverName: drvKey,
          isAssigned: isDrvAssigned,
          employeeId: empMeta?.employeeId || "",
          vehicles: new Set<string>(),
          teams: new Set<string>(),
          shifts: new Set<string>(),
          trips: 0,
          completedTrips: 0,
          inTransitTrips: 0,
          bundles: 0,
          weightKg: 0,
          durationSumSec: 0,
          durationCount: 0,
          overdueCount: 0,
        };
        driverMap.set(drvKey, dEntry);
      }
      dEntry.trips++;
      if (r.status === "Completed") dEntry.completedTrips++;
      if (r.status === "In Transit") dEntry.inTransitTrips++;
      dEntry.bundles += bundles;
      dEntry.weightKg += weightKg;
      if (isVehAssigned) dEntry.vehicles.add(vehKey);
      if (r.team && r.team.trim()) dEntry.teams.add(r.team.trim());
      if (r.shift && r.shift.trim()) dEntry.shifts.add(r.shift.trim());
      if (r.status === "Completed" && durSec !== null) {
        dEntry.durationSumSec += durSec;
        dEntry.durationCount++;
      }
      if (overdue) dEntry.overdueCount++;

      // 3. Product aggregate
      let pEntry = productMap.get(itemKey);
      if (!pEntry) {
        pEntry = {
          itemName: itemKey,
          transferTypes: new Set<string>(),
          vehicles: new Set<string>(),
          drivers: new Set<string>(),
          trips: 0,
          bundles: 0,
          weightKg: 0,
        };
        productMap.set(itemKey, pEntry);
      }
      pEntry.trips++;
      pEntry.bundles += bundles;
      pEntry.weightKg += weightKg;
      pEntry.transferTypes.add(typeKey);
      if (isVehAssigned) pEntry.vehicles.add(vehKey);
      if (isDrvAssigned) pEntry.drivers.add(drvKey);

      // 4. TransferType aggregate
      let ttEntry = transferTypeMap.get(typeKey);
      if (!ttEntry) {
        ttEntry = {
          transferType: typeKey,
          trips: 0,
          bundles: 0,
          weightKg: 0,
        };
        transferTypeMap.set(typeKey, ttEntry);
      }
      ttEntry.trips++;
      ttEntry.bundles += bundles;
      ttEntry.weightKg += weightKg;

      // 5. Route aggregate
      let rtEntry = routeMap.get(routeKey);
      if (!rtEntry) {
        rtEntry = {
          origin: originKey,
          destination: destKey,
          trips: 0,
          bundles: 0,
          weightKg: 0,
          durationSumSec: 0,
          durationCount: 0,
        };
        routeMap.set(routeKey, rtEntry);
      }
      rtEntry.trips++;
      rtEntry.bundles += bundles;
      rtEntry.weightKg += weightKg;
      if (r.status === "Completed" && durSec !== null) {
        rtEntry.durationSumSec += durSec;
        rtEntry.durationCount++;
      }

      // 6. Team/Shift aggregate
      let tsEntry = teamShiftMap.get(tsKey);
      if (!tsEntry) {
        tsEntry = {
          team: teamKey,
          shift: shiftKey,
          vehicles: new Set<string>(),
          drivers: new Set<string>(),
          trips: 0,
          bundles: 0,
          weightKg: 0,
          overdueCount: 0,
        };
        teamShiftMap.set(tsKey, tsEntry);
      }
      tsEntry.trips++;
      tsEntry.bundles += bundles;
      tsEntry.weightKg += weightKg;
      if (isVehAssigned) tsEntry.vehicles.add(vehKey);
      if (isDrvAssigned) tsEntry.drivers.add(drvKey);
      if (overdue) tsEntry.overdueCount++;

      // 7. Daily aggregate
      let dyEntry = dailyMap.get(dateYmd);
      if (!dyEntry) {
        dyEntry = {
          dateYmd,
          vehicles: new Set<string>(),
          drivers: new Set<string>(),
          trips: 0,
          bundles: 0,
          weightKg: 0,
          completedWithSla: 0,
          overdueCount: 0,
        };
        dailyMap.set(dateYmd, dyEntry);
      }
      dyEntry.trips++;
      dyEntry.bundles += bundles;
      dyEntry.weightKg += weightKg;
      if (isVehAssigned) dyEntry.vehicles.add(vehKey);
      if (isDrvAssigned) dyEntry.drivers.add(drvKey);
      if (r.status === "Completed") dyEntry.completedWithSla++;
      if (overdue) dyEntry.overdueCount++;
    }

    const vehicleRows = Array.from(vehicleMap.values()).sort((a, b) => {
      if (a.isAssigned !== b.isAssigned) return a.isAssigned ? -1 : 1;
      if (b.weightKg !== a.weightKg) return b.weightKg - a.weightKg;
      return b.trips - a.trips;
    });

    const driverRows = Array.from(driverMap.values()).sort((a, b) => {
      if (a.isAssigned !== b.isAssigned) return a.isAssigned ? -1 : 1;
      if (b.trips !== a.trips) return b.trips - a.trips;
      return b.weightKg - a.weightKg;
    });

    const productRows = Array.from(productMap.values()).sort((a, b) => {
      if (b.weightKg !== a.weightKg) return b.weightKg - a.weightKg;
      return b.trips - a.trips;
    });

    const transferTypeRows = Array.from(transferTypeMap.values()).sort(
      (a, b) => b.trips - a.trips
    );

    const routeRows = Array.from(routeMap.values()).sort((a, b) => {
      if (b.trips !== a.trips) return b.trips - a.trips;
      return b.weightKg - a.weightKg;
    });

    const teamShiftRows = Array.from(teamShiftMap.values()).sort((a, b) => {
      if (b.trips !== a.trips) return b.trips - a.trips;
      return b.weightKg - a.weightKg;
    });

    const dailyRows = Array.from(dailyMap.values()).sort((a, b) =>
      b.dateYmd.localeCompare(a.dateYmd)
    );

    const activeVehicleCount = vehicleRows.filter((v) => v.isAssigned).length;
    const activeDriverCount = driverRows.filter((d) => d.isAssigned).length;
    const avgDurationSec =
      durationMeasurableCount > 0 ? totalDurationSec / durationMeasurableCount : null;
    const slaOnTimeRate =
      slaEvaluatedCount > 0
        ? Math.max(
            0,
            Math.round(((slaEvaluatedCount - overdueCount) / slaEvaluatedCount) * 1000) / 10
          )
        : null;

    return {
      totalTrips: scopedTransfers.length,
      activeVehicleCount,
      activeDriverCount,
      totalBundles,
      totalWeightKg,
      totalWeightTon: totalWeightKg / 1000,
      avgDurationSec,
      overdueCount,
      slaEvaluatedCount,
      slaOnTimeRate,
      vehicleRows,
      driverRows,
      productRows,
      transferTypeRows,
      routeRows,
      teamShiftRows,
      dailyRows,
    };
  }, [scopedTransfers, vehicleMetaMap, employeeMetaMap]);

  const activeVehicleNamesList = useMemo(
    () => stats.vehicleRows.filter((v) => v.isAssigned).map((v) => v.vehicleNumber),
    [stats.vehicleRows]
  );

  const activeDriverNamesList = useMemo(
    () => stats.driverRows.filter((d) => d.isAssigned).map((d) => d.driverName),
    [stats.driverRows]
  );

  const teamShiftColumns = useMemo(() => {
    const grouped = new Map<string, typeof stats.teamShiftRows>();
    for (const row of stats.teamShiftRows) {
      const list = grouped.get(row.shift) || [];
      list.push(row);
      grouped.set(row.shift, list);
    }

    const orderedShiftKeys: string[] = [];
    if (selectedShift === "all") {
      for (const sh of MH_SHIFTS) {
        orderedShiftKeys.push(sh);
      }
      for (const sh of grouped.keys()) {
        if (!orderedShiftKeys.includes(sh)) orderedShiftKeys.push(sh);
      }
    } else {
      orderedShiftKeys.push(selectedShift);
      for (const sh of grouped.keys()) {
        if (!orderedShiftKeys.includes(sh)) orderedShiftKeys.push(sh);
      }
    }

    return orderedShiftKeys.map((shiftName) => {
      const rows = [...(grouped.get(shiftName) || [])].sort((a, b) => {
        if (b.trips !== a.trips) return b.trips - a.trips;
        return b.weightKg - a.weightKg;
      });
      const totalTrips = rows.reduce((sum, r) => sum + r.trips, 0);
      const totalWeightKg = rows.reduce((sum, r) => sum + r.weightKg, 0);
      return {
        shiftName,
        rows,
        totalTrips,
        totalWeightTon: totalWeightKg / 1000,
      };
    });
  }, [stats.teamShiftRows, selectedShift]);

  const productivityAverageRows = useMemo<ProductivityAverageRow[]>(() => {
    const scopeLabel =
      transferScopeFilter === "FG"
        ? "รวมทั้งหมด (ย้ายงาน FG)"
        : transferScopeFilter === "RM"
        ? "รวมทั้งหมด (ย้ายงาน RM)"
        : "รวมทั้งหมด";
    const totalRow = computeProductivityAverageRow("total", scopeLabel, scopedTransfers, true);
    if (transferScopeFilter !== "all" || scopedTransfers.length === 0) {
      return [totalRow];
    }
    const fgRecords = scopedTransfers.filter((r) => !isRmTransferRecord(r));
    const rmRecords = scopedTransfers.filter((r) => isRmTransferRecord(r));
    if (fgRecords.length > 0 && rmRecords.length > 0) {
      return [
        totalRow,
        computeProductivityAverageRow("fg", "ย้ายงาน FG", fgRecords, false),
        computeProductivityAverageRow("rm", "ย้ายงาน RM", rmRecords, false),
      ];
    }
    return [totalRow];
  }, [scopedTransfers, transferScopeFilter]);

  const hasActiveFilterOverrides =
    Boolean(searchQuery.trim()) ||
    transferScopeFilter !== "all" ||
    statusScope !== "active" ||
    selectedTeam !== "all" ||
    selectedShift !== "all";

  const handleResetFilters = () => {
    setSearchQuery("");
    setTransferScopeFilter("all");
    setStatusScope("active");
    setSelectedTeam("all");
    setSelectedShift("all");
    applyDatePreset("thisMonth");
  };

  const activeDateRangeLabel =
    datePreset === "all"
      ? "ทุกช่วงเวลา"
      : startDate && endDate
      ? startDate === endDate
        ? formatThaiDateLabel(startDate)
        : `${formatThaiDateLabel(startDate)} – ${formatThaiDateLabel(endDate)}`
      : startDate
      ? `ตั้งแต่ ${formatThaiDateLabel(startDate)}`
      : endDate
      ? `ถึง ${formatThaiDateLabel(endDate)}`
      : "ทุกช่วงเวลา";

  const refreshButtonNode = (
    <button
      type="button"
      onClick={handleManualRefresh}
      disabled={isRefreshing}
      className={FIORI_BTN_EMPHASIZED}
    >
      <RefreshCw size={14} className={isRefreshing ? "animate-spin shrink-0" : "shrink-0"} />
      <span>ดึงข้อมูลล่าสุด</span>
    </button>
  );

  return (
    <div className="ts-fiori-page space-y-3">
      {headingActionsEl ? createPortal(refreshButtonNode, headingActionsEl) : null}

      {/* ===================================================================== */}
      {/* 1. SAP FIORI FILTER BAR PANEL                                         */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        {/* Panel Title & Search Row */}
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[#0A6ED1] text-white dark:bg-[#1B90FF]">
              <BarChart3 size={15} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                สถิติการย้ายงาน (Transport Statistics)
              </h2>
              <p className="text-[11.5px] text-[#5B738B] tabular-nums dark:text-[#8D99A6]">
                ช่วงข้อมูล: {activeDateRangeLabel} · {formatNumber(scopedTransfers.length)} รายการ
              </p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#788FA6] dark:text-[#707F8F]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหารถ, คนขับ, สินค้า, เส้นทาง..."
                className={`${FIORI_CONTROL_INPUT} pl-8`}
              />
            </div>
            {hasActiveFilterOverrides && (
              <button
                type="button"
                onClick={handleResetFilters}
                className={FIORI_BTN_GHOST}
              >
                <RotateCcw size={13} className="shrink-0" />
                <span>ล้างตัวกรอง</span>
              </button>
            )}
            {!headingActionsEl && refreshButtonNode}
          </div>
        </div>

        {/* Organized 2-Row Filter Grid */}
        <div className="space-y-3 p-3.5">
          {/* Row 1: Date Presets + Custom Range + FG/RM Scope */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="max-w-full">
                <span className={FIORI_LABEL}>ช่วงเวลา</span>
                <div className="max-w-full overflow-x-auto">
                  <div className={FIORI_SEGMENT_GROUP} role="group" aria-label="ช่วงเวลา">
                    {[
                      { id: "today" as DatePreset, label: "วันนี้" },
                      { id: "yesterday" as DatePreset, label: "เมื่อวาน" },
                      { id: "last7" as DatePreset, label: "7 วันล่าสุด" },
                      { id: "thisMonth" as DatePreset, label: "เดือนนี้" },
                      { id: "all" as DatePreset, label: "ทั้งหมด" },
                    ].map((preset) => {
                      const isActive = datePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => applyDatePreset(preset.id)}
                          className={`${FIORI_SEGMENT_ITEM_BASE} ${
                            isActive ? FIORI_SEGMENT_ITEM_ACTIVE : FIORI_SEGMENT_ITEM_INACTIVE
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <span className={FIORI_LABEL}>กำหนดวันที่เอง</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    aria-label="ตั้งแต่วันที่"
                    title="ตั้งแต่วันที่"
                    className={`${FIORI_CONTROL_INPUT} w-[140px] font-mono dark:[color-scheme:dark]`}
                  />
                  <span className="text-xs font-semibold text-[#788FA6] dark:text-[#707F8F]">–</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    aria-label="ถึงวันที่"
                    title="ถึงวันที่"
                    className={`${FIORI_CONTROL_INPUT} w-[140px] font-mono dark:[color-scheme:dark]`}
                  />
                </div>
              </div>
            </div>

            <div className="max-w-full">
              <span className={FIORI_LABEL}>ขอบเขตงาน</span>
              <div className="max-w-full overflow-x-auto">
                <div className={FIORI_SEGMENT_GROUP} role="group" aria-label="ขอบเขตงาน">
                  {(
                    [
                      { id: "all" as TransferScopeFilter, label: "งานทั้งหมด" },
                      { id: "FG" as TransferScopeFilter, label: "ย้ายงาน FG" },
                      { id: "RM" as TransferScopeFilter, label: "ย้ายงาน RM" },
                    ] as const
                  ).map((opt) => {
                    const isActive = transferScopeFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setTransferScopeFilter(opt.id)}
                        className={`${FIORI_SEGMENT_ITEM_BASE} ${
                          isActive ? FIORI_SEGMENT_ITEM_ACTIVE : FIORI_SEGMENT_ITEM_INACTIVE
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: Structured 3-Column Dropdown Filters */}
          <div className="grid grid-cols-1 gap-2.5 border-t border-[#e5ebf0] pt-3 sm:grid-cols-3 dark:border-[#1E3A5F]">
            <div className="min-w-0">
              <label htmlFor="ts-status-scope" className={FIORI_LABEL}>
                สถานะงาน
              </label>
              <select
                id="ts-status-scope"
                value={statusScope}
                onChange={(e) => setStatusScope(e.target.value as StatusScope)}
                className={FIORI_CONTROL_SELECT}
              >
                <option value="active">
                  งานปฏิบัติการจริง (ไม่รวมยกเลิก) · {statusSummary.activeCount} เที่ยว
                </option>
                <option value="completed">
                  เฉพาะงานส่งเสร็จแล้ว (Completed) · {statusSummary.completed} เที่ยว
                </option>
                <option value="all">
                  ทั้งหมด (รวมยกเลิก) · {statusSummary.totalAll} เที่ยว
                </option>
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="ts-team-filter" className={FIORI_LABEL}>
                ทีมปฏิบัติงาน
              </label>
              <select
                id="ts-team-filter"
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                className={FIORI_CONTROL_SELECT}
              >
                <option value="all">ทุกทีม</option>
                {availableTeams.map((tm) => (
                  <option key={tm} value={tm}>
                    {tm}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="ts-shift-filter" className={FIORI_LABEL}>
                กะทำงาน
              </label>
              <select
                id="ts-shift-filter"
                value={selectedShift}
                onChange={(e) => setSelectedShift(e.target.value)}
                className={FIORI_CONTROL_SELECT}
              >
                <option value="all">ทุกกะทำงาน</option>
                {availableShifts.map((sh) => (
                  <option key={sh} value={sh}>
                    {sh}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. SAP FIORI COMPACT 5-COLUMN KPI STRIP (Matched with TransportOperations) */}
      {/* ===================================================================== */}
      <section aria-label="ตัวชี้วัดสรุปสถิติการย้ายงาน" className={FIORI_PANEL}>
        <div className="grid grid-cols-2 divide-y divide-[#e5ebf0] sm:divide-x sm:divide-y-0 lg:grid-cols-5 dark:divide-[#1e3a5f]">
          {/* KPI 1: Vehicles */}
          <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#A3B1BF]">
              รถโฟล์คลิฟท์ที่ย้ายงาน
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-[18px] font-bold leading-tight text-[#1D2D3E] dark:text-[#F5F6F7]">
                {formatNumber(stats.activeVehicleCount)}
              </span>
              <span className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#8D99A6]">
                คัน
              </span>
            </div>
            <p
              className="mt-1 truncate text-[11px] text-[#5B738B] dark:text-[#8D99A6]"
              title={activeVehicleNamesList.join(", ")}
            >
              {activeVehicleNamesList.length > 0
                ? activeVehicleNamesList.slice(0, 3).join(", ") +
                  (activeVehicleNamesList.length > 3 ? ` (+${activeVehicleNamesList.length - 3})` : "")
                : "ยังไม่มีรถปฏิบัติงาน"}
            </p>
          </div>

          {/* KPI 2: Drivers */}
          <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#A3B1BF]">
              พนักงานขับรถ
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-[18px] font-bold leading-tight text-[#1D2D3E] dark:text-[#F5F6F7]">
                {formatNumber(stats.activeDriverCount)}
              </span>
              <span className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#8D99A6]">
                คน
              </span>
            </div>
            <p
              className="mt-1 truncate text-[11px] text-[#5B738B] tabular-nums dark:text-[#8D99A6]"
              title={activeDriverNamesList.join(", ")}
            >
              {activeDriverNamesList.length > 0
                ? `เฉลี่ย ${formatNumber(
                    stats.totalTrips / Math.max(1, stats.activeDriverCount),
                    1
                  )} เที่ยว/คน · ${activeDriverNamesList[0]}`
                : "ยังไม่มีผู้ขับปฏิบัติงาน"}
            </p>
          </div>

          {/* KPI 3: Trips & Bundles */}
          <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#A3B1BF]">
              เที่ยวงาน &amp; จำนวนมัด
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
              <span className="text-[18px] font-bold leading-tight text-[#0A6ED1] dark:text-[#4DB1FF]">
                {formatNumber(stats.totalTrips)}
              </span>
              <span className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#8D99A6]">
                เที่ยว · {formatNumber(stats.totalBundles)} มัด
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-[#5B738B] tabular-nums dark:text-[#8D99A6]">
              เสร็จสิ้น {statusSummary.completed} · กำลังส่ง {statusSummary.inTransit} · ยกเลิก {statusSummary.cancelled}
            </p>
          </div>

          {/* KPI 4: Total Weight */}
          <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#A3B1BF]">
              น้ำหนักขนย้ายรวม
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-[18px] font-bold leading-tight text-[#107E3E] dark:text-[#5DC122]">
                {formatNumber(stats.totalWeightTon, 2)}
              </span>
              <span className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#8D99A6]">
                ตัน
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-[#5B738B] tabular-nums dark:text-[#8D99A6]">
              {formatNumber(stats.totalWeightKg)} กก. · เฉลี่ย{" "}
              {stats.totalTrips > 0 ? formatNumber(Math.round(stats.totalWeightKg / stats.totalTrips)) : 0} กก./เที่ยว
            </p>
          </div>

          {/* KPI 5: SLA & Cycle Time */}
          <div className="col-span-2 px-3.5 py-2.5 sm:px-4 sm:py-3 lg:col-span-1">
            <div className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#A3B1BF]">
              ตรงเวลา SLA ≤ 20 นาที
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
              <span
                className={`text-[18px] font-bold leading-tight ${
                  stats.slaOnTimeRate === null
                    ? "text-[#1D2D3E] dark:text-[#F5F6F7]"
                    : stats.slaOnTimeRate >= 90
                    ? "text-[#107E3E] dark:text-[#5DC122]"
                    : stats.slaOnTimeRate >= 75
                    ? "text-[#C35500] dark:text-[#F5B04D]"
                    : "text-[#BB0000] dark:text-[#FF6E6E]"
                }`}
              >
                {stats.slaOnTimeRate !== null ? `${formatNumber(stats.slaOnTimeRate, 1)}%` : "-"}
              </span>
              <span className="text-[11.5px] font-medium text-[#5B738B] dark:text-[#8D99A6]">
                (เกิน {stats.overdueCount} เที่ยว)
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-[#5B738B] tabular-nums dark:text-[#8D99A6]">
              เวลาเฉลี่ย/เที่ยว:{" "}
              <span className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                {formatDurationMinutesText(stats.avgDurationSec)}
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2B. PRODUCTIVITY AVERAGES SUMMARY TABLE (Below Status/KPI Card)       */}
      {/* ===================================================================== */}
      <section aria-label="ตารางค่าเฉลี่ยประสิทธิภาพการย้ายงาน" className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
              ตารางค่าเฉลี่ยประสิทธิภาพการย้ายงาน
            </h3>
            <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
              สรุปค่าเฉลี่ยน้ำหนัก (ตัน/รอบ, ตัน/คน, ตัน/ชั่วโมง) และเฉลี่ยรอบ/ชั่วโมง จากชั่วโมงปฏิบัติงานจริงตามตัวกรองปัจจุบัน
            </p>
          </div>
          <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#A3B1BF]">
            {activeDateRangeLabel}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="ts-stats-table w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className={FIORI_TABLE_HEAD_ROW}>
                <th className="ts-left font-semibold whitespace-nowrap">กลุ่มงาน</th>
                <th className="ts-right font-semibold whitespace-nowrap">รอบทั้งหมด</th>
                <th className="ts-right font-semibold whitespace-nowrap">คนขับ (คน)</th>
                <th className="ts-right font-semibold whitespace-nowrap">ชม.ปฏิบัติงาน</th>
                <th className="ts-right font-semibold whitespace-nowrap">น้ำหนักรวม (ตัน)</th>
                <th className="ts-right font-semibold whitespace-nowrap text-[#0A6ED1] dark:text-[#4DB1FF]">
                  เฉลี่ยน้ำหนัก (ตัน/รอบ)
                </th>
                <th className="ts-right font-semibold whitespace-nowrap text-[#0A6ED1] dark:text-[#4DB1FF]">
                  เฉลี่ยน้ำหนัก (ตัน/คน)
                </th>
                <th className="ts-right font-semibold whitespace-nowrap text-[#107E3E] dark:text-[#5DC122]">
                  เฉลี่ยน้ำหนัก (ตัน/ชั่วโมง)
                </th>
                <th className="ts-right font-semibold whitespace-nowrap text-[#C35500] dark:text-[#F5B04D]">
                  เฉลี่ยรอบ (รอบ/ชั่วโมง)
                </th>
              </tr>
            </thead>
            <tbody>
              {productivityAverageRows.map((row) => (
                <tr
                  key={row.key}
                  className={
                    row.isTotal
                      ? "bg-[#F4F8FC] font-semibold transition-colors dark:bg-[#132645]/80"
                      : "transition-colors"
                  }
                >
                  <td className="ts-left whitespace-nowrap text-[#1D2D3E] dark:text-[#F5F6F7]">
                    <span className={row.isTotal ? "font-bold" : "font-semibold"}>{row.label}</span>
                  </td>
                  <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                    {formatNumber(row.trips)}
                  </td>
                  <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                    {formatNumber(row.driverCount)}
                  </td>
                  <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                    {formatNumber(row.operatingHours)} ชม.
                  </td>
                  <td className="ts-right font-mono tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                    {formatNumber(row.weightTon, 2)}
                  </td>
                  <td className="ts-right font-mono font-bold tabular-nums text-[#0A6ED1] whitespace-nowrap dark:text-[#4DB1FF]">
                    {row.avgTonPerTrip !== null ? formatNumber(row.avgTonPerTrip, 2) : "-"}
                  </td>
                  <td className="ts-right font-mono font-bold tabular-nums text-[#0A6ED1] whitespace-nowrap dark:text-[#4DB1FF]">
                    {row.avgTonPerPerson !== null ? formatNumber(row.avgTonPerPerson, 2) : "-"}
                  </td>
                  <td className="ts-right font-mono font-bold tabular-nums text-[#107E3E] whitespace-nowrap dark:text-[#5DC122]">
                    {row.avgTonPerHour !== null ? formatNumber(row.avgTonPerHour, 2) : "-"}
                  </td>
                  <td className="ts-right font-mono font-bold tabular-nums text-[#C35500] whitespace-nowrap dark:text-[#F5B04D]">
                    {row.avgTripsPerHour !== null ? formatNumber(row.avgTripsPerHour, 2) : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. SAP FIORI ICON TAB BAR (VIEW SWITCHER)                             */}
      {/* ===================================================================== */}
      <div className={`${FIORI_PANEL} flex flex-wrap items-center justify-between gap-2 px-3`}>
        <div className="flex items-center gap-0.5 overflow-x-auto" role="tablist">
          {[
            { id: "overview" as StatsTab, label: "ภาพรวมทั้งหมด" },
            { id: "vehicles" as StatsTab, label: `รายรถโฟล์คลิฟท์ (${stats.vehicleRows.length})` },
            { id: "drivers" as StatsTab, label: `รายพนักงานขับรถ (${stats.driverRows.length})` },
            { id: "products" as StatsTab, label: `สินค้า & เส้นทาง (${stats.productRows.length})` },
            { id: "trips" as StatsTab, label: `รายการงานละเอียด (${scopedTransfers.length})` },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex h-[38px] items-center px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? "text-[#0A6ED1] dark:text-[#4DB1FF]"
                    : "text-[#5B738B] hover:bg-[#F4F6F8] hover:text-[#1D2D3E] dark:text-[#8D99A6] dark:hover:bg-[#152646] dark:hover:text-[#F5F6F7]"
                }`}
              >
                <span>{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2.5 bottom-0 h-[2.5px] rounded-t-[2px] bg-[#0A6ED1] dark:bg-[#1B90FF]"
                  />
                )}
              </button>
            );
          })}
        </div>

        <span className="py-1.5 pr-1 text-[11.5px] font-mono tabular-nums text-[#5B738B] whitespace-nowrap dark:text-[#8D99A6]">
          แสดงผลจาก {formatNumber(scopedTransfers.length)} รายการ
          {statusScope === "active" && statusSummary.cancelled > 0
            ? ` (ไม่รวมยกเลิก ${statusSummary.cancelled})`
            : ""}
        </span>
      </div>

      {/* ===================================================================== */}
      {/* 4. CONTENT BODY                                                       */}
      {/* ===================================================================== */}
      {isLoading ? (
        <div className={`${FIORI_PANEL} p-10 text-center text-[12.5px] text-[#5B738B] dark:text-[#8D99A6]`}>
          กำลังโหลดข้อมูลสถิติการขนย้าย...
        </div>
      ) : scopedTransfers.length === 0 ? (
        <div className={`${FIORI_PANEL} p-10 text-center`}>
          <p className="text-[13.5px] font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
            ไม่พบข้อมูลการย้ายงานในช่วงวันที่และเงื่อนไขที่เลือก
          </p>
          <p className="mt-1 text-[12px] text-[#5B738B] dark:text-[#8D99A6]">
            ลองเปลี่ยนช่วงเวลาเป็น &quot;7 วันล่าสุด&quot;, &quot;เดือนนี้&quot; หรือ &quot;ทั้งหมด&quot; เพื่อดูสถิติย้อนหลัง
          </p>
          <div className="mt-3.5 flex justify-center">
            <button type="button" onClick={handleResetFilters} className={FIORI_BTN_SECONDARY}>
              <RotateCcw size={13} />
              <span>รีเซ็ตตัวกรองทั้งหมด</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {activeTab !== "trips" && (
            <TransportStatisticsCharts
              mode={activeTab}
              transfers={scopedTransfers}
              vehicleRows={stats.vehicleRows}
              driverRows={stats.driverRows}
              productRows={stats.productRows}
              transferTypeRows={stats.transferTypeRows}
              routeRows={stats.routeRows}
              dailyRows={stats.dailyRows}
              totalWeightKg={stats.totalWeightKg}
              totalTrips={stats.totalTrips}
              totalBundles={stats.totalBundles}
              slaEvaluatedCount={stats.slaEvaluatedCount}
              overdueCount={stats.overdueCount}
              statusSummary={statusSummary}
              getRecordWeightKg={getRecordWeightKg}
              getRecordBundles={getRecordBundles}
            />
          )}

          {/* SECTION 1: Vehicles Breakdown */}
          {(activeTab === "overview" || activeTab === "vehicles") && (
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div>
                  <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                    1. สถิติแยกตามรถโฟล์คลิฟท์ ({stats.activeVehicleCount} คันที่ระบุรหัสรถ)
                  </h3>
                  <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                    แสดงปริมาณงาน น้ำหนักที่ขนย้าย และผู้ขับขี่ที่ใช้รถแต่ละคัน
                  </p>
                </div>
                <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[#354A5F] dark:text-[#A3B1BF]">
                  รวม {formatNumber(stats.totalTrips)} เที่ยว · {formatNumber(stats.totalWeightTon, 2)} ตัน
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className={FIORI_TABLE_HEAD_ROW}>
                      <th className="ts-center w-12 font-semibold whitespace-nowrap">#</th>
                      <th className="ts-left font-semibold whitespace-nowrap">รหัสรถ / ประเภท</th>
                      <th className="ts-left font-semibold whitespace-nowrap">ทะเบียน</th>
                      <th className="ts-left font-semibold whitespace-nowrap">พนักงานขับรถที่ใช้รถคันนี้</th>
                      <th className="ts-right font-semibold whitespace-nowrap">เที่ยว</th>
                      <th className="ts-right font-semibold whitespace-nowrap">มัดรวม</th>
                      <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (กก.)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (ตัน)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">เวลาเฉลี่ย</th>
                      <th className="ts-right font-semibold whitespace-nowrap">เกิน SLA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.vehicleRows.map((v, idx) => {
                      const sharePct =
                        stats.totalWeightKg > 0 ? (v.weightKg / stats.totalWeightKg) * 100 : 0;
                      return (
                        <tr key={v.vehicleNumber} className="transition-colors">
                          <td className="ts-center w-12 font-mono tabular-nums text-[#788FA6] whitespace-nowrap dark:text-[#707F8F]">
                            {idx + 1}
                          </td>
                          <td className="ts-left whitespace-nowrap">
                            <div className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {v.vehicleNumber}
                            </div>
                            <div className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                              {v.vehicleType !== "-" ? v.vehicleType : "ไม่ระบุประเภท"}
                            </div>
                          </td>
                          <td className="ts-left font-mono text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                            {v.registrationNumber}
                          </td>
                          <td className="ts-left ts-wrap min-w-[180px] max-w-[260px] text-[#1D2D3E] dark:text-[#D1D9E2]">
                            {v.drivers.size > 0 ? Array.from(v.drivers).join(", ") : "-"}
                          </td>
                          <td className="ts-right font-mono font-semibold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                            {formatNumber(v.trips)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            {formatNumber(v.bundles)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            {formatNumber(v.weightKg)}
                          </td>
                          <td className="ts-right font-mono tabular-nums whitespace-nowrap">
                            <span className="font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {formatNumber(v.weightKg / 1000, 2)}
                            </span>
                            <span className="ml-1 text-[11px] text-[#788FA6] dark:text-[#8D99A6]">
                              ({formatNumber(sharePct, 0)}%)
                            </span>
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                            {v.durationCount > 0
                              ? formatDurationMinutesText(v.durationSumSec / v.durationCount)
                              : "-"}
                          </td>
                          <td className="ts-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                v.overdueCount > 0
                                  ? "font-bold text-[#BB0000] dark:text-[#FF6E6E]"
                                  : "text-[#788FA6] dark:text-[#707F8F]"
                              }
                            >
                              {v.overdueCount}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* SECTION 2: Drivers Breakdown */}
          {(activeTab === "overview" || activeTab === "drivers") && (
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div>
                  <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                    2. สถิติรายพนักงานขับรถ ({stats.activeDriverCount} คน)
                  </h3>
                  <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                    รายชื่อผู้ขับขี่ จำนวนเที่ยวขนย้าย ปริมาณมัด น้ำหนักรวม และความตรงต่อเวลา (SLA)
                  </p>
                </div>
                <span
                  className="max-w-md truncate text-[11.5px] text-[#475E75] dark:text-[#8D99A6]"
                  title={activeDriverNamesList.join(", ")}
                >
                  รายชื่อ: {activeDriverNamesList.join(", ") || "-"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className={FIORI_TABLE_HEAD_ROW}>
                      <th className="ts-center w-12 font-semibold whitespace-nowrap">#</th>
                      <th className="ts-left font-semibold whitespace-nowrap">ชื่อพนักงานขับรถ</th>
                      <th className="ts-left font-semibold whitespace-nowrap">รถที่ใช้งาน</th>
                      <th className="ts-left font-semibold whitespace-nowrap">ทีม / กะ</th>
                      <th className="ts-right font-semibold whitespace-nowrap">เที่ยว</th>
                      <th className="ts-right font-semibold whitespace-nowrap">มัดรวม</th>
                      <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (กก.)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (ตัน)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">เวลาเฉลี่ย</th>
                      <th className="ts-right font-semibold whitespace-nowrap">SLA ตรงเวลา</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.driverRows.map((d, idx) => {
                      const onTimePct =
                        d.completedTrips > 0
                          ? Math.max(
                              0,
                              ((d.completedTrips - d.overdueCount) / d.completedTrips) * 100
                            )
                          : null;
                      return (
                        <tr key={d.driverName} className="transition-colors">
                          <td className="ts-center w-12 font-mono tabular-nums text-[#788FA6] whitespace-nowrap dark:text-[#707F8F]">
                            {idx + 1}
                          </td>
                          <td className="ts-left whitespace-nowrap">
                            <div className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {d.driverName}
                            </div>
                            {d.employeeId && (
                              <div className="font-mono text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                                รหัส {d.employeeId}
                              </div>
                            )}
                          </td>
                          <td className="ts-left ts-wrap min-w-[120px] max-w-[220px] font-mono text-[#1D2D3E] dark:text-[#D1D9E2]">
                            {d.vehicles.size > 0 ? Array.from(d.vehicles).join(", ") : "-"}
                          </td>
                          <td className="ts-left text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                            {[
                              d.teams.size > 0 ? Array.from(d.teams).join(", ") : "-",
                              d.shifts.size > 0 ? Array.from(d.shifts).join(", ") : "-",
                            ].join(" · ")}
                          </td>
                          <td className="ts-right font-mono font-semibold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                            {formatNumber(d.trips)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            {formatNumber(d.bundles)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            {formatNumber(d.weightKg)}
                          </td>
                          <td className="ts-right font-mono font-bold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                            {formatNumber(d.weightKg / 1000, 2)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                            {d.durationCount > 0
                              ? formatDurationMinutesText(d.durationSumSec / d.durationCount)
                              : "-"}
                          </td>
                          <td className="ts-right font-mono tabular-nums whitespace-nowrap">
                            {onTimePct !== null ? (
                              <span
                                className={
                                  onTimePct >= 90
                                    ? "font-bold text-[#107E3E] dark:text-[#5DC122]"
                                    : onTimePct >= 75
                                    ? "font-bold text-[#C35500] dark:text-[#F5B04D]"
                                    : "font-bold text-[#BB0000] dark:text-[#FF6E6E]"
                                }
                              >
                                {formatNumber(onTimePct, 0)}%
                              </span>
                            ) : (
                              <span className="text-[#788FA6] dark:text-[#707F8F]">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* SECTION 3 & 4: Products, Transfer Types, Routes & Team/Shift */}
          {(activeTab === "overview" || activeTab === "products") && (
            <>
              <div className="grid grid-cols-1 items-stretch gap-3 xl:grid-cols-3">
                {/* Products Breakdown (2 cols) */}
                <section className={`xl:col-span-2 ${FIORI_PANEL}`}>
                  <div className={FIORI_PANEL_HEADER}>
                    <div>
                      <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                        3. สถิติแยกตามรายการสินค้าที่ขนย้าย ({stats.productRows.length} รายการ)
                      </h3>
                      <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                        สรุปชนิดสินค้า จำนวนเที่ยว จำนวนมัด และน้ำหนักรวมสุทธิ
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="ts-stats-table w-full border-collapse text-left text-[12.5px]">
                      <thead>
                        <tr className={FIORI_TABLE_HEAD_ROW}>
                          <th className="ts-left font-semibold whitespace-nowrap">สินค้า</th>
                          <th className="ts-left font-semibold whitespace-nowrap">ประเภทงาน</th>
                          <th className="ts-right font-semibold whitespace-nowrap">เที่ยว</th>
                          <th className="ts-right font-semibold whitespace-nowrap">มัด</th>
                          <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (กก.)</th>
                          <th className="ts-right font-semibold whitespace-nowrap">ตัน</th>
                          <th className="ts-left w-36 min-w-[144px] font-semibold whitespace-nowrap">
                            สัดส่วนน้ำหนัก
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.productRows.map((p) => {
                          const pct =
                            stats.totalWeightKg > 0
                              ? (p.weightKg / stats.totalWeightKg) * 100
                              : 0;
                          return (
                            <tr key={p.itemName} className="transition-colors">
                              <td className="ts-left font-semibold text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                                {p.itemName}
                              </td>
                              <td className="ts-left text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                                {Array.from(p.transferTypes).join(", ")}
                              </td>
                              <td className="ts-right font-mono tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                                {formatNumber(p.trips)}
                              </td>
                              <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                                {formatNumber(p.bundles)}
                              </td>
                              <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                                {formatNumber(p.weightKg)}
                              </td>
                              <td className="ts-right font-mono font-bold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                                {formatNumber(p.weightKg / 1000, 2)}
                              </td>
                              <td className="ts-left w-36 min-w-[144px] whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-[2px] bg-[#E5E9EE] dark:bg-[#152646]">
                                    <div
                                      className="h-full bg-[#0A6ED1] dark:bg-[#1B90FF]"
                                      style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
                                    />
                                  </div>
                                  <span className="w-10 text-right font-mono text-[11.5px] tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                                    {formatNumber(pct, 1)}%
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Transfer Type + Team/Shift Breakdown (1 col) */}
                <section className={`${FIORI_PANEL} flex flex-col`}>
                  <div className={FIORI_PANEL_HEADER}>
                    <div>
                      <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                        4. แยกตามประเภทงาน &amp; ทีม/กะ
                      </h3>
                      <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                        จำแนกงาน Stock / ทั่วไป / งานฝาก และสรุปตามกะทำงาน
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 divide-y divide-[#DCE2E8] dark:divide-[#1E3A5F]">
                    <div>
                      <div className="border-b border-[#E5E9EE] bg-[#F7F8FA] px-4 py-2 text-[12px] font-semibold text-[#354A5F] dark:border-[#1E3A5F] dark:bg-[#0D1B33] dark:text-[#A3B1BF]">
                        ประเภทงานย้ายสินค้า
                      </div>
                      <div className="divide-y divide-[#EDF0F3] dark:divide-[#172B4D]">
                        {stats.transferTypeRows.map((tt) => (
                          <div
                            key={tt.transferType}
                            className="flex items-center justify-between gap-2 px-4 py-2.5 text-[12.5px] transition-colors hover:bg-[#EEF4FA] dark:hover:bg-[#152646]"
                          >
                            <span className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {tt.transferType}
                            </span>
                            <span className="font-mono tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                              {formatNumber(tt.trips)} เที่ยว · {formatNumber(tt.bundles)} มัด ·{" "}
                              <strong className="text-[#1D2D3E] dark:text-[#F5F6F7]">
                                {formatNumber(tt.weightKg / 1000, 2)} ตัน
                              </strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 border-b border-[#E5E9EE] bg-[#F7F8FA] px-4 py-2 text-[12px] font-semibold text-[#354A5F] dark:border-[#1E3A5F] dark:bg-[#0D1B33] dark:text-[#A3B1BF]">
                        <span>สรุปตามทีมและกะทำงาน</span>
                        <span className="text-[11px] font-normal text-[#5B738B] dark:text-[#8D99A6]">
                          แยกคอลัมน์ตามกะ
                        </span>
                      </div>
                      <div
                        className={`grid grid-cols-1 divide-y divide-[#DCE2E8] dark:divide-[#1E3A5F] ${
                          teamShiftColumns.length >= 2
                            ? "sm:grid-cols-2 sm:divide-x sm:divide-y-0"
                            : ""
                        }`}
                      >
                        {teamShiftColumns.map((col, colIdx) => {
                          const isNightShift = col.shiftName.includes("ดึก");
                          const isDayShift = col.shiftName.includes("เช้า");
                          return (
                            <div
                              key={col.shiftName}
                              className={`min-w-0 flex flex-col ${
                                colIdx >= 2 ? "sm:col-span-2 sm:border-t sm:border-[#DCE2E8] dark:sm:border-[#1E3A5F]" : ""
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5 border-b border-[#E5E9EE] bg-[#FBFDFE] px-3 py-1.5 dark:border-[#1E3A5F] dark:bg-[#0F2140]">
                                <span
                                  className={`truncate text-[11.5px] font-bold ${
                                    isDayShift
                                      ? "text-[#0A6ED1] dark:text-[#4DB1FF]"
                                      : isNightShift
                                      ? "text-[#6C5CE7] dark:text-[#A5B4FC]"
                                      : "text-[#354A5F] dark:text-[#D1D9E2]"
                                  }`}
                                >
                                  {col.shiftName}
                                </span>
                                <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-[#475E75] dark:text-[#A3B1BF]">
                                  {formatNumber(col.totalTrips)} ท. · {formatNumber(col.totalWeightTon, 1)} ต.
                                </span>
                              </div>
                              {col.rows.length === 0 ? (
                                <div className="px-3 py-4 text-center text-[11.5px] text-[#788FA6] dark:text-[#707F8F]">
                                  ไม่มีรายการในกะนี้
                                </div>
                              ) : (
                                <div className="divide-y divide-[#EDF0F3] dark:divide-[#172B4D]">
                                  {col.rows.map((ts) => (
                                    <div
                                      key={`${ts.team}-${ts.shift}`}
                                      className="px-3 py-2 text-[12px] transition-colors hover:bg-[#EEF4FA] dark:hover:bg-[#152646]"
                                    >
                                      <div className="flex items-baseline justify-between gap-1.5">
                                        <span className="truncate font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                                          {ts.team}
                                        </span>
                                        <span className="shrink-0 font-mono font-bold tabular-nums text-[#1D2D3E] dark:text-[#F5F6F7]">
                                          {formatNumber(ts.trips)} เที่ยว
                                        </span>
                                      </div>
                                      <div className="mt-0.5 flex items-baseline justify-between gap-1.5 text-[11px] text-[#5B738B] dark:text-[#8D99A6]">
                                        <span className="truncate">
                                          รถ {ts.vehicles.size} · คนขับ {ts.drivers.size}
                                        </span>
                                        <span className="shrink-0 font-mono tabular-nums">
                                          {formatNumber(ts.weightKg / 1000, 2)} ตัน
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              {/* Routes Table */}
              <section className={FIORI_PANEL}>
                <div className={FIORI_PANEL_HEADER}>
                  <div>
                    <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                      5. สถิติเส้นทางขนย้าย (ต้นทาง → ปลายทาง · {stats.routeRows.length} เส้นทาง)
                    </h3>
                    <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                      จัดลำดับเส้นทางที่มีความถี่ในการขนย้ายสูงสุดพร้อมเวลาเฉลี่ยต่อเที่ยว
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="ts-stats-table w-full border-collapse text-left text-[12.5px]">
                    <thead>
                      <tr className={FIORI_TABLE_HEAD_ROW}>
                        <th className="ts-center w-12 font-semibold whitespace-nowrap">#</th>
                        <th className="ts-left font-semibold whitespace-nowrap">จุดส่งต้นทาง</th>
                        <th className="ts-left font-semibold whitespace-nowrap">จุดส่งปลายทาง</th>
                        <th className="ts-right font-semibold whitespace-nowrap">เที่ยว</th>
                        <th className="ts-right font-semibold whitespace-nowrap">มัดรวม</th>
                        <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (กก.)</th>
                        <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (ตัน)</th>
                        <th className="ts-right font-semibold whitespace-nowrap">เวลาเฉลี่ย</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.routeRows.map((rt, idx) => (
                        <tr key={`${rt.origin}-${rt.destination}`} className="transition-colors">
                          <td className="ts-center w-12 font-mono tabular-nums text-[#788FA6] whitespace-nowrap dark:text-[#707F8F]">
                            {idx + 1}
                          </td>
                          <td className="ts-left font-semibold text-[#0A6ED1] whitespace-nowrap dark:text-[#4DB1FF]">
                            {rt.origin}
                          </td>
                          <td className="ts-left font-semibold text-[#107E3E] whitespace-nowrap dark:text-[#5DC122]">
                            → {rt.destination}
                          </td>
                          <td className="ts-right font-mono font-semibold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                            {formatNumber(rt.trips)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            {formatNumber(rt.bundles)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            {formatNumber(rt.weightKg)}
                          </td>
                          <td className="ts-right font-mono font-bold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                            {formatNumber(rt.weightKg / 1000, 2)}
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                            {rt.durationCount > 0
                              ? formatDurationMinutesText(rt.durationSumSec / rt.durationCount)
                              : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* Daily Trend (shown when range spans multiple days) */}
          {activeTab === "overview" && stats.dailyRows.length > 1 && (
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div>
                  <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                    6. สรุปสถิติรายวัน ({stats.dailyRows.length} วัน)
                  </h3>
                  <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                    เปรียบเทียบจำนวนรถ จำนวนพนักงานขับรถ เที่ยวงาน และน้ำหนักขนย้ายในแต่ละวัน
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className={FIORI_TABLE_HEAD_ROW}>
                      <th className="ts-left font-semibold whitespace-nowrap">วันที่</th>
                      <th className="ts-right font-semibold whitespace-nowrap">รถ (คัน)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">คนขับ (คน)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">เที่ยวงาน</th>
                      <th className="ts-right font-semibold whitespace-nowrap">มัดรวม</th>
                      <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (กก.)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (ตัน)</th>
                      <th className="ts-right font-semibold whitespace-nowrap">เกิน SLA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.dailyRows.map((dy) => (
                      <tr key={dy.dateYmd} className="transition-colors">
                        <td className="ts-left font-mono font-semibold text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                          {formatThaiDateLabel(dy.dateYmd)}
                        </td>
                        <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                          {formatNumber(dy.vehicles.size)}
                        </td>
                        <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                          {formatNumber(dy.drivers.size)}
                        </td>
                        <td className="ts-right font-mono font-semibold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                          {formatNumber(dy.trips)}
                        </td>
                        <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                          {formatNumber(dy.bundles)}
                        </td>
                        <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                          {formatNumber(dy.weightKg)}
                        </td>
                        <td className="ts-right font-mono font-bold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                          {formatNumber(dy.weightKg / 1000, 2)}
                        </td>
                        <td className="ts-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={
                              dy.overdueCount > 0
                                ? "font-bold text-[#BB0000] dark:text-[#FF6E6E]"
                                : "text-[#788FA6] dark:text-[#707F8F]"
                            }
                          >
                            {dy.overdueCount}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Raw Filtered Trips Table */}
          {activeTab === "trips" && (
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div>
                  <h3 className="text-[13px] font-bold sm:text-[13.5px] text-[#1D2D3E] dark:text-[#F5F6F7]">
                    รายการใบงานย้ายสินค้าทั้งหมดตามตัวกรอง ({scopedTransfers.length.toLocaleString("th-TH")} รายการ)
                  </h3>
                  <p className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                    แสดงรายละเอียดรายเที่ยวเพื่อการตรวจสอบย้อนหลัง · แบ่งหน้าละ {TRIPS_PAGE_SIZE} รายการ
                  </p>
                </div>
                {scopedTransfers.length > 0 && (
                  <div className="font-mono text-[11.5px] font-semibold text-[#475E75] tabular-nums dark:text-[#A3B1BF]">
                    แสดง {tripsRangeStart.toLocaleString("th-TH")}–{tripsRangeEnd.toLocaleString("th-TH")} จาก {scopedTransfers.length.toLocaleString("th-TH")} · หน้า {safeTripsPage}/{tripsTotalPages}
                  </div>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className={FIORI_TABLE_HEAD_ROW}>
                      <th className="ts-left font-semibold whitespace-nowrap">วันที่ / เวลา</th>
                      <th className="ts-left font-semibold whitespace-nowrap">เลขที่ใบงาน</th>
                      <th className="ts-left font-semibold whitespace-nowrap">รถโฟล์คลิฟท์</th>
                      <th className="ts-left font-semibold whitespace-nowrap">พนักงานขับรถ</th>
                      <th className="ts-left font-semibold whitespace-nowrap">สินค้า / ประเภท</th>
                      <th className="ts-left font-semibold whitespace-nowrap">เส้นทาง</th>
                      <th className="ts-right font-semibold whitespace-nowrap">มัด</th>
                      <th className="ts-right font-semibold whitespace-nowrap">น้ำหนัก (กก.)</th>
                      <th className="ts-left font-semibold whitespace-nowrap">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedScopedTransfers.map((r) => {
                      const weightKg = getRecordWeightKg(r);
                      const bundles = getRecordBundles(r);
                      const ymd = normalizeDateYmd(r);
                      return (
                        <tr key={r.id} className="transition-colors">
                          <td className="ts-left font-mono text-[#475E75] whitespace-nowrap dark:text-[#A3B1BF]">
                            <div className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {formatThaiDateLabel(ymd)}
                            </div>
                            <div className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                              {r.startTime || "-"}
                              {r.endTime ? ` – ${r.endTime}` : ""}
                            </div>
                          </td>
                          <td className="ts-left font-mono font-semibold text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[11.5px] font-bold ${
                                  isRmTransferRecord(r)
                                    ? "text-[#C35500] dark:text-[#F5B04D]"
                                    : "text-[#0A6ED1] dark:text-[#4DB1FF]"
                                }`}
                              >
                                {isRmTransferRecord(r) ? "RM" : "FG"}
                              </span>
                              <span className="text-[#BCC6D0] dark:text-[#4A586B]">·</span>
                              <span>
                                {isRmTransferRecord(r) && r.sourceOrderNo ? r.sourceOrderNo : r.transferCode}
                              </span>
                            </div>
                            {isRmTransferRecord(r) && r.sourceRoundNo && (
                              <div className="text-[11px] font-normal text-[#5B738B] dark:text-[#8D99A6]">
                                รอบที่ {r.sourceRoundNo} · {r.transferCode}
                              </div>
                            )}
                          </td>
                          <td className="ts-left font-mono text-[#1D2D3E] whitespace-nowrap dark:text-[#D1D9E2]">
                            <div className="font-semibold">{r.vehicleNumber || "-"}</div>
                            {r.trailerNumber && (
                              <div className="text-[11.5px] text-[#0A6ED1] dark:text-[#4DB1FF]">
                                + {r.trailerNumber}
                              </div>
                            )}
                          </td>
                          <td className="ts-left text-[#1D2D3E] whitespace-nowrap dark:text-[#D1D9E2]">
                            <div className="font-semibold">{r.driverName || "-"}</div>
                            {(r.team || r.shift) && (
                              <div className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                                {[r.team, r.shift].filter(Boolean).join(" · ")}
                              </div>
                            )}
                          </td>
                          <td className="ts-left whitespace-nowrap">
                            <div className="font-semibold text-[#1D2D3E] dark:text-[#F5F6F7]">
                              {r.itemName}
                            </div>
                            <div className="text-[11.5px] text-[#5B738B] dark:text-[#8D99A6]">
                              {r.transferType || "-"}
                            </div>
                          </td>
                          <td className="ts-left text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            <span className="text-[#0A6ED1] dark:text-[#4DB1FF]">{r.originFacility}</span>
                            <span className="mx-1 text-[#788FA6] dark:text-[#707F8F]">→</span>
                            <span className="text-[#107E3E] dark:text-[#5DC122]">{r.destinationFacility}</span>
                          </td>
                          <td className="ts-right font-mono tabular-nums text-[#354A5F] whitespace-nowrap dark:text-[#D1D9E2]">
                            {formatNumber(bundles)}
                          </td>
                          <td className="ts-right font-mono font-bold tabular-nums text-[#1D2D3E] whitespace-nowrap dark:text-[#F5F6F7]">
                            {formatNumber(weightKg)}
                          </td>
                          <td className="ts-left whitespace-nowrap">
                            {r.status === "Completed" ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#107E3E] dark:text-[#5DC122]">
                                <CheckCircle2 size={14} className="shrink-0" />
                                <span>ส่งเสร็จแล้ว</span>
                              </span>
                            ) : r.status === "Cancelled" ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#5B738B] dark:text-[#8D99A6]">
                                <XCircle size={14} className="shrink-0" />
                                <span>ยกเลิก</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#C35500] dark:text-[#F5B04D]">
                                <AlertTriangle size={14} className="shrink-0" />
                                <span>{r.status === "In Transit" ? "กำลังขนส่ง" : "รอดำเนินการ"}</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {scopedTransfers.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 text-[12px] dark:border-[#1E3A5F] dark:bg-[#0D1B33]">
                  <div className="text-[#475E75] tabular-nums dark:text-[#A3B1BF]">
                    แสดง{" "}
                    <span className="font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                      {tripsRangeStart.toLocaleString("th-TH")}–{tripsRangeEnd.toLocaleString("th-TH")}
                    </span>{" "}
                    จากทั้งหมด{" "}
                    <span className="font-bold text-[#1D2D3E] dark:text-[#F5F6F7]">
                      {scopedTransfers.length.toLocaleString("th-TH")}
                    </span>{" "}
                    รายการ (หน้าละ {TRIPS_PAGE_SIZE} รายการ)
                  </div>

                  <div className="inline-flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTripsPage((p) => Math.max(1, p - 1))}
                      disabled={safeTripsPage <= 1}
                      className={FIORI_BTN_COMPACT_SECONDARY}
                    >
                      <ChevronLeft size={13} className="shrink-0" />
                      <span>ก่อนหน้า</span>
                    </button>

                    {visibleTripsPageNumbers.map((item, idx) =>
                      item === "ellipsis" ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-1.5 text-[#788FA6] select-none dark:text-[#707F8F]"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setTripsPage(item)}
                          className={`inline-flex h-[28px] min-w-[28px] items-center justify-center rounded-[4px] border px-2 font-mono !text-[12px] !font-bold !leading-none tabular-nums transition-colors cursor-pointer ${
                            item === safeTripsPage
                              ? "border-[#0A6ED1] bg-[#0A6ED1] text-white dark:border-[#1B90FF] dark:bg-[#1B90FF] dark:text-white"
                              : "border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1E3A5F] dark:bg-[#0C1930] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152646]"
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => setTripsPage((p) => Math.min(tripsTotalPages, p + 1))}
                      disabled={safeTripsPage >= tripsTotalPages}
                      className={FIORI_BTN_COMPACT_SECONDARY}
                    >
                      <span>ถัดไป</span>
                      <ChevronRight size={13} className="shrink-0" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
