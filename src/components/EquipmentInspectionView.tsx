/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import Swal from "sweetalert2";
import {
  Wrench,
  ShieldCheck,
  Plus,
  Search,
  Edit2,
  Trash2,
  ClipboardCheck,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  X,
  Calendar,
  User,
  MapPin,
  FileSpreadsheet,
  RotateCcw,
  Info,
  Check,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  Layers,
  List,
} from "lucide-react";
import * as XLSX from "xlsx";
import {
  appendWmsActivityLog,
  getActiveRecorderDisplay,
} from "../services/authWorkforceService";
import {
  deleteSlitEquipmentItem,
  loadCachedEquipmentList,
  loadCachedInspectionLogs,
  recordSlitEquipmentInspection,
  saveSlitEquipmentItem,
  subscribeSlitEquipmentItems,
  subscribeSlitEquipmentLogs,
} from "../services/slitEquipmentService";

export type EquipmentStatus =
  | "ready"
  | "repair_needed"
  | "in_maintenance"
  | "out_of_service";

export interface EquipmentItem {
  id: string;
  name: string; // ชื่ออุปกรณ์ (e.g. เครนยกคอยล์)
  code: string; // หมายเลข (e.g. CRN-A01)
  area: string; // พื้นที่ตรวจเช็ค (e.g. อาคาร A)
  quantity: number; // จำนวน
  status: EquipmentStatus; // สถานะ (พร้อมใช้งาน, ชำรุด/รอซ่อม, ส่งซ่อมบำรุง, งดใช้งาน)
  lastInspector?: string; // ผู้ตรวจสอบ
  lastInspectionDate?: string; // วันที่ตรวจสอบ (e.g. 2026-10-27 09:30)
  lastShift?: "day" | "night"; // กะการทำงาน
  notes?: string; // หมายเหตุ
  createdAt: string;
}

export interface InspectionLog {
  id: string;
  equipmentId: string;
  equipmentName: string;
  equipmentCode: string;
  area: string;
  inspectionDate: string; // YYYY-MM-DD
  shift: "day" | "night"; // กะเช้า / กะดึก
  status: EquipmentStatus;
  inspector: string;
  remarks?: string;
  timestamp: string;
}

const EQ_PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const EQ_PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const EQ_INPUT =
  "h-[30px] rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 !text-[12px] font-medium text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const EQ_BTN_BASE =
  "inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";
const EQ_BTN_SUCCESS = `${EQ_BTN_BASE} border-[#107e3e] bg-[#107e3e] text-white hover:border-[#0d6933] hover:bg-[#0d6933] dark:border-emerald-600 dark:bg-emerald-600 dark:hover:border-emerald-700 dark:hover:bg-emerald-700`;
const EQ_BTN_SECONDARY = `${EQ_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`;
const EQ_BTN_COMPACT_CHECK =
  "inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] border border-[#86efac] bg-white px-2 !text-[11px] font-semibold leading-none text-[#107e3e] whitespace-nowrap shrink-0 transition-colors hover:border-[#107e3e] hover:bg-[#f0fdf4] cursor-pointer dark:border-emerald-800 dark:bg-[#0d1b33] dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/50";
const EQ_BTN_ICON =
  "inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]";
const EQ_BTN_ICON_DANGER =
  "inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border border-[#fca5a5] bg-white text-[#b91c1c] transition-colors hover:border-[#ef4444] hover:bg-[#fee2e2] cursor-pointer dark:border-rose-800/70 dark:bg-[#0d1b33] dark:text-rose-300 dark:hover:border-rose-500 dark:hover:bg-rose-950/40";
const EQ_MODAL_LABEL =
  "mb-1 block text-[11.5px] font-semibold leading-tight text-[#32363a] dark:text-slate-200";

