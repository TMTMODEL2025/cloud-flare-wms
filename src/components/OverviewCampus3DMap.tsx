import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  Building2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  MoveHorizontal,
  ZoomIn,
  ZoomOut,
  X,
  ArrowRight,
  Lock,
  Layers,
  Disc,
  Sheet,
  Box,
  Info,
} from "lucide-react";
import {
  CoilLayoutZone,
  CoilStockRecord,
  subscribeToCoilLayouts,
  subscribeToCoilStock,
} from "../services/coilDataService";
import {
  RmLayoutZone,
  RmStockRecord,
  subscribeToRmLayouts,
  subscribeToRmStock,
} from "../services/rmDataService";
import {
  SlitWarehouseSpaceCloudDoc,
  subscribeToSlitSpaceConfig,
} from "../services/slitDataService";
import {
  CAMPUS_BUILDING_PLACEMENTS,
  CAMPUS_MAP_IMAGE_URL,
  CAMPUS_MAP_WORLD_DEPTH,
  CAMPUS_MAP_WORLD_WIDTH,
  CampusBuildingId,
  CampusBuildingSnapshot,
  CampusModuleKey,
  buildCampusBuildingSnapshots,
  getLoadStatusMeta,
  uvToWorldXZ,
} from "../utils/campusBuildingStats";
import {
  FIXED_CAMPUS_CAMERA,
  clampPanX,
  clampZoom,
  computeHorizontalPanMetrics,
  getFixedCameraVectors,
} from "../utils/campusMapPan";

interface OverviewCampus3DMapProps {
  canNavigate?: (menuId: string) => boolean;
  onNavigate: (module: string) => void;
}

interface TooltipState {
  buildingId: CampusBuildingId;
  x: number;
  y: number;
}

interface PanUiState {
  canPan: boolean;
  canPanLeft: boolean;
  canPanRight: boolean;
  zoom: number;
}

interface BuildingMeshRig {
  id: CampusBuildingId;
  root: THREE.Group;
  roofGroup: THREE.Group;
  edgeMat: THREE.LineBasicMaterial;
  roofMat: THREE.MeshStandardMaterial;
  baseRoofY: number;
  currentRoofLift: number;
  targetRoofLift: number;
  labelAnchorY: number;
  worldX: number;
  worldZ: number;
  accentColor: THREE.Color;
  statusColor: THREE.Color;
}

const MODULE_META: Record<
  CampusModuleKey,
  { label: string; buttonLabel: string; colorClass: string; badgeClass: string; Icon: typeof Disc }
> = {
  coil: {
    label: "เหล็กม้วน",
    buttonLabel: "เปิดหน้าเหล็กม้วน",
    colorClass: "bg-[#087eaf] hover:bg-[#076a94] text-white",
    badgeClass:
      "bg-[#e0f2fe] text-[#075985] border-[#bae6fd] dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800/70",
    Icon: Disc,
  },
  slit: {
    label: "เหล็กสลิต / ฟิล์ม",
    buttonLabel: "เปิดหน้าเหล็กสลิต / ฟิล์ม",
    colorClass: "bg-[#0f766e] hover:bg-[#115e59] text-white",
    badgeClass:
      "bg-[#ccfbf1] text-[#115e59] border-[#99f6e4] dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800/70",
    Icon: Layers,
  },
  rm: {
    label: "เหล็กแผ่น RM",
    buttonLabel: "เปิดหน้าเหล็กแผ่น RM",
    colorClass: "bg-[#b45309] hover:bg-[#92400e] text-white",
    badgeClass:
      "bg-[#fef3c7] text-[#92400e] border-[#fde68a] dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/70",
    Icon: Sheet,
  },
};

const LEGEND_ITEMS = [
  { label: "0% ว่าง", hex: "#94a3b8" },
  { label: "1–49% ปกติ", hex: "#16a34a" },
  { label: "50–74% ปานกลาง", hex: "#0284c7" },
  { label: "75–89% ใกล้เต็ม", hex: "#f59e0b" },
  { label: "≥90% หนาแน่นสูง", hex: "#dc2626" },
];

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _scratchVec = new THREE.Vector3();
const _scratchColor = new THREE.Color();
const _hoverBorderColor = new THREE.Color("#0ea5e9");
const _selectedBorderColor = new THREE.Color("#f59e0b");

function formatTons(value: number, decimals = 1): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: value >= 100 ? 0 : decimals,
    maximumFractionDigits: decimals,
  });
}

function detectDarkMode(): boolean {
  if (typeof document === "undefined") return false;
  const html = document.documentElement;
  if (html.classList.contains("dark") || html.classList.contains("theme-dark")) {
    return true;
  }
  const shell = document.querySelector(".shell");
  if (shell && (shell.classList.contains("dark") || shell.classList.contains("theme-dark"))) {
    return true;
  }
  return false;
}

