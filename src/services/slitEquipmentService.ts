/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Slit/Film Equipment Inspection Service backed by Cloudflare D1 + SSE live updates.
 * Zero Firebase Firestore imports or calls.
 */

import { subscribeD1AdminEvent } from "./d1AdminClient";
import {
  d1SlitDeleteEquipmentItem,
  d1SlitFetchEquipmentItems,
  d1SlitFetchEquipmentLogs,
  d1SlitRecordEquipmentInspection,
  d1SlitSyncEquipmentItems,
  d1SlitSyncEquipmentLogs,
} from "./d1SlitClient";
import { scheduleLocalStorageJsonWrite } from "../utils/asyncStorageCache";
import type {
  EquipmentItem,
  EquipmentStatus,
  InspectionLog,
} from "../components/EquipmentInspectionView";

export const SLIT_EQUIPMENT_ITEMS_COLLECTION = "slit_equipment_items";
export const SLIT_EQUIPMENT_LOGS_COLLECTION = "slit_equipment_logs";

export const STORAGE_KEY_EQUIPMENT_LIST = "wms_equipment_master_list";
export const STORAGE_KEY_INSPECTION_LOGS = "wms_equipment_inspection_logs";

const VALID_STATUSES: ReadonlySet<EquipmentStatus> = new Set([
  "ready",
  "repair_needed",
  "in_maintenance",
  "out_of_service",
]);

function sanitizeDocId(id: string): string {
  const cleaned = String(id || "")
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
  return cleaned || `ID-${Date.now()}`;
}

function stripUndefinedDeep<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (obj !== null && typeof obj === "object") {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (value !== undefined) {
        cleaned[key] = stripUndefinedDeep(value);
      }
    }
    return cleaned as T;
  }
  return obj;
}

function normalizeStatus(status: unknown): EquipmentStatus {
  if (typeof status === "string" && VALID_STATUSES.has(status as EquipmentStatus)) {
    return status as EquipmentStatus;
  }
  return "ready";
}

function normalizeShift(shift: unknown): "day" | "night" | undefined {
  if (shift === "day" || shift === "night") return shift;
  return undefined;
}

export function normalizeEquipmentItemPayload(
  item: EquipmentItem
): EquipmentItem & { updatedAt: string } {
  const nowIso = new Date().toISOString();
  const docId = sanitizeDocId(item.id || `EQ-${Date.now()}`);
  const parsedQty = Number(item.quantity);
  const safeQty =
    Number.isFinite(parsedQty) && parsedQty >= 1
      ? Math.min(99999, Math.floor(parsedQty))
      : 1;

  const base: EquipmentItem & { updatedAt: string } = {
    id: docId,
    name: String(item.name || "").trim().slice(0, 128) || "-",
    code: String(item.code || "").trim().toUpperCase().slice(0, 64) || "-",
    area: String(item.area || "").trim().slice(0, 128) || "-",
    quantity: safeQty,
    status: normalizeStatus(item.status),
    createdAt: String(item.createdAt || nowIso).slice(0, 64),
    updatedAt: nowIso,
  };

  if (item.lastInspector !== undefined && String(item.lastInspector).trim() !== "") {
    base.lastInspector = String(item.lastInspector).trim().slice(0, 128);
  }
  if (
    item.lastInspectionDate !== undefined &&
    String(item.lastInspectionDate).trim() !== ""
  ) {
    base.lastInspectionDate = String(item.lastInspectionDate).trim().slice(0, 64);
  }
  const safeShift = normalizeShift(item.lastShift);
  if (safeShift) {
    base.lastShift = safeShift;
  }
  if (item.notes !== undefined) {
    base.notes = String(item.notes).trim().slice(0, 500);
  }

  return stripUndefinedDeep(base);
}

export function normalizeInspectionLogPayload(
  log: InspectionLog
): InspectionLog & { updatedAt: string } {
  const nowIso = new Date().toISOString();
  const docId = sanitizeDocId(log.id || `LOG-${Date.now()}`);
  const safeShift = log.shift === "night" ? "night" : "day";

  const base: InspectionLog & { updatedAt: string } = {
    id: docId,
    equipmentId: sanitizeDocId(log.equipmentId),
    equipmentName: String(log.equipmentName || "").trim().slice(0, 128) || "-",
    equipmentCode: String(log.equipmentCode || "").trim().toUpperCase().slice(0, 64) || "-",
    area: String(log.area || "").trim().slice(0, 128) || "-",
    inspectionDate: String(log.inspectionDate || nowIso.slice(0, 10)).slice(0, 32),
    shift: safeShift,
    status: normalizeStatus(log.status),
    inspector: String(log.inspector || "").trim().slice(0, 128) || "-",
    timestamp: String(log.timestamp || nowIso).slice(0, 64),
    updatedAt: nowIso,
  };

  if (log.remarks !== undefined) {
    base.remarks = String(log.remarks).trim().slice(0, 500);
  }

  return stripUndefinedDeep(base);
}

export function loadCachedEquipmentList(): EquipmentItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_EQUIPMENT_LIST);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EquipmentItem[]) : [];
  } catch {
    return [];
  }
}

function saveCachedEquipmentList(items: EquipmentItem[]): void {
  scheduleLocalStorageJsonWrite(STORAGE_KEY_EQUIPMENT_LIST, () => items);
}

