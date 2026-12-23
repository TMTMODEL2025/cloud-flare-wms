/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Vehicle } from "../types/officer";
import {
  MhFuelStockRecord,
  MhMaintenanceRecord,
  MhPmScheduleRecord,
  MhPreStartInspectionRecord,
  MhTireStockRecord,
  MhTransferRecord,
} from "../services/forkliftDataService";
import {
  VehicleMonthlyMeterOverride,
  VehicleMonthlyMeterOverrideDoc,
  VehiclePerfGroupKey,
  VehiclePerfTargetConfig,
} from "../services/vehiclePerformanceService";
import { EvChargingSessionRecord } from "../services/evChargingService";
import {
  THAI_MONTHS,
  classifyRegisteredVehicle,
} from "./movingCostReport";
import {
  isElectricTractorVehicle,
  isTrailerVehicle,
} from "./vehicleHelpers";

export type VehiclePowerType = "ice" | "ev" | "trailer";
export type VehicleMeterSource = "override" | "mixed" | "prestart" | "none";
export type VehicleAnomalySeverity = "error" | "warning" | "info";
export type VehicleAnomalyCode =
  | "negative_km_delta"
  | "negative_hour_delta"
  | "missing_hours_with_trips"
  | "missing_km_with_trips"
  | "missing_tonnage_with_cost"
  | "missing_target_km"
  | "fuel_rate_outlier"
  | "single_meter_reading";

export interface VehicleAnomaly {
  id: string;
  vehicleId: string;
  monthKey: string;
  code: VehicleAnomalyCode;
  severity: VehicleAnomalySeverity;
  messageTh: string;
  messageEn: string;
}

export interface VehicleProfile {
  vehicleId: string;
  displayName: string;
  description: string;
  vehicleType: string;
  engineType: string;
  groupId: VehiclePerfGroupKey | "other";
  powerType: VehiclePowerType;
  capacityTon: number;
  activeStatus: "Active" | "Inactive";
  operationalStatus: string;
  registrationNumber: string;
  isFromMaster: boolean;
}

export interface VehicleMonthlyMetrics {
  vehicleId: string;
  monthIndex: number; // 1..12
  monthKey: string; // YYYY-MM
  year: number;

  // Auto-pulled raw Pre-Start meter readings (for Closing Meter Override modal comparison)
  autoStartKm: number | null;
  autoEndKm: number | null;
  autoStartHours: number | null;
  autoEndHours: number | null;
  preStartReadingCount: number;
  overrideApplied: VehicleMonthlyMeterOverride | null;
  meterSource: VehicleMeterSource;

  // Resolved meters
  startKm: number | null;
  endKm: number | null;
  startHours: number | null;
  endHours: number | null;

  // 10 Core KPIs
  actualDistanceKm: number | null; // KPI 1
  targetDistanceKm: number; // KPI 2 (0 if not configured)
  performanceGapKm: number | null; // KPI 3
  achievementPct: number | null; // KPI 4
  totalTrips: number; // KPI 5
  operatingHours: number | null; // KPI 6 (STRICTLY Hour-Meter delta!)
  tripsPerHour: number | null; // KPI 7
  costPerTon: number | null; // KPI 8
  fuelLitersPerHour: number | null; // KPI 9 (ICE only)
  evKwhPerHour: number | null; // KPI 10 (EV only — null pending external EV data)

  // Supporting Real Operational Metrics
  totalTon: number;
  transferDurationMinutes: number;
  timedTripsCount: number;
  avgTripMinutes: number | null;
  avgLoadTonPerTrip: number | null;
  capacityUtilizationPct: number | null;

  // Fuel & EV raw consumption
  fuelLiters: number;
  kmPerLiter: number | null;
  evEnergyKwh: number | null; // Reserved null until external EV data integration

  // Direct Costs Breakdown
  fuelCost: number;
  evEnergyCost: number | null; // Reserved null until external EV data integration
  repairCost: number;
  pmCost: number;
  tireCost: number;
  totalCost: number;
  repairCostPerTon: number | null;
  pmCostPerTon: number | null;
  fuelCostPerTon: number | null;
  tireCostPerTon: number | null;

  anomalies: VehicleAnomaly[];
  hasAnyActivity: boolean;
}

export interface KpiComparisonDelta {
  actualDistanceKmDiff: number | null;
  actualDistancePctDiff: number | null;
  achievementPctDiff: number | null;
  totalTripsDiff: number | null;
  totalTripsPctDiff: number | null;
  operatingHoursDiff: number | null;
  tripsPerHourDiff: number | null;
  costPerTonDiff: number | null;
  costPerTonPctDiff: number | null;
  fuelLitersPerHourDiff: number | null;
  fuelLitersPerHourPctDiff: number | null;
}

export interface VehiclePeriodPerformance {
  profile: VehicleProfile;
  periodLabelTh: string;
  periodLabelEn: string;
  monthKey: string; // YYYY-MM or YYYY-ALL
  isAnnualYtd: boolean;
  monthsCountedForTarget: number;

  // Resolved meters for selected period (month or first/last of year)
  autoStartKm: number | null;
  autoEndKm: number | null;
  autoStartHours: number | null;
  autoEndHours: number | null;
  preStartReadingCount: number;
  overrideApplied: VehicleMonthlyMeterOverride | null;
  meterSource: VehicleMeterSource;
  startKm: number | null;
  endKm: number | null;
  startHours: number | null;
  endHours: number | null;

  // 10 Core KPIs
  actualDistanceKm: number | null;
  targetDistanceKm: number;
  monthlyTargetKm: number;
  performanceGapKm: number | null;
  achievementPct: number | null;
  totalTrips: number;
  operatingHours: number | null;
  tripsPerHour: number | null;
  costPerTon: number | null;
  fuelLitersPerHour: number | null;
  evKwhPerHour: number | null;

  // Supporting Real Operational Metrics
  totalTon: number;
  transferDurationMinutes: number;
  timedTripsCount: number;
  avgTripMinutes: number | null;
  avgLoadTonPerTrip: number | null;
  capacityUtilizationPct: number | null;
  fuelLiters: number;
  kmPerLiter: number | null;
  evEnergyKwh: number | null;

  // Cost Breakdown
  fuelCost: number;
  evEnergyCost: number | null;
  repairCost: number;
  pmCost: number;
  tireCost: number;
  totalCost: number;
  repairCostPerTon: number | null;
  pmCostPerTon: number | null;
  fuelCostPerTon: number | null;
  tireCostPerTon: number | null;

  // Comparisons
  mom: KpiComparisonDelta | null;
  yoy: KpiComparisonDelta | null;
  prevPeriodSnapshot: {
    actualDistanceKm: number | null;
    totalTrips: number;
    operatingHours: number | null;
    costPerTon: number | null;
    fuelLitersPerHour: number | null;
  } | null;
  prevYearSnapshot: {
    actualDistanceKm: number | null;
    totalTrips: number;
    operatingHours: number | null;
    costPerTon: number | null;
    fuelLitersPerHour: number | null;
  } | null;

  // Full 12-month series for selected year (for instant per-vehicle drilldown)
  monthlySeries: VehicleMonthlyMetrics[];
  anomalies: VehicleAnomaly[];
  hasAnyActivity: boolean;
}

export interface FleetAggregatedKpis {
  vehicleCount: number;
  activeWithDataCount: number;
  vehiclesWithDistanceCount: number;
  vehiclesWithHoursCount: number;
  vehiclesMeetingTargetCount: number;
  vehiclesWithTargetCount: number;

  actualDistanceKm: number | null;
  targetDistanceKm: number;
  performanceGapKm: number | null;
  achievementPct: number | null;
  totalTrips: number;
  operatingHours: number | null;
  tripsPerHour: number | null;
  totalTon: number;
  transferDurationMinutes: number;
  avgTripMinutes: number | null;

  fuelLiters: number;
  fuelLitersPerHour: number | null; // Computed ONLY over ICE vehicles with valid hours
  kmPerLiter: number | null;
  evEnergyKwh: number | null;
  evKwhPerHour: number | null;

  fuelCost: number;
  evEnergyCost: number | null;
  repairCost: number;
  pmCost: number;
  tireCost: number;
  totalCost: number;
  costPerTon: number | null;
  repairCostPerTon: number | null;
  pmCostPerTon: number | null;
  fuelCostPerTon: number | null;
  tireCostPerTon: number | null;
}

export interface FleetMonthlyTrendRow extends FleetAggregatedKpis {
  monthIndex: number;
  monthKey: string;
  thShort: string;
  thFull: string;
  enShort: string;
  enFull: string;
  yoyActualDistanceKm: number | null;
  yoyTotalTrips: number;
  yoyCostPerTon: number | null;
  yoyFuelLitersPerHour: number | null;
  yoyAchievementPct: number | null;
  hasAnyData: boolean;
}

