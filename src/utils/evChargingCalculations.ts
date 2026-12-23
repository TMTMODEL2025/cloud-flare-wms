/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Vehicle } from "../types/officer";
import { MhPreStartInspectionRecord } from "../services/forkliftDataService";
import { isElectricTractorVehicle } from "./vehicleHelpers";

export const EV_CHARGER_BAY_CODES = ["CS-01", "CS-02", "CS-03", "CS-04", "CS-05"] as const;
export type EvChargerBayCode = string;

export const EV_CHARGER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,15}$/;

export function normalizeChargerBayCode(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .slice(0, 16);
}

export function isValidChargerBayCode(code: string): boolean {
  return EV_CHARGER_CODE_PATTERN.test(normalizeChargerBayCode(code));
}

export function sortChargerBayCodes(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

export function suggestNextChargerBayCode(existingCodes: string[]): string {
  const existingSet = new Set(existingCodes.map((c) => normalizeChargerBayCode(c)));
  let maxCsNum = 5;
  for (const code of existingSet) {
    const m = /^CS-(\d+)$/.exec(code);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxCsNum) maxCsNum = n;
    }
  }
  let candidateNum = maxCsNum + 1;
  while (existingSet.has(`CS-${String(candidateNum).padStart(2, "0")}`) && candidateNum < 999) {
    candidateNum += 1;
  }
  return `CS-${String(candidateNum).padStart(2, "0")}`;
}

export function formatBayRangeLabel(bayCodes: string[], isEn: boolean): string {
  if (bayCodes.length === 0) return isEn ? "0 bays" : "0 ตู้";
  const sorted = [...bayCodes].sort(sortChargerBayCodes);
  if (sorted.length === 1) return sorted[0];
  return `${sorted[0]} – ${sorted[sorted.length - 1]}`;
}

export const EV_MINUTES_PER_PERCENT = 1.45;
export const EV_CHARGER_POWER_KW = 16;
export const EV_METER_MAX_JUMP = 50;

export type EvTariffPeriod = "peak" | "off_peak" | "normal";

export const EV_TARIFF_RATES: Record<EvTariffPeriod, number> = {
  peak: 4.1839,
  off_peak: 2.6037,
  normal: 3.5,
};

export interface EvTariffInfo {
  period: EvTariffPeriod;
  ratePerKwh: number;
  labelTh: string;
  labelEn: string;
  shortLabel: string;
  windowDescTh: string;
  windowDescEn: string;
}

export const EV_TARIFF_META: Record<EvTariffPeriod, EvTariffInfo> = {
  peak: {
    period: "peak",
    ratePerKwh: EV_TARIFF_RATES.peak,
    labelTh: "Peak (ช่วงเวลาเร่งด่วน)",
    labelEn: "Peak Rate",
    shortLabel: "Peak",
    windowDescTh: "12:00–13:00 น. และ 17:00–17:30 น.",
    windowDescEn: "12:00–13:00 & 17:00–17:30",
  },
  off_peak: {
    period: "off_peak",
    ratePerKwh: EV_TARIFF_RATES.off_peak,
    labelTh: "Off-Peak (ช่วงประหยัด)",
    labelEn: "Off-Peak Rate",
    shortLabel: "Off-Peak",
    windowDescTh: "00:00–01:00 น. และ 05:00–05:30 น.",
    windowDescEn: "00:00–01:00 & 05:00–05:30",
  },
  normal: {
    period: "normal",
    ratePerKwh: EV_TARIFF_RATES.normal,
    labelTh: "Normal (อัตราปกติ)",
    labelEn: "Normal Rate",
    shortLabel: "Normal",
    windowDescTh: "ช่วงเวลาอื่น ๆ นอกเหนือจาก Peak / Off-Peak",
    windowDescEn: "All other hours",
  },
};

/**
 * Resolves Electricity Tariff strictly from the local start charging time:
 * - Peak (4.1839 THB/kWh): 12:00 - 13:00 and 17:00 - 17:30
 * - Off-Peak (2.6037 THB/kWh): 00:00 - 01:00 and 05:00 - 05:30
 * - Normal (3.5000 THB/kWh): All other times
 */
