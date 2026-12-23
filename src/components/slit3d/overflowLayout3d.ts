/**
 * Pure 3D Overflow Skid (แคร่เสริมชั่วคราว — ขอบถนน) parsing & roadside alignment math.
 * Decoupled from Firebase/Three.js so it can be unit-tested cleanly via node:test.
 */

export type OverflowBuildingId3D = "E9" | "H2" | "F" | "E10";

export interface ParsedOverflowLocation3D {
  buildingId: OverflowBuildingId3D;
  gateId: string; // "H" for all Building H* overflow codes, or "E9" | "F" | "E10"
  rowId: "OV";
  slotNumber: number; // 1..99
  basketCode: string; // e.g. "H-OV01", "E9-OV01", "F-OV01", "E10-OV01"
  layer: 1;
  canonicalLocation: string; // e.g. "H-OV01"
  isOverflow: true;
}

export interface OverflowRackDimensions3D {
  /** Total accumulated coil width in meters (unbounded, 1:1 true scale) */
  coilSpanM: number;
  /** Length of twin horizontal timber sleepers from A-frame headboard face to open tip */
  legSpanX: number;
  /** Overall rack length along X from A-frame rear back to open front tip */
  totalLengthX: number;
}

export interface OverflowPlacement3D {
  basketCode: string;
  slotNumber: number;
  slotIndex: number;
  worldX: number;
  worldZ: number;
  /** Y rotation in radians so the A-frame head (local -X) faces baskets and open tip (local +X) faces road */
  rotationY: number;
  /** Dynamic total rack length along X (m) computed from actual coil width */
  rackLengthX: number;
  /** Dynamic sleeper leg span along X (m) */
  legSpanX: number;
}

export interface OverflowZoneBounds3D {
  centerX: number;
  centerZ: number;
  widthX: number;
  lengthZ: number;
  /** Direction (+1 or -1 on X) pointing toward the driving road */
  roadFacingSignX: 1 | -1;
  /** World X edge of the zone pad on the basket-facing (headboard) side */
  basketSideEdgeX: number;
}

// 3D Overflow Skid dimensions (1 world unit = 1 meter)
// Triangular A-frame steel cradle rack placed perpendicular to the road:
// Head (A-frame backrest) faces the baskets; open twin-leg tip extends toward the road
// dynamically based on total slit coil width (no 2.0m limit!).
export const OVERFLOW_AFRAME_HEAD_DEPTH_X = 0.88; // Depth of triangular A-frame headboard
export const OVERFLOW_MIN_LEG_SPAN_X = 0.65; // Compact minimum horizontal rail span when empty / single narrow coil
export const OVERFLOW_TIP_MARGIN_X = 0.24; // Nose margin past last coil + front steel tie-plate
export const OVERFLOW_REAR_BASE_MARGIN_X = 0.04; // Rear base channel overhang
export const OVERFLOW_SKID_WIDTH_X = 2.86; // Reference nominal 2m rack length (used as fallback)
export const OVERFLOW_SKID_LENGTH_Z = 1.44; // Rack width parallel to road (encloses 1.32m slit coil OD)
export const OVERFLOW_SKID_HEIGHT_Y = 1.96; // A-frame headboard peak height
export const OVERFLOW_SKID_PITCH_Z = 2.05; // Center-to-center spacing side-by-side along roadside line
export const OVERFLOW_DEFAULT_FRONT_CLEARANCE_X = 4.11; // Standard portal-to-slot01 clearance

/**
 * Computes exact 3D A-frame overflow rack length from total accumulated slit coil width (mm).
 * No 2,000 mm cap: the horizontal twin timber sleepers grow 1:1 with the real total coil width.
 */
export function computeOverflowRackDimensions3D(
  usedWidthMm: number
): OverflowRackDimensions3D {
  const safeMm =
    Number.isFinite(usedWidthMm) && usedWidthMm > 0 ? usedWidthMm : 0;
  const coilSpanM = Math.round((safeMm / 1000) * 1000) / 1000;
  const legSpanX =
    Math.round(
      Math.max(OVERFLOW_MIN_LEG_SPAN_X, coilSpanM + OVERFLOW_TIP_MARGIN_X) *
        1000
    ) / 1000;
  const totalLengthX =
    Math.round(
      (OVERFLOW_AFRAME_HEAD_DEPTH_X + legSpanX + OVERFLOW_REAR_BASE_MARGIN_X) *
        1000
    ) / 1000;
  return {
    coilSpanM,
    legSpanX,
    totalLengthX,
  };
}

/**
 * Parses temporary overflow skid barcodes into a unified 3D building coordinate.
 *
 * Key rule:
 * - ALL Building H overflow barcodes ("H-OV01", "H2-OV01", "H3-OV01", "H4-OV01", "อาคาร H3 OV01")
 *   map into a SINGLE unified roadside zone inside Building "H2" with canonical code "H-OV01".
 * - "E9-OV01" -> Building "E9" ("E9-OV01")
 * - "F-OV01", "F3-OV01" -> Building "F" ("F-OV01")
 * - "E10-OV01" -> Building "E10" ("E10-OV01")
 * - Returns null for non-overflow barcodes or unknown buildings (e.g. "I-OV01").
 */
