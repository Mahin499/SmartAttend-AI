/**
 * XLSX Export Utility for SmartAttend AI
 * Uses SheetJS (xlsx) for proper .xlsx generation with daily/monthly sheets.
 */
import * as XLSX from "xlsx";

export interface AttendanceRow {
  name: string;
  register_number: string;
  class_name: string;
  department: string;
  date: string;
  period?: string;
  marked_time: string;
  status: string;
  confidence: number | null;
}

/**
 * Export daily attendance to a single-sheet .xlsx file.
 */
export function exportDailyXlsx(data: AttendanceRow[], dateStr: string) {
  if (!data || data.length === 0) return;

  const rows = data.map((r) => ({
    "Student Name": r.name,
    "Register Number": r.register_number,
    "Class": r.class_name,
    "Department": r.department,
    "Period": r.period || "LIVE_SESSION",
    "Time": r.marked_time ? new Date(r.marked_time).toLocaleTimeString() : "",
    "Status": r.status,
    "Confidence (%)": r.confidence ?? "N/A",
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, dateStr || "Daily");

  // Auto-size columns
  const colWidths = Object.keys(rows[0]).map((key) => ({
    wch: Math.max(key.length, ...rows.map((r) => String((r as any)[key] || "").length)) + 2,
  }));
  ws["!cols"] = colWidths;

  XLSX.writeFile(wb, `attendance_${dateStr}.xlsx`);
}

/**
 * Export period-wise attendance to .xlsx with one sheet per period.
 */
export function exportPeriodWiseXlsx(data: AttendanceRow[], dateStr: string) {
  if (!data || data.length === 0) return;

  const wb = XLSX.utils.book_new();

  // Group by period
  const byPeriod = new Map<string, AttendanceRow[]>();
  data.forEach((r) => {
    const period = r.period || "LIVE_SESSION";
    if (!byPeriod.has(period)) byPeriod.set(period, []);
    byPeriod.get(period)!.push(r);
  });

  // Create sheet for each period
  byPeriod.forEach((periodData, periodName) => {
    const rows = periodData.map((r) => ({
      "Student Name": r.name,
      "Register Number": r.register_number,
      "Class": r.class_name,
      "Department": r.department,
      "Time": r.marked_time ? new Date(r.marked_time).toLocaleTimeString() : "",
      "Status": r.status,
      "Confidence (%)": r.confidence ?? "N/A",
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    // Sanitize sheet name (max 31 chars, no special chars)
    const safeName = periodName.replace(/[\\/*?[\]:]/g, "").slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, safeName || "Sheet");
  });

  // Also add a summary "All Periods" sheet
  const allRows = data.map((r) => ({
    "Student Name": r.name,
    "Register Number": r.register_number,
    "Class": r.class_name,
    "Period": r.period || "LIVE_SESSION",
    "Time": r.marked_time ? new Date(r.marked_time).toLocaleTimeString() : "",
    "Status": r.status,
    "Confidence (%)": r.confidence ?? "N/A",
  }));
  const wsAll = XLSX.utils.json_to_sheet(allRows);
  XLSX.utils.book_append_sheet(wb, wsAll, "All Periods");

  XLSX.writeFile(wb, `attendance_period_wise_${dateStr}.xlsx`);
}

export interface MonthlyStudentRow {
  name: string;
  register_number: string;
  class_name: string;
  present: number;
  absent: number;
  late: number;
  total: number;
  percentage: number;
}

/**
 * Export monthly summary to .xlsx with a summary sheet and daily breakdown.
 */
export function exportMonthlyXlsx(
  summaryData: MonthlyStudentRow[],
  dailyData: AttendanceRow[],
  month: string,
  year: string,
) {
  const wb = XLSX.utils.book_new();

  // Summary sheet
  if (summaryData.length > 0) {
    const summaryRows = summaryData.map((s) => ({
      "Student Name": s.name,
      "Register Number": s.register_number,
      "Class": s.class_name,
      "Present": s.present,
      "Absent": s.absent,
      "Late": s.late,
      "Total Sessions": s.total,
      "Attendance (%)": s.percentage,
    }));
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, `${month} Summary`);
  }

  // Daily breakdown sheets (group by date)
  if (dailyData.length > 0) {
    const byDate = new Map<string, AttendanceRow[]>();
    dailyData.forEach((r) => {
      const d = r.date || "Unknown";
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d)!.push(r);
    });

    byDate.forEach((dateData, dateKey) => {
      const rows = dateData.map((r) => ({
        "Student Name": r.name,
        "Register Number": r.register_number,
        "Class": r.class_name,
        "Time": r.marked_time ? new Date(r.marked_time).toLocaleTimeString() : "",
        "Status": r.status,
        "Confidence (%)": r.confidence ?? "N/A",
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const safeName = dateKey.replace(/[\\/*?[\]:]/g, "").slice(0, 31);
      XLSX.utils.book_append_sheet(wb, ws, safeName);
    });
  }

  XLSX.writeFile(wb, `attendance_monthly_${month}_${year}.xlsx`);
}
