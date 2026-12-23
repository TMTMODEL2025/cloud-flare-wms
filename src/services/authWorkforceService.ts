/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  deleteField,
  onSnapshot,
  getDocs,
  writeBatch,
  query,
  orderBy,
  limit,
} from "firebase/firestore";
import {
  dbAdmin as db,
  getFirestoreRestBase,
  handleFirestoreError,
  OperationType,
} from "./firebase";
import {
  d1FetchJson,
  getD1AdminStatus,
  subscribeD1AdminEvent,
} from "./d1AdminClient";
import { scheduleLocalStorageJsonWrite } from "../utils/asyncStorageCache";
import {
  Employee,
  EMPLOYEE_GRADES,
  EmployeeGrade,
  Vehicle,
  VehicleAssignment,
  WmsActivityLogRecord,
  WmsSectionId,
  WmsSessionUser,
} from "../types/officer";
import {
  loadStoredEmployees,
  saveStoredEmployees,
  loadStoredVehicles,
  saveStoredVehicles,
  loadStoredAssignments,
  saveStoredAssignments,
  normalizeDepartmentName,
} from "../data/officerData";
import { compareEmployeesByPosition } from "../utils/positionOrder";
import {
  getSectionIdForMenu,
  getSectionMeta,
  resolveEmployeeAllowedSections,
} from "../utils/sectionPermissions";
import {
  normalizeRbacPermissionMap,
  resolveEmployeeRbacPermissions,
} from "../utils/rbacRegistry";
import { resolveVehicleType } from "../utils/vehicleHelpers";

export const WMS_EMPLOYEES_COLLECTION = "wms_employees";
export const WMS_VEHICLES_COLLECTION = "wms_vehicles";
export const WMS_VEHICLE_ASSIGNMENTS_COLLECTION = "wms_vehicle_assignments";
export const WMS_ACTIVITY_LOGS_COLLECTION = "wms_activity_logs";

const STORAGE_KEY_CURRENT_SESSION = "tmt_wms_current_session_v1";
const STORAGE_KEY_ACTIVITY_LOGS = "tmt_wms_activity_logs_v1";
const MAX_CACHED_LOGS = 250;

function sanitizeDocId(id: string): string {
  const cleaned = String(id || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 128);
  return cleaned || `ID_${Date.now()}`;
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

export function formatLocalTimestamp(): {
  timestamp: string;
  dateYmd: string;
  timeHm: string;
} {
  const now = new Date();
  const dateYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
  const timeHms = now.toTimeString().slice(0, 8);
  return {
    timestamp: `${dateYmd} ${timeHms}`,
    dateYmd,
    timeHm: timeHms.slice(0, 5),
  };
}

// ============================================================================
// Active Session Accessor (Readable across components and data services)
// ============================================================================
let cachedSessionUser: WmsSessionUser | null = (() => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_CURRENT_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WmsSessionUser;
    if (parsed && typeof parsed.employeeId === "string" && parsed.employeeId.trim()) {
      return {
        ...parsed,
        department: normalizeDepartmentName(parsed.department) || parsed.department,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
})();

export function getActiveWmsSessionUser(): WmsSessionUser | null {
  return cachedSessionUser;
}

export function setActiveWmsSessionUser(user: WmsSessionUser | null): void {
  const normalizedUser = user
    ? {
        ...user,
        department: normalizeDepartmentName(user.department) || user.department,
      }
    : null;
  cachedSessionUser = normalizedUser;
  if (typeof window === "undefined") return;
  try {
    if (normalizedUser) {
      const serialized = JSON.stringify(normalizedUser);
      try {
        window.localStorage.setItem(STORAGE_KEY_CURRENT_SESSION, serialized);
      } catch {
        // Recover from QuotaExceededError (e.g. legacy bloated employee/log cache) and retry
        try {
          window.localStorage.removeItem("tmt_wms_employees_v2");
          window.localStorage.removeItem(STORAGE_KEY_ACTIVITY_LOGS);
          window.localStorage.setItem(STORAGE_KEY_CURRENT_SESSION, serialized);
        } catch {
          // ignore secondary storage errors; in-memory session remains active
        }
      }
    } else {
      window.localStorage.removeItem(STORAGE_KEY_CURRENT_SESSION);
    }
  } catch {
    // ignore storage errors
  }
}

export function getActiveRecorderDisplay(fallback = "WMS System"): {
  employeeId: string;
  employeeName: string;
  department: string;
  label: string;
} {
  if (cachedSessionUser) {
    return {
      employeeId: cachedSessionUser.employeeId,
      employeeName: cachedSessionUser.employeeName,
      department: cachedSessionUser.department,
      label: `${cachedSessionUser.employeeName} (${cachedSessionUser.employeeId})`,
    };
  }
  return {
    employeeId: "SYSTEM",
    employeeName: fallback,
    department: "-",
    label: fallback,
  };
}

// ============================================================================
// Centralized Employee Directory Cloud Sync (wms_employees)
// ============================================================================
let hasSyncedLocalEmployeesToCloud = false;
const migratedLegacyDepartmentCollections = new Set<string>();

/**
 * One-time idempotent migration that rewrites legacy department names
 * (Admin & Incoming -> A&I, Material Handling - Fleet -> MH, Warehouse 1 - Coil Yard -> Coil,
 * Warehouse 1 - RM Staging -> SSRM, Warehouse 1 - Slitting Bay -> Film) in Firestore.
 * Performs zero writes if all documents already use current names.
 */
async function migrateLegacyDepartmentsInCollectionOnce(
  collectionName: string,
  legacyDocs: Array<{ docId: string; department: string }>
): Promise<void> {
  if (legacyDocs.length === 0 || migratedLegacyDepartmentCollections.has(collectionName)) {
    return;
  }
  migratedLegacyDepartmentCollections.add(collectionName);

  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < legacyDocs.length; i += CHUNK_SIZE) {
      const chunk = legacyDocs.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach(({ docId, department }) => {
        batch.set(doc(db, collectionName, docId), { department }, { merge: true });
      });
      await withTimeout(
        batch.commit(),
        8000,
        `migrateLegacyDepartments(${collectionName})`
      );
    }
  } catch (err) {
    console.warn(`Legacy department migration skipped for ${collectionName}:`, err);
  }
}

