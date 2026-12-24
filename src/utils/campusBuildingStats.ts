import {
  CoilLayoutZone,
  CoilStockRecord,
  DEFAULT_COIL_LAYOUT_ZONES,
  isValidScannedCoilLocation,
} from "../services/coilDataService";
import {
  DEFAULT_RM_LAYOUT_ZONES,
  RmLayoutZone,
  RmStockRecord,
} from "../services/rmDataService";
import { SlitWarehouseSpaceCloudDoc } from "../services/slitDataService";
import {
  isMachineFrontStagingLocation,
  parseCoilLocationTo3D,
} from "../components/coil3d/coilWarehouseLayout";
import { parseFac03StackLocation } from "../components/RmWarehouse3DView";

export type CampusBuildingId = "05" | "03" | "H" | "I" | "E" | "F";
export type CampusModuleKey = "coil" | "slit" | "rm";
export type CampusLoadLevel = "empty" | "normal" | "moderate" | "warning" | "critical";

export interface CampusBuildingPlacement {
  id: CampusBuildingId;
  shortCode: string;
  nameTh: string;
  categoryLabel: string;
  subtitleTh: string;
  /** Normalized image UV center (0..1) on the 1920x1080 aerial site map */
  u: number;
  v: number;
  /** Footprint width (along ridge) & depth (across ridge) in world meters on 48x27 plane */
  width: number;
  depth: number;
  /** Architectural shell height in world meters */
  shellHeight: number;
  /** Rotation around Y in radians (aligns +X along the photographed roof ridge) */
  rotY: number;
  /** Slit/Coil/RM modules represented inside this building */
  modules: CampusModuleKey[];
  /** Default fallback max capacity (tons) if live D1 config is not yet set */
  defaultCapacityTons: number;
  /** Subtle accent tint for roof edge & legend identification */
  accentHex: string;
}

export interface CampusSubZoneMetric {
  id: string;
  label: string;
  module: CampusModuleKey;
  moduleLabel: string;
  usedTons: number;
  maxCapacityTons: number;
  occupancyPct: number;
  units: number;
  unitLabel: string;
  detailNote?: string;
}

export interface CampusBuildingSnapshot {
  placement: CampusBuildingPlacement;
  usedTons: number;
  maxCapacityTons: number;
  remainingTons: number;
  occupancyPct: number;
  totalUnits: number;
  unitSummary: string;
  loadLevel: CampusLoadLevel;
  statusLabel: string;
  statusColorHex: string;
  subZones: CampusSubZoneMetric[];
}

export interface CampusOverviewAggregation {
  buildings: CampusBuildingSnapshot[];
  totalUsedTons: number;
  totalCapacityTons: number;
  overallOccupancyPct: number;
  totalUnitsLabel: string;
  unassignedCoilTons: number;
  unassignedCoilCount: number;
  unassignedRmTons: number;
  unassignedRmCount: number;
}

export const CAMPUS_MAP_IMAGE_URL = "/assets/aistudio/campus_aerial_clean.png";
export const CAMPUS_MAP_WORLD_WIDTH = 41.8;
export const CAMPUS_MAP_WORLD_DEPTH = 27; // Exact ratio matching 1672x1080 clean aerial map

