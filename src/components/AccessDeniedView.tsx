/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";

interface AccessDeniedViewProps {
  deniedMenuLabel?: string;
  deniedSubMenuId?: string | null;
  employeeName?: string;
  employeeId?: string;
  department?: string;
  permittedHomeLabel?: string;
  onGoToPermittedHome: () => void;
}

export function AccessDeniedView({
  deniedMenuLabel,
  deniedSubMenuId,
  employeeName,
  employeeId,
  department,
  permittedHomeLabel,
  onGoToPermittedHome,
}: AccessDeniedViewProps) {
  return (
    <section
      data-testid="access-denied-view"
      className="mx-auto my-6 max-w-xl rounded-[6px] border border-[#d5dde4] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#101e36] dark:shadow-none"
    >
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-400">
          <ShieldAlert size={22} />
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold text-[#1d2d3e] dark:text-slate-100">
            ไม่มีสิทธิ์เข้าถึงเมนูนี้
          </h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-[#5b6770] dark:text-slate-300">
            บัญชีของคุณไม่ได้รับอนุญาตให้เข้าถึง{" "}
            <strong className="font-semibold text-[#1d2d3e] dark:text-white">
              {deniedMenuLabel || "เมนูย่อยที่ร้องขอ"}
            </strong>{" "}
            ระบบจึงระงับการแสดงผลและไม่โหลดข้อมูลจากฐานข้อมูลเพื่อประหยัดโควต้าการใช้งาน
          </p>

          <div className="mt-3 rounded-[4px] border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-[11.5px] text-[#475569] dark:border-[#1e3a5f] dark:bg-[#0b1528] dark:text-slate-300 space-y-0.5">
            {employeeName && (
              <div>
                ผู้ใช้งาน:{" "}
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-100">
                  {employeeName}
                </strong>{" "}
                {employeeId && (
                  <span className="font-mono tabular-nums text-[#64748b] dark:text-slate-400">
                    ({employeeId})
                  </span>
                )}
              </div>
            )}
            {department && (
              <div>
                แผนก:{" "}
                <strong className="font-semibold text-[#1d2d3e] dark:text-slate-100">
                  {department}
                </strong>
              </div>
            )}
            {deniedSubMenuId && (
              <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#64748b] dark:text-slate-400">
                <Lock size={11} />
                <span>Restricted Menu ID: {deniedSubMenuId}</span>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="access-denied-back-btn"
              onClick={onGoToPermittedHome}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:border-[#075985] hover:bg-[#075985] cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>กลับไปหน้าแรกที่ได้รับอนุญาต</span>
              {permittedHomeLabel && (
                <span className="opacity-85">({permittedHomeLabel})</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