export async function saveWmsEmployeeToCloud(employee: Employee): Promise<void> {
  const docId = sanitizeDocId(employee.employeeId || employee.id);
  const normalizedDepartment = normalizeDepartmentName(employee.department) || employee.department || "-";
  const normalizedEmp: Employee = {
    ...employee,
    department: normalizedDepartment,
  };
  const resolvedRbac = resolveEmployeeRbacPermissions(normalizedEmp);
  const normalizedCustomPermissions =
    normalizedEmp.rbacMode === "custom" && normalizedEmp.menuPermissions
      ? normalizeRbacPermissionMap(normalizedEmp.menuPermissions)
      : undefined;
  const payload: Record<string, unknown> = stripUndefinedDeep({
    ...normalizedEmp,
    id: docId,
    employeeId: normalizedEmp.employeeId.trim().toUpperCase(),
    allowedSections: resolvedRbac.allowedSections,
    rbacMode: normalizedEmp.rbacMode === "custom" ? "custom" : "default",
    ...(normalizedCustomPermissions ? { menuPermissions: normalizedCustomPermissions } : {}),
    updatedAt: normalizedEmp.updatedAt || formatLocalTimestamp().timestamp,
  });
  if (!normalizedEmp.employeeGrade) delete payload.employeeGrade;
  if (!normalizedCustomPermissions) delete payload.menuPermissions;

  await d1FetchJson(`/api/d1/admin/employees/${encodeURIComponent(docId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function syncEmployeeRosterDiffToCloud(
  prevList: Employee[],
  nextList: Employee[]
): Promise<void> {
  const normalizedNextList = nextList.map((emp) => ({
    ...emp,
    department: normalizeDepartmentName(emp.department) || emp.department || "-",
  }));
  saveStoredEmployees(normalizedNextList);

  const prevMap = new Map<string, Employee>();
  prevList.forEach((e) => prevMap.set(sanitizeDocId(e.employeeId || e.id), e));

  const nextIds = new Set<string>();
  const upserts: Record<string, unknown>[] = [];

  normalizedNextList.forEach((emp) => {
    const key = sanitizeDocId(emp.employeeId || emp.id);
    nextIds.add(key);
    const prev = prevMap.get(key);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(emp)) {
      const resolvedRbac = resolveEmployeeRbacPermissions(emp);
      const normalizedCustomPermissions =
        emp.rbacMode === "custom" && emp.menuPermissions
          ? normalizeRbacPermissionMap(emp.menuPermissions)
          : undefined;
      const payload: Record<string, unknown> = stripUndefinedDeep({
        ...emp,
        id: key,
        employeeId: emp.employeeId.trim().toUpperCase(),
        allowedSections: resolvedRbac.allowedSections,
        rbacMode: emp.rbacMode === "custom" ? "custom" : "default",
        ...(normalizedCustomPermissions ? { menuPermissions: normalizedCustomPermissions } : {}),
      });
      if (!emp.employeeGrade) delete payload.employeeGrade;
      if (!normalizedCustomPermissions) delete payload.menuPermissions;
      upserts.push(payload);
    }
  });

  const deletedIds: string[] = [];
  prevMap.forEach((_, key) => {
    if (!nextIds.has(key)) deletedIds.push(key);
  });

  if (upserts.length === 0 && deletedIds.length === 0) return;

  await d1FetchJson(
    "/api/d1/admin/employees/sync",
    {
      method: "POST",
      body: JSON.stringify({ upserts, deleteIds: deletedIds }),
    },
    30_000
  );
}

export interface WmsEmployeeSyncStatus {
  isLoading: boolean;
  hasSyncedFromServer: boolean;
  error: string | null;
}

const FIRESTORE_REST_BASE = getFirestoreRestBase("admin");

function decodeFirestoreRestValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] })?.values || [];
    return arr.map((item) => decodeFirestoreRestValue(item));
  }
  if ("mapValue" in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

function normalizeEmployeeRecord(raw: Partial<Employee>, fallbackDocId: string): Employee {
  const normalizedId = String(raw.employeeId || fallbackDocId || "")
    .trim()
    .toUpperCase();
  const rawGrade = typeof raw.employeeGrade === "string" ? raw.employeeGrade.trim().toUpperCase() : "";
  const validGrade = (EMPLOYEE_GRADES as readonly string[]).includes(rawGrade)
    ? (rawGrade as EmployeeGrade)
    : undefined;
  const rbacMode =
    raw.rbacMode === "custom"
      ? ("custom" as const)
      : raw.rbacMode === "default"
      ? ("default" as const)
      : undefined;
  const menuPermissions =
    rbacMode === "custom" && raw.menuPermissions && typeof raw.menuPermissions === "object"
      ? normalizeRbacPermissionMap(raw.menuPermissions)
      : undefined;
  const base: Employee = {
    ...raw,
    id: String(raw.id || fallbackDocId || normalizedId),
    employeeId: normalizedId,
    employeeName: String(raw.employeeName || "").trim(),
    department: normalizeDepartmentName(raw.department) || "-",
    jobPosition: String(raw.jobPosition || "-"),
    role: (raw.role || "Operator") as Employee["role"],
    employeeGrade: validGrade,
    phoneNumber: String(raw.phoneNumber || ""),
    employmentStatus: (raw.employmentStatus === "Inactive" ? "Inactive" : "Active") as Employee["employmentStatus"],
    rbacMode,
    menuPermissions,
    rbacUpdatedAt: typeof raw.rbacUpdatedAt === "string" ? raw.rbacUpdatedAt : undefined,
    rbacUpdatedBy: typeof raw.rbacUpdatedBy === "string" ? raw.rbacUpdatedBy : undefined,
    createdAt: String(raw.createdAt || ""),
    updatedAt: String(raw.updatedAt || ""),
  };
  const resolvedRbac = resolveEmployeeRbacPermissions(base);
  return {
    ...base,
    allowedSections: resolvedRbac.allowedSections.length > 0
      ? resolvedRbac.allowedSections
      : resolveEmployeeAllowedSections(base),
  };
}

function parseFirestoreRestEmployeeDoc(docObj: {
  name?: string;
  fields?: Record<string, Record<string, unknown>>;
}): Employee | null {
  if (!docObj?.fields) return null;
  const docId = String(docObj.name || "").split("/").pop() || "";
  const raw: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(docObj.fields)) {
    raw[key] = decodeFirestoreRestValue(val);
  }
  if (!raw.employeeId && !docId) return null;
  return normalizeEmployeeRecord(raw as Partial<Employee>, docId);
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchWmsEmployeeByIdViaRest(docId: string): Promise<Employee | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `${FIRESTORE_REST_BASE}/${WMS_EMPLOYEES_COLLECTION}/${encodeURIComponent(docId)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (res.status === 404) return null;
    if (!res.ok) return null;
    const json = (await res.json()) as {
      name?: string;
      fields?: Record<string, Record<string, unknown>>;
    };
    return parseFirestoreRestEmployeeDoc(json);
  } catch {
    return null;
  }
}

async function fetchAllWmsEmployeesViaRest(): Promise<Employee[] | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(`${FIRESTORE_REST_BASE}:runQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: WMS_EMPLOYEES_COLLECTION }],
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, Record<string, unknown>> };
    }>;
    if (!Array.isArray(rows)) return null;
    const list: Employee[] = [];
    for (const row of rows) {
      if (row.document) {
        const emp = parseFirestoreRestEmployeeDoc(row.document);
        if (emp) list.push(emp);
      }
    }
    list.sort(compareEmployeesByPosition);
    return list;
  } catch {
    return null;
  }
}

/**
 * Fast direct single-document lookup by Employee ID (~100ms, 1 read).
 * Works even before the full 110+ employee collection finishes syncing or if WebChannel stalls.
 */
export async function fetchWmsEmployeeByIdFromCloud(
  employeeIdInput: string
): Promise<Employee | null> {
  const normalized = String(employeeIdInput || "").trim().toUpperCase();
  if (!normalized) return null;
  const docId = sanitizeDocId(normalized);

  // 1. Primary: Cloudflare D1 indexed single-row lookup (0 Firestore reads!)
  try {
    const res = await d1FetchJson<{ employee: Partial<Employee> | null }>(
      `/api/d1/admin/employees/${encodeURIComponent(docId)}`,
      { method: "GET" },
      6000
    );
    if (res?.employee) {
      return normalizeEmployeeRecord(res.employee, docId);
    }
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 404) {
      // Not in D1 yet — check read-only Firestore fallback below without modifying Firestore
    }
  }

  // 2. Read-only fallback from original Firestore (never writes/modifies Firestore)
  try {
    const snap = await withTimeout(
      getDoc(doc(db, WMS_EMPLOYEES_COLLECTION, docId)),
      3500,
      "getDoc(wms_employees)"
    );
    if (snap.exists()) {
      return normalizeEmployeeRecord(snap.data() as Partial<Employee>, snap.id);
    }
  } catch {
    // Fall through to plain HTTPS REST read-only lookup
  }

  return await fetchWmsEmployeeByIdViaRest(docId);
}

const employeeSubscribers = new Set<(employees: Employee[]) => void>();
const employeeStatusSubscribers = new Set<(status: WmsEmployeeSyncStatus) => void>();
let sharedEmployeesUnsub: (() => void) | null = null;
let sharedEmployeesFallbackTimer: ReturnType<typeof setTimeout> | null = null;
let sharedEmployeesReceivedServer = false;
let latestSharedEmployees: Employee[] | null = null;
let latestSharedEmployeeStatus: WmsEmployeeSyncStatus = {
  isLoading: true,
  hasSyncedFromServer: false,
  error: null,
};

function broadcastEmployees(list: Employee[]): void {
  latestSharedEmployees = list;
  employeeSubscribers.forEach((cb) => {
    try {
      cb(list);
    } catch {
      // ignore subscriber errors
    }
  });
}

function broadcastEmployeeStatus(status: WmsEmployeeSyncStatus): void {
  latestSharedEmployeeStatus = status;
  employeeStatusSubscribers.forEach((cb) => {
    try {
      cb(status);
    } catch {
      // ignore subscriber errors
    }
  });
}

const WMS_EMPLOYEES_SYNC_TS_KEY = "tmt_wms_employees_synced_at_v1";
const WMS_EMPLOYEES_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
let employeesInFlightFetch: Promise<Employee[]> | null = null;

function getStorageSyncTs(key: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(key);
    const ts = raw ? Number(raw) : 0;
    return Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

function setStorageSyncTs(key: string, ts = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, String(ts));
  } catch {
    // ignore storage errors
  }
}

function startSharedEmployeesSync(forceRefresh = false): void {
  const cached = loadStoredEmployees();
  const lastSyncedAt = getStorageSyncTs(WMS_EMPLOYEES_SYNC_TS_KEY);
  const isCacheFresh =
    !forceRefresh &&
    cached.length > 0 &&
    Date.now() - lastSyncedAt < WMS_EMPLOYEES_CACHE_TTL_MS;

  if (!sharedEmployeesUnsub) {
    // Live cross-browser refresh via SSE (0 Firestore reads!)
    sharedEmployeesUnsub = subscribeD1AdminEvent("d1_admin_employees_updated", () => {
      startSharedEmployeesSync(true);
    });
  }

  if (isCacheFresh) {
    const sorted = [...cached].sort(compareEmployeesByPosition);
    hasSyncedLocalEmployeesToCloud = true;
    sharedEmployeesReceivedServer = true;
    broadcastEmployees(sorted);
    broadcastEmployeeStatus({
      isLoading: false,
      hasSyncedFromServer: true,
      error: null,
    });
    return;
  }

  if (employeesInFlightFetch) return;

  broadcastEmployeeStatus({
    isLoading: cached.length === 0,
    hasSyncedFromServer: cached.length > 0,
    error: null,
  });

  employeesInFlightFetch = fetchWmsEmployeesOnce()
    .then(async (cloudList) => {
      // Never write to Firestore; only seed D1 if D1 is confirmed connected and empty
      if (cloudList.length === 0 && !hasSyncedLocalEmployeesToCloud) {
        hasSyncedLocalEmployeesToCloud = true;
        const d1Status = await getD1AdminStatus();
        if (d1Status.connected) {
          // One-way read-only seed from Firestore into D1 (or local cache if Firestore unreachable)
          let seedSource: Employee[] = [];
          try {
            const snap = await withTimeout(
              getDocs(collection(db, WMS_EMPLOYEES_COLLECTION)),
              5000,
              "readOnlySeed(wms_employees)"
            );
            seedSource = snap.docs.map((d) =>
              normalizeEmployeeRecord(d.data() as Partial<Employee>, d.id)
            );
          } catch {
            const restList = await fetchAllWmsEmployeesViaRest();
            seedSource = restList || loadStoredEmployees();
          }
          if (seedSource.length > 0) {
            seedSource.sort(compareEmployeesByPosition);
            await d1FetchJson(
              "/api/d1/admin/employees/sync",
              {
                method: "POST",
                body: JSON.stringify({ upserts: seedSource, deleteIds: [], seedOnly: true }),
              },
              30_000
            );
            saveStoredEmployees(seedSource);
            setStorageSyncTs(WMS_EMPLOYEES_SYNC_TS_KEY);
            broadcastEmployees(seedSource);
            broadcastEmployeeStatus({
              isLoading: false,
              hasSyncedFromServer: true,
              error: null,
            });
            return seedSource;
          }
        }
      }
      hasSyncedLocalEmployeesToCloud = true;
      sharedEmployeesReceivedServer = true;
      setStorageSyncTs(WMS_EMPLOYEES_SYNC_TS_KEY);
      broadcastEmployees(cloudList);
      broadcastEmployeeStatus({
        isLoading: false,
        hasSyncedFromServer: true,
        error: null,
      });
      return cloudList;
    })
    .catch((error) => {
      const fallback = loadStoredEmployees();
      if (fallback.length > 0) {
        const sorted = [...fallback].sort(compareEmployeesByPosition);
        broadcastEmployees(sorted);
        broadcastEmployeeStatus({
          isLoading: false,
          hasSyncedFromServer: true,
          error: null,
        });
        return sorted;
      }
      const msg =
        error instanceof Error ? error.message : "ไม่สามารถโหลดรายชื่อพนักงานจาก Cloudflare D1 ได้";
      broadcastEmployeeStatus({
        isLoading: false,
        hasSyncedFromServer: false,
        error: msg,
      });
      return [];
    })
    .finally(() => {
      employeesInFlightFetch = null;
    });
}

export function subscribeToWmsEmployees(
  onUpdate: (employees: Employee[]) => void,
  onStatus?: (status: WmsEmployeeSyncStatus) => void
): () => void {
  employeeSubscribers.add(onUpdate);
  if (onStatus) employeeStatusSubscribers.add(onStatus);

  if (latestSharedEmployees && latestSharedEmployees.length > 0) {
    onUpdate(latestSharedEmployees);
    onStatus?.(latestSharedEmployeeStatus);
  } else {
    const cached = loadStoredEmployees();
    if (cached.length > 0) {
      onUpdate([...cached].sort(compareEmployeesByPosition));
    }
    onStatus?.(latestSharedEmployeeStatus);
  }

  startSharedEmployeesSync(false);

  return () => {
    employeeSubscribers.delete(onUpdate);
    if (onStatus) employeeStatusSubscribers.delete(onStatus);
    if (employeeSubscribers.size === 0 && sharedEmployeesUnsub) {
      if (sharedEmployeesFallbackTimer) {
        clearTimeout(sharedEmployeesFallbackTimer);
        sharedEmployeesFallbackTimer = null;
      }
      sharedEmployeesUnsub();
      sharedEmployeesUnsub = null;
    }
  };
}

export async function fetchWmsEmployeesOnce(): Promise<Employee[]> {
  try {
    const res = await d1FetchJson<{ employees: Partial<Employee>[] }>(
      "/api/d1/admin/employees",
      { method: "GET" },
      10_000
    );
    const rawList = Array.isArray(res?.employees) ? res.employees : [];
    const list: Employee[] = rawList.map((item) =>
      normalizeEmployeeRecord(item, String(item.id || item.employeeId || ""))
    );
    list.sort(compareEmployeesByPosition);
    if (list.length > 0) {
      saveStoredEmployees(list);
      setStorageSyncTs(WMS_EMPLOYEES_SYNC_TS_KEY);
      broadcastEmployees(list);
    }
    return list;
  } catch (d1Err) {
    console.warn("D1 /api/d1/admin/employees fetch failed, using read-only fallback:", d1Err);
    // Read-only fallback from original Firestore (NEVER writes to Firestore)
    try {
      const snap = await withTimeout(
        getDocs(collection(db, WMS_EMPLOYEES_COLLECTION)),
        5000,
        "getDocs(wms_employees)"
      );
      const list: Employee[] = snap.docs.map((d) =>
        normalizeEmployeeRecord(d.data() as Partial<Employee>, d.id)
      );
      list.sort(compareEmployeesByPosition);
      if (list.length > 0) {
        saveStoredEmployees(list);
        broadcastEmployees(list);
      }
      return list;
    } catch {
      const restList = await fetchAllWmsEmployeesViaRest();
      if (restList && restList.length > 0) {
        saveStoredEmployees(restList);
        return restList;
      }
      const cached = loadStoredEmployees();
      if (cached.length > 0) return cached;
      throw d1Err;
    }
  }
}

// ============================================================================
// Centralized Vehicle Fleet Cloud Sync (wms_vehicles) - Shared across warehouse
// ============================================================================
let hasSyncedLocalVehiclesToCloud = false;
const wmsVehicleSubscribers = new Set<(vehicles: Vehicle[]) => void>();

function encodeWmsRestValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { integerValue: "0" };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((item) => item !== undefined).map((item) => encodeWmsRestValue(item)),
      },
    };
  }
  if (typeof val === "object") {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeWmsRestValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function upsertWmsDocViaRest(
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>,
  timeoutMs = 8000
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(payload)) {
      if (v !== undefined) fields[k] = encodeWmsRestValue(v);
    }
    const res = await fetch(
      `${FIRESTORE_REST_BASE}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
        signal: controller.signal,
      }
    );
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function deleteWmsDocViaRest(
  collectionName: string,
  docId: string,
  timeoutMs = 8000
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      `${FIRESTORE_REST_BASE}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
      {
        method: "DELETE",
        signal: controller.signal,
      }
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeVehicleRecord(raw: Partial<Vehicle>, fallbackDocId: string): Vehicle {
  const normalizedVehicleId = String(raw.vehicleId || raw.number || fallbackDocId || "")
    .trim()
    .toUpperCase();
  const resolvedType = resolveVehicleType({
    ...raw,
    vehicleId: normalizedVehicleId,
    vehicleType: raw.vehicleType || "Forklift",
  });
  return {
    ...(raw as Vehicle),
    id: String(raw.id || fallbackDocId || normalizedVehicleId),
    vehicleId: normalizedVehicleId,
    number: String(raw.number || normalizedVehicleId),
    vehicleType: resolvedType,
    type:
      resolvedType === "ElectricTractor"
        ? `หัวลากไฟฟ้า ${raw.capacityTon ? `${raw.capacityTon}T` : ""}`.trim()
        : raw.type || resolvedType,
    description: String(raw.description || ""),
    registrationNumber: raw.registrationNumber || `TMT-${normalizedVehicleId}`,
    activeStatus: raw.activeStatus || "Active",
    operationalStatus: raw.operationalStatus || "Available",
    department: normalizeDepartmentName(raw.department) || "MH",
    status:
      raw.status ||
      (raw.operationalStatus === "Maintenance"
        ? "Maintenance"
        : raw.activeStatus === "Inactive"
        ? "Inactive"
        : "Available"),
    createdAt: String(raw.createdAt || ""),
    updatedAt: String(raw.updatedAt || ""),
  };
}

function parseFirestoreRestVehicleDoc(docObj: {
  name?: string;
  fields?: Record<string, Record<string, unknown>>;
}): Vehicle | null {
  if (!docObj?.fields) return null;
  const docId = String(docObj.name || "").split("/").pop() || "";
  const raw: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(docObj.fields)) {
    raw[key] = decodeFirestoreRestValue(val);
  }
  if (!raw.vehicleId && !raw.number && !docId) return null;
  return normalizeVehicleRecord(raw as Partial<Vehicle>, docId);
}

async function fetchAllWmsVehiclesViaRest(): Promise<Vehicle[] | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(`${FIRESTORE_REST_BASE}:runQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: WMS_VEHICLES_COLLECTION }],
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, Record<string, unknown>> };
    }>;
    if (!Array.isArray(rows)) return null;
    const list: Vehicle[] = [];
    for (const row of rows) {
      if (row.document) {
        const veh = parseFirestoreRestVehicleDoc(row.document);
        if (veh) list.push(veh);
      }
    }
    list.sort((a, b) => a.vehicleId.localeCompare(b.vehicleId, undefined, { numeric: true }));
    return list;
  } catch {
    return null;
  }
}

