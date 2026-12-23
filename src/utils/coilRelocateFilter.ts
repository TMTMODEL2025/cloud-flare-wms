export interface RelocateFilterableCoil {
  batch: string;
  coilNo?: string;
}

/**
 * Normalizes a barcode / search input for matching on the Relocate Layout tab.
 * Strips invisible control characters, zero-width chars, and surrounding spaces.
 */
export function normalizeRelocateQuery(raw: string): string {
  return String(raw || "")
    .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toUpperCase();
}

/**
 * Filters coils by exact or partial match on batch or coilNo.
 * When a query is present, exact matches are placed before partial matches
 * while preserving the original relative order within each group.
 */
export function filterRelocateCoils<T extends RelocateFilterableCoil>(
  coils: readonly T[],
  rawQuery: string
): T[] {
  const q = normalizeRelocateQuery(rawQuery);
  if (!q) return [...coils];

  const exact: T[] = [];
  const partial: T[] = [];

  for (const coil of coils) {
    const batch = (coil.batch || "").toUpperCase();
    const coilNo = (coil.coilNo || "").toUpperCase();

    if (batch === q || (coilNo && coilNo === q)) {
      exact.push(coil);
    } else if (batch.includes(q) || (coilNo && coilNo.includes(q))) {
      partial.push(coil);
    }
  }

  return exact.length > 0 ? [...exact, ...partial] : partial;
}

/**
 * Determines whether a single coil can be auto-selected when submitting a scan/Enter.
 * - If there is an exact batch/coilNo match, returns that match.
 * - Otherwise, if the filtered list has exactly 1 matching coil, returns it.
 * - Otherwise returns null (0 matches or ambiguous partial matches).
 */
export function findRelocateAutoSelectMatch<T extends RelocateFilterableCoil>(
  filteredCoils: readonly T[],
  rawQuery: string
): T | null {
  const q = normalizeRelocateQuery(rawQuery);
  if (!q || filteredCoils.length === 0) return null;

  const exactMatch = filteredCoils.find(
    (c) =>
      (c.batch || "").toUpperCase() === q ||
      Boolean(c.coilNo && c.coilNo.toUpperCase() === q)
  );
  if (exactMatch) return exactMatch;

  return filteredCoils.length === 1 ? filteredCoils[0] : null;
}

/**
 * Batch-first guard: target location picker / destination input requires >= 1 selected coil.
 */
export function hasSelectedRelocateBatches(selectedBatches: readonly string[]): boolean {
  return selectedBatches.length > 0;
}
