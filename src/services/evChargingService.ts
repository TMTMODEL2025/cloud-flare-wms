/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { dbForklift, handleFirestoreError, OperationType } from "./firebase";
import {
  EV_CHARGER_BAY_CODES,
  EV_CHARGER_POWER_KW,
  EV_MINUTES_PER_PERCENT,
  EvChargerBayCode,
  EvTariffPeriod,
  computePostChargingMetrics,
  getLocalDateYmd,
  getLocalMonthKey,
  isValidChargerBayCode,
  normalizeChargerBayCode,
  resolveElectricityTariff,
  sortChargerBayCodes,
} from "../utils/evChargingCalculations";

export const MH_EV_CHARGING_SESSIONS_COLLECTION = "mh_ev_charging_sessions";
export const MH_EV_CHARGERS_COLLECTION = "mh_ev_chargers";
export const EV_CHARGING_UPDATED_EVENT = "wms-ev-charging-updated";

const LOCAL_SESSIONS_CACHE_KEY = "wms_mh_ev_charging_sessions_v1";
const LOCAL_BAYS_CACHE_KEY = "wms_mh_ev_chargers_v1";
const READ_TIMEOUT_MS = 12000;

export type EvChargingSessionStatus = "charging" | "completed" | "cancelled";
export type EvStopMethod = "operator" | "supervisor_force";
export type EvChargerBayStatus = "available" | "maintenance";

export interface EvChargingSessionRecord {
  id: string;
  sessionCode: string;
  chargerId: EvChargerBayCode;
  vehicleId: string;
  driverName: string;
  driverEmployeeId?: string;
  shift?: string;
  workDate: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  year: number;

  // Pre-charge readings & validation audit
  startOdometerKm: number;
  startHourMeter: number;
  previousOdometerKm?: number | null;
  previousHourMeter?: number | null;
  startBatteryPct: number;
  meterOverrideUsed: boolean;
  meterOverrideReason?: string;
  meterOverrideBy?: string;

  // Tariff snapshot locked at start time
  tariffPeriod: EvTariffPeriod;
  tariffRatePerKwh: number;
  chargerPowerKw: number;

  // Lifecycle & timing
  status: EvChargingSessionStatus;
  startTimeIso: string;
  startTimeMs: number;
  estimatedTotalMinutes: number;
  estimatedFullTimeIso: string;
  estimatedFullTimeMs: number;

