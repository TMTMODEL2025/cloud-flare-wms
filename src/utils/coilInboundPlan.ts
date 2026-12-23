// Pure SAP ZMMR010 (Vendor Packing List) parser & Coil Warehouse Inbound Capacity Engine
// Intentionally free of Firebase / Three.js / DOM runtime dependencies so unit tests run fast via node:test.

export type InboundPlanBuildingGroupId = "E7-E8" | "H9-H10" | "H7" | "05" | "21";

export interface InboundBuildingSpec {
  id: InboundPlanBuildingGroupId;
  labelTh: string;
  labelEn: string;
  doors: string[];
  defaultRowsPerDoor: number;
}

export const INBOUND_BUILDING_SPECS: InboundBuildingSpec[] = [
  {
    id: "E7-E8",
    labelTh: "อาคาร E7 - E8",
    labelEn: "Bay E7 - E8",
    doors: ["E7", "E8"],
    defaultRowsPerDoor: 8,
  },
  {
    id: "H9-H10",
    labelTh: "อาคาร H9 - H10",
    labelEn: "Bay H9 - H10",
    doors: ["H9", "H10"],
    defaultRowsPerDoor: 8,
  },
  {
    id: "H7",
    labelTh: "อาคาร H7",
    labelEn: "Building H7",
    doors: ["H7"],
    defaultRowsPerDoor: 10,
  },
  {
    id: "05",
    labelTh: "อาคาร 05",
    labelEn: "Building 05",
    doors: ["05"],
    defaultRowsPerDoor: 10,
  },
  {
    id: "21",
    labelTh: "อาคาร 21",
    labelEn: "Building 21",
    doors: ["21"],
    defaultRowsPerDoor: 10,
  },
];

export const INBOUND_ALL_DOORS: string[] = INBOUND_BUILDING_SPECS.flatMap((g) => g.doors);

export type InboundStackTier = 1 | 2 | 3 | 4;

export interface CoilInboundPlanItem {
  id: string;
  status: string; // SAP Status (e.g. "N")
  delivDateYmd: string; // Normalized YYYY-MM-DD (e.g. "2026-12-01")
  delivDateRaw: string; // Display date (e.g. "1/12/2026")
  purchDoc: string; // Purch.Doc.
  item: string; // Item
  vendorCode: string; // Vendor
  vendorName: string; // Account Number of Vendor or Creditor
  material: string; // Material
  shortText: string; // Short Text
  heat: string; // Heat
  coilNo: string; // Coil
  grWeightKg: number; // GR Weight (kg)
  countVal: string; // Count.
  remark1: string; // Remark 1
  remark2: string; // Remark 2
  groupFilm: string; // Group Film
  jobNo: string; // Job no
  fileName: string; // File Name
  createDate: string; // Create Date
  createTime: string; // Create Time
  assignedDoor?: string; // Optional planned door: E7, E8, H9, H10, H7, 05, 21
  importedAt: string; // ISO timestamp
}

export interface CoilInboundPlanDateDoc {
  id: string; // e.g. plan_2026-12-01 or plan_2026-12-01_p2
  delivDateYmd: string;
  shardIndex: number;
  itemCount: number;
  totalWeightKg: number;
  items: CoilInboundPlanItem[];
  updatedAt: string;
  updatedBy?: string;
}

export interface Zmmr010ParseResult {
  items: CoilInboundPlanItem[];
  totalRowsRead: number;
  skippedRows: number;
  duplicateCount: number;
  datesDetected: string[];
  totalWeightKg: number;
  warnings: string[];
}

export interface StockSnapshotInput {
  batch: string;
  coilNo?: string;
  location?: string;
  status: "available" | "staged" | "issued" | string;
  weightKg: number;
}

export type InboundArrivalStatus = "pending" | "already_in_stock" | "already_issued";

export type InboundTransportMode = "sea" | "truck" | null;

export const G_STEEL_VENDOR_NAME = "บริษัท จี สตีล จำกัด (มหาชน)";
export const GJ_STEEL_VENDOR_NAME = "บริษัท จี เจ สตีล จำกัด (มหาชน)";

export function resolveInboundVendorName(coilNo?: string, rawVendorName?: string): string {
  const normalizedCoil = String(coilNo || "").trim().toUpperCase();
  if (normalizedCoil.startsWith("00")) {
    return G_STEEL_VENDOR_NAME;
  }
  if (normalizedCoil.startsWith("HB")) {
    return GJ_STEEL_VENDOR_NAME;
  }
  return String(rawVendorName || "").trim() || "-";
}

export function isSsiVendorName(vendorName?: string): boolean {
  const lower = String(vendorName || "").trim().toLowerCase();
  if (!lower) return false;
  return lower.includes("สหวิริยา") || lower.includes("sahaviriya");
}

export interface InboundTransportInfo {
  isSsi: boolean;
  transportMode: InboundTransportMode;
  transportLabelTh: string;
  transportLabelEn: string;
  remark2Name: string;
}

export function resolveInboundTransportInfo(
  vendorName?: string,
  remark2?: string
): InboundTransportInfo {
  const cleanRemark2 = String(remark2 || "").trim();
  if (!isSsiVendorName(vendorName)) {
    return {
      isSsi: false,
      transportMode: null,
      transportLabelTh: "",
      transportLabelEn: "",
      remark2Name: cleanRemark2,
    };
  }
  if (cleanRemark2.length > 0) {
    return {
      isSsi: true,
      transportMode: "sea",
      transportLabelTh: "ทางเรือ",
      transportLabelEn: "Sea",
      remark2Name: cleanRemark2,
    };
  }
  return {
    isSsi: true,
    transportMode: "truck",
    transportLabelTh: "ทางรถ",
    transportLabelEn: "Truck",
    remark2Name: "",
  };
}

export type InboundCoilType = "GI" | "HRC";

export function resolveInboundCoilType(remark1?: string): InboundCoilType {
  return String(remark1 || "").trim().toUpperCase().includes("GI") ? "GI" : "HRC";
}

export interface EnrichedCoilInboundPlanItem extends CoilInboundPlanItem {
  displayVendorName: string;
  isSsiVendor: boolean;
  transportMode: InboundTransportMode;
  transportLabelTh: string;
  transportLabelEn: string;
  remark2Name: string;
  coilType: InboundCoilType;
  arrivalStatus: InboundArrivalStatus;
  matchedStockLocation?: string;
  matchedStockBatch?: string;
}

export type SpaceAdequacyStatus = "sufficient" | "tight" | "overflow";

export interface DailyVendorTransportGroup {
  mode: "sea" | "truck";
  labelTh: string;
  labelEn: string;
  remark2Name: string; // Non-empty for "sea" (each distinct name in Remark 2), "" for "truck"
  totalCoils: number;
  pendingCoils: number;
  totalWeightKg: number;
  pendingWeightKg: number;
}

export interface DailyVendorSummary {
  vendorCode: string;
  vendorName: string;
  isSsi: boolean;
  totalCoils: number;
  pendingCoils: number;
  receivedCoils: number;
  totalWeightKg: number;
  pendingWeightKg: number;
  transportBreakdown: DailyVendorTransportGroup[];
}

