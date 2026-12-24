import {
  CoilLayoutZone,
  CoilStagingOrder,
  CoilStockRecord,
  CoilTransactionRecord,
} from "../services/coilDataService";
import {
  MACHINE_FRONT_STAGING_SPOTS,
  normalizeMachineFrontStagingLocation,
} from "../components/coil3d/coilWarehouseLayout";

export type StockLayoutFilterGroup = "ALL" | "E" | "H" | "OTHER" | "MACHINE_FRONT";

export interface StockLayoutOption {
  code: string;
  labelTh: string;
  labelEn: string;
  group: Exclude<StockLayoutFilterGroup, "ALL">;
  subtitleTh?: string;
}

export interface StockBatchEditValidationInput {
  originalBatch: string;
  nextBatch: string;
  existingBatches: Iterable<string>;
  weightKg: number | string;
  location: string;
}

export interface StockBatchEditValidationResult {
  valid: boolean;
  normalizedBatch: string;
  normalizedLocation: string;
  normalizedWeightKg: number;
  isBatchRenamed: boolean;
  errorTh?: string;
  errorEn?: string;
}

export interface StockBatchDependencyItem {
  batch: string;
  status: CoilStockRecord["status"];
  linkedOrders: Array<{
    orderNo: string;
    machineId: string;
    status: string;
  }>;
  totalTxCount: number;
  issueTxCount: number;
}

export interface StockBatchDependencySummary {
  items: StockBatchDependencyItem[];
  linkedOrderNos: string[];
  batchesWithOrders: string[];
  batchesWithIssueHistory: string[];
  hasWarnings: boolean;
}

/**
 * Validates edits to a Stock record's Batch code, weight, and location.
 * Prevents empty/invalid Batch codes and duplicate collisions against other existing batches.
 */
export function validateStockBatchEdit(
  input: StockBatchEditValidationInput
): StockBatchEditValidationResult {
  const originalKey = String(input.originalBatch || "").trim().toUpperCase();
  const normalizedBatch = String(input.nextBatch || "").trim().toUpperCase();
  const isBatchRenamed = normalizedBatch !== originalKey;

  const rawLoc = String(input.location || "").trim();
  const stagingNorm = normalizeMachineFrontStagingLocation(rawLoc);
  const normalizedLocation = !rawLoc || rawLoc === "-"
    ? "-"
    : stagingNorm || rawLoc.toUpperCase();

  const parsedWeight =
    typeof input.weightKg === "number"
      ? input.weightKg
      : Number(String(input.weightKg || "0").replace(/,/g, "").trim());
  const normalizedWeightKg = Number.isFinite(parsedWeight) ? parsedWeight : NaN;

  if (!normalizedBatch) {
    return {
      valid: false,
      normalizedBatch,
      normalizedLocation,
      normalizedWeightKg: Number.isFinite(normalizedWeightKg) ? normalizedWeightKg : 0,
      isBatchRenamed,
      errorTh: "กรุณาระบุรหัส Batch / Barcode",
      errorEn: "Please enter a Batch / Barcode",
    };
  }

  if (!/^[A-Z0-9\-_]{1,20}$/.test(normalizedBatch)) {
    return {
      valid: false,
      normalizedBatch,
      normalizedLocation,
      normalizedWeightKg: Number.isFinite(normalizedWeightKg) ? normalizedWeightKg : 0,
      isBatchRenamed,
      errorTh: "รหัส Batch ใช้ได้เฉพาะตัวอักษร A-Z, ตัวเลข 0-9, ขีด (-) หรือ (_) ไม่เกิน 20 หลัก",
      errorEn: "Batch must use A-Z, 0-9, '-' or '_' (max 20 chars)",
    };
  }

  if (isBatchRenamed) {
    const existingSet = new Set<string>();
    for (const b of input.existingBatches) {
      const key = String(b || "").trim().toUpperCase();
      if (key) existingSet.add(key);
    }
    if (existingSet.has(normalizedBatch)) {
      return {
        valid: false,
        normalizedBatch,
        normalizedLocation,
        normalizedWeightKg: Number.isFinite(normalizedWeightKg) ? normalizedWeightKg : 0,
        isBatchRenamed,
        errorTh: `รหัส Batch "${normalizedBatch}" ซ้ำกับรายการที่มีอยู่ในสต๊อกแล้ว`,
        errorEn: `Batch "${normalizedBatch}" already exists in stock`,
      };
    }
  }

  if (!Number.isFinite(normalizedWeightKg) || normalizedWeightKg < 0) {
    return {
      valid: false,
      normalizedBatch,
      normalizedLocation,
      normalizedWeightKg: 0,
      isBatchRenamed,
      errorTh: "น้ำหนักต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป",
      errorEn: "Weight must be a non-negative number",
    };
  }

  return {
    valid: true,
    normalizedBatch,
    normalizedLocation,
    normalizedWeightKg,
    isBatchRenamed,
  };
}

