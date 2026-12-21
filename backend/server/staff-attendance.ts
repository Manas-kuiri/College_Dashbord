import { database } from "@/backend/db";
import type { User, Role } from "@/lib/types";
import {
  attendanceDay,
  attendanceTimeZone,
  canMarkOwnAttendance,
  canReadStaffReport,
  staffRoles,
  type StaffAttendanceEntry,
  type MyStaffAttendanceData,
  type StaffAttendanceReportData,
} from "@/lib/staff-attendance";
import { ApiError } from "./security";

interface StaffAttendanceDocument {
  id: string;
  user_id: string;
  date: string;
  checked_in_at: string;
  checked_out_at: string | null;
  name_at_check_in: string;
  role_at_check_in: Role;
  department_id: string;
  department_name: string;
  principal_private: boolean;
}
const collection = "staff_attendance";
async function requireAttendanceSetup() {
  if (
    !(await database().first("system", {
      key: "staff-attendance-schema",
      version: 1,
    }))
  )
    throw new ApiError(
      "Staff attendance needs a database update. The server owner must run npm run db:setup once.",
      503,
    );
}
const entry = (row: StaffAttendanceDocument): StaffAttendanceEntry => ({
  id: row.id,
  date: row.date,
  checkedInAt: row.checked_in_at,
  checkedOutAt: row.checked_out_at,
});
export function requireStaff(user: User) {
  if (!canMarkOwnAttendance(user.role))
    throw new ApiError("Staff attendance is not available to students.", 403);
}
export function requirePrincipalReport(user: User) {
  if (!canReadStaffReport(user.role))
    throw new ApiError(
      "Only the Principal can view staff attendance reports.",
      403,
    );
}
export function validateAttendanceDay(value: string, today: string) {
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(value + "T00:00:00Z")) ||
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value ||
    value > today
  )
    throw new ApiError("Choose a valid date from 2000 through today.");
  return value;
}
export async function ownAttendance(
  user: User,
  selectedMonth?: string,
  now = new Date(),
): Promise<MyStaffAttendanceData> {
  requireStaff(user);
  const today = attendanceDay(now),
    month = selectedMonth || today.slice(0, 7);
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) || month > today.slice(0, 7))
    throw new ApiError(
      "Choose a valid month from 2000 through the current month.",
    );
  await requireAttendanceSetup();
  const db = database();
  const rows = await db.find<StaffAttendanceDocument>(
    collection,
    {
      user_id: user.id,
      date: { $gte: month + "-01", $lte: month + "-31" },
    },
    { sort: { date: -1 } },
  );
  const todayRow =
    month === today.slice(0, 7)
      ? rows.find((row) => row.date === today)
      : await db.first<StaffAttendanceDocument>(collection, {
          user_id: user.id,
          date: today,
        });
  return {
    today,
    month,
    timeZone: attendanceTimeZone,
    todayEntry: todayRow ? entry(todayRow) : null,
    entries: rows.map(entry),
  };
}

/** Called inside dispatchRequest's transaction; identity/time never come from JSON. */
export async function markOwnAttendance(
  user: User,
  body: Record<string, unknown>,
  now = new Date(),
) {
  requireStaff(user);
  if (
    Object.keys(body).some((key) => !["action", "expectedDate"].includes(key))
  )
    throw new ApiError(
      "Submit only an action and the displayed attendance date.",
    );
  if (!["check-in", "check-out"].includes(String(body.action)))
    throw new ApiError("Choose check-in or check-out.");
  const today = attendanceDay(now);
  // A tab left open overnight must refresh before recording a different day.
  if (body.expectedDate !== today)
    throw new ApiError(
      "The college date has changed. Refresh attendance and try again.",
      409,
    );
  await requireAttendanceSetup();
  const db = database(),
    filter = { user_id: user.id, date: today };
  const existing = await db.first<StaffAttendanceDocument>(collection, filter);
  const isPrivate =
    user.role === "principal" || existing?.principal_private === true;
  if (body.action === "check-in" && !existing) {
    await db.insert(collection, {
      id: crypto.randomUUID(),
      ...filter,
      checked_in_at: now.toISOString(),
      checked_out_at: null,
      name_at_check_in: user.name,
      role_at_check_in: user.role,
      department_id: user.departmentId || "",
      department_name: user.departmentName || "",
      principal_private: isPrivate,
    });
  } else if (body.action === "check-out") {
    if (!existing) throw new ApiError("Check in before you check out.", 409);
    if (!existing.checked_out_at) {
      if (now.getTime() < Date.parse(existing.checked_in_at))
        throw new ApiError(
          "The server clock is earlier than your check-in. Try again later.",
          409,
        );
      await db.update(collection, filter, {
        checked_out_at: now.toISOString(),
        principal_private: isPrivate,
      });
    }
  }
  // Promotion to Principal during a day also makes that day's record private.
  if (existing && isPrivate && !existing.principal_private)
    await db.update(collection, filter, { principal_private: true });
  // Intentionally no general audit event: it would disclose Principal attendance.
  return ownAttendance(user, undefined, now);
}

/** Run with a snapshot so role changes and report rows are read consistently. */
export async function staffAttendanceReport(
  user: User,
  selectedDate?: string,
  now = new Date(),
): Promise<StaffAttendanceReportData> {
  requirePrincipalReport(user);
  const today = attendanceDay(now),
    date = validateAttendanceDay(selectedDate || today, today);
  await requireAttendanceSetup();
  const db = database();
  const people = await db.find(
    "users",
    {
      role: { $in: staffRoles.filter((role) => role !== "principal") },
    },
    {
      projection: {
        id: 1,
        name: 1,
        role: 1,
        status: 1,
        department_id: 1,
        created_at: 1,
      },
    },
  );
  const rows = await db.find<StaffAttendanceDocument>(collection, {
    date,
    user_id: { $in: people.map((person) => person.id) },
  });
  const byUser = new Map(rows.map((row) => [row.user_id, row]));
  const departments = new Map(
    (
      await db.find(
        "departments",
        {},
        {
          projection: { id: 1, name: 1 },
        },
      )
    ).map((department) => [department.id, department.name]),
  );
  return {
    today,
    date,
    timeZone: attendanceTimeZone,
    rows: people
      .flatMap((person) => {
        const record = byUser.get(person.id);
        // Private at creation stays private even if the owner later changes role.
        if (
          record?.principal_private ||
          record?.role_at_check_in === "principal"
        )
          return [];
        if (
          !record &&
          (person.status !== "approved" ||
            (person.created_at &&
              attendanceDay(new Date(person.created_at)) > date))
        )
          return [];
        return [
          {
            userId: person.id,
            name: record?.name_at_check_in || person.name,
            role: record?.role_at_check_in || person.role,
            departmentId: record?.department_id ?? person.department_id ?? "",
            departmentName:
              record?.department_name ??
              departments.get(person.department_id) ??
              "",
            accountStatus: person.status,
            attendance: record ? entry(record) : null,
          },
        ];
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