export const CAMPUS_BUILDING_PLACEMENTS: CampusBuildingPlacement[] = [
  {
    id: "05",
    shortCode: "05",
    nameTh: "อาคาร 05 (ม้วน)",
    categoryLabel: "เหล็กม้วน",
    subtitleTh: "คลังจัดเก็บเหล็กม้วน อาคาร 05 (โซน 05)",
    u: 0.1564,
    v: 0.3462,
    width: 2.94,
    depth: 2.06,
    shellHeight: 2.0,
    rotY: 0.4411,
    modules: ["coil"],
    defaultCapacityTons: 650,
    accentHex: "#0284c7",
  },
  {
    id: "03",
    shortCode: "03",
    nameTh: "อาคาร 03 (RM)",
    categoryLabel: "เหล็กแผ่น RM",
    subtitleTh: "คลังจัดเก็บเหล็กแผ่นตัด (FAC03/1 – FAC03/3)",
    u: 0.1936,
    v: 0.5597,
    width: 5.3,
    depth: 4.12,
    shellHeight: 2.35,
    rotY: 0.4391,
    modules: ["rm"],
    defaultCapacityTons: 1300,
    accentHex: "#d97706",
  },
  {
    id: "H",
    shortCode: "H",
    nameTh: "อาคาร H (ม้วนและฟิล์ม)",
    categoryLabel: "เหล็กม้วน & ฟิล์ม",
    subtitleTh: "เหล็กม้วน (H7, H9–H10) และเหล็กสลิต/ฟิล์ม (อาคาร H)",
    u: 0.4451,
    v: 0.791,
    width: 5.86,
    depth: 1.48,
    shellHeight: 2.15,
    rotY: 0.4279,
    modules: ["coil", "slit"],
    defaultCapacityTons: 9500,
    accentHex: "#087eaf",
  },
  {
    id: "I",
    shortCode: "I",
    nameTh: "อาคาร I (ฟิล์ม)",
    categoryLabel: "เหล็กสลิต / ฟิล์ม",
    subtitleTh: "โซนจัดเก็บฟิล์มสลิตวัตถุดิบรองรับงานแปรรูป (อาคาร I)",
    u: 0.5278,
    v: 0.547,
    width: 2.12,
    depth: 1.43,
    shellHeight: 1.95,
    rotY: -1.1008,
    modules: ["slit"],
    defaultCapacityTons: 8000,
    accentHex: "#0d9488",
  },
  {
    id: "E",
    shortCode: "E",
    nameTh: "อาคาร E (ม้วนและฟิล์ม)",
    categoryLabel: "เหล็กม้วน & ฟิล์ม",
    subtitleTh: "เหล็กม้วน (E7–E8) และเหล็กสลิต/ฟิล์ม (E9, E10)",
    u: 0.6277,
    v: 0.5795,
    width: 10.33,
    depth: 1.76,
    shellHeight: 2.45,
    rotY: 0.4257,
    modules: ["coil", "slit"],
    defaultCapacityTons: 17400,
    accentHex: "#0284c7",
  },
  {
    id: "F",
    shortCode: "F",
    nameTh: "อาคาร F (ฟิล์ม)",
    categoryLabel: "เหล็กสลิต / ฟิล์ม",
    subtitleTh: "คลังฟิล์มสลิตเกรดพรีเมียมและงานส่งมอบด่วน (อาคาร F)",
    u: 0.8556,
    v: 0.4985,
    width: 4.74,
    depth: 1.61,
    shellHeight: 2.05,
    rotY: 0.4478,
    modules: ["slit"],
    defaultCapacityTons: 8000,
    accentHex: "#0f766e",
  },
];

export function uvToWorldXZ(u: number, v: number): { x: number; z: number } {
  return {
    x: (u - 0.5) * CAMPUS_MAP_WORLD_WIDTH,
    z: (v - 0.5) * CAMPUS_MAP_WORLD_DEPTH,
  };
}

export function getLoadStatusMeta(
  occupancyPct: number,
  usedTons?: number
): {
  level: CampusLoadLevel;
  labelTh: string;
  colorHex: string;
  badgeTextClass: string;
  barClass: string;
} {
  if (occupancyPct >= 90) {
    return {
      level: "critical",
      labelTh: "หนาแน่นสูง",
      colorHex: "#dc2626",
      badgeTextClass: "text-[#b91c1c] dark:text-rose-400",
      barClass: "bg-[#dc2626]",
    };
  }
  if (occupancyPct >= 75) {
    return {
      level: "warning",
      labelTh: "ใกล้เต็ม",
      colorHex: "#f59e0b",
      badgeTextClass: "text-[#b45309] dark:text-amber-400",
      barClass: "bg-[#f59e0b]",
    };
  }
  if (occupancyPct >= 50) {
    return {
      level: "moderate",
      labelTh: "ปานกลาง",
      colorHex: "#0284c7",
      badgeTextClass: "text-[#0369a1] dark:text-[#38bdf8]",
      barClass: "bg-[#0284c7]",
    };
  }
  if (occupancyPct > 0 || (typeof usedTons === "number" && usedTons > 0)) {
    return {
      level: "normal",
      labelTh: "ปกติ",
      colorHex: "#16a34a",
      badgeTextClass: "text-[#15803d] dark:text-emerald-400",
      barClass: "bg-[#16a34a]",
    };
  }
  return {
    level: "empty",
    labelTh: "ว่าง",
    colorHex: "#94a3b8",
    badgeTextClass: "text-slate-500 dark:text-slate-400",
    barClass: "bg-slate-400",
  };
}

