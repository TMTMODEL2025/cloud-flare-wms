/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const pendingWrites = new Map<string, () => string>();
const scheduledTimers = new Map<string, ReturnType<typeof setTimeout>>();

const DATED_CACHE_LIMITS: ReadonlyArray<{ prefix: string; maxKeep: number }> = [
  { prefix: "tmt_wms_daily_attendance_v1_", maxKeep: 14 },
  { prefix: "tmt_wms_daily_ot_plan_v1_", maxKeep: 14 },
  { prefix: "tmt_wms_weekly_shift_schedule_v1_", maxKeep: 8 },
];

const PROTECTED_KEY_PREFIXES: readonly string[] = [
  "tmt_wms_current_session",
  "tmt_wms_theme",
  "tmt_wms_language",
  "wms_app_language",
  "tmt_wms_draft_",
  "tmt_wms_coil_local_",
  "tmt_wms_coil_floor_locked",
  "tmt_wms_coil_base_slots",
  "tmt_recheck_",
  "tmt_wms_mh_access_unlocked",
  "tmt_wms_custom_leave_types",
  "tmt_wms_ot_task_presets",
  "tmt_prestart_",
  "tmt_pm3d_",
  "tmt_wms_master_basket_layout",
  "tmt_wms_building_max_capacity",
  "tmt_wms_machine_staging",
  "tmt_wms_blue_basket_",
  "tmt_wms_mh_custom_",
  "tmt_wms_mh_hidden_",
  "tmt_mh_pending",
  "tmt_wms_slit_inbound_machines",
  "tmt_wms_slit_outbound_machines",
  "tmt_wms_weight_ticket_seq",
  "tmt_mh_last_vehicle",
  "tmt_wms_rm_sticky",
  "tmt_wms_cloud_realtime",
  "tmt_coil_cloud_realtime",
  "tmt_wms_coil_cloud_realtime",
  "tmt_forklift_cloud_realtime",
  "tmt_wms_forklift_cloud_realtime",
  "tmt_rm_cloud_realtime",
  "tmt_wms_rm_cloud_realtime",
];

export function isProtectedStorageKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (
    lower.includes("session") ||
    lower.includes("pending_queue") ||
    lower.includes("_draft_") ||
    lower.includes("_local_stock_overrides") ||
    lower.includes("_local_staging_overrides") ||
    lower.includes("_local_staging_deleted") ||
    lower.includes("_floor_locked")
  ) {
    return true;
  }
  return PROTECTED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function getEstimatedLocalStorageChars(): number {
  if (typeof window === "undefined") return 0;
  try {
    let total = 0;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const v = window.localStorage.getItem(k);
      total += k.length + (v ? v.length : 0);
    }
    return total;
  } catch {
    return 0;
  }
}

/**
 * Cleans orphaned Firestore multi-tab localStorage keys (firestore_targets_*, etc.),
 * trims unbounded date-keyed attendance/OT/shift caches, and evicts large expendable
 * read caches when total localStorage usage approaches browser limits (~5 MB).
 */
export function pruneStaleLocalStorageCaches(options?: {
  removeOrphanFirestoreKeys?: boolean;
  aggressive?: boolean;
}): number {
  if (typeof window === "undefined") return 0;
  const removeOrphanFirestoreKeys = options?.removeOrphanFirestoreKeys ?? true;
  const aggressive = options?.aggressive ?? false;
  let removedCount = 0;

  try {
    const allKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k) allKeys.push(k);
    }

    // 1. Remove orphaned Firestore WebStorageSharedClientState keys that previously filled localStorage
    if (removeOrphanFirestoreKeys) {
      for (const key of allKeys) {
        if (key.startsWith("firestore_")) {
          try {
            window.localStorage.removeItem(key);
            removedCount += 1;
          } catch {
            // ignore
          }
        }
      }
    }

    // 2. Cap unbounded per-date / per-week cache keys (keep the newest YYYY-MM-DD entries)
    for (const { prefix, maxKeep } of DATED_CACHE_LIMITS) {
      const matching = allKeys
        .filter((k) => k.startsWith(prefix))
        .sort((a, b) => b.localeCompare(a));
      if (matching.length > maxKeep) {
        const toEvict = matching.slice(maxKeep);
        for (const staleKey of toEvict) {
          try {
            window.localStorage.removeItem(staleKey);
            removedCount += 1;
          } catch {
            // ignore
          }
        }
      }
    }

    // 3. If total usage still exceeds ~3.0 MB (1.5M UTF-16 chars) or aggressive mode requested,
    //    evict largest expendable cloud-mirror caches until usage drops below ~2.0 MB.
    const HIGH_WATERMARK_CHARS = 1_500_000;
    const TARGET_CHARS = 1_000_000;
    let currentChars = getEstimatedLocalStorageChars();

    if (aggressive || currentChars > HIGH_WATERMARK_CHARS) {
      const candidates: { key: string; size: number }[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (!k || isProtectedStorageKey(k)) continue;
        const v = window.localStorage.getItem(k);
        const size = k.length + (v ? v.length : 0);
        if (size >= 20_000) {
          candidates.push({ key: k, size });
        }
      }
      candidates.sort((a, b) => b.size - a.size);

      for (const item of candidates) {
        if (!aggressive && currentChars <= TARGET_CHARS) break;
        if (aggressive && currentChars <= TARGET_CHARS && removedCount > 0) break;
        try {
          window.localStorage.removeItem(item.key);
          currentChars = Math.max(0, currentChars - item.size);
          removedCount += 1;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore private-mode or restricted storage errors
  }

  return removedCount;
}

/**
 * Schedules a non-blocking, debounced localStorage.setItem call so JSON.stringify
 * of large datasets inside Firestore onSnapshot callbacks never stalls the UI thread.
 */
export function scheduleLocalStorageJsonWrite(
  key: string,
  getData: () => unknown,
  delayMs = 250
): void {
  if (typeof window === "undefined") return;

  pendingWrites.set(key, () => JSON.stringify(getData()));

  const existingTimer = scheduledTimers.get(key);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  const flush = () => {
    scheduledTimers.delete(key);
    const serializer = pendingWrites.get(key);
    pendingWrites.delete(key);
    if (!serializer) return;

    const runWrite = () => {
      let serialized = "";
      try {
        serialized = serializer();
        // Skip caching individual blobs larger than 700 KB to preserve browser localStorage quota
        if (serialized.length > 700_000) {
          return;
        }
        window.localStorage.setItem(key, serialized);
      } catch {
        // Recover from QuotaExceededError by pruning stale caches, then retry once if payload is modest
        pruneStaleLocalStorageCaches({ removeOrphanFirestoreKeys: true, aggressive: true });
        if (serialized && serialized.length <= 350_000) {
          try {
            window.localStorage.setItem(key, serialized);
          } catch {
            // Still full or storage disabled; operate safely from memory/IndexedDB
          }
        }
      }
    };

    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }).requestIdleCallback;

    if (typeof ric === "function") {
      ric(runWrite, { timeout: 1000 });
    } else {
      runWrite();
    }
  };

  scheduledTimers.set(key, setTimeout(flush, delayMs));
}