export function resolveElectricityTariff(date: Date): EvTariffInfo {
  const totalMinutes = date.getHours() * 60 + date.getMinutes();

  // Peak: 12:00 (720) - 13:00 (780), 17:00 (1020) - 17:30 (1050)
  const isPeak =
    (totalMinutes >= 12 * 60 && totalMinutes <= 13 * 60) ||
    (totalMinutes >= 17 * 60 && totalMinutes <= 17 * 60 + 30);
  if (isPeak) {
    return EV_TARIFF_META.peak;
  }

  // Off-Peak: 00:00 (0) - 01:00 (60), 05:00 (300) - 05:30 (330)
  const isOffPeak =
    (totalMinutes >= 0 && totalMinutes <= 60) ||
    (totalMinutes >= 5 * 60 && totalMinutes <= 5 * 60 + 30);
  if (isOffPeak) {
    return EV_TARIFF_META.off_peak;
  }

  return EV_TARIFF_META.normal;
}

export interface RealTimeChargingMetrics {
  elapsedMinutes: number;
  estimatedTotalMinutes: number;
  estimatedFullTimeMs: number;
  rawCurrentBatteryPct: number;
  currentBatteryPct: number;
  accumulatedKwh: number;
  accumulatedCostThb: number;
  remainingMinutes: number;
  overtimeMinutes: number;
  isFull: boolean;
  isOverdue: boolean;
  progressPct: number;
}

/**
 * Real-Time Charging Calculation:
 * - Current Battery % = startBatteryPct + (elapsedMinutes / 1.45)  [clamped to 100%]
 * - Accumulated Energy (kWh) = (effectiveMinutes * 16) / 60
 * - Accumulated Cost (THB) = accumulatedKwh * tariffRatePerKwh
 * - Estimated Full Time = startTime + estimatedTotalMinutes
 * - Countdown = estimatedTotalMinutes - elapsedMinutes
 */
export function computeRealTimeChargingMetrics(params: {
  startTimeMs: number;
  startBatteryPct: number;
  tariffRatePerKwh: number;
  nowMs?: number;
  chargerPowerKw?: number;
}): RealTimeChargingMetrics {
  const nowMs = params.nowMs ?? Date.now();
  const powerKw = params.chargerPowerKw && params.chargerPowerKw > 0 ? params.chargerPowerKw : EV_CHARGER_POWER_KW;
  const startPct = Math.max(0, Math.min(100, Number(params.startBatteryPct) || 0));
  const rawElapsedMinutes = Math.max(0, (nowMs - params.startTimeMs) / 60000);
  const estimatedTotalMinutes = Math.max(0, (100 - startPct) * EV_MINUTES_PER_PERCENT);
  const estimatedFullTimeMs = params.startTimeMs + estimatedTotalMinutes * 60000;

  // Immediately freeze ALL calculated metrics once battery reaches 100%
  const isFull = startPct >= 100 || rawElapsedMinutes >= estimatedTotalMinutes;
  const elapsedMinutes = Math.min(rawElapsedMinutes, estimatedTotalMinutes);
  const rawCurrentBatteryPct = isFull
    ? 100
    : startPct + elapsedMinutes / EV_MINUTES_PER_PERCENT;
  const currentBatteryPct = isFull ? 100 : Math.min(100, rawCurrentBatteryPct);

  const accumulatedKwh = (elapsedMinutes * powerKw) / 60;
  const accumulatedCostThb = accumulatedKwh * params.tariffRatePerKwh;

  const remainingMinutes = isFull ? 0 : Math.max(0, estimatedTotalMinutes - elapsedMinutes);
  const overtimeMinutes = 0;
  const isOverdue = false;

  return {
    elapsedMinutes,
    estimatedTotalMinutes,
    estimatedFullTimeMs,
    rawCurrentBatteryPct,
    currentBatteryPct,
    accumulatedKwh,
    accumulatedCostThb,
    remainingMinutes,
    overtimeMinutes,
    isFull,
    isOverdue,
    progressPct: Math.max(0, Math.min(100, currentBatteryPct)),
  };
}

