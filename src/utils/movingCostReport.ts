/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Vehicle } from "../types/officer";
import {
  MhDailyDutyRecord,
  MhFuelStockRecord,
  MhMaintenanceRecord,
  MhPmScheduleRecord,
  MhPreStartInspectionRecord,
  MhTireStockRecord,
  MhTransferRecord,
  isRmTransferRecord,
} from "../services/forkliftDataService";
import type { MhMonthlySummaryDoc } from "../services/mhDailyBucketEngine";
import type { EvChargingSessionRecord } from "../services/evChargingService";
import {
  isClampTruckVehicle,
  isElectricTractorVehicle,
  isForkliftVehicle,
  isStandardTractorVehicle,
  isTrailerVehicle,
} from "./vehicleHelpers";

export type MovingScope = "all" | "fg" | "rm";
export type MovingVehicleGroupId = "tt_sc" | "ttev" | "fl" | "ttl" | "unassigned";
export type MovingExpenseCategoryId = "repair" | "pm" | "fuel" | "tire";

export interface MovingCategoryShares {
  repairPct: number;
  pmPct: number;
  fuelPct: number;
  tirePct: number;
}

export interface FleetGroupCounts {
  ttCount: number;
  scCount: number;
  ttScTotal: number;
  ttevCount: number;
  flCount: number;
  ttlCount: number;
}

export interface GroupCostBucket {
  groupId: MovingVehicleGroupId;
  repairCost: number;
  pmCost: number;
  repairPmCost: number;
  fuelCost: number;
  tireCost: number;
  totalCost: number;
  sharePct: number;
  costPerTon: number | null;
  isReservedPlaceholder?: boolean;
  /** Recorded costs on reserved TTEV fleet (not included in active Moving totals until EV energy module is added) */
  deferredCostNote?: number;
}

export interface MonthlyMovingCostRow {
  monthIndex: number; // 1..12
  ym: string; // YYYY-MM
  thShort: string;
  thFull: string;
  enShort: string;
  enFull: string;
  tripsCount: number;
  fgTon: number;
  rmTon: number;
  totalTon: number;
  scopedTon: number;
  groups: Record<MovingVehicleGroupId, GroupCostBucket>;
  totalRepairCost: number;
  totalPmCost: number;
  totalRepairPmCost: number;
  totalFuelCost: number;
  totalTireCost: number;
  totalCost: number;
  repairCostPerTon: number | null;
  pmCostPerTon: number | null;
  repairPmCostPerTon: number | null;
  fuelCostPerTon: number | null;
  tireCostPerTon: number | null;
  totalCostPerTon: number | null;
  categoryShares: MovingCategoryShares;
  hasAnyData: boolean;
}

export interface AnnualMovingCostSummary {
  year: number;
  scope: MovingScope;
  fleetCounts: FleetGroupCounts;
  months: MonthlyMovingCostRow[];
  annual: {
    tripsCount: number;
    fgTon: number;
    rmTon: number;
    totalTon: number;
    scopedTon: number;
    groups: Record<MovingVehicleGroupId, GroupCostBucket>;
    totalRepairCost: number;
    totalPmCost: number;
    totalRepairPmCost: number;
    totalFuelCost: number;
    totalTireCost: number;
    totalCost: number;
    repairCostPerTon: number | null;
    pmCostPerTon: number | null;
    repairPmCostPerTon: number | null;
    fuelCostPerTon: number | null;
    tireCostPerTon: number | null;
    totalCostPerTon: number | null;
    categoryShares: MovingCategoryShares;
  };
  availableYears: number[];
}

export const THAI_MONTHS = [
  { index: 1, thShort: "ม.ค.", thFull: "มกราคม", enShort: "Jan", enFull: "January" },
  { index: 2, thShort: "ก.พ.", thFull: "กุมภาพันธ์", enShort: "Feb", enFull: "February" },
  { index: 3, thShort: "มี.ค.", thFull: "มีนาคม", enShort: "Mar", enFull: "March" },
  { index: 4, thShort: "เม.ย.", thFull: "เมษายน", enShort: "Apr", enFull: "April" },
  { index: 5, thShort: "พ.ค.", thFull: "พฤษภาคม", enShort: "May", enFull: "May" },
  { index: 6, thShort: "มิ.ย.", thFull: "มิถุนายน", enShort: "Jun", enFull: "June" },
  { index: 7, thShort: "ก.ค.", thFull: "กรกฎาคม", enShort: "Jul", enFull: "July" },
  { index: 8, thShort: "ส.ค.", thFull: "สิงหาคม", enShort: "Aug", enFull: "August" },
  { index: 9, thShort: "ก.ย.", thFull: "กันยายน", enShort: "Sep", enFull: "September" },
  { index: 10, thShort: "ต.ค.", thFull: "ตุลาคม", enShort: "Oct", enFull: "October" },
  { index: 11, thShort: "พ.ย.", thFull: "พฤศจิกายน", enShort: "Nov", enFull: "November" },
  { index: 12, thShort: "ธ.ค.", thFull: "ธันวาคม", enShort: "Dec", enFull: "December" },
] as const;

export const MOVING_GROUP_ORDER: MovingVehicleGroupId[] = ["tt_sc", "ttev", "fl", "ttl"];

function extractYmdSafe(primary?: string, fallback?: string): string {
  if (primary && /^\d{4}-\d{2}-\d{2}/.test(primary)) return primary.slice(0, 10);
  if (fallback && /^\d{4}-\d{2}-\d{2}/.test(fallback)) return fallback.slice(0, 10);
  return "";
}

