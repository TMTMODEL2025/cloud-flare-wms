import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Play,
  Square,
  X,
  Crosshair,
  Building2,
  Package,
  Scale,
  AlertTriangle,
  CheckCircle2,
  Layers,
  MapPin,
  Box,
  Minus,
  Plus,
  Info,
} from "lucide-react";
import {
  CoilSapMasterItem,
  CoilStockRecord,
} from "../../services/coilDataService";
import {
  BUILDING_GROUPS,
  BuildingGroupId,
  DEFAULT_BASE_SLOTS_PER_ROW,
  MAX_BASE_SLOTS_PER_ROW,
  MAX_STACK_LEVEL,
  MIN_BASE_SLOTS_PER_ROW,
  WarehouseSlot3D,
  SlotVisualStatus,
  buildBuildingWarehouseLayout,
  clampBaseSlotsPerRow,
  getGroupCoilCounts,
  getMaxCoilsPerRow,
  hasAssignedWarehouseLocation,
  isMachineFrontStagingLocation,
  parseCoilLocationTo3D,
} from "./coilWarehouseLayout";
import {
  CameraPreset,
  CoilWarehouseSceneEngine,
  SceneFilterState,
} from "./coilWarehouseScene";

interface CoilWarehouse3DViewProps {
  activeCoils: CoilStockRecord[];
  coilSapMap: Map<string, CoilSapMasterItem>;
  isThai: boolean;
  isCloudLoading?: boolean;
  baseSlotsPerRow?: number;
  onChangeBaseSlotsPerRow?: (slots: number) => void;
}

const STATUS_BADGE_META: Record<
  SlotVisualStatus,
  { labelTh: string; labelEn: string; dotClass: string; badgeClass: string }
> = {
  EMPTY: {
    labelTh: "EMPTY ว่างพร้อมจัดเก็บ",
    labelEn: "EMPTY Available",
    dotClass: "bg-emerald-500",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  },
  OCCUPIED: {
    labelTh: "OCCUPIED มีเหล็กม้วนจัดเก็บ",
    labelEn: "OCCUPIED Stored",
    dotClass: "bg-blue-500",
    badgeClass: "bg-blue-500/15 text-blue-300 border-blue-500/40",
  },
  RESERVED: {
    labelTh: "RESERVED จองตำแหน่ง (Active)",
    labelEn: "RESERVED Staged",
    dotClass: "bg-orange-500",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  },
  BLOCKED: {
    labelTh: "BLOCKED ปิดใช้งาน / กักกัน",
    labelEn: "BLOCKED Hold",
    dotClass: "bg-red-500",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/40",
  },
  FOCUS: {
    labelTh: "RECOMMENDED / FOCUS ตำแหน่งที่เลือก / ค้นพบ",
    labelEn: "FOCUS Selected / Matched",
    dotClass: "bg-purple-500",
    badgeClass: "bg-purple-500/15 text-purple-300 border-purple-500/40",
  },
  PENDING_SAP: {
    labelTh: "PENDING SAP รอข้อมูล SAP",
    labelEn: "PENDING SAP Waiting",
    dotClass: "bg-amber-400",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  },
};