function broadcastWmsVehicles(list: Vehicle[]): void {
  saveStoredVehicles(list);
  wmsVehicleSubscribers.forEach((cb) => {
    try {
      cb(list);
    } catch {
      // ignore subscriber callback error
    }
  });
}

export async function fetchWmsVehiclesOnce(forceRefresh = false): Promise<Vehicle[]> {
  try {
    const snap = await withTimeout(
      getDocs(collection(db, WMS_VEHICLES_COLLECTION)),
      4500,
      "getDocs(wms_vehicles)"
    );
    const list: Vehicle[] = snap.docs.map((d) =>
      normalizeVehicleRecord(d.data() as Partial<Vehicle>, d.id)
    );
    if (snap.metadata.fromCache || (list.length === 0 && forceRefresh)) {
      const restList = await fetchAllWmsVehiclesViaRest();
      if (restList && restList.length > 0) {
        broadcastWmsVehicles(restList);
        return restList;
      }
    }
    list.sort((a, b) => a.vehicleId.localeCompare(b.vehicleId, undefined, { numeric: true }));
    if (list.length > 0) {
      broadcastWmsVehicles(list);
    }
    return list;
  } catch {
    const restList = await fetchAllWmsVehiclesViaRest();
    if (restList) {
      if (restList.length > 0) {
        broadcastWmsVehicles(restList);
      }
      return restList;
    }
    return loadStoredVehicles().map((raw) => normalizeVehicleRecord(raw, raw.id));
  }
}

