import { CoilStockRecord } from "../services/coilDataService";
import {
  BUILDING_GROUPS,
  BuildingGroupId,
  MACHINE_FRONT_STAGING_GROUP_ID,
  MACHINE_FRONT_STAGING_SPOTS,
  MachineFrontStagingSpot,
  RowLevelRecommendation,
  StackLevel,
  getRowLevelOccupancy,
  hasAssignedWarehouseLocation,
  isMachineFrontStagingLocation,
  normalizeMachineFrontStagingLocation,
  parseCoilLocationTo3D,
  resolveRowCoilPlacements,
} from "../components/coil3d/coilWarehouseLayout";

export {
  MACHINE_FRONT_STAGING_GROUP_ID,
  MACHINE_FRONT_STAGING_SPOTS,
  isMachineFrontStagingLocation,
  normalizeMachineFrontStagingLocation,
};
export type { MachineFrontStagingSpot };

export type RelocateSlotState = "available" | "occupied" | "unsupported";

export interface RelocateSlotOption {
  seq: number;
  level: StackLevel;
  locationCode: string;
  state: RelocateSlotState;
  occupiedBatch?: string;
  occupiedGrade?: string;
}

export interface RelocatePickerRowInfo {
  occupancy: RowLevelRecommendation;
  levelSlots: Record<StackLevel, RelocateSlotOption[]>;
  availableLevels: StackLevel[];
  totalAvailableSlots: number;
  totalOccupiedSlots: number;
}

/** Top-to-bottom stack order for 2D pyramid cross-section rendering (Level 4 at top → Level 1 on floor). */
export const PYRAMID_LEVELS_TOP_DOWN: StackLevel[] = [4, 3, 2, 1];

export function getBuildingGroupById(groupId: BuildingGroupId | "") {
  if (!groupId) return null;
  return BUILDING_GROUPS.find((g) => g.id === groupId) || null;
}

export function getRowsForBuildingGroup(groupId: BuildingGroupId | ""): number[] {
  const cfg = getBuildingGroupById(groupId);
  const count = cfg?.defaultRowsPerDoor || 8;
  return Array.from({ length: count }, (_, idx) => idx + 1);
}

export function buildRelocateLocationCode(
  door: string,
  row: number | null,
  level: StackLevel | null,
  seq: number | null
): string {
  const cleanDoor = String(door || "").trim().toUpperCase();
  if (!cleanDoor || !row || !level || !seq) return "";
  return `${cleanDoor}/${row}/${level}/${seq}`;
}

/**
 * Evaluates live level occupancy, legally placeable sequence slots, and occupied coil metadata
 * for a target Door + Row (used by the 2D pyramid layout picker), excluding coils currently being relocated.
 */
