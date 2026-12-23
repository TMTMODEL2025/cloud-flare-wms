/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, getDocs, query, where } from "firebase/firestore";
import { dbForklift } from "./firebase";
import { Vehicle } from "../types/officer";
import {
  MH_DAILY_DUTY_COLLECTION,
  MH_FUEL_STOCK_COLLECTION,
  MH_PRESTART_INSPECTIONS_COLLECTION,
  MH_TIRE_STOCK_COLLECTION,
  MH_TRANSFERS_COLLECTION,
  fetchMhDailyDutiesOnce,
  fetchMhFuelStockOnce,
  fetchMhMaintenanceOnce,
  fetchMhPmSchedulesOnce,
  fetchMhPreStartInspectionsOnce,
  fetchMhTireStockOnce,
  fetchMhTransfersOnce,
} from "./forkliftDataService";
import {
  MH_BUCKET_MAX_ITEMS_PER_SHARD,
  MhBucketDomain,
  MhMonthlySummaryDoc,
  fetchMhDailyBuckets,
  fetchMhMonthlySummariesForYear,
  markMonthDomainsMigrated,
  normalizeBucketDateYmd,
  saveMhMonthlySummaryToCloud,
  writeRecordsIntoDailyBucketsDirect,
} from "./mhDailyBucketEngine";
import { buildMhMonthlySummaryDocForMonth } from "../utils/movingCostReport";

export interface MhLegacyDomainConfig {
  domain: MhBucketDomain;
  legacyCollection: string;
  dateField: string;
  fallbackDateField: string;
  labelTh: string;
  labelEn: string;
}

export const MH_LEGACY_DOMAIN_CONFIGS: Record<MhBucketDomain, MhLegacyDomainConfig> = {
  transfers: {
    domain: "transfers",
    legacyCollection: MH_TRANSFERS_COLLECTION,
    dateField: "workingDate",
    fallbackDateField: "createdAt",
    labelTh: "งานขนย้าย (FG / RM)",
    labelEn: "Transfers (FG / RM)",
  },
  fuel: {
    domain: "fuel",
    legacyCollection: MH_FUEL_STOCK_COLLECTION,
    dateField: "workingDate",
    fallbackDateField: "timestamp",
    labelTh: "น้ำมันเชื้อเพลิง",
    labelEn: "Fuel Stock",
  },
  tire: {
    domain: "tire",
    legacyCollection: MH_TIRE_STOCK_COLLECTION,
    dateField: "date",
    fallbackDateField: "updatedAt",
    labelTh: "สต๊อกยาง",
    labelEn: "Tire Stock",
  },
  daily_duty: {
    domain: "daily_duty",
    legacyCollection: MH_DAILY_DUTY_COLLECTION,
    dateField: "workingDate",
    fallbackDateField: "createdAt",
    labelTh: "จัดเวรประจำวัน",
    labelEn: "Daily Duty Roster",
  },
  prestart: {
    domain: "prestart",
    legacyCollection: MH_PRESTART_INSPECTIONS_COLLECTION,
    dateField: "inspectionDate",
    fallbackDateField: "createdAt",
    labelTh: "ตรวจเช็ครถก่อนใช้งาน",
    labelEn: "Pre-Start Inspections",
  },
};

export interface MhMigrationRange {
  year: number;
  monthKey?: string; // Optional "YYYY-MM"; if omitted, scans full year
}

export interface MhDomainScanResult {
  domain: MhBucketDomain;
  startDate: string;
  endDate: string;
  legacyCount: number;
  alreadyInBucketCount: number;
  pendingCount: number;
  distinctDaysToWrite: number;
  estimatedBucketWrites: number;
  /** Cached pending records grouped by YYYY-MM-DD so migrate can reuse them with 0 extra reads */
  pendingByDate: Record<string, Array<Record<string, unknown> & { id: string }>>;
  /** All monthKeys touched in this scan range (e.g. ["2026-01", "2026-02"]) */
  monthKeysInRange: string[];
}

