import { database, transaction } from "../../backend/db";
import { calendarDays, eventOnDay, shiftMonth } from "../../lib/campus";
import { today } from "../../lib/utils";

export async function verifyCampusWorkflows({
  api,
  check,
  principal,
  staff,
  bca,
  bengali,
  s1,
  s2,
  s3,
}: {
  api: (
    path: string,
    cookie?: string,
    body?: any,
  ) => Promise<{ status: number; data: any }>;
  check: (value: unknown, label: string) => void;
  principal: string;
  staff: Record<string, { id: string; cookie: string }>;
  bca: any;
  bengali: any;
  s1: any;
  s2: any;
  s3: any;
}) {
  const db = database(),
    day = today();
  const save = (cookie: string, kind: string, data: any, id?: string) =>
    api("/api/school", cookie, { action: "record", kind, data, id });
  const remove = (cookie: string, kind: string, id: string) =>
    api("/api/school", cookie, { action: "delete-record", kind, id });
  const records = async (cookie: string, kind: string) =>
    (await api("/api/school", cookie)).data.records.filter(
      (row: any) => row.kind === kind,
    );
  const progress = {
    studentId: s1.id,
    className: bca.classes[0],
    date: day,
    subject: bca.subjects[0],
    activity: "Presentation",
    topic: "Database design",
    completion: 65,
    status: "On track",
    feedback: "Explain relationships clearly.",
    nextSteps: "Add a diagram.",
    updatedByName: "Forged name",
  };
  check(
    (await save(staff.teacher.cookie, "daily-progress", progress)).status ===
      200,
    "Assigned teacher publishes an individual daily presentation update",
  );
  const first = (await records(s1.cookie, "daily-progress"))[0];
  check(
    first.data.updatedByName === "Test teacher" &&
      first.data.departmentId === bca.id,
    "Progress author and department are set by the server",
  );
  check(
    (await records(s3.cookie, "daily-progress")).length === 0 &&
      (await records(s2.cookie, "daily-progress")).length === 0,
    "Progress feedback is private from both classmates and other departments",
  );
  check(
    (await save(s1.cookie, "daily-progress", progress)).status === 403,
    "Student cannot publish their own progress",
  );
  check(
    (await save(staff.clerk.cookie, "daily-progress", progress)).status ===
      403 &&
      (await records(staff.accountant.cookie, "daily-progress")).length === 0,
    "Office and accounts cannot edit or read private daily academic feedback",
  );
  check(
    (
      await save(staff.teacher.cookie, "daily-progress", {
        ...progress,
        studentId: s2.id,
      })
    ).status === 403,
    "Forged batch cannot authorize progress for another department's student",
  );
  check(
    (
      await save(staff.hod.cookie, "daily-progress", {
        ...progress,
        studentId: s2.id,
        className: bengali.classes[0],
        subject: bengali.subjects[0],
      })
    ).status === 403,
    "HOD cannot publish another department's progress",
  );
  check(
    (
      await save(staff.teacher.cookie, "daily-progress", {
        ...progress,
        subject: bengali.subjects[0],
      })
    ).status === 403,
    "Teacher cannot use a subject outside their teaching assignment",
  );
  check(
    (
      await save(principal, "daily-progress", {
        ...progress,
        subject: bengali.subjects[0],
      })
    ).status === 400,
    "Principal cannot attach another department's subject to a student",
  );
  check(
    (await save(staff.teacher.cookie, "daily-progress", progress)).status ===
      409,
    "Duplicate daily subject/activity updates are blocked",
  );
  for (const change of [
    { date: "2099-01-01" },
    { date: "2026-02-30" },
    { completion: 101 },
    { completion: 1.5 },
    { status: "Completed", completion: 65 },
  ])
    check(
      (
        await save(staff.teacher.cookie, "daily-progress", {
          ...progress,
          ...change,
        })
      ).status === 400,
      "Progress rejects invalid date, percentage or completion state: " +
        JSON.stringify(change),
    );
  check(
    (
      await save(
        staff.hod.cookie,
        "daily-progress",
        {
          ...progress,
          completion: 100,
          status: "Completed",
          feedback: "Well presented.",
        },
        first.id,
      )
    ).status === 200,
    "HOD can update the department teacher's feedback and completion",
  );
  check(
    (await records(s1.cookie, "daily-progress"))[0].data.updatedByName ===
      "Test hod",
    "Student receives the HOD's latest update",
  );
  check(
    (
      await save(
        staff.hod.cookie,
        "daily-progress",
        { ...progress, studentId: s3.id },
        first.id,
      )
    ).status === 400,
    "Editing a progress entry cannot move it to another student",
  );
  check(
    (await remove(staff.teacher.cookie, "daily-progress", first.id)).status ===
      403,
    "Teacher cannot delete progress history",
  );
  const foreign = {
    ...progress,
    studentId: s2.id,
    className: bengali.classes[0],
    subject: bengali.subjects[0],
  };
  check(
    (await save(principal, "daily-progress", foreign)).status === 200,
    "Principal can record valid progress for another department",
  );
  const foreignRecord = (await records(s2.cookie, "daily-progress"))[0];
  check(
    (await save(staff.hod.cookie, "daily-progress", progress, foreignRecord.id))
      .status === 403 &&
      (await remove(staff.hod.cookie, "daily-progress", foreignRecord.id))
        .status === 403,
    "HOD cannot hijack or delete another department's progress entry",
  );
  const attendance = (cookie: string, date: string, entries: any[]) =>
    api("/api/school", cookie, { action: "attendance", date, entries });
  check(
    (
      await attendance(staff.hod.cookie, day, [
        { studentId: s1.id, status: "Late" },
      ])
    ).status === 200,
    "HOD can update daily attendance for their department",
  );
  const marked = (await api("/api/school", s1.cookie)).data.attendance.find(
    (row: any) => row.date === day,
  );
  check(
    marked.status === "Late" &&
      marked.updated_by_name === "Test hod" &&
      marked.class_name === bca.classes[0],
    "Student attendance includes the authenticated updater and semester",
  );
  check(
    (
      await attendance(staff.hod.cookie, day, [
        { studentId: s1.id, status: "Absent" },
        { studentId: s2.id, status: "Absent" },
      ])
    ).status === 403 &&
      (await db.first("attendance", { student_id: s1.id, date: day }))
        .status === "Late",
    "Mixed-department attendance is rejected without partial writes",
  );
  check(
    (
      await attendance(staff.teacher.cookie, "2099-01-01", [
        { studentId: s1.id, status: "Present" },
      ])
    ).status === 400,
    "Future attendance is blocked on the server",
  );
  check(
    (
      await attendance(staff.teacher.cookie, day, [
        { studentId: s1.id, status: "Present" },
        { studentId: s1.id, status: "Absent" },
      ])
    ).status === 400,
    "Duplicate students in attendance submissions are rejected",
  );
  await transaction(() =>
    db.update("students", { id: s1.id }, { class_name: bca.classes[1] }),
  );
  const promoted = (await api("/api/school", s1.cookie)).data;
  check(
    !promoted.records.some((row: any) => row.id === first.id) &&
      !promoted.attendance.some((row: any) => row.date === day),
    "Current-semester view excludes progress and new attendance from the previous semester",
  );
  check(
    (
      await attendance(staff.hod.cookie, day, [
        { studentId: s1.id, status: "Absent" },
      ])
    ).status === 403 &&
      (await db.first("attendance", { student_id: s1.id, date: day }))
        .status === "Late",
    "Current batch updates cannot overwrite attendance belonging to a previous semester",
  );
  await transaction(() =>
    db.update("students", { id: s1.id }, { class_name: bca.classes[0] }),
  );

  const holiday = {
    title: "College holiday",
    category: "Holiday",
    date: "2026-12-24",
    endDate: "2026-12-26",
    venue: "",
    details: "College closed on the published dates.",
    audience: "All",
  };
  check(
    (await save(principal, "events", holiday)).status === 200,
    "Principal publishes a multi-day college holiday",
  );
  const collegeHoliday = (await records(principal, "events")).find(
    (row: any) => row.data.title === holiday.title,
  );
  const readers = [
    s1.cookie,
    s2.cookie,
    ...Object.values(staff).map((person) => person.cookie),
  ];
  check(
    (
      await Promise.all(readers.map((cookie) => records(cookie, "events")))
    ).every((rows) => rows.some((row: any) => row.id === collegeHoliday.id)),
    "College holiday appears for students and every staff login",
  );
  check(
    (await save(staff.hod.cookie, "events", holiday)).status === 403 &&
      (await save(staff.clerk.cookie, "events", holiday)).status === 403,
    "HOD and office staff cannot create college-wide holidays",
  );
  check(
    (
      await save(staff.hod.cookie, "events", {
        ...holiday,
        departmentId: bca.id,
        title: "BCA department holiday",
      })
    ).status === 200,
    "HOD publishes a holiday for their own department",
  );
  const departmentHoliday = (await records(staff.hod.cookie, "events")).find(
    (row: any) => row.data.departmentId === bca.id,
  );
  check(
    (await records(s1.cookie, "events")).some(
      (row: any) => row.id === departmentHoliday.id,
    ) &&
      !(await records(s2.cookie, "events")).some(
        (row: any) => row.id === departmentHoliday.id,
      ),
    "Department holiday appears only to the department's students",
  );
  check(
    (
      await save(staff.hod.cookie, "events", {
        ...holiday,
        departmentId: bengali.id,
      })
    ).status === 403,
    "HOD cannot publish another department's holiday",
  );
  check(
    (
      await save(
        staff.hod.cookie,
        "events",
        { ...holiday, departmentId: bca.id },
        collegeHoliday.id,
      )
    ).status === 403 &&
      (await remove(staff.hod.cookie, "events", collegeHoliday.id)).status ===
        403,
    "HOD cannot take over or delete a college-wide entry",
  );
  check(
    (
      await save(
        staff.clerk.cookie,
        "events",
        { ...holiday, category: "Cultural" },
        collegeHoliday.id,
      )
    ).status === 403,
    "Office cannot bypass holiday ownership by changing its category",
  );
  check(
    (
      await save(staff.teacher.cookie, "events", {
        ...holiday,
        category: "Cultural",
      })
    ).status === 403 &&
      (await save(s1.cookie, "events", holiday)).status === 403,
    "Teachers and students have read-only calendar access",
  );
  check(
    (
      await save(staff.clerk.cookie, "events", {
        ...holiday,
        category: "Cultural",
        title: "Annual college function",
        organizer: "College cultural committee",
        venue: "College auditorium",
      })
    ).status === 200,
    "Office publishes a college function with organizer and venue",
  );
  check(
    (await records(s1.cookie, "events")).some(
      (row: any) => row.data.title === "Annual college function",
    ),
    "Student sees published college functions",
  );
  check(
    (
      await save(staff.hod.cookie, "events", {
        ...holiday,
        category: "Meeting",
        title: "Private faculty meeting",
        departmentId: bca.id,
        audience: "Staff",
      })
    ).status === 200 &&
      !(await records(s1.cookie, "events")).some(
        (row: any) => row.data.title === "Private faculty meeting",
      ),
    "Staff-only department meetings never reach student responses",
  );
  for (const change of [
    { endDate: "2026-12-20" },
    { date: "2026-02-30" },
    { departmentId: "missing" },
    { category: "Meeting", startTime: "25:00", endTime: "26:00" },
    { category: "Meeting", startTime: "09:00" },
  ])
    check(
      (await save(principal, "events", { ...holiday, ...change })).status ===
        400,
      "Calendar rejects invalid dates, departments and times: " +
        JSON.stringify(change),
    );
  check(
    (
      await save(
        staff.hod.cookie,
        "events",
        { ...holiday, departmentId: bca.id, status: "Cancelled" },
        departmentHoliday.id,
      )
    ).status === 200 &&
      (await records(s1.cookie, "events")).some(
        (row: any) =>
          row.id === departmentHoliday.id && row.data.status === "Cancelled",
      ),
    "Cancelled department entries retain a visible cancellation status",
  );
  check(
    (await db.count("college_audit", { action: "daily-progress-saved" })) >=
      3 &&
      (await db.count("college_audit", { action: "attendance-updated" })) >= 1,
    "Progress and attendance writes have audit history",
  );
  const february = calendarDays("2028-02");
  check(
    february.length === 42 &&
      new Date(february[0]).getUTCDay() === 1 &&
      february.includes("2028-02-29"),
    "Month calendar starts on Monday and includes leap day",
  );
  check(
    shiftMonth("2026-12", 1) === "2027-01" &&
      shiftMonth("2027-01", -1) === "2026-12",
    "Calendar navigation crosses years correctly",
  );
  check(
    eventOnDay(collegeHoliday, "2026-12-24") &&
      eventOnDay(collegeHoliday, "2026-12-26") &&
      !eventOnDay(collegeHoliday, "2026-12-27"),
    "Multi-day holidays include both endpoints and stop on the end date",
  );
}
