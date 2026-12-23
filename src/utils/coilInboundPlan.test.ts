import test from "node:test";
import assert from "node:assert/strict";
import {
  parseZmmr010Text,
  parseZmmr010SheetRows,
  normalizeSapDateToYmd,
  mergeInboundPlanItems,
  buildDateShardedInboundDocs,
  computeCoilInboundCapacityPlan,
  getRowCapacityForTier,
  extractDoorFromLocation,
  resolveInboundCoilType,
  paginateItems,
  computeVendorReceivingProgress,
  StockSnapshotInput,
} from "./coilInboundPlan";

// Exact 10-row SAP ZMMR010 sample provided by the user (including multiline quoted Remark 2)
const USER_SAMPLE_ZMMR010_TSV = `Status\tDeliv. Date\tPurch.Doc.\tItem\tVendor\tAccount Number of Vendor or Creditor\tMaterial\tShort Text\tHeat\tCoil\tGR Weight\tCount.\tRemark 1\tRemark 2\tGroup Film\tJob no\tFile Name\tCreate Date\tCreate Time
N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\t1HCGZ21219-0115\tเหล็กสังกะสีSGMCC 1.14mmx1219xCZAM60Zero\t\tRF261005356\t22904.000\t0\tGI\t\t\t\tFile Format-2.xlsx\t16/11/2026\t14:11:01
N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\t1HCGZ21219-0115\tเหล็กสังกะสีSGMCC 1.14mmx1219xCZAM60Zero\t\tRF261005360\t22840.000\t0\tGI\t\t\t\tFile Format-2.xlsx\t16/11/2026\t14:11:01
N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\t1HCGZ21219-0115\tเหล็กสังกะสีSGMCC 1.14mmx1219xCZAM60Zero\t\tRF261005358\t22910.000\t0\tGI\t\t\t\tFile Format-2.xlsx\t16/11/2026\t14:11:01
N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\t1HCGZ21219-0115\tเหล็กสังกะสีSGMCC 1.14mmx1219xCZAM60Zero\t\tRF261005361\t22990.000\t0\tGI\t\t\t\tFile Format-2.xlsx\t16/11/2026\t14:11:01
N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\t1HCGZ21219-0115\tเหล็กสังกะสีSGMCC 1.14mmx1219xCZAM60Zero\t\tRF261005363\t22742.000\t0\tGI\t\t\t\tFile Format-2.xlsx\t16/11/2026\t14:11:01
N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\t1HC10000-0295L\tHRC SS400 2.94mmx1530xC\tID26A8P\t126L770191\t21615.000\t0\tSM26122036\t"KTP2 IL26140

"\t\tT26121403\t0000001954820261214080002.txt\t14/12/2026\t9:20:23
N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\t1HC10000-0295L\tHRC SS400 2.94mmx1530xC\tID26A8P\t126L770201\t21690.000\t0\tSM26122036\t"KTP2 IL26140

"\t\tT26121403\t0000001954820261214080002.txt\t14/12/2026\t9:20:23
N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\t1HC10000-0295L\tHRC SS400 2.94mmx1530xC\tID26A8R\t126L770211\t21640.000\t0\tSM26122036\t"KTP2 IL26140

"\t\tT26121403\t0000001954820261214080002.txt\t14/12/2026\t9:20:23
N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\t1HC10000-0295L\tHRC SS400 2.94mmx1530xC\tID26A8P\t126L770241\t21665.000\t0\tSM26122036\t"KTP2 IL26140

"\t\tT26121403\t0000001954820261214080002.txt\t14/12/2026\t9:20:23
N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\t1HC10000-0295L\tHRC SS400 2.94mmx1530xC\tID26A8J\t126L770261\t21745.000\t0\tSM26122036\t"KTP2 IL26140

"\t\tT26121403\t0000001954820261214080002.txt\t14/12/2026\t9:20:23`;

