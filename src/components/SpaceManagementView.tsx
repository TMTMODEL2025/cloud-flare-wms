/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import Swal from "sweetalert2";
import {
  Building2,
  Grid,
  Layers,
  Search,
  Plus,
  Printer,
  Trash2,
  Eye,
  CheckCircle2,
  AlertTriangle,
  X,
  Package,
  Boxes,
  FileSpreadsheet,
  RotateCcw,
  Info,
  Filter,
  Check,
  Wrench,
  ShieldAlert,
  ArrowRightLeft,
  ChevronRight,
  HardDrive,
  Cpu
} from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
import { MachineStagingArea } from "./MachineStagingArea";
import {
  getAllStagedCoilsWithMachineInfo,
  MACHINE_STAGING_UPDATED_EVENT,
} from "../data/machineStagingStorage";
import {
  getStoredMasterBasketLayout,
  saveStoredMasterBasketLayout,
  addBasketToRow,
  addNewRowToBuilding,
  removeBasketFromRow,
  removeRowFromBuilding,
  ensureBasketInMasterLayout,
  parseWarehouseBasketLocation,
  addOverflowSkidToBuilding,
  removeOverflowSkidFromBuilding,
  clearEmptyOverflowSkidsFromBuilding,
  STORAGE_KEY_MASTER_BASKET_LAYOUT,
  MASTER_BASKET_LAYOUT_UPDATED_EVENT,
  STORAGE_KEY_BUILDING_MAX_CAPACITY_TONS,
  BUILDING_CAPACITY_UPDATED_EVENT,
  getStoredBuildingMaxCapacityTons,
  saveStoredBuildingMaxCapacityTons,
  normalizeBuildingMaxCapacityTons,
  BuildingId,
} from "../data/masterBasketStorage";
import {
  isOverflowRowId,
  formatOverflowSkidId,
  getNextOverflowSkidNumber,
  computeBuildingSpaceMetrics,
  computeAllBuildingsSpaceSummary,
} from "../utils/slitOverflowManager";
import {
  showToast,
  showSuccessAlert,
  showErrorAlert,
  showWarningAlert,
  showConfirmDialog,
} from "../utils/swalUtils";
import { sanitizeWeightKg, type SlitBarcodeRecord, type PickListOrder, type SapMasterItem } from "./SlitFilmManagement";
import {
  subscribeToSlitInbound,
  subscribeToSlitOutbound,
  subscribeToSlitPickLists,
  subscribeToSlitSapMaster,
  subscribeToSlitSpaceConfig,
  saveSlitSpaceConfigToCloud,
  saveInboundRecordToCloud,
  deleteInboundByBatchesFromCloud,
  clearLegacySlitLocalStorage,
} from "../services/slitDataService";

// SAP Fiori design tokens for Space Management view
const FIORI_BTN_BASE =
  "inline-flex min-h-[34px] items-center justify-center gap-[6px] rounded-[4px] border px-[14px] py-[7px] !text-[14px] font-semibold leading-tight whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985] dark:border-[#087eaf] dark:bg-[#087eaf] dark:text-white dark:hover:bg-[#075985] dark:hover:border-[#075985]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_DANGER_GHOST = `${FIORI_BTN_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;
const FIORI_BTN_COMPACT_BASE =
  "inline-flex min-h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 py-1 !text-[13px] font-semibold leading-tight whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:bg-[#075985] hover:border-[#075985]`;
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] dark:hover:border-[#38bdf8]`;
const FIORI_BTN_COMPACT_DANGER = `${FIORI_BTN_COMPACT_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:bg-[#fee2e2] hover:border-[#ef4444] dark:border-[#7f1d1d] dark:bg-[#0d1b33] dark:text-[#fca5a5] dark:hover:bg-[#3b121b] dark:hover:border-[#ef4444]`;
const FIORI_CONTROL_INPUT =
  "h-[36px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#041029] !text-[14px] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-[#087eaf] dark:focus:border-[#38bdf8] focus:outline-none transition-colors";
const FIORI_SEGMENTED_GROUP =
  "inline-flex min-h-[36px] items-stretch rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f5f8fa] dark:bg-[#0c1930] p-[2px] gap-[2px]";

export interface SlitCoilItem {
  batch: string;
  spec: string;
  grade: string;
  weightKg: number;
  inboundDate: string;
  machine: string;
  customerOrder?: string;
}

export interface BasketItem {
  id: string; // e.g. "H-A01"
  basketNo: string; // e.g. "ตะกร้า 01"
  buildingId: "H" | "F" | "E9" | "E10" | "I";
  rowId: string; // e.g. "A", "B", "C", "D", "E"
  status: "available" | "occupied" | "full" | "maintenance";
  maxCapacityKg: number;
  maxCoils: number;
  coils: SlitCoilItem[];
  notes?: string;
  lastUpdated?: string;
}

export interface RowStorage {
  rowId: string; // "A", "B", "C", "D", "E"
  rowNameTh: string; // "แถว A"
  rowNameEn: string; // "Row A"
  descriptionTh?: string;
  baskets: BasketItem[];
}

export interface BuildingSpaceData {
  buildingId: "H" | "F" | "E9" | "E10" | "I";
  buildingNameTh: string;
  buildingNameEn: string;
  subtitleTh: string;
  subtitleEn: string;
  rows: RowStorage[];
}

const STORAGE_KEY_SPACE_DATA = "tmt_wms_space_management_data_v1";

const BUILDING_METADATA: Record<string, { buildingNameTh: string; buildingNameEn: string; subtitleTh: string; subtitleEn: string }> = {
  H: {
    buildingNameTh: "อาคาร H",
    buildingNameEn: "Building H",
    subtitleTh: "ศูนย์จัดเก็บฟิล์มสลิตหลัก และคลังย่อยแปรรูป (Main Slit Film Hub)",
    subtitleEn: "Primary Slit Film Processing & Storage Hub",
  },
  F: {
    buildingNameTh: "อาคาร F",
    buildingNameEn: "Building F",
    subtitleTh: "คลังฟิล์มสลิตเกรดพรีเมียม และงานส่งมอบด่วน (High Grade Warehouse)",
    subtitleEn: "Premium Grade & Fast Dispatch Slit Warehouse",
  },
  E9: {
    buildingNameTh: "อาคาร E9",
    buildingNameEn: "Building E9",
    subtitleTh: "คลังจัดเก็บฟิล์มสลิตเกรดอุตสาหกรรมหนัก (Heavy Industrial Slit Storage)",
    subtitleEn: "Heavy Industrial Slit Storage Zone",
  },
  E10: {
    buildingNameTh: "อาคาร E10",
    buildingNameEn: "Building E10",
    subtitleTh: "โซนจัดเก็บและเตรียมการส่งออกฟิล์มสลิต (Export & Fast Staging Area)",
    subtitleEn: "Export & Fast Staging Slit Warehouse Zone",
  },
  I: {
    buildingNameTh: "อาคาร I",
    buildingNameEn: "Building I",
    subtitleTh: "โซนจัดเก็บฟิล์มสลิตวัตถุดิบรองรับงานแปรรูป (Raw Material Slit Buffer)",
    subtitleEn: "Raw Material Slit Buffer & Processing Storage",
  },
};

function calculateBasketTotalWidthMm(coils: SlitCoilItem[]): number {
  if (!coils || coils.length === 0) return 0;
  let totalMm = 0;
  coils.forEach((c) => {
    const parts = c.spec.split("x");
    const widthStr = parts[1] || parts[0] || "";
    const numMatch = widthStr.match(/[\d.]+/);
    if (numMatch) {
      let val = parseFloat(numMatch[0]);
      if (val < 10) {
        totalMm += val * 1000;
      } else {
        totalMm += val;
      }
    } else {
      totalMm += 150;
    }
  });
  return totalMm;
}

function calculateBasketTotalWidthMeters(coils: SlitCoilItem[]): number {
  return calculateBasketTotalWidthMm(coils) / 1000;
}

function formatShortBasketName(id: string): string {
  if (!id) return "";
  return id;
}

function loadSpaceDataFromInventory(
  records: SlitBarcodeRecord[] = [],
  pickLists: PickListOrder[] = [],
  outboundRecs: SlitBarcodeRecord[] = [],
  externalSapMasterMap?: Map<string, SapMasterItem>,
  statusOverrides: Record<string, { status: string; notes?: string; lastUpdated?: string }> = {}
): BuildingSpaceData[] {
  try {
    // Load SAP master records from Cloud Firestore (passed in via externalSapMasterMap)
    const sapMasterMap = new Map<string, any>();
    if (externalSapMasterMap && externalSapMasterMap.size > 0) {
      externalSapMasterMap.forEach((val, key) => {
        sapMasterMap.set(String(key).trim().toUpperCase(), val);
      });
    }

    // Track batches issued at machine (จ่ายหน้าเครื่อง) along with their latest issue timestamp
    const issuedAtMachineMap = new Map<string, string>();
    if (Array.isArray(pickLists)) {
      pickLists.forEach((pl: any) => {
        (pl.items || []).forEach((item: any) => {
          if (item?.batch && item?.machineIssued === true) {
            const bKey = String(item.batch).trim().toUpperCase();
            const ts = String(item.machineIssuedAt || pl.createdAt || "");
            const prevTs = issuedAtMachineMap.get(bKey) || "";
            if (ts >= prevTs) {
              issuedAtMachineMap.set(bKey, ts);
            }
          }
        });
      });
    }

    if (Array.isArray(outboundRecs)) {
      outboundRecs.forEach((ob: any) => {
        if (!ob?.batch) return;
        const loc = String(ob.location || ob.storageLocation || "").trim().toUpperCase();
        if (
          loc.startsWith("เบิก") ||
          loc.includes("เบิก") ||
          (ob.conditionText && String(ob.conditionText).includes("รับงานหน้าเครื่อง"))
        ) {
          const bKey = String(ob.batch).trim().toUpperCase();
          const ts = String(ob.scanTimestamp || "");
          const prevTs = issuedAtMachineMap.get(bKey) || "";
          if (ts >= prevTs) {
            issuedAtMachineMap.set(bKey, ts);
          }
        }
      });
    }

    const buildingMap: Record<string, Record<string, Record<string, any[]>>> = {
      H: {},
      F: {},
      E9: {},
      E10: {},
      I: {}
    };

    // Load Master Layout once and build an in-memory Set of existing basket IDs to avoid per-record localStorage reads/writes
    let masterLayout = getStoredMasterBasketLayout();
    const existingMasterBasketSet = new Set<string>();
    masterLayout.forEach((b) => {
      b.rows.forEach((r) => {
        r.baskets.forEach((bk) => {
          existingMasterBasketSet.add(`${b.buildingId}::${r.rowId.toUpperCase()}::${bk.id.toUpperCase()}`);
        });
      });
    });
    let masterLayoutModified = false;

    // Deduplicate inbound records by batch (taking the first/latest record per batch)
    const seenBatches = new Set<string>();

    records.forEach((rec: any) => {
      if (!rec || !rec.batch) return;
      const bKey = String(rec.batch).trim().toUpperCase();
      if (!bKey || seenBatches.has(bKey)) return;
      seenBatches.add(bKey);

      const sapMatch = sapMasterMap.get(bKey);

      const isReturnedToWarehouse = Boolean(
        rec.conditionText && String(rec.conditionText).includes("คืนคลัง")
      );

      let rawLoc = String(rec.location || rec.storageLocation || "").trim();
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

      const loc = rawLoc.toUpperCase();

      // Check if this batch was issued at machine (unless returned to warehouse)
      const issuedTs = issuedAtMachineMap.get(bKey);
      const isIssuedAfterInbound =
        issuedTs !== undefined && !isReturnedToWarehouse;

      // Exclude records that have no basket location or have completed จ่ายหน้าเครื่อง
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
        (rec.conditionText && String(rec.conditionText).includes("รับงานหน้าเครื่อง")) ||
        isIssuedAfterInbound
      ) {
        return;
      }

      const { bId, rId, basketId } = parseWarehouseBasketLocation(loc);

      // Auto-register in Master Layout only if not already present in memory
      const masterKey = `${bId}::${rId.toUpperCase()}::${basketId.toUpperCase()}`;
      if (!existingMasterBasketSet.has(masterKey)) {
        existingMasterBasketSet.add(masterKey);
        if (ensureBasketInMasterLayout(bId, rId, basketId)) {
          masterLayoutModified = true;
        }
      }

      if (!buildingMap[bId]) buildingMap[bId] = {};
      if (!buildingMap[bId][rId]) buildingMap[bId][rId] = {};
      if (!buildingMap[bId][rId][basketId]) {
        buildingMap[bId][rId][basketId] = [];
      }

      const certThickness = rec.certThickness || sapMatch?.certThickness;
      const width = rec.width || sapMatch?.width;
      const grade = rec.grade || sapMatch?.grade || "-";
      const weightKg = rec.weightKg || sapMatch?.weightKg || 0;

      buildingMap[bId][rId][basketId].push({
        batch: rec.batch,
        spec: certThickness || width ? `${certThickness || "-"} x ${width || "-"}` : "-",
        grade,
        weightKg,
        inboundDate: rec.scanTimestamp || "-",
        machine: rec.machine || "-",
      });
    });

    if (masterLayoutModified) {
      masterLayout = getStoredMasterBasketLayout();
    }

    // Preserve manual statuses (like maintenance) passed in statusOverrides
    const existingStatusMap: Record<string, { status: string; notes?: string; lastUpdated?: string }> = {
      ...statusOverrides,
    };

    const result: BuildingSpaceData[] = masterLayout.map((masterBuilding) => {
      const bId = masterBuilding.buildingId;
      const rowsObj = buildingMap[bId] || {};

      const rows: RowStorage[] = masterBuilding.rows.map((masterRow) => {
        const basketsObj = rowsObj[masterRow.rowId] || {};

        const baskets: BasketItem[] = masterRow.baskets.map((masterBasket) => {
          const coils = basketsObj[masterBasket.id] || [];
          const totalWidthMm = calculateBasketTotalWidthMm(coils);
          const existingInfo = existingStatusMap[masterBasket.id];
          let status: BasketItem["status"] = "available";
          if (existingInfo && existingInfo.status === "maintenance") {
            status = "maintenance";
          } else if (coils.length === 0) {
            status = "available";
          } else if (totalWidthMm >= 2000) {
            status = "full";
          } else {
            status = "occupied";
          }

          return {
            id: masterBasket.id,
            basketNo: masterBasket.basketNo,
            buildingId: bId,
            rowId: masterRow.rowId,
            status,
            maxCapacityKg: masterBasket.maxCapacityKg || 2500,
            maxCoils: masterBasket.maxCoils || 3,
            coils,
            notes: existingInfo?.notes || masterBasket.notes,
            lastUpdated: coils[0]?.inboundDate || existingInfo?.lastUpdated || ""
          };
        });

        return {
          rowId: masterRow.rowId,
          rowNameTh: masterRow.rowNameTh,
          rowNameEn: masterRow.rowNameEn,
          descriptionTh: masterRow.descriptionTh,
          baskets
        };
      });

      return {
        buildingId: bId,
        buildingNameTh: masterBuilding.buildingNameTh,
        buildingNameEn: masterBuilding.buildingNameEn,
        subtitleTh: masterBuilding.subtitleTh,
        subtitleEn: masterBuilding.subtitleEn,
        rows
      };
    });

    return result;
  } catch (e) {
    console.error("Failed to load space data from inventory stock:", e);
    return [];
  }
}

