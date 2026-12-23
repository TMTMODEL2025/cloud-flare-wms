import React, { Suspense, useMemo, useState, useEffect, useRef } from "react";
import {
  LayoutDashboard,
  Truck,
  Layers,
  Sheet,
  Disc,
  Users,
  Package,
  Box,
  Boxes,
  MapPin,
  Search,
  Plus,
  Printer,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  X,
  FileSpreadsheet,
  Info,
  ClipboardCheck,
  ClipboardList,
  Activity,
  ChevronDown,
  ChevronRight,
  UserCheck,
  FileText,
  Eye,
  Wrench,
  Fuel,
  Menu,
  ShieldCheck,
  Bell,
  LogOut,
  Settings,
  ArrowRight,
  ArrowRightLeft,
  ArrowDownRight,
  ArrowUpRight,
  Cpu,
  Sun,
  Moon,
  ArrowLeftRight,
  BarChart3,
  CalendarClock,
  CalendarDays,
  Gauge,
  BatteryCharging,
  FileWarning,
  Lock,
} from "lucide-react";
import type { AdminWorkforceTab } from "./components/AdminWorkforcePortal";
import { LoginGateModal } from "./components/LoginGateModal";
import { AccessDeniedView } from "./components/AccessDeniedView";
import { RbacActionScope } from "./components/RbacActionScope";
import {
  MaterialHandlingLockGate,
  loadMaterialHandlingUnlockedState,
  saveMaterialHandlingUnlockedState,
} from "./components/MaterialHandlingLockGate";
import {
  getPermittedSubTabsForModule,
  getRbacMenuMeta,
  resolveSubMenuIdFromNavigation,
} from "./utils/rbacRegistry";

import { lazyWithRetry } from "./utils/lazyWithRetry";

// Lazy-loaded feature modules (loaded on demand per menu with automatic retry on transient network/chunk errors)
const VehicleManagement = lazyWithRetry(() =>
  import("./components/VehicleManagement").then((m) => ({ default: m.VehicleManagement }))
);
const EmployeeManagement = lazyWithRetry(() =>
  import("./components/EmployeeManagement").then((m) => ({ default: m.EmployeeManagement }))
);
const AdminWorkforcePortal = lazyWithRetry(() =>
  import("./components/AdminWorkforcePortal").then((m) => ({ default: m.AdminWorkforcePortal }))
);
const TransportOperations = lazyWithRetry(() =>
  import("./components/TransportOperations").then((m) => ({ default: m.TransportOperations }))
);
const TransportStatisticsView = lazyWithRetry(() =>
  import("./components/TransportStatisticsView").then((m) => ({ default: m.TransportStatisticsView }))
);
const MaterialHandlingReportView = lazyWithRetry(() =>
  import("./components/MaterialHandlingReportView").then((m) => ({ default: m.MaterialHandlingReportView }))
);
const VehiclePerformanceView = lazyWithRetry(() =>
  import("./components/VehiclePerformanceView").then((m) => ({ default: m.VehiclePerformanceView }))
);
const DeliveryPointsManagement = lazyWithRetry(() =>
  import("./components/DeliveryPointsManagement").then((m) => ({ default: m.DeliveryPointsManagement }))
);
const FixFlushManagement = lazyWithRetry(() =>
  import("./components/FixFlushManagement").then((m) => ({ default: m.FixFlushManagement }))
);
const PmScheduleManagement = lazyWithRetry(() =>
  import("./components/PmScheduleManagement").then((m) => ({ default: m.PmScheduleManagement }))
);
const TireStockManagement = lazyWithRetry(() =>
  import("./components/TireStockManagement").then((m) => ({ default: m.TireStockManagement }))
);
const FuelManagement = lazyWithRetry(() =>
  import("./components/FuelManagement").then((m) => ({ default: m.FuelManagement }))
);
const EvChargingManagement = lazyWithRetry(() =>
  import("./components/EvChargingManagement").then((m) => ({ default: m.EvChargingManagement }))
);
const PreStartInspection = lazyWithRetry(() =>
  import("./components/PreStartInspection").then((m) => ({ default: m.PreStartInspection }))
);
const DailyDutyAssignmentPanel = lazyWithRetry(() =>
  import("./components/DailyDutyAssignmentPanel").then((m) => ({ default: m.DailyDutyAssignmentPanel }))
);
const SlitFilmManagement = lazyWithRetry(() =>
  import("./components/SlitFilmManagement").then((m) => ({ default: m.SlitFilmManagement }))
);
const CoilManagement = lazyWithRetry(() =>
  import("./components/CoilManagement").then((m) => ({ default: m.CoilManagement }))
);
const RmSheetManagement = lazyWithRetry(() =>
  import("./components/RmSheetManagement").then((m) => ({ default: m.RmSheetManagement }))
);
import {
  unsubscribeAllCoilFirestoreListeners,
  CoilModeTab,
  CoilStockRecord,
} from "./services/coilDataService";
import {
  unsubscribeAllRmFirestoreListeners,
  RmModeTab,
  RmStockRecord,
} from "./services/rmDataService";
import { unsubscribeAllForkliftFirestoreListeners } from "./services/forkliftDataService";
import { unsubscribeAllFirestoreListeners as unsubscribeAllSlitFirestoreListeners } from "./services/slitDataService";
import {
  fetchWmsEmployeesOnce,
  subscribeToWmsEmployees,
  syncEmployeeRosterDiffToCloud,
  subscribeToWmsVehicles,
  syncVehicleFleetDiffToCloud,
  subscribeToWmsVehicleAssignments,
  syncVehicleAssignmentsDiffToCloud,
  loadCachedWmsActivityLogs,
  subscribeToWmsActivityLogs,
  WmsEmployeeSyncStatus,
} from "./services/authWorkforceService";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { getSectionMeta } from "./utils/sectionPermissions";
import {
  loadStoredAssignments,
  saveStoredAssignments,
  loadStoredVehicles,
  saveStoredVehicles,
  loadStoredEmployees,
  saveStoredEmployees,
  isDriverRole,
} from "./data/officerData";
import { Employee, Vehicle, VehicleAssignment, WmsActivityLogRecord } from "./types/officer";
import { isForkliftVehicle } from "./utils/vehicleHelpers";
import { LanguageProvider, useLanguage, Translations } from "./contexts/LanguageContext";
import { APP_VERSION, APP_BUILD_LABEL, APP_UPDATED_DATE } from "./config/version";

interface RecordItem {
  id: number;
  module: string;
  code: string;
  name: string;
  location: string;
  qty: number;
  unit: string;
  status: string;
  updatedAt?: string;
  notes?: string;
}

interface ColumnConfig {
  key: keyof RecordItem;
  label: string;
}

interface ModuleConfig {
  title: string;
  subtitle: string;
  columns: ColumnConfig[];
}

interface TransactionItem {
  id?: string;
  time: string;
  reference: string;
  module: string;
  activity: string;
  status: "Completed" | "Pending" | "Attention" | "Available" | string;
  recordedBy?: string;
}

const MATERIAL_HANDLING_MENU_IDS = new Set([
  "transport",
  "transport-stats",
  "mh-report",
  "vehicle-performance",
  "manpower-planning",
  "delivery-points",
  "fix-flush",
  "pm-schedule",
  "tire-stock",
  "pre-start",
  "vehicles",
  "employees",
  "fuel",
  "ev-charging",
]);

const isMaterialHandlingMenuId = (menuId: string): boolean =>
  MATERIAL_HANDLING_MENU_IDS.has(menuId);

const getMaterialHandlingSubmenu = (t: (key: keyof Translations) => string) => [
  { id: "transport", label: t("transportOperation"), icon: Activity },
  { id: "transport-stats", label: t("transportStats"), icon: BarChart3 },
  { id: "mh-report", label: t("mhReport"), icon: FileSpreadsheet },
  { id: "vehicle-performance", label: t("vehiclePerformance"), icon: Gauge },
  { id: "manpower-planning", label: t("manpowerPlanning"), icon: Users },
  { id: "delivery-points", label: t("deliveryPoints"), icon: MapPin },
  { id: "fix-flush", label: t("fixFlushStatus"), icon: Wrench },
  { id: "pm-schedule", label: t("pmSchedule"), icon: CalendarClock },
  { id: "tire-stock", label: t("tireStockManagement"), icon: Disc },
  { id: "pre-start", label: t("preStartInspection"), icon: ShieldCheck },
  { id: "vehicles", label: t("vehicleManagement"), icon: Truck },
  { id: "employees", label: t("employeeManagement"), icon: UserCheck },
  { id: "fuel", label: t("fuelManagement"), icon: Fuel },
  { id: "ev-charging", label: t("evCharging"), icon: BatteryCharging },
];

const getWarehouseInventoryItems = (t: (key: keyof Translations) => string) => [
  { id: "slit", label: t("slitFilm"), icon: Layers },
  { id: "rm", label: t("rmSteelSheet"), icon: Sheet },
  { id: "coil", label: t("coilManagement"), icon: Disc },
];

const getAdministrationItems = (t: (key: keyof Translations) => string) => [
  { id: "admin", label: t("adminWorkforce"), icon: Users },
];

const STATUS_LABELS: Record<string, { th: string; en: string }> = {
  Available: { th: "พร้อมใช้งาน", en: "Available" },
  Completed: { th: "เสร็จสิ้น", en: "Completed" },
  Present: { th: "มาปฏิบัติงาน", en: "Present" },
  Pending: { th: "รอดำเนินการ", en: "Pending" },
  Overtime: { th: "ทำโอที (OT)", en: "Overtime" },
  "Check Stock": { th: "ต้องตรวจนับ", en: "Check Stock" },
  Attention: { th: "ต้องตรวจสอบ", en: "Attention" },
  Maintenance: { th: "ซ่อมบำรุง", en: "Maintenance" },
  "Out of Stock": { th: "สินค้าหมด", en: "Out of Stock" },
  "On Leave": { th: "ลาหยุด", en: "On Leave" },
  Dispatched: { th: "จ่ายออกแล้ว", en: "Dispatched" },
  Scheduled: { th: "ตามกำหนดการ", en: "Scheduled" },
  "In Transit": { th: "อยู่ระหว่างขนส่ง", en: "In Transit" },
  Approved: { th: "อนุมัติแล้ว", en: "Approved" },
  Issued: { th: "ออกเอกสารแล้ว", en: "Issued" },
  Normal: { th: "ปกติ", en: "Normal" },
  Warning: { th: "เตือน", en: "Warning" },
};

function getModuleInfo(t: (key: keyof Translations) => string): Record<string, ModuleConfig> {
  return {
    transport: {
      title: t("transportOperation"),
      subtitle: "",
      columns: [],
    },
    "transport-stats": {
      title: t("transportStats"),
      subtitle: t("transportStatsSubtitle"),
      columns: [],
    },
    "mh-report": {
      title: t("mhReport"),
      subtitle: t("mhReportSubtitle"),
      columns: [],
    },
    "vehicle-performance": {
      title: t("vehiclePerformance"),
      subtitle: t("vehiclePerformanceSubtitle"),
      columns: [],
    },
    "manpower-planning": {
      title: t("manpowerPlanning"),
      subtitle: t("manpowerPlanningSubtitle"),
      columns: [],
    },
    "delivery-points": {
      title: t("deliveryPoints"),
      subtitle: t("deliveryPointsSubtitle"),
      columns: [],
    },
    "fix-flush": {
      title: t("fixFlushStatus"),
      subtitle: t("fixFlushSubtitle"),
      columns: [
        { key: "code", label: t("colFleetId") },
        { key: "name", label: t("colMaintenanceAction") },
        { key: "location", label: t("colWorkshopBay") },
        { key: "qty", label: t("colOperatingHours") },
        { key: "unit", label: t("colUnit") },
        { key: "status", label: t("colStatus") },
      ],
    },
    "pm-schedule": {
      title: t("pmSchedule"),
      subtitle: t("pmScheduleSubtitle"),
      columns: [],
    },
    "tire-stock": {
      title: t("tireStockManagement"),
      subtitle: t("tireStockSubtitle"),
      columns: [],
    },
    "pre-start": {
      title: t("preStartInspection"),
      subtitle: t("preStartSubtitle"),
      columns: [],
    },
    vehicles: {
      title: t("vehicleManagement"),
      subtitle: t("vehiclesSubtitle"),
      columns: [],
    },
    employees: {
      title: t("employeeManagement"),
      subtitle: t("employeesSubtitle"),
      columns: [],
    },
    fuel: {
      title: t("fuelManagement"),
      subtitle: t("fuelSubtitle"),
      columns: [
        { key: "code", label: t("colVehicleId") },
        { key: "name", label: t("colVehicleDesc") },
        { key: "location", label: t("colDispenserStation") },
        { key: "qty", label: t("colFuelStockUsage") },
        { key: "unit", label: t("colUnit") },
        { key: "status", label: t("colStatus") },
      ],
    },
    "ev-charging": {
      title: t("evCharging"),
      subtitle: t("evChargingSubtitle"),
      columns: [],
    },
    slit: {
      title: t("slitFilm"),
      subtitle: t("slitSubtitle"),
      columns: [
        { key: "code", label: t("colMaterialCode") },
        { key: "name", label: t("colMaterialDesc") },
        { key: "location", label: t("colStorageLocation") },
        { key: "qty", label: t("colStockQty") },
        { key: "unit", label: t("colUom") },
        { key: "status", label: t("colStatus") },
      ],
    },
    rm: {
      title: t("rmSteelSheet"),
      subtitle: t("rmSubtitle"),
      columns: [
        { key: "code", label: t("colMaterialCode") },
        { key: "name", label: t("colMaterialDesc") },
        { key: "location", label: t("colStorageLocation") },
        { key: "qty", label: t("colStockQty") },
        { key: "unit", label: t("colUom") },
        { key: "status", label: t("colStatus") },
      ],
    },
    coil: {
      title: t("coilManagement"),
      subtitle: t("coilSubtitle"),
      columns: [
        { key: "code", label: t("colMaterialCode") },
        { key: "name", label: t("colMaterialDesc") },
        { key: "location", label: t("colStorageLocation") },
        { key: "qty", label: t("colStockQty") },
        { key: "unit", label: t("colUom") },
        { key: "status", label: t("colStatus") },
      ],
    },
    admin: {
      title: t("adminWorkforce"),
      subtitle: t("adminSubtitle"),
      columns: [
        { key: "code", label: t("colEmployeeId") },
        { key: "name", label: t("colEmployeeName") },
        { key: "location", label: t("colDepartment") },
        { key: "qty", label: t("colWorkingHours") },
        { key: "unit", label: t("colUnit") },
        { key: "status", label: t("colStatus") },
      ],
    },
  };
}

const SIDEBAR_IMAGES: Record<string, string> = {
  dashboard: "/assets/sidebar/bg_overview.png",
  materialHandling: "/assets/sidebar/bg_forklift.png",
  slit: "/assets/aistudio/header_banner_clean.png",
  rm: "/assets/sidebar/bg_sheet.png",
  coil: "/assets/sidebar/bg_coil.png",
  admin: "/assets/sidebar/bg_admin.png",
};

const HEADER_PRODUCTS = [
  {
    id: "coil",
    nameTh: "เหล็กม้วน (Steel Coil)",
    nameEn: "Steel Coil",
    image: "/assets/sidebar/bg_coil.png",
  },
  {
    id: "slit",
    nameTh: "เหล็กสลิต / ฟิล์ม (Slit Steel)",
    nameEn: "Slit Steel / Film",
    image: "/assets/aistudio/header_banner_clean.png",
  },
  {
    id: "sheet",
    nameTh: "เหล็กแผ่น RM (RM Steel Sheet)",
    nameEn: "RM Steel Sheet",
    image: "/assets/sidebar/bg_sheet.png",
  },
];

const HEADER_NAV_ITEMS = [
  {
    id: "coil",
    labelTh: "เหล็กม้วน",
    labelEn: "Steel Coil",
    icon: Disc,
  },
  {
    id: "slit",
    labelTh: "เหล็กสลิต",
    labelEn: "Slit Steel",
    icon: Layers,
  },
  {
    id: "rm",
    labelTh: "เหล็กแผ่น",
    labelEn: "Steel Sheet",
    icon: Sheet,
  },
  {
    id: "transport",
    labelTh: "รถโฟล์คลิฟท์",
    labelEn: "Forklift",
    icon: Truck,
  },
  {
    id: "admin",
    labelTh: "Admin",
    labelEn: "Admin",
    icon: Settings,
  },
];

const INITIAL_INVENTORY: RecordItem[] = [];

const INITIAL_FLEET: RecordItem[] = [];

const INITIAL_EMPLOYEES: RecordItem[] = [];

const INITIAL_TRANSACTIONS: TransactionItem[] = [];

function StatusBadge({ value }: { value: string }) {
  const { language } = useLanguage();
  const className = value.replaceAll(" ", "-");
  const displayLabel = STATUS_LABELS[value]?.[language] || value;
  return <span className={`status ${className}`}>{displayLabel}</span>;
}

