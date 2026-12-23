/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Truck,
  ArrowRight,
  ArrowLeftRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Search,
  Filter,
  Plus,
  X,
  FileText,
  User,
  Package,
  RefreshCw,
  Wifi,
  WifiOff,
  Trash2,
  Send,
  Layers,
  Scale,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MessageSquareWarning,
  MessageSquareText,
  Settings2,
} from "lucide-react";
import { MhSyncBufferBadge } from "./MhSyncBufferBadge";
import { Employee, Vehicle, VehicleAssignment } from "../types/officer";
import {
  MH_TEAMS,
  MH_SHIFTS,
  MH_WORK_AREAS,
  MhDailyDutyRecord,
  MhDeliveryPointRecord,
  MhFgQuickOptionRecord,
  MhFgQuickOptionType,
  MhRmProductType,
  MhTransferRecord,
  MhTransferScope,
  MhTransferStatus,
  isRmTransferRecord,
  loadCachedMhDailyDuties,
  loadCachedMhDeliveryPoints,
  loadCachedMhFgQuickOptions,
  extractUniqueDeliveryPointNames,
  subscribeToMhTransfers,
  subscribeToMhDailyDuties,
  subscribeToMhDeliveryPoints,
  subscribeToMhFgQuickOptions,
  fetchMhTransfersOnce,
  fetchMhDailyDutiesOnce,
  fetchMhDeliveryPointsOnce,
  fetchMhFgQuickOptionsOnce,
  saveMhTransferToCloud,
  saveMhTransfersBatchToCloud,
  saveMhFgQuickOptionsBatchToCloud,
  deleteMhTransferFromCloud,
  getForkliftCloudRealtimeEnabled,
  setForkliftCloudRealtimeEnabled,
  subscribeForkliftCloudRealtimeMode,
} from "../services/forkliftDataService";
import { markSlitPickListBatchesDelivered } from "../services/slitDataService";
import { markCoilStagingBatchesDelivered } from "../services/coilDataService";
import {
  appendWmsActivityLog,
  getActiveRecorderDisplay,
} from "../services/authWorkforceService";
import { useAuth } from "../contexts/AuthContext";
import {
  showConfirmDialog,
  showErrorAlert,
  showSuccessAlert,
  showWarningAlert,
} from "../utils/swalUtils";
import { getVehicleTypeDisplayLabel, isTrailerVehicle } from "../utils/vehicleHelpers";

type TransportTransferRecord = MhTransferRecord;

interface TransportOperationsProps {
  vehicles: Vehicle[];
  assignments: VehicleAssignment[];
  employees?: Employee[];
  onNavigateToAssignments?: () => void;
  onNavigateToVehicles?: () => void;
}

interface QueuedTripDraft {
  queueId: string;
  workingDate: string;
  workingTime: string;
  isDateTimeEdited: boolean;
  driverName: string;
  vehicleNumber: string;
  trailerNumber?: string;
  workArea: string;
  shift: string;
  team: string;
  itemName: string;
  transferType: string;
  originFacility: string;
  destinationFacility: string;
  fullBundles: number;
  weightPerBundleKg: number;
  remainderWeightKg: number;
  totalBundles: number;
  totalWeightKg: number;
  tripCount: number;
  notes: string;
}

const SLA_LIMIT_SECONDS = 20 * 60; // 1200 seconds (20 minutes)
const TRANSFER_PAGE_SIZE = 30;
const LAST_VEHICLE_STORAGE_KEY = "tmt_mh_last_vehicle_v1";

const QUICK_PRODUCTS = ["ท่อดำ", "แป็บแบน", "เหล็กแผ่น", "เหล็กตัวซี"];
const QUICK_TRANSFER_TYPES = ["FG", "งาน Stock", "ทั่วไป", "งานฝาก"];
const QUICK_BUILDINGS = ["อาคาร A", "อาคาร B", "อาคาร C", "ลานพักสินค้า"];
const QUICK_TRIP_COUNTS = [1, 2, 3, 4, 5];
const DELAY_REASON_PRESETS = [
  "รอคิวหน้าเครื่องจักร / จุดลงสินค้า",
  "รอเอกสาร / ใบสั่งเบิกไม่พร้อม",
  "พื้นที่จัดเก็บเต็ม / ต้องจัดเรียงใหม่",
  "รถโฟล์คลิฟท์ติดภารกิจ / รอรถว่าง",
  "รถเสีย / ปัญหาอุปกรณ์ขนย้าย",
  "เส้นทางติดขัด / รอคิวรถบรรทุก",
  "สินค้าอยู่ด้านใน / ต้องรื้อสต๊อก",
];

// ============================================================================
// SAP Fiori Horizon / Quartz Enterprise Control Tokens
// ============================================================================
const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_LABEL =
  "mb-1 flex items-center gap-1.5 truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200";