export interface PostChargingMetrics {
  startBatteryPct: number;
  endBatteryPct: number;
  actualElapsedMinutes: number;
  totalChargingMinutes: number;
  overtimeMinutes: number;
  energyKwh: number;
  netCostThb: number;
}

/**
 * Post-Charging Calculation (Auto-calculated on Stop, or recalculated on Supervisor edit):
 * - Freezes immediately upon reaching 100% (no extra duration/energy/cost accrued while waiting for Stop)
 * - Auto endBatteryPct = min(100, startBatteryPct + (effectiveElapsedMinutes / 1.45))
 * - Total Charging Time (min) = (endBatteryPct - startBatteryPct) * 1.45
 * - Total Energy (kWh) = (totalChargingMinutes * 16) / 60
 * - Net Electricity Cost (THB) = energyKwh * tariffRatePerKwh
 */
export function computePostChargingMetrics(params: {
  startTimeMs: number;
  endTimeMs: number;
  startBatteryPct: number;
  tariffRatePerKwh: number;
  overrideEndBatteryPct?: number | null;
  chargerPowerKw?: number;
}): PostChargingMetrics {
  const powerKw = params.chargerPowerKw && params.chargerPowerKw > 0 ? params.chargerPowerKw : EV_CHARGER_POWER_KW;
  const startPct = Math.max(0, Math.min(100, Number(params.startBatteryPct) || 0));
  const rawElapsedMinutes = Math.max(0, (params.endTimeMs - params.startTimeMs) / 60000);
  const estimatedTotalMinutes = Math.max(0, (100 - startPct) * EV_MINUTES_PER_PERCENT);
  const effectiveElapsedMinutes = Math.min(rawElapsedMinutes, estimatedTotalMinutes);

  let endPct: number;
  if (
    params.overrideEndBatteryPct !== undefined &&
    params.overrideEndBatteryPct !== null &&
    Number.isFinite(Number(params.overrideEndBatteryPct))
  ) {
    endPct = Math.max(startPct, Math.min(100, Number(params.overrideEndBatteryPct)));
  } else {
    endPct =
      rawElapsedMinutes >= estimatedTotalMinutes
        ? 100
        : Math.min(100, startPct + effectiveElapsedMinutes / EV_MINUTES_PER_PERCENT);
  }
  const roundedEndPct = Number(endPct.toFixed(2));
  const totalChargingMinutes = Number(
    (Math.max(0, roundedEndPct - startPct) * EV_MINUTES_PER_PERCENT).toFixed(2)
  );
  const energyKwh = Number(((totalChargingMinutes * powerKw) / 60).toFixed(3));
  const netCostThb = Number((energyKwh * params.tariffRatePerKwh).toFixed(2));
  const overtimeMinutes = 0;

  return {
    startBatteryPct: startPct,
    endBatteryPct: roundedEndPct,
    actualElapsedMinutes: Number(effectiveElapsedMinutes.toFixed(2)),
    totalChargingMinutes,
    overtimeMinutes,
    energyKwh,
    netCostThb,
  };
}

export interface MeterValidationResult {
  valid: boolean;
  reasonCode: "ok" | "empty" | "invalid_number" | "below_latest" | "exceeds_max_jump";
  minAllowed: number | null;
  maxAllowed: number | null;
  messageTh: string;
  messageEn: string;
}

/**
 * Validates pre-charge Odometer KM or Hour Meter against latest recorded value:
 * Rule: Must not be less than latest value, and must not exceed latest + 50.
 */
