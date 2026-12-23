/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from "three";
import {
  createPm3dTexturePack,
  createVehicleNumberDecalTexture,
} from "../pm3d/pm3dVehicleBuilders";
import {
  EvRepairZoneId,
  FORKLIFT_INTERACTIVE_ZONE_LIST,
} from "./evRepairZones";
import {
  BuiltEvHologramModel,
  animateHotspotBeacon,
  createHotspotBeacon,
} from "./evTractorHologramBuilder";

const _tmpColor = new THREE.Color();
const _cyanGlowColor = new THREE.Color("#00e5ff");
const _hoverGlowColor = new THREE.Color("#38bdf8");
const _deepCyanEmissive = new THREE.Color("#0284c7");

interface ForkliftZoneMaterialEntry {
  material: THREE.MeshStandardMaterial;
  base: {
    color: THREE.Color;
    emissive: THREE.Color;
    emissiveIntensity: number;
    opacity: number;
  };
}

/**
 * Procedural deep-lug forklift tire tread texture (diffuse + roughness/bump feel).
 */
function createForkliftTreadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#161d26";
  ctx.fillRect(0, 0, 256, 512);

  // Diagonal industrial chevron tread lugs
  const rows = 16;
  const rowH = 512 / rows;
  for (let i = 0; i < rows; i++) {
    const y = i * rowH;
    ctx.fillStyle = "#263241";
    // Left lug
    ctx.beginPath();
    ctx.moveTo(16, y + 4);
    ctx.lineTo(114, y + 12);
    ctx.lineTo(114, y + rowH - 6);
    ctx.lineTo(16, y + rowH - 12);
    ctx.closePath();
    ctx.fill();

    // Right lug (staggered)
    const y2 = (y + rowH * 0.5) % 512;
    ctx.beginPath();
    ctx.moveTo(240, y2 + 4);
    ctx.lineTo(142, y2 + 12);
    ctx.lineTo(142, y2 + rowH - 6);
    ctx.lineTo(240, y2 + rowH - 12);
    ctx.closePath();
    ctx.fill();

    // Subtle cyan groove highlight for hologram legibility
    ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(128, y + rowH);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Procedural hologram battery cell grid texture for the lower belly power pack.
 */
function createBatteryPackGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#0b2948");
  grad.addColorStop(1, "#061930");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Outer glowing cyan technical frame
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 492, 236);

  // Internal battery cell grid
  ctx.strokeStyle = "rgba(0, 229, 255, 0.52)";
  ctx.lineWidth = 2.5;
  for (let x = 44; x < 480; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 26);
    ctx.lineTo(x, 230);
    ctx.stroke();
  }
  for (let y = 76; y < 220; y += 52) {
    ctx.beginPath();
    ctx.moveTo(26, y);
    ctx.lineTo(486, y);
    ctx.stroke();
  }

  // Subtle power bar readout graphic
  ctx.fillStyle = "rgba(0, 229, 255, 0.22)";
  ctx.fillRect(46, 36, 418, 28);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(52, 42, 340, 16);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Procedural glowing hologram dashboard display screen texture.
 */
function createCockpitClusterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#041324";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);

  // Gauges
  ctx.beginPath();
  ctx.arc(68, 66, 36, Math.PI * 0.78, Math.PI * 2.22);
  ctx.strokeStyle = "#00e5ff";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(188, 66, 36, Math.PI * 0.78, Math.PI * 1.95);
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = "#e0f7ff";
  ctx.font = "700 18px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("FL-SYS", 128, 34);
  ctx.font = "600 13px sans-serif";
  ctx.fillStyle = "#7dd3fc";
  ctx.fillText("HYD OK", 128, 106);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

/**
 * Sculpted LatheGeometry tire profile (curved industrial rubber sidewall & deep rim bead).
 */
function createSculptedTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rRim = radius * 0.54;
  const rSidewall = radius * 0.85;
  const rShoulder = radius * 0.96;

  const pts = [
    new THREE.Vector2(rRim, -hw * 0.84),
    new THREE.Vector2(rRim + (radius - rRim) * 0.26, -hw * 0.96),
    new THREE.Vector2(rSidewall, -hw * 1.03),
    new THREE.Vector2(rShoulder, -hw * 0.93),
    new THREE.Vector2(radius, -hw * 0.78),
    new THREE.Vector2(radius, hw * 0.78),
    new THREE.Vector2(rShoulder, hw * 0.93),
    new THREE.Vector2(rSidewall, hw * 1.03),
    new THREE.Vector2(rRim + (radius - rRim) * 0.26, hw * 0.96),
    new THREE.Vector2(rRim, hw * 0.84),
  ];

  const geo = new THREE.LatheGeometry(pts, 40);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bespoke 3D Hologram 3-Stage Counterbalance Forklift (FL-*)
 * Crafted directly after the user's holographic CAD cutaway reference:
 * - Translucent cyan-glass sculpted body & rounded counterweight with glowing CAD wireframe edges
 *   (smoothly morphs into Solid Industrial Yellow PBR body when toggled to "ตัวถังจริง")
 * - Curved tubular ROPS overhead guard with overhead roof slats, LED work lamps & safety beacon
 * - Tall 3-Stage High-Visibility Mast, twin lift cylinders + center free-lift cylinder, tilt cylinders,
 *   slotted load backrest & forged tapered forks
 * - Rich glowing internal anatomy visible in X-Ray mode: finned rear traction motor, central hydraulic
 *   pump/valve manifold + braided hydraulic tubes, lower belly battery/power pack, front drive axle,
 *   inboard brake drums, rear radiator & cooling fan, rear steering axle & ergonomic suspension cockpit
 */