export function loadCachedInspectionLogs(): InspectionLog[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_INSPECTION_LOGS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InspectionLog[]) : [];
  } catch {
    return [];
  }
}

function saveCachedInspectionLogs(logs: InspectionLog[]): void {
  scheduleLocalStorageJsonWrite(STORAGE_KEY_INSPECTION_LOGS, () => logs.slice(0, 300));
}

function sortEquipmentDesc(items: EquipmentItem[]): EquipmentItem[] {
  return [...items].sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  );
}

function sortLogsDesc(logs: InspectionLog[]): InspectionLog[] {
  return [...logs].sort((a, b) =>
    String(b.timestamp || "").localeCompare(String(a.timestamp || ""))
  );
}

let hasMigratedLocalEquipment = false;
let hasMigratedLocalLogs = false;

/**
 * Subscribe in real-time (via Cloudflare D1 + SSE) to the shared Equipment Inspection master list.
 */
export function subscribeSlitEquipmentItems(
  onUpdate: (items: EquipmentItem[]) => void,
  onError?: (error: unknown) => void
): () => void {
  let disposed = false;

  const fetchItems = async () => {
    try {
      const rawItems = await d1SlitFetchEquipmentItems<EquipmentItem>();
      if (disposed) return;

      const normalized: EquipmentItem[] = rawItems.map((raw) => ({
        ...raw,
        id: raw.id,
        status: normalizeStatus(raw.status),
        quantity: Number.isFinite(Number(raw.quantity)) ? Number(raw.quantity) : 1,
      }));

      if (normalized.length === 0 && !hasMigratedLocalEquipment) {
        hasMigratedLocalEquipment = true;
        const localLegacy = loadCachedEquipmentList();
        if (localLegacy.length > 0) {
          const payloads = localLegacy.map(normalizeEquipmentItemPayload);
          void d1SlitSyncEquipmentItems(payloads).catch(() => {});
          onUpdate(sortEquipmentDesc(localLegacy));
          return;
        }
      }
      hasMigratedLocalEquipment = true;

      const sorted = sortEquipmentDesc(normalized);
      saveCachedEquipmentList(sorted);
      onUpdate(sorted);
    } catch (error) {
      if (disposed) return;
      onError?.(error);
    }
  };

  void fetchItems();

  const unsubSse = subscribeD1AdminEvent("d1_slit_equipment_updated", () => {
    if (!disposed) {
      void fetchItems();
    }
  });

  return () => {
    disposed = true;
    unsubSse();
  };
}

/**
 * Subscribe in real-time (via Cloudflare D1 + SSE) to Equipment Inspection history logs.
 */
export function subscribeSlitEquipmentLogs(
  onUpdate: (logs: InspectionLog[]) => void,
  onError?: (error: unknown) => void
): () => void {
  let disposed = false;

  const fetchLogs = async () => {
    try {
      const rawLogs = await d1SlitFetchEquipmentLogs<InspectionLog>();
      if (disposed) return;

      const normalized: InspectionLog[] = rawLogs.map((raw) => ({
        ...raw,
        id: raw.id,
        status: normalizeStatus(raw.status),
        shift: raw.shift === "night" ? "night" : "day",
      }));

      if (normalized.length === 0 && !hasMigratedLocalLogs) {
        hasMigratedLocalLogs = true;
        const localLegacy = loadCachedInspectionLogs();
        if (localLegacy.length > 0) {
          const payloads = localLegacy.map(normalizeInspectionLogPayload);
          void d1SlitSyncEquipmentLogs(payloads).catch(() => {});
          onUpdate(sortLogsDesc(localLegacy));
          return;
        }
      }
      hasMigratedLocalLogs = true;

      const sorted = sortLogsDesc(normalized);
      saveCachedInspectionLogs(sorted);
      onUpdate(sorted);
    } catch (error) {
      if (disposed) return;
      onError?.(error);
    }
  };

  void fetchLogs();

  const unsubSse = subscribeD1AdminEvent("d1_slit_equipment_updated", () => {
    if (!disposed) {
      void fetchLogs();
    }
  });

  return () => {
    disposed = true;
    unsubSse();
  };
}

/**
 * Create or update an equipment item in Cloudflare D1.
 */
export async function saveSlitEquipmentItem(item: EquipmentItem): Promise<EquipmentItem> {
  const payload = normalizeEquipmentItemPayload(item);
  await d1SlitSyncEquipmentItems([payload]);
  return payload;
}

/**
 * Delete an equipment item from Cloudflare D1.
 */
export async function deleteSlitEquipmentItem(id: string): Promise<void> {
  const docId = sanitizeDocId(id);
  await d1SlitDeleteEquipmentItem(docId);
}

/**
 * Save a daily/shift inspection log and update the parent equipment item in Cloudflare D1.
 */
export async function recordSlitEquipmentInspection(
  updatedEquipment: EquipmentItem,
  newLog: InspectionLog
): Promise<{ equipment: EquipmentItem; log: InspectionLog }> {
  const equipmentPayload = normalizeEquipmentItemPayload(updatedEquipment);
  const logPayload = normalizeInspectionLogPayload(newLog);
  await d1SlitRecordEquipmentInspection(equipmentPayload, logPayload);
  return { equipment: equipmentPayload, log: logPayload };
}