test("parses exact 10-row SAP ZMMR010 sample including multiline quoted Remark 2", () => {
  const result = parseZmmr010Text(USER_SAMPLE_ZMMR010_TSV, "2026-12-15T10:00:00.000Z");

  assert.equal(result.items.length, 10);
  assert.equal(result.skippedRows, 0);
  assert.equal(result.duplicateCount, 0);
  assert.deepEqual(result.datesDetected, ["2026-12-01", "2026-12-14"]);

  // Sum of all 10 coil weights:
  // Dec 1: 22904 + 22840 + 22910 + 22990 + 22742 = 114386
  // Dec 14: 21615 + 21690 + 21640 + 21665 + 21745 = 108355
  // Total = 222741 kg
  assert.equal(result.totalWeightKg, 222741);

  const first = result.items.find((i) => i.coilNo === "RF261005356");
  assert.ok(first);
  assert.equal(first.delivDateYmd, "2026-12-01");
  assert.equal(first.vendorName, "SHARPMAX INTERNATIONAL (HONGKONG)");
  assert.equal(first.grWeightKg, 22904);
  assert.equal(first.remark1, "GI");
  assert.equal(first.remark2, "");

  const ssi = result.items.find((i) => i.coilNo === "126L770191");
  assert.ok(ssi);
  assert.equal(ssi.delivDateYmd, "2026-12-14");
  assert.equal(ssi.vendorName, "บริษัท สหวิริยาสตีลอินดัสตรี");
  assert.equal(ssi.grWeightKg, 21615);
  assert.equal(ssi.remark1, "SM26122036");
  assert.equal(ssi.remark2, "KTP2 IL26140");
  assert.equal(ssi.jobNo, "T26121403");
  assert.equal(ssi.heat, "ID26A8P");
});

test("normalizes SAP dates, Excel serial dates, and Thai Buddhist Era years", () => {
  assert.equal(normalizeSapDateToYmd("1/12/2026"), "2026-12-01");
  assert.equal(normalizeSapDateToYmd("14.12.2026"), "2026-12-14");
  assert.equal(normalizeSapDateToYmd("14/12/2569"), "2026-12-14");
  assert.equal(normalizeSapDateToYmd(46357), "2026-12-01"); // Excel serial date for 2026-12-01
  assert.equal(normalizeSapDateToYmd("2026-12-14"), "2026-12-14");
});

test("parses XLSX array rows and deduplicates repeated coil numbers", () => {
  const rows: unknown[][] = [
    ["Status", "Deliv. Date", "Purch.Doc.", "Item", "Vendor", "Account Number of Vendor or Creditor", "Material", "Short Text", "Heat", "Coil", "GR Weight", "Count.", "Remark 1", "Remark 2"],
    ["N", 46357, "11206488", 1, "200047", "SHARPMAX", "MAT1", "GI 1.14", "", "RF261005356", 22904, 0, "GI", "R2-A"],
    ["N", 46357, "11206488", 1, "200047", "SHARPMAX", "MAT1", "GI 1.14", "", "RF261005356", 23000, 0, "GI", "R2-UPDATED"],
  ];

  const parsed = parseZmmr010SheetRows(rows, "2026-12-15T00:00:00.000Z");
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.duplicateCount, 1);
  assert.equal(parsed.items[0].grWeightKg, 23000);
  assert.equal(parsed.items[0].remark2, "R2-UPDATED");
});

