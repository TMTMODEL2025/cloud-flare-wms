/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Wrench,
  Zap,
} from "lucide-react";
import { Employee, Vehicle } from "../types/officer";
import { MhDailyDutyRecord } from "../services/forkliftDataService";
import {
  EvChargerBayConfig,
  EvChargingSessionRecord,
  StartEvChargingInput,
} from "../services/evChargingService";
import {
  EV_CHARGER_POWER_KW,
  EV_METER_MAX_JUMP,
  EV_MINUTES_PER_PERCENT,
  EV_TARIFF_META,
  EvChargerBayCode,
  LatestVehicleMeterSnapshot,
  computePostChargingMetrics,
  computeRealTimeChargingMetrics,
  formatBayRangeLabel,
  formatCountdownHms,
  formatMinutesAsHm,
  formatTimeHm,
  isEvChargeableVehicle,
  resolveElectricityTariff,
  sortChargerBayCodes,
  validatePreChargeMeterReading,
} from "../utils/evChargingCalculations";

interface EvChargingOperatorViewProps {
  vehicles: Vehicle[];
  employees: Employee[];
  todayDuties: MhDailyDutyRecord[];
  bays: EvChargerBayConfig[];
  activeSessions: EvChargingSessionRecord[];
  recentSessions: EvChargingSessionRecord[];
  latestMeters: Record<string, LatestVehicleMeterSnapshot>;
  nowMs: number;
  isEn: boolean;
  isSupervisor: boolean;
  currentUserName: string;
  currentUserEmployeeId: string;
  isSubmitting: boolean;
  onStartCharging: (input: StartEvChargingInput) => Promise<boolean>;
  onStopCharging: (session: EvChargingSessionRecord) => Promise<boolean>;
  onOpenAddBayModal?: () => void;
}

const PANEL =
  "overflow-hidden rounded-[6px] border border-[#d9e0e5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-[#1e3a5f] dark:bg-[#111e38] dark:shadow-none";