export function EquipmentInspectionView({ isThai = true }: { isThai?: boolean }) {
  // Master Equipment List & Logs synced in real-time with central Firestore collections
  // (localStorage is used strictly as initial cache mirror before the first cloud snapshot arrives)
  const [equipmentList, setEquipmentList] = useState<EquipmentItem[]>(() =>
    loadCachedEquipmentList()
  );

  const [inspectionLogs, setInspectionLogs] = useState<InspectionLog[]>(() =>
    loadCachedInspectionLogs()
  );

  useEffect(() => {
    const unsubItems = subscribeSlitEquipmentItems((cloudItems) => {
      setEquipmentList(cloudItems);
    });
    const unsubLogs = subscribeSlitEquipmentLogs((cloudLogs) => {
      setInspectionLogs(cloudLogs);
    });

    return () => {
      unsubItems();
      unsubLogs();
    };
  }, []);

  // Filter & Search Controls
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [selectedAreaFilter, setSelectedAreaFilter] = useState<string>("all");
  const [isAreaDropdownOpen, setIsAreaDropdownOpen] = useState<boolean>(false);
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<
    "all" | EquipmentStatus
  >("all");
  const [groupByArea, setGroupByArea] = useState<boolean>(false);
  const [collapsedAreas, setCollapsedAreas] = useState<Record<string, boolean>>({});

  // Modal States
  const [isEquipmentModalOpen, setIsEquipmentModalOpen] = useState<boolean>(false);
  const [editingEquipment, setEditingEquipment] = useState<EquipmentItem | null>(null);

  // Equipment Form Inputs
  const [formData, setFormData] = useState({
    name: "",
    code: "",
    area: "อาคาร A",
    quantity: 1,
    status: "ready" as EquipmentStatus,
    notes: "",
  });

  // Daily Inspection Check Modal State
  const [isCheckModalOpen, setIsCheckModalOpen] = useState<boolean>(false);
  const [checkingEquipment, setCheckingEquipment] = useState<EquipmentItem | null>(null);
  const [checkFormData, setCheckFormData] = useState({
    inspectionDate: new Date().toISOString().slice(0, 10),
    shift: "day" as "day" | "night",
    status: "ready" as EquipmentStatus,
    inspector: "",
    remarks: "",
  });

  // Unique Area list derived from equipment items
  const areaOptions = useMemo(() => {
    const defaultAreas = ["อาคาร A", "อาคาร B", "สายการผลิต SM01-SM04", "คลังสินค้าเหล็กสลิต"];
    const itemAreas = equipmentList.map((item) => item.area).filter(Boolean);
    return Array.from(new Set([...defaultAreas, ...itemAreas]));
  }, [equipmentList]);

  // Filtered Equipment List
  const filteredEquipment = useMemo(() => {
    return equipmentList.filter((item) => {
      // 1. Search keyword
      if (searchKeyword.trim()) {
        const q = searchKeyword.toLowerCase().trim();
        const matchName = item.name.toLowerCase().includes(q);
        const matchCode = item.code.toLowerCase().includes(q);
        const matchArea = item.area.toLowerCase().includes(q);
        const matchInspector = (item.lastInspector || "").toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchArea && !matchInspector) return false;
      }

      // 2. Area filter
      if (selectedAreaFilter !== "all" && item.area !== selectedAreaFilter) {
        return false;
      }

      // 3. Status filter
      if (selectedStatusFilter !== "all" && item.status !== selectedStatusFilter) {
        return false;
      }

      return true;
    });
  }, [equipmentList, searchKeyword, selectedAreaFilter, selectedStatusFilter]);

  // Grouped Equipment List by Inspection Area
  const groupedEquipment = useMemo(() => {
    const areaMap = new Map<string, EquipmentItem[]>();
    filteredEquipment.forEach((item) => {
      const areaKey = (item.area || "").trim() || "ไม่ระบุพื้นที่";
      const list = areaMap.get(areaKey);
      if (list) {
        list.push(item);
      } else {
        areaMap.set(areaKey, [item]);
      }
    });

    return Array.from(areaMap.entries()).map(([area, items]) => {
      const totalQty = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
      const readyCount = items.filter((i) => i.status === "ready").length;
      const issueCount = items.length - readyCount;
      return {
        area,
        items,
        totalQty,
        readyCount,
        issueCount,
      };
    });
  }, [filteredEquipment]);

  const toggleAreaGroupCollapse = (area: string) => {
    setCollapsedAreas((prev) => ({
      ...prev,
      [area]: !prev[area],
    }));
  };

  // Clean Unboxed Semantic Status Helper (Zero-Pill Discipline)
  const getStatusBadge = (status: EquipmentStatus) => {
    switch (status) {
      case "ready":
        return (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#107e3e] dark:text-emerald-400 whitespace-nowrap">
            <CheckCircle2 size={13} className="shrink-0" />
            <span>พร้อมใช้งาน</span>
          </span>
        );
      case "repair_needed":
        return (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#b45309] dark:text-amber-400 whitespace-nowrap">
            <AlertTriangle size={13} className="shrink-0" />
            <span>ชำรุด/รอซ่อม</span>
          </span>
        );
      case "in_maintenance":
        return (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#087eaf] dark:text-[#38bdf8] whitespace-nowrap">
            <Clock size={13} className="shrink-0" />
            <span>ส่งซ่อมบำรุง</span>
          </span>
        );
      case "out_of_service":
        return (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#bb0000] dark:text-rose-400 whitespace-nowrap">
            <XCircle size={13} className="shrink-0" />
            <span>งดใช้งาน</span>
          </span>
        );
      default:
        return null;
    }
  };

  // Open Add / Edit Modal
  const handleOpenEquipmentModal = (item?: EquipmentItem) => {
    if (item) {
      setEditingEquipment(item);
      setFormData({
        name: item.name,
        code: item.code,
        area: item.area,
        quantity: item.quantity,
        status: item.status,
        notes: item.notes || "",
      });
    } else {
      setEditingEquipment(null);
      setFormData({
        name: "",
        code: "",
        area: "อาคาร A",
        quantity: 1,
        status: "ready",
        notes: "",
      });
    }
    setIsEquipmentModalOpen(true);
  };

  // Submit Add / Edit Form
  const handleSaveEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.code.trim()) {
      Swal.fire({
        icon: "warning",
        title: "กรุณากรอกข้อมูลให้ครบถ้วน",
        text: "ชื่ออุปกรณ์และหมายเลขรหัสอุปกรณ์จำเป็นต้องระบุ",
        confirmButtonColor: "#087eaf",
      });
      return;
    }

    if (editingEquipment) {
      const updatedItem: EquipmentItem = {
        ...editingEquipment,
        name: formData.name.trim(),
        code: formData.code.trim().toUpperCase(),
        area: formData.area.trim() || "อาคาร A",
        quantity: Math.max(1, Number(formData.quantity) || 1),
        status: formData.status,
        notes: formData.notes.trim(),
      };

      setEquipmentList((prev) =>
        prev.map((item) => (item.id === editingEquipment.id ? updatedItem : item))
      );
      setIsEquipmentModalOpen(false);

      try {
        await saveSlitEquipmentItem(updatedItem);
        Swal.fire({
          icon: "success",
          title: "แก้ไขข้อมูลอุปกรณ์เรียบร้อยแล้ว",
          timer: 1500,
          showConfirmButton: false,
        });
      } catch {
        Swal.fire({
          icon: "error",
          title: "บันทึกข้อมูลขึ้น Cloud ไม่สำเร็จ",
          text: "กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง",
          confirmButtonColor: "#ef4444",
        });
      }
    } else {
      const randSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
      const newItem: EquipmentItem = {
        id: `EQ-${Date.now()}-${randSuffix}`,
        name: formData.name.trim(),
        code: formData.code.trim().toUpperCase(),
        area: formData.area.trim() || "อาคาร A",
        quantity: Math.max(1, Number(formData.quantity) || 1),
        status: formData.status,
        notes: formData.notes.trim(),
        createdAt: new Date().toISOString(),
      };

      setEquipmentList((prev) => [newItem, ...prev]);
      setIsEquipmentModalOpen(false);

      try {
        await saveSlitEquipmentItem(newItem);
        void appendWmsActivityLog({
          module: "Equipment Inspection",
          sectionId: "slit_ops",
          reference: newItem.code,
          activity: `เพิ่มอุปกรณ์ใหม่ ${newItem.name} (${newItem.area})`,
          status: "Completed",
        });
        Swal.fire({
          icon: "success",
          title: "เพิ่มรายการอุปกรณ์ใหม่เรียบร้อยแล้ว",
          timer: 1500,
          showConfirmButton: false,
        });
      } catch {
        Swal.fire({
          icon: "error",
          title: "บันทึกข้อมูลขึ้น Cloud ไม่สำเร็จ",
          text: "กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง",
          confirmButtonColor: "#ef4444",
        });
      }
    }
  };

  // Delete Equipment Item
  const handleDeleteEquipment = (item: EquipmentItem) => {
    Swal.fire({
      title: "ยืนยันการลบรายการอุปกรณ์?",
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.6;">
          <p style="margin-bottom: 8px;">คุณต้องการลบรายการอุปกรณ์นี้ออกจากระบบหรือไม่?</p>
          <div style="background-color: #fef2f2; border: 1px solid #fecaca; padding: 10px; border-radius: 8px; font-family: 'Noto Sans Thai', sans-serif; font-variant-numeric: tabular-nums;">
            <div><strong>ชื่ออุปกรณ์:</strong> ${item.name}</div>
            <div><strong>หมายเลข:</strong> ${item.code}</div>
            <div><strong>พื้นที่:</strong> ${item.area}</div>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: "ยืนยันลบข้อมูล",
      cancelButtonText: "ยกเลิก",
    }).then(async (result) => {
      if (result.isConfirmed) {
        setEquipmentList((prev) => prev.filter((i) => i.id !== item.id));
        try {
          await deleteSlitEquipmentItem(item.id);
          Swal.fire({
            icon: "success",
            title: "ลบรายการอุปกรณ์เรียบร้อยแล้ว",
            timer: 1500,
            showConfirmButton: false,
          });
        } catch {
          Swal.fire({
            icon: "error",
            title: "ลบข้อมูลบน Cloud ไม่สำเร็จ",
            text: "กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง",
            confirmButtonColor: "#ef4444",
          });
        }
      }
    });
  };

  // Open Shift Check Modal
  const handleOpenCheckModal = (item: EquipmentItem) => {
    setCheckingEquipment(item);

    // Auto calculate shift by current hour (08:00 - 20:00 = day shift, else night shift)
    const hour = new Date().getHours();
    const currentShift = hour >= 8 && hour < 20 ? "day" : "night";

    const activeInspector = getActiveRecorderDisplay("").employeeName;
    setCheckFormData({
      inspectionDate: new Date().toISOString().slice(0, 10),
      shift: currentShift,
      status: item.status,
      inspector: activeInspector || item.lastInspector || "",
      remarks: "",
    });
    setIsCheckModalOpen(true);
  };

  // Save Shift Check Inspection
  const handleSaveCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkingEquipment) return;

    if (!checkFormData.inspector.trim()) {
      Swal.fire({
        icon: "warning",
        title: "กรุณาระบุชื่อผู้ตรวจสอบ",
        confirmButtonColor: "#087eaf",
      });
      return;
    }

    const timestampStr = `${checkFormData.inspectionDate} ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
    const randSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();

    // Create log entry
    const newLog: InspectionLog = {
      id: `LOG-${Date.now()}-${randSuffix}`,
      equipmentId: checkingEquipment.id,
      equipmentName: checkingEquipment.name,
      equipmentCode: checkingEquipment.code,
      area: checkingEquipment.area,
      inspectionDate: checkFormData.inspectionDate,
      shift: checkFormData.shift,
      status: checkFormData.status,
      inspector: checkFormData.inspector.trim(),
      remarks: checkFormData.remarks.trim(),
      timestamp: timestampStr,
    };

    const updatedEquipment: EquipmentItem = {
      ...checkingEquipment,
      status: checkFormData.status,
      lastInspector: checkFormData.inspector.trim(),
      lastInspectionDate: timestampStr,
      lastShift: checkFormData.shift,
    };

    setInspectionLogs((prev) => [newLog, ...prev]);
    setEquipmentList((prev) =>
      prev.map((item) => (item.id === checkingEquipment.id ? updatedEquipment : item))
    );
    setIsCheckModalOpen(false);

    try {
      await recordSlitEquipmentInspection(updatedEquipment, newLog);
      void appendWmsActivityLog({
        module: "Equipment Inspection",
        sectionId: "slit_ops",
        reference: checkingEquipment.code,
        activity: `ตรวจเช็คอุปกรณ์ ${checkingEquipment.name} (${checkingEquipment.code}) สถานะ: ${checkFormData.status}`,
        status: checkFormData.status === "ready" ? "Completed" : "Attention",
      });

      Swal.fire({
        icon: "success",
        title: "บันทึกผลการตรวจเช็คสภาพอุปกรณ์สำเร็จ",
        text: `อุปกรณ์: ${checkingEquipment.name} (${checkingEquipment.code}) - สถานะ: ${
          checkFormData.status === "ready"
            ? "พร้อมใช้งาน"
            : checkFormData.status === "repair_needed"
            ? "ชำรุด/รอซ่อม"
            : checkFormData.status === "in_maintenance"
            ? "ส่งซ่อมบำรุง"
            : "งดใช้งาน"
        }`,
        confirmButtonColor: "#087eaf",
      });
    } catch {
      Swal.fire({
        icon: "error",
        title: "บันทึกผลการตรวจเช็คขึ้น Cloud ไม่สำเร็จ",
        text: "กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง",
        confirmButtonColor: "#ef4444",
      });
    }
  };

  // Export Equipment List to Excel
  const handleExportExcel = () => {
    if (equipmentList.length === 0) {
      Swal.fire({
        icon: "info",
        title: "ไม่มีข้อมูลสำหรับส่งออก",
        confirmButtonColor: "#087eaf",
      });
      return;
    }

    const exportRows = filteredEquipment.map((item, idx) => ({
      ลำดับ: idx + 1,
      ชื่ออุปกรณ์: item.name,
      หมายเลขรหัส: item.code,
      พื้นที่ตรวจเช็ค: item.area,
      จำนวน: item.quantity,
      สถานะการใช้งาน:
        item.status === "ready"
          ? "พร้อมใช้งาน"
          : item.status === "repair_needed"
          ? "ชำรุด/รอซ่อม"
          : item.status === "in_maintenance"
          ? "ส่งซ่อมบำรุง"
          : "งดใช้งาน",
      ผู้ตรวจสอบล่าสุด: item.lastInspector || "-",
      วันที่ตรวจสอบล่าสุด: item.lastInspectionDate || "-",
      กะการทำงาน: item.lastShift === "day" ? "กะเช้า" : item.lastShift === "night" ? "กะดึก" : "-",
      หมายเหตุ: item.notes || "-",
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Equipment_Inspection");
    XLSX.writeFile(
      workbook,
      `Equipment_Inspection_Report_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  // KPI Metrics calculation
  const metrics = useMemo(() => {
    const total = equipmentList.length;
    const ready = equipmentList.filter((i) => i.status === "ready").length;
    const repair = equipmentList.filter((i) => i.status === "repair_needed").length;
    const maintenance = equipmentList.filter((i) => i.status === "in_maintenance").length;
    const outOfService = equipmentList.filter((i) => i.status === "out_of_service").length;
    return { total, ready, repair, maintenance, outOfService };
  }, [equipmentList]);

  return (
    <div className="space-y-2.5 animate-fade-in font-['Noto_Sans_Thai'] text-[#1d2d3e] dark:text-slate-100">
      {/* Top Compact Header & Unified 5-Column KPI Strip (matches TransportOperations) */}
      <div className={EQ_PANEL}>
        <div className={EQ_PANEL_HEADER}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-[4px] bg-[#e8f5ee] text-[#107e3e] dark:bg-emerald-950/60 dark:text-emerald-400 shrink-0">
              <ShieldCheck size={15} />
            </div>
            <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 leading-tight truncate">
                {isThai ? "ระบบตรวจสอบอุปกรณ์การทำงาน" : "Equipment Inspection"}
              </h2>
              <span className="hidden md:inline text-[11px] font-medium text-[#6a6d70] dark:text-slate-400 truncate">
                · ตรวจเช็คสภาพเครน, สลิง, โซ่ยก, ตะขอ และอุปกรณ์ความปลอดภัย
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              className={EQ_BTN_SECONDARY.replace("inline-flex", "hidden sm:inline-flex")}
            >
              <FileSpreadsheet size={13} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
              <span>ส่งออก Excel</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenEquipmentModal()}
              className={EQ_BTN_SUCCESS}
            >
              <Plus size={13} className="shrink-0" />
              <span className="sm:hidden">เพิ่มอุปกรณ์</span>
              <span className="hidden sm:inline">เพิ่มรายการอุปกรณ์</span>
            </button>
          </div>
        </div>

        {/* Unified 5-Column Divided KPI Strip */}
        <div className="grid grid-cols-2 bg-white sm:grid-cols-3 lg:grid-cols-5 dark:bg-[#111e38] [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+4)]:border-b sm:[&>*:nth-child(odd)]:border-r-0 sm:[&>*:not(:nth-child(3n))]:border-r sm:[&>*:nth-child(-n+3)]:border-b sm:[&>*:nth-child(n+4)]:border-b-0 lg:[&>*:not(:last-child)]:border-r lg:[&>*]:border-b-0">
          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2">
            <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              อุปกรณ์ทั้งหมด
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                {metrics.total.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">รายการ</span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2">
            <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              พร้อมใช้งาน
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                {metrics.ready.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">รายการ</span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2">
            <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ชำรุด/รอซ่อม
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#b45309] tabular-nums dark:text-amber-400">
                {metrics.repair.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">รายการ</span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3.5 py-2">
            <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ส่งซ่อมบำรุง
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                {metrics.maintenance.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">รายการ</span>
            </div>
          </div>

          <div className="col-span-2 sm:col-span-1 flex min-w-0 flex-col justify-center px-3.5 py-2">
            <span className="truncate text-[11px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              งดใช้งาน
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[17px] font-bold leading-tight text-[#bb0000] tabular-nums dark:text-rose-400">
                {metrics.outOfService.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-[#6a6d70] dark:text-slate-400">รายการ</span>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Filter & Search Bar + Table Panel */}
      <div className={EQ_PANEL}>
        <div className="px-3.5 py-2.5 border-b border-[#d9e0e5] dark:border-[#1e3a5f] space-y-2 bg-white dark:bg-[#111e38]">
          <div className="flex flex-row items-center justify-between gap-2">
            {/* Search Box */}
            <div className="relative flex-1 min-w-0">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              />
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="ค้นหาอุปกรณ์, รหัส, พื้นที่..."
                className={`${EQ_INPUT} w-full pl-8 pr-7`}
              />
              {searchKeyword && (
                <button
                  type="button"
                  onClick={() => setSearchKeyword("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded-[3px] text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Area Dropdown Filter */}
            <div className="relative flex items-center gap-1.5 shrink-0">
              <span className="text-[11.5px] font-semibold text-[#4a5568] dark:text-slate-300 flex items-center gap-1 shrink-0">
                <MapPin size={13} className="text-[#107e3e] dark:text-emerald-400" />
                <span className="hidden sm:inline">พื้นที่:</span>
              </span>

              {/* Mobile Custom Right-Aligned Dropdown */}
              <div className="relative sm:hidden">
                <button
                  type="button"
                  onClick={() => setIsAreaDropdownOpen((prev) => !prev)}
                  className={`${EQ_INPUT} inline-flex items-center justify-between gap-1.5 max-w-[140px] cursor-pointer`}
                >
                  <span className="truncate">
                    {selectedAreaFilter === "all"
                      ? `ทุกพื้นที่ (${equipmentList.length})`
                      : `${selectedAreaFilter} (${
                          equipmentList.filter((i) => i.area === selectedAreaFilter).length
                        })`}
                  </span>
                  <ChevronDown
                    size={12}
                    className={`shrink-0 text-slate-400 transition-transform ${
                      isAreaDropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {isAreaDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setIsAreaDropdownOpen(false)}
                    />
                    <div className="absolute right-0 top-full mt-1 z-40 w-48 max-w-[calc(100vw-2rem)] rounded-[4px] bg-white dark:bg-[#0d1b33] border border-[#d9e0e5] dark:border-[#1e3a5f] shadow-lg py-1 max-h-60 overflow-y-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAreaFilter("all");
                          setIsAreaDropdownOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 text-left text-[11.5px] font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                          selectedAreaFilter === "all"
                            ? "bg-[#107e3e] text-white"
                            : "text-[#32363a] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#152646]"
                        }`}
                      >
                        <span className="truncate">ทุกพื้นที่ ({equipmentList.length})</span>
                        {selectedAreaFilter === "all" && <Check size={12} className="shrink-0" />}
                      </button>

                      {areaOptions.map((area) => {
                        const count = equipmentList.filter((i) => i.area === area).length;
                        const isSelected = selectedAreaFilter === area;
                        return (
                          <button
                            key={area}
                            type="button"
                            onClick={() => {
                              setSelectedAreaFilter(area);
                              setIsAreaDropdownOpen(false);
                            }}
                            className={`w-full px-2.5 py-1.5 text-left text-[11.5px] font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[#107e3e] text-white"
                                : "text-[#32363a] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#152646]"
                            }`}
                          >
                            <span className="truncate">
                              {area} ({count})
                            </span>
                            {isSelected && <Check size={12} className="shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Desktop Native Select */}
              <select
                value={selectedAreaFilter}
                onChange={(e) => setSelectedAreaFilter(e.target.value)}
                className={`${EQ_INPUT} hidden sm:block cursor-pointer`}
              >
                <option value="all">ทุกพื้นที่ตรวจเช็ค ({equipmentList.length})</option>
                {areaOptions.map((area) => {
                  const count = equipmentList.filter((i) => i.area === area).length;
                  return (
                    <option key={area} value={area}>
                      {area} ({count})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Status Filter Segmented Controls + Group-by-Area Switch */}
          <div className="pt-2 border-t border-[#eef2f5] dark:border-[#1e3a5f] min-w-0 max-w-full flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            <div className="flex w-full max-w-full min-w-0 flex-nowrap overflow-x-auto overscroll-x-contain touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden h-[30px] md:inline-flex md:w-auto md:flex-wrap md:overflow-visible items-center gap-[2px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0c162c] p-[2px]">
              <button
                type="button"
                onClick={() => setSelectedStatusFilter("all")}
                className={`shrink-0 h-[24px] px-2 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  selectedStatusFilter === "all"
                    ? "bg-[#1d2d3e] text-white dark:bg-slate-200 dark:text-slate-900"
                    : "text-[#4a5568] dark:text-slate-400 hover:text-[#1d2d3e] dark:hover:text-white"
                }`}
              >
                ทั้งหมด ({equipmentList.length})
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatusFilter("ready")}
                className={`shrink-0 h-[24px] px-2 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  selectedStatusFilter === "ready"
                    ? "bg-[#107e3e] text-white"
                    : "text-[#107e3e] dark:text-emerald-400 hover:bg-emerald-500/10"
                }`}
              >
                พร้อมใช้งาน ({metrics.ready})
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatusFilter("repair_needed")}
                className={`shrink-0 h-[24px] px-2 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  selectedStatusFilter === "repair_needed"
                    ? "bg-[#b45309] text-white"
                    : "text-[#b45309] dark:text-amber-400 hover:bg-amber-500/10"
                }`}
              >
                ชำรุด/รอซ่อม ({metrics.repair})
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatusFilter("in_maintenance")}
                className={`shrink-0 h-[24px] px-2 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  selectedStatusFilter === "in_maintenance"
                    ? "bg-[#087eaf] text-white"
                    : "text-[#087eaf] dark:text-[#38bdf8] hover:bg-sky-500/10"
                }`}
              >
                ส่งซ่อมบำรุง ({metrics.maintenance})
              </button>

              <button
                type="button"
                onClick={() => setSelectedStatusFilter("out_of_service")}
                className={`shrink-0 h-[24px] px-2 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer inline-flex items-center justify-center ${
                  selectedStatusFilter === "out_of_service"
                    ? "bg-[#bb0000] text-white"
                    : "text-[#bb0000] dark:text-rose-400 hover:bg-rose-500/10"
                }`}
              >
                งดใช้งาน ({metrics.outOfService})
              </button>
            </div>

            {/* Display Mode Toggle: Normal List vs Group by Inspection Area */}
            <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-[#6a6d70] dark:text-slate-400 md:hidden">
                รูปแบบตาราง:
              </span>
              <div className="inline-flex h-[30px] items-center gap-[2px] rounded-[4px] border border-[#b9c9d2] dark:border-[#1e3a5f] bg-[#f7f9fb] dark:bg-[#0c162c] p-[2px]">
                <button
                  type="button"
                  onClick={() => setGroupByArea(false)}
                  className={`h-[24px] px-2 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    !groupByArea
                      ? "bg-[#087eaf] text-white"
                      : "text-[#4a5568] dark:text-slate-400 hover:text-[#1d2d3e] dark:hover:text-white"
                  }`}
                >
                  <List size={12} />
                  <span>แสดงปกติ</span>
                </button>

                <button
                  type="button"
                  onClick={() => setGroupByArea(true)}
                  className={`h-[24px] px-2 rounded-[3px] !text-[11px] font-semibold leading-none whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    groupByArea
                      ? "bg-[#107e3e] text-white"
                      : "text-[#4a5568] dark:text-slate-400 hover:text-[#1d2d3e] dark:hover:text-white"
                  }`}
                >
                  <Layers size={12} />
                  <span>จัดกลุ่มตามพื้นที่</span>
                  {groupByArea && groupedEquipment.length > 0 && (
                    <span className="font-mono text-[10px] opacity-90">
                      ({groupedEquipment.length})
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Main Table Content View */}
        {filteredEquipment.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11.5px] border-collapse">
              <thead className="bg-[#f7f9fb] dark:bg-[#0d1b33] text-[#4a5568] dark:text-slate-300 font-bold text-[11px] border-b border-[#d9e0e5] dark:border-[#1e3a5f]">
                <tr>
                  <th className="!py-2 !px-2.5 w-9 text-center">#</th>
                  <th className="!py-2 !px-2.5 whitespace-nowrap">ชื่ออุปกรณ์</th>
                  <th className="!py-2 !px-2.5 font-mono whitespace-nowrap">หมายเลข</th>
                  <th className="!py-2 !px-2.5 whitespace-nowrap">พื้นที่ตรวจเช็ค</th>
                  <th className="!py-2 !px-2.5 text-center w-16 whitespace-nowrap">จำนวน</th>
                  <th className="!py-2 !px-2.5 text-center whitespace-nowrap">สถานะ</th>
                  <th className="!py-2 !px-2.5 whitespace-nowrap">ผู้ตรวจสอบ</th>
                  <th className="!py-2 !px-2.5 whitespace-nowrap">วันที่ตรวจสอบ</th>
                  <th className="!py-2 !px-2.5 text-center w-32 whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]/70">
                {groupByArea
                  ? groupedEquipment.map((group) => {
                      const isCollapsed = !!collapsedAreas[group.area];
                      return (
                        <React.Fragment key={`area-group-${group.area}`}>
                          {/* Area Group Header Row */}
                          <tr className="bg-[#f0f7f4] dark:bg-[#0d223f] border-y border-[#d9e0e5] dark:border-[#1e3a5f]">
                            <td colSpan={9} className="!px-2.5 !py-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleAreaGroupCollapse(group.area)}
                                  className="flex items-center gap-1.5 text-left font-bold text-[#1d2d3e] dark:text-slate-100 hover:text-[#107e3e] dark:hover:text-emerald-300 cursor-pointer"
                                >
                                  {isCollapsed ? (
                                    <ChevronRight size={14} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                                  ) : (
                                    <ChevronDown size={14} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                                  )}
                                  <MapPin size={13} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                                  <span className="text-[12px]">{group.area}</span>
                                </button>

                                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-[#4a5568] dark:text-slate-300">
                                  <span>{group.items.length} รายการ</span>
                                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                                  <span className="font-semibold text-[#075985] dark:text-[#38bdf8]">
                                    รวม {group.totalQty.toLocaleString()} ชิ้น
                                  </span>
                                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                                  <span className="font-semibold text-[#107e3e] dark:text-emerald-400">
                                    พร้อมใช้ {group.readyCount}
                                  </span>
                                  {group.issueCount > 0 && (
                                    <>
                                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                                      <span className="font-semibold text-[#b45309] dark:text-amber-400">
                                        ชำรุด/ซ่อม/งด {group.issueCount}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>

                          {/* Rows inside this Area Group */}
                          {!isCollapsed &&
                            group.items.map((item, idx) => (
                              <tr
                                key={item.id}
                                className="hover:bg-[#edf7fb]/50 dark:hover:bg-[#152646] transition-colors"
                              >
                                <td className="!py-1.5 !px-2.5 text-center font-mono text-slate-400 tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="!py-1.5 !px-2.5 font-semibold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <Wrench size={12} className="text-slate-400 shrink-0" />
                                    <span>{item.name}</span>
                                  </div>
                                  {item.notes && (
                                    <div className="text-[10.5px] text-[#6a6d70] dark:text-slate-400 font-normal mt-0.5">
                                      {item.notes}
                                    </div>
                                  )}
                                </td>
                                <td className="!py-1.5 !px-2.5 font-mono font-semibold text-[#075985] dark:text-[#38bdf8] whitespace-nowrap">
                                  {item.code}
                                </td>
                                <td className="!py-1.5 !px-2.5 text-[#32363a] dark:text-slate-300 font-medium whitespace-nowrap">
                                  {item.area}
                                </td>
                                <td className="!py-1.5 !px-2.5 text-center font-mono font-semibold text-[#1d2d3e] dark:text-slate-200 tabular-nums">
                                  {item.quantity}
                                </td>
                                <td className="!py-1.5 !px-2.5 text-center whitespace-nowrap">
                                  {getStatusBadge(item.status)}
                                </td>
                                <td className="!py-1.5 !px-2.5 text-[#32363a] dark:text-slate-300 font-medium whitespace-nowrap">
                                  {item.lastInspector ? (
                                    <span>{item.lastInspector}</span>
                                  ) : (
                                    <span className="text-slate-400 italic">ยังไม่ได้ตรวจ</span>
                                  )}
                                </td>
                                <td className="!py-1.5 !px-2.5 font-mono text-[#6a6d70] dark:text-slate-400 text-[11px] tabular-nums whitespace-nowrap">
                                  {item.lastInspectionDate ? (
                                    <div className="flex items-center gap-1">
                                      <span>{item.lastInspectionDate}</span>
                                      {item.lastShift && (
                                        <span className="text-[10px] text-[#107e3e] dark:text-emerald-400 font-sans font-semibold">
                                          ({item.lastShift === "day" ? "เช้า" : "ดึก"})
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">-</span>
                                  )}
                                </td>
                                <td className="!py-1.5 !px-2.5 text-center whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenCheckModal(item)}
                                      className={EQ_BTN_COMPACT_CHECK}
                                      title="บันทึกการตรวจเช็คสภาพประจำวัน"
                                    >
                                      <ClipboardCheck size={12} />
                                      <span>ตรวจเช็ค</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenEquipmentModal(item)}
                                      className={EQ_BTN_ICON}
                                      title="แก้ไขข้อมูลอุปกรณ์"
                                    >
                                      <Edit2 size={12} />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleDeleteEquipment(item)}
                                      className={EQ_BTN_ICON_DANGER}
                                      title="ลบรายการ"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })
                  : filteredEquipment.map((item, idx) => (
                      <tr
                        key={item.id}
                        className="hover:bg-[#edf7fb]/50 dark:hover:bg-[#152646] transition-colors"
                      >
                        <td className="!py-1.5 !px-2.5 text-center font-mono text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="!py-1.5 !px-2.5 font-semibold text-[#1d2d3e] dark:text-slate-100 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Wrench size={12} className="text-slate-400 shrink-0" />
                            <span>{item.name}</span>
                          </div>
                          {item.notes && (
                            <div className="text-[10.5px] text-[#6a6d70] dark:text-slate-400 font-normal mt-0.5">
                              {item.notes}
                            </div>
                          )}
                        </td>
                        <td className="!py-1.5 !px-2.5 font-mono font-semibold text-[#075985] dark:text-[#38bdf8] whitespace-nowrap">
                          {item.code}
                        </td>
                        <td className="!py-1.5 !px-2.5 text-[#32363a] dark:text-slate-300 font-medium whitespace-nowrap">
                          {item.area}
                        </td>
                        <td className="!py-1.5 !px-2.5 text-center font-mono font-semibold text-[#1d2d3e] dark:text-slate-200 tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="!py-1.5 !px-2.5 text-center whitespace-nowrap">
                          {getStatusBadge(item.status)}
                        </td>
                        <td className="!py-1.5 !px-2.5 text-[#32363a] dark:text-slate-300 font-medium whitespace-nowrap">
                          {item.lastInspector ? (
                            <span>{item.lastInspector}</span>
                          ) : (
                            <span className="text-slate-400 italic">ยังไม่ได้ตรวจ</span>
                          )}
                        </td>
                        <td className="!py-1.5 !px-2.5 font-mono text-[#6a6d70] dark:text-slate-400 text-[11px] tabular-nums whitespace-nowrap">
                          {item.lastInspectionDate ? (
                            <div className="flex items-center gap-1">
                              <span>{item.lastInspectionDate}</span>
                              {item.lastShift && (
                                <span className="text-[10px] text-[#107e3e] dark:text-emerald-400 font-sans font-semibold">
                                  ({item.lastShift === "day" ? "เช้า" : "ดึก"})
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="!py-1.5 !px-2.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenCheckModal(item)}
                              className={EQ_BTN_COMPACT_CHECK}
                              title="บันทึกการตรวจเช็คสภาพประจำวัน"
                            >
                              <ClipboardCheck size={12} />
                              <span>ตรวจเช็ค</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenEquipmentModal(item)}
                              className={EQ_BTN_ICON}
                              title="แก้ไขข้อมูลอุปกรณ์"
                            >
                              <Edit2 size={12} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteEquipment(item)}
                              className={EQ_BTN_ICON_DANGER}
                              title="ลบรายการ"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        ) : (
          /* Empty State View */
          <div className="p-6 text-center space-y-2.5">
            <div className="w-10 h-10 mx-auto rounded-[4px] bg-[#f7f9fb] dark:bg-[#0d1b33] flex items-center justify-center text-slate-400 border border-[#d9e0e5] dark:border-[#1e3a5f]">
              <Wrench size={18} />
            </div>
            <div>
              <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-200">
                ยังไม่มีรายการอุปกรณ์ในระบบ
              </h3>
              <p className="text-[11.5px] text-[#6a6d70] dark:text-slate-400 max-w-sm mx-auto mt-0.5">
                {searchKeyword || selectedAreaFilter !== "all" || selectedStatusFilter !== "all"
                  ? "ไม่พบข้อมูลอุปกรณ์ตามเงื่อนไขการค้นหาที่เลือก"
                  : "เริ่มต้นเพิ่มข้อมูลอุปกรณ์ เช่น เครนยกคอยล์, สลิงผ้าใบ, โซ่ยก หรือตะขอ เพื่อตรวจเช็คสภาพก่อนทำงาน"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleOpenEquipmentModal()}
              className={EQ_BTN_SUCCESS}
            >
              <Plus size={13} />
              <span>เพิ่มรายการอุปกรณ์แรก</span>
            </button>
          </div>
        )}
      </div>

      {/* 1. Master Equipment Modal (Add / Edit Equipment) */}
      {isEquipmentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
          <div className="w-full max-w-md rounded-[6px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] shadow-xl overflow-hidden">
            <div className={EQ_PANEL_HEADER}>
              <div className="flex items-center gap-2">
                <Wrench size={15} className="text-[#107e3e] dark:text-emerald-400" />
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {editingEquipment ? "แก้ไขข้อมูลอุปกรณ์" : "เพิ่มรายการอุปกรณ์ใหม่"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsEquipmentModalOpen(false)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-[#162749] dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveEquipment} className="p-3.5 space-y-2.5">
              <div>
                <label className={EQ_MODAL_LABEL}>
                  ชื่ออุปกรณ์ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="เช่น เครนยกคอยล์ อาคาร A, สลิงผ้าใบ 5 ตัน"
                  className={`${EQ_INPUT} w-full`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={EQ_MODAL_LABEL}>
                    หมายเลข/รหัสอุปกรณ์ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    placeholder="เช่น CRN-A01"
                    className={`${EQ_INPUT} w-full font-mono font-semibold text-[#075985] dark:text-[#38bdf8]`}
                  />
                </div>

                <div>
                  <label className={EQ_MODAL_LABEL}>จำนวน (ชิ้น/ชุด)</label>
                  <input
                    type="number"
                    min={1}
                    value={formData.quantity}
                    onChange={(e) => setFormData({ ...formData, quantity: Number(e.target.value) })}
                    className={`${EQ_INPUT} w-full font-mono font-semibold tabular-nums`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={EQ_MODAL_LABEL}>พื้นที่ตรวจเช็ค</label>
                  <input
                    type="text"
                    value={formData.area}
                    onChange={(e) => setFormData({ ...formData, area: e.target.value })}
                    placeholder="เช่น อาคาร A, SM01"
                    className={`${EQ_INPUT} w-full`}
                  />
                </div>

                <div>
                  <label className={EQ_MODAL_LABEL}>สถานะเริ่มต้น</label>
                  <select
                    value={formData.status}
                    onChange={(e) =>
                      setFormData({ ...formData, status: e.target.value as EquipmentStatus })
                    }
                    className={`${EQ_INPUT} w-full cursor-pointer`}
                  >
                    <option value="ready">พร้อมใช้งาน</option>
                    <option value="repair_needed">ชำรุด/รอซ่อม</option>
                    <option value="in_maintenance">ส่งซ่อมบำรุง</option>
                    <option value="out_of_service">งดใช้งาน</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={EQ_MODAL_LABEL}>หมายเหตุเพิ่มเติม</label>
                <textarea
                  rows={2}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="ระบุรายละเอียด เช่น พิกัดรับน้ำหนักสูงสุด..."
                  className="w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 py-1.5 !text-[12px] font-medium text-[#1d2d3e] placeholder:text-slate-400 focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]"
                />
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-2.5 border-t border-[#e5eaee] dark:border-[#1e3a5f]">
                <button
                  type="button"
                  onClick={() => setIsEquipmentModalOpen(false)}
                  className={EQ_BTN_SECONDARY}
                >
                  ยกเลิก
                </button>
                <button type="submit" className={EQ_BTN_SUCCESS}>
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Shift Daily Check Modal */}
      {isCheckModalOpen && checkingEquipment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
          <div className="w-full max-w-md rounded-[6px] bg-white dark:bg-[#111e38] border border-[#d9e0e5] dark:border-[#1e3a5f] shadow-xl overflow-hidden">
            <div className={EQ_PANEL_HEADER}>
              <div className="flex items-center gap-2 min-w-0">
                <ClipboardCheck size={15} className="text-[#107e3e] dark:text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100 leading-tight">
                    บันทึกการตรวจเช็คสภาพประจำวัน
                  </h3>
                  <div className="text-[11px] text-[#6a6d70] dark:text-slate-400 font-mono truncate">
                    {checkingEquipment.name} ({checkingEquipment.code})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCheckModalOpen(false)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-[#162749] dark:hover:text-slate-200 cursor-pointer shrink-0"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveCheck} className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] bg-[#f7f9fb] dark:bg-[#0c1930] border border-[#d9e0e5] dark:border-[#1e3a5f] text-[11.5px]">
                <span className="text-[#6a6d70] dark:text-slate-400">
                  พื้นที่: <strong className="text-[#1d2d3e] dark:text-slate-200">{checkingEquipment.area}</strong>
                </span>
                <span className="font-mono text-[#6a6d70] dark:text-slate-400 tabular-nums">
                  จำนวน: <strong className="text-[#1d2d3e] dark:text-slate-200">{checkingEquipment.quantity} ชิ้น</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={EQ_MODAL_LABEL}>วันที่ตรวจเช็ค</label>
                  <input
                    type="date"
                    required
                    value={checkFormData.inspectionDate}
                    onChange={(e) =>
                      setCheckFormData({ ...checkFormData, inspectionDate: e.target.value })
                    }
                    className={`${EQ_INPUT} w-full font-mono dark:[color-scheme:dark]`}
                  />
                </div>

                <div>
                  <label className={EQ_MODAL_LABEL}>กะการทำงาน</label>
                  <select
                    value={checkFormData.shift}
                    onChange={(e) =>
                      setCheckFormData({
                        ...checkFormData,
                        shift: e.target.value as "day" | "night",
                      })
                    }
                    className={`${EQ_INPUT} w-full cursor-pointer`}
                  >
                    <option value="day">กะเช้า (08:00 - 20:00)</option>
                    <option value="night">กะดึก (20:00 - 08:00)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={EQ_MODAL_LABEL}>
                  ผลการประเมินสภาพอุปกรณ์ <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <label
                    className={`px-2.5 py-1.5 rounded-[4px] border flex items-center gap-2 cursor-pointer transition-colors ${
                      checkFormData.status === "ready"
                        ? "bg-[#f0fdf4] border-[#107e3e] text-[#107e3e] dark:bg-emerald-950/70 dark:border-emerald-600 dark:text-emerald-300"
                        : "bg-white dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] text-[#4a5568] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="checkStatus"
                      value="ready"
                      checked={checkFormData.status === "ready"}
                      onChange={() => setCheckFormData({ ...checkFormData, status: "ready" })}
                      className="accent-[#107e3e]"
                    />
                    <span className="text-[11.5px] font-semibold">พร้อมใช้งาน</span>
                  </label>

                  <label
                    className={`px-2.5 py-1.5 rounded-[4px] border flex items-center gap-2 cursor-pointer transition-colors ${
                      checkFormData.status === "repair_needed"
                        ? "bg-amber-50 border-[#b45309] text-[#b45309] dark:bg-amber-950/70 dark:border-amber-600 dark:text-amber-300"
                        : "bg-white dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] text-[#4a5568] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="checkStatus"
                      value="repair_needed"
                      checked={checkFormData.status === "repair_needed"}
                      onChange={() =>
                        setCheckFormData({ ...checkFormData, status: "repair_needed" })
                      }
                      className="accent-[#b45309]"
                    />
                    <span className="text-[11.5px] font-semibold">ชำรุด/รอซ่อม</span>
                  </label>

                  <label
                    className={`px-2.5 py-1.5 rounded-[4px] border flex items-center gap-2 cursor-pointer transition-colors ${
                      checkFormData.status === "in_maintenance"
                        ? "bg-[#edf7fb] border-[#087eaf] text-[#075985] dark:bg-sky-950/70 dark:border-sky-600 dark:text-sky-300"
                        : "bg-white dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] text-[#4a5568] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="checkStatus"
                      value="in_maintenance"
                      checked={checkFormData.status === "in_maintenance"}
                      onChange={() =>
                        setCheckFormData({ ...checkFormData, status: "in_maintenance" })
                      }
                      className="accent-[#087eaf]"
                    />
                    <span className="text-[11.5px] font-semibold">ส่งซ่อมบำรุง</span>
                  </label>

                  <label
                    className={`px-2.5 py-1.5 rounded-[4px] border flex items-center gap-2 cursor-pointer transition-colors ${
                      checkFormData.status === "out_of_service"
                        ? "bg-rose-50 border-[#bb0000] text-[#bb0000] dark:bg-rose-950/70 dark:border-rose-600 dark:text-rose-300"
                        : "bg-white dark:bg-[#0c1930] border-[#d9e0e5] dark:border-[#1e3a5f] text-[#4a5568] dark:text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="checkStatus"
                      value="out_of_service"
                      checked={checkFormData.status === "out_of_service"}
                      onChange={() =>
                        setCheckFormData({ ...checkFormData, status: "out_of_service" })
                      }
                      className="accent-[#bb0000]"
                    />
                    <span className="text-[11.5px] font-semibold">งดใช้งาน</span>
                  </label>
                </div>
              </div>

              <div>
                <label className={EQ_MODAL_LABEL}>
                  ชื่อผู้ตรวจสอบ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={checkFormData.inspector}
                  onChange={(e) =>
                    setCheckFormData({ ...checkFormData, inspector: e.target.value })
                  }
                  placeholder="ระบุชื่อพนักงานผู้ตรวจเช็ค"
                  className={`${EQ_INPUT} w-full`}
                />
              </div>

              <div>
                <label className={EQ_MODAL_LABEL}>ข้อสังเกต / รายละเอียดการซ่อม</label>
                <textarea
                  rows={2}
                  value={checkFormData.remarks}
                  onChange={(e) =>
                    setCheckFormData({ ...checkFormData, remarks: e.target.value })
                  }
                  placeholder="ระบุสภาพความชำรุด หรือหมายเหตุเพิ่มเติม..."
                  className="w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 py-1.5 !text-[12px] font-medium text-[#1d2d3e] placeholder:text-slate-400 focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]"
                />
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-2.5 border-t border-[#e5eaee] dark:border-[#1e3a5f]">
                <button
                  type="button"
                  onClick={() => setIsCheckModalOpen(false)}
                  className={EQ_BTN_SECONDARY}
                >
                  ยกเลิก
                </button>
                <button type="submit" className={EQ_BTN_SUCCESS}>
                  บันทึกผลการตรวจ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