export async function saveWmsVehicleToCloud(vehicle: Vehicle): Promise<void> {
  const normalizedVehicleId = String(vehicle.vehicleId || vehicle.number || vehicle.id || "")
    .trim()
    .toUpperCase();
  const docId = sanitizeDocId(normalizedVehicleId);
  const resolvedType = resolveVehicleType({ ...vehicle, vehicleId: normalizedVehicleId });
  const payload = stripUndefinedDeep({
    ...vehicle,
    id: vehicle.id || docId,
    vehicleId: normalizedVehicleId,
    number: normalizedVehicleId,
    vehicleType: resolvedType,
    department: normalizeDepartmentName(vehicle.department) || "MH",
    updatedAt: vehicle.updatedAt || formatLocalTimestamp().timestamp,
  });

  try {
    await withTimeout(
      setDoc(doc(db, WMS_VEHICLES_COLLECTION, docId), payload, { merge: true }),
      5000,
      `setDoc(wms_vehicles/${docId})`
    );
  } catch (error) {
    const restOk = await upsertWmsDocViaRest(
      WMS_VEHICLES_COLLECTION,
      docId,
      payload as unknown as Record<string, unknown>
    );
    if (!restOk) {
      handleFirestoreError(error, OperationType.WRITE, `${WMS_VEHICLES_COLLECTION}/${docId}`);
    }
  }
}

