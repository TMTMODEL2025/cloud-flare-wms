import test from "node:test";
import assert from "node:assert/strict";
import {
  describeScannedExternalLocation,
  normalizeScannedLocationBarcode,
  validateExternalInboundSubmission,
} from "./slitExternalInboundLocation";

test("normalizeScannedLocationBarcode strips scanner wrapper asterisks and control chars", () => {
  assert.equal(normalizeScannedLocationBarcode(" *h2/a1*\r\n "), "H2/A1");
  assert.equal(normalizeScannedLocationBarcode("\x02f-b02\x03"), "F-B02");
});

test("describeScannedExternalLocation parses H2/A1 into Building H Gate H2 Row A Basket 1", () => {
  const info = describeScannedExternalLocation("H2/A1", true);
  assert.ok(info);
  assert.equal(info.isRecognized, true);
  assert.equal(info.isBlueBasket, true);
  assert.equal(info.isSingleTierOnly, false);
  assert.equal(info.buildingId, "H");
  assert.equal(info.gateId, "H2");
  assert.equal(info.rowId, "A");
  assert.equal(info.slotNumber, 1);
  assert.equal(info.baseCode, "H2-A01");
  assert.equal(info.explicitLayer, null);
  assert.equal(info.summaryText, "อาคาร H (ประตู H2) · แถว A · ตะกร้าที่ 1");
});

test("describeScannedExternalLocation handles E10 single-tier cradle rack and Building I", () => {
  const e10 = describeScannedExternalLocation("E10-A03", true);
  assert.ok(e10);
  assert.equal(e10.isRecognized, true);
  assert.equal(e10.isBlueBasket, false);
  assert.equal(e10.isSingleTierOnly, true);
  assert.equal(e10.baseCode, "E10-A03");

  const bldI = describeScannedExternalLocation("I/B2", true);
  assert.ok(bldI);
  assert.equal(bldI.isRecognized, true);
  assert.equal(bldI.buildingId, "I");
  assert.equal(bldI.rowId, "B");
  assert.equal(bldI.slotNumber, 2);
});

test("describeScannedExternalLocation detects explicit -L2 layer suffix", () => {
  const info = describeScannedExternalLocation("H2/A1-L2", true);
  assert.ok(info);
  assert.equal(info.explicitLayer, 2);
  assert.equal(info.baseCode, "H2-A01");
});

test("validateExternalInboundSubmission enforces location, layer, blue-basket L1 rule, and 10-char batch", () => {
  const missingLoc = validateExternalInboundSubmission({
    rawLocation: "",
    selectedLayer: 1,
    rawBatch: "26SL00189A",
    isBlueBasket: true,
    layer1Count: 0,
    isThai: true,
  });
  assert.equal(missingLoc.ok, false);
  if (!missingLoc.ok) assert.equal(missingLoc.field, "location");

  const missingLayer = validateExternalInboundSubmission({
    rawLocation: "H2/A1",
    selectedLayer: null,
    rawBatch: "26SL00189A",
    isBlueBasket: true,
    layer1Count: 0,
    isThai: true,
  });
  assert.equal(missingLayer.ok, false);
  if (!missingLayer.ok) assert.equal(missingLayer.field, "layer");

  const blockedL2 = validateExternalInboundSubmission({
    rawLocation: "H2/A1",
    selectedLayer: 2,
    rawBatch: "26SL00189A",
    isBlueBasket: true,
    layer1Count: 0,
    isThai: true,
  });
  assert.equal(blockedL2.ok, false);
  if (!blockedL2.ok) assert.equal(blockedL2.field, "layer");

  const okL1 = validateExternalInboundSubmission({
    rawLocation: "H2/A1",
    selectedLayer: 1,
    rawBatch: "26SL00189A",
    isBlueBasket: true,
    layer1Count: 0,
    isThai: true,
  });
  assert.deepEqual(okL1, {
    ok: true,
    cleanBatch: "26SL00189A",
    finalLocation: "H2-A01-L1",
    effectiveLayer: 1,
  });

  const okL2WhenL1Occupied = validateExternalInboundSubmission({
    rawLocation: "H2/A1",
    selectedLayer: 2,
    rawBatch: "26SL00189A",
    isBlueBasket: true,
    layer1Count: 2,
    isThai: true,
  });
  assert.deepEqual(okL2WhenL1Occupied, {
    ok: true,
    cleanBatch: "26SL00189A",
    finalLocation: "H2-A01-L2",
    effectiveLayer: 2,
  });

  const okE10AutoSingleTier = validateExternalInboundSubmission({
    rawLocation: "E10-A02",
    selectedLayer: null,
    rawBatch: "26SL00189A",
    isBlueBasket: false,
    layer1Count: 0,
    isThai: true,
  });
  assert.deepEqual(okE10AutoSingleTier, {
    ok: true,
    cleanBatch: "26SL00189A",
    finalLocation: "E10-A02",
    effectiveLayer: 1,
  });
});