export interface SsiTransportSummary {
  totalCoils: number;
  seaTotalCoils: number;
  seaTotalWeightKg: number;
  truckTotalCoils: number;
  truckTotalWeightKg: number;
  seaGroupsByRemark2: DailyVendorTransportGroup[];
}

export interface DailyInboundCapacityRow {
  delivDateYmd: string;
  delivDateDisplay: string;
  totalCoils: number;
  alreadyReceivedCoils: number;
  pendingCoils: number;
  totalWeightKg: number;
  pendingWeightKg: number;
  plannedOutboundCoils: number;
  startingOccupiedCoils: number;
  projectedOccupiedCoils: number;
  freeSlotsAfterDay: number;
  shortageSlots: number;
  utilizationPct: number;
  status: SpaceAdequacyStatus;
  vendors: DailyVendorSummary[];
  assignedByDoor: Record<string, number>;
  unassignedPendingCoils: number;
}

export interface BuildingCapacityStat {
  groupId: InboundPlanBuildingGroupId;
  labelTh: string;
  labelEn: string;
  doors: string[];
  rowCount: number;
  floorCapacitySlots: number;
  totalCapacitySlots: number;
  currentOccupiedCoils: number;
  currentWeightKg: number;
  currentFreeSlots: number;
  allocatedPendingCoils: number;
  allocatedPendingWeightKg: number;
  projectedOccupiedCoils: number;
  projectedFreeSlots: number;
  shortageSlots: number;
  utilizationPct: number;
  status: SpaceAdequacyStatus;
}

export interface DailySummaryTableRow {
  rowKey: string;
  delivDateYmd: string;
  delivDateDisplay: string;
  isFirstRowOfDate: boolean;
  dateRowSpan: number;
  dateStatus: SpaceAdequacyStatus;
  dateFreeSlotsAfterDay: number;
  dateShortageSlots: number;
  dateUtilizationPct: number;
  dateProjectedOccupiedCoils: number;
  vendorName: string;
  isSsi: boolean;
  transportMode: InboundTransportMode;
  transportLabelTh: string;
  transportLabelEn: string;
  remark2Name: string;
  coilType: InboundCoilType;
  totalCoils: number;
  pendingCoils: number;
  totalWeightKg: number;
  pendingWeightKg: number;
}

export interface CoilInboundCapacitySummary {
  baseSlotsPerRow: number;
  stackTier: InboundStackTier;
  floorCapacitySlots: number;
  totalCapacitySlots: number;
  effectiveCapacitySlots: number;
  currentOccupiedCoils: number;
  currentAvailableCoils: number;
  currentStagedCoils: number;
  currentStockWeightKg: number;
  unlocatedStockCoils: number;
  deductedStagedCoils: number;
  startingOccupiedCoils: number;
  currentFreeSlots: number;
  currentUtilizationPct: number;
  totalPlannedCoils: number;
  totalPendingCoils: number;
  totalAlreadyReceivedCoils: number;
  totalPlannedWeightKg: number;
  totalPendingWeightKg: number;
  peakProjectedOccupiedCoils: number;
  minFreeSlotsAcrossDays: number;
  maxShortageSlots: number;
  peakUtilizationPct: number;
  overallStatus: SpaceAdequacyStatus;
  firstOverflowDateYmd: string | null;
  dailyPlan: DailyInboundCapacityRow[];
  dailySummaryRows: DailySummaryTableRow[];
  buildingStats: BuildingCapacityStat[];
  enrichedItems: EnrichedCoilInboundPlanItem[];
  ssiTransportSummary: SsiTransportSummary;
}

export interface CapacitySimulationOptions {
  baseSlotsPerRow?: number;
  stackTier?: InboundStackTier;
  customCapacityOverride?: number | null;
  plannedDailyOutboundCoils?: number;
  deductStagedCoils?: boolean;
}

// ============================================================================
// Pure Capacity Math Helpers
// ============================================================================

export function getRowCapacityForTier(baseSlotsPerRow: number, stackTier: InboundStackTier): number {
  const safeBase = Math.max(6, Math.min(30, Math.round(Number(baseSlotsPerRow) || 12)));
  const safeTier = Math.max(1, Math.min(4, Math.round(Number(stackTier) || 2)));
  let total = 0;
  for (let lv = 1; lv <= safeTier; lv++) {
    total += Math.max(0, safeBase - (lv - 1));
  }
  return total;
}

export function extractDoorFromLocation(location?: string): string {
  const raw = String(location || "").trim().toUpperCase();
  if (!raw) return "";
  for (const door of INBOUND_ALL_DOORS) {
    if (
      raw === door ||
      raw.startsWith(`${door}-`) ||
      raw.startsWith(`${door} `) ||
      raw.startsWith(`${door}/`) ||
      raw.startsWith(`${door}_`)
    ) {
      return door;
    }
  }
  // Match leading token before separator (e.g. "E7R1" or "H10-1-1")
  const match = raw.match(/^(H10|E7|E8|H9|H7|05|21)(?![0-9])/);
  return match ? match[1] : "";
}

export function getBuildingGroupForDoor(door?: string): InboundPlanBuildingGroupId | null {
  const normalized = String(door || "").trim().toUpperCase();
  if (!normalized) return null;
  for (const spec of INBOUND_BUILDING_SPECS) {
    if (spec.doors.includes(normalized)) {
      return spec.id;
    }
  }
  return null;
}

export function evaluateSpaceAdequacy(
  projectedOccupied: number,
  capacity: number
): SpaceAdequacyStatus {
  if (capacity <= 0) {
    return projectedOccupied > 0 ? "overflow" : "sufficient";
  }
  if (projectedOccupied > capacity) {
    return "overflow";
  }
  const pct = (projectedOccupied / capacity) * 100;
  if (pct >= 85) {
    return "tight";
  }
  return "sufficient";
}

// ============================================================================
// Date & Number Normalization Helpers
// ============================================================================

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatYmdToThaiDisplay(ymd: string): string {
  const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd || "-";
  return `${parseInt(m[3], 10)}/${parseInt(m[2], 10)}/${m[1]}`;
}

export function normalizeSapDateToYmd(value: unknown): string {
  if (value === null || value === undefined) return "";

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = value.getUTCMonth() + 1;
    const d = value.getUTCDate();
    return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  // Excel serial date (e.g. 46357 -> 2026-12-01)
  if (typeof value === "number" && Number.isFinite(value) && value > 25000 && value < 80000) {
    const utcMs = Math.round((value - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    }
  }

  const raw = String(value).trim();
  if (!raw) return "";

  // Pure numeric string representing Excel serial date
  if (/^\d{5}(\.\d+)?$/.test(raw)) {
    const serial = parseFloat(raw);
    if (serial > 25000 && serial < 80000) {
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      const dt = new Date(utcMs);
      if (!Number.isNaN(dt.getTime())) {
        return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
      }
    }
  }

  // ISO YYYY-MM-DD (optionally with time)
  const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    let y = parseInt(isoMatch[1], 10);
    if (y >= 2400) y -= 543;
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // DD/MM/YYYY or D/M/YYYY or DD.MM.YYYY or DD-MM-YYYY (SAP / Thai Excel standard)
  const dmyMatch = raw.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{2,4})/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    let y = parseInt(dmyMatch[3], 10);
    if (y < 100) y += 2000;
    if (y >= 2400) y -= 543;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return "";
}

