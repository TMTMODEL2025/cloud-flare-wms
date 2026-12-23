/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Lock,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  Employee,
  RbacAction,
  RbacMode,
  RbacPermissionMap,
} from "../types/officer";
import {
  applySelfLockoutProtection,
  buildAdminFullPermissions,
  buildDefaultPermissionsForEmployee,
  deriveAllowedSectionsFromPermissions,
  isAdminOrExecutiveProfile,
  RBAC_ACTION_META,
  RBAC_GROUPS,
  RBAC_MENUS_BY_GROUP,
  RbacGroupId,
  resolveEmployeeRbacPermissions,
  toggleActionInDraft,
  toggleGroupInDraft,
  toggleSubMenuInDraft,
  TOTAL_RBAC_MENU_COUNT,
} from "../utils/rbacRegistry";
import { formatLocalTimestamp } from "../services/authWorkforceService";

interface EmployeeRbacModalProps {
  employee: Employee;
  isSelf: boolean;
  isLastActiveAdmin: boolean;
  editorLabel: string;
  onClose: () => void;
  onSave: (updatedEmployee: Employee) => void;
}

const ACTION_ACTIVE_CLASS: Record<RbacAction, string> = {
  view: "border-[#087eaf] bg-[#087eaf] text-white dark:border-[#0ea5e9] dark:bg-[#0284c7] dark:text-white",
  operate:
    "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-600 dark:text-white",
  approve:
    "border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-600 dark:text-white",
  export:
    "border-violet-600 bg-violet-600 text-white dark:border-violet-500 dark:bg-violet-600 dark:text-white",
};

