import test from "node:test";
import assert from "node:assert/strict";
import {
  hasScannedCoilLayout,
  hasCoilSapDetailFields,
  resolveCoilStockDisplayStatus,
  getCoilStockDisplayStatusLabel,
} from "./coilStockStatus.ts";

test("returns pending_inbound (รอรับเข้า) when Layout has not been scanned yet, even if SAP data exists", () => {
  const sapOnlyCoil = {
    status: "available",
    location: "-",
    coilNo: "C12345",
    heatNo: "H999",
    grade: "SPHC",
    certThickness: "2.00",
    width: "1219",
    manufacturer: "SSI",
    storageLocation: "1001",
    weightKg: 9500,
    conditionText: "ปกติ",
  };

  assert.equal(hasScannedCoilLayout(sapOnlyCoil.location), false);
  assert.equal(resolveCoilStockDisplayStatus(sapOnlyCoil), "pending_inbound");
  assert.equal(getCoilStockDisplayStatusLabel(sapOnlyCoil, true), "รอรับเข้า");

  assert.equal(
    resolveCoilStockDisplayStatus({ ...sapOnlyCoil, location: "" }),
    "pending_inbound"
  );
  assert.equal(
    resolveCoilStockDisplayStatus({ ...sapOnlyCoil, location: "   " }),
    "pending_inbound"
  );
});

test("returns waiting_sap (รอข้อมูลSAP) when Layout is scanned but all SAP detail columns are missing", () => {
  const scannedWithoutSap = {
    status: "available",
    location: "E4/A01",
    coilNo: "-",
    heatNo: "",
    grade: "-",
    certThickness: "-",
    targetThickness: "-",
    width: "-",
    manufacturer: "-",
    storageLocation: "",
    weightKg: 0,
    actualWeightKg: 0,
    conditionText: "",
    usageType: "",
  };

  assert.equal(hasScannedCoilLayout(scannedWithoutSap.location), true);
  assert.equal(hasCoilSapDetailFields(scannedWithoutSap), false);
  assert.equal(resolveCoilStockDisplayStatus(scannedWithoutSap), "waiting_sap");
  assert.equal(getCoilStockDisplayStatusLabel(scannedWithoutSap, true), "รอข้อมูลSAP");

  // Also treat "0" thickness/width as empty (matches formatSapThickness / formatSapWidth)
  assert.equal(
    resolveCoilStockDisplayStatus({
      ...scannedWithoutSap,
      certThickness: "0",
      width: "0",
    }),
    "waiting_sap"
  );
});

test("returns available (พร้อมใช้) when Layout is scanned AND SAP detail fields exist", () => {
  const matchedCoil = {
    status: "available",
    location: "E4/A01",
    coilNo: "C8821",
    grade: "SS400",
    certThickness: "3.20",
    width: "1219",
    manufacturer: "SSI",
    weightKg: 10250,
  };

  assert.equal(resolveCoilStockDisplayStatus(matchedCoil), "available");
  assert.equal(getCoilStockDisplayStatusLabel(matchedCoil, true), "พร้อมใช้");

  // Even partial SAP detail (e.g., only weightKg or only grade) counts as having SAP detail
  assert.equal(
    resolveCoilStockDisplayStatus({
      status: "available",
      location: "A1-02",
      grade: "SPCC",
    }),
    "available"
  );
  assert.equal(
    resolveCoilStockDisplayStatus({
      status: "available",
      location: "A1-02",
      weightKg: 8400,
    }),
    "available"
  );
});

test("preserves staged and issued statuses regardless of layout or SAP fields", () => {
  assert.equal(
    resolveCoilStockDisplayStatus({
      status: "staged",
      location: "E4/A01",
      stagedMachineId: "M1",
    }),
    "staged"
  );
  assert.equal(
    getCoilStockDisplayStatusLabel(
      { status: "staged", location: "E4/A01", stagedMachineId: "M1" },
      true
    ),
    "เตรียมเบิก (M1)"
  );
  assert.equal(
    resolveCoilStockDisplayStatus({
      status: "issued",
      location: "-",
    }),
    "issued"
  );
  assert.equal(
    getCoilStockDisplayStatusLabel({ status: "issued", location: "-" }, true),
    "จ่ายออกแล้ว"
  );
});