export const CoilWarehouse3DView: React.FC<CoilWarehouse3DViewProps> = ({
  activeCoils,
  coilSapMap,
  isThai,
  isCloudLoading = false,
  baseSlotsPerRow,
  onChangeBaseSlotsPerRow,
}) => {
  const [selectedGroupId, setSelectedGroupId] = useState<BuildingGroupId>("E7-E8");
  const [internalBaseSlots, setInternalBaseSlots] = useState<number>(DEFAULT_BASE_SLOTS_PER_ROW);
  const [doorFilter, setDoorFilter] = useState<string>("ALL");
  const [rowFilter, setRowFilter] = useState<string>("ALL");
  const [levelFilter, setLevelFilter] = useState<string>("ALL");
  const [onlyPendingSap, setOnlyPendingSap] = useState<boolean>(false);
  const [activeCameraPreset, setActiveCameraPreset] = useState<CameraPreset>("isometric");
  const [craneDemoEnabled, setCraneDemoEnabled] = useState<boolean>(false);
  const [dockVisible, setDockVisible] = useState<boolean>(false);
  const [legendVisible, setLegendVisible] = useState<boolean>(false);

  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);
  const [focusedSlotKey, setFocusedSlotKey] = useState<string | null>(null);
  const [pendingFocusBatch, setPendingFocusBatch] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState<boolean>(false);
  const [searchFeedback, setSearchFeedback] = useState<{
    type: "found" | "not_found";
    message: string;
  } | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CoilWarehouseSceneEngine | null>(null);

  const effectiveBaseSlotsPerRow = clampBaseSlotsPerRow(
    baseSlotsPerRow !== undefined ? baseSlotsPerRow : internalBaseSlots
  );

  const handleUpdateBaseSlots = (nextVal: number) => {
    const clamped = clampBaseSlotsPerRow(nextVal);
    if (onChangeBaseSlotsPerRow) {
      onChangeBaseSlotsPerRow(clamped);
    } else {
      setInternalBaseSlots(clamped);
    }
  };

  // Only display coils that have been scanned into a genuine 3D warehouse building Location
  const locatedCoils = useMemo(
    () =>
      activeCoils.filter(
        (c) =>
          hasAssignedWarehouseLocation(c.location) &&
          !isMachineFrontStagingLocation(c.location)
      ),
    [activeCoils]
  );

  // Live coil counts across all building groups
  const groupCounts = useMemo(
    () => getGroupCoilCounts(locatedCoils),
    [locatedCoils]
  );

  // Compute current building group 3D pyramid layout from live located stock
  const layout = useMemo(
    () =>
      buildBuildingWarehouseLayout(
        selectedGroupId,
        locatedCoils,
        coilSapMap,
        effectiveBaseSlotsPerRow
      ),
    [selectedGroupId, locatedCoils, coilSapMap, effectiveBaseSlotsPerRow]
  );

  // Quick live search suggestions across all located coils in buildings
  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    if (q.length < 2) return [];
    return locatedCoils
      .filter(
        (c) =>
          String(c.batch || "").toUpperCase().includes(q) ||
          String(c.coilNo || "").toUpperCase().includes(q)
      )
      .slice(0, 6);
  }, [locatedCoils, searchQuery]);

  // Resolve currently selected slot from latest live layout
  const selectedSlot: WarehouseSlot3D | null = useMemo(() => {
    if (!selectedSlotKey) return null;
    return layout.slots.find((s) => s.slotKey === selectedSlotKey) || null;
  }, [layout, selectedSlotKey]);

  // Count how many coils currently sit in the selected slot's row
  const selectedRowCoilCount = useMemo(() => {
    if (!selectedSlot) return 0;
    return layout.occupiedSlots.filter(
      (s) => s.door === selectedSlot.door && s.row === selectedSlot.row
    ).length;
  }, [layout, selectedSlot]);

  // Memoize filter payload passed into Three.js engine
  const filterState: SceneFilterState = useMemo(
    () => ({
      door: doorFilter,
      row: rowFilter,
      level: levelFilter,
      onlyPendingSap,
      selectedSlotKey,
      focusedSlotKey,
    }),
    [
      doorFilter,
      rowFilter,
      levelFilter,
      onlyPendingSap,
      selectedSlotKey,
      focusedSlotKey,
    ]
  );

  // Initialize Three.js Scene Engine once on mount
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    try {
      const engine = new CoilWarehouseSceneEngine(host, {
        onSelectSlot: (slot) => {
          if (slot) {
            setSelectedSlotKey(slot.slotKey);
            setFocusedSlotKey(slot.slotKey);
          } else {
            setSelectedSlotKey(null);
            setFocusedSlotKey(null);
          }
        },
        onWebGLContextError: (msg) => setWebglError(msg),
      });
      engineRef.current = engine;
      setWebglError(null);

      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      console.error("Failed to initialize 3D warehouse WebGL:", err);
      setWebglError(
        isThai
          ? "ไม่สามารถเปิดโหมดแสดงผล WebGL 3D บนเบราว์เซอร์นี้ได้"
          : "WebGL 3D rendering is unavailable on this browser."
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push live layout updates immediately whenever stock/SAP/group changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setLayout(layout, filterState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  // Push filter & selection updates without rebuilding geometry
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setFilter(filterState);
  }, [filterState]);

  // Sync Crane Demo toggle
  useEffect(() => {
    engineRef.current?.setCraneDemo(craneDemoEnabled);
  }, [craneDemoEnabled]);

  // When a cross-building Batch Search switched building groups, focus once new layout arrives (without opening detail popup)
  useEffect(() => {
    if (!pendingFocusBatch) return;
    const match = layout.occupiedSlots.find(
      (s) =>
        s.coil &&
        (String(s.coil.batch || "").toUpperCase() === pendingFocusBatch ||
          String(s.coil.coilNo || "").toUpperCase() === pendingFocusBatch)
    );
    if (match) {
      setSelectedSlotKey(null);
      setFocusedSlotKey(match.slotKey);
      engineRef.current?.focusOnSlot(match);
      setPendingFocusBatch(null);
    }
  }, [layout, pendingFocusBatch]);

  // Reset camera & filters cleanly when switching building groups manually
  const handleSelectGroup = (groupId: BuildingGroupId) => {
    if (groupId === selectedGroupId) return;
    setSelectedGroupId(groupId);
    setDoorFilter("ALL");
    setRowFilter("ALL");
    setLevelFilter("ALL");
    setOnlyPendingSap(false);
    setSelectedSlotKey(null);
    setFocusedSlotKey(null);
    setSearchFeedback(null);
    setActiveCameraPreset("isometric");
    setTimeout(() => {
      engineRef.current?.applyCameraPreset("isometric");
    }, 60);
  };

  const handleCameraPreset = (preset: CameraPreset) => {
    setActiveCameraPreset(preset === "reset" ? "isometric" : preset);
    if (preset === "reset") {
      setDoorFilter("ALL");
      setRowFilter("ALL");
      setLevelFilter("ALL");
      setOnlyPendingSap(false);
      setSelectedSlotKey(null);
      setFocusedSlotKey(null);
      setSearchFeedback(null);
    }
    engineRef.current?.applyCameraPreset(preset);
  };

  const focusCoilRecord = (coil: CoilStockRecord) => {
    const parsed = parseCoilLocationTo3D(coil.location);
    const batchUpper = String(coil.batch || "").toUpperCase();

    // Hide dropdown & close any open detail inspector so the 3D Layout stays unobstructed
    setIsSearchDropdownOpen(false);
    setSelectedSlotKey(null);

    // Clear restrictive filters so the found coil is never dimmed
    setDoorFilter("ALL");
    setRowFilter("ALL");
    setLevelFilter("ALL");
    setOnlyPendingSap(false);

    if (parsed.groupId !== selectedGroupId) {
      setSelectedGroupId(parsed.groupId);
      setPendingFocusBatch(batchUpper);
      setSearchFeedback({
        type: "found",
        message: isThai
          ? `พบ Batch ${coil.batch} ที่อาคาร ${parsed.door} แถว ${parsed.row} — สลับกลุ่มอาคารและซูมโฟกัสแล้ว`
          : `Found ${coil.batch} at ${parsed.door}/${parsed.row} — switched bay & focused`,
      });
      return;
    }

    const slot = layout.occupiedSlots.find(
      (s) => s.coil && String(s.coil.batch || "").toUpperCase() === batchUpper
    );
    if (slot) {
      setFocusedSlotKey(slot.slotKey);
      engineRef.current?.focusOnSlot(slot);
      setSearchFeedback({
        type: "found",
        message: isThai
          ? `โฟกัส Batch ${coil.batch} · ประตู ${slot.door} แถว ${slot.row}${parsed.zone ? ` โซน ${parsed.zone}` : ` ชั้น L${slot.level} ช่อง S${slot.slotIndex}`}`
          : `Focused ${coil.batch} at Door ${slot.door} Row ${slot.row}${parsed.zone ? ` Zone ${parsed.zone}` : ` L${slot.level}`}`,
      });
    }
  };

  const handleBatchSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSearchDropdownOpen(false);
    const q = searchQuery.trim().toUpperCase();
    if (!q) {
      setSearchFeedback(null);
      return;
    }

    // Exact match first, then partial match (prefer coils with scanned Location)
    const exactLocated = locatedCoils.find(
      (c) =>
        String(c.batch || "").toUpperCase() === q ||
        String(c.coilNo || "").toUpperCase() === q
    );
    const partialLocated =
      exactLocated ||
      locatedCoils.find(
        (c) =>
          String(c.batch || "").toUpperCase().includes(q) ||
          String(c.coilNo || "").toUpperCase().includes(q)
      );

    if (partialLocated) {
      focusCoilRecord(partialLocated);
      return;
    }

    // Check if the batch exists in uploaded SAP stock without a scanned Location yet
    const unscannedMatch = activeCoils.find(
      (c) =>
        String(c.batch || "").toUpperCase() === q ||
        String(c.coilNo || "").toUpperCase() === q ||
        String(c.batch || "").toUpperCase().includes(q) ||
        String(c.coilNo || "").toUpperCase().includes(q)
    );

    if (unscannedMatch) {
      setSearchFeedback({
        type: "not_found",
        message: isThai
          ? `พบ Batch "${unscannedMatch.batch}" ในสต๊อก SAP แต่ยังไม่ได้สแกนรับเข้า Layout (Location)`
          : `Batch "${unscannedMatch.batch}" is in SAP stock but has no scanned Location yet`,
      });
      return;
    }

    setSearchFeedback({
      type: "not_found",
      message: isThai
        ? `ไม่พบรหัส "${q}" ในสต๊อกคลังเหล็กม้วนปัจจุบัน`
        : `Batch "${q}" not found in active coil stock`,
    });
  };

  const utilizationPct =
    layout.stats.totalFloorCount > 0
      ? Math.min(
          100,
          Math.round(
            ((layout.stats.totalFloorCount - layout.stats.emptyFloorCount) /
              layout.stats.totalFloorCount) *
              100
          )
        )
      : 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
      {/* Top Bar: Building Group Switcher + Live Batch Search + Live Bay KPIs */}
      <div className="shrink-0 bg-[#0d1629] border border-[#1e3154] rounded-[6px] p-1.5 shadow-xs flex flex-wrap items-center justify-between gap-1.5">
        {/* 4 Building Group Tabs */}
        <div className="flex flex-wrap items-center gap-1">
          {BUILDING_GROUPS.map((grp) => {
            const info = groupCounts[grp.id];
            const active = grp.id === selectedGroupId;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => handleSelectGroup(grp.id)}
                className={`inline-flex items-center gap-1.5 h-[28px] px-2.5 rounded-[4px] !text-[11px] font-semibold leading-none border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-blue-600 text-white border-blue-400 shadow-xs"
                    : "bg-[#13203b] text-slate-300 border-[#22365c] hover:bg-[#1a2b4f] hover:text-white"
                }`}
              >
                <Building2 size={12} className="shrink-0" />
                <span>{isThai ? grp.labelTh : grp.labelEn}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-[3px] text-[9.5px] font-bold leading-none ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-[#0a1222] text-sky-300"
                  }`}
                >
                  {info.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Batch Search & Zoom-to-Focus */}
        <div className="relative flex-1 min-w-[210px] max-w-md">
          <form onSubmit={handleBatchSearchSubmit} className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setIsSearchDropdownOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchDropdownOpen(true);
                  if (!e.target.value.trim()) setSearchFeedback(null);
                }}
                placeholder={
                  isThai
                    ? "ค้นหา Batch / Coil No. เพื่อซูมโฟกัส 3D..."
                    : "Search Batch / Coil No. to focus..."
                }
                className="w-full h-[28px] pl-8 pr-6 rounded-[4px] bg-[#091020] border border-[#253b63] !text-[11.5px] text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-purple-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setIsSearchDropdownOpen(false);
                    setSearchFeedback(null);
                    setFocusedSlotKey(null);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Clear search"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[4px] bg-purple-600 hover:bg-purple-500 text-white !text-[11px] font-semibold leading-none cursor-pointer transition-colors whitespace-nowrap"
            >
              <Crosshair size={12} />
              <span>{isThai ? "ซูมโฟกัส" : "Focus"}</span>
            </button>
          </form>

          {/* Instant Search Suggestions Dropdown */}
          {isSearchDropdownOpen && searchSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-[#0d1629] border border-[#2a426d] rounded-[6px] shadow-xl overflow-hidden">
              {searchSuggestions.map((coil) => {
                const parsed = parseCoilLocationTo3D(coil.location);
                return (
                  <button
                    key={coil.id}
                    type="button"
                    onClick={() => {
                      setSearchQuery(coil.batch);
                      setIsSearchDropdownOpen(false);
                      focusCoilRecord(coil);
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-[#192949] text-[11.5px] border-b border-[#1b2d4d] last:border-b-0 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-slate-100 truncate">
                        {coil.batch}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {coil.grade && coil.grade !== "-" ? coil.grade : "รอ SAP"} ·{" "}
                        {Number(coil.weightKg || 0).toLocaleString()} kg
                      </div>
                    </div>
                    <span className="px-1.5 py-0.5 rounded-[3px] bg-blue-500/20 text-sky-300 font-bold text-[10px] shrink-0">
                      {parsed.door}/{parsed.row}{parsed.zone ? `/${parsed.zone}` : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Live Bay Metrics (Unified Compact Strip) */}
        <div className="inline-flex items-center rounded-[4px] bg-[#13203b] border border-[#22365c] divide-x divide-[#22365c] text-[11px] font-semibold text-slate-200">
          <div className="h-[28px] px-2.5 flex items-center gap-1.5 whitespace-nowrap">
            <Package size={12} className="text-sky-400" />
            <span className="font-mono tabular-nums">
              {layout.stats.totalCoils.toLocaleString()}{" "}
              <span className="font-sans text-slate-400">{isThai ? "ม้วน" : "coils"}</span>
            </span>
          </div>
          <div className="h-[28px] px-2.5 flex items-center gap-1.5 whitespace-nowrap">
            <Scale size={12} className="text-emerald-400" />
            <span className="font-mono tabular-nums">
              {layout.stats.totalWeightTons.toFixed(2)}{" "}
              <span className="font-sans text-slate-400">{isThai ? "ตัน" : "t"}</span>
            </span>
          </div>
          <div className="hidden xl:flex h-[28px] px-2.5 items-center gap-1.5 whitespace-nowrap">
            <Box size={12} className="text-amber-400" />
            <span className="tabular-nums">
              {isThai ? "ใช้งานฐาน" : "Floor"} {utilizationPct}%
            </span>
          </div>
        </div>
      </div>

      {/* Inline Search Feedback Strip (if any) */}
      {searchFeedback && (
        <div
          className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between border ${
            searchFeedback.type === "found"
              ? "bg-purple-950/80 border-purple-500/50 text-purple-200"
              : "bg-red-950/80 border-red-500/50 text-red-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {searchFeedback.type === "found" ? (
              <Crosshair size={14} className="text-purple-400 shrink-0" />
            ) : (
              <AlertTriangle size={14} className="text-red-400 shrink-0" />
            )}
            <span>{searchFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setSearchFeedback(null)}
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* =====================================================================
          MAIN 3D VIEWPORT CONTAINER (Fits remaining screen height, zero overflow)
         ===================================================================== */}
      <div className="relative flex-1 min-h-0 w-full rounded-[6px] overflow-hidden border border-[#1e3154] bg-[#0b1324] shadow-md select-none">
        {/* WebGL Canvas Mount */}
        <div ref={canvasHostRef} className="absolute inset-0 w-full h-full overflow-hidden" />

        {/* Graceful Fallback if WebGL unavailable */}
        {webglError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0b1324] text-slate-200 p-6 text-center gap-3">
            <AlertTriangle size={34} className="text-amber-400" />
            <p className="text-sm font-bold">{webglError}</p>
            <p className="text-xs text-slate-400 max-w-md">
              {isThai
                ? "กรุณาตรวจสอบการเปิดใช้งาน Hardware Acceleration หรือรีโหลดหน้าเพื่อกู้คืนฉาก 3 มิติ"
                : "Please enable hardware acceleration or reload the page to restore 3D view."}
            </p>
          </div>
        )}

        {/* Top-Left Compact Building Title Badge */}
        <div className="absolute top-3 left-3 z-10 pointer-events-none flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-[#0d1629]/95 border border-[#23375e] text-slate-100 shadow-md">
            <div className="text-xs font-extrabold tracking-wide flex items-center gap-2">
              <span>{isThai ? layout.group.labelTh : layout.group.labelEn}</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {isCloudLoading
                  ? isThai
                    ? "กำลังโหลด..."
                    : "Syncing..."
                  : isThai
                  ? "อัปเดตเรียลไทม์"
                  : "Live Sync"}
              </span>
            </div>
            <div className="text-[10.5px] text-slate-400 mt-0.5">
              {isThai
                ? `ประตู: ${layout.doors.join(", ")} · แถวละ ${layout.group.baseSlotsPerRow} ฐาน · สูงสุด ${MAX_STACK_LEVEL} ชั้น (${getMaxCoilsPerRow(layout.group.baseSlotsPerRow)} ม้วน/แถว) · ว่าง ${layout.stats.emptyFloorCount}/${layout.stats.totalFloorCount} ช่องฐาน`
                : `Doors: ${layout.doors.join(", ")} · ${layout.group.baseSlotsPerRow} base/row · Max ${MAX_STACK_LEVEL} levels (${getMaxCoilsPerRow(layout.group.baseSlotsPerRow)}/row) · Empty ${layout.stats.emptyFloorCount}/${layout.stats.totalFloorCount}`}
            </div>
          </div>
        </div>

        {/* Right Floating Inspector Card (when a coil or floor slot is selected) */}
        {selectedSlot && (
          <div className="absolute top-3 right-3 z-20 w-80 max-w-[calc(100%-24px)] max-h-[calc(100%-24px)] overflow-y-auto bg-[#0d1629]/95 border border-[#2b426d] rounded-xl shadow-2xl text-slate-100">
            <div className="px-3.5 py-2.5 bg-[#13203b] border-b border-[#23375e] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    STATUS_BADGE_META[selectedSlot.status].dotClass
                  }`}
                />
                <span className="text-xs font-extrabold truncate">
                  {selectedSlot.coil
                    ? selectedSlot.coil.batch
                    : `${isThai ? "ช่องว่าง" : "Empty Slot"} ${selectedSlot.door}/R${selectedSlot.row}-S${selectedSlot.slotIndex}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedSlotKey(null);
                  setFocusedSlotKey(null);
                }}
                className="p-1 rounded hover:bg-[#1e3259] text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close inspector"
              >
                <X size={14} />
              </button>
            </div>

            <div className="p-3.5 space-y-3 text-xs">
              {/* Status Badge + 3D Coordinate */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span
                  className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${
                    STATUS_BADGE_META[selectedSlot.status].badgeClass
                  }`}
                >
                  {isThai
                    ? STATUS_BADGE_META[selectedSlot.status].labelTh
                    : STATUS_BADGE_META[selectedSlot.status].labelEn}
                </span>
                <span className="text-[10.5px] font-mono font-bold text-sky-300 flex items-center gap-1">
                  <MapPin size={11} />
                  {selectedSlot.door}/R{selectedSlot.row} · L{selectedSlot.level} · S
                  {selectedSlot.slotIndex}
                </span>
              </div>

              {selectedSlot.coil ? (
                <>
                  <div className="grid grid-cols-2 gap-2 bg-[#091121] border border-[#1d3054] rounded-lg p-2.5">
                    <div>
                      <div className="text-[10px] text-slate-400">
                        {isThai ? "รหัส Batch" : "Batch No."}
                      </div>
                      <div className="font-mono font-extrabold text-white">
                        {selectedSlot.coil.batch}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">
                        {isThai ? "Coil No." : "Coil No."}
                      </div>
                      <div className="font-mono font-bold text-slate-200 truncate">
                        {selectedSlot.coil.coilNo || "-"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">
                        {isThai ? "น้ำหนัก" : "Weight"}
                      </div>
                      <div className="font-bold text-emerald-300">
                        {Number(selectedSlot.coil.weightKg || 0).toLocaleString()} kg
                        <span className="text-[10px] text-slate-400 ml-1">
                          ({(Number(selectedSlot.coil.weightKg || 0) / 1000).toFixed(2)} t)
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">
                        {isThai ? "เกรดเหล็ก" : "Grade"}
                      </div>
                      <div className="font-bold text-slate-100">
                        {selectedSlot.coil.grade || "-"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">
                        {isThai ? "หนา × กว้าง (mm)" : "Thick × Width"}
                      </div>
                      <div className="font-bold text-slate-200">
                        {selectedSlot.coil.certThickness || "-"} ×{" "}
                        {selectedSlot.coil.width || "-"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">
                        {isThai ? "ผู้ผลิต / Location" : "Mill / Loc"}
                      </div>
                      <div className="font-bold text-slate-200 truncate">
                        {selectedSlot.coil.manufacturer || "-"} ·{" "}
                        {selectedSlot.coil.location || "-"}
                      </div>
                    </div>
                  </div>

                  {/* SAP & Staging Info */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {isThai ? "ข้อมูล SAP:" : "SAP Status:"}
                      </span>
                      {selectedSlot.isPendingSap ? (
                        <span className="text-amber-300 font-bold flex items-center gap-1">
                          <AlertTriangle size={12} />
                          {isThai ? "รอข้อมูล SAP" : "Pending SAP"}
                        </span>
                      ) : (
                        <span className="text-emerald-300 font-bold flex items-center gap-1">
                          <CheckCircle2 size={12} />
                          {isThai ? "เชื่อมข้อมูล SAP แล้ว" : "SAP Matched"}
                        </span>
                      )}
                    </div>

                    {selectedSlot.level >= 2 && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-400/35 text-[11px] text-indigo-200 font-semibold flex items-center justify-between gap-2">
                        <span>
                          {isThai
                            ? `ฐานรองรับ (ชั้น ${selectedSlot.level - 1}):`
                            : `Base Support (L${selectedSlot.level - 1}):`}
                        </span>
                        <span className="font-mono font-bold text-indigo-300">
                          {isThai
                            ? `ลูกที่ ${selectedSlot.slotIndex} & ลูกที่ ${selectedSlot.slotIndex + 1}`
                            : `#${selectedSlot.slotIndex} & #${selectedSlot.slotIndex + 1}`}
                        </span>
                      </div>
                    )}

                    {selectedSlot.coil.status === "staged" && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-orange-500/15 border border-orange-500/40 text-[11px] text-orange-200 font-semibold">
                        {isThai ? "จองเตรียมเบิก:" : "Staged Order:"}{" "}
                        <span className="font-mono font-bold">
                          {selectedSlot.coil.stagedOrderNo || "-"}
                        </span>
                        {selectedSlot.coil.stagedMachineId && (
                          <span className="ml-1.5 text-orange-300">
                            ({selectedSlot.coil.stagedMachineId})
                          </span>
                        )}
                      </div>
                    )}

                    {selectedSlot.coil.remark && (
                      <div className="text-[11px] text-slate-300 bg-[#091121] px-2.5 py-1.5 rounded border border-[#1e3154]">
                        {selectedSlot.coil.remark}
                      </div>
                    )}

                    <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1">
                      <span>{isThai ? "อัปเดตล่าสุด:" : "Updated:"}</span>
                      <span className="font-mono">
                        {selectedSlot.coil.updatedAt ||
                          selectedSlot.coil.scanTimestamp ||
                          "-"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.focusOnSlot(selectedSlot)}
                    className="w-full h-[28px] px-3 rounded-[4px] bg-purple-600 hover:bg-purple-500 text-white !text-[11px] font-semibold leading-none flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Crosshair size={12} />
                    <span>{isThai ? "ซูมเข้าใกล้ม้วนนี้" : "Zoom to Coil"}</span>
                  </button>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="bg-[#091121] border border-[#1d3054] rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {isThai ? "พิกัดช่องจัดเก็บ:" : "Slot Coordinate:"}
                      </span>
                      <span className="font-mono font-bold text-emerald-300">
                        {selectedSlot.door}/{selectedSlot.row}/1/{selectedSlot.slotIndex}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {isThai ? "ม้วนในแถวนี้ปัจจุบัน:" : "Coils in Row:"}
                      </span>
                      <span className="font-bold text-slate-100 flex items-center gap-1">
                        <Layers size={12} className="text-sky-400" />
                        {selectedRowCoilCount} {isThai ? "ม้วน" : "coils"}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed m-0">
                    {isThai
                      ? `ช่องฐานชั้นที่ 1 นี้พร้อมรับเข้าเหล็กม้วนใหม่ (${selectedSlot.door}/${selectedSlot.row}/1/${selectedSlot.slotIndex}) สามารถวางซ้อนได้สูงสุด ${MAX_STACK_LEVEL} ชั้น โดยชั้นที่ 2–${MAX_STACK_LEVEL} ลูกลำดับ k ต้องมีฐานชั้นล่างลูกที่ k และ k+1 รองรับครบทั้ง 2 ลูก`
                      : `Floor saddle ready for inbound (${selectedSlot.door}/${selectedSlot.row}/1/${selectedSlot.slotIndex}). Supports up to ${MAX_STACK_LEVEL} levels; upper slot k requires lower coils #k and #(k+1).`}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===================================================================
            BOTTOM COLLAPSIBLE 3D CONTROL DOCK (Faithful to Reference Image)
           =================================================================== */}
        <div className="absolute left-2.5 right-2.5 bottom-2.5 z-20 flex flex-col items-start gap-1.5 pointer-events-none max-h-[calc(100%-20px)]">
          {/* Collapse / Expand Toggle */}
          <button
            type="button"
            onClick={() => setDockVisible((v) => !v)}
            className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-[4px] bg-[#0d1629]/95 hover:bg-[#152442] border border-[#273d66] text-slate-200 !text-[11px] font-semibold leading-none shadow-md cursor-pointer transition-colors"
          >
            {dockVisible ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
            <span>
              {dockVisible
                ? isThai
                  ? "ซ่อนแถบควบคุม 3D"
                  : "Hide 3D Controls"
                : isThai
                ? "แสดงแถบควบคุม 3D"
                : "Show 3D Controls"}
            </span>
          </button>

          {/* Main Dock Panel */}
          {dockVisible && (
            <div className="pointer-events-auto w-full max-h-[55vh] overflow-y-auto bg-[#0d1629]/95 border border-[#24385f] rounded-[6px] px-2.5 py-1.5 shadow-2xl space-y-1.5">
              {/* Row 1: Camera Presets (Left) + Compact Filters, Pending SAP, Crane Demo, Color Legend Toggle (Right) */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                {/* Camera Presets */}
                <div className="inline-flex items-center bg-[#091020] border border-[#1f3255] rounded-[4px] p-0.5 gap-0.5">
                  {(
                    [
                      { id: "isometric", label: "Isometric" },
                      { id: "top", label: "Top" },
                      { id: "front", label: "Front" },
                      { id: "side", label: "Side" },
                    ] as Array<{ id: CameraPreset; label: string }>
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => handleCameraPreset(cam.id)}
                      className={`h-[24px] px-2 rounded-[3px] !text-[10.5px] font-semibold leading-none transition-colors cursor-pointer ${
                        activeCameraPreset === cam.id
                          ? "bg-[#1e3358] text-white border border-[#38578f]"
                          : "text-slate-300 hover:text-white hover:bg-[#142340] border border-transparent"
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleCameraPreset("reset")}
                    className="inline-flex items-center gap-1 h-[24px] px-2 rounded-[3px] !text-[10.5px] font-semibold leading-none text-slate-300 hover:text-white hover:bg-[#142340] cursor-pointer transition-colors"
                  >
                    <RotateCcw size={10} />
                    <span>Reset</span>
                  </button>
                </div>

                {/* Filters + Pending SAP + Crane Demo + Legend Toggle */}
                <div className="flex flex-wrap items-center gap-1">
                  {/* Door Filter */}
                  <select
                    value={doorFilter}
                    onChange={(e) => setDoorFilter(e.target.value)}
                    aria-label="Filter by Door"
                    className="h-[26px] px-2 rounded-[4px] bg-[#091020] border border-[#243961] !text-[11px] font-semibold text-slate-200 focus:outline-none focus:border-blue-400 cursor-pointer"
                  >
                    <option value="ALL">
                      {isThai ? "Door ทั้งหมด" : "All Doors"}
                    </option>
                    {layout.doors.map((d) => (
                      <option key={d} value={d}>
                        Door {d}
                      </option>
                    ))}
                  </select>

                  {/* Row Filter */}
                  <select
                    value={rowFilter}
                    onChange={(e) => setRowFilter(e.target.value)}
                    aria-label="Filter by Row"
                    className="h-[26px] px-2 rounded-[4px] bg-[#091020] border border-[#243961] !text-[11px] font-semibold text-slate-200 focus:outline-none focus:border-blue-400 cursor-pointer"
                  >
                    <option value="ALL">
                      {isThai ? "Row ทั้งหมด" : "All Rows"}
                    </option>
                    {layout.rows.map((r) => (
                      <option key={r} value={String(r)}>
                        Row {r}
                      </option>
                    ))}
                  </select>

                  {/* Level Filter */}
                  <select
                    value={levelFilter}
                    onChange={(e) => setLevelFilter(e.target.value)}
                    aria-label="Filter by Level"
                    className="h-[26px] px-2 rounded-[4px] bg-[#091020] border border-[#243961] !text-[11px] font-semibold text-slate-200 focus:outline-none focus:border-blue-400 cursor-pointer"
                  >
                    <option value="ALL">
                      {isThai ? "Level ทั้งหมด" : "All Levels"}
                    </option>
                    {layout.levels.map((lv) => (
                      <option key={lv} value={String(lv)}>
                        Level {lv}
                      </option>
                    ))}
                  </select>

                  {/* Base Coils Per Row Stepper (Expandable 6..30 coils/row) */}
                  <div
                    className="inline-flex items-center gap-1 h-[26px] px-1.5 rounded-[4px] bg-[#091020] border border-[#243961] text-[11px] text-slate-200"
                    title={
                      isThai
                        ? "ปรับจำนวนม้วนฐานชั้นที่ 1 ต่อ 1 แถว (ขยายได้ 6 - 30 ลูก/แถว)"
                        : "Adjust Level 1 base coils per row (6 - 30 coils/row)"
                    }
                  >
                    <span className="text-[10.5px] font-semibold text-slate-400 whitespace-nowrap">
                      {isThai ? "ฐาน/แถว:" : "Base/Row:"}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUpdateBaseSlots(effectiveBaseSlotsPerRow - 1)}
                      disabled={effectiveBaseSlotsPerRow <= MIN_BASE_SLOTS_PER_ROW}
                      className="w-4 h-4 rounded-[3px] bg-[#13203b] hover:bg-[#1e3358] disabled:opacity-40 text-slate-200 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                      aria-label="Decrease coils per row"
                    >
                      <Minus size={10} />
                    </button>
                    <select
                      value={effectiveBaseSlotsPerRow}
                      onChange={(e) => handleUpdateBaseSlots(Number(e.target.value))}
                      aria-label="Coils per row"
                      className="bg-transparent text-[11px] font-mono font-bold text-emerald-300 focus:outline-none cursor-pointer px-0.5"
                    >
                      {Array.from(
                        { length: MAX_BASE_SLOTS_PER_ROW - MIN_BASE_SLOTS_PER_ROW + 1 },
                        (_, i) => MIN_BASE_SLOTS_PER_ROW + i
                      ).map((n) => (
                        <option key={n} value={n} className="bg-[#091020] text-slate-100">
                          {n} {isThai ? "ลูก" : "coils"}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleUpdateBaseSlots(effectiveBaseSlotsPerRow + 1)}
                      disabled={effectiveBaseSlotsPerRow >= MAX_BASE_SLOTS_PER_ROW}
                      className="w-4 h-4 rounded-[3px] bg-[#13203b] hover:bg-[#1e3358] disabled:opacity-40 text-slate-200 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                      aria-label="Increase coils per row"
                    >
                      <Plus size={10} />
                    </button>
                  </div>

                  {/* Pending SAP Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setOnlyPendingSap((v) => !v)}
                    className={`inline-flex items-center gap-1 h-[26px] px-2 rounded-[4px] !text-[10.5px] font-semibold leading-none border cursor-pointer transition-colors whitespace-nowrap ${
                      onlyPendingSap
                        ? "bg-amber-500 text-slate-950 border-amber-300"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/45 hover:bg-amber-500/25"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        onlyPendingSap ? "bg-slate-950" : "bg-amber-400"
                      }`}
                    />
                    <span>
                      {isThai
                        ? `รอข้อมูล SAP (${layout.stats.pendingSapCount})`
                        : `Pending SAP (${layout.stats.pendingSapCount})`}
                    </span>
                  </button>

                  {/* Crane Demo (Visual Only) Toggle */}
                  <button
                    type="button"
                    onClick={() => setCraneDemoEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1 h-[26px] px-2 rounded-[4px] !text-[10.5px] font-semibold leading-none border cursor-pointer transition-colors whitespace-nowrap ${
                      craneDemoEnabled
                        ? "bg-yellow-500 text-slate-950 border-yellow-300"
                        : "bg-[#111e38] text-slate-200 border-[#2b426d] hover:bg-[#1a2c4f]"
                    }`}
                  >
                    {craneDemoEnabled ? (
                      <Square size={9} className="fill-current" />
                    ) : (
                      <Play size={9} />
                    )}
                    <span>Crane Demo</span>
                  </button>

                  {/* Compact Toggle Button for Color Status Legend */}
                  <button
                    type="button"
                    onClick={() => setLegendVisible((v) => !v)}
                    aria-expanded={legendVisible}
                    className={`inline-flex items-center gap-1 h-[26px] px-2 rounded-[4px] !text-[10.5px] font-semibold leading-none border cursor-pointer transition-colors whitespace-nowrap ${
                      legendVisible
                        ? "bg-sky-500/20 text-sky-200 border-sky-400/50"
                        : "bg-[#111e38] text-slate-300 border-[#2b426d] hover:bg-[#1a2c4f] hover:text-white"
                    }`}
                    title={
                      isThai
                        ? "เปิด/ปิดคำอธิบายสถานะสี"
                        : "Toggle color status legend"
                    }
                  >
                    <Info size={11} className="shrink-0 text-sky-400" />
                    <span>{isThai ? "สถานะสี" : "Legend"}</span>
                    {legendVisible ? (
                      <ChevronUp size={11} className="shrink-0" />
                    ) : (
                      <ChevronDown size={11} className="shrink-0" />
                    )}
                  </button>
                </div>
              </div>

              {/* Row 2 (Collapsible, hidden by default): Color Status Legend + Helper Hint */}
              {legendVisible && (
                <div className="space-y-1.5 pt-1.5 border-t border-[#1b2c4c]">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px]">
                    {(
                      [
                        {
                          color: "bg-emerald-500",
                          code: "EMPTY",
                          text: isThai ? "ว่างพร้อมจัดเก็บ" : "Available",
                        },
                        {
                          color: "bg-blue-500",
                          code: "OCCUPIED",
                          text: isThai ? "มีเหล็กม้วนจัดเก็บ" : "Stored Coil",
                        },
                        {
                          color: "bg-orange-500",
                          code: "RESERVED",
                          text: isThai ? "จองตำแหน่ง (Active)" : "Staged / Reserved",
                        },
                        {
                          color: "bg-red-500",
                          code: "BLOCKED",
                          text: isThai ? "ปิดใช้งาน / กักกัน" : "Blocked / Hold",
                        },
                        {
                          color: "bg-purple-500",
                          code: "RECOMMENDED / FOCUS",
                          text: isThai ? "ตำแหน่งที่เลือก / ค้นพบ" : "Selected / Found",
                        },
                        {
                          color: "bg-amber-400",
                          code: "PENDING SAP",
                          text: isThai ? "รอข้อมูล SAP" : "Pending SAP",
                        },
                      ] as const
                    ).map((item) => (
                      <div key={item.code} className="inline-flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${item.color}`} />
                        <span className="font-extrabold text-slate-100">{item.code}</span>
                        <span className="text-slate-400">{item.text}</span>
                      </div>
                    ))}
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    {isThai
                      ? "คลิกตำแหน่งหรือม้วนเหล็กเพื่อดูรายละเอียด · ลากเพื่อหมุนมุมมอง · เลื่อนลูกกลิ้งเพื่อซูมเข้า-ออก"
                      : "Click any slot or steel coil to inspect details · Drag to orbit · Scroll to zoom"}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