function getRecordWeightTons(weightKg?: number): number {
  const n = Number(weightKg);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n / 1000;
}

function sumCoilZoneCapacity(zones: CoilLayoutZone[], matcher: (code: string) => boolean, fallback: number): number {
  const matched = zones.filter((z) => matcher(String(z.bayCode || "").toUpperCase()));
  if (matched.length === 0) return fallback;
  const sum = matched.reduce((acc, z) => acc + (Number(z.maxCapacityTons) || 0), 0);
  return sum > 0 ? sum : fallback;
}

function pct(used: number, max: number): number {
  if (!max || max <= 0 || used <= 0) return 0;
  const raw = Math.round((used / max) * 100);
  return Math.max(1, Math.min(100, raw));
}

export interface AggregateCampusInput {
  coilStock: CoilStockRecord[];
  coilLayouts: CoilLayoutZone[];
  rmStock: RmStockRecord[];
  rmLayouts: RmLayoutZone[];
  slitSpaceConfig: SlitWarehouseSpaceCloudDoc | null;
}

export function buildCampusBuildingSnapshots({
  coilStock,
  coilLayouts,
  rmStock,
  rmLayouts,
  slitSpaceConfig,
}: AggregateCampusInput): CampusOverviewAggregation {
  const activeCoilLayouts =
    coilLayouts && coilLayouts.length > 0 ? coilLayouts : DEFAULT_COIL_LAYOUT_ZONES;
  const activeRmLayouts =
    rmLayouts && rmLayouts.length > 0 ? rmLayouts : DEFAULT_RM_LAYOUT_ZONES;

  // --- 1. Aggregate active (non-issued) Coil stock by building group ---
  let coil05Tons = 0;
  let coil05Count = 0;
  let coilE7E8Tons = 0;
  let coilE7E8Count = 0;
  let coilH7Tons = 0;
  let coilH7Count = 0;
  let coilH9H10Tons = 0;
  let coilH9H10Count = 0;
  let unassignedCoilTons = 0;
  let unassignedCoilCount = 0;

  for (const c of coilStock) {
    if (c.status === "issued") continue;
    const tons = getRecordWeightTons(c.weightKg || c.actualWeightKg || c.initialWeightKg);
    const rawLoc = String(c.location || "").trim();
    if (!isValidScannedCoilLocation(rawLoc) || isMachineFrontStagingLocation(rawLoc)) {
      unassignedCoilTons += tons;
      unassignedCoilCount++;
      continue;
    }
    const parsed = parseCoilLocationTo3D(rawLoc);
    if (parsed.groupId === "05") {
      coil05Tons += tons;
      coil05Count++;
    } else if (parsed.groupId === "E7-E8") {
      coilE7E8Tons += tons;
      coilE7E8Count++;
    } else if (parsed.groupId === "H7") {
      coilH7Tons += tons;
      coilH7Count++;
    } else if (parsed.groupId === "H9-H10") {
      coilH9H10Tons += tons;
      coilH9H10Count++;
    } else {
      unassignedCoilTons += tons;
      unassignedCoilCount++;
    }
  }

  const coil05Cap = sumCoilZoneCapacity(
    activeCoilLayouts,
    (code) => code.startsWith("05") || code === "5" || code.startsWith("FAC05"),
    650
  );
  const coilE7E8Cap = sumCoilZoneCapacity(
    activeCoilLayouts,
    (code) => code.startsWith("E7") || code.startsWith("E8") || code.startsWith("CL1") || code.startsWith("CL2"),
    1400
  );
  const coilH7Cap = sumCoilZoneCapacity(activeCoilLayouts, (code) => code.startsWith("H7"), 650);
  const coilH9H10Cap = sumCoilZoneCapacity(
    activeCoilLayouts,
    (code) => code.startsWith("H9") || code.startsWith("H10") || code.startsWith("H8"),
    850
  );

  // --- 2. Read live Slit / Film building snapshots from Space Config ---
  const slitCapMap = slitSpaceConfig?.buildingMaxCapacityTons || {
    H: 8000,
    F: 8000,
    E9: 8000,
    E10: 8000,
    I: 8000,
  };
  const slitSummaryBuildings = slitSpaceConfig?.summarySnapshot?.buildings || [];
  const getSlitBuilding = (id: "H" | "F" | "E9" | "E10" | "I") => {
    const found = slitSummaryBuildings.find((b) => b.buildingId === id);
    const maxCap =
      Number(found?.maxCapacityTons) > 0
        ? Number(found!.maxCapacityTons)
        : Number(slitCapMap[id]) > 0
        ? Number(slitCapMap[id])
        : 8000;
    const usedTons = Math.max(0, Number(found?.usedSpaceTons) || 0);
    const totalCoils = Math.max(0, Number(found?.totalCoils) || 0);
    const usedBaskets = Math.max(0, Number(found?.usedBaskets) || 0);
    const totalBaskets = Math.max(0, Number(found?.totalBaskets) || 0);
    return {
      usedTons,
      maxCapacityTons: maxCap,
      totalCoils,
      usedBaskets,
      totalBaskets,
      occupancyPct: pct(usedTons, maxCap),
    };
  };

  const slitH = getSlitBuilding("H");
  const slitF = getSlitBuilding("F");
  const slitE9 = getSlitBuilding("E9");
  const slitE10 = getSlitBuilding("E10");
  const slitI = getSlitBuilding("I");

  // --- 3. Aggregate active (non-issued) RM Steel Sheet stock (Building 03 / FAC03) ---
  const rmGateTons: Record<"1" | "2" | "3", number> = { "1": 0, "2": 0, "3": 0 };
  const rmGateCount: Record<"1" | "2" | "3", number> = { "1": 0, "2": 0, "3": 0 };
  let unassignedRmTons = 0;
  let unassignedRmCount = 0;

  for (const r of rmStock) {
    if (r.status === "issued") continue;
    const tons = getRecordWeightTons(r.weightKg || r.initialWeightKg);
    const parsed = parseFac03StackLocation(r.location);
    if (parsed) {
      const k = String(parsed.gate) as "1" | "2" | "3";
      rmGateTons[k] += tons;
      rmGateCount[k]++;
    } else {
      unassignedRmTons += tons;
      unassignedRmCount++;
    }
  }

  const rmTotalAssignedTons = rmGateTons["1"] + rmGateTons["2"] + rmGateTons["3"];
  const rmTotalAssignedCount = rmGateCount["1"] + rmGateCount["2"] + rmGateCount["3"];
  const rmTotalCap =
    activeRmLayouts.reduce((acc, z) => acc + (Number(z.maxCapacityTons) || 0), 0) || 1300;
  const rmGateCap = Math.round(rmTotalCap / 3);

  // Include unassigned RM inside Building 03's displayed total only when building 03 has no gate-parsed stock
  const rmEffectiveTons =
    rmTotalAssignedTons > 0 ? rmTotalAssignedTons : unassignedRmTons;
  const rmEffectiveCount =
    rmTotalAssignedCount > 0 ? rmTotalAssignedCount : unassignedRmCount;
  const rmReportedUnassignedTons = rmTotalAssignedTons > 0 ? unassignedRmTons : 0;
  const rmReportedUnassignedCount = rmTotalAssignedCount > 0 ? unassignedRmCount : 0;

  // --- 4. Assemble unified snapshots for all 5 aerial-map buildings ---
  const buildings: CampusBuildingSnapshot[] = CAMPUS_BUILDING_PLACEMENTS.map((placement) => {
    let subZones: CampusSubZoneMetric[] = [];
    let usedTons = 0;
    let maxCapacityTons = placement.defaultCapacityTons;
    let totalUnits = 0;
    let unitSummary = "";

    if (placement.id === "05") {
      usedTons = coil05Tons;
      maxCapacityTons = coil05Cap;
      totalUnits = coil05Count;
      unitSummary = `${coil05Count.toLocaleString("en-US")} ม้วน`;
      subZones = [
        {
          id: "coil-05",
          label: "เหล็กม้วน อาคาร 05",
          module: "coil",
          moduleLabel: "เหล็กม้วน",
          usedTons: coil05Tons,
          maxCapacityTons: coil05Cap,
          occupancyPct: pct(coil05Tons, coil05Cap),
          units: coil05Count,
          unitLabel: "ม้วน",
        },
      ];
    } else if (placement.id === "03") {
      usedTons = rmEffectiveTons;
      maxCapacityTons = rmTotalCap;
      totalUnits = rmEffectiveCount;
      unitSummary = `${rmEffectiveCount.toLocaleString("en-US")} มัด/รายการ`;
      subZones = [
        {
          id: "fac03-1",
          label: "ประตู FAC03/1",
          module: "rm",
          moduleLabel: "เหล็กแผ่น RM",
          usedTons: rmGateTons["1"],
          maxCapacityTons: rmGateCap,
          occupancyPct: pct(rmGateTons["1"], rmGateCap),
          units: rmGateCount["1"],
          unitLabel: "รายการ",
        },
        {
          id: "fac03-2",
          label: "ประตู FAC03/2",
          module: "rm",
          moduleLabel: "เหล็กแผ่น RM",
          usedTons: rmGateTons["2"],
          maxCapacityTons: rmGateCap,
          occupancyPct: pct(rmGateTons["2"], rmGateCap),
          units: rmGateCount["2"],
          unitLabel: "รายการ",
        },
        {
          id: "fac03-3",
          label: "ประตู FAC03/3",
          module: "rm",
          moduleLabel: "เหล็กแผ่น RM",
          usedTons: rmGateTons["3"],
          maxCapacityTons: Math.max(1, rmTotalCap - rmGateCap * 2),
          occupancyPct: pct(rmGateTons["3"], Math.max(1, rmTotalCap - rmGateCap * 2)),
          units: rmGateCount["3"],
          unitLabel: "รายการ",
        },
      ];
    } else if (placement.id === "E") {
      usedTons = coilE7E8Tons + slitE9.usedTons + slitE10.usedTons;
      maxCapacityTons = coilE7E8Cap + slitE9.maxCapacityTons + slitE10.maxCapacityTons;
      const slitTotalUnits = slitE9.totalCoils + slitE10.totalCoils;
      totalUnits = coilE7E8Count + slitTotalUnits;
      unitSummary = `${coilE7E8Count.toLocaleString("en-US")} ม้วน · ${slitTotalUnits.toLocaleString("en-US")} แถบ`;
      subZones = [
        {
          id: "coil-e7-e8",
          label: "เหล็กม้วน E7 – E8",
          module: "coil",
          moduleLabel: "เหล็กม้วน",
          usedTons: coilE7E8Tons,
          maxCapacityTons: coilE7E8Cap,
          occupancyPct: pct(coilE7E8Tons, coilE7E8Cap),
          units: coilE7E8Count,
          unitLabel: "ม้วน",
        },
        {
          id: "slit-e9",
          label: "เหล็กสลิต / ฟิล์ม E9",
          module: "slit",
          moduleLabel: "สลิต/ฟิล์ม",
          usedTons: slitE9.usedTons,
          maxCapacityTons: slitE9.maxCapacityTons,
          occupancyPct: slitE9.occupancyPct,
          units: slitE9.totalCoils,
          unitLabel: "แถบ",
          detailNote:
            slitE9.totalBaskets > 0
              ? `ตะกร้า ${slitE9.usedBaskets}/${slitE9.totalBaskets}`
              : undefined,
        },
        {
          id: "slit-e10",
          label: "เหล็กสลิต / ฟิล์ม E10",
          module: "slit",
          moduleLabel: "สลิต/ฟิล์ม",
          usedTons: slitE10.usedTons,
          maxCapacityTons: slitE10.maxCapacityTons,
          occupancyPct: slitE10.occupancyPct,
          units: slitE10.totalCoils,
          unitLabel: "แถบ",
          detailNote:
            slitE10.totalBaskets > 0
              ? `ตะกร้า ${slitE10.usedBaskets}/${slitE10.totalBaskets}`
              : undefined,
        },
      ];
    } else if (placement.id === "H") {
      usedTons = coilH7Tons + coilH9H10Tons + slitH.usedTons;
      maxCapacityTons = coilH7Cap + coilH9H10Cap + slitH.maxCapacityTons;
      const coilUnits = coilH7Count + coilH9H10Count;
      totalUnits = coilUnits + slitH.totalCoils;
      unitSummary = `${coilUnits.toLocaleString("en-US")} ม้วน · ${slitH.totalCoils.toLocaleString("en-US")} แถบ`;
      subZones = [
        {
          id: "coil-h7",
          label: "เหล็กม้วน H7",
          module: "coil",
          moduleLabel: "เหล็กม้วน",
          usedTons: coilH7Tons,
          maxCapacityTons: coilH7Cap,
          occupancyPct: pct(coilH7Tons, coilH7Cap),
          units: coilH7Count,
          unitLabel: "ม้วน",
        },
        {
          id: "coil-h9-h10",
          label: "เหล็กม้วน H9 – H10",
          module: "coil",
          moduleLabel: "เหล็กม้วน",
          usedTons: coilH9H10Tons,
          maxCapacityTons: coilH9H10Cap,
          occupancyPct: pct(coilH9H10Tons, coilH9H10Cap),
          units: coilH9H10Count,
          unitLabel: "ม้วน",
        },
        {
          id: "slit-h",
          label: "เหล็กสลิต / ฟิล์ม H",
          module: "slit",
          moduleLabel: "สลิต/ฟิล์ม",
          usedTons: slitH.usedTons,
          maxCapacityTons: slitH.maxCapacityTons,
          occupancyPct: slitH.occupancyPct,
          units: slitH.totalCoils,
          unitLabel: "แถบ",
          detailNote:
            slitH.totalBaskets > 0
              ? `ตะกร้า ${slitH.usedBaskets}/${slitH.totalBaskets}`
              : undefined,
        },
      ];
    } else if (placement.id === "I") {
      usedTons = slitI.usedTons;
      maxCapacityTons = slitI.maxCapacityTons;
      totalUnits = slitI.totalCoils;
      unitSummary = `${slitI.totalCoils.toLocaleString("en-US")} แถบ`;
      subZones = [
        {
          id: "slit-i",
          label: "เหล็กสลิต / ฟิล์ม I",
          module: "slit",
          moduleLabel: "สลิต/ฟิล์ม",
          usedTons: slitI.usedTons,
          maxCapacityTons: slitI.maxCapacityTons,
          occupancyPct: slitI.occupancyPct,
          units: slitI.totalCoils,
          unitLabel: "แถบ",
          detailNote:
            slitI.totalBaskets > 0
              ? `ตะกร้า ${slitI.usedBaskets}/${slitI.totalBaskets}`
              : undefined,
        },
      ];
    } else {
      usedTons = slitF.usedTons;
      maxCapacityTons = slitF.maxCapacityTons;
      totalUnits = slitF.totalCoils;
      unitSummary = `${slitF.totalCoils.toLocaleString("en-US")} แถบ`;
      subZones = [
        {
          id: "slit-f",
          label: "เหล็กสลิต / ฟิล์ม F",
          module: "slit",
          moduleLabel: "สลิต/ฟิล์ม",
          usedTons: slitF.usedTons,
          maxCapacityTons: slitF.maxCapacityTons,
          occupancyPct: slitF.occupancyPct,
          units: slitF.totalCoils,
          unitLabel: "แถบ",
          detailNote:
            slitF.totalBaskets > 0
              ? `ตะกร้า ${slitF.usedBaskets}/${slitF.totalBaskets}`
              : undefined,
        },
      ];
    }

    const occupancyPct = pct(usedTons, maxCapacityTons);
    const loadMeta = getLoadStatusMeta(occupancyPct, usedTons);

    return {
      placement,
      usedTons,
      maxCapacityTons,
      remainingTons: Math.max(0, maxCapacityTons - usedTons),
      occupancyPct,
      totalUnits,
      unitSummary,
      loadLevel: loadMeta.level,
      statusLabel: loadMeta.labelTh,
      statusColorHex: loadMeta.colorHex,
      subZones,
    };
  });

  const totalUsedTons = buildings.reduce((sum, b) => sum + b.usedTons, 0);
  const totalCapacityTons = buildings.reduce((sum, b) => sum + b.maxCapacityTons, 0);
  const totalUnitsAll = buildings.reduce((sum, b) => sum + b.totalUnits, 0);

  return {
    buildings,
    totalUsedTons,
    totalCapacityTons,
    overallOccupancyPct: pct(totalUsedTons, totalCapacityTons),
    totalUnitsLabel: `${totalUnitsAll.toLocaleString("en-US")} รายการ`,
    unassignedCoilTons,
    unassignedCoilCount,
    unassignedRmTons: rmReportedUnassignedTons,
    unassignedRmCount: rmReportedUnassignedCount,
  };
}
