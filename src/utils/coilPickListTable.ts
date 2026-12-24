import type {
  CoilFloorCandidateBatch,
  CoilStagingItem,
  CoilStagingOrder,
} from "../services/coilDataService";

export interface OrderShiftInfo {
  isNightShift: boolean;
  labelTh: "กะดึก" | "กะเช้า";
  labelEn: "Night Shift" | "Day Shift";
  rawWh: string;
}

export interface PickListTableRowData {
  orderNo: string;
  machineId: string;
  materialCode: string;
  batchNoDisplay: string;
  batchNoTooltip: string;
  batchNoList: string[];
  certThickness: string;
  aiming: string;
  width: string;
  qty: number;
  weightKg: number;
  manufacturer: string;
  autoSkin: string;
  grade: string;
  customer: string;
  whStatus: string;
  shift: OrderShiftInfo;
  remark: string;
}

/**
 * Resolves work shift from the Excel/Pick-List WH column:
 * - Contains "ดึก" => กะดึก (Night Shift)
 * - Empty or does not contain "ดึก" => กะเช้า (Day Shift)
 */
export function resolveWhShiftInfo(whValue?: string | null): OrderShiftInfo {
  const raw = String(whValue ?? "").trim();
  const isNightShift = raw.includes("ดึก");
  return {
    isNightShift,
    labelTh: isNightShift ? "กะดึก" : "กะเช้า",
    labelEn: isNightShift ? "Night Shift" : "Day Shift",
    rawWh: raw,
  };
}

export const NIGHT_SHIFT_WH_TOKEN = "ดึก";

/**
 * Normalizes a pasted/edited WH value into the production plan checkbox state:
 * - Contains "ดึก" => "ดึก" (Checked = Night Shift)
 * - Otherwise => "" (Unchecked = Day Shift)
 */
export function normalizeImportShiftWhStatus(whValue?: string | null): "" | "ดึก" {
  return resolveWhShiftInfo(whValue).isNightShift ? NIGHT_SHIFT_WH_TOKEN : "";
}

/**
 * Maps the WH / Shift checkbox boolean into stored whStatus value:
 * - false (unchecked) => "" (Day Shift / กะเช้า)
 * - true (checked) => "ดึก" (Night Shift / กะดึก)
 */
export function toggleImportShiftWhStatus(isNightShift: boolean): "" | "ดึก" {
  return isNightShift ? NIGHT_SHIFT_WH_TOKEN : "";
}

export function resolveOrderWhValue(order: CoilStagingOrder): string {
  const items = order.items || [];
  for (const itm of items) {
    const wh = String(itm.whStatus ?? "").trim();
    if (wh.includes("ดึก")) return wh;
  }
  for (const itm of items) {
    const wh = String(itm.whStatus ?? "").trim();
    if (wh && wh !== "-") return wh;
  }
  return "";
}

export interface ShiftOrderSummary {
  dayOrderCount: number;
  nightOrderCount: number;
  dayCoilCount: number;
  nightCoilCount: number;
}

/**
 * Summarizes Day Shift vs Night Shift order and coil totals using the canonical WH shift logic.
 */
export function summarizeOrdersByShift(
  orders: ReadonlyArray<CoilStagingOrder>
): ShiftOrderSummary {
  let dayOrderCount = 0;
  let nightOrderCount = 0;
  let dayCoilCount = 0;
  let nightCoilCount = 0;

  for (const ord of orders) {
    const shift = resolveWhShiftInfo(resolveOrderWhValue(ord));
    const coilCount =
      ord.plannedCoilQty && ord.plannedCoilQty > 0
        ? ord.plannedCoilQty
        : (ord.items || []).length;
    if (shift.isNightShift) {
      nightOrderCount += 1;
      nightCoilCount += coilCount;
    } else {
      dayOrderCount += 1;
      dayCoilCount += coilCount;
    }
  }

  return {
    dayOrderCount,
    nightOrderCount,
    dayCoilCount,
    nightCoilCount,
  };
}

export function resolveOrderRemark(order: CoilStagingOrder): string {
  const orderRemark = String(order.remark ?? "").trim();
  if (orderRemark && orderRemark !== "-") return orderRemark;
  const itemRemarks: string[] = [];
  const seen = new Set<string>();
  for (const itm of order.items || []) {
    const r = String(itm.remark ?? "").trim();
    if (!r || r === "-" || seen.has(r)) continue;
    seen.add(r);
    itemRemarks.push(r);
  }
  return itemRemarks.join(" / ");
}