export function parseNumericWeightKg(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 1000) / 1000 : 0;
  }
  const cleaned = String(value ?? "")
    .replace(/,/g, "")
    .replace(/kg/gi, "")
    .trim();
  if (!cleaned) return 0;
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 1000) / 1000 : 0;
}

function cleanCellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(" / ")
    .trim();
}

function sanitizeIdToken(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

// ============================================================================
// RFC-4180 Compliant Delimited Grid Parser (Handles Multiline Quoted Cells!)
// ============================================================================

export function detectDelimiter(text: string): "\t" | "," {
  let inQuotes = false;
  let tabCount = 0;
  let commaCount = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === "\n" || ch === "\r") {
        if (tabCount > 0 || commaCount > 0) break;
      } else if (ch === "\t") {
        tabCount++;
      } else if (ch === ",") {
        commaCount++;
      }
    }
  }
  return tabCount >= commaCount ? "\t" : ",";
}

export function parseDelimitedGrid(rawText: string): string[][] {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  if (!text.trim()) return [];

  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"' && currentField.length === 0) {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentField);
        currentField = "";
      } else if (ch === "\r") {
        if (text[i + 1] === "\n") {
          i++;
        }
        currentRow.push(currentField);
        if (currentRow.some((cell) => cell.trim() !== "")) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = "";
      } else if (ch === "\n") {
        currentRow.push(currentField);
        if (currentRow.some((cell) => cell.trim() !== "")) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = "";
      } else {
        currentField += ch;
      }
    }
  }

  currentRow.push(currentField);
  if (currentRow.some((cell) => cell.trim() !== "")) {
    rows.push(currentRow);
  }

  return rows;
}

// ============================================================================
// SAP ZMMR010 Column Mapping & Row Parser
// ============================================================================

interface Zmmr010ColumnMap {
  status: number;
  delivDate: number;
  purchDoc: number;
  item: number;
  vendorCode: number;
  vendorName: number;
  material: number;
  shortText: number;
  heat: number;
  coilNo: number;
  grWeight: number;
  countVal: number;
  remark1: number;
  remark2: number;
  groupFilm: number;
  jobNo: number;
  fileName: number;
  createDate: number;
  createTime: number;
}

const DEFAULT_ZMMR010_COLUMN_MAP: Zmmr010ColumnMap = {
  status: 0,
  delivDate: 1,
  purchDoc: 2,
  item: 3,
  vendorCode: 4,
  vendorName: 5,
  material: 6,
  shortText: 7,
  heat: 8,
  coilNo: 9,
  grWeight: 10,
  countVal: 11,
  remark1: 12,
  remark2: 13,
  groupFilm: 14,
  jobNo: 15,
  fileName: 16,
  createDate: 17,
  createTime: 18,
};

function normalizeHeaderKey(raw: unknown): string {
  return String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙]+/g, "");
}

function detectZmmr010HeaderRow(
  rows: unknown[][]
): { headerRowIndex: number; colMap: Zmmr010ColumnMap } {
  const maxScan = Math.min(rows.length, 10);
  for (let r = 0; r < maxScan; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || row.length < 4) continue;

    const keys = row.map(normalizeHeaderKey);
    const findIdx = (patterns: string[]): number =>
      keys.findIndex((k) => patterns.some((p) => k === p || k.includes(p)));

    const delivIdx = findIdx(["delivdate", "deliverydate", "วันที่แจ้งเข้า", "วันส่งมอบ"]);
    const coilIdx = findIdx(["coil", "coilno", "เลขม้วน", "เบอร์ม้วน"]);
    const weightIdx = findIdx(["grweight", "grossweight", "weight", "น้ำหนัก"]);
    const vendorNameIdx = findIdx([
      "accountnumberofvendororcreditor",
      "vendorname",
      "suppliername",
      "ชื่อผู้ขาย",
      "ซัพพลายเออร์",
    ]);
    const purchIdx = findIdx(["purchdoc", "purchasedoc", "pono", "po"]);

    const score =
      (delivIdx >= 0 ? 1 : 0) +
      (coilIdx >= 0 ? 1 : 0) +
      (weightIdx >= 0 ? 1 : 0) +
      (vendorNameIdx >= 0 ? 1 : 0) +
      (purchIdx >= 0 ? 1 : 0);

    if (score >= 3) {
      const vendorCodeIdx = keys.findIndex(
        (k, idx) => idx !== vendorNameIdx && (k === "vendor" || k === "vendorcode" || k === "supplier")
      );
      const remark1Idx = keys.findIndex((k) => k === "remark1" || k === "rmk1");
      const remark2Idx = keys.findIndex((k) => k === "remark2" || k === "rmk2");
      const itemIdx = keys.findIndex((k) => k === "item" || k === "poitem");
      const statusIdx = keys.findIndex((k) => k === "status" || k === "สถานะ");
      const materialIdx = keys.findIndex((k) => k === "material" || k === "materialno" || k === "matcode");
      const shortTextIdx = keys.findIndex((k) => k === "shorttext" || k === "description" || k === "matdesc");
      const heatIdx = keys.findIndex((k) => k === "heat" || k === "heatno");
      const countIdx = keys.findIndex((k) => k === "count" || k === "qty");
      const groupFilmIdx = keys.findIndex((k) => k === "groupfilm" || k === "film");
      const jobNoIdx = keys.findIndex((k) => k === "jobno" || k === "job");
      const fileNameIdx = keys.findIndex((k) => k === "filename" || k === "file");
      const createDateIdx = keys.findIndex((k) => k === "createdate");
      const createTimeIdx = keys.findIndex((k) => k === "createtime");

      return {
        headerRowIndex: r,
        colMap: {
          status: statusIdx,
          delivDate: delivIdx,
          purchDoc: purchIdx,
          item: itemIdx,
          vendorCode: vendorCodeIdx,
          vendorName: vendorNameIdx >= 0 ? vendorNameIdx : vendorCodeIdx,
          material: materialIdx,
          shortText: shortTextIdx,
          heat: heatIdx,
          coilNo: coilIdx,
          grWeight: weightIdx,
          countVal: countIdx,
          remark1: remark1Idx,
          remark2: remark2Idx,
          groupFilm: groupFilmIdx,
          jobNo: jobNoIdx,
          fileName: fileNameIdx,
          createDate: createDateIdx,
          createTime: createTimeIdx,
        },
      };
    }
  }

  return {
    headerRowIndex: -1,
    colMap: { ...DEFAULT_ZMMR010_COLUMN_MAP },
  };
}

function readCol(row: unknown[], idx: number): unknown {
  if (idx < 0 || idx >= row.length) return "";
  return row[idx];
}

