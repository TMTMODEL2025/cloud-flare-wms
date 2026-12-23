/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PreStartVehicleCategoryKey } from "../utils/vehicleHelpers";

import check01Img from "../assets/images/prestart_engine_oil_1795685531654.jpg";
import check02Img from "../assets/images/prestart_coolant_tank_1795685533059.jpg";
import check03Img from "../assets/images/prestart_fuel_gauge_1795685532990.jpg";
import check04Img from "../assets/images/prestart_air_filter_1795685534651.jpg";
import check05Img from "../assets/images/prestart_drive_belt_1795685535812.jpg";
import check06Img from "../assets/images/prestart_brake_fluid_1795685534826.jpg";
import check07Img from "../assets/images/prestart_vehicle_lights_1795685535881.jpg";
import check08Img from "../assets/images/prestart_tire_tread_1795685537809.jpg";
import check09Img from "../assets/images/prestart_fluid_leak_1795685539748.jpg";
import check10Img from "../assets/images/prestart_brake_pedal_1795685541524.jpg";
import check11Img from "../assets/images/prestart_steering_wheel_1795685541414.jpg";
import check12Img from "../assets/images/prestart_tow_hitch_1795685543090.jpg";

import evCheck01Img from "../assets/images/ev_brake_pedals_1795695870014.jpg";
import evCheck02Img from "../assets/images/ev_steering_cab_1795695870972.jpg";
import evCheck03Img from "../assets/images/ev_lights_horn_1795695871003.jpg";
import evCheck04Img from "../assets/images/ev_wheel_tire_1795695873910.jpg";
import evCheck05Img from "../assets/images/ev_tow_hitch_1795695873869.jpg";
import evCheck06Img from "../assets/images/ev_battery_pack_1795695873842.jpg";
import evCheck07Img from "../assets/images/ev_fluid_reservoir_1795695875544.jpg";
import evCheck08Img from "../assets/images/ev_digital_display_1795695876842.jpg";
import evCheck09Img from "../assets/images/ev_tractor_safety_1795695878041.jpg";

import trailerCheck01Img from "../assets/images/trailer_tow_ring_1795696874025.jpg";
import trailerCheck02Img from "../assets/images/trailer_drawbar_frame_1795696874062.jpg";
import trailerCheck03Img from "../assets/images/trailer_air_electric_1795696874722.jpg";
import trailerCheck04Img from "../assets/images/trailer_flatbed_deck_1795696877246.jpg";
import trailerCheck05Img from "../assets/images/trailer_wheel_tire_1795696876222.jpg";
import trailerCheck06Img from "../assets/images/trailer_brake_assembly_1795696877894.jpg";
import trailerCheck07Img from "../assets/images/trailer_leaf_spring_1795696879427.jpg";
import trailerCheck08Img from "../assets/images/trailer_landing_leg_1795696881068.jpg";
import trailerCheck09Img from "../assets/images/trailer_lashing_ring_1795696883123.jpg";
import trailerCheck10Img from "../assets/images/trailer_rear_lights_1795696882272.jpg";
import trailerCheck11Img from "../assets/images/trailer_chassis_structure_1795696882971.jpg";

import forkliftCheck01Img from "../assets/images/forklift_lights_horn_1795697502219.jpg";
import forkliftCheck02Img from "../assets/images/forklift_wheel_tire_1795697507181.jpg";
import forkliftCheck03Img from "../assets/images/forklift_forks_carriage_1795697508087.jpg";
import forkliftCheck04Img from "../assets/images/forklift_mast_chains_1795697509568.jpg";
import forkliftCheck05Img from "../assets/images/forklift_hydraulic_tank_1795697511170.jpg";
import forkliftCheck06Img from "../assets/images/forklift_fluid_reservoir_1795697510458.jpg";
import forkliftCheck07Img from "../assets/images/forklift_battery_compartment_1795697510574.jpg";
import forkliftCheck08Img from "../assets/images/forklift_brake_pedals_1795697511937.jpg";
import forkliftCheck09Img from "../assets/images/forklift_steering_column_1795697512417.jpg";
import forkliftCheck10Img from "../assets/images/forklift_seat_seatbelt_1795697514904.jpg";
import forkliftCheck11Img from "../assets/images/forklift_lift_mast_1795697515761.jpg";
import forkliftCheck12Img from "../assets/images/forklift_overhead_guard_1795697515387.jpg";


type InspectionSectionKey = "before_use" | "after_start" | "after_use_running";

interface InspectionSectionConfig {
  id: InspectionSectionKey;
  title: string;
  shortTitle: string;
  startOrder: number;
  endOrder: number;
}

const LEGACY_DIESEL_SECTIONS_STORAGE_KEY = "tmt_prestart_diesel_sections_v1";
const CATEGORY_SECTIONS_STORAGE_KEY = "tmt_prestart_category_sections_v1";

const DEFAULT_INSPECTION_SECTIONS: InspectionSectionConfig[] = [
  {
    id: "before_use",
    title: "1. ก่อนการใช้งาน",
    shortTitle: "ก่อนการใช้งาน",
    startOrder: 1,
    endOrder: 17,
  },
  {
    id: "after_start",
    title: "2. หลังติดเครื่อง",
    shortTitle: "หลังติดเครื่อง",
    startOrder: 18,
    endOrder: 21,
  },
  {
    id: "after_use_running",
    title: "3. หลังการใช้งาน ขณะเครื่องยนต์ยังติดอยู่",
    shortTitle: "หลังการใช้งาน (เครื่องยนต์ยังติดอยู่)",
    startOrder: 22,
    endOrder: 27,
  },
];

type CategorySectionsMap = Record<PreStartVehicleCategoryKey, InspectionSectionConfig[]>;

function isInspectionSectionKey(value: unknown): value is InspectionSectionKey {
  return value === "before_use" || value === "after_start" || value === "after_use_running";
}

