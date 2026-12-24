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

export type StorageBucket = "E" | "H" | "other";

export function getRowStorageBucket(conditionText?: string | null): StorageBucket {
  const split = splitConditionTextByStorage(conditionText);
  if (split.storageE) return "E";
  if (split.storageH) return "H";
  return "other";
}

export interface OrderStorageQuotaInput {
  hasStorageE: boolean;
  hasStorageH: boolean;
  availableECount: number;
  availableHCount: number;
  plannedQty: number;
  savedEQuota?: number;
  savedHQuota?: number;
  draftE?: string;
  draftH?: string;
}

export interface OrderStorageQuotaState {
  hasBoth: boolean;
  singleStorage: "E" | "H" | null;
  eQuota: number | undefined;
  hQuota: number | undefined;
  eDisplayValue: string;
  hDisplayValue: string;
  sumQuota: number;
  plannedQty: number;
  isNegative: boolean;
  isOverPlan: boolean;
  isInvalid: boolean;
  errorMessageTh: string | null;
  errorMessageEn: string | null;
}

function parseQuotaDraftInput(
  raw: string | undefined,
  fallback: number
): { value: number; display: string; isNegative: boolean } {
  if (raw === undefined) {
    const safe = Number.isFinite(fallback) ? Math.max(0, Math.round(fallback)) : 0;
    return { value: safe, display: String(safe), isNegative: false };
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { value: 0, display: "", isNegative: false };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { value: 0, display: raw, isNegative: false };
  }
  if (num < 0) {
    return { value: Math.trunc(num), display: raw, isNegative: true };
  }
  const rounded = Math.round(num);
  return { value: rounded, display: raw, isNegative: false };
}

/**
 * Resolves and validates per-storage coil quotas (Storage E / Storage H):
 * - When both E and H are present: defaults to a valid split up to plannedQty (or saved/draft values)
 *   and validates neither is negative and E + H <= plannedQty.
 * - When only 1 storage (E or H) is present: automatically equals plannedQty (unless overridden)
 *   and validates 0 <= quota <= plannedQty.
 */
export function resolveOrderStorageQuotaState(
  input: OrderStorageQuotaInput
): OrderStorageQuotaState {
  const safePlanned =
    typeof input.plannedQty === "number" && Number.isFinite(input.plannedQty) && input.plannedQty > 0
      ? Math.round(input.plannedQty)
      : 0;
  const hasBoth = Boolean(input.hasStorageE && input.hasStorageH);
  const singleStorage: "E" | "H" | null = hasBoth
    ? null
    : input.hasStorageE
    ? "E"
    : input.hasStorageH
    ? "H"
    : null;

  if (!hasBoth && !singleStorage) {
    return {
      hasBoth: false,
      singleStorage: null,
      eQuota: undefined,
      hQuota: undefined,
      eDisplayValue: "",
      hDisplayValue: "",
      sumQuota: 0,
      plannedQty: safePlanned,
      isNegative: false,
      isOverPlan: false,
      isInvalid: false,
      errorMessageTh: null,
      errorMessageEn: null,
    };
  }

  if (hasBoth) {
    const hasSaved =
      (typeof input.savedEQuota === "number" && Number.isFinite(input.savedEQuota)) ||
      (typeof input.savedHQuota === "number" && Number.isFinite(input.savedHQuota));
    const defaultE = hasSaved
      ? Math.max(0, Math.round(input.savedEQuota ?? 0))
      : Math.min(safePlanned, Math.max(0, input.availableECount));
    const defaultH = hasSaved
      ? Math.max(0, Math.round(input.savedHQuota ?? 0))
      : Math.max(0, Math.min(safePlanned - defaultE, Math.max(0, input.availableHCount)));

    const parsedE = parseQuotaDraftInput(input.draftE, defaultE);
    const parsedH = parseQuotaDraftInput(input.draftH, defaultH);

    const isNegative = parsedE.isNegative || parsedH.isNegative;
    const sumQuota = parsedE.value + parsedH.value;
    const isOverPlan = !isNegative && safePlanned > 0 && sumQuota > safePlanned;
    const isInvalid = isNegative || isOverPlan;

    let errorMessageTh: string | null = null;
    let errorMessageEn: string | null = null;
    if (isNegative) {
      errorMessageTh = "จำนวนม้วนที่เบิกต่อโรงห้ามติดลบ";
      errorMessageEn = "Storage coil quota cannot be negative";
    } else if (isOverPlan) {
      errorMessageTh = `ยอดรวม Storage E + H (${sumQuota} ม้วน) เกินยอดเบิกตามใบสั่ง (${safePlanned} ม้วน)`;
      errorMessageEn = `Storage E + H total (${sumQuota}) exceeds order plan (${safePlanned})`;
    }

    return {
      hasBoth: true,
      singleStorage: null,
      eQuota: parsedE.value,
      hQuota: parsedH.value,
      eDisplayValue: parsedE.display,
      hDisplayValue: parsedH.display,
      sumQuota,
      plannedQty: safePlanned,
      isNegative,
      isOverPlan,
      isInvalid,
      errorMessageTh,
      errorMessageEn,
    };
  }

  // Single storage mode ("E" or "H")
  const savedSingle =
    singleStorage === "E" ? input.savedEQuota : input.savedHQuota;
  const draftSingle = singleStorage === "E" ? input.draftE : input.draftH;
  const defaultSingle =
    typeof savedSingle === "number" && Number.isFinite(savedSingle) && savedSingle >= 0
      ? Math.round(savedSingle)
      : safePlanned;
  const parsedSingle = parseQuotaDraftInput(draftSingle, defaultSingle);

  const isNegative = parsedSingle.isNegative;
  const sumQuota = parsedSingle.value;
  const isOverPlan = !isNegative && safePlanned > 0 && sumQuota > safePlanned;
  const isInvalid = isNegative || isOverPlan;

  let errorMessageTh: string | null = null;
  let errorMessageEn: string | null = null;
  if (isNegative) {
    errorMessageTh = "จำนวนม้วนที่เบิกห้ามติดลบ";
    errorMessageEn = "Storage coil quota cannot be negative";
  } else if (isOverPlan) {
    errorMessageTh = `จำนวนม้วน Storage ${singleStorage} (${sumQuota} ม้วน) เกินยอดเบิกตามใบสั่ง (${safePlanned} ม้วน)`;
    errorMessageEn = `Storage ${singleStorage} quota (${sumQuota}) exceeds order plan (${safePlanned})`;
  }

  return {
    hasBoth: false,
    singleStorage,
    eQuota: singleStorage === "E" ? parsedSingle.value : undefined,
    hQuota: singleStorage === "H" ? parsedSingle.value : undefined,
    eDisplayValue: singleStorage === "E" ? parsedSingle.display : "",
    hDisplayValue: singleStorage === "H" ? parsedSingle.display : "",
    sumQuota,
    plannedQty: safePlanned,
    isNegative,
    isOverPlan,
    isInvalid,
    errorMessageTh,
    errorMessageEn,
  };
}

