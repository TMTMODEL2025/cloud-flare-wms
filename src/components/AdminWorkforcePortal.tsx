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
  FileBarChart2,
  FileWarning,
  ShieldCheck,
  Users,
} from "lucide-react";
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
