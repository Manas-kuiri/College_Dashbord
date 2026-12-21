import { database } from "@/backend/db";
import {
  academicRoles,
  canWriteModule,
  canDeleteModule,
  isCollegeAdmin,
} from "@/lib/access";
import type { User, SchoolRecord } from "@/lib/types";
import { ApiError } from "./security";
import {
  authorizeEvent,
  authorizeProgress,
  visibleEvent,
} from "./campus-records";
export function requireRoles(user: User, roles: string[]) {
  if (!roles.includes(user.role))
    throw new ApiError(
      "Your role does not have permission for this action.",
      403,
    );
}
export function academicScope(user: User, data: Record<string, unknown>) {
  return (
    user.assignedClasses.includes(String(data.className)) &&
    user.assignedSubjects.includes(String(data.subject))
  );
}
export async function authorizeRecord(
  user: User,
  kind: string,
  data: Record<string, any>,
) {
  if (kind === "events") return authorizeEvent(user, data);
  if (kind === "daily-progress") return authorizeProgress(user, data);
  if (!academicRoles.includes(user.role)) return;
  if (kind === "marks") {
    const [student, exam] = await Promise.all([
      database().first<any>(
        "students",
        { id: String(data.studentId || "") },
        { projection: { class_name: 1 } },
      ),
      database().first<any>(
        "records",
        { id: String(data.examId || ""), kind: "exams" },
        { projection: { data: 1 } },
      ),
    ]);
    if (
      !student ||
      !user.assignedClasses.includes(student.class_name) ||
      !exam ||
      !academicScope(user, JSON.parse(exam.data))
    )
      throw new ApiError(
        "That student or assessment is outside your assigned semester batches and subjects.",
        403,
      );
  } else if (!academicScope(user, data))
    throw new ApiError(
      "This record is outside your department or teaching assignment.",
      403,
    );
}
export async function authorizeMutation(user: User, body: Record<string, any>) {
  const action = body.action;
  if (action === "record" || action === "delete-record") {
    if (
      !canWriteModule(user.role, body.kind) ||
      (action === "delete-record" && !canDeleteModule(user.role, body.kind))
    )
      throw new ApiError("Your role cannot change this record type.", 403);
    if (body.id) {
      const old = await database().first<any>(
        "records",
        { id: String(body.id), kind: String(body.kind) },
        { projection: { data: 1 } },
      );
      if (!old) throw new ApiError("Record not found.", 404);
      await authorizeRecord(user, body.kind, JSON.parse(old.data));
    }
    if (action === "record")
      await authorizeRecord(user, body.kind, body.data || {});
    return;
  }
  const policies: Record<string, string[]> = {
    student: ["admin", "principal", "clerk"],
    collect: ["admin", "principal", "clerk", "accountant"],
    "void-payment": ["admin", "principal"],
    attendance: ["admin", "principal", "teacher", "hod", "exam_officer"],
    promote: ["admin", "principal"],
    "reset-student-password": ["admin", "principal"],
    settings: ["admin", "principal"],
  };
  requireRoles(user, policies[action] || []);
  if (action === "student" && !body.id && user.role !== "clerk")
    throw new ApiError(
      "Only college office staff can register new students.",
      403,
    );
  if (action === "student" && user.role === "clerk" && body.id) {
    const original = await database().first<any>("students", {
      id: String(body.id),
    });
    if (!original) throw new ApiError("Student not found.", 404);
    if (
      String(body.data?.email || "").toLowerCase() !==
        original.email.toLowerCase() ||
      body.data?.status !== original.status ||
      body.data?.className !== original.class_name ||
      Math.round(Number(body.data?.totalFee) * 100) !== original.total_fee
    )
      throw new ApiError(
        "Only the Principal or Super Administrator can change login email, semester batch, status or assigned fees after admission.",
        403,
      );
  }
  if (action === "attendance" && academicRoles.includes(user.role)) {
    const ids = Array.isArray(body.entries)
      ? body.entries.map((e: any) => String(e.studentId))
      : [];
    if (!ids.length) throw new ApiError("Choose students to mark.");
    const students = await database().find<any>(
      "students",
      {},
      { projection: { id: 1, class_name: 1 } },
    );
    const allowed = new Set(
      students
        .filter((s) => user.assignedClasses.includes(s.class_name))
        .map((s) => s.id),
    );
    if (ids.some((id: string) => !allowed.has(id)))
      throw new ApiError(
        "Attendance is restricted to your assigned semester batches.",
        403,
      );
  }
}
export function visibleRecords(
  user: User,
  records: SchoolRecord[],
  students: any[],
  studentDepartments: string[] = [],
) {
  if (isCollegeAdmin(user.role)) return records;
  const scopedProgrammeIds = new Set(
    records
      .filter(
        (r) =>
          r.kind === "cohorts" &&
          user.assignedClasses.includes(String(r.data.name)),
      )
      .map((r) => r.data.programmeId),
  );
  const visibleStudentIds = new Set(students.map((s) => s.id));
  const ownBatch = students.find((s) => s.id === user.studentId)?.class_name;
  const ownProgrammeIds = new Set(
    records
      .filter((r) => r.kind === "cohorts" && r.data.name === ownBatch)
      .map((r) => r.data.programmeId),
  );
  const ownExams = new Set(
    records
      .filter((r) => r.kind === "exams" && r.data.className === ownBatch)
      .map((r) => r.id),
  );
  const academicExamIds = new Set(
    records
      .filter((r) => r.kind === "exams" && academicScope(user, r.data))
      .map((r) => r.id),
  );
  return records
    .filter((r) => {
      if (r.kind === "settings") return true;
      if (user.role === "student") {
        if (r.kind === "cohorts") return r.data.name === ownBatch;
        if (r.kind === "programmes") return ownProgrammeIds.has(r.id);
        if (r.data.className && r.data.className !== ownBatch) return false;
        if (r.data.studentId && r.data.studentId !== user.studentId)
          return false;
      }
      if (academicRoles.includes(user.role)) {
        if (r.kind === "cohorts")
          return user.assignedClasses.includes(String(r.data.name));
        if (r.kind === "programmes") return scopedProgrammeIds.has(r.id);
      }
      if (
        [
          "programmes",
          "cohorts",
          "books",
          "scholarships",
          "placements",
        ].includes(r.kind)
      )
        return true;
      if (r.kind === "events")
        return visibleEvent(user, r.data, studentDepartments);
      if (r.kind === "daily-progress")
        return user.role === "student"
          ? r.data.studentId === user.studentId && r.data.className === ownBatch
          : academicRoles.includes(user.role) &&
              visibleStudentIds.has(r.data.studentId) &&
              academicScope(user, r.data);
      if (r.kind === "notices")
        return user.role !== "student" || r.data.audience !== "Staff";
      if (user.role === "student")
        return (
          (["assignments", "timetable"].includes(r.kind) &&
            r.data.className === students[0]?.class_name) ||
          (r.kind === "marks" &&
            r.data.studentId === user.studentId &&
            ownExams.has(String(r.data.examId))) ||
          (r.kind === "exams" && r.data.className === ownBatch)
        );
      if (user.role === "clerk")
        return [
          "enquiries",
          "fees",
          "hostel",
          "transport",
          "inventory",
        ].includes(r.kind);
      if (user.role === "librarian") return false;
      if (user.role === "exam_officer")
        return [
          "subjects",
          "mapping",
          "exams",
          "marks",
          "assignments",
          "timetable",
        ].includes(r.kind);
      if (user.role === "accountant")
        return ["fees", "expenses", "staff", "salaries"].includes(r.kind);
      if (r.kind === "subjects")
        return user.assignedSubjects.includes(String(r.data.name));
      if (["exams", "mapping", "assignments", "timetable"].includes(r.kind))
        return academicScope(user, r.data);
      if (r.kind === "marks")
        return (
          visibleStudentIds.has(r.data.studentId) &&
          academicExamIds.has(String(r.data.examId))
        );
      return false;
    })
    .map((r) =>
      user.role === "accountant" && r.kind === "staff"
        ? {
            ...r,
            data: {
              name: r.data.name,
              designation: r.data.designation,
              salary: r.data.salary,
              status: r.data.status,
            },
          }
        : r,
    );
}
