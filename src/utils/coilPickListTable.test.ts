import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOfficeConfirmedOrderPayload,
  buildPickListTableRow,
  computeNextPasteSequenceBase,
  getEffectiveFloorCandidateBatches,
  getPendingOfficeConfirmBatches,
  isOrderOfficeConfirmed,
  normalizeImportShiftWhStatus,
  resolveWhShiftInfo,
  sortCoilStagingOrdersByPasteOrder,
  summarizeOrdersByShift,
  toggleImportShiftWhStatus,
} from "./coilPickListTable";
import type { CoilStagingOrder } from "../services/coilDataService";

test("buildPickListTableRow maps a single locked-batch 13-column Excel order accurately", () => {
  const order: CoilStagingOrder = {
    id: "CSTG-1020176423",
    orderNo: "1020176423",
    machineId: "CL03",
    createdDate: "2026-12-16",
    createdAt: "08:00:00",
    status: "pending",
    plannedCoilQty: 1,
    items: [
      {
        id: "CSI-1",
        batch: "LEE0002176",
        coilNo: "C1",
        material: "4STLCOIL",
        thickness: "5",
        aiming: "5",
        width: "1,524",
        coilQty: 1,
        weightKg: 20775,
        plannedTotalWeightKg: 20775,
        manufacturer: "SSI",
        autoSkin: "Y",
        grade: "304 NO.1",
        customer: "ลีแอนด์สตีล",
        sourceLocation: "E7-R1",
        status: "pending",
        isPlanLockedBatch: true,
      },
    ],
    updatedAt: "2026-12-16T08:00:00Z",
  };

  const row = buildPickListTableRow(order);
  assert.equal(row.orderNo, "1020176423");
  assert.equal(row.machineId, "CL03");
  assert.equal(row.materialCode, "4STLCOIL");
  assert.equal(row.batchNoDisplay, "LEE0002176");
  assert.equal(row.certThickness, "5");
  assert.equal(row.aiming, "5");
  assert.equal(row.width, "1,524");
  assert.equal(row.qty, 1);
  assert.equal(row.weightKg, 20775);
  assert.equal(row.manufacturer, "SSI");
  assert.equal(row.autoSkin, "Y");
  assert.equal(row.grade, "304 NO.1");
  assert.equal(row.customer, "ลีแอนด์สตีล");
});

test("buildPickListTableRow handles multi-slot blank-batch order without multiplying plannedTotalWeightKg", () => {
  const baseItem = {
    batch: "",
    coilNo: "-",
    material: "1HC10000-0295L",
    thickness: "2.94",
    aiming: "3.00",
    width: "1530",
    coilQty: 3,
    weightKg: 20000,
    plannedTotalWeightKg: 60000,
    manufacturer: "SSI",
    autoSkin: "N",
    grade: "SS400",
    customer: "TMT",
    sourceLocation: "-",
    status: "pending" as const,
    isPlanLockedBatch: false,
  };

  const order: CoilStagingOrder = {
    id: "CSTG-1020999",
    orderNo: "1020999",
    machineId: "CL01",
    createdDate: "2026-12-16",
    createdAt: "08:00:00",
    status: "pending",
    plannedCoilQty: 3,
    items: [
      { ...baseItem, id: "S1" },
      { ...baseItem, id: "S2" },
      { ...baseItem, id: "S3" },
    ],
    updatedAt: "2026-12-16T08:00:00Z",
  };

  const row = buildPickListTableRow(order);
  assert.equal(row.batchNoDisplay, "-");
  assert.equal(row.qty, 3);
  assert.equal(row.weightKg, 60000);
});

