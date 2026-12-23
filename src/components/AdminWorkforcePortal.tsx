/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import {
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Clock,
  Database,
  FileBarChart2,
  FileWarning,
  Loader2,
  ShieldCheck,
  Users,
} from "lucide-react";
import Swal from "sweetalert2";
import { copyFirestoreAdminToD1ReadOnly } from "../services/d1AdminClient";
import { fetchWmsEmployeesOnce } from "../services/authWorkforceService";
import {
  Employee,
  Vehicle,
  VehicleAssignment,
  WmsActivityLogRecord,
} from "../types/officer";
import { EmployeeManagement } from "./EmployeeManagement";
import { WorkforceShiftScheduleView } from "./WorkforceShiftScheduleView";
import { DailyAttendanceView } from "./DailyAttendanceView";
import { DailyOtPlanView } from "./DailyOtPlanView";
import { AdminDailyReportView } from "./AdminDailyReportView";
import { AdminLeaveCalendarView } from "./AdminLeaveCalendarView";
import { AdminWarningLettersView } from "./AdminWarningLettersView";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { useAuth } from "../contexts/AuthContext";

export type AdminWorkforceTab =
  | "workforce"
  | "shift_schedule"
  | "daily_attendance"
  | "ot_plan"
  | "daily_report"
  | "leave_calendar"
  | "warning_letters";

interface AdminWorkforcePortalProps {
  employees: Employee[];
  vehicles: Vehicle[];
  assignments: VehicleAssignment[];
  activityLogs?: WmsActivityLogRecord[];
  onUpdateEmployees: (updated: Employee[]) => void;
  onUpdateAssignments: (updated: VehicleAssignment[]) => void;
  onNavigateToAssignment?: () => void;
  onNavigateToVehicles?: () => void;
  onLogTransaction?: (activity: string, reference: string, status: string) => void;
  activeTab?: AdminWorkforceTab;
  onTabChange?: (tab: AdminWorkforceTab) => void;
}

