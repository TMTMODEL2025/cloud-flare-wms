/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { dbForklift, handleFirestoreError, OperationType } from "./firebase";

export const MH_VEHICLE_PERF_TARGETS_COLLECTION = "mh_vehicle_perf_targets";
export const MH_VEHICLE_METER_OVERRIDES_COLLECTION = "mh_vehicle_meter_overrides";

const TARGETS_DOC_ID = "GLOBAL_TARGETS";
const LOCAL_TARGETS_CACHE_KEY = "wms_mh_vehicle_perf_targets_v1";
const LOCAL_OVERRIDES_CACHE_KEY = "wms_mh_vehicle_meter_overrides_v1";
const READ_TIMEOUT_MS = 12000;

export type VehiclePerfGroupKey = "tt_sc" | "ttev" | "fl" | "ttl";

export interface VehiclePerfTargetConfig {
  id: string;
  groupDefaults: Record<VehiclePerfGroupKey, number>;
  vehicleTargets: Record<string, number>;
  updatedAt: string;
  updatedBy?: string;
}

export interface VehicleMonthlyMeterOverride {
  startKm?: number | null;
  endKm?: number | null;
  startHours?: number | null;
  endHours?: number | null;
  notes?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface VehicleMonthlyMeterOverrideDoc {
  id: string;
  monthKey: string; // YYYY-MM
  year: number;
  month: number;
  vehicles: Record<string, VehicleMonthlyMeterOverride>;
  updatedAt: string;
  updatedBy?: string;
}

export const EMPTY_TARGET_CONFIG: VehiclePerfTargetConfig = {
  id: TARGETS_DOC_ID,
  groupDefaults: {
    tt_sc: 0,
    ttev: 0,
    fl: 0,
    ttl: 0,
  },
  vehicleTargets: {},
  updatedAt: "",
  updatedBy: "",
};

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timeout`));
    }, READ_TIMEOUT_MS);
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

function getNowStamp(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")} ${now.toTimeString().slice(0, 8)}`;
}

function sanitizePositiveNumber(val: unknown, maxVal: number): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.min(maxVal, Number(num.toFixed(2)));
}

function normalizeVehicleKey(vehicleId: string): string {
  return String(vehicleId || "").trim().toUpperCase();
}

function readLocalTargetsCache(): VehiclePerfTargetConfig | null {
  try {
    const raw = localStorage.getItem(LOCAL_TARGETS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VehiclePerfTargetConfig;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      id: TARGETS_DOC_ID,
      groupDefaults: {
        tt_sc: Number(parsed.groupDefaults?.tt_sc) || 0,
        ttev: Number(parsed.groupDefaults?.ttev) || 0,
        fl: Number(parsed.groupDefaults?.fl) || 0,
        ttl: Number(parsed.groupDefaults?.ttl) || 0,
      },
      vehicleTargets: parsed.vehicleTargets && typeof parsed.vehicleTargets === "object"
        ? parsed.vehicleTargets
        : {},
      updatedAt: String(parsed.updatedAt || ""),
      updatedBy: parsed.updatedBy ? String(parsed.updatedBy) : undefined,
    };
  } catch {
    return null;
  }
}

