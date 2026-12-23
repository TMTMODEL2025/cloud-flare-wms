/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import {
  RefreshCw,
  FileSpreadsheet,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Truck,
  Wrench,
  Fuel,
  Disc,
  ShieldCheck,
  Users,
  Activity,
  CalendarClock,
  ClipboardList,
  Calculator,
  Database,
} from "lucide-react";
import { Employee, Vehicle } from "../types/officer";
import { isMhDepartment } from "../data/officerData";
import { useLanguage } from "../contexts/LanguageContext";
import {
  FORKLIFT_FIREBASE_UPGRADE_URL,
  MH_SHIFTS,
  MH_TEAMS,
  MhDailyDutyRecord,
  MhFuelStockRecord,
  MhMaintenanceRecord,
  MhMonthlySummaryDoc,
  MhPmScheduleRecord,
  MhPreStartInspectionRecord,
  MhTireStockRecord,
  MhTransferRecord,
  fetchMhDailyDutiesOnce,
  fetchMhFuelStockOnce,
  fetchMhMaintenanceOnce,
  fetchMhMonthlySummariesForYear,
  fetchMhPmSchedulesOnce,
  fetchMhPreStartInspectionsOnce,
  fetchMhTireStockOnce,
  fetchMhTransfersOnce,
  isForkliftQuotaLimited,
  isRmTransferRecord,
} from "../services/forkliftDataService";
import {
  MOVING_GROUP_ORDER,
  MovingScope,
  computeAnnualMovingCostSummary,
  computeAnnualMovingCostSummaryFromMonthlyDocs,
  computePeriodMovingCostSummary,
  getMovingGroupDisplayMeta,
} from "../utils/movingCostReport";
import {
  EV_CHARGING_UPDATED_EVENT,
  EvChargingSessionRecord,
  fetchEvChargingSessionsOnce,
} from "../services/evChargingService";
import { MonthlyMovingCostTab } from "./MonthlyMovingCostTab";
import { MhSyncBufferBadge } from "./MhSyncBufferBadge";
import { MhQuotaOptimizationModal } from "./MhQuotaOptimizationModal";

interface MaterialHandlingReportViewProps {
  vehicles: Vehicle[];
  employees?: Employee[];
}

type DatePreset = "today" | "last7" | "thisMonth" | "thisQuarter" | "all" | "custom";
type ReportTab =
  | "executive"
  | "moving_cost"
  | "transport"
  | "fleet_maint"
  | "fuel_tire"
  | "manpower";

const SLA_LIMIT_SECONDS = 20 * 60;

// ============================================================================
// SAP Fiori Horizon / Quartz Enterprise Control Tokens (Matched with Transport Operations)
// ============================================================================
const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_KPI_CELL =
  "flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4 sm:py-3 transition-colors";
const FIORI_LABEL =
  "mb-1 block truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200";
const FIORI_CONTROL_INPUT =
  "h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] !font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const FIORI_CONTROL_SELECT = `${FIORI_CONTROL_INPUT} cursor-pointer`;
