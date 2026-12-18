import type { Attendance, SchoolRecord, User } from "./types";

export const eventCategories = [
  "Seminar",
  "Examination",
  "Holiday",
  "Cultural",
  "Sports",
  "Meeting",
  "Other",
];
export const progressActivities = [
  "Classwork",
  "Homework",
  "Presentation",
  "Practical",
  "Other",
];
export const progressStatuses = ["On track", "Needs support", "Completed"];

export function canManageEvent(user: User, data?: Record<string, unknown>) {
  if (["admin", "principal"].includes(user.role)) return true;
  if (user.role === "hod")
    return (
      !!user.departmentId && (!data || data.departmentId === user.departmentId)
    );
  return user.role === "clerk" && (!data || data.category !== "Holiday");
}

export function eventOnDay(record: SchoolRecord, day: string) {
  return (
    String(record.data.date) <= day &&
    String(record.data.endDate || record.data.date) >= day
  );
}

export function shiftMonth(month: string, offset: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
}

/** Six complete Monday–Sunday weeks, using UTC arithmetic to avoid DST shifts. */
export function calendarDays(month: string): string[] {
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) =>
    new Date(Date.UTC(year, number - 1, 1 - offset + i))
      .toISOString()
      .slice(0, 10),
  );
}

export function attendanceSummary(entries: Attendance[]) {
  const count = (status: string) =>
    entries.filter((entry) => entry.status === status).length;
  const present = count("Present"),
    late = count("Late"),
    absent = count("Absent"),
    excused = count("Excused");
  return {
    present,
    late,
    absent,
    excused,
    recorded: entries.length,
    rate: entries.length
      ? Math.round(((present + late) / entries.length) * 100)
      : null,
  };
}