function getDefaultSectionsForCategory(
  _category?: PreStartVehicleCategoryKey
): InspectionSectionConfig[] {
  return DEFAULT_INSPECTION_SECTIONS.map((s) => ({ ...s }));
}

function sanitizeSectionConfigList(rawList: unknown): InspectionSectionConfig[] {
  if (!Array.isArray(rawList)) return getDefaultSectionsForCategory();
  const byId = new Map<InspectionSectionKey, InspectionSectionConfig>();
  for (const entry of rawList) {
    if (
      entry &&
      typeof entry === "object" &&
      isInspectionSectionKey((entry as InspectionSectionConfig).id)
    ) {
      const cfg = entry as InspectionSectionConfig;
      const fallback = DEFAULT_INSPECTION_SECTIONS.find((d) => d.id === cfg.id)!;
      const startOrder =
        typeof cfg.startOrder === "number" &&
        Number.isFinite(cfg.startOrder) &&
        cfg.startOrder >= 1
          ? Math.round(cfg.startOrder)
          : fallback.startOrder;
      const endOrder =
        typeof cfg.endOrder === "number" &&
        Number.isFinite(cfg.endOrder) &&
        cfg.endOrder >= startOrder
          ? Math.round(cfg.endOrder)
          : Math.max(startOrder, fallback.endOrder);
      byId.set(cfg.id, {
        id: cfg.id,
        title: typeof cfg.title === "string" && cfg.title.trim() ? cfg.title.trim() : fallback.title,
        shortTitle:
          typeof cfg.shortTitle === "string" && cfg.shortTitle.trim()
            ? cfg.shortTitle.trim()
            : fallback.shortTitle,
        startOrder,
        endOrder,
      });
    }
  }
  return DEFAULT_INSPECTION_SECTIONS.map((fallback) => byId.get(fallback.id) || { ...fallback });
}

function loadCategorySections(): CategorySectionsMap {
  const result: CategorySectionsMap = {
    diesel_tractor: getDefaultSectionsForCategory("diesel_tractor"),
    ev_tractor: getDefaultSectionsForCategory("ev_tractor"),
    trailer: getDefaultSectionsForCategory("trailer"),
    forklift: getDefaultSectionsForCategory("forklift"),
    clamp_truck: getDefaultSectionsForCategory("clamp_truck"),
  };

  try {
    const rawMap = window.localStorage.getItem(CATEGORY_SECTIONS_STORAGE_KEY);
    if (rawMap) {
      const parsed = JSON.parse(rawMap) as Partial<Record<PreStartVehicleCategoryKey, unknown>>;
      if (parsed && typeof parsed === "object") {
        for (const cat of ALL_PRESTART_CATEGORIES) {
          if (Array.isArray(parsed[cat])) {
            result[cat] = sanitizeSectionConfigList(parsed[cat]);
          }
        }
        return result;
      }
    }

    // Seamless backward-compatibility migration from legacy diesel-only storage key
    const legacyDieselRaw = window.localStorage.getItem(LEGACY_DIESEL_SECTIONS_STORAGE_KEY);
    if (legacyDieselRaw) {
      result.diesel_tractor = sanitizeSectionConfigList(JSON.parse(legacyDieselRaw));
    }
  } catch {
    // Ignore storage read errors and fall back to defaults
  }

  return result;
}

function saveCategorySections(map: CategorySectionsMap): void {
  try {
    window.localStorage.setItem(CATEGORY_SECTIONS_STORAGE_KEY, JSON.stringify(map));
    window.localStorage.setItem(
      LEGACY_DIESEL_SECTIONS_STORAGE_KEY,
      JSON.stringify(map.diesel_tractor)
    );
  } catch {
    // Ignore storage restrictions
  }
}

function extractLeadingItemNumber(title?: string): number | null {
  const clean = (title || "").trim();
  const match = clean.match(/^(\d+)\s*(?:[.):\-]|\s|$)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) && num >= 1 ? num : null;
}

function extractItemSequenceNumber(
  item: { categoryThai?: string; orderNo?: number },
  fallbackIndex: number
): number {
  const leading = extractLeadingItemNumber(item.categoryThai);
  if (leading !== null) return leading;
  if (typeof item.orderNo === "number" && Number.isFinite(item.orderNo) && item.orderNo >= 1) {
    return Math.round(item.orderNo);
  }
  return fallbackIndex + 1;
}

function insertTemplateItemInOrder(
  currentItems: ChecklistTemplateItem[],
  newItem: ChecklistTemplateItem
): { nextList: ChecklistTemplateItem[]; insertedAtEnd: boolean } {
  const newNum = extractLeadingItemNumber(newItem.categoryThai);
  if (newNum !== null) {
    const insertIdx = currentItems.findIndex((existing) => {
      const existingNum = extractLeadingItemNumber(existing.categoryThai);
      return existingNum !== null && existingNum > newNum;
    });
    if (insertIdx !== -1) {
      const nextList = [...currentItems];
      nextList.splice(insertIdx, 0, newItem);
      return { nextList, insertedAtEnd: false };
    }
  }
  return { nextList: [...currentItems, newItem], insertedAtEnd: true };
}

function sortTemplateItemsByLeadingNumber(
  items: ChecklistTemplateItem[]
): ChecklistTemplateItem[] {
  return items
    .map((item, idx) => ({
      item,
      idx,
      num: extractLeadingItemNumber(item.categoryThai),
    }))
    .sort((a, b) => {
      if (a.num !== null && b.num !== null && a.num !== b.num) {
        return a.num - b.num;
      }
      if (a.num !== null && b.num === null) return -1;
      if (a.num === null && b.num !== null) return 1;
      return a.idx - b.idx;
    })
    .map(({ item }, idx) => ({ ...item, orderNo: idx + 1 }));
}

