import test from "node:test";
import assert from "node:assert/strict";
import { CoilStockRecord } from "../services/coilDataService";
import {
  MACHINE_FRONT_STAGING_SPOTS,
  PYRAMID_LEVELS_TOP_DOWN,
  buildRelocateLocationCode,
  computeRelocateOccupancyCounts,
  evaluateRelocatePickerRow,
  getRowsForBuildingGroup,
  isMachineFrontStagingLocation,
  normalizeMachineFrontStagingLocation,
} from "./coilRelocatePicker.ts";
import {
  hasAssignedWarehouseLocation,
  validateCoilPlacementLocation,
} from "../components/coil3d/coilWarehouseLayout.ts";

function makeCoil(
  batch: string,
  location: string,
  status: CoilStockRecord["status"] = "available"
): CoilStockRecord {
  return {
    id: batch,
    batch,
    coilNo: `C-${batch}`,
    grade: "SS400",
    certThickness: "2.0",
    width: "1219",
    weightKg: 10000,
    initialWeightKg: 10000,
    manufacturer: "TMT",
    location,
    status,
    scanTimestamp: "2026-01-01 08:00:00",
    updatedAt: "2026-01-01 08:00:00",
  };
}

test("evaluateRelocatePickerRow lists available Level 1 slots and locks Level 2 until 2 adjacent base coils exist", () => {
  const coils = [makeCoil("B001", "E7/1/1/1")];
  const info = evaluateRelocatePickerRow("E7", 1, coils, [], 6);

  assert.deepEqual(PYRAMID_LEVELS_TOP_DOWN, [4, 3, 2, 1]);
  assert.equal(info.levelSlots[1].length, 6);
  assert.equal(info.levelSlots[1][0].state, "occupied");
  assert.equal(info.levelSlots[1][0].occupiedBatch, "B001");
  assert.equal(info.levelSlots[1][0].occupiedGrade, "SS400");
  assert.equal(info.levelSlots[1][1].state, "available");
  assert.equal(info.levelSlots[1][1].locationCode, "E7/1/1/2");
  assert.deepEqual(info.availableLevels, [1]);
  assert.equal(info.totalAvailableSlots, 5);
  assert.equal(info.totalOccupiedSlots, 1);

  // Level 2 has 5 slots, all unsupported because only L1 seq 1 exists
  assert.equal(info.levelSlots[2].length, 5);
  assert.ok(info.levelSlots[2].every((s) => s.state === "unsupported"));
});

test("evaluateRelocatePickerRow unlocks Level 2 seq 1 when L1 seq 1 and seq 2 are occupied", () => {
  const coils = [makeCoil("B001", "E7/2/1/1"), makeCoil("B002", "E7/2/1/2")];
  const info = evaluateRelocatePickerRow("E7", 2, coils, [], 6);

  assert.equal(info.levelSlots[2][0].state, "available");
  assert.equal(info.levelSlots[2][0].locationCode, "E7/2/2/1");
  assert.equal(info.levelSlots[2][0].level, 2);
  assert.equal(info.levelSlots[2][1].state, "unsupported");
  assert.deepEqual(info.availableLevels, [1, 2]);
  assert.equal(info.totalAvailableSlots, 5); // 4 open on L1 + 1 open on L2
  assert.equal(info.totalOccupiedSlots, 2);
});

test("evaluateRelocatePickerRow excludes coils currently being moved from base support", () => {
  const coils = [makeCoil("B001", "H9/3/1/1"), makeCoil("B002", "H9/3/1/2")];
  // Moving B002 away means L1 seq 2 becomes available and L2 seq 1 loses support
  const info = evaluateRelocatePickerRow("H9", 3, coils, ["B002"], 6);

  assert.equal(info.levelSlots[1][0].state, "occupied");
  assert.equal(info.levelSlots[1][0].occupiedBatch, "B001");
  assert.equal(info.levelSlots[1][1].state, "available");
  assert.equal(info.levelSlots[1][1].occupiedBatch, undefined);
  assert.equal(info.levelSlots[2][0].state, "unsupported");
  assert.deepEqual(info.availableLevels, [1]);
  assert.equal(info.totalOccupiedSlots, 1);
});

