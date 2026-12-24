import test from "node:test";
import assert from "node:assert/strict";
import {
  CoilStagingOrder,
  CoilStockRecord,
  CoilTransactionRecord,
} from "../services/coilDataService";
import {
  buildStockLayoutOptions,
  filterStockLayoutOptions,
  findBatchDependencies,
  rewriteStagingOrdersForBatchRename,
  validateStockBatchEdit,
} from "./coilStockManager.ts";

function makeCoil(
  batch: string,
  location = "E7/1/1/1",
  status: CoilStockRecord["status"] = "available"
): CoilStockRecord {
  return {
    id: `COIL-${batch}`,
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
    scanTimestamp: "2026-12-24 08:00:00",
    updatedAt: "2026-12-24 08:00:00",
  };
}

test("validateStockBatchEdit rejects duplicates, empty batches, negative weights, and normalizes Machine-Front staging spots", () => {
  const existing = ["B001", "B002", "B003"];

  const dup = validateStockBatchEdit({
    originalBatch: "B001",
    nextBatch: "b002",
    existingBatches: existing,
    weightKg: 12000,
    location: "E7/1/1/1",
  });
  assert.equal(dup.valid, false);
  assert.match(dup.errorTh || "", /ซ้ำ/);

  const empty = validateStockBatchEdit({
    originalBatch: "B001",
    nextBatch: "   ",
    existingBatches: existing,
    weightKg: 12000,
    location: "E7/1/1/1",
  });
  assert.equal(empty.valid, false);

  const negWeight = validateStockBatchEdit({
    originalBatch: "B001",
    nextBatch: "B001",
    existingBatches: existing,
    weightKg: -50,
    location: "E7/1/1/1",
  });
  assert.equal(negWeight.valid, false);

  const okRename = validateStockBatchEdit({
    originalBatch: "B001",
    nextBatch: "b009",
    existingBatches: existing,
    weightKg: "11,500",
    location: "CL03",
  });
  assert.equal(okRename.valid, true);
  assert.equal(okRename.normalizedBatch, "B009");
  assert.equal(okRename.normalizedLocation, "หน้าเครื่อง CL03");
  assert.equal(okRename.normalizedWeightKg, 11500);
  assert.equal(okRename.isBatchRenamed, true);
});

test("findBatchDependencies detects linked staging orders and outbound history warnings accurately", () => {
  const coils = [
    makeCoil("B100", "E7/1/1/1", "staged"),
    makeCoil("B200", "H9/1/1/1", "issued"),
    makeCoil("B300", "-", "available"),
  ];
  const orders: CoilStagingOrder[] = [
    {
      id: "ORD-1",
      orderNo: "PO-2026-01",
      machineId: "CL03",
      createdDate: "2026-12-24",
      createdAt: "08:00:00",
      status: "in_progress",
      floorSelectedBatches: ["B100"],
      items: [
        {
          id: "I1",
          batch: "B100",
          coilNo: "C-B100",
          grade: "SS400",
          thickness: "2.0",
          width: "1219",
          weightKg: 10000,
          sourceLocation: "E7/1/1/1",
          status: "staged",
        },
      ],
      updatedAt: "2026-12-24T08:00:00.000Z",
    },
  ];
  const txs: CoilTransactionRecord[] = [
    {
      id: "TX-1",
      txType: "issue",
      batch: "B200",
      coilNo: "C-B200",
      weightKg: 10000,
      fromLocation: "H9/1/1/1",
      toLocation: "CL04",
      timestamp: "2026-12-24 09:00:00",
      dateYmd: "2026-12-24",
      updatedAt: "2026-12-24T09:00:00.000Z",
    },
  ];

  const summary = findBatchDependencies(coils, orders, txs);
  assert.equal(summary.hasWarnings, true);
  assert.deepEqual(summary.linkedOrderNos, ["PO-2026-01"]);
  assert.deepEqual(summary.batchesWithOrders, ["B100"]);
  assert.deepEqual(summary.batchesWithIssueHistory, ["B200"]);
  assert.equal(summary.items.find((i) => i.batch === "B300")?.linkedOrders.length, 0);
});

test("rewriteStagingOrdersForBatchRename updates all references in affected orders without touching unrelated orders", () => {
  const orders: CoilStagingOrder[] = [
    {
      id: "ORD-1",
      orderNo: "PO-1",
      machineId: "CL03",
      createdDate: "2026-12-24",
      createdAt: "08:00:00",
      status: "in_progress",
      floorCandidateBatches: [
        { batch: "TYPO1", weightKg: 10000, layout: "E7/1/1/1" },
        { batch: "KEEP2", weightKg: 10000, layout: "E7/2/1/1" },
      ],
      floorSelectedBatches: ["TYPO1", "KEEP2"],
      officeConfirmedBatches: ["TYPO1"],
      excludedBatches: ["TYPO1"],
      items: [
        {
          id: "I1",
          batch: "TYPO1",
          coilNo: "C-TYPO1",
          grade: "SS400",
          thickness: "2.0",
          width: "1219",
          weightKg: 10000,
          sourceLocation: "E7/1/1/1",
          status: "staged",
        },
      ],
      updatedAt: "2026-12-24T08:00:00.000Z",
    },
    {
      id: "ORD-2",
      orderNo: "PO-2",
      machineId: "SM01",
      createdDate: "2026-12-24",
      createdAt: "08:15:00",
      status: "pending",
      items: [
        {
          id: "I2",
          batch: "OTHER9",
          coilNo: "C-OTHER9",
          grade: "SS400",
          thickness: "2.0",
          width: "1219",
          weightKg: 10000,
          sourceLocation: "H9/1/1/1",
          status: "pending",
        },
      ],
      updatedAt: "2026-12-24T08:15:00.000Z",
    },
  ];

  const modified = rewriteStagingOrdersForBatchRename(orders, "TYPO1", "FIXED1");
  assert.equal(modified.length, 1);
  assert.equal(modified[0].orderNo, "PO-1");
  assert.equal(modified[0].items[0].batch, "FIXED1");
  assert.deepEqual(
    modified[0].floorCandidateBatches?.map((c) => c.batch),
    ["FIXED1", "KEEP2"]
  );
  assert.deepEqual(modified[0].floorSelectedBatches, ["FIXED1", "KEEP2"]);
  assert.deepEqual(modified[0].officeConfirmedBatches, ["FIXED1"]);
  assert.deepEqual(modified[0].excludedBatches, ["FIXED1"]);
});

test("buildStockLayoutOptions and filterStockLayoutOptions group E, H, OTHER, and all 10 Machine-Front spots", () => {
  const options = buildStockLayoutOptions([
    {
      id: "L1",
      bayCode: "E7-A01",
      bayGroup: "E",
      zoneName: "Bay E7-A01",
      maxCapacityTons: 300,
      maxCoils: 25,
      updatedAt: "2026-12-24",
    },
  ]);

  const machineFront = filterStockLayoutOptions(options, "MACHINE_FRONT", "");
  assert.equal(machineFront.length, 10);
  const roadE = filterStockLayoutOptions(options, "MACHINE_FRONT", "ถนน E");
  assert.equal(roadE.length, 1);
  assert.equal(roadE[0].code, "ถนน E");

  const buildingE = filterStockLayoutOptions(options, "E", "E7-A01");
  assert.equal(buildingE.length, 1);
  const buildingH = filterStockLayoutOptions(options, "H", "H9");
  assert.ok(buildingH.length >= 4);
});
