import { backupKey } from "../../scripts/lib/backup-crypto";
import type { User } from "@/lib/types";
import { workModules } from "@/lib/workspace";
import { loadSchool } from "../school";
import { collegeData } from "../college";
import { attendanceAction, attendanceData } from "./attendance";
import { enrollmentAction, enrollmentData } from "./enrollment";
import { examsAction, examsData } from "./exams";
import { documentsAction, documentsData } from "./documents";
import { leaveAction, leaveData, payrollAction, payrollData } from "./people";
import { timetableAction, timetableData } from "./timetable";
import { assetsAction, assetsData, supportAction, supportData } from "./campus";
import { importAction, importData } from "./imports";
import { taskAction, taskData } from "./tasks";
import { gatewayAction, gatewayData } from "./gateway";
import {
  ApiError,
  change,
  create,
  date,
  db,
  filterAcademic,
  get,
  records,
  requireRoles,
  rows,
  text,
  type Row,
} from "./common";

const read: Record<string, (u: User) => Promise<Row>> = {
  tasks: taskData,
  "lesson-attendance": attendanceData,
  enrollments: enrollmentData,
  examinations: examsData,
  documents: documentsData,
  "staff-leave": leaveData,
  payroll: payrollData,
  substitutions: timetableData,
  "asset-desk": assetsData,
  "student-support": supportData,
  "data-import": importData,
  "online-fees": gatewayData,
};
const write: Record<string, (u: User, a: string, b: Row) => Promise<unknown>> =
  {
    tasks: taskAction,
    "lesson-attendance": attendanceAction,
    enrollments: enrollmentAction,
    examinations: examsAction,
    documents: documentsAction,
    "staff-leave": leaveAction,
    payroll: payrollAction,
    substitutions: timetableAction,
    "asset-desk": assetsAction,
    "student-support": supportAction,
    "data-import": importAction,
    "online-fees": gatewayAction,
  };
