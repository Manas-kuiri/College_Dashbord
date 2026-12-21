import assert from "node:assert/strict";
import { database, transaction } from "../../backend/db";
import { dispatchRequest } from "../../backend/server/api";
import { sessionCookie, hashPassword } from "../../backend/server/security";
import { attendanceDay } from "../../lib/staff-attendance";
import { ensureStaffOffices } from "../../backend/server/staff-offices";
import { staffProfile, uploadStaff } from "../staff-fixtures.mjs";

export async function verifyStaffRegistration(
  check: (condition: unknown, label: string) => void,
) {
  const db = database(),
    base = "http://localhost:5173",
    today = new Date().toISOString().slice(0, 10),
    password = "Staff-Registration-Secret-2026";
  const testFetch = (url: string, init?: RequestInit) =>
    dispatchRequest(new Request(url, init));
  async function api(path: string, cookie = "", body?: any, method?: string) {
    const response = await testFetch(base + path, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        Origin: base,
        Cookie: cookie,
        "x-college-client-ip": "staff-registration-test",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status,
      data: (await response.json()) as any,
      cookie: response.headers.get("set-cookie")?.split(";")[0] || "",
    };
  }
  const department = await db.first("departments", { code: "BCA" });
  assert.ok(department);
  const studentId = crypto.randomUUID();
  await transaction(() =>
    db.insert("students", {
      id: studentId,
      name: "Registration Test Student",
      email: "registration-student@example.test",
      class_name: JSON.parse(department.classes)[0],
      roll: "STAFF-PRIVACY-STUDENT",
      total_fee: 0,
    }),
  );
  const actors: Record<string, { id: string; cookie: string }> = {},
    hash = await hashPassword(password);
  await transaction(async () => {
    for (const role of [
      "principal",
      "clerk",
      "teacher",
      "hod",
      "student",
      "admin",
    ]) {
      const id = crypto.randomUUID();
      await db.insert("users", {
        id,
        name: `Registration ${role}`,
        email: `registration-${role}@example.test`,
        role,
        status: "approved",
        password_hash: hash,
        department_id: department.id,
        ...(role === "student" ? { student_id: studentId } : {}),
      });
      actors[role] = {
        id,
        cookie: (await sessionCookie(id, new Request(base))).split(";")[0],
      };
    }
  });
  const principal = actors.principal.cookie,
    office = actors.clerk.cookie;
  const assignments = {
    departmentId: department.id,
    assignedClasses: JSON.parse(department.classes),
    assignedSubjects: JSON.parse(department.subjects),
  };
  const departmentCount = await db.count("departments");
  await ensureStaffOffices();
  check(
    (await db.count("departments")) === departmentCount &&
      !!(await db.first("departments", {
        id: "college-office-administration",
      })),
    "Staff office choices are present and idempotent",
  );
  check(
    (await api("/api/staff")).status === 401,
    "Anonymous staff register access is denied",
  );
  for (const role of ["teacher", "hod", "student", "admin"]) {
    check(
      (await api("/api/staff", actors[role].cookie)).status === 403 &&
        (await api("/api/staff", actors[role].cookie, { action: "create" }))
          .status === 403,
      `${role} cannot browse or create private staff registrations`,
    );
    check(
      (await uploadStaff(testFetch, actors[role].cookie)).status === 403,
      `${role} cannot upload staff documents`,
    );
  }
  check(
    (await uploadStaff(testFetch, office, "photo", Buffer.from("not an image")))
      .status === 400,
    "Staff uploads reject spoofed image content",
  );
  check(
    (
      await uploadStaff(
        testFetch,
        office,
        "photo",
        Buffer.alloc(2 * 1024 * 1024 + 1),
      )
    ).status === 413,
    "Staff photograph size limit is enforced",
  );
  const uploaded = await uploadStaff(testFetch, office);
  assert.equal(uploaded.status, 201);
  const photoId = uploaded.data.file.id;
  const photoResponse = await testFetch(
    base + "/api/staff-files?id=" + photoId,
    { headers: { Cookie: office } },
  );
  check(
    photoResponse.status === 200 &&
      photoResponse.headers.get("Cache-Control")?.includes("no-store") &&
      (await photoResponse.arrayBuffer()).byteLength ===
        uploaded.data.file.size,
    "Private staff photo returns exact content with no-store caching",
  );
  check(
    (await api("/api/staff-files?id=" + photoId, principal)).status === 403,
    "Another registrar cannot read an unattached upload",
  );
  const entry: any = {
    action: "create",
    name: "Registration Teacher",
    email: "registered-teacher@example.test",
    phone: "9876543210",
    role: "teacher",
    departmentId: department.id,
    password,
    confirmPassword: password,
    profile: staffProfile(photoId),
  };
  for (const [label, mutate] of [
    ["photo", (p: any) => (p.photoId = "")],
    ["address", (p: any) => (p.presentAddress.line1 = "")],
    ["qualification", (p: any) => (p.qualifications = [])],
    ["declaration", (p: any) => (p.declaration = false)],
    ["birth date", (p: any) => (p.details.dob = "1990-02-30")],
    ["future qualification", (p: any) => (p.qualifications[0].year = "2999")],
  ] as const) {
    const bad = structuredClone(entry);
    mutate(bad.profile);
    check(
      (await api("/api/staff", office, bad)).status === 400,
      `Incomplete or invalid staff ${label} is rejected`,
    );
  }
  check(
    !(await db.first("users", { email: entry.email })) &&
      (await db.first("staff_files", { id: photoId }))?.staff_id === null,
    "Rejected registrations leave no account or attached files",
  );
  check(
    (await api("/api/staff", office, { ...entry, role: "principal" }))
      .status === 403,
    "Office cannot request Principal privileges through staff registration",
  );
  check(
    (await api("/api/staff", principal, entry)).status === 403,
    "One registrar cannot claim another registrar's unused photo",
  );
  const foreignDocument = await uploadStaff(
    testFetch,
    principal,
    "qualification",
  );
  assert.equal(foreignDocument.status, 201);
  const invalidAttachment = await api("/api/staff", office, {
    ...entry,
    profile: { ...entry.profile, documentIds: [foreignDocument.data.file.id] },
  });
  check(
    invalidAttachment.status === 403 &&
      (await db.first("staff_files", { id: photoId }))?.staff_id === null &&
      !(await db.first("users", { email: entry.email })),
    "Failure after attaching the photo rolls back file ownership and account creation",
  );
  const created = await api("/api/staff", office, {
    ...entry,
    status: "approved",
    assignedClasses: assignments.assignedClasses,
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id;
  check(
    created.data.status === "pending" &&
      created.data.employeeNumber.startsWith("RC-EMP-"),
    "Office creates a pending complete registration with an employee reference",
  );
  const stored = await db.first("users", { id });
  check(
    stored?.status === "pending" &&
      stored.temporary_password_expires_at === null &&
      JSON.parse(stored.assigned_classes).length === 0,
    "Approval and assignments cannot be forged on submission; password expiry waits for approval",
  );
  check(
    (
      await api("/api/auth", "", {
        action: "login",
        role: "teacher",
        email: entry.email,
        password,
      })
    ).status === 403,
    "Pending staff cannot sign in",
  );
  check(
    (
      await api("/api/staff", office, {
        ...entry,
        email: "duplicate-photo@example.test",
      })
    ).status === 403,
    "An attached private photo cannot be reused for another account",
  );
  for (const role of ["student", "teacher", "hod", "admin"])
    check(
      (await api("/api/staff?id=" + id, actors[role].cookie)).status === 403 &&
        (await api("/api/staff-files?id=" + photoId, actors[role].cookie))
          .status === 403,
      `${role} cannot read another staff member's HR details or files`,
    );
  const detail = await api("/api/staff?id=" + id, principal);
  check(
    detail.status === 200 &&
      detail.data.profile.details.bankAccount === "123456789012" &&
      detail.data.files.length === 1,
    "Principal can review the complete profile and attached documents",
  );
  const directory = await api("/api/staff", office);
  check(
    directory.status === 200 &&
      !JSON.stringify(directory.data).includes("123456789012") &&
      !JSON.stringify(directory.data).includes("password_hash") &&
      !JSON.stringify(directory.data).includes(password),
    "Staff list contains no payroll details, hashes or credentials",
  );
  const decision = {
    action: "review",
    id,
    role: "teacher",
    status: "approved",
    ...assignments,
    profileRevision: 1,
    profileVerified: true,
    joiningDate: today,
  };
  for (const role of ["clerk", "admin"])
    check(
      (await api("/api/accounts", actors[role].cookie, decision)).status ===
        403 &&
        (
          await api("/api/staff", actors[role].cookie, {
            action: "remove",
            id,
            reason: "Test",
            confirmEmail: entry.email,
          })
        ).status === 403,
      `${role} cannot approve or remove a staff account`,
    );
  check(
    (
      await api("/api/accounts", principal, {
        ...decision,
        profileVerified: false,
      })
    ).status === 409 &&
      (
        await api("/api/accounts", principal, {
          ...decision,
          joiningDate: "2999-01-01",
        })
      ).status === 400,
    "Approval requires verified documents and an actual joining date",
  );
  check(
    (await api("/api/accounts", principal, { ...decision, profileRevision: 0 }))
      .status === 409,
    "Stale staff registration approval is rejected",
  );
  const resubmit = {
    ...entry,
    action: "resubmit",
    id,
    revision: 1,
    name: "Corrected Registration Teacher",
  };
  check(
    (await api("/api/staff", office, resubmit)).status === 200 &&
      (await api("/api/staff", office, resubmit)).status === 409,
    "Office can correct pending details with revision protection",
  );
  check(
    (await api("/api/accounts", principal, decision)).status === 409,
    "A correction invalidates a previously opened approval",
  );
  check(
    (await api("/api/accounts", principal, { ...decision, profileRevision: 2 }))
      .status === 200,
    "Principal approves the latest complete staff registration",
  );
  const approved = await db.first("users", { id });
  check(
    approved?.temporary_password_expires_at > Date.now() + 6 * 86400000 &&
      (await db.first("staff_profiles", { id }))?.joining_date === today,
    "Approval records joining and starts the seven-day temporary-password period",
  );
  check(
    (await api("/api/staff", office, { ...resubmit, revision: 2 })).status ===
      403,
    "Office cannot edit approved staff registration",
  );
  const signed = await api("/api/auth", "", {
    action: "login",
    role: "teacher",
    email: entry.email,
    password,
  });
  assert.equal(signed.status, 200, JSON.stringify(signed.data));
  const changed = await api("/api/auth", signed.cookie, {
    action: "password",
    currentPassword: password,
    newPassword: "Staff-Personal-Secret-2026",
  });
  assert.equal(changed.status, 200);
  check(
    (await api("/api/staff?id=me", changed.cookie)).data.id === id &&
      (
        await testFetch(base + "/api/staff-files?id=" + photoId, {
          headers: { Cookie: changed.cookie },
        })
      ).status === 200,
    "Approved staff can see their own complete profile and files",
  );
  check(
    (await api("/api/staff", principal, { ...resubmit, revision: 2 }))
      .status === 200 &&
      (await api("/api/staff?id=me", changed.cookie)).status === 401,
    "Principal corrections return approved staff to pending and revoke their sessions",
  );
  check(
    (
      await api("/api/accounts", principal, {
        ...decision,
        status: "rejected",
        note: "Document correction needed",
      })
    ).status === 200 &&
      (await api("/api/staff", office, { ...resubmit, revision: 3 })).status ===
        200,
    "Office can correct and resubmit a rejected registration",
  );
  assert.equal(
    (await api("/api/accounts", principal, { ...decision, profileRevision: 4 }))
      .status,
    200,
  );
  const beforeRemoval = await api("/api/auth", "", {
    action: "login",
    role: "teacher",
    email: entry.email,
    password,
  });
  assert.equal(beforeRemoval.status, 200);
  const activeStaff = await api("/api/auth", beforeRemoval.cookie, {
    action: "password",
    currentPassword: password,
    newPassword: "Staff-Personal-Second-2026",
  });
  assert.equal(activeStaff.status, 200);
  const attendance = await api("/api/staff-attendance", activeStaff.cookie, {
    action: "check-in",
    expectedDate: attendanceDay(),
  });
  assert.equal(attendance.status, 200, JSON.stringify(attendance.data));
  const historicalId = crypto.randomUUID();
  await transaction(async () => {
    await db.insert("records", {
      id: historicalId,
      kind: "staff",
      data: { name: "Historical staff payroll", userId: id },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  });
  const remove = {
    action: "remove",
    id,
    reason: "Contract ended",
    confirmEmail: entry.email,
  };
  check(
    (await api("/api/staff", office, remove)).status === 403 &&
      (
        await api("/api/accounts", office, {
          ...remove,
          action: "remove-staff",
        })
      ).status === 403,
    "Office cannot bypass the removal restriction through either endpoint",
  );
  check(
    (await api("/api/staff", principal, { ...remove, reason: "" })).status ===
      400 &&
      (
        await api("/api/staff", principal, {
          ...remove,
          confirmEmail: "wrong@example.test",
        })
      ).status === 400,
    "Staff removal requires a reason and matching confirmation email",
  );
  check(
    (await api("/api/staff", principal, remove)).status === 200 &&
      (await api("/api/staff?id=me", activeStaff.cookie)).status === 401,
    "Only Principal removal ends all existing staff sessions",
  );
  check(
    (
      await api("/api/auth", "", {
        action: "login",
        role: "teacher",
        email: entry.email,
        password: "Staff-Personal-Second-2026",
      })
    ).status === 403,
    "Removed staff cannot sign in",
  );
  check(
    (await api("/api/accounts", principal, { ...decision, profileRevision: 4 }))
      .status === 403 &&
      (
        await api("/api/accounts", principal, {
          action: "reset-password",
          id,
          password,
        })
      ).status === 403 &&
      (await api("/api/staff", principal, { ...resubmit, revision: 4 }))
        .status === 403,
    "Removed staff cannot be reactivated by approval, reset or resubmission",
  );
  check(
    !!(await db.first("staff_profiles", { id })) &&
      !!(await db.first("staff_file_data", { id: photoId })) &&
      !!(await db.first("records", { id: historicalId })) &&
      !!(await db.first("staff_attendance", {
        user_id: id,
        date: attendanceDay(),
      })),
    "Removal preserves registration, documents, attendance and historical payroll records",
  );
  const audits = await db.count("account_audit", {
    target_id: id,
    action: "staff-account-removed",
  });
  check(
    (await api("/api/staff", principal, remove)).data.replayed === true &&
      (await db.count("account_audit", {
        target_id: id,
        action: "staff-account-removed",
      })) === audits,
    "Repeated staff removal is idempotent",
  );
  check(
    !JSON.stringify(await db.find("account_audit", { target_id: id })).includes(
      "123456789012",
    ) &&
      !JSON.stringify(
        await db.find("account_audit", { target_id: id }),
      ).includes(password),
    "Staff audit history excludes payroll fields and credentials",
  );
  check(
    (
      await api("/api/staff", principal, {
        ...remove,
        id: actors.principal.id,
        confirmEmail: "registration-principal@example.test",
      })
    ).status === 403,
    "Principal accounts cannot be removed through staff registration",
  );
  await transaction(() =>
    db.update("users", { id: actors.clerk.id }, { principal_protected: true }),
  );
  check(
    (
      await api("/api/staff", principal, {
        ...remove,
        id: actors.clerk.id,
        confirmEmail: "registration-clerk@example.test",
      })
    ).status === 403 &&
      (await api("/api/staff?id=" + actors.clerk.id, principal)).status ===
        403 &&
      !(await api("/api/staff", principal)).data.staff.some(
        (row: any) => row.id === actors.clerk.id,
      ),
    "Protected former Principal accounts cannot be inspected or removed through staff management",
  );
  const staged = await uploadStaff(testFetch, office);
  assert.equal(staged.status, 201);
  check(
    (
      await api(
        "/api/staff-files",
        office,
        { id: staged.data.file.id },
        "DELETE",
      )
    ).status === 200 &&
      !(await db.first("staff_file_data", { id: staged.data.file.id })),
    "Office can discard its own unused private uploads",
  );
  check(
    (await api("/api/staff-files", office, { id: photoId }, "DELETE"))
      .status === 403,
    "Attached staff documents cannot be discarded as unused uploads",
  );
}
