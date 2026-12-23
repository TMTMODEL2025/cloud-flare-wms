import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRelocateFinalLocation,
  detectExplicitLocationLayer,
  evaluateRelocateDestination,
  normalizeRelocateBasketMatchKey,
  stripLocationLayerSuffix,
  type RelocateStockRecordLike,
} from "./slitRelocateValidation";

function makeInbound(batch: string, location: string, width: string): RelocateStockRecordLike {
  return {
    batch,
    location,
    width,
  };
}

const resolveWidth = (_batch: string, width?: string) => {
  const n = parseFloat(String(width || "0"));
  return Number.isFinite(n) && n > 0 ? n : 150;
};

test("stripLocationLayerSuffix and detectExplicitLocationLayer handle L1/L2 and Thai suffixes", () => {
  assert.equal(stripLocationLayerSuffix("H2-A01-L2"), "H2-A01");
  assert.equal(stripLocationLayerSuffix("F/OC13-L1"), "F/OC13");
  assert.equal(stripLocationLayerSuffix("E9-B05"), "E9-B05");

  assert.equal(detectExplicitLocationLayer("H2-A01-L2"), 2);
  assert.equal(detectExplicitLocationLayer("F/OC13-L1"), 1);
  assert.equal(detectExplicitLocationLayer("H2-A01"), null);
  assert.equal(detectExplicitLocationLayer("H-A01-ชั้น2"), 2);
});

test("buildRelocateFinalLocation formats Layer 1 & Layer 2 canonically and keeps single-tier E10/OV clean", () => {
  assert.equal(buildRelocateFinalLocation("H2-A01", 2), "H2-A01-L2");
  assert.equal(buildRelocateFinalLocation("H2-A01-L1", 2), "H2-A01-L2");
  assert.equal(buildRelocateFinalLocation("F/OC13", 2), "F-OC13-L2");
  assert.equal(buildRelocateFinalLocation("H-A01", 2), "H-A01-L2");
  assert.equal(buildRelocateFinalLocation("E10-A01", 2), "E10-A01");
  assert.equal(buildRelocateFinalLocation("H-OV01", 2), "H-OV01");
});