async function lookups(u: User, module: string) {
  const school = await loadSchool(u),
    users =
      u.role === "student"
        ? []
        : await db.find(
            "users",
            {
              status: "approved",
              role: { $ne: "student" },
              ...(["hod", "teacher"].includes(u.role)
                ? { department_id: u.departmentId }
                : {}),
            },
            { projection: { id: 1, name: 1, role: 1, department_id: 1 } },
          );
  let batches = school.classOptions || [
    ...new Set(school.students.map((s) => s.class_name)),
  ];
  if (u.role === "student") batches = school.students.map((s) => s.class_name);
  if (module === "enrollments" && u.role === "student") {
    const all = await records("cohorts"),
      current = all.find((c) => c.name === school.students[0]?.class_name);
    if (current)
      batches = all
        .filter(
          (c) =>
            c.programmeId === current.programmeId &&
            [Number(current.semester), Number(current.semester) + 1].includes(
              Number(c.semester),
            ) &&
            c.status === "Active",
        )
        .map((c) => c.name);
  }
  const opts = (values: Row[], label: (r: Row) => string) =>
    values.map((r) => ({ value: r.id, label: label(r) }));
  const strings = (s: string[]) =>
    [...new Set(s)].map((value) => ({ value, label: value }));
  const courses = await rows("course", {
    className: { $in: batches },
    status: "Active",
  });
  const timetable = await filterAcademic(u, await records("timetable"));
  return {
    students: opts(
      school.students,
      (s) => `${s.name} · ${s.roll} · ${s.class_name}`,
    ),
    staff: opts(users, (s) => `${s.name} · ${s.role}`),
    faculty: opts(
      users.filter((s) => ["teacher", "hod"].includes(s.role)),
      (s) => s.name,
    ),
    caseHandlers: opts(
      users.filter((s) => ["principal", "admin", "clerk"].includes(s.role)),
      (s) => s.name,
    ),
    batches: strings(batches),
    subjects: strings(
      ["teacher", "hod"].includes(u.role)
        ? u.assignedSubjects
        : school.departments?.flatMap((d) => d.subjects) || [],
    ),
    courses: opts(
      courses,
      (c) => `${c.className} · ${c.code} · ${c.title} (${c.credits} credits)`,
    ),
    policies: opts(await rows("exam-policy"), (p) => p.title),
    timetable: opts(
      timetable,
      (t) => `${t.className} · ${t.day} ${t.start} · ${t.subject}`,
    ),
    books: opts(await records("books"), (r) => r.title),
    inventory: ["principal", "admin", "clerk"].includes(u.role)
      ? opts(await records("inventory"), (r) => r.name)
      : [],
    opportunities: opts(
      [...(await records("scholarships")), ...(await records("placements"))],
      (r) => r.title,
    ),
    borrowers:
      module === "asset-desk"
        ? (await collegeData(u)).borrowers.map((b: any) => ({
            value: b.id,
            label: `${b.name} · ${b.role}`,
          }))
        : [],
  };
}
export async function workData(u: User, module: string) {
  const def = workModules[module];
  if (!def) throw new ApiError("Workspace not found.", 404);
  requireRoles(u, def.roles);
  if (module === "insights") {
    const tasks = await taskData(u),
      attendance = await attendanceData(u),
      exams = await examsData(u);
    return {
      items: tasks.items,
      summary: attendance.summary,
      exams: exams.items.map((e) => ({
        id: e.id,
        title: e.title,
        className: e.className,
        status: e.status,
      })),
      metrics: {
        pending: tasks.items.filter((r) => r.status !== "Completed").length,
        overdue: tasks.items.filter((r) => r.overdue).length,
        periods: attendance.items.filter((r) => r.status === "Published")
          .length,
        publishedExams: exams.items.filter((e) => e.status === "Published")
          .length,
      },
      lookups: {},
    };
  }
  let backupReady = false;
  if (module === "operations")
    try {
      backupKey();
      backupReady = true;
    } catch {}
  if (module === "operations")
    return {
      items: await rows("operation-check"),
      drills: await rows("restore-drill"),
      jobs: await rows("gateway-job"),
      notices: await rows("public-notice"),
      lookups: {},
      configuration: {
        gateway: !!(
          process.env.RAZORPAY_KEY_ID &&
          process.env.RAZORPAY_KEY_SECRET &&
          process.env.RAZORPAY_WEBHOOK_SECRET
        ),
        worker: process.env.COLLEGE_WORKER_ENABLED === "1",
        backupKey: backupReady,
        nad: "Institution onboarding and approved template mapping required; no automatic publishing enabled.",
      },
    };
  return { ...(await read[module](u)), lookups: await lookups(u, module) };
}
export async function workAction(u: User, b: Row) {
  const module = text(b.module, "workspace"),
    action = text(b.action, "action"),
    def = workModules[module];
  if (!def) throw new ApiError("Workspace not found.", 404);
  requireRoles(u, def.roles);
  if (module === "operations" && action === "export-awards") {
    const published = await rows("exam-mark", { status: "Published" });
    await create(u, "institutional-export", {
      status: "Prepared",
      rowCount: published.length,
      note: "Staging export only. Match the institution's authorized NAD template before upload.",
    });
    return {
      rows: published.map((r) => ({
        INSTITUTION: "Raghunathpur College",
        STUDENT_NAME: r.name,
        ADMISSION_NUMBER: r.roll,
        BATCH: r.className,
        EXAM: r.title,
        SUBJECT: r.subject,
        MARKS: r.score,
        MAX_MARKS: r.maxScore,
        GRADE: r.grade,
        CREDITS: r.credits,
        PUBLISHED_AT: r.publishedAt,
        RESULT_ID: r.id,
      })),
    };
  }
  if (module === "operations" && action === "publish-public-notice") {
    requireRoles(u, ["principal"]);
    const expires = date(b.expires),
      day = date(b.date);
    if (expires < day)
      throw new ApiError("Expiry must follow the publication date.");
    return create(u, "public-notice", {
      title: text(b.title, "public title"),
      detail: text(b.detail, "public notice", 2000),
      date: day,
      expires,
      status: "Published",
    });
  }
  if (module === "operations" && action === "record-restore-drill")
    return create(u, "restore-drill", {
      date: date(b.date),
      reference: text(b.reference, "restore test reference", 1000),
      note: text(b.reason, "verification evidence", 2000),
      status: "Recorded",
    });
  if (module === "operations" && action === "withdraw-public-notice") {
    requireRoles(u, ["principal"]);
    const notice = await get(b.id, "public-notice");
    if (notice.status !== "Published")
      throw new ApiError("This public notice has already been withdrawn.", 409);
    return change(u, notice, b.version, {
      status: "Withdrawn",
      reason: text(b.reason, "withdrawal reason", 1000),
    });
  }
  if (!write[module]) throw new ApiError("This workspace is read-only.", 403);
  return write[module](u, action, b);
}
