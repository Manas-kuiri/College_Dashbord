import type { User } from "@/lib/types";
import { collegeData } from "../college";
import { loadSchool } from "../school";
import { attendanceData } from "./attendance";
import { leaveData } from "./people";
import {
  ApiError,
  change,
  choice,
  create,
  date,
  dayIST,
  db,
  get,
  lead,
  now,
  office,
  requireRoles,
  rows,
  staff,
  text,
  type Row,
} from "./common";

export async function taskData(u: User) {
  const school = await loadSchool(u),
    college = await collegeData(u),
    items: Row[] = [];
  const add = (
    id: string,
    title: string,
    detail: string,
    page: string,
    dueDate = "",
    priority = "Normal",
  ) =>
    items.push({
      id,
      title,
      detail,
      page,
      dueDate,
      priority,
      status: "Open",
      kind: "task",
    });
  for (const r of college.requests) {
    if (r.reviewActions?.length)
      add(
        `request:${r.id}:${r.status}`,
        `${r.type}: ${r.title}`,
        `${r.owner_name} · ${r.status}`,
        "services",
        r.resolution_due || "",
        "High",
      );
    else if (r.owner_id === u.id && r.status !== "Submitted")
      add(
        `request-update:${r.id}:${r.updated_at}`,
        `${r.type}: ${r.status}`,
        r.response || r.title,
        "services",
      );
  }
  if (u.role === "principal") {
    const pending = await db.find(
      "users",
      { status: "pending", role: { $ne: "student" } },
      { projection: { id: 1, name: 1, role: 1 } },
    );
    for (const s of pending)
      add(
        `staff:${s.id}`,
        `Joining approval: ${s.name}`,
        s.role,
        "accounts",
        "",
        "High",
      );
  }
  if (u.role === "student") {
    const s = school.students[0];
    if (s && s.total_fee > s.paid)
      add(
        `fees:${s.id}:${s.paid}`,
        "Outstanding college fees",
        `INR ${((s.total_fee - s.paid) / 100).toFixed(2)}`,
        "online-fees",
        "",
        "High",
      );
    for (const a of school.records.filter((r) => r.kind === "assignments"))
      if (!college.submissions.some((s) => s.assignment_id === a.id))
        add(
          `assignment:${a.id}`,
          String(a.data.title),
          String(a.data.subject),
          "coursework",
          String(a.data.dueDate),
        );
    for (const d of await rows("document", {
      studentId: u.studentId,
      status: "Issued",
    }))
      add(
        `document:${d.id}:${d.version}`,
        `${d.documentType} is ready`,
        d.serial,
        "documents",
      );
    for (const e of await rows("exam-mark", {
      studentId: u.studentId,
      status: "Published",
    }))
      add(
        `result:${e.id}:${e.version}`,
        `Result published: ${e.title}`,
        e.subject,
        "examinations",
      );
  }
  if (
    ["principal", "admin", "hod", "teacher", "exam_officer"].includes(u.role)
  ) {
    const periods = await attendanceData(u);
    for (const p of periods.items.filter((r) => r.status === "Draft"))
      add(
        `attendance:${p.id}`,
        "Complete class attendance",
        `${p.className} · ${p.subject}`,
        "lesson-attendance",
        p.date,
        "High",
      );
    if (["principal", "admin", "hod"].includes(u.role))
      for (const c of periods.corrections.filter(
        (r) => r.status === "Pending" && r.ownerId !== u.id,
      ))
        add(
          `correction:${c.id}`,
          "Attendance correction requested",
          `${c.name} · ${c.date}`,
          "lesson-attendance",
        );
  }
  if (["principal", "hod"].includes(u.role))
    for (const r of (await leaveData(u)).items.filter(
      (r) => r.status === "Pending" && r.ownerId !== u.id,
    ))
      add(
        `leave:${r.id}`,
        `Leave: ${r.name}`,
        `${r.from} – ${r.to}`,
        "staff-leave",
        r.from,
      );
  if (office.includes(u.role))
    for (const d of await rows("document", {
      status:
        u.role === "principal" ? { $in: ["Pending", "Verified"] } : "Pending",
    }))
      add(
        `document-review:${d.id}:${d.status}`,
        `${d.documentType}: ${d.name}`,
        d.status,
        "documents",
      );
  if (u.role === "principal")
    for (const r of await rows("semester-request", { status: "Pending" }))
      add(
        `semester:${r.id}`,
        `Semester registration: ${r.name}`,
        r.targetClass,
        "enrollments",
      );
  if (u.role === "principal")
    for (const r of await rows("payslip", { status: "Draft" }))
      add(`payroll:${r.id}`, `Review payroll: ${r.name}`, r.period, "payroll");
  if (["principal", "accountant"].includes(u.role))
    for (const r of await rows("gateway-order", {
      status: { $in: ["Needs reconciliation", "Captured - review required"] },
    }))
      add(
        `gateway:${r.id}:${r.version}`,
        "Payment reconciliation required",
        `${r.name} · ${r.status}`,
        "online-fees",
        "",
        "High",
      );
  if (lead(u))
    for (const r of (await rows("operation-check"))
      .slice(0, 1)
      .filter((r) => r.status === "Failed"))
      add(
        `operations:${r.id}`,
        "Scheduled operations failed",
        r.note,
        "operations",
        r.date,
        "High",
      );
  if (u.role === "librarian" || lead(u))
    for (const l of college.loans.filter(
      (l) => !l.returned_at && l.due_date < dayIST(),
    ))
      add(
        `loan:${l.id}`,
        "Overdue library loan",
        l.book_title || l.book_id,
        "library",
        l.due_date,
        "High",
      );
  const assigned = await rows(
    "assigned-task",
    lead(u) ? {} : { ownerId: u.id },
  );
  for (const t of assigned) items.push({ ...t, page: "tasks" });
  const acknowledgements = await rows("task-read", { ownerId: u.id });
  return {
    items: items
      .map((r): Row => ({
        ...r,
        read: acknowledgements.some((a) => a.taskKey === r.id),
        overdue:
          !!r.dueDate && r.dueDate < dayIST() && r.status !== "Completed",
      }))
      .sort(
        (a, b) =>
          Number(b.overdue) - Number(a.overdue) ||
          String(a.dueDate || "9999").localeCompare(
            String(b.dueDate || "9999"),
          ),
      ),
  };
}
export async function taskAction(u: User, action: string, b: Row) {
  if (action === "assign-task") {
    requireRoles(u, ["principal", "admin", "hod"]);
    const owner = await staff(b.ownerId);
    if (
      u.role === "hod" &&
      (owner.department_id !== u.departmentId || owner.role !== "teacher")
    )
      throw new ApiError(
        "HODs can assign tasks only to teachers in their department.",
        403,
      );
    if (owner.role === "principal" && u.id !== owner.id)
      throw new ApiError("You cannot assign a task to the Principal.", 403);
    return create(u, "assigned-task", {
      ownerId: owner.id,
      assignedTo: owner.name,
      title: text(b.title, "task title"),
      detail: text(b.detail, "instructions", 2000),
      dueDate: date(b.dueDate),
      priority: choice(b.priority, ["Normal", "High"]),
      status: "Open",
    });
  }
  if (action === "complete-task") {
    const r = await get(b.id, "assigned-task");
    if (r.ownerId !== u.id && r.createdBy !== u.id && !lead(u))
      throw new ApiError("This task is not assigned to you.", 403);
    return change(u, r, b.version, {
      status: "Completed",
      completedAt: now(),
      completionNote: text(b.reason, "completion note", 1000),
    });
  }
  if (action === "read-task") {
    const task = (await taskData(u)).items.find((r) => r.id === b.id);
    if (!task) throw new ApiError("Notification not found.", 404);
    const key = `read:${u.id}:${task.id}`;
    if (!(await db.first("work_items", { key })))
      await create(
        u,
        "task-read",
        { ownerId: u.id, taskKey: task.id, status: "Read" },
        key,
      );
    return { ok: true };
  }
  throw new ApiError("Unknown task action.");
}