const FIORI_BTN_BASE =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3.5 !text-[12.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:border-[#075985] dark:hover:bg-[#075985]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_SUCCESS = `${FIORI_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:text-white dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
const FIORI_BTN_DANGER_GHOST = `${FIORI_BTN_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:border-[#ef4444] dark:hover:bg-[#3b121b]`;
const FIORI_BTN_DANGER = `${FIORI_BTN_BASE} border-[#bb0000] bg-[#bb0000] text-white hover:border-[#991b1b] hover:bg-[#991b1b]`;
const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[12px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_SUCCESS = `${FIORI_BTN_COMPACT_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_COMPACT_CRITICAL = `${FIORI_BTN_COMPACT_BASE} border-[#d97706] bg-[#fffbeb] text-[#b45309] hover:border-[#b45309] hover:bg-[#fef3c7] dark:border-amber-600/80 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:border-amber-500 dark:hover:bg-amber-950/80`;
const FIORI_BTN_COMPACT_NOTE_DONE = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf]/50 bg-[#edf7fb] text-[#075985] hover:border-[#087eaf] hover:bg-[#dff1fa] dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:border-sky-500 dark:hover:bg-sky-950/80`;
const FIORI_CONTROL_INPUT =
  "h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const FIORI_CONTROL_SELECT = `${FIORI_CONTROL_INPUT} cursor-pointer`;

function escapeHtmlText(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getLocalDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getLocalTimeHmStr(date = new Date()): string {
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${min}`;
}

function getLocalTimeHmsStr(date = new Date()): string {
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  const s = String(date.getSeconds()).padStart(2, "0");
  return `${h}:${min}:${s}`;
}

function parseRecordStartMs(record: TransportTransferRecord): number | null {
  if (typeof record.startTimeMs === "number" && !isNaN(record.startTimeMs) && record.startTimeMs > 0) {
    return record.startTimeMs;
  }
  if (record.workingDate && record.startTime) {
    const normalizedTime = record.startTime.length === 5 ? `${record.startTime}:00` : record.startTime;
    const parsed = new Date(`${record.workingDate}T${normalizedTime}`).getTime();
    if (!isNaN(parsed)) return parsed;
  }
  if (record.createdAt) {
    const parsed = new Date(record.createdAt.replace(" ", "T")).getTime();
    if (!isNaN(parsed)) return parsed;
  }
  return null;
}

function formatDurationClock(totalSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatDurationThai(totalSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  if (mins === 0) return `${secs} วินาที`;
  if (secs === 0) return `${mins} นาที`;
  return `${mins} นาที ${secs} วิ`;
}

function getRecordWeightKg(record: TransportTransferRecord): number {
  if (typeof record.totalWeightKg === "number" && !isNaN(record.totalWeightKg)) {
    return record.totalWeightKg;
  }
  if (
    typeof record.fullBundles === "number" &&
    typeof record.weightPerBundleKg === "number"
  ) {
    return record.fullBundles * record.weightPerBundleKg + (record.remainderWeightKg || 0);
  }
  if (typeof record.weightTon === "number" && !isNaN(record.weightTon)) {
    return Math.round(record.weightTon * 1000);
  }
  return 0;
}

function getRecordDurationSeconds(record: TransportTransferRecord, nowMs: number): number {
  if (record.status === "Completed") {
    if (typeof record.durationSeconds === "number" && !isNaN(record.durationSeconds)) {
      return Math.max(0, Math.round(record.durationSeconds));
    }
    if (typeof record.startTimeMs === "number" && typeof record.endTimeMs === "number") {
      return Math.max(0, Math.round((record.endTimeMs - record.startTimeMs) / 1000));
    }
    if (typeof record.durationMinutes === "number" && !isNaN(record.durationMinutes)) {
      return Math.max(0, Math.round(record.durationMinutes * 60));
    }
    return 0;
  }
  if (record.status === "Cancelled") {
    return typeof record.durationSeconds === "number" ? record.durationSeconds : 0;
  }
  const startMs = parseRecordStartMs(record);
  if (!startMs) return 0;
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

function isRecordOverdue(record: TransportTransferRecord, nowMs: number): boolean {
  if (record.status === "Cancelled") return false;
  if (record.status === "Completed" && typeof record.isSlaOverdue === "boolean") {
    return record.isSlaOverdue;
  }
  return getRecordDurationSeconds(record, nowMs) > SLA_LIMIT_SECONDS;
}

function getStatusBadgeInfo(status: MhTransferStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case "In Transit":
      return {
        label: "อยู่ระหว่างการส่ง",
        classes:
          "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
      };
    case "Pending":
      return {
        label: "รอดำเนินการ",
        classes:
          "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
      };
    case "Completed":
      return {
        label: "จบงานแล้ว (Completed)",
        classes:
          "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
      };
    case "Cancelled":
      return {
        label: "ยกเลิก",
        classes:
          "bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
      };
  }
}

function getTeamTagClass(team?: string): string {
  if (team === "ทีม A") {
    return "bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-200";
  }
  if (team === "ทีม B") {
    return "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200";
  }
  if (team === "ทีม C") {
    return "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200";
  }
  return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200";
}

export function TransportOperations({
  vehicles,
  employees = [],
  onNavigateToAssignments,
  onNavigateToVehicles,
}: TransportOperationsProps) {
  const { currentUser } = useAuth();
  const [transfers, setTransfers] = useState<TransportTransferRecord[]>([]);
  const [dailyDuties, setDailyDuties] = useState<MhDailyDutyRecord[]>(() =>
    loadCachedMhDailyDuties()
  );
  const [deliveryPoints, setDeliveryPoints] = useState<MhDeliveryPointRecord[]>(() =>
    loadCachedMhDeliveryPoints()
  );
  const [fgQuickOptions, setFgQuickOptions] = useState<MhFgQuickOptionRecord[]>(() =>
    loadCachedMhFgQuickOptions()
  );
  const [cloudRealtime, setCloudRealtime] = useState<boolean>(() =>
    getForkliftCloudRealtimeEnabled()
  );
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Real-time ticking clock for 20-minute SLA timer
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Main Scope Tab: FG (Finished Goods) vs RM (Raw Material auto-synced from Pick List)
  const [activeScopeTab, setActiveScopeTab] = useState<MhTransferScope>("FG");
  const [rmProductFilter, setRmProductFilter] = useState<"All" | MhRmProductType>("All");

  // Quick Entry Form toggle (hidden by default)
  const [isQuickFormExpanded, setIsQuickFormExpanded] = useState<boolean>(false);

  // History Table Status Group collapse state & per-group pagination (30 items/page)
  const [expandedStatusGroups, setExpandedStatusGroups] = useState<{
    inProgress: boolean;
    completed: boolean;
    cancelled: boolean;
  }>({
    inProgress: false,
    completed: false,
    cancelled: false,
  });
  const [groupPages, setGroupPages] = useState<{
    inProgress: number;
    completed: number;
    cancelled: number;
  }>({
    inProgress: 1,
    completed: 1,
    cancelled: 1,
  });

  // RM Driver/Vehicle auto-filled & editable confirmation state
  const [rmDriverName, setRmDriverName] = useState<string>("");
  const [rmVehicleNumber, setRmVehicleNumber] = useState<string>("");
  const [rmShift, setRmShift] = useState<string>(MH_SHIFTS[0]);
  const [rmTeam, setRmTeam] = useState<string>(MH_TEAMS[0]);
  const [rmConfirmTarget, setRmConfirmTarget] = useState<TransportTransferRecord | null>(null);
  const [rmConfirmNotes, setRmConfirmNotes] = useState<string>("");
  const [isConfirmingRm, setIsConfirmingRm] = useState<boolean>(false);
  const rmDriverTouchedRef = useRef<boolean>(false);

  // Quick Transfer Entry State
  const [workingDate, setWorkingDate] = useState<string>(() => getLocalDateStr());
  const [workingTime, setWorkingTime] = useState<string>(() => getLocalTimeHmStr());
  const [isDateTimeEdited, setIsDateTimeEdited] = useState<boolean>(false);

  const loggedInDriverName = useMemo(
    () =>
      currentUser?.employeeName?.trim() ||
      currentUser?.employeeId?.trim() ||
      "",
    [currentUser]
  );
  const drivableVehicles = useMemo(
    () => vehicles.filter((v) => !isTrailerVehicle(v)),
    [vehicles]
  );

  const trailerVehicles = useMemo(
    () => vehicles.filter((v) => isTrailerVehicle(v) && v.activeStatus !== "Inactive"),
    [vehicles]
  );

  const driverName = loggedInDriverName;
  const [vehicleNumber, setVehicleNumber] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = window.localStorage.getItem(LAST_VEHICLE_STORAGE_KEY);
        if (saved) return saved;
      } catch {
        // ignore
      }
    }
    return vehicles.find((v) => !isTrailerVehicle(v))?.vehicleId || "";
  });
  const [trailerNumber, setTrailerNumber] = useState<string>("");
  const [isCustomTrailerMode, setIsCustomTrailerMode] = useState<boolean>(false);

  // Duty-linked fields (auto-filled when matched, or manually selectable)
  const [workArea, setWorkArea] = useState<string>("อาคาร A");
  const [shift, setShift] = useState<string>(MH_SHIFTS[0]);
  const [team, setTeam] = useState<string>(MH_TEAMS[0]);
  const [manualDutyOverride, setManualDutyOverride] = useState<boolean>(false);

  const [itemName, setItemName] = useState<string>("");
  const [isCustomProductMode, setIsCustomProductMode] = useState<boolean>(false);
  const [transferType, setTransferType] = useState<string>("");
  const [isCustomTransferTypeMode, setIsCustomTransferTypeMode] = useState<boolean>(false);
  const [originFacility, setOriginFacility] = useState<string>("");
  const [isCustomOriginMode, setIsCustomOriginMode] = useState<boolean>(false);
  const [destinationFacility, setDestinationFacility] = useState<string>("");
  const [isCustomDestMode, setIsCustomDestMode] = useState<boolean>(false);

  // Product -> Transfer Type Mapping Configuration Modal state
  const [isTransferTypeRuleModalOpen, setIsTransferTypeRuleModalOpen] = useState<boolean>(false);
  const [ruleDraftMap, setRuleDraftMap] = useState<Record<string, string>>({});
  const [ruleDraftProducts, setRuleDraftProducts] = useState<string[]>([]);
  const [ruleDraftTransferTypes, setRuleDraftTransferTypes] = useState<string[]>([]);
  const [newRuleGroupInput, setNewRuleGroupInput] = useState<string>("");
  const [newRuleProductInput, setNewRuleProductInput] = useState<string>("");
  const [newRuleProductGroup, setNewRuleProductGroup] = useState<string>("FG");
  const [isSavingTransferTypeRules, setIsSavingTransferTypeRules] = useState<boolean>(false);
  const lastAutoAppliedProductRef = useRef<string>("");

  // 3-field Weight Calculator (blank by default for clean entry)
  const [fullBundlesInput, setFullBundlesInput] = useState<string>("");
  const [weightPerBundleInput, setWeightPerBundleInput] = useState<string>("");
  const [remainderWeightInput, setRemainderWeightInput] = useState<string>("");

  // Multi-trip batch & queue
  const [tripCount, setTripCount] = useState<number>(1);
  const [notes, setNotes] = useState<string>("");
  const [queuedTrips, setQueuedTrips] = useState<QueuedTripDraft[]>([]);
  const [showOptionalFields, setShowOptionalFields] = useState<boolean>(false);

  // History Filters & Detail Modal
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [teamFilter, setTeamFilter] = useState<string>("All");
  const [shiftFilter, setShiftFilter] = useState<string>("All");
  const [selectedRecord, setSelectedRecord] = useState<TransportTransferRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [delayReasonTarget, setDelayReasonTarget] = useState<TransportTransferRecord | null>(null);
  const [delayReasonText, setDelayReasonText] = useState<string>("");
  const [isSavingDelayReason, setIsSavingDelayReason] = useState<boolean>(false);

  // Reset pagination to page 1 when filters or scope tab change
  useEffect(() => {
    setGroupPages({ inProgress: 1, completed: 1, cancelled: 1 });
  }, [activeScopeTab, searchQuery, statusFilter, teamFilter, shiftFilter]);

  const lastAppliedDutyKeyRef = useRef<string>("");

  // Subscribe to cloud real-time toggle
  useEffect(() => {
    const unsubMode = subscribeForkliftCloudRealtimeMode((enabled) => {
      setCloudRealtime(enabled);
    });
    return () => unsubMode();
  }, []);

  const operationalStartDate = useMemo(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() - 60);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
      dt.getDate()
    ).padStart(2, "0")}`;
  }, []);

  // Subscribe to mh_transfers, mh_daily_duty & mh_delivery_points ONLY while mounted (rolling 60-day window)
  useEffect(() => {
    const rangeOpts = { startDate: operationalStartDate };
    const unsubTransfers = subscribeToMhTransfers(
      (cloudRecords) => {
        setTransfers(cloudRecords);
      },
      undefined,
      rangeOpts
    );
    const unsubDuties = subscribeToMhDailyDuties(
      (cloudDuties) => {
        setDailyDuties(cloudDuties);
      },
      undefined,
      rangeOpts
    );
    const unsubDeliveryPoints = subscribeToMhDeliveryPoints((cloudPoints) => {
      setDeliveryPoints(cloudPoints);
    });
    const unsubFgQuickOptions = subscribeToMhFgQuickOptions((cloudOptions) => {
      setFgQuickOptions(cloudOptions);
    });
    return () => {
      unsubTransfers();
      unsubDuties();
      unsubDeliveryPoints();
      unsubFgQuickOptions();
    };
  }, [cloudRealtime, operationalStartDate]);

  const configuredDeliveryPointNames = useMemo(
    () => extractUniqueDeliveryPointNames(deliveryPoints),
    [deliveryPoints]
  );

  const productOptions = useMemo(() => {
    const result: string[] = [];
    const seen = new Set<string>();
    const addOption = (val: string) => {
      const clean = val.trim();
      if (!clean || clean === "อื่นๆ" || clean === "-") return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      result.push(clean);
    };
    QUICK_PRODUCTS.forEach(addOption);
    fgQuickOptions.forEach((opt) => {
      if (opt.optionType === "product") addOption(opt.value);
    });
    return result;
  }, [fgQuickOptions]);

  const productTransferTypeMap = useMemo(() => {
    const map: Record<string, string> = {};
    fgQuickOptions.forEach((opt) => {
      if (opt.optionType === "product" && opt.value?.trim() && opt.defaultTransferType?.trim()) {
        map[opt.value.trim().toLowerCase()] = opt.defaultTransferType.trim();
      }
    });
    return map;
  }, [fgQuickOptions]);

  const transferTypeOptions = useMemo(() => {
    const result: string[] = [];
    const seen = new Set<string>();
    const addOption = (val: string) => {
      const clean = val.trim();
      if (!clean || clean === "อื่นๆ" || clean === "-") return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      result.push(clean);
    };
    QUICK_TRANSFER_TYPES.forEach(addOption);
    fgQuickOptions.forEach((opt) => {
      if (opt.optionType === "transfer_type") addOption(opt.value);
      if (opt.optionType === "product" && opt.defaultTransferType?.trim()) {
        addOption(opt.defaultTransferType);
      }
    });
    return result;
  }, [fgQuickOptions]);

  const matchedAutoTransferType = useMemo(
    () => productTransferTypeMap[itemName.trim().toLowerCase()] || "",
    [productTransferTypeMap, itemName]
  );

  // Auto-apply configured Transfer Type when rules load initially or when a mapped product is active
  useEffect(() => {
    const cleanProd = itemName.trim().toLowerCase();
    if (!cleanProd) return;
    const mapped = productTransferTypeMap[cleanProd];
    if (!mapped) return;
    const syncKey = `${cleanProd}=>${mapped}`;
    if (lastAutoAppliedProductRef.current === syncKey) return;
    lastAutoAppliedProductRef.current = syncKey;
    setTransferType(mapped);
    setIsCustomTransferTypeMode(false);
  }, [itemName, productTransferTypeMap]);

  const facilityOptions = useMemo(() => {
    const base =
      configuredDeliveryPointNames.length > 0
        ? configuredDeliveryPointNames
        : [
            ...QUICK_BUILDINGS,
            ...MH_WORK_AREAS.filter((a) => !QUICK_BUILDINGS.includes(a)),
          ];
    const result: string[] = [];
    const seen = new Set<string>();
    const addOption = (val: string) => {
      const clean = val.trim();
      if (!clean || clean === "อื่นๆ" || clean === "-") return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      result.push(clean);
    };
    base.forEach(addOption);
    fgQuickOptions.forEach((opt) => {
      if (opt.optionType === "origin" || opt.optionType === "destination") {
        addOption(opt.value);
      }
    });
    return result;
  }, [configuredDeliveryPointNames, fgQuickOptions]);

  // Persist last used vehicle locally
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (vehicleNumber.trim()) {
        window.localStorage.setItem(LAST_VEHICLE_STORAGE_KEY, vehicleNumber.trim());
      }
    } catch {
      // ignore storage error
    }
  }, [vehicleNumber]);

  // Auto-keep quick date/time synced to current minute while untouched
  useEffect(() => {
    if (isDateTimeEdited) return;
    const syncTimer = window.setInterval(() => {
      const now = new Date();
      setWorkingDate(getLocalDateStr(now));
      setWorkingTime(getLocalTimeHmStr(now));
    }, 15000);
    return () => window.clearInterval(syncTimer);
  }, [isDateTimeEdited]);

  // Match Daily Duty Assignment for logged-in driver & workingDate
  const matchedDailyDuty = useMemo(() => {
    const cleanDriver = driverName.trim().toLowerCase();
    const cleanEmpId = (currentUser?.employeeId || "").trim().toLowerCase();
    if (!cleanDriver && !cleanEmpId) return null;
    const isDutyForLoggedInUser = (d: MhDailyDutyRecord) =>
      (cleanEmpId && (d.employeeId || "").trim().toLowerCase() === cleanEmpId) ||
      (cleanDriver && d.employeeName.trim().toLowerCase() === cleanDriver);

    const targetDate = workingDate || getLocalDateStr();
    const exactDateMatch = dailyDuties.find(
      (d) => d.workingDate === targetDate && isDutyForLoggedInUser(d)
    );
    if (exactDateMatch) return exactDateMatch;

    // Fallback to today's date if workingDate differs or vice versa
    const todayStr = getLocalDateStr();
    if (targetDate !== todayStr) {
      return (
        dailyDuties.find(
          (d) => d.workingDate === todayStr && isDutyForLoggedInUser(d)
        ) || null
      );
    }
    return null;
  }, [dailyDuties, driverName, currentUser?.employeeId, workingDate]);

  // Auto-fill vehicle, workArea, shift, team when matchedDailyDuty changes (keep manual route fields blank)
  useEffect(() => {
    if (!matchedDailyDuty) {
      lastAppliedDutyKeyRef.current = "";
      return;
    }
    const key = `${matchedDailyDuty.id}__${matchedDailyDuty.updatedAt}`;
    if (lastAppliedDutyKeyRef.current === key) return;
    lastAppliedDutyKeyRef.current = key;

    const assignedVeh =
      matchedDailyDuty.vehicleNumber && matchedDailyDuty.vehicleNumber !== "-"
        ? matchedDailyDuty.vehicleNumber
        : "";
    setVehicleNumber(assignedVeh);
    setWorkArea(matchedDailyDuty.workArea || "อาคาร A");
    setShift(matchedDailyDuty.shift || MH_SHIFTS[0]);
    setTeam(matchedDailyDuty.team || MH_TEAMS[0]);
    setManualDutyOverride(false);
  }, [matchedDailyDuty]);

  // Distinct driver list for RM delivery confirmation (today's duty + Fleet employees + logged-in user)
  const rmDriverOptions = useMemo(() => {
    const todayYmd = getLocalDateStr();
    const names = new Set<string>();
    if (loggedInDriverName.trim()) names.add(loggedInDriverName.trim());
    dailyDuties.forEach((d) => {
      if (d.workingDate === todayYmd && d.employeeName?.trim()) {
        names.add(d.employeeName.trim());
      }
    });
    employees.forEach((emp) => {
      if (emp.employmentStatus !== "Inactive" && emp.employeeName?.trim()) {
        names.add(emp.employeeName.trim());
      }
    });
    return Array.from(names);
  }, [loggedInDriverName, dailyDuties, employees]);

  const findDutyForDriverName = (targetName: string): MhDailyDutyRecord | null => {
    const clean = targetName.trim().toLowerCase();
    const todayStr = getLocalDateStr();
    const isLoggedIn =
      clean.length > 0 && clean === loggedInDriverName.trim().toLowerCase();
    const cleanEmpId = isLoggedIn
      ? (currentUser?.employeeId || "").trim().toLowerCase()
      : "";
    if (!clean && !cleanEmpId) return null;

    const matchesDriver = (d: MhDailyDutyRecord) =>
      (cleanEmpId && (d.employeeId || "").trim().toLowerCase() === cleanEmpId) ||
      (clean && d.employeeName.trim().toLowerCase() === clean);

    return (
      dailyDuties.find((d) => d.workingDate === todayStr && matchesDriver(d)) ||
      dailyDuties.find((d) => matchesDriver(d)) ||
      null
    );
  };

  // Auto-sync RM driver/vehicle defaults from logged-in user & today's duty until user overrides
  useEffect(() => {
    if (rmDriverTouchedRef.current) return;
    const defaultDriver = loggedInDriverName || rmDriverOptions[0] || "";
    if (defaultDriver) {
      setRmDriverName(defaultDriver);
    }
    const duty = matchedDailyDuty || (defaultDriver ? findDutyForDriverName(defaultDriver) : null);
    if (duty) {
      setRmVehicleNumber(
        duty.vehicleNumber && duty.vehicleNumber !== "-" ? duty.vehicleNumber : vehicleNumber || ""
      );
      setRmShift(duty.shift || MH_SHIFTS[0]);
      setRmTeam(duty.team || MH_TEAMS[0]);
    } else if (vehicleNumber) {
      setRmVehicleNumber(vehicleNumber);
    }
  }, [loggedInDriverName, matchedDailyDuty, vehicleNumber, rmDriverOptions]);

  const handleSelectRmDriver = (nextDriver: string) => {
    rmDriverTouchedRef.current = true;
    setRmDriverName(nextDriver);
    const duty = findDutyForDriverName(nextDriver);
    if (duty) {
      if (duty.vehicleNumber && duty.vehicleNumber !== "-") {
        setRmVehicleNumber(duty.vehicleNumber);
      }
      if (duty.shift) setRmShift(duty.shift);
      if (duty.team) setRmTeam(duty.team);
    }
  };

  const handleSwitchScopeTab = (nextTab: MhTransferScope) => {
    setActiveScopeTab(nextTab);
    if (nextTab === "RM") {
      setExpandedStatusGroups((prev) => ({
        ...prev,
        inProgress: true,
      }));
    }
  };

  // Split transfers cleanly into FG vs RM
  const fgTransfers = useMemo(
    () => transfers.filter((t) => !isRmTransferRecord(t)),
    [transfers]
  );
  const rmTransfers = useMemo(
    () => transfers.filter((t) => isRmTransferRecord(t)),
    [transfers]
  );
  const scopedTransfers = useMemo(
    () => (activeScopeTab === "RM" ? rmTransfers : fgTransfers),
    [activeScopeTab, rmTransfers, fgTransfers]
  );

  const fgActiveCount = useMemo(
    () => fgTransfers.filter((t) => t.status === "In Transit" || t.status === "Pending").length,
    [fgTransfers]
  );
  const rmActiveCount = useMemo(
    () => rmTransfers.filter((t) => t.status === "In Transit" || t.status === "Pending").length,
    [rmTransfers]
  );

  // Live 1-second timer tick while there are active transfers in either FG or RM
  const allActiveTransfersCount = fgActiveCount + rmActiveCount;
  const activeTransfers = useMemo(
    () => scopedTransfers.filter((t) => t.status === "In Transit" || t.status === "Pending"),
    [scopedTransfers]
  );

  useEffect(() => {
    if (allActiveTransfersCount === 0) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [allActiveTransfersCount]);

  // Auto-dismiss feedback banner
  useEffect(() => {
    if (!feedbackBanner) return;
    const timer = window.setTimeout(() => setFeedbackBanner(null), 4500);
    return () => window.clearTimeout(timer);
  }, [feedbackBanner]);

  // Live Weight Calculation
  const fullBundles = Math.max(0, Math.floor(Number(fullBundlesInput) || 0));
  const weightPerBundleKg = Math.max(0, Number(weightPerBundleInput) || 0);
  const remainderWeightKg = Math.max(0, Number(remainderWeightInput) || 0);
  const hasRemainderBundle = remainderWeightKg > 0;
  const totalBundles = fullBundles + (hasRemainderBundle ? 1 : 0);
  const fullBundlesWeightKg = fullBundles * weightPerBundleKg;
  const totalWeightKg = Number((fullBundlesWeightKg + remainderWeightKg).toFixed(2));
  const totalWeightTon = Number((totalWeightKg / 1000).toFixed(3));

  const handleManualReload = async () => {
    setIsRefreshing(true);
    try {
      const rangeOpts = { startDate: operationalStartDate, forceRefresh: true };
      const [latestTransfers, latestDuties, latestDeliveryPoints, latestFgQuickOptions] =
        await Promise.all([
          fetchMhTransfersOnce(rangeOpts),
          fetchMhDailyDutiesOnce(rangeOpts),
          fetchMhDeliveryPointsOnce(true),
          fetchMhFgQuickOptionsOnce(true),
        ]);
      setTransfers(latestTransfers);
      setDailyDuties(latestDuties);
      setDeliveryPoints(latestDeliveryPoints);
      setFgQuickOptions(latestFgQuickOptions);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleResetToCurrentTime = () => {
    const now = new Date();
    setWorkingDate(getLocalDateStr(now));
    setWorkingTime(getLocalTimeHmStr(now));
    setIsDateTimeEdited(false);
  };

  const handleSwapFacilities = () => {
    const prevOrigin = originFacility;
    const prevCustomOrigin = isCustomOriginMode;
    setOriginFacility(destinationFacility);
    setDestinationFacility(prevOrigin);
    setIsCustomOriginMode(isCustomDestMode);
    setIsCustomDestMode(prevCustomOrigin);
  };

  const applyProductValue = (nextProduct: string) => {
    setItemName(nextProduct);
    const cleanKey = nextProduct.trim().toLowerCase();
    const mapped = cleanKey ? productTransferTypeMap[cleanKey] : "";
    if (mapped) {
      lastAutoAppliedProductRef.current = `${cleanKey}=>${mapped}`;
      setTransferType(mapped);
      setIsCustomTransferTypeMode(false);
    }
  };

  const openTransferTypeRuleModal = () => {
    const initialMap: Record<string, string> = {};
    productOptions.forEach((prod) => {
      initialMap[prod] = productTransferTypeMap[prod.trim().toLowerCase()] || "";
    });
    setRuleDraftProducts([...productOptions]);
    setRuleDraftMap(initialMap);
    setRuleDraftTransferTypes([...transferTypeOptions]);
    setNewRuleGroupInput("");
    setNewRuleProductInput("");
    setNewRuleProductGroup(transferTypeOptions[0] || "FG");
    setIsTransferTypeRuleModalOpen(true);
  };

  const handleAddRuleGroupOption = () => {
    const clean = newRuleGroupInput.trim();
    if (!clean || clean === "อื่นๆ" || clean === "-") return;
    if (!ruleDraftTransferTypes.some((t) => t.trim().toLowerCase() === clean.toLowerCase())) {
      setRuleDraftTransferTypes((prev) => [...prev, clean]);
    }
    setNewRuleProductGroup(clean);
    setNewRuleGroupInput("");
  };

  const handleAddRuleProductRow = () => {
    const cleanProd = newRuleProductInput.trim();
    if (!cleanProd || cleanProd === "อื่นๆ" || cleanProd === "-") return;
    const existing = ruleDraftProducts.find(
      (p) => p.trim().toLowerCase() === cleanProd.toLowerCase()
    );
    const targetName = existing || cleanProd;
    if (!existing) {
      setRuleDraftProducts((prev) => [...prev, targetName]);
    }
    setRuleDraftMap((prev) => ({
      ...prev,
      [targetName]: newRuleProductGroup.trim(),
    }));
    setNewRuleProductInput("");
  };

  const handleSaveTransferTypeRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingTransferTypeRules) return;
    setIsSavingTransferTypeRules(true);
    try {
      const recorder = getActiveRecorderDisplay(driverName.trim()).label;
      const payloadsToSave: Array<{
        optionType: MhFgQuickOptionType;
        value: string;
        defaultTransferType?: string;
        createdBy?: string;
      }> = [];

      // Save any custom transfer type group names added in the modal
      const builtInTypesLower = new Set(QUICK_TRANSFER_TYPES.map((t) => t.toLowerCase()));
      ruleDraftTransferTypes.forEach((groupName) => {
        const clean = groupName.trim();
        if (!clean || clean === "อื่นๆ" || clean === "-") return;
        if (!builtInTypesLower.has(clean.toLowerCase())) {
          payloadsToSave.push({
            optionType: "transfer_type",
            value: clean,
            createdBy: recorder,
          });
        }
      });

      // Save product -> defaultTransferType mappings (including clearing previous mapping to "")
      const existingCustomProducts = new Set(
        fgQuickOptions
          .filter((o) => o.optionType === "product")
          .map((o) => o.value.trim().toLowerCase())
      );

      ruleDraftProducts.forEach((prodName) => {
        const cleanProd = prodName.trim();
        if (!cleanProd || cleanProd === "อื่นๆ" || cleanProd === "-") return;
        const assignedGroup = (ruleDraftMap[prodName] || "").trim();
        const prevMapped = productTransferTypeMap[cleanProd.toLowerCase()] || "";
        const isExistingDoc = existingCustomProducts.has(cleanProd.toLowerCase());
        const isNewProduct = !productOptions.some(
          (p) => p.trim().toLowerCase() === cleanProd.toLowerCase()
        );
        if (assignedGroup !== prevMapped || isNewProduct || (isExistingDoc && assignedGroup)) {
          payloadsToSave.push({
            optionType: "product",
            value: cleanProd,
            defaultTransferType: assignedGroup,
            createdBy: recorder,
          });
        }
      });

      if (payloadsToSave.length > 0) {
        const savedPayloads = await saveMhFgQuickOptionsBatchToCloud(payloadsToSave);
        if (savedPayloads.length > 0) {
          const savedIds = new Set(savedPayloads.map((p) => p.id));
          setFgQuickOptions((prev) => [
            ...savedPayloads,
            ...prev.filter((item) => !savedIds.has(item.id)),
          ]);
        }
      }

      // Immediately update active form's transferType if current product has a mapping
      const activeKey = itemName.trim().toLowerCase();
      const matchedEntry = Object.entries(ruleDraftMap).find(
        ([k]) => k.trim().toLowerCase() === activeKey
      );
      if (matchedEntry && matchedEntry[1].trim()) {
        const nextType = matchedEntry[1].trim();
        lastAutoAppliedProductRef.current = `${activeKey}=>${nextType}`;
        setTransferType(nextType);
        setIsCustomTransferTypeMode(false);
      }

      setIsTransferTypeRuleModalOpen(false);
      setFeedbackBanner({
        type: "success",
        text: "บันทึกการตั้งค่ากลุ่มประเภทการย้ายตามสินค้าลงฐานข้อมูลเรียบร้อยแล้ว",
      });
    } catch {
      setFeedbackBanner({
        type: "error",
        text: "ไม่สามารถบันทึกการตั้งค่าได้ กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setIsSavingTransferTypeRules(false);
    }
  };

  const persistCustomQuickOptionsFromDrafts = async (
    drafts: QueuedTripDraft[],
    syncFormSelection = true
  ) => {
    if (drafts.length === 0) return;
    const existingProductKeys = new Set(productOptions.map((v) => v.trim().toLowerCase()));
    const existingFacilityKeys = new Set(facilityOptions.map((v) => v.trim().toLowerCase()));
    const existingTransferTypeKeys = new Set(transferTypeOptions.map((v) => v.trim().toLowerCase()));
    const recorder = getActiveRecorderDisplay(driverName.trim()).label;

    const toSave: Array<{ optionType: MhFgQuickOptionType; value: string; createdBy: string }> = [];
    const seenBatchKeys = new Set<string>();

    const queueCandidate = (optionType: MhFgQuickOptionType, rawValue: string) => {
      const clean = rawValue.trim();
      if (!clean || clean === "อื่นๆ" || clean === "-") return;
      const lower = clean.toLowerCase();
      if (optionType === "product" && existingProductKeys.has(lower)) return;
      if (
        (optionType === "origin" || optionType === "destination") &&
        existingFacilityKeys.has(lower)
      ) {
        return;
      }
      if (optionType === "transfer_type" && existingTransferTypeKeys.has(lower)) return;
      const batchKey = `${optionType}:${lower}`;
      if (seenBatchKeys.has(batchKey)) return;
      seenBatchKeys.add(batchKey);
      toSave.push({ optionType, value: clean, createdBy: recorder });
    };

    drafts.forEach((draft) => {
      queueCandidate("product", draft.itemName);
      queueCandidate("origin", draft.originFacility);
      queueCandidate("destination", draft.destinationFacility);
      queueCandidate("transfer_type", draft.transferType);
    });

    if (toSave.length === 0) return;

    try {
      const savedPayloads = await saveMhFgQuickOptionsBatchToCloud(toSave);
      if (savedPayloads.length > 0) {
        const savedIds = new Set(savedPayloads.map((p) => p.id));
        setFgQuickOptions((prev) => [
          ...savedPayloads,
          ...prev.filter((item) => !savedIds.has(item.id)),
        ]);

        if (syncFormSelection) {
          const currentProductClean = itemName.trim().toLowerCase();
          if (
            savedPayloads.some(
              (p) => p.optionType === "product" && p.value.trim().toLowerCase() === currentProductClean
            )
          ) {
            setItemName(itemName.trim());
            setIsCustomProductMode(false);
          }

          const currentTransferTypeClean = transferType.trim().toLowerCase();
          if (
            savedPayloads.some(
              (p) =>
                p.optionType === "transfer_type" &&
                p.value.trim().toLowerCase() === currentTransferTypeClean
            )
          ) {
            setTransferType(transferType.trim());
            setIsCustomTransferTypeMode(false);
          }

          const currentOriginClean = originFacility.trim().toLowerCase();
          if (
            savedPayloads.some(
              (p) =>
                (p.optionType === "origin" || p.optionType === "destination") &&
                p.value.trim().toLowerCase() === currentOriginClean
            )
          ) {
            setOriginFacility(originFacility.trim());
            setIsCustomOriginMode(false);
          }

          const currentDestClean = destinationFacility.trim().toLowerCase();
          if (
            savedPayloads.some(
              (p) =>
                (p.optionType === "origin" || p.optionType === "destination") &&
                p.value.trim().toLowerCase() === currentDestClean
            )
          ) {
            setDestinationFacility(destinationFacility.trim());
            setIsCustomDestMode(false);
          }
        }
      }
    } catch {
      // Non-blocking: local cache is already updated inside saveMhFgQuickOptionsBatchToCloud
    }
  };

  const validateCurrentForm = (): string | null => {
    if (!driverName.trim()) return "กรุณาระบุชื่อ-สกุลพนักงานขับรถ";
    if (!itemName.trim()) return "กรุณาระบุชื่อสินค้า";
    if (!transferType.trim()) return "กรุณาระบุประเภทการย้าย";
    if (!originFacility.trim() || !destinationFacility.trim()) {
      return "กรุณาระบุทั้งต้นทางและปลายทาง";
    }
    if (totalBundles <= 0 && totalWeightKg <= 0) {
      return "กรุณาระบุจำนวนมัดหรือน้ำหนักอย่างน้อย 1 รายการ";
    }
    return null;
  };

  const buildRecordsFromDraft = (draft: QueuedTripDraft): TransportTransferRecord[] => {
    const nowDate = new Date();
    const startDateObj = draft.isDateTimeEdited
      ? new Date(`${draft.workingDate}T${draft.workingTime.length === 5 ? `${draft.workingTime}:00` : draft.workingTime}`)
      : nowDate;
    const validStartObj = isNaN(startDateObj.getTime()) ? nowDate : startDateObj;
    const startMs = validStartObj.getTime();
    const startTimeStr = getLocalTimeHmsStr(validStartObj);
    const createdStr = `${getLocalDateStr(validStartObj)} ${startTimeStr.slice(0, 5)}`;
    const safeTrips = Math.max(1, Math.min(50, Math.floor(draft.tripCount || 1)));
    const batchGroupId = safeTrips > 1 ? `GRP-${Date.now().toString().slice(-6)}` : undefined;
    const weightTon = Number((draft.totalWeightKg / 1000).toFixed(3));

    const records: TransportTransferRecord[] = [];
    for (let i = 0; i < safeTrips; i++) {
      const uniqueSuffix = `${Date.now().toString().slice(-5)}${Math.floor(Math.random() * 90 + 10)}${i + 1}`;
      const recordId = `TRF-${validStartObj.getFullYear()}-${uniqueSuffix}`;
      records.push({
        id: recordId,
        transferCode: recordId,
        transferScope: "FG",
        originFacility: draft.originFacility.trim(),
        destinationFacility: draft.destinationFacility.trim(),
        sku: "-",
        itemName: draft.itemName.trim(),
        productCategory: draft.transferType.trim() || "งาน Stock",
        transferType: draft.transferType.trim() || "งาน Stock",
        batchNumber: "-",
        palletId: "-",
        quantity: draft.totalBundles,
        unit: "มัด",
        weightTon,
        fullBundles: draft.fullBundles,
        weightPerBundleKg: draft.weightPerBundleKg,
        remainderWeightKg: draft.remainderWeightKg,
        totalBundles: draft.totalBundles,
        totalWeightKg: draft.totalWeightKg,
        startTime: startTimeStr,
        startTimeMs: startMs,
        tripIndex: safeTrips > 1 ? i + 1 : undefined,
        totalTrips: safeTrips > 1 ? safeTrips : undefined,
        batchGroupId,
        recorderName: getActiveRecorderDisplay(draft.driverName.trim()).label,
        workingDate: draft.workingDate,
        status: "In Transit",
        priority: "Normal",
        vehicleNumber: draft.vehicleNumber.trim() || "-",
        trailerNumber: draft.trailerNumber?.trim() || undefined,
        driverName: draft.driverName.trim(),
        workArea: draft.workArea.trim() || draft.originFacility.trim(),
        shift: draft.shift.trim() || MH_SHIFTS[0],
        team: draft.team.trim() || MH_TEAMS[0],
        transportCost: 0,
        notes: draft.notes.trim() || undefined,
        createdAt: createdStr,
        updatedAt: `${getLocalDateStr(nowDate)} ${getLocalTimeHmsStr(nowDate)}`,
      });
    }
    return records;
  };

  const makeCurrentDraft = (queueId: string): QueuedTripDraft => ({
    queueId,
    workingDate,
    workingTime,
    isDateTimeEdited,
    driverName: driverName.trim(),
    vehicleNumber: vehicleNumber.trim() || "-",
    trailerNumber: trailerNumber.trim() || undefined,
    workArea: workArea.trim() || originFacility.trim(),
    shift: shift.trim() || MH_SHIFTS[0],
    team: team.trim() || MH_TEAMS[0],
    itemName: itemName.trim(),
    transferType: transferType.trim() || "งาน Stock",
    originFacility: originFacility.trim(),
    destinationFacility: destinationFacility.trim(),
    fullBundles,
    weightPerBundleKg,
    remainderWeightKg,
    totalBundles,
    totalWeightKg,
    tripCount: Math.max(1, Math.min(50, Math.floor(tripCount || 1))),
    notes: notes.trim(),
  });

  const handleAddToQueue = () => {
    const err = validateCurrentForm();
    if (err) {
      setFeedbackBanner({ type: "error", text: err });
      return;
    }
    const newDraft = makeCurrentDraft(`Q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    setQueuedTrips((prev) => [...prev, newDraft]);
    void persistCustomQuickOptionsFromDrafts([newDraft]);
    setTripCount(1);
    setNotes("");
    setFeedbackBanner({
      type: "success",
      text: `เพิ่มรายการ "${newDraft.itemName}" (${newDraft.tripCount} รอบ) ลงในคิวเตรียมส่งแล้ว`,
    });
  };

  const handleRemoveFromQueue = (queueId: string) => {
    setQueuedTrips((prev) => prev.filter((q) => q.queueId !== queueId));
  };

  const clearQuickTransferForm = () => {
    const now = new Date();
    setTrailerNumber("");
    setIsCustomTrailerMode(false);
    setItemName("");
    setIsCustomProductMode(false);
    lastAutoAppliedProductRef.current = "";
    setTransferType("");
    setIsCustomTransferTypeMode(false);
    setOriginFacility("");
    setIsCustomOriginMode(false);
    setDestinationFacility("");
    setIsCustomDestMode(false);
    setFullBundlesInput("");
    setWeightPerBundleInput("");
    setRemainderWeightInput("");
    setTripCount(1);
    setNotes("");
    setQueuedTrips([]);
    setShowOptionalFields(false);
    setIsDateTimeEdited(false);
    setWorkingDate(getLocalDateStr(now));
    setWorkingTime(getLocalTimeHmStr(now));
  };

  const handleConfirmDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const draftsToCreate: QueuedTripDraft[] = [];

    if (queuedTrips.length > 0) {
      draftsToCreate.push(...queuedTrips);
      const currentValid = validateCurrentForm() === null && totalWeightKg > 0;
      if (currentValid) {
        draftsToCreate.push(makeCurrentDraft("CURRENT"));
      }
    } else {
      const err = validateCurrentForm();
      if (err) {
        setFeedbackBanner({ type: "error", text: err });
        await showWarningAlert({
          title: "กรุณาตรวจสอบข้อมูล",
          text: err,
          confirmButtonText: "ตกลง",
        });
        return;
      }
      draftsToCreate.push(makeCurrentDraft("CURRENT"));
    }

    const allNewRecords = draftsToCreate.flatMap(buildRecordsFromDraft);
    if (allNewRecords.length === 0) return;

    const totalBatchWeightKg = allNewRecords.reduce(
      (sum, rec) => sum + (rec.totalWeightKg || 0),
      0
    );
    const totalBatchBundles = allNewRecords.reduce(
      (sum, rec) => sum + (rec.totalBundles || 0),
      0
    );
    const primary = allNewRecords[0];
    const summaryRowsHtml =
      draftsToCreate.length === 1
        ? `
          <div style="text-align:left; font-size:13px; line-height:1.65;">
            <div><strong>พนักงานขับรถ:</strong> ${escapeHtmlText(primary.driverName)}</div>
            <div><strong>รถ / หางลาก:</strong> ${escapeHtmlText(primary.vehicleNumber || "-")}${primary.trailerNumber ? ` · หางลาก ${escapeHtmlText(primary.trailerNumber)}` : ""}</div>
            <div><strong>สินค้า:</strong> ${escapeHtmlText(primary.itemName)} (${escapeHtmlText(primary.transferType || "งาน Stock")})</div>
            <div><strong>เส้นทาง:</strong> ${escapeHtmlText(primary.originFacility)} &rarr; ${escapeHtmlText(primary.destinationFacility)}</div>
            <div><strong>จำนวนรอบ:</strong> ${allNewRecords.length} รอบ · <strong>รวม:</strong> ${totalBatchBundles.toLocaleString()} มัด / ${totalBatchWeightKg.toLocaleString()} กก.</div>
          </div>
        `
        : `
          <div style="text-align:left; font-size:13px; line-height:1.65;">
            <div><strong>พนักงานขับรถ:</strong> ${escapeHtmlText(primary.driverName)}</div>
            <div><strong>รายการทั้งหมด:</strong> ${draftsToCreate.length} รายการ (${allNewRecords.length} รอบ)</div>
            <div><strong>น้ำหนักรวมทุกเที่ยว:</strong> ${totalBatchBundles.toLocaleString()} มัด / ${totalBatchWeightKg.toLocaleString()} กก.</div>
          </div>
        `;

    const confirmed = await showConfirmDialog({
      title: "ยืนยันการส่งงานย้ายสินค้า?",
      html: summaryRowsHtml,
      icon: "question",
      confirmButtonText: `ยืนยันการส่ง (${allNewRecords.length} รอบ)`,
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#059669",
    });

    if (!confirmed) return;

    setIsSubmitting(true);
    try {
      setTransfers((prev) => [...allNewRecords, ...prev]);
      clearQuickTransferForm();
      await Promise.all([
        saveMhTransfersBatchToCloud(allNewRecords),
        persistCustomQuickOptionsFromDrafts(draftsToCreate, false),
      ]);
      void appendWmsActivityLog({
        module: "Transport Operations",
        sectionId: "fleet_ops",
        reference: allNewRecords.map((r) => r.transferCode).slice(0, 3).join(", "),
        activity: `เริ่มส่งงาน ${allNewRecords[0]?.itemName || ""} (${allNewRecords.length} เที่ยว · พนักงานขับ ${allNewRecords[0]?.driverName || "-"})`,
        status: "In Transit",
      });
      setFeedbackBanner({
        type: "success",
        text: `เริ่มส่งงานสำเร็จ ${allNewRecords.length} รายการ (เริ่มนับเวลา SLA 20 นาทีแล้ว)`,
      });
      void showSuccessAlert({
        title: "เริ่มส่งงานสำเร็จ",
        text: `บันทึกงานย้ายสินค้า ${allNewRecords.length} รายการเรียบร้อยแล้ว (เริ่มนับเวลา SLA 20 นาที)`,
        timer: 2200,
      });
    } catch {
      setFeedbackBanner({
        type: "error",
        text: "เกิดข้อผิดพลาดในการบันทึกข้อมูลลงคลาวด์ กรุณาลองใหม่อีกครั้ง",
      });
      void showErrorAlert({
        title: "บันทึกข้อมูลไม่สำเร็จ",
        text: "เกิดข้อผิดพลาดในการบันทึกข้อมูลลงคลาวด์ กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openRmConfirmModal = (record: TransportTransferRecord) => {
    const defaultDriver = rmDriverName.trim() || loggedInDriverName || rmDriverOptions[0] || "";
    const duty = defaultDriver ? findDutyForDriverName(defaultDriver) : matchedDailyDuty;
    if (!rmDriverName.trim() && defaultDriver) {
      setRmDriverName(defaultDriver);
    }
    if (!rmVehicleNumber.trim() && duty?.vehicleNumber && duty.vehicleNumber !== "-") {
      setRmVehicleNumber(duty.vehicleNumber);
    }
    setRmConfirmNotes(record.notes || "");
    setRmConfirmTarget(record);
  };

  const handleConfirmRmDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rmConfirmTarget || isConfirmingRm) return;
    const finalDriver = rmDriverName.trim();
    if (!finalDriver) {
      await showWarningAlert({
        title: "กรุณาระบุชื่อพนักงานขับรถ",
        text: "เลือกหรือระบุชื่อพนักงานขับรถก่อนกดยืนยันการส่ง",
        confirmButtonText: "ตกลง",
      });
      return;
    }

    setIsConfirmingRm(true);
    try {
      const record = rmConfirmTarget;
      const endDate = new Date();
      const endMs = endDate.getTime();
      const endTimeStr = getLocalTimeHmsStr(endDate);
      const deliveredAtStr = `${getLocalDateStr(endDate)} ${endTimeStr.slice(0, 5)}`;
      const startMs = parseRecordStartMs(record) || endMs;
      const durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));
      const durationMin = Number((durationSec / 60).toFixed(2));
      const overdue = durationSec > SLA_LIMIT_SECONDS;
      const finalVehicle = rmVehicleNumber.trim() || "-";
      const matchedDuty = findDutyForDriverName(finalDriver);
      const finalShift = rmShift.trim() || matchedDuty?.shift || MH_SHIFTS[0];
      const finalTeam = rmTeam.trim() || matchedDuty?.team || MH_TEAMS[0];
      const finalWorkArea =
        matchedDuty?.workArea || record.destinationFacility || record.workArea || "-";

      const updated: TransportTransferRecord = {
        ...record,
        status: "Completed",
        driverName: finalDriver,
        vehicleNumber: finalVehicle,
        shift: finalShift,
        team: finalTeam,
        workArea: finalWorkArea,
        recorderName: getActiveRecorderDisplay(finalDriver).label,
        notes: rmConfirmNotes.trim() || record.notes,
        endTime: endTimeStr,
        endTimeMs: endMs,
        durationSeconds: durationSec,
        durationMinutes: durationMin,
        isSlaOverdue: overdue,
        updatedAt: `${getLocalDateStr(endDate)} ${endTimeStr}`,
      };

      setTransfers((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
      if (selectedRecord?.id === record.id) {
        setSelectedRecord(updated);
      }
      await saveMhTransferToCloud(updated);

      // Two-way sync back to source Pick List / Staging order -> status becomes "ส่งสำเร็จ"
      const syncParams = {
        orderDocId: record.sourceOrderDocId,
        orderNo: record.sourceOrderNo || record.transferCode,
        batches: record.sourceBatches || [],
        mhTransferId: record.id,
        deliveredBy: finalDriver,
        deliveredVehicle: finalVehicle,
        deliveredAt: deliveredAtStr,
      };
      if (record.sourceCollection === "slit_picklists") {
        await markSlitPickListBatchesDelivered(syncParams);
      } else if (record.sourceCollection === "coil_staging") {
        await markCoilStagingBatchesDelivered(syncParams);
      }

      const orderLabel = record.sourceOrderNo || record.transferCode;
      void appendWmsActivityLog({
        module: "Transport Operations",
        sectionId: "fleet_ops",
        reference: orderLabel,
        activity: `ยืนยันส่งงาน RM (${record.itemName}) ใบสั่ง ${orderLabel} โดย ${finalDriver}${finalVehicle !== "-" ? ` (${finalVehicle})` : ""} · ${formatDurationThai(durationSec)}`,
        status: overdue ? "Attention" : "Completed",
      });

      setRmConfirmTarget(null);
      setRmConfirmNotes("");
      setFeedbackBanner({
        type: overdue ? "error" : "success",
        text: overdue
          ? `ยืนยันส่งงาน RM ใบสั่ง ${orderLabel} แล้ว — ใช้เวลา ${formatDurationThai(durationSec)} (เกิน SLA 20 นาที) และอัปเดตสถานะ "ส่งสำเร็จ" ไปยังหน้าเตรียมเบิกแล้ว`
          : `ยืนยันส่งงาน RM ใบสั่ง ${orderLabel} สำเร็จ (${formatDurationThai(durationSec)}) — อัปเดตสถานะ "ส่งสำเร็จ" ไปยังหน้าเตรียมเบิกแล้ว`,
      });
    } catch {
      setFeedbackBanner({
        type: "error",
        text: "ไม่สามารถยืนยันการส่งงาน RM ได้ กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setIsConfirmingRm(false);
    }
  };

  const handleCompleteTrip = async (record: TransportTransferRecord) => {
    if (isRmTransferRecord(record)) {
      openRmConfirmModal(record);
      return;
    }
    const endDate = new Date();
    const endMs = endDate.getTime();
    const endTimeStr = getLocalTimeHmsStr(endDate);
    const startMs = parseRecordStartMs(record) || endMs;
    const durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));
    const durationMin = Number((durationSec / 60).toFixed(2));
    const overdue = durationSec > SLA_LIMIT_SECONDS;

    const updated: TransportTransferRecord = {
      ...record,
      status: "Completed",
      endTime: endTimeStr,
      endTimeMs: endMs,
      durationSeconds: durationSec,
      durationMinutes: durationMin,
      isSlaOverdue: overdue,
      updatedAt: `${getLocalDateStr(endDate)} ${endTimeStr}`,
    };

    setTransfers((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
    if (selectedRecord?.id === record.id) {
      setSelectedRecord(updated);
    }
    await saveMhTransferToCloud(updated);
    void appendWmsActivityLog({
      module: "Transport Operations",
      sectionId: "fleet_ops",
      reference: record.transferCode,
      activity: `จบงานขนย้าย ${record.itemName} (${formatDurationThai(durationSec)})`,
      status: overdue ? "Attention" : "Completed",
    });
    setFeedbackBanner({
      type: overdue ? "error" : "success",
      text: overdue
        ? `จบงาน ${record.transferCode} แล้ว — ใช้เวลา ${formatDurationThai(durationSec)} (เกินเวลา SLA 20 นาที)`
        : `จบงาน ${record.transferCode} เรียบร้อย (${formatDurationThai(durationSec)})`,
    });
  };

  const handleUpdateTransferStatus = async (
    record: TransportTransferRecord,
    nextStatus: MhTransferStatus
  ) => {
    if (nextStatus === "Completed") {
      await handleCompleteTrip(record);
      return;
    }
    const nowDate = new Date();
    const updated: TransportTransferRecord = {
      ...record,
      status: nextStatus,
      updatedAt: `${getLocalDateStr(nowDate)} ${getLocalTimeHmsStr(nowDate)}`,
    };
    setTransfers((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
    if (selectedRecord?.id === record.id) {
      setSelectedRecord(updated);
    }
    await saveMhTransferToCloud(updated);
    void appendWmsActivityLog({
      module: "Transport Operations",
      sectionId: "fleet_ops",
      reference: record.transferCode,
      activity: `อัปเดตสถานะงานขนย้าย ${record.itemName} เป็น ${nextStatus}`,
      status: nextStatus,
    });
  };

  const handleDeleteTransfer = async (id: string) => {
    setTransfers((prev) => prev.filter((item) => item.id !== id));
    if (selectedRecord?.id === id) {
      setSelectedRecord(null);
    }
    if (delayReasonTarget?.id === id) {
      setDelayReasonTarget(null);
      setDelayReasonText("");
    }
    setConfirmDeleteId(null);
    await deleteMhTransferFromCloud(id);
    void appendWmsActivityLog({
      module: "Transport Operations",
      sectionId: "fleet_ops",
      reference: id,
      activity: `ลบรายการขนย้าย ${id}`,
      status: "Completed",
    });
  };

  const openDelayReasonModal = (record: TransportTransferRecord) => {
    setDelayReasonTarget(record);
    setDelayReasonText(record.delayReason || "");
  };

  const handleSaveDelayReason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!delayReasonTarget || isSavingDelayReason) return;
    const cleanReason = delayReasonText.trim().slice(0, 500);
    if (!cleanReason) {
      await showWarningAlert({
        title: "กรุณาระบุสาเหตุการส่งเกิน 20 นาที",
        text: "เลือกจากรายการสาเหตุหรือพิมพ์รายละเอียดก่อนกดบันทึก",
        confirmButtonText: "ตกลง",
      });
      return;
    }

    setIsSavingDelayReason(true);
    try {
      const nowDate = new Date();
      const nowStamp = `${getLocalDateStr(nowDate)} ${getLocalTimeHmsStr(nowDate)}`;
      const recorder = getActiveRecorderDisplay(
        delayReasonTarget.driverName || currentUser?.employeeName || "พนักงาน"
      ).label;
      const updated: TransportTransferRecord = {
        ...delayReasonTarget,
        delayReason: cleanReason,
        delayReasonUpdatedBy: recorder,
        delayReasonUpdatedAt: nowStamp.slice(0, 16),
        updatedAt: nowStamp,
      };

      setTransfers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      if (selectedRecord?.id === updated.id) {
        setSelectedRecord(updated);
      }
      await saveMhTransferToCloud(updated);
      const refLabel =
        isRmTransferRecord(updated) && updated.sourceOrderNo
          ? updated.sourceOrderNo
          : updated.transferCode;
      void appendWmsActivityLog({
        module: "Transport Operations",
        sectionId: "fleet_ops",
        reference: refLabel,
        activity: `บันทึกหมายเหตุส่งเกิน 20 นาที (${refLabel}): ${cleanReason}`,
        status: "Attention",
      });
      setDelayReasonTarget(null);
      setDelayReasonText("");
      setFeedbackBanner({
        type: "success",
        text: `บันทึกหมายเหตุสาเหตุการส่งเกิน 20 นาที สำหรับรายการ ${refLabel} เรียบร้อยแล้ว`,
      });
    } catch {
      setFeedbackBanner({
        type: "error",
        text: "ไม่สามารถบันทึกหมายเหตุสาเหตุได้ กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setIsSavingDelayReason(false);
    }
  };

  // Group Active Transfers by Driver (+ Vehicle / Team / Shift)
  const groupedActiveTransfers = useMemo(() => {
    const groups = new Map<string, TransportTransferRecord[]>();
    activeTransfers.forEach((tr) => {
      const vehicleTag = tr.vehicleNumber && tr.vehicleNumber !== "-" ? ` · ${tr.vehicleNumber}` : "";
      const key = `${tr.driverName || "ไม่ระบุพนักงาน"}${vehicleTag}`;
      const list = groups.get(key) || [];
      list.push(tr);
      groups.set(key, list);
    });
    return Array.from(groups.entries());
  }, [activeTransfers]);

  // Daily KPI metrics (scoped to active FG or RM tab)
  const todayDateStr = getLocalDateStr();
  const activeOverdueCount = activeTransfers.filter((t) => isRecordOverdue(t, nowMs)).length;
  const completedToday = scopedTransfers.filter(
    (t) => t.status === "Completed" && t.workingDate === todayDateStr
  );
  const totalWeightTodayKg = scopedTransfers
    .filter((t) => t.workingDate === todayDateStr && t.status !== "Cancelled")
    .reduce((sum, t) => sum + getRecordWeightKg(t), 0);

  // Filtered History Table (Tab Scope + RM Product + Search + Status + Team + Shift)
  const filteredTransfers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTransfers.filter((t) => {
      if (activeScopeTab === "RM" && rmProductFilter !== "All") {
        const inferredType: MhRmProductType =
          t.rmProductType || (t.sourceCollection === "coil_staging" ? "coil" : "slit");
        if (inferredType !== rmProductFilter) return false;
      }
      if (teamFilter !== "All" && (t.team || "") !== teamFilter) return false;
      if (shiftFilter !== "All" && (t.shift || "") !== shiftFilter) return false;

      const matchesSearch =
        !q ||
        t.id.toLowerCase().includes(q) ||
        t.transferCode.toLowerCase().includes(q) ||
        (t.sourceOrderNo || "").toLowerCase().includes(q) ||
        (t.sourceMachineId || "").toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        t.vehicleNumber.toLowerCase().includes(q) ||
        (t.trailerNumber || "").toLowerCase().includes(q) ||
        (t.team || "").toLowerCase().includes(q) ||
        (t.shift || "").toLowerCase().includes(q) ||
        (t.workArea || "").toLowerCase().includes(q) ||
        t.itemName.toLowerCase().includes(q) ||
        (t.transferType || t.productCategory || "").toLowerCase().includes(q) ||
        t.originFacility.toLowerCase().includes(q) ||
        t.destinationFacility.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (statusFilter === "All") return true;
      if (statusFilter === "Overdue") return isRecordOverdue(t, nowMs);
      if (statusFilter === "In Transit") {
        return t.status === "In Transit" || t.status === "Pending";
      }
      return t.status === statusFilter;
    });
  }, [
    scopedTransfers,
    activeScopeTab,
    rmProductFilter,
    searchQuery,
    statusFilter,
    teamFilter,
    shiftFilter,
    nowMs,
  ]);

  const inProgressTransfers = useMemo(
    () => filteredTransfers.filter((t) => t.status === "In Transit" || t.status === "Pending"),
    [filteredTransfers]
  );

  const completedTransfers = useMemo(
    () => filteredTransfers.filter((t) => t.status === "Completed"),
    [filteredTransfers]
  );

  const cancelledTransfers = useMemo(
    () => filteredTransfers.filter((t) => t.status === "Cancelled"),
    [filteredTransfers]
  );

  const inProgressTotalWeightKg = useMemo(
    () => inProgressTransfers.reduce((sum, t) => sum + getRecordWeightKg(t), 0),
    [inProgressTransfers]
  );

  const completedTotalWeightKg = useMemo(
    () => completedTransfers.reduce((sum, t) => sum + getRecordWeightKg(t), 0),
    [completedTransfers]
  );

  const cancelledTotalWeightKg = useMemo(
    () => cancelledTransfers.reduce((sum, t) => sum + getRecordWeightKg(t), 0),
    [cancelledTransfers]
  );

  const toggleStatusGroup = (groupKey: "inProgress" | "completed" | "cancelled") => {
    setExpandedStatusGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const totalQueuedRounds = queuedTrips.reduce((sum, q) => sum + q.tripCount, 0);
  const totalQueuedKg = queuedTrips.reduce((sum, q) => sum + q.totalWeightKg * q.tripCount, 0);
  const effectiveBatchCount =
    queuedTrips.length > 0
      ? totalQueuedRounds + (validateCurrentForm() === null && totalWeightKg > 0 ? tripCount : 0)
      : tripCount;

  const headingPortalTarget =
    typeof document !== "undefined" ? document.getElementById("page-heading-actions") : null;

  const cloudControlButtons = (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      <MhSyncBufferBadge isEn={false} />
      <button
        type="button"
        onClick={() => setForkliftCloudRealtimeEnabled(!cloudRealtime)}
        className={`${FIORI_BTN_BASE} px-3 ${
          cloudRealtime
            ? "border-[#107e3e] bg-[#f1f8f4] text-[#107e3e] hover:border-[#0d6933] hover:bg-[#e3f3ea] dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
            : "border-[#b9c9d2] bg-white text-[#4a5568] hover:border-[#087eaf] hover:bg-[#edf7fb] hover:text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:text-[#38bdf8]"
        }`}
        title="สลับโหมด Cloud Real-time เพื่อประหยัดโควต้าการอ่านข้อมูล"
      >
        {cloudRealtime ? <Wifi size={13} className="shrink-0" /> : <WifiOff size={13} className="shrink-0" />}
        <span>{cloudRealtime ? "Cloud: ON" : "Cloud: OFF"}</span>
      </button>
      {!cloudRealtime && (
        <button
          type="button"
          className={`${FIORI_BTN_SECONDARY} px-3`}
          onClick={handleManualReload}
          disabled={isRefreshing}
        >
          <RefreshCw size={13} className={`shrink-0 ${isRefreshing ? "animate-spin" : ""}`} />
          <span>{isRefreshing ? "กำลังโหลด..." : "ดึงข้อมูลล่าสุด"}</span>
        </button>
      )}
    </div>
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== "All" ||
    teamFilter !== "All" ||
    shiftFilter !== "All" ||
    (activeScopeTab === "RM" && rmProductFilter !== "All");

  return (
    <div className="space-y-3 overflow-x-hidden sm:space-y-4">
      {headingPortalTarget ? createPortal(cloudControlButtons, headingPortalTarget) : null}

      {!headingPortalTarget && (
        <div className="flex justify-end">
          {cloudControlButtons}
        </div>
      )}

      {/* Feedback Banner (SAP Fiori Message Strip) */}
      {feedbackBanner && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-[4px] border px-3.5 py-2.5 text-[12.5px] font-semibold sm:px-4 ${
            feedbackBanner.type === "error"
              ? "border-[#f3b6b6] bg-[#fff2f2] text-[#bb0000] dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
              : "border-[#a7d7bc] bg-[#f1f8f4] text-[#107e3e] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {feedbackBanner.type === "error" ? (
              <AlertTriangle size={15} className="shrink-0" />
            ) : (
              <CheckCircle2 size={15} className="shrink-0" />
            )}
            <span className="break-words">{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[4px] transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* SAP Fiori Object Header: 2-Tab Scope Switcher (FG / RM) + 4-Column KPI Strip */}
      <div className={FIORI_PANEL}>
        <div
          role="tablist"
          aria-label="ประเภทงานขนย้าย"
          className="grid grid-cols-2 divide-x divide-[#d9e0e5] border-b border-[#d9e0e5] dark:divide-[#1e3a5f] dark:border-[#1e3a5f]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeScopeTab === "FG"}
            onClick={() => handleSwitchScopeTab("FG")}
            className={`group relative flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors cursor-pointer sm:px-5 sm:py-3 ${
              activeScopeTab === "FG"
                ? "bg-[#edf7fb]/75 dark:bg-[#0d2442]"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152544]"
            }`}
          >
            {activeScopeTab === "FG" && (
              <span
                aria-hidden="true"
                className="absolute right-0 bottom-0 left-0 h-[3px] bg-[#087eaf] dark:bg-[#38bdf8]"
              />
            )}
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                  activeScopeTab === "FG"
                    ? "border-[#087eaf] bg-[#087eaf] text-white"
                    : "border-[#d9e0e5] bg-[#f5f7fa] text-[#556b82] dark:border-[#1e3a5f] dark:bg-[#162544] dark:text-slate-300"
                }`}
              >
                <Package size={15} />
              </div>
              <div className="min-w-0">
                <div
                  className={`truncate text-[13px] font-bold sm:text-[13.5px] ${
                    activeScopeTab === "FG"
                      ? "text-[#075985] dark:text-[#38bdf8]"
                      : "text-[#1d2d3e] dark:text-slate-100"
                  }`}
                >
                  ย้ายงาน FG
                </div>
                <div className="hidden truncate text-[11.5px] text-[#6a6d70] sm:block dark:text-slate-400">
                  สินค้าผลิตแล้ว (ท่อดำ, แป็บแบน, เหล็กแผ่น ฯลฯ)
                </div>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <span
                className={`font-mono text-[13px] font-bold tabular-nums whitespace-nowrap ${
                  fgActiveCount > 0
                    ? "text-[#087eaf] dark:text-[#38bdf8]"
                    : "text-[#6a6d70] dark:text-slate-400"
                }`}
              >
                {fgActiveCount}
              </span>
              <span className="ml-1 hidden text-[11.5px] font-medium text-[#6a6d70] sm:inline dark:text-slate-400">
                กำลังส่ง
              </span>
            </div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeScopeTab === "RM"}
            onClick={() => handleSwitchScopeTab("RM")}
            className={`group relative flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors cursor-pointer sm:px-5 sm:py-3 ${
              activeScopeTab === "RM"
                ? "bg-[#fef7ec]/85 dark:bg-[#2a1d0d]/70"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152544]"
            }`}
          >
            {activeScopeTab === "RM" && (
              <span
                aria-hidden="true"
                className="absolute right-0 bottom-0 left-0 h-[3px] bg-[#b45309] dark:bg-amber-500"
              />
            )}
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                  activeScopeTab === "RM"
                    ? "border-[#b45309] bg-[#b45309] text-white"
                    : "border-[#d9e0e5] bg-[#f5f7fa] text-[#556b82] dark:border-[#1e3a5f] dark:bg-[#162544] dark:text-slate-300"
                }`}
              >
                <Layers size={15} />
              </div>
              <div className="min-w-0">
                <div
                  className={`truncate text-[13px] font-bold sm:text-[13.5px] ${
                    activeScopeTab === "RM"
                      ? "text-[#b45309] dark:text-amber-300"
                      : "text-[#1d2d3e] dark:text-slate-100"
                  }`}
                >
                  ย้ายงาน RM
                </div>
                <div className="hidden truncate text-[11.5px] text-[#6a6d70] sm:block dark:text-slate-400">
                  เหล็กม้วนสลิต &amp; เหล็กม้วนคอล์ย (เชื่อมอัตโนมัติจากหน้าเตรียมเบิก)
                </div>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <span
                className={`font-mono text-[13px] font-bold tabular-nums whitespace-nowrap ${
                  rmActiveCount > 0
                    ? "text-[#b45309] dark:text-amber-400"
                    : "text-[#6a6d70] dark:text-slate-400"
                }`}
              >
                {rmActiveCount}
              </span>
              <span className="ml-1 hidden text-[11.5px] font-medium text-[#6a6d70] sm:inline dark:text-slate-400">
                รอยืนยัน
              </span>
            </div>
          </button>
        </div>

        {/* SAP Fiori KPI Summary Strip (2x2 Mobile / 4-Column Desktop) */}
        <div className="grid grid-cols-2 bg-white lg:grid-cols-4 dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              อยู่ระหว่างการส่ง
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                {activeTransfers.length}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                งาน
              </span>
            </div>
          </div>

          <div
            className={`flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3 ${
              activeOverdueCount > 0 ? "bg-[#fff5f5] dark:bg-red-950/30" : ""
            }`}
          >
            <span
              className={`truncate text-[11.5px] font-semibold whitespace-nowrap ${
                activeOverdueCount > 0
                  ? "text-[#bb0000] dark:text-red-300"
                  : "text-[#6a6d70] dark:text-slate-400"
              }`}
            >
              เกินเกณฑ์ SLA (20 นาที)
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`font-mono text-[18px] font-bold leading-tight tabular-nums ${
                  activeOverdueCount > 0
                    ? "text-[#bb0000] dark:text-red-400"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                {activeOverdueCount}
              </span>
              <span
                className={`text-[11.5px] font-semibold ${
                  activeOverdueCount > 0
                    ? "text-[#bb0000] dark:text-red-300"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                {activeOverdueCount > 0 ? "เร่งติดตาม" : "ปกติ"}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ส่งสำเร็จวันนี้
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                {completedToday.length}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                รอบ
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              น้ำหนักขนย้ายวันนี้
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-mono text-[18px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                {totalWeightTodayKg.toLocaleString()}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                กก.
                <span className="hidden sm:inline">
                  {" "}({(totalWeightTodayKg / 1000).toFixed(2)} ตัน)
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1. FG QUICK TRANSFER ENTRY WORKBENCH  OR  RM AUTO-FILLED DRIVER BAR   */}
      {/* ===================================================================== */}
      {activeScopeTab === "RM" ? (
        <section className={FIORI_PANEL}>
          <div className={FIORI_PANEL_HEADER}>
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#b45309] bg-[#b45309] text-white">
                <Truck size={15} />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[13px] font-bold text-[#1d2d3e] sm:text-[13.5px] dark:text-white">
                  งานย้ายวัตถุดิบ RM อัตโนมัติ (เหล็กม้วนสลิต &amp; เหล็กม้วนคอล์ย)
                </h2>
                <p className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                  รายการจะขึ้นในตาราง &quot;อยู่ระหว่างการส่ง&quot; ทันทีเมื่อหน้าเตรียมเบิกสแกน Batch — คนขับไม่ต้องกรอกฟอร์ม กดยืนยันการส่งได้ทันที
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-12">
            <div className="min-w-0 sm:col-span-4">
              <label className={FIORI_LABEL}>
                <User size={12} className="shrink-0 text-[#b45309] dark:text-amber-400" />
                <span className="truncate">พนักงานขับรถ (ดึงจากกะวันนี้ · เปลี่ยนได้)</span>
              </label>
              <select
                value={rmDriverName}
                onChange={(e) => handleSelectRmDriver(e.target.value)}
                aria-label="พนักงานขับรถสำหรับยืนยันงาน RM"
                className={FIORI_CONTROL_SELECT}
              >
                <option value="">-- เลือกพนักงานขับรถ --</option>
                {rmDriverOptions.map((name) => (
                  <option key={`rm-drv-${name}`} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 sm:col-span-3">
              <label className={FIORI_LABEL}>
                <Truck size={12} className="shrink-0 text-[#b45309] dark:text-amber-400" />
                <span className="truncate">หมายเลขรถโฟล์คลิฟท์</span>
              </label>
              <select
                value={rmVehicleNumber}
                onChange={(e) => {
                  rmDriverTouchedRef.current = true;
                  setRmVehicleNumber(e.target.value);
                }}
                aria-label="หมายเลขรถสำหรับยืนยันงาน RM"
                className={`${FIORI_CONTROL_SELECT} font-mono`}
              >
                <option value="">-- เลือกหมายเลขรถ --</option>
                {drivableVehicles.map((v) => (
                  <option key={`rm-veh-${v.id}`} value={v.vehicleId}>
                    {v.vehicleId} ({getVehicleTypeDisplayLabel(v.vehicleType, v)})
                  </option>
                ))}
                {rmVehicleNumber &&
                  !drivableVehicles.some((v) => v.vehicleId === rmVehicleNumber) && (
                    <option value={rmVehicleNumber}>{rmVehicleNumber}</option>
                  )}
              </select>
            </div>

            <div className="min-w-0 sm:col-span-2">
              <label className={FIORI_LABEL}>ทีม</label>
              <select
                value={rmTeam}
                onChange={(e) => {
                  rmDriverTouchedRef.current = true;
                  setRmTeam(e.target.value);
                }}
                aria-label="ทีมสำหรับงาน RM"
                className={FIORI_CONTROL_SELECT}
              >
                {MH_TEAMS.map((tOpt) => (
                  <option key={`rm-team-${tOpt}`} value={tOpt}>
                    {tOpt}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 sm:col-span-3">
              <label className={FIORI_LABEL}>กะทำงาน</label>
              <select
                value={rmShift}
                onChange={(e) => {
                  rmDriverTouchedRef.current = true;
                  setRmShift(e.target.value);
                }}
                aria-label="กะทำงานสำหรับงาน RM"
                className={FIORI_CONTROL_SELECT}
              >
                {MH_SHIFTS.map((sOpt) => (
                  <option key={`rm-shift-${sOpt}`} value={sOpt}>
                    {sOpt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
      ) : (
        <section className={FIORI_PANEL}>
          <div className={FIORI_PANEL_HEADER}>
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#087eaf] bg-[#087eaf] text-white">
                <Truck size={15} />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[13px] font-bold whitespace-nowrap text-[#1d2d3e] sm:text-[13.5px] dark:text-white">
                  บันทึกการย้ายงานด่วน (งาน FG)
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (!isQuickFormExpanded) {
                    clearQuickTransferForm();
                  }
                  setIsQuickFormExpanded((v) => !v);
                }}
                className={isQuickFormExpanded ? FIORI_BTN_SECONDARY : FIORI_BTN_PRIMARY}
              >
                {isQuickFormExpanded ? <X size={13} className="shrink-0" /> : <Plus size={14} className="shrink-0" />}
                <span>{isQuickFormExpanded ? "ปิดฟอร์ม" : "บันทึกงานย้ายสินค้า"}</span>
              </button>
            </div>
          </div>

          {isQuickFormExpanded && (
            <form onSubmit={handleConfirmDispatch} className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {/* (1) Operator + Trailer (TTL-) + Single-Line Auto-Filled Summary Strip */}
              <div className="space-y-3 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="min-w-0 sm:col-span-7">
                    <label className={FIORI_LABEL}>
                      <User size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                      <span className="truncate">1. พนักงานขับรถ</span>
                    </label>
                    <div className="flex h-[34px] w-full items-center justify-between gap-2 rounded-[4px] border border-[#d9e0e5] bg-[#f5f7fa] px-2.5 text-[12.5px] font-semibold text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0c162c] dark:text-slate-100">
                      <div className="flex min-w-0 items-center gap-2">
                        {currentUser?.employeeId && (
                          <span className="shrink-0 font-mono text-[11.5px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                            {currentUser.employeeId}
                          </span>
                        )}
                        <span className="truncate">
                          {driverName || "ไม่พบผู้ใช้งานที่ล็อกอิน"}
                        </span>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-[#107e3e] dark:text-emerald-400">
                        <CheckCircle2 size={12} />
                        <span>ตามผู้ล็อกอิน</span>
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0 sm:col-span-5">
                    <label htmlFor="mh-trailer-select" className={FIORI_LABEL}>
                      <Truck size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                      <span className="truncate">หางลาก (TTL-)</span>
                    </label>
                    <select
                      id="mh-trailer-select"
                      value={
                        isCustomTrailerMode
                          ? "__CUSTOM__"
                          : trailerNumber && trailerVehicles.some((t) => t.vehicleId === trailerNumber)
                          ? trailerNumber
                          : trailerNumber
                          ? "__CUSTOM__"
                          : ""
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "__CUSTOM__") {
                          setIsCustomTrailerMode(true);
                          if (trailerVehicles.some((t) => t.vehicleId === trailerNumber) || !trailerNumber) {
                            setTrailerNumber("TTL-");
                          }
                        } else {
                          setIsCustomTrailerMode(false);
                          setTrailerNumber(val);
                        }
                      }}
                      className={FIORI_CONTROL_SELECT}
                    >
                      <option value="">-- ไม่ใช้หางลาก --</option>
                      {trailerVehicles.map((tr) => (
                        <option key={tr.id} value={tr.vehicleId}>
                          {tr.vehicleId}
                          {tr.description ? ` · ${tr.description}` : ""}
                        </option>
                      ))}
                      <option value="__CUSTOM__">ระบุรหัสหางลากเอง (TTL-)...</option>
                    </select>
                    {(isCustomTrailerMode ||
                      (trailerNumber !== "" &&
                        !trailerVehicles.some((t) => t.vehicleId === trailerNumber))) && (
                      <input
                        type="text"
                        placeholder="ระบุรหัสหางลาก เช่น TTL-01"
                        value={trailerNumber}
                        onChange={(e) => setTrailerNumber(e.target.value.toUpperCase())}
                        className={`${FIORI_CONTROL_INPUT} mt-1.5 font-mono`}
                      />
                    )}
                  </div>
                </div>

                {/* Single-Line Auto-Filled Summary + "แก้ไข" Button */}
                <div
                  className={`flex items-center justify-between gap-2.5 rounded-[4px] border px-3 py-1.5 text-[12px] ${
                    matchedDailyDuty
                      ? "border-[#b9d9eb] bg-[#edf7fb]/75 text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0d2240] dark:text-[#bae6fd]"
                      : "border-[#d9e0e5] bg-[#f7f9fb] text-[#32363a] dark:border-[#1e3a5f] dark:bg-[#0c162c] dark:text-slate-200"
                  }`}
                >
                  <div className="min-w-0 truncate font-semibold whitespace-nowrap">
                    <span>รถ {vehicleNumber || "-"}</span>
                    {trailerNumber.trim() && (
                      <>
                        <span className="mx-1.5 opacity-45">·</span>
                        <span className="font-mono text-[#087eaf] dark:text-[#38bdf8]">
                          หาง {trailerNumber.trim()}
                        </span>
                      </>
                    )}
                    <span className="mx-1.5 opacity-45">·</span>
                    <span>{team}</span>
                    <span className="mx-1.5 opacity-45">·</span>
                    <span>{shift}</span>
                    <span className="mx-1.5 opacity-45">·</span>
                    <span className="text-[#107e3e] dark:text-emerald-300">{workArea}</span>
                    <span className="mx-1.5 opacity-45">·</span>
                    <span className="font-mono tabular-nums">{workingTime} น.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualDutyOverride((v) => !v)}
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    {manualDutyOverride ? "ซ่อน" : "แก้ไข"}
                  </button>
                </div>

                {/* Hidden Auto-Filled Controls (Shown only when user clicks "แก้ไข") */}
                {manualDutyOverride && (
                  <div className="space-y-3 rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] p-3.5 dark:border-[#1e3a5f] dark:bg-[#0d1930]/80">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label htmlFor="mh-vehicle-select" className={FIORI_LABEL}>
                          รถหัวลาก / รถโฟล์คลิฟท์
                        </label>
                        <select
                          id="mh-vehicle-select"
                          value={vehicleNumber}
                          onChange={(e) => setVehicleNumber(e.target.value)}
                          className={FIORI_CONTROL_SELECT}
                        >
                          <option value="">-- ทั่วไป --</option>
                          {vehicleNumber && !drivableVehicles.some((v) => v.vehicleId === vehicleNumber) && (
                            <option value={vehicleNumber}>{vehicleNumber}</option>
                          )}
                          {drivableVehicles.map((v) => (
                            <option key={v.id} value={v.vehicleId}>
                              {v.vehicleId} ({getVehicleTypeDisplayLabel(v.vehicleType, v)})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <label className="truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200">
                            วัน-เวลาเริ่มงาน
                          </label>
                          <button
                            type="button"
                            onClick={handleResetToCurrentTime}
                            className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold whitespace-nowrap text-[#087eaf] hover:underline cursor-pointer dark:text-[#38bdf8]"
                          >
                            <RotateCcw size={11} />
                            <span>เวลาปัจจุบัน</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="date"
                            value={workingDate}
                            onChange={(e) => {
                              setWorkingDate(e.target.value);
                              setIsDateTimeEdited(true);
                            }}
                            className={`${FIORI_CONTROL_INPUT} font-mono tabular-nums`}
                            required
                          />
                          <input
                            type="time"
                            value={workingTime}
                            onChange={(e) => {
                              setWorkingTime(e.target.value);
                              setIsDateTimeEdited(true);
                            }}
                            className={`${FIORI_CONTROL_INPUT} font-mono tabular-nums`}
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="min-w-0">
                        <label htmlFor="mh-team-select" className={FIORI_LABEL}>
                          ทีม
                        </label>
                        <select
                          id="mh-team-select"
                          value={team}
                          onChange={(e) => setTeam(e.target.value)}
                          className={FIORI_CONTROL_SELECT}
                        >
                          {team && !(MH_TEAMS as readonly string[]).includes(team) && (
                            <option value={team}>{team}</option>
                          )}
                          {MH_TEAMS.map((tOpt) => (
                            <option key={`form-team-${tOpt}`} value={tOpt}>
                              {tOpt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label htmlFor="mh-shift-select" className={FIORI_LABEL}>
                          กะทำงาน
                        </label>
                        <select
                          id="mh-shift-select"
                          value={shift}
                          onChange={(e) => setShift(e.target.value)}
                          className={FIORI_CONTROL_SELECT}
                        >
                          {shift && !(MH_SHIFTS as readonly string[]).includes(shift) && (
                            <option value={shift}>{shift}</option>
                          )}
                          {MH_SHIFTS.map((sOpt) => (
                            <option key={`form-shift-${sOpt}`} value={sOpt}>
                              {sOpt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label htmlFor="mh-workarea-select" className={FIORI_LABEL}>
                          <MapPin size={12} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                          <span className="truncate">พื้นที่หลัก</span>
                        </label>
                        <select
                          id="mh-workarea-select"
                          value={workArea}
                          onChange={(e) => {
                            setWorkArea(e.target.value);
                            setOriginFacility(e.target.value);
                          }}
                          className={FIORI_CONTROL_SELECT}
                        >
                          {workArea && !(MH_WORK_AREAS as readonly string[]).includes(workArea) && (
                            <option value={workArea}>{workArea}</option>
                          )}
                          {MH_WORK_AREAS.map((area) => (
                            <option key={`form-area-${area}`} value={area}>
                              {area}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* (2) Product & Transfer Type (Paired) + (3) Origin -> Destination */}
              <div className="space-y-3 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="mh-product-select" className={FIORI_LABEL}>
                      <Package size={12} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                      <span className="truncate">2. สินค้า *</span>
                    </label>
                    {(() => {
                      const isEmptyProduct = !isCustomProductMode && itemName === "";
                      const isPresetProduct =
                        !isCustomProductMode && productOptions.includes(itemName);
                      const showCustomProductInput = !isEmptyProduct && !isPresetProduct;
                      return (
                        <>
                          <select
                            id="mh-product-select"
                            value={isEmptyProduct ? "" : isPresetProduct ? itemName : "__CUSTOM__"}
                            onChange={(e) => {
                              if (e.target.value === "__CUSTOM__") {
                                setIsCustomProductMode(true);
                                if (productOptions.includes(itemName)) setItemName("");
                              } else {
                                setIsCustomProductMode(false);
                                applyProductValue(e.target.value);
                              }
                            }}
                            className={FIORI_CONTROL_SELECT}
                          >
                            <option value="">-- เลือกสินค้า --</option>
                            {productOptions.map((prod) => (
                              <option key={prod} value={prod}>
                                {prod}
                                {productTransferTypeMap[prod.trim().toLowerCase()]
                                  ? ` (${productTransferTypeMap[prod.trim().toLowerCase()]})`
                                  : ""}
                              </option>
                            ))}
                            <option value="__CUSTOM__">อื่นๆ (พิมพ์เอง)...</option>
                          </select>
                          {showCustomProductInput && (
                            <div className="mt-1.5 space-y-1">
                              <input
                                type="text"
                                placeholder="ระบุชื่อสินค้า..."
                                value={itemName}
                                onChange={(e) => applyProductValue(e.target.value)}
                                className={FIORI_CONTROL_INPUT}
                              />
                              <p className="text-[10.5px] leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                                ระบบจะบันทึกเป็นตัวเลือกในฐานข้อมูลอัตโนมัติสำหรับครั้งถัดไป
                              </p>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  <div className="min-w-0">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        htmlFor="mh-transfer-type-select"
                        className="flex min-w-0 items-center gap-1.5 truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200"
                      >
                        <Layers size={12} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                        <span className="truncate">ประเภทการย้าย *</span>
                      </label>
                      <button
                        type="button"
                        onClick={openTransferTypeRuleModal}
                        className="inline-flex shrink-0 items-center gap-1 !text-[11px] font-semibold whitespace-nowrap text-[#087eaf] hover:underline cursor-pointer dark:text-[#38bdf8]"
                        title="ตั้งค่ากลุ่มประเภทการย้ายอัตโนมัติตามชื่อสินค้า"
                      >
                        <Settings2 size={11} className="shrink-0" />
                        <span>ตั้งค่าตามสินค้า</span>
                      </button>
                    </div>
                    {(() => {
                      const isEmptyTransferType =
                        !isCustomTransferTypeMode && transferType === "";
                      const isPresetTransferType =
                        !isCustomTransferTypeMode && transferTypeOptions.includes(transferType);
                      const showCustomTransferTypeInput =
                        !isEmptyTransferType && !isPresetTransferType;
                      return (
                        <>
                          <select
                            id="mh-transfer-type-select"
                            value={
                              isEmptyTransferType
                                ? ""
                                : isPresetTransferType
                                ? transferType
                                : "__CUSTOM__"
                            }
                            onChange={(e) => {
                              if (e.target.value === "__CUSTOM__") {
                                setIsCustomTransferTypeMode(true);
                                if (transferTypeOptions.includes(transferType)) setTransferType("");
                              } else {
                                setIsCustomTransferTypeMode(false);
                                setTransferType(e.target.value);
                              }
                            }}
                            className={FIORI_CONTROL_SELECT}
                          >
                            <option value="">-- เลือกประเภทการย้าย --</option>
                            {transferTypeOptions.map((type) => (
                              <option key={type} value={type}>
                                {type}
                              </option>
                            ))}
                            <option value="__CUSTOM__">อื่นๆ (พิมพ์เอง)...</option>
                          </select>
                          {showCustomTransferTypeInput && (
                            <div className="mt-1.5 space-y-1">
                              <input
                                type="text"
                                placeholder="ระบุประเภทการย้าย เช่น FG, WIP..."
                                value={transferType}
                                onChange={(e) => setTransferType(e.target.value)}
                                className={FIORI_CONTROL_INPUT}
                              />
                              <p className="text-[10.5px] leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                                ระบบจะบันทึกเป็นตัวเลือกในฐานข้อมูลอัตโนมัติสำหรับครั้งถัดไป
                              </p>
                            </div>
                          )}
                          {matchedAutoTransferType &&
                            transferType.trim().toLowerCase() ===
                              matchedAutoTransferType.trim().toLowerCase() && (
                              <p className="mt-1 text-[10.5px] font-medium leading-tight text-[#107e3e] dark:text-emerald-400">
                                กำหนดอัตโนมัติจากสินค้า &quot;{itemName.trim()}&quot; ({matchedAutoTransferType})
                              </p>
                            )}
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* (3) Origin -> [Swap] -> Destination */}
                {(() => {
                  const isEmptyOrigin = !isCustomOriginMode && originFacility === "";
                  const isPresetOrigin =
                    !isCustomOriginMode && facilityOptions.includes(originFacility);
                  const showCustomOriginInput = !isEmptyOrigin && !isPresetOrigin;

                  const isEmptyDest = !isCustomDestMode && destinationFacility === "";
                  const isPresetDest =
                    !isCustomDestMode && facilityOptions.includes(destinationFacility);
                  const showCustomDestInput = !isEmptyDest && !isPresetDest;

                  return (
                    <div className="grid grid-cols-12 items-end gap-2 border-t border-[#edf1f4] pt-3 sm:gap-3 dark:border-[#1e3a5f]">
                      <div className="col-span-5 min-w-0">
                        <label
                          htmlFor="mh-origin-select"
                          className="mb-1 block truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#075985] dark:text-[#38bdf8]"
                        >
                          3. ต้นทาง *
                        </label>
                        <select
                          id="mh-origin-select"
                          value={
                            isEmptyOrigin ? "" : isPresetOrigin ? originFacility : "__CUSTOM__"
                          }
                          onChange={(e) => {
                            if (e.target.value === "__CUSTOM__") {
                              setIsCustomOriginMode(true);
                              if (facilityOptions.includes(originFacility)) setOriginFacility("");
                            } else {
                              setIsCustomOriginMode(false);
                              setOriginFacility(e.target.value);
                            }
                          }}
                          className={FIORI_CONTROL_SELECT}
                        >
                          <option value="">-- เลือกต้นทาง --</option>
                          {facilityOptions.map((b) => (
                            <option key={`orig-${b}`} value={b}>
                              {b}
                            </option>
                          ))}
                          <option value="__CUSTOM__">อื่นๆ (พิมพ์เอง)...</option>
                        </select>
                      </div>

                      <div className="col-span-2 min-w-0">
                        <button
                          type="button"
                          onClick={handleSwapFacilities}
                          className={`${FIORI_BTN_SECONDARY} w-full px-2`}
                          title="สลับต้นทางและปลายทาง"
                        >
                          <ArrowLeftRight size={13} className="shrink-0" />
                          <span className="hidden sm:inline">สลับ</span>
                        </button>
                      </div>

                      <div className="col-span-5 min-w-0">
                        <label
                          htmlFor="mh-dest-select"
                          className="mb-1 block truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#107e3e] dark:text-emerald-400"
                        >
                          ปลายทาง *
                        </label>
                        <select
                          id="mh-dest-select"
                          value={
                            isEmptyDest ? "" : isPresetDest ? destinationFacility : "__CUSTOM__"
                          }
                          onChange={(e) => {
                            if (e.target.value === "__CUSTOM__") {
                              setIsCustomDestMode(true);
                              if (facilityOptions.includes(destinationFacility)) {
                                setDestinationFacility("");
                              }
                            } else {
                              setIsCustomDestMode(false);
                              setDestinationFacility(e.target.value);
                            }
                          }}
                          className={FIORI_CONTROL_SELECT}
                        >
                          <option value="">-- เลือกปลายทาง --</option>
                          {facilityOptions.map((b) => (
                            <option key={`dest-${b}`} value={b}>
                              {b}
                            </option>
                          ))}
                          <option value="__CUSTOM__">อื่นๆ (พิมพ์เอง)...</option>
                        </select>
                      </div>

                      {(showCustomOriginInput || showCustomDestInput) && (
                        <>
                          <div className="col-span-5 min-w-0">
                            {showCustomOriginInput && (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  placeholder="พิมพ์ต้นทาง..."
                                  value={originFacility}
                                  onChange={(e) => setOriginFacility(e.target.value)}
                                  className={FIORI_CONTROL_INPUT}
                                />
                                <p className="text-[10.5px] leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                                  บันทึกเป็นตัวเลือกอัตโนมัติในครั้งถัดไป
                                </p>
                              </div>
                            )}
                          </div>
                          <div className="col-span-2" />
                          <div className="col-span-5 min-w-0">
                            {showCustomDestInput && (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  placeholder="พิมพ์ปลายทาง..."
                                  value={destinationFacility}
                                  onChange={(e) => setDestinationFacility(e.target.value)}
                                  className={FIORI_CONTROL_INPUT}
                                />
                                <p className="text-[10.5px] leading-tight text-[#107e3e] dark:text-emerald-400">
                                  บันทึกเป็นตัวเลือกอัตโนมัติในครั้งถัดไป
                                </p>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* (4) Weight (Full Bundles, Kg/Bundle, Remainder + Single-Line Summary) */}
              <div className="space-y-2.5 bg-[#f7f9fb] p-4 dark:bg-[#0d1930]/70">
                <div className={FIORI_LABEL}>
                  <Scale size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                  <span className="truncate">4. ปริมาณและน้ำหนัก</span>
                </div>

                <div className="grid grid-cols-1 items-end gap-3 lg:grid-cols-12">
                  <div className="grid grid-cols-3 gap-2.5 lg:col-span-7">
                    <div className="min-w-0">
                      <label className="mb-1 block truncate text-[11.5px] font-semibold whitespace-nowrap text-[#556b82] dark:text-slate-300">
                        มัดเต็ม
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        placeholder="0"
                        value={fullBundlesInput}
                        onChange={(e) => setFullBundlesInput(e.target.value)}
                        className={`${FIORI_CONTROL_INPUT} font-mono font-semibold tabular-nums`}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="mb-1 block truncate text-[11.5px] font-semibold whitespace-nowrap text-[#556b82] dark:text-slate-300">
                        กก./มัด
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="0"
                        value={weightPerBundleInput}
                        onChange={(e) => setWeightPerBundleInput(e.target.value)}
                        className={`${FIORI_CONTROL_INPUT} font-mono font-semibold tabular-nums`}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="mb-1 block truncate text-[11.5px] font-semibold whitespace-nowrap text-[#556b82] dark:text-slate-300">
                        เศษ (กก.)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="0"
                        value={remainderWeightInput}
                        onChange={(e) => setRemainderWeightInput(e.target.value)}
                        className={`${FIORI_CONTROL_INPUT} font-mono font-semibold tabular-nums`}
                      />
                    </div>
                  </div>

                  {/* Single-Line Live Weight Summary */}
                  <div className="flex h-[34px] items-center justify-between gap-2 rounded-[4px] border border-[#b9c9d2] bg-white px-3 lg:col-span-5 dark:border-[#1e3a5f] dark:bg-[#111e38]">
                    <span className="truncate font-mono text-[12px] font-bold text-[#087eaf] tabular-nums whitespace-nowrap dark:text-[#38bdf8]">
                      รวม {totalBundles} มัด
                      {hasRemainderBundle ? " (+เศษ)" : ""}
                    </span>
                    <span className="shrink-0 font-mono text-[13px] font-bold text-[#1d2d3e] tabular-nums whitespace-nowrap dark:text-white">
                      {totalWeightKg.toLocaleString()} กก.{" "}
                      <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                        ({totalWeightTon} ตัน)
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* (5) Trip Count, Optional "+ เพิ่มหมายเหตุ" Toggle & SAP Fiori Action Footer */}
              <div className="space-y-3 p-4">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="mh-trip-count-select"
                        className="shrink-0 text-[12px] font-semibold whitespace-nowrap text-[#32363a] dark:text-slate-200"
                      >
                        5. จำนวนรอบ
                      </label>
                      <select
                        id="mh-trip-count-select"
                        value={tripCount}
                        onChange={(e) => setTripCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                        className={`${FIORI_CONTROL_SELECT} !w-28 font-mono tabular-nums`}
                      >
                        {Array.from({ length: 50 }, (_, idx) => idx + 1).map((cnt) => (
                          <option key={cnt} value={cnt}>
                            {cnt} รอบ
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowOptionalFields((v) => !v)}
                      className={FIORI_BTN_SECONDARY}
                    >
                      <span>{showOptionalFields ? "ซ่อนหมายเหตุ / คิว" : "+ หมายเหตุ / เพิ่มลงคิว"}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`${FIORI_BTN_SUCCESS} !h-[36px] w-full px-5 sm:w-auto sm:min-w-[200px]`}
                  >
                    <Send size={14} className="shrink-0" />
                    <span>
                      {isSubmitting
                        ? "กำลังบันทึก..."
                        : queuedTrips.length > 0
                        ? `ยืนยันการส่ง (${effectiveBatchCount} รอบ)`
                        : `ยืนยันการส่ง (${tripCount} รอบ)`}
                    </span>
                  </button>
                </div>

                {/* Hidden Optional Controls: Notes & Add to Queue */}
                {showOptionalFields && (
                  <div className="flex flex-col gap-2 rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] p-3 sm:flex-row sm:items-center dark:border-[#1e3a5f] dark:bg-[#0d1930]/80">
                    <input
                      id="mh-notes-input"
                      type="text"
                      placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className={`${FIORI_CONTROL_INPUT} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      onClick={handleAddToQueue}
                      className={FIORI_BTN_SECONDARY}
                    >
                      <Plus size={13} className="shrink-0" />
                      <span>เพิ่มลงคิว</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Staged Multi-Item Queue List */}
              {queuedTrips.length > 0 && (
                <div className="bg-[#fef7ec]/80 px-4 py-3 dark:bg-amber-950/20">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="truncate text-[12px] font-bold text-[#b45309] tabular-nums whitespace-nowrap dark:text-amber-300">
                      คิวเตรียมส่ง ({queuedTrips.length} รายการ · {totalQueuedRounds} รอบ ·{" "}
                      {totalQueuedKg.toLocaleString()} กก.)
                    </div>
                    <button
                      type="button"
                      onClick={() => setQueuedTrips([])}
                      className="shrink-0 text-[12px] font-semibold whitespace-nowrap text-[#bb0000] hover:underline cursor-pointer dark:text-red-400"
                    >
                      ล้างคิว
                    </button>
                  </div>
                  <div className="divide-y divide-[#f2d9b1] rounded-[4px] border border-[#f2d9b1] bg-white dark:divide-amber-900/50 dark:border-amber-900/60 dark:bg-[#111e38]">
                    {queuedTrips.map((q, idx) => (
                      <div
                        key={q.queueId}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-[#b45309] tabular-nums dark:text-amber-300">
                            #{idx + 1} ({q.tripCount} รอบ)
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-bold text-[#1d2d3e] dark:text-white">
                            {q.driverName}
                          </span>
                          <span className="text-[#6a6d70] dark:text-slate-400">
                            {q.vehicleNumber !== "-" ? q.vehicleNumber : ""}
                            {q.trailerNumber ? `${q.vehicleNumber !== "-" ? " + " : ""}${q.trailerNumber}` : ""}
                            {(q.vehicleNumber !== "-" || q.trailerNumber) ? " · " : ""}
                            {q.team} · {q.shift} · {q.workArea}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-semibold text-[#32363a] dark:text-slate-200">
                            {q.itemName} ({q.transferType})
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-semibold text-[#087eaf] dark:text-[#38bdf8]">
                            {q.originFacility} ➔ {q.destinationFacility}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono font-bold text-[#1d2d3e] tabular-nums dark:text-slate-200">
                            {q.totalBundles} มัด / {q.totalWeightKg.toLocaleString()} กก.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFromQueue(q.queueId)}
                          className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[4px] border border-transparent text-[#bb0000] transition-colors hover:border-[#fca5a5] hover:bg-[#fee2e2] cursor-pointer dark:text-red-400 dark:hover:bg-red-950/40"
                          title="ลบออกจากคิว"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* 3. HISTORY & LOG TABLE (With Team, Shift & FG/RM Scope Filters)       */}
      {/* ===================================================================== */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[13px] font-bold whitespace-nowrap text-[#1d2d3e] sm:text-[13.5px] dark:text-white">
              {activeScopeTab === "RM"
                ? "รายการย้ายงาน RM ทั้งหมด"
                : "รายการย้ายงาน FG ทั้งหมด"}
            </h2>
            <span className="shrink-0 font-mono text-[12px] font-semibold text-[#6a6d70] tabular-nums whitespace-nowrap dark:text-slate-400">
              ({filteredTransfers.length}/{scopedTransfers.length})
            </span>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setTeamFilter("All");
                setShiftFilter("All");
                setStatusFilter("All");
                setRmProductFilter("All");
              }}
              className={FIORI_BTN_COMPACT_SECONDARY}
            >
              <RotateCcw size={12} className="shrink-0" />
              <span>ล้างตัวกรอง</span>
            </button>
          )}
        </div>

        {/* SAP Fiori Filter Toolbar: Uniform 34px Control Row */}
        <div className="flex flex-wrap items-center gap-2.5 border-b border-[#d9e0e5] bg-white px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0f1d36]">
          <div className="relative min-w-[220px] flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#6a6d70] dark:text-slate-400"
            />
            <input
              type="text"
              placeholder={
                activeScopeTab === "RM"
                  ? "ค้นหาเลขที่ใบสั่งเบิก, เครื่องจักร, FAC, Location, คนขับ..."
                  : "ค้นหารหัส, พนักงาน, รถ, สินค้า..."
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`${FIORI_CONTROL_INPUT} pl-8`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeScopeTab === "RM" && (
              <div className="inline-flex h-[34px] w-auto items-center gap-0.5 rounded-[4px] border border-[#d9c4a3] bg-[#fef7ec] p-0.5 dark:border-amber-900/60 dark:bg-[#0c162c]">
                {(
                  [
                    { id: "All" as const, label: "RM ทั้งหมด" },
                    { id: "slit" as const, label: "เหล็กม้วนสลิต" },
                    { id: "coil" as const, label: "เหล็กม้วนคอล์ย" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={`rm-prod-${opt.id}`}
                    type="button"
                    onClick={() => setRmProductFilter(opt.id)}
                    className={`h-[28px] rounded-[3px] px-2.5 !text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      rmProductFilter === opt.id
                        ? "bg-[#b45309] text-white"
                        : "text-[#556b82] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <div className="inline-flex h-[34px] w-auto items-center gap-0.5 rounded-[4px] border border-[#b9c9d2] bg-[#f2f5f7] p-0.5 dark:border-[#1e3a5f] dark:bg-[#0c162c]">
              <button
                type="button"
                onClick={() => setTeamFilter("All")}
                className={`h-[28px] rounded-[3px] px-2.5 !text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  teamFilter === "All"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#556b82] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                ทุกทีม
              </button>
              {MH_TEAMS.map((tOpt) => (
                <button
                  key={`filter-team-${tOpt}`}
                  type="button"
                  onClick={() => setTeamFilter(tOpt)}
                  className={`h-[28px] rounded-[3px] px-2.5 !text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    teamFilter === tOpt
                      ? "bg-[#087eaf] text-white"
                      : "text-[#556b82] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  {tOpt}
                </button>
              ))}
            </div>

            <select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              aria-label="กรองตามกะทำงาน"
              className={`${FIORI_CONTROL_SELECT} !w-auto`}
            >
              <option value="All">ทุกกะทำงาน</option>
              {MH_SHIFTS.map((sOpt) => (
                <option key={`filter-shift-${sOpt}`} value={sOpt}>
                  {sOpt}
                </option>
              ))}
            </select>

            <div className="flex min-w-0 items-center gap-1.5">
              <Filter size={13} className="shrink-0 text-[#6a6d70] dark:text-slate-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="กรองตามสถานะ"
                className={`${FIORI_CONTROL_SELECT} !w-auto`}
              >
                <option value="All">ทุกสถานะ</option>
                <option value="In Transit">อยู่ระหว่างการส่ง</option>
                <option value="Completed">จบงานแล้ว</option>
                <option value="Overdue">เกิน SLA (&gt; 20 นาที)</option>
                <option value="Cancelled">ยกเลิก</option>
              </select>
            </div>
          </div>
        </div>

        {/* Grouped Status Accordions: (1) อยู่ระหว่างการส่ง, (2) ส่งสินค้าสำเร็จ */}
        <div className="divide-y divide-[#d9e0e5] dark:divide-[#1e3a5f]">
          {(
            [
              {
                key: "inProgress" as const,
                title: "อยู่ระหว่างการส่ง",
                items: inProgressTransfers,
                totalWeightKg: inProgressTotalWeightKg,
                overdueCount: inProgressTransfers.filter((t) => isRecordOverdue(t, nowMs)).length,
                accent: "sky" as const,
              },
              {
                key: "completed" as const,
                title: "ส่งสินค้าสำเร็จ",
                items: completedTransfers,
                totalWeightKg: completedTotalWeightKg,
                overdueCount: 0,
                accent: "emerald" as const,
              },
              ...(statusFilter === "Cancelled" && cancelledTransfers.length > 0
                ? [
                    {
                      key: "cancelled" as const,
                      title: "รายการที่ยกเลิก",
                      items: cancelledTransfers,
                      totalWeightKg: cancelledTotalWeightKg,
                      overdueCount: 0,
                      accent: "slate" as const,
                    },
                  ]
                : []),
            ]
          ).map((group) => {
            const isExpanded = expandedStatusGroups[group.key];
            const accentTitleClass =
              group.accent === "sky"
                ? "text-[#075985] dark:text-[#38bdf8]"
                : group.accent === "emerald"
                ? "text-[#107e3e] dark:text-emerald-400"
                : "text-[#4a5568] dark:text-slate-300";
            const accentIconBgClass =
              group.accent === "sky"
                ? "border-[#b9d9eb] bg-[#edf7fb] text-[#087eaf] dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                : group.accent === "emerald"
                ? "border-[#a7d7bc] bg-[#f1f8f4] text-[#107e3e] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "border-[#d9e0e5] bg-[#f2f5f7] text-[#556b82] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";

            return (
              <div key={group.key}>
                {/* Collapsible Group Header (SAP Fiori Section Strip) */}
                <button
                  type="button"
                  onClick={() => toggleStatusGroup(group.key)}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center justify-between gap-2.5 bg-[#f7f9fb] px-4 py-2.5 text-left transition-colors hover:bg-[#edf3f8] cursor-pointer dark:bg-[#0e1a33]/80 dark:hover:bg-[#162544]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border ${accentIconBgClass}`}
                    >
                      {group.accent === "sky" ? (
                        <Clock size={12} />
                      ) : group.accent === "emerald" ? (
                        <CheckCircle2 size={12} />
                      ) : (
                        <X size={12} />
                      )}
                    </span>
                    <span className={`truncate text-[13px] font-bold whitespace-nowrap ${accentTitleClass}`}>
                      {group.title}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] font-semibold text-[#6a6d70] tabular-nums whitespace-nowrap dark:text-slate-400">
                      ({group.items.length.toLocaleString()})
                    </span>
                    {group.overdueCount > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-bold whitespace-nowrap text-[#bb0000] dark:text-red-400">
                        <AlertTriangle size={12} />
                        <span>เกิน SLA {group.overdueCount}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-[12.5px] font-bold text-[#1d2d3e] tabular-nums whitespace-nowrap dark:text-white">
                      {group.totalWeightKg.toLocaleString()} กก.
                      <span className="hidden font-medium text-[#6a6d70] sm:inline dark:text-slate-400">
                        {" "}({(group.totalWeightKg / 1000).toFixed(2)} ตัน)
                      </span>
                    </span>

                    <span className={FIORI_BTN_COMPACT_SECONDARY}>
                      {isExpanded ? (
                        <>
                          <ChevronUp size={12} />
                          <span>ย่อ</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown size={12} />
                          <span>แสดง</span>
                        </>
                      )}
                    </span>
                  </div>
                </button>

                {/* Group Table (Rendered only when expanded) */}
                {isExpanded && (() => {
                  const totalItems = group.items.length;
                  const totalPages = Math.max(1, Math.ceil(totalItems / TRANSFER_PAGE_SIZE));
                  const currentPage = Math.min(groupPages[group.key] || 1, totalPages);
                  const startIdx = (currentPage - 1) * TRANSFER_PAGE_SIZE;
                  const endIdx = Math.min(startIdx + TRANSFER_PAGE_SIZE, totalItems);
                  const pagedItems = group.items.slice(startIdx, startIdx + TRANSFER_PAGE_SIZE);
                  const setCurrentGroupPage = (nextPage: number) => {
                    const clamped = Math.max(1, Math.min(totalPages, nextPage));
                    setGroupPages((prev) => ({ ...prev, [group.key]: clamped }));
                  };

                  // Build compact page button list (up to 5 visible numbers)
                  const pageNumbers: number[] = [];
                  const maxButtons = 5;
                  let pageStart = Math.max(1, currentPage - 2);
                  let pageEnd = Math.min(totalPages, pageStart + maxButtons - 1);
                  if (pageEnd - pageStart + 1 < maxButtons) {
                    pageStart = Math.max(1, pageEnd - maxButtons + 1);
                  }
                  for (let p = pageStart; p <= pageEnd; p += 1) {
                    pageNumbers.push(p);
                  }

                  return (
                  <div className="border-t border-[#d9e0e5] dark:border-[#1e3a5f]">
                    <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-[12.5px]">
                      <thead>
                        {activeScopeTab === "RM" ? (
                          <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                            <th className="px-3.5 py-2.5 whitespace-nowrap">วันที่ / เวลา</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">เลขที่ใบสั่งเบิก</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">สินค้า RM</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">เส้นทาง (ต้นทาง → ปลายทาง)</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">จำนวน / น้ำหนักรวม</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">เวลาที่ใช้ส่ง (SLA)</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">พนักงาน</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">รถ</th>
                            <th className="px-3.5 py-2.5 text-right whitespace-nowrap">จัดการ</th>
                          </tr>
                        ) : (
                          <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11.5px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                            <th className="px-3.5 py-2.5 whitespace-nowrap">วันที่</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">พนักงาน</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">รถ</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">สินค้า &amp; ประเภท</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">เส้นทาง</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">ปริมาณ / น้ำหนัก</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">เวลาที่ใช้ส่ง</th>
                            <th className="px-3.5 py-2.5 whitespace-nowrap">สถานะ</th>
                            <th className="px-3.5 py-2.5 text-right whitespace-nowrap">จัดการ</th>
                          </tr>
                        )}
                      </thead>
                      <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                        {totalItems === 0 ? (
                          <tr>
                            <td
                              colSpan={9}
                              className="px-5 py-8 text-center text-[12.5px] whitespace-nowrap text-[#6a6d70] dark:text-slate-400"
                            >
                              ไม่มีรายการในกลุ่ม &quot;{group.title}&quot;
                            </td>
                          </tr>
                        ) : activeScopeTab === "RM" ? (
                          pagedItems.map((tr) => {
                            const durationSec = getRecordDurationSeconds(tr, nowMs);
                            const overdue = isRecordOverdue(tr, nowMs);
                            const durationMins = Math.floor(durationSec / 60);
                            const weightKg = getRecordWeightKg(tr);
                            const coilCount = tr.totalBundles ?? tr.quantity ?? 0;
                            const isActiveRow = tr.status === "In Transit" || tr.status === "Pending";
                            const isCoilRm =
                              tr.rmProductType === "coil" || tr.sourceCollection === "coil_staging";
                            const orderNoDisplay = tr.sourceOrderNo || tr.transferCode;

                            return (
                              <tr
                                key={tr.id}
                                className={`transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544] ${
                                  overdue ? "bg-[#fff5f5] dark:bg-red-950/15" : ""
                                }`}
                              >
                                {/* 1. Date & Start Time */}
                                <td className="px-3.5 py-2.5 font-mono font-bold text-[#1d2d3e] tabular-nums whitespace-nowrap dark:text-slate-100">
                                  <div>{tr.workingDate}</div>
                                  <div className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                                    {tr.startTime ? tr.startTime.slice(0, 5) : "-"}
                                    {tr.endTime ? ` → ${tr.endTime.slice(0, 5)}` : ""}
                                  </div>
                                </td>

                                {/* 2. Order No. + Round */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
                                      {orderNoDisplay}
                                    </span>
                                    {tr.sourceRoundNo && (
                                      <span className="text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400">
                                        · รอบที่ {tr.sourceRoundNo}
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* 3. RM Product Type */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center rounded-[4px] border px-2 py-0.5 text-[11px] font-bold ${
                                      isCoilRm
                                        ? "border-[#c7d2fe] bg-[#eef2ff] text-[#3730a3] dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
                                        : "border-[#b9d9eb] bg-[#edf7fb] text-[#075985] dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200"
                                    }`}
                                  >
                                    {isCoilRm ? "เหล็กม้วนคอล์ย" : "เหล็กม้วนสลิต"}
                                  </span>
                                </td>

                                {/* 4. Route */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1 text-[#075985] dark:text-[#38bdf8]">
                                      <MapPin size={11} className="shrink-0" />
                                      <span>{tr.originFacility}</span>
                                    </span>
                                    <ArrowRight size={12} className="shrink-0 text-slate-400" />
                                    <span className="text-[#107e3e] dark:text-emerald-400">
                                      {tr.destinationFacility}
                                    </span>
                                  </div>
                                </td>

                                {/* 5. Quantity & Total Weight */}
                                <td className="px-3.5 py-2.5 font-mono font-bold text-[#1d2d3e] tabular-nums whitespace-nowrap dark:text-white">
                                  <div>
                                    {coilCount}{" "}
                                    {isCoilRm
                                      ? tr.unit || "ม้วน"
                                      : tr.unit && tr.unit !== "ม้วน"
                                      ? tr.unit
                                      : "แถบ"}{" "}
                                    · {weightKg.toLocaleString()} กก.
                                  </div>
                                  <div className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                                    ({(weightKg / 1000).toFixed(2)} ตัน)
                                  </div>
                                </td>

                                {/* 6. Duration / SLA 20 min */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  {tr.status === "Cancelled" ? (
                                    <span className="text-slate-400">—</span>
                                  ) : (
                                    <div>
                                      <span
                                        title={overdue ? `เกิน SLA (${durationMins} นาที)` : undefined}
                                        className={`inline-flex items-center gap-1 font-mono text-[12px] font-bold tabular-nums whitespace-nowrap ${
                                          overdue
                                            ? "text-[#bb0000] dark:text-red-400"
                                            : "text-[#107e3e] dark:text-emerald-400"
                                        }`}
                                      >
                                        {overdue && <AlertTriangle size={12} className="shrink-0" />}
                                        <span>
                                          {isActiveRow
                                            ? `${formatDurationClock(durationSec)} (กำลังส่ง)`
                                            : formatDurationThai(durationSec)}
                                        </span>
                                      </span>
                                      {overdue && tr.delayReason?.trim() && (
                                        <div
                                          title={`สาเหตุ: ${tr.delayReason}`}
                                          className="mt-0.5 max-w-[180px] truncate text-[11px] font-medium text-[#b45309] dark:text-amber-300"
                                        >
                                          สาเหตุ: {tr.delayReason}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>

                                {/* 7. Driver */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  {isActiveRow && (!tr.driverName || tr.driverName === "รอยืนยันคนขับ") ? (
                                    <span className="text-[11.5px] font-semibold text-[#b45309] dark:text-amber-300">
                                      รอยืนยันคนขับ
                                    </span>
                                  ) : (
                                    <span className="font-semibold text-[#1d2d3e] dark:text-white">
                                      {tr.driverName || "-"}
                                    </span>
                                  )}
                                </td>

                                {/* 8. Vehicle */}
                                <td className="px-3.5 py-2.5 font-mono text-[12px] font-semibold text-[#4a5568] whitespace-nowrap dark:text-slate-300">
                                  {tr.vehicleNumber && tr.vehicleNumber !== "-"
                                    ? `${tr.vehicleNumber}${tr.trailerNumber ? ` + ${tr.trailerNumber}` : ""}`
                                    : tr.trailerNumber || "-"}
                                </td>

                                {/* 9. Actions */}
                                <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                    {overdue && (
                                      <button
                                        type="button"
                                        onClick={() => openDelayReasonModal(tr)}
                                        title={
                                          tr.delayReason?.trim()
                                            ? `สาเหตุ: ${tr.delayReason} (คลิกเพื่อดูหรือแก้ไข)`
                                            : "แจ้งสาเหตุที่ใช้เวลาส่งเกิน 20 นาที"
                                        }
                                        className={
                                          tr.delayReason?.trim()
                                            ? FIORI_BTN_COMPACT_NOTE_DONE
                                            : FIORI_BTN_COMPACT_CRITICAL
                                        }
                                      >
                                        {tr.delayReason?.trim() ? (
                                          <MessageSquareText size={12} className="shrink-0" />
                                        ) : (
                                          <MessageSquareWarning size={12} className="shrink-0" />
                                        )}
                                        <span>{tr.delayReason?.trim() ? "หมายเหตุ ✓" : "หมายเหตุ"}</span>
                                      </button>
                                    )}
                                    {isActiveRow && (
                                      <button
                                        type="button"
                                        onClick={() => openRmConfirmModal(tr)}
                                        className={FIORI_BTN_COMPACT_SUCCESS}
                                      >
                                        <CheckCircle2 size={12} className="shrink-0" />
                                        <span>ยืนยันการส่ง</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedRecord(tr);
                                        setConfirmDeleteId(null);
                                      }}
                                      className={FIORI_BTN_COMPACT_SECONDARY}
                                    >
                                      <FileText size={12} className="shrink-0" />
                                      <span>รายละเอียด</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          pagedItems.map((tr) => {
                            const durationSec = getRecordDurationSeconds(tr, nowMs);
                            const overdue = isRecordOverdue(tr, nowMs);
                            const durationMins = Math.floor(durationSec / 60);
                            const weightKg = getRecordWeightKg(tr);
                            const bundles = tr.totalBundles ?? tr.quantity ?? 0;
                            const statusInfo = getStatusBadgeInfo(tr.status);
                            const isActiveRow = tr.status === "In Transit" || tr.status === "Pending";

                            return (
                              <tr
                                key={tr.id}
                                className={`transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544] ${
                                  overdue ? "bg-[#fff5f5] dark:bg-red-950/15" : ""
                                }`}
                              >
                                {/* 1. Date */}
                                <td className="px-3.5 py-2.5 font-mono font-bold text-[#1d2d3e] tabular-nums whitespace-nowrap dark:text-slate-100">
                                  {tr.workingDate}
                                </td>

                                {/* 2. Operator */}
                                <td className="px-3.5 py-2.5 font-semibold text-[#1d2d3e] whitespace-nowrap dark:text-white">
                                  {tr.driverName || "-"}
                                </td>

                                {/* 3. Vehicle */}
                                <td className="px-3.5 py-2.5 font-mono text-[12px] font-semibold text-[#4a5568] whitespace-nowrap dark:text-slate-300">
                                  {tr.vehicleNumber && tr.vehicleNumber !== "-"
                                    ? `${tr.vehicleNumber}${tr.trailerNumber ? ` + ${tr.trailerNumber}` : ""}`
                                    : tr.trailerNumber || "-"}
                                </td>

                                {/* 4. Item & Transfer Type */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  <span className="font-semibold text-[#1d2d3e] dark:text-white">
                                    {tr.itemName}
                                  </span>
                                  <span className="mx-1.5 text-slate-400">·</span>
                                  <span className="text-[#556b82] dark:text-slate-300">
                                    {tr.transferType || tr.productCategory}
                                  </span>
                                </td>

                                {/* 4. Route */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap">
                                    <span className="text-[#075985] dark:text-[#38bdf8]">
                                      {tr.originFacility}
                                    </span>
                                    <ArrowRight size={12} className="shrink-0 text-slate-400" />
                                    <span className="text-[#107e3e] dark:text-emerald-400">
                                      {tr.destinationFacility}
                                    </span>
                                  </div>
                                </td>

                                {/* 5. Quantity / Weight */}
                                <td className="px-3.5 py-2.5 font-mono font-bold text-[#1d2d3e] tabular-nums whitespace-nowrap dark:text-white">
                                  {bundles} มัด · {weightKg.toLocaleString()} กก.
                                </td>

                                {/* 6. Duration / SLA */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  {tr.status === "Cancelled" ? (
                                    <span className="text-slate-400">—</span>
                                  ) : (
                                    <div>
                                      <span
                                        title={overdue ? `เกิน SLA (${durationMins} นาที)` : undefined}
                                        className={`inline-flex items-center gap-1 font-mono text-[12px] font-bold tabular-nums whitespace-nowrap ${
                                          overdue
                                            ? "text-[#bb0000] dark:text-red-400"
                                            : "text-[#107e3e] dark:text-emerald-400"
                                        }`}
                                      >
                                        {overdue && <AlertTriangle size={12} className="shrink-0" />}
                                        <span>
                                          {isActiveRow
                                            ? `${formatDurationClock(durationSec)} (กำลังส่ง)`
                                            : formatDurationThai(durationSec)}
                                        </span>
                                      </span>
                                      {overdue && tr.delayReason?.trim() && (
                                        <div
                                          title={`สาเหตุ: ${tr.delayReason}`}
                                          className="mt-0.5 max-w-[180px] truncate text-[11px] font-medium text-[#b45309] dark:text-amber-300"
                                        >
                                          สาเหตุ: {tr.delayReason}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>

                                {/* 7. Status */}
                                <td className="px-3.5 py-2.5 whitespace-nowrap">
                                  <span
                                    className={`inline-block rounded-[4px] border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${statusInfo.classes}`}
                                  >
                                    {statusInfo.label}
                                  </span>
                                </td>

                                {/* 8. Actions */}
                                <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                                    {overdue && (
                                      <button
                                        type="button"
                                        onClick={() => openDelayReasonModal(tr)}
                                        title={
                                          tr.delayReason?.trim()
                                            ? `สาเหตุ: ${tr.delayReason} (คลิกเพื่อดูหรือแก้ไข)`
                                            : "แจ้งสาเหตุที่ใช้เวลาส่งเกิน 20 นาที"
                                        }
                                        className={
                                          tr.delayReason?.trim()
                                            ? FIORI_BTN_COMPACT_NOTE_DONE
                                            : FIORI_BTN_COMPACT_CRITICAL
                                        }
                                      >
                                        {tr.delayReason?.trim() ? (
                                          <MessageSquareText size={12} className="shrink-0" />
                                        ) : (
                                          <MessageSquareWarning size={12} className="shrink-0" />
                                        )}
                                        <span>{tr.delayReason?.trim() ? "หมายเหตุ ✓" : "หมายเหตุ"}</span>
                                      </button>
                                    )}
                                    {isActiveRow && (
                                      <button
                                        type="button"
                                        onClick={() => handleCompleteTrip(tr)}
                                        className={FIORI_BTN_COMPACT_SUCCESS}
                                      >
                                        <CheckCircle2 size={12} className="shrink-0" />
                                        <span>ยืนยันจบงาน</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedRecord(tr);
                                        setConfirmDeleteId(null);
                                      }}
                                      className={FIORI_BTN_COMPACT_SECONDARY}
                                    >
                                      <FileText size={12} className="shrink-0" />
                                      <span>รายละเอียด</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                    </div>

                    {/* SAP Fiori Next-Page Pagination Bar (30 items/page) */}
                    {totalItems > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#e5eaee] bg-[#fafbfc] px-4 py-2 text-[12px] dark:border-[#1e3a5f] dark:bg-[#0b172d]">
                        <div className="font-medium text-[#556b82] tabular-nums dark:text-slate-300">
                          แสดง <span className="font-bold text-[#1d2d3e] dark:text-white">{(startIdx + 1).toLocaleString()}–{endIdx.toLocaleString()}</span> จาก{" "}
                          <span className="font-bold text-[#1d2d3e] dark:text-white">{totalItems.toLocaleString()}</span> รายการ
                          <span className="ml-1.5 text-[11px] text-[#6a6d70] dark:text-slate-400">
                            (หน้า {currentPage}/{totalPages} · {TRANSFER_PAGE_SIZE} รายการ/หน้า)
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            disabled={currentPage <= 1}
                            onClick={() => setCurrentGroupPage(currentPage - 1)}
                            className={FIORI_BTN_COMPACT_SECONDARY}
                          >
                            <ChevronLeft size={13} className="shrink-0" />
                            <span>ก่อนหน้า</span>
                          </button>

                          {pageStart > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() => setCurrentGroupPage(1)}
                                className={`${FIORI_BTN_COMPACT_SECONDARY} min-w-[28px] px-2 font-mono`}
                              >
                                1
                              </button>
                              {pageStart > 2 && (
                                <span className="px-1 text-slate-400 select-none">…</span>
                              )}
                            </>
                          )}

                          {pageNumbers.map((pageNum) => (
                            <button
                              key={`${group.key}-page-${pageNum}`}
                              type="button"
                              onClick={() => setCurrentGroupPage(pageNum)}
                              className={`inline-flex h-[28px] min-w-[28px] items-center justify-center rounded-[4px] border px-2 font-mono text-[12px] font-bold tabular-nums transition-colors cursor-pointer ${
                                pageNum === currentPage
                                  ? "border-[#087eaf] bg-[#087eaf] text-white"
                                  : "border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8]"
                              }`}
                            >
                              {pageNum}
                            </button>
                          ))}

                          {pageEnd < totalPages && (
                            <>
                              {pageEnd < totalPages - 1 && (
                                <span className="px-1 text-slate-400 select-none">…</span>
                              )}
                              <button
                                type="button"
                                onClick={() => setCurrentGroupPage(totalPages)}
                                className={`${FIORI_BTN_COMPACT_SECONDARY} min-w-[28px] px-2 font-mono`}
                              >
                                {totalPages}
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={currentPage >= totalPages}
                            onClick={() => setCurrentGroupPage(currentPage + 1)}
                            className={FIORI_BTN_COMPACT_SECONDARY}
                          >
                            <span>ถัดไป</span>
                            <ChevronRight size={13} className="shrink-0" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })()}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 text-[12px] text-[#6a6d70] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-400">
          <span className="tabular-nums">
            อยู่ระหว่างการส่ง {inProgressTransfers.length} · ส่งสินค้าสำเร็จ {completedTransfers.length} (แท็บ {activeScopeTab} ทั้งหมด {scopedTransfers.length} รายการ)
          </span>
          <span>ระบบปฏิบัติการขนย้ายโฟล์คลิฟท์ (Material Handling)</span>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 5. VIEW DETAILS MODAL                                                 */}
      {/* ===================================================================== */}
      {selectedRecord && (
        <div className="modal-backdrop">
          <div
            className="modal-container transfer-modal-card max-h-[calc(100dvh-32px)] flex flex-col min-h-0 overflow-hidden"
            style={{ maxWidth: 620, width: "95%" }}
          >
            <div className="modal-header-box shrink-0" style={{ padding: "18px 24px" }}>
              <div>
                <div className="modal-title-text flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-extrabold ${
                      isRmTransferRecord(selectedRecord)
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                        : "bg-cyan-100 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300"
                    }`}
                  >
                    {isRmTransferRecord(selectedRecord) ? "ย้ายงาน RM" : "ย้ายงาน FG"}
                  </span>
                  <span>
                    {isRmTransferRecord(selectedRecord) && selectedRecord.sourceOrderNo
                      ? `ใบสั่งเบิก: ${selectedRecord.sourceOrderNo}${selectedRecord.sourceRoundNo ? ` (รอบที่ ${selectedRecord.sourceRoundNo})` : ""}`
                      : `รายละเอียดการขนย้าย: ${selectedRecord.transferCode}`}
                  </span>
                </div>
                <div className="modal-sub-text" style={{ marginTop: 2 }}>
                  วันที่ {selectedRecord.workingDate} ·{" "}
                  {isRmTransferRecord(selectedRecord)
                    ? `รหัสงาน ${selectedRecord.transferCode}`
                    : `บันทึกโดย ${selectedRecord.driverName}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRecord(null);
                  setConfirmDeleteId(null);
                }}
                className="modal-close-btn"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-6 text-xs sm:grid-cols-2">
              <div>
                <div className="modal-label-text">พนักงานขับรถ / รถ / หางลาก</div>
                <div className="modal-val-text mt-1 font-bold">
                  {selectedRecord.driverName}
                  {(selectedRecord.vehicleNumber && selectedRecord.vehicleNumber !== "-") ||
                  selectedRecord.trailerNumber
                    ? ` (${[
                        selectedRecord.vehicleNumber && selectedRecord.vehicleNumber !== "-"
                          ? selectedRecord.vehicleNumber
                          : null,
                        selectedRecord.trailerNumber ? `หาง ${selectedRecord.trailerNumber}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")})`
                    : ""}
                </div>
                <div className="mt-1 text-[11px] opacity-80">
                  {selectedRecord.team || "-"} · {selectedRecord.shift || "-"} · พื้นที่:{" "}
                  {selectedRecord.workArea || "-"}
                </div>
              </div>

              <div>
                <div className="modal-label-text">ชื่อสินค้า &amp; ประเภทการย้าย</div>
                <div className="modal-val-text mt-1 font-bold">
                  {selectedRecord.itemName} ·{" "}
                  {selectedRecord.transferType || selectedRecord.productCategory}
                </div>
              </div>

              <div>
                <div className="modal-label-text">ต้นทาง</div>
                <div className="mt-1 font-bold text-sky-700 dark:text-sky-300">
                  {selectedRecord.originFacility}
                </div>
              </div>

              <div>
                <div className="modal-label-text">ปลายทาง</div>
                <div className="mt-1 font-bold text-emerald-700 dark:text-emerald-300">
                  {selectedRecord.destinationFacility}
                </div>
              </div>

              <div>
                <div className="modal-label-text">รายละเอียดจำนวนและน้ำหนัก</div>
                <div className="modal-val-text mt-1 font-bold tabular-nums">
                  {(selectedRecord.totalBundles ?? selectedRecord.quantity) || 0}{" "}
                  {isRmTransferRecord(selectedRecord)
                    ? selectedRecord.rmProductType === "coil" ||
                      selectedRecord.sourceCollection === "coil_staging"
                      ? selectedRecord.unit || "ม้วน"
                      : selectedRecord.unit && selectedRecord.unit !== "ม้วน"
                      ? selectedRecord.unit
                      : "แถบ"
                    : selectedRecord.unit || "มัด"}{" "}
                  ·{" "}
                  {getRecordWeightKg(selectedRecord).toLocaleString()} กก. ({selectedRecord.weightTon} ตัน)
                  {!isRmTransferRecord(selectedRecord) &&
                    typeof selectedRecord.fullBundles === "number" &&
                    typeof selectedRecord.weightPerBundleKg === "number" && (
                      <div className="mt-0.5 text-[11px] font-normal opacity-80">
                        {selectedRecord.fullBundles} มัดเต็ม × {selectedRecord.weightPerBundleKg} กก.
                        {(selectedRecord.remainderWeightKg || 0) > 0
                          ? ` + เศษ ${selectedRecord.remainderWeightKg} กก.`
                          : ""}
                      </div>
                    )}
                </div>
              </div>

              <div>
                <div className="modal-label-text">เวลาเริ่ม - จบ &amp; SLA (20 นาที)</div>
                <div className="modal-val-text mt-1">
                  <div>
                    เริ่ม {selectedRecord.startTime || "-"} ➔ จบ{" "}
                    {selectedRecord.endTime || "กำลังดำเนินการ"}
                  </div>
                  {selectedRecord.status !== "Cancelled" && (
                    <div
                      className={`mt-1 font-extrabold ${
                        isRecordOverdue(selectedRecord, nowMs)
                          ? "text-red-600 dark:text-red-400"
                          : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      ใช้เวลา: {formatDurationThai(getRecordDurationSeconds(selectedRecord, nowMs))}
                      {isRecordOverdue(selectedRecord, nowMs) ? " (เกินเวลา SLA 20 นาที)" : " (ผ่านเกณฑ์ SLA)"}
                    </div>
                  )}
                </div>
              </div>

              {isRecordOverdue(selectedRecord, nowMs) && (
                <div className="sm:col-span-2 rounded-[6px] border border-amber-300 bg-amber-50/80 p-3.5 dark:border-amber-800/80 dark:bg-amber-950/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#b45309] dark:text-amber-300">
                      <MessageSquareWarning size={14} className="shrink-0" />
                      <span>หมายเหตุสาเหตุการส่งเกิน 20 นาที</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openDelayReasonModal(selectedRecord)}
                      className={FIORI_BTN_COMPACT_CRITICAL}
                    >
                      <span>{selectedRecord.delayReason?.trim() ? "แก้ไขสาเหตุ" : "แจ้งสาเหตุ"}</span>
                    </button>
                  </div>
                  {selectedRecord.delayReason?.trim() ? (
                    <div className="mt-2 space-y-1">
                      <div className="text-[12.5px] font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                        {selectedRecord.delayReason}
                      </div>
                      {(selectedRecord.delayReasonUpdatedBy || selectedRecord.delayReasonUpdatedAt) && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          บันทึกโดย {selectedRecord.delayReasonUpdatedBy || "-"}
                          {selectedRecord.delayReasonUpdatedAt
                            ? ` · ${selectedRecord.delayReasonUpdatedAt}`
                            : ""}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-1.5 text-[11.5px] text-amber-800 dark:text-amber-200/80">
                      ยังไม่ได้บันทึกสาเหตุที่ส่งเกิน 20 นาที กดปุ่ม &quot;แจ้งสาเหตุ&quot; เพื่อระบุรายละเอียด
                    </div>
                  )}
                </div>
              )}

              {selectedRecord.notes && (
                <div className="modal-notes-box sm:col-span-2">
                  <div className="modal-label-text">หมายเหตุทั่วไป</div>
                  <div className="modal-val-text mt-1 font-medium">{selectedRecord.notes}</div>
                </div>
              )}
            </div>

            <div className="modal-footer-box shrink-0 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {selectedRecord.status !== "Completed" && (
                  <button
                    type="button"
                    onClick={() => handleCompleteTrip(selectedRecord)}
                    className={FIORI_BTN_SUCCESS}
                  >
                    <CheckCircle2 size={13} className="shrink-0" />
                    <span>{isRmTransferRecord(selectedRecord) ? "ยืนยันการส่ง" : "ยืนยันจบงาน"}</span>
                  </button>
                )}

                {confirmDeleteId === selectedRecord.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDeleteTransfer(selectedRecord.id)}
                      className={FIORI_BTN_DANGER}
                    >
                      ยืนยันลบถาวร
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className={FIORI_BTN_SECONDARY}
                    >
                      ยกเลิก
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedRecord.id)}
                    className={FIORI_BTN_DANGER_GHOST}
                  >
                    <Trash2 size={13} className="shrink-0" />
                    <span>ลบรายการ</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                className={FIORI_BTN_PRIMARY}
                onClick={() => {
                  setSelectedRecord(null);
                  setConfirmDeleteId(null);
                }}
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. RM 1-STEP DELIVERY CONFIRMATION MODAL                              */}
      {/* ===================================================================== */}
      {rmConfirmTarget && (
        <div
          className="modal-backdrop z-[120]!"
          onMouseDown={() => {
            if (!isConfirmingRm) setRmConfirmTarget(null);
          }}
        >
          <form
            onSubmit={handleConfirmRmDelivery}
            onMouseDown={(e) => e.stopPropagation()}
            className="modal-container transfer-modal-card max-h-[calc(100dvh-32px)] flex flex-col min-h-0 overflow-hidden"
            style={{ maxWidth: 540, width: "95%" }}
          >
            <div className="modal-header-box shrink-0" style={{ padding: "16px 22px" }}>
              <div>
                <div className="modal-title-text flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />
                  <span>ยืนยันการส่งงาน RM</span>
                </div>
                <div className="modal-sub-text" style={{ marginTop: 2 }}>
                  ตรวจสอบชื่อคนขับและหมายเลขรถ (ดึงจากกะวันนี้ให้อัตโนมัติ · เปลี่ยนได้ก่อนยืนยัน)
                </div>
              </div>
              <button
                type="button"
                disabled={isConfirmingRm}
                onClick={() => setRmConfirmTarget(null)}
                className="modal-close-btn"
              >
                <X size={20} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* Summary Card */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-amber-600 px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                      {rmConfirmTarget.itemName}
                    </span>
                    <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
                      ใบสั่ง {rmConfirmTarget.sourceOrderNo || rmConfirmTarget.transferCode}
                    </span>
                    {rmConfirmTarget.sourceRoundNo && (
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10.5px] font-bold text-slate-700 dark:bg-[#162544] dark:text-slate-200">
                        รอบที่ {rmConfirmTarget.sourceRoundNo}
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono text-xs font-extrabold tabular-nums ${
                      isRecordOverdue(rmConfirmTarget, nowMs)
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    SLA {formatDurationClock(getRecordDurationSeconds(rmConfirmTarget, nowMs))}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                      เส้นทางขนย้าย
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 font-bold">
                      <span className="text-sky-700 dark:text-sky-300">
                        {rmConfirmTarget.originFacility}
                      </span>
                      <ArrowRight size={12} className="text-slate-400" />
                      <span className="text-emerald-700 dark:text-emerald-300">
                        {rmConfirmTarget.destinationFacility}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                      จำนวนและน้ำหนักรวมรอบนี้
                    </div>
                    <div className="mt-0.5 font-mono font-extrabold text-slate-900 tabular-nums dark:text-white">
                      {(rmConfirmTarget.totalBundles ?? rmConfirmTarget.quantity) || 0}{" "}
                      {rmConfirmTarget.rmProductType === "coil" ||
                      rmConfirmTarget.sourceCollection === "coil_staging"
                        ? rmConfirmTarget.unit || "ม้วน"
                        : rmConfirmTarget.unit && rmConfirmTarget.unit !== "ม้วน"
                        ? rmConfirmTarget.unit
                        : "แถบ"}{" "}
                      ·{" "}
                      {getRecordWeightKg(rmConfirmTarget).toLocaleString()} กก. (
                      {(getRecordWeightKg(rmConfirmTarget) / 1000).toFixed(2)} ตัน)
                    </div>
                  </div>
                </div>
              </div>

              {/* Editable Driver & Vehicle Fields */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className={FIORI_LABEL}>
                    <span>พนักงานขับรถ <span className="text-[#bb0000]">*</span></span>
                  </label>
                  <select
                    required
                    value={rmDriverName}
                    onChange={(e) => handleSelectRmDriver(e.target.value)}
                    className={FIORI_CONTROL_SELECT}
                  >
                    <option value="">-- เลือกพนักงานขับรถ --</option>
                    {rmDriverOptions.map((name) => (
                      <option key={`rm-modal-drv-${name}`} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className={FIORI_LABEL}>หมายเลขรถโฟล์คลิฟท์</label>
                  <select
                    value={rmVehicleNumber}
                    onChange={(e) => {
                      rmDriverTouchedRef.current = true;
                      setRmVehicleNumber(e.target.value);
                    }}
                    className={`${FIORI_CONTROL_SELECT} font-mono`}
                  >
                    <option value="">-- ไม่ระบุ / เลือกหมายเลขรถ --</option>
                    {drivableVehicles.map((v) => (
                      <option key={`rm-modal-veh-${v.id}`} value={v.vehicleId}>
                        {v.vehicleId} ({getVehicleTypeDisplayLabel(v.vehicleType, v)})
                      </option>
                    ))}
                    {rmVehicleNumber &&
                      !drivableVehicles.some((v) => v.vehicleId === rmVehicleNumber) && (
                        <option value={rmVehicleNumber}>{rmVehicleNumber}</option>
                      )}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className={FIORI_LABEL}>ทีม</label>
                  <select
                    value={rmTeam}
                    onChange={(e) => {
                      rmDriverTouchedRef.current = true;
                      setRmTeam(e.target.value);
                    }}
                    className={FIORI_CONTROL_SELECT}
                  >
                    {MH_TEAMS.map((tOpt) => (
                      <option key={`rm-modal-team-${tOpt}`} value={tOpt}>
                        {tOpt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className={FIORI_LABEL}>กะทำงาน</label>
                  <select
                    value={rmShift}
                    onChange={(e) => {
                      rmDriverTouchedRef.current = true;
                      setRmShift(e.target.value);
                    }}
                    className={FIORI_CONTROL_SELECT}
                  >
                    {MH_SHIFTS.map((sOpt) => (
                      <option key={`rm-modal-shift-${sOpt}`} value={sOpt}>
                        {sOpt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={FIORI_LABEL}>หมายเหตุเพิ่มเติม (ถ้ามี)</label>
                <input
                  type="text"
                  value={rmConfirmNotes}
                  onChange={(e) => setRmConfirmNotes(e.target.value)}
                  placeholder="ระบุหมายเหตุการส่งงาน (ไม่บังคับ)..."
                  className={FIORI_CONTROL_INPUT}
                />
              </div>

              <div className="rounded-[4px] border border-[#a7d7bc] bg-[#f1f8f4] px-3 py-2 text-[11.5px] font-medium text-[#107e3e] dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                เมื่อกดยืนยัน ระบบจะปิดเวลา SLA 20 นาที และเปลี่ยนสถานะรายการในหน้าเตรียมเบิก (เหล็กสลิต/คอล์ย) จาก &quot;อยู่ระหว่างขนส่ง&quot; เป็น &quot;ส่งสำเร็จ&quot; อัตโนมัติ
              </div>
            </div>

            <div className="modal-footer-box shrink-0 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isConfirmingRm}
                onClick={() => setRmConfirmTarget(null)}
                className={FIORI_BTN_SECONDARY}
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={isConfirmingRm}
                className={FIORI_BTN_SUCCESS}
              >
                <CheckCircle2 size={14} className="shrink-0" />
                <span>{isConfirmingRm ? "กำลังบันทึก..." : "ยืนยันการส่งสำเร็จ"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 7. SLA DELAY REASON MODAL (> 20 MINUTES)                              */}
      {/* ===================================================================== */}
      {delayReasonTarget && (
        <div
          className="modal-backdrop z-[130]!"
          onMouseDown={() => {
            if (!isSavingDelayReason) {
              setDelayReasonTarget(null);
              setDelayReasonText("");
            }
          }}
        >
          <form
            onSubmit={handleSaveDelayReason}
            onMouseDown={(e) => e.stopPropagation()}
            className="modal-container transfer-modal-card max-h-[calc(100dvh-32px)] flex flex-col min-h-0 overflow-hidden"
            style={{ maxWidth: 540, width: "95%" }}
          >
            <div className="modal-header-box shrink-0" style={{ padding: "16px 22px" }}>
              <div>
                <div className="modal-title-text flex items-center gap-2">
                  <MessageSquareWarning size={18} className="text-[#d97706] dark:text-amber-400" />
                  <span>แจ้งสาเหตุการส่งเกิน 20 นาที</span>
                </div>
                <div className="modal-sub-text" style={{ marginTop: 2 }}>
                  ระบุหมายเหตุหรือสาเหตุที่ทำให้การขนย้ายใช้เวลาเกินเกณฑ์ SLA 20 นาที
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingDelayReason}
                onClick={() => {
                  setDelayReasonTarget(null);
                  setDelayReasonText("");
                }}
                className="modal-close-btn"
              >
                <X size={20} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* Overdue Transfer Summary */}
              <div className="rounded-[6px] border border-red-200 bg-red-50/75 p-3.5 dark:border-red-900/60 dark:bg-red-950/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[13px] font-bold text-slate-900 dark:text-white">
                      {isRmTransferRecord(delayReasonTarget) && delayReasonTarget.sourceOrderNo
                        ? `ใบสั่ง ${delayReasonTarget.sourceOrderNo}`
                        : delayReasonTarget.transferCode}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {delayReasonTarget.itemName}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[12px] font-bold text-[#bb0000] tabular-nums dark:text-red-400">
                    <AlertTriangle size={12} className="shrink-0" />
                    <span>
                      ใช้เวลา {formatDurationThai(getRecordDurationSeconds(delayReasonTarget, nowMs))}
                    </span>
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
                  <span>
                    เส้นทาง: <strong className="text-[#075985] dark:text-sky-300">{delayReasonTarget.originFacility}</strong>{" "}
                    → <strong className="text-[#107e3e] dark:text-emerald-400">{delayReasonTarget.destinationFacility}</strong>
                  </span>
                  <span>
                    พนักงาน: <strong>{delayReasonTarget.driverName || "-"}</strong>
                  </span>
                </div>
              </div>

              {/* Quick Reason Presets */}
              <div>
                <div className={FIORI_LABEL}>เลือกสาเหตุที่พบบ่อย (คลิกเพื่อเติมข้อความ)</div>
                <div className="flex flex-wrap gap-1.5">
                  {DELAY_REASON_PRESETS.map((preset) => {
                    const isSelected = delayReasonText.trim() === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDelayReasonText(preset)}
                        className={`rounded-[4px] border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? "border-[#087eaf] bg-[#edf7fb] text-[#075985] dark:border-sky-500 dark:bg-sky-950/60 dark:text-sky-300"
                            : "border-[#cfd8df] bg-white text-slate-700 hover:border-[#087eaf] hover:bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:border-sky-500"
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reason Textarea */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="mh-delay-reason-input" className={FIORI_LABEL}>
                    <span>
                      รายละเอียดสาเหตุที่ส่งเกิน 20 นาที <span className="text-[#bb0000]">*</span>
                    </span>
                  </label>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {delayReasonText.length}/500
                  </span>
                </div>
                <textarea
                  id="mh-delay-reason-input"
                  rows={3}
                  maxLength={500}
                  required
                  value={delayReasonText}
                  onChange={(e) => setDelayReasonText(e.target.value)}
                  placeholder="ระบุสาเหตุที่ทำให้การขนย้ายเกิน 20 นาที เช่น รอคิวลงสินค้าหน้าเครื่อง TM03 หรือรอเปิดประตูคลัง..."
                  className="w-full rounded-[4px] border border-[#b9c9d2] bg-white p-2.5 text-[12.5px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]"
                />
                {delayReasonTarget.delayReasonUpdatedBy && delayReasonTarget.delayReasonUpdatedAt && (
                  <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    บันทึกล่าสุดโดย {delayReasonTarget.delayReasonUpdatedBy} เมื่อ{" "}
                    {delayReasonTarget.delayReasonUpdatedAt}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer-box shrink-0 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingDelayReason}
                onClick={() => {
                  setDelayReasonTarget(null);
                  setDelayReasonText("");
                }}
                className={FIORI_BTN_SECONDARY}
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={isSavingDelayReason}
                className={FIORI_BTN_PRIMARY}
              >
                <CheckCircle2 size={14} className="shrink-0" />
                <span>{isSavingDelayReason ? "กำลังบันทึก..." : "บันทึกหมายเหตุ"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product -> Transfer Type Mapping Settings Modal */}
      {isTransferTypeRuleModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[1px] sm:p-4">
            <form
              onSubmit={handleSaveTransferTypeRules}
              className="flex max-h-[88vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-2xl dark:border-[#1e3a5f] dark:bg-[#111e38]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-3 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-[13.5px] font-bold text-[#1d2d3e] dark:text-white">
                    <Settings2 size={15} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                    <span className="truncate">ตั้งค่ากลุ่มประเภทการย้ายตามชื่อสินค้า</span>
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#556b82] dark:text-slate-400">
                    เมื่อเลือกหรือระบุชื่อสินค้าในช่อง 2. สินค้า ระบบจะเลือกประเภทการย้ายให้อัตโนมัติ (เช่น เหล็กตัวซี → FG)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTransferTypeRuleModalOpen(false)}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-[#cfd8df] bg-white text-slate-500 hover:bg-slate-100 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-300 dark:hover:bg-[#152b4f]"
                  aria-label="ปิดหน้าต่าง"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
                {/* Add custom transfer type group */}
                <div className="rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] p-3 dark:border-[#1e3a5f] dark:bg-[#0d1930]">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-[#32363a] dark:text-slate-200">
                      กลุ่มประเภทการย้ายที่มีในระบบ
                    </span>
                    <span className="text-[11px] text-[#556b82] dark:text-slate-400">
                      {ruleDraftTransferTypes.length} กลุ่ม
                    </span>
                  </div>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {ruleDraftTransferTypes.map((grp) => (
                      <span
                        key={grp}
                        className="inline-flex items-center rounded-[4px] border border-[#b9c9d2] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#075985] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-[#38bdf8]"
                      >
                        {grp}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newRuleGroupInput}
                      onChange={(e) => setNewRuleGroupInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddRuleGroupOption();
                        }
                      }}
                      placeholder="เพิ่มกลุ่มประเภทใหม่ เช่น FG, WIP, งานส่งออก..."
                      className={FIORI_CONTROL_INPUT}
                    />
                    <button
                      type="button"
                      onClick={handleAddRuleGroupOption}
                      disabled={!newRuleGroupInput.trim()}
                      className={FIORI_BTN_SECONDARY}
                    >
                      <Plus size={13} className="shrink-0" />
                      <span>เพิ่มกลุ่ม</span>
                    </button>
                  </div>
                </div>

                {/* Product -> Transfer Type Mapping List */}
                <div className="overflow-hidden rounded-[4px] border border-[#d9e0e5] dark:border-[#1e3a5f]">
                  <div className="grid grid-cols-12 gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 text-[11.5px] font-bold text-[#32363a] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200">
                    <div className="col-span-6">ชื่อสินค้า (ช่อง 2. สินค้า)</div>
                    <div className="col-span-6">กลุ่มประเภทการย้ายอัตโนมัติ</div>
                  </div>
                  <div className="divide-y divide-[#edf1f4] dark:divide-[#1e3a5f]">
                    {ruleDraftProducts.map((prod) => (
                      <div
                        key={prod}
                        className="grid grid-cols-12 items-center gap-2 px-3 py-2 bg-white dark:bg-[#111e38]"
                      >
                        <div className="col-span-6 min-w-0 truncate text-[12px] font-semibold text-[#1d2d3e] dark:text-slate-100">
                          {prod}
                        </div>
                        <div className="col-span-6 min-w-0">
                          <select
                            value={ruleDraftMap[prod] || ""}
                            onChange={(e) =>
                              setRuleDraftMap((prev) => ({
                                ...prev,
                                [prod]: e.target.value,
                              }))
                            }
                            className={FIORI_CONTROL_SELECT}
                          >
                            <option value="">-- ไม่กำหนด (เลือกเอง) --</option>
                            {ruleDraftTransferTypes.map((grp) => (
                              <option key={`${prod}-${grp}`} value={grp}>
                                {grp}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Add new product with mapping right inside modal */}
                <div className="rounded-[4px] border border-dashed border-[#b9c9d2] bg-[#f7f9fb]/70 p-3 dark:border-[#1e3a5f] dark:bg-[#0d1930]/60">
                  <div className="mb-1.5 text-[11.5px] font-semibold text-[#32363a] dark:text-slate-200">
                    เพิ่มชื่อสินค้าใหม่พร้อมกำหนดกลุ่มประเภท
                  </div>
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-6 min-w-0">
                      <input
                        type="text"
                        value={newRuleProductInput}
                        onChange={(e) => setNewRuleProductInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddRuleProductRow();
                          }
                        }}
                        placeholder="ชื่อสินค้า เช่น เหล็กกล่อง..."
                        className={FIORI_CONTROL_INPUT}
                      />
                    </div>
                    <div className="col-span-4 min-w-0">
                      <select
                        value={newRuleProductGroup}
                        onChange={(e) => setNewRuleProductGroup(e.target.value)}
                        className={FIORI_CONTROL_SELECT}
                      >
                        <option value="">ไม่กำหนด</option>
                        {ruleDraftTransferTypes.map((grp) => (
                          <option key={`new-prod-${grp}`} value={grp}>
                            {grp}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <button
                        type="button"
                        onClick={handleAddRuleProductRow}
                        disabled={!newRuleProductInput.trim()}
                        className={`${FIORI_BTN_SECONDARY} w-full px-2`}
                      >
                        <Plus size={13} className="shrink-0" />
                        <span className="hidden sm:inline">เพิ่ม</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                <button
                  type="button"
                  disabled={isSavingTransferTypeRules}
                  onClick={() => setIsTransferTypeRuleModalOpen(false)}
                  className={FIORI_BTN_SECONDARY}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSavingTransferTypeRules}
                  className={FIORI_BTN_PRIMARY}
                >
                  <CheckCircle2 size={13} className="shrink-0" />
                  <span>{isSavingTransferTypeRules ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}