function KpiCard({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}

function PanelHeaderComponent({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel-header">
      <div>
        <div className="panel-title">{title}</div>
        {subtitle && <div className="panel-subtitle">{subtitle}</div>}
      </div>
      {action}
    </div>
  );
}

function DataTable({
  columns,
  rows,
  onSelect,
}: {
  columns: ColumnConfig[];
  rows: RecordItem[];
  onSelect?: (item: RecordItem) => void;
}) {
  const { t } = useLanguage();
  const [sort, setSort] = useState<{
    key: keyof RecordItem;
    direction: "asc" | "desc";
  }>({
    key: "code",
    direction: "asc",
  });

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];

      const comparison =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av ?? "").localeCompare(String(bv ?? ""));

      return sort.direction === "asc" ? comparison : -comparison;
    });
  }, [rows, sort]);

  return (
    <>
      {/* Desktop Table View */}
      <div className="table-wrap hidden sm:block">
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={String(column.key)}>
                  <button
                    className="sort-button"
                    onClick={() =>
                      setSort((current) => ({
                        key: column.key,
                        direction:
                          current.key === column.key && current.direction === "asc"
                            ? "desc"
                            : "asc",
                      }))
                    }
                  >
                    {column.label}
                    {sort.key === column.key ? (
                      sort.direction === "asc" ? " ↑" : " ↓"
                    ) : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {sortedRows.map((row) => (
              <tr
                key={row.id}
                onClick={() => onSelect?.(row)}
                title="Click to view details"
              >
                {columns.map((column) => (
                  <td key={String(column.key)}>
                    {column.key === "code" ? (
                      <span className="code">{row[column.key]}</span>
                    ) : column.key === "status" ? (
                      <StatusBadge value={String(row[column.key])} />
                    ) : column.key === "qty" ? (
                      Number(row[column.key]).toLocaleString("en-US", {
                        maximumFractionDigits: 2,
                      })
                    ) : (
                      String(row[column.key] ?? "-")
                    )}
                  </td>
                ))}
              </tr>
            ))}

            {sortedRows.length === 0 && (
              <tr>
                <td colSpan={columns.length}>
                  <div className="empty">
                    {t("noMatchingRecords")}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List View (< 640px) */}
      <div className="block sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {sortedRows.map((row) => (
          <div
            key={row.id}
            onClick={() => onSelect?.(row)}
            className="p-3 hover:bg-slate-50 dark:hover:bg-[#142340] cursor-pointer transition-colors space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="code text-xs font-mono font-bold text-sky-600 dark:text-sky-400">{row.code}</span>
              <StatusBadge value={String(row.status)} />
            </div>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
              {row.name}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono pt-0.5">
              <span>📍 {row.location || "-"}</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {Number(row.qty || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} {row.unit || ""}
              </span>
            </div>
          </div>
        ))}
        {sortedRows.length === 0 && (
          <div className="empty p-4 text-center text-xs text-slate-400">
            {t("noMatchingRecords")}
          </div>
        )}
      </div>
    </>
  );
}