export interface SpaceManagementViewProps {
  isThai?: boolean;
  inboundList?: SlitBarcodeRecord[];
  outboundList?: SlitBarcodeRecord[];
  pickLists?: PickListOrder[];
  sapMasterMap?: Map<string, SapMasterItem>;
}

export const SpaceManagementView: React.FC<SpaceManagementViewProps> = ({
  isThai: externalIsThai,
  inboundList: propInboundList,
  outboundList: propOutboundList,
  pickLists: propPickLists,
  sapMasterMap: propSapMasterMap,
}) => {
  const { language } = useLanguage();
  const isThai = externalIsThai ?? (language === "th");

  const [cloudInbound, setCloudInbound] = useState<SlitBarcodeRecord[]>(propInboundList || []);
  const [cloudOutbound, setCloudOutbound] = useState<SlitBarcodeRecord[]>(propOutboundList || []);
  const [cloudPickLists, setCloudPickLists] = useState<PickListOrder[]>(propPickLists || []);
  const [cloudSapMasterMap, setCloudSapMasterMap] = useState<Map<string, SapMasterItem>>(
    propSapMasterMap || new Map()
  );
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, { status: string; notes?: string; lastUpdated?: string }>
  >({});
  const [isSpaceConfigLoaded, setIsSpaceConfigLoaded] = useState<boolean>(false);
  const lastSyncedSummaryRef = useRef<string>("");

  useEffect(() => {
    clearLegacySlitLocalStorage();
    const unsubIn =
      propInboundList !== undefined
        ? () => {}
        : subscribeToSlitInbound((records) => setCloudInbound(records));
    const unsubOut =
      propOutboundList !== undefined
        ? () => {}
        : subscribeToSlitOutbound((records) => setCloudOutbound(records));
    const unsubPick =
      propPickLists !== undefined
        ? () => {}
        : subscribeToSlitPickLists((orders) => setCloudPickLists(orders));
    const unsubSap =
      propSapMasterMap !== undefined
        ? () => {}
        : subscribeToSlitSapMaster((items) => {
            const m = new Map<string, SapMasterItem>();
            items.forEach((itm) => {
              if (itm?.batch) m.set(itm.batch.trim().toUpperCase(), itm);
            });
            setCloudSapMasterMap(m);
          });
    const unsubSpaceConfig = subscribeToSlitSpaceConfig((cloudConfig) => {
      setIsSpaceConfigLoaded(true);
      if (!cloudConfig) {
        return;
      }

      if (cloudConfig.summarySnapshot && !lastSyncedSummaryRef.current) {
        lastSyncedSummaryRef.current = JSON.stringify(cloudConfig.summarySnapshot);
      }

      if (cloudConfig.buildingMaxCapacityTons && typeof cloudConfig.buildingMaxCapacityTons === "object") {
        const effectiveCap = saveStoredBuildingMaxCapacityTons(cloudConfig.buildingMaxCapacityTons, {
          skipCloudWrite: true,
          updatedAt: cloudConfig.updatedAt,
        });
        setBuildingMaxCapacityTons((prev) => {
          const isSame =
            prev.H === effectiveCap.H &&
            prev.F === effectiveCap.F &&
            prev.E9 === effectiveCap.E9 &&
            prev.E10 === effectiveCap.E10 &&
            prev.I === effectiveCap.I;
          return isSame ? prev : effectiveCap;
        });
      }

      if (Array.isArray(cloudConfig.masterLayout) && cloudConfig.masterLayout.length > 0) {
        saveStoredMasterBasketLayout(cloudConfig.masterLayout, { skipCloudWrite: true });
      }

      if (cloudConfig.statusOverrides && typeof cloudConfig.statusOverrides === "object") {
        setStatusOverrides((prev) => {
          if (JSON.stringify(prev) === JSON.stringify(cloudConfig.statusOverrides)) return prev;
          return cloudConfig.statusOverrides!;
        });
      }
    });

    const handleCapacitySyncEvent = (e: Event) => {
      const customEvt = e as CustomEvent<Record<BuildingId, number>>;
      const nextCap = customEvt.detail
        ? normalizeBuildingMaxCapacityTons(customEvt.detail)
        : getStoredBuildingMaxCapacityTons();
      setBuildingMaxCapacityTons((prev) => {
        const isSame =
          prev.H === nextCap.H &&
          prev.F === nextCap.F &&
          prev.E9 === nextCap.E9 &&
          prev.E10 === nextCap.E10 &&
          prev.I === nextCap.I;
        return isSame ? prev : nextCap;
      });
    };

    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY_BUILDING_MAX_CAPACITY_TONS) {
        const nextCap = getStoredBuildingMaxCapacityTons();
        setBuildingMaxCapacityTons((prev) => {
          const isSame =
            prev.H === nextCap.H &&
            prev.F === nextCap.F &&
            prev.E9 === nextCap.E9 &&
            prev.E10 === nextCap.E10 &&
            prev.I === nextCap.I;
          return isSame ? prev : nextCap;
        });
      }
    };

    window.addEventListener(BUILDING_CAPACITY_UPDATED_EVENT, handleCapacitySyncEvent);
    window.addEventListener("storage", handleStorageEvent);

    return () => {
      unsubIn();
      unsubOut();
      unsubPick();
      unsubSap();
      unsubSpaceConfig();
      window.removeEventListener(BUILDING_CAPACITY_UPDATED_EVENT, handleCapacitySyncEvent);
      window.removeEventListener("storage", handleStorageEvent);
    };
  }, [
    propInboundList !== undefined,
    propOutboundList !== undefined,
    propPickLists !== undefined,
    propSapMasterMap !== undefined,
  ]);

  const effectiveInbound = propInboundList ?? cloudInbound;
  const effectiveOutbound = propOutboundList ?? cloudOutbound;
  const effectivePickLists = propPickLists ?? cloudPickLists;
  const effectiveSapMasterMap = propSapMasterMap ?? cloudSapMasterMap;

  const [spaceData, setSpaceData] = useState<BuildingSpaceData[]>(() =>
    loadSpaceDataFromInventory(
      effectiveInbound,
      effectivePickLists,
      effectiveOutbound,
      effectiveSapMasterMap,
      statusOverrides
    )
  );

  const [spaceSubView, setSpaceSubView] = useState<"warehouse_baskets" | "machine_staging">("warehouse_baskets");
  const [activeBuildingId, setActiveBuildingId] = useState<"H" | "F" | "E9" | "E10" | "I">("H");
  const [selectedRowId, setSelectedRowId] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedBasket, setSelectedBasket] = useState<BasketItem | null>(null);
  const [isCompactView, setIsCompactView] = useState<boolean>(true);

  // Modals state
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);
  const [isAddBasketModalOpen, setIsAddBasketModalOpen] = useState<boolean>(false);
  const [isAddCoilModalOpen, setIsAddCoilModalOpen] = useState<boolean>(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);

  // New Basket Form
  const [newBasketRowId, setNewBasketRowId] = useState<string>("A");
  const [newBasketNo, setNewBasketNo] = useState<string>("");
  const [newBasketMaxKg, setNewBasketMaxKg] = useState<number>(2500);

  // New Coil Form for Basket
  const [newCoilBatch, setNewCoilBatch] = useState<string>("");
  const [newCoilSpec, setNewCoilSpec] = useState<string>("");
  const [newCoilGrade, setNewCoilGrade] = useState<string>("");
  const [newCoilWeight, setNewCoilWeight] = useState<number>(0);
  const [newCoilMachine, setNewCoilMachine] = useState<string>("SM01");

  // Inline Overflow Skid Quick-Add Bar State (H-OV01, H-OV02...)
  const [isOverflowAddBarOpen, setIsOverflowAddBarOpen] = useState<boolean>(false);
  const [overflowAddMode, setOverflowAddMode] = useState<"batch" | "custom">("batch");
  const [overflowAddCount, setOverflowAddCount] = useState<string>("1");
  const [overflowCustomNo, setOverflowCustomNo] = useState<string>("");
  const [pendingDeleteOverflowId, setPendingDeleteOverflowId] = useState<string | null>(null);
  const [isConfirmClearEmptyOverflow, setIsConfirmClearEmptyOverflow] = useState<boolean>(false);

  useEffect(() => {
    setIsOverflowAddBarOpen(false);
    setPendingDeleteOverflowId(null);
    setIsConfirmClearEmptyOverflow(false);
  }, [activeBuildingId]);

  // Recompute basket contents directly from live Cloud Firestore data
  useEffect(() => {
    const syncData = () => {
      const liveData = loadSpaceDataFromInventory(
        effectiveInbound,
        effectivePickLists,
        effectiveOutbound,
        effectiveSapMasterMap,
        statusOverrides
      );
      setSpaceData((prev) => {
        if (JSON.stringify(prev) === JSON.stringify(liveData)) {
          return prev;
        }
        return liveData;
      });
    };

    syncData();
    window.addEventListener(MACHINE_STAGING_UPDATED_EVENT, syncData);
    window.addEventListener(MASTER_BASKET_LAYOUT_UPDATED_EVENT, syncData);

    return () => {
      window.removeEventListener(MACHINE_STAGING_UPDATED_EVENT, syncData);
      window.removeEventListener(MASTER_BASKET_LAYOUT_UPDATED_EVENT, syncData);
    };
  }, [effectiveInbound, effectivePickLists, effectiveOutbound, effectiveSapMasterMap, statusOverrides]);

  // Keep selectedBasket modal in sync when coils are cut/removed upon จ่ายหน้าเครื่อง
  useEffect(() => {
    if (!selectedBasket) return;
    let foundBasket: BasketItem | null = null;
    for (const b of spaceData) {
      for (const r of b.rows) {
        const match = r.baskets.find((bk) => bk.id === selectedBasket.id);
        if (match) {
          foundBasket = match;
          break;
        }
      }
      if (foundBasket) break;
    }
    if (foundBasket) {
      setSelectedBasket((prev) => {
        if (!prev || JSON.stringify(prev) === JSON.stringify(foundBasket)) return prev;
        return foundBasket;
      });
    } else if (selectedBasket.coils.length > 0) {
      setSelectedBasket((prev) =>
        prev
          ? {
              ...prev,
              coils: [],
              status: prev.status === "maintenance" ? "maintenance" : "available",
            }
          : null
      );
    }
  }, [spaceData]);

  // Building Max Storage Capacity (Tons) - User configurable per building & persisted in Cloud Firestore + LocalStorage
  const [buildingMaxCapacityTons, setBuildingMaxCapacityTons] = useState<Record<"H" | "F" | "E9" | "E10" | "I", number>>(
    () => getStoredBuildingMaxCapacityTons()
  );

  const [editingCapacityBuildingId, setEditingCapacityBuildingId] = useState<"H" | "F" | "E9" | "E10" | "I" | null>(null);
  const [editingCapacityValue, setEditingCapacityValue] = useState<string>("");

  const handleSaveBuildingCapacity = (buildingId: "H" | "F" | "E9" | "E10" | "I") => {
    const parsed = parseFloat(editingCapacityValue.replace(/,/g, "").trim());
    if (isNaN(parsed) || parsed < 0) {
      showWarningAlert(
        "ค่าความจุไม่ถูกต้อง",
        "กรุณาระบุพื้นที่จัดเก็บอาคารเป็นตัวเลขที่มากกว่าหรือเท่ากับ 0 ตัน"
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const updated = normalizeBuildingMaxCapacityTons({
      ...buildingMaxCapacityTons,
      [buildingId]: parsed,
    });
    setBuildingMaxCapacityTons(updated);
    saveStoredBuildingMaxCapacityTons(updated, { skipCloudWrite: true, updatedAt: nowIso });

    // Compute updated building summaries and combined summary snapshot immediately for atomic Cloud Firestore sync
    const updatedBuildingSummaries = spaceData.map((b) => {
      const metrics = computeBuildingSpaceMetrics(b.rows, updated[b.buildingId] ?? 8000);
      return {
        buildingId: b.buildingId,
        buildingNameTh: b.buildingNameTh,
        percent: metrics.percent,
        totalBaskets: metrics.totalBaskets,
        usedBaskets: metrics.usedBaskets,
        totalCoils: metrics.totalCoils,
        maxCapacityTons: metrics.maxCapacityTons,
        usedSpaceTons: metrics.usedSpaceTons,
        remainingSpaceTons: metrics.remainingSpaceTons,
        spaceUsagePercent: metrics.spaceUsagePercent,
      };
    });

    const combinedMetrics = computeAllBuildingsSpaceSummary(
      spaceData.map((b) => computeBuildingSpaceMetrics(b.rows, updated[b.buildingId] ?? 8000))
    );

    const summarySnapshot = {
      totalMaxCapacityTons: combinedMetrics.totalMaxCapacityTons,
      totalUsedSpaceTons: combinedMetrics.totalUsedSpaceTons,
      totalRemainingSpaceTons: combinedMetrics.totalRemainingSpaceTons,
      totalBaskets: combinedMetrics.totalBaskets,
      totalUsedBaskets: combinedMetrics.totalUsedBaskets,
      totalCoils: combinedMetrics.totalCoils,
      basketPercent: combinedMetrics.basketPercent,
      spacePercent: combinedMetrics.spacePercent,
      buildings: updatedBuildingSummaries,
    };
    lastSyncedSummaryRef.current = JSON.stringify(summarySnapshot);

    saveSlitSpaceConfigToCloud({
      buildingMaxCapacityTons: updated,
      summarySnapshot,
    }).catch(console.error);

    setEditingCapacityBuildingId(null);
    showSuccessAlert(
      "บันทึกพื้นที่จัดเก็บอาคารสำเร็จ",
      `กำหนดความจุสูงสุด อาคาร ${buildingId} = ${parsed.toLocaleString()} ตัน เรียบร้อยแล้ว`
    );
  };

  // Current Active Building Data
  const currentBuilding = useMemo(() => {
    return spaceData.find((b) => b.buildingId === activeBuildingId) || spaceData[0];
  }, [spaceData, activeBuildingId]);

  // Overall Statistics for Current Building (Standard Baskets separated from Overflow Skids)
  const buildingStats = useMemo(() => {
    let totalBaskets = 0;
    let availableBaskets = 0;
    let occupiedBaskets = 0;
    let fullBaskets = 0;
    let maintenanceBaskets = 0;
    let totalWeightKg = 0;
    let maxWeightCapacityKg = 0;
    let totalCoilCount = 0;

    currentBuilding.rows.forEach((row) => {
      const isOv = isOverflowRowId(row.rowId);
      row.baskets.forEach((basket) => {
        const currentBasketWeight = basket.coils.reduce((sum, c) => sum + c.weightKg, 0);
        totalWeightKg += currentBasketWeight;
        totalCoilCount += basket.coils.length;

        if (!isOv) {
          totalBaskets++;
          maxWeightCapacityKg += basket.maxCapacityKg;
          if (basket.status === "available") availableBaskets++;
          else if (basket.status === "occupied") occupiedBaskets++;
          else if (basket.status === "full") fullBaskets++;
          else if (basket.status === "maintenance") maintenanceBaskets++;
        }
      });
    });

    const occupancyRatePercent = totalBaskets > 0
      ? Math.round(((occupiedBaskets + fullBaskets) / totalBaskets) * 100)
      : 0;

    return {
      totalBaskets,
      availableBaskets,
      occupiedBaskets,
      fullBaskets,
      maintenanceBaskets,
      totalWeightKg,
      maxWeightCapacityKg,
      totalCoilCount,
      occupancyRatePercent
    };
  }, [currentBuilding]);

  // Building Summaries for Tab Badges & Building Space Cards (separating Standard vs Overflow)
  const buildingTabSummaries = useMemo(() => {
    return spaceData.map((b) => {
      const maxCapacityTons = buildingMaxCapacityTons[b.buildingId] ?? 8000;
      const metrics = computeBuildingSpaceMetrics(b.rows, maxCapacityTons);
      let totalMeters = 0;
      b.rows.forEach((r) => {
        r.baskets.forEach((bk) => {
          totalMeters += calculateBasketTotalWidthMeters(bk.coils);
        });
      });

      return {
        buildingId: b.buildingId,
        buildingNameTh: b.buildingNameTh,
        totalMeters,
        ...metrics,
      };
    });
  }, [spaceData, buildingMaxCapacityTons]);

  // Summary across ALL storage areas combined (H, F, E9, E10, I) including Overflow Totals
  const allStorageAreasSummary = useMemo(() => {
    const combined = computeAllBuildingsSpaceSummary(buildingTabSummaries);
    const totalMeters = buildingTabSummaries.reduce((sum, b) => sum + b.totalMeters, 0);
    return {
      ...combined,
      totalMeters,
    };
  }, [buildingTabSummaries]);

  // Calculate current SAP stock weight (tons) matching "Stock คงคลัง" SAP uploaded records (excluding dispatched batches)
  const sapCurrentStockSummary = useMemo(() => {
    const dispatchedBatchSet = new Set<string>();

    effectiveInbound.forEach((r) => {
      if (!r?.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      const loc = (r.location || "").trim();
      const upperLoc = loc.toUpperCase();
      if (loc.includes("เบิก") || loc.startsWith("เบิก") || ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc)) {
        dispatchedBatchSet.add(bKey);
      }
    });

    effectiveOutbound.forEach((r) => {
      if (!r?.batch) return;
      const bKey = r.batch.trim().toUpperCase();
      const isTempEmergency = Boolean((r.isTemporaryOrder || r.orderNo?.startsWith("TEMP-")) && !r.matchedOrderNo);
      const loc = (r.location || "").trim();
      const upperLoc = loc.toUpperCase();
      if (loc.includes("เบิก") || loc.startsWith("เบิก") || ["CF", "ML", "ZF", "เบิกTM01"].includes(upperLoc)) {
        if (!isTempEmergency) {
          dispatchedBatchSet.add(bKey);
        }
      }
    });

    effectivePickLists.forEach((pl) => {
      const isPlTemp = Boolean((pl.isTemporary || pl.orderNo?.startsWith("TEMP-")) && !pl.matchedOrderNo && !pl.operatorDismissed);
      (pl.items || []).forEach((item) => {
        if (!item?.batch) return;
        const bKey = item.batch.trim().toUpperCase();
        if (item.machineIssued && !isPlTemp) {
          dispatchedBatchSet.add(bKey);
        }
      });
    });

    let totalWeightKg = 0;
    let itemCount = 0;

    effectiveSapMasterMap.forEach((sapItem, batchKey) => {
      const cleanKey = String(batchKey || sapItem?.batch || "").trim().toUpperCase();
      if (!cleanKey || dispatchedBatchSet.has(cleanKey)) return;
      const safeWeightKg = sanitizeWeightKg(sapItem?.weightKg, sapItem?.unrestricted);
      if (safeWeightKg <= 0) return;
      totalWeightKg += safeWeightKg;
      itemCount += 1;
    });

    const totalTons = Number((totalWeightKg / 1000).toFixed(3));
    const capacityPercent =
      allStorageAreasSummary.totalMaxCapacityTons > 0
        ? Math.round((totalTons / allStorageAreasSummary.totalMaxCapacityTons) * 100)
        : 0;

    return {
      totalWeightKg,
      totalTons,
      itemCount,
      capacityPercent,
    };
  }, [
    effectiveInbound,
    effectiveOutbound,
    effectivePickLists,
    effectiveSapMasterMap,
    allStorageAreasSummary.totalMaxCapacityTons,
  ]);

  // Keep lastSyncedSummaryRef updated locally without triggering automatic Firestore writes on every view
  useEffect(() => {
    if (!isSpaceConfigLoaded) return;
    lastSyncedSummaryRef.current = JSON.stringify({
      ...allStorageAreasSummary,
      buildings: buildingTabSummaries,
    });
  }, [isSpaceConfigLoaded, allStorageAreasSummary, buildingTabSummaries]);

  const hasInventoryStock = useMemo(() => {
    return spaceData.some((b) => b.rows.some((r) => r.baskets.length > 0));
  }, [spaceData]);

  // Current Building's Overflow Row & Filtered Overflow Skids (H-OV01, H-OV02...)
  const currentOverflowRow = useMemo(() => {
    return currentBuilding.rows.find((r) => isOverflowRowId(r.rowId)) || null;
  }, [currentBuilding]);

  const currentOverflowSkids = useMemo(() => {
    return currentOverflowRow?.baskets || [];
  }, [currentOverflowRow]);

  const nextOverflowSkidId = useMemo(() => {
    const nextNum = getNextOverflowSkidNumber(currentOverflowSkids.map((s) => s.id));
    return formatOverflowSkidId(activeBuildingId, nextNum);
  }, [activeBuildingId, currentOverflowSkids]);

  const filteredOverflowSkids = useMemo(() => {
    return currentOverflowSkids.filter((skid) => {
      if (selectedStatus !== "all" && skid.status !== selectedStatus) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const matchId = skid.id.toLowerCase().includes(query);
        const matchNo = skid.basketNo.toLowerCase().includes(query);
        const matchNotes = (skid.notes || "").toLowerCase().includes(query);
        const matchCoils = skid.coils.some(
          (c) =>
            c.batch.toLowerCase().includes(query) ||
            c.spec.toLowerCase().includes(query) ||
            c.grade.toLowerCase().includes(query) ||
            (c.customerOrder || "").toLowerCase().includes(query)
        );
        return matchId || matchNo || matchNotes || matchCoils;
      }
      return true;
    });
  }, [currentOverflowSkids, selectedStatus, searchQuery]);

  const currentOverflowStats = useMemo(() => {
    const total = currentOverflowSkids.length;
    const used = currentOverflowSkids.filter(
      (s) => s.status === "occupied" || s.status === "full" || s.coils.length > 0
    ).length;
    const empty = total - used;
    const totalCoils = currentOverflowSkids.reduce((acc, s) => acc + s.coils.length, 0);
    const totalKg = currentOverflowSkids.reduce(
      (acc, s) => acc + s.coils.reduce((sum, c) => sum + (Number(c.weightKg) || 0), 0),
      0
    );
    return {
      total,
      used,
      empty,
      totalCoils,
      totalKg,
      totalTons: Number((totalKg / 1000).toFixed(3)),
    };
  }, [currentOverflowSkids]);

  // Filtered Standard Rows and Baskets (OV Overflow Zone is rendered in its own dedicated panel)
  const filteredRows = useMemo(() => {
    return currentBuilding.rows
      .filter((row) => !isOverflowRowId(row.rowId))
      .filter((row) => selectedRowId === "all" || row.rowId === selectedRowId)
      .map((row) => {
        const filteredBaskets = row.baskets.filter((basket) => {
          // Status Filter
          if (selectedStatus !== "all" && basket.status !== selectedStatus) return false;

          // Search Query
          if (searchQuery.trim()) {
            const query = searchQuery.trim().toLowerCase();
            const matchId = basket.id.toLowerCase().includes(query);
            const matchNo = basket.basketNo.toLowerCase().includes(query);
            const matchNotes = (basket.notes || "").toLowerCase().includes(query);
            const matchCoils = basket.coils.some((c) =>
              c.batch.toLowerCase().includes(query) ||
              c.spec.toLowerCase().includes(query) ||
              c.grade.toLowerCase().includes(query) ||
              (c.customerOrder || "").toLowerCase().includes(query)
            );
            return matchId || matchNo || matchNotes || matchCoils;
          }
          return true;
        });

        return {
          ...row,
          baskets: filteredBaskets
        };
      })
      .filter((row) => row.baskets.length > 0 || (selectedRowId !== "all" && searchQuery === ""));
  }, [currentBuilding, selectedRowId, selectedStatus, searchQuery]);

  // Refresh live spaceData helper after mutating masterLayout
  const refreshSpaceDataFromMaster = () => {
    setSpaceData(
      loadSpaceDataFromInventory(
        effectiveInbound,
        effectivePickLists,
        effectiveOutbound,
        effectiveSapMasterMap,
        statusOverrides
      )
    );
  };

  // Handler: Quick-Add 1 Sequential Overflow Skid (e.g. H-OV01)
  const handleQuickAddOverflowSkid = () => {
    const added = addOverflowSkidToBuilding(activeBuildingId, { count: 1 });
    if (added.length > 0) {
      saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
      refreshSpaceDataFromMaster();
      setPendingDeleteOverflowId(null);
      setIsConfirmClearEmptyOverflow(false);
      showToast(`เพิ่มแคร่เสริม ${added[0].id} เรียบร้อยแล้ว`, "success");
    }
  };

  // Handler: Add Multiple or Custom-Numbered Overflow Skids
  const handleSubmitOverflowAddBar = (e: React.FormEvent) => {
    e.preventDefault();
    if (overflowAddMode === "custom") {
      const cleanNo = overflowCustomNo.replace(/[^0-9]/g, "").trim();
      if (!cleanNo) {
        showToast("กรุณาระบุเลขแคร่เสริม เช่น 01, 05", "warning");
        return;
      }
      const targetId = formatOverflowSkidId(activeBuildingId, cleanNo);
      const exists = currentOverflowSkids.some(
        (s) => s.id.toUpperCase() === targetId.toUpperCase()
      );
      if (exists) {
        showToast(`มีแคร่เสริม ${targetId} อยู่ในระบบแล้ว`, "warning");
        return;
      }
      const added = addOverflowSkidToBuilding(activeBuildingId, { skidNo: cleanNo });
      if (added.length > 0) {
        saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
        refreshSpaceDataFromMaster();
        setOverflowCustomNo("");
        setIsOverflowAddBarOpen(false);
        showToast(`เพิ่มแคร่เสริม ${added[0].id} เรียบร้อยแล้ว`, "success");
      }
    } else {
      const count = Math.max(1, Math.min(20, parseInt(overflowAddCount, 10) || 1));
      const added = addOverflowSkidToBuilding(activeBuildingId, { count });
      if (added.length > 0) {
        saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
        refreshSpaceDataFromMaster();
        setOverflowAddCount("1");
        setIsOverflowAddBarOpen(false);
        const label =
          added.length === 1
            ? `เพิ่มแคร่เสริม ${added[0].id} เรียบร้อยแล้ว`
            : `เพิ่มแคร่เสริม ${added.length} ตัว (${added[0].id} – ${added[added.length - 1].id}) เรียบร้อยแล้ว`;
        showToast(label, "success");
      }
    }
  };

  // Handler: Confirm Delete Single Empty Overflow Skid
  const handleConfirmDeleteOverflowSkid = (skidId: string) => {
    const skid = currentOverflowSkids.find((s) => s.id.toUpperCase() === skidId.toUpperCase());
    if (skid && skid.coils.length > 0) {
      showToast(`แคร่เสริม ${skidId} ยังมีสินค้าอยู่ ${skid.coils.length} แถบ กรุณานำออกก่อนลบ`, "warning");
      setPendingDeleteOverflowId(null);
      return;
    }
    const removed = removeOverflowSkidFromBuilding(activeBuildingId, skidId);
    if (removed) {
      saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
      refreshSpaceDataFromMaster();
      if (selectedBasket?.id.toUpperCase() === skidId.toUpperCase()) {
        setIsDetailModalOpen(false);
        setSelectedBasket(null);
      }
      showToast(`เก็บ/ลบแคร่เสริม ${skidId} เรียบร้อยแล้ว`, "success");
    }
    setPendingDeleteOverflowId(null);
  };

  // Handler: Clear All Empty Overflow Skids in Current Building
  const handleClearEmptyOverflowSkids = () => {
    const occupiedSet = new Set(
      currentOverflowSkids.filter((s) => s.coils.length > 0).map((s) => s.id.toUpperCase())
    );
    const removedCount = clearEmptyOverflowSkidsFromBuilding(activeBuildingId, occupiedSet);
    if (removedCount > 0) {
      saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
      refreshSpaceDataFromMaster();
      showToast(
        `เก็บแคร่เสริมว่างออกจาก ${currentBuilding.buildingNameTh} จำนวน ${removedCount} ตัวเรียบร้อย`,
        "success"
      );
    }
    setIsConfirmClearEmptyOverflow(false);
  };

  // Handler: Change Basket Status
  const handleUpdateBasketStatus = (basketId: string, newStatus: "available" | "occupied" | "full" | "maintenance") => {
    const nowStr = new Date().toISOString().replace("T", " ").slice(0, 16);
    setStatusOverrides((prev) => {
      const next = {
        ...prev,
        [basketId]: {
          status: newStatus,
          notes: prev[basketId]?.notes,
          lastUpdated: nowStr,
        },
      };
      saveSlitSpaceConfigToCloud({ statusOverrides: next }).catch(console.error);
      return next;
    });
    setSpaceData((prev) =>
      prev.map((b) => {
        if (b.buildingId !== activeBuildingId) return b;
        return {
          ...b,
          rows: b.rows.map((r) => ({
            ...r,
            baskets: r.baskets.map((bk) => {
              if (bk.id === basketId) {
                const updated = {
                  ...bk,
                  status: newStatus,
                  lastUpdated: nowStr
                };
                if (selectedBasket?.id === basketId) setSelectedBasket(updated);
                return updated;
              }
              return bk;
            })
          }))
        };
      })
    );

    const statusLabels: Record<string, string> = {
      available: "ว่าง (พร้อมใช้งาน)",
      occupied: "มีสินค้า (ใช้งาน)",
      full: "เต็ม",
      maintenance: "ปิดซ่อมบำรุง",
    };
    showToast(`อัปเดตสถานะตะกร้า ${basketId} เป็น "${statusLabels[newStatus] || newStatus}" เรียบร้อย`, "success");
  };

  // Handler: Remove Coil from Basket
  const handleRemoveCoilFromBasket = (basketId: string, batchNo: string) => {
    Swal.fire({
      title: "ยืนยันนำฟิล์มสลิตออกจากตะกร้า?",
      text: `ต้องการเบิกนำแถบเหล็กสลิต Batch ${batchNo} ออกจากตะกร้า ${basketId} ใช่หรือไม่?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: "ยืนยันการนำออก",
      cancelButtonText: "ยกเลิก"
    }).then((result) => {
      if (result.isConfirmed) {
        deleteInboundByBatchesFromCloud([batchNo]).catch(console.error);
        setSpaceData((prev) =>
          prev.map((b) => {
            if (b.buildingId !== activeBuildingId) return b;
            return {
              ...b,
              rows: b.rows.map((r) => ({
                ...r,
                baskets: r.baskets.map((bk) => {
                  if (bk.id === basketId) {
                    const remainingCoils = bk.coils.filter((c) => c.batch !== batchNo);
                    const remainingWidthMm = calculateBasketTotalWidthMm(remainingCoils);
                    let newStatus: BasketItem["status"] =
                      remainingCoils.length === 0
                        ? "available"
                        : remainingWidthMm >= 2000
                        ? "full"
                        : "occupied";
                    if (bk.status === "maintenance") newStatus = "maintenance";

                    const updated = {
                      ...bk,
                      coils: remainingCoils,
                      status: newStatus,
                      lastUpdated: new Date().toISOString().replace("T", " ").slice(0, 16)
                    };
                    if (selectedBasket?.id === basketId) setSelectedBasket(updated);
                    return updated;
                  }
                  return bk;
                })
              }))
            };
          })
        );

        Swal.fire({
          icon: "success",
          title: "นำฟิล์มสลิตออกสำเร็จ",
          timer: 1400,
          showConfirmButton: false,
          toast: true,
          position: "top-end"
        });
      }
    });
  };

  // Handler: Add Coil to Basket
  const handleAddCoilToBasket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBasket) return;
    if (!newCoilBatch.trim()) {
      Swal.fire({ icon: "error", title: "กรุณาระบุ Batch Number", text: "โปรดป้อนรหัสบาร์โค้ด Batch ของฟิล์มสลิต" });
      return;
    }

    const nowStr = new Date().toISOString().replace("T", " ").slice(0, 16);
    const newCoil: SlitCoilItem = {
      batch: newCoilBatch.trim().toUpperCase(),
      spec: newCoilSpec,
      grade: newCoilGrade,
      weightKg: Number(newCoilWeight) || 900,
      inboundDate: nowStr,
      machine: newCoilMachine
    };

    const currentWidthMm = calculateBasketTotalWidthMm(selectedBasket.coils);
    const projectedWidthMm = calculateBasketTotalWidthMm([...selectedBasket.coils, newCoil]);

    if (projectedWidthMm > 2000) {
      Swal.fire({
        icon: "warning",
        title: "หน้ากว้างสะสมรวมเกิน 2.00 เมตร!",
        text: `ไม่สามารถเพิ่ม Batch ${newCoil.batch} ลงตะกร้า ${selectedBasket.id} ได้ เนื่องจากหน้ากว้างสะสมรวม (${(projectedWidthMm / 1000).toFixed(2)} ม. จากเดิม ${(currentWidthMm / 1000).toFixed(2)} ม.) เกินพิกัด 2.00 เมตร`,
        confirmButtonColor: "#e11d48",
        confirmButtonText: "รับทราบ"
      });
      return;
    }

    const specParts = (newCoilSpec || "").split("x");
    const certThickness = specParts[0]?.trim() || "-";
    const widthVal = specParts[1]?.trim() || "-";
    saveInboundRecordToCloud({
      id: `IN-${newCoil.batch}-${Date.now()}`,
      mode: "inbound",
      scanTimestamp: nowStr,
      batch: newCoil.batch,
      machine: newCoilMachine || "SM01",
      location: selectedBasket.id,
      storageLocation: selectedBasket.id,
      weightKg: newCoil.weightKg,
      unrestricted: `${newCoil.weightKg.toLocaleString()} kg`,
      certThickness,
      width: widthVal,
      grade: newCoilGrade || "-",
      hasSapData: false,
      conditionText: "รับเข้าคลังเรียบร้อย",
    }).catch(console.error);

    setSpaceData((prev) =>
      prev.map((b) => {
        if (b.buildingId !== activeBuildingId) return b;
        return {
          ...b,
          rows: b.rows.map((r) => ({
            ...r,
            baskets: r.baskets.map((bk) => {
              if (bk.id === selectedBasket.id) {
                const updatedCoils = [...bk.coils, newCoil];
                const totalWidthMm = calculateBasketTotalWidthMm(updatedCoils);
                let newStatus: BasketItem["status"] = totalWidthMm >= 2000 ? "full" : "occupied";
                if (bk.status === "maintenance") newStatus = "maintenance";

                const updated = {
                  ...bk,
                  coils: updatedCoils,
                  status: newStatus,
                  lastUpdated: nowStr
                };
                setSelectedBasket(updated);
                return updated;
              }
              return bk;
            })
          }))
        };
      })
    );

    setIsAddCoilModalOpen(false);
    setNewCoilBatch("");
    Swal.fire({
      icon: "success",
      title: "บรรจุฟิล์มสลิตลงตะกร้าสำเร็จ",
      text: `เพิ่ม Batch ${newCoil.batch} ลงในตะกร้า ${selectedBasket.id} แล้ว`,
      timer: 1600,
      showConfirmButton: false,
      toast: true,
      position: "top-end"
    });
  };

  // Handler: Add New Row to Current Building (Requirement 1)
  const handleAddNewRow = async () => {
    const dark = document.documentElement.classList.contains("dark");
    const { value: formValues } = await Swal.fire({
      title: `เพิ่มแถวใหม่ใน ${currentBuilding.buildingNameTh}`,
      background: dark ? "#0f172a" : "#ffffff",
      color: dark ? "#f8fafc" : "#0f172a",
      html: `
        <div class="text-left space-y-3 p-1 font-sans">
          <div>
            <label class="block text-xs font-bold ${dark ? "text-slate-300" : "text-slate-700"} mb-1">รหัสแถว (เช่น E, F, G หรือ AA):</label>
            <input id="swal-row-id" class="w-full p-2 border ${dark ? "border-slate-700 bg-slate-800 text-white" : "border-slate-300 bg-white text-slate-800"} rounded-lg text-sm uppercase font-mono font-bold focus:outline-none focus:ring-2 focus:ring-cyan-500" placeholder="E" maxlength="4" />
          </div>
          <div>
            <label class="block text-xs font-bold ${dark ? "text-slate-300" : "text-slate-700"} mb-1">จำนวนตะกร้าตั้งต้นในแถวนี้ (ค่าเริ่มต้น 10 ตะกร้า):</label>
            <input id="swal-basket-count" type="number" min="1" max="50" value="10" class="w-full p-2 border ${dark ? "border-slate-700 bg-slate-800 text-white" : "border-slate-300 bg-white text-slate-800"} rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-cyan-500" />
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: "สร้างแถวใหม่",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#0284c7",
      cancelButtonColor: "#64748b",
      preConfirm: () => {
        const rowIdInput = document.getElementById("swal-row-id") as HTMLInputElement;
        const countInput = document.getElementById("swal-basket-count") as HTMLInputElement;
        const rowId = rowIdInput?.value?.trim().toUpperCase();
        const basketCount = parseInt(countInput?.value || "10", 10);
        if (!rowId) {
          Swal.showValidationMessage("กรุณาระบุรหัสแถว");
          return false;
        }
        if (isOverflowRowId(rowId)) {
          Swal.showValidationMessage("รหัส OV สงวนไว้สำหรับโซนแคร่เสริม — กรุณากดปุ่ม '+ เพิ่มแคร่เสริม' ด้านบนแทน");
          return false;
        }
        return { rowId, basketCount: isNaN(basketCount) || basketCount <= 0 ? 10 : basketCount };
      }
    });

    if (formValues) {
      const ok = addNewRowToBuilding(activeBuildingId, formValues.rowId, formValues.basketCount);
      if (!ok) {
        showErrorAlert(
          "ไม่สามารถเพิ่มแถวได้",
          `แถว ${formValues.rowId} มีอยู่แล้วใน ${currentBuilding.buildingNameTh}`
        );
        return;
      }
      saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
      setSpaceData(
        loadSpaceDataFromInventory(
          effectiveInbound,
          effectivePickLists,
          effectiveOutbound,
          effectiveSapMasterMap,
          statusOverrides
        )
      );
      showSuccessAlert(
        "เพิ่มแถวใหม่สำเร็จ",
        `สร้างแถว ${formValues.rowId} พร้อมตะกร้า ${formValues.basketCount} ใบ ใน ${currentBuilding.buildingNameTh} เรียบร้อยแล้ว`
      );
    }
  };

  // Handler: Add Basket to Row
  const handleAddBasketToRow = (rowId: string) => {
    const newBasket = addBasketToRow(activeBuildingId, rowId);
    if (newBasket) {
      saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
      setSpaceData(
        loadSpaceDataFromInventory(
          effectiveInbound,
          effectivePickLists,
          effectiveOutbound,
          effectiveSapMasterMap,
          statusOverrides
        )
      );
      showToast(`เพิ่มตะกร้า ${newBasket.id} ในแถว ${rowId} เรียบร้อย`, "success");
    }
  };

  // Handler: Delete Row from Current Building
  const handleDeleteRow = async (rowId: string, rowNameTh: string, coilCount: number) => {
    if (coilCount > 0) {
      showErrorAlert(
        "ไม่สามารถลบแถวได้",
        `แถว ${rowNameTh} (รหัส ${rowId}) ยังมีสินค้าจัดเก็บอยู่จำนวน ${coilCount} แถบ กรุณาย้ายหรือนำสินค้าออกก่อนทำการลบ`
      );
      return;
    }

    const confirmed = await showConfirmDialog({
      title: `ยืนยันลบแถว ${rowNameTh}?`,
      text: `ต้องการลบแถว ${rowNameTh} (รหัส ${rowId}) และตะกร้าทั้งหมดในแถวนี้ออกจาก ${currentBuilding.buildingNameTh} ใช่หรือไม่?`,
      confirmButtonText: "ยืนยันการลบแถว",
      isDestructive: true,
    });

    if (confirmed) {
      const ok = removeRowFromBuilding(activeBuildingId, rowId);
      if (!ok) {
        showErrorAlert("ไม่สามารถลบแถวได้", "ไม่พบข้อมูลแถวในระบบ หรือแถวยังมีสินค้าอยู่");
        return;
      }
      saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
      setSpaceData(
        loadSpaceDataFromInventory(
          effectiveInbound,
          effectivePickLists,
          effectiveOutbound,
          effectiveSapMasterMap,
          statusOverrides
        )
      );
      showToast(`ลบแถว ${rowNameTh} ออกจาก ${currentBuilding.buildingNameTh} เรียบร้อย`, "success");
    }
  };

  // Handler: Delete Empty Basket from Row
  const handleDeleteEmptyBasket = async (basketId: string, rowId: string) => {
    if (selectedBasket && selectedBasket.coils.length > 0) {
      showErrorAlert(
        "ไม่สามารถลบตะกร้าได้",
        "ตะกร้านี้ยังมีสินค้าบรรจุอยู่ กรุณานำสินค้าออกก่อนทำการลบ"
      );
      return;
    }

    const confirmed = await showConfirmDialog({
      title: "ยืนยันลบตะกร้า?",
      text: `ต้องการลบตะกร้า ${basketId} ออกจากแถว ${rowId} ใช่หรือไม่?`,
      confirmButtonText: "ยืนยันการลบ",
      isDestructive: true,
    });

    if (confirmed) {
      if (isOverflowRowId(rowId)) {
        removeOverflowSkidFromBuilding(activeBuildingId, basketId);
      } else {
        removeBasketFromRow(activeBuildingId, rowId, basketId);
      }
      saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
      setIsDetailModalOpen(false);
      setSelectedBasket(null);
      setSpaceData(
        loadSpaceDataFromInventory(
          effectiveInbound,
          effectivePickLists,
          effectiveOutbound,
          effectiveSapMasterMap,
          statusOverrides
        )
      );
      showToast(
        isOverflowRowId(rowId)
          ? `เก็บ/ลบแคร่เสริม ${basketId} เรียบร้อยแล้ว`
          : `ลบตะกร้า ${basketId} เรียบร้อยแล้ว`,
        "success"
      );
    }
  };

  // Handler: Add New Basket to Current Building
  const handleCreateNewBasket = (e: React.FormEvent) => {
    e.preventDefault();
    const basketNumberClean = newBasketNo.trim().padStart(2, "0");
    const newBasketId = `${activeBuildingId}-${newBasketRowId}${basketNumberClean}`;

    // Check if ID exists
    let exists = false;
    currentBuilding.rows.forEach((r) => {
      r.baskets.forEach((bk) => {
        if (bk.id.toLowerCase() === newBasketId.toLowerCase()) exists = true;
      });
    });

    if (exists) {
      showErrorAlert("รหัสตะกร้าซ้ำ", `ตะกร้า ${newBasketId} มีอยู่แล้วในระบบ`);
      return;
    }

    ensureBasketInMasterLayout(activeBuildingId, newBasketRowId, newBasketId);
    saveSlitSpaceConfigToCloud({ masterLayout: getStoredMasterBasketLayout() }).catch(console.error);
    setSpaceData(
      loadSpaceDataFromInventory(
        effectiveInbound,
        effectivePickLists,
        effectiveOutbound,
        effectiveSapMasterMap,
        statusOverrides
      )
    );

    setIsAddBasketModalOpen(false);
    setNewBasketNo("");
    showToast(`เพิ่มตะกร้า ${newBasketId} ในแถว ${newBasketRowId} เรียบร้อย`, "success");
  };

  // Helper: Status badge color & width-based calculation
  const getStatusBadge = (status: BasketItem["status"], coils: SlitCoilItem[] = []) => {
    if (status === "maintenance") {
      return {
        label: "ปิดซ่อมบำรุง",
        bg: "bg-rose-500/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/30",
        dot: "bg-rose-500"
      };
    }

    const totalWidthMm = calculateBasketTotalWidthMm(coils);

    if (coils.length === 0) {
      return {
        label: "ว่าง",
        bg: "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
        dot: "bg-emerald-500"
      };
    } else if (totalWidthMm >= 2000) {
      return {
        label: "เต็ม",
        bg: "bg-rose-500/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/30",
        dot: "bg-rose-500"
      };
    } else {
      return {
        label: "ใช้งาน",
        bg: "bg-amber-500/15 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/30",
        dot: "bg-amber-500"
      };
    }
  };

  return (
    <div className="w-full space-y-2.5 sm:space-y-6 pb-12 text-slate-800 dark:text-slate-100">
      {/* High-level Space Sub-View Switcher (SAP Fiori Segmented Control) */}
      <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-stretch gap-[2px] p-[2px] bg-[#f5f8fa] dark:bg-[#0c1930] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f]">
        <button
          type="button"
          onClick={() => setSpaceSubView("warehouse_baskets")}
          className={`flex-1 min-h-[36px] py-[7px] px-3 sm:px-4 rounded-[3px] !text-[13px] sm:!text-[14px] font-semibold transition-colors flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer ${
            spaceSubView === "warehouse_baskets"
              ? "bg-[#087eaf] text-white shadow-xs"
              : "text-[#075985] dark:text-[#7dd3fc] hover:bg-white/80 dark:hover:bg-[#132645]"
          }`}
        >
          <Boxes size={15} className="shrink-0" />
          <span className="truncate sm:hidden">พื้นที่อาคาร</span>
          <span className="hidden sm:inline">คลังจัดเก็บตะกร้าเหล็กสลิต (อาคาร H, F, E9, E10, I)</span>
        </button>

        <button
          type="button"
          onClick={() => setSpaceSubView("machine_staging")}
          className={`flex-1 min-h-[36px] py-[7px] px-3 sm:px-4 rounded-[3px] !text-[13px] sm:!text-[14px] font-semibold transition-colors flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer ${
            spaceSubView === "machine_staging"
              ? "bg-[#087eaf] text-white shadow-xs"
              : "text-[#075985] dark:text-[#7dd3fc] hover:bg-white/80 dark:hover:bg-[#132645]"
          }`}
        >
          <Cpu size={15} className="shrink-0" />
          <span className="truncate sm:hidden">พื้นที่หน้าเครื่อง</span>
          <span className="hidden sm:inline">พื้นที่วางวัตถุดิบรอผลิตหน้าเครื่องจักร (TM 1-14 / CF 1, 2, 4, 5)</span>
        </button>
      </div>

      {spaceSubView === "machine_staging" ? (
        <MachineStagingArea isThai={isThai} />
      ) : (
        <>
          {/* Top Header & All Storage Areas Combined Summary Card */}
          <div className="relative overflow-hidden rounded-[6px] bg-gradient-to-r from-slate-900 via-sky-950 to-blue-900 dark:from-[#0b1528] dark:via-[#0f223d] dark:to-[#132b4f] p-3 sm:p-6 md:p-7 text-white shadow-md border border-[#087eaf]/40">
            <div className="absolute -right-12 -bottom-12 opacity-10 pointer-events-none hidden sm:block">
              <Boxes size={280} />
            </div>

            <div className="relative z-10 flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 sm:gap-4">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <h1 className="text-sm sm:text-lg md:text-2xl font-extrabold tracking-tight text-white flex items-center gap-2 shrink-0">
                  <span>พื้นที่จัดเก็บเหล็กสลิต</span>
                </h1>
                <div className="hidden sm:flex items-center gap-2 text-xs sm:text-sm font-semibold text-cyan-200 bg-cyan-950/75 px-3 py-1 rounded-[4px] border border-cyan-500/35">
                  <Layers size={15} className="text-cyan-400 shrink-0" />
                  <span>สรุปปริมาณพื้นที่จัดเก็บเหล็กสลิตรวมทุกพื้นที่ (อาคาร H, F, E9, E10, I)</span>
                </div>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-3 mt-2.5 pt-2.5 sm:mt-5 sm:pt-5 border-t border-white/15">
              {/* 1. พื้นที่จัดเก็บทั้งหมด (ตัน) */}
              <div className="bg-white/10 backdrop-blur-md rounded-[4px] p-2.5 sm:p-4 border border-white/15 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-slate-300 text-[10px] sm:text-xs font-semibold truncate">
                      <span className="sm:hidden">ความจุรวม</span>
                      <span className="hidden sm:inline">พื้นที่จัดเก็บทั้งหมด (ตัน)</span>
                    </span>
                    <span className="text-[10px] font-black font-mono tabular-nums text-cyan-300 bg-cyan-500/20 px-1.5 py-0.2 rounded border border-cyan-400/30 shrink-0">
                      100%
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-base sm:text-xl md:text-2xl font-black text-white tabular-nums leading-tight">
                    {allStorageAreasSummary.totalMaxCapacityTons.toLocaleString()}{" "}
                    <span className="text-[10px] sm:text-xs font-normal text-slate-300">ตัน</span>
                  </div>
                </div>

                {/* Progress Bar with Percentage Label */}
                <div className="mt-2.5 space-y-1">
                  <div className="flex justify-between text-[9.5px] sm:text-[10px] font-bold text-cyan-300">
                    <span>ความจุรวมเต็มพิกัด</span>
                    <span>100%</span>
                  </div>
                  <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                    <div className="h-full bg-cyan-400 rounded-full transition-all duration-300 w-full" />
                  </div>
                </div>
              </div>

              {/* 2. พื้นที่ใช้ไป (ตัน) */}
              <div className="bg-white/10 backdrop-blur-md rounded-[4px] p-2.5 sm:p-4 border border-white/15 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-amber-300 text-[10px] sm:text-xs font-semibold truncate">
                      <span className="sm:hidden">ใช้ไป</span>
                      <span className="hidden sm:inline">พื้นที่ใช้ไป (ตัน)</span>
                    </span>
                    <span className="text-[10px] font-black font-mono tabular-nums text-amber-300 bg-amber-500/20 px-1.5 py-0.2 rounded border border-amber-400/30 shrink-0">
                      {allStorageAreasSummary.spacePercent}%
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-base sm:text-xl md:text-2xl font-black text-amber-300 tabular-nums leading-tight">
                    {allStorageAreasSummary.totalUsedSpaceTons.toLocaleString(undefined, { maximumFractionDigits: 3 })}{" "}
                    <span className="text-[10px] sm:text-xs font-normal text-slate-300">ตัน</span>
                  </div>
                </div>

                {/* Progress Bar with Percentage Label */}
                <div className="mt-2.5 space-y-1">
                  <div className="flex justify-between text-[9.5px] sm:text-[10px] font-bold text-amber-300">
                    <span>สัดส่วนพื้นที่ใช้ไป</span>
                    <span>{allStorageAreasSummary.spacePercent}%</span>
                  </div>
                  <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, allStorageAreasSummary.spacePercent)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* 3. พื้นที่คงเหลือ (ตัน) */}
              <div
                className={`backdrop-blur-md rounded-[4px] p-2.5 sm:p-4 border flex flex-col justify-between ${
                  allStorageAreasSummary.totalRemainingSpaceTons < 0
                    ? "bg-rose-500/20 border-rose-400/40"
                    : "bg-white/10 border-white/15"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] sm:text-xs font-semibold truncate ${
                        allStorageAreasSummary.totalRemainingSpaceTons < 0
                          ? "text-rose-300"
                          : "text-emerald-300"
                      }`}
                    >
                      <span className="sm:hidden">คงเหลือ</span>
                      <span className="hidden sm:inline">พื้นที่คงเหลือ (ตัน)</span>
                    </span>
                    <span
                      className={`text-[10px] font-black font-mono tabular-nums px-1.5 py-0.2 rounded border shrink-0 ${
                        allStorageAreasSummary.totalRemainingSpaceTons < 0
                          ? "text-rose-300 bg-rose-500/30 border-rose-400/40"
                          : "text-emerald-300 bg-emerald-500/20 border-emerald-400/30"
                      }`}
                    >
                      {allStorageAreasSummary.totalRemainingSpaceTons < 0
                        ? "0%"
                        : `${Math.max(0, 100 - allStorageAreasSummary.spacePercent)}%`}
                    </span>
                  </div>
                  <div
                    className={`mt-1 font-mono text-base sm:text-xl md:text-2xl font-black tabular-nums leading-tight ${
                      allStorageAreasSummary.totalRemainingSpaceTons < 0
                        ? "text-rose-400"
                        : "text-emerald-400"
                    }`}
                  >
                    {allStorageAreasSummary.totalRemainingSpaceTons.toLocaleString(undefined, { maximumFractionDigits: 3 })}{" "}
                    <span className="text-[10px] sm:text-xs font-normal text-slate-300">ตัน</span>
                  </div>
                </div>

                {/* Progress Bar with Percentage Label */}
                <div className="mt-2.5 space-y-1">
                  <div
                    className={`flex justify-between text-[9.5px] sm:text-[10px] font-bold ${
                      allStorageAreasSummary.totalRemainingSpaceTons < 0
                        ? "text-rose-300"
                        : "text-emerald-300"
                    }`}
                  >
                    <span>
                      {allStorageAreasSummary.totalRemainingSpaceTons < 0
                        ? "พื้นที่เกินความจุ!"
                        : "สัดส่วนพื้นที่คงเหลือ"}
                    </span>
                    <span>
                      {allStorageAreasSummary.totalRemainingSpaceTons < 0
                        ? "0%"
                        : `${Math.max(0, 100 - allStorageAreasSummary.spacePercent)}%`}
                    </span>
                  </div>
                  <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        allStorageAreasSummary.totalRemainingSpaceTons < 0
                          ? "bg-rose-500"
                          : "bg-emerald-400"
                      }`}
                      style={{
                        width: `${
                          allStorageAreasSummary.totalRemainingSpaceTons < 0
                            ? 100
                            : Math.max(0, 100 - allStorageAreasSummary.spacePercent)
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* 4. สต๊อกปัจจุบันSAP */}
              <div className="bg-white/10 dark:bg-slate-950/35 backdrop-blur-md rounded-[4px] p-2.5 sm:p-4 border border-violet-300/30 dark:border-violet-400/35 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-violet-200 dark:text-violet-300 text-[10px] sm:text-xs font-semibold truncate">
                      สต๊อกปัจจุบันSAP
                    </span>
                    <span className="text-[10px] font-black font-mono tabular-nums text-violet-200 dark:text-violet-300 bg-violet-500/25 px-1.5 py-0.2 rounded border border-violet-400/35 shrink-0">
                      {sapCurrentStockSummary.capacityPercent}%
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-base sm:text-xl md:text-2xl font-black text-violet-200 dark:text-violet-300 tabular-nums leading-tight">
                    {sapCurrentStockSummary.totalTons.toLocaleString(undefined, {
                      minimumFractionDigits: 3,
                      maximumFractionDigits: 3,
                    })}{" "}
                    <span className="text-[10px] sm:text-xs font-normal text-slate-300">ตัน</span>
                  </div>
                </div>

                {/* Progress Bar & SAP Record Count */}
                <div className="mt-2.5 space-y-1">
                  <div className="flex justify-between gap-1 text-[9.5px] sm:text-[10px] font-bold text-violet-200 dark:text-violet-300">
                    <span className="truncate">
                      {sapCurrentStockSummary.itemCount > 0
                        ? `SAP (${sapCurrentStockSummary.itemCount.toLocaleString()} รายการ)`
                        : "ยังไม่มีข้อมูล SAP"}
                    </span>
                    <span className="shrink-0">{sapCurrentStockSummary.capacityPercent}%</span>
                  </div>
                  <div className="w-full bg-white/20 h-1.5 sm:h-2 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-violet-400 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, sapCurrentStockSummary.capacityPercent)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Overflow (แคร่เสริม) Global Summary Strip */}
            <div
              className={`relative z-10 mt-2.5 sm:mt-3 rounded-[4px] px-3 py-2 border flex flex-wrap items-center justify-between gap-2 ${
                allStorageAreasSummary.totalOverflowSkids > 0 || allStorageAreasSummary.totalOverCapacityTons > 0
                  ? "bg-amber-500/15 border-amber-400/45 text-amber-100"
                  : "bg-white/5 border-white/15 text-slate-300"
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-300">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>สรุปยอดล้น / แคร่เสริมชั่วคราว (Overflow):</span>
                </span>
                {allStorageAreasSummary.totalOverflowSkids > 0 ? (
                  <>
                    <span className="font-semibold text-white">
                      เปิดใช้งาน{" "}
                      <strong className="font-mono text-amber-300">
                        {allStorageAreasSummary.totalOverflowUsedSkids}/{allStorageAreasSummary.totalOverflowSkids}
                      </strong>{" "}
                      แคร่เสริม
                    </span>
                    <span className="text-white/35 hidden sm:inline">•</span>
                    <span className="font-semibold text-white">
                      ยอดบนแคร่เสริม:{" "}
                      <strong className="font-mono text-amber-300">
                        {allStorageAreasSummary.totalOverflowWeightTons.toLocaleString(undefined, {
                          maximumFractionDigits: 3,
                        })}{" "}
                        ตัน
                      </strong>{" "}
                      ({allStorageAreasSummary.totalOverflowCoils.toLocaleString()} แถบ)
                    </span>
                  </>
                ) : (
                  <span className="text-slate-300">
                    ยังไม่มีแคร่เสริมเปิดใช้งาน (สต๊อกจัดเก็บอยู่ในพื้นที่มาตรฐานทั้งหมด)
                  </span>
                )}
                {allStorageAreasSummary.totalOverCapacityTons > 0 && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-rose-600 text-white font-mono font-bold text-[10px]">
                    เกินความจุถาวร +{allStorageAreasSummary.totalOverCapacityTons.toLocaleString(undefined, { maximumFractionDigits: 3 })} ตัน
                  </span>
                )}
              </div>

              {allStorageAreasSummary.totalOverflowSkids > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {buildingTabSummaries
                    .filter((b) => b.overflowSkidsTotal > 0)
                    .map((b) => (
                      <button
                        key={b.buildingId}
                        type="button"
                        onClick={() => {
                          setActiveBuildingId(b.buildingId);
                          setSelectedRowId("all");
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/45 text-[10.5px] font-bold text-amber-200 transition-colors cursor-pointer"
                        title={`คลิกเพื่อดูแคร่เสริมใน ${b.buildingNameTh}`}
                      >
                        <span>{b.buildingNameTh}:</span>
                        <span className="font-mono">{b.overflowSkidsUsed}/{b.overflowSkidsTotal} แคร่</span>
                        {b.overflowWeightTons > 0 && (
                          <span className="font-mono text-white">({b.overflowWeightTons} ตัน)</span>
                        )}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>

      {/* Building Tabs Switcher & Building Space Summary Cards */}
      <div className="bg-white dark:bg-slate-900 rounded-[6px] p-2.5 sm:p-4 shadow-xs border border-[#d9e2e8] dark:border-[#1e3a5f]">
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 px-1 py-2 mb-3 border-b border-[#e5edf2] dark:border-[#1e3a5f]">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
            <Building2 size={15} className="text-[#087eaf] dark:text-[#38bdf8]" />
            <span>ปริมาณพื้นที่รวมทั้งหมดของแต่ละอาคาร & เลือกอาคารคลังสินค้า</span>
          </div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            คลิกการ์ดอาคารเพื่อดูเลย์เอาต์ หรือกดแก้ไขเพื่อกำหนดพื้นที่จัดเก็บสูงสุด (ตัน)
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-1.5 sm:gap-3">
          {buildingTabSummaries.map((tab, idx) => {
            const isActive = tab.buildingId === activeBuildingId;
            const isNegativeRemaining = tab.remainingSpaceTons < 0;
            const isEditingCap = editingCapacityBuildingId === tab.buildingId;
            const isLastOddItem = idx === buildingTabSummaries.length - 1 && buildingTabSummaries.length % 2 === 1;

            return (
              <div
                key={tab.buildingId}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setActiveBuildingId(tab.buildingId);
                  setSelectedRowId("all");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveBuildingId(tab.buildingId);
                    setSelectedRowId("all");
                  }
                }}
                className={`group flex flex-col justify-between p-2 sm:p-3.5 rounded-[4px] transition-colors border text-left relative overflow-hidden cursor-pointer ${
                  isLastOddItem ? "col-span-2 sm:col-span-1" : ""
                } ${
                  isActive
                    ? "bg-[#edf7fb]/75 dark:bg-[#0d2240] border-[#087eaf] dark:border-[#38bdf8] shadow-xs ring-1 ring-[#087eaf]/25"
                    : "bg-[#f8fafc] dark:bg-[#0c1930]/80 border-[#d9e2e8] dark:border-[#1e3a5f] hover:bg-[#edf7fb]/40 dark:hover:bg-[#132645] hover:border-[#087eaf]/60"
                }`}
              >
                {/* Card Header: Building Name & Basket Occupancy % */}
                <div className="flex items-center justify-between w-full pb-1 mb-1 sm:pb-2 sm:mb-2 border-b border-[#d9e2e8] dark:border-[#1e3a5f]">
                  <span className={`text-xs sm:text-base font-black ${isActive ? "text-[#075985] dark:text-[#38bdf8]" : "text-slate-800 dark:text-slate-100"}`}>
                    {tab.buildingNameTh}
                  </span>
                  <span className={`text-[10px] sm:text-[11px] font-bold px-1.5 py-0.5 sm:px-2 rounded-[4px] ${
                    isActive ? "bg-[#087eaf] text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                  }`}>
                    {tab.percent}%
                  </span>
                </div>

                {/* Building Summary Metrics */}
                <div className="w-full space-y-1 sm:space-y-1.5 text-[10px] sm:text-xs">
                  {/* ข้อ 1: พื้นที่จัดเก็บอาคาร = ตัน (แก้ไข/กำหนดเองได้) */}
                  <div
                    className="px-1.5 py-1 sm:p-1.5 rounded-[4px] bg-white/90 dark:bg-slate-900/70 border border-[#d9e2e8] dark:border-[#1e3a5f]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                        <span className="sm:hidden">1.ความจุ:</span>
                        <span className="hidden sm:inline">1. พื้นที่จัดเก็บอาคาร:</span>
                      </span>
                      <div className="flex items-center gap-1">
                        {!isEditingCap && (
                          <span className="sm:hidden font-mono font-black text-[10.5px] text-slate-900 dark:text-white tabular-nums">
                            {tab.maxCapacityTons.toLocaleString()} ตัน
                          </span>
                        )}
                        {!isEditingCap && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingCapacityBuildingId(tab.buildingId);
                              setEditingCapacityValue(String(tab.maxCapacityTons));
                            }}
                            className="sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto transition-opacity duration-200 inline-flex min-h-[24px] items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white px-2 py-0.5 !text-[12px] font-semibold text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f] cursor-pointer"
                            title="ตั้งค่าความจุสูงสุดของอาคาร (ตัน)"
                          >
                            แก้ไข
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditingCap ? (
                      <div className="mt-1 sm:mt-1.5 flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={editingCapacityValue}
                          onChange={(e) => setEditingCapacityValue(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSaveBuildingCapacity(tab.buildingId);
                            } else if (e.key === "Escape") {
                              setEditingCapacityBuildingId(null);
                            }
                          }}
                          autoFocus
                          className="h-[30px] w-full px-2 !text-[13px] font-mono font-bold rounded-[4px] bg-white dark:bg-[#041029] border border-[#087eaf] dark:border-[#38bdf8] text-slate-900 dark:text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSaveBuildingCapacity(tab.buildingId);
                          }}
                          className={`${FIORI_BTN_COMPACT_PRIMARY} min-h-[30px] px-2.5 !text-[12px]`}
                        >
                          บันทึก
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingCapacityBuildingId(null);
                          }}
                          className={`${FIORI_BTN_COMPACT_SECONDARY} min-h-[30px] px-2 !text-[12px]`}
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <div className="hidden sm:block mt-0.5 font-mono font-black text-sm text-slate-900 dark:text-white tabular-nums">
                        {tab.maxCapacityTons.toLocaleString()} <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">ตัน</span>
                      </div>
                    )}
                  </div>

                  {/* ข้อ 2: พื้นที่ใช้ไป */}
                  <div className="flex items-center justify-between px-1.5 py-0.5 sm:py-1 rounded-[4px] bg-white/60 dark:bg-slate-900/40">
                    <span className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      <span className="sm:hidden">2.ใช้ไป:</span>
                      <span className="hidden sm:inline">2. พื้นที่ใช้ไป:</span>
                    </span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {tab.usedSpaceTons.toLocaleString(undefined, { maximumFractionDigits: 3 })} <span className="text-[9.5px] sm:text-[10px] font-normal">ตัน</span>
                    </span>
                  </div>

                  {/* ข้อ 3: พื้นที่คงเหลือ */}
                  <div
                    className={`flex items-center justify-between px-1.5 py-0.5 sm:py-1 rounded-[4px] border ${
                      isNegativeRemaining
                        ? "bg-rose-500/10 dark:bg-rose-950/50 border-rose-500/40"
                        : "bg-emerald-500/10 dark:bg-emerald-950/30 border-emerald-500/20"
                    }`}
                  >
                    <span className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span className="sm:hidden">3.คงเหลือ:</span>
                      <span className="hidden sm:inline">3. พื้นที่คงเหลือ:</span>
                    </span>
                    <span
                      className={`font-mono font-black tabular-nums ${
                        isNegativeRemaining
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {tab.remainingSpaceTons.toLocaleString(undefined, { maximumFractionDigits: 3 })} <span className="text-[9.5px] sm:text-[10px] font-normal">ตัน</span>
                    </span>
                  </div>

                  {/* แคร่เสริมชั่วคราว (Overflow) ต่ออาคาร — แสดงทันทีเมื่อมีแคร่เสริมเปิดใช้งาน */}
                  {tab.overflowSkidsTotal > 0 && (
                    <div className="flex items-center justify-between px-1.5 py-0.5 sm:py-1 rounded-[4px] bg-amber-500/15 dark:bg-amber-950/50 border border-amber-400/50 dark:border-amber-700/60">
                      <span className="text-[10px] sm:text-[11px] font-bold text-amber-800 dark:text-amber-300 truncate">
                        แคร่เสริม ({tab.overflowSkidsUsed}/{tab.overflowSkidsTotal}):
                      </span>
                      <span className="font-mono font-black text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                        {tab.overflowWeightTons.toLocaleString(undefined, { maximumFractionDigits: 3 })}{" "}
                        <span className="text-[9.5px] sm:text-[10px] font-normal">ตัน</span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Footer: Basket Usage & Enhanced Progress Bar */}
                <div className="mt-1.5 pt-1.5 sm:mt-3 sm:pt-2 border-t border-slate-200/70 dark:border-slate-700/70 w-full space-y-1.5">
                  <div className="flex justify-between items-center text-[10px] sm:text-[11px] font-bold">
                    <span className="text-slate-600 dark:text-slate-400">
                      ใช้งาน {tab.usedBaskets}/{tab.totalBaskets} ตะกร้า
                    </span>
                    <span
                      className={`font-mono ${
                        isNegativeRemaining
                          ? "text-rose-600 dark:text-rose-400 font-extrabold"
                          : tab.percent >= 85
                          ? "text-purple-600 dark:text-purple-400"
                          : tab.percent >= 50
                          ? "text-cyan-600 dark:text-cyan-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {isNegativeRemaining ? "เกินความจุ!" : `${tab.percent}%`}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 sm:h-2 rounded-full overflow-hidden shadow-inner">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isNegativeRemaining
                          ? "bg-rose-600"
                          : tab.percent >= 85
                          ? "bg-purple-500"
                          : tab.percent >= 50
                          ? "bg-cyan-500"
                          : "bg-emerald-500"
                      }`}
                      style={{ width: `${Math.min(isNegativeRemaining ? 100 : tab.percent, 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Bar & Controls (SAP Fiori Single Compact Inline Row) */}
      <div className="bg-white dark:bg-slate-900 rounded-[6px] px-2.5 py-2 sm:px-3.5 sm:py-2.5 shadow-xs border border-[#d9e2e8] dark:border-[#1e3a5f]">
        <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto scrollbar-none">
          {/* Status Filter Buttons */}
          <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
            <span className="font-semibold text-slate-500 dark:text-slate-400 text-[13px] mr-0.5 shrink-0">สถานะ:</span>

            <button
              type="button"
              onClick={() => setSelectedStatus("all")}
              className={`inline-flex min-h-[34px] items-center justify-center rounded-[4px] border px-3 py-1 !text-[13.5px] font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                selectedStatus === "all"
                  ? "border-[#087eaf] bg-[#087eaf] text-white"
                  : "border-[#b9c9d2] bg-white text-[#075985] hover:bg-[#edf7fb] hover:border-[#087eaf] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:bg-[#152b4f]"
              }`}
            >
              ทั้งหมด
            </button>

            <button
              type="button"
              onClick={() => setSelectedStatus("available")}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3 py-1 !text-[13.5px] font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                selectedStatus === "available"
                  ? "border-[#107e3e] bg-[#107e3e] text-white"
                  : "border-emerald-300 bg-emerald-50/70 text-[#107e3e] hover:bg-emerald-100/70 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedStatus === "available" ? "bg-white" : "bg-[#107e3e] dark:bg-emerald-400"}`} />
              <span>ว่าง</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStatus("occupied")}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3 py-1 !text-[13.5px] font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                selectedStatus === "occupied"
                  ? "border-[#b45309] bg-[#b45309] text-white"
                  : "border-amber-300 bg-amber-50/70 text-[#b45309] hover:bg-amber-100/70 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedStatus === "occupied" ? "bg-white" : "bg-[#b45309] dark:bg-amber-400"}`} />
              <span>ใช้งาน</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStatus("full")}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3 py-1 !text-[13.5px] font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                selectedStatus === "full"
                  ? "border-[#b91c1c] bg-[#b91c1c] text-white"
                  : "border-rose-300 bg-rose-50/70 text-[#b91c1c] hover:bg-rose-100/70 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedStatus === "full" ? "bg-white" : "bg-[#b91c1c] dark:bg-rose-400"}`} />
              <span>เต็ม</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStatus("maintenance")}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[4px] border px-3 py-1 !text-[13.5px] font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                selectedStatus === "maintenance"
                  ? "border-[#b91c1c] bg-[#b91c1c] text-white"
                  : "border-rose-300 bg-rose-50/70 text-[#b91c1c] hover:bg-rose-100/70 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedStatus === "maintenance" ? "bg-white" : "bg-[#b91c1c] dark:bg-rose-400"}`} />
              <span>ซ่อมบำรุง</span>
            </button>
          </div>

          {/* Same Row Right Controls: View Density Toggle & Search Box & Add Row */}
          <div className="flex flex-nowrap items-center gap-2 shrink-0 ml-auto">
            <div className={`${FIORI_SEGMENTED_GROUP} shrink-0`}>
              <button
                type="button"
                onClick={() => setIsCompactView(true)}
                className={`min-h-[30px] px-2.5 rounded-[3px] !text-[13px] font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  isCompactView
                    ? "bg-[#087eaf] text-white shadow-xs"
                    : "text-[#075985] dark:text-[#7dd3fc] hover:bg-white/80 dark:hover:bg-[#132645]"
                }`}
                title="มุมมองแบบบรรทัด (รองรับ 50+ ตะกร้าต่อแถว)"
              >
                <Grid size={13} className="shrink-0" />
                <span className="sm:hidden">แบบบรรทัด</span>
                <span className="hidden sm:inline">มุมมองแบบบรรทัด</span>
              </button>
              <button
                type="button"
                onClick={() => setIsCompactView(false)}
                className={`min-h-[30px] px-2.5 rounded-[3px] !text-[13px] font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  !isCompactView
                    ? "bg-[#087eaf] text-white shadow-xs"
                    : "text-[#075985] dark:text-[#7dd3fc] hover:bg-white/80 dark:hover:bg-[#132645]"
                }`}
                title="มุมมองปกติ"
              >
                <span className="sm:hidden">ปกติ</span>
                <span className="hidden sm:inline">มุมมองปกติ</span>
              </button>
            </div>

            <div className="relative w-36 sm:w-52 shrink-0">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="ค้นหา..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`${FIORI_CONTROL_INPUT} w-full pl-8 pr-8`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleAddNewRow}
              className={`${FIORI_BTN_PRIMARY.replace("inline-flex", "hidden sm:inline-flex")} min-h-[36px]`}
              title={`เพิ่มแถวใหม่ใน ${currentBuilding.buildingNameTh}`}
            >
              <Plus size={15} className="shrink-0" />
              <span>เพิ่มแถวใหม่</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated Temporary Overflow Skid Zone (แคร่เสริมชั่วคราว OV) */}
      <div className="bg-amber-50/55 dark:bg-[#19150d]/85 rounded-[6px] p-2.5 sm:p-4 shadow-xs border border-amber-300/80 dark:border-amber-700/60 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-200/80 dark:border-amber-800/60">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-[4px] bg-amber-600 text-white font-black text-xs sm:text-sm flex items-center justify-center shadow-xs shrink-0 font-mono">
              OV
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-xs sm:text-base font-extrabold text-amber-950 dark:text-amber-200">
                  โซนแคร่เสริมชั่วคราว — {currentBuilding.buildingNameTh}
                </h3>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-amber-500/20 border border-amber-500/40 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                  แคร่เสริม (Overflow)
                </span>
              </div>
              <p className="hidden sm:block text-[11.5px] text-amber-900/75 dark:text-amber-300/75">
                ใช้รหัสบาร์โค้ดป้ายหน้างานรูปแบบ{" "}
                <span className="font-mono font-bold">{activeBuildingId}-OV01</span>,{" "}
                <span className="font-mono font-bold">{activeBuildingId}-OV02</span> ... (แยกจากความจุตะกร้าถาวรของอาคาร)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ml-auto">
            <div className="flex items-center gap-1.5 sm:gap-2.5 text-[11px] sm:text-xs font-semibold text-amber-950 dark:text-amber-200 bg-white/80 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-[4px] border border-amber-300/80 dark:border-amber-800/70 whitespace-nowrap">
              <span>
                แคร่เสริม:{" "}
                <strong className="font-mono text-amber-700 dark:text-amber-300">
                  {currentOverflowStats.used}/{currentOverflowStats.total}
                </strong>{" "}
                ตัว
              </span>
              <span className="text-amber-400">•</span>
              <span>
                <strong className="font-mono text-amber-700 dark:text-amber-300">
                  {currentOverflowStats.totalCoils} แถบ
                </strong>{" "}
                ({currentOverflowStats.totalTons.toLocaleString(undefined, { maximumFractionDigits: 3 })} ตัน)
              </span>
            </div>

            <button
              type="button"
              onClick={handleQuickAddOverflowSkid}
              className="hidden sm:inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-[4px] border border-amber-600 bg-amber-600 px-3 py-1 !text-[12.5px] font-bold text-white hover:bg-amber-700 hover:border-amber-700 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              title={`เพิ่มแคร่เสริมถัดไป (${nextOverflowSkidId})`}
            >
              <Plus size={14} />
              <span>เพิ่มแคร่เสริม ({nextOverflowSkidId})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsConfirmClearEmptyOverflow(false);
                setPendingDeleteOverflowId(null);
                setIsOverflowAddBarOpen((prev) => !prev);
              }}
              className={`hidden sm:inline-flex min-h-[32px] items-center justify-center gap-1 rounded-[4px] border px-2.5 py-1 !text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                isOverflowAddBarOpen
                  ? "border-amber-700 bg-amber-700 text-white"
                  : "border-amber-400 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-950/60"
              }`}
            >
              <span>เพิ่มหลายตัว / กำหนดเลข</span>
            </button>

            {currentOverflowStats.empty > 0 && (
              <button
                type="button"
                onClick={() => {
                  setIsOverflowAddBarOpen(false);
                  setPendingDeleteOverflowId(null);
                  setIsConfirmClearEmptyOverflow((prev) => !prev);
                }}
                className="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-[4px] border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 px-2.5 py-1 !text-[12px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer whitespace-nowrap"
                title="เก็บแคร่เสริมที่ไม่มีสินค้าออกทั้งหมด"
              >
                <Trash2 size={13} />
                <span>เก็บแคร่ว่าง ({currentOverflowStats.empty})</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Add Multiple / Custom Number Overflow Skid Bar */}
        {isOverflowAddBarOpen && (
          <form
            onSubmit={handleSubmitOverflowAddBar}
            className="hidden sm:flex flex-wrap items-center gap-2 p-2.5 rounded-[5px] bg-white dark:bg-slate-900/90 border border-amber-300 dark:border-amber-700/70"
          >
            <div className="inline-flex rounded-[4px] border border-amber-300 dark:border-amber-800 p-0.5 bg-amber-50/70 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setOverflowAddMode("batch")}
                className={`px-2.5 py-1 rounded-[3px] !text-[11.5px] font-bold transition-colors cursor-pointer ${
                  overflowAddMode === "batch"
                    ? "bg-amber-600 text-white"
                    : "text-amber-900 dark:text-amber-300"
                }`}
              >
                เพิ่มต่อเนื่องหลายตัว
              </button>
              <button
                type="button"
                onClick={() => setOverflowAddMode("custom")}
                className={`px-2.5 py-1 rounded-[3px] !text-[11.5px] font-bold transition-colors cursor-pointer ${
                  overflowAddMode === "custom"
                    ? "bg-amber-600 text-white"
                    : "text-amber-900 dark:text-amber-300"
                }`}
              >
                ระบุเลขบาร์โค้ดเอง
              </button>
            </div>

            {overflowAddMode === "batch" ? (
              <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
                <span className="font-semibold">จำนวน:</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={overflowAddCount}
                  onChange={(e) => setOverflowAddCount(e.target.value)}
                  className="h-[30px] w-16 px-2 rounded-[4px] border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-950 font-mono font-bold text-center text-slate-900 dark:text-white"
                />
                <span>ตัว (เริ่มจาก <strong className="font-mono text-amber-700 dark:text-amber-300">{nextOverflowSkidId}</strong>)</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
                <span className="font-semibold">เลขแคร่:</span>
                <span className="font-mono font-bold text-amber-700 dark:text-amber-300">{activeBuildingId}-OV</span>
                <input
                  type="text"
                  maxLength={3}
                  placeholder="01"
                  value={overflowCustomNo}
                  onChange={(e) => setOverflowCustomNo(e.target.value.replace(/[^0-9]/g, ""))}
                  className="h-[30px] w-20 px-2 rounded-[4px] border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-950 font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>
            )}

            <button
              type="submit"
              className="inline-flex h-[30px] items-center gap-1 px-3 rounded-[4px] bg-amber-600 hover:bg-amber-700 text-white !text-[12px] font-bold cursor-pointer transition-colors"
            >
              <Check size={13} />
              <span>บันทึกแคร่เสริม</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOverflowAddBarOpen(false)}
              className="inline-flex h-[30px] items-center px-2.5 rounded-[4px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 !text-[12px] font-semibold cursor-pointer"
            >
              ยกเลิก
            </button>
          </form>
        )}

        {/* Inline Confirm Bar: Delete Single Empty Overflow Skid */}
        {pendingDeleteOverflowId && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-[5px] bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800">
            <span className="text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-rose-600 dark:text-rose-400 shrink-0" />
              ยืนยันเก็บ/ลบแคร่เสริมว่าง <strong className="font-mono">{pendingDeleteOverflowId}</strong> ออกจาก {currentBuilding.buildingNameTh}?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPendingDeleteOverflowId(null)}
                className="h-[28px] px-2.5 rounded-[4px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 !text-[12px] font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDeleteOverflowSkid(pendingDeleteOverflowId)}
                className="h-[28px] px-3 rounded-[4px] bg-rose-600 hover:bg-rose-700 text-white !text-[12px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={12} />
                <span>ยืนยันเก็บแคร่เสริม</span>
              </button>
            </div>
          </div>
        )}

        {/* Inline Confirm Bar: Clear All Empty Overflow Skids */}
        {isConfirmClearEmptyOverflow && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-[5px] bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800">
            <span className="text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-rose-600 dark:text-rose-400 shrink-0" />
              ยืนยันเก็บแคร่เสริมว่างทั้งหมด {currentOverflowStats.empty} ตัวออกจาก {currentBuilding.buildingNameTh}? (แคร่ที่ยังมีสินค้าจะยังคงอยู่)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsConfirmClearEmptyOverflow(false)}
                className="h-[28px] px-2.5 rounded-[4px] border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 !text-[12px] font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleClearEmptyOverflowSkids}
                className="h-[28px] px-3 rounded-[4px] bg-rose-600 hover:bg-rose-700 text-white !text-[12px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={12} />
                <span>ยืนยันเก็บแคร่ว่างทั้งหมด</span>
              </button>
            </div>
          </div>
        )}

        {/* Overflow Skids Grid */}
        {currentOverflowSkids.length === 0 ? (
          <div className="px-3 py-2.5 rounded-[4px] bg-white/70 dark:bg-slate-900/50 border border-dashed border-amber-300/90 dark:border-amber-800/70 text-xs text-amber-900/80 dark:text-amber-300/80 flex flex-wrap items-center justify-between gap-2">
            <span>
              ยังไม่มีแคร่เสริมใน {currentBuilding.buildingNameTh} —{" "}
              <span className="hidden sm:inline">
                กดปุ่ม{" "}
                <strong className="text-amber-800 dark:text-amber-200">+ เพิ่มแคร่เสริม ({nextOverflowSkidId})</strong>{" "}
                หรือ
              </span>
              สแกนบาร์โค้ดป้ายหน้างาน <strong className="font-mono">{activeBuildingId}-OV01</strong> ในหน้า รับเข้า/ย้ายเก็บ เพื่อให้ระบบแสดงอัตโนมัติ
            </span>
          </div>
        ) : filteredOverflowSkids.length === 0 ? (
          <div className="px-3 py-2 rounded-[4px] bg-white/60 dark:bg-slate-900/40 text-xs text-slate-500 dark:text-slate-400">
            ไม่พบแคร่เสริมที่ตรงกับตัวกรองปัจจุบัน
          </div>
        ) : (
          <div
            className={`grid gap-1.5 sm:gap-2 ${
              isCompactView
                ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 2xl:grid-cols-12"
                : "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3"
            }`}
          >
            {filteredOverflowSkids.map((skid) => {
              const badge = getStatusBadge(skid.status, skid.coils);
              const totalWidthMeters = calculateBasketTotalWidthMeters(skid.coils);
              const fillPercent = Math.min(Math.round((totalWidthMeters / 2) * 100), 100);
              const skidKg = skid.coils.reduce((s, c) => s + (Number(c.weightKg) || 0), 0);
              const isPendingDelete = pendingDeleteOverflowId === skid.id;

              return (
                <div key={skid.id} className="relative group">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBasket(skid);
                      setIsDetailModalOpen(true);
                    }}
                    title={`${skid.id} (แคร่เสริม) • ${badge.label} • ${skid.coils.length} แถบ (${skidKg.toLocaleString()} kg)`}
                    className={`w-full h-full relative rounded-[4px] ${
                      isCompactView
                        ? "px-1 pt-1.5 pb-2 sm:px-1.5 sm:pt-2 sm:pb-2.5 text-xs flex flex-col items-center justify-center min-h-[52px] sm:min-h-[60px]"
                        : "px-2.5 py-2 sm:px-3.5 sm:py-3 text-xs sm:text-sm flex items-center justify-between gap-1.5 sm:gap-2 min-h-[54px] sm:min-h-[62px] text-left"
                    } transition-colors duration-150 cursor-pointer border overflow-hidden ${
                      isPendingDelete
                        ? "bg-rose-50 dark:bg-rose-950/50 border-rose-500 ring-1 ring-rose-500/40"
                        : skid.coils.length > 0
                        ? "bg-amber-100/75 dark:bg-amber-950/50 hover:bg-amber-100 border-amber-400 dark:border-amber-600"
                        : "bg-white/90 dark:bg-slate-900/80 hover:bg-amber-50 border-amber-300/90 dark:border-amber-800/80"
                    } shadow-2xs hover:shadow-xs`}
                  >
                    <div className="absolute left-0 right-0 bottom-0 h-1 sm:h-1.5 bg-amber-200/70 dark:bg-amber-950 overflow-hidden rounded-b-[4px]">
                      <div
                        className={`h-full transition-all duration-500 ${
                          badge.label === "เต็ม" ? "bg-rose-600 animate-pulse" : "bg-amber-500"
                        }`}
                        style={{ width: `${Math.max(fillPercent, skid.coils.length > 0 ? 14 : 0)}%` }}
                      />
                    </div>

                    {isCompactView ? (
                      <div className="relative z-10 flex flex-col items-center justify-center w-full gap-0.5 text-center select-none">
                        <span className="text-[11px] sm:text-[13px] font-black font-mono text-amber-950 dark:text-amber-200 whitespace-nowrap leading-none tracking-tight">
                          {skid.id}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 sm:gap-1 px-1.5 py-0.5 text-[8.5px] sm:text-[9px] rounded-[4px] font-bold border ${badge.bg} whitespace-nowrap leading-none`}
                        >
                          <span className={`w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full ${badge.dot}`} />
                          <span>
                            {skid.coils.length > 0 ? `${skid.coils.length} แถบ` : "แคร่เสริมว่าง"}
                          </span>
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="relative z-10 flex flex-col min-w-0">
                          <span className="text-xs md:text-sm font-black font-mono text-amber-950 dark:text-amber-200 whitespace-nowrap">
                            {skid.id}
                          </span>
                          <span className="text-[10.5px] text-amber-800/80 dark:text-amber-300/80 truncate">
                            {skid.coils.length > 0
                              ? `${skid.coils.length} แถบ • ${(skidKg / 1000).toFixed(2)} ตัน`
                              : "แคร่เสริม (ว่าง)"}
                          </span>
                        </div>
                        <div className="relative z-10 flex items-center gap-1 shrink-0 pr-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] sm:text-xs rounded-[4px] font-bold border ${badge.bg}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            <span className="whitespace-nowrap">{badge.label}</span>
                          </span>
                        </div>
                      </>
                    )}
                  </button>

                  {skid.coils.length === 0 && (
                    <button
                      type="button"
                      aria-label={`เก็บแคร่เสริม ${skid.id}`}
                      title={`เก็บ/ลบแคร่เสริมว่าง ${skid.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsOverflowAddBarOpen(false);
                        setIsConfirmClearEmptyOverflow(false);
                        setPendingDeleteOverflowId((prev) => (prev === skid.id ? null : skid.id));
                      }}
                      className={`absolute top-1 right-1 z-20 w-4 h-4 rounded-[3px] flex items-center justify-center transition-colors cursor-pointer ${
                        isPendingDelete
                          ? "bg-rose-600 text-white"
                          : "text-amber-700/70 dark:text-amber-400/70 hover:text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-900/60 dark:hover:text-rose-300"
                      }`}
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Storage Row & Basket Layout Matrix (Master Layout with live stock mapping) */}
      <div className="space-y-3 sm:space-y-5">
        {filteredRows.length === 0 && filteredOverflowSkids.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-[6px] p-6 sm:p-12 text-center border border-[#d9e2e8] dark:border-[#1e3a5f] shadow-xs space-y-2.5">
            <Boxes size={36} className="mx-auto text-slate-300 dark:text-slate-600 sm:w-12 sm:h-12" />
            <h3 className="text-sm sm:text-lg font-bold text-slate-700 dark:text-slate-200">ไม่พบข้อมูลตะกร้าจัดเก็บ</h3>
            <p className="hidden sm:block text-xs text-slate-500 max-w-md mx-auto">
              ไม่พบตะกร้าที่ตรงกับเงื่อนไขการกรองใน {currentBuilding.buildingNameTh} ลองเปลี่ยนคำค้นหาหรือเลือกตัวกรองสถานะอื่น
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedRowId("all");
                setSelectedStatus("all");
                setSearchQuery("");
              }}
              className={`${FIORI_BTN_SECONDARY} mt-2`}
            >
              <RotateCcw size={14} />
              <span>ล้างตัวกรองทั้งหมด</span>
            </button>
          </div>
        ) : (
          filteredRows.map((row) => {
            const rowCoilCount = row.baskets.reduce((acc, b) => acc + b.coils.length, 0);
            const rowTotalKg = row.baskets.reduce((acc, b) => acc + b.coils.reduce((s, c) => s + c.weightKg, 0), 0);

            return (
              <div
                key={row.rowId}
                className="bg-white dark:bg-slate-900 rounded-[6px] p-2.5 sm:p-5 shadow-xs border border-[#d9e2e8] dark:border-[#1e3a5f] space-y-2.5 sm:space-y-4"
              >
                {/* Row Header */}
                <div className="flex flex-wrap items-center justify-between pb-2 sm:pb-3 border-b border-[#e5edf2] dark:border-[#1e3a5f] gap-2">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-[4px] bg-[#087eaf] text-white font-black text-xs sm:text-sm flex items-center justify-center shadow-xs shrink-0">
                      {row.rowId}
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 sm:gap-2">
                        <span>{row.rowNameTh}</span>
                        <span className="hidden sm:inline text-xs font-normal text-slate-400">({row.rowNameEn})</span>
                      </h3>
                      {row.descriptionTh && (
                        <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400">{row.descriptionTh}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 ml-auto">
                    <div className="flex items-center gap-1.5 sm:gap-3 text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 bg-[#f5f8fa] dark:bg-[#0c1930] px-2.5 py-1.5 rounded-[4px] border border-[#d9e2e8] dark:border-[#1e3a5f] whitespace-nowrap">
                      <span>ตะกร้า: <strong className="text-[#075985] dark:text-[#38bdf8]">{row.baskets.length}</strong></span>
                      <span>•</span>
                      <span><strong className="text-amber-600 dark:text-amber-400">{rowCoilCount} แถบ</strong> <span className="hidden xs:inline">({rowTotalKg.toLocaleString()} kg)</span></span>
                    </div>

                    {/* Add Basket to Row Button */}
                    <button
                      type="button"
                      onClick={() => handleAddBasketToRow(row.rowId)}
                      className={`hidden sm:inline-flex ${FIORI_BTN_COMPACT_SECONDARY} min-h-[32px]`}
                      title={`เพิ่มตะกร้าใหม่ใน ${row.rowNameTh}`}
                    >
                      <Plus size={14} />
                      <span>เพิ่มตะกร้าในแถว</span>
                    </button>

                    {/* Delete Row Button */}
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(row.rowId, row.rowNameTh, rowCoilCount)}
                      className={`${FIORI_BTN_COMPACT_DANGER} min-h-[32px]`}
                      title={`ลบแถว ${row.rowNameTh}`}
                    >
                      <Trash2 size={14} />
                      <span className="hidden md:inline">ลบแถว</span>
                    </button>
                  </div>
                </div>

                {/* Basket Grid Matrix */}
                <div className={`grid gap-1.5 sm:gap-2 ${
                  isCompactView
                    ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 2xl:grid-cols-12"
                    : "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3.5"
                }`}>
                  {row.baskets.map((basket) => {
                    const badge = getStatusBadge(basket.status, basket.coils);

                    return (
                      <div
                        key={basket.id}
                        onClick={() => {
                          setSelectedBasket(basket);
                          setIsDetailModalOpen(true);
                        }}
                        title={`${basket.id} • ${badge.label} • ${basket.coils.length} แถบ`}
                        className={`group relative rounded-[4px] ${
                          isCompactView
                            ? "px-1 pt-1.5 pb-2 sm:px-1.5 sm:pt-2 sm:pb-2.5 text-xs flex flex-col items-center justify-center min-h-[46px] sm:min-h-[54px]"
                            : "px-2.5 py-2 sm:px-3.5 sm:py-3 text-xs sm:text-sm flex items-center justify-between gap-1.5 sm:gap-2 min-h-[48px] sm:min-h-[58px]"
                        } transition-colors duration-150 cursor-pointer border overflow-hidden ${
                          badge.label === "ว่าง"
                            ? "bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-50/90 border-emerald-200/90 dark:border-emerald-800/90 hover:border-emerald-500"
                            : badge.label === "เต็ม"
                            ? "bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-50/90 border-rose-200/90 dark:border-rose-800/90 hover:border-rose-500"
                            : badge.label === "ใช้งาน"
                            ? "bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50/90 border-amber-200/90 dark:border-amber-800/90 hover:border-amber-500"
                            : "bg-rose-50/20 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/60 opacity-80"
                        } shadow-2xs hover:shadow-xs`}
                      >
                        {/* Distinct Bottom Charging Progress Bar */}
                        {(() => {
                          const totalWidthMeters = calculateBasketTotalWidthMeters(basket.coils);
                          const fillPercent = Math.min(Math.round((totalWidthMeters / 2) * 100), 100);
                          const barColor = badge.label === "ว่าง"
                            ? "bg-emerald-500"
                            : badge.label === "เต็ม"
                            ? "bg-rose-600 animate-pulse"
                            : "bg-amber-500";
                          return (
                            <div className="absolute left-0 right-0 bottom-0 h-1 sm:h-1.5 bg-slate-200/70 dark:bg-slate-700/70 overflow-hidden rounded-b-[4px]">
                              <div
                                className={`h-full transition-all duration-500 ${barColor}`}
                                style={{ width: `${Math.max(fillPercent, basket.coils.length > 0 ? 10 : 0)}%` }}
                              />
                            </div>
                          );
                        })()}

                        {isCompactView ? (
                          /* Compact View (50+): Full Basket Name and Status vertically stacked without truncation */
                          <div className="relative z-10 flex flex-col items-center justify-center w-full gap-0.5 sm:gap-1 text-center select-none">
                            <span className="text-[11px] sm:text-[13px] font-black text-slate-800 dark:text-slate-100 group-hover:text-[#087eaf] dark:group-hover:text-[#38bdf8] transition-colors whitespace-nowrap leading-none tracking-tight">
                              {basket.id}
                            </span>
                            <span className={`inline-flex items-center gap-0.5 sm:gap-1 px-1.5 py-0.5 text-[8.5px] sm:text-[9px] rounded-[4px] font-bold border ${badge.bg} whitespace-nowrap leading-none`}>
                              <span className={`w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full ${badge.dot}`} />
                              <span>{badge.label}</span>
                            </span>
                          </div>
                        ) : (
                          /* Normal View: Spacious horizontal flex */
                          <>
                            <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 min-w-0">
                              <span className="text-xs md:text-sm font-black text-slate-800 dark:text-slate-100 group-hover:text-[#087eaf] dark:group-hover:text-[#38bdf8] transition-colors whitespace-nowrap">
                                {basket.id}
                              </span>
                              {basket.coils.length > 0 && (
                                <span className="text-xs text-slate-400 font-medium whitespace-nowrap hidden sm:inline">
                                  ({basket.coils.length} แถบ)
                                </span>
                              )}
                            </div>
                            <div className="relative z-10 flex items-center gap-1 shrink-0">
                              <span className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs rounded-[4px] font-bold border ${badge.bg}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                                <span className="whitespace-nowrap">{badge.label}</span>
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: BASKET DETAILS & COIL MANAGEMENT MODAL                          */}
      {/* ========================================================================= */}
      {isDetailModalOpen && selectedBasket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-[6px] max-w-3xl w-full shadow-2xl border border-[#b9c9d2] dark:border-[#1e3a5f] overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-gradient-to-r from-slate-900 to-sky-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#087eaf]/30">
              <div className="flex items-center gap-3 min-w-0 whitespace-nowrap overflow-x-auto scrollbar-none pl-1">
                <div className="text-white font-black text-base shrink-0">
                  {formatShortBasketName(selectedBasket.id)}
                </div>
                <div className="flex items-center gap-2.5 min-w-0 whitespace-nowrap">
                  <span className="text-xs text-slate-300 whitespace-nowrap">
                    {isOverflowRowId(selectedBasket.rowId)
                      ? `อาคาร ${selectedBasket.buildingId} • แคร่เสริมชั่วคราว (Overflow)`
                      : `อาคาร ${selectedBasket.buildingId} - แถว ${selectedBasket.rowId}`}
                  </span>
                  <span className="text-xs text-slate-400 whitespace-nowrap hidden md:inline">
                    • อัปเดต: {selectedBasket.lastUpdated || "-"}
                  </span>
                </div>
              </div>

              {/* Status Badge & Quick Maintenance Button in Header */}
              <div className="flex items-center gap-2 shrink-0">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-bold border ${getStatusBadge(selectedBasket.status).bg}`}>
                  <span className={`w-2 h-2 rounded-full ${getStatusBadge(selectedBasket.status).dot}`} />
                  <span>{getStatusBadge(selectedBasket.status).label}</span>
                </span>

                <button
                  type="button"
                  onClick={() => handleUpdateBasketStatus(selectedBasket.id, selectedBasket.status === "maintenance" ? (selectedBasket.coils.length === 0 ? "available" : "occupied") : "maintenance")}
                  className={`inline-flex min-h-[32px] items-center justify-center px-3 py-1 rounded-[4px] !text-[13px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    selectedBasket.status === "maintenance"
                      ? "bg-[#b91c1c] hover:bg-[#991b1b] text-white border-[#b91c1c]"
                      : "bg-white/10 text-white border-white/25 hover:bg-white/20"
                  }`}
                >
                  ปิดซ่อมบำรุง
                </button>

                <button
                  type="button"
                  onClick={() => setIsDetailModalOpen(false)}
                  className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-[4px] border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors shrink-0 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Content Body */}
            <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">

              {/* Slit Coils List in this Basket */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <Layers size={16} className="text-[#087eaf] dark:text-[#38bdf8]" />
                    <span>
                      {isOverflowRowId(selectedBasket.rowId)
                        ? `รายการแถบเหล็กสลิตบนแคร่เสริมนี้ (${selectedBasket.coils.length} แถบ)`
                        : `รายการแถบเหล็กสลิตที่จัดเก็บในตะกร้านี้ (${selectedBasket.coils.length} แถบ)`}
                    </span>
                  </h4>
                </div>

                {selectedBasket.coils.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/40 rounded-[4px] border border-dashed border-[#b9c9d2] dark:border-[#1e3a5f] text-slate-500 dark:text-slate-400 text-xs">
                    {isOverflowRowId(selectedBasket.rowId)
                      ? "แคร่เสริมนี้ยังไม่มีรายการฟิล์มสลิตจัดเก็บ"
                      : "ตะกร้านี้ยังไม่มีรายการฟิล์มสลิตจัดเก็บ"}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-[4px] border border-[#d9e2e8] dark:border-[#1e3a5f]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#f5f8fa] dark:bg-[#0c1930] text-slate-700 dark:text-slate-300 font-bold border-b border-[#d9e2e8] dark:border-[#1e3a5f]">
                          <th className="p-3 text-center w-12">ลำดับ</th>
                          <th className="p-3">ชื่อสินค้า</th>
                          <th className="p-3">BATCH</th>
                          <th className="p-3">ความหนา</th>
                          <th className="p-3">หน้ากว้าง</th>
                          <th className="p-3 text-right">น้ำหนักทั้งหมด</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {selectedBasket.coils.map((coil, idx) => {
                          const specParts = coil.spec.split("x").map(s => s.trim());
                          const rawThickness = specParts[0] || "-";
                          const rawWidth = specParts[1] || "-";
                          const thicknessNum = parseFloat(rawThickness);
                          const widthNum = parseFloat(rawWidth);
                          const thickness = !isNaN(thicknessNum) ? thicknessNum.toFixed(2) : rawThickness;
                          const width = !isNaN(widthNum) ? widthNum.toFixed(2) : rawWidth;
                          const formattedSpec =
                            rawThickness !== "-" || rawWidth !== "-"
                              ? `${thickness} x ${width}`
                              : coil.spec;
                          return (
                            <tr key={idx} className="hover:bg-[#edf7fb]/50 dark:hover:bg-slate-800/50 transition-colors">
                              <td className="p-3 text-center font-bold text-slate-500">{idx + 1}</td>
                              <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">
                                <div>{formattedSpec}</div>
                                <div className="text-[10px] text-slate-400">เกรด: {coil.grade} • เครื่อง: {coil.machine}</div>
                              </td>
                              <td className="p-3 font-mono font-bold text-[#075985] dark:text-[#38bdf8]">{coil.batch}</td>
                              <td className="p-3 font-medium text-slate-700 dark:text-slate-300">{thickness}</td>
                              <td className="p-3 font-medium text-slate-700 dark:text-slate-300">{width}</td>
                              <td className="p-3 text-right font-black text-slate-900 dark:text-slate-100">{coil.weightKg.toLocaleString()} kg</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="px-5 py-3.5 bg-[#f5f8fa] dark:bg-[#0c1930] border-t border-[#d9e2e8] dark:border-[#1e3a5f] flex items-center justify-between gap-2">
              <div>
                {selectedBasket.coils.length === 0 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteEmptyBasket(selectedBasket.id, selectedBasket.rowId)}
                    className={FIORI_BTN_DANGER_GHOST}
                    title={isOverflowRowId(selectedBasket.rowId) ? "เก็บ/ลบแคร่เสริมว่างนี้" : "ลบตะกร้าว่างนี้ออกจากแถว"}
                  >
                    <Trash2 size={14} />
                    <span>
                      {isOverflowRowId(selectedBasket.rowId)
                        ? "เก็บ/ลบแคร่เสริมนี้ออก"
                        : "ลบตะกร้านี้ออกจากแถว"}
                    </span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsDetailModalOpen(false)}
                className={FIORI_BTN_PRIMARY}
              >
                <span>ปิดหน้าต่าง</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: ADD NEW BASKET MODAL                                            */}
      {/* ========================================================================= */}
      {isAddBasketModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-[6px] max-w-md w-full shadow-2xl border border-[#b9c9d2] dark:border-[#1e3a5f] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#087eaf] text-white flex items-center justify-between">
              <h3 className="text-[15px] font-bold flex items-center gap-2">
                <Plus size={18} />
                <span>สร้างตะกร้าจัดเก็บใหม่ ({currentBuilding.buildingNameTh})</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddBasketModalOpen(false)}
                className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[4px] border border-white/25 bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateNewBasket} className="p-5 space-y-4">
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  เลือกแถว (Row):
                </label>
                <select
                  value={newBasketRowId}
                  onChange={(e) => setNewBasketRowId(e.target.value)}
                  className={`${FIORI_CONTROL_INPUT} w-full px-3 font-medium`}
                >
                  <option value="A">แถว A (Row A)</option>
                  <option value="B">แถว B (Row B)</option>
                  <option value="C">แถว C (Row C)</option>
                  <option value="D">แถว D (Row D)</option>
                  <option value="E">แถว E (Row E)</option>
                  <option value="F">แถว F (Row F)</option>
                </select>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  หมายเลขตะกร้า (Basket No. e.g. 06, 07):
                </label>
                <input
                  type="text"
                  placeholder="เช่น 06 หรือ 07"
                  value={newBasketNo}
                  onChange={(e) => setNewBasketNo(e.target.value)}
                  required
                  className={`${FIORI_CONTROL_INPUT} w-full px-3 font-medium`}
                />
                <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-1.5">
                  รหัสตะกร้าจะถูกสร้างให้อัตโนมัติ: <strong className="text-[#075985] dark:text-[#38bdf8]">{activeBuildingId}-{newBasketRowId}{(newBasketNo || "00").padStart(2, "0")}</strong>
                </p>
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  ความจุน้ำหนักสูงสุด (Max Capacity kg):
                </label>
                <input
                  type="number"
                  value={newBasketMaxKg}
                  onChange={(e) => setNewBasketMaxKg(Number(e.target.value))}
                  required
                  min={500}
                  max={10000}
                  className={`${FIORI_CONTROL_INPUT} w-full px-3 font-medium`}
                />
              </div>

              <div className="pt-3 border-t border-[#e5edf2] dark:border-[#1e3a5f] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddBasketModalOpen(false)}
                  className={FIORI_BTN_SECONDARY}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className={FIORI_BTN_PRIMARY}
                >
                  บันทึกตะกร้าใหม่
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

        </>
      )}

    </div>
  );
};

export default SpaceManagementView;
