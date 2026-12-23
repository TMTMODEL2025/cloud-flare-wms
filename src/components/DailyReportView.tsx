import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { toCanvas } from "html-to-image";
import {
  FileText,
  Calendar,
  Clock,
  Sun,
  Moon,
  TrendingUp,
  TrendingDown,
  Layers,
  Scale,
  Cpu,
  Package,
  Printer,
  FileSpreadsheet,
  CheckCircle2,
  Filter,
  BarChart3,
  PieChart as PieChartIcon,
  Activity,
  ArrowRightLeft,
  UserCheck,
  ShieldCheck,
  Download,
  ChevronLeft,
  ChevronRight,
  Boxes,
  Building2,
  Truck,
  Camera,
  Share2,
  MessageCircle,
  Copy,
  Check,
  X,
  ExternalLink,
  Loader2,
  Image as ImageIcon,
} from "lucide-react";
import * as XLSX from "xlsx";
import { useLanguage } from "../contexts/LanguageContext";
import { sanitizeWeightKg, SlitBarcodeRecord, PickListOrder, SapMasterItem } from "./SlitFilmManagement";
import {
  getStoredMachineStaging,
  saveStoredMachineStaging,
  MACHINE_STAGING_UPDATED_EVENT,
  MachineStagingConfig,
  calculateAccumulatedWidthMm,
} from "../data/machineStagingStorage";
import {
  getStoredMasterBasketLayout,
  getStoredBuildingMaxCapacityTons,
  ensureWarehouseSpaceCloudSync,
  MASTER_BASKET_LAYOUT_UPDATED_EVENT,
  BUILDING_CAPACITY_UPDATED_EVENT,
} from "../data/masterBasketStorage";
import {
  subscribeToSlitMachineStaging,
  saveSlitMachineStagingToCloud,
} from "../services/slitDataService";

interface DailyReportViewProps {
  inboundList: SlitBarcodeRecord[];
  outboundList: SlitBarcodeRecord[];
  movementHistoryList: SlitBarcodeRecord[];
  pickLists: PickListOrder[];
  sapMasterMap: Map<string, SapMasterItem>;
  onSelectedDateChange?: (date: string) => void;
}

const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";

const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";

const FIORI_BTN_BASE =
  "inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;

const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_SUCCESS = `${FIORI_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:bg-[#0d6933] hover:border-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:text-white dark:hover:bg-emerald-700 dark:hover:border-emerald-700`;

const FIORI_BTN_CRITICAL = `${FIORI_BTN_BASE} border-[#b45309] bg-[#b45309] text-white hover:bg-[#92400e] hover:border-[#92400e] dark:border-amber-600 dark:bg-amber-600 dark:text-white dark:hover:bg-amber-700 dark:hover:border-amber-700`;

const FIORI_BTN_LINE = `${FIORI_BTN_BASE} border-[#06C755] bg-[#06C755] text-white hover:bg-[#05b34c] hover:border-[#05b34c]`;

const FIORI_BTN_ICON_SECONDARY =
  "inline-flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;

const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_CONTROL_INPUT =
  "h-[32px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] px-2.5 !text-[12px] font-medium text-[#1d2d3e] dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";

const FIORI_SEGMENTED_GROUP =
  "inline-flex h-[32px] items-stretch rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f5f8fa] dark:bg-[#0c1930] p-[2px] gap-[2px]";

type WarehouseBuildingId = "H" | "F" | "E9" | "E10" | "I";
type OutboundBuildingId = WarehouseBuildingId | "UNKNOWN";

function resolveWarehouseBuildingId(rawLoc?: string): WarehouseBuildingId | null {
  if (!rawLoc) return null;
  const loc = String(rawLoc).trim().toUpperCase().replace(/^อาคาร\s*/i, "").trim();
  if (
    !loc ||
    loc === "-" ||
    loc === "PENDING" ||
    loc === "รอระบุ" ||
    loc.includes("รอสแกน") ||
    loc === "เตรียมออก" ||
    loc.startsWith("เบิก") ||
    loc.includes("เบิก") ||
    loc.includes("หน้าเครื่อง") ||
    ["CF", "ML", "ZF"].includes(loc) ||
    /^(?:เบิก)?\s*(?:TM|CF|ML|ZF)\s*\d+/i.test(loc)
  ) {
    return null;
  }
  if (/^(?:\d+)?E-?10(?![0-9])/i.test(loc)) return "E10";
  if (/^(?:\d+)?E-?0?9(?![0-9])/i.test(loc)) return "E9";
  if (/^(?:\d+)?F(?:\b|\d|[-/_ A-Z])/i.test(loc) || loc === "F") return "F";
  if (/^(?:\d+)?I(?:\b|\d|[-/_ A-Z])/i.test(loc) || loc === "I") return "I";
  if (/^(?:\d+)?H(?:\b|\d|[-/_ A-Z])/i.test(loc) || loc === "H") return "H";
  return null;
}

function extractCleanWarehouseLocation(rawLoc?: string): string {
  if (!rawLoc) return "";
  const trimmed = String(rawLoc).trim();
  const upper = trimmed.toUpperCase();
  if (
    !trimmed ||
    trimmed === "-" ||
    upper === "PENDING" ||
    trimmed === "รอระบุ" ||
    trimmed.includes("รอสแกน") ||
    trimmed === "เตรียมออก" ||
    trimmed.startsWith("เบิก") ||
    trimmed.includes("เบิก") ||
    trimmed.includes("หน้าเครื่อง") ||
    ["CF", "ML", "ZF"].includes(upper) ||
    /^(?:เบิก)?\s*(?:TM|CF|ML|ZF)\s*\d+/i.test(upper)
  ) {
    return "";
  }
  return trimmed;
}

function getOutboundBuildingLabel(buildingId: OutboundBuildingId, isThai: boolean): string {
  if (buildingId === "UNKNOWN") {
    return isThai ? "ไม่ระบุอาคาร" : "Unassigned";
  }
  const found = REPORT_BUILDING_META.find((b) => b.buildingId === buildingId);
  if (found) {
    return isThai ? found.buildingNameTh : found.buildingNameEn;
  }
  return isThai ? `อาคาร ${buildingId}` : `Building ${buildingId}`;
}

const REPORT_BUILDING_META: Array<{
  buildingId: "H" | "F" | "E9" | "E10" | "I";
  buildingNameTh: string;
  buildingNameEn: string;
  subtitleTh: string;
  subtitleEn: string;
}> = [
  {
    buildingId: "H",
    buildingNameTh: "อาคาร H",
    buildingNameEn: "Building H",
    subtitleTh: "ศูนย์จัดเก็บฟิล์มสลิตหลัก และคลังย่อยแปรรูป",
    subtitleEn: "Primary Slit Film Processing & Storage Hub",
  },
  {
    buildingId: "F",
    buildingNameTh: "อาคาร F",
    buildingNameEn: "Building F",
    subtitleTh: "คลังฟิล์มสลิตเกรดพรีเมียม และงานส่งมอบด่วน",
    subtitleEn: "Premium Grade & Fast Dispatch Slit Warehouse",
  },
  {
    buildingId: "E9",
    buildingNameTh: "อาคาร E9",
    buildingNameEn: "Building E9",
    subtitleTh: "คลังจัดเก็บฟิล์มสลิตเกรดอุตสาหกรรมหนัก",
    subtitleEn: "Heavy Industrial Slit Storage Zone",
  },
  {
    buildingId: "E10",
    buildingNameTh: "อาคาร E10",
    buildingNameEn: "Building E10",
    subtitleTh: "โซนจัดเก็บและเตรียมการส่งออกฟิล์มสลิต",
    subtitleEn: "Export & Fast Staging Slit Warehouse Zone",
  },
  {
    buildingId: "I",
    buildingNameTh: "อาคาร I",
    buildingNameEn: "Building I",
    subtitleTh: "โซนจัดเก็บฟิล์มสลิตวัตถุดิบรองรับงานแปรรูป",
    subtitleEn: "Raw Material Slit Buffer & Processing Storage",
  },
];

