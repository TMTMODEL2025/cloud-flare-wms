import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  Move,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Ruler,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { RmStockRecord, RmFac03SlotCoord } from "../services/rmDataService";
import { showToast } from "../utils/swalUtils";

// ============================================================================
// Constants & Types — Building 03 (อาคาร 03) • 3 Gates (FAC03/1, /2, /3)
// ============================================================================
export const RM_STACK_HEIGHT_LIMIT_MM = 1200; // 1.20 m = 1,200 mm
const RM_STACK_WARN_MM = 960; // 80% of 1,200 mm
const DUNNAGE_HEIGHT_M = 0.12; // Wooden/steel dunnage sleeper height (120 mm)

export interface Rm3DBatchStockRow {
  key: string;
  recordId?: string;
  sapCategory: string;
  compareStatus: "matched" | "unscanned" | "no_sap";
  scannedLocation: string;
  storageLocation: string;
  materialNo: string;
  description: string;
  batch: string;
  certThickness: string;
  width: string;
  length: string;
  grade: string;
  qtyNum: number;
  weightKg: number;
  stackHeight: number; // already in mm
  conditionText?: string;
  isBlocked?: boolean;
  remark?: string;
}

export interface Rm3DBundleStockRow {
  key: string;
  recordId?: string;
  compareStatus: "matched" | "unscanned" | "no_sap";
  scannedLocation: string;
  machine: string;
  batch: string;
  batchHu: string;
  inboundQty: number;
  weightKg: number;
  description: string;
  thickness: string;
  width: string;
  length: string;
  conditionText?: string;
  isBlocked?: boolean;
  remark?: string;
}

interface Rm3DUnmappedItem {
  id: string;
  kind: "batch" | "bundle";
  code: string;
  location: string;
  qty: number;
  weightKg: number;
}

export interface Rm3DStackItem {
  id: string;
  kind: "batch" | "bundle";
  code: string;
  batch: string;
  batchHu?: string;
  grade: string;
  dimensions: string;
  thicknessMm: number;
  qty: number;
  weightKg: number;
  heightMm: number;
  description: string;
  isBlocked: boolean;
  blockedQty?: number;
  blockRemark?: string;
}

export interface Rm3DStackSlot {
  code: string; // e.g. "FAC03/3-01" or "FAC03/1-A1"
  gate: 1 | 2 | 3;
  gateCode: "FAC03/1" | "FAC03/2" | "FAC03/3";
  stackNo: number;
  stackLabel: string;
  rowIndex: number; // 0 = front row, 1 = back row, 2 = overflow row
  colIndex: number; // 0..5
  x: number;
  z: number;
  totalHeightMm: number;
  totalQty: number;
  totalWeightKg: number;
  isOverLimit: boolean; // totalHeightMm > 1200
  isNearLimit: boolean; // 960 <= totalHeightMm <= 1200
  hasBlocked: boolean; // contains at least one blocked item
  blockedCount: number; // count of blocked items in this slot
  isCustomSlot?: boolean; // custom empty slot added beyond default 01..12
  hasCustomCoord?: boolean; // manually dragged to a custom floor coordinate
  items: Rm3DStackItem[];
}

interface RmWarehouse3DViewProps {
  batchStockRows: Rm3DBatchStockRow[];
  bundleStockRows: Rm3DBundleStockRow[];
  rmStock: RmStockRecord[];
  customSlotCodes?: string[];
  hiddenSlotCodes?: string[];
  slotPositions?: Record<string, number>;
  slotCoords?: Record<string, RmFac03SlotCoord>;
  isThai: boolean;
  onRelocateToSlot?: (recordId: string, targetLocation: string) => Promise<void>;
  onAddEmptySlots?: (slotCodes: string[]) => Promise<void>;
  onRemoveEmptySlots?: (slotCodes: string[]) => Promise<void>;
  onUpdateSlotCoord?: (slotCode: string, coord: RmFac03SlotCoord | null) => Promise<void>;
  onResetAllSlotCoords?: () => Promise<void>;
}

interface CameraPresetTarget {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const GATE_META: Array<{
  gate: 1 | 2 | 3;
  code: "FAC03/1" | "FAC03/2" | "FAC03/3";
  centerX: number;
  zoneWidth: number;
  colsPerRow: number;
  defaultSlots: number;
  baseRowsCapacity: number;
  accentHex: string;
  labelTh: string;
  labelEn: string;
}> = [
  {
    gate: 1,
    code: "FAC03/1",
    centerX: -33.3,
    zoneWidth: 18.2,
    colsPerRow: 6,
    defaultSlots: 12,
    baseRowsCapacity: 18,
    accentHex: "#0284c7",
    labelTh: "อาคาร 03 ประตู 1",
    labelEn: "Building 03 Gate 1",
  },
  {
    gate: 2,
    code: "FAC03/2",
    centerX: -6.9,
    zoneWidth: 32.0,
    colsPerRow: 11,
    defaultSlots: 22,
    baseRowsCapacity: 33,
    accentHex: "#0d9488",
    labelTh: "อาคาร 03 ประตู 2",
    labelEn: "Building 03 Gate 2",
  },
  {
    gate: 3,
    code: "FAC03/3",
    centerX: 26.4,
    zoneWidth: 32.0,
    colsPerRow: 11,
    defaultSlots: 22,
    baseRowsCapacity: 33,
    accentHex: "#2563eb",
    labelTh: "อาคาร 03 ประตู 3",
    labelEn: "Building 03 Gate 3",
  },
];

const HALL_HALF_WIDTH = 44.0;
const GATE_DIVIDER_XS = [-23.55, 9.75];
const HALL_COLUMN_XS = [-43.5, -23.55, -13.5, 0.5, 9.75, 19.5, 33.5, 43.5];

export function getFac03GateLayoutSpec(gate: 1 | 2 | 3): {
  colsPerRow: number;
  defaultSlots: number;
  baseRowsCapacity: number;
} {
  const meta = GATE_META[gate - 1];
  return {
    colsPerRow: meta.colsPerRow,
    defaultSlots: meta.defaultSlots,
    baseRowsCapacity: meta.baseRowsCapacity,
  };
}

// Reusable module-scope math scratchpads (zero GC inside render / raycast)
const _tmpVec3 = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _dragHitVec = new THREE.Vector3();

// ============================================================================
// Location Parser for FAC03/1-01, FAC03/2-01, FAC03/3-01
// ============================================================================
export function parseFac03StackLocation(raw: string | undefined | null): {
  gate: 1 | 2 | 3;
  gateCode: "FAC03/1" | "FAC03/2" | "FAC03/3";
  stackNo: number;
  stackLabel: string;
  canonical: string;
} | null {
  const normalized = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s*([\/\-_.])\s*/g, "$1")
    .replace(/\s+/g, "-");
  if (!normalized) return null;

  // Match patterns with separator:
  //   FAC03/1-01, FAC03/01-01, FAC3-2-05, F03/3-12, 03/1-01, FAC03/1 5, FAC03/1-A1
  // Plus compact 2-digit fallback: FAC03/301, F03/101
  const match =
    normalized.match(/^(?:FAC|F)0?3[\/\-_]?0?([123])[\-_./]([A-Z0-9]{1,8})$/) ||
    normalized.match(/^0?3[\/\-_]0?([123])[\-_./]([A-Z0-9]{1,8})$/) ||
    normalized.match(/^(?:FAC|F)0?3[\/\-_]?([123])(\d{2})$/);
  if (!match) return null;

  const gateNum = Number(match[1]) as 1 | 2 | 3;
  const rawSuffix = match[2];
  const gateCode = `FAC03/${gateNum}` as "FAC03/1" | "FAC03/2" | "FAC03/3";

  if (/^\d+$/.test(rawSuffix)) {
    const stackNo = parseInt(rawSuffix, 10);
    if (!Number.isFinite(stackNo) || stackNo < 1) return null;
    const padded = stackNo < 10 ? String(stackNo).padStart(2, "0") : String(stackNo);
    return {
      gate: gateNum,
      gateCode,
      stackNo,
      stackLabel: padded,
      canonical: `${gateCode}-${padded}`,
    };
  }

  return {
    gate: gateNum,
    gateCode,
    stackNo: 0,
    stackLabel: rawSuffix,
    canonical: `${gateCode}-${rawSuffix}`,
  };
}

export function isDefaultFac03SlotCode(code: string): boolean {
  const parsed = parseFac03StackLocation(code);
  if (!parsed || parsed.stackNo < 1) return false;
  return parsed.stackNo <= getFac03GateLayoutSpec(parsed.gate).defaultSlots;
}

const FIXED_COL_PITCH = 2.75;
const FIXED_ROW_Z_POSITIONS = [3.4, -2.8, -8.4];
const OVERFLOW_ROW_Z_PITCH = 5.6;

function getFixedSlotWorldPosition(
  gate: 1 | 2 | 3,
  gridIndex: number
): {
  x: number;
  z: number;
  rowIndex: number;
  colIndex: number;
  colsPerRow: number;
} {
  const gateInfo = GATE_META[gate - 1];
  const colsPerRow = gateInfo.colsPerRow;
  const safeIdx = Math.max(0, Math.floor(gridIndex));
  const rowIndex = Math.floor(safeIdx / colsPerRow);
  const colIndex = safeIdx % colsPerRow;

  // Fixed column coordinates inside each gate zone (6 cols for FAC03/1, 11 cols for FAC03/2 & FAC03/3)
  const x =
    gateInfo.centerX + (colIndex - (colsPerRow - 1) / 2) * FIXED_COL_PITCH;

  const z =
    rowIndex < FIXED_ROW_Z_POSITIONS.length
      ? FIXED_ROW_Z_POSITIONS[rowIndex]
      : FIXED_ROW_Z_POSITIONS[FIXED_ROW_Z_POSITIONS.length - 1] -
        (rowIndex - (FIXED_ROW_Z_POSITIONS.length - 1)) * OVERFLOW_ROW_Z_PITCH;

  return { x, z, rowIndex, colIndex, colsPerRow };
}

