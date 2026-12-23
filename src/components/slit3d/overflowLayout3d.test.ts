import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  OVERFLOW_SKID_PITCH_Z,
  computeOverflowRackDimensions3D,
  computeRequiredFrontClearanceForOverflow3D,
  computeRoadsideOverflowPlacements3D,
  mapMasterBuildingTo3D,
  parseOverflowBasketLocation3D,
} from "./overflowLayout3d";

describe("computeOverflowRackDimensions3D", () => {
  it("scales rack leg length dynamically to match actual coil width without any 2m cap", () => {
    const empty = computeOverflowRackDimensions3D(0);
    const small = computeOverflowRackDimensions3D(250);
    const medium = computeOverflowRackDimensions3D(1500);
    const over2m = computeOverflowRackDimensions3D(3400);
    const over5m = computeOverflowRackDimensions3D(5200);

    assert.equal(empty.legSpanX, 0.65);
    assert.equal(small.legSpanX, 0.65);
    assert.equal(medium.legSpanX, 1.74);
    assert.equal(over2m.legSpanX, 3.64);
    assert.equal(over5m.legSpanX, 5.44);

    assert.ok(medium.totalLengthX > small.totalLengthX);
    assert.ok(over2m.totalLengthX > 4.0);
    assert.ok(over5m.totalLengthX > over2m.totalLengthX);
    // Sleeper always exceeds actual coil span so coils never overhang off the tip
    assert.ok(over5m.legSpanX > over5m.coilSpanM);
  });
});

describe("parseOverflowBasketLocation3D", () => {
  it("maps all Building H overflow barcodes (H, H2, H3, H4, Thai prefix) into one unified Building H2 zone", () => {
    const samples = [
      "H-OV01",
      "H-OV1",
      "H2-OV01",
      "H3-OV01",
      "H4-OV01",
      "H3/OV01",
      "อาคาร H3 OV01",
      "H-OV01-L1",
      "H-OV01-L2", // always single-tier layer 1
    ];

    for (const sample of samples) {
      const parsed = parseOverflowBasketLocation3D(sample);
      assert.ok(parsed, `Expected "${sample}" to parse as overflow`);
      assert.equal(parsed.buildingId, "H2");
      assert.equal(parsed.gateId, "H");
      assert.equal(parsed.rowId, "OV");
      assert.equal(parsed.slotNumber, 1);
      assert.equal(parsed.basketCode, "H-OV01");
      assert.equal(parsed.canonicalLocation, "H-OV01");
      assert.equal(parsed.layer, 1);
      assert.equal(parsed.isOverflow, true);
    }
  });

  it("parses E9, F, and E10 overflow barcodes accurately", () => {
    const e9 = parseOverflowBasketLocation3D("E9-OV02");
    assert.deepEqual(e9, {
      buildingId: "E9",
      gateId: "E9",
      rowId: "OV",
      slotNumber: 2,
      basketCode: "E9-OV02",
      layer: 1,
      canonicalLocation: "E9-OV02",
      isOverflow: true,
    });

    const f3 = parseOverflowBasketLocation3D("F3-OV05");
    assert.equal(f3?.buildingId, "F");
    assert.equal(f3?.basketCode, "F-OV05");

    const e10 = parseOverflowBasketLocation3D("E10-OV12");
    assert.equal(e10?.buildingId, "E10");
    assert.equal(e10?.basketCode, "E10-OV12");
    assert.equal(e10?.slotNumber, 12);
  });

  it("returns null for standard basket codes and unsupported buildings", () => {
    assert.equal(parseOverflowBasketLocation3D("H2-A01"), null);
    assert.equal(parseOverflowBasketLocation3D("E9-B05-L2"), null);
    assert.equal(parseOverflowBasketLocation3D("F-C10"), null);
    assert.equal(parseOverflowBasketLocation3D("E10-A01"), null);
    assert.equal(parseOverflowBasketLocation3D("I-OV01"), null);
    assert.equal(parseOverflowBasketLocation3D(""), null);
  });
});