export function parseZmmr010SheetRows(
  rows: unknown[][],
  importedAtIso = new Date().toISOString()
): Zmmr010ParseResult {
  const warnings: string[] = [];
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      items: [],
      totalRowsRead: 0,
      skippedRows: 0,
      duplicateCount: 0,
      datesDetected: [],
      totalWeightKg: 0,
      warnings: ["ไม่พบข้อมูลตาราง SAP ZMMR010"],
    };
  }

  const { headerRowIndex, colMap } = detectZmmr010HeaderRow(rows);
  const startRow = headerRowIndex >= 0 ? headerRowIndex + 1 : 0;

  const dedupMap = new Map<string, CoilInboundPlanItem>();
  let totalRowsRead = 0;
  let skippedRows = 0;
  let duplicateCount = 0;

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const hasAnyValue = row.some((cell) => String(cell ?? "").trim() !== "");
    if (!hasAnyValue) continue;

    totalRowsRead++;

    const rawDate = readCol(row, colMap.delivDate);
    const delivDateYmd = normalizeSapDateToYmd(rawDate);
    const coilNo = cleanCellText(readCol(row, colMap.coilNo)).toUpperCase();
    const purchDoc = cleanCellText(readCol(row, colMap.purchDoc));
    const item = cleanCellText(readCol(row, colMap.item));
    const vendorName = cleanCellText(readCol(row, colMap.vendorName));
    const vendorCode = cleanCellText(readCol(row, colMap.vendorCode));
    const material = cleanCellText(readCol(row, colMap.material));
    const shortText = cleanCellText(readCol(row, colMap.shortText));
    const grWeightKg = parseNumericWeightKg(readCol(row, colMap.grWeight));

    // Skip totals/footer rows or malformed rows lacking both delivery date and coil/material
    if (!delivDateYmd || (!coilNo && !purchDoc && !material && grWeightKg <= 0)) {
      skippedRows++;
      continue;
    }

    const dedupKey = coilNo
      ? `COIL:${coilNo}`
      : `ROW:${delivDateYmd}|${purchDoc}|${item}|${material}|${grWeightKg}|${r}`;

    if (dedupMap.has(dedupKey)) {
      duplicateCount++;
    }

    const idToken = coilNo
      ? `INB_${sanitizeIdToken(coilNo)}`
      : `INB_${sanitizeIdToken(`${delivDateYmd}_${purchDoc}_${item}_${r}`)}`;

    const delivDateRaw =
      typeof rawDate === "string" && rawDate.trim()
        ? rawDate.trim()
        : formatYmdToThaiDisplay(delivDateYmd);

    const resolvedVendorName = resolveInboundVendorName(coilNo, vendorName || vendorCode || "-");

    const record: CoilInboundPlanItem = {
      id: idToken,
      status: cleanCellText(readCol(row, colMap.status)) || "N",
      delivDateYmd,
      delivDateRaw,
      purchDoc,
      item,
      vendorCode,
      vendorName: resolvedVendorName,
      material,
      shortText,
      heat: cleanCellText(readCol(row, colMap.heat)),
      coilNo: coilNo || `${purchDoc || "ROW"}-${item || r}`,
      grWeightKg,
      countVal: cleanCellText(readCol(row, colMap.countVal)),
      remark1: cleanCellText(readCol(row, colMap.remark1)),
      remark2: cleanCellText(readCol(row, colMap.remark2)),
      groupFilm: cleanCellText(readCol(row, colMap.groupFilm)),
      jobNo: cleanCellText(readCol(row, colMap.jobNo)),
      fileName: cleanCellText(readCol(row, colMap.fileName)),
      createDate: cleanCellText(readCol(row, colMap.createDate)),
      createTime: cleanCellText(readCol(row, colMap.createTime)),
      importedAt: importedAtIso,
    };

    dedupMap.set(dedupKey, record);
  }

  const items = Array.from(dedupMap.values()).sort((a, b) => {
    const dateDiff = a.delivDateYmd.localeCompare(b.delivDateYmd);
    if (dateDiff !== 0) return dateDiff;
    const vendorDiff = a.vendorName.localeCompare(b.vendorName);
    if (vendorDiff !== 0) return vendorDiff;
    return a.coilNo.localeCompare(b.coilNo);
  });

  const datesDetected = Array.from(new Set(items.map((it) => it.delivDateYmd))).sort();
  const totalWeightKg = Math.round(items.reduce((sum, it) => sum + it.grWeightKg, 0) * 1000) / 1000;

  if (items.length === 0) {
    warnings.push("ไม่พบแถวข้อมูลที่มีวันที่แจ้งเข้า (Deliv. Date) และรหัสม้วนที่ถูกต้อง");
  }
  if (skippedRows > 0) {
    warnings.push(`ข้ามแถวที่ไม่สมบูรณ์/แถวสรุปจำนวน ${skippedRows} แถว`);
  }
  if (duplicateCount > 0) {
    warnings.push(`พบเลขม้วนซ้ำ ${duplicateCount} รายการ (ระบบใช้รายการล่าสุดให้อัตโนมัติ)`);
  }

  return {
    items,
    totalRowsRead,
    skippedRows,
    duplicateCount,
    datesDetected,
    totalWeightKg,
    warnings,
  };
}

export function parseZmmr010Text(
  rawText: string,
  importedAtIso = new Date().toISOString()
): Zmmr010ParseResult {
  const grid = parseDelimitedGrid(rawText);
  return parseZmmr010SheetRows(grid, importedAtIso);
}

// ============================================================================
// Merge / Partition Helpers for Quota-Efficient Date-Sharded Storage
// ============================================================================

