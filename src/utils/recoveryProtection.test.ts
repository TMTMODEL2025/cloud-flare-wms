import test from "node:test";
import assert from "node:assert/strict";
import {
  isProtectedStorageKey,
  pruneStaleLocalStorageCaches,
} from "./asyncStorageCache";
import {
  classifyBoundaryError,
  isDynamicImportError,
  isStorageQuotaError,
  retryDynamicImport,
} from "./lazyWithRetry";
import {
  buildDraftStorageKey,
  clearProtectedDraft,
  loadProtectedDraft,
  saveProtectedDraft,
} from "./draftStorage";

function createMockLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function withMockWindow(fn: (storage: Storage) => void | Promise<void>) {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const storage = createMockLocalStorage();
  (globalThis as { window?: unknown }).window = { localStorage: storage };
  return Promise.resolve()
    .then(() => fn(storage))
    .finally(() => {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    });
}

test("isProtectedStorageKey permanently protects drafts, local overrides, locks, recheck, and session keys", () => {
  const mustProtect = [
    "tmt_wms_draft_slit_inbound_session_v1",
    "tmt_wms_draft_slit_relocate_v1",
    "tmt_wms_draft_coil_floor_selection_v1",
    "tmt_wms_draft_coil_staging_pending_delete_v1",
    "tmt_wms_draft_coil_emergency_scans_v1",
    "tmt_wms_coil_local_stock_overrides_v1",
    "tmt_wms_coil_local_staging_overrides_v1",
    "tmt_wms_coil_local_staging_deleted_v1",
    "tmt_wms_coil_floor_locked_v1",
    "tmt_recheck_active_vehicles_v1",
    "tmt_wms_current_session_v1",
    "tmt_mh_pending_queue_v1",
    "wms_app_language",
    "tmt_wms_theme",
  ];

  for (const key of mustProtect) {
    assert.equal(isProtectedStorageKey(key), true, `Expected ${key} to be protected`);
  }

  const expendable = [
    "tmt_wms_rm_stock_cache_v1",
    "tmt_wms_slit_stock_cache_v1",
    "firestore_targets_12345",
  ];

  for (const key of expendable) {
    assert.equal(isProtectedStorageKey(key), false, `Expected ${key} to be expendable`);
  }
});

test("aggressive pruneStaleLocalStorageCaches removes expendable & orphan keys but NEVER deletes large protected drafts or local overrides", async () => {
  await withMockWindow((storage) => {
    const bigPayload = "X".repeat(30_000);
    // Protected keys (>25KB each to verify size threshold cannot evict them)
    storage.setItem("tmt_wms_draft_slit_inbound_session_v1", bigPayload);
    storage.setItem("tmt_wms_coil_local_stock_overrides_v1", bigPayload);
    storage.setItem("tmt_wms_coil_local_staging_overrides_v1", bigPayload);
    storage.setItem("tmt_wms_coil_floor_locked_v1", bigPayload);
    storage.setItem("tmt_recheck_active_vehicles_v1", bigPayload);
    storage.setItem("tmt_wms_current_session_v1", '{"employeeId":"EMP01"}');

    // Expendable keys (should be pruned)
    storage.setItem("firestore_targets_orphan_abc", "123");
    storage.setItem("tmt_wms_rm_stock_cache_v1", bigPayload);

    const removed = pruneStaleLocalStorageCaches({
      removeOrphanFirestoreKeys: true,
      aggressive: true,
    });

    assert.ok(removed >= 1, "Should remove at least orphan firestore / expendable cache keys");
    assert.equal(storage.getItem("firestore_targets_orphan_abc"), null);
    // All protected keys MUST survive intact
    assert.equal(storage.getItem("tmt_wms_draft_slit_inbound_session_v1"), bigPayload);
    assert.equal(storage.getItem("tmt_wms_coil_local_stock_overrides_v1"), bigPayload);
    assert.equal(storage.getItem("tmt_wms_coil_local_staging_overrides_v1"), bigPayload);
    assert.equal(storage.getItem("tmt_wms_coil_floor_locked_v1"), bigPayload);
    assert.equal(storage.getItem("tmt_recheck_active_vehicles_v1"), bigPayload);
    assert.equal(storage.getItem("tmt_wms_current_session_v1"), '{"employeeId":"EMP01"}');
  });
});

