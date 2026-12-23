/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Database,
  CloudUpload,
  Search,
  Play,
  Square,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Layers,
  Loader2,
  CalendarRange,
} from "lucide-react";
import { Vehicle } from "../types/officer";
import {
  MH_BUCKET_DOMAINS,
  MhBucketDomain,
  MhMonthlySummaryDoc,
  MhWriteBufferState,
  fetchMhMonthlySummariesForYear,
  flushMhBucketWriteBuffer,
  getMhWriteBufferState,
  getSkipMigratedLegacyReadsEnabled,
  setSkipMigratedLegacyReadsEnabled,
  subscribeMhWriteBufferState,
} from "../services/mhDailyBucketEngine";
import {
  MH_LEGACY_DOMAIN_CONFIGS,
  MhDomainScanResult,
  MhMigrationProgress,
  MhSummaryRebuildProgress,
  migrateLegacyMhDomainToBuckets,
  rebuildMhMonthlySummariesForYear,
  scanLegacyMhDomain,
} from "../services/mhBucketMigrationService";

interface MhQuotaOptimizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicles: Vehicle[];
  defaultYear: number;
  isEn: boolean;
  onDataUpdated?: (year: number, updatedSummaries?: MhMonthlySummaryDoc[]) => void;
}

const TH_MONTH_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

const EN_MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const FIORI_CARD =
  "rounded-[6px] border border-[#d9e0e5] bg-white dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_BTN_PRIMARY =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-3.5 text-[12.5px] font-semibold leading-none text-white transition-colors hover:border-[#075985] hover:bg-[#075985] cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_SECONDARY =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-3 text-[12.5px] font-semibold leading-none text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const FIORI_SELECT =
  "h-[34px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 text-[12.5px] font-medium text-[#1d2d3e] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100";

