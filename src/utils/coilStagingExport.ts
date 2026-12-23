import { pairRowsByStorage } from "./coilConditionSplit";

export const STAGING_EXPORT_ORDER_HEADERS = [
  "ใบสั่งผลิต",
  "เครื่องจักร",
  "Material Code",
  "Batch no.",
  "หนา Cert.",
  "Aiming",
  "กว้าง",
  "จำนวน",
  "น้ำหนัก",
  "ผู้ผลิต",
  "Auto skin",
  "Grade",
  "Customer",
] as const;

export const CONFIRMED_FOR_ISSUE_LABEL = "✓ ยืนยันส่งให้จ่ายออก";

export interface StagingExportBatchInput {
  batch: string;
  weightKg: number;
  layout: string;
  conditionText: string;
  isConfirmedForIssue: boolean;
}

export interface StagingExportOrderRowInput {
  machineId: string;
  orderNo: string;
  materialCode: string;
  batchNoDisplay: string;
  certThickness: string;
  aiming: string;
  width: string;
  plannedQty: number;
  plannedWeightKg: number;
  manufacturer: string;
  autoSkin: string;
  grade: string;
  customer: string;
  batches: StagingExportBatchInput[];
}

export interface StagingExportSheetMeta {
  machineId: string;
  exportDate: string;
}

