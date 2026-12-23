/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from "react";
import { toPng, toBlob } from "html-to-image";
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Image as ImageIcon,
  MessageSquareText,
  Moon,
  Sun,
} from "lucide-react";
import { getActiveRecorderDisplay } from "../services/authWorkforceService";
import {
  SlitWorkforceAssignment,
  SlitWorkforceMachineGroup,
  SlitWorkforceShift,
  getAssignmentMachineGroups,
  inferMachineGroupFromCode,
} from "../services/slitWorkforceService";
import { addDaysToYmd, parseLocalYmd } from "../services/weeklyShiftScheduleService";
import type { Employee } from "../types/officer";

export interface InfographicWorkforceRow {
  rowKey: string;
  employee?: Employee;
  employeeId: string;
  employeeName: string;
  department: string;
  photoUrl?: string;
  assignment?: SlitWorkforceAssignment;
  effectiveShift: SlitWorkforceShift | "off" | "unassigned";
}

interface SlitWorkforceInfographicReportProps {
  isThai?: boolean;
  selectedDate: string;
  onChangeDate: (nextYmd: string) => void;
  rows: InfographicWorkforceRow[];
  onBackToTable: () => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
}

const MACHINE_GROUP_META: {
  key: SlitWorkforceMachineGroup;
  labelTh: string;
  labelEn: string;
  machines: string[];
  barColor: string;
}[] = [
  {
    key: "TM",
    labelTh: "เครื่องผลิตท่อ (TM)",
    labelEn: "Pipe Mill (TM)",
    machines: [
      "TM01",
      "TM02",
      "TM03",
      "TM04",
      "TM05",
      "TM06",
      "TM07",
      "TM08",
      "TM09",
      "TM10",
      "TM11",
      "TM12",
      "TM13",
      "TM14",
    ],
    barColor: "#0284c7",
  },
  {
    key: "CF",
    labelTh: "เครื่องตัวซี (CF)",
    labelEn: "C-Channel (CF)",
    machines: ["CF01", "CF02", "CF03", "CF04", "CF05"],
    barColor: "#0d9488",
  },
  {
    key: "ML",
    labelTh: "เครื่องมินิ (ML)",
    labelEn: "Mini Line (ML)",
    machines: ["ML01", "ML02"],
    barColor: "#d97706",
  },
  {
    key: "ZF",
    labelTh: "ตัวซีมีขอบ (ZF)",
    labelEn: "Lip Channel (ZF)",
    machines: ["ZF01", "ZF02"],
    barColor: "#4f46e5",
  },
];

const ALL_MACHINE_CODES = MACHINE_GROUP_META.flatMap((g) => g.machines);
const GROUP_TO_MACHINES: Record<SlitWorkforceMachineGroup, string[]> = {
  TM: MACHINE_GROUP_META[0].machines,
  CF: MACHINE_GROUP_META[1].machines,
  ML: MACHINE_GROUP_META[2].machines,
  ZF: MACHINE_GROUP_META[3].machines,
};

const THAI_DAYS = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
];

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

function formatFullThaiDate(ymd: string): string {
  const d = parseLocalYmd(ymd);
  const dayName = THAI_DAYS[d.getDay()] || "";
  const dayNum = d.getDate();
  const monthName = THAI_MONTHS_SHORT[d.getMonth()] || "";
  const buddhistYear = d.getFullYear() + 543;
  return `วัน${dayName}ที่ ${dayNum} ${monthName} ${buddhistYear}`;
}

