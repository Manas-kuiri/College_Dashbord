import { ensureCollegeCatalog } from "@/server/college-catalog";
import { database, audit } from "@/db";
import { needsPasswordRehash } from "@/lib/passwords";
import { consumeMfaCode } from "../mfa";
import {
  throttleKeys,
  isThrottled,
  failedAttempt,
  clearAccountThrottle,
} from "../auth-throttle";
import {
  ApiError,
  checkOrigin,
  currentUser,
  failure,
  hashPassword,
  sessionCookie,
  sha,
  verifyPassword,
} from "@/server/security";
export async function GET(request: Request) {
  try {
    await ensureCollegeCatalog();
    const db = database();
    const admin = await db.first(
      "users",
      { role: { $in: ["admin", "principal"] }, status: "approved" },
      { projection: { id: 1 } },
    );
    return Response.json(
      {
        user: await currentUser(request),
        loginEnabled: !!admin,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const body = (await request.json()) as Record<string, any>;
    const { action } = body;
    if (action === "register" || action === "setup")
      throw new ApiError(
        "Public account creation is disabled. Contact the college office for an account.",
        403,
      );
    await ensureCollegeCatalog();
    const db = database();
    if (action === "logout") {
      const token = request.headers
        .get("cookie")
        ?.split(";")
        .find((c) => c.trim().startsWith("school_session="))
        ?.trim()
        .slice(15);
      if (token) await db.remove("sessions", { token_hash: await sha(token) });
      return Response.json(
        { ok: true },
        {
          headers: {
            "Set-Cookie":
              "school_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0",
          },
        },
      );
    }
    if (action === "password") {
      const user = await currentUser(request);
      if (!user) throw new ApiError("Please sign in.", 401);
      const row = await db.first("users", { id: user.id });
      const keys = await throttleKeys(request, user.email);
      if (await isThrottled(keys))
        throw new ApiError("Too many attempts. Try again in 15 minutes.", 429);
      if (
        !row ||
        !(await verifyPassword(
          String(body.currentPassword || ""),
          row.password_hash,
        ))
      ) {
        await failedAttempt(keys);
        throw new ApiError("Your current password is incorrect.", 401);
      }
      const pass = String(body.newPassword || "");
      if (pass.length < 12 || pass.length > 128)
        throw new ApiError("Use a password with 12–128 characters.");
      if (pass === body.currentPassword)
        throw new ApiError(
          "Choose a different password from your temporary or previous password.",
        );
      if (!(await consumeMfaCode(row, body.code))) {
        await failedAttempt(keys);
        throw new ApiError(
          "Enter a fresh authenticator code or unused recovery code.",
          401,
        );
      }
      await db.update(
        "users",
        { id: user.id },
        {
          password_hash: await hashPassword(pass),
          must_change_password: false,
          temporary_password_expires_at: null,
        },
      );
      await db.remove("sessions", { user_id: user.id });
      await clearAccountThrottle(keys);
      await audit("account_audit", user.id, user.id, "password-changed");
      return Response.json(
        { ok: true },
        { headers: { "Set-Cookie": await sessionCookie(user.id, request) } },
      );
    }
    if (action !== "login") throw new ApiError("Unknown action.");
    const email = String(body.loginId || body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");
    const studentIdLogin =
      body.role === "student" && /^rc-stu-[a-f0-9]{32}$/.test(email);
    if (
      (!studentIdLogin && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      email.length > 200
    )
      throw new ApiError(
        body.role === "student"
          ? "Enter your admission email address or previously issued Student Login ID."
          : "Enter a valid email address.",
      );
    if (password.length < 8 || password.length > 128)
      throw new ApiError("Use a password with 8–128 characters.");
    const keys = await throttleKeys(request, email);
    if (await isThrottled(keys))
      throw new ApiError(
        "Too many attempts. Please try again in 15 minutes.",
        429,
      );
    const row = await db.first(
      "users",
      studentIdLogin
        ? { login_id: email.toUpperCase(), role: "student" }
        : { email },
    );
    if (
      !row ||
      !(await verifyPassword(password, row.password_hash)) ||
      row.role !== body.role
    ) {
      await failedAttempt(keys);
      throw new ApiError(
        "Login ID, email, password or selected account type is incorrect.",
        401,
      );
    }
    if (row.status !== "approved") {
      const messages: Record<string, string> = {
        pending: "Your account is awaiting Principal approval.",
        rejected:
          "Your account was not approved. Please contact the college office.",
        suspended:
          "Your account is suspended. Please contact the Principal / Super Administrator.",
      };
      throw new ApiError(
        messages[row.status] || "Account access is unavailable.",
        403,
      );
    }
    if (row.role === "student") {
      const student = await db.first<{ status: string }>(
        "students",
        { id: row.student_id || "" },
        { projection: { status: 1 } },
      );
      if (!student || student.status === "Left college")
        throw new ApiError(
          "Student portal access ended when college enrolment was closed. Contact the college office.",
          403,
        );
    }
    if (["teacher", "hod"].includes(row.role)) {
      const department = await db.first<any>(
        "departments",
        { id: row.department_id || "" },
        { projection: { active: 1, type: 1 } },
      );
      if (!department?.active || department.type !== "Academic")
        throw new ApiError(
          "Your department access is inactive. Contact the Principal / Super Administrator.",
          403,
        );
    }
    if (
      row.must_change_password &&
      row.temporary_password_expires_at &&
      row.temporary_password_expires_at < Date.now()
    )
      throw new ApiError(
        "Your temporary password has expired. Contact the college office or Principal for a new one.",
        403,
      );
    if (!(await consumeMfaCode(row, body.code))) {
      await failedAttempt(keys);
      throw new ApiError(
        "Enter a fresh authenticator code or unused recovery code to finish signing in.",
        401,
      );
    }
    if (needsPasswordRehash(row.password_hash))
      await db.update(
        "users",
        { id: row.id },
        { password_hash: await hashPassword(password) },
      );
    await clearAccountThrottle(keys);
    return Response.json(
      { ok: true },
      { headers: { "Set-Cookie": await sessionCookie(row.id, request) } },
    );
  } catch (e) {
    return failure(e);
  }
}
