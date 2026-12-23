import { cleanBarcode } from "./barcodeUtils";
import {
  isBlueBasketBuilding,
  isCradleRackBuilding,
  parseBasketLocation,
} from "../components/slit3d/blueBasketLayout";
import {
  buildRelocateFinalLocation,
  detectExplicitLocationLayer,
  stripLocationLayerSuffix,
} from "./slitRelocateValidation";
import {
  isValidWarehouseBasketLocation,
  parseWarehouseBasketLocation,
} from "../data/masterBasketStorage";

export interface ScannedExternalLocationInfo {
  normalizedRaw: string;
  baseCode: string;
  isRecognized: boolean;
  isBlueBasket: boolean;
  isSingleTierOnly: boolean;
  isOverflow: boolean;
  buildingId: string | null;
  gateId: string | null;
  rowId: string | null;
  slotNumber: number | null;
  explicitLayer: 1 | 2 | null;
  summaryText: string;
}

export interface ExternalInboundValidationInput {
  rawLocation: string;
  selectedLayer: 1 | 2 | null;
  rawBatch: string;
  isBlueBasket: boolean;
  layer1Count: number;
  isThai: boolean;
}

export type ExternalInboundValidationResult =
  | {
      ok: true;
      cleanBatch: string;
      finalLocation: string;
      effectiveLayer: 1 | 2;
    }
  | {
      ok: false;
      field: "location" | "layer" | "batch";
      message: string;
    };

/**
 * Cleans scanner control characters and surrounding Code39 asterisks from a Location barcode.
 */
export function normalizeScannedLocationBarcode(raw: string): string {
  return String(raw || "")
    .replace(/[\r\n\t\0\x02\x03\x04]+/g, "")
    .trim()
    .replace(/^\*+|\*+$/g, "")
    .trim()
    .toUpperCase();
}

/**
 * Decodes a scanned external-inbound storage location barcode (e.g. "H2/A1", "F-A01", "E9-B02", "E10-A01", "I-A01")
 * into structured metadata and a human-readable Thai/English summary for operator confirmation.
 */
export function describeScannedExternalLocation(
  rawLocation: string,
  isThai: boolean
): ScannedExternalLocationInfo | null {
  const normalizedRaw = normalizeScannedLocationBarcode(rawLocation);
  if (!normalizedRaw) return null;

  const explicitLayer = detectExplicitLocationLayer(normalizedRaw);
  const parsedBlue = parseBasketLocation(normalizedRaw);

  if (parsedBlue) {
    const isBlue = isBlueBasketBuilding(parsedBlue.buildingId);
    const isCradle = isCradleRackBuilding(parsedBlue.buildingId);
    const isOverflow = Boolean(parsedBlue.isOverflow);
    const isSingleTierOnly = isCradle || isOverflow;

    const buildingDisplayTh =
      parsedBlue.buildingId === "H2"
        ? `อาคาร H (ประตู ${parsedBlue.gateId})`
        : `อาคาร ${parsedBlue.buildingId}`;
    const buildingDisplayEn =
      parsedBlue.buildingId === "H2"
        ? `Building H (Gate ${parsedBlue.gateId})`
        : `Building ${parsedBlue.buildingId}`;

    let summaryText: string;
    if (isOverflow) {
      const ovNo = String(parsedBlue.slotNumber).padStart(2, "0");
      summaryText = isThai
        ? `${buildingDisplayTh} · โซนวางชั่วคราว OV${ovNo}`
        : `${buildingDisplayEn} · Overflow OV${ovNo}`;
    } else if (isCradle) {
      summaryText = isThai
        ? `${buildingDisplayTh} · แถว ${parsedBlue.rowId} · ช่องที่ ${parsedBlue.slotNumber} (ชั้นเดียว)`
        : `${buildingDisplayEn} · Row ${parsedBlue.rowId} · Slot ${parsedBlue.slotNumber} (Single-tier)`;
    } else {
      summaryText = isThai
        ? `${buildingDisplayTh} · แถว ${parsedBlue.rowId} · ตะกร้าที่ ${parsedBlue.slotNumber}`
        : `${buildingDisplayEn} · Row ${parsedBlue.rowId} · Basket ${parsedBlue.slotNumber}`;
    }

    return {
      normalizedRaw,
      baseCode: parsedBlue.basketCode,
      isRecognized: true,
      isBlueBasket: isBlue,
      isSingleTierOnly,
      isOverflow,
      buildingId: parsedBlue.buildingId === "H2" ? "H" : parsedBlue.buildingId,
      gateId: parsedBlue.gateId,
      rowId: parsedBlue.rowId,
      slotNumber: parsedBlue.slotNumber,
      explicitLayer,
      summaryText,
    };
  }

  const baseWithoutLayer = stripLocationLayerSuffix(normalizedRaw);
  if (isValidWarehouseBasketLocation(baseWithoutLayer)) {
    const parsedWh = parseWarehouseBasketLocation(baseWithoutLayer);
    const slotNum = parseInt(parsedWh.bNo, 10) || 1;
    const isSingleTierOnly = parsedWh.isOverflow || parsedWh.bId === "E10";
    const summaryText = parsedWh.isOverflow
      ? isThai
        ? `อาคาร ${parsedWh.bId} · โซนวางชั่วคราว OV${parsedWh.bNo}`
        : `Building ${parsedWh.bId} · Overflow OV${parsedWh.bNo}`
      : isThai
      ? `อาคาร ${parsedWh.bId} · แถว ${parsedWh.rId} · ตะกร้าที่ ${slotNum}`
      : `Building ${parsedWh.bId} · Row ${parsedWh.rId} · Basket ${slotNum}`;

    return {
      normalizedRaw,
      baseCode: baseWithoutLayer,
      isRecognized: true,
      isBlueBasket: false,
      isSingleTierOnly,
      isOverflow: parsedWh.isOverflow,
      buildingId: parsedWh.bId,
      gateId: parsedWh.bId,
      rowId: parsedWh.rId,
      slotNumber: slotNum,
      explicitLayer,
      summaryText,
    };
  }

  return {
    normalizedRaw,
    baseCode: baseWithoutLayer || normalizedRaw,
    isRecognized: false,
    isBlueBasket: false,
    isSingleTierOnly: false,
    isOverflow: false,
    buildingId: null,
    gateId: null,
    rowId: null,
    slotNumber: null,
    explicitLayer,
    summaryText: isThai
      ? "ตำแหน่งจัดเก็บกำหนดเอง"
      : "Custom storage location",
  };
}

