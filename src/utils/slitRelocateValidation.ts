import {
  MAX_BASKET_WIDTH_MM,
  formatBasketLayerLocation,
  isBlueBasketBuilding,
  isCradleRackBuilding,
  parseBasketLocation,
} from "../components/slit3d/blueBasketLayout";

export interface RelocateStockRecordLike {
  batch?: string;
  location?: string;
  width?: string;
}

export interface RelocateWidthBatchInput {
  batch: string;
  widthMm: number;
}

export interface RelocateLayerEvaluation {
  layer: 1 | 2;
  finalLocation: string;
  existingCount: number;
  existingUsedWidthMm: number;
  remainingWidthMm: number;
  projectedWidthMm: number;
  overflowMm: number;
  isUnlimitedWidth: boolean;
  isAlreadyFull: boolean;
  isOverflowAfterMove: boolean;
  isBlockedSingleTier: boolean;
  isBlockedEmptyLayer1: boolean;
  canSelect: boolean;
  blockReasonTh: string | null;
  blockReasonEn: string | null;
}

export interface RelocateDestinationEvaluation {
  normalizedRaw: string;
  baseLocation: string;
  isBlueBasket: boolean;
  isOverflow: boolean;
  isCradleRack: boolean;
  isSingleTierOnly: boolean;
  maxWidthMm: number;
  incomingCount: number;
  incomingWidthMm: number;
  effectiveLayer: 1 | 2 | null;
  layer1: RelocateLayerEvaluation;
  layer2: RelocateLayerEvaluation;
  selectedLayerEval: RelocateLayerEvaluation | null;
  canConfirm: boolean;
  confirmBlockReasonTh: string | null;
  confirmBlockReasonEn: string | null;
}

const EXPLICIT_LAYER_SUFFIX_RE = /[-/_ ]?(?:L|LAYER|ชั้น)([12])$/i;

/**
 * Strips any explicit layer suffix (-L1, -L2, /L2, ชั้น2, LAYER1) to obtain the base basket/location code.
 */
export function stripLocationLayerSuffix(rawLoc: string): string {
  return String(rawLoc || "")
    .trim()
    .toUpperCase()
    .replace(EXPLICIT_LAYER_SUFFIX_RE, "")
    .trim();
}

/**
 * Detects whether the user explicitly typed a layer suffix (-L1 / -L2 / ชั้น1 / ชั้น2).
 * Returns null if no explicit layer suffix is present.
 */
export function detectExplicitLocationLayer(rawLoc: string): 1 | 2 | null {
  const cleaned = String(rawLoc || "").trim().toUpperCase();
  if (!cleaned) return null;
  const m = cleaned.match(EXPLICIT_LAYER_SUFFIX_RE);
  if (!m) return null;
  return m[1] === "2" ? 2 : 1;
}

/**
 * Formats the final canonical destination location with its chosen stack layer (L1 or L2).
 * Single-tier locations (E10 cradle racks and OV temporary overflow skids) omit -L1/-L2.
 */
export function buildRelocateFinalLocation(rawLoc: string, layer: 1 | 2): string {
  const trimmed = String(rawLoc || "").trim().toUpperCase();
  if (!trimmed) return "";

  const parsed = parseBasketLocation(trimmed);
  if (parsed) {
    if (parsed.isOverflow || isCradleRackBuilding(parsed.buildingId)) {
      return parsed.basketCode;
    }
    return formatBasketLayerLocation(parsed.basketCode, layer);
  }

  const base = stripLocationLayerSuffix(trimmed);
  if (!base) return "";
  return `${base}-L${layer}`;
}

/**
 * Normalizes a warehouse basket location (after stripping any layer suffix) into a canonical match key
 * so separator/padding/SAP-prefix variations (e.g. "H/A01", "H-A1", "H/OA01", "F/OC13", "F-C13")
 * reliably match the same physical basket.
 */
