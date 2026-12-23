import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Image as ImageIcon,
  Layers,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Ruler,
  Scale,
  ScanBarcode,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { CameraBarcodeScanner } from "../CameraBarcodeScanner";
import type { SapMasterItem, SlitBarcodeRecord } from "../SlitFilmManagement";
import {
  deleteRecordFromCloud,
  saveInboundRecordToCloud,
  subscribeToSlitSpaceConfig,
} from "../../services/slitDataService";
import {
  MASTER_BASKET_LAYOUT_UPDATED_EVENT,
  MasterBuildingLayout,
  getStoredMasterBasketLayout,
  isOverflowRowId,
} from "../../data/masterBasketStorage";
import {
  BLUE_BASKET_BUILDINGS,
  BLUE_BASKET_BUILDING_META,
  BasketLayerState,
  BasketSlot3D,
  BlueBasketBuildingId,
  BlueBasketWarehouseConfig,
  DEFAULT_FALLBACK_WIDTH_MM,
  DEFAULT_SLOTS_PER_ROW,
  MAX_BASKET_WIDTH_MM,
  MAX_SLOTS_PER_ROW,
  MIN_SLOTS_PER_ROW,
  buildBuildingBasketLayout3D,
  createDefaultBlueBasketConfig,
  formatBasketCode,
  formatBasketLayerLocation,
  getNextAvailableRowId,
  H2_OPPOSITE_GATE_ID,
  isCradleRackBuilding,
  isDualRoadBuilding,
  loadCachedBlueBasketConfig,
  mapMasterBuildingTo3D,
  parseBasketLocation,
  parseWidthMm,
  saveBlueBasketConfigToCloud,
  subscribeBlueBasketConfig,
  validateBasketPlacement,
} from "./blueBasketLayout";
import {
  BasketCameraPreset,
  BasketHoverPayload,
  BasketSceneFilterState,
  BlueBasketSceneEngine,
} from "./blueBasketScene";

export interface SlitBlueBasket3DViewProps {
  inboundList: SlitBarcodeRecord[];
  outboundList: SlitBarcodeRecord[];
  sapMasterMap: Map<string, SapMasterItem>;
  isThai: boolean;
  onInboundRecordSaved?: (record: SlitBarcodeRecord) => void;
  onInboundRecordDeleted?: (recordId: string) => void;
  onLogTransaction?: (action: string, details: string) => void;
}

const REFERENCE_IMAGES = [
  {
    src: "/assets/aistudio/Gemini_Generated_Image_4h5u004h5u004h5u_c5145253.jpg",
    titleTh: "มุมมอง 3 มิติ ตะกร้าฟ้าเดี่ยว (ชั้น 1)",
    titleEn: "Single Blue Basket (Layer 1)",
    captionTh:
      "โครงสร้างเสา 4 มุมพร้อมหัวสลักซ้อนทรงกรวย ฐานรองตัว V และคานข้างเจาะรู บรรจุแถบสลิตเรียงข้างกันรวมหน้ากว้างไม่เกิน 2,000 มม.",
  },
  {
    src: "/assets/aistudio/Gemini_Generated_Image_4h5u004h5u004h5u__1__3099af18.jpg",
    titleTh: "แบบแปลน 4 มุมมอง (หน้า / ข้าง / บน / Isometric)",
    titleEn: "4-View Blueprint",
    captionTh:
      "แถบเหล็กสลิตวางแนวนอนเรียงต่อกันเต็มระยะภายในตะกร้า 2.0 เมตร (2,000 มม.) พร้อมช่องเสียบงาโฟล์คลิฟท์ด้านล่าง",
  },
  {
    src: "/assets/aistudio/Gemini_Generated_Image_4h5u004h5u004h5u__2__20ae2ae4.jpg",
    titleTh: "การวางซ้อน 2 ชั้น (สูงสุดไม่เกิน 2 ชั้น)",
    titleEn: "2-Layer Stack (Max 2 Tiers)",
    captionTh:
      "ตะกร้าชั้น 2 สวมลงบนสลักมุมทั้ง 4 เสาของตะกร้าชั้น 1 พอดี เพื่อความปลอดภัยห้ามซ้อนเกิน 2 ชั้น",
  },
  {
    src: "/assets/aistudio/Gemini_Generated_Image_kn9y1mkn9y1mkn9y__1__c4398bf4.jpg",
    titleTh: "อาคาร E10 · แคร่เหล็กฐานสามเหลี่ยมขา 2 เมตร (แคร่เปล่า)",
    titleEn: "Building E10 · Empty 2m Triangular Steel Cradle Rack",
    captionTh:
      "โครงสร้างแคร่เหล็กหัวสามเหลี่ยม A-Frame พร้อมหมอนไม้รองรับ 2 ขายาว 2 เมตร และแผ่นไม้บุพนักพิงป้องกันรอย",
  },
  {
    src: "/assets/aistudio/Gemini_Generated_Image_kn9y1mkn9y1mkn9y_a42d0d5b.jpg",
    titleTh: "อาคาร E10 · การวางแถบเหล็กสลิตพิงหัวแคร่ (ชั้นเดียว)",
    titleEn: "Building E10 · Slit Coils Loaded on Steel Cradle",
    captionTh:
      "วางแถบเหล็กสลิตตั้งตรงบนหมอนไม้ยาว 2 เมตร พิงชิดหัวแคร่สามเหลี่ยม รวมหน้ากว้างไม่เกิน 2,000 มม. (ไม่ซ้อนชั้น)",
  },
  {
    src: "/assets/aistudio/Gemini_Generated_Image_xggvi3xggvi3xggv_f7bf0223.jpg",
    titleTh: "ผังคลัง 3 มิติ อาคาร E10 (ROW A + ถนนกลาง + SLITTING MACHINE)",
    titleEn: "Building E10 3D Warehouse Floorplan",
    captionTh:
      "ฝั่งซ้ายวางแคร่เหล็ก ROW A แถวเดียวชิดผนัง กลางอาคารเป็นถนนเส้นขอบเขตสีเหลือง ฝั่งขวาโซนพื้นเขียวติดตั้งเครื่องสลิตเหล็กวางเยื้องแนว ROW A",
  },
];

const INBOUND_MACHINES = ["SM01", "SM02", "SM03", "SM04", "EXTERNAL"] as const;
const QUICK_WIDTH_PRESETS = [150, 200, 250, 300, 400, 500, 600];

function formatCurrentTimestamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

function normalizeTsKey(ts?: string): string {
  if (!ts) return "";
  const s = ts.trim();
  const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(.*)$/);
  if (mIso) {
    let y = parseInt(mIso[1], 10);
    if (y > 2400) y -= 543;
    return `${y}-${String(parseInt(mIso[2], 10)).padStart(2, "0")}-${String(
      parseInt(mIso[3], 10)
    ).padStart(2, "0")} ${(mIso[4] || "").trim()}`;
  }
  const mDmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(.*)$/);
  if (mDmy) {
    let y = parseInt(mDmy[3], 10);
    if (y > 2400) y -= 543;
    return `${y}-${String(parseInt(mDmy[2], 10)).padStart(2, "0")}-${String(
      parseInt(mDmy[1], 10)
    ).padStart(2, "0")} ${(mDmy[4] || "").trim()}`;
  }
  return s;
}

function isOutboundLocationString(loc?: string): boolean {
  if (!loc) return false;
  const s = loc.trim();
  return s.includes("เบิก") || s.toUpperCase().startsWith("OUT-");
}

function getStatusBadgeClasses(status: BasketLayerState["status"]): string {
  switch (status) {
    case "EMPTY":
      return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/40";
    case "PARTIAL":
      return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/40";
    case "NEAR_FULL":
      return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/40";
    case "FULL":
    case "OVERFLOW":
      return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/40";
  }
}

function getStatusBarColor(status: BasketLayerState["status"]): string {
  switch (status) {
    case "EMPTY":
      return "bg-emerald-500";
    case "PARTIAL":
      return "bg-sky-500";
    case "NEAR_FULL":
      return "bg-amber-500";
    case "FULL":
    case "OVERFLOW":
      return "bg-rose-500";
  }
}

