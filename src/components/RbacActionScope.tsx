/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from "react";
import { Eye, Lock } from "lucide-react";
import { useMenuPermission } from "../hooks/useMenuPermission";
import { getRbacMenuMeta } from "../utils/rbacRegistry";

interface RbacActionScopeProps {
  subMenuId: string | null;
  isFullHeight?: boolean;
  children: React.ReactNode;
}

const EXPORT_BUTTON_RE =
  /export|excel|ส่งออก|ดาวน์โหลด|download|พิมพ์|print|pdf|csv/i;

const APPROVE_BUTTON_RE =
  /อนุมัติ|approve|ลบทั้งหมด|ลบข้อมูล|ลบรายการ|ลบทิ้ง|delete|remove|รีเซ็ต|reset|ล้างข้อมูล|ล้างรายการ|ล้างทั้งหมด|clear all|deactivate|ยืนยันขั้นสุดท้าย|ยืนยันจ่าย|final confirm/i;

const OPERATE_BUTTON_RE =
  /บันทึก|save|เพิ่ม|add|สร้าง|create|แก้ไข|edit|รับเข้า|จ่ายออก|จ่ายเครื่อง|ย้าย|relocate|สแกน|scan|ยืนยัน|confirm|submit|อัปเดต|update|ส่ง|send|upload|อัปโหลด|import|นำเข้า|assign|มอบหมาย|เช็คชื่อ|start|complete|คืนคลัง|return|เลือก batch|ปลดล็อก|เปลี่ยนกะ|เพิ่มรายการ|ลงทะเบียน|register/i;

const ALWAYS_SAFE_NAV_RE =
  /ขยาย|ย่อ|expand|collapse|ค้นหา|search|กรอง|filter|รีเฟรช|refresh|โหลดใหม่|reload|ปิด|close|ยกเลิก|cancel|ดู|view|รายละเอียด|detail|ก่อนหน้า|ถัดไป|prev|next|ทั้งหมด|all|กลับ|back|เปิด|open|ซ่อน|hide|แสดง|show/i;

function getControlLabel(el: HTMLElement): string {
  return `${el.textContent || ""} ${el.getAttribute("title") || ""} ${el.getAttribute("aria-label") || ""}`
    .replace(/\s+/g, " ")
    .trim();
}

function classifyRestrictedAction(
  el: HTMLElement,
  flags: { canOperate: boolean; canApprove: boolean; canExport: boolean }
): "export" | "approve" | "operate" | null {
  // Explicitly marked safe navigation / UI tabs are never blocked
  if (
    el.getAttribute("role") === "tab" ||
    el.getAttribute("data-rbac-allow") === "true" ||
    el.closest('[data-rbac-allow="true"]') ||
    el.closest('[role="tablist"]')
  ) {
    return null;
  }

  const explicitAction = el.getAttribute("data-rbac-action");
  if (explicitAction === "export" && !flags.canExport) return "export";
  if (explicitAction === "approve" && !flags.canApprove) return "approve";
  if (explicitAction === "operate" && !flags.canOperate) return "operate";

  const label = getControlLabel(el);
  if (!label) return null;

  if (!flags.canExport && EXPORT_BUTTON_RE.test(label)) {
    return "export";
  }

  if (!flags.canApprove && APPROVE_BUTTON_RE.test(label)) {
    // Allow plain "ลบตัวกรอง / clear filter"
    if (/ตัวกรอง|filter|ค้นหา|search/i.test(label)) return null;
    return "approve";
  }

  if (!flags.canOperate) {
    if (el.getAttribute("type") === "submit") {
      return "operate";
    }
    // Strip read-only status summary phrases (e.g., "Office ยืนยัน 19/19 ใบ", "ยืนยันแล้ว (5)")
    const sanitizedLabel = label
      .replace(/office\s*ยืนยัน\s*\d+\/\d+\s*ใบ/gi, "")
      .replace(/ยืนยันแล้ว\s*\(\d+\)/gi, "")
      .replace(/\bยืนยัน\s+\d+\b/gi, "")
      .trim();
    if (!sanitizedLabel) {
      return null;
    }
    if (ALWAYS_SAFE_NAV_RE.test(sanitizedLabel) && !OPERATE_BUTTON_RE.test(sanitizedLabel)) {
      return null;
    }
    if (OPERATE_BUTTON_RE.test(sanitizedLabel)) {
      return "operate";
    }
  }

  return null;
}

const RESTRICTED_TOOLTIP: Record<"export" | "approve" | "operate", string> = {
  export: "ไม่มีสิทธิ์ส่งออกข้อมูล (Export)",
  approve: "ไม่มีสิทธิ์อนุมัติ / ลบ / รีเซ็ตข้อมูล (Approve)",
  operate: "ไม่มีสิทธิ์บันทึก / แก้ไขข้อมูล (Operate — โหมดดูข้อมูลเท่านั้น)",
};

/**
 * Wraps an active WMS module screen and enforces 4-level RBAC actions
 * (view / operate / approve / export) with zero overhead when all actions are granted.
 */
