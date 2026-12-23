export type CoilStockDisplayStatus =
  | "available"
  | "pending_inbound"
  | "waiting_sap"
  | "staged"
  | "issued";

export interface CoilStockStatusRecordLike {
  status?: string;
  location?: string | null;
  coilNo?: string | null;
  heatNo?: string | null;
  grade?: string | null;
  certThickness?: string | number | null;
  targetThickness?: string | number | null;
  width?: string | number | null;
  manufacturer?: string | null;
  storageLocation?: string | null;
  weightKg?: number | string | null;
  actualWeightKg?: number | string | null;
  conditionText?: string | null;
  usageType?: string | null;
  stagedMachineId?: string | null;
}

function hasMeaningfulText(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const trimmed = String(val).trim();
  return Boolean(trimmed && trimmed !== "-" && trimmed !== "—");
}

function hasValidThickness(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const raw = String(val).replace(/,/g, "").replace(/\s*mm$/i, "").trim();
  if (!raw || raw === "-") return false;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 && num < 200;
}

function hasValidWidth(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const raw = String(val).replace(/,/g, "").replace(/\s*mm$/i, "").trim();
  if (!raw || raw === "-") return false;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 && num < 10000;
}

export function hasScannedCoilLayout(location?: string | null): boolean {
  return hasMeaningfulText(location);
}

export function hasCoilSapDetailFields(record: CoilStockStatusRecordLike): boolean {
  const hasCoilOrHeat =
    hasMeaningfulText(record.coilNo) || hasMeaningfulText(record.heatNo);
  const hasGrade = hasMeaningfulText(record.grade);
  const hasSpec =
    hasValidThickness(record.certThickness) ||
    hasValidThickness(record.targetThickness) ||
    hasValidWidth(record.width);
  const hasMillOrSloc =
    hasMeaningfulText(record.manufacturer) ||
    hasMeaningfulText(record.storageLocation);
  const hasWeight =
    (Number(record.weightKg) || 0) > 0 || (Number(record.actualWeightKg) || 0) > 0;
  const hasConditionOrUsage =
    hasMeaningfulText(record.conditionText) || hasMeaningfulText(record.usageType);

  return (
    hasCoilOrHeat ||
    hasGrade ||
    hasSpec ||
    hasMillOrSloc ||
    hasWeight ||
    hasConditionOrUsage
  );
}

export function resolveCoilStockDisplayStatus(
  record: CoilStockStatusRecordLike
): CoilStockDisplayStatus {
  if (record.status === "issued") return "issued";
  if (record.status === "staged") return "staged";

  if (!hasScannedCoilLayout(record.location)) {
    return "pending_inbound";
  }

  if (!hasCoilSapDetailFields(record)) {
    return "waiting_sap";
  }

  return "available";
}

export function getCoilStockDisplayStatusLabel(
  record: CoilStockStatusRecordLike,
  isThai: boolean
): string {
  const displayStatus = resolveCoilStockDisplayStatus(record);
  switch (displayStatus) {
    case "pending_inbound":
      return isThai ? "รอรับเข้า" : "Pending Inbound";
    case "waiting_sap":
      return isThai ? "รอข้อมูลSAP" : "Waiting SAP";
    case "staged":
      return isThai
        ? `เตรียมเบิก (${record.stagedMachineId || ""})`
        : "Staged";
    case "issued":
      return isThai ? "จ่ายออกแล้ว" : "Issued";
    case "available":
    default:
      return isThai ? "พร้อมใช้" : "Available";
  }
}
