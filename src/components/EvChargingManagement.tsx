/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  LayoutDashboard,
  Smartphone,
  X,
  Zap,
} from "lucide-react";
import { Employee, Vehicle } from "../types/officer";
import { useAuth } from "../contexts/AuthContext";
import { useLanguage } from "../contexts/LanguageContext";
import {
  MhDailyDutyRecord,
  MhPreStartInspectionRecord,
  fetchMhDailyDutiesOnce,
  fetchMhPreStartInspectionsOnce,
  loadCachedMhDailyDuties,
  loadCachedMhPreStartInspections,
} from "../services/forkliftDataService";
import {
  DEFAULT_EV_CHARGER_BAYS,
  EvChargerBayConfig,
  EvChargingSessionRecord,
  EvChargingSessionStatus,
  StartEvChargingInput,
  createEvChargerBay,
  deleteEvChargerBay,
  deleteEvChargingSessionBySupervisor,
  fetchEvChargingSessionsOnce,
  loadCachedEvChargingSessions,
  saveEvChargerBayStatus,
  startEvChargingSession,
  stopEvChargingSession,
  subscribeToActiveEvChargingSessions,
  subscribeToEvChargerBays,
  updateEvChargingSessionBySupervisor,
} from "../services/evChargingService";
import {
  formatBayRangeLabel,
  getLocalDateYmd,
  resolveLatestVehicleMeters,
} from "../utils/evChargingCalculations";
import { EvChargingOperatorView } from "./EvChargingOperatorView";
import { EvChargingSupervisorView } from "./EvChargingSupervisorView";
import {
  AddChargerBayModal,
  BayMaintenanceModal,
  EditSessionModal,
  ForceStopSessionModal,
} from "./EvChargingModals";

interface EvChargingManagementProps {
  vehicles: Vehicle[];
  employees: Employee[];
}

