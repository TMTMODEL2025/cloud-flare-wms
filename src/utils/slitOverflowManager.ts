export type SlitBuildingId = "H" | "F" | "E9" | "E10" | "I";

export const OVERFLOW_ROW_ID = "OV";

export interface ParsedSlitLocation {
  bId: SlitBuildingId;
  rId: string;
  bNo: string;
  basketId: string;
  isOverflow: boolean;
}

export interface MinimalSlitCoil {
  weightKg: number;
  spec?: string;
}

export interface MinimalSlitSlot {
  id: string;
  status: "available" | "occupied" | "full" | "maintenance";
  coils: MinimalSlitCoil[];
}

export interface MinimalSlitRow {
  rowId: string;
  baskets: MinimalSlitSlot[];
}

export interface BuildingSpaceMetrics {
  /** Standard (permanent) baskets/skids only — excludes OV overflow skids */
  totalBaskets: number;
  usedBaskets: number;
  percent: number;
  standardCoils: number;
  standardWeightTons: number;
  /** Temporary Overflow skids (OV row) */
  overflowSkidsTotal: number;
  overflowSkidsUsed: number;
  overflowSkidsEmpty: number;
  overflowCoils: number;
  overflowWeightTons: number;
  /** Combined totals against permanent building maxCapacityTons */
  totalCoils: number;
  maxCapacityTons: number;
  usedSpaceTons: number;
  remainingSpaceTons: number;
  overCapacityTons: number;
  spaceUsagePercent: number;
}

export interface AllBuildingsSpaceSummary {
  totalMaxCapacityTons: number;
  totalUsedSpaceTons: number;
  totalRemainingSpaceTons: number;
  totalOverCapacityTons: number;
  totalBaskets: number;
  totalUsedBaskets: number;
  totalCoils: number;
  basketPercent: number;
  spacePercent: number;
  /** Combined Overflow KPI across all buildings */
  totalOverflowSkids: number;
  totalOverflowUsedSkids: number;
  totalOverflowCoils: number;
  totalOverflowWeightTons: number;
  buildingsWithOverflowCount: number;
}

export function isOverflowRowId(rowId?: string | null): boolean {
  return String(rowId || "").trim().toUpperCase() === OVERFLOW_ROW_ID;
}

export function formatOverflowSkidId(
  buildingId: SlitBuildingId,
  skidNumber: number | string
): string {
  const digits = String(skidNumber || "").replace(/[^0-9]/g, "");
  const parsed = parseInt(digits, 10);
  const safeNum = !isNaN(parsed) && parsed > 0 ? parsed : 1;
  const padded = String(safeNum).padStart(2, "0");
  return `${buildingId}-${OVERFLOW_ROW_ID}${padded}`;
}

export function getNextOverflowSkidNumber(existingIds: string[]): number {
  let maxNo = 0;
  existingIds.forEach((id) => {
    const match = String(id || "")
      .trim()
      .toUpperCase()
      .match(/OV[-/_ ]*(\d+)$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNo) {
        maxNo = n;
      }
    }
  });
  return maxNo + 1;
}

/**
 * Parse a raw warehouse location string into buildingId, rowId, basketNo, basketId, and isOverflow.
 * Supports both permanent basket locations (e.g. H-A01, H/OE10, F3-B02, E10-C04)
 * and temporary overflow skid barcodes (e.g. H-OV01, H3-OV01, F-OV02, E9-OV1, E10-OV03, I-OV04).
 */