export function parseOverflowBasketLocation3D(
  rawLocation?: string | null
): ParsedOverflowLocation3D | null {
  if (!rawLocation) return null;
  let cleaned = String(rawLocation).trim().toUpperCase();
  cleaned = cleaned.replace(/^อาคาร\s*/i, "").trim();
  if (!cleaned) return null;

  let buildingId: OverflowBuildingId3D | null = null;
  let gateId = "";
  let rest = "";

  if (/^E-?10(?![0-9])/.test(cleaned)) {
    buildingId = "E10";
    gateId = "E10";
    rest = cleaned.replace(/^E-?10\s*[-/_]?\s*/, "");
  } else if (/^E-?9(?![0-9])/.test(cleaned)) {
    buildingId = "E9";
    gateId = "E9";
    rest = cleaned.replace(/^E-?9\s*[-/_]?\s*/, "");
  } else if (/^H(?:\d+)?(?:\s*[-/_]\s*|\s*)OV/.test(cleaned)) {
    // H-OV01, H2-OV01, H3-OV01, H4-OV01, H3 OV01, HOV01 -> unified Building H2 roadside zone
    buildingId = "H2";
    gateId = "H";
    rest = cleaned.replace(/^H(?:\d+)?\s*[-/_]?\s*/, "");
  } else if (/^F(?:\d+)?(?:\s*[-/_]\s*|\s*)OV/.test(cleaned)) {
    buildingId = "F";
    gateId = "F";
    rest = cleaned.replace(/^F(?:\d+)?\s*[-/_]?\s*/, "");
  } else {
    return null;
  }

  const ovMatch = rest.match(
    /^OV\s*[-/_]?\s*(\d{1,2})(?:\s*[-/_]?\s*(?:L|LAYER|ชั้น)?[12])?$/i
  );
  if (!ovMatch) return null;

  const slotNumber = parseInt(ovMatch[1], 10);
  if (!Number.isFinite(slotNumber) || slotNumber < 1 || slotNumber > 99) {
    return null;
  }

  const padded = String(slotNumber).padStart(2, "0");
  const basketCode = `${gateId}-OV${padded}`;

  return {
    buildingId,
    gateId,
    rowId: "OV",
    slotNumber,
    basketCode,
    layer: 1,
    canonicalLocation: basketCode,
    isOverflow: true,
  };
}

/**
 * Maps a Master Space building ID ("H" | "F" | "E9" | "E10" | "I") to its 3D Building ID.
 */
export function mapMasterBuildingTo3D(
  masterBuildingId: string
): OverflowBuildingId3D | null {
  const clean = String(masterBuildingId || "").trim().toUpperCase();
  if (clean === "H" || clean === "H2" || clean === "H3" || clean === "H4") {
    return "H2";
  }
  if (clean === "E9" || clean === "F" || clean === "E10") {
    return clean;
  }
  return null;
}

/**
 * Computes required front-of-slab clearance (portal edge to Slot 01 left edge)
 * so even extra-long overflow racks (> 2m coils) fit cleanly between the road and baskets.
 */
export function computeRequiredFrontClearanceForOverflow3D(
  buildingId: OverflowBuildingId3D,
  codes: string[],
  usedWidthMmByCode: Record<string, number> = {}
): number {
  let maxRackLen = 0;
  for (const raw of codes) {
    const parsed = parseOverflowBasketLocation3D(raw);
    if (!parsed || parsed.buildingId !== buildingId) continue;
    const widthMm = usedWidthMmByCode[parsed.basketCode] ?? 0;
    const dims = computeOverflowRackDimensions3D(widthMm);
    if (dims.totalLengthX > maxRackLen) maxRackLen = dims.totalLengthX;
  }
  if (maxRackLen <= 0) return OVERFLOW_DEFAULT_FRONT_CLEARANCE_X;
  // Portal margin (0.23m) + maxRackLen + ROW badge aisle (1.02m)
  return (
    Math.round(
      Math.max(OVERFLOW_DEFAULT_FRONT_CLEARANCE_X, maxRackLen + 1.25) * 1000
    ) / 1000
  );
}

/**
 * Computes clean sequential roadside world positions for variable-length A-frame overflow racks.
 *
 * Alignment & Orientation ("หันหัวแคร่ไปทางตะกร้า หันปลายแคร่มาทางถนน" + ความยาวตามหน้ากว้างจริง):
 * - All overflow racks align their A-frame headboards (หัวแคร่) along a clean line facing the baskets,
 *   while each rack's open twin-leg tip (ปลายแคร่) extends toward the road according to its actual coil width!
 * - H2 / E9 / F: baskets at +X, road at -X -> rotationY = Math.PI, roadFacingSignX = -1.
 * - E10: ROW A racks at -X, central road at +X -> rotationY = 0, roadFacingSignX = +1.
 */
