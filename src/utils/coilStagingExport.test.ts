import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStagingExportSheetModel,
  CONFIRMED_FOR_ISSUE_LABEL,
  STAGING_EXPORT_ORDER_HEADERS,
} from "./coilStagingExport";

test("builds single-sheet model matching Staging 13-col header and paired E/H rows", () => {
  const model = buildStagingExportSheetModel(
    [
      {
        machineId: "CL05",
        orderNo: "1020176652",
        materialCode: "1HC11219032-03201F",
        batchNoDisplay: "031D141936, 031D142878",
        certThickness: "3.2",
        aiming: "3.2",
        width: "1219",
        plannedQty: 2,
        plannedWeightKg: 20000,
        manufacturer: "SA",
        autoSkin: "AUTOSK",
        grade: "SS400",
        customer: "ซี.เอ็น.ไอ.เอ็นจิเนี",
        batches: [
          {
            batch: "031D141936",
            weightKg: 9980,
            layout: "-",
            conditionText: "E8",
            isConfirmedForIssue: true,
          },
          {
            batch: "031D142905",
            weightKg: 10590,
            layout: "-",
            conditionText: "E7",
            isConfirmedForIssue: false,
          },
          {
            batch: "031D141605",
            weightKg: 10220,
            layout: "H9-01",
            conditionText: "H7 $AR 1221",
            isConfirmedForIssue: true,
          },
        ],
      },
    ],
    { machineId: "CL05", exportDate: "22/12/2026" }
  );

  // Row 0: title, Row 1: blank, Row 2: 13 order headers, Row 3: order values
  assert.deepEqual(model.aoa[2], [...STAGING_EXPORT_ORDER_HEADERS]);
  assert.equal(model.aoa[2].length, 13);
  assert.equal(model.aoa[3][0], "1020176652");
  assert.equal(model.aoa[3][1], "CL05");
  assert.equal(model.aoa[3][3], "031D141936, 031D142878");
  assert.equal(model.aoa[3][7], 2);
  assert.equal(model.aoa[3][8], 20000);
  assert.equal(model.aoa[3][12], "ซี.เอ็น.ไอ.เอ็นจิเนี");

  // Row 4: sub-title, Row 5: Storage E / H group header, Row 6: sub-headers
  assert.equal(model.aoa[5][0], "Storage E (2)");
  assert.equal(model.aoa[5][6], "Storage H (1)");

  // Row 7: E confirmed + H confirmed
  assert.equal(model.aoa[7][0], CONFIRMED_FOR_ISSUE_LABEL);
  assert.equal(model.aoa[7][1], "031D141936");
  assert.equal(model.aoa[7][6], CONFIRMED_FOR_ISSUE_LABEL);
  assert.equal(model.aoa[7][7], "031D141605");

  // Row 8: E unconfirmed (blank status) + H empty filler
  assert.equal(model.aoa[8][0], "");
  assert.equal(model.aoa[8][1], "031D142905");
  assert.equal(model.aoa[8][6], "");
  assert.equal(model.aoa[8][7], "-");

  // Ensure forbidden labels never appear anywhere in the sheet
  const allText = model.aoa.flat().join(" ");
  const forbidden = [
    "เลือกแล้ว",
    "หน้างานเลือกแล้ว",
    "ตามแผน",
    "ไม่ได้เลือก",
    "พร้อมเลือก",
    "สถานะใบสั่งผลิต",
    "สถานะ Batch",
    "รอ Office ยืนยัน",
    "รอส่งหน้างาน",
  ];
  for (const label of forbidden) {
    assert.equal(
      allText.includes(label),
      false,
      `Sheet must not include forbidden label "${label}"`
    );
  }

  // Merge ranges must stay within 0..12
  for (const m of model.merges) {
    assert.ok(m.s.c >= 0 && m.e.c <= 12 && m.s.c <= m.e.c);
    assert.ok(m.s.r >= 0 && m.e.r < model.aoa.length && m.s.r <= m.e.r);
  }

  assert.equal(model.orderCount, 1);
  assert.equal(model.batchCount, 3);
  assert.equal(model.confirmedBatchCount, 2);
});

test("renders orders with zero batches and unclassified otherRows cleanly", () => {
  const model = buildStagingExportSheetModel(
    [
      {
        machineId: "CL04",
        orderNo: "90001",
        materialCode: "MAT1",
        batchNoDisplay: "-",
        certThickness: "2",
        aiming: "2",
        width: "1000",
        plannedQty: 2,
        plannedWeightKg: 20000,
        manufacturer: "SA",
        autoSkin: "-",
        grade: "SS400",
        customer: "Test Co",
        batches: [],
      },
      {
        machineId: "CL04",
        orderNo: "90002",
        materialCode: "MAT2",
        batchNoDisplay: "B001",
        certThickness: "3",
        aiming: "3",
        width: "1200",
        plannedQty: 1,
        plannedWeightKg: 10000,
        manufacturer: "GJ",
        autoSkin: "-",
        grade: "HR1",
        customer: "Other Co",
        batches: [
          {
            batch: "B001",
            weightKg: 9500,
            layout: "Z1-01",
            conditionText: "SPECIAL NOTE",
            isConfirmedForIssue: false,
          },
        ],
      },
    ],
    { machineId: "CL04", exportDate: "22/12/2026" }
  );

  const flat = model.aoa.flat().join(" ");
  assert.ok(flat.includes("ยังไม่มีรายการ Batch สำหรับใบสั่งผลิตนี้"));
  assert.ok(flat.includes("อื่นๆ / ไม่ระบุคลัง E หรือ H (1)"));
  assert.equal(model.orderCount, 2);
  assert.equal(model.batchCount, 1);
  assert.equal(model.confirmedBatchCount, 0);
});