function getTransferWeightKgSafe(record: MhTransferRecord): number {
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

function getMaintenanceCostSafe(r: MhMaintenanceRecord): number {
  if (typeof r.actualCost === "number" && !isNaN(r.actualCost) && r.actualCost > 0) {
    return r.actualCost;
  }
  if (typeof r.estimatedCost === "number" && !isNaN(r.estimatedCost) && r.estimatedCost > 0) {
    return r.estimatedCost;
  }
  const parts = typeof r.partsCost === "number" && !isNaN(r.partsCost) ? r.partsCost : 0;
  const labor = typeof r.laborCost === "number" && !isNaN(r.laborCost) ? r.laborCost : 0;
  return Math.max(0, parts + labor);
}

function getFuelCostSafe(r: MhFuelStockRecord): number {
  if (typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost > 0) {
    return r.totalCost;
  }
  if (typeof r.pricePerLiter === "number" && !isNaN(r.pricePerLiter) && r.pricePerLiter > 0) {
    return Math.max(0, (Number(r.qty) || 0) * r.pricePerLiter);
  }
  return 0;
}

function isFuelOutboundSafe(r: MhFuelStockRecord): boolean {
  return (
    String(r.type || "").toLowerCase().includes("outbound") ||
    String(r.type || "").includes("เบิกออก")
  );
}

function getTireOutboundCostSafe(r: MhTireStockRecord): number {
  if (r.transactionType !== "Outbound") return 0;
  const qty = Math.max(0, Number(r.qty) || 0);
  if (typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost > 0) {
    return r.totalCost;
  }
  return Math.max(0, qty * (Number(r.unitCost) || 0));
}

/**
 * Classifies a registered Vehicle entity into one of the 4 Moving Cost fleet categories.
 */
export function classifyRegisteredVehicle(v: Vehicle): MovingVehicleGroupId {
  if (isElectricTractorVehicle(v)) return "ttev";
  if (isTrailerVehicle(v)) return "ttl";
  if (isForkliftVehicle(v)) return "fl";
  if (isClampTruckVehicle(v) || isStandardTractorVehicle(v)) return "tt_sc";
  return "unassigned";
}

/**
 * Computes active fleet counts across the 4 Moving Cost vehicle groups.
 */
export function computeFleetGroupCounts(vehicles: Vehicle[]): FleetGroupCounts {
  const active = vehicles.filter((v) => v.activeStatus !== "Inactive");
  let ttCount = 0;
  let scCount = 0;
  let ttevCount = 0;
  let flCount = 0;
  let ttlCount = 0;

  active.forEach((v) => {
    if (isElectricTractorVehicle(v)) {
      ttevCount++;
    } else if (isTrailerVehicle(v)) {
      ttlCount++;
    } else if (isForkliftVehicle(v)) {
      flCount++;
    } else if (isClampTruckVehicle(v)) {
      scCount++;
    } else if (isStandardTractorVehicle(v)) {
      ttCount++;
    }
  });

  return {
    ttCount,
    scCount,
    ttScTotal: ttCount + scCount,
    ttevCount,
    flCount,
    ttlCount,
  };
}

/**
 * Builds a fast lookup map from normalized vehicle identifiers to their Moving group.
 */
export function buildVehicleGroupLookup(vehicles: Vehicle[]): Map<string, MovingVehicleGroupId> {
  const map = new Map<string, MovingVehicleGroupId>();
  vehicles.forEach((v) => {
    const group = classifyRegisteredVehicle(v);
    if (group === "unassigned") return;
    const keys = [v.vehicleId, v.number, v.id, v.registrationNumber];
    keys.forEach((k) => {
      const norm = String(k || "").trim().toUpperCase();
      if (norm) map.set(norm, group);
    });
  });
  return map;
}

/**
 * Resolves any vehicle reference string (e.g., "TT-01", "FL-02 (โฟล์คลิฟท์)", "SC-01", "หแ-01",
 * "TTL-14", "TTEV-19") into its Moving Cost group using fleet registry lookup + prefix fallback.
 */
export function resolveVehicleGroupFromRef(
  rawRef: string | undefined | null,
  lookup: Map<string, MovingVehicleGroupId>
): MovingVehicleGroupId {
  const cleaned = String(rawRef || "").trim();
  if (!cleaned) return "unassigned";

  const upper = cleaned.toUpperCase();
  const direct = lookup.get(upper);
  if (direct) return direct;

  // Try first whitespace/parenthesis/colon separated token (e.g. "TT-05 (รถหัวลาก)")
  const firstToken = upper.split(/[\s(/:,]+/)[0];
  if (firstToken) {
    const tokenMatch = lookup.get(firstToken);
    if (tokenMatch) return tokenMatch;
  }

  // Important order: check TTEV and TTL before TT so neither is mistaken for TT-
  if (
    /(^|[^A-Z])TTEV[\s-]?\d*/.test(upper) ||
    upper.includes("หัวลากไฟฟ้า") ||
    upper.includes("ELECTRIC TRACTOR")
  ) {
    return "ttev";
  }

  if (
    /(^|[^A-Z])TTL[\s-]?\d*/.test(upper) ||
    upper.includes("หางลาก") ||
    upper.includes("TRAILER")
  ) {
    return "ttl";
  }

  if (
    /(^|[^A-Z])FL[\s-]?\d*/.test(upper) ||
    upper.includes("โฟล์คลิฟท์") ||
    upper.includes("FORKLIFT")
  ) {
    return "fl";
  }

  if (
    /(^|[^A-Z])SC[\s-]?\d*/.test(upper) ||
    upper.includes("หแ-") ||
    upper.startsWith("หแ") ||
    upper.includes("รถคีบ") ||
    upper.includes("CLAMP") ||
    upper.includes("XINYUAN")
  ) {
    return "tt_sc";
  }

  if (
    /(^|[^A-Z])TT[\s-]?\d*/.test(upper) ||
    upper.includes("หัวลาก") ||
    upper.includes("TRACTOR") ||
    upper.includes("TUGGER")
  ) {
    return "tt_sc";
  }

  return "unassigned";
}

function createEmptyRawBuckets(): Record<
  MovingVehicleGroupId,
  { repairCost: number; pmCost: number; fuelCost: number; tireCost: number }
> {
  return {
    tt_sc: { repairCost: 0, pmCost: 0, fuelCost: 0, tireCost: 0 },
    ttev: { repairCost: 0, pmCost: 0, fuelCost: 0, tireCost: 0 },
    fl: { repairCost: 0, pmCost: 0, fuelCost: 0, tireCost: 0 },
    ttl: { repairCost: 0, pmCost: 0, fuelCost: 0, tireCost: 0 },
    unassigned: { repairCost: 0, pmCost: 0, fuelCost: 0, tireCost: 0 },
  };
}

function finalizeBuckets(
  raw: Record<
    MovingVehicleGroupId,
    { repairCost: number; pmCost: number; fuelCost: number; tireCost: number }
  >,
  scopedTon: number
): {
  groups: Record<MovingVehicleGroupId, GroupCostBucket>;
  totalRepairCost: number;
  totalPmCost: number;
  totalRepairPmCost: number;
  totalFuelCost: number;
  totalTireCost: number;
  totalCost: number;
  repairCostPerTon: number | null;
  pmCostPerTon: number | null;
  repairPmCostPerTon: number | null;
  fuelCostPerTon: number | null;
  tireCostPerTon: number | null;
  totalCostPerTon: number | null;
  categoryShares: MovingCategoryShares;
} {
  // All fleet groups including Electric Tractor (TTEV-) are active now that EV Charging is live
  const activeGroupIds: MovingVehicleGroupId[] = ["tt_sc", "ttev", "fl", "ttl", "unassigned"];

  let totalRepairCost = 0;
  let totalPmCost = 0;
  let totalFuelCost = 0;
  let totalTireCost = 0;

  activeGroupIds.forEach((gid) => {
    totalRepairCost += raw[gid].repairCost;
    totalPmCost += raw[gid].pmCost;
    totalFuelCost += raw[gid].fuelCost;
    totalTireCost += raw[gid].tireCost;
  });

  const totalRepairPmCost = totalRepairCost + totalPmCost;
  const totalCost = totalRepairPmCost + totalFuelCost + totalTireCost;
  const repairCostPerTon = scopedTon > 0 ? totalRepairCost / scopedTon : null;
  const pmCostPerTon = scopedTon > 0 ? totalPmCost / scopedTon : null;
  const repairPmCostPerTon = scopedTon > 0 ? totalRepairPmCost / scopedTon : null;
  const fuelCostPerTon = scopedTon > 0 ? totalFuelCost / scopedTon : null;
  const tireCostPerTon = scopedTon > 0 ? totalTireCost / scopedTon : null;
  const totalCostPerTon = scopedTon > 0 ? totalCost / scopedTon : null;
  const categoryShares: MovingCategoryShares = {
    repairPct: totalCost > 0 ? (totalRepairCost / totalCost) * 100 : 0,
    pmPct: totalCost > 0 ? (totalPmCost / totalCost) * 100 : 0,
    fuelPct: totalCost > 0 ? (totalFuelCost / totalCost) * 100 : 0,
    tirePct: totalCost > 0 ? (totalTireCost / totalCost) * 100 : 0,
  };

  const groups = {} as Record<MovingVehicleGroupId, GroupCostBucket>;

  (["tt_sc", "ttev", "fl", "ttl", "unassigned"] as MovingVehicleGroupId[]).forEach((gid) => {
    const r = raw[gid];
    const repairPmCost = r.repairCost + r.pmCost;
    const rawTotal = repairPmCost + r.fuelCost + r.tireCost;

    groups[gid] = {
      groupId: gid,
      repairCost: r.repairCost,
      pmCost: r.pmCost,
      repairPmCost,
      fuelCost: r.fuelCost,
      tireCost: r.tireCost,
      totalCost: rawTotal,
      sharePct: totalCost > 0 ? (rawTotal / totalCost) * 100 : 0,
      costPerTon: scopedTon > 0 ? rawTotal / scopedTon : null,
      isReservedPlaceholder: false,
    };
  });

  return {
    groups,
    totalRepairCost,
    totalPmCost,
    totalRepairPmCost,
    totalFuelCost,
    totalTireCost,
    totalCost,
    repairCostPerTon,
    pmCostPerTon,
    repairPmCostPerTon,
    fuelCostPerTon,
    tireCostPerTon,
    totalCostPerTon,
    categoryShares,
  };
}

/**
 * Computes the complete 12-month Moving Cost (Baht/Ton) summary for a given calendar year.
 */
export function computeAnnualMovingCostSummary(params: {
  year: number;
  scope: MovingScope;
  vehicles: Vehicle[];
  transfers: MhTransferRecord[];
  maintenanceRecords: MhMaintenanceRecord[];
  pmSchedules: MhPmScheduleRecord[];
  fuelRecords: MhFuelStockRecord[];
  tireRecords: MhTireStockRecord[];
  evChargingSessions?: EvChargingSessionRecord[];
}): AnnualMovingCostSummary {
  const {
    year,
    scope,
    vehicles,
    transfers,
    maintenanceRecords,
    pmSchedules,
    fuelRecords,
    tireRecords,
    evChargingSessions = [],
  } = params;

  const yearPrefix = `${year}-`;
  const fleetCounts = computeFleetGroupCounts(vehicles);
  const lookup = buildVehicleGroupLookup(vehicles);

  // Collect all years present across datasets so the year dropdown always has relevant options
  const yearsSet = new Set<number>([new Date().getFullYear(), year]);
  const registerYear = (ymd: string) => {
    if (ymd.length >= 4) {
      const y = Number(ymd.slice(0, 4));
      if (y >= 2020 && y <= 2100) yearsSet.add(y);
    }
  };

  // Per-month accumulators (index 0..11 => Jan..Dec)
  const monthAcc = THAI_MONTHS.map((m) => ({
    month: m,
    tripsCount: 0,
    fgWeightKg: 0,
    rmWeightKg: 0,
    rawBuckets: createEmptyRawBuckets(),
  }));

  const getMonthSlot = (ymd: string) => {
    registerYear(ymd);
    if (!ymd.startsWith(yearPrefix)) return null;
    const mNum = Number(ymd.slice(5, 7));
    if (mNum < 1 || mNum > 12) return null;
    return monthAcc[mNum - 1];
  };

  // 1. Transfers (Weight in Tons, excluding Cancelled)
  transfers.forEach((r) => {
    if (r.status === "Cancelled") return;
    const ymd = extractYmdSafe(r.workingDate, r.createdAt);
    const slot = getMonthSlot(ymd);
    if (!slot) return;

    const kg = getTransferWeightKgSafe(r);
    const isRm = isRmTransferRecord(r);
    if (isRm) {
      slot.rmWeightKg += kg;
    } else {
      slot.fgWeightKg += kg;
    }

    if (
      scope === "all" ||
      (scope === "fg" && !isRm) ||
      (scope === "rm" && isRm)
    ) {
      slot.tripsCount++;
    }
  });

  // 2. Maintenance Work Orders
  maintenanceRecords.forEach((r) => {
    const ymd = extractYmdSafe(r.workingDate, r.createdAt);
    const slot = getMonthSlot(ymd);
    if (!slot) return;
    const cost = getMaintenanceCostSafe(r);
    if (cost <= 0) return;
    const gid = resolveVehicleGroupFromRef(r.vehicleNumber || r.vehicleId, lookup);
    slot.rawBuckets[gid].repairCost += cost;
  });

  // 3. Preventive Maintenance (PM) Completed History
  pmSchedules.forEach((p) => {
    const gid = resolveVehicleGroupFromRef(p.vehicleNumber || p.vehicleId, lookup);
    (p.history || []).forEach((h) => {
      const ymd = extractYmdSafe(h.completedDate, h.recordedAt);
      const slot = getMonthSlot(ymd);
      if (!slot) return;
      const cost = typeof h.cost === "number" && !isNaN(h.cost) && h.cost > 0 ? h.cost : 0;
      if (cost <= 0) return;
      slot.rawBuckets[gid].pmCost += cost;
    });
  });

  // 4. Fuel Outbound Cost
  fuelRecords.forEach((r) => {
    if (!isFuelOutboundSafe(r)) return;
    const ymd = extractYmdSafe(r.workingDate, r.timestamp);
    const slot = getMonthSlot(ymd);
    if (!slot) return;
    const cost = getFuelCostSafe(r);
    if (cost <= 0) return;
    const gid = resolveVehicleGroupFromRef(r.referenceSource, lookup);
    slot.rawBuckets[gid].fuelCost += cost;
  });

  // 5. Tire Outbound Cost
  tireRecords.forEach((r) => {
    if (r.transactionType !== "Outbound") return;
    const ymd = extractYmdSafe(r.date, r.updatedAt);
    const slot = getMonthSlot(ymd);
    if (!slot) return;
    const cost = getTireOutboundCostSafe(r);
    if (cost <= 0) return;
    const gid = resolveVehicleGroupFromRef(r.vehicleNumber || r.vehicleId, lookup);
    slot.rawBuckets[gid].tireCost += cost;
  });

  // 6. EV Charging Electricity Cost (rolled into energy/fuel cost of the EV fleet group)
  evChargingSessions.forEach((sess) => {
    if (sess.status !== "completed") return;
    const ymd = extractYmdSafe(sess.workDate, sess.startTimeIso);
    const slot = getMonthSlot(ymd);
    if (!slot) return;
    const cost = typeof sess.netCostThb === "number" && !isNaN(sess.netCostThb) && sess.netCostThb > 0 ? sess.netCostThb : 0;
    if (cost <= 0) return;
    const resolved = resolveVehicleGroupFromRef(sess.vehicleId, lookup);
    const gid: MovingVehicleGroupId = resolved === "unassigned" ? "ttev" : resolved;
    slot.rawBuckets[gid].fuelCost += cost;
  });

  // Build finalized 12 monthly rows & annual rollup
  const annualRaw = createEmptyRawBuckets();
  let annualTrips = 0;
  let annualFgTon = 0;
  let annualRmTon = 0;

  const months: MonthlyMovingCostRow[] = monthAcc.map((slot) => {
    const fgTon = slot.fgWeightKg / 1000;
    const rmTon = slot.rmWeightKg / 1000;
    const totalTon = fgTon + rmTon;
    const scopedTon = scope === "all" ? totalTon : scope === "fg" ? fgTon : rmTon;

    annualTrips += slot.tripsCount;
    annualFgTon += fgTon;
    annualRmTon += rmTon;

    (["tt_sc", "ttev", "fl", "ttl", "unassigned"] as MovingVehicleGroupId[]).forEach((gid) => {
      annualRaw[gid].repairCost += slot.rawBuckets[gid].repairCost;
      annualRaw[gid].pmCost += slot.rawBuckets[gid].pmCost;
      annualRaw[gid].fuelCost += slot.rawBuckets[gid].fuelCost;
      annualRaw[gid].tireCost += slot.rawBuckets[gid].tireCost;
    });

    const fin = finalizeBuckets(slot.rawBuckets, scopedTon);
    const ym = `${year}-${String(slot.month.index).padStart(2, "0")}`;

    return {
      monthIndex: slot.month.index,
      ym,
      thShort: slot.month.thShort,
      thFull: slot.month.thFull,
      enShort: slot.month.enShort,
      enFull: slot.month.enFull,
      tripsCount: slot.tripsCount,
      fgTon,
      rmTon,
      totalTon,
      scopedTon,
      groups: fin.groups,
      totalRepairCost: fin.totalRepairCost,
      totalPmCost: fin.totalPmCost,
      totalRepairPmCost: fin.totalRepairPmCost,
      totalFuelCost: fin.totalFuelCost,
      totalTireCost: fin.totalTireCost,
      totalCost: fin.totalCost,
      repairCostPerTon: fin.repairCostPerTon,
      pmCostPerTon: fin.pmCostPerTon,
      repairPmCostPerTon: fin.repairPmCostPerTon,
      fuelCostPerTon: fin.fuelCostPerTon,
      tireCostPerTon: fin.tireCostPerTon,
      totalCostPerTon: fin.totalCostPerTon,
      categoryShares: fin.categoryShares,
      hasAnyData: scopedTon > 0 || fin.totalCost > 0,
    };
  });

  const annualTotalTon = annualFgTon + annualRmTon;
  const annualScopedTon =
    scope === "all" ? annualTotalTon : scope === "fg" ? annualFgTon : annualRmTon;
  const annualFin = finalizeBuckets(annualRaw, annualScopedTon);

  return {
    year,
    scope,
    fleetCounts,
    months,
    annual: {
      tripsCount: annualTrips,
      fgTon: annualFgTon,
      rmTon: annualRmTon,
      totalTon: annualTotalTon,
      scopedTon: annualScopedTon,
      groups: annualFin.groups,
      totalRepairCost: annualFin.totalRepairCost,
      totalPmCost: annualFin.totalPmCost,
      totalRepairPmCost: annualFin.totalRepairPmCost,
      totalFuelCost: annualFin.totalFuelCost,
      totalTireCost: annualFin.totalTireCost,
      totalCost: annualFin.totalCost,
      repairCostPerTon: annualFin.repairCostPerTon,
      pmCostPerTon: annualFin.pmCostPerTon,
      repairPmCostPerTon: annualFin.repairPmCostPerTon,
      fuelCostPerTon: annualFin.fuelCostPerTon,
      tireCostPerTon: annualFin.tireCostPerTon,
      totalCostPerTon: annualFin.totalCostPerTon,
      categoryShares: annualFin.categoryShares,
    },
    availableYears: Array.from(yearsSet).sort((a, b) => b - a),
  };
}

/**
 * Computes Moving Cost per Ton for an arbitrary date-filtered period (used on Executive Overview).
 */
export function computePeriodMovingCostSummary(params: {
  vehicles: Vehicle[];
  filteredTransfers: MhTransferRecord[];
  filteredMaintenance: MhMaintenanceRecord[];
  pmSchedules: MhPmScheduleRecord[];
  filteredFuel: MhFuelStockRecord[];
  filteredTires: MhTireStockRecord[];
  filteredEvSessions?: EvChargingSessionRecord[];
  startDate: string;
  endDate: string;
  isAllDates: boolean;
}) {
  const {
    vehicles,
    filteredTransfers,
    filteredMaintenance,
    pmSchedules,
    filteredFuel,
    filteredTires,
    filteredEvSessions = [],
    startDate,
    endDate,
    isAllDates,
  } = params;

  const lookup = buildVehicleGroupLookup(vehicles);
  const raw = createEmptyRawBuckets();

  let totalWeightKg = 0;
  filteredTransfers.forEach((r) => {
    if (r.status === "Cancelled") return;
    totalWeightKg += getTransferWeightKgSafe(r);
  });

  filteredMaintenance.forEach((r) => {
    const cost = getMaintenanceCostSafe(r);
    if (cost <= 0) return;
    const gid = resolveVehicleGroupFromRef(r.vehicleNumber || r.vehicleId, lookup);
    raw[gid].repairCost += cost;
  });

  pmSchedules.forEach((p) => {
    const gid = resolveVehicleGroupFromRef(p.vehicleNumber || p.vehicleId, lookup);
    (p.history || []).forEach((h) => {
      const ymd = extractYmdSafe(h.completedDate, h.recordedAt);
      if (!isAllDates) {
        if (!ymd) return;
        if (startDate && ymd < startDate) return;
        if (endDate && ymd > endDate) return;
      }
      const cost = typeof h.cost === "number" && !isNaN(h.cost) && h.cost > 0 ? h.cost : 0;
      if (cost <= 0) return;
      raw[gid].pmCost += cost;
    });
  });

  filteredFuel.forEach((r) => {
    if (!isFuelOutboundSafe(r)) return;
    const cost = getFuelCostSafe(r);
    if (cost <= 0) return;
    const gid = resolveVehicleGroupFromRef(r.referenceSource, lookup);
    raw[gid].fuelCost += cost;
  });

  filteredTires.forEach((r) => {
    if (r.transactionType !== "Outbound") return;
    const cost = getTireOutboundCostSafe(r);
    if (cost <= 0) return;
    const gid = resolveVehicleGroupFromRef(r.vehicleNumber || r.vehicleId, lookup);
    raw[gid].tireCost += cost;
  });

  filteredEvSessions.forEach((sess) => {
    if (sess.status !== "completed") return;
    const cost = typeof sess.netCostThb === "number" && !isNaN(sess.netCostThb) && sess.netCostThb > 0 ? sess.netCostThb : 0;
    if (cost <= 0) return;
    const resolved = resolveVehicleGroupFromRef(sess.vehicleId, lookup);
    const gid: MovingVehicleGroupId = resolved === "unassigned" ? "ttev" : resolved;
    raw[gid].fuelCost += cost;
  });

  const totalTon = totalWeightKg / 1000;
  return {
    totalTon,
    ...finalizeBuckets(raw, totalTon),
  };
}

/**
 * Returns formatted display title & subtitle for each of the 4 Moving fleet groups.
 */
export function getMovingGroupDisplayMeta(
  groupId: MovingVehicleGroupId,
  counts: FleetGroupCounts,
  isEn: boolean
): { name: string; codeTag: string; countLabel: string } {
  switch (groupId) {
    case "tt_sc": {
      const ttNum = counts.ttCount || 13;
      const scNum = counts.scCount || 1;
      return {
        name: isEn ? `Tractor TT- (${ttNum}) + Clamp SC- (${scNum})` : `รถหัวลาก TT- (${ttNum}) + รถคีบ SC- (${scNum})`,
        codeTag: "TT- + SC-",
        countLabel: isEn ? `${ttNum + scNum} units` : `${ttNum + scNum} คัน`,
      };
    }
    case "ttev": {
      const evNum = counts.ttevCount || 9;
      return {
        name: isEn ? `Electric Tractor TTEV- (${evNum})` : `หัวลากไฟฟ้า TTEV- (${evNum})`,
        codeTag: "TTEV-",
        countLabel: isEn ? `${evNum} units` : `${evNum} คัน`,
      };
    }
    case "fl": {
      const flNum = counts.flCount || 7;
      return {
        name: isEn ? `Forklift FL- (${flNum})` : `รถโฟล์คลิฟท์ FL- (${flNum})`,
        codeTag: "FL-",
        countLabel: isEn ? `${flNum} units` : `${flNum} คัน`,
      };
    }
    case "ttl": {
      const ttlNum = counts.ttlCount || 61;
      return {
        name: isEn ? `Trailer TTL- (${ttlNum})` : `หางลาก TTL- (${ttlNum})`,
        codeTag: "TTL-",
        countLabel: isEn ? `${ttlNum} units` : `${ttlNum} คัน`,
      };
    }
    default:
      return {
        name: isEn ? "Unassigned / General Vehicle Cost" : "รายการไม่ระบุรหัสรถ / อื่นๆ",
        codeTag: "OTHER",
        countLabel: "-",
      };
  }
}

// ============================================================================
// Pre-Aggregated Monthly Summary Builder & Fast-Path Reader (12 reads/year)
// ============================================================================

function getTransferDurationSecondsSafe(record: MhTransferRecord): number | null {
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

function getTransferBundlesSafe(record: MhTransferRecord): number {
  if (typeof record.totalBundles === "number" && !isNaN(record.totalBundles)) {
    return Math.max(0, record.totalBundles);
  }
  if (typeof record.quantity === "number" && !isNaN(record.quantity)) {
    return Math.max(0, record.quantity);
  }
  return 0;
}

/**
 * Builds a complete MhMonthlySummaryDoc for a single YYYY-MM month using the exact same
 * formulas as MaterialHandlingReportView and MonthlyMovingCostTab.
 */
export function buildMhMonthlySummaryDocForMonth(params: {
  monthKey: string; // YYYY-MM
  vehicles: Vehicle[];
  transfers: MhTransferRecord[];
  maintenanceRecords: MhMaintenanceRecord[];
  pmSchedules: MhPmScheduleRecord[];
  fuelRecords: MhFuelStockRecord[];
  tireRecords: MhTireStockRecord[];
  dailyDuties?: MhDailyDutyRecord[];
  preStartRecords?: MhPreStartInspectionRecord[];
  existingMigratedDomains?: MhMonthlySummaryDoc["migratedDomains"];
  updatedBy?: string;
}): MhMonthlySummaryDoc {
  const {
    monthKey,
    vehicles,
    transfers,
    maintenanceRecords,
    pmSchedules,
    fuelRecords,
    tireRecords,
    dailyDuties = [],
    preStartRecords = [],
    existingMigratedDomains,
    updatedBy = "System Rollup",
  } = params;

  const year = Number(monthKey.slice(0, 4)) || new Date().getFullYear();
  const month = Number(monthKey.slice(5, 7)) || 1;
  const prefix = `${monthKey}-`;
  const lookup = buildVehicleGroupLookup(vehicles);
  const rawBuckets = createEmptyRawBuckets();

  // 1. Transfers
  let tripsCount = 0;
  let fgTrips = 0;
  let rmTrips = 0;
  let fgWeightKg = 0;
  let rmWeightKg = 0;
  let totalBundles = 0;
  let slaEvaluated = 0;
  let slaOnTime = 0;
  let slaOverdue = 0;

  transfers.forEach((r) => {
    if (r.status === "Cancelled") return;
    const ymd = extractYmdSafe(r.workingDate, r.createdAt);
    if (!ymd.startsWith(prefix)) return;
    tripsCount += 1;
    const kg = getTransferWeightKgSafe(r);
    const isRm = isRmTransferRecord(r);
    if (isRm) {
      rmTrips += 1;
      rmWeightKg += kg;
    } else {
      fgTrips += 1;
      fgWeightKg += kg;
    }
    totalBundles += getTransferBundlesSafe(r);
    const secs = getTransferDurationSecondsSafe(r);
    const hasSla = secs !== null || typeof r.isSlaOverdue === "boolean";
    if (hasSla) {
      slaEvaluated += 1;
      const overdue =
        typeof r.isSlaOverdue === "boolean"
          ? r.isSlaOverdue
          : secs !== null && secs > 1200;
      if (overdue) slaOverdue += 1;
      else slaOnTime += 1;
    }
  });

  // 2. Maintenance
  let totalJobs = 0;
  let completedJobs = 0;
  let totalRepairCost = 0;
  maintenanceRecords.forEach((r) => {
    const ymd = extractYmdSafe(r.workingDate, r.createdAt);
    if (!ymd.startsWith(prefix)) return;
    totalJobs += 1;
    if (
      r.status === "Completed" ||
      r.workflowStage === "Completed" ||
      r.progressStatus === "Completed"
    ) {
      completedJobs += 1;
    }
    const cost = getMaintenanceCostSafe(r);
    if (cost > 0) {
      totalRepairCost += cost;
      const gid = resolveVehicleGroupFromRef(r.vehicleNumber || r.vehicleId, lookup);
      rawBuckets[gid].repairCost += cost;
    }
  });

  // 3. PM History
  let pmCompleted = 0;
  let totalPmCost = 0;
  pmSchedules.forEach((p) => {
    const gid = resolveVehicleGroupFromRef(p.vehicleNumber || p.vehicleId, lookup);
    (p.history || []).forEach((h) => {
      const ymd = extractYmdSafe(h.completedDate, h.recordedAt);
      if (!ymd.startsWith(prefix)) return;
      pmCompleted += 1;
      const cost = typeof h.cost === "number" && !isNaN(h.cost) && h.cost > 0 ? h.cost : 0;
      if (cost > 0) {
        totalPmCost += cost;
        rawBuckets[gid].pmCost += cost;
      }
    });
  });

  // 4. Fuel
  let inboundLiters = 0;
  let outboundLiters = 0;
  let dieselOut = 0;
  let gasolineOut = 0;
  let fuelOutboundCost = 0;
  let outboundTxCount = 0;
  fuelRecords.forEach((r) => {
    const ymd = extractYmdSafe(r.workingDate, r.timestamp);
    if (!ymd.startsWith(prefix)) return;
    const qty = Math.max(0, Number(r.qty) || 0);
    if (isFuelOutboundSafe(r)) {
      outboundLiters += qty;
      outboundTxCount += 1;
      const isDiesel =
        String(r.fuelType || "").toLowerCase().includes("diesel") ||
        String(r.fuelType || "").includes("ดีเซล");
      if (isDiesel) dieselOut += qty;
      else gasolineOut += qty;
      const cost = getFuelCostSafe(r);
      if (cost > 0) {
        fuelOutboundCost += cost;
        const gid = resolveVehicleGroupFromRef(r.referenceSource, lookup);
        rawBuckets[gid].fuelCost += cost;
      }
    } else {
      inboundLiters += qty;
    }
  });

  // 5. Tire
  let inboundQty = 0;
  let outboundQty = 0;
  let inboundCost = 0;
  let tireOutboundCost = 0;
  tireRecords.forEach((r) => {
    const ymd = extractYmdSafe(r.date, r.updatedAt);
    if (!ymd.startsWith(prefix)) return;
    const qty = Math.max(0, Number(r.qty) || 0);
    if (r.transactionType === "Outbound") {
      outboundQty += qty;
      const cost = getTireOutboundCostSafe(r);
      if (cost > 0) {
        tireOutboundCost += cost;
        const gid = resolveVehicleGroupFromRef(r.vehicleNumber || r.vehicleId, lookup);
        rawBuckets[gid].tireCost += cost;
      }
    } else {
      inboundQty += qty;
      const cost =
        typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost > 0
          ? r.totalCost
          : Math.max(0, qty * (Number(r.unitCost) || 0));
      inboundCost += cost;
    }
  });

  // 6. Daily Duty & Pre-Start
  let dailyDutyCount = 0;
  dailyDuties.forEach((d) => {
    const ymd = extractYmdSafe(d.workingDate, d.createdAt);
    if (ymd.startsWith(prefix)) dailyDutyCount += 1;
  });

  let preTotal = 0;
  let prePassed = 0;
  let preGrounded = 0;
  preStartRecords.forEach((p) => {
    const ymd = extractYmdSafe(p.inspectionDate, p.createdAt);
    if (!ymd.startsWith(prefix)) return;
    preTotal += 1;
    const passed =
      String(p.overallResult || "").toLowerCase().includes("passed") ||
      String(p.overallResult || "").includes("พร้อมใช้งาน");
    if (passed) prePassed += 1;
    else preGrounded += 1;
  });

  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")} ${now.toTimeString().slice(0, 8)}`;

  return {
    id: `MH_SUMMARY_${monthKey}`,
    monthKey,
    year,
    month,
    transfers: {
      tripsCount,
      fgTrips,
      rmTrips,
      fgWeightKg: Math.round(fgWeightKg),
      rmWeightKg: Math.round(rmWeightKg),
      totalWeightKg: Math.round(fgWeightKg + rmWeightKg),
      totalBundles: Math.round(totalBundles),
      slaEvaluated,
      slaOnTime,
      slaOverdue,
    },
    movingCostByGroup: rawBuckets,
    fuel: {
      inboundLiters: Number(inboundLiters.toFixed(2)),
      outboundLiters: Number(outboundLiters.toFixed(2)),
      dieselOut: Number(dieselOut.toFixed(2)),
      gasolineOut: Number(gasolineOut.toFixed(2)),
      outboundCost: Number(fuelOutboundCost.toFixed(2)),
      outboundTxCount,
    },
    tire: {
      inboundQty,
      outboundQty,
      inboundCost: Number(inboundCost.toFixed(2)),
      outboundCost: Number(tireOutboundCost.toFixed(2)),
    },
    maintenance: {
      totalJobs,
      completedJobs,
      repairCost: Number(totalRepairCost.toFixed(2)),
      pmCompleted,
      pmCost: Number(totalPmCost.toFixed(2)),
    },
    dailyDutyCount,
    preStart: {
      total: preTotal,
      passed: prePassed,
      grounded: preGrounded,
    },
    ...(existingMigratedDomains ? { migratedDomains: existingMigratedDomains } : {}),
    updatedAt: stamp,
    updatedBy: updatedBy.slice(0, 128),
  };
}

/**
 * Fast-path: computes the complete 12-month AnnualMovingCostSummary directly from
 * up to 12 pre-aggregated MhMonthlySummaryDoc documents (12 Firestore reads/year!).
 */
export function computeAnnualMovingCostSummaryFromMonthlyDocs(params: {
  year: number;
  scope: MovingScope;
  vehicles: Vehicle[];
  monthlyDocs: MhMonthlySummaryDoc[];
  evChargingSessions?: EvChargingSessionRecord[];
  availableYears?: number[];
}): AnnualMovingCostSummary {
  const { year, scope, vehicles, monthlyDocs, evChargingSessions = [], availableYears } = params;
  const fleetCounts = computeFleetGroupCounts(vehicles);
  const lookup = buildVehicleGroupLookup(vehicles);
  const byMonth = new Map<number, MhMonthlySummaryDoc>();
  const yearsSet = new Set<number>([new Date().getFullYear(), year, ...(availableYears || [])]);

  monthlyDocs.forEach((d) => {
    if (d && d.year >= 2020 && d.year <= 2100) {
      yearsSet.add(d.year);
      if (d.year === year && d.month >= 1 && d.month <= 12) {
        byMonth.set(d.month, d);
      }
    }
  });

  // Aggregate EV electricity cost by month (1..12) and vehicle group
  const evCostByMonthGroup = new Map<number, Record<MovingVehicleGroupId, number>>();
  evChargingSessions.forEach((sess) => {
    if (sess.status !== "completed") return;
    const ymd = extractYmdSafe(sess.workDate, sess.startTimeIso);
    if (!ymd) return;
    const y = Number(ymd.slice(0, 4));
    const mo = Number(ymd.slice(5, 7));
    if (y >= 2020 && y <= 2100) yearsSet.add(y);
    if (y !== year || mo < 1 || mo > 12) return;
    const cost = typeof sess.netCostThb === "number" && !isNaN(sess.netCostThb) && sess.netCostThb > 0 ? sess.netCostThb : 0;
    if (cost <= 0) return;
    const resolved = resolveVehicleGroupFromRef(sess.vehicleId, lookup);
    const gid: MovingVehicleGroupId = resolved === "unassigned" ? "ttev" : resolved;
    const rec = evCostByMonthGroup.get(mo) || { tt_sc: 0, ttev: 0, fl: 0, ttl: 0, unassigned: 0 };
    rec[gid] += cost;
    evCostByMonthGroup.set(mo, rec);
  });

  const annualRaw = createEmptyRawBuckets();
  let annualTrips = 0;
  let annualFgTon = 0;
  let annualRmTon = 0;

  const months: MonthlyMovingCostRow[] = THAI_MONTHS.map((m) => {
    const docItem = byMonth.get(m.index);
    const raw = createEmptyRawBuckets();
    if (docItem?.movingCostByGroup) {
      (["tt_sc", "ttev", "fl", "ttl", "unassigned"] as MovingVehicleGroupId[]).forEach((gid) => {
        const g = docItem.movingCostByGroup?.[gid];
        if (g) {
          raw[gid].repairCost = Number(g.repairCost) || 0;
          raw[gid].pmCost = Number(g.pmCost) || 0;
          raw[gid].fuelCost = Number(g.fuelCost) || 0;
          raw[gid].tireCost = Number(g.tireCost) || 0;
        }
      });
    }
    const evMo = evCostByMonthGroup.get(m.index);
    if (evMo) {
      (["tt_sc", "ttev", "fl", "ttl", "unassigned"] as MovingVehicleGroupId[]).forEach((gid) => {
        raw[gid].fuelCost += evMo[gid] || 0;
      });
    }

    const fgTon = (Number(docItem?.transfers?.fgWeightKg) || 0) / 1000;
    const rmTon = (Number(docItem?.transfers?.rmWeightKg) || 0) / 1000;
    const totalTon = fgTon + rmTon;
    const scopedTon = scope === "all" ? totalTon : scope === "fg" ? fgTon : rmTon;

    const tripsCount =
      scope === "all"
        ? Number(docItem?.transfers?.tripsCount) || 0
        : scope === "fg"
        ? Number(docItem?.transfers?.fgTrips) || 0
        : Number(docItem?.transfers?.rmTrips) || 0;

    annualTrips += tripsCount;
    annualFgTon += fgTon;
    annualRmTon += rmTon;

    (["tt_sc", "ttev", "fl", "ttl", "unassigned"] as MovingVehicleGroupId[]).forEach((gid) => {
      annualRaw[gid].repairCost += raw[gid].repairCost;
      annualRaw[gid].pmCost += raw[gid].pmCost;
      annualRaw[gid].fuelCost += raw[gid].fuelCost;
      annualRaw[gid].tireCost += raw[gid].tireCost;
    });

    const fin = finalizeBuckets(raw, scopedTon);
    const ym = `${year}-${String(m.index).padStart(2, "0")}`;

    return {
      monthIndex: m.index,
      ym,
      thShort: m.thShort,
      thFull: m.thFull,
      enShort: m.enShort,
      enFull: m.enFull,
      tripsCount,
      fgTon,
      rmTon,
      totalTon,
      scopedTon,
      groups: fin.groups,
      totalRepairCost: fin.totalRepairCost,
      totalPmCost: fin.totalPmCost,
      totalRepairPmCost: fin.totalRepairPmCost,
      totalFuelCost: fin.totalFuelCost,
      totalTireCost: fin.totalTireCost,
      totalCost: fin.totalCost,
      repairCostPerTon: fin.repairCostPerTon,
      pmCostPerTon: fin.pmCostPerTon,
      repairPmCostPerTon: fin.repairPmCostPerTon,
      fuelCostPerTon: fin.fuelCostPerTon,
      tireCostPerTon: fin.tireCostPerTon,
      totalCostPerTon: fin.totalCostPerTon,
      categoryShares: fin.categoryShares,
      hasAnyData: scopedTon > 0 || fin.totalCost > 0,
    };
  });

  const annualTotalTon = annualFgTon + annualRmTon;
  const annualScopedTon =
    scope === "all" ? annualTotalTon : scope === "fg" ? annualFgTon : annualRmTon;
  const annualFin = finalizeBuckets(annualRaw, annualScopedTon);

  return {
    year,
    scope,
    fleetCounts,
    months,
    annual: {
      tripsCount: annualTrips,
      fgTon: annualFgTon,
      rmTon: annualRmTon,
      totalTon: annualTotalTon,
      scopedTon: annualScopedTon,
      groups: annualFin.groups,
      totalRepairCost: annualFin.totalRepairCost,
      totalPmCost: annualFin.totalPmCost,
      totalRepairPmCost: annualFin.totalRepairPmCost,
      totalFuelCost: annualFin.totalFuelCost,
      totalTireCost: annualFin.totalTireCost,
      totalCost: annualFin.totalCost,
      repairCostPerTon: annualFin.repairCostPerTon,
      pmCostPerTon: annualFin.pmCostPerTon,
      repairPmCostPerTon: annualFin.repairPmCostPerTon,
      fuelCostPerTon: annualFin.fuelCostPerTon,
      tireCostPerTon: annualFin.tireCostPerTon,
      totalCostPerTon: annualFin.totalCostPerTon,
      categoryShares: annualFin.categoryShares,
    },
    availableYears: Array.from(yearsSet).sort((a, b) => b - a),
  };
}