export function computeRoadsideOverflowPlacements3D(params: {
  buildingId: OverflowBuildingId3D;
  codes: string[];
  slabWidth: number;
  halfCorridorX: number;
  usedWidthMmByCode?: Record<string, number>;
  /** Optional portal-to-slot01 clearance (for H2/E9/F) so headboards align neatly right beside the ROW badge aisle */
  frontClearanceX?: number;
}): {
  placements: OverflowPlacement3D[];
  zoneBounds: OverflowZoneBounds3D | null;
  minRequiredSlabDepth: number;
  maxRackLengthX: number;
} {
  const {
    buildingId,
    codes,
    slabWidth,
    halfCorridorX,
    usedWidthMmByCode = {},
    frontClearanceX = OVERFLOW_DEFAULT_FRONT_CLEARANCE_X,
  } = params;

  // Deduplicate & sort numerically by slotNumber (H-OV01, H-OV02, H-OV03...)
  const byCode = new Map<string, ParsedOverflowLocation3D>();
  for (const raw of codes) {
    const parsed = parseOverflowBasketLocation3D(raw);
    if (!parsed || parsed.buildingId !== buildingId) continue;
    if (!byCode.has(parsed.basketCode)) {
      byCode.set(parsed.basketCode, parsed);
    }
  }

  const ordered = Array.from(byCode.values()).sort(
    (a, b) => a.slotNumber - b.slotNumber
  );

  if (ordered.length === 0) {
    return {
      placements: [],
      zoneBounds: null,
      minRequiredSlabDepth: 0,
      maxRackLengthX: 0,
    };
  }

  const dimsList = ordered.map((item) =>
    computeOverflowRackDimensions3D(usedWidthMmByCode[item.basketCode] ?? 0)
  );
  const maxRackLengthX = Math.max(...dimsList.map((d) => d.totalLengthX));

  let rotationY: number;
  let roadFacingSignX: 1 | -1;
  // Shared headboard alignment edge X (every rack's A-frame back touches this line!)
  let headBackAnchorX: number;

  if (buildingId === "H2") {
    // Gate H2 front apron: portal at halfCorridorX (3.55), slot 01 left edge at halfCorridorX + frontClearanceX
    // Leave 1.02m aisle for ROW A-D floor badges between headboard back and slot 01
    rotationY = Math.PI;
    roadFacingSignX = -1;
    const slot01LeftEdgeX = halfCorridorX + frontClearanceX;
    headBackAnchorX = slot01LeftEdgeX - 1.02;
  } else if (buildingId === "E10") {
    // Left shoulder of E10 central road: A-frame head aligned along left road border (-3.65), open tip extends +X
    rotationY = 0;
    roadFacingSignX = 1;
    headBackAnchorX = -3.65;
  } else {
    // E9 & F: portal at -slabWidth / 2, slot 01 left edge at -slabWidth / 2 + frontClearanceX
    rotationY = Math.PI;
    roadFacingSignX = -1;
    const slot01LeftEdgeX = -slabWidth / 2 + frontClearanceX;
    headBackAnchorX = slot01LeftEdgeX - 1.02;
  }

  const count = ordered.length;
  const totalLineSpanZ = (count - 1) * OVERFLOW_SKID_PITCH_Z;
  const startZ = -totalLineSpanZ / 2;

  const placements: OverflowPlacement3D[] = ordered.map((item, idx) => {
    const dims = dimsList[idx];
    // Center X = headBackAnchorX shifted toward the road by half this rack's own totalLengthX
    const centerX = headBackAnchorX + roadFacingSignX * (dims.totalLengthX / 2);
    return {
      basketCode: item.basketCode,
      slotNumber: item.slotNumber,
      slotIndex: idx,
      worldX: Math.round(centerX * 1000) / 1000,
      worldZ: Math.round((startZ + idx * OVERFLOW_SKID_PITCH_Z) * 1000) / 1000,
      rotationY,
      rackLengthX: dims.totalLengthX,
      legSpanX: dims.legSpanX,
    };
  });

  const padWidthX = Math.round((maxRackLengthX + 0.26) * 1000) / 1000;
  const basketSideEdgeX =
    Math.round((headBackAnchorX - roadFacingSignX * 0.13) * 1000) / 1000;
  const zoneCenterX =
    Math.round((basketSideEdgeX + roadFacingSignX * (padWidthX / 2)) * 1000) /
    1000;
  const lengthZ = totalLineSpanZ + OVERFLOW_SKID_LENGTH_Z + 0.96;

  const zoneBounds: OverflowZoneBounds3D = {
    centerX: zoneCenterX,
    centerZ: 0,
    widthX: padWidthX,
    lengthZ: Math.round(lengthZ * 1000) / 1000,
    roadFacingSignX,
    basketSideEdgeX,
  };

  const minRequiredSlabDepth = Math.round((lengthZ + 2.8) * 1000) / 1000;

  return {
    placements,
    zoneBounds,
    minRequiredSlabDepth,
    maxRackLengthX,
  };
}
