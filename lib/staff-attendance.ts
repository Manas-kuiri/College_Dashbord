import type { Role } from "./types";

export const attendanceTimeZone = "Asia/Kolkata";
export const staffRoles: Role[] = [
  "admin",
  "principal",
  "hod",
  "teacher",
  "clerk",
  "accountant",
  "librarian",
  "exam_officer",
];
export const canMarkOwnAttendance = (role: Role) => staffRoles.includes(role);
export const canReadStaffReport = (role: Role) => role === "principal";

/** Server and browser use the same college date, independent of device timezone. */
export function attendanceDay(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: attendanceTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function attendanceTime(value: string | null): string {
  return value
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: attendanceTimeZone,
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(value))
    : "—";
}
export function attendanceDuration(entry: StaffAttendanceEntry): string {
  if (!entry.checkedOutAt) return "—";
  const minutes = Math.max(
    0,
    Math.floor(
      (Date.parse(entry.checkedOutAt) - Date.parse(entry.checkedInAt)) / 60000,
    ),
  );
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
export interface StaffAttendanceEntry {
  id: string;
  date: string;
  checkedInAt: string;
  checkedOutAt: string | null;
}
export interface MyStaffAttendanceData {
  today: string;
  month: string;
  timeZone: string;
  todayEntry: StaffAttendanceEntry | null;
  entries: StaffAttendanceEntry[];
}
export interface StaffAttendanceReportRow {
  userId: string;
  name: string;
  role: Role;
  departmentId: string;
  departmentName: string;
  accountStatus: string;
  attendance: StaffAttendanceEntry | null;
}
export interface StaffAttendanceReportData {
  today: string;
  date: string;
  timeZone: string;
  rows: StaffAttendanceReportRow[];
}