const FIORI_BTN_BASE =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087eaf] dark:focus-visible:outline-[#38bdf8] disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_EMPHASIZED = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] px-3.5 text-white hover:border-[#075985] hover:bg-[#075985] active:bg-[#064a6e] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:border-[#075985] dark:hover:bg-[#075985]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_GHOST = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_COMPACT_SECONDARY =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const FIORI_SEGMENT_GROUP =
  "inline-flex h-[34px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:divide-[#1e3a5f]";
const FIORI_SEGMENT_ITEM_BASE =
  "inline-flex items-center justify-center px-2.5 !text-[12px] !font-semibold !leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#087eaf] dark:focus-visible:ring-[#38bdf8]";
const FIORI_SEGMENT_ITEM_ACTIVE =
  "bg-[#087eaf] text-white dark:bg-[#087eaf] dark:text-white";
const FIORI_SEGMENT_ITEM_INACTIVE =
  "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]";

// ============================================================================
// Date & Metric Helpers
// ============================================================================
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

function getQuarterStartYmd(baseYmd: string): string {
  const [y, m] = baseYmd.split("-").map(Number);
  const qMonth = Math.floor(((m || 1) - 1) / 3) * 3 + 1;
  return `${y}-${String(qMonth).padStart(2, "0")}-01`;
}

function extractYmd(primary?: string, fallback?: string): string {
  if (primary && /^\d{4}-\d{2}-\d{2}/.test(primary)) return primary.slice(0, 10);
  if (fallback && /^\d{4}-\d{2}-\d{2}/.test(fallback)) return fallback.slice(0, 10);
  return "";
}

function isYmdInRange(ymd: string, start: string, end: string, isAll: boolean): boolean {
  if (isAll) return true;
  if (!ymd) return false;
  if (start && ymd < start) return false;
  if (end && ymd > end) return false;
  return true;
}

function diffDaysFromToday(targetYmd: string, todayYmd: string): number | null {
  if (!targetYmd || !/^\d{4}-\d{2}-\d{2}/.test(targetYmd)) return null;
  const [ty, tm, td] = targetYmd.slice(0, 10).split("-").map(Number);
  const [cy, cm, cd] = todayYmd.slice(0, 10).split("-").map(Number);
  const targetMs = Date.UTC(ty, (tm || 1) - 1, td || 1);
  const currentMs = Date.UTC(cy, (cm || 1) - 1, cd || 1);
  return Math.round((targetMs - currentMs) / (24 * 60 * 60 * 1000));
}

function getTransferWeightKg(record: MhTransferRecord): number {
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

function getTransferBundles(record: MhTransferRecord): number {
  if (typeof record.totalBundles === "number" && !isNaN(record.totalBundles)) {
    return Math.max(0, record.totalBundles);
  }
  if (typeof record.quantity === "number" && !isNaN(record.quantity)) {
    return Math.max(0, record.quantity);
  }
  return 0;
}

function getTransferDurationSeconds(record: MhTransferRecord): number | null {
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

function isTransferOverdue(record: MhTransferRecord): boolean {
  if (record.status === "Cancelled") return false;
  if (typeof record.isSlaOverdue === "boolean") return record.isSlaOverdue;
  const secs = getTransferDurationSeconds(record);
  return secs !== null && secs > SLA_LIMIT_SECONDS;
}

function formatDuration(avgSeconds: number | null, isEn: boolean): string {
  if (avgSeconds === null || !isFinite(avgSeconds) || avgSeconds <= 0) return "-";
  const mins = Math.floor(avgSeconds / 60);
  const secs = Math.round(avgSeconds % 60);
  if (mins === 0) return isEn ? `${secs}s` : `${secs} วิ`;
  if (secs === 0) return isEn ? `${mins}m` : `${mins} น.`;
  return isEn ? `${mins}m ${secs}s` : `${mins} น. ${secs} วิ`;
}

function formatNumber(n: number, decimals = 0): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatCurrency(n: number): string {
  return `฿${formatNumber(Math.round(n), 0)}`;
}

function getMaintenanceCost(r: MhMaintenanceRecord): number {
  if (typeof r.actualCost === "number" && !isNaN(r.actualCost) && r.actualCost > 0) {
    return r.actualCost;
  }
  if (typeof r.estimatedCost === "number" && !isNaN(r.estimatedCost) && r.estimatedCost > 0) {
    return r.estimatedCost;
  }
  const parts = typeof r.partsCost === "number" ? r.partsCost : 0;
  const labor = typeof r.laborCost === "number" ? r.laborCost : 0;
  return Math.max(0, parts + labor);
}

function isMaintenanceClosed(r: MhMaintenanceRecord): boolean {
  return (
    r.status === "Completed" ||
    r.workflowStage === "Completed" ||
    r.workflowStage === "Rejected" ||
    r.progressStatus === "Completed"
  );
}

function getFuelCost(r: MhFuelStockRecord): number {
  if (typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost > 0) {
    return r.totalCost;
  }
  if (typeof r.pricePerLiter === "number" && !isNaN(r.pricePerLiter) && r.pricePerLiter > 0) {
    return Math.max(0, (r.qty || 0) * r.pricePerLiter);
  }
  return 0;
}

function isFuelOutbound(r: MhFuelStockRecord): boolean {
  return String(r.type || "").toLowerCase().includes("outbound") || String(r.type || "").includes("เบิกออก");
}

function isFuelDiesel(r: MhFuelStockRecord): boolean {
  return String(r.fuelType || "").toLowerCase().includes("diesel") || String(r.fuelType || "").includes("ดีเซล");
}

function isPreStartPassed(r: MhPreStartInspectionRecord): boolean {
  return String(r.overallResult || "").toLowerCase().includes("passed") || String(r.overallResult || "").includes("พร้อมใช้งาน");
}

export function MaterialHandlingReportView({
  vehicles,
  employees = [],
}: MaterialHandlingReportViewProps) {
  const { language } = useLanguage();
  const isEn = language === "en";

  const todayYmd = useMemo(() => getLocalDateYmd(), []);
  const [datePreset, setDatePreset] = useState<DatePreset>("thisMonth");
  const [startDate, setStartDate] = useState<string>(() => getMonthStartYmd(getLocalDateYmd()));
  const [endDate, setEndDate] = useState<string>(() => getLocalDateYmd());
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [shiftFilter, setShiftFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<ReportTab>("executive");

  // Monthly Moving Cost (Baht/Ton) state & per-year full-year transfer cache
  const [movingYear, setMovingYear] = useState<number>(() => new Date().getFullYear());
  const [movingMonth, setMovingMonth] = useState<number | "all">("all");
  const [movingScope, setMovingScope] = useState<MovingScope>("all");
  const [annualTransfersByYear, setAnnualTransfersByYear] = useState<
    Record<number, MhTransferRecord[]>
  >({});
  const [monthlySummariesByYear, setMonthlySummariesByYear] = useState<
    Record<number, MhMonthlySummaryDoc[]>
  >({});
  const [isLoadingAnnualTransfers, setIsLoadingAnnualTransfers] = useState<boolean>(false);
  const [isQuotaModalOpen, setIsQuotaModalOpen] = useState<boolean>(false);

  // Live datasets fetched from isolated Material Handling Firestore collections
  const [transfers, setTransfers] = useState<MhTransferRecord[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MhMaintenanceRecord[]>([]);
  const [fuelRecords, setFuelRecords] = useState<MhFuelStockRecord[]>([]);
  const [tireRecords, setTireRecords] = useState<MhTireStockRecord[]>([]);
  const [dailyDuties, setDailyDuties] = useState<MhDailyDutyRecord[]>([]);
  const [pmSchedules, setPmSchedules] = useState<MhPmScheduleRecord[]>([]);
  const [preStartRecords, setPreStartRecords] = useState<MhPreStartInspectionRecord[]>([]);
  const [evChargingSessions, setEvChargingSessions] = useState<EvChargingSessionRecord[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");
  const [loadWarning, setLoadWarning] = useState<string | null>(null);
  const [isQuotaLimited, setIsQuotaLimited] = useState<boolean>(() => isForkliftQuotaLimited());
  const [headingActionsEl, setHeadingActionsEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHeadingActionsEl(document.getElementById("page-heading-actions"));
  }, []);

  const loadAllDatasets = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setLoadWarning(null);

      const scopedRangeOptions =
        datePreset === "all"
          ? { forceRefresh }
          : {
              startDate: startDate || undefined,
              endDate: endDate || undefined,
              forceRefresh,
            };

      try {
        // Load in 2 staggered waves to avoid saturating Firestore WebChannel on cold start
        const wave1 = await Promise.allSettled([
          fetchMhTransfersOnce(scopedRangeOptions),
          fetchMhMaintenanceOnce(forceRefresh),
          fetchMhFuelStockOnce(forceRefresh),
          fetchMhTireStockOnce(forceRefresh),
        ]);
        const wave2 = await Promise.allSettled([
          fetchMhDailyDutiesOnce(scopedRangeOptions),
          fetchMhPmSchedulesOnce(forceRefresh),
          fetchMhPreStartInspectionsOnce(scopedRangeOptions),
          fetchEvChargingSessionsOnce({ forceRefresh, maxDocs: 1000 }),
        ]);
        const results = [...wave1, ...wave2] as [
          PromiseSettledResult<MhTransferRecord[]>,
          PromiseSettledResult<MhMaintenanceRecord[]>,
          PromiseSettledResult<MhFuelStockRecord[]>,
          PromiseSettledResult<MhTireStockRecord[]>,
          PromiseSettledResult<MhDailyDutyRecord[]>,
          PromiseSettledResult<MhPmScheduleRecord[]>,
          PromiseSettledResult<MhPreStartInspectionRecord[]>,
          PromiseSettledResult<EvChargingSessionRecord[]>,
        ];

        const quotaActive = isForkliftQuotaLimited();
        setIsQuotaLimited(quotaActive);

        let failedCount = 0;

        if (results[0].status === "fulfilled") {
          const val = results[0].value;
          setTransfers((prev) => (val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val));
        } else failedCount++;

        if (results[1].status === "fulfilled") {
          const val = results[1].value;
          setMaintenanceRecords((prev) =>
            val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val
          );
        } else failedCount++;

        if (results[2].status === "fulfilled") {
          const val = results[2].value;
          setFuelRecords((prev) =>
            val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val
          );
        } else failedCount++;

        if (results[3].status === "fulfilled") {
          const val = results[3].value;
          setTireRecords((prev) =>
            val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val
          );
        } else failedCount++;

        if (results[4].status === "fulfilled") {
          const val = results[4].value;
          setDailyDuties((prev) =>
            val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val
          );
        } else failedCount++;

        if (results[5].status === "fulfilled") {
          const val = results[5].value;
          setPmSchedules((prev) =>
            val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val
          );
        } else failedCount++;

        if (results[6].status === "fulfilled") {
          const val = results[6].value;
          setPreStartRecords((prev) =>
            val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val
          );
        } else failedCount++;

        if (results[7].status === "fulfilled") {
          const val = results[7].value;
          setEvChargingSessions((prev) =>
            val.length === 0 && prev.length > 0 && (forceRefresh || quotaActive) ? prev : val
          );
        } else failedCount++;

        if (failedCount > 0) {
          setLoadWarning(
            isEn
              ? `Some cloud datasets (${failedCount}/8) could not be refreshed. Showing available cached records.`
              : `ไม่สามารถดึงข้อมูลบางส่วนจากระบบได้ (${failedCount}/8 รายการ) กำลังแสดงข้อมูลล่าสุดที่มีอยู่`
          );
        }

        const now = new Date();
        setLastSyncedAt(now.toTimeString().slice(0, 8));

        // Always load lightweight pre-aggregated monthly summaries (max 12 reads/year)
        let refreshedYearSummaries: MhMonthlySummaryDoc[] = [];
        try {
          refreshedYearSummaries = await fetchMhMonthlySummariesForYear(movingYear, forceRefresh);
          if (refreshedYearSummaries.length > 0) {
            setMonthlySummariesByYear((prev) => ({
              ...prev,
              [movingYear]: refreshedYearSummaries,
            }));
          }
        } catch {
          // Non-blocking
        }

        const hasPreAggregatedCostDocs = refreshedYearSummaries.some(
          (d) => Boolean(d.transfers || d.movingCostByGroup)
        );

        // Only scan full-year raw transfers on manual refresh when pre-aggregated monthly summaries do not exist yet
        if (forceRefresh && !hasPreAggregatedCostDocs) {
          try {
            const yearRows = await fetchMhTransfersOnce({
              startDate: `${movingYear}-01-01`,
              endDate: `${movingYear}-12-31`,
              forceRefresh: true,
            });
            setIsQuotaLimited(isForkliftQuotaLimited());
            if (yearRows.length > 0) {
              setAnnualTransfersByYear((prev) => ({ ...prev, [movingYear]: yearRows }));
            }
          } catch {
            // Non-blocking: existing cached annual data remains intact
          }
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isEn, datePreset, startDate, endDate, movingYear]
  );

  useEffect(() => {
    void loadAllDatasets(false);
  }, [loadAllDatasets]);

  // Prefer 12-read pre-aggregated monthly summaries when Monthly Moving Cost tab is active;
  // only fall back to full-year transfer fetch if no monthly summaries exist yet for movingYear
  useEffect(() => {
    if (activeTab !== "moving_cost") return;

    const existingSummaries = monthlySummariesByYear[movingYear];
    if (
      existingSummaries &&
      existingSummaries.some((d) => Boolean(d.transfers || d.movingCostByGroup))
    ) {
      return;
    }
    if (annualTransfersByYear[movingYear] && annualTransfersByYear[movingYear].length > 0) return;

    let cancelled = false;
    setIsLoadingAnnualTransfers(true);

    (async () => {
      try {
        const summaries = await fetchMhMonthlySummariesForYear(movingYear, false);
        if (cancelled) return;
        if (summaries.length > 0) {
          setMonthlySummariesByYear((prev) => ({ ...prev, [movingYear]: summaries }));
          if (summaries.some((d) => Boolean(d.transfers || d.movingCostByGroup))) {
            return; // Fast-path succeeded (<=12 reads)! Skip full-year transfer scan.
          }
        }

        const rows = await fetchMhTransfersOnce({
          startDate: `${movingYear}-01-01`,
          endDate: `${movingYear}-12-31`,
          forceRefresh: false,
        });
        if (!cancelled) {
          setIsQuotaLimited(isForkliftQuotaLimited());
          if (rows.length > 0) {
            setAnnualTransfersByYear((prev) => ({ ...prev, [movingYear]: rows }));
          }
        }
      } catch {
        // Fallback smoothly to currently loaded transfers if annual fetch fails
      } finally {
        if (!cancelled) setIsLoadingAnnualTransfers(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTab, movingYear, annualTransfersByYear, monthlySummariesByYear]);

  const handleChangeMovingYear = useCallback((year: number) => {
    setMovingYear(year);
    setMovingMonth("all");
  }, []);

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const today = getLocalDateYmd();
    if (preset === "today") {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === "last7") {
      setStartDate(addDaysYmd(today, -6));
      setEndDate(today);
    } else if (preset === "thisMonth") {
      setStartDate(getMonthStartYmd(today));
      setEndDate(today);
    } else if (preset === "thisQuarter") {
      setStartDate(getQuarterStartYmd(today));
      setEndDate(today);
    } else if (preset === "all") {
      setStartDate("");
      setEndDate("");
    }
  };

  const handleResetFilters = () => {
    applyDatePreset("thisMonth");
    setTeamFilter("all");
    setShiftFilter("all");
  };

  const isAllDates = datePreset === "all";

  // ============================================================================
  // 1. Filtered Datasets by Date Range (+ Team / Shift where applicable)
  // ============================================================================
  const filteredTransfers = useMemo(() => {
    return transfers.filter((r) => {
      const ymd = extractYmd(r.workingDate, r.createdAt);
      if (!isYmdInRange(ymd, startDate, endDate, isAllDates)) return false;
      if (teamFilter !== "all" && (r.team || "") !== teamFilter) return false;
      if (shiftFilter !== "all" && (r.shift || "") !== shiftFilter) return false;
      return true;
    });
  }, [transfers, startDate, endDate, isAllDates, teamFilter, shiftFilter]);

  const filteredDuties = useMemo(() => {
    return dailyDuties.filter((r) => {
      const ymd = extractYmd(r.workingDate, r.createdAt);
      if (!isYmdInRange(ymd, startDate, endDate, isAllDates)) return false;
      if (teamFilter !== "all" && (r.team || "") !== teamFilter) return false;
      if (shiftFilter !== "all" && (r.shift || "") !== shiftFilter) return false;
      return true;
    });
  }, [dailyDuties, startDate, endDate, isAllDates, teamFilter, shiftFilter]);

  const filteredPreStarts = useMemo(() => {
    return preStartRecords.filter((r) => {
      const ymd = extractYmd(r.inspectionDate, r.createdAt);
      if (!isYmdInRange(ymd, startDate, endDate, isAllDates)) return false;
      if (shiftFilter !== "all" && r.shift) {
        const s = String(r.shift);
        if (shiftFilter === "กะเช้า" && !(s.includes("เช้า") || s.toLowerCase().includes("day") || s.toLowerCase().includes("morning"))) {
          return false;
        }
        if (shiftFilter === "กะดึก" && !(s.includes("ดึก") || s.toLowerCase().includes("night"))) {
          return false;
        }
      }
      return true;
    });
  }, [preStartRecords, startDate, endDate, isAllDates, shiftFilter]);

  const filteredMaintenance = useMemo(() => {
    return maintenanceRecords.filter((r) => {
      const ymd = extractYmd(r.workingDate, r.createdAt);
      return isYmdInRange(ymd, startDate, endDate, isAllDates);
    });
  }, [maintenanceRecords, startDate, endDate, isAllDates]);

  const filteredFuel = useMemo(() => {
    return fuelRecords.filter((r) => {
      const ymd = extractYmd(r.workingDate, r.timestamp);
      return isYmdInRange(ymd, startDate, endDate, isAllDates);
    });
  }, [fuelRecords, startDate, endDate, isAllDates]);

  const filteredTires = useMemo(() => {
    return tireRecords.filter((r) => {
      const ymd = extractYmd(r.date, r.updatedAt);
      return isYmdInRange(ymd, startDate, endDate, isAllDates);
    });
  }, [tireRecords, startDate, endDate, isAllDates]);

  const filteredEvSessions = useMemo(() => {
    return evChargingSessions.filter((s) => {
      if (s.status !== "completed") return false;
      const ymd = extractYmd(s.workDate, s.startTimeIso);
      return isYmdInRange(ymd, startDate, endDate, isAllDates);
    });
  }, [evChargingSessions, startDate, endDate, isAllDates]);

  const evElectricityCostInPeriod = useMemo(() => {
    return filteredEvSessions.reduce((acc, s) => acc + (Number(s.netCostThb) || 0), 0);
  }, [filteredEvSessions]);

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

  // ============================================================================
  // 2. Aggregated Analytics Across All 6 Material Handling Pillars
  // ============================================================================

  // Pillar 1: Transport & SLA
  const transportStats = useMemo(() => {
    const activeTrips = filteredTransfers.filter((r) => r.status !== "Cancelled");
    const cancelledCount = filteredTransfers.length - activeTrips.length;
    let totalWeightKg = 0;
    let totalBundles = 0;
    let fgTrips = 0;
    let rmTrips = 0;
    let fgWeightKg = 0;
    let rmWeightKg = 0;
    let completedCount = 0;
    let inTransitCount = 0;
    let pendingCount = 0;
    let slaEvaluated = 0;
    let slaOnTime = 0;
    let slaOverdue = 0;
    let durationSum = 0;
    let durationCount = 0;

    const dailyMap = new Map<
      string,
      {
        date: string;
        trips: number;
        fgTrips: number;
        rmTrips: number;
        weightKg: number;
        bundles: number;
        slaEvaluated: number;
        slaOverdue: number;
        durationSum: number;
        durationCount: number;
      }
    >();

    const delayReasonMap = new Map<string, number>();

    activeTrips.forEach((r) => {
      const kg = getTransferWeightKg(r);
      const bundles = getTransferBundles(r);
      const isRm = isRmTransferRecord(r);
      const secs = getTransferDurationSeconds(r);
      const overdue = isTransferOverdue(r);
      const ymd = extractYmd(r.workingDate, r.createdAt) || "-";

      totalWeightKg += kg;
      totalBundles += bundles;
      if (isRm) {
        rmTrips++;
        rmWeightKg += kg;
      } else {
        fgTrips++;
        fgWeightKg += kg;
      }

      if (r.status === "Completed") completedCount++;
      else if (r.status === "In Transit") inTransitCount++;
      else if (r.status === "Pending") pendingCount++;

      if (secs !== null) {
        durationSum += secs;
        durationCount++;
      }

      const hasSlaResult = secs !== null || typeof r.isSlaOverdue === "boolean";
      if (hasSlaResult) {
        slaEvaluated++;
        if (overdue) {
          slaOverdue++;
          const reason = (r.delayReason || "").trim() || (isEn ? "Unspecified reason" : "ยังไม่ระบุสาเหตุ");
          delayReasonMap.set(reason, (delayReasonMap.get(reason) || 0) + 1);
        } else {
          slaOnTime++;
        }
      }

      const dayRow = dailyMap.get(ymd) || {
        date: ymd,
        trips: 0,
        fgTrips: 0,
        rmTrips: 0,
        weightKg: 0,
        bundles: 0,
        slaEvaluated: 0,
        slaOverdue: 0,
        durationSum: 0,
        durationCount: 0,
      };
      dayRow.trips++;
      if (isRm) dayRow.rmTrips++;
      else dayRow.fgTrips++;
      dayRow.weightKg += kg;
      dayRow.bundles += bundles;
      if (hasSlaResult) {
        dayRow.slaEvaluated++;
        if (overdue) dayRow.slaOverdue++;
      }
      if (secs !== null) {
        dayRow.durationSum += secs;
        dayRow.durationCount++;
      }
      dailyMap.set(ymd, dayRow);
    });

    const dailyRows = Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date));
    const delayReasons = Array.from(delayReasonMap.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);

    const slaRate = slaEvaluated > 0 ? (slaOnTime / slaEvaluated) * 100 : null;
    const avgDurationSec = durationCount > 0 ? durationSum / durationCount : null;

    return {
      totalTrips: activeTrips.length,
      cancelledCount,
      totalWeightTon: totalWeightKg / 1000,
      fgWeightTon: fgWeightKg / 1000,
      rmWeightTon: rmWeightKg / 1000,
      totalBundles,
      fgTrips,
      rmTrips,
      completedCount,
      inTransitCount,
      pendingCount,
      slaEvaluated,
      slaOnTime,
      slaOverdue,
      slaRate,
      avgDurationSec,
      dailyRows,
      delayReasons,
    };
  }, [filteredTransfers, isEn]);

  // Pillar 2: Fleet Readiness & Pre-Start Inspections
  const fleetAndSafetyStats = useMemo(() => {
    const activeFleet = vehicles.filter((v) => v.activeStatus !== "Inactive");
    const totalFleet = activeFleet.length;
    let available = 0;
    let inUse = 0;
    let maintenance = 0;
    let outOfService = 0;

    const byTypeMap = new Map<
      string,
      { type: string; total: number; ready: number; maintenance: number }
    >();

    activeFleet.forEach((v) => {
      const op = v.operationalStatus || (v.status === "Maintenance" ? "Maintenance" : "Available");
      if (op === "Available") available++;
      else if (op === "In Use") inUse++;
      else if (op === "Maintenance") maintenance++;
      else outOfService++;

      const typeKey = v.vehicleType || v.type || "Other";
      const row = byTypeMap.get(typeKey) || { type: typeKey, total: 0, ready: 0, maintenance: 0 };
      row.total++;
      if (op === "Available" || op === "In Use") row.ready++;
      else row.maintenance++;
      byTypeMap.set(typeKey, row);
    });

    const readyCount = available + inUse;
    const readinessRate = totalFleet > 0 ? (readyCount / totalFleet) * 100 : null;

    let passedCount = 0;
    let groundedCount = 0;
    const inspectedVehicles = new Set<string>();
    const defectMap = new Map<string, number>();

    filteredPreStarts.forEach((r) => {
      if (r.vehicleId) inspectedVehicles.add(r.vehicleId);
      if (isPreStartPassed(r)) passedCount++;
      else groundedCount++;

      (r.items || []).forEach((item) => {
        if (item.status === "Fail") {
          const label = isEn
            ? item.categoryEnglish || item.categoryThai || item.id
            : item.categoryThai || item.categoryEnglish || item.id;
          defectMap.set(label, (defectMap.get(label) || 0) + 1);
        }
      });
    });

    const preStartTotal = filteredPreStarts.length;
    const preStartPassRate = preStartTotal > 0 ? (passedCount / preStartTotal) * 100 : null;
    const topDefects = Array.from(defectMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return {
      totalFleet,
      available,
      inUse,
      readyCount,
      maintenance,
      outOfService,
      readinessRate,
      byType: Array.from(byTypeMap.values()).sort((a, b) => b.total - a.total),
      preStartTotal,
      passedCount,
      groundedCount,
      preStartPassRate,
      inspectedVehicleCount: inspectedVehicles.size,
      topDefects,
    };
  }, [vehicles, filteredPreStarts, isEn]);

  // Pillar 3: Maintenance & PM Schedules
  const maintenanceAndPmStats = useMemo(() => {
    let totalCost = 0;
    let completedCount = 0;
    let openInPeriodCount = 0;
    const categoryMap = new Map<string, { category: string; count: number; open: number; cost: number }>();
    const vehicleRepairMap = new Map<string, { vehicle: string; count: number; open: number; cost: number }>();

    filteredMaintenance.forEach((r) => {
      const cost = getMaintenanceCost(r);
      const closed = isMaintenanceClosed(r);
      totalCost += cost;
      if (closed) completedCount++;
      else openInPeriodCount++;

      const cat = (r.repairType || "").trim() || (isEn ? "Other" : "อื่นๆ");
      const cRow = categoryMap.get(cat) || { category: cat, count: 0, open: 0, cost: 0 };
      cRow.count++;
      if (!closed) cRow.open++;
      cRow.cost += cost;
      categoryMap.set(cat, cRow);

      const veh = (r.vehicleNumber || r.vehicleId || "-").trim();
      const vRow = vehicleRepairMap.get(veh) || { vehicle: veh, count: 0, open: 0, cost: 0 };
      vRow.count++;
      if (!closed) vRow.open++;
      vRow.cost += cost;
      vehicleRepairMap.set(veh, vRow);
    });

    // Current backlog across all time (open work orders right now)
    const currentOpenBacklog = maintenanceRecords.filter((r) => !isMaintenanceClosed(r)).length;

    // Active PM schedules health
    const activePm = pmSchedules.filter((p) => p.scheduleStatus !== "Paused");
    const pmItems = activePm.map((p) => {
      const daysUntilDue = p.nextPmDate ? diffDaysFromToday(p.nextPmDate, todayYmd) : null;
      const warnDays = typeof p.warningDaysBefore === "number" ? p.warningDaysBefore : 7;
      const mileageOverdue =
        typeof p.targetMileageKm === "number" &&
        typeof p.currentMileageKm === "number" &&
        p.targetMileageKm > 0 &&
        p.currentMileageKm >= p.targetMileageKm;

      let health: "overdue" | "due_soon" | "ok" = "ok";
      if ((daysUntilDue !== null && daysUntilDue < 0) || mileageOverdue) {
        health = "overdue";
      } else if (daysUntilDue !== null && daysUntilDue <= warnDays) {
        health = "due_soon";
      }

      return {
        record: p,
        daysUntilDue,
        health,
      };
    });

    const pmOverdueCount = pmItems.filter((i) => i.health === "overdue").length;
    const pmDueSoonCount = pmItems.filter((i) => i.health === "due_soon").length;
    const pmOnTrackCount = pmItems.filter((i) => i.health === "ok").length;

    let pmCompletedInPeriod = 0;
    let pmCostInPeriod = 0;
    pmSchedules.forEach((p) => {
      (p.history || []).forEach((h) => {
        const ymd = extractYmd(h.completedDate, h.recordedAt);
        if (isYmdInRange(ymd, startDate, endDate, isAllDates)) {
          pmCompletedInPeriod++;
          pmCostInPeriod += typeof h.cost === "number" && !isNaN(h.cost) ? h.cost : 0;
        }
      });
    });

    const pmAttentionList = pmItems
      .filter((i) => i.health === "overdue" || i.health === "due_soon")
      .sort((a, b) => (a.daysUntilDue ?? 9999) - (b.daysUntilDue ?? 9999));

    return {
      totalJobsInPeriod: filteredMaintenance.length,
      completedCount,
      openInPeriodCount,
      currentOpenBacklog,
      totalCost,
      pmCostInPeriod,
      categories: Array.from(categoryMap.values()).sort((a, b) => b.count - a.count || b.cost - a.cost),
      byVehicle: Array.from(vehicleRepairMap.values()).sort((a, b) => b.count - a.count || b.cost - a.cost),
      activePmTotal: activePm.length,
      pmOverdueCount,
      pmDueSoonCount,
      pmOnTrackCount,
      pmCompletedInPeriod,
      pmAttentionList,
    };
  }, [filteredMaintenance, maintenanceRecords, pmSchedules, todayYmd, startDate, endDate, isAllDates, isEn]);

  // Pillar 4: Fuel Consumption & Stock
  const fuelStats = useMemo(() => {
    let outboundLiters = 0;
    let dieselOut = 0;
    let gasolineOut = 0;
    let inboundLiters = 0;
    let outboundCost = 0;
    let outboundTxCount = 0;

    const vehicleMap = new Map<
      string,
      { vehicle: string; dieselLiters: number; gasolineLiters: number; totalLiters: number; txCount: number; cost: number }
    >();

    filteredFuel.forEach((r) => {
      const qty = Math.max(0, Number(r.qty) || 0);
      const cost = getFuelCost(r);
      const isOut = isFuelOutbound(r);
      const isDiesel = isFuelDiesel(r);

      if (isOut) {
        outboundLiters += qty;
        outboundCost += cost;
        outboundTxCount++;
        if (isDiesel) dieselOut += qty;
        else gasolineOut += qty;

        const veh = (r.referenceSource || "").trim() || (isEn ? "Unassigned" : "ไม่ระบุรถ");
        const row = vehicleMap.get(veh) || {
          vehicle: veh,
          dieselLiters: 0,
          gasolineLiters: 0,
          totalLiters: 0,
          txCount: 0,
          cost: 0,
        };
        if (isDiesel) row.dieselLiters += qty;
        else row.gasolineLiters += qty;
        row.totalLiters += qty;
        row.txCount++;
        row.cost += cost;
        vehicleMap.set(veh, row);
      } else {
        inboundLiters += qty;
      }
    });

    // Current net stock across all historical fuel records
    let dieselBalance = 0;
    let gasolineBalance = 0;
    fuelRecords.forEach((r) => {
      const qty = Math.max(0, Number(r.qty) || 0);
      const delta = isFuelOutbound(r) ? -qty : qty;
      if (isFuelDiesel(r)) dieselBalance += delta;
      else gasolineBalance += delta;
    });

    return {
      outboundLiters,
      dieselOut,
      gasolineOut,
      inboundLiters,
      outboundCost,
      outboundTxCount,
      dieselBalance: Math.max(0, dieselBalance),
      gasolineBalance: Math.max(0, gasolineBalance),
      totalBalance: Math.max(0, dieselBalance) + Math.max(0, gasolineBalance),
      byVehicle: Array.from(vehicleMap.values()).sort((a, b) => b.totalLiters - a.totalLiters),
    };
  }, [filteredFuel, fuelRecords, isEn]);

  // Pillar 5: Tire Replacement & Stock Balance
  const tireStats = useMemo(() => {
    let outboundQty = 0;
    let inboundQty = 0;
    let outboundCost = 0;
    let inboundCost = 0;

    const vehicleMap = new Map<string, { vehicle: string; qty: number; cost: number; sizes: Set<string> }>();
    const sizeOutMap = new Map<string, { size: string; outboundQty: number; outboundCost: number }>();

    filteredTires.forEach((r) => {
      const qty = Math.max(0, Number(r.qty) || 0);
      const cost = Math.max(0, Number(r.totalCost) || qty * (Number(r.unitCost) || 0));
      if (r.transactionType === "Outbound") {
        outboundQty += qty;
        outboundCost += cost;

        const veh = (r.vehicleNumber || r.vehicleId || "").trim() || (isEn ? "Unassigned" : "ไม่ระบุรถ");
        const vRow = vehicleMap.get(veh) || { vehicle: veh, qty: 0, cost: 0, sizes: new Set<string>() };
        vRow.qty += qty;
        vRow.cost += cost;
        if (r.tireSize) vRow.sizes.add(String(r.tireSize));
        vehicleMap.set(veh, vRow);

        const size = String(r.tireSize || (isEn ? "Unknown size" : "ไม่ระบุขนาด"));
        const sRow = sizeOutMap.get(size) || { size, outboundQty: 0, outboundCost: 0 };
        sRow.outboundQty += qty;
        sRow.outboundCost += cost;
        sizeOutMap.set(size, sRow);
      } else {
        inboundQty += qty;
        inboundCost += cost;
      }
    });

    // Current stock balance across all historical tire records
    const balanceBySizeMap = new Map<string, { size: string; inbound: number; outbound: number; balance: number }>();
    tireRecords.forEach((r) => {
      const qty = Math.max(0, Number(r.qty) || 0);
      const size = String(r.tireSize || (isEn ? "Unknown size" : "ไม่ระบุขนาด"));
      const row = balanceBySizeMap.get(size) || { size, inbound: 0, outbound: 0, balance: 0 };
      if (r.transactionType === "Inbound") {
        row.inbound += qty;
        row.balance += qty;
      } else {
        row.outbound += qty;
        row.balance -= qty;
      }
      balanceBySizeMap.set(size, row);
    });

    const stockBySize = Array.from(balanceBySizeMap.values())
      .map((s) => ({ ...s, balance: Math.max(0, s.balance) }))
      .sort((a, b) => a.balance - b.balance);

    const totalCurrentBalance = stockBySize.reduce((acc, s) => acc + s.balance, 0);

    return {
      outboundQty,
      inboundQty,
      outboundCost,
      inboundCost,
      totalCurrentBalance,
      lowStockSizes: stockBySize.filter((s) => s.balance <= 2).length,
      byVehicle: Array.from(vehicleMap.values())
        .map((v) => ({
          vehicle: v.vehicle,
          qty: v.qty,
          cost: v.cost,
          sizesText: Array.from(v.sizes).join(", "),
        }))
        .sort((a, b) => b.qty - a.qty || b.cost - a.cost),
      stockBySize,
    };
  }, [filteredTires, tireRecords, isEn]);

  // Pillar 6: Manpower, Shifts & Driver Productivity
  const manpowerStats = useMemo(() => {
    const activeMhEmployees = employees.filter(
      (e) =>
        e.employmentStatus !== "Inactive" &&
        (isMhDepartment(e.department) ||
          String(e.department || "").toLowerCase().includes("material") ||
          String(e.role || "").toLowerCase().includes("forklift") ||
          String(e.role || "").toLowerCase().includes("tractor") ||
          String(e.role || "").toLowerCase().includes("driver"))
    );

    const teamShiftMap = new Map<string, { team: string; dayDuties: number; nightDuties: number; totalDuties: number; trips: number; weightTon: number }>();
    MH_TEAMS.forEach((team) => {
      teamShiftMap.set(team, { team, dayDuties: 0, nightDuties: 0, totalDuties: 0, trips: 0, weightTon: 0 });
    });

    const driverMap = new Map<
      string,
      {
        name: string;
        dutyDays: Set<string>;
        teams: Set<string>;
        shifts: Set<string>;
        vehicles: Set<string>;
        trips: number;
        weightKg: number;
        slaEvaluated: number;
        slaOverdue: number;
      }
    >();

    const areaMap = new Map<string, number>();

    filteredDuties.forEach((d) => {
      const teamKey = d.team || (isEn ? "Unassigned" : "ไม่ระบุทีม");
      const tsRow = teamShiftMap.get(teamKey) || {
        team: teamKey,
        dayDuties: 0,
        nightDuties: 0,
        totalDuties: 0,
        trips: 0,
        weightTon: 0,
      };
      if (String(d.shift || "").includes("ดึก") || String(d.shift || "").toLowerCase().includes("night")) {
        tsRow.nightDuties++;
      } else {
        tsRow.dayDuties++;
      }
      tsRow.totalDuties++;
      teamShiftMap.set(teamKey, tsRow);

      if (d.workArea) {
        areaMap.set(d.workArea, (areaMap.get(d.workArea) || 0) + 1);
      }

      const name = (d.employeeName || "").trim();
      if (name) {
        const dr = driverMap.get(name) || {
          name,
          dutyDays: new Set<string>(),
          teams: new Set<string>(),
          shifts: new Set<string>(),
          vehicles: new Set<string>(),
          trips: 0,
          weightKg: 0,
          slaEvaluated: 0,
          slaOverdue: 0,
        };
        if (d.workingDate) dr.dutyDays.add(d.workingDate.slice(0, 10));
        if (d.team) dr.teams.add(d.team);
        if (d.shift) dr.shifts.add(d.shift);
        if (d.vehicleNumber) dr.vehicles.add(d.vehicleNumber);
        driverMap.set(name, dr);
      }
    });

    filteredTransfers
      .filter((t) => t.status !== "Cancelled")
      .forEach((t) => {
        const kg = getTransferWeightKg(t);
        const teamKey = t.team || (isEn ? "Unassigned" : "ไม่ระบุทีม");
        const tsRow = teamShiftMap.get(teamKey) || {
          team: teamKey,
          dayDuties: 0,
          nightDuties: 0,
          totalDuties: 0,
          trips: 0,
          weightTon: 0,
        };
        tsRow.trips++;
        tsRow.weightTon += kg / 1000;
        teamShiftMap.set(teamKey, tsRow);

        const name = (t.driverName || "").trim();
        if (name) {
          const dr = driverMap.get(name) || {
            name,
            dutyDays: new Set<string>(),
            teams: new Set<string>(),
            shifts: new Set<string>(),
            vehicles: new Set<string>(),
            trips: 0,
            weightKg: 0,
            slaEvaluated: 0,
            slaOverdue: 0,
          };
          dr.trips++;
          dr.weightKg += kg;
          if (t.team) dr.teams.add(t.team);
          if (t.shift) dr.shifts.add(t.shift);
          if (t.vehicleNumber) dr.vehicles.add(t.vehicleNumber);
          const secs = getTransferDurationSeconds(t);
          if (secs !== null || typeof t.isSlaOverdue === "boolean") {
            dr.slaEvaluated++;
            if (isTransferOverdue(t)) dr.slaOverdue++;
          }
          driverMap.set(name, dr);
        }
      });

    const driverRows = Array.from(driverMap.values())
      .map((d) => ({
        name: d.name,
        dutyDays: d.dutyDays.size,
        teamText: Array.from(d.teams).join(", ") || "-",
        shiftText: Array.from(d.shifts).join(", ") || "-",
        vehiclesText: Array.from(d.vehicles).slice(0, 3).join(", ") || "-",
        trips: d.trips,
        weightTon: d.weightKg / 1000,
        slaRate: d.slaEvaluated > 0 ? ((d.slaEvaluated - d.slaOverdue) / d.slaEvaluated) * 100 : null,
      }))
      .sort((a, b) => b.trips - a.trips || b.dutyDays - a.dutyDays);

    const activeDriversInPeriod = driverRows.filter((d) => d.trips > 0 || d.dutyDays > 0).length;

    return {
      rosterCount: activeMhEmployees.length,
      totalDutySlots: filteredDuties.length,
      activeDriversInPeriod,
      teamRows: Array.from(teamShiftMap.values()).filter(
        (r) => r.totalDuties > 0 || r.trips > 0 || MH_TEAMS.includes(r.team as (typeof MH_TEAMS)[number])
      ),
      areaRows: Array.from(areaMap.entries())
        .map(([area, count]) => ({ area, count }))
        .sort((a, b) => b.count - a.count),
      driverRows,
    };
  }, [employees, filteredDuties, filteredTransfers, isEn]);

  // Combined Total Operational Cost (Maintenance + PM + Fuel + EV Electricity + Tire Replacement)
  const totalOperationalCost =
    maintenanceAndPmStats.totalCost +
    maintenanceAndPmStats.pmCostInPeriod +
    fuelStats.outboundCost +
    evElectricityCostInPeriod +
    tireStats.outboundCost;

  // Moving Cost (Baht/Ton) for the active Executive period
  const periodMovingCost = useMemo(() => {
    return computePeriodMovingCostSummary({
      vehicles,
      filteredTransfers,
      filteredMaintenance,
      pmSchedules,
      filteredFuel,
      filteredTires,
      filteredEvSessions,
      startDate,
      endDate,
      isAllDates,
    });
  }, [
    vehicles,
    filteredTransfers,
    filteredMaintenance,
    pmSchedules,
    filteredFuel,
    filteredTires,
    filteredEvSessions,
    startDate,
    endDate,
    isAllDates,
  ]);

  // 12-Month Annual Moving Cost (Baht/Ton) Summary by 4 Fleet Categories
  // Fast-path: use pre-aggregated mh_monthly_summaries (max 12 reads/year) when built
  const annualMovingSummary = useMemo(() => {
    const preAggregated = monthlySummariesByYear[movingYear];
    const hasPreAggregated =
      Array.isArray(preAggregated) &&
      preAggregated.some((d) => Boolean(d.transfers || d.movingCostByGroup));

    if (hasPreAggregated) {
      return computeAnnualMovingCostSummaryFromMonthlyDocs({
        year: movingYear,
        scope: movingScope,
        vehicles,
        monthlyDocs: preAggregated,
        evChargingSessions,
      });
    }

    const yearTransfers = annualTransfersByYear[movingYear] ?? transfers;
    return computeAnnualMovingCostSummary({
      year: movingYear,
      scope: movingScope,
      vehicles,
      transfers: yearTransfers,
      maintenanceRecords,
      pmSchedules,
      fuelRecords,
      tireRecords,
      evChargingSessions,
    });
  }, [
    monthlySummariesByYear,
    annualTransfersByYear,
    movingYear,
    transfers,
    movingScope,
    vehicles,
    maintenanceRecords,
    pmSchedules,
    fuelRecords,
    tireRecords,
    evChargingSessions,
  ]);

  // ============================================================================
  // 3. Multi-Sheet Excel (.xlsx) Export Handler
  // ============================================================================
  const handleExportExcel = useCallback(() => {
    const wb = XLSX.utils.book_new();
    const periodLabel = isAllDates
      ? isEn
        ? "All Time"
        : "ทั้งหมด"
      : `${startDate || "-"} to ${endDate || "-"}`;

    // Sheet 1: Executive Summary
    const execRows = [
      {
        Section: isEn ? "Report Period" : "ช่วงเวลารายงาน",
        Metric: periodLabel,
        Value: `${teamFilter === "all" ? (isEn ? "All Teams" : "ทุกทีม") : teamFilter} | ${shiftFilter === "all" ? (isEn ? "All Shifts" : "ทุกกะ") : shiftFilter}`,
        Notes: lastSyncedAt ? `Synced ${lastSyncedAt}` : "",
      },
      {
        Section: isEn ? "1. Transport & SLA" : "1. การขนย้าย & SLA",
        Metric: isEn ? "Total Weight (Ton) / Trips" : "น้ำหนักขนย้ายรวม (ตัน) / เที่ยว",
        Value: `${formatNumber(transportStats.totalWeightTon, 2)} t / ${transportStats.totalTrips}`,
        Notes: `FG: ${transportStats.fgTrips} | RM: ${transportStats.rmTrips} | Bundles: ${transportStats.totalBundles}`,
      },
      {
        Section: isEn ? "1. Transport & SLA" : "1. การขนย้าย & SLA",
        Metric: isEn ? "SLA <=20 min Compliance" : "อัตราตรงเวลา SLA <=20 นาที",
        Value: transportStats.slaRate !== null ? `${transportStats.slaRate.toFixed(1)}%` : "-",
        Notes: `On-time: ${transportStats.slaOnTime} | Overdue: ${transportStats.slaOverdue} | Avg: ${formatDuration(transportStats.avgDurationSec, isEn)}`,
      },
      {
        Section: isEn ? "2. Fleet & Pre-Start" : "2. ความพร้อมรถ & ตรวจเช็ค",
        Metric: isEn ? "Fleet Readiness Rate" : "อัตราความพร้อมใช้งานรถ",
        Value: fleetAndSafetyStats.readinessRate !== null ? `${fleetAndSafetyStats.readinessRate.toFixed(1)}%` : "-",
        Notes: `Ready: ${fleetAndSafetyStats.readyCount}/${fleetAndSafetyStats.totalFleet} | Maintenance: ${fleetAndSafetyStats.maintenance}`,
      },
      {
        Section: isEn ? "2. Fleet & Pre-Start" : "2. ความพร้อมรถ & ตรวจเช็ค",
        Metric: isEn ? "Pre-Start Safety Pass Rate" : "ผลตรวจเช็คก่อนใช้งานผ่าน",
        Value: fleetAndSafetyStats.preStartPassRate !== null ? `${fleetAndSafetyStats.preStartPassRate.toFixed(1)}%` : "-",
        Notes: `Passed: ${fleetAndSafetyStats.passedCount} | Grounded: ${fleetAndSafetyStats.groundedCount}`,
      },
      {
        Section: isEn ? "3. Maintenance & PM" : "3. ซ่อมบำรุง & แผน PM",
        Metric: isEn ? "Repair Work Orders / PM Overdue" : "ใบแจ้งซ่อม / แผน PM เลยกำหนด",
        Value: `${maintenanceAndPmStats.totalJobsInPeriod} jobs / ${maintenanceAndPmStats.pmOverdueCount} PM overdue`,
        Notes: `Open Backlog: ${maintenanceAndPmStats.currentOpenBacklog} | Repair Cost: ${formatCurrency(maintenanceAndPmStats.totalCost)}`,
      },
      {
        Section: isEn ? "4. Fuel Consumption" : "4. เชื้อเพลิง",
        Metric: isEn ? "Total Fuel Issued (L)" : "ปริมาณจ่ายน้ำมันรวม (ลิตร)",
        Value: `${formatNumber(fuelStats.outboundLiters, 1)} L`,
        Notes: `Diesel: ${formatNumber(fuelStats.dieselOut, 1)} L | Gasoline: ${formatNumber(fuelStats.gasolineOut, 1)} L | Cost: ${formatCurrency(fuelStats.outboundCost)}`,
      },
      {
        Section: isEn ? "5. Tire Stock" : "5. สต๊อกยาง",
        Metric: isEn ? "Tires Replaced / Cost" : "ยางเบิกเปลี่ยน (เส้น) / มูลค่า",
        Value: `${tireStats.outboundQty} pcs / ${formatCurrency(tireStats.outboundCost)}`,
        Notes: `Current Total Stock: ${tireStats.totalCurrentBalance} pcs`,
      },
      {
        Section: isEn ? "6. Manpower & Shifts" : "6. กำลังพล & กะงาน",
        Metric: isEn ? "Duty Assignments / Active Drivers" : "จัดเวรปฏิบัติงาน / พนักงานที่ปฏิบัติงาน",
        Value: `${manpowerStats.totalDutySlots} slots / ${manpowerStats.activeDriversInPeriod} drivers`,
        Notes: `Fleet Roster: ${manpowerStats.rosterCount}`,
      },
      {
        Section: isEn ? "7. Moving Cost (THB/Ton)" : "7. ต้นทุน Moving (บาท/ตัน)",
        Metric: isEn ? "Moving Cost per Ton (Active Period)" : "ค่าใช้จ่าย Moving ต่อตัน (ช่วงที่เลือก)",
        Value:
          periodMovingCost.totalCostPerTon !== null
            ? `${formatNumber(periodMovingCost.totalCostPerTon, 2)} THB/Ton`
            : "-",
        Notes: `Total Cost: ${formatCurrency(periodMovingCost.totalCost)} | Weight: ${formatNumber(periodMovingCost.totalTon, 2)} t | TT+SC: ${periodMovingCost.groups.tt_sc.costPerTon !== null ? formatNumber(periodMovingCost.groups.tt_sc.costPerTon, 2) : "-"} | FL: ${periodMovingCost.groups.fl.costPerTon !== null ? formatNumber(periodMovingCost.groups.fl.costPerTon, 2) : "-"} | TTL: ${periodMovingCost.groups.ttl.costPerTon !== null ? formatNumber(periodMovingCost.groups.ttl.costPerTon, 2) : "-"} | TTEV: Reserved`,
      },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(execRows), "Executive_Summary");

    // Sheet 2: Daily Transport & SLA
    const dailySheetRows = transportStats.dailyRows.map((d) => ({
      Date: d.date,
      Total_Trips: d.trips,
      FG_Trips: d.fgTrips,
      RM_Trips: d.rmTrips,
      Weight_Ton: Number((d.weightKg / 1000).toFixed(2)),
      Bundles: d.bundles,
      SLA_OnTime_Pct:
        d.slaEvaluated > 0
          ? Number((((d.slaEvaluated - d.slaOverdue) / d.slaEvaluated) * 100).toFixed(1))
          : "-",
      SLA_Overdue: d.slaOverdue,
      Avg_Duration_Min:
        d.durationCount > 0 ? Number((d.durationSum / d.durationCount / 60).toFixed(1)) : "-",
    }));
    if (dailySheetRows.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dailySheetRows), "Transport_Daily");
    }

    // Sheet 3: Maintenance & PM
    const maintSheetRows = maintenanceAndPmStats.categories.map((c) => ({
      Repair_Category: c.category,
      Total_Work_Orders: c.count,
      Open_Work_Orders: c.open,
      Total_Cost_THB: Math.round(c.cost),
    }));
    if (maintSheetRows.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(maintSheetRows), "Maintenance_Summary");
    }

    // Sheet 4: Fuel by Vehicle
    const fuelSheetRows = fuelStats.byVehicle.map((f) => ({
      Vehicle: f.vehicle,
      Diesel_Liters: Number(f.dieselLiters.toFixed(1)),
      Gasoline_Liters: Number(f.gasolineLiters.toFixed(1)),
      Total_Liters: Number(f.totalLiters.toFixed(1)),
      Refill_Count: f.txCount,
      Cost_THB: Math.round(f.cost),
    }));
    if (fuelSheetRows.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(fuelSheetRows), "Fuel_By_Vehicle");
    }

    // Sheet 5: Driver & Shift Summary
    const driverSheetRows = manpowerStats.driverRows.map((d) => ({
      Driver: d.name,
      Team: d.teamText,
      Shift: d.shiftText,
      Duty_Days: d.dutyDays,
      Trips: d.trips,
      Weight_Ton: Number(d.weightTon.toFixed(2)),
      SLA_OnTime_Pct: d.slaRate !== null ? Number(d.slaRate.toFixed(1)) : "-",
    }));
    if (driverSheetRows.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(driverSheetRows), "Manpower_Drivers");
    }

    // Sheet 6: Monthly Moving Cost (12 Months - Baht/Ton + MoM Variance)
    const monthlyMovingRows = annualMovingSummary.months.map((m, idx) => {
      const prevRow = idx > 0 ? annualMovingSummary.months[idx - 1] : null;
      const prevRate = prevRow ? prevRow.totalCostPerTon : null;
      const currRate = m.totalCostPerTon;
      const diffRate =
        prevRate !== null && currRate !== null ? Number((currRate - prevRate).toFixed(2)) : "-";
      const pctRate =
        prevRate !== null && prevRate > 0 && currRate !== null
          ? Number((((currRate - prevRate) / prevRate) * 100).toFixed(1))
          : "-";

      return {
        Month: isEn ? `${m.enShort} ${annualMovingSummary.year}` : `${m.thShort} ${annualMovingSummary.year + 543}`,
        Scope: movingScope.toUpperCase(),
        Moving_Weight_Ton: Number(m.scopedTon.toFixed(2)),
        Repair_Cost_THB: Math.round(m.totalRepairCost),
        PM_Cost_THB: Math.round(m.totalPmCost),
        Repair_Plus_PM_THB: Math.round(m.totalRepairPmCost),
        Fuel_Cost_THB: Math.round(m.totalFuelCost),
        Tire_Cost_THB: Math.round(m.totalTireCost),
        Total_Moving_Cost_THB: Math.round(m.totalCost),
        TT_SC_Baht_Per_Ton:
          m.groups.tt_sc.costPerTon !== null ? Number(m.groups.tt_sc.costPerTon.toFixed(2)) : "-",
        TTEV_Status: isEn ? "Reserved (Pending EV System)" : "เว้นไว้ก่อน (รอระบบค่าไฟฟ้า)",
        FL_Baht_Per_Ton:
          m.groups.fl.costPerTon !== null ? Number(m.groups.fl.costPerTon.toFixed(2)) : "-",
        TTL_Baht_Per_Ton:
          m.groups.ttl.costPerTon !== null ? Number(m.groups.ttl.costPerTon.toFixed(2)) : "-",
        Total_Baht_Per_Ton:
          m.totalCostPerTon !== null ? Number(m.totalCostPerTon.toFixed(2)) : "-",
        vs_Prev_Month_Baht_Per_Ton: diffRate,
        vs_Prev_Month_Change_Pct: pctRate,
      };
    });
    monthlyMovingRows.push({
      Month: isEn ? `Annual Total ${annualMovingSummary.year}` : `รวม/เฉลี่ยทั้งปี ${annualMovingSummary.year + 543}`,
      Scope: movingScope.toUpperCase(),
      Moving_Weight_Ton: Number(annualMovingSummary.annual.scopedTon.toFixed(2)),
      Repair_Cost_THB: Math.round(annualMovingSummary.annual.totalRepairCost),
      PM_Cost_THB: Math.round(annualMovingSummary.annual.totalPmCost),
      Repair_Plus_PM_THB: Math.round(annualMovingSummary.annual.totalRepairPmCost),
      Fuel_Cost_THB: Math.round(annualMovingSummary.annual.totalFuelCost),
      Tire_Cost_THB: Math.round(annualMovingSummary.annual.totalTireCost),
      Total_Moving_Cost_THB: Math.round(annualMovingSummary.annual.totalCost),
      TT_SC_Baht_Per_Ton:
        annualMovingSummary.annual.groups.tt_sc.costPerTon !== null
          ? Number(annualMovingSummary.annual.groups.tt_sc.costPerTon.toFixed(2))
          : "-",
      TTEV_Status: isEn ? "Reserved (Pending EV System)" : "เว้นไว้ก่อน (รอระบบค่าไฟฟ้า)",
      FL_Baht_Per_Ton:
        annualMovingSummary.annual.groups.fl.costPerTon !== null
          ? Number(annualMovingSummary.annual.groups.fl.costPerTon.toFixed(2))
          : "-",
      TTL_Baht_Per_Ton:
        annualMovingSummary.annual.groups.ttl.costPerTon !== null
          ? Number(annualMovingSummary.annual.groups.ttl.costPerTon.toFixed(2))
          : "-",
      Total_Baht_Per_Ton:
        annualMovingSummary.annual.totalCostPerTon !== null
          ? Number(annualMovingSummary.annual.totalCostPerTon.toFixed(2))
          : "-",
      vs_Prev_Month_Baht_Per_Ton: "-",
      vs_Prev_Month_Change_Pct: "-",
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(monthlyMovingRows),
      "Monthly_Moving_Cost"
    );

    // Sheet 7: Moving Cost Breakdown by 4 Vehicle Groups (Selected Focus Period)
    const focusObj =
      movingMonth === "all"
        ? annualMovingSummary.annual
        : annualMovingSummary.months.find((m) => m.monthIndex === movingMonth) ||
          annualMovingSummary.annual;
    const groupIdsToExport = [...MOVING_GROUP_ORDER];
    if ((focusObj.groups.unassigned?.totalCost || 0) > 0) {
      groupIdsToExport.push("unassigned");
    }
    const vehicleGroupRows = groupIdsToExport.map((gid) => {
      const b = focusObj.groups[gid];
      const meta = getMovingGroupDisplayMeta(gid, annualMovingSummary.fleetCounts, isEn);
      if (b.isReservedPlaceholder) {
        return {
          Vehicle_Group: meta.name,
          Repair_Plus_PM_THB: "-",
          Fuel_THB: "-",
          Tires_THB: "-",
          Total_Cost_THB: "-",
          Share_Pct: "-",
          Moving_Weight_Ton: Number(focusObj.scopedTon.toFixed(2)),
          Baht_Per_Ton: "-",
          Notes: isEn ? "Reserved pending EV energy module" : "เว้นไว้ก่อน รอสร้างระบบค่าไฟฟ้าเพิ่ม",
        };
      }
      return {
        Vehicle_Group: meta.name,
        Repair_Plus_PM_THB: Math.round(b.repairPmCost),
        Fuel_THB: Math.round(b.fuelCost),
        Tires_THB: Math.round(b.tireCost),
        Total_Cost_THB: Math.round(b.totalCost),
        Share_Pct: Number(b.sharePct.toFixed(1)),
        Moving_Weight_Ton: Number(focusObj.scopedTon.toFixed(2)),
        Baht_Per_Ton: b.costPerTon !== null ? Number(b.costPerTon.toFixed(2)) : "-",
        Notes: "",
      };
    });
    vehicleGroupRows.push({
      Vehicle_Group: isEn ? "Total Moving Cost" : "รวมค่าใช้จ่าย Moving ทั้งหมด",
      Repair_Plus_PM_THB: Math.round(focusObj.totalRepairPmCost),
      Fuel_THB: Math.round(focusObj.totalFuelCost),
      Tires_THB: Math.round(focusObj.totalTireCost),
      Total_Cost_THB: Math.round(focusObj.totalCost),
      Share_Pct: focusObj.totalCost > 0 ? 100 : 0,
      Moving_Weight_Ton: Number(focusObj.scopedTon.toFixed(2)),
      Baht_Per_Ton:
        focusObj.totalCostPerTon !== null ? Number(focusObj.totalCostPerTon.toFixed(2)) : "-",
      Notes: `Year ${annualMovingSummary.year} | Scope ${movingScope.toUpperCase()}`,
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(vehicleGroupRows),
      "Cost_By_Vehicle_Group"
    );

    const fileDate = getLocalDateYmd();
    XLSX.writeFile(wb, `Material_Handling_Report_${fileDate}.xlsx`);
  }, [
    isAllDates,
    isEn,
    startDate,
    endDate,
    teamFilter,
    shiftFilter,
    lastSyncedAt,
    transportStats,
    fleetAndSafetyStats,
    maintenanceAndPmStats,
    fuelStats,
    tireStats,
    manpowerStats,
    periodMovingCost,
    annualMovingSummary,
    movingScope,
    movingMonth,
  ]);

  // Portal header actions into App's #page-heading-actions container
  const headerActionsNode = (
    <div className="flex flex-wrap items-center gap-2">
      <MhSyncBufferBadge isEn={isEn} />
      <button
        type="button"
        onClick={() => setIsQuotaModalOpen(true)}
        className={FIORI_BTN_GHOST}
        title={
          isEn
            ? "Manage Daily Buckets, Legacy Migration & Monthly Summaries"
            : "จัดการ Daily Bucket, ย้ายข้อมูลเก่า และสร้างสรุปรายเดือน (ประหยัดโควต้า)"
        }
      >
        <Database size={14} className="shrink-0" />
        <span>{isEn ? "Daily Bucket" : "จัดการ Daily Bucket"}</span>
      </button>
      <button
        type="button"
        onClick={handleExportExcel}
        disabled={isLoading}
        className={FIORI_BTN_GHOST}
        title={isEn ? "Export multi-sheet Excel report" : "ส่งออกรายงานไฟล์ Excel (.xlsx)"}
      >
        <FileSpreadsheet size={14} className="shrink-0" />
        <span>{isEn ? "Export Excel" : "ส่งออก Excel"}</span>
      </button>
      <button
        type="button"
        onClick={() => void loadAllDatasets(true)}
        disabled={isRefreshing || isLoading}
        className={FIORI_BTN_EMPHASIZED}
      >
        <RefreshCw size={14} className={isRefreshing ? "animate-spin shrink-0" : "shrink-0"} />
        <span>{isEn ? "Refresh Data" : "ดึงข้อมูลล่าสุด"}</span>
      </button>
    </div>
  );

  // Executive 6-pillar scorecard rows
  const scorecardRows = useMemo(() => {
    return [
      {
        id: "transport",
        module: isEn ? "1. Transport Operations & SLA" : "1. การปฏิบัติการขนย้าย & มาตรฐาน SLA",
        source: "mh_transfers",
        primaryMetric: `${formatNumber(transportStats.totalWeightTon, 2)} ${isEn ? "t" : "ตัน"} · ${formatNumber(transportStats.totalTrips)} ${isEn ? "trips" : "เที่ยว"}`,
        secondaryMetric:
          transportStats.slaRate !== null
            ? `SLA ${transportStats.slaRate.toFixed(1)}% (${transportStats.slaOverdue} ${isEn ? "overdue" : "เกินเวลา"})`
            : isEn
            ? "No SLA timing data"
            : "ยังไม่มีข้อมูลจับเวลา SLA",
        status:
          transportStats.slaRate === null
            ? "neutral"
            : transportStats.slaRate >= 90
            ? "good"
            : transportStats.slaRate >= 75
            ? "warn"
            : "critical",
        targetTab: "transport" as ReportTab,
      },
      {
        id: "fleet",
        module: isEn ? "2. Fleet Readiness & Availability" : "2. ความพร้อมใช้งานยานพาหนะ",
        source: "vehicles",
        primaryMetric:
          fleetAndSafetyStats.readinessRate !== null
            ? `${fleetAndSafetyStats.readinessRate.toFixed(1)}% (${fleetAndSafetyStats.readyCount}/${fleetAndSafetyStats.totalFleet})`
            : "-",
        secondaryMetric: isEn
          ? `Available ${fleetAndSafetyStats.available} · In Use ${fleetAndSafetyStats.inUse} · Maint. ${fleetAndSafetyStats.maintenance}`
          : `ว่าง ${fleetAndSafetyStats.available} · ใช้งาน ${fleetAndSafetyStats.inUse} · ซ่อมบำรุง ${fleetAndSafetyStats.maintenance}`,
        status:
          fleetAndSafetyStats.readinessRate === null
            ? "neutral"
            : fleetAndSafetyStats.readinessRate >= 85
            ? "good"
            : fleetAndSafetyStats.readinessRate >= 70
            ? "warn"
            : "critical",
        targetTab: "fleet_maint" as ReportTab,
      },
      {
        id: "prestart",
        module: isEn ? "3. Daily Pre-Start Safety Inspection" : "3. การตรวจเช็คสภาพรถก่อนใช้งาน",
        source: "mh_prestart_inspections",
        primaryMetric:
          fleetAndSafetyStats.preStartPassRate !== null
            ? `${fleetAndSafetyStats.preStartPassRate.toFixed(1)}% (${fleetAndSafetyStats.preStartTotal} ${isEn ? "checks" : "ครั้ง"})`
            : `0 ${isEn ? "checks" : "ครั้ง"}`,
        secondaryMetric: isEn
          ? `Passed ${fleetAndSafetyStats.passedCount} · Grounded ${fleetAndSafetyStats.groundedCount}`
          : `ผ่าน ${fleetAndSafetyStats.passedCount} · งดใช้ชั่วคราว ${fleetAndSafetyStats.groundedCount}`,
        status:
          fleetAndSafetyStats.preStartTotal === 0
            ? "neutral"
            : fleetAndSafetyStats.groundedCount === 0
            ? "good"
            : fleetAndSafetyStats.preStartPassRate !== null && fleetAndSafetyStats.preStartPassRate >= 90
            ? "warn"
            : "critical",
        targetTab: "fleet_maint" as ReportTab,
      },
      {
        id: "maint_pm",
        module: isEn ? "4. Maintenance & PM Schedule" : "4. ระบบแจ้งซ่อมบำรุง & กำหนดการ PM",
        source: "mh_maintenance · mh_pm_schedules",
        primaryMetric: `${maintenanceAndPmStats.totalJobsInPeriod} ${isEn ? "work orders" : "ใบงานซ่อม"} · ${formatCurrency(maintenanceAndPmStats.totalCost)}`,
        secondaryMetric: isEn
          ? `Open backlog ${maintenanceAndPmStats.currentOpenBacklog} · PM overdue ${maintenanceAndPmStats.pmOverdueCount} · Due soon ${maintenanceAndPmStats.pmDueSoonCount}`
          : `งานค้างซ่อม ${maintenanceAndPmStats.currentOpenBacklog} · PM เลยกำหนด ${maintenanceAndPmStats.pmOverdueCount} · ใกล้ถึงรอบ ${maintenanceAndPmStats.pmDueSoonCount}`,
        status:
          maintenanceAndPmStats.pmOverdueCount > 0 || maintenanceAndPmStats.currentOpenBacklog >= 5
            ? "critical"
            : maintenanceAndPmStats.pmDueSoonCount > 0 || maintenanceAndPmStats.currentOpenBacklog > 0
            ? "warn"
            : "good",
        targetTab: "fleet_maint" as ReportTab,
      },
      {
        id: "fuel_tire",
        module: isEn ? "5. Fuel Consumption & Tire Stock" : "5. การใช้น้ำมันเชื้อเพลิง & สต๊อกยาง",
        source: "mh_fuel_stock · mh_tire_stock",
        primaryMetric: `${formatNumber(fuelStats.outboundLiters, 1)} ${isEn ? "L" : "ลิตร"} · ${tireStats.outboundQty} ${isEn ? "tires" : "เส้นยาง"}`,
        secondaryMetric: isEn
          ? `Fuel ${formatCurrency(fuelStats.outboundCost)} · Tires ${formatCurrency(tireStats.outboundCost)} · Low tire SKUs: ${tireStats.lowStockSizes}`
          : `ค่าน้ำมัน ${formatCurrency(fuelStats.outboundCost)} · ค่ายาง ${formatCurrency(tireStats.outboundCost)} · ยางใกล้หมด ${tireStats.lowStockSizes} ขนาด`,
        status: tireStats.lowStockSizes > 0 ? "warn" : "good",
        targetTab: "fuel_tire" as ReportTab,
      },
      {
        id: "manpower",
        module: isEn ? "6. Manpower & Shift Coverage" : "6. กำลังพล & การจัดกะปฏิบัติงาน",
        source: "mh_daily_duty · employees",
        primaryMetric: `${manpowerStats.totalDutySlots} ${isEn ? "duty slots" : "รอบจัดเวร"} · ${manpowerStats.activeDriversInPeriod} ${isEn ? "active drivers" : "คนขับปฏิบัติงาน"}`,
        secondaryMetric: isEn
          ? `Fleet roster ${manpowerStats.rosterCount} personnel`
          : `กำลังพลในบัญชีฝ่ายขนย้าย ${manpowerStats.rosterCount} คน`,
        status: manpowerStats.totalDutySlots > 0 || manpowerStats.activeDriversInPeriod > 0 ? "good" : "neutral",
        targetTab: "manpower" as ReportTab,
      },
      {
        id: "moving_cost",
        module: isEn ? "7. Moving Cost per Ton (4 Categories & Fleet)" : "7. ต้นทุน Moving ต่อตัน (4 หมวดค่าใช้จ่าย & 4 ชนิดรถ)",
        source: "mh_maintenance · mh_pm_schedules · mh_fuel_stock · mh_tire_stock ÷ mh_transfers",
        primaryMetric:
          periodMovingCost.totalCostPerTon !== null
            ? `${formatNumber(periodMovingCost.totalCostPerTon, 2)} ${isEn ? "THB/Ton" : "บาท/ตัน"} · ${formatCurrency(periodMovingCost.totalCost)}`
            : `${formatCurrency(periodMovingCost.totalCost)} (${isEn ? "No tonnage" : "ยังไม่พบน้ำหนักย้าย"})`,
        secondaryMetric: isEn
          ? `Repair ${periodMovingCost.repairCostPerTon !== null ? formatNumber(periodMovingCost.repairCostPerTon, 2) : "—"} · PM ${periodMovingCost.pmCostPerTon !== null ? formatNumber(periodMovingCost.pmCostPerTon, 2) : "—"} · Fuel ${periodMovingCost.fuelCostPerTon !== null ? formatNumber(periodMovingCost.fuelCostPerTon, 2) : "—"} · Tires ${periodMovingCost.tireCostPerTon !== null ? formatNumber(periodMovingCost.tireCostPerTon, 2) : "—"} THB/t | TT+SC ${periodMovingCost.groups.tt_sc.costPerTon !== null ? formatNumber(periodMovingCost.groups.tt_sc.costPerTon, 2) : "—"} · FL ${periodMovingCost.groups.fl.costPerTon !== null ? formatNumber(periodMovingCost.groups.fl.costPerTon, 2) : "—"} · TTL ${periodMovingCost.groups.ttl.costPerTon !== null ? formatNumber(periodMovingCost.groups.ttl.costPerTon, 2) : "—"}`
          : `ซ่อม ${periodMovingCost.repairCostPerTon !== null ? formatNumber(periodMovingCost.repairCostPerTon, 2) : "—"} · PM ${periodMovingCost.pmCostPerTon !== null ? formatNumber(periodMovingCost.pmCostPerTon, 2) : "—"} · น้ำมัน ${periodMovingCost.fuelCostPerTon !== null ? formatNumber(periodMovingCost.fuelCostPerTon, 2) : "—"} · ยาง ${periodMovingCost.tireCostPerTon !== null ? formatNumber(periodMovingCost.tireCostPerTon, 2) : "—"} บ./ตัน | TT+SC ${periodMovingCost.groups.tt_sc.costPerTon !== null ? formatNumber(periodMovingCost.groups.tt_sc.costPerTon, 2) : "—"} · FL ${periodMovingCost.groups.fl.costPerTon !== null ? formatNumber(periodMovingCost.groups.fl.costPerTon, 2) : "—"} · TTL ${periodMovingCost.groups.ttl.costPerTon !== null ? formatNumber(periodMovingCost.groups.ttl.costPerTon, 2) : "—"}`,
        status: periodMovingCost.totalCostPerTon !== null ? "good" : "neutral",
        targetTab: "moving_cost" as ReportTab,
      },
    ];
  }, [
    isEn,
    transportStats,
    fleetAndSafetyStats,
    maintenanceAndPmStats,
    fuelStats,
    tireStats,
    manpowerStats,
    periodMovingCost,
  ]);

  const maxDailyTon = useMemo(() => {
    const recent = transportStats.dailyRows.slice(0, 10);
    return Math.max(0.1, ...recent.map((r) => r.weightKg / 1000));
  }, [transportStats.dailyRows]);

  const recentDailyChartRows = useMemo(() => {
    return transportStats.dailyRows.slice(0, 10).reverse();
  }, [transportStats.dailyRows]);

  const periodSummaryText = isAllDates
    ? isEn
      ? "All recorded dates"
      : "ข้อมูลทั้งหมดทุกช่วงเวลา"
    : `${startDate || "-"} – ${endDate || "-"}`;

  const renderStatusIndicator = (status: string) => {
    if (status === "good") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#107E3E] dark:text-[#4ADE80]">
          <CheckCircle2 size={14} className="shrink-0" />
          <span>{isEn ? "On Target" : "ปกติ / ตามเป้า"}</span>
        </span>
      );
    }
    if (status === "warn") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#C66900] dark:text-[#FBBF24]">
          <AlertTriangle size={14} className="shrink-0" />
          <span>{isEn ? "Monitor" : "เฝ้าระวัง"}</span>
        </span>
      );
    }
    if (status === "critical") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#BB0000] dark:text-[#F87171]">
          <XCircle size={14} className="shrink-0" />
          <span>{isEn ? "Action Needed" : "ต้องติดตาม"}</span>
        </span>
      );
    }
    return (
      <span className="text-[12px] font-medium text-[#6A7B8C] dark:text-[#8DA2BA]">
        {isEn ? "No Data" : "ยังไม่มีข้อมูล"}
      </span>
    );
  };

  return (
    <div className="ts-fiori-page space-y-3 pb-6">
      {headingActionsEl ? createPortal(headerActionsNode, headingActionsEl) : null}

      {/* Fallback Header Actions if Portal Container Not Present */}
      {!headingActionsEl && (
        <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
          {headerActionsNode}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. SAP Fiori Filter Bar (Matched with Transport Operations)           */}
      {/* ===================================================================== */}
      <section className={`${FIORI_PANEL} print:hidden`}>
        <div className="p-3 sm:p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-2.5">
            {/* Date Preset Segmented Control */}
            <div className="flex flex-col">
              <span className={FIORI_LABEL}>{isEn ? "Report Period" : "ช่วงเวลารายงาน"}</span>
              <div className={FIORI_SEGMENT_GROUP} role="group" aria-label="Report period">
                {(
                  [
                    { id: "today", label: isEn ? "Today" : "วันนี้" },
                    { id: "last7", label: isEn ? "Last 7 Days" : "7 วันล่าสุด" },
                    { id: "thisMonth", label: isEn ? "This Month" : "เดือนนี้" },
                    { id: "thisQuarter", label: isEn ? "Quarter" : "ไตรมาสนี้" },
                    { id: "all", label: isEn ? "All" : "ทั้งหมด" },
                  ] as { id: DatePreset; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => applyDatePreset(item.id)}
                    className={`${FIORI_SEGMENT_ITEM_BASE} ${
                      datePreset === item.id ? FIORI_SEGMENT_ITEM_ACTIVE : FIORI_SEGMENT_ITEM_INACTIVE
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Dates + Team + Shift + Reset */}
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="w-[142px]">
                <label className={FIORI_LABEL} htmlFor="mh-report-start">
                  {isEn ? "From Date" : "ตั้งแต่วันที่"}
                </label>
                <input
                  id="mh-report-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setDatePreset("custom");
                  }}
                  className={FIORI_CONTROL_INPUT}
                />
              </div>
              <div className="w-[142px]">
                <label className={FIORI_LABEL} htmlFor="mh-report-end">
                  {isEn ? "To Date" : "ถึงวันที่"}
                </label>
                <input
                  id="mh-report-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setDatePreset("custom");
                  }}
                  className={FIORI_CONTROL_INPUT}
                />
              </div>
              <div className="w-[126px]">
                <label className={FIORI_LABEL} htmlFor="mh-report-team">
                  {isEn ? "Team" : "ทีมปฏิบัติงาน"}
                </label>
                <select
                  id="mh-report-team"
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                  className={FIORI_CONTROL_SELECT}
                >
                  <option value="all">{isEn ? "All Teams" : "ทุกทีม"}</option>
                  {MH_TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-[126px]">
                <label className={FIORI_LABEL} htmlFor="mh-report-shift">
                  {isEn ? "Shift" : "กะทำงาน"}
                </label>
                <select
                  id="mh-report-shift"
                  value={shiftFilter}
                  onChange={(e) => setShiftFilter(e.target.value)}
                  className={FIORI_CONTROL_SELECT}
                >
                  <option value="all">{isEn ? "All Shifts" : "ทุกกะ"}</option>
                  {MH_SHIFTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleResetFilters}
                className={FIORI_BTN_SECONDARY}
                title={isEn ? "Reset filters" : "รีเซ็ตตัวกรอง"}
              >
                <RotateCcw size={13} className="shrink-0" />
                <span>{isEn ? "Reset" : "รีเซ็ต"}</span>
              </button>
            </div>
          </div>

          {/* Compact Period Context Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5eaee] pt-2 text-[11.5px] text-[#6a6d70] dark:border-[#1e3a5f] dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              <span>
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {isEn ? "Scope:" : "ขอบเขตข้อมูล:"}
                </strong>{" "}
                {periodSummaryText}
              </span>
              <span>
                {isEn ? "Team:" : "ทีม:"}{" "}
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {teamFilter === "all" ? (isEn ? "All" : "ทุกทีม") : teamFilter}
                </strong>
              </span>
              <span>
                {isEn ? "Shift:" : "กะ:"}{" "}
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {shiftFilter === "all" ? (isEn ? "All" : "ทุกกะ") : shiftFilter}
                </strong>
              </span>
            </div>
            {lastSyncedAt && (
              <span className="tabular-nums">
                {isEn ? `Updated ${lastSyncedAt}` : `อัปเดตล่าสุด ${lastSyncedAt}`}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Print-Only Report Header */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <h2 className="text-lg font-bold text-slate-900">
          {isEn ? "Material Handling Executive Report" : "รายงานสรุปการจัดการขนย้ายวัสดุ (Material Handling Report)"}
        </h2>
        <p className="text-xs text-slate-600 mt-1">
          {isEn ? "Period:" : "ช่วงเวลา:"} {periodSummaryText} · {isEn ? "Team:" : "ทีม:"}{" "}
          {teamFilter === "all" ? (isEn ? "All" : "ทุกทีม") : teamFilter} · {isEn ? "Shift:" : "กะ:"}{" "}
          {shiftFilter === "all" ? (isEn ? "All" : "ทุกกะ") : shiftFilter}
        </p>
      </div>

      {/* Firebase AI Shared Quota Limit Notice */}
      {isQuotaLimited && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[4px] border border-[#f5c16c] bg-[#fff8eb] px-3.5 py-2.5 text-[12px] text-[#8c4a00] dark:border-[#784910] dark:bg-[#23180a] dark:text-[#fbbf24] print:hidden">
          <div className="flex items-start gap-2">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[#c66900] dark:text-[#fbbf24]" />
            <div className="space-y-0.5 leading-snug">
              <div className="font-semibold">
                {isEn
                  ? "Firestore database reached free daily AI shared quota limit — Displaying cached & local data"
                  : "ฐานข้อมูล Firebase ถึงเพดานโควต้าอ่าน/เขียนรายวัน (AI Shared Quota Limits) — ระบบกำลังแสดงข้อมูลจากแคชในเครื่องโดยไม่ลบข้อมูลเดิม"}
              </div>
              <div className="text-[11.5px] opacity-90">
                {isEn
                  ? "Free daily quota resets automatically the next day, or move the database to pay-as-you-go billing in Firebase Console to remove restrictions immediately."
                  : "โควต้าฟรีรายวันจะรีเซ็ตอัตโนมัติในวันถัดไป หรืออัปเกรดฐานข้อมูลเป็น Pay-as-you-go (Blaze) ใน Firebase Console เพื่อปลดล็อกโควต้าทันที"}
              </div>
            </div>
          </div>
          <a
            href={FORKLIFT_FIREBASE_UPGRADE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border border-[#d69122] bg-white px-2.5 !text-[11.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 text-[#8c4a00] transition-colors hover:bg-[#fef0d6] dark:border-[#a16207] dark:bg-[#1c1306] dark:text-[#fbbf24] dark:hover:bg-[#2d1f0b]"
          >
            <span>{isEn ? "Open Firebase Console" : "จัดการโควต้าใน Firebase Console"}</span>
          </a>
        </div>
      )}

      {/* Warning Notice if Partial Fetch Failed */}
      {loadWarning && (
        <div className="flex items-center gap-2 rounded-[4px] border border-[#f5c16c] bg-[#fff8eb] px-3.5 py-2 text-[12px] font-medium text-[#8c4a00] dark:border-[#784910] dark:bg-[#23180a] dark:text-[#fbbf24]">
          <AlertTriangle size={14} className="shrink-0" />
          <span>{loadWarning}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. Executive KPI Strip (Compact 6-Column Strip Matching TransportOps) */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className="grid grid-cols-2 bg-white md:grid-cols-3 xl:grid-cols-6 dark:bg-[#111e38] [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+4)]:border-b md:[&>*:nth-child(odd)]:border-r-0 md:[&>*:not(:nth-child(3n))]:border-r md:[&>*:nth-child(-n+3)]:border-b md:[&>*:nth-child(n+4)]:border-b-0 xl:[&>*:not(:last-child)]:border-r xl:[&>*]:border-b-0">
          {/* KPI 1: Tonnage & Trips */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Transport Volume" : "ปริมาณขนย้ายรวม"}
              </span>
              <Activity size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                {isLoading ? "…" : formatNumber(transportStats.totalWeightTon, 1)}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Ton" : "ตัน"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">{formatNumber(transportStats.totalTrips)} {isEn ? "trips" : "เที่ยว"}</span>
              <span className="shrink-0">FG {transportStats.fgTrips} · RM {transportStats.rmTrips}</span>
            </div>
          </div>

          {/* KPI 2: SLA <= 20 min */}
          <div
            className={`${FIORI_KPI_CELL} ${
              transportStats.slaRate !== null && transportStats.slaRate < 75
                ? "bg-[#fff5f5] dark:bg-red-950/25"
                : ""
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "SLA ≤20m On-Time" : "ตรงเวลา SLA ≤20 น."}
              </span>
              <CheckCircle2
                size={13}
                className={
                  transportStats.slaRate !== null && transportStats.slaRate < 85
                    ? "shrink-0 text-[#c66900] dark:text-amber-400"
                    : "shrink-0 text-[#107e3e] dark:text-emerald-400"
                }
              />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`tabular-nums text-[18px] font-bold leading-tight ${
                  transportStats.slaRate === null
                    ? "text-[#1d2d3e] dark:text-white"
                    : transportStats.slaRate >= 90
                    ? "text-[#107e3e] dark:text-emerald-400"
                    : transportStats.slaRate >= 75
                    ? "text-[#c66900] dark:text-amber-400"
                    : "text-[#bb0000] dark:text-rose-400"
                }`}
              >
                {isLoading ? "…" : transportStats.slaRate !== null ? `${transportStats.slaRate.toFixed(1)}%` : "-"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">
                {isEn ? "Overdue" : "เกินเวลา"} {transportStats.slaOverdue}
              </span>
              <span className="shrink-0">
                {isEn ? "Avg" : "เฉลี่ย"} {formatDuration(transportStats.avgDurationSec, isEn)}
              </span>
            </div>
          </div>

          {/* KPI 3: Fleet Readiness */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Fleet Readiness" : "ความพร้อมรถฟลีท"}
              </span>
              <Truck size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {fleetAndSafetyStats.readinessRate !== null
                  ? `${fleetAndSafetyStats.readinessRate.toFixed(1)}%`
                  : "-"}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400 tabular-nums">
                ({fleetAndSafetyStats.readyCount}/{fleetAndSafetyStats.totalFleet})
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">
                {isEn ? "Maint." : "ซ่อม"} {fleetAndSafetyStats.maintenance}
              </span>
              <span className="shrink-0">
                {isEn ? "Pre-Start" : "ตรวจเช็ค"}{" "}
                {fleetAndSafetyStats.preStartPassRate !== null
                  ? `${fleetAndSafetyStats.preStartPassRate.toFixed(0)}%`
                  : "-"}
              </span>
            </div>
          </div>

          {/* KPI 4: Maintenance & PM Alerts */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Repairs & PM Due" : "งานซ่อม & แผน PM"}
              </span>
              <Wrench size={13} className="shrink-0 text-[#c66900] dark:text-amber-400" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {isLoading ? "…" : maintenanceAndPmStats.totalJobsInPeriod}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isEn ? "jobs" : "ใบงาน"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] tabular-nums">
              <span className="truncate text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Backlog" : "ค้างซ่อม"} {maintenanceAndPmStats.currentOpenBacklog}
              </span>
              <span
                className={`shrink-0 ${
                  maintenanceAndPmStats.pmOverdueCount > 0
                    ? "font-semibold text-[#bb0000] dark:text-rose-400"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                PM {isEn ? "overdue" : "เลยกำหนด"} {maintenanceAndPmStats.pmOverdueCount}
              </span>
            </div>
          </div>

          {/* KPI 5: Fuel Consumption */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Fuel Issued" : "การใช้น้ำมันเชื้อเพลิง"}
              </span>
              <Fuel size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {isLoading ? "…" : formatNumber(fuelStats.outboundLiters, 0)}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isEn ? "L" : "ลิตร"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">{formatCurrency(fuelStats.outboundCost)}</span>
              <span className="shrink-0">
                {isEn ? "Bal." : "เหลือ"} {formatNumber(fuelStats.totalBalance, 0)} L
              </span>
            </div>
          </div>

          {/* KPI 6: Moving Cost & Rate per Ton (Repair + PM + Fuel + Tires) */}
          <div className={FIORI_KPI_CELL}>
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
                {isEn ? "Moving Cost (฿/Ton)" : "ต้นทุน Moving (บาท/ตัน)"}
              </span>
              <Calculator size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="tabular-nums text-[18px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                {isLoading
                  ? "…"
                  : periodMovingCost.totalCostPerTon !== null
                  ? formatNumber(periodMovingCost.totalCostPerTon, 2)
                  : "—"}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                {isEn ? "฿/t" : "บ./ตัน"}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
              <span className="truncate">{formatCurrency(periodMovingCost.totalCost)}</span>
              <button
                type="button"
                onClick={() => setActiveTab("moving_cost")}
                className="shrink-0 font-semibold text-[#087eaf] hover:underline cursor-pointer dark:text-[#38bdf8]"
              >
                {isEn ? "Monthly →" : "รายเดือน →"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. SAP Fiori Icon Tab Bar                                             */}
      {/* ===================================================================== */}
      <nav
        className="flex items-center gap-1 overflow-x-auto rounded-t-[6px] border border-[#d9e0e5] bg-white px-2 pt-1 dark:border-[#1e3a5f] dark:bg-[#111e38] print:hidden"
        aria-label="Material Handling Report Sections"
      >
        {(
          [
            {
              id: "executive",
              label: isEn ? "Executive Overview" : "ภาพรวมผู้บริหาร",
              icon: ClipboardList,
            },
            {
              id: "moving_cost",
              label: isEn ? "Monthly Moving Cost (฿/t)" : "สรุปรายเดือน (บาท/ตัน)",
              icon: Calculator,
            },
            {
              id: "transport",
              label: isEn ? "Transport & SLA" : "ผลการขนย้าย & SLA",
              icon: Activity,
            },
            {
              id: "fleet_maint",
              label: isEn ? "Fleet, Safety & Maintenance" : "รถ, ตรวจเช็ค & ซ่อม/PM",
              icon: Wrench,
            },
            {
              id: "fuel_tire",
              label: isEn ? "Fuel & Tire Stock" : "เชื้อเพลิง & สต๊อกยาง",
              icon: Fuel,
            },
            {
              id: "manpower",
              label: isEn ? "Manpower & Shifts" : "กำลังพล & กะปฏิบัติงาน",
              icon: Users,
            },
          ] as { id: ReportTab; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative inline-flex h-[36px] items-center gap-1.5 whitespace-nowrap px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer ${
                isActive
                  ? "text-[#087eaf] dark:text-[#38bdf8]"
                  : "text-[#556b82] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span>{tab.label}</span>
              {isActive && (
                <span className="absolute right-2 bottom-0 left-2 h-[2.5px] rounded-t-full bg-[#087eaf] dark:bg-[#38bdf8]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* ===================================================================== */}
      {/* TAB 1: EXECUTIVE OVERVIEW                                             */}
      {/* ===================================================================== */}
      {activeTab === "executive" && (
        <div className="space-y-3">
          {/* 4-Category Moving Cost per Ton Executive KPI Strip */}
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex items-center gap-2">
                <Calculator size={15} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <div>
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn
                      ? "Moving Cost per Ton by 4 Expense Categories (THB / Ton)"
                      : "สรุปต้นทุน Moving ต่อตัน แยกตาม 4 หมวดค่าใช้จ่าย (บาท/ตัน)"}
                  </h3>
                  <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                    {isEn
                      ? `Repair + PM + Fuel + Tires divided by period moving tonnage (${formatNumber(periodMovingCost.totalTon, 2)} t)`
                      : `ค่าซ่อม + PM + น้ำมัน + ยาง หารด้วยน้ำหนักย้ายรวมของงวด (${formatNumber(periodMovingCost.totalTon, 2)} ตัน) — ผลรวม 4 หมวดเท่ากับต้นทุนรวม`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="tabular-nums text-[13px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                  {periodMovingCost.totalCostPerTon !== null
                    ? `${isEn ? "Total" : "รวม"} ${formatNumber(periodMovingCost.totalCostPerTon, 2)} ${isEn ? "THB/t" : "บ./ตัน"}`
                    : isEn
                    ? "Total —"
                    : "รวม —"}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab("moving_cost")}
                  className={`${FIORI_BTN_COMPACT_SECONDARY} print:hidden`}
                >
                  {isEn ? "12-Month Analysis →" : "วิเคราะห์รายเดือน →"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 bg-white lg:grid-cols-4 dark:bg-[#111e38] [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0">
              {[
                {
                  id: "repair",
                  label: isEn ? "Repair / Ton" : "ค่าซ่อม (บาท/ตัน)",
                  rate: periodMovingCost.repairCostPerTon,
                  amount: periodMovingCost.totalRepairCost,
                  share: periodMovingCost.categoryShares.repairPct,
                  valueClass: "text-[#087eaf] dark:text-[#38bdf8]",
                  icon: <Wrench size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />,
                },
                {
                  id: "pm",
                  label: isEn ? "PM / Ton" : "ค่าบำรุงรักษา PM (บาท/ตัน)",
                  rate: periodMovingCost.pmCostPerTon,
                  amount: periodMovingCost.totalPmCost,
                  share: periodMovingCost.categoryShares.pmPct,
                  valueClass: "text-[#107e3e] dark:text-emerald-400",
                  icon: <CalendarClock size={13} className="shrink-0 text-[#107e3e] dark:text-emerald-400" />,
                },
                {
                  id: "fuel",
                  label: isEn ? "Fuel / Ton" : "ค่าน้ำมัน (บาท/ตัน)",
                  rate: periodMovingCost.fuelCostPerTon,
                  amount: periodMovingCost.totalFuelCost,
                  share: periodMovingCost.categoryShares.fuelPct,
                  valueClass: "text-[#c66900] dark:text-amber-400",
                  icon: <Fuel size={13} className="shrink-0 text-[#d97706] dark:text-amber-400" />,
                },
                {
                  id: "tire",
                  label: isEn ? "Tires / Ton" : "ค่ายาง (บาท/ตัน)",
                  rate: periodMovingCost.tireCostPerTon,
                  amount: periodMovingCost.totalTireCost,
                  share: periodMovingCost.categoryShares.tirePct,
                  valueClass: "text-[#6d28d9] dark:text-violet-400",
                  icon: <Disc size={13} className="shrink-0 text-[#6d28d9] dark:text-violet-400" />,
                },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveTab("moving_cost")}
                  className={`${FIORI_KPI_CELL} text-left cursor-pointer hover:bg-[#f7f9fb] dark:hover:bg-[#152b4f]/60`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#556b82] dark:text-slate-300">
                      {cat.label}
                    </span>
                    {cat.icon}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className={`tabular-nums text-[18px] font-bold leading-tight ${cat.valueClass}`}>
                      {cat.rate !== null ? formatNumber(cat.rate, 2) : "—"}
                    </span>
                    <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                      {isEn ? "THB/t" : "บ./ตัน"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                    <span className="truncate">{formatCurrency(cat.amount)}</span>
                    <span className="shrink-0 font-semibold">
                      {periodMovingCost.totalCost > 0 ? `${cat.share.toFixed(1)}%` : "—"}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Cross-Module Operational Scorecard */}
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <div>
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                  {isEn
                    ? "Material Handling 7-Pillar Operational Scorecard"
                    : "ตารางสรุปดัชนีชี้วัด 7 หมวดหลักระบบการจัดการขนย้ายวัสดุ"}
                </h3>
                <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                  {isEn
                    ? "Consolidated live metrics across transport, fleet readiness, pre-start safety, maintenance/PM, fuel/tires, manpower, and Moving Cost (THB/Ton)."
                    : "รวบรวมข้อมูลจริงจากทุกโมดูลในระบบขนย้ายวัสดุ พร้อมสรุปต้นทุน Moving (บาท/ตัน) ในหน้าเดียว"}
                </p>
              </div>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400 tabular-nums">
                {periodSummaryText}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="ts-left">{isEn ? "Operational Pillar" : "หมวดข้อมูลรายงาน"}</th>
                    <th className="ts-left">{isEn ? "Primary Result" : "ตัวชี้วัดหลัก"}</th>
                    <th className="ts-left">{isEn ? "Key Breakdown" : "รายละเอียดสำคัญ"}</th>
                    <th className="ts-center">{isEn ? "Status" : "สถานะ"}</th>
                    <th className="ts-right print:hidden">{isEn ? "Detail" : "เจาะลึก"}</th>
                  </tr>
                </thead>
                <tbody>
                  {scorecardRows.map((row) => (
                    <tr key={row.id}>
                      <td className="ts-left font-semibold">{row.module}</td>
                      <td className="ts-left font-bold tabular-nums">{row.primaryMetric}</td>
                      <td className="ts-left ts-wrap text-[12px] text-[#556b82] dark:text-[#A3B8D0] tabular-nums">
                        {row.secondaryMetric}
                      </td>
                      <td className="ts-center whitespace-nowrap">{renderStatusIndicator(row.status)}</td>
                      <td className="ts-right print:hidden">
                        <button
                          type="button"
                          onClick={() => setActiveTab(row.targetTab)}
                          className={FIORI_BTN_COMPACT_SECONDARY}
                        >
                          {isEn ? "View →" : "ดูรายละเอียด →"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Two-Column Visual Summary: Daily Tonnage Trend + Cost & Delay Breakdown */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* Daily Transport Volume Bar Chart */}
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div>
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Daily Transport Tonnage Trend" : "แนวโน้มปริมาณขนย้ายรายวัน (ตัน)"}
                  </h3>
                  <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                    {isEn ? "Up to 10 most recent active days in period" : "แสดงสูงสุด 10 วันล่าสุดที่มีการขนย้ายในช่วงเวลาที่เลือก"}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300 tabular-nums">
                  <span>FG: {formatNumber(transportStats.fgWeightTon, 1)} t</span>
                  <span>RM: {formatNumber(transportStats.rmWeightTon, 1)} t</span>
                </div>
              </div>

              <div className="p-3.5">
                {recentDailyChartRows.length === 0 ? (
                  <div className="py-8 text-center text-[12.5px] text-[#6a6d70] dark:text-slate-400">
                    {isEn ? "No transport records in selected period" : "ยังไม่มีรายการขนย้ายในช่วงเวลาที่เลือก"}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recentDailyChartRows.map((d) => {
                      const ton = d.weightKg / 1000;
                      const pct = Math.max(4, Math.min(100, (ton / maxDailyTon) * 100));
                      const slaPct =
                        d.slaEvaluated > 0
                          ? (((d.slaEvaluated - d.slaOverdue) / d.slaEvaluated) * 100).toFixed(0)
                          : null;
                      return (
                        <div key={d.date} className="grid grid-cols-[84px_1fr_114px] items-center gap-2.5">
                          <span className="tabular-nums text-[12px] font-semibold text-[#354A5F] dark:text-slate-300">
                            {d.date}
                          </span>
                          <div className="h-[18px] w-full overflow-hidden rounded-[4px] bg-[#edf1f5] dark:bg-[#1a2f52]">
                            <div
                              className="h-full rounded-[4px] bg-[#087eaf] transition-all dark:bg-[#38bdf8]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="text-right tabular-nums text-[12px]">
                            <span className="font-bold text-[#1d2d3e] dark:text-white">
                              {formatNumber(ton, 1)} t
                            </span>
                            <span className="ml-1 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                              ({d.trips}{slaPct ? ` · ${slaPct}%` : ""})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Operational Cost Structure + Top Delay Reasons */}
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div>
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Cost Structure & SLA Delay Drivers" : "โครงสร้างต้นทุนฟลีท & สาเหตุส่งเกิน SLA"}
                  </h3>
                  <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                    {isEn
                      ? "Direct fleet expenditure and top reasons for >20 min trips"
                      : "สรุปค่าใช้จ่ายหลัก 4 ด้าน และสาเหตุที่ทำให้ขนส่งเกิน 20 นาที"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums text-[12.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                    {formatCurrency(totalOperationalCost)}
                    {periodMovingCost.totalCostPerTon !== null
                      ? ` (${formatNumber(periodMovingCost.totalCostPerTon, 2)} ${isEn ? "฿/t" : "บ./ตัน"})`
                      : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("moving_cost")}
                    className={`${FIORI_BTN_COMPACT_SECONDARY} print:hidden`}
                  >
                    {isEn ? "Monthly ฿/t →" : "สรุปรายเดือน →"}
                  </button>
                </div>
              </div>

              <div className="p-3.5 space-y-3">
                {/* Cost Breakdown Bars */}
                <div className="space-y-2">
                  {[
                    {
                      label: isEn ? "Repair & Maintenance" : "ค่าซ่อมบำรุง (Fix & Flush)",
                      amount: maintenanceAndPmStats.totalCost,
                      ratePerTon: periodMovingCost.repairCostPerTon,
                      color: "bg-[#087eaf] dark:bg-[#38bdf8]",
                      rateClass: "text-[#087eaf] dark:text-[#38bdf8]",
                    },
                    {
                      label: isEn ? "Preventive Maintenance (PM)" : "ค่าบำรุงรักษาตามรอบ (PM)",
                      amount: maintenanceAndPmStats.pmCostInPeriod,
                      ratePerTon: periodMovingCost.pmCostPerTon,
                      color: "bg-[#107e3e] dark:bg-emerald-500",
                      rateClass: "text-[#107e3e] dark:text-emerald-400",
                    },
                    {
                      label: isEn ? "Fuel Consumption" : "ค่าน้ำมันเชื้อเพลิง (เบิกจ่าย)",
                      amount: fuelStats.outboundCost,
                      ratePerTon: periodMovingCost.fuelCostPerTon,
                      color: "bg-[#d97706] dark:bg-amber-500",
                      rateClass: "text-[#c66900] dark:text-amber-400",
                    },
                    {
                      label: isEn ? "Tire Replacement" : "ค่ายางโฟล์คลิฟท์ (เบิกเปลี่ยน)",
                      amount: tireStats.outboundCost,
                      ratePerTon: periodMovingCost.tireCostPerTon,
                      color: "bg-[#6d28d9] dark:bg-violet-400",
                      rateClass: "text-[#6d28d9] dark:text-violet-400",
                    },
                  ].map((item) => {
                    const share = totalOperationalCost > 0 ? (item.amount / totalOperationalCost) * 100 : 0;
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[12px]">
                          <span className="font-medium text-[#354A5F] dark:text-slate-300">{item.label}</span>
                          <span className="tabular-nums font-semibold text-[#1d2d3e] dark:text-white">
                            {formatCurrency(item.amount)}
                            {item.ratePerTon !== null && (
                              <span className={`ml-1.5 font-bold ${item.rateClass}`}>
                                · {formatNumber(item.ratePerTon, 2)} {isEn ? "฿/t" : "บ./ตัน"}
                              </span>
                            )}{" "}
                            <span className="text-[11px] font-normal text-[#6a6d70] dark:text-slate-400">
                              ({share.toFixed(1)}%)
                            </span>
                          </span>
                        </div>
                        <div className="h-[6px] w-full overflow-hidden rounded-[3px] bg-[#edf1f5] dark:bg-[#1a2f52]">
                          <div className={`h-full ${item.color}`} style={{ width: `${Math.min(100, share)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Top SLA Delay Reasons */}
                <div className="border-t border-[#e5eaee] pt-2.5 dark:border-[#1e3a5f]">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[12px] font-bold text-[#1d2d3e] dark:text-white">
                      {isEn ? "Top SLA Overdue Reasons (>20 min)" : "สาเหตุการส่งล่าช้าเกิน 20 นาทีสูงสุด"}
                    </span>
                    <span className="tabular-nums text-[11.5px] font-semibold text-[#bb0000] dark:text-rose-400">
                      {transportStats.slaOverdue} {isEn ? "trips" : "เที่ยว"}
                    </span>
                  </div>
                  {transportStats.delayReasons.length === 0 ? (
                    <p className="text-[12px] text-[#6a6d70] dark:text-slate-400">
                      {isEn ? "No SLA overdue incidents recorded in this period." : "ไม่มีรายการส่งเกินเวลา SLA ในช่วงเวลาที่เลือก"}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {transportStats.delayReasons.slice(0, 5).map((r) => (
                        <div
                          key={r.reason}
                          className="flex items-center justify-between rounded-[4px] bg-[#f7f9fb] px-2.5 py-1.5 text-[12px] dark:bg-[#0c1930]"
                        >
                          <span className="truncate pr-2 text-[#1d2d3e] dark:text-slate-200">{r.reason}</span>
                          <span className="tabular-nums font-bold text-[#bb0000] dark:text-rose-400 shrink-0">
                            {r.count} {isEn ? "trips" : "ครั้ง"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1B: MONTHLY MOVING COST (BAHT/TON BY 4 FLEET CATEGORIES)          */}
      {/* ===================================================================== */}
      {activeTab === "moving_cost" && (
        <MonthlyMovingCostTab
          summary={annualMovingSummary}
          selectedYear={movingYear}
          onChangeYear={handleChangeMovingYear}
          selectedMonth={movingMonth}
          onChangeMonth={setMovingMonth}
          movingScope={movingScope}
          onChangeScope={setMovingScope}
          isLoadingAnnualTransfers={isLoadingAnnualTransfers}
          isEn={isEn}
          onExportExcel={handleExportExcel}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 2: TRANSPORT & SLA REPORT                                         */}
      {/* ===================================================================== */}
      {activeTab === "transport" && (
        <div className="space-y-3">
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <div>
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                  {isEn ? "Daily Transport & SLA Performance Report" : "รายงานสรุปผลการขนย้ายและมาตรฐาน SLA รายวัน"}
                </h3>
                <p className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                  {isEn
                    ? "Breakdown of FG vs RM trips, tonnage, bundles, SLA compliance, and average trip cycle time."
                    : "แยกจำนวนเที่ยว FG / RM น้ำหนักรวม จำนวนมัด อัตราตรงเวลา SLA และเวลาเฉลี่ยต่อเที่ยว"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300 tabular-nums">
                <span>{isEn ? "Completed" : "เสร็จสิ้น"}: {transportStats.completedCount}</span>
                <span>{isEn ? "In Transit" : "กำลังขนย้าย"}: {transportStats.inTransitCount}</span>
                <span>{isEn ? "Cancelled" : "ยกเลิก"}: {transportStats.cancelledCount}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="ts-left">{isEn ? "Date" : "วันที่"}</th>
                    <th className="ts-right">{isEn ? "Total Trips" : "เที่ยวรวม"}</th>
                    <th className="ts-right">FG</th>
                    <th className="ts-right">RM</th>
                    <th className="ts-right">{isEn ? "Weight (Ton)" : "น้ำหนัก (ตัน)"}</th>
                    <th className="ts-right">{isEn ? "Bundles" : "จำนวนมัด"}</th>
                    <th className="ts-right">{isEn ? "SLA On-Time" : "ตรงเวลา SLA"}</th>
                    <th className="ts-right">{isEn ? "Overdue" : "เกิน 20 น."}</th>
                    <th className="ts-right">{isEn ? "Avg Duration" : "เวลาเฉลี่ย"}</th>
                  </tr>
                </thead>
                <tbody>
                  {transportStats.dailyRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="ts-center py-8 text-[#6A7B8C] dark:text-[#8DA2BA]">
                        {isEn ? "No transport data found for the selected filters." : "ไม่พบข้อมูลการขนย้ายตามเงื่อนไขที่เลือก"}
                      </td>
                    </tr>
                  ) : (
                    transportStats.dailyRows.map((d) => {
                      const slaPct =
                        d.slaEvaluated > 0
                          ? ((d.slaEvaluated - d.slaOverdue) / d.slaEvaluated) * 100
                          : null;
                      const avgSec = d.durationCount > 0 ? d.durationSum / d.durationCount : null;
                      return (
                        <tr key={d.date}>
                          <td className="ts-left font-semibold tabular-nums">{d.date}</td>
                          <td className="ts-right font-bold tabular-nums">{formatNumber(d.trips)}</td>
                          <td className="ts-right tabular-nums">{formatNumber(d.fgTrips)}</td>
                          <td className="ts-right tabular-nums">{formatNumber(d.rmTrips)}</td>
                          <td className="ts-right font-semibold tabular-nums">
                            {formatNumber(d.weightKg / 1000, 2)}
                          </td>
                          <td className="ts-right tabular-nums">{formatNumber(d.bundles)}</td>
                          <td className="ts-right tabular-nums font-semibold">
                            {slaPct !== null ? (
                              <span
                                className={
                                  slaPct >= 90
                                    ? "text-[#107E3E] dark:text-[#4ADE80]"
                                    : slaPct >= 75
                                    ? "text-[#C66900] dark:text-[#FBBF24]"
                                    : "text-[#BB0000] dark:text-[#F87171]"
                                }
                              >
                                {slaPct.toFixed(1)}%
                              </span>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="ts-right tabular-nums">
                            <span
                              className={
                                d.slaOverdue > 0
                                  ? "font-semibold text-[#BB0000] dark:text-[#F87171]"
                                  : "text-[#556B82] dark:text-[#8DA2BA]"
                              }
                            >
                              {d.slaOverdue}
                            </span>
                          </td>
                          <td className="ts-right tabular-nums">{formatDuration(avgSec, isEn)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Delay Reasons Table */}
          {transportStats.delayReasons.length > 0 && (
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                  {isEn ? "SLA Delay Reason Analysis" : "สรุปสาเหตุการส่งล่าช้าเกิน SLA (>20 นาที)"}
                </h3>
                <span className="tabular-nums text-[11.5px] font-semibold text-[#bb0000] dark:text-rose-400">
                  {transportStats.slaOverdue} {isEn ? "total overdue trips" : "เที่ยวทั้งหมด"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <th className="ts-left">{isEn ? "Delay Reason" : "สาเหตุการส่งล่าช้า"}</th>
                      <th className="ts-right">{isEn ? "Incidents" : "จำนวนครั้ง"}</th>
                      <th className="ts-right">{isEn ? "Share (%)" : "สัดส่วน (%)"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transportStats.delayReasons.map((r) => (
                      <tr key={r.reason}>
                        <td className="ts-left ts-wrap font-medium">{r.reason}</td>
                        <td className="ts-right font-bold tabular-nums">{r.count}</td>
                        <td className="ts-right tabular-nums">
                          {transportStats.slaOverdue > 0
                            ? `${((r.count / transportStats.slaOverdue) * 100).toFixed(1)}%`
                            : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: FLEET READINESS, PRE-START SAFETY, MAINTENANCE & PM            */}
      {/* ===================================================================== */}
      {activeTab === "fleet_maint" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* Fleet Readiness by Vehicle Type */}
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div className="flex items-center gap-2">
                  <Truck size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Fleet Readiness by Vehicle Type" : "ความพร้อมใช้งานแยกตามประเภทรถ"}
                  </h3>
                </div>
                <span className="tabular-nums text-[11.5px] font-semibold text-[#107e3e] dark:text-emerald-400">
                  {fleetAndSafetyStats.readyCount}/{fleetAndSafetyStats.totalFleet}{" "}
                  {isEn ? "ready" : "คันพร้อมใช้"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <th className="ts-left">{isEn ? "Vehicle Type" : "ประเภทยานพาหนะ"}</th>
                      <th className="ts-right">{isEn ? "Total" : "ทั้งหมด"}</th>
                      <th className="ts-right">{isEn ? "Ready / In Use" : "พร้อม / ใช้งาน"}</th>
                      <th className="ts-right">{isEn ? "Maint. / Down" : "ซ่อม / งดใช้"}</th>
                      <th className="ts-right">{isEn ? "Readiness %" : "ความพร้อม (%)"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleetAndSafetyStats.byType.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="ts-center py-6 text-[#6a6d70] dark:text-slate-400">
                          {isEn ? "No active vehicles registered." : "ไม่มีข้อมูลยานพาหนะในระบบ"}
                        </td>
                      </tr>
                    ) : (
                      fleetAndSafetyStats.byType.map((row) => {
                        const rate = row.total > 0 ? (row.ready / row.total) * 100 : 0;
                        return (
                          <tr key={row.type}>
                            <td className="ts-left font-semibold">{row.type}</td>
                            <td className="ts-right tabular-nums">{row.total}</td>
                            <td className="ts-right tabular-nums font-semibold text-[#107e3e] dark:text-emerald-400">
                              {row.ready}
                            </td>
                            <td className="ts-right tabular-nums">
                              <span
                                className={
                                  row.maintenance > 0
                                    ? "font-semibold text-[#c66900] dark:text-amber-400"
                                    : ""
                                }
                              >
                                {row.maintenance}
                              </span>
                            </td>
                            <td className="ts-right tabular-nums font-bold">{rate.toFixed(1)}%</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Pre-Start Safety Defects */}
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div className="flex items-center gap-2">
                  <ShieldCheck size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Pre-Start Inspection & Top Defects" : "ผลการตรวจเช็ครถประจำวัน & จุดที่พบความผิดปกติ"}
                  </h3>
                </div>
                <span className="tabular-nums text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
                  {fleetAndSafetyStats.preStartTotal} {isEn ? "inspections" : "ใบตรวจ"} ·{" "}
                  {fleetAndSafetyStats.inspectedVehicleCount} {isEn ? "vehicles" : "คัน"}
                </span>
              </div>
              <div className="p-3.5 space-y-2.5">
                <div className="grid grid-cols-3 divide-x divide-[#e5eaee] overflow-hidden rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                  <div className="px-3 py-2">
                    <div className="text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400">
                      {isEn ? "Passed" : "พร้อมใช้งาน"}
                    </div>
                    <div className="mt-0.5 tabular-nums text-[18px] font-bold leading-tight text-[#107e3e] dark:text-emerald-400">
                      {fleetAndSafetyStats.passedCount}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400">
                      {isEn ? "Grounded" : "งดใช้ชั่วคราว"}
                    </div>
                    <div className="mt-0.5 tabular-nums text-[18px] font-bold leading-tight text-[#bb0000] dark:text-rose-400">
                      {fleetAndSafetyStats.groundedCount}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400">
                      {isEn ? "Pass Rate" : "อัตราผ่าน"}
                    </div>
                    <div className="mt-0.5 tabular-nums text-[18px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                      {fleetAndSafetyStats.preStartPassRate !== null
                        ? `${fleetAndSafetyStats.preStartPassRate.toFixed(1)}%`
                        : "-"}
                    </div>
                  </div>
                </div>

                {fleetAndSafetyStats.topDefects.length === 0 ? (
                  <p className="py-2.5 text-center text-[12px] text-[#6a6d70] dark:text-slate-400">
                    {isEn ? "No failed checklist items recorded in this period." : "ไม่พบรายการจุดบกพร่องจากการตรวจเช็คในช่วงเวลาที่เลือก"}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
                      {isEn ? "Most Frequent Failed Checklist Items" : "หัวข้อตรวจเช็คที่พบความผิดปกติบ่อยที่สุด"}
                    </div>
                    {fleetAndSafetyStats.topDefects.map((d) => (
                      <div
                        key={d.category}
                        className="flex items-center justify-between rounded-[4px] bg-[#f7f9fb] px-2.5 py-1.5 text-[12px] dark:bg-[#0c1930]"
                      >
                        <span className="truncate pr-2 text-[#1d2d3e] dark:text-slate-200">{d.category}</span>
                        <span className="tabular-nums font-bold text-[#bb0000] dark:text-rose-400 shrink-0">
                          {d.count} {isEn ? "fails" : "ครั้ง"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Maintenance Summary by Repair Category & PM Attention Schedule */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div className="flex items-center gap-2">
                  <Wrench size={15} className="text-[#c66900] dark:text-amber-400" />
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Repair Jobs by Category" : "สรุปงานแจ้งซ่อมแยกตามประเภทอาการ"}
                  </h3>
                </div>
                <span className="tabular-nums text-[12px] font-bold text-[#1d2d3e] dark:text-white">
                  {formatCurrency(maintenanceAndPmStats.totalCost)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <th className="ts-left">{isEn ? "Repair Category" : "ประเภทการซ่อม"}</th>
                      <th className="ts-right">{isEn ? "Jobs" : "ใบงาน"}</th>
                      <th className="ts-right">{isEn ? "Open" : "ค้างซ่อม"}</th>
                      <th className="ts-right">{isEn ? "Cost (THB)" : "ค่าใช้จ่าย"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {maintenanceAndPmStats.categories.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="ts-center py-6 text-[#6a6d70] dark:text-slate-400">
                          {isEn ? "No repair work orders in selected period." : "ไม่มีรายการแจ้งซ่อมในช่วงเวลาที่เลือก"}
                        </td>
                      </tr>
                    ) : (
                      maintenanceAndPmStats.categories.slice(0, 12).map((c) => (
                        <tr key={c.category}>
                          <td className="ts-left font-medium">{c.category}</td>
                          <td className="ts-right font-bold tabular-nums">{c.count}</td>
                          <td className="ts-right tabular-nums">
                            <span className={c.open > 0 ? "font-semibold text-[#c66900] dark:text-amber-400" : ""}>
                              {c.open}
                            </span>
                          </td>
                          <td className="ts-right tabular-nums font-semibold">{formatCurrency(c.cost)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* PM Overdue & Due Soon */}
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div className="flex items-center gap-2">
                  <CalendarClock size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "PM Schedule Alerts (Overdue / Due Soon)" : "กำหนดการ PM ที่เลยกำหนด / ใกล้ถึงรอบ"}
                  </h3>
                </div>
                <span className="tabular-nums text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Completed in period:" : "ทำ PM แล้วในช่วง:"}{" "}
                  <strong className="text-[#107e3e] dark:text-emerald-400">
                    {maintenanceAndPmStats.pmCompletedInPeriod}
                  </strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <th className="ts-left">{isEn ? "Vehicle" : "รถ"}</th>
                      <th className="ts-left">{isEn ? "PM Program" : "รายการ PM"}</th>
                      <th className="ts-center">{isEn ? "Next Due" : "ครบกำหนด"}</th>
                      <th className="ts-right">{isEn ? "Status" : "สถานะ"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {maintenanceAndPmStats.pmAttentionList.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="ts-center py-8 text-[#107E3E] dark:text-[#4ADE80] font-medium">
                          {isEn
                            ? `All ${maintenanceAndPmStats.activePmTotal} active PM schedules are on track.`
                            : `แผน PM ทั้งหมด (${maintenanceAndPmStats.activePmTotal} รายการ) อยู่ในเกณฑ์ปกติ`}
                        </td>
                      </tr>
                    ) : (
                      maintenanceAndPmStats.pmAttentionList.slice(0, 12).map((item) => (
                        <tr key={item.record.id}>
                          <td className="ts-left font-bold whitespace-nowrap">
                            {item.record.vehicleNumber || item.record.vehicleId}
                          </td>
                          <td className="ts-left ts-wrap text-[12.5px]">
                            {item.record.pmTitle || item.record.pmCategory}
                          </td>
                          <td className="ts-center tabular-nums whitespace-nowrap">
                            {item.record.nextPmDate || "-"}
                          </td>
                          <td className="ts-right whitespace-nowrap">
                            {item.health === "overdue" ? (
                              <span className="font-semibold text-[#BB0000] dark:text-[#F87171]">
                                {isEn ? "Overdue" : "เลยกำหนด"}
                                {item.daysUntilDue !== null && item.daysUntilDue < 0
                                  ? ` (${Math.abs(item.daysUntilDue)}d)`
                                  : ""}
                              </span>
                            ) : (
                              <span className="font-semibold text-[#C66900] dark:text-[#FBBF24]">
                                {isEn ? "Due Soon" : "ใกล้ถึงรอบ"}
                                {item.daysUntilDue !== null ? ` (${item.daysUntilDue}d)` : ""}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: FUEL CONSUMPTION & TIRE STOCK                                  */}
      {/* ===================================================================== */}
      {activeTab === "fuel_tire" && (
        <div className="space-y-3">
          {/* Fuel Summary Table by Vehicle */}
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex items-center gap-2">
                <Fuel size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <div>
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Fuel Consumption by Vehicle" : "รายงานการเบิกใช้น้ำมันเชื้อเพลิงรายคัน"}
                  </h3>
                  <p className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                    {isEn
                      ? `Inbound ${formatNumber(fuelStats.inboundLiters, 1)} L · Outbound ${formatNumber(fuelStats.outboundLiters, 1)} L · Current Balance: Diesel ${formatNumber(fuelStats.dieselBalance, 1)} L / Gasoline ${formatNumber(fuelStats.gasolineBalance, 1)} L`
                      : `รับเข้า ${formatNumber(fuelStats.inboundLiters, 1)} ลิตร · เบิกออก ${formatNumber(fuelStats.outboundLiters, 1)} ลิตร · คงเหลือปัจจุบัน: ดีเซล ${formatNumber(fuelStats.dieselBalance, 1)} ล. / เบนซิน ${formatNumber(fuelStats.gasolineBalance, 1)} ล.`}
                  </p>
                </div>
              </div>
              <span className="tabular-nums text-[12.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                {formatCurrency(fuelStats.outboundCost)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="ts-left">{isEn ? "Vehicle / Reference" : "รหัสรถ / ปลายทางเบิก"}</th>
                    <th className="ts-right">{isEn ? "Diesel (L)" : "ดีเซล (ลิตร)"}</th>
                    <th className="ts-right">{isEn ? "Gasoline (L)" : "เบนซิน (ลิตร)"}</th>
                    <th className="ts-right">{isEn ? "Total (L)" : "รวม (ลิตร)"}</th>
                    <th className="ts-right">{isEn ? "Refills" : "จำนวนครั้ง"}</th>
                    <th className="ts-right">{isEn ? "Cost (THB)" : "มูลค่า (บาท)"}</th>
                  </tr>
                </thead>
                <tbody>
                  {fuelStats.byVehicle.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="ts-center py-6 text-[#6a6d70] dark:text-slate-400">
                        {isEn ? "No fuel withdrawals recorded in this period." : "ไม่มีรายการเบิกจ่ายน้ำมันในช่วงเวลาที่เลือก"}
                      </td>
                    </tr>
                  ) : (
                    fuelStats.byVehicle.map((f) => (
                      <tr key={f.vehicle}>
                        <td className="ts-left font-bold">{f.vehicle}</td>
                        <td className="ts-right tabular-nums">{formatNumber(f.dieselLiters, 1)}</td>
                        <td className="ts-right tabular-nums">{formatNumber(f.gasolineLiters, 1)}</td>
                        <td className="ts-right tabular-nums font-bold">{formatNumber(f.totalLiters, 1)}</td>
                        <td className="ts-right tabular-nums">{f.txCount}</td>
                        <td className="ts-right tabular-nums font-semibold">{formatCurrency(f.cost)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Tire Replacement & Current Stock Balance */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <div className="flex items-center gap-2">
                  <Disc size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Tire Replacement by Vehicle" : "สรุปการเบิกเปลี่ยนยางรายคัน"}
                  </h3>
                </div>
                <span className="tabular-nums text-[12px] font-bold text-[#1d2d3e] dark:text-white">
                  {tireStats.outboundQty} {isEn ? "pcs" : "เส้น"} · {formatCurrency(tireStats.outboundCost)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <th className="ts-left">{isEn ? "Vehicle" : "รถ"}</th>
                      <th className="ts-left">{isEn ? "Tire Size" : "ขนาดยาง"}</th>
                      <th className="ts-right">{isEn ? "Qty" : "จำนวน"}</th>
                      <th className="ts-right">{isEn ? "Cost" : "มูลค่า"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tireStats.byVehicle.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="ts-center py-6 text-[#6a6d70] dark:text-slate-400">
                          {isEn ? "No tire replacements in selected period." : "ไม่มีรายการเบิกเปลี่ยนยางในช่วงเวลาที่เลือก"}
                        </td>
                      </tr>
                    ) : (
                      tireStats.byVehicle.map((v) => (
                        <tr key={v.vehicle}>
                          <td className="ts-left font-bold whitespace-nowrap">{v.vehicle}</td>
                          <td className="ts-left ts-wrap text-[12px]">{v.sizesText || "-"}</td>
                          <td className="ts-right font-bold tabular-nums">{v.qty}</td>
                          <td className="ts-right tabular-nums font-semibold">{formatCurrency(v.cost)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={FIORI_PANEL}>
              <div className={FIORI_PANEL_HEADER}>
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                  {isEn ? "Current Tire Stock Balance by Size" : "ยอดสต๊อกยางคงเหลือปัจจุบันแยกตามขนาด"}
                </h3>
                <span className="tabular-nums text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
                  {isEn ? "Total:" : "รวมคงเหลือ:"} {tireStats.totalCurrentBalance} {isEn ? "pcs" : "เส้น"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <th className="ts-left">{isEn ? "Tire Size" : "ขนาดยาง"}</th>
                      <th className="ts-right">{isEn ? "Total In" : "รับเข้าสะสม"}</th>
                      <th className="ts-right">{isEn ? "Total Out" : "เบิกออกสะสม"}</th>
                      <th className="ts-right">{isEn ? "On Hand" : "คงเหลือ"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tireStats.stockBySize.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="ts-center py-6 text-[#6a6d70] dark:text-slate-400">
                          {isEn ? "No tire stock records available." : "ยังไม่มีข้อมูลสต๊อกยางในระบบ"}
                        </td>
                      </tr>
                    ) : (
                      tireStats.stockBySize.map((s) => (
                        <tr key={s.size}>
                          <td className="ts-left ts-wrap font-medium">{s.size}</td>
                          <td className="ts-right tabular-nums">{s.inbound}</td>
                          <td className="ts-right tabular-nums">{s.outbound}</td>
                          <td className="ts-right tabular-nums font-bold">
                            <span
                              className={
                                s.balance <= 2
                                  ? "text-[#bb0000] dark:text-rose-400"
                                  : "text-[#107e3e] dark:text-emerald-400"
                              }
                            >
                              {s.balance}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: MANPOWER & SHIFT COVERAGE                                      */}
      {/* ===================================================================== */}
      {activeTab === "manpower" && (
        <div className="space-y-3">
          {/* Team & Shift Performance Summary */}
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex items-center gap-2">
                <Users size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <div>
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    {isEn ? "Team & Shift Deployment Summary" : "สรุปการจัดกำลังพลตามทีมและกะปฏิบัติงาน"}
                  </h3>
                  <p className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                    {isEn
                      ? "Compares planned daily duty assignments with actual completed transport output per team."
                      : "เปรียบเทียบแผนการวางกำลังพลรายวันกับปริมาณงานขนย้ายที่ทำได้จริงของแต่ละทีม"}
                  </p>
                </div>
              </div>
              <span className="tabular-nums text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
                {isEn ? "Fleet Roster:" : "กำลังพลฝ่ายขนย้าย:"} {manpowerStats.rosterCount}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="ts-left">{isEn ? "Team" : "ทีมปฏิบัติงาน"}</th>
                    <th className="ts-right">{isEn ? "Day Shift Slots" : "จัดเวรกะเช้า"}</th>
                    <th className="ts-right">{isEn ? "Night Shift Slots" : "จัดเวรกะดึก"}</th>
                    <th className="ts-right">{isEn ? "Total Duties" : "รวมแผนเวร"}</th>
                    <th className="ts-right">{isEn ? "Actual Trips" : "เที่ยวขนย้ายจริง"}</th>
                    <th className="ts-right">{isEn ? "Weight (Ton)" : "น้ำหนักรวม (ตัน)"}</th>
                  </tr>
                </thead>
                <tbody>
                  {manpowerStats.teamRows.map((row) => (
                    <tr key={row.team}>
                      <td className="ts-left font-bold">{row.team}</td>
                      <td className="ts-right tabular-nums">{row.dayDuties}</td>
                      <td className="ts-right tabular-nums">{row.nightDuties}</td>
                      <td className="ts-right tabular-nums font-semibold">{row.totalDuties}</td>
                      <td className="ts-right tabular-nums font-bold">{formatNumber(row.trips)}</td>
                      <td className="ts-right tabular-nums font-semibold">
                        {formatNumber(row.weightTon, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Driver Productivity & Duty Breakdown */}
          <section className={FIORI_PANEL}>
            <div className={FIORI_PANEL_HEADER}>
              <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                {isEn ? "Driver Duty & Productivity Report" : "รายงานปฏิบัติงานและผลงานขนย้ายรายพนักงานขับรถ"}
              </h3>
              <span className="tabular-nums text-[11.5px] font-semibold text-[#556b82] dark:text-slate-300">
                {manpowerStats.driverRows.length} {isEn ? "operators" : "รายชื่อ"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="ts-stats-table w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <th className="ts-left">{isEn ? "Operator Name" : "ชื่อพนักงานขับรถ"}</th>
                    <th className="ts-left">{isEn ? "Team / Shift" : "ทีม / กะ"}</th>
                    <th className="ts-left">{isEn ? "Assigned Vehicles" : "รถที่ขับ"}</th>
                    <th className="ts-right">{isEn ? "Duty Days" : "วันเข้าเวร"}</th>
                    <th className="ts-right">{isEn ? "Trips" : "จำนวนเที่ยว"}</th>
                    <th className="ts-right">{isEn ? "Weight (Ton)" : "น้ำหนัก (ตัน)"}</th>
                    <th className="ts-right">{isEn ? "SLA On-Time" : "ตรงเวลา SLA"}</th>
                  </tr>
                </thead>
                <tbody>
                  {manpowerStats.driverRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="ts-center py-8 text-[#6A7B8C] dark:text-[#8DA2BA]">
                        {isEn ? "No duty or driver trip records found for the selected filters." : "ไม่พบข้อมูลการจัดเวรหรือการขนย้ายของพนักงานในช่วงเวลาที่เลือก"}
                      </td>
                    </tr>
                  ) : (
                    manpowerStats.driverRows.map((d) => (
                      <tr key={d.name}>
                        <td className="ts-left font-bold">{d.name}</td>
                        <td className="ts-left text-[12.5px]">
                          {d.teamText} · {d.shiftText}
                        </td>
                        <td className="ts-left text-[12.5px] text-[#556B82] dark:text-[#A3B8D0]">
                          {d.vehiclesText}
                        </td>
                        <td className="ts-right tabular-nums">{d.dutyDays}</td>
                        <td className="ts-right tabular-nums font-bold">{formatNumber(d.trips)}</td>
                        <td className="ts-right tabular-nums font-semibold">
                          {formatNumber(d.weightTon, 2)}
                        </td>
                        <td className="ts-right tabular-nums font-semibold">
                          {d.slaRate !== null ? (
                            <span
                              className={
                                d.slaRate >= 90
                                  ? "text-[#107E3E] dark:text-[#4ADE80]"
                                  : d.slaRate >= 75
                                  ? "text-[#C66900] dark:text-[#FBBF24]"
                                  : "text-[#BB0000] dark:text-[#F87171]"
                              }
                            >
                              {d.slaRate.toFixed(1)}%
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <MhQuotaOptimizationModal
        isOpen={isQuotaModalOpen}
        onClose={() => setIsQuotaModalOpen(false)}
        vehicles={vehicles}
        defaultYear={movingYear}
        isEn={isEn}
        onDataUpdated={(year, updatedSummaries) => {
          if (updatedSummaries && updatedSummaries.length > 0) {
            setMonthlySummariesByYear((prev) => ({
              ...prev,
              [year]: updatedSummaries,
            }));
          }
          void loadAllDatasets(true);
        }}
      />
    </div>
  );
}