export async function deleteWmsVehicleFromCloud(vehicle: Vehicle): Promise<void> {
  const normalizedVehicleId = String(vehicle.vehicleId || vehicle.number || vehicle.id || "")
    .trim()
    .toUpperCase();
  const candidateDocIds = new Set<string>();
  if (normalizedVehicleId) {
    candidateDocIds.add(sanitizeDocId(normalizedVehicleId));
  }
  const rawId = String(vehicle.id || "").trim();
  if (rawId && /^[a-zA-Z0-9_\-]+$/.test(rawId) && rawId.length <= 128) {
    candidateDocIds.add(rawId);
  }
  if (rawId) {
    candidateDocIds.add(sanitizeDocId(rawId));
  }

  for (const docId of candidateDocIds) {
    try {
      await withTimeout(
        deleteDoc(doc(db, WMS_VEHICLES_COLLECTION, docId)),
        5000,
        `deleteDoc(wms_vehicles/${docId})`
      );
    } catch (error) {
      const restOk = await deleteWmsDocViaRest(WMS_VEHICLES_COLLECTION, docId);
      if (!restOk) {
        handleFirestoreError(error, OperationType.DELETE, `${WMS_VEHICLES_COLLECTION}/${docId}`);
      }
    }
  }
}

export async function syncVehicleFleetDiffToCloud(
  prevList: Vehicle[],
  nextList: Vehicle[]
): Promise<void> {
  saveStoredVehicles(nextList);

  const prevMap = new Map<string, Vehicle>();
  prevList.forEach((v) => {
    const key = sanitizeDocId(v.vehicleId || v.number || v.id);
    prevMap.set(key, v);
  });

  const nextIds = new Set<string>();
  const upserts: Vehicle[] = [];

  nextList.forEach((v) => {
    const key = sanitizeDocId(v.vehicleId || v.number || v.id);
    nextIds.add(key);
    const prev = prevMap.get(key);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(v)) {
      upserts.push(v);
    }
  });

  const deletedIds: string[] = [];
  prevMap.forEach((_, key) => {
    if (!nextIds.has(key)) deletedIds.push(key);
  });

  if (upserts.length === 0 && deletedIds.length === 0) return;

  try {
    const batch = writeBatch(db);
    upserts.forEach((v) => {
      const normalizedVehicleId = String(v.vehicleId || v.number || v.id || "")
        .trim()
        .toUpperCase();
      const docId = sanitizeDocId(normalizedVehicleId);
      const resolvedType = resolveVehicleType({ ...v, vehicleId: normalizedVehicleId });
      const payload = stripUndefinedDeep({
        ...v,
        id: v.id || docId,
        vehicleId: normalizedVehicleId,
        number: normalizedVehicleId,
        vehicleType: resolvedType,
        updatedAt: v.updatedAt || formatLocalTimestamp().timestamp,
      });
      batch.set(doc(db, WMS_VEHICLES_COLLECTION, docId), payload, { merge: true });
    });
    deletedIds.forEach((docId) => {
      batch.delete(doc(db, WMS_VEHICLES_COLLECTION, docId));
    });
    await withTimeout(batch.commit(), 5000, "batch.commit(wms_vehicles)");
  } catch (error) {
    for (const v of upserts) {
      await saveWmsVehicleToCloud(v);
    }
    for (const docId of deletedIds) {
      try {
        await withTimeout(
          deleteDoc(doc(db, WMS_VEHICLES_COLLECTION, docId)),
          5000,
          `deleteDoc(wms_vehicles/${docId})`
        );
      } catch (delErr) {
        const restOk = await deleteWmsDocViaRest(WMS_VEHICLES_COLLECTION, docId);
        if (!restOk) {
          handleFirestoreError(delErr, OperationType.DELETE, `${WMS_VEHICLES_COLLECTION}/${docId}`);
        }
      }
    }
    if (upserts.length === 0 && deletedIds.length === 0) {
      handleFirestoreError(error, OperationType.WRITE, WMS_VEHICLES_COLLECTION);
    }
  }
}