  // Post-charging final outputs
  endTimeIso?: string;
  endTimeMs?: number;
  endBatteryPct?: number;
  totalChargingMinutes?: number;
  actualElapsedMinutes?: number;
  overtimeMinutes?: number;
  energyKwh?: number;
  netCostThb?: number;
  stoppedBy?: string;
  stopMethod?: EvStopMethod;
  notes?: string;

  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface EvChargerBayConfig {
  id: EvChargerBayCode;
  bayCode: EvChargerBayCode;
  label: string;
  powerKw: number;
  bayStatus: EvChargerBayStatus;
  maintenanceNote?: string;
  isDefault?: boolean;
  updatedAt: string;
  updatedBy?: string;
}

const DEFAULT_BAY_CODE_SET = new Set<string>(EV_CHARGER_BAY_CODES);

export const DEFAULT_EV_CHARGER_BAYS: EvChargerBayConfig[] = EV_CHARGER_BAY_CODES.map((code, idx) => ({
  id: code,
  bayCode: code,
  label: `ตู้ชาร์จ ${code} (ช่องจอด ${idx + 1})`,
  powerKw: EV_CHARGER_POWER_KW,
  bayStatus: "available",
  maintenanceNote: "",
  isDefault: true,
  updatedAt: "",
  updatedBy: "",
}));

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout`)), READ_TIMEOUT_MS);
    promise
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function getNowIso(): string {
  return new Date().toISOString();
}

function sanitizeStr(val: unknown, maxLen: number): string {
  return String(val ?? "").trim().slice(0, maxLen);
}

function sanitizeNum(val: unknown, min: number, max: number, decimals = 2): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Number(Math.max(min, Math.min(max, num)).toFixed(decimals));
}

function dispatchEvChargingUpdated(): void {
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(EV_CHARGING_UPDATED_EVENT));
    }
  } catch {
    // Ignore non-browser environments
  }
}

export function loadCachedEvChargingSessions(): EvChargingSessionRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_SESSIONS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as EvChargingSessionRecord[];
  } catch {
    return [];
  }
}

function saveCachedEvChargingSessions(records: EvChargingSessionRecord[]): void {
  try {
    localStorage.setItem(LOCAL_SESSIONS_CACHE_KEY, JSON.stringify(records.slice(0, 1200)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCachedEvChargerBays(): EvChargerBayConfig[] {
  try {
    const raw = localStorage.getItem(LOCAL_BAYS_CACHE_KEY);
    if (!raw) return DEFAULT_EV_CHARGER_BAYS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_EV_CHARGER_BAYS;
    return mergeBayConfigs(parsed as EvChargerBayConfig[]);
  } catch {
    return DEFAULT_EV_CHARGER_BAYS;
  }
}

function saveCachedEvChargerBays(bays: EvChargerBayConfig[]): void {
  try {
    localStorage.setItem(LOCAL_BAYS_CACHE_KEY, JSON.stringify(bays));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeBayConfigs(rawList: Partial<EvChargerBayConfig>[]): EvChargerBayConfig[] {
  const map = new Map<string, EvChargerBayConfig>();
  DEFAULT_EV_CHARGER_BAYS.forEach((b) => map.set(b.bayCode, { ...b }));

  for (const item of rawList) {
    const code = normalizeChargerBayCode(String(item.bayCode || item.id || ""));
    if (!isValidChargerBayCode(code)) continue;
    const base = map.get(code);
    const defaultLabel = base?.label || `ตู้ชาร์จ ${code}`;
    map.set(code, {
      id: code,
      bayCode: code,
      label: sanitizeStr(item.label, 80) || defaultLabel,
      powerKw: sanitizeNum(item.powerKw ?? base?.powerKw ?? EV_CHARGER_POWER_KW, 1, 500, 2),
      bayStatus: item.bayStatus === "maintenance" ? "maintenance" : "available",
      maintenanceNote: sanitizeStr(item.maintenanceNote, 300),
      isDefault: DEFAULT_BAY_CODE_SET.has(code),
      updatedAt: sanitizeStr(item.updatedAt, 64),
      updatedBy: sanitizeStr(item.updatedBy, 128),
    });
  }

  return Array.from(map.values()).sort((a, b) => sortChargerBayCodes(a.bayCode, b.bayCode));
}

let memorySessionsCache: EvChargingSessionRecord[] | null = null;
let memorySessionsFetchedAt = 0;

function upsertSessionIntoMemory(record: EvChargingSessionRecord): void {
  const current = memorySessionsCache ?? loadCachedEvChargingSessions();
  const idx = current.findIndex((r) => r.id === record.id);
  const next =
    idx >= 0
      ? current.map((r, i) => (i === idx ? record : r))
      : [record, ...current];
  next.sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
  memorySessionsCache = next;
  saveCachedEvChargingSessions(next);
}

function removeSessionFromMemory(sessionId: string): void {
  const current = memorySessionsCache ?? loadCachedEvChargingSessions();
  const next = current.filter((r) => r.id !== sessionId);
  memorySessionsCache = next;
  saveCachedEvChargingSessions(next);
}

function normalizeSessionDoc(id: string, raw: Record<string, unknown>): EvChargingSessionRecord | null {
  const chargerRaw = normalizeChargerBayCode(String(raw.chargerId || ""));
  if (!isValidChargerBayCode(chargerRaw)) return null;
  const vehicleId = sanitizeStr(raw.vehicleId, 64).toUpperCase();
  if (!vehicleId) return null;

  const startTimeIso = sanitizeStr(raw.startTimeIso, 64) || getNowIso();
  const startTimeMs =
    typeof raw.startTimeMs === "number" && Number.isFinite(raw.startTimeMs)
      ? raw.startTimeMs
      : new Date(startTimeIso).getTime() || Date.now();
  const startBatteryPct = sanitizeNum(raw.startBatteryPct, 0, 100, 2);
  const estimatedTotalMinutes =
    typeof raw.estimatedTotalMinutes === "number" && Number.isFinite(raw.estimatedTotalMinutes)
      ? raw.estimatedTotalMinutes
      : Number(((100 - startBatteryPct) * EV_MINUTES_PER_PERCENT).toFixed(2));
  const estimatedFullTimeMs =
    typeof raw.estimatedFullTimeMs === "number" && Number.isFinite(raw.estimatedFullTimeMs)
      ? raw.estimatedFullTimeMs
      : startTimeMs + estimatedTotalMinutes * 60000;
  const estimatedFullTimeIso =
    sanitizeStr(raw.estimatedFullTimeIso, 64) || new Date(estimatedFullTimeMs).toISOString();

  const tariffPeriod: EvTariffPeriod =
    raw.tariffPeriod === "peak" || raw.tariffPeriod === "off_peak" || raw.tariffPeriod === "normal"
      ? raw.tariffPeriod
      : resolveElectricityTariff(new Date(startTimeMs)).period;

  const status: EvChargingSessionStatus =
    raw.status === "charging" || raw.status === "completed" || raw.status === "cancelled"
      ? raw.status
      : "completed";

  const workDate = sanitizeStr(raw.workDate, 16) || getLocalDateYmd(new Date(startTimeMs));
  const monthKey = sanitizeStr(raw.monthKey, 10) || workDate.slice(0, 7);
  const year = Number(monthKey.slice(0, 4)) || new Date(startTimeMs).getFullYear();

  return {
    id,
    sessionCode: sanitizeStr(raw.sessionCode, 64) || id,
    chargerId: chargerRaw,
    vehicleId,
    driverName: sanitizeStr(raw.driverName, 128) || "ไม่ระบุ",
    driverEmployeeId: raw.driverEmployeeId ? sanitizeStr(raw.driverEmployeeId, 64) : undefined,
    shift: raw.shift ? sanitizeStr(raw.shift, 64) : undefined,
    workDate,
    monthKey,
    year,
    startOdometerKm: sanitizeNum(raw.startOdometerKm, 0, 10000000, 2),
    startHourMeter: sanitizeNum(raw.startHourMeter, 0, 1000000, 2),
    previousOdometerKm:
      typeof raw.previousOdometerKm === "number" && Number.isFinite(raw.previousOdometerKm)
        ? raw.previousOdometerKm
        : null,
    previousHourMeter:
      typeof raw.previousHourMeter === "number" && Number.isFinite(raw.previousHourMeter)
        ? raw.previousHourMeter
        : null,
    startBatteryPct,
    meterOverrideUsed: Boolean(raw.meterOverrideUsed),
    meterOverrideReason: raw.meterOverrideReason ? sanitizeStr(raw.meterOverrideReason, 300) : undefined,
    meterOverrideBy: raw.meterOverrideBy ? sanitizeStr(raw.meterOverrideBy, 128) : undefined,
    tariffPeriod,
    tariffRatePerKwh: sanitizeNum(raw.tariffRatePerKwh, 0, 100, 4),
    chargerPowerKw: sanitizeNum(raw.chargerPowerKw ?? EV_CHARGER_POWER_KW, 1, 500, 2),
    status,
    startTimeIso,
    startTimeMs,
    estimatedTotalMinutes,
    estimatedFullTimeIso,
    estimatedFullTimeMs,
    endTimeIso: raw.endTimeIso ? sanitizeStr(raw.endTimeIso, 64) : undefined,
    endTimeMs:
      typeof raw.endTimeMs === "number" && Number.isFinite(raw.endTimeMs) ? raw.endTimeMs : undefined,
    endBatteryPct:
      typeof raw.endBatteryPct === "number" && Number.isFinite(raw.endBatteryPct)
        ? sanitizeNum(raw.endBatteryPct, 0, 100, 2)
        : undefined,
    totalChargingMinutes:
      typeof raw.totalChargingMinutes === "number" && Number.isFinite(raw.totalChargingMinutes)
        ? sanitizeNum(raw.totalChargingMinutes, 0, 10000, 2)
        : undefined,
    actualElapsedMinutes:
      typeof raw.actualElapsedMinutes === "number" && Number.isFinite(raw.actualElapsedMinutes)
        ? sanitizeNum(raw.actualElapsedMinutes, 0, 100000, 2)
        : undefined,
    overtimeMinutes:
      typeof raw.overtimeMinutes === "number" && Number.isFinite(raw.overtimeMinutes)
        ? sanitizeNum(raw.overtimeMinutes, 0, 100000, 2)
        : undefined,
    energyKwh:
      typeof raw.energyKwh === "number" && Number.isFinite(raw.energyKwh)
        ? sanitizeNum(raw.energyKwh, 0, 100000, 3)
        : undefined,
    netCostThb:
      typeof raw.netCostThb === "number" && Number.isFinite(raw.netCostThb)
        ? sanitizeNum(raw.netCostThb, 0, 1000000, 2)
        : undefined,
    stoppedBy: raw.stoppedBy ? sanitizeStr(raw.stoppedBy, 128) : undefined,
    stopMethod:
      raw.stopMethod === "operator" || raw.stopMethod === "supervisor_force"
        ? raw.stopMethod
        : undefined,
    notes: raw.notes ? sanitizeStr(raw.notes, 500) : undefined,
    createdAt: sanitizeStr(raw.createdAt, 64) || startTimeIso,
    updatedAt: sanitizeStr(raw.updatedAt, 64) || startTimeIso,
    updatedBy: raw.updatedBy ? sanitizeStr(raw.updatedBy, 128) : undefined,
  };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out;
}

/**
 * Fetches EV charging sessions with bounded limit, short-term memory cache,
 * timeout resilience, and localStorage fallback.
 */
export async function fetchEvChargingSessionsOnce(options?: {
  year?: number;
  maxDocs?: number;
  forceRefresh?: boolean;
}): Promise<EvChargingSessionRecord[]> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const maxDocs = Math.min(1000, Math.max(50, options?.maxDocs ?? 800));
  const now = Date.now();

  if (!forceRefresh && memorySessionsCache && now - memorySessionsFetchedAt < 45000) {
    return options?.year
      ? memorySessionsCache.filter((r) => r.year === options.year)
      : memorySessionsCache;
  }

  try {
    const colRef = collection(dbForklift, MH_EV_CHARGING_SESSIONS_COLLECTION);
    const q = options?.year
      ? query(colRef, where("year", "==", options.year), limit(maxDocs))
      : query(colRef, limit(maxDocs));
    const snap = await withTimeout(getDocs(q), "getDocs(mh_ev_charging_sessions)");
    const records: EvChargingSessionRecord[] = [];
    snap.forEach((d) => {
      const normalized = normalizeSessionDoc(d.id, d.data() as Record<string, unknown>);
      if (normalized) records.push(normalized);
    });
    records.sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));

    if (!options?.year) {
      memorySessionsCache = records;
      memorySessionsFetchedAt = now;
      saveCachedEvChargingSessions(records);
    } else {
      // Merge year results into overall cache
      const existing = (memorySessionsCache ?? loadCachedEvChargingSessions()).filter(
        (r) => r.year !== options.year
      );
      const merged = [...records, ...existing].sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
      memorySessionsCache = merged;
      saveCachedEvChargingSessions(merged);
    }

    return records;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, MH_EV_CHARGING_SESSIONS_COLLECTION);
    } catch {
      // Fall back to local cache gracefully
    }
    const cached = memorySessionsCache ?? loadCachedEvChargingSessions();
    return options?.year ? cached.filter((r) => r.year === options.year) : cached;
  }
}

/**
 * Quota-efficient real-time listener: subscribes ONLY to currently charging sessions (max 5 docs).
 */
export function subscribeToActiveEvChargingSessions(
  onUpdate: (activeSessions: EvChargingSessionRecord[]) => void
): () => void {
  const colRef = collection(dbForklift, MH_EV_CHARGING_SESSIONS_COLLECTION);
  const q = query(colRef, where("status", "==", "charging"), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const list: EvChargingSessionRecord[] = [];
      snap.forEach((d) => {
        const normalized = normalizeSessionDoc(d.id, d.data() as Record<string, unknown>);
        if (normalized) list.push(normalized);
      });
      list.sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
      onUpdate(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `${MH_EV_CHARGING_SESSIONS_COLLECTION}:charging`);
      } catch {
        // Fallback to cached active sessions
      }
      const cachedActive = (memorySessionsCache ?? loadCachedEvChargingSessions()).filter(
        (r) => r.status === "charging"
      );
      onUpdate(cachedActive);
    }
  );
}

/**
 * Quota-efficient real-time listener for all EV charger bays (defaults CS-01..CS-05 plus any added bays).
 */
export function subscribeToEvChargerBays(
  onUpdate: (bays: EvChargerBayConfig[]) => void
): () => void {
  // Emit cached bays immediately for zero-latency UI
  onUpdate(loadCachedEvChargerBays());

  const colRef = collection(dbForklift, MH_EV_CHARGERS_COLLECTION);
  const q = query(colRef, limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const rawList: Partial<EvChargerBayConfig>[] = [];
      snap.forEach((d) => {
        rawList.push({ id: d.id, ...(d.data() as Partial<EvChargerBayConfig>) });
      });
      const merged = mergeBayConfigs(rawList);
      saveCachedEvChargerBays(merged);
      onUpdate(merged);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, MH_EV_CHARGERS_COLLECTION);
      } catch {
        // Fallback to local cache
      }
      onUpdate(loadCachedEvChargerBays());
    }
  );
}

export interface StartEvChargingInput {
  chargerId: EvChargerBayCode;
  chargerPowerKw?: number;
  vehicleId: string;
  driverName: string;
  driverEmployeeId?: string;
  shift?: string;
  startOdometerKm: number;
  startHourMeter: number;
  previousOdometerKm?: number | null;
  previousHourMeter?: number | null;
  startBatteryPct: number;
  meterOverrideUsed?: boolean;
  meterOverrideReason?: string;
  meterOverrideBy?: string;
  notes?: string;
  actorName?: string;
}

export async function startEvChargingSession(
  input: StartEvChargingInput
): Promise<EvChargingSessionRecord> {
  const normalizedChargerId = normalizeChargerBayCode(input.chargerId);
  if (!isValidChargerBayCode(normalizedChargerId)) {
    throw new Error("Invalid charger bay code");
  }
  const now = new Date();
  const startTimeMs = now.getTime();
  const startTimeIso = now.toISOString();
  const workDate = getLocalDateYmd(now);
  const monthKey = getLocalMonthKey(now);
  const year = now.getFullYear();

  const tariff = resolveElectricityTariff(now);
  const startBatteryPct = sanitizeNum(input.startBatteryPct, 0, 99, 2);
  const estimatedTotalMinutes = Number(((100 - startBatteryPct) * EV_MINUTES_PER_PERCENT).toFixed(2));
  const estimatedFullTimeMs = startTimeMs + Math.round(estimatedTotalMinutes * 60000);
  const estimatedFullTimeIso = new Date(estimatedFullTimeMs).toISOString();

  const randSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const dateCompact = workDate.replace(/-/g, "");
  const id = `evc_${dateCompact}_${startTimeMs}_${randSuffix}`;
  const sessionCode = `EVC-${dateCompact}-${String(now.getHours()).padStart(2, "0")}${String(
    now.getMinutes()
  ).padStart(2, "0")}-${randSuffix.slice(0, 2)}`;

  const powerKw = sanitizeNum(input.chargerPowerKw ?? EV_CHARGER_POWER_KW, 1, 500, 2);

  const record: EvChargingSessionRecord = {
    id,
    sessionCode,
    chargerId: normalizedChargerId,
    vehicleId: sanitizeStr(input.vehicleId, 64).toUpperCase(),
    driverName: sanitizeStr(input.driverName, 128),
    driverEmployeeId: input.driverEmployeeId ? sanitizeStr(input.driverEmployeeId, 64) : undefined,
    shift: input.shift ? sanitizeStr(input.shift, 64) : undefined,
    workDate,
    monthKey,
    year,
    startOdometerKm: sanitizeNum(input.startOdometerKm, 0, 10000000, 2),
    startHourMeter: sanitizeNum(input.startHourMeter, 0, 1000000, 2),
    previousOdometerKm:
      typeof input.previousOdometerKm === "number" && Number.isFinite(input.previousOdometerKm)
        ? sanitizeNum(input.previousOdometerKm, 0, 10000000, 2)
        : null,
    previousHourMeter:
      typeof input.previousHourMeter === "number" && Number.isFinite(input.previousHourMeter)
        ? sanitizeNum(input.previousHourMeter, 0, 1000000, 2)
        : null,
    startBatteryPct,
    meterOverrideUsed: Boolean(input.meterOverrideUsed),
    meterOverrideReason: input.meterOverrideReason
      ? sanitizeStr(input.meterOverrideReason, 300)
      : undefined,
    meterOverrideBy: input.meterOverrideBy ? sanitizeStr(input.meterOverrideBy, 128) : undefined,
    tariffPeriod: tariff.period,
    tariffRatePerKwh: tariff.ratePerKwh,
    chargerPowerKw: powerKw,
    status: "charging",
    startTimeIso,
    startTimeMs,
    estimatedTotalMinutes,
    estimatedFullTimeIso,
    estimatedFullTimeMs,
    notes: input.notes ? sanitizeStr(input.notes, 500) : undefined,
    createdAt: startTimeIso,
    updatedAt: startTimeIso,
    updatedBy: sanitizeStr(input.actorName || input.driverName, 128),
  };

  const ref = doc(dbForklift, MH_EV_CHARGING_SESSIONS_COLLECTION, id);
  try {
    await setDoc(ref, stripUndefined(record as unknown as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${MH_EV_CHARGING_SESSIONS_COLLECTION}/${id}`);
  }

  upsertSessionIntoMemory(record);
  dispatchEvChargingUpdated();
  return record;
}

