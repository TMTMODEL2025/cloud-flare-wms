/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Vehicle } from "../types/officer";
import {
  DEFAULT_TIRE_GLOBAL_POLICY,
  MH_TIRE_COMPONENT_TYPES,
  MhTireActiveOrder,
  MhTireComponentType,
  MhTireGlobalPolicy,
  MhTireQtyByType,
  MhTireSkuPolicy,
  MhTireStockRecord,
  MhTireUnitCostByType,
} from "../services/forkliftDataService";
import { isTrailerVehicle } from "./vehicleHelpers";

export type TireStockLevelStatus =
  | "out_of_stock"
  | "critical_min"
  | "below_rop"
  | "normal"
  | "overstock";

export type TireReorderCycleStatus =
  | "none"
  | "scheduled"
  | "due_soon"
  | "overdue"
  | "on_order"
  | "on_order_overdue";

export type TireAgingStatus = "none" | "normal" | "warning" | "expired";

export interface TireEffectivePolicy {
  minStock: number;
  reorderPoint: number;
  maxStock: number;
  reorderWindowDays: number;
  warningBeforeDays: number;
  leadTimeDays: number;
  maxShelfLifeMonths: number;
  shelfWarningMonths: number;
  maxServiceLifeMonths: number;
  maxServiceLifeHours: number;
  storageLocation: string;
  preferredSupplier: string;
  hasCustomOverride: boolean;
}

export interface TireFifoLotItem {
  txId: string;
  transactionNo: string;
  receivedDate: string;
  manufactureDate?: string;
  dotCode?: string;
  lotNo?: string;
  storageLocation?: string;
  supplierOrInvoice?: string;
  originalQty: number;
  remainingQty: number;
  unitCost: number;
  remainingValue: number;
  ageReferenceDate: string;
  ageBasis: "manufacture" | "received";
  shelfAgeDays: number;
  shelfAgeMonths: number;
  shelfStatus: TireAgingStatus;
  isNextPick: boolean;
}

export interface TireStockSkuSummary {
  skuKey: string;
  tireSize: string;
  brand: string;
  inboundTotal: number;
  outboundTotal: number;
  onHand: number;
  hasTypeBreakdown: boolean;
  byType: MhTireQtyByType;
  knownTireTypes: MhTireComponentType[];
  compatibleVehicles: string[];
  latestUnitCost: number;
  latestUnitCostByType: MhTireUnitCostByType;
  weightedAvgUnitCost: number;
  stockValue: number;
  effectivePolicy: TireEffectivePolicy;
  skuPolicyDoc?: MhTireSkuPolicy;
  activeOrder: MhTireActiveOrder | null;
  stockLevelStatus: TireStockLevelStatus;
  // Post-withdrawal replenishment deadline (e.g. must order within 90 days after withdrawal)
  lastInboundDate: string | null;
  lastOutboundDate: string | null;
  lastOutboundQty: number;
  unreplenishedOutboundDate: string | null;
  reorderDueDate: string | null;
  daysUntilReorderDue: number | null;
  daysUntilEta: number | null;
  reorderCycleStatus: TireReorderCycleStatus;
  suggestedOrderQty: number;
  // Usage & Days of Supply (DOS)
  monthlyUsageRate: number;
  daysOfSupply: number | null;
  // FIFO Shelf Aging
  fifoLots: TireFifoLotItem[];
  oldestLot: TireFifoLotItem | null;
  oldestShelfAgeDays: number | null;
  oldestShelfAgeMonths: number | null;
  shelfAgingStatus: TireAgingStatus;
  // Attention flags
  needsLowStockAction: boolean;
  needsReorderCycleAction: boolean;
  needsAgingAction: boolean;
  needsAttention: boolean;
  urgencyRank: number;
}

export interface InServiceTireItem {
  key: string;
  vehicleId: string;
  vehicleDescription: string;
  isTrailer: boolean;
  wheelPosition: string;
  tireSize: string;
  brand: string;
  skuKey: string;
  installedDate: string;
  installedTime: string;
  installedQty: number;
  tireTypesSummary: string;
  installedOperatingHours?: number;
  inServiceDays: number;
  inServiceMonths: number;
  maxServiceLifeMonths: number;
  maxServiceLifeHours: number;
  serviceStatus: "normal" | "warning" | "overdue";
  technician: string;
  transactionNo: string;
  notes?: string;
}