test("computes multi-day capacity projection, stock cross-check, and overflow detection", () => {
  const parsed = parseZmmr010Text(USER_SAMPLE_ZMMR010_TSV);
  // Assign 2 coils to E7
  parsed.items[0].assignedDoor = "E7";
  parsed.items[1].assignedDoor = "E7";

  // Pretend 1 incoming coil (RF261005356) is already received in E7, plus 4 other coils in stock
  const mockStock: StockSnapshotInput[] = [
    { batch: "B001", coilNo: "RF261005356", location: "E7-R1-L1-S1", status: "available", weightKg: 22904 },
    { batch: "B002", coilNo: "EXISTING-2", location: "E7-R1-L1-S2", status: "available", weightKg: 20000 },
    { batch: "B003", coilNo: "EXISTING-3", location: "H9-R2-L1-S1", status: "staged", weightKg: 19500 },
    { batch: "B004", coilNo: "ISSUED-1", location: "E8-R1-L1-S1", status: "issued", weightKg: 18000 },
  ];

  // Use customCapacityOverride = 10 slots so day 2 overflows clearly
  // Current occupied = 3 (available: 2, staged: 1; issued ignored)
  // Day 1 (2026-12-01): 5 planned, 1 already in stock -> 4 pending -> projected = 3 + 4 = 7 (sufficient, free = 3)
  // Day 2 (2026-12-14): 5 planned, 0 already in stock -> 5 pending -> projected = 7 + 5 = 12 (overflow! shortage = 2)
  const summary = computeCoilInboundCapacityPlan(parsed.items, mockStock, {
    baseSlotsPerRow: 12,
    stackTier: 2,
    customCapacityOverride: 10,
    plannedDailyOutboundCoils: 0,
    deductStagedCoils: false,
  });

  assert.equal(summary.currentOccupiedCoils, 3);
  assert.equal(summary.totalAlreadyReceivedCoils, 1);
  assert.equal(summary.totalPendingCoils, 9);
  assert.equal(summary.dailyPlan.length, 2);

  assert.equal(summary.dailyPlan[0].delivDateYmd, "2026-12-01");
  assert.equal(summary.dailyPlan[0].alreadyReceivedCoils, 1);
  assert.equal(summary.dailyPlan[0].pendingCoils, 4);
  assert.equal(summary.dailyPlan[0].projectedOccupiedCoils, 7);
  assert.equal(summary.dailyPlan[0].freeSlotsAfterDay, 3);
  assert.equal(summary.dailyPlan[0].status, "sufficient");

  assert.equal(summary.dailyPlan[1].delivDateYmd, "2026-12-14");
  assert.equal(summary.dailyPlan[1].pendingCoils, 5);
  assert.equal(summary.dailyPlan[1].projectedOccupiedCoils, 12);
  assert.equal(summary.dailyPlan[1].shortageSlots, 2);
  assert.equal(summary.dailyPlan[1].status, "overflow");

  assert.equal(summary.overallStatus, "overflow");
  assert.equal(summary.firstOverflowDateYmd, "2026-12-14");
  assert.equal(summary.maxShortageSlots, 2);

  // If we deduct 1 staged coil AND plan 2 outbound/day -> day 1: 2+4-2=4, day 2: 4+5-2=7 -> sufficient!
  const withOutbound = computeCoilInboundCapacityPlan(parsed.items, mockStock, {
    baseSlotsPerRow: 12,
    stackTier: 2,
    customCapacityOverride: 10,
    plannedDailyOutboundCoils: 2,
    deductStagedCoils: true,
  });
  assert.equal(withOutbound.startingOccupiedCoils, 2);
  assert.equal(withOutbound.dailyPlan[0].projectedOccupiedCoils, 4);
  assert.equal(withOutbound.dailyPlan[1].projectedOccupiedCoils, 7);
  assert.equal(withOutbound.overallStatus, "sufficient");
});

test("row capacity math and door extraction match Coil warehouse layout", () => {
  assert.equal(getRowCapacityForTier(12, 1), 12);
  assert.equal(getRowCapacityForTier(12, 2), 23);
  assert.equal(getRowCapacityForTier(12, 3), 33);
  assert.equal(getRowCapacityForTier(12, 4), 42);

  assert.equal(extractDoorFromLocation("E7-R1-L1-S1"), "E7");
  assert.equal(extractDoorFromLocation("H10-3-2"), "H10");
  assert.equal(extractDoorFromLocation("05-R2"), "05");
  assert.equal(extractDoorFromLocation("21"), "21");
  assert.equal(extractDoorFromLocation("UNKNOWN"), "");
});