function createGableRoofGeometry(width: number, depth: number, ridgeHeight: number): THREE.ExtrudeGeometry {
  const bevel = 0.012;
  const innerW = Math.max(0.2, width - bevel * 2);
  const halfD = Math.max(0.1, depth * 0.5 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-halfD, 0);
  shape.lineTo(0, ridgeHeight);
  shape.lineTo(halfD, 0);
  shape.closePath();

  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: innerW,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 1,
  };
  const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  // Extrude runs along +Z; rotate so ridge aligns along +X centered at origin
  geo.translate(0, 0, -innerW * 0.5);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export const OverviewCampus3DMap: React.FC<OverviewCampus3DMapProps> = ({
  canNavigate,
  onNavigate,
}) => {
  // Live Cloudflare D1 inventory states
  const [coilStock, setCoilStock] = useState<CoilStockRecord[]>([]);
  const [coilLayouts, setCoilLayouts] = useState<CoilLayoutZone[]>([]);
  const [rmStock, setRmStock] = useState<RmStockRecord[]>([]);
  const [rmLayouts, setRmLayouts] = useState<RmLayoutZone[]>([]);
  const [slitSpaceConfig, setSlitSpaceConfig] = useState<SlitWarehouseSpaceCloudDoc | null>(null);
  const [isLoadedFlags, setIsLoadedFlags] = useState({
    coil: false,
    rm: false,
    slit: false,
  });

  // Interactive UI states
  const [hoveredId, setHoveredId] = useState<CampusBuildingId | null>(null);
  const [selectedId, setSelectedId] = useState<CampusBuildingId | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [mapTextureReady, setMapTextureReady] = useState(false);
  const [panUiState, setPanUiState] = useState<PanUiState>({
    canPan: false,
    canPanLeft: false,
    canPanRight: false,
    zoom: FIXED_CAMPUS_CAMERA.minZoom,
  });

  // Refs for Three.js imperative engine & direct DOM label projection
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const rigsRef = useRef<Map<CampusBuildingId, BuildingMeshRig>>(new Map());
  const hoveredIdRef = useRef<CampusBuildingId | null>(null);
  const selectedIdRef = useRef<CampusBuildingId | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const panControlsRef = useRef<{
    panToWorldX: (worldX: number) => void;
    nudge: (direction: -1 | 1) => void;
    adjustZoom: (delta: number) => void;
    reset: () => void;
  } | null>(null);

  // Keep refs in sync
  useEffect(() => {
    hoveredIdRef.current = hoveredId;
    requestRenderRef.current?.();
  }, [hoveredId]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    requestRenderRef.current?.();
  }, [selectedId]);

  // Subscribe to all 3 live Cloudflare D1 warehouse sources
  useEffect(() => {
    let active = true;

    const unsubCoilStock = subscribeToCoilStock(
      (records) => {
        if (!active) return;
        setCoilStock(records);
        setIsLoadedFlags((prev) => (prev.coil ? prev : { ...prev, coil: true }));
      },
      () => {
        if (!active) return;
        setIsLoadedFlags((prev) => (prev.coil ? prev : { ...prev, coil: true }));
      }
    );

    const unsubCoilLayouts = subscribeToCoilLayouts(
      (zones) => {
        if (!active) return;
        setCoilLayouts(zones);
      },
      () => {}
    );

    const unsubRmStock = subscribeToRmStock((records) => {
      if (!active) return;
      setRmStock(records);
      setIsLoadedFlags((prev) => (prev.rm ? prev : { ...prev, rm: true }));
    });

    const unsubRmLayouts = subscribeToRmLayouts((zones) => {
      if (!active) return;
      setRmLayouts(zones);
    });

    const unsubSlitSpace = subscribeToSlitSpaceConfig(
      (config) => {
        if (!active) return;
        setSlitSpaceConfig(config);
        setIsLoadedFlags((prev) => (prev.slit ? prev : { ...prev, slit: true }));
      },
      () => {
        if (!active) return;
        setIsLoadedFlags((prev) => (prev.slit ? prev : { ...prev, slit: true }));
      }
    );

    return () => {
      active = false;
      unsubCoilStock();
      unsubCoilLayouts();
      unsubRmStock();
      unsubRmLayouts();
      unsubSlitSpace();
    };
  }, []);

  // Compute live building snapshots
  const aggregation = useMemo(
    () =>
      buildCampusBuildingSnapshots({
        coilStock,
        coilLayouts,
        rmStock,
        rmLayouts,
        slitSpaceConfig,
      }),
    [coilStock, coilLayouts, rmStock, rmLayouts, slitSpaceConfig]
  );

  const snapshotById = useMemo(() => {
    const map = new Map<CampusBuildingId, CampusBuildingSnapshot>();
    for (const b of aggregation.buildings) {
      map.set(b.placement.id, b);
    }
    return map;
  }, [aggregation.buildings]);

  const hoveredSnapshot = tooltip ? snapshotById.get(tooltip.buildingId) || null : null;
  const selectedSnapshot = selectedId ? snapshotById.get(selectedId) || null : null;
  const overallStatus = getLoadStatusMeta(
    aggregation.overallOccupancyPct,
    aggregation.totalUsedTons
  );
  const allLoaded = isLoadedFlags.coil && isLoadedFlags.rm && isLoadedFlags.slit;
  const hasUnassigned = aggregation.unassignedCoilCount > 0 || aggregation.unassignedRmCount > 0;

  // Push live inventory status colors into 3D roofs (animated smoothly in renderTick)
  useEffect(() => {
    const rigs = rigsRef.current;
    for (const b of aggregation.buildings) {
      const rig = rigs.get(b.placement.id);
      if (!rig) continue;
      rig.statusColor.set(b.statusColorHex);
    }
    requestRenderRef.current?.();
  }, [aggregation]);

  // Smoothly slide horizontally to center a selected building (angle stays fixed)
  const focusBuilding = useCallback((id: CampusBuildingId) => {
    const placement = CAMPUS_BUILDING_PLACEMENTS.find((p) => p.id === id);
    if (!placement) return;
    setSelectedId(id);
    setTooltip(null);
    const { x } = uvToWorldXZ(placement.u, placement.v);
    panControlsRef.current?.panToWorldX(x);
  }, []);

  const nudgePan = useCallback((direction: -1 | 1) => {
    panControlsRef.current?.nudge(direction);
  }, []);

  const adjustZoom = useCallback((delta: number) => {
    panControlsRef.current?.adjustZoom(delta);
  }, []);

  const resetView = useCallback(() => {
    setSelectedId(null);
    setHoveredId(null);
    setTooltip(null);
    panControlsRef.current?.reset();
  }, []);

  // Close modal with Escape key
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  // Initialize Three.js WebGL scene
  useEffect(() => {
    if (webglFailed) return;
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement("canvas");
      const probeGl =
        probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
      if (!probeGl) {
        setWebglFailed(true);
        return;
      }
      const debugExt = probeGl.getExtension("WEBGL_debug_renderer_info");
      const rendererStr = debugExt
        ? String(probeGl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || "")
        : "";
      probeGl.getExtension("WEBGL_lose_context")?.loseContext();
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa/i.test(
        rendererStr
      );

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = !isSoftwareGl;
      if (!isSoftwareGl) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }

      const initW = Math.max(container.clientWidth, 320);
      const initH = Math.max(container.clientHeight, 240);
      renderer.setSize(initW, initH, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      // Allow vertical touch page scroll while supporting horizontal left-right map panning
      renderer.domElement.style.touchAction = "pan-y";
      container.innerHTML = "";
      container.appendChild(renderer.domElement);

      // Scene & Environment
      const scene = new THREE.Scene();
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;

      // Theme-aware horizon, fog, and ground skirt
      const groundSkirtMat = new THREE.MeshStandardMaterial({
        roughness: 0.96,
        metalness: 0.0,
      });
      const slabFrameMat = new THREE.MeshStandardMaterial({
        roughness: 0.65,
        metalness: 0.15,
      });
      const siteFog = new THREE.Fog("#e6ecf2", 42, 118);
      scene.fog = siteFog;

      const applyThemePalette = () => {
        const isDark = detectDarkMode();
        const skyHex = isDark ? "#0f172a" : "#e5ecf3";
        const skirtHex = isDark ? "#131e33" : "#dce5ee";
        const frameHex = isDark ? "#334155" : "#94a3b8";
        scene.background = new THREE.Color(skyHex);
        siteFog.color.set(skyHex);
        groundSkirtMat.color.set(skirtHex);
        slabFrameMat.color.set(frameHex);
      };
      applyThemePalette();

      // Extended ground skirt around aerial map slab
      const groundSkirtGeo = new THREE.PlaneGeometry(240, 240);
      groundSkirtGeo.rotateX(-Math.PI * 0.5);
      const groundSkirt = new THREE.Mesh(groundSkirtGeo, groundSkirtMat);
      groundSkirt.position.y = -0.32;
      groundSkirt.receiveShadow = !isSoftwareGl;
      scene.add(groundSkirt);

      // Architectural beveled base frame holding the aerial campus map
      const slabFrameGeo = new THREE.BoxGeometry(
        CAMPUS_MAP_WORLD_WIDTH + 0.9,
        0.34,
        CAMPUS_MAP_WORLD_DEPTH + 0.9
      );
      const slabFrame = new THREE.Mesh(slabFrameGeo, slabFrameMat);
      slabFrame.position.y = -0.18;
      slabFrame.receiveShadow = !isSoftwareGl;
      scene.add(slabFrame);

      // Aerial campus map ground plane (exact 16:9 ratio)
      const mapGeo = new THREE.PlaneGeometry(
        CAMPUS_MAP_WORLD_WIDTH,
        CAMPUS_MAP_WORLD_DEPTH
      );
      mapGeo.rotateX(-Math.PI * 0.5);
      const mapMat = new THREE.MeshStandardMaterial({
        color: "#cbd5e1",
        roughness: 0.92,
        metalness: 0.02,
      });
      const mapMesh = new THREE.Mesh(mapGeo, mapMat);
      mapMesh.position.y = 0;
      mapMesh.receiveShadow = !isSoftwareGl;
      scene.add(mapMesh);

      const disposables: Array<{ dispose: () => void }> = [
        envTex,
        pmremGenerator,
        groundSkirtGeo,
        groundSkirtMat,
        slabFrameGeo,
        slabFrameMat,
        mapGeo,
        mapMat,
      ];

      // Load real aerial site photo texture
      const texLoader = new THREE.TextureLoader();
      let mapTex: THREE.Texture | null = null;
      let isMounted = true;
      texLoader.load(
        CAMPUS_MAP_IMAGE_URL,
        (tex) => {
          if (!isMounted) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
          tex.needsUpdate = true;
          mapTex = tex;
          mapMat.map = tex;
          mapMat.color.set("#ffffff");
          mapMat.needsUpdate = true;
          setMapTextureReady(true);
          requestRender();
        },
        undefined,
        () => {
          if (!isMounted) return;
          setMapTextureReady(true);
          requestRender();
        }
      );

      // Lighting rig
      const hemiLight = new THREE.HemisphereLight("#f8fafc", "#64748b", 1.15);
      scene.add(hemiLight);

      const dirKey = new THREE.DirectionalLight("#fff7e8", 1.45);
      dirKey.position.set(18, 32, 22);
      if (!isSoftwareGl) {
        dirKey.castShadow = true;
        dirKey.shadow.mapSize.set(2048, 2048);
        dirKey.shadow.camera.left = -28;
        dirKey.shadow.camera.right = 28;
        dirKey.shadow.camera.top = 18;
        dirKey.shadow.camera.bottom = -18;
        dirKey.shadow.camera.near = 6;
        dirKey.shadow.camera.far = 85;
        dirKey.shadow.bias = -0.0005;
        dirKey.shadow.normalBias = 0.04;
      }
      scene.add(dirKey);

      const rimLight = new THREE.DirectionalLight("#bae6fd", 0.55);
      rimLight.position.set(-22, 16, -18);
      scene.add(rimLight);

      // Build all 5 roof-only 3D warehouse models aligned directly on the aerial map
      const ridgeBeamMat = new THREE.MeshStandardMaterial({
        color: "#f8fafc",
        roughness: 0.32,
        metalness: 0.45,
      });
      const proxyMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      disposables.push(ridgeBeamMat, proxyMat);

      const pickingMeshes: THREE.Object3D[] = [];
      const rigs = new Map<CampusBuildingId, BuildingMeshRig>();

      for (const p of CAMPUS_BUILDING_PLACEMENTS) {
        const { x, z } = uvToWorldXZ(p.u, p.v);
        const root = new THREE.Group();
        root.position.set(x, 0, z);
        root.rotation.y = p.rotY;
        scene.add(root);

        const accentColor = new THREE.Color(p.accentHex);
        const statusColor = new THREE.Color("#94a3b8");

        // Pitched industrial gable roof seated flush on the exact aerial photo footprint
        const baseRoofY = 0.02;
        const roofGroup = new THREE.Group();
        roofGroup.position.y = baseRoofY;
        const ridgeH = Math.min(0.74, p.depth * 0.26);
        const roofGeo = createGableRoofGeometry(p.width, p.depth, ridgeH);
        const roofMat = new THREE.MeshStandardMaterial({
          color: statusColor.clone(),
          emissive: statusColor.clone(),
          emissiveIntensity: 0.24,
          roughness: 0.52,
          metalness: 0.06,
        });
        const roofMesh = new THREE.Mesh(roofGeo, roofMat);
        roofMesh.castShadow = !isSoftwareGl;
        roofMesh.receiveShadow = !isSoftwareGl;
        roofGroup.add(roofMesh);
        disposables.push(roofGeo, roofMat);

        // Ridge ventilation cap along roof apex
        const ridgeGeo = new THREE.BoxGeometry(p.width, 0.07, 0.12);
        const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeBeamMat);
        ridgeMesh.position.y = ridgeH + 0.03;
        roofGroup.add(ridgeMesh);
        disposables.push(ridgeGeo);

        // Crisp roof outline trim
        const edgeGeo = new THREE.EdgesGeometry(roofGeo, 25);
        const edgeMat = new THREE.LineBasicMaterial({
          color: "#ffffff",
          transparent: true,
          opacity: 0.72,
        });
        const roofEdge = new THREE.LineSegments(edgeGeo, edgeMat);
        roofGroup.add(roofEdge);
        disposables.push(edgeGeo, edgeMat);

        root.add(roofGroup);

        // Invisible picking proxy on Layer 1 for crisp, fast raycasting over the roof
        const proxyH = ridgeH + 0.75;
        const proxyGeo = new THREE.BoxGeometry(p.width + 0.55, proxyH, p.depth + 0.55);
        const proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
        proxyMesh.position.y = proxyH * 0.5;
        proxyMesh.layers.set(1);
        proxyMesh.userData = { buildingId: p.id };
        root.add(proxyMesh);
        pickingMeshes.push(proxyMesh);
        disposables.push(proxyGeo);

        rigs.set(p.id, {
          id: p.id,
          root,
          roofGroup,
          edgeMat,
          roofMat,
          baseRoofY,
          currentRoofLift: 0,
          targetRoofLift: 0,
          labelAnchorY: baseRoofY + ridgeH + 0.42,
          worldX: x,
          worldZ: z,
          accentColor,
          statusColor,
        });
      }

      rigsRef.current = rigs;

      // Sync initial roof status colors immediately if already loaded
      for (const b of aggregation.buildings) {
        const rig = rigs.get(b.placement.id);
        if (!rig) continue;
        rig.statusColor.set(b.statusColorHex);
        rig.roofMat.color.copy(rig.statusColor);
        rig.roofMat.emissive.copy(rig.statusColor);
      }

      // Fixed-angle 3D Camera (NO 360° orbit rotation; strictly horizontal left-right pan + bounded zoom)
      const camera = new THREE.PerspectiveCamera(
        FIXED_CAMPUS_CAMERA.fovDeg,
        initW / initH,
        0.5,
        220
      );

      let viewportW = initW;
      let viewportH = initH;
      let currentZoom: number = FIXED_CAMPUS_CAMERA.minZoom;
      let targetZoom: number = FIXED_CAMPUS_CAMERA.minZoom;
      let currentPanX = 0;
      let targetPanX = 0;
      let panMetrics = computeHorizontalPanMetrics(viewportW, viewportH, currentZoom);

      const applyCameraTransform = () => {
        const vecs = getFixedCameraVectors(currentPanX, currentZoom);
        camera.position.set(vecs.position[0], vecs.position[1], vecs.position[2]);
        camera.lookAt(vecs.target[0], vecs.target[1], vecs.target[2]);
      };
      applyCameraTransform();

      let lastSyncedUi: PanUiState = {
        canPan: false,
        canPanLeft: false,
        canPanRight: false,
        zoom: FIXED_CAMPUS_CAMERA.minZoom,
      };
      const syncPanUiState = (force = false) => {
        const edgeEps = 0.2;
        const next: PanUiState = {
          canPan: panMetrics.canPan,
          canPanLeft: panMetrics.canPan && currentPanX > -panMetrics.maxPanX + edgeEps,
          canPanRight: panMetrics.canPan && currentPanX < panMetrics.maxPanX - edgeEps,
          zoom: Math.round(targetZoom * 100) / 100,
        };
        if (
          force ||
          next.canPan !== lastSyncedUi.canPan ||
          next.canPanLeft !== lastSyncedUi.canPanLeft ||
          next.canPanRight !== lastSyncedUi.canPanRight ||
          next.zoom !== lastSyncedUi.zoom
        ) {
          lastSyncedUi = next;
          setPanUiState(next);
        }
      };
      syncPanUiState(true);

      // Raycaster (Layer 1 only — invisible proxy boxes)
      const raycaster = new THREE.Raycaster();
      raycaster.layers.set(1);
      const pointerNdc = new THREE.Vector2();
      let lastRayTime = 0;

      const projectLabels = () => {
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w <= 0 || h <= 0) return;

        rigs.forEach((rig) => {
          const el = labelRefs.current[rig.id];
          if (!el) return;
          _scratchVec.set(
            rig.worldX,
            rig.labelAnchorY + rig.currentRoofLift,
            rig.worldZ
          );
          _scratchVec.project(camera);
          const visible = _scratchVec.z >= -1 && _scratchVec.z <= 1;
          if (!visible) {
            el.style.opacity = "0";
            el.style.pointerEvents = "none";
            return;
          }
          const px = (_scratchVec.x * 0.5 + 0.5) * w;
          const py = (-_scratchVec.y * 0.5 + 0.5) * h;
          el.style.opacity = "1";
          el.style.pointerEvents = "auto";
          el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%)`;
        });
      };

      // Coalesced on-demand render scheduler with WebGL fenceSync pacing on software GL
      let rafId = 0;
      let lastTime = performance.now();
      let waitingForGpu = false;
      const gl2 = isSoftwareGl ? (renderer.getContext() as WebGL2RenderingContext) : null;

      const renderTick = (now: number) => {
        rafId = 0;
        if (!isMounted || waitingForGpu) return;

        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        let needsMoreFrames = false;

        // Smooth horizontal pan & zoom damping (instant settle on software GL)
        if (isSoftwareGl) {
          currentZoom = targetZoom;
          panMetrics = computeHorizontalPanMetrics(viewportW, viewportH, currentZoom);
          targetPanX = clampPanX(targetPanX, panMetrics.maxPanX);
          currentPanX = targetPanX;
        } else {
          const zoomLambda = 9.0;
          const panLambda = 11.0;
          if (Math.abs(currentZoom - targetZoom) > 0.002) {
            currentZoom = THREE.MathUtils.damp(currentZoom, targetZoom, zoomLambda, dt);
            needsMoreFrames = true;
          } else {
            currentZoom = targetZoom;
          }
          panMetrics = computeHorizontalPanMetrics(viewportW, viewportH, currentZoom);
          targetPanX = clampPanX(targetPanX, panMetrics.maxPanX);
          if (Math.abs(currentPanX - targetPanX) > 0.015) {
            currentPanX = THREE.MathUtils.damp(currentPanX, targetPanX, panLambda, dt);
            needsMoreFrames = true;
          } else {
            currentPanX = targetPanX;
          }
          currentPanX = clampPanX(currentPanX, panMetrics.maxPanX);
        }

        applyCameraTransform();
        syncPanUiState();

        const activeHover = hoveredIdRef.current;
        const activeSelect = selectedIdRef.current;

        // Animate subtle roof lift, live color shifts, and hover/selection highlights
        const colorStep = 1 - Math.exp(-7.0 * dt);
        rigs.forEach((rig) => {
          const isHovered = rig.id === activeHover;
          const isSelected = rig.id === activeSelect;
          rig.targetRoofLift = isSelected ? 0.36 : isHovered ? 0.2 : 0;

          // Smoothly transition roof color when live inventory utilization crosses thresholds
          const colorDist =
            Math.abs(rig.roofMat.color.r - rig.statusColor.r) +
            Math.abs(rig.roofMat.color.g - rig.statusColor.g) +
            Math.abs(rig.roofMat.color.b - rig.statusColor.b);
          if (colorDist > 0.008) {
            rig.roofMat.color.lerp(rig.statusColor, colorStep);
            rig.roofMat.emissive.lerp(rig.statusColor, colorStep);
            needsMoreFrames = true;
          } else {
            rig.roofMat.color.copy(rig.statusColor);
            rig.roofMat.emissive.copy(rig.statusColor);
          }

          rig.currentRoofLift = THREE.MathUtils.damp(
            rig.currentRoofLift,
            rig.targetRoofLift,
            9.0,
            dt
          );
          if (Math.abs(rig.currentRoofLift - rig.targetRoofLift) > 0.004) {
            needsMoreFrames = true;
          } else {
            rig.currentRoofLift = rig.targetRoofLift;
          }
          rig.roofGroup.position.y = rig.baseRoofY + rig.currentRoofLift;

          // Highlights
          if (isSelected) {
            _scratchColor.copy(_selectedBorderColor);
            rig.edgeMat.color.copy(_scratchColor);
            rig.edgeMat.opacity = 1;
            rig.roofMat.emissiveIntensity = 0.48;
          } else if (isHovered) {
            _scratchColor.copy(_hoverBorderColor);
            rig.edgeMat.color.copy(_scratchColor);
            rig.edgeMat.opacity = 0.96;
            rig.roofMat.emissiveIntensity = 0.38;
          } else {
            rig.edgeMat.color.set("#ffffff");
            rig.edgeMat.opacity = 0.78;
            rig.roofMat.emissiveIntensity = 0.24;
          }
        });

        renderer.render(scene, camera);
        projectLabels();

        if (isSoftwareGl && gl2 && typeof gl2.fenceSync === "function") {
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl2.flush();
          if (sync) {
            waitingForGpu = true;
            const pollFence = () => {
              if (!isMounted) {
                gl2.deleteSync(sync);
                return;
              }
              const status = gl2.clientWaitSync(sync, 0, 0);
              if (status === gl2.ALREADY_SIGNALED || status === gl2.CONDITION_SATISFIED) {
                gl2.deleteSync(sync);
                waitingForGpu = false;
                if (needsMoreFrames) requestRender();
              } else {
                setTimeout(pollFence, 16);
              }
            };
            setTimeout(pollFence, 12);
            return;
          }
        }

        if (needsMoreFrames) {
          requestRender();
        }
      };

      const requestRender = () => {
        if (!isMounted || rafId !== 0) return;
        rafId = requestAnimationFrame(renderTick);
      };
      requestRenderRef.current = requestRender;

      // Expose horizontal pan & zoom actions to React UI controls
      panControlsRef.current = {
        panToWorldX: (worldX: number) => {
          const metrics = computeHorizontalPanMetrics(viewportW, viewportH, targetZoom);
          targetPanX = clampPanX(worldX, metrics.maxPanX);
          requestRender();
        },
        nudge: (direction: -1 | 1) => {
          const metrics = computeHorizontalPanMetrics(viewportW, viewportH, targetZoom);
          if (!metrics.canPan) return;
          const step = Math.max(4.5, metrics.visibleHalfWidth * 0.65);
          targetPanX = clampPanX(targetPanX + direction * step, metrics.maxPanX);
          requestRender();
        },
        adjustZoom: (delta: number) => {
          targetZoom = clampZoom(targetZoom + delta);
          const metrics = computeHorizontalPanMetrics(viewportW, viewportH, targetZoom);
          targetPanX = clampPanX(targetPanX, metrics.maxPanX);
          syncPanUiState(true);
          requestRender();
        },
        reset: () => {
          targetZoom = FIXED_CAMPUS_CAMERA.minZoom;
          targetPanX = 0;
          syncPanUiState(true);
          requestRender();
        },
      };

      // Pointer raycasting + horizontal-only left/right drag panning (zero 360° rotation)
      const getHitBuildingId = (clientX: number, clientY: number): CampusBuildingId | null => {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(pickingMeshes, false);
        if (hits.length === 0) return null;
        return (hits[0].object.userData?.buildingId as CampusBuildingId) || null;
      };

      let activePointerId: number | null = null;
      let pointerDownX = 0;
      let pointerDownY = 0;
      let dragStartPanX = 0;
      let isHorizontalPanning = false;
      let didPanDrag = false;

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        activePointerId = e.pointerId;
        pointerDownX = e.clientX;
        pointerDownY = e.clientY;
        dragStartPanX = targetPanX;
        isHorizontalPanning = false;
        didPanDrag = false;
      };

      const onPointerMove = (e: PointerEvent) => {
        // Horizontal drag panning when map extends beyond viewport width
        if (activePointerId === e.pointerId) {
          const dx = e.clientX - pointerDownX;
          const dy = e.clientY - pointerDownY;

          if (!isHorizontalPanning && panMetrics.canPan) {
            if (e.pointerType === "touch") {
              if (Math.hypot(dx, dy) > 6) {
                if (Math.abs(dx) >= Math.abs(dy)) {
                  isHorizontalPanning = true;
                  didPanDrag = true;
                } else {
                  // Vertical swipe: release so page scrolls naturally
                  activePointerId = null;
                  return;
                }
              }
            } else if (Math.abs(dx) > 3) {
              isHorizontalPanning = true;
              didPanDrag = true;
              try {
                renderer.domElement.setPointerCapture(e.pointerId);
              } catch {
                // Ignore if pointer capture unavailable
              }
            }
          }

          if (isHorizontalPanning && panMetrics.canPan) {
            const nextX = clampPanX(
              dragStartPanX - dx * panMetrics.worldPerPixel,
              panMetrics.maxPanX
            );
            targetPanX = nextX;
            currentPanX = nextX;
            renderer.domElement.style.cursor = "grabbing";
            if (hoveredIdRef.current !== null) {
              setHoveredId(null);
              setTooltip(null);
            }
            requestRender();
            return;
          }
        }

        // Hover raycasting (throttled)
        const now = performance.now();
        if (now - lastRayTime < 28) return;
        lastRayTime = now;

        const hitId = getHitBuildingId(e.clientX, e.clientY);
        renderer.domElement.style.cursor = hitId
          ? "pointer"
          : panMetrics.canPan
          ? "grab"
          : "default";
        if (hitId) {
          const rect = wrapperRef.current?.getBoundingClientRect();
          if (rect) {
            const relX = e.clientX - rect.left;
            const relY = e.clientY - rect.top;
            setHoveredId(hitId);
            setTooltip({ buildingId: hitId, x: relX, y: relY });
          }
        } else {
          if (hoveredIdRef.current !== null) {
            setHoveredId(null);
            setTooltip(null);
          }
        }
      };

      const onPointerLeave = () => {
        if (!isHorizontalPanning) {
          renderer.domElement.style.cursor = panMetrics.canPan ? "grab" : "default";
        }
        setHoveredId(null);
        setTooltip(null);
      };

      const finishPointer = (e: PointerEvent, allowClick: boolean) => {
        if (activePointerId !== e.pointerId) return;
        const wasDragging = didPanDrag;
        const moved = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
        activePointerId = null;
        isHorizontalPanning = false;
        didPanDrag = false;
        try {
          if (renderer.domElement.hasPointerCapture(e.pointerId)) {
            renderer.domElement.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors
        }
        renderer.domElement.style.cursor = panMetrics.canPan ? "grab" : "default";
        syncPanUiState();

        if (allowClick && !wasDragging && moved <= 6) {
          const hitId = getHitBuildingId(e.clientX, e.clientY);
          if (hitId) {
            focusBuilding(hitId);
          }
        }
      };

      const onPointerUp = (e: PointerEvent) => finishPointer(e, true);
      const onPointerCancel = (e: PointerEvent) => finishPointer(e, false);

      // Horizontal trackpad / Shift+Wheel panning (leaves normal vertical page scrolling untouched)
      const onWheel = (e: WheelEvent) => {
        if (!panMetrics.canPan) return;
        const isHorizontalIntent =
          Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.shiftKey && Math.abs(e.deltaY) > 0);
        if (!isHorizontalIntent) return;
        e.preventDefault();
        const deltaPx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        targetPanX = clampPanX(
          targetPanX + deltaPx * panMetrics.worldPerPixel * 0.9,
          panMetrics.maxPanX
        );
        requestRender();
      };

      renderer.domElement.addEventListener("pointerdown", onPointerDown);
      renderer.domElement.addEventListener("pointermove", onPointerMove);
      renderer.domElement.addEventListener("pointerleave", onPointerLeave);
      renderer.domElement.addEventListener("pointerup", onPointerUp);
      renderer.domElement.addEventListener("pointercancel", onPointerCancel);
      renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

      // Context loss & restore handling
      const onContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener("webglcontextlost", onContextLost);
      renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

      // Watch theme changes (light / dark)
      const themeObserver = new MutationObserver(() => {
        applyThemePalette();
        requestRender();
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
      const shellEl = document.querySelector(".shell");
      if (shellEl) {
        themeObserver.observe(shellEl, {
          attributes: true,
          attributeFilter: ["class"],
        });
      }

      // Responsive container resize
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(Math.floor(entry.contentRect.width), 300);
          const h = Math.max(Math.floor(entry.contentRect.height), 220);
          viewportW = w;
          viewportH = h;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
          panMetrics = computeHorizontalPanMetrics(viewportW, viewportH, currentZoom);
          targetPanX = clampPanX(targetPanX, panMetrics.maxPanX);
          currentPanX = clampPanX(currentPanX, panMetrics.maxPanX);
          syncPanUiState(true);
          requestRender();
        }
      });
      resizeObserver.observe(container);

      // Initial render
      requestRender();

      return () => {
        isMounted = false;
        if (rafId !== 0) cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        themeObserver.disconnect();
        renderer.domElement.removeEventListener("pointerdown", onPointerDown);
        renderer.domElement.removeEventListener("pointermove", onPointerMove);
        renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
        renderer.domElement.removeEventListener("pointerup", onPointerUp);
        renderer.domElement.removeEventListener("pointercancel", onPointerCancel);
        renderer.domElement.removeEventListener("wheel", onWheel);
        renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
        renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
        if (mapTex) mapTex.dispose();
        for (const item of disposables) {
          item.dispose();
        }
        renderer.dispose();
        rigsRef.current.clear();
        requestRenderRef.current = null;
        panControlsRef.current = null;
      };
    } catch {
      setWebglFailed(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglFailed, focusBuilding]);

  // Compute clamped tooltip positioning inside wrapper bounds
  const tooltipStyle = useMemo(() => {
    if (!tooltip || !wrapperRef.current) return { left: 16, top: 16 };
    const rect = wrapperRef.current.getBoundingClientRect();
    const cardW = 248;
    const cardH = 148;
    let left = tooltip.x + 16;
    if (left + cardW > rect.width - 12) {
      left = Math.max(12, tooltip.x - cardW - 16);
    }
    let top = tooltip.y - cardH * 0.5;
    top = Math.max(12, Math.min(rect.height - cardH - 12, top));
    return { left, top };
  }, [tooltip]);

  const showFallback2D = webglFailed || contextLost;

  return (
    <section className="mb-4 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
      {/* Slim Header Bar (outside WebGL viewport) */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-900/95 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#087eaf]/10 dark:bg-[#087eaf]/20 text-[#087eaf] dark:text-[#38bdf8] flex items-center justify-center shrink-0">
            <Building2 size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="!text-[14px] !font-bold text-slate-900 dark:text-slate-100 !leading-tight">
                ผังอาคารคลังสินค้า 3D
              </h2>
              <span className="!text-[11px] text-slate-500 dark:text-slate-400">
                6 อาคารหลัก · ตรึงมุมมองคงที่ · คลิกดูรายละเอียด
              </span>
              {!showFallback2D && panUiState.canPan && (
                <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70 text-[#0369a1] dark:text-sky-300 !text-[10.5px] font-medium leading-none">
                  <MoveHorizontal size={11} />
                  เลื่อนดูซ้าย-ขวาได้
                </span>
              )}
            </div>
            <div className="!text-[11px] text-slate-500 dark:text-slate-400 truncate">
              สีหลังคาอาคารอ้างอิงจากเปอร์เซ็นต์ความจุและน้ำหนักคงคลังจริง (ตัน)
            </div>
          </div>
        </div>

        {/* Plant-wide Live Summary Readouts */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-right">
            <div className="!text-[10px] text-slate-500 dark:text-slate-400 leading-none mb-0.5">
              คงคลังรวมใน 6 อาคาร
            </div>
            <div className="!text-[14px] font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
              {allLoaded ? `${formatTons(aggregation.totalUsedTons, 1)} ตัน` : "กำลังโหลด..."}
            </div>
          </div>
          <div className="h-6 w-px bg-slate-200 dark:bg-slate-700" />
          <div className="text-right">
            <div className="!text-[10px] text-slate-500 dark:text-slate-400 leading-none mb-0.5">
              ความจุรวม
            </div>
            <div className="!text-[13px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums leading-none">
              {formatTons(aggregation.totalCapacityTons, 0)} ตัน
            </div>
          </div>
          <div className="h-6 w-px bg-slate-200 dark:bg-slate-700" />
          <div className="text-right min-w-[74px]">
            <div className="!text-[10px] text-slate-500 dark:text-slate-400 leading-none mb-0.5">
              อัตราใช้พื้นที่
            </div>
            <div className={`!text-[14px] font-bold tabular-nums leading-none ${overallStatus.badgeTextClass}`}>
              {aggregation.overallOccupancyPct}%{" "}
              <span className="!text-[10.5px] font-semibold">({overallStatus.labelTh})</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Hero Interactive 3D Viewport (Fixed Angle + Horizontal Pan Only) */}
      <div
        ref={wrapperRef}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            nudgePan(-1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            nudgePan(1);
          }
        }}
        className="relative w-full h-[360px] sm:h-[420px] lg:h-[480px] select-none bg-[#e5ecf3] dark:bg-[#0f172a] focus:outline-none"
      >
        {!showFallback2D ? (
          <>
            {/* Isolated WebGL Canvas Mount — zero backdrop-filter inside */}
            <div ref={mountRef} className="absolute inset-0 w-full h-full" />

            {/* Projected DOM Building Labels (positioned via direct transform in RAF) */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {aggregation.buildings.map((b) => {
                const isSelected = selectedId === b.placement.id;
                const isHovered = hoveredId === b.placement.id;
                return (
                  <button
                    key={b.placement.id}
                    ref={(el) => {
                      labelRefs.current[b.placement.id] = el;
                    }}
                    type="button"
                    onClick={() => focusBuilding(b.placement.id)}
                    onMouseEnter={() => setHoveredId(b.placement.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === b.placement.id ? null : prev))}
                    style={{
                      opacity: 0,
                      borderColor: isSelected
                        ? "#f59e0b"
                        : isHovered
                        ? "#0ea5e9"
                        : b.statusColorHex,
                    }}
                    className={`absolute left-0 top-0 pointer-events-auto cursor-pointer rounded-md border px-2 py-1 text-left shadow-md transition-colors duration-150 ${
                      isSelected
                        ? "bg-slate-900 text-white"
                        : "bg-white/95 text-slate-900 hover:bg-slate-900 hover:text-white dark:bg-slate-900/95 dark:text-slate-100"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className="inline-block w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: b.statusColorHex }}
                      />
                      <span className="!text-[11px] font-bold !leading-none">
                        {b.placement.nameTh}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 whitespace-nowrap tabular-nums">
                      <span className="!text-[10.5px] font-semibold opacity-90 !leading-none">
                        {formatTons(b.usedTons, 0)} ตัน
                      </span>
                      <span
                        className="!text-[10.5px] font-bold !leading-none"
                        style={{ color: isSelected ? "#fbbf24" : b.statusColorHex }}
                      >
                        {b.occupancyPct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Left / Right Pan Controls — appear automatically when campus overflows viewport width */}
            {panUiState.canPanLeft && (
              <button
                type="button"
                data-testid="campus-map-pan-left-edge"
                onClick={() => nudgePan(-1)}
                title="เลื่อนแผนที่ไปทางซ้าย"
                aria-label="เลื่อนแผนที่ไปทางซ้าย"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full border border-slate-300 dark:border-slate-600 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-100 hover:bg-[#087eaf] hover:border-[#087eaf] hover:text-white shadow-md flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft size={18} />
              </button>
            )}
            {panUiState.canPanRight && (
              <button
                type="button"
                data-testid="campus-map-pan-right-edge"
                onClick={() => nudgePan(1)}
                title="เลื่อนแผนที่ไปทางขวา"
                aria-label="เลื่อนแผนที่ไปทางขวา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full border border-slate-300 dark:border-slate-600 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-100 hover:bg-[#087eaf] hover:border-[#087eaf] hover:text-white shadow-md flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight size={18} />
              </button>
            )}

            {!mapTextureReady && (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-white/92 dark:bg-slate-900/92 border border-slate-200 dark:border-slate-700 !text-[11px] text-slate-600 dark:text-slate-300 shadow-sm pointer-events-none">
                กำลังโหลดภาพแผนที่จริง...
              </div>
            )}
          </>
        ) : (
          /* Graceful 2D Interactive Fallback with horizontal scroll if WebGL unavailable or lost */
          <div className="relative w-full h-full overflow-x-auto overflow-y-hidden bg-slate-900">
            <div className="relative h-full min-w-[760px] w-full">
              <img
                src={CAMPUS_MAP_IMAGE_URL}
                alt="ผังอาคารคลังสินค้า"
                className="w-full h-full object-cover opacity-90"
              />
              {aggregation.buildings.map((b) => (
                <button
                  key={b.placement.id}
                  type="button"
                  onClick={() => setSelectedId(b.placement.id)}
                  onMouseEnter={(e) => {
                    const rect = wrapperRef.current?.getBoundingClientRect();
                    if (rect) {
                      setHoveredId(b.placement.id);
                      setTooltip({
                        buildingId: b.placement.id,
                        x: e.clientX - rect.left,
                        y: e.clientY - rect.top,
                      });
                    }
                  }}
                  onMouseLeave={() => {
                    setHoveredId(null);
                    setTooltip(null);
                  }}
                  style={{
                    left: `${b.placement.u * 100}%`,
                    top: `${b.placement.v * 100}%`,
                    borderColor: b.statusColorHex,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-md border-2 bg-white/95 dark:bg-slate-900/95 px-2.5 py-1.5 shadow-lg cursor-pointer hover:scale-105 transition-transform"
                >
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: b.statusColorHex }}
                    />
                    <span className="!text-[11px] font-bold text-slate-900 dark:text-slate-100 !leading-none">
                      {b.placement.nameTh}
                    </span>
                  </div>
                  <div className="mt-1 !text-[10.5px] font-semibold tabular-nums text-slate-600 dark:text-slate-300 !leading-none">
                    {formatTons(b.usedTons, 0)} / {formatTons(b.maxCapacityTons, 0)} ตัน ({b.occupancyPct}%)
                  </div>
                </button>
              ))}
            </div>
            <div className="sticky left-3 bottom-3 inline-block px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-900 !text-[11px] font-medium">
              โหมดแผนที่ 2D (เลื่อนซ้าย-ขวาได้)
            </div>
          </div>
        )}

        {/* Unassigned Stock Notice (top-right, non-intrusive) */}
        {hasUnassigned && (
          <div className="absolute top-3 right-3 hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/92 dark:bg-slate-900/92 border border-amber-300/80 dark:border-amber-700/70 text-amber-800 dark:text-amber-300 !text-[10.5px] shadow-sm pointer-events-none">
            <Info size={12} className="shrink-0" />
            <span>
              ไม่ระบุอาคาร:
              {aggregation.unassignedCoilCount > 0
                ? ` ม้วน ${aggregation.unassignedCoilCount} รายการ (${formatTons(aggregation.unassignedCoilTons, 1)} ตัน)`
                : ""}
              {aggregation.unassignedRmCount > 0
                ? ` RM ${aggregation.unassignedRmCount} รายการ (${formatTons(aggregation.unassignedRmTons, 1)} ตัน)`
                : ""}
            </span>
          </div>
        )}

        {/* Hover Summary Tooltip (no backdrop-blur over WebGL) */}
        {hoveredSnapshot && tooltip && !selectedId && (
          <div
            style={tooltipStyle}
            className="absolute z-20 w-[248px] pointer-events-none rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-3 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="!text-[12.5px] font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  {hoveredSnapshot.placement.nameTh}
                </div>
                <div className="!text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {hoveredSnapshot.placement.categoryLabel}
                </div>
              </div>
              <span
                className="shrink-0 rounded px-1.5 py-0.5 !text-[10px] font-bold text-white leading-none"
                style={{ backgroundColor: hoveredSnapshot.statusColorHex }}
              >
                {hoveredSnapshot.occupancyPct}%
              </span>
            </div>

            <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${hoveredSnapshot.occupancyPct}%`,
                  backgroundColor: hoveredSnapshot.statusColorHex,
                }}
              />
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5 !text-[11px] tabular-nums">
              <div>
                <div className="!text-[10px] text-slate-500 dark:text-slate-400">คงคลัง</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {formatTons(hoveredSnapshot.usedTons, 1)} ตัน
                </div>
              </div>
              <div>
                <div className="!text-[10px] text-slate-500 dark:text-slate-400">ความจุรวม</div>
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  {formatTons(hoveredSnapshot.maxCapacityTons, 0)} ตัน
                </div>
              </div>
            </div>

            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between !text-[10.5px]">
              <span className="text-slate-600 dark:text-slate-300 truncate">
                {hoveredSnapshot.unitSummary}
              </span>
              <span className="text-[#087eaf] dark:text-[#38bdf8] font-semibold shrink-0 ml-1">
                คลิกดูรายละเอียด
              </span>
            </div>
          </div>
        )}

        {/* Collapsible Bottom Control Dock (solid/rgba surface, no backdrop-blur) */}
        <div className="absolute bottom-3 left-3 right-3 z-10 flex items-end justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto rounded-lg border border-slate-300/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-md overflow-hidden max-w-full">
            {!dockCollapsed ? (
              <div className="px-2.5 py-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                {/* Fixed-Angle Horizontal Pan & Zoom Controls (No 360° Rotation) */}
                {!showFallback2D && (
                  <div className="flex items-center gap-1">
                    {panUiState.canPan && (
                      <>
                        <button
                          type="button"
                          data-testid="campus-map-pan-left-btn"
                          disabled={!panUiState.canPanLeft}
                          onClick={() => nudgePan(-1)}
                          title="เลื่อนซ้าย"
                          className={`px-1.5 py-1 rounded border !text-[11px] !leading-none font-medium flex items-center gap-0.5 transition-colors ${
                            panUiState.canPanLeft
                              ? "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                              : "bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                          }`}
                        >
                          <ChevronLeft size={12} />
                          ซ้าย
                        </button>
                        <button
                          type="button"
                          data-testid="campus-map-pan-right-btn"
                          disabled={!panUiState.canPanRight}
                          onClick={() => nudgePan(1)}
                          title="เลื่อนขวา"
                          className={`px-1.5 py-1 rounded border !text-[11px] !leading-none font-medium flex items-center gap-0.5 transition-colors ${
                            panUiState.canPanRight
                              ? "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                              : "bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                          }`}
                        >
                          ขวา
                          <ChevronRight size={12} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={panUiState.zoom <= FIXED_CAMPUS_CAMERA.minZoom}
                      onClick={() => adjustZoom(-FIXED_CAMPUS_CAMERA.zoomStep)}
                      title="ซูมออก"
                      className={`px-1.5 py-1 rounded border flex items-center transition-colors ${
                        panUiState.zoom > FIXED_CAMPUS_CAMERA.minZoom
                          ? "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          : "bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <ZoomOut size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={panUiState.zoom >= FIXED_CAMPUS_CAMERA.maxZoom}
                      onClick={() => adjustZoom(FIXED_CAMPUS_CAMERA.zoomStep)}
                      title="ซูมเข้า (เพื่อดูใกล้และเลื่อนซ้าย-ขวา)"
                      className={`px-1.5 py-1 rounded border flex items-center transition-colors ${
                        panUiState.zoom < FIXED_CAMPUS_CAMERA.maxZoom
                          ? "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                          : "bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/60 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <ZoomIn size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={resetView}
                      title="รีเซ็ตกลับตำแหน่งกึ่งกลาง"
                      className="px-1.5 py-1 rounded border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer flex items-center"
                    >
                      <RotateCcw size={12} />
                    </button>
                  </div>
                )}

                {!showFallback2D && <div className="hidden md:block h-4 w-px bg-slate-200 dark:bg-slate-700" />}

                {/* Building Quick-Select Buttons */}
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="!text-[10.5px] text-slate-500 dark:text-slate-400 mr-0.5">อาคาร:</span>
                  {aggregation.buildings.map((b) => (
                    <button
                      key={b.placement.id}
                      type="button"
                      onClick={() => focusBuilding(b.placement.id)}
                      className={`px-2 py-1 rounded border !text-[11px] !leading-none font-semibold cursor-pointer flex items-center gap-1 transition-colors ${
                        selectedId === b.placement.id
                          ? "bg-slate-900 border-slate-900 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950"
                          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-xs shrink-0"
                        style={{ backgroundColor: b.statusColorHex }}
                      />
                      {b.placement.shortCode}
                    </button>
                  ))}
                </div>

                <div className="hidden lg:block h-4 w-px bg-slate-200 dark:bg-slate-700" />

                {/* Compact Threshold Legend */}
                <div className="hidden sm:flex items-center gap-2.5">
                  {LEGEND_ITEMS.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center gap-1 !text-[10.5px] text-slate-600 dark:text-slate-300 whitespace-nowrap"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: item.hex }}
                      />
                      {item.label}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setDockCollapsed(true)}
                  className="ml-auto px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 !text-[10.5px] !leading-none cursor-pointer flex items-center gap-0.5"
                  title="ซ่อนแถบควบคุม"
                >
                  <ChevronDown size={12} />
                  ซ่อน
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setDockCollapsed(false)}
                className="px-2.5 py-1.5 flex items-center gap-1 !text-[11px] !leading-none font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronUp size={13} />
                เครื่องมือมุมมองและอาคาร
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Building Detail Modal (click building to open) */}
      {selectedSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-lg text-white font-bold flex items-center justify-center shrink-0 !text-[14px] shadow-sm"
                  style={{ backgroundColor: selectedSnapshot.statusColorHex }}
                >
                  {selectedSnapshot.placement.shortCode}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="!text-[15px] font-bold text-slate-900 dark:text-slate-100 !leading-tight">
                      {selectedSnapshot.placement.nameTh}
                    </h3>
                    <span
                      className="rounded px-2 py-0.5 !text-[11px] font-bold text-white leading-none"
                      style={{ backgroundColor: selectedSnapshot.statusColorHex }}
                    >
                      {selectedSnapshot.occupancyPct}% · {selectedSnapshot.statusLabel}
                    </span>
                  </div>
                  <p className="!text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedSnapshot.placement.subtitleTh}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-700 cursor-pointer shrink-0"
                aria-label="ปิดหน้าต่าง"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* 3 KPI Tiles */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3">
                  <div className="!text-[11px] text-slate-500 dark:text-slate-400">
                    ปริมาณคงคลัง
                  </div>
                  <div className="mt-1 !text-[18px] font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
                    {formatTons(selectedSnapshot.usedTons, 1)}
                    <span className="!text-[11px] font-medium text-slate-500 ml-1">ตัน</span>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3">
                  <div className="!text-[11px] text-slate-500 dark:text-slate-400">
                    ความจุรวมสูงสุด
                  </div>
                  <div className="mt-1 !text-[18px] font-bold text-slate-800 dark:text-slate-200 tabular-nums leading-none">
                    {formatTons(selectedSnapshot.maxCapacityTons, 0)}
                    <span className="!text-[11px] font-medium text-slate-500 ml-1">ตัน</span>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3">
                  <div className="!text-[11px] text-slate-500 dark:text-slate-400">
                    พื้นที่รองรับคงเหลือ
                  </div>
                  <div className="mt-1 !text-[18px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums leading-none">
                    {formatTons(selectedSnapshot.remainingTons, 1)}
                    <span className="!text-[11px] font-medium text-slate-500 ml-1">ตัน</span>
                  </div>
                </div>
              </div>

              {/* Overall Capacity Progress Bar */}
              <div>
                <div className="flex items-center justify-between !text-[11.5px] mb-1.5">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Box size={13} className="text-slate-400" />
                    ภาพรวมการใช้พื้นที่จัดเก็บ ({selectedSnapshot.unitSummary})
                  </span>
                  <span
                    className="font-bold tabular-nums"
                    style={{ color: selectedSnapshot.statusColorHex }}
                  >
                    {selectedSnapshot.occupancyPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${selectedSnapshot.occupancyPct}%`,
                      backgroundColor: selectedSnapshot.statusColorHex,
                    }}
                  />
                </div>
              </div>

              {/* Sub-zone Breakdown Table */}
              <div>
                <div className="!text-[12px] font-bold text-slate-800 dark:text-slate-100 mb-2">
                  รายละเอียดแยกตามโซน / ประตูจัดเก็บ
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 !text-[11px] text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-3 font-semibold">โซน / พื้นที่</th>
                        <th className="py-2 px-2 font-semibold">โมดูล</th>
                        <th className="py-2 px-2 font-semibold text-right">คงคลัง (ตัน)</th>
                        <th className="py-2 px-2 font-semibold text-right">ความจุ (ตัน)</th>
                        <th className="py-2 px-2 font-semibold text-right">จำนวน</th>
                        <th className="py-2 px-3 font-semibold text-right">สัดส่วน</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 !text-[12px]">
                      {selectedSnapshot.subZones.map((zone) => {
                        const modMeta = MODULE_META[zone.module];
                        const zoneStatus = getLoadStatusMeta(zone.occupancyPct);
                        return (
                          <tr
                            key={zone.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {zone.label}
                              </div>
                              {zone.detailNote && (
                                <div className="!text-[10.5px] text-slate-500 dark:text-slate-400">
                                  {zone.detailNote}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded border !text-[10.5px] font-medium leading-none ${modMeta.badgeClass}`}
                              >
                                {zone.moduleLabel}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                              {formatTons(zone.usedTons, 1)}
                            </td>
                            <td className="py-2.5 px-2 text-right text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                              {formatTons(zone.maxCapacityTons, 0)}
                            </td>
                            <td className="py-2.5 px-2 text-right text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                              {zone.units.toLocaleString("en-US")} {zone.unitLabel}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <span
                                className="font-bold tabular-nums"
                                style={{ color: zoneStatus.colorHex }}
                              >
                                {zone.occupancyPct}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Modal Footer: RBAC-Gated Module Navigation Buttons */}
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {selectedSnapshot.placement.modules.map((modKey) => {
                  const meta = MODULE_META[modKey];
                  const Icon = meta.Icon;
                  const allowed = canNavigate ? canNavigate(modKey) : true;
                  return (
                    <button
                      key={modKey}
                      type="button"
                      disabled={!allowed}
                      onClick={() => {
                        if (!allowed) return;
                        setSelectedId(null);
                        onNavigate(modKey);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 !text-[12px] !leading-none font-semibold transition-colors ${
                        allowed
                          ? `${meta.colorClass} cursor-pointer shadow-sm`
                          : "bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed"
                      }`}
                    >
                      <Icon size={13} />
                      {meta.buttonLabel}
                      {allowed ? <ArrowRight size={13} /> : <Lock size={12} />}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 !text-[12px] !leading-none font-medium cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