test("buildPickListTableRow summarizes 3+ batches and sums distinct locked coil weights", () => {
  const order: CoilStagingOrder = {
    id: "CSTG-1020888",
    orderNo: "1020888",
    machineId: "SM01",
    createdDate: "2026-12-16",
    createdAt: "08:00:00",
    status: "in_progress",
    plannedCoilQty: 3,
    items: [
      {
        id: "A1",
        batch: "B001",
        coilNo: "C1",
        material: "MAT-A",
        thickness: "1.6",
        width: "1219",
        weightKg: 10000,
        grade: "SPCC",
        sourceLocation: "E1-R1",
        status: "staged",
        isPlanLockedBatch: true,
      },
      {
        id: "A2",
        batch: "B002",
        coilNo: "C2",
        material: "MAT-A",
        thickness: "1.6",
        width: "1219",
        weightKg: 11500,
        grade: "SPCC",
        sourceLocation: "E1-R2",
        status: "staged",
        isPlanLockedBatch: true,
      },
      {
        id: "A3",
        batch: "B003",
        coilNo: "C3",
        material: "MAT-A",
        thickness: "1.6",
        width: "1219",
        weightKg: 12000,
        grade: "SPCC",
        sourceLocation: "E1-R3",
        status: "pending",
        isPlanLockedBatch: true,
      },
    ],
    updatedAt: "2026-12-16T08:00:00Z",
  };

  const row = buildPickListTableRow(order);
  assert.equal(row.batchNoDisplay, "B001, B002 +1");
  assert.equal(row.batchNoTooltip, "B001, B002, B003");
  assert.equal(row.qty, 3);
  assert.equal(row.weightKg, 33500);
  assert.equal(row.aiming, "-");
  assert.equal(row.manufacturer, "-");
  assert.equal(row.autoSkin, "-");
  assert.equal(row.customer, "-");
});

test("buildOfficeConfirmedOrderPayload keeps ONLY Office-confirmed Batches and flags officeConfirmed", () => {
  const order: CoilStagingOrder = {
    id: "CSTG-1020176567",
    orderNo: "1020176567",
    machineId: "CL04",
    createdDate: "2026-12-16",
    createdAt: "08:00:00",
    status: "in_progress",
    plannedCoilQty: 2,
    sentToFloor: true,
    sentToFloorAt: "09:00:00",
    floorCandidateBatches: [
      { batch: "BATCH00001", weightKg: 15000, layout: "E1-A1", conditionText: "OK" },
      { batch: "BATCH00002", weightKg: 15200, layout: "E1-A2", conditionText: "OK" },
      { batch: "BATCH00003", weightKg: 14900, layout: "E1-A3", conditionText: "Scratch" },
      { batch: "BATCH00004", weightKg: 15100, layout: "E1-A4", conditionText: "OK" },
      { batch: "BATCH00005", weightKg: 15300, layout: "E1-A5", conditionText: "OK" },
    ],
    floorSelectedBatches: ["batch00002", "BATCH00004"],
    items: [
      {
        id: "CSI-1",
        batch: "BATCH00002",
        coilNo: "C2",
        material: "1HC10000-0295L",
        thickness: "2.94",
        aiming: "3.00",
        width: "1530",
        coilQty: 2,
        weightKg: 15200,
        plannedTotalWeightKg: 30000,
        manufacturer: "SSI",
        autoSkin: "N",
        grade: "SS400",
        customer: "TMT",
        sourceLocation: "E1-A2",
        status: "staged",
      },
      {
        id: "CSI-2",
        batch: "BATCH00004",
        coilNo: "C4",
        material: "1HC10000-0295L",
        thickness: "2.94",
        aiming: "3.00",
        width: "1530",
        coilQty: 2,
        weightKg: 15100,
        plannedTotalWeightKg: 30000,
        manufacturer: "SSI",
        autoSkin: "N",
        grade: "SS400",
        customer: "TMT",
        sourceLocation: "E1-A4",
        status: "issued",
      },
    ],
    updatedAt: "2026-12-16T09:10:00Z",
  };

  assert.equal(isOrderOfficeConfirmed(order), false);
  assert.deepEqual(getPendingOfficeConfirmBatches(order), ["BATCH00002", "BATCH00004"]);

  const confirmed = buildOfficeConfirmedOrderPayload(order, {
    timestamp: "10:15:30",
    confirmedBy: "Office Admin",
  });

  assert.ok(confirmed);
  assert.equal(confirmed.officeConfirmed, true);
  assert.equal(confirmed.officeConfirmedAt, "10:15:30");
  assert.equal(confirmed.officeConfirmedBy, "Office Admin");
  assert.deepEqual(confirmed.officeConfirmedBatches, ["BATCH00002", "BATCH00004"]);
  assert.deepEqual(confirmed.floorSelectedBatches, ["BATCH00002", "BATCH00004"]);
  assert.deepEqual(
    (confirmed.floorCandidateBatches || []).map((c) => c.batch),
    ["BATCH00002", "BATCH00004"]
  );
  assert.equal(confirmed.items.length, 2);
  assert.equal(confirmed.items[0].status, "staged");
  assert.equal(confirmed.items[1].status, "issued");
  assert.equal(isOrderOfficeConfirmed(confirmed), true);

  // Shop floor must ONLY see the 2 Office-confirmed Batches
  const floorRows = getEffectiveFloorCandidateBatches(confirmed);
  assert.deepEqual(
    floorRows.map((r) => r.batch),
    ["BATCH00002", "BATCH00004"]
  );
});