export function EmployeeRbacModal({
  employee,
  isSelf,
  isLastActiveAdmin,
  editorLabel,
  onClose,
  onSave,
}: EmployeeRbacModalProps) {
  const initialResolved = useMemo(
    () => resolveEmployeeRbacPermissions(employee),
    [employee]
  );

  const isAdminAccount = useMemo(
    () =>
      isAdminOrExecutiveProfile(employee.role, employee.department) ||
      Boolean(initialResolved.permissions["admin.workforce"]?.includes("view")),
    [employee.role, employee.department, initialResolved.permissions]
  );

  const mustProtectWorkforce = (isSelf && isAdminAccount) || isLastActiveAdmin;

  const [draftMode, setDraftMode] = useState<RbacMode>(initialResolved.rbacMode);
  const [draftPermissions, setDraftPermissions] = useState<RbacPermissionMap>(
    () => ({ ...initialResolved.permissions })
  );
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<"all" | RbacGroupId>("all");
  const [expandedGroups, setExpandedGroups] = useState<Record<RbacGroupId, boolean>>({
    overview: true,
    fleet_ops: false,
    slit_ops: false,
    rm_ops: false,
    coil_ops: false,
    admin_hr: true,
  });

  // Auto-expand groups that already have permitted menus on mount
  useEffect(() => {
    const nextExpanded: Record<RbacGroupId, boolean> = {
      overview: false,
      fleet_ops: false,
      slit_ops: false,
      rm_ops: false,
      coil_ops: false,
      admin_hr: false,
    };
    let expandedAny = false;
    for (const g of RBAC_GROUPS) {
      const hasEnabled = RBAC_MENUS_BY_GROUP[g.id].some(
        (m) => (initialResolved.permissions[m.id]?.length ?? 0) > 0
      );
      if (hasEnabled) {
        nextExpanded[g.id] = true;
        expandedAny = true;
      }
    }
    if (!expandedAny) {
      nextExpanded.coil_ops = true;
      nextExpanded.admin_hr = true;
    }
    setExpandedGroups(nextExpanded);
  }, [initialResolved]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const effectivePermissions = useMemo(
    () =>
      applySelfLockoutProtection(draftPermissions, {
        isSelf,
        isAdminAccount,
        isLastActiveAdmin,
      }),
    [draftPermissions, isSelf, isAdminAccount, isLastActiveAdmin]
  );

  const kpiStats = useMemo(() => {
    const entries = Object.values(effectivePermissions);
    let operateCount = 0;
    let approveCount = 0;
    let exportCount = 0;
    for (const actions of entries) {
      if (actions.includes("operate")) operateCount += 1;
      if (actions.includes("approve")) approveCount += 1;
      if (actions.includes("export")) exportCount += 1;
    }
    return {
      enabledMenuCount: entries.length,
      operateCount,
      approveCount,
      exportCount,
    };
  }, [effectivePermissions]);

  const { enabledMenuCount, operateCount, approveCount, exportCount } = kpiStats;

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    return RBAC_GROUPS.filter(
      (group) => selectedGroupFilter === "all" || group.id === selectedGroupFilter
    )
      .map((group) => {
        const items = RBAC_MENUS_BY_GROUP[group.id];
        const matchedItems = normalizedSearch
          ? items.filter(
              (item) =>
                item.labelTh.toLowerCase().includes(normalizedSearch) ||
                item.labelEn.toLowerCase().includes(normalizedSearch) ||
                item.id.toLowerCase().includes(normalizedSearch) ||
                group.labelTh.toLowerCase().includes(normalizedSearch)
            )
          : items;

        const enabledInGroup = items.filter(
          (item) => (effectivePermissions[item.id]?.length ?? 0) > 0
        ).length;

        return {
          group,
          allItems: items,
          items: matchedItems,
          enabledCount: enabledInGroup,
          totalCount: items.length,
        };
      })
      .filter((entry) => entry.items.length > 0);
  }, [normalizedSearch, selectedGroupFilter, effectivePermissions]);

  const handleToggleMenu = (menuId: string, enabled: boolean) => {
    if (menuId === "admin.workforce" && mustProtectWorkforce && !enabled) {
      return;
    }
    setDraftMode("custom");
    setDraftPermissions((prev) =>
      toggleSubMenuInDraft(prev, menuId, enabled, ["view", "operate"])
    );
  };

  const handleToggleAction = (menuId: string, action: RbacAction) => {
    if (menuId === "admin.workforce" && mustProtectWorkforce) {
      return;
    }
    setDraftMode("custom");
    setDraftPermissions((prev) => toggleActionInDraft(prev, menuId, action));
  };

  const handleToggleGroup = (groupId: RbacGroupId, enableAll: boolean) => {
    setDraftMode("custom");
    setDraftPermissions((prev) => {
      const toggled = toggleGroupInDraft(prev, groupId, enableAll, [
        "view",
        "operate",
        "export",
      ]);
      return applySelfLockoutProtection(toggled, {
        isSelf,
        isAdminAccount,
        isLastActiveAdmin,
      });
    });
  };

  const handleResetToDefault = () => {
    const defaults = buildDefaultPermissionsForEmployee(employee);
    setDraftMode("default");
    setDraftPermissions(
      applySelfLockoutProtection(defaults, {
        isSelf,
        isAdminAccount,
        isLastActiveAdmin,
      })
    );
  };

  const handleSelectAdminAll = () => {
    setDraftMode("custom");
    setDraftPermissions(buildAdminFullPermissions());
  };

  const handleExpandAll = (expand: boolean) => {
    setExpandedGroups({
      overview: expand,
      fleet_ops: expand,
      slit_ops: expand,
      rm_ops: expand,
      coil_ops: expand,
      admin_hr: expand,
    });
  };

  const handleSaveClick = () => {
    if (enabledMenuCount === 0) return;
    const { timestamp } = formatLocalTimestamp();
    const finalPerms = applySelfLockoutProtection(effectivePermissions, {
      isSelf,
      isAdminAccount,
      isLastActiveAdmin,
    });
    const derivedSections = deriveAllowedSectionsFromPermissions(finalPerms);

    const updated: Employee = {
      ...employee,
      rbacMode: draftMode,
      menuPermissions: draftMode === "custom" ? finalPerms : undefined,
      allowedSections: derivedSections,
      rbacUpdatedAt: timestamp,
      rbacUpdatedBy: editorLabel,
      updatedAt: timestamp,
    };

    onSave(updated);
  };

  // Compact SAP Fiori Control Tokens (matching TransportOperations)
  const COMPACT_INPUT =
    "h-[28px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-2 !text-[11.5px] font-medium !leading-none text-[#1d2d3e] placeholder:text-slate-400 transition-colors focus:border-[#087eaf] focus:outline-none dark:!border-[#1e3a5f] dark:!bg-[#0b1528] dark:!text-slate-100 dark:placeholder:!text-slate-400 dark:focus:!border-[#38bdf8]";
  const COMPACT_BTN_BASE =
    "inline-flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2.5 !text-[11.5px] font-semibold !leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45";

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-2 sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rbac-modal-title"
      data-testid="employee-rbac-modal"
    >
      <div className="flex max-h-[92vh] w-full max-w-[920px] flex-col overflow-hidden rounded-[6px] border border-[#c5d1db] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#0d192d]">
        {/* Compact SAP Fiori Modal Header */}
        <div className="flex items-center justify-between gap-2.5 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 dark:border-[#1e3a5f] dark:bg-[#0b1528]">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Shield
                size={14}
                className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]"
              />
              <h3
                id="rbac-modal-title"
                className="truncate text-[13px] font-bold leading-tight text-[#1d2d3e] dark:text-slate-100"
              >
                กำหนดสิทธิ์เมนูย่อย — {employee.employeeName}
              </h3>
              <span className="font-mono text-[11px] font-semibold text-[#087eaf] tabular-nums dark:text-[#38bdf8]">
                ({employee.employeeId})
              </span>
              <span className="hidden sm:inline text-[#c5d1db] dark:text-slate-600">|</span>
              <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
                แผนก:{" "}
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {employee.department}
                </strong>
              </span>
              <span className="text-[#c5d1db] dark:text-slate-600">·</span>
              <span className="text-[11px] text-[#5b6770] dark:text-slate-400">
                บทบาท:{" "}
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {employee.role}
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[4px] border border-[#cfd8df] bg-white !text-[12px] text-[#5b6770] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] hover:text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-300 dark:hover:bg-[#152b4f] dark:hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        {/* SAP Fiori Compact KPI Summary Strip (2x2 Mobile / 4-Column Desktop, matching TransportOperations) */}
        <div
          data-testid="rbac-kpi-strip"
          className="grid grid-cols-2 border-b border-[#d9e0e5] bg-white sm:grid-cols-4 dark:border-[#1e3a5f] dark:bg-[#111e38] [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b sm:[&>*:not(:last-child)]:border-r sm:[&>*]:border-b-0 [&>*]:border-[#e5eaee] dark:[&>*]:border-[#1e3a5f]"
        >
          <div className="flex min-w-0 flex-col justify-center px-3 py-1.5">
            <span className="truncate text-[10.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              เมนูที่เปิดสิทธิ์
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span
                data-testid="rbac-modal-count"
                className="font-mono text-[14.5px] font-bold leading-tight text-[#087eaf] tabular-nums dark:text-[#38bdf8]"
              >
                {enabledMenuCount} / {TOTAL_RBAC_MENU_COUNT}
              </span>
              <span className="text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                เมนู
              </span>
            </div>
          </div>

          <div
            className={`flex min-w-0 flex-col justify-center px-3 py-1.5 ${
              draftMode === "custom" ? "bg-[#fffbeb]/70 dark:bg-amber-950/20" : ""
            }`}
          >
            <span className="truncate text-[10.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              โหมดสิทธิ์ปัจจุบัน
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span
                data-testid="rbac-modal-mode-label"
                className={`text-[13px] font-bold leading-tight ${
                  draftMode === "custom"
                    ? "text-[#b45309] dark:text-amber-400"
                    : "text-[#087eaf] dark:text-[#38bdf8]"
                }`}
              >
                {draftMode === "custom" ? "Custom" : "Default"}
              </span>
              <span className="truncate text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                {draftMode === "custom" ? "(กำหนดเอง)" : "(ตามแผนก)"}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3 py-1.5">
            <span className="truncate text-[10.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ปฏิบัติงาน / อนุมัติ
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[14.5px] font-bold leading-tight text-[#107e3e] tabular-nums dark:text-emerald-400">
                {operateCount}
              </span>
              <span className="text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                /
              </span>
              <span className="font-mono text-[14.5px] font-bold leading-tight text-[#b45309] tabular-nums dark:text-amber-400">
                {approveCount}
              </span>
              <span className="text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                เมนู
              </span>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-center px-3 py-1.5">
            <span className="truncate text-[10.5px] font-semibold whitespace-nowrap text-[#6a6d70] dark:text-slate-400">
              ส่งออกข้อมูล (Export)
            </span>
            <div className="mt-0.5 flex items-baseline gap-1 whitespace-nowrap">
              <span className="font-mono text-[14.5px] font-bold leading-tight text-[#1d2d3e] tabular-nums dark:text-white">
                {exportCount}
              </span>
              <span className="text-[10.5px] font-medium text-[#6a6d70] dark:text-slate-400">
                เมนู
              </span>
            </div>
          </div>
        </div>

        {/* Self-Lockout Protection Notice */}
        {mustProtectWorkforce && (
          <div
            data-testid="rbac-self-lockout-banner"
            className="flex items-center gap-1.5 border-b border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] leading-snug text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
          >
            <Lock size={12} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>ระบบป้องกันล็อกตัวเอง (Self-Lockout Guard):</strong>{" "}
              เมนู <strong>ทะเบียนพนักงาน &amp; สิทธิ์ส่วนงาน</strong>{" "}
              ถูกล็อกเปิดสิทธิ์ครบไว้สำหรับบัญชีผู้ดูแลนี้ เพื่อป้องกันการตัดสิทธิ์ผู้ดูแลระบบคนสุดท้าย
            </span>
          </div>
        )}

        {/* Compact Filter & Preset Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#e5eaee] bg-[#fafbfc] px-3 py-2 dark:border-[#1e3a5f] dark:bg-[#101e36]">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 w-full sm:w-auto flex-1 max-w-md">
            <div className="relative flex-1 min-w-[150px]">
              <Search
                size={12}
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[#6a6d70] dark:text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อเมนูย่อย..."
                data-testid="rbac-search-input"
                className={`${COMPACT_INPUT} pl-6 pr-2`}
              />
            </div>

            <select
              value={selectedGroupFilter}
              onChange={(e) =>
                setSelectedGroupFilter(e.target.value as "all" | RbacGroupId)
              }
              aria-label="กรองตามหมวดเมนู"
              data-testid="rbac-group-filter"
              className={`${COMPACT_INPUT} w-auto min-w-[135px] max-w-[190px] cursor-pointer`}
            >
              <option value="all">ทุกหมวด ({RBAC_GROUPS.length} หมวด)</option>
              {RBAC_GROUPS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.labelTh}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetToDefault}
              data-testid="rbac-reset-default-btn"
              className={`${COMPACT_BTN_BASE} border-[#b9c9d2] bg-white text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]`}
            >
              <RotateCcw size={11} className="shrink-0" />
              <span>ใช้ค่าเริ่มต้นตามแผนก/ตำแหน่ง</span>
            </button>

            <button
              type="button"
              onClick={handleSelectAdminAll}
              data-testid="rbac-select-all-admin-btn"
              className={`${COMPACT_BTN_BASE} border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100 dark:border-violet-700/70 dark:bg-violet-950/40 dark:text-violet-300 dark:hover:bg-violet-900/50`}
            >
              <ShieldCheck size={11} className="shrink-0" />
              <span>Admin (ทั้งหมด)</span>
            </button>

            <div className="hidden sm:inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleExpandAll(true)}
                className="inline-flex h-[28px] items-center justify-center rounded-[4px] border border-[#d9e0e5] bg-white px-2 !text-[11px] font-semibold !leading-none text-[#5b6770] hover:border-[#b9c9d2] hover:bg-slate-50 dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-300 dark:hover:bg-[#152b4f] cursor-pointer"
              >
                ขยายทั้งหมด
              </button>
              <button
                type="button"
                onClick={() => handleExpandAll(false)}
                className="inline-flex h-[28px] items-center justify-center rounded-[4px] border border-[#d9e0e5] bg-white px-2 !text-[11px] font-semibold !leading-none text-[#5b6770] hover:border-[#b9c9d2] hover:bg-slate-50 dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-300 dark:hover:bg-[#152b4f] cursor-pointer"
              >
                ย่อทั้งหมด
              </button>
            </div>
          </div>
        </div>

        {/* Compact Action Legend Bar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#e5eaee] bg-[#f2f5f7] px-3 py-1 text-[10.5px] text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-400">
          <span className="font-bold text-[#32363a] dark:text-slate-300">
            ระดับสิทธิ์ (4 ระดับ):
          </span>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            {RBAC_ACTION_META.map((act) => (
              <span key={act.id} className="inline-flex items-center gap-1">
                <span className="font-mono font-bold text-[#1d2d3e] dark:text-slate-200">
                  {act.shortTh}
                </span>
                <span>= {act.labelTh}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Scrollable Compact 6-Group Matrix */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 bg-[#f4f6f8] dark:bg-[#091224]">
          {filteredGroups.map(({ group, items, enabledCount, totalCount }) => {
            const isExpanded =
              normalizedSearch || selectedGroupFilter !== "all"
                ? true
                : expandedGroups[group.id];
            const isGroupAllEnabled = enabledCount === totalCount && totalCount > 0;

            return (
              <div
                key={group.id}
                className="overflow-hidden rounded-[5px] border border-[#d5dde4] bg-white dark:border-[#1e3a5f] dark:bg-[#101e36]"
              >
                {/* Compact Group Accordion Header */}
                <div className="flex items-center justify-between gap-2 border-b border-[#e5eaee] bg-[#f7f9fb] px-2.5 py-1.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedGroups((prev) => ({
                        ...prev,
                        [group.id]: !prev[group.id],
                      }))
                    }
                    className="flex items-center gap-1.5 text-left min-w-0 !text-[12px] !leading-tight cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronDown
                        size={13}
                        className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]"
                      />
                    ) : (
                      <ChevronRight
                        size={13}
                        className="shrink-0 text-[#6a6d70] dark:text-slate-400"
                      />
                    )}
                    <span className="truncate text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                      {group.labelTh}
                    </span>
                    <span className="hidden sm:inline text-[10.5px] font-normal text-[#6a6d70] dark:text-slate-400">
                      ({group.labelEn})
                    </span>
                    <span className="font-mono text-[10.5px] font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                      {enabledCount}/{totalCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid={`rbac-group-toggle-${group.id}`}
                    onClick={() => handleToggleGroup(group.id, !isGroupAllEnabled)}
                    className={`inline-flex h-[22px] shrink-0 items-center justify-center rounded-[3px] border px-2 !text-[10.5px] font-semibold !leading-none whitespace-nowrap transition-colors cursor-pointer ${
                      isGroupAllEnabled
                        ? "border-rose-300 bg-white text-rose-700 hover:bg-rose-50 dark:border-rose-800/70 dark:bg-[#0c1930] dark:text-rose-300 dark:hover:bg-rose-950/40"
                        : "border-[#087eaf] bg-white text-[#087eaf] hover:bg-[#edf7fb] dark:border-[#38bdf8]/60 dark:bg-[#0c1930] dark:text-[#38bdf8] dark:hover:bg-[#152b4f]"
                    }`}
                  >
                    {isGroupAllEnabled ? "ยกเลิกทั้งหมวด" : "เลือกทั้งหมวด"}
                  </button>
                </div>

                {/* Compact Sub-Menu Table Rows */}
                {isExpanded && (
                  <div className="divide-y divide-[#edf1f5] dark:divide-[#1a3154]">
                    {items.map((item) => {
                      const granted = effectivePermissions[item.id] || [];
                      const isEnabled = granted.includes("view");
                      const isLockedRow =
                        item.id === "admin.workforce" && mustProtectWorkforce;

                      return (
                        <div
                          key={item.id}
                          className={`flex flex-col gap-1.5 px-2.5 py-1.5 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-[#f5faff] dark:hover:bg-[#152544] ${
                            isEnabled
                              ? "bg-white dark:bg-[#101e36]"
                              : "bg-[#fafbfc] opacity-75 dark:bg-[#0b1528]"
                          }`}
                        >
                          {/* Checkbox + Compact Menu Title */}
                          <label
                            className={`flex items-center gap-2 min-w-0 ${
                              isLockedRow ? "cursor-not-allowed" : "cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isEnabled}
                              disabled={isLockedRow}
                              data-testid={`rbac-menu-toggle-${item.id}`}
                              onChange={(e) =>
                                handleToggleMenu(item.id, e.target.checked)
                              }
                              className="h-3.5 w-3.5 shrink-0 rounded border-[#9aaab8] text-[#087eaf] focus:ring-[#087eaf] disabled:opacity-60"
                            />
                            <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 leading-tight">
                              <span
                                className={`truncate text-[11.5px] font-semibold ${
                                  isEnabled
                                    ? "text-[#1d2d3e] dark:text-slate-100"
                                    : "text-[#5b6770] dark:text-slate-400"
                                }`}
                              >
                                {item.labelTh}
                              </span>
                              <span className="truncate font-mono text-[10px] text-[#6a6d70] dark:text-slate-400">
                                {item.labelEn}
                              </span>
                              {isLockedRow && (
                                <Lock
                                  size={10}
                                  className="shrink-0 self-center text-amber-600 dark:text-amber-400"
                                  aria-label="ถูกล็อกป้องกันตัดสิทธิ์ผู้ดูแล"
                                />
                              )}
                            </div>
                          </label>

                          {/* Compact 4-Level Action Toggles */}
                          <div className="grid grid-cols-4 sm:flex items-center gap-1 shrink-0">
                            {RBAC_ACTION_META.map((act) => {
                              const supported = item.actions.includes(act.id);
                              const active = granted.includes(act.id);
                              if (!supported) {
                                return (
                                  <span
                                    key={act.id}
                                    className="inline-flex h-[22px] sm:w-[58px] items-center justify-center rounded-[3px] border border-dashed border-slate-200 text-[10px] text-slate-300 dark:border-slate-800 dark:text-slate-700"
                                    title="เมนูนี้ไม่ใช้สิทธิ์ระดับนี้"
                                  >
                                    —
                                  </span>
                                );
                              }

                              return (
                                <button
                                  key={act.id}
                                  type="button"
                                  disabled={isLockedRow}
                                  data-testid={`rbac-action-${item.id}-${act.id}`}
                                  onClick={() => handleToggleAction(item.id, act.id)}
                                  title={`${act.shortTh}: ${act.descriptionTh}`}
                                  className={`inline-flex h-[22px] sm:min-w-[58px] items-center justify-center gap-0.5 rounded-[3px] border px-1.5 !text-[10.5px] font-semibold !leading-none transition-colors whitespace-nowrap ${
                                    active
                                      ? ACTION_ACTIVE_CLASS[act.id]
                                      : "border-[#cbd5e1] bg-white text-[#5b6770] hover:border-[#087eaf] hover:text-[#1d2d3e] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-400 dark:hover:border-[#38bdf8] dark:hover:text-slate-100"
                                  } ${
                                    isLockedRow
                                      ? "opacity-70 cursor-not-allowed"
                                      : "cursor-pointer"
                                  }`}
                                >
                                  {active && (
                                    <Check
                                      size={9}
                                      className="hidden sm:inline-block shrink-0"
                                    />
                                  )}
                                  <span>{act.shortTh}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {filteredGroups.length === 0 && (
            <div className="rounded-[5px] border border-[#d9e0e5] bg-white px-3 py-6 text-center text-[11.5px] text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#101e36] dark:text-slate-400">
              ไม่พบเมนูย่อยที่ตรงกับเงื่อนไขการค้นหา
            </div>
          )}
        </div>

        {/* Compact SAP Fiori Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 dark:border-[#1e3a5f] dark:bg-[#0b1528]">
          <div className="text-[11px] text-[#5b6770] dark:text-slate-400">
            {enabledMenuCount === 0 ? (
              <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                <AlertTriangle size={12} />
                กรุณาเลือกสิทธิ์อย่างน้อย 1 เมนูย่อยก่อนบันทึก
              </span>
            ) : (
              <span>
                บันทึกแล้วซิงค์ไปยัง Firestore (wms_employees) และมีผลทันทีในเซสชันของพนักงาน
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className={`${COMPACT_BTN_BASE} border-[#b9c9d2] bg-white px-3 text-[#075985] hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]`}
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={enabledMenuCount === 0}
              data-testid="rbac-save-btn"
              onClick={handleSaveClick}
              className={`${COMPACT_BTN_BASE} border-[#087eaf] bg-[#087eaf] px-3.5 text-white hover:border-[#075985] hover:bg-[#075985]`}
            >
              <ShieldCheck size={12} className="shrink-0" />
              <span>บันทึกสิทธิ์</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
