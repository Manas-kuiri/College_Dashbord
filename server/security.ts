import { ensureCollegeCatalog } from "./college-catalog";
import { departmentBatchScope } from "./catalog";
import { database } from "@/db";
import type { User } from "@/lib/types";
import { hashPassword, verifyPassword, sha, hex } from "@/lib/passwords";
import { mfaRequiredFor } from "./mfa";
export { hashPassword, verifyPassword, sha, hex };
export async function currentUser(request: Request): Promise<User | null> {
  const token = request.headers
    .get("cookie")
    ?.split(";")
    .find((c) => c.trim().startsWith("school_session="))
    ?.trim()
    .slice(15);
  if (!token) return null;
  await ensureCollegeCatalog();
  const session = await database().first("sessions", {
    token_hash: await sha(token),
    expires_at: { $gt: Date.now() },
  });
  const row = session ? await userWithDepartment(session.user_id, true) : null;
  if (!row) return null;
  if (
    row.role === "student" &&
    (!row.student_status || row.student_status === "Left college")
  )
    return null;
  if (
    ["teacher", "hod"].includes(row.role) &&
    (!row.department_id ||
      !row.department_active ||
      row.department_type !== "Academic")
  )
    return null;
  const user = await scopedPublicUser(row);
  if (
    !["/api/auth", "/api/security"].includes(new URL(request.url).pathname) &&
    (user.mustChangePassword || user.mfaSetupRequired)
  )
    throw new ApiError(
      user.mustChangePassword
        ? "Change your temporary password before accessing college data."
        : "Set up your authenticator before accessing college data.",
      403,
    );
  return user;
}
export async function scopedPublicUser(row: any): Promise<User> {
  if (["teacher", "hod"].includes(row.role)) {
    row.department_classes = JSON.stringify(
      await departmentBatchScope(
        row.department_id,
        JSON.parse(row.department_classes || "[]"),
      ),
    );
  }
  return publicUser(row);
}
export function publicUser(row: any): User {
  const departmentClasses: string[] = JSON.parse(
    row.department_classes || "[]",
  );
  const departmentSubjects: string[] = JSON.parse(
    row.department_subjects || "[]",
  );
  return {
    id: row.id,
    mustChangePassword: !!row.must_change_password,
    mfaEnabled: !!row.mfa_secret,
    mfaSetupRequired: mfaRequiredFor(row.role) && !row.mfa_secret,
    name: row.name,
    email: row.email,
    loginId: row.login_id || null,
    role: row.role,
    studentId: row.student_id,
    status: row.status,
    departmentId: row.department_id,
    departmentName: row.department_name || "",
    phone: row.phone || "",
    assignedClasses:
      row.role === "hod"
        ? departmentClasses
        : JSON.parse(row.assigned_classes || "[]").filter((c: string) =>
            departmentClasses.includes(c),
          ),
    assignedSubjects:
      row.role === "hod"
        ? departmentSubjects
        : JSON.parse(row.assigned_subjects || "[]").filter((s: string) =>
            departmentSubjects.includes(s),
          ),
  };
}
export async function sessionCookie(userId: string, request: Request) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  await database().insert("sessions", {
    token_hash: await sha(token),
    user_id: userId,
    expires_at: Date.now() + 8 * 3600 * 1000,
  });
  return `school_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
export function checkOrigin(
  request: Request,
  contentType = "application/json",
) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    throw new ApiError("Request origin is not allowed.", 403);
  if (request.headers.get("sec-fetch-site") === "cross-site")
    throw new ApiError("Cross-site request rejected.", 403);
  if (!request.headers.get("content-type")?.includes(contentType))
    throw new ApiError(`Use ${contentType} for this request.`, 415);
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function failure(error: unknown, retryTransient = true) {
  if (
    retryTransient &&
    error &&
    typeof error === "object" &&
    "hasErrorLabel" in error &&
    typeof error.hasErrorLabel === "function" &&
    error.hasErrorLabel("TransientTransactionError")
  )
    throw error;
  if (error instanceof ApiError)
    return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof Error && error.message.includes("STUDENT_FILES_CHANGED"))
    return Response.json(
      {
        error:
          "A selected upload was already attached or discarded. Reload the file list and select it again.",
      },
      { status: 409 },
    );
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === 11000
  )
    return Response.json(
      {
        error:
          "These details already exist. Refresh the record before trying again.",
      },
      { status: 409 },
    );
  // Never log credentials, connection strings, request bodies or MongoDB documents.
  console.error(
    "College request failed:",
    error instanceof Error ? error.name : "UnknownError",
  );
  return Response.json(
    { error: "We could not complete that request. Please try again." },
    { status: 500 },
  );
}

export async function userWithDepartment(id: string, approvedOnly = false) {
  const db = database();
  const row = await db.first("users", {
    id,
    ...(approvedOnly ? { status: "approved" } : {}),
  });
  if (!row) return null;
  const d = row.department_id
    ? await db.first("departments", { id: row.department_id })
    : null;
  const student = row.student_id
    ? await db.first(
        "students",
        { id: row.student_id },
        { projection: { status: 1 } },
      )
    : null;
  return {
    ...row,
    student_status: student?.status,
    department_name: d?.name,
    department_classes: d?.classes,
    department_subjects: d?.subjects,
    department_active: d?.active,
    department_type: d?.type,
  };
}