function DashboardView({
  inventory,
  transactions,
  vehicles = [],
  employeeRoster = [],
  officerAssignments: _officerAssignments = [],
  canNavigate,
  onNavigate,
  onSelectRecord,
}: {
  inventory: RecordItem[];
  transactions: TransactionItem[];
  vehicles?: Vehicle[];
  employeeRoster?: Employee[];
  officerAssignments?: VehicleAssignment[];
  canNavigate?: (menuId: string) => boolean;
  onNavigate: (module: string) => void;
  onSelectRecord: (item: RecordItem) => void;
}) {
  const { translations } = useLanguage();

  const pending = useMemo(
    () =>
      transactions.reduce(
        (count, item) => (item.status === "Pending" || item.status === "Attention" ? count + 1 : count),
        0
      ),
    [transactions]
  );

  // Consolidate all inventory-based KPI calculations (Top KPI, Coil, Slit, RM) into a single memoized pass
  const {
    stockRecords,
    totalStock,
    coilTotalQty,
    coilTotalCount,
    coilAvailableQty,
    coilAvailableCount,
    cl1Qty,
    cl2Qty,
    coilCapacity,
    coilPercent,
    slitTotalQty,
    slitTotalCount,
    slitAvailableQty,
    slitAvailableCount,
    slitCheckStockQty,
    slitCheckStockCount,
    slitCapacity,
    slitPercent,
    rmItems,
    rmTotalQty,
    ss400Qty,
    spccQty,
    outOfStockRm,
    rmCapacity,
    rmPercent,
  } = useMemo(() => {
    let totalStockAcc = 0;

    // 1. Coil accumulators
    let coilQtyAcc = 0;
    let coilCountAcc = 0;
    let coilAvailQtyAcc = 0;
    let coilAvailCountAcc = 0;
    let cl1QtyAcc = 0;
    let cl2QtyAcc = 0;

    // 2. Slit accumulators
    let slitQtyAcc = 0;
    let slitCountAcc = 0;
    let slitAvailQtyAcc = 0;
    let slitAvailCountAcc = 0;
    let slitCheckQtyAcc = 0;
    let slitCheckCountAcc = 0;

    // 3. RM accumulators
    const rmList: RecordItem[] = [];
    let rmQtyAcc = 0;
    let ss400QtyAcc = 0;
    let spccQtyAcc = 0;
    const outOfStockRmList: RecordItem[] = [];

    for (let i = 0; i < inventory.length; i++) {
      const item = inventory[i];
      const qty = Number(item.qty || 0);

      if (item.module === "coil") {
        totalStockAcc += qty;
        coilCountAcc++;
        coilQtyAcc += qty;
        if (item.status === "Available") {
          coilAvailCountAcc++;
          coilAvailQtyAcc += qty;
        }
        if (item.location?.includes("CL1")) {
          cl1QtyAcc += qty;
        }
        if (item.location?.includes("CL2")) {
          cl2QtyAcc += qty;
        }
      } else if (item.module === "slit") {
        totalStockAcc += qty;
        slitCountAcc++;
        slitQtyAcc += qty;
        if (item.status === "Available") {
          slitAvailCountAcc++;
          slitAvailQtyAcc += qty;
        }
        if (item.status === "Check Stock" || item.status === "Inspection") {
          slitCheckCountAcc++;
          slitCheckQtyAcc += qty;
        }
      } else if (item.module === "rm") {
        totalStockAcc += qty;
        rmList.push(item);
        rmQtyAcc += qty;
        const upperName = item.name?.toUpperCase() || "";
        const upperCode = item.code?.toUpperCase() || "";
        if (upperName.includes("SS400") || upperCode.includes("SS400")) {
          ss400QtyAcc += qty;
        }
        if (upperName.includes("SPCC") || upperCode.includes("SPCC")) {
          spccQtyAcc += qty;
        }
        if (qty === 0 || item.status === "Out of Stock") {
          outOfStockRmList.push(item);
        }
      }
    }

    const coilCap = 400; // Design capacity Bay CL1 (250T) + Bay CL2 (150T)
    const slitCap = 160; // Design capacity for Bay WH1-A
    const rmCap = 120; // Design capacity for Bay WH1-B

    return {
      stockRecords: inventory.length,
      totalStock: totalStockAcc,
      coilTotalQty: coilQtyAcc,
      coilTotalCount: coilCountAcc,
      coilAvailableQty: coilAvailQtyAcc,
      coilAvailableCount: coilAvailCountAcc,
      cl1Qty: cl1QtyAcc,
      cl2Qty: cl2QtyAcc,
      coilCapacity: coilCap,
      coilPercent: Math.min(100, Math.round((coilQtyAcc / coilCap) * 100)),
      slitTotalQty: slitQtyAcc,
      slitTotalCount: slitCountAcc,
      slitAvailableQty: slitAvailQtyAcc,
      slitAvailableCount: slitAvailCountAcc,
      slitCheckStockQty: slitCheckQtyAcc,
      slitCheckStockCount: slitCheckCountAcc,
      slitCapacity: slitCap,
      slitPercent: Math.min(100, Math.round((slitQtyAcc / slitCap) * 100)),
      rmItems: rmList,
      rmTotalQty: rmQtyAcc,
      ss400Qty: ss400QtyAcc,
      spccQty: spccQtyAcc,
      outOfStockRm: outOfStockRmList,
      rmCapacity: rmCap,
      rmPercent: Math.min(100, Math.round((rmQtyAcc / rmCap) * 100)),
    };
  }, [inventory]);

  // 4. Material Handling (Fleet Status) Calculations
  const {
    totalFleetCount,
    readyFleetCount,
    maintenanceVehicles,
    fleetReadyPercent,
    displayForklifts,
  } = useMemo(() => {
    const totalCount = vehicles.length;
    let readyCount = 0;
    const maintList: Vehicle[] = [];
    const forkliftList: Vehicle[] = [];

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.operationalStatus === "Available" || v.status === "Available") {
        readyCount++;
      }
      if (v.operationalStatus === "Maintenance" || v.status === "Maintenance") {
        maintList.push(v);
      }
      if (isForkliftVehicle(v)) {
        forkliftList.push(v);
      }
    }

    return {
      totalFleetCount: totalCount,
      readyFleetCount: readyCount,
      maintenanceVehicles: maintList,
      fleetReadyPercent: totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0,
      displayForklifts: forkliftList.length > 0 ? forkliftList : vehicles.slice(0, 3),
    };
  }, [vehicles]);

  // 5. Admin & Workforce Calculations
  const {
    totalStaff,
    activeStaffCount,
    attendancePercent,
    allDrivers,
    activeDrivers,
    allWarehouseStaff,
    activeWarehouseStaff,
    allSupervisors,
    activeSupervisors,
  } = useMemo(() => {
    const totalCount = employeeRoster.length;
    let activeCount = 0;
    const driversAll: Employee[] = [];
    const driversActive: Employee[] = [];
    const whAll: Employee[] = [];
    const whActive: Employee[] = [];
    const supAll: Employee[] = [];
    const supActive: Employee[] = [];

    for (let i = 0; i < employeeRoster.length; i++) {
      const e = employeeRoster[i];
      const isActive = e.employmentStatus === "Active";
      if (isActive) {
        activeCount++;
      }
      if (isDriverRole(e.role)) {
        driversAll.push(e);
        if (isActive) driversActive.push(e);
      } else if (
        e.role === "Operator" ||
        e.role === "Inspector" ||
        e.role === "Sr.Inspector" ||
        e.role === "Officer" ||
        e.role === "Sr.Warehouse Officer"
      ) {
        whAll.push(e);
        if (isActive) whActive.push(e);
      } else if (e.role === "Supervisor" || e.role === "Assistant Manager" || e.role === "Manager") {
        supAll.push(e);
        if (isActive) supActive.push(e);
      }
    }

    return {
      totalStaff: totalCount,
      activeStaffCount: activeCount,
      attendancePercent: totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0,
      allDrivers: driversAll,
      activeDrivers: driversActive,
      allWarehouseStaff: whAll,
      activeWarehouseStaff: whActive,
      allSupervisors: supAll,
      activeSupervisors: supActive,
    };
  }, [employeeRoster]);

  return (
    <>
      {/* 4 KPIs Top Bar */}
      <div className="kpi-grid">
        <KpiCard
          label={translations.kpiInventoryRecords}
          value={stockRecords}
        />
        <KpiCard
          label={translations.kpiRecordedSteelStock}
          value={totalStock.toLocaleString("en-US", {
            maximumFractionDigits: 2,
          })}
        />
        <KpiCard
          label={translations.kpiTransactionsToday}
          value={transactions.length}
        />
        <KpiCard
          label={translations.kpiPendingActions}
          value={pending}
        />
      </div>

      {/* 1. หมวดสินค้าคงคลังและพื้นที่จัดเก็บ (Inventory & Space Utilization) - 3 คอลัมน์/การ์ด */}
      <div className="overview-category-header">
        <div className="overview-category-title">
          <Layers size={15} style={{ color: "#0284c7" }} />
          <span>{translations.categoryInventorySpace}</span>
        </div>
      </div>

      <div className="overview-3col-grid">
        {/* Card 1: Coil Management (เหล็กม้วน) */}
        <div className="overview-card" style={{ borderTop: "3px solid #0284c7" }}>
          <div className="overview-card-header">
            <div className="overview-card-title">
              <Disc size={15} style={{ color: "#0284c7" }} />
              <span>{translations.cardCoilTitle}</span>
            </div>
            <span className="overview-card-badge" style={{ background: "#e0f2fe", color: "#0369a1" }}>
              Bay CL1 / CL2
            </span>
          </div>

          <div className="overview-card-body">
            {coilTotalCount === 0 ? (
              <div className="empty" style={{ padding: "16px 0" }}>{translations.noMatchingRecords}</div>
            ) : (
              <>
                <div className="overview-metrics-row">
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">{translations.totalStockTonLabel}</span>
                    <span className="overview-metric-val">
                      {coilTotalQty.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>ตัน (TON)</span>
                    </span>
                  </div>
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">{translations.coilUnitsLabel}</span>
                    <span className="overview-metric-val">
                      {coilTotalCount}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>ม้วน (Coils)</span>
                    </span>
                  </div>
                </div>

                <div className="overview-progress-block">
                  <div className="overview-progress-header">
                    <span>{translations.spaceUtilizationLabel} (CL1/CL2)</span>
                    <span style={{ color: "#0284c7", fontWeight: 700 }}>{coilPercent}%</span>
                  </div>
                  <div className="progress">
                    <div style={{ width: `${coilPercent}%`, background: "#0284c7" }} />
                  </div>
                  <div className="overview-progress-sub">
                    <span>CL1: {cl1Qty.toFixed(1)} T | CL2: {cl2Qty.toFixed(1)} T</span>
                    <span>ความจุรวม: {coilCapacity} T</span>
                  </div>
                </div>

                <div className="overview-status-row">
                  <span className="overview-row-label">{translations.readyToDispatchLabel}:</span>
                  <span style={{ fontWeight: 700, color: "#059669" }}>
                    {coilAvailableQty.toFixed(1)} ตัน ({coilAvailableCount} ม้วน)
                  </span>
                </div>
              </>
            )}
          </div>

          {(!canNavigate || canNavigate("coil")) && (
            <div className="overview-card-footer">
              <button className="overview-jump-btn" onClick={() => onNavigate("coil")}>
                <span>{translations.viewModuleDetail}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>

        {/* Card 2: Slit / Film (เหล็กสลิต/ฟิล์ม) */}
        <div className="overview-card" style={{ borderTop: "3px solid #0d9488" }}>
          <div className="overview-card-header">
            <div className="overview-card-title">
              <Layers size={15} style={{ color: "#0d9488" }} />
              <span>{translations.cardSlitTitle}</span>
            </div>
            <span className="overview-card-badge" style={{ background: "#ccfbf1", color: "#0f766e" }}>
              Bay WH1-A
            </span>
          </div>

          <div className="overview-card-body">
            {slitTotalCount === 0 ? (
              <div className="empty" style={{ padding: "16px 0" }}>{translations.noMatchingRecords}</div>
            ) : (
              <>
                <div className="overview-metrics-row">
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">{translations.totalStockTonLabel}</span>
                    <span className="overview-metric-val">
                      {slitTotalQty.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>ตัน (TON)</span>
                    </span>
                  </div>
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">{translations.rollUnitsLabel}</span>
                    <span className="overview-metric-val">
                      {slitTotalCount}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>แถบ</span>
                    </span>
                  </div>
                </div>

                <div className="overview-progress-block">
                  <div className="overview-progress-header">
                    <span>{translations.spaceUtilizationLabel} (WH1-A)</span>
                    <span style={{ color: "#0d9488", fontWeight: 700 }}>{slitPercent}%</span>
                  </div>
                  <div className="progress">
                    <div style={{ width: `${slitPercent}%`, background: "#0d9488" }} />
                  </div>
                  <div className="overview-progress-sub">
                    <span>สต็อกจริง: {slitTotalQty.toFixed(1)} T</span>
                    <span>ความจุรวม: {slitCapacity} T</span>
                  </div>
                </div>

                <div className="overview-status-chips-list">
                  <div className="overview-status-row">
                    <span className="overview-row-label">พร้อมใช้งาน (Available):</span>
                    <span style={{ fontWeight: 700, color: "#059669" }}>
                      {slitAvailableQty.toFixed(1)} T ({slitAvailableCount} รายการ)
                    </span>
                  </div>
                  <div className="overview-status-row">
                    <span className="overview-row-label">รอตรวจนับ (Check Stock):</span>
                    <span style={{ fontWeight: 700, color: slitCheckStockCount > 0 ? "#d97706" : "#64748b" }}>
                      {slitCheckStockQty.toFixed(1)} T ({slitCheckStockCount} รายการ)
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          {(!canNavigate || canNavigate("slit")) && (
            <div className="overview-card-footer">
              <button className="overview-jump-btn" onClick={() => onNavigate("slit")}>
                <span>{translations.viewModuleDetail}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>

        {/* Card 3: RM - Steel Sheet (เหล็กแผ่น RM) */}
        <div className="overview-card" style={{ borderTop: "3px solid #f59e0b" }}>
          <div className="overview-card-header">
            <div className="overview-card-title">
              <Sheet size={15} style={{ color: "#f59e0b" }} />
              <span>{translations.cardRmTitle}</span>
            </div>
            <span className="overview-card-badge" style={{ background: "#fef3c7", color: "#b45309" }}>
              Bay WH1-B
            </span>
          </div>

          <div className="overview-card-body">
            {rmItems.length === 0 ? (
              <div className="empty" style={{ padding: "16px 0" }}>{translations.noMatchingRecords}</div>
            ) : (
              <>
                <div className="overview-metrics-row">
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">SS400 (Hot Rolled)</span>
                    <span className="overview-metric-val">
                      {ss400Qty.toFixed(1)}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>ตัน</span>
                    </span>
                  </div>
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">SPCC (Cold Rolled)</span>
                    <span className="overview-metric-val" style={{ color: spccQty === 0 ? "#dc2626" : "#0f172a" }}>
                      {spccQty.toFixed(1)}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>ตัน</span>
                    </span>
                  </div>
                </div>

                <div className="overview-progress-block">
                  <div className="overview-progress-header">
                    <span>{translations.spaceUtilizationLabel} (WH1-B)</span>
                    <span style={{ color: "#f59e0b", fontWeight: 700 }}>{rmPercent}%</span>
                  </div>
                  <div className="progress">
                    <div style={{ width: `${rmPercent}%`, background: "#f59e0b" }} />
                  </div>
                  <div className="overview-progress-sub">
                    <span>สต็อกจริง: {rmTotalQty.toFixed(1)} T</span>
                    <span>ความจุรวม: {rmCapacity} T</span>
                  </div>
                </div>

                {outOfStockRm.length > 0 ? (
                  <div className="overview-alert-box out-of-stock">
                    <AlertTriangle size={14} style={{ flexShrink: 0, color: "#dc2626" }} />
                    <span>
                      <strong>{translations.outOfStockWarning}:</strong>{" "}
                      {outOfStockRm.map((i) => (i.name.includes("SPCC") ? "SPCC (Cold Rolled)" : i.name)).join(", ")} (0 ตัน)
                    </span>
                  </div>
                ) : (
                  <div className="overview-alert-box in-stock">
                    <CheckCircle2 size={14} style={{ color: "#16a34a" }} />
                    <span>{translations.noOutOfStock}</span>
                  </div>
                )}
              </>
            )}
          </div>

          {(!canNavigate || canNavigate("rm")) && (
            <div className="overview-card-footer">
              <button className="overview-jump-btn" onClick={() => onNavigate("rm")}>
                <span>{translations.viewModuleDetail}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. หมวดยานพาหนะและกำลังพล (Fleet & Workforce Operations) - 2 คอลัมน์/การ์ด */}
      <div className="overview-category-header">
        <div className="overview-category-title">
          <Truck size={15} style={{ color: "#0d9488" }} />
          <span>{translations.categoryFleetWorkforce}</span>
        </div>
      </div>

      <div className="overview-2col-grid">
        {/* Card 4: Material Handling (สถานะและความพร้อมของรถ) */}
        <div className="overview-card" style={{ borderTop: "3px solid #2563eb" }}>
          <div className="overview-card-header">
            <div className="overview-card-title">
              <Truck size={15} style={{ color: "#2563eb" }} />
              <span>{translations.cardMaterialHandlingTitle}</span>
            </div>
            <span className="overview-card-badge" style={{ background: "#dbeafe", color: "#1d4ed8" }}>
              Fleet Hub
            </span>
          </div>

          <div className="overview-card-body">
            {totalFleetCount === 0 ? (
              <div className="empty" style={{ padding: "16px 0" }}>{translations.noMatchingRecords}</div>
            ) : (
              <>
                <div className="overview-metrics-row">
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">{translations.fleetReadyRateLabel}</span>
                    <span className="overview-metric-val" style={{ color: "#2563eb" }}>
                      {fleetReadyPercent}%
                    </span>
                  </div>
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">ความพร้อมใช้งาน (Ready / Total)</span>
                    <span className="overview-metric-val">
                      {readyFleetCount} / {totalFleetCount}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>คัน</span>
                    </span>
                  </div>
                </div>

                <div className="overview-status-row overview-prestart-box">
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <ShieldCheck size={14} style={{ color: "#16a34a" }} />
                    <strong>{translations.dailyPrestartResultLabel}:</strong>
                  </span>
                  <span style={{ fontWeight: 700 }}>
                    พร้อมใช้งาน {readyFleetCount} คัน {maintenanceVehicles.length > 0 && `(ซ่อมบำรุง ${maintenanceVehicles.length} คัน)`}
                  </span>
                </div>

                <div>
                  <div className="overview-section-label">
                    {translations.individualForkliftStatusLabel}
                  </div>
                  <div className="overview-status-chips-list">
                    {displayForklifts.map((veh) => {
                      const isAvail = veh.operationalStatus === "Available" || veh.status === "Available";
                      const isMaint = veh.operationalStatus === "Maintenance" || veh.status === "Maintenance";
                      const isInUse = veh.operationalStatus === "In Use";
                      return (
                        <div key={veh.id || veh.vehicleId} className="overview-vehicle-chip">
                          <span className="overview-vehicle-name">
                            {veh.vehicleId || veh.number} · <span className="overview-vehicle-desc">{veh.description || veh.type}</span>
                          </span>
                          {isAvail && (
                            <span className="overview-chip-badge avail">
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />
                              พร้อมใช้งาน
                            </span>
                          )}
                          {isMaint && (
                            <span className="overview-chip-badge maint">
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />
                              แจ้งซ่อม/ไฮดรอลิก
                            </span>
                          )}
                          {isInUse && (
                            <span className="overview-chip-badge inuse">
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor" }} />
                              อยู่ระหว่างใช้งาน
                            </span>
                          )}
                          {!isAvail && !isMaint && !isInUse && (
                            <span className="overview-chip-badge" style={{ color: "#64748b" }}>
                              {veh.operationalStatus || veh.status}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {(!canNavigate || canNavigate("vehicles")) && (
            <div className="overview-card-footer">
              <button className="overview-jump-btn" onClick={() => onNavigate("vehicles")}>
                <span>{translations.viewModuleDetail}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>

        {/* Card 5: Admin & Workforce (สถิติการมาทำงาน) */}
        <div className="overview-card" style={{ borderTop: "3px solid #7c3aed" }}>
          <div className="overview-card-header">
            <div className="overview-card-title">
              <Users size={15} style={{ color: "#7c3aed" }} />
              <span>{translations.cardAdminWorkforceTitle}</span>
            </div>
            <span className="overview-card-badge" style={{ background: "#f3e8ff", color: "#6b21a8" }}>
              Workforce
            </span>
          </div>

          <div className="overview-card-body">
            {totalStaff === 0 ? (
              <div className="empty" style={{ padding: "16px 0" }}>{translations.noMatchingRecords}</div>
            ) : (
              <>
                <div className="overview-metrics-row">
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">{translations.dailyAttendanceRateLabel}</span>
                    <span className="overview-metric-val" style={{ color: "#7c3aed" }}>
                      {attendancePercent}%
                    </span>
                  </div>
                  <div className="overview-metric-item">
                    <span className="overview-metric-label">เข้ากะจริง / ทั้งหมด</span>
                    <span className="overview-metric-val">
                      {activeStaffCount} / {totalStaff}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginLeft: 4 }}>คน</span>
                    </span>
                  </div>
                </div>

                <div className="overview-status-row overview-shift-box">
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Clock size={14} style={{ color: "#0284c7" }} />
                    <strong>{translations.currentShiftLabel}:</strong>
                  </span>
                  <span style={{ fontWeight: 700, color: "#0284c7" }}>
                    กะที่ 1 (Day Shift 08:00 - 16:00)
                  </span>
                </div>

                <div>
                  <div className="overview-section-label">
                    {translations.onDutyVsTargetLabel}
                  </div>
                  <div className="overview-status-chips-list">
                    <div className="overview-status-row">
                      <span className="overview-row-label">{translations.forkliftDriversLabel}</span>
                      <span style={{ fontWeight: 700, color: "#059669" }}>
                        {activeDrivers.length} / {allDrivers.length} คน ({allDrivers.length > 0 ? Math.round((activeDrivers.length / allDrivers.length) * 100) : 100}%)
                      </span>
                    </div>
                    <div className="overview-status-row">
                      <span className="overview-row-label">{translations.warehouseStaffLabel}</span>
                      <span style={{ fontWeight: 700, color: "#0284c7" }}>
                        {activeWarehouseStaff.length} / {allWarehouseStaff.length} คน
                      </span>
                    </div>
                    <div className="overview-status-row">
                      <span className="overview-row-label">{translations.supervisorsLabel}</span>
                      <span style={{ fontWeight: 700, color: "#7c3aed" }}>
                        {activeSupervisors.length} / {allSupervisors.length} คน
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {(!canNavigate || canNavigate("employees") || canNavigate("admin")) && (
            <div className="overview-card-footer">
              <button
                className="overview-jump-btn"
                onClick={() => onNavigate(canNavigate?.("admin") ? "admin" : "employees")}
              >
                <span>{translations.viewModuleDetail}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>


      <section className="panel">
        <PanelHeaderComponent
          title={translations.inventorySnapshot}
        />

        <DataTable
          columns={[
            { key: "code", label: translations.colMaterialCode },
            { key: "name", label: translations.colMaterialDesc },
            { key: "location", label: translations.colStorageLocation },
            { key: "qty", label: translations.colStockQty },
            { key: "unit", label: translations.colUom },
            { key: "status", label: translations.colStatus },
          ]}
          rows={inventory.filter((item) =>
            ["slit", "rm", "coil"].includes(item.module)
          )}
          onSelect={onSelectRecord}
        />
      </section>
    </>
  );
}

function ModulePage({
  module,
  rows,
  onAdd,
  onSelect,
  onNavigate,
}: {
  module: string;
  rows: RecordItem[];
  onAdd: () => void;
  onSelect: (item: RecordItem) => void;
  onNavigate?: (module: string) => void;
}) {
  const { language, translations, t } = useLanguage();
  const info = useMemo(() => getModuleInfo(t)[module] || {
    title: module,
    subtitle: "",
    columns: [],
  }, [t, module]);

  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      const text = [row.code, row.name, row.location, row.status]
        .join(" ")
        .toLowerCase();

      const matchesKeyword = text.includes(keyword.toLowerCase());
      const matchesStatus =
        statusFilter === "All" || row.status === statusFilter;

      return matchesKeyword && matchesStatus;
    });
  }, [rows, keyword, statusFilter]);

  const availableStatuses = useMemo(() => {
    return Array.from(new Set(rows.map((row) => row.status)));
  }, [rows]);

  const availableCount = rows.filter((r) => r.status === "Available" || r.status === "Present").length;
  const attentionCount = rows.filter((r) =>
    ["Pending", "Attention", "Check Stock", "Maintenance", "On Leave"].includes(r.status)
  ).length;

  return (
    <>
      {(module === "material" || module === "fuel") && onNavigate && (
        <div
          className="panel"
          style={{
            padding: "12px 18px",
            marginBottom: 16,
            background: "#edf7fb",
            borderColor: "#c2e2f0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ClipboardCheck size={20} color="#087eaf" />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#1e3648" }}>
                {translations.dailyAssignmentTitle}
              </div>
              <div style={{ fontSize: 11, color: "#526875" }}>
                {translations.dailyAssignmentDesc}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              className="button secondary"
              onClick={() => onNavigate("employees")}
              style={{ padding: "7px 12px", fontSize: 11, background: "#ffffff" }}
            >
              <UserCheck size={13} color="#087eaf" />
              {translations.employeeRosterBtn}
            </button>
            <button
              className="button secondary"
              onClick={() => onNavigate("vehicles")}
              style={{ padding: "7px 12px", fontSize: 11, background: "#ffffff" }}
            >
              <Truck size={13} color="#087eaf" />
              {translations.fleetVehiclesBtn}
            </button>
            <button
              className="button"
              onClick={() => onNavigate("assignment")}
              style={{ padding: "7px 14px", fontSize: 11 }}
            >
              <ClipboardCheck size={13} />
              {translations.dailyAssignmentBtn}
            </button>
          </div>
        </div>
      )}

      <div className="kpi-grid">
        <KpiCard
          label={translations.kpiTotalRecords}
          value={rows.length}
          note={translations.kpiTotalRecordsModule}
        />

        <KpiCard
          label={translations.kpiAvailableActive}
          value={availableCount}
          note={translations.kpiReadyForOperations}
        />

        <KpiCard
          label={translations.kpiPendingAttention}
          value={attentionCount}
          note={translations.kpiRequiresAttention}
        />

        <KpiCard
          label={translations.kpiDisplayedRecords}
          value={filteredRows.length}
          note={translations.kpiFilteredMatchCount}
        />
      </div>

      <section className="panel">
        <PanelHeaderComponent
          title={translations.dataManagement}
          subtitle={`${info.title} · ${info.subtitle}`}
          action={
            <button className="button" onClick={onAdd}>
              <Plus size={14} />
              {translations.newEntry}
            </button>
          }
        />

        <div className="filterbar">
          <div style={{ position: "relative", flex: 1, minWidth: "220px", display: "flex", alignItems: "center" }}>
            <Search size={14} style={{ position: "absolute", left: 10, color: "#82919c" }} />
            <input
              className="field search-field"
              style={{ paddingLeft: 30 }}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={translations.searchPlaceholder}
              aria-label="Search records"
            />
          </div>

          <select
            className="field"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status"
          >
            <option value="All">{translations.allStatuses}</option>
            {availableStatuses.map((status) => (
              <option value={status} key={status}>
                {STATUS_LABELS[status]?.[language] || status}
              </option>
            ))}
          </select>

          <button
            className="button secondary"
            onClick={() => {
              setKeyword("");
              setStatusFilter("All");
            }}
          >
            <RotateCcw size={13} />
            {translations.resetFilters}
          </button>
        </div>

        <DataTable
          columns={info.columns}
          rows={filteredRows}
          onSelect={onSelect}
        />

        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid #e7ecef",
            color: "#71818c",
            fontSize: 11,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>
            {t("showingRecords", { count: filteredRows.length, total: rows.length })}
          </span>
          <span style={{ fontSize: 10 }}>{translations.updatedRealtime}</span>
        </div>
      </section>

      <div className="notice">
        <Info size={16} />
        <div>
          <strong>{translations.operationalNotice}</strong> {translations.operationalNoticeBody}
        </div>
      </div>
    </>
  );
}

function EntryModal({
  module,
  onClose,
  onSave,
}: {
  module: string;
  onClose: () => void;
  onSave: (form: {
    code: string;
    name: string;
    location: string;
    qty: number;
    unit: string;
    status: string;
    module: string;
  }) => void;
}) {
  const { translations, t } = useLanguage();
  const defaultUnit = module === "admin" ? "HRS" : module === "material" ? "L" : "TON";
  const defaultStatus = module === "admin" ? "Present" : "Available";

  const [form, setForm] = useState({
    code: "",
    name: "",
    location: "",
    qty: "",
    unit: defaultUnit,
    status: defaultStatus,
  });

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const info = useMemo(() => getModuleInfo(t)[module] || { title: module }, [t, module]);

  const update = (key: string, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (errorMessage) setErrorMessage(null);
  };

  function submit(event: React.FormEvent) {
    event.preventDefault();

    if (!form.code.trim()) {
      setErrorMessage(translations.errorRequiredCode);
      return;
    }
    if (!form.name.trim()) {
      setErrorMessage(translations.errorRequiredName);
      return;
    }
    if (!form.location.trim()) {
      setErrorMessage(translations.errorRequiredLocation);
      return;
    }
    if (form.qty === "" || !Number.isFinite(Number(form.qty)) || Number(form.qty) < 0) {
      setErrorMessage(translations.errorRequiredQty);
      return;
    }

    onSave({
      ...form,
      qty: Number(form.qty),
      module,
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="panel-header" style={{ padding: "14px 20px" }}>
          <div>
            <div className="panel-title">{translations.createNewEntry}</div>
            <div className="panel-subtitle">{info.title}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: "transparent", border: 0, color: "#64748b", padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {errorMessage && (
            <div className="modal-error">
              <AlertTriangle size={16} />
              <span>{errorMessage}</span>
            </div>
          )}

          <label className="form-field">
            {module === "material"
              ? "Vehicle ID / Code"
              : module === "admin"
              ? "Employee ID"
              : "Material Code (e.g. SL-003, RM-005)"}
            <input
              className="field"
              value={form.code}
              placeholder={module === "admin" ? "EMP-004" : module === "material" ? "FL-003" : "SL-003"}
              onChange={(e) => update("code", e.target.value)}
              required
            />
          </label>

          <label className="form-field">
            {module === "admin" ? "Employee Name & Title" : "Description / Specification"}
            <input
              className="field"
              value={form.name}
              placeholder={
                module === "admin"
                  ? "Narong Wittaya (Machine Operator)"
                  : module === "material"
                  ? "Nissan 2.5T Forklift"
                  : "Cold Rolled Coil 1.5mm x 400mm"
              }
              onChange={(e) => update("name", e.target.value)}
              required
            />
          </label>

          <label className="form-field">
            {module === "admin" ? "Department / Assigned Zone" : "Storage Location / Bay"}
            <input
              className="field"
              value={form.location}
              placeholder={module === "admin" ? "Film" : "WH1-C03"}
              onChange={(e) => update("location", e.target.value)}
              required
            />
          </label>

          <label className="form-field">
            {module === "admin" ? "Working Hours" : module === "material" ? "Fuel / Battery Level" : "Quantity"}
            <input
              className="field"
              type="number"
              min="0"
              step="any"
              value={form.qty}
              placeholder="0.00"
              onChange={(e) => update("qty", e.target.value)}
              required
            />
          </label>

          <label className="form-field">
            {translations.uomFieldLabel}
            <select
              className="field"
              value={form.unit}
              onChange={(e) => update("unit", e.target.value)}
            >
              <option value="TON">TON (ตัน)</option>
              <option value="KG">KG (กิโลกรัม)</option>
              <option value="PCS">PCS (ชิ้น)</option>
              <option value="L">L (ลิตร)</option>
              <option value="HRS">HRS (ชั่วโมง)</option>
              <option value="UNIT">UNIT (คัน/เครื่อง)</option>
            </select>
          </label>

          <label className="form-field">
            {translations.statusFieldLabel}
            <select
              className="field"
              value={form.status}
              onChange={(e) => update("status", e.target.value)}
            >
              {module === "admin" ? (
                <>
                  <option value="Present">Present (มาปฏิบัติงาน)</option>
                  <option value="Overtime">Overtime (ทำโอที)</option>
                  <option value="On Leave">On Leave (ลาหยุด)</option>
                </>
              ) : module === "material" ? (
                <>
                  <option value="Available">Available (พร้อมใช้งาน)</option>
                  <option value="Maintenance">Maintenance (ซ่อมบำรุง)</option>
                  <option value="Attention">Attention (ต้องตรวจสอบ)</option>
                </>
              ) : (
                <>
                  <option value="Available">Available (พร้อมจ่าย/ขาย)</option>
                  <option value="Pending">Pending (รอดำเนินการ)</option>
                  <option value="Check Stock">Check Stock (ต้องตรวจนับ)</option>
                  <option value="Out of Stock">Out of Stock (สินค้าหมด)</option>
                </>
              )}
            </select>
          </label>
        </div>

        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            {translations.cancel}
          </button>
          <button type="submit" className="button">
            {translations.saveEntry}
          </button>
        </div>
      </form>
    </div>
  );
}

function LiveClock() {
  const [currentTime, setCurrentTime] = useState(() => {
    const now = new Date();
    return now.toLocaleDateString("en-GB") + " " + now.toLocaleTimeString("en-GB");
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setCurrentTime(now.toLocaleDateString("en-GB") + " " + now.toLocaleTimeString("en-GB"));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span className="topbar-clock-text hidden xl:inline">
      {currentTime}
    </span>
  );
}

function WmsApp({
  employeeRoster,
  onUpdateEmployeeRoster,
  employeeSyncStatus,
  onRetrySyncEmployees,
}: {
  employeeRoster: Employee[];
  onUpdateEmployeeRoster: (updated: Employee[]) => void;
  employeeSyncStatus: WmsEmployeeSyncStatus;
  onRetrySyncEmployees: () => Promise<void>;
}) {
  const { language, setLanguage, t, translations } = useLanguage();
  const {
    currentUser,
    openSwitchUserModal,
    canAccessMenu,
    canAccessSubMenu,
    canPerformAction,
    rbacPermissions,
    getFirstPermittedDestination,
    recordActivity,
  } = useAuth();

  const parseHashRoute = (rawHash: string): { menu?: string; tab?: string } | null => {
    const cleaned = String(rawHash || "").replace(/^#/, "").trim();
    if (!cleaned) return null;
    if (cleaned.includes("menu=")) {
      const params = new URLSearchParams(cleaned);
      const menu = params.get("menu")?.trim() || undefined;
      const tab = params.get("tab")?.trim() || undefined;
      return menu ? { menu, tab } : null;
    }
    const [menuPart, tabPart] = cleaned.split("/");
    return menuPart ? { menu: menuPart.trim(), tab: tabPart?.trim() || undefined } : null;
  };

  const initialHashRoute = useMemo(() => {
    if (typeof window === "undefined") return null;
    return parseHashRoute(window.location.hash);
  }, []);

  const initialDestination = useMemo(
    () => getFirstPermittedDestination(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [active, setActive] = useState<string>(
    () => initialHashRoute?.menu || initialDestination.activeMenu
  );
  const [explicitRouteAttempt, setExplicitRouteAttempt] = useState<boolean>(
    () => Boolean(initialHashRoute?.menu)
  );
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      const saved = localStorage.getItem("tmt_wms_theme");
      if (saved === "light" || saved === "dark") {
        return saved;
      }
    } catch {
      // fallback
    }
    return "dark";
  });

  useEffect(() => {
    try {
      localStorage.setItem("tmt_wms_theme", theme);
      document.documentElement.setAttribute("data-theme", theme);
      document.documentElement.classList.toggle("dark", theme === "dark");
      document.body.style.backgroundColor = theme === "dark" ? "#0b1329" : "#f4f7fa";
    } catch {
      // fallback
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };
  const [materialHandlingExpanded, setMaterialHandlingExpanded] = useState<boolean>(false);
  const [isMhUnlocked, setIsMhUnlocked] = useState<boolean>(() =>
    loadMaterialHandlingUnlockedState()
  );
  const [mhLockPromptTarget, setMhLockPromptTarget] = useState<{
    menuId: string;
    label?: string;
    expandSidebarGroup?: boolean;
  } | null>(null);
  const [warehouseInventoryExpanded, setWarehouseInventoryExpanded] = useState<boolean>(false);
  const [slitMenuExpanded, setSlitMenuExpanded] = useState<boolean>(false);
  const [coilMenuExpanded, setCoilMenuExpanded] = useState<boolean>(false);
  const [rmMenuExpanded, setRmMenuExpanded] = useState<boolean>(false);
  const [adminMenuExpanded, setAdminMenuExpanded] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      if (typeof window.matchMedia === "function") {
        return window.matchMedia("(max-width: 768px)").matches;
      }
      return window.innerWidth <= 768;
    }
    return false;
  });
  const [slitMode, setSlitMode] = useState<"inbound" | "outbound" | "operator_receive" | "movement_history" | "relocate_layout" | "stock_balance" | "space_management" | "location_3d" | "return_warehouse" | "daily_report" | "equipment_inspection" | "workforce_management" | "transfer_car_report" | "tmt_recheck" | "tmt_recheck_report">(() => {
    if (initialHashRoute?.menu === "slit" && initialHashRoute.tab) {
      return initialHashRoute.tab as "inbound";
    }
    if (initialDestination.activeMenu === "slit" && initialDestination.subTab) {
      return initialDestination.subTab as "inbound";
    }
    return "inbound";
  });
  const [coilMode, setCoilMode] = useState<CoilModeTab>(() => {
    if (initialHashRoute?.menu === "coil" && initialHashRoute.tab) {
      return initialHashRoute.tab as CoilModeTab;
    }
    if (initialDestination.activeMenu === "coil" && initialDestination.subTab) {
      return initialDestination.subTab as CoilModeTab;
    }
    return "inbound";
  });
  const [rmMode, setRmMode] = useState<RmModeTab>(() => {
    if (initialHashRoute?.menu === "rm" && initialHashRoute.tab) {
      return initialHashRoute.tab as RmModeTab;
    }
    if (initialDestination.activeMenu === "rm" && initialDestination.subTab) {
      return initialDestination.subTab as RmModeTab;
    }
    return "inbound";
  });
  const [adminTab, setAdminTab] = useState<AdminWorkforceTab>(() => {
    if (initialHashRoute?.menu === "admin" && initialHashRoute.tab) {
      return initialHashRoute.tab as AdminWorkforceTab;
    }
    if (initialDestination.activeMenu === "admin" && initialDestination.subTab) {
      return initialDestination.subTab as AdminWorkforceTab;
    }
    return "workforce";
  });

  const navigateToDestination = (dest: { activeMenu: string; subTab?: string }) => {
    setExplicitRouteAttempt(false);
    setActive(dest.activeMenu);
    if (dest.activeMenu === "slit") {
      const permitted = getPermittedSubTabsForModule(rbacPermissions, "slit");
      const targetTab = dest.subTab || permitted[0] || "inbound";
      setSlitMode(targetTab as typeof slitMode);
    } else if (dest.activeMenu === "coil") {
      const permitted = getPermittedSubTabsForModule(rbacPermissions, "coil");
      const targetTab = dest.subTab || permitted[0] || "inbound";
      setCoilMode(targetTab as CoilModeTab);
    } else if (dest.activeMenu === "rm") {
      const permitted = getPermittedSubTabsForModule(rbacPermissions, "rm");
      const targetTab = dest.subTab || permitted[0] || "inbound";
      setRmMode(targetTab as RmModeTab);
    } else if (dest.activeMenu === "admin") {
      const permitted = getPermittedSubTabsForModule(rbacPermissions, "admin");
      const targetTab = dest.subTab || permitted[0] || "workforce";
      setAdminTab(targetTab as AdminWorkforceTab);
    }
    setSelectedRecord(null);
  };

  const openModuleWithPermittedSubTab = (moduleId: "slit" | "coil" | "rm" | "admin") => {
    setExplicitRouteAttempt(false);
    const permitted = getPermittedSubTabsForModule(rbacPermissions, moduleId);
    if (moduleId === "slit" && permitted.length > 0 && !permitted.includes(slitMode)) {
      setSlitMode(permitted[0] as typeof slitMode);
    } else if (moduleId === "coil" && permitted.length > 0 && !permitted.includes(coilMode)) {
      setCoilMode(permitted[0] as CoilModeTab);
    } else if (moduleId === "rm" && permitted.length > 0 && !permitted.includes(rmMode)) {
      setRmMode(permitted[0] as RmModeTab);
    } else if (moduleId === "admin" && permitted.length > 0 && !permitted.includes(adminTab)) {
      setAdminTab(permitted[0] as AdminWorkforceTab);
    }
    setActive(moduleId);
    setSelectedRecord(null);
  };

  const navigateToMenuSafely = (
    targetMenuId: string,
    options?: { label?: string; expandSidebarGroup?: boolean; closeMobileSidebar?: boolean }
  ) => {
    setExplicitRouteAttempt(false);
    if (isMaterialHandlingMenuId(targetMenuId) && !isMhUnlocked) {
      setMhLockPromptTarget({
        menuId: targetMenuId,
        label: options?.label,
        expandSidebarGroup: options?.expandSidebarGroup,
      });
      return;
    }
    if (
      targetMenuId === "slit" ||
      targetMenuId === "coil" ||
      targetMenuId === "rm" ||
      targetMenuId === "admin"
    ) {
      openModuleWithPermittedSubTab(targetMenuId);
    } else {
      setActive(targetMenuId);
      setSelectedRecord(null);
    }
    if (options?.expandSidebarGroup) {
      setMaterialHandlingExpanded(true);
    }
    if (
      options?.closeMobileSidebar &&
      typeof window !== "undefined" &&
      window.innerWidth <= 768
    ) {
      setSidebarCollapsed(true);
    }
  };

  // Listen for direct URL hash changes / browser history navigation (Route & Tab Guard)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleHashChange = () => {
      const parsed = parseHashRoute(window.location.hash);
      if (!parsed?.menu) return;
      setExplicitRouteAttempt(true);
      setActive(parsed.menu);
      if (parsed.menu === "slit" && parsed.tab) {
        setSlitMode(parsed.tab as typeof slitMode);
      } else if (parsed.menu === "coil" && parsed.tab) {
        setCoilMode(parsed.tab as CoilModeTab);
      } else if (parsed.menu === "rm" && parsed.tab) {
        setRmMode(parsed.tab as RmModeTab);
      } else if (parsed.menu === "admin" && parsed.tab) {
        setAdminTab(parsed.tab as AdminWorkforceTab);
      }
      setSelectedRecord(null);
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const currentSubMenuId = useMemo(
    () =>
      resolveSubMenuIdFromNavigation({
        activeMenu: active,
        slitMode,
        coilMode,
        rmMode,
        adminTab,
      }),
    [active, slitMode, coilMode, rmMode, adminTab]
  );

  const isCurrentViewPermitted = useMemo(() => {
    if (!currentUser) return true;
    if (currentSubMenuId) {
      return canAccessSubMenu(currentSubMenuId);
    }
    return canAccessMenu(active);
  }, [currentUser, currentSubMenuId, canAccessSubMenu, canAccessMenu, active]);

  const firstPermittedDest = useMemo(
    () => getFirstPermittedDestination(),
    [getFirstPermittedDestination]
  );

  // Sync URL hash cleanly for permitted navigation (so browser history & reload preserve active tab)
  useEffect(() => {
    if (typeof window === "undefined" || !currentUser || !isCurrentViewPermitted) return;
    const currentSubTab =
      active === "slit"
        ? slitMode
        : active === "coil"
        ? coilMode
        : active === "rm"
        ? rmMode
        : active === "admin"
        ? adminTab
        : "";
    const targetHash = currentSubTab
      ? `#menu=${encodeURIComponent(active)}&tab=${encodeURIComponent(currentSubTab)}`
      : `#menu=${encodeURIComponent(active)}`;
    if (window.location.hash !== targetHash) {
      try {
        window.history.replaceState(null, "", targetHash);
      } catch {
        // ignore history errors in sandboxed iframes
      }
    }
  }, [currentUser, isCurrentViewPermitted, active, slitMode, coilMode, rmMode, adminTab]);

  // Auto-redirect to first permitted sub-menu when current route isn't explicitly attempted via URL hash
  useEffect(() => {
    if (!currentUser) return;
    if (!isCurrentViewPermitted && !explicitRouteAttempt) {
      navigateToDestination(firstPermittedDest);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, isCurrentViewPermitted, explicitRouteAttempt, firstPermittedDest]);

  // Strict Read-Quota Guard: immediately unsubscribe all Slit, Coil, RM & Forklift Firestore listeners when leaving or unauthorized
  useEffect(() => {
    if (!currentUser || !isCurrentViewPermitted || active !== "slit") {
      unsubscribeAllSlitFirestoreListeners();
    }
    if (!currentUser || !isCurrentViewPermitted || active !== "coil") {
      unsubscribeAllCoilFirestoreListeners();
    }
    if (!currentUser || !isCurrentViewPermitted || active !== "rm") {
      unsubscribeAllRmFirestoreListeners();
    }
    if (!currentUser || !isCurrentViewPermitted || !isMaterialHandlingMenuId(active) || !isMhUnlocked) {
      unsubscribeAllForkliftFirestoreListeners();
    }
  }, [currentUser, isCurrentViewPermitted, active, isMhUnlocked]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(max-width: 768px)");
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setSidebarCollapsed(true);
      }
    };
    if (mql.addEventListener) {
      mql.addEventListener("change", handleMediaChange);
      return () => mql.removeEventListener("change", handleMediaChange);
    }
  }, []);
  const [vehicles, setVehicles] = useState<Vehicle[]>(() => loadStoredVehicles());
  const [officerAssignments, setOfficerAssignments] = useState<VehicleAssignment[]>(() =>
    loadStoredAssignments()
  );
  const [activityLogs, setActivityLogs] = useState<WmsActivityLogRecord[]>(() =>
    loadCachedWmsActivityLogs()
  );

  // Quota-Gated Activity Logs: ONLY subscribe when user is on Overview Dashboard AND has overview.dashboard permission
  const canLoadOverviewLogs =
    Boolean(currentUser) &&
    isCurrentViewPermitted &&
    active === "dashboard" &&
    canAccessSubMenu("overview.dashboard");

  useEffect(() => {
    if (!canLoadOverviewLogs) return;
    return subscribeToWmsActivityLogs((logs) => {
      setActivityLogs(logs);
    });
  }, [canLoadOverviewLogs]);

  // Quota-Gated Fleet Data: ONLY subscribe when user has permission & is on Dashboard, Admin Workforce, or unlocked MH page
  const needsFleetCloudData =
    Boolean(currentUser) &&
    isCurrentViewPermitted &&
    ((active === "dashboard" && canAccessSubMenu("overview.dashboard")) ||
      (active === "admin" && adminTab === "workforce" && canAccessSubMenu("admin.workforce")) ||
      (isMaterialHandlingMenuId(active) && isMhUnlocked));

  useEffect(() => {
    if (!needsFleetCloudData) return;
    const unsubVehicles = subscribeToWmsVehicles((cloudVehicles) => {
      setVehicles(cloudVehicles);
    });
    const unsubAssignments = subscribeToWmsVehicleAssignments((cloudAssignments) => {
      setOfficerAssignments(cloudAssignments);
    });
    return () => {
      unsubVehicles();
      unsubAssignments();
    };
  }, [needsFleetCloudData]);

  const isMaterialHandlingActive = [
    "transport",
    "transport-stats",
    "mh-report",
    "vehicle-performance",
    "manpower-planning",
    "delivery-points",
    "fix-flush",
    "pm-schedule",
    "tire-stock",
    "pre-start",
    "vehicles",
    "employees",
    "fuel",
    "ev-charging",
  ].includes(active);
  const isWarehouseInventoryActive = ["slit", "rm", "coil"].includes(active);
  const [inventory, setInventory] = useState<RecordItem[]>(INITIAL_INVENTORY);
  const [fleet, setFleet] = useState<RecordItem[]>(INITIAL_FLEET);
  const [employees, setEmployees] = useState<RecordItem[]>(INITIAL_EMPLOYEES);
  const [transactions, setTransactions] = useState<TransactionItem[]>(INITIAL_TRANSACTIONS);
  const [showModal, setShowModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<RecordItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const handleUpdateVehicles = (updated: Vehicle[]) => {
    setVehicles((prev) => {
      saveStoredVehicles(updated);
      void syncVehicleFleetDiffToCloud(prev, updated);
      return updated;
    });
  };

  const handleUpdateOfficerAssignments = (updated: VehicleAssignment[]) => {
    setOfficerAssignments((prev) => {
      saveStoredAssignments(updated);
      void syncVehicleAssignmentsDiffToCloud(prev, updated);
      return updated;
    });
  };

  const showNotification = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  const mergedTransactions = useMemo<TransactionItem[]>(() => {
    const cloudMapped: TransactionItem[] = activityLogs.slice(0, 30).map((log) => ({
      id: log.id,
      time: log.timeHm || log.timestamp.slice(11, 16),
      reference: log.reference,
      module: log.module,
      activity: log.activity,
      status: log.status,
      recordedBy: `${log.employeeName} (${log.employeeId})`,
    }));
    const seenIds = new Set(cloudMapped.map((item) => item.id).filter(Boolean));
    const localOnly = transactions.filter((tItem) => !tItem.id || !seenIds.has(tItem.id));
    return [...cloudMapped, ...localOnly].slice(0, 35);
  }, [activityLogs, transactions]);

  const logModuleActivity = (
    moduleName: string,
    activity: string,
    reference: string,
    status: string,
    menuId?: string
  ) => {
    const actorLabel = currentUser
      ? `${currentUser.employeeName} (${currentUser.employeeId})`
      : "WMS Operator";
    const timeStr = new Date().toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });

    setTransactions((current) => [
      {
        time: timeStr,
        reference,
        module: moduleName,
        activity,
        status,
        recordedBy: actorLabel,
      },
      ...current,
    ]);

    void recordActivity({
      module: moduleName,
      menuId,
      reference,
      activity,
      status,
    });
  };

  const allRecords = useMemo(
    () => [...inventory, ...fleet, ...employees],
    [inventory, fleet, employees]
  );

  const moduleRows = useMemo(
    () =>
      allRecords.filter((row) => {
        if (active === "fuel") {
          return row.module === "fuel";
        }
        return row.module === active;
      }),
    [allRecords, active]
  );

  const moduleInfoMap = useMemo(() => getModuleInfo(t), [t]);
  const activeInfo = moduleInfoMap[active];
  const materialHandlingSubmenu = useMemo(
    () => getMaterialHandlingSubmenu(t).filter((item) => canAccessMenu(item.id)),
    [t, canAccessMenu]
  );
  const warehouseInventoryItems = useMemo(
    () => getWarehouseInventoryItems(t).filter((item) => canAccessMenu(item.id)),
    [t, canAccessMenu]
  );
  const administrationItems = useMemo(
    () => getAdministrationItems(t).filter((item) => canAccessMenu(item.id)),
    [t, canAccessMenu]
  );
  const canViewDashboard = canAccessMenu("dashboard");

  const pageTitle =
    active === "dashboard"
      ? translations.executiveOverview
      : activeInfo?.title || translations.executiveOverview;

  const activeBottomNavBtnRef = useRef<HTMLButtonElement | null>(null);

  const mobileBottomNavItems = useMemo<
    Array<{
      key: string;
      label: string;
      icon: React.ComponentType<{ size?: number }>;
      activeClass: string;
      isActive: boolean;
      onSelect: () => void;
    }>
  >(() => {
    const isTh = language === "th";
    const C_EMERALD =
      "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800";
    const C_AMBER =
      "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800";
    const C_BLUE =
      "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800";
    const C_SKY =
      "text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-800";
    const C_PURPLE =
      "text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/60 border-purple-300 dark:border-purple-800";
    const C_CYAN =
      "text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/60 border-cyan-300 dark:border-cyan-800";
    const C_INDIGO =
      "text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-800";
    const C_TEAL =
      "text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/60 border-teal-300 dark:border-teal-800";
    const C_ORANGE =
      "text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/60 border-orange-300 dark:border-orange-800";
    const C_ROSE =
      "text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800";

    if (active === "slit" && canAccessMenu("slit")) {
      const slitTabs = [
        { id: "inbound" as const, rbacId: "slit.inbound_outbound", th: "+ รับเข้า", en: "+ Inbound", icon: ArrowDownRight, activeClass: C_EMERALD },
        { id: "outbound" as const, rbacId: "slit.inbound_outbound", th: "- เตรียมเบิก", en: "- Outbound", icon: ArrowUpRight, activeClass: C_AMBER },
        { id: "operator_receive" as const, rbacId: "slit.inbound_outbound", th: "จ่ายเครื่อง", en: "M/C Issue", icon: Cpu, activeClass: C_BLUE },
        { id: "relocate_layout" as const, rbacId: "slit.relocate_layout", th: "ย้าย Layout", en: "Relocate", icon: ArrowRightLeft, activeClass: C_PURPLE },
        { id: "stock_balance" as const, rbacId: "slit.stock_balance", th: "สต๊อก", en: "Stock", icon: Package, activeClass: C_CYAN },
        { id: "return_warehouse" as const, rbacId: "slit.return_warehouse", th: "คืนคลัง", en: "Return", icon: RotateCcw, activeClass: C_ORANGE },
        { id: "movement_history" as const, rbacId: "slit.movement_history", th: "ประวัติ", en: "History", icon: ClipboardList, activeClass: C_PURPLE },
        { id: "space_management" as const, rbacId: "slit.space_management", th: "พื้นที่", en: "Space", icon: Boxes, activeClass: C_CYAN },
        { id: "location_3d" as const, rbacId: "slit.location_3d", th: "3D ตะกร้าฟ้า", en: "3D Basket", icon: Box, activeClass: C_BLUE },
        { id: "daily_report" as const, rbacId: "slit.daily_report", th: "รายงาน", en: "Reports", icon: FileText, activeClass: C_SKY },
        { id: "transfer_car_report" as const, rbacId: "slit.transfer_car_report", th: "Transfer Car", en: "Transfer", icon: Truck, activeClass: C_AMBER },
        { id: "equipment_inspection" as const, rbacId: "slit.equipment_inspection", th: "ตรวจอุปกรณ์", en: "Inspect", icon: ShieldCheck, activeClass: C_EMERALD },
        { id: "workforce_management" as const, rbacId: "slit.workforce_management", th: "กำลังพล", en: "Workforce", icon: Users, activeClass: C_INDIGO },
        { id: "tmt_recheck" as const, rbacId: "slit.tmt_recheck", th: "TMT Recheck", en: "Recheck", icon: ShieldCheck, activeClass: C_SKY },
        { id: "tmt_recheck_report" as const, rbacId: "slit.tmt_recheck_report", th: "รายงานขึ้นฯ", en: "Load Rep.", icon: FileText, activeClass: C_EMERALD },
      ].filter((item) => canAccessSubMenu(item.rbacId));
      return slitTabs.map((item) => ({
        key: `slit-${item.id}`,
        label: isTh ? item.th : item.en,
        icon: item.icon,
        activeClass: item.activeClass,
        isActive: slitMode === item.id,
        onSelect: () => {
          setExplicitRouteAttempt(false);
          setSlitMode(item.id);
          setSelectedRecord(null);
        },
      }));
    }

    if (active === "rm" && canAccessMenu("rm")) {
      const rmTabs: Array<{
        id: RmModeTab;
        th: string;
        en: string;
        icon: React.ComponentType<{ size?: number }>;
        activeClass: string;
      }> = [
        { id: "inbound" as RmModeTab, th: "+ รับเข้า", en: "+ Inbound", icon: ArrowDownRight, activeClass: C_EMERALD },
        { id: "outbound" as RmModeTab, th: "- เตรียมเบิก", en: "- Staging", icon: ArrowUpRight, activeClass: C_AMBER },
        { id: "operator_receive" as RmModeTab, th: "จ่ายออก", en: "Issue", icon: Cpu, activeClass: C_SKY },
        { id: "relocate_layout" as RmModeTab, th: "ย้าย Layout", en: "Relocate", icon: ArrowRightLeft, activeClass: C_PURPLE },
        { id: "layout_3d" as RmModeTab, th: "Layout 3D", en: "3D Layout", icon: Box, activeClass: C_SKY },
        { id: "stock_balance" as RmModeTab, th: "สต๊อก", en: "Stock", icon: Package, activeClass: C_CYAN },
        { id: "return_warehouse" as RmModeTab, th: "คืนคลัง", en: "Return", icon: RotateCcw, activeClass: C_TEAL },
        { id: "daily_report" as RmModeTab, th: "รายงาน", en: "Reports", icon: FileText, activeClass: C_INDIGO },
      ].filter((item) => canAccessSubMenu(`rm.${item.id}`));
      return rmTabs.map((item) => ({
        key: `rm-${item.id}`,
        label: isTh ? item.th : item.en,
        icon: item.icon,
        activeClass: item.activeClass,
        isActive: rmMode === item.id,
        onSelect: () => {
          setExplicitRouteAttempt(false);
          setRmMode(item.id);
          setSelectedRecord(null);
        },
      }));
    }

    if (active === "coil" && canAccessMenu("coil")) {
      const coilTabs: Array<{
        id: CoilModeTab;
        th: string;
        en: string;
        icon: React.ComponentType<{ size?: number }>;
        activeClass: string;
      }> = [
        { id: "inbound" as CoilModeTab, th: "+ รับเข้า", en: "+ Inbound", icon: ArrowDownRight, activeClass: C_EMERALD },
        { id: "outbound" as CoilModeTab, th: "- เตรียมเบิก", en: "- Staging", icon: ArrowUpRight, activeClass: C_AMBER },
        { id: "operator_receive" as CoilModeTab, th: "จ่ายออก", en: "Issue", icon: Cpu, activeClass: C_BLUE },
        { id: "relocate_layout" as CoilModeTab, th: "ย้าย Layout", en: "Relocate", icon: ArrowRightLeft, activeClass: C_PURPLE },
        { id: "stock_balance" as CoilModeTab, th: "สต๊อก", en: "Stock", icon: Package, activeClass: C_CYAN },
        { id: "warehouse_3d" as CoilModeTab, th: "ผัง 3D", en: "3D Map", icon: Boxes, activeClass: C_INDIGO },
        { id: "inbound_plan" as CoilModeTab, th: "วาง Inbound", en: "Plan", icon: CalendarDays, activeClass: C_ORANGE },
      ].filter((item) => canAccessSubMenu(`coil.${item.id}`));
      return coilTabs.map((item) => ({
        key: `coil-${item.id}`,
        label: isTh ? item.th : item.en,
        icon: item.icon,
        activeClass: item.activeClass,
        isActive: coilMode === item.id,
        onSelect: () => {
          setExplicitRouteAttempt(false);
          setCoilMode(item.id);
          setSelectedRecord(null);
        },
      }));
    }

    if (active === "admin" && canAccessMenu("admin")) {
      const adminTabs: Array<{
        id: AdminWorkforceTab;
        th: string;
        en: string;
        icon: React.ComponentType<{ size?: number }>;
        activeClass: string;
      }> = [
        { id: "workforce" as AdminWorkforceTab, th: "พนักงาน", en: "Roster", icon: Users, activeClass: C_SKY },
        { id: "shift_schedule" as AdminWorkforceTab, th: "ตารางกะ", en: "Shifts", icon: CalendarClock, activeClass: C_AMBER },
        { id: "daily_attendance" as AdminWorkforceTab, th: "เช็คชื่อ", en: "Attend.", icon: ClipboardCheck, activeClass: C_EMERALD },
        { id: "ot_plan" as AdminWorkforceTab, th: "Plan OT", en: "Plan OT", icon: Clock, activeClass: C_PURPLE },
        { id: "daily_report" as AdminWorkforceTab, th: "รายงาน", en: "Report", icon: BarChart3, activeClass: C_SKY },
        { id: "leave_calendar" as AdminWorkforceTab, th: "ปฏิทิน", en: "Calendar", icon: CalendarDays, activeClass: C_CYAN },
        { id: "warning_letters" as AdminWorkforceTab, th: "ใบเตือน", en: "Warnings", icon: FileWarning, activeClass: C_ROSE },
      ].filter((item) => canAccessSubMenu(`admin.${item.id}`));
      return adminTabs.map((item) => ({
        key: `admin-${item.id}`,
        label: isTh ? item.th : item.en,
        icon: item.icon,
        activeClass: item.activeClass,
        isActive: adminTab === item.id,
        onSelect: () => {
          setExplicitRouteAttempt(false);
          setAdminTab(item.id);
          setSelectedRecord(null);
        },
      }));
    }

    if (isMaterialHandlingActive && isMhUnlocked && materialHandlingSubmenu.length > 0) {
      const mhShortLabels: Record<string, { th: string; en: string; activeClass: string }> = {
        transport: { th: "ขนย้าย", en: "Ops", activeClass: C_SKY },
        "transport-stats": { th: "สถิติ", en: "Stats", activeClass: C_BLUE },
        "mh-report": { th: "รายงาน", en: "Report", activeClass: C_INDIGO },
        "vehicle-performance": { th: "สมรรถนะ", en: "Perf.", activeClass: C_EMERALD },
        "manpower-planning": { th: "กำลังพล", en: "Manpower", activeClass: C_PURPLE },
        "delivery-points": { th: "จุดส่ง", en: "Points", activeClass: C_ORANGE },
        "fix-flush": { th: "แจ้งซ่อม", en: "Fix/Flush", activeClass: C_AMBER },
        "pm-schedule": { th: "แผน PM", en: "PM", activeClass: C_TEAL },
        "tire-stock": { th: "สต๊อกยาง", en: "Tires", activeClass: C_CYAN },
        "pre-start": { th: "ตรวจก่อนใช้", en: "Pre-Start", activeClass: C_EMERALD },
        vehicles: { th: "รถยก/รถ", en: "Vehicles", activeClass: C_BLUE },
        employees: { th: "พนักงาน", en: "Staff", activeClass: C_INDIGO },
        fuel: { th: "เชื้อเพลิง", en: "Fuel", activeClass: C_AMBER },
        "ev-charging": { th: "ชาร์จ EV", en: "EV", activeClass: C_EMERALD },
      };
      return materialHandlingSubmenu.map((item) => {
        const meta = mhShortLabels[item.id];
        return {
          key: `mh-${item.id}`,
          label: meta ? (isTh ? meta.th : meta.en) : item.label,
          icon: item.icon,
          activeClass: meta?.activeClass || C_SKY,
          isActive: active === item.id,
          onSelect: () => {
            navigateToMenuSafely(item.id, {
              label: item.label,
              closeMobileSidebar: true,
            });
          },
        };
      });
    }

    return [];
  }, [
    active,
    adminTab,
    canAccessMenu,
    canAccessSubMenu,
    coilMode,
    isMaterialHandlingActive,
    isMhUnlocked,
    language,
    materialHandlingSubmenu,
    rmMode,
    slitMode,
  ]);

  useEffect(() => {
    if (activeBottomNavBtnRef.current) {
      activeBottomNavBtnRef.current.scrollIntoView({
        behavior: "smooth",
        inline: "nearest",
        block: "nearest",
      });
    }
  }, [active, slitMode, rmMode, coilMode, adminTab]);

  function saveEntry(form: {
    code: string;
    name: string;
    location: string;
    qty: number;
    unit: string;
    status: string;
    module: string;
  }) {
    const id = Date.now();
    const timeStr = new Date().toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const entry: RecordItem = {
      ...form,
      id,
      updatedAt: timeStr,
    };

    if (form.module === "admin") {
      setEmployees((current) => [entry, ...current]);
    } else {
      setInventory((current) => [entry, ...current]);
    }

    logModuleActivity(
      activeInfo?.title || form.module,
      `New record created: ${form.name}`,
      form.code,
      "Completed",
      form.module
    );

    setShowModal(false);
    showNotification(`${translations.recordCreatedToast} ${form.code} (${form.name})`);
  }

  function deleteRecord(recordToDelete: RecordItem) {
    if (recordToDelete.module === "material") {
      setFleet((cur) => cur.filter((item) => item.id !== recordToDelete.id));
    } else if (recordToDelete.module === "admin") {
      setEmployees((cur) => cur.filter((item) => item.id !== recordToDelete.id));
    } else {
      setInventory((cur) => cur.filter((item) => item.id !== recordToDelete.id));
    }

    logModuleActivity(
      recordToDelete.module.toUpperCase(),
      `Item removed from registry: ${recordToDelete.code}`,
      recordToDelete.code,
      "Completed",
      recordToDelete.module
    );

    setSelectedRecord(null);
    showNotification(`${translations.recordRemovedToast} ${recordToDelete.code}`);
  }

  return (
    <>
      <div className={`shell theme-${theme}`}>
        <header className="header-wrap">
          {/* Unified Single-Row SAP Fiori Shell Header Bar */}
          <div className="topbar-main">
            {/* Left Zone: Sidebar Toggle + Clean Brand Lockup */}
            <div className="topbar-left-group">
              <button
                type="button"
                className="topbar-left-hamburger"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                title={sidebarCollapsed ? translations.expandSidebar : translations.collapseSidebar}
                aria-label={sidebarCollapsed ? translations.expandSidebar : translations.collapseSidebar}
              >
                <Menu size={17} />
              </button>

              <div
                className="brand"
                onClick={() => navigateToDestination(getFirstPermittedDestination())}
                role="button"
                tabIndex={0}
                title={`WMS Warehouse 1 · ${APP_BUILD_LABEL}`}
              >
                <div className="brand-logo-frame">
                  <img
                    src="/assets/aistudio/w_logo_clean.png"
                    alt="WMS Logo"
                    referrerPolicy="no-referrer"
                    className="brand-logo-img"
                  />
                </div>
                <div className="brand-text-col">
                  <div className="brand-title-row">
                    <span className="brand-title-wms">WMS</span>
                    <span className="brand-divider" aria-hidden="true">|</span>
                    <span className="brand-title-wh">Warehouse 1</span>
                  </div>
                  <div className="brand-sub-row">
                    <span className="brand-sub-tagline">ระบบบริหารจัดการคลังสินค้า</span>
                    <span className="topbar-meta-sep hidden sm:inline" aria-hidden="true">·</span>
                    <span
                      className="brand-version-text"
                      title={`Version ${APP_BUILD_LABEL} • อัปเดตเมื่อ ${APP_UPDATED_DATE}`}
                    >
                      {APP_VERSION}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Zone: Concise Operational Context + SAP Fiori Utility Controls */}
            <div className="topbar-right-group">
              <div className="topbar-context-meta hidden lg:inline-flex">
                <span className="topbar-status-text">
                  <span className="topbar-live-indicator" aria-hidden="true" />
                  <span>{language === "th" ? "ออนไลน์" : "Online"}</span>
                </span>
                <span className="topbar-meta-sep hidden xl:inline" aria-hidden="true">·</span>
                <LiveClock />
              </div>

              <span className="topbar-divider-v hidden lg:block" aria-hidden="true" />

              <button
                type="button"
                onClick={openSwitchUserModal}
                title={
                  currentUser
                    ? `${currentUser.employeeName} (${currentUser.employeeId} · ${currentUser.department}) — คลิกเพื่อสลับผู้ใช้`
                    : "เข้าสู่ระบบด้วยรหัสพนักงาน"
                }
                className="topbar-utility-user-text cursor-pointer"
              >
                <span className="font-semibold truncate max-w-[155px] sm:max-w-[180px]">
                  {currentUser ? currentUser.employeeName : "เข้าสู่ระบบ"}
                </span>
                {currentUser && currentUser.loginSection !== "all" && (
                  <span className="hidden 2xl:inline text-[10.5px] opacity-75">
                    ({getSectionMeta(currentUser.loginSection).shortLabelTh})
                  </span>
                )}
                <ArrowLeftRight size={12} className="shrink-0 opacity-80" />
              </button>
            </div>
          </div>
        </header>

        <div className={`layout ${sidebarCollapsed ? "collapsed" : ""}`}>
          {!sidebarCollapsed && (
            <div
              className="sidebar-mobile-backdrop"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Close sidebar backdrop"
            />
          )}
          <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
            {!sidebarCollapsed && (
              <div className="sidebar-header-row">
                <div className="nav-caption sidebar-header-title">{translations.wmsNavigation}</div>
                <button
                  type="button"
                  className="mobile-drawer-close-btn"
                  onClick={() => setSidebarCollapsed(true)}
                  title="Close Menu"
                >
                  <X size={16} />
                </button>
              </div>
            )}
            <div className="sidebar-scroll-area">
              <nav className="sidebar-nav">
                {sidebarCollapsed ? (
                  /* =========================================================
                     COLLAPSED SIDEBAR: ICONS ONLY WITH FULL TOOLTIPS
                     ========================================================= */
                  <div className="sidebar-collapsed-icons">
                    {/* 1. Executive Overview Icon */}
                    {canViewDashboard && (
                      <>
                        <button
                          type="button"
                          className={`nav-card-btn nav-overview-hero ${active === "dashboard" ? "active" : ""}`}
                          style={{ backgroundImage: `url(${SIDEBAR_IMAGES.dashboard})` }}
                          onClick={() => {
                            setActive("dashboard");
                            setSelectedRecord(null);
                          }}
                          title={translations.executiveOverview}
                        >
                          <span className="nav-icon">
                            <LayoutDashboard size={15} />
                          </span>
                        </button>

                        <div className="sidebar-divider" />
                      </>
                    )}

                    {/* 2. Material Handling Items (Icons only) */}
                    {materialHandlingSubmenu.map((item) => {
                      const Icon = item.icon;
                      const isActive = active === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`nav-card-btn ${isActive ? "active" : ""}`}
                          onClick={() => {
                            navigateToMenuSafely(item.id, { label: item.label });
                          }}
                          title={
                            isMhUnlocked
                              ? item.label
                              : `${item.label} (${language === "en" ? "Locked" : "ต้องใส่รหัสผ่าน"})`
                          }
                        >
                          <span className="nav-icon">
                            {isMhUnlocked ? <Icon size={15} /> : <Lock size={14} />}
                          </span>
                        </button>
                      );
                    })}

                    {materialHandlingSubmenu.length > 0 && warehouseInventoryItems.length > 0 && (
                      <div className="sidebar-divider" />
                    )}

                    {/* 3. Warehouse Inventory Items (Icons only) */}
                    {warehouseInventoryItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = active === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`nav-card-btn ${isActive ? "active" : ""}`}
                          onClick={() => {
                            if (item.id === "slit" || item.id === "coil" || item.id === "rm") {
                              openModuleWithPermittedSubTab(item.id);
                            } else {
                              setExplicitRouteAttempt(false);
                              setActive(item.id);
                              setSelectedRecord(null);
                            }
                            if (item.id === "slit") {
                              setSlitMenuExpanded(true);
                            } else if (item.id === "coil") {
                              setCoilMenuExpanded(true);
                            } else if (item.id === "rm") {
                              setRmMenuExpanded(true);
                            }
                          }}
                          title={item.label}
                        >
                          <span className="nav-icon">
                            <Icon size={15} />
                          </span>
                        </button>
                      );
                    })}

                    {(warehouseInventoryItems.length > 0 || materialHandlingSubmenu.length > 0) &&
                      administrationItems.length > 0 && <div className="sidebar-divider" />}

                    {/* 4. Administration Items (Icons only) */}
                    {administrationItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = active === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`nav-card-btn ${isActive ? "active" : ""}`}
                          onClick={() => {
                            if (item.id === "admin") {
                              openModuleWithPermittedSubTab("admin");
                              setAdminMenuExpanded(true);
                            } else {
                              setExplicitRouteAttempt(false);
                              setActive(item.id);
                              setSelectedRecord(null);
                            }
                          }}
                          title={item.label}
                        >
                          <span className="nav-icon">
                            <Icon size={15} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  /* =========================================================
                     EXPANDED SIDEBAR: ICONS AND MENU NAMES
                     ========================================================= */
                  <div className="sidebar-expanded-menu">
                    {/* 1. Executive Overview */}
                    {canViewDashboard && (
                      <button
                        type="button"
                        className={`nav-card-btn nav-overview-hero ${active === "dashboard" ? "active" : ""}`}
                        style={{ backgroundImage: `url(${SIDEBAR_IMAGES.dashboard})` }}
                        onClick={() => {
                          setExplicitRouteAttempt(false);
                          setActive("dashboard");
                          setSelectedRecord(null);
                          if (typeof window !== "undefined" && window.innerWidth <= 768) {
                            setSidebarCollapsed(true);
                          }
                        }}
                        title={translations.executiveOverview}
                      >
                        <span className="nav-icon">
                          <LayoutDashboard size={14} />
                        </span>
                        <span>{translations.executiveOverview}</span>
                      </button>
                    )}

                    {/* 2. Material Handling Parent Menu */}
                    {materialHandlingSubmenu.length > 0 && (
                    <div style={{ marginTop: 4, marginBottom: 2 }}>
                      <button
                        type="button"
                        className={`nav-card-btn ${
                          isMaterialHandlingActive ? "active-parent" : ""
                        }`}
                        onClick={() => {
                          if (!isMhUnlocked) {
                            navigateToMenuSafely(
                              materialHandlingSubmenu[0]?.id || "transport",
                              {
                                label: translations.materialHandling,
                                expandSidebarGroup: true,
                              }
                            );
                            return;
                          }
                          setMaterialHandlingExpanded(!materialHandlingExpanded);
                          if (!isMaterialHandlingActive && !materialHandlingExpanded && materialHandlingSubmenu[0]) {
                            setActive(materialHandlingSubmenu[0].id);
                            setSelectedRecord(null);
                          }
                        }}
                        title={
                          isMhUnlocked
                            ? translations.materialHandling
                            : `${translations.materialHandling} (${language === "en" ? "Locked" : "ต้องใส่รหัสผ่าน"})`
                        }
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-start", width: "100%" }}>
                          <span className="nav-icon">
                            <Truck size={14} />
                          </span>
                          <span>{translations.materialHandling}</span>
                        </div>
                        {!isMhUnlocked ? (
                          <span
                            className="nav-arrow-icon"
                            style={{ color: "#f59e0b" }}
                            aria-label="Locked"
                          >
                            <Lock size={12} />
                          </span>
                        ) : (
                          <span
                            className="nav-arrow-icon"
                            style={{
                              transform: materialHandlingExpanded ? "rotate(0deg)" : "rotate(-90deg)",
                            }}
                          >
                            <ChevronDown size={12} />
                          </span>
                        )}
                      </button>

                      {/* Submenu under Material Handling */}
                      <div
                        className={`nav-submenu-collapse ${isMhUnlocked && materialHandlingExpanded ? "open" : ""}`}
                        aria-hidden={!(isMhUnlocked && materialHandlingExpanded)}
                      >
                        <div className="nav-submenu-inner">
                          <div className="nav-submenu">
                            {materialHandlingSubmenu.map((item) => {
                              const Icon = item.icon;
                              const isItemActive = active === item.id;

                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  tabIndex={isMhUnlocked && materialHandlingExpanded ? 0 : -1}
                                  className={`nav-sub-btn ${isItemActive ? "active" : ""}`}
                                  onClick={() => {
                                    navigateToMenuSafely(item.id, {
                                      label: item.label,
                                      closeMobileSidebar: true,
                                    });
                                  }}
                                  title={item.label}
                                >
                                  <span className="nav-icon" style={{ width: 16, height: 16 }}>
                                    <Icon size={14} />
                                  </span>
                                  <span>{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                    )}

                    {/* 3. Warehouse Inventory items promoted directly to top-level menu buttons */}
                    {warehouseInventoryItems.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4, marginBottom: 2 }}>
                      {warehouseInventoryItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = active === item.id;
                        const isSlit = item.id === "slit";
                        const isCoil = item.id === "coil";
                        const isRm = item.id === "rm";

                        return (
                              <div
                                key={item.id}
                                style={{
                                  marginBottom:
                                    (isSlit && slitMenuExpanded) ||
                                    (isCoil && coilMenuExpanded) ||
                                    (isRm && rmMenuExpanded)
                                      ? 2
                                      : 0,
                                }}
                              >
                                <button
                                  type="button"
                                  className={`nav-card-btn ${isActive ? "active" : ""}`}
                                  onClick={() => {
                                    if (isSlit) {
                                      setSlitMenuExpanded((prev) => !prev);
                                      if (!isActive) {
                                        openModuleWithPermittedSubTab("slit");
                                      }
                                    } else if (isCoil) {
                                      setCoilMenuExpanded((prev) => !prev);
                                      if (!isActive) {
                                        openModuleWithPermittedSubTab("coil");
                                      }
                                    } else if (isRm) {
                                      setRmMenuExpanded((prev) => !prev);
                                      if (!isActive) {
                                        openModuleWithPermittedSubTab("rm");
                                      }
                                    } else {
                                      setExplicitRouteAttempt(false);
                                      setActive(item.id);
                                      setSelectedRecord(null);
                                      if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                        setSidebarCollapsed(true);
                                      }
                                    }
                                  }}
                                  title={item.label}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                                    <span className="nav-icon">
                                      <Icon size={14} />
                                    </span>
                                    <span>{item.label}</span>
                                  </div>
                                  {(isSlit || isCoil || isRm) && (
                                    <span
                                      className="nav-arrow-icon"
                                      style={{
                                        fontSize: 11,
                                        marginLeft: "auto",
                                        transform: (
                                          isSlit
                                            ? slitMenuExpanded
                                            : isCoil
                                            ? coilMenuExpanded
                                            : rmMenuExpanded
                                        )
                                          ? "rotate(0deg)"
                                          : "rotate(-90deg)",
                                      }}
                                    >
                                      <ChevronDown size={12} />
                                    </span>
                                  )}
                                </button>

                                {/* Submenu for RM Steel Sheet (เหล็กแผ่น RM) */}
                                {isRm && (
                                  <div
                                    className={`nav-submenu-collapse ${rmMenuExpanded ? "open" : ""}`}
                                    aria-hidden={!rmMenuExpanded}
                                  >
                                    <div className="nav-submenu-inner">
                                      <div className="nav-submenu">
                                        {[
                                          {
                                            id: "inbound" as RmModeTab,
                                            labelTh: "+ รับเข้า",
                                            labelEn: "+ Inbound",
                                            icon: ArrowDownRight,
                                            color: "#10b981",
                                          },
                                          {
                                            id: "outbound" as RmModeTab,
                                            labelTh: "- เตรียมเบิก",
                                            labelEn: "- Staging",
                                            icon: ArrowUpRight,
                                            color: "#f59e0b",
                                          },
                                          {
                                            id: "operator_receive" as RmModeTab,
                                            labelTh: "จ่ายออก",
                                            labelEn: "Issue",
                                            icon: Cpu,
                                            color: "#38bdf8",
                                          },
                                          {
                                            id: "relocate_layout" as RmModeTab,
                                            labelTh: "ย้าย Layout",
                                            labelEn: "Relocate Layout",
                                            icon: ArrowRightLeft,
                                            color: "#c084fc",
                                          },
                                          {
                                            id: "layout_3d" as RmModeTab,
                                            labelTh: "Layout 3D (อาคาร 03)",
                                            labelEn: "3D Layout (FAC03)",
                                            icon: Box,
                                            color: "#0ea5e9",
                                          },
                                          {
                                            id: "stock_balance" as RmModeTab,
                                            labelTh: "สต๊อก",
                                            labelEn: "Stock Balance",
                                            icon: Package,
                                            color: "#06b6d4",
                                          },
                                          {
                                            id: "return_warehouse" as RmModeTab,
                                            labelTh: "คืนคลัง",
                                            labelEn: "Return Warehouse",
                                            icon: RotateCcw,
                                            color: "#14b8a6",
                                          },
                                          {
                                            id: "daily_report" as RmModeTab,
                                            labelTh: "รายงาน",
                                            labelEn: "Daily Report",
                                            icon: FileText,
                                            color: "#6366f1",
                                          },
                                        ]
                                          .filter((sub) => canAccessSubMenu(`rm.${sub.id}`))
                                          .map((sub) => {
                                            const SubIcon = sub.icon;
                                            return (
                                              <button
                                                key={sub.id}
                                                type="button"
                                                tabIndex={rmMenuExpanded ? 0 : -1}
                                                className={`nav-sub-btn ${
                                                  active === "rm" && rmMode === sub.id ? "active" : ""
                                                }`}
                                                onClick={() => {
                                                  setExplicitRouteAttempt(false);
                                                  setActive("rm");
                                                  setRmMode(sub.id);
                                                  setSelectedRecord(null);
                                                  if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                    setSidebarCollapsed(true);
                                                  }
                                                }}
                                                title={language === "th" ? sub.labelTh : sub.labelEn}
                                              >
                                                <span
                                                  className="nav-icon"
                                                  style={{ width: 16, height: 16, color: sub.color }}
                                                >
                                                  <SubIcon size={14} />
                                                </span>
                                                <span>{language === "th" ? sub.labelTh : sub.labelEn}</span>
                                              </button>
                                            );
                                          })}
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Submenu for Steel Coil (การจัดการเหล็กม้วน) */}
                                {isCoil && (
                                  <div
                                    className={`nav-submenu-collapse ${coilMenuExpanded ? "open" : ""}`}
                                    aria-hidden={!coilMenuExpanded}
                                  >
                                    <div className="nav-submenu-inner">
                                      <div className="nav-submenu">
                                        {[
                                          {
                                            id: "inbound" as CoilModeTab,
                                            labelTh: "+ รับเข้า",
                                            labelEn: "+ Inbound",
                                            icon: ArrowDownRight,
                                            color: "#10b981",
                                          },
                                          {
                                            id: "outbound" as CoilModeTab,
                                            labelTh: "- เตรียมเบิก",
                                            labelEn: "- Staging",
                                            icon: ArrowUpRight,
                                            color: "#f59e0b",
                                          },
                                          {
                                            id: "operator_receive" as CoilModeTab,
                                            labelTh: "จ่ายออก",
                                            labelEn: "Issue",
                                            icon: Cpu,
                                            color: "#38bdf8",
                                          },
                                          {
                                            id: "relocate_layout" as CoilModeTab,
                                            labelTh: "ย้าย Layout",
                                            labelEn: "Relocate Layout",
                                            icon: ArrowRightLeft,
                                            color: "#c084fc",
                                          },
                                          {
                                            id: "warehouse_3d" as CoilModeTab,
                                            labelTh: "ผังคลัง 3D",
                                            labelEn: "3D Warehouse",
                                            icon: Boxes,
                                            color: "#818cf8",
                                          },
                                          {
                                            id: "stock_balance" as CoilModeTab,
                                            labelTh: "สต๊อก",
                                            labelEn: "Stock Balance",
                                            icon: Package,
                                            color: "#06b6d4",
                                          },
                                          {
                                            id: "inbound_plan" as CoilModeTab,
                                            labelTh: "วาง Inbound",
                                            labelEn: "Inbound Plan",
                                            icon: CalendarDays,
                                            color: "#f97316",
                                          },
                                        ]
                                          .filter((sub) => canAccessSubMenu(`coil.${sub.id}`))
                                          .map((sub) => {
                                            const SubIcon = sub.icon;
                                            return (
                                              <button
                                                key={sub.id}
                                                type="button"
                                                tabIndex={coilMenuExpanded ? 0 : -1}
                                                className={`nav-sub-btn ${
                                                  active === "coil" && coilMode === sub.id ? "active" : ""
                                                }`}
                                                onClick={() => {
                                                  setExplicitRouteAttempt(false);
                                                  setActive("coil");
                                                  setCoilMode(sub.id);
                                                  setSelectedRecord(null);
                                                  if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                    setSidebarCollapsed(true);
                                                  }
                                                }}
                                                title={language === "th" ? sub.labelTh : sub.labelEn}
                                              >
                                                <span
                                                  className="nav-icon"
                                                  style={{ width: 16, height: 16, color: sub.color }}
                                                >
                                                  <SubIcon size={14} />
                                                </span>
                                                <span>{language === "th" ? sub.labelTh : sub.labelEn}</span>
                                              </button>
                                            );
                                          })}
                                      </div>
                                    </div>
                                  </div>
                                )}

                                 {/* Submenu for Slit / Film */}
                                 {isSlit && (
                                   <div
                                     className={`nav-submenu-collapse ${slitMenuExpanded ? "open" : ""}`}
                                     aria-hidden={!slitMenuExpanded}
                                   >
                                     <div className="nav-submenu-inner">
                                       <div className="nav-submenu">
                                         {canAccessSubMenu("slit.inbound_outbound") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${
                                               slitMode === "inbound" || slitMode === "outbound" || slitMode === "operator_receive" ? "active" : ""
                                             }`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               if (slitMode !== "inbound" && slitMode !== "outbound" && slitMode !== "operator_receive") {
                                                 setSlitMode("inbound");
                                               }
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={translations.slitInboundOutbound}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#38bdf8" }}>
                                               <ArrowRightLeft size={14} />
                                             </span>
                                             <span>{translations.slitInboundOutbound}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.relocate_layout") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "relocate_layout" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("relocate_layout");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title="ย้าย Layout"
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#f59e0b" }}>
                                               <ArrowRightLeft size={14} />
                                             </span>
                                             <span>ย้าย Layout</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.return_warehouse") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "return_warehouse" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("return_warehouse");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={language === "th" ? "คืนคลัง" : "Return to Warehouse"}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#f97316" }}>
                                               <RotateCcw size={14} />
                                             </span>
                                             <span>{language === "th" ? "คืนคลัง" : "Return to Warehouse"}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.stock_balance") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "stock_balance" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("stock_balance");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={language === "th" ? "สต็อกคงคลัง" : "Stock Balance"}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#10b981" }}>
                                               <Package size={14} />
                                             </span>
                                             <span>{language === "th" ? "สต็อกคงคลัง" : "Stock Balance"}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.movement_history") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "movement_history" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("movement_history");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={translations.movementHistory}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#c084fc" }}>
                                               <ClipboardList size={14} />
                                             </span>
                                             <span>{translations.movementHistory}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.space_management") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "space_management" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("space_management");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title="พื้นที่"
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#06b6d4" }}>
                                               <Boxes size={14} />
                                             </span>
                                             <span>พื้นที่</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.location_3d") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "location_3d" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("location_3d");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={language === "th" ? "Location 3D ตะกร้าฟ้า" : "3D Blue Basket Location"}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#3b82f6" }}>
                                               <Box size={14} />
                                             </span>
                                             <span>{language === "th" ? "Location 3D ตะกร้าฟ้า" : "3D Blue Basket"}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.daily_report") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "daily_report" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("daily_report");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={language === "th" ? "รายงาน" : "Reports"}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#38bdf8" }}>
                                               <FileText size={14} />
                                             </span>
                                             <span>{language === "th" ? "รายงาน" : "Reports"}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.transfer_car_report") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "transfer_car_report" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("transfer_car_report");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={language === "th" ? "รายงาน Transfer Car" : "Transfer Car Report"}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#f59e0b" }}>
                                               <Truck size={14} />
                                             </span>
                                             <span>{language === "th" ? "รายงาน Transfer Car" : "Transfer Car Report"}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.equipment_inspection") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "equipment_inspection" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("equipment_inspection");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={language === "th" ? "ตรวจสอบอุปกรณ์" : "Equipment Inspection"}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#10b981" }}>
                                               <ShieldCheck size={14} />
                                             </span>
                                             <span>{language === "th" ? "ตรวจสอบอุปกรณ์" : "Equipment Inspection"}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.workforce_management") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "workforce_management" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("workforce_management");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title={language === "th" ? "จัดการกำลังพล" : "Workforce Management"}
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#6366f1" }}>
                                               <Users size={14} />
                                             </span>
                                             <span>{language === "th" ? "จัดการกำลังพล" : "Workforce Management"}</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.tmt_recheck") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "tmt_recheck" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("tmt_recheck");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title="TMT Recheck"
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#38bdf8" }}>
                                               <ShieldCheck size={14} />
                                             </span>
                                             <span>TMT Recheck</span>
                                           </button>
                                         )}

                                         {canAccessSubMenu("slit.tmt_recheck_report") && (
                                           <button
                                             type="button"
                                             tabIndex={slitMenuExpanded ? 0 : -1}
                                             className={`nav-sub-btn ${slitMode === "tmt_recheck_report" ? "active" : ""}`}
                                             onClick={() => {
                                               setExplicitRouteAttempt(false);
                                               setActive("slit");
                                               setSlitMode("tmt_recheck_report");
                                               setSelectedRecord(null);
                                               if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                 setSidebarCollapsed(true);
                                               }
                                             }}
                                             title="รายงานการขึ้นสินค้าประจำวัน"
                                           >
                                             <span className="nav-icon" style={{ width: 16, height: 16, color: "#10b981" }}>
                                               <FileText size={14} />
                                             </span>
                                             <span>รายงานการขึ้นสินค้าประจำวัน</span>
                                           </button>
                                         )}
                                       </div>
                                     </div>
                                   </div>
                                 )}
                              </div>
                            );
                          })}
                    </div>
                    )}

                    {/* 4. Administration items promoted directly to top-level menu buttons */}
                    {administrationItems.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4, marginBottom: 2 }}>
                      {administrationItems.map((item) => {
                        const Icon = item.icon;
                        const isActive = active === item.id;
                        const isAdmin = item.id === "admin";
                        return (
                          <div key={item.id}>
                            <button
                              type="button"
                              className={`nav-card-btn ${isActive ? "active" : ""}`}
                              onClick={() => {
                                if (isAdmin) {
                                  if (active !== "admin") {
                                    openModuleWithPermittedSubTab("admin");
                                    setAdminMenuExpanded(true);
                                  } else {
                                    setAdminMenuExpanded((prev) => !prev);
                                  }
                                  return;
                                }
                                setExplicitRouteAttempt(false);
                                setActive(item.id);
                                setSelectedRecord(null);
                                if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                  setSidebarCollapsed(true);
                                }
                              }}
                              title={item.label}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                                <span className="nav-icon">
                                  <Icon size={14} />
                                </span>
                                <span>{item.label}</span>
                              </div>
                              {isAdmin && (
                                <span
                                  className="nav-arrow-icon"
                                  style={{
                                    transform: adminMenuExpanded ? "rotate(0deg)" : "rotate(-90deg)",
                                  }}
                                >
                                  <ChevronDown size={12} />
                                </span>
                              )}
                            </button>

                            {isAdmin && (
                              <div
                                className={`nav-submenu-collapse ${adminMenuExpanded ? "open" : ""}`}
                                aria-hidden={!adminMenuExpanded}
                              >
                                <div className="nav-submenu-inner">
                                  <div className="nav-submenu">
                                    {[
                                      {
                                        id: "workforce" as AdminWorkforceTab,
                                        labelTh: "ทะเบียนพนักงาน & สิทธิ์ส่วนงาน",
                                        labelEn: "Employee Roster & Access",
                                        icon: Users,
                                        color: "#38bdf8",
                                      },
                                      {
                                        id: "shift_schedule" as AdminWorkforceTab,
                                        labelTh: "จัดตารางกะทำงาน",
                                        labelEn: "Shift Schedule",
                                        icon: CalendarClock,
                                        color: "#f59e0b",
                                      },
                                      {
                                        id: "daily_attendance" as AdminWorkforceTab,
                                        labelTh: "เช็คชื่อประจำวัน",
                                        labelEn: "Daily Attendance",
                                        icon: ClipboardCheck,
                                        color: "#10b981",
                                      },
                                      {
                                        id: "ot_plan" as AdminWorkforceTab,
                                        labelTh: "วางแผน OT (Plan OT)",
                                        labelEn: "Plan OT",
                                        icon: Clock,
                                        color: "#a855f7",
                                      },
                                      {
                                        id: "daily_report" as AdminWorkforceTab,
                                        labelTh: "รายงานประจำวัน",
                                        labelEn: "Daily Report",
                                        icon: BarChart3,
                                        color: "#0ea5e9",
                                      },
                                      {
                                        id: "leave_calendar" as AdminWorkforceTab,
                                        labelTh: "ปฎิทิน",
                                        labelEn: "Leave & Off Calendar",
                                        icon: CalendarDays,
                                        color: "#0284c7",
                                      },
                                      {
                                        id: "warning_letters" as AdminWorkforceTab,
                                        labelTh: "ข้อมูลใบเตือน",
                                        labelEn: "Warning Letters",
                                        icon: FileWarning,
                                        color: "#ef4444",
                                      },
                                    ]
                                      .filter((sub) => canAccessSubMenu(`admin.${sub.id}`))
                                      .map((sub) => {
                                        const SubIcon = sub.icon;
                                        return (
                                          <button
                                            key={sub.id}
                                            type="button"
                                            tabIndex={adminMenuExpanded ? 0 : -1}
                                            className={`nav-sub-btn ${
                                              active === "admin" && adminTab === sub.id ? "active" : ""
                                            }`}
                                            onClick={() => {
                                              setExplicitRouteAttempt(false);
                                              setActive("admin");
                                              setAdminTab(sub.id);
                                              setSelectedRecord(null);
                                              if (typeof window !== "undefined" && window.innerWidth <= 768) {
                                                setSidebarCollapsed(true);
                                              }
                                            }}
                                            title={language === "th" ? sub.labelTh : sub.labelEn}
                                          >
                                            <span
                                              className="nav-icon"
                                              style={{ width: 16, height: 16, color: sub.color }}
                                            >
                                              <SubIcon size={14} />
                                            </span>
                                            <span>{language === "th" ? sub.labelTh : sub.labelEn}</span>
                                          </button>
                                        );
                                      })}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </div>
                )}
              </nav>
            </div>

            {/* Bottom Sidebar Utility Controls: Light/Dark Theme Toggle & Language Switcher */}
            <div
              className={`sidebar-utility-footer pt-2.5 border-t border-slate-200/80 dark:border-sky-500/20 ${
                sidebarCollapsed
                  ? "flex flex-col items-center gap-1.5 pb-1"
                  : "flex items-center justify-between gap-2 px-0.5 pt-3 pb-1"
              }`}
            >
              <button
                type="button"
                className={`theme-toggle-btn ${
                  sidebarCollapsed
                    ? "!w-9 !h-9 !p-0 justify-center"
                    : "flex-1 justify-center !h-[32px] !px-2.5"
                }`}
                onClick={toggleTheme}
                title={
                  theme === "dark"
                    ? language === "th"
                      ? "สลับเป็นโหมดสว่าง (Light Mode)"
                      : "Switch to Light Mode"
                    : language === "th"
                    ? "สลับเป็นโหมดมืด (Dark Mode)"
                    : "Switch to Dark Mode"
                }
              >
                {theme === "dark" ? (
                  <>
                    <Sun size={14} className="theme-icon sun-icon shrink-0" />
                    {!sidebarCollapsed && (
                      <span className="text-[11.5px] font-semibold whitespace-nowrap">
                        {language === "th" ? "โหมดสว่าง" : "Light"}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <Moon size={14} className="theme-icon moon-icon shrink-0" />
                    {!sidebarCollapsed && (
                      <span className="text-[11.5px] font-semibold whitespace-nowrap">
                        {language === "th" ? "โหมดมืด" : "Dark"}
                      </span>
                    )}
                  </>
                )}
              </button>

              <div
                className={`lang-switcher shrink-0 ${
                  sidebarCollapsed ? "!flex-col !h-auto !w-9 !p-[2px] !gap-[2px]" : "!h-[32px]"
                }`}
              >
                <button
                  type="button"
                  className={`lang-btn ${language === "th" ? "active" : ""} ${
                    sidebarCollapsed ? "!w-full !h-[22px] !px-0 !text-[10px]" : ""
                  }`}
                  onClick={() => setLanguage("th")}
                  title={translations.switchToTh}
                >
                  TH
                </button>
                <button
                  type="button"
                  className={`lang-btn ${language === "en" ? "active" : ""} ${
                    sidebarCollapsed ? "!w-full !h-[22px] !px-0 !text-[10px]" : ""
                  }`}
                  onClick={() => setLanguage("en")}
                  title={translations.switchToEn}
                >
                  EN
                </button>
              </div>
            </div>
          </aside>

          <main
            className={`main ${
              active === "slit" && (slitMode === "tmt_recheck" || slitMode === "tmt_recheck_report")
                ? "main-flush"
                : (active === "coil" && coilMode === "warehouse_3d") ||
                  (active === "slit" && slitMode === "location_3d") ||
                  (active === "rm" && rmMode === "layout_3d")
                ? "main-3d-viewport"
                : ""
            }`}
          >
            {!(active === "slit" && (slitMode === "tmt_recheck" || slitMode === "tmt_recheck_report")) && active !== "manpower-planning" && (
              <div className={`page-heading ${active === "slit" || active === "coil" || active === "rm" ? "relative min-h-[32px] !mb-2 !flex-row !items-center shrink-0" : active === "transport" || active === "transport-stats" ? "!items-center" : ""}`}>
                <div>
                  <h1>{pageTitle}</h1>
                  {active !== "slit" &&
                    active !== "coil" &&
                    active !== "rm" &&
                    active !== "dashboard" &&
                    active !== "pre-start" &&
                    active !== "vehicles" &&
                    active !== "employees" &&
                    active !== "fuel" &&
                    active !== "ev-charging" &&
                    activeInfo?.subtitle && (
                      <div className="page-subtitle">
                        {activeInfo.subtitle}
                      </div>
                    )}
                </div>

                {active !== "dashboard" && active !== "pre-start" && active !== "vehicles" && active !== "employees" && active !== "coil" && active !== "rm" && active !== "admin" && active !== "ev-charging" && (
                  <div
                    id="page-heading-actions"
                    className={
                      active === "slit"
                        ? "heading-actions sm:absolute sm:top-0 sm:right-0 z-10 flex flex-wrap items-center gap-1.5 sm:gap-2"
                        : "heading-actions"
                    }
                  >
                    {(active === "transport-stats" || active === "mh-report") &&
                    (!currentSubMenuId || canPerformAction(currentSubMenuId, "export")) ? (
                      <button
                        type="button"
                        className="print-export-btn hidden sm:inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[6px] border border-transparent bg-transparent px-3 text-[12.5px] font-semibold leading-none text-[#0A6ED1] whitespace-nowrap shrink-0 transition-colors cursor-pointer hover:bg-[#EBF5FE] hover:border-[#0A6ED1]/25 active:bg-[#DDEEFD] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A6ED1] dark:text-[#4DB1FF] dark:hover:bg-[#152646] dark:hover:border-[#1E3A5F] dark:active:bg-[#1A2F52] dark:focus-visible:outline-[#4DB1FF]"
                        onClick={() => window.print()}
                      >
                        <Printer size={14} className="shrink-0" />
                        <span>{translations.printExport}</span>
                      </button>
                    ) : active !== "transport" &&
                      active !== "transport-stats" &&
                      active !== "mh-report" &&
                      active !== "vehicle-performance" &&
                      active !== "slit" &&
                      active !== "fuel" &&
                      active !== "pm-schedule" &&
                      (!currentSubMenuId || canPerformAction(currentSubMenuId, "export")) ? (
                      <button className="button secondary print-export-btn hidden sm:inline-flex" onClick={() => window.print()}>
                        <Printer size={13} />
                        <span>{translations.printExport}</span>
                      </button>
                    ) : null}

                    {active !== "vehicles" &&
                    active !== "employees" &&
                    active !== "transport" &&
                    active !== "transport-stats" &&
                    active !== "mh-report" &&
                    active !== "vehicle-performance" &&
                    active !== "fuel" &&
                    active !== "slit" &&
                    active !== "admin" &&
                    active !== "fix-flush" &&
                    active !== "pm-schedule" &&
                    active !== "tire-stock" &&
                    (!currentSubMenuId || canPerformAction(currentSubMenuId, "operate")) ? (
                      <button className="button" onClick={() => setShowModal(true)}>
                        <Plus size={14} />
                        {translations.newEntry}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            )}

            <Suspense
              fallback={
                <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-[8px] border border-[#DCE2E8] bg-white p-8 dark:border-[#1E3A5F] dark:bg-[#111E38]">
                  <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#0A6ED1] border-t-transparent dark:border-[#4DB1FF] dark:border-t-transparent" />
                  <p className="text-[13px] font-medium text-[#475E75] dark:text-[#A3B8D0]">
                    {language === "en" ? "Loading module..." : "กำลังโหลดหน้างาน..."}
                  </p>
                </div>
              }
            >
            {!currentUser ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                กรุณาเข้าสู่ระบบด้วยรหัสพนักงาน
              </div>
            ) : !isCurrentViewPermitted ? (
              <AccessDeniedView
                deniedMenuLabel={
                  (currentSubMenuId ? getRbacMenuMeta(currentSubMenuId)?.labelTh : undefined) ||
                  activeInfo?.title ||
                  active
                }
                deniedSubMenuId={currentSubMenuId}
                employeeName={currentUser.employeeName}
                employeeId={currentUser.employeeId}
                department={currentUser.department}
                permittedHomeLabel={firstPermittedDest.labelTh}
                onGoToPermittedHome={() => navigateToDestination(firstPermittedDest)}
              />
            ) : isMaterialHandlingActive && !isMhUnlocked ? (
              <MaterialHandlingLockGate
                mode="inline"
                language={language}
                targetLabel={activeInfo?.title || translations.materialHandling}
                onUnlockSuccess={() => {
                  setIsMhUnlocked(true);
                  setMaterialHandlingExpanded(true);
                  showNotification(
                    language === "en"
                      ? "Material Handling unlocked"
                      : "ปลดล็อกเมนูการจัดการขนย้ายวัสดุแล้ว"
                  );
                }}
              />
            ) : (
              <RbacActionScope
                subMenuId={currentSubMenuId}
                isFullHeight={
                  (active === "coil" && coilMode === "warehouse_3d") ||
                  (active === "slit" && slitMode === "location_3d") ||
                  (active === "rm" && rmMode === "layout_3d")
                }
              >
                {active === "dashboard" ? (
              <DashboardView
                inventory={inventory}
                transactions={mergedTransactions}
                vehicles={vehicles}
                employeeRoster={employeeRoster}
                officerAssignments={officerAssignments}
                canNavigate={canAccessMenu}
                onNavigate={(moduleKey) => {
                  if (canAccessMenu(moduleKey)) {
                    navigateToMenuSafely(moduleKey, {
                      label: moduleInfoMap[moduleKey]?.title,
                    });
                  }
                }}
                onSelectRecord={setSelectedRecord}
              />
            ) : active === "admin" ? (
              <AdminWorkforcePortal
                employees={employeeRoster}
                vehicles={vehicles}
                assignments={officerAssignments}
                activityLogs={activityLogs}
                onUpdateEmployees={onUpdateEmployeeRoster}
                onUpdateAssignments={handleUpdateOfficerAssignments}
                onNavigateToAssignment={() => {
                  if (canAccessMenu("vehicles")) {
                    navigateToMenuSafely("vehicles", {
                      label: moduleInfoMap["vehicles"]?.title,
                    });
                  }
                }}
                onNavigateToVehicles={() => {
                  if (canAccessMenu("vehicles")) {
                    navigateToMenuSafely("vehicles", {
                      label: moduleInfoMap["vehicles"]?.title,
                    });
                  }
                }}
                onLogTransaction={(activity, reference, status) => {
                  logModuleActivity("Admin & Workforce", activity, reference, status, "admin");
                }}
                activeTab={adminTab}
                onTabChange={setAdminTab}
              />
            ) : active === "vehicles" ? (
              <VehicleManagement
                vehicles={vehicles}
                assignments={officerAssignments}
                onUpdateVehicles={handleUpdateVehicles}
                onNavigateToAssignment={() => {
                  setActive("employees");
                  setSelectedRecord(null);
                }}
                onNavigateToFixFlush={() => {
                  if (canAccessMenu("fix-flush")) {
                    setActive("fix-flush");
                    setSelectedRecord(null);
                  }
                }}
                onLogTransaction={(activity, reference, status) => {
                  logModuleActivity("Vehicle Management", activity, reference, status, "vehicles");
                }}
              />
            ) : active === "employees" ? (
              <EmployeeManagement
                employees={employeeRoster}
                vehicles={vehicles}
                assignments={officerAssignments}
                onUpdateEmployees={onUpdateEmployeeRoster}
                onUpdateAssignments={handleUpdateOfficerAssignments}
                onNavigateToAssignment={() => {
                  setActive("vehicles");
                  setSelectedRecord(null);
                }}
                onNavigateToVehicles={() => {
                  setActive("vehicles");
                  setSelectedRecord(null);
                }}
                onLogTransaction={(activity, reference, status) => {
                  logModuleActivity("Employee Management", activity, reference, status, "employees");
                }}
                lockedDepartment="MH"
                groupBy="position"
              />
            ) : active === "fix-flush" ? (
              <FixFlushManagement vehicles={vehicles} employees={employeeRoster} />
            ) : active === "pm-schedule" ? (
              <PmScheduleManagement vehicles={vehicles} employees={employeeRoster} />
            ) : active === "tire-stock" ? (
              <TireStockManagement vehicles={vehicles} />
            ) : active === "pre-start" ? (
              <PreStartInspection
                vehicles={vehicles}
                onNavigateToFixFlush={() => {
                  setActive("fix-flush");
                  setSelectedRecord(null);
                }}
              />
            ) : active === "fuel" ? (
              <FuelManagement vehicles={vehicles} />
            ) : active === "ev-charging" ? (
              <EvChargingManagement vehicles={vehicles} employees={employeeRoster} />
            ) : active === "delivery-points" ? (
              <DeliveryPointsManagement
                onNavigateToTransport={() => {
                  setActive("transport");
                  setSelectedRecord(null);
                }}
              />
            ) : active === "manpower-planning" ? (
              <DailyDutyAssignmentPanel
                employees={employeeRoster}
                vehicles={vehicles}
              />
            ) : active === "transport-stats" ? (
              <TransportStatisticsView
                vehicles={vehicles}
                employees={employeeRoster}
              />
            ) : active === "mh-report" ? (
              <MaterialHandlingReportView
                vehicles={vehicles}
                employees={employeeRoster}
              />
            ) : active === "vehicle-performance" ? (
              <VehiclePerformanceView
                vehicles={vehicles}
                currentUserName={
                  currentUser
                    ? `${currentUser.employeeName} (${currentUser.employeeId})`
                    : "WMS User"
                }
              />
            ) : active === "transport" ? (
              <TransportOperations
                vehicles={vehicles}
                assignments={officerAssignments}
                employees={employeeRoster}
                onNavigateToAssignments={() => {
                  setActive("employees");
                  setSelectedRecord(null);
                }}
                onNavigateToVehicles={() => {
                  setActive("vehicles");
                  setSelectedRecord(null);
                }}
              />
            ) : active === "slit" ? (
              <SlitFilmManagement
                activeMode={slitMode}
                onModeChange={setSlitMode}
                onNavigateToAdminShiftSchedule={
                  canAccessMenu("admin")
                    ? () => {
                        setActive("admin");
                        setAdminTab("shift_schedule");
                        setSelectedRecord(null);
                      }
                    : undefined
                }
                onLogTransaction={(activity, reference, status) => {
                  logModuleActivity("Slit / Film", activity, reference, status, "slit");
                }}
              />
            ) : active === "coil" ? (
              <CoilManagement
                activeMode={coilMode}
                onModeChange={setCoilMode}
                onStockSummaryChange={(coils: CoilStockRecord[]) => {
                  setInventory((prev) => {
                    const nonCoil = prev.filter((item) => item.module !== "coil");
                    const mappedCoil: RecordItem[] = coils
                      .filter((c) => c.weightKg > 0 && c.status !== "issued")
                      .map((c, idx) => ({
                        id: 900000 + idx,
                        module: "coil",
                        code: c.batch,
                        name: `${c.grade} ${c.certThickness}x${c.width}mm (${c.manufacturer})`,
                        location: c.location,
                        qty: Number((c.weightKg / 1000).toFixed(2)),
                        unit: "TON",
                        status: c.status === "available" ? "Available" : "Pending",
                        updatedAt: c.scanTimestamp,
                      }));
                    return [...mappedCoil, ...nonCoil];
                  });
                }}
                onLogTransaction={(activity, reference, status) => {
                  logModuleActivity("Coil Management", activity, reference, status, "coil");
                }}
              />
            ) : active === "rm" ? (
              <RmSheetManagement
                activeMode={rmMode}
                onModeChange={setRmMode}
                onStockSummaryChange={(rmItems: RmStockRecord[]) => {
                  setInventory((prev) => {
                    const nonRm = prev.filter((item) => item.module !== "rm");
                    const mappedRm: RecordItem[] = rmItems
                      .filter((r) => r.weightKg > 0 && r.status !== "issued")
                      .map((r, idx) => ({
                        id: 800000 + idx,
                        module: "rm",
                        code: r.batchHu || r.batch,
                        name: r.description || `${r.grade} ${r.certThickness}x${r.width}x${r.length}mm (${r.manufacturer})`,
                        location: r.location,
                        qty: Number((r.weightKg / 1000).toFixed(2)),
                        unit: "TON",
                        status: r.status === "available" ? "Available" : "Pending",
                        updatedAt: r.scanTimestamp,
                      }));
                    return [...mappedRm, ...nonRm];
                  });
                }}
                onLogTransaction={(activity, reference, status) => {
                  logModuleActivity("RM Steel Sheet", activity, reference, status, "rm");
                }}
              />
            ) : (
              <ModulePage
                key={active}
                module={active}
                rows={moduleRows}
                onAdd={() => setShowModal(true)}
                onSelect={setSelectedRecord}
                onNavigate={(mod) => {
                  if (canAccessMenu(mod)) {
                    navigateToMenuSafely(mod, {
                      label: moduleInfoMap[mod]?.title,
                    });
                  }
                }}
              />
            )}
              </RbacActionScope>
            )}
            </Suspense>

            {selectedRecord && (
              <section className="panel" style={{ marginTop: 20 }}>
                <PanelHeaderComponent
                  title={translations.recordDetailsInspection}
                  subtitle={`Selected: ${selectedRecord.code} · ${selectedRecord.name}`}
                  action={
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        className="button danger"
                        onClick={() => deleteRecord(selectedRecord)}
                      >
                        {translations.deleteRecord}
                      </button>
                      <button
                        className="button secondary"
                        onClick={() => setSelectedRecord(null)}
                      >
                        {translations.close}
                      </button>
                    </div>
                  }
                />

                <div className="table-wrap">
                  <table>
                    <tbody>
                      <tr>
                        <td style={{ fontWeight: 700, width: 220, background: "#fafbfc" }}>{translations.recordId}</td>
                        <td>{selectedRecord.id}</td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 700, background: "#fafbfc" }}>{translations.moduleLabel}</td>
                        <td style={{ textTransform: "capitalize" }}>{selectedRecord.module}</td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 700, background: "#fafbfc" }}>{translations.codeIdLabel}</td>
                        <td><span className="code">{selectedRecord.code}</span></td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 700, background: "#fafbfc" }}>{translations.descriptionLabel}</td>
                        <td>{selectedRecord.name}</td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 700, background: "#fafbfc" }}>{translations.locationDeptLabel}</td>
                        <td>{selectedRecord.location}</td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 700, background: "#fafbfc" }}>{translations.qtyMeasuredLabel}</td>
                        <td>
                          <strong>{Number(selectedRecord.qty).toLocaleString("en-US", { maximumFractionDigits: 2 })}</strong> {selectedRecord.unit}
                        </td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 700, background: "#fafbfc" }}>{translations.statusLabel}</td>
                        <td><StatusBadge value={selectedRecord.status} /></td>
                      </tr>
                      {selectedRecord.updatedAt && (
                        <tr>
                          <td style={{ fontWeight: 700, background: "#fafbfc" }}>{translations.lastActivityTime}</td>
                          <td>{selectedRecord.updatedAt}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}


          </main>
        </div>

        {/* Dynamic Section-Aware Bottom Navigation Bar */}
        {mobileBottomNavItems.length > 0 && (
          <nav
            aria-label={language === "th" ? "เมนูลัดหน้างานมือถือ" : "Mobile Floor Navigation"}
            className={`mobile-bottom-nav ${
              active === "coil" ? "flex" : "sm:hidden flex"
            } fixed bottom-0 right-0 min-h-[56px] z-40 bg-white/95 dark:bg-[#091322]/95 backdrop-blur-md border-t border-slate-200 dark:border-[#1e3a5f] shadow-[0_-4px_16px_rgba(0,0,0,0.14)] px-1 items-center ${
              mobileBottomNavItems.length > 5
                ? "overflow-x-auto no-scrollbar justify-start sm:justify-around"
                : "justify-around"
            }`}
          >
            {mobileBottomNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  ref={item.isActive ? activeBottomNavBtnRef : undefined}
                  type="button"
                  aria-current={item.isActive ? "page" : undefined}
                  onClick={() => {
                    item.onSelect();
                    if (typeof window !== "undefined" && window.innerWidth <= 768) {
                      setSidebarCollapsed(true);
                    }
                  }}
                  className={`${
                    mobileBottomNavItems.length > 5
                      ? "shrink-0 min-w-[74px] sm:flex-1 sm:min-w-0"
                      : "flex-1 min-w-0"
                  } min-h-[52px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition-all active:scale-95 cursor-pointer select-none ${
                    item.isActive
                      ? "font-extrabold"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  }`}
                >
                  <div
                    className={`p-1.5 rounded-lg transition-all flex items-center justify-center ${
                      item.isActive
                        ? item.activeClass + " border shadow-xs"
                        : "bg-transparent"
                    }`}
                  >
                    <Icon size={17} />
                  </div>
                  <span
                    className={`text-[10px] leading-tight whitespace-nowrap truncate max-w-full overflow-hidden text-ellipsis font-bold ${
                      item.isActive
                        ? "text-slate-900 dark:text-slate-100 font-black"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {showModal && (
        <EntryModal
          module={active === "dashboard" ? "slit" : active}
          onClose={() => setShowModal(false)}
          onSave={saveEntry}
        />
      )}

      <LoginGateModal
        employees={employeeRoster}
        syncStatus={employeeSyncStatus}
        onRetrySync={onRetrySyncEmployees}
        onLoginSuccess={(landingMenu, landingSubTab) => {
          saveMaterialHandlingUnlockedState(false);
          setIsMhUnlocked(false);
          setMaterialHandlingExpanded(false);
          setMhLockPromptTarget(null);
          navigateToDestination({
            activeMenu: landingMenu,
            subTab: landingSubTab,
          });
        }}
      />

      {mhLockPromptTarget && !isMhUnlocked && (
        <MaterialHandlingLockGate
          mode="modal"
          language={language}
          targetLabel={mhLockPromptTarget.label || translations.materialHandling}
          onCancel={() => setMhLockPromptTarget(null)}
          onUnlockSuccess={() => {
            const target = mhLockPromptTarget;
            setIsMhUnlocked(true);
            setMhLockPromptTarget(null);
            if (target.expandSidebarGroup) {
              setMaterialHandlingExpanded(true);
            }
            setActive(target.menuId);
            setSelectedRecord(null);
            if (typeof window !== "undefined" && window.innerWidth <= 768) {
              setSidebarCollapsed(true);
            }
            showNotification(
              language === "en"
                ? "Material Handling unlocked"
                : "ปลดล็อกเมนูการจัดการขนย้ายวัสดุแล้ว"
            );
          }}
        />
      )}

      {toast && (
        <div className="toast">
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}

export default function App() {
  const [employeeRoster, setEmployeeRoster] = useState<Employee[]>(() => loadStoredEmployees());
  const [employeeSyncStatus, setEmployeeSyncStatus] = useState<WmsEmployeeSyncStatus>({
    isLoading: true,
    hasSyncedFromServer: false,
    error: null,
  });

  useEffect(() => {
    const unsubEmployees = subscribeToWmsEmployees(
      (cloudRoster) => {
        setEmployeeRoster(cloudRoster);
      },
      (status) => {
        setEmployeeSyncStatus(status);
      }
    );
    return () => {
      unsubEmployees();
    };
  }, []);

  const handleRetrySyncEmployees = async () => {
    setEmployeeSyncStatus((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const freshList = await fetchWmsEmployeesOnce();
      setEmployeeRoster(freshList);
      setEmployeeSyncStatus({
        isLoading: false,
        hasSyncedFromServer: true,
        error: null,
      });
    } catch (err) {
      setEmployeeSyncStatus({
        isLoading: false,
        hasSyncedFromServer: false,
        error:
          err instanceof Error
            ? err.message
            : "ไม่สามารถโหลดรายชื่อพนักงานจากฐานข้อมูลกลางได้",
      });
    }
  };

  const handleUpdateEmployeeRoster = (updated: Employee[]) => {
    setEmployeeRoster((prev) => {
      saveStoredEmployees(updated);
      void syncEmployeeRosterDiffToCloud(prev, updated);
      return updated;
    });
  };

  const handleRegisterBootstrapEmployee = (emp: Employee) => {
    setEmployeeRoster((prev) => {
      const next = [emp, ...prev.filter((e) => e.employeeId !== emp.employeeId)];
      saveStoredEmployees(next);
      return next;
    });
  };

  return (
    <LanguageProvider>
      <AuthProvider
        employees={employeeRoster}
        onRegisterBootstrapEmployee={handleRegisterBootstrapEmployee}
      >
        <WmsApp
          employeeRoster={employeeRoster}
          onUpdateEmployeeRoster={handleUpdateEmployeeRoster}
          employeeSyncStatus={employeeSyncStatus}
          onRetrySyncEmployees={handleRetrySyncEmployees}
        />
      </AuthProvider>
    </LanguageProvider>
  );
}