export function evaluateRelocatePickerRow(
  door: string,
  row: number,
  activeCoils: CoilStockRecord[],
  movingBatches: string[],
  baseSlotsPerRow?: number
): RelocatePickerRowInfo {
  const movingSet = new Set(
    movingBatches.map((b) => String(b || "").trim().toUpperCase()).filter(Boolean)
  );
  const remainingCoils = activeCoils.filter(
    (c) => !movingSet.has(String(c.batch || "").trim().toUpperCase())
  );

  const occupancy = getRowLevelOccupancy(door, row, remainingCoils, baseSlotsPerRow);
  const cleanDoor = occupancy.door;

  // Resolve exact coil -> (level, seq) mapping for 2D slot labels & tooltips
  const rowCoils = remainingCoils
    .filter(
      (c) =>
        c.status !== "issued" &&
        hasAssignedWarehouseLocation(c.location) &&
        !isMachineFrontStagingLocation(c.location)
    )
    .filter((c) => {
      const p = parseCoilLocationTo3D(c.location);
      return p.door === cleanDoor && p.row === occupancy.row;
    })
    .sort((a, b) => {
      const ta = a.scanTimestamp || a.updatedAt || "";
      const tb = b.scanTimestamp || b.updatedAt || "";
      if (ta !== tb) return ta.localeCompare(tb);
      return String(a.batch || "").localeCompare(String(b.batch || ""));
    });

  const placements = resolveRowCoilPlacements(rowCoils, occupancy.baseCapacity);
  const occupiedCoilMap = new Map<string, CoilStockRecord>();
  for (const p of placements) {
    occupiedCoilMap.set(`${p.level}::${p.slotIndex}`, p.coil);
  }

  const buildSlotsForLevel = (lv: StackLevel): RelocateSlotOption[] => {
    const info = occupancy.levels[lv];
    const occupiedSet = new Set(info.occupiedSlots);
    const availableSet = new Set(info.availableSupportedSlots);
    const result: RelocateSlotOption[] = [];

    for (let seq = 1; seq <= info.capacity; seq++) {
      let state: RelocateSlotState = "unsupported";
      if (occupiedSet.has(seq)) {
        state = "occupied";
      } else if (availableSet.has(seq)) {
        state = "available";
      }
      const occupiedCoil = occupiedCoilMap.get(`${lv}::${seq}`);
      result.push({
        seq,
        level: lv,
        locationCode: `${cleanDoor}/${occupancy.row}/${lv}/${seq}`,
        state,
        occupiedBatch: occupiedCoil?.batch,
        occupiedGrade: occupiedCoil?.grade,
      });
    }
    return result;
  };

  const levelSlots: Record<StackLevel, RelocateSlotOption[]> = {
    1: buildSlotsForLevel(1),
    2: buildSlotsForLevel(2),
    3: buildSlotsForLevel(3),
    4: buildSlotsForLevel(4),
  };

  const availableLevels: StackLevel[] = ([1, 2, 3, 4] as StackLevel[]).filter((lv) =>
    levelSlots[lv].some((slot) => slot.state === "available")
  );
  const totalAvailableSlots = ([1, 2, 3, 4] as StackLevel[]).reduce(
    (sum, lv) => sum + levelSlots[lv].filter((slot) => slot.state === "available").length,
    0
  );
  const totalOccupiedSlots = ([1, 2, 3, 4] as StackLevel[]).reduce(
    (sum, lv) => sum + levelSlots[lv].filter((slot) => slot.state === "occupied").length,
    0
  );

  return {
    occupancy,
    levelSlots,
    availableLevels,
    totalAvailableSlots,
    totalOccupiedSlots,
  };
}

/**
 * Computes coil counts per building group, per door, and per door::row (excluding moving batches).
 */
export function computeRelocateOccupancyCounts(
  activeCoils: CoilStockRecord[],
  movingBatches: string[]
): {
  byGroup: Record<string, number>;
  byDoor: Record<string, number>;
  byDoorRow: Record<string, number>;
  byStagingSpot: Record<string, number>;
  stagingTotal: number;
} {
  const movingSet = new Set(
    movingBatches.map((b) => String(b || "").trim().toUpperCase()).filter(Boolean)
  );
  const byGroup: Record<string, number> = {};
  const byDoor: Record<string, number> = {};
  const byDoorRow: Record<string, number> = {};
  const byStagingSpot: Record<string, number> = {};
  let stagingTotal = 0;

  for (const coil of activeCoils) {
    if (coil.status === "issued") continue;
    if (movingSet.has(String(coil.batch || "").trim().toUpperCase())) continue;
    if (!hasAssignedWarehouseLocation(coil.location)) continue;

    const stagingCode = normalizeMachineFrontStagingLocation(coil.location);
    if (stagingCode) {
      byStagingSpot[stagingCode] = (byStagingSpot[stagingCode] || 0) + 1;
      stagingTotal += 1;
      continue;
    }

    const parsed = parseCoilLocationTo3D(coil.location);
    byGroup[parsed.groupId] = (byGroup[parsed.groupId] || 0) + 1;
    byDoor[parsed.door] = (byDoor[parsed.door] || 0) + 1;
    const drKey = `${parsed.door}::${parsed.row}`;
    byDoorRow[drKey] = (byDoorRow[drKey] || 0) + 1;
  }

  return { byGroup, byDoor, byDoorRow, byStagingSpot, stagingTotal };
}
