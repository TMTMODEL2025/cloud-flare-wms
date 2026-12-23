import test from "node:test";
import assert from "node:assert/strict";
import {
  OVERFLOW_ROW_ID,
  isOverflowRowId,
  isOverflowLocationId,
  formatOverflowSkidId,
  getNextOverflowSkidNumber,
  parseSlitWarehouseLocation,
  computeBuildingSpaceMetrics,
  computeAllBuildingsSpaceSummary,
} from "./slitOverflowManager";

test("parseSlitWarehouseLocation parses overflow barcodes like H-OV01, H3-OV01, E10-OV2 cleanly without stripping O", () => {
  assert.deepEqual(parseSlitWarehouseLocation("H-OV01"), {
    bId: "H",
    rId: OVERFLOW_ROW_ID,
    bNo: "01",
    basketId: "H-OV01",
    isOverflow: true,
  });

  assert.deepEqual(parseSlitWarehouseLocation("H3-OV01"), {
    bId: "H",
    rId: OVERFLOW_ROW_ID,
    bNo: "01",
    basketId: "H-OV01",
    isOverflow: true,
  });

  assert.deepEqual(parseSlitWarehouseLocation("อาคาร E10-OV2"), {
    bId: "E10",
    rId: OVERFLOW_ROW_ID,
    bNo: "02",
    basketId: "E10-OV02",
    isOverflow: true,
  });

  assert.deepEqual(parseSlitWarehouseLocation("F/OV12"), {
    bId: "F",
    rId: OVERFLOW_ROW_ID,
    bNo: "12",
    basketId: "F-OV12",
    isOverflow: true,
  });

  assert.equal(isOverflowLocationId("I-OV03"), true);
  assert.equal(isOverflowRowId("ov"), true);
});

test("parseSlitWarehouseLocation preserves normal SAP locations including O-prefix like H/OE10 and F/OC13", () => {
  assert.deepEqual(parseSlitWarehouseLocation("H/OE10"), {
    bId: "H",
    rId: "E",
    bNo: "10",
    basketId: "H-E10",
    isOverflow: false,
  });

  assert.deepEqual(parseSlitWarehouseLocation("F/OC13"), {
    bId: "F",
    rId: "C",
    bNo: "13",
    basketId: "F-C13",
    isOverflow: false,
  });

  assert.deepEqual(parseSlitWarehouseLocation("E9-B04"), {
    bId: "E9",
    rId: "B",
    bNo: "04",
    basketId: "E9-B04",
    isOverflow: false,
  });

  assert.equal(isOverflowLocationId("H-A01"), false);
});

test("formatOverflowSkidId and getNextOverflowSkidNumber generate sequential shop-floor barcodes", () => {
  assert.equal(formatOverflowSkidId("H", 1), "H-OV01");
  assert.equal(formatOverflowSkidId("E10", "7"), "E10-OV07");
  assert.equal(formatOverflowSkidId("F", 15), "F-OV15");

  assert.equal(getNextOverflowSkidNumber([]), 1);
  assert.equal(getNextOverflowSkidNumber(["H-OV01", "H-OV02"]), 3);
  assert.equal(getNextOverflowSkidNumber(["H-OV01", "H-OV05"]), 6);
});

test("computeBuildingSpaceMetrics excludes overflow skids from permanent basket capacity while counting overflow weight", () => {
  const metrics = computeBuildingSpaceMetrics(
    [
      {
        rowId: "A",
        baskets: [
          { id: "H-A01", status: "occupied", coils: [{ weightKg: 1500 }] },
          { id: "H-A02", status: "available", coils: [] },
        ],
      },
      {
        rowId: "OV",
        baskets: [
          { id: "H-OV01", status: "occupied", coils: [{ weightKg: 1200 }, { weightKg: 800 }] },
          { id: "H-OV02", status: "available", coils: [] },
        ],
      },
    ],
    3 // 3 tons permanent capacity
  );

  // Permanent baskets: only A01, A02 (NOT OV01, OV02)
  assert.equal(metrics.totalBaskets, 2);
  assert.equal(metrics.usedBaskets, 1);
  assert.equal(metrics.percent, 50);
  assert.equal(metrics.standardWeightTons, 1.5);

  // Overflow skids
  assert.equal(metrics.overflowSkidsTotal, 2);
  assert.equal(metrics.overflowSkidsUsed, 1);
  assert.equal(metrics.overflowSkidsEmpty, 1);
  assert.equal(metrics.overflowCoils, 2);
  assert.equal(metrics.overflowWeightTons, 2);

  // Total weight (3.5 tons) exceeds 3 tons permanent capacity by 0.5 tons
  assert.equal(metrics.totalCoils, 3);
  assert.equal(metrics.usedSpaceTons, 3.5);
  assert.equal(metrics.remainingSpaceTons, -0.5);
  assert.equal(metrics.overCapacityTons, 0.5);
  assert.equal(metrics.spaceUsagePercent, 117);
});

test("computeAllBuildingsSpaceSummary aggregates overflow totals across all buildings", () => {
  const bH = computeBuildingSpaceMetrics(
    [
      { rowId: "A", baskets: [{ id: "H-A01", status: "occupied", coils: [{ weightKg: 2000 }] }] },
      { rowId: "OV", baskets: [{ id: "H-OV01", status: "occupied", coils: [{ weightKg: 1500 }] }] },
    ],
    3
  );
  const bF = computeBuildingSpaceMetrics(
    [{ rowId: "A", baskets: [{ id: "F-A01", status: "available", coils: [] }] }],
    4
  );

  const summary = computeAllBuildingsSpaceSummary([bH, bF]);
  assert.equal(summary.totalBaskets, 2);
  assert.equal(summary.totalUsedBaskets, 1);
  assert.equal(summary.totalMaxCapacityTons, 7);
  assert.equal(summary.totalUsedSpaceTons, 3.5);
  assert.equal(summary.totalOverflowSkids, 1);
  assert.equal(summary.totalOverflowUsedSkids, 1);
  assert.equal(summary.totalOverflowCoils, 1);
  assert.equal(summary.totalOverflowWeightTons, 1.5);
  assert.equal(summary.buildingsWithOverflowCount, 1);
});