// Compact SAP Fiori Horizon tokens matching TransportOperations.tsx
const B3D_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white text-[#1d2d3e] shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-100 dark:shadow-none";
const B3D_PANEL_HEADER =
  "border-b border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const B3D_BTN_PRIMARY =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-2.5 !text-[11.5px] font-semibold leading-none text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#066992] active:bg-[#05587a] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer dark:border-[#0284c7] dark:bg-[#0284c7] dark:hover:bg-[#0369a1]";
const B3D_BTN_SUCCESS =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border border-[#107e3e] bg-[#107e3e] px-2.5 !text-[11.5px] font-semibold leading-none text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#0d6833] active:bg-[#0a5429] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer dark:border-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500";
const B3D_BTN_SECONDARY =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[11.5px] font-semibold leading-none text-[#1d2d3e] whitespace-nowrap shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#eff4f8] hover:text-[#087eaf] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-200 dark:hover:border-[#38bdf8] dark:hover:bg-[#162848] dark:hover:text-[#38bdf8]";
const B3D_BTN_COMPACT =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11px] font-semibold leading-none text-[#1d2d3e] whitespace-nowrap shrink-0 transition-colors hover:border-[#087eaf] hover:bg-[#eff4f8] hover:text-[#087eaf] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:border-[#38bdf8] dark:hover:text-[#38bdf8]";
const B3D_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[11.5px] font-medium text-[#1d2d3e] placeholder:text-[#83919c] outline-none transition-colors focus:border-[#087eaf] focus:ring-1 focus:ring-[#087eaf]/25 dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38bdf8]";
const B3D_DOCK_SELECT =
  "h-[26px] rounded-[4px] border border-[#1e3a5f] bg-[#081020] px-2 !text-[11px] font-semibold text-slate-200 outline-none transition-colors hover:border-[#38bdf8]/70 focus:border-[#38bdf8] cursor-pointer";

export const SlitBlueBasket3DView: React.FC<SlitBlueBasket3DViewProps> = ({
  inboundList,
  outboundList,
  sapMasterMap,
  isThai,
  onInboundRecordSaved,
  onInboundRecordDeleted,
  onLogTransaction,
}) => {
  // Warehouse 3D layout config (synced to Firestore + cached locally)
  const [warehouseConfig, setWarehouseConfig] =
    useState<BlueBasketWarehouseConfig>(() => loadCachedBlueBasketConfig());

  const [selectedBuilding, setSelectedBuilding] =
    useState<BlueBasketBuildingId>("E9");
  const [rowFilter, setRowFilter] = useState<string>("ALL");
  const [layerFilter, setLayerFilter] = useState<"ALL" | "1" | "2">("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "EMPTY" | "OCCUPIED" | "NEAR_FULL_OR_FULL"
  >("ALL");
  const [showOverflow, setShowOverflow] = useState<boolean>(true);
  const [masterLayout, setMasterLayout] = useState<MasterBuildingLayout[]>(() =>
    getStoredMasterBasketLayout()
  );
  const [activeCameraPreset, setActiveCameraPreset] =
    useState<BasketCameraPreset>("isometric");
  const [dockVisible, setDockVisible] = useState<boolean>(false);

  // Selection / Hover / Focus state
  const [selectedBasketCode, setSelectedBasketCode] = useState<string | null>(
    null
  );
  const [selectedLayer, setSelectedLayer] = useState<1 | 2 | null>(null);
  const [focusedBasketCode, setFocusedBasketCode] = useState<string | null>(
    null
  );
  const [hoverInfo, setHoverInfo] = useState<BasketHoverPayload | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchFeedback, setSearchFeedback] = useState<{
    type: "found" | "not_found";
    message: string;
  } | null>(null);

  // Modals & Drawers
  const [showInboundDrawer, setShowInboundDrawer] = useState<boolean>(false);
  const [showRowManager, setShowRowManager] = useState<boolean>(false);
  const [showReferenceModal, setShowReferenceModal] = useState<boolean>(false);
  const [isMobileKpiOpen, setIsMobileKpiOpen] = useState<boolean>(false);

  // 4-Step Guided Inbound Flow State:
  // Step 1: Scan Batch >> Step 2: Building >> Step 3: Scan Basket Code >> Step 4: Choose Layer
  const [inboundStep, setInboundStep] = useState<1 | 2 | 3 | 4>(1);
  const [inboundBatchInput, setInboundBatchInput] = useState<string>("");
  const [inboundMachine, setInboundMachine] = useState<string>("SM01");
  const [inboundManualWidth, setInboundManualWidth] = useState<string>("");
  const [inboundBuilding, setInboundBuilding] =
    useState<BlueBasketBuildingId>("E9");
  const [inboundBasketInput, setInboundBasketInput] = useState<string>("");
  const [inboundBasketRowFilter, setInboundBasketRowFilter] =
    useState<string>("ALL");
  const [inboundLayer, setInboundLayer] = useState<1 | 2>(1);
  const [keepTargetAfterSave, setKeepTargetAfterSave] = useState<boolean>(true);
  const [cameraScanTarget, setCameraScanTarget] = useState<
    "batch" | "basket" | null
  >(null);
  const [isSavingInbound, setIsSavingInbound] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  // Inline delete confirmation inside Inspector
  const [confirmDeleteRecordId, setConfirmDeleteRecordId] = useState<
    string | null
  >(null);

  // Row Manager Modal State
  const [rowManagerSide, setRowManagerSide] = useState<"primary" | "opposite">(
    "primary"
  );
  const [newRowLabel, setNewRowLabel] = useState<string>("");
  const [newRowSlots, setNewRowSlots] = useState<number>(DEFAULT_SLOTS_PER_ROW);
  const [rowManagerError, setRowManagerError] = useState<string | null>(null);
  const [isSavingLayout, setIsSavingLayout] = useState<boolean>(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BlueBasketSceneEngine | null>(null);
  const prevBuildingRef = useRef<BlueBasketBuildingId>(selectedBuilding);
  const batchInputRef = useRef<HTMLInputElement | null>(null);
  const basketInputRef = useRef<HTMLInputElement | null>(null);
  const showInboundDrawerRef = useRef<boolean>(showInboundDrawer);

  useEffect(() => {
    showInboundDrawerRef.current = showInboundDrawer;
  }, [showInboundDrawer]);

  // Subscribe to Firestore Blue Basket 3D Layout Config
  useEffect(() => {
    const unsub = subscribeBlueBasketConfig((cloudConfig) => {
      setWarehouseConfig(cloudConfig);
    });
    return unsub;
  }, []);

  // Sync registered Overflow Skids (OV row) from SpaceManagementView (local event + Firestore cloud config)
  useEffect(() => {
    const handleLocalUpdate = () => {
      setMasterLayout(getStoredMasterBasketLayout());
    };
    window.addEventListener(MASTER_BASKET_LAYOUT_UPDATED_EVENT, handleLocalUpdate);
    const unsubCloud = subscribeToSlitSpaceConfig((cloudData) => {
      if (cloudData?.masterLayout && Array.isArray(cloudData.masterLayout)) {
        setMasterLayout(cloudData.masterLayout as MasterBuildingLayout[]);
      }
    });
    return () => {
      window.removeEventListener(
        MASTER_BASKET_LAYOUT_UPDATED_EVENT,
        handleLocalUpdate
      );
      unsubCloud();
    };
  }, []);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Compute active slit stock (latest inbound per batch minus issued outbound)
  const activeStockRecords = useMemo(() => {
    const latestOutboundTs = new Map<string, string>();
    for (const outRec of outboundList) {
      if (!outRec.batch) continue;
      const bKey = outRec.batch.trim().toUpperCase();
      const isTemp = Boolean(
        (outRec.isTemporaryOrder || outRec.orderNo?.startsWith("TEMP-")) &&
          !outRec.matchedOrderNo
      );
      if (isTemp) continue;
      if (isOutboundLocationString(outRec.location) || outRec.mode === "outbound") {
        const ts = normalizeTsKey(outRec.scanTimestamp);
        const prev = latestOutboundTs.get(bKey) || "";
        if (!prev || ts > prev) {
          latestOutboundTs.set(bKey, ts || "9999");
        }
      }
    }

    const latestByBatch = new Map<string, SlitBarcodeRecord>();
    for (const rec of inboundList) {
      if (!rec.batch || !rec.location) continue;
      if (isOutboundLocationString(rec.location)) continue;
      const bKey = rec.batch.trim().toUpperCase();
      const inTs = normalizeTsKey(rec.scanTimestamp);
      const outTs = latestOutboundTs.get(bKey);
      const isReturned = Boolean(
        rec.conditionText && String(rec.conditionText).includes("คืนคลัง")
      );
      if (outTs && !isReturned && inTs < outTs) continue;

      const existing = latestByBatch.get(bKey);
      if (!existing) {
        latestByBatch.set(bKey, rec);
      } else {
        const exTs = normalizeTsKey(existing.scanTimestamp);
        if (inTs >= exTs) {
          latestByBatch.set(bKey, rec);
        }
      }
    }

    return Array.from(latestByBatch.values());
  }, [inboundList, outboundList]);

  // Extract registered Overflow Skid IDs (OV row) per 3D building (H -> H2, E9 -> E9, F -> F, E10 -> E10)
  const registeredOverflowByBuilding = useMemo(() => {
    const map: Record<BlueBasketBuildingId, string[]> = {
      E9: [],
      H2: [],
      F: [],
      E10: [],
    };
    for (const b of masterLayout) {
      const target3D = mapMasterBuildingTo3D(b.buildingId);
      if (!target3D) continue;
      for (const row of b.rows || []) {
        if (!isOverflowRowId(row.rowId)) continue;
        for (const bk of row.baskets || []) {
          if (bk?.id) {
            map[target3D].push(bk.id);
          }
        }
      }
    }
    return map;
  }, [masterLayout]);

  // Build layouts for all buildings (E9, H2, F, E10) so building badges & cross-building search are instant
  const allBuildingLayouts = useMemo(() => {
    return {
      E9: buildBuildingBasketLayout3D(
        "E9",
        warehouseConfig,
        activeStockRecords,
        sapMasterMap,
        registeredOverflowByBuilding.E9
      ),
      H2: buildBuildingBasketLayout3D(
        "H2",
        warehouseConfig,
        activeStockRecords,
        sapMasterMap,
        registeredOverflowByBuilding.H2
      ),
      F: buildBuildingBasketLayout3D(
        "F",
        warehouseConfig,
        activeStockRecords,
        sapMasterMap,
        registeredOverflowByBuilding.F
      ),
      E10: buildBuildingBasketLayout3D(
        "E10",
        warehouseConfig,
        activeStockRecords,
        sapMasterMap,
        registeredOverflowByBuilding.E10
      ),
    };
  }, [
    warehouseConfig,
    activeStockRecords,
    sapMasterMap,
    registeredOverflowByBuilding,
  ]);

  const currentLayout = allBuildingLayouts[selectedBuilding];
  const isCurrentCradle = isCradleRackBuilding(selectedBuilding);

  // Selected slot object for Inspector
  const selectedSlot: BasketSlot3D | null = useMemo(() => {
    if (!selectedBasketCode) return null;
    return currentLayout.slotByCode.get(selectedBasketCode) || null;
  }, [currentLayout, selectedBasketCode]);

  // Derived Inbound Batch SAP lookup & width calculation
  const normalizedInboundBatch = inboundBatchInput.trim().toUpperCase();
  const inboundSapItem = useMemo(() => {
    if (!normalizedInboundBatch) return undefined;
    return sapMasterMap.get(normalizedInboundBatch);
  }, [sapMasterMap, normalizedInboundBatch]);

  const existingActiveRecordForBatch = useMemo(() => {
    if (!normalizedInboundBatch) return undefined;
    return activeStockRecords.find(
      (r) => r.batch.trim().toUpperCase() === normalizedInboundBatch
    );
  }, [activeStockRecords, normalizedInboundBatch]);

  const sapWidthMm = useMemo(
    () => parseWidthMm(inboundSapItem?.width),
    [inboundSapItem]
  );

  const effectiveInboundWidthMm = useMemo(() => {
    const manualParsed = parseWidthMm(inboundManualWidth);
    if (manualParsed !== null) return manualParsed;
    if (sapWidthMm !== null) return sapWidthMm;
    return DEFAULT_FALLBACK_WIDTH_MM;
  }, [inboundManualWidth, sapWidthMm]);

  // Resolve target basket in Inbound drawer
  const inboundBuildingLayout = allBuildingLayouts[inboundBuilding];
  const resolvedInboundBasketCode = useMemo(() => {
    const raw = inboundBasketInput.trim().toUpperCase();
    if (!raw) return null;
    const parsed = parseBasketLocation(raw);
    if (parsed) return parsed.basketCode;
    return inboundBuildingLayout.slotByCode.has(raw) ? raw : null;
  }, [inboundBasketInput, inboundBuildingLayout]);

  const inboundTargetSlot: BasketSlot3D | null = useMemo(() => {
    if (!resolvedInboundBasketCode) return null;
    return (
      inboundBuildingLayout.slotByCode.get(resolvedInboundBasketCode) || null
    );
  }, [inboundBuildingLayout, resolvedInboundBasketCode]);

  // Live validation for Layer 1 & Layer 2 in Step 4
  const validationL1 = useMemo(
    () =>
      validateBasketPlacement(
        inboundTargetSlot,
        1,
        effectiveInboundWidthMm
      ),
    [inboundTargetSlot, effectiveInboundWidthMm]
  );

  const validationL2 = useMemo(
    () =>
      validateBasketPlacement(
        inboundTargetSlot,
        2,
        effectiveInboundWidthMm
      ),
    [inboundTargetSlot, effectiveInboundWidthMm]
  );

  // Auto-reset inboundLayer back to Layer 1 whenever target blue basket has an empty Layer 1 or is an overflow skid
  useEffect(() => {
    if (
      inboundTargetSlot &&
      (inboundTargetSlot.isOverflow ||
        (!isCradleRackBuilding(inboundTargetSlot.buildingId) &&
          inboundTargetSlot.layer1.coils.length === 0)) &&
      inboundLayer === 2
    ) {
      setInboundLayer(1);
    }
  }, [inboundTargetSlot, inboundLayer]);

  const activeLayerValidation =
    inboundLayer === 1 ? validationL1 : validationL2;

  // Handle clicking a basket in the 3D scene
  const handleSceneSelectBasket = useCallback(
    (slot: BasketSlot3D | null, layer?: 1 | 2) => {
      if (!slot) {
        setSelectedBasketCode(null);
        setSelectedLayer(null);
        return;
      }
      setSelectedBasketCode(slot.basketCode);
      setSelectedLayer(layer || 1);
      setFocusedBasketCode(slot.basketCode);
      setConfirmDeleteRecordId(null);

      // If 4-step inbound drawer is open, clicking a 3D basket/cradle/overflow skid fills Step 3 automatically!
      if (showInboundDrawerRef.current) {
        setInboundBuilding(slot.buildingId);
        setInboundBasketInput(slot.basketCode);
        const isL1Empty = slot.layer1.coils.length === 0;
        let nextLayer: 1 | 2 = 1;
        if (slot.isOverflow || isCradleRackBuilding(slot.buildingId) || isL1Empty) {
          nextLayer = 1;
        } else if (layer) {
          nextLayer = layer;
        } else if (
          slot.layer1.status === "FULL" ||
          slot.layer1.status === "OVERFLOW"
        ) {
          nextLayer = 2;
        }
        setInboundLayer(nextLayer);
        setInboundStep((prev) => (prev >= 2 ? 4 : prev));
        engineRef.current?.focusBasket(slot.basketCode, nextLayer);
      }
    },
    []
  );

  // Initialize Three.js engine once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    setWebglError(null);

    try {
      const engine = new BlueBasketSceneEngine(host, {
        onSelectBasket: handleSceneSelectBasket,
        onHoverBasket: (payload) => setHoverInfo(payload),
        onWebGLContextError: (msg) => setWebglError(msg),
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : "ไม่สามารถเริ่มต้น WebGL 3D ได้บนอุปกรณ์นี้"
      );
      return undefined;
    }
  }, [handleSceneSelectBasket]);

  // Sync layout + filter state into Three.js scene
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const buildingChanged = prevBuildingRef.current !== selectedBuilding;
    prevBuildingRef.current = selectedBuilding;

    const filterState: BasketSceneFilterState = {
      row: rowFilter,
      layer: layerFilter,
      status: statusFilter,
      showOverflow,
      selectedBasketCode,
      selectedLayer,
      focusedBasketCode,
      previewLayer2BasketCode:
        showInboundDrawer &&
        !isCradleRackBuilding(selectedBuilding) &&
        inboundBuilding === selectedBuilding &&
        inboundLayer === 2 &&
        inboundTargetSlot &&
        !inboundTargetSlot.isOverflow &&
        inboundTargetSlot.layer1.coils.length > 0 &&
        resolvedInboundBasketCode
          ? resolvedInboundBasketCode
          : null,
    };

    engine.setLayoutAndFilters(currentLayout, filterState, buildingChanged);
  }, [
    currentLayout,
    selectedBuilding,
    rowFilter,
    layerFilter,
    statusFilter,
    showOverflow,
    selectedBasketCode,
    selectedLayer,
    focusedBasketCode,
    showInboundDrawer,
    inboundBuilding,
    inboundLayer,
    inboundTargetSlot,
    resolvedInboundBasketCode,
  ]);

  // Reset row/layer filter when switching building
  useEffect(() => {
    if (rowFilter !== "ALL") {
      const validOv =
        rowFilter === "OV" && currentLayout.overflowSlots.length > 0;
      const validDual =
        Boolean(currentLayout.dualRoadLayout) &&
        (rowFilter === `GATE:${currentLayout.dualRoadLayout?.primaryGateId}` ||
          rowFilter === `GATE:${currentLayout.dualRoadLayout?.oppositeGateId}` ||
          currentLayout.rowPositions.some(
            (rp) => `${rp.gateId}:${rp.rowId}` === rowFilter
          ));
      const validSingle =
        !currentLayout.dualRoadLayout &&
        currentLayout.config.rows.some((r) => r.rowId === rowFilter);
      if (!validOv && !validDual && !validSingle) {
        setRowFilter("ALL");
      }
    }
    if (isCradleRackBuilding(selectedBuilding) && layerFilter !== "ALL") {
      setLayerFilter("ALL");
    }
    if (!isDualRoadBuilding(selectedBuilding) && rowManagerSide !== "primary") {
      setRowManagerSide("primary");
    }
  }, [currentLayout, rowFilter, selectedBuilding, layerFilter, rowManagerSide]);

  // Auto-focus inputs when stepping in Inbound Drawer
  useEffect(() => {
    if (!showInboundDrawer || cameraScanTarget) return;
    if (inboundStep === 1) {
      window.setTimeout(() => batchInputRef.current?.focus(), 60);
    } else if (inboundStep === 3) {
      window.setTimeout(() => basketInputRef.current?.focus(), 60);
    }
  }, [showInboundDrawer, inboundStep, cameraScanTarget]);

  const handleCameraPreset = (preset: BasketCameraPreset) => {
    setActiveCameraPreset(preset);
    if (preset === "reset") {
      setFocusedBasketCode(null);
    }
    engineRef.current?.setCameraPreset(preset);
  };

  // Cross-building Search (Batch OR Basket Code like E9-A01)
  const handleSearchSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim().toUpperCase();
    if (!q) {
      setSearchFeedback(null);
      setFocusedBasketCode(null);
      return;
    }

    // 1. Check direct basket or overflow skid code match (e.g. E9-A01, H-OV01, H3-OV01)
    const parsedBasket = parseBasketLocation(q);
    if (parsedBasket) {
      const bLayout = allBuildingLayouts[parsedBasket.buildingId];
      const slot = bLayout.slotByCode.get(parsedBasket.basketCode);
      if (slot) {
        if (slot.isOverflow) {
          setShowOverflow(true);
        }
        setSelectedBuilding(parsedBasket.buildingId);
        setRowFilter("ALL");
        setLayerFilter("ALL");
        setStatusFilter("ALL");
        setSelectedBasketCode(slot.basketCode);
        setSelectedLayer(parsedBasket.layer);
        setFocusedBasketCode(slot.basketCode);
        setSearchFeedback({
          type: "found",
          message: isThai
            ? `พบ${
                slot.isOverflow
                  ? "แคร่เสริมขอบถนน"
                  : isCradleRackBuilding(parsedBasket.buildingId)
                  ? "แคร่เหล็ก"
                  : "ตะกร้า"
              } ${slot.basketCode} (อาคาร ${parsedBasket.buildingId} · ${slot.totalCoils} แถบ)`
            : `Found ${slot.basketCode} (${slot.totalCoils} coils)`,
        });
        window.setTimeout(() => {
          engineRef.current?.focusBasket(slot.basketCode, parsedBasket.layer);
        }, 80);
        return;
      }
    }

    // 2. Search across all buildings (permanent slots + roadside overflow skids) for Batch No.
    for (const bId of BLUE_BASKET_BUILDINGS) {
      const bLayout = allBuildingLayouts[bId];
      const searchableSlots = [...bLayout.slots, ...bLayout.overflowSlots];
      for (const slot of searchableSlots) {
        const hitL1 = slot.layer1.coils.find((c) => c.batch.includes(q));
        const hitL2 = slot.layer2.coils.find((c) => c.batch.includes(q));
        const matchedCoil = hitL2 || hitL1;
        const matchedLayer: 1 | 2 = hitL2 ? 2 : 1;
        if (matchedCoil) {
          if (slot.isOverflow) {
            setShowOverflow(true);
          }
          setSelectedBuilding(bId);
          setRowFilter("ALL");
          setLayerFilter("ALL");
          setStatusFilter("ALL");
          setSelectedBasketCode(slot.basketCode);
          setSelectedLayer(matchedLayer);
          setFocusedBasketCode(slot.basketCode);
          setSearchFeedback({
            type: "found",
            message: isThai
              ? slot.isOverflow
                ? `พบ Batch ${matchedCoil.batch} ที่แคร่เสริมขอบถนน ${slot.basketCode} อาคาร ${bId} (${matchedCoil.widthMm} มม.)`
                : isCradleRackBuilding(bId)
                ? `พบ Batch ${matchedCoil.batch} ที่แคร่ ${slot.basketCode} (${matchedCoil.widthMm} มม.)`
                : `พบ Batch ${matchedCoil.batch} ที่ ${slot.basketCode} ชั้น ${matchedLayer} (${matchedCoil.widthMm} มม.)`
              : `Found ${matchedCoil.batch} at ${slot.basketCode}${slot.isOverflow || isCradleRackBuilding(bId) ? "" : ` Layer ${matchedLayer}`}`,
          });
          window.setTimeout(() => {
            engineRef.current?.focusBasket(slot.basketCode, matchedLayer);
          }, 80);
          return;
        }
      }
    }

    setSearchFeedback({
      type: "not_found",
      message: isThai
        ? `ไม่พบ Batch หรือรหัสตำแหน่ง "${q}" ในอาคาร E9, H2, F, E10`
        : `No Batch or Location "${q}" found in E9, H2, F, E10`,
    });
  };

  // Open Inbound Drawer (optionally pre-targeted to a specific basket + layer)
  const openInboundDrawer = (preset?: {
    buildingId: BlueBasketBuildingId;
    basketCode: string;
    layer: 1 | 2;
  }) => {
    setShowInboundDrawer(true);
    setCameraScanTarget(null);
    if (preset) {
      const presetSlot = allBuildingLayouts[preset.buildingId]?.slotByCode.get(
        preset.basketCode
      );
      const isL1Empty = !presetSlot || presetSlot.layer1.coils.length === 0;
      const targetLayer: 1 | 2 =
        isCradleRackBuilding(preset.buildingId) ||
        (preset.layer === 2 && isL1Empty)
          ? 1
          : preset.layer;
      setSelectedBuilding(preset.buildingId);
      setInboundBuilding(preset.buildingId);
      setInboundBasketInput(preset.basketCode);
      setInboundLayer(targetLayer);
      setInboundStep(1);
      setFocusedBasketCode(preset.basketCode);
      window.setTimeout(() => {
        engineRef.current?.focusBasket(preset.basketCode, targetLayer);
      }, 60);
    } else {
      setInboundBuilding(selectedBuilding);
      if (isCradleRackBuilding(selectedBuilding)) {
        setInboundLayer(1);
      }
      setInboundStep(1);
    }
  };

  // Step 1 Batch Scan submit
  const handleConfirmStep1Batch = (rawBatch?: string) => {
    const val = (rawBatch ?? inboundBatchInput).trim().toUpperCase();
    if (!val) return;
    setInboundBatchInput(val);
    const sap = sapMasterMap.get(val);
    const w = parseWidthMm(sap?.width);
    if (w !== null) {
      setInboundManualWidth(String(w));
    } else if (!parseWidthMm(inboundManualWidth)) {
      setInboundManualWidth(String(DEFAULT_FALLBACK_WIDTH_MM));
    }

    // If user already locked a target basket (continuous scanning), jump straight to Step 4 to review capacity & save!
    if (resolvedInboundBasketCode && inboundTargetSlot) {
      setInboundStep(4);
      engineRef.current?.focusBasket(resolvedInboundBasketCode, inboundLayer);
    } else {
      setInboundStep(2);
    }
  };

  // Step 3 Basket Code Scan submit
  const handleApplyBasketCodeInput = (rawCode?: string) => {
    const code = (rawCode ?? inboundBasketInput).trim().toUpperCase();
    if (!code) return;

    const parsed = parseBasketLocation(code);
    if (parsed) {
      const targetLayout = allBuildingLayouts[parsed.buildingId];
      if (!targetLayout.slotByCode.has(parsed.basketCode)) {
        setToastMessage({
          type: "error",
          text: isThai
            ? `ไม่พบเบอร์ตะกร้า ${parsed.basketCode} ในผังอาคาร ${parsed.buildingId} (สามารถเพิ่มแถว/ช่องได้ที่ "จัดการแถว A–D")`
            : `Basket ${parsed.basketCode} does not exist in ${parsed.buildingId}.`,
        });
        return;
      }
      setInboundBuilding(parsed.buildingId);
      setSelectedBuilding(parsed.buildingId);
      setInboundBasketInput(parsed.basketCode);
      setSelectedBasketCode(parsed.basketCode);
      setFocusedBasketCode(parsed.basketCode);

      const slot = targetLayout.slotByCode.get(parsed.basketCode)!;
      if (slot.isOverflow) {
        setShowOverflow(true);
      }
      const isL1Empty = slot.layer1.coils.length === 0;
      const isSingleTier =
        Boolean(slot.isOverflow) || isCradleRackBuilding(parsed.buildingId);
      // Pick layer from scanned suffix if specified, else smart default (E10 & OV are always layer 1;
      // blue baskets forbid L2 while L1 is empty)
      const hasExplicitLayer = /[-/_]?(?:L|LAYER|ชั้น)[12]$/.test(code);
      const requestedLayer2OnEmptyL1 =
        !isSingleTier &&
        hasExplicitLayer &&
        parsed.layer === 2 &&
        isL1Empty;

      const nextLayer: 1 | 2 =
        isSingleTier || isL1Empty
          ? 1
          : hasExplicitLayer
          ? parsed.layer
          : slot.layer1.status === "FULL" || slot.layer1.status === "OVERFLOW"
          ? 2
          : 1;

      if (requestedLayer2OnEmptyL1) {
        setToastMessage({
          type: "error",
          text: isThai
            ? `ห้ามวางตะกร้าที่มีงานบนชั้น 2 (${parsed.basketCode}-L2) เนื่องจากชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า — ระบบเปลี่ยนเป็นชั้น 1 (L1) ให้อัตโนมัติ`
            : `Cannot place on ${parsed.basketCode}-L2 while Layer 1 is empty. Switched to Layer 1.`,
        });
      }

      setInboundLayer(nextLayer);
      setInboundStep(4);
      window.setTimeout(() => {
        engineRef.current?.focusBasket(parsed.basketCode, nextLayer);
      }, 80);
      return;
    }

    setToastMessage({
      type: "error",
      text: isThai
        ? `รูปแบบรหัสตำแหน่งไม่ถูกต้อง กรุณาสแกนเช่น E9-A01, H2-B05, H-OV01, F-C10 หรือ E10-A01`
        : `Invalid location code. Expected format like E9-A01, H2-B05, H-OV01, F-C10, E10-A01.`,
    });
  };

  // Step 4 Save Inbound Record into Slit Stock + Update 3D Basket Immediately
  const handleSaveInboundPlacement = async () => {
    if (!normalizedInboundBatch || !inboundTargetSlot) return;
    if (!activeLayerValidation.ok) {
      setToastMessage({
        type: "error",
        text: isThai
          ? activeLayerValidation.reasonTh ||
            activeLayerValidation.warningTh ||
            "ไม่สามารถวางในตำแหน่งนี้ได้"
          : activeLayerValidation.reasonEn || "Invalid placement.",
      });
      return;
    }

    setIsSavingInbound(true);
    try {
      const targetIsCradle = isCradleRackBuilding(inboundTargetSlot.buildingId);
      const targetIsOverflow = Boolean(inboundTargetSlot.isOverflow);
      const targetIsSingleTier = targetIsCradle || targetIsOverflow;
      const effectiveLayer: 1 | 2 = targetIsSingleTier ? 1 : inboundLayer;
      if (
        !targetIsSingleTier &&
        effectiveLayer === 2 &&
        inboundTargetSlot.layer1.coils.length === 0
      ) {
        setToastMessage({
          type: "error",
          text: isThai
            ? "ห้ามวางตะกร้าที่มีงานบนชั้น 2 (L2) เนื่องจากชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า กรุณาวางงานบนชั้น 1 (L1) ก่อน"
            : "Cannot place a loaded basket on Layer 2 (L2) while Layer 1 (L1) is empty.",
        });
        setInboundLayer(1);
        setIsSavingInbound(false);
        return;
      }
      const canonicalLocation = targetIsSingleTier
        ? inboundTargetSlot.basketCode
        : formatBasketLayerLocation(
            inboundTargetSlot.basketCode,
            effectiveLayer
          );
      const nowTs = formatCurrentTimestamp();
      const sap = inboundSapItem;
      const weightKg =
        typeof sap?.weightKg === "number" && sap.weightKg > 0
          ? sap.weightKg
          : existingActiveRecordForBatch?.weightKg || 0;

      const recordId =
        existingActiveRecordForBatch?.id ||
        `IN-${normalizedInboundBatch}-${Date.now()}`;

      const newRecord: SlitBarcodeRecord = {
        ...(existingActiveRecordForBatch || {}),
        id: recordId,
        mode: "inbound",
        scanTimestamp: nowTs,
        batch: normalizedInboundBatch,
        machine: inboundMachine,
        inboundType: inboundMachine === "EXTERNAL" ? "external" : "internal",
        location: canonicalLocation,
        previousLocation:
          existingActiveRecordForBatch?.location &&
          existingActiveRecordForBatch.location !== canonicalLocation
            ? existingActiveRecordForBatch.location
            : "",
        hasSapData: Boolean(sap || existingActiveRecordForBatch?.hasSapData),
        width: String(effectiveInboundWidthMm),
        weightKg,
        unrestricted:
          sap?.unrestricted ||
          existingActiveRecordForBatch?.unrestricted ||
          (weightKg > 0 ? weightKg.toLocaleString() : ""),
        certThickness:
          sap?.certThickness || existingActiveRecordForBatch?.certThickness || "",
        grade: sap?.grade || existingActiveRecordForBatch?.grade || "",
        manufacturer:
          sap?.manufacturer || existingActiveRecordForBatch?.manufacturer || "",
        storageLocation:
          sap?.storageLocation ||
          existingActiveRecordForBatch?.storageLocation ||
          "",
        salesDoc: sap?.salesDoc || existingActiveRecordForBatch?.salesDoc || "",
        materialNo:
          sap?.materialNo || existingActiveRecordForBatch?.materialNo || "",
        targetThickness:
          sap?.targetThickness ||
          existingActiveRecordForBatch?.targetThickness ||
          "",
        qualityClass:
          sap?.qualityClass || existingActiveRecordForBatch?.qualityClass || "",
        description:
          sap?.description || existingActiveRecordForBatch?.description || "",
        coilNo: sap?.coilNo || existingActiveRecordForBatch?.coilNo || "",
        conditionText: targetIsOverflow
          ? "แคร่เสริมชั่วคราว 3D"
          : targetIsCradle
          ? "แคร่เหล็กสามเหลี่ยม E10 3D"
          : "ตะกร้าฟ้า 3D",
      };

      await saveInboundRecordToCloud(newRecord);
      onInboundRecordSaved?.(newRecord);
      onLogTransaction?.(
        targetIsOverflow
          ? "Overflow Skid 3D Inbound"
          : targetIsCradle
          ? "E10 Steel Cradle 3D Inbound"
          : "Blue Basket 3D Inbound",
        `Batch ${newRecord.batch} (${effectiveInboundWidthMm} mm) -> ${canonicalLocation}`
      );

      setSelectedBuilding(inboundTargetSlot.buildingId);
      setSelectedBasketCode(inboundTargetSlot.basketCode);
      setSelectedLayer(effectiveLayer);
      setFocusedBasketCode(inboundTargetSlot.basketCode);
      window.setTimeout(() => {
        engineRef.current?.focusBasket(
          inboundTargetSlot.basketCode,
          effectiveLayer
        );
      }, 90);

      setToastMessage({
        type: "success",
        text: isThai
          ? `บันทึก Batch ${newRecord.batch} (${effectiveInboundWidthMm} มม.) ลง ${canonicalLocation} เรียบร้อย · เหลือ ${activeLayerValidation.nextRemainingWidthMm.toLocaleString()} มม.`
          : `Saved ${newRecord.batch} to ${canonicalLocation} (${activeLayerValidation.nextRemainingWidthMm} mm left).`,
      });

      // Reset for next scan
      setInboundBatchInput("");
      setInboundManualWidth("");
      if (keepTargetAfterSave) {
        setInboundStep(1);
      } else {
        setInboundBasketInput("");
        setInboundLayer(1);
        setInboundStep(1);
      }
    } catch (err) {
      setToastMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการบันทึกข้อมูลลงคลาวด์",
      });
    } finally {
      setIsSavingInbound(false);
    }
  };

  // Delete a coil placement from Inspector
  const handleDeleteCoilRecord = async (record: SlitBarcodeRecord) => {
    try {
      await deleteRecordFromCloud("slit_inbound", record.id);
      onInboundRecordDeleted?.(record.id);
      onLogTransaction?.(
        "Blue Basket 3D Remove",
        `Removed Batch ${record.batch} from ${record.location}`
      );
      setConfirmDeleteRecordId(null);
      setToastMessage({
        type: "info",
        text: isThai
          ? `นำ Batch ${record.batch} ออกจาก ${record.location} เรียบร้อย`
          : `Removed ${record.batch} from ${record.location}`,
      });
    } catch {
      setToastMessage({
        type: "error",
        text: isThai
          ? "ไม่สามารถลบรายการได้ กรุณาลองใหม่อีกครั้ง"
          : "Failed to remove record.",
      });
    }
  };

  // Persist Row/Slot changes to Firestore
  const persistConfigUpdate = async (nextConfig: BlueBasketWarehouseConfig) => {
    setIsSavingLayout(true);
    setRowManagerError(null);
    setWarehouseConfig(nextConfig);
    try {
      await saveBlueBasketConfigToCloud(nextConfig);
      setToastMessage({
        type: "success",
        text: isThai
          ? `อัปเดตผังแถวตะกร้าฟ้า อาคาร ${selectedBuilding} เรียบร้อย`
          : `Updated building ${selectedBuilding} row layout.`,
      });
    } finally {
      setIsSavingLayout(false);
    }
  };

  const handleAddRow = async () => {
    const bCfg = warehouseConfig.buildings[selectedBuilding];
    const useOpposite =
      isDualRoadBuilding(selectedBuilding) && rowManagerSide === "opposite";
    const activeRows = useOpposite ? bCfg.oppositeRows || [] : bCfg.rows;
    const gateDisplay = useOpposite
      ? bCfg.oppositeGateId || H2_OPPOSITE_GATE_ID
      : selectedBuilding;

    const cleanId = (
      newRowLabel.trim() || getNextAvailableRowId(activeRows)
    )
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 4);

    if (!cleanId) {
      setRowManagerError(
        isThai ? "กรุณาระบุชื่อแถว เช่น E, F" : "Please enter a row label."
      );
      return;
    }
    if (activeRows.some((r) => r.rowId === cleanId)) {
      setRowManagerError(
        isThai
          ? `แถว ${cleanId} มีอยู่แล้วในฝั่งประตู ${gateDisplay}`
          : `Row ${cleanId} already exists in ${gateDisplay}.`
      );
      return;
    }

    const clampedSlots = Math.max(
      MIN_SLOTS_PER_ROW,
      Math.min(MAX_SLOTS_PER_ROW, Math.round(newRowSlots) || DEFAULT_SLOTS_PER_ROW)
    );
    const updatedRows = [...activeRows, { rowId: cleanId, slotCount: clampedSlots }];
    const nextConfig: BlueBasketWarehouseConfig = {
      ...warehouseConfig,
      buildings: {
        ...warehouseConfig.buildings,
        [selectedBuilding]: useOpposite
          ? {
              ...bCfg,
              oppositeGateId: bCfg.oppositeGateId || H2_OPPOSITE_GATE_ID,
              oppositeRows: updatedRows,
            }
          : {
              ...bCfg,
              rows: updatedRows,
            },
      },
      updatedAt: new Date().toISOString(),
    };
    setNewRowLabel("");
    setNewRowSlots(DEFAULT_SLOTS_PER_ROW);
    await persistConfigUpdate(nextConfig);
  };

  const handleChangeRowSlotCount = async (
    rowId: string,
    delta: number,
    side: "primary" | "opposite" = "primary"
  ) => {
    const bCfg = warehouseConfig.buildings[selectedBuilding];
    const useOpposite =
      isDualRoadBuilding(selectedBuilding) && side === "opposite";
    const activeRows = useOpposite ? bCfg.oppositeRows || [] : bCfg.rows;
    const targetRow = activeRows.find((r) => r.rowId === rowId);
    if (!targetRow) return;
    const nextCount = Math.max(
      MIN_SLOTS_PER_ROW,
      Math.min(MAX_SLOTS_PER_ROW, targetRow.slotCount + delta)
    );
    if (nextCount === targetRow.slotCount) return;

    // Prevent shrinking if active coils exist in the removed slots
    if (nextCount < targetRow.slotCount) {
      const blockedSlots = currentLayout.slots.filter(
        (s) =>
          s.side === side &&
          s.rowId === rowId &&
          s.slotNumber > nextCount &&
          s.hasAnyCoil
      );
      if (blockedSlots.length > 0) {
        setRowManagerError(
          isThai
            ? `ไม่สามารถลดจำนวนช่องแถว ${rowId} ได้ เนื่องจากช่อง ${blockedSlots
                .map((s) => s.basketCode)
                .join(", ")} ยังมีเหล็กสลิตวางอยู่`
            : `Cannot shrink row ${rowId}: active stock in ${blockedSlots
                .map((s) => s.basketCode)
                .join(", ")}.`
        );
        return;
      }
    }

    const updatedRows = activeRows.map((r) =>
      r.rowId === rowId ? { ...r, slotCount: nextCount } : r
    );
    const nextConfig: BlueBasketWarehouseConfig = {
      ...warehouseConfig,
      buildings: {
        ...warehouseConfig.buildings,
        [selectedBuilding]: useOpposite
          ? {
              ...bCfg,
              oppositeGateId: bCfg.oppositeGateId || H2_OPPOSITE_GATE_ID,
              oppositeRows: updatedRows,
            }
          : {
              ...bCfg,
              rows: updatedRows,
            },
      },
      updatedAt: new Date().toISOString(),
    };
    await persistConfigUpdate(nextConfig);
  };

  const handleDeleteRow = async (
    rowId: string,
    side: "primary" | "opposite" = "primary"
  ) => {
    const bCfg = warehouseConfig.buildings[selectedBuilding];
    const useOpposite =
      isDualRoadBuilding(selectedBuilding) && side === "opposite";
    const activeRows = useOpposite ? bCfg.oppositeRows || [] : bCfg.rows;
    if (activeRows.length <= 1) {
      setRowManagerError(
        isThai
          ? "ต้องมีแถวอย่างน้อย 1 แถวในแต่ละฝั่ง"
          : "At least 1 row must remain."
      );
      return;
    }

    const hasStockInRow = currentLayout.slots.some(
      (s) => s.side === side && s.rowId === rowId && s.hasAnyCoil
    );
    if (hasStockInRow) {
      setRowManagerError(
        isThai
          ? `ไม่สามารถลบแถว ${rowId} ได้ เนื่องจากยังมีแถบเหล็กสลิตจัดเก็บอยู่ กรุณาย้ายหรือเบิกออกก่อน`
          : `Cannot delete row ${rowId} while coils are stored in it.`
      );
      return;
    }

    const updatedRows = activeRows.filter((r) => r.rowId !== rowId);
    const nextConfig: BlueBasketWarehouseConfig = {
      ...warehouseConfig,
      buildings: {
        ...warehouseConfig.buildings,
        [selectedBuilding]: useOpposite
          ? {
              ...bCfg,
              oppositeGateId: bCfg.oppositeGateId || H2_OPPOSITE_GATE_ID,
              oppositeRows: updatedRows,
            }
          : {
              ...bCfg,
              rows: updatedRows,
            },
      },
      updatedAt: new Date().toISOString(),
    };
    if (selectedSlot?.rowId === rowId && selectedSlot?.side === side) {
      setSelectedBasketCode(null);
      setSelectedLayer(null);
    }
    await persistConfigUpdate(nextConfig);
  };

  const handleResetBuildingToDefault = async () => {
    const def = createDefaultBlueBasketConfig();
    const defBuilding = def.buildings[selectedBuilding];
    const defPrimaryLimit = new Map(
      defBuilding.rows.map((r) => [r.rowId, r.slotCount])
    );
    const defOppositeLimit = new Map(
      (defBuilding.oppositeRows || []).map((r) => [r.rowId, r.slotCount])
    );
    const hasStockOutsideDefault = currentLayout.slots.some((s) => {
      if (!s.hasAnyCoil) return false;
      const limit =
        s.side === "opposite"
          ? defOppositeLimit.get(s.rowId)
          : defPrimaryLimit.get(s.rowId);
      return limit === undefined || s.slotNumber > limit;
    });
    if (hasStockOutsideDefault) {
      setRowManagerError(
        isThai
          ? isCurrentCradle
            ? "ไม่สามารถรีเซ็ตเป็นแถว A (8 แคร่) ได้ เนื่องจากมีเหล็กวางอยู่ในช่องที่เกินค่าเริ่มต้น"
            : "ไม่สามารถรีเซ็ตเป็น A–D (แถวละ 10 ช่อง) ได้ เนื่องจากมีเหล็กวางอยู่ในแถวหรือช่องที่เกินค่าเริ่มต้น"
          : "Cannot reset while coils exist outside default slots."
      );
      return;
    }
    const nextConfig: BlueBasketWarehouseConfig = {
      ...warehouseConfig,
      buildings: {
        ...warehouseConfig.buildings,
        [selectedBuilding]: defBuilding,
      },
      updatedAt: new Date().toISOString(),
    };
    await persistConfigUpdate(nextConfig);
  };

  // Filtered basket picker list for Step 3 of Inbound Drawer (includes Roadside Overflow Skids!)
  const step3BasketOptions = useMemo(() => {
    if (inboundBasketRowFilter === "OV") {
      return inboundBuildingLayout.overflowSlots;
    }
    const baseSlots = inboundBuildingLayout.slots.filter((s) => {
      if (inboundBasketRowFilter === "ALL") return true;
      if (inboundBasketRowFilter.startsWith("GATE:")) {
        return s.gateId === inboundBasketRowFilter.slice(5);
      }
      if (inboundBasketRowFilter.includes(":")) {
        const [gId, rId] = inboundBasketRowFilter.split(":");
        return s.gateId === gId && s.rowId === rId;
      }
      return s.rowId === inboundBasketRowFilter;
    });
    return inboundBasketRowFilter === "ALL"
      ? [...baseSlots, ...inboundBuildingLayout.overflowSlots]
      : baseSlots;
  }, [inboundBuildingLayout, inboundBasketRowFilter]);

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col gap-2 select-none overflow-hidden">
      {/* Compact SAP Fiori Top Control Header + Unified KPI Strip */}
      <div className={`shrink-0 ${B3D_PANEL}`}>
        <div
          className="bg-[#f7f9fb] dark:bg-[#0d1b33] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2"
        >
          {/* Compact Title + Building Switcher */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-7 w-7 rounded-[4px] bg-[#eff4f8] border border-[#cde0ec] flex items-center justify-center text-[#087eaf] shrink-0 dark:bg-[#152847] dark:border-[#1e3a5f] dark:text-[#38bdf8]">
                  <Box className="w-3.5 h-3.5" />
                </div>
                <div className="leading-tight min-w-0">
                  <h2 className="text-[13px] font-bold tracking-tight text-[#1d2d3e] dark:text-slate-100 truncate">
                    {isThai
                      ? "Location 3D ตะกร้าฟ้า"
                      : "3D Blue Basket Location"}
                  </h2>
                  <p className="text-[10.5px] text-[#6a6d70] dark:text-slate-400 hidden sm:block">
                    {isCurrentCradle
                      ? isThai
                        ? "E10 แคร่เหล็กสามเหลี่ยมขา 2 ม. | แถว A ชิดผนังซ้าย + ถนนกลาง + Slitting Machine"
                        : "E10 2m Steel Cradle Rack | ROW A + Central Road + Slitting Machine"
                      : isDualRoadBuilding(selectedBuilding)
                      ? isThai
                        ? "อาคาร H2 · ประตู H2 ↔ ประตู H4 วางตรงข้ามกันมีถนนคั่นกลาง | ≤ 2,000 มม. | ซ้อนสูงสุด 2 ชั้น"
                        : "Building H2 · Gate H2 ↔ Gate H4 across Central Road | ≤ 2,000 mm | Max 2 Layers"
                      : isThai
                      ? "E9 · H2 (ประตู H2/H4) · F ตะกร้าฟ้า (2 ชั้น) | E10 แคร่เหล็ก | ≤ 2,000 มม."
                      : "E9 · H2 (Gate H2/H4) · F Blue Baskets (2 Layers) | E10 Steel Cradle | ≤ 2,000 mm"}
                  </p>
                </div>
              </div>

              {/* Mobile-only KPI Toggle Button (reclaims 3D viewport height when collapsed) */}
              <button
                type="button"
                onClick={() => setIsMobileKpiOpen((prev) => !prev)}
                aria-expanded={isMobileKpiOpen}
                aria-controls="slit3d-kpi-strip"
                className={`inline-flex sm:hidden h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isMobileKpiOpen
                    ? "border-[#087eaf] bg-[#087eaf] text-white dark:border-[#0284c7] dark:bg-[#0284c7]"
                    : "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#087eaf] hover:bg-[#eff4f8] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-200"
                }`}
              >
                <span>
                  {isMobileKpiOpen
                    ? isThai
                      ? "ซ่อน KPI"
                      : "Hide KPI"
                    : isThai
                    ? "ดู KPI (6)"
                    : "KPI (6)"}
                </span>
                {isMobileKpiOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
            </div>

            {/* Compact Segmented Building Tabs: E9, H2, F, E10 */}
            <div className="inline-flex flex-wrap items-center gap-0.5 rounded-[4px] border border-[#d9e0e5] bg-[#eff4f8] p-0.5 dark:border-[#1e3a5f] dark:bg-[#091224]">
              {BLUE_BASKET_BUILDINGS.map((bId) => {
                const bLayout = allBuildingLayouts[bId];
                const active = selectedBuilding === bId;
                const isCradle = isCradleRackBuilding(bId);
                const isDual = isDualRoadBuilding(bId);
                return (
                  <button
                    key={bId}
                    type="button"
                    onClick={() => {
                      setSelectedBuilding(bId);
                      setSelectedBasketCode(null);
                      setSelectedLayer(null);
                      setFocusedBasketCode(null);
                      setSearchFeedback(null);
                    }}
                    className={`inline-flex h-[26px] items-center gap-1 rounded-[3px] px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? isCradle
                          ? "bg-amber-600 text-white shadow-xs"
                          : "bg-[#087eaf] text-white shadow-xs dark:bg-[#0284c7]"
                        : "text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#162848] dark:hover:text-white"
                    }`}
                  >
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span>{isThai ? `อาคาร ${bId}` : bId}</span>
                    {isDual && (
                      <span
                        className={`text-[10px] font-bold ${
                          active
                            ? "text-sky-100"
                            : "text-[#087eaf] dark:text-cyan-300"
                        }`}
                      >
                        H2/H4
                      </span>
                    )}
                    {isCradle && (
                      <span
                        className={`text-[10px] font-bold ${
                          active
                            ? "text-amber-100"
                            : "text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {isThai ? "แคร่เหล็ก" : "Cradle"}
                      </span>
                    )}
                    <span
                      className={`font-mono text-[10.5px] font-bold tabular-nums ${
                        active
                          ? "text-white/90"
                          : "text-[#6a6d70] dark:text-sky-300"
                      }`}
                    >
                      ({bLayout.stats.totalCoils + bLayout.overflowStats.totalCoils})
                    </span>
                    {bLayout.overflowStats.skidsTotal > 0 && (
                      <span
                        className={`px-1 py-0.5 rounded-[2px] font-mono text-[9.5px] font-bold leading-none tabular-nums ${
                          active
                            ? "bg-amber-400 text-slate-950"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-500/25 dark:text-amber-300"
                        }`}
                        title={`แคร่เสริมขอบถนน ${bLayout.overflowStats.skidsTotal} ตัว`}
                      >
                        +OV{bLayout.overflowStats.skidsTotal}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Actions: Compact Search + 4-Step Inbound + Desktop Manage Rows & Reference */}
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <form
              onSubmit={handleSearchSubmit}
              className="flex h-[30px] items-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 flex-1 min-w-[140px] sm:flex-none sm:w-[215px] focus-within:border-[#087eaf] focus-within:ring-1 focus-within:ring-[#087eaf]/25 dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:focus-within:border-[#38bdf8]"
            >
              <Search className="w-3.5 h-3.5 text-[#6a6d70] dark:text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isThai
                    ? "ค้นหา Batch / E9-A01 / H-OV01"
                    : "Search Batch / E9-A01 / H-OV01"
                }
                className="bg-transparent !text-[11.5px] font-medium text-[#1d2d3e] dark:text-slate-100 placeholder:text-[#83919c] dark:placeholder:text-slate-500 outline-none w-full"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchFeedback(null);
                    setFocusedBasketCode(null);
                  }}
                  className="text-[#6a6d70] hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              <button
                type="submit"
                className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[3px] bg-[#eff4f8] hover:bg-[#dcebf4] text-[#087eaf] dark:bg-[#162848] dark:hover:bg-[#1e3a5f] dark:text-sky-300 cursor-pointer shrink-0 transition-colors"
                title={isThai ? "ค้นหาและโฟกัส" : "Find & Focus"}
              >
                <Crosshair className="w-3 h-3" />
              </button>
            </form>

            <button
              type="button"
              onClick={() =>
                showInboundDrawer
                  ? setShowInboundDrawer(false)
                  : openInboundDrawer()
              }
              className={
                showInboundDrawer
                  ? `${B3D_BTN_SUCCESS} ring-1 ring-emerald-500/40`
                  : B3D_BTN_SUCCESS
              }
            >
              <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isThai ? "รับเข้าลงตะกร้าฟ้า" : "Inbound to Basket"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRowManagerError(null);
                setNewRowLabel(
                  getNextAvailableRowId(currentLayout.config.rows)
                );
                setShowRowManager(true);
              }}
              className={B3D_BTN_SECONDARY.replace(
                "inline-flex",
                "hidden sm:inline-flex"
              )}
            >
              <Settings2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{isThai ? "จัดการแถว A–D" : "Manage Rows"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowReferenceModal(true)}
              className={B3D_BTN_SECONDARY.replace(
                "inline-flex",
                "hidden sm:inline-flex"
              )}
              title={isThai ? "ดูภาพแบบตะกร้าฟ้าอ้างอิง" : "View Basket Reference"}
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#087eaf] dark:text-sky-400 shrink-0" />
              <span className="hidden md:inline">
                {isThai ? "แบบตะกร้า" : "Reference"}
              </span>
            </button>
          </div>
        </div>

        {/* Unified Compact Divided KPI Strip (Hidden by default on mobile to maximize 3D space; toggleable via ดู KPI) */}
        <div
          id="slit3d-kpi-strip"
          className={`${
            isMobileKpiOpen ? "grid" : "hidden"
          } sm:grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-t border-[#d9e0e5] dark:border-[#1e3a5f] divide-x divide-y lg:divide-y-0 divide-[#e5eaee] dark:divide-[#1e3a5f] bg-white dark:bg-[#111e38]`}
        >
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
            <span className="text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400 truncate">
              {isThai ? "ช่องใช้งาน" : "Occupied"}
            </span>
            <span className="font-mono text-[12.5px] font-bold text-[#1d2d3e] dark:text-white tabular-nums whitespace-nowrap shrink-0">
              {currentLayout.stats.occupiedSlots}/{currentLayout.stats.totalSlots}
            </span>
          </div>

          <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400 truncate">
              <Layers
                className={`w-3 h-3 shrink-0 ${
                  isCurrentCradle
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-[#087eaf] dark:text-sky-400"
                }`}
              />
              <span className="truncate">
                {isCurrentCradle
                  ? isThai
                    ? "รูปแบบวาง"
                    : "Rack"
                  : isThai
                  ? "ซ้อน 2 ชั้น"
                  : "2-Layer"}
              </span>
            </span>
            <span
              className={`font-mono text-[12.5px] font-bold tabular-nums whitespace-nowrap shrink-0 ${
                isCurrentCradle
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-[#087eaf] dark:text-sky-300"
              }`}
            >
              {isCurrentCradle
                ? isThai
                  ? "แคร่ 2 ม. (1 ชั้น)"
                  : "2m (1-Tier)"
                : `${currentLayout.stats.stacked2LayerCount} จุด`}
            </span>
          </div>

          <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400 truncate">
              <Package className="w-3 h-3 text-[#107e3e] dark:text-emerald-400 shrink-0" />
              <span className="truncate">{isThai ? "แถบสลิต" : "Coils"}</span>
            </span>
            <span className="font-mono text-[12.5px] font-bold text-[#107e3e] dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
              {currentLayout.stats.totalCoils.toLocaleString()} แถบ
            </span>
          </div>

          <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400 truncate">
              <Scale className="w-3 h-3 text-[#087eaf] dark:text-blue-400 shrink-0" />
              <span className="truncate">{isThai ? "น้ำหนักรวม" : "Weight"}</span>
            </span>
            <span className="font-mono text-[12.5px] font-bold text-[#1d2d3e] dark:text-slate-100 tabular-nums whitespace-nowrap shrink-0">
              {currentLayout.stats.totalWeightTons.toFixed(2)} ตัน
            </span>
          </div>

          <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400 truncate">
              <Ruler className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">{isThai ? "เต็มเฉลี่ย" : "Avg Fill"}</span>
            </span>
            <span className="font-mono text-[12.5px] font-bold text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap shrink-0">
              {currentLayout.stats.avgUtilizationPercent}%
            </span>
          </div>

          <div className="px-2.5 py-1.5 flex items-center justify-between gap-1.5 min-w-0">
            <span className="text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400 truncate">
              {isThai ? "เต็ม / ใกล้เต็ม" : "Full / Near"}
            </span>
            <span className="font-mono text-[12.5px] font-bold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap shrink-0">
              {currentLayout.stats.fullLayers}
              <span className="text-amber-600 dark:text-amber-400">
                /{currentLayout.stats.nearFullLayers}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Split Workspace: Fills 100% Remaining Viewport Height (Zero Page Scrollbar) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-2 items-stretch overflow-hidden">
        {/* 3D Interactive Canvas Container */}
        <div
          className={`relative h-full min-h-0 rounded-[6px] border border-[#d9e0e5] dark:border-[#1e3a5f] bg-[#091224] overflow-hidden shadow-sm ${
            showInboundDrawer || selectedSlot
              ? "xl:col-span-8"
              : "xl:col-span-12"
          }`}
        >
          {/* Three.js Canvas Host */}
          <div ref={canvasHostRef} className="w-full h-full" />

          {/* WebGL Error Fallback */}
          {webglError && (
            <div className="absolute inset-0 bg-[#091224] flex flex-col items-center justify-center p-6 text-center z-30">
              <AlertTriangle className="w-9 h-9 text-amber-400 mb-2.5" />
              <h3 className="text-sm font-bold text-white mb-1">
                {isThai ? "ไม่สามารถแสดงผลฉาก 3D ได้" : "Unable to render 3D Scene"}
              </h3>
              <p className="text-xs text-slate-400 max-w-md">{webglError}</p>
            </div>
          )}

          {/* Top-Left Compact Building Tag + Stacked Roadside Overflow HUD */}
          <div className="absolute top-2 left-2 z-10 pointer-events-none flex flex-col items-start gap-1.5 max-w-[calc(100%-16px)]">
            <div className="px-2 py-1 rounded-[4px] bg-[#0d1b33]/95 border border-[#1e3a5f] text-[10.5px] font-semibold text-slate-100 flex items-center gap-1.5 shadow-sm">
              <span
                className={`w-2 h-2 rounded-[2px] shrink-0 ${
                  isCurrentCradle ? "bg-amber-400" : "bg-[#38bdf8]"
                }`}
              />
              <span>
                {currentLayout.dualRoadLayout
                  ? `อาคาร ${selectedBuilding} · ประตู ${currentLayout.dualRoadLayout.primaryGateId} ↔ ประตู ${currentLayout.dualRoadLayout.oppositeGateId} (ถนนคั่นกลาง)`
                  : `${BLUE_BASKET_BUILDING_META[selectedBuilding].nameTh} · แถว ${currentLayout.config.rows
                      .map((r) => r.rowId)
                      .join(", ")}${
                      isCurrentCradle ? " · ถนนกลาง · Slitting Machine" : ""
                    }`}
              </span>
            </div>
            {currentLayout.overflowStats.skidsTotal > 0 && (
              <div className="pointer-events-auto flex items-center gap-1.5 px-2 py-1 rounded-[4px] bg-amber-950/95 border border-amber-500/70 text-[10.5px] font-semibold text-amber-200 shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setShowOverflow(true);
                    const firstOv = currentLayout.overflowSlots[0];
                    if (firstOv) {
                      setSelectedBasketCode(firstOv.basketCode);
                      setSelectedLayer(1);
                      setFocusedBasketCode(firstOv.basketCode);
                      window.setTimeout(() => {
                        engineRef.current?.focusBasket(firstOv.basketCode, 1);
                      }, 50);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 hover:text-white cursor-pointer transition-colors"
                  title={
                    isThai
                      ? "คลิกเพื่อซูมไปโซนแคร่เสริมขอบถนน"
                      : "Click to focus roadside overflow zone"
                  }
                >
                  <span className="w-2 h-2 rounded-[2px] bg-amber-400 shrink-0" />
                  <span>
                    {isThai ? "แคร่เสริมขอบถนน (OV):" : "Roadside OV:"}{" "}
                    <strong className="font-mono text-white tabular-nums">
                      {currentLayout.overflowStats.skidsUsed}/
                      {currentLayout.overflowStats.skidsTotal}
                    </strong>{" "}
                    {isThai ? "ตัว" : "skids"} ·{" "}
                    <strong className="font-mono text-amber-300 tabular-nums">
                      {currentLayout.overflowStats.totalCoils}
                    </strong>{" "}
                    {isThai ? "แถบ" : "coils"} ·{" "}
                    <strong className="font-mono text-amber-300 tabular-nums">
                      {currentLayout.overflowStats.totalWeightTons.toFixed(2)}
                    </strong>{" "}
                    {isThai ? "ตัน" : "t"}
                  </span>
                </button>
                <span className="h-3 w-px bg-amber-500/40" />
                <button
                  type="button"
                  onClick={() => setShowOverflow((v) => !v)}
                  className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold cursor-pointer transition-colors ${
                    showOverflow
                      ? "bg-amber-500/25 text-amber-200 hover:bg-amber-500/40"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {showOverflow
                    ? isThai
                      ? "ซ่อน OV"
                      : "Hide OV"
                    : isThai
                    ? "แสดง OV"
                    : "Show OV"}
                </button>
              </div>
            )}
            {showInboundDrawer && (
              <div className="px-2 py-1 rounded-[4px] bg-emerald-950/95 border border-emerald-600/60 text-[10.5px] font-semibold text-emerald-300 shadow-sm">
                {isCurrentCradle
                  ? isThai
                    ? "คลิกแคร่เหล็กในฉาก 3D เพื่อเลือกช่องรับเข้าได้ทันที"
                    : "Click any 3D steel cradle to pick inbound slot"
                  : isThai
                  ? "คลิกตะกร้าหรือแคร่เสริมในฉาก 3D เพื่อเลือกช่องรับเข้าได้ทันที"
                  : "Click any 3D basket or overflow skid to pick inbound slot"}
              </div>
            )}
          </div>

          {/* Bottom-Right Floating Search Feedback & Toast Banners (Never overlaps Top-Left HUD) */}
          {(searchFeedback || toastMessage) && (
            <div className="absolute bottom-2 right-2 z-20 flex flex-col items-end gap-1.5 max-w-md">
              {searchFeedback && (
                <div
                  className={`px-2.5 py-1.5 rounded-[4px] text-[11.5px] font-semibold flex items-center gap-2 border shadow-md ${
                    searchFeedback.type === "found"
                      ? "bg-[#0d1b33]/95 text-purple-200 border-purple-500/60"
                      : "bg-[#0d1b33]/95 text-rose-200 border-rose-500/60"
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5 shrink-0" />
                  <span>{searchFeedback.message}</span>
                  <button
                    type="button"
                    onClick={() => setSearchFeedback(null)}
                    className="ml-1 opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {toastMessage && (
                <div
                  className={`px-2.5 py-1.5 rounded-[4px] text-[11.5px] font-semibold flex items-center gap-2 border shadow-md ${
                    toastMessage.type === "success"
                      ? "bg-[#0d1b33]/95 text-emerald-200 border-emerald-500/60"
                      : toastMessage.type === "error"
                      ? "bg-[#0d1b33]/95 text-rose-200 border-rose-500/60"
                      : "bg-[#0d1b33]/95 text-sky-200 border-sky-500/60"
                  }`}
                >
                  {toastMessage.type === "success" ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  )}
                  <span>{toastMessage.text}</span>
                  <button
                    type="button"
                    onClick={() => setToastMessage(null)}
                    className="ml-1 opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Compact Hover Tooltip */}
          {hoverInfo && (
            <div
              className="fixed z-40 pointer-events-none rounded-[6px] bg-[#0d1b33] border border-[#1e3a5f] px-2.5 py-2 text-[11px] text-slate-100 shadow-xl min-w-[195px]"
              style={{
                left: Math.min(
                  hoverInfo.clientX + 16,
                  typeof window !== "undefined" ? window.innerWidth - 230 : 800
                ),
                top: Math.max(hoverInfo.clientY - 12, 12),
              }}
            >
              <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-[#1e3a5f]">
                <span
                  className={`font-mono font-bold ${
                    hoverInfo.slot.isOverflow ||
                    isCradleRackBuilding(hoverInfo.slot.buildingId)
                      ? "text-amber-300"
                      : hoverInfo.slot.side === "opposite"
                      ? "text-cyan-300"
                      : "text-sky-300"
                  }`}
                >
                  {hoverInfo.slot.basketCode}
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-[3px] ${
                    hoverInfo.slot.isOverflow
                      ? "bg-amber-600/30 text-amber-200 border border-amber-500/40"
                      : "bg-[#162848] text-slate-300"
                  }`}
                >
                  {hoverInfo.slot.isOverflow
                    ? isThai
                      ? "แคร่เสริมขอบถนน"
                      : "Overflow Skid"
                    : isCradleRackBuilding(hoverInfo.slot.buildingId)
                    ? isThai
                      ? "แคร่เหล็ก 2 ม."
                      : "2m Cradle"
                    : isDualRoadBuilding(hoverInfo.slot.buildingId)
                    ? isThai
                      ? `ประตู ${hoverInfo.slot.gateId} · ชั้น ${hoverInfo.layer}`
                      : `Gate ${hoverInfo.slot.gateId} · L${hoverInfo.layer}`
                    : isThai
                    ? `ชั้น ${hoverInfo.layer}`
                    : `L${hoverInfo.layer}`}
                </span>
              </div>
              {hoverInfo.slot.isOverflow ||
              isCradleRackBuilding(hoverInfo.slot.buildingId) ? (
                <div className="space-y-0.5 text-[10.5px]">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-400">
                      {hoverInfo.slot.isOverflow
                        ? "แคร่เสริม (1 ชั้น):"
                        : "แคร่ขา 2 ม.:"}
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {hoverInfo.slot.isOverflow ? (
                        <>
                          {hoverInfo.slot.layer1.usedWidthMm.toLocaleString()} มม. (
                          {hoverInfo.slot.layer1.coils.length} แถบ · ไม่จำกัด)
                        </>
                      ) : (
                        <>
                          {hoverInfo.slot.layer1.usedWidthMm.toLocaleString()} /{" "}
                          {MAX_BASKET_WIDTH_MM} มม. (
                          {hoverInfo.slot.layer1.coils.length} แถบ)
                        </>
                      )}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-0.5 text-[10.5px]">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-400">ชั้น 1 (ฐาน):</span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {hoverInfo.slot.layer1.usedWidthMm.toLocaleString()} /{" "}
                      {MAX_BASKET_WIDTH_MM} มม. (
                      {hoverInfo.slot.layer1.coils.length} แถบ)
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-400">ชั้น 2 (ซ้อน):</span>
                    <span className="font-mono font-bold text-sky-300 tabular-nums">
                      {hoverInfo.slot.layer2.usedWidthMm.toLocaleString()} /{" "}
                      {MAX_BASKET_WIDTH_MM} มม. (
                      {hoverInfo.slot.layer2.coils.length} แถบ)
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Compact Collapsible Bottom 3D Control Dock (แถบควบคุม 3D) */}
          <div className="absolute bottom-2 left-2 right-2 z-20 flex flex-col items-start pointer-events-none">
            <div className="pointer-events-auto">
              <button
                type="button"
                onClick={() => setDockVisible((v) => !v)}
                className={`inline-flex h-[26px] items-center gap-1.5 bg-[#0d1b33]/95 border border-[#1e3a5f] px-2.5 !text-[11px] font-semibold leading-none text-slate-200 hover:border-[#38bdf8] hover:text-white whitespace-nowrap shrink-0 cursor-pointer shadow-md transition-colors ${
                  dockVisible
                    ? "rounded-t-[4px] border-b-0"
                    : "rounded-[4px]"
                }`}
              >
                <SlidersHorizontal className="w-3 h-3 text-[#38bdf8] shrink-0" />
                <span>{isThai ? "แถบควบคุม 3D" : "3D Controls"}</span>
                {dockVisible ? (
                  <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" />
                ) : (
                  <ChevronUp className="w-3 h-3 shrink-0 text-slate-400" />
                )}
              </button>
            </div>

            {dockVisible && (
              <div className="pointer-events-auto w-fit max-w-full rounded-b-[6px] rounded-tr-[6px] rounded-tl-none bg-[#0d1b33]/95 border border-[#1e3a5f] px-2.5 py-2 shadow-xl space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Segmented Camera Presets */}
                  <div className="inline-flex flex-wrap items-center gap-0.5 rounded-[4px] border border-[#1e3a5f] bg-[#081020] p-0.5">
                    {(
                      [
                        { id: "isometric", label: "Isometric" },
                        { id: "top", label: "Top" },
                        { id: "front", label: "Front" },
                        { id: "side", label: "Side" },
                        { id: "reset", label: "Reset" },
                      ] as const
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => handleCameraPreset(cam.id)}
                        className={`inline-flex h-[24px] items-center gap-1 rounded-[3px] px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          activeCameraPreset === cam.id
                            ? "bg-[#087eaf] text-white"
                            : "text-slate-300 hover:bg-[#152544] hover:text-white"
                        }`}
                      >
                        {cam.id === "reset" && (
                          <RotateCcw className="w-3 h-3 shrink-0" />
                        )}
                        <span>{cam.label}</span>
                      </button>
                    ))}
                  </div>

                  <span className="hidden sm:block h-4 w-px bg-[#1e3a5f]" />

                  {/* Compact Filters: Row / Layer / Status */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={rowFilter}
                      onChange={(e) => setRowFilter(e.target.value)}
                      className={B3D_DOCK_SELECT}
                    >
                      {currentLayout.dualRoadLayout ? (
                        <>
                          <option value="ALL">
                            ทั้งหมด (ประตู{" "}
                            {currentLayout.dualRoadLayout.primaryGateId} +{" "}
                            {currentLayout.dualRoadLayout.oppositeGateId})
                          </option>
                          <option
                            value={`GATE:${currentLayout.dualRoadLayout.primaryGateId}`}
                          >
                            เฉพาะฝั่งประตู{" "}
                            {currentLayout.dualRoadLayout.primaryGateId}
                          </option>
                          <option
                            value={`GATE:${currentLayout.dualRoadLayout.oppositeGateId}`}
                          >
                            เฉพาะฝั่งประตู{" "}
                            {currentLayout.dualRoadLayout.oppositeGateId}
                          </option>
                          {currentLayout.rowPositions.map((rp) => (
                            <option
                              key={`${rp.gateId}:${rp.rowId}`}
                              value={`${rp.gateId}:${rp.rowId}`}
                            >
                              ประตู {rp.gateId} · แถว {rp.rowId} ({rp.slotCount}{" "}
                              ช่อง)
                            </option>
                          ))}
                        </>
                      ) : (
                        <>
                          <option value="ALL">แถวทั้งหมด</option>
                          {currentLayout.config.rows.map((r) => (
                            <option key={r.rowId} value={r.rowId}>
                              แถว {r.rowId} ({r.slotCount} ช่อง)
                            </option>
                          ))}
                        </>
                      )}
                      {currentLayout.overflowSlots.length > 0 && (
                        <option value="OV">
                          โซนขอบถนน · แคร่เสริม OV ({currentLayout.overflowSlots.length}{" "}
                          ตัว)
                        </option>
                      )}
                    </select>

                    {!isCurrentCradle && (
                      <select
                        value={layerFilter}
                        onChange={(e) =>
                          setLayerFilter(e.target.value as "ALL" | "1" | "2")
                        }
                        className={B3D_DOCK_SELECT}
                      >
                        <option value="ALL">ทุกชั้น (ชั้น 1–2)</option>
                        <option value="1">เฉพาะชั้น 1 (ฐานล่าง)</option>
                        <option value="2">เฉพาะชั้น 2 (ซ้อนบน)</option>
                      </select>
                    )}

                    <select
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(
                          e.target.value as
                            | "ALL"
                            | "EMPTY"
                            | "OCCUPIED"
                            | "NEAR_FULL_OR_FULL"
                        )
                      }
                      className={B3D_DOCK_SELECT}
                    >
                      <option value="ALL">สถานะทั้งหมด</option>
                      <option value="EMPTY">เฉพาะช่องว่าง</option>
                      <option value="OCCUPIED">เฉพาะที่มีเหล็ก</option>
                      <option value="NEAR_FULL_OR_FULL">
                        ใกล้เต็ม / เต็ม 2 ม.
                      </option>
                    </select>
                  </div>
                </div>

                {/* Slim Compact Color Legend */}
                <div className="pt-1.5 border-t border-[#1e3a5f]/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] text-slate-300">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-emerald-500 shrink-0" />
                      {isCurrentCradle
                        ? "แคร่เปล่า (0)"
                        : "ว่าง (0 มม.)"}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-sky-400 shrink-0" />
                      กำลังบรรจุ (&lt;1,600)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-amber-500 shrink-0" />
                      ใกล้เต็ม (1,600–1,999)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-rose-500 shrink-0" />
                      เต็ม (2,000)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-orange-500 shrink-0" />
                      แคร่เสริมขอบถนน (OV)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-purple-500 shrink-0" />
                      เลือก/ค้นพบ
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {isCurrentCradle
                      ? "ลากหมุน · เลื่อนซูม · คลิกแคร่เหล็กดูรายละเอียด"
                      : "ลากหมุน · เลื่อนซูม · คลิกตะกร้าดูชั้น 1–2"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Side Panel: 4-Step Guided Inbound Drawer OR Basket Layer 1/2 Inspector */}
        {(showInboundDrawer || selectedSlot) && (
          <div
            className={`xl:col-span-4 h-full min-h-0 flex flex-col ${B3D_PANEL}`}
          >
            {/* Mode Toggle Header */}
            <div
              className={`${B3D_PANEL_HEADER} px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0`}
            >
              <div className="inline-flex items-center gap-0.5 rounded-[4px] border border-[#d9e0e5] bg-[#eff4f8] p-0.5 dark:border-[#1e3a5f] dark:bg-[#091224]">
                <button
                  type="button"
                  onClick={() => setShowInboundDrawer(true)}
                  className={`inline-flex h-[26px] items-center gap-1 rounded-[3px] px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    showInboundDrawer
                      ? "bg-[#107e3e] text-white dark:bg-emerald-600"
                      : "text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#162848] dark:hover:text-white"
                  }`}
                >
                  <ScanBarcode className="w-3 h-3 shrink-0" />
                  <span>รับเข้า 4 สเต็ป</span>
                </button>
                {selectedSlot && (
                  <button
                    type="button"
                    onClick={() => setShowInboundDrawer(false)}
                    className={`inline-flex h-[26px] items-center gap-1 rounded-[3px] px-2 !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      !showInboundDrawer
                        ? "bg-[#087eaf] text-white dark:bg-[#0284c7]"
                        : "text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#162848] dark:hover:text-white"
                    }`}
                  >
                    <Layers className="w-3 h-3 shrink-0" />
                    <span>รายละเอียด {selectedSlot.basketCode}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowInboundDrawer(false);
                  setSelectedBasketCode(null);
                  setSelectedLayer(null);
                  setCameraScanTarget(null);
                }}
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-[#d9e0e5] bg-white text-[#6a6d70] hover:border-[#087eaf] hover:text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-400 dark:hover:border-[#38bdf8] dark:hover:text-white cursor-pointer transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* PANEL A: 4-Step Guided Inbound Flow */}
            {showInboundDrawer ? (
              <div className="p-2.5 overflow-y-auto flex-1 space-y-2.5">
                {/* 4-Step Progress Indicator: สแกน Batch >> อาคาร >> สแกนเบอร์ตะกร้า >> เลือกชั้น */}
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { step: 1 as const, label: "1. สแกน Batch" },
                      { step: 2 as const, label: "2. อาคาร" },
                      { step: 3 as const, label: "3. เบอร์ตะกร้า" },
                      { step: 4 as const, label: "4. เลือกชั้น" },
                    ] as const
                  ).map((item) => {
                    const isCurrent = inboundStep === item.step;
                    const isDone =
                      (item.step === 1 && Boolean(normalizedInboundBatch)) ||
                      (item.step === 2 && inboundStep > 2) ||
                      (item.step === 3 && Boolean(inboundTargetSlot)) ||
                      false;
                    return (
                      <button
                        key={item.step}
                        type="button"
                        onClick={() => setInboundStep(item.step)}
                        className={`h-[26px] px-1 rounded-[4px] !text-[10.5px] font-semibold text-center border transition-colors cursor-pointer truncate ${
                          isCurrent
                            ? "bg-[#107e3e]/10 border-[#107e3e] text-[#107e3e] dark:bg-emerald-600/25 dark:border-emerald-400 dark:text-emerald-200"
                            : isDone
                            ? "bg-[#087eaf]/10 border-[#087eaf]/40 text-[#087eaf] dark:bg-blue-600/15 dark:border-blue-500/40 dark:text-sky-200"
                            : "bg-[#f7f9fb] border-[#d9e0e5] text-[#6a6d70] hover:text-[#1d2d3e] dark:bg-[#0c1930] dark:border-[#1e3a5f] dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {/* Camera Barcode Scanner Inline Widget */}
                {cameraScanTarget && (
                  <div className="rounded-[6px] border border-[#087eaf]/50 bg-[#f7f9fb] dark:border-sky-500/50 dark:bg-[#0c1930] p-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#087eaf] dark:text-sky-300">
                        {cameraScanTarget === "batch"
                          ? "กำลังสแกนบาร์โค้ด Batch..."
                          : "กำลังสแกนเบอร์ตะกร้า (เช่น E9-A01)..."}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCameraScanTarget(null)}
                        className="text-[11px] font-semibold text-[#6a6d70] hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:text-white cursor-pointer"
                      >
                        ปิดกล้อง
                      </button>
                    </div>
                    <CameraBarcodeScanner
                      isThai={isThai}
                      onClose={() => setCameraScanTarget(null)}
                      onScan={(text) => {
                        const cleaned = text.trim().toUpperCase();
                        setCameraScanTarget(null);
                        if (cameraScanTarget === "batch") {
                          handleConfirmStep1Batch(cleaned);
                        } else {
                          handleApplyBasketCodeInput(cleaned);
                        }
                      }}
                    />
                  </div>
                )}

                {/* STEP 1: สแกน Batch */}
                <div
                  className={`rounded-[6px] border p-2.5 space-y-2 ${
                    inboundStep === 1
                      ? "border-[#107e3e]/70 bg-white dark:border-emerald-500/60 dark:bg-[#0c1930]"
                      : "border-[#d9e0e5] bg-[#f7f9fb]/70 dark:border-[#1e3a5f] dark:bg-[#0c1930]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-[#107e3e] dark:text-emerald-400">
                      ขั้นที่ 1 · สแกน Batch เหล็กสลิต
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCameraScanTarget(
                          cameraScanTarget === "batch" ? null : "batch"
                        )
                      }
                      className={B3D_BTN_COMPACT}
                    >
                      <Camera className="w-3 h-3 text-[#087eaf] dark:text-sky-400 shrink-0" />
                      <span>กล้องสแกน</span>
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      ref={batchInputRef}
                      type="text"
                      value={inboundBatchInput}
                      onChange={(e) => {
                        const v = e.target.value.toUpperCase();
                        setInboundBatchInput(v);
                        const sap = sapMasterMap.get(v.trim());
                        const w = parseWidthMm(sap?.width);
                        if (w !== null) setInboundManualWidth(String(w));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleConfirmStep1Batch();
                        }
                      }}
                      placeholder="ยิงบาร์โค้ดหรือพิมพ์ Batch (เช่น 26SL00189A)"
                      className={`flex-1 font-mono font-bold ${B3D_INPUT}`}
                    />
                    <button
                      type="button"
                      disabled={!normalizedInboundBatch}
                      onClick={() => handleConfirmStep1Batch()}
                      className={B3D_BTN_SUCCESS}
                    >
                      <span>ถัดไป</span>
                      <ArrowRight className="w-3 h-3 shrink-0" />
                    </button>
                  </div>

                  {/* Machine Source Quick Chips */}
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400 mr-0.5">
                      รับจาก:
                    </span>
                    {INBOUND_MACHINES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setInboundMachine(m)}
                        className={`h-[22px] px-2 rounded-[3px] !text-[10.5px] font-semibold cursor-pointer transition-colors ${
                          inboundMachine === m
                            ? "bg-[#087eaf] text-white dark:bg-[#0284c7]"
                            : "bg-[#eff4f8] text-[#4a5568] hover:text-[#1d2d3e] dark:bg-[#162848] dark:text-slate-400 dark:hover:text-white"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  {/* SAP Data Preview + Width Control */}
                  {normalizedInboundBatch && (
                    <div className="rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#111e38] p-2 space-y-2">
                      {inboundSapItem ? (
                        <div className="grid grid-cols-2 gap-1 text-[11px]">
                          <div>
                            <span className="text-[#6a6d70] dark:text-slate-400">
                              เกรด:
                            </span>{" "}
                            <span className="font-bold text-[#1d2d3e] dark:text-white">
                              {inboundSapItem.grade || "-"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#6a6d70] dark:text-slate-400">
                              หนา:
                            </span>{" "}
                            <span className="font-mono font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                              {inboundSapItem.certThickness || "-"} มม.
                            </span>
                          </div>
                          <div>
                            <span className="text-[#6a6d70] dark:text-slate-400">
                              น้ำหนัก:
                            </span>{" "}
                            <span className="font-mono font-bold text-[#107e3e] dark:text-emerald-300 tabular-nums">
                              {(inboundSapItem.weightKg || 0).toLocaleString()}{" "}
                              กก.
                            </span>
                          </div>
                          <div>
                            <span className="text-[#6a6d70] dark:text-slate-400">
                              หน้ากว้าง SAP:
                            </span>{" "}
                            <span className="font-mono font-bold text-[#087eaf] dark:text-sky-300 tabular-nums">
                              {sapWidthMm !== null
                                ? `${sapWidthMm.toLocaleString()} มม.`
                                : "ไม่ระบุ"}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            ยังไม่พบข้อมูล SAP สำหรับ Batch นี้ — กรุณาระบุหน้ากว้าง (มม.) ด้านล่างเพื่อตรวจเงื่อนไขไม่เกิน 2,000 มม.
                          </span>
                        </div>
                      )}

                      {existingActiveRecordForBatch && (
                        <div className="text-[11px] text-[#087eaf] dark:text-sky-300 bg-[#eff4f8] dark:bg-sky-500/10 border border-[#cde0ec] dark:border-sky-500/30 rounded-[4px] px-2 py-1">
                          Batch นี้มีในระบบแล้วที่{" "}
                          <strong>{existingActiveRecordForBatch.location}</strong>{" "}
                          — หากยืนยันจะอัปเดตย้ายมาลงตะกร้าใหม่ทันที
                        </div>
                      )}

                      {/* Width (mm) input + presets */}
                      <div className="space-y-1.5 pt-1.5 border-t border-[#e5eaee] dark:border-[#1e3a5f]">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-semibold text-[#4a5568] dark:text-slate-300">
                            หน้ากว้างแถบสลิต (มม.):
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={10}
                              max={2000}
                              step={1}
                              value={inboundManualWidth || effectiveInboundWidthMm}
                              onChange={(e) =>
                                setInboundManualWidth(e.target.value)
                              }
                              className="h-[26px] w-20 rounded-[4px] border border-[#b9c9d2] bg-white px-2 text-right font-mono !text-[11.5px] font-bold text-[#087eaf] outline-none focus:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-sky-300 dark:focus:border-[#38bdf8]"
                            />
                            <span className="text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                              มม.
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {QUICK_WIDTH_PRESETS.map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() => setInboundManualWidth(String(w))}
                              className={`h-[22px] px-2 rounded-[3px] font-mono !text-[10.5px] font-semibold cursor-pointer transition-colors ${
                                effectiveInboundWidthMm === w
                                  ? "bg-[#087eaf] text-white dark:bg-sky-600"
                                  : "bg-white border border-[#d9e0e5] text-[#4a5568] hover:border-[#087eaf] dark:bg-[#0c1930] dark:border-[#1e3a5f] dark:text-slate-400 dark:hover:text-white"
                              }`}
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* STEP 2: เลือกอาคาร (E9 / H2 / F / E10) */}
                <div
                  className={`rounded-[6px] border p-2.5 space-y-2 ${
                    inboundStep === 2
                      ? "border-[#107e3e]/70 bg-white dark:border-emerald-500/60 dark:bg-[#0c1930]"
                      : "border-[#d9e0e5] bg-[#f7f9fb]/70 dark:border-[#1e3a5f] dark:bg-[#0c1930]/60"
                  }`}
                >
                  <div className="text-[11.5px] font-bold text-[#087eaf] dark:text-sky-400">
                    ขั้นที่ 2 · เลือกอาคารจัดเก็บ (ตะกร้าฟ้า / แคร่เหล็ก E10)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {BLUE_BASKET_BUILDINGS.map((bId) => {
                      const active = inboundBuilding === bId;
                      const stats = allBuildingLayouts[bId].stats;
                      const isCradle = isCradleRackBuilding(bId);
                      const isDual = isDualRoadBuilding(bId);
                      return (
                        <button
                          key={bId}
                          type="button"
                          onClick={() => {
                            setInboundBuilding(bId);
                            setSelectedBuilding(bId);
                            setInboundBasketRowFilter("ALL");
                            if (isCradle) setInboundLayer(1);
                            setInboundStep(3);
                          }}
                          className={`px-2 py-1.5 rounded-[4px] border text-center transition-colors cursor-pointer ${
                            active
                              ? isCradle
                                ? "bg-amber-600 border-amber-500 text-white"
                                : "bg-[#087eaf] border-[#087eaf] text-white dark:bg-[#0284c7] dark:border-[#38bdf8]"
                              : "bg-white border-[#d9e0e5] text-[#1d2d3e] hover:border-[#087eaf] dark:bg-[#111e38] dark:border-[#1e3a5f] dark:text-slate-200 dark:hover:border-[#38bdf8]"
                          }`}
                        >
                          <div className="text-[11.5px] font-bold">
                            อาคาร {bId}
                          </div>
                          <div className="text-[9.5px] opacity-85">
                            {isCradle
                              ? "แคร่เหล็ก"
                              : isDual
                              ? "ประตู H2 / H4"
                              : "ตะกร้าฟ้า"}
                          </div>
                          <div className="font-mono text-[10px] opacity-80 mt-0.5 tabular-nums">
                            {stats.occupiedSlots}/{stats.totalSlots} ช่อง
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* STEP 3: สแกนเบอร์ตะกร้า / แคร่เหล็ก */}
                <div
                  className={`rounded-[6px] border p-2.5 space-y-2 ${
                    inboundStep === 3
                      ? "border-[#107e3e]/70 bg-white dark:border-emerald-500/60 dark:bg-[#0c1930]"
                      : "border-[#d9e0e5] bg-[#f7f9fb]/70 dark:border-[#1e3a5f] dark:bg-[#0c1930]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-[#087eaf] dark:text-sky-400">
                      ขั้นที่ 3 · สแกน
                      {isCradleRackBuilding(inboundBuilding)
                        ? "เบอร์แคร่เหล็ก"
                        : "เบอร์ตะกร้า"}{" "}
                      (
                      {isDualRoadBuilding(inboundBuilding)
                        ? "ประตู H2 / H4"
                        : inboundBuilding}
                      )
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCameraScanTarget(
                          cameraScanTarget === "basket" ? null : "basket"
                        )
                      }
                      className={B3D_BTN_COMPACT}
                    >
                      <Camera className="w-3 h-3 text-[#087eaf] dark:text-sky-400 shrink-0" />
                      <span>กล้องสแกน</span>
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      ref={basketInputRef}
                      type="text"
                      value={inboundBasketInput}
                      onChange={(e) =>
                        setInboundBasketInput(e.target.value.toUpperCase())
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleApplyBasketCodeInput();
                        }
                      }}
                      placeholder={
                        isDualRoadBuilding(inboundBuilding)
                          ? "เช่น H2-A01 หรือ H4-A01"
                          : `เช่น ${inboundBuilding}-A01`
                      }
                      className={`flex-1 font-mono font-bold ${B3D_INPUT}`}
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyBasketCodeInput()}
                      className={B3D_BTN_PRIMARY}
                    >
                      เลือก
                    </button>
                  </div>

                  {/* Quick Row Filter & Basket Slot Chips */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setInboundBasketRowFilter("ALL")}
                        className={`h-[22px] px-2 rounded-[3px] !text-[10.5px] font-semibold cursor-pointer ${
                          inboundBasketRowFilter === "ALL"
                            ? "bg-[#087eaf] text-white dark:bg-sky-600"
                            : "bg-[#eff4f8] text-[#4a5568] hover:text-[#1d2d3e] dark:bg-[#162848] dark:text-slate-400 dark:hover:text-white"
                        }`}
                      >
                        ทั้งหมด
                      </button>
                      {inboundBuildingLayout.dualRoadLayout ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setInboundBasketRowFilter(
                                `GATE:${inboundBuildingLayout.dualRoadLayout!.primaryGateId}`
                              )
                            }
                            className={`h-[22px] px-2 rounded-[3px] !text-[10.5px] font-semibold cursor-pointer ${
                              inboundBasketRowFilter ===
                              `GATE:${inboundBuildingLayout.dualRoadLayout.primaryGateId}`
                                ? "bg-amber-600 text-white"
                                : "bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-[#162848] dark:text-amber-300 dark:hover:text-white"
                            }`}
                          >
                            ประตู{" "}
                            {inboundBuildingLayout.dualRoadLayout.primaryGateId}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setInboundBasketRowFilter(
                                `GATE:${inboundBuildingLayout.dualRoadLayout!.oppositeGateId}`
                              )
                            }
                            className={`h-[22px] px-2 rounded-[3px] !text-[10.5px] font-semibold cursor-pointer ${
                              inboundBasketRowFilter ===
                              `GATE:${inboundBuildingLayout.dualRoadLayout.oppositeGateId}`
                                ? "bg-cyan-600 text-white"
                                : "bg-cyan-50 text-cyan-700 hover:bg-cyan-100 dark:bg-[#162848] dark:text-cyan-300 dark:hover:text-white"
                            }`}
                          >
                            ประตู{" "}
                            {
                              inboundBuildingLayout.dualRoadLayout
                                .oppositeGateId
                            }
                          </button>
                          {inboundBuildingLayout.rowPositions.map((rp) => {
                            const key = `${rp.gateId}:${rp.rowId}`;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setInboundBasketRowFilter(key)}
                                className={`h-[22px] px-2 rounded-[3px] !text-[10.5px] font-semibold cursor-pointer ${
                                  inboundBasketRowFilter === key
                                    ? "bg-[#087eaf] text-white dark:bg-sky-600"
                                    : "bg-[#eff4f8] text-[#4a5568] hover:text-[#1d2d3e] dark:bg-[#162848] dark:text-slate-400 dark:hover:text-white"
                                }`}
                              >
                                {rp.gateId}-{rp.rowId}
                              </button>
                            );
                          })}
                        </>
                      ) : (
                        inboundBuildingLayout.config.rows.map((r) => (
                          <button
                            key={r.rowId}
                            type="button"
                            onClick={() => setInboundBasketRowFilter(r.rowId)}
                            className={`h-[22px] px-2 rounded-[3px] !text-[10.5px] font-semibold cursor-pointer ${
                              inboundBasketRowFilter === r.rowId
                                ? "bg-[#087eaf] text-white dark:bg-sky-600"
                                : "bg-[#eff4f8] text-[#4a5568] hover:text-[#1d2d3e] dark:bg-[#162848] dark:text-slate-400 dark:hover:text-white"
                            }`}
                          >
                            แถว {r.rowId}
                          </button>
                        ))
                      )}
                      {inboundBuildingLayout.overflowSlots.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setInboundBasketRowFilter("OV")}
                          className={`h-[22px] px-2 rounded-[3px] !text-[10.5px] font-semibold cursor-pointer ${
                            inboundBasketRowFilter === "OV"
                              ? "bg-amber-600 text-white"
                              : "bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/20 dark:text-amber-300 dark:hover:text-white"
                          }`}
                        >
                          แคร่เสริม OV ({inboundBuildingLayout.overflowSlots.length})
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-5 gap-1 max-h-28 overflow-y-auto pr-0.5">
                      {step3BasketOptions.map((slot) => {
                        const isPicked =
                          resolvedInboundBasketCode === slot.basketCode;
                        const bothFull = isCradleRackBuilding(slot.buildingId)
                          ? slot.layer1.remainingWidthMm <
                            effectiveInboundWidthMm
                          : slot.layer1.remainingWidthMm <
                              effectiveInboundWidthMm &&
                            slot.layer2.remainingWidthMm <
                              effectiveInboundWidthMm;
                        const isOpposite = slot.side === "opposite";
                        return (
                          <button
                            key={slot.basketCode}
                            type="button"
                            onClick={() =>
                              handleApplyBasketCodeInput(slot.basketCode)
                            }
                            className={`px-1 py-1 rounded-[4px] border text-center !text-[10px] font-semibold cursor-pointer transition-colors ${
                              isPicked
                                ? isOpposite
                                  ? "bg-cyan-600 border-cyan-500 text-white"
                                  : "bg-[#087eaf] border-[#087eaf] text-white dark:bg-[#0284c7] dark:border-[#38bdf8]"
                                : bothFull
                                ? "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/50 dark:border-rose-800/60 dark:text-rose-300"
                                : slot.hasAnyCoil
                                ? "bg-sky-50 border-sky-200 text-[#087eaf] hover:border-[#087eaf] dark:bg-[#111e38] dark:border-sky-700/50 dark:text-sky-200 dark:hover:border-sky-400"
                                : isOpposite
                                ? "bg-white border-cyan-200 text-cyan-700 hover:border-cyan-500 dark:bg-[#111e38] dark:border-cyan-900/70 dark:text-cyan-300 dark:hover:border-cyan-400"
                                : "bg-white border-[#d9e0e5] text-[#107e3e] hover:border-[#107e3e] dark:bg-[#111e38] dark:border-[#1e3a5f] dark:text-emerald-300 dark:hover:border-emerald-400"
                            }`}
                          >
                            <div className="font-mono font-bold">
                              {inboundBuildingLayout.dualRoadLayout
                                ? `${slot.gateId}-${slot.rowId}${String(
                                    slot.slotNumber
                                  ).padStart(2, "0")}`
                                : `${slot.rowId}${String(
                                    slot.slotNumber
                                  ).padStart(2, "0")}`}
                            </div>
                            <div className="text-[9px] opacity-80">
                              {slot.totalCoils > 0
                                ? `${slot.totalCoils}แถบ`
                                : "ว่าง"}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* STEP 4: เลือกชั้น / ยืนยันแคร่เหล็ก + ตรวจสอบไม่เกิน 2,000 มม. */}
                <div
                  className={`rounded-[6px] border p-2.5 space-y-2 ${
                    inboundStep === 4
                      ? "border-[#107e3e]/70 bg-white dark:border-emerald-500/60 dark:bg-[#0c1930]"
                      : "border-[#d9e0e5] bg-[#f7f9fb]/70 dark:border-[#1e3a5f] dark:bg-[#0c1930]/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-amber-700 dark:text-amber-400">
                      {inboundTargetSlot?.isOverflow
                        ? "ขั้นที่ 4 · แคร่เสริมขอบถนน (วางชั้นเดียว · ไม่จำกัดความยาว)"
                        : inboundTargetSlot &&
                          isCradleRackBuilding(inboundTargetSlot.buildingId)
                        ? "ขั้นที่ 4 · แคร่เหล็กขา 2 ม. (วางชั้นเดียว · ≤ 2,000 มม.)"
                        : "ขั้นที่ 4 · เลือกชั้น (สูงสุด 2 ชั้น · ≤ 2,000 มม.)"}
                    </span>
                    {inboundTargetSlot && (
                      <span className="font-mono text-[11.5px] font-bold text-[#087eaf] dark:text-sky-300">
                        {inboundTargetSlot.basketCode}
                      </span>
                    )}
                  </div>

                  {!inboundTargetSlot ? (
                    <div className="text-[11px] text-[#6a6d70] dark:text-slate-400 py-1.5 text-center">
                      กรุณาสแกนหรือคลิกเลือกช่องตำแหน่งในขั้นที่ 3 ก่อน
                    </div>
                  ) : (
                    <>
                      {(() => {
                        const targetIsOverflow = Boolean(
                          inboundTargetSlot.isOverflow
                        );
                        const targetIsCradle =
                          targetIsOverflow ||
                          isCradleRackBuilding(inboundTargetSlot.buildingId);
                        const targetLocationLabel = targetIsCradle
                          ? inboundTargetSlot.basketCode
                          : formatBasketLayerLocation(
                              inboundTargetSlot.basketCode,
                              inboundLayer
                            );
                        const layerCards = targetIsCradle
                          ? [
                              {
                                layer: 1 as const,
                                title: targetIsOverflow
                                  ? "แคร่เสริมชั่วคราว · ขอบถนน (วางพื้นชั้นเดียว · ไม่จำกัดความยาว)"
                                  : "แคร่เหล็กสามเหลี่ยม · ขา 2 เมตร (วางพื้นชั้นเดียว)",
                                state: inboundTargetSlot.layer1,
                                validation: validationL1,
                              },
                            ]
                          : [
                              {
                                layer: 1 as const,
                                title: "ชั้น 1 (ฐานล่าง)",
                                state: inboundTargetSlot.layer1,
                                validation: validationL1,
                              },
                              {
                                layer: 2 as const,
                                title: "ชั้น 2 (ซ้อนบน)",
                                state: inboundTargetSlot.layer2,
                                validation: validationL2,
                              },
                            ];

                        return (
                          <>
                            <div
                              className={`grid gap-1.5 ${
                                targetIsCradle ? "grid-cols-1" : "grid-cols-2"
                              }`}
                            >
                              {layerCards.map((card) => {
                                const isL2BlockedByEmptyL1 =
                                  !targetIsCradle &&
                                  card.layer === 2 &&
                                  inboundTargetSlot.layer1.coils.length === 0;
                                const picked =
                                  targetIsCradle ||
                                  (!isL2BlockedByEmptyL1 &&
                                    inboundLayer === card.layer);
                                const overLimit =
                                  !targetIsOverflow &&
                                  card.validation.overflowMm > 0;
                                const projectedPct = targetIsOverflow
                                  ? 100
                                  : Math.min(
                                      100,
                                      Math.round(
                                        (card.validation.nextUsedWidthMm /
                                          MAX_BASKET_WIDTH_MM) *
                                          100
                                      )
                                    );
                                return (
                                  <button
                                    key={card.layer}
                                    type="button"
                                    disabled={isL2BlockedByEmptyL1}
                                    onClick={() => {
                                      if (isL2BlockedByEmptyL1) return;
                                      setInboundLayer(card.layer);
                                      engineRef.current?.focusBasket(
                                        inboundTargetSlot.basketCode,
                                        card.layer
                                      );
                                    }}
                                    className={`p-2 rounded-[4px] border text-left transition-colors space-y-1 ${
                                      isL2BlockedByEmptyL1
                                        ? "bg-[#f7f9fb] border-[#e5eaee] opacity-55 cursor-not-allowed dark:bg-[#111e38]/50 dark:border-[#1e3a5f]"
                                        : picked
                                        ? overLimit
                                          ? "bg-rose-50 border-rose-400 cursor-pointer dark:bg-rose-950/60 dark:border-rose-400"
                                          : targetIsCradle
                                          ? "bg-amber-50 border-amber-500 cursor-pointer dark:bg-amber-600/20 dark:border-amber-400"
                                          : "bg-[#eff4f8] border-[#087eaf] cursor-pointer dark:bg-blue-600/20 dark:border-sky-400"
                                        : "bg-white border-[#d9e0e5] hover:border-[#087eaf] cursor-pointer dark:bg-[#111e38] dark:border-[#1e3a5f] dark:hover:border-slate-500"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[11.5px] font-bold text-[#1d2d3e] dark:text-white">
                                        {card.title}
                                      </span>
                                      {isL2BlockedByEmptyL1 ? (
                                        <span className="text-[9.5px] font-bold px-1 py-0.5 rounded-[3px] bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40">
                                          ห้ามวาง
                                        </span>
                                      ) : (
                                        picked && (
                                          <Check className="w-3.5 h-3.5 text-[#087eaf] dark:text-sky-300 shrink-0" />
                                        )
                                      )}
                                    </div>
                                    <div className="text-[10.5px] text-[#4a5568] dark:text-slate-300 font-mono tabular-nums">
                                      {isL2BlockedByEmptyL1 ? (
                                        <span className="font-sans text-rose-600 dark:text-rose-300 font-semibold">
                                          ชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า
                                        </span>
                                      ) : (
                                        <>
                                          เดิม{" "}
                                          {card.state.usedWidthMm.toLocaleString()}{" "}
                                          +{" "}
                                          <span className="text-[#107e3e] dark:text-emerald-300 font-bold">
                                            {effectiveInboundWidthMm}
                                          </span>{" "}
                                          มม.
                                          {targetIsOverflow && (
                                            <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                              {" "}
                                              = รวม{" "}
                                              {card.validation.nextUsedWidthMm.toLocaleString()}{" "}
                                              มม.
                                            </span>
                                          )}
                                        </>
                                      )}
                                    </div>
                                    <div className="h-1.5 rounded-[2px] bg-[#e5eaee] dark:bg-slate-800 overflow-hidden">
                                      <div
                                        className={`h-full transition-all ${
                                          isL2BlockedByEmptyL1
                                            ? "bg-slate-400 dark:bg-slate-700"
                                            : targetIsOverflow
                                            ? "bg-amber-500"
                                            : overLimit
                                            ? "bg-rose-500"
                                            : projectedPct >= 80
                                            ? "bg-amber-500"
                                            : "bg-emerald-500"
                                        }`}
                                        style={{
                                          width: `${
                                            isL2BlockedByEmptyL1
                                              ? 0
                                              : projectedPct
                                          }%`,
                                        }}
                                      />
                                    </div>
                                    <div
                                      className={`text-[10.5px] font-bold tabular-nums ${
                                        isL2BlockedByEmptyL1 || overLimit
                                          ? "text-rose-600 dark:text-rose-400"
                                          : "text-[#107e3e] dark:text-emerald-300"
                                      }`}
                                    >
                                      {isL2BlockedByEmptyL1
                                        ? "กรุณาวางงานชั้น 1 (L1) ก่อน"
                                        : targetIsOverflow
                                        ? `ไม่จำกัดความยาว (ขยายแคร่เป็น ${(
                                            card.validation.nextUsedWidthMm / 1000
                                          ).toFixed(2)} ม.)`
                                        : overLimit
                                        ? `เกิน ${card.validation.overflowMm.toLocaleString()} มม.`
                                        : `เหลือ ${card.validation.nextRemainingWidthMm.toLocaleString()} มม.`}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Blue Basket Layer 2 stacking rule notice when Layer 1 is empty */}
                            {!targetIsCradle &&
                              inboundTargetSlot.layer1.coils.length === 0 && (
                                <div className="rounded-[4px] bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/40 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-200 flex items-start gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                                  <span>
                                    ห้ามวางตะกร้าที่มีงานบนชั้น 2 (L2) หากชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า — กรุณาวางงานบนชั้น 1 (L1) ก่อน
                                  </span>
                                </div>
                              )}

                            {/* Hard Block Error Message (> 2,000 mm or L2 empty L1) */}
                            {!activeLayerValidation.ok &&
                              activeLayerValidation.reasonTh && (
                                <div className="rounded-[4px] bg-rose-50 border border-rose-300 dark:bg-rose-500/15 dark:border-rose-500/50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-200 flex items-start gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                                  <span>{activeLayerValidation.reasonTh}</span>
                                </div>
                              )}

                            {/* Final Target Summary & Submit */}
                            <div className="rounded-[4px] bg-[#f7f9fb] border border-[#d9e0e5] dark:bg-[#111e38] dark:border-[#1e3a5f] px-2.5 py-1.5 flex items-center justify-between text-[11.5px]">
                              <span className="text-[#6a6d70] dark:text-slate-400 font-semibold">
                                Location ปลายทาง:
                              </span>
                              <span className="font-mono font-bold text-[#107e3e] dark:text-emerald-300 text-[13px]">
                                {targetLocationLabel}
                              </span>
                            </div>

                            <label className="flex items-center gap-2 text-[11px] text-[#4a5568] dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={keepTargetAfterSave}
                                onChange={(e) =>
                                  setKeepTargetAfterSave(e.target.checked)
                                }
                                className="accent-[#107e3e] dark:accent-emerald-500"
                              />
                              <span>
                                {targetIsCradle
                                  ? "รับเข้าต่อเนื่องในแคร่เหล็กเดิม (สแกน Batch ถัดไปได้ทันที)"
                                  : "รับเข้าต่อเนื่องในตะกร้าเดิม (สแกน Batch ถัดไปได้ทันที)"}
                              </span>
                            </label>

                            <button
                              type="button"
                              disabled={
                                isSavingInbound ||
                                !normalizedInboundBatch ||
                                !activeLayerValidation.ok
                              }
                              onClick={handleSaveInboundPlacement}
                              className="w-full h-[32px] rounded-[4px] border border-[#107e3e] bg-[#107e3e] hover:bg-[#0d6833] disabled:opacity-45 disabled:cursor-not-allowed !text-[12px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors dark:border-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {isSavingInbound
                                  ? "กำลังบันทึก..."
                                  : `ยืนยันรับเข้า ${targetLocationLabel}`}
                              </span>
                            </button>
                          </>
                        );
                      })()}
                    </>
                  )}
                </div>
              </div>
            ) : selectedSlot ? (
              /* PANEL B: Basket Layer 1 & Layer 2 Inspector */
              <div className="p-2.5 overflow-y-auto flex-1 space-y-2.5">
                <div
                  className={`rounded-[6px] border px-3 py-2 flex items-center justify-between ${
                    selectedSlot.isOverflow
                      ? "bg-amber-50 border-amber-300 dark:bg-amber-950/40 dark:border-amber-600/60"
                      : "bg-[#f7f9fb] border-[#d9e0e5] dark:bg-[#0c1930] dark:border-[#1e3a5f]"
                  }`}
                >
                  <div>
                    <div className="text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                      {selectedSlot.isOverflow ? (
                        <span className="text-amber-700 dark:text-amber-300">
                          อาคาร {selectedSlot.buildingId} · โซนขอบถนน · แคร่เสริมชั่วคราว (OV)
                        </span>
                      ) : (
                        <>
                          อาคาร {selectedSlot.buildingId}
                          {isDualRoadBuilding(selectedSlot.buildingId)
                            ? ` · ประตู ${selectedSlot.gateId}`
                            : ""}{" "}
                          · แถว {selectedSlot.rowId} ช่อง{" "}
                          {String(selectedSlot.slotNumber).padStart(2, "0")}
                        </>
                      )}
                    </div>
                    <div className="text-[15px] font-bold text-[#1d2d3e] dark:text-white font-mono">
                      {selectedSlot.basketCode}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-[12.5px] font-bold text-[#107e3e] dark:text-emerald-400 tabular-nums">
                      {selectedSlot.totalCoils} แถบ
                    </div>
                    <div className="font-mono text-[11px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                      {(selectedSlot.totalWeightKg / 1000).toFixed(2)} ตัน
                    </div>
                  </div>
                </div>

                {/* Display single layer for E10 & Overflow Skids, or Layer 2 on top & Layer 1 on bottom for Blue Basket buildings */}
                {(selectedSlot.isOverflow ||
                isCradleRackBuilding(selectedSlot.buildingId)
                  ? [selectedSlot.layer1]
                  : [selectedSlot.layer2, selectedSlot.layer1]
                ).map((layerObj) => {
                  const slotIsOverflow = Boolean(selectedSlot.isOverflow);
                  const slotIsCradle =
                    slotIsOverflow ||
                    isCradleRackBuilding(selectedSlot.buildingId);
                  const isL2BlockedByEmptyL1 =
                    !slotIsCradle &&
                    layerObj.layer === 2 &&
                    selectedSlot.layer1.coils.length === 0;
                  const isLayerHighlighted =
                    slotIsCradle || selectedLayer === layerObj.layer;
                  return (
                    <div
                      key={layerObj.layer}
                      className={`rounded-[6px] border p-2.5 space-y-2 ${
                        isL2BlockedByEmptyL1
                          ? "bg-[#f7f9fb] border-[#e5eaee] opacity-75 dark:bg-[#0c1930]/50 dark:border-[#1e3a5f]"
                          : isLayerHighlighted
                          ? slotIsCradle
                            ? "bg-white border-amber-400 dark:bg-[#0c1930] dark:border-amber-500/60"
                            : "bg-white border-[#087eaf] dark:bg-[#0c1930] dark:border-sky-500/60"
                          : "bg-white border-[#d9e0e5] dark:bg-[#0c1930]/80 dark:border-[#1e3a5f]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded-[4px] border text-[11px] font-bold truncate ${
                              slotIsCradle
                                ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-600/20 dark:border-amber-500/40 dark:text-amber-300"
                                : "bg-[#eff4f8] border-[#cde0ec] text-[#087eaf] dark:bg-blue-600/20 dark:border-blue-500/40 dark:text-sky-300"
                            }`}
                          >
                            {slotIsOverflow
                              ? "แคร่เสริมชั่วคราว (OV)"
                              : slotIsCradle
                              ? "แคร่เหล็กฐานสามเหลี่ยม (ขา 2 ม.)"
                              : layerObj.layer === 2
                              ? "ชั้น 2 (ซ้อนบน)"
                              : "ชั้น 1 (ฐานล่าง)"}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-[4px] border font-mono text-[10.5px] font-bold tabular-nums shrink-0 ${getStatusBadgeClasses(
                              layerObj.status
                            )}`}
                          >
                            {slotIsOverflow
                              ? `${(layerObj.usedWidthMm / 1000).toFixed(2)} ม.`
                              : `${layerObj.utilizationPercent}%`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (isL2BlockedByEmptyL1) return;
                            openInboundDrawer({
                              buildingId: selectedSlot.buildingId,
                              basketCode: selectedSlot.basketCode,
                              layer: slotIsCradle ? 1 : layerObj.layer,
                            });
                          }}
                          disabled={
                            (!slotIsOverflow &&
                              layerObj.remainingWidthMm <= 0) ||
                            isL2BlockedByEmptyL1
                          }
                          title={
                            isL2BlockedByEmptyL1
                              ? "ห้ามวางงานบนชั้น 2 (L2) ขณะที่ชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า"
                              : undefined
                          }
                          className="inline-flex h-[26px] items-center gap-1 rounded-[4px] bg-[#107e3e] hover:bg-[#0d6833] disabled:opacity-40 disabled:cursor-not-allowed px-2 !text-[11px] font-semibold leading-none text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors dark:bg-emerald-600 dark:hover:bg-emerald-500"
                        >
                          <Plus className="w-3 h-3 shrink-0" />
                          <span>
                            {slotIsCradle
                              ? "รับเข้าแคร่นี้"
                              : isL2BlockedByEmptyL1
                              ? "วางชั้น 1 ก่อน"
                              : "รับเข้าชั้นนี้"}
                          </span>
                        </button>
                      </div>

                      {/* Compact Width Capacity Bar */}
                      <div className="space-y-1">
                        <div className="flex justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="text-[#4a5568] dark:text-slate-300 font-semibold">
                            หน้ากว้างสะสม:{" "}
                            <strong className="text-[#1d2d3e] dark:text-white">
                              {layerObj.usedWidthMm.toLocaleString()}
                            </strong>
                            {slotIsOverflow
                              ? ` มม. (${(layerObj.usedWidthMm / 1000).toFixed(2)} ม.)`
                              : ` / ${MAX_BASKET_WIDTH_MM.toLocaleString()} มม.`}
                          </span>
                          <span
                            className={`font-bold ${
                              slotIsOverflow
                                ? "text-amber-700 dark:text-amber-300 font-sans"
                                : "text-[#107e3e] dark:text-emerald-300"
                            }`}
                          >
                            {slotIsOverflow
                              ? "ไม่จำกัดความยาว"
                              : `เหลือ ${layerObj.remainingWidthMm.toLocaleString()} มม.`}
                          </span>
                        </div>
                        <div className="h-2 rounded-[2px] bg-[#e5eaee] dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              slotIsOverflow
                                ? layerObj.coils.length > 0
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                                : getStatusBarColor(layerObj.status)
                            }`}
                            style={{
                              width: `${
                                slotIsOverflow
                                  ? layerObj.coils.length > 0
                                    ? 100
                                    : 0
                                  : layerObj.utilizationPercent
                              }%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Compact Coils Table inside this layer */}
                      {layerObj.coils.length === 0 ? (
                        <div
                          className={`text-[11px] py-2 px-2 text-center border border-dashed rounded-[4px] ${
                            isL2BlockedByEmptyL1
                              ? "text-rose-700 border-rose-300 bg-rose-50 dark:text-rose-300 dark:border-rose-500/40 dark:bg-rose-500/10 font-semibold"
                              : "text-[#6a6d70] border-[#d9e0e5] dark:text-slate-500 dark:border-[#1e3a5f]"
                          }`}
                        >
                          {isL2BlockedByEmptyL1
                            ? "ห้ามวางงานบนชั้น 2 (L2) เนื่องจากชั้นล่าง (L1) ยังเป็นตะกร้าเปล่า"
                            : slotIsOverflow
                            ? "ว่าง — ไม่จำกัดความยาว (ความยาวแคร่ขยายตามหน้ากว้างจริง)"
                            : "ว่าง — รองรับได้สูงสุด 2,000 มม."}
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                          <table className="w-full border-collapse text-left text-[11px]">
                            <thead>
                              <tr className="bg-[#f2f5f7] dark:bg-[#0a162b] border-b border-[#d9e0e5] dark:border-[#1e3a5f] text-[10.5px] font-bold text-[#4a5568] dark:text-slate-300">
                                <th className="px-2 py-1.5">Batch</th>
                                <th className="px-2 py-1.5">เกรด / หนา</th>
                                <th className="px-2 py-1.5 text-right">กว้าง</th>
                                <th className="px-2 py-1.5 text-right">นน.(กก.)</th>
                                <th className="px-1.5 py-1.5 text-right w-8" />
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]/70 bg-white dark:bg-[#111e38]">
                              {layerObj.coils.map((coil) => (
                                <tr
                                  key={coil.record.id}
                                  className="hover:bg-[#f5faff] dark:hover:bg-[#152544] transition-colors"
                                >
                                  <td className="px-2 py-1.5 align-middle">
                                    <div className="font-mono font-bold text-[#1d2d3e] dark:text-white leading-tight">
                                      {coil.batch}
                                    </div>
                                    {!coil.hasSapData && (
                                      <div className="text-[9.5px] text-amber-600 dark:text-amber-400 font-semibold">
                                        รอข้อมูล SAP
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-2 py-1.5 align-middle text-[#4a5568] dark:text-slate-300 whitespace-nowrap">
                                    <span>{coil.grade}</span>
                                    <span className="text-[#83919c] dark:text-slate-500 mx-1">
                                      /
                                    </span>
                                    <span className="font-mono tabular-nums">
                                      {coil.thickness}
                                    </span>
                                  </td>
                                  <td className="px-2 py-1.5 align-middle text-right font-mono font-bold text-[#087eaf] dark:text-sky-300 tabular-nums whitespace-nowrap">
                                    {coil.widthMm.toLocaleString()}
                                  </td>
                                  <td className="px-2 py-1.5 align-middle text-right font-mono text-[#1d2d3e] dark:text-slate-200 tabular-nums whitespace-nowrap">
                                    {coil.weightKg.toLocaleString()}
                                  </td>
                                  <td className="px-1.5 py-1.5 align-middle text-right whitespace-nowrap">
                                    {confirmDeleteRecordId === coil.record.id ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleDeleteCoilRecord(coil.record)
                                          }
                                          className="h-[22px] px-1.5 rounded-[3px] bg-rose-600 text-white !text-[10px] font-semibold cursor-pointer"
                                        >
                                          ลบ
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setConfirmDeleteRecordId(null)
                                          }
                                          className="h-[22px] px-1.5 rounded-[3px] bg-[#eff4f8] text-[#4a5568] dark:bg-slate-700 dark:text-slate-200 !text-[10px] font-semibold cursor-pointer"
                                        >
                                          ยกเลิก
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDeleteRecordId(
                                            coil.record.id
                                          )
                                        }
                                        className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[3px] text-[#83919c] hover:text-rose-600 hover:bg-rose-50 dark:text-slate-500 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 cursor-pointer transition-colors"
                                        title="นำแถบเหล็กนี้ออกจากตะกร้า"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Modal 1: Row & Slot Manager (จัดการแถว A–D เพิ่ม/ลบแถว & ปรับจำนวนช่อง) */}
      {showRowManager && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className={`w-full max-w-xl shadow-2xl ${B3D_PANEL}`}>
            <div
              className={`${B3D_PANEL_HEADER} px-3.5 py-2.5 flex items-center justify-between gap-2`}
            >
              <div>
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                  {isCurrentCradle
                    ? `จัดการแคร่เหล็ก ROW A — อาคาร ${selectedBuilding}`
                    : `จัดการแถวตะกร้าฟ้า — อาคาร ${selectedBuilding}`}
                </h3>
                <p className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                  {isCurrentCradle
                    ? "อาคาร E10 วางแคร่เหล็กแถวเดียว (ROW A) ชิดผนังซ้าย · ปรับเพิ่ม/ลดจำนวนแคร่ได้ (1–30 แคร่) · ซิงก์คลาวด์ทันที"
                    : "เพิ่ม/ลบแถว (A, B, C, D, ...) และปรับจำนวนช่องตะกร้าต่อแถว (1–30 ช่อง) · ซิงก์คลาวด์ทันที"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRowManager(false)}
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-[#d9e0e5] bg-white text-[#6a6d70] hover:border-[#087eaf] hover:text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-400 dark:hover:border-[#38bdf8] dark:hover:text-white cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 space-y-2.5 max-h-[70vh] overflow-y-auto">
              {/* Building Quick Switcher inside Modal */}
              <div className="inline-flex flex-wrap items-center gap-0.5 rounded-[4px] border border-[#d9e0e5] bg-[#eff4f8] p-0.5 dark:border-[#1e3a5f] dark:bg-[#091224]">
                {BLUE_BASKET_BUILDINGS.map((bId) => (
                  <button
                    key={bId}
                    type="button"
                    onClick={() => {
                      setSelectedBuilding(bId);
                      setRowManagerSide("primary");
                      setRowManagerError(null);
                      setNewRowLabel(
                        getNextAvailableRowId(
                          warehouseConfig.buildings[bId].rows
                        )
                      );
                    }}
                    className={`h-[26px] px-2.5 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      selectedBuilding === bId
                        ? "bg-[#087eaf] text-white dark:bg-[#0284c7]"
                        : "text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#162848] dark:hover:text-white"
                    }`}
                  >
                    อาคาร {bId}
                  </button>
                ))}
              </div>

              {/* Dual-Road Gate Switcher inside Row Manager for Building H2 (ประตู H2 vs ประตู H4) */}
              {currentLayout.dualRoadLayout && (
                <div className="flex items-center gap-0.5 rounded-[4px] border border-[#d9e0e5] bg-[#eff4f8] p-0.5 dark:border-[#1e3a5f] dark:bg-[#091224]">
                  <button
                    type="button"
                    onClick={() => {
                      setRowManagerSide("primary");
                      setRowManagerError(null);
                      setNewRowLabel(
                        getNextAvailableRowId(
                          warehouseConfig.buildings[selectedBuilding].rows
                        )
                      );
                    }}
                    className={`flex-1 h-[26px] rounded-[3px] !text-[11px] font-semibold cursor-pointer transition-colors ${
                      rowManagerSide === "primary"
                        ? "bg-amber-600 text-white"
                        : "text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:bg-[#162848] dark:hover:text-white"
                    }`}
                  >
                    ฝั่งประตู {currentLayout.dualRoadLayout.primaryGateId} (ขวา)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRowManagerSide("opposite");
                      setRowManagerError(null);
                      setNewRowLabel(
                        getNextAvailableRowId(
                          warehouseConfig.buildings[selectedBuilding]
                            .oppositeRows || []
                        )
                      );
                    }}
                    className={`flex-1 h-[26px] rounded-[3px] !text-[11px] font-semibold cursor-pointer transition-colors ${
                      rowManagerSide === "opposite"
                        ? "bg-cyan-600 text-white"
                        : "text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:bg-[#162848] dark:hover:text-white"
                    }`}
                  >
                    ฝั่งประตู {currentLayout.dualRoadLayout.oppositeGateId} (ตรงข้าม)
                  </button>
                </div>
              )}

              {rowManagerError && (
                <div className="rounded-[4px] bg-rose-50 border border-rose-200 dark:bg-rose-500/15 dark:border-rose-500/40 px-2.5 py-1.5 text-[11.5px] font-semibold text-rose-700 dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>{rowManagerError}</span>
                </div>
              )}

              {/* Compact SAP Fiori Existing Rows Table */}
              <div className="overflow-x-auto rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <thead>
                    <tr className="bg-[#f2f5f7] dark:bg-[#0a162b] border-b border-[#d9e0e5] dark:border-[#1e3a5f] text-[10.5px] font-bold text-[#4a5568] dark:text-slate-300">
                      <th className="px-2.5 py-1.5">แถว / ช่วงรหัส</th>
                      <th className="px-2.5 py-1.5 text-center">ใช้งาน / แถบ</th>
                      <th className="px-2.5 py-1.5 text-center">จำนวนช่อง</th>
                      <th className="px-2 py-1.5 text-right w-10">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]/70 bg-white dark:bg-[#111e38]">
                    {currentLayout.rowPositions
                      .filter(
                        (rp) =>
                          !currentLayout.dualRoadLayout ||
                          rp.side === rowManagerSide
                      )
                      .map((rp) => (
                        <tr
                          key={`${rp.gateId}:${rp.rowId}`}
                          className="hover:bg-[#f5faff] dark:hover:bg-[#152544] transition-colors"
                        >
                          <td className="px-2.5 py-1.5 align-middle">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded-[3px] text-[10.5px] font-bold ${
                                  rp.side === "opposite"
                                    ? "bg-cyan-50 text-cyan-700 border border-cyan-200 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30"
                                    : "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30"
                                }`}
                              >
                                {currentLayout.dualRoadLayout
                                  ? `ประตู ${rp.gateId} · แถว ${rp.rowId}`
                                  : `แถว ${rp.rowId}`}
                              </span>
                              <span className="text-[11px] font-mono text-[#6a6d70] dark:text-slate-400 tabular-nums">
                                {formatBasketCode(rp.gateId, rp.rowId, 1)} –{" "}
                                {formatBasketCode(
                                  rp.gateId,
                                  rp.rowId,
                                  rp.slotCount
                                )}
                              </span>
                            </div>
                          </td>
                          <td className="px-2.5 py-1.5 align-middle text-center font-mono text-[11px] text-[#4a5568] dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {rp.occupiedSlots}/{rp.slotCount} ช่อง ·{" "}
                            <strong className="text-[#1d2d3e] dark:text-white">
                              {rp.totalCoils}
                            </strong>{" "}
                            แถบ
                          </td>
                          <td className="px-2.5 py-1.5 align-middle text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] p-0.5 dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                              <button
                                type="button"
                                disabled={
                                  isSavingLayout ||
                                  rp.slotCount <= MIN_SLOTS_PER_ROW
                                }
                                onClick={() =>
                                  handleChangeRowSlotCount(
                                    rp.rowId,
                                    -1,
                                    rp.side
                                  )
                                }
                                className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[3px] text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#162848] disabled:opacity-30 cursor-pointer transition-colors"
                                title="ลด 1 ช่อง"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-11 text-center font-mono text-[11.5px] font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                                {rp.slotCount} ช่อง
                              </span>
                              <button
                                type="button"
                                disabled={
                                  isSavingLayout ||
                                  rp.slotCount >= MAX_SLOTS_PER_ROW
                                }
                                onClick={() =>
                                  handleChangeRowSlotCount(
                                    rp.rowId,
                                    1,
                                    rp.side
                                  )
                                }
                                className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[3px] text-[#4a5568] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#162848] disabled:opacity-30 cursor-pointer transition-colors"
                                title="เพิ่ม 1 ช่อง"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="px-2 py-1.5 align-middle text-right">
                            <button
                              type="button"
                              disabled={isSavingLayout || rp.totalCoils > 0}
                              onClick={() => handleDeleteRow(rp.rowId, rp.side)}
                              className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-30 disabled:cursor-not-allowed dark:border-rose-500/30 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-300 cursor-pointer transition-colors"
                              title={
                                rp.totalCoils > 0
                                  ? "ลบไม่ได้เพราะมีแถบเหล็กวางอยู่ในแถวนี้"
                                  : `ลบแถว ${rp.rowId}`
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              {/* Add New Row Form (Blue Basket buildings E9/H2/F only — E10 is fixed single ROW A against left wall) */}
              {!isCurrentCradle && (
                <div className="rounded-[6px] bg-[#f7f9fb] border border-[#107e3e]/40 dark:bg-[#0c1930] dark:border-emerald-600/40 p-2.5 space-y-2">
                  <div className="text-[11.5px] font-bold text-[#107e3e] dark:text-emerald-400">
                    + เพิ่มแถวตะกร้าใหม่ใน
                    {currentLayout.dualRoadLayout
                      ? `ฝั่งประตู ${
                          rowManagerSide === "opposite"
                            ? currentLayout.dualRoadLayout.oppositeGateId
                            : currentLayout.dualRoadLayout.primaryGateId
                        }`
                      : `อาคาร ${selectedBuilding}`}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={4}
                      value={newRowLabel}
                      onChange={(e) =>
                        setNewRowLabel(e.target.value.toUpperCase())
                      }
                      placeholder="ชื่อแถว เช่น E"
                      className={`w-28 font-mono font-bold ${B3D_INPUT}`}
                    />
                    <div className="flex items-center gap-1.5 text-[11.5px]">
                      <span className="text-[#6a6d70] dark:text-slate-400 font-semibold">
                        จำนวนช่อง:
                      </span>
                      <input
                        type="number"
                        min={MIN_SLOTS_PER_ROW}
                        max={MAX_SLOTS_PER_ROW}
                        value={newRowSlots}
                        onChange={(e) =>
                          setNewRowSlots(
                            parseInt(e.target.value, 10) ||
                              DEFAULT_SLOTS_PER_ROW
                          )
                        }
                        className={`w-16 text-center font-mono font-bold ${B3D_INPUT}`}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isSavingLayout}
                      onClick={handleAddRow}
                      className={`${B3D_BTN_SUCCESS} ml-auto`}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>เพิ่มแถว</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="px-3.5 py-2 border-t border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={isSavingLayout}
                onClick={handleResetBuildingToDefault}
                className="inline-flex h-[28px] items-center gap-1.5 !text-[11px] font-semibold text-[#6a6d70] hover:text-amber-700 dark:text-slate-400 dark:hover:text-amber-300 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>
                  {isCurrentCradle
                    ? "รีเซ็ตเป็นแถว A (8 แคร่)"
                    : currentLayout.dualRoadLayout
                    ? "รีเซ็ตประตู H2 & H4 เป็น A–D (ฝั่งละ 40 ช่อง)"
                    : "รีเซ็ตเป็น A–D (แถวละ 10 ช่อง)"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowRowManager(false)}
                className={B3D_BTN_PRIMARY}
              >
                เสร็จสิ้น
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Reference Blueprint & Stacking Rules (Blue Baskets E9/H2/F + Steel Cradle E10) */}
      {showReferenceModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className={`w-full max-w-4xl shadow-2xl ${B3D_PANEL}`}>
            <div
              className={`${B3D_PANEL_HEADER} px-3.5 py-2.5 flex items-center justify-between gap-2`}
            >
              <div>
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                  แบบมาตรฐานตะกร้าฟ้า (E9, H2, F) & แคร่เหล็กสามเหลี่ยม (อาคาร E10)
                </h3>
                <p className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                  ตะกร้าฟ้า E9/H2/F: รวมหน้ากว้าง ≤ 2,000 มม. ซ้อนสูงสุด 2 ชั้น · แคร่เหล็ก E10: ฐานสามเหลี่ยมขา 2 ม. วางพิงหัวแคร่แถวเดียว (ROW A)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReferenceModal(false)}
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-[#d9e0e5] bg-white text-[#6a6d70] hover:border-[#087eaf] hover:text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-400 dark:hover:border-[#38bdf8] dark:hover:text-white cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 max-h-[75vh] overflow-y-auto bg-white dark:bg-[#111e38]">
              {REFERENCE_IMAGES.map((img) => (
                <div
                  key={img.src}
                  className="rounded-[6px] border border-[#d9e0e5] bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] overflow-hidden flex flex-col"
                >
                  <div className="bg-white p-2 aspect-square flex items-center justify-center border-b border-[#e5eaee] dark:border-[#1e3a5f]">
                    <img
                      src={img.src}
                      alt={img.titleTh}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="p-2.5 space-y-1">
                    <div className="text-[11.5px] font-bold text-[#087eaf] dark:text-sky-300">
                      {img.titleTh}
                    </div>
                    <p className="text-[11px] text-[#4a5568] dark:text-slate-400 leading-relaxed">
                      {img.captionTh}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