/**
 * Inspects staging orders and transaction history to warn operators before deleting
 * batches that are still referenced by pick lists or have outbound/issue history.
 */
export function findBatchDependencies(
  coils: CoilStockRecord[],
  stagingOrders: CoilStagingOrder[],
  transactions: CoilTransactionRecord[]
): StockBatchDependencySummary {
  const items: StockBatchDependencyItem[] = [];
  const linkedOrderNoSet = new Set<string>();
  const batchesWithOrders: string[] = [];
  const batchesWithIssueHistory: string[] = [];

  for (const coil of coils) {
    const batchKey = String(coil.batch || "").trim().toUpperCase();
    if (!batchKey) continue;

    const linkedOrders: StockBatchDependencyItem["linkedOrders"] = [];
    for (const ord of stagingOrders) {
      const matchedInItems = (ord.items || []).some(
        (itm) => String(itm.batch || "").trim().toUpperCase() === batchKey
      );
      const matchedInCandidates =
        Array.isArray(ord.floorCandidateBatches) &&
        ord.floorCandidateBatches.some(
          (cand) => String(cand.batch || "").trim().toUpperCase() === batchKey
        );
      const matchedInFloorSelected =
        Array.isArray(ord.floorSelectedBatches) &&
        ord.floorSelectedBatches.some(
          (b) => String(b || "").trim().toUpperCase() === batchKey
        );
      const matchedInOfficeConfirmed =
        Array.isArray(ord.officeConfirmedBatches) &&
        ord.officeConfirmedBatches.some(
          (b) => String(b || "").trim().toUpperCase() === batchKey
        );
      const matched =
        matchedInItems ||
        matchedInCandidates ||
        matchedInFloorSelected ||
        matchedInOfficeConfirmed;
      if (matched) {
        linkedOrders.push({
          orderNo: ord.orderNo,
          machineId: ord.machineId,
          status: ord.status,
        });
        linkedOrderNoSet.add(ord.orderNo);
      }
    }

    let totalTxCount = 0;
    let issueTxCount = 0;
    for (const tx of transactions) {
      if (String(tx.batch || "").trim().toUpperCase() !== batchKey) continue;
      totalTxCount += 1;
      if (tx.txType === "issue" || tx.txType === "staging") {
        issueTxCount += 1;
      }
    }
    if (coil.status === "issued" && issueTxCount === 0) {
      issueTxCount = 1;
    }

    if (linkedOrders.length > 0) {
      batchesWithOrders.push(batchKey);
    }
    if (issueTxCount > 0 || coil.status === "issued") {
      batchesWithIssueHistory.push(batchKey);
    }

    items.push({
      batch: batchKey,
      status: coil.status,
      linkedOrders,
      totalTxCount,
      issueTxCount,
    });
  }

  return {
    items,
    linkedOrderNos: Array.from(linkedOrderNoSet),
    batchesWithOrders,
    batchesWithIssueHistory,
    hasWarnings: batchesWithOrders.length > 0 || batchesWithIssueHistory.length > 0,
  };
}

/**
 * Rewrites references to `oldBatch` -> `newBatch` across staging orders when a misspelled
 * Batch code is corrected. Returns only the orders that were actually modified.
 */
export function rewriteStagingOrdersForBatchRename(
  stagingOrders: CoilStagingOrder[],
  oldBatch: string,
  newBatch: string
): CoilStagingOrder[] {
  const oldKey = String(oldBatch || "").trim().toUpperCase();
  const newKey = String(newBatch || "").trim().toUpperCase();
  if (!oldKey || !newKey || oldKey === newKey) return [];

  const updatedOrders: CoilStagingOrder[] = [];
  const nowIso = new Date().toISOString();

  const replaceArray = (arr?: string[]): { next?: string[]; changed: boolean } => {
    if (!Array.isArray(arr)) return { next: arr, changed: false };
    let changed = false;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const val of arr) {
      const k = String(val || "").trim().toUpperCase();
      const mapped = k === oldKey ? newKey : val;
      if (k === oldKey) changed = true;
      const dedupKey = String(mapped || "").trim().toUpperCase();
      if (dedupKey && !seen.has(dedupKey)) {
        seen.add(dedupKey);
        out.push(mapped);
      }
    }
    return { next: changed ? out : arr, changed };
  };

  for (const ord of stagingOrders) {
    let orderChanged = false;
    const nextItems = (ord.items || []).map((itm) => {
      if (String(itm.batch || "").trim().toUpperCase() === oldKey) {
        orderChanged = true;
        return { ...itm, batch: newKey };
      }
      return itm;
    });

    let nextFloorCandidateBatches = ord.floorCandidateBatches;
    if (Array.isArray(ord.floorCandidateBatches)) {
      let candChanged = false;
      const mapped = ord.floorCandidateBatches.map((cand) => {
        if (String(cand.batch || "").trim().toUpperCase() === oldKey) {
          candChanged = true;
          return { ...cand, batch: newKey };
        }
        return cand;
      });
      if (candChanged) {
        nextFloorCandidateBatches = mapped;
        orderChanged = true;
      }
    }

    const floorSel = replaceArray(ord.floorSelectedBatches);
    if (floorSel.changed) orderChanged = true;

    const officeConf = replaceArray(ord.officeConfirmedBatches);
    if (officeConf.changed) orderChanged = true;

    const excluded = replaceArray(ord.excludedBatches);
    if (excluded.changed) orderChanged = true;

    if (orderChanged) {
      updatedOrders.push({
        ...ord,
        items: nextItems,
        floorCandidateBatches: nextFloorCandidateBatches,
        floorSelectedBatches: floorSel.next,
        officeConfirmedBatches: officeConf.next,
        excludedBatches: excluded.next,
        updatedAt: nowIso,
      });
    }
  }

  return updatedOrders;
}