export interface SheetMergeRange {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

export interface StagingExportSheetModel {
  aoa: Array<Array<string | number>>;
  merges: SheetMergeRange[];
  colWidths: number[];
  orderCount: number;
  batchCount: number;
  confirmedBatchCount: number;
}

export const STAGING_EXPORT_COL_WIDTHS = [
  22, // A: ใบสั่งผลิต / E ยืนยันส่งจ่ายออก
  14, // B: เครื่องจักร / E Batch
  20, // C: Material Code / E น้ำหนัก (kg)
  22, // D: Batch no. / E Layout
  14, // E: หนา Cert. / E (Text) สภาพสินค้า
  14, // F: Aiming / (merged with E)
  22, // G: กว้าง / H ยืนยันส่งจ่ายออก
  14, // H: จำนวน / H Batch
  13, // I: น้ำหนัก / H น้ำหนัก (kg)
  12, // J: ผู้ผลิต / H Layout
  11, // K: Auto skin / H (Text) สภาพสินค้า
  12, // L: Grade / (merged with K, M)
  22, // M: Customer / (merged with K, L)
];

function createEmptyRow(): Array<string | number> {
  return Array.from({ length: 13 }, () => "");
}

/**
 * Builds a single-sheet Excel layout that mirrors the "- เตรียมเบิก" screen:
 * each Pick List order shows its 13 core columns, followed immediately by
 * its paired Storage E (left) and Storage H (right) Batch table.
 * Only Batches confirmed to send to Issue carry the status label.
 */
export function buildStagingExportSheetModel(
  entries: StagingExportOrderRowInput[],
  meta: StagingExportSheetMeta
): StagingExportSheetModel {
  const aoa: Array<Array<string | number>> = [];
  const merges: SheetMergeRange[] = [];
  let totalBatches = 0;
  let totalConfirmedBatches = 0;

  const titleRow = createEmptyRow();
  titleRow[0] = `รายการใบสั่งเบิก (Pick List) — เครื่อง ${meta.machineId} (${entries.length} ใบสั่งผลิต) · วันที่ ${meta.exportDate}`;
  aoa.push(titleRow);
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 12 } });

  aoa.push(createEmptyRow());

  for (const entry of entries) {
    // 1. Order header row (exact 13 columns matching - เตรียมเบิก)
    aoa.push([...STAGING_EXPORT_ORDER_HEADERS]);

    // 2. Order values row
    aoa.push([
      entry.orderNo || "-",
      entry.machineId || "-",
      entry.materialCode || "-",
      entry.batchNoDisplay || "-",
      entry.certThickness || "-",
      entry.aiming || "-",
      entry.width || "-",
      entry.plannedQty || 0,
      entry.plannedWeightKg || 0,
      entry.manufacturer || "-",
      entry.autoSkin || "-",
      entry.grade || "-",
      entry.customer || "-",
    ]);

    const batches = entry.batches || [];
    totalBatches += batches.length;
    totalConfirmedBatches += batches.filter((b) => b.isConfirmedForIssue).length;

    // 3. Batch sub-panel heading row
    const subTitleIdx = aoa.length;
    const subTitleRow = createEmptyRow();
    subTitleRow[0] = `รายการ Batch — Order ${entry.orderNo} (รวม ${batches.length} Batch · ยอดเบิก ${entry.plannedQty || 0} ม้วน)`;
    aoa.push(subTitleRow);
    merges.push({ s: { r: subTitleIdx, c: 0 }, e: { r: subTitleIdx, c: 12 } });

    if (batches.length === 0) {
      const emptyIdx = aoa.length;
      const emptyRow = createEmptyRow();
      emptyRow[0] = "ยังไม่มีรายการ Batch สำหรับใบสั่งผลิตนี้";
      aoa.push(emptyRow);
      merges.push({ s: { r: emptyIdx, c: 0 }, e: { r: emptyIdx, c: 12 } });
      aoa.push(createEmptyRow());
      continue;
    }

    const paired = pairRowsByStorage(batches);

    // 4. Storage E (left: A-F) | Storage H (right: G-M) group header row
    const groupHeaderIdx = aoa.length;
    const groupHeaderRow = createEmptyRow();
    groupHeaderRow[0] = `Storage E (${paired.storageERows.length})`;
    groupHeaderRow[6] = `Storage H (${paired.storageHRows.length})`;
    aoa.push(groupHeaderRow);
    merges.push({ s: { r: groupHeaderIdx, c: 0 }, e: { r: groupHeaderIdx, c: 5 } });
    merges.push({ s: { r: groupHeaderIdx, c: 6 }, e: { r: groupHeaderIdx, c: 12 } });

    // 5. Storage E / H column sub-header row
    const subHeaderIdx = aoa.length;
    aoa.push([
      "ยืนยันส่งจ่ายออก",
      "Batch",
      "น้ำหนัก (kg)",
      "Layout",
      "(Text) สภาพสินค้า",
      "",
      "ยืนยันส่งจ่ายออก",
      "Batch",
      "น้ำหนัก (kg)",
      "Layout",
      "(Text) สภาพสินค้า",
      "",
      "",
    ]);
    merges.push({ s: { r: subHeaderIdx, c: 4 }, e: { r: subHeaderIdx, c: 5 } });
    merges.push({ s: { r: subHeaderIdx, c: 10 }, e: { r: subHeaderIdx, c: 12 } });

    // 6. Paired Storage E / H Batch rows
    for (let i = 0; i < paired.rowCount; i++) {
      const eRow = paired.storageERows[i];
      const hRow = paired.storageHRows[i];
      const rowIdx = aoa.length;
      const r = createEmptyRow();

      if (eRow) {
        r[0] = eRow.isConfirmedForIssue ? CONFIRMED_FOR_ISSUE_LABEL : "";
        r[1] = eRow.batch || "-";
        r[2] = eRow.weightKg > 0 ? eRow.weightKg : "-";
        r[3] = eRow.layout || "-";
        r[4] = eRow.conditionText || "-";
      } else {
        r[0] = "";
        r[1] = "-";
        r[2] = "-";
        r[3] = "-";
        r[4] = "-";
      }

      if (hRow) {
        r[6] = hRow.isConfirmedForIssue ? CONFIRMED_FOR_ISSUE_LABEL : "";
        r[7] = hRow.batch || "-";
        r[8] = hRow.weightKg > 0 ? hRow.weightKg : "-";
        r[9] = hRow.layout || "-";
        r[10] = hRow.conditionText || "-";
      } else {
        r[6] = "";
        r[7] = "-";
        r[8] = "-";
        r[9] = "-";
        r[10] = "-";
      }

      aoa.push(r);
      merges.push({ s: { r: rowIdx, c: 4 }, e: { r: rowIdx, c: 5 } });
      merges.push({ s: { r: rowIdx, c: 10 }, e: { r: rowIdx, c: 12 } });
    }

    // 7. Other / unclassified storage rows (if any)
    if (paired.otherRows.length > 0) {
      const otherTitleIdx = aoa.length;
      const otherTitleRow = createEmptyRow();
      otherTitleRow[0] = `อื่นๆ / ไม่ระบุคลัง E หรือ H (${paired.otherRows.length})`;
      aoa.push(otherTitleRow);
      merges.push({ s: { r: otherTitleIdx, c: 0 }, e: { r: otherTitleIdx, c: 12 } });

      for (const other of paired.otherRows) {
        const otherRowIdx = aoa.length;
        const r = createEmptyRow();
        r[0] = other.isConfirmedForIssue ? CONFIRMED_FOR_ISSUE_LABEL : "";
        r[1] = other.batch || "-";
        r[2] = other.weightKg > 0 ? other.weightKg : "-";
        r[3] = other.layout || "-";
        r[4] = other.conditionText || "-";
        aoa.push(r);
        merges.push({ s: { r: otherRowIdx, c: 4 }, e: { r: otherRowIdx, c: 12 } });
      }
    }

    // Blank spacer row between order cards
    aoa.push(createEmptyRow());
  }

  return {
    aoa,
    merges,
    colWidths: STAGING_EXPORT_COL_WIDTHS,
    orderCount: entries.length,
    batchCount: totalBatches,
    confirmedBatchCount: totalConfirmedBatches,
  };
}
