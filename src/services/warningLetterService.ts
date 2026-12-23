/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { d1FetchJson } from "./d1AdminClient";
import { addDaysToYmd, formatLocalYmd, parseLocalYmd } from "./weeklyShiftScheduleService";

export const WMS_WARNING_LETTERS_COLLECTION = "wms_warning_letters";
export const WMS_WARNING_LETTER_FILES_COLLECTION = "wms_warning_letter_files";
const STORAGE_CACHE_KEY = "tmt_wms_warning_letters_cache_v1";

export const MAX_WARNING_PDF_BYTES = 5 * 1024 * 1024; // 5 MB
const PDF_BASE64_CHUNK_SIZE = 440000; // safely below 480,000 rule limit & Firestore 1 MiB doc limit

export type WarningLevel =
  | "verbal"
  | "written_1"
  | "written_2"
  | "final"
  | "suspension";

export type WarningRecordStatus = "active" | "revoked";

export type ComputedWarningLifecycle =
  | "active"
  | "expiring_soon"
  | "expired"
  | "revoked";

export interface WarningLetterRecord {
  id: string;
  warningNo: string;
  employeeId: string;
  employeeName: string;
  department: string;
  jobPosition?: string;
  warningLevel: WarningLevel;
  category: string;
  subject: string;
  description?: string;
  incidentDate: string; // YYYY-MM-DD
  issueDate: string; // YYYY-MM-DD
  validityDays: number; // Default 365 days (1 year per Thai Labor Protection Act)
  expiryDate: string; // YYYY-MM-DD
  issuedBy: string;
  status: WarningRecordStatus;
  hasPdf: boolean;
  pdfFileName?: string;
  pdfFileSize?: number;
  pdfChunkCount?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

interface WarningLetterFileChunkDoc {
  id: string;
  warningId: string;
  chunkIndex: number;
  totalChunks: number;
  fileName: string;
  mimeType: "application/pdf";
  data: string;
  updatedAt: string;
}

export const WARNING_LEVEL_OPTIONS: ReadonlyArray<{
  value: WarningLevel;
  labelTh: string;
  shortTh: string;
  rank: number;
}> = [
  { value: "verbal", labelTh: "ตักเตือนด้วยวาจา (บันทึกประวัติ)", shortTh: "ตักเตือนวาจา", rank: 1 },
  { value: "written_1", labelTh: "หนังสือเตือนครั้งที่ 1", shortTh: "ใบเตือนครั้งที่ 1", rank: 2 },
  { value: "written_2", labelTh: "หนังสือเตือนครั้งที่ 2", shortTh: "ใบเตือนครั้งที่ 2", rank: 3 },
  { value: "final", labelTh: "หนังสือเตือนครั้งสุดท้าย", shortTh: "ใบเตือนครั้งสุดท้าย", rank: 4 },
  { value: "suspension", labelTh: "พักงาน / โทษทางวินัยขั้นสูง", shortTh: "พักงาน", rank: 5 },
];

export const WARNING_CATEGORY_OPTIONS: readonly string[] = [
  "มาสาย / ขาดงานโดยไม่แจ้งล่วงหน้า",
  "ความปลอดภัยและอุปกรณ์ป้องกัน (Safety / PPE)",
  "ขับขี่รถยก / รถลากไม่ปลอดภัยหรือเกิดอุบัติเหตุ",
  "ปฏิบัติงานผิดขั้นตอน / ทำให้สินค้าหรือทรัพย์สินเสียหาย",
  "วินัยและกฎระเบียบข้อบังคับบริษัท",
  "ละทิ้งหน้าที่ / ไม่ปฏิบัติตามคำสั่งผู้บังคับบัญชา",
  "อื่นๆ",
];

export const WARNING_VALIDITY_PRESETS: ReadonlyArray<{
  days: number;
  labelTh: string;
}> = [
  { days: 90, labelTh: "90 วัน (3 เดือน)" },
  { days: 180, labelTh: "180 วัน (6 เดือน)" },
  { days: 365, labelTh: "365 วัน (1 ปี · ตามกฎหมายแรงงาน)" },
  { days: 730, labelTh: "730 วัน (2 ปี)" },
];

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

// In-memory PDF Blob cache so reopening a PDF uses zero Firestore reads
const pdfBlobCache = new Map<string, { blob: Blob; fileName: string }>();

export function getWarningLevelMeta(level: WarningLevel) {
  return (
    WARNING_LEVEL_OPTIONS.find((opt) => opt.value === level) || WARNING_LEVEL_OPTIONS[1]
  );
}

export function sanitizeWarningId(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .slice(0, 100);
  return cleaned || `WL_${Date.now()}`;
}

export function isValidYmd(ymd?: string): boolean {
  return Boolean(ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd));
}