function inferSectionByOrder(
  orderNum: number,
  sections: InspectionSectionConfig[]
): InspectionSectionKey {
  for (const sec of sections) {
    if (orderNum >= sec.startOrder && orderNum <= sec.endOrder) {
      return sec.id;
    }
  }
  if (sections.length === 0) return "before_use";
  if (orderNum < sections[0].startOrder) return sections[0].id;
  for (let i = sections.length - 1; i >= 0; i--) {
    if (orderNum >= sections[i].startOrder) {
      return sections[i].id;
    }
  }
  return sections[0].id;
}

function resolveItemSection(
  item: { sectionId?: string; categoryThai?: string; orderNo?: number },
  index: number,
  sections: InspectionSectionConfig[]
): InspectionSectionKey {
  if (isInspectionSectionKey(item.sectionId)) {
    return item.sectionId;
  }
  const seq = extractItemSequenceNumber(item, index);
  return inferSectionByOrder(seq, sections);
}

interface ChecklistTemplateItem {
  id?: string;
  orderNo?: number;
  categoryThai: string;
  categoryEnglish: string;
  criteriaLines?: string[];
  imageUrl?: string;
  photoCleared?: boolean;
  isCustom?: boolean;
  sectionId?: InspectionSectionKey;
}

const LEGACY_CUSTOM_CHECKLIST_STORAGE_KEY = "tmt_prestart_custom_checklist_items_v1";
const CATEGORY_CHECKLIST_TEMPLATES_STORAGE_KEY =
  "tmt_prestart_category_checklist_templates_v2";
const ALL_PRESTART_CATEGORIES: PreStartVehicleCategoryKey[] = [
  "diesel_tractor",
  "ev_tractor",
  "trailer",
  "forklift",
  "clamp_truck",
];
type CategoryChecklistTemplateMap = Record<PreStartVehicleCategoryKey, ChecklistTemplateItem[]>;
const FULL_REFERENCE_POSTER_URL = "/assets/aistudio/image_7b6bdcc5.png";
const EV_REFERENCE_POSTER_URL = "/assets/aistudio/image_08197eb4.png";
const TRAILER_REFERENCE_POSTER_URL = "/assets/aistudio/image_3d9e8b1f.png";
const FORKLIFT_REFERENCE_POSTER_URL = "/assets/aistudio/image_9006648b.png";

/**
 * มาตรฐานจุดตรวจสอบประจำวัน (ก่อนใช้งานทุกครั้ง) 12 รายการ พร้อมรูปภาพประกอบความละเอียดสูง
 */
const DEFAULT_CHECKLIST_TEMPLATE: ChecklistTemplateItem[] = [
  {
    id: "daily-01",
    orderNo: 1,
    categoryThai: "1. ระดับน้ำมันเครื่อง",
    categoryEnglish: "ระดับต้องอยู่ระหว่าง MIN - MAX",
    criteriaLines: ["ระดับต้องอยู่ระหว่าง MIN - MAX"],
    imageUrl: check01Img,
  },
  {
    id: "daily-02",
    orderNo: 2,
    categoryThai: "2. ระดับน้ำหล่อเย็น",
    categoryEnglish: "ระดับต้องอยู่ระหว่าง FULL - LOW",
    criteriaLines: ["ระดับต้องอยู่ระหว่าง FULL - LOW"],
    imageUrl: check02Img,
  },
  {
    id: "daily-03",
    orderNo: 3,
    categoryThai: "3. ระดับน้ำมันเชื้อเพลิง",
    categoryEnglish: "ตรวจสอบปริมาณน้ำมันเพียงพอ",
    criteriaLines: ["ตรวจสอบปริมาณน้ำมันเพียงพอ"],
    imageUrl: check03Img,
  },
  {
    id: "daily-04",
    orderNo: 4,
    categoryThai: "4. กรองอากาศ",
    categoryEnglish: "ไม่อุดตัน / ไม่สกปรก",
    criteriaLines: ["ไม่อุดตัน / ไม่สกปรก"],
    imageUrl: check04Img,
  },
  {
    id: "daily-05",
    orderNo: 5,
    categoryThai: "5. สายพาน",
    categoryEnglish: "ไม่ชำรุด / ไม่หย่อน",
    criteriaLines: ["ไม่ชำรุด / ไม่หย่อน"],
    imageUrl: check05Img,
  },
  {
    id: "daily-06",
    orderNo: 6,
    categoryThai: "6. น้ำมันเบรก",
    categoryEnglish: "ระดับต้องอยู่ระหว่าง MIN - MAX",
    criteriaLines: ["ระดับต้องอยู่ระหว่าง MIN - MAX"],
    imageUrl: check06Img,
  },
  {
    id: "daily-07",
    orderNo: 7,
    categoryThai: "7. ระบบไฟ / แสงสว่าง",
    categoryEnglish: "ไฟหน้า / ไฟท้าย / ไฟเลี้ยว / แตร / ไฟเบรก",
    criteriaLines: ["ไฟหน้า / ไฟท้าย / ไฟเลี้ยว", "แตร / ไฟเบรก"],
    imageUrl: check07Img,
  },
  {
    id: "daily-08",
    orderNo: 8,
    categoryThai: "8. ลมยาง / สภาพยาง",
    categoryEnglish: "ลมยางตามกำหนด ดอกยางไม่สึกหรอ",
    criteriaLines: ["ลมยางตามกำหนด ดอกยางไม่สึกหรอ"],
    imageUrl: check08Img,
  },
  {
    id: "daily-09",
    orderNo: 9,
    categoryThai: "9. การรั่วซึม",
    categoryEnglish: "น้ำมันเครื่อง / น้ำมันเชื้อเพลิง / น้ำมันไฮดรอลิก / น้ำหล่อเย็น",
    criteriaLines: ["น้ำมันเครื่อง / น้ำมันเชื้อเพลิง", "น้ำมันไฮดรอลิก / น้ำหล่อเย็น"],
    imageUrl: check09Img,
  },
  {
    id: "daily-10",
    orderNo: 10,
    categoryThai: "10. ระบบเบรก",
    categoryEnglish: "เบรกทำงานปกติ ไม่จม / ไม่แข็ง",
    criteriaLines: ["เบรกทำงานปกติ ไม่จม / ไม่แข็ง"],
    imageUrl: check10Img,
  },
  {
    id: "daily-11",
    orderNo: 11,
    categoryThai: "11. พวงมาลัย",
    categoryEnglish: "หมุนได้ลื่น ไม่หลวม",
    criteriaLines: ["หมุนได้ลื่น ไม่หลวม"],
    imageUrl: check11Img,
  },
  {
    id: "daily-12",
    orderNo: 12,
    categoryThai: "12. ข้อต่อลาก / ชุดลาก",
    categoryEnglish: "สลักล็อกแน่นหนา ไม่มีการชำรุด",
    criteriaLines: ["สลักล็อกแน่นหนา ไม่มีการชำรุด"],
    imageUrl: check12Img,
  },
];