/**
 * Classifies a Layout Bay / Warehouse code into filter groups (E, H, OTHER, MACHINE_FRONT)
 * for the Stock tab's Layout selector.
 */
export function classifyStockLayoutGroup(
  code: string
): Exclude<StockLayoutFilterGroup, "ALL"> {
  if (normalizeMachineFrontStagingLocation(code)) {
    return "MACHINE_FRONT";
  }
  const upper = String(code || "").trim().toUpperCase();
  if (/^(E7|E8|CL1|CL2)/.test(upper)) return "E";
  if (/^(H7|H8|H9|H10)/.test(upper)) return "H";
  return "OTHER";
}

/**
 * Builds the unified, deduplicated list of selectable Layout / Storage destinations
 * combining Warehouse Doors (E7, E8, H9, H10, H7, 05, 21), configured Layout Zones,
 * and all 10 Machine-Front Staging spots.
 */
export function buildStockLayoutOptions(layoutZones: CoilLayoutZone[]): StockLayoutOption[] {
  const seen = new Set<string>();
  const options: StockLayoutOption[] = [];

  const pushUnique = (opt: StockLayoutOption) => {
    const key = opt.code.trim().toUpperCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    options.push(opt);
  };

  // 1. Standard Warehouse Doors (Rows 1-4 quick codes + Door codes)
  const doorDefs: Array<{
    door: string;
    group: "E" | "H" | "OTHER";
    labelTh: string;
    labelEn: string;
  }> = [
    { door: "E7", group: "E", labelTh: "ประตู E7", labelEn: "Door E7" },
    { door: "E8", group: "E", labelTh: "ประตู E8", labelEn: "Door E8" },
    { door: "H9", group: "H", labelTh: "ประตู H9", labelEn: "Door H9" },
    { door: "H10", group: "H", labelTh: "ประตู H10", labelEn: "Door H10" },
    { door: "H7", group: "H", labelTh: "ประตู H7", labelEn: "Door H7" },
    { door: "05", group: "OTHER", labelTh: "อาคาร 05", labelEn: "Bldg 05" },
    { door: "21", group: "OTHER", labelTh: "อาคาร 21", labelEn: "Bldg 21" },
  ];

  for (const def of doorDefs) {
    for (let r = 1; r <= 4; r++) {
      pushUnique({
        code: `${def.door}/${r}/1/1`,
        labelTh: `${def.door}/${r}/1/1`,
        labelEn: `${def.door}/${r}/1/1`,
        group: def.group,
        subtitleTh: `${def.labelTh} แถว ${r}`,
      });
    }
  }

  // 2. Configured Layout Zones from system
  for (const z of layoutZones) {
    const code = String(z.bayCode || "").trim().toUpperCase();
    if (!code) continue;
    pushUnique({
      code,
      labelTh: code,
      labelEn: code,
      group: classifyStockLayoutGroup(code),
      subtitleTh: z.zoneName || undefined,
    });
  }

  // 3. Machine-Front Staging / Buffer spots (all 10)
  for (const spot of MACHINE_FRONT_STAGING_SPOTS) {
    pushUnique({
      code: spot.code,
      labelTh: spot.labelTh,
      labelEn: spot.labelEn,
      group: "MACHINE_FRONT",
      subtitleTh:
        spot.category === "CL"
          ? "เครื่อง CL"
          : spot.category === "SM"
          ? "เครื่อง SM"
          : "ถนนฝากวาง",
    });
  }

  return options;
}

export function filterStockLayoutOptions(
  options: StockLayoutOption[],
  group: StockLayoutFilterGroup,
  query: string
): StockLayoutOption[] {
  const q = String(query || "").trim().toLowerCase();
  return options.filter((opt) => {
    if (group !== "ALL" && opt.group !== group) return false;
    if (!q) return true;
    const hay = `${opt.code} ${opt.labelTh} ${opt.labelEn} ${opt.subtitleTh || ""}`.toLowerCase();
    return hay.includes(q);
  });
}
