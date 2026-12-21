import assert from "node:assert/strict";
import { database, transaction } from "../../backend/db";
import { attendanceDay } from "../../lib/staff-attendance";
import type { Role } from "../../lib/types";
import {
  sessionCookie,
  scopedPublicUser,
  userWithDepartment,
} from "../../backend/server/security";
import {
  markOwnAttendance,
  ownAttendance,
} from "../../backend/server/staff-attendance";

export async function verifyStaffAttendance({
  api,
  check,
  principal,
  staff,
  student,
  bengali,
}: {
  api: (
    path: string,
    cookie?: string,
    body?: any,
    extra?: Record<string, string>,
    method?: string,
  ) => Promise<{ status: number; data: any; headers: Headers }>;
  check: (condition: unknown, label: string) => void;
  principal: string;
  staff: Record<string, { id: string; cookie: string }>;
  student: string;
  bengali: any;
}) {
  const db = database(),
    path = "/api/staff-attendance",
    report = path + "/report";
  const day = attendanceDay(),
    month = day.slice(0, 7);
  const mark = (cookie: string, action = "check-in", extra = {}) =>
    api(path, cookie, { action, expectedDate: day, ...extra });
  const principalUser = (await api("/api/auth", principal)).data.user;
  async function fixture(role: Role, name: string, departmentId = "") {
    const id = crypto.randomUUID();
    const cookie = await transaction(async () => {
      await db.insert("users", {
        id,
        name,
        role,
        email: id + "@example.test",
        password_hash: "test-session-fixture",
        status: "approved",
        department_id: departmentId || null,
        assigned_classes: [],
        assigned_subjects: [],
        created_at: "2025-01-01T00:00:00Z",
      });
      return (
        await sessionCookie(id, new Request("http://localhost:5173"))
      ).split(";")[0];
    });
    return { id, cookie };
  }
  const legacyAdmin = await fixture("admin", "Legacy admin"),
    otherPrincipal = await fixture("principal", "Second Principal"),
    otherTeacher = await fixture("teacher", "Bengali teacher", bengali.id),
    clockUser = await fixture("clerk", "Clock boundary staff");
  check(
    (await api(path)).status === 401 &&
      (await api(report)).status === 401 &&
      (await mark("")).status === 401,
    "Anonymous staff attendance reads and writes are denied",
  );
  check(
    (await api(path, student)).status === 403 &&
      (await api(report, student)).status === 403 &&
      (await mark(student)).status === 403 &&
      (await mark(student, "check-out")).status === 403,
    "Students cannot read, check in, check out or request staff reports directly",
  );
  for (const [role, person] of Object.entries({
    ...staff,
    admin: legacyAdmin,
  })) {
    const initial = await api(path, person.cookie);
    check(
      initial.status === 200 &&
        initial.data.entries.length === 0 &&
        initial.data.todayEntry === null,
      role + " starts with a personal empty attendance register",
    );
    check(
      (await api(report, person.cookie)).status === 403,
      role + " cannot access the Principal staff report",
    );
  }
  check(
    (await mark(staff.teacher.cookie, "check-out")).status === 409,
    "Check-out before check-in is rejected",
  );
  for (const extra of [
    { userId: principalUser.id },
    { user_id: staff.hod.id },
    { date: "2000-01-01" },
    { checked_in_at: "2020-01-01T00:00:00Z" },
    { principal_private: false },
    { role: "principal" },
  ])
    check(
      (await mark(staff.teacher.cookie, "check-in", extra)).status === 400,
      "Staff cannot supply attendance identity, time, date or privacy fields: " +
        Object.keys(extra)[0],
    );
  check(
    (
      await mark(staff.teacher.cookie, "check-in", {
        expectedDate: "2000-01-01",
      })
    ).status === 409 &&
      (await db.count("staff_attendance", { user_id: staff.teacher.id })) === 0,
    "An outdated open tab cannot record attendance for a different day",
  );
  check(
    (
      await api(
        path,
        staff.teacher.cookie,
        { action: "check-in", expectedDate: day },
        { Origin: "https://other.example" },
      )
    ).status === 403,
    "Staff check-in rejects cross-origin requests",
  );
  const concurrent = await Promise.all([
    mark(staff.teacher.cookie),
    mark(staff.teacher.cookie),
  ]);
  check(
    concurrent.every((result) => result.status === 200) &&
      new Set(concurrent.map((result) => result.data.todayEntry.id)).size ===
        1 &&
      (await db.count("staff_attendance", {
        user_id: staff.teacher.id,
        date: day,
      })) === 1,
    "Concurrent check-in retries produce exactly one daily record",
  );
  const first = concurrent[0].data.todayEntry;
  check(
    first.date === day &&
      attendanceDay(new Date(first.checkedInAt)) === day &&
      first.checkedOutAt === null &&
      concurrent[0].data.timeZone === "Asia/Kolkata",
    "Check-in date, timestamp and college timezone come from the server",
  );
  const duplicate = await mark(staff.teacher.cookie);
  check(
    duplicate.data.todayEntry.checkedInAt === first.checkedInAt,
    "Repeated check-in preserves the original arrival time",
  );
  const outs = await Promise.all([
    mark(staff.teacher.cookie, "check-out"),
    mark(staff.teacher.cookie, "check-out"),
  ]);
  check(
    outs.every((result) => result.status === 200) &&
      outs[0].data.todayEntry.checkedOutAt ===
        outs[1].data.todayEntry.checkedOutAt &&
      Date.parse(outs[0].data.todayEntry.checkedOutAt) >=
        Date.parse(first.checkedInAt),
    "Concurrent check-out is idempotent and cannot precede arrival",
  );
  check(
    (await mark(staff.teacher.cookie)).data.todayEntry.checkedOutAt ===
      outs[0].data.todayEntry.checkedOutAt,
    "Check-in after check-out cannot reopen or overwrite the day's record",
  );
  for (const [role, person] of Object.entries({
    ...staff,
    admin: legacyAdmin,
  })) {
    const result = await mark(person.cookie);
    check(
      result.status === 200 &&
        result.data.entries.length === 1 &&
        (await db.first("staff_attendance", { id: result.data.todayEntry.id }))
          .user_id === person.id,
      role + " can record and see only their own attendance",
    );
  }
  await mark(otherTeacher.cookie);
  const auditCounts = [
    await db.count("account_audit"),
    await db.count("college_audit"),
  ];
  const principalEntry = await mark(principal),
    secondPrincipalEntry = await mark(otherPrincipal.cookie);
  check(
    principalEntry.status === 200 &&
      secondPrincipalEntry.status === 200 &&
      principalEntry.data.entries.length === 1 &&
      secondPrincipalEntry.data.entries.length === 1 &&
      principalEntry.data.todayEntry.id !==
        secondPrincipalEntry.data.todayEntry.id,
    "Each Principal can check in and sees only their individual attendance",
  );
  check(
    (await mark(principal, "check-out")).status === 200 &&
      (await db.first("staff_attendance", { user_id: principalUser.id }))
        .principal_private === true,
    "Principal check-out preserves private attendance ownership",
  );
  check(
    auditCounts[0] === (await db.count("account_audit")) &&
      auditCounts[1] === (await db.count("college_audit")),
    "Principal attendance does not leak into shared activity/audit feeds",
  );
  const daily = await api(report, principal);
  check(
    daily.status === 200 &&
      daily.data.rows.some(
        (row: any) => row.userId === staff.teacher.id && row.attendance,
      ) &&
      daily.data.rows.some(
        (row: any) =>
          row.userId === otherTeacher.id && row.departmentId === bengali.id,
      ),
    "Principal reports show recorded attendance across departments and college offices",
  );
  check(
    daily.data.rows.every((row: any) => row.role !== "principal") &&
      !JSON.stringify(daily.data).includes(principalEntry.data.todayEntry.id) &&
      !JSON.stringify(daily.data).includes(
        secondPrincipalEntry.data.todayEntry.id,
      ) &&
      (await api(report, otherPrincipal.cookie)).data.rows.every(
        (row: any) => row.role !== "principal",
      ),
    "No Principal record or account appears in another Principal's report or its export payload",
  );
  check(
    daily.data.rows.find((row: any) => row.userId === clockUser.id)
      ?.attendance === null,
    "An approved staff member without a daily check-in is unmarked, not absent",
  );
  check(
    daily.headers.get("cache-control") === "no-store" &&
      (await api(path, principal)).headers.get("cache-control") === "no-store",
    "Private attendance responses cannot be cached",
  );
  check(
    !JSON.stringify(daily.data).includes("password_hash") &&
      !JSON.stringify(daily.data).includes("@example.test"),
    "Staff reports disclose no credentials or login email addresses",
  );
  for (const cookie of [
    student,
    staff.teacher.cookie,
    staff.hod.cookie,
    legacyAdmin.cookie,
    otherPrincipal.cookie,
  ])
    check(
      (await api(path + "?userId=" + principalUser.id, cookie)).status >= 400,
      "A query parameter cannot select another user's private attendance",
    );
  for (const cookie of [principal, legacyAdmin.cookie, student]) {
    for (const endpoint of ["/api/school", "/api/college", "/api/accounts"]) {
      const response = await api(endpoint, cookie);
      check(
        !JSON.stringify(response.data).includes(
          principalEntry.data.todayEntry.id,
        ) && !JSON.stringify(response.data).includes(first.id),
        "General data/export endpoint " +
          endpoint +
          " contains no staff attendance records",
      );
    }
  }
  check(
    (
      await api("/api/school", principal, {
        action: "record",
        kind: "staff_attendance",
        data: { userId: principalUser.id },
      })
    ).status === 403,
    "Generic record editing cannot bypass the private attendance API",
  );
  check(
    (await api(path, principal, { action: "delete", id: first.id })).status ===
      400 &&
      (await api(path, principal, undefined, {}, "DELETE")).status === 404 &&
      (await mark(principal, "check-out", { userId: staff.teacher.id }))
        .status === 400,
    "Even the Principal cannot edit, delete or mark attendance for someone else",
  );
  for (const monthValue of [
    "2026-13",
    "2026-00",
    "2099-01",
    "2026-1",
    "../users",
  ])
    check(
      (
        await api(
          path + "?month=" + encodeURIComponent(monthValue),
          staff.teacher.cookie,
        )
      ).status === 400,
      "Invalid/future personal history month is rejected: " + monthValue,
    );
  for (const dateValue of [
    "2026-02-30",
    "2099-01-01",
    "2026-00-01",
    "2026-1-1",
  ])
    check(
      (await api(report + "?date=" + dateValue, principal)).status === 400,
      "Invalid/future staff report date is rejected: " + dateValue,
    );
  check(
    (await api(path + "?month=" + month, staff.teacher.cookie)).data.entries
      .length === 1,
    "Monthly history is bounded and remains personal",
  );

  // Changes of role must never turn a private Principal record into a public one.
  await transaction(() =>
    db.update("users", { id: otherPrincipal.id }, { role: "clerk" }),
  );
  check(
    !(await api(report, principal)).data.rows.some(
      (row: any) => row.userId === otherPrincipal.id,
    ) &&
      (await api(path, otherPrincipal.cookie)).data.todayEntry.id ===
        secondPrincipalEntry.data.todayEntry.id,
    "Former Principal attendance stays private to its owner after a role change",
  );
  await transaction(() =>
    db.update("users", { id: otherTeacher.id }, { role: "principal" }),
  );
  check(
    !(await api(report, principal)).data.rows.some(
      (row: any) => row.userId === otherTeacher.id,
    ),
    "Current Principal accounts are excluded even when the record predates promotion",
  );
  await mark(otherTeacher.cookie);
  await transaction(() =>
    db.update("users", { id: otherTeacher.id }, { role: "teacher" }),
  );
  check(
    !(await api(report, principal)).data.rows.some(
      (row: any) => row.userId === otherTeacher.id,
    ),
    "A promoted Principal's repeated check-in permanently protects that day's record",
  );
  await transaction(() =>
    db.update("users", { id: otherTeacher.id }, { status: "suspended" }),
  );
  check(
    (await api(path, otherTeacher.cookie)).status === 401 &&
      (await mark(otherTeacher.cookie)).status === 401,
    "Suspended staff cannot read or submit attendance through an existing session",
  );
  await transaction(() =>
    db.update("users", { id: legacyAdmin.id }, { status: "suspended" }),
  );
  check(
    (await api(report, principal)).data.rows.some(
      (row: any) =>
        row.userId === legacyAdmin.id &&
        row.accountStatus === "suspended" &&
        row.attendance,
    ),
    "Suspending a non-private staff account preserves its recorded attendance report",
  );

  const clockProfile = await scopedPublicUser(
    await userWithDepartment(clockUser.id),
  );
  const beforeMidnight = new Date("2025-12-31T18:29:59.000Z"),
    afterMidnight = new Date("2025-12-31T18:30:00.000Z");
  check(
    attendanceDay(beforeMidnight) === "2025-12-31" &&
      attendanceDay(afterMidnight) === "2026-01-01",
    "College date changes at IST midnight, including across years",
  );
  await transaction(() =>
    markOwnAttendance(
      clockProfile,
      { action: "check-in", expectedDate: "2025-12-31" },
      beforeMidnight,
    ),
  );
  await assert.rejects(
    transaction(() =>
      markOwnAttendance(
        clockProfile,
        { action: "check-out", expectedDate: "2025-12-31" },
        afterMidnight,
      ),
    ),
    /date has changed/,
  );
  await assert.rejects(
    transaction(() =>
      markOwnAttendance(
        clockProfile,
        { action: "check-out", expectedDate: "2025-12-31" },
        new Date("2025-12-31T18:29:58Z"),
      ),
    ),
    /server clock/,
  );
  const newDay = await transaction(() =>
    markOwnAttendance(
      clockProfile,
      { action: "check-in", expectedDate: "2026-01-01" },
      afterMidnight,
    ),
  );
  const pastMonth = await ownAttendance(clockProfile, "2025-12", afterMidnight);
  check(
    newDay.todayEntry?.date === "2026-01-01" &&
      pastMonth.entries.length === 1 &&
      pastMonth.entries[0].checkedOutAt === null &&
      pastMonth.todayEntry?.date === "2026-01-01",
    "Midnight starts a new entry without inventing the previous day's checkout; history retains today's independent action",
  );
  await transaction(() =>
    db.remove("system", { key: "staff-attendance-schema" }),
  );
  check(
    (await mark(clockUser.cookie)).status === 503 &&
      (await db.count("staff_attendance", {
        user_id: clockUser.id,
        date: day,
      })) === 0,
    "An unupgraded database cannot accept attendance without the required indexes",
  );
  const { initializeDatabase } = await import("../../backend/db/schema");
  await initializeDatabase();
  check(
    (await api(path, principal)).data.entries.length === 1 &&
      (await api(report, principal)).status === 200,
    "Rerunning database setup preserves attendance and restores its schema marker",
  );
}
