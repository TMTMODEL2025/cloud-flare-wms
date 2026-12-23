import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRelocateQuery,
  filterRelocateCoils,
  findRelocateAutoSelectMatch,
  hasSelectedRelocateBatches,
} from "./coilRelocateFilter";

const SAMPLE_COILS = [
  { id: "1", batch: "031D140967", coilNo: "C1001" },
  { id: "2", batch: "031D141936", coilNo: "C1002" },
  { id: "3", batch: "031D142878", coilNo: "C1003" },
  { id: "4", batch: "011P070564", coilNo: "C2004" },
  { id: "5", batch: "031D1419", coilNo: "C9999" },
];

test("normalizeRelocateQuery strips control chars and uppercases", () => {
  assert.equal(normalizeRelocateQuery("  031d1419\r\n\u200B "), "031D1419");
  assert.equal(normalizeRelocateQuery(""), "");
});

test("filterRelocateCoils returns all coils when query is blank", () => {
  const res = filterRelocateCoils(SAMPLE_COILS, "   ");
  assert.equal(res.length, SAMPLE_COILS.length);
  assert.deepEqual(
    res.map((c) => c.id),
    ["1", "2", "3", "4", "5"]
  );
});

test("filterRelocateCoils supports partial match and prioritizes exact match", () => {
  const res = filterRelocateCoils(SAMPLE_COILS, "031d1419");
  assert.deepEqual(
    res.map((c) => c.batch),
    ["031D1419", "031D141936"]
  );
});

test("filterRelocateCoils matches by coilNo as well as batch", () => {
  const res = filterRelocateCoils(SAMPLE_COILS, "c200");
  assert.deepEqual(
    res.map((c) => c.batch),
    ["011P070564"]
  );
});

test("findRelocateAutoSelectMatch auto-selects exact or unique partial match only", () => {
  // Exact match even when partial matches also exist
  const mixed = filterRelocateCoils(SAMPLE_COILS, "031D1419");
  assert.equal(findRelocateAutoSelectMatch(mixed, "031D1419")?.batch, "031D1419");

  // Single partial match
  const uniquePartial = filterRelocateCoils(SAMPLE_COILS, "07056");
  assert.equal(findRelocateAutoSelectMatch(uniquePartial, "07056")?.batch, "011P070564");

  // Ambiguous partial matches (>1 with no exact)
  const ambiguous = filterRelocateCoils(SAMPLE_COILS, "031D14");
  assert.equal(findRelocateAutoSelectMatch(ambiguous, "031D14"), null);

  // Zero matches
  const empty = filterRelocateCoils(SAMPLE_COILS, "ZZZZZZ");
  assert.equal(findRelocateAutoSelectMatch(empty, "ZZZZZZ"), null);
});

test("hasSelectedRelocateBatches enforces at least one batch before picking target", () => {
  assert.equal(hasSelectedRelocateBatches([]), false);
  assert.equal(hasSelectedRelocateBatches(["031D140967"]), true);
});