export function calculateExpiryDateYmd(issueDateYmd: string, validityDays: number): string {
  const safeIssue = isValidYmd(issueDateYmd) ? issueDateYmd : formatLocalYmd(new Date());
  const clampedDays = Math.max(1, Math.min(3650, Math.round(Number(validityDays) || 365)));
  return addDaysToYmd(safeIssue, clampedDays);
}

export function formatThaiDateShort(ymd?: string): string {
  if (!isValidYmd(ymd)) return "-";
  const d = parseLocalYmd(ymd!);
  const month = THAI_MONTHS_SHORT[d.getMonth()] || "";
  const beYear = d.getFullYear() + 543;
  return `${d.getDate()} ${month} ${beYear}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function computeWarningLifecycle(
  record: Pick<WarningLetterRecord, "issueDate" | "expiryDate" | "validityDays" | "status">,
  referenceDateYmd: string = formatLocalYmd(new Date())
): {
  lifecycle: ComputedWarningLifecycle;
  elapsedDays: number;
  remainingDays: number;
  totalDays: number;
  progressPct: number;
  ageSummaryText: string;
} {
  const issueDt = parseLocalYmd(record.issueDate);
  const expiryDt = parseLocalYmd(record.expiryDate);
  const todayDt = parseLocalYmd(referenceDateYmd);

  const msPerDay = 86400000;
  const totalDays = Math.max(
    1,
    Math.round((expiryDt.getTime() - issueDt.getTime()) / msPerDay) || record.validityDays || 365
  );
  const elapsedDays = Math.max(0, Math.round((todayDt.getTime() - issueDt.getTime()) / msPerDay));
  const remainingDays = Math.round((expiryDt.getTime() - todayDt.getTime()) / msPerDay);
  const progressPct = Math.min(100, Math.max(0, Math.round((elapsedDays / totalDays) * 100)));

  if (record.status === "revoked") {
    return {
      lifecycle: "revoked",
      elapsedDays,
      remainingDays,
      totalDays,
      progressPct,
      ageSummaryText: "ยกเลิกใบเตือนแล้ว",
    };
  }

  if (remainingDays < 0) {
    return {
      lifecycle: "expired",
      elapsedDays,
      remainingDays,
      totalDays,
      progressPct: 100,
      ageSummaryText: `หมดอายุแล้ว ${Math.abs(remainingDays).toLocaleString()} วัน`,
    };
  }

  if (remainingDays <= 30) {
    return {
      lifecycle: "expiring_soon",
      elapsedDays,
      remainingDays,
      totalDays,
      progressPct,
      ageSummaryText:
        remainingDays === 0 ? "หมดอายุวันนี้" : `เหลืออีก ${remainingDays.toLocaleString()} วัน`,
    };
  }

  return {
    lifecycle: "active",
    elapsedDays,
    remainingDays,
    totalDays,
    progressPct,
    ageSummaryText: `เหลืออีก ${remainingDays.toLocaleString()} วัน`,
  };
}

export function buildNextWarningNo(
  existing: WarningLetterRecord[],
  issueDateYmd: string = formatLocalYmd(new Date())
): string {
  const year = isValidYmd(issueDateYmd) ? issueDateYmd.slice(0, 4) : String(new Date().getFullYear());
  const prefix = `WL-${year}-`;
  let maxSeq = 0;
  existing.forEach((item) => {
    const clean = String(item.warningNo || "").trim().toUpperCase();
    if (clean.startsWith(prefix)) {
      const num = parseInt(clean.slice(prefix.length), 10);
      if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

function normalizeWarningLetter(raw: Partial<WarningLetterRecord>): WarningLetterRecord {
  const today = formatLocalYmd(new Date());
  const issueDate = isValidYmd(raw.issueDate) ? raw.issueDate! : today;
  const incidentDate = isValidYmd(raw.incidentDate) ? raw.incidentDate! : issueDate;
  const validityDays = Math.max(1, Math.min(3650, Math.round(Number(raw.validityDays) || 365)));
  const expiryDate = isValidYmd(raw.expiryDate)
    ? raw.expiryDate!
    : calculateExpiryDateYmd(issueDate, validityDays);

  const allowedLevels: WarningLevel[] = [
    "verbal",
    "written_1",
    "written_2",
    "final",
    "suspension",
  ];
  const warningLevel: WarningLevel = allowedLevels.includes(raw.warningLevel as WarningLevel)
    ? (raw.warningLevel as WarningLevel)
    : "written_1";

  const status: WarningRecordStatus = raw.status === "revoked" ? "revoked" : "active";
  const nowIso = new Date().toISOString();

  const normalized: WarningLetterRecord = {
    id: sanitizeWarningId(raw.id || `WL_${issueDate.replace(/-/g, "")}_${Date.now().toString(36)}`),
    warningNo: String(raw.warningNo || `WL-${issueDate.slice(0, 4)}-001`).trim().slice(0, 64),
    employeeId: String(raw.employeeId || "-").trim().slice(0, 64),
    employeeName: String(raw.employeeName || "-").trim().slice(0, 128),
    department: String(raw.department || "").trim().slice(0, 128),
    warningLevel,
    category: String(raw.category || WARNING_CATEGORY_OPTIONS[0]).trim().slice(0, 128),
    subject: String(raw.subject || "-").trim().slice(0, 200),
    incidentDate,
    issueDate,
    validityDays,
    expiryDate,
    issuedBy: String(raw.issuedBy || "Supervisor").trim().slice(0, 128),
    status,
    hasPdf: Boolean(raw.hasPdf),
    createdAt: String(raw.createdAt || nowIso).slice(0, 64),
    updatedAt: String(raw.updatedAt || nowIso).slice(0, 64),
  };

  if (raw.jobPosition && String(raw.jobPosition).trim()) {
    normalized.jobPosition = String(raw.jobPosition).trim().slice(0, 128);
  }
  if (raw.description && String(raw.description).trim()) {
    normalized.description = String(raw.description).trim().slice(0, 2000);
  }
  if (normalized.hasPdf) {
    if (raw.pdfFileName && String(raw.pdfFileName).trim()) {
      normalized.pdfFileName = String(raw.pdfFileName).trim().slice(0, 255);
    }
    if (typeof raw.pdfFileSize === "number" && raw.pdfFileSize >= 0) {
      normalized.pdfFileSize = Math.min(10485760, Math.round(raw.pdfFileSize));
    }
    if (typeof raw.pdfChunkCount === "number" && raw.pdfChunkCount >= 0) {
      normalized.pdfChunkCount = Math.min(24, Math.max(0, Math.round(raw.pdfChunkCount)));
    }
  }
  if (raw.notes && String(raw.notes).trim()) {
    normalized.notes = String(raw.notes).trim().slice(0, 1000);
  }
  if (raw.updatedBy && String(raw.updatedBy).trim()) {
    normalized.updatedBy = String(raw.updatedBy).trim().slice(0, 128);
  }

  return normalized;
}

function sortWarningLetters(records: WarningLetterRecord[]): WarningLetterRecord[] {
  return [...records].sort((a, b) => {
    if (a.issueDate !== b.issueDate) return b.issueDate.localeCompare(a.issueDate);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function loadCachedWarningLetters(): WarningLetterRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortWarningLetters(parsed.map((item) => normalizeWarningLetter(item)));
  } catch {
    return [];
  }
}

export function saveCachedWarningLetters(records: WarningLetterRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchWarningLettersOnce(maxItems = 500): Promise<WarningLetterRecord[]> {
  try {
    const res = await d1FetchJson<{ records: Array<Partial<WarningLetterRecord>> }>(
      `/api/d1/admin/warning-letters?limit=${encodeURIComponent(String(maxItems))}`,
      { method: "GET" }
    );
    const items: WarningLetterRecord[] = (res?.records || []).map((item) =>
      normalizeWarningLetter(item)
    );
    const sorted = sortWarningLetters(items);
    saveCachedWarningLetters(sorted);
    return sorted;
  } catch (error) {
    console.warn("D1 fetchWarningLettersOnce fallback to cache:", error);
    return loadCachedWarningLetters();
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์ PDF ได้"));
    reader.readAsDataURL(file);
  });
}

function base64ToPdfBlob(base64: string): Blob {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: "application/pdf" });
}

function buildChunkDocId(warningId: string, chunkIndex: number): string {
  return sanitizeWarningId(`${warningId}_chunk_${chunkIndex}`);
}

async function deletePdfChunksFromCloud(warningId: string, _chunkCount: number): Promise<void> {
  await d1FetchJson(`/api/d1/admin/warning-letters/${encodeURIComponent(warningId)}/pdf`, {
    method: "DELETE",
  }).catch(() => {
    // ignore cleanup error
  });
  pdfBlobCache.delete(warningId);
}

export async function saveWarningLetterToCloud(params: {
  record: Partial<WarningLetterRecord>;
  previousChunkCount?: number;
  pdfFile?: File | null;
  removeExistingPdf?: boolean;
}): Promise<WarningLetterRecord> {
  const { record, previousChunkCount = 0, pdfFile = null, removeExistingPdf = false } = params;
  const nowIso = new Date().toISOString();
  const baseNormalized = normalizeWarningLetter({
    ...record,
    updatedAt: nowIso,
  });

  if (pdfFile) {
    const isPdf =
      pdfFile.type === "application/pdf" || pdfFile.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      throw new Error("รองรับเฉพาะไฟล์ PDF (.pdf) เท่านั้น");
    }
    if (pdfFile.size > MAX_WARNING_PDF_BYTES) {
      throw new Error("ขนาดไฟล์ PDF ต้องไม่เกิน 5 MB");
    }

    const base64 = await fileToBase64(pdfFile);
    if (!base64) {
      throw new Error("ไฟล์ PDF ว่างเปล่าหรือไม่สามารถอ่านข้อมูลได้");
    }

    const chunks: string[] = [];
    for (let offset = 0; offset < base64.length; offset += PDF_BASE64_CHUNK_SIZE) {
      chunks.push(base64.slice(offset, offset + PDF_BASE64_CHUNK_SIZE));
    }
    if (chunks.length > 24) {
      throw new Error("ไฟล์ PDF มีขนาดใหญ่เกินขีดจำกัดที่รองรับ (สูงสุด 5 MB)");
    }

    const cleanFileName = pdfFile.name.trim().slice(0, 255) || `${baseNormalized.warningNo}.pdf`;

    await d1FetchJson(
      `/api/d1/admin/warning-letters/${encodeURIComponent(baseNormalized.id)}/pdf`,
      {
        method: "PUT",
        body: JSON.stringify({ fileName: cleanFileName, chunks }),
      },
      30_000
    );

    // Prime in-memory PDF cache
    pdfBlobCache.set(baseNormalized.id, {
      blob: base64ToPdfBlob(base64),
      fileName: cleanFileName,
    });

    baseNormalized.hasPdf = true;
    baseNormalized.pdfFileName = cleanFileName;
    baseNormalized.pdfFileSize = pdfFile.size;
    baseNormalized.pdfChunkCount = chunks.length;
  } else if (removeExistingPdf) {
    await deletePdfChunksFromCloud(baseNormalized.id, previousChunkCount);
    baseNormalized.hasPdf = false;
    delete baseNormalized.pdfFileName;
    delete baseNormalized.pdfFileSize;
    delete baseNormalized.pdfChunkCount;
  }

  await d1FetchJson(`/api/d1/admin/warning-letters/${encodeURIComponent(baseNormalized.id)}`, {
    method: "PUT",
    body: JSON.stringify(baseNormalized),
  });
  return baseNormalized;
}

export async function deleteWarningLetterFromCloud(record: WarningLetterRecord): Promise<void> {
  await d1FetchJson(`/api/d1/admin/warning-letters/${encodeURIComponent(record.id)}`, {
    method: "DELETE",
  });
  pdfBlobCache.delete(record.id);
}

export async function fetchWarningLetterPdfBlob(
  record: Pick<WarningLetterRecord, "id" | "pdfChunkCount" | "pdfFileName" | "warningNo">
): Promise<{ blob: Blob; fileName: string } | null> {
  const cached = pdfBlobCache.get(record.id);
  if (cached) return cached;

  try {
    const res = await d1FetchJson<{ ok: boolean; fileName: string; base64: string }>(
      `/api/d1/admin/warning-letters/${encodeURIComponent(record.id)}/pdf`,
      { method: "GET" },
      25_000
    );
    if (!res?.base64) return null;
    const blob = base64ToPdfBlob(res.base64);
    const result = {
      blob,
      fileName: res.fileName || record.pdfFileName || `${record.warningNo}.pdf`,
    };
    pdfBlobCache.set(record.id, result);
    return result;
  } catch (error) {
    console.warn("D1 fetchWarningLetterPdfBlob failed:", error);
    return null;
  }
}