export function mergeInboundPlanItems(
  existing: CoilInboundPlanItem[],
  incoming: CoilInboundPlanItem[],
  mode: "merge" | "replace_dates" | "replace_all"
): CoilInboundPlanItem[] {
  if (mode === "replace_all") {
    return [...incoming];
  }

  const map = new Map<string, CoilInboundPlanItem>();
  const incomingDates = new Set(incoming.map((it) => it.delivDateYmd));

  for (const item of existing) {
    if (mode === "replace_dates" && incomingDates.has(item.delivDateYmd)) {
      continue;
    }
    const key = item.coilNo ? `COIL:${item.coilNo.toUpperCase()}` : `ID:${item.id}`;
    map.set(key, item);
  }

  for (const item of incoming) {
    const key = item.coilNo ? `COIL:${item.coilNo.toUpperCase()}` : `ID:${item.id}`;
    const prev = map.get(key);
    map.set(key, {
      ...item,
      // Preserve user's manual bay/door assignment if re-importing same coil
      assignedDoor: item.assignedDoor || prev?.assignedDoor || "",
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    const d = a.delivDateYmd.localeCompare(b.delivDateYmd);
    if (d !== 0) return d;
    return a.coilNo.localeCompare(b.coilNo);
  });
}

export const COIL_INBOUND_PLAN_SHARD_SIZE = 450;

export function buildDateShardedInboundDocs(
  items: CoilInboundPlanItem[],
  updatedAtIso = new Date().toISOString(),
  updatedBy?: string
): CoilInboundPlanDateDoc[] {
  const byDate = new Map<string, CoilInboundPlanItem[]>();
  for (const item of items) {
    const dateKey = item.delivDateYmd || "unknown";
    const bucket = byDate.get(dateKey) || [];
    bucket.push(item);
    byDate.set(dateKey, bucket);
  }

  const docs: CoilInboundPlanDateDoc[] = [];
  const sortedDates = Array.from(byDate.keys()).sort();

  for (const delivDateYmd of sortedDates) {
    const dateItems = byDate.get(delivDateYmd) || [];
    for (let i = 0; i < dateItems.length; i += COIL_INBOUND_PLAN_SHARD_SIZE) {
      const shardIndex = Math.floor(i / COIL_INBOUND_PLAN_SHARD_SIZE) + 1;
      const slice = dateItems.slice(i, i + COIL_INBOUND_PLAN_SHARD_SIZE);
      const id = shardIndex === 1 ? `plan_${delivDateYmd}` : `plan_${delivDateYmd}_p${shardIndex}`;
      const totalWeightKg =
        Math.round(slice.reduce((sum, it) => sum + (Number(it.grWeightKg) || 0), 0) * 1000) / 1000;

      docs.push({
        id,
        delivDateYmd,
        shardIndex,
        itemCount: slice.length,
        totalWeightKg,
        items: slice,
        updatedAt: updatedAtIso,
        ...(updatedBy ? { updatedBy } : {}),
      });
    }
  }

  return docs;
}

// ============================================================================
// Warehouse Capacity & Multi-Day Inbound Projection Engine
// ============================================================================

export function computeCoilInboundCapacityPlan(
  planItems: CoilInboundPlanItem[],
  stockRecords: StockSnapshotInput[],
  options: CapacitySimulationOptions = {}
): CoilInboundCapacitySummary {
  const baseSlotsPerRow = Math.max(6, Math.min(30, Math.round(Number(options.baseSlotsPerRow) || 12)));
  const stackTier: InboundStackTier =
    options.stackTier === 1 || options.stackTier === 2 || options.stackTier === 3 || options.stackTier === 4
      ? options.stackTier
      : 2;
  const plannedDailyOutboundCoils = Math.max(
    0,
    Math.round(Number(options.plannedDailyOutboundCoils) || 0)
  );
  const deductStagedCoils = Boolean(options.deductStagedCoils);

  const perRowFloor = getRowCapacityForTier(baseSlotsPerRow, 1);
  const perRowSelected = getRowCapacityForTier(baseSlotsPerRow, stackTier);

  // Build stock index (by coilNo & batch) + current building occupancy
  const stockByCoilOrBatch = new Map<string, StockSnapshotInput>();
  const groupOccupied = new Map<InboundPlanBuildingGroupId, { count: number; weightKg: number }>();
  for (const spec of INBOUND_BUILDING_SPECS) {
    groupOccupied.set(spec.id, { count: 0, weightKg: 0 });
  }

  let currentOccupiedCoils = 0;
  let currentAvailableCoils = 0;
  let currentStagedCoils = 0;
  let currentStockWeightKg = 0;
  let unlocatedStockCoils = 0;

  for (const rec of stockRecords) {
    const coilKey = String(rec.coilNo || "").trim().toUpperCase();
    const batchKey = String(rec.batch || "").trim().toUpperCase();
    if (coilKey) stockByCoilOrBatch.set(coilKey, rec);
    if (batchKey && !stockByCoilOrBatch.has(batchKey)) {
      stockByCoilOrBatch.set(batchKey, rec);
    }

    if (rec.status === "issued") continue;

    currentOccupiedCoils++;
    currentStockWeightKg += Number(rec.weightKg) || 0;
    if (rec.status === "staged") {
      currentStagedCoils++;
    } else {
      currentAvailableCoils++;
    }

    const door = extractDoorFromLocation(rec.location);
    const groupId = getBuildingGroupForDoor(door);
    if (groupId) {
      const bucket = groupOccupied.get(groupId)!;
      bucket.count++;
      bucket.weightKg += Number(rec.weightKg) || 0;
    } else {
      unlocatedStockCoils++;
    }
  }

  // Enrich inbound items with resolved vendor name, SSI transport mode, GI/HRC coil type, and live stock match status
  const enrichedItems: EnrichedCoilInboundPlanItem[] = planItems.map((item) => {
    const displayVendorName = resolveInboundVendorName(item.coilNo, item.vendorName);
    const transportInfo = resolveInboundTransportInfo(displayVendorName, item.remark2);
    const coilType = resolveInboundCoilType(item.remark1);
    const lookupKey = String(item.coilNo || "").trim().toUpperCase();
    const matched = lookupKey ? stockByCoilOrBatch.get(lookupKey) : undefined;
    const baseEnriched = {
      ...item,
      vendorName: displayVendorName,
      displayVendorName,
      isSsiVendor: transportInfo.isSsi,
      transportMode: transportInfo.transportMode,
      transportLabelTh: transportInfo.transportLabelTh,
      transportLabelEn: transportInfo.transportLabelEn,
      remark2Name: transportInfo.remark2Name,
      coilType,
    };
    if (!matched) {
      return { ...baseEnriched, arrivalStatus: "pending" as const };
    }
    if (matched.status === "issued") {
      return {
        ...baseEnriched,
        arrivalStatus: "already_issued" as const,
        matchedStockBatch: matched.batch,
        matchedStockLocation: matched.location,
      };
    }
    return {
      ...baseEnriched,
      arrivalStatus: "already_in_stock" as const,
      matchedStockBatch: matched.batch,
      matchedStockLocation: matched.location,
    };
  });

  // Compute physical warehouse capacity across all 5 building groups
  let floorCapacitySlots = 0;
  let totalCapacitySlots = 0;

  const allocatedByGroup = new Map<InboundPlanBuildingGroupId, { count: number; weightKg: number }>();
  for (const spec of INBOUND_BUILDING_SPECS) {
    allocatedByGroup.set(spec.id, { count: 0, weightKg: 0 });
  }

  for (const item of enrichedItems) {
    if (item.arrivalStatus !== "pending") continue;
    const gId = getBuildingGroupForDoor(item.assignedDoor);
    if (gId) {
      const b = allocatedByGroup.get(gId)!;
      b.count++;
      b.weightKg += Number(item.grWeightKg) || 0;
    }
  }

  const buildingStats: BuildingCapacityStat[] = INBOUND_BUILDING_SPECS.map((spec) => {
    const rowCount = spec.doors.length * spec.defaultRowsPerDoor;
    const bFloorCap = rowCount * perRowFloor;
    const bTotalCap = rowCount * perRowSelected;
    floorCapacitySlots += bFloorCap;
    totalCapacitySlots += bTotalCap;

    const occ = groupOccupied.get(spec.id) || { count: 0, weightKg: 0 };
    const alloc = allocatedByGroup.get(spec.id) || { count: 0, weightKg: 0 };
    const currentFreeSlots = bTotalCap - occ.count;
    const projectedOccupiedCoils = occ.count + alloc.count;
    const projectedFreeSlots = bTotalCap - projectedOccupiedCoils;
    const shortageSlots = Math.max(0, projectedOccupiedCoils - bTotalCap);
    const utilizationPct =
      bTotalCap > 0 ? Math.round((projectedOccupiedCoils / bTotalCap) * 1000) / 10 : 0;

    return {
      groupId: spec.id,
      labelTh: spec.labelTh,
      labelEn: spec.labelEn,
      doors: spec.doors,
      rowCount,
      floorCapacitySlots: bFloorCap,
      totalCapacitySlots: bTotalCap,
      currentOccupiedCoils: occ.count,
      currentWeightKg: Math.round(occ.weightKg * 1000) / 1000,
      currentFreeSlots,
      allocatedPendingCoils: alloc.count,
      allocatedPendingWeightKg: Math.round(alloc.weightKg * 1000) / 1000,
      projectedOccupiedCoils,
      projectedFreeSlots,
      shortageSlots,
      utilizationPct,
      status: evaluateSpaceAdequacy(projectedOccupiedCoils, bTotalCap),
    };
  });

  const effectiveCapacitySlots =
    options.customCapacityOverride && options.customCapacityOverride > 0
      ? Math.round(options.customCapacityOverride)
      : totalCapacitySlots;

  const deductedStagedCoils = deductStagedCoils ? currentStagedCoils : 0;
  const startingOccupiedCoils = Math.max(0, currentOccupiedCoils - deductedStagedCoils);
  const currentFreeSlots = effectiveCapacitySlots - startingOccupiedCoils;
  const currentUtilizationPct =
    effectiveCapacitySlots > 0
      ? Math.round((startingOccupiedCoils / effectiveCapacitySlots) * 1000) / 10
      : 0;

  // Group enriched items by delivery date
  const byDate = new Map<string, EnrichedCoilInboundPlanItem[]>();
  for (const item of enrichedItems) {
    const key = item.delivDateYmd || "unknown";
    const list = byDate.get(key) || [];
    list.push(item);
    byDate.set(key, list);
  }

  const sortedDates = Array.from(byDate.keys()).sort();
  let runningOccupied = startingOccupiedCoils;
  let peakProjectedOccupiedCoils = startingOccupiedCoils;
  let minFreeSlotsAcrossDays = currentFreeSlots;
  let maxShortageSlots = Math.max(0, startingOccupiedCoils - effectiveCapacitySlots);
  let firstOverflowDateYmd: string | null = null;

  const dailyPlan: DailyInboundCapacityRow[] = sortedDates.map((delivDateYmd) => {
    const rows = byDate.get(delivDateYmd) || [];
    const startingForDay = runningOccupied;

    let pendingCoils = 0;
    let alreadyReceivedCoils = 0;
    let totalWeightKg = 0;
    let pendingWeightKg = 0;
    let unassignedPendingCoils = 0;
    const assignedByDoor: Record<string, number> = {};
    const vendorMap = new Map<
      string,
      DailyVendorSummary & { _transportMap: Map<string, DailyVendorTransportGroup> }
    >();

    for (const row of rows) {
      const w = Number(row.grWeightKg) || 0;
      totalWeightKg += w;
      const isPending = row.arrivalStatus === "pending";
      if (isPending) {
        pendingCoils++;
        pendingWeightKg += w;
        const door = String(row.assignedDoor || "").trim().toUpperCase();
        if (door && INBOUND_ALL_DOORS.includes(door)) {
          assignedByDoor[door] = (assignedByDoor[door] || 0) + 1;
        } else {
          unassignedPendingCoils++;
        }
      } else {
        alreadyReceivedCoils++;
      }

      const vName = row.displayVendorName || row.vendorName || "-";
      // Group strictly by resolved displayVendorName so 00* (G Steel) and HB* (G J Steel) stay distinct even if raw SAP vendor code matched
      const vKey = vName.toUpperCase();
      const existingVendor = vendorMap.get(vKey) || {
        vendorCode: row.vendorCode || "",
        vendorName: vName,
        isSsi: row.isSsiVendor,
        totalCoils: 0,
        pendingCoils: 0,
        receivedCoils: 0,
        totalWeightKg: 0,
        pendingWeightKg: 0,
        transportBreakdown: [],
        _transportMap: new Map<string, DailyVendorTransportGroup>(),
      };
      existingVendor.totalCoils++;
      existingVendor.totalWeightKg += w;
      if (isPending) {
        existingVendor.pendingCoils++;
        existingVendor.pendingWeightKg += w;
      } else {
        existingVendor.receivedCoils++;
      }

      if (row.isSsiVendor && row.transportMode) {
        const tKey =
          row.transportMode === "sea"
            ? `SEA::${row.remark2Name}`
            : "TRUCK::";
        const existingGroup = existingVendor._transportMap.get(tKey) || {
          mode: row.transportMode,
          labelTh: row.transportLabelTh,
          labelEn: row.transportLabelEn,
          remark2Name: row.remark2Name,
          totalCoils: 0,
          pendingCoils: 0,
          totalWeightKg: 0,
          pendingWeightKg: 0,
        };
        existingGroup.totalCoils++;
        existingGroup.totalWeightKg += w;
        if (isPending) {
          existingGroup.pendingCoils++;
          existingGroup.pendingWeightKg += w;
        }
        existingVendor._transportMap.set(tKey, existingGroup);
      }

      vendorMap.set(vKey, existingVendor);
    }

    const projectedOccupiedCoils = Math.max(
      0,
      startingForDay + pendingCoils - plannedDailyOutboundCoils
    );
    runningOccupied = projectedOccupiedCoils;

    const freeSlotsAfterDay = effectiveCapacitySlots - projectedOccupiedCoils;
    const shortageSlots = Math.max(0, projectedOccupiedCoils - effectiveCapacitySlots);
    const utilizationPct =
      effectiveCapacitySlots > 0
        ? Math.round((projectedOccupiedCoils / effectiveCapacitySlots) * 1000) / 10
        : 0;
    const status = evaluateSpaceAdequacy(projectedOccupiedCoils, effectiveCapacitySlots);

    if (projectedOccupiedCoils > peakProjectedOccupiedCoils) {
      peakProjectedOccupiedCoils = projectedOccupiedCoils;
    }
    if (freeSlotsAfterDay < minFreeSlotsAcrossDays) {
      minFreeSlotsAcrossDays = freeSlotsAfterDay;
    }
    if (shortageSlots > maxShortageSlots) {
      maxShortageSlots = shortageSlots;
    }
    if (status === "overflow" && !firstOverflowDateYmd) {
      firstOverflowDateYmd = delivDateYmd;
    }

    const vendors: DailyVendorSummary[] = Array.from(vendorMap.values())
      .map(({ _transportMap, ...v }) => {
        const transportBreakdown = Array.from(_transportMap.values())
          .map((g) => ({
            ...g,
            totalWeightKg: Math.round(g.totalWeightKg * 1000) / 1000,
            pendingWeightKg: Math.round(g.pendingWeightKg * 1000) / 1000,
          }))
          .sort((a, b) => {
            // Sea first (grouped by Remark 2 name), then Truck
            if (a.mode !== b.mode) return a.mode === "sea" ? -1 : 1;
            const cDiff = b.totalCoils - a.totalCoils;
            if (cDiff !== 0) return cDiff;
            return a.remark2Name.localeCompare(b.remark2Name);
          });
        return {
          ...v,
          totalWeightKg: Math.round(v.totalWeightKg * 1000) / 1000,
          pendingWeightKg: Math.round(v.pendingWeightKg * 1000) / 1000,
          transportBreakdown,
        };
      })
      .sort((a, b) => b.totalCoils - a.totalCoils);

    return {
      delivDateYmd,
      delivDateDisplay: formatYmdToThaiDisplay(delivDateYmd),
      totalCoils: rows.length,
      alreadyReceivedCoils,
      pendingCoils,
      totalWeightKg: Math.round(totalWeightKg * 1000) / 1000,
      pendingWeightKg: Math.round(pendingWeightKg * 1000) / 1000,
      plannedOutboundCoils: plannedDailyOutboundCoils,
      startingOccupiedCoils: startingForDay,
      projectedOccupiedCoils,
      freeSlotsAfterDay,
      shortageSlots,
      utilizationPct,
      status,
      vendors,
      assignedByDoor,
      unassignedPendingCoils,
    };
  });

  const totalPlannedCoils = enrichedItems.length;
  const totalPendingCoils = enrichedItems.filter((it) => it.arrivalStatus === "pending").length;
  const totalAlreadyReceivedCoils = totalPlannedCoils - totalPendingCoils;
  const totalPlannedWeightKg =
    Math.round(enrichedItems.reduce((sum, it) => sum + (Number(it.grWeightKg) || 0), 0) * 1000) /
    1000;
  const totalPendingWeightKg =
    Math.round(
      enrichedItems
        .filter((it) => it.arrivalStatus === "pending")
        .reduce((sum, it) => sum + (Number(it.grWeightKg) || 0), 0) * 1000
    ) / 1000;

  const peakUtilizationPct =
    effectiveCapacitySlots > 0
      ? Math.round((peakProjectedOccupiedCoils / effectiveCapacitySlots) * 1000) / 10
      : 0;

  const overallStatus = evaluateSpaceAdequacy(peakProjectedOccupiedCoils, effectiveCapacitySlots);

  // Build overall SSI Transport Summary (Sea split by each Remark 2 name vs Truck)
  const overallSeaMap = new Map<string, DailyVendorTransportGroup>();
  let ssiTotalCoils = 0;
  let seaTotalCoils = 0;
  let seaTotalWeightKg = 0;
  let truckTotalCoils = 0;
  let truckTotalWeightKg = 0;

  for (const item of enrichedItems) {
    if (!item.isSsiVendor || !item.transportMode) continue;
    const w = Number(item.grWeightKg) || 0;
    const isPending = item.arrivalStatus === "pending";
    ssiTotalCoils++;
    if (item.transportMode === "sea") {
      seaTotalCoils++;
      seaTotalWeightKg += w;
      const g = overallSeaMap.get(item.remark2Name) || {
        mode: "sea" as const,
        labelTh: "ทางเรือ",
        labelEn: "Sea",
        remark2Name: item.remark2Name,
        totalCoils: 0,
        pendingCoils: 0,
        totalWeightKg: 0,
        pendingWeightKg: 0,
      };
      g.totalCoils++;
      g.totalWeightKg += w;
      if (isPending) {
        g.pendingCoils++;
        g.pendingWeightKg += w;
      }
      overallSeaMap.set(item.remark2Name, g);
    } else {
      truckTotalCoils++;
      truckTotalWeightKg += w;
    }
  }

  const ssiTransportSummary: SsiTransportSummary = {
    totalCoils: ssiTotalCoils,
    seaTotalCoils,
    seaTotalWeightKg: Math.round(seaTotalWeightKg * 1000) / 1000,
    truckTotalCoils,
    truckTotalWeightKg: Math.round(truckTotalWeightKg * 1000) / 1000,
    seaGroupsByRemark2: Array.from(overallSeaMap.values())
      .map((g) => ({
        ...g,
        totalWeightKg: Math.round(g.totalWeightKg * 1000) / 1000,
        pendingWeightKg: Math.round(g.pendingWeightKg * 1000) / 1000,
      }))
      .sort((a, b) => b.totalCoils - a.totalCoils || a.remark2Name.localeCompare(b.remark2Name)),
  };

  // Build flattened Daily Summary Table Rows grouped by (Date, Vendor, Transport, Remark 2, Coil Type GI/HRC)
  const dailySummaryRows: DailySummaryTableRow[] = [];
  for (const day of dailyPlan) {
    const dayItems = byDate.get(day.delivDateYmd) || [];
    const groupMap = new Map<string, DailySummaryTableRow>();

    for (const item of dayItems) {
      const vName = item.displayVendorName || item.vendorName || "-";
      const tMode = item.transportMode;
      const rmk2 = item.remark2Name || "";
      const cType = item.coilType;
      const groupKey = `${day.delivDateYmd}||${vName.toUpperCase()}||${tMode || ""}||${rmk2}||${cType}`;
      const w = Number(item.grWeightKg) || 0;
      const isPending = item.arrivalStatus === "pending";

      const existing = groupMap.get(groupKey) || {
        rowKey: groupKey,
        delivDateYmd: day.delivDateYmd,
        delivDateDisplay: day.delivDateDisplay,
        isFirstRowOfDate: false,
        dateRowSpan: 1,
        dateStatus: day.status,
        dateFreeSlotsAfterDay: day.freeSlotsAfterDay,
        dateShortageSlots: day.shortageSlots,
        dateUtilizationPct: day.utilizationPct,
        dateProjectedOccupiedCoils: day.projectedOccupiedCoils,
        vendorName: vName,
        isSsi: item.isSsiVendor,
        transportMode: tMode,
        transportLabelTh: item.transportLabelTh,
        transportLabelEn: item.transportLabelEn,
        remark2Name: rmk2,
        coilType: cType,
        totalCoils: 0,
        pendingCoils: 0,
        totalWeightKg: 0,
        pendingWeightKg: 0,
      };

      existing.totalCoils++;
      existing.totalWeightKg += w;
      if (isPending) {
        existing.pendingCoils++;
        existing.pendingWeightKg += w;
      }
      groupMap.set(groupKey, existing);
    }

    const modeRank = (m: InboundTransportMode): number => (m === "sea" ? 0 : m === "truck" ? 1 : 2);
    const sortedDayGroups = Array.from(groupMap.values())
      .map((g) => ({
        ...g,
        totalWeightKg: Math.round(g.totalWeightKg * 1000) / 1000,
        pendingWeightKg: Math.round(g.pendingWeightKg * 1000) / 1000,
      }))
      .sort((a, b) => {
        if (b.totalCoils !== a.totalCoils) return b.totalCoils - a.totalCoils;
        const vDiff = a.vendorName.localeCompare(b.vendorName);
        if (vDiff !== 0) return vDiff;
        const mDiff = modeRank(a.transportMode) - modeRank(b.transportMode);
        if (mDiff !== 0) return mDiff;
        const rDiff = a.remark2Name.localeCompare(b.remark2Name);
        if (rDiff !== 0) return rDiff;
        return a.coilType.localeCompare(b.coilType);
      });

    sortedDayGroups.forEach((g, idx) => {
      dailySummaryRows.push({
        ...g,
        isFirstRowOfDate: idx === 0,
        dateRowSpan: sortedDayGroups.length,
      });
    });
  }

  return {
    baseSlotsPerRow,
    stackTier,
    floorCapacitySlots,
    totalCapacitySlots,
    effectiveCapacitySlots,
    currentOccupiedCoils,
    currentAvailableCoils,
    currentStagedCoils,
    currentStockWeightKg: Math.round(currentStockWeightKg * 1000) / 1000,
    unlocatedStockCoils,
    deductedStagedCoils,
    startingOccupiedCoils,
    currentFreeSlots,
    currentUtilizationPct,
    totalPlannedCoils,
    totalPendingCoils,
    totalAlreadyReceivedCoils,
    totalPlannedWeightKg,
    totalPendingWeightKg,
    peakProjectedOccupiedCoils,
    minFreeSlotsAcrossDays,
    maxShortageSlots,
    peakUtilizationPct,
    overallStatus,
    firstOverflowDateYmd,
    dailyPlan,
    dailySummaryRows,
    buildingStats,
    enrichedItems,
    ssiTransportSummary,
  };
}

// ============================================================================
// Pure Pagination Helper
// ============================================================================

export interface PaginationResult<T> {
  pageItems: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number; // 1-based display start (0 when empty)
  endIndex: number; // 1-based display end (0 when empty)
}

export function paginateItems<T>(
  items: T[],
  requestedPage: number,
  pageSize = 10
): PaginationResult<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.min(Math.max(1, Math.floor(requestedPage || 1)), totalPages);
  const zeroStart = (currentPage - 1) * safeSize;
  const pageItems = items.slice(zeroStart, zeroStart + safeSize);
  return {
    pageItems,
    currentPage,
    totalPages,
    totalItems,
    startIndex: totalItems === 0 ? 0 : zeroStart + 1,
    endIndex: totalItems === 0 ? 0 : zeroStart + pageItems.length,
  };
}