let sharedVehiclesUnsub: (() => void) | null = null;
let sharedVehiclesFallbackTimer: ReturnType<typeof setTimeout> | null = null;
let sharedVehiclesReceivedServer = false;
let latestSharedVehicles: Vehicle[] | null = null;

function broadcastVehicles(list: Vehicle[]): void {
  latestSharedVehicles = list;
  wmsVehicleSubscribers.forEach((cb) => {
    try {
      cb(list);
    } catch {
      // ignore subscriber errors
    }
  });
}

const WMS_VEHICLES_SYNC_TS_KEY = "tmt_wms_vehicles_synced_at_v1";
const WMS_VEHICLES_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
let vehiclesInFlightFetch: Promise<Vehicle[]> | null = null;

function startSharedVehiclesSync(forceRefresh = false): void {
  const cached = loadStoredVehicles().map((raw) => normalizeVehicleRecord(raw, raw.id));
  const lastSyncedAt = getStorageSyncTs(WMS_VEHICLES_SYNC_TS_KEY);
  const isCacheFresh =
    !forceRefresh &&
    cached.length > 0 &&
    Date.now() - lastSyncedAt < WMS_VEHICLES_CACHE_TTL_MS;

  if (isCacheFresh) {
    hasSyncedLocalVehiclesToCloud = true;
    sharedVehiclesReceivedServer = true;
    broadcastVehicles(cached);
    return;
  }

  if (vehiclesInFlightFetch) return;

  vehiclesInFlightFetch = fetchWmsVehiclesOnce(forceRefresh)
    .then((cloudList) => {
      if (cloudList.length === 0 && !hasSyncedLocalVehiclesToCloud) {
        hasSyncedLocalVehiclesToCloud = true;
        const localNow = loadStoredVehicles();
        if (localNow.length > 0) {
          void syncVehicleFleetDiffToCloud([], localNow);
          setStorageSyncTs(WMS_VEHICLES_SYNC_TS_KEY);
          broadcastVehicles(localNow);
          return localNow;
        }
      }
      hasSyncedLocalVehiclesToCloud = true;
      sharedVehiclesReceivedServer = true;
      if (cloudList.length > 0) {
        setStorageSyncTs(WMS_VEHICLES_SYNC_TS_KEY);
        broadcastVehicles(cloudList);
      }
      return cloudList;
    })
    .catch(() => cached)
    .finally(() => {
      vehiclesInFlightFetch = null;
    });
}