export function RbacActionScope({
  subMenuId,
  isFullHeight = false,
  children,
}: RbacActionScopeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const perm = useMenuPermission(subMenuId || "");
  const menuMeta = subMenuId ? getRbacMenuMeta(subMenuId) : undefined;

  // Check if any supported action on this menu is restricted
  const supportedActions = menuMeta?.actions ?? ["view", "operate", "approve", "export"];
  const missingOperate = supportedActions.includes("operate") && !perm.canOperate;
  const missingApprove = supportedActions.includes("approve") && !perm.canApprove;
  const missingExport = supportedActions.includes("export") && !perm.canExport;
  const hasAnyRestriction =
    Boolean(subMenuId) &&
    perm.canView &&
    (missingOperate || missingApprove || missingExport);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !hasAnyRestriction) return;

    const flags = {
      canOperate: !missingOperate,
      canApprove: !missingApprove,
      canExport: !missingExport,
    };

    const applyGuardToDom = () => {
      const buttons = root.querySelectorAll<HTMLButtonElement>("button");
      buttons.forEach((btn) => {
        if (btn.closest('[data-rbac-banner="true"]')) return;
        const blocked = classifyRestrictedAction(btn, flags);
        if (blocked) {
          if (!btn.dataset.rbacBlocked) {
            btn.dataset.rbacBlocked = blocked;
            btn.dataset.rbacPrevDisabled = btn.disabled ? "1" : "0";
            btn.dataset.rbacPrevTitle = btn.title || "";
          }
          btn.disabled = true;
          btn.setAttribute("aria-disabled", "true");
          btn.title = RESTRICTED_TOOLTIP[blocked];
          btn.classList.add("opacity-45", "cursor-not-allowed");
        } else if (btn.dataset.rbacBlocked) {
          if (btn.dataset.rbacPrevDisabled === "0") {
            btn.disabled = false;
          }
          btn.removeAttribute("aria-disabled");
          btn.title = btn.dataset.rbacPrevTitle || "";
          btn.classList.remove("opacity-45", "cursor-not-allowed");
          delete btn.dataset.rbacBlocked;
          delete btn.dataset.rbacPrevDisabled;
          delete btn.dataset.rbacPrevTitle;
        }
      });
    };

    applyGuardToDom();

    const observer = new MutationObserver(() => {
      applyGuardToDom();
    });
    observer.observe(root, { childList: true, subtree: true });

    const handleCaptureClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest("button") as HTMLButtonElement | null;
      if (!btn || btn.closest('[data-rbac-banner="true"]')) return;
      const blocked = classifyRestrictedAction(btn, flags);
      if (blocked) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleCaptureSubmit = (e: SubmitEvent) => {
      if (!flags.canOperate) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    root.addEventListener("click", handleCaptureClick, true);
    root.addEventListener("submit", handleCaptureSubmit, true);

    return () => {
      observer.disconnect();
      root.removeEventListener("click", handleCaptureClick, true);
      root.removeEventListener("submit", handleCaptureSubmit, true);
    };
  }, [hasAnyRestriction, missingOperate, missingApprove, missingExport]);

  if (!hasAnyRestriction) {
    return <>{children}</>;
  }

  const allowedLabels: string[] = [];
  if (perm.canView) allowedLabels.push("View");
  if (!missingOperate && supportedActions.includes("operate")) allowedLabels.push("Operate");
  if (!missingApprove && supportedActions.includes("approve")) allowedLabels.push("Approve");
  if (!missingExport && supportedActions.includes("export")) allowedLabels.push("Export");

  const blockedLabels: string[] = [];
  if (missingOperate) blockedLabels.push("Operate");
  if (missingApprove) blockedLabels.push("Approve");
  if (missingExport) blockedLabels.push("Export");

  return (
    <div
      ref={containerRef}
      className={
        isFullHeight
          ? "flex-1 min-h-0 flex flex-col gap-2 overflow-hidden"
          : "space-y-2"
      }
    >
      <div
        data-rbac-banner="true"
        data-testid="rbac-action-banner"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3 py-1.5 text-[11.5px] ${
          perm.isReadOnly
            ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
            : "border-[#cbd5e1] bg-[#f8fafc] text-[#334155] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {perm.isReadOnly ? (
            <Eye size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <Lock size={13} className="shrink-0 text-[#087eaf] dark:text-[#38bdf8]" />
          )}
          <span className="font-semibold">
            {perm.isReadOnly
              ? "โหมดดูข้อมูลอย่างเดียว (View Only)"
              : "สิทธิ์การใช้งานในเมนูนี้:"}
          </span>
          <span className="font-mono text-[11px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
            {allowedLabels.join(" · ")}
          </span>
        </div>

        <div className="text-[11px] text-[#64748b] dark:text-slate-400">
          ปิดสิทธิ์:{" "}
          <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
            {blockedLabels.join(", ")}
          </span>
        </div>
      </div>

      {children}
    </div>
  );
}