/**
 * มาตรฐานจุดตรวจสอบประจำวัน (ก่อนใช้งานทุกครั้ง) เฉพาะรถหัวลากไฟฟ้า EV 9 รายการ พร้อมรูปภาพประกอบความละเอียดสูง
 */
const EV_CHECKLIST_TEMPLATE: ChecklistTemplateItem[] = [
  {
    id: "ev-01",
    orderNo: 1,
    categoryThai: "1. ระบบเบรก",
    categoryEnglish: "ตรวจความแน่นของแป้นเบรก / ระยะฟรีของแป้น / เบรกมือทำงานปกติ",
    criteriaLines: [
      "ตรวจความแน่นของแป้นเบรก",
      "ระยะฟรีของแป้น",
      "เบรกมือทำงานปกติ",
    ],
    imageUrl: evCheck01Img,
  },
  {
    id: "ev-02",
    orderNo: 2,
    categoryThai: "2. พวงมาลัย",
    categoryEnglish: "หมุนเลี้ยวได้ปกติ / ไม่มีเสียงผิดปกติ / พวงมาลัยไม่หลวม",
    criteriaLines: [
      "หมุนเลี้ยวได้ปกติ",
      "ไม่มีเสียงผิดปกติ",
      "พวงมาลัยไม่หลวม",
    ],
    imageUrl: evCheck02Img,
  },
  {
    id: "ev-03",
    orderNo: 3,
    categoryThai: "3. สัญญาณไฟ / แตร",
    categoryEnglish: "ไฟหน้า / ไฟท้าย / ไฟเลี้ยว / ไฟเบรก / ไฟสัญญาณ / ไฟฉุกเฉิน / แตรดังปกติ",
    criteriaLines: [
      "ไฟหน้า / ไฟท้าย",
      "ไฟเลี้ยว / ไฟเบรก",
      "ไฟสัญญาณ / ไฟฉุกเฉิน",
      "แตรดังปกติ",
    ],
    imageUrl: evCheck03Img,
  },
  {
    id: "ev-04",
    orderNo: 4,
    categoryThai: "4. ล้อ / ยาง",
    categoryEnglish: "ลมยางเหมาะสม / ดอกยางไม่สึกผิดปกติ / ไม่มีรอยบวม ฉีกขาด / น็อตล้อแน่น",
    criteriaLines: [
      "ลมยางเหมาะสม",
      "ดอกยางไม่สึกผิดปกติ",
      "ไม่มีรอยบวม / ฉีกขาด",
      "น็อตล้อแน่น",
    ],
    imageUrl: evCheck04Img,
  },
  {
    id: "ev-05",
    orderNo: 5,
    categoryThai: "5. อุปกรณ์ลากจูง",
    categoryEnglish: "สลักล็อกแน่น / ไม่มีรอยแตกร้าว / สลักตัวล็อกทำงานปกติ / ไม่สึกหรอผิดปกติ",
    criteriaLines: [
      "สลักล็อกแน่น",
      "ไม่มีรอยแตกร้าว",
      "สลัก/ตัวล็อกทำงานปกติ",
      "ไม่มีการสึกหรอผิดปกติ",
    ],
    imageUrl: evCheck05Img,
  },
  {
    id: "ev-06",
    orderNo: 6,
    categoryThai: "6. แบตเตอรี่ (รถไฟฟ้า)",
    categoryEnglish: "ระดับน้ำกลั่น (ถ้ามี) / ขั้วแบตเตอรี่แน่น / ไม่มีคราบขาว การกัดกร่อน / สายไฟไม่ชำรุด",
    criteriaLines: [
      "ระดับน้ำกลั่น (ถ้ามี)",
      "ขั้วแบตเตอรี่แน่น",
      "ไม่มีคราบขาว / การกัดกร่อน",
      "สายไฟไม่ชำรุด",
    ],
    imageUrl: evCheck06Img,
  },
  {
    id: "ev-07",
    orderNo: 7,
    categoryThai: "7. ของเหลว",
    categoryEnglish: "ระดับน้ำมันเบรก / ระดับน้ำหล่อเย็น (ถ้ามี) / ไม่มีรอยรั่วซึม",
    criteriaLines: [
      "ระดับน้ำมันเบรก",
      "ระดับน้ำหล่อเย็น (ถ้ามี)",
      "ไม่มีรอยรั่วซึม",
    ],
    imageUrl: evCheck07Img,
  },
  {
    id: "ev-08",
    orderNo: 8,
    categoryThai: "8. ระบบไฟ / หน้าจอ",
    categoryEnglish: "หน้าจอแสดงผลปกติ / ไม่มี Code แจ้งเตือน / เกจวัดต่างๆ ทำงานปกติ",
    criteriaLines: [
      "หน้าจอแสดงผลปกติ",
      "ไม่มี Code แจ้งเตือน",
      "เกจวัดต่างๆ ทำงานปกติ",
    ],
    imageUrl: evCheck08Img,
  },
  {
    id: "ev-09",
    orderNo: 9,
    categoryThai: "9. ความสะอาด / ความปลอดภัย",
    categoryEnglish: "กระจกมองหลัง / กระจกไฟส่องสว่าง / ไม่มีสิ่งกีดขวางการขับขี่ / อุปกรณ์เซฟตี้ครบ",
    criteriaLines: [
      "กระจกมองหลัง",
      "กระจก/ไฟส่องสว่าง",
      "ไม่มีสิ่งกีดขวางการขับขี่",
      "อุปกรณ์เซฟตี้ครบ",
    ],
    imageUrl: evCheck09Img,
  },
];

