/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  FileWarning,
  History,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import { Employee } from "../types/officer";
import { getActiveRecorderDisplay } from "../services/authWorkforceService";
import { formatLocalYmd } from "../services/weeklyShiftScheduleService";
import {
  ComputedWarningLifecycle,
  MAX_WARNING_PDF_BYTES,
  WARNING_CATEGORY_OPTIONS,
  WARNING_LEVEL_OPTIONS,
  WARNING_VALIDITY_PRESETS,
  WarningLetterRecord,
  WarningLevel,
  WarningRecordStatus,
  buildNextWarningNo,
  calculateExpiryDateYmd,
  computeWarningLifecycle,
  deleteWarningLetterFromCloud,
  fetchWarningLetterPdfBlob,
  fetchWarningLettersOnce,
  formatFileSize,
  formatThaiDateShort,
  getWarningLevelMeta,
  loadCachedWarningLetters,
  saveCachedWarningLetters,
  saveWarningLetterToCloud,
} from "../services/warningLetterService";

interface AdminWarningLettersViewProps {
  employees: Employee[];
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

type ViewMode = "records" | "by_employee";
type LifecycleFilter = "all" | ComputedWarningLifecycle;

interface WarningFormState {
  id?: string;
  warningNo: string;
  employeeId: string;
  employeeName: string;
  department: string;
  jobPosition: string;
  warningLevel: WarningLevel;
  category: string;
  customCategory: string;
  subject: string;
  description: string;
  incidentDate: string;
  issueDate: string;
  validityDays: number;
  issuedBy: string;
  status: WarningRecordStatus;
  notes: string;
  existingHasPdf: boolean;
  existingPdfFileName?: string;
  existingPdfFileSize?: number;
  existingPdfChunkCount?: number;
  removeExistingPdf: boolean;
}

const FIORI_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const FIORI_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIORI_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] !font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]";
const FIORI_SELECT = `${FIORI_INPUT} cursor-pointer`;
const FIORI_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_PRIMARY = `${FIORI_BTN_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const FIORI_BTN_SECONDARY = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_EXCEL = `${FIORI_BTN_BASE} border-[#b9c9d2] bg-white text-[#107e3e] hover:border-[#107e3e] hover:bg-[#f0fdf4] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40`;
const FIORI_BTN_COMPACT_BASE =
  "inline-flex h-[24px] items-center justify-center gap-1 rounded-[4px] border px-2 !text-[11px] !font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const FIORI_BTN_COMPACT_PRIMARY = `${FIORI_BTN_COMPACT_BASE} border-[#087eaf] bg-[#087eaf] text-white hover:border-[#075985] hover:bg-[#075985]`;
const FIORI_BTN_COMPACT_SECONDARY = `${FIORI_BTN_COMPACT_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const FIORI_BTN_COMPACT_DANGER = `${FIORI_BTN_COMPACT_BASE} border-[#fca5a5] bg-white text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#111e38] dark:text-rose-300 dark:hover:bg-rose-950/40`;
const FIORI_BTN_COMPACT_DANGER_SOLID = `${FIORI_BTN_COMPACT_BASE} border-[#bb0000] bg-[#bb0000] text-white hover:bg-[#991b1b]`;
const FIORI_BTN_ICON =
  "inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const WL_KPI_CELL =
  "flex min-w-0 flex-col justify-center px-3 py-2 text-left transition-colors sm:px-3.5 sm:py-2.5";
const WL_KPI_LABEL =
  "truncate !text-[11px] font-semibold !leading-tight whitespace-nowrap text-[#6a6d70] dark:text-slate-400";

function getLifecycleVisual(lifecycle: ComputedWarningLifecycle) {
  switch (lifecycle) {
    case "active":
      return {
        label: "ยังมีผลบังคับ",
        textClass: "text-[#bb0000] dark:text-rose-400",
        barClass: "bg-[#dc2626] dark:bg-rose-400",
        Icon: ShieldAlert,
      };
    case "expiring_soon":
      return {
        label: "ใกล้หมดอายุ",
        textClass: "text-[#b45309] dark:text-amber-400",
        barClass: "bg-[#d97706] dark:bg-amber-400",
        Icon: Clock,
      };
    case "expired":
      return {
        label: "หมดอายุแล้ว",
        textClass: "text-[#107e3e] dark:text-emerald-400",
        barClass: "bg-[#107e3e] dark:bg-emerald-400",
        Icon: CheckCircle2,
      };
    case "revoked":
      return {
        label: "ยกเลิกแล้ว",
        textClass: "text-[#5b738b] dark:text-slate-400",
        barClass: "bg-slate-400 dark:bg-slate-500",
        Icon: Ban,
      };
  }
}

function getLevelColorClass(level: WarningLevel): string {
  switch (level) {
    case "verbal":
      return "text-[#075985] dark:text-[#38bdf8]";
    case "written_1":
      return "text-[#b45309] dark:text-amber-400";
    case "written_2":
      return "text-[#c2410c] dark:text-orange-400";
    case "final":
      return "text-[#bb0000] dark:text-rose-400";
    case "suspension":
      return "text-[#881337] dark:text-rose-300";
  }
}

function suggestNextWarningLevel(activeRecords: WarningLetterRecord[]): WarningLevel {
  if (activeRecords.length === 0) return "written_1";
  const highestRank = Math.max(...activeRecords.map((r) => getWarningLevelMeta(r.warningLevel).rank));
  if (highestRank <= 1) return "written_1";
  if (highestRank === 2) return "written_2";
  if (highestRank === 3) return "final";
  return "suspension";
}

export function AdminWarningLettersView({
  employees,
  onLogTransaction,
}: AdminWarningLettersViewProps) {
  const todayYmd = useMemo(() => formatLocalYmd(new Date()), []);
  const [records, setRecords] = useState<WarningLetterRecord[]>(() => loadCachedWarningLetters());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Filters & view mode
  const [viewMode, setViewMode] = useState<ViewMode>("records");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [lifecycleFilter, setLifecycleFilter] = useState<LifecycleFilter>("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add / Edit Modal state
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [formState, setFormState] = useState<WarningFormState | null>(null);
  const [employeePickerSearch, setEmployeePickerSearch] = useState<string>("");
  const [selectedPdfFile, setSelectedPdfFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);

  // Employee History Modal state
  const [historyEmployeeKey, setHistoryEmployeeKey] = useState<string | null>(null);

  // In-App PDF Viewer Modal state
  const [pdfViewerState, setPdfViewerState] = useState<{
    record: WarningLetterRecord;
    blobUrl: string | null;
    fileName: string;
    loading: boolean;
    error: string | null;
  } | null>(null);

  // Load latest records from Firestore once on mount
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    void fetchWarningLettersOnce(500)
      .then((cloudRecords) => {
        if (active) setRecords(cloudRecords);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-dismiss feedback toast
  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 4500);
    return () => window.clearTimeout(t);
  }, [feedback]);

  // Clean up object URL when closing PDF viewer
  const closePdfViewer = () => {
    setPdfViewerState((prev) => {
      if (prev?.blobUrl) {
        URL.revokeObjectURL(prev.blobUrl);
      }
      return null;
    });
  };

  useEffect(() => {
    return () => {
      if (pdfViewerState?.blobUrl) {
        URL.revokeObjectURL(pdfViewerState.blobUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close modals on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (pdfViewerState) {
        closePdfViewer();
      } else if (isFormOpen) {
        setIsFormOpen(false);
      } else if (historyEmployeeKey) {
        setHistoryEmployeeKey(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pdfViewerState, isFormOpen, historyEmployeeKey]);

  const sortedEmployees = useMemo(() => {
    return [...employees].sort((a, b) => {
      if (a.employmentStatus !== b.employmentStatus) {
        return a.employmentStatus === "Active" ? -1 : 1;
      }
      return a.employeeName.localeCompare(b.employeeName, "th");
    });
  }, [employees]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.department?.trim()) set.add(e.department.trim());
    });
    records.forEach((r) => {
      if (r.department?.trim()) set.add(r.department.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [employees, records]);

  // Enrich every record with live lifecycle / age computations
  const enrichedRecords = useMemo(() => {
    return records.map((record) => ({
      record,
      lifecycleInfo: computeWarningLifecycle(record, todayYmd),
    }));
  }, [records, todayYmd]);

  // KPI Metrics
  const kpiStats = useMemo(() => {
    let activeCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;
    let revokedCount = 0;
    let withPdfCount = 0;
    const uniqueEmpSet = new Set<string>();
    const activeEmpSet = new Set<string>();

    enrichedRecords.forEach(({ record, lifecycleInfo }) => {
      const empKey = (record.employeeId || record.employeeName).trim().toLowerCase();
      uniqueEmpSet.add(empKey);
      if (record.hasPdf) withPdfCount += 1;

      if (lifecycleInfo.lifecycle === "active") {
        activeCount += 1;
        activeEmpSet.add(empKey);
      } else if (lifecycleInfo.lifecycle === "expiring_soon") {
        expiringSoonCount += 1;
        activeEmpSet.add(empKey);
      } else if (lifecycleInfo.lifecycle === "expired") {
        expiredCount += 1;
      } else if (lifecycleInfo.lifecycle === "revoked") {
        revokedCount += 1;
      }
    });

    const total = enrichedRecords.length;
    const effectiveActiveTotal = activeCount + expiringSoonCount;
    const pdfPct = total > 0 ? Math.round((withPdfCount / total) * 100) : 0;

    return {
      total,
      uniqueEmployeeCount: uniqueEmpSet.size,
      activeEmployeeCount: activeEmpSet.size,
      activeCount,
      effectiveActiveTotal,
      expiringSoonCount,
      expiredCount,
      revokedCount,
      withPdfCount,
      pdfPct,
    };
  }, [enrichedRecords]);

  // Filtered records for main table
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRecords.filter(({ record, lifecycleInfo }) => {
      if (departmentFilter !== "all" && record.department !== departmentFilter) return false;
      if (levelFilter !== "all" && record.warningLevel !== levelFilter) return false;
      if (lifecycleFilter !== "all") {
        if (lifecycleFilter === "active") {
          if (
            lifecycleInfo.lifecycle !== "active" &&
            lifecycleInfo.lifecycle !== "expiring_soon"
          ) {
            return false;
          }
        } else if (lifecycleInfo.lifecycle !== lifecycleFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        record.employeeName.toLowerCase().includes(q) ||
        record.employeeId.toLowerCase().includes(q) ||
        record.warningNo.toLowerCase().includes(q) ||
        record.department.toLowerCase().includes(q) ||
        record.subject.toLowerCase().includes(q) ||
        record.category.toLowerCase().includes(q) ||
        (record.description || "").toLowerCase().includes(q)
      );
    });
  }, [enrichedRecords, departmentFilter, levelFilter, lifecycleFilter, searchQuery]);

  // Employee grouped summary for "ประวัติสะสมรายบุคคล" view
  const employeeSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        empKey: string;
        employeeId: string;
        employeeName: string;
        department: string;
        jobPosition: string;
        items: typeof enrichedRecords;
        totalCount: number;
        activeCount: number;
        expiringSoonCount: number;
        expiredCount: number;
        pdfCount: number;
        highestActiveLevel: WarningLevel | null;
        latestIssueDate: string;
        nearestExpiryDate: string | null;
      }
    >();

    filteredRecords.forEach((entry) => {
      const { record, lifecycleInfo } = entry;
      const empKey = (record.employeeId || record.employeeName).trim().toLowerCase();
      let grp = map.get(empKey);
      if (!grp) {
        const masterEmp = employees.find(
          (e) =>
            e.employeeId.trim().toLowerCase() === empKey ||
            e.employeeName.trim().toLowerCase() === record.employeeName.trim().toLowerCase()
        );
        grp = {
          empKey,
          employeeId: record.employeeId,
          employeeName: record.employeeName,
          department: record.department || masterEmp?.department || "-",
          jobPosition: record.jobPosition || masterEmp?.jobPosition || "-",
          items: [],
          totalCount: 0,
          activeCount: 0,
          expiringSoonCount: 0,
          expiredCount: 0,
          pdfCount: 0,
          highestActiveLevel: null,
          latestIssueDate: record.issueDate,
          nearestExpiryDate: null,
        };
        map.set(empKey, grp);
      }

      grp.items.push(entry);
      grp.totalCount += 1;
      if (record.hasPdf) grp.pdfCount += 1;
      if (record.issueDate > grp.latestIssueDate) grp.latestIssueDate = record.issueDate;

      const isCurrentlyEffective =
        lifecycleInfo.lifecycle === "active" || lifecycleInfo.lifecycle === "expiring_soon";
      if (isCurrentlyEffective) {
        grp.activeCount += 1;
        if (lifecycleInfo.lifecycle === "expiring_soon") grp.expiringSoonCount += 1;
        if (
          !grp.highestActiveLevel ||
          getWarningLevelMeta(record.warningLevel).rank >
            getWarningLevelMeta(grp.highestActiveLevel).rank
        ) {
          grp.highestActiveLevel = record.warningLevel;
        }
        if (!grp.nearestExpiryDate || record.expiryDate < grp.nearestExpiryDate) {
          grp.nearestExpiryDate = record.expiryDate;
        }
      } else if (lifecycleInfo.lifecycle === "expired") {
        grp.expiredCount += 1;
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount;
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      return b.latestIssueDate.localeCompare(a.latestIssueDate);
    });
  }, [filteredRecords, employees]);

  // History modal data for selected employee
  const selectedEmployeeHistory = useMemo(() => {
    if (!historyEmployeeKey) return null;
    const key = historyEmployeeKey.trim().toLowerCase();
    const items = enrichedRecords.filter(
      ({ record }) =>
        (record.employeeId || "").trim().toLowerCase() === key ||
        record.employeeName.trim().toLowerCase() === key
    );
    const masterEmp = employees.find(
      (e) =>
        e.employeeId.trim().toLowerCase() === key ||
        e.employeeName.trim().toLowerCase() === key
    );
    const firstRec = items[0]?.record;
    const activeItems = items.filter(
      (x) =>
        x.lifecycleInfo.lifecycle === "active" || x.lifecycleInfo.lifecycle === "expiring_soon"
    );
    return {
      employeeId: masterEmp?.employeeId || firstRec?.employeeId || "-",
      employeeName: masterEmp?.employeeName || firstRec?.employeeName || "-",
      department: masterEmp?.department || firstRec?.department || "-",
      jobPosition: masterEmp?.jobPosition || firstRec?.jobPosition || "-",
      items,
      activeCount: activeItems.length,
      expiredCount: items.filter((x) => x.lifecycleInfo.lifecycle === "expired").length,
    };
  }, [historyEmployeeKey, enrichedRecords, employees]);

  // Active warnings for the employee currently picked inside the Add/Edit modal
  const formSelectedEmployeeActiveWarnings = useMemo(() => {
    if (!formState?.employeeId) return [];
    const empKey = formState.employeeId.trim().toLowerCase();
    return enrichedRecords
      .filter(({ record, lifecycleInfo }) => {
        if (formState.id && record.id === formState.id) return false;
        const match =
          record.employeeId.trim().toLowerCase() === empKey ||
          record.employeeName.trim().toLowerCase() === formState.employeeName.trim().toLowerCase();
        return (
          match &&
          (lifecycleInfo.lifecycle === "active" || lifecycleInfo.lifecycle === "expiring_soon")
        );
      })
      .map((x) => x.record);
  }, [formState, enrichedRecords]);

  // Employee picker filtered list inside modal
  const filteredModalEmployees = useMemo(() => {
    const q = employeePickerSearch.trim().toLowerCase();
    if (!q) return sortedEmployees;
    return sortedEmployees.filter(
      (e) =>
        e.employeeName.toLowerCase().includes(q) ||
        e.employeeId.toLowerCase().includes(q) ||
        (e.department || "").toLowerCase().includes(q)
    );
  }, [sortedEmployees, employeePickerSearch]);

  const openCreateModal = (prefillEmployee?: {
    employeeId: string;
    employeeName: string;
    department: string;
    jobPosition?: string;
  }) => {
    const defaultIssuer = getActiveRecorderDisplay("Supervisor").label;
    const emp = prefillEmployee || sortedEmployees[0];
    const empId = emp?.employeeId || "";
    const existingActiveForEmp = empId
      ? enrichedRecords
          .filter(
            ({ record, lifecycleInfo }) =>
              record.employeeId.trim().toLowerCase() === empId.trim().toLowerCase() &&
              (lifecycleInfo.lifecycle === "active" ||
                lifecycleInfo.lifecycle === "expiring_soon")
          )
          .map((x) => x.record)
      : [];

    setFormState({
      warningNo: buildNextWarningNo(records, todayYmd),
      employeeId: emp?.employeeId || "",
      employeeName: emp?.employeeName || "",
      department: emp?.department || "",
      jobPosition: emp?.jobPosition || "",
      warningLevel: suggestNextWarningLevel(existingActiveForEmp),
      category: WARNING_CATEGORY_OPTIONS[0],
      customCategory: "",
      subject: "",
      description: "",
      incidentDate: todayYmd,
      issueDate: todayYmd,
      validityDays: 365,
      issuedBy: defaultIssuer,
      status: "active",
      notes: "",
      existingHasPdf: false,
      removeExistingPdf: false,
    });
    setEmployeePickerSearch("");
    setSelectedPdfFile(null);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (record: WarningLetterRecord) => {
    const isPresetCat = WARNING_CATEGORY_OPTIONS.includes(record.category);
    setFormState({
      id: record.id,
      warningNo: record.warningNo,
      employeeId: record.employeeId,
      employeeName: record.employeeName,
      department: record.department,
      jobPosition: record.jobPosition || "",
      warningLevel: record.warningLevel,
      category: isPresetCat ? record.category : "อื่นๆ",
      customCategory: isPresetCat ? "" : record.category,
      subject: record.subject,
      description: record.description || "",
      incidentDate: record.incidentDate,
      issueDate: record.issueDate,
      validityDays: record.validityDays,
      issuedBy: record.issuedBy,
      status: record.status,
      notes: record.notes || "",
      existingHasPdf: record.hasPdf,
      existingPdfFileName: record.pdfFileName,
      existingPdfFileSize: record.pdfFileSize,
      existingPdfChunkCount: record.pdfChunkCount,
      removeExistingPdf: false,
    });
    setEmployeePickerSearch("");
    setSelectedPdfFile(null);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSelectEmployeeInForm = (employeeId: string) => {
    const emp = employees.find((e) => e.employeeId === employeeId);
    if (!emp || !formState) return;

    const activeForEmp = enrichedRecords
      .filter(
        ({ record, lifecycleInfo }) =>
          (!formState.id || record.id !== formState.id) &&
          record.employeeId.trim().toLowerCase() === emp.employeeId.trim().toLowerCase() &&
          (lifecycleInfo.lifecycle === "active" || lifecycleInfo.lifecycle === "expiring_soon")
      )
      .map((x) => x.record);

    setFormState({
      ...formState,
      employeeId: emp.employeeId,
      employeeName: emp.employeeName,
      department: emp.department || "",
      jobPosition: emp.jobPosition || "",
      warningLevel: formState.id ? formState.warningLevel : suggestNextWarningLevel(activeForEmp),
    });
  };

  const handlePdfInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setFormError("กรุณาเลือกไฟล์ PDF (.pdf) เท่านั้น");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_WARNING_PDF_BYTES) {
      setFormError(`ไฟล์ PDF มีขนาด ${formatFileSize(file.size)} เกินขีดจำกัดสูงสุด 5 MB`);
      e.target.value = "";
      return;
    }
    setFormError(null);
    setSelectedPdfFile(file);
    if (formState) {
      setFormState({ ...formState, removeExistingPdf: false });
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState) return;

    const cleanWarningNo = formState.warningNo.trim();
    const cleanSubject = formState.subject.trim();
    const resolvedCategory =
      formState.category === "อื่นๆ" && formState.customCategory.trim()
        ? formState.customCategory.trim()
        : formState.category;

    if (!formState.employeeId || !formState.employeeName) {
      setFormError("กรุณาเลือกพนักงานที่ได้รับใบเตือน");
      return;
    }
    if (!cleanWarningNo) {
      setFormError("กรุณาระบุเลขที่ใบเตือน");
      return;
    }
    if (!cleanSubject) {
      setFormError("กรุณาระบุหัวข้อ / สรุปความผิด");
      return;
    }

    const safeValidity = Math.max(1, Math.min(3650, Math.round(Number(formState.validityDays) || 365)));
    const expiryDate = calculateExpiryDateYmd(formState.issueDate, safeValidity);
    const recorder = getActiveRecorderDisplay("Supervisor").label;

    setIsSaving(true);
    setFormError(null);
    try {
      const saved = await saveWarningLetterToCloud({
        record: {
          id: formState.id,
          warningNo: cleanWarningNo,
          employeeId: formState.employeeId,
          employeeName: formState.employeeName,
          department: formState.department,
          jobPosition: formState.jobPosition || undefined,
          warningLevel: formState.warningLevel,
          category: resolvedCategory,
          subject: cleanSubject,
          description: formState.description.trim() || undefined,
          incidentDate: formState.incidentDate,
          issueDate: formState.issueDate,
          validityDays: safeValidity,
          expiryDate,
          issuedBy: formState.issuedBy.trim() || recorder,
          status: formState.status,
          hasPdf: formState.existingHasPdf && !formState.removeExistingPdf,
          pdfFileName:
            formState.existingHasPdf && !formState.removeExistingPdf
              ? formState.existingPdfFileName
              : undefined,
          pdfFileSize:
            formState.existingHasPdf && !formState.removeExistingPdf
              ? formState.existingPdfFileSize
              : undefined,
          pdfChunkCount:
            formState.existingHasPdf && !formState.removeExistingPdf
              ? formState.existingPdfChunkCount
              : undefined,
          notes: formState.notes.trim() || undefined,
          updatedBy: recorder,
        },
        previousChunkCount: formState.existingPdfChunkCount || 0,
        pdfFile: selectedPdfFile,
        removeExistingPdf: formState.removeExistingPdf && !selectedPdfFile,
      });

      setRecords((prev) => {
        const next = [saved, ...prev.filter((item) => item.id !== saved.id)].sort((a, b) =>
          b.issueDate.localeCompare(a.issueDate)
        );
        saveCachedWarningLetters(next);
        return next;
      });

      onLogTransaction?.(
        `${formState.id ? "แก้ไข" : "บันทึก"}ข้อมูลใบเตือน ${saved.warningNo} — ${saved.employeeName} (${getWarningLevelMeta(saved.warningLevel).shortTh})`,
        saved.warningNo,
        "Completed"
      );

      setIsFormOpen(false);
      setFormState(null);
      setSelectedPdfFile(null);
      setFeedback({
        type: "success",
        text: `${formState.id ? "อัปเดต" : "บันทึก"}ใบเตือน ${saved.warningNo} ของ ${saved.employeeName} เรียบร้อยแล้ว`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "ไม่สามารถบันทึกข้อมูลใบเตือนได้";
      setFormError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleRevoke = async (record: WarningLetterRecord) => {
    const nextStatus: WarningRecordStatus = record.status === "revoked" ? "active" : "revoked";
    const recorder = getActiveRecorderDisplay("Supervisor").label;
    setIsSaving(true);
    try {
      const saved = await saveWarningLetterToCloud({
        record: {
          ...record,
          status: nextStatus,
          updatedBy: recorder,
        },
      });
      setRecords((prev) => {
        const next = prev.map((r) => (r.id === saved.id ? saved : r));
        saveCachedWarningLetters(next);
        return next;
      });
      onLogTransaction?.(
        `${nextStatus === "revoked" ? "ยกเลิก" : "คืนสถานะ"}ใบเตือน ${saved.warningNo} (${saved.employeeName})`,
        saved.warningNo,
        "Completed"
      );
      setFeedback({
        type: "success",
        text:
          nextStatus === "revoked"
            ? `ยกเลิกใบเตือน ${saved.warningNo} เรียบร้อยแล้ว`
            : `คืนสถานะมีผลบังคับให้ใบเตือน ${saved.warningNo} เรียบร้อยแล้ว`,
      });
    } catch {
      setFeedback({ type: "error", text: "ไม่สามารถอัปเดตสถานะใบเตือนได้ กรุณาลองใหม่อีกครั้ง" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRecord = async (record: WarningLetterRecord) => {
    setConfirmDeleteId(null);
    setIsSaving(true);
    try {
      await deleteWarningLetterFromCloud(record);
      setRecords((prev) => {
        const next = prev.filter((r) => r.id !== record.id);
        saveCachedWarningLetters(next);
        return next;
      });
      onLogTransaction?.(
        `ลบข้อมูลใบเตือน ${record.warningNo} (${record.employeeName})`,
        record.warningNo,
        "Completed"
      );
      setFeedback({
        type: "success",
        text: `ลบข้อมูลใบเตือน ${record.warningNo} เรียบร้อยแล้ว`,
      });
    } catch {
      setFeedback({ type: "error", text: "ไม่สามารถลบข้อมูลใบเตือนได้ กรุณาลองใหม่อีกครั้ง" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenPdfViewer = async (record: WarningLetterRecord) => {
    if (!record.hasPdf) return;
    setPdfViewerState({
      record,
      blobUrl: null,
      fileName: record.pdfFileName || `${record.warningNo}.pdf`,
      loading: true,
      error: null,
    });
    try {
      const result = await fetchWarningLetterPdfBlob(record);
      if (!result) {
        setPdfViewerState({
          record,
          blobUrl: null,
          fileName: record.pdfFileName || `${record.warningNo}.pdf`,
          loading: false,
          error: "ไม่พบไฟล์ PDF ที่แนบไว้ในระบบ กรุณาลองอัปโหลดใหม่อีกครั้ง",
        });
        return;
      }
      const url = URL.createObjectURL(result.blob);
      setPdfViewerState({
        record,
        blobUrl: url,
        fileName: result.fileName,
        loading: false,
        error: null,
      });
    } catch {
      setPdfViewerState({
        record,
        blobUrl: null,
        fileName: record.pdfFileName || `${record.warningNo}.pdf`,
        loading: false,
        error: "เกิดข้อผิดพลาดขณะโหลดไฟล์ PDF",
      });
    }
  };

  const handleDownloadPdfDirect = async (record: WarningLetterRecord) => {
    if (!record.hasPdf) return;
    try {
      const result = await fetchWarningLetterPdfBlob(record);
      if (!result) {
        setFeedback({ type: "error", text: "ไม่พบไฟล์ PDF สำหรับดาวน์โหลด" });
        return;
      }
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.fileName || `${record.warningNo}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setFeedback({ type: "error", text: "ไม่สามารถดาวน์โหลดไฟล์ PDF ได้" });
    }
  };

  const handleRefresh = async () => {
    setIsLoading(true);
    try {
      const latest = await fetchWarningLettersOnce(500);
      setRecords(latest);
      setFeedback({
        type: "success",
        text: `ซิงค์ข้อมูลใบเตือนล่าสุดเรียบร้อยแล้ว (${latest.length} รายการ)`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredRecords.length === 0) {
      setFeedback({ type: "error", text: "ไม่มีข้อมูลใบเตือนตามเงื่อนไขที่กรองสำหรับส่งออก" });
      return;
    }
    const rows = filteredRecords.map(({ record, lifecycleInfo }, idx) => ({
      ลำดับ: idx + 1,
      เลขที่ใบเตือน: record.warningNo,
      รหัสพนักงาน: record.employeeId,
      ชื่อพนักงาน: record.employeeName,
      ส่วนงาน: record.department,
      ตำแหน่ง: record.jobPosition || "-",
      ระดับใบเตือน: getWarningLevelMeta(record.warningLevel).labelTh,
      หมวดความผิด: record.category,
      หัวข้อความผิด: record.subject,
      รายละเอียด: record.description || "-",
      วันที่เกิดเหตุ: record.incidentDate,
      วันที่ออกใบเตือน: record.issueDate,
      อายุใบเตือน_วัน: record.validityDays,
      วันหมดอายุ: record.expiryDate,
      สถานะอายุ: getLifecycleVisual(lifecycleInfo.lifecycle).label,
      คงเหลือ: lifecycleInfo.ageSummaryText,
      ผู้ออกใบเตือน: record.issuedBy,
      ไฟล์แนบ_PDF: record.hasPdf ? record.pdfFileName || "มีไฟล์ PDF" : "ไม่มี",
      หมายเหตุ: record.notes || "-",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "ข้อมูลใบเตือน");
    XLSX.writeFile(wb, `Warning_Letters_${todayYmd}.xlsx`);
  };

  const calculatedFormExpiry = formState
    ? calculateExpiryDateYmd(formState.issueDate, formState.validityDays)
    : "";

  return (
    <div className="space-y-3 text-[#1d2d3e] dark:text-slate-100">
      {/* Feedback Toast */}
      {feedback && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-2.5 rounded-[6px] border px-3.5 py-2 text-[12px] font-semibold ${
            feedback.type === "error"
              ? "border-[#fca5a5] bg-[#fef2f2] text-[#991b1b] dark:border-rose-700/60 dark:bg-rose-950/70 dark:text-rose-200"
              : "border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46] dark:border-emerald-700/60 dark:bg-emerald-950/70 dark:text-emerald-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertTriangle size={14} className="shrink-0 text-[#bb0000] dark:text-rose-400" />
            ) : (
              <CheckCircle2 size={14} className="shrink-0 text-[#107e3e] dark:text-emerald-400" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-[4px] p-1 text-slate-500 hover:bg-slate-200/60 cursor-pointer dark:text-slate-300 dark:hover:bg-white/10"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* SECTION 1: HEADER & ACTION BAR */}
      <section className={FIORI_PANEL}>
        <div className={FIORI_PANEL_HEADER}>
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] bg-[#b91c1c] text-white">
              <FileWarning size={13} />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[12.5px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                ข้อมูลใบเตือนพนักงาน (Warning Letters)
              </h1>
              <p className="truncate text-[10.5px] leading-tight text-[#6a6d70] dark:text-slate-400">
                จัดเก็บรายชื่อพนักงานที่ได้รับใบเตือน แนบไฟล์ PDF ติดตามประวัติสะสมรายบุคคล และคำนวณอายุใบเตือนอัตโนมัติ (มาตรฐาน 1 ปี / 365 วัน)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className={FIORI_BTN_PRIMARY}
            >
              <Plus size={12} className="shrink-0" />
              <span>บันทึกใบเตือนใหม่</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredRecords.length === 0}
              className={FIORI_BTN_EXCEL}
            >
              <FileSpreadsheet size={12} className="shrink-0" />
              <span>ส่งออก Excel</span>
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading}
              className={FIORI_BTN_SECONDARY}
            >
              <RefreshCw size={12} className={isLoading ? "animate-spin shrink-0" : "shrink-0"} />
              <span>รีเฟรช</span>
            </button>
          </div>
        </div>
      </section>

      {/* Unified Compact 5-Column KPI Strip */}
      <section className={FIORI_PANEL}>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#e5eaee] sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0 dark:divide-[#1e3a5f]">
          <button
            type="button"
            onClick={() => setLifecycleFilter("all")}
            className={`${WL_KPI_CELL} cursor-pointer ${
              lifecycleFilter === "all"
                ? "bg-[#edf7fb] dark:bg-[#152b4f]"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className={WL_KPI_LABEL}>ใบเตือนทั้งหมด</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] dark:text-white">
                {kpiStats.total}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                ฉบับ · {kpiStats.uniqueEmployeeCount} คน
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setLifecycleFilter((prev) => (prev === "active" ? "all" : "active"))
            }
            className={`${WL_KPI_CELL} cursor-pointer ${
              lifecycleFilter === "active"
                ? "bg-[#fef2f2] dark:bg-rose-950/40"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className={WL_KPI_LABEL}>
              ยังมีผลบังคับ {lifecycleFilter === "active" ? "(กรอง)" : ""}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#bb0000] dark:text-rose-400">
                {kpiStats.effectiveActiveTotal}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                ฉบับ · {kpiStats.activeEmployeeCount} คน
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setLifecycleFilter((prev) =>
                prev === "expiring_soon" ? "all" : "expiring_soon"
              )
            }
            className={`${WL_KPI_CELL} cursor-pointer ${
              lifecycleFilter === "expiring_soon"
                ? "bg-[#fffbeb] dark:bg-amber-950/40"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className={WL_KPI_LABEL}>
              ใกล้หมดอายุ (≤ 30 วัน) {lifecycleFilter === "expiring_soon" ? "(กรอง)" : ""}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#b45309] dark:text-amber-400">
                {kpiStats.expiringSoonCount}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                ฉบับ
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setLifecycleFilter((prev) => (prev === "expired" ? "all" : "expired"))
            }
            className={`${WL_KPI_CELL} cursor-pointer ${
              lifecycleFilter === "expired"
                ? "bg-[#ecfdf5] dark:bg-emerald-950/40"
                : "bg-white hover:bg-[#f7f9fb] dark:bg-[#111e38] dark:hover:bg-[#152646]"
            }`}
          >
            <div className={WL_KPI_LABEL}>
              หมดอายุแล้ว {lifecycleFilter === "expired" ? "(กรอง)" : ""}
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#107e3e] dark:text-emerald-400">
                {kpiStats.expiredCount}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                ฉบับ{kpiStats.revokedCount > 0 ? ` · ยกเลิก ${kpiStats.revokedCount}` : ""}
              </span>
            </div>
          </button>

          <div className={`${WL_KPI_CELL} col-span-2 sm:col-span-1`}>
            <div className={WL_KPI_LABEL}>แนบเอกสาร PDF แล้ว</div>
            <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#087eaf] dark:text-[#38bdf8]">
                {kpiStats.withPdfCount}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">
                / {kpiStats.total} ฉบับ ({kpiStats.pdfPct}%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: FILTER BAR & DATA TABLE */}
      <section className={FIORI_PANEL}>
        <div className={`${FIORI_PANEL_HEADER} px-3.5 py-2`}>
          {/* Left: View mode switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center divide-x divide-[#d9e0e5] overflow-hidden rounded-[4px] border border-[#b9c9d2] bg-white dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
              <button
                type="button"
                onClick={() => setViewMode("records")}
                className={`inline-flex h-[30px] cursor-pointer items-center gap-1 whitespace-nowrap px-2.5 !text-[11px] !font-semibold !leading-none transition-colors ${
                  viewMode === "records"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                }`}
              >
                <FileText size={11} />
                <span>รายการใบเตือน ({filteredRecords.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("by_employee")}
                className={`inline-flex h-[30px] cursor-pointer items-center gap-1 whitespace-nowrap px-2.5 !text-[11px] !font-semibold !leading-none transition-colors ${
                  viewMode === "by_employee"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#4a5568] hover:bg-[#edf7fb] hover:text-[#075985] dark:text-slate-300 dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                }`}
              >
                <Users size={11} />
                <span>ประวัติสะสมรายบุคคล ({employeeSummaries.length})</span>
              </button>
            </div>
          </div>

          {/* Right: Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="กรองตามส่วนงาน"
              className={`${FIORI_SELECT} !h-[30px] !px-2 !text-[11.5px] !leading-none`}
            >
              <option value="all">ทุกส่วนงาน</option>
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              aria-label="กรองตามระดับใบเตือน"
              className={`${FIORI_SELECT} !h-[30px] !px-2 !text-[11.5px] !leading-none`}
            >
              <option value="all">ทุกระดับใบเตือน</option>
              {WARNING_LEVEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.shortTh}
                </option>
              ))}
            </select>

            <select
              value={lifecycleFilter}
              onChange={(e) => setLifecycleFilter(e.target.value as LifecycleFilter)}
              aria-label="กรองตามสถานะอายุใบเตือน"
              className={`${FIORI_SELECT} !h-[30px] !px-2 !text-[11.5px] !leading-none`}
            >
              <option value="all">ทุกสถานะอายุ</option>
              <option value="active">ยังมีผลบังคับ</option>
              <option value="expiring_soon">ใกล้หมดอายุ (≤ 30 วัน)</option>
              <option value="expired">หมดอายุแล้ว</option>
              <option value="revoked">ยกเลิกแล้ว</option>
            </select>

            <div className="relative min-w-[175px] flex-1 sm:w-52 sm:flex-none">
              <Search
                size={12}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                placeholder="ค้นหาชื่อ, รหัส, เลขที่ใบเตือน..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`${FIORI_INPUT} !h-[30px] w-full !pl-7 !pr-6 !text-[11.5px] !leading-none`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="ล้างคำค้นหา"
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* View Mode 1: All Warning Letter Records Table */}
        {viewMode === "records" ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                  <th className="w-9 whitespace-nowrap !px-3 !py-1.5 text-center">#</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">เลขที่ / วันที่ออก</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">พนักงาน / ส่วนงาน</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">ระดับ & รายละเอียดความผิด</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">อายุใบเตือน & คงเหลือ</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">สถานะ</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">เอกสาร PDF</th>
                  <th className="whitespace-nowrap !px-3 !py-1.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="!px-4 !py-8 text-center">
                      <div className="mx-auto flex max-w-md flex-col items-center gap-1.5">
                        <FileWarning
                          size={22}
                          className="text-slate-300 dark:text-slate-600"
                        />
                        <p className="text-[12px] font-semibold text-[#354a5f] dark:text-slate-300">
                          {records.length === 0
                            ? "ยังไม่มีข้อมูลใบเตือนในระบบ"
                            : "ไม่พบข้อมูลใบเตือนที่ตรงกับเงื่อนไขการค้นหา"}
                        </p>
                        <p className="text-[11px] text-[#6a6d70] dark:text-slate-400">
                          {records.length === 0
                            ? "เริ่มต้นบันทึกรายชื่อพนักงานที่ได้รับใบเตือนพร้อมแนบไฟล์ PDF และกำหนดอายุใบเตือนได้เลย"
                            : "ลองล้างตัวกรองหรือเปลี่ยนคำค้นหาใหม่"}
                        </p>
                        {records.length === 0 && (
                          <button
                            type="button"
                            onClick={() => openCreateModal()}
                            className={`mt-1 ${FIORI_BTN_PRIMARY}`}
                          >
                            <Plus size={12} />
                            <span>บันทึกใบเตือนฉบับแรก</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map(({ record, lifecycleInfo }, index) => {
                    const levelMeta = getWarningLevelMeta(record.warningLevel);
                    const lcVisual = getLifecycleVisual(lifecycleInfo.lifecycle);
                    const LcIcon = lcVisual.Icon;
                    const empHistoryCount = records.filter(
                      (r) =>
                        r.employeeId.trim().toLowerCase() ===
                        record.employeeId.trim().toLowerCase()
                    ).length;

                    return (
                      <tr
                        key={record.id}
                        className="transition-colors hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                      >
                        <td className="!px-3 !py-1.5 text-center font-mono text-[11px] tabular-nums text-[#788fa6]">
                          {index + 1}
                        </td>

                        {/* เลขที่ / วันที่ออก */}
                        <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                          <div className="font-mono text-[11.5px] font-bold leading-tight tabular-nums text-[#075985] dark:text-[#38bdf8]">
                            {record.warningNo}
                          </div>
                          <div className="mt-0.5 text-[10.5px] leading-tight tabular-nums text-[#6a6d70] dark:text-slate-400">
                            ออก {formatThaiDateShort(record.issueDate)}
                          </div>
                          {record.incidentDate !== record.issueDate && (
                            <div className="text-[10px] leading-tight tabular-nums text-[#788fa6] dark:text-slate-500">
                              เกิดเหตุ {formatThaiDateShort(record.incidentDate)}
                            </div>
                          )}
                        </td>

                        {/* พนักงาน / ส่วนงาน */}
                        <td className="!px-2.5 !py-1.5">
                          <button
                            type="button"
                            onClick={() => setHistoryEmployeeKey(record.employeeId || record.employeeName)}
                            className="group cursor-pointer text-left !leading-tight"
                            title="คลิกเพื่อดูประวัติใบเตือนทั้งหมดของพนักงานคนนี้"
                          >
                            <div className="whitespace-nowrap text-[12px] font-semibold leading-tight text-[#1d2d3e] group-hover:text-[#087eaf] dark:text-slate-100 dark:group-hover:text-[#38bdf8]">
                              {record.employeeName}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[10.5px] leading-tight text-[#6a6d70] dark:text-slate-400">
                              <span className="font-mono tabular-nums">{record.employeeId}</span>
                              <span aria-hidden="true">·</span>
                              <span>{record.department || "-"}</span>
                              {empHistoryCount > 1 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-[#b45309] dark:text-amber-400">
                                    สะสม {empHistoryCount} ฉบับ
                                  </span>
                                </>
                              )}
                            </div>
                          </button>
                        </td>

                        {/* ระดับ & รายละเอียด */}
                        <td className="max-w-[260px] !px-2.5 !py-1.5">
                          <div
                            className={`whitespace-nowrap text-[11px] font-bold leading-tight ${getLevelColorClass(
                              record.warningLevel
                            )}`}
                          >
                            {levelMeta.shortTh}
                          </div>
                          <div
                            className="mt-0.5 truncate text-[11.5px] font-medium leading-tight text-[#1d2d3e] dark:text-slate-100"
                            title={record.subject}
                          >
                            {record.subject}
                          </div>
                          <div className="truncate text-[10.5px] leading-tight text-[#6a6d70] dark:text-slate-400">
                            {record.category}
                          </div>
                        </td>

                        {/* อายุใบเตือน & คงเหลือ */}
                        <td className="min-w-[155px] !px-2.5 !py-1.5 whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2 text-[11px] leading-tight tabular-nums">
                            <span className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                              {record.validityDays} วัน
                            </span>
                            <span className={`font-semibold ${lcVisual.textClass}`}>
                              {lifecycleInfo.ageSummaryText}
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full overflow-hidden rounded-[2px] bg-[#e5eaee] dark:bg-[#1e3a5f]">
                            <div
                              className={`h-full transition-all ${lcVisual.barClass}`}
                              style={{ width: `${lifecycleInfo.progressPct}%` }}
                            />
                          </div>
                          <div className="mt-0.5 text-[10px] leading-tight tabular-nums text-[#6a6d70] dark:text-slate-400">
                            หมดอายุ {formatThaiDateShort(record.expiryDate)}
                          </div>
                        </td>

                        {/* สถานะ */}
                        <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold leading-tight ${lcVisual.textClass}`}
                          >
                            <LcIcon size={11} className="shrink-0" />
                            <span>{lcVisual.label}</span>
                          </span>
                          <div className="mt-0.5 text-[10px] leading-tight text-[#788fa6] dark:text-slate-500">
                            โดย {record.issuedBy}
                          </div>
                        </td>

                        {/* เอกสาร PDF */}
                        <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                          {record.hasPdf ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleOpenPdfViewer(record)}
                                className={FIORI_BTN_COMPACT_SECONDARY}
                                title={record.pdfFileName || "เปิดดูไฟล์ PDF"}
                              >
                                <Eye size={11} className="shrink-0" />
                                <span>ดู PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDownloadPdfDirect(record)}
                                className={`${FIORI_BTN_ICON} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8]`}
                                title={`ดาวน์โหลด ${record.pdfFileName || "PDF"} (${formatFileSize(
                                  record.pdfFileSize
                                )})`}
                                aria-label="ดาวน์โหลดไฟล์ PDF"
                              >
                                <Download size={11} />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500">
                              ยังไม่แนบไฟล์
                            </span>
                          )}
                        </td>

                        {/* จัดการ */}
                        <td className="!px-3 !py-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setHistoryEmployeeKey(record.employeeId || record.employeeName)
                              }
                              className={FIORI_BTN_COMPACT_SECONDARY}
                              title="ดูประวัติใบเตือนทั้งหมดของพนักงานนี้"
                            >
                              <History size={11} />
                              <span>ประวัติ</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditModal(record)}
                              className={`${FIORI_BTN_ICON} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8]`}
                              title="แก้ไขใบเตือน / แนบไฟล์ PDF"
                              aria-label="แก้ไขใบเตือน"
                            >
                              <Edit3 size={11} />
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleToggleRevoke(record)}
                              disabled={isSaving}
                              className={`${FIORI_BTN_ICON} border-[#b9c9d2] bg-white text-[#5b738b] hover:border-[#087eaf] hover:text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300`}
                              title={
                                record.status === "revoked"
                                  ? "คืนสถานะมีผลบังคับ"
                                  : "ยกเลิกใบเตือนฉบับนี้"
                              }
                              aria-label={
                                record.status === "revoked"
                                  ? "คืนสถานะมีผลบังคับ"
                                  : "ยกเลิกใบเตือน"
                              }
                            >
                              {record.status === "revoked" ? (
                                <RotateCcw size={11} />
                              ) : (
                                <Ban size={11} />
                              )}
                            </button>

                            {confirmDeleteId === record.id ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteRecord(record)}
                                className={FIORI_BTN_COMPACT_DANGER_SOLID}
                              >
                                ยืนยันลบ
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(record.id)}
                                className={`${FIORI_BTN_ICON} border-[#fca5a5] bg-white text-[#b91c1c] hover:border-[#ef4444] hover:bg-[#fee2e2] dark:border-rose-800/70 dark:bg-[#111e38] dark:text-rose-300 dark:hover:bg-rose-950/40`}
                                title="ลบข้อมูลใบเตือน"
                                aria-label="ลบข้อมูลใบเตือน"
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* View Mode 2: Grouped Employee Summary Table */
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#d9e0e5] bg-[#f2f5f7] text-[11px] font-bold text-[#4a5568] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-300">
                  <th className="w-9 whitespace-nowrap !px-3 !py-1.5 text-center">#</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">พนักงาน / ส่วนงาน</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5 text-right">สะสมทั้งหมด</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5 text-right">ยังมีผลบังคับ</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">ระดับสูงสุดปัจจุบัน</th>
                  <th className="whitespace-nowrap !px-2.5 !py-1.5">ออกล่าสุด / หมดอายุถัดไป</th>
                  <th className="whitespace-nowrap !px-3 !py-1.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                {employeeSummaries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="!px-4 !py-8 text-center text-[12px] text-[#6a6d70] dark:text-slate-400"
                    >
                      ไม่พบประวัติใบเตือนรายบุคคลตามเงื่อนไขที่กรอง
                    </td>
                  </tr>
                ) : (
                  employeeSummaries.map((empSum, idx) => {
                    const highestMeta = empSum.highestActiveLevel
                      ? getWarningLevelMeta(empSum.highestActiveLevel)
                      : null;
                    return (
                      <tr
                        key={empSum.empKey}
                        className="transition-colors hover:bg-[#f7fafc] dark:hover:bg-[#162749]/40"
                      >
                        <td className="!px-3 !py-1.5 text-center font-mono text-[11px] tabular-nums text-[#788fa6]">
                          {idx + 1}
                        </td>
                        <td className="!px-2.5 !py-1.5">
                          <div className="text-[12px] font-semibold leading-tight text-[#1d2d3e] dark:text-slate-100">
                            {empSum.employeeName}
                          </div>
                          <div className="mt-0.5 text-[10.5px] leading-tight text-[#6a6d70] dark:text-slate-400">
                            <span className="font-mono tabular-nums">{empSum.employeeId}</span> ·{" "}
                            {empSum.department} · {empSum.jobPosition}
                          </div>
                        </td>
                        <td className="!px-2.5 !py-1.5 text-right font-mono text-[11.5px] font-semibold tabular-nums text-[#1d2d3e] dark:text-slate-200">
                          {empSum.totalCount} ฉบับ
                        </td>
                        <td className="!px-2.5 !py-1.5 text-right font-mono text-[11.5px] font-bold tabular-nums">
                          <span
                            className={
                              empSum.activeCount >= 2
                                ? "text-[#bb0000] dark:text-rose-400"
                                : empSum.activeCount === 1
                                ? "text-[#b45309] dark:text-amber-400"
                                : "text-[#107e3e] dark:text-emerald-400"
                            }
                          >
                            {empSum.activeCount} ฉบับ
                          </span>
                        </td>
                        <td className="!px-2.5 !py-1.5 whitespace-nowrap">
                          {highestMeta && empSum.highestActiveLevel ? (
                            <span
                              className={`text-[11px] font-bold ${getLevelColorClass(
                                empSum.highestActiveLevel
                              )}`}
                            >
                              {highestMeta.shortTh}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#107e3e] dark:text-emerald-400">
                              ไม่มีใบเตือนที่มีผลบังคับ
                            </span>
                          )}
                        </td>
                        <td className="!px-2.5 !py-1.5 whitespace-nowrap text-[11px] leading-tight tabular-nums text-[#6a6d70] dark:text-slate-400">
                          <div>ล่าสุด: {formatThaiDateShort(empSum.latestIssueDate)}</div>
                          {empSum.nearestExpiryDate && (
                            <div className="mt-0.5 text-[10.5px] text-[#b45309] dark:text-amber-400">
                              หมดอายุถัดไป: {formatThaiDateShort(empSum.nearestExpiryDate)}
                            </div>
                          )}
                        </td>
                        <td className="!px-3 !py-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setHistoryEmployeeKey(empSum.employeeId || empSum.employeeName)}
                              className={FIORI_BTN_COMPACT_SECONDARY}
                            >
                              <History size={11} />
                              <span>ดูประวัติ ({empSum.totalCount})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openCreateModal({
                                  employeeId: empSum.employeeId,
                                  employeeName: empSum.employeeName,
                                  department: empSum.department,
                                  jobPosition: empSum.jobPosition,
                                })
                              }
                              className={FIORI_BTN_COMPACT_PRIMARY}
                            >
                              <Plus size={11} />
                              <span>ออกใบเตือน</span>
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
        )}
      </section>

      {/* =====================================================================
          MODAL 1: ADD / EDIT WARNING LETTER FORM
      ===================================================================== */}
      {isFormOpen && formState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-5 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={formState.id ? "แก้ไขข้อมูลใบเตือน" : "บันทึกข้อมูลใบเตือนใหม่"}
        >
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#111e38]">
            {/* Modal Header */}
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex items-center gap-2">
                <FileWarning size={14} className="text-[#bb0000] dark:text-rose-400" />
                <h2 className="text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
                  {formState.id
                    ? `แก้ไขข้อมูลใบเตือน (${formState.warningNo})`
                    : "บันทึกข้อมูลใบเตือนพนักงาน"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-transparent text-[#5b6770] transition-colors hover:border-[#b9c9d2] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:border-[#1e3a5f] dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                aria-label="ปิดหน้าต่าง"
              >
                <X size={14} />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSaveForm} className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
              {formError && (
                <div className="flex items-center gap-2 rounded-[4px] border border-[#fca5a5] bg-[#fef2f2] px-3 py-1.5 text-[11.5px] font-semibold text-[#991b1b] dark:border-rose-700/60 dark:bg-rose-950/60 dark:text-rose-200">
                  <AlertTriangle size={13} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Row 1: Employee Selection + Warning No */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-8 space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    พนักงานที่ได้รับใบเตือน *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={employeePickerSearch}
                      onChange={(e) => setEmployeePickerSearch(e.target.value)}
                      placeholder="พิมพ์กรองชื่อ/รหัส..."
                      className={`${FIORI_INPUT} w-36 shrink-0`}
                    />
                    <select
                      value={formState.employeeId}
                      onChange={(e) => handleSelectEmployeeInForm(e.target.value)}
                      required
                      className={`${FIORI_SELECT} min-w-0 flex-1`}
                    >
                      <option value="">-- เลือกพนักงาน --</option>
                      {formState.employeeId &&
                        !filteredModalEmployees.some(
                          (e) => e.employeeId === formState.employeeId
                        ) && (
                          <option value={formState.employeeId}>
                            {formState.employeeId} — {formState.employeeName} (
                            {formState.department})
                          </option>
                        )}
                      {filteredModalEmployees.map((emp) => (
                        <option key={emp.id} value={emp.employeeId}>
                          {emp.employeeId} — {emp.employeeName} ({emp.department})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="sm:col-span-4 space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    เลขที่ใบเตือน *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={formState.warningNo}
                    onChange={(e) =>
                      setFormState({ ...formState, warningNo: e.target.value })
                    }
                    className={`${FIORI_INPUT} w-full font-mono`}
                  />
                </div>
              </div>

              {/* Active Warning History Banner for Selected Employee */}
              {formSelectedEmployeeActiveWarnings.length > 0 && (
                <div className="flex items-start gap-2 rounded-[4px] border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-[11px] text-[#92400e] dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-200">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <div>
                    <span className="font-bold">
                      พนักงานนี้มีใบเตือนที่ยังมีผลบังคับอยู่แล้ว{" "}
                      {formSelectedEmployeeActiveWarnings.length} ฉบับ:
                    </span>{" "}
                    {formSelectedEmployeeActiveWarnings
                      .slice(0, 3)
                      .map(
                        (w) =>
                          `${w.warningNo} (${getWarningLevelMeta(w.warningLevel).shortTh}, หมดอายุ ${formatThaiDateShort(
                            w.expiryDate
                          )})`
                      )
                      .join(" · ")}
                  </div>
                </div>
              )}

              {/* Row 2: Warning Level + Category */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    ระดับใบเตือน *
                  </label>
                  <select
                    value={formState.warningLevel}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        warningLevel: e.target.value as WarningLevel,
                      })
                    }
                    className={`${FIORI_SELECT} w-full`}
                  >
                    {WARNING_LEVEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.labelTh}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    หมวดความผิด *
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState({ ...formState, category: e.target.value })
                    }
                    className={`${FIORI_SELECT} w-full`}
                  >
                    {WARNING_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  {formState.category === "อื่นๆ" && (
                    <input
                      type="text"
                      maxLength={128}
                      placeholder="ระบุหมวดความผิดเพิ่มเติม..."
                      value={formState.customCategory}
                      onChange={(e) =>
                        setFormState({ ...formState, customCategory: e.target.value })
                      }
                      className={`${FIORI_INPUT} mt-1 w-full`}
                    />
                  )}
                </div>
              </div>

              {/* Row 3: Subject & Description */}
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                  หัวข้อ / สรุปความผิด *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  placeholder="เช่น ขาดงานโดยไม่แจ้งล่วงหน้า 2 วันติดต่อกัน หรือ ไม่สวมรองเท้านิรภัยในพื้นที่ปฏิบัติงาน"
                  value={formState.subject}
                  onChange={(e) =>
                    setFormState({ ...formState, subject: e.target.value })
                  }
                  className={`${FIORI_INPUT} w-full`}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                  รายละเอียดเหตุการณ์
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  placeholder="ระบุรายละเอียด วัน-เวลา สถานที่ และข้อเท็จจริงประกอบการออกใบเตือน..."
                  value={formState.description}
                  onChange={(e) =>
                    setFormState({ ...formState, description: e.target.value })
                  }
                  className="w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 py-1.5 !text-[12px] !leading-snug text-[#1d2d3e] placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:hover:border-[#38bdf8] dark:focus:border-[#38bdf8]"
                />
              </div>

              {/* Row 4: Dates & Validity Age */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    วันที่เกิดเหตุ *
                  </label>
                  <input
                    type="date"
                    required
                    value={formState.incidentDate}
                    onChange={(e) =>
                      setFormState({ ...formState, incidentDate: e.target.value })
                    }
                    className={`${FIORI_INPUT} w-full font-mono tabular-nums dark:[color-scheme:dark]`}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    วันที่ออกใบเตือน *
                  </label>
                  <input
                    type="date"
                    required
                    value={formState.issueDate}
                    onChange={(e) =>
                      setFormState({ ...formState, issueDate: e.target.value })
                    }
                    className={`${FIORI_INPUT} w-full font-mono tabular-nums dark:[color-scheme:dark]`}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    อายุใบเตือน (วัน) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    required
                    value={formState.validityDays}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        validityDays: Math.max(1, Math.min(3650, Number(e.target.value) || 365)),
                      })
                    }
                    className={`${FIORI_INPUT} w-full font-mono tabular-nums`}
                  />
                </div>
              </div>

              {/* Quick Validity Presets + Live Expiry Preview */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#e5eaee] bg-[#f7f9fb] px-3 py-1.5 dark:border-[#1e3a5f] dark:bg-[#0d1930]">
                <div className="flex flex-wrap items-center gap-1">
                  {WARNING_VALIDITY_PRESETS.map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() =>
                        setFormState({ ...formState, validityDays: preset.days })
                      }
                      className={
                        formState.validityDays === preset.days
                          ? FIORI_BTN_COMPACT_PRIMARY
                          : FIORI_BTN_COMPACT_SECONDARY
                      }
                    >
                      {preset.labelTh}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-[#075985] dark:text-[#38bdf8]">
                  <Calendar size={12} />
                  <span>วันหมดอายุ: {formatThaiDateShort(calculatedFormExpiry)}</span>
                </div>
              </div>

              {/* Row 5: Issued By + Status + Notes */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    ผู้ออกใบเตือน / ผู้บันทึก *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={128}
                    value={formState.issuedBy}
                    onChange={(e) =>
                      setFormState({ ...formState, issuedBy: e.target.value })
                    }
                    className={`${FIORI_INPUT} w-full`}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                    หมายเหตุ / แนวทางติดตามผล
                  </label>
                  <input
                    type="text"
                    maxLength={1000}
                    placeholder="เช่น นัดติดตามพฤติกรรมครบ 30 วัน..."
                    value={formState.notes}
                    onChange={(e) =>
                      setFormState({ ...formState, notes: e.target.value })
                    }
                    className={`${FIORI_INPUT} w-full`}
                  />
                </div>
              </div>

              {/* Row 6: PDF Attachment Upload */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[#354a5f] dark:text-slate-300">
                  แนบเอกสารใบเตือน (ไฟล์ PDF สูงสุด 5 MB)
                </label>

                <input
                  ref={pdfFileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handlePdfInputChange}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-dashed border-[#8ec5de] bg-[#f7fbfe] px-3 py-2.5 dark:border-[#2a5485] dark:bg-[#0d1930]">
                  <div className="flex min-w-0 items-center gap-2 text-[11.5px]">
                    <FileText
                      size={16}
                      className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]"
                    />
                    {selectedPdfFile ? (
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[#1d2d3e] dark:text-slate-100">
                          {selectedPdfFile.name}
                        </div>
                        <div className="text-[10.5px] text-[#107e3e] tabular-nums dark:text-emerald-400">
                          ไฟล์ใหม่พร้อมอัปโหลด · {formatFileSize(selectedPdfFile.size)}
                        </div>
                      </div>
                    ) : formState.existingHasPdf && !formState.removeExistingPdf ? (
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[#1d2d3e] dark:text-slate-100">
                          {formState.existingPdfFileName || "เอกสารใบเตือน.pdf"}
                        </div>
                        <div className="text-[10.5px] text-[#5b738b] tabular-nums dark:text-slate-400">
                          แนบอยู่แล้ว · {formatFileSize(formState.existingPdfFileSize)}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[#5b738b] dark:text-slate-400">
                        ยังไม่ได้เลือกไฟล์ PDF (รองรับสำเนาใบเตือนที่ลงนามแล้ว)
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => pdfFileInputRef.current?.click()}
                      className={FIORI_BTN_COMPACT_SECONDARY}
                    >
                      <Upload size={11} />
                      <span>
                        {selectedPdfFile || (formState.existingHasPdf && !formState.removeExistingPdf)
                          ? "เปลี่ยนไฟล์ PDF"
                          : "เลือกไฟล์ PDF"}
                      </span>
                    </button>

                    {(selectedPdfFile ||
                      (formState.existingHasPdf && !formState.removeExistingPdf)) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPdfFile(null);
                          if (pdfFileInputRef.current) pdfFileInputRef.current.value = "";
                          setFormState({ ...formState, removeExistingPdf: true });
                        }}
                        className={FIORI_BTN_COMPACT_DANGER}
                      >
                        <X size={11} />
                        <span>ลบไฟล์</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-1.5 border-t border-[#e5eaee] pt-2.5 dark:border-[#1e3a5f]">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  disabled={isSaving}
                  className={FIORI_BTN_SECONDARY}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className={FIORI_BTN_PRIMARY}
                >
                  {isSaving ? (
                    <>
                      <Loader2 size={12} className="animate-spin" />
                      <span>กำลังบันทึก...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={12} />
                      <span>{formState.id ? "บันทึกการแก้ไข" : "บันทึกใบเตือน"}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: EMPLOYEE WARNING HISTORY TIMELINE
      ===================================================================== */}
      {selectedEmployeeHistory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-5 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="ประวัติใบเตือนรายบุคคล"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#111e38]">
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex min-w-0 items-center gap-2">
                <User size={14} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <div className="min-w-0">
                  <h2 className="truncate text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
                    ประวัติใบเตือน: {selectedEmployeeHistory.employeeName}
                  </h2>
                  <p className="truncate text-[10.5px] text-[#6a6d70] dark:text-slate-400">
                    รหัส {selectedEmployeeHistory.employeeId} · {selectedEmployeeHistory.department} ·{" "}
                    {selectedEmployeeHistory.jobPosition}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedEmployeeHistory;
                    setHistoryEmployeeKey(null);
                    openCreateModal({
                      employeeId: target.employeeId,
                      employeeName: target.employeeName,
                      department: target.department,
                      jobPosition: target.jobPosition,
                    });
                  }}
                  className={FIORI_BTN_COMPACT_PRIMARY}
                >
                  <Plus size={11} />
                  <span>ออกใบเตือนเพิ่ม</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryEmployeeKey(null)}
                  className="inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-transparent text-[#5b6770] transition-colors hover:border-[#b9c9d2] hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:border-[#1e3a5f] dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
                  aria-label="ปิดหน้าต่างประวัติ"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-3 divide-x divide-[#e5eaee] border-b border-[#e5eaee] bg-[#f9fbfc] text-center dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0d1930]">
              <div className="px-3 py-1.5">
                <div className="text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400">สะสมทั้งหมด</div>
                <div className="font-mono text-[15px] font-bold leading-tight tabular-nums text-[#1d2d3e] dark:text-white">
                  {selectedEmployeeHistory.items.length} ฉบับ
                </div>
              </div>
              <div className="px-3 py-1.5">
                <div className="text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400">ยังมีผลบังคับ</div>
                <div className="font-mono text-[15px] font-bold leading-tight tabular-nums text-[#bb0000] dark:text-rose-400">
                  {selectedEmployeeHistory.activeCount} ฉบับ
                </div>
              </div>
              <div className="px-3 py-1.5">
                <div className="text-[10.5px] font-semibold text-[#6a6d70] dark:text-slate-400">หมดอายุแล้ว</div>
                <div className="font-mono text-[15px] font-bold leading-tight tabular-nums text-[#107e3e] dark:text-emerald-400">
                  {selectedEmployeeHistory.expiredCount} ฉบับ
                </div>
              </div>
            </div>

            {/* Chronological History List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
              {selectedEmployeeHistory.items.map(({ record, lifecycleInfo }) => {
                const levelMeta = getWarningLevelMeta(record.warningLevel);
                const lcVisual = getLifecycleVisual(lifecycleInfo.lifecycle);
                const LcIcon = lcVisual.Icon;
                return (
                  <div key={record.id} className="space-y-1 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
                        <span className="font-mono font-bold text-[#075985] dark:text-[#38bdf8]">
                          {record.warningNo}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className={`font-bold ${getLevelColorClass(record.warningLevel)}`}>
                          {levelMeta.labelTh}
                        </span>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${lcVisual.textClass}`}
                      >
                        <LcIcon size={11} />
                        <span>
                          {lcVisual.label} ({lifecycleInfo.ageSummaryText})
                        </span>
                      </span>
                    </div>

                    <div className="text-[12px] font-semibold leading-tight text-[#1d2d3e] dark:text-slate-100">
                      {record.subject}
                    </div>
                    <div className="text-[11px] leading-tight text-[#6a6d70] dark:text-slate-400">
                      หมวด: {record.category}
                      {record.description ? ` — ${record.description}` : ""}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                      <div>
                        เกิดเหตุ {formatThaiDateShort(record.incidentDate)} · ออก{" "}
                        {formatThaiDateShort(record.issueDate)} · อายุ {record.validityDays} วัน
                        (หมดอายุ {formatThaiDateShort(record.expiryDate)}) · โดย {record.issuedBy}
                      </div>

                      <div className="flex items-center gap-1">
                        {record.hasPdf && (
                          <button
                            type="button"
                            onClick={() => void handleOpenPdfViewer(record)}
                            className={FIORI_BTN_COMPACT_SECONDARY}
                          >
                            <Eye size={11} />
                            <span>ดู PDF</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryEmployeeKey(null);
                            openEditModal(record);
                          }}
                          className={FIORI_BTN_COMPACT_SECONDARY}
                        >
                          <Edit3 size={11} />
                          <span>แก้ไข</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: IN-APP PDF VIEWER MODAL (NO window.open)
      ===================================================================== */}
      {pdfViewerState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="แสดงเอกสารใบเตือน PDF"
        >
          <div className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-2xl dark:border-[#1e3a5f] dark:bg-[#111e38]">
            <div className={FIORI_PANEL_HEADER}>
              <div className="flex min-w-0 items-center gap-2">
                <FileText size={14} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
                <div className="min-w-0">
                  <h2 className="truncate text-[12.5px] font-bold text-[#1d2d3e] dark:text-white">
                    {pdfViewerState.record.warningNo} — {pdfViewerState.record.employeeName}
                  </h2>
                  <p className="truncate text-[10.5px] tabular-nums text-[#6a6d70] dark:text-slate-400">
                    {pdfViewerState.fileName} · {formatFileSize(pdfViewerState.record.pdfFileSize)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {pdfViewerState.blobUrl && (
                  <a
                    href={pdfViewerState.blobUrl}
                    download={pdfViewerState.fileName}
                    className={FIORI_BTN_COMPACT_PRIMARY}
                  >
                    <Download size={11} />
                    <span>ดาวน์โหลด PDF</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={closePdfViewer}
                  className={FIORI_BTN_COMPACT_SECONDARY}
                >
                  <X size={11} />
                  <span>ปิด</span>
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 dark:bg-[#091326]">
              {pdfViewerState.loading ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-[12px] text-[#5b738b] dark:text-slate-300">
                  <Loader2 size={22} className="animate-spin text-[#087eaf] dark:text-[#38bdf8]" />
                  <span>กำลังโหลดเอกสาร PDF...</span>
                </div>
              ) : pdfViewerState.error ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-[12px] text-[#bb0000] dark:text-rose-400">
                  <AlertTriangle size={24} />
                  <p className="font-semibold">{pdfViewerState.error}</p>
                </div>
              ) : pdfViewerState.blobUrl ? (
                <iframe
                  src={pdfViewerState.blobUrl}
                  title={pdfViewerState.fileName}
                  className="h-full w-full border-0"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