export interface MhMigrationProgress {
  domain: MhBucketDomain;
  currentDayIndex: number;
  totalDays: number;
  currentDateYmd: string;
  recordsMigrated: number;
  shardsWritten: number;
  status: "running" | "completed" | "stopped" | "error";
  message?: string;
}

export interface MhSummaryRebuildProgress {
  step: "loading" | "computing" | "saving" | "completed" | "error";
  currentMonthIndex: number;
  totalMonths: number;
  savedMonths: number;
  message: string;
}

function resolveRangeBounds(range: MhMigrationRange): {
  startDate: string;
  endDate: string;
  monthKeys: string[];
} {
  if (range.monthKey && /^\d{4}-\d{2}$/.test(range.monthKey)) {
    const y = Number(range.monthKey.slice(0, 4));
    const m = Number(range.monthKey.slice(5, 7));
    const lastDay = new Date(y, m, 0).getDate();
    return {
      startDate: `${range.monthKey}-01`,
      endDate: `${range.monthKey}-${String(lastDay).padStart(2, "0")}`,
      monthKeys: [range.monthKey],
    };
  }
  const y = range.year;
  const monthKeys = Array.from({ length: 12 }, (_, idx) => `${y}-${String(idx + 1).padStart(2, "0")}`);
  return {
    startDate: `${y}-01-01`,
    endDate: `${y}-12-31`,
    monthKeys,
  };
}

function extractRecordDateYmd(
  record: Record<string, unknown>,
  dateField: string,
  fallbackDateField: string
): string {
  const primary = typeof record[dateField] === "string" ? String(record[dateField]) : "";
  if (/^\d{4}-\d{2}-\d{2}/.test(primary)) {
    return primary.slice(0, 10);
  }
  const fallback =
    typeof record[fallbackDateField] === "string" ? String(record[fallbackDateField]) : "";
  if (/^\d{4}-\d{2}-\d{2}/.test(fallback)) {
    return fallback.slice(0, 10);
  }
  return normalizeBucketDateYmd();
}

async function fetchLegacyRecordsInRange(
  config: MhLegacyDomainConfig,
  startDate: string,
  endDate: string
): Promise<Array<Record<string, unknown> & { id: string }>> {
  const q = query(
    collection(dbForklift, config.legacyCollection),
    where(config.dateField, ">=", startDate),
    where(config.dateField, "<=", endDate)
  );
  const snap = await getDocs(q);
  const list: Array<Record<string, unknown> & { id: string }> = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data() as Record<string, unknown>;
    if (!data) return;
    const id = typeof data.id === "string" && data.id.trim() ? data.id : docSnap.id;
    list.push({ ...data, id });
  });
  return list;
}

/**
 * Scans a legacy Material Handling collection within a year or month and compares against
 * existing `mh_daily_buckets` so the operator sees exact counts & estimated Firestore writes
 * before running the idempotent migration.
 */
