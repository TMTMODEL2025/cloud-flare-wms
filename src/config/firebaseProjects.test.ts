import test from "node:test";
import assert from "node:assert/strict";
import firebaseAppletConfig from "../../firebase-applet-config.json";
import {
  WMS_FIREBASE_PROJECTS,
  getFirestoreRestBase,
  getFirebaseConsoleDataUrl,
  WmsFirebaseProjectKey,
} from "./firebaseProjects";

const ALL_KEYS: WmsFirebaseProjectKey[] = ["admin", "slit", "coil", "rm", "fleet"];

test("all 5 department project keys point to the single winter-planet-qdzmz project and database", () => {
  assert.equal(firebaseAppletConfig.projectId, "winter-planet-qdzmz");
  assert.equal(
    firebaseAppletConfig.firestoreDatabaseId,
    "ai-studio-remixtmtwmswareh-7d0f7add-9811-478f-92f1-4628735ba81d"
  );

  for (const key of ALL_KEYS) {
    const cfg = WMS_FIREBASE_PROJECTS[key];
    assert.equal(cfg.projectId, "winter-planet-qdzmz", `${key} projectId`);
    assert.equal(
      cfg.firestoreDatabaseId,
      "ai-studio-remixtmtwmswareh-7d0f7add-9811-478f-92f1-4628735ba81d",
      `${key} firestoreDatabaseId`
    );
    assert.equal(cfg.apiKey, firebaseAppletConfig.apiKey, `${key} apiKey`);
    assert.equal(cfg.authDomain, "winter-planet-qdzmz.firebaseapp.com", `${key} authDomain`);
  }
});

test("REST base and Firebase Console data URLs target winter-planet-qdzmz and its named database", () => {
  const expectedRest =
    "https://firestore.googleapis.com/v1/projects/winter-planet-qdzmz/databases/ai-studio-remixtmtwmswareh-7d0f7add-9811-478f-92f1-4628735ba81d/documents";
  const expectedConsole =
    "https://console.firebase.google.com/project/winter-planet-qdzmz/firestore/databases/ai-studio-remixtmtwmswareh-7d0f7add-9811-478f-92f1-4628735ba81d/data";

  for (const key of ALL_KEYS) {
    assert.equal(getFirestoreRestBase(key), expectedRest);
    assert.equal(getFirebaseConsoleDataUrl(key), expectedConsole);
  }
});