// ============================================================================
// Vendor Inbound Receiving & Remaining Progress Engine (Date Range Filterable)
// ============================================================================

export type VendorReceivingStatus = "completed" | "partial" | "pending";

export interface VendorReceivingProgressRow {
  vendorKey: string;
  vendorName: string;
  isSsi: boolean;
  transportMode: InboundTransportMode;
  transportLabelTh: string;
  transportLabelEn: string;
  plannedCoils: number;
  plannedWeightKg: number;
  receivedCoils: number;
  receivedWeightKg: number;
  pendingCoils: number;
  pendingWeightKg: number;
  completionPct: number;
  status: VendorReceivingStatus;
}

export interface VendorReceivingProgressSummary {
  rows: VendorReceivingProgressRow[];
  totalPlannedCoils: number;
  totalPlannedWeightKg: number;
  totalReceivedCoils: number;
  totalReceivedWeightKg: number;
  totalPendingCoils: number;
  totalPendingWeightKg: number;
  overallCompletionPct: number;
  minDateYmd: string;
  maxDateYmd: string;
}

export function computeVendorReceivingProgress(
  enrichedItems: EnrichedCoilInboundPlanItem[],
  dateFromYmd?: string,
  dateToYmd?: string
): VendorReceivingProgressSummary {
  let minDateYmd = "";
  let maxDateYmd = "";

  for (const item of enrichedItems) {
    const d = item.delivDateYmd;
    if (d && d !== "unknown") {
      if (!minDateYmd || d < minDateYmd) minDateYmd = d;
      if (!maxDateYmd || d > maxDateYmd) maxDateYmd = d;
    }
  }

  let from = String(dateFromYmd || "").trim();
  let to = String(dateToYmd || "").trim();
  if (from && to && from > to) {
    const tmp = from;
    from = to;
    to = tmp;
  }

  const map = new Map<string, VendorReceivingProgressRow>();
  let totalPlannedCoils = 0;
  let totalPlannedWeightKg = 0;
  let totalReceivedCoils = 0;
  let totalReceivedWeightKg = 0;
  let totalPendingCoils = 0;
  let totalPendingWeightKg = 0;

  for (const item of enrichedItems) {
    const d = item.delivDateYmd || "";
    if (from && (!d || d < from)) continue;
    if (to && (!d || d > to)) continue;

    const vName = item.displayVendorName || item.vendorName || "-";
    const isSsi = Boolean(item.isSsiVendor);
    const transportMode: InboundTransportMode = isSsi ? item.transportMode || "truck" : null;
    const transportLabelTh = isSsi
      ? item.transportLabelTh || (transportMode === "sea" ? "ทางเรือ" : "ทางรถ")
      : "";
    const transportLabelEn = isSsi
      ? item.transportLabelEn || (transportMode === "sea" ? "Sea" : "Truck")
      : "";
    const vKey = isSsi ? `${vName.toUpperCase()}::${transportMode}` : vName.toUpperCase();
    const w = Number(item.grWeightKg) || 0;
    const isPending = item.arrivalStatus === "pending";

    const row = map.get(vKey) || {
      vendorKey: vKey,
      vendorName: vName,
      isSsi,
      transportMode,
      transportLabelTh,
      transportLabelEn,
      plannedCoils: 0,
      plannedWeightKg: 0,
      receivedCoils: 0,
      receivedWeightKg: 0,
      pendingCoils: 0,
      pendingWeightKg: 0,
      completionPct: 0,
      status: "pending" as VendorReceivingStatus,
    };

    row.plannedCoils++;
    row.plannedWeightKg += w;
    totalPlannedCoils++;
    totalPlannedWeightKg += w;

    if (isPending) {
      row.pendingCoils++;
      row.pendingWeightKg += w;
      totalPendingCoils++;
      totalPendingWeightKg += w;
    } else {
      row.receivedCoils++;
      row.receivedWeightKg += w;
      totalReceivedCoils++;
      totalReceivedWeightKg += w;
    }

    map.set(vKey, row);
  }

  const rows: VendorReceivingProgressRow[] = Array.from(map.values())
    .map((r) => {
      const completionPct =
        r.plannedCoils > 0 ? Math.round((r.receivedCoils / r.plannedCoils) * 1000) / 10 : 0;
      const status: VendorReceivingStatus =
        r.plannedCoils > 0 && r.pendingCoils === 0
          ? "completed"
          : r.receivedCoils > 0
          ? "partial"
          : "pending";
      return {
        ...r,
        plannedWeightKg: Math.round(r.plannedWeightKg * 1000) / 1000,
        receivedWeightKg: Math.round(r.receivedWeightKg * 1000) / 1000,
        pendingWeightKg: Math.round(r.pendingWeightKg * 1000) / 1000,
        completionPct,
        status,
      };
    })
    .sort((a, b) => {
      if (b.pendingCoils !== a.pendingCoils) return b.pendingCoils - a.pendingCoils;
      if (b.plannedCoils !== a.plannedCoils) return b.plannedCoils - a.plannedCoils;
      const nameCmp = a.vendorName.localeCompare(b.vendorName);
      if (nameCmp !== 0) return nameCmp;
      if (a.transportMode === b.transportMode) return 0;
      return a.transportMode === "sea" ? -1 : 1;
    });

  const overallCompletionPct =
    totalPlannedCoils > 0
      ? Math.round((totalReceivedCoils / totalPlannedCoils) * 1000) / 10
      : 0;

  return {
    rows,
    totalPlannedCoils,
    totalPlannedWeightKg: Math.round(totalPlannedWeightKg * 1000) / 1000,
    totalReceivedCoils,
    totalReceivedWeightKg: Math.round(totalReceivedWeightKg * 1000) / 1000,
    totalPendingCoils,
    totalPendingWeightKg: Math.round(totalPendingWeightKg * 1000) / 1000,
    overallCompletionPct,
    minDateYmd,
    maxDateYmd,
  };
}