test("classifyBoundaryError distinguishes chunk_load, storage_quota, and runtime errors", () => {
  const chunkErr = new Error(
    "Failed to fetch dynamically imported module: https://example.run.app/src/components/SlitFilmManagement.tsx"
  );
  assert.equal(isDynamicImportError(chunkErr), true);
  assert.equal(classifyBoundaryError(chunkErr), "chunk_load");

  const safariChunkErr = new Error("Importing a module script failed.");
  assert.equal(classifyBoundaryError(safariChunkErr), "chunk_load");

  const quotaErr = new Error("QuotaExceededError: Failed to execute 'setItem' on 'Storage'");
  assert.equal(isStorageQuotaError(quotaErr), true);
  assert.equal(classifyBoundaryError(quotaErr), "storage_quota");

  const runtimeErr = new TypeError("Cannot read properties of undefined (reading 'batch')");
  assert.equal(isDynamicImportError(runtimeErr), false);
  assert.equal(isStorageQuotaError(runtimeErr), false);
  assert.equal(classifyBoundaryError(runtimeErr), "runtime");
});

test("retryDynamicImport retries transient dynamic module failures and succeeds without throwing", async () => {
  let attempts = 0;
  const result = await retryDynamicImport(
    async () => {
      attempts += 1;
      if (attempts < 3) {
        throw new Error(
          "Failed to fetch dynamically imported module: https://app.local/src/components/SlitFilmManagement.tsx"
        );
      }
      return { default: "SlitFilmManagementComponent" };
    },
    { retries: 2, delayMs: 5 }
  );

  assert.equal(attempts, 3);
  assert.deepEqual(result, { default: "SlitFilmManagementComponent" });
});

test("retryDynamicImport does not retry non-chunk TypeErrors", async () => {
  let attempts = 0;
  await assert.rejects(
    () =>
      retryDynamicImport(
        async () => {
          attempts += 1;
          throw new TypeError("Unexpected runtime bug");
        },
        { retries: 2, delayMs: 5 }
      ),
    /Unexpected runtime bug/
  );
  assert.equal(attempts, 1);
});

test("draftStorage round-trips, auto-clears when isEmpty, expires stale drafts, and survives bad JSON", async () => {
  await withMockWindow((storage) => {
    const key = buildDraftStorageKey("slit_inbound_session_v1");
    assert.equal(key, "tmt_wms_draft_slit_inbound_session_v1");
    assert.equal(isProtectedStorageKey(key), true);

    const now = 1_700_000_000_000;
    const saved = saveProtectedDraft(
      "slit_inbound_session_v1",
      { selectedMachine: "SM01", batches: ["B001", "B002"] },
      { nowMs: now }
    );
    assert.equal(saved, true);

    const loaded = loadProtectedDraft(
      "slit_inbound_session_v1",
      { selectedMachine: null as string | null, batches: [] as string[] },
      { nowMs: now + 60_000 }
    );
    assert.equal(loaded.restored, true);
    assert.equal(loaded.data.selectedMachine, "SM01");
    assert.deepEqual(loaded.data.batches, ["B001", "B002"]);

    // Expire after > 48 hours
    const expired = loadProtectedDraft(
      "slit_inbound_session_v1",
      { selectedMachine: null as string | null, batches: [] as string[] },
      { nowMs: now + 49 * 60 * 60 * 1000 }
    );
    assert.equal(expired.restored, false);
    assert.equal(storage.getItem(key), null);

    // Save then clear via isEmpty: true
    saveProtectedDraft("coil_floor_selection_v1", { "ORD-1": ["B1"] }, { nowMs: now });
    assert.notEqual(storage.getItem("tmt_wms_draft_coil_floor_selection_v1"), null);
    saveProtectedDraft("coil_floor_selection_v1", {}, { isEmpty: true });
    assert.equal(storage.getItem("tmt_wms_draft_coil_floor_selection_v1"), null);

    // Corrupt JSON falls back cleanly
    storage.setItem(key, "{invalid-json");
    const corrupt = loadProtectedDraft("slit_inbound_session_v1", { ok: true });
    assert.equal(corrupt.restored, false);
    assert.deepEqual(corrupt.data, { ok: true });

    clearProtectedDraft("slit_inbound_session_v1");
    assert.equal(storage.getItem(key), null);
  });
});