/**
 * มาตรฐานจุดตรวจสอบประจำวัน (ก่อนใช้งานทุกครั้ง) เฉพาะหางลาก 11 รายการ พร้อมรูปภาพประกอบความละเอียดสูง
 */
const TRAILER_CHECKLIST_TEMPLATE: ChecklistTemplateItem[] = [
  {
    id: "trailer-01",
    orderNo: 1,
    categoryThai: "1. หัวลาก / ห่วงลาก",
    categoryEnglish: "ตรวจสอบการสึกหรอ แตกหัก / ห่วงลากไม่บิดเบี้ยว / สลักล็อกแน่นหนา / จาระบีหล่อลื่น",
    criteriaLines: [
      "ตรวจสอบการสึกหรอ / แตกหัก",
      "ห่วงลากไม่บิดเบี้ยว",
      "สลักล็อกแน่นหนา",
      "จาระบีหล่อลื่น",
    ],
    imageUrl: trailerCheck01Img,
  },
  {
    id: "trailer-02",
    orderNo: 2,
    categoryThai: "2. แกนลาก (Drawbar)",
    categoryEnglish: "ตรวจสอบการบิดงอ รอยแตก / น็อตยึดแน่น ไม่หลวม / สภาพโดยรวมแข็งแรงดี",
    criteriaLines: [
      "ตรวจสอบการบิดงอ / รอยแตก",
      "น็อตยึดแน่น ไม่หลวม",
      "สภาพโดยรวมแข็งแรงดี",
    ],
    imageUrl: trailerCheck02Img,
  },
  {
    id: "trailer-03",
    orderNo: 3,
    categoryThai: "3. สายลม / สายไฟ",
    categoryEnglish: "สายลมไม่แตกร้าว รั่วซึม / ข้อต่อลมแน่น ไม่รั่ว / สายไฟไม่ชำรุด / ไฟทุกดวงใช้งานได้",
    criteriaLines: [
      "สายลมไม่แตกร้าว/รั่วซึม",
      "ข้อต่อลมแน่น ไม่รั่ว",
      "สายไฟไม่ชำรุด",
      "ไฟทุกดวงใช้งานได้",
    ],
    imageUrl: trailerCheck03Img,
  },
  {
    id: "trailer-04",
    orderNo: 4,
    categoryThai: "4. พื้นหางลาก (Deck)",
    categoryEnglish: "พื้นไม่บิดงอ แตกหัก / เชื่อมต่อแน่นหนา / ไม่มีของหลวมบนพื้น",
    criteriaLines: [
      "พื้นไม่บิดงอ / แตกหัก",
      "เชื่อมต่อแน่นหนา",
      "ไม่มีของหลวมบนพื้น",
    ],
    imageUrl: trailerCheck04Img,
  },
  {
    id: "trailer-05",
    orderNo: 5,
    categoryThai: "5. ล้อ และยาง",
    categoryEnglish: "ลมยางเหมาะสม / ดอกยางไม่สึกหรอเกินไป / ไม่มีบาดแผล ฉีกขาด / น็อตล้อแน่นครบทุกตัว",
    criteriaLines: [
      "ลมยางเหมาะสม",
      "ดอกยางไม่สึกหรอเกินไป",
      "ไม่มีบาดแผล / ฉีกขาด",
      "น็อตล้อแน่นครบทุกตัว",
    ],
    imageUrl: trailerCheck05Img,
  },
  {
    id: "trailer-06",
    orderNo: 6,
    categoryThai: "6. ระบบเบรก",
    categoryEnglish: "เบรกทำงานปกติ / ผ้าเบรกไม่สึกหรอเกินไป / ไม่มีรอยรั่วของลม / ปรับตั้งระยะเบรกเหมาะสม",
    criteriaLines: [
      "เบรกทำงานปกติ",
      "ผ้าเบรกไม่สึกหรอเกินไป",
      "ไม่มีรอยรั่วของลม",
      "ปรับตั้งระยะเบรกเหมาะสม",
    ],
    imageUrl: trailerCheck06Img,
  },
  {
    id: "trailer-07",
    orderNo: 7,
    categoryThai: "7. แหนบ / ช่วงล่าง",
    categoryEnglish: "แหนบไม่แตก หัก / น็อตยึดแน่น / ไม่มีเสียงผิดปกติ / โช้คอัพไม่รั่ว",
    criteriaLines: [
      "แหนบไม่แตก / หัก",
      "น็อตยึดแน่น",
      "ไม่มีเสียงผิดปกติ",
      "โช้คอัพไม่รั่ว",
    ],
    imageUrl: trailerCheck07Img,
  },
  {
    id: "trailer-08",
    orderNo: 8,
    categoryThai: "8. ตัวรองรับ (ขาตั้ง)",
    categoryEnglish: "ขาตั้งยกขึ้น-ลงได้ปกติ / แข็งแรง ไม่บิดงอ / สลักล็อกใช้งานได้",
    criteriaLines: [
      "ขาตั้งยกขึ้น-ลงได้ปกติ",
      "แข็งแรง ไม่บิดงอ",
      "สลักล็อกใช้งานได้",
    ],
    imageUrl: trailerCheck08Img,
  },
  {
    id: "trailer-09",
    orderNo: 9,
    categoryThai: "9. อุปกรณ์ยึดสินค้า",
    categoryEnglish: "ห่วงยึดไม่หลวม ไม่หัก / ใช้งานได้ดีทุกจุด / ไม่มีการเชื่อมที่แตกหัก",
    criteriaLines: [
      "ห่วงยึดไม่หลวม / ไม่หัก",
      "ใช้งานได้ดีทุกจุด",
      "ไม่มีการเชื่อมที่แตกหัก",
    ],
    imageUrl: trailerCheck09Img,
  },
  {
    id: "trailer-10",
    orderNo: 10,
    categoryThai: "10. ไฟ / แผ่นสะท้อนแสง",
    categoryEnglish: "ไฟท้าย ไฟเบรก ไฟเลี้ยว / ไฟส่องป้ายทะเบียน / แผ่นสะท้อนแสงครบ / สะอาด มองเห็นชัดเจน",
    criteriaLines: [
      "ไฟท้าย, ไฟเบรก, ไฟเลี้ยว",
      "ไฟส่องป้ายทะเบียน",
      "แผ่นสะท้อนแสงครบ",
      "สะอาด มองเห็นชัดเจน",
    ],
    imageUrl: trailerCheck10Img,
  },
  {
    id: "trailer-11",
    orderNo: 11,
    categoryThai: "11. โครงสร้างโดยรวม",
    categoryEnglish: "โครงสร้างไม่บิดงอ / ไม่มีรอยแตก รอยเชื่อมฉีก / สีไม่หลุดกร่อนมากผิดปกติ / ความสะอาดเรียบร้อย",
    criteriaLines: [
      "โครงสร้างไม่บิดงอ",
      "ไม่มีรอยแตก / รอยเชื่อมฉีก",
      "สีไม่หลุดกร่อนมากผิดปกติ",
      "ความสะอาดเรียบร้อย",
    ],
    imageUrl: trailerCheck11Img,
  },
];