export function subscribeToWmsVehicles(
  onUpdate: (vehicles: Vehicle[]) => void
): () => void {
  wmsVehicleSubscribers.add(onUpdate);

  if (latestSharedVehicles && latestSharedVehicles.length > 0) {
    onUpdate(latestSharedVehicles);
  } else {
    const cached = loadStoredVehicles().map((raw) => normalizeVehicleRecord(raw, raw.id));
    if (cached.length > 0) {
      onUpdate(cached);
    }
  }

  startSharedVehiclesSync(false);

  return () => {
    wmsVehicleSubscribers.delete(onUpdate);
    if (wmsVehicleSubscribers.size === 0 && sharedVehiclesUnsub) {
      if (sharedVehiclesFallbackTimer) {
        clearTimeout(sharedVehiclesFallbackTimer);
        sharedVehiclesFallbackTimer = null;
      }
      sharedVehiclesUnsub();
      sharedVehiclesUnsub = null;
    }
  };
}

// ============================================================================
// Centralized Vehicle Assignments Cloud Sync (wms_vehicle_assignments)
// ============================================================================
let hasSyncedLocalAssignmentsToCloud = false;

export async function syncVehicleAssignmentsDiffToCloud(
  prevList: VehicleAssignment[],
  nextList: VehicleAssignment[]
): Promise<void> {
  saveStoredAssignments(nextList);

  const prevMap = new Map<string, VehicleAssignment>();
  prevList.forEach((a) => prevMap.set(sanitizeDocId(a.id), a));

  const nextIds = new Set<string>();
  const upserts: VehicleAssignment[] = [];

  nextList.forEach((a) => {
    const key = sanitizeDocId(a.id);
    nextIds.add(key);
    const prev = prevMap.get(key);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(a)) {
      upserts.push(a);
    }
  });

  const deletedIds: string[] = [];
  prevMap.forEach((_, key) => {
    if (!nextIds.has(key)) deletedIds.push(key);
  });

  if (upserts.length === 0 && deletedIds.length === 0) return;

  try {
    const batch = writeBatch(db);
    upserts.forEach((a) => {
      const docId = sanitizeDocId(a.id);
      const payload = stripUndefinedDeep({
        ...a,
        id: docId,
        department: normalizeDepartmentName(a.department) || a.department,
      });
      batch.set(doc(db, WMS_VEHICLE_ASSIGNMENTS_COLLECTION, docId), payload, { merge: true });
    });
    deletedIds.forEach((docId) => {
      batch.delete(doc(db, WMS_VEHICLE_ASSIGNMENTS_COLLECTION, docId));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, WMS_VEHICLE_ASSIGNMENTS_COLLECTION);
  }
}

const WMS_ASSIGNMENTS_SYNC_TS_KEY = "tmt_wms_assignments_synced_at_v1";
const WMS_ASSIGNMENTS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
let assignmentsInFlightFetch: Promise<VehicleAssignment[]> | null = null;

export function subscribeToWmsVehicleAssignments(
  onUpdate: (assignments: VehicleAssignment[]) => void
): () => void {
  let isDisposed = false;
  const cached = loadStoredAssignments();
  if (cached.length > 0) {
    onUpdate(cached);
  }

  const lastSyncedAt = getStorageSyncTs(WMS_ASSIGNMENTS_SYNC_TS_KEY);
  const isCacheFresh =
    cached.length > 0 && Date.now() - lastSyncedAt < WMS_ASSIGNMENTS_CACHE_TTL_MS;

  if (isCacheFresh) {
    return () => {
      isDisposed = true;
    };
  }

  if (!assignmentsInFlightFetch) {
    const assignmentsQuery = query(
      collection(db, WMS_VEHICLE_ASSIGNMENTS_COLLECTION),
      orderBy("workingDate", "desc"),
      limit(120)
    );
    assignmentsInFlightFetch = getDocs(assignmentsQuery)
      .then((snapshot) => {
        const cloudList: VehicleAssignment[] = snapshot.docs.map((d) => {
          const raw = d.data() as VehicleAssignment;
          const normalizedDept = normalizeDepartmentName(raw.department) || raw.department;
          return {
            ...raw,
            id: raw.id || d.id,
            department: normalizedDept,
          };
        });

        if (cloudList.length === 0 && !hasSyncedLocalAssignmentsToCloud) {
          hasSyncedLocalAssignmentsToCloud = true;
          const localNow = loadStoredAssignments();
          if (localNow.length > 0) {
            void syncVehicleAssignmentsDiffToCloud([], localNow);
            setStorageSyncTs(WMS_ASSIGNMENTS_SYNC_TS_KEY);
            return localNow;
          }
        }

        hasSyncedLocalAssignmentsToCloud = true;
        cloudList.sort((a, b) => (b.workingDate || "").localeCompare(a.workingDate || ""));
        saveStoredAssignments(cloudList);
        setStorageSyncTs(WMS_ASSIGNMENTS_SYNC_TS_KEY);
        return cloudList;
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.LIST, WMS_VEHICLE_ASSIGNMENTS_COLLECTION);
        return cached;
      })
      .finally(() => {
        assignmentsInFlightFetch = null;
      });
  }

  void assignmentsInFlightFetch.then((list) => {
    if (!isDisposed && list.length > 0) {
      onUpdate(list);
    }
  });

  return () => {
    isDisposed = true;
  };
}

// ============================================================================
// Cross-Module Activity Audit Logs (wms_activity_logs)
// ============================================================================
export function loadCachedWmsActivityLogs(): WmsActivityLogRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_ACTIVITY_LOGS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveCachedWmsActivityLogs(logs: WmsActivityLogRecord[]): void {
  scheduleLocalStorageJsonWrite(STORAGE_KEY_ACTIVITY_LOGS, () => logs.slice(0, MAX_CACHED_LOGS));
}

const localLogSubscribers = new Set<(logs: WmsActivityLogRecord[]) => void>();