test("blocks relocating into a full Layer 1 basket (>= 2000mm) while allowing Layer 2 selection", () => {
  const inboundList = [
    makeInbound("B001", "H2-A01-L1", "1000"),
    makeInbound("B002", "H2-A01", "1000"), // legacy location without -L1 counts in L1
  ];

  // Trying to relocate into Layer 1 must be blocked
  const evalL1 = evaluateRelocateDestination({
    rawDestination: "H2-A01",
    selectedLayer: 1,
    relocateBatches: [{ batch: "B003", widthMm: 350 }],
    inboundList,
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(evalL1);
  assert.equal(evalL1.layer1.existingCount, 2);
  assert.equal(evalL1.layer1.existingUsedWidthMm, 2000);
  assert.equal(evalL1.layer1.isAlreadyFull, true);
  assert.equal(evalL1.layer1.canSelect, false);
  assert.equal(evalL1.canConfirm, false);
  assert.match(evalL1.confirmBlockReasonTh || "", /เต็มแล้ว/);

  // Selecting Layer 2 on the same basket MUST succeed and target H2-A01-L2
  const evalL2 = evaluateRelocateDestination({
    rawDestination: "H2-A01",
    selectedLayer: 2,
    relocateBatches: [{ batch: "B003", widthMm: 350 }],
    inboundList,
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(evalL2);
  assert.equal(evalL2.layer2.canSelect, true);
  assert.equal(evalL2.layer2.finalLocation, "H2-A01-L2");
  assert.equal(evalL2.layer2.projectedWidthMm, 350);
  assert.equal(evalL2.canConfirm, true);
  assert.equal(evalL2.confirmBlockReasonTh, null);
});

test("blocks relocating when existing width + incoming width exceeds 2,000 mm", () => {
  const inboundList = [makeInbound("B001", "E9-B02-L1", "1600")];

  const evalOverflow = evaluateRelocateDestination({
    rawDestination: "E9-B02",
    selectedLayer: 1,
    relocateBatches: [{ batch: "B002", widthMm: 500 }],
    inboundList,
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(evalOverflow);
  assert.equal(evalOverflow.layer1.isAlreadyFull, false);
  assert.equal(evalOverflow.layer1.isOverflowAfterMove, true);
  assert.equal(evalOverflow.layer1.overflowMm, 100);
  assert.equal(evalOverflow.layer1.remainingWidthMm, 400);
  assert.equal(evalOverflow.layer1.canSelect, false);
  assert.equal(evalOverflow.canConfirm, false);
  assert.match(evalOverflow.confirmBlockReasonTh || "", /เกินความจุตะกร้า 2,000 มม\./);

  // Layer 2 is valid because Layer 1 has coils (1600 mm)
  assert.equal(evalOverflow.layer2.canSelect, true);
});

test("blocks Layer 2 on empty Blue Basket Layer 1, including when moving the only L1 coil out to L2", () => {
  const inboundList = [makeInbound("B001", "E9-A01-L1", "800")];

  // Moving B001 out of E9-A01-L1 to E9-A01-L2 would leave L1 empty!
  const evalMoveOnlyCoilToL2 = evaluateRelocateDestination({
    rawDestination: "E9-A01",
    selectedLayer: 2,
    relocateBatches: [{ batch: "B001", widthMm: 800 }],
    inboundList,
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(evalMoveOnlyCoilToL2);
  assert.equal(evalMoveOnlyCoilToL2.layer1.existingCount, 0);
  assert.equal(evalMoveOnlyCoilToL2.layer2.isBlockedEmptyLayer1, true);
  assert.equal(evalMoveOnlyCoilToL2.layer2.canSelect, false);
  assert.equal(evalMoveOnlyCoilToL2.canConfirm, false);
});

test("supports non-3D legacy basket locations (e.g. H-A01, F/OC13) with full-basket blocking and Layer 2 selection", () => {
  const inboundList = [
    makeInbound("B010", "H-A01", "1200"),
    makeInbound("B011", "H-A01-L1", "800"),
  ];

  const evalL1 = evaluateRelocateDestination({
    rawDestination: "H-A01",
    selectedLayer: 1,
    relocateBatches: [{ batch: "B012", widthMm: 300 }],
    inboundList,
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(evalL1);
  assert.equal(evalL1.layer1.isAlreadyFull, true);
  assert.equal(evalL1.layer1.canSelect, false);
  assert.equal(evalL1.layer2.canSelect, true);
  assert.equal(evalL1.layer2.finalLocation, "H-A01-L2");
});

test("requires selecting a layer on 2-tier baskets before confirming", () => {
  const evalNoLayer = evaluateRelocateDestination({
    rawDestination: "F-C02",
    selectedLayer: null,
    relocateBatches: [{ batch: "B099", widthMm: 400 }],
    inboundList: [],
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(evalNoLayer);
  assert.equal(evalNoLayer.canConfirm, false);
  assert.match(evalNoLayer.confirmBlockReasonTh || "", /กรุณาเลือกชั้นที่วาง/);
});

test("enforces single-tier rules on E10 cradle racks (2000mm cap) and OV overflow skids (unlimited)", () => {
  const e10Eval = evaluateRelocateDestination({
    rawDestination: "E10-A01",
    selectedLayer: null,
    relocateBatches: [{ batch: "B101", widthMm: 1200 }],
    inboundList: [makeInbound("B100", "E10-A01", "1000")],
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(e10Eval);
  assert.equal(e10Eval.isSingleTierOnly, true);
  assert.equal(e10Eval.effectiveLayer, 1);
  assert.equal(e10Eval.layer1.isOverflowAfterMove, true);
  assert.equal(e10Eval.layer2.isBlockedSingleTier, true);
  assert.equal(e10Eval.canConfirm, false);

  const ovEval = evaluateRelocateDestination({
    rawDestination: "H-OV01",
    selectedLayer: null,
    relocateBatches: [{ batch: "B201", widthMm: 1500 }],
    inboundList: [makeInbound("B200", "H-OV01", "2500")],
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(ovEval);
  assert.equal(ovEval.isOverflow, true);
  assert.equal(ovEval.effectiveLayer, 1);
  assert.equal(ovEval.layer1.canSelect, true);
  assert.equal(ovEval.layer2.isBlockedSingleTier, true);
  assert.equal(ovEval.canConfirm, true);
});

test("matches baskets across slash/dash separators, padding, and SAP O-prefix (H/A01 vs H-A1 vs H/OA01, F/OC13 vs F-C13)", () => {
  assert.equal(normalizeRelocateBasketMatchKey("H/A01"), "H-A01");
  assert.equal(normalizeRelocateBasketMatchKey("H-A1"), "H-A01");
  assert.equal(normalizeRelocateBasketMatchKey("H/OA01"), "H-A01");
  assert.equal(normalizeRelocateBasketMatchKey("F/OC13"), "F-C13");
  assert.equal(normalizeRelocateBasketMatchKey("F-C13-L2"), "F-C13");

  const inboundList = [
    makeInbound("B501", "H/OA01", "1100"),
    makeInbound("B502", "H-A1-L1", "900"),
  ];

  const evalH = evaluateRelocateDestination({
    rawDestination: "H-A01",
    selectedLayer: 1,
    relocateBatches: [{ batch: "B503", widthMm: 200 }],
    inboundList,
    outboundList: [],
    resolveWidthMm: resolveWidth,
  });

  assert.ok(evalH);
  assert.equal(evalH.layer1.existingCount, 2);
  assert.equal(evalH.layer1.existingUsedWidthMm, 2000);
  assert.equal(evalH.layer1.isAlreadyFull, true);
  assert.equal(evalH.layer1.canSelect, false);
  assert.equal(evalH.layer2.canSelect, true);
  assert.equal(evalH.layer2.finalLocation, "H-A01-L2");
});