const PANEL_HEADER =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[#d9e0e5] bg-[#f7f9fb] px-3.5 py-2.5 dark:border-[#1e3a5f] dark:bg-[#0d1b33]";
const FIELD_LABEL =
  "mb-1 block text-[12px] font-semibold text-[#32363a] dark:text-slate-200";
const FIELD_INPUT =
  "min-h-[44px] sm:min-h-[36px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-3 !text-[13.5px] sm:!text-[12.5px] !leading-none text-[#1d2d3e] transition-colors focus:border-[#087eaf] focus:outline-none dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";
const FIELD_SELECT =
  "min-h-[44px] sm:min-h-[36px] w-full rounded-[4px] border border-[#b9c9d2] bg-white px-3 !text-[13.5px] sm:!text-[12.5px] !leading-none text-[#1d2d3e] transition-colors focus:border-[#087eaf] focus:outline-none cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:focus:border-[#38bdf8]";

function getTariffAccentText(period: "peak" | "off_peak" | "normal"): string {
  if (period === "peak") return "text-[#bb0000] dark:text-rose-400";
  if (period === "off_peak") return "text-[#107e3e] dark:text-emerald-400";
  return "text-[#c66900] dark:text-amber-400";
}

export const EvChargingOperatorView: React.FC<EvChargingOperatorViewProps> = ({
  vehicles,
  employees,
  todayDuties,
  bays,
  activeSessions,
  recentSessions,
  latestMeters,
  nowMs,
  isEn,
  isSupervisor,
  currentUserName,
  currentUserEmployeeId,
  isSubmitting,
  onStartCharging,
  onStopCharging,
  onOpenAddBayModal,
}) => {
  // Active sessions indexed by chargerId & vehicleId
  const activeByBay = useMemo(() => {
    const map = new Map<EvChargerBayCode, EvChargingSessionRecord>();
    activeSessions.forEach((s) => map.set(s.chargerId, s));
    return map;
  }, [activeSessions]);

  const activeVehicleIds = useMemo(
    () => new Set(activeSessions.map((s) => s.vehicleId.toUpperCase())),
    [activeSessions]
  );

  // Eligible EV vehicles (TTEV-* and electric fleet); fallback to all non-trailer vehicles if none tagged EV
  const evVehicles = useMemo(() => {
    const tagged = vehicles.filter((v) => isEvChargeableVehicle(v));
    const list = tagged.length > 0 ? tagged : vehicles.filter((v) => v.vehicleType !== "Trailer");
    return [...list].sort((a, b) => a.vehicleId.localeCompare(b.vehicleId));
  }, [vehicles]);

  // Match logged-in operator with today's Manpower Planning duty assignment
  const matchedTodayDuty = useMemo(() => {
    const cleanName = currentUserName.trim().toLowerCase();
    const cleanId = currentUserEmployeeId.trim().toLowerCase();
    return (
      todayDuties.find((d) => {
        if (cleanId && d.employeeId && d.employeeId.trim().toLowerCase() === cleanId) return true;
        if (cleanName && d.employeeName && d.employeeName.trim().toLowerCase() === cleanName) return true;
        if (cleanName && d.employeeName && cleanName.includes(d.employeeName.trim().toLowerCase())) return true;
        return false;
      }) || null
    );
  }, [todayDuties, currentUserName, currentUserEmployeeId]);

  // Build driver dropdown options (Current user + Today's duty roster + Fleet employees)
  const driverOptions = useMemo(() => {
    const set = new Set<string>();
    const list: { name: string; employeeId?: string; shift?: string; dutyVehicle?: string }[] = [];
    const add = (name: string, employeeId?: string, shift?: string, dutyVehicle?: string) => {
      const clean = name.trim();
      if (!clean || set.has(clean.toLowerCase())) return;
      set.add(clean.toLowerCase());
      list.push({ name: clean, employeeId, shift, dutyVehicle });
    };

    if (currentUserName.trim()) {
      add(
        currentUserName,
        currentUserEmployeeId || matchedTodayDuty?.employeeId,
        matchedTodayDuty?.shift,
        matchedTodayDuty?.vehicleNumber
      );
    }
    todayDuties.forEach((d) =>
      add(d.employeeName, d.employeeId, d.shift, d.vehicleNumber)
    );
    employees
      .filter((e) => e.employmentStatus !== "Inactive")
      .forEach((e) => add(e.employeeName, e.employeeId));
    return list;
  }, [currentUserName, currentUserEmployeeId, matchedTodayDuty, todayDuties, employees]);

  const [driverName, setDriverName] = useState<string>(() => currentUserName.trim() || "");
  const [vehicleId, setVehicleId] = useState<string>("");
  const [chargerId, setChargerId] = useState<EvChargerBayCode | "">("");
  const [odometerKm, setOdometerKm] = useState<string>("");
  const [hourMeter, setHourMeter] = useState<string>("");
  const [startBatteryPct, setStartBatteryPct] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [useSupervisorOverride, setUseSupervisorOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [confirmStopSessionId, setConfirmStopSessionId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string>("");

  // Auto-fill driver & vehicle once auth/duty data arrives (only if not yet manually chosen)
  useEffect(() => {
    if (!driverName && currentUserName.trim()) {
      setDriverName(currentUserName.trim());
    }
  }, [currentUserName, driverName]);

  useEffect(() => {
    if (vehicleId) return;
    const dutyVehicle = matchedTodayDuty?.vehicleNumber?.trim().toUpperCase();
    if (
      dutyVehicle &&
      evVehicles.some((v) => v.vehicleId.toUpperCase() === dutyVehicle) &&
      !activeVehicleIds.has(dutyVehicle)
    ) {
      setVehicleId(dutyVehicle);
    }
  }, [matchedTodayDuty, evVehicles, activeVehicleIds, vehicleId]);

  // Auto-select first available charger bay if none selected or if selected bay became occupied/maintenance
  useEffect(() => {
    const isBaySelectable = (code: EvChargerBayCode) => {
      const bay = bays.find((b) => b.bayCode === code);
      return Boolean(bay) && bay?.bayStatus !== "maintenance" && !activeByBay.has(code);
    };
    if (chargerId && isBaySelectable(chargerId)) return;
    const firstOpen = bays.find((b) => isBaySelectable(b.bayCode))?.bayCode || "";
    setChargerId(firstOpen);
  }, [bays, activeByBay, chargerId]);

  const selectedBay = useMemo(
    () => bays.find((b) => b.bayCode === chargerId) || null,
    [bays, chargerId]
  );
  const selectedBayPowerKw = selectedBay?.powerKw ?? EV_CHARGER_POWER_KW;
  const bayRangeLabel = useMemo(
    () => formatBayRangeLabel(bays.map((b) => b.bayCode), isEn),
    [bays, isEn]
  );

  // When operator switches driver manually, auto-suggest vehicle from today's duty if available
  const handleDriverChange = (nextDriver: string) => {
    setDriverName(nextDriver);
    const opt = driverOptions.find((o) => o.name === nextDriver);
    const assigned = opt?.dutyVehicle?.trim().toUpperCase();
    if (
      assigned &&
      evVehicles.some((v) => v.vehicleId.toUpperCase() === assigned) &&
      !activeVehicleIds.has(assigned)
    ) {
      setVehicleId(assigned);
    }
  };

  // Current tariff based on live clock
  const currentTariff = useMemo(() => resolveElectricityTariff(new Date(nowMs)), [nowMs]);

  // Latest meter snapshot for selected vehicle
  const selectedMeterSnap = useMemo(() => {
    if (!vehicleId) return null;
    return latestMeters[vehicleId.toUpperCase()] || null;
  }, [vehicleId, latestMeters]);

  const kmValidation = useMemo(
    () =>
      validatePreChargeMeterReading({
        rawValue: odometerKm,
        latestValue: selectedMeterSnap?.latestKm ?? null,
        unitLabelTh: "เลขไมล์ (KM)",
        unitLabelEn: "Odometer (KM)",
        maxJump: EV_METER_MAX_JUMP,
      }),
    [odometerKm, selectedMeterSnap]
  );

  const hourValidation = useMemo(
    () =>
      validatePreChargeMeterReading({
        rawValue: hourMeter,
        latestValue: selectedMeterSnap?.latestHours ?? null,
        unitLabelTh: "เลขไมล์ชั่วโมง (ชม.)",
        unitLabelEn: "Hour Meter (Hr)",
        maxJump: EV_METER_MAX_JUMP,
      }),
    [hourMeter, selectedMeterSnap]
  );

  const batteryValidation = useMemo(() => {
    const trimmed = startBatteryPct.trim();
    if (!trimmed) return { valid: false, message: "" };
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0 || n > 99) {
      return {
        valid: false,
        message: isEn ? "Battery must be between 0% and 99%" : "% แบตเตอรี่ก่อนชาร์จต้องอยู่ระหว่าง 0 ถึง 99%",
      };
    }
    return { valid: true, message: "" };
  }, [startBatteryPct, isEn]);

  const hasMeterOutOfRange =
    (odometerKm.trim() !== "" &&
      (kmValidation.reasonCode === "below_latest" || kmValidation.reasonCode === "exceeds_max_jump")) ||
    (hourMeter.trim() !== "" &&
      (hourValidation.reasonCode === "below_latest" || hourValidation.reasonCode === "exceeds_max_jump"));

  const estimatedPreview = useMemo(() => {
    if (!batteryValidation.valid) return null;
    const pct = Number(startBatteryPct);
    const totalMin = Math.max(0, (100 - pct) * EV_MINUTES_PER_PERCENT);
    const estFullMs = nowMs + totalMin * 60000;
    const estKwh = (totalMin * selectedBayPowerKw) / 60;
    const estCost = estKwh * currentTariff.ratePerKwh;
    return { totalMin, estFullMs, estKwh, estCost };
  }, [batteryValidation.valid, startBatteryPct, nowMs, currentTariff, selectedBayPowerKw]);

  // Identify full or overdue active sessions for alert banner
  const alertActiveSessions = useMemo(() => {
    return activeSessions
      .map((s) => ({
        session: s,
        live: computeRealTimeChargingMetrics({
          startTimeMs: s.startTimeMs,
          startBatteryPct: s.startBatteryPct,
          tariffRatePerKwh: s.tariffRatePerKwh,
          nowMs,
          chargerPowerKw: s.chargerPowerKw,
        }),
      }))
      .filter((x) => x.live.isFull || x.live.isOverdue);
  }, [activeSessions, nowMs]);

  // Sort active sessions so logged-in operator's session appears first
  const sortedActiveSessions = useMemo(() => {
    const cleanMe = currentUserName.trim().toLowerCase();
    return [...activeSessions].sort((a, b) => {
      const aMine = cleanMe && a.driverName.toLowerCase() === cleanMe ? 1 : 0;
      const bMine = cleanMe && b.driverName.toLowerCase() === cleanMe ? 1 : 0;
      if (aMine !== bMine) return bMine - aMine;
      return sortChargerBayCodes(a.chargerId, b.chargerId);
    });
  }, [activeSessions, currentUserName]);

  const canSubmitStart = useMemo(() => {
    if (isSubmitting) return false;
    if (!driverName.trim() || !vehicleId || !chargerId) return false;
    if (activeVehicleIds.has(vehicleId.toUpperCase())) return false;
    if (activeByBay.has(chargerId)) return false;
    if (!batteryValidation.valid) return false;
    if (odometerKm.trim() === "" || hourMeter.trim() === "") return false;
    if (kmValidation.reasonCode === "invalid_number" || hourValidation.reasonCode === "invalid_number") {
      return false;
    }
    if (!kmValidation.valid || !hourValidation.valid) {
      // Only supervisor with explicit unlock toggle + reason can override out-of-range
      return isSupervisor && useSupervisorOverride && overrideReason.trim().length > 0;
    }
    return true;
  }, [
    isSubmitting,
    driverName,
    vehicleId,
    chargerId,
    activeVehicleIds,
    activeByBay,
    batteryValidation.valid,
    odometerKm,
    hourMeter,
    kmValidation,
    hourValidation,
    isSupervisor,
    useSupervisorOverride,
    overrideReason,
  ]);

  const handleStartSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!canSubmitStart || !chargerId) {
      setFormError(
        isEn
          ? "Please complete all required fields within valid odometer/hour limits."
          : "กรุณากรอกข้อมูลให้ครบถ้วนและตรวจสอบเลขไมล์ให้อยู่ในเกณฑ์ที่อนุญาต"
      );
      return;
    }

    const driverOpt = driverOptions.find((o) => o.name === driverName);
    const overrideApplied = hasMeterOutOfRange && isSupervisor && useSupervisorOverride;

    const ok = await onStartCharging({
      chargerId,
      chargerPowerKw: selectedBayPowerKw,
      vehicleId: vehicleId.toUpperCase(),
      driverName: driverName.trim(),
      driverEmployeeId: driverOpt?.employeeId || currentUserEmployeeId || undefined,
      shift: driverOpt?.shift || matchedTodayDuty?.shift || undefined,
      startOdometerKm: Number(odometerKm),
      startHourMeter: Number(hourMeter),
      previousOdometerKm: selectedMeterSnap?.latestKm ?? null,
      previousHourMeter: selectedMeterSnap?.latestHours ?? null,
      startBatteryPct: Number(startBatteryPct),
      meterOverrideUsed: overrideApplied,
      meterOverrideReason: overrideApplied ? overrideReason.trim() : undefined,
      meterOverrideBy: overrideApplied ? currentUserName : undefined,
      notes: notes.trim() || undefined,
      actorName: currentUserName || driverName.trim(),
    });

    if (ok) {
      setOdometerKm("");
      setHourMeter("");
      setStartBatteryPct("");
      setNotes("");
      setUseSupervisorOverride(false);
      setOverrideReason("");
      setFormError("");
    }
  };

  const todayRecentCompleted = useMemo(
    () => recentSessions.filter((s) => s.status === "completed").slice(0, 6),
    [recentSessions]
  );

  return (
    <div className="space-y-4">
      {/* 1. Full 100% Alert Banner (Calculation Stopped — Waiting for Operator to Press Stop) */}
      {alertActiveSessions.length > 0 && (
        <div className="rounded-[6px] border border-[#b7e4c7] bg-[#f0fdf4] px-3.5 py-2.5 dark:border-emerald-500/40 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#107e3e] dark:text-emerald-400" />
              <div className="text-[12.5px] text-[#0f5132] dark:text-emerald-200">
                <span className="font-bold">
                  {isEn
                    ? "Battery 100% Full (Calculation Stopped):"
                    : "แบตเตอรี่เต็ม 100% แล้ว (หยุดคำนวณค่าอัตโนมัติ):"}
                </span>{" "}
                {alertActiveSessions.map(({ session, live }, i) => (
                  <span key={session.id}>
                    {i > 0 ? " · " : ""}
                    <strong className="font-mono">{session.chargerId}</strong> ({session.vehicleId}{" "}
                    {isEn
                      ? `full at ${formatTimeHm(live.estimatedFullTimeMs)}`
                      : `เต็มเวลา ${formatTimeHm(live.estimatedFullTimeMs)} น.`}
                    )
                  </span>
                ))}
              </div>
            </div>
            <span className="text-[11.5px] font-semibold text-[#107e3e] dark:text-emerald-300">
              {isEn
                ? "Please press Stop Charging to save record"
                : "กรุณากดหยุดชาร์จเพื่อบันทึกข้อมูล"}
            </span>
          </div>
        </div>
      )}

      {/* 2. Dynamic Live Charger Bays Status Strip */}
      <div className={PANEL}>
        <div className={PANEL_HEADER}>
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#087eaf] dark:text-[#38bdf8]" />
            <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
              {isEn
                ? `Charging Bays ${bayRangeLabel} (${bays.length} · Live)`
                : `สถานะตู้ชาร์จ ${bayRangeLabel} (${bays.length} ตู้ · เรียลไทม์)`}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[11.5px] text-[#5b6770] dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {isEn ? "Available:" : "ว่าง:"}{" "}
                <strong className="font-mono tabular-nums text-[#107e3e] dark:text-emerald-400">
                  {bays.filter((b) => b.bayStatus === "available" && !activeByBay.has(b.bayCode)).length}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isEn ? "Charging:" : "กำลังชาร์จ:"}{" "}
                <strong className="font-mono tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                  {activeSessions.length}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isEn ? "Maintenance:" : "ชำรุด:"}{" "}
                <strong className="font-mono tabular-nums text-[#bb0000] dark:text-rose-400">
                  {bays.filter((b) => b.bayStatus === "maintenance").length}
                </strong>
              </span>
            </div>
            {isSupervisor && onOpenAddBayModal && (
              <button
                type="button"
                onClick={onOpenAddBayModal}
                className="inline-flex h-[26px] items-center justify-center gap-1 rounded-[4px] bg-[#087eaf] px-2.5 !text-[11px] font-semibold !leading-none text-white transition-colors hover:bg-[#076a94] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                {isEn ? "Add Charger" : "เพิ่มตู้ชาร์จ"}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-3 lg:grid-cols-5">
          {bays.map((bay) => {
            const active = activeByBay.get(bay.bayCode);
            const isMaint = bay.bayStatus === "maintenance";
            const isSelected = !active && !isMaint && chargerId === bay.bayCode;

            const live = active
              ? computeRealTimeChargingMetrics({
                  startTimeMs: active.startTimeMs,
                  startBatteryPct: active.startBatteryPct,
                  tariffRatePerKwh: active.tariffRatePerKwh,
                  nowMs,
                  chargerPowerKw: active.chargerPowerKw,
                })
              : null;

            return (
              <button
                key={bay.bayCode}
                type="button"
                disabled={isMaint || Boolean(active)}
                onClick={() => {
                  if (!isMaint && !active) setChargerId(bay.bayCode);
                }}
                    className={`flex min-h-[82px] flex-col justify-between rounded-[5px] border p-2.5 text-left transition-colors ${
                  isMaint
                    ? "border-[#f5c2c7] bg-[#fff5f5] opacity-85 cursor-not-allowed dark:border-rose-500/35 dark:bg-rose-950/25"
                    : active
                    ? live?.isFull
                      ? "border-[#107e3e] bg-[#f0fdf4] cursor-default dark:border-emerald-500 dark:bg-emerald-950/30"
                      : "border-[#087eaf] bg-[#edf7fb] cursor-default dark:border-[#38bdf8] dark:bg-[#0f294a]"
                    : isSelected
                    ? "border-[#087eaf] bg-[#edf7fb] ring-2 ring-[#087eaf]/30 cursor-pointer dark:border-[#38bdf8] dark:bg-[#132c4e] dark:ring-[#38bdf8]/30"
                    : "border-[#d9e0e5] bg-white hover:border-[#087eaf] hover:bg-[#f7f9fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:hover:border-[#38bdf8]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="font-mono text-[13.5px] font-bold text-[#1d2d3e] dark:text-slate-100">
                    {bay.bayCode}
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      isMaint
                        ? "text-[#bb0000] dark:text-rose-400"
                        : active
                        ? live?.isFull
                          ? "text-[#107e3e] dark:text-emerald-400"
                          : "text-[#087eaf] dark:text-[#38bdf8]"
                        : "text-[#107e3e] dark:text-emerald-400"
                    }`}
                  >
                    {isMaint
                      ? isEn
                        ? "Maintenance"
                        : "ชำรุด"
                      : active
                      ? live?.isFull
                        ? isEn
                          ? "Full 100%"
                          : "เต็ม 100%"
                        : isEn
                        ? "Charging"
                        : "กำลังชาร์จ"
                      : isSelected
                      ? isEn
                        ? "Selected"
                        : "เลือกตู้แล้ว"
                      : isEn
                      ? "Available"
                      : "ว่าง"}
                  </span>
                </div>

                {active && live ? (
                  <div className="mt-1.5 w-full space-y-1">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="truncate font-mono text-[12px] font-bold text-[#1d2d3e] dark:text-slate-100">
                        {active.vehicleId}
                      </span>
                      <span className="font-mono text-[12.5px] font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                        {live.currentBatteryPct.toFixed(0)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#d9e0e5] dark:bg-[#1e3a5f]">
                      <div
                        className={`h-full transition-all ${
                          live.isFull
                            ? "bg-[#107e3e]"
                            : "bg-[#087eaf] dark:bg-[#38bdf8]"
                        }`}
                        style={{ width: `${Math.min(100, live.progressPct)}%` }}
                      />
                    </div>
                    <div className="truncate font-mono text-[10.5px] tabular-nums text-[#5b6770] dark:text-slate-300">
                      {live.isFull
                        ? isEn
                          ? "Stopped at 100% · Press Stop"
                          : "หยุดคำนวณแล้ว · รอกดหยุด"
                        : `${formatCountdownHms(live.remainingMinutes)} ${isEn ? "left" : "เหลือ"}`}
                    </div>
                  </div>
                ) : isMaint ? (
                  <div className="mt-1.5 line-clamp-2 text-[11px] text-[#7a0000] dark:text-rose-300">
                    {bay.maintenanceNote || (isEn ? "Temporarily out of service" : "ปิดใช้งานชั่วคราว")}
                  </div>
                ) : (
                  <div className="mt-1.5 text-[11px] text-[#5b6770] dark:text-slate-400">
                    {bay.powerKw} kW · {isEn ? "Tap to select" : "แตะเพื่อเลือกชาร์จ"}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Main Responsive Split: Left = Active Live Monitors & Today's Receipts | Right = Start Form */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* Left Column: Live Charging Sessions */}
        <div className="space-y-4 lg:col-span-7">
          <div className={PANEL}>
            <div className={PANEL_HEADER}>
              <div className="flex items-center gap-2">
                <BatteryCharging className="h-4 w-4 text-[#087eaf] dark:text-[#38bdf8]" />
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isEn ? "Active Charging Monitors" : "รถที่กำลังชาร์จไฟขณะนี้"}
                </h3>
              </div>
              <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[#5b6770] dark:text-slate-300">
                {sortedActiveSessions.length} / {bays.length}{" "}
                {isEn ? "bays active" : "ตู้ใช้งาน"}
              </span>
            </div>

            {sortedActiveSessions.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <BatteryCharging className="mx-auto h-8 w-8 text-[#b9c9d2] dark:text-slate-600" />
                <div className="mt-2 text-[13px] font-semibold text-[#1d2d3e] dark:text-slate-200">
                  {isEn ? "No vehicles currently charging" : "ยังไม่มีรถที่กำลังชาร์จไฟอยู่ในขณะนี้"}
                </div>
                <p className="mt-1 text-[12px] text-[#5b6770] dark:text-slate-400">
                  {isEn
                    ? `Select an available charger bay (${bayRangeLabel}) and fill the form to start a new session.`
                    : `เลือกตู้ชาร์จที่ว่าง (${bayRangeLabel}) และกรอกแบบฟอร์มเพื่อกดเริ่มชาร์จไฟได้เลย`}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#d9e0e5] dark:divide-[#1e3a5f]">
                {sortedActiveSessions.map((session) => {
                  const live = computeRealTimeChargingMetrics({
                    startTimeMs: session.startTimeMs,
                    startBatteryPct: session.startBatteryPct,
                    tariffRatePerKwh: session.tariffRatePerKwh,
                    nowMs,
                    chargerPowerKw: session.chargerPowerKw,
                  });
                  const postPreview = computePostChargingMetrics({
                    startTimeMs: session.startTimeMs,
                    endTimeMs: nowMs,
                    startBatteryPct: session.startBatteryPct,
                    tariffRatePerKwh: session.tariffRatePerKwh,
                    chargerPowerKw: session.chargerPowerKw,
                  });
                  const tariffMeta = EV_TARIFF_META[session.tariffPeriod];
                  const isConfirming = confirmStopSessionId === session.id;

                  return (
                    <div key={session.id} className="p-3.5 sm:p-4">
                      {/* Session Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[15px] font-bold text-[#087eaf] dark:text-[#38bdf8]">
                              {session.chargerId}
                            </span>
                            <span aria-hidden="true" className="text-[#b9c9d2] dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono text-[15px] font-bold text-[#1d2d3e] dark:text-slate-100">
                              {session.vehicleId}
                            </span>
                            {live.isFull && (
                              <>
                                <span aria-hidden="true" className="text-[#b9c9d2] dark:text-slate-600">
                                  ·
                                </span>
                                <span className="text-[12px] font-bold text-[#107e3e] dark:text-emerald-400">
                                  {isEn
                                    ? "Full 100% — Calculation Stopped"
                                    : "เต็ม 100% — หยุดคำนวณแล้ว (รอกดหยุดชาร์จ)"}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#5b6770] dark:text-slate-300">
                            {session.driverName} · {isEn ? "Started" : "เริ่ม"}{" "}
                            <span className="font-mono tabular-nums">
                              {formatTimeHm(session.startTimeMs)}
                            </span>{" "}
                            ·{" "}
                            <span className={`font-semibold ${getTariffAccentText(session.tariffPeriod)}`}>
                              {tariffMeta.shortLabel} ({session.tariffRatePerKwh.toFixed(4)} ฿/kWh)
                            </span>
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11.5px] tabular-nums text-[#5b6770] dark:text-slate-400">
                          <div>KM: {session.startOdometerKm.toLocaleString("en-US")}</div>
                          <div>Hr: {session.startHourMeter.toLocaleString("en-US")}</div>
                        </div>
                      </div>

                      {/* Live Battery Progress Bar */}
                      <div className="mt-3">
                        <div className="mb-1 flex items-baseline justify-between text-[12px]">
                          <span className="font-semibold text-[#32363a] dark:text-slate-200">
                            {live.isFull
                              ? isEn
                                ? "Battery Level (Frozen at 100%)"
                                : "ระดับแบตเตอรี่ (หยุดคำนวณที่ 100% แล้ว)"
                              : isEn
                              ? "Live Battery Level"
                              : "ระดับแบตเตอรี่ปัจจุบัน (คำนวณเรียลไทม์)"}
                          </span>
                          <span className="font-mono text-[14px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                            {session.startBatteryPct}% →{" "}
                            <span className={live.isFull ? "text-[#107e3e] dark:text-emerald-400" : "text-[#087eaf] dark:text-[#38bdf8]"}>
                              {live.currentBatteryPct.toFixed(1)}%
                            </span>
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#e5eaee] dark:bg-[#1e3a5f]">
                          <div
                            className={`h-full transition-all ${
                              live.isFull
                                ? "bg-[#107e3e]"
                                : "bg-[#087eaf] dark:bg-[#38bdf8]"
                            }`}
                            style={{ width: `${Math.min(100, live.progressPct)}%` }}
                          />
                        </div>
                      </div>

                      {/* 4 Real-Time Metrics Strip */}
                      <div className="mt-3 grid grid-cols-2 divide-x divide-y divide-[#e5eaee] rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] sm:grid-cols-4 sm:divide-y-0 dark:divide-[#1e3a5f] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                        <div className="px-2.5 py-2">
                          <div className="text-[11px] font-semibold text-[#5b6770] dark:text-slate-400">
                            {live.isFull
                              ? isEn
                                ? "Status (Frozen)"
                                : "สถานะคำนวณ"
                              : isEn
                              ? "Countdown"
                              : "เวลานับถอยหลัง"}
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-[14px] font-bold tabular-nums ${
                              live.isFull
                                ? "text-[#107e3e] dark:text-emerald-400"
                                : "text-[#1d2d3e] dark:text-slate-100"
                            }`}
                          >
                            {live.isFull
                              ? "00:00:00"
                              : formatCountdownHms(live.remainingMinutes)}
                          </div>
                          {live.isFull && (
                            <div className="text-[10.5px] font-semibold text-[#107e3e] dark:text-emerald-400">
                              {isEn ? "Stopped at 100%" : "หยุดคำนวณแล้ว"}
                            </div>
                          )}
                        </div>

                        <div className="px-2.5 py-2">
                          <div className="text-[11px] font-semibold text-[#5b6770] dark:text-slate-400">
                            {live.isFull
                              ? isEn
                                ? "Full At (Frozen)"
                                : "เวลาที่เต็ม 100%"
                              : isEn
                              ? "Est. Full Time"
                              : "เต็มโดยประมาณ"}
                          </div>
                          <div className="mt-0.5 font-mono text-[14px] font-bold tabular-nums text-[#1d2d3e] dark:text-slate-100">
                            {formatTimeHm(live.estimatedFullTimeMs)} {isEn ? "" : "น."}
                          </div>
                        </div>

                        <div className="px-2.5 py-2">
                          <div className="text-[11px] font-semibold text-[#5b6770] dark:text-slate-400">
                            {isEn ? "Energy Used" : "พลังงานสะสม"}
                          </div>
                          <div className="mt-0.5 font-mono text-[14px] font-bold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                            {live.accumulatedKwh.toFixed(2)} kWh
                          </div>
                        </div>

                        <div className="px-2.5 py-2">
                          <div className="text-[11px] font-semibold text-[#5b6770] dark:text-slate-400">
                            {isEn ? "Acc. Cost" : "ค่าไฟฟ้าสะสม"}
                          </div>
                          <div className="mt-0.5 font-mono text-[14px] font-bold tabular-nums text-[#107e3e] dark:text-emerald-400">
                            ฿{live.accumulatedCostThb.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      {/* One-Tap Stop Charging Action + Inline Confirmation */}
                      <div className="mt-3">
                        {!isConfirming ? (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => setConfirmStopSessionId(session.id)}
                            className="flex min-h-[46px] sm:min-h-[38px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#bb0000] px-4 !text-[13.5px] sm:!text-[12.5px] font-bold !leading-none text-white transition-colors hover:bg-[#990000] active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                          >
                            <Square className="h-4 w-4 fill-current" />
                            {isEn
                              ? `Stop Charging ${session.chargerId} (${session.vehicleId})`
                              : `หยุดชาร์จไฟ ${session.chargerId} (${session.vehicleId})`}
                          </button>
                        ) : (
                          <div className="rounded-[5px] border border-[#f5c2c7] bg-[#fff5f5] p-3 dark:border-rose-500/40 dark:bg-rose-950/30">
                            <div className="text-[12px] font-semibold text-[#7a0000] dark:text-rose-200">
                              {isEn
                                ? "Confirm stop charging? Final values will be auto-calculated immediately:"
                                : "ยืนยันหยุดชาร์จไฟ? ระบบจะบันทึกค่าคำนวณอัตโนมัติทันที:"}
                            </div>
                            <div className="mt-1.5 font-mono text-[12px] tabular-nums text-[#1d2d3e] dark:text-slate-100">
                              {isEn ? "Battery:" : "แบต:"} {session.startBatteryPct}% →{" "}
                              <strong>{postPreview.endBatteryPct.toFixed(1)}%</strong> ·{" "}
                              {postPreview.totalChargingMinutes.toFixed(1)} {isEn ? "min" : "นาที"} ·{" "}
                              <strong>{postPreview.energyKwh.toFixed(2)} kWh</strong> ·{" "}
                              <strong className="text-[#107e3e] dark:text-emerald-400">
                                ฿{postPreview.netCostThb.toFixed(2)}
                              </strong>
                            </div>
                            <div className="mt-2.5 grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => setConfirmStopSessionId(null)}
                                className="min-h-[44px] sm:min-h-[34px] rounded-[4px] border border-[#b9c9d2] bg-white px-3 !text-[12.5px] font-semibold !leading-none text-[#1d2d3e] hover:bg-[#f2f5f7] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0d1b33] dark:text-slate-200"
                              >
                                {isEn ? "Cancel" : "ยกเลิก"}
                              </button>
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={async () => {
                                  const ok = await onStopCharging(session);
                                  if (ok) setConfirmStopSessionId(null);
                                }}
                                className="min-h-[44px] sm:min-h-[34px] rounded-[4px] bg-[#bb0000] px-3 !text-[12.5px] font-bold !leading-none text-white hover:bg-[#990000] disabled:opacity-50 cursor-pointer"
                              >
                                {isSubmitting
                                  ? isEn
                                    ? "Saving..."
                                    : "กำลังบันทึก..."
                                  : isEn
                                  ? "Confirm Stop"
                                  : "ยืนยันหยุดชาร์จ"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Completed Sessions Feed (Operator Receipts) */}
          <div className={PANEL}>
            <div className={PANEL_HEADER}>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#107e3e] dark:text-emerald-400" />
                <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
                  {isEn ? "Recent Completed Charges" : "รายการชาร์จที่เสร็จสิ้นล่าสุด"}
                </h3>
              </div>
              <span className="text-[11.5px] text-[#5b6770] dark:text-slate-400">
                {todayRecentCompleted.length} {isEn ? "latest" : "รายการล่าสุด"}
              </span>
            </div>
            {todayRecentCompleted.length === 0 ? (
              <div className="px-4 py-5 text-center text-[12px] text-[#5b6770] dark:text-slate-400">
                {isEn ? "No completed sessions recorded yet." : "ยังไม่มีประวัติการชาร์จที่เสร็จสิ้น"}
              </div>
            ) : (
              <div className="divide-y divide-[#e5eaee] dark:divide-[#1e3a5f]">
                {todayRecentCompleted.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[12px]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold text-[#1d2d3e] dark:text-slate-100">
                        <span className="font-mono text-[#087eaf] dark:text-[#38bdf8]">{s.chargerId}</span>
                        <span>·</span>
                        <span className="font-mono">{s.vehicleId}</span>
                        <span>·</span>
                        <span className="truncate font-normal text-[#5b6770] dark:text-slate-300">
                          {s.driverName}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#5b6770] dark:text-slate-400">
                        {s.workDate} · {formatTimeHm(s.startTimeMs)}–
                        {s.endTimeMs ? formatTimeHm(s.endTimeMs) : "—"} · {s.startBatteryPct}%→
                        {(s.endBatteryPct ?? 0).toFixed(0)}% · {(s.totalChargingMinutes ?? 0).toFixed(0)}{" "}
                        {isEn ? "min" : "นาที"}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-bold text-[#087eaf] dark:text-[#38bdf8]">
                        {(s.energyKwh ?? 0).toFixed(2)} kWh
                      </div>
                      <div className="text-[11px] font-semibold text-[#107e3e] dark:text-emerald-400">
                        ฿{(s.netCostThb ?? 0).toFixed(2)} · {EV_TARIFF_META[s.tariffPeriod].shortLabel}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Mobile-Friendly Start Charging Form */}
        <form onSubmit={handleStartSubmit} className={`${PANEL} lg:col-span-5`}>
          <div className={PANEL_HEADER}>
            <div className="flex items-center gap-2">
              <Play className="h-4 w-4 text-[#107e3e] dark:text-emerald-400" />
              <h3 className="text-[13px] font-bold text-[#1d2d3e] dark:text-slate-100">
                {isEn ? "Start New EV Charge" : "บันทึกเริ่มชาร์จไฟรถไฟฟ้า"}
              </h3>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11.5px] tabular-nums">
              <Clock className="h-3.5 w-3.5 text-[#5b6770] dark:text-slate-400" />
              <span className="font-semibold text-[#1d2d3e] dark:text-slate-100">
                {formatTimeHm(nowMs)}
              </span>
            </div>
          </div>

          <div className="space-y-3.5 p-3.5 sm:p-4">
            {/* Live Electricity Tariff Indicator */}
            <div className="rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 dark:border-[#1e3a5f] dark:bg-[#0c1930]">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-[#5b6770] dark:text-slate-300">
                  {isEn ? "Current Tariff Rate" : "อัตราค่าไฟฟ้าตามเวลาปัจจุบัน"}
                </span>
                <span className={`font-mono font-bold tabular-nums ${getTariffAccentText(currentTariff.period)}`}>
                  {currentTariff.shortLabel} · {currentTariff.ratePerKwh.toFixed(4)} ฿/kWh
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[#5b6770] dark:text-slate-400">
                {isEn ? currentTariff.windowDescEn : currentTariff.windowDescTh}
              </div>
            </div>

            {/* 1. Operator Name */}
            <div>
              <label className={FIELD_LABEL}>
                {isEn ? "Operator Name (Auto from Login / Duty) *" : "ชื่อพนักงาน (ดึงอัตโนมัติจากระบบ / วางแผนกำลังคน) *"}
              </label>
              <select
                value={driverName}
                onChange={(e) => handleDriverChange(e.target.value)}
                required
                className={FIELD_SELECT}
              >
                <option value="">{isEn ? "-- Select Operator --" : "-- เลือกชื่อพนักงาน --"}</option>
                {driverOptions.map((opt) => (
                  <option key={opt.name} value={opt.name}>
                    {opt.name}
                    {opt.employeeId ? ` (${opt.employeeId})` : ""}
                    {opt.dutyVehicle ? ` · รถ ${opt.dutyVehicle}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. EV Vehicle */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-[12px] font-semibold text-[#32363a] dark:text-slate-200">
                  {isEn ? "EV Vehicle ID *" : "เบอร์รถที่ใช้ขับ *"}
                </label>
                {matchedTodayDuty?.vehicleNumber && (
                  <span className="text-[11px] text-[#087eaf] dark:text-[#38bdf8]">
                    {isEn
                      ? `Duty Plan: ${matchedTodayDuty.vehicleNumber}`
                      : `จากวางแผนกำลังคน: ${matchedTodayDuty.vehicleNumber}`}
                  </span>
                )}
              </div>
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                required
                className={FIELD_SELECT}
              >
                <option value="">{isEn ? "-- Select EV Vehicle --" : "-- เลือกเบอร์รถไฟฟ้า --"}</option>
                {evVehicles.map((v) => {
                  const isBusy = activeVehicleIds.has(v.vehicleId.toUpperCase());
                  return (
                    <option key={v.vehicleId} value={v.vehicleId} disabled={isBusy}>
                      {v.vehicleId}
                      {v.description ? ` — ${v.description}` : ""}
                      {isBusy ? (isEn ? " (Charging)" : " (กำลังชาร์จอยู่)") : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* 3. Dynamic Charger Bay Selector */}
            <div>
              <label className={FIELD_LABEL}>
                {isEn
                  ? `Charger Bay (${bayRangeLabel}) *`
                  : `เลือกตู้ชาร์จ (${bayRangeLabel}) *`}
              </label>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {bays.map((bay) => {
                  const busy = activeByBay.has(bay.bayCode);
                  const maint = bay.bayStatus === "maintenance";
                  const selected = chargerId === bay.bayCode && !busy && !maint;
                  return (
                    <button
                      key={bay.bayCode}
                      type="button"
                      disabled={busy || maint}
                      onClick={() => setChargerId(bay.bayCode)}
                      className={`min-h-[44px] sm:min-h-[36px] rounded-[4px] border font-mono !text-[12px] font-bold !leading-none transition-colors ${
                        busy || maint
                          ? "border-[#e5eaee] bg-[#f2f5f7] text-[#9aa5b1] line-through cursor-not-allowed dark:border-[#1e3a5f] dark:bg-[#0a162b] dark:text-slate-600"
                          : selected
                          ? "border-[#087eaf] bg-[#087eaf] text-white cursor-pointer"
                          : "border-[#b9c9d2] bg-white text-[#1d2d3e] hover:border-[#087eaf] hover:bg-[#edf7fb] cursor-pointer dark:border-[#1e3a5f] dark:bg-[#0c1930] dark:text-slate-100 dark:hover:border-[#38bdf8]"
                      }`}
                    >
                      {bay.bayCode}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Pre-Charge Odometer KM & Hour Meter with [latest, latest + 50] Guardrail */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={FIELD_LABEL}>
                  {isEn ? "Odometer KM Before Charge *" : "เลขไมล์ KM ก่อนชาร์จ *"}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                  placeholder={
                    selectedMeterSnap?.latestKm !== null && selectedMeterSnap?.latestKm !== undefined
                      ? `${selectedMeterSnap.latestKm} – ${selectedMeterSnap.latestKm + EV_METER_MAX_JUMP}`
                      : isEn
                      ? "Enter KM"
                      : "ระบุเลขไมล์ KM"
                  }
                  required
                  className={`${FIELD_INPUT} font-mono tabular-nums ${
                    odometerKm.trim() !== "" && !kmValidation.valid
                      ? "border-[#bb0000] dark:border-rose-500"
                      : ""
                  }`}
                />
                <div className="mt-1 text-[11px] leading-snug">
                  {selectedMeterSnap?.latestKm !== null && selectedMeterSnap?.latestKm !== undefined ? (
                    <span className="font-mono tabular-nums text-[#5b6770] dark:text-slate-400">
                      {isEn ? "Latest:" : "ล่าสุด:"}{" "}
                      <strong>{selectedMeterSnap.latestKm.toLocaleString("en-US")}</strong> ·{" "}
                      {isEn ? "Max:" : "ไม่เกิน"}{" "}
                      <strong>{(selectedMeterSnap.latestKm + EV_METER_MAX_JUMP).toLocaleString("en-US")}</strong>
                    </span>
                  ) : (
                    <span className="text-[#5b6770] dark:text-slate-400">
                      {vehicleId
                        ? isEn
                          ? "No previous KM record"
                          : "ยังไม่มีประวัติไมล์ KM ก่อนหน้า"
                        : isEn
                        ? "Select vehicle to load latest KM"
                        : "เลือกรถเพื่อดึงไมล์ล่าสุด"}
                    </span>
                  )}
                  {odometerKm.trim() !== "" && !kmValidation.valid && (
                    <div className="mt-0.5 font-semibold text-[#bb0000] dark:text-rose-400">
                      {isEn ? kmValidation.messageEn : kmValidation.messageTh}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className={FIELD_LABEL}>
                  {isEn ? "Hour Meter Before Charge *" : "เลขไมล์ชั่วโมงก่อนชาร์จ *"}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0"
                  value={hourMeter}
                  onChange={(e) => setHourMeter(e.target.value)}
                  placeholder={
                    selectedMeterSnap?.latestHours !== null && selectedMeterSnap?.latestHours !== undefined
                      ? `${selectedMeterSnap.latestHours} – ${selectedMeterSnap.latestHours + EV_METER_MAX_JUMP}`
                      : isEn
                      ? "Enter Hours"
                      : "ระบุชั่วโมงมิเตอร์"
                  }
                  required
                  className={`${FIELD_INPUT} font-mono tabular-nums ${
                    hourMeter.trim() !== "" && !hourValidation.valid
                      ? "border-[#bb0000] dark:border-rose-500"
                      : ""
                  }`}
                />
                <div className="mt-1 text-[11px] leading-snug">
                  {selectedMeterSnap?.latestHours !== null && selectedMeterSnap?.latestHours !== undefined ? (
                    <span className="font-mono tabular-nums text-[#5b6770] dark:text-slate-400">
                      {isEn ? "Latest:" : "ล่าสุด:"}{" "}
                      <strong>{selectedMeterSnap.latestHours.toLocaleString("en-US")}</strong> ·{" "}
                      {isEn ? "Max:" : "ไม่เกิน"}{" "}
                      <strong>{(selectedMeterSnap.latestHours + EV_METER_MAX_JUMP).toLocaleString("en-US")}</strong>
                    </span>
                  ) : (
                    <span className="text-[#5b6770] dark:text-slate-400">
                      {vehicleId
                        ? isEn
                          ? "No previous Hour record"
                          : "ยังไม่มีประวัติชั่วโมงก่อนหน้า"
                        : isEn
                        ? "Select vehicle to load latest Hr"
                        : "เลือกรถเพื่อดึงชั่วโมงล่าสุด"}
                    </span>
                  )}
                  {hourMeter.trim() !== "" && !hourValidation.valid && (
                    <div className="mt-0.5 font-semibold text-[#bb0000] dark:text-rose-400">
                      {isEn ? hourValidation.messageEn : hourValidation.messageTh}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Meter Out-of-Range Lock & Supervisor Override Box */}
            {hasMeterOutOfRange && (
              <div className="rounded-[4px] border border-[#f5c2c7] bg-[#fff5f5] p-2.5 dark:border-rose-500/40 dark:bg-rose-950/30">
                <div className="flex items-start gap-2 text-[11.5px] text-[#7a0000] dark:text-rose-200">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#bb0000] dark:text-rose-400" />
                  <div>
                    <div className="font-bold">
                      {isEn
                        ? "Meter Guardrail Locked (Must be Latest to Latest + 50)"
                        : "ระบบล็อกการบันทึก: เลขไมล์อยู่นอกช่วงที่อนุญาต (ล่าสุด ถึง +50)"}
                    </div>
                    {!isSupervisor && (
                      <div className="mt-0.5">
                        {isEn
                          ? "Please verify the dashboard reading or contact a Supervisor to unlock."
                          : "กรุณาตรวจสอบตัวเลขหน้าปัดรถอีกครั้ง หรือแจ้งหัวหน้างานเข้าสู่ระบบเพื่อปลดล็อก"}
                      </div>
                    )}
                  </div>
                </div>

                {isSupervisor && (
                  <div className="mt-2 space-y-2 border-t border-[#f5c2c7] pt-2 dark:border-rose-500/30">
                    <label className="flex items-center gap-2 text-[12px] font-semibold text-[#1d2d3e] cursor-pointer dark:text-slate-100">
                      <input
                        type="checkbox"
                        checked={useSupervisorOverride}
                        onChange={(e) => setUseSupervisorOverride(e.target.checked)}
                        className="h-4 w-4 accent-[#087eaf]"
                      />
                      <ShieldCheck className="h-3.5 w-3.5 text-[#087eaf] dark:text-[#38bdf8]" />
                      {isEn ? "Supervisor Unlock / Override Meter" : "ปลดล็อกเลขไมล์โดยหัวหน้างาน"}
                    </label>
                    {useSupervisorOverride && (
                      <input
                        type="text"
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        maxLength={300}
                        placeholder={
                          isEn
                            ? "Required: Reason for meter unlock..."
                            : "จำเป็นต้องระบุเหตุผลการปลดล็อกเลขไมล์..."
                        }
                        className={FIELD_INPUT}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 5. Pre-Charge Battery % */}
            <div>
              <label className={FIELD_LABEL}>
                {isEn ? "Battery % Before Charge (0–99%) *" : "% แบตเตอรี่ก่อนชาร์จ (0–99%) *"}
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="1"
                min="0"
                max="99"
                value={startBatteryPct}
                onChange={(e) => setStartBatteryPct(e.target.value)}
                placeholder={isEn ? "e.g., 35" : "เช่น 35"}
                required
                className={`${FIELD_INPUT} font-mono tabular-nums`}
              />
              {batteryValidation.message && (
                <div className="mt-1 text-[11px] font-semibold text-[#bb0000] dark:text-rose-400">
                  {batteryValidation.message}
                </div>
              )}
            </div>

            {/* Instant Estimated Full Time & Cost Preview */}
            {estimatedPreview && (
              <div className="rounded-[4px] border border-[#d9e0e5] bg-[#f7f9fb] px-3 py-2 text-[11.5px] dark:border-[#1e3a5f] dark:bg-[#0c1930]">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[#32363a] dark:text-slate-200">
                  <span>{isEn ? "Est. Time to 100%:" : "เวลาชาร์จโดยประมาณจนเต็ม:"}</span>
                  <strong className="font-mono tabular-nums">
                    {formatMinutesAsHm(estimatedPreview.totalMin, isEn)} ({isEn ? "Full ~" : "เต็ม ~"}
                    {formatTimeHm(estimatedPreview.estFullMs)})
                  </strong>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-[#5b6770] dark:text-slate-400">
                  <span>{isEn ? "Est. Energy / Cost at 100%:" : "ประมาณการพลังงาน / ค่าไฟเมื่อเต็ม:"}</span>
                  <span className="font-mono font-semibold tabular-nums text-[#087eaf] dark:text-[#38bdf8]">
                    {estimatedPreview.estKwh.toFixed(2)} kWh · ฿{estimatedPreview.estCost.toFixed(2)}
                  </span>
                </div>
              </div>
            )}

            {/* Optional Note */}
            <div>
              <label className={FIELD_LABEL}>
                {isEn ? "Remarks (Optional)" : "หมายเหตุ (ไม่บังคับ)"}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
                placeholder={isEn ? "Optional note..." : "ระบุหมายเหตุเพิ่มเติมหากมี..."}
                className={FIELD_INPUT}
              />
            </div>

            {formError && (
              <div className="text-[12px] font-semibold text-[#bb0000] dark:text-rose-400">
                {formError}
              </div>
            )}

            {/* Primary Thumb-Zone CTA */}
            <button
              type="submit"
              disabled={!canSubmitStart}
              className="flex min-h-[48px] sm:min-h-[40px] w-full items-center justify-center gap-2 rounded-[4px] bg-[#087eaf] px-4 !text-[14px] sm:!text-[13px] font-bold !leading-none text-white transition-colors hover:bg-[#076a94] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Zap className="h-4 w-4" />
              {isSubmitting
                ? isEn
                  ? "Starting Session..."
                  : "กำลังเริ่มชาร์จไฟ..."
                : chargerId
                ? isEn
                  ? `Start Charging on ${chargerId}`
                  : `เริ่มชาร์จไฟที่ตู้ ${chargerId}`
                : isEn
                ? "No Charger Bay Available"
                : "ไม่มีตู้ชาร์จว่างขณะนี้"}
            </button>

            <div className="flex items-center justify-between text-[11px] text-[#5b6770] dark:text-slate-400">
              <span>
                {isEn
                  ? `${selectedBayPowerKw} kW · 1.45 min / 1% SoC`
                  : `กำลังไฟ ${selectedBayPowerKw} kW · 1.45 นาที ต่อ 1% แบต`}
              </span>
              <span className="inline-flex items-center gap-1">
                <Wrench className="h-3 w-3" />
                {isEn ? "Auto-syncs to KPIs" : "ส่งข้อมูลเข้า KPI อัตโนมัติ"}
              </span>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
