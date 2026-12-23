/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from "xlsx";
import {
  VehiclePerformanceDataset,
  getPerfGroupLabel,
} from "./vehiclePerformanceAnalytics";
import { THAI_MONTHS } from "./movingCostReport";

function roundOrBlank(val: number | null | undefined, decimals = 2): number | string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "";
  return Number(val.toFixed(decimals));
}

export function exportVehiclePerformanceExcel(params: {
  dataset: VehiclePerformanceDataset;
  isEn: boolean;
  filterSummary: string;
}): void {
  const { dataset, isEn, filterSummary } = params;
  const wb = XLSX.utils.book_new();

  const periodLabel =
    dataset.selectedMonth === "all"
      ? isEn
        ? `Full Year ${dataset.year} (YTD)`
        : `ทั้งปี ${dataset.year} (สะสม)`
      : isEn
      ? `${THAI_MONTHS[dataset.selectedMonth - 1].enFull} ${dataset.year}`
      : `${THAI_MONTHS[dataset.selectedMonth - 1].thFull} ${dataset.year}`;

  const fs = dataset.fleetSummary;

  // Sheet 1: Executive Summary
  const summaryRows: Array<Record<string, string | number>> = [
    {
      [isEn ? "Section" : "หมวด"]: isEn ? "Report Period" : "งวดรายงาน",
      [isEn ? "Metric" : "ตัวชี้วัด"]: periodLabel,
      [isEn ? "Value" : "ค่าจริง"]: filterSummary,
      [isEn ? "Unit" : "หน่วย"]: "",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: "",
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: "",
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 1",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Actual Distance" : "ระยะทางวิ่งจริง",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.actualDistanceKm, 1),
      [isEn ? "Unit" : "หน่วย"]: "KM",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: roundOrBlank(dataset.fleetMom?.actualDistanceKmDiff, 1),
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: roundOrBlank(dataset.fleetYoy?.actualDistanceKmDiff, 1),
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 2",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Target Distance" : "เป้าหมายระยะทาง",
      [isEn ? "Value" : "ค่าจริง"]: fs.targetDistanceKm > 0 ? roundOrBlank(fs.targetDistanceKm, 1) : "",
      [isEn ? "Unit" : "หน่วย"]: "KM",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: "",
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: "",
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 3",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Performance Gap" : "ระยะห่างจากเป้าหมาย (Gap)",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.performanceGapKm, 1),
      [isEn ? "Unit" : "หน่วย"]: "KM",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: "",
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: "",
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 4",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Achievement" : "เปอร์เซ็นต์ความสำเร็จ",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.achievementPct, 1),
      [isEn ? "Unit" : "หน่วย"]: "%",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: roundOrBlank(dataset.fleetMom?.achievementPctDiff, 1),
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: roundOrBlank(dataset.fleetYoy?.achievementPctDiff, 1),
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 5",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Total Trips" : "จำนวนเที่ยววิ่ง",
      [isEn ? "Value" : "ค่าจริง"]: fs.totalTrips,
      [isEn ? "Unit" : "หน่วย"]: isEn ? "Trips" : "เที่ยว",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: roundOrBlank(dataset.fleetMom?.totalTripsDiff, 0),
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: roundOrBlank(dataset.fleetYoy?.totalTripsDiff, 0),
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 6",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Operating Hours (Hour-Meter)" : "เวลาวิ่งจริง (ชั่วโมงมิเตอร์)",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.operatingHours, 1),
      [isEn ? "Unit" : "หน่วย"]: isEn ? "Hours" : "ชั่วโมง",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: roundOrBlank(dataset.fleetMom?.operatingHoursDiff, 1),
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: roundOrBlank(dataset.fleetYoy?.operatingHoursDiff, 1),
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 7",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Trips / Hour" : "จำนวนเที่ยวต่อชั่วโมง",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.tripsPerHour, 2),
      [isEn ? "Unit" : "หน่วย"]: isEn ? "Trips/Hr" : "เที่ยว/ชม.",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: roundOrBlank(dataset.fleetMom?.tripsPerHourDiff, 2),
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: roundOrBlank(dataset.fleetYoy?.tripsPerHourDiff, 2),
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 8",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Cost per Ton" : "ต้นทุนต่อตัน",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.costPerTon, 2),
      [isEn ? "Unit" : "หน่วย"]: isEn ? "THB/Ton" : "บาท/ตัน",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: roundOrBlank(dataset.fleetMom?.costPerTonDiff, 2),
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: roundOrBlank(dataset.fleetYoy?.costPerTonDiff, 2),
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 9",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "Fuel Consumption (ICE)" : "อัตราการใช้น้ำมัน (รถเครื่องยนต์)",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.fuelLitersPerHour, 2),
      [isEn ? "Unit" : "หน่วย"]: isEn ? "L/Hr" : "ลิตร/ชม.",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: roundOrBlank(dataset.fleetMom?.fuelLitersPerHourDiff, 2),
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: roundOrBlank(dataset.fleetYoy?.fuelLitersPerHourDiff, 2),
    },
    {
      [isEn ? "Section" : "หมวด"]: "KPI 10",
      [isEn ? "Metric" : "ตัวชี้วัด"]: isEn ? "EV Energy Consumption" : "อัตราการใช้พลังงานไฟฟ้า (รถ EV)",
      [isEn ? "Value" : "ค่าจริง"]: roundOrBlank(fs.evKwhPerHour, 2),
      [isEn ? "Unit" : "หน่วย"]: isEn ? "kWh/Hr" : "kWh/ชม.",
      [isEn ? "MoM Delta" : "เทียบเดือนก่อน (MoM)"]: "",
      [isEn ? "YoY Delta" : "เทียบปีก่อน (YoY)"]: "",
    },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, "1_Executive_Summary");

  // Sheet 2: Per-Vehicle KPIs
  const perVehicleRows = dataset.vehicles.map((v) => ({
    [isEn ? "Vehicle ID" : "รหัสรถ"]: v.profile.vehicleId,
    [isEn ? "Group" : "กลุ่มรถ"]: getPerfGroupLabel(v.profile.groupId, isEn),
    [isEn ? "Power Type" : "พลังงาน"]:
      v.profile.powerType === "ev"
        ? "EV"
        : v.profile.powerType === "trailer"
        ? isEn
          ? "Trailer"
          : "หางลาก"
        : "ICE",
    [isEn ? "Start KM" : "เลขไมล์เริ่ม"]: roundOrBlank(v.startKm, 1),
    [isEn ? "End KM" : "เลขไมล์สิ้นสุด"]: roundOrBlank(v.endKm, 1),
    [isEn ? "Actual Distance (KM)" : "ระยะทางจริง (KM)"]: roundOrBlank(v.actualDistanceKm, 1),
    [isEn ? "Target Distance (KM)" : "เป้าหมาย (KM)"]: v.targetDistanceKm > 0 ? roundOrBlank(v.targetDistanceKm, 1) : "",
    [isEn ? "Gap (KM)" : "Gap (KM)"]: roundOrBlank(v.performanceGapKm, 1),
    [isEn ? "Achievement (%)" : "ความสำเร็จ (%)"]: roundOrBlank(v.achievementPct, 1),
    [isEn ? "Total Trips" : "จำนวนเที่ยว"]: v.totalTrips,
    [isEn ? "Total Ton" : "น้ำหนักรวม (ตัน)"]: roundOrBlank(v.totalTon, 2),
    [isEn ? "Start Hours" : "ชม.มิเตอร์เริ่ม"]: roundOrBlank(v.startHours, 1),
    [isEn ? "End Hours" : "ชม.มิเตอร์สิ้นสุด"]: roundOrBlank(v.endHours, 1),
    [isEn ? "Operating Hours" : "เวลาวิ่งจริง (ชม.)"]: roundOrBlank(v.operatingHours, 1),
    [isEn ? "Trips/Hr" : "เที่ยว/ชม."]: roundOrBlank(v.tripsPerHour, 2),
    [isEn ? "Fuel (Liters)" : "น้ำมัน (ลิตร)"]: roundOrBlank(v.fuelLiters, 2),
    [isEn ? "Fuel Rate (L/Hr)" : "อัตราใช้น้ำมัน (ลิตร/ชม.)"]: roundOrBlank(v.fuelLitersPerHour, 2),
    [isEn ? "EV Energy (kWh)" : "ไฟฟ้า (kWh)"]: roundOrBlank(v.evEnergyKwh, 2),
    [isEn ? "EV Rate (kWh/Hr)" : "อัตราใช้ไฟฟ้า (kWh/ชม.)"]: roundOrBlank(v.evKwhPerHour, 2),
    [isEn ? "EV Electricity Cost (THB)" : "ค่าไฟฟ้า EV (บาท)"]: roundOrBlank(v.evEnergyCost, 2),
    [isEn ? "Fuel Cost (THB)" : "ค่าน้ำมัน (บาท)"]: roundOrBlank(v.fuelCost, 2),
    [isEn ? "Repair Cost (THB)" : "ค่าซ่อม (บาท)"]: roundOrBlank(v.repairCost, 2),
    [isEn ? "PM Cost (THB)" : "ค่า PM (บาท)"]: roundOrBlank(v.pmCost, 2),
    [isEn ? "Tire Cost (THB)" : "ค่ายาง (บาท)"]: roundOrBlank(v.tireCost, 2),
    [isEn ? "Total Cost (THB)" : "ต้นทุนรวม (บาท)"]: roundOrBlank(v.totalCost, 2),
    [isEn ? "Cost/Ton (THB)" : "ต้นทุน/ตัน (บาท/ตัน)"]: roundOrBlank(v.costPerTon, 2),
    [isEn ? "Meter Source" : "แหล่งมิเตอร์"]: v.meterSource,
  }));
  const wsVehicles = XLSX.utils.json_to_sheet(perVehicleRows);
  XLSX.utils.book_append_sheet(wb, wsVehicles, "2_Per_Vehicle_KPIs");

  // Sheet 3: Monthly 12-Month Trend
  const trendRows = dataset.monthlyTrend.map((m) => ({
    [isEn ? "Month" : "เดือน"]: isEn ? `${m.enFull} ${dataset.year}` : `${m.thFull} ${dataset.year}`,
    [isEn ? "Actual KM" : "ระยะทางจริง (KM)"]: roundOrBlank(m.actualDistanceKm, 1),
    [isEn ? "Target KM" : "เป้าหมาย (KM)"]: m.targetDistanceKm > 0 ? roundOrBlank(m.targetDistanceKm, 1) : "",
    [isEn ? "Gap KM" : "Gap (KM)"]: roundOrBlank(m.performanceGapKm, 1),
    [isEn ? "Achievement (%)" : "ความสำเร็จ (%)"]: roundOrBlank(m.achievementPct, 1),
    [isEn ? "YoY Actual KM" : `ระยะทางปี ${dataset.year - 1} (KM)`]: roundOrBlank(m.yoyActualDistanceKm, 1),
    [isEn ? "Trips" : "จำนวนเที่ยว"]: m.totalTrips,
    [isEn ? "Operating Hours" : "ชั่วโมงมิเตอร์"]: roundOrBlank(m.operatingHours, 1),
    [isEn ? "Trips/Hr" : "เที่ยว/ชม."]: roundOrBlank(m.tripsPerHour, 2),
    [isEn ? "Tonnage (Ton)" : "น้ำหนักรวม (ตัน)"]: roundOrBlank(m.totalTon, 2),
    [isEn ? "Total Cost (THB)" : "ต้นทุนรวม (บาท)"]: roundOrBlank(m.totalCost, 2),
    [isEn ? "Cost/Ton" : "บาท/ตัน"]: roundOrBlank(m.costPerTon, 2),
    [isEn ? "YoY Cost/Ton" : `บาท/ตัน ปี ${dataset.year - 1}`]: roundOrBlank(m.yoyCostPerTon, 2),
    [isEn ? "ICE Fuel (L)" : "น้ำมันรวม (ลิตร)"]: roundOrBlank(m.fuelLiters, 2),
    [isEn ? "ICE L/Hr" : "ลิตร/ชม."]: roundOrBlank(m.fuelLitersPerHour, 2),
  }));
  const wsTrend = XLSX.utils.json_to_sheet(trendRows);
  XLSX.utils.book_append_sheet(wb, wsTrend, "3_Monthly_12M_Trend");

  // Sheet 4: ICE Fuel Analysis
  const iceRows = dataset.vehicles
    .filter((v) => v.profile.powerType === "ice")
    .map((v) => ({
      [isEn ? "Vehicle ID" : "รหัสรถ"]: v.profile.vehicleId,
      [isEn ? "Group" : "กลุ่มรถ"]: getPerfGroupLabel(v.profile.groupId, isEn),
      [isEn ? "Fuel Liters" : "น้ำมันที่ใช้ (ลิตร)"]: roundOrBlank(v.fuelLiters, 2),
      [isEn ? "Fuel Cost (THB)" : "ค่าน้ำมัน (บาท)"]: roundOrBlank(v.fuelCost, 2),
      [isEn ? "Operating Hours" : "ชั่วโมงมิเตอร์"]: roundOrBlank(v.operatingHours, 1),
      [isEn ? "Liters/Hour" : "อัตราการใช้น้ำมัน (ลิตร/ชม.)"]: roundOrBlank(v.fuelLitersPerHour, 2),
      [isEn ? "Group Avg L/Hr" : "ค่าเฉลี่ยกลุ่ม (ลิตร/ชม.)"]: roundOrBlank(
        dataset.groupAvgFuelRate[v.profile.groupId] ?? null,
        2
      ),
      [isEn ? "Actual KM" : "ระยะทางจริง (KM)"]: roundOrBlank(v.actualDistanceKm, 1),
      [isEn ? "KM/Liter" : "กม./ลิตร"]: roundOrBlank(v.kmPerLiter, 2),
    }));
  const wsIce = XLSX.utils.json_to_sheet(iceRows);
  XLSX.utils.book_append_sheet(wb, wsIce, "4_Fuel_ICE_Analysis");

  // Sheet 5: EV Energy Analysis
  const evRows = dataset.vehicles
    .filter((v) => v.profile.powerType === "ev")
    .map((v) => ({
      [isEn ? "Vehicle ID" : "รหัสรถ"]: v.profile.vehicleId,
      [isEn ? "Actual KM" : "ระยะทางจริง (KM)"]: roundOrBlank(v.actualDistanceKm, 1),
      [isEn ? "Target KM" : "เป้าหมาย (KM)"]: v.targetDistanceKm > 0 ? roundOrBlank(v.targetDistanceKm, 1) : "",
      [isEn ? "Gap KM" : "Gap (KM)"]: roundOrBlank(v.performanceGapKm, 1),
      [isEn ? "Trips" : "จำนวนเที่ยว"]: v.totalTrips,
      [isEn ? "Operating Hours" : "ชั่วโมงมิเตอร์"]: roundOrBlank(v.operatingHours, 1),
      [isEn ? "Trips/Hr" : "เที่ยว/ชม."]: roundOrBlank(v.tripsPerHour, 2),
      [isEn ? "EV Energy (kWh)" : "พลังงานไฟฟ้า (kWh)"]: roundOrBlank(v.evEnergyKwh, 2),
      [isEn ? "EV Rate (kWh/Hr)" : "อัตราใช้ไฟฟ้า (kWh/ชม.)"]: roundOrBlank(v.evKwhPerHour, 2),
      [isEn ? "Electricity Cost (THB)" : "ค่าไฟฟ้า (บาท)"]: roundOrBlank(v.evEnergyCost, 2),
      [isEn ? "Total Cost (THB)" : "ต้นทุนรวม (บาท)"]: roundOrBlank(v.totalCost, 2),
      [isEn ? "Cost/Ton (THB)" : "บาท/ตัน"]: roundOrBlank(v.costPerTon, 2),
    }));
  const wsEv = XLSX.utils.json_to_sheet(evRows);
  XLSX.utils.book_append_sheet(wb, wsEv, "5_EV_Energy_Analysis");

  // Sheet 6: Data Quality Alerts
  const alertRows = dataset.anomalies.map((a) => ({
    [isEn ? "Severity" : "ระดับ"]: a.severity.toUpperCase(),
    [isEn ? "Vehicle ID" : "รหัสรถ"]: a.vehicleId,
    [isEn ? "Month" : "เดือน"]: a.monthKey,
    [isEn ? "Code" : "รหัสตรวจสอบ"]: a.code,
    [isEn ? "Detail" : "รายละเอียด"]: isEn ? a.messageEn : a.messageTh,
  }));
  const wsAlerts = XLSX.utils.json_to_sheet(
    alertRows.length > 0
      ? alertRows
      : [
          {
            [isEn ? "Status" : "สถานะ"]: isEn
              ? "No data quality anomalies detected for this period"
              : "ไม่พบความผิดปกติของข้อมูลในงวดนี้",
          },
        ]
  );
  XLSX.utils.book_append_sheet(wb, wsAlerts, "6_Data_Quality_Alerts");

  const monthTag =
    dataset.selectedMonth === "all"
      ? "FY"
      : `M${String(dataset.selectedMonth).padStart(2, "0")}`;
  XLSX.writeFile(wb, `Vehicle_Performance_${dataset.year}_${monthTag}.xlsx`);
}