test("buildOfficeConfirmedOrderPayload returns null when Shop Floor has not sent any Batches back", () => {
  const order: CoilStagingOrder = {
    id: "CSTG-EMPTY",
    orderNo: "1020999000",
    machineId: "CL04",
    createdDate: "2026-12-16",
    createdAt: "08:00:00",
    status: "in_progress",
    sentToFloor: true,
    floorCandidateBatches: [{ batch: "B1", weightKg: 10000, layout: "E1" }],
    items: [],
    updatedAt: "2026-12-16T08:00:00Z",
  };

  assert.equal(buildOfficeConfirmedOrderPayload(order, { timestamp: "10:00:00" }), null);
});

test("getEffectiveFloorCandidateBatches strictly filters stale unconfirmed candidates after Office confirmation", () => {
  const staleOrder: CoilStagingOrder = {
    id: "CSTG-STALE",
    orderNo: "1020777777",
    machineId: "CL05",
    createdDate: "2026-12-16",
    createdAt: "08:00:00",
    status: "in_progress",
    sentToFloor: true,
    officeConfirmed: true,
    officeConfirmedAt: "11:00:00",
    officeConfirmedBatches: ["CONF000001"],
    floorSelectedBatches: ["CONF000001"],
    floorCandidateBatches: [
      { batch: "CONF000001", weightKg: 12000, layout: "A1" },
      { batch: "UNCONF0002", weightKg: 13000, layout: "A2" },
      { batch: "UNCONF0003", weightKg: 14000, layout: "A3" },
    ],
    items: [
      {
        id: "I1",
        batch: "CONF000001",
        coilNo: "C1",
        grade: "SS400",
        thickness: "2.0",
        width: "1219",
        weightKg: 12000,
        sourceLocation: "A1",
        status: "staged",
      },
    ],
    updatedAt: "2026-12-16T11:00:00Z",
  };

  assert.equal(isOrderOfficeConfirmed(staleOrder), true);
  const floorRows = getEffectiveFloorCandidateBatches(staleOrder);
  assert.deepEqual(
    floorRows.map((r) => r.batch),
    ["CONF000001"]
  );
  assert.equal(buildPickListTableRow(staleOrder).batchNoDisplay, "CONF000001");
});

function makeMinimalOrder(
  orderNo: string,
  overrides: Partial<CoilStagingOrder> = {}
): CoilStagingOrder {
  return {
    id: `CSTG-${orderNo}`,
    orderNo,
    machineId: "CL04",
    createdDate: "2026-12-16",
    createdAt: "08:00:00",
    status: "in_progress",
    items: [],
    updatedAt: "2026-12-16T08:00:00Z",
    ...overrides,
  };
}

test("sortCoilStagingOrdersByPasteOrder preserves exact pasted sequence even when Firestore returns ascending/descending IDs", () => {
  const pastedOrderNos = ["1020176567", "1020176531", "1020176599", "1020176533", "1020176540"];
  const base = computeNextPasteSequenceBase([], 1765872000000);
  const created = pastedOrderNos.map((no, idx) =>
    makeMinimalOrder(no, { pasteSequence: base + idx })
  );

  // Simulate Firestore returning docs sorted ascending by document ID
  const firestoreAscending = [...created].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(
    sortCoilStagingOrdersByPasteOrder(firestoreAscending).map((o) => o.orderNo),
    pastedOrderNos
  );

  // Simulate descending order input — must still restore exact pasted order
  const firestoreDescending = [...created].sort((a, b) => b.id.localeCompare(a.id));
  assert.deepEqual(
    sortCoilStagingOrdersByPasteOrder(firestoreDescending).map((o) => o.orderNo),
    pastedOrderNos
  );
});

