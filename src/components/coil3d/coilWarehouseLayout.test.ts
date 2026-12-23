import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBuildingWarehouseLayout,
  getRowWorldX,
  DOOR_GAP_X,
  ROW_SPACING_X,
} from "./coilWarehouseLayout.ts";

test("Bay E7-E8 Door E7 rows run from inside (center aisle) outward toward Door E7 (-X)", () => {
  const rowCount = 8;
  const e7R1 = getRowWorldX({
    groupId: "E7-E8",
    door: "E7",
    doorIdx: 0,
    isDualDoor: true,
    row: 1,
    rowCount,
  });
  const e7R8 = getRowWorldX({
    groupId: "E7-E8",
    door: "E7",
    doorIdx: 0,
    isDualDoor: true,
    row: 8,
    rowCount,
  });
  const e8R1 = getRowWorldX({
    groupId: "E7-E8",
    door: "E8",
    doorIdx: 1,
    isDualDoor: true,
    row: 1,
    rowCount,
  });
  const e8R8 = getRowWorldX({
    groupId: "E7-E8",
    door: "E8",
    doorIdx: 1,
    isDualDoor: true,
    row: 8,
    rowCount,
  });

  // E7 R1 is closest to center (inside), mirroring E8 R1 across x = 0
  assert.ok(Math.abs(e7R1 + e8R1) < 1e-9);
  assert.ok(Math.abs(e7R1 - (-DOOR_GAP_X / 2 - ROW_SPACING_X / 2)) < 1e-9);
  // E7 R8 is closest to Door E7 (far left -X), mirroring E8 R8 across x = 0
  assert.ok(Math.abs(e7R8 + e8R8) < 1e-9);
  assert.ok(e7R8 < e7R1);
  // E8 still runs from inside (R1) outward toward Door E8 (+X)
  assert.ok(e8R1 < e8R8);
});

test("buildBuildingWarehouseLayout places E7/1 coil at inside row and E7/8 coil near Door E7", () => {
  const layout = buildBuildingWarehouseLayout("E7-E8", []);
  const e7r1 = layout.slots.find((s) => s.door === "E7" && s.row === 1 && s.slotIndex === 1);
  const e7r8 = layout.slots.find((s) => s.door === "E7" && s.row === 8 && s.slotIndex === 1);
  const e8r1 = layout.slots.find((s) => s.door === "E8" && s.row === 1 && s.slotIndex === 1);
  const e8r8 = layout.slots.find((s) => s.door === "E8" && s.row === 8 && s.slotIndex === 1);

  assert.ok(e7r1 && e7r8 && e8r1 && e8r8);
  // E7 R1 is next to center (x closest to 0 from left), E7 R8 is farthest left next to Door E7
  assert.ok(e7r8.x < e7r1.x && e7r1.x < 0);
  // Symmetric with E8
  assert.ok(Math.abs(e7r1.x + e8r1.x) < 1e-9);
  assert.ok(Math.abs(e7r8.x + e8r8.x) < 1e-9);
});

test("Bay H9-H10 Door H9 rows run from inside (center aisle) outward (-X), mirroring H10", () => {
  const layout = buildBuildingWarehouseLayout("H9-H10", []);
  const h9r1 = layout.slots.find((s) => s.door === "H9" && s.row === 1 && s.slotIndex === 1);
  const h9r8 = layout.slots.find((s) => s.door === "H9" && s.row === 8 && s.slotIndex === 1);
  const h10r1 = layout.slots.find((s) => s.door === "H10" && s.row === 1 && s.slotIndex === 1);
  const h10r8 = layout.slots.find((s) => s.door === "H10" && s.row === 8 && s.slotIndex === 1);

  assert.ok(h9r1 && h9r8 && h10r1 && h10r8);
  assert.ok(h9r8.x < h9r1.x && h9r1.x < 0);
  assert.ok(Math.abs(h9r1.x + h10r1.x) < 1e-9);
  assert.ok(Math.abs(h9r8.x + h10r8.x) < 1e-9);
});

test("Building H7 rows run from inside (+X) leftward toward Door H7 (-X)", () => {
  const layout = buildBuildingWarehouseLayout("H7", []);
  const h7r1 = layout.slots.find((s) => s.door === "H7" && s.row === 1 && s.slotIndex === 1);
  const h7r10 = layout.slots.find((s) => s.door === "H7" && s.row === 10 && s.slotIndex === 1);

  assert.ok(h7r1 && h7r10);
  // R1 is inside (+X), R10 is next to Door H7 (-X)
  assert.ok(h7r1.x > 0 && h7r10.x < 0);
  assert.ok(Math.abs(h7r1.x + h7r10.x) < 1e-9);
});

test("Other bays (05, 21) retain standard left-to-right row order", () => {
  const b05r1 = getRowWorldX({
    groupId: "05",
    door: "05",
    doorIdx: 0,
    isDualDoor: false,
    row: 1,
    rowCount: 10,
  });
  const b05r10 = getRowWorldX({
    groupId: "05",
    door: "05",
    doorIdx: 0,
    isDualDoor: false,
    row: 10,
    rowCount: 10,
  });
  assert.ok(b05r1 < b05r10);
});
