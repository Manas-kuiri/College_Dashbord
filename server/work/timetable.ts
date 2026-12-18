import type { User } from "@/lib/types";
import {
  academic,
  ApiError,
  change,
  choice,
  create,
  date,
  db,
  filterAcademic,
  get,
  lead,
  records,
  requireRoles,
  rows,
  scope,
  staff,
  text,
  type Row,
} from "./common";

const week = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
function dayName(date: string) {
  return week[new Date(date + "T00:00:00Z").getUTCDay()];
}
export async function effectiveTimetable(day: string) {
  const substitutions = await rows("substitution", {
    date: day,
    status: "Approved",
  });
  const cancelled = new Set(
    substitutions.filter((r) => r.timetableId).map((r) => r.timetableId),
  );
  const regular = (await records("timetable")).filter(
    (r) => r.day === dayName(day) && !cancelled.has(r.id),
  );
  return [...regular, ...substitutions.filter((r) => r.mode !== "Cancelled")];
}
export async function timetableData(u: User) {
  const changes = await filterAcademic(u, await rows("substitution"));
  const items =
    u.role === "student"
      ? changes.filter((r) => r.status === "Approved")
      : changes;
  const timetable = await filterAcademic(u, await records("timetable"));
  const workload = new Map<string, Row>();
  for (const r of timetable) {
    const v = workload.get(r.teacherId) || {
      teacherId: r.teacherId,
      minutes: 0,
      periods: 0,
    };
    const minutes = (t: string) =>
      Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]);
    v.minutes += minutes(r.end) - minutes(r.start);
    v.periods++;
    workload.set(r.teacherId, v);
  }
  return {
    items,
    workload: [...workload.values()].map((r) => ({
      ...r,
      hours: Math.round((r.minutes / 60) * 100) / 100,
    })),
    timetable,
  };
}
export async function timetableAction(u: User, action: string, b: Row) {
  if (action === "request-substitution") {
    requireRoles(u, academic);
    const mode = choice(b.mode, ["Replacement", "Extra class", "Cancelled"]),
      day = date(b.date);
    const original =
      mode !== "Extra class"
        ? (await records("timetable")).find((r) => r.id === b.timetableId)
        : null;
    if (mode !== "Extra class" && (!original || original.day !== dayName(day)))
      throw new ApiError("Select a timetable period on the chosen day.");
    const className = original?.className || text(b.className, "batch"),
      subject = original?.subject || text(b.subject, "subject");
    await scope(u, className, subject, true);
    const start = original?.start || text(b.start, "start", 5),
      end = original?.end || text(b.end, "end", 5),
      room = text(b.room || original?.room, "room", 100);
    if (
      ![start, end].every((t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
      end <= start
    )
      throw new ApiError("Use a valid time period.");
    let teacherId = "",
      teacherName = "";
    if (mode !== "Cancelled") {
      const teacher = await staff(b.teacherId);
      if (
        !["teacher", "hod"].includes(teacher.role) ||
        !JSON.parse(teacher.assigned_classes).includes(className) ||
        !JSON.parse(teacher.assigned_subjects).includes(subject)
      )
        throw new ApiError(
          "Choose an assigned teacher for this batch and subject.",
        );
      teacherId = teacher.id;
      teacherName = teacher.name;
    }
    if (
      original &&
      (await db.first("work_items", {
        kind: "substitution",
        date: day,
        timetableId: original.id,
        status: { $in: ["Pending", "Approved"] },
      }))
    )
      throw new ApiError("A change for this period already exists.", 409);
    return create(u, "substitution", {
      className,
      subject,
      date: day,
      start,
      end,
      room,
      teacherId,
      teacherName,
      timetableId: original?.id || "",
      mode,
      status: "Pending",
      reason: text(b.reason, "reason", 1500),
    });
  }
  if (action === "review-substitution") {
    requireRoles(u, ["principal", "admin", "hod", "exam_officer"]);
    const r = await get(b.id, "substitution");
    await scope(u, r.className, r.subject, true);
    if (r.status !== "Pending")
      throw new ApiError("This timetable change is already reviewed.", 409);
    const status = choice(b.status, ["Approved", "Rejected"]);
    if (status === "Approved" && r.mode !== "Cancelled") {
      const teacher = await staff(r.teacherId);
      if (
        !JSON.parse(teacher.assigned_classes).includes(r.className) ||
        !JSON.parse(teacher.assigned_subjects).includes(r.subject)
      )
        throw new ApiError(
          "The replacement teacher's assignment changed.",
          409,
        );
      const schedule = await effectiveTimetable(r.date);
      if (
        schedule.some(
          (s) =>
            s.id !== r.timetableId &&
            s.start < r.end &&
            s.end > r.start &&
            (s.className === r.className ||
              s.teacherId === r.teacherId ||
              String(s.room).toLowerCase() === r.room.toLowerCase()),
        )
      )
        throw new ApiError(
          "The replacement clashes with a class, teacher or room.",
          409,
        );
    }
    return change(u, r, b.version, {
      status,
      reviewedBy: u.id,
      response: text(b.reason, "review note", 1000),
    });
  }
  throw new ApiError("Unknown timetable action.");
}