export async function stopEvChargingSession(
  session: EvChargingSessionRecord,
  params: {
    stoppedBy: string;
    stopMethod: EvStopMethod;
    notes?: string;
    endTimeMs?: number;
  }
): Promise<EvChargingSessionRecord> {
  const actionTimeMs = params.endTimeMs ?? Date.now();
  const actionTimeIso = new Date(actionTimeMs).toISOString();
  // Stop calculating immediately at the exact 100% full timestamp; operator still clicks Stop manually to save
  const effectiveEndTimeMs =
    session.estimatedFullTimeMs > 0
      ? Math.min(actionTimeMs, session.estimatedFullTimeMs)
      : actionTimeMs;
  const effectiveEndTimeIso = new Date(effectiveEndTimeMs).toISOString();

  const post = computePostChargingMetrics({
    startTimeMs: session.startTimeMs,
    endTimeMs: effectiveEndTimeMs,
    startBatteryPct: session.startBatteryPct,
    tariffRatePerKwh: session.tariffRatePerKwh,
    chargerPowerKw: session.chargerPowerKw,
  });

  const mergedNotes = params.notes
    ? [session.notes, sanitizeStr(params.notes, 300)].filter(Boolean).join(" | ").slice(0, 500)
    : session.notes;

  const updated: EvChargingSessionRecord = {
    ...session,
    status: "completed",
    endTimeIso: effectiveEndTimeIso,
    endTimeMs: effectiveEndTimeMs,
    endBatteryPct: post.endBatteryPct,
    totalChargingMinutes: post.totalChargingMinutes,
    actualElapsedMinutes: post.actualElapsedMinutes,
    overtimeMinutes: post.overtimeMinutes,
    energyKwh: post.energyKwh,
    netCostThb: post.netCostThb,
    stoppedBy: sanitizeStr(params.stoppedBy, 128),
    stopMethod: params.stopMethod,
    notes: mergedNotes,
    updatedAt: actionTimeIso,
    updatedBy: sanitizeStr(params.stoppedBy, 128),
  };

  const ref = doc(dbForklift, MH_EV_CHARGING_SESSIONS_COLLECTION, session.id);
  try {
    await setDoc(ref, stripUndefined(updated as unknown as Record<string, unknown>), { merge: true });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `${MH_EV_CHARGING_SESSIONS_COLLECTION}/${session.id}`
    );
  }

  upsertSessionIntoMemory(updated);
  dispatchEvChargingUpdated();
  return updated;
}

