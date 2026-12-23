export interface FloorBatchValidationResult {
  isValid: boolean;
  selectedCount: number;
  plannedQty: number;
  missingCount: number;
  overCount: number;
}

/**
 * Validates that the Shop Floor has selected enough Batches to fulfill the
 * order's planned quantity before confirming.
 *
 * - If selectedCount < plannedQty -> blocked (`isValid: false`, `missingCount > 0`)
 * - If selectedCount >= plannedQty -> allowed (`isValid: true`, preserving over-plan allowance)
 */
export function validateFloorBatchSelection(
  selectedCount: number,
  plannedQty: number
): FloorBatchValidationResult {
  const safeSelected = Math.max(0, Math.floor(Number(selectedCount) || 0));
  const safePlanned = Math.max(0, Math.floor(Number(plannedQty) || 0));

  if (safePlanned > 0 && safeSelected < safePlanned) {
    return {
      isValid: false,
      selectedCount: safeSelected,
      plannedQty: safePlanned,
      missingCount: safePlanned - safeSelected,
      overCount: 0,
    };
  }

  return {
    isValid: true,
    selectedCount: safeSelected,
    plannedQty: safePlanned,
    missingCount: 0,
    overCount: safePlanned > 0 ? Math.max(0, safeSelected - safePlanned) : 0,
  };
}