test("mergeInboundPlanItems preserves assignedDoor and builds compact date-sharded docs", () => {
  const first = parseZmmr010Text(USER_SAMPLE_ZMMR010_TSV).items;
  first[0].assignedDoor = "H9";

  const reimported = parseZmmr010Text(USER_SAMPLE_ZMMR010_TSV).items;
  const merged = mergeInboundPlanItems(first, reimported, "merge");
  assert.equal(merged.length, 10);
  const preserved = merged.find((i) => i.coilNo === first[0].coilNo);
  assert.equal(preserved?.assignedDoor, "H9");

  const docs = buildDateShardedInboundDocs(merged, "2026-12-15T12:00:00.000Z", "phong");
  assert.equal(docs.length, 2);
  assert.equal(docs[0].id, "plan_2026-12-01");
  assert.equal(docs[0].itemCount, 5);
  assert.equal(docs[1].id, "plan_2026-12-14");
  assert.equal(docs[1].itemCount, 5);
});

test("maps 00* coils to G Steel, HB* coils to G J Steel, and preserves other vendors", () => {
  const tsv = [
    "Status\tDeliv. Date\tPurch.Doc.\tItem\tVendor\tAccount Number of Vendor or Creditor\tMaterial\tShort Text\tHeat\tCoil\tGR Weight\tCount.\tRemark 1\tRemark 2",
    "N\t15/12/2026\t11209001\t10\t100100\tRAW VENDOR A\tMAT1\tHRC\tH1\t0001070388\t20000\t0\tR1\t",
    "N\t15/12/2026\t11209002\t10\t100100\tRAW VENDOR A\tMAT2\tHRC\tH2\tHB02204892\t21000\t0\tR1\t",
    "N\t15/12/2026\t11209003\t10\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\tMAT3\tGI\t\tRF261005356\t22000\t0\tGI\t",
  ].join("\n");

  const parsed = parseZmmr010Text(tsv);
  assert.equal(parsed.items.length, 3);

  const gSteel = parsed.items.find((i) => i.coilNo === "0001070388");
  const gjSteel = parsed.items.find((i) => i.coilNo === "HB02204892");
  const other = parsed.items.find((i) => i.coilNo === "RF261005356");

  assert.equal(gSteel?.vendorName, "บริษัท จี สตีล จำกัด (มหาชน)");
  assert.equal(gjSteel?.vendorName, "บริษัท จี เจ สตีล จำกัด (มหาชน)");
  assert.equal(other?.vendorName, "SHARPMAX INTERNATIONAL (HONGKONG)");

  // Capacity summary groups them as 3 separate vendors even though 00* and HB* shared raw vendorCode 100100
  const summary = computeCoilInboundCapacityPlan(parsed.items, []);
  assert.equal(summary.dailyPlan.length, 1);
  assert.equal(summary.dailyPlan[0].vendors.length, 3);
  assert.ok(summary.dailyPlan[0].vendors.some((v) => v.vendorName === "บริษัท จี สตีล จำกัด (มหาชน)"));
  assert.ok(summary.dailyPlan[0].vendors.some((v) => v.vendorName === "บริษัท จี เจ สตีล จำกัด (มหาชน)"));
});

