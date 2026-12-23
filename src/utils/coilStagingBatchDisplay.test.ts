import test from "node:test";
import assert from "node:assert/strict";
import { formatStagingBatchNoDisplay } from "./coilStagingBatchDisplay";

test("keeps actual Batch number for plan-specified orders even when confirmed", () => {
  const res = formatStagingBatchNoDisplay({
    hasSpecifiedPlanBatch: true,
    planBatchDisplay: "031D140967",
    batchTooltip: "031D140967",
    selectedOrConfirmedCount: 1,
    plannedQty: 1,
  });
  assert.equal(res.text, "031D140967");
  assert.equal(res.isCountSummary, false);
});

test("shows N Batch summary for non-plan orders once selected/confirmed meets plannedQty", () => {
  const res = formatStagingBatchNoDisplay({
    hasSpecifiedPlanBatch: false,
    planBatchDisplay: "031D141936, 031D142878",
    batchTooltip: "031D141936, 031D142878",
    selectedOrConfirmedCount: 2,
    plannedQty: 2,
  });
  assert.equal(res.text, "2 Batch");
  assert.equal(res.isCountSummary, true);
  assert.equal(res.tooltip, "031D141936, 031D142878");
});

test("shows count summary when selected/confirmed exceeds plannedQty", () => {
  const res = formatStagingBatchNoDisplay({
    hasSpecifiedPlanBatch: false,
    planBatchDisplay: "B1, B2 +1",
    batchTooltip: "B1, B2, B3",
    selectedOrConfirmedCount: 3,
    plannedQty: 2,
  });
  assert.equal(res.text, "3 Batch");
  assert.equal(res.isCountSummary, true);
  assert.equal(res.tooltip, "B1, B2, B3");
});

test("keeps raw display when non-plan order is still below plannedQty", () => {
  const res = formatStagingBatchNoDisplay({
    hasSpecifiedPlanBatch: false,
    planBatchDisplay: "-",
    selectedOrConfirmedCount: 1,
    plannedQty: 2,
  });
  assert.equal(res.text, "-");
  assert.equal(res.isCountSummary, false);
});
