import type { User } from "@/lib/types";
import {
  academic,
  ApiError,
  change,
  choice,
  create,
  date,
  dayIST,
  db,
  filterAcademic,
  get,
  list,
  now,
  requireRoles,
  rows,
  scope,
  student,
  text,
  type Row,
} from "./common";

export async function attendanceData(u: User) {
  const sessions = await filterAcademic(u, await rows("lesson"));
  const marks = await rows(
    "lesson-mark",
    u.role === "student"
      ? { studentId: u.studentId }
      : { sessionId: { $in: sessions.map((s) => s.id) } },
  );
  const corrections = await rows(
    "attendance-correction",
    u.role === "student"
      ? { studentId: u.studentId }
      : { sessionId: { $in: sessions.map((s) => s.id) } },
  );
  // Historical marks follow the student, never the other members of a past batch.
  const own = u.role === "student" ? marks : [];
  const historical =
    u.role === "student"
      ? await rows("lesson", { id: { $in: own.map((m) => m.sessionId) } })
      : sessions;
  const items: Row[] = [
    ...new Map([...sessions, ...historical].map((s) => [s.id, s])).values(),
  ].map((s) => ({
    ...s,
    marks: marks
      .filter((m) => m.sessionId === s.id)
      .map((m) => ({
        id: m.id,
        studentId: m.studentId,
        name: m.name,
        status: m.status,
        version: m.version,
      })),
    roster: u.role === "student" ? undefined : s.roster,
  }));
  const summary = new Map<string, Row>();
  for (const s of items.filter((s) => s.status === "Published"))
    for (const m of s.marks) {
      const key = m.studentId + "|" + s.subject;
      const v = summary.get(key) || {
        studentId: m.studentId,
        name: m.name,
        subject: s.subject,
        total: 0,
        present: 0,
        excused: 0,
      };
      if (m.status === "Excused") v.excused++;
      else {
        v.total++;
        if (["Present", "Late"].includes(m.status)) v.present++;
      }
      summary.set(key, v);
    }
  return {
    items,
    corrections,
    summary: [...summary.values()].map((s): Row => ({
      ...s,
      percentage: s.total
        ? Math.round((s.present / s.total) * 10000) / 100
        : null,
    })),
  };
}
export async function attendanceAction(u: User, action: string, b: Row) {
  if (action === "create-lesson") {
    requireRoles(u, academic);
    const className = text(b.className, "semester batch"),
      subject = text(b.subject, "subject"),
      day = date(b.date);
    await scope(u, className, subject, true);
    if (day > dayIST())
      throw new ApiError("Attendance cannot be recorded for a future date.");
    const start = text(b.start, "start time", 5),
      end = text(b.end, "end time", 5);
    if (
      ![start, end].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
      end <= start
    )
      throw new ApiError("Choose valid start and end times.");
    const overlaps = (await rows("lesson", { className, date: day })).some(
      (s) => s.status !== "Cancelled" && s.start < end && s.end > start,
    );
    if (overlaps)
      throw new ApiError(
        "This class already has an attendance session in that time slot.",
        409,
      );
    const roster = await db.find(
      "students",
      { class_name: className, status: "Active" },
      { projection: { id: 1, name: 1, roll: 1 } },
    );
    if (!roster.length)
      throw new ApiError("This batch has no active students.");
    return create(u, "lesson", {
      className,
      subject,
      date: day,
      start,
      end,
      lessonType: choice(b.lessonType, ["Lecture", "Practical", "Tutorial"]),
      status: "Draft",
      roster,
      teacherName: u.name,
    });
  }
  if (action === "mark-lesson") {
    requireRoles(u, academic);
    const s = await get(b.id, "lesson");
    await scope(u, s.className, s.subject, true);
    if (s.status !== "Draft")
      throw new ApiError(
        "Published attendance requires a correction request.",
        409,
      );
    if (!Array.isArray(b.marks) || b.marks.length !== s.roster.length)
      throw new ApiError("Mark every student in this session's roster.");
    const ids = list(
      b.marks.map((m: Row) => m.studentId),
      "students",
      500,
    );
    if (
      ids.length !== s.roster.length ||
      s.roster.some((r: Row) => !ids.includes(r.id))
    )
      throw new ApiError("The attendance roster does not match this session.");
    for (const m of b.marks) {
      const status = choice(
        m.status,
        ["Present", "Absent", "Late", "Excused"],
        "attendance status",
      );
      const old = await db.first("work_items", {
        key: `lesson-mark:${s.id}:${m.studentId}`,
      });
      const values = {
        sessionId: s.id,
        studentId: m.studentId,
        className: s.className,
        subject: s.subject,
        name: s.roster.find((r: Row) => r.id === m.studentId).name,
        status,
      };
      if (old) await change(u, old, old.version, values);
      else
        await create(
          u,
          "lesson-mark",
          values,
          `lesson-mark:${s.id}:${m.studentId}`,
        );
    }
    return change(u, s, b.version, { status: "Published", publishedAt: now() });
  }
  if (action === "request-attendance-correction") {
    requireRoles(u, [...academic, "student"]);
    const m = await get(b.id, "lesson-mark"),
      s = await get(m.sessionId, "lesson");
    if (u.role === "student") {
      if (m.studentId !== u.studentId)
        throw new ApiError("Only your own attendance can be requested.", 403);
    } else await scope(u, s.className, s.subject);
    if (s.status !== "Published")
      throw new ApiError("Only published attendance can be corrected.");
    if (
      await db.first("work_items", {
        kind: "attendance-correction",
        markId: m.id,
        status: "Pending",
      })
    )
      throw new ApiError("A correction is already awaiting review.", 409);
    return create(u, "attendance-correction", {
      sessionId: s.id,
      markId: m.id,
      studentId: m.studentId,
      name: m.name,
      className: s.className,
      subject: s.subject,
      date: s.date,
      previousStatus: m.status,
      requestedStatus: choice(b.status, [
        "Present",
        "Absent",
        "Late",
        "Excused",
      ]),
      reason: text(b.reason, "reason", 1500),
      ownerId: u.id,
      status: "Pending",
    });
  }
  if (action === "review-attendance-correction") {
    requireRoles(u, ["principal", "admin", "hod"]);
    const c = await get(b.id, "attendance-correction");
    await scope(u, c.className, c.subject);
    if (c.ownerId === u.id)
      throw new ApiError(
        "Another authorized reviewer must review your correction.",
        403,
      );
    if (c.status !== "Pending")
      throw new ApiError("This correction has already been reviewed.", 409);
    const status = choice(b.status, ["Approved", "Rejected"]),
      note = text(b.reason, "review note", 1500);
    if (status === "Approved") {
      const m = await get(c.markId, "lesson-mark");
      if (m.status !== c.previousStatus)
        throw new ApiError(
          "Attendance changed since this request. Submit a new correction.",
          409,
        );
      await change(
        u,
        m,
        m.version,
        { status: c.requestedStatus, correctedAt: now() },
        note,
      );
    }
    return change(u, c, b.version, {
      status,
      response: note,
      reviewedBy: u.id,
    });
  }
  if (action === "cancel-lesson") {
    requireRoles(u, ["principal", "admin", "hod"]);
    const s = await get(b.id, "lesson");
    await scope(u, s.className, s.subject);
    if (s.status === "Cancelled") throw new ApiError("Already cancelled.", 409);
    return change(u, s, b.version, {
      status: "Cancelled",
      reason: text(b.reason, "cancellation reason", 1500),
    });
  }
  throw new ApiError("Unknown attendance action.");
}