export function normalizeRelocateBasketMatchKey(rawLoc: string): string {
  const base = stripLocationLayerSuffix(rawLoc)
    .replace(/^อาคาร\s*/i, "")
    .replace(/\s+/g, "");
  if (!base) return "";

  const parsed = parseBasketLocation(base);
  if (parsed) {
    if (parsed.isOverflow) return parsed.basketCode;
    // Strip optional SAP 'O' prefix on 2-letter rows like F-OC13 -> F-C13
    const normalizedRow =
      parsed.rowId.length === 2 && parsed.rowId.startsWith("O")
        ? parsed.rowId.slice(1)
        : parsed.rowId;
    return `${parsed.gateId}-${normalizedRow}${String(parsed.slotNumber).padStart(2, "0")}`;
  }

  // Generic warehouse format: e.g. H/A01, H-A1, H/OE10, I/B2, H1-A01, H-OV01
  const ovMatch = base.match(/^([A-Z]+\d*)[-/_]?OV[-/_]?(\d+)$/i);
  if (ovMatch) {
    return `${ovMatch[1].toUpperCase()}-OV${ovMatch[2].padStart(2, "0")}`;
  }

  const genericMatch = base.match(/^([A-Z]+\d*)[-/_]?(O?[A-Z])[-/_]?(\d{1,3})$/i);
  if (genericMatch) {
    const prefix = genericMatch[1].toUpperCase();
    const rawRow = genericMatch[2].toUpperCase();
    const row = rawRow.length === 2 && rawRow.startsWith("O") ? rawRow.slice(1) : rawRow;
    const slot = genericMatch[3].padStart(2, "0");
    return `${prefix}-${row}${slot}`;
  }

  return base.replace(/[/_\s]+/g, "-");
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Evaluates Layer 1 & Layer 2 occupancy, full-basket blocking, width overflow (2,000 mm cap),
 * and stacking constraints for relocating Slit/Film batches to a destination layout.
 */
export function evaluateRelocateDestination(params: {
  rawDestination: string;
  selectedLayer: 1 | 2 | null;
  relocateBatches: ReadonlyArray<RelocateWidthBatchInput>;
  inboundList: ReadonlyArray<RelocateStockRecordLike>;
  outboundList: ReadonlyArray<RelocateStockRecordLike>;
  resolveWidthMm: (batch: string, recordWidth?: string) => number;
  maxWidthMm?: number;
}): RelocateDestinationEvaluation | null {
  const normalizedRaw = String(params.rawDestination || "").trim().toUpperCase();
  if (!normalizedRaw) return null;

  const maxWidthMm =
    typeof params.maxWidthMm === "number" && params.maxWidthMm > 0
      ? params.maxWidthMm
      : MAX_BASKET_WIDTH_MM;

  const parsedTarget = parseBasketLocation(normalizedRaw);
  const baseLocation = parsedTarget
    ? parsedTarget.basketCode
    : stripLocationLayerSuffix(normalizedRaw);

  if (!baseLocation) return null;

  const targetMatchKey = normalizeRelocateBasketMatchKey(normalizedRaw);

  const isOverflow = Boolean(parsedTarget?.isOverflow);
  const isCradleRack = Boolean(
    parsedTarget && isCradleRackBuilding(parsedTarget.buildingId)
  );
  const isSingleTierOnly = isOverflow || isCradleRack;
  const isBlueBasket = Boolean(
    parsedTarget && isBlueBasketBuilding(parsedTarget.buildingId)
  );

  // Build outbound set and relocate-queue set (so batches being moved aren't double-counted in destination)
  const outboundSet = new Set<string>();
  for (const outRec of params.outboundList) {
    const bKey = String(outRec.batch || "").trim().toUpperCase();
    if (bKey) outboundSet.add(bKey);
  }

  const relocatingBatchSet = new Set<string>();
  let incomingWidthMm = 0;
  for (const item of params.relocateBatches) {
    const bKey = String(item.batch || "").trim().toUpperCase();
    if (!bKey || relocatingBatchSet.has(bKey)) continue;
    relocatingBatchSet.add(bKey);
    const w = Number.isFinite(item.widthMm) && item.widthMm > 0 ? item.widthMm : 0;
    incomingWidthMm += w;
  }
  incomingWidthMm = round1(incomingWidthMm);
  const incomingCount = relocatingBatchSet.size;

  // Deduplicate active inbound stock by batch and aggregate Layer 1 / Layer 2 occupancy for baseLocation
  const seenInboundBatch = new Set<string>();
  let l1Count = 0;
  let l1WidthMm = 0;
  let l2Count = 0;
  let l2WidthMm = 0;

  for (const rec of params.inboundList) {
    const bKey = String(rec.batch || "").trim().toUpperCase();
    if (!bKey || outboundSet.has(bKey) || seenInboundBatch.has(bKey)) continue;
    seenInboundBatch.add(bKey);

    // Exclude batches currently queued for relocation (they will leave their current slot)
    if (relocatingBatchSet.has(bKey)) continue;

    const recLoc = String(rec.location || "").trim().toUpperCase();
    if (!recLoc || recLoc === "-") continue;

    let matchedLayer: 1 | 2 | null = null;
    const recParsed = parseBasketLocation(recLoc);
    if (parsedTarget && recParsed) {
      if (
        recParsed.basketCode === parsedTarget.basketCode ||
        normalizeRelocateBasketMatchKey(recLoc) === targetMatchKey
      ) {
        matchedLayer = recParsed.layer;
      }
    } else if (normalizeRelocateBasketMatchKey(recLoc) === targetMatchKey) {
      matchedLayer = detectExplicitLocationLayer(recLoc) === 2 ? 2 : 1;
    }

    if (matchedLayer === 1) {
      l1Count += 1;
      l1WidthMm += Math.max(0, Number(params.resolveWidthMm(bKey, rec.width)) || 0);
    } else if (matchedLayer === 2) {
      l2Count += 1;
      l2WidthMm += Math.max(0, Number(params.resolveWidthMm(bKey, rec.width)) || 0);
    }
  }

  l1WidthMm = round1(l1WidthMm);
  l2WidthMm = round1(l2WidthMm);

  const buildLayerEval = (layer: 1 | 2): RelocateLayerEvaluation => {
    const existingCount = layer === 1 ? l1Count : l2Count;
    const existingUsedWidthMm = layer === 1 ? l1WidthMm : l2WidthMm;
    const finalLocation = buildRelocateFinalLocation(normalizedRaw, layer);

    const isBlockedSingleTier = layer === 2 && isSingleTierOnly;
    const isBlockedEmptyLayer1 = layer === 2 && isBlueBasket && l1Count === 0;

    const remainingWidthMm = isOverflow
      ? Number.POSITIVE_INFINITY
      : round1(Math.max(0, maxWidthMm - existingUsedWidthMm));
    const projectedWidthMm = round1(existingUsedWidthMm + incomingWidthMm);
    const overflowMm = isOverflow
      ? 0
      : round1(Math.max(0, projectedWidthMm - maxWidthMm));

    const isAlreadyFull = !isOverflow && existingUsedWidthMm >= maxWidthMm;
    const isOverflowAfterMove =
      !isOverflow && incomingWidthMm > 0 && projectedWidthMm > maxWidthMm;

    let blockReasonTh: string | null = null;
    let blockReasonEn: string | null = null;

    if (isBlockedSingleTier) {
      if (isOverflow) {
        blockReasonTh =
          "แคร่เสริมชั่วคราว (OV) วางได้เฉพาะชั้นที่ 1 เท่านั้น ไม่รองรับชั้นที่ 2";
        blockReasonEn =
          "Temporary overflow skids (OV) only support Layer 1 (single-tier).";
      } else {
        blockReasonTh =
          "อาคาร E10 เป็นแคร่เหล็กชั้นเดียว วางได้เฉพาะชั้นที่ 1 เท่านั้น";
        blockReasonEn =
          "Building E10 steel cradle racks only support Layer 1 (single-tier).";
      }
    } else if (isBlockedEmptyLayer1) {
      blockReasonTh =
        "ชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า ห้ามวางชั้นที่ 2 — กรุณาวางชั้นที่ 1 ก่อน";
      blockReasonEn =
        "Layer 1 (L1) is empty. Cannot place on Layer 2 — please place on Layer 1 first.";
    } else if (isAlreadyFull) {
      blockReasonTh = `ตะกร้าชั้นที่ ${layer} เต็มแล้ว (${existingUsedWidthMm.toLocaleString()}/${maxWidthMm.toLocaleString()} มม.) ไม่สามารถย้ายเข้าได้`;
      blockReasonEn = `Layer ${layer} is already full (${existingUsedWidthMm.toLocaleString()}/${maxWidthMm.toLocaleString()} mm).`;
    } else if (isOverflowAfterMove) {
      blockReasonTh = `เกินความจุตะกร้า ${maxWidthMm.toLocaleString()} มม. (หลังย้าย ${projectedWidthMm.toLocaleString()} มม. · เกิน ${overflowMm.toLocaleString()} มม. · คงเหลือรับได้ ${remainingWidthMm.toLocaleString()} มม.)`;
      blockReasonEn = `Exceeds ${maxWidthMm.toLocaleString()} mm capacity by ${overflowMm.toLocaleString()} mm (${remainingWidthMm.toLocaleString()} mm remaining).`;
    }

    const canSelect = blockReasonTh === null;

    return {
      layer,
      finalLocation,
      existingCount,
      existingUsedWidthMm,
      remainingWidthMm,
      projectedWidthMm,
      overflowMm,
      isUnlimitedWidth: isOverflow,
      isAlreadyFull,
      isOverflowAfterMove,
      isBlockedSingleTier,
      isBlockedEmptyLayer1,
      canSelect,
      blockReasonTh,
      blockReasonEn,
    };
  };

  const layer1 = buildLayerEval(1);
  const layer2 = buildLayerEval(2);
  const effectiveLayer: 1 | 2 | null = isSingleTierOnly ? 1 : params.selectedLayer;
  const selectedLayerEval =
    effectiveLayer === 1 ? layer1 : effectiveLayer === 2 ? layer2 : null;

  let confirmBlockReasonTh: string | null = null;
  let confirmBlockReasonEn: string | null = null;

  if (incomingCount === 0) {
    confirmBlockReasonTh = "กรุณาสแกนเพิ่มรายการ Batch ที่ต้องการย้ายอย่างน้อย 1 รายการ";
    confirmBlockReasonEn = "Please scan at least 1 batch to relocate.";
  } else if (!effectiveLayer || !selectedLayerEval) {
    confirmBlockReasonTh =
      "กรุณาเลือกชั้นที่วาง (ชั้นที่ 1 หรือ ชั้นที่ 2) ก่อนยืนยันการย้าย Layout";
    confirmBlockReasonEn =
      "Please select a stack layer (Layer 1 or Layer 2) before confirming relocation.";
  } else if (!selectedLayerEval.canSelect) {
    confirmBlockReasonTh = selectedLayerEval.blockReasonTh;
    confirmBlockReasonEn = selectedLayerEval.blockReasonEn;
  }

  return {
    normalizedRaw,
    baseLocation,
    isBlueBasket,
    isOverflow,
    isCradleRack,
    isSingleTierOnly,
    maxWidthMm,
    incomingCount,
    incomingWidthMm,
    effectiveLayer,
    layer1,
    layer2,
    selectedLayerEval,
    canConfirm: confirmBlockReasonTh === null,
    confirmBlockReasonTh,
    confirmBlockReasonEn,
  };
}
