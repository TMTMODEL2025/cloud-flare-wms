/**
 * Lightweight Persistent IndexedDB Cache for Large Firestore Datasets
 * Survives page reloads (F5) and holds multi-MB SAP chunks / stock tables
 * without consuming 5 MB localStorage or repeating expensive Firestore reads.
 */

const DB_NAME = "tmt_wms_quota_cache_v1";
const STORE_NAME = "entries";
const DB_VERSION = 1;

export interface IdbCacheEntry<T = unknown> {
  key: string;
  data: T;
  fetchedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function readIdbCacheEntry<T>(key: string): Promise<IdbCacheEntry<T> | null> {
  try {
    const db = await openCacheDb();
    if (!db) return null;
    return await new Promise<IdbCacheEntry<T> | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result as IdbCacheEntry<T> | undefined;
          resolve(val && typeof val.fetchedAt === "number" ? val : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

export async function readFreshIdbCache<T>(key: string, ttlMs: number): Promise<T | null> {
  const entry = await readIdbCacheEntry<T>(key);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > ttlMs) return null;
  return entry.data;
}

export async function writeIdbCache<T>(key: string, data: T): Promise<void> {
  try {
    const db = await openCacheDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        store.put({
          key,
          data,
          fetchedAt: Date.now(),
        } as IdbCacheEntry<T>);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // ignore storage failures (e.g. private browsing / quota full)
  }
}

export async function deleteIdbCache(keyOrPrefix?: string): Promise<void> {
  try {
    const db = await openCacheDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        if (!keyOrPrefix) {
          store.clear();
        } else {
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) return;
            const k = String(cursor.key || "");
            if (k === keyOrPrefix || k.startsWith(`${keyOrPrefix}:`) || k.startsWith(`${keyOrPrefix}/`)) {
              cursor.delete();
            }
            cursor.continue();
          };
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // ignore
  }
}
