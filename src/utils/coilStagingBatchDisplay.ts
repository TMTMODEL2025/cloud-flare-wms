export interface StagingBatchNoDisplayInput {
  hasSpecifiedPlanBatch: boolean;
  planBatchDisplay: string;
  batchTooltip?: string;
  selectedOrConfirmedCount: number;
  plannedQty: number;
}

export interface StagingBatchNoDisplayResult {
  text: string;
  isCountSummary: boolean;
  tooltip?: string;
}

/**
 * Formats the "Batch no." cell on the "- เตรียมเบิก" Pick List table:
 * - Orders that already specify a Batch in the plan keep showing the actual Batch number(s).
 * - Orders without a specified plan Batch switch to a concise count summary (e.g. "2 Batch")
 *   once selected or confirmed Batches meet/exceed the planned quantity.
 */
export function formatStagingBatchNoDisplay(
  input: StagingBatchNoDisplayInput
): StagingBatchNoDisplayResult {
  const {
    hasSpecifiedPlanBatch,
    planBatchDisplay,
    batchTooltip,
    selectedOrConfirmedCount,
    plannedQty,
  } = input;

  if (
    !hasSpecifiedPlanBatch &&
    plannedQty > 0 &&
    selectedOrConfirmedCount >= plannedQty
  ) {
    return {
      text: `${selectedOrConfirmedCount} Batch`,
      isCountSummary: true,
      tooltip: batchTooltip || (planBatchDisplay !== "-" ? planBatchDisplay : undefined),
    };
  }

  return {
    text: planBatchDisplay || "-",
    isCountSummary: false,
    tooltip: batchTooltip || undefined,
  };
}
