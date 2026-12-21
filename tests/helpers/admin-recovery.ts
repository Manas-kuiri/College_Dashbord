import assert from "node:assert/strict";
import { mock } from "node:test";
import { database, transaction } from "../../backend/db";
import { hashPassword, verifyPassword } from "../../lib/passwords";
import {
  listAdministrators,
  resetAdministratorPassword,
} from "../../backend/scripts/reset-admin";
import { dispatchRequest } from "../../backend/server/api";

export async function verifyAdminRecovery(
  check: (value: unknown, label: string) => void,
) {
  const db = database();
  const oldPassword = "Recovery-Old-Test-Password";
  const newPassword = "Recovery-New-Test-Password";
  const id = crypto.randomUUID();
  const email = "recovery-admin@example.test";
  const suspendedId = crypto.randomUUID();
  await transaction(async () => {
    await db.insert("users", {
      id,
      email,
      name: "Recovery fixture",
      role: "admin",
      status: "approved",
      password_hash: await hashPassword(oldPassword),
      created_at: new Date().toISOString(),
    });
    await db.insert("users", {
      id: suspendedId,
      email: "recovery-suspended@example.test",
      name: "Suspended fixture",
      role: "principal",
      status: "suspended",
      password_hash: await hashPassword(oldPassword),
    });
  });
  async function login(password: string) {
    return dispatchRequest(
      new Request("http://localhost:5173/api/auth", {
        method: "POST",
        headers: {
          Origin: "http://localhost:5173",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "login",
          role: "admin",
          email,
          password,
        }),
      }),
    );
  }
  const beforeLogin = await login(oldPassword);
  assert.equal(beforeLogin.status, 200);
  const cookie = beforeLogin.headers.get("set-cookie")!.split(";")[0];
  const accounts = await listAdministrators();
  check(
    accounts.some((a) => a.id === id) &&
      accounts.some((a) => a.role === "principal") &&
      !accounts.some((a) => a.id === suspendedId) &&
      accounts.every(
        (a) =>
          ["admin", "principal"].includes(a.role) && !("password_hash" in a),
      ),
    "Recovery lists approved administrators and login emails without password hashes",
  );

  const before = await db.first("users", { id });
  const otherUsers = await db.find(
    "users",
    { id: { $ne: id } },
    { sort: { id: 1 } },
  );
  const otherSessions = await db.find(
    "sessions",
    { user_id: { $ne: id } },
    { sort: { token_hash: 1 } },
  );
  const attempts = await db.find("login_attempts", {}, { sort: { key: 1 } });
  const studentCount = await db.count("students");
  const staff = otherUsers.find(
    (a) => !["admin", "principal"].includes(a.role),
  );
  assert.ok(staff);
  for (const password of ["short", "a".repeat(129)])
    await assert.rejects(
      resetAdministratorPassword(id, email, password),
      /12–128/,
    );
  await assert.rejects(
    resetAdministratorPassword("missing-account", email, newPassword),
    /not found/,
  );
  await assert.rejects(
    resetAdministratorPassword(staff.id, staff.email, newPassword),
    /not found/,
  );
  await assert.rejects(
    resetAdministratorPassword(
      suspendedId,
      "recovery-suspended@example.test",
      newPassword,
    ),
    /not found/,
  );
  await assert.rejects(
    resetAdministratorPassword(id, "changed-address@example.test", newPassword),
    /not found/,
  );
  assert.deepEqual(await db.first("users", { id }), before);
  check(
    true,
    "Invalid passwords, missing accounts, changed emails, staff and suspended accounts cannot be recovered",
  );

  const insert = db.insert.bind(db);
  const failAudit = mock.method(
    db,
    "insert",
    async (...args: Parameters<typeof db.insert>) => {
      if (args[0] === "account_audit")
        throw new Error("Simulated recovery audit failure");
      return insert(...args);
    },
  );
  const sessionsBeforeFailure = await db.find("sessions", { user_id: id });
  try {
    await assert.rejects(
      resetAdministratorPassword(id, email, newPassword),
      /audit failure/,
    );
  } finally {
    failAudit.mock.restore();
  }
  assert.deepEqual(await db.first("users", { id }), before);
  assert.deepEqual(
    await db.find("sessions", { user_id: id }),
    sessionsBeforeFailure,
  );
  check(
    true,
    "Recovery failure rolls back both the password change and session revocation",
  );

  const result = await resetAdministratorPassword(id, email, newPassword);
  const after = await db.first("users", { id });
  assert.ok(before && after);
  const { password_hash: oldHash, ...oldFields } = before;
  const {
    password_hash: newHash,
    must_change_password,
    temporary_password_expires_at,
    ...newFields
  } = after;
  assert.equal(must_change_password, false);
  assert.equal(temporary_password_expires_at, null);
  assert.deepEqual(newFields, oldFields);
  check(
    result.id === id &&
      newHash !== newPassword &&
      newHash !== oldHash &&
      (await verifyPassword(newPassword, newHash)) &&
      !(await verifyPassword(oldPassword, newHash)),
    "Recovery stores a new salted password hash and preserves the login email and role",
  );
  check(
    (await db.count("sessions", { user_id: id })) === 0,
    "Administrator recovery revokes every old session for that account",
  );
  assert.deepEqual(
    await db.find("users", { id: { $ne: id } }, { sort: { id: 1 } }),
    otherUsers,
  );
  assert.deepEqual(
    await db.find(
      "sessions",
      { user_id: { $ne: id } },
      { sort: { token_hash: 1 } },
    ),
    otherSessions,
  );
  assert.deepEqual(
    await db.find("login_attempts", {}, { sort: { key: 1 } }),
    attempts,
  );
  check(
    (await db.count("students")) === studentCount,
    "Recovery preserves other accounts, sessions, login rate limits and college enrolments",
  );
  const entry = await db.first("account_audit", {
    target_id: id,
    action: "owner-password-reset",
  });
  check(
    entry?.actor_id === "owner-cli" &&
      entry?.details === JSON.stringify({ source: "local-owner-cli" }) &&
      !JSON.stringify(entry).includes(newPassword) &&
      !JSON.stringify(entry).includes(newHash),
    "Recovery audit identifies the owner terminal and contains no password or hash",
  );
  check(
    (await login(oldPassword)).status === 401 &&
      (await login(newPassword)).status === 200,
    "The login API accepts only the new administrator password after recovery",
  );
  check(
    (
      await dispatchRequest(
        new Request("http://localhost:5173/api/school", {
          headers: { Cookie: cookie },
        }),
      )
    ).status === 401,
    "An old administrator cookie cannot access the dashboard after recovery",
  );
  const principal = accounts.find((a) => a.role === "principal")!;
  await resetAdministratorPassword(principal.id, principal.email, newPassword);
  check(
    await verifyPassword(
      newPassword,
      (await db.first("users", { id: principal.id }))!.password_hash,
    ),
    "Owner recovery supports the Principal as well as the legacy Super Administrator",
  );
}
