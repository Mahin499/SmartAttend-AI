import * as XLSX from 'xlsx';

export interface AttendanceRecord {
  name: string;
  register_number: string;
  date: string;
  time: string;
  status: string;
  confidence: number;
}

export const exportAttendanceToExcel = (data: AttendanceRecord[], fileName: string = 'Attendance_Report.xlsx') => {
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
  XLSX.writeFile(wb, fileName);
};