/**
 * มาตรฐานจุดตรวจสอบประจำวัน (ก่อนใช้งานทุกครั้ง) เฉพาะรถโฟล์คลิฟท์ 12 รายการ พร้อมรูปภาพประกอบความละเอียดสูง
 */
const FORKLIFT_CHECKLIST_TEMPLATE: ChecklistTemplateItem[] = [
  {
    id: "forklift-01",
    orderNo: 1,
    categoryThai: "1. ระบบไฟ / สัญญาณ",
    categoryEnglish: "ไฟหน้า, ไฟท้าย / ไฟเลี้ยว, ไฟเบรก / ไฟสัญญาณถอยหลัง / แตร",
    criteriaLines: [
      "ไฟหน้า, ไฟท้าย",
      "ไฟเลี้ยว, ไฟเบรก",
      "ไฟสัญญาณถอยหลัง",
      "แตร",
    ],
    imageUrl: forkliftCheck01Img,
  },
  {
    id: "forklift-02",
    orderNo: 2,
    categoryThai: "2. ยาง / ล้อ",
    categoryEnglish: "สภาพดอกยาง / แรงดันลม (ถ้าเป็นลม) / น็อตล้อแน่น",
    criteriaLines: [
      "สภาพดอกยาง",
      "แรงดันลม (ถ้าเป็นลม)",
      "น็อตล้อแน่น",
    ],
    imageUrl: forkliftCheck02Img,
  },
  {
    id: "forklift-03",
    orderNo: 3,
    categoryThai: "3. งา / โครงงา",
    categoryEnglish: "งาไม่บิดงอ แตกร้าว / สลักล็อกแน่น / โครงงาไม่ร้าว หัก",
    criteriaLines: [
      "งาไม่บิดงอ / แตกร้าว",
      "สลักล็อกแน่น",
      "โครงงาไม่ร้าว / หัก",
    ],
    imageUrl: forkliftCheck03Img,
  },
  {
    id: "forklift-04",
    orderNo: 4,
    categoryThai: "4. โซ่ / สายไฮดรอลิก",
    categoryEnglish: "โซ่ไม่หย่อน หล่อลื่น / สายไฮดรอลิกไม่รั่ว / ข้อต่อไม่หลวม",
    criteriaLines: [
      "โซ่ไม่หย่อน / หล่อลื่น",
      "สายไฮดรอลิกไม่รั่ว",
      "ข้อต่อไม่หลวม",
    ],
    imageUrl: forkliftCheck04Img,
  },
  {
    id: "forklift-05",
    orderNo: 5,
    categoryThai: "5. น้ำมันไฮดรอลิก",
    categoryEnglish: "ระดับน้ำมันอยู่ในเกณฑ์ / น้ำมันไม่ขุ่น ไม่มีกลิ่นไหม้",
    criteriaLines: [
      "ระดับน้ำมันอยู่ในเกณฑ์",
      "น้ำมันไม่ขุ่น / ไม่มีกลิ่นไหม้",
    ],
    imageUrl: forkliftCheck05Img,
  },
  {
    id: "forklift-06",
    orderNo: 6,
    categoryThai: "6. ระดับน้ำ / ของเหลว",
    categoryEnglish: "น้ำหล่อเย็น (Radiator) / น้ำกลั่นแบตเตอรี่ / น้ำมันเบรก",
    criteriaLines: [
      "น้ำหล่อเย็น (Radiator)",
      "น้ำกลั่นแบตเตอรี่",
      "น้ำมันเบรก",
    ],
    imageUrl: forkliftCheck06Img,
  },
  {
    id: "forklift-07",
    orderNo: 7,
    categoryThai: "7. แบตเตอรี่ (ไฟฟ้า)",
    categoryEnglish: "ระดับน้ำกลั่น / ขั้วแบตไม่หลวม ไม่เป็นสนิม / สายไฟไม่ชำรุด",
    criteriaLines: [
      "ระดับน้ำกลั่น",
      "ขั้วแบตไม่หลวม / ไม่เป็นสนิม",
      "สายไฟไม่ชำรุด",
    ],
    imageUrl: forkliftCheck07Img,
  },
  {
    id: "forklift-08",
    orderNo: 8,
    categoryThai: "8. เบรก",
    categoryEnglish: "เบรกเท้าเหยียบแล้วอยู่ / เบรกมือใช้งานได้ดี",
    criteriaLines: [
      "เบรกเท้าเหยียบแล้วอยู่",
      "เบรกมือใช้งานได้ดี",
    ],
    imageUrl: forkliftCheck08Img,
  },
  {
    id: "forklift-09",
    orderNo: 9,
    categoryThai: "9. พวงมาลัย / ชุดบังคับเลี้ยว (Power Steering)",
    categoryEnglish: "พวงมาลัยหมุนปกติ / ไม่มีเสียงผิดปกติ / Power Steering น้ำมันไม่รั่ว",
    criteriaLines: [
      "พวงมาลัยหมุนปกติ",
      "ไม่มีเสียงผิดปกติ",
      "Power Steering น้ำมันไม่รั่ว",
    ],
    imageUrl: forkliftCheck09Img,
  },
  {
    id: "forklift-10",
    orderNo: 10,
    categoryThai: "10. กระจก / ที่นั่ง / เข็มขัด",
    categoryEnglish: "กระจกมองหลัง / ที่นั่งไม่ชำรุด / เข็มขัดนิรภัยใช้งานได้",
    criteriaLines: [
      "กระจกมองหลัง",
      "ที่นั่งไม่ชำรุด",
      "เข็มขัดนิรภัยใช้งานได้",
    ],
    imageUrl: forkliftCheck10Img,
  },
  {
    id: "forklift-11",
    orderNo: 11,
    categoryThai: "11. เสายก / ไฮดรอลิก",
    categoryEnglish: "ยกขึ้น-ลง นิ่ม ไหลลื่น / ไม่รั่วซึม / เอียงหน้า-หลังปกติ",
    criteriaLines: [
      "ยกขึ้น-ลง นิ่ม ไหลลื่น",
      "ไม่รั่วซึม",
      "เอียงหน้า-หลังปกติ",
    ],
    imageUrl: forkliftCheck11Img,
  },
  {
    id: "forklift-12",
    orderNo: 12,
    categoryThai: "12. โครงหลังคา / ไฟสัญญาณ",
    categoryEnglish: "โครงหลังคาแน่นหนา / ไฟสัญญาณหมุน / สติกเกอร์ความปลอดภัย",
    criteriaLines: [
      "โครงหลังคาแน่นหนา",
      "ไฟสัญญาณหมุน",
      "สติกเกอร์ความปลอดภัย",
    ],
    imageUrl: forkliftCheck12Img,
  },
];

