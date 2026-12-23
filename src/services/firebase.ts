import { initializeApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentSingleTabManager,
  setLogLevel,
  doc,
  getDocFromServer,
  Firestore,
} from "firebase/firestore";
import {
  WMS_FIREBASE_PROJECTS,
  WmsFirebaseProjectConfig,
  getFirestoreRestBase,
  getFirebaseConsoleDataUrl,
} from "../config/firebaseProjects";
import { pruneStaleLocalStorageCaches } from "../utils/asyncStorageCache";

// Suppress noisy internal @firebase/firestore WebChannel probe errors while keeping app-level error handling intact
setLogLevel("silent");

// Clean orphaned firestore_targets_* / stale date caches from localStorage before Firestore boots
pruneStaleLocalStorageCaches({ removeOrphanFirestoreKeys: true });

function initSingleDefaultApp(cfg: WmsFirebaseProjectConfig): FirebaseApp {
  const existingApps = getApps();
  const existingDefault = existingApps.find((a) => a.name === "[DEFAULT]");
  if (existingDefault) return existingDefault;
  return initializeApp({
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
    ...(cfg.measurementId ? { measurementId: cfg.measurementId } : {}),
  });
}

function initProjectFirestore(firebaseApp: FirebaseApp, databaseId: string): Firestore {
  const resolvedDbId = databaseId || "(default)";
  try {
    // Use IndexedDB-only single-tab cache (forceOwnership: true) so Firestore NEVER writes
    // firestore_targets_* into the 5 MB window.localStorage (which caused QuotaExceededError -> ID: b815).
    return initializeFirestore(
      firebaseApp,
      {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: true }),
        }),
        experimentalAutoDetectLongPolling: true,
      },
      resolvedDbId
    );
  } catch {
    try {
      return initializeFirestore(
        firebaseApp,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        },
        resolvedDbId
      );
    } catch {
      return getFirestore(firebaseApp, resolvedDbId);
    }
  }
}

// Single Unified Firebase App & Firestore Database (winter-planet-qdzmz)
const unifiedConfig = WMS_FIREBASE_PROJECTS.admin;
export const app = initSingleDefaultApp(unifiedConfig);
export const appAdmin = app;
export const appSlit = app;
export const appCoil = app;
export const appRm = app;
export const appForklift = app;

export const db = initProjectFirestore(app, unifiedConfig.firestoreDatabaseId);
export const dbAdmin = db;
export const dbSlit = db;
export const dbCoil = db;
export const dbRm = db;
export const dbForklift = db;
export const auth = getAuth(app);

export { WMS_FIREBASE_PROJECTS, getFirestoreRestBase, getFirebaseConsoleDataUrl };

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  const errCode = (error as { code?: string })?.code || "";

  // Recover cleanly from browser storage quota or transient Firestore client state issues
  const lowerMsg = errMsg.toLowerCase();
  if (
    lowerMsg.includes("quotaexceedederror") ||
    errMsg.includes("INTERNAL ASSERTION FAILED") ||
    errCode === "failed-precondition"
  ) {
    pruneStaleLocalStorageCaches({ removeOrphanFirestoreKeys: true, aggressive: true });
    console.warn("Firestore local cache/storage state recovered:", errMsg);
    return;
  }

  // Handle permission-denied gracefully when a newly provisioned project's rules are not yet published
  if (
    errCode === "permission-denied" ||
    lowerMsg.includes("missing or insufficient permissions") ||
    lowerMsg.includes("permission_denied")
  ) {
    console.warn(`Firestore permission denied on ${path || "unknown"} (publish project rules if newly created):`, errMsg);
    return;
  }

  // Ignore transient network/offline/timeout/quota states so app continues operating smoothly with cache fallback
  if (
    errCode === "unavailable" ||
    errCode === "resource-exhausted" ||
    errCode === "deadline-exceeded" ||
    errCode === "aborted" ||
    errMsg.includes("code=unavailable") ||
    errMsg.includes("resource-exhausted") ||
    errMsg.includes("RESOURCE_EXHAUSTED") ||
    errMsg.includes("DEADLINE_EXCEEDED") ||
    errMsg.includes("Quota limit exceeded") ||
    errMsg.includes("the client is offline") ||
    errMsg.includes("Could not reach Cloud Firestore backend") ||
    lowerMsg.includes("timeout") ||
    lowerMsg.includes("timed out")
  ) {
    console.warn("Firestore transient offline/timeout/quota state:", errMsg);
    return;
  }

  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Initial connection test (runs once per browser session on winter-planet-qdzmz to avoid redundant read quota)
async function testConnection() {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      if (window.sessionStorage.getItem("tmt_firestore_conn_tested_v3") === "1") {
        return;
      }
      window.sessionStorage.setItem("tmt_firestore_conn_tested_v3", "1");
    }
    await getDocFromServer(doc(dbAdmin, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.warn("Please check your Firebase configuration or network connection.");
    }
  }
}
testConnection();