// ============================================================================
// Procedural Canvas Textures (100% Zero-404, SRGBColorSpace + Max Anisotropy)
// ============================================================================
function createConcreteFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#cfd6df";
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle industrial troweled concrete grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = 1 + Math.random() * 2.5;
    const shade = 195 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 9}, 0.25)`;
    ctx.fillRect(x, y, r, r);
  }

  // Expansion joint grid lines
  ctx.strokeStyle = "rgba(100, 116, 139, 0.26)";
  ctx.lineWidth = 2;
  for (let p = 0; p <= 1024; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSteelSheetSideTexture(
  baseHex: string,
  lineHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Stacked horizontal steel plate lamination lines
  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? lineHex : "rgba(255,255,255,0.12)";
    ctx.fillRect(0, y, 256, 2);
  }

  // Subtle vertical brushed-mill sheen
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, "rgba(0,0,0,0.14)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.10)");
  grad.addColorStop(0.7, "rgba(0,0,0,0.06)");
  grad.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHazardStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#1e293b";
  for (let x = -64; x < 320; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 48, 64);
    ctx.lineTo(x + 32, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createGateSignTexture(
  gateCode: string,
  subtitle: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 768, 192);

  // Top color accent strip
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 768, 18);

  // Subtle frame border
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 24, 748, 158);

  // Gate Code
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 68px 'Noto Sans Thai', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(gateCode, 384, 86);

  // Subtitle (อาคาร 03 ประตู X)
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "600 32px 'Noto Sans Thai', sans-serif";
  ctx.fillText(subtitle, 384, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFloorSlotLabelTexture(
  slotCode: string,
  status: "empty" | "normal" | "warn" | "blocked" | "over",
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;

  const bg =
    status === "over"
      ? "#b91c1c"
      : status === "blocked"
      ? "#ea580c"
      : status === "warn"
      ? "#ca8a04"
      : status === "normal"
      ? "#075985"
      : "#334155";
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 384, 96);

  ctx.strokeStyle =
    status === "over"
      ? "#fecaca"
      : status === "blocked"
      ? "#fed7aa"
      : "rgba(255,255,255,0.35)";
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 376, 88);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 44px 'Noto Sans Thai', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(slotCode, 192, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHeightBadgeSpriteTexture(
  slotCode: string,
  heightMm: number,
  isOver: boolean,
  isWarn: boolean,
  isThai: boolean,
  totalQty = 0,
  itemCount = 0,
  hasBlocked = false
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 440;
  canvas.height = 148;
  const ctx = canvas.getContext("2d")!;

  const bg = isOver
    ? "rgba(185, 28, 28, 0.96)"
    : hasBlocked
    ? "rgba(234, 88, 12, 0.96)"
    : isWarn
    ? "rgba(161, 98, 7, 0.95)"
    : "rgba(15, 23, 42, 0.92)";
  const border = isOver
    ? "#fca5a5"
    : hasBlocked
    ? "#fed7aa"
    : isWarn
    ? "#fde047"
    : "#38bdf8";

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(6, 6, 428, 136, 16);
  ctx.fill();

  ctx.strokeStyle = border;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Top line: Slot code + alert tag
  ctx.fillStyle = isOver ? "#fee2e2" : hasBlocked ? "#ffedd5" : "#94a3b8";
  ctx.font = "700 28px 'Noto Sans Thai', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const topText = isOver
    ? `${slotCode} • ${isThai ? "เกิน 1,200 มม.!" : "> 1,200 mm!"}${hasBlocked ? " • BLOCK" : ""}`
    : hasBlocked
    ? `${slotCode} • BLOCK`
    : heightMm <= 0
    ? `${slotCode} • ${isThai ? "รอความหนา" : "Pending mm"}`
    : slotCode;
  ctx.fillText(topText, 220, 44);

  // Main millimeter readout (or sheet/item count when thickness is not yet available)
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 46px 'Noto Sans Thai', monospace";
  const mainText =
    heightMm > 0
      ? `${heightMm.toLocaleString(undefined, {
          minimumFractionDigits: 0,
          maximumFractionDigits: 1,
        })} ${isThai ? "มม." : "mm"}`
      : totalQty > 0
      ? `${totalQty.toLocaleString(undefined, {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        })} ${isThai ? "แผ่น" : "pcs"}`
      : `${itemCount.toLocaleString()} ${isThai ? "รายการ" : "items"}`;
  ctx.fillText(mainText, 220, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCorrugatedWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#dce3ec";
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.fillRect(x + 5, 0, 4, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// ============================================================================
// Disposal Helper
// ============================================================================
function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.Sprite).isSprite || (obj as THREE.Line).isLine) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      const disposeMat = (m: THREE.Material) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        if (std.normalMap) std.normalMap.dispose();
        if (std.roughnessMap) std.roughnessMap.dispose();
        m.dispose();
      };
      if (Array.isArray(mat)) {
        mat.forEach(disposeMat);
      } else if (mat) {
        disposeMat(mat);
      }
    }
  });
}

// ============================================================================
// Component: RmWarehouse3DView
// ============================================================================
export const RmWarehouse3DView: React.FC<RmWarehouse3DViewProps> = ({
  batchStockRows,
  bundleStockRows,
  rmStock,
  customSlotCodes = [],
  hiddenSlotCodes = [],
  slotPositions = {},
  slotCoords = {},
  isThai,
  onRelocateToSlot,
  onAddEmptySlots,
  onRemoveEmptySlots,
  onUpdateSlotCoord,
  onResetAllSlotCoords,
}) => {
  const canvasMountRef = useRef<HTMLDivElement>(null);

  const [selectedSlotCode, setSelectedSlotCode] = useState<string | null>(null);
  const [hoveredSlotCode, setHoveredSlotCode] = useState<string | null>(null);
  const [activeGateFocus, setActiveGateFocus] = useState<"ALL" | 1 | 2 | 3 | "TOP">("ALL");
  const [verticalScale, setVerticalScale] = useState<1 | 1.5 | 2>(2);
  const [showLimitPlane, setShowLimitPlane] = useState<boolean>(true);
  const [showBuildingShell, setShowBuildingShell] = useState<boolean>(true);
  const [slotFilter, setSlotFilter] = useState<"ALL" | "OCCUPIED" | "BLOCKED" | "OVER">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => typeof window !== "undefined" && window.innerWidth < 768
  );
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(true);

  // Sync default collapsed state when crossing the mobile/desktop breakpoint
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const handleBreakpointChange = (e: MediaQueryListEvent) => {
      setSidebarCollapsed(e.matches);
      if (e.matches) setDockCollapsed(true);
    };
    mq.addEventListener("change", handleBreakpointChange);
    return () => mq.removeEventListener("change", handleBreakpointChange);
  }, []);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [relocateRecordId, setRelocateRecordId] = useState<string>("");
  const [isRelocating, setIsRelocating] = useState<boolean>(false);

  // Add Empty Stack modal state (free non-sequential input)
  const [isAddSlotOpen, setIsAddSlotOpen] = useState<boolean>(false);
  const [addSlotGate, setAddSlotGate] = useState<1 | 2 | 3>(1);
  const [addSlotFreeInput, setAddSlotFreeInput] = useState<string>("");
  const [isSavingSlot, setIsSavingSlot] = useState<boolean>(false);

  // Free Click-to-Select & Delete Stack mode state
  const [deleteSelectMode, setDeleteSelectMode] = useState<boolean>(false);
  const [selectedForDelete, setSelectedForDelete] = useState<string[]>([]);
  const [isRemovingSlot, setIsRemovingSlot] = useState<boolean>(false);

  // Drag-to-Move Stack Position mode state
  const [moveMode, setMoveMode] = useState<boolean>(false);
  const [isUpdatingCoord, setIsUpdatingCoord] = useState<boolean>(false);
  const [showUnmappedList, setShowUnmappedList] = useState<boolean>(false);

  // Refs to bridge React state & Three.js scene without tearing down WebGLRenderer
  const sceneApiRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    renderer: THREE.WebGLRenderer;
    stacksGroup: THREE.Group;
    buildingShellGroup: THREE.Group;
    limitPlaneGroup: THREE.Group;
    selectableMeshes: THREE.Object3D[];
    maxAnisotropy: number;
    requestRender: () => void;
    flyTo: (pos: THREE.Vector3, target: THREE.Vector3) => void;
    setHallBackExtentZ: (backZ: number) => void;
  } | null>(null);

  const slotsByCodeRef = useRef<Map<string, Rm3DStackSlot>>(new Map());
  const slotGroupsMapRef = useRef<Map<string, THREE.Group>>(new Map());
  const currentHallBackZRef = useRef<number>(-12.6);
  const selectedSlotRef = useRef<string | null>(null);
  selectedSlotRef.current = selectedSlotCode;
  const deleteSelectModeRef = useRef<boolean>(false);
  deleteSelectModeRef.current = deleteSelectMode;
  const moveModeRef = useRef<boolean>(false);
  moveModeRef.current = moveMode;
  const onUpdateSlotCoordRef = useRef(onUpdateSlotCoord);
  onUpdateSlotCoordRef.current = onUpdateSlotCoord;
  const isThaiRef = useRef<boolean>(isThai);
  isThaiRef.current = isThai;

  // ============================================================================
  // 1. Build Real-Time Building 03 Stack Dataset from Live Batch & Bundle Stock
  // ============================================================================
  const {
    slots,
    unmappedCount,
    unmappedItems,
    stats,
    suggestedFreeLabelsByGate,
    deletedDefaultsByGate,
  } = useMemo(() => {
    const itemsBySlot = new Map<string, Rm3DStackItem[]>();
    const slotCodesByGate: Record<1 | 2 | 3, Set<string>> = {
      1: new Set<string>(),
      2: new Set<string>(),
      3: new Set<string>(),
    };
    const hiddenSet = new Set<string>();
    hiddenSlotCodes.forEach((rawCode) => {
      const parsed = parseFac03StackLocation(rawCode);
      hiddenSet.add(parsed ? parsed.canonical : String(rawCode || "").trim().toUpperCase());
    });
    const customSlotSet = new Set<string>();

    // Include default slots (12 for FAC03/1, 22 for FAC03/2 & FAC03/3) unless explicitly deleted/hidden by user
    const deletedByGate: Record<1 | 2 | 3, string[]> = { 1: [], 2: [], 3: [] };
    ([1, 2, 3] as const).forEach((gate) => {
      const gateSpec = getFac03GateLayoutSpec(gate);
      for (let i = 1; i <= gateSpec.defaultSlots; i++) {
        const label = String(i).padStart(2, "0");
        const code = `FAC03/${gate}-${label}`;
        if (hiddenSet.has(code)) {
          deletedByGate[gate].push(label);
        } else {
          slotCodesByGate[gate].add(code);
        }
      }
    });

    // Include user-created custom empty slots from Firestore (any non-sequential or alphanumeric code)
    customSlotCodes.forEach((rawCode) => {
      const parsed = parseFac03StackLocation(rawCode);
      if (!parsed) return;
      slotCodesByGate[parsed.gate].add(parsed.canonical);
      customSlotSet.add(parsed.canonical);
    });

    const activeStockById = new Map<string, RmStockRecord>();
    rmStock.forEach((rec) => {
      if (rec.status !== "issued") {
        activeStockById.set(rec.id, rec);
      }
    });

    const unmappedList: Rm3DUnmappedItem[] = [];
    const representedStockIds = new Set<string>();
    const representedCompositeKeys = new Set<string>();

    const makeCompositeKey = (
      kind: "batch" | "bundle",
      batch: string,
      batchHu: string,
      loc: string
    ) =>
      `${kind}|${String(batch || "").trim().toUpperCase()}|${String(batchHu || "").trim().toUpperCase()}|${String(loc || "").trim().toUpperCase()}`;

    const resolveBlockedStatus = (
      rec?: RmStockRecord,
      rowBlocked?: boolean,
      rowConditionText?: string,
      rowRemark?: string,
      rowQty?: number
    ): { isBlocked: boolean; blockedQty: number; blockRemark?: string } => {
      const condText = String(rowConditionText || rec?.conditionText || "").trim();
      const isBlocked = Boolean(
        rowBlocked || rec?.isBlocked || (condText && /\bblock/i.test(condText))
      );
      const total = Math.max(0, Number(rowQty ?? rec?.inboundQty) || 0);
      const rawBlk = Number(rec?.blockedQty);
      const blockedQty = isBlocked
        ? Number.isFinite(rawBlk) && rawBlk > 0
          ? total > 0
            ? Math.min(total, Number(rawBlk.toFixed(2)))
            : Number(rawBlk.toFixed(2))
          : total
        : 0;
      const remarkText = String(rowRemark || rec?.remark || "").trim();
      return {
        isBlocked,
        blockedQty,
        blockRemark: remarkText || (isBlocked && condText ? condText : undefined),
      };
    };

    // Aggregate Batch stock rows (already have stackHeight in mm)
    batchStockRows.forEach((row) => {
      if (!row.scannedLocation || row.scannedLocation === "-") return;
      const parsed = parseFac03StackLocation(row.scannedLocation);
      const locKey = parsed ? parsed.canonical : row.scannedLocation.trim().toUpperCase();
      if (row.recordId) representedStockIds.add(row.recordId);
      representedCompositeKeys.add(makeCompositeKey("batch", row.batch, "", locKey));

      if (!parsed) {
        unmappedList.push({
          id: row.key,
          kind: "batch",
          code: row.batch || row.materialNo || "-",
          location: row.scannedLocation.trim(),
          qty: Number(row.qtyNum) || 0,
          weightKg: Number(row.weightKg) || 0,
        });
        return;
      }
      slotCodesByGate[parsed.gate].add(parsed.canonical);
      const list = itemsBySlot.get(parsed.canonical) || [];
      const linkedStock = row.recordId ? activeStockById.get(row.recordId) : undefined;
      const blockedInfo = resolveBlockedStatus(
        linkedStock,
        row.isBlocked,
        row.conditionText,
        row.remark,
        Number(row.qtyNum) || 0
      );
      const thicknessMm =
        parseFloat(String(row.certThickness || "0").replace(/,/g, "")) || 0;
      const heightMm =
        Number(row.stackHeight) > 0
          ? Number(row.stackHeight)
          : Number(((Number(row.qtyNum) || 0) * thicknessMm).toFixed(2));
      list.push({
        id: row.key,
        kind: "batch",
        code: row.batch,
        batch: row.batch,
        grade: row.grade || "-",
        dimensions: `${row.certThickness || "-"} × ${row.width || "-"} × ${row.length || "-"}`,
        thicknessMm,
        qty: Number(row.qtyNum) || 0,
        weightKg: Number(row.weightKg) || 0,
        heightMm,
        description: row.description || "-",
        isBlocked: blockedInfo.isBlocked,
        blockedQty: blockedInfo.blockedQty,
        blockRemark: blockedInfo.blockRemark,
      });
      itemsBySlot.set(parsed.canonical, list);
    });

    // Aggregate Bundle stock rows (each bundle row contributes its thickness in mm)
    bundleStockRows.forEach((row) => {
      if (!row.scannedLocation || row.scannedLocation === "-") return;
      const parsed = parseFac03StackLocation(row.scannedLocation);
      const locKey = parsed ? parsed.canonical : row.scannedLocation.trim().toUpperCase();
      if (row.recordId) representedStockIds.add(row.recordId);
      representedCompositeKeys.add(
        makeCompositeKey("bundle", row.batch, row.batchHu, locKey)
      );

      if (!parsed) {
        unmappedList.push({
          id: row.key,
          kind: "bundle",
          code: row.batchHu || row.batch || "-",
          location: row.scannedLocation.trim(),
          qty: Number(row.inboundQty) || 0,
          weightKg: Number(row.weightKg) || 0,
        });
        return;
      }
      slotCodesByGate[parsed.gate].add(parsed.canonical);
      const list = itemsBySlot.get(parsed.canonical) || [];
      const linkedStock = row.recordId ? activeStockById.get(row.recordId) : undefined;
      const blockedInfo = resolveBlockedStatus(
        linkedStock,
        row.isBlocked,
        row.conditionText,
        row.remark,
        Number(row.inboundQty) || 0
      );
      const rawThicknessStr =
        row.thickness && row.thickness !== "-"
          ? row.thickness
          : linkedStock?.certThickness || "0";
      const thicknessMm =
        parseFloat(String(rawThicknessStr).replace(/,/g, "")) || 0;
      const dispT = row.thickness && row.thickness !== "-" ? row.thickness : linkedStock?.certThickness || "-";
      const dispW = row.width && row.width !== "-" ? row.width : linkedStock?.width || "-";
      const dispL = row.length && row.length !== "-" ? row.length : linkedStock?.length || "-";
      list.push({
        id: row.key,
        kind: "bundle",
        code: row.batchHu || row.batch,
        batch: row.batch,
        batchHu: row.batchHu,
        grade: "-",
        dimensions: `${dispT} × ${dispW} × ${dispL}`,
        thicknessMm,
        qty: Number(row.inboundQty) || 0,
        weightKg: Number(row.weightKg) || 0,
        heightMm: Number(thicknessMm.toFixed(2)),
        description: row.description || "-",
        isBlocked: blockedInfo.isBlocked,
        blockedQty: blockedInfo.blockedQty,
        blockRemark: blockedInfo.blockRemark,
      });
      itemsBySlot.set(parsed.canonical, list);
    });

    // Direct rmStock safety pass: guarantee every active inbound record with a location is represented
    activeStockById.forEach((rec) => {
      if (representedStockIds.has(rec.id)) return;
      const rawLoc = String(rec.location || "").trim();
      if (!rawLoc || rawLoc === "-") return;
      const kind: "batch" | "bundle" =
        rec.internalSubMode === "bundle" ? "bundle" : "batch";
      const parsed = parseFac03StackLocation(rawLoc);
      const locKey = parsed ? parsed.canonical : rawLoc.toUpperCase();
      const compKey = makeCompositeKey(kind, rec.batch, rec.batchHu || "", locKey);
      if (representedCompositeKeys.has(compKey)) return;
      representedStockIds.add(rec.id);
      representedCompositeKeys.add(compKey);

      const code =
        kind === "bundle"
          ? rec.batchHu || rec.batch || rec.materialNo || rec.id
          : rec.batch || rec.materialNo || rec.id;

      if (!parsed) {
        unmappedList.push({
          id: `DIRECT-${rec.id}`,
          kind,
          code,
          location: rawLoc,
          qty: Number(rec.inboundQty) || 0,
          weightKg: Number(rec.weightKg) || 0,
        });
        return;
      }

      slotCodesByGate[parsed.gate].add(parsed.canonical);
      const list = itemsBySlot.get(parsed.canonical) || [];
      const blockedInfo = resolveBlockedStatus(rec);
      const thicknessMm =
        parseFloat(String(rec.certThickness || "0").replace(/,/g, "")) || 0;
      const qty = Number(rec.inboundQty) || 0;
      const heightMm =
        kind === "bundle"
          ? Number(thicknessMm.toFixed(2))
          : Number((qty * thicknessMm).toFixed(2));
      list.push({
        id: `DIRECT-${rec.id}`,
        kind,
        code,
        batch: rec.batch || "-",
        batchHu: rec.batchHu || undefined,
        grade: rec.grade || "-",
        dimensions: `${rec.certThickness || "-"} × ${rec.width || "-"} × ${rec.length || "-"}`,
        thicknessMm,
        qty,
        weightKg: Number(rec.weightKg) || 0,
        heightMm,
        description: rec.description || "-",
        isBlocked: blockedInfo.isBlocked,
        blockedQty: blockedInfo.blockedQty,
        blockRemark: blockedInfo.blockRemark,
      });
      itemsBySlot.set(parsed.canonical, list);
    });

    const builtSlots: Rm3DStackSlot[] = [];
    let occupiedSlots = 0;
    let overLimitSlots = 0;
    let blockedSlots = 0;
    let totalWeightKg = 0;
    let maxHeightMm = 0;
    const suggestedByGate: Record<1 | 2 | 3, string[]> = { 1: [], 2: [], 3: [] };

    ([1, 2, 3] as const).forEach((gate) => {
      const gateCode = `FAC03/${gate}` as "FAC03/1" | "FAC03/2" | "FAC03/3";
      const gateSpec = getFac03GateLayoutSpec(gate);
      const sortedCodes = Array.from(slotCodesByGate[gate]).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );

      // Suggest 4 free numeric labels beyond default slots as optional quick-click helpers
      let cand = gateSpec.defaultSlots + 1;
      while (suggestedByGate[gate].length < 4 && cand <= 99) {
        const candLabel = String(cand).padStart(2, "0");
        const candCode = `${gateCode}-${candLabel}`;
        if (!slotCodesByGate[gate].has(candCode)) {
          suggestedByGate[gate].push(candLabel);
        }
        cand += 1;
      }

      // Pass 1: Lock fixed grid indices so deleting any stack NEVER shifts remaining stacks
      const assignedGridIndex = new Map<string, number>();
      const usedGridIndices = new Set<number>();

      // Standard numeric slots 1..baseRowsCapacity ALWAYS belong to fixed cells 0..baseRowsCapacity-1
      sortedCodes.forEach((code) => {
        const parsed = parseFac03StackLocation(code);
        const stackNo = parsed?.stackNo || 0;
        if (stackNo >= 1 && stackNo <= gateSpec.baseRowsCapacity) {
          const idx = stackNo - 1;
          assignedGridIndex.set(code, idx);
          usedGridIndices.add(idx);
        }
      });

      // Persisted custom positions for overflow/alphanumeric slots
      sortedCodes.forEach((code) => {
        if (assignedGridIndex.has(code)) return;
        const persistedIdx = slotPositions[code];
        if (
          typeof persistedIdx === "number" &&
          Number.isInteger(persistedIdx) &&
          persistedIdx >= gateSpec.baseRowsCapacity &&
          !usedGridIndices.has(persistedIdx)
        ) {
          assignedGridIndex.set(code, persistedIdx);
          usedGridIndices.add(persistedIdx);
        }
      });

      // Next overflow row numeric slots take baseRowsCapacity..baseRowsCapacity+colsPerRow-1 if free
      sortedCodes.forEach((code) => {
        if (assignedGridIndex.has(code)) return;
        const parsed = parseFac03StackLocation(code);
        const stackNo = parsed?.stackNo || 0;
        if (
          stackNo > gateSpec.baseRowsCapacity &&
          stackNo <= gateSpec.baseRowsCapacity + gateSpec.colsPerRow
        ) {
          const preferredIdx = stackNo - 1;
          if (!usedGridIndices.has(preferredIdx)) {
            assignedGridIndex.set(code, preferredIdx);
            usedGridIndices.add(preferredIdx);
          }
        }
      });

      // Any remaining overflow or alphanumeric slots get next unused overflow cell
      sortedCodes.forEach((code) => {
        if (assignedGridIndex.has(code)) return;
        let nextIdx = gateSpec.baseRowsCapacity;
        while (usedGridIndices.has(nextIdx)) {
          nextIdx += 1;
        }
        assignedGridIndex.set(code, nextIdx);
        usedGridIndices.add(nextIdx);
      });

      sortedCodes.forEach((code) => {
        const parsed = parseFac03StackLocation(code);
        const stackNo = parsed?.stackNo || 0;
        const stackLabel = parsed?.stackLabel || code.replace(`${gateCode}-`, "");
        const items = itemsBySlot.get(code) || [];
        const totalHeightMm = Number(
          items.reduce((sum, it) => sum + (Number(it.heightMm) || 0), 0).toFixed(2)
        );
        const totalQty = Number(
          items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0).toFixed(2)
        );
        const slotWeightKg = Number(
          items.reduce((sum, it) => sum + (Number(it.weightKg) || 0), 0).toFixed(3)
        );
        const isOverLimit = totalHeightMm > RM_STACK_HEIGHT_LIMIT_MM;
        const isNearLimit = !isOverLimit && totalHeightMm >= RM_STACK_WARN_MM;
        const blockedCount = items.filter((it) => it.isBlocked).length;
        const hasBlocked = blockedCount > 0;
        const fixedGridIdx = assignedGridIndex.get(code) ?? 0;
        const pos = getFixedSlotWorldPosition(gate, fixedGridIdx);
        const manualCoord = slotCoords[code];
        const finalX =
          manualCoord && Number.isFinite(manualCoord.x) ? manualCoord.x : pos.x;
        const finalZ =
          manualCoord && Number.isFinite(manualCoord.z) ? manualCoord.z : pos.z;

        if (items.length > 0) occupiedSlots += 1;
        if (isOverLimit) overLimitSlots += 1;
        if (hasBlocked) blockedSlots += 1;
        totalWeightKg += slotWeightKg;
        if (totalHeightMm > maxHeightMm) maxHeightMm = totalHeightMm;

        builtSlots.push({
          code,
          gate,
          gateCode,
          stackNo,
          stackLabel,
          rowIndex: pos.rowIndex,
          colIndex: pos.colIndex,
          x: finalX,
          z: finalZ,
          totalHeightMm,
          totalQty,
          totalWeightKg: slotWeightKg,
          isOverLimit,
          isNearLimit,
          hasBlocked,
          blockedCount,
          isCustomSlot: customSlotSet.has(code),
          hasCustomCoord: Boolean(manualCoord),
          items,
        });
      });
    });

    const map = new Map<string, Rm3DStackSlot>();
    builtSlots.forEach((s) => map.set(s.code, s));
    slotsByCodeRef.current = map;

    return {
      slots: builtSlots,
      unmappedCount: unmappedList.length,
      unmappedItems: unmappedList,
      suggestedFreeLabelsByGate: suggestedByGate,
      deletedDefaultsByGate: deletedByGate,
      stats: {
        totalSlots: builtSlots.length,
        occupiedSlots,
        overLimitSlots,
        blockedSlots,
        totalWeightKg: Number(totalWeightKg.toFixed(1)),
        maxHeightMm,
      },
    };
  }, [
    batchStockRows,
    bundleStockRows,
    rmStock,
    customSlotCodes,
    hiddenSlotCodes,
    slotPositions,
    slotCoords,
  ]);

  const selectedSlot = useMemo(
    () => (selectedSlotCode ? slots.find((s) => s.code === selectedSlotCode) || null : null),
    [slots, selectedSlotCode]
  );

  const hoveredSlot = useMemo(
    () => (hoveredSlotCode ? slots.find((s) => s.code === hoveredSlotCode) || null : null),
    [slots, hoveredSlotCode]
  );

  const activeRelocatableStock = useMemo(
    () =>
      rmStock
        .filter((r) => r.status !== "issued")
        .sort((a, b) => (a.batch || "").localeCompare(b.batch || "")),
    [rmStock]
  );

  // Keyboard shortcut 'H' to toggle Zen/Cinema mode bottom dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "h" || e.key === "H") {
        setSidebarCollapsed((prev) => !prev);
      } else if (e.key === "Escape") {
        setSelectedSlotCode(null);
        setDeleteSelectMode(false);
        setSelectedForDelete([]);
        setMoveMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ============================================================================
  // 2. Initialize Three.js WebGLRenderer, Lighting, Studio Environment & Hall 03
  // ============================================================================
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    // Detect software WebGL cleanly from GPU renderer string (free probe context!)
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement("canvas");
        const gl = probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
        if (!gl) return true;
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || "");
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError("WebGL is not available on this device.");
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initWidth = Math.max(mount.clientWidth, 320);
    const initHeight = Math.max(mount.clientHeight, 320);
    renderer.setSize(initWidth, initHeight);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    // Scene & horizon-matched fog
    const scene = new THREE.Scene();
    const bgHex = 0xe8eef5;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 85, 220);

    // Studio metallic environment reflection (RoomEnvironment + PMREMGenerator)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Camera
    const camera = new THREE.PerspectiveCamera(42, initWidth / initHeight, 0.2, 300);
    camera.position.set(0, 34, 52);

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 6;
    controls.maxDistance = 135;
    controls.target.set(0, 0.8, 0.5);
    controls.update();

    // Warm/Cool 3-Point Industrial Lighting Rig (<= 1 shadow caster)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x64748b, 0.85);
    hemiLight.position.set(0, 35, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.45);
    keyLight.position.set(28, 48, 30);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 140;
    keyLight.shadow.camera.left = -52;
    keyLight.shadow.camera.right = 52;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.55);
    rimLight.position.set(-28, 22, -26);
    scene.add(rimLight);

    // =========================================================================
    // Build Static Building 03 Warehouse Architecture (Composite Multi-Part)
    // =========================================================================
    const staticHallGroup = new THREE.Group();
    const dynamicHallFloorGroup = new THREE.Group();
    const buildingShellGroup = new THREE.Group();
    const stacksGroup = new THREE.Group();
    const limitPlaneGroup = new THREE.Group();
    scene.add(staticHallGroup);
    scene.add(dynamicHallFloorGroup);
    scene.add(buildingShellGroup);
    scene.add(stacksGroup);
    scene.add(limitPlaneGroup);

    const concreteTex = createConcreteFloorTexture(maxAnisotropy);
    const hazardTex = createHazardStripeTexture(maxAnisotropy);
    const corrugatedTex = createCorrugatedWallTexture(maxAnisotropy);

    // Exterior Ground Apron (extended so building never floats in void)
    const outerYardMat = new THREE.MeshStandardMaterial({
      color: 0xbec8d6,
      roughness: 0.92,
      metalness: 0.04,
    });
    const outerYard = new THREE.Mesh(new THREE.PlaneGeometry(280, 240), outerYardMat);
    outerYard.rotation.x = -Math.PI / 2;
    outerYard.position.y = -0.06;
    outerYard.receiveShadow = true;
    staticHallGroup.add(outerYard);

    const floorMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.72,
      metalness: 0.08,
    });

    // Yellow Safety Aisle Markings (polygonOffset prevents Z-fighting)
    const safetyYellowMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.6,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Main horizontal driveway lane border along front gates (z = 7.2 and z = 11.4)
    [7.2, 11.4].forEach((zLine) => {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(HALL_HALF_WIDTH * 2 - 2.0, 0.18), safetyYellowMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 0.015, zLine);
      staticHallGroup.add(stripe);
    });

    // 3 Detailed Industrial Gate Assemblies on Front Wall (z = +12.2): FAC03/1, FAC03/2, FAC03/3
    const steelDarkMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.65,
      roughness: 0.42,
    });
    const shutterMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.55,
      roughness: 0.45,
    });
    const bollardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.5,
      metalness: 0.15,
    });
    const concreteRampMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.85,
      metalness: 0.05,
    });

    GATE_META.forEach((g) => {
      const gateGroup = new THREE.Group();
      gateGroup.position.set(g.centerX, 0, 12.4);

      const portalW = 7.4;
      const portalH = 5.4;

      // Left & Right Steel Portal Jambs
      [-portalW / 2, portalW / 2].forEach((px) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, portalH, 0.48), steelDarkMat);
        post.position.set(px, portalH / 2, 0);
        post.castShadow = !isSoftwareGl;
        post.receiveShadow = true;
        gateGroup.add(post);

        // Safety bollards protecting doorway
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.05, 12), bollardMat);
        bollard.position.set(px + (px < 0 ? -0.45 : 0.45), 0.525, 0.55);
        bollard.castShadow = !isSoftwareGl;
        gateGroup.add(bollard);
      });

      // Top Lintel Beam + Shutter Hood Box
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(portalW + 0.84, 0.55, 0.65), steelDarkMat);
      lintel.position.set(0, portalH + 0.275, 0);
      lintel.castShadow = !isSoftwareGl;
      gateGroup.add(lintel);

      // Partially rolled-up corrugated roller shutter (shows open warehouse gate)
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(portalW - 0.1, 1.05, 0.12), shutterMat);
      shutter.position.set(0, portalH - 0.52, -0.05);
      gateGroup.add(shutter);

      // Overhead Illuminated Gate Signboard (FAC03/1, FAC03/2, FAC03/3)
      const signTex = createGateSignTexture(
        g.code,
        g.labelTh,
        g.accentHex,
        maxAnisotropy
      );
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        roughness: 0.35,
        metalness: 0.12,
      });
      const signBackMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.5,
        metalness: 0.4,
      });
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(6.8, 1.65, 0.16),
        [signBackMat, signBackMat, signBackMat, signBackMat, signMat, signMat]
      );
      signBoard.position.set(0, portalH + 1.42, 0.26);
      gateGroup.add(signBoard);

      // Exterior Concrete Loading Apron Slab
      const apron = new THREE.Mesh(new THREE.BoxGeometry(portalW + 2.2, 0.12, 3.6), concreteRampMat);
      apron.position.set(0, -0.04, 2.0);
      apron.receiveShadow = true;
      gateGroup.add(apron);

      // Gate entry floor guide arrows strip
      const entryPad = new THREE.Mesh(new THREE.PlaneGeometry(portalW - 0.4, 2.2), safetyYellowMat);
      entryPad.rotation.x = -Math.PI / 2;
      entryPad.position.set(0, 0.018, -1.6);
      const entryMat = new THREE.MeshStandardMaterial({
        color: g.accentHex,
        transparent: true,
        opacity: 0.22,
        roughness: 0.7,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      entryPad.material = entryMat;
      gateGroup.add(entryPad);

      staticHallGroup.add(gateGroup);
    });

    // Building 03 Shell Materials (shared across dynamic depth updates)
    const wallCladdingMat = new THREE.MeshStandardMaterial({
      map: corrugatedTex,
      color: 0xe2e8f0,
      roughness: 0.65,
      metalness: 0.25,
    });
    const kneeWallMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.85,
      metalness: 0.05,
    });
    const colSteelMat = new THREE.MeshStandardMaterial({
      color: 0x3b4c63,
      metalness: 0.72,
      roughness: 0.36,
    });
    const craneYellowMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      metalness: 0.35,
      roughness: 0.4,
    });
    const skylightMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.36,
      roughness: 0.2,
      metalness: 0.1,
      depthWrite: false,
    });

    let currentHallBackZ = Number.NaN;
    const setHallBackExtentZ = (targetBackZ: number) => {
      const backZ = Math.min(-12.6, targetBackZ);
      currentHallBackZRef.current = backZ;
      if (Math.abs(backZ - currentHallBackZ) < 0.05) return;
      currentHallBackZ = backZ;

      disposeObject3D(dynamicHallFloorGroup);
      dynamicHallFloorGroup.clear();
      disposeObject3D(buildingShellGroup);
      buildingShellGroup.clear();

      const frontZ = 13.0;
      const slabBackZ = backZ - 0.4;
      const slabDepth = frontZ - slabBackZ;
      const slabCenterZ = (frontZ + slabBackZ) / 2;

      // Interior Concrete Slab
      const floorSlab = new THREE.Mesh(
        new THREE.BoxGeometry(HALL_HALF_WIDTH * 2 + 1.0, 0.14, slabDepth),
        floorMat
      );
      floorSlab.position.set(0, -0.07, slabCenterZ);
      floorSlab.receiveShadow = true;
      dynamicHallFloorGroup.add(floorSlab);

      // Vertical divider lanes separating FAC03/1, FAC03/2 (11 cols), FAC03/3 (11 cols)
      const divBackZ = backZ + 1.3;
      const divFrontZ = 11.5;
      const divLen = divFrontZ - divBackZ;
      const divCenterZ = (divFrontZ + divBackZ) / 2;
      GATE_DIVIDER_XS.forEach((xDivider) => {
        const divLine = new THREE.Mesh(new THREE.PlaneGeometry(0.22, divLen), safetyYellowMat);
        divLine.rotation.x = -Math.PI / 2;
        divLine.position.set(xDivider, 0.016, divCenterZ);
        dynamicHallFloorGroup.add(divLine);
      });

      // Subtle colored floor tint pads under each Gate Zone (matching each gate's width)
      const zoneBackZ = backZ + 1.9;
      const zoneFrontZ = 7.3;
      const zoneLen = zoneFrontZ - zoneBackZ;
      const zoneCenterZ = (zoneFrontZ + zoneBackZ) / 2;
      GATE_META.forEach((g) => {
        const zoneTintMat = new THREE.MeshStandardMaterial({
          color: g.accentHex,
          transparent: true,
          opacity: 0.06,
          roughness: 0.85,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const zoneFloor = new THREE.Mesh(new THREE.PlaneGeometry(g.zoneWidth, zoneLen), zoneTintMat);
        zoneFloor.rotation.x = -Math.PI / 2;
        zoneFloor.position.set(g.centerX, 0.01, zoneCenterZ);
        dynamicHallFloorGroup.add(zoneFloor);
      });

      // Back Wall (z = backZ)
      const hallWallW = HALL_HALF_WIDTH * 2 + 0.2;
      const backKnee = new THREE.Mesh(new THREE.BoxGeometry(hallWallW, 1.8, 0.35), kneeWallMat);
      backKnee.position.set(0, 0.9, backZ);
      backKnee.receiveShadow = true;
      buildingShellGroup.add(backKnee);

      const backUpper = new THREE.Mesh(new THREE.BoxGeometry(hallWallW, 6.2, 0.22), wallCladdingMat);
      backUpper.position.set(0, 4.9, backZ - 0.05);
      backUpper.receiveShadow = true;
      buildingShellGroup.add(backUpper);

      const backSkylight = new THREE.Mesh(new THREE.BoxGeometry(hallWallW - 0.8, 1.1, 0.1), skylightMat);
      backSkylight.position.set(0, 8.55, backZ - 0.05);
      buildingShellGroup.add(backSkylight);

      // Left & Right Side Walls (x = -HALL_HALF_WIDTH, x = +HALL_HALF_WIDTH)
      const wallFrontZ = 12.7;
      const sideWallLen = wallFrontZ - backZ;
      const sideWallCenterZ = (wallFrontZ + backZ) / 2;
      [-HALL_HALF_WIDTH, HALL_HALF_WIDTH].forEach((sideX) => {
        const sideKnee = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.8, sideWallLen), kneeWallMat);
        sideKnee.position.set(sideX, 0.9, sideWallCenterZ);
        buildingShellGroup.add(sideKnee);

        const sideUpper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.8, sideWallLen), wallCladdingMat);
        sideUpper.position.set(sideX, 5.2, sideWallCenterZ);
        buildingShellGroup.add(sideUpper);
      });

      // Steel H-Columns along X (clear of all 3 gate portals) — open-top (no roof trusses)
      HALL_COLUMN_XS.forEach((cx) => {
        [backZ + 0.4, 12.2].forEach((cz) => {
          const colGroup = new THREE.Group();
          colGroup.position.set(cx, 0, cz);

          const base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.75), steelDarkMat);
          base.position.y = 0.06;
          colGroup.add(base);

          const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.15, 0.56), bollardMat);
          bumper.position.y = 0.68;
          colGroup.add(bumper);

          const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 8.8, 0.42), colSteelMat);
          shaft.position.y = 4.4;
          shaft.castShadow = !isSoftwareGl;
          colGroup.add(shaft);

          buildingShellGroup.add(colGroup);
        });
      });

      // Overhead Crane Runway Rails
      const railBackZ = backZ + 1.0;
      const railFrontZ = 11.6;
      [railBackZ, railFrontZ].forEach((rz) => {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(HALL_HALF_WIDTH * 2 - 0.4, 0.45, 0.32),
          craneYellowMat
        );
        rail.position.set(0, 7.4, rz);
        buildingShellGroup.add(rail);
      });

      // Overhead Double-Girder Bridge Crane positioned over Zone 2/3
      const girderLen = railFrontZ - railBackZ + 0.4;
      const girderCenterZ = (railFrontZ + railBackZ) / 2;
      const craneGroup = new THREE.Group();
      craneGroup.position.set(10.0, 7.85, girderCenterZ);
      [-0.65, 0.65].forEach((gx) => {
        const girder = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, girderLen), craneYellowMat);
        girder.position.set(gx, 0, 0);
        craneGroup.add(girder);
      });
      const trolley = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 2.2), steelDarkMat);
      trolley.position.set(0, 0.42, 1.8);
      craneGroup.add(trolley);
      const hoistBlock = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 2.8), craneYellowMat);
      hoistBlock.position.set(0, -1.65, 1.8);
      craneGroup.add(hoistBlock);
      [-0.7, 0.7].forEach((czOffset) => {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6), steelDarkMat);
        cable.position.set(0, -0.65, 1.8 + czOffset);
        craneGroup.add(cable);
      });
      buildingShellGroup.add(craneGroup);
    };

    setHallBackExtentZ(-12.6);

    // =========================================================================
    // On-Demand Render Loop + Software-WebGL FenceSync Pacing + Smooth Fly-To
    // =========================================================================
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let flyTarget: CameraPresetTarget | null = null;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== "function") {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        let keepAnimating = false;
        if (flyTarget) {
          if (isSoftwareGl) {
            camera.position.copy(flyTarget.pos);
            controls.target.copy(flyTarget.target);
            flyTarget = null;
          } else {
            const lambda = 7.5;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, flyTarget.pos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, flyTarget.pos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, flyTarget.pos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, flyTarget.target.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, flyTarget.target.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, flyTarget.target.z, lambda, dt);

            const posDist = camera.position.distanceTo(flyTarget.pos);
            const tgtDist = controls.target.distanceTo(flyTarget.target);
            if (posDist < 0.08 && tgtDist < 0.08) {
              camera.position.copy(flyTarget.pos);
              controls.target.copy(flyTarget.target);
              flyTarget = null;
            } else {
              keepAnimating = true;
            }
          }
        }

        const dampingMoved = controls.update();
        if (dampingMoved && controls.enableDamping) {
          keepAnimating = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (keepAnimating || renderDirty) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const flyTo = (pos: THREE.Vector3, target: THREE.Vector3) => {
      flyTarget = { pos: pos.clone(), target: target.clone() };
      lastTime = performance.now();
      requestRender();
    };

    // Cancel camera fly-to immediately when user grabs OrbitControls
    const onControlStart = () => {
      flyTarget = null;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("change", onControlChange);

    // WebGL Context Loss Recovery
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError("WebGL context lost. Attempting to restore...");
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    // Pointer Interaction (Throttled hover + Click to Select + Drag to Reposition Stack)
    let lastHoverTs = 0;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let draggingSlotCode: string | null = null;
    let dragOrigX = 0;
    let dragOrigZ = 0;
    let dragOffsetX = 0;
    let dragOffsetZ = 0;
    let dragCurrentX = 0;
    let dragCurrentZ = 0;

    const getHitSlotCode = (clientX: number, clientY: number): string | null => {
      const api = sceneApiRef.current;
      if (!api || api.selectableMeshes.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      _rayMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_rayMouse, camera);
      const hits = _raycaster.intersectObjects(api.selectableMeshes, false);
      if (hits.length === 0) return null;
      return (hits[0].object.userData.slotCode as string) || null;
    };

    const getFloorPoint = (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      _rayMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_rayMouse, camera);
      return _raycaster.ray.intersectPlane(_floorPlane, _dragHitVec);
    };

    const finishDrag = (e?: PointerEvent): boolean => {
      if (!draggingSlotCode) return false;
      const movedCode = draggingSlotCode;
      const finalX = dragCurrentX;
      const finalZ = dragCurrentZ;
      const movedDist = Math.hypot(finalX - dragOrigX, finalZ - dragOrigZ);
      draggingSlotCode = null;
      controls.enabled = true;
      renderer.domElement.style.cursor = moveModeRef.current ? "grab" : "pointer";
      if (e) {
        try {
          renderer.domElement.releasePointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
      }
      if (movedDist > 0.05 && onUpdateSlotCoordRef.current) {
        void onUpdateSlotCoordRef.current(movedCode, { x: finalX, z: finalZ });
      }
      return true;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      if (moveModeRef.current && e.button === 0) {
        const code = getHitSlotCode(e.clientX, e.clientY);
        if (code) {
          const grp = slotGroupsMapRef.current.get(code);
          const hitPt = getFloorPoint(e.clientX, e.clientY);
          if (grp && hitPt) {
            draggingSlotCode = code;
            dragOrigX = grp.position.x;
            dragOrigZ = grp.position.z;
            dragCurrentX = dragOrigX;
            dragCurrentZ = dragOrigZ;
            dragOffsetX = dragOrigX - hitPt.x;
            dragOffsetZ = dragOrigZ - hitPt.z;
            controls.enabled = false;
            flyTarget = null;
            renderer.domElement.style.cursor = "grabbing";
            try {
              renderer.domElement.setPointerCapture?.(e.pointerId);
            } catch {
              // ignore
            }
          }
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (finishDrag(e)) return;

      const dx = e.clientX - pointerDownX;
      const dy = e.clientY - pointerDownY;
      if (Math.hypot(dx, dy) > 6) return; // Ignore orbit drags
      const code = getHitSlotCode(e.clientX, e.clientY);
      if (!code) return;

      if (deleteSelectModeRef.current) {
        const slot = slotsByCodeRef.current.get(code);
        if (slot && slot.items.length > 0) {
          showToast(
            isThaiRef.current
              ? `กอง ${code} มีสต๊อกอยู่ กรุณาย้ายสต๊อกออกก่อนลบ`
              : `Slot ${code} contains stock. Move stock out before deleting.`,
            "warning"
          );
          return;
        }
        setSelectedForDelete((prev) =>
          prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
        );
        return;
      }

      setSelectedSlotCode(code);
      if (!moveModeRef.current) {
        const slot = slotsByCodeRef.current.get(code);
        if (slot) {
          flyTo(
            new THREE.Vector3(slot.x + 5.2, 6.4, slot.z + 8.6),
            new THREE.Vector3(slot.x, 0.9, slot.z)
          );
        }
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      finishDrag(e);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (draggingSlotCode) {
        const hitPt = getFloorPoint(e.clientX, e.clientY);
        const grp = slotGroupsMapRef.current.get(draggingSlotCode);
        if (hitPt && grp) {
          const rawX = hitPt.x + dragOffsetX;
          const rawZ = hitPt.z + dragOffsetZ;
          const maxWallX = HALL_HALF_WIDTH - 1.35; // Pad half-width (1.175) + inner knee-wall half (0.175) = flush at wall
          const minZ = Math.min(-10.1, currentHallBackZRef.current + 2.5);
          const maxZ = 9.75; // Flush inside front portal line (z = 12.2)
          const clampedX = Math.max(-maxWallX, Math.min(maxWallX, rawX));
          const clampedZ = Math.max(minZ, Math.min(maxZ, rawZ));

          // 0.25m alignment grid + gentle magnetic snap to walls, gate center (กลางประตู), & row lines
          let snappedX = Math.round(clampedX * 4) / 4;
          if (clampedX <= -maxWallX + 0.18) {
            snappedX = -maxWallX;
          } else if (clampedX >= maxWallX - 0.18) {
            snappedX = maxWallX;
          } else {
            for (const g of GATE_META) {
              if (Math.abs(clampedX - g.centerX) < 0.38) {
                snappedX = g.centerX;
                break;
              }
            }
          }
          snappedX = Math.max(-maxWallX, Math.min(maxWallX, snappedX));

          let snappedZ = Math.round(clampedZ * 4) / 4;
          if (clampedZ <= minZ + 0.18) {
            snappedZ = minZ;
          } else if (clampedZ >= maxZ - 0.18) {
            snappedZ = maxZ;
          } else {
            for (const rz of FIXED_ROW_Z_POSITIONS) {
              if (Math.abs(clampedZ - rz) < 0.35) {
                snappedZ = rz;
                break;
              }
            }
          }
          snappedZ = Math.max(minZ, Math.min(maxZ, snappedZ));

          dragCurrentX = Number(snappedX.toFixed(2));
          dragCurrentZ = Number(snappedZ.toFixed(2));
          grp.position.set(dragCurrentX, 0, dragCurrentZ);
          requestRender();
        }
        return;
      }

      const now = performance.now();
      if (now - lastHoverTs < 50) return;
      lastHoverTs = now;
      const code = getHitSlotCode(e.clientX, e.clientY);
      renderer.domElement.style.cursor = code
        ? moveModeRef.current
          ? "grab"
          : "pointer"
        : "grab";
      setHoveredSlotCode((prev) => (prev === code ? prev : code));
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerCancel);
    renderer.domElement.addEventListener("pointermove", onPointerMove);

    // ResizeObserver for crisp responsive viewport sizing
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 300);
      const h = Math.max(Math.floor(entry.contentRect.height), 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(mount);

    sceneApiRef.current = {
      scene,
      camera,
      controls,
      renderer,
      stacksGroup,
      buildingShellGroup,
      limitPlaneGroup,
      selectableMeshes: [],
      maxAnisotropy,
      requestRender,
      flyTo,
      setHallBackExtentZ,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("change", onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerCancel);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);

      disposeObject3D(staticHallGroup);
      disposeObject3D(dynamicHallFloorGroup);
      disposeObject3D(buildingShellGroup);
      disposeObject3D(stacksGroup);
      disposeObject3D(limitPlaneGroup);
      envTarget.dispose();
      renderer.dispose();
      sceneApiRef.current = null;
    };
  }, []);

  // ============================================================================
  // 3. Rebuild Dynamic Stack Meshes & 1,200 mm Reference Plane on Data / Toggle
  // ============================================================================
  useEffect(() => {
    const api = sceneApiRef.current;
    if (!api) return;

    const { stacksGroup, buildingShellGroup, limitPlaneGroup, maxAnisotropy, requestRender, setHallBackExtentZ } = api;

    // Expand Building 03 floor & back wall smoothly if overflow rows (>= 19 or custom) exist
    const minSlotZ = slots.reduce((minZ, s) => Math.min(minZ, s.z), 0);
    const neededBackZ = minSlotZ < -10 ? Math.min(-12.6, minSlotZ - 3.9) : -12.6;
    setHallBackExtentZ(neededBackZ);

    buildingShellGroup.visible = showBuildingShell;

    // Clear previous stacks & limit plane cleanly
    disposeObject3D(stacksGroup);
    stacksGroup.clear();
    disposeObject3D(limitPlaneGroup);
    limitPlaneGroup.clear();
    api.selectableMeshes = [];

    const q = searchQuery.trim().toUpperCase();

    // Shared procedural textures for steel plates
    const normalSteelSideTex = createSteelSheetSideTexture("#64748b", "#334155", maxAnisotropy);
    const warnSteelSideTex = createSteelSheetSideTexture("#eab308", "#a16207", maxAnisotropy);
    const blockedSteelSideTex = createSteelSheetSideTexture("#fb923c", "#c2410c", maxAnisotropy);
    const overSteelSideTex = createSteelSheetSideTexture("#dc2626", "#7f1d1d", maxAnisotropy);

    const normalTopMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.78,
      roughness: 0.34,
    });
    const normalSideMat = new THREE.MeshStandardMaterial({
      map: normalSteelSideTex,
      metalness: 0.72,
      roughness: 0.4,
    });

    const warnTopMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      emissive: 0x854d0e,
      emissiveIntensity: 0.16,
      metalness: 0.52,
      roughness: 0.38,
    });
    const warnSideMat = new THREE.MeshStandardMaterial({
      map: warnSteelSideTex,
      emissive: 0x854d0e,
      emissiveIntensity: 0.14,
      metalness: 0.48,
      roughness: 0.42,
    });

    // Vivid Industrial Orange for Blocked RM steel items
    const blockedTopMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xc2410c,
      emissiveIntensity: 0.28,
      metalness: 0.38,
      roughness: 0.34,
    });
    const blockedSideMat = new THREE.MeshStandardMaterial({
      map: blockedSteelSideTex,
      emissive: 0xc2410c,
      emissiveIntensity: 0.24,
      metalness: 0.36,
      roughness: 0.38,
    });
    const blockedStackMaterials = [
      blockedSideMat,
      blockedSideMat,
      blockedTopMat,
      blockedTopMat,
      blockedSideMat,
      blockedSideMat,
    ];

    // Vivid Industrial Danger Red for stacks > 1,200 mm (1.20 m)
    const overTopMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.32,
      metalness: 0.42,
      roughness: 0.36,
    });
    const overSideMat = new THREE.MeshStandardMaterial({
      map: overSteelSideTex,
      emissive: 0x991b1b,
      emissiveIntensity: 0.28,
      metalness: 0.4,
      roughness: 0.38,
    });

    const dunnageMat = new THREE.MeshStandardMaterial({
      color: 0x7c5334,
      roughness: 0.88,
      metalness: 0.04,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.82,
      roughness: 0.28,
    });
    const gaugePoleMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.6,
      roughness: 0.4,
    });
    const gaugeRedTickMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });

    const limitHeightWorldY = DUNNAGE_HEIGHT_M + (RM_STACK_HEIGHT_LIMIT_MM / 1000) * verticalScale;

    // 1,200 mm Global Limit Reference Plane (clear red threshold ceiling across all 3 gates)
    if (showLimitPlane) {
      const planeBackZ = neededBackZ + 1.4;
      const planeFrontZ = 6.9;
      const planeDepth = planeFrontZ - planeBackZ;
      const planeCenterZ = (planeFrontZ + planeBackZ) / 2;

      const planeMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const limitPlaneW = HALL_HALF_WIDTH * 2 - 3.2;
      const limitPlane = new THREE.Mesh(new THREE.PlaneGeometry(limitPlaneW, planeDepth), planeMat);
      limitPlane.rotation.x = -Math.PI / 2;
      limitPlane.position.set(0, limitHeightWorldY, planeCenterZ);
      limitPlaneGroup.add(limitPlane);

      // Crisp red laser perimeter frame at 1,200 mm
      const edgesGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(limitPlaneW, 0.02, planeDepth));
      const edgesMat = new THREE.LineBasicMaterial({ color: 0xdc2626 });
      const limitBorder = new THREE.LineSegments(edgesGeo, edgesMat);
      limitBorder.position.set(0, limitHeightWorldY, planeCenterZ);
      limitPlaneGroup.add(limitBorder);
    }

    // Shared geometries
    const padW = 2.35;
    const padD = 4.65;
    const plateW = 1.95;
    const plateD = 3.85;
    const dunnageGeo = new THREE.BoxGeometry(plateW + 0.14, DUNNAGE_HEIGHT_M, 0.18);
    const padGeo = new THREE.PlaneGeometry(padW, padD);
    const labelPlateGeo = new THREE.PlaneGeometry(1.75, 0.44);

    const castShadows = api.renderer.shadowMap.enabled;
    slotGroupsMapRef.current.clear();

    slots.forEach((slot) => {
      const hasStock = slot.items.length > 0;
      const matchesFilter =
        slotFilter === "ALL" ||
        (slotFilter === "OCCUPIED" && hasStock) ||
        (slotFilter === "BLOCKED" && slot.hasBlocked) ||
        (slotFilter === "OVER" && slot.isOverLimit);
      const matchesSearch =
        !q ||
        slot.code.includes(q) ||
        slot.gateCode.includes(q) ||
        slot.items.some(
          (it) =>
            it.batch.toUpperCase().includes(q) ||
            (it.batchHu && it.batchHu.toUpperCase().includes(q)) ||
            it.grade.toUpperCase().includes(q)
        );
      const dimmed = !matchesFilter || !matchesSearch;
      const isSelected = selectedSlotCode === slot.code;
      const isMarkedForDelete = deleteSelectMode && selectedForDelete.includes(slot.code);

      const slotGroup = new THREE.Group();
      slotGroup.position.set(slot.x, 0, slot.z);
      slotGroup.userData.slotCode = slot.code;
      slotGroupsMapRef.current.set(slot.code, slotGroup);

      // 1. Concrete Slot Bay Pad
      const padColor = isMarkedForDelete
        ? 0xbb0000
        : isSelected
        ? 0x0284c7
        : moveMode
        ? 0x087eaf
        : slot.isOverLimit
        ? 0xdc2626
        : slot.hasBlocked
        ? 0xf97316
        : slot.isNearLimit
        ? 0xeab308
        : hasStock
        ? 0x0ea5e9
        : 0x64748b;

      const padMat = new THREE.MeshStandardMaterial({
        color: padColor,
        transparent: true,
        opacity: dimmed
          ? 0.08
          : isMarkedForDelete
          ? 0.44
          : isSelected
          ? 0.34
          : moveMode
          ? 0.24
          : slot.isOverLimit || slot.hasBlocked
          ? 0.26
          : hasStock
          ? 0.18
          : 0.11,
        roughness: 0.8,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const padMesh = new THREE.Mesh(padGeo, padMat);
      padMesh.rotation.x = -Math.PI / 2;
      padMesh.position.y = 0.022;
      slotGroup.add(padMesh);

      // Painted bay outline border
      const padEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(
          new THREE.BoxGeometry(padW, isMarkedForDelete || moveMode ? 0.22 : 0.02, padD)
        ),
        new THREE.LineBasicMaterial({
          color: isMarkedForDelete
            ? 0xbb0000
            : isSelected
            ? 0x0369a1
            : moveMode
            ? 0x087eaf
            : slot.isOverLimit
            ? 0xdc2626
            : slot.hasBlocked
            ? 0xea580c
            : slot.isNearLimit
            ? 0xca8a04
            : hasStock
            ? 0x0284c7
            : 0x94a3b8,
          transparent: dimmed,
          opacity: dimmed ? 0.25 : 1,
        })
      );
      padEdges.position.y = isMarkedForDelete || moveMode ? 0.12 : 0.025;
      slotGroup.add(padEdges);

      // 2. Floor Stencil Slot Code Plate (FAC03/3-01)
      const labelStatus: "empty" | "normal" | "warn" | "blocked" | "over" = slot.isOverLimit
        ? "over"
        : slot.hasBlocked
        ? "blocked"
        : slot.isNearLimit
        ? "warn"
        : hasStock
        ? "normal"
        : "empty";
      const labelTex = createFloorSlotLabelTexture(slot.code, labelStatus, maxAnisotropy);
      const labelMat = new THREE.MeshBasicMaterial({
        map: labelTex,
        transparent: dimmed,
        opacity: dimmed ? 0.28 : 1,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const labelPlate = new THREE.Mesh(labelPlateGeo, labelMat);
      labelPlate.rotation.x = -Math.PI / 2;
      labelPlate.position.set(0, 0.032, padD / 2 - 0.34);
      slotGroup.add(labelPlate);

      // 3. 3 Timber Dunnage Sleepers sitting flush on floor (y = 0..0.12)
      [-1.4, 0, 1.4].forEach((dz) => {
        const sleeper = new THREE.Mesh(dunnageGeo, dunnageMat);
        sleeper.position.set(0, DUNNAGE_HEIGHT_M / 2, dz - 0.16);
        sleeper.castShadow = castShadows;
        sleeper.receiveShadow = true;
        slotGroup.add(sleeper);
      });

      // 4. Steel Sheet Stack Geometry (Proportional to exact millimeter height)
      let visualStackHeight = 0;
      if (hasStock && !dimmed) {
        visualStackHeight = Math.max(
          0.16,
          (slot.totalHeightMm / 1000) * verticalScale
        );

        const topMat = slot.isOverLimit
          ? overTopMat
          : slot.isNearLimit
          ? warnTopMat
          : normalTopMat;
        const sideMat = slot.isOverLimit
          ? overSideMat
          : slot.isNearLimit
          ? warnSideMat
          : normalSideMat;

        const stackMaterials = [sideMat, sideMat, topMat, topMat, sideMat, sideMat];

        // Render stacked layers (up to 6 distinct sub-packs if multiple batches exist in this slot)
        const visibleTiers = slot.items.slice(0, 6);
        const totalTierMm = visibleTiers.reduce((a, b) => a + Math.max(b.heightMm, 1), 0);
        let cursorY = DUNNAGE_HEIGHT_M;

        visibleTiers.forEach((tier, tIdx) => {
          const frac = Math.max(tier.heightMm, 1) / totalTierMm;
          const tierH = Math.max(0.04, visualStackHeight * frac);
          // Subtle physical stagger between stacked packs for industrial realism
          const wJitter = 1 - tIdx * 0.014;
          const dJitter = 1 - tIdx * 0.01;
          const tierGeo = new THREE.BoxGeometry(plateW * wJitter, tierH, plateD * dJitter);
          const tierMaterials = tier.isBlocked ? blockedStackMaterials : stackMaterials;
          const tierMesh = new THREE.Mesh(tierGeo, tierMaterials);
          tierMesh.position.set(0, cursorY + tierH / 2, -0.16);
          tierMesh.castShadow = castShadows;
          tierMesh.receiveShadow = true;
          slotGroup.add(tierMesh);
          cursorY += tierH;
        });

        // Steel Strapping Bands wrapping the pack
        [-1.05, 1.05].forEach((sz) => {
          const strap = new THREE.Mesh(
            new THREE.BoxGeometry(plateW + 0.04, visualStackHeight + 0.025, 0.06),
            strapMat
          );
          strap.position.set(0, DUNNAGE_HEIGHT_M + visualStackHeight / 2, sz - 0.16);
          slotGroup.add(strap);
        });

        // High-visibility outline wireframe if Selected, Over 1,200 mm, or Blocked
        if (slot.isOverLimit || slot.hasBlocked || isSelected) {
          const highlightEdges = new THREE.LineSegments(
            new THREE.EdgesGeometry(
              new THREE.BoxGeometry(plateW + 0.06, visualStackHeight + 0.04, plateD + 0.06)
            ),
            new THREE.LineBasicMaterial({
              color: slot.isOverLimit
                ? 0xfef2f2
                : isSelected
                ? 0x38bdf8
                : 0xfdba74,
            })
          );
          highlightEdges.position.set(0, DUNNAGE_HEIGHT_M + visualStackHeight / 2, -0.16);
          slotGroup.add(highlightEdges);
        }

        // Corner Millimeter Height Gauge Rod with 1,200 mm Red Limit Marker
        const rodHeight = Math.max(limitHeightWorldY + 0.35, DUNNAGE_HEIGHT_M + visualStackHeight + 0.25);
        const rod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, rodHeight, 8),
          gaugePoleMat
        );
        rod.position.set(plateW / 2 + 0.12, rodHeight / 2, plateD / 2 - 0.25);
        slotGroup.add(rod);

        // Red 1,200 mm tick collar on the gauge rod
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.18), gaugeRedTickMat);
        tick.position.set(plateW / 2 + 0.12, limitHeightWorldY, plateD / 2 - 0.25);
        slotGroup.add(tick);

        // Crisp Floating Millimeter Readout Sprite above the stack
        const badgeTex = createHeightBadgeSpriteTexture(
          slot.code,
          slot.totalHeightMm,
          slot.isOverLimit,
          slot.isNearLimit,
          isThai,
          slot.totalQty,
          slot.items.length,
          slot.hasBlocked
        );
        const badgeMat = new THREE.SpriteMaterial({
          map: badgeTex,
          transparent: true,
          depthTest: false,
        });
        const badgeSprite = new THREE.Sprite(badgeMat);
        badgeSprite.scale.set(2.45, 0.82, 1);
        badgeSprite.position.set(0, DUNNAGE_HEIGHT_M + visualStackHeight + 0.68, -0.16);
        badgeSprite.renderOrder = 20;
        slotGroup.add(badgeSprite);
      }

      // 5. Simplified Invisible Raycast Proxy Collision Box (Fast, zero lag)
      const hitHeight = Math.max(0.55, DUNNAGE_HEIGHT_M + visualStackHeight + 0.2);
      const hitProxy = new THREE.Mesh(
        new THREE.BoxGeometry(padW, hitHeight, padD),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitProxy.position.set(0, hitHeight / 2, 0);
      hitProxy.userData.slotCode = slot.code;
      slotGroup.add(hitProxy);
      api.selectableMeshes.push(hitProxy);

      stacksGroup.add(slotGroup);
    });

    requestRender();
  }, [
    slots,
    verticalScale,
    showLimitPlane,
    showBuildingShell,
    slotFilter,
    searchQuery,
    selectedSlotCode,
    deleteSelectMode,
    selectedForDelete,
    moveMode,
    isThai,
  ]);

  // ============================================================================
  // 4. Camera Presets & Search Fly-To Actions
  // ============================================================================
  const handleSelectCameraPreset = (preset: "ALL" | 1 | 2 | 3 | "TOP") => {
    setActiveGateFocus(preset);
    const api = sceneApiRef.current;
    if (!api) return;
    if (preset === "ALL") {
      api.flyTo(new THREE.Vector3(0, 34, 52), new THREE.Vector3(0, 0.8, 0.5));
    } else if (preset === "TOP") {
      api.flyTo(new THREE.Vector3(0, 62, 8), new THREE.Vector3(0, 0, 0.5));
    } else {
      const gateInfo = GATE_META[preset - 1];
      const camY = gateInfo.colsPerRow > 6 ? 20.5 : 14.5;
      const camZ = gateInfo.colsPerRow > 6 ? 31.0 : 22.5;
      api.flyTo(
        new THREE.Vector3(gateInfo.centerX, camY, camZ),
        new THREE.Vector3(gateInfo.centerX, 0.8, 0.6)
      );
    }
  };

  const handleQuickJumpSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toUpperCase();
    if (!q) return;
    const exactCodeMatch = slots.find((s) => s.code === q);
    const matchingSlots = exactCodeMatch
      ? [exactCodeMatch]
      : slots.filter(
          (s) =>
            s.code.includes(q) ||
            s.items.some(
              (it) =>
                it.batch.toUpperCase().includes(q) ||
                (it.batchHu && it.batchHu.toUpperCase().includes(q))
            )
        );
    if (matchingSlots.length > 0 && sceneApiRef.current) {
      const currentIdx = matchingSlots.findIndex((s) => s.code === selectedSlotCode);
      const nextSlot =
        currentIdx >= 0
          ? matchingSlots[(currentIdx + 1) % matchingSlots.length]
          : matchingSlots[0];
      setSelectedSlotCode(nextSlot.code);
      sceneApiRef.current.flyTo(
        new THREE.Vector3(nextSlot.x + 5.2, 6.4, nextSlot.z + 8.6),
        new THREE.Vector3(nextSlot.x, 0.9, nextSlot.z)
      );
    } else {
      showToast(
        isThai ? `ไม่พบกองหรือ Batch "${q}" ในอาคาร 03` : `No stack or batch matching "${q}"`,
        "warning"
      );
    }
  };

  const handleAssignStockToSelectedSlot = async () => {
    if (!selectedSlot || !relocateRecordId || !onRelocateToSlot) return;
    setIsRelocating(true);
    try {
      await onRelocateToSlot(relocateRecordId, selectedSlot.code);
      setRelocateRecordId("");
    } finally {
      setIsRelocating(false);
    }
  };

  const handleOpenAddSlotModal = () => {
    const defaultGate: 1 | 2 | 3 =
      activeGateFocus === 1 || activeGateFocus === 2 || activeGateFocus === 3
        ? activeGateFocus
        : 1;
    setAddSlotGate(defaultGate);
    setAddSlotFreeInput("");
    setIsAddSlotOpen(true);
  };

  const handleSelectAddSlotGate = (gate: 1 | 2 | 3) => {
    setAddSlotGate(gate);
  };

  const handleAppendQuickLabel = (label: string) => {
    const existingTokens = addSlotFreeInput
      .split(/[\s,;]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);
    if (!existingTokens.includes(label.toUpperCase())) {
      setAddSlotFreeInput((prev) =>
        prev.trim() ? `${prev.trim()}, ${label}` : label
      );
    }
  };

  const { pendingNewSlotCodes, duplicateSlotCodes } = useMemo(() => {
    const existingSet = new Set(slots.map((s) => s.code));
    const tokens = addSlotFreeInput
      .split(/[\s,;\n]+/)
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);

    const newCodes: string[] = [];
    const dupCodes: string[] = [];
    const seen = new Set<string>();

    tokens.forEach((rawToken) => {
      let canonical: string | null = null;
      const fullParsed = parseFac03StackLocation(rawToken);
      if (fullParsed) {
        canonical = fullParsed.canonical;
      } else {
        const cleanSuffix = rawToken.replace(/[^A-Z0-9]/g, "");
        if (cleanSuffix.length >= 1 && cleanSuffix.length <= 8) {
          if (/^\d+$/.test(cleanSuffix)) {
            const num = parseInt(cleanSuffix, 10);
            if (Number.isFinite(num) && num >= 1) {
              const padded = num < 10 ? String(num).padStart(2, "0") : String(num);
              canonical = `FAC03/${addSlotGate}-${padded}`;
            }
          } else {
            canonical = `FAC03/${addSlotGate}-${cleanSuffix}`;
          }
        }
      }

      if (!canonical || seen.has(canonical)) return;
      seen.add(canonical);
      if (existingSet.has(canonical)) {
        dupCodes.push(canonical);
      } else {
        newCodes.push(canonical);
      }
    });

    return { pendingNewSlotCodes: newCodes, duplicateSlotCodes: dupCodes };
  }, [addSlotGate, addSlotFreeInput, slots]);

  const handleConfirmAddEmptySlots = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddEmptySlots) return;
    if (pendingNewSlotCodes.length === 0) {
      showToast(
        isThai
          ? "กรุณาระบุเลขหรือรหัสกองใหม่ที่ยังไม่มีในผัง (เช่น 15, 22, A1)"
          : "Enter new stack number(s) or code(s) not already on the map",
        "warning"
      );
      return;
    }
    setIsSavingSlot(true);
    try {
      await onAddEmptySlots(pendingNewSlotCodes);
      const firstCode = pendingNewSlotCodes[0];
      const parsedFirst = parseFac03StackLocation(firstCode);
      setIsAddSlotOpen(false);
      setAddSlotFreeInput("");
      setSlotFilter("ALL");
      setSelectedSlotCode(firstCode);
      if (parsedFirst && sceneApiRef.current) {
        const gateInfo = GATE_META[parsedFirst.gate - 1];
        const camY = gateInfo.colsPerRow > 6 ? 20.5 : 14.5;
        const camZ = gateInfo.colsPerRow > 6 ? 31.0 : 22.5;
        sceneApiRef.current.flyTo(
          new THREE.Vector3(gateInfo.centerX, camY, camZ),
          new THREE.Vector3(gateInfo.centerX, 0.8, 0.6)
        );
      }
    } finally {
      setIsSavingSlot(false);
    }
  };

  const handleRemoveSelectedEmptySlot = async () => {
    if (!selectedSlot || !onRemoveEmptySlots || selectedSlot.items.length > 0) return;
    setIsRemovingSlot(true);
    try {
      const code = selectedSlot.code;
      await onRemoveEmptySlots([code]);
      setSelectedSlotCode(null);
    } finally {
      setIsRemovingSlot(false);
    }
  };

  const handleBulkRemoveSelectedSlots = async () => {
    if (!onRemoveEmptySlots || selectedForDelete.length === 0) return;
    setIsRemovingSlot(true);
    try {
      const targets = [...selectedForDelete];
      await onRemoveEmptySlots(targets);
      setSelectedForDelete([]);
      setDeleteSelectMode(false);
      if (selectedSlotCode && targets.includes(selectedSlotCode)) {
        setSelectedSlotCode(null);
      }
    } finally {
      setIsRemovingSlot(false);
    }
  };

  return (
    <div className="relative flex-1 min-h-[480px] w-full rounded-[6px] overflow-hidden border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#e8eef5]">
      {/* Dedicated Isolated WebGL Canvas Mount */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Graceful WebGL Fallback */}
      {webglError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#f5f7f9] dark:bg-[#0f172a] text-[#1d2d3e] dark:text-white p-6 text-center">
          <Building2 size={36} className="text-[#087eaf] dark:text-[#38bdf8] mb-3" />
          <p className="text-[15px] font-bold">{webglError}</p>
        </div>
      )}

      {/* Collapsed Left-Edge Sidebar Handle (when Details Card & 3D Controls are tucked away) */}
      {sidebarCollapsed && (
        <div className="pointer-events-none absolute top-3 left-0 z-20 flex flex-col items-start gap-2">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-r-[6px] border border-l-0 border-[#b9c9d2] dark:border-[#1e3a5f] bg-white/95 dark:bg-[#111e38]/95 px-2 py-1.5 sm:px-2.5 sm:py-2 text-[11px] font-bold text-[#075985] dark:text-[#38bdf8] shadow-[0_2px_8px_rgba(15,23,42,0.14)] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] hover:border-[#087eaf] cursor-pointer transition-colors"
            title={
              isThai
                ? "เปิดแถบควบคุม 3D (H)"
                : "Show 3D Controls (H)"
            }
          >
            <PanelLeftOpen size={13} className="shrink-0" />
            <span>{isThai ? "ควบคุม 3D" : "3D Controls"}</span>
            <span className="ml-0.5 font-mono text-[10px] text-[#556b82] dark:text-slate-300 tabular-nums">
              {stats.occupiedSlots}/{stats.totalSlots}
            </span>
            {stats.overLimitSlots > 0 && (
              <span className="ml-0.5 inline-block w-2 h-2 rounded-full bg-[#bb0000] shrink-0" />
            )}
          </button>

          {hoveredSlot && hoveredSlot.code !== selectedSlotCode && (
            <div className="ml-3 rounded-[4px] bg-white dark:bg-[#111e38] border border-[#b9c9d2] dark:border-[#1e3a5f] px-3 py-1.5 text-[11px] text-[#1d2d3e] dark:text-slate-100 font-mono tabular-nums shadow-sm">
              <span className="font-bold text-[#087eaf] dark:text-[#38bdf8]">
                {hoveredSlot.code}
              </span>
              <span className="mx-1.5 text-[#b9c9d2] dark:text-slate-500">|</span>
              <span
                className={
                  hoveredSlot.isOverLimit
                    ? "text-[#bb0000] dark:text-red-400 font-bold"
                    : "text-[#1d2d3e] dark:text-white font-semibold"
                }
              >
                {hoveredSlot.totalHeightMm.toLocaleString(undefined, {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 2,
                })}{" "}
                {isThai ? "มม." : "mm"}
              </span>
              <span className="mx-1.5 text-[#b9c9d2] dark:text-slate-500">|</span>
              <span className="text-[#556b82] dark:text-slate-300">
                {hoveredSlot.items.length} {isThai ? "รายการ" : "items"}
              </span>
              {hoveredSlot.hasBlocked && (
                <>
                  <span className="mx-1.5 text-[#b9c9d2] dark:text-slate-500">|</span>
                  <span className="font-bold text-[#ea580c] dark:text-orange-400">
                    BLOCK ({hoveredSlot.blockedCount})
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-Left Collapsible Sidebar: Details Card + 4-Column 3D Control Box + Hover Readout */}
      <div
        aria-hidden={sidebarCollapsed}
        className={`pointer-events-none absolute top-3 left-3 z-10 flex flex-col gap-1.5 w-[min(308px,calc(100%-24px))] max-h-[calc(100%-24px)] overflow-y-auto pr-0.5 transition-all duration-200 ease-out ${
          sidebarCollapsed
            ? "-translate-x-[calc(100%+20px)] opacity-0"
            : "translate-x-0 opacity-100"
        }`}
      >
        {/* 1. Card รายละเอียด (Object Status Details Card) */}
        <div
          className={`${
            sidebarCollapsed ? "pointer-events-none" : "pointer-events-auto"
          } rounded-[6px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] text-[#1d2d3e] dark:text-slate-100 shadow-[0_2px_6px_rgba(15,23,42,0.08)] overflow-hidden shrink-0`}
        >
          {/* Card Header */}
          <div className="px-3 py-2 bg-[#f5f7f9] dark:bg-[#0b1528] border-b border-[#e5eaee] dark:border-[#1e3a5f]">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12px] font-bold tracking-tight text-[#1d2d3e] dark:text-white leading-snug">
                {isThai ? "อาคาร 03 (FAC03)" : "Building 03 (FAC03)"}
              </div>
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                className="inline-flex items-center gap-1 h-[22px] px-1.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[10px] font-semibold text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:hover:bg-[#152b4f] cursor-pointer transition-colors shrink-0"
                title={
                  isThai
                    ? "ยุบซ่อน Card รายละเอียดและแถบควบคุมเข้าด้านข้าง (H)"
                    : "Collapse Details & 3D Controls to left side (H)"
                }
              >
                <PanelLeftClose size={11} className="shrink-0" />
                <span className="sm:hidden">{isThai ? "หุบ" : "Hide"}</span>
                <span className="hidden sm:inline">{isThai ? "ยุบซ่อน" : "Hide"}</span>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 mt-0.5">
              <div className="text-[11px] text-[#556b82] dark:text-slate-300 leading-tight">
                {isThai ? "Layout 3D เหล็กแผ่น RM" : "RM Sheet 3D Layout"}
              </div>
              <div className="text-[10px] font-mono font-semibold text-[#087eaf] dark:text-[#38bdf8] tabular-nums shrink-0">
                {isThai ? "เกณฑ์ ≤ 1,200 มม." : "Max 1,200 mm"}
              </div>
            </div>
          </div>

          {/* Vertical Metrics List */}
          <div className="px-3 py-2 flex flex-col gap-1 text-[11px] text-[#556b82] dark:text-slate-300">
            <div className="flex items-center justify-between gap-2">
              <span>{isThai ? "กองมีสต๊อก" : "Occupied"}</span>
              <strong className="font-mono tabular-nums text-[#1d2d3e] dark:text-white">
                {stats.occupiedSlots}/{stats.totalSlots}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>{isThai ? "น้ำหนักรวม" : "Weight"}</span>
              <strong className="font-mono tabular-nums text-[#107e3e] dark:text-emerald-400">
                {stats.totalWeightKg.toLocaleString()} KG
              </strong>
            </div>
            <div
              className={`flex items-center justify-between gap-2 ${
                stats.blockedSlots > 0 ? "text-[#ea580c] dark:text-orange-400 font-semibold" : ""
              }`}
            >
              <span>{isThai ? "สินค้า Block" : "Blocked"}</span>
              <strong
                className={`font-mono tabular-nums ${
                  stats.blockedSlots > 0
                    ? "text-[#ea580c] dark:text-orange-400"
                    : "text-[#1d2d3e] dark:text-white"
                }`}
              >
                {stats.blockedSlots} {isThai ? "กอง" : "stacks"}
              </strong>
            </div>
            <div
              className={`flex items-center justify-between gap-2 ${
                stats.overLimitSlots > 0 ? "text-[#bb0000] dark:text-red-400 font-semibold" : ""
              }`}
            >
              <span>{isThai ? "เกิน 1,200 มม." : "> 1,200 mm"}</span>
              <strong
                className={`font-mono tabular-nums ${
                  stats.overLimitSlots > 0
                    ? "text-[#bb0000] dark:text-red-400"
                    : "text-[#1d2d3e] dark:text-white"
                }`}
              >
                {stats.overLimitSlots} {isThai ? "กอง" : "stacks"}
              </strong>
            </div>
            {unmappedCount > 0 && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowUnmappedList((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 text-[#b45309] dark:text-amber-300 font-semibold hover:underline cursor-pointer"
                  title={
                    isThai
                      ? "คลิกดูรายการที่ Location อยู่นอกรูปแบบอาคาร 03 (FAC03/1-01..)"
                      : "Click to view items whose location is outside Building 03 (FAC03/1-01..)"
                  }
                >
                  <span className="inline-flex items-center gap-1">
                    <span>{isThai ? "นอก FAC03" : "Outside FAC03"}</span>
                    {showUnmappedList ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                  </span>
                  <strong className="font-mono tabular-nums">
                    {unmappedCount} {isThai ? "รายการ" : "items"}
                  </strong>
                </button>
                {showUnmappedList && (
                  <div className="mt-1.5 rounded-[4px] border border-amber-200 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 p-1.5 max-h-[120px] overflow-y-auto space-y-1">
                    <div className="text-[9.5px] leading-tight text-amber-800 dark:text-amber-200">
                      {isThai
                        ? "รายการเหล่านี้ไม่ได้ระบุเป็น FAC03/1-01, /2-01, /3-01 จึงไม่แสดงในอาคาร 03 (คลิกกองว่างเพื่อย้ายลงได้):"
                        : "Not formatted as FAC03/1-01, /2-01, /3-01 (click any slot to relocate):"}
                    </div>
                    {unmappedItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-1.5 text-[10px] font-mono border-t border-amber-200/70 dark:border-amber-800/50 pt-0.5"
                      >
                        <span className="truncate font-semibold text-[#1d2d3e] dark:text-slate-100">
                          {item.kind === "bundle" ? `HU ${item.code}` : item.code}
                        </span>
                        <span className="shrink-0 text-amber-800 dark:text-amber-300">
                          {item.location}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Vertical SAP Fiori Semantic Legend */}
          <div className="px-3 py-1.5 border-t border-[#e5eaee] dark:border-[#1e3a5f] flex flex-col gap-1 text-[11px] text-[#556b82] dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#64748b] border border-[#475569]/40 shrink-0" />
              <span>{isThai ? "ปกติ (< 960 มม.)" : "Normal (< 960 mm)"}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#eab308] shrink-0" />
              <span>{isThai ? "ใกล้เกณฑ์ (960–1,200 มม.)" : "Near (960–1,200 mm)"}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#ea580c] dark:text-orange-400 font-semibold">
              <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#f97316] shrink-0" />
              <span>{isThai ? "สินค้า Block (สีส้ม)" : "Blocked Stock (Orange)"}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#bb0000] dark:text-red-400 font-semibold">
              <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#bb0000] shrink-0" />
              <span>{isThai ? "เกิน 1,200 มม. (สีแดง)" : "Over 1,200 mm (Red)"}</span>
            </span>
          </div>
        </div>

        {/* 2. Vertical 4-Column SAP Fiori 3D Control Box (Directly below Details Card) */}
        <div
          className={`${
            sidebarCollapsed ? "pointer-events-none" : "pointer-events-auto"
          } rounded-[6px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] text-[#1d2d3e] dark:text-slate-100 shadow-[0_2px_6px_rgba(15,23,42,0.08)] overflow-hidden shrink-0`}
        >
          {/* Control Box Header with Collapse Toggle */}
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className={`w-full px-3 py-1.5 bg-[#f5f7f9] dark:bg-[#0b1528] ${
              dockCollapsed ? "" : "border-b border-[#e5eaee] dark:border-[#1e3a5f]"
            } flex items-center justify-between gap-2 text-[11px] font-bold text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] cursor-pointer transition-colors`}
          >
            <span>{isThai ? "ควบคุม 3D" : "3D Controls"}</span>
            {dockCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>

          {!dockCollapsed && (
            <div className="p-2 grid grid-cols-4 gap-1 text-[11px]">
              {/* Col 1: Gate / Camera Preset Dropdown */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <label className="text-[10px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                  {isThai ? "มุมมอง" : "View"}
                </label>
                <select
                  value={String(activeGateFocus)}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "ALL" || val === "TOP") {
                      handleSelectCameraPreset(val);
                    } else {
                      handleSelectCameraPreset(Number(val) as 1 | 2 | 3);
                    }
                  }}
                  aria-label={isThai ? "เลือกมุมมองประตู" : "Select camera gate view"}
                  className="h-[26px] w-full px-1 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] text-[11px] font-semibold text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-[#087eaf] cursor-pointer"
                >
                  <option value="ALL">{isThai ? "ภาพรวม" : "All"}</option>
                  <option value="1">FAC03/1 (6×2)</option>
                  <option value="2">FAC03/2 (11×2)</option>
                  <option value="3">FAC03/3 (11×2)</option>
                  <option value="TOP">{isThai ? "มุมบน" : "Top"}</option>
                </select>
              </div>

              {/* Col 2: Height Scale Dropdown */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <label className="text-[10px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                  {isThai ? "มิติสูง" : "Scale"}
                </label>
                <select
                  value={String(verticalScale)}
                  onChange={(e) =>
                    setVerticalScale(Number(e.target.value) as 1 | 1.5 | 2)
                  }
                  aria-label={isThai ? "เลือกมิติความสูง" : "Select vertical height scale"}
                  className="h-[26px] w-full px-1 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] text-[11px] font-mono font-semibold text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-[#087eaf] cursor-pointer"
                >
                  <option value="1">1×</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                </select>
              </div>

              {/* Col 3: Stack Filter Dropdown */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <label className="text-[10px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                  {isThai ? "กรองกอง" : "Filter"}
                </label>
                <select
                  value={slotFilter}
                  onChange={(e) =>
                    setSlotFilter(e.target.value as "ALL" | "OCCUPIED" | "BLOCKED" | "OVER")
                  }
                  aria-label={isThai ? "กรองสถานะกองเหล็ก" : "Filter stack status"}
                  className="h-[26px] w-full px-1 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] text-[11px] font-semibold text-[#1d2d3e] dark:text-slate-100 focus:outline-none focus:border-[#087eaf] cursor-pointer"
                >
                  <option value="ALL">{isThai ? "ทุกกอง" : "All"}</option>
                  <option value="OCCUPIED">{isThai ? "มีสต๊อก" : "Stock"}</option>
                  <option value="BLOCKED">{isThai ? "Block" : "Blocked"}</option>
                  <option value="OVER">{isThai ? ">1,200" : ">1,200"}</option>
                </select>
              </div>

              {/* Col 4: Reset Camera Button */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[10px] font-semibold text-[#556b82] dark:text-slate-400 truncate">
                  {isThai ? "มุมกล้อง" : "Camera"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSlotFilter("ALL");
                    setSelectedSlotCode(null);
                    handleSelectCameraPreset("ALL");
                  }}
                  className="h-[26px] w-full px-1 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[11px] font-semibold text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  title={isThai ? "รีเซ็ตมุมกล้อง" : "Reset camera"}
                >
                  <RotateCcw size={11} className="shrink-0" />
                  <span className="truncate">{isThai ? "รีเซ็ต" : "Reset"}</span>
                </button>
              </div>

              {/* Row 2 (4 Columns): Stack Management & Display Toggles */}
              {onAddEmptySlots && (
                <button
                  type="button"
                  onClick={handleOpenAddSlotModal}
                  className="h-[26px] px-1 rounded-[4px] border border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0d6933] hover:border-[#0d6933] !text-[10.5px] font-semibold leading-none inline-flex items-center justify-center gap-1 transition-colors cursor-pointer min-w-0"
                  title={isThai ? "เพิ่มกองเหล็กอิสระในอาคาร 03" : "Add steel stack slot freely"}
                >
                  <Plus size={11} className="shrink-0" />
                  <span className="truncate">{isThai ? "เพิ่มกอง" : "Add"}</span>
                </button>
              )}

              {onUpdateSlotCoord && (
                <button
                  type="button"
                  onClick={() => {
                    setMoveMode((v) => {
                      const next = !v;
                      if (next) {
                        setDeleteSelectMode(false);
                        setSelectedForDelete([]);
                        setSelectedSlotCode(null);
                      }
                      return next;
                    });
                  }}
                  className={`h-[26px] px-1 rounded-[4px] border !text-[10.5px] font-semibold leading-none inline-flex items-center justify-center gap-1 transition-colors cursor-pointer min-w-0 ${
                    moveMode
                      ? "border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985]"
                      : "border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf]"
                  }`}
                  title={
                    isThai
                      ? "เปิดโหมดลากย้ายตำแหน่งกองบนผัง 3D"
                      : "Drag stacks on the 3D map to reposition"
                  }
                >
                  <Move size={11} className="shrink-0" />
                  <span className="truncate">{isThai ? "ย้ายกอง" : "Move"}</span>
                </button>
              )}

              {onRemoveEmptySlots && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteSelectMode((v) => {
                      const next = !v;
                      if (next) setMoveMode(false);
                      return next;
                    });
                    setSelectedForDelete([]);
                  }}
                  className={`h-[26px] px-1 rounded-[4px] border !text-[10.5px] font-semibold leading-none inline-flex items-center justify-center gap-1 transition-colors cursor-pointer min-w-0 ${
                    deleteSelectMode
                      ? "border-[#bb0000] bg-[#bb0000] text-white hover:bg-[#991b1b]"
                      : "border-[#fca5a5] dark:border-[#7f1d1d] bg-white dark:bg-[#0d1b33] text-[#bb0000] dark:text-[#fca5a5] hover:bg-[#fee2e2] hover:border-[#ef4444]"
                  }`}
                  title={
                    isThai
                      ? "เปิดโหมดคลิกเลือกลบกองบนผัง 3D ได้อิสระ"
                      : "Click stacks on 3D map to select and delete"
                  }
                >
                  <Trash2 size={11} className="shrink-0" />
                  <span className="truncate">{isThai ? "ลบกอง" : "Delete"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowLimitPlane((v) => !v)}
                className={`h-[26px] px-1 rounded-[4px] border !text-[10.5px] font-semibold leading-none inline-flex items-center justify-center gap-1 cursor-pointer transition-colors min-w-0 ${
                  showLimitPlane
                    ? "border-[#bb0000] bg-[#bb0000] text-white hover:bg-[#991b1b]"
                    : "border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf]"
                }`}
                title={isThai ? "เปิด/ปิดระนาบเกณฑ์ความสูง 1,200 มม." : "Toggle 1,200 mm limit plane"}
              >
                <Layers size={11} className="shrink-0" />
                <span className="truncate">1,200</span>
              </button>

              {/* Row 3 (4 Columns): Shell Toggle (1 col) + Quick Jump Search (3 cols) */}
              <button
                type="button"
                onClick={() => setShowBuildingShell((v) => !v)}
                className={`h-[26px] px-1 rounded-[4px] border !text-[10.5px] font-semibold leading-none inline-flex items-center justify-center gap-1 cursor-pointer transition-colors min-w-0 ${
                  showBuildingShell
                    ? "border-[#087eaf] bg-[#edf7fb] dark:bg-[#152b4f] text-[#075985] dark:text-[#38bdf8]"
                    : "border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#556b82] dark:text-slate-300 hover:bg-[#edf7fb] hover:border-[#087eaf]"
                }`}
                title={isThai ? "แสดง/ซ่อนผนังและโครงสร้างอาคาร 03" : "Toggle Building 03 walls & structure"}
              >
                {showBuildingShell ? (
                  <Eye size={11} className="shrink-0" />
                ) : (
                  <EyeOff size={11} className="shrink-0" />
                )}
                <span className="truncate">{isThai ? "โครง" : "Shell"}</span>
              </button>

              <form onSubmit={handleQuickJumpSearch} className="col-span-3 relative min-w-0">
                <Search
                  size={11}
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[#556b82] dark:text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isThai ? "ค้นหา FAC03/3-01 / Batch" : "Find FAC03/3-01 / Batch"}
                  className="h-[26px] w-full pl-6 pr-2 rounded-[4px] bg-white dark:bg-[#041029] border border-[#b9c9d2] dark:border-[#1e3a5f] !text-[11px] font-mono text-[#1d2d3e] dark:text-slate-100 placeholder-[#7a8b9e] focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8] transition-colors"
                />
              </form>
            </div>
          )}
        </div>

        {/* Quiet SAP Fiori Hover Readout */}
        {hoveredSlot && hoveredSlot.code !== selectedSlotCode && (
          <div className="rounded-[4px] bg-white dark:bg-[#111e38] border border-[#b9c9d2] dark:border-[#1e3a5f] px-3 py-1.5 text-[11px] text-[#1d2d3e] dark:text-slate-100 font-mono tabular-nums self-start shadow-sm shrink-0">
            <span className="font-bold text-[#087eaf] dark:text-[#38bdf8]">
              {hoveredSlot.code}
            </span>
            <span className="mx-1.5 text-[#b9c9d2] dark:text-slate-500">|</span>
            <span
              className={
                hoveredSlot.isOverLimit
                  ? "text-[#bb0000] dark:text-red-400 font-bold"
                  : "text-[#1d2d3e] dark:text-white font-semibold"
              }
            >
              {hoveredSlot.totalHeightMm.toLocaleString(undefined, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 2,
              })}{" "}
              {isThai ? "มม." : "mm"}
            </span>
            <span className="mx-1.5 text-[#b9c9d2] dark:text-slate-500">|</span>
            <span className="text-[#556b82] dark:text-slate-300">
              {hoveredSlot.items.length} {isThai ? "รายการ" : "items"}
            </span>
            {hoveredSlot.hasBlocked && (
              <>
                <span className="mx-1.5 text-[#b9c9d2] dark:text-slate-500">|</span>
                <span className="font-bold text-[#ea580c] dark:text-orange-400">
                  BLOCK ({hoveredSlot.blockedCount})
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Selected Stack Inspector Drawer (SAP Fiori Side Panel) */}
      {selectedSlot && (
        <div className="absolute top-3 right-3 z-20 w-[min(360px,calc(100%-24px))] max-h-[calc(100%-108px)] flex flex-col rounded-[6px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] shadow-[0_4px_14px_rgba(15,23,42,0.12)] overflow-hidden">
          <div
            className={`px-3 py-2 flex items-center justify-between gap-2 border-b ${
              selectedSlot.isOverLimit
                ? "bg-[#fef2f2] dark:bg-red-950/60 border-[#fecaca] dark:border-red-900"
                : selectedSlot.hasBlocked
                ? "bg-[#fff7ed] dark:bg-orange-950/50 border-[#fed7aa] dark:border-orange-900"
                : "bg-[#f5f7f9] dark:bg-[#0b1528] border-[#e5eaee] dark:border-[#1e3a5f]"
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <MapPin
                  size={14}
                  className={
                    selectedSlot.isOverLimit
                      ? "text-[#bb0000] shrink-0"
                      : selectedSlot.hasBlocked
                      ? "text-[#ea580c] dark:text-orange-400 shrink-0"
                      : "text-[#087eaf] dark:text-[#38bdf8] shrink-0"
                  }
                />
                <span className="font-mono text-[13.5px] font-bold text-[#1d2d3e] dark:text-white truncate">
                  {selectedSlot.code}
                </span>
                {selectedSlot.hasBlocked && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-[#f97316] text-white text-[9.5px] font-bold leading-none shrink-0">
                    BLOCK ({selectedSlot.blockedCount})
                  </span>
                )}
              </div>
              <p className="text-[10.5px] text-[#556b82] dark:text-slate-300 m-0 mt-0.5">
                {isThai
                  ? `อาคาร 03 ประตู ${selectedSlot.gate} · กอง ${selectedSlot.stackLabel}`
                  : `Building 03 Gate ${selectedSlot.gate} · Stack ${selectedSlot.stackLabel}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSlotCode(null)}
              className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf] cursor-pointer shrink-0 transition-colors"
              aria-label={isThai ? "ปิดรายละเอียดกอง" : "Close stack details"}
            >
              <X size={13} />
            </button>
          </div>

          {/* Millimeter Height Gauge Bar */}
          <div className="px-3 py-2 border-b border-[#e5eaee] dark:border-[#1e3a5f] space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#556b82] dark:text-slate-300 flex items-center gap-1">
                <Ruler size={12} className="text-[#087eaf] dark:text-[#38bdf8]" />
                <span>{isThai ? "ความสูงกองปัจจุบัน" : "Current Stack Height"}</span>
              </span>
              <span
                className={`font-mono text-[15px] font-bold tabular-nums ${
                  selectedSlot.isOverLimit
                    ? "text-[#bb0000] dark:text-red-400"
                    : selectedSlot.isNearLimit
                    ? "text-[#b45309] dark:text-amber-400"
                    : "text-[#075985] dark:text-[#38bdf8]"
                }`}
              >
                {selectedSlot.totalHeightMm.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{" "}
                {isThai ? "มม." : "mm"}
              </span>
            </div>

            <div className="h-2 w-full rounded-[3px] bg-[#e5eaee] dark:bg-slate-800 overflow-hidden relative">
              <div
                className={`h-full transition-all duration-200 ${
                  selectedSlot.isOverLimit
                    ? "bg-[#bb0000]"
                    : selectedSlot.hasBlocked
                    ? "bg-[#f97316]"
                    : selectedSlot.isNearLimit
                    ? "bg-[#eab308]"
                    : "bg-[#087eaf]"
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    (selectedSlot.totalHeightMm / RM_STACK_HEIGHT_LIMIT_MM) * 100
                  )}%`,
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums">
              <span className="text-[#556b82] dark:text-slate-400">
                0 {isThai ? "มม." : "mm"}
              </span>
              {selectedSlot.isOverLimit ? (
                <span className="inline-flex items-center gap-1 font-bold text-[#bb0000] dark:text-red-400">
                  <AlertTriangle size={11} />
                  <span>
                    {isThai
                      ? `เกินเกณฑ์ +${(selectedSlot.totalHeightMm - RM_STACK_HEIGHT_LIMIT_MM).toLocaleString(undefined, { maximumFractionDigits: 2 })} มม.`
                      : `Exceeds +${(selectedSlot.totalHeightMm - RM_STACK_HEIGHT_LIMIT_MM).toFixed(1)} mm`}
                  </span>
                </span>
              ) : (
                <span className="text-[#556b82] dark:text-slate-400">
                  {isThai ? "เกณฑ์ 1,200 มม. (1.20 ม.)" : "Limit 1,200 mm (1.20 m)"}
                </span>
              )}
            </div>

            <div className="rounded-[4px] bg-[#f5f7f9] dark:bg-[#0a1529] border border-[#e5eaee] dark:border-[#1e3a5f] grid grid-cols-3 divide-x divide-[#e5eaee] dark:divide-[#1e3a5f] text-center font-mono tabular-nums overflow-hidden">
              <div className="py-1.5 px-2">
                <div className="text-[10px] text-[#556b82] dark:text-slate-400 font-sans font-semibold">
                  {isThai ? "รายการ" : "Items"}
                </div>
                <div className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
                  {selectedSlot.items.length}
                </div>
              </div>
              <div className="py-1.5 px-2">
                <div className="text-[10px] text-[#556b82] dark:text-slate-400 font-sans font-semibold">
                  {isThai ? "แผ่นรวม" : "Sheets"}
                </div>
                <div className="text-[12.5px] font-bold text-[#075985] dark:text-[#38bdf8]">
                  {selectedSlot.totalQty.toLocaleString()}
                </div>
              </div>
              <div className="py-1.5 px-2">
                <div className="text-[10px] text-[#556b82] dark:text-slate-400 font-sans font-semibold">
                  KG
                </div>
                <div className="text-[12.5px] font-bold text-[#107e3e] dark:text-emerald-400">
                  {selectedSlot.totalWeightKg.toLocaleString(undefined, {
                    maximumFractionDigits: 1,
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Stacked Items List */}
          <div className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2">
            {selectedSlot.items.length === 0 ? (
              <div className="py-5 text-center text-[12px] text-[#556b82] dark:text-slate-400">
                <Package size={20} className="mx-auto mb-1.5 opacity-60" />
                <p className="m-0">
                  {isThai
                    ? `กอง ${selectedSlot.code} ว่างอยู่ ยังไม่มีเหล็กแผ่นจัดวาง`
                    : `Slot ${selectedSlot.code} is currently empty`}
                </p>
              </div>
            ) : (
              selectedSlot.items.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-[4px] border px-2.5 py-2 text-[11px] ${
                    item.isBlocked
                      ? "border-[#fb923c] bg-[#fff7ed] dark:border-orange-700/80 dark:bg-orange-950/40"
                      : "border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0a1529]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-[#1d2d3e] dark:text-white truncate">
                        {item.kind === "bundle" ? `HU ${item.code}` : item.code}
                      </span>
                      {item.isBlocked && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-[#f97316] text-white text-[9.5px] font-bold leading-none shrink-0">
                          {item.blockedQty && item.blockedQty > 0 && item.qty > 0 && item.blockedQty < item.qty
                            ? `BLOCK ${item.blockedQty.toLocaleString()}/${item.qty.toLocaleString()}`
                            : "BLOCK"}
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono font-bold tabular-nums shrink-0 ${
                        item.isBlocked
                          ? "text-[#ea580c] dark:text-orange-400"
                          : "text-[#b45309] dark:text-amber-300"
                      }`}
                    >
                      {item.heightMm.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      {isThai ? "มม." : "mm"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#556b82] dark:text-slate-300 font-mono tabular-nums">
                    <span>{item.dimensions}</span>
                    <span>·</span>
                    <span>
                      {item.qty.toLocaleString()} {isThai ? "แผ่น" : "pcs"}
                    </span>
                    <span>·</span>
                    <span>{item.weightKg.toLocaleString()} KG</span>
                  </div>
                  {item.isBlocked && item.blockRemark && (
                    <div className="mt-1 text-[10.5px] font-medium text-[#c2410c] dark:text-orange-300 break-words">
                      {isThai ? "หมายเหตุ Block:" : "Block Note:"} {item.blockRemark}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Quick Relocate Stock Into This Slot (SAP Fiori Footer Bar) */}
          {onRelocateToSlot && activeRelocatableStock.length > 0 && (
            <div className="px-3 py-2 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0b1528] space-y-1.5">
              <div className="text-[10.5px] font-semibold text-[#32363a] dark:text-slate-300">
                {isThai
                  ? `จัดวาง/ย้ายเหล็กแผ่นลงกอง ${selectedSlot.code}`
                  : `Move stock into ${selectedSlot.code}`}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={relocateRecordId}
                  onChange={(e) => setRelocateRecordId(e.target.value)}
                  className="flex-1 min-w-0 h-[28px] px-2 rounded-[4px] !text-[11px] font-mono border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] text-[#1d2d3e] dark:text-slate-100 focus:border-[#087eaf] focus:outline-none"
                >
                  <option value="">
                    {isThai ? "-- เลือก Batch / HU --" : "-- Select Batch / HU --"}
                  </option>
                  {activeRelocatableStock.map((rec) => (
                    <option key={rec.id} value={rec.id}>
                      {rec.internalSubMode === "bundle" && rec.batchHu
                        ? `HU ${rec.batchHu}`
                        : rec.batch}{" "}
                      ({rec.location || "-"} · {Number(rec.inboundQty || 0).toLocaleString()}{" "}
                      {isThai ? "แผ่น" : "pcs"}
                      {rec.isBlocked ? " · BLOCK" : ""})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!relocateRecordId || isRelocating}
                  onClick={handleAssignStockToSelectedSlot}
                  className="h-[28px] px-2.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] text-white !text-[11px] font-semibold leading-none hover:bg-[#075985] hover:border-[#075985] disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  {isRelocating
                    ? isThai
                      ? "กำลังย้าย..."
                      : "Moving..."
                    : isThai
                    ? "ย้ายลงกอง"
                    : "Place"}
                </button>
              </div>
            </div>
          )}

          {/* Footer Actions: Reset moved coordinate & Delete empty stack */}
          {((onUpdateSlotCoord && selectedSlot.hasCustomCoord) ||
            (onRemoveEmptySlots && selectedSlot.items.length === 0)) && (
            <div className="px-3 py-1.5 border-t border-[#e5eaee] dark:border-[#1e3a5f] bg-white dark:bg-[#111e38] flex items-center justify-end gap-1.5">
              {onUpdateSlotCoord && selectedSlot.hasCustomCoord && (
                <button
                  type="button"
                  disabled={isUpdatingCoord}
                  onClick={async () => {
                    setIsUpdatingCoord(true);
                    try {
                      await onUpdateSlotCoord(selectedSlot.code, null);
                    } finally {
                      setIsUpdatingCoord(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 h-[26px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] !text-[11px] font-semibold leading-none hover:bg-[#edf7fb] hover:border-[#087eaf] disabled:opacity-45 cursor-pointer transition-colors"
                >
                  <RotateCcw size={11} />
                  <span>{isThai ? "คืนตำแหน่งเดิม" : "Reset Pos"}</span>
                </button>
              )}
              {onRemoveEmptySlots && selectedSlot.items.length === 0 && (
                <button
                  type="button"
                  disabled={isRemovingSlot}
                  onClick={handleRemoveSelectedEmptySlot}
                  className="inline-flex items-center gap-1 h-[26px] px-2 rounded-[4px] border border-[#fca5a5] dark:border-[#7f1d1d] bg-white dark:bg-[#0d1b33] text-[#bb0000] dark:text-[#fca5a5] !text-[11px] font-semibold leading-none hover:bg-[#fee2e2] hover:border-[#ef4444] disabled:opacity-45 cursor-pointer transition-colors"
                >
                  <Trash2 size={11} />
                  <span>
                    {isRemovingSlot
                      ? isThai
                        ? "กำลังลบ..."
                        : "Removing..."
                      : isThai
                      ? `ลบกอง ${selectedSlot.code}`
                      : `Delete ${selectedSlot.code}`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating Drag-to-Move Stack Banner */}
      {moveMode && onUpdateSlotCoord && (
        <div
          className={`absolute right-3 bottom-3 z-30 w-[min(680px,calc(100%-24px))] ${
            sidebarCollapsed ? "" : "md:max-w-[calc(100%-336px)]"
          } rounded-[6px] bg-white dark:bg-[#111e38] border border-[#087eaf] dark:border-[#38bdf8] px-3 py-2 shadow-[0_6px_18px_rgba(8,126,175,0.18)] flex flex-wrap items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#075985] dark:text-[#38bdf8]">
            <Move size={14} className="shrink-0" />
            <span>
              {isThai
                ? "โหมดลากย้ายตำแหน่งกอง: คลิกค้างที่กองใดก็ได้บนผัง 3D แล้วลากไปวางยังจุดที่ต้องการ (เช่น กลางประตู)"
                : "Drag-to-Move Mode: Press & drag any stack on the 3D floor to reposition it"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            {onResetAllSlotCoords && Object.keys(slotCoords).length > 0 && (
              <button
                type="button"
                disabled={isUpdatingCoord}
                onClick={async () => {
                  setIsUpdatingCoord(true);
                  try {
                    await onResetAllSlotCoords();
                  } finally {
                    setIsUpdatingCoord(false);
                  }
                }}
                className="inline-flex items-center gap-1 h-[26px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] !text-[11px] font-semibold leading-none text-[#556b82] dark:text-slate-300 hover:bg-[#f5f7f9] cursor-pointer"
              >
                <RotateCcw size={11} />
                <span>{isThai ? "คืนตำแหน่งเดิมทั้งหมด" : "Reset All"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMoveMode(false)}
              className="h-[26px] px-2.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] text-white !text-[11px] font-semibold leading-none hover:bg-[#075985] cursor-pointer transition-colors"
            >
              {isThai ? "เสร็จสิ้น" : "Done"}
            </button>
          </div>
        </div>
      )}

      {/* Floating Multi-Select Delete Action Bar (When Delete Select Mode is active) */}
      {deleteSelectMode && onRemoveEmptySlots && (
        <div
          className={`absolute right-3 bottom-3 z-30 w-[min(680px,calc(100%-24px))] ${
            sidebarCollapsed ? "" : "md:max-w-[calc(100%-336px)]"
          } rounded-[6px] bg-white dark:bg-[#111e38] border border-[#fca5a5] dark:border-[#7f1d1d] px-3 py-2 shadow-[0_6px_18px_rgba(187,0,0,0.16)] flex flex-wrap items-center justify-between gap-2`}
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#bb0000] dark:text-red-400">
              <Trash2 size={13} />
              <span>
                {selectedForDelete.length === 0
                  ? isThai
                    ? "โหมดเลือกลบกอง: คลิกที่กองเปล่าบนผัง 3D เพื่อเลือก"
                    : "Delete Mode: Click empty stacks on the 3D map to select"
                  : isThai
                  ? `เลือกแล้ว ${selectedForDelete.length} กอง:`
                  : `Selected ${selectedForDelete.length} stack(s):`}
              </span>
            </span>
            {selectedForDelete.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() =>
                  setSelectedForDelete((prev) => prev.filter((c) => c !== code))
                }
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#fef2f2] dark:bg-red-950/60 border border-[#fca5a5] dark:border-red-800 font-mono text-[10.5px] font-bold text-[#bb0000] dark:text-red-300 cursor-pointer hover:bg-[#fee2e2]"
              >
                <span>{code}</span>
                <X size={10} />
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            {selectedForDelete.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedForDelete([])}
                className="h-[26px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] !text-[11px] font-semibold leading-none text-[#556b82] dark:text-slate-300 hover:bg-[#f5f7f9] cursor-pointer"
              >
                {isThai ? "ล้างที่เลือก" : "Clear"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDeleteSelectMode(false);
                setSelectedForDelete([]);
              }}
              className="h-[26px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] !text-[11px] font-semibold leading-none text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] cursor-pointer"
            >
              {isThai ? "ยกเลิก" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={selectedForDelete.length === 0 || isRemovingSlot}
              onClick={handleBulkRemoveSelectedSlots}
              className="inline-flex items-center gap-1 h-[26px] px-2.5 rounded-[4px] border border-[#bb0000] bg-[#bb0000] text-white !text-[11px] font-semibold leading-none hover:bg-[#991b1b] disabled:opacity-45 cursor-pointer transition-colors"
            >
              <Trash2 size={11} />
              <span>
                {isRemovingSlot
                  ? isThai
                    ? "กำลังลบ..."
                    : "Deleting..."
                  : isThai
                  ? `ยืนยันลบ (${selectedForDelete.length})`
                  : `Delete (${selectedForDelete.length})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Add Stack Dialog — Free Non-Sequential Input (SAP Fiori Enterprise Dialog) */}
      {isAddSlotOpen && onAddEmptySlots && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-[min(450px,calc(100%-24px))] rounded-[6px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] shadow-[0_8px_24px_rgba(15,23,42,0.18)] overflow-hidden">
          <div className="px-3.5 py-2 bg-[#f5f7f9] dark:bg-[#0b1528] border-b border-[#e5eaee] dark:border-[#1e3a5f] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Plus size={14} className="text-[#087eaf] dark:text-[#38bdf8]" />
              <span className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                {isThai ? "เพิ่มกองเหล็กอิสระ (อาคาร 03)" : "Add Steel Stack(s) Freely (FAC03)"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsAddSlotOpen(false)}
              className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf] cursor-pointer transition-colors"
              aria-label={isThai ? "ปิดหน้าต่าง" : "Close dialog"}
            >
              <X size={13} />
            </button>
          </div>

          <form onSubmit={handleConfirmAddEmptySlots} className="p-3 space-y-2.5">
            {/* Gate selector */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-[#32363a] dark:text-slate-200">
                {isThai ? "เลือกประตูหลักของกองที่เพิ่ม" : "Select Building 03 Gate"}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {GATE_META.map((g) => (
                  <button
                    key={g.gate}
                    type="button"
                    onClick={() => handleSelectAddSlotGate(g.gate)}
                    className={`py-1.5 px-2 rounded-[4px] border text-center transition-colors cursor-pointer ${
                      addSlotGate === g.gate
                        ? "bg-[#087eaf] border-[#087eaf] text-white"
                        : "bg-white dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf]"
                    }`}
                  >
                    <div className="font-mono text-[11.5px] font-bold">{g.code}</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        addSlotGate === g.gate
                          ? "text-sky-100"
                          : "text-[#556b82] dark:text-slate-400"
                      }`}
                    >
                      {isThai
                        ? `ประตู ${g.gate} (${g.colsPerRow} กอง/แถว)`
                        : `Gate ${g.gate} (${g.colsPerRow}/row)`}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Free Non-Sequential Stack Code / Number Input */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-[#32363a] dark:text-slate-200">
                {isThai
                  ? "ระบุเลขกองหรือรหัสกองที่ต้องการเพิ่ม (ไม่ต้องเรียงลำดับ)"
                  : "Enter stack number(s) or code(s) in any order"}
              </label>
              <input
                type="text"
                value={addSlotFreeInput}
                onChange={(e) => setAddSlotFreeInput(e.target.value.toUpperCase())}
                placeholder={
                  isThai
                    ? "เช่น 15, 22, 04, A1 หรือ FAC03/2-30"
                    : "e.g. 15, 22, 04, A1 or FAC03/2-30"
                }
                className="w-full h-[30px] px-2.5 rounded-[4px] font-mono !text-[11.5px] font-bold border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] text-[#1d2d3e] dark:text-white placeholder-[#7a8b9e] focus:outline-none focus:border-[#087eaf]"
                autoFocus
              />
              <p className="text-[10.5px] text-[#556b82] dark:text-slate-400 m-0">
                {isThai
                  ? "คั่นด้วยลูกน้ำ (,) หรือเว้นวรรคเพื่อเพิ่มพร้อมกันหลายกองได้อิสระ"
                  : "Separate multiple entries with commas or spaces."}
              </p>
            </div>

            {/* Quick-Click Helper Chips: Deleted Standard Slots + Next Free Slots */}
            <div className="space-y-1.5">
              {deletedDefaultsByGate[addSlotGate].length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10.5px] font-semibold text-[#556b82] dark:text-slate-400">
                    {isThai
                      ? `กู้คืนกองมาตรฐานของ FAC03/${addSlotGate} ที่ลบไว้:`
                      : `Restore deleted FAC03/${addSlotGate} slots:`}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {deletedDefaultsByGate[addSlotGate].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => handleAppendQuickLabel(lbl)}
                        className="h-[24px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] font-mono !text-[10.5px] font-semibold leading-none text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf] cursor-pointer transition-colors"
                      >
                        + {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {suggestedFreeLabelsByGate[addSlotGate].length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10.5px] font-semibold text-[#556b82] dark:text-slate-400">
                    {isThai ? "เพิ่มด่วน (คลิกเลือกหรือพิมพ์เลขเอง):" : "Quick add suggestions:"}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {suggestedFreeLabelsByGate[addSlotGate].map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => handleAppendQuickLabel(lbl)}
                        className="h-[24px] px-2 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f5f7f9] dark:bg-[#0b1528] font-mono !text-[10.5px] font-semibold leading-none text-[#32363a] dark:text-slate-200 hover:bg-[#edf7fb] hover:border-[#087eaf] hover:text-[#075985] cursor-pointer transition-colors"
                      >
                        + {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Live Preview of Created Stack Codes */}
            <div className="rounded-[4px] bg-[#f5f7f9] dark:bg-[#0a1529] border border-[#e5eaee] dark:border-[#1e3a5f] p-2 space-y-1">
              <div className="text-[10.5px] font-semibold text-[#556b82] dark:text-slate-400">
                {isThai ? "รหัสกองที่จะถูกสร้าง:" : "Stacks to create:"}
              </div>
              {pendingNewSlotCodes.length === 0 ? (
                <div className="text-[10.5px] text-[#556b82] dark:text-slate-400">
                  {duplicateSlotCodes.length > 0
                    ? isThai
                      ? `รหัสมีอยู่แล้วในผัง: ${duplicateSlotCodes.join(", ")}`
                      : `Already exists: ${duplicateSlotCodes.join(", ")}`
                    : isThai
                    ? "พิมพ์เลขกองหรือคลิกปุ่มเพิ่มด่วนด้านบน"
                    : "Type stack code(s) or pick a quick chip above"}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {pendingNewSlotCodes.map((code) => (
                    <span
                      key={code}
                      className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#edf7fb] dark:bg-[#0d2744] border border-[#b9c9d2] dark:border-[#1e4976] font-mono text-[10.5px] font-bold text-[#075985] dark:text-[#38bdf8]"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              )}
              {pendingNewSlotCodes.length > 0 && duplicateSlotCodes.length > 0 && (
                <div className="text-[10px] text-[#b45309] dark:text-amber-400">
                  {isThai
                    ? `ข้ามรหัสที่มีอยู่แล้ว: ${duplicateSlotCodes.join(", ")}`
                    : `Skipped existing: ${duplicateSlotCodes.join(", ")}`}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#e5eaee] dark:border-[#1e3a5f]">
              <button
                type="button"
                onClick={() => setIsAddSlotOpen(false)}
                className="h-[30px] px-3 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0d1b33] !text-[11.5px] font-semibold leading-none text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] hover:border-[#087eaf] cursor-pointer transition-colors"
              >
                {isThai ? "ยกเลิก" : "Cancel"}
              </button>
              <button
                type="submit"
                disabled={isSavingSlot || pendingNewSlotCodes.length === 0}
                className="inline-flex items-center gap-1 h-[30px] px-3 rounded-[4px] border border-[#087eaf] bg-[#087eaf] text-white !text-[11.5px] font-semibold leading-none hover:bg-[#075985] hover:border-[#075985] disabled:opacity-45 cursor-pointer transition-colors"
              >
                <Plus size={12} />
                <span>
                  {isSavingSlot
                    ? isThai
                      ? "กำลังบันทึก..."
                      : "Saving..."
                    : isThai
                    ? `ยืนยันเพิ่ม ${pendingNewSlotCodes.length} กอง`
                    : `Add ${pendingNewSlotCodes.length} Stack(s)`}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
};
