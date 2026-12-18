import { audit, database } from "@/db";
import {
  ApiError,
  checkOrigin,
  currentUser,
  failure,
  sessionCookie,
  verifyPassword,
} from "../security";
import {
  consumeMfaCode,
  mfaRequiredFor,
  newTotpSecret,
  openMfaSecret,
  recoveryCodes,
  sealMfaSecret,
  validTotpStep,
} from "../mfa";
import {
  clearAccountThrottle,
  failedAttempt,
  isThrottled,
  throttleKeys,
} from "../auth-throttle";

export async function GET(request: Request) {
  try {
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    const row = await database().first("users", { id: user.id });
    return Response.json(
      {
        enabled: !!row?.mfa_secret,
        required: mfaRequiredFor(user.role),
        recoveryCodesRemaining: row?.mfa_recovery_hashes?.length || 0,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    if (user.mustChangePassword)
      throw new ApiError(
        "Change your temporary password before setting up an authenticator.",
        403,
      );
    const body = await request.json();
    const keys = await throttleKeys(request, user.email);
    if (await isThrottled(keys))
      throw new ApiError("Too many attempts. Try again in 15 minutes.", 429);
    const db = database(),
      row = await db.first("users", { id: user.id });
    if (
      !row ||
      !(await verifyPassword(String(body.password || ""), row.password_hash))
    ) {
      await failedAttempt(keys);
      throw new ApiError("Your password is incorrect.", 401);
    }
    const action = body.action;
    if (action === "begin") {
      if (row.mfa_secret)
        throw new ApiError(
          "An authenticator is already enabled. Use recovery codes or contact the server owner.",
          409,
        );
      const secret = newTotpSecret();
      await db.update(
        "users",
        { id: row.id },
        {
          mfa_pending_secret: sealMfaSecret(secret),
          mfa_pending_expires: Date.now() + 600000,
        },
      );
      await clearAccountThrottle(keys);
      return Response.json(
        {
          secret,
          issuer: "Raghunathpur College",
          account: row.email,
          expiresInMinutes: 10,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (action === "enable") {
      if (
        row.mfa_secret ||
        !row.mfa_pending_secret ||
        row.mfa_pending_expires < Date.now()
      )
        throw new ApiError(
          "Authenticator setup expired or is already complete. Start again.",
          409,
        );
      const step = validTotpStep(
        openMfaSecret(row.mfa_pending_secret),
        body.code,
      );
      if (step === null) {
        await failedAttempt(keys);
        throw new ApiError(
          "Enter a current six-digit authenticator code.",
          401,
        );
      }
      const recovery = await recoveryCodes();
      await db.update(
        "users",
        { id: row.id },
        {
          mfa_secret: row.mfa_pending_secret,
          mfa_last_step: step,
          mfa_pending_secret: null,
          mfa_pending_expires: null,
          mfa_recovery_hashes: recovery.hashes,
          mfa_enabled_at: new Date().toISOString(),
        },
      );
      await db.remove("sessions", { user_id: row.id });
      await clearAccountThrottle(keys);
      await audit("account_audit", row.id, row.id, "authenticator-enabled");
      return Response.json(
        { ok: true, recoveryCodes: recovery.codes },
        {
          headers: {
            "Set-Cookie": await sessionCookie(row.id, request),
            "Cache-Control": "no-store",
          },
        },
      );
    }
    if (action === "recovery-codes") {
      if (!row.mfa_secret)
        throw new ApiError("Set up your authenticator first.");
      if (!(await consumeMfaCode(row, body.code))) {
        await failedAttempt(keys);
        throw new ApiError(
          "Use a fresh authenticator code or unused recovery code.",
          401,
        );
      }
      const recovery = await recoveryCodes();
      await db.update(
        "users",
        { id: row.id },
        { mfa_recovery_hashes: recovery.hashes },
      );
      await clearAccountThrottle(keys);
      await audit(
        "account_audit",
        row.id,
        row.id,
        "recovery-codes-regenerated",
      );
      return Response.json(
        { ok: true, recoveryCodes: recovery.codes },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    throw new ApiError("Unknown security action.");
  } catch (error) {
    return failure(error);
  }
}