export async function scanLegacyMhDomain(
  domain: MhBucketDomain,
  range: MhMigrationRange
): Promise<MhDomainScanResult> {
  const config = MH_LEGACY_DOMAIN_CONFIGS[domain];
  const { startDate, endDate, monthKeys } = resolveRangeBounds(range);

  const [legacyRecords, bucketResult] = await Promise.all([
    fetchLegacyRecordsInRange(config, startDate, endDate),
    fetchMhDailyBuckets<Record<string, unknown> & { id: string }>(domain, {
      startDate,
      endDate,
    }),
  ]);

  const existingIds = new Set<string>();
  for (const bRec of bucketResult.records) {
    if (bRec && bRec.id) existingIds.add(bRec.id);
  }
  for (const delId of Object.keys(bucketResult.deletedIds || {})) {
    existingIds.add(delId);
  }

  const pendingByDate: Record<string, Array<Record<string, unknown> & { id: string }>> = {};
  let alreadyInBucketCount = 0;
  let pendingCount = 0;

  for (const rec of legacyRecords) {
    if (existingIds.has(rec.id)) {
      alreadyInBucketCount += 1;
      continue;
    }
    const ymd = extractRecordDateYmd(rec, config.dateField, config.fallbackDateField);
    if (!pendingByDate[ymd]) {
      pendingByDate[ymd] = [];
    }
    pendingByDate[ymd].push(rec);
    pendingCount += 1;
  }

  const distinctDates = Object.keys(pendingByDate).sort();
  let estimatedBucketWrites = 0;
  for (const ymd of distinctDates) {
    const count = pendingByDate[ymd].length;
    estimatedBucketWrites += Math.max(1, Math.ceil(count / MH_BUCKET_MAX_ITEMS_PER_SHARD));
  }

  return {
    domain,
    startDate,
    endDate,
    legacyCount: legacyRecords.length,
    alreadyInBucketCount,
    pendingCount,
    distinctDaysToWrite: distinctDates.length,
    estimatedBucketWrites,
    pendingByDate,
    monthKeysInRange: monthKeys,
  };
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Safely migrates legacy Material Handling records into `mh_daily_buckets` (idempotent,
 * non-destructive — never deletes legacy docs). Packs up to 200 records/600KB per shard
 * so 1,000 legacy records take ~5–10 Firestore writes instead of 1,000 writes.
 */
export async function migrateLegacyMhDomainToBuckets(params: {
  domain: MhBucketDomain;
  range: MhMigrationRange;
  preScanned?: MhDomainScanResult;
  markMigrated?: boolean;
  updatedBy?: string;
  shouldStop?: () => boolean;
  onProgress?: (progress: MhMigrationProgress) => void;
}): Promise<MhMigrationProgress> {
  const {
    domain,
    range,
    preScanned,
    markMigrated = true,
    updatedBy = "Legacy Migration",
    shouldStop,
    onProgress,
  } = params;

  const scan = preScanned || (await scanLegacyMhDomain(domain, range));
  const dates = Object.keys(scan.pendingByDate).sort();

  let recordsMigrated = 0;
  let shardsWritten = 0;
  let stopped = false;

  try {
    for (let i = 0; i < dates.length; i += 1) {
      if (shouldStop && shouldStop()) {
        stopped = true;
        break;
      }

      const dateYmd = dates[i];
      const dayRecords = scan.pendingByDate[dateYmd] || [];

      onProgress?.({
        domain,
        currentDayIndex: i + 1,
        totalDays: dates.length,
        currentDateYmd: dateYmd,
        recordsMigrated,
        shardsWritten,
        status: "running",
      });

      if (dayRecords.length > 0) {
        const res = await writeRecordsIntoDailyBucketsDirect(
          domain,
          dateYmd,
          dayRecords,
          updatedBy
        );
        recordsMigrated += res.recordsWritten;
        shardsWritten += res.shardsWritten;
        // Gentle spacing between bucket writes to avoid bursting shared quota
        if (i + 1 < dates.length) {
          await sleepMs(60);
        }
      }
    }

    if (!stopped && markMigrated) {
      const todayMonthKey = normalizeBucketDateYmd().slice(0, 7);
      // Mark completed months (and selected range months that have finished migration)
      const monthsToMark = scan.monthKeysInRange.filter((mk) => mk <= todayMonthKey);
      for (const mk of monthsToMark) {
        await markMonthDomainsMigrated(mk, [domain], updatedBy);
      }
    }

    const finalProgress: MhMigrationProgress = {
      domain,
      currentDayIndex: stopped ? Math.min(dates.length, recordsMigrated > 0 ? dates.length : 0) : dates.length,
      totalDays: dates.length,
      currentDateYmd: dates[dates.length - 1] || scan.endDate,
      recordsMigrated,
      shardsWritten,
      status: stopped ? "stopped" : "completed",
    };
    onProgress?.(finalProgress);
    return finalProgress;
  } catch (error) {
    const errProgress: MhMigrationProgress = {
      domain,
      currentDayIndex: 0,
      totalDays: dates.length,
      currentDateYmd: "",
      recordsMigrated,
      shardsWritten,
      status: "error",
      message: error instanceof Error ? error.message : String(error),
    };
    onProgress?.(errProgress);
    return errProgress;
  }
}

/**
 * Recomputes and saves `mh_monthly_summaries` for a given year (max 12 writes/year),
 * preserving any existing `migratedDomains` flags. Once saved, the Monthly Moving Cost
 * and Executive Reports can load the entire year in 12 Firestore reads!
 */
export async function rebuildMhMonthlySummariesForYear(params: {
  year: number;
  vehicles: Vehicle[];
  updatedBy?: string;
  onProgress?: (progress: MhSummaryRebuildProgress) => void;
}): Promise<{ savedDocs: MhMonthlySummaryDoc[]; failedMonths: number }> {
  const { year, vehicles, updatedBy = "Monthly Summary Rollup", onProgress } = params;
  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;

  onProgress?.({
    step: "loading",
    currentMonthIndex: 0,
    totalMonths: 12,
    savedMonths: 0,
    message: `กำลังดึงข้อมูลปี ${year} (Hybrid Read)...`,
  });

  const [
    existingSummaries,
    transfers,
    maintenanceRecords,
    pmSchedules,
    fuelRecords,
    tireRecords,
    dailyDuties,
    preStartRecords,
  ] = await Promise.all([
    fetchMhMonthlySummariesForYear(year, true),
    fetchMhTransfersOnce({ startDate, endDate, forceRefresh: true }),
    fetchMhMaintenanceOnce(true),
    fetchMhPmSchedulesOnce(true),
    fetchMhFuelStockOnce(true),
    fetchMhTireStockOnce(true),
    fetchMhDailyDutiesOnce({ startDate, endDate, forceRefresh: true }),
    fetchMhPreStartInspectionsOnce({ startDate, endDate, forceRefresh: true }),
  ]);

  const existingByMonthKey = new Map<string, MhMonthlySummaryDoc>();
  for (const s of existingSummaries) {
    if (s && s.monthKey) existingByMonthKey.set(s.monthKey, s);
  }

  onProgress?.({
    step: "computing",
    currentMonthIndex: 0,
    totalMonths: 12,
    savedMonths: 0,
    message: `กำลังคำนวณสรุปรายเดือนทั้ง 12 เดือน...`,
  });

  const savedDocs: MhMonthlySummaryDoc[] = [];
  let failedMonths = 0;

  for (let m = 1; m <= 12; m += 1) {
    const monthKey = `${year}-${String(m).padStart(2, "0")}`;
    const existing = existingByMonthKey.get(monthKey);

    const docItem = buildMhMonthlySummaryDocForMonth({
      monthKey,
      vehicles,
      transfers,
      maintenanceRecords,
      pmSchedules,
      fuelRecords,
      tireRecords,
      dailyDuties,
      preStartRecords,
      existingMigratedDomains: existing?.migratedDomains,
      updatedBy,
    });

    const hasActivity =
      (docItem.transfers?.tripsCount || 0) > 0 ||
      (docItem.maintenance?.totalJobs || 0) > 0 ||
      (docItem.maintenance?.pmCompleted || 0) > 0 ||
      (docItem.fuel?.outboundLiters || 0) > 0 ||
      (docItem.fuel?.inboundLiters || 0) > 0 ||
      (docItem.tire?.outboundQty || 0) > 0 ||
      (docItem.tire?.inboundQty || 0) > 0 ||
      (docItem.dailyDutyCount || 0) > 0 ||
      (docItem.preStart?.total || 0) > 0 ||
      Boolean(existing);

    if (!hasActivity) {
      continue;
    }

    onProgress?.({
      step: "saving",
      currentMonthIndex: m,
      totalMonths: 12,
      savedMonths: savedDocs.length,
      message: `กำลังบันทึกสรุปเดือน ${monthKey}...`,
    });

    const ok = await saveMhMonthlySummaryToCloud(docItem);
    if (ok) {
      savedDocs.push(docItem);
    } else {
      failedMonths += 1;
    }
    await sleepMs(40);
  }

  onProgress?.({
    step: failedMonths > 0 && savedDocs.length === 0 ? "error" : "completed",
    currentMonthIndex: 12,
    totalMonths: 12,
    savedMonths: savedDocs.length,
    message: `บันทึกสรุปรายเดือนสำเร็จ ${savedDocs.length} เดือน`,
  });

  return { savedDocs, failedMonths };
}
