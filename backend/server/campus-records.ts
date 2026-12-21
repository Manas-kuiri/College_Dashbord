import { database } from "@/backend/db";
import { canManageEvent } from "@/lib/campus";
import type { User } from "@/lib/types";
import { today } from "@/lib/utils";
import { ApiError } from "./security";
import { assertActiveBatch } from "./catalog";

export function authorizeEvent(user: User, data: Record<string, unknown>) {
  if (!canManageEvent(user, data))
    throw new ApiError(
      "Only the Principal can publish college-wide holidays. HODs may manage entries for their own department; office staff may manage non-holiday events.",
      403,
    );
}

export function visibleEvent(
  user: User,
  data: Record<string, unknown>,
  studentDepartments: string[],
) {
  if (user.role === "student" && data.audience === "Staff") return false;
  if (!data.departmentId) return true;
  if (user.role === "student")
    return studentDepartments.includes(String(data.departmentId));
  if (["teacher", "hod"].includes(user.role))
    return user.departmentId === data.departmentId;
  return true;
}

export async function authorizeProgress(
  user: User,
  data: Record<string, unknown>,
) {
  if (["admin", "principal"].includes(user.role)) return;
  const student = await database().first("students", {
    id: String(data.studentId || ""),
  });
  if (
    !["teacher", "hod"].includes(user.role) ||
    !student ||
    !user.assignedClasses.includes(student.class_name) ||
    student.class_name !== data.className ||
    !user.assignedSubjects.includes(String(data.subject))
  )
    throw new ApiError(
      "Daily progress is restricted to students in your assigned batches and subjects.",
      403,
    );
}

export async function validateCampusRecord(
  user: User,
  kind: string,
  id: string,
  data: Record<string, string | number>,
) {
  if (!["events", "daily-progress"].includes(kind)) return;
  const db = database();
  const old = await db.first("records", { id, kind });
  const previous = old ? JSON.parse(old.data) : null;
  if (kind === "events") {
    authorizeEvent(user, data);
    if (data.departmentId) {
      const department = await db.first("departments", {
        id: data.departmentId,
        type: "Academic",
        active: 1,
      });
      if (!department)
        throw new ApiError("Choose an active academic department.");
    }
    data.endDate ||= data.date;
    if (data.endDate < data.date)
      throw new ApiError("End date cannot be before the start date.");
    if (
      Number(new Date(String(data.endDate))) -
        Number(new Date(String(data.date))) >
      366 * 86400000
    )
      throw new ApiError("A calendar entry may span at most 367 days.");
    if (!!data.startTime !== !!data.endTime)
      throw new ApiError(
        "Enter both start and end times, or leave both empty for an all-day entry.",
      );
    if (data.startTime) {
      const time = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (
        !time.test(String(data.startTime)) ||
        !time.test(String(data.endTime)) ||
        (data.date === data.endDate && data.endTime <= data.startTime)
      )
        throw new ApiError(
          "Enter valid 24-hour times, with the end after the start.",
        );
    }
    if (data.category === "Holiday" && (data.startTime || data.endTime))
      throw new ApiError("Holidays must be all-day entries.");
    data.status ||= "Published";
  } else {
    const student = await db.first("students", {
      id: data.studentId,
      status: "Active",
    });
    if (!student || student.class_name !== data.className)
      throw new ApiError(
        "Select an active student in their current semester batch.",
      );
    await assertActiveBatch(String(data.className));
    if (String(data.date) > today())
      throw new ApiError(
        "Daily progress cannot be recorded for a future date.",
      );
    if (!Number.isInteger(Number(data.completion)))
      throw new ApiError("Completion must be a whole percentage.");
    if (data.status === "Completed" && Number(data.completion) !== 100)
      throw new ApiError("Completed work must have 100% completion.");
    const departments = await db.find("departments", { type: "Academic" });
    const cohort = await db.first("records", {
      kind: "cohorts",
      "data.name": data.className,
    });
    const programme = cohort
      ? await db.first("records", {
          kind: "programmes",
          id: JSON.parse(cohort.data).programmeId,
        })
      : null;
    const programmeOwner = programme
      ? JSON.parse(programme.data).departmentId
      : "";
    const ownerIds = new Set(
      departments
        .filter((department) =>
          JSON.parse(department.classes).includes(data.className),
        )
        .map((department) => department.id),
    );
    if (programmeOwner) ownerIds.add(programmeOwner);
    const owner =
      ownerIds.size === 1
        ? departments.find((department) => ownerIds.has(department.id))
        : null;
    if (
      !owner?.active ||
      !JSON.parse(owner.subjects).includes(data.subject) ||
      !(await db.first("records", {
        kind: "subjects",
        "data.name": data.subject,
      }))
    )
      throw new ApiError(
        "Choose a subject belonging to the student's department.",
      );
    data.departmentId = owner.id;
    const identity = ["studentId", "className", "date", "subject", "activity"];
    if (previous && identity.some((key) => previous[key] !== data[key]))
      throw new ApiError(
        "Student, batch, date, subject and activity cannot be changed. Create a separate update instead.",
      );
    if (
      await db.first("records", {
        kind,
        id: { $ne: id },
        "data.studentId": data.studentId,
        "data.date": data.date,
        "data.subject": data.subject,
        "data.activity": data.activity,
      })
    )
      throw new ApiError(
        "An update already exists for this student, date, subject and activity. Edit it instead.",
        409,
      );
  }
  data.createdBy = previous?.createdBy || user.id;
  data.createdByName = previous?.createdByName || user.name;
  data.updatedBy = user.id;
  data.updatedByName = user.name;
  data.updatedAt = new Date().toISOString();
}