test("classifies SSI transport as Sea (broken down by each Remark 2 name) vs Truck (blank Remark 2)", () => {
  const tsv = [
    "Status\tDeliv. Date\tPurch.Doc.\tItem\tVendor\tAccount Number of Vendor or Creditor\tMaterial\tShort Text\tHeat\tCoil\tGR Weight\tCount.\tRemark 1\tRemark 2",
    "N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT1\tHRC\tH1\t126L770191\t21600\t0\tSM1\t\"KTP2 IL26140\n\n\"",
    "N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT1\tHRC\tH2\t126L770201\t21700\t0\tSM1\t\"KTP2 IL26140\n\"",
    "N\t14/12/2026\t11208879\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT1\tHRC\tH3\t126L770301\t21500\t0\tSM2\tKTP5 IL26155",
    "N\t14/12/2026\t11208880\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT1\tHRC\tH4\t126L770401\t20000\t0\tSM3\t",
    "N\t14/12/2026\t11208881\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT1\tHRC\tH5\t126L770402\t20500\t0\tSM3\t   ",
  ].join("\n");

  const parsed = parseZmmr010Text(tsv);
  const summary = computeCoilInboundCapacityPlan(parsed.items, []);

  // Verify item-level classification
  const sea1 = summary.enrichedItems.find((i) => i.coilNo === "126L770191");
  const sea2 = summary.enrichedItems.find((i) => i.coilNo === "126L770301");
  const truck1 = summary.enrichedItems.find((i) => i.coilNo === "126L770401");
  const truck2 = summary.enrichedItems.find((i) => i.coilNo === "126L770402");

  assert.equal(sea1?.transportMode, "sea");
  assert.equal(sea1?.transportLabelTh, "ทางเรือ");
  assert.equal(sea1?.remark2Name, "KTP2 IL26140");
  assert.equal(sea2?.transportMode, "sea");
  assert.equal(sea2?.remark2Name, "KTP5 IL26155");
  assert.equal(truck1?.transportMode, "truck");
  assert.equal(truck1?.transportLabelTh, "ทางรถ");
  assert.equal(truck2?.transportMode, "truck");

  // Verify daily vendor breakdown
  const ssiVendor = summary.dailyPlan[0].vendors[0];
  assert.equal(ssiVendor.isSsi, true);
  assert.equal(ssiVendor.transportBreakdown.length, 3);
  assert.equal(ssiVendor.transportBreakdown[0].mode, "sea");
  assert.equal(ssiVendor.transportBreakdown[0].remark2Name, "KTP2 IL26140");
  assert.equal(ssiVendor.transportBreakdown[0].totalCoils, 2);
  assert.equal(ssiVendor.transportBreakdown[1].mode, "sea");
  assert.equal(ssiVendor.transportBreakdown[1].remark2Name, "KTP5 IL26155");
  assert.equal(ssiVendor.transportBreakdown[1].totalCoils, 1);
  assert.equal(ssiVendor.transportBreakdown[2].mode, "truck");
  assert.equal(ssiVendor.transportBreakdown[2].totalCoils, 2);

  // Verify overall SSI transport summary
  assert.equal(summary.ssiTransportSummary.seaTotalCoils, 3);
  assert.equal(summary.ssiTransportSummary.truckTotalCoils, 2);
  assert.equal(summary.ssiTransportSummary.seaGroupsByRemark2.length, 2);
});