export function parseSlitWarehouseLocation(rawLoc: string): ParsedSlitLocation {
  let loc = String(rawLoc || "").trim().toUpperCase();
  loc = loc.replace(/^อาคาร\s*/i, "").trim();

  let bId: SlitBuildingId = "H";
  let rest = loc;

  if (/^E-?10(?![0-9])/i.test(loc) && (loc.length <= 4 || /^E-?10[-/_ A-Z]/i.test(loc))) {
    bId = "E10";
    rest = loc.replace(/^E-?10\s*[-/_]?\s*/i, "");
  } else if (/^E-?9(?![0-9])/i.test(loc) && (loc.length <= 3 || /^E-?9[-/_ A-Z]/i.test(loc))) {
    bId = "E9";
    rest = loc.replace(/^E-?9\s*[-/_]?\s*/i, "");
  } else if (loc.startsWith("F")) {
    bId = "F";
    if (/^F\d+\s*[-/_ ]\s*[A-Z]/i.test(loc)) {
      rest = loc.replace(/^F\d+\s*[-/_ ]\s*/i, "");
    } else {
      rest = loc.replace(/^F\s*[-/_]?\s*/i, "");
    }
  } else if (loc.startsWith("I")) {
    bId = "I";
    if (/^I\d+\s*[-/_ ]\s*[A-Z]/i.test(loc)) {
      rest = loc.replace(/^I\d+\s*[-/_ ]\s*/i, "");
    } else {
      rest = loc.replace(/^I\s*[-/_]?\s*/i, "");
    }
  } else if (loc.startsWith("H")) {
    bId = "H";
    if (/^H\d+\s*[-/_ ]\s*[A-Z]/i.test(loc)) {
      rest = loc.replace(/^H\d+\s*[-/_ ]\s*/i, "");
    } else {
      rest = loc.replace(/^H\s*[-/_]?\s*/i, "");
    }
  }

  rest = rest.trim();

  // Check Overflow Skid pattern BEFORE SAP 'O' prefix stripping (so H-OV01 is never mangled into H-V01)
  const ovMatch = rest.match(/^OV\s*[-/_]?\s*(\d+)?/i);
  if (ovMatch) {
    const bNo = ovMatch[1] ? ovMatch[1].padStart(2, "0") : "01";
    return {
      bId,
      rId: OVERFLOW_ROW_ID,
      bNo,
      basketId: `${bId}-${OVERFLOW_ROW_ID}${bNo}`,
      isOverflow: true,
    };
  }

  // Strip optional SAP 'O' prefix before single-letter row + digits (e.g. H/OE10 -> E10, F/OC13 -> C13)
  rest = rest.replace(/^O(?=[A-Z]\d)/i, "").trim();

  const rowMatch = rest.match(/[A-Z]/);
  const rId = rowMatch ? rowMatch[0] : "A";

  const numMatch = rest.match(/\d+/);
  const bNo = numMatch ? numMatch[0].padStart(2, "0") : "01";

  return {
    bId,
    rId,
    bNo,
    basketId: `${bId}-${rId}${bNo}`,
    isOverflow: false,
  };
}