export async function updateEvChargingSessionBySupervisor(
  session: EvChargingSessionRecord,
  patch: {
    startOdometerKm?: number;
    startHourMeter?: number;
    startBatteryPct?: number;
    endBatteryPct?: number;
    status?: EvChargingSessionStatus;
    notes?: string;
    supervisorName: string;
    overrideReason?: string;
  }
): Promise<EvChargingSessionRecord> {
  const nowIso = getNowIso();
  const nextStartKm =
    patch.startOdometerKm !== undefined
      ? sanitizeNum(patch.startOdometerKm, 0, 10000000, 2)
      : session.startOdometerKm;
  const nextStartHours =
    patch.startHourMeter !== undefined
      ? sanitizeNum(patch.startHourMeter, 0, 1000000, 2)
      : session.startHourMeter;
  const nextStartPct =
    patch.startBatteryPct !== undefined
      ? sanitizeNum(patch.startBatteryPct, 0, 99, 2)
      : session.startBatteryPct;
  const nextStatus = patch.status ?? session.status;

  let nextEndPct = session.endBatteryPct;
  let nextTotalMinutes = session.totalChargingMinutes;
  let nextEnergyKwh = session.energyKwh;
  let nextNetCostThb = session.netCostThb;

  if (nextStatus === "completed") {
    const endMs = session.endTimeMs ?? Date.now();
    const post = computePostChargingMetrics({
      startTimeMs: session.startTimeMs,
      endTimeMs: endMs,
      startBatteryPct: nextStartPct,
      tariffRatePerKwh: session.tariffRatePerKwh,
      overrideEndBatteryPct:
        patch.endBatteryPct !== undefined ? patch.endBatteryPct : session.endBatteryPct,
      chargerPowerKw: session.chargerPowerKw,
    });
    nextEndPct = post.endBatteryPct;
    nextTotalMinutes = post.totalChargingMinutes;
    nextEnergyKwh = post.energyKwh;
    nextNetCostThb = post.netCostThb;
  }

  const updated: EvChargingSessionRecord = {
    ...session,
    startOdometerKm: nextStartKm,
    startHourMeter: nextStartHours,
    startBatteryPct: nextStartPct,
    endBatteryPct: nextEndPct,
    totalChargingMinutes: nextTotalMinutes,
    energyKwh: nextEnergyKwh,
    netCostThb: nextNetCostThb,
    status: nextStatus,
    meterOverrideUsed: session.meterOverrideUsed || Boolean(patch.overrideReason),
    meterOverrideReason: patch.overrideReason
      ? sanitizeStr(patch.overrideReason, 300)
      : session.meterOverrideReason,
    meterOverrideBy: patch.overrideReason
      ? sanitizeStr(patch.supervisorName, 128)
      : session.meterOverrideBy,
    notes: patch.notes !== undefined ? sanitizeStr(patch.notes, 500) : session.notes,
    updatedAt: nowIso,
    updatedBy: sanitizeStr(patch.supervisorName, 128),
  };

  const ref = doc(dbForklift, MH_EV_CHARGING_SESSIONS_COLLECTION, session.id);
  try {
    await setDoc(ref, stripUndefined(updated as unknown as Record<string, unknown>), { merge: true });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `${MH_EV_CHARGING_SESSIONS_COLLECTION}/${session.id}`
    );
  }

  upsertSessionIntoMemory(updated);
  dispatchEvChargingUpdated();
  return updated;
}

