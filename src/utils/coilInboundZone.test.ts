import test from "node:test";
import assert from "node:assert/strict";
import {
  COIL_ROW_ZONES,
  buildCoilZoneLocation,
  buildBuildingWarehouseLayout,
  hasAssignedWarehouseLocation,
  normalizeCoilRowZone,
  parseCoilLocationTo3D,
  validateCoilPlacementLocation,
} from "../components/coil3d/coilWarehouseLayout";
import { isValidScannedCoilLocation, type CoilStockRecord } from "../services/coilDataService";

test("COIL_ROW_ZONES defines exactly zones A, B, and C", () => {
  assert.deepEqual([...COIL_ROW_ZONES], ["A", "B", "C"]);
  assert.equal(normalizeCoilRowZone("a"), "A");
  assert.equal(normalizeCoilRowZone("Zone B"), "B");
  assert.equal(normalizeCoilRowZone("C"), "C");
  assert.equal(normalizeCoilRowZone("D"), null);
  assert.equal(normalizeCoilRowZone("2"), null);
});

test("buildCoilZoneLocation composes Door/Row/Zone cleanly", () => {
  assert.equal(buildCoilZoneLocation("E7", "1", "A"), "E7/1/A");
  assert.equal(buildCoilZoneLocation("h9", 3, "b"), "H9/3/B");
  assert.equal(buildCoilZoneLocation("E8", "12", "C"), "E8/12/C");
  assert.equal(buildCoilZoneLocation("E7", "1", ""), "");
  assert.equal(buildCoilZoneLocation("E7", "", "A"), "");
});

test("parseCoilLocationTo3D parses Door/Row/Zone A/B/C without requiring stack level", () => {
  const pA = parseCoilLocationTo3D("E7/1/A");
  assert.equal(pA.groupId, "E7-E8");
  assert.equal(pA.door, "E7");
  assert.equal(pA.row, 1);
  assert.equal(pA.zone, "A");
  assert.equal(pA.explicitLevel, undefined);
  assert.equal(pA.explicitSlotIndex, undefined);

  const pB = parseCoilLocationTo3D("H9/4/B");
  assert.equal(pB.groupId, "H9-H10");
  assert.equal(pB.door, "H9");
  assert.equal(pB.row, 4);
  assert.equal(pB.zone, "B");

  // Legacy 4-part level/slot locations remain backward-compatible
  const legacy = parseCoilLocationTo3D("E7/1/2/3");
  assert.equal(legacy.zone, undefined);
  assert.equal(legacy.explicitLevel, 2);
  assert.equal(legacy.explicitSlotIndex, 3);
});

test("Zone A/B/C locations pass warehouse assignment, scan validation, and placement validation", () => {
  for (const loc of ["E7/1/A", "E8/2/B", "H9/5/C", "05/3/A", "21/6/B"]) {
    assert.equal(hasAssignedWarehouseLocation(loc), true, `${loc} should be assigned`);
    assert.equal(isValidScannedCoilLocation(loc), true, `${loc} should pass scan validation`);
    const validation = validateCoilPlacementLocation(loc, []);
    assert.equal(validation.valid, true, `${loc} should always pass placement validation`);
    assert.equal(validation.recommendedLocation, loc);
  }
});

function makeCoil(batch: string, location: string, scanTimestamp: string): CoilStockRecord {
  return {
    id: `COIL-${batch}`,
    batch,
    coilNo: `C-${batch}`,
    grade: "SS400",
    certThickness: "2.0",
    width: "1219",
    weightKg: 10500,
    initialWeightKg: 10500,
    manufacturer: "TMT",
    location,
    status: "available",
    scanTimestamp,
    updatedAt: scanTimestamp,
  };
}

test("buildBuildingWarehouseLayout renders coils stored with Door/Row/Zone seamlessly", () => {
  const coils: CoilStockRecord[] = [
    makeCoil("B10001", "E7/1/A", "2026-12-24T08:00:00Z"),
    makeCoil("B10002", "E7/1/B", "2026-12-24T08:05:00Z"),
    makeCoil("B10003", "E7/1/C", "2026-12-24T08:10:00Z"),
  ];

  const layout = buildBuildingWarehouseLayout("E7-E8", coils);
  assert.equal(layout.stats.totalCoils, 3);
  assert.equal(layout.occupiedSlots.length, 3);
  assert.deepEqual(
    layout.occupiedSlots.map((s) => s.coil?.batch).sort(),
    ["B10001", "B10002", "B10003"]
  );
});
