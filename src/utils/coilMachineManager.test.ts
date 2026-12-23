import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_COIL_MACHINES,
  addCoilMachineToList,
  buildCoilMachineCategories,
  normalizeCoilMachineName,
  removeCoilMachineFromList,
  renameCoilMachineInList,
  sanitizeCoilMachineList,
} from "./coilMachineManager";

test("normalizeCoilMachineName trims, uppercases, and strips control chars", () => {
  assert.equal(normalizeCoilMachineName("  cl07\u200B  "), "CL07");
  assert.equal(normalizeCoilMachineName("slit  01"), "SLIT 01");
  assert.equal(normalizeCoilMachineName("   "), "");
});

test("addCoilMachineToList adds new machines and rejects empty or duplicate names", () => {
  const base = [...DEFAULT_COIL_MACHINES];
  const emptyRes = addCoilMachineToList(base, "   ");
  assert.equal(emptyRes.error, "empty");
  assert.equal(emptyRes.nextList.length, base.length);

  const dupRes = addCoilMachineToList(base, "cl01");
  assert.equal(dupRes.error, "duplicate");
  assert.equal(dupRes.nextList.length, base.length);

  const okRes = addCoilMachineToList(base, "cl07");
  assert.equal(okRes.error, undefined);
  assert.equal(okRes.added, "CL07");
  assert.equal(okRes.nextList.length, base.length + 1);
  assert.equal(okRes.nextList[okRes.nextList.length - 1], "CL07");
});

test("removeCoilMachineFromList removes any machine but enforces at least 1 remaining", () => {
  const res1 = removeCoilMachineFromList(["CL01", "SM01"], "CL01");
  assert.equal(res1.error, undefined);
  assert.equal(res1.removed, "CL01");
  assert.deepEqual(res1.nextList, ["SM01"]);

  const resMin = removeCoilMachineFromList(["SM01"], "SM01");
  assert.equal(resMin.error, "min_one");
  assert.deepEqual(resMin.nextList, ["SM01"]);

  const resMissing = removeCoilMachineFromList(["CL01", "SM01"], "XX99");
  assert.equal(resMissing.error, "not_found");
});

test("buildCoilMachineCategories dynamically reflects CL, SM, and OTHER custom machines", () => {
  const catsDefault = buildCoilMachineCategories([...DEFAULT_COIL_MACHINES], true);
  assert.deepEqual(
    catsDefault.map((c) => c.id),
    ["ALL", "CL", "SM"]
  );
  assert.equal(catsDefault[0].label, "ทั้งหมด (10 เครื่อง)");

  const catsWithOther = buildCoilMachineCategories(
    [...DEFAULT_COIL_MACHINES, "CUT01", "SL99"],
    true
  );
  assert.deepEqual(
    catsWithOther.map((c) => c.id),
    ["ALL", "CL", "SM", "OTHER"]
  );
  assert.deepEqual(catsWithOther[3].machines, ["CUT01", "SL99"]);
});

test("sanitizeCoilMachineList deduplicates and falls back to defaults if empty", () => {
  assert.deepEqual(sanitizeCoilMachineList(["cl01", "CL01", " sm02 "]), [
    "CL01",
    "SM02",
  ]);
  assert.deepEqual(sanitizeCoilMachineList([]), [...DEFAULT_COIL_MACHINES]);
});

test("renameCoilMachineInList renames in-place and rejects empty, unchanged, duplicate, or missing", () => {
  const base = ["CL01", "CL02", "SM01"];

  assert.equal(renameCoilMachineInList(base, "CL01", "   ").error, "empty");
  assert.equal(renameCoilMachineInList(base, "CL01", "cl01").error, "unchanged");
  assert.equal(renameCoilMachineInList(base, "CL01", "sm01").error, "duplicate");
  assert.equal(renameCoilMachineInList(base, "XX99", "CL09").error, "not_found");

  const ok = renameCoilMachineInList(base, "CL02", "  cl07 ");
  assert.equal(ok.error, undefined);
  assert.equal(ok.renamedFrom, "CL02");
  assert.equal(ok.renamedTo, "CL07");
  assert.deepEqual(ok.nextList, ["CL01", "CL07", "SM01"]);
});
