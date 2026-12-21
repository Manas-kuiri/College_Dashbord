import type { User } from "@/lib/types";
import { assertActiveBatch } from "../catalog";
import {
  ApiError,
  change,
  choice,
  create,
  db,
  filterAcademic,
  get,
  leaders,
  list,
  now,
  number,
  records,
  requireRoles,
  rows,
  scope,
  student,
  text,
  type Row,
} from "./common";

/** Called in the same transaction as admission/transfer. Never invents past enrolments. */
export async function recordEnrollment(
  u: User,
  studentId: string,
  className: string,
  source: string,
  courseIds: string[] = [],
) {
  const active = await rows("enrollment", { studentId, status: "Current" });
  if (active.length === 1 && active[0].className === className)
    return active[0];
  for (const old of active)
    await change(u, old, old.version, { status: "Previous", endedAt: now() });
  const courses = (
    await rows("course", { className, status: "Active" })
  ).filter((c) => courseIds.includes(c.id));
  return create(u, "enrollment", {
    studentId,
    className,
    status: "Current",
    source,
    startedAt: now(),
    courses: courses.map((c) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      credits: c.credits,
      courseType: c.courseType,
    })),
    credits: courses.reduce((n, c) => n + c.credits, 0),
  });
}
export async function enrollmentData(u: User) {
  const filter = u.role === "student" ? { studentId: u.studentId } : {};
  const items = await rows("enrollment", filter),
    requests = await rows("semester-request", filter);
  const results =
    u.role === "student"
      ? await rows("exam-mark", { studentId: u.studentId, status: "Published" })
      : await filterAcademic(
          u,
          await rows("exam-mark", { status: "Published" }),
        );
  const latest = new Map<string, Row>();
  for (const r of results.sort((a, b) =>
    String(a.publishedAt).localeCompare(String(b.publishedAt)),
  ))
    latest.set(r.studentId + "|" + r.className + "|" + r.subject, r);
  const backlogs = [...latest.values()]
    .filter((r) => !r.passed)
    .map((r) => ({
      id: r.id,
      studentId: r.studentId,
      name: r.name,
      className: r.className,
      subject: r.subject,
      grade: r.grade,
      credits: r.credits,
      status: "Backlog",
    }));
  return {
    items: u.role === "student" ? items : await filterAcademic(u, items),
    requests:
      u.role === "student" ? requests : await filterAcademic(u, requests),
    courses: await filterAcademic(u, await rows("course")),
    backlogs,
  };
}
export async function enrollmentAction(u: User, action: string, b: Row) {
  if (action === "save-course") {
    requireRoles(u, [...leaders, "exam_officer", "hod"]);
    const className = text(b.className, "batch");
    await scope(u, className, undefined, true);
    const code = text(b.code, "course code", 50).toUpperCase(),
      values = {
        className,
        code,
        title: text(b.title, "course title"),
        credits: number(b.credits, "credits", 0, 40),
        courseType: choice(b.courseType, ["Core", "Elective", "Practical"]),
        status: choice(b.status || "Active", ["Active", "Archived"]),
      };
    if (b.id) {
      const r = await get(b.id, "course");
      await scope(u, r.className);
      if (
        await db.first("work_items", { kind: "enrollment", "courses.id": r.id })
      )
        throw new ApiError(
          "Enrolled course definitions are immutable. Archive it and create a replacement.",
        );
      if (r.className !== className || r.code !== code)
        throw new ApiError("A course's batch and code cannot change.");
      return change(u, r, b.version, values);
    }
    return create(u, "course", values, `course:${className}:${code}`);
  }
  if (action === "request-semester") {
    requireRoles(u, ["student", "clerk", ...leaders]);
    const s = await student(
        u,
        u.role === "student" ? u.studentId : b.studentId,
        true,
      ),
      target = text(b.className, "next semester");
    await assertActiveBatch(target);
    const cohorts = await records("cohorts"),
      from = cohorts.find((c) => c.name === s.class_name),
      to = cohorts.find((c) => c.name === target);
    if (
      !from ||
      !to ||
      from.programmeId !== to.programmeId ||
      from.session !== to.session ||
      Number(to.semester) !== Number(from.semester) + 1
    )
      throw new ApiError(
        "Select the next semester of the same programme and admission session. Configure both batches first.",
      );
    if (
      await db.first("work_items", {
        kind: "semester-request",
        studentId: s.id,
        status: "Pending",
      })
    )
      throw new ApiError("A semester registration is already pending.", 409);
    const courses = await rows("course", {
      className: target,
      status: "Active",
    });
    if (!courses.length)
      throw new ApiError(
        "The examination office must configure the target semester's courses first.",
      );
    const chosen = list(b.courseIds || [], "electives", 40);
    if (chosen.some((id) => !courses.some((c) => c.id === id)))
      throw new ApiError("Choose courses from the target semester.");
    const courseIds = [
      ...new Set([
        ...chosen,
        ...courses.filter((c) => c.courseType !== "Elective").map((c) => c.id),
      ]),
    ];
    return create(u, "semester-request", {
      studentId: s.id,
      name: s.name,
      className: s.class_name,
      targetClass: target,
      courseIds,
      courseVersions: courses
        .filter((c) => courseIds.includes(c.id))
        .map((c) => ({ id: c.id, version: c.version })),
      ownerId: u.id,
      status: "Pending",
      note: text(b.note, "note", 1500, true),
    });
  }
  if (action === "review-semester") {
    requireRoles(u, leaders);
    const r = await get(b.id, "semester-request");
    if (r.status !== "Pending") throw new ApiError("Already reviewed.", 409);
    const status = choice(b.status, ["Approved", "Rejected"]),
      note = text(b.reason, "review reason", 1500);
    if (status === "Approved") {
      const s = await student(u, r.studentId, true);
      if (s.class_name !== r.className)
        throw new ApiError(
          "The student's current semester changed. Submit a fresh registration.",
          409,
        );
      await assertActiveBatch(r.targetClass);
      const active = await rows("course", {
        className: r.targetClass,
        status: "Active",
      });
      if (
        r.courseVersions.some(
          (c: Row) =>
            !active.some((a) => a.id === c.id && a.version === c.version),
        ) ||
        active.some(
          (c) => c.courseType !== "Elective" && !r.courseIds.includes(c.id),
        )
      )
        throw new ApiError(
          "Course requirements changed. Request a fresh semester registration.",
          409,
        );
      await recordEnrollment(
        u,
        s.id,
        s.class_name,
        "Previous batch recorded at transfer",
      );
      await recordEnrollment(
        u,
        s.id,
        r.targetClass,
        "Approved semester registration",
        r.courseIds,
      );
      await db.update("students", { id: s.id }, { class_name: r.targetClass });
    }
    return change(u, r, b.version, {
      status,
      response: note,
      reviewedBy: u.id,
    });
  }
  throw new ApiError("Unknown semester action.");
}