export interface OfficeConfirmBatchSnapshot {
  weightKg?: number;
  layout?: string;
  conditionText?: string;
  isPlanLockedBatch?: boolean;
  coilNo?: string;
  grade?: string;
  thickness?: string;
  width?: string;
  materialNo?: string;
  manufacturer?: string;
  description?: string;
  storageLocation?: string;
}

export interface BuildOfficeConfirmedOrderOptions {
  timestamp: string;
  confirmedBy?: string;
  snapshotByBatch?: Map<string, OfficeConfirmBatchSnapshot>;
}

function cleanDisplayText(value: string | number | undefined | null): string {
  const s = String(value ?? "").trim();
  if (!s || s === "-") return "-";
  return s;
}

export function normalizeBatchList(batches?: string[] | null): string[] {
  if (!Array.isArray(batches)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of batches) {
    const clean = String(raw || "").trim().toUpperCase();
    if (!clean || clean === "-" || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

/**
 * Computes a monotonically increasing starting pasteSequence so newly pasted
 * orders preserve their exact pasted row order (base + 0, base + 1, ...)
 * and always sit after previously pasted orders without sorting by Order No.
 */
export function computeNextPasteSequenceBase(
  existingOrders: ReadonlyArray<Pick<CoilStagingOrder, "pasteSequence">>,
  nowMs: number = Date.now()
): number {
  let maxSeq = 0;
  for (const ord of existingOrders) {
    if (typeof ord.pasteSequence === "number" && Number.isFinite(ord.pasteSequence)) {
      if (ord.pasteSequence > maxSeq) maxSeq = ord.pasteSequence;
    }
  }
  const timeBase = Math.max(1, Math.floor(nowMs)) * 1000;
  return Math.max(timeBase, maxSeq + 1000);
}

function getLegacyOrderChronoKey(order: CoilStagingOrder): number | null {
  const dateStr = String(order.createdDate || "").trim();
  const timeStr = String(order.createdAt || "").trim();
  if (!dateStr) return null;
  const isoCandidate = timeStr ? `${dateStr}T${timeStr}` : `${dateStr}T00:00:00`;
  const parsed = Date.parse(isoCandidate);
  if (!Number.isFinite(parsed)) return null;
  return parsed * 1000;
}

/**
 * Orders CoilStagingOrder strictly in exact paste / import order (pasteSequence ascending).
 * Never sorts by orderNo ascending or descending.
 * Legacy orders without pasteSequence fall back to chronological createdDate/createdAt ascending,
 * preserving relative input order when timestamps match.
 */
export function sortCoilStagingOrdersByPasteOrder(
  orders: ReadonlyArray<CoilStagingOrder>
): CoilStagingOrder[] {
  return orders
    .map((order, index) => ({ order, index }))
    .sort((a, b) => {
      const hasSeqA =
        typeof a.order.pasteSequence === "number" && Number.isFinite(a.order.pasteSequence);
      const hasSeqB =
        typeof b.order.pasteSequence === "number" && Number.isFinite(b.order.pasteSequence);

      if (hasSeqA && hasSeqB) {
        if (a.order.pasteSequence! !== b.order.pasteSequence!) {
          return a.order.pasteSequence! - b.order.pasteSequence!;
        }
        return a.index - b.index;
      }

      if (!hasSeqA && !hasSeqB) {
        const timeA = `${a.order.createdDate || ""} ${a.order.createdAt || ""}`.trim();
        const timeB = `${b.order.createdDate || ""} ${b.order.createdAt || ""}`.trim();
        if (timeA !== timeB) {
          return timeA.localeCompare(timeB);
        }
        return a.index - b.index;
      }

      // One has explicit pasteSequence and the other is a legacy order without pasteSequence.
      const seqVal = hasSeqA ? a.order.pasteSequence! : b.order.pasteSequence!;
      const legacyOrder = hasSeqA ? b.order : a.order;
      const legacyKey = getLegacyOrderChronoKey(legacyOrder);

      if (seqVal >= 1e12 && legacyKey !== null && seqVal !== legacyKey) {
        return hasSeqA ? seqVal - legacyKey : legacyKey - seqVal;
      }

      // Legacy orders existed before pasteSequence was assigned, so keep legacy first.
      return hasSeqA ? 1 : -1;
    })
    .map((entry) => entry.order);
}

/**
 * Returns the Batches sent back from Shop Floor that are eligible for Office confirmation.
 * Issued items are always preserved even if excludedBatches had stale entries.
 */
export function getPendingOfficeConfirmBatches(order: CoilStagingOrder): string[] {
  const excludedSet = new Set(normalizeBatchList(order.excludedBatches));
  const issuedSet = new Set(
    (order.items || [])
      .filter((i) => i.status === "issued")
      .map((i) => String(i.batch || "").trim().toUpperCase())
      .filter((b) => b && b !== "-")
  );

  return normalizeBatchList(order.floorSelectedBatches).filter(
    (b) => !excludedSet.has(b) || issuedSet.has(b)
  );
}

/**
 * True when Office has confirmed the current Shop Floor Batch selection and the confirmed list
 * matches the order's current floorSelectedBatches.
 */
export function isOrderOfficeConfirmed(order: CoilStagingOrder): boolean {
  if (!order.officeConfirmed) return false;
  const confirmed = normalizeBatchList(order.officeConfirmedBatches);
  if (confirmed.length === 0) return false;

  const currentFloor = getPendingOfficeConfirmBatches(order);
  if (currentFloor.length === 0) return true;
  if (currentFloor.length !== confirmed.length) return false;

  const confirmedSet = new Set(confirmed);
  return currentFloor.every((b) => confirmedSet.has(b));
}

/**
 * Returns the effective candidate Batch rows to display on Shop Floor (จ่ายออก).
 * Once Office confirms an order, ONLY Office-confirmed Batches remain on the Shop Floor screen.
 */
export function getEffectiveFloorCandidateBatches(
  order: CoilStagingOrder
): CoilFloorCandidateBatch[] {
  const excludedSet = new Set(normalizeBatchList(order.excludedBatches));
  const issuedSet = new Set(
    (order.items || [])
      .filter((i) => i.status === "issued")
      .map((i) => String(i.batch || "").trim().toUpperCase())
      .filter((b) => b && b !== "-")
  );

  const rawCandidates = (order.floorCandidateBatches || []).filter((c) => {
    const b = String(c.batch || "").trim().toUpperCase();
    if (!b || b === "-") return false;
    return !excludedSet.has(b) || issuedSet.has(b);
  });

  if (!isOrderOfficeConfirmed(order)) {
    return rawCandidates;
  }

  const confirmedBatches = normalizeBatchList(order.officeConfirmedBatches);
  const candidateByBatch = new Map<string, CoilFloorCandidateBatch>();
  for (const c of rawCandidates) {
    const key = String(c.batch || "").trim().toUpperCase();
    if (key && !candidateByBatch.has(key)) {
      candidateByBatch.set(key, { ...c, batch: key });
    }
  }

  const itemByBatch = new Map<string, CoilStagingItem>();
  for (const itm of order.items || []) {
    const key = String(itm.batch || "").trim().toUpperCase();
    if (key && key !== "-" && !itemByBatch.has(key)) {
      itemByBatch.set(key, itm);
    }
  }

  return confirmedBatches.map((batchCode) => {
    const existingCand = candidateByBatch.get(batchCode);
    if (existingCand) return existingCand;

    const matchedItem = itemByBatch.get(batchCode);
    return {
      batch: batchCode,
      weightKg: Number(matchedItem?.weightKg || 0),
      layout:
        matchedItem?.sourceLocation && matchedItem.sourceLocation !== "-"
          ? matchedItem.sourceLocation
          : "-",
      isPlanLockedBatch: matchedItem?.isPlanLockedBatch ? true : undefined,
    };
  });
}

/**
 * Builds the Office-confirmed CoilStagingOrder payload sent back to Shop Floor (จ่ายออก).
 * - Narrows floorCandidateBatches strictly to ONLY the Office-confirmed Batches.
 * - Aligns order.items strictly to those confirmed Batches (keeping issued items as issued, others staged).
 * - Sets officeConfirmed = true, officeConfirmedAt, officeConfirmedBy, and officeConfirmedBatches.
 */
export function buildOfficeConfirmedOrderPayload(
  order: CoilStagingOrder,
  options: BuildOfficeConfirmedOrderOptions
): CoilStagingOrder | null {
  const confirmedBatches = getPendingOfficeConfirmBatches(order);
  if (confirmedBatches.length === 0) return null;

  const existingCandidateByBatch = new Map<string, CoilFloorCandidateBatch>();
  for (const c of order.floorCandidateBatches || []) {
    const key = String(c.batch || "").trim().toUpperCase();
    if (key && !existingCandidateByBatch.has(key)) {
      existingCandidateByBatch.set(key, c);
    }
  }

  const existingItemByBatch = new Map<string, CoilStagingItem>();
  for (const itm of order.items || []) {
    const key = String(itm.batch || "").trim().toUpperCase();
    if (key && key !== "-" && !existingItemByBatch.has(key)) {
      existingItemByBatch.set(key, itm);
    }
  }

  const templateItem = order.items?.[0];
  const plannedQty =
    order.plannedCoilQty && order.plannedCoilQty > 0
      ? order.plannedCoilQty
      : templateItem?.coilQty && templateItem.coilQty > 0
      ? templateItem.coilQty
      : Math.max(1, confirmedBatches.length);

  const nextFloorCandidates: CoilFloorCandidateBatch[] = [];
  const nextItems: CoilStagingItem[] = [];

  confirmedBatches.forEach((batchCode, idx) => {
    const snap = options.snapshotByBatch?.get(batchCode);
    const prevCand = existingCandidateByBatch.get(batchCode);
    const prevItem = existingItemByBatch.get(batchCode);

    const resolvedWeightKg =
      snap && typeof snap.weightKg === "number" && snap.weightKg > 0
        ? snap.weightKg
        : prevCand && Number(prevCand.weightKg) > 0
        ? Number(prevCand.weightKg)
        : prevItem && Number(prevItem.weightKg) > 0
        ? Number(prevItem.weightKg)
        : 0;

    const resolvedLayout =
      snap?.layout && snap.layout !== "-"
        ? snap.layout
        : prevCand?.layout && prevCand.layout !== "-"
        ? prevCand.layout
        : prevItem?.sourceLocation && prevItem.sourceLocation !== "-"
        ? prevItem.sourceLocation
        : "-";

    const resolvedCondition =
      snap?.conditionText && snap.conditionText !== "-"
        ? snap.conditionText
        : prevCand?.conditionText && prevCand.conditionText !== "-"
        ? prevCand.conditionText
        : undefined;

    const resolvedPlanLocked =
      Boolean(prevCand?.isPlanLockedBatch || prevItem?.isPlanLockedBatch || snap?.isPlanLockedBatch) ||
      undefined;

    nextFloorCandidates.push({
      batch: batchCode,
      weightKg: resolvedWeightKg,
      layout: resolvedLayout,
      conditionText: resolvedCondition,
      isPlanLockedBatch: resolvedPlanLocked,
    });

    const isExtra = idx + 1 > plannedQty;
    const slotLabel = isExtra ? `เสริม +${idx + 1 - plannedQty}` : `${idx + 1}/${plannedQty}`;

    if (prevItem) {
      nextItems.push({
        ...prevItem,
        batch: batchCode,
        weightKg: resolvedWeightKg,
        sourceLocation: resolvedLayout,
        bomItem: slotLabel,
        status: prevItem.status === "issued" ? "issued" : "staged",
        stagedAt: prevItem.stagedAt || options.timestamp,
      });
    } else {
      nextItems.push({
        id: `CSI-${order.orderNo}-OFC-${batchCode}-${idx + 1}`,
        batch: batchCode,
        coilNo: snap?.coilNo || "-",
        grade:
          templateItem?.grade && templateItem.grade !== "-"
            ? templateItem.grade
            : snap?.grade || "-",
        thickness:
          templateItem?.thickness && templateItem.thickness !== "-"
            ? templateItem.thickness
            : snap?.thickness || "-",
        width:
          templateItem?.width && templateItem.width !== "-"
            ? templateItem.width
            : snap?.width || "-",
        weightKg: resolvedWeightKg,
        sourceLocation: resolvedLayout,
        status: "staged",
        stagedAt: options.timestamp,
        description: templateItem?.description || snap?.description || "-",
        material: templateItem?.material || snap?.materialNo,
        bomItem: slotLabel,
        unit: templateItem?.unit || "KG",
        storageLocation: templateItem?.storageLocation || snap?.storageLocation || "1101",
        aiming: templateItem?.aiming,
        coilQty: plannedQty,
        plannedTotalWeightKg: templateItem?.plannedTotalWeightKg,
        manufacturer: templateItem?.manufacturer || snap?.manufacturer,
        autoSkin: templateItem?.autoSkin,
        customer: templateItem?.customer,
        customerWeightKg: templateItem?.customerWeightKg,
        remark: templateItem?.remark,
        whStatus: templateItem?.whStatus,
        isPlanLockedBatch: resolvedPlanLocked,
      });
    }
  });

  const allIssued = nextItems.length > 0 && nextItems.every((i) => i.status === "issued");

  return {
    ...order,
    status: allIssued ? "completed" : "in_progress",
    plannedCoilQty: plannedQty,
    items: nextItems,
    sentToFloor: true,
    sentToFloorAt: order.sentToFloorAt || options.timestamp,
    floorCandidateBatches: nextFloorCandidates,
    floorSelectedBatches: confirmedBatches,
    officeConfirmed: true,
    officeConfirmedAt: options.timestamp,
    officeConfirmedBy: (options.confirmedBy || "Office").trim() || "Office",
    officeConfirmedBatches: confirmedBatches,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Extracts the 13 Excel Production Plan columns for a Coil Pick List Order:
 * ใบสั่งผลิต | เครื่องจักร | Material Code | Batch no. | หนา Cert. | Aiming | กว้าง | จำนวน | น้ำหนัก | ผู้ผลิต | Auto skin | Grade | Customer
 */
export function buildPickListTableRow(
  order: CoilStagingOrder,
  fallbackPlannedQty?: number
): PickListTableRowData {
  const items = order.items || [];
  const first = items[0];

  // Collect unique non-empty batch numbers:
  // If Office has confirmed Batches, prioritize officeConfirmedBatches, otherwise items -> floorSelectedBatches
  const itemBatches: string[] = [];
  const seen = new Set<string>();

  if (isOrderOfficeConfirmed(order)) {
    for (const cb of normalizeBatchList(order.officeConfirmedBatches)) {
      if (!seen.has(cb)) {
        seen.add(cb);
        itemBatches.push(cb);
      }
    }
  } else {
    for (const itm of items) {
      const b = String(itm.batch || "").trim();
      if (!b || b === "-") continue;
      const key = b.toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        itemBatches.push(b);
      }
    }
    if (itemBatches.length === 0 && Array.isArray(order.floorSelectedBatches)) {
      for (const fb of order.floorSelectedBatches) {
        const b = String(fb || "").trim();
        if (!b || b === "-") continue;
        const key = b.toUpperCase();
        if (!seen.has(key)) {
          seen.add(key);
          itemBatches.push(b);
        }
      }
    }
  }

  let batchNoDisplay = "-";
  if (itemBatches.length === 1) {
    batchNoDisplay = itemBatches[0];
  } else if (itemBatches.length === 2) {
    batchNoDisplay = itemBatches.join(", ");
  } else if (itemBatches.length > 2) {
    batchNoDisplay = `${itemBatches.slice(0, 2).join(", ")} +${itemBatches.length - 2}`;
  }

  const qty =
    typeof fallbackPlannedQty === "number" && fallbackPlannedQty > 0
      ? fallbackPlannedQty
      : order.plannedCoilQty && order.plannedCoilQty > 0
      ? order.plannedCoilQty
      : first?.coilQty && first.coilQty > 0
      ? first.coilQty
      : items.length;

  // Weight calculation:
  // Multi-slot Excel plan rows copy the same plannedTotalWeightKg onto every slot,
  // whereas distinct locked-batch rows each carry their own weightKg.
  let weightKg = 0;
  if (items.length > 0) {
    const firstPlannedTotal = Number(first?.plannedTotalWeightKg || 0);
    const allShareSamePlannedTotal =
      firstPlannedTotal > 0 &&
      items.every((i) => Number(i.plannedTotalWeightKg || 0) === firstPlannedTotal) &&
      (items.length === qty || items.every((i) => !i.isPlanLockedBatch));

    if (allShareSamePlannedTotal) {
      weightKg = firstPlannedTotal;
    } else {
      weightKg = items.reduce((sum, i) => {
        const w = Number(i.weightKg || 0);
        if (w > 0) return sum + w;
        return sum + Number(i.plannedTotalWeightKg || 0);
      }, 0);
    }
  }

  const whStatus = resolveOrderWhValue(order);
  const shift = resolveWhShiftInfo(whStatus);
  const remark = resolveOrderRemark(order);

  return {
    orderNo: cleanDisplayText(order.orderNo),
    machineId: cleanDisplayText(order.machineId),
    materialCode: cleanDisplayText(first?.material),
    batchNoDisplay,
    batchNoTooltip: itemBatches.join(", "),
    batchNoList: itemBatches,
    certThickness: cleanDisplayText(first?.thickness),
    aiming: cleanDisplayText(first?.aiming),
    width: cleanDisplayText(first?.width),
    qty,
    weightKg: Math.round(weightKg * 1000) / 1000,
    manufacturer: cleanDisplayText(first?.manufacturer),
    autoSkin: cleanDisplayText(first?.autoSkin),
    grade: cleanDisplayText(first?.grade),
    customer: cleanDisplayText(first?.customer),
    whStatus,
    shift,
    remark,
  };
}
