/**
 * Protected Auto-Save Draft storage for in-progress warehouse operations.
 * All keys use the `tmt_wms_draft_` prefix which is permanently protected
 * from cache pruning in `asyncStorageCache.ts`.
 */

export const DRAFT_KEY_PREFIX = "tmt_wms_draft_";
const DEFAULT_MAX_AGE_MS = 48 * 60 * 60 * 1000; // 48 hours

export interface StoredDraftEnvelope<T> {
  v: 1;
  savedAt: number;
  data: T;
}

export interface LoadedDraftResult<T> {
  data: T;
  savedAt: number | null;
  restored: boolean;
}

export function buildDraftStorageKey(draftId: string): string {
  const clean = draftId.replace(/^tmt_wms_draft_/, "");
  return `${DRAFT_KEY_PREFIX}${clean}`;
}

export function loadProtectedDraft<T>(
  draftId: string,
  fallback: T,
  options?: { maxAgeMs?: number; nowMs?: number }
): LoadedDraftResult<T> {
  if (typeof window === "undefined") {
    return { data: fallback, savedAt: null, restored: false };
  }
  const key = buildDraftStorageKey(draftId);
  const maxAgeMs = options?.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const nowMs = options?.nowMs ?? Date.now();

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { data: fallback, savedAt: null, restored: false };
    const parsed = JSON.parse(raw) as Partial<StoredDraftEnvelope<T>> | null;
    if (!parsed || typeof parsed !== "object" || !("data" in parsed)) {
      return { data: fallback, savedAt: null, restored: false };
    }
    const savedAt = typeof parsed.savedAt === "number" ? parsed.savedAt : null;
    if (savedAt !== null && maxAgeMs > 0 && nowMs - savedAt > maxAgeMs) {
      window.localStorage.removeItem(key);
      return { data: fallback, savedAt: null, restored: false };
    }
    return {
      data: parsed.data as T,
      savedAt,
      restored: true,
    };
  } catch {
    return { data: fallback, savedAt: null, restored: false };
  }
}

export function saveProtectedDraft<T>(
  draftId: string,
  data: T,
  options?: { isEmpty?: boolean; nowMs?: number }
): boolean {
  if (typeof window === "undefined") return false;
  const key = buildDraftStorageKey(draftId);

  if (options?.isEmpty) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
    return true;
  }

  const envelope: StoredDraftEnvelope<T> = {
    v: 1,
    savedAt: options?.nowMs ?? Date.now(),
    data,
  };

  try {
    window.localStorage.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function clearProtectedDraft(draftId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(buildDraftStorageKey(draftId));
  } catch {
    // ignore
  }
}