const MS_PER_DAY = 86_400_000;

export function parseYmdToUtcMs(ymd?: string | null): number | null {
  if (!ymd) return null;
  const clean = ymd.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, m - 1, d);
}

export function formatUtcMsToYmd(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToYmd(ymd: string, days: number): string | null {
  const ms = parseYmdToUtcMs(ymd);
  if (ms === null) return null;
  return formatUtcMsToYmd(ms + days * MS_PER_DAY);
}

export function diffDaysBetweenYmd(fromYmd: string, toYmd: string): number | null {
  const fromMs = parseYmdToUtcMs(fromYmd);
  const toMs = parseYmdToUtcMs(toYmd);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

export function getTodayLocalYmd(refDate = new Date()): string {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, "0");
  const d = String(refDate.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Parses a standard 4-digit tire DOT week/year code (WWYY, e.g. "2625" -> week 26 of 2025)
 * into an approximate ISO YYYY-MM-DD manufacture date.
 */
export function parseDotCodeToYmd(dotCode?: string): string | null {
  if (!dotCode) return null;
  const digits = dotCode.replace(/[^0-9]/g, "");
  if (digits.length < 4) return null;
  const last4 = digits.slice(-4);
  const week = Number(last4.slice(0, 2));
  const yy = Number(last4.slice(2, 4));
  if (isNaN(week) || isNaN(yy) || week < 1 || week > 53) return null;
  const year = 2000 + yy;
  const jan1 = Date.UTC(year, 0, 1);
  const approxMs = jan1 + (week - 1) * 7 * MS_PER_DAY;
  return formatUtcMsToYmd(approxMs);
}

export function formatThaiDurationFromDays(totalDays: number): string {
  const safeDays = Math.max(0, Math.round(totalDays));
  if (safeDays < 30) {
    return `${safeDays} วัน`;
  }
  const totalMonths = Math.floor(safeDays / 30.4375);
  const remDays = Math.max(0, Math.round(safeDays - totalMonths * 30.4375));
  if (totalMonths < 12) {
    return remDays > 0 ? `${totalMonths} ด. ${remDays} วัน` : `${totalMonths} เดือน`;
  }
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (months > 0) {
    return `${years} ปี ${months} ด.`;
  }
  return `${years} ปี`;
}

export function formatThaiShortDate(ymd?: string | null): string {
  if (!ymd) return "-";
  const ms = parseYmdToUtcMs(ymd);
  if (ms === null) return ymd;
  const dt = new Date(ms);
  const d = String(dt.getUTCDate()).padStart(2, "0");
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const y = dt.getUTCFullYear();
  return `${d}/${m}/${y}`;
}

export function resolveEffectiveTirePolicy(
  globalPolicy: MhTireGlobalPolicy,
  skuPolicy?: MhTireSkuPolicy,
  fallbackLocation = "",
  fallbackSupplier = ""
): TireEffectivePolicy {
  const gp = globalPolicy || DEFAULT_TIRE_GLOBAL_POLICY;
  const hasCustomOverride = Boolean(
    skuPolicy &&
      (skuPolicy.minStock !== undefined ||
        skuPolicy.reorderPoint !== undefined ||
        skuPolicy.maxStock !== undefined ||
        skuPolicy.reorderWindowDays !== undefined ||
        skuPolicy.warningBeforeDays !== undefined ||
        skuPolicy.leadTimeDays !== undefined ||
        skuPolicy.maxShelfLifeMonths !== undefined ||
        skuPolicy.maxServiceLifeMonths !== undefined ||
        skuPolicy.maxServiceLifeHours !== undefined ||
        Boolean(skuPolicy.storageLocation) ||
        Boolean(skuPolicy.preferredSupplier))
  );

  return {
    minStock: skuPolicy?.minStock ?? gp.defaultMinStock,
    reorderPoint: skuPolicy?.reorderPoint ?? gp.defaultReorderPoint,
    maxStock: skuPolicy?.maxStock ?? gp.defaultMaxStock,
    reorderWindowDays: skuPolicy?.reorderWindowDays ?? gp.defaultReorderWindowDays,
    warningBeforeDays: skuPolicy?.warningBeforeDays ?? gp.defaultWarningBeforeDays,
    leadTimeDays: skuPolicy?.leadTimeDays ?? gp.defaultLeadTimeDays,
    maxShelfLifeMonths: skuPolicy?.maxShelfLifeMonths ?? gp.defaultMaxShelfLifeMonths,
    shelfWarningMonths: gp.defaultShelfWarningMonths,
    maxServiceLifeMonths: skuPolicy?.maxServiceLifeMonths ?? gp.defaultMaxServiceLifeMonths,
    maxServiceLifeHours: skuPolicy?.maxServiceLifeHours ?? gp.defaultMaxServiceLifeHours,
    storageLocation: skuPolicy?.storageLocation || fallbackLocation || "",
    preferredSupplier: skuPolicy?.preferredSupplier || fallbackSupplier || "",
    hasCustomOverride,
  };
}

export function computeTireStockInventory(
  records: MhTireStockRecord[],
  globalPolicy: MhTireGlobalPolicy,
  skuPoliciesByKey: Map<string, MhTireSkuPolicy>,
  compatibleVehiclesBySize: Map<string, string[]>,
  referenceDate = new Date()
): TireStockSkuSummary[] {
  const todayYmd = getTodayLocalYmd(referenceDate);
  const sixMonthsAgoMs = (parseYmdToUtcMs(todayYmd) ?? Date.now()) - 180 * MS_PER_DAY;

  const grouped = new Map<string, MhTireStockRecord[]>();
  records.forEach((rec) => {
    const size = (rec.tireSize || "").trim();
    const brand = (rec.brand || "").trim();
    if (!size || size === "-" || !brand || brand === "-") return;
    const key = `${size}|||${brand}`;
    const list = grouped.get(key);
    if (list) {
      list.push(rec);
    } else {
      grouped.set(key, [rec]);
    }
  });

  const summaries: TireStockSkuSummary[] = [];

  grouped.forEach((skuRecords, skuKey) => {
    const [tireSize, brand] = skuKey.split("|||");

    // Chronological ascending for FIFO calculation
    const asc = [...skuRecords].sort((a, b) => {
      const dtA = `${a.date || ""} ${a.time || ""}`;
      const dtB = `${b.date || ""} ${b.time || ""}`;
      if (dtA !== dtB) return dtA.localeCompare(dtB);
      return (a.updatedAt || "").localeCompare(b.updatedAt || "");
    });
    const desc = [...asc].reverse();

    let inboundTotal = 0;
    let outboundTotal = 0;
    let hasTypeBreakdown = false;
    const byType: MhTireQtyByType = { outer: 0, inner: 0, flap: 0 };
    const knownTypes = new Set<MhTireComponentType>();
    const compatSet = new Set<string>();
    let latestUnitCost = 0;
    let latestUnitCostByType: MhTireUnitCostByType = { outer: 0, inner: 0, flap: 0 };
    let hasLatestInboundCost = false;
    let latestSupplier = "";
    let latestStorageLocation = "";
    let lastInboundDate: string | null = null;
    let lastOutboundDate: string | null = null;
    let lastOutboundQty = 0;
    let outboundQtyLast180d = 0;

    for (const tr of desc) {
      if (tr.transactionType === "Inbound") {
        if (!lastInboundDate && tr.date) lastInboundDate = tr.date;
        if (!latestSupplier && tr.supplierOrInvoice) latestSupplier = tr.supplierOrInvoice;
        if (!latestStorageLocation && tr.storageLocation) {
          latestStorageLocation = tr.storageLocation;
        }
        if (!hasLatestInboundCost) {
          hasLatestInboundCost = true;
          const fallbackUnit = Number(tr.unitCost) || 0;
          latestUnitCost = fallbackUnit;
          if (tr.unitCostByType) {
            latestUnitCostByType = {
              outer: Number(tr.unitCostByType.outer) || fallbackUnit,
              inner: Number(tr.unitCostByType.inner) || fallbackUnit,
              flap: Number(tr.unitCostByType.flap) || fallbackUnit,
            };
          } else {
            latestUnitCostByType = {
              outer: fallbackUnit,
              inner: fallbackUnit,
              flap: fallbackUnit,
            };
          }
        }
      } else {
        if (!lastOutboundDate && tr.date) {
          lastOutboundDate = tr.date;
          lastOutboundQty = Number(tr.qty) || 0;
        }
      }
    }

    const inboundLotsAsc: MhTireStockRecord[] = [];
    asc.forEach((tr) => {
      const qty = Math.max(0, Number(tr.qty) || 0);
      const sign = tr.transactionType === "Inbound" ? 1 : -1;
      if (tr.transactionType === "Inbound") {
        inboundTotal += qty;
        inboundLotsAsc.push(tr);
      } else {
        outboundTotal += qty;
        const txMs = parseYmdToUtcMs(tr.date);
        if (txMs !== null && txMs >= sixMonthsAgoMs) {
          outboundQtyLast180d += qty;
        }
      }

      if (tr.qtyByType) {
        hasTypeBreakdown = true;
        byType.outer += sign * (Number(tr.qtyByType.outer) || 0);
        byType.inner += sign * (Number(tr.qtyByType.inner) || 0);
        byType.flap += sign * (Number(tr.qtyByType.flap) || 0);
      }
      if (Array.isArray(tr.tireTypes)) {
        tr.tireTypes.forEach((t) => knownTypes.add(t));
      }
      if (Array.isArray(tr.compatibleVehicles)) {
        tr.compatibleVehicles.forEach((v) => {
          const clean = v.trim();
          if (clean) compatSet.add(clean);
        });
      }
    });

    const onHand = Math.max(0, inboundTotal - outboundTotal);
    byType.outer = Math.max(0, byType.outer);
    byType.inner = Math.max(0, byType.inner);
    byType.flap = Math.max(0, byType.flap);

    const skuPolicyDoc = skuPoliciesByKey.get(skuKey);
    const effectivePolicy = resolveEffectiveTirePolicy(
      globalPolicy,
      skuPolicyDoc,
      latestStorageLocation,
      latestSupplier
    );

    // FIFO lot queue calculation: consume total outbound from oldest inbound lots first
    let remainingToConsume = outboundTotal;
    const fifoLots: TireFifoLotItem[] = [];
    const maxShelfMonths = effectivePolicy.maxShelfLifeMonths;
    const warningThresholdMonths = Math.max(
      1,
      maxShelfMonths - effectivePolicy.shelfWarningMonths
    );

    inboundLotsAsc.forEach((lot) => {
      const origQty = Math.max(0, Number(lot.qty) || 0);
      if (origQty <= 0) return;
      if (remainingToConsume >= origQty) {
        remainingToConsume -= origQty;
        return;
      }
      const remQty = origQty - remainingToConsume;
      remainingToConsume = 0;

      const parsedMfg =
        (lot.manufactureDate && parseYmdToUtcMs(lot.manufactureDate) !== null
          ? lot.manufactureDate.slice(0, 10)
          : null) || parseDotCodeToYmd(lot.dotCode);
      const ageRefDate = parsedMfg || lot.date || todayYmd;
      const ageDays = Math.max(0, diffDaysBetweenYmd(ageRefDate, todayYmd) ?? 0);
      const ageMonths = Number((ageDays / 30.4375).toFixed(1));
      const unitCost = Number(lot.unitCost) || latestUnitCost || 0;

      let shelfStatus: TireAgingStatus = "normal";
      if (ageMonths >= maxShelfMonths) {
        shelfStatus = "expired";
      } else if (ageMonths >= warningThresholdMonths) {
        shelfStatus = "warning";
      }

      fifoLots.push({
        txId: lot.id,
        transactionNo: lot.transactionNo,
        receivedDate: lot.date || todayYmd,
        manufactureDate: parsedMfg || undefined,
        dotCode: lot.dotCode,
        lotNo: lot.lotNo,
        storageLocation: lot.storageLocation || effectivePolicy.storageLocation || undefined,
        supplierOrInvoice: lot.supplierOrInvoice,
        originalQty: origQty,
        remainingQty: remQty,
        unitCost,
        remainingValue: Math.round(remQty * unitCost),
        ageReferenceDate: ageRefDate,
        ageBasis: parsedMfg ? "manufacture" : "received",
        shelfAgeDays: ageDays,
        shelfAgeMonths: ageMonths,
        shelfStatus,
        isNextPick: fifoLots.length === 0,
      });
    });

    const fifoTotalValue = fifoLots.reduce((sum, lot) => sum + lot.remainingValue, 0);
    const stockValue = fifoLots.length > 0 ? fifoTotalValue : Math.round(onHand * latestUnitCost);
    const weightedAvgUnitCost =
      onHand > 0 ? Math.round(stockValue / onHand) : Math.round(latestUnitCost);

    // Stock level status
    let stockLevelStatus: TireStockLevelStatus = "normal";
    if (onHand <= 0) {
      stockLevelStatus = "out_of_stock";
    } else if (onHand <= effectivePolicy.minStock) {
      stockLevelStatus = "critical_min";
    } else if (onHand <= effectivePolicy.reorderPoint) {
      stockLevelStatus = "below_rop";
    } else if (effectivePolicy.maxStock > 0 && onHand > effectivePolicy.maxStock) {
      stockLevelStatus = "overstock";
    }

    // Active Order & ETA countdown
    const activeOrder = skuPolicyDoc?.activeOrder || null;
    const daysUntilEta =
      activeOrder?.expectedArrivalDate
        ? diffDaysBetweenYmd(todayYmd, activeOrder.expectedArrivalDate)
        : null;

    // Post-withdrawal replenishment deadline calculation:
    // If there has been an Outbound and stock has NOT been fully replenished afterward
    // (either no Inbound after lastOutboundDate, or onHand is still below maxStock)
    let unreplenishedOutboundDate: string | null = null;
    if (lastOutboundDate) {
      const hasInboundAfterLastOutbound =
        lastInboundDate !== null && lastInboundDate > lastOutboundDate;
      const isReplenishedToTarget =
        hasInboundAfterLastOutbound &&
        onHand >= Math.max(effectivePolicy.reorderPoint + 1, effectivePolicy.maxStock);
      if (!isReplenishedToTarget) {
        unreplenishedOutboundDate = lastOutboundDate;
      }
    }

    const reorderDueDate = unreplenishedOutboundDate
      ? addDaysToYmd(unreplenishedOutboundDate, effectivePolicy.reorderWindowDays)
      : null;
    const daysUntilReorderDue = reorderDueDate
      ? diffDaysBetweenYmd(todayYmd, reorderDueDate)
      : null;

    let reorderCycleStatus: TireReorderCycleStatus = "none";
    if (activeOrder) {
      if (daysUntilEta !== null && daysUntilEta < 0) {
        reorderCycleStatus = "on_order_overdue";
      } else {
        reorderCycleStatus = "on_order";
      }
    } else if (daysUntilReorderDue !== null) {
      if (daysUntilReorderDue < 0) {
        reorderCycleStatus = "overdue";
      } else if (daysUntilReorderDue <= effectivePolicy.warningBeforeDays) {
        reorderCycleStatus = "due_soon";
      } else {
        reorderCycleStatus = "scheduled";
      }
    }

    const suggestedOrderQty =
      effectivePolicy.maxStock > onHand
        ? effectivePolicy.maxStock - onHand
        : Math.max(1, lastOutboundQty || effectivePolicy.minStock || 2);

    // Usage rate (last 180 days = 6 months) & Days of Supply (DOS)
    const monthlyUsageRate = Number((outboundQtyLast180d / 6).toFixed(2));
    const dailyUsage = outboundQtyLast180d / 180;
    const daysOfSupply =
      dailyUsage > 0 ? Math.round(onHand / dailyUsage) : onHand > 0 ? null : 0;

    // Oldest FIFO lot age
    const oldestLot = fifoLots.length > 0 ? fifoLots[0] : null;
    const oldestShelfAgeDays = oldestLot ? oldestLot.shelfAgeDays : null;
    const oldestShelfAgeMonths = oldestLot ? oldestLot.shelfAgeMonths : null;
    const shelfAgingStatus: TireAgingStatus = oldestLot ? oldestLot.shelfStatus : "none";

    const needsLowStockAction =
      !activeOrder &&
      (stockLevelStatus === "out_of_stock" ||
        stockLevelStatus === "critical_min" ||
        stockLevelStatus === "below_rop");

    const needsReorderCycleAction =
      reorderCycleStatus === "overdue" ||
      reorderCycleStatus === "due_soon" ||
      reorderCycleStatus === "on_order_overdue";

    const needsAgingAction =
      shelfAgingStatus === "expired" || shelfAgingStatus === "warning";

    const needsAttention =
      needsLowStockAction || needsReorderCycleAction || needsAgingAction;

    // Urgency sort rank (lower number = higher priority at top of table)
    let urgencyRank = 50;
    if (reorderCycleStatus === "overdue" || stockLevelStatus === "out_of_stock") {
      urgencyRank = 10;
    } else if (
      stockLevelStatus === "critical_min" ||
      reorderCycleStatus === "on_order_overdue"
    ) {
      urgencyRank = 20;
    } else if (reorderCycleStatus === "due_soon" || stockLevelStatus === "below_rop") {
      urgencyRank = 30;
    } else if (shelfAgingStatus === "expired") {
      urgencyRank = 35;
    } else if (shelfAgingStatus === "warning") {
      urgencyRank = 40;
    } else if (reorderCycleStatus === "on_order") {
      urgencyRank = 45;
    }

    const compatVehicles =
      compatSet.size > 0
        ? Array.from(compatSet)
        : [...(compatibleVehiclesBySize.get(tireSize) || [])];

    summaries.push({
      skuKey,
      tireSize,
      brand,
      inboundTotal,
      outboundTotal,
      onHand,
      hasTypeBreakdown,
      byType,
      knownTireTypes: MH_TIRE_COMPONENT_TYPES.filter((t) => knownTypes.has(t)),
      compatibleVehicles: compatVehicles,
      latestUnitCost,
      latestUnitCostByType,
      weightedAvgUnitCost,
      stockValue,
      effectivePolicy,
      skuPolicyDoc,
      activeOrder,
      stockLevelStatus,
      lastInboundDate,
      lastOutboundDate,
      lastOutboundQty,
      unreplenishedOutboundDate,
      reorderDueDate,
      daysUntilReorderDue,
      daysUntilEta,
      reorderCycleStatus,
      suggestedOrderQty,
      monthlyUsageRate,
      daysOfSupply,
      fifoLots,
      oldestLot,
      oldestShelfAgeDays,
      oldestShelfAgeMonths,
      shelfAgingStatus,
      needsLowStockAction,
      needsReorderCycleAction,
      needsAgingAction,
      needsAttention,
      urgencyRank,
    });
  });

  return summaries.sort((a, b) => {
    if (a.urgencyRank !== b.urgencyRank) return a.urgencyRank - b.urgencyRank;
    const sizeCmp = a.tireSize.localeCompare(b.tireSize, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (sizeCmp !== 0) return sizeCmp;
    return a.brand.localeCompare(b.brand, undefined, { numeric: true, sensitivity: "base" });
  });
}

export function computeInServiceTires(
  records: MhTireStockRecord[],
  globalPolicy: MhTireGlobalPolicy,
  skuPoliciesByKey: Map<string, MhTireSkuPolicy>,
  vehicleById: Map<string, Vehicle>,
  referenceDate = new Date()
): InServiceTireItem[] {
  const todayYmd = getTodayLocalYmd(referenceDate);

  // Records are sorted newest-first already, but sort defensively
  const outboundsDesc = records
    .filter((tr) => tr.transactionType === "Outbound" && Boolean((tr.vehicleId || "").trim()))
    .sort((a, b) => {
      const dtA = `${a.date || ""} ${a.time || ""}`;
      const dtB = `${b.date || ""} ${b.time || ""}`;
      if (dtA !== dtB) return dtB.localeCompare(dtA);
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });

  const latestBySlot = new Map<string, InServiceTireItem>();

  outboundsDesc.forEach((tr) => {
    const vehicleId = (tr.vehicleId || "").trim();
    const wheelPosition = (tr.wheelPosition || "ไม่ระบุตำแหน่งล้อ").trim();
    const slotKey = `${vehicleId}|||${wheelPosition.toLowerCase()}`;
    if (latestBySlot.has(slotKey)) return;

    const tireSize = (tr.tireSize || "-").trim();
    const brand = (tr.brand || "-").trim();
    const skuKey = `${tireSize}|||${brand}`;
    const policy = resolveEffectiveTirePolicy(globalPolicy, skuPoliciesByKey.get(skuKey));
    const installedDate = tr.date || todayYmd;
    const inServiceDays = Math.max(0, diffDaysBetweenYmd(installedDate, todayYmd) ?? 0);
    const inServiceMonths = Number((inServiceDays / 30.4375).toFixed(1));
    const maxMonths = policy.maxServiceLifeMonths;
    const warningMonths = Math.max(1, maxMonths - 3);

    let serviceStatus: "normal" | "warning" | "overdue" = "normal";
    if (inServiceMonths >= maxMonths) {
      serviceStatus = "overdue";
    } else if (inServiceMonths >= warningMonths) {
      serviceStatus = "warning";
    }

    const vehicle = vehicleById.get(vehicleId);
    const isTrailer = vehicle
      ? isTrailerVehicle(vehicle)
      : vehicleId.toUpperCase().startsWith("TTL");

    let typesSummary = "";
    if (tr.qtyByType) {
      const parts: string[] = [];
      if (tr.qtyByType.outer > 0) parts.push(`ยางนอก ×${tr.qtyByType.outer}`);
      if (tr.qtyByType.inner > 0) parts.push(`ยางใน ×${tr.qtyByType.inner}`);
      if (tr.qtyByType.flap > 0) parts.push(`ยางรอง ×${tr.qtyByType.flap}`);
      typesSummary = parts.join(", ");
    } else if (Array.isArray(tr.tireTypes) && tr.tireTypes.length > 0) {
      typesSummary = tr.tireTypes.join(", ");
    } else {
      typesSummary = `${tr.qty || 1} เส้น`;
    }

    latestBySlot.set(slotKey, {
      key: slotKey,
      vehicleId,
      vehicleDescription: vehicle?.description || "",
      isTrailer,
      wheelPosition,
      tireSize,
      brand,
      skuKey,
      installedDate,
      installedTime: tr.time || "",
      installedQty: Number(tr.qty) || 1,
      tireTypesSummary: typesSummary,
      installedOperatingHours: tr.operatingHours,
      inServiceDays,
      inServiceMonths,
      maxServiceLifeMonths: maxMonths,
      maxServiceLifeHours: policy.maxServiceLifeHours,
      serviceStatus,
      technician: tr.technicianOrReceiver || "-",
      transactionNo: tr.transactionNo,
      notes: tr.notes,
    });
  });

  return Array.from(latestBySlot.values()).sort((a, b) => {
    const rank = (s: "normal" | "warning" | "overdue") =>
      s === "overdue" ? 0 : s === "warning" ? 1 : 2;
    if (rank(a.serviceStatus) !== rank(b.serviceStatus)) {
      return rank(a.serviceStatus) - rank(b.serviceStatus);
    }
    if (b.inServiceDays !== a.inServiceDays) return b.inServiceDays - a.inServiceDays;
    return a.vehicleId.localeCompare(b.vehicleId, undefined, { numeric: true });
  });
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const STOCK_STATUS_LABEL_TH: Record<TireStockLevelStatus, string> = {
  out_of_stock: "หมดสต๊อก (Out of Stock)",
  critical_min: "ต่ำกว่าเกณฑ์วิกฤต (Below Min)",
  below_rop: "ถึงจุดสั่งซื้อ (Below ROP)",
  normal: "ปกติ (Normal)",
  overstock: "เกินสต๊อกสูงสุด (Overstock)",
};

const REORDER_STATUS_LABEL_TH: Record<TireReorderCycleStatus, string> = {
  none: "ปกติ",
  scheduled: "อยู่ในรอบนับถอยหลัง",
  due_soon: "ใกล้ครบกำหนดสั่งซื้อ",
  overdue: "เกินกำหนดสั่งซื้อ",
  on_order: "กำลังสั่งซื้อ (On Order)",
  on_order_overdue: "เลยกำหนดรับของ (ETA Overdue)",
};

export function exportTireReorderCsv(
  items: TireStockSkuSummary[],
  onlyNeedingAction: boolean
): number {
  const rows = onlyNeedingAction
    ? items.filter(
        (item) =>
          item.needsLowStockAction ||
          item.needsReorderCycleAction ||
          item.activeOrder !== null
      )
    : items;

  if (rows.length === 0) return 0;

  const headers = [
    "ขนาดยาง (Tire Size)",
    "ยี่ห้อ (Brand)",
    "ตำแหน่งจัดเก็บ (Bin)",
    "คงเหลือรวม (เส้น)",
    "ยางนอก",
    "ยางใน",
    "ยางรอง",
    "Min Stock",
    "จุดสั่งซื้อ (ROP)",
    "Max Stock",
    "จำนวนแนะนำสั่งซื้อ (เส้น)",
    "สถานะสต๊อก",
    "วันที่เบิกล่าสุด",
    "รอบสั่งซื้อหลังเบิก (วัน)",
    "วันครบกำหนดสั่งซื้อ",
    "คงเหลือวันสั่งซื้อ (วัน)",
    "สถานะรอบสั่งซื้อ",
    "อายุเก็บล็อตเก่าสุด (เดือน)",
    "เลขที่ PR",
    "เลขที่ PO",
    "จำนวนที่สั่ง (เส้น)",
    "วันคาดว่าจะได้รับ (ETA)",
    "ซัพพลายเออร์หลัก",
    "ราคาเฉลี่ย/เส้น (บาท)",
    "มูลค่าสต๊อกคงเหลือ (บาท)",
    "รถ/หางลากที่ใช้ร่วมกัน",
  ];

  const csvLines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((item) =>
      [
        item.tireSize,
        item.brand,
        item.effectivePolicy.storageLocation || "-",
        item.onHand,
        item.hasTypeBreakdown ? item.byType.outer : "-",
        item.hasTypeBreakdown ? item.byType.inner : "-",
        item.hasTypeBreakdown ? item.byType.flap : "-",
        item.effectivePolicy.minStock,
        item.effectivePolicy.reorderPoint,
        item.effectivePolicy.maxStock,
        item.suggestedOrderQty,
        STOCK_STATUS_LABEL_TH[item.stockLevelStatus],
        item.lastOutboundDate || "-",
        item.effectivePolicy.reorderWindowDays,
        item.reorderDueDate || "-",
        item.daysUntilReorderDue !== null ? item.daysUntilReorderDue : "-",
        REORDER_STATUS_LABEL_TH[item.reorderCycleStatus],
        item.oldestShelfAgeMonths !== null ? item.oldestShelfAgeMonths : "-",
        item.activeOrder?.prNo || "-",
        item.activeOrder?.poNo || "-",
        item.activeOrder?.orderedQty || "-",
        item.activeOrder?.expectedArrivalDate || "-",
        item.activeOrder?.supplier || item.effectivePolicy.preferredSupplier || "-",
        item.weightedAvgUnitCost,
        item.stockValue,
        item.compatibleVehicles.join(" / ") || "-",
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];

  const bom = "\uFEFF";
  const blob = new Blob([bom + csvLines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const today = getTodayLocalYmd();
  a.href = url;
  a.download = onlyNeedingAction
    ? `forklift_tire_reorder_list_${today}.csv`
    : `forklift_tire_stock_master_${today}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return rows.length;
}
