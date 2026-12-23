import test from "node:test";
import assert from "node:assert/strict";
import { validateFloorBatchSelection } from "./coilFloorValidation";

test("blocks confirmation when fewer batches than planned qty are selected", () => {
  assert.deepEqual(validateFloorBatchSelection(0, 2), {
    isValid: false,
    selectedCount: 0,
    plannedQty: 2,
    missingCount: 2,
    overCount: 0,
  });
  assert.deepEqual(validateFloorBatchSelection(1, 3), {
    isValid: false,
    selectedCount: 1,
    plannedQty: 3,
    missingCount: 2,
    overCount: 0,
  });
});

test("allows confirmation when selected count equals planned qty", () => {
  assert.deepEqual(validateFloorBatchSelection(2, 2), {
    isValid: true,
    selectedCount: 2,
    plannedQty: 2,
    missingCount: 0,
    overCount: 0,
  });
});

test("allows confirmation when selected count exceeds planned qty", () => {
  assert.deepEqual(validateFloorBatchSelection(4, 2), {
    isValid: true,
    selectedCount: 4,
    plannedQty: 2,
    missingCount: 0,
    overCount: 2,
  });
});

test("handles zero or missing planned qty gracefully", () => {
  assert.deepEqual(validateFloorBatchSelection(0, 0), {
    isValid: true,
    selectedCount: 0,
    plannedQty: 0,
    missingCount: 0,
    overCount: 0,
  });
});