/**
 * Validates External Inbound submission (Location barcode, stack layer, blue-basket L1-before-L2 rule, and 10-char Batch).
 */
export function validateExternalInboundSubmission(
  input: ExternalInboundValidationInput
): ExternalInboundValidationResult {
  const { rawLocation, selectedLayer, rawBatch, isBlueBasket, layer1Count, isThai } = input;
  const cleanLoc = normalizeScannedLocationBarcode(rawLocation);

  if (!cleanLoc) {
    return {
      ok: false,
      field: "location",
      message: isThai
        ? "กรุณาสแกนหรือระบุบาร์โค้ด Location จัดเก็บ (เช่น H2/A1)"
        : "Please scan or enter storage Location barcode (e.g. H2/A1)",
    };
  }

  const info = describeScannedExternalLocation(cleanLoc, isThai);
  const effectiveLayer: 1 | 2 | null = info?.isSingleTierOnly
    ? 1
    : selectedLayer;

  if (!effectiveLayer) {
    return {
      ok: false,
      field: "layer",
      message: isThai
        ? "กรุณาเลือกชั้นที่วาง (ชั้นที่ 1 หรือ ชั้นที่ 2) ก่อนบันทึกรับเข้า"
        : "Please select a stack layer (Layer 1 or Layer 2) before confirming.",
    };
  }

  if (isBlueBasket && effectiveLayer === 2 && layer1Count === 0) {
    return {
      ok: false,
      field: "layer",
      message: isThai
        ? "ห้ามวางตะกร้าที่มีงานบนชั้น 2 (L2) เนื่องจากชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า กรุณาเลือกวางชั้นที่ 1 (L1) ก่อน"
        : "Cannot place a loaded basket on Layer 2 (L2) while Layer 1 (L1) is empty. Please select Layer 1 (L1) first.",
    };
  }

  const trimmedBatch = String(rawBatch || "").trim().toUpperCase();
  if (!trimmedBatch) {
    return {
      ok: false,
      field: "batch",
      message: isThai
        ? "กรุณาสแกนหรือกรอกรหัส Batch 10 หลัก"
        : "Please scan or enter 10-character Batch code",
    };
  }

  const cleanB = cleanBarcode(trimmedBatch);
  if (!/^[A-Za-z0-9]{10}$/.test(cleanB)) {
    return {
      ok: false,
      field: "batch",
      message: isThai
        ? "รหัส Batch ต้องเป็นตัวอักษร/ตัวเลข 10 หลักเท่านั้น"
        : "Batch must be 10 alphanumeric characters",
    };
  }

  const finalLocation = buildRelocateFinalLocation(cleanLoc, effectiveLayer);
  return {
    ok: true,
    cleanBatch: cleanB,
    finalLocation,
    effectiveLayer,
  };
}