export const EvChargingManagement: React.FC<EvChargingManagementProps> = ({
  vehicles,
  employees,
}) => {
  const { currentUser } = useAuth();
  const { language } = useLanguage();
  const isEn = language === "en";

  // Supervisor+ role check consistent with PreStartInspection & MaterialHandling
  const isSupervisor = useMemo(() => {
    if (!currentUser) return false;
    if (
      currentUser.role === "Supervisor" ||
      currentUser.role === "Assistant Manager" ||
      currentUser.role === "Manager" ||
      currentUser.role === "Sr.Warehouse Officer"
    ) {
      return true;
    }
    if (currentUser.allowedSections?.includes("admin_hr")) return true;
    const pos = String(currentUser.jobPosition || "").toLowerCase();
    return (
      pos.includes("supervisor") ||
      pos.includes("manager") ||
      pos.includes("หัวหน้า") ||
      pos.includes("ผู้จัดการ")
    );
  }, [currentUser]);

  const currentUserName = useMemo(
    () => currentUser?.employeeName || "",
    [currentUser]
  );
  const currentUserEmployeeId = useMemo(
    () => currentUser?.employeeId || "",
    [currentUser]
  );

  // View Mode: Operators only see Operator View; Supervisors can toggle freely
  const [viewMode, setViewMode] = useState<"operator" | "supervisor">(() =>
    isSupervisor ? "supervisor" : "operator"
  );

  useEffect(() => {
    if (!isSupervisor && viewMode === "supervisor") {
      setViewMode("operator");
    }
  }, [isSupervisor, viewMode]);

  // Core state
  const [bays, setBays] = useState<EvChargerBayConfig[]>(DEFAULT_EV_CHARGER_BAYS);
  const [activeSessions, setActiveSessions] = useState<EvChargingSessionRecord[]>([]);
  const [historySessions, setHistorySessions] = useState<EvChargingSessionRecord[]>(() =>
    loadCachedEvChargingSessions()
  );
  const [todayDuties, setTodayDuties] = useState<MhDailyDutyRecord[]>(() => {
    const today = getLocalDateYmd();
    return loadCachedMhDailyDuties().filter((d) => d.workingDate === today);
  });
  const [preStartRecords, setPreStartRecords] = useState<MhPreStartInspectionRecord[]>(() =>
    loadCachedMhPreStartInspections()
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Supervisor modal states
  const [isAddBayModalOpen, setIsAddBayModalOpen] = useState(false);
  const [bayModalTarget, setBayModalTarget] = useState<EvChargerBayConfig | null>(null);
  const [forceStopTarget, setForceStopTarget] = useState<EvChargingSessionRecord | null>(null);
  const [editTarget, setEditTarget] = useState<EvChargingSessionRecord | null>(null);

  const showToast = useCallback((type: "success" | "error", message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Live tick timer: 1s only while at least one active session is still < 100%; 15s once all are frozen/idle
  const hasUnfinishedCharging = useMemo(
    () => activeSessions.some((s) => nowMs < s.estimatedFullTimeMs),
    [activeSessions, nowMs]
  );

  useEffect(() => {
    const intervalMs = hasUnfinishedCharging ? 1000 : 15000;
    const id = setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [hasUnfinishedCharging]);

  // Subscribe to real-time 5 charger bays & active charging sessions (<= 10 docs total)
  useEffect(() => {
    const unsubBays = subscribeToEvChargerBays(setBays);
    const unsubActive = subscribeToActiveEvChargingSessions((liveActive) => {
      setActiveSessions(liveActive);
      // Sync live active sessions into merged history state immediately
      setHistorySessions((prev) => {
        const liveMap = new Map(liveActive.map((s) => [s.id, s]));
        const withoutActiveOrUpdated = prev.filter((s) => !liveMap.has(s.id));
        return [...liveActive, ...withoutActiveOrUpdated].sort(
          (a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0)
        );
      });
    });

    return () => {
      unsubBays();
      unsubActive();
    };
  }, []);

  // Load EV session history, today's manpower planning duties, and recent Pre-Start meters
  const loadSupportingData = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      const today = getLocalDateYmd();
      const ninetyDaysAgo = new Date(Date.now() - 90 * 86400000);
      const startDate90 = getLocalDateYmd(ninetyDaysAgo);

      const [sessionsRes, dutiesRes, preStartRes] = await Promise.all([
        fetchEvChargingSessionsOnce({ forceRefresh, maxDocs: 800 }),
        fetchMhDailyDutiesOnce({ startDate: today, endDate: today, forceRefresh: false }),
        fetchMhPreStartInspectionsOnce({ startDate: startDate90, endDate: today, forceRefresh: false }),
      ]);

      setHistorySessions(sessionsRes);
      setTodayDuties(dutiesRes.filter((d) => d.workingDate === today));
      setPreStartRecords(preStartRes);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSupportingData(false);
  }, [loadSupportingData]);

  // Merge activeSessions + historySessions cleanly (active snapshot takes precedence for charging docs)
  const allMergedSessions = useMemo(() => {
    const map = new Map<string, EvChargingSessionRecord>();
    historySessions.forEach((s) => map.set(s.id, s));
    activeSessions.forEach((s) => map.set(s.id, s));
    return Array.from(map.values()).sort((a, b) => (b.startTimeMs || 0) - (a.startTimeMs || 0));
  }, [historySessions, activeSessions]);

  // Latest KM & Hour Meter snapshot per vehicle across EV Charging + Pre-Start inspections
  const latestMeters = useMemo(
    () => resolveLatestVehicleMeters(allMergedSessions, preStartRecords),
    [allMergedSessions, preStartRecords]
  );

  // Handlers
  const handleStartCharging = useCallback(
    async (input: StartEvChargingInput): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        const created = await startEvChargingSession(input);
        setHistorySessions((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
        showToast(
          "success",
          isEn
            ? `Started charging ${created.vehicleId} at ${created.chargerId} (${created.tariffRatePerKwh.toFixed(4)} ฿/kWh)`
            : `เริ่มชาร์จรถ ${created.vehicleId} ที่ตู้ ${created.chargerId} เรียบร้อยแล้ว (${created.tariffRatePerKwh.toFixed(4)} บาท/หน่วย)`
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Failed to start charging: ${msg}` : `ไม่สามารถเริ่มชาร์จได้: ${msg}`);
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [isEn, showToast]
  );

  const handleOperatorStopCharging = useCallback(
    async (session: EvChargingSessionRecord): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        const updated = await stopEvChargingSession(session, {
          stoppedBy: currentUserName || session.driverName,
          stopMethod: "operator",
        });
        setHistorySessions((prev) => [updated, ...prev.filter((r) => r.id !== updated.id)]);
        setActiveSessions((prev) => prev.filter((r) => r.id !== updated.id));
        showToast(
          "success",
          isEn
            ? `Stopped ${updated.chargerId} (${updated.vehicleId}): ${(updated.energyKwh ?? 0).toFixed(2)} kWh · ฿${(updated.netCostThb ?? 0).toFixed(2)}`
            : `หยุดชาร์จ ${updated.chargerId} (${updated.vehicleId}) สำเร็จ: ${(updated.energyKwh ?? 0).toFixed(2)} kWh · ฿${(updated.netCostThb ?? 0).toFixed(2)}`
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Failed to stop charging: ${msg}` : `ไม่สามารถหยุดชาร์จได้: ${msg}`);
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [currentUserName, isEn, showToast]
  );

  const handleSupervisorForceStop = useCallback(
    async (note: string) => {
      if (!forceStopTarget) return;
      setIsSubmitting(true);
      try {
        const updated = await stopEvChargingSession(forceStopTarget, {
          stoppedBy: currentUserName || "Supervisor",
          stopMethod: "supervisor_force",
          notes: note || undefined,
        });
        setHistorySessions((prev) => [updated, ...prev.filter((r) => r.id !== updated.id)]);
        setActiveSessions((prev) => prev.filter((r) => r.id !== updated.id));
        setForceStopTarget(null);
        showToast(
          "success",
          isEn
            ? `Force-stopped ${updated.chargerId} (${updated.vehicleId}) · ${(updated.energyKwh ?? 0).toFixed(2)} kWh`
            : `สั่งหยุดชาร์จแทน ${updated.chargerId} (${updated.vehicleId}) สำเร็จ · ${(updated.energyKwh ?? 0).toFixed(2)} kWh`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Force-stop failed: ${msg}` : `สั่งหยุดชาร์จไม่สำเร็จ: ${msg}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [forceStopTarget, currentUserName, isEn, showToast]
  );

  const handleCreateBay = useCallback(
    async (payload: { bayCode: string; label: string; powerKw: number }) => {
      setIsSubmitting(true);
      try {
        const created = await createEvChargerBay({
          bayCode: payload.bayCode,
          label: payload.label,
          powerKw: payload.powerKw,
          updatedBy: currentUserName || "Supervisor",
        });
        setIsAddBayModalOpen(false);
        showToast(
          "success",
          isEn
            ? `Added new charger bay ${created.bayCode} (${created.powerKw} kW)`
            : `เพิ่มตู้ชาร์จ ${created.bayCode} (${created.powerKw} kW) เรียบร้อยแล้ว`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Failed to add charger bay: ${msg}` : `เพิ่มตู้ชาร์จไม่สำเร็จ: ${msg}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [currentUserName, isEn, showToast]
  );

  const handleSaveBayStatus = useCallback(
    async (payload: {
      bayStatus: "available" | "maintenance";
      label: string;
      powerKw: number;
      maintenanceNote: string;
    }) => {
      if (!bayModalTarget) return;
      setIsSubmitting(true);
      try {
        await saveEvChargerBayStatus({
          bayCode: bayModalTarget.bayCode,
          bayStatus: payload.bayStatus,
          label: payload.label,
          powerKw: payload.powerKw,
          maintenanceNote: payload.maintenanceNote,
          updatedBy: currentUserName || "Supervisor",
        });
        setBayModalTarget(null);
        showToast(
          "success",
          isEn
            ? `Updated ${bayModalTarget.bayCode} (${payload.powerKw} kW · ${
                payload.bayStatus === "maintenance" ? "Maintenance" : "Available"
              })`
            : `อัปเดตตู้ชาร์จ ${bayModalTarget.bayCode} (${payload.powerKw} kW · ${
                payload.bayStatus === "maintenance" ? "ชำรุด/ซ่อมบำรุง" : "พร้อมใช้งาน"
              }) แล้ว`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Failed to update bay: ${msg}` : `อัปเดตสถานะตู้ไม่สำเร็จ: ${msg}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [bayModalTarget, currentUserName, isEn, showToast]
  );

  const handleDeleteBay = useCallback(
    async (bayCode: string) => {
      if (activeSessions.some((s) => s.chargerId === bayCode)) {
        showToast(
          "error",
          isEn
            ? `Cannot delete ${bayCode} while a vehicle is actively charging.`
            : `ไม่สามารถลบตู้ ${bayCode} ได้ขณะมีรถกำลังชาร์จอยู่`
        );
        return;
      }
      setIsSubmitting(true);
      try {
        await deleteEvChargerBay(bayCode);
        setBayModalTarget(null);
        showToast(
          "success",
          isEn ? `Deleted charger bay ${bayCode}` : `ลบตู้ชาร์จ ${bayCode} ออกจากระบบแล้ว`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Failed to delete bay: ${msg}` : `ลบตู้ชาร์จไม่สำเร็จ: ${msg}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeSessions, isEn, showToast]
  );

  const handleSaveEditedSession = useCallback(
    async (patch: {
      startOdometerKm: number;
      startHourMeter: number;
      startBatteryPct: number;
      endBatteryPct?: number;
      status: EvChargingSessionStatus;
      notes: string;
      overrideReason: string;
    }) => {
      if (!editTarget) return;
      setIsSubmitting(true);
      try {
        const updated = await updateEvChargingSessionBySupervisor(editTarget, {
          ...patch,
          supervisorName: currentUserName || "Supervisor",
        });
        setHistorySessions((prev) => [updated, ...prev.filter((r) => r.id !== updated.id)]);
        if (updated.status !== "charging") {
          setActiveSessions((prev) => prev.filter((r) => r.id !== updated.id));
        }
        setEditTarget(null);
        showToast(
          "success",
          isEn
            ? `Updated session ${updated.sessionCode}`
            : `บันทึกการแก้ไขรอบชาร์จ ${updated.sessionCode} เรียบร้อยแล้ว`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Failed to update session: ${msg}` : `แก้ไขรายการไม่สำเร็จ: ${msg}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [editTarget, currentUserName, isEn, showToast]
  );

  const handleDeleteSession = useCallback(
    async (session: EvChargingSessionRecord) => {
      setIsSubmitting(true);
      try {
        await deleteEvChargingSessionBySupervisor(session.id);
        setHistorySessions((prev) => prev.filter((r) => r.id !== session.id));
        setActiveSessions((prev) => prev.filter((r) => r.id !== session.id));
        showToast(
          "success",
          isEn ? `Deleted session ${session.sessionCode}` : `ลบรายการ ${session.sessionCode} เรียบร้อยแล้ว`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast("error", isEn ? `Delete failed: ${msg}` : `ลบรายการไม่สำเร็จ: ${msg}`);
      } finally {
        setIsSubmitting(false);
      }
    },
    [isEn, showToast]
  );

  const bayRangeLabel = useMemo(
    () => formatBayRangeLabel(bays.map((b) => b.bayCode), isEn),
    [bays, isEn]
  );

  const powerSummaryLabel = useMemo(() => {
    const kws = Array.from(new Set(bays.map((b) => b.powerKw).filter((n) => Number.isFinite(n)))).sort(
      (a, b) => a - b
    );
    if (kws.length === 0) return "16 kW";
    if (kws.length === 1) return `${kws[0]} kW`;
    return `${kws[0]}–${kws[kws.length - 1]} kW`;
  }, [bays]);

  return (
    <div className="space-y-3.5">
      {/* Compact Module Toolbar & Role Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[6px] border border-[#d9e0e5] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] bg-[#edf7fb] text-[#087eaf] dark:bg-[#0f294a] dark:text-[#38bdf8]">
            <Zap className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-[14px] font-bold text-[#1d2d3e] dark:text-slate-100">
              {isEn
                ? `EV Charging Management (${bayRangeLabel} · ${bays.length} Bays)`
                : `ระบบชาร์จไฟรถไฟฟ้า (EV Charging · ${bayRangeLabel} · ${bays.length} ตู้)`}
            </h2>
            <div className="truncate text-[11.5px] text-[#5b6770] dark:text-slate-400">
              {isEn
                ? `${powerSummaryLabel} · TOU Peak/Off-Peak/Normal · Auto-synced to Vehicle Performance & Moving Cost (฿/Ton)`
                : `ตู้ชาร์จ ${powerSummaryLabel} · คิดค่าไฟตามช่วงเวลา Peak/Off-Peak/Normal · เชื่อมประสิทธิภาพรถและรายงานบาท/ตันอัตโนมัติ`}
            </div>
          </div>
        </div>

        {/* Supervisor+ gets a clean segmented view switcher; Operators see clean context text */}
        {isSupervisor ? (
          <div className="inline-flex h-[32px] items-stretch overflow-hidden rounded-[4px] border border-[#b9c9d2] divide-x divide-[#b9c9d2] dark:border-[#1e3a5f] dark:divide-[#1e3a5f]">
            <button
              type="button"
              onClick={() => setViewMode("operator")}
              className={`inline-flex items-center gap-1.5 px-3 !text-[12px] font-semibold !leading-none whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === "operator"
                  ? "bg-[#087eaf] text-white"
                  : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              {isEn ? "Operator Field" : "หน้าพนักงานหน้างาน"}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("supervisor")}
              className={`inline-flex items-center gap-1.5 px-3 !text-[12px] font-semibold !leading-none whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === "supervisor"
                  ? "bg-[#087eaf] text-white"
                  : "bg-white text-[#1d2d3e] hover:bg-[#edf7fb] dark:bg-[#0c1930] dark:text-slate-200 dark:hover:bg-[#152b4f]"
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              {isEn ? "Supervisor Dashboard" : "ศูนย์ควบคุมหัวหน้างาน"}
            </button>
          </div>
        ) : (
          <div className="text-[11.5px] font-semibold text-[#5b6770] dark:text-slate-300">
            {isEn ? "Operator Mode" : "โหมดพนักงานหน้างาน"} · {currentUserName || "Driver"}
          </div>
        )}
      </div>

      {/* Inline Toast Feedback */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-2 rounded-[5px] border px-3.5 py-2 text-[12px] font-semibold ${
            toast.type === "success"
              ? "border-[#b7e4c7] bg-[#f0fdf4] text-[#107e3e] dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-300"
              : "border-[#f5c2c7] bg-[#fff5f5] text-[#bb0000] dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-300"
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="inline-flex h-[24px] w-[24px] items-center justify-center rounded hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active View */}
      {viewMode === "operator" || !isSupervisor ? (
        <EvChargingOperatorView
          vehicles={vehicles}
          employees={employees}
          todayDuties={todayDuties}
          bays={bays}
          activeSessions={activeSessions}
          recentSessions={allMergedSessions}
          latestMeters={latestMeters}
          nowMs={nowMs}
          isEn={isEn}
          isSupervisor={isSupervisor}
          currentUserName={currentUserName}
          currentUserEmployeeId={currentUserEmployeeId}
          isSubmitting={isSubmitting}
          onStartCharging={handleStartCharging}
          onStopCharging={handleOperatorStopCharging}
          onOpenAddBayModal={isSupervisor ? () => setIsAddBayModalOpen(true) : undefined}
        />
      ) : (
        <EvChargingSupervisorView
          vehicles={vehicles}
          bays={bays}
          activeSessions={activeSessions}
          allSessions={allMergedSessions}
          nowMs={nowMs}
          isEn={isEn}
          isLoading={isLoading}
          onRefresh={() => loadSupportingData(true)}
          onOpenAddBayModal={() => setIsAddBayModalOpen(true)}
          onOpenBayModal={(bay) => setBayModalTarget(bay)}
          onOpenForceStopModal={(session) => setForceStopTarget(session)}
          onOpenEditModal={(session) => setEditTarget(session)}
          onDeleteSession={handleDeleteSession}
        />
      )}

      {/* Supervisor Modals */}
      {isAddBayModalOpen && (
        <AddChargerBayModal
          existingBayCodes={bays.map((b) => b.bayCode)}
          isEn={isEn}
          isSaving={isSubmitting}
          onClose={() => setIsAddBayModalOpen(false)}
          onConfirm={handleCreateBay}
        />
      )}

      {bayModalTarget && (
        <BayMaintenanceModal
          bay={bayModalTarget}
          isActiveCharging={activeSessions.some((s) => s.chargerId === bayModalTarget.bayCode)}
          isEn={isEn}
          isSaving={isSubmitting}
          onClose={() => setBayModalTarget(null)}
          onConfirm={handleSaveBayStatus}
          onDeleteBay={handleDeleteBay}
        />
      )}

      {forceStopTarget && (
        <ForceStopSessionModal
          session={forceStopTarget}
          nowMs={nowMs}
          isEn={isEn}
          isSaving={isSubmitting}
          onClose={() => setForceStopTarget(null)}
          onConfirm={handleSupervisorForceStop}
        />
      )}

      {editTarget && (
        <EditSessionModal
          session={editTarget}
          isEn={isEn}
          isSaving={isSubmitting}
          onClose={() => setEditTarget(null)}
          onSave={handleSaveEditedSession}
        />
      )}
    </div>
  );
};
