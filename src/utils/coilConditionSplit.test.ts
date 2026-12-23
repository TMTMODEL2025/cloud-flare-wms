import test from "node:test";
import assert from "node:assert/strict";
import {
  splitConditionTextByStorage,
  countSplitStorageConditions,
  pairRowsByStorage,
  buildStorageDisplayLayout,
} from "./coilConditionSplit";

test("classifies Storage E condition text variants accurately", () => {
  assert.deepEqual(splitConditionTextByStorage("E7"), {
    storageE: "E7",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("E8 หยิบก่อนม้วนเก่า"), {
    storageE: "E8 หยิบก่อนม้วนเก่า",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("E7สยามอินเตอร์แม็กเนท"), {
    storageE: "E7สยามอินเตอร์แม็กเนท",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("E7 $STOCK8"), {
    storageE: "E7 $STOCK8",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("e7 $GCS AC26120075"), {
    storageE: "e7 $GCS AC26120075",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("Storage E - Zone 7"), {
    storageE: "Storage E - Zone 7",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("คลัง E7"), {
    storageE: "คลัง E7",
    storageH: "",
    other: "",
  });
});

test("classifies Storage H condition text variants accurately", () => {
  assert.deepEqual(splitConditionTextByStorage("H7"), {
    storageE: "",
    storageH: "H7",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("H8 $วิศวกิจ ตัด 21/12"), {
    storageE: "",
    storageH: "H8 $วิศวกิจ ตัด 21/12",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("H8 หยิบก่อนม้วนเก่า$ตัด 21/12"), {
    storageE: "",
    storageH: "H8 หยิบก่อนม้วนเก่า$ตัด 21/12",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("H7 $SSG/26110021"), {
    storageE: "",
    storageH: "H7 $SSG/26110021",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("H7 $ตัด 21/12 บ."), {
    storageE: "",
    storageH: "H7 $ตัด 21/12 บ.",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("Storage H8"), {
    storageE: "",
    storageH: "Storage H8",
    other: "",
  });
});

test("handles empty, dash, non-E/H words, and compound strings safely", () => {
  assert.deepEqual(splitConditionTextByStorage(""), {
    storageE: "",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("-"), {
    storageE: "",
    storageH: "",
    other: "",
  });
  assert.deepEqual(splitConditionTextByStorage("EXPORT 2026"), {
    storageE: "",
    storageH: "",
    other: "EXPORT 2026",
  });
  assert.deepEqual(splitConditionTextByStorage("HOLD QC"), {
    storageE: "",
    storageH: "",
    other: "HOLD QC",
  });
  assert.deepEqual(splitConditionTextByStorage("CL05 -กรอกลับตามแผนผลิต"), {
    storageE: "",
    storageH: "",
    other: "CL05 -กรอกลับตามแผนผลิต",
  });
  assert.deepEqual(splitConditionTextByStorage("E7 $STOCK8 | H7 $SSG/26110021"), {
    storageE: "E7 $STOCK8",
    storageH: "H7 $SSG/26110021",
    other: "",
  });
});

test("counts Storage E, Storage H, and other rows accurately", () => {
  const result = countSplitStorageConditions([
    "E7",
    "E8 หยิบก่อนม้วนเก่า",
    "H7",
    "H8 $ตัด 21/12",
    "H7 $SSG/26110021",
    "CL05 -กรอ",
    "-",
  ]);
  assert.deepEqual(result, {
    storageECount: 2,
    storageHCount: 3,
    otherCount: 1,
  });
});

test("pairs Storage E and Storage H rows side-by-side without duplicating or dropping", () => {
  const rows = [
    { batch: "E1", conditionText: "E7 $STOCK8" },
    { batch: "H1", conditionText: "H7" },
    { batch: "E2", conditionText: "E8 หยิบก่อนม้วนเก่า" },
    { batch: "E3", conditionText: "E7" },
    { batch: "O1", conditionText: "CL05 -กรอ" },
    { batch: "C1", conditionText: "E7 | H7" },
  ];
  const paired = pairRowsByStorage(rows);
  assert.deepEqual(
    paired.storageERows.map((r) => r.batch),
    ["E1", "E2", "E3", "C1"]
  );
  assert.deepEqual(
    paired.storageHRows.map((r) => r.batch),
    ["H1"]
  );
  assert.deepEqual(
    paired.otherRows.map((r) => r.batch),
    ["O1"]
  );
  assert.equal(paired.rowCount, 4);
});

test("returns zero rowCount when only empty or other rows are passed", () => {
  const paired = pairRowsByStorage([{ batch: "X1", conditionText: "-" }]);
  assert.equal(paired.storageERows.length, 0);
  assert.equal(paired.storageHRows.length, 0);
  assert.equal(paired.otherRows.length, 1);
  assert.equal(paired.rowCount, 0);
});

test("buildStorageDisplayLayout keeps left=E and right=H when both storages have rows", () => {
  const paired = pairRowsByStorage([
    { batch: "E1", conditionText: "E7" },
    { batch: "H1", conditionText: "H8" },
    { batch: "E2", conditionText: "E8" },
  ]);
  const layout = buildStorageDisplayLayout(paired);
  assert.equal(layout.mode, "both");
  assert.equal(layout.leftColumn?.storage, "E");
  assert.equal(layout.leftColumn?.label, "Storage E (2)");
  assert.deepEqual(layout.leftColumn?.rows.map((r) => r.batch), ["E1", "E2"]);
  assert.equal(layout.rightColumn?.storage, "H");
  assert.equal(layout.rightColumn?.label, "Storage H (1)");
  assert.deepEqual(layout.rightColumn?.rows.map((r) => r.batch), ["H1"]);
  assert.equal(layout.rowCount, 2);
});

test("buildStorageDisplayLayout balances single Storage E with 3 items across left and right", () => {
  const paired = pairRowsByStorage([
    { batch: "E1", conditionText: "E7" },
    { batch: "E2", conditionText: "E8" },
    { batch: "E3", conditionText: "E7" },
  ]);
  const layout = buildStorageDisplayLayout(paired);
  assert.equal(layout.mode, "single_balanced");
  assert.equal(layout.leftColumn?.storage, "E");
  assert.equal(layout.leftColumn?.label, "Storage E (1–2 / 3)");
  assert.deepEqual(layout.leftColumn?.rows.map((r) => r.batch), ["E1", "E2"]);
  assert.equal(layout.rightColumn?.storage, "E");
  assert.equal(layout.rightColumn?.label, "Storage E (3 / 3)");
  assert.deepEqual(layout.rightColumn?.rows.map((r) => r.batch), ["E3"]);
  assert.equal(layout.rowCount, 2);
});

test("buildStorageDisplayLayout balances single Storage H with 4 items evenly", () => {
  const paired = pairRowsByStorage([
    { batch: "H1", conditionText: "H7" },
    { batch: "H2", conditionText: "H7" },
    { batch: "H3", conditionText: "H8" },
    { batch: "H4", conditionText: "H8" },
  ]);
  const layout = buildStorageDisplayLayout(paired);
  assert.equal(layout.mode, "single_balanced");
  assert.equal(layout.leftColumn?.storage, "H");
  assert.equal(layout.leftColumn?.label, "Storage H (1–2 / 4)");
  assert.equal(layout.rightColumn?.storage, "H");
  assert.equal(layout.rightColumn?.label, "Storage H (3–4 / 4)");
  assert.equal(layout.rowCount, 2);
});

test("buildStorageDisplayLayout uses single clean column when only 1 coil exists in 1 storage", () => {
  const paired = pairRowsByStorage([{ batch: "E1", conditionText: "E8 หยิบก่อนม้วนเก่า" }]);
  const layout = buildStorageDisplayLayout(paired);
  assert.equal(layout.mode, "single_one_col");
  assert.equal(layout.leftColumn?.storage, "E");
  assert.equal(layout.leftColumn?.label, "Storage E (1)");
  assert.equal(layout.rightColumn, null);
  assert.equal(layout.rowCount, 1);
});

test("buildStorageDisplayLayout returns none mode when only otherRows exist", () => {
  const paired = pairRowsByStorage([{ batch: "X1", conditionText: "HOLD QC" }]);
  const layout = buildStorageDisplayLayout(paired);
  assert.equal(layout.mode, "none");
  assert.equal(layout.leftColumn, null);
  assert.equal(layout.rightColumn, null);
  assert.equal(layout.otherRows.length, 1);
});