export function validatePreChargeMeterReading(params: {
  rawValue: string;
  latestValue: number | null;
  unitLabelTh: string;
  unitLabelEn: string;
  maxJump?: number;
}): MeterValidationResult {
  const maxJump = params.maxJump ?? EV_METER_MAX_JUMP;
  const trimmed = String(params.rawValue ?? "").trim();
  if (!trimmed) {
    return {
      valid: false,
      reasonCode: "empty",
      minAllowed: params.latestValue,
      maxAllowed: params.latestValue !== null ? Number((params.latestValue + maxJump).toFixed(2)) : null,
      messageTh: `กรุณาระบุ${params.unitLabelTh}`,
      messageEn: `Please enter ${params.unitLabelEn}`,
    };
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return {
      valid: false,
      reasonCode: "invalid_number",
      minAllowed: params.latestValue,
      maxAllowed: params.latestValue !== null ? Number((params.latestValue + maxJump).toFixed(2)) : null,
      messageTh: `${params.unitLabelTh}ต้องเป็นตัวเลขที่มากกว่าหรือเท่ากับ 0`,
      messageEn: `${params.unitLabelEn} must be a valid non-negative number`,
    };
  }

  if (params.latestValue === null || !Number.isFinite(params.latestValue)) {
    return {
      valid: true,
      reasonCode: "ok",
      minAllowed: 0,
      maxAllowed: null,
      messageTh: "บันทึกค่าตั้งต้นครั้งแรกของรถคันนี้",
      messageEn: "Initial baseline reading for this vehicle",
    };
  }

  const minAllowed = Number(params.latestValue.toFixed(2));
  const maxAllowed = Number((params.latestValue + maxJump).toFixed(2));

  if (num < minAllowed) {
    return {
      valid: false,
      reasonCode: "below_latest",
      minAllowed,
      maxAllowed,
      messageTh: `ต่ำกว่าค่าล่าสุด (${minAllowed.toLocaleString("en-US")}) — ช่วงที่อนุญาต ${minAllowed.toLocaleString("en-US")} ถึง ${maxAllowed.toLocaleString("en-US")}`,
      messageEn: `Below latest reading (${minAllowed.toLocaleString("en-US")}) — Allowed range ${minAllowed.toLocaleString("en-US")}–${maxAllowed.toLocaleString("en-US")}`,
    };
  }

  if (num > maxAllowed) {
    return {
      valid: false,
      reasonCode: "exceeds_max_jump",
      minAllowed,
      maxAllowed,
      messageTh: `เกินขอบเขต +${maxJump} จากค่าล่าสุด (สูงสุด ${maxAllowed.toLocaleString("en-US")}) — กรุณาติดต่อหัวหน้างานปลดล็อก`,
      messageEn: `Exceeds +${maxJump} limit above latest (max ${maxAllowed.toLocaleString("en-US")}) — Supervisor unlock required`,
    };
  }

  return {
    valid: true,
    reasonCode: "ok",
    minAllowed,
    maxAllowed,
    messageTh: `อยู่ในเกณฑ์ที่อนุญาต (+${(num - minAllowed).toFixed(1)})`,
    messageEn: `Within allowed range (+${(num - minAllowed).toFixed(1)})`,
  };
}

export interface LatestVehicleMeterSnapshot {
  vehicleId: string;
  latestKm: number | null;
  latestKmSource: "ev_charging" | "pre_start" | null;
  latestKmDate: string;
  latestHours: number | null;
  latestHoursSource: "ev_charging" | "pre_start" | null;
  latestHoursDate: string;
}

export interface EvSessionMeterLike {
  vehicleId: string;
  status: string;
  startOdometerKm?: number | null;
  startHourMeter?: number | null;
  startTimeIso?: string;
  workDate?: string;
}

/**
 * Resolves the latest Odometer KM and Hour Meter for every vehicle by inspecting
 * both non-cancelled EV Charging sessions and Pre-Start Inspection logs.
 * Uses the highest recorded valid reading (and tracks its latest source & date).
 */