export function buildHoloForkliftModel(
  maxAnisotropy: number,
  initialVehicleId = "FL-01"
): BuiltEvHologramModel {
  const root = new THREE.Group();
  root.name = "FL_Holo_Forklift_3Stage";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const pmTextures = createPm3dTexturePack(maxAnisotropy);
  const treadTex = trackTex(createForkliftTreadTexture(maxAnisotropy));
  const batteryGridTex = trackTex(createBatteryPackGridTexture(maxAnisotropy));
  const clusterTex = trackTex(createCockpitClusterTexture(maxAnisotropy));

  // ============================================================================
  // 1. CLEAN DARK OBSIDIAN STUDIO FLOOR + GROUNDED CONTACT SHADOW (NO FLOOR RINGS)
  // ============================================================================
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x050b14,
      roughness: 0.34,
      metalness: 0.45,
    })
  );
  const floorMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(7.8, 56)), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0;
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: pmTextures.contactShadow,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    })
  );
  const shadowPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.1, 3.35)), shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.005, 0.06);
  shadowPlane.renderOrder = 1;
  root.add(shadowPlane);

  // ============================================================================
  // 2. SHARED HOLOGRAM WIREFRAME, SHELL & ZONE REGISTRAR
  // ============================================================================
  const holoWireMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const holoBrightWireMat = trackMat(
    new THREE.LineBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const shellMaterials: BuiltEvHologramModel["shellMaterials"] = [];
  const holoEdgeLines: THREE.LineSegments[] = [];
  const zoneMeshes = new Map<EvRepairZoneId, THREE.Mesh[]>();
  const meshBaseVisuals: BuiltEvHologramModel["meshBaseVisuals"] = new Map();
  const zoneMaterials = new Map<EvRepairZoneId, ForkliftZoneMaterialEntry[]>();
  const clonedMaterialCache = new Map<string, THREE.Material>();

  const attachEdges = (
    mesh: THREE.Mesh,
    threshold = 22,
    bright = false
  ) => {
    const edges = trackGeo(new THREE.EdgesGeometry(mesh.geometry, threshold));
    const lines = new THREE.LineSegments(edges, bright ? holoBrightWireMat : holoWireMat);
    lines.position.copy(mesh.position);
    lines.rotation.copy(mesh.rotation);
    lines.scale.copy(mesh.scale);
    mesh.parent?.add(lines);
    holoEdgeLines.push(lines);
  };

  const registerZoneMesh = (zoneId: EvRepairZoneId, mesh: THREE.Mesh) => {
    if (mesh.material && !Array.isArray(mesh.material)) {
      const key = `${zoneId}::${mesh.material.uuid}`;
      let cloned = clonedMaterialCache.get(key);
      if (!cloned) {
        cloned = mesh.material.clone();
        clonedMaterialCache.set(key, cloned);
        materials.push(cloned);

        const stdMat = cloned as THREE.MeshStandardMaterial;
        if (stdMat && "color" in stdMat && "emissive" in stdMat) {
          const list = zoneMaterials.get(zoneId) || [];
          list.push({
            material: stdMat,
            base: {
              color: stdMat.color.clone(),
              emissive: stdMat.emissive.clone(),
              emissiveIntensity: stdMat.emissiveIntensity ?? 0,
              opacity: stdMat.opacity ?? 1,
            },
          });
          zoneMaterials.set(zoneId, list);
        }
      }
      mesh.material = cloned;
    }

    const meshes = zoneMeshes.get(zoneId) || [];
    meshes.push(mesh);
    zoneMeshes.set(zoneId, meshes);
    mesh.userData.zoneId = zoneId;

    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat && "color" in mat && "emissive" in mat) {
      meshBaseVisuals.set(mesh, {
        color: mat.color.clone(),
        emissive: mat.emissive.clone(),
        emissiveIntensity: mat.emissiveIntensity ?? 0,
        opacity: mat.opacity ?? 1,
      });
    }
  };

  // Morphable Outer Shell Materials (Solid Yellow/Charcoal Paint <-> Translucent Cyan Hologram Glass)
  const hullYellowShellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4b400,
      roughness: 0.26,
      metalness: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
      emissive: 0x052842,
      emissiveIntensity: 0.14,
      transparent: true,
      opacity: 0.19,
      side: THREE.DoubleSide,
    })
  );
  shellMaterials.push({
    material: hullYellowShellMat,
    solidOpacity: 0.99,
    xrayOpacity: 0.18,
    solidColor: new THREE.Color(0xf4b400),
    xrayColor: new THREE.Color(0x0c639c),
    solidEmissive: new THREE.Color(0x1f1603),
    xrayEmissive: new THREE.Color(0x0088cc),
    solidEmissiveIntensity: 0.08,
    xrayEmissiveIntensity: 0.62,
  });

  const hullDarkShellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.55,
      clearcoat: 0.4,
      emissive: 0x041a30,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
    })
  );
  shellMaterials.push({
    material: hullDarkShellMat,
    solidOpacity: 0.99,
    xrayOpacity: 0.22,
    solidColor: new THREE.Color(0x1e293b),
    xrayColor: new THREE.Color(0x0a3e66),
    solidEmissive: new THREE.Color(0x06101c),
    xrayEmissive: new THREE.Color(0x026aa7),
    solidEmissiveIntensity: 0.06,
    xrayEmissiveIntensity: 0.54,
  });

  // Shared Internal Mechanical Materials (rich luminous cyan-tinted industrial metallics)
  const steelDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.36,
      metalness: 0.78,
      emissive: 0x072642,
      emissiveIntensity: 0.28,
    })
  );

  const chromeRodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbeeff,
      roughness: 0.14,
      metalness: 0.92,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
    })
  );

  const cyanHoloTechMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.28,
      metalness: 0.62,
      emissive: 0x0284c7,
      emissiveIntensity: 0.52,
    })
  );

  const motorCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.26,
      metalness: 0.72,
      emissive: 0x0369a1,
      emissiveIntensity: 0.58,
    })
  );

  const seatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.68,
      metalness: 0.18,
      emissive: 0x062540,
      emissiveIntensity: 0.26,
    })
  );

  const tireRubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: treadTex,
      color: 0x263342,
      roughness: 0.84,
      metalness: 0.12,
      emissive: 0x051a2e,
      emissiveIntensity: 0.22,
    })
  );

  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.32,
      metalness: 0.76,
      emissive: 0x083457,
      emissiveIntensity: 0.3,
    })
  );

  const brakeRotorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.32,
      metalness: 0.85,
      emissive: 0x073459,
      emissiveIntensity: 0.36,
    })
  );

  const ledWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f7ff,
      roughness: 0.15,
      metalness: 0.1,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
    })
  );

  const ledAmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.18,
      metalness: 0.1,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
    })
  );

  const ledRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0xef4444,
      emissiveIntensity: 1.15,
    })
  );

  const vehicleGroup = new THREE.Group();
  root.add(vehicleGroup);

  // ============================================================================
  // 3. SCULPTED TRANSLUCENT OUTER CHASSIS & CURVED COUNTERWEIGHT (X-RAY HULL)
  // ============================================================================
  const hullGroup = new THREE.Group();
  vehicleGroup.add(hullGroup);

  // Side-profile sculpted chassis silhouette (extruded cleanly across X width = 1.06m)
  // Coordinate system in Shape: x = Z (front to rear), y = Y (height) -> rotated -PI/2 around Y
  // Wait: if we draw in (z, y) and rotateY(-Math.PI/2): local +X maps to world +Z!
  // Let's verify: rotateY(-PI/2) transforms (x, y, z) -> (-z, y, x).
  // So local X = world Z, local Y = world Y, local Z = -world X.
  const bodyProfile = new THREE.Shape();
  bodyProfile.moveTo(-1.38, 0.36); // Lower rear bevel under counterweight
  bodyProfile.quadraticCurveTo(-1.54, 0.56, -1.52, 0.92); // Sculpted curved rear counterweight
  bodyProfile.quadraticCurveTo(-1.48, 1.10, -1.24, 1.12); // Counterweight top shoulder
  bodyProfile.lineTo(-0.76, 1.12); // Rear hood top
  bodyProfile.quadraticCurveTo(-0.62, 1.08, -0.56, 0.94); // Seat deck cowl transition
  bodyProfile.lineTo(-0.08, 0.94); // Under-seat deck
  bodyProfile.quadraticCurveTo(0.08, 0.92, 0.14, 0.58); // Step-down into operator footwell
  bodyProfile.lineTo(0.42, 0.58); // Footwell floor
  bodyProfile.quadraticCurveTo(0.56, 0.66, 0.68, 0.96); // Front dash/cowl nose rise
  bodyProfile.lineTo(0.92, 0.94); // Front mast fender lip
  bodyProfile.quadraticCurveTo(1.02, 0.84, 0.98, 0.52); // Front wheel arch drop
  bodyProfile.lineTo(0.86, 0.28); // Lower front belly
  bodyProfile.lineTo(-0.56, 0.26); // Flat lower belly pan (houses battery pack!)
  bodyProfile.quadraticCurveTo(-0.76, 0.28, -0.96, 0.44); // Rear wheel arch clearance
  bodyProfile.lineTo(-1.38, 0.36);

  const bodyExtrudeGeo = trackGeo(
    new THREE.ExtrudeGeometry(bodyProfile, {
      depth: 1.02,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.035,
      bevelSegments: 3,
      curveSegments: 16,
    })
  );
  bodyExtrudeGeo.translate(0, 0, -0.51);
  bodyExtrudeGeo.rotateY(-Math.PI / 2);
  bodyExtrudeGeo.computeVertexNormals();

  const mainHullMesh = new THREE.Mesh(bodyExtrudeGeo, hullYellowShellMat);
  mainHullMesh.castShadow = true;
  mainHullMesh.receiveShadow = true;
  hullGroup.add(mainHullMesh);
  attachEdges(mainHullMesh, 20, true);

  // Curved flared front wheel arches (left & right)
  const fenderProfile = new THREE.Shape();
  fenderProfile.absarc(0.68, 0.38, 0.44, Math.PI * 0.1, Math.PI * 0.92, false);
  fenderProfile.absarc(0.68, 0.38, 0.39, Math.PI * 0.92, Math.PI * 0.1, true);
  const fenderGeo = trackGeo(
    new THREE.ExtrudeGeometry(fenderProfile, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 18,
    })
  );
  fenderGeo.translate(0, 0, -0.11);
  fenderGeo.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const fender = new THREE.Mesh(fenderGeo, hullDarkShellMat);
    fender.position.x = side * 0.56;
    hullGroup.add(fender);
    attachEdges(fender, 24, false);
  }

  // Sculpted lower side step skirts (left & right boarding steps)
  for (const side of [-1, 1]) {
    const step = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.05, 0.52)),
      hullDarkShellMat
    );
    step.position.set(side * 0.56, 0.36, 0.08);
    hullGroup.add(step);
    attachEdges(step, 24, false);
  }

  // Rear rounded counterweight bumper collar + rear tow pin
  const rearCapGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.52, 0.56, 20, 1, false, Math.PI * 0.5, Math.PI));
  const rearCap = new THREE.Mesh(rearCapGeo, hullYellowShellMat);
  rearCap.position.set(0, 0.72, -1.16);
  rearCap.rotation.y = Math.PI;
  hullGroup.add(rearCap);
  attachEdges(rearCap, 22, false);

  const towPin = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 12)),
    steelDarkMat
  );
  towPin.position.set(0, 0.62, -1.56);
  vehicleGroup.add(towPin);
  registerZoneMesh("structure", towPin);

  // ============================================================================
  // 4. CURVED TUBULAR ROPS OVERHEAD GUARD + ROOF SLATS + WORK LIGHTS
  // ============================================================================
  const ropsGroup = new THREE.Group();
  vehicleGroup.add(ropsGroup);

  for (const side of [-1, 1]) {
    const xPos = side * 0.48;
    // Signature curved front-to-top-to-rear ROPS pillar rail (directly matching the reference silhouette)
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xPos, 0.88, 0.68),
      new THREE.Vector3(xPos, 1.38, 0.52),
      new THREE.Vector3(xPos, 1.88, 0.32),
      new THREE.Vector3(xPos, 2.09, 0.12),
      new THREE.Vector3(xPos, 2.11, -0.35),
      new THREE.Vector3(xPos, 2.09, -0.82),
      new THREE.Vector3(xPos, 1.56, -0.86),
      new THREE.Vector3(xPos, 1.06, -0.90),
    ]);
    const railGeo = trackGeo(new THREE.TubeGeometry(railCurve, 36, 0.036, 10, false));
    const railMesh = new THREE.Mesh(railGeo, steelDarkMat);
    railMesh.castShadow = true;
    ropsGroup.add(railMesh);
    registerZoneMesh("structure", railMesh);
    attachEdges(railMesh, 30, true);

    // Lower front gusset brace on A-pillar
    const brace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.05, 0.24, 0.14)),
      steelDarkMat
    );
    brace.position.set(xPos, 0.96, 0.62);
    ropsGroup.add(brace);
    registerZoneMesh("structure", brace);

    // Boarding grab handle on left A-pillar
    if (side === -1) {
      const handleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xPos - 0.04, 1.18, 0.56),
        new THREE.Vector3(xPos - 0.09, 1.32, 0.52),
        new THREE.Vector3(xPos - 0.04, 1.46, 0.46),
      ]);
      const handle = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(handleCurve, 12, 0.014, 8, false)),
        chromeRodMat
      );
      ropsGroup.add(handle);
      registerZoneMesh("structure", handle);
    }

    // Side rear-view mirror mounted on front pillar
    const mirrorArm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8)),
      steelDarkMat
    );
    mirrorArm.rotation.z = Math.PI / 2;
    mirrorArm.position.set(side * 0.55, 1.76, 0.38);
    ropsGroup.add(mirrorArm);
    registerZoneMesh("structure", mirrorArm);

    const mirrorBox = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.04, 0.15, 0.09)),
      steelDarkMat
    );
    mirrorBox.position.set(side * 0.61, 1.76, 0.38);
    ropsGroup.add(mirrorBox);
    registerZoneMesh("structure", mirrorBox);
    attachEdges(mirrorBox, 24, false);
  }

  // Front & rear upper transverse ROPS crossbars + 7 protective roof slats
  const roofFrontBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.02, 0.055, 0.075)),
    steelDarkMat
  );
  roofFrontBar.position.set(0, 2.09, 0.16);
  ropsGroup.add(roofFrontBar);
  registerZoneMesh("structure", roofFrontBar);
  attachEdges(roofFrontBar, 24, true);

  const roofRearBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.02, 0.055, 0.075)),
    steelDarkMat
  );
  roofRearBar.position.set(0, 2.09, -0.82);
  ropsGroup.add(roofRearBar);
  registerZoneMesh("structure", roofRearBar);
  attachEdges(roofRearBar, 24, true);

  for (let i = 0; i < 6; i++) {
    const zSlat = -0.68 + i * 0.14;
    const slat = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.92, 0.035, 0.025)),
      steelDarkMat
    );
    slat.position.set(0, 2.11, zSlat);
    ropsGroup.add(slat);
    registerZoneMesh("structure", slat);
    attachEdges(slat, 28, false);
  }

  // ROPS Lighting: Dual Front LED Work Spotlights, Top Warning Beacon, Rear Blue-Spot & Tail Lamps
  for (const side of [-1, 1]) {
    // High-mounted LED Work Light housing on front A-pillar
    const lampHousing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.095, 0.095, 0.085)),
      steelDarkMat
    );
    lampHousing.position.set(side * 0.45, 1.94, 0.38);
    ropsGroup.add(lampHousing);
    registerZoneMesh("lighting", lampHousing);
    attachEdges(lampHousing, 24, false);

    const lampLens = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.078, 0.02)),
      ledWhiteMat
    );
    lampLens.position.set(side * 0.45, 1.94, 0.428);
    ropsGroup.add(lampLens);
    registerZoneMesh("lighting", lampLens);

    // Amber Turn Signal under front work light
    const turnLens = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.075, 0.032, 0.02)),
      ledAmberMat
    );
    turnLens.position.set(side * 0.45, 1.86, 0.415);
    ropsGroup.add(turnLens);
    registerZoneMesh("lighting", turnLens);

    // Rear Combination LED Tail / Brake / Reverse Light Cluster on Counterweight
    const tailHousing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.075, 0.045)),
      steelDarkMat
    );
    tailHousing.position.set(side * 0.36, 1.02, -1.46);
    ropsGroup.add(tailHousing);
    registerZoneMesh("lighting", tailHousing);

    const tailRed = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.09, 0.052, 0.02)),
      ledRedMat
    );
    tailRed.position.set(side * 0.39, 1.02, -1.485);
    ropsGroup.add(tailRed);
    registerZoneMesh("lighting", tailRed);

    const tailAmber = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.048, 0.052, 0.02)),
      ledAmberMat
    );
    tailAmber.position.set(side * 0.31, 1.02, -1.485);
    ropsGroup.add(tailAmber);
    registerZoneMesh("lighting", tailAmber);
  }

  // Roof Amber Safety Strobe Beacon + Rear Blue Safety Spot Lamp
  const beaconBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.04, 16)),
    steelDarkMat
  );
  beaconBase.position.set(0, 2.14, -0.78);
  ropsGroup.add(beaconBase);
  registerZoneMesh("lighting", beaconBase);

  const beaconDome = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.045, 0.052, 0.095, 16)),
    ledAmberMat
  );
  beaconDome.position.set(0, 2.21, -0.78);
  ropsGroup.add(beaconDome);
  registerZoneMesh("lighting", beaconDome);

  const blueSpotLamp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.065, 0.06)),
    ledWhiteMat
  );
  blueSpotLamp.position.set(0, 2.09, -0.88);
  ropsGroup.add(blueSpotLamp);
  registerZoneMesh("lighting", blueSpotLamp);

  // ============================================================================
  // 5. 3-STAGE HIGH-VISIBILITY MAST, TWIN LIFT CYLINDERS, BACKREST & FORKS
  // ============================================================================
  const mastGroup = new THREE.Group();
  vehicleGroup.add(mastGroup);

  // 3-Stage Nested Vertical Mast Rails (Outer, Middle, Inner)
  const mastStages = [
    { xOffset: 0.37, height: 2.22, yCenter: 1.24, zOffset: 1.03, depth: 0.13, width: 0.068 },
    { xOffset: 0.30, height: 2.30, yCenter: 1.32, zOffset: 1.08, depth: 0.105, width: 0.054 },
    { xOffset: 0.235, height: 2.18, yCenter: 1.34, zOffset: 1.12, depth: 0.082, width: 0.044 },
  ];

  for (const stage of mastStages) {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(stage.width, stage.height, stage.depth)),
        steelDarkMat
      );
      rail.position.set(side * stage.xOffset, stage.yCenter, stage.zOffset);
      rail.castShadow = true;
      mastGroup.add(rail);
      registerZoneMesh("structure", rail);
      attachEdges(rail, 22, true);
    }
  }

  // Mast Cross-Braces (Top Arched Head, Upper-Mid, Lower)
  const mastBraces = [
    { y: 2.42, z: 1.07, w: 0.78, h: 0.09, d: 0.14 },
    { y: 1.92, z: 1.04, w: 0.74, h: 0.075, d: 0.09 },
    { y: 0.42, z: 1.04, w: 0.76, h: 0.11, d: 0.11 },
  ];
  for (const br of mastBraces) {
    const beam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(br.w, br.h, br.d)),
      steelDarkMat
    );
    beam.position.set(0, br.y, br.z);
    mastGroup.add(beam);
    registerZoneMesh("structure", beam);
    attachEdges(beam, 24, true);
  }

  // Twin Outer Hydraulic Lift Cylinders + Center Free-Lift Cylinder (Hero Hydraulics!)
  for (const side of [-1, 1]) {
    // Outer hydraulic cylinder barrel
    const barrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.044, 0.046, 1.48, 18)),
      cyanHoloTechMat
    );
    barrel.position.set(side * 0.28, 1.04, 0.96);
    mastGroup.add(barrel);
    registerZoneMesh("hydraulics", barrel);
    attachEdges(barrel, 28, true);

    // Chrome piston rod extending to upper mast crosshead
    const rod = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.72, 16)),
      chromeRodMat
    );
    rod.position.set(side * 0.28, 2.02, 0.96);
    mastGroup.add(rod);
    registerZoneMesh("hydraulics", rod);

    // Upper chain pulley sheave & steel lift chain
    const sheave = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.04, 20)),
      chromeRodMat
    );
    sheave.rotation.z = Math.PI / 2;
    sheave.position.set(side * 0.16, 2.16, 1.10);
    mastGroup.add(sheave);
    registerZoneMesh("structure", sheave);

    const chain = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.028, 1.56, 0.018)),
      chromeRodMat
    );
    chain.position.set(side * 0.16, 1.38, 1.14);
    mastGroup.add(chain);
    registerZoneMesh("structure", chain);
  }

  // Center Free-Lift Hydraulic Cylinder (prominent glowing center cylinder like the reference image!)
  const centerCylBarrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.056, 0.058, 1.24, 20)),
    cyanHoloTechMat
  );
  centerCylBarrel.position.set(0, 1.02, 1.07);
  mastGroup.add(centerCylBarrel);
  registerZoneMesh("hydraulics", centerCylBarrel);
  attachEdges(centerCylBarrel, 26, true);

  const centerCylRod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.64, 16)),
    chromeRodMat
  );
  centerCylRod.position.set(0, 1.88, 1.07);
  mastGroup.add(centerCylRod);
  registerZoneMesh("hydraulics", centerCylRod);

  // Twin Lower Mast Tilt Cylinders (bridging chassis to mast base)
  for (const side of [-1, 1]) {
    const tiltBarrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.038, 0.04, 0.42, 16)),
      cyanHoloTechMat
    );
    tiltBarrel.rotation.x = Math.PI / 2;
    tiltBarrel.position.set(side * 0.34, 0.56, 0.72);
    mastGroup.add(tiltBarrel);
    registerZoneMesh("hydraulics", tiltBarrel);

    const tiltRod = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.30, 14)),
      chromeRodMat
    );
    tiltRod.rotation.x = Math.PI / 2;
    tiltRod.position.set(side * 0.34, 0.56, 0.96);
    mastGroup.add(tiltRod);
    registerZoneMesh("hydraulics", tiltRod);
  }

  // Fork Carriage Plate + Slotted Load Backrest Guard (matching the crisp vertical bars in reference)
  const carriageTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.96, 0.095, 0.065)),
    steelDarkMat
  );
  carriageTop.position.set(0, 0.62, 1.21);
  mastGroup.add(carriageTop);
  registerZoneMesh("structure", carriageTop);
  attachEdges(carriageTop, 24, true);

  const carriageBottom = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.96, 0.095, 0.065)),
    steelDarkMat
  );
  carriageBottom.position.set(0, 0.28, 1.21);
  mastGroup.add(carriageBottom);
  registerZoneMesh("structure", carriageBottom);
  attachEdges(carriageBottom, 24, true);

  // Load Backrest Outer Frame & 7 Vertical Guard Slats
  const backrestTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.98, 0.045, 0.045)),
    steelDarkMat
  );
  backrestTop.position.set(0, 1.32, 1.22);
  mastGroup.add(backrestTop);
  registerZoneMesh("structure", backrestTop);
  attachEdges(backrestTop, 24, true);

  for (let i = 0; i < 7; i++) {
    const xBar = -0.45 + i * 0.15;
    const isOuter = i === 0 || i === 6;
    const bar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(isOuter ? 0.042 : 0.024, 0.74, 0.036)),
      steelDarkMat
    );
    bar.position.set(xBar, 0.96, 1.22);
    mastGroup.add(bar);
    registerZoneMesh("structure", bar);
    attachEdges(bar, 24, false);
  }

  // Pair of Forged Tapered Steel Forks (extending cleanly forward to z = +2.38)
  const forkBladeShape = new THREE.Shape();
  forkBladeShape.moveTo(0, 0);
  forkBladeShape.lineTo(1.12, 0.008);
  forkBladeShape.lineTo(1.12, 0.022);
  forkBladeShape.lineTo(0.45, 0.048);
  forkBladeShape.lineTo(0, 0.052);
  forkBladeShape.closePath();

  const forkBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(forkBladeShape, {
      depth: 0.115,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  forkBladeGeo.translate(0, 0, -0.0575);
  forkBladeGeo.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const xFork = side * 0.27;
    // Vertical fork shank
    const shank = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.115, 0.58, 0.052)),
      steelDarkMat
    );
    shank.position.set(xFork, 0.36, 1.265);
    shank.castShadow = true;
    mastGroup.add(shank);
    registerZoneMesh("structure", shank);
    attachEdges(shank, 24, true);

    // Tapered horizontal blade
    const blade = new THREE.Mesh(forkBladeGeo, steelDarkMat);
    blade.position.set(xFork, 0.072, 1.265);
    blade.castShadow = true;
    mastGroup.add(blade);
    registerZoneMesh("structure", blade);
    attachEdges(blade, 22, true);
  }

  // ============================================================================
  // 6. OPERATOR COCKPIT: ERGONOMIC SEAT, STEERING COLUMN, CLUSTER & LEVERS
  // ============================================================================
  const cockpitGroup = new THREE.Group();
  vehicleGroup.add(cockpitGroup);

  // Suspension Accordion Pedestal + Bolstered Seat Cushion + High Backrest + Armrests
  const seatPedestal = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.16, 0.34)),
    steelDarkMat
  );
  seatPedestal.position.set(0, 1.02, -0.32);
  cockpitGroup.add(seatPedestal);
  registerZoneMesh("sensors", seatPedestal);

  const seatCushion = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.11, 0.44)),
    seatMat
  );
  seatCushion.position.set(0, 1.14, -0.28);
  cockpitGroup.add(seatCushion);
  registerZoneMesh("sensors", seatCushion);
  attachEdges(seatCushion, 24, false);

  const seatBackrest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.44, 0.50, 0.11)),
    seatMat
  );
  seatBackrest.position.set(0, 1.42, -0.49);
  seatBackrest.rotation.x = -0.18;
  cockpitGroup.add(seatBackrest);
  registerZoneMesh("sensors", seatBackrest);
  attachEdges(seatBackrest, 24, true);

  for (const side of [-1, 1]) {
    const armrest = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.065, 0.05, 0.28)),
      seatMat
    );
    armrest.position.set(side * 0.26, 1.32, -0.34);
    cockpitGroup.add(armrest);
    registerZoneMesh("sensors", armrest);
  }

  // Sculpted Dashboard Cowl, Tilted Steering Column, 3-Spoke Wheel & Instrument Cluster
  const dashCowl = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.66, 0.34, 0.28)),
    steelDarkMat
  );
  dashCowl.position.set(0, 0.96, 0.56);
  dashCowl.rotation.x = -0.25;
  cockpitGroup.add(dashCowl);
  registerZoneMesh("sensors", dashCowl);
  attachEdges(dashCowl, 24, false);

  const clusterScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: clusterTex,
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
    })
  );
  const clusterScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.24, 0.12)),
    clusterScreenMat
  );
  clusterScreen.position.set(0, 1.14, 0.50);
  clusterScreen.rotation.x = -0.58;
  clusterScreen.rotation.y = Math.PI;
  cockpitGroup.add(clusterScreen);
  registerZoneMesh("sensors", clusterScreen);

  const steerCol = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.044, 0.52, 14)),
    steelDarkMat
  );
  steerCol.position.set(0, 1.16, 0.42);
  steerCol.rotation.x = -0.46;
  cockpitGroup.add(steerCol);
  registerZoneMesh("sensors", steerCol);

  const steerWheelGroup = new THREE.Group();
  steerWheelGroup.position.set(0, 1.38, 0.30);
  steerWheelGroup.rotation.x = 1.06;
  cockpitGroup.add(steerWheelGroup);

  const wheelRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.165, 0.022, 12, 28)),
    cyanHoloTechMat
  );
  steerWheelGroup.add(wheelRim);
  registerZoneMesh("sensors", wheelRim);

  const wheelHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14)),
    steelDarkMat
  );
  wheelHub.rotation.x = Math.PI / 2;
  steerWheelGroup.add(wheelHub);
  registerZoneMesh("sensors", wheelHub);

  // 3 Hydraulic Control Levers on right side of cowl
  for (let i = 0; i < 3; i++) {
    const leverX = 0.22 + i * 0.055;
    const leverRod = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8)),
      chromeRodMat
    );
    leverRod.position.set(leverX, 1.18, 0.44);
    leverRod.rotation.x = -0.22;
    cockpitGroup.add(leverRod);
    registerZoneMesh("sensors", leverRod);

    const knob = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.022, 12, 10)),
      cyanHoloTechMat
    );
    knob.position.set(leverX, 1.30, 0.41);
    cockpitGroup.add(knob);
    registerZoneMesh("sensors", knob);
  }

  // ============================================================================
  // 7. GLOWING INTERNAL ANATOMY (DIRECTLY MATCHING THE REFERENCE CUTAWAY!)
  // ============================================================================
  const internalGroup = new THREE.Group();
  vehicleGroup.add(internalGroup);

  // 7A. REAR FINNED ELECTRIC / TRACTION DRIVE MOTOR (z = -0.96, y = 0.80)
  const motorBarrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.165, 0.165, 0.44, 24)),
    motorCoreMat
  );
  motorBarrel.rotation.x = Math.PI / 2;
  motorBarrel.position.set(0, 0.80, -0.96);
  internalGroup.add(motorBarrel);
  registerZoneMesh("motor", motorBarrel);
  attachEdges(motorBarrel, 28, true);

  // 12 Radial Cooling Fins wrapped around motor barrel (signature look from reference!)
  for (let i = 0; i < 12; i++) {
    const zFin = -1.14 + i * 0.032;
    const fin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.192, 0.192, 0.011, 24)),
      motorCoreMat
    );
    fin.rotation.x = Math.PI / 2;
    fin.position.set(0, 0.80, zFin);
    internalGroup.add(fin);
    registerZoneMesh("motor", fin);
  }

  // Motor Front/Rear End Bells + Top Junction Box + Drive Coupling Shaft
  const motorEndRear = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.155, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    chromeRodMat
  );
  motorEndRear.rotation.x = -Math.PI / 2;
  motorEndRear.position.set(0, 0.80, -1.18);
  internalGroup.add(motorEndRear);
  registerZoneMesh("motor", motorEndRear);

  const motorTerminalBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.16)),
    cyanHoloTechMat
  );
  motorTerminalBox.position.set(0, 1.01, -0.96);
  internalGroup.add(motorTerminalBox);
  registerZoneMesh("motor", motorTerminalBox);
  attachEdges(motorTerminalBox, 24, true);

  const motorShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.34, 14)),
    chromeRodMat
  );
  motorShaft.rotation.x = Math.PI / 2;
  motorShaft.position.set(0, 0.78, -0.58);
  internalGroup.add(motorShaft);
  registerZoneMesh("motor", motorShaft);

  // 7B. CENTRAL HYDRAULIC PUMP, MANIFOLD VALVE ASSEMBLY & HIGH-PRESSURE LINES (z = -0.22, y = 0.78)
  const hydPumpBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.28, 20)),
    cyanHoloTechMat
  );
  hydPumpBody.rotation.z = Math.PI / 2;
  hydPumpBody.position.set(0, 0.78, -0.26);
  internalGroup.add(hydPumpBody);
  registerZoneMesh("hydraulics", hydPumpBody);
  attachEdges(hydPumpBody, 24, true);

  const hydValveBlock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.24)),
    cyanHoloTechMat
  );
  hydValveBlock.position.set(0.02, 0.76, 0.04);
  internalGroup.add(hydValveBlock);
  registerZoneMesh("hydraulics", hydValveBlock);
  attachEdges(hydValveBlock, 22, true);

  const hydFilterCan = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.20, 16)),
    chromeRodMat
  );
  hydFilterCan.position.set(-0.22, 0.74, -0.14);
  internalGroup.add(hydFilterCan);
  registerZoneMesh("hydraulics", hydFilterCan);

  // Curved High-Pressure Hydraulic Lines running from central pump/valve forward to the mast!
  for (const side of [-1, 1]) {
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.10, 0.76, 0.10),
      new THREE.Vector3(side * 0.18, 0.68, 0.42),
      new THREE.Vector3(side * 0.26, 0.62, 0.78),
      new THREE.Vector3(side * 0.28, 0.76, 0.96),
    ]);
    const hoseMesh = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(hoseCurve, 22, 0.014, 8, false)),
      chromeRodMat
    );
    internalGroup.add(hoseMesh);
    registerZoneMesh("hydraulics", hoseMesh);
  }

  // 7C. LOWER BELLY BATTERY / POWER PACK (Directly matching the glowing center-low block!)
  const batteryPackMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: batteryGridTex,
      color: 0x38bdf8,
      roughness: 0.32,
      metalness: 0.55,
      emissive: 0x0284c7,
      emissiveIntensity: 0.52,
    })
  );
  const batteryPack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.68, 0.34, 0.64)),
    batteryPackMat
  );
  batteryPack.position.set(0, 0.45, -0.24);
  internalGroup.add(batteryPack);
  registerZoneMesh("battery", batteryPack);
  attachEdges(batteryPack, 20, true);

  // Battery Top Busbar Terminals
  for (const side of [-1, 1]) {
    const term = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.12, 0.045, 0.46)),
      chromeRodMat
    );
    term.position.set(side * 0.22, 0.64, -0.24);
    internalGroup.add(term);
    registerZoneMesh("battery", term);
  }

  // 7D. FRONT DRIVE AXLE, TRANSMISSION & DIFFERENTIAL (drivetrain)
  const frontAxleBeam = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 1.06, 16)),
    steelDarkMat
  );
  frontAxleBeam.rotation.z = Math.PI / 2;
  frontAxleBeam.position.set(0, 0.38, 0.68);
  internalGroup.add(frontAxleBeam);
  registerZoneMesh("drivetrain", frontAxleBeam);

  const frontDiff = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.145, 16, 14)),
    cyanHoloTechMat
  );
  frontDiff.position.set(0, 0.39, 0.64);
  internalGroup.add(frontDiff);
  registerZoneMesh("drivetrain", frontDiff);
  attachEdges(frontDiff, 28, false);

  const gearbox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.30, 0.22, 0.34)),
    steelDarkMat
  );
  gearbox.position.set(0, 0.42, 0.38);
  internalGroup.add(gearbox);
  registerZoneMesh("drivetrain", gearbox);
  attachEdges(gearbox, 24, true);

  // 7E. REAR RADIATOR CORE, COOLING FAN & TWIN BREATHER PIPES (cooling)
  const radMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: pmTextures.radiatorFins,
      color: 0x7dd3fc,
      roughness: 0.36,
      metalness: 0.72,
      emissive: 0x0369a1,
      emissiveIntensity: 0.44,
    })
  );
  const radiator = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.60, 0.40, 0.09)), radMat);
  radiator.position.set(0, 0.84, -1.34);
  internalGroup.add(radiator);
  registerZoneMesh("cooling", radiator);
  attachEdges(radiator, 24, true);

  const fanShroud = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.16, 0.022, 10, 24)),
    cyanHoloTechMat
  );
  fanShroud.position.set(0, 0.84, -1.26);
  internalGroup.add(fanShroud);
  registerZoneMesh("cooling", fanShroud);

  // Twin vertical breather/cooling risers behind rear counterweight top (matching reference detail)
  for (const offset of [-0.08, 0.08]) {
    const riser = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 0.24, 12)),
      chromeRodMat
    );
    riser.position.set(offset, 1.24, -1.12);
    internalGroup.add(riser);
    registerZoneMesh("cooling", riser);
  }

  // 7F. SIDE CHARGING / FUEL SERVICE PORT MODULE (charging)
  const chargePort = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.20, 0.26)),
    cyanHoloTechMat
  );
  chargePort.position.set(-0.46, 0.68, -0.52);
  internalGroup.add(chargePort);
  registerZoneMesh("charging", chargePort);
  attachEdges(chargePort, 24, true);

  // 7G. REAR STEERING AXLE & HYDRAULIC STEER CYLINDER (suspension)
  const rearAxle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.92, 0.11, 0.14)),
    steelDarkMat
  );
  rearAxle.position.set(0, 0.29, -0.82);
  internalGroup.add(rearAxle);
  registerZoneMesh("suspension", rearAxle);
  attachEdges(rearAxle, 24, true);

  const steerCyl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.64, 14)),
    cyanHoloTechMat
  );
  steerCyl.rotation.z = Math.PI / 2;
  steerCyl.position.set(0, 0.30, -0.71);
  internalGroup.add(steerCyl);
  registerZoneMesh("suspension", steerCyl);

  // ============================================================================
  // 8. GROOVED FRONT DRIVE TIRES, REAR STEER TIRES & INBOARD BRAKE DRUMS
  // ============================================================================
  const frontTireGeo = trackGeo(createSculptedTireGeometry(0.38, 0.25));
  const rearTireGeo = trackGeo(createSculptedTireGeometry(0.29, 0.20));

  const buildWheelAssembly = (
    side: -1 | 1,
    isFront: boolean
  ) => {
    const r = isFront ? 0.38 : 0.29;
    const w = isFront ? 0.25 : 0.20;
    const x = side * (isFront ? 0.56 : 0.48);
    const z = isFront ? 0.68 : -0.82;

    const wheelGrp = new THREE.Group();
    wheelGrp.position.set(x, r, z);
    vehicleGroup.add(wheelGrp);

    // Sculpted Tire
    const tireMesh = new THREE.Mesh(isFront ? frontTireGeo : rearTireGeo, tireRubberMat);
    tireMesh.castShadow = true;
    tireMesh.receiveShadow = true;
    wheelGrp.add(tireMesh);
    registerZoneMesh("tires", tireMesh);

    // Subtle Hologram Rim Ring Highlight
    const rimRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(r * 0.56, 0.012, 10, 28)),
      cyanHoloTechMat
    );
    rimRing.rotation.y = Math.PI / 2;
    rimRing.position.x = side * (w * 0.44);
    wheelGrp.add(rimRing);
    registerZoneMesh("tires", rimRing);

    // Deep-Dish Steel Rim & Hub Cap
    const rimDisc = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(r * 0.54, r * 0.54, w * 0.78, 24)),
      rimMat
    );
    rimDisc.rotation.z = Math.PI / 2;
    wheelGrp.add(rimDisc);
    registerZoneMesh("tires", rimDisc);
    attachEdges(rimDisc, 28, false);

    const hubCap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(r * 0.22, r * 0.25, w * 0.92, 16)),
      steelDarkMat
    );
    hubCap.rotation.z = Math.PI / 2;
    wheelGrp.add(hubCap);
    registerZoneMesh("tires", hubCap);

    // 6 Lug Bolts
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2;
      const lug = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.025, 8)),
        chromeRodMat
      );
      lug.rotation.z = Math.PI / 2;
      lug.position.set(
        side * (w * 0.42),
        Math.sin(ang) * r * 0.36,
        Math.cos(ang) * r * 0.36
      );
      wheelGrp.add(lug);
      registerZoneMesh("tires", lug);
    }

    // Dedicated Inboard Brake Drum & Caliper on Front Drive Wheels (brakes zone!)
    if (isFront) {
      const brakeDrum = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.11, 22)),
        brakeRotorMat
      );
      brakeDrum.rotation.z = Math.PI / 2;
      brakeDrum.position.set(-side * 0.14, 0, 0);
      wheelGrp.add(brakeDrum);
      registerZoneMesh("brakes", brakeDrum);
      attachEdges(brakeDrum, 26, true);

      const caliper = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.09, 0.14, 0.12)),
        cyanHoloTechMat
      );
      caliper.position.set(-side * 0.15, 0.12, -0.09);
      wheelGrp.add(caliper);
      registerZoneMesh("brakes", caliper);
    }
  };

  buildWheelAssembly(-1, true);
  buildWheelAssembly(1, true);
  buildWheelAssembly(-1, false);
  buildWheelAssembly(1, false);

  // ============================================================================
  // 9. DYNAMIC REGISTRATION NUMBER DECALS (FL-01, FL-02, ...) — LEAK-FREE
  // ============================================================================
  const initialCleanCode = (initialVehicleId || "FL-01").trim();
  let lastAppliedLabel = initialCleanCode;
  let activeSideTex: THREE.Texture = createVehicleNumberDecalTexture(
    initialCleanCode,
    "yellow_body",
    maxAnisotropy
  );

  const sideDecalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: activeSideTex,
      transparent: true,
      roughness: 0.34,
      metalness: 0.12,
      emissive: 0x063459,
      emissiveIntensity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const sidePlateGeo = trackGeo(new THREE.PlaneGeometry(0.54, 0.18));
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(sidePlateGeo, sideDecalMat);
    plate.position.set(side * 0.556, 0.84, -0.92);
    plate.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    vehicleGroup.add(plate);
  }

  const rearPlate = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.46, 0.15)), sideDecalMat);
  rearPlate.position.set(0, 0.82, -1.565);
  rearPlate.rotation.y = Math.PI;
  vehicleGroup.add(rearPlate);

  // ============================================================================
  // 10. CLICKABLE ZONE PROXIES + 3D PULSING BLUE GLOW HOTSPOT BEACONS
  // ============================================================================
  const clickableProxies: THREE.Mesh[] = [];
  const proxyMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  for (const zone of FORKLIFT_INTERACTIVE_ZONE_LIST) {
    const r =
      zone.id === "hydraulics" || zone.id === "structure" || zone.id === "motor" ? 0.32 : 0.26;
    const proxy = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(r, 12, 10)), proxyMat);
    proxy.position.set(...zone.hotspotPos);
    proxy.userData.zoneId = zone.id;
    proxy.name = `proxy_${zone.id}`;
    root.add(proxy);
    clickableProxies.push(proxy);

    if (zone.secondaryHotspots) {
      zone.secondaryHotspots.forEach((pos, idx) => {
        const sub = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.22, 10, 8)),
          proxyMat
        );
        sub.position.set(...pos);
        sub.userData.zoneId = zone.id;
        sub.name = `proxy_${zone.id}_${idx}`;
        root.add(sub);
        clickableProxies.push(sub);
      });
    }
  }

  const beaconGroup = createHotspotBeacon(1.0, { geometries, materials });
  root.add(beaconGroup);

  const secondaryBeaconGroups: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const sub = createHotspotBeacon(0.68, { geometries, materials });
    sub.visible = false;
    root.add(sub);
    secondaryBeaconGroups.push(sub);
  }

  // ============================================================================
  // 11. 60 FPS SMOOTH ANIMATION LOOP (X-RAY MORPH + ELECTRIC BLUE GLOW + BEACONS)
  // ============================================================================
  let xrayBlend = 1;
  const smoothedFocusPos = new THREE.Vector3(0, 1.38, 1.08);

  const updateFrame: BuiltEvHologramModel["updateFrame"] = ({
    elapsed,
    delta,
    activeZoneId,
    hoveredZoneId,
    isXrayMode,
    activeHotspotPos,
    secondaryHotspotPositions,
  }) => {
    const safeDelta = Math.min(0.1, Math.max(0.001, delta));
    const targetXray = isXrayMode ? 1 : 0;
    xrayBlend = THREE.MathUtils.damp(xrayBlend, targetXray, 6.2, safeDelta);

    for (let i = 0; i < shellMaterials.length; i++) {
      const sm = shellMaterials[i];
      sm.material.opacity = THREE.MathUtils.lerp(sm.solidOpacity, sm.xrayOpacity, xrayBlend);
      sm.material.color.lerpColors(sm.solidColor, sm.xrayColor, xrayBlend);
      sm.material.emissive.lerpColors(sm.solidEmissive, sm.xrayEmissive, xrayBlend);
      sm.material.emissiveIntensity = THREE.MathUtils.lerp(
        sm.solidEmissiveIntensity,
        sm.xrayEmissiveIntensity,
        xrayBlend
      );
      sm.material.depthWrite = sm.material.opacity > 0.72;
    }

    const wirePulse = 0.08 * Math.sin(elapsed * 2.2);
    holoWireMat.opacity = THREE.MathUtils.lerp(0.05, 0.44 + wirePulse, xrayBlend);
    holoBrightWireMat.opacity = THREE.MathUtils.lerp(0.06, 0.68 + wirePulse, xrayBlend);

    const glowPulse = 0.5 + 0.5 * Math.sin(elapsed * 4.1);
    const activeLerp = Math.min(1, safeDelta * 10);
    const idleLerp = Math.min(1, safeDelta * 7);

    zoneMaterials.forEach((entries, zoneId) => {
      const isActive =
        zoneId === activeZoneId ||
        (activeZoneId === "overview" &&
          (zoneId === "hydraulics" || zoneId === "motor" || zoneId === "battery"));
      const isHovered = zoneId === hoveredZoneId && !isActive;

      for (let i = 0; i < entries.length; i++) {
        const { material: mat, base } = entries[i];

        if (isActive) {
          const boost =
            activeZoneId === "overview" ? 0.72 + glowPulse * 0.48 : 1.18 + glowPulse * 0.95;
          _tmpColor.copy(base.color).lerp(_cyanGlowColor, 0.48 + glowPulse * 0.22);
          mat.color.lerp(_tmpColor, activeLerp);
          mat.emissive.lerp(_cyanGlowColor, activeLerp);
          mat.emissiveIntensity = THREE.MathUtils.damp(mat.emissiveIntensity, boost, 8, safeDelta);
        } else if (isHovered) {
          _tmpColor.copy(base.color).lerp(_hoverGlowColor, 0.36);
          mat.color.lerp(_tmpColor, activeLerp);
          mat.emissive.lerp(_hoverGlowColor, activeLerp);
          mat.emissiveIntensity = THREE.MathUtils.damp(mat.emissiveIntensity, 0.9, 8, safeDelta);
        } else {
          mat.color.lerp(base.color, idleLerp);
          const idleEmissive = isXrayMode ? _deepCyanEmissive : base.emissive;
          mat.emissive.lerp(idleEmissive, idleLerp);
          const idleIntensity = isXrayMode
            ? Math.max(0.24, base.emissiveIntensity * 0.85)
            : base.emissiveIntensity * 0.35;
          mat.emissiveIntensity = THREE.MathUtils.damp(
            mat.emissiveIntensity,
            idleIntensity,
            7,
            safeDelta
          );
        }
      }
    });

    smoothedFocusPos.x = THREE.MathUtils.damp(smoothedFocusPos.x, activeHotspotPos.x, 9, safeDelta);
    smoothedFocusPos.y = THREE.MathUtils.damp(smoothedFocusPos.y, activeHotspotPos.y, 9, safeDelta);
    smoothedFocusPos.z = THREE.MathUtils.damp(smoothedFocusPos.z, activeHotspotPos.z, 9, safeDelta);

    beaconGroup.position.copy(smoothedFocusPos);
    animateHotspotBeacon(beaconGroup, elapsed, 0, true);

    for (let idx = 0; idx < secondaryBeaconGroups.length; idx++) {
      const subGroup = secondaryBeaconGroups[idx];
      const pos = secondaryHotspotPositions[idx];
      if (pos) {
        subGroup.visible = true;
        subGroup.position.copy(pos);
        animateHotspotBeacon(subGroup, elapsed, (idx + 1) * 1.15, false);
      } else {
        subGroup.visible = false;
      }
    }
  };

  const setVehicleLabel = (vehicleId: string) => {
    const cleanCode = (vehicleId || "FL-01").trim();
    if (cleanCode === lastAppliedLabel) return;
    lastAppliedLabel = cleanCode;

    const nextTex = createVehicleNumberDecalTexture(cleanCode, "yellow_body", maxAnisotropy);
    sideDecalMat.map = nextTex;
    sideDecalMat.needsUpdate = true;
    activeSideTex.dispose();
    activeSideTex = nextTex;
  };

  const dispose = () => {
    activeSideTex.dispose();
    pmTextures.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    root,
    shellMaterials,
    holoEdgeLines,
    zoneMeshes,
    meshBaseVisuals,
    clickableProxies,
    floorShaderMaterial: null,
    beaconGroup,
    secondaryBeaconGroups,
    updateFrame,
    setVehicleLabel,
    dispose,
  };
}