test("classifies coilType GI vs HRC from Remark 1 and builds grouped dailySummaryRows", () => {
  assert.equal(resolveInboundCoilType("GI"), "GI");
  assert.equal(resolveInboundCoilType("gi"), "GI");
  assert.equal(resolveInboundCoilType("GI-COIL"), "GI");
  assert.equal(resolveInboundCoilType("SM26122036"), "HRC");
  assert.equal(resolveInboundCoilType(""), "HRC");
  assert.equal(resolveInboundCoilType(undefined), "HRC");

  const tsv = [
    "Status\tDeliv. Date\tPurch.Doc.\tItem\tVendor\tAccount Number of Vendor or Creditor\tMaterial\tShort Text\tHeat\tCoil\tGR Weight\tCount.\tRemark 1\tRemark 2",
    "N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\tMAT1\tGI\t\tRF261005356\t22900\t0\tGI\t",
    "N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\tMAT1\tGI\t\tRF261005360\t22800\t0\tGI\t",
    "N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT2\tHRC\tH1\t126L770191\t21600\t0\tSM26122036\tKTP2 IL26140",
    "N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT2\tHRC\tH2\t126L770201\t20000\t0\tSM26122088\t",
    "N\t16/12/2026\t11209001\t10\t100100\tRAW\tMAT3\tHRC\tH3\t0001070388\t18000\t0\t\t",
    "N\t16/12/2026\t11209002\t10\t100100\tRAW\tMAT3\tHRC\tH4\tHB02204892\t19000\t0\t\t",
  ].join("\n");

  const parsed = parseZmmr010Text(tsv);
  const summary = computeCoilInboundCapacityPlan(parsed.items, []);

  assert.equal(summary.dailySummaryRows.length, 5);

  // Date 1: SHARPMAX GI (2 coils, 45700 kg)
  const r0 = summary.dailySummaryRows[0];
  assert.equal(r0.delivDateDisplay, "1/12/2026");
  assert.equal(r0.isFirstRowOfDate, true);
  assert.equal(r0.dateRowSpan, 1);
  assert.equal(r0.vendorName, "SHARPMAX INTERNATIONAL (HONGKONG)");
  assert.equal(r0.transportMode, null);
  assert.equal(r0.remark2Name, "");
  assert.equal(r0.coilType, "GI");
  assert.equal(r0.totalCoils, 2);
  assert.equal(r0.totalWeightKg, 45700);

  // Date 2: SSI Sea (KTP2 IL26140, HRC) + SSI Truck (HRC)
  const r1 = summary.dailySummaryRows[1];
  const r2 = summary.dailySummaryRows[2];
  assert.equal(r1.delivDateDisplay, "14/12/2026");
  assert.equal(r1.isFirstRowOfDate, true);
  assert.equal(r1.dateRowSpan, 2);
  assert.equal(r1.transportMode, "sea");
  assert.equal(r1.remark2Name, "KTP2 IL26140");
  assert.equal(r1.coilType, "HRC");
  assert.equal(r2.isFirstRowOfDate, false);
  assert.equal(r2.transportMode, "truck");
  assert.equal(r2.remark2Name, "");
  assert.equal(r2.coilType, "HRC");

  // Date 3: G Steel & G J Steel (both HRC)
  const r3 = summary.dailySummaryRows[3];
  const r4 = summary.dailySummaryRows[4];
  assert.equal(r3.isFirstRowOfDate, true);
  assert.equal(r3.dateRowSpan, 2);
  assert.equal(r3.coilType, "HRC");
  assert.equal(r4.coilType, "HRC");
  assert.ok(
    [r3.vendorName, r4.vendorName].includes("บริษัท จี สตีล จำกัด (มหาชน)") &&
      [r3.vendorName, r4.vendorName].includes("บริษัท จี เจ สตีล จำกัด (มหาชน)")
  );
});

test("paginateItems slices 10 rows per page and clamps out-of-range pages", () => {
  const arr = Array.from({ length: 25 }, (_, i) => i + 1);
  const p1 = paginateItems(arr, 1, 10);
  assert.equal(p1.currentPage, 1);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.startIndex, 1);
  assert.equal(p1.endIndex, 10);
  assert.deepEqual(p1.pageItems, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const p2 = paginateItems(arr, 2, 10);
  assert.equal(p2.startIndex, 11);
  assert.equal(p2.endIndex, 20);
  assert.equal(p2.pageItems[0], 11);

  const p3 = paginateItems(arr, 99, 10);
  assert.equal(p3.currentPage, 3);
  assert.equal(p3.startIndex, 21);
  assert.equal(p3.endIndex, 25);
  assert.equal(p3.pageItems.length, 5);

  const empty = paginateItems([], 2, 10);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
  assert.equal(empty.pageItems.length, 0);
});