export const MhQuotaOptimizationModal: React.FC<MhQuotaOptimizationModalProps> = ({
  isOpen,
  onClose,
  vehicles,
  defaultYear,
  isEn,
  onDataUpdated,
}) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear || currentYear);
  const [selectedMonth, setSelectedMonth] = useState<string>("all"); // "all" or "01".."12"
  const [selectedDomains, setSelectedDomains] = useState<MhBucketDomain[]>([
    ...MH_BUCKET_DOMAINS,
  ]);

  const [bufferState, setBufferState] = useState<MhWriteBufferState>(() =>
    getMhWriteBufferState()
  );
  const [skipMigratedLegacy, setSkipMigratedLegacy] = useState<boolean>(() =>
    getSkipMigratedLegacyReadsEnabled()
  );

  // Monthly summaries state for selectedYear
  const [monthlySummaries, setMonthlySummaries] = useState<MhMonthlySummaryDoc[]>([]);
  const [isLoadingSummaries, setIsLoadingSummaries] = useState<boolean>(false);

  // Scan & Migration state
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanResults, setScanResults] = useState<
    Partial<Record<MhBucketDomain, MhDomainScanResult>>
  >({});
  const [isMigrating, setIsMigrating] = useState<boolean>(false);
  const [migrationProgress, setMigrationProgress] = useState<MhMigrationProgress | null>(null);
  const [migrationBanner, setMigrationBanner] = useState<{
    type: "success" | "warn" | "error";
    text: string;
  } | null>(null);
  const stopMigrationRef = useRef<boolean>(false);

  // Summary Rebuild state
  const [isRebuildingSummary, setIsRebuildingSummary] = useState<boolean>(false);
  const [summaryProgress, setSummaryProgress] = useState<MhSummaryRebuildProgress | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedYear(defaultYear || currentYear);
  }, [isOpen, defaultYear, currentYear]);

  useEffect(() => {
    if (!isOpen) return;
    return subscribeMhWriteBufferState(setBufferState);
  }, [isOpen]);

  const loadSummariesForYear = useCallback(
    async (year: number, force = false) => {
      setIsLoadingSummaries(true);
      try {
        const docs = await fetchMhMonthlySummariesForYear(year, force);
        setMonthlySummaries(docs);
      } finally {
        setIsLoadingSummaries(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    setScanResults({});
    setMigrationBanner(null);
    void loadSummariesForYear(selectedYear, false);
  }, [isOpen, selectedYear, loadSummariesForYear]);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1, currentYear - 2, selectedYear]);
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear, selectedYear]);

  const summaryByMonth = useMemo(() => {
    const map = new Map<number, MhMonthlySummaryDoc>();
    monthlySummaries.forEach((docItem) => {
      if (docItem.year === selectedYear && docItem.month >= 1 && docItem.month <= 12) {
        map.set(docItem.month, docItem);
      }
    });
    return map;
  }, [monthlySummaries, selectedYear]);

  const totalPendingToMigrate = useMemo(() => {
    return selectedDomains.reduce((sum, d) => sum + (scanResults[d]?.pendingCount || 0), 0);
  }, [selectedDomains, scanResults]);

  const totalEstimatedWrites = useMemo(() => {
    return selectedDomains.reduce(
      (sum, d) => sum + (scanResults[d]?.estimatedBucketWrites || 0),
      0
    );
  }, [selectedDomains, scanResults]);

  const hasScanResults = useMemo(() => {
    return selectedDomains.some((d) => Boolean(scanResults[d]));
  }, [selectedDomains, scanResults]);

  if (!isOpen) return null;

  const toggleDomain = (domain: MhBucketDomain) => {
    setSelectedDomains((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  const handleToggleSkipLegacy = () => {
    const next = !skipMigratedLegacy;
    setSkipMigratedLegacy(next);
    setSkipMigratedLegacyReadsEnabled(next);
  };

  const handleFlushNow = async () => {
    const res = await flushMhBucketWriteBuffer();
    if (res.failedBuckets > 0) {
      setMigrationBanner({
        type: "warn",
        text: isEn
          ? `Synced ${res.flushedRecords} records (${res.flushedBuckets} writes), ${res.failedBuckets} bucket(s) kept queued.`
          : `ซิงค์สำเร็จ ${res.flushedRecords} รายการ (${res.flushedBuckets} write) เหลือค้าง ${res.failedBuckets} ถัง`,
      });
    } else if (res.flushedRecords > 0) {
      setMigrationBanner({
        type: "success",
        text: isEn
          ? `Flushed ${res.flushedRecords} queued records in ${res.flushedBuckets} Firestore write(s).`
          : `ส่งข้อมูลค้างทั้งหมด ${res.flushedRecords} รายการขึ้น Cloud สำเร็จ (ใช้เพียง ${res.flushedBuckets} Write)`,
      });
    }
  };

  const buildRange = () => ({
    year: selectedYear,
    monthKey:
      selectedMonth === "all" ? undefined : `${selectedYear}-${selectedMonth.padStart(2, "0")}`,
  });

  const handleScanLegacy = async () => {
    if (selectedDomains.length === 0) return;
    setIsScanning(true);
    setMigrationBanner(null);
    const nextResults: Partial<Record<MhBucketDomain, MhDomainScanResult>> = {};
    const range = buildRange();
    try {
      for (const domain of selectedDomains) {
        const res = await scanLegacyMhDomain(domain, range);
        nextResults[domain] = res;
      }
      setScanResults(nextResults);
    } catch (err) {
      setMigrationBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : isEn
            ? "Failed to scan legacy collections."
            : "ไม่สามารถสแกนข้อมูลเก่าได้ กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleStartMigration = async () => {
    if (selectedDomains.length === 0) return;
    setIsMigrating(true);
    setMigrationBanner(null);
    stopMigrationRef.current = false;

    const range = buildRange();
    let totalMigrated = 0;
    let totalShards = 0;
    let wasStopped = false;
    let hadError: string | null = null;

    try {
      for (const domain of selectedDomains) {
        if (stopMigrationRef.current) {
          wasStopped = true;
          break;
        }
        const preScanned = scanResults[domain];
        const res = await migrateLegacyMhDomainToBuckets({
          domain,
          range,
          preScanned,
          markMigrated: true,
          updatedBy: "Material Handling Migration",
          shouldStop: () => stopMigrationRef.current,
          onProgress: (p) => setMigrationProgress(p),
        });
        totalMigrated += res.recordsMigrated;
        totalShards += res.shardsWritten;
        if (res.status === "stopped") {
          wasStopped = true;
          break;
        }
        if (res.status === "error") {
          hadError = res.message || "Migration error";
          break;
        }
      }

      // Refresh summary metadata (migratedDomains flags)
      const refreshedSummaries = await fetchMhMonthlySummariesForYear(selectedYear, true);
      setMonthlySummaries(refreshedSummaries);
      onDataUpdated?.(selectedYear, refreshedSummaries);

      // Clear stale scan counts so next scan reflects updated state
      setScanResults({});

      if (hadError) {
        setMigrationBanner({
          type: "error",
          text: isEn
            ? `Stopped due to error: ${hadError} (Migrated ${totalMigrated} records in ${totalShards} writes)`
            : `หยุดการทำงานเนื่องจากข้อผิดพลาด: ${hadError} (ย้ายไปแล้ว ${totalMigrated} รายการ / ${totalShards} Write)`,
        });
      } else if (wasStopped) {
        setMigrationBanner({
          type: "warn",
          text: isEn
            ? `Paused safely after migrating ${totalMigrated.toLocaleString()} records (${totalShards} bucket writes).`
            : `หยุดชั่วคราวเรียบร้อย ย้ายไปแล้ว ${totalMigrated.toLocaleString()} รายการ (ใช้ ${totalShards} Write) สามารถกดทำต่อได้ทันที`,
        });
      } else {
        setMigrationBanner({
          type: "success",
          text: isEn
            ? `Migration complete: ${totalMigrated.toLocaleString()} records packed into ${totalShards} Daily Bucket write(s).`
            : `ย้ายข้อมูลเข้า Daily Bucket สำเร็จ ${totalMigrated.toLocaleString()} รายการ (มัดรวมใช้เพียง ${totalShards} Write)`,
        });
      }
    } finally {
      setIsMigrating(false);
    }
  };

  const handleRebuildSummaries = async () => {
    setIsRebuildingSummary(true);
    setMigrationBanner(null);
    try {
      const { savedDocs, failedMonths } = await rebuildMhMonthlySummariesForYear({
        year: selectedYear,
        vehicles,
        updatedBy: "Material Handling Rollup",
        onProgress: (p) => setSummaryProgress(p),
      });
      const latest = await fetchMhMonthlySummariesForYear(selectedYear, true);
      setMonthlySummaries(latest);
      onDataUpdated?.(selectedYear, latest);

      setMigrationBanner({
        type: failedMonths > 0 ? "warn" : "success",
        text: isEn
          ? `Saved ${savedDocs.length} monthly summary document(s) for ${selectedYear}. Annual Moving Cost now loads in max 12 reads.`
          : `คำนวณและบันทึกสรุปรายเดือนปี ${selectedYear + 543} สำเร็จ ${savedDocs.length} เดือน (หน้ารายงานรายปีจะใช้ไม่เกิน 12 Read)`,
      });
    } catch (err) {
      setMigrationBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : isEn
            ? "Failed to rebuild monthly summaries."
            : "ไม่สามารถสร้างสรุปรายเดือนได้",
      });
    } finally {
      setIsRebuildingSummary(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? "Daily Bucket & Quota Optimization" : "จัดการ Daily Bucket & ย้ายข้อมูลเก่า"}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-[#f5f7f9] shadow-2xl dark:border-[#1e3a5f] dark:bg-[#0a1428]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#d9e0e5] bg-white px-5 py-3.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] bg-[#edf7fb] text-[#087eaf] dark:bg-[#132c52] dark:text-[#38bdf8]">
              <Database size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-bold text-[#1d2d3e] dark:text-white">
                {isEn
                  ? "Material Handling — Daily Bucket & Quota Manager"
                  : "จัดการโครงสร้าง Daily Bucket & ประหยัดโควต้า (Material Handling)"}
              </h2>
              <p className="truncate text-[12px] text-[#6a6d70] dark:text-slate-400">
                {isEn
                  ? "7s Write Buffer · On-Demand Sync · Safe Hybrid Migration · 12-Read Monthly Rollup"
                  : "มัดรวมข้อมูลรายวัน · บัฟเฟอร์ส่งทุก 7 วินาที · อ่านควบคู่ข้อมูลเดิมและย้ายข้อมูลเก่าแบบปลอดภัย"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isMigrating || isRebuildingSummary}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-transparent text-[#556b82] transition-colors hover:border-[#d9e0e5] hover:bg-[#f5f7f9] hover:text-[#1d2d3e] cursor-pointer disabled:opacity-40 dark:text-slate-400 dark:hover:border-[#1e3a5f] dark:hover:bg-[#152b4f] dark:hover:text-white"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {migrationBanner && (
            <div
              className={`flex items-start gap-2.5 rounded-[4px] border px-3.5 py-2.5 text-[12.5px] font-medium ${
                migrationBanner.type === "success"
                  ? "border-[#a7d7bc] bg-[#f1f8f4] text-[#107e3e] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                  : migrationBanner.type === "warn"
                  ? "border-[#f5c28b] bg-[#fff8ef] text-[#9a5000] dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200"
                  : "border-[#f3b6b6] bg-[#fff2f2] text-[#bb0000] dark:border-red-800 dark:bg-red-950/50 dark:text-red-200"
              }`}
            >
              {migrationBanner.type === "success" ? (
                <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              )}
              <span>{migrationBanner.text}</span>
            </div>
          )}

          {/* Section 1: Write Buffer & Hybrid Read Controls */}
          <section className={FIORI_CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                <CloudUpload size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>
                  {isEn
                    ? "1. Write Buffer (7s Batch) & Hybrid Read Settings"
                    : "1. สถานะคิวส่งข้อมูล (Write Buffer 7 วินาที) และการอ่านข้อมูล"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleFlushNow()}
                disabled={bufferState.isFlushing || bufferState.pendingRecordCount === 0}
                className={FIORI_BTN_SECONDARY}
              >
                {bufferState.isFlushing ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <CloudUpload size={13} />
                )}
                <span>{isEn ? "Flush Queue Now" : "ซิงค์คิวทั้งหมดทันที"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 divide-y divide-[#e5ebf0] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#1e3a5f]">
              <div className="px-4 py-3">
                <div className="text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Queued Records (Local)" : "รายการรอส่งขึ้น Cloud"}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-[20px] font-bold text-[#1d2d3e] dark:text-white">
                    {bufferState.pendingRecordCount.toLocaleString()}
                  </span>
                  <span className="text-[12px] text-[#6a6d70] dark:text-slate-400">
                    ({bufferState.pendingBucketCount} {isEn ? "buckets" : "ถังรายวัน"})
                  </span>
                </div>
              </div>

              <div className="px-4 py-3">
                <div className="text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Last Batch Synced" : "ซิงค์รอบล่าสุด"}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-[18px] font-bold text-[#107e3e] dark:text-emerald-400">
                    {bufferState.lastFlushedAt || "—"}
                  </span>
                  {bufferState.lastFlushedWrites > 0 && (
                    <span className="text-[12px] text-[#6a6d70] dark:text-slate-400">
                      ({bufferState.lastFlushedWrites} write)
                    </span>
                  )}
                </div>
              </div>

              <div className="px-4 py-3">
                <div className="text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                  {isEn ? "Est. Writes Saved (Session)" : "ประหยัดยอด Write สะสม (รอบนี้)"}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-[20px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                    {bufferState.totalWritesSavedEstimate.toLocaleString()}
                  </span>
                  <span className="text-[12px] text-[#6a6d70] dark:text-slate-400">writes</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5ebf0] px-4 py-2.5 dark:border-[#1e3a5f]">
              <label className="flex cursor-pointer items-center gap-2.5 text-[12.5px] font-medium text-[#1d2d3e] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={skipMigratedLegacy}
                  onChange={handleToggleSkipLegacy}
                  className="h-4 w-4 rounded border-[#b9c9d2] accent-[#087eaf]"
                />
                <span>
                  {isEn
                    ? "Skip legacy collection reads automatically for months already migrated to Daily Buckets (Recommended)"
                    : "ข้ามการอ่านคอลเลกชันเก่าอัตโนมัติในเดือนที่ย้ายเข้า Daily Bucket เรียบร้อยแล้ว (แนะนำเพื่อประหยัด Read สูงสุด)"}
                </span>
              </label>
            </div>
          </section>

          {/* Section 2: One-Click Legacy Migration */}
          <section className={FIORI_CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                <Layers size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>
                  {isEn
                    ? "2. Migrate Legacy Data into Daily Buckets (Non-Destructive)"
                    : "2. ย้ายข้อมูลเก่าเข้า Daily Bucket (ไม่ลบข้อมูลเดิม ปลอดภัย 100%)"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  disabled={isMigrating || isScanning || isRebuildingSummary}
                  className={FIORI_SELECT}
                  aria-label="Select Year"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {isEn ? `Year ${y}` : `ปี ${y + 543} (${y})`}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    setScanResults({});
                  }}
                  disabled={isMigrating || isScanning || isRebuildingSummary}
                  className={FIORI_SELECT}
                  aria-label="Select Month"
                >
                  <option value="all">{isEn ? "Full Year (All 12 Months)" : "ทั้งปี (12 เดือน)"}</option>
                  {Array.from({ length: 12 }, (_, idx) => {
                    const mStr = String(idx + 1).padStart(2, "0");
                    return (
                      <option key={mStr} value={mStr}>
                        {isEn
                          ? `${mStr} - ${EN_MONTH_SHORT[idx]}`
                          : `เดือน ${mStr} (${TH_MONTH_SHORT[idx]})`}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className="space-y-3 p-4">
              {/* Domain selector checkboxes */}
              <div className="flex flex-wrap gap-2">
                {MH_BUCKET_DOMAINS.map((domain) => {
                  const cfg = MH_LEGACY_DOMAIN_CONFIGS[domain];
                  const checked = selectedDomains.includes(domain);
                  return (
                    <label
                      key={domain}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-[4px] border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                        checked
                          ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-[#38bdf8] dark:bg-[#132c52] dark:text-[#38bdf8]"
                          : "border-[#d9e0e5] bg-white text-[#556b82] hover:border-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-400"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isMigrating || isScanning}
                        onChange={() => toggleDomain(domain)}
                        className="h-3.5 w-3.5 accent-[#087eaf]"
                      />
                      <span>{isEn ? cfg.labelEn : cfg.labelTh}</span>
                    </label>
                  );
                })}
              </div>

              {/* Scan summary table */}
              {hasScanResults && (
                <div className="overflow-x-auto rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                  <table className="w-full border-collapse text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#d9e0e5] bg-[#f7f9fb] text-[#556b82] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300">
                        <th className="px-3 py-2 font-semibold">
                          {isEn ? "Dataset" : "ชุดข้อมูล"}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          {isEn ? "Legacy Docs" : "เอกสารเดิม"}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          {isEn ? "In Bucket" : "อยู่ใน Bucket แล้ว"}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          {isEn ? "Pending" : "รอย้าย"}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          {isEn ? "Est. Writes" : "ประมาณการ Write"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5ebf0] dark:divide-[#1e3a5f]">
                      {selectedDomains.map((domain) => {
                        const cfg = MH_LEGACY_DOMAIN_CONFIGS[domain];
                        const r = scanResults[domain];
                        if (!r) return null;
                        return (
                          <tr
                            key={domain}
                            className="bg-white text-[#1d2d3e] dark:bg-[#111e38] dark:text-slate-200"
                          >
                            <td className="px-3 py-2 font-medium">
                              {isEn ? cfg.labelEn : cfg.labelTh}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {r.legacyCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-[#107e3e] dark:text-emerald-400">
                              {r.alreadyInBucketCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                              {r.pendingCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {r.estimatedBucketWrites.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Live Migration Progress */}
              {isMigrating && migrationProgress && (
                <div className="rounded-[4px] border border-[#b9c9d2] bg-[#edf7fb] px-3.5 py-2.5 text-[12px] text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0f2544] dark:text-[#38bdf8]">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>
                      {isEn ? "Migrating:" : "กำลังย้าย:"}{" "}
                      {isEn
                        ? MH_LEGACY_DOMAIN_CONFIGS[migrationProgress.domain].labelEn
                        : MH_LEGACY_DOMAIN_CONFIGS[migrationProgress.domain].labelTh}{" "}
                      ({migrationProgress.currentDateYmd || "—"})
                    </span>
                    <span className="tabular-nums">
                      {migrationProgress.currentDayIndex}/{migrationProgress.totalDays}{" "}
                      {isEn ? "days" : "วัน"} · {migrationProgress.recordsMigrated.toLocaleString()}{" "}
                      {isEn ? "rec" : "รายการ"} ({migrationProgress.shardsWritten} write)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#cce4f0] dark:bg-[#1b365d]">
                    <div
                      className="h-full bg-[#087eaf] transition-all duration-200 dark:bg-[#38bdf8]"
                      style={{
                        width: `${
                          migrationProgress.totalDays > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  (migrationProgress.currentDayIndex /
                                    migrationProgress.totalDays) *
                                    100
                                )
                              )
                            : 100
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="text-[12px] text-[#6a6d70] dark:text-slate-400">
                  {hasScanResults
                    ? isEn
                      ? `Pending: ${totalPendingToMigrate.toLocaleString()} records (~${totalEstimatedWrites.toLocaleString()} bucket writes)`
                      : `พบข้อมูลรอย้าย ${totalPendingToMigrate.toLocaleString()} รายการ (มัดรวมใช้ประมาณ ${totalEstimatedWrites.toLocaleString()} Write)`
                    : isEn
                    ? "Step 1: Scan legacy documents to preview exact write cost before migrating."
                    : "ขั้นที่ 1: กดสแกนข้อมูลเก่าเพื่อดูจำนวนรายการและประมาณการ Write ก่อนเริ่มย้าย"}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleScanLegacy()}
                    disabled={isScanning || isMigrating || selectedDomains.length === 0}
                    className={FIORI_BTN_SECONDARY}
                  >
                    {isScanning ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Search size={13} />
                    )}
                    <span>{isEn ? "Scan Legacy Data" : "สแกนข้อมูลเก่า"}</span>
                  </button>

                  {isMigrating ? (
                    <button
                      type="button"
                      onClick={() => {
                        stopMigrationRef.current = true;
                      }}
                      className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border border-[#bb0000] bg-[#fff2f2] px-3.5 text-[12.5px] font-semibold leading-none text-[#bb0000] hover:bg-[#ffe1e1] cursor-pointer dark:border-red-700 dark:bg-red-950/60 dark:text-red-200"
                    >
                      <Square size={12} />
                      <span>{isEn ? "Pause Migration" : "หยุดชั่วคราว"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStartMigration()}
                      disabled={isScanning || selectedDomains.length === 0}
                      className={FIORI_BTN_PRIMARY}
                    >
                      <Play size={13} />
                      <span>
                        {isEn ? "Migrate to Daily Buckets" : "เริ่มย้ายข้อมูลเข้า Daily Bucket"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Section 3: Pre-Aggregated Monthly Summaries (12 Reads / Year) */}
          <section className={FIORI_CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                <CalendarRange size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>
                  {isEn
                    ? `3. Pre-Aggregated Monthly Summaries — ${selectedYear} (Max 12 Reads/Year)`
                    : `3. เอกสารสรุปรายเดือนอัตโนมัติ — ปี ${selectedYear + 543} (ใช้ไม่เกิน 12 Read/ปี)`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void handleRebuildSummaries()}
                disabled={isRebuildingSummary || isMigrating}
                className={FIORI_BTN_PRIMARY}
              >
                {isRebuildingSummary ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <RefreshCw size={13} />
                )}
                <span>
                  {isEn
                    ? `Rebuild ${selectedYear} Summaries`
                    : `คำนวณและบันทึกสรุปปี ${selectedYear + 543}`}
                </span>
              </button>
            </div>

            <div className="space-y-3 p-4">
              {isRebuildingSummary && summaryProgress && (
                <div className="flex items-center gap-2 rounded-[4px] border border-[#b9c9d2] bg-[#edf7fb] px-3 py-2 text-[12px] font-medium text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0f2544] dark:text-[#38bdf8]">
                  <Loader2 size={13} className="shrink-0 animate-spin" />
                  <span>{summaryProgress.message}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {Array.from({ length: 12 }, (_, idx) => {
                  const mNum = idx + 1;
                  const docItem = summaryByMonth.get(mNum);
                  const migratedCount = docItem?.migratedDomains
                    ? Object.values(docItem.migratedDomains).filter(Boolean).length
                    : 0;
                  const trips = docItem?.transfers?.tripsCount || 0;
                  const hasSummary = Boolean(docItem);

                  return (
                    <div
                      key={mNum}
                      className={`rounded-[4px] border px-2.5 py-2 text-[11.5px] ${
                        hasSummary
                          ? "border-[#a7d7bc] bg-[#f4fbf7] dark:border-emerald-800/70 dark:bg-emerald-950/25"
                          : "border-[#e5ebf0] bg-[#fafbfc] dark:border-[#1e3a5f] dark:bg-[#0c1930]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-bold text-[#1d2d3e] dark:text-slate-100">
                        <span>{isEn ? EN_MONTH_SHORT[idx] : TH_MONTH_SHORT[idx]}</span>
                        {hasSummary ? (
                          <CheckCircle2 size={12} className="text-[#107e3e] dark:text-emerald-400" />
                        ) : (
                          <span className="text-[10px] font-normal text-[#94a3b8]">—</span>
                        )}
                      </div>
                      <div className="mt-1 tabular-nums text-[11px] text-[#556b82] dark:text-slate-400">
                        {isLoadingSummaries
                          ? "…"
                          : hasSummary
                          ? `${trips.toLocaleString()} ${isEn ? "trips" : "เที่ยว"}`
                          : isEn
                          ? "Not built"
                          : "ยังไม่มีสรุป"}
                      </div>
                      {migratedCount > 0 && (
                        <div className="mt-0.5 text-[10.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                          Bucket {migratedCount}/5
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                {isEn
                  ? "When monthly summaries are saved, opening the Monthly Moving Cost (Baht/Ton) tab reads at most 12 documents instead of scanning tens of thousands of raw transfer records."
                  : "เมื่อบันทึกสรุปรายเดือนแล้ว การเปิดหน้า สรุปรายเดือน (บาท/ตัน) จะอ่านข้อมูลเพียงไม่เกิน 12 เอกสารต่อปี แทนการสแกนข้อมูลดิบทั้งปี"}
              </p>
            </div>
          </section>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#d9e0e5] bg-white px-5 py-3 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <button
            type="button"
            onClick={onClose}
            disabled={isMigrating || isRebuildingSummary}
            className={FIORI_BTN_SECONDARY}
          >
            {isEn ? "Close" : "ปิดหน้าต่าง"}
          </button>
        </div>
      </div>
    </div>
  );
};
