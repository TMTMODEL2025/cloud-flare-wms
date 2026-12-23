export interface SplitConditionText {
  storageE: string;
  storageH: string;
  other: string;
}

const STORAGE_E_PATTERN =
  /^(?:(?:storage|stg|คลัง)\s*e(?:\d*|\b)|e(?:\d+(?:\b|(?=[ก-๙$_\-/]))|\s+|$))/i;

const STORAGE_H_PATTERN =
  /^(?:(?:storage|stg|คลัง)\s*h(?:\d*|\b)|h(?:\d+(?:\b|(?=[ก-๙$_\-/]))|\s+|$))/i;

/**
 * Classifies a coil conditionText string into Storage E (left) and Storage H (right)
 * display buckets without modifying or losing the original verbatim text.
 *
 * Only splits compound strings on safe delimiters (`\n`, `;`, `|`) so `/` inside
 * dates (`21/12`) or order refs (`SSG/26110021`) is never broken apart.
 */
export function splitConditionTextByStorage(rawText?: string | null): SplitConditionText {
  const cleaned = String(rawText ?? "").trim();
  if (!cleaned || cleaned === "-") {
    return { storageE: "", storageH: "", other: "" };
  }

  const segments = cleaned
    .split(/[\n;|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "-");

  if (segments.length === 0) {
    return { storageE: "", storageH: "", other: "" };
  }

  const eParts: string[] = [];
  const hParts: string[] = [];
  const otherParts: string[] = [];

  for (const seg of segments) {
    const isE = STORAGE_E_PATTERN.test(seg);
    const isH = STORAGE_H_PATTERN.test(seg);

    if (isE) {
      eParts.push(seg);
    } else if (isH) {
      hParts.push(seg);
    } else {
      otherParts.push(seg);
    }
  }

  return {
    storageE: eParts.join(" · "),
    storageH: hParts.join(" · "),
    other: otherParts.join(" · "),
  };
}

export function countSplitStorageConditions(
  conditionTexts: Array<string | null | undefined>
): { storageECount: number; storageHCount: number; otherCount: number } {
  let storageECount = 0;
  let storageHCount = 0;
  let otherCount = 0;

  for (const text of conditionTexts) {
    const split = splitConditionTextByStorage(text);
    if (split.storageE) storageECount += 1;
    if (split.storageH) storageHCount += 1;
    if (split.other && !split.storageE && !split.storageH) otherCount += 1;
  }

  return { storageECount, storageHCount, otherCount };
}

export interface PairedStorageRows<T> {
  storageERows: T[];
  storageHRows: T[];
  otherRows: T[];
  rowCount: number;
}

/**
 * Splits rows into Storage E (left) and Storage H (right) lists preserving
 * original row order. Any row that classifies as neither E nor H is kept in
 * `otherRows` so no batch row is ever dropped.
 */
export function pairRowsByStorage<T extends { conditionText?: string | null }>(
  rows: T[]
): PairedStorageRows<T> {
  const storageERows: T[] = [];
  const storageHRows: T[] = [];
  const otherRows: T[] = [];

  for (const row of rows) {
    const split = splitConditionTextByStorage(row.conditionText);
    if (split.storageE) {
      storageERows.push(row);
    } else if (split.storageH) {
      storageHRows.push(row);
    } else {
      otherRows.push(row);
    }
  }

  return {
    storageERows,
    storageHRows,
    otherRows,
    rowCount: Math.max(storageERows.length, storageHRows.length),
  };
}

export interface StorageDisplayColumn<T> {
  storage: "E" | "H";
  label: string;
  rows: T[];
  totalInStorage: number;
}

export interface StorageDisplayLayout<T> {
  mode: "both" | "single_balanced" | "single_one_col" | "none";
  leftColumn: StorageDisplayColumn<T> | null;
  rightColumn: StorageDisplayColumn<T> | null;
  rowCount: number;
  otherRows: T[];
}

function formatSingleStorageRangeLabel(
  storage: "E" | "H",
  startIdx1Based: number,
  endIdx1Based: number,
  total: number
): string {
  if (startIdx1Based === endIdx1Based) {
    return `Storage ${storage} (${startIdx1Based} / ${total})`;
  }
  return `Storage ${storage} (${startIdx1Based}–${endIdx1Based} / ${total})`;
}

/**
 * Builds the side-by-side display columns from a PairedStorageRows result:
 * - Both E and H populated -> left = Storage E, right = Storage H ("both")
 * - Only E or only H populated with >= 2 rows -> splits that single storage evenly
 *   across left & right columns with clear range/storage headers ("single_balanced"),
 *   eliminating the empty ghost column for the unused storage.
 * - Only E or only H populated with 1 row -> single clean column ("single_one_col"),
 *   avoiding an empty second half.
 * - Neither E nor H populated -> "none" (only `otherRows` remain).
 */
export function buildStorageDisplayLayout<T>(
  paired: PairedStorageRows<T>
): StorageDisplayLayout<T> {
  const eLen = paired.storageERows.length;
  const hLen = paired.storageHRows.length;

  if (eLen > 0 && hLen > 0) {
    return {
      mode: "both",
      leftColumn: {
        storage: "E",
        label: `Storage E (${eLen})`,
        rows: paired.storageERows,
        totalInStorage: eLen,
      },
      rightColumn: {
        storage: "H",
        label: `Storage H (${hLen})`,
        rows: paired.storageHRows,
        totalInStorage: hLen,
      },
      rowCount: Math.max(eLen, hLen),
      otherRows: paired.otherRows,
    };
  }

  const singleStorage: "E" | "H" | null = eLen > 0 ? "E" : hLen > 0 ? "H" : null;
  const singleRows = singleStorage === "E" ? paired.storageERows : paired.storageHRows;

  if (!singleStorage || singleRows.length === 0) {
    return {
      mode: "none",
      leftColumn: null,
      rightColumn: null,
      rowCount: 0,
      otherRows: paired.otherRows,
    };
  }

  const total = singleRows.length;
  if (total === 1) {
    return {
      mode: "single_one_col",
      leftColumn: {
        storage: singleStorage,
        label: `Storage ${singleStorage} (1)`,
        rows: singleRows,
        totalInStorage: 1,
      },
      rightColumn: null,
      rowCount: 1,
      otherRows: paired.otherRows,
    };
  }

  const splitAt = Math.ceil(total / 2);
  const leftRows = singleRows.slice(0, splitAt);
  const rightRows = singleRows.slice(splitAt);

  return {
    mode: "single_balanced",
    leftColumn: {
      storage: singleStorage,
      label: formatSingleStorageRangeLabel(singleStorage, 1, splitAt, total),
      rows: leftRows,
      totalInStorage: total,
    },
    rightColumn: {
      storage: singleStorage,
      label: formatSingleStorageRangeLabel(singleStorage, splitAt + 1, total, total),
      rows: rightRows,
      totalInStorage: total,
    },
    rowCount: leftRows.length,
    otherRows: paired.otherRows,
  };
}
