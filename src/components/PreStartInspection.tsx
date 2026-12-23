/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Plus,
  X,
  Check,
  Trash2,
  RotateCcw,
  Image as ImageIcon,
  Upload,
  Wrench,
  Truck,
  Zap,
  Link2,
  Box,
  History,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  List,
  LayoutGrid,
  Pencil,
  RefreshCw,
  MapPin,
  Users,
  Sun,
  Moon,
  UserCheck,
  Info,
  Loader2,
  Camera,
  BookOpen,
  ClipboardCheck,
  ZoomIn,
  Clock,
} from "lucide-react";
import { Vehicle } from "../types/officer";
import { useAuth } from "../contexts/AuthContext";
import {
  classifyPreStartVehicleCategory,
  getVehicleTypeDisplayLabel,
  PreStartVehicleCategoryKey,
} from "../utils/vehicleHelpers";
import {
  appendWmsActivityLog,
  getActiveRecorderDisplay,
} from "../services/authWorkforceService";
import {
  buildPreStartTemplateItemDocId,
  confirmMhPreStartInspectionBySupervisorToCloud,
  deleteMhPreStartTemplateDocFromCloud,
  fetchMhDailyDutiesOnce,
  loadCachedMhDailyDuties,
  MH_SHIFTS,
  MhDailyDutyRecord,
  MhPreStartChecklistItem,
  MhPreStartInspectionRecord,
  MhPreStartSectionConfigDoc,
  MhPreStartTemplateDoc,
  saveMhPreStartInspectionToCloud,
  saveMhPreStartTemplateDocToCloud,
  subscribeToMhDailyDuties,
  subscribeToMhPreStartInspections,
  subscribeToMhPreStartTemplates,
  syncMhPreStartCategoryTemplatesToCloud,
} from "../services/forkliftDataService";
import {
  ALL_PRESTART_CATEGORIES,
  CategoryChecklistTemplateMap,
  CategorySectionsMap,
  ChecklistTemplateItem,
  compressChecklistImageFile,
  DEFAULT_INSPECTION_SECTIONS,
  EV_REFERENCE_POSTER_URL,
  extractItemSequenceNumber,
  extractLeadingItemNumber,
  FORKLIFT_REFERENCE_POSTER_URL,
  FULL_REFERENCE_POSTER_URL,
  getDefaultChecklistTemplateForCategory,
  getDefaultSectionsForCategory,
  inferSectionByOrder,
  insertTemplateItemInOrder,
  InspectionSectionConfig,
  InspectionSectionKey,
  isInspectionSectionKey,
  isSafeImageSrc,
  loadCategoryChecklistTemplates,
  loadCategorySections,
  resolveItemSection,
  sanitizeSectionConfigList,
  saveCategoryChecklistTemplates,
  saveCategorySections,
  sortTemplateItemsByLeadingNumber,
  TRAILER_REFERENCE_POSTER_URL,
} from "../data/preStartTemplates";
import {
  LightboxImageData,
  PreStartDetailModal,
  PreStartGuideModal,
  PreStartHistoryPanel,
  PreStartImageLightbox,
} from "./PreStartHistoryAndModals";

type InspectionRecord = MhPreStartInspectionRecord;
type FormItemStatus = "Pending" | "Pass" | "Fail" | "NA";

interface FormChecklistItem extends Omit<MhPreStartChecklistItem, "status"> {
  status: FormItemStatus;
  criteriaLines?: string[];
}

interface PreStartInspectionProps {
  vehicles: Vehicle[];
  onNavigateToFixFlush?: () => void;
}

const INITIAL_INSPECTIONS: InspectionRecord[] = [];

// SAP Fiori Horizon / Quartz Enterprise Control Tokens (Matched with Transport Operations)
const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_LABEL =
  "mb-1 flex items-center justify-between gap-1.5 truncate text-[12px] font-semibold leading-tight whitespace-nowrap text-[#32363a] dark:text-slate-200";
const FIORI_BTN_BASE =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3.5 !text-[12.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070F2]/35 dark:focus-visible:ring-[#4DB1FF]/40";

const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#0070F2] bg-[#0070F2] text-white hover:bg-[#0057C2] hover:border-[#0057C2] active:bg-[#00469E] dark:border-[#1B90FF] dark:bg-[#1B90FF] dark:text-white dark:hover:bg-[#339CFF] dark:hover:border-[#339CFF]`;

const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_ACTIVE = `${FIORI_BTN_BASE} border-[#0070F2] bg-[#EBF5FE] text-[#0057C2] hover:bg-[#DDEEFD] dark:border-[#4DB1FF] dark:bg-[#152D52] dark:text-[#7DD3FC]`;

const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0070F2]/35";

const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;

const FIORI_BTN_COMPACT_DANGER = `${FIORI_BTN_COMPACT_BASE} border-[#fca5a5] bg-white text-[#bb0000] hover:bg-[#fff2f2] hover:border-[#bb0000] dark:border-rose-800 dark:bg-[#0d1b33] dark:text-rose-300 dark:hover:bg-rose-950/60`;

const FIORI_CONTROL_INPUT =
  "h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12.5px] !font-medium text-[#1d2d3e] placeholder:text-slate-400 hover:border-[#087eaf] focus:border-[#0070F2] focus:outline-none transition-colors dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#1B90FF]";

interface VehicleCategoryTabMeta {
  key: PreStartVehicleCategoryKey;
  label: string;
  shortCode: string;
  helperNote: string;
  defaultNaItemIds: string[];
}

const VEHICLE_CATEGORY_TABS: VehicleCategoryTabMeta[] = [
  {
    key: "diesel_tractor",
    label: "รถหัวลากดีเซล",
    shortCode: "TT-",
    helperNote: "ชุดหัวข้อตรวจเช็คเฉพาะรถหัวลากดีเซล (3 กลุ่มหัวข้อหลัก)",
    defaultNaItemIds: [],
  },
  {
    key: "ev_tractor",
    label: "หัวลากไฟฟ้า EV",
    shortCode: "TTEV-",
    helperNote: "ชุดหัวข้อตรวจเช็คเฉพาะรถหัวลากไฟฟ้า EV (3 กลุ่มหัวข้อหลัก)",
    defaultNaItemIds: [],
  },
  {
    key: "trailer",
    label: "หางลาก",
    shortCode: "TTL-",
    helperNote: "ชุดหัวข้อตรวจเช็คเฉพาะหางลาก (ไม่บังคับกรอกเลขไมล์)",
    defaultNaItemIds: [],
  },
  {
    key: "forklift",
    label: "โฟล์คลิฟท์",
    shortCode: "FL-",
    helperNote: "ชุดหัวข้อตรวจเช็คเฉพาะรถโฟล์คลิฟท์ (3 กลุ่มหัวข้อหลัก)",
    defaultNaItemIds: [],
  },
  {
    key: "clamp_truck",
    label: "รถคีบ (SC-01)",
    shortCode: "SC-01",
    helperNote: "ชุดหัวข้อตรวจเช็คเฉพาะรถคีบ SC-01 (3 กลุ่มหัวข้อหลัก)",
    defaultNaItemIds: [],
  },
];

const VEHICLE_CATEGORY_MAP: Record<PreStartVehicleCategoryKey, VehicleCategoryTabMeta> = {
  diesel_tractor: VEHICLE_CATEGORY_TABS[0],
  ev_tractor: VEHICLE_CATEGORY_TABS[1],
  trailer: VEHICLE_CATEGORY_TABS[2],
  forklift: VEHICLE_CATEGORY_TABS[3],
  clamp_truck: VEHICLE_CATEGORY_TABS[4],
};

const BUILTIN_CLAMP_VEHICLE: Vehicle = {
  id: "BUILTIN-CLAMP-01",
  vehicleId: "SC-01",
  number: "SC-01",
  vehicleType: "Other",
  type: "รถคีบ (SC)",
  description: "รถคีบเหล็ก (Clamp Truck)",
  registrationNumber: "SC-01",
  activeStatus: "Active",
  operationalStatus: "Available",
  department: "MH",
  status: "Available",
  createdAt: "",
  updatedAt: "",
};

function renderCategoryIcon(key: PreStartVehicleCategoryKey, size = 15) {
  switch (key) {
    case "diesel_tractor":
      return <Truck size={size} />;
    case "ev_tractor":
      return <Zap size={size} />;
    case "trailer":
      return <Link2 size={size} />;
    case "forklift":
      return <Box size={size} />;
    case "clamp_truck":
      return <Wrench size={size} />;
  }
}

function buildFreshFormItems(
  templateItems: ChecklistTemplateItem[],
  category: PreStartVehicleCategoryKey
): FormChecklistItem[] {
  const defaultNaSet = new Set(VEHICLE_CATEGORY_MAP[category]?.defaultNaItemIds || []);
  return templateItems.map((t, idx) => {
    const id = t.id || `${category}-${String(idx + 1).padStart(2, "0")}`;
    return {
      id,
      categoryThai: t.categoryThai,
      categoryEnglish: t.categoryEnglish,
      criteriaLines: t.criteriaLines,
      status: defaultNaSet.has(id) ? "NA" : "Pending",
      imageUrl: t.imageUrl,
      isCustom: Boolean(t.isCustom),
      sectionId: t.sectionId,
    };
  });
}

function syncFormItemsWithTemplate(
  prevItems: FormChecklistItem[],
  templateItems: ChecklistTemplateItem[],
  category: PreStartVehicleCategoryKey
): FormChecklistItem[] {
  const prevById = new Map(prevItems.map((it) => [it.id, it]));
  const defaultNaSet = new Set(VEHICLE_CATEGORY_MAP[category]?.defaultNaItemIds || []);
  return templateItems.map((t, idx) => {
    const id = t.id || `${category}-${String(idx + 1).padStart(2, "0")}`;
    const existing = prevById.get(id);
    if (existing) {
      return {
        ...existing,
        categoryThai: t.categoryThai,
        categoryEnglish: t.categoryEnglish,
        criteriaLines: t.criteriaLines,
        imageUrl: t.imageUrl,
        isCustom: Boolean(t.isCustom),
        sectionId: t.sectionId,
      };
    }
    return {
      id,
      categoryThai: t.categoryThai,
      categoryEnglish: t.categoryEnglish,
      criteriaLines: t.criteriaLines,
      status: defaultNaSet.has(id) ? "NA" : "Pending",
      imageUrl: t.imageUrl,
      isCustom: Boolean(t.isCustom),
      sectionId: t.sectionId,
    };
  });
}

function getDisplayCriteriaLines(
  categoryEnglish?: string,
  criteriaLines?: string[]
): string[] {
  const cleanEng = String(categoryEnglish || "").trim().toLowerCase();
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of criteriaLines || []) {
    const line = String(raw || "").trim();
    if (!line) continue;
    const key = line.toLowerCase();
    if (key === cleanEng) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(line);
  }
  return result;
}

function getEditableCriteriaLines(item: {
  categoryEnglish?: string;
  criteriaLines?: string[];
  isCustom?: boolean;
}): string[] {
  const rawList = Array.isArray(item.criteriaLines) ? item.criteriaLines : [];
  const cleaned = rawList
    .map((line) => String(line || "").trim())
    .filter((line) => line.length > 0 && line !== "เกณฑ์ตรวจสอบเพิ่มเติม");
  if (cleaned.length > 0) return cleaned;
  const eng = String(item.categoryEnglish || "").trim();
  if (item.isCustom && eng && eng !== "เกณฑ์ตรวจสอบเพิ่มเติม") {
    return [eng];
  }
  return [];
}