function formatCurrentTimeHM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function getInitials(name: string): string {
  const cleaned = (name || "").trim();
  if (!cleaned) return "?";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getCoveredMachines(asn: SlitWorkforceAssignment | undefined): string[] {
  if (!asn) return [];
  const groups = getAssignmentMachineGroups(asn);
  const specific = Array.from(
    new Set((asn.machines || []).map((c) => c.trim().toUpperCase()).filter(Boolean))
  );
  const covered = new Set<string>(specific);
  groups.forEach((grp) => {
    const hasSpecificInGrp = specific.some((c) => inferMachineGroupFromCode(c) === grp);
    if (!hasSpecificInGrp) {
      GROUP_TO_MACHINES[grp].forEach((code) => covered.add(code));
    }
  });
  return Array.from(covered);
}

function formatMachinesForReport(
  asn: SlitWorkforceAssignment | undefined,
  isThai: boolean
): string {
  if (!asn) return isThai ? "ยังไม่ระบุเครื่อง" : "Unassigned";
  const groups = getAssignmentMachineGroups(asn);
  const specific = Array.from(
    new Set((asn.machines || []).map((c) => c.trim().toUpperCase()).filter(Boolean))
  );

  const isAllExplicit = ALL_MACHINE_CODES.every((c) => specific.includes(c));
  const isAllGroupsOnly = groups.length === 4 && specific.length === 0;
  if (isAllExplicit || isAllGroupsOnly) {
    return isThai ? `ทุกเครื่อง (${ALL_MACHINE_CODES.length} เครื่อง)` : `All (${ALL_MACHINE_CODES.length})`;
  }

  const parts: string[] = [];
  groups.forEach((grp) => {
    const grpCodes = specific.filter((c) => inferMachineGroupFromCode(c) === grp);
    if (grpCodes.length === 0) {
      parts.push(isThai ? `${grp} (ทั้งกลุ่ม)` : `${grp} (All)`);
    } else if (grpCodes.length === GROUP_TO_MACHINES[grp].length) {
      parts.push(isThai ? `${grp} (ครบ ${grpCodes.length})` : `${grp} (All ${grpCodes.length})`);
    } else {
      parts.push(grpCodes.join(", "));
    }
  });

  const extra = specific.filter((c) => !inferMachineGroupFromCode(c));
  if (extra.length > 0) parts.push(extra.join(", "));

  return parts.join(" · ") || groups.join(", ") || "-";
}

function getStatusThai(status?: string): string {
  if (status === "active") return "ปฏิบัติงาน";
  if (status === "standby") return "สแตนด์บาย";
  if (status === "completed") return "เสร็จสิ้น";
  return "รอมอบหมาย";
}

const POSTER_TABLE_ISOLATION_CSS = `
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table,
  .shell.theme-light .slit-ig-poster-light table.slit-ig-roster-table,
  .slit-ig-poster-light table.slit-ig-roster-table {
    background-color: #ffffff !important;
    color: #0f172a !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table thead tr,
  .shell.theme-light .slit-ig-poster-light table.slit-ig-roster-table thead tr,
  .slit-ig-poster-light table.slit-ig-roster-table thead tr {
    background-color: #eef2f7 !important;
    border-bottom: 1px solid #cbd5e1 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table thead th,
  .shell.theme-light .slit-ig-poster-light table.slit-ig-roster-table thead th,
  .slit-ig-poster-light table.slit-ig-roster-table thead th {
    background-color: #eef2f7 !important;
    color: #0f172a !important;
    border-bottom: 1px solid #cbd5e1 !important;
    font-weight: 700 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table tbody tr,
  .shell.theme-light .slit-ig-poster-light table.slit-ig-roster-table tbody tr,
  .slit-ig-poster-light table.slit-ig-roster-table tbody tr {
    background-color: #ffffff !important;
    border-bottom: 1px solid #e2e8f0 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table tbody tr.slit-ig-row-alt,
  .shell.theme-light .slit-ig-poster-light table.slit-ig-roster-table tbody tr.slit-ig-row-alt,
  .slit-ig-poster-light table.slit-ig-roster-table tbody tr.slit-ig-row-alt {
    background-color: #f8fafc !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table tbody tr:hover,
  .shell.theme-light .slit-ig-poster-light table.slit-ig-roster-table tbody tr:hover,
  .slit-ig-poster-light table.slit-ig-roster-table tbody tr:hover {
    background-color: #f1f5f9 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table tbody td,
  .shell.theme-light .slit-ig-poster-light table.slit-ig-roster-table tbody td,
  .slit-ig-poster-light table.slit-ig-roster-table tbody td {
    color: #0f172a !important;
    border-bottom: 1px solid #e2e8f0 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-index,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-index {
    color: #475569 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-avatar-initials,
  .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-avatar-initials {
    background-color: #e2e8f0 !important;
    border-color: #cbd5e1 !important;
    color: #0f172a !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-emp-name,
  .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-emp-name {
    color: #0f172a !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-emp-id,
  .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-emp-id {
    color: #475569 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-area,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-area {
    color: #1e293b !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-machines-assigned,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-machines-assigned {
    color: #0369a1 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-machines-empty,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-machines-empty {
    color: #475569 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-duty,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-cell-duty {
    color: #0f172a !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-cell-notes,
  .slit-ig-poster-light table.slit-ig-roster-table td .slit-ig-cell-notes {
    color: #475569 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-active,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-active {
    color: #047857 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-standby,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-standby {
    color: #b45309 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-completed,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-completed {
    color: #334155 !important;
  }
  .shell.theme-dark .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-pending,
  .slit-ig-poster-light table.slit-ig-roster-table td.slit-ig-status-pending {
    color: #475569 !important;
  }

  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table,
  .slit-ig-poster-dark table.slit-ig-roster-table {
    background-color: #0d1c36 !important;
    color: #f1f5f9 !important;
  }
  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table thead th,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table thead th,
  .slit-ig-poster-dark table.slit-ig-roster-table thead th {
    background-color: #112445 !important;
    color: #cbd5e1 !important;
    border-bottom: 1px solid #334155 !important;
  }
  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table tbody tr,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table tbody tr,
  .slit-ig-poster-dark table.slit-ig-roster-table tbody tr {
    background-color: #0d1c36 !important;
    border-bottom: 1px solid #1e293b !important;
  }
  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table tbody tr.slit-ig-row-alt,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table tbody tr.slit-ig-row-alt,
  .slit-ig-poster-dark table.slit-ig-roster-table tbody tr.slit-ig-row-alt {
    background-color: #0a172e !important;
  }
  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table tbody td,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table tbody td,
  .slit-ig-poster-dark table.slit-ig-roster-table tbody td {
    color: #e2e8f0 !important;
    border-bottom: 1px solid #1e293b !important;
  }
  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-cell-machines-assigned,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-cell-machines-assigned,
  .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-cell-machines-assigned {
    color: #7dd3fc !important;
  }
  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-status-active,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-status-active,
  .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-status-active {
    color: #34d399 !important;
  }
  .shell.theme-light .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-status-standby,
  .shell.theme-dark .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-status-standby,
  .slit-ig-poster-dark table.slit-ig-roster-table td.slit-ig-status-standby {
    color: #fbbf24 !important;
  }
`;

export function SlitWorkforceInfographicReport({
  isThai = true,
  selectedDate,
  onChangeDate,
  rows,
  onBackToTable,
  onLogTransaction,
}: SlitWorkforceInfographicReportProps) {
  const posterRef = useRef<HTMLDivElement | null>(null);

  const [reportShiftScope, setReportShiftScope] = useState<"all" | "day" | "night">("all");
  const [posterTheme, setPosterTheme] = useState<"light" | "dark">("light");
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isCopyingImage, setIsCopyingImage] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string>("");
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});

  const recorder = useMemo(() => getActiveRecorderDisplay(), []);
  const generatedTime = useMemo(() => formatCurrentTimeHM(), [selectedDate, rows.length]);

  const showToast = (msg: string) => {
    setActionFeedback(msg);
    window.setTimeout(() => {
      setActionFeedback((curr) => (curr === msg ? "" : curr));
    }, 3200);
  };

  // Filtered rows by selected shift scope
  const scopedRows = useMemo(() => {
    if (reportShiftScope === "day") {
      return rows.filter((r) => r.effectiveShift === "day");
    }
    if (reportShiftScope === "night") {
      return rows.filter((r) => r.effectiveShift === "night");
    }
    return rows;
  }, [rows, reportShiftScope]);

  const dayRows = useMemo(
    () => scopedRows.filter((r) => r.effectiveShift === "day"),
    [scopedRows]
  );
  const nightRows = useMemo(
    () => scopedRows.filter((r) => r.effectiveShift === "night"),
    [scopedRows]
  );
  const unassignedShiftRows = useMemo(
    () => scopedRows.filter((r) => r.effectiveShift === "unassigned"),
    [scopedRows]
  );
  const offRows = useMemo(
    () => scopedRows.filter((r) => r.effectiveShift === "off"),
    [scopedRows]
  );

  // Analytics & Infographic Aggregations
  const stats = useMemo(() => {
    const workingRows = scopedRows.filter((r) => r.effectiveShift !== "off");
    const assignedRows = workingRows.filter((r) => Boolean(r.assignment));

    // Per machine code headcount map
    const machineStaffCount: Record<string, number> = {};
    ALL_MACHINE_CODES.forEach((code) => {
      machineStaffCount[code] = 0;
    });

    // Per group headcount
    const groupStaffCount: Record<SlitWorkforceMachineGroup, number> = {
      TM: 0,
      CF: 0,
      ML: 0,
      ZF: 0,
    };

    // Per area headcount
    const areaMap = new Map<string, number>();

    assignedRows.forEach((row) => {
      const asn = row.assignment;
      if (!asn) return;

      const groups = getAssignmentMachineGroups(asn);
      groups.forEach((g) => {
        groupStaffCount[g] = (groupStaffCount[g] || 0) + 1;
      });

      const covered = getCoveredMachines(asn);
      covered.forEach((code) => {
        if (machineStaffCount[code] !== undefined) {
          machineStaffCount[code] += 1;
        }
      });

      const areaName = asn.area && asn.area !== "-" ? asn.area.trim() : "ยังไม่ระบุพื้นที่";
      areaMap.set(areaName, (areaMap.get(areaName) || 0) + 1);
    });

    const coveredMachineCount = ALL_MACHINE_CODES.filter(
      (code) => (machineStaffCount[code] || 0) > 0
    ).length;

    const areaBreakdown = Array.from(areaMap.entries())
      .map(([area, count]) => ({ area, count }))
      .sort((a, b) => b.count - a.count || a.area.localeCompare(b.area, "th"));

    const maxAreaCount = Math.max(1, ...areaBreakdown.map((a) => a.count));
    const maxGroupCount = Math.max(
      1,
      groupStaffCount.TM,
      groupStaffCount.CF,
      groupStaffCount.ML,
      groupStaffCount.ZF
    );

    const activeShiftTotal = dayRows.length + nightRows.length;
    const dayPct = activeShiftTotal > 0 ? Math.round((dayRows.length / activeShiftTotal) * 100) : 0;
    const nightPct = activeShiftTotal > 0 ? 100 - dayPct : 0;

    return {
      workingTotal: workingRows.length,
      assignedTotal: assignedRows.length,
      pendingTotal: Math.max(0, workingRows.length - assignedRows.length),
      dayCount: dayRows.length,
      nightCount: nightRows.length,
      offCount: offRows.length,
      unassignedShiftCount: unassignedShiftRows.length,
      dayPct,
      nightPct,
      machineStaffCount,
      coveredMachineCount,
      groupStaffCount,
      maxGroupCount,
      areaBreakdown,
      maxAreaCount,
    };
  }, [scopedRows, dayRows, nightRows, offRows, unassignedShiftRows]);

  // Capture helper with graceful fallback for external avatar images
  const renderPosterDataUrl = async (): Promise<string> => {
    const el = posterRef.current;
    if (!el) throw new Error("Poster ref unavailable");
    const bgColor = posterTheme === "dark" ? "#071426" : "#ffffff";
    const opts = {
      pixelRatio: 2.5,
      cacheBust: true,
      backgroundColor: bgColor,
      width: el.offsetWidth,
      height: el.offsetHeight,
      style: {
        margin: "0",
      },
    };
    try {
      return await toPng(el, opts);
    } catch {
      // Retry skipping external non-data images to guarantee export never fails from CORS
      return await toPng(el, {
        ...opts,
        filter: (node) => {
          if (node instanceof HTMLImageElement) {
            return node.src.startsWith("data:");
          }
          return true;
        },
      });
    }
  };

  const handleDownloadPng = async () => {
    if (!posterRef.current || isExportingPng) return;
    setIsExportingPng(true);
    try {
      const dataUrl = await renderPosterDataUrl();
      const link = document.createElement("a");
      const scopeSuffix =
        reportShiftScope === "day"
          ? "_DayShift"
          : reportShiftScope === "night"
          ? "_NightShift"
          : "";
      link.download = `Slit_Workforce_Report_${selectedDate}${scopeSuffix}.png`;
      link.href = dataUrl;
      link.click();
      showToast(
        isThai
          ? "ดาวน์โหลดภาพ Infographic PNG แล้ว — พร้อมส่งเข้า LINE ได้ทันที"
          : "Infographic PNG downloaded — ready to share on LINE"
      );
      onLogTransaction?.(
        `ดาวน์โหลดรายงาน Infographic กำลังพลสลิต/ฟิล์ม (${selectedDate})`,
        selectedDate,
        "Completed"
      );
    } catch (err) {
      console.error("Failed to export infographic PNG:", err);
      showToast(
        isThai ? "ไม่สามารถสร้างไฟล์ภาพได้ กรุณาลองใหม่อีกครั้ง" : "Export failed, please retry"
      );
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleCopyImageToClipboard = async () => {
    const el = posterRef.current;
    if (!el || isCopyingImage) return;
    setIsCopyingImage(true);
    try {
      const bgColor = posterTheme === "dark" ? "#071426" : "#ffffff";
      const captureOpts = {
        pixelRatio: 2.5,
        cacheBust: true,
        backgroundColor: bgColor,
        width: el.offsetWidth,
        height: el.offsetHeight,
        style: {
          margin: "0",
        },
      };
      let blob: Blob | null = null;
      try {
        blob = await toBlob(el, captureOpts);
      } catch {
        blob = await toBlob(el, {
          ...captureOpts,
          filter: (node) => !(node instanceof HTMLImageElement) || node.src.startsWith("data:"),
        });
      }

      if (
        blob &&
        typeof ClipboardItem !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function"
      ) {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showToast(
          isThai
            ? "คัดลอกภาพแล้ว! กดวาง (Ctrl+V) ในแชต LINE หัวหน้าได้ทันที"
            : "Image copied! Paste directly into LINE chat"
        );
      } else {
        await handleDownloadPng();
      }
    } catch (err) {
      console.error("Copy image fallback to download:", err);
      await handleDownloadPng();
    } finally {
      setIsCopyingImage(false);
    }
  };

  const buildLineSummaryText = () => {
    const scopeText =
      reportShiftScope === "day"
        ? "กะเช้า (08:00-20:00)"
        : reportShiftScope === "night"
        ? "กะดึก (20:00-08:00)"
        : "กะเช้า + กะดึก";

    const lines: string[] = [
      `รายงานการจัดกำลังพลประจำวัน — เหล็กสลิต / ฟิล์ม`,
      `วันที่: ${formatFullThaiDate(selectedDate)} (${selectedDate})`,
      `ขอบเขต: ${scopeText}`,
      `────────────────────────`,
      `สรุปภาพรวมกำลังพล:`,
      `• ปฏิบัติงานรวม: ${stats.workingTotal} คน (มอบหมายแล้ว ${stats.assignedTotal} คน)`,
      `• กะเช้า: ${stats.dayCount} คน | กะดึก: ${stats.nightCount} คน${
        stats.offCount > 0 ? ` | วันหยุด: ${stats.offCount} คน` : ""
      }`,
      `• กลุ่มเครื่องจักร: TM ${stats.groupStaffCount.TM} | CF ${stats.groupStaffCount.CF} | ML ${stats.groupStaffCount.ML} | ZF ${stats.groupStaffCount.ZF}`,
      `• ความครอบคลุมเครื่องจักร: ${stats.coveredMachineCount}/${ALL_MACHINE_CODES.length} เครื่อง`,
    ];

    const appendShiftBlock = (title: string, list: InfographicWorkforceRow[]) => {
      if (list.length === 0) return;
      lines.push(``);
      lines.push(`[${title} — ${list.length} คน]`);
      list.forEach((row, idx) => {
        const asn = row.assignment;
        const area = asn?.area && asn.area !== "-" ? asn.area : "-";
        const machines = formatMachinesForReport(asn, true);
        const duty = asn?.duty && asn.duty !== "-" ? asn.duty : "รอมอบหมาย";
        lines.push(`${idx + 1}. ${row.employeeName} | ${area} | ${machines} | ${duty}`);
      });
    };

    appendShiftBlock("กะเช้า 08:00-20:00", dayRows);
    appendShiftBlock("กะดึก 20:00-08:00", nightRows);
    appendShiftBlock("ยังไม่ระบุกะ", unassignedShiftRows);

    if (offRows.length > 0 && reportShiftScope === "all") {
      lines.push(``);
      lines.push(
        `วันหยุด (${offRows.length} คน): ${offRows.map((r) => r.employeeName).join(", ")}`
      );
    }

    lines.push(`────────────────────────`);
    lines.push(`ผู้รายงาน: ${recorder.label} (${generatedTime} น.)`);

    return lines.join("\n");
  };

  const handleCopyLineText = async () => {
    const text = buildLineSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      showToast(
        isThai
          ? "คัดลอกข้อความสรุปสำหรับ LINE แล้ว — กดวางในแชตได้ทันที"
          : "LINE summary text copied to clipboard"
      );
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast(
        isThai
          ? "คัดลอกข้อความสรุปสำหรับ LINE แล้ว"
          : "LINE summary text copied"
      );
    }
  };

  const isDarkPoster = posterTheme === "dark";

  const shiftScopeLabel =
    reportShiftScope === "day"
      ? isThai
        ? "กะเช้า (08:00 – 20:00)"
        : "Day Shift (08:00 – 20:00)"
      : reportShiftScope === "night"
      ? isThai
        ? "กะดึก (20:00 – 08:00)"
        : "Night Shift (20:00 – 08:00)"
      : isThai
      ? "ภาพรวมทุกกะ (กะเช้า + กะดึก)"
      : "Full Day (Day + Night Shifts)";

  const renderShiftRosterSection = (
    title: string,
    timeWindow: string,
    accentHex: string,
    list: InfographicWorkforceRow[]
  ) => {
    if (list.length === 0) return null;
    return (
      <div className="space-y-1.5 sm:space-y-2.5">
        <div
          className={`flex items-center justify-between pb-1 sm:pb-1.5 border-b ${
            isDarkPoster ? "border-[#1e3a5f]" : "border-[#d9e0e5]"
          }`}
        >
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: accentHex }}
            />
            <h4
              className={`text-[12px] sm:text-sm font-bold tracking-tight truncate ${
                isDarkPoster ? "text-white" : "text-[#1d2d3e]"
              }`}
            >
              {title}
            </h4>
            <span
              className={`text-[10.5px] sm:text-xs font-mono tabular-nums whitespace-nowrap ${
                isDarkPoster ? "text-slate-400" : "text-[#556b82]"
              }`}
            >
              {timeWindow}
            </span>
          </div>
          <span
            className={`text-[11px] sm:text-xs font-mono font-bold tabular-nums whitespace-nowrap shrink-0 ${
              isDarkPoster ? "text-[#38bdf8]" : "text-[#1d2d3e]"
            }`}
          >
            {list.length} {isThai ? "คน" : "staff"}
          </span>
        </div>

        <div
          className={`rounded-[6px] sm:rounded-lg border overflow-x-auto ${
            isDarkPoster
              ? "border-[#1e3a5f] bg-[#0d1c36]"
              : "border-[#d9e0e5] bg-white"
          }`}
        >
          <table className="slit-ig-roster-table min-w-[560px] sm:min-w-0 w-full table-fixed text-left border-collapse">
            <colgroup>
              <col className="w-[5%]" />
              <col className="w-[27%]" />
              <col className="w-[14%]" />
              <col className="w-[19%]" />
              <col className="w-[23%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead>
              <tr
                className={`text-[10.5px] sm:text-[11px] font-bold border-b ${
                  isDarkPoster
                    ? "bg-[#0a162b] text-slate-300 border-[#1e3a5f]"
                    : "bg-[#f2f5f7] text-[#4a5568] border-[#d9e0e5]"
                }`}
              >
                <th className="py-1.5 pl-2 pr-1 sm:py-2 sm:pl-3">#</th>
                <th className="py-1.5 px-1.5 sm:py-2 sm:px-2">{isThai ? "พนักงาน" : "Staff"}</th>
                <th className="py-1.5 px-1.5 sm:py-2 sm:px-2">{isThai ? "พื้นที่" : "Area"}</th>
                <th className="py-1.5 px-1.5 sm:py-2 sm:px-2">{isThai ? "เครื่องจักร" : "Machines"}</th>
                <th className="py-1.5 px-1.5 sm:py-2 sm:px-2">{isThai ? "หน้าที่รับผิดชอบ" : "Duty"}</th>
                <th className="py-1.5 pl-1.5 pr-2 sm:py-2 sm:pl-2 sm:pr-3 text-right whitespace-nowrap">
                  {isThai ? "สถานะ" : "Status"}
                </th>
              </tr>
            </thead>
            <tbody
              className={`divide-y text-[11px] sm:text-xs ${
                isDarkPoster ? "divide-[#1a2e4d]" : "divide-[#e5eaee]"
              }`}
            >
              {list.map((row, idx) => {
                const asn = row.assignment;
                const area = asn?.area && asn.area !== "-" ? asn.area : "-";
                const duty = asn?.duty && asn.duty !== "-" ? asn.duty : "-";
                const machinesText = formatMachinesForReport(asn, isThai);
                const statusText = getStatusThai(asn?.status);
                const statusClass =
                  asn?.status === "active"
                    ? "slit-ig-status-active"
                    : asn?.status === "standby"
                    ? "slit-ig-status-standby"
                    : asn?.status === "completed"
                    ? "slit-ig-status-completed"
                    : "slit-ig-status-pending";
                const statusColor =
                  asn?.status === "active"
                    ? isDarkPoster
                      ? "text-emerald-400"
                      : "text-[#107e3e]"
                    : asn?.status === "standby"
                    ? isDarkPoster
                      ? "text-amber-400"
                      : "text-amber-700"
                    : asn?.status === "completed"
                    ? isDarkPoster
                      ? "text-slate-300"
                      : "text-slate-700"
                    : isDarkPoster
                    ? "text-slate-400"
                    : "text-slate-600";
                const canShowImg = Boolean(row.photoUrl) && !brokenPhotos[row.rowKey];

                return (
                  <tr
                    key={row.rowKey}
                    className={
                      idx % 2 === 1
                        ? isDarkPoster
                          ? "slit-ig-row-alt bg-[#0a172e]/60"
                          : "slit-ig-row-alt bg-[#f7f9fb]"
                        : isDarkPoster
                        ? "bg-[#0d1c36]"
                        : "bg-white"
                    }
                  >
                    <td
                      className={`slit-ig-cell-index py-1.5 pl-2 pr-1 sm:py-2 sm:pl-3 align-top font-mono tabular-nums text-[10.5px] sm:text-[11px] font-medium ${
                        isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                      }`}
                    >
                      {idx + 1}
                    </td>
                    <td className="py-1.5 px-1.5 sm:py-2 sm:px-2 align-top whitespace-normal">
                      <div className="flex items-start gap-1.5 sm:gap-2 min-w-0">
                        {canShowImg ? (
                          <img
                            src={row.photoUrl}
                            alt={row.employeeName}
                            crossOrigin="anonymous"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenPhotos((prev) => ({ ...prev, [row.rowKey]: true }))
                            }
                            className={`w-5 h-5 sm:w-7 sm:h-7 rounded-full object-cover shrink-0 border ${
                              isDarkPoster ? "border-slate-600" : "border-[#d9e0e5]"
                            }`}
                          />
                        ) : (
                          <div
                            className={`slit-ig-avatar-initials w-5 h-5 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[9px] sm:text-[10px] font-bold shrink-0 border ${
                              isDarkPoster
                                ? "bg-[#152a4e] border-slate-600 text-sky-200"
                                : "bg-slate-100 border-[#d9e0e5] text-[#1d2d3e]"
                            }`}
                          >
                            {getInitials(row.employeeName)}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div
                            className={`slit-ig-emp-name font-semibold leading-tight sm:leading-snug whitespace-normal break-words ${
                              isDarkPoster ? "text-white" : "text-[#1d2d3e]"
                            }`}
                          >
                            {row.employeeName}
                          </div>
                          {row.employeeId && (
                            <div
                              className={`slit-ig-emp-id text-[9.5px] sm:text-[10px] font-mono whitespace-normal break-all ${
                                isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                              }`}
                            >
                              {row.employeeId}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td
                      className={`slit-ig-cell-area py-1.5 px-1.5 sm:py-2 sm:px-2 align-top font-medium leading-tight sm:leading-snug whitespace-normal break-words ${
                        isDarkPoster ? "text-slate-200" : "text-[#32363a]"
                      }`}
                    >
                      {area}
                    </td>
                    <td
                      className={`${
                        asn ? "slit-ig-cell-machines-assigned" : "slit-ig-cell-machines-empty"
                      } py-1.5 px-1.5 sm:py-2 sm:px-2 align-top font-mono text-[10.5px] sm:text-[11px] font-semibold leading-tight sm:leading-snug whitespace-normal break-words ${
                        asn
                          ? isDarkPoster
                            ? "text-[#38bdf8]"
                            : "text-[#075985]"
                          : isDarkPoster
                          ? "text-slate-400"
                          : "text-slate-500"
                      }`}
                    >
                      {machinesText}
                    </td>
                    <td
                      className={`slit-ig-cell-duty py-1.5 px-1.5 sm:py-2 sm:px-2 align-top leading-tight sm:leading-snug whitespace-normal break-words ${
                        isDarkPoster ? "text-slate-200" : "text-[#1d2d3e]"
                      }`}
                    >
                      {duty}
                      {asn?.notes && (
                        <div
                          className={`slit-ig-cell-notes text-[9.5px] sm:text-[10px] mt-0.5 leading-tight break-words ${
                            isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                          }`}
                        >
                          {asn.notes}
                        </div>
                      )}
                    </td>
                    <td
                      className={`${statusClass} py-1.5 pl-1.5 pr-2 sm:py-2 sm:pl-2 sm:pr-3 align-top text-right text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap ${statusColor}`}
                    >
                      {statusText}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2.5 sm:space-y-4">
      <style>{POSTER_TABLE_ISOLATION_CSS}</style>
      {/* Action & Configuration Toolbar — SAP Fiori Compact Style (Aligned with Transport Operations) */}
      <div className="overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]">
        {/* Header Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 sm:gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-2.5 py-2 sm:px-4 sm:py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToTable}
              className="inline-flex h-[26px] sm:h-[30px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-2 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft size={12} className="shrink-0" />
              <span className="sm:hidden">{isThai ? "กลับ" : "Back"}</span>
              <span className="hidden sm:inline">{isThai ? "กลับหน้าตาราง" : "Back to Table"}</span>
            </button>
            <div className="min-w-0">
              <h2 className="text-[12.5px] sm:text-[14px] font-bold text-[#1d2d3e] dark:text-white tracking-tight truncate">
                <span className="sm:hidden">
                  {isThai ? "รายงาน Infographic ประจำวัน" : "Daily Infographic"}
                </span>
                <span className="hidden sm:inline">
                  {isThai
                    ? "รายงาน Infographic ประจำวัน (ส่ง LINE หัวหน้า)"
                    : "Daily Workforce Infographic Report (LINE Ready)"}
                </span>
              </h2>
              <p className="hidden sm:block text-[11px] text-[#556b82] dark:text-slate-400 truncate">
                {isThai
                  ? "ดาวน์โหลดเป็นภาพ PNG คมชัด หรือคัดลอกภาพ/ข้อความไปวางส่งในแชต LINE ได้ทันที"
                  : "Export as high-res PNG or copy directly to clipboard for LINE"}
              </p>
            </div>
          </div>

          {/* Primary Export Actions — Compact Fiori Buttons */}
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1 sm:gap-1.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={handleCopyLineText}
              className="inline-flex h-[28px] sm:h-[30px] items-center justify-center gap-1 rounded-[4px] border border-[#b9c9d2] bg-white px-1.5 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageSquareText size={12} className="shrink-0" />
              <span className="sm:hidden">{isThai ? "ข้อความ" : "Text"}</span>
              <span className="hidden sm:inline">
                {isThai ? "คัดลอกข้อความ LINE" : "Copy LINE Text"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCopyImageToClipboard}
              disabled={isCopyingImage || isExportingPng}
              className="inline-flex h-[28px] sm:h-[30px] items-center justify-center gap-1 rounded-[4px] border border-[#107e3e] bg-[#107e3e] hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700 px-1.5 sm:px-2.5 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none text-white disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Copy size={12} className="shrink-0" />
              <span className="sm:hidden">
                {isCopyingImage ? "..." : isThai ? "คัดลอกภาพ" : "Copy"}
              </span>
              <span className="hidden sm:inline">
                {isCopyingImage
                  ? isThai
                    ? "กำลังคัดลอกภาพ..."
                    : "Copying..."
                  : isThai
                  ? "คัดลอกภาพส่ง LINE"
                  : "Copy Image"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={isExportingPng || isCopyingImage}
              className="inline-flex h-[28px] sm:h-[30px] items-center justify-center gap-1 rounded-[4px] border border-[#087eaf] bg-[#087eaf] hover:border-[#075985] hover:bg-[#075985] px-1.5 sm:px-3 !text-[10.5px] sm:!text-[11.5px] font-semibold leading-none text-white disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download size={12} className="shrink-0" />
              <span className="sm:hidden">
                {isExportingPng ? "..." : isThai ? "โหลด PNG" : "PNG"}
              </span>
              <span className="hidden sm:inline">
                {isExportingPng
                  ? isThai
                    ? "กำลังสร้างภาพ..."
                    : "Exporting..."
                  : isThai
                  ? "ดาวน์โหลดภาพ PNG"
                  : "Download PNG"}
              </span>
            </button>
          </div>
        </div>

        {/* Report Scope & Theme Controls — Compact Fiori Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2 px-2.5 py-2 sm:px-4 sm:py-2 bg-[#fbfcfd] dark:bg-[#0e1a30]">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            {/* Row A on mobile: Date Picker + Poster Visual Theme side by side */}
            <div className="flex items-center gap-1.5 w-full sm:contents">
              {/* Date Picker */}
              <div className="inline-flex flex-1 sm:flex-none h-[28px] sm:h-[30px] items-center justify-between gap-0.5 rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-white dark:bg-[#0c1930] px-0.5">
                <button
                  type="button"
                  onClick={() => onChangeDate(addDaysToYmd(selectedDate, -1))}
                  aria-label={isThai ? "วันก่อนหน้า" : "Previous day"}
                  className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[3px] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] cursor-pointer shrink-0"
                >
                  <ChevronLeft size={13} />
                </button>
                <div className="flex items-center gap-1 px-1 min-w-0">
                  <Calendar size={11} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) onChangeDate(e.target.value);
                    }}
                    aria-label={isThai ? "วันที่รายงาน" : "Report date"}
                    className="bg-transparent !text-[11px] sm:!text-[12px] font-mono font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100 outline-none dark:[color-scheme:dark]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onChangeDate(addDaysToYmd(selectedDate, 1))}
                  aria-label={isThai ? "วันถัดไป" : "Next day"}
                  className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-[3px] text-[#075985] dark:text-[#38bdf8] hover:bg-[#edf7fb] dark:hover:bg-[#152b4f] cursor-pointer shrink-0"
                >
                  <ChevronRight size={13} />
                </button>
              </div>

              {/* Poster Visual Theme */}
              <div className="inline-flex h-[28px] sm:h-[30px] items-center gap-0.5 p-0.5 rounded-[4px] bg-[#f1f5f9] dark:bg-[#091428] border border-[#b9c9d2] dark:border-[#1e3a5f] shrink-0">
                <button
                  type="button"
                  onClick={() => setPosterTheme("light")}
                  className={`inline-flex h-[22px] sm:h-[24px] items-center gap-1 px-2 rounded-[3px] !text-[10.5px] sm:!text-[11px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    posterTheme === "light"
                      ? "bg-[#087eaf] text-white shadow-xs"
                      : "text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544]"
                  }`}
                >
                  <Sun size={11} />
                  <span className="sm:hidden">{isThai ? "สว่าง" : "Light"}</span>
                  <span className="hidden sm:inline">{isThai ? "โทนสว่าง" : "Light"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPosterTheme("dark")}
                  className={`inline-flex h-[22px] sm:h-[24px] items-center gap-1 px-2 rounded-[3px] !text-[10.5px] sm:!text-[11px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    posterTheme === "dark"
                      ? "bg-[#087eaf] text-white shadow-xs"
                      : "text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544]"
                  }`}
                >
                  <Moon size={11} />
                  <span className="sm:hidden">{isThai ? "เข้ม" : "Dark"}</span>
                  <span className="hidden sm:inline">{isThai ? "โทนเข้ม" : "Dark"}</span>
                </button>
              </div>
            </div>

            {/* Shift Scope */}
            <div className="grid grid-cols-3 sm:inline-flex h-[28px] sm:h-[30px] items-center gap-0.5 p-0.5 rounded-[4px] bg-[#f1f5f9] dark:bg-[#091428] border border-[#b9c9d2] dark:border-[#1e3a5f] w-full sm:w-auto">
              {(
                [
                  {
                    key: "all",
                    mobileLabel: isThai ? "ทั้งวัน" : "Full Day",
                    label: isThai ? "ทั้งวัน (เช้า + ดึก)" : "Full Day",
                  },
                  {
                    key: "day",
                    mobileLabel: isThai ? "กะเช้า" : "Day",
                    label: isThai ? "เฉพาะกะเช้า" : "Day Only",
                  },
                  {
                    key: "night",
                    mobileLabel: isThai ? "กะดึก" : "Night",
                    label: isThai ? "เฉพาะกะดึก" : "Night Only",
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setReportShiftScope(tab.key)}
                  className={`inline-flex h-[22px] sm:h-[24px] items-center justify-center px-2 sm:px-2.5 rounded-[3px] !text-[10.5px] sm:!text-[11px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    reportShiftScope === tab.key
                      ? "bg-[#087eaf] text-white shadow-xs"
                      : "text-[#324a62] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#132544]"
                  }`}
                >
                  <span className="sm:hidden">{tab.mobileLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              ))}
            </div>
          </div>

          {actionFeedback && (
            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              <Check size={13} />
              <span>{actionFeedback}</span>
            </div>
          )}
        </div>
      </div>

      {/* Centered Poster Preview Stage (Compact Responsive on Mobile, 820px Executive Poster on Desktop) */}
      <div className="w-full overflow-x-auto pb-2 sm:pb-4">
        <div
          ref={posterRef}
          className={`mx-auto w-full sm:w-[820px] rounded-[6px] sm:rounded-2xl border overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:shadow-lg ${
            isDarkPoster
              ? "slit-ig-poster-dark bg-[#071426] border-[#1e3a5f] text-slate-100"
              : "slit-ig-poster-light bg-white border-[#d9e0e5] text-[#1d2d3e]"
          }`}
        >
          {/* 1. Executive Poster Header Banner */}
          <div
            className="px-3 py-2.5 sm:px-7 sm:py-6 text-white"
            style={{
              background: isDarkPoster
                ? "linear-gradient(135deg, #0b1f3a 0%, #0f2c52 60%, #103766 100%)"
                : "linear-gradient(135deg, #0c2340 0%, #123663 60%, #0369a1 100%)",
            }}
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-4">
              <div className="space-y-0.5 sm:space-y-1 min-w-0">
                <div className="text-[9.5px] sm:text-[11px] font-semibold tracking-wider text-sky-200/90 truncate">
                  DAILY WORKFORCE BRIEFING · เหล็กสลิต / ฟิล์ม
                </div>
                <h1 className="text-[15px] sm:text-2xl font-bold tracking-tight text-white leading-snug">
                  {isThai
                    ? "รายงานสรุปการจัดกำลังพลประจำวัน"
                    : "Daily Slit / Film Workforce Summary"}
                </h1>
                <div className="text-[11px] sm:text-xs text-sky-100/85">
                  {shiftScopeLabel}
                </div>
              </div>

              <div className="flex sm:block items-center justify-between gap-2 sm:text-right shrink-0 border border-white/15 bg-white/10 rounded-[6px] sm:rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2.5">
                <div className="text-[10px] sm:text-[11px] text-sky-100/80 font-medium">
                  {isThai ? "วันที่ปฏิบัติงาน" : "Working Date"}
                </div>
                <div className="text-[12px] sm:text-base font-bold text-white sm:mt-0.5 whitespace-nowrap">
                  {formatFullThaiDate(selectedDate)}
                </div>
                <div className="hidden sm:block text-[11px] font-mono tabular-nums text-sky-200/90 mt-0.5">
                  {selectedDate}
                </div>
              </div>
            </div>
          </div>

          {/* Poster Body */}
          <div className="p-2.5 sm:p-6 space-y-2.5 sm:space-y-6">
            {/* 2. Top 4 KPI Summary Strip (2x2 Divided Strip on Mobile Matching Transport Operations, 4-Col on Desktop) */}
            <div
              className={`grid grid-cols-2 sm:grid-cols-4 rounded-[6px] sm:rounded-xl border overflow-hidden [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b sm:[&>*:not(:last-child)]:border-r sm:[&>*]:border-b-0 ${
                isDarkPoster
                  ? "bg-[#0d1c36] border-[#1e3a5f] [&>*]:border-[#1e3a5f]"
                  : "bg-[#fbfcfd] border-[#d9e0e5] [&>*]:border-[#e5eaee]"
              }`}
            >
              <div className="px-2.5 py-2 sm:px-4 sm:py-3.5 min-w-0">
                <div
                  className={`text-[10.5px] sm:text-[11px] font-semibold truncate ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  {isThai ? "กำลังพลปฏิบัติงาน" : "Active Staff"}
                </div>
                <div className="mt-0.5 sm:mt-1 flex items-baseline gap-1 sm:gap-1.5">
                  <span
                    className={`text-[18px] sm:text-3xl font-bold font-mono tabular-nums leading-tight ${
                      isDarkPoster ? "text-white" : "text-[#1d2d3e]"
                    }`}
                  >
                    {stats.workingTotal}
                  </span>
                  <span
                    className={`text-[10.5px] sm:text-xs ${
                      isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                    }`}
                  >
                    {isThai ? "คน" : "staff"}
                  </span>
                </div>
                <div
                  className={`text-[10px] sm:text-[11px] font-mono tabular-nums mt-0.5 sm:mt-1 truncate ${
                    isDarkPoster ? "text-emerald-400" : "text-[#107e3e]"
                  }`}
                >
                  {isThai
                    ? `มอบหมายแล้ว ${stats.assignedTotal} คน`
                    : `${stats.assignedTotal} assigned`}
                </div>
              </div>

              <div className="px-2.5 py-2 sm:px-4 sm:py-3.5 min-w-0">
                <div
                  className={`text-[10.5px] sm:text-[11px] font-semibold truncate ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  <span className="sm:hidden">{isThai ? "กะเช้า (08-20)" : "Day (08-20)"}</span>
                  <span className="hidden sm:inline">{isThai ? "กะเช้า (08:00–20:00)" : "Day Shift"}</span>
                </div>
                <div className="mt-0.5 sm:mt-1 flex items-baseline gap-1 sm:gap-1.5">
                  <span className="text-[18px] sm:text-3xl font-bold font-mono tabular-nums leading-tight text-amber-500">
                    {stats.dayCount}
                  </span>
                  <span
                    className={`text-[10.5px] sm:text-xs ${
                      isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                    }`}
                  >
                    {isThai ? "คน" : "staff"}
                  </span>
                </div>
                <div
                  className={`text-[10px] sm:text-[11px] font-mono tabular-nums mt-0.5 sm:mt-1 truncate ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  {stats.dayPct}% {isThai ? "ของกะทั้งหมด" : "of shifts"}
                </div>
              </div>

              <div className="px-2.5 py-2 sm:px-4 sm:py-3.5 min-w-0">
                <div
                  className={`text-[10.5px] sm:text-[11px] font-semibold truncate ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  <span className="sm:hidden">{isThai ? "กะดึก (20-08)" : "Night (20-08)"}</span>
                  <span className="hidden sm:inline">{isThai ? "กะดึก (20:00–08:00)" : "Night Shift"}</span>
                </div>
                <div className="mt-0.5 sm:mt-1 flex items-baseline gap-1 sm:gap-1.5">
                  <span
                    className={`text-[18px] sm:text-3xl font-bold font-mono tabular-nums leading-tight ${
                      isDarkPoster ? "text-indigo-400" : "text-indigo-600"
                    }`}
                  >
                    {stats.nightCount}
                  </span>
                  <span
                    className={`text-[10.5px] sm:text-xs ${
                      isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                    }`}
                  >
                    {isThai ? "คน" : "staff"}
                  </span>
                </div>
                <div
                  className={`text-[10px] sm:text-[11px] font-mono tabular-nums mt-0.5 sm:mt-1 truncate ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  {stats.nightPct}% {isThai ? "ของกะทั้งหมด" : "of shifts"}
                </div>
              </div>

              <div className="px-2.5 py-2 sm:px-4 sm:py-3.5 min-w-0">
                <div
                  className={`text-[10.5px] sm:text-[11px] font-semibold truncate ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  {isThai ? "ความครอบคลุมเครื่อง" : "Machine Coverage"}
                </div>
                <div className="mt-0.5 sm:mt-1 flex items-baseline gap-0.5 sm:gap-1">
                  <span
                    className={`text-[18px] sm:text-3xl font-bold font-mono tabular-nums leading-tight ${
                      isDarkPoster ? "text-[#38bdf8]" : "text-[#087eaf]"
                    }`}
                  >
                    {stats.coveredMachineCount}
                  </span>
                  <span
                    className={`text-[12px] sm:text-sm font-mono tabular-nums ${
                      isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                    }`}
                  >
                    /{ALL_MACHINE_CODES.length}
                  </span>
                </div>
                <div
                  className={`text-[10px] sm:text-[11px] font-mono tabular-nums mt-0.5 sm:mt-1 truncate ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  {Math.round((stats.coveredMachineCount / ALL_MACHINE_CODES.length) * 100)}%{" "}
                  {isThai ? "ของเครื่องทั้งหมด" : "covered"}
                </div>
              </div>
            </div>

            {/* 3. Visual Charts Row: Machine Group Bars + Area/Building Distribution */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-5">
              {/* Left Chart: Machine Group Staffing */}
              <div
                className={`rounded-[6px] sm:rounded-xl border p-2.5 sm:p-4 space-y-2 sm:space-y-3 ${
                  isDarkPoster
                    ? "bg-[#0d1c36] border-[#1e3a5f]"
                    : "bg-white border-[#d9e0e5]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={`text-[11.5px] sm:text-xs font-bold tracking-tight truncate ${
                      isDarkPoster ? "text-white" : "text-[#1d2d3e]"
                    }`}
                  >
                    <span className="sm:hidden">{isThai ? "กำลังพลตามกลุ่มเครื่อง" : "By Machine Group"}</span>
                    <span className="hidden sm:inline">
                      {isThai
                        ? "กำลังพลแยกตามกลุ่มเครื่องจักร (TM · CF · ML · ZF)"
                        : "Staffing by Machine Group"}
                    </span>
                  </h3>
                  <span
                    className={`text-[10px] sm:text-[11px] font-mono whitespace-nowrap shrink-0 ${
                      isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                    }`}
                  >
                    {isThai ? "คน / เครื่อง" : "Staff / Mach"}
                  </span>
                </div>

                <div className="space-y-1.5 sm:space-y-2.5">
                  {MACHINE_GROUP_META.map((grp) => {
                    const staffCount = stats.groupStaffCount[grp.key] || 0;
                    const coveredInGrp = grp.machines.filter(
                      (c) => (stats.machineStaffCount[c] || 0) > 0
                    ).length;
                    const widthPct =
                      staffCount > 0
                        ? Math.max(10, Math.round((staffCount / stats.maxGroupCount) * 100))
                        : 0;

                    return (
                      <div key={grp.key} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] sm:text-xs">
                          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: grp.barColor }}
                            />
                            <span
                              className={`font-mono font-bold ${
                                isDarkPoster ? "text-white" : "text-[#1d2d3e]"
                              }`}
                            >
                              {grp.key}
                            </span>
                            <span
                              className={`text-[10.5px] sm:text-[11px] truncate ${
                                isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                              }`}
                            >
                              {isThai ? grp.labelTh.replace(/\s*\([^)]*\)/, "") : grp.labelEn}
                            </span>
                          </div>
                          <div className="font-mono tabular-nums text-[10.5px] sm:text-[11px] whitespace-nowrap shrink-0">
                            <strong
                              className={isDarkPoster ? "text-white" : "text-[#1d2d3e]"}
                            >
                              {staffCount} {isThai ? "คน" : ""}
                            </strong>
                            <span
                              className={`ml-1 sm:ml-1.5 ${
                                isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                              }`}
                            >
                              · {coveredInGrp}/{grp.machines.length}
                            </span>
                          </div>
                        </div>
                        <div
                          className={`h-2 sm:h-2.5 w-full rounded-sm overflow-hidden ${
                            isDarkPoster ? "bg-slate-800" : "bg-slate-100"
                          }`}
                        >
                          <div
                            className="h-full rounded-sm"
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: grp.barColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Chart: Area / Building Distribution + Shift Ratio Bar */}
              <div
                className={`rounded-[6px] sm:rounded-xl border p-2.5 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-3 ${
                  isDarkPoster
                    ? "bg-[#0d1c36] border-[#1e3a5f]"
                    : "bg-white border-[#d9e0e5]"
                }`}
              >
                <div className="space-y-2 sm:space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className={`text-[11.5px] sm:text-xs font-bold tracking-tight truncate ${
                        isDarkPoster ? "text-white" : "text-[#1d2d3e]"
                      }`}
                    >
                      <span className="sm:hidden">{isThai ? "กำลังพลตามพื้นที่" : "By Area"}</span>
                      <span className="hidden sm:inline">
                        {isThai
                          ? "การกระจายกำลังพลตามพื้นที่ / อาคาร"
                          : "Deployment by Area / Building"}
                      </span>
                    </h3>
                    <span
                      className={`text-[10px] sm:text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                        isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                      }`}
                    >
                      {stats.areaBreakdown.length} {isThai ? "พื้นที่" : "areas"}
                    </span>
                  </div>

                  {stats.areaBreakdown.length === 0 ? (
                    <div
                      className={`py-4 sm:py-6 text-center text-[11px] sm:text-xs ${
                        isDarkPoster ? "text-slate-500" : "text-slate-400"
                      }`}
                    >
                      {isThai
                        ? "ยังไม่มีการกำหนดพื้นที่/อาคารในวันนี้"
                        : "No area assignments recorded yet"}
                    </div>
                  ) : (
                    <div className="space-y-1.5 sm:space-y-2">
                      {stats.areaBreakdown.slice(0, 6).map((item) => {
                        const pct = Math.max(
                          12,
                          Math.round((item.count / stats.maxAreaCount) * 100)
                        );
                        return (
                          <div key={item.area} className="space-y-0.5 sm:space-y-1">
                            <div className="flex items-center justify-between text-[11px] sm:text-xs">
                              <span
                                className={`font-medium truncate pr-2 ${
                                  isDarkPoster ? "text-slate-200" : "text-[#32363a]"
                                }`}
                              >
                                {item.area}
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums shrink-0 ${
                                  isDarkPoster ? "text-[#38bdf8]" : "text-[#1d2d3e]"
                                }`}
                              >
                                {item.count} {isThai ? "คน" : ""}
                              </span>
                            </div>
                            <div
                              className={`h-1.5 sm:h-2 w-full rounded-sm overflow-hidden ${
                                isDarkPoster ? "bg-slate-800" : "bg-slate-100"
                              }`}
                            >
                              <div
                                className="h-full rounded-sm bg-[#087eaf]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Shift Split Ratio Bar */}
                <div
                  className={`pt-2 sm:pt-2.5 border-t space-y-1 sm:space-y-1.5 ${
                    isDarkPoster ? "border-[#1e3a5f]" : "border-[#e5eaee]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10.5px] sm:text-[11px]">
                    <span
                      className={`font-semibold ${
                        isDarkPoster ? "text-amber-400" : "text-amber-700"
                      }`}
                    >
                      {isThai ? "กะเช้า" : "Day"} {stats.dayCount} ({stats.dayPct}%)
                    </span>
                    <span
                      className={`font-semibold ${
                        isDarkPoster ? "text-indigo-400" : "text-indigo-700"
                      }`}
                    >
                      {isThai ? "กะดึก" : "Night"} {stats.nightCount} ({stats.nightPct}%)
                    </span>
                  </div>
                  <div
                    className={`h-2 sm:h-2.5 w-full rounded-sm overflow-hidden flex ${
                      isDarkPoster ? "bg-slate-800" : "bg-slate-100"
                    }`}
                  >
                    {stats.dayCount > 0 && (
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${stats.dayPct}%` }}
                      />
                    )}
                    {stats.nightCount > 0 && (
                      <div
                        className="h-full bg-indigo-500"
                        style={{ width: `${stats.nightPct}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 4. 23-Machine Visual Coverage Matrix */}
            <div
              className={`rounded-[6px] sm:rounded-xl border p-2.5 sm:p-4 space-y-2 sm:space-y-2.5 ${
                isDarkPoster
                  ? "bg-[#0d1c36] border-[#1e3a5f]"
                  : "bg-[#fbfcfd] border-[#d9e0e5]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                <h3
                  className={`text-[11.5px] sm:text-xs font-bold tracking-tight ${
                    isDarkPoster ? "text-white" : "text-[#1d2d3e]"
                  }`}
                >
                  {isThai
                    ? "แผนผังการดูแลเครื่องจักร (23 เครื่อง)"
                    : "23-Machine Coverage Matrix"}
                </h3>
                <div
                  className={`flex items-center gap-2.5 sm:gap-3 text-[10px] sm:text-[11px] ${
                    isDarkPoster ? "text-slate-400" : "text-[#556b82]"
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-xs bg-[#087eaf] inline-block" />
                    {isThai ? "มีผู้ดูแล" : "Covered"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-xs border inline-block ${
                        isDarkPoster
                          ? "bg-slate-800 border-slate-600"
                          : "bg-white border-slate-300"
                      }`}
                    />
                    {isThai ? "ยังไม่ระบุ" : "Unassigned"}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 sm:space-y-2">
                {MACHINE_GROUP_META.map((grp) => (
                  <div key={grp.key} className="flex items-start gap-2 sm:gap-2.5">
                    <div
                      className="w-7 sm:w-9 pt-0.5 sm:pt-1 text-[10.5px] sm:text-[11px] font-mono font-bold shrink-0"
                      style={{ color: grp.barColor }}
                    >
                      {grp.key}
                    </div>
                    <div className="flex flex-wrap gap-1 sm:gap-1.5 flex-1">
                      {grp.machines.map((code) => {
                        const cnt = stats.machineStaffCount[code] || 0;
                        const active = cnt > 0;
                        return (
                          <div
                            key={code}
                            className={`inline-flex items-center gap-0.5 sm:gap-1 px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-[4px] text-[10px] sm:text-[11px] font-mono font-semibold border ${
                              active
                                ? "text-white border-transparent"
                                : isDarkPoster
                                ? "bg-[#091529] border-[#1e3a5f] text-slate-400"
                                : "bg-white border-[#d9e0e5] text-slate-600"
                            }`}
                            style={active ? { backgroundColor: grp.barColor } : undefined}
                          >
                            <span>{code}</span>
                            {active && (
                              <span className="text-[9px] sm:text-[10px] opacity-90 tabular-nums">
                                ×{cnt}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 5. Detailed Shift Roster Breakdown */}
            <div className="space-y-3 sm:space-y-5">
              {renderShiftRosterSection(
                isThai ? "กำลังพลกะเช้า" : "Day Shift Roster",
                "08:00 – 20:00",
                "#f59e0b",
                dayRows
              )}
              {renderShiftRosterSection(
                isThai ? "กำลังพลกะดึก" : "Night Shift Roster",
                "20:00 – 08:00",
                "#6366f1",
                nightRows
              )}
              {renderShiftRosterSection(
                isThai ? "กำลังพลที่ยังไม่ระบุกะ" : "Unscheduled Shift",
                "—",
                "#64748b",
                unassignedShiftRows
              )}

              {dayRows.length === 0 &&
                nightRows.length === 0 &&
                unassignedShiftRows.length === 0 && (
                  <div
                    className={`rounded-[6px] sm:rounded-xl border py-6 sm:py-10 text-center text-[11px] sm:text-xs ${
                      isDarkPoster
                        ? "border-[#1e3a5f] bg-[#0d1c36] text-slate-400"
                        : "border-[#d9e0e5] bg-[#fbfcfd] text-[#556b82]"
                    }`}
                  >
                    {isThai
                      ? "ไม่พบรายชื่อกำลังพลสำหรับกะและวันที่ที่เลือก"
                      : "No workforce records for the selected date and shift"}
                  </div>
                )}

              {/* Day Off Summary Footer Line */}
              {offRows.length > 0 && reportShiftScope === "all" && (
                <div
                  className={`rounded-[6px] sm:rounded-lg border px-2.5 py-2 sm:px-4 sm:py-2.5 text-[11px] sm:text-xs flex flex-wrap items-center gap-x-2 gap-y-1 ${
                    isDarkPoster
                      ? "bg-[#0d1c36] border-[#1e3a5f] text-slate-300"
                      : "bg-[#fbfcfd] border-[#d9e0e5] text-[#556b82]"
                  }`}
                >
                  <strong className={isDarkPoster ? "text-slate-200" : "text-[#1d2d3e]"}>
                    {isThai ? `วันหยุดตามตารางกะ (${offRows.length} คน):` : `Day Off (${offRows.length}):`}
                  </strong>
                  <span>{offRows.map((r) => r.employeeName).join(" · ")}</span>
                </div>
              )}
            </div>

            {/* 6. Poster Footer */}
            <div
              className={`pt-2.5 sm:pt-3.5 border-t flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[10px] sm:text-[11px] ${
                isDarkPoster
                  ? "border-[#1e3a5f] text-slate-400"
                  : "border-[#e5eaee] text-[#556b82]"
              }`}
            >
              <div>
                {isThai ? "ผู้รายงาน:" : "Prepared by:"}{" "}
                <strong className={isDarkPoster ? "text-slate-200" : "text-[#1d2d3e]"}>
                  {recorder.label}
                </strong>
                {" · "}
                {isThai ? `ออกรายงานเวลา ${generatedTime} น.` : `Generated ${generatedTime}`}
              </div>
              <div className="font-semibold">
                TMT Steel WMS · {isThai ? "ส่วนงานเหล็กสลิต / ฟิล์ม" : "Slit / Film Operations"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Helper Tip */}
      <div className="flex items-center justify-center gap-1.5 px-2 text-center text-[11px] sm:text-xs text-[#556b82] dark:text-slate-400">
        <ImageIcon size={13} className="text-[#087eaf] dark:text-[#38bdf8] shrink-0 hidden sm:inline" />
        <span>
          {isThai
            ? "เคล็ดลับ: กด \"คัดลอกภาพ\" เพื่อวางในห้องแชต LINE หรือกด \"โหลด PNG\" เพื่อส่งจากมือถือได้ทันที"
            : "Tip: Click Copy Image and paste directly in LINE Desktop, or Download PNG to share from mobile"}
        </span>
      </div>
    </div>
  );
}
