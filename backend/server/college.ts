import { database, audit as recordAudit } from "@/backend/db";
import type { User } from "@/lib/types";
import { requestTypes } from "@/lib/college";
import { academicRoles } from "@/lib/access";
import { academicScope } from "./access";
import { ApiError } from "./security";
import { recordById } from "./catalog";
import { today } from "@/lib/utils";
import {
  createLeavingRequest,
  completeStudentLeaving,
  leavingType,
} from "./student-leaving";
const leadership = (u: User) => ["admin", "principal"].includes(u.role);
const libraryStaff = (u: User) =>
  ["admin", "principal", "librarian"].includes(u.role);
const office = (u: User) => ["admin", "principal", "clerk"].includes(u.role);
const txt = (v: unknown, max = 5000) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
function required(v: unknown, label: string, max = 5000) {
  const s = txt(v, max);
  if (!s) throw new ApiError(`${label} is required.`);
  return s;
}
function date(v: unknown) {
  const s = txt(v);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    Number.isNaN(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    throw new ApiError("Use a valid date.");
  return s;
}
function audit(user: User, target: string, action: string, details: unknown) {
  return recordAudit("college_audit", user.id, target, action, details);
}
function canSeeRequest(user: User, r: any) {
  return (
    r.owner_id === user.id ||
    leadership(user) ||
    (user.role === "clerk" &&
      ["Certificate", "Scholarship", "Placement", leavingType].includes(
        r.type,
      )) ||
    (user.role === "hod" &&
      r.type === "Leave" &&
      ((r.owner_role === "teacher" && r.department_id === user.departmentId) ||
        (r.owner_role === "student" &&
          user.assignedClasses.includes(r.class_name))))
  );
}
export function reviewActions(user: User, r: any): string[] {
  if (r.owner_id === user.id) return [];
  if (r.type === leavingType) {
    if (user.role === "clerk" && r.status === "Submitted") return ["In review"];
    if (leadership(user))
      return r.status === "In review"
        ? ["Fulfilled", "Rejected"]
        : r.status === "Submitted"
          ? ["Rejected"]
          : [];
    return [];
  }
  const next =
    r.status === "Submitted"
      ? ["In review", "Approved", "Rejected"]
      : r.status === "In review"
        ? ["Approved", "Rejected"]
        : r.status === "Approved"
          ? ["Fulfilled"]
          : [];
  if (leadership(user)) return next;
  if (user.role === "hod" && r.type === "Leave" && canSeeRequest(user, r))
    return next;
  if (
    user.role === "clerk" &&
    ["Certificate", "Scholarship", "Placement"].includes(r.type)
  )
    return next.filter(
      (s) =>
        s === "In review" || (s === "Fulfilled" && r.type === "Certificate"),
    );
  return [];
}
async function requestRows(id?: string) {
  const db = database();
  const requests = await db.find("service_requests", id ? { id } : {}, {
    sort: { created_at: -1 },
  });
  const owners = await db.find(
    "users",
    { id: { $in: requests.map((r) => r.owner_id) } },
    {
      projection: { id: 1, name: 1, role: 1, department_id: 1, student_id: 1 },
    },
  );
  const students = await db.find(
    "students",
    { id: { $in: owners.map((u) => u.student_id).filter(Boolean) } },
    { projection: { id: 1, class_name: 1 } },
  );
  return requests.flatMap((r) => {
    const owner = owners.find((u) => u.id === r.owner_id);
    return owner
      ? [
          {
            ...r,
            owner_name: owner.name,
            owner_role: owner.role,
            department_id: owner.department_id,
            student_id: owner.student_id,
            class_name: students.find((s) => s.id === owner.student_id)
              ?.class_name,
          },
        ]
      : [];
  });
}
function canGrade(user: User, assignment: any) {
  return (
    leadership(user) ||
    user.role === "exam_officer" ||
    (academicRoles.includes(user.role) && academicScope(user, assignment))
  );
}
export async function collegeData(user: User) {
  const db = database();
  const studentBatch =
    user.role === "student"
      ? await db.first<{ class_name: string }>(
          "students",
          { id: user.studentId },
          { projection: { class_name: 1 } },
        )
      : null;
  const requests = await requestRows();
  const [
    loanRows,
    allocationRows,
    submissionRows,
    userRows,
    studentRows,
    recordRows,
  ] = await Promise.all([
    db.find("book_loans", libraryStaff(user) ? {} : { borrower_id: user.id }, {
      sort: { issued_at: -1 },
    }),
    db.find(
      "allocations",
      office(user)
        ? {}
        : { student_id: user.role === "student" ? user.studentId : "" },
      { sort: { start_date: -1 } },
    ),
    db.find(
      "submissions",
      user.role === "student" ? { student_id: user.studentId } : {},
      { sort: { submitted_at: -1 } },
    ),
    db.find(
      "users",
      {},
      { projection: { id: 1, name: 1, role: 1, status: 1 }, sort: { name: 1 } },
    ),
    db.find("students", {}, { projection: { id: 1, name: 1, class_name: 1 } }),
    db.find("records", {
      kind: { $in: ["books", "assignments", "hostel", "transport"] },
    }),
  ]);
  const users = new Map(userRows.map((u) => [u.id, u]));
  const students = new Map(studentRows.map((u) => [u.id, u]));
  const records = new Map(recordRows.map((r) => [r.id, JSON.parse(r.data)]));
  const loans = loanRows
    .filter((r) => records.has(r.book_id) && users.has(r.borrower_id))
    .map((r) => ({
      ...r,
      book_title: records.get(r.book_id).title,
      borrower_name: users.get(r.borrower_id).name,
    }));
  const allocations = allocationRows
    .filter((r) => students.has(r.student_id) && records.has(r.resource_id))
    .map((r) => ({
      ...r,
      student_name: students.get(r.student_id).name,
      class_name: students.get(r.student_id).class_name,
      resource_name: records.get(r.resource_id).name,
    }));
  const submissions = submissionRows
    .filter((r) => students.has(r.student_id) && records.has(r.assignment_id))
    .map((r) => ({
      ...r,
      student_name: students.get(r.student_id).name,
      assignment_data: JSON.stringify(records.get(r.assignment_id)),
    }));
  const borrowers = libraryStaff(user)
    ? userRows
        .filter((u) => u.status === "approved")
        .map((u) => ({ id: u.id, name: u.name, role: u.role }))
    : [];
  const activity = leadership(user)
    ? (
        await db.find(
          "college_audit",
          {},
          { sort: { created_at: -1, _id: -1 }, limit: 50 },
        )
      ).map((r) => ({ ...r, actor_name: users.get(r.actor_id)?.name }))
    : [];
  return {
    requests: requests
      .filter((r) => canSeeRequest(user, r))
      .map((r) => ({ ...r, reviewActions: reviewActions(user, r) })),
    loans: loans,
    allocations: allocations,
    submissions: submissions
      .filter((r) =>
        user.role === "student"
          ? r.student_id === user.studentId &&
            JSON.parse(r.assignment_data).className === studentBatch?.class_name
          : canGrade(user, JSON.parse(r.assignment_data)),
      )
      .map((r) => {
        const a = JSON.parse(r.assignment_data);
        const { assignment_data, ...row } = r;
        return {
          ...row,
          title: a.title,
          maxScore: a.maxScore,
          className: a.className,
          subject: a.subject,
          canGrade: canGrade(user, a),
        };
      }),
    borrowers: borrowers,
    activity: activity,
  };
}
export async function mutateCollege(user: User, body: Record<string, any>) {
  if (body.action === "office-leaving-request")
    return createLeavingRequest(user, body, true);
  if (body.action === "request" && body.type === leavingType)
    return createLeavingRequest(user, body, false);
  const db = database(),
    now = new Date().toISOString(),
    id = ["request", "issue-book", "allocate"].includes(body.action)
      ? crypto.randomUUID()
      : required(body.id || body.assignmentId, "Record ID", 200);
  if (body.action === "request") {
    if (!requestTypes.includes(body.type))
      throw new ApiError("Choose a valid application type.");
    if (user.role !== "student" && !["Leave", "Grievance"].includes(body.type))
      throw new ApiError(
        "This application type is for enrolled students.",
        403,
      );
    if (user.role === "student" && !user.studentId)
      throw new ApiError("Complete student admission before applying.");
    const title = required(body.title, "Title", 200),
      details = required(body.details, "Details"),
      reference = ["Scholarship", "Placement"].includes(body.type)
        ? txt(body.referenceId)
        : "";
    const from = body.type === "Leave" ? date(body.fromDate) : "",
      to = body.type === "Leave" ? date(body.toDate) : "";
    if (from && to < from)
      throw new ApiError("The end date must follow the start date.");
    if (["Scholarship", "Placement"].includes(body.type)) {
      const r = await recordById(
        reference,
        body.type === "Scholarship" ? "scholarships" : "placements",
      );
      if (r.status !== "Open" || r.deadline < today())
        throw new ApiError("This opportunity is closed.");
      if (
        await db.first(
          "service_requests",
          {
            owner_id: user.id,
            reference_id: reference,
            status: { $nin: ["Rejected", "Withdrawn"] },
          },
          { projection: { id: 1 } },
        )
      )
        throw new ApiError(
          "You already have an application for this opportunity.",
        );
    }
    await db.insert("service_requests", {
      id,
      owner_id: user.id,
      type: body.type,
      title,
      details,
      reference_id: reference,
      from_date: from,
      to_date: to,
      status: "Submitted",
      response: "",
      created_at: now,
      updated_at: now,
    });
    await audit(user, id, "application-submitted", { type: body.type });
    return { ok: true, id };
  }
  if (body.action === "review-request" || body.action === "withdraw-request") {
    const r = (await requestRows(id))[0];
    if (!r) throw new ApiError("Application not found.", 404);
    let status: string, response: string;
    if (body.action === "withdraw-request") {
      if (
        r.owner_id !== user.id ||
        !["Submitted", "In review"].includes(r.status)
      )
        throw new ApiError("This application cannot be withdrawn.", 403);
      status = "Withdrawn";
      response = r.response;
    } else {
      if (!reviewActions(user, r).includes(body.status))
        throw new ApiError(
          "You cannot make this decision for this application.",
          403,
        );
      status = body.status;
      response = required(body.response, "Decision note / reference");
    }
    if (body.currentStatus !== r.status)
      throw new ApiError(
        "This application changed. Refresh before reviewing it.",
        409,
      );
    if (r.type === leavingType && status === "Fulfilled")
      return completeStudentLeaving(user, r, body);
    if (
      !(await db.update(
        "service_requests",
        { id, status: r.status },
        { status, response, reviewed_by: user.id, updated_at: now },
      ))
    )
      throw new ApiError(
        "Another reviewer changed this application. Refresh and try again.",
        409,
      );
    await audit(
      user,
      id,
      "application-" + status.toLowerCase().replaceAll(" ", "-"),
      { type: r.type, status, ...(r.type === leavingType ? { response } : {}) },
    );
    return { ok: true };
  }
  if (body.action === "submit-assignment") {
    if (user.role !== "student" || !user.studentId)
      throw new ApiError("Only enrolled students can submit coursework.", 403);
    const a = await recordById(body.assignmentId, "assignments");
    const s = await db.first<any>(
      "students",
      { id: user.studentId },
      { projection: { class_name: 1, status: 1 } },
    );
    if (!s || s.status !== "Active" || s.class_name !== a.className)
      throw new ApiError("This assignment is not in your batch.", 403);
    if (a.dueDate < today())
      throw new ApiError("The submission deadline has passed.");
    const answer = required(body.answer, "Answer", 15000),
      link = txt(body.link, 1000);
    if (link) {
      let url;
      try {
        url = new URL(link);
      } catch {
        throw new ApiError("Enter a valid HTTPS resource link.");
      }
      if (url.protocol !== "https:")
        throw new ApiError("Use an HTTPS resource link.");
    }
    const sid = a.id + "|" + user.studentId;
    const old = await db.first("submissions", { id: sid });
    if (old && old.score !== null)
      throw new ApiError("Graded coursework cannot be replaced.", 409);
    await db.upsert(
      "submissions",
      { id: sid },
      { answer, link, submitted_at: now },
      { id: sid, assignment_id: a.id, student_id: user.studentId },
    );
    await audit(user, sid, "coursework-submitted", { assignment: a.title });
    return { ok: true };
  }
  if (body.action === "grade") {
    const s = await db.first<any>("submissions", { id: id });
    if (!s) throw new ApiError("Submission not found.", 404);
    const a = await recordById(s.assignment_id, "assignments");
    if (!canGrade(user, a))
      throw new ApiError(
        "This submission is outside your teaching scope.",
        403,
      );
    const score = Number(body.score);
    if (
      body.score === "" ||
      body.score == null ||
      !Number.isInteger(score) ||
      score < 0 ||
      score > Number(a.maxScore)
    )
      throw new ApiError(
        "Score must be a whole number within the assignment maximum.",
      );
    await db.update(
      "submissions",
      { id },
      { score, feedback: txt(body.feedback), graded_by: user.id },
    );
    await audit(user, id, "coursework-graded", { score });
    return { ok: true };
  }
  if (body.action === "issue-book") {
    if (!libraryStaff(user))
      throw new ApiError("Only library staff can issue books.", 403);
    const book = await recordById(body.bookId, "books"),
      borrower = required(body.borrowerId, "Borrower"),
      due = date(body.dueDate);
    if (due < today())
      throw new ApiError("Choose a current or future due date.");
    if (
      !(await db.first(
        "users",
        { id: borrower, status: "approved" },
        { projection: { id: 1 } },
      ))
    )
      throw new ApiError("Choose an approved borrower.");
    if (
      (await db.count("book_loans", { book_id: book.id, returned_at: null })) >=
        Number(book.copies) ||
      (await db.first("book_loans", {
        book_id: book.id,
        borrower_id: borrower,
        returned_at: null,
      }))
    )
      throw new ApiError(
        "No copy is available, or this borrower already holds this title.",
        409,
      );
    await db.insert("book_loans", {
      id,
      book_id: book.id,
      borrower_id: borrower,
      issued_at: now,
      due_date: due,
      issued_by: user.id,
    });
    await audit(user, id, "book-issued", { title: book.title });
    return { ok: true };
  }
  if (body.action === "return-book") {
    if (!libraryStaff(user))
      throw new ApiError("Only library staff can record returns.", 403);
    if (
      !(await db.update(
        "book_loans",
        { id, returned_at: null },
        { returned_at: now },
      ))
    )
      throw new ApiError("Loan not found or already returned.", 409);
    await audit(user, id, "book-returned", {});
    return { ok: true };
  }
  if (body.action === "allocate") {
    if (!office(user))
      throw new ApiError("Only the college office can allocate places.", 403);
    if (!["hostel", "transport"].includes(body.kind))
      throw new ApiError("Choose hostel or transport.");
    const resource = await recordById(body.resourceId, body.kind),
      start = date(body.startDate),
      student = required(body.studentId, "Student");
    if (resource.status !== "Available")
      throw new ApiError("This resource is unavailable.");
    if (
      !(await db.first(
        "students",
        { id: student, status: "Active" },
        { projection: { id: 1 } },
      ))
    )
      throw new ApiError("Choose an active student.");
    if (
      (await db.count("allocations", {
        resource_id: resource.id,
        released_at: null,
      })) >= Number(resource.capacity) ||
      (await db.first("allocations", {
        student_id: student,
        kind: body.kind,
        released_at: null,
      }))
    )
      throw new ApiError(
        "No place is available, or the student already has an active allocation of this type.",
        409,
      );
    await db.insert("allocations", {
      id,
      kind: body.kind,
      resource_id: resource.id,
      student_id: student,
      start_date: start,
      created_by: user.id,
    });
    await audit(user, id, "campus-place-allocated", {
      kind: body.kind,
      resource: resource.name,
    });
    return { ok: true };
  }
  if (body.action === "release-allocation") {
    if (!office(user))
      throw new ApiError("Only the college office can release places.", 403);
    if (
      !(await db.update(
        "allocations",
        { id, released_at: null },
        { released_at: now },
      ))
    )
      throw new ApiError("Allocation not found or already released.", 409);
    await audit(user, id, "campus-place-released", {});
    return { ok: true };
  }
  throw new ApiError("Unknown college action.");
}