export function AdminWorkforcePortal({
  employees,
  vehicles,
  assignments,
  onUpdateEmployees,
  onUpdateAssignments,
  onNavigateToAssignment,
  onNavigateToVehicles,
  onLogTransaction,
  activeTab: controlledTab,
  onTabChange,
}: AdminWorkforcePortalProps) {
  const { canAccessSubMenu } = useAuth();
  const [internalTab, setInternalTab] = useState<AdminWorkforceTab>("workforce");
  const [isCopyingToD1, setIsCopyingToD1] = useState(false);

  const handleOneWayCopyToD1 = async () => {
    if (isCopyingToD1) return;
    const confirm = await Swal.fire({
      title: "คัดลอกข้อมูลเดิมเข้า Cloudflare D1",
      html: `<div style="font-size:13px;line-height:1.6;text-align:left">
        ระบบจะ<b>อ่านข้อมูลอย่างเดียว</b>จากฐานข้อมูลเดิม (Firebase) เพื่อนำมาคัดลอกลง Cloudflare D1:<br/>
        • ทะเบียนพนักงาน &amp; สิทธิ์ RBAC<br/>
        • ตารางกะทำงานรายสัปดาห์<br/>
        • เช็คชื่อประจำวัน &amp; ประเภทการลา<br/>
        • แผนทำงานล่วงเวลา (OT) &amp; ตัวเลือกงาน<br/>
        • ข้อมูลใบเตือน (รวมไฟล์ PDF)<br/><br/>
        <span style="color:#107e3e;font-weight:600">✓ ไม่แก้ไข ไม่ลบ และไม่กระทบข้อมูลใน Firebase เดิม</span>
      </div>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "เริ่มคัดลอก",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#087eaf",
    });
    if (!confirm.isConfirmed) return;

    setIsCopyingToD1(true);
    try {
      const summary = await copyFirestoreAdminToD1ReadOnly();
      const freshEmployees = await fetchWmsEmployeesOnce();
      if (freshEmployees.length > 0) {
        onUpdateEmployees(freshEmployees);
      }
      onLogTransaction?.(
        `คัดลอกข้อมูลงานบริหารและกำลังพลเข้า Cloudflare D1 (${summary.employees} พนักงาน, ${summary.shiftSchedules} ตารางกะ, ${summary.dailyAttendance} เช็คชื่อ, ${summary.dailyOtPlans} แผน OT, ${summary.warningLetters} ใบเตือน)`,
        "D1-MIGRATION",
        "Completed"
      );
      await Swal.fire({
        title: "คัดลอกข้อมูลเรียบร้อย",
        html: `<div style="font-size:13px;line-height:1.65;text-align:left">
          • พนักงาน: <b>${summary.employees}</b> คน<br/>
          • ตารางกะรายสัปดาห์: <b>${summary.shiftSchedules}</b> สัปดาห์<br/>
          • เช็คชื่อประจำวัน: <b>${summary.dailyAttendance}</b> วัน<br/>
          • แผน OT: <b>${summary.dailyOtPlans}</b> วัน<br/>
          • ใบเตือน: <b>${summary.warningLetters}</b> รายการ (PDF ${summary.warningPdfs} ไฟล์)<br/>
          • การตั้งค่า: <b>${summary.settings}</b> รายการ<br/>
          <span style="color:#64748b;font-size:12px">แหล่งข้อมูลต้นทาง: ${
            summary.sourceDb === "original" ? "ฐานข้อมูลเดิม (อ่านอย่างเดียว)" : "ฐานข้อมูลปัจจุบัน (อ่านอย่างเดียว)"
          }</span>
        </div>`,
        icon: "success",
        confirmButtonColor: "#087eaf",
      });
    } catch (err) {
      await Swal.fire({
        title: "คัดลอกไม่สำเร็จ",
        text: err instanceof Error ? err.message : "กรุณาตรวจสอบการตั้งค่า Secrets ของ Cloudflare D1",
        icon: "error",
        confirmButtonColor: "#087eaf",
      });
    } finally {
      setIsCopyingToD1(false);
    }
  };

  const permittedTabs = useMemo(() => {
    const allTabs: Array<{
      id: AdminWorkforceTab;
      label: string;
      icon: React.ComponentType<{ size?: number }>;
      count?: number;
    }> = [
      {
        id: "workforce",
        label: "ทะเบียนพนักงาน & สิทธิ์ส่วนงาน",
        icon: Users,
        count: employees.length,
      },
      {
        id: "shift_schedule",
        label: "จัดตารางกะทำงาน",
        icon: CalendarClock,
      },
      {
        id: "daily_attendance",
        label: "เช็คชื่อประจำวัน",
        icon: ClipboardCheck,
      },
      {
        id: "ot_plan",
        label: "วางแผน OT (Plan OT)",
        icon: Clock,
      },
      {
        id: "daily_report",
        label: "รายงานประจำวัน",
        icon: FileBarChart2,
      },
      {
        id: "leave_calendar",
        label: "ปฎิทิน",
        icon: CalendarDays,
      },
      {
        id: "warning_letters",
        label: "ข้อมูลใบเตือน",
        icon: FileWarning,
      },
    ];
    return allTabs.filter((tab) => canAccessSubMenu(`admin.${tab.id}`));
  }, [canAccessSubMenu, employees.length]);

  const rawActiveTab = controlledTab ?? internalTab;
  const activeTab = permittedTabs.some((t) => t.id === rawActiveTab)
    ? rawActiveTab
    : permittedTabs[0]?.id ?? rawActiveTab;

  const setActiveTab = (tab: AdminWorkforceTab) => {
    if (!canAccessSubMenu(`admin.${tab}`)) return;
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  return (
    <div className="space-y-3">
      {/* Top Portal Tabs (SAP Fiori Compact — Filtered by Master RBAC) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#d9e0e5] bg-white px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none">
        <div
          role="tablist"
          aria-label="Admin & Workforce Portal Tabs"
          className="inline-flex h-[30px] items-stretch overflow-x-auto rounded-[4px] border border-[#b9c9d2] divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:divide-[#1e3a5f]"
        >
          {permittedTabs.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap px-3 !text-[12px] font-semibold !leading-none transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#087eaf] text-white"
                    : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
                }`}
              >
                <Icon size={13} />
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span className="font-mono text-[11px] font-semibold tabular-nums opacity-85">
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          {canAccessSubMenu("admin.workforce") && (
            <button
              type="button"
              onClick={() => void handleOneWayCopyToD1()}
              disabled={isCopyingToD1}
              className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-2.5 text-[11.5px] font-semibold text-[#1d2d3e] transition-colors hover:bg-[#edf7fb] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
              title="คัดลอกข้อมูลเดิมจาก Firebase (อ่านอย่างเดียว) มายัง Cloudflare D1"
            >
              {isCopyingToD1 ? (
                <Loader2 size={13} className="animate-spin text-[#087eaf]" />
              ) : (
                <Database size={13} className="text-[#087eaf] dark:text-sky-400" />
              )}
              <span>{isCopyingToD1 ? "กำลังคัดลอก..." : "คัดลอกข้อมูลเดิมเข้า D1"}</span>
            </button>
          )}
          <div className="hidden items-center gap-1.5 text-[11.5px] text-[#5b6770] xl:flex dark:text-slate-400">
            <ShieldCheck size={13} className="text-[#107e3e] dark:text-emerald-400" />
            <span>ฐานข้อมูลกลางสำหรับ Login &amp; Master RBAC</span>
          </div>
        </div>
      </div>

      <AppErrorBoundary key={activeTab} compact>
        {activeTab === "shift_schedule" && canAccessSubMenu("admin.shift_schedule") ? (
          <WorkforceShiftScheduleView
            employees={employees}
            onUpdateEmployees={onUpdateEmployees}
            onLogTransaction={onLogTransaction}
          />
        ) : activeTab === "daily_attendance" && canAccessSubMenu("admin.daily_attendance") ? (
          <DailyAttendanceView
            employees={employees}
            onLogTransaction={onLogTransaction}
          />
        ) : activeTab === "ot_plan" && canAccessSubMenu("admin.ot_plan") ? (
          <DailyOtPlanView
            employees={employees}
            onLogTransaction={onLogTransaction}
          />
        ) : activeTab === "daily_report" && canAccessSubMenu("admin.daily_report") ? (
          <AdminDailyReportView
            employees={employees}
            onNavigateTab={setActiveTab}
            onLogTransaction={onLogTransaction}
          />
        ) : activeTab === "leave_calendar" && canAccessSubMenu("admin.leave_calendar") ? (
          <AdminLeaveCalendarView
            employees={employees}
            onNavigateTab={setActiveTab}
          />
        ) : activeTab === "warning_letters" && canAccessSubMenu("admin.warning_letters") ? (
          <AdminWarningLettersView
            employees={employees}
            onLogTransaction={onLogTransaction}
          />
        ) : canAccessSubMenu("admin.workforce") ? (
          <EmployeeManagement
            employees={employees}
            vehicles={vehicles}
            assignments={assignments}
            onUpdateEmployees={onUpdateEmployees}
            onUpdateAssignments={onUpdateAssignments}
            onNavigateToAssignment={onNavigateToAssignment}
            onNavigateToVehicles={onNavigateToVehicles}
            onLogTransaction={onLogTransaction}
            hideSubTabs
            hideAssignedVehicleColumn
          />
        ) : null}
      </AppErrorBoundary>
    </div>
  );
}
