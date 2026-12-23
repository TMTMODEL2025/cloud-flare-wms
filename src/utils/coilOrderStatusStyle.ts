export type OrderStatusTone = "red" | "yellow" | "green";
export type BatchTextTone = "green" | "red" | "default";

export interface FloorOrderStatusInput {
  isOfficeConfirmed: boolean;
  hasFloorSelection: boolean;
  isFloorLocked: boolean;
}

export interface StagingOrderStatusInput {
  isOfficeConfirmed: boolean;
  isSentToFloor: boolean;
  pendingConfirmCount: number;
}

export interface ConfirmedBatchTextInput {
  isConfirmedContext: boolean;
  isIssued: boolean;
}

export interface OrderHeaderToneClasses {
  cardBorder: string;
  mobileStripBg: string;
  theadBg: string;
  theadBorder: string;
  theadText: string;
  orderNoText: string;
}

/**
 * Determine order header status tone on the Floor ("จ่ายออก") tab:
 * - green: confirmed by Staging ("- เตรียมเบิก") and ready to scan out
 * - yellow: floor has selected Batch(es), awaiting confirmation from Staging
 * - red: sent to floor for selection, not yet selected
 */
export function getFloorOrderStatusTone(
  input: FloorOrderStatusInput
): OrderStatusTone {
  if (input.isOfficeConfirmed) return "green";
  if (input.hasFloorSelection || input.isFloorLocked) return "yellow";
  return "red";
}

/**
 * Determine order header status tone on the Staging ("- เตรียมเบิก") tab:
 * - green: confirmed to floor and ready to scan out
 * - yellow: sent to floor, awaiting selection or confirmation
 * - red: not yet sent to floor
 */
export function getStagingOrderStatusTone(
  input: StagingOrderStatusInput
): OrderStatusTone {
  if (input.isOfficeConfirmed) return "green";
  if (input.isSentToFloor || input.pendingConfirmCount > 0) return "yellow";
  return "red";
}

/**
 * Determine Batch text color tone when inside a confirmed / ready-to-scan context:
 * - green: batch has been scanned out / issued
 * - red: batch has NOT yet been scanned out / issued
 * - default: not in a confirmed context
 */
export function getConfirmedBatchTextTone(
  input: ConfirmedBatchTextInput
): BatchTextTone {
  if (!input.isConfirmedContext) return "default";
  return input.isIssued ? "green" : "red";
}

export const ORDER_HEADER_TONE_CLASSES: Record<
  OrderStatusTone,
  OrderHeaderToneClasses
> = {
  green: {
    cardBorder: "border-emerald-500/75 dark:border-emerald-500/60",
    mobileStripBg: "bg-emerald-50/90 dark:bg-emerald-950/50",
    theadBg: "!bg-emerald-50/95 dark:!bg-emerald-950/55",
    theadBorder: "!border-emerald-300/90 dark:!border-emerald-700/80",
    theadText: "!text-emerald-900 dark:!text-emerald-200",
    orderNoText: "text-emerald-700 dark:text-emerald-300",
  },
  yellow: {
    cardBorder: "border-amber-400/85 dark:border-amber-500/65",
    mobileStripBg: "bg-amber-50/90 dark:bg-amber-950/45",
    theadBg: "!bg-amber-50/95 dark:!bg-amber-950/50",
    theadBorder: "!border-amber-300/90 dark:!border-amber-700/80",
    theadText: "!text-amber-900 dark:!text-amber-200",
    orderNoText: "text-amber-700 dark:text-amber-300",
  },
  red: {
    cardBorder: "border-rose-400/80 dark:border-rose-500/65",
    mobileStripBg: "bg-rose-50/90 dark:bg-rose-950/45",
    theadBg: "!bg-rose-50/95 dark:!bg-rose-950/50",
    theadBorder: "!border-rose-300/90 dark:!border-rose-700/80",
    theadText: "!text-rose-900 dark:!text-rose-200",
    orderNoText: "text-rose-700 dark:text-rose-300",
  },
};

export function getOrderHeaderToneClasses(
  tone: OrderStatusTone
): OrderHeaderToneClasses {
  return ORDER_HEADER_TONE_CLASSES[tone];
}