function getDefaultChecklistTemplateForCategory(
  category: PreStartVehicleCategoryKey
): ChecklistTemplateItem[] {
  switch (category) {
    case "diesel_tractor":
      return DEFAULT_CHECKLIST_TEMPLATE.map((item) => ({
        ...item,
        criteriaLines: item.criteriaLines ? [...item.criteriaLines] : undefined,
      }));
    case "ev_tractor":
      return EV_CHECKLIST_TEMPLATE.map((item) => ({
        ...item,
        criteriaLines: item.criteriaLines ? [...item.criteriaLines] : undefined,
      }));
    case "trailer":
      return TRAILER_CHECKLIST_TEMPLATE.map((item) => ({
        ...item,
        criteriaLines: item.criteriaLines ? [...item.criteriaLines] : undefined,
      }));
    case "forklift":
      return FORKLIFT_CHECKLIST_TEMPLATE.map((item) => ({
        ...item,
        criteriaLines: item.criteriaLines ? [...item.criteriaLines] : undefined,
      }));
    case "clamp_truck":
      return [];
  }
}

function resolveTemplateMetaForItem(
  item: { id?: string; categoryThai?: string },
  scopedTemplates: ChecklistTemplateItem[],
  fallbackTemplates: ChecklistTemplateItem[] = []
): ChecklistTemplateItem | undefined {
  const searchIn = (sources: ChecklistTemplateItem[]) => {
    if (item.id) {
      const byId = sources.find((t) => t.id === item.id);
      if (byId) return byId;
    }
    const cleanTitle = (item.categoryThai || "").trim();
    const exactTitle = sources.find((t) => t.categoryThai === cleanTitle);
    if (exactTitle) return exactTitle;
    return sources.find((t) => {
      const stripped = t.categoryThai.replace(/^\d+\.\s*/, "").trim();
      return stripped.length > 0 && cleanTitle.includes(stripped);
    });
  };

  return searchIn(scopedTemplates) ?? (fallbackTemplates.length > 0 ? searchIn(fallbackTemplates) : undefined);
}

function isSafeImageSrc(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith("data:image/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/")
  );
}

async function compressChecklistImageFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WebP)");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("ไฟล์รูปภาพมีขนาดใหญ่เกิน 15 MB กรุณาเลือกรูปที่เล็กลง");
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
      }
    };
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("ไม่สามารถประมวลผลรูปภาพนี้ได้"));
    el.src = rawDataUrl;
  });

  const encodeAt = (maxW: number, maxH: number, quality: number): string => {
    const scale = Math.min(1, maxW / img.width, maxH / img.height);
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("เบราว์เซอร์ไม่รองรับการย่อขนาดรูปภาพ");
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL("image/jpeg", quality);
  };

  let compressed = encodeAt(640, 480, 0.72);
  if (compressed.length > 105_000) {
    compressed = encodeAt(480, 360, 0.62);
  }
  if (compressed.length > 115_000) {
    compressed = encodeAt(400, 300, 0.52);
  }
  return compressed;
}