function ReferenceImageBox({
  src,
  alt,
  className = "h-24 w-32",
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-[#D5DCE4] bg-[#F7F8FA] text-[#788FA6] dark:border-[#1E3A5F] dark:bg-[#0B172B] dark:text-slate-500 ${className}`}
      >
        <ImageIcon size={18} />
        <span className="mt-1 text-[10px] font-medium">ไม่มีภาพ</span>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center overflow-hidden rounded-lg border border-[#DCE3EA] bg-[#F7F8FA] dark:border-[#1E3A5F] dark:bg-[#081326] ${className}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

type ShiftPeriodValue = "กะเช้า" | "กะดึก";

function getLocalTodayYmd(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function inferCurrentShiftPeriod(date: Date = new Date()): ShiftPeriodValue {
  const hour = date.getHours();
  return hour >= 6 && hour < 19 ? "กะเช้า" : "กะดึก";
}

function formatShiftWithCurrentTime(
  shiftPeriod: ShiftPeriodValue,
  date: Date = new Date()
): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${shiftPeriod} (${hh}:${mm} น.)`;
}

function normalizeDutyName(name?: string): string {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function stripThaiHonorific(normalizedName: string): string {
  return normalizedName.replace(/^(นางสาว|นาย|นาง|น\.ส\.?)\s*/i, "").trim();
}

function isValidAssignedVehicleNumber(raw?: string): boolean {
  const clean = String(raw || "").trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (
    clean === "-" ||
    clean === "--" ||
    clean === "ไม่มี" ||
    lower === "n/a" ||
    lower === "none" ||
    clean.startsWith("รอใช้งาน") ||
    clean.startsWith("รอสรรหา") ||
    clean.startsWith("รอรถ")
  ) {
    return false;
  }
  return true;
}

function findMatchingDailyDutyForUser(
  duties: MhDailyDutyRecord[],
  user: { employeeId?: string; employeeName?: string } | null,
  targetDate: string,
  targetShift: ShiftPeriodValue
): MhDailyDutyRecord | null {
  if (!user || !targetDate) return null;

  const targetEmpId = String(user.employeeId || "").trim().toUpperCase();
  const targetNameNorm = normalizeDutyName(user.employeeName);
  const targetNameBare = stripThaiHonorific(targetNameNorm);

  const scoped = duties.filter(
    (d) =>
      String(d.workingDate || "").trim() === targetDate &&
      String(d.shift || "").trim() === targetShift
  );
  if (scoped.length === 0) return null;

  const scoreDuty = (d: MhDailyDutyRecord): number => {
    const dutyEmpId = String(d.employeeId || "").trim().toUpperCase();
    const dutyNameNorm = normalizeDutyName(d.employeeName);
    const dutyNameBare = stripThaiHonorific(dutyNameNorm);

    let matchScore = 0;
    if (targetEmpId && dutyEmpId && dutyEmpId === targetEmpId) {
      matchScore = 300;
    } else if (targetNameNorm && dutyNameNorm && dutyNameNorm === targetNameNorm) {
      matchScore = 200;
    } else if (
      targetNameBare &&
      dutyNameBare &&
      targetNameBare.length >= 3 &&
      dutyNameBare === targetNameBare
    ) {
      matchScore = 100;
    }
    if (matchScore === 0) return 0;
    return matchScore + (isValidAssignedVehicleNumber(d.vehicleNumber) ? 50 : 0);
  };

  let best: MhDailyDutyRecord | null = null;
  let bestScore = 0;
  for (const duty of scoped) {
    const sc = scoreDuty(duty);
    if (sc === 0) continue;
    if (
      sc > bestScore ||
      (sc === bestScore &&
        best &&
        String(duty.updatedAt || "").localeCompare(String(best.updatedAt || "")) > 0)
    ) {
      best = duty;
      bestScore = sc;
    }
  }
  return best;
}

export function PreStartInspection({ vehicles }: PreStartInspectionProps) {
  const { currentUser } = useAuth();
  const [inspections, setInspections] = useState<InspectionRecord[]>(INITIAL_INSPECTIONS);
  const [dailyDuties, setDailyDuties] = useState<MhDailyDutyRecord[]>(() =>
    loadCachedMhDailyDuties()
  );
  const [isLoadingDuties, setIsLoadingDuties] = useState<boolean>(true);
  const [isRefreshingDuties, setIsRefreshingDuties] = useState<boolean>(false);

  // Active Horizon Workspace View: "checklist" (direct inspection form) | "history" (list report)
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<"checklist" | "history">("checklist");
  const [activeCategory, setActiveCategory] =
    useState<PreStartVehicleCategoryKey>("diesel_tractor");

  // History Panel Filters & Modals
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<
    "all" | PreStartVehicleCategoryKey
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [resultFilter, setResultFilter] = useState("All");
  const [supervisorFilter, setSupervisorFilter] = useState<"all" | "pending" | "confirmed">("all");
  const [selectedInspection, setSelectedInspection] = useState<InspectionRecord | null>(null);
  const [isConfirmingSupervisor, setIsConfirmingSupervisor] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState<boolean>(false);
  const [posterVariant, setPosterVariant] = useState<"standard" | "ev" | "trailer" | "forklift">(
    "standard"
  );
  const [lightboxImage, setLightboxImage] = useState<LightboxImageData | null>(null);

  // Determine whether logged-in user has supervisor/manager verification authority
  const canSupervisorVerify = useMemo(() => {
    if (!currentUser) return false;
    if (
      currentUser.role === "Supervisor" ||
      currentUser.role === "Assistant Manager" ||
      currentUser.role === "Manager" ||
      currentUser.role === "Sr.Warehouse Officer"
    ) {
      return true;
    }
    if (currentUser.allowedSections?.includes("admin_hr")) {
      return true;
    }
    const pos = String(currentUser.jobPosition || "").toLowerCase();
    return (
      pos.includes("หัวหน้า") ||
      pos.includes("supervisor") ||
      pos.includes("foreman") ||
      pos.includes("leader") ||
      pos.includes("chief") ||
      pos.includes("manager")
    );
  }, [currentUser]);

  // Keep open inspection detail modal synchronized with real-time Firestore updates
  useEffect(() => {
    if (!selectedInspection) return;
    const fresh = inspections.find((item) => item.id === selectedInspection.id);
    if (
      fresh &&
      (fresh.updatedAt !== selectedInspection.updatedAt ||
        fresh.supervisorConfirmed !== selectedInspection.supervisorConfirmed ||
        fresh.supervisorConfirmedBy !== selectedInspection.supervisorConfirmedBy)
    ) {
      setSelectedInspection(fresh);
    }
  }, [inspections, selectedInspection]);

  // Notices & Submit State
  const [bannerNotice, setBannerNotice] = useState<{
    tone: "success" | "warning" | "error";
    message: string;
  } | null>(null);
  const [isSubmittingInspection, setIsSubmittingInspection] = useState(false);

  // Per-Category Templates & 3 Main Sections (Cloud-Synced via mh_prestart_templates)
  const [categoryTemplates, setCategoryTemplates] = useState<CategoryChecklistTemplateMap>(() =>
    loadCategoryChecklistTemplates()
  );
  const [categorySections, setCategorySections] = useState<CategorySectionsMap>(() =>
    loadCategorySections()
  );
  const categoryTemplatesRef = useRef<CategoryChecklistTemplateMap>(categoryTemplates);
  const categorySectionsRef = useRef<CategorySectionsMap>(categorySections);
  const cloudInitializedCategoriesRef = useRef<Set<PreStartVehicleCategoryKey>>(new Set());
  const cloudItemDocIdsByCatRef = useRef<Record<PreStartVehicleCategoryKey, string[]>>({
    diesel_tractor: [],
    ev_tractor: [],
    trailer: [],
    forklift: [],
    clamp_truck: [],
  });
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);

  // Checklist Toolbar States
  const [sectionFilter, setSectionFilter] = useState<"all" | InspectionSectionKey>("all");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [isManageMode, setIsManageMode] = useState(false);
  const [showSectionConfig, setShowSectionConfig] = useState(false);
  const [showAddItemForm, setShowAddItemForm] = useState(false);

  // Add Item Form State
  const [newItemThai, setNewItemThai] = useState("");
  const [newItemEnglish, setNewItemEnglish] = useState("");
  const [newItemSectionId, setNewItemSectionId] = useState<InspectionSectionKey>("before_use");
  const [newItemImageUrl, setNewItemImageUrl] = useState("");
  const [newItemImageName, setNewItemImageName] = useState("");
  const [isCompressingNewItemImg, setIsCompressingNewItemImg] = useState(false);
  const [addItemError, setAddItemError] = useState("");
  const addItemPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Reference Photo Edit State (for Manage Mode)
  const [editingPhotoTarget, setEditingPhotoTarget] = useState<{
    category: PreStartVehicleCategoryKey;
    itemId: string;
  } | null>(null);
  const [isUpdatingRefPhoto, setIsUpdatingRefPhoto] = useState(false);
  const [photoActionError, setPhotoActionError] = useState("");
  const editRefPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Additional Criteria Inline Editor State (for Manage Mode)
  const [editingCriteriaItemId, setEditingCriteriaItemId] = useState<string | null>(null);
  const [draftCriteriaLines, setDraftCriteriaLines] = useState<string[]>([]);
  const [newCriteriaDraft, setNewCriteriaDraft] = useState("");
  const [criteriaEditError, setCriteriaEditError] = useState("");

  // Defect Evidence Photo Upload State (when item status === "Fail")
  const [uploadingDefectItemId, setUploadingDefectItemId] = useState<string | null>(null);
  const defectPhotoTargetItemIdRef = useRef<string | null>(null);
  const defectPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Group vehicles cleanly into the 5 categories
  const vehiclesByCategory = useMemo(() => {
    const grouped: Record<PreStartVehicleCategoryKey, Vehicle[]> = {
      diesel_tractor: [],
      ev_tractor: [],
      trailer: [],
      forklift: [],
      clamp_truck: [],
    };
    for (const v of vehicles) {
      const cat = classifyPreStartVehicleCategory(v);
      grouped[cat].push(v);
    }
    (Object.keys(grouped) as PreStartVehicleCategoryKey[]).forEach((key) => {
      grouped[key].sort((a, b) =>
        (a.vehicleId || "").localeCompare(b.vehicleId || "", undefined, {
          numeric: true,
          sensitivity: "base",
        })
      );
    });
    if (grouped.clamp_truck.length === 0) {
      grouped.clamp_truck.push(BUILTIN_CLAMP_VEHICLE);
    }
    return grouped;
  }, [vehicles]);

  const activeCategoryVehicles = vehiclesByCategory[activeCategory];
  const activeCategoryMeta = VEHICLE_CATEGORY_MAP[activeCategory];
  const activeTemplate = categoryTemplates[activeCategory];
  const activeSections = categorySections[activeCategory];

  // Inspection Form Header State
  const [vehicleId, setVehicleId] = useState(
    () => vehiclesByCategory.diesel_tractor[0]?.vehicleId || vehicles[0]?.vehicleId || ""
  );
  const [operatorName, setOperatorName] = useState(
    () => currentUser?.employeeName || getActiveRecorderDisplay("").employeeName
  );
  const [shiftPeriod, setShiftPeriod] = useState<ShiftPeriodValue>(() =>
    inferCurrentShiftPeriod()
  );
  const [shiftDisplay, setShiftDisplay] = useState(() =>
    formatShiftWithCurrentTime(inferCurrentShiftPeriod())
  );
  const [inspectionDate, setInspectionDate] = useState(() => getLocalTodayYmd());
  const [mileageKm, setMileageKm] = useState<string>("");
  const [mileageError, setMileageError] = useState<string>("");
  const [operatingHours, setOperatingHours] = useState<string>("");
  const [submitValidationError, setSubmitValidationError] = useState<string>("");
  const mileageInputRef = useRef<HTMLInputElement | null>(null);

  const [formItems, setFormItems] = useState<FormChecklistItem[]>(() =>
    buildFreshFormItems(loadCategoryChecklistTemplates().diesel_tractor, "diesel_tractor")
  );
  const [isManualVehicleOverride, setIsManualVehicleOverride] = useState<boolean>(false);
  const lastAppliedDutySignatureRef = useRef<string>("");

  // Latest recorded odometer reading for selected vehicle
  const previousMileageInfo = useMemo(() => {
    const targetId = vehicleId.trim().toUpperCase();
    if (!targetId) return null;
    const matching = inspections
      .filter((ins) => ins.vehicleId.trim().toUpperCase() === targetId)
      .map((ins) => {
        const rawVal =
          typeof ins.mileageKm === "number" && !Number.isNaN(ins.mileageKm)
            ? ins.mileageKm
            : typeof ins.operatingHours === "number" && !Number.isNaN(ins.operatingHours)
            ? ins.operatingHours
            : 0;
        return {
          mileageKm: Math.max(0, Math.round(rawVal)),
          inspectionDate: ins.inspectionDate || (ins.createdAt ? ins.createdAt.slice(0, 10) : ""),
          createdAt: ins.createdAt || "",
        };
      })
      .filter((item) => item.mileageKm > 0)
      .sort((a, b) => {
        const dtA = a.inspectionDate || a.createdAt || "";
        const dtB = b.inspectionDate || b.createdAt || "";
        if (dtA !== dtB) return dtB.localeCompare(dtA);
        if (a.createdAt !== b.createdAt) return b.createdAt.localeCompare(a.createdAt);
        return b.mileageKm - a.mileageKm;
      });
    return matching[0] ?? null;
  }, [inspections, vehicleId]);

  const trimmedMileageInput = mileageKm.trim();
  const hasEnteredMileage = trimmedMileageInput !== "";
  const parsedMileageInput = hasEnteredMileage ? Number(trimmedMileageInput) : NaN;
  const isMileageInvalidNumber =
    hasEnteredMileage && (Number.isNaN(parsedMileageInput) || parsedMileageInput < 0);
  const isMileageBelowPrevious =
    previousMileageInfo !== null &&
    hasEnteredMileage &&
    !Number.isNaN(parsedMileageInput) &&
    (parsedMileageInput < previousMileageInfo.mileageKm ||
      Math.round(parsedMileageInput) < previousMileageInfo.mileageKm);
  const effectiveMileageError =
    isMileageBelowPrevious && previousMileageInfo
      ? `ห้ามระบุเลขไมล์ต่ำกว่าครั้งก่อน (${previousMileageInfo.mileageKm.toLocaleString()} กม.${
          previousMileageInfo.inspectionDate ? ` · ${previousMileageInfo.inspectionDate}` : ""
        })`
      : isMileageInvalidNumber
      ? "กรุณาระบุเลขไมล์เป็นตัวเลขที่ถูกต้อง (0 ขึ้นไป)"
      : mileageError;

  const preStartWindowStart = useMemo(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() - 90);
    return getLocalTodayYmd(dt);
  }, []);

  const dutyWindowOptions = useMemo(() => {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(inspectionDate)
      ? inspectionDate
      : getLocalTodayYmd();
    const [y, m, d] = base.split("-").map(Number);
    const startDt = new Date(y, (m || 1) - 1, (d || 1) - 7);
    const endDt = new Date(y, (m || 1) - 1, (d || 1) + 3);
    return {
      startDate: getLocalTodayYmd(startDt),
      endDate: getLocalTodayYmd(endDt),
    };
  }, [inspectionDate]);

  // 1) Subscribe to Inspection History (mh_prestart_inspections)
  useEffect(() => {
    const unsub = subscribeToMhPreStartInspections(
      (records) => setInspections(records),
      undefined,
      { startDate: preStartWindowStart }
    );
    return () => unsub();
  }, [preStartWindowStart]);

  // Keep refs synchronized
  useEffect(() => {
    categoryTemplatesRef.current = categoryTemplates;
  }, [categoryTemplates]);

  useEffect(() => {
    categorySectionsRef.current = categorySections;
  }, [categorySections]);

  // Auto-dismiss success banners
  useEffect(() => {
    if (!bannerNotice || bannerNotice.tone !== "success") return;
    const timer = window.setTimeout(() => setBannerNotice(null), 5500);
    return () => window.clearTimeout(timer);
  }, [bannerNotice]);

  // Keep live shift clock updated
  useEffect(() => {
    setShiftDisplay(formatShiftWithCurrentTime(shiftPeriod));
    const timer = window.setInterval(() => {
      setShiftDisplay(formatShiftWithCurrentTime(shiftPeriod));
    }, 15000);
    return () => window.clearInterval(timer);
  }, [shiftPeriod]);

  // 2) Subscribe to Cloud Checklist Templates (mh_prestart_templates)
  useEffect(() => {
    let active = true;
    const unsub = subscribeToMhPreStartTemplates((docs: MhPreStartTemplateDoc[], fromCloud) => {
      if (!active || !fromCloud) return;

      const configByCat = new Map<PreStartVehicleCategoryKey, MhPreStartTemplateDoc>();
      const itemsByCat: Record<PreStartVehicleCategoryKey, MhPreStartTemplateDoc[]> = {
        diesel_tractor: [],
        ev_tractor: [],
        trailer: [],
        forklift: [],
        clamp_truck: [],
      };
      const docIdsByCat: Record<PreStartVehicleCategoryKey, string[]> = {
        diesel_tractor: [],
        ev_tractor: [],
        trailer: [],
        forklift: [],
        clamp_truck: [],
      };

      for (const d of docs) {
        if (d.recordKind === "category_config") {
          configByCat.set(d.category, d);
        } else if (d.recordKind === "item") {
          itemsByCat[d.category].push(d);
          docIdsByCat[d.category].push(d.id);
        }
      }

      const nextInitSet = new Set<PreStartVehicleCategoryKey>();
      const nextTemplates: CategoryChecklistTemplateMap = { ...categoryTemplatesRef.current };
      const nextSections: CategorySectionsMap = { ...categorySectionsRef.current };
      let templatesChanged = false;
      let sectionsChanged = false;

      for (const cat of ALL_PRESTART_CATEGORIES) {
        const cfgDoc = configByCat.get(cat);
        const catItemDocs = itemsByCat[cat];
        const hasCloudData = Boolean(cfgDoc && cfgDoc.initialized !== false) || catItemDocs.length > 0;
        if (!hasCloudData) continue;

        nextInitSet.add(cat);
        const defaults = getDefaultChecklistTemplateForCategory(cat);
        const defaultById = new Map(defaults.map((it) => [it.id, it]));

        const sortedDocs = [...catItemDocs].sort((a, b) => {
          const orderDiff = (a.orderNo || 0) - (b.orderNo || 0);
          if (orderDiff !== 0) return orderDiff;
          const numA = extractLeadingItemNumber(a.categoryThai);
          const numB = extractLeadingItemNumber(b.categoryThai);
          if (numA !== null && numB !== null && numA !== numB) return numA - numB;
          if (numA !== null && numB === null) return -1;
          if (numA === null && numB !== null) return 1;
          const timeDiff = String(a.updatedAt || "").localeCompare(String(b.updatedAt || ""));
          if (timeDiff !== 0) return timeDiff;
          return String(a.id || "").localeCompare(String(b.id || ""));
        });

        const hydratedItems: ChecklistTemplateItem[] = sortedDocs.map((docItem, idx) => {
          const itemId = docItem.itemId || docItem.id || `${cat}-item-${idx + 1}`;
          const matchedDefault = defaultById.get(itemId);
          const resolvedImage = docItem.photoCleared
            ? undefined
            : isSafeImageSrc(docItem.imageUrl)
            ? docItem.imageUrl!.trim()
            : matchedDefault?.imageUrl;
          const criteriaLines = Array.isArray(docItem.criteriaLines)
            ? docItem.criteriaLines
            : matchedDefault?.criteriaLines;
          return {
            id: itemId,
            orderNo: idx + 1,
            categoryThai: String(
              docItem.categoryThai || matchedDefault?.categoryThai || "หัวข้อตรวจเช็ค"
            ).trim(),
            categoryEnglish:
              typeof docItem.categoryEnglish === "string"
                ? docItem.categoryEnglish.trim()
                : matchedDefault?.categoryEnglish || "",
            criteriaLines,
            imageUrl: resolvedImage,
            photoCleared: docItem.photoCleared === true ? true : undefined,
            isCustom: Boolean(docItem.isCustom),
            sectionId: isInspectionSectionKey(docItem.sectionId) ? docItem.sectionId : undefined,
          };
        });

        nextTemplates[cat] = hydratedItems;
        templatesChanged = true;

        if (cfgDoc && Array.isArray(cfgDoc.sections) && cfgDoc.sections.length > 0) {
          nextSections[cat] = sanitizeSectionConfigList(cfgDoc.sections);
          sectionsChanged = true;
        }
      }

      cloudInitializedCategoriesRef.current = nextInitSet;
      cloudItemDocIdsByCatRef.current = docIdsByCat;

      if (templatesChanged) {
        categoryTemplatesRef.current = nextTemplates;
        setCategoryTemplates(nextTemplates);
        saveCategoryChecklistTemplates(nextTemplates);
      }
      if (sectionsChanged) {
        categorySectionsRef.current = nextSections;
        setCategorySections(nextSections);
        saveCategorySections(nextSections);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Keep active formItems synced with activeCategory template while preserving user inputs
  useEffect(() => {
    setFormItems((prev) =>
      syncFormItemsWithTemplate(prev, categoryTemplates[activeCategory] || [], activeCategory)
    );
  }, [categoryTemplates, activeCategory]);

  // 3) Subscribe to Manpower Planning (mh_daily_duty)
  useEffect(() => {
    let active = true;
    setIsLoadingDuties(true);
    const unsub = subscribeToMhDailyDuties(
      (records) => {
        if (!active) return;
        setDailyDuties(records);
        setIsLoadingDuties(false);
      },
      () => {
        if (!active) return;
        setIsLoadingDuties(false);
      },
      dutyWindowOptions
    );
    return () => {
      active = false;
      unsub();
    };
  }, [dutyWindowOptions]);

  // Match logged-in employee in Manpower Planning for inspectionDate + shiftPeriod
  const matchedManpowerDuty = useMemo(
    () => findMatchingDailyDutyForUser(dailyDuties, currentUser, inspectionDate, shiftPeriod),
    [dailyDuties, currentUser, inspectionDate, shiftPeriod]
  );

  const alternateShiftDuty = useMemo(() => {
    if (matchedManpowerDuty) return null;
    const otherShift: ShiftPeriodValue = shiftPeriod === "กะเช้า" ? "กะดึก" : "กะเช้า";
    return findMatchingDailyDutyForUser(dailyDuties, currentUser, inspectionDate, otherShift);
  }, [dailyDuties, currentUser, inspectionDate, shiftPeriod, matchedManpowerDuty]);

  const resolvedDutyAssignment = useMemo(() => {
    if (!matchedManpowerDuty) return null;
    const rawVehicleCode = String(matchedManpowerDuty.vehicleNumber || "").trim();
    const hasAssignedVehicle = isValidAssignedVehicleNumber(rawVehicleCode);
    if (!hasAssignedVehicle) {
      return {
        duty: matchedManpowerDuty,
        hasAssignedVehicle: false as const,
        vehicleId: "",
        matchedVehicle: null as Vehicle | null,
        category: null as PreStartVehicleCategoryKey | null,
      };
    }

    const codeUpper = rawVehicleCode.toUpperCase();
    const matchedVeh =
      vehicles.find(
        (v) =>
          String(v.vehicleId || "").trim().toUpperCase() === codeUpper ||
          String(v.number || "").trim().toUpperCase() === codeUpper
      ) ||
      (codeUpper === "SC-01" || codeUpper === "SC01" ? BUILTIN_CLAMP_VEHICLE : null);

    const mappedCategory = classifyPreStartVehicleCategory(
      matchedVeh || { vehicleId: codeUpper }
    );

    return {
      duty: matchedManpowerDuty,
      hasAssignedVehicle: true as const,
      vehicleId: matchedVeh?.vehicleId || codeUpper,
      matchedVehicle: matchedVeh,
      category: mappedCategory,
    };
  }, [matchedManpowerDuty, vehicles]);

  const applyResolvedDutyToForm = useCallback(
    (
      assignment: NonNullable<typeof resolvedDutyAssignment>,
      templatesMap: CategoryChecklistTemplateMap,
      forceChecklistReload = false
    ) => {
      if (!assignment.hasAssignedVehicle || !assignment.category) return;
      const targetCategory = assignment.category;
      const targetVehicleId = assignment.vehicleId;
      const categoryChanged = activeCategory !== targetCategory;

      setActiveCategory(targetCategory);
      setVehicleId(targetVehicleId);
      if (categoryChanged || forceChecklistReload) {
        setFormItems(buildFreshFormItems(templatesMap[targetCategory], targetCategory));
        setSectionFilter("all");
        if (targetCategory === "trailer") {
          setMileageKm("");
        }
      }
      setMileageError("");
      setSubmitValidationError("");
      setIsManualVehicleOverride(false);
    },
    [activeCategory]
  );

  // Auto-apply Manpower Planning assignment automatically when user/date/shift resolves
  useEffect(() => {
    if (isManualVehicleOverride) return;
    if (!resolvedDutyAssignment?.hasAssignedVehicle || !resolvedDutyAssignment.category) {
      return;
    }
    const signature = [
      currentUser?.employeeId || "",
      inspectionDate,
      shiftPeriod,
      resolvedDutyAssignment.duty.id,
      resolvedDutyAssignment.vehicleId,
      resolvedDutyAssignment.category,
    ].join("|");

    if (lastAppliedDutySignatureRef.current === signature) return;
    lastAppliedDutySignatureRef.current = signature;

    applyResolvedDutyToForm(resolvedDutyAssignment, categoryTemplatesRef.current, false);
  }, [
    isManualVehicleOverride,
    resolvedDutyAssignment,
    currentUser?.employeeId,
    inspectionDate,
    shiftPeriod,
    applyResolvedDutyToForm,
  ]);

  // Keep inspector synced with logged-in user
  useEffect(() => {
    if (currentUser?.employeeName) {
      setOperatorName(currentUser.employeeName);
    }
  }, [currentUser?.employeeName]);

  // Ensure selected vehicle exists in active category list (unless it's the planned vehicle)
  useEffect(() => {
    const isPlannedVehicleSelected =
      Boolean(resolvedDutyAssignment?.hasAssignedVehicle) &&
      resolvedDutyAssignment?.category === activeCategory &&
      resolvedDutyAssignment?.vehicleId === vehicleId;
    if (isPlannedVehicleSelected) return;
    if (!activeCategoryVehicles.some((v) => v.vehicleId === vehicleId)) {
      setVehicleId(activeCategoryVehicles[0]?.vehicleId || "");
    }
  }, [activeCategoryVehicles, vehicleId, resolvedDutyAssignment, activeCategory]);

  // --- Cloud Template Sync Helpers ---
  const getTemplateUpdatedBy = (): string =>
    currentUser?.employeeName || getActiveRecorderDisplay("").employeeName || "System";

  const toCloudSectionsPayload = (
    sections: InspectionSectionConfig[]
  ): MhPreStartSectionConfigDoc[] =>
    sections.map((s, idx) => ({
      id: s.id,
      code: String(idx + 1),
      title: s.title,
      startOrder: s.startOrder,
      endOrder: s.endOrder,
    }));

  const toCloudItemPayload = (
    category: PreStartVehicleCategoryKey,
    item: ChecklistTemplateItem,
    index: number
  ) => {
    const defaults = getDefaultChecklistTemplateForCategory(category);
    const itemId = item.id || `${category}-item-${index + 1}`;
    const matchedDefault = defaults.find((d) => d.id === itemId);
    const rawImg = typeof item.imageUrl === "string" ? item.imageUrl.trim() : "";
    const isCustomStoredPhoto =
      rawImg.startsWith("data:image/") ||
      rawImg.startsWith("https://") ||
      rawImg.startsWith("http://");
    const cloudImageUrl = item.photoCleared
      ? undefined
      : isCustomStoredPhoto && rawImg !== matchedDefault?.imageUrl
      ? rawImg
      : undefined;

    return {
      itemId,
      orderNo: index + 1,
      categoryThai: item.categoryThai,
      categoryEnglish: item.categoryEnglish,
      criteriaLines: item.criteriaLines,
      imageUrl: cloudImageUrl,
      photoCleared: item.photoCleared === true ? true : undefined,
      isCustom: item.isCustom === true ? true : undefined,
      sectionId: item.sectionId,
    };
  };

  const applyLocalCategoryTemplateChange = (
    category: PreStartVehicleCategoryKey,
    nextList: ChecklistTemplateItem[]
  ): ChecklistTemplateItem[] => {
    const normalized = nextList.map((it, idx) => ({
      ...it,
      id: it.id || `${category}-item-${idx + 1}`,
      orderNo: idx + 1,
    }));
    const nextMap: CategoryChecklistTemplateMap = {
      ...categoryTemplatesRef.current,
      [category]: normalized,
    };
    categoryTemplatesRef.current = nextMap;
    setCategoryTemplates(nextMap);
    saveCategoryChecklistTemplates(nextMap);
    return normalized;
  };

  const persistFullCategoryToCloud = async (
    category: PreStartVehicleCategoryKey,
    nextItems: ChecklistTemplateItem[],
    nextSections?: InspectionSectionConfig[],
    successMessage?: string
  ): Promise<boolean> => {
    const sectionsToSave =
      nextSections || categorySectionsRef.current[category] || getDefaultSectionsForCategory(category);
    setIsSavingTemplate(true);
    try {
      const result = await syncMhPreStartCategoryTemplatesToCloud({
        category,
        items: nextItems.map((it, idx) => toCloudItemPayload(category, it, idx)),
        sections: toCloudSectionsPayload(sectionsToSave),
        existingCloudItemDocIds: cloudItemDocIdsByCatRef.current[category] || [],
        updatedBy: getTemplateUpdatedBy(),
      });
      if (result.ok) {
        cloudInitializedCategoriesRef.current.add(category);
        cloudItemDocIdsByCatRef.current = {
          ...cloudItemDocIdsByCatRef.current,
          [category]: nextItems.map((it, idx) =>
            buildPreStartTemplateItemDocId(category, it.id || `${category}-item-${idx + 1}`)
          ),
        };
        if (successMessage) {
          setBannerNotice({ tone: "success", message: successMessage });
        }
        return true;
      }
      setBannerNotice({
        tone: "error",
        message: "ไม่สามารถซิงค์ชุดหัวข้อลงฐานข้อมูลกลางได้ กรุณาลองใหม่อีกครั้ง",
      });
      return false;
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const persistSingleItemUpsertToCloud = async (
    category: PreStartVehicleCategoryKey,
    item: ChecklistTemplateItem,
    nextFullList: ChecklistTemplateItem[],
    successMessage?: string
  ): Promise<boolean> => {
    if (!cloudInitializedCategoriesRef.current.has(category)) {
      return persistFullCategoryToCloud(category, nextFullList, undefined, successMessage);
    }
    const idx = Math.max(0, nextFullList.findIndex((it) => it.id === item.id));
    const payload = toCloudItemPayload(category, item, idx);
    const docId = buildPreStartTemplateItemDocId(category, payload.itemId);
    setIsSavingTemplate(true);
    try {
      const ok = await saveMhPreStartTemplateDocToCloud({
        id: docId,
        recordKind: "item",
        category,
        ...payload,
        updatedBy: getTemplateUpdatedBy(),
      });
      if (ok) {
        const existingIds = new Set(cloudItemDocIdsByCatRef.current[category] || []);
        existingIds.add(docId);
        cloudItemDocIdsByCatRef.current = {
          ...cloudItemDocIdsByCatRef.current,
          [category]: Array.from(existingIds),
        };
        if (successMessage) {
          setBannerNotice({ tone: "success", message: successMessage });
        }
        return true;
      }
      setBannerNotice({
        tone: "error",
        message: "ไม่สามารถบันทึกหัวข้อลงฐานข้อมูลกลางได้ กรุณาลองใหม่อีกครั้ง",
      });
      return false;
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const persistSingleItemDeleteToCloud = async (
    category: PreStartVehicleCategoryKey,
    itemId: string,
    nextFullList: ChecklistTemplateItem[],
    successMessage?: string
  ): Promise<boolean> => {
    if (!cloudInitializedCategoriesRef.current.has(category)) {
      return persistFullCategoryToCloud(category, nextFullList, undefined, successMessage);
    }
    const docId = buildPreStartTemplateItemDocId(category, itemId);
    setIsSavingTemplate(true);
    try {
      const ok = await deleteMhPreStartTemplateDocFromCloud(docId);
      if (ok) {
        cloudItemDocIdsByCatRef.current = {
          ...cloudItemDocIdsByCatRef.current,
          [category]: (cloudItemDocIdsByCatRef.current[category] || []).filter(
            (id) => id !== docId
          ),
        };
        if (successMessage) {
          setBannerNotice({ tone: "success", message: successMessage });
        }
        return true;
      }
      setBannerNotice({
        tone: "error",
        message: "ไม่สามารถลบหัวข้อจากฐานข้อมูลกลางได้ กรุณาลองใหม่อีกครั้ง",
      });
      return false;
    } finally {
      setIsSavingTemplate(false);
    }
  };

  // --- Handlers: Category Switch, Manpower Refresh, Section Config, Item Management ---
  const handleSelectCategory = (cat: PreStartVehicleCategoryKey) => {
    setIsManualVehicleOverride(true);
    setActiveCategory(cat);
    const nextList = vehiclesByCategory[cat];
    const plannedMatches =
      resolvedDutyAssignment?.hasAssignedVehicle && resolvedDutyAssignment.category === cat
        ? resolvedDutyAssignment.vehicleId
        : "";
    setVehicleId(plannedMatches || nextList[0]?.vehicleId || "");
    const liveTemplate = categoryTemplatesRef.current[cat] || [];
    const liveSections = categorySectionsRef.current[cat] || getDefaultSectionsForCategory(cat);
    setFormItems(buildFreshFormItems(liveTemplate, cat));
    setSectionFilter("all");
    setNewItemSectionId(inferSectionByOrder(liveTemplate.length + 1, liveSections));
    setMileageError("");
    setSubmitValidationError("");
    setAddItemError("");
    setPhotoActionError("");
    setEditingCriteriaItemId(null);
    setDraftCriteriaLines([]);
    setNewCriteriaDraft("");
    setCriteriaEditError("");
    if (cat === "trailer") {
      setMileageKm("");
    }
    if (cat === "ev_tractor") setPosterVariant("ev");
    else if (cat === "trailer") setPosterVariant("trailer");
    else if (cat === "forklift") setPosterVariant("forklift");
    else setPosterVariant("standard");
  };

  const handleRefreshDutiesFromCloud = async () => {
    if (isRefreshingDuties) return;
    setIsRefreshingDuties(true);
    try {
      const fresh = await fetchMhDailyDutiesOnce({
        ...dutyWindowOptions,
        forceRefresh: true,
      });
      setDailyDuties(fresh);
      setIsManualVehicleOverride(false);
      lastAppliedDutySignatureRef.current = "";
    } catch {
      // keep existing duties
    } finally {
      setIsRefreshingDuties(false);
    }
  };

  const handleUpdateSectionConfig = (
    sectionId: InspectionSectionKey,
    patch: Partial<Pick<InspectionSectionConfig, "title" | "startOrder" | "endOrder">>
  ) => {
    setCategorySections((prev) => {
      const currentList = prev[activeCategory] || getDefaultSectionsForCategory(activeCategory);
      const nextList = currentList.map((sec) => {
        if (sec.id !== sectionId) return sec;
        const startOrder =
          patch.startOrder !== undefined
            ? Math.max(1, Math.round(patch.startOrder) || 1)
            : sec.startOrder;
        const rawEnd =
          patch.endOrder !== undefined
            ? Math.max(1, Math.round(patch.endOrder) || startOrder)
            : sec.endOrder;
        return {
          ...sec,
          title: patch.title !== undefined ? patch.title : sec.title,
          startOrder,
          endOrder: Math.max(startOrder, rawEnd),
        };
      });
      const nextMap: CategorySectionsMap = { ...prev, [activeCategory]: nextList };
      categorySectionsRef.current = nextMap;
      saveCategorySections(nextMap);
      return nextMap;
    });
  };

  const handleApplySectionRanges = async () => {
    const currentList =
      categorySectionsRef.current[activeCategory] || getDefaultSectionsForCategory(activeCategory);
    const cleanedSections = currentList.map((sec) => {
      const fallback = DEFAULT_INSPECTION_SECTIONS.find((d) => d.id === sec.id)!;
      return { ...sec, title: sec.title.trim() || fallback.title };
    });
    const nextSectionsMap: CategorySectionsMap = {
      ...categorySectionsRef.current,
      [activeCategory]: cleanedSections,
    };
    categorySectionsRef.current = nextSectionsMap;
    setCategorySections(nextSectionsMap);
    saveCategorySections(nextSectionsMap);

    const nextItems = applyLocalCategoryTemplateChange(
      activeCategory,
      (categoryTemplatesRef.current[activeCategory] || []).map((item, idx) => ({
        ...item,
        sectionId: inferSectionByOrder(extractItemSequenceNumber(item, idx), cleanedSections),
      }))
    );

    await persistFullCategoryToCloud(
      activeCategory,
      nextItems,
      cleanedSections,
      `บันทึกการจัดกลุ่มหัวข้อหลักของ "${activeCategoryMeta.label}" เรียบร้อยแล้ว`
    );
  };

  const handleResetSections = async () => {
    const defaults = getDefaultSectionsForCategory(activeCategory);
    const nextSectionsMap: CategorySectionsMap = {
      ...categorySectionsRef.current,
      [activeCategory]: defaults,
    };
    categorySectionsRef.current = nextSectionsMap;
    setCategorySections(nextSectionsMap);
    saveCategorySections(nextSectionsMap);

    const nextItems = applyLocalCategoryTemplateChange(
      activeCategory,
      (categoryTemplatesRef.current[activeCategory] || []).map((item) => {
        const { sectionId: _removed, ...rest } = item;
        return rest;
      })
    );

    await persistFullCategoryToCloud(
      activeCategory,
      nextItems,
      defaults,
      `คืนค่ากลุ่มหัวข้อหลักเริ่มต้นของ "${activeCategoryMeta.label}" เรียบร้อยแล้ว`
    );
  };

  const handleSortItemsByNumber = async () => {
    if (isSavingTemplate) return;
    const currentItems = categoryTemplatesRef.current[activeCategory] || [];
    if (currentItems.length <= 1) return;
    const sorted = sortTemplateItemsByLeadingNumber(currentItems);
    const nextItems = applyLocalCategoryTemplateChange(activeCategory, sorted);
    await persistFullCategoryToCloud(
      activeCategory,
      nextItems,
      undefined,
      `เรียงลำดับหัวข้อตรวจเช็ค "${activeCategoryMeta.label}" ตามเลขข้อเรียบร้อยแล้ว`
    );
  };

  const handleChangeItemSection = async (itemId: string, nextSectionId: InspectionSectionKey) => {
    const nextItems = applyLocalCategoryTemplateChange(
      activeCategory,
      (categoryTemplatesRef.current[activeCategory] || []).map((item) =>
        item.id === itemId ? { ...item, sectionId: nextSectionId } : item
      )
    );
    const updated = nextItems.find((it) => it.id === itemId);
    if (updated) {
      await persistSingleItemUpsertToCloud(
        activeCategory,
        updated,
        nextItems,
        `ย้ายกลุ่มหัวข้อ "${updated.categoryThai}" เรียบร้อยแล้ว`
      );
    }
  };

  const handleMoveItem = async (itemId: string, direction: "up" | "down") => {
    const currentList = categoryTemplatesRef.current[activeCategory] || [];
    const targetSections =
      categorySectionsRef.current[activeCategory] || getDefaultSectionsForCategory(activeCategory);
    const targetIdx = currentList.findIndex((it) => it.id === itemId);
    if (targetIdx === -1) return;

    const targetSection = resolveItemSection(currentList[targetIdx], targetIdx, targetSections);
    const sectionIndices: number[] = [];
    currentList.forEach((it, idx) => {
      if (resolveItemSection(it, idx, targetSections) === targetSection) {
        sectionIndices.push(idx);
      }
    });
    const posInSection = sectionIndices.indexOf(targetIdx);
    const swapPos = direction === "up" ? posInSection - 1 : posInSection + 1;
    if (posInSection === -1 || swapPos < 0 || swapPos >= sectionIndices.length) return;

    const swapMasterIdx = sectionIndices[swapPos];
    const nextList = [...currentList];
    const temp = nextList[targetIdx];
    nextList[targetIdx] = nextList[swapMasterIdx];
    nextList[swapMasterIdx] = temp;

    const normalized = applyLocalCategoryTemplateChange(activeCategory, nextList);
    if (!cloudInitializedCategoriesRef.current.has(activeCategory)) {
      await persistFullCategoryToCloud(activeCategory, normalized);
    } else {
      const itemA = normalized[targetIdx];
      const itemB = normalized[swapMasterIdx];
      if (itemA) await persistSingleItemUpsertToCloud(activeCategory, itemA, normalized);
      if (itemB) await persistSingleItemUpsertToCloud(activeCategory, itemB, normalized);
    }
  };

  const handleRemoveTemplateItem = async (itemId: string) => {
    setPhotoActionError("");
    const removedTitle =
      (categoryTemplatesRef.current[activeCategory] || []).find((it) => it.id === itemId)
        ?.categoryThai || "";
    const nextItems = applyLocalCategoryTemplateChange(
      activeCategory,
      (categoryTemplatesRef.current[activeCategory] || []).filter((it) => it.id !== itemId)
    );
    await persistSingleItemDeleteToCloud(
      activeCategory,
      itemId,
      nextItems,
      removedTitle
        ? `ลบหัวข้อ "${removedTitle}" ออกจากชุด "${activeCategoryMeta.label}" เรียบร้อยแล้ว`
        : "ลบหัวข้อตรวจเช็คเรียบร้อยแล้ว"
    );
  };

  const handleClearCategoryChecklist = async () => {
    const nextItems = applyLocalCategoryTemplateChange(activeCategory, []);
    await persistFullCategoryToCloud(
      activeCategory,
      nextItems,
      undefined,
      `ล้างรายการตรวจเช็คทั้งหมดของ "${activeCategoryMeta.label}" เรียบร้อยแล้ว`
    );
  };

  const handleRestoreDefaults = async () => {
    const defaults = getDefaultChecklistTemplateForCategory(activeCategory);
    const nextItems = applyLocalCategoryTemplateChange(activeCategory, defaults);
    setFormItems(buildFreshFormItems(nextItems, activeCategory));
    await persistFullCategoryToCloud(
      activeCategory,
      nextItems,
      undefined,
      `กู้คืนชุดมาตรฐาน "${activeCategoryMeta.label}" (${nextItems.length} รายการ) เรียบร้อยแล้ว`
    );
  };

  // Reference photo upload/clear handlers (Manage Mode)
  const triggerEditRefPhoto = (itemId: string) => {
    setPhotoActionError("");
    setEditingPhotoTarget({ category: activeCategory, itemId });
    if (editRefPhotoInputRef.current) {
      editRefPhotoInputRef.current.value = "";
      editRefPhotoInputRef.current.click();
    }
  };

  const handleEditRefPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = editingPhotoTarget;
    if (!file || !target) return;
    setPhotoActionError("");
    setIsUpdatingRefPhoto(true);
    try {
      const compressedDataUrl = await compressChecklistImageFile(file);
      const nextItems = applyLocalCategoryTemplateChange(
        target.category,
        (categoryTemplatesRef.current[target.category] || []).map((item) =>
          item.id === target.itemId
            ? { ...item, imageUrl: compressedDataUrl, photoCleared: undefined }
            : item
        )
      );
      const updated = nextItems.find((it) => it.id === target.itemId);
      if (updated) {
        const ok = await persistSingleItemUpsertToCloud(
          target.category,
          updated,
          nextItems,
          `อัปเดตรูปภาพคู่มือ "${updated.categoryThai}" เรียบร้อยแล้ว`
        );
        if (!ok) {
          setPhotoActionError("ไม่สามารถบันทึกรูปภาพลงฐานข้อมูลกลางได้ กรุณาลองใหม่อีกครั้ง");
        }
      }
    } catch (err) {
      setPhotoActionError(
        err instanceof Error ? err.message : "ไม่สามารถอัปโหลดรูปภาพได้ กรุณาลองใหม่อีกครั้ง"
      );
    } finally {
      setIsUpdatingRefPhoto(false);
      setEditingPhotoTarget(null);
      if (editRefPhotoInputRef.current) editRefPhotoInputRef.current.value = "";
    }
  };

  const handleClearRefPhoto = async (itemId: string) => {
    setPhotoActionError("");
    const nextItems = applyLocalCategoryTemplateChange(
      activeCategory,
      (categoryTemplatesRef.current[activeCategory] || []).map((item) =>
        item.id === itemId ? { ...item, imageUrl: undefined, photoCleared: true } : item
      )
    );
    const updated = nextItems.find((it) => it.id === itemId);
    if (updated) {
      await persistSingleItemUpsertToCloud(
        activeCategory,
        updated,
        nextItems,
        `ลบรูปภาพคู่มือ "${updated.categoryThai}" เรียบร้อยแล้ว`
      );
    }
  };

  // Additional inspection criteria inline editor handlers (Manage Mode)
  const closeCriteriaEditor = () => {
    setEditingCriteriaItemId(null);
    setDraftCriteriaLines([]);
    setNewCriteriaDraft("");
    setCriteriaEditError("");
  };

  const openCriteriaEditor = (item: FormChecklistItem) => {
    if (editingCriteriaItemId === item.id) {
      closeCriteriaEditor();
      return;
    }
    setEditingCriteriaItemId(item.id);
    setDraftCriteriaLines(getEditableCriteriaLines(item));
    setNewCriteriaDraft("");
    setCriteriaEditError("");
  };

  const handleAppendDraftCriteriaLine = () => {
    const clean = newCriteriaDraft.trim();
    if (!clean) {
      setCriteriaEditError("กรุณากรอกข้อความเกณฑ์ตรวจสอบเพิ่มเติมก่อนกดเพิ่ม");
      return;
    }
    if (draftCriteriaLines.length >= 20) {
      setCriteriaEditError("เพิ่มเกณฑ์ตรวจสอบเพิ่มเติมได้สูงสุด 20 ข้อต่อหัวข้อ");
      return;
    }
    if (draftCriteriaLines.some((line) => line.trim().toLowerCase() === clean.toLowerCase())) {
      setCriteriaEditError("มีเกณฑ์ตรวจสอบนี้อยู่ในรายการแล้ว");
      return;
    }
    setDraftCriteriaLines((prev) => [...prev, clean.slice(0, 300)]);
    setNewCriteriaDraft("");
    setCriteriaEditError("");
  };

  const handleUpdateDraftCriteriaLine = (index: number, value: string) => {
    setDraftCriteriaLines((prev) => prev.map((line, idx) => (idx === index ? value : line)));
    setCriteriaEditError("");
  };

  const handleRemoveDraftCriteriaLine = (index: number) => {
    setDraftCriteriaLines((prev) => prev.filter((_, idx) => idx !== index));
    setCriteriaEditError("");
  };

  const handleSaveItemCriteria = async (itemId: string) => {
    if (isSavingTemplate) return;
    const pendingLine = newCriteriaDraft.trim();
    const combined = pendingLine ? [...draftCriteriaLines, pendingLine] : [...draftCriteriaLines];
    const seen = new Set<string>();
    const finalLines: string[] = [];
    for (const raw of combined) {
      const clean = raw.trim().slice(0, 300);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      finalLines.push(clean);
      if (finalLines.length >= 20) break;
    }

    const nextItems = applyLocalCategoryTemplateChange(
      activeCategory,
      (categoryTemplatesRef.current[activeCategory] || []).map((item) => {
        if (item.id !== itemId) return item;
        const currentEng = String(item.categoryEnglish || "").trim();
        const shouldSyncSubtitle =
          item.isCustom ||
          !currentEng ||
          currentEng === "เกณฑ์ตรวจสอบเพิ่มเติม";
        return {
          ...item,
          categoryEnglish: shouldSyncSubtitle ? finalLines[0] || "" : currentEng,
          criteriaLines: finalLines,
        };
      })
    );

    const updated = nextItems.find((it) => it.id === itemId);
    if (!updated) return;

    const ok = await persistSingleItemUpsertToCloud(
      activeCategory,
      updated,
      nextItems,
      finalLines.length > 0
        ? `บันทึกเกณฑ์ตรวจสอบเพิ่มเติมของ "${updated.categoryThai}" (${finalLines.length} ข้อ) เรียบร้อยแล้ว`
        : `ล้างเกณฑ์ตรวจสอบเพิ่มเติมของ "${updated.categoryThai}" เรียบร้อยแล้ว`
    );

    if (ok) {
      closeCriteriaEditor();
    } else {
      setCriteriaEditError("ไม่สามารถบันทึกเกณฑ์ตรวจสอบลงฐานข้อมูลกลางได้ กรุณาลองใหม่อีกครั้ง");
    }
  };

  // Add new custom checklist item & photo
  const resetAddItemForm = (closeForm = false) => {
    setNewItemThai("");
    setNewItemEnglish("");
    setNewItemImageUrl("");
    setNewItemImageName("");
    setIsCompressingNewItemImg(false);
    setAddItemError("");
    if (addItemPhotoInputRef.current) addItemPhotoInputRef.current.value = "";
    if (closeForm) setShowAddItemForm(false);
  };

  const handleNewItemImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAddItemError("");
    setIsCompressingNewItemImg(true);
    try {
      const compressedDataUrl = await compressChecklistImageFile(file);
      setNewItemImageUrl(compressedDataUrl);
      setNewItemImageName(file.name);
    } catch (err) {
      setAddItemError(
        err instanceof Error ? err.message : "ไม่สามารถอัปโหลดรูปภาพได้ กรุณาลองใหม่อีกครั้ง"
      );
      if (addItemPhotoInputRef.current) addItemPhotoInputRef.current.value = "";
    } finally {
      setIsCompressingNewItemImg(false);
    }
  };

  const handleAddChecklistItem = async () => {
    if (isCompressingNewItemImg || isSavingTemplate) return;
    const thai = newItemThai.trim();
    const eng = newItemEnglish.trim();
    if (!thai) {
      setAddItemError("กรุณาระบุชื่อหัวข้อตรวจสอบ (ภาษาไทย)");
      return;
    }

    const currentItems = categoryTemplatesRef.current[activeCategory] || [];
    const exists = currentItems.some(
      (item) => item.categoryThai.trim().toLowerCase() === thai.toLowerCase()
    );
    if (exists) {
      setAddItemError(`มีหัวข้อตรวจสอบนี้อยู่ในชุด "${activeCategoryMeta.label}" แล้ว`);
      return;
    }

    const newId = `${activeCategory}-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const safePhoto = newItemImageUrl || undefined;
    const criteriaText = eng || "เกณฑ์ตรวจสอบเพิ่มเติม";
    const newTemplateItem: ChecklistTemplateItem = {
      id: newId,
      orderNo: currentItems.length + 1,
      categoryThai: thai,
      categoryEnglish: criteriaText,
      criteriaLines: [criteriaText],
      imageUrl: safePhoto,
      isCustom: true,
      sectionId: newItemSectionId,
    };

    const { nextList, insertedAtEnd } = insertTemplateItemInOrder(currentItems, newTemplateItem);
    const nextItems = applyLocalCategoryTemplateChange(activeCategory, nextList);
    const savedItem = nextItems.find((it) => it.id === newId) || newTemplateItem;

    const successMsg = `เพิ่มหัวข้อ "${thai}" เข้าชุด "${activeCategoryMeta.label}" และซิงค์ฐานข้อมูลเรียบร้อยแล้ว`;
    const ok = insertedAtEnd
      ? await persistSingleItemUpsertToCloud(activeCategory, savedItem, nextItems, successMsg)
      : await persistFullCategoryToCloud(activeCategory, nextItems, undefined, successMsg);

    if (ok) {
      resetAddItemForm(true);
    } else {
      setAddItemError(
        "เพิ่มบนหน้าจอแล้ว แต่ไม่สามารถซิงค์ลงฐานข้อมูลกลางได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"
      );
    }
  };

  // --- Checklist Item Inspection Interactions ---
  const updateItemStatus = (itemId: string, status: FormItemStatus) => {
    setSubmitValidationError("");
    setFormItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, status } : item))
    );
  };

  const updateItemRemark = (itemId: string, remark: string) => {
    setFormItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, remark } : item))
    );
  };

  const triggerUploadDefectPhoto = (itemId: string) => {
    defectPhotoTargetItemIdRef.current = itemId;
    if (defectPhotoInputRef.current) {
      defectPhotoInputRef.current.value = "";
      defectPhotoInputRef.current.click();
    }
  };

  const handleDefectPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = defectPhotoTargetItemIdRef.current;
    if (!file || !targetId) return;
    setUploadingDefectItemId(targetId);
    setPhotoActionError("");
    try {
      const compressedDataUrl = await compressChecklistImageFile(file);
      setFormItems((prev) =>
        prev.map((item) =>
          item.id === targetId ? { ...item, abnormalPhotoUrl: compressedDataUrl } : item
        )
      );
    } catch (err) {
      setPhotoActionError(
        err instanceof Error ? err.message : "ไม่สามารถอัปโหลดรูปภาพความผิดปกติได้"
      );
    } finally {
      setUploadingDefectItemId(null);
      defectPhotoTargetItemIdRef.current = null;
      if (defectPhotoInputRef.current) defectPhotoInputRef.current.value = "";
    }
  };

  const handleRemoveDefectPhoto = (itemId: string) => {
    setFormItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, abnormalPhotoUrl: undefined } : item
      )
    );
  };

  const handleMarkAllPass = () => {
    setSubmitValidationError("");
    setFormItems((prev) =>
      prev.map((item) =>
        item.status === "NA" ? item : { ...item, status: "Pass" }
      )
    );
  };

  const handleResetAllStatuses = () => {
    setSubmitValidationError("");
    setFormItems((prev) =>
      prev.map((item) => ({
        ...item,
        status: "Pending",
        remark: undefined,
        abnormalPhotoUrl: undefined,
      }))
    );
  };

  // --- Real-Time Summary Metrics ---
  const totalItemsCount = formItems.length;
  const passItemsCount = formItems.filter((i) => i.status === "Pass").length;
  const failItemsCount = formItems.filter((i) => i.status === "Fail").length;
  const naItemsCount = formItems.filter((i) => i.status === "NA").length;
  const pendingItemsCount = formItems.filter((i) => i.status === "Pending").length;
  const checkedItemsCount = totalItemsCount - pendingItemsCount;
  const completionPct =
    totalItemsCount > 0 ? Math.round((checkedItemsCount / totalItemsCount) * 100) : 0;
  const hasAnyFail = failItemsCount > 0;
  const overallResult: "Passed (พร้อมใช้งาน)" | "Grounded / Needs Repair (งดใช้ชั่วคราว)" = hasAnyFail
    ? "Grounded / Needs Repair (งดใช้ชั่วคราว)"
    : "Passed (พร้อมใช้งาน)";

  // Section Grouping & Ordering
  const groupedFormSections = useMemo(() => {
    const orderedItems = formItems.map((item, idx) => ({
      item,
      idx,
      seqNo: extractItemSequenceNumber(item, idx),
      sectionKey: resolveItemSection(item, idx, activeSections),
    }));

    return activeSections.map((sec) => ({
      section: sec,
      entries: orderedItems.filter((entry) => entry.sectionKey === sec.id),
    }));
  }, [formItems, activeSections]);

  const visibleSections = useMemo(() => {
    if (sectionFilter === "all") return groupedFormSections;
    return groupedFormSections.filter((g) => g.section.id === sectionFilter);
  }, [groupedFormSections, sectionFilter]);

  const getInspectionCategory = useCallback(
    (ins: InspectionRecord): PreStartVehicleCategoryKey => {
      const matchedVeh = vehicles.find((v) => v.vehicleId === ins.vehicleId);
      return classifyPreStartVehicleCategory({
        vehicleId: ins.vehicleId,
        vehicleDescription: ins.vehicleDescription,
        vehicleType: matchedVeh?.vehicleType,
        type: matchedVeh?.type,
        description: matchedVeh?.description,
        registrationNumber: matchedVeh?.registrationNumber,
      });
    },
    [vehicles]
  );

  // --- Submit Inspection Record ---
  const handleSubmitInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingInspection) return;
    setSubmitValidationError("");

    if (!vehicleId) {
      setSubmitValidationError("กรุณาเลือกรหัสหรือทะเบียนรถก่อนบันทึกผลตรวจ");
      return;
    }

    if (formItems.length === 0) {
      setSubmitValidationError(
        `ยังไม่มีหัวข้อตรวจสอบสำหรับ "${activeCategoryMeta.label}" กรุณาเพิ่มหัวข้อก่อนบันทึก`
      );
      return;
    }

    if (pendingItemsCount > 0) {
      setSubmitValidationError(
        `ยังมีรายการตรวจเช็คที่รอตรวจอีก ${pendingItemsCount} ข้อ กรุณากดเลือก "ปกติ" หรือ "ผิดปกติ" ให้ครบทุกข้อ (หรือกด "เลือกปกติทั้งหมด")`
      );
      return;
    }

    if (activeCategory !== "trailer" && !trimmedMileageInput) {
      setMileageError("กรุณาระบุเลขไมล์ปัจจุบัน");
      setSubmitValidationError("กรุณาระบุเลขไมล์ปัจจุบันในส่วนหัวก่อนบันทึก");
      mileageInputRef.current?.focus();
      return;
    }

    if (isMileageInvalidNumber) {
      setMileageError("กรุณาระบุเลขไมล์เป็นตัวเลขที่ถูกต้อง (0 ขึ้นไป)");
      mileageInputRef.current?.focus();
      return;
    }

    if (
      previousMileageInfo &&
      (activeCategory !== "trailer" || hasEnteredMileage) &&
      isMileageBelowPrevious
    ) {
      setMileageError(
        `ห้ามระบุเลขไมล์ต่ำกว่าครั้งก่อน (${previousMileageInfo.mileageKm.toLocaleString()} กม.${
          previousMileageInfo.inspectionDate ? ` · ${previousMileageInfo.inspectionDate}` : ""
        })`
      );
      mileageInputRef.current?.focus();
      return;
    }

    setMileageError("");
    setIsSubmittingInspection(true);

    try {
      const targetVehicle =
        activeCategoryVehicles.find((v) => v.vehicleId === vehicleId) ||
        vehicles.find((v) => v.vehicleId === vehicleId);
      const vehicleDescription = targetVehicle
        ? `${targetVehicle.vehicleId} - ${activeCategoryMeta.label} (${
            targetVehicle.description ||
            getVehicleTypeDisplayLabel(targetVehicle.vehicleType, targetVehicle)
          })`
        : `${vehicleId} - ${activeCategoryMeta.label}`;

      const resolvedOperator =
        operatorName.trim() || getActiveRecorderDisplay("WMS Operator").label;
      const currentShiftValue = formatShiftWithCurrentTime(shiftPeriod, new Date());
      const parsedMileage = hasEnteredMileage ? Math.max(0, Math.round(parsedMileageInput)) : 0;
      const parsedHours = operatingHours.trim()
        ? Math.max(0, Math.round(Number(operatingHours) || 0))
        : parsedMileage;

      const applicableCount = formItems.length - naItemsCount;
      const newRecord: InspectionRecord = {
        id: `INS-${new Date().getFullYear()}-${String(inspections.length + 1).padStart(
          3,
          "0"
        )}-${Date.now().toString().slice(-3)}`,
        vehicleId,
        vehicleDescription,
        operatorName: resolvedOperator,
        shift: currentShiftValue,
        operatingHours: parsedHours,
        mileageKm: parsedMileage,
        items: formItems.map((item, idx) => {
          const secKey = resolveItemSection(item, idx, activeSections);
          const secMeta = activeSections.find((s) => s.id === secKey);
          return {
            id: item.id,
            categoryThai: item.categoryThai,
            categoryEnglish: item.categoryEnglish,
            status: item.status === "Pending" ? "Pass" : item.status,
            remark: item.remark?.trim() ? item.remark.trim() : undefined,
            imageUrl: item.imageUrl,
            abnormalPhotoUrl: item.status === "Fail" ? item.abnormalPhotoUrl : undefined,
            isCustom: item.isCustom,
            sectionId: secKey,
            sectionTitle: secMeta?.title,
          };
        }),
        overallResult,
        inspectorSignature: resolvedOperator,
        inspectionDate,
        createdAt: new Date().toISOString().replace("T", " ").substring(0, 16),
      };

      setInspections((prev) => [newRecord, ...prev]);
      const { duePmSchedules } = await saveMhPreStartInspectionToCloud(newRecord);

      if (duePmSchedules.length > 0) {
        setBannerNotice({
          tone: "warning",
          message: `แจ้งเตือน PM ตามเลขไมล์: รถ ${vehicleId} เลขไมล์ ${parsedMileage.toLocaleString()} กม. ครบรอบบำรุงรักษาแล้ว (อัปเดตไปยังหน้ากำหนดการ PM เรียบร้อย)`,
        });
      } else {
        setBannerNotice({
          tone: "success",
          message: `บันทึกผลตรวจเช็ค ${activeCategoryMeta.label} (${vehicleId}) สำเร็จ · ปกติ ${passItemsCount}/${applicableCount} ข้อ${
            failItemsCount > 0 ? ` · ผิดปกติ ${failItemsCount} ข้อ` : ""
          }`,
        });
      }

      void appendWmsActivityLog({
        module: "Pre-Start Inspection",
        sectionId: "fleet_ops",
        reference: newRecord.id,
        activity: `ตรวจเช็คก่อนเริ่มงาน [${activeCategoryMeta.label}] ${vehicleId} (ปกติ ${passItemsCount}/${applicableCount}${
          failItemsCount > 0 ? `, ผิดปกติ ${failItemsCount}` : ""
        }) เลขไมล์ ${parsedMileage.toLocaleString()} กม. (${overallResult})`,
        status: hasAnyFail ? "Attention" : "Completed",
      });

      // Reset checklist cleanly for next inspection and jump to History so operator sees confirmation
      setFormItems(buildFreshFormItems(categoryTemplatesRef.current[activeCategory], activeCategory));
      setMileageKm("");
      setOperatingHours("");
      setSectionFilter("all");
      setActiveWorkspaceTab("history");
      setHistoryCategoryFilter(activeCategory);
    } finally {
      setIsSubmittingInspection(false);
    }
  };

  // Supervisor review & confirmation handler (auto-records logged-in user name & employeeId)
  const handleConfirmInspectionBySupervisor = async (
    inspection: InspectionRecord,
    comment: string
  ): Promise<boolean> => {
    if (!canSupervisorVerify || !currentUser || isConfirmingSupervisor) {
      return false;
    }
    const supervisorName =
      String(currentUser.employeeName || "").trim() ||
      getActiveRecorderDisplay("Supervisor").employeeName;
    const supervisorEmployeeId = String(currentUser.employeeId || "").trim();

    setIsConfirmingSupervisor(true);
    try {
      const { saved, updatedRecord } = await confirmMhPreStartInspectionBySupervisorToCloud(
        inspection,
        {
          supervisorName,
          supervisorEmployeeId,
          supervisorComment: comment,
        }
      );

      setInspections((prev) =>
        prev.map((item) => (item.id === updatedRecord.id ? updatedRecord : item))
      );
      setSelectedInspection(updatedRecord);

      if (saved) {
        setBannerNotice({
          tone: "success",
          message: `หัวหน้างาน ${supervisorName} ยืนยันการตรวจเช็ครถ ${updatedRecord.vehicleId} (${updatedRecord.inspectionDate}) เรียบร้อยแล้ว`,
        });
      } else {
        setBannerNotice({
          tone: "warning",
          message: `บันทึกการยืนยันรถ ${updatedRecord.vehicleId} ในเครื่องแล้ว แต่การซิงค์ขึ้นฐานข้อมูลกลางขัดข้อง กรุณาตรวจสอบเครือข่าย`,
        });
      }

      void appendWmsActivityLog({
        module: "Pre-Start Inspection",
        sectionId: "fleet_ops",
        reference: updatedRecord.id,
        activity: `หัวหน้างาน (${supervisorName}${
          supervisorEmployeeId ? ` / ${supervisorEmployeeId}` : ""
        }) ตรวจสอบและยืนยันใบตรวจเช็ครถ ${updatedRecord.vehicleId} วันที่ ${
          updatedRecord.inspectionDate
        }${comment.trim() ? ` · หมายเหตุ: ${comment.trim()}` : ""}`,
        status: "Completed",
      });

      return saved;
    } finally {
      setIsConfirmingSupervisor(false);
    }
  };

  // Planned vehicle option fallback (in case vehicle code in Manpower Planning isn't in activeCategoryVehicles)
  const vehicleSelectOptions = useMemo(() => {
    const list = [...activeCategoryVehicles];
    if (
      resolvedDutyAssignment?.hasAssignedVehicle &&
      resolvedDutyAssignment.category === activeCategory &&
      resolvedDutyAssignment.vehicleId &&
      !list.some((v) => v.vehicleId === resolvedDutyAssignment.vehicleId)
    ) {
      list.unshift({
        ...BUILTIN_CLAMP_VEHICLE,
        id: `PLANNED-${resolvedDutyAssignment.vehicleId}`,
        vehicleId: resolvedDutyAssignment.vehicleId,
        number: resolvedDutyAssignment.vehicleId,
        description: `${activeCategoryMeta.label} (จากแผนกำลังคน)`,
      });
    }
    return list;
  }, [activeCategoryVehicles, resolvedDutyAssignment, activeCategory, activeCategoryMeta.label]);

  const isUsingPlannedVehicle =
    Boolean(resolvedDutyAssignment?.hasAssignedVehicle) &&
    resolvedDutyAssignment?.category === activeCategory &&
    resolvedDutyAssignment?.vehicleId === vehicleId;

  return (
    <div className="w-full max-w-none space-y-3 font-sans sm:space-y-4">
      {/* Hidden File Inputs for Reference Photo Edit & Defect Evidence Photo Upload */}
      <input
        ref={editRefPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleEditRefPhotoChange}
      />
      <input
        ref={defectPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleDefectPhotoFileChange}
      />

      {/* SAP Fiori Message Strip */}
      {bannerNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-[4px] border px-3.5 py-2.5 text-[12.5px] font-semibold sm:px-4 ${
            bannerNotice.tone === "warning"
              ? "border-[#F3C69F] bg-[#FFF6EB] text-[#9A4207] dark:border-amber-800 dark:bg-amber-950/45 dark:text-amber-200"
              : bannerNotice.tone === "error"
              ? "border-[#f3b6b6] bg-[#fff2f2] text-[#bb0000] dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
              : "border-[#a7d7bc] bg-[#f1f8f4] text-[#107e3e] dark:border-emerald-800 dark:bg-emerald-950/45 dark:text-emerald-200"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {bannerNotice.tone === "success" ? (
              <CheckCircle2 size={15} className="shrink-0" />
            ) : (
              <AlertTriangle size={15} className="shrink-0" />
            )}
            <span className="break-words">{bannerNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerNotice(null)}
            className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[4px] transition-colors hover:bg-black/5 cursor-pointer dark:hover:bg-white/10"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ====================================================================
          SAP FIORI HORIZON OBJECT HEADER (Matched with Transport Operations)
         ==================================================================== */}
      <section className={FIORI_PANEL}>
        {/* Top Title Header */}
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#0070F2] bg-[#0070F2] text-white dark:border-[#1B90FF] dark:bg-[#1B90FF]">
              <ClipboardCheck size={15} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[13px] font-bold text-[#1d2d3e] sm:text-[13.5px] dark:text-white">
                ตรวจเช็ครถประจำวันก่อนใช้งาน — {activeCategoryMeta.label}
              </h2>
              <p className="truncate text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                {activeCategoryMeta.helperNote}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11.5px] font-semibold text-[#556b82] tabular-nums dark:text-slate-300">
            <span>ความคืบหน้า {completionPct}%</span>
          </div>
        </div>

        {/* Thin Horizon Completion Progress Bar */}
        <div className="h-[3px] w-full bg-[#e5eaee] dark:bg-[#0B172B]">
          <div
            className={`h-full transition-all duration-300 ${
              failItemsCount > 0
                ? "bg-[#bb0000] dark:bg-rose-500"
                : completionPct === 100 && totalItemsCount > 0
                ? "bg-[#107e3e] dark:bg-emerald-500"
                : "bg-[#0070F2] dark:bg-[#1B90FF]"
            }`}
            style={{ width: `${completionPct}%` }}
          />
        </div>

        {/* Real-Time 4-Column KPI Summary Strip (Matched with Transport Operations) */}
        <div className="grid grid-cols-2 border-b border-[#d9e0e5] bg-white lg:grid-cols-4 dark:border-[#1e3a5f] dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]">
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ตรวจแล้ว
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-[18px] font-bold leading-tight text-[#0070F2] tabular-nums dark:text-[#4DB1FF]">
                {checkedItemsCount}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] tabular-nums dark:text-slate-400">
                / {totalItemsCount} ข้อ
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3">
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              สถานะปกติ
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-[18px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                {passItemsCount}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                ข้อ
              </span>
            </div>
          </div>

          <div
            className={`flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3 ${
              failItemsCount > 0 ? "bg-[#fff5f5] dark:bg-rose-950/30" : ""
            }`}
          >
            <span
              className={`truncate text-[11.5px] font-semibold whitespace-nowrap ${
                failItemsCount > 0
                  ? "text-[#bb0000] dark:text-rose-300"
                  : "text-[#6a6d70] dark:text-slate-400"
              }`}
            >
              พบความผิดปกติ
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`text-[18px] font-bold leading-tight tabular-nums ${
                  failItemsCount > 0
                    ? "text-[#bb0000] dark:text-rose-400"
                    : "text-[#1d2d3e] dark:text-slate-200"
                }`}
              >
                {failItemsCount}
              </span>
              <span
                className={`text-[11.5px] font-semibold ${
                  failItemsCount > 0
                    ? "text-[#bb0000] dark:text-rose-300"
                    : "text-[#6a6d70] dark:text-slate-400"
                }`}
              >
                {failItemsCount > 0 ? "งดใช้ชั่วคราว" : "ข้อ"}
              </span>
            </div>
          </div>

          <div
            className={`flex min-w-0 flex-col justify-center px-3.5 py-2.5 sm:px-5 sm:py-3 ${
              pendingItemsCount > 0 ? "bg-[#fffaf2] dark:bg-amber-950/20" : ""
            }`}
          >
            <span className="truncate text-[11.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              รอตรวจสอบ
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`text-[18px] font-bold leading-tight tabular-nums ${
                  pendingItemsCount > 0
                    ? "text-[#c2570a] dark:text-amber-400"
                    : "text-[#107e3e] dark:text-emerald-400"
                }`}
              >
                {pendingItemsCount}
              </span>
              <span className="text-[11.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                {pendingItemsCount > 0 ? "ข้อคงเหลือ" : "ครบแล้ว"}
              </span>
            </div>
          </div>
        </div>

        {/* Manpower Planning Context Strip */}
        <div className="border-b border-[#e5eaee] bg-[#f7f9fb] px-4 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          {resolvedDutyAssignment?.hasAssignedVehicle ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[#1d2d3e] dark:text-slate-200">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0057C2] dark:text-[#7DD3FC]">
                  <UserCheck size={14} />
                  ข้อมูลจากวางแผนกำลังคน:
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  รถที่ขึ้นขับ:{" "}
                  <strong className="text-[#0070F2] dark:text-[#4DB1FF]">
                    {resolvedDutyAssignment.vehicleId}
                  </strong>
                  {resolvedDutyAssignment.category && (
                    <span className="text-[#6a6d70] dark:text-slate-400">
                      ({VEHICLE_CATEGORY_MAP[resolvedDutyAssignment.category].label})
                    </span>
                  )}
                </span>
                {resolvedDutyAssignment.duty.workArea && (
                  <span className="inline-flex items-center gap-1 text-[#475E75] dark:text-slate-300">
                    <MapPin size={12} />
                    พื้นที่: {resolvedDutyAssignment.duty.workArea}
                  </span>
                )}
                {resolvedDutyAssignment.duty.team && (
                  <span className="inline-flex items-center gap-1 text-[#475E75] dark:text-slate-300">
                    <Users size={12} />
                    ทีม {resolvedDutyAssignment.duty.team}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[#475E75] dark:text-slate-300">
                  {shiftPeriod === "กะเช้า" ? <Sun size={12} /> : <Moon size={12} />}
                  {shiftPeriod}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {!isUsingPlannedVehicle && (
                  <button
                    type="button"
                    onClick={() =>
                      applyResolvedDutyToForm(resolvedDutyAssignment, categoryTemplatesRef.current, true)
                    }
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    ใช้รถตามแผน ({resolvedDutyAssignment.vehicleId})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefreshDutiesFromCloud}
                  disabled={isRefreshingDuties}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  <RefreshCw size={12} className={isRefreshingDuties ? "animate-spin" : ""} />
                  ซิงค์แผนล่าสุด
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2 text-[#9a4207] dark:text-amber-300">
                <Info size={14} className="shrink-0" />
                <span>
                  {isLoadingDuties
                    ? "กำลังตรวจสอบข้อมูลการมอบหมายรถจากวางแผนกำลังคน..."
                    : matchedManpowerDuty && !resolvedDutyAssignment?.hasAssignedVehicle
                    ? `พบรายชื่อในวางแผนกำลังคน (${inspectionDate} · ${shiftPeriod}) แต่ยังไม่ได้ระบุรถที่ขึ้นขับ สามารถเลือกชนิดรถและทะเบียนรถด้วยตนเองได้ทันที`
                    : `ยังไม่พบข้อมูลการมอบหมายรถในวางแผนกำลังคนสำหรับวันที่ ${inspectionDate} (${shiftPeriod}) สามารถเลือกชนิดรถและทะเบียนรถด้วยตนเองได้ตามปกติ`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {alternateShiftDuty && (
                  <button
                    type="button"
                    onClick={() => {
                      const other: ShiftPeriodValue = shiftPeriod === "กะเช้า" ? "กะดึก" : "กะเช้า";
                      setShiftPeriod(other);
                      setIsManualVehicleOverride(false);
                      lastAppliedDutySignatureRef.current = "";
                    }}
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    สลับไป{shiftPeriod === "กะเช้า" ? "กะดึก" : "กะเช้า"} (พบแผนงาน)
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefreshDutiesFromCloud}
                  disabled={isRefreshingDuties}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  <RefreshCw size={12} className={isRefreshingDuties ? "animate-spin" : ""} />
                  รีเฟรชแผน
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Vehicle Category Selector (5 Vehicle Types) */}
        <div className="border-b border-[#e5eaee] px-4 pt-2 dark:border-[#1e3a5f]">
          <div className="flex items-center gap-1 overflow-x-auto">
            {VEHICLE_CATEGORY_TABS.map((tab) => {
              const isActive = activeCategory === tab.key;
              const itemCount = (categoryTemplates[tab.key] || []).length;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleSelectCategory(tab.key)}
                  className={`relative inline-flex h-[36px] shrink-0 items-center gap-1.5 border-b-2 px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer ${
                    isActive
                      ? "border-[#0070F2] text-[#0057C2] dark:border-[#4DB1FF] dark:text-[#7DD3FC]"
                      : "border-transparent text-[#556B82] hover:bg-[#f7f9fb] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:bg-[#152544] dark:hover:text-white"
                  }`}
                >
                  {renderCategoryIcon(tab.key, 14)}
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-[4px] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? "bg-[#EBF5FE] text-[#0057C2] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                        : "bg-[#eff3f7] text-[#6a6d70] dark:bg-[#192D4D] dark:text-slate-300"
                    }`}
                  >
                    {itemCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Object Header Input Attributes Grid */}
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          {/* Vehicle Registration / Code */}
          <div className="min-w-0">
            <label className={FIORI_LABEL}>
              <span>
                ทะเบียน / รหัสรถ <span className="text-[#bb0000]">*</span>
              </span>
            </label>
            <select
              value={vehicleId}
              onChange={(e) => {
                setIsManualVehicleOverride(true);
                setVehicleId(e.target.value);
                setMileageError("");
                setSubmitValidationError("");
              }}
              className={`${FIORI_CONTROL_INPUT} cursor-pointer`}
            >
              {vehicleSelectOptions.length === 0 ? (
                <option value="">ไม่พบข้อมูลรถในหมวดนี้</option>
              ) : (
                vehicleSelectOptions.map((v) => (
                  <option key={v.vehicleId} value={v.vehicleId}>
                    {v.vehicleId}
                    {v.description ? ` — ${v.description}` : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Inspector Name */}
          <div className="min-w-0">
            <label className={FIORI_LABEL}>
              <span>
                ผู้ตรวจสอบ <span className="text-[#bb0000]">*</span>
              </span>
            </label>
            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="ชื่อ-นามสกุลผู้ตรวจสอบ"
              className={FIORI_CONTROL_INPUT}
            />
          </div>

          {/* Inspection Date */}
          <div className="min-w-0">
            <label className={FIORI_LABEL}>
              <span>วันที่ตรวจเช็ค</span>
            </label>
            <input
              type="date"
              value={inspectionDate}
              onChange={(e) => {
                setInspectionDate(e.target.value);
                setIsManualVehicleOverride(false);
                lastAppliedDutySignatureRef.current = "";
              }}
              className={`${FIORI_CONTROL_INPUT} tabular-nums`}
            />
          </div>

          {/* Shift Segmented Toggle */}
          <div className="min-w-0">
            <label className={FIORI_LABEL}>
              <span>กะทำงาน</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#6a6d70] tabular-nums dark:text-slate-400">
                <Clock size={11} />
                {shiftDisplay.replace(/^กะ(เช้า|ดึก)\s*/, "")}
              </span>
            </label>
            <div className="grid h-[34px] grid-cols-2 overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:border-[#1e3a5f] dark:bg-[#0c1930]">
              {(MH_SHIFTS as readonly ShiftPeriodValue[]).map((sp) => {
                const active = shiftPeriod === sp;
                return (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => {
                      setShiftPeriod(sp);
                      setIsManualVehicleOverride(false);
                      lastAppliedDutySignatureRef.current = "";
                    }}
                    className={`inline-flex items-center justify-center gap-1 !text-[12px] !font-semibold !leading-none transition-colors cursor-pointer ${
                      active
                        ? "bg-[#0070F2] text-white dark:bg-[#1B90FF]"
                        : "text-[#475E75] hover:bg-[#f7f9fb] dark:text-slate-300 dark:hover:bg-[#152544]"
                    }`}
                  >
                    {sp === "กะเช้า" ? <Sun size={12} /> : <Moon size={12} />}
                    {sp}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mileage (km) */}
          <div className="min-w-0">
            <label className={FIORI_LABEL}>
              <span>
                เลขไมล์ (กม.){" "}
                {activeCategory !== "trailer" && <span className="text-[#bb0000]">*</span>}
              </span>
              {previousMileageInfo && (
                <span className="text-[11px] font-normal text-[#6a6d70] tabular-nums dark:text-slate-400">
                  ล่าสุด {previousMileageInfo.mileageKm.toLocaleString()}
                </span>
              )}
            </label>
            <input
              ref={mileageInputRef}
              type="number"
              min={0}
              inputMode="numeric"
              value={mileageKm}
              onChange={(e) => {
                setMileageKm(e.target.value);
                setMileageError("");
                setSubmitValidationError("");
              }}
              placeholder={
                activeCategory === "trailer"
                  ? "ไม่บังคับสำหรับหางลาก"
                  : previousMileageInfo
                  ? `ตั้งแต่ ${previousMileageInfo.mileageKm.toLocaleString()} ขึ้นไป`
                  : "ระบุเลขไมล์ปัจจุบัน"
              }
              className={`${FIORI_CONTROL_INPUT} tabular-nums ${
                effectiveMileageError
                  ? "border-[#bb0000] bg-[#fff5f5] focus:border-[#bb0000] dark:border-rose-500"
                  : ""
              }`}
            />
            {effectiveMileageError && (
              <p className="mt-1 text-[11.5px] font-medium text-[#bb0000] dark:text-rose-400">
                {effectiveMileageError}
              </p>
            )}
          </div>

          {/* Operating Hours (optional) */}
          <div className="min-w-0">
            <label className={FIORI_LABEL}>
              <span>ชั่วโมงทำงาน (ชม.)</span>
            </label>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              value={operatingHours}
              onChange={(e) => setOperatingHours(e.target.value)}
              placeholder="ไม่บังคับ (ถ้ามี)"
              className={`${FIORI_CONTROL_INPUT} tabular-nums`}
            />
          </div>
        </div>
      </section>

      {/* ====================================================================
          SAP FIORI HORIZON SINGLE CLEAN TOOLBAR (NO DUPLICATE BUTTONS)
         ==================================================================== */}
      <div className="flex flex-col gap-2 rounded-[6px] border border-[#d9e0e5] bg-white px-4 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:flex-row md:items-center md:justify-between dark:border-[#1e3a5f] dark:bg-[#111e38]">
        {/* Left: Workspace View Switcher */}
        <div className="inline-flex rounded-[4px] border border-[#d9e0e5] bg-[#f5f7fa] p-0.5 dark:border-[#1e3a5f] dark:bg-[#0b172b]">
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab("checklist")}
            className={`inline-flex h-[30px] items-center gap-1.5 rounded-[3px] px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer ${
              activeWorkspaceTab === "checklist"
                ? "bg-white text-[#0057C2] shadow-xs dark:bg-[#152D52] dark:text-[#7DD3FC]"
                : "text-[#556B82] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <ClipboardCheck size={14} />
            <span>แบบตรวจสอบประจำวัน</span>
            <span className="tabular-nums opacity-75">({totalItemsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab("history")}
            className={`inline-flex h-[30px] items-center gap-1.5 rounded-[3px] px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer ${
              activeWorkspaceTab === "history"
                ? "bg-white text-[#0057C2] shadow-xs dark:bg-[#152D52] dark:text-[#7DD3FC]"
                : "text-[#556B82] hover:text-[#1d2d3e] dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            <History size={14} />
            <span>ประวัติการตรวจเช็ค</span>
            <span className="tabular-nums opacity-75">({inspections.length})</span>
          </button>
        </div>

        {/* Right: Organized Toolbar Actions (visible on Checklist view) */}
        {activeWorkspaceTab === "checklist" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className={FIORI_BTN_SECONDARY}
            >
              <BookOpen size={14} />
              <span>คู่มือภาพจุดตรวจ</span>
            </button>

            <button
              type="button"
              onClick={handleSortItemsByNumber}
              disabled={isSavingTemplate || activeTemplate.length <= 1}
              className={FIORI_BTN_SECONDARY}
              title="เรียงลำดับหัวข้อตรวจเช็คตามตัวเลขหน้าชื่อหัวข้อและซิงค์ลงฐานข้อมูล"
            >
              <ArrowUpDown size={14} />
              <span>เรียงเลขข้อ</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSectionConfig((v) => !v)}
              className={showSectionConfig ? FIORI_BTN_ACTIVE : FIORI_BTN_SECONDARY}
            >
              <SlidersHorizontal size={14} />
              <span>ตั้งค่า 3 กลุ่ม</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsManageMode((prev) => {
                  const next = !prev;
                  if (!next) {
                    setShowAddItemForm(false);
                    closeCriteriaEditor();
                  }
                  return next;
                });
              }}
              className={isManageMode ? FIORI_BTN_ACTIVE : FIORI_BTN_SECONDARY}
            >
              <Pencil size={14} />
              <span>จัดการหัวข้อ/รูปภาพ</span>
            </button>

            {/* List / Grid View Switch */}
            <div className="inline-flex h-[34px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:divide-[#1e3a5f]">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex w-[34px] items-center justify-center transition-colors cursor-pointer ${
                  viewMode === "list"
                    ? "bg-[#EBF5FE] text-[#0057C2] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                    : "text-[#556B82] hover:bg-[#f7f9fb] dark:text-slate-300"
                }`}
                title="มุมมองรายการ"
                aria-label="มุมมองรายการ"
              >
                <List size={14} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex w-[34px] items-center justify-center transition-colors cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-[#EBF5FE] text-[#0057C2] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                    : "text-[#556B82] hover:bg-[#f7f9fb] dark:text-slate-300"
                }`}
                title="มุมมองการ์ดภาพ"
                aria-label="มุมมองการ์ดภาพ"
              >
                <LayoutGrid size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ====================================================================
          MAIN WORKSPACE: CHECKLIST FORM OR HISTORY LIST REPORT
         ==================================================================== */}
      {activeWorkspaceTab === "history" ? (
        <PreStartHistoryPanel
          inspections={inspections}
          vehicles={vehicles}
          categoryTabs={VEHICLE_CATEGORY_TABS}
          historyCategoryFilter={historyCategoryFilter}
          onChangeHistoryCategoryFilter={setHistoryCategoryFilter}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          resultFilter={resultFilter}
          onChangeResultFilter={setResultFilter}
          supervisorFilter={supervisorFilter}
          onChangeSupervisorFilter={setSupervisorFilter}
          canSupervisorVerify={canSupervisorVerify}
          getInspectionCategory={getInspectionCategory}
          onSelectInspection={setSelectedInspection}
        />
      ) : (
        <form onSubmit={handleSubmitInspection} className="space-y-3 sm:space-y-4">
          {/* Collapsible 3-Section Range Config Panel */}
          {showSectionConfig && (
            <div className={`${FIORI_PANEL} p-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5eaee] pb-2.5 dark:border-[#1e3a5f]">
                <div>
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                    ตั้งค่า 3 กลุ่มหัวข้อหลัก · {activeCategoryMeta.label}
                  </h3>
                  <p className="text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                    กำหนดชื่อกลุ่มและช่วงเลขข้อสำหรับจัดหมวดหมู่อัตโนมัติ (แยกอิสระตามชนิดรถ)
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleResetSections}
                    disabled={isSavingTemplate}
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    <RotateCcw size={12} />
                    คืนค่าเริ่มต้น
                  </button>
                  <button
                    type="button"
                    onClick={handleApplySectionRanges}
                    disabled={isSavingTemplate}
                    className={FIORI_BTN_PRIMARY}
                  >
                    {isSavingTemplate ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Check size={14} />
                    )}
                    บันทึกการจัดกลุ่ม
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                {activeSections.map((sec) => (
                  <div
                    key={sec.id}
                    className="rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] p-3 dark:border-[#1e3a5f] dark:bg-[#0d1930]/80"
                  >
                    <label className={FIORI_LABEL}>ชื่อกลุ่มหัวข้อ</label>
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) =>
                        handleUpdateSectionConfig(sec.id, { title: e.target.value })
                      }
                      className={FIORI_CONTROL_INPUT}
                    />
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                          ตั้งแต่ข้อที่
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={sec.startOrder}
                          onChange={(e) =>
                            handleUpdateSectionConfig(sec.id, {
                              startOrder: Number(e.target.value) || 1,
                            })
                          }
                          className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11.5px] font-semibold text-[#6a6d70] dark:text-slate-400">
                          ถึงข้อที่
                        </label>
                        <input
                          type="number"
                          min={sec.startOrder}
                          value={sec.endOrder}
                          onChange={(e) =>
                            handleUpdateSectionConfig(sec.id, {
                              endOrder: Number(e.target.value) || sec.startOrder,
                            })
                          }
                          className={`${FIORI_CONTROL_INPUT} tabular-nums`}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Manage Mode Control Bar & Inline Add-Item Form */}
          {isManageMode && (
            <div className="space-y-3 rounded-[6px] border border-[#b9d9eb] bg-[#edf7fb]/60 p-4 dark:border-[#1e3a5f] dark:bg-[#0e1e3b]">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <div className="text-[13px] font-bold text-[#075985] dark:text-[#7DD3FC]">
                    โหมดจัดการหัวข้อและรูปภาพคู่มือ · {activeCategoryMeta.label}
                  </div>
                  <div className="text-[11.5px] text-[#475E75] dark:text-slate-300">
                    การเพิ่ม ลบ ย้ายลำดับ หรือเปลี่ยนรูปภาพจะซิงค์ไปยัง Firestore แยกเฉพาะหมวด{" "}
                    {activeCategoryMeta.label} อัตโนมัติ
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowAddItemForm((v) => !v)}
                    className={FIORI_BTN_PRIMARY}
                  >
                    <Plus size={14} />
                    เพิ่มหัวข้อ/รูปตรวจเช็ค
                  </button>
                  <button
                    type="button"
                    onClick={handleRestoreDefaults}
                    disabled={isSavingTemplate}
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    <RotateCcw size={12} />
                    กู้คืนชุดมาตรฐาน
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCategoryChecklist}
                    disabled={isSavingTemplate || activeTemplate.length === 0}
                    className={FIORI_BTN_COMPACT_DANGER}
                  >
                    <Trash2 size={12} />
                    ล้างทั้งหมด
                  </button>
                </div>
              </div>

              {photoActionError && (
                <div className="rounded-[4px] border border-[#f3b6b6] bg-[#fff2f2] px-3 py-2 text-[12px] font-semibold text-[#bb0000] dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                  {photoActionError}
                </div>
              )}

              {/* Inline Add New Checklist Item Form */}
              {showAddItemForm && (
                <div className="rounded-[6px] border border-[#d9e0e5] bg-white p-3.5 dark:border-[#1e3a5f] dark:bg-[#111e38]">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h4 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                      เพิ่มหัวข้อและรูปภาพตรวจเช็คเฉพาะ ({activeCategoryMeta.label})
                    </h4>
                    <button
                      type="button"
                      onClick={() => resetAddItemForm(true)}
                      className="flex h-[28px] w-[28px] items-center justify-center rounded-[4px] text-[#6a6d70] hover:bg-[#f5f7fa] cursor-pointer dark:hover:bg-[#152646]"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div>
                      <label className={FIORI_LABEL}>
                        <span>
                          ชื่อหัวข้อตรวจสอบ (ใส่เลขนำหน้าเพื่อเรียงลำดับได้) <span className="text-[#bb0000]">*</span>
                        </span>
                      </label>
                      <input
                        type="text"
                        value={newItemThai}
                        onChange={(e) => {
                          setNewItemThai(e.target.value);
                          setAddItemError("");
                        }}
                        placeholder="เช่น 13. ตรวจสอบสายไฮดรอลิก"
                        className={FIORI_CONTROL_INPUT}
                      />
                    </div>

                    <div>
                      <label className={FIORI_LABEL}>เกณฑ์ตรวจสอบเพิ่มเติม / ภาษาอังกฤษ</label>
                      <input
                        type="text"
                        value={newItemEnglish}
                        onChange={(e) => setNewItemEnglish(e.target.value)}
                        placeholder="เช่น ไม่รั่วซึม ไม่มีรอยแตกร้าว"
                        className={FIORI_CONTROL_INPUT}
                      />
                    </div>

                    <div>
                      <label className={FIORI_LABEL}>กลุ่มหัวข้อหลัก</label>
                      <select
                        value={newItemSectionId}
                        onChange={(e) =>
                          setNewItemSectionId(e.target.value as InspectionSectionKey)
                        }
                        className={`${FIORI_CONTROL_INPUT} cursor-pointer`}
                      >
                        {activeSections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={addItemPhotoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleNewItemImageChange}
                      />
                      <button
                        type="button"
                        onClick={() => addItemPhotoInputRef.current?.click()}
                        disabled={isCompressingNewItemImg}
                        className={FIORI_BTN_COMPACT_SECONDARY}
                      >
                        {isCompressingNewItemImg ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Upload size={13} />
                        )}
                        {newItemImageUrl ? "เปลี่ยนรูปภาพประกอบ" : "อัปโหลดรูปภาพประกอบ"}
                      </button>

                      {newItemImageUrl && (
                        <div className="flex items-center gap-2 rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] px-2 py-1 dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                          <img
                            src={newItemImageUrl}
                            alt="ตัวอย่างรูปหัวข้อใหม่"
                            className="h-8 w-11 rounded object-contain"
                          />
                          <span className="max-w-[160px] truncate text-[11.5px] text-[#475E75] dark:text-slate-300">
                            {newItemImageName || "แนบรูปแล้ว"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setNewItemImageUrl("");
                              setNewItemImageName("");
                              if (addItemPhotoInputRef.current) {
                                addItemPhotoInputRef.current.value = "";
                              }
                            }}
                            className="text-[#bb0000] hover:opacity-75 cursor-pointer"
                            aria-label="ลบรูปตัวอย่าง"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => resetAddItemForm(true)}
                        className={FIORI_BTN_COMPACT_SECONDARY}
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        onClick={handleAddChecklistItem}
                        disabled={isSavingTemplate || isCompressingNewItemImg}
                        className={FIORI_BTN_PRIMARY}
                      >
                        {isSavingTemplate ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Check size={13} />
                        )}
                        บันทึกหัวข้อใหม่
                      </button>
                    </div>
                  </div>

                  {addItemError && (
                    <p className="mt-2 text-[11.5px] font-medium text-[#bb0000] dark:text-rose-400">
                      {addItemError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section Filter Bar + Quick Bulk Actions */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSectionFilter("all")}
                className={`inline-flex h-[30px] items-center rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none transition-colors cursor-pointer ${
                  sectionFilter === "all"
                    ? "border-[#0070F2] bg-[#EBF5FE] text-[#0057C2] dark:border-[#1B90FF] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                    : "border-[#d9e0e5] bg-white text-[#475E75] hover:bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-300"
                }`}
              >
                ทั้งหมด <span className="ml-1 tabular-nums opacity-80">({totalItemsCount})</span>
              </button>
              {groupedFormSections.map(({ section, entries }) => {
                const active = sectionFilter === section.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => setSectionFilter(section.id)}
                    className={`inline-flex h-[30px] items-center rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none transition-colors cursor-pointer ${
                      active
                        ? "border-[#0070F2] bg-[#EBF5FE] text-[#0057C2] dark:border-[#1B90FF] dark:bg-[#152D52] dark:text-[#7DD3FC]"
                        : "border-[#d9e0e5] bg-white text-[#475E75] hover:bg-[#f7f9fb] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-slate-300"
                    }`}
                  >
                    {section.title}{" "}
                    <span className="ml-1 tabular-nums opacity-80">({entries.length})</span>
                  </button>
                );
              })}
            </div>

            {totalItemsCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleMarkAllPass}
                  className="inline-flex h-[30px] items-center gap-1 rounded-[4px] border border-[#a7d7bc] bg-[#f1f8f4] px-2.5 !text-[12px] !font-semibold !leading-none text-[#107e3e] transition-colors hover:bg-[#e1f3e9] cursor-pointer dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                >
                  <CheckCircle2 size={13} />
                  เลือกปกติทั้งหมด
                </button>
                {checkedItemsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetAllStatuses}
                    className={FIORI_BTN_COMPACT_SECONDARY}
                  >
                    <RotateCcw size={12} />
                    ล้างค่าที่เลือก
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Checklist Items Grouped by the 3 Main Sections */}
          {totalItemsCount === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[6px] border border-dashed border-[#d9e0e5] bg-white px-4 py-10 text-center dark:border-[#1e3a5f] dark:bg-[#111e38]">
              <ClipboardCheck size={26} className="text-[#788FA6] dark:text-slate-500" />
              <div className="mt-2 text-[13.5px] font-bold text-[#1d2d3e] dark:text-white">
                ยังไม่มีหัวข้อตรวจสอบสำหรับ &ldquo;{activeCategoryMeta.label}&rdquo;
              </div>
              <p className="mt-1 text-[12px] text-[#6a6d70] dark:text-slate-400">
                กดปุ่ม &ldquo;จัดการหัวข้อ/รูปภาพ&rdquo; ด้านบน เพื่อเพิ่มหัวข้อใหม่หรือกู้คืนชุดมาตรฐาน
              </p>
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsManageMode(true);
                    setShowAddItemForm(true);
                  }}
                  className={FIORI_BTN_PRIMARY}
                >
                  <Plus size={14} />
                  เพิ่มหัวข้อแรก
                </button>
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  className={FIORI_BTN_SECONDARY}
                >
                  <RotateCcw size={13} />
                  กู้คืนชุดมาตรฐาน
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleSections.map(({ section, entries }) => {
                if (entries.length === 0) return null;
                const secPass = entries.filter((e) => e.item.status === "Pass").length;
                const secFail = entries.filter((e) => e.item.status === "Fail").length;
                const secPending = entries.filter((e) => e.item.status === "Pending").length;

                return (
                  <section key={section.id} className={FIORI_PANEL}>
                    {/* Section Header */}
                    <div className={FIORI_PANEL_HEADER}>
                      <div className="flex items-center gap-2">
                        <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-white">
                          {section.title}
                        </h3>
                        <span className="rounded-[4px] bg-[#EBF5FE] px-1.5 py-0.5 text-[11px] font-semibold text-[#0057C2] tabular-nums dark:bg-[#152D52] dark:text-[#7DD3FC]">
                          {entries.length} ข้อ
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11.5px] font-semibold tabular-nums">
                        <span className="text-[#107e3e] dark:text-emerald-400">
                          ปกติ {secPass}
                        </span>
                        {secFail > 0 && (
                          <span className="text-[#bb0000] dark:text-rose-400">
                            ผิดปกติ {secFail}
                          </span>
                        )}
                        {secPending > 0 && (
                          <span className="text-[#c2570a] dark:text-amber-400">
                            รอตรวจ {secPending}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Items List or Grid */}
                    <div
                      className={
                        viewMode === "grid"
                          ? "grid grid-cols-1 gap-3 p-3.5 md:grid-cols-2 xl:grid-cols-3"
                          : "divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]"
                      }
                    >
                      {entries.map(({ item, seqNo }, entryPos) => {
                        const isPass = item.status === "Pass";
                        const isFail = item.status === "Fail";
                        const isNA = item.status === "NA";
                        const isPending = item.status === "Pending";
                        const isUploadingDefect = uploadingDefectItemId === item.id;

                        const cardWrapperClass =
                          viewMode === "grid"
                            ? `flex flex-col justify-between rounded-[6px] border p-3 transition-colors ${
                                isFail
                                  ? "border-[#f3b6b6] bg-[#fff8f8] dark:border-rose-800/80 dark:bg-rose-950/20"
                                  : isPass
                                  ? "border-[#cdebd8] bg-[#fafefb] dark:border-emerald-900/60 dark:bg-emerald-950/10"
                                  : "border-[#d9e0e5] bg-white dark:border-[#1e3a5f] dark:bg-[#0e1b33]"
                              }`
                            : `px-4 py-3 transition-colors ${
                                isFail
                                  ? "bg-[#fff8f8] dark:bg-rose-950/20"
                                  : "bg-white dark:bg-[#111e38]"
                              }`;

                        return (
                          <div key={item.id} className={cardWrapperClass}>
                            <div
                              className={
                                viewMode === "grid"
                                  ? "space-y-2.5"
                                  : "flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
                              }
                            >
                              {/* Left: Order Number + Reference Photo + Title & Criteria */}
                              <div
                                className={
                                  viewMode === "grid"
                                    ? "space-y-2"
                                    : "flex min-w-0 flex-1 items-start gap-2.5"
                                }
                              >
                                {/* Number Badge */}
                                <div className="flex items-start gap-2">
                                  <span
                                    className={`inline-flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded-[4px] px-1.5 text-[11.5px] font-bold tabular-nums ${
                                      isFail
                                        ? "bg-[#ffe5e5] text-[#bb0000] dark:bg-rose-950/80 dark:text-rose-300"
                                        : isPass
                                        ? "bg-[#e6f6ec] text-[#107e3e] dark:bg-emerald-950/70 dark:text-emerald-300"
                                        : "bg-[#fff3e3] text-[#c2570a] dark:bg-amber-950/60 dark:text-amber-300"
                                    }`}
                                  >
                                    {seqNo}
                                  </span>

                                  {viewMode === "grid" && (
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[13px] font-semibold leading-snug text-[#1d2d3e] dark:text-slate-100">
                                        {item.categoryThai}
                                      </div>
                                      {item.categoryEnglish &&
                                        item.categoryEnglish !== "เกณฑ์ตรวจสอบเพิ่มเติม" && (
                                          <div className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                                            {item.categoryEnglish}
                                          </div>
                                        )}
                                      {(() => {
                                        const extraCriteria = getDisplayCriteriaLines(
                                          item.categoryEnglish === "เกณฑ์ตรวจสอบเพิ่มเติม"
                                            ? ""
                                            : item.categoryEnglish,
                                          item.criteriaLines
                                        ).filter((l) => l !== "เกณฑ์ตรวจสอบเพิ่มเติม");
                                        if (extraCriteria.length === 0) return null;
                                        return (
                                          <ul className="mt-1 space-y-0.5 pl-3.5 text-[11.5px] leading-snug text-[#475E75] list-disc dark:text-slate-300">
                                            {extraCriteria.map((line, cIdx) => (
                                              <li key={cIdx}>{line}</li>
                                            ))}
                                          </ul>
                                        );
                                      })()}
                                    </div>
                                  )}
                                </div>

                                {/* Reference Guide Photo (Full Uncropped object-contain, Clickable Lightbox) */}
                                <button
                                  type="button"
                                  disabled={!item.imageUrl}
                                  onClick={() => {
                                    if (!item.imageUrl) return;
                                    setLightboxImage({
                                      src: item.imageUrl,
                                      title: item.categoryThai,
                                      subtitle: item.categoryEnglish,
                                      criteriaLines: item.criteriaLines,
                                      badgeText: `ข้อที่ ${seqNo} · ${activeCategoryMeta.label}`,
                                      badgeTone: "neutral",
                                    });
                                  }}
                                  className={`group relative shrink-0 text-left disabled:cursor-default cursor-pointer ${
                                    viewMode === "grid" ? "w-full" : ""
                                  }`}
                                  title={item.imageUrl ? "คลิกเพื่อขยายดูภาพคู่มือเต็มจอ" : undefined}
                                >
                                  <ReferenceImageBox
                                    src={item.imageUrl}
                                    alt={item.categoryThai}
                                    className={
                                      viewMode === "grid"
                                        ? "h-40 w-full"
                                        : "h-18 w-24 sm:h-20 sm:w-28"
                                    }
                                  />
                                  {item.imageUrl && (
                                    <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded bg-[#0B1329]/70 px-1.5 py-0.5 !text-[10px] font-medium text-white opacity-85 group-hover:opacity-100">
                                      <ZoomIn size={10} />
                                      ขยาย
                                    </span>
                                  )}
                                </button>

                                {/* Title & Criteria (List View) */}
                                {viewMode === "list" && (
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <div className="text-[13px] font-semibold leading-snug text-[#1d2d3e] dark:text-slate-100">
                                        {item.categoryThai}
                                      </div>
                                      {isPending && (
                                        <span className="rounded-[3px] bg-[#fff3e3] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#c2570a] dark:bg-amber-950/60 dark:text-amber-300">
                                          รอตรวจ
                                        </span>
                                      )}
                                    </div>
                                    {item.categoryEnglish &&
                                      item.categoryEnglish !== "เกณฑ์ตรวจสอบเพิ่มเติม" && (
                                        <div className="mt-0.5 text-[11.5px] text-[#6a6d70] dark:text-slate-400">
                                          {item.categoryEnglish}
                                        </div>
                                      )}
                                    {(() => {
                                      const extraCriteria = getDisplayCriteriaLines(
                                        item.categoryEnglish === "เกณฑ์ตรวจสอบเพิ่มเติม"
                                          ? ""
                                          : item.categoryEnglish,
                                        item.criteriaLines
                                      ).filter((l) => l !== "เกณฑ์ตรวจสอบเพิ่มเติม");
                                      if (extraCriteria.length === 0) return null;
                                      return (
                                        <ul className="mt-1 space-y-0.5 pl-3.5 text-[11.5px] leading-snug text-[#475E75] list-disc dark:text-slate-300">
                                          {extraCriteria.map((line, cIdx) => (
                                            <li key={cIdx}>{line}</li>
                                          ))}
                                        </ul>
                                      );
                                    })()}
                                  </div>
                                )}
                              </div>

                              {/* Right: Pass / Fail / NA Controls (Matched with Transport Operations h-[34px] !text-[12.5px]) */}
                              <div
                                className={`flex shrink-0 items-center gap-1.5 ${
                                  viewMode === "grid" ? "pt-1" : ""
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => updateItemStatus(item.id, "Pass")}
                                  className={`inline-flex h-[34px] flex-1 items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer sm:flex-none sm:min-w-[88px] ${
                                    isPass
                                      ? "border-[#107e3e] bg-[#107e3e] text-white dark:border-emerald-600 dark:bg-emerald-600"
                                      : "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#107e3e] hover:bg-[#f1f8f4] hover:text-[#107e3e] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300"
                                  }`}
                                >
                                  <CheckCircle2 size={14} />
                                  <span>ปกติ</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => updateItemStatus(item.id, "Fail")}
                                  className={`inline-flex h-[34px] flex-1 items-center justify-center gap-1.5 rounded-[4px] border px-3 !text-[12.5px] !font-semibold !leading-none transition-colors cursor-pointer sm:flex-none sm:min-w-[96px] ${
                                    isFail
                                      ? "border-[#bb0000] bg-[#bb0000] text-white dark:border-rose-600 dark:bg-rose-600"
                                      : "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#bb0000] hover:bg-[#fff2f2] hover:text-[#bb0000] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200 dark:hover:border-rose-500 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                                  }`}
                                >
                                  <AlertTriangle size={14} />
                                  <span>ผิดปกติ</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => updateItemStatus(item.id, "NA")}
                                  className={`inline-flex h-[34px] shrink-0 items-center justify-center rounded-[4px] border px-2.5 !text-[12px] !font-semibold !leading-none transition-colors cursor-pointer ${
                                    isNA
                                      ? "border-[#556B82] bg-[#556B82] text-white dark:border-slate-500 dark:bg-slate-600"
                                      : "border-[#d9e0e5] bg-[#f7f9fb] text-[#556B82] hover:border-[#94A3B8] hover:text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0b172b] dark:text-slate-400"
                                  }`}
                                  title="ไม่เกี่ยวข้องกับรถคันนี้"
                                >
                                  ไม่เกี่ยว
                                </button>
                              </div>
                            </div>

                            {/* Instant Defect Panel: Immediately Visible Under Item When "ผิดปกติ" Is Selected */}
                            {isFail && (
                              <div className="mt-2.5 rounded-[4px] border border-[#f3b6b6] bg-[#fff2f2]/75 p-3 dark:border-rose-800/80 dark:bg-rose-950/35">
                                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                                  <div className="min-w-0 flex-1">
                                    <label className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#bb0000] dark:text-rose-300">
                                      <AlertTriangle size={12} />
                                      ระบุหมายเหตุ / อาการผิดปกติที่พบ
                                    </label>
                                    <input
                                      type="text"
                                      value={item.remark || ""}
                                      onChange={(e) => updateItemRemark(item.id, e.target.value)}
                                      placeholder="อธิบายอาการผิดปกติ เช่น น้ำมันรั่วซึม, ไฟหน้าไม่ติด, ยางชำรุด..."
                                      className="h-[34px] w-full rounded-[4px] border border-[#e5a39d] bg-white px-2.5 !text-[12.5px] !font-medium text-[#1d2d3e] placeholder:text-[#8A6D6B] focus:border-[#bb0000] focus:outline-none dark:border-rose-700 dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-rose-300/50"
                                    />
                                  </div>

                                  {/* Defect Evidence Photo Upload & Preview */}
                                  <div className="flex shrink-0 flex-col gap-1 sm:items-end">
                                    <span className="text-[11.5px] font-semibold text-[#bb0000] dark:text-rose-300">
                                      รูปภาพความผิดปกติ
                                    </span>
                                    {item.abnormalPhotoUrl ? (
                                      <div className="flex items-center gap-2 rounded-[4px] border border-[#e5a39d] bg-white p-1 dark:border-rose-700 dark:bg-[#0c1930]">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLightboxImage({
                                              src: item.abnormalPhotoUrl!,
                                              title: `ภาพความผิดปกติ: ${item.categoryThai}`,
                                              subtitle: item.remark || undefined,
                                              badgeText: "หลักฐานความผิดปกติ",
                                              badgeTone: "fail",
                                            })
                                          }
                                          className="h-12 w-16 overflow-hidden rounded-[3px] border border-[#e5eaee] bg-[#f7f9fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#081326]"
                                        >
                                          <img
                                            src={item.abnormalPhotoUrl}
                                            alt="หลักฐานความผิดปกติ"
                                            className="h-full w-full object-contain"
                                          />
                                        </button>
                                        <div className="flex flex-col gap-1">
                                          <button
                                            type="button"
                                            onClick={() => triggerUploadDefectPhoto(item.id)}
                                            disabled={isUploadingDefect}
                                            className="inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11.5px] !font-semibold !leading-none text-[#075985] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#111e38] dark:text-[#38bdf8]"
                                          >
                                            <Camera size={11} />
                                            เปลี่ยนรูป
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveDefectPhoto(item.id)}
                                            className="inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-[#fca5a5] bg-white px-2 !text-[11.5px] !font-semibold !leading-none text-[#bb0000] hover:bg-[#fff2f2] cursor-pointer dark:border-rose-800 dark:bg-[#111e38] dark:text-rose-300"
                                          >
                                            <Trash2 size={11} />
                                            ลบรูป
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => triggerUploadDefectPhoto(item.id)}
                                        disabled={isUploadingDefect}
                                        className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[4px] border border-[#bb0000]/50 bg-white px-3 !text-[12.5px] !font-semibold !leading-none text-[#bb0000] transition-colors hover:border-[#bb0000] hover:bg-[#fff2f2] cursor-pointer dark:border-rose-700 dark:bg-[#0c1930] dark:text-rose-300 dark:hover:bg-rose-950/60"
                                      >
                                        {isUploadingDefect ? (
                                          <Loader2 size={14} className="animate-spin" />
                                        ) : (
                                          <Camera size={14} />
                                        )}
                                        <span>อัปโหลดรูปภาพความผิดปกติ</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Inline Manage Mode Controls for Each Item */}
                            {isManageMode && (
                              <div className="mt-2.5 border-t border-dashed border-[#d9e0e5] pt-2 dark:border-[#1e3a5f]">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => triggerEditRefPhoto(item.id)}
                                      disabled={isUpdatingRefPhoto || isSavingTemplate}
                                      className={FIORI_BTN_COMPACT_SECONDARY}
                                    >
                                      <Upload size={12} />
                                      {item.imageUrl ? "เปลี่ยนรูปคู่มือ" : "เพิ่มรูปคู่มือ"}
                                    </button>
                                    {item.imageUrl && (
                                      <button
                                        type="button"
                                        onClick={() => handleClearRefPhoto(item.id)}
                                        disabled={isSavingTemplate}
                                        className={FIORI_BTN_COMPACT_DANGER}
                                      >
                                        <Trash2 size={12} />
                                        ลบรูปคู่มือ
                                      </button>
                                    )}
                                    {(() => {
                                      const criteriaCount = getEditableCriteriaLines(item).length;
                                      const isEditingThis = editingCriteriaItemId === item.id;
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => openCriteriaEditor(item)}
                                          disabled={isSavingTemplate}
                                          className={
                                            isEditingThis
                                              ? `${FIORI_BTN_COMPACT_BASE} border-[#0070F2] bg-[#e8f3ff] text-[#0057c2] dark:border-[#38bdf8] dark:bg-[#132f52] dark:text-[#7dd3fc]`
                                              : FIORI_BTN_COMPACT_SECONDARY
                                          }
                                        >
                                          {criteriaCount > 0 ? <Pencil size={12} /> : <Plus size={12} />}
                                          {criteriaCount > 0
                                            ? `เกณฑ์ตรวจสอบเพิ่มเติม (${criteriaCount})`
                                            : "เพิ่มเกณฑ์ตรวจสอบ"}
                                        </button>
                                      );
                                    })()}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <select
                                      value={section.id}
                                      onChange={(e) =>
                                        handleChangeItemSection(
                                          item.id,
                                          e.target.value as InspectionSectionKey
                                        )
                                      }
                                      disabled={isSavingTemplate}
                                      className="h-[28px] rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[12px] !font-medium text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100"
                                    >
                                      {activeSections.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.title}
                                        </option>
                                      ))}
                                    </select>

                                    <button
                                      type="button"
                                      disabled={entryPos === 0 || isSavingTemplate}
                                      onClick={() => handleMoveItem(item.id, "up")}
                                      className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#475E75] hover:border-[#0070F2] hover:text-[#0057C2] disabled:opacity-35 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300"
                                      title="เลื่อนขึ้น"
                                    >
                                      <ArrowUp size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={entryPos === entries.length - 1 || isSavingTemplate}
                                      onClick={() => handleMoveItem(item.id, "down")}
                                      className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#475E75] hover:border-[#0070F2] hover:text-[#0057C2] disabled:opacity-35 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300"
                                      title="เลื่อนลง"
                                    >
                                      <ArrowDown size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSavingTemplate}
                                      onClick={() => handleRemoveTemplateItem(item.id)}
                                      className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[4px] border border-[#fca5a5] bg-white text-[#bb0000] hover:bg-[#fff2f2] disabled:opacity-35 cursor-pointer dark:border-rose-800 dark:bg-[#0d1b33] dark:text-rose-300"
                                      title="ลบหัวข้อนี้"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </div>

                                {/* Inline Additional Criteria Editor */}
                                {editingCriteriaItemId === item.id && (
                                  <div className="mt-2.5 rounded-[4px] border border-[#b9d7f5] bg-[#f7fbff] p-3 dark:border-[#1e4675] dark:bg-[#0d1d38]">
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                      <div className="text-[12px] font-bold text-[#0057C2] dark:text-[#7dd3fc]">
                                        จัดการเกณฑ์ตรวจสอบเพิ่มเติม · {item.categoryThai}
                                      </div>
                                      <span className="text-[11px] text-[#6a6d70] tabular-nums dark:text-slate-400">
                                        {draftCriteriaLines.length}/20 ข้อ
                                      </span>
                                    </div>

                                    {draftCriteriaLines.length > 0 && (
                                      <div className="mb-2 space-y-1.5">
                                        {draftCriteriaLines.map((line, cIdx) => (
                                          <div key={cIdx} className="flex items-center gap-1.5">
                                            <span className="inline-flex h-[32px] w-6 shrink-0 items-center justify-center rounded-[4px] bg-[#e8f3ff] text-[11px] font-bold text-[#0057c2] tabular-nums dark:bg-[#152d52] dark:text-[#7dd3fc]">
                                              {cIdx + 1}
                                            </span>
                                            <input
                                              type="text"
                                              value={line}
                                              onChange={(e) =>
                                                handleUpdateDraftCriteriaLine(cIdx, e.target.value)
                                              }
                                              placeholder="ระบุเกณฑ์ตรวจสอบ..."
                                              className="h-[32px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] !font-medium text-[#1d2d3e] focus:border-[#0070F2] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveDraftCriteriaLine(cIdx)}
                                              className="inline-flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[4px] border border-[#fca5a5] bg-white text-[#bb0000] hover:bg-[#fff2f2] cursor-pointer dark:border-rose-800 dark:bg-[#0d1b33] dark:text-rose-300"
                                              title="ลบเกณฑ์ข้อนี้"
                                            >
                                              <Trash2 size={12} />
                                            </button>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
                                      <input
                                        type="text"
                                        value={newCriteriaDraft}
                                        onChange={(e) => {
                                          setNewCriteriaDraft(e.target.value);
                                          setCriteriaEditError("");
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault();
                                            handleAppendDraftCriteriaLine();
                                          }
                                        }}
                                        placeholder="พิมพ์เกณฑ์ตรวจสอบเพิ่มเติม เช่น ไม่รั่วซึม, ระดับอยู่ระหว่าง MIN-MAX..."
                                        className={FIORI_CONTROL_INPUT}
                                      />
                                      <button
                                        type="button"
                                        onClick={handleAppendDraftCriteriaLine}
                                        disabled={isSavingTemplate || draftCriteriaLines.length >= 20}
                                        className={FIORI_BTN_SECONDARY}
                                      >
                                        <Plus size={13} />
                                        เพิ่มข้อเกณฑ์
                                      </button>
                                    </div>

                                    {criteriaEditError && (
                                      <div className="mt-1.5 text-[11.5px] font-semibold text-[#bb0000] dark:text-rose-300">
                                        {criteriaEditError}
                                      </div>
                                    )}

                                    <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-[#d9e6f2] pt-2 dark:border-[#1e3a5f]">
                                      <button
                                        type="button"
                                        onClick={closeCriteriaEditor}
                                        disabled={isSavingTemplate}
                                        className={FIORI_BTN_COMPACT_SECONDARY}
                                      >
                                        ยกเลิก
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveItemCriteria(item.id)}
                                        disabled={isSavingTemplate}
                                        className={`${FIORI_BTN_COMPACT_BASE} border-[#0070F2] bg-[#0070F2] text-white hover:bg-[#005bc5] dark:border-[#1B90FF] dark:bg-[#1B90FF] dark:hover:bg-[#157be0]`}
                                      >
                                        {isSavingTemplate ? (
                                          <Loader2 size={12} className="animate-spin" />
                                        ) : (
                                          <Check size={12} />
                                        )}
                                        บันทึกเกณฑ์ตรวจสอบ
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* ================================================================
              SAP FIORI HORIZON FOOTER ACTION BAR (SINGLE PRIMARY SUBMIT BUTTON)
             ================================================================ */}
          <div className="sticky bottom-2 z-20 rounded-[6px] border border-[#d9e0e5] bg-white/95 px-4 py-2.5 shadow-[0_4px_14px_rgba(15,23,42,0.08)] backdrop-blur-sm dark:border-[#1e3a5f] dark:bg-[#111e38]/95">
            {submitValidationError && (
              <div className="mb-2.5 flex items-center gap-2 rounded-[4px] border border-[#F3C69F] bg-[#FFF6EB] px-3 py-2 text-[12px] font-semibold text-[#9A4207] dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{submitValidationError}</span>
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                {pendingItemsCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#F3C69F] bg-[#FFF6EB] px-2.5 py-1 font-semibold text-[#c2570a] tabular-nums dark:border-amber-800 dark:bg-amber-950/45 dark:text-amber-300">
                    <AlertTriangle size={13} />
                    รอตรวจอีก {pendingItemsCount} ข้อ ({checkedItemsCount}/{totalItemsCount})
                  </span>
                ) : hasAnyFail ? (
                  <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#f3b6b6] bg-[#fff2f2] px-2.5 py-1 font-semibold text-[#bb0000] tabular-nums dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                    <AlertTriangle size={13} />
                    สรุปผล: พบผิดปกติ {failItemsCount} ข้อ (งดใช้ชั่วคราว)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#a7d7bc] bg-[#f1f8f4] px-2.5 py-1 font-semibold text-[#107e3e] tabular-nums dark:border-emerald-800 dark:bg-emerald-950/45 dark:text-emerald-300">
                    <CheckCircle2 size={13} />
                    สรุปผล: ปกติทั้งหมด ({passItemsCount} ข้อ · พร้อมใช้งาน)
                  </span>
                )}
                {vehicleId && (
                  <span className="text-[12px] font-medium text-[#6a6d70] dark:text-slate-400">
                    รถ: <strong className="text-[#1d2d3e] dark:text-white">{vehicleId}</strong>
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmittingInspection || totalItemsCount === 0}
                className={FIORI_BTN_PRIMARY}
              >
                {isSubmittingInspection ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Check size={14} />
                )}
                <span>บันทึกผลตรวจเช็ครถประจำวัน</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ====================================================================
          MODALS: INSPECTION DETAIL, REFERENCE PHOTO GUIDE, IMAGE LIGHTBOX
         ==================================================================== */}
      <PreStartDetailModal
        inspection={selectedInspection}
        currentUser={currentUser}
        canSupervisorVerify={canSupervisorVerify}
        isConfirmingSupervisor={isConfirmingSupervisor}
        onConfirmSupervisor={handleConfirmInspectionBySupervisor}
        onClose={() => setSelectedInspection(null)}
        onOpenLightbox={setLightboxImage}
      />

      <PreStartGuideModal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        activeCategoryLabel={activeCategoryMeta.label}
        items={activeTemplate}
        sections={activeSections}
        resolveSection={(item, idx) => resolveItemSection(item, idx, activeSections)}
        getItemSeqNo={(item, idx) => extractItemSequenceNumber(item, idx)}
        posterVariant={posterVariant}
        onChangePosterVariant={setPosterVariant}
        posterUrls={{
          standard: FULL_REFERENCE_POSTER_URL,
          ev: EV_REFERENCE_POSTER_URL,
          trailer: TRAILER_REFERENCE_POSTER_URL,
          forklift: FORKLIFT_REFERENCE_POSTER_URL,
        }}
        onOpenLightbox={setLightboxImage}
      />

      <PreStartImageLightbox data={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}