export function notifyLocalActivityLogSubscribers(logs: WmsActivityLogRecord[]): void {
  localLogSubscribers.forEach((cb) => {
    try {
      cb(logs);
    } catch {
      // ignore
    }
  });
}

export interface LogActivityInput {
  module: string;
  reference: string;
  activity: string;
  status?: string;
  sectionId?: WmsSectionId;
  menuId?: string;
  userOverride?: Pick<WmsSessionUser, "employeeId" | "employeeName" | "department" | "role">;
}

export async function appendWmsActivityLog(
  input: LogActivityInput
): Promise<WmsActivityLogRecord> {
  const { timestamp, dateYmd, timeHm } = formatLocalTimestamp();
  const activeUser = input.userOverride || cachedSessionUser;

  const resolvedSectionId: WmsSectionId =
    input.sectionId ||
    (input.menuId ? getSectionIdForMenu(input.menuId) : inferSectionFromModule(input.module));
  const sectionMeta = getSectionMeta(resolvedSectionId);

  const uniqueRand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const docId = sanitizeDocId(`ACT-${Date.now()}-${uniqueRand}`);

  const record: WmsActivityLogRecord = {
    id: docId,
    timestamp,
    dateYmd,
    timeHm,
    employeeId: activeUser?.employeeId || "SYSTEM",
    employeeName: activeUser?.employeeName || "WMS Operator",
    department: activeUser?.department || "-",
    role: activeUser?.role || "Operator",
    sectionId: resolvedSectionId,
    sectionLabel: sectionMeta.shortLabelTh,
    module: String(input.module || "WMS").slice(0, 128),
    reference: String(input.reference || "-").slice(0, 128),
    activity: String(input.activity || "").slice(0, 500),
    status: String(input.status || "Completed").slice(0, 64),
    updatedAt: timestamp,
  };

  const cached = loadCachedWmsActivityLogs();
  const nextCache = [record, ...cached].slice(0, MAX_CACHED_LOGS);
  saveCachedWmsActivityLogs(nextCache);
  notifyLocalActivityLogSubscribers(nextCache);

  try {
    await setDoc(doc(db, WMS_ACTIVITY_LOGS_COLLECTION, docId), stripUndefinedDeep(record));
  } catch (error) {
    // Activity log writes must never crash or block login / operational workflows
    console.warn("appendWmsActivityLog cloud write skipped:", error);
  }

  return record;
}

function inferSectionFromModule(moduleName: string): WmsSectionId {
  const m = (moduleName || "").toLowerCase();
  if (m.includes("coil") || m.includes("เหล็กม้วน")) return "coil_ops";
  if (m.includes("slit") || m.includes("สลิต") || m.includes("recheck") || m.includes("equipment")) {
    return "slit_ops";
  }
  if (m.includes("rm") || m.includes("sheet") || m.includes("เหล็กแผ่น")) return "rm_ops";
  if (
    m.includes("admin") ||
    m.includes("บริหาร") ||
    m.includes("workforce") ||
    m.includes("auth") ||
    m.includes("login")
  ) {
    return "admin_hr";
  }
  if (
    m.includes("transport") ||
    m.includes("vehicle") ||
    m.includes("fuel") ||
    m.includes("fix") ||
    m.includes("pre-start") ||
    m.includes("employee") ||
    m.includes("fleet") ||
    m.includes("duty")
  ) {
    return "fleet_ops";
  }
  return "overview";
}

const ACTIVITY_LOGS_CACHE_TTL_MS = 5 * 60 * 1000;
let activityLogsLastFetchedAt = 0;
let activityLogsMemoryCache: WmsActivityLogRecord[] | null = null;
let activityLogsInFlight: Promise<WmsActivityLogRecord[]> | null = null;

/**
 * Fetches recent activity logs on-demand with a 5-minute in-memory TTL cache.
 * Avoids permanent onSnapshot broadcast fan-out across every connected user.
 */
export async function fetchWmsActivityLogsOnce(
  forceRefresh = false
): Promise<WmsActivityLogRecord[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    activityLogsMemoryCache &&
    now - activityLogsLastFetchedAt < ACTIVITY_LOGS_CACHE_TTL_MS
  ) {
    return activityLogsMemoryCache;
  }

  if (activityLogsInFlight) {
    return activityLogsInFlight;
  }

  activityLogsInFlight = (async () => {
    try {
      const q = query(
        collection(db, WMS_ACTIVITY_LOGS_COLLECTION),
        orderBy("timestamp", "desc"),
        limit(80)
      );
      const snap = await getDocs(q);
      const cloudLogs: WmsActivityLogRecord[] = snap.docs.map((d) => ({
        ...(d.data() as WmsActivityLogRecord),
        id: d.id,
      }));
      cloudLogs.sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));
      activityLogsMemoryCache = cloudLogs;
      activityLogsLastFetchedAt = Date.now();
      if (cloudLogs.length > 0) {
        saveCachedWmsActivityLogs(cloudLogs);
        notifyLocalActivityLogSubscribers(cloudLogs);
      }
      return cloudLogs;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, WMS_ACTIVITY_LOGS_COLLECTION);
      return activityLogsMemoryCache || loadCachedWmsActivityLogs();
    } finally {
      activityLogsInFlight = null;
    }
  })();

  return activityLogsInFlight;
}

export function subscribeToWmsActivityLogs(
  onUpdate: (logs: WmsActivityLogRecord[]) => void
): () => void {
  let isDisposed = false;
  const initialCached = activityLogsMemoryCache || loadCachedWmsActivityLogs();
  if (initialCached.length > 0) {
    onUpdate(initialCached);
  }

  const localSub = (logs: WmsActivityLogRecord[]) => {
    activityLogsMemoryCache = logs;
    if (!isDisposed) onUpdate(logs);
  };
  localLogSubscribers.add(localSub);

  void fetchWmsActivityLogsOnce().then((logs) => {
    if (!isDisposed && logs.length > 0) {
      onUpdate(logs);
    }
  });

  return () => {
    isDisposed = true;
    localLogSubscribers.delete(localSub);
  };
}