export function resolveLatestVehicleMeters(
  evSessions: EvSessionMeterLike[],
  preStartRecords: MhPreStartInspectionRecord[]
): Record<string, LatestVehicleMeterSnapshot> {
  const map: Record<string, LatestVehicleMeterSnapshot> = {};

  const ensureEntry = (vehicleId: string): LatestVehicleMeterSnapshot => {
    const key = String(vehicleId || "").trim().toUpperCase();
    if (!map[key]) {
      map[key] = {
        vehicleId: key,
        latestKm: null,
        latestKmSource: null,
        latestKmDate: "",
        latestHours: null,
        latestHoursSource: null,
        latestHoursDate: "",
      };
    }
    return map[key];
  };

  for (const rec of preStartRecords) {
    if (!rec.vehicleId) continue;
    const entry = ensureEntry(rec.vehicleId);
    const stamp = rec.inspectionDate || rec.createdAt || "";
    if (typeof rec.mileageKm === "number" && Number.isFinite(rec.mileageKm) && rec.mileageKm > 0) {
      if (entry.latestKm === null || rec.mileageKm > entry.latestKm) {
        entry.latestKm = rec.mileageKm;
        entry.latestKmSource = "pre_start";
        entry.latestKmDate = stamp;
      }
    }
    if (
      typeof rec.operatingHours === "number" &&
      Number.isFinite(rec.operatingHours) &&
      rec.operatingHours > 0
    ) {
      if (entry.latestHours === null || rec.operatingHours > entry.latestHours) {
        entry.latestHours = rec.operatingHours;
        entry.latestHoursSource = "pre_start";
        entry.latestHoursDate = stamp;
      }
    }
  }

  for (const s of evSessions) {
    if (!s.vehicleId || s.status === "cancelled") continue;
    const entry = ensureEntry(s.vehicleId);
    const stamp = s.startTimeIso || s.workDate || "";
    if (
      typeof s.startOdometerKm === "number" &&
      Number.isFinite(s.startOdometerKm) &&
      s.startOdometerKm > 0
    ) {
      if (entry.latestKm === null || s.startOdometerKm >= entry.latestKm) {
        entry.latestKm = s.startOdometerKm;
        entry.latestKmSource = "ev_charging";
        entry.latestKmDate = stamp;
      }
    }
    if (
      typeof s.startHourMeter === "number" &&
      Number.isFinite(s.startHourMeter) &&
      s.startHourMeter > 0
    ) {
      if (entry.latestHours === null || s.startHourMeter >= entry.latestHours) {
        entry.latestHours = s.startHourMeter;
        entry.latestHoursSource = "ev_charging";
        entry.latestHoursDate = stamp;
      }
    }
  }

  return map;
}

/**
 * Identifies EV vehicles eligible for EV Charging (Electric Tractors TTEV-* and any electric forklift/vehicle).
 */
export function isEvChargeableVehicle(v: Vehicle): boolean {
  if (isElectricTractorVehicle(v)) return true;
  const engine = String(v.engineType || "").toLowerCase();
  const id = String(v.vehicleId || "").trim().toUpperCase();
  const desc = String(v.description || "").toLowerCase();
  return (
    engine.includes("ไฟฟ้า") ||
    engine.includes("electric") ||
    engine.includes("ev") ||
    id.startsWith("TTEV") ||
    id.startsWith("EV-") ||
    desc.includes("ไฟฟ้า")
  );
}

export function formatCountdownHms(remainingMinutes: number): string {
  const absSeconds = Math.max(0, Math.round(Math.abs(remainingMinutes) * 60));
  const hrs = Math.floor(absSeconds / 3600);
  const mins = Math.floor((absSeconds % 3600) / 60);
  const secs = absSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function formatMinutesAsHm(totalMinutes: number, isEn = false): string {
  const minsRounded = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(minsRounded / 60);
  const m = minsRounded % 60;
  if (h === 0) return isEn ? `${m}m` : `${m} นาที`;
  if (m === 0) return isEn ? `${h}h` : `${h} ชม.`;
  return isEn ? `${h}h ${m}m` : `${h} ชม. ${m} นาที`;
}

export function formatTimeHm(isoOrMs: string | number): string {
  const d = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatShortDateTime(isoOrMs: string | number): string {
  const d = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return "—";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${day}/${m}/${y} ${formatTimeHm(d.getTime())}`;
}

export function getLocalDateYmd(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getLocalMonthKey(date = new Date()): string {
  return getLocalDateYmd(date).slice(0, 7);
}
