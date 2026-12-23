/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { AlertTriangle, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { pruneStaleLocalStorageCaches } from "../utils/asyncStorageCache";
import {
  BoundaryErrorKind,
  classifyBoundaryError,
  extractErrorMessage,
  isStorageQuotaError,
} from "../utils/lazyWithRetry";

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  compact?: boolean;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorKind: BoundaryErrorKind;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
      errorKind: "runtime",
    };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    const errorMessage = extractErrorMessage(error) || "เกิดข้อผิดพลาดในการแสดงผลหน้าจอ";
    return {
      hasError: true,
      errorMessage,
      errorKind: classifyBoundaryError(error),
    };
  }

  componentDidCatch(error: Error): void {
    // Only auto-prune expendable caches on genuine storage quota / Firestore assertion errors.
    // Never prune caches on dynamic module/network errors; protected drafts are always preserved.
    if (isStorageQuotaError(error)) {
      pruneStaleLocalStorageCaches({
        removeOrphanFirestoreKeys: true,
        aggressive: true,
      });
    }
    console.error("UI ErrorBoundary caught error:", error);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: "", errorKind: "runtime" });
  };

  private handleSafeReload = (): void => {
    window.location.reload();
  };

  private handleCleanCacheAndReload = (): void => {
    pruneStaleLocalStorageCaches({
      removeOrphanFirestoreKeys: true,
      aggressive: true,
    });
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { compact } = this.props;
    const { errorKind, errorMessage } = this.state;
    const isChunkLoad = errorKind === "chunk_load";
    const isStorageQuota = errorKind === "storage_quota";

    const heading = isChunkLoad
      ? "ไม่สามารถโหลดหน้านี้ได้ชั่วคราว"
      : isStorageQuota
      ? "พื้นที่แคชชั่วคราวในเบราว์เซอร์เต็ม"
      : "ไม่สามารถแสดงผลหน้านี้ได้ชั่วคราว";

    const description = isChunkLoad
      ? "สัญญาณอินเทอร์เน็ตขัดข้องหรือระบบเพิ่งอัปเดตไฟล์หน้าจอใหม่ ข้อมูลที่บันทึกแล้วและรายการที่กำลังสแกนค้างไว้ยังปลอดภัย ไม่ถูกลบ กรุณากดรีเฟรชเพื่อโหลดหน้าใหม่"
      : isStorageQuota
      ? "พื้นที่แคชอ่านข้อมูลในเบราว์เซอร์เต็ม คุณสามารถล้างเฉพาะแคชชั่วคราวเพื่อให้กลับมาใช้งานต่อได้ โดยไม่ลบข้อมูลบนคลาวด์และรายการที่กำลังสแกนค้างไว้"
      : "พบข้อผิดพลาดระหว่างแสดงผลหน้าจอ ข้อมูลบนระบบคลาวด์และรายการที่กำลังทำค้างไว้ยังถูกเก็บไว้อย่างปลอดภัย";

    return (
      <div
        data-testid="app-error-boundary"
        data-error-kind={errorKind}
        className={
          compact
            ? "rounded-[6px] border border-[#d9e0e5] bg-white p-6 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38]"
            : "flex min-h-screen items-center justify-center bg-[#f4f7fa] p-6 dark:bg-[#081224]"
        }
      >
        <div className="mx-auto max-w-[490px] rounded-[6px] border border-[#d9e0e5] bg-white p-5 text-left shadow-sm dark:border-[#1e3a5f] dark:bg-[#111e38]">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-amber-50 text-[#c66900] dark:bg-amber-950/50 dark:text-amber-300">
              <AlertTriangle size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[14px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {heading}
              </h2>
              <p className="mt-1 text-[12px] leading-relaxed text-[#5b6770] dark:text-slate-300">
                {description}
              </p>

              <div className="mt-2.5 flex items-center gap-1.5 rounded-[4px] border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
                <ShieldCheck size={14} className="shrink-0" />
                <span>ระบบปกป้องรายการที่สแกนค้างไว้ (Draft) และข้อมูลค้างส่งให้อัตโนมัติ</span>
              </div>

              {errorMessage && (
                <div className="mt-2.5 max-h-[76px] overflow-auto rounded-[4px] border border-[#e5eaee] bg-[#f7f9fb] px-2.5 py-1.5 font-mono text-[10.5px] text-[#5b6770] dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-400">
                  {errorMessage.slice(0, 320)}
                </div>
              )}

              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                {isChunkLoad ? (
                  <>
                    <button
                      type="button"
                      data-testid="error-boundary-reload-btn"
                      onClick={this.handleSafeReload}
                      className="inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#075985]"
                    >
                      <RefreshCw size={12} />
                      <span>รีเฟรชเพื่อโหลดหน้าใหม่ (ไม่ลบข้อมูล)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="error-boundary-retry-btn"
                      onClick={this.handleRetry}
                      className="inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-3 text-[11.5px] font-semibold text-[#1d2d3e] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]"
                    >
                      <RotateCcw size={12} />
                      <span>ลองโหลดใหม่อีกครั้ง</span>
                    </button>
                  </>
                ) : isStorageQuota ? (
                  <>
                    <button
                      type="button"
                      data-testid="error-boundary-retry-btn"
                      onClick={this.handleRetry}
                      className="inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#075985]"
                    >
                      <RotateCcw size={12} />
                      <span>ลองโหลดใหม่</span>
                    </button>
                    <button
                      type="button"
                      data-testid="error-boundary-clear-cache-btn"
                      onClick={this.handleCleanCacheAndReload}
                      className="inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-3 text-[11.5px] font-semibold text-[#1d2d3e] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]"
                    >
                      <Trash2 size={12} />
                      <span>ล้างแคชชั่วคราวและรีเฟรช</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="error-boundary-retry-btn"
                      onClick={this.handleRetry}
                      className="inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-3 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#075985]"
                    >
                      <RotateCcw size={12} />
                      <span>ลองโหลดใหม่</span>
                    </button>
                    <button
                      type="button"
                      data-testid="error-boundary-reload-btn"
                      onClick={this.handleSafeReload}
                      className="inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-white px-3 text-[11.5px] font-semibold text-[#1d2d3e] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]"
                    >
                      <RefreshCw size={12} />
                      <span>รีเฟรชหน้าจอ (ไม่ลบข้อมูล)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="error-boundary-clear-cache-btn"
                      onClick={this.handleCleanCacheAndReload}
                      className="inline-flex h-[30px] cursor-pointer items-center gap-1 rounded-[4px] border border-transparent px-2 text-[11px] font-medium text-[#5b6770] transition-colors hover:border-[#d9e0e5] hover:bg-[#f7f9fb] hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:border-[#1e3a5f] dark:hover:bg-[#0d1b33] dark:hover:text-slate-200"
                    >
                      <Trash2 size={11} />
                      <span>ล้างแคชชั่วคราวและรีเฟรช</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