export async function deleteEvChargingSessionBySupervisor(sessionId: string): Promise<void> {
  const ref = doc(dbForklift, MH_EV_CHARGING_SESSIONS_COLLECTION, sessionId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `${MH_EV_CHARGING_SESSIONS_COLLECTION}/${sessionId}`
    );
  }
  removeSessionFromMemory(sessionId);
  dispatchEvChargingUpdated();
}

export async function createEvChargerBay(params: {
  bayCode: string;
  label?: string;
  powerKw?: number;
  updatedBy: string;
}): Promise<EvChargerBayConfig> {
  const code = normalizeChargerBayCode(params.bayCode);
  if (!isValidChargerBayCode(code)) {
    throw new Error("Invalid charger bay code format (use A-Z, 0-9, -, 2–16 chars)");
  }
  const nowIso = getNowIso();
  const firestorePayload = {
    id: code,
    bayCode: code,
    label: sanitizeStr(params.label, 80) || `ตู้ชาร์จ ${code}`,
    powerKw: sanitizeNum(params.powerKw ?? EV_CHARGER_POWER_KW, 1, 500, 2),
    bayStatus: "available" as EvChargerBayStatus,
    maintenanceNote: "",
    updatedAt: nowIso,
    updatedBy: sanitizeStr(params.updatedBy, 128),
  };

  const ref = doc(dbForklift, MH_EV_CHARGERS_COLLECTION, code);
  try {
    await setDoc(ref, firestorePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${MH_EV_CHARGERS_COLLECTION}/${code}`);
  }

  const saved: EvChargerBayConfig = {
    ...firestorePayload,
    isDefault: DEFAULT_BAY_CODE_SET.has(code),
  };
  const cached = loadCachedEvChargerBays();
  const next = mergeBayConfigs([...cached.filter((b) => b.bayCode !== code), saved]);
  saveCachedEvChargerBays(next);
  return saved;
}

export async function saveEvChargerBayStatus(params: {
  bayCode: EvChargerBayCode;
  bayStatus: EvChargerBayStatus;
  label?: string;
  powerKw?: number;
  maintenanceNote?: string;
  updatedBy: string;
}): Promise<EvChargerBayConfig> {
  const code = normalizeChargerBayCode(params.bayCode);
  if (!isValidChargerBayCode(code)) {
    throw new Error("Invalid charger bay code");
  }
  const cached = loadCachedEvChargerBays();
  const existing = cached.find((b) => b.bayCode === code);
  const nowIso = getNowIso();
  const firestorePayload = {
    id: code,
    bayCode: code,
    label: sanitizeStr(params.label, 80) || existing?.label || `ตู้ชาร์จ ${code}`,
    powerKw: sanitizeNum(params.powerKw ?? existing?.powerKw ?? EV_CHARGER_POWER_KW, 1, 500, 2),
    bayStatus: params.bayStatus,
    maintenanceNote:
      params.bayStatus === "maintenance" ? sanitizeStr(params.maintenanceNote, 300) : "",
    updatedAt: nowIso,
    updatedBy: sanitizeStr(params.updatedBy, 128),
  };

  const ref = doc(dbForklift, MH_EV_CHARGERS_COLLECTION, code);
  try {
    await setDoc(ref, firestorePayload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${MH_EV_CHARGERS_COLLECTION}/${code}`);
  }

  const saved: EvChargerBayConfig = {
    ...firestorePayload,
    isDefault: DEFAULT_BAY_CODE_SET.has(code),
  };
  const next = mergeBayConfigs([...cached.filter((b) => b.bayCode !== code), saved]);
  saveCachedEvChargerBays(next);
  return saved;
}

export async function deleteEvChargerBay(bayCode: string): Promise<void> {
  const code = normalizeChargerBayCode(bayCode);
  if (!isValidChargerBayCode(code)) {
    throw new Error("Invalid charger bay code");
  }
  if (DEFAULT_BAY_CODE_SET.has(code)) {
    throw new Error("Default charger bays CS-01 through CS-05 cannot be deleted");
  }
  const ref = doc(dbForklift, MH_EV_CHARGERS_COLLECTION, code);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${MH_EV_CHARGERS_COLLECTION}/${code}`);
  }
  const cached = loadCachedEvChargerBays();
  const next = mergeBayConfigs(cached.filter((b) => b.bayCode !== code));
  saveCachedEvChargerBays(next);
}