test("computeNextPasteSequenceBase appends a second paste batch after the first without flipping newest-first", () => {
  const base1 = computeNextPasteSequenceBase([], 1765872000000);
  const firstBatch = ["1020176590", "1020176510"].map((no, idx) =>
    makeMinimalOrder(no, { createdAt: "08:00:00", pasteSequence: base1 + idx })
  );

  const base2 = computeNextPasteSequenceBase(firstBatch, 1765872000000);
  const secondBatch = ["1020176550", "1020176501"].map((no, idx) =>
    makeMinimalOrder(no, { createdAt: "08:05:00", pasteSequence: base2 + idx })
  );

  const shuffled = [secondBatch[1], firstBatch[1], secondBatch[0], firstBatch[0]];
  assert.deepEqual(
    sortCoilStagingOrdersByPasteOrder(shuffled).map((o) => o.orderNo),
    ["1020176590", "1020176510", "1020176550", "1020176501"]
  );
});

test("sortCoilStagingOrdersByPasteOrder keeps legacy orders before newly pasted orders and never sorts by orderNo", () => {
  const legacyOrders = [
    makeMinimalOrder("1020176588", { createdDate: "2026-12-15", createdAt: "08:00:00" }),
    makeMinimalOrder("1020176512", { createdDate: "2026-12-15", createdAt: "08:00:00" }),
  ];
  const baseNew = computeNextPasteSequenceBase(legacyOrders, Date.parse("2026-12-16T09:00:00Z"));
  const newlyPasted = [
    makeMinimalOrder("1020176599", { createdDate: "2026-12-16", createdAt: "09:00:00", pasteSequence: baseNew }),
    makeMinimalOrder("1020176502", { createdDate: "2026-12-16", createdAt: "09:00:00", pasteSequence: baseNew + 1 }),
  ];

  const result = sortCoilStagingOrdersByPasteOrder([
    newlyPasted[1],
    legacyOrders[0],
    newlyPasted[0],
    legacyOrders[1],
  ]);

  assert.deepEqual(
    result.map((o) => o.orderNo),
    ["1020176588", "1020176512", "1020176599", "1020176502"]
  );
});

test("WH shift checkbox defaults unchecked to Day Shift and checked to Night Shift", () => {
  assert.equal(normalizeImportShiftWhStatus(""), "");
  assert.equal(normalizeImportShiftWhStatus("1101"), "");
  assert.equal(normalizeImportShiftWhStatus("เช้า"), "");
  assert.equal(normalizeImportShiftWhStatus("ดึก"), "ดึก");
  assert.equal(normalizeImportShiftWhStatus("กะดึก"), "ดึก");

  assert.equal(toggleImportShiftWhStatus(false), "");
  assert.equal(resolveWhShiftInfo(toggleImportShiftWhStatus(false)).isNightShift, false);
  assert.equal(resolveWhShiftInfo(toggleImportShiftWhStatus(false)).labelTh, "กะเช้า");

  assert.equal(toggleImportShiftWhStatus(true), "ดึก");
  assert.equal(resolveWhShiftInfo(toggleImportShiftWhStatus(true)).isNightShift, true);
  assert.equal(resolveWhShiftInfo(toggleImportShiftWhStatus(true)).labelTh, "กะดึก");
});

test("summarizeOrdersByShift accurately separates and totals Day Shift and Night Shift orders", () => {
  const dayOrder = makeMinimalOrder("1020200001", {
    plannedCoilQty: 2,
    items: [
      {
        id: "D1",
        batch: "",
        coilNo: "-",
        grade: "SS400",
        thickness: "2.0",
        width: "1219",
        weightKg: 10000,
        sourceLocation: "-",
        status: "pending",
        whStatus: undefined,
      },
      {
        id: "D2",
        batch: "",
        coilNo: "-",
        grade: "SS400",
        thickness: "2.0",
        width: "1219",
        weightKg: 10000,
        sourceLocation: "-",
        status: "pending",
        whStatus: "",
      },
    ],
  });
  const nightOrder = makeMinimalOrder("1020200002", {
    plannedCoilQty: 3,
    items: [
      {
        id: "N1",
        batch: "BATCH00001",
        coilNo: "C1",
        grade: "SS400",
        thickness: "2.0",
        width: "1219",
        weightKg: 10000,
        sourceLocation: "E7/1/1/1",
        status: "pending",
        whStatus: "ดึก",
      },
    ],
  });

  const summary = summarizeOrdersByShift([dayOrder, nightOrder]);
  assert.deepEqual(summary, {
    dayOrderCount: 1,
    nightOrderCount: 1,
    dayCoilCount: 2,
    nightCoilCount: 3,
  });
});