function writeLocalTargetsCache(config: VehiclePerfTargetConfig): void {
  try {
    localStorage.setItem(LOCAL_TARGETS_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalOverridesCache(): Record<string, VehicleMonthlyMeterOverrideDoc> {
  try {
    const raw = localStorage.getItem(LOCAL_OVERRIDES_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, VehicleMonthlyMeterOverrideDoc>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalOverridesCache(map: Record<string, VehicleMonthlyMeterOverrideDoc>): void {
  try {
    localStorage.setItem(LOCAL_OVERRIDES_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

let memoryTargetCache: VehiclePerfTargetConfig | null = null;
let memoryOverridesCache: Record<string, VehicleMonthlyMeterOverrideDoc> | null = null;

export async function fetchVehiclePerfTargetConfig(
  forceRefresh = false
): Promise<VehiclePerfTargetConfig> {
  if (!forceRefresh && memoryTargetCache) {
    return memoryTargetCache;
  }

  try {
    const ref = doc(dbForklift, MH_VEHICLE_PERF_TARGETS_COLLECTION, TARGETS_DOC_ID);
    const snap = await withTimeout(getDoc(ref), "getDoc(mh_vehicle_perf_targets)");
    if (snap.exists()) {
      const data = snap.data() as Partial<VehiclePerfTargetConfig>;
      const normalized: VehiclePerfTargetConfig = {
        id: TARGETS_DOC_ID,
        groupDefaults: {
          tt_sc: Math.max(0, Number(data.groupDefaults?.tt_sc) || 0),
          ttev: Math.max(0, Number(data.groupDefaults?.ttev) || 0),
          fl: Math.max(0, Number(data.groupDefaults?.fl) || 0),
          ttl: Math.max(0, Number(data.groupDefaults?.ttl) || 0),
        },
        vehicleTargets: {},
        updatedAt: String(data.updatedAt || ""),
        updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
      };
      if (data.vehicleTargets && typeof data.vehicleTargets === "object") {
        Object.entries(data.vehicleTargets).forEach(([k, v]) => {
          const cleanKey = normalizeVehicleKey(k);
          const cleanVal = sanitizePositiveNumber(v, 1000000);
          if (cleanKey && cleanVal !== null && cleanVal > 0) {
            normalized.vehicleTargets[cleanKey] = cleanVal;
          }
        });
      }
      memoryTargetCache = normalized;
      writeLocalTargetsCache(normalized);
      return normalized;
    }

    const emptyCopy: VehiclePerfTargetConfig = {
      ...EMPTY_TARGET_CONFIG,
      groupDefaults: { ...EMPTY_TARGET_CONFIG.groupDefaults },
      vehicleTargets: {},
    };
    memoryTargetCache = emptyCopy;
    return emptyCopy;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, `${MH_VEHICLE_PERF_TARGETS_COLLECTION}/${TARGETS_DOC_ID}`);
    } catch {
      // Fallback to local cache on transient error
    }
    const cached = memoryTargetCache || readLocalTargetsCache();
    if (cached) return cached;
    return {
      ...EMPTY_TARGET_CONFIG,
      groupDefaults: { ...EMPTY_TARGET_CONFIG.groupDefaults },
      vehicleTargets: {},
    };
  }
}

export async function saveVehiclePerfTargetConfig(params: {
  groupDefaults: Record<VehiclePerfGroupKey, number>;
  vehicleTargets: Record<string, number>;
  updatedBy: string;
}): Promise<VehiclePerfTargetConfig> {
  const cleanVehicleTargets: Record<string, number> = {};
  Object.entries(params.vehicleTargets || {}).forEach(([k, v]) => {
    const key = normalizeVehicleKey(k);
    const val = sanitizePositiveNumber(v, 1000000);
    if (key && val !== null && val > 0) {
      cleanVehicleTargets[key] = val;
    }
  });

  const payload: VehiclePerfTargetConfig = {
    id: TARGETS_DOC_ID,
    groupDefaults: {
      tt_sc: sanitizePositiveNumber(params.groupDefaults.tt_sc, 1000000) ?? 0,
      ttev: sanitizePositiveNumber(params.groupDefaults.ttev, 1000000) ?? 0,
      fl: sanitizePositiveNumber(params.groupDefaults.fl, 1000000) ?? 0,
      ttl: sanitizePositiveNumber(params.groupDefaults.ttl, 1000000) ?? 0,
    },
    vehicleTargets: cleanVehicleTargets,
    updatedAt: getNowStamp(),
    updatedBy: String(params.updatedBy || "WMS User").slice(0, 128),
  };

  memoryTargetCache = payload;
  writeLocalTargetsCache(payload);

  try {
    const ref = doc(dbForklift, MH_VEHICLE_PERF_TARGETS_COLLECTION, TARGETS_DOC_ID);
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `${MH_VEHICLE_PERF_TARGETS_COLLECTION}/${TARGETS_DOC_ID}`
    );
  }

  return payload;
}

export async function fetchVehicleMeterOverridesForYears(
  years: number[],
  forceRefresh = false
): Promise<Record<string, VehicleMonthlyMeterOverrideDoc>> {
  const uniqueYears = Array.from(
    new Set(years.filter((y) => Number.isInteger(y) && y >= 2020 && y <= 2100))
  );
  if (uniqueYears.length === 0) return {};

  const localAll = memoryOverridesCache || readLocalOverridesCache();
  if (!forceRefresh && memoryOverridesCache) {
    const filtered: Record<string, VehicleMonthlyMeterOverrideDoc> = {};
    Object.entries(memoryOverridesCache).forEach(([mk, docVal]) => {
      if (uniqueYears.includes(docVal.year)) {
        filtered[mk] = docVal;
      }
    });
    return filtered;
  }

  try {
    const colRef = collection(dbForklift, MH_VEHICLE_METER_OVERRIDES_COLLECTION);
    const q = query(colRef, where("year", "in", uniqueYears.slice(0, 10)));
    const snap = await withTimeout(getDocs(q), "getDocs(mh_vehicle_meter_overrides)");
    const merged: Record<string, VehicleMonthlyMeterOverrideDoc> = { ...localAll };
    const resultForRequestedYears: Record<string, VehicleMonthlyMeterOverrideDoc> = {};

    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<VehicleMonthlyMeterOverrideDoc>;
      const monthKey = String(data.monthKey || docSnap.id || "").trim();
      if (!/^\d{4}-\d{2}$/.test(monthKey)) return;
      const year = Number(data.year) || Number(monthKey.slice(0, 4));
      const month = Number(data.month) || Number(monthKey.slice(5, 7));
      const normalizedVehicles: Record<string, VehicleMonthlyMeterOverride> = {};
      if (data.vehicles && typeof data.vehicles === "object") {
        Object.entries(data.vehicles).forEach(([vKey, vEntry]) => {
          const cleanV = normalizeVehicleKey(vKey);
          if (!cleanV || !vEntry || typeof vEntry !== "object") return;
          normalizedVehicles[cleanV] = {
            startKm: sanitizePositiveNumber(vEntry.startKm, 10000000),
            endKm: sanitizePositiveNumber(vEntry.endKm, 10000000),
            startHours: sanitizePositiveNumber(vEntry.startHours, 1000000),
            endHours: sanitizePositiveNumber(vEntry.endHours, 1000000),
            notes: vEntry.notes ? String(vEntry.notes).slice(0, 300) : undefined,
            updatedAt: String(vEntry.updatedAt || data.updatedAt || ""),
            updatedBy: vEntry.updatedBy ? String(vEntry.updatedBy).slice(0, 128) : undefined,
          };
        });
      }
      const docObj: VehicleMonthlyMeterOverrideDoc = {
        id: monthKey,
        monthKey,
        year,
        month,
        vehicles: normalizedVehicles,
        updatedAt: String(data.updatedAt || ""),
        updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
      };
      merged[monthKey] = docObj;
      if (uniqueYears.includes(year)) {
        resultForRequestedYears[monthKey] = docObj;
      }
    });

    memoryOverridesCache = merged;
    writeLocalOverridesCache(merged);
    return resultForRequestedYears;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, MH_VEHICLE_METER_OVERRIDES_COLLECTION);
    } catch {
      // Fallback to local cache
    }
    const fallback: Record<string, VehicleMonthlyMeterOverrideDoc> = {};
    Object.entries(localAll).forEach(([mk, docVal]) => {
      if (uniqueYears.includes(docVal.year)) {
        fallback[mk] = docVal;
      }
    });
    return fallback;
  }
}

export async function saveVehicleMeterOverrideEntry(params: {
  monthKey: string; // YYYY-MM
  vehicleId: string;
  startKm: number | null;
  endKm: number | null;
  startHours: number | null;
  endHours: number | null;
  notes?: string;
  updatedBy: string;
  clearEntry?: boolean;
  existingDoc?: VehicleMonthlyMeterOverrideDoc;
}): Promise<VehicleMonthlyMeterOverrideDoc> {
  const monthKey = String(params.monthKey || "").trim();
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    throw new Error("Invalid monthKey format (expected YYYY-MM)");
  }
  const vehicleKey = normalizeVehicleKey(params.vehicleId);
  if (!vehicleKey) {
    throw new Error("Vehicle ID is required");
  }

  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));
  const stamp = getNowStamp();
  const safeUpdatedBy = String(params.updatedBy || "WMS User").slice(0, 128);

  const currentMap = memoryOverridesCache || readLocalOverridesCache();
  const baseDoc = params.existingDoc || currentMap[monthKey];
  const nextVehicles: Record<string, VehicleMonthlyMeterOverride> = {
    ...(baseDoc?.vehicles || {}),
  };

  const cleanStartKm = sanitizePositiveNumber(params.startKm, 10000000);
  const cleanEndKm = sanitizePositiveNumber(params.endKm, 10000000);
  const cleanStartHours = sanitizePositiveNumber(params.startHours, 1000000);
  const cleanEndHours = sanitizePositiveNumber(params.endHours, 1000000);
  const cleanNotes = String(params.notes || "").trim().slice(0, 300);

  const isAllEmpty =
    params.clearEntry ||
    (cleanStartKm === null &&
      cleanEndKm === null &&
      cleanStartHours === null &&
      cleanEndHours === null &&
      !cleanNotes);

  if (isAllEmpty) {
    delete nextVehicles[vehicleKey];
  } else {
    const entry: VehicleMonthlyMeterOverride = {
      startKm: cleanStartKm,
      endKm: cleanEndKm,
      startHours: cleanStartHours,
      endHours: cleanEndHours,
      updatedAt: stamp,
      updatedBy: safeUpdatedBy,
    };
    if (cleanNotes) entry.notes = cleanNotes;
    nextVehicles[vehicleKey] = entry;
  }

  const docPayload: VehicleMonthlyMeterOverrideDoc = {
    id: monthKey,
    monthKey,
    year,
    month,
    vehicles: nextVehicles,
    updatedAt: stamp,
    updatedBy: safeUpdatedBy,
  };

  const updatedCache = { ...currentMap, [monthKey]: docPayload };
  memoryOverridesCache = updatedCache;
  writeLocalOverridesCache(updatedCache);

  try {
    const ref = doc(dbForklift, MH_VEHICLE_METER_OVERRIDES_COLLECTION, monthKey);
    await setDoc(ref, docPayload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `${MH_VEHICLE_METER_OVERRIDES_COLLECTION}/${monthKey}`
    );
  }

  return docPayload;
}
