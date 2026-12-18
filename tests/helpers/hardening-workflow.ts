import assert from "node:assert/strict";
import { pbkdf2Sync } from "node:crypto";
import { mock } from "node:test";
import { database, transaction } from "../../db";
import { hashPassword, verifyPassword } from "../../lib/passwords";
import { attendanceDay } from "../../lib/staff-attendance";
import {
  attendanceReportRows,
  resultReportRows,
  unknownSemester,
} from "../../lib/academic-reports";
import { dispatchRequest } from "../../server/api";
import { sessionCookie } from "../../server/security";
import {
  mfaRequiredFor,
  openMfaSecret,
  sealMfaSecret,
  totpCode,
} from "../../server/mfa";
import { resetAuthenticator } from "../../scripts/reset-mfa";
import { setupSecurity } from "../../scripts/lib/security-setup";

export async function verifyHardening(
  check: (condition: unknown, label: string) => void,
) {
  const db = database(),
    base = "http://localhost:5173",
    day = attendanceDay();
  async function api(path: string, cookie = "", body?: any) {
    const response = await dispatchRequest(
      new Request(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Origin: base,
          Cookie: cookie,
          "x-college-client-ip": "hardening-fixture",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return {
      status: response.status,
      data: (await response.json()) as any,
      cookie: response.headers.get("set-cookie")?.split(";")[0] || "",
    };
  }
  const requireOK = (result: any) => {
    assert.equal(result.status, 200, JSON.stringify(result.data));
    return result;
  };
  const password = "Hardening-Fixture-Secret-2026";
  const hash = await hashPassword(password);
  const actors: Record<string, { id: string; cookie: string; email: string }> =
    {};
  const dept = await db.first("departments", { code: "BCA" });
  assert.ok(dept);
  const batches: string[] = JSON.parse(dept.classes),
    subjects: string[] = JSON.parse(dept.subjects);
  const studentId = crypto.randomUUID();
  await transaction(async () => {
    for (const [name, role] of [
      ["a", "principal"],
      ["b", "principal"],
      ["legacy", "admin"],
      ["temp", "clerk"],
      ["old", "clerk"],
    ]) {
      const id = crypto.randomUUID(),
        email = "hardening-" + name + "@example.test";
      const salt = "ab".repeat(16);
      const legacyHash =
        salt +
        ":" +
        pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex");
      await db.insert("users", {
        id,
        name: "Hardening " + name,
        email,
        role,
        status: "approved",
        password_hash: name === "old" ? legacyHash : hash,
        ...(name === "temp"
          ? {
              must_change_password: true,
              temporary_password_expires_at: Date.now() + 86400000,
            }
          : {}),
      });
      actors[name] = {
        id,
        email,
        cookie: (await sessionCookie(id, new Request(base))).split(";")[0],
      };
    }
    await db.insert("students", {
      id: studentId,
      name: "Hardening Student",
      email: "hardening-student@example.test",
      roll: "HARDENING-001",
      class_name: batches[0],
      total_fee: 200000,
      status: "Active",
    });
  });
  const actor = actors.b.cookie;
  const login = (who: string, code?: string) =>
    api("/api/auth", "", {
      action: "login",
      role:
        who === "legacy"
          ? "admin"
          : ["temp", "old"].includes(who)
            ? "clerk"
            : "principal",
      email: actors[who].email,
      password,
      ...(code ? { code } : {}),
    });

  requireOK(
    await api("/api/staff-attendance", actors.a.cookie, {
      action: "check-in",
      expectedDate: day,
    }),
  );
  for (const peer of [actors.b, actors.legacy]) {
    check(
      (
        await api("/api/accounts", peer.cookie, {
          action: "reset-password",
          id: actors.a.id,
          password,
        })
      ).status === 403,
      "Peer administrator cannot reset a Principal password to impersonate private attendance",
    );
    check(
      (
        await api("/api/accounts", peer.cookie, {
          action: "review",
          id: actors.a.id,
          role: "clerk",
          status: "approved",
        })
      ).status === 403,
      "Peer administrator cannot downgrade a Principal to bypass account protection",
    );
  }
  await transaction(() =>
    db.update("users", { id: actors.a.id }, { role: "clerk" }),
  );
  check(
    (
      await api("/api/accounts", actor, {
        action: "reset-password",
        id: actors.a.id,
        password,
      })
    ).status === 403 &&
      (await api("/api/accounts", actor)).data.accounts.find(
        (u: any) => u.id === actors.a.id,
      ).protected,
    "Historical private Principal attendance protects former Principal recovery and UI controls",
  );
  check(
    (await api("/api/accounts", actor, { action: "create", role: "principal" }))
      .status === 403,
    "Portal account entry cannot provision another Principal identity",
  );

  const receiptRequest = {
    action: "collect",
    requestId: crypto.randomUUID(),
    studentId,
    amount: 500,
    method: "UPI",
    reference: "AUDIT-UTR-00001",
    note: "Fee",
    date: day,
  };
  const receipts = await Promise.all([
    api("/api/school", actor, receiptRequest),
    api("/api/school", actor, receiptRequest),
  ]);
  check(
    receipts.every((r) => r.status === 200) &&
      receipts[0].data.id === receipts[1].data.id &&
      (await db.count("payments", { student_id: studentId })) === 1,
    "Concurrent retries of one fee request return one receipt and one ledger entry",
  );
  check(
    (await db.sum("payments", "amount", {
      student_id: studentId,
      voided: 0,
    })) === 50000,
    "A retried ₹500 payment remains ₹500 in the fee ledger",
  );
  check(
    (await api("/api/school", actor, { ...receiptRequest, amount: 600 }))
      .status === 409,
    "An idempotency key cannot be reused with changed payment details",
  );
  check(
    (
      await api("/api/school", actor, {
        ...receiptRequest,
        requestId: crypto.randomUUID(),
      })
    ).status === 409,
    "Duplicate bank reference is rejected even with a new request ID",
  );
  check(
    (
      await api("/api/school", actor, {
        ...receiptRequest,
        requestId: undefined,
      })
    ).status === 400 &&
      (
        await api("/api/school", actor, {
          ...receiptRequest,
          requestId: crypto.randomUUID(),
          reference: "",
        })
      ).status === 400,
    "Payment API requires a retry ID and an electronic transaction reference",
  );
  check(
    (
      await api("/api/school", actor, {
        ...receiptRequest,
        requestId: crypto.randomUUID(),
        reference: "ANOTHER-REF",
        amount: 1.001,
      })
    ).status === 400,
    "Payment input rejects sub-paise precision instead of silently rounding",
  );
  const voidRequest = {
    action: "void-payment",
    id: receipts[0].data.id,
    reason: "Fixture correction",
  };
  requireOK(await api("/api/school", actor, voidRequest));
  const voided = await db.first("payments", { id: receipts[0].data.id });
  check(
    voided?.voided_by === actors.b.id &&
      !!voided.voided_at &&
      voided.void_reason === voidRequest.reason &&
      (await db.count("college_audit", {
        target_id: voided.id,
        action: "payment-voided",
      })) === 1,
    "Payment reversal stores actor, time, reason and an audit event",
  );
  requireOK(await api("/api/school", actor, voidRequest));
  check(
    (await db.count("college_audit", {
      target_id: voided!.id,
      action: "payment-voided",
    })) === 1 &&
      (await api("/api/school", actor, { ...voidRequest, reason: "Overwrite" }))
        .status === 409,
    "Retrying a reversal does not duplicate or overwrite its audit history",
  );
  const insert = db.insert.bind(db);
  const failAudit = mock.method(
    db,
    "insert",
    async (...args: Parameters<typeof db.insert>) => {
      if (args[0] === "college_audit")
        throw new Error("Injected audit failure");
      return insert(...args);
    },
  );
  try {
    check(
      (
        await api("/api/school", actor, {
          ...receiptRequest,
          requestId: crypto.randomUUID(),
          reference: "AUDIT-ROLLBACK-01",
        })
      ).status === 500 &&
        (await db.count("payments", {
          transaction_reference: "AUDIT-ROLLBACK-01",
        })) === 0,
      "Payment and audit commit atomically; an audit failure rolls back the receipt",
    );
  } finally {
    failAudit.mock.restore();
  }

  const examData = {
    name: "Hardening exam",
    className: batches[0],
    subject: subjects[0],
    date: day,
    maxMarks: 100,
  };
  requireOK(
    await api("/api/school", actor, {
      action: "record",
      kind: "exams",
      data: examData,
    }),
  );
  const exam = await db.first("records", {
    kind: "exams",
    "data.name": examData.name,
  });
  assert.ok(exam);
  requireOK(
    await api("/api/school", actor, {
      action: "record",
      kind: "marks",
      data: { studentId, examId: exam.id, marks: 90, remark: "Test" },
    }),
  );
  for (const edit of [{ maxMarks: 50 }, { className: batches[1] }])
    check(
      (
        await api("/api/school", actor, {
          action: "record",
          kind: "exams",
          id: exam.id,
          data: { ...examData, ...edit },
        })
      ).status === 409,
      "Exam maximum and semester cannot change after marks exist: " +
        Object.keys(edit)[0],
    );
  const mark = await db.first("records", {
    kind: "marks",
    "data.examId": exam.id,
  });
  assert.ok(mark);
  check(
    (await db.count("college_audit", {
      target_id: mark.id,
      action: "marks-saved",
    })) === 1,
    "Marks entry records an actor-linked audit event with before/after values",
  );
  requireOK(
    await api("/api/school", actor, {
      action: "attendance",
      date: day,
      entries: [{ studentId, status: "Present" }],
    }),
  );
  requireOK(
    await api("/api/school", actor, {
      action: "promote",
      ids: [studentId],
      fromClassName: batches[0],
      className: batches[1],
    }),
  );
  const school = requireOK(await api("/api/school", actor)).data;
  const result = resultReportRows(school).find((r) => r.Exam === examData.name);
  const attendance = attendanceReportRows(school, day, day).filter(
    (r) => r.Student === "Hardening Student",
  );
  check(
    result?.Batch === batches[0] && result.Percentage === "90%",
    "Promotion preserves the original semester and percentage in results",
  );
  check(
    attendance.find((r) => r.Batch === batches[0])?.Present === 1 &&
      attendance.find((r) => r.Batch === batches[1])?.["Recorded days"] === 0,
    "Historical attendance stays in its own semester; the new semester has no carried-over days",
  );
  const legacySchool = {
    ...school,
    attendance: [
      { id: "legacy", student_id: studentId, date: day, status: "Present" },
    ],
  };
  check(
    attendanceReportRows(legacySchool, day, day).some(
      (r) => r.Batch === unknownSemester && r.Present === 1,
    ),
    "Attendance with missing legacy semester metadata is labelled instead of guessed",
  );
  const inconsistent = {
    ...school,
    records: school.records.map((r: any) =>
      r.id === mark.id ? { ...r, data: { ...r.data, marks: 180 } } : r,
    ),
  };
  check(
    resultReportRows(inconsistent).find((r) => r.Exam === examData.name)
      ?.Percentage === "Needs review",
    "Previously inconsistent marks display a review warning instead of an impossible percentage",
  );

  check(
    hash.startsWith("pbkdf2-sha256$600000$") &&
      (await verifyPassword(password, hash)),
    "New passwords use versioned PBKDF2-SHA256 with 600,000 iterations",
  );
  requireOK(await login("old"));
  check(
    (await db.first("users", { id: actors.old.id }))?.password_hash.startsWith(
      "pbkdf2-sha256$600000$",
    ),
    "Successful login upgrades a legacy 100,000-iteration hash without changing its password",
  );
  for (const path of [
    "/api/school",
    "/api/accounts",
    "/api/college",
    "/api/staff-attendance",
  ])
    check(
      (await api(path, actors.temp.cookie)).status === 403,
      "Temporary-password session cannot access " + path,
    );
  check(
    (await api("/api/auth", actors.temp.cookie)).data.user.mustChangePassword,
    "Restricted session still exposes the first-login password-change requirement",
  );
  const passwordChange = requireOK(
    await api("/api/auth", actors.temp.cookie, {
      action: "password",
      currentPassword: password,
      newPassword: "Personal-New-Fixture-Password",
    }),
  );
  check(
    (await api("/api/school", actors.temp.cookie)).status === 401 &&
      (await api("/api/school", passwordChange.cookie)).status === 200,
    "First-login password change revokes the temporary session and unlocks only a fresh session",
  );
  await transaction(() =>
    db.update(
      "users",
      { id: actors.old.id },
      {
        must_change_password: true,
        temporary_password_expires_at: Date.now() - 1,
      },
    ),
  );
  check(
    (await login("old")).status === 403,
    "Expired temporary credentials cannot create a new session",
  );

  check(
    totpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1, 8) === "94287082",
    "TOTP implementation matches the independent RFC 6238 SHA-1 test vector",
  );
  const sealed = sealMfaSecret("test-secret");
  check(
    openMfaSecret(sealed) === "test-secret" && !sealed.includes("test-secret"),
    "Authenticator secrets are authenticated and encrypted at rest",
  );
  const policy = process.env.REQUIRE_MFA_ROLES;
  delete process.env.REQUIRE_MFA_ROLES;
  try {
    check(
      ["principal", "admin", "accountant"].every(mfaRequiredFor) &&
        !mfaRequiredFor("student"),
      "Default MFA policy covers Principal, legacy administrator and Accounts roles",
    );
    check(
      (await api("/api/school", actor)).status === 403 &&
        (await api("/api/auth", actor)).data.user.mfaSetupRequired,
      "Required MFA enrollment is enforced by the API, not only the interface",
    );
    const setup = requireOK(
      await api("/api/security", actor, { action: "begin", password }),
    );
    check(
      (
        await api("/api/security", actor, {
          action: "enable",
          password,
          code: "invalid",
        })
      ).status === 401,
      "Authenticator enrollment requires proof of a current code",
    );
    const code = totpCode(setup.data.secret, Math.floor(Date.now() / 30000));
    const enabled = requireOK(
      await api("/api/security", actor, { action: "enable", password, code }),
    );
    check(
      enabled.data.recoveryCodes.length === 8 &&
        (await api("/api/school", actor)).status === 401 &&
        (await api("/api/school", enabled.cookie)).status === 200,
      "MFA enrollment returns one-use recovery codes and replaces pre-enrollment sessions",
    );
    check(
      (await login("b")).status === 401 &&
        (await login("b", code)).status === 401,
      "Password alone and an already-consumed TOTP code cannot sign in",
    );
    const recovery = requireOK(await login("b", enabled.data.recoveryCodes[0]));
    check(
      !!recovery.cookie &&
        (await login("b", enabled.data.recoveryCodes[0])).status === 401,
      "A recovery code works once and cannot be replayed",
    );
    const accountView = requireOK(await api("/api/accounts", recovery.cookie));
    check(
      !JSON.stringify(accountView.data).includes(setup.data.secret) &&
        !JSON.stringify(accountView.data).includes(
          enabled.data.recoveryCodes[1],
        ),
      "Account lists never expose authenticator secrets or recovery codes",
    );
    await resetAuthenticator(actors.b.id, actors.b.email);
    check(
      (await api("/api/auth", recovery.cookie)).data.user === null &&
        (await login("b")).status === 200,
      "Owner-only authenticator recovery revokes sessions while preserving the password",
    );
    check(
      (await db.first("users", { id: actors.b.id }))?.role === "principal",
      "Authenticator recovery cannot change the account role",
    );
  } finally {
    process.env.REQUIRE_MFA_ROLES = policy ?? "";
  }

  await transaction(() =>
    db.upsert(
      "system",
      { key: "backup-maintenance" },
      { expires_at: Date.now() + 60000, token: "fixture" },
      { key: "backup-maintenance" },
    ),
  );
  try {
    check(
      (
        await api("/api/auth", "", {
          action: "login",
          role: "clerk",
          email: actors.temp.email,
          password,
        })
      ).status === 503,
      "Backup maintenance blocks portal mutations before changes are made",
    );
  } finally {
    await transaction(() =>
      db.remove("system", { key: "backup-maintenance", token: "fixture" }),
    );
  }

  const oldHashes = new Map(
    (await db.find("users")).map((row) => [row.id, row.password_hash]),
  );
  const studentCount = await db.count("students");
  await setupSecurity();
  check(
    (await db.first("users", { id: actors.a.id }))?.principal_protected &&
      (await db.first("users", { id: actors.b.id }))?.must_change_password &&
      (await db.first("users", { id: actors.temp.id }))
        ?.must_change_password === false,
    "Security upgrade protects former Principals and requires only unfinished password changes",
  );
  check(
    (await db.find("users")).every(
      (row) => row.password_hash === oldHashes.get(row.id),
    ) &&
      (await db.count("students")) === studentCount &&
      (await db.count("sessions")) === 0,
    "First security setup preserves credentials and students while revoking old sessions",
  );
  await transaction(async () => {
    await db.update(
      "users",
      { id: actors.b.id },
      { must_change_password: false },
    );
    await sessionCookie(actors.b.id, new Request(base));
  });
  await setupSecurity();
  check(
    (await db.first("users", { id: actors.b.id }))?.must_change_password ===
      false && (await db.count("sessions", { user_id: actors.b.id })) === 1,
    "Repeating security setup preserves completed password changes and new sessions",
  );
}