const REPORT_MATERIAL_CATEGORIES: Array<{
  key: string;
  prefix: string | null;
  prefixLabelTh: string;
  prefixLabelEn: string;
  nameTh: string;
  nameEn: string;
  dotClass: string;
  barClass: string;
  badgeClass: string;
}> = [
  {
    key: "BP",
    prefix: "BP",
    prefixLabelTh: "BP",
    prefixLabelEn: "BP",
    nameTh: "เหล็กท่อกลมดำ",
    nameEn: "Black Round Pipe (BP)",
    dotClass: "bg-slate-600 dark:bg-slate-300",
    barClass: "bg-slate-500 dark:bg-slate-400",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-200 border-slate-400/30",
  },
  {
    key: "SP",
    prefix: "SP",
    prefixLabelTh: "SP",
    prefixLabelEn: "SP",
    nameTh: "เหล็กท่อเหลี่ยม",
    nameEn: "Square Pipe (SP)",
    dotClass: "bg-cyan-500",
    barClass: "bg-cyan-500",
    badgeClass: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
  },
  {
    key: "RP",
    prefix: "RP",
    prefixLabelTh: "RP",
    prefixLabelEn: "RP",
    nameTh: "เหล็กแป๊บแบน",
    nameEn: "Rectangular Pipe (RP)",
    dotClass: "bg-blue-500",
    barClass: "bg-blue-500",
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  },
  {
    key: "CH",
    prefix: "CH",
    prefixLabelTh: "CH",
    prefixLabelEn: "CH",
    nameTh: "เหล็กตัวซี",
    nameEn: "C-Channel (CH)",
    dotClass: "bg-indigo-500",
    barClass: "bg-indigo-500",
    badgeClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
  },
  {
    key: "FB",
    prefix: "FB",
    prefixLabelTh: "FB",
    prefixLabelEn: "FB",
    nameTh: "เหล็กMINI",
    nameEn: "Steel MINI (FB)",
    dotClass: "bg-amber-500",
    barClass: "bg-amber-500",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  {
    key: "FS",
    prefix: "FS",
    prefixLabelTh: "FS",
    prefixLabelEn: "FS",
    nameTh: "เหล็กลูกค้า",
    nameEn: "Customer Steel (FS)",
    dotClass: "bg-emerald-500",
    barClass: "bg-emerald-500",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  {
    key: "ZF",
    prefix: "ZF",
    prefixLabelTh: "ZF",
    prefixLabelEn: "ZF",
    nameTh: "เหล็กZ",
    nameEn: "Steel Z (ZF)",
    dotClass: "bg-violet-500",
    barClass: "bg-violet-500",
    badgeClass: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30",
  },
  {
    key: "VM",
    prefix: "VM",
    prefixLabelTh: "VM",
    prefixLabelEn: "VM",
    nameTh: "เหล็กVM",
    nameEn: "Steel VM (VM)",
    dotClass: "bg-rose-500",
    barClass: "bg-rose-500",
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  },
  {
    key: "0S1",
    prefix: "0S1",
    prefixLabelTh: "0S1",
    prefixLabelEn: "0S1",
    nameTh: "เหล็กPrime",
    nameEn: "Steel Prime (0S1)",
    dotClass: "bg-teal-500",
    barClass: "bg-teal-500",
    badgeClass: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30",
  },
  {
    key: "OTHER",
    prefix: null,
    prefixLabelTh: "อื่นๆ",
    prefixLabelEn: "Other",
    nameTh: "เหล็กOther",
    nameEn: "Steel Other",
    dotClass: "bg-orange-500",
    barClass: "bg-orange-500",
    badgeClass: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30",
  },
];

export function DailyReportView({
  inboundList,
  outboundList,
  movementHistoryList,
  pickLists,
  sapMasterMap,
  onSelectedDateChange,
}: DailyReportViewProps) {
  const { language } = useLanguage();
  const isThai = language === "th";

  // Helper to format Date as local YYYY-MM-DD (avoiding UTC shift from toISOString)
  const formatLocalDateStr = (d: Date): string => {
    const yy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
  };

  // Helper to format thickness and width with exactly 2 decimal places (.toFixed(2))
  const formatDimension2Decimals = (val: string | number | undefined | null, defaultIfEmpty?: string): string => {
    if (val === undefined || val === null || val === "") {
      return defaultIfEmpty !== undefined ? defaultIfEmpty : "-";
    }
    if (val === "-") return "-";
    const str = String(val).trim();
    if (str === "-") return "-";
    const match = str.match(/-?\d+(?:\.\d+)?/);
    if (!match) return str;
    const num = parseFloat(match[0]);
    if (isNaN(num)) return str;
    return `${num.toFixed(2)} mm`;
  };

  // Filter Header States
  const todayStr = useMemo(() => formatLocalDateStr(new Date()), []);
  const operationalTodayStr = useMemo(() => {
    const now = new Date();
    if (now.getHours() < 8) {
      return formatLocalDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    }
    return formatLocalDateStr(now);
  }, []);
  const [reportMode, setReportMode] = useState<"daily" | "monthly" | "space">("daily");
  const [selectedDate, setSelectedDate] = useState<string>(operationalTodayStr);
  const [selectedShift, setSelectedShift] = useState<"day" | "night">(() => {
    const h = new Date().getHours();
    return h >= 8 && h < 20 ? "day" : "night";
  });
  const [hasUserChangedShift, setHasUserChangedShift] = useState<boolean>(false);

  // Monthly Report Filter States
  const [selectedMonth, setSelectedMonth] = useState<string>(() => operationalTodayStr.slice(0, 7));
  const [monthlyShiftFilter, setMonthlyShiftFilter] = useState<"all" | "day" | "night">("all");
  const [showOnlyActiveDays, setShowOnlyActiveDays] = useState<boolean>(false);
  const [monthlyLedgerPage, setMonthlyLedgerPage] = useState<number>(1);
  const [monthlyLedgerPageSize, setMonthlyLedgerPageSize] = useState<number>(10);

  // Section 1: SM01-SM04 Inbound Report Table Pagination State
  const [smInboundPage, setSmInboundPage] = useState<number>(1);
  const [smInboundPageSize, setSmInboundPageSize] = useState<number>(10);
  const [dispensingBuildingFilter, setDispensingBuildingFilter] = useState<"all" | OutboundBuildingId>("all");

  // Screenshot Capture & LINE Share States (Scoped from Total Inbound KPI Card through Chart 4)
  const dailySummaryCaptureRef = useRef<HTMLDivElement | null>(null);
  const [isCapturingSummary, setIsCapturingSummary] = useState<boolean>(false);
  const [shareModalMode, setShareModalMode] = useState<"capture" | "line" | null>(null);
  const [capturedSummary, setCapturedSummary] = useState<{
    dataUrl: string;
    blob: Blob | null;
    fileName: string;
  } | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureFeedback, setCaptureFeedback] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);
  const [customLineMessage, setCustomLineMessage] = useState<string>("");
  const [isLineMessageEdited, setIsLineMessageEdited] = useState<boolean>(false);

  useEffect(() => {
    setSmInboundPage(1);
    setDispensingBuildingFilter("all");
    onSelectedDateChange?.(selectedDate);
  }, [selectedDate, selectedShift, onSelectedDateChange]);

  // Storage Space Report Filter States
  const [spaceReportSubTab, setSpaceReportSubTab] = useState<"warehouse" | "machine">("warehouse");
  const [spaceBuildingFilter, setSpaceBuildingFilter] = useState<string>("all");
  const [spaceBasketStatusFilter, setSpaceBasketStatusFilter] = useState<string>("all");
  const [spaceMachineCategoryFilter, setSpaceMachineCategoryFilter] = useState<"all" | "pipe" | "c_channel">("all");
  const [showOnlyActiveMachines, setShowOnlyActiveMachines] = useState<boolean>(false);
  const [spaceStorageTick, setSpaceStorageTick] = useState<number>(0);
  const [machineStagingConfigs, setMachineStagingConfigs] = useState<MachineStagingConfig[]>(() =>
    getStoredMachineStaging()
  );

  const STORAGE_KEY_MACHINE_PRODUCTION_STATUS = "tmt_wms_machine_production_status_v1";

  const [machineProductionStatus, setMachineProductionStatus] = useState<
    Record<
      string,
      {
        waitingMoveInActive: boolean;
        waitingMoveInCoils: number;
        waitingSlitActive: boolean;
        waitingSlitCoils: number;
      }
    >
  >(() => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const saved = localStorage.getItem("tmt_wms_machine_production_status_v1");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === "object") return parsed;
        }
      }
    } catch {}
    return {};
  });

  const handleUpdateProductionStatus = (
    machineId: string,
    updates: Partial<{
      waitingMoveInActive: boolean;
      waitingMoveInCoils: number;
      waitingSlitActive: boolean;
      waitingSlitCoils: number;
    }>
  ) => {
    setMachineProductionStatus((prev) => {
      const current = prev[machineId] || {
        waitingMoveInActive: false,
        waitingMoveInCoils: 0,
        waitingSlitActive: false,
        waitingSlitCoils: 0,
      };
      const updated = {
        ...prev,
        [machineId]: {
          ...current,
          ...updates,
        },
      };
      try {
        localStorage.setItem(
          "tmt_wms_machine_production_status_v1",
          JSON.stringify(updated)
        );
      } catch {}
      saveSlitMachineStagingToCloud({ productionStatus: updated }).catch(console.error);
      return updated;
    });
  };

  const { totalWaitingMoveIn, totalWaitingSlit } = useMemo(() => {
    let moveIn = 0;
    let slit = 0;
    Object.values(machineProductionStatus).forEach((item) => {
      if (item.waitingMoveInActive && item.waitingMoveInCoils > 0) {
        moveIn += item.waitingMoveInCoils;
      } else if (item.waitingSlitActive) {
        slit += 1;
      }
    });
    return { totalWaitingMoveIn: moveIn, totalWaitingSlit: slit };
  }, [machineProductionStatus]);

  useEffect(() => {
    const unsubSpace = ensureWarehouseSpaceCloudSync();

    const unsubMachineCloud = subscribeToSlitMachineStaging((cloudDoc) => {
      if (cloudDoc && Array.isArray(cloudDoc.machines) && cloudDoc.machines.length > 0) {
        saveStoredMachineStaging(cloudDoc.machines, { skipCloudWrite: true });
      }
      if (cloudDoc?.productionStatus && typeof cloudDoc.productionStatus === "object") {
        setMachineProductionStatus((prev) => {
          if (JSON.stringify(prev) === JSON.stringify(cloudDoc.productionStatus)) return prev;
          try {
            localStorage.setItem(
              "tmt_wms_machine_production_status_v1",
              JSON.stringify(cloudDoc.productionStatus)
            );
          } catch {}
          return cloudDoc.productionStatus!;
        });
      }
    });

    const refreshStaging = () => {
      setMachineStagingConfigs(getStoredMachineStaging());
      setSpaceStorageTick((t) => t + 1);
    };

    const handleStorageSync = (e: StorageEvent) => {
      refreshStaging();
      if (e.key === "tmt_wms_machine_production_status_v1" && e.newValue) {
        try {
          setMachineProductionStatus(JSON.parse(e.newValue));
        } catch {}
      }
    };

    window.addEventListener(MACHINE_STAGING_UPDATED_EVENT, refreshStaging);
    window.addEventListener(MASTER_BASKET_LAYOUT_UPDATED_EVENT, refreshStaging);
    window.addEventListener(BUILDING_CAPACITY_UPDATED_EVENT, refreshStaging);
    window.addEventListener("storage", handleStorageSync);
    return () => {
      unsubSpace();
      unsubMachineCloud();
      window.removeEventListener(MACHINE_STAGING_UPDATED_EVENT, refreshStaging);
      window.removeEventListener(MASTER_BASKET_LAYOUT_UPDATED_EVENT, refreshStaging);
      window.removeEventListener(BUILDING_CAPACITY_UPDATED_EVENT, refreshStaging);
      window.removeEventListener("storage", handleStorageSync);
    };
  }, []);

  // Helper to get next/previous calendar day string YYYY-MM-DD in local time
  const getNextDayStr = (dateStr: string): string => {
    const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
    if (!y || !m || !d) return dateStr;
    const nextD = new Date(y, m - 1, d + 1);
    return formatLocalDateStr(nextD);
  };

  const getPrevDayStr = (dateStr: string): string => {
    const [y, m, d] = dateStr.split("-").map((n) => parseInt(n, 10));
    if (!y || !m || !d) return dateStr;
    const prevD = new Date(y, m - 1, d - 1);
    return formatLocalDateStr(prevD);
  };

  // Helper to parse date-only YYYY-MM-DD or DD/MM/YYYY string into [year, month(1-12), day]
  const parseDateParts = (dateStr?: string): [number, number, number] | null => {
    if (!dateStr) return null;
    const trimmed = dateStr.trim();
    const ymd = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (ymd) {
      let y = parseInt(ymd[1], 10);
      if (y > 2400) y -= 543;
      const m = parseInt(ymd[2], 10);
      const d = parseInt(ymd[3], 10);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return [y, m, d];
    }
    const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      let y = parseInt(dmy[3], 10);
      if (y > 2400) y -= 543;
      let d = parseInt(dmy[1], 10);
      let m = parseInt(dmy[2], 10);
      if (m > 12 && d <= 12) {
        const tmp = d;
        d = m;
        m = tmp;
      }
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return [y, m, d];
    }
    return null;
  };

  // Helper to parse timestamp to Date object in local time (supports ISO, YYYY-MM-DD, DD/MM/YYYY, Thai BE, date-only, and explicit fallbackDateStr for time-only)
  const parseTimestampDate = (timestampStr?: string, fallbackDateStr?: string): Date | null => {
    if (!timestampStr) return null;

    const trimmed = String(timestampStr).trim();
    if (!trimmed || trimmed === "-") return null;

    // 0. ISO string with explicit timezone (e.g. "2026-11-24T02:30:00.000Z" or "+07:00")
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
      const isoDate = new Date(trimmed);
      if (!isNaN(isoDate.getTime())) return isoDate;
    }

    // 1. YYYY-MM-DD HH:mm(:ss) or YYYY/MM/DD HH:mm(:ss)
    const matchFull = trimmed.match(
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[\s,T]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\s*(AM|PM))?/i
    );
    if (matchFull) {
      const [, y, m, d, hh, mm, ss, ampm] = matchFull;
      let yearNum = parseInt(y, 10);
      if (yearNum > 2400) yearNum -= 543;
      let hourNum = parseInt(hh, 10);
      if (ampm) {
        const upper = ampm.toUpperCase();
        if (upper === "PM" && hourNum < 12) hourNum += 12;
        if (upper === "AM" && hourNum === 12) hourNum = 0;
      }
      return new Date(yearNum, parseInt(m, 10) - 1, parseInt(d, 10), hourNum, parseInt(mm, 10), parseInt(ss || "0", 10));
    }

    // 2. DD/MM/YYYY HH:mm(:ss) or DD-MM-YYYY HH:mm(:ss) (including Thai BE years & comma separator)
    const matchThaiSlash = trimmed.match(
      /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[\s,]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\s*(AM|PM))?/i
    );
    if (matchThaiSlash) {
      const [, p1, p2, y, hh, mm, ss, ampm] = matchThaiSlash;
      let yearNum = parseInt(y, 10);
      if (yearNum > 2400) yearNum -= 543;
      let dayNum = parseInt(p1, 10);
      let monthNum = parseInt(p2, 10);
      if (monthNum > 12 && dayNum <= 12) {
        const tmp = dayNum;
        dayNum = monthNum;
        monthNum = tmp;
      }
      let hourNum = parseInt(hh, 10);
      if (ampm) {
        const upper = ampm.toUpperCase();
        if (upper === "PM" && hourNum < 12) hourNum += 12;
        if (upper === "AM" && hourNum === 12) hourNum = 0;
      }
      return new Date(yearNum, monthNum - 1, dayNum, hourNum, parseInt(mm, 10), parseInt(ss || "0", 10));
    }

    // 3. Date-only strings ("YYYY-MM-DD", "YYYY/MM/DD", "DD/MM/YYYY", "DD/MM/2569") -> local 08:00:00 (Day shift)
    const dateOnlyParts = parseDateParts(trimmed);
    if (dateOnlyParts) {
      const [y, m, d] = dateOnlyParts;
      return new Date(y, m - 1, d, 8, 0, 0);
    }

    // 4. Time-only string ("10:15" or "07:51:30") — ONLY valid when an explicit fallbackDateStr is provided
    const matchTime = trimmed.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\s*(AM|PM))?$/i);
    if (matchTime) {
      const fallbackParts = parseDateParts(fallbackDateStr);
      if (!fallbackParts) return null;
      const [sy, sm, sd] = fallbackParts;
      const [, hh, mm, ss, ampm] = matchTime;
      let hourNum = parseInt(hh, 10);
      if (ampm) {
        const upper = ampm.toUpperCase();
        if (upper === "PM" && hourNum < 12) hourNum += 12;
        if (upper === "AM" && hourNum === 12) hourNum = 0;
      }
      return new Date(sy, sm - 1, sd, hourNum, parseInt(mm, 10), parseInt(ss || "0", 10));
    }

    // 5. Fallback direct Date parsing
    const directDate = new Date(trimmed);
    if (!isNaN(directDate.getTime())) {
      return directDate;
    }

    return null;
  };

  // Resolve PickList item timestamp safely, pairing time-only scannedAt/machineIssuedAt with pl.createdDate
  const resolvePickListItemTimestamp = (
    item: PickListOrder["items"][number],
    pl: PickListOrder
  ): { rawTs?: string; fallbackDateStr?: string } => {
    const candidate = (item.machineIssuedAt || item.scannedAt || pl.createdAt || "").trim();
    if (candidate) {
      // If candidate already includes a date, parse directly without fallback
      if (parseTimestampDate(candidate)) {
        return { rawTs: candidate };
      }
      // If candidate is time-only (e.g. "09:15") and PickList has createdDate, pair them carefully
      const timeMatch = candidate.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
      if (timeMatch && pl.createdDate) {
        const dateParts = parseDateParts(pl.createdDate);
        if (dateParts) {
          const baseDateStr = formatLocalDateStr(new Date(dateParts[0], dateParts[1] - 1, dateParts[2]));
          const itemHour = parseInt(timeMatch[1], 10);
          const createdTimeMatch = (pl.createdAt || "").trim().match(/^(\d{1,2}):(\d{1,2})/);
          const createdHour = createdTimeMatch ? parseInt(createdTimeMatch[1], 10) : -1;
          // If PickList was created during evening night-shift (>=20:00) and scanned after midnight (<08:00), calendar date is next day
          const resolvedFallbackDate =
            createdHour >= 20 && itemHour < 8 ? getNextDayStr(baseDateStr) : baseDateStr;
          return { rawTs: candidate, fallbackDateStr: resolvedFallbackDate };
        }
      }
    }
    if (pl.createdDate) {
      return { rawTs: pl.createdDate };
    }
    return {};
  };

  // Canonical Operational Date + Shift classifier (shared by BOTH Daily Report and Monthly Report)
  // - Day Shift   (08:00 - 19:59): operational date = calendar date D, shift = "day"
  // - Night Shift (20:00 - 23:59): operational date = calendar date D, shift = "night"
  // - Night Shift (00:00 - 07:59): operational date = previous day D-1, shift = "night"
  const getOperationalDateAndShift = (
    timestampStr?: string,
    fallbackDateStr?: string
  ): { opDateStr: string; shift: "day" | "night"; date: Date } | null => {
    const dt = parseTimestampDate(timestampStr, fallbackDateStr);
    if (!dt) return null;

    const recDateStr = formatLocalDateStr(dt);
    const recHour = dt.getHours();

    if (recHour >= 8 && recHour < 20) {
      return { opDateStr: recDateStr, shift: "day", date: dt };
    }
    if (recHour >= 20) {
      return { opDateStr: recDateStr, shift: "night", date: dt };
    }
    // 00:00 - 07:59 belongs to the Night Shift that started at 20:00 on the previous operational day
    return { opDateStr: getPrevDayStr(recDateStr), shift: "night", date: dt };
  };

  // Helper to check if a Date/Timestamp falls within selected operational date and shift
  const isRecordInShift = (
    timestampStr: string | undefined,
    targetDate: string,
    targetShift: "day" | "night",
    fallbackDateStr?: string
  ): boolean => {
    const info = getOperationalDateAndShift(timestampStr, fallbackDateStr);
    if (!info) return false;
    return info.opDateStr === targetDate && info.shift === targetShift;
  };

  const isRecordInSelectedShift = (timestampStr?: string, fallbackDateStr?: string): boolean => {
    return isRecordInShift(timestampStr, selectedDate, selectedShift, fallbackDateStr);
  };

  // Helper to normalize inbound machine name consistently across Daily and Monthly reports
  const resolveInboundMachine = (item: SlitBarcodeRecord): string => {
    const isExternal =
      item.inboundType === "external" ||
      (item.machine || "").trim().toUpperCase() === "EXTERNAL" ||
      Boolean(item.conditionText && item.conditionText.includes("ภายนอก"));
    if (isExternal) return "EXTERNAL";
    const rawMachine = (item.machine || "").trim().toUpperCase();
    if (!rawMachine || rawMachine === "-") return "SM01";
    // Protect against outbound dispensing machine codes overwriting an inbound machine label
    if (/^(TM|CF|ML|ZF)\d*/i.test(rawMachine)) return "SM01";
    return rawMachine;
  };

  // Helper to safely resolve weightKg from record, unrestricted string, SAP master, or batch lookup map
  const resolveRecordWeightKg = (
    rawWeight: unknown,
    rawUnrestricted?: string,
    sapWeight?: number,
    fallbackWeight?: number
  ): number => {
    const primary = sanitizeWeightKg(rawWeight, rawUnrestricted);
    if (primary > 0) return primary;
    if (sapWeight && sapWeight > 0) return sapWeight;
    if (fallbackWeight && fallbackWeight > 0) return fallbackWeight;
    return 0;
  };

  // Auto-select shift that has activity on selectedDate if user hasn't manually toggled shift
  useEffect(() => {
    if (hasUserChangedShift) return;
    const allRecs = [...inboundList, ...outboundList, ...movementHistoryList];
    const hasActivityInShift = (shift: "day" | "night"): boolean => {
      if (allRecs.some((r) => r.batch && isRecordInShift(r.scanTimestamp, selectedDate, shift))) {
        return true;
      }
      return pickLists.some((pl) =>
        (pl.items || []).some((item) => {
          if (!item.batch || !(item.status === "verified" || item.machineIssued)) return false;
          const { rawTs, fallbackDateStr } = resolvePickListItemTimestamp(item, pl);
          return isRecordInShift(rawTs, selectedDate, shift, fallbackDateStr);
        })
      );
    };

    if (!hasActivityInShift(selectedShift)) {
      const otherShift: "day" | "night" = selectedShift === "day" ? "night" : "day";
      if (hasActivityInShift(otherShift)) {
        setSelectedShift(otherShift);
      }
    }
  }, [inboundList, outboundList, movementHistoryList, pickLists, selectedDate, selectedShift, hasUserChangedShift]);

  // Formatted display time string (e.g. "09:15" or "21:40")
  const formatTimeDisplay = (timestampStr?: string, fallbackDateStr?: string): string => {
    const dt = parseTimestampDate(timestampStr, fallbackDateStr);
    if (!dt) return timestampStr || "-";
    return dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  };

  // Shared Batch -> Weight lookup map (SAP Master + Inbound + History + Outbound)
  const batchWeightLookupMap = useMemo(() => {
    const map = new Map<string, number>();
    sapMasterMap.forEach((sap, bKey) => {
      const w = sanitizeWeightKg(sap.weightKg, sap.unrestricted);
      if (w > 0) map.set(bKey.trim().toUpperCase(), w);
    });
    [...inboundList, ...movementHistoryList, ...outboundList].forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      const w = sanitizeWeightKg(r.weightKg, r.unrestricted);
      const existing = map.get(bKey) || 0;
      if (w > 0) {
        map.set(bKey, w);
      } else if (existing > 0) {
        map.set(bKey, existing);
      }
    });
    return map;
  }, [sapMasterMap, inboundList, movementHistoryList, outboundList]);

  // =========================================================================
  // SECTION 1 DATA: Inbound from machines SM01 - SM04 & External Inbound
  // =========================================================================
  const smInboundRecords = useMemo(() => {
    const map = new Map<string, SlitBarcodeRecord>();

    // 1. Primary source: inboundList (all records received into warehouse via + รับเข้า)
    // Do NOT exclude records even if their orderNo/conditionText was later updated during outbound preparation
    for (const item of inboundList) {
      if (!item.batch) continue;
      if (item.mode === "outbound") continue;
      const bKey = item.batch.trim().toUpperCase();

      if (!isRecordInSelectedShift(item.scanTimestamp)) continue;

      const machine = resolveInboundMachine(item);

      if (!map.has(bKey)) {
        const sapMatch = sapMasterMap.get(bKey);
        const weightKg = resolveRecordWeightKg(
          item.weightKg,
          item.unrestricted,
          sapMatch?.weightKg,
          batchWeightLookupMap.get(bKey)
        );
        map.set(bKey, {
          ...item,
          machine,
          weightKg,
          grade: item.grade || sapMatch?.grade || "-",
          certThickness: formatDimension2Decimals(item.certThickness || sapMatch?.certThickness, "2.50 mm"),
          width: formatDimension2Decimals(item.width || sapMatch?.width, "100.00 mm"),
        });
      }
    }

    // 2. Fallback source: movementHistoryList for any inbound record not already in map
    for (const item of movementHistoryList) {
      if (!item.batch) continue;
      const bKey = item.batch.trim().toUpperCase();
      if (map.has(bKey)) continue;

      const loc = (item.location || item.storageLocation || "").trim();
      if (item.mode === "outbound" || loc.startsWith("เบิก") || loc.includes("เบิก")) {
        continue;
      }

      const isExternal =
        item.inboundType === "external" ||
        (item.machine || "").trim().toUpperCase() === "EXTERNAL" ||
        Boolean(item.conditionText && item.conditionText.includes("ภายนอก"));
      const rawMachine = (item.machine || "").trim().toUpperCase();
      const isSmOrInbound =
        isExternal ||
        rawMachine.startsWith("SM") ||
        item.mode === "inbound";

      if (!isSmOrInbound) continue;
      if (!isRecordInSelectedShift(item.scanTimestamp)) continue;

      const sapMatch = sapMasterMap.get(bKey);
      const weightKg = resolveRecordWeightKg(
        item.weightKg,
        item.unrestricted,
        sapMatch?.weightKg,
        batchWeightLookupMap.get(bKey)
      );
      map.set(bKey, {
        ...item,
        machine: resolveInboundMachine(item),
        weightKg,
        grade: item.grade || sapMatch?.grade || "-",
        certThickness: formatDimension2Decimals(item.certThickness || sapMatch?.certThickness, "2.50 mm"),
        width: formatDimension2Decimals(item.width || sapMatch?.width, "100.00 mm"),
      });
    }

    return Array.from(map.values());
  }, [inboundList, movementHistoryList, sapMasterMap, batchWeightLookupMap, selectedDate, selectedShift]);

  const totalSmInboundWeightKg = useMemo(() => {
    return smInboundRecords.reduce((sum, r) => sum + (r.weightKg || 0), 0);
  }, [smInboundRecords]);

  const {
    internalSmInboundRecords,
    externalInboundRecords,
    totalInternalSmInboundWeightKg,
    totalExternalInboundWeightKg,
  } = useMemo(() => {
    const internal: SlitBarcodeRecord[] = [];
    const external: SlitBarcodeRecord[] = [];
    let intKg = 0;
    let extKg = 0;

    smInboundRecords.forEach((r) => {
      const isExt = r.machine === "EXTERNAL" || r.inboundType === "external" || r.conditionText?.includes("ภายนอก");
      if (isExt) {
        external.push(r);
        extKg += r.weightKg || 0;
      } else {
        internal.push(r);
        intKg += r.weightKg || 0;
      }
    });

    return {
      internalSmInboundRecords: internal,
      externalInboundRecords: external,
      totalInternalSmInboundWeightKg: intKg,
      totalExternalInboundWeightKg: extKg,
    };
  }, [smInboundRecords]);

  // =========================================================================
  // SECTION 2 DATA: Machine Issuance / Dispensing Report (with Source Building)
  // =========================================================================
  const batchSourceLookupMap = useMemo(() => {
    const map = new Map<string, { buildingId: WarehouseBuildingId; sourceLocation: string }>();

    const tryRegister = (rawBatch?: string, ...candidateLocs: (string | undefined)[]) => {
      if (!rawBatch) return;
      const bKey = rawBatch.trim().toUpperCase();
      if (!bKey) return;

      for (const raw of candidateLocs) {
        const bId = resolveWarehouseBuildingId(raw);
        if (bId) {
          const cleanLoc = extractCleanWarehouseLocation(raw);
          const existing = map.get(bKey);
          if (!existing || (!existing.sourceLocation && cleanLoc)) {
            map.set(bKey, { buildingId: bId, sourceLocation: cleanLoc });
          }
          return;
        }
      }
    };

    // Priority 1: Movement history (previousLocation before dispatch, or non-outbound storage location)
    movementHistoryList.forEach((r) => {
      tryRegister(r.batch, r.previousLocation, r.mode !== "outbound" ? r.location : undefined, r.storageLocation);
    });

    // Priority 2: Inbound list (recorded warehouse location / storageLocation / previousLocation)
    inboundList.forEach((r) => {
      tryRegister(r.batch, r.location, r.storageLocation, r.previousLocation);
    });

    // Priority 3: Outbound records themselves (previousLocation / storageLocation)
    outboundList.forEach((r) => {
      tryRegister(r.batch, r.previousLocation, r.storageLocation);
    });

    // Priority 4: Pick list item storageLocation
    pickLists.forEach((pl) => {
      (pl.items || []).forEach((item) => {
        tryRegister(item.batch, item.storageLocation);
      });
    });

    // Priority 5: SAP Master storageLocation
    sapMasterMap.forEach((sapItem, bKey) => {
      tryRegister(bKey, sapItem.storageLocation);
    });

    return map;
  }, [inboundList, outboundList, movementHistoryList, pickLists, sapMasterMap]);

  const machineDispensingRecords = useMemo(() => {
    const resolveSourceBuilding = (
      bKey: string,
      ...directCandidates: (string | undefined)[]
    ): {
      sourceBuildingId: OutboundBuildingId;
      sourceBuildingLabel: string;
      sourceLocation: string;
    } => {
      for (const candidate of directCandidates) {
        const bId = resolveWarehouseBuildingId(candidate);
        if (bId) {
          return {
            sourceBuildingId: bId,
            sourceBuildingLabel: getOutboundBuildingLabel(bId, isThai),
            sourceLocation: extractCleanWarehouseLocation(candidate),
          };
        }
      }
      const mapped = batchSourceLookupMap.get(bKey);
      if (mapped) {
        return {
          sourceBuildingId: mapped.buildingId,
          sourceBuildingLabel: getOutboundBuildingLabel(mapped.buildingId, isThai),
          sourceLocation: mapped.sourceLocation,
        };
      }
      const fallbackLoc = directCandidates.map((c) => extractCleanWarehouseLocation(c)).find(Boolean) || "";
      return {
        sourceBuildingId: "UNKNOWN",
        sourceBuildingLabel: getOutboundBuildingLabel("UNKNOWN", isThai),
        sourceLocation: fallbackLoc,
      };
    };

    const results: {
      id: string;
      time: string;
      rawTimestamp?: string;
      fallbackDateStr?: string;
      orderNo: string;
      batch: string;
      sourceBuildingId: OutboundBuildingId;
      sourceBuildingLabel: string;
      sourceLocation: string;
      destinationMachine: string;
      weightKg: number;
      status: string;
    }[] = [];

    const processedBatches = new Set<string>();

    // 1. Collect from outboundList
    outboundList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (processedBatches.has(bKey)) return;

      if (!isRecordInSelectedShift(r.scanTimestamp)) return;

      const sapMatch = sapMasterMap.get(bKey);
      const weightKg = resolveRecordWeightKg(
        r.weightKg,
        r.unrestricted,
        sapMatch?.weightKg,
        batchWeightLookupMap.get(bKey)
      );
      const sourceInfo = resolveSourceBuilding(bKey, r.previousLocation, r.storageLocation, sapMatch?.storageLocation);

      processedBatches.add(bKey);
      results.push({
        id: r.id || `DISP-${bKey}`,
        time: formatTimeDisplay(r.scanTimestamp),
        rawTimestamp: r.scanTimestamp,
        orderNo: r.orderNo && r.orderNo !== "-" ? r.orderNo : "-",
        batch: r.batch,
        ...sourceInfo,
        destinationMachine: (r.machine || r.location?.replace(/^เบิก\s*/, "").replace(/^หน้าเครื่อง\s*/, "") || "-")
          .trim()
          .toUpperCase(),
        weightKg,
        status: isThai ? "เบิกจ่ายสำเร็จ" : "Dispatched",
      });
    });

    // 2. Collect from pickLists verified / machineIssued items
    pickLists.forEach((pl) => {
      (pl.items || []).forEach((item) => {
        if (!item.batch) return;
        const bKey = item.batch.trim().toUpperCase();

        if (processedBatches.has(bKey)) return;

        if (item.status === "verified" || item.machineIssued) {
          const { rawTs, fallbackDateStr } = resolvePickListItemTimestamp(item, pl);
          if (!isRecordInSelectedShift(rawTs, fallbackDateStr)) return;

          const sapMatch = sapMasterMap.get(bKey);
          const weightKg = resolveRecordWeightKg(
            item.reqQty,
            undefined,
            sapMatch?.weightKg,
            batchWeightLookupMap.get(bKey)
          );
          const sourceInfo = resolveSourceBuilding(bKey, item.storageLocation, sapMatch?.storageLocation);

          processedBatches.add(bKey);
          results.push({
            id: item.id || `DISP-PL-${bKey}`,
            time: formatTimeDisplay(rawTs, fallbackDateStr),
            rawTimestamp: rawTs,
            fallbackDateStr,
            orderNo: pl.orderNo,
            batch: item.batch,
            ...sourceInfo,
            destinationMachine: (pl.machineId || "-").trim().toUpperCase(),
            weightKg,
            status: item.machineIssued
              ? (isThai ? "จ่ายเข้าเครื่องแล้ว" : "Issued at Machine")
              : (isThai ? "เตรียมแล้ว" : "Prepared"),
          });
        }
      });
    });

    // 3. Collect from movementHistoryList where mode or location indicates dispensing
    movementHistoryList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (processedBatches.has(bKey)) return;

      const loc = (r.location || "").trim();
      const upperLoc = loc.toUpperCase();
      if (
        r.mode === "outbound" ||
        loc.startsWith("เบิก") ||
        loc.includes("เบิก") ||
        loc.includes("หน้าเครื่อง") ||
        ["CF", "ML", "ZF"].includes(upperLoc)
      ) {
        if (!isRecordInSelectedShift(r.scanTimestamp)) return;

        const sapMatch = sapMasterMap.get(bKey);
        const weightKg = resolveRecordWeightKg(
          r.weightKg,
          r.unrestricted,
          sapMatch?.weightKg,
          batchWeightLookupMap.get(bKey)
        );
        const sourceInfo = resolveSourceBuilding(bKey, r.previousLocation, r.storageLocation, sapMatch?.storageLocation);

        processedBatches.add(bKey);
        results.push({
          id: r.id || `DISP-MH-${bKey}`,
          time: formatTimeDisplay(r.scanTimestamp),
          rawTimestamp: r.scanTimestamp,
          orderNo: r.orderNo && r.orderNo !== "-" ? r.orderNo : "-",
          batch: r.batch,
          ...sourceInfo,
          destinationMachine: (r.machine || loc.replace(/^เบิก\s*/, "").replace(/^หน้าเครื่อง\s*/, "") || "-")
            .trim()
            .toUpperCase(),
          weightKg,
          status: isThai ? "เบิกจ่ายสำเร็จ" : "Dispatched",
        });
      }
    });

    return results;
  }, [
    outboundList,
    pickLists,
    movementHistoryList,
    sapMasterMap,
    batchWeightLookupMap,
    batchSourceLookupMap,
    selectedDate,
    selectedShift,
    isThai,
  ]);

  const totalDispensedWeightKg = useMemo(() => {
    return machineDispensingRecords.reduce((sum, r) => sum + (r.weightKg || 0), 0);
  }, [machineDispensingRecords]);

  // Outbound / Dispensing breakdown by source warehouse building
  const dispensingByBuildingSummary = useMemo(() => {
    const map = new Map<
      OutboundBuildingId,
      {
        buildingId: OutboundBuildingId;
        label: string;
        coils: number;
        weightKg: number;
        machines: Set<string>;
      }
    >();

    REPORT_BUILDING_META.forEach((meta) => {
      map.set(meta.buildingId, {
        buildingId: meta.buildingId,
        label: isThai ? meta.buildingNameTh : meta.buildingNameEn,
        coils: 0,
        weightKg: 0,
        machines: new Set<string>(),
      });
    });

    machineDispensingRecords.forEach((r) => {
      const bId = r.sourceBuildingId;
      if (!map.has(bId)) {
        map.set(bId, {
          buildingId: bId,
          label: getOutboundBuildingLabel(bId, isThai),
          coils: 0,
          weightKg: 0,
          machines: new Set<string>(),
        });
      }
      const entry = map.get(bId)!;
      entry.coils += 1;
      entry.weightKg += r.weightKg || 0;
      if (r.destinationMachine && r.destinationMachine !== "-") {
        entry.machines.add(r.destinationMachine);
      }
    });

    const totalCoils = machineDispensingRecords.length;
    const orderedIds: OutboundBuildingId[] = ["H", "F", "E9", "E10", "I"];
    if ((map.get("UNKNOWN")?.coils || 0) > 0) {
      orderedIds.push("UNKNOWN");
    }

    return orderedIds.map((id) => {
      const entry = map.get(id)!;
      const percentage =
        totalDispensedWeightKg > 0
          ? Math.round((entry.weightKg / totalDispensedWeightKg) * 100)
          : totalCoils > 0
          ? Math.round((entry.coils / totalCoils) * 100)
          : 0;
      return {
        buildingId: entry.buildingId,
        label: entry.label,
        coils: entry.coils,
        weightKg: entry.weightKg,
        tons: entry.weightKg / 1000,
        percentage,
        machines: Array.from(entry.machines).sort(),
      };
    });
  }, [machineDispensingRecords, totalDispensedWeightKg, isThai]);

  const activeDispensingBuildings = useMemo(
    () => dispensingByBuildingSummary.filter((b) => b.coils > 0),
    [dispensingByBuildingSummary]
  );

  const filteredMachineDispensingRecords = useMemo(() => {
    if (dispensingBuildingFilter === "all") return machineDispensingRecords;
    return machineDispensingRecords.filter((r) => r.sourceBuildingId === dispensingBuildingFilter);
  }, [machineDispensingRecords, dispensingBuildingFilter]);

  const filteredDispensedWeightKg = useMemo(
    () => filteredMachineDispensingRecords.reduce((sum, r) => sum + (r.weightKg || 0), 0),
    [filteredMachineDispensingRecords]
  );

  // =========================================================================
  // SECTION 3 DATA: Modern Visual Charts & KPI Analytics
  // =========================================================================

  // =========================================================================
  // SECTION 3 DATA: Modern Visual Charts & KPI Analytics
  // =========================================================================

  // Chart 1 Data: Inbound SM01 - SM04 & External Inbound
  const smInboundChartData = useMemo(() => {
    const smMachines = ["SM01", "SM02", "SM03", "SM04", "EXTERNAL"];
    const inboundMap: Record<string, { kg: number; coils: number }> = {
      SM01: { kg: 0, coils: 0 },
      SM02: { kg: 0, coils: 0 },
      SM03: { kg: 0, coils: 0 },
      SM04: { kg: 0, coils: 0 },
      EXTERNAL: { kg: 0, coils: 0 },
    };

    smInboundRecords.forEach((r) => {
      let m = (r.machine || "SM01").trim().toUpperCase();
      if (r.inboundType === "external" || r.conditionText?.includes("ภายนอก")) {
        m = "EXTERNAL";
      }
      if (!inboundMap[m]) inboundMap[m] = { kg: 0, coils: 0 };
      inboundMap[m].kg += r.weightKg || 0;
      inboundMap[m].coils += 1;
    });

    const activeSmMachines = Array.from(new Set([...smMachines, ...Object.keys(inboundMap)]));

    return activeSmMachines.map((m) => ({
      machine: m === "EXTERNAL" ? (isThai ? "รับเข้าภายนอก" : "EXTERNAL") : m,
      machineKey: m,
      inboundKg: inboundMap[m]?.kg || 0,
      coilCount: inboundMap[m]?.coils || 0,
    }));
  }, [smInboundRecords, isThai]);

  const maxSmInboundKg = useMemo(() => {
    let max = 1000;
    smInboundChartData.forEach((d) => {
      if (d.inboundKg > max) max = d.inboundKg;
    });
    return max * 1.15;
  }, [smInboundChartData]);

  const maxSmInboundCoils = useMemo(() => {
    let max = 5;
    smInboundChartData.forEach((d) => {
      if (d.coilCount > max) max = d.coilCount;
    });
    return max * 1.2;
  }, [smInboundChartData]);

  // Chart 2 Data: Machine Dispensing pure outbound weight & coil count
  const machineDispensingChartData = useMemo(() => {
    const defaultDispensingMachines = ["TM01", "ML01", "ZF01", "CF01"];
    const dispensedMap: Record<string, { kg: number; coils: number }> = {};

    defaultDispensingMachines.forEach((m) => {
      dispensedMap[m] = { kg: 0, coils: 0 };
    });

    machineDispensingRecords.forEach((r) => {
      const m = (r.destinationMachine || "TM01").trim().toUpperCase();
      if (!dispensedMap[m]) dispensedMap[m] = { kg: 0, coils: 0 };
      dispensedMap[m].kg += r.weightKg || 0;
      dispensedMap[m].coils += 1;
    });

    const activeMachines = Array.from(new Set([...defaultDispensingMachines, ...Object.keys(dispensedMap)]));

    return activeMachines.map((m) => ({
      machine: m,
      dispensedKg: dispensedMap[m]?.kg || 0,
      coilCount: dispensedMap[m]?.coils || 0,
    }));
  }, [machineDispensingRecords]);

  const maxDispensingKg = useMemo(() => {
    let max = 1000;
    machineDispensingChartData.forEach((d) => {
      if (d.dispensedKg > max) max = d.dispensedKg;
    });
    return max * 1.15;
  }, [machineDispensingChartData]);

  // Inbound vs Outbound Distribution for Chart 3 (Combined across BOTH shifts: Day + Night)
  const { inOutDistribution, bothShiftsSummary } = useMemo(() => {
    const getRecordShiftOnSelectedDate = (
      timestampStr?: string,
      fallbackDateStr?: string
    ): "day" | "night" | null => {
      const info = getOperationalDateAndShift(timestampStr, fallbackDateStr);
      if (!info || info.opDateStr !== selectedDate) return null;
      return info.shift;
    };

    // 1. Collect Inbound records across both shifts (SM machines + External)
    const inboundMap = new Map<string, { shift: "day" | "night"; weightKg: number }>();
    inboundList.forEach((item) => {
      if (!item.batch || item.mode === "outbound") return;
      const bKey = item.batch.trim().toUpperCase();
      const shift = getRecordShiftOnSelectedDate(item.scanTimestamp);
      if (!shift) return;

      if (!inboundMap.has(bKey)) {
        const sapMatch = sapMasterMap.get(bKey);
        inboundMap.set(bKey, {
          shift,
          weightKg: resolveRecordWeightKg(
            item.weightKg,
            item.unrestricted,
            sapMatch?.weightKg,
            batchWeightLookupMap.get(bKey)
          ),
        });
      }
    });
    movementHistoryList.forEach((item) => {
      if (!item.batch) return;
      const bKey = item.batch.trim().toUpperCase();
      if (inboundMap.has(bKey)) return;
      const loc = (item.location || item.storageLocation || "").trim();
      if (item.mode === "outbound" || loc.startsWith("เบิก") || loc.includes("เบิก")) return;
      const isExternal =
        item.inboundType === "external" ||
        (item.machine || "").trim().toUpperCase() === "EXTERNAL" ||
        Boolean(item.conditionText && item.conditionText.includes("ภายนอก"));
      const rawMachine = (item.machine || "").trim().toUpperCase();
      const isSmOrInbound = isExternal || rawMachine.startsWith("SM") || item.mode === "inbound";
      if (!isSmOrInbound) return;
      const shift = getRecordShiftOnSelectedDate(item.scanTimestamp);
      if (!shift) return;

      const sapMatch = sapMasterMap.get(bKey);
      inboundMap.set(bKey, {
        shift,
        weightKg: resolveRecordWeightKg(
          item.weightKg,
          item.unrestricted,
          sapMatch?.weightKg,
          batchWeightLookupMap.get(bKey)
        ),
      });
    });

    // 2. Collect Outbound / Dispensed records across both shifts
    const outboundMap = new Map<string, { shift: "day" | "night"; weightKg: number }>();
    outboundList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (outboundMap.has(bKey)) return;
      const shift = getRecordShiftOnSelectedDate(r.scanTimestamp);
      if (!shift) return;
      const sapMatch = sapMasterMap.get(bKey);
      outboundMap.set(bKey, {
        shift,
        weightKg: resolveRecordWeightKg(
          r.weightKg,
          r.unrestricted,
          sapMatch?.weightKg,
          batchWeightLookupMap.get(bKey)
        ),
      });
    });

    pickLists.forEach((pl) => {
      (pl.items || []).forEach((item) => {
        if (!item.batch) return;
        const bKey = item.batch.trim().toUpperCase();
        if (outboundMap.has(bKey)) return;
        if (item.status === "verified" || item.machineIssued) {
          const { rawTs, fallbackDateStr } = resolvePickListItemTimestamp(item, pl);
          const shift = getRecordShiftOnSelectedDate(rawTs, fallbackDateStr);
          if (!shift) return;
          const sapMatch = sapMasterMap.get(bKey);
          outboundMap.set(bKey, {
            shift,
            weightKg: resolveRecordWeightKg(
              item.reqQty,
              undefined,
              sapMatch?.weightKg,
              batchWeightLookupMap.get(bKey)
            ),
          });
        }
      });
    });

    movementHistoryList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (outboundMap.has(bKey)) return;
      const loc = (r.location || "").trim();
      if (
        r.mode === "outbound" ||
        loc.startsWith("เบิก") ||
        loc.includes("เบิก") ||
        loc.includes("หน้าเครื่อง") ||
        ["CF", "ML", "ZF"].includes(loc.toUpperCase())
      ) {
        const shift = getRecordShiftOnSelectedDate(r.scanTimestamp);
        if (!shift) return;
        const sapMatch = sapMasterMap.get(bKey);
        outboundMap.set(bKey, {
          shift,
          weightKg: resolveRecordWeightKg(
            r.weightKg,
            r.unrestricted,
            sapMatch?.weightKg,
            batchWeightLookupMap.get(bKey)
          ),
        });
      }
    });

    let inboundDayKg = 0;
    let inboundDayCoils = 0;
    let inboundNightKg = 0;
    let inboundNightCoils = 0;

    inboundMap.forEach(({ shift, weightKg }) => {
      if (shift === "day") {
        inboundDayCoils += 1;
        inboundDayKg += weightKg;
      } else {
        inboundNightCoils += 1;
        inboundNightKg += weightKg;
      }
    });

    let outboundDayKg = 0;
    let outboundDayCoils = 0;
    let outboundNightKg = 0;
    let outboundNightCoils = 0;

    outboundMap.forEach(({ shift, weightKg }) => {
      if (shift === "day") {
        outboundDayCoils += 1;
        outboundDayKg += weightKg;
      } else {
        outboundNightCoils += 1;
        outboundNightKg += weightKg;
      }
    });

    const totalInboundKg = inboundDayKg + inboundNightKg;
    const totalInboundCoils = inboundDayCoils + inboundNightCoils;
    const totalOutboundKg = outboundDayKg + outboundNightKg;
    const totalOutboundCoils = outboundDayCoils + outboundNightCoils;

    const grandTotalKg = totalInboundKg + totalOutboundKg;
    const grandTotalCoils = totalInboundCoils + totalOutboundCoils;

    const inboundPercent =
      grandTotalKg > 0
        ? Math.round((totalInboundKg / grandTotalKg) * 100)
        : grandTotalCoils > 0
        ? Math.round((totalInboundCoils / grandTotalCoils) * 100)
        : 0;
    const outboundPercent =
      grandTotalKg > 0 || grandTotalCoils > 0 ? Math.max(0, 100 - inboundPercent) : 0;

    const distribution = [
      {
        key: "inbound",
        labelTh: "รับเข้าคลัง (Inbound)",
        labelEn: "Inbound Total",
        totalKg: totalInboundKg,
        totalCoils: totalInboundCoils,
        dayKg: inboundDayKg,
        dayCoils: inboundDayCoils,
        nightKg: inboundNightKg,
        nightCoils: inboundNightCoils,
        percentage: inboundPercent,
        color: "#0284c7",
      },
      {
        key: "outbound",
        labelTh: "จ่ายออกหน้าเครื่อง (Outbound)",
        labelEn: "Outbound Total",
        totalKg: totalOutboundKg,
        totalCoils: totalOutboundCoils,
        dayKg: outboundDayKg,
        dayCoils: outboundDayCoils,
        nightKg: outboundNightKg,
        nightCoils: outboundNightCoils,
        percentage: outboundPercent,
        color: "#f59e0b",
      },
    ];

    return {
      inOutDistribution: distribution,
      bothShiftsSummary: {
        totalInboundKg,
        totalInboundCoils,
        inboundDayKg,
        inboundDayCoils,
        inboundNightKg,
        inboundNightCoils,
        totalOutboundKg,
        totalOutboundCoils,
        outboundDayKg,
        outboundDayCoils,
        outboundNightKg,
        outboundNightCoils,
        grandTotalKg,
        grandTotalCoils,
        inboundPercent,
        outboundPercent,
      },
    };
  }, [inboundList, outboundList, movementHistoryList, pickLists, sapMasterMap, batchWeightLookupMap, selectedDate]);

  // Hourly timeline activity for Chart 4
  const hourlyActivityData = useMemo(() => {
    const hours = selectedShift === "day"
      ? [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]
      : [20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7];

    const hourlyMap: Record<number, { inbound: number; inboundCoils: number; dispensed: number; dispensedCoils: number }> = {};
    hours.forEach((h) => {
      hourlyMap[h] = { inbound: 0, inboundCoils: 0, dispensed: 0, dispensedCoils: 0 };
    });

    smInboundRecords.forEach((r) => {
      const dt = parseTimestampDate(r.scanTimestamp);
      if (dt) {
        const h = dt.getHours();
        if (hourlyMap[h]) {
          hourlyMap[h].inbound += r.weightKg || 0;
          hourlyMap[h].inboundCoils += 1;
        }
      }
    });

    machineDispensingRecords.forEach((r) => {
      const dt = parseTimestampDate(r.rawTimestamp || r.time, r.fallbackDateStr || selectedDate);
      if (dt) {
        const h = dt.getHours();
        if (hourlyMap[h]) {
          hourlyMap[h].dispensed += r.weightKg || 0;
          hourlyMap[h].dispensedCoils += 1;
        }
      }
    });

    return hours.map((h) => ({
      hourLabel: `${String(h).padStart(2, "0")}:00`,
      inbound: hourlyMap[h]?.inbound || 0,
      inboundCoils: hourlyMap[h]?.inboundCoils || 0,
      dispensed: hourlyMap[h]?.dispensed || 0,
      dispensedCoils: hourlyMap[h]?.dispensedCoils || 0,
    }));
  }, [smInboundRecords, machineDispensingRecords, selectedDate, selectedShift]);

  const maxHourlyKg = useMemo(() => {
    let max = 500;
    hourlyActivityData.forEach((d) => {
      if (d.inbound > max) max = d.inbound;
      if (d.dispensed > max) max = d.dispensed;
    });
    return max * 1.2;
  }, [hourlyActivityData]);

  const maxHourlyCoils = useMemo(() => {
    let max = 5;
    hourlyActivityData.forEach((d) => {
      if (d.inboundCoils > max) max = d.inboundCoils;
      if (d.dispensedCoils > max) max = d.dispensedCoils;
    });
    return max * 1.2;
  }, [hourlyActivityData]);

  // Export Report to Excel Workbook
  const exportToExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: SM Inbound
    const smData = smInboundRecords.map((r, idx) => ({
      "No.": idx + 1,
      "เวลา (Time)": formatTimeDisplay(r.scanTimestamp),
      "Batch Barcode": r.batch,
      "เครื่องจักร (Machine)": r.machine || "-",
      "เกรด (Grade)": r.grade || "-",
      "ความหนา (mm)": formatDimension2Decimals(r.certThickness, "-"),
      "ความกว้าง (mm)": formatDimension2Decimals(r.width, "-"),
      "น้ำหนัก (kg)": r.weightKg || 0,
      "ผู้บันทึก (Operator)": r.conditionText || "-",
    }));

    const ws1 = XLSX.utils.json_to_sheet(smData);
    XLSX.utils.book_append_sheet(wb, ws1, "SM01-SM04 Inbound");

    // Sheet 2: Machine Dispensing
    const dispData = machineDispensingRecords.map((r, idx) => ({
      "No.": idx + 1,
      "เวลา (Time)": r.time,
      "เลขที่ใบสั่งเบิก (Order No.)": r.orderNo,
      "Batch Barcode": r.batch,
      "ออกจากอาคาร (Source Building)": r.sourceBuildingLabel,
      "ตำแหน่งเดิม (Source Location)": r.sourceLocation || "-",
      "เครื่องจักรปลายทาง (Destination)": r.destinationMachine,
      "น้ำหนักที่เบิก (kg)": r.weightKg,
      "สถานะการเบิก (Status)": r.status,
    }));

    const ws2 = XLSX.utils.json_to_sheet(dispData);
    XLSX.utils.book_append_sheet(wb, ws2, "Machine Dispensing");

    // Sheet 3: Outbound Summary by Building
    const bldgData = dispensingByBuildingSummary.map((b) => ({
      "อาคารต้นทาง (Building)": b.label,
      "จำนวนแถบที่จ่ายออก (Coils)": b.coils,
      "น้ำหนักที่จ่ายออก (kg)": b.weightKg,
      "น้ำหนักที่จ่ายออก (TON)": Number(b.tons.toFixed(3)),
      "สัดส่วน (%)": `${b.percentage}%`,
      "เครื่องจักรปลายทาง (Machines)": b.machines.join(", ") || "-",
    }));
    const ws3 = XLSX.utils.json_to_sheet(bldgData);
    XLSX.utils.book_append_sheet(wb, ws3, "Outbound By Building");

    XLSX.writeFile(wb, `WMS_Daily_Report_${selectedDate}_Shift_${selectedShift}.xlsx`);
  };

  // =========================================================================
  // MONTHLY REPORT AGGREGATION ENGINE (Cumulative Daily & Machine Analytics)
  // =========================================================================
  const monthlyAnalytics = useMemo(() => {
    const targetMonth = selectedMonth || operationalTodayStr.slice(0, 7);
    const [yearStr, monthStr] = targetMonth.split("-");
    const yearNum = parseInt(yearStr, 10) || new Date().getFullYear();
    const monthNum = parseInt(monthStr, 10) || new Date().getMonth() + 1;
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

    // 1. Collect Monthly Inbound Records (SM Machines + External Inbound)
    const monthlyInboundMap = new Map<
      string,
      {
        batch: string;
        opDateStr: string;
        shift: "day" | "night";
        machine: string;
        weightKg: number;
        grade: string;
      }
    >();

    inboundList.forEach((item) => {
      if (!item.batch || item.mode === "outbound") return;
      const bKey = item.batch.trim().toUpperCase();
      if (monthlyInboundMap.has(bKey)) return;

      const opInfo = getOperationalDateAndShift(item.scanTimestamp);
      if (!opInfo) return;
      const { opDateStr, shift } = opInfo;
      if (!opDateStr.startsWith(targetMonth)) return;
      if (monthlyShiftFilter !== "all" && shift !== monthlyShiftFilter) return;

      const sapMatch = sapMasterMap.get(bKey);
      monthlyInboundMap.set(bKey, {
        batch: item.batch,
        opDateStr,
        shift,
        machine: resolveInboundMachine(item),
        weightKg: resolveRecordWeightKg(
          item.weightKg,
          item.unrestricted,
          sapMatch?.weightKg,
          batchWeightLookupMap.get(bKey)
        ),
        grade: item.grade || sapMatch?.grade || "-",
      });
    });

    movementHistoryList.forEach((item) => {
      if (!item.batch) return;
      const bKey = item.batch.trim().toUpperCase();
      if (monthlyInboundMap.has(bKey)) return;
      const loc = (item.location || item.storageLocation || "").trim();
      if (item.mode === "outbound" || loc.startsWith("เบิก") || loc.includes("เบิก")) return;
      const isExternal =
        item.inboundType === "external" ||
        (item.machine || "").trim().toUpperCase() === "EXTERNAL" ||
        Boolean(item.conditionText && item.conditionText.includes("ภายนอก"));
      const rawMachine = (item.machine || "").trim().toUpperCase();
      const isSmOrInbound = isExternal || rawMachine.startsWith("SM") || item.mode === "inbound";
      if (!isSmOrInbound) return;

      const opInfo = getOperationalDateAndShift(item.scanTimestamp);
      if (!opInfo) return;
      const { opDateStr, shift } = opInfo;
      if (!opDateStr.startsWith(targetMonth)) return;
      if (monthlyShiftFilter !== "all" && shift !== monthlyShiftFilter) return;

      const sapMatch = sapMasterMap.get(bKey);
      monthlyInboundMap.set(bKey, {
        batch: item.batch,
        opDateStr,
        shift,
        machine: resolveInboundMachine(item),
        weightKg: resolveRecordWeightKg(
          item.weightKg,
          item.unrestricted,
          sapMatch?.weightKg,
          batchWeightLookupMap.get(bKey)
        ),
        grade: item.grade || sapMatch?.grade || "-",
      });
    });

    // 2. Collect Monthly Outbound / Dispensing Records
    const monthlyOutboundMap = new Map<
      string,
      {
        batch: string;
        orderNo: string;
        opDateStr: string;
        shift: "day" | "night";
        destinationMachine: string;
        weightKg: number;
        status: string;
      }
    >();

    outboundList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (monthlyOutboundMap.has(bKey)) return;
      const opInfo = getOperationalDateAndShift(r.scanTimestamp);
      if (!opInfo) return;
      const { opDateStr, shift } = opInfo;
      if (!opDateStr.startsWith(targetMonth)) return;
      if (monthlyShiftFilter !== "all" && shift !== monthlyShiftFilter) return;

      const sapMatch = sapMasterMap.get(bKey);
      monthlyOutboundMap.set(bKey, {
        batch: r.batch,
        orderNo: r.orderNo && r.orderNo !== "-" ? r.orderNo : "-",
        opDateStr,
        shift,
        destinationMachine: (
          r.machine ||
          r.location?.replace(/^เบิก\s*/, "").replace(/^หน้าเครื่อง\s*/, "") ||
          "TM01"
        )
          .trim()
          .toUpperCase(),
        weightKg: resolveRecordWeightKg(
          r.weightKg,
          r.unrestricted,
          sapMatch?.weightKg,
          batchWeightLookupMap.get(bKey)
        ),
        status: isThai ? "เบิกจ่ายสำเร็จ" : "Dispatched",
      });
    });

    pickLists.forEach((pl) => {
      (pl.items || []).forEach((item) => {
        if (!item.batch) return;
        const bKey = item.batch.trim().toUpperCase();
        if (monthlyOutboundMap.has(bKey)) return;
        if (item.status === "verified" || item.machineIssued) {
          const { rawTs, fallbackDateStr } = resolvePickListItemTimestamp(item, pl);
          const opInfo = getOperationalDateAndShift(rawTs, fallbackDateStr);
          if (!opInfo) return;
          const { opDateStr, shift } = opInfo;
          if (!opDateStr.startsWith(targetMonth)) return;
          if (monthlyShiftFilter !== "all" && shift !== monthlyShiftFilter) return;

          const sapMatch = sapMasterMap.get(bKey);
          monthlyOutboundMap.set(bKey, {
            batch: item.batch,
            orderNo: pl.orderNo || "-",
            opDateStr,
            shift,
            destinationMachine: (pl.machineId || "TM01").trim().toUpperCase(),
            weightKg: resolveRecordWeightKg(
              item.reqQty,
              undefined,
              sapMatch?.weightKg,
              batchWeightLookupMap.get(bKey)
            ),
            status: item.machineIssued
              ? isThai
                ? "จ่ายเข้าเครื่องแล้ว"
                : "Issued at Machine"
              : isThai
              ? "เตรียมแล้ว"
              : "Prepared",
          });
        }
      });
    });

    movementHistoryList.forEach((r) => {
      if (!r.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      if (monthlyOutboundMap.has(bKey)) return;
      const loc = (r.location || "").trim();
      if (
        r.mode === "outbound" ||
        loc.startsWith("เบิก") ||
        loc.includes("เบิก") ||
        loc.includes("หน้าเครื่อง") ||
        ["CF", "ML", "ZF"].includes(loc.toUpperCase())
      ) {
        const opInfo = getOperationalDateAndShift(r.scanTimestamp);
        if (!opInfo) return;
        const { opDateStr, shift } = opInfo;
        if (!opDateStr.startsWith(targetMonth)) return;
        if (monthlyShiftFilter !== "all" && shift !== monthlyShiftFilter) return;

        const sapMatch = sapMasterMap.get(bKey);
        monthlyOutboundMap.set(bKey, {
          batch: r.batch,
          orderNo: r.orderNo && r.orderNo !== "-" ? r.orderNo : "-",
          opDateStr,
          shift,
          destinationMachine: (
            r.machine ||
            loc.replace(/^เบิก\s*/, "").replace(/^หน้าเครื่อง\s*/, "") ||
            "TM01"
          )
            .trim()
            .toUpperCase(),
          weightKg: resolveRecordWeightKg(
            r.weightKg,
            r.unrestricted,
            sapMatch?.weightKg,
            batchWeightLookupMap.get(bKey)
          ),
          status: isThai ? "เบิกจ่ายสำเร็จ" : "Dispatched",
        });
      }
    });

    // 3. Build Daily Series (Days 1 .. daysInMonth) + Running Cumulative (MTD)
    const dailyMap = new Map<
      string,
      {
        dayNumber: number;
        dateStr: string;
        inboundDayKg: number;
        inboundDayCoils: number;
        inboundNightKg: number;
        inboundNightCoils: number;
        outboundDayKg: number;
        outboundDayCoils: number;
        outboundNightKg: number;
        outboundNightCoils: number;
      }
    >();

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${targetMonth}-${String(d).padStart(2, "0")}`;
      dailyMap.set(dateStr, {
        dayNumber: d,
        dateStr,
        inboundDayKg: 0,
        inboundDayCoils: 0,
        inboundNightKg: 0,
        inboundNightCoils: 0,
        outboundDayKg: 0,
        outboundDayCoils: 0,
        outboundNightKg: 0,
        outboundNightCoils: 0,
      });
    }

    const smMachineMap: Record<
      string,
      { totalKg: number; coils: number; dayKg: number; nightKg: number }
    > = {
      SM01: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
      SM02: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
      SM03: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
      SM04: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
      EXTERNAL: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
    };

    const dispensingMachineMap: Record<
      string,
      { totalKg: number; coils: number; dayKg: number; nightKg: number }
    > = {
      TM01: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
      ML01: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
      ZF01: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
      CF01: { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 },
    };

    monthlyInboundMap.forEach((rec) => {
      const dayEntry = dailyMap.get(rec.opDateStr);
      if (dayEntry) {
        if (rec.shift === "day") {
          dayEntry.inboundDayKg += rec.weightKg;
          dayEntry.inboundDayCoils += 1;
        } else {
          dayEntry.inboundNightKg += rec.weightKg;
          dayEntry.inboundNightCoils += 1;
        }
      }

      const mKey = rec.machine || "SM01";
      if (!smMachineMap[mKey]) {
        smMachineMap[mKey] = { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 };
      }
      smMachineMap[mKey].totalKg += rec.weightKg;
      smMachineMap[mKey].coils += 1;
      if (rec.shift === "day") {
        smMachineMap[mKey].dayKg += rec.weightKg;
      } else {
        smMachineMap[mKey].nightKg += rec.weightKg;
      }
    });

    monthlyOutboundMap.forEach((rec) => {
      const dayEntry = dailyMap.get(rec.opDateStr);
      if (dayEntry) {
        if (rec.shift === "day") {
          dayEntry.outboundDayKg += rec.weightKg;
          dayEntry.outboundDayCoils += 1;
        } else {
          dayEntry.outboundNightKg += rec.weightKg;
          dayEntry.outboundNightCoils += 1;
        }
      }

      const mKey = rec.destinationMachine || "TM01";
      if (!dispensingMachineMap[mKey]) {
        dispensingMachineMap[mKey] = { totalKg: 0, coils: 0, dayKg: 0, nightKg: 0 };
      }
      dispensingMachineMap[mKey].totalKg += rec.weightKg;
      dispensingMachineMap[mKey].coils += 1;
      if (rec.shift === "day") {
        dispensingMachineMap[mKey].dayKg += rec.weightKg;
      } else {
        dispensingMachineMap[mKey].nightKg += rec.weightKg;
      }
    });

    let runningInboundKg = 0;
    let runningOutboundKg = 0;
    let inboundDayKgTotal = 0;
    let inboundDayCoilsTotal = 0;
    let inboundNightKgTotal = 0;
    let inboundNightCoilsTotal = 0;
    let outboundDayKgTotal = 0;
    let outboundDayCoilsTotal = 0;
    let outboundNightKgTotal = 0;
    let outboundNightCoilsTotal = 0;

    const dailySeries = Array.from(dailyMap.values()).map((d) => {
      const inboundTotalKg = d.inboundDayKg + d.inboundNightKg;
      const inboundCoils = d.inboundDayCoils + d.inboundNightCoils;
      const outboundTotalKg = d.outboundDayKg + d.outboundNightKg;
      const outboundCoils = d.outboundDayCoils + d.outboundNightCoils;

      runningInboundKg += inboundTotalKg;
      runningOutboundKg += outboundTotalKg;

      inboundDayKgTotal += d.inboundDayKg;
      inboundDayCoilsTotal += d.inboundDayCoils;
      inboundNightKgTotal += d.inboundNightKg;
      inboundNightCoilsTotal += d.inboundNightCoils;

      outboundDayKgTotal += d.outboundDayKg;
      outboundDayCoilsTotal += d.outboundDayCoils;
      outboundNightKgTotal += d.outboundNightKg;
      outboundNightCoilsTotal += d.outboundNightCoils;

      return {
        ...d,
        inboundTotalKg,
        inboundCoils,
        outboundTotalKg,
        outboundCoils,
        netDeltaKg: inboundTotalKg - outboundTotalKg,
        cumulativeInboundKg: runningInboundKg,
        cumulativeOutboundKg: runningOutboundKg,
        cumulativeNetKg: runningInboundKg - runningOutboundKg,
        hasActivity: inboundTotalKg > 0 || outboundTotalKg > 0 || inboundCoils > 0 || outboundCoils > 0,
      };
    });

    const maxDailyBarKg =
      Math.max(
        1000,
        ...dailySeries.map((d) => Math.max(d.inboundTotalKg, d.outboundTotalKg))
      ) * 1.15;

    const smMachineList = Object.entries(smMachineMap).map(([machine, stats]) => ({
      machine: machine === "EXTERNAL" ? (isThai ? "รับเข้าภายนอก" : "EXTERNAL") : machine,
      machineKey: machine,
      ...stats,
    }));
    const maxSmMonthlyKg =
      Math.max(1000, ...smMachineList.map((m) => m.totalKg)) * 1.15;

    const dispensingMachineList = Object.entries(dispensingMachineMap).map(
      ([machine, stats]) => ({
        machine,
        ...stats,
      })
    );
    const maxDispensingMonthlyKg =
      Math.max(1000, ...dispensingMachineList.map((m) => m.totalKg)) * 1.15;

    const totalInboundKg = inboundDayKgTotal + inboundNightKgTotal;
    const totalInboundCoils = inboundDayCoilsTotal + inboundNightCoilsTotal;
    const totalOutboundKg = outboundDayKgTotal + outboundNightKgTotal;
    const totalOutboundCoils = outboundDayCoilsTotal + outboundNightCoilsTotal;
    const grandTotalKg = totalInboundKg + totalOutboundKg;
    const grandTotalCoils = totalInboundCoils + totalOutboundCoils;

    const inboundPercent =
      grandTotalKg > 0
        ? Math.round((totalInboundKg / grandTotalKg) * 100)
        : grandTotalCoils > 0
        ? Math.round((totalInboundCoils / grandTotalCoils) * 100)
        : 0;
    const outboundPercent =
      grandTotalKg > 0 || grandTotalCoils > 0 ? Math.max(0, 100 - inboundPercent) : 0;

    const activeDaysCount = dailySeries.filter((d) => d.hasActivity).length;
    const activeMachinesCount =
      smMachineList.filter((m) => m.coils > 0 || m.totalKg > 0).length +
      dispensingMachineList.filter((m) => m.coils > 0 || m.totalKg > 0).length;

    const monthlyDistribution = [
      {
        key: "inbound",
        labelTh: "รับเข้าคลังสะสม (Monthly Inbound)",
        labelEn: "Monthly Inbound Total",
        totalKg: totalInboundKg,
        totalCoils: totalInboundCoils,
        dayKg: inboundDayKgTotal,
        dayCoils: inboundDayCoilsTotal,
        nightKg: inboundNightKgTotal,
        nightCoils: inboundNightCoilsTotal,
        percentage: inboundPercent,
        color: "#0284c7",
      },
      {
        key: "outbound",
        labelTh: "จ่ายออกสะสม (Monthly Outbound)",
        labelEn: "Monthly Outbound Total",
        totalKg: totalOutboundKg,
        totalCoils: totalOutboundCoils,
        dayKg: outboundDayKgTotal,
        dayCoils: outboundDayCoilsTotal,
        nightKg: outboundNightKgTotal,
        nightCoils: outboundNightCoilsTotal,
        percentage: outboundPercent,
        color: "#f59e0b",
      },
    ];

    return {
      daysInMonth,
      dailySeries,
      maxDailyBarKg,
      smMachineList,
      maxSmMonthlyKg,
      dispensingMachineList,
      maxDispensingMonthlyKg,
      totalInboundKg,
      totalInboundCoils,
      inboundDayKgTotal,
      inboundDayCoilsTotal,
      inboundNightKgTotal,
      inboundNightCoilsTotal,
      totalOutboundKg,
      totalOutboundCoils,
      outboundDayKgTotal,
      outboundDayCoilsTotal,
      outboundNightKgTotal,
      outboundNightCoilsTotal,
      grandTotalKg,
      grandTotalCoils,
      inboundPercent,
      outboundPercent,
      activeDaysCount,
      activeMachinesCount,
      monthlyDistribution,
      inboundRecordsList: Array.from(monthlyInboundMap.values()),
      outboundRecordsList: Array.from(monthlyOutboundMap.values()),
    };
  }, [
    inboundList,
    outboundList,
    movementHistoryList,
    pickLists,
    sapMasterMap,
    batchWeightLookupMap,
    selectedMonth,
    monthlyShiftFilter,
    operationalTodayStr,
    isThai,
  ]);

  // Export Monthly Report to Excel Workbook
  const exportMonthlyToExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Daily Cumulative Summary (MTD)
    const dailySheetData = monthlyAnalytics.dailySeries.map((d) => ({
      "วันที่ (Date)": d.dateStr,
      "รับเข้า กะเช้า (kg)": d.inboundDayKg,
      "รับเข้า กะดึก (kg)": d.inboundNightKg,
      "รวมรับเข้ารายวัน (kg)": d.inboundTotalKg,
      "จำนวนแถบรับเข้า (Coils)": d.inboundCoils,
      "เบิกจ่าย กะเช้า (kg)": d.outboundDayKg,
      "เบิกจ่าย กะดึก (kg)": d.outboundNightKg,
      "รวมเบิกจ่ายรายวัน (kg)": d.outboundTotalKg,
      "จำนวนแถบเบิกจ่าย (Coils)": d.outboundCoils,
      "ยอดสะสมรับเข้า MTD (kg)": d.cumulativeInboundKg,
      "ยอดสะสมเบิกจ่าย MTD (kg)": d.cumulativeOutboundKg,
      "ดุลสะสมสุทธิ MTD (kg)": d.cumulativeNetKg,
    }));
    const wsDaily = XLSX.utils.json_to_sheet(dailySheetData);
    XLSX.utils.book_append_sheet(wb, wsDaily, "Daily Cumulative (MTD)");

    // Sheet 2: Machine Cumulative Summary
    const machineSheetData = [
      ...monthlyAnalytics.smMachineList.map((m) => ({
        "ประเภท (Type)": "รับเข้าคลัง (SM Inbound)",
        "เครื่องจักร (Machine)": m.machine,
        "กะเช้า (kg)": m.dayKg,
        "กะดึก (kg)": m.nightKg,
        "น้ำหนักสะสมรวม (kg)": m.totalKg,
        "น้ำหนักสะสมรวม (TON)": Number((m.totalKg / 1000).toFixed(3)),
        "จำนวนแถบสะสม (Coils)": m.coils,
      })),
      ...monthlyAnalytics.dispensingMachineList.map((m) => ({
        "ประเภท (Type)": "เบิกจ่ายหน้าเครื่อง (Dispensing)",
        "เครื่องจักร (Machine)": m.machine,
        "กะเช้า (kg)": m.dayKg,
        "กะดึก (kg)": m.nightKg,
        "น้ำหนักสะสมรวม (kg)": m.totalKg,
        "น้ำหนักสะสมรวม (TON)": Number((m.totalKg / 1000).toFixed(3)),
        "จำนวนแถบสะสม (Coils)": m.coils,
      })),
    ];
    const wsMachines = XLSX.utils.json_to_sheet(machineSheetData);
    XLSX.utils.book_append_sheet(wb, wsMachines, "Machine Summary");

    // Sheet 3: Monthly Transactions
    const txSheetData = [
      ...monthlyAnalytics.inboundRecordsList.map((r, idx) => ({
        "No.": idx + 1,
        "วันที่ปฏิบัติงาน (Date)": r.opDateStr,
        "กะ (Shift)": r.shift === "day" ? "กะเช้า (Day)" : "กะดึก (Night)",
        "ประเภทรายการ (Type)": "รับเข้าคลัง (Inbound)",
        "Batch Barcode": r.batch,
        "เครื่องจักร (Machine)": r.machine,
        "น้ำหนัก (kg)": r.weightKg,
        "เลขที่ใบสั่งเบิก (Order No.)": "-",
      })),
      ...monthlyAnalytics.outboundRecordsList.map((r, idx) => ({
        "No.": monthlyAnalytics.inboundRecordsList.length + idx + 1,
        "วันที่ปฏิบัติงาน (Date)": r.opDateStr,
        "กะ (Shift)": r.shift === "day" ? "กะเช้า (Day)" : "กะดึก (Night)",
        "ประเภทรายการ (Type)": "เบิกจ่ายหน้าเครื่อง (Outbound)",
        "Batch Barcode": r.batch,
        "เครื่องจักร (Machine)": r.destinationMachine,
        "น้ำหนัก (kg)": r.weightKg,
        "เลขที่ใบสั่งเบิก (Order No.)": r.orderNo,
      })),
    ];
    const wsTx = XLSX.utils.json_to_sheet(txSheetData);
    XLSX.utils.book_append_sheet(wb, wsTx, "Monthly Transactions");

    XLSX.writeFile(
      wb,
      `WMS_Monthly_Report_${selectedMonth}_Shift_${monthlyShiftFilter}.xlsx`
    );
  };

  // =========================================================================
  // STORAGE SPACE REPORT AGGREGATION ENGINE (Warehouse Baskets + Machine Staging)
  // =========================================================================
  const storageSpaceAnalytics = useMemo(() => {
    const parseCoilWidthMm = (specStr: string): number => {
      if (!specStr) return 0;
      const parts = specStr.split("x");
      const widthPart = parts[1] || parts[0] || "";
      const numMatch = widthPart.match(/[\d.]+/);
      if (!numMatch) return 150;
      const val = parseFloat(numMatch[0]);
      if (isNaN(val)) return 150;
      return val < 10 ? val * 1000 : val;
    };

    const existingStatusMap: Record<
      string,
      { status: "available" | "occupied" | "full" | "maintenance"; notes?: string; maxCapacityKg?: number }
    > = {};

    // Group active inbound records by Building -> Row -> Basket
    const buildingGroupMap: Record<
      string,
      Record<
        string,
        Record<
          string,
          Array<{
            batch: string;
            spec: string;
            grade: string;
            weightKg: number;
            widthMm: number;
            inboundDate: string;
            machine: string;
          }>
        >
      >
    > = {
      H: {},
      F: {},
      E9: {},
      E10: {},
      I: {},
    };

    let resolvedSapMasterMap: Map<string, any> = sapMasterMap;
    if (!resolvedSapMasterMap || resolvedSapMasterMap.size === 0) {
      const fallbackMap = new Map<string, any>();
      try {
        const sapStr = localStorage.getItem("tmt_wms_slit_sap_master_records");
        if (sapStr) {
          const sapArr = JSON.parse(sapStr);
          if (Array.isArray(sapArr)) {
            sapArr.forEach((item: any) => {
              if (item?.batch) {
                fallbackMap.set(String(item.batch).trim().toUpperCase(), item);
              }
            });
          }
        }
      } catch {}
      resolvedSapMasterMap = fallbackMap;
    }

    const issuedAtMachineMap = new Map<string, string>();
    pickLists.forEach((pl) => {
      (pl.items || []).forEach((item: any) => {
        if (item.batch && item.machineIssued === true) {
          const bKey = item.batch.trim().toUpperCase();
          const ts = String(item.machineIssuedAt || pl.createdAt || "");
          const prevTs = issuedAtMachineMap.get(bKey) || "";
          if (ts >= prevTs) {
            issuedAtMachineMap.set(bKey, ts);
          }
        }
      });
    });
    outboundList.forEach((ob) => {
      if (!ob.batch) return;
      const loc = (ob.location || ob.storageLocation || "").trim().toUpperCase();
      if (
        loc.startsWith("เบิก") ||
        loc.includes("เบิก") ||
        (ob.conditionText && ob.conditionText.includes("รับงานหน้าเครื่อง"))
      ) {
        const bKey = ob.batch.trim().toUpperCase();
        const ts = String(ob.scanTimestamp || "");
        const prevTs = issuedAtMachineMap.get(bKey) || "";
        if (ts >= prevTs) {
          issuedAtMachineMap.set(bKey, ts);
        }
      }
    });

    const seenBatches = new Set<string>();
    const activeInboundBuildingByBatch = new Map<string, "H" | "F" | "E9" | "E10" | "I">();

    inboundList.forEach((rec) => {
      if (!rec.batch) return;
      const bKey = rec.batch.trim().toUpperCase();
      if (!bKey || seenBatches.has(bKey)) return;
      seenBatches.add(bKey);

      const sapMatch = resolvedSapMasterMap.get(bKey);

      const isReturnedToWarehouse = Boolean(
        rec.conditionText && rec.conditionText.includes("คืนคลัง")
      );

      let rawLoc = (rec.location || rec.storageLocation || "").trim();
      if (
        (!rawLoc ||
          rawLoc === "-" ||
          rawLoc.toUpperCase() === "PENDING" ||
          rawLoc === "รอระบุ" ||
          rawLoc.includes("รอสแกน")) &&
        sapMatch?.storageLocation
      ) {
        rawLoc = String(sapMatch.storageLocation).trim();
      }

      const loc = rawLoc.toUpperCase().replace(/^อาคาร\s*/i, "").trim();

      const issuedTs = issuedAtMachineMap.get(bKey);
      const isIssuedAfterInbound =
        issuedTs !== undefined && !isReturnedToWarehouse;

      if (
        !loc ||
        loc === "-" ||
        loc === "PENDING" ||
        loc === "รอระบุ" ||
        loc.includes("รอสแกน") ||
        loc === "เตรียมออก" ||
        loc.startsWith("เบิก") ||
        loc.includes("เบิก") ||
        ["CF", "ML", "ZF"].includes(loc) ||
        /^(?:เบิก)?\s*(?:TM|CF|ML|ZF)\s*\d+/i.test(loc) ||
        rec.mode === "outbound" ||
        (rec.conditionText && rec.conditionText.includes("รับงานหน้าเครื่อง")) ||
        isIssuedAfterInbound
      ) {
        return;
      }

      let bId: "H" | "F" | "E9" | "E10" | "I" = "H";
      let rest = loc;

      if (/^E-?10(?![0-9])/i.test(loc) && (loc.length <= 4 || /^E-?10[-/_ A-Z]/i.test(loc))) {
        bId = "E10";
        rest = loc.replace(/^E-?10\s*[-/_]?\s*/i, "");
      } else if (/^E-?9(?![0-9])/i.test(loc) && (loc.length <= 3 || /^E-?9[-/_ A-Z]/i.test(loc))) {
        bId = "E9";
        rest = loc.replace(/^E-?9\s*[-/_]?\s*/i, "");
      } else if (loc.startsWith("F")) {
        bId = "F";
        rest = /^F\d+\s*[-/_]\s*[A-Z]/i.test(loc)
          ? loc.replace(/^F\d+\s*[-/_]\s*/i, "")
          : loc.replace(/^F\s*[-/_]?\s*/i, "");
      } else if (loc.startsWith("I")) {
        bId = "I";
        rest = /^I\d+\s*[-/_]\s*[A-Z]/i.test(loc)
          ? loc.replace(/^I\d+\s*[-/_]\s*/i, "")
          : loc.replace(/^I\s*[-/_]?\s*/i, "");
      } else if (loc.startsWith("H")) {
        bId = "H";
        rest = /^H\d+\s*[-/_]\s*[A-Z]/i.test(loc)
          ? loc.replace(/^H\d+\s*[-/_]\s*/i, "")
          : loc.replace(/^H\s*[-/_]?\s*/i, "");
      }

      activeInboundBuildingByBatch.set(bKey, bId);

      rest = rest.replace(/^O(?=[A-Z]\d)/i, "").trim();
      const rowMatch = rest.match(/[A-Z]/);
      const rId = rowMatch ? rowMatch[0] : "A";
      const numMatch = rest.match(/\d+/);
      const bNo = numMatch ? numMatch[0].padStart(2, "0") : "01";
      const basketId = `${bId}-${rId}${bNo}`;

      if (!buildingGroupMap[bId]) buildingGroupMap[bId] = {};
      if (!buildingGroupMap[bId][rId]) buildingGroupMap[bId][rId] = {};
      if (!buildingGroupMap[bId][rId][basketId]) buildingGroupMap[bId][rId][basketId] = [];

      const certThickness = rec.certThickness || sapMatch?.certThickness;
      const width = rec.width || sapMatch?.width;
      const grade = rec.grade || sapMatch?.grade || "-";
      const weightKg = rec.weightKg || sapMatch?.weightKg || 0;
      const specStr = certThickness || width
        ? `${formatDimension2Decimals(certThickness, "-")} x ${formatDimension2Decimals(width, "-")}`
        : "-";

      buildingGroupMap[bId][rId][basketId].push({
        batch: rec.batch,
        spec: specStr,
        grade,
        weightKg,
        widthMm: parseCoilWidthMm(specStr),
        inboundDate: rec.scanTimestamp || "-",
        machine: rec.machine || "-",
      });
    });

    // Also include any maintenance baskets from existingStatusMap
    Object.entries(existingStatusMap).forEach(([bkId, info]) => {
      if (info.status === "maintenance") {
        let bId: "H" | "F" | "E9" | "E10" | "I" = "H";
        if (bkId.startsWith("F")) bId = "F";
        else if (bkId.startsWith("E9")) bId = "E9";
        else if (bkId.startsWith("E10")) bId = "E10";
        else if (bkId.startsWith("I")) bId = "I";
        const rowMatch = bkId.split("-")[1]?.match(/[A-Z]/);
        const rId = rowMatch ? rowMatch[0] : "A";
        if (!buildingGroupMap[bId][rId]) buildingGroupMap[bId][rId] = {};
        if (!buildingGroupMap[bId][rId][bkId]) buildingGroupMap[bId][rId][bkId] = [];
      }
    });

    const allBasketRows: Array<{
      buildingId: "H" | "F" | "E9" | "E10" | "I";
      buildingNameTh: string;
      rowId: string;
      basketId: string;
      basketNo: string;
      status: "available" | "occupied" | "full" | "maintenance";
      coilCount: number;
      totalWidthMm: number;
      totalWidthMeters: number;
      totalWeightKg: number;
      maxCapacityKg: number;
      coils: Array<{
        batch: string;
        spec: string;
        grade: string;
        weightKg: number;
        widthMm: number;
        inboundDate: string;
        machine: string;
      }>;
    }> = [];

    const masterLayout = getStoredMasterBasketLayout();
    const buildingMaxCapMap = getStoredBuildingMaxCapacityTons();

    const buildingSummaries = REPORT_BUILDING_META.map((meta) => {
      const masterB = masterLayout.find((m) => m.buildingId === meta.buildingId);
      const rowsObj = buildingGroupMap[meta.buildingId] || {};

      const masterRowKeys = masterB ? masterB.rows.map((r) => r.rowId) : [];
      const inboundRowKeys = Object.keys(rowsObj);
      const allRowKeys = Array.from(new Set([...masterRowKeys, ...inboundRowKeys])).sort();

      let totalBaskets = 0;
      let availableBaskets = 0;
      let occupiedBaskets = 0;
      let fullBaskets = 0;
      let maintenanceBaskets = 0;
      let totalCoils = 0;
      let totalWeightKg = 0;
      let maxCapacityKg = 0;
      let totalBasketCapacityMm = 0;

      allRowKeys.forEach((rId) => {
        const masterRow = masterB?.rows.find((r) => r.rowId === rId);
        const masterBasketKeys = masterRow ? masterRow.baskets.map((b) => b.id) : [];
        const inboundBasketsObj = rowsObj[rId] || {};
        const inboundBasketKeys = Object.keys(inboundBasketsObj);
        const allBasketKeys = Array.from(new Set([...masterBasketKeys, ...inboundBasketKeys])).sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true })
        );

        allBasketKeys.forEach((bKey, idx) => {
          const coils = inboundBasketsObj[bKey] || [];
          const basketTotalWidthMm = coils.reduce((s, c) => s + c.widthMm, 0);
          const basketWeightKg = coils.reduce((s, c) => s + c.weightKg, 0);
          const existingInfo = existingStatusMap[bKey];
          const basketMaxCapKg = existingInfo?.maxCapacityKg || 2500;
          const basketMaxCapMm = 2000;

          let status: "available" | "occupied" | "full" | "maintenance" = "available";
          if (existingInfo?.status === "maintenance") {
            status = "maintenance";
          } else if (coils.length === 0) {
            status = "available";
          } else if (basketTotalWidthMm >= 2000) {
            status = "full";
          } else {
            status = "occupied";
          }

          totalBaskets += 1;
          maxCapacityKg += basketMaxCapKg;
          totalCoils += coils.length;
          totalWeightKg += basketWeightKg;
          totalBasketCapacityMm += basketMaxCapMm;

          if (status === "available") availableBaskets += 1;
          else if (status === "occupied") occupiedBaskets += 1;
          else if (status === "full") fullBaskets += 1;
          else if (status === "maintenance") maintenanceBaskets += 1;

          allBasketRows.push({
            buildingId: meta.buildingId,
            buildingNameTh: meta.buildingNameTh,
            rowId: rId,
            basketId: bKey,
            basketNo: String(idx + 1).padStart(2, "0"),
            status,
            coilCount: coils.length,
            totalWidthMm: basketTotalWidthMm,
            totalWidthMeters: Number((basketTotalWidthMm / 1000).toFixed(2)),
            totalWeightKg: basketWeightKg,
            maxCapacityKg: basketMaxCapKg,
            coils,
          });
        });
      });

      const totalMeters = Number((totalBasketCapacityMm / 1000).toFixed(2));
      const usedBaskets = occupiedBaskets + fullBaskets;
      const occupancyPercent =
        totalBaskets > 0 ? Math.round((usedBaskets / totalBaskets) * 100) : 0;
      const maxCapacityTons = buildingMaxCapMap[meta.buildingId] ?? 8000;
      const usedSpaceTons = Number((totalWeightKg / 1000).toFixed(3));
      const remainingSpaceTons = Number((maxCapacityTons - usedSpaceTons).toFixed(3));
      const spaceUsagePercent =
        maxCapacityTons > 0 ? Math.round((usedSpaceTons / maxCapacityTons) * 100) : 0;

      return {
        ...meta,
        rowCount: allRowKeys.length,
        totalBaskets,
        usedBaskets,
        availableBaskets,
        occupiedBaskets,
        fullBaskets,
        maintenanceBaskets,
        totalCoils,
        totalWeightKg,
        maxCapacityKg,
        totalMeters,
        occupancyPercent,
        maxCapacityTons,
        usedSpaceTons,
        remainingSpaceTons,
        spaceUsagePercent,
      };
    });

    const warehouseTotals = buildingSummaries.reduce(
      (acc, b) => {
        acc.totalBaskets += b.totalBaskets;
        acc.availableBaskets += b.availableBaskets;
        acc.occupiedBaskets += b.occupiedBaskets;
        acc.fullBaskets += b.fullBaskets;
        acc.maintenanceBaskets += b.maintenanceBaskets;
        acc.totalCoils += b.totalCoils;
        acc.totalWeightKg += b.totalWeightKg;
        acc.maxCapacityKg += b.maxCapacityKg;
        acc.totalMeters += b.totalMeters;
        return acc;
      },
      {
        totalBaskets: 0,
        availableBaskets: 0,
        occupiedBaskets: 0,
        fullBaskets: 0,
        maintenanceBaskets: 0,
        totalCoils: 0,
        totalWeightKg: 0,
        maxCapacityKg: 0,
        totalMeters: 0,
      }
    );

    const warehouseOccupancyPercent =
      warehouseTotals.totalBaskets > 0
        ? Math.round(
            ((warehouseTotals.occupiedBaskets + warehouseTotals.fullBaskets) /
              warehouseTotals.totalBaskets) *
              100
          )
        : 0;

    const maxBuildingWeightKg = Math.max(
      1000,
      ...buildingSummaries.map((b) => b.totalWeightKg)
    ) * 1.15;

    // 2. Machine Staging Area Analytics (TM 1-14 / CF 1, 2, 4, 5)
    const machineSummaries = machineStagingConfigs.map((m) => {
      let totalRacks = (m.racks || []).length;
      let availableRacks = 0;
      let occupiedRacks = 0;
      let fullRacks = 0;
      let maintenanceRacks = 0;
      let totalCapacityMeters = 0;
      let totalUsedMeters = 0;
      let totalCoils = 0;
      let totalWeightKg = 0;

      const rackDetails = (m.racks || []).map((r) => {
        const maxM = Math.max(1, Math.round((r.maxCapacityMm || 2000) / 1000));
        const accWidthMm = calculateAccumulatedWidthMm(r.coils || []);
        const usedM = Math.min(
          maxM,
          Math.max(0, r.usedMeters ?? (accWidthMm > 0 ? Math.ceil(accWidthMm / 1000) : 0))
        );
        const rackWeightKg = (r.coils || []).reduce((s, c) => s + (c.weightKg || 0), 0);

        totalCapacityMeters += maxM;
        totalUsedMeters += usedM;
        totalCoils += (r.coils || []).length;
        totalWeightKg += rackWeightKg;

        let effectiveStatus: "available" | "occupied" | "full" | "maintenance" = r.status;
        if (effectiveStatus !== "maintenance") {
          if (usedM === 0 && (r.coils || []).length === 0) effectiveStatus = "available";
          else if (usedM >= maxM) effectiveStatus = "full";
          else effectiveStatus = "occupied";
        }

        if (effectiveStatus === "maintenance") maintenanceRacks += 1;
        else if (effectiveStatus === "available") availableRacks += 1;
        else if (effectiveStatus === "full") fullRacks += 1;
        else occupiedRacks += 1;

        return {
          rackId: r.rackId,
          rackNo: r.rackNo,
          rackNameTh: r.rackNameTh,
          maxMeters: maxM,
          usedMeters: usedM,
          status: effectiveStatus,
          coilCount: (r.coils || []).length,
          weightKg: rackWeightKg,
          coils: r.coils || [],
        };
      });

      const utilizationPercent =
        totalCapacityMeters > 0 ? Math.round((totalUsedMeters / totalCapacityMeters) * 100) : 0;

      return {
        machineId: m.machineId,
        machineCode: m.machineCode,
        machineNameTh: m.machineNameTh,
        category: m.category,
        descriptionTh: m.descriptionTh || "",
        totalRacks,
        availableRacks,
        occupiedRacks,
        fullRacks,
        maintenanceRacks,
        totalCapacityMeters,
        totalUsedMeters,
        totalCoils,
        totalWeightKg,
        utilizationPercent,
        hasActivity: totalUsedMeters > 0 || totalCoils > 0,
        rackDetails,
      };
    });

    const machineTotals = machineSummaries.reduce(
      (acc, m) => {
        acc.totalMachines += 1;
        if (m.hasActivity) acc.activeMachines += 1;
        acc.totalRacks += m.totalRacks;
        acc.availableRacks += m.availableRacks;
        acc.occupiedRacks += m.occupiedRacks;
        acc.fullRacks += m.fullRacks;
        acc.maintenanceRacks += m.maintenanceRacks;
        acc.totalCapacityMeters += m.totalCapacityMeters;
        acc.totalUsedMeters += m.totalUsedMeters;
        acc.totalCoils += m.totalCoils;
        acc.totalWeightKg += m.totalWeightKg;
        return acc;
      },
      {
        totalMachines: 0,
        activeMachines: 0,
        totalRacks: 0,
        availableRacks: 0,
        occupiedRacks: 0,
        fullRacks: 0,
        maintenanceRacks: 0,
        totalCapacityMeters: 0,
        totalUsedMeters: 0,
        totalCoils: 0,
        totalWeightKg: 0,
      }
    );

    const machineUtilizationPercent =
      machineTotals.totalCapacityMeters > 0
        ? Math.round((machineTotals.totalUsedMeters / machineTotals.totalCapacityMeters) * 100)
        : 0;

    // Warehouse Space Capacity Summary (Tons) across all 5 buildings (H, F, E9, E10, I)
    const totalMaxCapacityTons = buildingSummaries.reduce((sum, b) => sum + b.maxCapacityTons, 0);
    const totalUsedSpaceTons = Number(
      buildingSummaries.reduce((sum, b) => sum + b.usedSpaceTons, 0).toFixed(3)
    );
    const totalRemainingSpaceTons = Number((totalMaxCapacityTons - totalUsedSpaceTons).toFixed(3));
    const spacePercent =
      totalMaxCapacityTons > 0 ? Math.round((totalUsedSpaceTons / totalMaxCapacityTons) * 100) : 0;

    // Resolve building ID from SAP storageLocation or warehouse location string (e.g. "2E09", "H-A01", "F/OC13")
    const resolveSapBuildingId = resolveWarehouseBuildingId;

    // Current SAP Stock Summary (Tons) excluding dispatched batches — overall + per building
    const sapDispatchedBatchSet = new Set<string>();
    inboundList.forEach((r) => {
      if (!r?.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      const loc = (r.location || "").trim();
      const upperLoc = loc.toUpperCase();
      if (loc.includes("เบิก") || loc.startsWith("เบิก") || ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc)) {
        sapDispatchedBatchSet.add(bKey);
      }
    });
    outboundList.forEach((r) => {
      if (!r?.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      const isTempEmergency = Boolean((r.isTemporaryOrder || r.orderNo?.startsWith("TEMP-")) && !r.matchedOrderNo);
      const loc = (r.location || "").trim();
      const upperLoc = loc.toUpperCase();
      if (loc.includes("เบิก") || loc.startsWith("เบิก") || ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc)) {
        if (!isTempEmergency) {
          sapDispatchedBatchSet.add(bKey);
        }
      }
    });
    pickLists.forEach((pl) => {
      const isPlTemp = Boolean(
        (pl.isTemporary || pl.orderNo?.startsWith("TEMP-")) && !pl.matchedOrderNo && !pl.operatorDismissed
      );
      (pl.items || []).forEach((item) => {
        if (!item?.batch) return;
        const bKey = item.batch.trim().toUpperCase();
        if (item.machineIssued && !isPlTemp) {
          sapDispatchedBatchSet.add(bKey);
        }
      });
    });

    let sapTotalWeightKg = 0;
    let sapItemCount = 0;
    const sapByBuildingAcc: Record<"H" | "F" | "E9" | "E10" | "I", { totalWeightKg: number; itemCount: number }> = {
      H: { totalWeightKg: 0, itemCount: 0 },
      F: { totalWeightKg: 0, itemCount: 0 },
      E9: { totalWeightKg: 0, itemCount: 0 },
      E10: { totalWeightKg: 0, itemCount: 0 },
      I: { totalWeightKg: 0, itemCount: 0 },
    };

    resolvedSapMasterMap.forEach((sapItem, batchKey) => {
      const cleanKey = String(batchKey || sapItem?.batch || "").trim().toUpperCase();
      if (!cleanKey || sapDispatchedBatchSet.has(cleanKey)) return;
      const safeWeightKg = sanitizeWeightKg(sapItem?.weightKg, sapItem?.unrestricted);
      if (safeWeightKg <= 0) return;
      sapTotalWeightKg += safeWeightKg;
      sapItemCount += 1;

      const resolvedBld =
        activeInboundBuildingByBatch.get(cleanKey) || resolveSapBuildingId(sapItem?.storageLocation);
      if (resolvedBld && sapByBuildingAcc[resolvedBld]) {
        sapByBuildingAcc[resolvedBld].totalWeightKg += safeWeightKg;
        sapByBuildingAcc[resolvedBld].itemCount += 1;
      }
    });

    const sapTotalTons = Number((sapTotalWeightKg / 1000).toFixed(3));
    const sapCapacityPercent =
      totalMaxCapacityTons > 0 ? Math.round((sapTotalTons / totalMaxCapacityTons) * 100) : 0;

    const sapStockByBuilding: Record<
      "H" | "F" | "E9" | "E10" | "I",
      { totalWeightKg: number; totalTons: number; itemCount: number }
    > = {
      H: {
        totalWeightKg: sapByBuildingAcc.H.totalWeightKg,
        totalTons: Number((sapByBuildingAcc.H.totalWeightKg / 1000).toFixed(3)),
        itemCount: sapByBuildingAcc.H.itemCount,
      },
      F: {
        totalWeightKg: sapByBuildingAcc.F.totalWeightKg,
        totalTons: Number((sapByBuildingAcc.F.totalWeightKg / 1000).toFixed(3)),
        itemCount: sapByBuildingAcc.F.itemCount,
      },
      E9: {
        totalWeightKg: sapByBuildingAcc.E9.totalWeightKg,
        totalTons: Number((sapByBuildingAcc.E9.totalWeightKg / 1000).toFixed(3)),
        itemCount: sapByBuildingAcc.E9.itemCount,
      },
      E10: {
        totalWeightKg: sapByBuildingAcc.E10.totalWeightKg,
        totalTons: Number((sapByBuildingAcc.E10.totalWeightKg / 1000).toFixed(3)),
        itemCount: sapByBuildingAcc.E10.itemCount,
      },
      I: {
        totalWeightKg: sapByBuildingAcc.I.totalWeightKg,
        totalTons: Number((sapByBuildingAcc.I.totalWeightKg / 1000).toFixed(3)),
        itemCount: sapByBuildingAcc.I.itemCount,
      },
    };

    // Machine Group Summaries (TM 01-14 vs CF 1,2,4,5) matching MachineStagingArea.tsx (1.20 m = 16 tons)
    const metersToStagingTons = (meters: number): number => (meters / 1.2) * 16;
    const computeMachineGroupStats = (cat: "pipe" | "c_channel") => {
      const groupMachines = machineStagingConfigs.filter((m) => m.category === cat);
      const totalMachines = groupMachines.length;
      let totalRacks = 0;
      let totalCapacityMeters = 0;
      let usedRacks = 0;
      let occupiedRacks = 0;
      let fullRacks = 0;
      let usedMeters = 0;
      let availableRacks = 0;
      let availableMeters = 0;
      let maintenanceRacks = 0;
      let maintenanceMeters = 0;

      groupMachines.forEach((m) => {
        (m.racks || []).forEach((r) => {
          const maxM = Math.max(1, Math.round((r.maxCapacityMm || 2000) / 1000));
          const usedM = Math.min(maxM, Math.max(0, r.usedMeters ?? 0));
          totalRacks += 1;
          totalCapacityMeters += maxM;

          if (r.status === "maintenance") {
            maintenanceRacks += 1;
            maintenanceMeters += maxM;
            usedMeters += usedM;
          } else {
            usedMeters += usedM;
            availableMeters += Math.max(0, maxM - usedM);
            if (usedM > 0) {
              usedRacks += 1;
              if (usedM >= maxM) {
                fullRacks += 1;
              } else {
                occupiedRacks += 1;
              }
            } else {
              availableRacks += 1;
            }
          }
        });
      });

      const usagePercent =
        totalCapacityMeters > 0 ? Math.round((usedMeters / totalCapacityMeters) * 100) : 0;

      return {
        category: cat,
        totalMachines,
        totalRacks,
        totalCapacityMeters,
        totalCapacityTons: metersToStagingTons(totalCapacityMeters),
        usedRacks,
        occupiedRacks,
        fullRacks,
        usedMeters,
        usedTons: metersToStagingTons(usedMeters),
        availableRacks,
        availableMeters,
        availableTons: metersToStagingTons(availableMeters),
        maintenanceRacks,
        maintenanceMeters,
        maintenanceTons: metersToStagingTons(maintenanceMeters),
        usagePercent,
      };
    };

    const machineGroupSummaries = {
      tm: computeMachineGroupStats("pipe"),
      cf: computeMachineGroupStats("c_channel"),
    };

    return {
      buildingSummaries,
      allBasketRows,
      warehouseTotals,
      warehouseOccupancyPercent,
      maxBuildingWeightKg,
      machineSummaries,
      machineTotals,
      machineUtilizationPercent,
      machineGroupSummaries,
      spaceCapacitySummary: {
        totalMaxCapacityTons,
        totalUsedSpaceTons,
        totalRemainingSpaceTons,
        spacePercent,
      },
      sapCurrentStockSummary: {
        totalWeightKg: sapTotalWeightKg,
        totalTons: sapTotalTons,
        itemCount: sapItemCount,
        capacityPercent: sapCapacityPercent,
      },
      sapStockByBuilding,
    };
  }, [inboundList, outboundList, pickLists, sapMasterMap, machineStagingConfigs, spaceStorageTick]);

  // Filtered Storage Space Data (linked to Building Selector / Building Cards for Top 4 Cards & Part 1 Table)
  const filteredSpaceData = useMemo(() => {
    const selectedBuilding =
      spaceBuildingFilter === "all"
        ? null
        : storageSpaceAnalytics.buildingSummaries.find((b) => b.buildingId === spaceBuildingFilter) || null;

    const filteredBuildings = selectedBuilding
      ? [selectedBuilding]
      : storageSpaceAnalytics.buildingSummaries;

    const warehouseTotals = filteredBuildings.reduce(
      (acc, b) => {
        acc.totalBaskets += b.totalBaskets;
        acc.availableBaskets += b.availableBaskets;
        acc.occupiedBaskets += b.occupiedBaskets;
        acc.fullBaskets += b.fullBaskets;
        acc.maintenanceBaskets += b.maintenanceBaskets;
        acc.totalCoils += b.totalCoils;
        acc.totalWeightKg += b.totalWeightKg;
        acc.maxCapacityKg += b.maxCapacityKg;
        acc.totalMeters += b.totalMeters;
        return acc;
      },
      {
        totalBaskets: 0,
        availableBaskets: 0,
        occupiedBaskets: 0,
        fullBaskets: 0,
        maintenanceBaskets: 0,
        totalCoils: 0,
        totalWeightKg: 0,
        maxCapacityKg: 0,
        totalMeters: 0,
      }
    );

    const warehouseOccupancyPercent =
      warehouseTotals.totalBaskets > 0
        ? Math.round(
            ((warehouseTotals.occupiedBaskets + warehouseTotals.fullBaskets) / warehouseTotals.totalBaskets) * 100
          )
        : 0;

    const totalMaxCapacityTons = filteredBuildings.reduce((sum, b) => sum + b.maxCapacityTons, 0);
    const totalUsedSpaceTons = Number(
      filteredBuildings.reduce((sum, b) => sum + b.usedSpaceTons, 0).toFixed(3)
    );
    const totalRemainingSpaceTons = Number((totalMaxCapacityTons - totalUsedSpaceTons).toFixed(3));
    const spacePercent =
      totalMaxCapacityTons > 0 ? Math.round((totalUsedSpaceTons / totalMaxCapacityTons) * 100) : 0;

    const sapCurrentStockSummary = selectedBuilding
      ? (() => {
          const bSap = storageSpaceAnalytics.sapStockByBuilding[selectedBuilding.buildingId];
          const capacityPercent =
            totalMaxCapacityTons > 0 ? Math.round((bSap.totalTons / totalMaxCapacityTons) * 100) : 0;
          return {
            totalWeightKg: bSap.totalWeightKg,
            totalTons: bSap.totalTons,
            itemCount: bSap.itemCount,
            capacityPercent,
          };
        })()
      : storageSpaceAnalytics.sapCurrentStockSummary;

    // Raw Material Summary grouped by BATCH prefix (filtered in real time by selected building)
    const materialAccMap: Record<
      string,
      { basketIds: Set<string>; coilCount: number; totalWeightKg: number }
    > = {};
    REPORT_MATERIAL_CATEGORIES.forEach((cat) => {
      materialAccMap[cat.key] = {
        basketIds: new Set<string>(),
        coilCount: 0,
        totalWeightKg: 0,
      };
    });

    const uniqueMaterialBasketIds = new Set<string>();
    const scopedBasketRows = selectedBuilding
      ? storageSpaceAnalytics.allBasketRows.filter((row) => row.buildingId === selectedBuilding.buildingId)
      : storageSpaceAnalytics.allBasketRows;

    scopedBasketRows.forEach((row) => {
      if (!row.coils || row.coils.length === 0) return;
      row.coils.forEach((coil) => {
        const normalizedBatch = String(coil.batch || "").trim().toUpperCase();
        const matchedCategory =
          REPORT_MATERIAL_CATEGORIES.find(
            (cat) => cat.prefix !== null && normalizedBatch.startsWith(cat.prefix)
          ) || REPORT_MATERIAL_CATEGORIES[REPORT_MATERIAL_CATEGORIES.length - 1];

        const acc = materialAccMap[matchedCategory.key];
        acc.basketIds.add(row.basketId);
        acc.coilCount += 1;
        acc.totalWeightKg += Number(coil.weightKg) || 0;
        uniqueMaterialBasketIds.add(row.basketId);
      });
    });

    const materialGrandTotalCoils = REPORT_MATERIAL_CATEGORIES.reduce(
      (sum, cat) => sum + materialAccMap[cat.key].coilCount,
      0
    );
    const materialGrandTotalWeightKg = REPORT_MATERIAL_CATEGORIES.reduce(
      (sum, cat) => sum + materialAccMap[cat.key].totalWeightKg,
      0
    );
    const materialGrandTotalTons = Number((materialGrandTotalWeightKg / 1000).toFixed(3));

    const materialRows = REPORT_MATERIAL_CATEGORIES.map((cat) => {
      const acc = materialAccMap[cat.key];
      const totalWeightKg = Number(acc.totalWeightKg.toFixed(2));
      const totalTons = Number((totalWeightKg / 1000).toFixed(3));
      const weightPercent =
        materialGrandTotalWeightKg > 0
          ? Number(((totalWeightKg / materialGrandTotalWeightKg) * 100).toFixed(1))
          : 0;
      return {
        ...cat,
        basketCount: acc.basketIds.size,
        coilCount: acc.coilCount,
        totalWeightKg,
        totalTons,
        weightPercent,
      };
    });

    return {
      selectedBuilding,
      filteredBuildings,
      warehouseTotals,
      warehouseOccupancyPercent,
      spaceCapacitySummary: {
        totalMaxCapacityTons,
        totalUsedSpaceTons,
        totalRemainingSpaceTons,
        spacePercent,
      },
      sapCurrentStockSummary,
      materialSummary: {
        rows: materialRows,
        totals: {
          uniqueBasketCount: uniqueMaterialBasketIds.size,
          coilCount: materialGrandTotalCoils,
          totalWeightKg: Number(materialGrandTotalWeightKg.toFixed(2)),
          totalTons: materialGrandTotalTons,
        },
      },
    };
  }, [storageSpaceAnalytics, spaceBuildingFilter]);

  // Export Storage Space Report to Excel Workbook
  const exportSpaceReportToExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Building Summary
    const buildingSheet = storageSpaceAnalytics.buildingSummaries.map((b, idx) => ({
      "ลำดับ": idx + 1,
      "อาคาร (Building)": b.buildingNameTh,
      "รายละเอียดโซน": b.subtitleTh,
      "จำนวนแถว": b.rowCount,
      "จำนวนเมตรทั้งหมด (m)": b.totalMeters,
      "ตะกร้าว่าง": b.availableBaskets,
      "ตะกร้าใช้งาน": b.occupiedBaskets,
      "ตะกร้าเต็ม": b.fullBaskets,
      "ปิดซ่อมบำรุง": b.maintenanceBaskets,
      "จำนวนแถบเหล็กสลิต": b.totalCoils,
      "น้ำหนักรวม (kg)": b.totalWeightKg,
      "ความจุน้ำหนักรวม (kg)": b.maxCapacityKg,
      "อัตราการใช้งาน (%)": `${b.occupancyPercent}%`,
    }));
    const wsBuilding = XLSX.utils.json_to_sheet(buildingSheet);
    XLSX.utils.book_append_sheet(wb, wsBuilding, "สรุปคลังอาคาร");

    // Sheet 2: Basket Details
    const basketSheet = storageSpaceAnalytics.allBasketRows.map((bk, idx) => ({
      "ลำดับ": idx + 1,
      "อาคาร": bk.buildingNameTh,
      "แถว": `แถว ${bk.rowId}`,
      "รหัสตะกร้า": bk.basketId,
      "สถานะ":
        bk.status === "maintenance"
          ? "ปิดซ่อมบำรุง"
          : bk.status === "full"
          ? "เต็ม"
          : bk.status === "occupied"
          ? "ใช้งาน"
          : "ว่าง",
      "จำนวนแถบ": bk.coilCount,
      "ความกว้างสะสม (mm)": bk.totalWidthMm,
      "ความกว้างสะสม (m)": bk.totalWidthMeters,
      "น้ำหนักรวม (kg)": bk.totalWeightKg,
      "รายการ Batch": bk.coils.map((c) => c.batch).join(", "),
    }));
    const wsBasket = XLSX.utils.json_to_sheet(
      basketSheet.length > 0
        ? basketSheet
        : [{ "ลำดับ": "-", "อาคาร": "ไม่มีข้อมูลในคลังตะกร้า", "รหัสตะกร้า": "-", "สถานะ": "-" }]
    );
    XLSX.utils.book_append_sheet(wb, wsBasket, "รายละเอียดตะกร้า");

    // Sheet 3: Machine Staging Summary
    const machineSheet = storageSpaceAnalytics.machineSummaries.map((m, idx) => {
      const p = machineProductionStatus[m.machineId];
      const pStatuses: string[] = [];
      if (p?.waitingMoveInActive && (p?.waitingMoveInCoils || 0) > 0) {
        pStatuses.push(`รอย้ายเข้า ${p.waitingMoveInCoils} แถบ`);
      }
      if (p?.waitingSlitActive) {
        pStatuses.push("รอสลิต");
      }

      return {
        "ลำดับ": idx + 1,
        "รหัสเครื่องจักร": m.machineCode,
        "ชื่อเครื่องจักร": m.machineNameTh,
        "ประเภทเครื่อง": m.category === "pipe" ? "เครื่องผลิตท่อ (TM)" : "เครื่องผลิตตัวซี (CF)",
        "จำนวนแคร่ทั้งหมด": m.totalRacks,
        "แคร่ว่าง": m.availableRacks,
        "แคร่ใช้งาน": m.occupiedRacks,
        "แคร่เต็ม": m.fullRacks,
        "ซ่อมบำรุง": m.maintenanceRacks,
        "ความยาวใช้งาน (m)": m.totalUsedMeters,
        "ความจุความยาวรวม (m)": m.totalCapacityMeters,
        "จำนวนแถบหน้าเครื่อง": m.totalCoils,
        "น้ำหนักรวม (kg)": m.totalWeightKg,
        "อัตราการใช้พื้นที่ (%)": `${m.utilizationPercent}%`,
        "สถานะการผลิต": pStatuses.join(", ") || "-",
      };
    });
    const wsMachine = XLSX.utils.json_to_sheet(machineSheet);
    XLSX.utils.book_append_sheet(wb, wsMachine, "สรุปพื้นที่หน้าเครื่องจักร");

    // Sheet 4: Machine Rack Details
    const rackRows: any[] = [];
    storageSpaceAnalytics.machineSummaries.forEach((m) => {
      m.rackDetails.forEach((r) => {
        rackRows.push({
          "เครื่องจักร": m.machineCode,
          "กลุ่ม": m.category === "pipe" ? "TM" : "CF",
          "ชื่อแคร่": r.rackNameTh,
          "สถานะแคร่":
            r.status === "maintenance"
              ? "ปิดซ่อมบำรุง"
              : r.status === "full"
              ? "เต็ม"
              : r.status === "occupied"
              ? "ใช้งาน"
              : "ว่าง",
          "พื้นที่ใช้งาน (m)": r.usedMeters,
          "ความจุแคร่ (m)": r.maxMeters,
          "จำนวนแถบ": r.coilCount,
          "น้ำหนักรวม (kg)": r.weightKg,
          "รายการ Batch": r.coils.map((c) => c.batch).join(", ") || "-",
        });
      });
    });
    const wsRacks = XLSX.utils.json_to_sheet(rackRows);
    XLSX.utils.book_append_sheet(wb, wsRacks, "รายละเอียดแคร่หน้าเครื่อง");

    XLSX.writeFile(wb, `WMS_Storage_Space_Report_${todayStr}.xlsx`);
  };

  // Format YYYY-MM-DD as DD/MM/YYYY for manager LINE summary
  const formattedSelectedDateLabel = useMemo(() => {
    const parts = selectedDate.split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return selectedDate;
  }, [selectedDate]);

  // Generate Daily Report summary text for sharing to Manager via LINE
  const generatedLineSummaryMessage = useMemo(() => {
    const shiftLabel =
      selectedShift === "day"
        ? isThai
          ? "กะเช้า (08:00 - 20:00 น.)"
          : "Day Shift (08:00 - 20:00)"
        : isThai
        ? "กะดึก (20:00 - 08:00 น.)"
        : "Night Shift (20:00 - 08:00)";
    const netDeltaKg = totalSmInboundWeightKg - totalDispensedWeightKg;
    const netDeltaPrefix = netDeltaKg >= 0 ? "+" : "";

    const activeInboundLines = smInboundChartData
      .filter((d) => (Number(d.inboundKg) || 0) > 0 || (Number(d.coilCount) || 0) > 0)
      .map(
        (d) =>
          `  • ${d.machine}: ${d.inboundKg.toLocaleString()} kg (${d.coilCount} ${isThai ? "รายการ" : "coils"})`
      );

    const activeDispensedLines = machineDispensingChartData
      .filter((d) => (Number(d.dispensedKg) || 0) > 0)
      .map(
        (d) =>
          `  • ${d.machine}: ${d.dispensedKg.toLocaleString()} kg (${(d.dispensedKg / 1000).toFixed(3)} TON)`
      );

    const lines: string[] = [
      isThai
        ? `📊 รายงานประจำวัน (Daily Report) — เหล็กสลิต / ฟิล์ม`
        : `📊 Daily Production & Material Report — Slit Steel / Film`,
      isThai
        ? `📅 วันที่: ${formattedSelectedDateLabel} | 🕒 ${shiftLabel}`
        : `📅 Date: ${formattedSelectedDateLabel} | 🕒 ${shiftLabel}`,
      `────────────────────`,
      isThai
        ? `📥 รับเข้าคลังรวม (เครื่อง & ภายนอก): ${totalSmInboundWeightKg.toLocaleString()} kg (${(totalSmInboundWeightKg / 1000).toFixed(3)} TON / ${smInboundRecords.length} รายการ)`
        : `📥 Total Inbound: ${totalSmInboundWeightKg.toLocaleString()} kg (${(totalSmInboundWeightKg / 1000).toFixed(3)} TON / ${smInboundRecords.length} coils)`,
      isThai
        ? `🚚 รับเข้าภายนอก (ซื้อลูกค้า): ${totalExternalInboundWeightKg.toLocaleString()} kg (${(totalExternalInboundWeightKg / 1000).toFixed(3)} TON / ${externalInboundRecords.length} รายการ)`
        : `🚚 External Inbound: ${totalExternalInboundWeightKg.toLocaleString()} kg (${(totalExternalInboundWeightKg / 1000).toFixed(3)} TON / ${externalInboundRecords.length} coils)`,
      isThai
        ? `📤 เบิกจ่ายหน้าเครื่อง: ${totalDispensedWeightKg.toLocaleString()} kg (${(totalDispensedWeightKg / 1000).toFixed(3)} TON / ${machineDispensingRecords.length} รายการ)`
        : `📤 Machine Dispensed: ${totalDispensedWeightKg.toLocaleString()} kg (${(totalDispensedWeightKg / 1000).toFixed(3)} TON / ${machineDispensingRecords.length} coils)`,
      isThai
        ? `⚖️ ดุลเคลื่อนไหวสุทธิ: ${netDeltaPrefix}${netDeltaKg.toLocaleString()} kg`
        : `⚖️ Net Movement Delta: ${netDeltaPrefix}${netDeltaKg.toLocaleString()} kg`,
    ];

    if (activeInboundLines.length > 0) {
      lines.push(``);
      lines.push(isThai ? `🔹 สรุปรับเข้าแยกเครื่อง:` : `🔹 Inbound Breakdown:`);
      lines.push(...activeInboundLines);
    }

    const activeDispensedBuildingLines = activeDispensingBuildings.map(
      (b) =>
        `  • ${b.label}: ${b.coils} ${isThai ? "แถบ" : "coils"} / ${b.weightKg.toLocaleString()} kg (${b.tons.toFixed(3)} TON)`
    );

    if (activeDispensedLines.length > 0) {
      lines.push(``);
      lines.push(isThai ? `🔸 สรุปเบิกจ่ายรายเครื่องจักร:` : `🔸 Dispensing Breakdown:`);
      lines.push(...activeDispensedLines);
    }

    if (activeDispensedBuildingLines.length > 0) {
      lines.push(``);
      lines.push(isThai ? `🏢 สรุปการจ่ายออกแยกตามอาคาร:` : `🏢 Outbound by Building:`);
      lines.push(...activeDispensedBuildingLines);
    }

    lines.push(``);
    lines.push(
      isThai
        ? `🔄 ยอดรวมทั้ง 2 กะ (กะเช้า+กะดึก): ${(bothShiftsSummary.grandTotalKg / 1000).toFixed(1)} TON (${bothShiftsSummary.grandTotalCoils} แถบ)`
        : `🔄 Combined 2 Shifts Total: ${(bothShiftsSummary.grandTotalKg / 1000).toFixed(1)} TON (${bothShiftsSummary.grandTotalCoils} coils)`
    );

    return lines.join("\n");
  }, [
    selectedShift,
    isThai,
    formattedSelectedDateLabel,
    totalSmInboundWeightKg,
    totalExternalInboundWeightKg,
    totalDispensedWeightKg,
    smInboundRecords.length,
    externalInboundRecords.length,
    machineDispensingRecords.length,
    smInboundChartData,
    machineDispensingChartData,
    activeDispensingBuildings,
    bothShiftsSummary.grandTotalKg,
    bothShiftsSummary.grandTotalCoils,
  ]);

  useEffect(() => {
    if (!isLineMessageEdited) {
      setCustomLineMessage(generatedLineSummaryMessage);
    }
  }, [generatedLineSummaryMessage, isLineMessageEdited]);

  const activeLineMessage = isLineMessageEdited ? customLineMessage : generatedLineSummaryMessage;
  const lineShareHref = `https://line.me/R/share?text=${encodeURIComponent(activeLineMessage)}`;

  const showTransientCaptureFeedback = useCallback(
    (type: "success" | "info" | "error", text: string) => {
      setCaptureFeedback({ type, text });
    },
    []
  );

  // Trigger PNG download helper
  const triggerImageDownload = useCallback((dataUrl: string, fileName: string) => {
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  // Capture DOM range strictly from Total Inbound KPI card through Chart 4
  const captureDailySummaryRange = useCallback(async () => {
    const targetEl = dailySummaryCaptureRef.current;
    if (!targetEl) {
      setCaptureError(
        isThai
          ? "ไม่พบส่วนกราฟและสรุปรายงานประจำวันบนหน้าจอ"
          : "Daily report summary section not found on screen."
      );
      return null;
    }

    setIsCapturingSummary(true);
    setCaptureError(null);

    try {
      const isDark =
        typeof document !== "undefined" &&
        document.documentElement.classList.contains("dark");
      const bgColor = isDark ? "#0b1426" : "#f8fafc";
      const pixelRatio = 2;

      let rawCanvas: HTMLCanvasElement;
      try {
        rawCanvas = await toCanvas(targetEl, {
          pixelRatio,
          cacheBust: true,
          backgroundColor: bgColor,
        });
      } catch {
        // Fallback retry without embedding cross-origin font stylesheets
        rawCanvas = await toCanvas(targetEl, {
          pixelRatio,
          cacheBust: true,
          backgroundColor: bgColor,
          skipFonts: true,
        });
      }

      const paddingPx = 16 * pixelRatio;
      const paddedCanvas = document.createElement("canvas");
      paddedCanvas.width = rawCanvas.width + paddingPx * 2;
      paddedCanvas.height = rawCanvas.height + paddingPx * 2;
      const ctx = paddedCanvas.getContext("2d");

      let finalCanvas = rawCanvas;
      if (ctx) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, paddedCanvas.width, paddedCanvas.height);
        ctx.drawImage(rawCanvas, paddingPx, paddingPx);
        finalCanvas = paddedCanvas;
      }

      const dataUrl = finalCanvas.toDataURL("image/png");
      const blob = await new Promise<Blob | null>((resolve) =>
        finalCanvas.toBlob((b) => resolve(b), "image/png")
      );
      const shiftTag = selectedShift === "day" ? "Day" : "Night";
      const fileName = `Daily-Report-Slit_${selectedDate}_${shiftTag}.png`;

      const result = { dataUrl, blob, fileName };
      setCapturedSummary(result);
      return result;
    } catch (err) {
      console.error("Failed to capture daily report summary:", err);
      setCaptureError(
        isThai
          ? "ไม่สามารถสร้างภาพแคปหน้าจอได้ กรุณาลองใหม่อีกครั้ง"
          : "Unable to capture screenshot. Please try again."
      );
      return null;
    } finally {
      setIsCapturingSummary(false);
    }
  }, [isThai, selectedDate, selectedShift]);

  // Action 1: แคปหน้าจอ (Captures exact range, downloads PNG immediately, and shows preview modal)
  const handleCaptureScreenshotClick = useCallback(async () => {
    setCaptureFeedback(null);
    const result = await captureDailySummaryRange();
    setShareModalMode("capture");
    if (result) {
      triggerImageDownload(result.dataUrl, result.fileName);
      showTransientCaptureFeedback(
        "success",
        isThai
          ? `บันทึกรูปภาพ ${result.fileName} เรียบร้อยแล้ว — สามารถกดคัดลอกรูปเพื่อวางใน LINE ได้ทันที`
          : `Saved ${result.fileName} — you can also copy the image to paste directly in LINE.`
      );
    }
  }, [captureDailySummaryRange, triggerImageDownload, showTransientCaptureFeedback, isThai]);

  // Action 2: แชร์ส่ง LINE (Captures exact range + prepares manager summary text and opens LINE Share Modal)
  const handleOpenLineShareClick = useCallback(async () => {
    setCaptureFeedback(null);
    setIsLineMessageEdited(false);
    setCustomLineMessage(generatedLineSummaryMessage);
    setShareModalMode("line");
    await captureDailySummaryRange();
  }, [captureDailySummaryRange, generatedLineSummaryMessage]);

  // Copy captured PNG image to clipboard (for instant Ctrl+V into LINE PC / mobile)
  const handleCopyCapturedImage = useCallback(async () => {
    if (!capturedSummary?.blob) return;
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function" &&
        typeof ClipboardItem !== "undefined"
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": capturedSummary.blob }),
        ]);
        showTransientCaptureFeedback(
          "success",
          isThai
            ? "คัดลอกรูปภาพสำเร็จ! กดวาง (Ctrl+V หรือ Paste) ในแชท LINE ผู้จัดการได้เลย"
            : "Image copied! Paste directly into LINE chat."
        );
        return;
      }
      showTransientCaptureFeedback(
        "info",
        isThai
          ? "เบราว์เซอร์ไม่รองรับการคัดลอกรูปโดยตรง กรุณากด 'บันทึกรูปภาพ (.PNG)' แล้วส่งเข้า LINE"
          : "Direct image copy is not supported in this browser. Please download the PNG instead."
      );
    } catch {
      showTransientCaptureFeedback(
        "info",
        isThai
          ? "เบราว์เซอร์จำกัดสิทธิ์การคัดลอกรูป กรุณากด 'บันทึกรูปภาพ (.PNG)' แล้วแนบส่งใน LINE"
          : "Browser restricted image clipboard access. Please download the PNG file to share."
      );
    }
  }, [capturedSummary, showTransientCaptureFeedback, isThai]);

  // Copy text summary to clipboard with execCommand fallback
  const handleCopyLineText = useCallback(async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(activeLineMessage);
        showTransientCaptureFeedback(
          "success",
          isThai
            ? "คัดลอกข้อความสรุปแล้ว! กดวางส่งในแชท LINE ผู้จัดการได้เลย"
            : "Summary text copied for LINE!"
        );
        return;
      }
    } catch {
      // Fallback below
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = activeLineMessage;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (ok) {
        showTransientCaptureFeedback(
          "success",
          isThai
            ? "คัดลอกข้อความสรุปแล้ว! กดวางส่งในแชท LINE ผู้จัดการได้เลย"
            : "Summary text copied for LINE!"
        );
        return;
      }
    } catch {
      // Ignore
    }

    showTransientCaptureFeedback(
      "error",
      isThai
        ? "ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาเลือกข้อความด้านบนแล้วคัดลอกด้วยตนเอง"
        : "Auto-copy unavailable. Please select and copy the text manually."
    );
  }, [activeLineMessage, showTransientCaptureFeedback, isThai]);

  // Native Web Share API (shares actual PNG image file + summary text straight to LINE on mobile!)
  const canUseNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const handleNativeShareWithImage = useCallback(async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") return;
    try {
      if (capturedSummary?.blob && typeof File !== "undefined") {
        const pngFile = new File([capturedSummary.blob], capturedSummary.fileName, {
          type: "image/png",
        });
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [pngFile] })) {
          await navigator.share({
            title: isThai
              ? `รายงานประจำวัน เหล็กสลิต (${formattedSelectedDateLabel})`
              : `Daily Slit Report (${formattedSelectedDateLabel})`,
            text: activeLineMessage,
            files: [pngFile],
          });
          showTransientCaptureFeedback(
            "success",
            isThai ? "เปิดหน้าต่างแชร์รูปภาพและข้อความเรียบร้อยแล้ว" : "Shared image & summary!"
          );
          return;
        }
      }

      await navigator.share({
        title: isThai
          ? `รายงานประจำวัน เหล็กสลิต (${formattedSelectedDateLabel})`
          : `Daily Slit Report (${formattedSelectedDateLabel})`,
        text: activeLineMessage,
      });
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      showTransientCaptureFeedback(
        "info",
        isThai
          ? "ไม่สามารถแชร์ไฟล์โดยตรงบนอุปกรณ์นี้ได้ กรุณาใช้ปุ่ม 'บันทึกรูปภาพ (.PNG)' หรือ 'เปิด LINE แชร์ข้อความ'"
          : "Direct file share is unavailable on this device. Please download the PNG or open LINE."
      );
    }
  }, [capturedSummary, activeLineMessage, formattedSelectedDateLabel, isThai, showTransientCaptureFeedback]);

  return (
    <div className="space-y-3 sm:space-y-4 pb-6 sm:pb-10 animate-fade-in text-[#1d2d3e] dark:text-slate-100">
      {/* =========================================================================
          REPORT MODE SWITCHER (Daily Report vs Monthly Report vs Storage Space Report)
          ========================================================================= */}
      <div className={`${FIORI_PANEL} flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2 py-1.5 sm:px-3.5 sm:py-2`}>
        <div
          role="tablist"
          aria-label={isThai ? "ประเภทของรายงาน" : "Report Mode"}
          className={`${FIORI_SEGMENTED_GROUP.replace("inline-flex", "grid grid-cols-3 sm:inline-flex")} w-full sm:w-auto`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={reportMode === "daily"}
            onClick={() => setReportMode("daily")}
            className={`inline-flex h-full items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 rounded-[3px] !text-[11.5px] sm:!text-[12px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              reportMode === "daily"
                ? "bg-[#087eaf] text-white"
                : "text-[#32363a] dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
            }`}
          >
            <FileText size={13} className="shrink-0" />
            <span className="sm:hidden truncate">{isThai ? "รายวัน" : "Daily"}</span>
            <span className="hidden sm:inline">{isThai ? "รายงานประจำวัน" : "Daily Report"}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={reportMode === "monthly"}
            onClick={() => setReportMode("monthly")}
            className={`inline-flex h-full items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 rounded-[3px] !text-[11.5px] sm:!text-[12px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              reportMode === "monthly"
                ? "bg-[#087eaf] text-white"
                : "text-[#32363a] dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
            }`}
          >
            <Calendar size={13} className="shrink-0" />
            <span className="sm:hidden truncate">{isThai ? "รายเดือน" : "Monthly"}</span>
            <span className="hidden sm:inline">{isThai ? "รายงานประจำเดือน" : "Monthly Report"}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={reportMode === "space"}
            onClick={() => setReportMode("space")}
            className={`inline-flex h-full items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 rounded-[3px] !text-[11.5px] sm:!text-[12px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              reportMode === "space"
                ? "bg-[#087eaf] text-white"
                : "text-[#32363a] dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
            }`}
          >
            <Boxes size={13} className="shrink-0" />
            <span className="sm:hidden truncate">{isThai ? "พื้นที่จัดเก็บ" : "Space"}</span>
            <span className="hidden sm:inline">{isThai ? "รายงานพื้นที่จัดเก็บเหล็กสลิต" : "Storage Space Report"}</span>
          </button>
        </div>

        <div className="hidden sm:flex text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400 px-1 items-center gap-2 whitespace-nowrap">
          <span>
            {reportMode === "daily"
              ? isThai
                ? `โหมดรายงานรายวัน · วันที่ ${selectedDate}`
                : `Daily Mode · ${selectedDate}`
              : reportMode === "monthly"
              ? isThai
                ? `โหมดรายงานสะสมรายเดือน · ${selectedMonth} (${monthlyAnalytics.activeDaysCount}/${monthlyAnalytics.daysInMonth} วันที่มีรายการ)`
                : `Monthly Cumulative Mode · ${selectedMonth}`
              : isThai
              ? `โหมดรายงานพื้นที่จัดเก็บเหล็กสลิต · คลังอาคาร & หน้าเครื่องจักร`
              : `Storage Space Report Mode · Buildings & Machine Staging`}
          </span>
        </div>
      </div>

      {reportMode === "daily" ? (
        <>
          {/* =========================================================================
              HEADER & FILTER BAR (SAP Fiori Compact Toolbar)
              ========================================================================= */}
      <div className={`${FIORI_PANEL} p-2.5 sm:px-4 sm:py-2.5 flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2 sm:gap-2.5`}>
        {/* Left: Title & Subtitle */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-[4px] bg-[#edf7fb] dark:bg-[#0d223f] text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
            <FileText size={15} className="sm:w-4 sm:h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13.5px] sm:text-[15.5px] font-bold tracking-tight text-[#1d2d3e] dark:text-white flex items-center gap-2 sm:truncate">
              <span className="sm:hidden">{isThai ? "รายงานประจำวัน" : "Daily Report"}</span>
              <span className="hidden sm:inline truncate">
                {isThai ? "รายงานประจำวัน (Daily Report)" : "Daily Production & Material Report"}
              </span>
            </h2>
            <p className="hidden sm:block text-[11.5px] text-[#6a6d70] dark:text-slate-400 truncate">
              {isThai
                ? "สรุปการรับเข้าวัตถุดิบเครื่องจักร SM01 - SM04 และรายงานการเบิกจ่ายหน้าเครื่องประจำวัน"
                : "Daily Machine Inbound & Dispensing Summary Report"}
            </p>
          </div>
        </div>

        {/* Right: SAP Fiori Compact Action Controls (Mobile: 2 tidy rows; Desktop: single inline row with Excel & Print) */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-start lg:justify-end gap-1.5 w-full lg:w-auto max-w-full shrink-0">
          {/* Mobile Row 1: Date + Shift on 1 single row */}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:contents gap-1.5 items-center w-full sm:w-auto">
            {/* 1. Date Selector */}
            <div className="flex items-center gap-1.5 min-w-0 sm:shrink-0">
              <label
                htmlFor="daily-report-date"
                className="hidden sm:inline-flex items-center gap-1 text-[12px] font-semibold text-[#32363a] dark:text-slate-300 whitespace-nowrap"
              >
                <Calendar size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                <span>{isThai ? "วันที่" : "Date"}</span>
              </label>
              <input
                id="daily-report-date"
                type="date"
                aria-label={isThai ? "วันที่รายงาน" : "Report Date"}
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setHasUserChangedShift(false);
                }}
                className={`${FIORI_CONTROL_INPUT} w-full sm:w-auto min-w-0 px-2 sm:px-2.5 font-mono font-semibold cursor-pointer`}
              />
            </div>

            {/* 2. Shift Segmented Selector */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className={FIORI_SEGMENTED_GROUP}>
                <button
                  type="button"
                  onClick={() => {
                    setHasUserChangedShift(true);
                    setSelectedShift("day");
                  }}
                  className={`inline-flex h-full items-center justify-center gap-1 px-2 sm:px-2.5 rounded-[3px] !text-[11.5px] sm:!text-[12px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedShift === "day"
                      ? "bg-[#b45309] text-white"
                      : "text-[#32363a] dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#b45309] dark:hover:text-amber-400"
                  }`}
                >
                  <Sun size={12} className="shrink-0" />
                  <span>{isThai ? "กะเช้า" : "Day"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setHasUserChangedShift(true);
                    setSelectedShift("night");
                  }}
                  className={`inline-flex h-full items-center justify-center gap-1 px-2 sm:px-2.5 rounded-[3px] !text-[11.5px] sm:!text-[12px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedShift === "night"
                      ? "bg-[#075985] text-white"
                      : "text-[#32363a] dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
                  }`}
                >
                  <Moon size={12} className="shrink-0" />
                  <span>{isThai ? "กะดึก" : "Night"}</span>
                </button>
              </div>

              <span className="hidden 2xl:inline-block font-mono text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400 whitespace-nowrap tabular-nums">
                {selectedShift === "day" ? "08:00-20:00" : "20:00-08:00"}
              </span>
            </div>
          </div>

          {/* Mobile Row 2: Screenshot & Share LINE in equal 2-column row */}
          <div className="grid grid-cols-2 sm:contents gap-1.5 w-full sm:w-auto">
            {/* 3. Capture Screenshot */}
            <button
              type="button"
              onClick={handleCaptureScreenshotClick}
              disabled={isCapturingSummary}
              title={
                isThai
                  ? "แคปภาพเฉพาะส่วนสรุป (รับเข้าคลังรวม ถึง 4. กราฟแนวโน้มรายชั่วโมง)"
                  : "Capture summary dashboard (Total Inbound through Chart 4)"
              }
              className={`${FIORI_BTN_PRIMARY} w-full sm:w-auto`}
            >
              {isCapturingSummary && shareModalMode !== "line" ? (
                <Loader2 size={13} className="shrink-0 animate-spin" />
              ) : (
                <Camera size={13} className="shrink-0" />
              )}
              <span>{isThai ? "แคปหน้าจอ" : "Screenshot"}</span>
            </button>

            {/* 4. Share to LINE */}
            <button
              type="button"
              onClick={handleOpenLineShareClick}
              disabled={isCapturingSummary}
              title={
                isThai
                  ? "แชร์ภาพสรุปและข้อความแจ้งผู้จัดการผ่าน LINE"
                  : "Share summary image & message to Manager via LINE"
              }
              className={`${FIORI_BTN_LINE} w-full sm:w-auto`}
            >
              {isCapturingSummary && shareModalMode === "line" ? (
                <Loader2 size={13} className="shrink-0 animate-spin" />
              ) : (
                <MessageCircle size={13} className="shrink-0" />
              )}
              <span>{isThai ? "แชร์ส่ง LINE" : "Share LINE"}</span>
            </button>
          </div>

          {/* 5. Export Excel (Desktop only) */}
          <button
            type="button"
            onClick={exportToExcel}
            className={FIORI_BTN_SUCCESS.replace("inline-flex", "hidden sm:inline-flex")}
          >
            <FileSpreadsheet size={13} className="shrink-0" />
            <span>{isThai ? "ส่งออก Excel" : "Export"}</span>
          </button>

          {/* 6. Print Report (Desktop only) */}
          <button
            type="button"
            onClick={() => window.print()}
            className={FIORI_BTN_SECONDARY.replace("inline-flex", "hidden sm:inline-flex")}
          >
            <Printer size={13} className="shrink-0" />
            <span>{isThai ? "พิมพ์" : "Print"}</span>
          </button>
        </div>
      </div>

      {/* =========================================================================
          CAPTURE BOUNDARY WRAPPER:
          Covers strictly from KPI Strip "รับเข้าคลังรวม (เครื่อง & ภายนอก)"
          through "4. กราฟแนวโน้มการรับเข้า-เบิกจ่าย รายชั่วโมงในกะ"
          ========================================================================= */}
      <div ref={dailySummaryCaptureRef} className="space-y-3">
      {/* =========================================================================
          SECTION 3 KPI SUMMARY STRIP (SAP Fiori Unified 4-Column Bar)
          ========================================================================= */}
      <div className={FIORI_PANEL}>
        <div className="grid grid-cols-2 bg-white lg:grid-cols-4 dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
          {/* KPI 1: Total Inbound Weight */}
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="sm:truncate text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                <span className="sm:hidden">{isThai ? "รับเข้าคลังรวม" : "Total Inbound"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "รับเข้าคลังรวม (เครื่อง & ภายนอก)" : "Total Inbound"}
                </span>
              </span>
              <TrendingUp size={14} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] sm:text-[18px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8] tabular-nums">
                {totalSmInboundWeightKg.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">kg</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-medium text-[#556b82] dark:text-slate-400 tabular-nums">
              {(totalSmInboundWeightKg / 1000).toFixed(3)} TON · {smInboundRecords.length} {isThai ? "รายการ" : "coils"}
            </div>
          </div>

          {/* KPI 2: External Purchase Inbound Weight */}
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="sm:truncate text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                <span className="sm:hidden">{isThai ? "รับเข้าภายนอก" : "External"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "รับเข้าภายนอก (ซื้อลูกค้า)" : "External Inbound"}
                </span>
              </span>
              <Truck size={14} className="text-purple-600 dark:text-purple-400 shrink-0" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] sm:text-[18px] font-bold leading-tight text-purple-600 dark:text-purple-400 tabular-nums">
                {totalExternalInboundWeightKg.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">kg</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-medium text-[#556b82] dark:text-slate-400 tabular-nums">
              {(totalExternalInboundWeightKg / 1000).toFixed(3)} TON · {externalInboundRecords.length} {isThai ? "รายการ" : "coils"}
            </div>
          </div>

          {/* KPI 3: Machine Dispensed Weight + Active Source Buildings */}
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="sm:truncate text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                {isThai ? "เบิกจ่ายหน้าเครื่อง" : "Machine Dispensed"}
              </span>
              <TrendingDown size={14} className="text-[#b45309] dark:text-amber-400 shrink-0" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[17px] sm:text-[18px] font-bold leading-tight text-[#b45309] dark:text-amber-400 tabular-nums">
                {totalDispensedWeightKg.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">kg</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-medium text-[#556b82] dark:text-slate-400 tabular-nums">
              {(totalDispensedWeightKg / 1000).toFixed(3)} TON · {machineDispensingRecords.length} {isThai ? "รายการ" : "coils"}
              {activeDispensingBuildings.length > 0
                ? ` · ${activeDispensingBuildings.map((b) => (b.buildingId === "UNKNOWN" ? (isThai ? "ไม่ระบุ" : "N/A") : b.buildingId)).join(", ")}`
                : ""}
            </div>
          </div>

          {/* KPI 4: Net Movement Balance */}
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-4">
            <div className="flex items-center justify-between gap-1.5">
              <span className="sm:truncate text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                <span className="sm:hidden">{isThai ? "ดุลสุทธิ" : "Net Delta"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "ดุลเคลื่อนไหวสุทธิ" : "Net Movement Delta"}
                </span>
              </span>
              <ArrowRightLeft size={14} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`font-mono text-[17px] sm:text-[18px] font-bold leading-tight tabular-nums ${
                  totalSmInboundWeightKg - totalDispensedWeightKg >= 0
                    ? "text-[#107e3e] dark:text-emerald-400"
                    : "text-[#bb0000] dark:text-rose-400"
                }`}
              >
                {(totalSmInboundWeightKg - totalDispensedWeightKg >= 0 ? "+" : "") +
                  (totalSmInboundWeightKg - totalDispensedWeightKg).toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">kg</span>
            </div>
            <div className="mt-0.5 sm:truncate text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
              <span className="sm:hidden">{isThai ? "รับเข้า vs เบิกจ่าย" : "In vs Out"}</span>
              <span className="hidden sm:inline">
                {isThai ? "ผลต่างรับเข้า vs เบิกจ่าย" : "Inbound vs Dispensed Delta"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          SECTION 3: SEPARATED MACHINE CHARTS (Inbound vs Dispensing)
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Chart 1: Inbound SM01 - SM04 & External Inbound Chart */}
        <div className={FIORI_PANEL}>
          <div className={FIORI_PANEL_HEADER}>
            <div className="flex items-center gap-1.5 min-w-0">
              <BarChart3 size={14} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
              <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white sm:truncate">
                <span className="sm:hidden">{isThai ? "1. กราฟรับเข้า (SM & ภายนอก)" : "1. Inbound (SM & Ext.)"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "1. กราฟสรุปการรับเข้าวัตถุดิบ (SM01-04 & รับเข้าภายนอก)" : "1. Material Inbound Summary (SM01-04 & External)"}
                </span>
              </h3>
            </div>
            <span className="hidden sm:inline text-[11px] font-semibold text-[#087eaf] dark:text-[#38bdf8] whitespace-nowrap">
              {isThai ? "รับเข้าเครื่อง & ภายนอก" : "Inbound Total"}
            </span>
          </div>

          <div className="h-44 sm:h-52 w-full p-3 pt-4">
            <svg className="w-full h-full overflow-visible" viewBox="0 0 500 200" preserveAspectRatio="none">
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = 160 - ratio * 130;
                const val =
                  totalSmInboundWeightKg > 0 || smInboundRecords.length === 0
                    ? Math.round(maxSmInboundKg * ratio)
                    : Math.round(maxSmInboundCoils * ratio);
                return (
                  <g key={idx}>
                    <line x1="45" y1={y} x2="480" y2={y} stroke="rgba(148, 163, 184, 0.15)" strokeDasharray="3 3" />
                    <text x="40" y={y + 4} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono">
                      {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                    </text>
                  </g>
                );
              })}

              {/* Inbound Bars */}
              {smInboundChartData.map((d, idx) => {
                const groupWidth = 435 / Math.max(1, smInboundChartData.length);
                const xCenter = 55 + idx * groupWidth + groupWidth / 2;
                const barWidth = smInboundChartData.length > 4 ? 26 : 32;

                const inboundKg = Number(d.inboundKg) || 0;
                const coilCount = Number(d.coilCount) || 0;
                const hasInboundValue = inboundKg > 0 || coilCount > 0;
                const inboundHeight =
                  inboundKg > 0 && maxSmInboundKg > 0
                    ? (inboundKg / maxSmInboundKg) * 130
                    : coilCount > 0 && maxSmInboundCoils > 0
                    ? (coilCount / maxSmInboundCoils) * 130
                    : 0;
                const xInbound = xCenter - barWidth / 2;
                const yInbound = 160 - inboundHeight;
                const isExt = d.machineKey === "EXTERNAL";

                return (
                  <g key={d.machineKey || d.machine} className={hasInboundValue ? "group cursor-pointer" : "group"}>
                    {hasInboundValue && (
                      <>
                        <rect
                          x={xInbound}
                          y={yInbound}
                          width={barWidth}
                          height={Math.max(3, inboundHeight)}
                          rx="4"
                          fill={isExt ? "url(#gradientExternalInbound)" : "url(#gradientPureInbound)"}
                          className="transition-all duration-300 hover:opacity-80"
                        />

                        <text
                          x={xCenter}
                          y={yInbound - 6}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="bold"
                          fill={isExt ? "#a855f7" : "#0284c7"}
                          className="font-mono"
                        >
                          {inboundKg > 0
                            ? `${inboundKg >= 1000 ? `${(inboundKg / 1000).toFixed(1)}k` : inboundKg.toLocaleString()} kg (${coilCount})`
                            : `${coilCount} ${isThai ? "แถบ" : "coils"}`}
                        </text>
                      </>
                    )}

                    <text
                      x={xCenter}
                      y="182"
                      textAnchor="middle"
                      fontSize={isExt ? "9.5" : "11"}
                      fontWeight="bold"
                      fill={isExt ? "#a855f7" : "#64748b"}
                      className="font-mono"
                    >
                      {d.machine}
                    </text>
                  </g>
                );
              })}

              <defs>
                <linearGradient id="gradientPureInbound" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#0284c7" />
                </linearGradient>
                <linearGradient id="gradientExternalInbound" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#c084fc" />
                  <stop offset="100%" stopColor="#9333ea" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        </div>

        {/* Chart 2: Machine Dispensing Chart */}
        <div className={FIORI_PANEL}>
          <div className={FIORI_PANEL_HEADER}>
            <div className="flex items-center gap-1.5 min-w-0">
              <BarChart3 size={14} className="text-[#b45309] dark:text-amber-400 shrink-0" />
              <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white sm:truncate">
                <span className="sm:hidden">{isThai ? "2. กราฟเบิกจ่ายรายเครื่อง" : "2. Dispensing by Machine"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "2. กราฟสรุปการเบิกจ่าย รายเครื่องจักรผลิต" : "2. Machine Dispensing Summary"}
                </span>
              </h3>
            </div>
            <span className="hidden sm:inline text-[11px] font-semibold text-[#b45309] dark:text-amber-400 whitespace-nowrap">
              {isThai ? "เบิกจ่ายเครื่อง TM, CF, MINI, ZF" : "Pure Dispensing"}
            </span>
          </div>

          <div className="h-44 sm:h-52 w-full p-3 pt-4">
            <svg className="w-full h-full overflow-visible" viewBox="0 0 500 200" preserveAspectRatio="none">
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = 160 - ratio * 130;
                const val = Math.round(maxDispensingKg * ratio);
                return (
                  <g key={idx}>
                    <line x1="45" y1={y} x2="480" y2={y} stroke="rgba(148, 163, 184, 0.15)" strokeDasharray="3 3" />
                    <text x="40" y={y + 4} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono">
                      {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                    </text>
                  </g>
                );
              })}

              {/* Dispensed Bars */}
              {machineDispensingChartData.map((d, idx) => {
                const groupWidth = 435 / Math.max(1, machineDispensingChartData.length);
                const xCenter = 55 + idx * groupWidth + groupWidth / 2;
                const barWidth = 32;

                const dispensedKg = Number(d.dispensedKg) || 0;
                const hasDispensedValue = dispensedKg > 0;
                const dispensedHeight = hasDispensedValue && maxDispensingKg > 0 ? (dispensedKg / maxDispensingKg) * 130 : 0;
                const xDispensed = xCenter - barWidth / 2;
                const yDispensed = 160 - dispensedHeight;

                return (
                  <g key={d.machine} className={hasDispensedValue ? "group cursor-pointer" : "group"}>
                    {hasDispensedValue && (
                      <>
                        <rect
                          x={xDispensed}
                          y={yDispensed}
                          width={barWidth}
                          height={Math.max(3, dispensedHeight)}
                          rx="4"
                          fill="url(#gradientPureDispensed)"
                          className="transition-all duration-300 hover:opacity-80"
                        />

                        <text
                          x={xCenter}
                          y={yDispensed - 6}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="bold"
                          fill="#f59e0b"
                          className="font-mono"
                        >
                          {(dispensedKg / 1000).toFixed(1)}k kg
                        </text>
                      </>
                    )}

                    <text
                      x={xCenter}
                      y="182"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="bold"
                      fill="#64748b"
                      className="font-mono"
                    >
                      {d.machine}
                    </text>
                  </g>
                );
              })}

              <defs>
                <linearGradient id="gradientPureDispensed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#d97706" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        </div>
      </div>

      {/* Outbound / Dispensing Breakdown by Source Warehouse Building */}
      <div className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex items-center gap-1.5 min-w-0">
            <Building2 size={14} className="text-[#b45309] dark:text-amber-400 shrink-0" />
            <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white sm:truncate">
              <span className="sm:hidden">{isThai ? "จ่ายออกแยกตามอาคาร" : "Outbound by Building"}</span>
              <span className="hidden sm:inline">
                {isThai ? "สรุปการจ่ายออกแยกตามอาคาร (Outbound by Building)" : "Outbound Dispatch by Source Building"}
              </span>
            </h3>
          </div>
          <div className="flex items-center gap-2 text-[11.5px] font-mono tabular-nums">
            <span className="text-[#6a6d70] dark:text-slate-400">
              {activeDispensingBuildings.length > 0
                ? isThai
                  ? `จ่ายออกจาก ${activeDispensingBuildings.length} อาคาร · รวม ${machineDispensingRecords.length} แถบ (${(totalDispensedWeightKg / 1000).toFixed(3)} TON)`
                  : `From ${activeDispensingBuildings.length} buildings · ${machineDispensingRecords.length} coils (${(totalDispensedWeightKg / 1000).toFixed(3)} TON)`
                : isThai
                ? "ยังไม่มีรายการจ่ายออกในกะนี้"
                : "No outbound records in this shift"}
            </span>
            {dispensingBuildingFilter !== "all" && (
              <button
                type="button"
                onClick={() => setDispensingBuildingFilter("all")}
                className="text-[11px] font-sans font-semibold text-[#087eaf] hover:underline cursor-pointer dark:text-[#38bdf8]"
              >
                {isThai ? "แสดงทั้งหมด" : "Show All"}
              </button>
            )}
          </div>
        </div>

        <div
          className={`grid grid-cols-2 sm:grid-cols-3 ${
            dispensingByBuildingSummary.length >= 6 ? "lg:grid-cols-6" : "lg:grid-cols-5"
          } divide-x divide-y lg:divide-y-0 divide-[#e5eaee] dark:divide-[#1e3a5f]`}
        >
          {dispensingByBuildingSummary.map((b) => {
            const isSelected = dispensingBuildingFilter === b.buildingId;
            const hasData = b.coils > 0;
            return (
              <button
                key={b.buildingId}
                type="button"
                onClick={() =>
                  setDispensingBuildingFilter((prev) => (prev === b.buildingId ? "all" : b.buildingId))
                }
                className={`flex flex-col justify-between px-3 py-2.5 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#edf7fb] dark:bg-[#0d2442] ring-1 ring-inset ring-[#087eaf] dark:ring-[#38bdf8]"
                    : hasData
                    ? "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152544]"
                    : "bg-[#fafbfc] hover:bg-[#f5f7fa] dark:bg-[#0e1930] dark:hover:bg-[#152544]"
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={`text-[12px] font-bold truncate ${
                      hasData
                        ? "text-[#1d2d3e] dark:text-white"
                        : "text-[#8c96a0] dark:text-slate-500"
                    }`}
                  >
                    {b.label}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                      hasData
                        ? "text-[#b45309] dark:text-amber-400"
                        : "text-[#8c96a0] dark:text-slate-500"
                    }`}
                  >
                    {b.percentage}%
                  </span>
                </div>

                <div className="mt-1 flex items-baseline justify-between gap-1 w-full">
                  <span
                    className={`font-mono text-[14px] font-bold tabular-nums leading-tight ${
                      hasData
                        ? "text-[#1d2d3e] dark:text-white"
                        : "text-[#8c96a0] dark:text-slate-500"
                    }`}
                  >
                    {b.weightKg.toLocaleString()}
                    <span className="ml-0.5 text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">kg</span>
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      hasData
                        ? "text-[#075985] dark:text-[#38bdf8]"
                        : "text-[#8c96a0] dark:text-slate-500"
                    }`}
                  >
                    {b.coils} {isThai ? "แถบ" : "coils"}
                  </span>
                </div>

                <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-[#e5eaee] dark:bg-[#1e3a5f]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      b.buildingId === "UNKNOWN"
                        ? "bg-slate-400 dark:bg-slate-500"
                        : "bg-[#d97706] dark:bg-amber-400"
                    }`}
                    style={{ width: `${Math.min(100, b.percentage)}%` }}
                  />
                </div>

                <div className="mt-1 flex items-center justify-between gap-1 text-[10.5px] font-mono text-[#6a6d70] dark:text-slate-400 w-full">
                  <span className="tabular-nums">{b.tons.toFixed(2)} T</span>
                  <span className="truncate text-right">
                    {b.machines.length > 0 ? `→ ${b.machines.slice(0, 3).join(", ")}${b.machines.length > 3 ? "…" : ""}` : "-"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 2: Grade Donut Chart & Shift Hourly Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Chart 3: Inbound vs Outbound Distribution Donut (Combined across Both Shifts) */}
        <div className={`${FIORI_PANEL} lg:col-span-1 flex flex-col justify-between`}>
          <div className={FIORI_PANEL_HEADER}>
            <div className="flex items-center gap-1.5 min-w-0">
              <PieChartIcon size={14} className="text-purple-600 dark:text-purple-400 shrink-0" />
              <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white sm:truncate">
                <span className="sm:hidden">{isThai ? "3. สัดส่วนรับเข้า-จ่ายออก" : "3. In-Out Share"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "3. สัดส่วนการรับเข้า-จ่ายออก ทั้ง2กะ" : "3. Inbound-Outbound Distribution (Both Shifts)"}
                </span>
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 whitespace-nowrap shrink-0">
              {isThai ? "กะเช้า + กะดึก" : "Day + Night"}
            </span>
          </div>

          <div className="p-3 space-y-2.5 flex flex-col justify-between flex-1">
          {/* 2-Shift Combined Inbound & Outbound Summary Strip */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2 rounded-[4px] bg-[#f5f9fc] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f]">
              <div className="text-[10px] font-bold text-cyan-700 dark:text-cyan-400 flex items-center justify-between">
                <span>{isThai ? "รับเข้า (2 กะ)" : "Inbound (2 Shifts)"}</span>
                <span className="font-mono">{bothShiftsSummary.inboundPercent}%</span>
              </div>
              <div className="font-mono font-black text-slate-900 dark:text-white text-xs sm:text-sm mt-0.5">
                {bothShiftsSummary.totalInboundKg.toLocaleString()} <span className="text-[10px] font-normal text-slate-500">kg</span>
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {(bothShiftsSummary.totalInboundKg / 1000).toFixed(2)} TON ({bothShiftsSummary.totalInboundCoils} {isThai ? "แถบ" : "coils"})
              </div>
            </div>

            <div className="p-2 rounded-[4px] bg-[#fdfaf5] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f]">
              <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400 flex items-center justify-between">
                <span>{isThai ? "จ่ายออก (2 กะ)" : "Outbound (2 Shifts)"}</span>
                <span className="font-mono">{bothShiftsSummary.outboundPercent}%</span>
              </div>
              <div className="font-mono font-black text-slate-900 dark:text-white text-xs sm:text-sm mt-0.5">
                {bothShiftsSummary.totalOutboundKg.toLocaleString()} <span className="text-[10px] font-normal text-slate-500">kg</span>
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {(bothShiftsSummary.totalOutboundKg / 1000).toFixed(2)} TON ({bothShiftsSummary.totalOutboundCoils} {isThai ? "แถบ" : "coils"})
              </div>
            </div>
          </div>

          {/* Donut Chart representation (Inbound vs Outbound Proportion) */}
          <div className="flex flex-col items-center justify-center my-auto space-y-2.5 sm:space-y-3">
            <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                {bothShiftsSummary.grandTotalKg === 0 && bothShiftsSummary.grandTotalCoils === 0 ? (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    fill="transparent"
                    stroke="rgba(148, 163, 184, 0.2)"
                    strokeWidth="18"
                  />
                ) : (
                  (() => {
                    let accumulatedPercent = 0;
                    return inOutDistribution.map((item) => {
                      const strokeDasharray = `${item.percentage} ${100 - item.percentage}`;
                      const strokeDashoffset = -accumulatedPercent;
                      accumulatedPercent += item.percentage;
                      return (
                        <circle
                          key={item.key}
                          cx="50"
                          cy="50"
                          r="38"
                          fill="transparent"
                          stroke={item.color}
                          strokeWidth="18"
                          strokeDasharray={strokeDasharray}
                          strokeDashoffset={strokeDashoffset}
                          pathLength="100"
                          className="transition-all duration-500 hover:opacity-80 cursor-pointer"
                        />
                      );
                    });
                  })()
                )}
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                <span className="text-[9px] font-bold text-slate-400 uppercase">
                  {isThai ? "ยอดรวม 2 กะ" : "Total 2 Shifts"}
                </span>
                <span className="text-xs sm:text-sm font-black font-mono text-slate-900 dark:text-white leading-tight mt-0.5">
                  {(bothShiftsSummary.grandTotalKg / 1000).toFixed(1)} T
                </span>
                <span className="text-[9px] font-bold text-slate-400 mt-0.5">
                  ({bothShiftsSummary.grandTotalCoils} {isThai ? "แถบ" : "coils"})
                </span>
              </div>
            </div>

            {/* Detailed Breakdown by Inbound & Outbound across Day Shift & Night Shift */}
            <div className="w-full space-y-1.5">
              {inOutDistribution.map((item) => (
                <div
                  key={item.key}
                  className="p-2 rounded-[4px] bg-[#f7f9fb] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="font-extrabold text-slate-800 dark:text-slate-100 text-[11px] sm:text-xs">
                        {isThai ? item.labelTh : item.labelEn}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[10.5px] sm:text-[11px]">
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        {item.totalKg.toLocaleString()} kg ({item.totalCoils} {isThai ? "แถบ" : "coils"})
                      </span>
                      <span
                        className={`font-black ${
                          item.key === "inbound"
                            ? "text-cyan-600 dark:text-cyan-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {item.percentage}%
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono pl-4 pt-0.5 border-t border-slate-200/60 dark:border-[#1e3a5f]/60 text-slate-500 dark:text-slate-400">
                    <span className="flex items-center justify-between pr-1">
                      <span className="text-amber-600 dark:text-amber-400 font-sans font-semibold">
                        ☀️ {isThai ? "กะเช้า:" : "Day:"}
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        {item.dayKg.toLocaleString()} kg ({item.dayCoils})
                      </span>
                    </span>
                    <span className="flex items-center justify-between pl-1 border-l border-slate-200 dark:border-[#1e3a5f]">
                      <span className="text-indigo-600 dark:text-indigo-400 font-sans font-semibold">
                        🌙 {isThai ? "กะดึก:" : "Night:"}
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        {item.nightKg.toLocaleString()} kg ({item.nightCoils})
                      </span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          </div>
        </div>

        {/* Chart 4: Shift Timeline Hourly Throughput Area Chart */}
        <div className={`${FIORI_PANEL} lg:col-span-2`}>
          <div className={FIORI_PANEL_HEADER}>
            <div className="flex items-center gap-1.5 min-w-0">
              <Activity size={14} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
              <h3 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white sm:truncate">
                <span className="sm:hidden">{isThai ? "4. แนวโน้มรายชั่วโมงในกะ" : "4. Hourly Trend"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "4. กราฟแนวโน้มการรับเข้า-เบิกจ่าย รายชั่วโมงในกะ" : "4. Hourly Shift Throughput Timeline"}
                </span>
              </h3>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold shrink-0">
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-500 inline-block" />
                <span>{isThai ? "รับเข้า" : "Inbound"}</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                <span>{isThai ? "เบิกจ่าย" : "Dispensed"}</span>
              </div>
            </div>
          </div>

          <div className="h-36 sm:h-44 w-full p-3 pt-4">
            <svg className="w-full h-full overflow-visible" viewBox="0 0 600 140" preserveAspectRatio="none">
              {/* Grid Lines */}
              {[0, 0.5, 1].map((r, i) => {
                const y = 110 - r * 90;
                return (
                  <line key={i} x1="30" y1={y} x2="580" y2={y} stroke="rgba(148, 163, 184, 0.15)" strokeDasharray="3 3" />
                );
              })}

              {/* Connecting Lines for Hourly Data */}
              {(() => {
                const step = 540 / (hourlyActivityData.length - 1 || 1);
                const useCoilScale =
                  totalSmInboundWeightKg === 0 &&
                  totalDispensedWeightKg === 0 &&
                  (smInboundRecords.length > 0 || machineDispensingRecords.length > 0);

                const inboundPoints = hourlyActivityData
                  .map((d, idx) => {
                    const x = 35 + idx * step;
                    const y = useCoilScale
                      ? 110 - (d.inboundCoils / maxHourlyCoils) * 90
                      : 110 - (d.inbound / maxHourlyKg) * 90;
                    return `${x},${y}`;
                  })
                  .join(" ");

                const dispensedPoints = hourlyActivityData
                  .map((d, idx) => {
                    const x = 35 + idx * step;
                    const y = useCoilScale
                      ? 110 - (d.dispensedCoils / maxHourlyCoils) * 90
                      : 110 - (d.dispensed / maxHourlyKg) * 90;
                    return `${x},${y}`;
                  })
                  .join(" ");

                return (
                  <>
                    <polyline
                      fill="none"
                      stroke="#0284c7"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={inboundPoints}
                    />
                    <polyline
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={dispensedPoints}
                    />
                  </>
                );
              })()}

              {/* Points & Labels for Hourly Data */}
              {hourlyActivityData.map((d, idx) => {
                const step = 540 / (hourlyActivityData.length - 1 || 1);
                const x = 35 + idx * step;
                const useCoilScale =
                  totalSmInboundWeightKg === 0 &&
                  totalDispensedWeightKg === 0 &&
                  (smInboundRecords.length > 0 || machineDispensingRecords.length > 0);

                const yInbound = useCoilScale
                  ? 110 - (d.inboundCoils / maxHourlyCoils) * 90
                  : 110 - (d.inbound / maxHourlyKg) * 90;
                const yDispensed = useCoilScale
                  ? 110 - (d.dispensedCoils / maxHourlyCoils) * 90
                  : 110 - (d.dispensed / maxHourlyKg) * 90;

                const hasInbound = d.inbound > 0 || d.inboundCoils > 0;
                const hasDispensed = d.dispensed > 0 || d.dispensedCoils > 0;

                return (
                  <g key={d.hourLabel}>
                    {/* Inbound Point */}
                    <circle cx={x} cy={yInbound} r={hasInbound ? "5.5" : "3.5"} fill="#0284c7" />
                    {hasInbound && (
                      <text
                        x={x}
                        y={yInbound - 8}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="bold"
                        fill="#0284c7"
                        className="font-mono"
                      >
                        {d.inbound > 0
                          ? `${d.inbound >= 1000 ? `${(d.inbound / 1000).toFixed(1)}k` : d.inbound}`
                          : `${d.inboundCoils} แถบ`}
                      </text>
                    )}

                    {/* Dispensed Point */}
                    <circle cx={x} cy={yDispensed} r={hasDispensed ? "5.5" : "3.5"} fill="#f59e0b" />
                    {hasDispensed && (
                      <text
                        x={x}
                        y={yDispensed - 8}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="bold"
                        fill="#d97706"
                        className="font-mono"
                      >
                        {d.dispensed > 0
                          ? `${d.dispensed >= 1000 ? `${(d.dispensed / 1000).toFixed(1)}k` : d.dispensed}`
                          : `${d.dispensedCoils} แถบ`}
                      </text>
                    )}

                    {/* Hour Label */}
                    <text x={x} y="128" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#64748b" className="font-mono">
                      {d.hourLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>
      </div>

      {/* =========================================================================
          SECTION 1: รายงานการรับเข้าจากเครื่องจักร SM01 - SM04 (Table)
          ========================================================================= */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-[4px] bg-[#edf7fb] dark:bg-[#0d223f] text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
              <Layers size={14} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[12.5px] sm:text-[13px] font-bold text-[#1d2d3e] dark:text-white flex items-center flex-wrap gap-1.5">
                <span className="sm:hidden">{isThai ? "1. ตารางรับเข้าคลัง" : "1. Inbound Table"}</span>
                <span className="hidden sm:inline">
                  {isThai
                    ? "ส่วนที่ 1: รายงานการรับเข้าคลังทั้งหมด (เครื่องจักร SM01-SM04 & รับเข้าภายนอก)"
                    : "Section 1: Total Warehouse Inbound Report (SM01-04 & External)"}
                </span>
                <span className="font-mono text-[11.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8] tabular-nums">
                  ({smInboundRecords.length} {isThai ? "รายการ" : "records"})
                </span>
              </h3>
              <p className="hidden sm:block text-[11px] text-[#6a6d70] dark:text-slate-400">
                {isThai
                  ? "ตารางสรุปรายการวัตถุดิบเหล็กสลิตที่รับเข้าจากเครื่องจักร SM01 - SM04 และการรับเข้าภายนอกในกะและวันที่เลือก"
                  : "Summary of raw materials received from SM01-04 machines and external purchases"}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right font-mono text-[11.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8] tabular-nums whitespace-nowrap">
            {isThai ? "น้ำหนักรวมรับเข้า: " : "Total Inbound: "}
            <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
              {totalSmInboundWeightKg.toLocaleString()} kg
            </span>{" "}
            <span className="text-[#6a6d70] dark:text-slate-400">({(totalSmInboundWeightKg / 1000).toFixed(3)} TON)</span>
          </div>
        </div>

        {(() => {
          const totalSmRecords = smInboundRecords.length;
          const totalSmPages = Math.max(1, Math.ceil(totalSmRecords / smInboundPageSize));
          const currentSmPage = Math.min(Math.max(1, smInboundPage), totalSmPages);
          const smStartIndex = (currentSmPage - 1) * smInboundPageSize;
          const smEndIndex = Math.min(smStartIndex + smInboundPageSize, totalSmRecords);
          const paginatedSmInboundRecords = smInboundRecords.slice(smStartIndex, smEndIndex);

          return (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300 whitespace-nowrap">
                      <th className="!px-2.5 !py-2 !text-center w-10">#</th>
                      <th className="!px-2.5 !py-2 !text-center">{isThai ? "เวลา" : "Time"}</th>
                      <th className="!px-2.5 !py-2 !text-left">{isThai ? "เลขที่ Batch" : "Batch Barcode"}</th>
                      <th className="!px-2.5 !py-2 !text-center">{isThai ? "เครื่องจักร" : "Machine"}</th>
                      <th className="!px-2.5 !py-2 !text-center">{isThai ? "เกรด (Grade)" : "Grade"}</th>
                      <th className="!px-2.5 !py-2 !text-center">{isThai ? "ความหนา" : "Thickness"}</th>
                      <th className="!px-2.5 !py-2 !text-center">{isThai ? "ความกว้าง" : "Width"}</th>
                      <th className="!px-2.5 !py-2 !text-right">{isThai ? "น้ำหนัก (kg)" : "Weight (kg)"}</th>
                      <th className="!px-2.5 !py-2 !text-center">{isThai ? "ผู้บันทึก" : "Recorded By"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                    {totalSmRecords === 0 ? (
                      <tr>
                        <td colSpan={9} className="!px-4 !py-6 !text-center text-[#6a6d70] dark:text-slate-400 text-[12px] font-medium">
                          {isThai
                            ? `ไม่พบข้อมูลการรับเข้าจากเครื่องจักร SM01 - SM04 ในวันที่ ${selectedDate} (${
                                selectedShift === "day" ? "กะเช้า" : "กะดึก"
                              })`
                            : "No SM01-SM04 inbound data found for selected date and shift."}
                        </td>
                      </tr>
                    ) : (
                      paginatedSmInboundRecords.map((r, pIdx) => {
                        const globalIdx = smStartIndex + pIdx + 1;
                        return (
                          <tr
                            key={r.id || r.batch + pIdx}
                            className="hover:bg-[#f5faff] dark:hover:bg-[#152544] transition-colors whitespace-nowrap"
                          >
                            <td className="!px-2.5 !py-2 !text-center font-mono text-[11.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">{globalIdx}</td>
                            <td className="!px-2.5 !py-2 !text-center font-mono font-semibold text-[#32363a] dark:text-slate-300 tabular-nums">
                              {formatTimeDisplay(r.scanTimestamp)}
                            </td>
                            <td className="!px-2.5 !py-2 !text-left font-mono font-bold text-[#087eaf] dark:text-[#38bdf8]">{r.batch}</td>
                            <td className="!px-2.5 !py-2 !text-center">
                              {r.machine === "EXTERNAL" || r.inboundType === "external" ? (
                                <span className="px-1.5 py-0.5 rounded-[3px] text-[11px] font-bold font-mono bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 inline-flex items-center gap-1">
                                  <Truck size={11} />
                                  <span>{isThai ? "รับเข้าภายนอก" : "EXTERNAL"}</span>
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded-[3px] text-[11px] font-bold font-mono bg-[#edf7fb] dark:bg-[#0d2442] text-[#075985] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                                  {r.machine || "SM01"}
                                </span>
                              )}
                            </td>
                            <td className="!px-2.5 !py-2 !text-center font-mono font-semibold text-[#1d2d3e] dark:text-slate-200">
                              {r.grade || "SS400"}
                            </td>
                            <td className="!px-2.5 !py-2 !text-center font-mono text-[#4a5568] dark:text-slate-300 tabular-nums">
                              {formatDimension2Decimals(r.certThickness, "2.50 mm")}
                            </td>
                            <td className="!px-2.5 !py-2 !text-center font-mono text-[#4a5568] dark:text-slate-300 tabular-nums">
                              {formatDimension2Decimals(r.width, "100.00 mm")}
                            </td>
                            <td className="!px-2.5 !py-2 !text-right font-mono font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                              {(r.weightKg || 0).toLocaleString()} kg
                            </td>
                            <td className="!px-2.5 !py-2 !text-center text-[#556b82] dark:text-slate-400 text-[11.5px]">
                              {r.conditionText || "Operator SM"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {totalSmRecords > 0 && (
                    <tfoot className="bg-[#f2f5f7] dark:bg-[#0a162b] font-bold border-t border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                      <tr>
                        <td colSpan={7} className="!px-2.5 !py-2 !text-right text-[11.5px] text-[#4a5568] dark:text-slate-300">
                          {isThai ? "ยอดรวมน้ำหนักรับเข้าทั้งหมด (Total Inbound Weight):" : "Total Inbound Weight:"}
                        </td>
                        <td className="!px-2.5 !py-2 !text-right font-mono font-bold text-[12.5px] text-[#087eaf] dark:text-[#38bdf8] tabular-nums">
                          {totalSmInboundWeightKg.toLocaleString()} kg
                        </td>
                        <td className="!px-2.5 !py-2 !text-center font-mono text-[11.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                          ({(totalSmInboundWeightKg / 1000).toFixed(3)} TON)
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Section 1 Pagination Control Bar (SAP Fiori Compact) */}
              {totalSmRecords > 0 && (
                <div className="px-3.5 py-2 bg-[#f7f9fb] dark:bg-[#0d1b33] border-t border-[#d9e0e5] dark:border-[#1e3a5f] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11.5px] font-semibold text-[#4a5568] dark:text-slate-300">
                  {/* Left: Info & Rows per page selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums">
                      {isThai
                        ? `แสดง ${smStartIndex + 1}–${smEndIndex} จาก ${totalSmRecords.toLocaleString()} รายการ`
                        : `Showing ${smStartIndex + 1}–${smEndIndex} of ${totalSmRecords.toLocaleString()}`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[#6a6d70] dark:text-slate-400">{isThai ? "หน้าละ:" : "Per page:"}</span>
                      <select
                        value={smInboundPageSize}
                        onChange={(e) => {
                          setSmInboundPageSize(Number(e.target.value));
                          setSmInboundPage(1);
                        }}
                        className={`${FIORI_CONTROL_INPUT} !h-[28px] !px-2 !text-[11.5px] font-mono cursor-pointer`}
                      >
                        <option value={10}>10</option>
                        <option value={20}>20</option>
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                      </select>
                    </div>
                  </div>

                  {/* Right: Previous / Next & Page indicator */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentSmPage <= 1}
                      onClick={() => setSmInboundPage((p) => Math.max(1, p - 1))}
                      className={FIORI_BTN_COMPACT_SECONDARY}
                    >
                      <ChevronLeft size={13} />
                      <span>{isThai ? "ก่อนหน้า" : "Prev"}</span>
                    </button>

                    <span className="inline-flex h-[28px] items-center px-2.5 rounded-[4px] bg-[#edf7fb] dark:bg-[#0d223f] text-[#075985] dark:text-[#38bdf8] font-mono tabular-nums font-semibold text-[11.5px] border border-[#b9c9d2] dark:border-[#1e3a5f]">
                      {isThai ? `หน้า ${currentSmPage} / ${totalSmPages}` : `${currentSmPage} / ${totalSmPages}`}
                    </span>

                    <button
                      type="button"
                      disabled={currentSmPage >= totalSmPages}
                      onClick={() => setSmInboundPage((p) => Math.min(totalSmPages, p + 1))}
                      className={FIORI_BTN_COMPACT_SECONDARY}
                    >
                      <span>{isThai ? "ถัดไป" : "Next"}</span>
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              )}
            </>
          );
        })()}
      </section>

      {/* =========================================================================
          SECTION 2: รายงานการเบิกจ่ายหน้าเครื่อง (Machine Issuance / Dispensing Report)
          ========================================================================= */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-[4px] bg-amber-50 dark:bg-amber-950/50 text-[#b45309] dark:text-amber-400 border border-amber-200 dark:border-amber-800 shrink-0">
              <Cpu size={14} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[12.5px] sm:text-[13px] font-bold text-[#1d2d3e] dark:text-white flex items-center flex-wrap gap-1.5">
                <span className="sm:hidden">{isThai ? "2. ตารางเบิกจ่ายหน้าเครื่อง" : "2. Dispensing Table"}</span>
                <span className="hidden sm:inline">
                  {isThai
                    ? "ส่วนที่ 2: รายงานการเบิกจ่ายหน้าเครื่อง (Machine Issuance / Dispensing)"
                    : "Section 2: Machine Dispensing Report"}
                </span>
                <span className="font-mono text-[11.5px] font-semibold text-[#b45309] dark:text-amber-400 tabular-nums">
                  ({filteredMachineDispensingRecords.length}
                  {dispensingBuildingFilter !== "all" ? ` / ${machineDispensingRecords.length}` : ""} {isThai ? "รายการ" : "records"})
                </span>
              </h3>
              <p className="hidden sm:block text-[11px] text-[#6a6d70] dark:text-slate-400">
                {isThai
                  ? "ตารางสรุปรายการเบิกจ่ายวัตถุดิบเหล็กสลิตไปหน้าเครื่องจักรผลิต พร้อมระบุอาคารต้นทางที่จ่ายออก"
                  : "Summary of materials dispensed to machine stations with source warehouse building"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Compact Source Building Filter */}
            <div className="flex items-center gap-1.5">
              <Building2 size={13} className="text-[#6a6d70] dark:text-slate-400 shrink-0" />
              <select
                value={dispensingBuildingFilter}
                onChange={(e) => setDispensingBuildingFilter(e.target.value as "all" | OutboundBuildingId)}
                aria-label={isThai ? "กรองตามอาคารต้นทาง" : "Filter by Source Building"}
                className={`${FIORI_CONTROL_INPUT} !h-[28px] !px-2 !text-[11.5px] cursor-pointer`}
              >
                <option value="all">{isThai ? "ทุกอาคาร" : "All Buildings"}</option>
                {dispensingByBuildingSummary.map((b) => (
                  <option key={b.buildingId} value={b.buildingId}>
                    {b.label} ({b.coils})
                  </option>
                ))}
              </select>
            </div>

            <div className="text-left sm:text-right font-mono text-[11.5px] font-semibold text-[#b45309] dark:text-amber-400 tabular-nums whitespace-nowrap">
              {isThai ? "น้ำหนักรวมเบิกจ่าย: " : "Total Dispensed: "}
              <span className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
                {filteredDispensedWeightKg.toLocaleString()} kg
              </span>{" "}
              <span className="text-[#6a6d70] dark:text-slate-400">({(filteredDispensedWeightKg / 1000).toFixed(3)} TON)</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px] border-collapse">
            <thead>
              <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300 whitespace-nowrap">
                <th className="!px-2.5 !py-2 !text-center w-10">#</th>
                <th className="!px-2.5 !py-2 !text-center">{isThai ? "เวลา" : "Time"}</th>
                <th className="!px-2.5 !py-2 !text-center">{isThai ? "เลขที่ใบสั่งเบิก" : "Order No."}</th>
                <th className="!px-2.5 !py-2 !text-left">{isThai ? "เลขที่ Batch" : "Batch Barcode"}</th>
                <th className="!px-2.5 !py-2 !text-center">{isThai ? "ออกจากอาคาร" : "Source Building"}</th>
                <th className="!px-2.5 !py-2 !text-center">{isThai ? "เครื่องจักรปลายทาง" : "Destination Machine"}</th>
                <th className="!px-2.5 !py-2 !text-right">{isThai ? "น้ำหนักที่เบิก (kg)" : "Dispensed Wt (kg)"}</th>
                <th className="!px-2.5 !py-2 !text-center">{isThai ? "สถานะการเบิก" : "Status"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {filteredMachineDispensingRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="!px-4 !py-6 !text-center text-[#6a6d70] dark:text-slate-400 text-[12px] font-medium">
                    {dispensingBuildingFilter !== "all"
                      ? isThai
                        ? `ไม่พบข้อมูลการเบิกจ่ายที่ออกจาก ${getOutboundBuildingLabel(dispensingBuildingFilter, true)} ในกะนี้`
                        : `No machine dispensing data from ${getOutboundBuildingLabel(dispensingBuildingFilter, false)} in this shift.`
                      : isThai
                      ? `ไม่พบข้อมูลการเบิกจ่ายหน้าเครื่อง ในวันที่ ${selectedDate} (${
                          selectedShift === "day" ? "กะเช้า" : "กะดึก"
                        })`
                      : "No machine dispensing data found for selected date and shift."}
                  </td>
                </tr>
              ) : (
                filteredMachineDispensingRecords.map((r, idx) => (
                  <tr
                    key={r.id || r.batch + idx}
                    className="hover:bg-[#f5faff] dark:hover:bg-[#152544] transition-colors whitespace-nowrap"
                  >
                    <td className="!px-2.5 !py-2 !text-center font-mono text-[11.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">{idx + 1}</td>
                    <td className="!px-2.5 !py-2 !text-center font-mono font-semibold text-[#32363a] dark:text-slate-300 tabular-nums">{r.time}</td>
                    <td className="!px-2.5 !py-2 !text-center font-mono font-semibold text-[#b45309] dark:text-amber-400">
                      {r.orderNo !== "-" ? `#${r.orderNo}` : "-"}
                    </td>
                    <td className="!px-2.5 !py-2 !text-left font-mono font-bold text-[#1d2d3e] dark:text-white">{r.batch}</td>
                    <td className="!px-2.5 !py-2 !text-center">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[11px] font-bold border ${
                            r.sourceBuildingId === "UNKNOWN"
                              ? "bg-[#f5f7fa] dark:bg-[#0d1b33] text-[#6a6d70] dark:text-slate-400 border-[#d9e0e5] dark:border-[#1e3a5f]"
                              : "bg-[#edf7fb] dark:bg-[#0d2442] text-[#075985] dark:text-[#38bdf8] border-[#b9c9d2] dark:border-[#1e3a5f]"
                          }`}
                        >
                          <Building2 size={11} className="shrink-0" />
                          <span>{r.sourceBuildingLabel}</span>
                        </span>
                        {r.sourceLocation && (
                          <span className="font-mono text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                            {r.sourceLocation}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="!px-2.5 !py-2 !text-center">
                      <span className="px-1.5 py-0.5 rounded-[3px] text-[11px] font-bold font-mono bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                        {r.destinationMachine}
                      </span>
                    </td>
                    <td className="!px-2.5 !py-2 !text-right font-mono font-bold text-[#1d2d3e] dark:text-white tabular-nums">
                      {r.weightKg.toLocaleString()} kg
                    </td>
                    <td className="!px-2.5 !py-2 !text-center">
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#107e3e] dark:text-emerald-400">
                        <CheckCircle2 size={12} className="shrink-0" />
                        <span>{r.status}</span>
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredMachineDispensingRecords.length > 0 && (
              <tfoot className="bg-[#f2f5f7] dark:bg-[#0a162b] font-bold border-t border-[#d9e0e5] dark:border-[#1e3a5f] whitespace-nowrap">
                <tr>
                  <td colSpan={6} className="!px-2.5 !py-2 !text-right text-[11.5px] text-[#4a5568] dark:text-slate-300">
                    {dispensingBuildingFilter !== "all"
                      ? isThai
                        ? `ยอดรวมเบิกจ่าย (${getOutboundBuildingLabel(dispensingBuildingFilter, true)}):`
                        : `Total Dispensed (${getOutboundBuildingLabel(dispensingBuildingFilter, false)}):`
                      : isThai
                      ? "ยอดรวมน้ำหนักเบิกจ่ายทั้งหมด (Total Dispensed Weight):"
                      : "Total Dispensed Weight:"}
                  </td>
                  <td className="!px-2.5 !py-2 !text-right font-mono font-bold text-[12.5px] text-[#b45309] dark:text-amber-400 tabular-nums">
                    {filteredDispensedWeightKg.toLocaleString()} kg
                  </td>
                  <td className="!px-2.5 !py-2 !text-center font-mono text-[11.5px] text-[#6a6d70] dark:text-slate-400 tabular-nums">
                    ({(filteredDispensedWeightKg / 1000).toFixed(3)} TON)
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
        </>
      ) : reportMode === "monthly" ? (
        /* =========================================================================
           MONTHLY REPORT VIEW (Cumulative Daily & Machine Analytics)
           ========================================================================= */
        <>
          {/* MONTHLY HEADER & FILTER BAR (SAP Fiori) */}
          <div className="p-2.5 sm:p-4 rounded-[4px] bg-white dark:bg-[#111e38] border border-[#d9e2e8] dark:border-[#1e3a5f] shadow-xs flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2 sm:gap-3 overflow-hidden">
            {/* Left: Title & Subtitle */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <div className="flex h-7 w-7 sm:h-[38px] sm:w-[38px] items-center justify-center rounded-[4px] bg-[#edf7fb] dark:bg-[#0d223f] text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
                <Calendar size={16} className="sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[13.5px] sm:text-[18px] font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 sm:truncate">
                  <span className="sm:hidden">{isThai ? "รายงานประจำเดือน" : "Monthly Report"}</span>
                  <span className="hidden sm:inline truncate">
                    {isThai
                      ? "รายงานประจำเดือน (Monthly Cumulative Report)"
                      : "Monthly Cumulative Production & Material Report"}
                  </span>
                </h2>
                <p className="hidden sm:block text-[12px] text-slate-500 dark:text-slate-400 truncate">
                  {isThai
                    ? "สรุปยอดสะสมการรับเข้าวัตถุดิบและเบิกจ่ายหน้าเครื่องรายวัน รายเครื่องจักร และสัดส่วนรวมตลอดทั้งเดือน"
                    : "Monthly Cumulative Inbound, Machine Dispensing & Daily Trend Summary"}
                </p>
              </div>
            </div>

            {/* Right: Monthly Filter Controls (Mobile: compact single row; Desktop: inline with Excel & Print) */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:flex-wrap items-center justify-start lg:justify-end gap-1.5 sm:gap-2.5 w-full lg:w-auto max-w-full shrink-0">
              {/* 1. Month/Year Selector */}
              <div className="flex items-center gap-1.5 min-w-0 sm:shrink-0">
                <label
                  htmlFor="monthly-report-month"
                  className="hidden sm:inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
                >
                  <Calendar size={15} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                  <span>{isThai ? "เดือน/ปี" : "Month"}</span>
                </label>
                <input
                  id="monthly-report-month"
                  type="month"
                  aria-label={isThai ? "เดือน/ปี" : "Month"}
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    setMonthlyLedgerPage(1);
                  }}
                  className={`${FIORI_CONTROL_INPUT} w-full sm:w-auto min-w-0 px-2 sm:px-2.5 !text-[11.5px] sm:!text-[12px] font-mono font-semibold cursor-pointer`}
                />
              </div>

              {/* 2. Shift Filter Segmented Control (All / Day / Night) */}
              <div className={FIORI_SEGMENTED_GROUP}>
                <button
                  type="button"
                  onClick={() => setMonthlyShiftFilter("all")}
                  className={`inline-flex h-full items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 rounded-[3px] !text-[11.5px] sm:!text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    monthlyShiftFilter === "all"
                      ? "bg-[#087eaf] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
                  }`}
                >
                  <Layers size={13} className="hidden sm:inline shrink-0" />
                  <span className="sm:hidden">{isThai ? "ทั้งหมด" : "All"}</span>
                  <span className="hidden sm:inline">{isThai ? "รวมทุกกะ" : "All Shifts"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMonthlyShiftFilter("day")}
                  className={`inline-flex h-full items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 rounded-[3px] !text-[11.5px] sm:!text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    monthlyShiftFilter === "day"
                      ? "bg-[#b45309] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#b45309] dark:hover:text-amber-400"
                  }`}
                >
                  <Sun size={13} className="hidden sm:inline shrink-0" />
                  <span>{isThai ? "กะเช้า" : "Day"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMonthlyShiftFilter("night")}
                  className={`inline-flex h-full items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 rounded-[3px] !text-[11.5px] sm:!text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    monthlyShiftFilter === "night"
                      ? "bg-[#075985] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
                  }`}
                >
                  <Moon size={13} className="hidden sm:inline shrink-0" />
                  <span>{isThai ? "กะดึก" : "Night"}</span>
                </button>
              </div>

              {/* 3. Export Monthly Excel (Desktop only) */}
              <button
                type="button"
                onClick={exportMonthlyToExcel}
                className={`${FIORI_BTN_SUCCESS.replace("inline-flex", "hidden sm:inline-flex")} min-h-[36px]`}
              >
                <FileSpreadsheet size={15} className="shrink-0" />
                <span>{isThai ? "ส่งออก Excel" : "Export Excel"}</span>
              </button>

              {/* 4. Print Report (Desktop only) */}
              <button
                type="button"
                onClick={() => window.print()}
                className={`${FIORI_BTN_SECONDARY.replace("inline-flex", "hidden sm:inline-flex")} min-h-[36px]`}
              >
                <Printer size={15} className="shrink-0" />
                <span>{isThai ? "พิมพ์" : "Print"}</span>
              </button>
            </div>
          </div>

          {/* MONTHLY KPI SUMMARY CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
            {/* Monthly KPI 1: Cumulative Inbound */}
            <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md relative overflow-hidden">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide sm:truncate">
                  <span className="sm:hidden">{isThai ? "รับเข้าสะสม (MTD)" : "Inbound (MTD)"}</span>
                  <span className="hidden sm:inline">
                    {isThai ? "ยอดรับเข้าสะสมทั้งเดือน (MTD)" : "Monthly Inbound Total"}
                  </span>
                </span>
                <div className="p-1 sm:p-2 rounded-md sm:rounded-lg bg-cyan-500/10 text-cyan-500 shrink-0">
                  <TrendingUp size={14} className="sm:w-[18px] sm:h-[18px]" />
                </div>
              </div>
              <div className="mt-1 sm:mt-2 flex items-baseline gap-1 sm:gap-2">
                <span className="text-base sm:text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
                  {monthlyAnalytics.totalInboundKg.toLocaleString()}
                </span>
                <span className="text-[10px] sm:text-xs font-bold text-slate-500">kg</span>
              </div>
              <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-cyan-600 dark:text-cyan-400 font-bold font-mono tabular-nums truncate">
                = {(monthlyAnalytics.totalInboundKg / 1000).toFixed(3)} TON ({monthlyAnalytics.totalInboundCoils}{" "}
                {isThai ? "แถบ" : "coils"})
              </div>
            </div>

            {/* Monthly KPI 2: Cumulative Dispensed */}
            <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md relative overflow-hidden">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide sm:truncate">
                  <span className="sm:hidden">{isThai ? "เบิกจ่ายสะสม (MTD)" : "Dispensed (MTD)"}</span>
                  <span className="hidden sm:inline">
                    {isThai ? "ยอดเบิกจ่ายสะสมทั้งเดือน (MTD)" : "Monthly Dispensed Total"}
                  </span>
                </span>
                <div className="p-1 sm:p-2 rounded-md sm:rounded-lg bg-amber-500/10 text-amber-500 shrink-0">
                  <TrendingDown size={14} className="sm:w-[18px] sm:h-[18px]" />
                </div>
              </div>
              <div className="mt-1 sm:mt-2 flex items-baseline gap-1 sm:gap-2">
                <span className="text-base sm:text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
                  {monthlyAnalytics.totalOutboundKg.toLocaleString()}
                </span>
                <span className="text-[10px] sm:text-xs font-bold text-slate-500">kg</span>
              </div>
              <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-amber-600 dark:text-amber-400 font-bold font-mono tabular-nums truncate">
                = {(monthlyAnalytics.totalOutboundKg / 1000).toFixed(3)} TON ({monthlyAnalytics.totalOutboundCoils}{" "}
                {isThai ? "แถบ" : "coils"})
              </div>
            </div>

            {/* Monthly KPI 3: Net Balance Delta */}
            <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md relative overflow-hidden">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide sm:truncate">
                  <span className="sm:hidden">{isThai ? "ดุลสะสมสุทธิ" : "Net Delta"}</span>
                  <span className="hidden sm:inline">
                    {isThai ? "ดุลสะสมสุทธิรายเดือน" : "Monthly Net Movement Delta"}
                  </span>
                </span>
                <div className="p-1 sm:p-2 rounded-md sm:rounded-lg bg-emerald-500/10 text-emerald-500 shrink-0">
                  <ArrowRightLeft size={14} className="sm:w-[18px] sm:h-[18px]" />
                </div>
              </div>
              <div className="mt-1 sm:mt-2 flex items-baseline gap-1 sm:gap-2">
                <span
                  className={`text-base sm:text-2xl font-black font-mono tabular-nums ${
                    monthlyAnalytics.totalInboundKg - monthlyAnalytics.totalOutboundKg >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {(monthlyAnalytics.totalInboundKg - monthlyAnalytics.totalOutboundKg >= 0 ? "+" : "") +
                    (monthlyAnalytics.totalInboundKg - monthlyAnalytics.totalOutboundKg).toLocaleString()}
                </span>
                <span className="text-[10px] sm:text-xs font-bold text-slate-500">kg</span>
              </div>
              <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-slate-500 font-mono font-medium sm:truncate">
                <span className="sm:hidden">{isThai ? "รับเข้า vs เบิกจ่ายสะสม" : "In vs Out MTD"}</span>
                <span className="hidden sm:inline">
                  {isThai ? "ผลต่างรับเข้าสะสม vs เบิกจ่ายสะสม" : "Cumulative Inbound vs Outbound"}
                </span>
              </div>
            </div>

            {/* Monthly KPI 4: Active Operational Days & Machines */}
            <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md relative overflow-hidden">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide sm:truncate">
                  <span className="sm:hidden">{isThai ? "วันทำงาน / เครื่อง" : "Days / Machines"}</span>
                  <span className="hidden sm:inline">
                    {isThai ? "วันที่มีธุรกรรม / เครื่องจักร" : "Active Days & Machines"}
                  </span>
                </span>
                <div className="p-1 sm:p-2 rounded-md sm:rounded-lg bg-purple-500/10 text-purple-500 shrink-0">
                  <Cpu size={14} className="sm:w-[18px] sm:h-[18px]" />
                </div>
              </div>
              <div className="mt-1 sm:mt-2 flex items-baseline gap-1 sm:gap-2">
                <span className="text-base sm:text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
                  {monthlyAnalytics.activeDaysCount}
                </span>
                <span className="text-[10px] sm:text-xs font-bold text-slate-500">
                  / {monthlyAnalytics.daysInMonth} {isThai ? "วัน" : "days"}
                </span>
              </div>
              <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-purple-600 dark:text-purple-400 font-bold sm:truncate">
                <span className="sm:hidden">
                  {isThai
                    ? `เดินงาน ${monthlyAnalytics.activeMachinesCount} เครื่อง`
                    : `${monthlyAnalytics.activeMachinesCount} Machines`}
                </span>
                <span className="hidden sm:inline">
                  {isThai
                    ? `เครื่องจักรที่เดินงาน ${monthlyAnalytics.activeMachinesCount} เครื่อง`
                    : `${monthlyAnalytics.activeMachinesCount} Active Machines`}
                </span>
              </div>
            </div>
          </div>

          {/* CHART M1: Daily Inbound vs Outbound Trend (Days 1 to End of Month) */}
          <div className="p-3 sm:p-5 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md space-y-2.5 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 border-b pb-2 sm:pb-3 border-slate-200 dark:border-[#1e3a5f]">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Activity size={14} className="text-cyan-500 shrink-0 sm:w-[18px] sm:h-[18px]" />
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  <span className="sm:hidden">
                    {isThai
                      ? `1. แนวโน้มรายวัน (วันที่ 1–${monthlyAnalytics.daysInMonth})`
                      : `1. Daily Trend (Day 1–${monthlyAnalytics.daysInMonth})`}
                  </span>
                  <span className="hidden sm:inline">
                    {isThai
                      ? `1. กราฟแนวโน้มรับเข้า-จ่ายออกรายวัน ตลอดทั้งเดือน (วันที่ 1 - ${monthlyAnalytics.daysInMonth})`
                      : `1. Daily Inbound vs Outbound Trend (Day 1 - ${monthlyAnalytics.daysInMonth})`}
                  </span>
                </h3>
              </div>

              <div className="flex items-center gap-3 sm:gap-4 text-[10.5px] sm:text-xs font-bold">
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-xs bg-sky-500 inline-block" />
                  <span className="sm:hidden">{isThai ? "รับเข้า" : "Inbound"}</span>
                  <span className="hidden sm:inline">{isThai ? "รับเข้าคลัง (Inbound)" : "Inbound"}</span>
                </div>
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-xs bg-amber-500 inline-block" />
                  <span className="sm:hidden">{isThai ? "เบิกจ่าย" : "Outbound"}</span>
                  <span className="hidden sm:inline">{isThai ? "เบิกจ่ายหน้าเครื่อง (Outbound)" : "Outbound"}</span>
                </div>
              </div>
            </div>

            <div className="h-52 sm:h-64 w-full pt-2 overflow-x-auto">
              <div className="min-w-[680px] sm:min-w-[760px] h-full">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 920 220" preserveAspectRatio="none">
                  {/* Horizontal Grid Lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                    const y = 180 - ratio * 150;
                    const val = Math.round(monthlyAnalytics.maxDailyBarKg * ratio);
                    return (
                      <g key={idx}>
                        <line
                          x1="48"
                          y1={y}
                          x2="905"
                          y2={y}
                          stroke="rgba(148, 163, 184, 0.15)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x="42"
                          y={y + 4}
                          textAnchor="end"
                          fontSize="9"
                          fill="#94a3b8"
                          className="font-mono"
                        >
                          {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                        </text>
                      </g>
                    );
                  })}

                  {/* Daily Grouped Bars (1..daysInMonth) */}
                  {monthlyAnalytics.dailySeries.map((d, idx) => {
                    const groupWidth = 850 / monthlyAnalytics.daysInMonth;
                    const xCenter = 55 + idx * groupWidth + groupWidth / 2;
                    const barWidth = Math.max(4, Math.min(10, groupWidth * 0.36));

                    const inH = (d.inboundTotalKg / monthlyAnalytics.maxDailyBarKg) * 150;
                    const outH = (d.outboundTotalKg / monthlyAnalytics.maxDailyBarKg) * 150;

                    const xIn = xCenter - barWidth - 1;
                    const yIn = 180 - inH;
                    const xOut = xCenter + 1;
                    const yOut = 180 - outH;

                    return (
                      <g key={d.dateStr} className="group cursor-pointer">
                        <title>
                          {`${d.dateStr}\nรับเข้า: ${d.inboundTotalKg.toLocaleString()} kg (${d.inboundCoils} แถบ)\nเบิกจ่าย: ${d.outboundTotalKg.toLocaleString()} kg (${d.outboundCoils} แถบ)\nสะสมรับเข้า (MTD): ${d.cumulativeInboundKg.toLocaleString()} kg\nสะสมเบิกจ่าย (MTD): ${d.cumulativeOutboundKg.toLocaleString()} kg`}
                        </title>

                        {/* Inbound Bar */}
                        <rect
                          x={xIn}
                          y={yIn}
                          width={barWidth}
                          height={Math.max(2, inH)}
                          rx="2"
                          fill="#0284c7"
                          className="transition-all duration-200 group-hover:opacity-80"
                        />

                        {/* Outbound Bar */}
                        <rect
                          x={xOut}
                          y={yOut}
                          width={barWidth}
                          height={Math.max(2, outH)}
                          rx="2"
                          fill="#f59e0b"
                          className="transition-all duration-200 group-hover:opacity-80"
                        />

                        {/* Value label above active bars */}
                        {(d.inboundTotalKg > 0 || d.outboundTotalKg > 0) && (
                          <text
                            x={xCenter}
                            y={Math.min(yIn, yOut) - 5}
                            textAnchor="middle"
                            fontSize="8"
                            fontWeight="bold"
                            fill="#38bdf8"
                            className="font-mono"
                          >
                            {((d.inboundTotalKg + d.outboundTotalKg) / 1000).toFixed(1)}T
                          </text>
                        )}

                        {/* Day Number Label */}
                        <text
                          x={xCenter}
                          y="198"
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight={d.hasActivity ? "bold" : "normal"}
                          fill={d.hasActivity ? "#38bdf8" : "#64748b"}
                          className="font-mono"
                        >
                          {String(d.dayNumber).padStart(2, "0")}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>

          {/* ROW 2: Monthly Machine Cumulative Charts & Monthly Inbound-Outbound Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-6">
            {/* Chart M2: Monthly SM Machine Inbound Cumulative */}
            <div className="p-3 sm:p-5 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md space-y-2.5 sm:space-y-4">
              <div className="flex items-center justify-between border-b pb-2 sm:pb-3 border-slate-200 dark:border-[#1e3a5f]">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <BarChart3 size={14} className="text-cyan-500 shrink-0 sm:w-[18px] sm:h-[18px]" />
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    <span className="sm:hidden">{isThai ? "2. รับเข้าสะสมรายเครื่อง" : "2. Inbound by Machine"}</span>
                    <span className="hidden sm:inline">
                      {isThai
                        ? "2. ยอดสะสมรับเข้าแยกตามเครื่องจักร (SM)"
                        : "2. Monthly Cumulative Inbound by Machine"}
                    </span>
                  </h3>
                </div>
              </div>

              <div className="h-44 sm:h-52 w-full pt-2">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 420 190" preserveAspectRatio="none">
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                    const y = 150 - ratio * 120;
                    const val = Math.round(monthlyAnalytics.maxSmMonthlyKg * ratio);
                    return (
                      <g key={idx}>
                        <line
                          x1="42"
                          y1={y}
                          x2="405"
                          y2={y}
                          stroke="rgba(148, 163, 184, 0.15)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x="36"
                          y={y + 4}
                          textAnchor="end"
                          fontSize="9"
                          fill="#94a3b8"
                          className="font-mono"
                        >
                          {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                        </text>
                      </g>
                    );
                  })}

                  {monthlyAnalytics.smMachineList.map((d, idx) => {
                    const groupWidth = 355 / (monthlyAnalytics.smMachineList.length || 1);
                    const xCenter = 48 + idx * groupWidth + groupWidth / 2;
                    const barWidth = Math.min(30, groupWidth * 0.55);
                    const barHeight = (d.totalKg / monthlyAnalytics.maxSmMonthlyKg) * 120;
                    const xBar = xCenter - barWidth / 2;
                    const yBar = 150 - barHeight;

                    return (
                      <g key={d.machine}>
                        <rect
                          x={xBar}
                          y={yBar}
                          width={barWidth}
                          height={Math.max(3, barHeight)}
                          rx="4"
                          fill="#0284c7"
                        />
                        {d.totalKg > 0 && (
                          <text
                            x={xCenter}
                            y={yBar - 6}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="bold"
                            fill="#0284c7"
                            className="font-mono"
                          >
                            {(d.totalKg / 1000).toFixed(1)}T
                          </text>
                        )}
                        <text
                          x={xCenter}
                          y="172"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="bold"
                          fill="#64748b"
                          className="font-mono"
                        >
                          {d.machine}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="space-y-1 sm:space-y-1.5 pt-1 border-t border-slate-200 dark:border-[#1e3a5f]">
                {monthlyAnalytics.smMachineList.map((m) => (
                  <div
                    key={m.machine}
                    className="flex items-center justify-between text-[11px] sm:text-xs font-mono py-1 px-2 rounded-lg bg-slate-50 dark:bg-[#0c1930]"
                  >
                    <span className="font-bold text-cyan-600 dark:text-cyan-400">{m.machine}</span>
                    <span className="text-slate-700 dark:text-slate-300 font-bold tabular-nums">
                      {m.totalKg.toLocaleString()} kg ({m.coils} {isThai ? "แถบ" : "coils"})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Chart M3: Monthly Production Machine Dispensing Cumulative */}
            <div className="p-3 sm:p-5 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md space-y-2.5 sm:space-y-4">
              <div className="flex items-center justify-between border-b pb-2 sm:pb-3 border-slate-200 dark:border-[#1e3a5f]">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <BarChart3 size={14} className="text-amber-500 shrink-0 sm:w-[18px] sm:h-[18px]" />
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    <span className="sm:hidden">{isThai ? "3. เบิกจ่ายสะสมรายเครื่อง" : "3. Dispensing by Machine"}</span>
                    <span className="hidden sm:inline">
                      {isThai
                        ? "3. ยอดสะสมเบิกจ่ายแยกตามเครื่องจักรผลิต"
                        : "3. Monthly Cumulative Dispensing by Machine"}
                    </span>
                  </h3>
                </div>
              </div>

              <div className="h-44 sm:h-52 w-full pt-2">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 420 190" preserveAspectRatio="none">
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                    const y = 150 - ratio * 120;
                    const val = Math.round(monthlyAnalytics.maxDispensingMonthlyKg * ratio);
                    return (
                      <g key={idx}>
                        <line
                          x1="42"
                          y1={y}
                          x2="405"
                          y2={y}
                          stroke="rgba(148, 163, 184, 0.15)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x="36"
                          y={y + 4}
                          textAnchor="end"
                          fontSize="9"
                          fill="#94a3b8"
                          className="font-mono"
                        >
                          {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                        </text>
                      </g>
                    );
                  })}

                  {monthlyAnalytics.dispensingMachineList.map((d, idx) => {
                    const groupWidth = 355 / (monthlyAnalytics.dispensingMachineList.length || 1);
                    const xCenter = 48 + idx * groupWidth + groupWidth / 2;
                    const barWidth = Math.min(30, groupWidth * 0.55);
                    const barHeight = (d.totalKg / monthlyAnalytics.maxDispensingMonthlyKg) * 120;
                    const xBar = xCenter - barWidth / 2;
                    const yBar = 150 - barHeight;

                    return (
                      <g key={d.machine}>
                        <rect
                          x={xBar}
                          y={yBar}
                          width={barWidth}
                          height={Math.max(3, barHeight)}
                          rx="4"
                          fill="#f59e0b"
                        />
                        {d.totalKg > 0 && (
                          <text
                            x={xCenter}
                            y={yBar - 6}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="bold"
                            fill="#f59e0b"
                            className="font-mono"
                          >
                            {(d.totalKg / 1000).toFixed(1)}T
                          </text>
                        )}
                        <text
                          x={xCenter}
                          y="172"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="bold"
                          fill="#64748b"
                          className="font-mono"
                        >
                          {d.machine}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="space-y-1 sm:space-y-1.5 pt-1 border-t border-slate-200 dark:border-[#1e3a5f]">
                {monthlyAnalytics.dispensingMachineList.map((m) => (
                  <div
                    key={m.machine}
                    className="flex items-center justify-between text-[11px] sm:text-xs font-mono py-1 px-2 rounded-lg bg-slate-50 dark:bg-[#0c1930]"
                  >
                    <span className="font-bold text-amber-600 dark:text-amber-400">{m.machine}</span>
                    <span className="text-slate-700 dark:text-slate-300 font-bold tabular-nums">
                      {m.totalKg.toLocaleString()} kg ({m.coils} {isThai ? "แถบ" : "coils"})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Chart M4: Monthly Inbound-Outbound Distribution Donut */}
            <div className="p-3 sm:p-5 rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md space-y-2.5 sm:space-y-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 border-b pb-2 sm:pb-3 border-slate-200 dark:border-[#1e3a5f]">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <PieChartIcon size={14} className="text-purple-500 shrink-0 sm:w-[18px] sm:h-[18px]" />
                  <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white sm:truncate">
                    <span className="sm:hidden">{isThai ? "4. สัดส่วนรับเข้า-จ่ายออก" : "4. In-Out Share"}</span>
                    <span className="hidden sm:inline">
                      {isThai
                        ? "4. สัดส่วนการรับเข้า-จ่ายออกรวมทั้งเดือน"
                        : "4. Monthly Inbound-Outbound Distribution"}
                    </span>
                  </h3>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded-xl bg-cyan-50/70 dark:bg-[#0c1930] border border-cyan-200/80 dark:border-cyan-900/50">
                  <div className="text-[10px] font-bold text-cyan-700 dark:text-cyan-400 flex items-center justify-between">
                    <span>{isThai ? "รับเข้าสะสม" : "Inbound"}</span>
                    <span className="font-mono">{monthlyAnalytics.inboundPercent}%</span>
                  </div>
                  <div className="font-mono font-black text-slate-900 dark:text-white text-xs sm:text-sm mt-0.5 tabular-nums">
                    {monthlyAnalytics.totalInboundKg.toLocaleString()}{" "}
                    <span className="text-[10px] font-normal text-slate-500">kg</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {(monthlyAnalytics.totalInboundKg / 1000).toFixed(2)} TON ({monthlyAnalytics.totalInboundCoils}{" "}
                    {isThai ? "แถบ" : "coils"})
                  </div>
                </div>

                <div className="p-2 rounded-xl bg-amber-50/70 dark:bg-[#0c1930] border border-amber-200/80 dark:border-amber-900/50">
                  <div className="text-[10px] font-bold text-amber-700 dark:text-amber-400 flex items-center justify-between">
                    <span>{isThai ? "จ่ายออกสะสม" : "Outbound"}</span>
                    <span className="font-mono">{monthlyAnalytics.outboundPercent}%</span>
                  </div>
                  <div className="font-mono font-black text-slate-900 dark:text-white text-xs sm:text-sm mt-0.5 tabular-nums">
                    {monthlyAnalytics.totalOutboundKg.toLocaleString()}{" "}
                    <span className="text-[10px] font-normal text-slate-500">kg</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {(monthlyAnalytics.totalOutboundKg / 1000).toFixed(2)} TON ({monthlyAnalytics.totalOutboundCoils}{" "}
                    {isThai ? "แถบ" : "coils"})
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center my-auto space-y-2.5 sm:space-y-3">
                <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                    {monthlyAnalytics.grandTotalKg === 0 && monthlyAnalytics.grandTotalCoils === 0 ? (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        fill="transparent"
                        stroke="rgba(148, 163, 184, 0.2)"
                        strokeWidth="18"
                      />
                    ) : (
                      (() => {
                        let accumulatedPercent = 0;
                        return monthlyAnalytics.monthlyDistribution.map((item) => {
                          const strokeDasharray = `${item.percentage} ${100 - item.percentage}`;
                          const strokeDashoffset = -accumulatedPercent;
                          accumulatedPercent += item.percentage;
                          return (
                            <circle
                              key={item.key}
                              cx="50"
                              cy="50"
                              r="38"
                              fill="transparent"
                              stroke={item.color}
                              strokeWidth="18"
                              strokeDasharray={strokeDasharray}
                              strokeDashoffset={strokeDashoffset}
                              pathLength="100"
                              className="transition-all duration-500 hover:opacity-80 cursor-pointer"
                            />
                          );
                        });
                      })()
                    )}
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                    <span className="text-[9px] font-bold text-slate-400 uppercase">
                      {isThai ? "ยอดรวมทั้งเดือน" : "Monthly Total"}
                    </span>
                    <span className="text-xs sm:text-sm font-black font-mono text-slate-900 dark:text-white leading-tight mt-0.5">
                      {(monthlyAnalytics.grandTotalKg / 1000).toFixed(1)} T
                    </span>
                    <span className="text-[9px] font-bold text-slate-400 mt-0.5">
                      ({monthlyAnalytics.grandTotalCoils} {isThai ? "แถบ" : "coils"})
                    </span>
                  </div>
                </div>

                <div className="w-full space-y-1.5">
                  {monthlyAnalytics.monthlyDistribution.map((item) => (
                    <div
                      key={item.key}
                      className="p-2 rounded-xl bg-slate-50/90 dark:bg-[#0c1930] border border-slate-200/80 dark:border-[#1e3a5f] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="font-extrabold text-slate-800 dark:text-slate-100 text-[11px] sm:text-xs">
                            {isThai ? item.labelTh : item.labelEn}
                          </span>
                        </div>
                        <span className="font-mono font-black text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs">
                          {item.percentage}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono pl-4 pt-0.5 border-t border-slate-200/60 dark:border-[#1e3a5f]/60 text-slate-500 dark:text-slate-400">
                        <span className="flex items-center justify-between pr-1">
                          <span className="text-amber-600 dark:text-amber-400 font-sans font-semibold">
                            {isThai ? "กะเช้า:" : "Day:"}
                          </span>
                          <span className="font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                            {item.dayKg.toLocaleString()} kg ({item.dayCoils})
                          </span>
                        </span>
                        <span className="flex items-center justify-between pl-1 border-l border-slate-200 dark:border-[#1e3a5f]">
                          <span className="text-indigo-600 dark:text-indigo-400 font-sans font-semibold">
                            {isThai ? "กะดึก:" : "Night:"}
                          </span>
                          <span className="font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                            {item.nightKg.toLocaleString()} kg ({item.nightCoils})
                          </span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* MONTHLY CUMULATIVE DAILY LEDGER TABLE (MTD) */}
          <section className="rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md overflow-hidden">
            <div className="p-2.5 sm:p-5 bg-slate-50 dark:bg-[#0d1b33] border-b border-slate-200 dark:border-[#1e3a5f] flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 shrink-0">
                  <Layers size={14} className="sm:w-5 sm:h-5" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="sm:hidden">
                      {isThai ? `ตารางสรุปรายวัน (${selectedMonth})` : `Daily Ledger (${selectedMonth})`}
                    </span>
                    <span className="hidden sm:inline">
                      {isThai
                        ? `ตารางสรุปยอดสะสมรายวันประจำเดือน ${selectedMonth} (Daily Cumulative MTD)`
                        : `Monthly Daily Cumulative Ledger (${selectedMonth})`}
                    </span>
                  </h3>
                  <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isThai
                      ? "แสดงข้อมูลการรับเข้าและเบิกจ่ายสะสมรายวัน แยกกะเช้า-กะดึก พร้อมยอดสะสมต่อเนื่อง (Running Total MTD)"
                      : "Daily inbound and dispensing breakdown by shift with Month-to-Date running totals"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="text-slate-600 dark:text-slate-300 font-semibold whitespace-nowrap">
                    {isThai ? "แสดงหน้าละ:" : "Rows:"}
                  </span>
                  <select
                    value={monthlyLedgerPageSize}
                    onChange={(e) => {
                      setMonthlyLedgerPageSize(Number(e.target.value));
                      setMonthlyLedgerPage(1);
                    }}
                    className={`${FIORI_CONTROL_INPUT} !h-[34px] px-2.5 !text-[13px] font-mono cursor-pointer`}
                  >
                    <option value={7} className="bg-white dark:bg-[#111e38]">
                      7 {isThai ? "วัน" : "days"}
                    </option>
                    <option value={10} className="bg-white dark:bg-[#111e38]">
                      10 {isThai ? "วัน" : "days"}
                    </option>
                    <option value={15} className="bg-white dark:bg-[#111e38]">
                      15 {isThai ? "วัน" : "days"}
                    </option>
                    <option value={31} className="bg-white dark:bg-[#111e38]">
                      31 {isThai ? "วัน" : "days"}
                    </option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowOnlyActiveDays((prev) => !prev);
                    setMonthlyLedgerPage(1);
                  }}
                  className={showOnlyActiveDays ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY}
                >
                  {showOnlyActiveDays
                    ? isThai
                      ? "แสดงครบทุกวันในเดือน (1-31)"
                      : "Show All Days"
                    : isThai
                    ? "แสดงเฉพาะวันที่มีรายการ"
                    : "Active Days Only"}
                </button>
              </div>
            </div>

            {(() => {
              const filteredRows = showOnlyActiveDays
                ? monthlyAnalytics.dailySeries.filter((d) => d.hasActivity)
                : monthlyAnalytics.dailySeries;

              const totalRows = filteredRows.length;
              const totalPages = Math.max(1, Math.ceil(totalRows / monthlyLedgerPageSize));
              const safeCurrentPage = Math.min(Math.max(1, monthlyLedgerPage), totalPages);
              const startIndex = (safeCurrentPage - 1) * monthlyLedgerPageSize;
              const paginatedRows = filteredRows.slice(
                startIndex,
                startIndex + monthlyLedgerPageSize
              );

              return (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[10.5px] sm:text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-[#0c1930] text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-[#1e3a5f] whitespace-nowrap">
                          <th className="!p-1.5 sm:!p-3 !text-left">{isThai ? "วันที่" : "Date"}</th>
                          <th className="!p-1.5 sm:!p-3 !text-right">{isThai ? "รับเข้า กะเช้า (kg)" : "Inbound Day"}</th>
                          <th className="!p-1.5 sm:!p-3 !text-right">{isThai ? "รับเข้า กะดึก (kg)" : "Inbound Night"}</th>
                          <th className="!p-1.5 sm:!p-3 !text-right !text-cyan-600 dark:!text-cyan-400">
                            {isThai ? "รวมรับเข้าวันนั้น (kg)" : "Daily Inbound"}
                          </th>
                          <th className="!p-1.5 sm:!p-3 !text-right">{isThai ? "เบิกจ่าย กะเช้า (kg)" : "Disp. Day"}</th>
                          <th className="!p-1.5 sm:!p-3 !text-right">{isThai ? "เบิกจ่าย กะดึก (kg)" : "Disp. Night"}</th>
                          <th className="!p-1.5 sm:!p-3 !text-right !text-amber-600 dark:!text-amber-400">
                            {isThai ? "รวมเบิกจ่ายวันนั้น (kg)" : "Daily Dispensed"}
                          </th>
                          <th className="!p-1.5 sm:!p-3 !text-right bg-cyan-50/50 dark:bg-cyan-950/20">
                            {isThai ? "สะสมรับเข้า MTD (kg)" : "Cum. Inbound (MTD)"}
                          </th>
                          <th className="!p-1.5 sm:!p-3 !text-right bg-amber-50/50 dark:bg-amber-950/20">
                            {isThai ? "สะสมเบิกจ่าย MTD (kg)" : "Cum. Outbound (MTD)"}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1e3a5f]">
                        {paginatedRows.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="!p-5 sm:!p-8 !text-center text-slate-400 text-[11px] sm:text-xs font-medium">
                              {isThai
                                ? `ยังไม่มีรายการเคลื่อนไหวในเดือน ${selectedMonth}`
                                : `No activity found for ${selectedMonth}`}
                            </td>
                          </tr>
                        ) : (
                          paginatedRows.map((d) => (
                            <tr
                              key={d.dateStr}
                              className={`transition-colors whitespace-nowrap ${
                                d.hasActivity
                                  ? "hover:bg-cyan-50/40 dark:hover:bg-cyan-950/20"
                                  : "opacity-60 hover:opacity-100"
                              }`}
                            >
                              <td className="!p-1.5 sm:!p-3 !text-left font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                {d.dateStr}
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {d.inboundDayKg.toLocaleString()}
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {d.inboundNightKg.toLocaleString()}
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-cyan-600 dark:text-cyan-400">
                                {d.inboundTotalKg.toLocaleString()} ({d.inboundCoils})
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {d.outboundDayKg.toLocaleString()}
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {d.outboundNightKg.toLocaleString()}
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-amber-600 dark:text-amber-400">
                                {d.outboundTotalKg.toLocaleString()} ({d.outboundCoils})
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-bold bg-cyan-50/30 dark:bg-cyan-950/10 text-slate-900 dark:text-white">
                                {d.cumulativeInboundKg.toLocaleString()}
                              </td>
                              <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-bold bg-amber-50/30 dark:bg-amber-950/10 text-slate-900 dark:text-white">
                                {d.cumulativeOutboundKg.toLocaleString()}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot className="bg-slate-100 dark:bg-[#0c1930] font-bold border-t-2 border-slate-300 dark:border-[#1e3a5f] whitespace-nowrap">
                        <tr>
                          <td className="!p-1.5 sm:!p-3 !text-left uppercase tracking-wider text-slate-700 dark:text-slate-200">
                            {isThai ? "ยอดรวมทั้งเดือน (Total)" : "Monthly Total"}
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {monthlyAnalytics.inboundDayKgTotal.toLocaleString()}
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {monthlyAnalytics.inboundNightKgTotal.toLocaleString()}
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-cyan-600 dark:text-cyan-400">
                            {monthlyAnalytics.totalInboundKg.toLocaleString()} kg ({monthlyAnalytics.totalInboundCoils})
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {monthlyAnalytics.outboundDayKgTotal.toLocaleString()}
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {monthlyAnalytics.outboundNightKgTotal.toLocaleString()}
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-amber-600 dark:text-amber-400">
                            {monthlyAnalytics.totalOutboundKg.toLocaleString()} kg ({monthlyAnalytics.totalOutboundCoils})
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-cyan-700 dark:text-cyan-300">
                            {(monthlyAnalytics.totalInboundKg / 1000).toFixed(3)} TON
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-amber-700 dark:text-amber-300">
                            {(monthlyAnalytics.totalOutboundKg / 1000).toFixed(3)} TON
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Pagination Footer Bar (SAP Fiori) */}
                  <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 bg-[#f5f8fa] dark:bg-[#0d1b33] border-t border-[#d9e2e8] dark:border-[#1e3a5f] flex flex-row items-center justify-between gap-2 sm:gap-3 text-[12px] sm:text-[13px]">
                    <div className="text-slate-600 dark:text-slate-400 font-medium font-mono tabular-nums truncate">
                      {totalRows === 0 ? (
                        isThai ? "ไม่มีข้อมูลแสดงผล" : "Showing 0 of 0 days"
                      ) : (
                        <>
                          <span className="sm:hidden">
                            {`${startIndex + 1}-${Math.min(startIndex + monthlyLedgerPageSize, totalRows)} / ${totalRows} วัน (${safeCurrentPage}/${totalPages})`}
                          </span>
                          <span className="hidden sm:inline">
                            {isThai
                              ? `แสดงวันที่ลำดับ ${startIndex + 1} - ${Math.min(
                                  startIndex + monthlyLedgerPageSize,
                                  totalRows
                                )} จากทั้งหมด ${totalRows} วัน (หน้า ${safeCurrentPage}/${totalPages})`
                              : `Showing ${startIndex + 1} - ${Math.min(
                                  startIndex + monthlyLedgerPageSize,
                                  totalRows
                                )} of ${totalRows} days (Page ${safeCurrentPage}/${totalPages})`}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={safeCurrentPage <= 1}
                        onClick={() => setMonthlyLedgerPage((p) => Math.max(1, p - 1))}
                        className={FIORI_BTN_COMPACT_SECONDARY}
                      >
                        <ChevronLeft size={14} />
                        <span className="hidden sm:inline">{isThai ? "ก่อนหน้า" : "Prev"}</span>
                      </button>

                      <div className="flex items-center gap-1">
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => setMonthlyLedgerPage(pageNum)}
                            className={`inline-flex h-[30px] min-w-[30px] items-center justify-center px-2 rounded-[4px] border font-mono tabular-nums !text-[13px] font-semibold transition-colors cursor-pointer ${
                              pageNum === safeCurrentPage
                                ? "border-[#087eaf] bg-[#087eaf] text-white"
                                : "border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f]"
                            }`}
                          >
                            {pageNum}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={safeCurrentPage >= totalPages}
                        onClick={() => setMonthlyLedgerPage((p) => Math.min(totalPages, p + 1))}
                        className={FIORI_BTN_COMPACT_SECONDARY}
                      >
                        <span className="hidden sm:inline">{isThai ? "ถัดไป" : "Next"}</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </section>
        </>
      ) : (
        /* =========================================================================
           STORAGE SPACE REPORT VIEW (Warehouse Baskets + Machine Staging Area)
           ========================================================================= */
        <>
          {/* HEADER & FILTER BAR FOR STORAGE SPACE REPORT (SAP Fiori) */}
          <div className="p-2.5 sm:p-4 rounded-[4px] bg-white dark:bg-[#111e38] border border-[#d9e2e8] dark:border-[#1e3a5f] shadow-xs flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2 sm:gap-3 overflow-hidden">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <div className="flex h-7 w-7 sm:h-[38px] sm:w-[38px] items-center justify-center rounded-[4px] bg-[#edf7fb] dark:bg-[#0d223f] text-[#087eaf] dark:text-[#38bdf8] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
                <Boxes size={16} className="sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[13.5px] sm:text-[18px] font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 sm:truncate">
                  <span className="sm:hidden">
                    {isThai ? "พื้นที่จัดเก็บเหล็กสลิต" : "Storage Space Report"}
                  </span>
                  <span className="hidden sm:inline truncate">
                    {isThai
                      ? "รายงานพื้นที่จัดเก็บเหล็กสลิต (Slit Steel Storage Space Report)"
                      : "Slit Steel Storage Space Report"}
                  </span>
                </h2>
                <p className="hidden sm:block text-[12px] text-slate-500 dark:text-slate-400 truncate">
                  {isThai
                    ? "สรุปสถานะคลังจัดเก็บตะกร้าเหล็กสลิต (อาคาร H, F, E9, E10, I) และพื้นที่วางวัตถุดิบรอผลิตหน้าเครื่องจักร (TM 1-14 / CF 1, 2, 4, 5)"
                    : "Comprehensive report for Warehouse Basket Storage by Building and Machine Staging Areas"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-start lg:justify-end gap-2 flex-wrap w-full lg:w-auto max-w-full min-w-0 shrink-0">
              {/* Sub-view Switcher: Warehouse vs Machine (SAP Fiori Segmented Control) */}
              <div className={`${FIORI_SEGMENTED_GROUP.replace("inline-flex", "grid grid-cols-2 sm:inline-flex")} w-full sm:w-auto`}>
                <button
                  type="button"
                  onClick={() => setSpaceReportSubTab("warehouse")}
                  className={`inline-flex h-full items-center justify-center gap-1.5 px-2.5 sm:px-[14px] rounded-[3px] !text-[12px] sm:!text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                    spaceReportSubTab === "warehouse"
                      ? "bg-[#087eaf] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
                  }`}
                >
                  <Building2 size={14} className="shrink-0" />
                  <span className="truncate">{isThai ? "คลังตะกร้าอาคาร" : "Warehouse Baskets"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSpaceReportSubTab("machine")}
                  className={`inline-flex h-full items-center justify-center gap-1.5 px-2.5 sm:px-[14px] rounded-[3px] !text-[12px] sm:!text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                    spaceReportSubTab === "machine"
                      ? "bg-[#087eaf] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#152b4f] hover:text-[#075985] dark:hover:text-[#38bdf8]"
                  }`}
                >
                  <Cpu size={14} className="shrink-0" />
                  <span className="truncate">{isThai ? "พื้นที่หน้าเครื่อง" : "Machine Staging"}</span>
                </button>
              </div>

              {/* Export Excel (Desktop only) */}
              <button
                type="button"
                onClick={exportSpaceReportToExcel}
                className={`${FIORI_BTN_SUCCESS.replace("inline-flex", "hidden sm:inline-flex")} min-h-[36px]`}
              >
                <FileSpreadsheet size={15} className="shrink-0" />
                <span>{isThai ? "ส่งออก Excel" : "Export Excel"}</span>
              </button>

              {/* Print (Desktop only) */}
              <button
                type="button"
                onClick={() => window.print()}
                className={`${FIORI_BTN_SECONDARY.replace("inline-flex", "hidden sm:inline-flex")} min-h-[36px]`}
              >
                <Printer size={15} className="shrink-0" />
                <span>{isThai ? "พิมพ์" : "Print"}</span>
              </button>
            </div>
          </div>

          {/* TOP SUMMARY CARDS FOR STORAGE SPACE REPORT (Warehouse: 4 cards / Machine Staging: 3 cards) */}
          {(() => {
            const isMachineTab = spaceReportSubTab === "machine";
            const { tm, cf } = storageSpaceAnalytics.machineGroupSummaries;

            const machineSummaryStats =
              spaceMachineCategoryFilter === "pipe"
                ? tm
                : spaceMachineCategoryFilter === "c_channel"
                ? cf
                : (() => {
                    const totalCapacityMeters = tm.totalCapacityMeters + cf.totalCapacityMeters;
                    const usedMeters = tm.usedMeters + cf.usedMeters;
                    const availableMeters = tm.availableMeters + cf.availableMeters;
                    const usagePercent =
                      totalCapacityMeters > 0 ? Math.round((usedMeters / totalCapacityMeters) * 100) : 0;
                    return {
                      totalCapacityTons: tm.totalCapacityTons + cf.totalCapacityTons,
                      usedTons: tm.usedTons + cf.usedTons,
                      availableTons: tm.availableTons + cf.availableTons,
                      usagePercent,
                    };
                  })();

            const totalMaxCapacityTons = isMachineTab
              ? Number(machineSummaryStats.totalCapacityTons.toFixed(2))
              : filteredSpaceData.spaceCapacitySummary.totalMaxCapacityTons;
            const totalUsedSpaceTons = isMachineTab
              ? Number(machineSummaryStats.usedTons.toFixed(2))
              : filteredSpaceData.spaceCapacitySummary.totalUsedSpaceTons;
            const totalRemainingSpaceTons = isMachineTab
              ? Number(machineSummaryStats.availableTons.toFixed(2))
              : filteredSpaceData.spaceCapacitySummary.totalRemainingSpaceTons;
            const spacePercent = isMachineTab
              ? machineSummaryStats.usagePercent
              : filteredSpaceData.spaceCapacitySummary.spacePercent;

            return (
              <div className="relative overflow-hidden rounded-[4px] bg-gradient-to-r from-slate-900 via-sky-950 to-blue-900 dark:from-[#0b1528] dark:via-[#0f223d] dark:to-[#132b4f] p-3.5 sm:p-5 text-white shadow-xs border border-[#1e3a5f]">
                <div className="absolute -right-12 -bottom-12 opacity-10 pointer-events-none hidden sm:block">
                  <Boxes size={240} />
                </div>

                {!isMachineTab && filteredSpaceData.selectedBuilding && (
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-3 pb-2.5 border-b border-white/15">
                    <div className="flex items-center gap-2 text-[13px] sm:text-[14px] font-semibold text-sky-200">
                      <Building2 size={15} className="text-sky-300 shrink-0" />
                      <span>
                        {isThai
                          ? `กำลังแสดงข้อมูลสรุป: ${filteredSpaceData.selectedBuilding.buildingNameTh}`
                          : `Filtered Summary: ${filteredSpaceData.selectedBuilding.buildingNameEn}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSpaceBuildingFilter("all")}
                      className="inline-flex min-h-[30px] items-center justify-center gap-1.5 rounded-[4px] border border-white/30 bg-white/15 hover:bg-white/25 px-3 py-1 !text-[13px] font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <X size={13} />
                      <span>{isThai ? "แสดงทุกอาคาร" : "Show All Buildings"}</span>
                    </button>
                  </div>
                )}

                {isMachineTab && spaceMachineCategoryFilter !== "all" && (
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-3 pb-2.5 border-b border-white/15">
                    <div className="flex items-center gap-2 text-[13px] sm:text-[14px] font-semibold text-sky-200">
                      <Cpu size={15} className="text-sky-300 shrink-0" />
                      <span>
                        {spaceMachineCategoryFilter === "pipe"
                          ? isThai
                            ? "กำลังแสดงข้อมูลสรุป: เครื่องผลิตท่อ (TM 01 - TM 14)"
                            : "Filtered Summary: Pipe Forming (TM 01 - TM 14)"
                          : isThai
                          ? "กำลังแสดงข้อมูลสรุป: เครื่องผลิตตัวซี (CF 1, 2, 4, 5)"
                          : "Filtered Summary: C-Channel (CF 1, 2, 4, 5)"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSpaceMachineCategoryFilter("all")}
                      className="inline-flex min-h-[30px] items-center justify-center gap-1.5 rounded-[4px] border border-white/30 bg-white/15 hover:bg-white/25 px-3 py-1 !text-[13px] font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <X size={13} />
                      <span>{isThai ? "แสดงทุกกลุ่มเครื่องจักร" : "Show All Machines"}</span>
                    </button>
                  </div>
                )}

                <div
                  className={`relative z-10 grid gap-1.5 sm:gap-3 ${
                    isMachineTab ? "grid-cols-3" : "grid-cols-2 lg:grid-cols-4"
                  }`}
                >
                  {/* 1. พื้นที่จัดเก็บทั้งหมด (ตัน) */}
                  <div className="bg-white/10 backdrop-blur-md rounded-lg sm:rounded-xl p-2.5 sm:p-4 border border-white/15 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-300 text-[10px] sm:text-xs font-semibold truncate">
                          <span className="sm:hidden">{isThai ? "ความจุรวม" : "Total Cap."}</span>
                          <span className="hidden sm:inline">
                            {isThai ? "พื้นที่จัดเก็บทั้งหมด (ตัน)" : "Total Storage Capacity (Tons)"}
                          </span>
                        </span>
                        <span className="text-[10px] font-black font-mono tabular-nums text-cyan-300 bg-cyan-500/20 px-1.5 py-0.2 rounded border border-cyan-400/30 shrink-0">
                          100%
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-base sm:text-xl md:text-2xl font-black text-white tabular-nums leading-tight">
                        {totalMaxCapacityTons.toLocaleString(undefined, {
                          maximumFractionDigits: isMachineTab ? 2 : 3,
                        })}{" "}
                        <span className="text-[10px] sm:text-xs font-normal text-slate-300">
                          {isThai ? "ตัน" : "Tons"}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar with Percentage Label */}
                    <div className="mt-2.5 space-y-1">
                      <div className="flex justify-between text-[9.5px] sm:text-[10px] font-bold text-cyan-300">
                        <span className="sm:hidden">{isThai ? "เต็มพิกัด" : "Full"}</span>
                        <span className="hidden sm:inline">{isThai ? "ความจุรวมเต็มพิกัด" : "Full Capacity"}</span>
                        <span>100%</span>
                      </div>
                      <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                        <div className="h-full bg-cyan-400 rounded-full transition-all duration-300 w-full" />
                      </div>
                    </div>
                  </div>

                  {/* 2. พื้นที่ใช้ไป (ตัน) */}
                  <div className="bg-white/10 backdrop-blur-md rounded-lg sm:rounded-xl p-2.5 sm:p-4 border border-white/15 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-amber-300 text-[10px] sm:text-xs font-semibold sm:truncate">
                          <span className="sm:hidden">{isThai ? "ใช้ไป" : "Used"}</span>
                          <span className="hidden sm:inline">{isThai ? "พื้นที่ใช้ไป (ตัน)" : "Used Space (Tons)"}</span>
                        </span>
                        <span className="text-[10px] font-black font-mono tabular-nums text-amber-300 bg-amber-500/20 px-1.5 py-0.2 rounded border border-amber-400/30 shrink-0">
                          {spacePercent}%
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-base sm:text-xl md:text-2xl font-black text-amber-300 tabular-nums leading-tight">
                        {totalUsedSpaceTons.toLocaleString(undefined, {
                          maximumFractionDigits: isMachineTab ? 2 : 3,
                        })}{" "}
                        <span className="text-[10px] sm:text-xs font-normal text-slate-300">
                          {isThai ? "ตัน" : "Tons"}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar with Percentage Label */}
                    <div className="mt-2.5 space-y-1">
                      <div className="flex justify-between text-[9.5px] sm:text-[10px] font-bold text-amber-300">
                        <span className="sm:hidden">{isThai ? "ใช้ไป" : "Used"}</span>
                        <span className="hidden sm:inline">{isThai ? "สัดส่วนพื้นที่ใช้ไป" : "Used Space Ratio"}</span>
                        <span>{spacePercent}%</span>
                      </div>
                      <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-400 rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, spacePercent)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* 3. พื้นที่คงเหลือ (ตัน) */}
                  <div
                    className={`backdrop-blur-md rounded-lg sm:rounded-xl p-2.5 sm:p-4 border flex flex-col justify-between ${
                      totalRemainingSpaceTons < 0
                        ? "bg-rose-500/20 border-rose-400/40"
                        : "bg-white/10 border-white/15"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[10px] sm:text-xs font-semibold sm:truncate ${
                            totalRemainingSpaceTons < 0 ? "text-rose-300" : "text-emerald-300"
                          }`}
                        >
                          <span className="sm:hidden">{isThai ? "คงเหลือ" : "Remaining"}</span>
                          <span className="hidden sm:inline">
                            {isThai ? "พื้นที่คงเหลือ (ตัน)" : "Remaining Space (Tons)"}
                          </span>
                        </span>
                        <span
                          className={`text-[10px] font-black font-mono tabular-nums px-1.5 py-0.2 rounded border shrink-0 ${
                            totalRemainingSpaceTons < 0
                              ? "text-rose-300 bg-rose-500/30 border-rose-400/40"
                              : "text-emerald-300 bg-emerald-500/20 border-emerald-400/30"
                          }`}
                        >
                          {totalRemainingSpaceTons < 0 ? "0%" : `${Math.max(0, 100 - spacePercent)}%`}
                        </span>
                      </div>
                      <div
                        className={`mt-1 font-mono text-base sm:text-xl md:text-2xl font-black tabular-nums leading-tight ${
                          totalRemainingSpaceTons < 0 ? "text-rose-400" : "text-emerald-400"
                        }`}
                      >
                        {totalRemainingSpaceTons.toLocaleString(undefined, {
                          maximumFractionDigits: isMachineTab ? 2 : 3,
                        })}{" "}
                        <span className="text-[10px] sm:text-xs font-normal text-slate-300">
                          {isThai ? "ตัน" : "Tons"}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar with Percentage Label */}
                    <div className="mt-2.5 space-y-1">
                      <div
                        className={`flex justify-between text-[9.5px] sm:text-[10px] font-bold ${
                          totalRemainingSpaceTons < 0 ? "text-rose-300" : "text-emerald-300"
                        }`}
                      >
                        <span className="sm:hidden">
                          {totalRemainingSpaceTons < 0
                            ? isThai
                              ? "เกินความจุ!"
                              : "Over Cap!"
                            : isThai
                            ? "คงเหลือ"
                            : "Left"}
                        </span>
                        <span className="hidden sm:inline">
                          {totalRemainingSpaceTons < 0
                            ? isThai
                              ? "พื้นที่เกินความจุ!"
                              : "Over Capacity!"
                            : isThai
                            ? "สัดส่วนพื้นที่คงเหลือ"
                            : "Remaining Space Ratio"}
                        </span>
                        <span>{totalRemainingSpaceTons < 0 ? "0%" : `${Math.max(0, 100 - spacePercent)}%`}</span>
                      </div>
                      <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            totalRemainingSpaceTons < 0 ? "bg-rose-500" : "bg-emerald-400"
                          }`}
                          style={{
                            width: `${totalRemainingSpaceTons < 0 ? 100 : Math.max(0, 100 - spacePercent)}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* 4. สต๊อกปัจจุบันSAP (แสดงเฉพาะแท็บคลังตะกร้าอาคาร) */}
                  {!isMachineTab && (
                    <div className="bg-white/10 dark:bg-slate-950/35 backdrop-blur-md rounded-lg sm:rounded-xl p-2.5 sm:p-4 border border-violet-300/30 dark:border-violet-400/35 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-violet-200 dark:text-violet-300 text-[10px] sm:text-xs font-semibold sm:truncate">
                            <span className="sm:hidden">{isThai ? "สต๊อก SAP" : "SAP Stock"}</span>
                            <span className="hidden sm:inline">
                              {isThai ? "สต๊อกปัจจุบันSAP" : "Current SAP Stock"}
                            </span>
                          </span>
                          <span className="text-[10px] font-black font-mono tabular-nums text-violet-200 dark:text-violet-300 bg-violet-500/25 px-1.5 py-0.2 rounded border border-violet-400/35 shrink-0">
                            {filteredSpaceData.sapCurrentStockSummary.capacityPercent}%
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-base sm:text-xl md:text-2xl font-black text-violet-200 dark:text-violet-300 tabular-nums leading-tight">
                          {filteredSpaceData.sapCurrentStockSummary.totalTons.toLocaleString(undefined, {
                            minimumFractionDigits: 3,
                            maximumFractionDigits: 3,
                          })}{" "}
                          <span className="text-[10px] sm:text-xs font-normal text-slate-300">
                            {isThai ? "ตัน" : "Tons"}
                          </span>
                        </div>
                      </div>

                      {/* Progress Bar & SAP Record Count */}
                      <div className="mt-2.5 space-y-1">
                        <div className="flex justify-between gap-1 text-[9.5px] sm:text-[10px] font-bold text-violet-200 dark:text-violet-300">
                          <span className="sm:truncate">
                            {filteredSpaceData.sapCurrentStockSummary.itemCount > 0 ? (
                              <>
                                <span className="sm:hidden">
                                  {isThai
                                    ? `${filteredSpaceData.sapCurrentStockSummary.itemCount.toLocaleString()} รายการ`
                                    : `${filteredSpaceData.sapCurrentStockSummary.itemCount.toLocaleString()} items`}
                                </span>
                                <span className="hidden sm:inline">
                                  {isThai
                                    ? `SAP (${filteredSpaceData.sapCurrentStockSummary.itemCount.toLocaleString()} รายการ)`
                                    : `SAP (${filteredSpaceData.sapCurrentStockSummary.itemCount.toLocaleString()} items)`}
                                </span>
                              </>
                            ) : isThai ? (
                              "ยังไม่มีข้อมูล SAP"
                            ) : (
                              "No SAP Data"
                            )}
                          </span>
                          <span className="shrink-0">{filteredSpaceData.sapCurrentStockSummary.capacityPercent}%</span>
                        </div>
                        <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-violet-400 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, filteredSpaceData.sapCurrentStockSummary.capacityPercent)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* =========================================================================
              MACHINE GROUP SUMMARY CARDS: TM (TM 01 - TM 14) & CF (CF 1, CF 2, CF 4, CF 5)
              Displayed directly after the 4 top cards on the "พื้นที่หน้าเครื่อง" sub-tab
              ========================================================================= */}
          {spaceReportSubTab === "machine" && (() => {
            const { tm, cf } = storageSpaceAnalytics.machineGroupSummaries;
            const formatStagingTons = (tons: number): string =>
              Number(tons.toFixed(2)).toLocaleString(undefined, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2,
              });

            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-4">
                {/* TM Group Summary Card */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setSpaceMachineCategoryFilter((prev) => (prev === "pipe" ? "all" : "pipe"))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSpaceMachineCategoryFilter((prev) => (prev === "pipe" ? "all" : "pipe"));
                    }
                  }}
                  className={`rounded-xl sm:rounded-2xl p-3 sm:p-5 bg-white dark:bg-[#111e38] shadow-md border-2 transition-all cursor-pointer ${
                    spaceMachineCategoryFilter === "pipe"
                      ? "border-cyan-500 dark:border-cyan-400 ring-2 ring-cyan-500/15"
                      : "border-slate-200 dark:border-[#1e3a5f] hover:border-cyan-300 dark:hover:border-cyan-500/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 sm:pb-3.5 mb-2 sm:mb-3.5 border-b border-slate-100 dark:border-[#1e3a5f]">
                    <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                      <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 shrink-0">
                        <Cpu size={14} className="sm:w-5 sm:h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm md:text-base font-black text-slate-800 dark:text-white flex items-center gap-2 sm:truncate">
                          <span className="sm:hidden">
                            {isThai ? "กลุ่มเครื่องท่อ TM (01–14)" : "TM Pipe (01–14)"}
                          </span>
                          <span className="hidden sm:inline truncate">
                            {isThai
                              ? "กลุ่มเครื่องผลิตท่อ TM (TM 01 - TM 14)"
                              : "Pipe Forming Group TM (TM 01 - TM 14)"}
                          </span>
                        </h3>
                        <p className="text-[10.5px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                          {isThai ? "รวม" : "Total"} {tm.totalMachines}{" "}
                          {isThai ? "เครื่อง · รองรับ" : "machines · Capacity"}{" "}
                          <strong className="font-mono text-cyan-600 dark:text-cyan-400">
                            {formatStagingTons(tm.totalCapacityTons)} {isThai ? "ตัน" : "Tons"}
                          </strong>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {tm.maintenanceRacks > 0 && (
                        <span className="hidden sm:inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                          {isThai
                            ? `ซ่อมบำรุง ${tm.maintenanceRacks} แคร่ (${tm.maintenanceMeters} ม. / ${formatStagingTons(tm.maintenanceTons)} ตัน)`
                            : `Maint. ${tm.maintenanceRacks} racks (${tm.maintenanceMeters} m / ${formatStagingTons(tm.maintenanceTons)} T)`}
                        </span>
                      )}
                      <span
                        className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg text-[10.5px] sm:text-xs font-black font-mono tabular-nums border ${
                          tm.usagePercent >= 85
                            ? "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800"
                            : tm.usagePercent > 0
                            ? "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-800"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {isThai ? `ใช้งาน ${tm.usagePercent}%` : `Used ${tm.usagePercent}%`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                    {/* 1. มีแคร่ทั้งหมด */}
                    <div className="rounded-lg sm:rounded-xl p-2 sm:p-3 bg-slate-50 dark:bg-[#0c1930]/80 border border-slate-200/80 dark:border-[#1e3a5f] min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 sm:truncate">
                          <span className="sm:hidden">{isThai ? "แคร่ทั้งหมด" : "Racks"}</span>
                          <span className="hidden sm:inline">{isThai ? "มีแคร่ทั้งหมด" : "Total Racks"}</span>
                        </div>
                        <div className="mt-0.5 sm:mt-1 text-xs sm:text-sm md:text-base font-black text-slate-800 dark:text-white font-mono tabular-nums leading-tight">
                          <span className="text-cyan-600 dark:text-cyan-400">
                            {formatStagingTons(tm.totalCapacityTons)}
                          </span>{" "}
                          <span className="font-sans text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400">
                            {isThai ? "ตัน" : "Tons"}
                          </span>{" "}
                          <span className="block sm:inline text-[9.5px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5 sm:mt-0">
                            ({tm.totalRacks} {isThai ? "แคร่" : "racks"} / {tm.totalCapacityMeters}{" "}
                            {isThai ? "ม." : "m"})
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <span className="sm:hidden">{isThai ? "ความจุ" : "Cap."}</span>
                          <span className="hidden sm:inline">{isThai ? "สัดส่วนความจุ" : "Capacity"}</span>
                          <span>100%</span>
                        </div>
                        <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                          <div className="h-full bg-cyan-500 rounded-full transition-all duration-300 w-full" />
                        </div>
                      </div>
                    </div>

                    {/* 2. ใช้ไป */}
                    <div className="rounded-lg sm:rounded-xl p-2 sm:p-3 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/60 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] sm:text-[11px] font-bold text-sky-700 dark:text-sky-300">
                            {isThai ? "ใช้ไป" : "Used"}
                          </span>
                          <span className="text-[9.5px] sm:text-[10px] font-black font-mono tabular-nums text-sky-600 dark:text-sky-400">
                            {tm.usagePercent}%
                          </span>
                        </div>
                        <div className="mt-0.5 sm:mt-1 text-xs sm:text-sm md:text-base font-black text-sky-700 dark:text-sky-300 font-mono tabular-nums leading-tight">
                          <span>{formatStagingTons(tm.usedTons)}</span>{" "}
                          <span className="font-sans text-[10px] sm:text-xs font-bold text-sky-600/80 dark:text-sky-400/80">
                            {isThai ? "ตัน" : "Tons"}
                          </span>{" "}
                          <span className="block sm:inline text-[9.5px] sm:text-xs font-bold text-sky-700/90 dark:text-sky-300/90 mt-0.5 sm:mt-0">
                            ({tm.usedRacks} {isThai ? "แคร่" : "racks"} / {tm.usedMeters}{" "}
                            {isThai ? "ม." : "m"})
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          <span className="sm:hidden">{isThai ? "ใช้ไป" : "Used"}</span>
                          <span className="hidden sm:inline">{isThai ? "สัดส่วนใช้ไป" : "Used Ratio"}</span>
                          <span>{tm.usagePercent}%</span>
                        </div>
                        <div className="w-full bg-sky-200/60 dark:bg-sky-900/60 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-sky-500 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, tm.usagePercent)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3. คงเหลือ */}
                    <div className="rounded-lg sm:rounded-xl p-2 sm:p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-[10px] sm:text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {isThai ? "คงเหลือ" : "Available"}
                        </div>
                        <div className="mt-0.5 sm:mt-1 text-xs sm:text-sm md:text-base font-black text-emerald-700 dark:text-emerald-300 font-mono tabular-nums leading-tight">
                          <span>{formatStagingTons(tm.availableTons)}</span>{" "}
                          <span className="font-sans text-[10px] sm:text-xs font-bold text-emerald-600/80 dark:text-emerald-400/80">
                            {isThai ? "ตัน" : "Tons"}
                          </span>{" "}
                          <span className="block sm:inline text-[9.5px] sm:text-xs font-bold text-emerald-700/90 dark:text-emerald-300/90 mt-0.5 sm:mt-0">
                            ({tm.availableRacks} {isThai ? "แคร่" : "racks"} / {tm.availableMeters}{" "}
                            {isThai ? "ม." : "m"})
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          <span className="sm:hidden">{isThai ? "คงเหลือ" : "Left"}</span>
                          <span className="hidden sm:inline">{isThai ? "สัดส่วนคงเหลือ" : "Remaining"}</span>
                          <span>{Math.max(0, 100 - tm.usagePercent)}%</span>
                        </div>
                        <div className="w-full bg-emerald-200/60 dark:bg-emerald-900/60 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(0, 100 - tm.usagePercent))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Utilization Bar */}
                  <div className="mt-2.5 sm:mt-3.5">
                    <div className="w-full h-1.5 sm:h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          tm.usagePercent >= 85
                            ? "bg-rose-500"
                            : tm.usagePercent > 0
                            ? "bg-sky-500"
                            : "bg-emerald-500"
                        }`}
                        style={{ width: `${Math.min(100, tm.usagePercent)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* CF Group Summary Card */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setSpaceMachineCategoryFilter((prev) => (prev === "c_channel" ? "all" : "c_channel"))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSpaceMachineCategoryFilter((prev) => (prev === "c_channel" ? "all" : "c_channel"));
                    }
                  }}
                  className={`rounded-xl sm:rounded-2xl p-3 sm:p-5 bg-white dark:bg-[#111e38] shadow-md border-2 transition-all cursor-pointer ${
                    spaceMachineCategoryFilter === "c_channel"
                      ? "border-cyan-500 dark:border-cyan-400 ring-2 ring-cyan-500/15"
                      : "border-slate-200 dark:border-[#1e3a5f] hover:border-cyan-300 dark:hover:border-cyan-500/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 sm:pb-3.5 mb-2 sm:mb-3.5 border-b border-slate-100 dark:border-[#1e3a5f]">
                    <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                      <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                        <Layers size={14} className="sm:w-5 sm:h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm md:text-base font-black text-slate-800 dark:text-white flex items-center gap-2 sm:truncate">
                          <span className="sm:hidden">
                            {isThai ? "กลุ่มตัวซี CF (1, 2, 4, 5)" : "CF C-Channel (1,2,4,5)"}
                          </span>
                          <span className="hidden sm:inline truncate">
                            {isThai
                              ? "กลุ่มเครื่องผลิตตัวซี CF (CF 1, CF 2, CF 4, CF 5)"
                              : "C-Channel Group CF (CF 1, CF 2, CF 4, CF 5)"}
                          </span>
                        </h3>
                        <p className="text-[10.5px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                          {isThai ? "รวม" : "Total"} {cf.totalMachines}{" "}
                          {isThai ? "เครื่อง · รองรับ" : "machines · Capacity"}{" "}
                          <strong className="font-mono text-indigo-600 dark:text-indigo-400">
                            {formatStagingTons(cf.totalCapacityTons)} {isThai ? "ตัน" : "Tons"}
                          </strong>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {cf.maintenanceRacks > 0 && (
                        <span className="hidden sm:inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                          {isThai
                            ? `ซ่อมบำรุง ${cf.maintenanceRacks} แคร่ (${cf.maintenanceMeters} ม. / ${formatStagingTons(cf.maintenanceTons)} ตัน)`
                            : `Maint. ${cf.maintenanceRacks} racks (${cf.maintenanceMeters} m / ${formatStagingTons(cf.maintenanceTons)} T)`}
                        </span>
                      )}
                      <span
                        className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg text-[10.5px] sm:text-xs font-black font-mono tabular-nums border ${
                          cf.usagePercent >= 85
                            ? "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800"
                            : cf.usagePercent > 0
                            ? "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-800"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {isThai ? `ใช้งาน ${cf.usagePercent}%` : `Used ${cf.usagePercent}%`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                    {/* 1. มีแคร่ทั้งหมด */}
                    <div className="rounded-lg sm:rounded-xl p-2 sm:p-3 bg-slate-50 dark:bg-[#0c1930]/80 border border-slate-200/80 dark:border-[#1e3a5f] min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 sm:truncate">
                          <span className="sm:hidden">{isThai ? "แคร่ทั้งหมด" : "Racks"}</span>
                          <span className="hidden sm:inline">{isThai ? "มีแคร่ทั้งหมด" : "Total Racks"}</span>
                        </div>
                        <div className="mt-0.5 sm:mt-1 text-xs sm:text-sm md:text-base font-black text-slate-800 dark:text-white font-mono tabular-nums leading-tight">
                          <span className="text-indigo-600 dark:text-indigo-400">
                            {formatStagingTons(cf.totalCapacityTons)}
                          </span>{" "}
                          <span className="font-sans text-[10px] sm:text-xs font-bold text-slate-500 dark:text-slate-400">
                            {isThai ? "ตัน" : "Tons"}
                          </span>{" "}
                          <span className="block sm:inline text-[9.5px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5 sm:mt-0">
                            ({cf.totalRacks} {isThai ? "แคร่" : "racks"} / {cf.totalCapacityMeters}{" "}
                            {isThai ? "ม." : "m"})
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <span className="sm:hidden">{isThai ? "ความจุ" : "Cap."}</span>
                          <span className="hidden sm:inline">{isThai ? "สัดส่วนความจุ" : "Capacity"}</span>
                          <span>100%</span>
                        </div>
                        <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                          <div className="h-full bg-indigo-500 rounded-full transition-all duration-300 w-full" />
                        </div>
                      </div>
                    </div>

                    {/* 2. ใช้ไป */}
                    <div className="rounded-lg sm:rounded-xl p-2 sm:p-3 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/60 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] sm:text-[11px] font-bold text-sky-700 dark:text-sky-300">
                            {isThai ? "ใช้ไป" : "Used"}
                          </span>
                          <span className="text-[9.5px] sm:text-[10px] font-black font-mono tabular-nums text-sky-600 dark:text-sky-400">
                            {cf.usagePercent}%
                          </span>
                        </div>
                        <div className="mt-0.5 sm:mt-1 text-xs sm:text-sm md:text-base font-black text-sky-700 dark:text-sky-300 font-mono tabular-nums leading-tight">
                          <span>{formatStagingTons(cf.usedTons)}</span>{" "}
                          <span className="font-sans text-[10px] sm:text-xs font-bold text-sky-600/80 dark:text-sky-400/80">
                            {isThai ? "ตัน" : "Tons"}
                          </span>{" "}
                          <span className="block sm:inline text-[9.5px] sm:text-xs font-bold text-sky-700/90 dark:text-sky-300/90 mt-0.5 sm:mt-0">
                            ({cf.usedRacks} {isThai ? "แคร่" : "racks"} / {cf.usedMeters}{" "}
                            {isThai ? "ม." : "m"})
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          <span className="sm:hidden">{isThai ? "ใช้ไป" : "Used"}</span>
                          <span className="hidden sm:inline">{isThai ? "สัดส่วนใช้ไป" : "Used Ratio"}</span>
                          <span>{cf.usagePercent}%</span>
                        </div>
                        <div className="w-full bg-sky-200/60 dark:bg-sky-900/60 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-sky-500 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, cf.usagePercent)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3. คงเหลือ */}
                    <div className="rounded-lg sm:rounded-xl p-2 sm:p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-[10px] sm:text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {isThai ? "คงเหลือ" : "Available"}
                        </div>
                        <div className="mt-0.5 sm:mt-1 text-xs sm:text-sm md:text-base font-black text-emerald-700 dark:text-emerald-300 font-mono tabular-nums leading-tight">
                          <span>{formatStagingTons(cf.availableTons)}</span>{" "}
                          <span className="font-sans text-[10px] sm:text-xs font-bold text-emerald-600/80 dark:text-emerald-400/80">
                            {isThai ? "ตัน" : "Tons"}
                          </span>{" "}
                          <span className="block sm:inline text-[9.5px] sm:text-xs font-bold text-emerald-700/90 dark:text-emerald-300/90 mt-0.5 sm:mt-0">
                            ({cf.availableRacks} {isThai ? "แคร่" : "racks"} / {cf.availableMeters}{" "}
                            {isThai ? "ม." : "m"})
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        <div className="flex justify-between items-center text-[9px] sm:text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          <span className="sm:hidden">{isThai ? "คงเหลือ" : "Left"}</span>
                          <span className="hidden sm:inline">{isThai ? "สัดส่วนคงเหลือ" : "Remaining"}</span>
                          <span>{Math.max(0, 100 - cf.usagePercent)}%</span>
                        </div>
                        <div className="w-full bg-emerald-200/60 dark:bg-emerald-900/60 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(0, 100 - cf.usagePercent))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Utilization Bar */}
                  <div className="mt-2.5 sm:mt-3.5">
                    <div className="w-full h-1.5 sm:h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          cf.usagePercent >= 85
                            ? "bg-rose-500"
                            : cf.usagePercent > 0
                            ? "bg-sky-500"
                            : "bg-emerald-500"
                        }`}
                        style={{ width: `${Math.min(100, cf.usagePercent)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* =========================================================================
              BUILDING SPACE SUMMARY CARDS & WAREHOUSE BUILDING SELECTOR (H, F, E9, E10, I)
              ========================================================================= */}
          {spaceReportSubTab === "warehouse" && (
            <div className="bg-white dark:bg-[#111e38] rounded-[4px] p-3.5 sm:p-4 shadow-xs border border-[#d9e2e8] dark:border-[#1e3a5f]">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 pb-3 mb-3 border-b border-[#e5edf2] dark:border-[#1e3a5f]">
                <div className="flex items-center gap-2 text-[13px] sm:text-[14px] font-bold text-slate-800 dark:text-slate-100">
                  <Building2 size={16} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                  <span className="sm:hidden">
                    {isThai ? "พื้นที่รวมแต่ละอาคาร" : "Space by Building"}
                  </span>
                  <span className="hidden sm:inline">
                    {isThai
                      ? "ปริมาณพื้นที่รวมทั้งหมดของแต่ละอาคาร & เลือกอาคารคลังสินค้า"
                      : "Total Space per Building & Warehouse Building Selector"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSpaceBuildingFilter("all")}
                    className={spaceBuildingFilter === "all" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY}
                  >
                    {isThai ? "ทุกอาคาร (5 อาคาร)" : "All Buildings (5)"}
                  </button>

                  <div className="flex items-center gap-2">
                    <span className="hidden sm:inline text-[13px] text-slate-600 dark:text-slate-300 font-semibold whitespace-nowrap">
                      {isThai ? "เลือกอาคารคลังสินค้า:" : "Select Building:"}
                    </span>
                    <select
                      value={spaceBuildingFilter}
                      onChange={(e) => setSpaceBuildingFilter(e.target.value)}
                      className={`${FIORI_CONTROL_INPUT} px-2.5 cursor-pointer`}
                    >
                      <option value="all" className="bg-white dark:bg-[#111e38]">
                        {isThai ? "แสดงทุกอาคาร (H, F, E9, E10, I)" : "All Buildings (H, F, E9, E10, I)"}
                      </option>
                      {storageSpaceAnalytics.buildingSummaries.map((b) => (
                        <option key={b.buildingId} value={b.buildingId} className="bg-white dark:bg-[#111e38]">
                          {isThai ? b.buildingNameTh : b.buildingNameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-3">
                {storageSpaceAnalytics.buildingSummaries.map((tab, idx) => {
                  const isActive = spaceBuildingFilter === tab.buildingId;
                  const isNegativeRemaining = tab.remainingSpaceTons < 0;
                  const isLastOddItem =
                    idx === storageSpaceAnalytics.buildingSummaries.length - 1 &&
                    storageSpaceAnalytics.buildingSummaries.length % 2 === 1;

                  return (
                    <div
                      key={tab.buildingId}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setSpaceBuildingFilter((prev) => (prev === tab.buildingId ? "all" : tab.buildingId))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSpaceBuildingFilter((prev) => (prev === tab.buildingId ? "all" : tab.buildingId));
                        }
                      }}
                      className={`group flex flex-col justify-between p-2.5 sm:p-3.5 rounded-[4px] transition-colors border text-left relative overflow-hidden cursor-pointer ${
                        isLastOddItem ? "col-span-2 sm:col-span-1" : ""
                      } ${
                        isActive
                          ? "bg-[#edf7fb] dark:bg-[#0d223f] border-[#087eaf] dark:border-[#38bdf8] ring-1 ring-[#087eaf]/30"
                          : "bg-[#f8fafc] dark:bg-[#0c1930]/80 border-[#d9e2e8] dark:border-[#1e3a5f] hover:bg-[#edf7fb]/60 dark:hover:bg-[#152b4f] hover:border-[#087eaf]"
                      }`}
                    >
                      {/* Card Header: Building Name & Basket Occupancy % */}
                      <div className="flex items-center justify-between w-full pb-1.5 mb-1.5 sm:pb-2 sm:mb-2 border-b border-[#e5edf2] dark:border-slate-700/70">
                        <span
                          className={`text-[13px] sm:text-[15px] font-bold ${
                            isActive ? "text-[#075985] dark:text-[#38bdf8]" : "text-slate-800 dark:text-slate-100"
                          }`}
                        >
                          {isThai ? tab.buildingNameTh : tab.buildingNameEn}
                        </span>
                        <span
                          className={`text-[11px] font-bold font-mono tabular-nums px-2 py-0.5 rounded-[3px] ${
                            isActive
                              ? "bg-[#087eaf] text-white"
                              : "bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {tab.occupancyPercent}%
                        </span>
                      </div>

                      {/* Building Summary Metrics */}
                      <div className="w-full space-y-1 sm:space-y-1.5 text-[10px] sm:text-xs">
                        {/* ข้อ 1: พื้นที่จัดเก็บอาคาร */}
                        <div className="px-1.5 py-1 sm:p-1.5 rounded-lg bg-white/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/70">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                              <span className="sm:hidden">{isThai ? "1.ความจุ:" : "1.Cap:"}</span>
                              <span className="hidden sm:inline">
                                {isThai ? "1. พื้นที่จัดเก็บอาคาร:" : "1. Building Capacity:"}
                              </span>
                            </span>
                            <span className="sm:hidden font-mono font-black text-[10.5px] text-slate-900 dark:text-white tabular-nums">
                              {tab.maxCapacityTons.toLocaleString()} {isThai ? "ตัน" : "T"}
                            </span>
                          </div>
                          <div className="hidden sm:block mt-0.5 font-mono font-black text-sm text-slate-900 dark:text-white tabular-nums">
                            {tab.maxCapacityTons.toLocaleString()}{" "}
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {isThai ? "ตัน" : "Tons"}
                            </span>
                          </div>
                        </div>

                        {/* ข้อ 2: พื้นที่ใช้ไป */}
                        <div className="flex items-center justify-between px-1.5 py-0.5 sm:py-1 rounded-lg bg-white/50 dark:bg-slate-900/40">
                          <span className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            <span className="sm:hidden">{isThai ? "2.ใช้ไป:" : "2.Used:"}</span>
                            <span className="hidden sm:inline">{isThai ? "2. พื้นที่ใช้ไป:" : "2. Used Space:"}</span>
                          </span>
                          <span className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                            {tab.usedSpaceTons.toLocaleString(undefined, { maximumFractionDigits: 3 })}{" "}
                            <span className="text-[9.5px] sm:text-[10px] font-normal">
                              {isThai ? "ตัน" : "Tons"}
                            </span>
                          </span>
                        </div>

                        {/* ข้อ 3: พื้นที่คงเหลือ */}
                        <div
                          className={`flex items-center justify-between px-1.5 py-0.5 sm:py-1 rounded-lg border ${
                            isNegativeRemaining
                              ? "bg-rose-500/10 dark:bg-rose-950/50 border-rose-500/40"
                              : "bg-emerald-500/10 dark:bg-emerald-950/30 border-emerald-500/20"
                          }`}
                        >
                          <span className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <span className="sm:hidden">{isThai ? "3.คงเหลือ:" : "3.Rem:"}</span>
                            <span className="hidden sm:inline">
                              {isThai ? "3. พื้นที่คงเหลือ:" : "3. Remaining:"}
                            </span>
                          </span>
                          <span
                            className={`font-mono font-black tabular-nums ${
                              isNegativeRemaining
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {tab.remainingSpaceTons.toLocaleString(undefined, { maximumFractionDigits: 3 })}{" "}
                            <span className="text-[9.5px] sm:text-[10px] font-normal">
                              {isThai ? "ตัน" : "Tons"}
                            </span>
                          </span>
                        </div>
                      </div>

                      {/* Footer: Basket Usage & Progress Bar */}
                      <div className="mt-1.5 pt-1.5 sm:mt-3 sm:pt-2 border-t border-slate-200/70 dark:border-slate-700/70 w-full space-y-1.5">
                        <div className="flex justify-between items-center text-[10px] sm:text-[11px] font-bold">
                          <span className="text-slate-600 dark:text-slate-400">
                            {isThai
                              ? `ใช้งาน ${tab.usedBaskets}/${tab.totalBaskets} ตะกร้า`
                              : `Used ${tab.usedBaskets}/${tab.totalBaskets}`}
                          </span>
                          <span
                            className={`font-mono ${
                              isNegativeRemaining
                                ? "text-rose-600 dark:text-rose-400 font-extrabold"
                                : tab.occupancyPercent >= 85
                                ? "text-purple-600 dark:text-purple-400"
                                : tab.occupancyPercent >= 50
                                ? "text-cyan-600 dark:text-cyan-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {isNegativeRemaining
                              ? isThai
                                ? "เกินความจุ!"
                                : "Over Cap!"
                              : `${tab.occupancyPercent}%`}
                          </span>
                        </div>

                        <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 sm:h-2 rounded-full overflow-hidden shadow-inner">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isNegativeRemaining
                                ? "bg-rose-600"
                                : tab.occupancyPercent >= 85
                                ? "bg-purple-500"
                                : tab.occupancyPercent >= 50
                                ? "bg-cyan-500"
                                : "bg-emerald-500"
                            }`}
                            style={{ width: `${Math.min(isNegativeRemaining ? 100 : tab.occupancyPercent, 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* =========================================================================
              RAW MATERIAL SUMMARY TABLE (GROUPED BY BATCH PREFIX)
              ========================================================================= */}
          {spaceReportSubTab === "warehouse" && (
            <section className="rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md overflow-hidden">
              <div className="p-2.5 sm:p-5 bg-slate-50 dark:bg-[#0d1b33] border-b border-slate-200 dark:border-[#1e3a5f] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3">
                <div className="flex items-center gap-2 sm:gap-3">
                  <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                    <Layers size={14} className="sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-base font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span>{isThai ? "ข้อมูลวัตถุดิบ" : "Raw Material Summary"}</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] sm:text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
                        {filteredSpaceData.selectedBuilding ? (
                          isThai
                            ? filteredSpaceData.selectedBuilding.buildingNameTh
                            : filteredSpaceData.selectedBuilding.buildingNameEn
                        ) : (
                          <>
                            <span className="sm:hidden">{isThai ? "ทุกอาคาร" : "All"}</span>
                            <span className="hidden sm:inline">
                              {isThai ? "ทุกอาคาร (H, F, E9, E10, I)" : "All Buildings (H, F, E9, E10, I)"}
                            </span>
                          </>
                        )}
                      </span>
                    </h3>
                    <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isThai
                        ? "สรุปจำนวนตะกร้า แถบเหล็กสลิต น้ำหนักรวม และสัดส่วน แยกตามรหัสขึ้นต้น BATCH (อัปเดตตามอาคารที่เลือกแบบเรียลไทม์)"
                        : "Summary of baskets, slit coils, net weight, and share grouped by BATCH prefix (live filtered by selected building)"}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right font-mono text-[11px] sm:text-xs font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  <span>
                    {filteredSpaceData.materialSummary.totals.coilCount.toLocaleString()}{" "}
                    {isThai ? "แถบ" : "coils"}
                  </span>
                  <span className="mx-1.5 text-slate-400">•</span>
                  <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                    {filteredSpaceData.materialSummary.totals.totalWeightKg.toLocaleString()} kg
                  </span>{" "}
                  ({filteredSpaceData.materialSummary.totals.totalTons.toLocaleString(undefined, {
                    minimumFractionDigits: 3,
                    maximumFractionDigits: 3,
                  })}{" "}
                  {isThai ? "ตัน" : "TON"})
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[10.5px] sm:text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-[#0c1930] text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-[#1e3a5f] whitespace-nowrap">
                      <th className="!p-1.5 sm:!p-3 !text-center w-10">#</th>
                      <th className="!p-1.5 sm:!p-3 !text-left">{isThai ? "ประเภทวัตถุดิบ" : "Material Type"}</th>
                      <th className="!p-1.5 sm:!p-3 !text-right">{isThai ? "น้ำหนักรวม (ตัน)" : "Weight (Tons)"}</th>
                      <th className="!p-1.5 sm:!p-3 !text-center w-[38%] sm:w-[45%] min-w-[140px]">{isThai ? "สัดส่วน (%)" : "Share (%)"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#1e3a5f]">
                    {filteredSpaceData.materialSummary.rows.map((mat, idx) => {
                      const isZero = mat.coilCount === 0;
                      return (
                        <tr
                          key={mat.key}
                          className={`hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-colors whitespace-nowrap ${
                            isZero ? "opacity-60" : ""
                          }`}
                        >
                          <td className="!p-1.5 sm:!p-3 !text-center font-mono tabular-nums font-bold text-slate-500 dark:text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-left font-bold text-slate-800 dark:text-slate-100">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${mat.dotClass}`} />
                              <span>{isThai ? mat.nameTh : mat.nameEn}</span>
                            </div>
                          </td>
                          <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-bold text-cyan-700 dark:text-cyan-300">
                            {mat.totalTons.toLocaleString(undefined, {
                              minimumFractionDigits: 3,
                              maximumFractionDigits: 3,
                            })}
                          </td>
                          <td className="!p-1.5 sm:!p-3">
                            <div className="w-full flex items-center gap-2 sm:gap-3">
                              <div className="flex-1 min-w-[80px] bg-slate-200 dark:bg-slate-700 h-2 sm:h-2.5 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${mat.barClass}`}
                                  style={{ width: `${Math.min(100, mat.weightPercent)}%` }}
                                />
                              </div>
                              <span className="font-mono tabular-nums font-bold text-[10px] sm:text-[11px] w-10 sm:w-11 shrink-0 text-right text-slate-700 dark:text-slate-200">
                                {mat.weightPercent.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-100 dark:bg-[#0c1930] font-bold border-t-2 border-slate-300 dark:border-[#1e3a5f] whitespace-nowrap">
                    <tr>
                      <td
                        colSpan={2}
                        className="!p-1.5 sm:!p-3 !text-left uppercase tracking-wider text-slate-800 dark:text-slate-100 font-black"
                      >
                        {filteredSpaceData.selectedBuilding
                          ? isThai
                            ? `รวมทั้งหมด (TOTAL) — ${filteredSpaceData.selectedBuilding.buildingNameTh}`
                            : `TOTAL — ${filteredSpaceData.selectedBuilding.buildingNameEn}`
                          : isThai
                          ? "รวมทั้งหมด (TOTAL)"
                          : "TOTAL (ALL BUILDINGS)"}
                      </td>
                      <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-cyan-700 dark:text-cyan-300">
                        {filteredSpaceData.materialSummary.totals.totalTons.toLocaleString(undefined, {
                          minimumFractionDigits: 3,
                          maximumFractionDigits: 3,
                        })}{" "}
                        {isThai ? "ตัน" : "T"}
                      </td>
                      <td className="!p-1.5 sm:!p-3 !text-right font-mono tabular-nums font-black text-indigo-600 dark:text-indigo-400">
                        {filteredSpaceData.materialSummary.totals.totalWeightKg > 0 ? "100.0%" : "0.0%"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* =========================================================================
              PART 2: พื้นที่วางวัตถุดิบรอผลิตหน้าเครื่องจักร (TM 1-14 / CF 1, 2, 4, 5)
              ========================================================================= */}
          {spaceReportSubTab === "machine" && (
            <section className="rounded-xl sm:rounded-2xl bg-white dark:bg-[#111e38] border border-slate-200 dark:border-[#1e3a5f] shadow-md overflow-hidden">
              <div className="p-2.5 sm:p-5 bg-slate-50 dark:bg-[#0d1b33] border-b border-slate-200 dark:border-[#1e3a5f] flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                <div className="flex items-center gap-2 sm:gap-3">
                  <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                    <Cpu size={14} className="sm:w-5 sm:h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <span className="sm:hidden">
                        {isThai ? "ตารางพื้นที่หน้าเครื่อง (TM / CF)" : "Machine Staging Table (TM / CF)"}
                      </span>
                      <span className="hidden sm:inline">
                        {isThai
                          ? "ส่วนที่ 2: รายงานพื้นที่วางวัตถุดิบรอผลิตหน้าเครื่องจักร (TM 1-14 / CF 1, 2, 4, 5)"
                          : "Part 2: Pre-Production Machine Staging Area Report (TM 1-14 / CF 1, 2, 4, 5)"}
                      </span>
                    </h3>
                    <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isThai
                        ? "สรุปสถานะแคร่วางเหล็กสลิตหน้าเครื่องจักร ความยาวพื้นที่ใช้งาน (เมตร) จำนวนแถบ และรายการ Batch รอผลิต"
                        : "Summary of machine staging racks, used length (meters), staged coils and batches"}
                    </p>
                  </div>
                </div>

                {/* Machine Category & Activity Filter (SAP Fiori — Mobile: tidy 1-row grid; Desktop: inline) */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className="hidden sm:inline text-[13px] text-slate-600 dark:text-slate-300 font-semibold whitespace-nowrap">
                      {isThai ? "กลุ่มเครื่อง:" : "Category:"}
                    </span>
                    <select
                      aria-label={isThai ? "กลุ่มเครื่องจักร" : "Machine Category"}
                      value={spaceMachineCategoryFilter}
                      onChange={(e) =>
                        setSpaceMachineCategoryFilter(e.target.value as "all" | "pipe" | "c_channel")
                      }
                      className={`${FIORI_CONTROL_INPUT} w-full sm:w-auto min-w-0 px-2 sm:px-2.5 !text-[11.5px] sm:!text-[13px] cursor-pointer`}
                    >
                      <option value="all" className="bg-white dark:bg-[#111e38]">
                        {isThai ? "ทุกกลุ่มเครื่อง (18 เครื่อง)" : "All Machines (18)"}
                      </option>
                      <option value="pipe" className="bg-white dark:bg-[#111e38]">
                        {isThai ? "เครื่องผลิตท่อ (TM 01–14)" : "Pipe Forming (TM 01–14)"}
                      </option>
                      <option value="c_channel" className="bg-white dark:bg-[#111e38]">
                        {isThai ? "เครื่องตัวซี (CF 1, 2, 4, 5)" : "C-Channel (CF 1, 2, 4, 5)"}
                      </option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowOnlyActiveMachines((prev) => !prev)}
                    className={`${showOnlyActiveMachines ? FIORI_BTN_CRITICAL : FIORI_BTN_SECONDARY} !px-2.5 sm:!px-3.5 !text-[11.5px] sm:!text-[13px] shrink-0`}
                  >
                    <span className="sm:hidden">
                      {showOnlyActiveMachines
                        ? isThai
                          ? "แสดงทั้งหมด"
                          : "Show All"
                        : isThai
                        ? "เฉพาะมีวัตถุดิบ"
                        : "Active Only"}
                    </span>
                    <span className="hidden sm:inline">
                      {showOnlyActiveMachines
                        ? isThai
                          ? "แสดงครบทุกเครื่องจักร"
                          : "Show All Machines"
                        : isThai
                        ? "เฉพาะเครื่องที่มีวัตถุดิบ"
                        : "Active Machines Only"}
                    </span>
                  </button>
                </div>
              </div>

              {(() => {
                const filteredMachines = storageSpaceAnalytics.machineSummaries.filter((m) => {
                  if (spaceMachineCategoryFilter !== "all" && m.category !== spaceMachineCategoryFilter)
                    return false;
                  if (showOnlyActiveMachines && !m.hasActivity) return false;
                  return true;
                });

                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[10px] sm:text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-[#0c1930] text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-[#1e3a5f] whitespace-nowrap">
                          <th className="!px-1 !py-1.5 sm:!p-3 !text-center w-6 sm:w-14">#</th>
                          <th className="!px-1 !py-1.5 sm:!p-3 !text-left w-[44px] sm:w-auto">
                            <span className="sm:hidden">{isThai ? "เครื่อง" : "M/C"}</span>
                            <span className="hidden sm:inline">{isThai ? "เครื่องจักร" : "Machine"}</span>
                          </th>
                          <th className="!px-1 !py-1.5 sm:!p-3 !text-center sm:w-[46%] sm:min-w-[140px]">
                            <span className="sm:hidden">{isThai ? "พื้นที่ใช้" : "Usage"}</span>
                            <span className="hidden sm:inline">{isThai ? "อัตราใช้พื้นที่" : "Utilization"}</span>
                          </th>
                          <th className="!px-1 !py-1.5 sm:!p-3 !text-center sm:min-w-[220px]">
                            {isThai ? "สถานะการผลิต" : "Production Status"}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1e3a5f]">
                        {filteredMachines.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="!p-5 sm:!p-8 !text-center text-slate-400 text-[11px] sm:text-xs font-medium">
                              {isThai
                                ? "ไม่พบเครื่องจักรที่ตรงกับเงื่อนไขตัวกรอง"
                                : "No machine staging records match the filter."}
                            </td>
                          </tr>
                        ) : (
                          filteredMachines.map((m, idx) => (
                            <tr
                              key={m.machineId}
                              className="hover:bg-amber-50/30 dark:hover:bg-amber-950/15 transition-colors whitespace-nowrap"
                            >
                              <td className="!px-1 !py-1.5 sm:!p-3 !text-center font-mono text-[10px] sm:text-xs text-slate-400 tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="!px-1 !py-1.5 sm:!p-3 !text-left font-mono font-black text-[10.5px] sm:text-xs text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                {m.machineCode}
                              </td>
                              <td className="!px-1 !py-1.5 sm:!p-3">
                                <div className="w-full flex items-center gap-1 sm:gap-3">
                                  <div className="flex-1 min-w-[28px] sm:min-w-[80px] bg-slate-200 dark:bg-slate-700 h-1.5 sm:h-2.5 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${
                                        m.utilizationPercent >= 85
                                          ? "bg-rose-500"
                                          : m.utilizationPercent >= 50
                                          ? "bg-amber-500"
                                          : "bg-emerald-500"
                                      }`}
                                      style={{ width: `${Math.min(100, m.utilizationPercent)}%` }}
                                    />
                                  </div>
                                  <span className="font-mono tabular-nums font-bold text-[10px] sm:text-[11px] w-7 sm:w-9 shrink-0 text-right">
                                    {m.utilizationPercent}%
                                  </span>
                                </div>
                              </td>
                              <td className="!px-1 !py-1.5 sm:!p-2.5 !text-center sm:min-w-[220px]">
                                {(() => {
                                  const prodStatus = machineProductionStatus[m.machineId] || {
                                    waitingMoveInActive: false,
                                    waitingMoveInCoils: 0,
                                    waitingSlitActive: false,
                                    waitingSlitCoils: 0,
                                  };

                                  const isMoveInSelected =
                                    prodStatus.waitingMoveInActive || prodStatus.waitingMoveInCoils > 0;
                                  const isSlitSelected =
                                    prodStatus.waitingSlitActive || prodStatus.waitingSlitCoils > 0;

                                  const showMoveIn = !isSlitSelected;
                                  const showSlit = !isMoveInSelected;

                                  return (
                                    <div className="flex flex-row items-center justify-center gap-1 sm:gap-2 whitespace-nowrap">
                                      {/* 1) รอย้ายเข้า */}
                                      {showMoveIn && (
                                        <div
                                          className={`flex items-center gap-1 sm:gap-2 px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-[4px] border text-[10px] sm:text-[12px] transition-colors ${
                                            prodStatus.waitingMoveInActive
                                              ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200"
                                              : "bg-[#f8fafc] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300"
                                          }`}
                                        >
                                          <label className="flex items-center gap-1 sm:gap-1.5 cursor-pointer select-none font-semibold shrink-0">
                                            <input
                                              type="checkbox"
                                              checked={prodStatus.waitingMoveInActive}
                                              onChange={(e) => {
                                                const isChecked = e.target.checked;
                                                handleUpdateProductionStatus(m.machineId, {
                                                  waitingMoveInActive: isChecked,
                                                  waitingMoveInCoils: isChecked ? (prodStatus.waitingMoveInCoils || 0) : 0,
                                                  waitingSlitActive: false,
                                                  waitingSlitCoils: 0,
                                                });
                                              }}
                                              className="rounded-[3px] border-[#b9c9d2] text-[#b45309] focus:ring-[#b45309] cursor-pointer w-3 h-3 sm:w-3.5 sm:h-3.5"
                                            />
                                            <span
                                              className={
                                                prodStatus.waitingMoveInActive
                                                  ? "text-[#b45309] dark:text-amber-300 font-semibold"
                                                  : "text-slate-600 dark:text-slate-300"
                                              }
                                            >
                                              {isThai ? "รอย้ายเข้า" : "Wait In"}
                                            </span>
                                          </label>

                                          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                                            <input
                                              type="number"
                                              min={0}
                                              value={prodStatus.waitingMoveInCoils || ""}
                                              placeholder="0"
                                              onChange={(e) => {
                                                const val = parseInt(e.target.value, 10);
                                                const num = isNaN(val) ? 0 : Math.max(0, val);
                                                handleUpdateProductionStatus(m.machineId, {
                                                  waitingMoveInCoils: num,
                                                  waitingMoveInActive: num > 0 ? true : prodStatus.waitingMoveInActive,
                                                  ...(num > 0 ? { waitingSlitActive: false, waitingSlitCoils: 0 } : {}),
                                                });
                                              }}
                                              className={`h-[21px] sm:h-[26px] w-8 sm:w-14 px-0.5 sm:px-1.5 text-center font-mono tabular-nums font-bold !text-[10.5px] sm:!text-[13px] rounded-[3px] sm:rounded-[4px] border focus:outline-none ${
                                                prodStatus.waitingMoveInActive
                                                  ? "bg-white dark:bg-[#041029] border-[#b45309] text-[#b45309] dark:text-amber-300"
                                                  : "bg-white dark:bg-[#041029] border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300"
                                              }`}
                                            />
                                            <span className="text-[9.5px] sm:text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                                              {isThai ? "แถบ" : "c"}
                                            </span>
                                          </div>
                                        </div>
                                      )}

                                      {/* 2) รอสลิต */}
                                      {showSlit && (
                                        <div
                                          className={`flex items-center gap-1 sm:gap-2 px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-[4px] border text-[10px] sm:text-[12px] transition-colors ${
                                            prodStatus.waitingSlitActive
                                              ? "bg-[#edf7fb] dark:bg-[#0d223f] border-[#087eaf] dark:border-[#38bdf8] text-[#075985] dark:text-[#38bdf8]"
                                              : "bg-[#f8fafc] dark:bg-[#0d1b33] border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-600 dark:text-slate-300"
                                          }`}
                                        >
                                          <label className="flex items-center gap-1 sm:gap-1.5 cursor-pointer select-none font-semibold shrink-0">
                                            <input
                                              type="checkbox"
                                              checked={prodStatus.waitingSlitActive}
                                              onChange={(e) => {
                                                const isChecked = e.target.checked;
                                                handleUpdateProductionStatus(m.machineId, {
                                                  waitingSlitActive: isChecked,
                                                  waitingSlitCoils: 0,
                                                  waitingMoveInActive: false,
                                                  waitingMoveInCoils: 0,
                                                });
                                              }}
                                              className="rounded-[3px] border-[#b9c9d2] text-[#087eaf] focus:ring-[#087eaf] cursor-pointer w-3 h-3 sm:w-3.5 sm:h-3.5"
                                            />
                                            <span
                                              className={
                                                prodStatus.waitingSlitActive
                                                  ? "text-[#075985] dark:text-[#38bdf8] font-semibold"
                                                  : "text-slate-600 dark:text-slate-300"
                                              }
                                            >
                                              {isThai ? "รอสลิต" : "Wait Slit"}
                                            </span>
                                          </label>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot className="bg-slate-100 dark:bg-[#0c1930] font-bold border-t-2 border-slate-300 dark:border-[#1e3a5f] whitespace-nowrap">
                        <tr>
                          <td colSpan={2} className="!px-1.5 !py-2 sm:!p-3 !text-left uppercase tracking-wider text-[10px] sm:text-xs text-slate-700 dark:text-slate-200">
                            <span className="sm:hidden">{isThai ? "รวมทั้งหมด" : "Total"}</span>
                            <span className="hidden sm:inline">
                              {isThai ? "รวมพื้นที่หน้าเครื่องจักรทั้งหมด (Total)" : "All Machines Total"}
                            </span>
                          </td>
                          <td className="!px-1 !py-2 sm:!p-3 !text-right font-mono tabular-nums font-black text-[10.5px] sm:text-xs">
                            {storageSpaceAnalytics.machineUtilizationPercent}%
                          </td>
                          <td className="!px-1 !py-2 sm:!p-3 !text-center font-mono text-[10px] sm:text-xs sm:min-w-[220px]">
                            <div className="flex flex-col items-center justify-center gap-0.5 sm:gap-1 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1 sm:gap-1.5">
                                <span className="inline-block w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-amber-500"></span>
                                <span className="text-slate-600 dark:text-slate-300 font-semibold">
                                  <span className="sm:hidden">{isThai ? "รอย้ายเข้า:" : "Wait In:"}</span>
                                  <span className="hidden sm:inline">{isThai ? "รอย้ายเข้าทั้งหมด:" : "Total Wait In:"}</span>
                                </span>
                                <strong className="text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                                  {totalWaitingMoveIn.toLocaleString()}
                                </strong>
                                <span className="text-slate-400">{isThai ? "แถบ" : "coils"}</span>
                              </div>
                              <div className="flex items-center justify-center gap-1 sm:gap-1.5">
                                <span className="inline-block w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-blue-500"></span>
                                <span className="text-slate-600 dark:text-slate-300 font-semibold">
                                  <span className="sm:hidden">{isThai ? "รอสลิต:" : "Wait Slit:"}</span>
                                  <span className="hidden sm:inline">{isThai ? "รอสลิตทั้งหมด:" : "Total Wait Slit:"}</span>
                                </span>
                                <strong className="text-blue-600 dark:text-blue-400 font-bold tabular-nums">
                                  {totalWaitingSlit.toLocaleString()}
                                </strong>
                                <span className="text-slate-400">{isThai ? "เครื่อง" : "machines"}</span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                );
              })()}
            </section>
          )}
        </>
      )}

      {/* =========================================================================
          SCREENSHOT PREVIEW & LINE SHARE MODAL (Scoped: Total Inbound -> Chart 4)
          ========================================================================= */}
      {shareModalMode !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-5"
          onClick={() => setShareModalMode(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-[6px] bg-white dark:bg-[#0f1d36] border border-[#b9c9d2] dark:border-[#1e3a5f] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#d9e2e8] dark:border-[#1e3a5f] bg-[#f5f8fa] dark:bg-[#0b162b] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`flex h-[36px] w-[36px] items-center justify-center rounded-[4px] border shrink-0 ${
                    shareModalMode === "line"
                      ? "bg-[#06C755]/15 text-[#06C755] border-[#06C755]/30"
                      : "bg-[#edf7fb] dark:bg-[#0d223f] text-[#087eaf] dark:text-[#38bdf8] border-[#b9c9d2] dark:border-[#1e3a5f]"
                  }`}
                >
                  {shareModalMode === "line" ? <MessageCircle size={18} /> : <Camera size={18} />}
                </div>
                <div className="min-w-0">
                  <h3 className="text-[15px] sm:text-[16px] font-bold text-slate-900 dark:text-white truncate">
                    {shareModalMode === "line"
                      ? isThai
                        ? "แชร์รายงานประจำวันส่ง LINE แจ้งผู้จัดการ"
                        : "Share Daily Report to Manager via LINE"
                      : isThai
                      ? "แคปหน้าจอสรุปรายงานประจำวัน (Daily Report)"
                      : "Daily Report Summary Screenshot"}
                  </h3>
                  <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
                    {isThai
                      ? `ขอบเขตภาพ: รับเข้าคลังรวม (เครื่อง & ภายนอก) ถึง 4. กราฟแนวโน้มรายชั่วโมง · วันที่ ${formattedSelectedDateLabel}`
                      : `Scope: Total Inbound Card through 4. Hourly Throughput · ${formattedSelectedDateLabel}`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShareModalMode(null)}
                aria-label="Close"
                className={FIORI_BTN_ICON_SECONDARY}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Mode Switcher Tabs (SAP Fiori) */}
            <div className="px-4 sm:px-5 py-2.5 bg-white dark:bg-[#0f1d36] flex flex-wrap items-center gap-2 border-b border-[#e5edf2] dark:border-[#1e3a5f]">
              <button
                type="button"
                onClick={() => setShareModalMode("capture")}
                className={shareModalMode === "capture" ? FIORI_BTN_PRIMARY : FIORI_BTN_SECONDARY}
              >
                <ImageIcon size={15} />
                <span>{isThai ? "ภาพแคปหน้าจอ (.PNG)" : "Screenshot (.PNG)"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareModalMode("line")}
                className={shareModalMode === "line" ? FIORI_BTN_LINE : FIORI_BTN_SECONDARY}
              >
                <MessageCircle size={15} />
                <span>{isThai ? "แชร์ส่ง LINE ผู้จัดการ" : "Share to LINE"}</span>
              </button>

              <button
                type="button"
                onClick={captureDailySummaryRange}
                disabled={isCapturingSummary}
                className={`${FIORI_BTN_SECONDARY} ml-auto`}
              >
                {isCapturingSummary ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Camera size={14} />
                )}
                <span>{isThai ? "แคปใหม่" : "Recapture"}</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {captureFeedback && (
                <div
                  className={`px-3 py-2 rounded-[4px] text-[13px] font-semibold flex items-center gap-2 border ${
                    captureFeedback.type === "success"
                      ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                      : captureFeedback.type === "error"
                      ? "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
                      : "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200"
                  }`}
                >
                  <Check size={14} className="shrink-0" />
                  <span>{captureFeedback.text}</span>
                </div>
              )}

              {/* Captured Image Preview Box */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ImageIcon size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
                    <span>
                      {isThai
                        ? "ตัวอย่างภาพที่จะส่งให้ผู้จัดการ (เฉพาะ Card รับเข้าคลังรวม → กราฟที่ 4)"
                        : "Captured Report Image (Total Inbound Card → Chart 4)"}
                    </span>
                  </span>
                  {capturedSummary && (
                    <span className="text-[11.5px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                      {capturedSummary.fileName}
                    </span>
                  )}
                </div>

                <div className="rounded-[4px] border border-[#d9e2e8] dark:border-[#1e3a5f] bg-[#f5f8fa] dark:bg-[#081020] p-2.5 sm:p-3 flex items-center justify-center min-h-[180px] max-h-[360px] overflow-auto">
                  {isCapturingSummary ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-10 text-slate-500 dark:text-slate-400">
                      <Loader2 size={28} className="animate-spin text-[#087eaf]" />
                      <span className="text-[13px] font-semibold">
                        {isThai ? "กำลังแคปภาพรายงานประจำวัน..." : "Capturing Daily Report..."}
                      </span>
                    </div>
                  ) : captureError ? (
                    <div className="text-[13px] font-semibold text-rose-600 dark:text-rose-400 text-center py-8">
                      {captureError}
                    </div>
                  ) : capturedSummary ? (
                    <img
                      src={capturedSummary.dataUrl}
                      alt={capturedSummary.fileName}
                      className="w-full h-auto rounded-[4px] shadow-sm border border-[#d9e2e8] dark:border-slate-700/80"
                    />
                  ) : (
                    <div className="text-[13px] text-slate-400 py-8">
                      {isThai ? "ยังไม่มีภาพแคปหน้าจอ" : "No screenshot captured yet."}
                    </div>
                  )}
                </div>

                {/* Quick Image Actions */}
                {capturedSummary && !isCapturingSummary && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        triggerImageDownload(capturedSummary.dataUrl, capturedSummary.fileName)
                      }
                      className={FIORI_BTN_PRIMARY}
                    >
                      <Download size={14} />
                      <span>{isThai ? "บันทึกรูปภาพ (.PNG)" : "Download .PNG"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyCapturedImage}
                      className={FIORI_BTN_SECONDARY}
                    >
                      <Copy size={14} />
                      <span>{isThai ? "คัดลอกรูป (วางใน LINE)" : "Copy Image"}</span>
                    </button>

                    {canUseNativeShare && (
                      <button
                        type="button"
                        onClick={handleNativeShareWithImage}
                        className={FIORI_BTN_LINE}
                      >
                        <Share2 size={14} />
                        <span>{isThai ? "แชร์รูปเข้า LINE / แอป" : "Share Image via App"}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Editable LINE Summary Text (Shown prominently in LINE mode) */}
              {shareModalMode === "line" && (
                <div className="space-y-2 pt-3 border-t border-[#e5edf2] dark:border-[#1e3a5f]">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                      {isThai
                        ? "ข้อความสรุปสำหรับส่งแจ้งผู้จัดการใน LINE (แก้ไขเพิ่มเติมได้)"
                        : "Summary message for Manager in LINE (editable)"}
                    </label>
                    {isLineMessageEdited && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsLineMessageEdited(false);
                          setCustomLineMessage(generatedLineSummaryMessage);
                        }}
                        className={FIORI_BTN_COMPACT_SECONDARY}
                      >
                        {isThai ? "รีเซ็ตข้อความอัตโนมัติ" : "Reset text"}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={8}
                    value={activeLineMessage}
                    onChange={(e) => {
                      setCustomLineMessage(e.target.value);
                      setIsLineMessageEdited(true);
                    }}
                    className="w-full rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] p-3 text-[13px] font-mono text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:border-[#087eaf] dark:focus:border-[#38bdf8]"
                  />
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 sm:px-5 py-3 border-t border-[#d9e2e8] dark:border-[#1e3a5f] bg-[#f5f8fa] dark:bg-[#0b162b] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShareModalMode(null)}
                className={FIORI_BTN_SECONDARY}
              >
                {isThai ? "ปิดหน้าต่าง" : "Close"}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyLineText}
                  className={FIORI_BTN_PRIMARY}
                >
                  <Copy size={14} />
                  <span>{isThai ? "คัดลอกข้อความ" : "Copy Text"}</span>
                </button>

                <a
                  href={lineShareHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={FIORI_BTN_LINE}
                >
                  <MessageCircle size={15} />
                  <span>{isThai ? "เปิด LINE แชร์ให้ผู้จัดการ" : "Open LINE Share"}</span>
                  <ExternalLink size={13} />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
