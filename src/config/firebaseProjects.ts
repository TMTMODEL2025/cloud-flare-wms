/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import firebaseAppletConfig from "../../firebase-applet-config.json";

export type WmsFirebaseProjectKey = "admin" | "slit" | "coil" | "rm" | "fleet";

export interface WmsFirebaseProjectConfig {
  key: WmsFirebaseProjectKey;
  appName: string;
  label: string;
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId: string;
}

const UNIFIED_BASE_CONFIG = {
  apiKey: firebaseAppletConfig.apiKey,
  authDomain: firebaseAppletConfig.authDomain,
  projectId: firebaseAppletConfig.projectId,
  storageBucket: firebaseAppletConfig.storageBucket,
  messagingSenderId: firebaseAppletConfig.messagingSenderId,
  appId: firebaseAppletConfig.appId,
  measurementId: firebaseAppletConfig.measurementId || undefined,
  firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId || "(default)",
};

/**
 * Single Unified Firebase Project Architecture (`winter-planet-qdzmz`)
 * Routes all 5 operational departments (Admin, Slit, Coil, RM, Fleet) into one single
 * Firebase project & Firestore database from `firebase-applet-config.json`, while keeping
 * existing per-department exports compatible and preserving quota-saving chunk/bucket storage.
 */
export const WMS_FIREBASE_PROJECTS: Record<WmsFirebaseProjectKey, WmsFirebaseProjectConfig> = {
  admin: {
    key: "admin",
    appName: "[DEFAULT]",
    label: "Admin & Workforce Core",
    ...UNIFIED_BASE_CONFIG,
  },
  slit: {
    key: "slit",
    appName: "[DEFAULT]",
    label: "Slit Film Warehouse",
    ...UNIFIED_BASE_CONFIG,
  },
  coil: {
    key: "coil",
    appName: "[DEFAULT]",
    label: "Steel Coil Warehouse",
    ...UNIFIED_BASE_CONFIG,
  },
  rm: {
    key: "rm",
    appName: "[DEFAULT]",
    label: "RM Steel Sheet Warehouse",
    ...UNIFIED_BASE_CONFIG,
  },
  fleet: {
    key: "fleet",
    appName: "[DEFAULT]",
    label: "Fleet & Material Handling",
    ...UNIFIED_BASE_CONFIG,
  },
};

export function getFirestoreRestBase(projectKey: WmsFirebaseProjectKey): string {
  const cfg = WMS_FIREBASE_PROJECTS[projectKey];
  const dbSegment = encodeURIComponent(cfg.firestoreDatabaseId);
  return `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${dbSegment}/documents`;
}

export function getFirebaseConsoleDataUrl(projectKey: WmsFirebaseProjectKey): string {
  const cfg = WMS_FIREBASE_PROJECTS[projectKey];
  const dbSegment =
    cfg.firestoreDatabaseId === "(default)"
      ? "-default-"
      : encodeURIComponent(cfg.firestoreDatabaseId);
  return `https://console.firebase.google.com/project/${cfg.projectId}/firestore/databases/${dbSegment}/data`;
}