test("computeVendorReceivingProgress splits SSI into Sea vs Truck and supports date range filter", () => {
  const tsv = [
    "Status\tDeliv. Date\tPurch.Doc.\tItem\tVendor\tAccount Number of Vendor or Creditor\tMaterial\tShort Text\tHeat\tCoil\tGR Weight\tCount.\tRemark 1\tRemark 2",
    "N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\tMAT1\tGI\t\tRF261005356\t22000\t0\tGI\t",
    "N\t1/12/2026\t11206488\t1\t200047\tSHARPMAX INTERNATIONAL (HONGKONG)\tMAT1\tGI\t\tRF261005360\t23000\t0\tGI\t",
    "N\t14/12/2026\t11208878\t20\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT2\tHRC\tH1\t126L770191\t21000\t0\tSM1\tKTP2 IL26140",
    "N\t15/12/2026\t11208879\t10\t100277\tบริษัท สหวิริยาสตีลอินดัสตรี\tMAT2\tHRC\tH2\t126L770192\t20000\t0\tSM2\t",
    "N\t16/12/2026\t11209001\t10\t100100\tRAW\tMAT3\tHRC\tH3\t0001070388\t18000\t0\t\t",
  ].join("\n");

  const parsed = parseZmmr010Text(tsv);
  const stock: StockSnapshotInput[] = [
    { batch: "B1", coilNo: "RF261005356", location: "E7-R1", status: "available", weightKg: 22000 },
    { batch: "B2", coilNo: "126L770191", location: "H9-R1", status: "issued", weightKg: 21000 },
  ];
  const summary = computeCoilInboundCapacityPlan(parsed.items, stock);

  // Full range (no date filter) -> 4 rows (SHARPMAX, SSI Sea, SSI Truck, G Steel)
  const full = computeVendorReceivingProgress(summary.enrichedItems);
  assert.equal(full.minDateYmd, "2026-12-01");
  assert.equal(full.maxDateYmd, "2026-12-16");
  assert.equal(full.rows.length, 4);
  assert.equal(full.totalPlannedCoils, 5);
  assert.equal(full.totalReceivedCoils, 2);
  assert.equal(full.totalPendingCoils, 3);
  assert.equal(full.overallCompletionPct, 40);

  const sharpmax = full.rows.find((r) => r.vendorName === "SHARPMAX INTERNATIONAL (HONGKONG)");
  assert.ok(sharpmax);
  assert.equal(sharpmax.isSsi, false);
  assert.equal(sharpmax.transportMode, null);
  assert.equal(sharpmax.plannedCoils, 2);
  assert.equal(sharpmax.receivedCoils, 1);
  assert.equal(sharpmax.pendingCoils, 1);
  assert.equal(sharpmax.completionPct, 50);
  assert.equal(sharpmax.status, "partial");

  const ssiSea = full.rows.find(
    (r) => r.vendorName === "บริษัท สหวิริยาสตีลอินดัสตรี" && r.transportMode === "sea"
  );
  assert.ok(ssiSea);
  assert.equal(ssiSea.isSsi, true);
  assert.equal(ssiSea.transportLabelTh, "ทางเรือ");
  assert.equal(ssiSea.plannedCoils, 1);
  assert.equal(ssiSea.receivedCoils, 1);
  assert.equal(ssiSea.pendingCoils, 0);
  assert.equal(ssiSea.status, "completed");

  const ssiTruck = full.rows.find(
    (r) => r.vendorName === "บริษัท สหวิริยาสตีลอินดัสตรี" && r.transportMode === "truck"
  );
  assert.ok(ssiTruck);
  assert.equal(ssiTruck.isSsi, true);
  assert.equal(ssiTruck.transportLabelTh, "ทางรถ");
  assert.equal(ssiTruck.plannedCoils, 1);
  assert.equal(ssiTruck.receivedCoils, 0);
  assert.equal(ssiTruck.pendingCoils, 1);
  assert.equal(ssiTruck.status, "pending");

  const gSteel = full.rows.find((r) => r.vendorName === "บริษัท จี สตีล จำกัด (มหาชน)");
  assert.ok(gSteel);
  assert.equal(gSteel.pendingCoils, 1);
  assert.equal(gSteel.status, "pending");

  // Date range filter: 2026-12-14 to 2026-12-16 (excludes Dec 1 SHARPMAX -> 3 rows: SSI Sea, SSI Truck, G Steel)
  const ranged = computeVendorReceivingProgress(summary.enrichedItems, "2026-12-14", "2026-12-16");
  assert.equal(ranged.rows.length, 3);
  assert.equal(ranged.totalPlannedCoils, 3);
  assert.equal(ranged.totalReceivedCoils, 1);
  assert.equal(ranged.totalPendingCoils, 2);

  // Gracefully handles swapped from > to
  const swapped = computeVendorReceivingProgress(summary.enrichedItems, "2026-12-16", "2026-12-14");
  assert.equal(swapped.totalPlannedCoils, 3);
});