test("computeRelocateOccupancyCounts & buildRelocateLocationCode work across building groups", () => {
  const coils = [
    makeCoil("B001", "E7/1/1/1"),
    makeCoil("B002", "E7/1/1/2"),
    makeCoil("B003", "H7/2/1/1"),
    makeCoil("B004", "05/4/1/1", "issued"), // issued excluded
  ];
  const counts = computeRelocateOccupancyCounts(coils, ["B001"]);
  assert.equal(counts.byGroup["E7-E8"], 1);
  assert.equal(counts.byDoor["E7"], 1);
  assert.equal(counts.byDoorRow["E7::1"], 1);
  assert.equal(counts.byGroup["H7"], 1);
  assert.equal(counts.byGroup["05"], undefined);

  assert.equal(getRowsForBuildingGroup("E7-E8").length, 8);
  assert.equal(getRowsForBuildingGroup("H9-H10").length, 8);
  assert.equal(buildRelocateLocationCode("E7", 2, 3, 1), "E7/2/3/1");
  assert.equal(buildRelocateLocationCode("E7", 2, null, 1), "");
});

test("Machine-Front Staging Storage includes all 10 spots (CL03–06, SM01–04, ถนน E, ถนน H), validates cleanly, and never pollutes building counts", () => {
  assert.equal(MACHINE_FRONT_STAGING_SPOTS.length, 10);
  const ids = MACHINE_FRONT_STAGING_SPOTS.map((s) => s.id);
  assert.deepEqual(ids, [
    "CL03",
    "CL04",
    "CL05",
    "CL06",
    "SM01",
    "SM02",
    "SM03",
    "SM04",
    "ROAD_E",
    "ROAD_H",
  ]);

  // Alias normalization
  assert.equal(normalizeMachineFrontStagingLocation("CL03"), "หน้าเครื่อง CL03");
  assert.equal(normalizeMachineFrontStagingLocation("ฝากวางหน้าเครื่อง CL06"), "หน้าเครื่อง CL06");
  assert.equal(normalizeMachineFrontStagingLocation("sm01"), "หน้าเครื่อง SM01");
  assert.equal(normalizeMachineFrontStagingLocation("ถนนE"), "ถนน E");
  assert.equal(normalizeMachineFrontStagingLocation("ROAD H"), "ถนน H");
  assert.equal(normalizeMachineFrontStagingLocation("E7/1/1/1"), null);

  for (const spot of MACHINE_FRONT_STAGING_SPOTS) {
    assert.equal(isMachineFrontStagingLocation(spot.code), true);
    assert.equal(hasAssignedWarehouseLocation(spot.code), true);
    const val = validateCoilPlacementLocation(spot.code, []);
    assert.equal(val.valid, true);
    assert.equal(val.recommendedLocation, spot.code);
  }

  // Separate occupancy tracking without distorting E7-E8 building counts
  const coils = [
    makeCoil("B001", "E7/1/1/1"),
    makeCoil("B002", "หน้าเครื่อง CL03"),
    makeCoil("B003", "หน้าเครื่อง SM02"),
    makeCoil("B004", "ถนน E"),
    makeCoil("B005", "ถนน H", "issued"), // issued excluded
  ];
  const counts = computeRelocateOccupancyCounts(coils, []);
  assert.equal(counts.byGroup["E7-E8"], 1);
  assert.equal(counts.byDoor["E7"], 1);
  assert.equal(counts.stagingTotal, 3);
  assert.equal(counts.byStagingSpot["หน้าเครื่อง CL03"], 1);
  assert.equal(counts.byStagingSpot["หน้าเครื่อง SM02"], 1);
  assert.equal(counts.byStagingSpot["ถนน E"], 1);
  assert.equal(counts.byStagingSpot["ถนน H"], undefined);
});