describe("computeRoadsideOverflowPlacements3D", () => {
  it("aligns A-frame headboards near baskets while extending each rack tip by its own coil width (including > 2,000mm)", () => {
    const halfCorridorX = 3.55; // roadWidth 4.6 (2.3) + apron 1.25
    const usedWidthMmByCode = {
      "H-OV01": 250,
      "H-OV02": 1800,
      "H-OV03": 3600, // exceeds 2,000mm!
    };
    const frontClearanceX = computeRequiredFrontClearanceForOverflow3D(
      "H2",
      ["H4-OV03", "H-OV01", "H3-OV02", "H2-OV01", "E9-OV01"],
      usedWidthMmByCode
    );
    const result = computeRoadsideOverflowPlacements3D({
      buildingId: "H2",
      codes: ["H4-OV03", "H-OV01", "H3-OV02", "H2-OV01", "E9-OV01"],
      slabWidth: 74,
      halfCorridorX,
      usedWidthMmByCode,
      frontClearanceX,
    });

    // Deduplicates H-OV01 & H2-OV01, ignores E9-OV01, sorts 01 -> 02 -> 03
    assert.deepEqual(
      result.placements.map((p) => p.basketCode),
      ["H-OV01", "H-OV02", "H-OV03"]
    );

    const h2FirstSlotLeftEdgeX = halfCorridorX + frontClearanceX;
    const roadRightEdgeX = 2.3;
    const portalPostRightEdgeX = halfCorridorX + 0.13; // 3.68

    // Each rack's length grows with its coil width
    assert.ok(result.placements[1].rackLengthX > result.placements[0].rackLengthX);
    assert.ok(result.placements[2].rackLengthX > result.placements[1].rackLengthX);

    // All A-frame headboards align along the exact same X line facing the baskets
    const headPositions = result.placements.map(
      (p) => Math.round((p.worldX + p.rackLengthX / 2) * 1000) / 1000
    );
    assert.equal(headPositions[0], headPositions[1]);
    assert.equal(headPositions[1], headPositions[2]);

    for (const p of result.placements) {
      assert.equal(p.rotationY, Math.PI);
      const skidRoadTipX = p.worldX - p.rackLengthX / 2;
      const skidBasketHeadX = p.worldX + p.rackLengthX / 2;
      assert.ok(
        skidRoadTipX > roadRightEdgeX && skidRoadTipX > portalPostRightEdgeX,
        `Skid ${p.basketCode} road tip (${skidRoadTipX}) must clear road & portal posts`
      );
      assert.ok(
        skidBasketHeadX < h2FirstSlotLeftEdgeX,
        `Skid ${p.basketCode} A-frame head (${skidBasketHeadX}) must clear Gate H2 slot 01 (${h2FirstSlotLeftEdgeX})`
      );
    }

    // Sequential Z alignment with exact pitch
    assert.equal(
      Math.round((result.placements[1].worldZ - result.placements[0].worldZ) * 1000) /
        1000,
      OVERFLOW_SKID_PITCH_Z
    );
    assert.equal(
      Math.round((result.placements[2].worldZ - result.placements[1].worldZ) * 1000) /
        1000,
      OVERFLOW_SKID_PITCH_Z
    );
    assert.ok(result.zoneBounds);
    assert.equal(result.zoneBounds?.roadFacingSignX, -1);
  });

  it("places E9/F overflow racks with A-frame head facing baskets (+X) and open tip facing road (-X)", () => {
    const slabWidth = 34.6;
    const result = computeRoadsideOverflowPlacements3D({
      buildingId: "E9",
      codes: ["E9-OV02", "E9-OV01"],
      slabWidth,
      halfCorridorX: 3.55,
      usedWidthMmByCode: { "E9-OV01": 600, "E9-OV02": 1400 },
    });

    assert.equal(result.placements.length, 2);
    const roadEdgeX = -slabWidth / 2; // -17.3
    const firstSlotLeftEdge = -12.01 - 2.28 / 2; // -13.15
    for (const p of result.placements) {
      assert.equal(p.rotationY, Math.PI);
      assert.ok(p.worldX - p.rackLengthX / 2 > roadEdgeX);
      assert.ok(p.worldX + p.rackLengthX / 2 < firstSlotLeftEdge);
    }

    // E10 faces opposite (baskets/ROW A at -X, road at +X -> rotationY = 0)
    const e10Res = computeRoadsideOverflowPlacements3D({
      buildingId: "E10",
      codes: ["E10-OV01"],
      slabWidth: 22.8,
      halfCorridorX: 3.55,
      usedWidthMmByCode: { "E10-OV01": 2400 },
    });
    assert.equal(e10Res.placements.length, 1);
    assert.equal(e10Res.placements[0].rotationY, 0);
    assert.equal(e10Res.zoneBounds?.roadFacingSignX, 1);
  });

  it("returns empty array and null zoneBounds when no overflow skids exist", () => {
    const res = computeRoadsideOverflowPlacements3D({
      buildingId: "H2",
      codes: [],
      slabWidth: 74,
      halfCorridorX: 3.55,
    });
    assert.equal(res.placements.length, 0);
    assert.equal(res.zoneBounds, null);
    assert.equal(res.minRequiredSlabDepth, 0);
    assert.equal(res.maxRackLengthX, 0);
  });

  it("maps master building IDs to 3D building IDs", () => {
    assert.equal(mapMasterBuildingTo3D("H"), "H2");
    assert.equal(mapMasterBuildingTo3D("H3"), "H2");
    assert.equal(mapMasterBuildingTo3D("E9"), "E9");
    assert.equal(mapMasterBuildingTo3D("F"), "F");
    assert.equal(mapMasterBuildingTo3D("E10"), "E10");
    assert.equal(mapMasterBuildingTo3D("I"), null);
  });
});