export interface VehiclePerformanceDataset {
  year: number;
  selectedMonth: number | "all";
  availableYears: number[];
  vehicles: VehiclePeriodPerformance[];
  fleetSummary: FleetAggregatedKpis;
  fleetMom: KpiComparisonDelta | null;
  fleetYoy: KpiComparisonDelta | null;
  iceSummary: FleetAggregatedKpis;
  evSummary: FleetAggregatedKpis;
  trailerSummary: FleetAggregatedKpis;
  groupSummaries: Record<VehiclePerfGroupKey, FleetAggregatedKpis>;
  monthlyTrend: FleetMonthlyTrendRow[];
  anomalies: VehicleAnomaly[];
  groupAvgFuelRate: Record<string, number | null>;
}

// ============================================================================
// Pure Extraction & Normalization Helpers
// ============================================================================

function extractYmd(primary?: string, fallback?: string): string {
  if (primary && /^\d{4}-\d{2}-\d{2}/.test(primary)) return primary.slice(0, 10);
  if (fallback && /^\d{4}-\d{2}-\d{2}/.test(fallback)) return fallback.slice(0, 10);
  return "";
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

function getTransferDurationMinutes(record: MhTransferRecord): number | null {
  if (record.status === "Cancelled") return null;
  if (typeof record.durationSeconds === "number" && !isNaN(record.durationSeconds) && record.durationSeconds > 0) {
    return record.durationSeconds / 60;
  }
  if (typeof record.startTimeMs === "number" && typeof record.endTimeMs === "number" && record.endTimeMs > record.startTimeMs) {
    return (record.endTimeMs - record.startTimeMs) / 60000;
  }
  if (typeof record.durationMinutes === "number" && !isNaN(record.durationMinutes) && record.durationMinutes > 0) {
    return record.durationMinutes;
  }
  return null;
}

function getMaintenanceCost(r: MhMaintenanceRecord): number {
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

function isFuelOutbound(r: MhFuelStockRecord): boolean {
  return (
    String(r.type || "").toLowerCase().includes("outbound") ||
    String(r.type || "").includes("เบิกออก")
  );
}

function getFuelCost(r: MhFuelStockRecord): number {
  if (typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost > 0) {
    return r.totalCost;
  }
  if (typeof r.pricePerLiter === "number" && !isNaN(r.pricePerLiter) && r.pricePerLiter > 0) {
    return Math.max(0, (Number(r.qty) || 0) * r.pricePerLiter);
  }
  return 0;
}

function getTireOutboundCost(r: MhTireStockRecord): number {
  if (r.transactionType !== "Outbound") return 0;
  const qty = Math.max(0, Number(r.qty) || 0);
  if (typeof r.totalCost === "number" && !isNaN(r.totalCost) && r.totalCost > 0) {
    return r.totalCost;
  }
  return Math.max(0, qty * (Number(r.unitCost) || 0));
}

function detectPowerType(v: Vehicle): VehiclePowerType {
  if (isTrailerVehicle(v)) return "trailer";
  if (isElectricTractorVehicle(v)) return "ev";
  const combined = `${v.vehicleId || ""} ${v.vehicleType || ""} ${v.engineType || ""} ${v.description || ""}`.toUpperCase();
  if (
    combined.includes("TTEV") ||
    combined.includes("ELECTRIC") ||
    combined.includes("ไฟฟ้า") ||
    /\bEV\b/.test(combined)
  ) {
    return "ev";
  }
  return "ice";
}

function inferGroupAndPowerFromId(rawId: string): {
  groupId: VehiclePerfGroupKey | "other";
  powerType: VehiclePowerType;
} {
  const upper = rawId.toUpperCase();
  if (/(^|[^A-Z])TTEV[\s-]?\d*/.test(upper) || upper.includes("ไฟฟ้า")) {
    return { groupId: "ttev", powerType: "ev" };
  }
  if (/(^|[^A-Z])TTL[\s-]?\d*/.test(upper) || upper.includes("หางลาก")) {
    return { groupId: "ttl", powerType: "trailer" };
  }
  if (/(^|[^A-Z])FL[\s-]?\d*/.test(upper)) {
    return { groupId: "fl", powerType: "ice" };
  }
  if (/(^|[^A-Z])(TT|SC)[\s-]?\d*/.test(upper) || upper.startsWith("หแ")) {
    return { groupId: "tt_sc", powerType: "ice" };
  }
  return { groupId: "other", powerType: "ice" };
}

function buildCanonicalVehicleResolver(vehicles: Vehicle[]): {
  profiles: Map<string, VehicleProfile>;
  resolveId: (rawRef?: string | null) => string | null;
} {
  const profiles = new Map<string, VehicleProfile>();
  const aliasMap = new Map<string, string>();

  vehicles.forEach((v) => {
    const canonical = String(v.vehicleId || v.number || v.id || "").trim().toUpperCase();
    if (!canonical) return;
    const rawGroup = classifyRegisteredVehicle(v);
    const groupId: VehiclePerfGroupKey | "other" =
      rawGroup === "unassigned" ? "other" : rawGroup;
    const powerType = detectPowerType(v);

    profiles.set(canonical, {
      vehicleId: canonical,
      displayName: canonical,
      description: String(v.description || v.type || "").trim(),
      vehicleType: String(v.vehicleType || v.type || "").trim(),
      engineType: String(v.engineType || "").trim(),
      groupId,
      powerType,
      capacityTon: Number(v.capacityTon) > 0 ? Number(v.capacityTon) : 0,
      activeStatus: v.activeStatus === "Inactive" ? "Inactive" : "Active",
      operationalStatus: String(v.operationalStatus || v.status || "Available"),
      registrationNumber: String(v.registrationNumber || "").trim(),
      isFromMaster: true,
    });

    [v.vehicleId, v.number, v.id, v.registrationNumber].forEach((alias) => {
      const norm = String(alias || "").trim().toUpperCase();
      if (norm) {
        aliasMap.set(norm, canonical);
        const compact = norm.replace(/[\s-]+/g, "");
        if (compact) aliasMap.set(compact, canonical);
      }
    });
  });

  const resolveId = (rawRef?: string | null): string | null => {
    const cleaned = String(rawRef || "").trim();
    if (!cleaned) return null;
    const upper = cleaned.toUpperCase();

    const direct = aliasMap.get(upper);
    if (direct) return direct;

    const firstToken = upper.split(/[\s(/:,]+/)[0];
    if (firstToken) {
      const tokenMatch = aliasMap.get(firstToken);
      if (tokenMatch) return tokenMatch;
      const compactToken = firstToken.replace(/[\s-]+/g, "");
      const compactMatch = aliasMap.get(compactToken);
      if (compactMatch) return compactMatch;
    }

    // Try pattern extraction for known fleet codes inside descriptive text (e.g. "เติมน้ำมัน TT-05")
    const codeMatch = upper.match(/\b(TTEV|TTL|TT|SC|FL)[-\s]?(\d{1,3})\b/);
    if (codeMatch) {
      const prefix = codeMatch[1];
      const num = codeMatch[2].padStart(2, "0");
      const candidateDash = `${prefix}-${num}`;
      const candidateRaw = `${prefix}-${codeMatch[2]}`;
      if (aliasMap.has(candidateDash)) return aliasMap.get(candidateDash)!;
      if (aliasMap.has(candidateRaw)) return aliasMap.get(candidateRaw)!;
      const compact = `${prefix}${num}`;
      if (aliasMap.has(compact)) return aliasMap.get(compact)!;
      return candidateDash;
    }

    return null;
  };

  return { profiles, resolveId };
}

function getPreviousMonthKey(monthKey: string): string {
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));
  if (month === 1) {
    return `${year - 1}-12`;
  }
  return `${year}-${String(month - 1).padStart(2, "0")}`;
}

function computeDelta(
  curr: {
    actualDistanceKm: number | null;
    achievementPct: number | null;
    totalTrips: number;
    operatingHours: number | null;
    tripsPerHour: number | null;
    costPerTon: number | null;
    fuelLitersPerHour: number | null;
  },
  prev: {
    actualDistanceKm: number | null;
    achievementPct: number | null;
    totalTrips: number;
    operatingHours: number | null;
    tripsPerHour: number | null;
    costPerTon: number | null;
    fuelLitersPerHour: number | null;
  } | null
): KpiComparisonDelta | null {
  if (!prev) return null;
  const diffNum = (a: number | null, b: number | null) =>
    a !== null && b !== null ? a - b : null;
  const pctNum = (a: number | null, b: number | null) =>
    a !== null && b !== null && b > 0 ? ((a - b) / b) * 100 : null;

  return {
    actualDistanceKmDiff: diffNum(curr.actualDistanceKm, prev.actualDistanceKm),
    actualDistancePctDiff: pctNum(curr.actualDistanceKm, prev.actualDistanceKm),
    achievementPctDiff: diffNum(curr.achievementPct, prev.achievementPct),
    totalTripsDiff: curr.totalTrips - prev.totalTrips,
    totalTripsPctDiff:
      prev.totalTrips > 0 ? ((curr.totalTrips - prev.totalTrips) / prev.totalTrips) * 100 : null,
    operatingHoursDiff: diffNum(curr.operatingHours, prev.operatingHours),
    tripsPerHourDiff: diffNum(curr.tripsPerHour, prev.tripsPerHour),
    costPerTonDiff: diffNum(curr.costPerTon, prev.costPerTon),
    costPerTonPctDiff: pctNum(curr.costPerTon, prev.costPerTon),
    fuelLitersPerHourDiff: diffNum(curr.fuelLitersPerHour, prev.fuelLitersPerHour),
    fuelLitersPerHourPctDiff: pctNum(curr.fuelLitersPerHour, prev.fuelLitersPerHour),
  };
}

function aggregateVehiclesToFleet(
  items: Array<{
    profile: VehicleProfile;
    actualDistanceKm: number | null;
    targetDistanceKm: number;
    achievementPct: number | null;
    totalTrips: number;
    operatingHours: number | null;
    totalTon: number;
    transferDurationMinutes: number;
    timedTripsCount: number;
    fuelLiters: number;
    fuelCost: number;
    evEnergyKwh?: number | null;
    evEnergyCost?: number | null;
    repairCost: number;
    pmCost: number;
    tireCost: number;
    totalCost: number;
    hasAnyActivity: boolean;
  }>
): FleetAggregatedKpis {
  let vehicleCount = items.length;
  let activeWithDataCount = 0;
  let vehiclesWithDistanceCount = 0;
  let vehiclesWithHoursCount = 0;
  let vehiclesMeetingTargetCount = 0;
  let vehiclesWithTargetCount = 0;

  let sumDist = 0;
  let sumTarget = 0;
  let sumTargetForMeasuredDist = 0;
  let sumTrips = 0;
  let sumHours = 0;
  let sumTripsOnHourVehicles = 0;
  let sumTon = 0;
  let sumTransferMins = 0;
  let sumTimedTrips = 0;

  let sumFuelLiters = 0;
  let sumIceFuelLitersWithHours = 0;
  let sumIceHoursWithFuel = 0;
  let sumIceDistWithFuel = 0;
  let sumIceFuelLitersWithDist = 0;

  let sumEvEnergyKwh = 0;
  let sumEvKwhWithHours = 0;
  let sumEvHoursWithKwh = 0;
  let sumEvEnergyCost = 0;

  let sumFuelCost = 0;
  let sumRepairCost = 0;
  let sumPmCost = 0;
  let sumTireCost = 0;
  let sumTotalCost = 0;

  items.forEach((item) => {
    if (item.hasAnyActivity) activeWithDataCount++;
    if (item.targetDistanceKm > 0) {
      vehiclesWithTargetCount++;
      sumTarget += item.targetDistanceKm;
    }
    if (item.actualDistanceKm !== null) {
      vehiclesWithDistanceCount++;
      sumDist += item.actualDistanceKm;
      if (item.targetDistanceKm > 0) {
        sumTargetForMeasuredDist += item.targetDistanceKm;
        if (item.actualDistanceKm >= item.targetDistanceKm) {
          vehiclesMeetingTargetCount++;
        }
      }
    }
    sumTrips += item.totalTrips;
    if (item.operatingHours !== null && item.operatingHours > 0) {
      vehiclesWithHoursCount++;
      sumHours += item.operatingHours;
      sumTripsOnHourVehicles += item.totalTrips;
    }
    sumTon += item.totalTon;
    sumTransferMins += item.transferDurationMinutes;
    sumTimedTrips += item.timedTripsCount;

    sumFuelLiters += item.fuelLiters;
    if (item.profile.powerType === "ice") {
      if (item.fuelLiters > 0 && item.operatingHours !== null && item.operatingHours > 0) {
        sumIceFuelLitersWithHours += item.fuelLiters;
        sumIceHoursWithFuel += item.operatingHours;
      }
      if (item.fuelLiters > 0 && item.actualDistanceKm !== null && item.actualDistanceKm > 0) {
        sumIceDistWithFuel += item.actualDistanceKm;
        sumIceFuelLitersWithDist += item.fuelLiters;
      }
    }

    if (item.evEnergyKwh != null && item.evEnergyKwh > 0) {
      sumEvEnergyKwh += item.evEnergyKwh;
      if (item.operatingHours !== null && item.operatingHours > 0) {
        sumEvKwhWithHours += item.evEnergyKwh;
        sumEvHoursWithKwh += item.operatingHours;
      }
    }
    if (item.evEnergyCost != null && item.evEnergyCost > 0) {
      sumEvEnergyCost += item.evEnergyCost;
    }

    sumFuelCost += item.fuelCost;
    sumRepairCost += item.repairCost;
    sumPmCost += item.pmCost;
    sumTireCost += item.tireCost;
    sumTotalCost += item.totalCost;
  });

  const actualDistanceKm = vehiclesWithDistanceCount > 0 ? sumDist : null;
  const performanceGapKm =
    actualDistanceKm !== null && sumTarget > 0 ? actualDistanceKm - sumTarget : null;
  const achievementPct =
    actualDistanceKm !== null && sumTarget > 0
      ? (actualDistanceKm / sumTarget) * 100
      : sumTargetForMeasuredDist > 0 && actualDistanceKm !== null
      ? (actualDistanceKm / sumTargetForMeasuredDist) * 100
      : null;

  const operatingHours = vehiclesWithHoursCount > 0 ? sumHours : null;
  const tripsPerHour =
    operatingHours !== null && operatingHours > 0
      ? sumTripsOnHourVehicles / operatingHours
      : null;

  const fuelLitersPerHour =
    sumIceHoursWithFuel > 0 ? sumIceFuelLitersWithHours / sumIceHoursWithFuel : null;
  const kmPerLiter =
    sumIceFuelLitersWithDist > 0 ? sumIceDistWithFuel / sumIceFuelLitersWithDist : null;

  const evEnergyKwh = sumEvEnergyKwh > 0 ? Number(sumEvEnergyKwh.toFixed(2)) : null;
  const evEnergyCost = sumEvEnergyCost > 0 ? Number(sumEvEnergyCost.toFixed(2)) : null;
  const evKwhPerHour =
    sumEvHoursWithKwh > 0 ? Number((sumEvKwhWithHours / sumEvHoursWithKwh).toFixed(2)) : null;

  const costPerTon = sumTon > 0 ? sumTotalCost / sumTon : null;

  return {
    vehicleCount,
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
    tripsPerHour,
    totalTon: sumTon,
    transferDurationMinutes: sumTransferMins,
    avgTripMinutes: sumTimedTrips > 0 ? sumTransferMins / sumTimedTrips : null,
    fuelLiters: sumFuelLiters,
    fuelLitersPerHour,
    kmPerLiter,
    evEnergyKwh,
    evKwhPerHour,
    fuelCost: sumFuelCost,
    evEnergyCost,
    repairCost: sumRepairCost,
    pmCost: sumPmCost,
    tireCost: sumTireCost,
    totalCost: sumTotalCost,
    costPerTon,
    repairCostPerTon: sumTon > 0 ? sumRepairCost / sumTon : null,
    pmCostPerTon: sumTon > 0 ? sumPmCost / sumTon : null,
    fuelCostPerTon: sumTon > 0 ? (sumFuelCost + sumEvEnergyCost) / sumTon : null,
    tireCostPerTon: sumTon > 0 ? sumTireCost / sumTon : null,
  };
}

// ============================================================================
// Main Calculation Engine
// ============================================================================

interface PreStartPoint {
  dateYmd: string;
  createdAt: string;
  mileageKm: number | null;
  operatingHours: number | null;
}

interface RawMonthBucket {
  trips: number;
  weightKg: number;
  transferDurationMinutes: number;
  timedTripsCount: number;
  fuelLiters: number;
  fuelCost: number;
  evEnergyKwh: number;
  evEnergyCost: number;
  repairCost: number;
  pmCost: number;
  tireCost: number;
  preStartPoints: PreStartPoint[];
}

function createEmptyRawMonthBucket(): RawMonthBucket {
  return {
    trips: 0,
    weightKg: 0,
    transferDurationMinutes: 0,
    timedTripsCount: 0,
    fuelLiters: 0,
    fuelCost: 0,
    evEnergyKwh: 0,
    evEnergyCost: 0,
    repairCost: 0,
    pmCost: 0,
    tireCost: 0,
    preStartPoints: [],
  };
}

export function buildVehiclePerformanceDataset(params: {
  year: number;
  selectedMonth: number | "all";
  vehicles: Vehicle[];
  preStartRecords: MhPreStartInspectionRecord[];
  transfers: MhTransferRecord[];
  fuelRecords: MhFuelStockRecord[];
  evChargingSessions?: EvChargingSessionRecord[];
  maintenanceRecords: MhMaintenanceRecord[];
  pmSchedules: MhPmScheduleRecord[];
  tireRecords: MhTireStockRecord[];
  targetConfig: VehiclePerfTargetConfig;
  meterOverrides: Record<string, VehicleMonthlyMeterOverrideDoc>;
}): VehiclePerformanceDataset {
  const {
    year,
    selectedMonth,
    vehicles,
    preStartRecords,
    transfers,
    fuelRecords,
    evChargingSessions = [],
    maintenanceRecords,
    pmSchedules,
    tireRecords,
    targetConfig,
    meterOverrides,
  } = params;

  const { profiles, resolveId } = buildCanonicalVehicleResolver(vehicles);

  // Track available years from real operational records
  const yearsSet = new Set<number>([new Date().getFullYear(), year]);
  const registerYearFromYmd = (ymd: string) => {
    if (ymd.length >= 4) {
      const y = Number(ymd.slice(0, 4));
      if (y >= 2020 && y <= 2100) yearsSet.add(y);
    }
  };

  // Ensure any vehicle appearing in real records (even if omitted from master) has a profile
  const ensureProfile = (vehicleId: string): VehicleProfile => {
    const existing = profiles.get(vehicleId);
    if (existing) return existing;
    const inferred = inferGroupAndPowerFromId(vehicleId);
    const created: VehicleProfile = {
      vehicleId,
      displayName: vehicleId,
      description: "",
      vehicleType: inferred.groupId.toUpperCase(),
      engineType: inferred.powerType === "ev" ? "Electric" : "",
      groupId: inferred.groupId,
      powerType: inferred.powerType,
      capacityTon: 0,
      activeStatus: "Active",
      operationalStatus: "Available",
      registrationNumber: "",
      isFromMaster: false,
    };
    profiles.set(vehicleId, created);
    return created;
  };

  // Bucket raw data by vehicleId -> monthKey (we keep year, year-1, and Dec of year-2 for Jan(year-1) opening meter continuity)
  const relevantYears = new Set<number>([year, year - 1]);
  const rawByVehicleMonth = new Map<string, Map<string, RawMonthBucket>>();

  const getRawSlot = (vehicleId: string, monthKey: string): RawMonthBucket => {
    ensureProfile(vehicleId);
    let vMap = rawByVehicleMonth.get(vehicleId);
    if (!vMap) {
      vMap = new Map<string, RawMonthBucket>();
      rawByVehicleMonth.set(vehicleId, vMap);
    }
    let slot = vMap.get(monthKey);
    if (!slot) {
      slot = createEmptyRawMonthBucket();
      vMap.set(monthKey, slot);
    }
    return slot;
  };

  const isMonthRelevantForMeters = (monthKey: string): boolean => {
    const y = Number(monthKey.slice(0, 4));
    const m = Number(monthKey.slice(5, 7));
    if (relevantYears.has(y)) return true;
    if (y === year - 2 && m === 12) return true;
    return false;
  };

  // 1. Pre-Start Inspections (Odometer KM & Hour-Meter)
  preStartRecords.forEach((rec) => {
    const ymd = extractYmd(rec.inspectionDate, rec.createdAt);
    registerYearFromYmd(ymd);
    if (!ymd) return;
    const mk = ymd.slice(0, 7);
    if (!isMonthRelevantForMeters(mk)) return;
    const vid = resolveId(rec.vehicleId);
    if (!vid) return;

    const km =
      typeof rec.mileageKm === "number" && Number.isFinite(rec.mileageKm) && rec.mileageKm > 0
        ? rec.mileageKm
        : null;
    const hrs =
      typeof rec.operatingHours === "number" &&
      Number.isFinite(rec.operatingHours) &&
      rec.operatingHours > 0
        ? rec.operatingHours
        : null;

    if (km === null && hrs === null) return;
    const slot = getRawSlot(vid, mk);
    slot.preStartPoints.push({
      dateYmd: ymd,
      createdAt: String(rec.createdAt || ymd),
      mileageKm: km,
      operatingHours: hrs,
    });
  });

  // 2. Transfers (Trips, Tonnage, Transfer Duration)
  transfers.forEach((rec) => {
    if (rec.status === "Cancelled") return;
    const ymd = extractYmd(rec.workingDate, rec.createdAt);
    registerYearFromYmd(ymd);
    if (!ymd) return;
    const y = Number(ymd.slice(0, 4));
    if (!relevantYears.has(y)) return;
    const vid = resolveId(rec.vehicleNumber);
    if (!vid) return;

    const slot = getRawSlot(vid, ymd.slice(0, 7));
    slot.trips += 1;
    slot.weightKg += getTransferWeightKg(rec);
    const durMin = getTransferDurationMinutes(rec);
    if (durMin !== null) {
      slot.transferDurationMinutes += durMin;
      slot.timedTripsCount += 1;
    }
  });

  // 3. Fuel Outbound (Liters & Fuel Cost)
  fuelRecords.forEach((rec) => {
    if (!isFuelOutbound(rec)) return;
    const ymd = extractYmd(rec.workingDate, rec.timestamp);
    registerYearFromYmd(ymd);
    if (!ymd) return;
    const y = Number(ymd.slice(0, 4));
    if (!relevantYears.has(y)) return;
    const vid = resolveId(rec.referenceSource);
    if (!vid) return;

    const slot = getRawSlot(vid, ymd.slice(0, 7));
    slot.fuelLiters += Math.max(0, Number(rec.qty) || 0);
    slot.fuelCost += getFuelCost(rec);
  });

  // 4. Maintenance Work Orders (Repair Cost)
  maintenanceRecords.forEach((rec) => {
    const ymd = extractYmd(rec.workingDate, rec.createdAt);
    registerYearFromYmd(ymd);
    if (!ymd) return;
    const y = Number(ymd.slice(0, 4));
    if (!relevantYears.has(y)) return;
    const vid = resolveId(rec.vehicleNumber || rec.vehicleId);
    if (!vid) return;

    const cost = getMaintenanceCost(rec);
    if (cost <= 0) return;
    const slot = getRawSlot(vid, ymd.slice(0, 7));
    slot.repairCost += cost;
  });

  // 5. PM Completed History (PM Cost)
  pmSchedules.forEach((sched) => {
    const vid = resolveId(sched.vehicleNumber || sched.vehicleId);
    if (!vid) return;
    (sched.history || []).forEach((h) => {
      const ymd = extractYmd(h.completedDate, h.recordedAt);
      registerYearFromYmd(ymd);
      if (!ymd) return;
      const y = Number(ymd.slice(0, 4));
      if (!relevantYears.has(y)) return;
      const cost = typeof h.cost === "number" && !isNaN(h.cost) && h.cost > 0 ? h.cost : 0;
      if (cost <= 0) return;
      const slot = getRawSlot(vid, ymd.slice(0, 7));
      slot.pmCost += cost;
    });
  });

  // 6. Tire Outbound (Tire Cost)
  tireRecords.forEach((rec) => {
    if (rec.transactionType !== "Outbound") return;
    const ymd = extractYmd(rec.date, rec.updatedAt);
    registerYearFromYmd(ymd);
    if (!ymd) return;
    const y = Number(ymd.slice(0, 4));
    if (!relevantYears.has(y)) return;
    const vid = resolveId(rec.vehicleNumber || rec.vehicleId);
    if (!vid) return;

    const cost = getTireOutboundCost(rec);
    if (cost <= 0) return;
    const slot = getRawSlot(vid, ymd.slice(0, 7));
    slot.tireCost += cost;
  });

  // 7. EV Charging Sessions (Completed kWh & Electricity Cost)
  evChargingSessions.forEach((sess) => {
    if (sess.status !== "completed") return;
    const ymd = extractYmd(sess.workDate, sess.startTimeIso);
    registerYearFromYmd(ymd);
    if (!ymd) return;
    const y = Number(ymd.slice(0, 4));
    if (!relevantYears.has(y)) return;
    const vid = resolveId(sess.vehicleId);
    if (!vid) return;

    const kwh = Math.max(0, Number(sess.energyKwh) || 0);
    const cost = Math.max(0, Number(sess.netCostThb) || 0);
    if (kwh <= 0 && cost <= 0) return;
    const slot = getRawSlot(vid, ymd.slice(0, 7));
    slot.evEnergyKwh += kwh;
    slot.evEnergyCost += cost;
  });

  // Sort pre-start points chronologically inside every bucket
  rawByVehicleMonth.forEach((vMap) => {
    vMap.forEach((bucket) => {
      if (bucket.preStartPoints.length > 1) {
        bucket.preStartPoints.sort((a, b) => {
          const cmp = a.dateYmd.localeCompare(b.dateYmd);
          return cmp !== 0 ? cmp : a.createdAt.localeCompare(b.createdAt);
        });
      }
    });
  });

  // Helper: get monthly target KM for a vehicle profile
  const getMonthlyTargetKm = (profile: VehicleProfile): number => {
    const specific = targetConfig.vehicleTargets[profile.vehicleId];
    if (typeof specific === "number" && specific > 0) return specific;
    if (profile.groupId !== "other") {
      const grp = targetConfig.groupDefaults[profile.groupId];
      if (typeof grp === "number" && grp > 0) return grp;
    }
    return 0;
  };

  // Helper: extract latest valid closing KM / Hours of a given month (override end > last pre-start reading)
  const getPrevMonthClosingMeters = (
    vehicleId: string,
    prevMonthKey: string
  ): { endKm: number | null; endHours: number | null } => {
    const ov = meterOverrides[prevMonthKey]?.vehicles?.[vehicleId] || null;
    const prevBucket = rawByVehicleMonth.get(vehicleId)?.get(prevMonthKey);
    const pts = prevBucket?.preStartPoints || [];

    let autoEndKm: number | null = null;
    let autoEndHours: number | null = null;
    for (let i = pts.length - 1; i >= 0; i--) {
      if (autoEndKm === null && pts[i].mileageKm !== null) autoEndKm = pts[i].mileageKm;
      if (autoEndHours === null && pts[i].operatingHours !== null) {
        autoEndHours = pts[i].operatingHours;
      }
      if (autoEndKm !== null && autoEndHours !== null) break;
    }

    return {
      endKm: ov?.endKm != null ? ov.endKm : autoEndKm,
      endHours: ov?.endHours != null ? ov.endHours : autoEndHours,
    };
  };

  // Compute monthly metrics for a single (profile, targetYear, monthIndex)
  const computeVehicleMonth = (
    profile: VehicleProfile,
    targetYear: number,
    monthIndex: number
  ): VehicleMonthlyMetrics => {
    const monthKey = `${targetYear}-${String(monthIndex).padStart(2, "0")}`;
    const prevMonthKey = getPreviousMonthKey(monthKey);
    const bucket =
      rawByVehicleMonth.get(profile.vehicleId)?.get(monthKey) || createEmptyRawMonthBucket();
    const override = meterOverrides[monthKey]?.vehicles?.[profile.vehicleId] || null;

    const pts = bucket.preStartPoints;
    const prevClosing = getPrevMonthClosingMeters(profile.vehicleId, prevMonthKey);

    let firstInMonthKm: number | null = null;
    let lastInMonthKm: number | null = null;
    let kmReadingsCount = 0;
    let firstInMonthHours: number | null = null;
    let lastInMonthHours: number | null = null;
    let hourReadingsCount = 0;

    pts.forEach((p) => {
      if (p.mileageKm !== null) {
        if (firstInMonthKm === null) firstInMonthKm = p.mileageKm;
        lastInMonthKm = p.mileageKm;
        kmReadingsCount++;
      }
      if (p.operatingHours !== null) {
        if (firstInMonthHours === null) firstInMonthHours = p.operatingHours;
        lastInMonthHours = p.operatingHours;
        hourReadingsCount++;
      }
    });

    // Continuity rule: if we have last month's closing meter AND at least one reading this month, use prevClosing as Start
    const autoStartKm =
      lastInMonthKm !== null
        ? prevClosing.endKm !== null
          ? prevClosing.endKm
          : firstInMonthKm
        : null;
    const autoEndKm = lastInMonthKm;

    const autoStartHours =
      lastInMonthHours !== null
        ? prevClosing.endHours !== null
          ? prevClosing.endHours
          : firstInMonthHours
        : null;
    const autoEndHours = lastInMonthHours;

    const hasOverrideKm = override?.startKm != null || override?.endKm != null;
    const hasOverrideHours = override?.startHours != null || override?.endHours != null;
    const hasAnyOverride = hasOverrideKm || hasOverrideHours;
    const hasAnyAuto = autoEndKm !== null || autoEndHours !== null;

    const startKm = override?.startKm != null ? override.startKm : autoStartKm;
    const endKm = override?.endKm != null ? override.endKm : autoEndKm;
    const startHours = override?.startHours != null ? override.startHours : autoStartHours;
    const endHours = override?.endHours != null ? override.endHours : autoEndHours;

    let meterSource: VehicleMeterSource = "none";
    if (hasAnyOverride && !hasAnyAuto) {
      meterSource = "override";
    } else if (hasAnyOverride && hasAnyAuto) {
      // Check if all resolved fields came from override
      const allFromOverride =
        (startKm === null || override?.startKm != null) &&
        (endKm === null || override?.endKm != null) &&
        (startHours === null || override?.startHours != null) &&
        (endHours === null || override?.endHours != null);
      meterSource = allFromOverride ? "override" : "mixed";
    } else if (hasAnyAuto) {
      meterSource = "prestart";
    }

    const anomalies: VehicleAnomaly[] = [];
    const pushAnomaly = (
      code: VehicleAnomalyCode,
      severity: VehicleAnomalySeverity,
      messageTh: string,
      messageEn: string
    ) => {
      anomalies.push({
        id: `${profile.vehicleId}_${monthKey}_${code}`,
        vehicleId: profile.vehicleId,
        monthKey,
        code,
        severity,
        messageTh,
        messageEn,
      });
    };

    // Actual Distance KM
    let actualDistanceKm: number | null = null;
    if (startKm !== null && endKm !== null) {
      if (endKm < startKm) {
        pushAnomaly(
          "negative_km_delta",
          "error",
          `เลขไมล์สิ้นสุด (${endKm.toLocaleString()}) น้อยกว่าเริ่มต้น (${startKm.toLocaleString()}) — ควรตรวจสอบหรือกรอกปิดงวดเสริม`,
          `End odometer (${endKm.toLocaleString()}) is less than start (${startKm.toLocaleString()}) — check or override closing meter`
        );
      } else {
        actualDistanceKm = Number((endKm - startKm).toFixed(2));
        if (
          !hasOverrideKm &&
          kmReadingsCount === 1 &&
          prevClosing.endKm === null &&
          actualDistanceKm === 0
        ) {
          pushAnomaly(
            "single_meter_reading",
            "info",
            "พบใบเช็ครถที่มีเลขไมล์เพียง 1 ครั้งในเดือนและไม่มีค่าปิดเดือนก่อนหน้า (ผลต่าง 0 KM)",
            "Only 1 odometer reading in month with no prior-month closing meter (delta = 0 KM)"
          );
        }
      }
    }

    // Operating Hours (STRICTLY Hour-Meter delta!)
    let operatingHours: number | null = null;
    if (startHours !== null && endHours !== null) {
      if (endHours < startHours) {
        pushAnomaly(
          "negative_hour_delta",
          "error",
          `ชั่วโมงมิเตอร์สิ้นสุด (${endHours.toLocaleString()}) น้อยกว่าเริ่มต้น (${startHours.toLocaleString()})`,
          `End hour-meter (${endHours.toLocaleString()}) is less than start (${startHours.toLocaleString()})`
        );
      } else {
        operatingHours = Number((endHours - startHours).toFixed(2));
        if (
          !hasOverrideHours &&
          hourReadingsCount === 1 &&
          prevClosing.endHours === null &&
          operatingHours === 0 &&
          bucket.trips > 0
        ) {
          // Single reading means delta is 0, cannot divide trips/hr
          operatingHours = null;
        }
      }
    }

    const targetDistanceKm = getMonthlyTargetKm(profile);
    const performanceGapKm =
      actualDistanceKm !== null && targetDistanceKm > 0
        ? Number((actualDistanceKm - targetDistanceKm).toFixed(2))
        : null;
    const achievementPct =
      actualDistanceKm !== null && targetDistanceKm > 0
        ? Number(((actualDistanceKm / targetDistanceKm) * 100).toFixed(1))
        : null;

    const totalTrips = bucket.trips;
    const totalTon = bucket.weightKg / 1000;
    const tripsPerHour =
      operatingHours !== null && operatingHours > 0
        ? Number((totalTrips / operatingHours).toFixed(2))
        : null;

    const totalCost =
      bucket.fuelCost + bucket.evEnergyCost + bucket.repairCost + bucket.pmCost + bucket.tireCost;
    const costPerTon = totalTon > 0 ? Number((totalCost / totalTon).toFixed(2)) : null;

    const fuelLitersPerHour =
      profile.powerType === "ice" &&
      operatingHours !== null &&
      operatingHours > 0 &&
      bucket.fuelLiters > 0
        ? Number((bucket.fuelLiters / operatingHours).toFixed(2))
        : null;

    const evEnergyKwh = bucket.evEnergyKwh > 0 ? Number(bucket.evEnergyKwh.toFixed(2)) : null;
    const evEnergyCost = bucket.evEnergyCost > 0 ? Number(bucket.evEnergyCost.toFixed(2)) : null;
    const evKwhPerHour =
      profile.powerType === "ev" &&
      operatingHours !== null &&
      operatingHours > 0 &&
      bucket.evEnergyKwh > 0
        ? Number((bucket.evEnergyKwh / operatingHours).toFixed(2))
        : null;

    const kmPerLiter =
      profile.powerType === "ice" &&
      bucket.fuelLiters > 0 &&
      actualDistanceKm !== null &&
      actualDistanceKm > 0
        ? Number((actualDistanceKm / bucket.fuelLiters).toFixed(2))
        : null;

    const avgTripMinutes =
      bucket.timedTripsCount > 0
        ? Number((bucket.transferDurationMinutes / bucket.timedTripsCount).toFixed(1))
        : null;
    const avgLoadTonPerTrip =
      totalTrips > 0 && totalTon > 0 ? Number((totalTon / totalTrips).toFixed(2)) : null;
    const capacityUtilizationPct =
      profile.capacityTon > 0 && avgLoadTonPerTrip !== null
        ? Number(((avgLoadTonPerTrip / profile.capacityTon) * 100).toFixed(1))
        : null;

    const hasAnyActivity =
      totalTrips > 0 ||
      totalTon > 0 ||
      totalCost > 0 ||
      bucket.fuelLiters > 0 ||
      bucket.evEnergyKwh > 0 ||
      actualDistanceKm !== null ||
      operatingHours !== null;

    // Additional Quality Checks
    if (totalTrips > 0 && (operatingHours === null || operatingHours <= 0)) {
      pushAnomaly(
        "missing_hours_with_trips",
        "warning",
        `มีงานย้าย ${totalTrips} เที่ยว แต่ไม่มีผลต่างชั่วโมงมิเตอร์ (ไม่สามารถคำนวณ เที่ยว/ชม. และ ลิตร/ชม.)`,
        `${totalTrips} trips recorded but missing hour-meter delta (cannot calculate Trips/Hr or L/Hr)`
      );
    }
    if (totalTrips > 0 && actualDistanceKm === null && profile.powerType !== "trailer") {
      pushAnomaly(
        "missing_km_with_trips",
        "warning",
        `มีงานย้าย ${totalTrips} เที่ยว แต่ไม่มีบันทึกเลขไมล์ต้น–ปลายเดือน`,
        `${totalTrips} trips recorded without start/end odometer readings`
      );
    }
    if (totalCost > 0 && totalTon <= 0) {
      pushAnomaly(
        "missing_tonnage_with_cost",
        "warning",
        `มีค่าใช้จ่ายรวม ฿${Math.round(totalCost).toLocaleString()} แต่ไม่มีน้ำหนักบรรทุก (ไม่สามารถคำนวณ บาท/ตัน)`,
        `Direct costs ฿${Math.round(totalCost).toLocaleString()} recorded with 0 tonnage (cannot calculate Baht/Ton)`
      );
    }

    return {
      vehicleId: profile.vehicleId,
      monthIndex,
      monthKey,
      year: targetYear,
      autoStartKm,
      autoEndKm,
      autoStartHours,
      autoEndHours,
      preStartReadingCount: pts.length,
      overrideApplied: override,
      meterSource,
      startKm,
      endKm,
      startHours,
      endHours,
      actualDistanceKm,
      targetDistanceKm,
      performanceGapKm,
      achievementPct,
      totalTrips,
      operatingHours,
      tripsPerHour,
      costPerTon,
      fuelLitersPerHour,
      evKwhPerHour,
      totalTon,
      transferDurationMinutes: bucket.transferDurationMinutes,
      timedTripsCount: bucket.timedTripsCount,
      avgTripMinutes,
      avgLoadTonPerTrip,
      capacityUtilizationPct,
      fuelLiters: bucket.fuelLiters,
      kmPerLiter,
      evEnergyKwh,
      fuelCost: bucket.fuelCost,
      evEnergyCost,
      repairCost: bucket.repairCost,
      pmCost: bucket.pmCost,
      tireCost: bucket.tireCost,
      totalCost,
      repairCostPerTon: totalTon > 0 ? bucket.repairCost / totalTon : null,
      pmCostPerTon: totalTon > 0 ? bucket.pmCost / totalTon : null,
      fuelCostPerTon:
        totalTon > 0 ? (bucket.fuelCost + bucket.evEnergyCost) / totalTon : null,
      tireCostPerTon: totalTon > 0 ? bucket.tireCost / totalTon : null,
      anomalies,
      hasAnyActivity,
    };
  };

  // Active vehicle list (keep all Active master vehicles + any inactive/unregistered vehicle that has real data in selected year)
  const allProfiles = Array.from(profiles.values()).sort((a, b) =>
    a.vehicleId.localeCompare(b.vehicleId, "en", { numeric: true })
  );

  // Compute full 12 months for `year` AND `year - 1` for every profile
  const currentYearSeriesMap = new Map<string, VehicleMonthlyMetrics[]>();
  const prevYearSeriesMap = new Map<string, VehicleMonthlyMetrics[]>();

  allProfiles.forEach((profile) => {
    const currSeries: VehicleMonthlyMetrics[] = [];
    const prevSeries: VehicleMonthlyMetrics[] = [];
    for (let m = 1; m <= 12; m++) {
      currSeries.push(computeVehicleMonth(profile, year, m));
      prevSeries.push(computeVehicleMonth(profile, year - 1, m));
    }
    currentYearSeriesMap.set(profile.vehicleId, currSeries);
    prevYearSeriesMap.set(profile.vehicleId, prevSeries);
  });

  // Filter out Inactive vehicles with zero activity in selected year
  const includedProfiles = allProfiles.filter((p) => {
    if (p.activeStatus !== "Inactive") return true;
    const series = currentYearSeriesMap.get(p.vehicleId) || [];
    return series.some((m) => m.hasAnyActivity);
  });

  // Determine how many months count for annual/YTD target
  const now = new Date();
  const ytdMonthCount =
    year < now.getFullYear()
      ? 12
      : year === now.getFullYear()
      ? now.getMonth() + 1
      : 12;

  // Helper to roll up 12-month series into an annual/YTD record
  const rollupYearSeries = (
    profile: VehicleProfile,
    series: VehicleMonthlyMetrics[],
    monthsForTarget: number
  ) => {
    let distSum = 0;
    let hasDist = false;
    let hoursSum = 0;
    let hasHours = false;
    let trips = 0;
    let ton = 0;
    let transferMins = 0;
    let timedTrips = 0;
    let fuelLiters = 0;
    let fuelCost = 0;
    let evEnergyKwhSum = 0;
    let evEnergyCostSum = 0;
    let repairCost = 0;
    let pmCost = 0;
    let tireCost = 0;
    let preStartCount = 0;

    let firstStartKm: number | null = null;
    let lastEndKm: number | null = null;
    let firstStartHours: number | null = null;
    let lastEndHours: number | null = null;
    let anyOverride = false;
    let anyPrestart = false;
    const anomalies: VehicleAnomaly[] = [];

    series.forEach((m) => {
      if (m.actualDistanceKm !== null) {
        distSum += m.actualDistanceKm;
        hasDist = true;
      }
      if (m.operatingHours !== null && m.operatingHours > 0) {
        hoursSum += m.operatingHours;
        hasHours = true;
      }
      if (firstStartKm === null && m.startKm !== null) firstStartKm = m.startKm;
      if (m.endKm !== null) lastEndKm = m.endKm;
      if (firstStartHours === null && m.startHours !== null) firstStartHours = m.startHours;
      if (m.endHours !== null) lastEndHours = m.endHours;
      if (m.meterSource === "override" || m.meterSource === "mixed") anyOverride = true;
      if (m.meterSource === "prestart" || m.meterSource === "mixed") anyPrestart = true;
      preStartCount += m.preStartReadingCount;

      trips += m.totalTrips;
      ton += m.totalTon;
      transferMins += m.transferDurationMinutes;
      timedTrips += m.timedTripsCount;
      fuelLiters += m.fuelLiters;
      fuelCost += m.fuelCost;
      if (m.evEnergyKwh !== null && m.evEnergyKwh > 0) evEnergyKwhSum += m.evEnergyKwh;
      if (m.evEnergyCost !== null && m.evEnergyCost > 0) evEnergyCostSum += m.evEnergyCost;
      repairCost += m.repairCost;
      pmCost += m.pmCost;
      tireCost += m.tireCost;
      anomalies.push(...m.anomalies);
    });

    const actualDistanceKm = hasDist ? Number(distSum.toFixed(2)) : null;
    const operatingHours = hasHours ? Number(hoursSum.toFixed(2)) : null;
    const monthlyTargetKm = getMonthlyTargetKm(profile);
    const targetDistanceKm = monthlyTargetKm * monthsForTarget;
    const performanceGapKm =
      actualDistanceKm !== null && targetDistanceKm > 0
        ? Number((actualDistanceKm - targetDistanceKm).toFixed(2))
        : null;
    const achievementPct =
      actualDistanceKm !== null && targetDistanceKm > 0
        ? Number(((actualDistanceKm / targetDistanceKm) * 100).toFixed(1))
        : null;
    const totalCost = fuelCost + evEnergyCostSum + repairCost + pmCost + tireCost;
    const costPerTon = ton > 0 ? Number((totalCost / ton).toFixed(2)) : null;
    const tripsPerHour =
      operatingHours !== null && operatingHours > 0
        ? Number((trips / operatingHours).toFixed(2))
        : null;
    const fuelLitersPerHour =
      profile.powerType === "ice" &&
      operatingHours !== null &&
      operatingHours > 0 &&
      fuelLiters > 0
        ? Number((fuelLiters / operatingHours).toFixed(2))
        : null;
    const evEnergyKwh = evEnergyKwhSum > 0 ? Number(evEnergyKwhSum.toFixed(2)) : null;
    const evEnergyCost = evEnergyCostSum > 0 ? Number(evEnergyCostSum.toFixed(2)) : null;
    const evKwhPerHour =
      profile.powerType === "ev" &&
      operatingHours !== null &&
      operatingHours > 0 &&
      evEnergyKwhSum > 0
        ? Number((evEnergyKwhSum / operatingHours).toFixed(2))
        : null;
    const kmPerLiter =
      profile.powerType === "ice" &&
      fuelLiters > 0 &&
      actualDistanceKm !== null &&
      actualDistanceKm > 0
        ? Number((actualDistanceKm / fuelLiters).toFixed(2))
        : null;
    const avgTripMinutes =
      timedTrips > 0 ? Number((transferMins / timedTrips).toFixed(1)) : null;
    const avgLoadTonPerTrip =
      trips > 0 && ton > 0 ? Number((ton / trips).toFixed(2)) : null;
    const capacityUtilizationPct =
      profile.capacityTon > 0 && avgLoadTonPerTrip !== null
        ? Number(((avgLoadTonPerTrip / profile.capacityTon) * 100).toFixed(1))
        : null;

    const meterSource: VehicleMeterSource =
      anyOverride && anyPrestart
        ? "mixed"
        : anyOverride
        ? "override"
        : anyPrestart
        ? "prestart"
        : "none";

    return {
      autoStartKm: firstStartKm,
      autoEndKm: lastEndKm,
      autoStartHours: firstStartHours,
      autoEndHours: lastEndHours,
      preStartReadingCount: preStartCount,
      overrideApplied: null,
      meterSource,
      startKm: firstStartKm,
      endKm: lastEndKm,
      startHours: firstStartHours,
      endHours: lastEndHours,
      actualDistanceKm,
      targetDistanceKm,
      monthlyTargetKm,
      performanceGapKm,
      achievementPct,
      totalTrips: trips,
      operatingHours,
      tripsPerHour,
      costPerTon,
      fuelLitersPerHour,
      evKwhPerHour,
      totalTon: ton,
      transferDurationMinutes: transferMins,
      timedTripsCount: timedTrips,
      avgTripMinutes,
      avgLoadTonPerTrip,
      capacityUtilizationPct,
      fuelLiters,
      kmPerLiter,
      evEnergyKwh,
      fuelCost,
      evEnergyCost,
      repairCost,
      pmCost,
      tireCost,
      totalCost,
      repairCostPerTon: ton > 0 ? repairCost / ton : null,
      pmCostPerTon: ton > 0 ? pmCost / ton : null,
      fuelCostPerTon: ton > 0 ? (fuelCost + evEnergyCostSum) / ton : null,
      tireCostPerTon: ton > 0 ? tireCost / ton : null,
      anomalies,
      hasAnyActivity:
        trips > 0 ||
        ton > 0 ||
        totalCost > 0 ||
        fuelLiters > 0 ||
        evEnergyKwhSum > 0 ||
        actualDistanceKm !== null ||
        operatingHours !== null,
    };
  };

  // Build selected-period performance records for every vehicle
  const vehicleResults: VehiclePeriodPerformance[] = includedProfiles.map((profile) => {
    const currSeries = currentYearSeriesMap.get(profile.vehicleId) || [];
    const prevYearSeries = prevYearSeriesMap.get(profile.vehicleId) || [];
    const monthlyTargetKm = getMonthlyTargetKm(profile);

    if (selectedMonth === "all") {
      const currRollup = rollupYearSeries(profile, currSeries, ytdMonthCount);
      const prevYearRollup = rollupYearSeries(profile, prevYearSeries, 12);
      const prevHasData = prevYearRollup.hasAnyActivity;

      return {
        profile,
        periodLabelTh: `ทั้งปี ${year} (สะสม ${ytdMonthCount} เดือน)`,
        periodLabelEn: `FY ${year} (${ytdMonthCount} mo target)`,
        monthKey: `${year}-ALL`,
        isAnnualYtd: true,
        monthsCountedForTarget: ytdMonthCount,
        ...currRollup,
        mom: null,
        yoy: prevHasData ? computeDelta(currRollup, prevYearRollup) : null,
        prevPeriodSnapshot: null,
        prevYearSnapshot: prevHasData
          ? {
              actualDistanceKm: prevYearRollup.actualDistanceKm,
              totalTrips: prevYearRollup.totalTrips,
              operatingHours: prevYearRollup.operatingHours,
              costPerTon: prevYearRollup.costPerTon,
              fuelLitersPerHour: prevYearRollup.fuelLitersPerHour,
            }
          : null,
        monthlySeries: currSeries,
      };
    }

    const idx = selectedMonth - 1;
    const curr = currSeries[idx];
    const prevMonth =
      selectedMonth > 1 ? currSeries[idx - 1] : prevYearSeries[11];
    const prevYearSameMonth = prevYearSeries[idx];
    const mMeta = THAI_MONTHS[idx];

    return {
      profile,
      periodLabelTh: `${mMeta.thFull} ${year}`,
      periodLabelEn: `${mMeta.enFull} ${year}`,
      monthKey: curr.monthKey,
      isAnnualYtd: false,
      monthsCountedForTarget: 1,
      autoStartKm: curr.autoStartKm,
      autoEndKm: curr.autoEndKm,
      autoStartHours: curr.autoStartHours,
      autoEndHours: curr.autoEndHours,
      preStartReadingCount: curr.preStartReadingCount,
      overrideApplied: curr.overrideApplied,
      meterSource: curr.meterSource,
      startKm: curr.startKm,
      endKm: curr.endKm,
      startHours: curr.startHours,
      endHours: curr.endHours,
      actualDistanceKm: curr.actualDistanceKm,
      targetDistanceKm: curr.targetDistanceKm,
      monthlyTargetKm,
      performanceGapKm: curr.performanceGapKm,
      achievementPct: curr.achievementPct,
      totalTrips: curr.totalTrips,
      operatingHours: curr.operatingHours,
      tripsPerHour: curr.tripsPerHour,
      costPerTon: curr.costPerTon,
      fuelLitersPerHour: curr.fuelLitersPerHour,
      evKwhPerHour: curr.evKwhPerHour,
      totalTon: curr.totalTon,
      transferDurationMinutes: curr.transferDurationMinutes,
      timedTripsCount: curr.timedTripsCount,
      avgTripMinutes: curr.avgTripMinutes,
      avgLoadTonPerTrip: curr.avgLoadTonPerTrip,
      capacityUtilizationPct: curr.capacityUtilizationPct,
      fuelLiters: curr.fuelLiters,
      kmPerLiter: curr.kmPerLiter,
      evEnergyKwh: curr.evEnergyKwh,
      fuelCost: curr.fuelCost,
      evEnergyCost: curr.evEnergyCost,
      repairCost: curr.repairCost,
      pmCost: curr.pmCost,
      tireCost: curr.tireCost,
      totalCost: curr.totalCost,
      repairCostPerTon: curr.repairCostPerTon,
      pmCostPerTon: curr.pmCostPerTon,
      fuelCostPerTon: curr.fuelCostPerTon,
      tireCostPerTon: curr.tireCostPerTon,
      mom: prevMonth && prevMonth.hasAnyActivity ? computeDelta(curr, prevMonth) : null,
      yoy:
        prevYearSameMonth && prevYearSameMonth.hasAnyActivity
          ? computeDelta(curr, prevYearSameMonth)
          : null,
      prevPeriodSnapshot:
        prevMonth && prevMonth.hasAnyActivity
          ? {
              actualDistanceKm: prevMonth.actualDistanceKm,
              totalTrips: prevMonth.totalTrips,
              operatingHours: prevMonth.operatingHours,
              costPerTon: prevMonth.costPerTon,
              fuelLitersPerHour: prevMonth.fuelLitersPerHour,
            }
          : null,
      prevYearSnapshot:
        prevYearSameMonth && prevYearSameMonth.hasAnyActivity
          ? {
              actualDistanceKm: prevYearSameMonth.actualDistanceKm,
              totalTrips: prevYearSameMonth.totalTrips,
              operatingHours: prevYearSameMonth.operatingHours,
              costPerTon: prevYearSameMonth.costPerTon,
              fuelLitersPerHour: prevYearSameMonth.fuelLitersPerHour,
            }
          : null,
      monthlySeries: currSeries,
      anomalies: [...curr.anomalies],
      hasAnyActivity: curr.hasAnyActivity,
    };
  });

  // Compute group average Fuel Consumption (L/Hr) for ICE outlier detection
  const groupFuelStats = new Map<string, { sum: number; count: number }>();
  vehicleResults.forEach((v) => {
    if (v.profile.powerType === "ice" && v.fuelLitersPerHour !== null && v.fuelLitersPerHour > 0) {
      const g = v.profile.groupId;
      const prev = groupFuelStats.get(g) || { sum: 0, count: 0 };
      prev.sum += v.fuelLitersPerHour;
      prev.count += 1;
      groupFuelStats.set(g, prev);
    }
  });

  const groupAvgFuelRate: Record<string, number | null> = {};
  groupFuelStats.forEach((stat, grp) => {
    groupAvgFuelRate[grp] = stat.count > 0 ? Number((stat.sum / stat.count).toFixed(2)) : null;
  });

  // Flag fuel rate outliers (> 40% above group mean when >= 2 ICE vehicles have fuel rate in same group)
  vehicleResults.forEach((v) => {
    const stat = groupFuelStats.get(v.profile.groupId);
    if (
      stat &&
      stat.count >= 2 &&
      v.profile.powerType === "ice" &&
      v.fuelLitersPerHour !== null
    ) {
      const avg = stat.sum / stat.count;
      if (v.fuelLitersPerHour > avg * 1.4) {
        v.anomalies.push({
          id: `${v.profile.vehicleId}_${v.monthKey}_fuel_rate_outlier`,
          vehicleId: v.profile.vehicleId,
          monthKey: v.monthKey,
          code: "fuel_rate_outlier",
          severity: "warning",
          messageTh: `อัตราการใช้น้ำมัน ${v.fuelLitersPerHour.toFixed(2)} ลิตร/ชม. สูงกว่าค่าเฉลี่ยกลุ่ม (${avg.toFixed(2)} ลิตร/ชม.) เกิน 40%`,
          messageEn: `Fuel rate ${v.fuelLitersPerHour.toFixed(2)} L/Hr exceeds group average (${avg.toFixed(2)} L/Hr) by >40%`,
        });
      }
    }
  });

  // Aggregate 12-month Fleet Trend for selected year (plus YoY comparison)
  const monthlyTrend: FleetMonthlyTrendRow[] = THAI_MONTHS.map((mMeta, idx) => {
    const monthItems = includedProfiles.map((profile) => ({
      profile,
      ...currentYearSeriesMap.get(profile.vehicleId)![idx],
    }));
    const prevYearItems = includedProfiles.map((profile) => ({
      profile,
      ...prevYearSeriesMap.get(profile.vehicleId)![idx],
    }));

    const currFleet = aggregateVehiclesToFleet(monthItems);
    const prevYearFleet = aggregateVehiclesToFleet(prevYearItems);

    return {
      ...currFleet,
      monthIndex: mMeta.index,
      monthKey: `${year}-${String(mMeta.index).padStart(2, "0")}`,
      thShort: mMeta.thShort,
      thFull: mMeta.thFull,
      enShort: mMeta.enShort,
      enFull: mMeta.enFull,
      yoyActualDistanceKm: prevYearFleet.actualDistanceKm,
      yoyTotalTrips: prevYearFleet.totalTrips,
      yoyCostPerTon: prevYearFleet.costPerTon,
      yoyFuelLitersPerHour: prevYearFleet.fuelLitersPerHour,
      yoyAchievementPct: prevYearFleet.achievementPct,
      hasAnyData:
        currFleet.activeWithDataCount > 0 ||
        currFleet.totalTrips > 0 ||
        currFleet.totalCost > 0 ||
        currFleet.actualDistanceKm !== null,
    };
  });

  // Fleet Summaries for selected period
  const fleetSummary = aggregateVehiclesToFleet(vehicleResults);
  const iceSummary = aggregateVehiclesToFleet(
    vehicleResults.filter((v) => v.profile.powerType === "ice")
  );
  const evSummary = aggregateVehiclesToFleet(
    vehicleResults.filter((v) => v.profile.powerType === "ev")
  );
  const trailerSummary = aggregateVehiclesToFleet(
    vehicleResults.filter((v) => v.profile.powerType === "trailer")
  );

  const groupSummaries: Record<VehiclePerfGroupKey, FleetAggregatedKpis> = {
    tt_sc: aggregateVehiclesToFleet(
      vehicleResults.filter((v) => v.profile.groupId === "tt_sc")
    ),
    ttev: aggregateVehiclesToFleet(
      vehicleResults.filter((v) => v.profile.groupId === "ttev")
    ),
    fl: aggregateVehiclesToFleet(
      vehicleResults.filter((v) => v.profile.groupId === "fl")
    ),
    ttl: aggregateVehiclesToFleet(
      vehicleResults.filter((v) => v.profile.groupId === "ttl")
    ),
  };

  // Fleet MoM & YoY
  let fleetMom: KpiComparisonDelta | null = null;
  let fleetYoy: KpiComparisonDelta | null = null;

  if (selectedMonth === "all") {
    const prevYearAnnualItems = includedProfiles.map((profile) => ({
      profile,
      ...rollupYearSeries(profile, prevYearSeriesMap.get(profile.vehicleId) || [], 12),
    }));
    const prevYearFleet = aggregateVehiclesToFleet(prevYearAnnualItems);
    if (prevYearFleet.activeWithDataCount > 0) {
      fleetYoy = computeDelta(fleetSummary, prevYearFleet);
    }
  } else {
    const idx = selectedMonth - 1;
    const prevMonthItems = includedProfiles.map((profile) => ({
      profile,
      ...(selectedMonth > 1
        ? currentYearSeriesMap.get(profile.vehicleId)![idx - 1]
        : prevYearSeriesMap.get(profile.vehicleId)![11]),
    }));
    const prevMonthFleet = aggregateVehiclesToFleet(prevMonthItems);
    if (prevMonthFleet.activeWithDataCount > 0) {
      fleetMom = computeDelta(fleetSummary, prevMonthFleet);
    }

    const prevYearMonthItems = includedProfiles.map((profile) => ({
      profile,
      ...prevYearSeriesMap.get(profile.vehicleId)![idx],
    }));
    const prevYearMonthFleet = aggregateVehiclesToFleet(prevYearMonthItems);
    if (prevYearMonthFleet.activeWithDataCount > 0) {
      fleetYoy = computeDelta(fleetSummary, prevYearMonthFleet);
    }
  }

  // Deduplicate & sort anomalies
  const anomalyMap = new Map<string, VehicleAnomaly>();
  vehicleResults.forEach((v) => {
    v.anomalies.forEach((a) => {
      anomalyMap.set(a.id, a);
    });
  });

  const severityRank: Record<VehicleAnomalySeverity, number> = {
    error: 0,
    warning: 1,
    info: 2,
  };
  const anomalies = Array.from(anomalyMap.values()).sort((a, b) => {
    const s = severityRank[a.severity] - severityRank[b.severity];
    if (s !== 0) return s;
    return a.vehicleId.localeCompare(b.vehicleId, "en", { numeric: true });
  });

  return {
    year,
    selectedMonth,
    availableYears: Array.from(yearsSet).sort((a, b) => b - a),
    vehicles: vehicleResults,
    fleetSummary,
    fleetMom,
    fleetYoy,
    iceSummary,
    evSummary,
    trailerSummary,
    groupSummaries,
    monthlyTrend,
    anomalies,
    groupAvgFuelRate,
  };
}

export function getPerfGroupLabel(
  groupId: VehiclePerfGroupKey | "other",
  isEn: boolean
): string {
  switch (groupId) {
    case "tt_sc":
      return isEn ? "Tractor TT / Clamp SC" : "หัวลาก TT / รถคีบ SC";
    case "ttev":
      return isEn ? "Electric Tractor TTEV" : "หัวลากไฟฟ้า TTEV";
    case "fl":
      return isEn ? "Forklift FL" : "โฟล์คลิฟท์ FL";
    case "ttl":
      return isEn ? "Trailer TTL" : "หางลาก TTL";
    default:
      return isEn ? "Other Vehicles" : "รถประเภทอื่น";
  }
}