function sanitizeTemplateList(
  rawList: unknown,
  category: PreStartVehicleCategoryKey
): ChecklistTemplateItem[] {
  if (!Array.isArray(rawList)) return [];
  const defaults = getDefaultChecklistTemplateForCategory(category);
  const defaultById = new Map(defaults.map((item) => [item.id, item]));

  return rawList
    .filter(
      (item): item is ChecklistTemplateItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as ChecklistTemplateItem).categoryThai === "string" &&
        (item as ChecklistTemplateItem).categoryThai.trim().length > 0
    )
    .map((item, idx) => {
      const id =
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : `${category}-item-${idx + 1}`;
      const matchedDefault = defaultById.get(id);
      const rawImage = isSafeImageSrc(item.imageUrl) ? item.imageUrl.trim() : undefined;
      const criteriaLines = Array.isArray(item.criteriaLines)
        ? item.criteriaLines.filter((line): line is string => typeof line === "string" && line.trim().length > 0)
        : matchedDefault?.criteriaLines;
      return {
        id,
        orderNo: typeof item.orderNo === "number" ? item.orderNo : idx + 1,
        categoryThai: item.categoryThai.trim(),
        categoryEnglish:
          typeof item.categoryEnglish === "string" ? item.categoryEnglish.trim() : "",
        criteriaLines: criteriaLines && criteriaLines.length > 0 ? criteriaLines : undefined,
        imageUrl: item.photoCleared ? undefined : rawImage,
        photoCleared: item.photoCleared === true ? true : undefined,
        isCustom: Boolean(item.isCustom),
        sectionId: isInspectionSectionKey(item.sectionId) ? item.sectionId : undefined,
      };
    });
}

function loadLegacyCustomItems(): ChecklistTemplateItem[] {
  try {
    const raw = window.localStorage.getItem(LEGACY_CUSTOM_CHECKLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sanitizeTemplateList(parsed, "diesel_tractor").map((item) => ({
      ...item,
      isCustom: true,
    }));
  } catch {
    return [];
  }
}

function loadCategoryChecklistTemplates(): CategoryChecklistTemplateMap {
  const defaultsMap: CategoryChecklistTemplateMap = {
    diesel_tractor: getDefaultChecklistTemplateForCategory("diesel_tractor"),
    ev_tractor: getDefaultChecklistTemplateForCategory("ev_tractor"),
    trailer: getDefaultChecklistTemplateForCategory("trailer"),
    forklift: getDefaultChecklistTemplateForCategory("forklift"),
    clamp_truck: getDefaultChecklistTemplateForCategory("clamp_truck"),
  };

  try {
    const raw = window.localStorage.getItem(CATEGORY_CHECKLIST_TEMPLATES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const result = { ...defaultsMap };
        for (const cat of ALL_PRESTART_CATEGORIES) {
          if (Array.isArray((parsed as Record<string, unknown>)[cat])) {
            result[cat] = sanitizeTemplateList((parsed as Record<string, unknown>)[cat], cat);
          }
        }
        return result;
      }
    }
  } catch {
    // Ignore storage read errors and fall back to defaults
  }

  // First-time migration from legacy v1 key: attach legacy items ONLY to diesel_tractor
  const legacyItems = loadLegacyCustomItems();
  if (legacyItems.length > 0) {
    const existingTitles = new Set(
      defaultsMap.diesel_tractor.map((item) => item.categoryThai.trim().toLowerCase())
    );
    const dedupedLegacy = legacyItems.filter(
      (item) => !existingTitles.has(item.categoryThai.trim().toLowerCase())
    );
    defaultsMap.diesel_tractor = [...defaultsMap.diesel_tractor, ...dedupedLegacy];
  }

  return defaultsMap;
}

function saveCategoryChecklistTemplates(map: CategoryChecklistTemplateMap): void {
  try {
    window.localStorage.setItem(CATEGORY_CHECKLIST_TEMPLATES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Fallback: strip large base64 data URLs only if localStorage quota is exceeded
    try {
      const stripped = {} as CategoryChecklistTemplateMap;
      for (const cat of ALL_PRESTART_CATEGORIES) {
        stripped[cat] = map[cat].map((item) => {
          if (item.imageUrl && item.imageUrl.startsWith("data:image/")) {
            const { imageUrl: _img, ...rest } = item;
            return rest;
          }
          return item;
        });
      }
      window.localStorage.setItem(CATEGORY_CHECKLIST_TEMPLATES_STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore private browsing or storage restrictions
    }
  }
}

export {
  DEFAULT_INSPECTION_SECTIONS,
  ALL_PRESTART_CATEGORIES,
  FULL_REFERENCE_POSTER_URL,
  EV_REFERENCE_POSTER_URL,
  TRAILER_REFERENCE_POSTER_URL,
  FORKLIFT_REFERENCE_POSTER_URL,
  isInspectionSectionKey,
  getDefaultSectionsForCategory,
  sanitizeSectionConfigList,
  loadCategorySections,
  saveCategorySections,
  extractLeadingItemNumber,
  extractItemSequenceNumber,
  insertTemplateItemInOrder,
  sortTemplateItemsByLeadingNumber,
  inferSectionByOrder,
  resolveItemSection,
  getDefaultChecklistTemplateForCategory,
  resolveTemplateMetaForItem,
  isSafeImageSrc,
  compressChecklistImageFile,
  loadCategoryChecklistTemplates,
  saveCategoryChecklistTemplates,
};
export type {
  InspectionSectionKey,
  InspectionSectionConfig,
  CategorySectionsMap,
  ChecklistTemplateItem,
  CategoryChecklistTemplateMap,
};
