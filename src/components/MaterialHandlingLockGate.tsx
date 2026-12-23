/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock, ShieldAlert, X } from "lucide-react";

const MH_UNLOCK_SESSION_KEY = "tmt_wms_mh_access_unlocked_v1";

// SHA-256 and deterministic fallback digests for the Material Handling access code
const EXPECTED_SHA256_HEX =
  "f47c0c1862355a16a3c3c093a9f02cb0f2b46e8bc064ce6be167a7b43be9757e";
const EXPECTED_FALLBACK_HASH = "a35a91cd-fee477d1";

function computeFallbackDigest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = ((h2 << 5) + h2 + c) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}-${h2.toString(16).padStart(8, "0")}`;
}

export async function verifyMaterialHandlingPasscode(rawInput: string): Promise<boolean> {
  const cleaned = rawInput.trim();
  if (!cleaned) return false;

  try {
    if (
      typeof window !== "undefined" &&
      window.crypto?.subtle &&
      typeof TextEncoder !== "undefined"
    ) {
      const encoded = new TextEncoder().encode(cleaned);
      const digestBuf = await window.crypto.subtle.digest("SHA-256", encoded);
      const hex = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return hex === EXPECTED_SHA256_HEX;
    }
  } catch {
    // Fall through to deterministic digest in restricted/non-secure contexts
  }

  return computeFallbackDigest(cleaned) === EXPECTED_FALLBACK_HASH;
}

export function loadMaterialHandlingUnlockedState(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(MH_UNLOCK_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMaterialHandlingUnlockedState(unlocked: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (unlocked) {
      window.sessionStorage.setItem(MH_UNLOCK_SESSION_KEY, "1");
    } else {
      window.sessionStorage.removeItem(MH_UNLOCK_SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

interface MaterialHandlingLockGateProps {
  mode: "modal" | "inline";
  language?: "th" | "en";
  targetLabel?: string;
  onUnlockSuccess: () => void;
  onCancel?: () => void;
}

export function MaterialHandlingLockGate({
  mode,
  language = "th",
  targetLabel,
  onUnlockSuccess,
  onCancel,
}: MaterialHandlingLockGateProps) {
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (mode !== "modal" || !onCancel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, onCancel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifying) return;
    if (!passcode.trim()) {
      setErrorMsg(
        language === "en"
          ? "Please enter the access code."
          : "กรุณากรอกรหัสผ่านก่อนดำเนินการ"
      );
      inputRef.current?.focus();
      return;
    }

    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const ok = await verifyMaterialHandlingPasscode(passcode);
      if (ok) {
        saveMaterialHandlingUnlockedState(true);
        setPasscode("");
        onUnlockSuccess();
      } else {
        setErrorMsg(
          language === "en"
            ? "Invalid access code. Please try again."
            : "รหัสผ่านไม่ถูกต้อง ไม่สามารถเข้าใช้งานเมนูนี้ได้"
        );
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const card = (
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-[400px] overflow-hidden rounded-[6px] border border-[#b9c9d2] bg-white shadow-xl dark:border-[#1e3a5f] dark:bg-[#111e38]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-4 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-amber-50 text-[#c66900] dark:bg-amber-950/60 dark:text-amber-300">
            <Lock size={14} />
          </span>
          <div className="min-w-0">
            <h3 className="!m-0 truncate text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
              {language === "en"
                ? "Material Handling Access Locked"
                : "ล็อกการเข้าใช้งาน — การจัดการขนย้ายวัสดุ"}
            </h3>
            {targetLabel && (
              <p className="!m-0 truncate text-[10.5px] text-[#5b6770] dark:text-slate-400">
                {targetLabel}
              </p>
            )}
          </div>
        </div>

        {mode === "modal" && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label={language === "en" ? "Close" : "ปิดหน้าต่าง"}
            className="inline-flex h-[26px] w-[26px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-[#5b6770] transition-colors hover:bg-white hover:text-[#1d2d3e] dark:text-slate-400 dark:hover:bg-[#152b4f] dark:hover:text-slate-100"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Form Body */}
      <form onSubmit={handleSubmit} className="space-y-3 p-4">
        <div className="rounded-[4px] border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11.5px] leading-relaxed text-[#7c4300] dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
          {language === "en"
            ? "This module is currently restricted prior to go-live. Enter the authorized access code to unlock Material Handling."
            : "เมนูการจัดการขนย้ายวัสดุยังไม่เปิดใช้งานทั่วไป กรุณากรอกรหัสผ่านผู้ได้รับอนุญาตเพื่อปลดล็อกเข้าใช้งาน"}
        </div>

        <div>
          <label
            htmlFor="mh-access-passcode-input"
            className="mb-1 block text-[11.5px] font-semibold text-[#1d2d3e] dark:text-slate-200"
          >
            {language === "en" ? "Access Code" : "รหัสผ่านปลดล็อก"}
          </label>
          <div className="relative">
            <KeyRound
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              ref={inputRef}
              id="mh-access-passcode-input"
              type={showPasscode ? "text" : "password"}
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                language === "en" ? "Enter access code..." : "กรอกรหัสผ่าน..."
              }
              className="h-[34px] w-full rounded-[4px] border border-[#b9c9d2] bg-white pl-8 pr-9 font-mono text-[12.5px] font-semibold text-[#1d2d3e] placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 transition-colors hover:border-[#087eaf] focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:placeholder:text-[#6E86A3] dark:focus:border-[#38bdf8]"
            />
            <button
              type="button"
              onClick={() => setShowPasscode((prev) => !prev)}
              aria-label={showPasscode ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
              className="absolute right-1.5 top-1/2 inline-flex h-[24px] w-[24px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-[3px] text-slate-400 hover:bg-slate-100 hover:text-[#1d2d3e] dark:hover:bg-[#152b4f] dark:hover:text-slate-200"
            >
              {showPasscode ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
          </div>

          {errorMsg && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#bb0000] dark:text-rose-400">
              <ShieldAlert size={13} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#e5eaee] pt-3 dark:border-[#1e3a5f]">
          {mode === "modal" && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-[30px] cursor-pointer items-center justify-center rounded-[4px] border border-[#b9c9d2] bg-white px-3 text-[11.5px] font-semibold text-[#4a5568] transition-colors hover:border-[#087eaf] hover:bg-[#edf7fb] hover:text-[#075985] dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-300 dark:hover:border-[#38bdf8] dark:hover:bg-[#152b4f]"
            >
              {language === "en" ? "Cancel" : "ยกเลิก"}
            </button>
          )}
          <button
            type="submit"
            disabled={isVerifying}
            className="inline-flex h-[30px] cursor-pointer items-center justify-center gap-1.5 rounded-[4px] border border-[#087eaf] bg-[#087eaf] px-3.5 text-[11.5px] font-semibold text-white transition-colors hover:border-[#075985] hover:bg-[#075985] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Lock size={12} />
            <span>
              {isVerifying
                ? language === "en"
                  ? "Verifying..."
                  : "กำลังตรวจสอบ..."
                : language === "en"
                ? "Unlock"
                : "ปลดล็อกเข้าใช้งาน"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );

  if (mode === "modal") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          language === "en"
            ? "Material Handling Access Verification"
            : "ยืนยันรหัสผ่านการจัดการขนย้ายวัสดุ"
        }
        onClick={onCancel}
        className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-[1.5px]"
      >
        {card}
      </div>
    );
  }

  return (
    <div className="flex min-h-[380px] items-center justify-center p-4">{card}</div>
  );
}