export function isOverflowLocationId(rawLoc?: string | null): boolean {
  if (!rawLoc) return false;
  return parseSlitWarehouseLocation(rawLoc).isOverflow;
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

export function computeBuildingSpaceMetrics(
  rows: MinimalSlitRow[],
  maxCapacityTons: number
): BuildingSpaceMetrics {
  let totalBaskets = 0;
  let usedBaskets = 0;
  let standardCoils = 0;
  let standardWeightKg = 0;

  let overflowSkidsTotal = 0;
  let overflowSkidsUsed = 0;
  let overflowSkidsEmpty = 0;
  let overflowCoils = 0;
  let overflowWeightKg = 0;

  rows.forEach((row) => {
    const isOv = isOverflowRowId(row.rowId);
    row.baskets.forEach((bk) => {
      const slotWeightKg = bk.coils.reduce((sum, c) => sum + (Number(c.weightKg) || 0), 0);
      const isOccupied = bk.status === "occupied" || bk.status === "full" || bk.coils.length > 0;

      if (isOv) {
        overflowSkidsTotal += 1;
        if (isOccupied) {
          overflowSkidsUsed += 1;
        } else {
          overflowSkidsEmpty += 1;
        }
        overflowCoils += bk.coils.length;
        overflowWeightKg += slotWeightKg;
      } else {
        totalBaskets += 1;
        if (bk.status === "occupied" || bk.status === "full") {
          usedBaskets += 1;
        }
        standardCoils += bk.coils.length;
        standardWeightKg += slotWeightKg;
      }
    });
  });

  const percent = totalBaskets > 0 ? Math.round((usedBaskets / totalBaskets) * 100) : 0;
  const standardWeightTons = round3(standardWeightKg / 1000);
  const overflowWeightTons = round3(overflowWeightKg / 1000);
  const usedSpaceTons = round3((standardWeightKg + overflowWeightKg) / 1000);
  const remainingSpaceTons = round3(maxCapacityTons - usedSpaceTons);
  const overCapacityTons = remainingSpaceTons < 0 ? round3(Math.abs(remainingSpaceTons)) : 0;
  const spaceUsagePercent =
    maxCapacityTons > 0 ? Math.round((usedSpaceTons / maxCapacityTons) * 100) : 0;

  return {
    totalBaskets,
    usedBaskets,
    percent,
    standardCoils,
    standardWeightTons,
    overflowSkidsTotal,
    overflowSkidsUsed,
    overflowSkidsEmpty,
    overflowCoils,
    overflowWeightTons,
    totalCoils: standardCoils + overflowCoils,
    maxCapacityTons,
    usedSpaceTons,
    remainingSpaceTons,
    overCapacityTons,
    spaceUsagePercent,
  };
}

export function computeAllBuildingsSpaceSummary(
  buildings: BuildingSpaceMetrics[]
): AllBuildingsSpaceSummary {
  const totalMaxCapacityTons = buildings.reduce((sum, b) => sum + b.maxCapacityTons, 0);
  const totalUsedSpaceTons = round3(buildings.reduce((sum, b) => sum + b.usedSpaceTons, 0));
  const totalRemainingSpaceTons = round3(totalMaxCapacityTons - totalUsedSpaceTons);
  const totalOverCapacityTons =
    totalRemainingSpaceTons < 0 ? round3(Math.abs(totalRemainingSpaceTons)) : 0;

  const totalBaskets = buildings.reduce((sum, b) => sum + b.totalBaskets, 0);
  const totalUsedBaskets = buildings.reduce((sum, b) => sum + b.usedBaskets, 0);
  const totalCoils = buildings.reduce((sum, b) => sum + b.totalCoils, 0);
  const basketPercent = totalBaskets > 0 ? Math.round((totalUsedBaskets / totalBaskets) * 100) : 0;
  const spacePercent =
    totalMaxCapacityTons > 0 ? Math.round((totalUsedSpaceTons / totalMaxCapacityTons) * 100) : 0;

  const totalOverflowSkids = buildings.reduce((sum, b) => sum + b.overflowSkidsTotal, 0);
  const totalOverflowUsedSkids = buildings.reduce((sum, b) => sum + b.overflowSkidsUsed, 0);
  const totalOverflowCoils = buildings.reduce((sum, b) => sum + b.overflowCoils, 0);
  const totalOverflowWeightTons = round3(
    buildings.reduce((sum, b) => sum + b.overflowWeightTons, 0)
  );
  const buildingsWithOverflowCount = buildings.filter(
    (b) => b.overflowSkidsTotal > 0 || b.overflowCoils > 0
  ).length;

  return {
    totalMaxCapacityTons,
    totalUsedSpaceTons,
    totalRemainingSpaceTons,
    totalOverCapacityTons,
    totalBaskets,
    totalUsedBaskets,
    totalCoils,
    basketPercent,
    spacePercent,
    totalOverflowSkids,
    totalOverflowUsedSkids,
    totalOverflowCoils,
    totalOverflowWeightTons,
    buildingsWithOverflowCount,
  };
}
