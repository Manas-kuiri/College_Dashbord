import { database, audit } from "@/backend/db";
import { isCollegeAdmin } from "@/lib/access";
import { today } from "@/lib/utils";
import type { User } from "@/lib/types";
import { ApiError } from "./security";
export const leavingType = "College leaving";
const text = (v: unknown, max = 5000) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
export async function createLeavingRequest(
  user: User,
  body: Record<string, unknown>,
  officeEntry: boolean,
) {
  if (officeEntry ? user.role !== "clerk" : user.role !== "student")
    throw new ApiError(
      officeEntry
        ? "Only College Office can record a received leaving application."
        : "Only a student can submit their own leaving application.",
      403,
    );
  if (officeEntry && body.confirmReceived !== true)
    throw new ApiError(
      "Confirm that the signed leaving application was received and the student identity checked.",
    );
  const db = database(),
    studentId = officeEntry ? text(body.studentId, 200) : user.studentId;
  const student = await db.first("students", {
    id: studentId || "",
    status: "Active",
  });
  const account = student
    ? await db.first("users", {
        student_id: student.id,
        role: "student",
        status: "approved",
      })
    : null;
  if (!student || !account)
    throw new ApiError("Choose an active enrolled student with portal access.");
  const details = text(body.details),
    reference = officeEntry ? text(body.referenceId, 200) : "",
    receivedDate = text(body.fromDate, 10);
  if (!details || (officeEntry && !reference))
    throw new ApiError(
      "Enter the leaving reason and Office receipt reference.",
    );
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(receivedDate) ||
    Number.isNaN(Date.parse(receivedDate)) ||
    new Date(receivedDate).toISOString().slice(0, 10) !== receivedDate ||
    (officeEntry && receivedDate > today())
  )
    throw new ApiError(
      officeEntry
        ? "Enter the actual date the Office received the application."
        : "Enter a valid requested leaving date.",
    );
  if (
    await db.first("service_requests", {
      owner_id: account.id,
      type: leavingType,
      status: { $in: ["Submitted", "In review"] },
    })
  )
    throw new ApiError(
      "This student already has an open leaving application.",
      409,
    );
  const id = crypto.randomUUID(),
    now = new Date().toISOString(),
    status = officeEntry ? "In review" : "Submitted";
  await db.insert("service_requests", {
    id,
    owner_id: account.id,
    type: leavingType,
    title: "College leaving · " + student.name,
    details,
    reference_id: reference,
    from_date: receivedDate,
    status,
    response: officeEntry ? "Received by Office. Reference: " + reference : "",
    reviewed_by: officeEntry ? user.id : null,
    created_at: now,
    updated_at: now,
  });
  await audit("college_audit", user.id, id, "leaving-application-recorded", {
    studentId,
    status,
    reference,
    receivedDate,
  });
  return { ok: true, id };
}
export async function completeStudentLeaving(
  user: User,
  request: any,
  body: Record<string, unknown>,
) {
  if (
    !isCollegeAdmin(user.role) ||
    request.type !== leavingType ||
    request.status !== "In review"
  )
    throw new ApiError(
      "Only the Principal can remove a student after Office verification of the leaving application.",
      403,
    );
  if (body.confirmRemoval !== true)
    throw new ApiError(
      "Confirm removal from active enrolment and closure of student portal access.",
    );
  const note = text(body.response);
  if (!note)
    throw new ApiError("Enter the leaving decision and college reference.");
  const db = database(),
    now = new Date().toISOString();
  const student = await db.first("students", {
    id: request.student_id,
    status: "Active",
  });
  if (
    !student ||
    !(await db.update(
      "service_requests",
      { id: request.id, type: leavingType, status: "In review" },
      {
        status: "Fulfilled",
        response: note,
        reviewed_by: user.id,
        updated_at: now,
      },
    ))
  )
    throw new ApiError(
      "This application or student enrolment changed. Refresh before continuing.",
      409,
    );
  await db.update("students", { id: student.id }, { status: "Left college" });
  const accounts = await db.find(
    "users",
    { student_id: student.id },
    { projection: { id: 1 } },
  );
  await db.update(
    "users",
    { student_id: student.id },
    {
      status: "suspended",
      review_note: "Left college: " + note,
      reviewed_by: user.id,
      reviewed_at: now,
    },
  );
  await db.remove("sessions", { user_id: { $in: accounts.map((u) => u.id) } });
  await db.update(
    "allocations",
    { student_id: student.id, released_at: null },
    { released_at: now },
  );
  await audit("college_audit", user.id, request.id, "student-left-college", {
    studentId: student.id,
    accountId: request.owner_id,
    note,
  });
  await audit(
    "account_audit",
    user.id,
    request.owner_id,
    "student-access-ended",
    { studentId: student.id, applicationId: request.id, note },
  );
  return { ok: true };
}
