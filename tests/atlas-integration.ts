import { staffProfile, uploadStaff } from "./staff-fixtures.mjs";
import assert from "node:assert/strict";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { photoBytes, admissionProfile } from "./admission-fixtures.mjs";

const simulated = process.argv.includes("--mock");
let replica: MongoMemoryReplSet | undefined;
if (simulated) {
  const { installMemoryMongo } = await import("./helpers/memory-mongo");
  installMemoryMongo();
  process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/test-double";
  console.log(
    "API logic tests using a database test double. MongoDB engine behavior is NOT tested.",
  );
} else {
  replica = await MongoMemoryReplSet.create({
    binary: { version: "7.0.24" },
    replSet: { count: 1 },
  });
  process.env.MONGODB_URI = replica.getUri();
  console.log(
    "Integration tests against an isolated real MongoDB replica set.",
  );
}
// Always overwrite configuration: these tests never connect to an Atlas account.
process.env.MONGODB_DB =
  "college_test_" + crypto.randomUUID().replaceAll("-", "");
process.env.APP_ORIGIN = "http://localhost:5173";
// The broad workflow suite does not enroll every fixture. The hardening suite below
// separately exercises the default mandatory MFA roles through the real API.
process.env.REQUIRE_MFA_ROLES = "";
process.env.AUTH_ENCRYPTION_KEY = "11".repeat(32);
process.env.BACKUP_ENCRYPTION_KEY = "22".repeat(32);
const { initializeDatabase } = await import("../db/schema");
const { database, closeDatabase, transaction, mongo } = await import("../db");
const { ensureCollegeCatalog } = await import("../server/college-catalog");
const { provisionPrincipal } = await import("../server/bootstrap");
const { hashPassword, verifyPassword } = await import("../lib/passwords");
const { dispatchRequest } = await import("../server/api");
const db = database();
let checks = 0;
function check(condition: unknown, label: string) {
  assert.ok(condition, label);
  checks++;
  console.log("PASS " + label);
}
try {
  await initializeDatabase();
  await ensureCollegeCatalog();
  const { ensureStaffOffices } = await import("../server/staff-offices");
  await ensureStaffOffices();
  const { verifyStudentPasswordFormat } =
    await import("./helpers/student-credentials");
  verifyStudentPasswordFormat(check);
  const catalogueCount = await db.count("records");
  await initializeDatabase();
  await ensureCollegeCatalog();
  check(
    (await db.count("records")) === catalogueCount,
    "Database setup is idempotent",
  );
  check(
    (await db.count("users")) === 0,
    "No demo users or default passwords are seeded",
  );
  check(
    await provisionPrincipal({
      name: "Test Principal",
      email: "principal@example.test",
      passwordHash: await hashPassword("Test-Principal-Secret-2026"),
    }),
    "Owner CLI provisions the first Principal",
  );
  check(
    !(await provisionPrincipal({
      name: "Replacement",
      email: "replace@example.test",
      passwordHash: await hashPassword("Different-Test-Secret"),
    })),
    "Principal bootstrap cannot replace an existing administrator",
  );
  const base = "http://localhost:5173";
  const testFetch = (url: string, init?: RequestInit) =>
    dispatchRequest(new Request(url, init));
  async function api(
    path: string,
    cookie = "",
    body?: any,
    extra: Record<string, string> = {},
    method?: string,
  ) {
    const response = await testFetch(base + path, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        Origin: process.env.APP_ORIGIN!,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...extra,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status,
      data: (await response.json()) as any,
      cookie: response.headers.get("set-cookie")?.split(";")[0] || "",
      headers: response.headers,
    };
  }
  async function login(role: string, email: string, password: string) {
    return api("/api/auth", "", { action: "login", role, email, password });
  }
  check(
    (await api("/api/school")).status === 401,
    "Anonymous dashboard access is denied",
  );
  for (const action of ["register", "setup"])
    check(
      (await api("/api/auth", "", { action })).status === 403,
      "Public " + action + " is disabled",
    );
  check(
    (await api("/api/auth", "", { action: "login", email: { $ne: "" } }))
      .status === 400,
    "MongoDB operator injection is rejected",
  );
  check(
    (
      await api(
        "/api/auth",
        "",
        { action: "logout" },
        { Origin: "https://other.example" },
      )
    ).status === 403,
    "Cross-origin mutations are rejected",
  );
  const principalLogin = await login(
    "principal",
    "principal@example.test",
    "Test-Principal-Secret-2026",
  );
  check(
    principalLogin.status === 200 && !!principalLogin.cookie,
    "Principal login returns an opaque session cookie",
  );
  check(
    principalLogin.headers.get("set-cookie")?.includes("HttpOnly"),
    "Session cookie is HttpOnly",
  );
  const principal = principalLogin.cookie;
  const accounts = await api("/api/accounts", principal);
  check(
    accounts.data.departments.filter((d: any) => d.type === "Academic")
      .length === 19,
    "Principal sees all 19 academic departments",
  );
  check(
    accounts.data.departments.some((d: any) => d.name === "Bengali") &&
      accounts.data.departments.some((d: any) => d.code === "BCA"),
    "Bengali and BCA appear in staff assignment choices",
  );
  check(
    !JSON.stringify(accounts.data).includes("password_hash"),
    "Account views never expose password hashes",
  );
  const bca = accounts.data.departments.find((d: any) => d.code === "BCA");
  const bengali = accounts.data.departments.find(
    (d: any) => d.name === "Bengali",
  );
  check(
    bca.classes.length === 6 && bengali.classes.length === 8,
    "Department catalogue uses college semesters",
  );
  const staff: Record<
    string,
    { id: string; cookie: string; password: string }
  > = {};
  for (const role of [
    "clerk",
    "teacher",
    "hod",
    "accountant",
    "librarian",
    "exam_officer",
  ]) {
    const password = `Test-${role}-Secret-2026`,
      email = `${role}@example.test`;
    const staffPhoto = await uploadStaff(testFetch, principal);
    assert.equal(staffPhoto.status, 201, JSON.stringify(staffPhoto.data));
    const created = await api("/api/accounts", principal, {
      action: "create",
      name: "Test " + role,
      role,
      email,
      password,
      confirmPassword: password,
      phone: "9876543210",
      profile: staffProfile(staffPhoto.data.file.id),
      departmentId: ["teacher", "hod"].includes(role)
        ? bca.id
        : "college-office-administration",
    });
    check(created.status === 201, role + " account created by Principal");
    check(
      (await login(role, email, password)).status === 403,
      role + " cannot sign in before Principal approval",
    );
    const reviewed = await api("/api/accounts", principal, {
      action: "review",
      id: created.data.id,
      role,
      status: "approved",
      departmentId: ["teacher", "hod"].includes(role)
        ? bca.id
        : "college-office-administration",
      profileVerified: true,
      profileRevision: 1,
      joiningDate: new Date().toISOString().slice(0, 10),
      assignedClasses: [bca.classes[0]],
      assignedSubjects: bca.subjects,
      note: "Verified",
    });
    check(reviewed.status === 200, role + " approved with appropriate access");
    const signed = await login(role, email, password);
    check(signed.status === 200, role + " can sign in after approval");
    const personalPassword = `Personal-${role}-Secret-2026`;
    const changed = await api("/api/auth", signed.cookie, {
      action: "password",
      currentPassword: password,
      newPassword: personalPassword,
    });
    check(
      changed.status === 200,
      role + " chooses a personal password on first sign-in",
    );
    staff[role] = {
      id: created.data.id,
      cookie: changed.cookie,
      password: personalPassword,
    };
  }
  check(
    (await api("/api/accounts", staff.teacher.cookie)).status === 403,
    "Teachers cannot access Principal account administration",
  );
  check(
    (
      await api("/api/accounts", staff.clerk.cookie, {
        action: "create",
        role: "principal",
      })
    ).status === 403,
    "Office cannot create Principal accounts",
  );
  async function upload(cookie: string) {
    const form = new FormData();
    form.append("kind", "photo");
    form.append(
      "file",
      new Blob([photoBytes], { type: "image/png" }),
      "student.png",
    );
    const r = await testFetch(base + "/api/student-files", {
      method: "POST",
      headers: { Cookie: cookie, Origin: process.env.APP_ORIGIN! },
      body: form,
    });
    return { status: r.status, data: (await r.json()) as any };
  }
  check(
    (await upload(staff.teacher.cookie)).status === 403,
    "Faculty cannot upload private admission documents",
  );
  async function admit(n: number, batch: string) {
    const uploaded = await upload(staff.clerk.cookie);
    check(
      uploaded.status === 201,
      "Office uploads student " + n + " photo privately",
    );
    const data = {
      name: "Student " + n,
      className: batch,
      roll: "RC-TEST-" + n,
      guardian: "Guardian " + n,
      phone: "9876543210",
      email: n === 1 ? " Student1@Gmail.com " : `student${n}@example.test`,
      totalFee: 1000,
      profile: admissionProfile(uploaded.data.file.id),
    };
    const admitted = await api("/api/school", staff.clerk.cookie, {
      action: "student",
      data,
      loginId: "client-chosen-id",
      password: "Client-Chosen-Password",
    });
    check(
      admitted.status === 200 &&
        admitted.data.credentials.status === "approved",
      "Office admission activates student " + n + " immediately",
    );
    const credentials = admitted.data.credentials;
    check(
      credentials.loginId === data.email.trim().toLowerCase() &&
        /^[A-Z][A-Za-z0-9]{15}$/.test(credentials.password),
      "Student " +
        n +
        " receives their email and a random sixteen-character temporary password",
    );
    const signed = await login(
      "student",
      credentials.loginId,
      credentials.password,
    );
    check(
      signed.status === 200,
      "Issued student " + n + " credentials work without Principal approval",
    );
    check(
      (await api("/api/school", signed.cookie)).status === 403,
      "Temporary student password cannot access college records before change",
    );
    const personalPassword = credentials.password + "aA1!";
    const changed = await api("/api/auth", signed.cookie, {
      action: "password",
      currentPassword: credentials.password,
      newPassword: personalPassword,
    });
    check(
      changed.status === 200,
      "Student chooses a personal password without Principal approval",
    );
    credentials.password = personalPassword;
    const student = await db.first("students", { roll: data.roll });
    return {
      ...student,
      form: data,
      credentials,
      cookie: changed.cookie,
      photoId: uploaded.data.file.id,
    };
  }
  const s1 = await admit(1, bca.classes[0]),
    s2 = await admit(2, bengali.classes[0]),
    s3 = await admit(3, bca.classes[0]);
  check(
    s1.credentials.loginId !== s2.credentials.loginId &&
      s1.credentials.password !== s2.credentials.password,
    "Students receive distinct credentials",
  );
  const account1 = await db.first("users", { student_id: s1.id });
  check(
    account1.login_id === "student1@gmail.com" &&
      account1.password_hash !== s1.credentials.password &&
      (await verifyPassword(s1.credentials.password, account1.password_hash)),
    "Student email login IDs are normalized and passwords are stored only as hashes",
  );
  check(
    (await login("student", " STUDENT1@GMAIL.COM ", s1.credentials.password))
      .status === 200,
    "Student email login is case-insensitive and trims surrounding spaces",
  );
  check(
    (await api("/api/school", principal, { action: "student", data: s1.form }))
      .status === 403,
    "Principal cannot bypass the Office admission process",
  );
  check(
    (
      await api("/api/school", staff.clerk.cookie, {
        action: "student",
        data: s1.form,
      })
    ).status >= 400,
    "Duplicate admission is rejected",
  );
  check(
    (await db.count("students")) === 3,
    "Rejected admission leaves no partial student record",
  );
  const unusedPhoto = await upload(staff.clerk.cookie);
  const beforeDuplicateUsers = await db.count("users");
  const duplicateMail = await api("/api/school", staff.clerk.cookie, {
    action: "student",
    data: {
      ...s1.form,
      roll: "RC-DUPLICATE-MAIL",
      email: " STUDENT1@GMAIL.COM ",
      profile: admissionProfile(unusedPhoto.data.file.id),
    },
  });
  check(
    duplicateMail.status === 400 &&
      duplicateMail.data.error === "That email is already in use." &&
      (await db.count("users")) === beforeDuplicateUsers &&
      (await db.count("students")) === 3,
    "Duplicate email admission cannot create a second student or partial account",
  );
  const original3 = await db.first("users", { student_id: s3.id });
  const editedForm = {
    ...s3.form,
    name: "Renamed Student",
    email: " CHANGED.STUDENT@GMAIL.COM ",
    status: "Active",
    profile: {
      ...s3.form.profile,
      details: { ...s3.form.profile.details, dob: "2006-05-13" },
    },
  };
  const edited = await api("/api/school", principal, {
    action: "student",
    id: s3.id,
    data: editedForm,
  });
  const updated3 = await db.first("users", { student_id: s3.id });
  check(
    edited.status === 200 &&
      updated3.login_id === "changed.student@gmail.com" &&
      updated3.email === updated3.login_id &&
      updated3.password_hash === original3.password_hash &&
      !edited.data.credentials,
    "Student email edits update the login ID while name and birth-date edits preserve the password",
  );
  check(
    (await login("student", updated3.email, s3.credentials.password)).status ===
      200 &&
      (await login("student", s3.credentials.loginId, s3.credentials.password))
        .status === 401 &&
      (await api("/api/school", s3.cookie)).data.students[0].login_id ===
        updated3.email,
    "The updated email signs in and appears in the student profile; the old email stops working",
  );
  const legacyId = "RC-STU-" + "A".repeat(32);
  await transaction(() =>
    db.update("users", { student_id: s3.id }, { login_id: legacyId }),
  );
  const restored = await api("/api/school", principal, {
    action: "student",
    id: s3.id,
    data: { ...s3.form, status: "Active" },
  });
  check(
    restored.status === 200 &&
      (await db.first("users", { student_id: s3.id })).login_id === legacyId &&
      (await login("student", legacyId.toLowerCase(), s3.credentials.password))
        .status === 200 &&
      (await login("student", s3.form.email, s3.credentials.password))
        .status === 200,
    "Previously issued Student Login IDs and passwords remain valid after an email edit",
  );
  await transaction(() =>
    db.update("users", { student_id: s3.id }, { login_id: s3.form.email }),
  );
  const own = await api("/api/school", s1.cookie);
  check(
    own.data.students[0].login_id === s1.credentials.loginId &&
      !JSON.stringify(own.data).includes(s1.credentials.password),
    "Student data exposes the email login ID without exposing the generated password",
  );
  check(
    own.data.students.length === 1 && own.data.students[0].id === s1.id,
    "Student sees only their own personal record",
  );
  check(
    own.data.classOptions.length === 1 &&
      own.data.classOptions[0] === bca.classes[0],
    "Student sees only their admitted semester",
  );
  check(
    own.data.departments.length === 1 && own.data.departments[0].id === bca.id,
    "Student sees only their own department",
  );
  check(
    !JSON.stringify(own.data).includes("student2@example.test") &&
      !JSON.stringify(own.data).includes("student3@example.test"),
    "No other student's private data reaches the browser",
  );
  const faculty = await api("/api/school", staff.teacher.cookie);
  const accountantStudents = (await api("/api/school", staff.accountant.cookie))
    .data.students;
  check(
    accountantStudents.every(
      (student: any) => !student.email && !student.login_id,
    ) && !JSON.stringify(accountantStudents).includes(s1.credentials.loginId),
    "Email-based login IDs do not expose student contact emails to accounting roles",
  );
  check(
    faculty.data.students.length === 2 &&
      faculty.data.students.every(
        (s: any) => s.class_name === bca.classes[0] && !s.profile,
      ),
    "Teacher data is limited to assigned batches with private profiles removed",
  );
  const hod = await api("/api/school", staff.hod.cookie);
  check(
    hod.data.departments.length === 1 && hod.data.departments[0].id === bca.id,
    "HOD sees only their own academic department",
  );
  check(
    (
      await api("/api/school", staff.teacher.cookie, {
        action: "attendance",
        date: "2026-10-09",
        entries: [{ studentId: s2.id, status: "Present" }],
      })
    ).status === 403,
    "Teacher cannot mark another department's attendance",
  );
  check(
    (
      await api("/api/school", staff.teacher.cookie, {
        action: "attendance",
        date: "2026-10-09",
        entries: [{ studentId: s1.id, status: "Present" }],
      })
    ).status === 200,
    "Teacher can mark assigned student attendance",
  );
  const privatePhoto = await testFetch(
    base + "/api/student-files?id=" + s1.photoId,
    { headers: { Cookie: s1.cookie } },
  );
  check(
    privatePhoto.status === 200 &&
      Buffer.from(await privatePhoto.arrayBuffer()).equals(photoBytes),
    "Own photograph round-trips through private MongoDB storage",
  );
  check(
    (
      await testFetch(base + "/api/student-files?id=" + s1.photoId, {
        headers: { Cookie: s2.cookie },
      })
    ).status === 403,
    "Another student's photograph is inaccessible",
  );
  check(
    (
      await testFetch(base + "/api/student-files?id=" + s1.photoId, {
        headers: { Cookie: staff.teacher.cookie },
      })
    ).status === 403,
    "Teacher cannot download private admission files",
  );
  const staged = await upload(staff.clerk.cookie);
  check(
    (
      await api(
        "/api/student-files",
        staff.clerk.cookie,
        { id: staged.data.file.id },
        {},
        "DELETE",
      )
    ).status === 200,
    "Office can discard unattached uploads",
  );
  check(
    !(await db.first("student_file_data", { id: staged.data.file.id })),
    "Discard removes private bytes with metadata",
  );
  const payments = await Promise.all(
    [1, 2].map(() =>
      api("/api/school", staff.accountant.cookie, {
        action: "collect",
        requestId: crypto.randomUUID(),
        studentId: s1.id,
        amount: 700,
        method: "Cash",
        date: "2026-10-09",
      }),
    ),
  );
  check(
    payments.filter((r) => r.status === 200).length === 1,
    "Concurrent fee collection cannot exceed outstanding balance",
  );
  check(
    (await db.sum("payments", "amount", { student_id: s1.id, voided: 0 })) ===
      70000,
    "Fees remain integer paise",
  );
  const receipt = payments.find((r) => r.status === 200)!;
  check(
    (
      await api("/api/school", staff.accountant.cookie, {
        action: "void-payment",
        id: receipt.data.id,
        reason: "Test",
      })
    ).status === 403,
    "Accountant cannot void a payment",
  );
  check(
    (
      await api("/api/school", principal, {
        action: "void-payment",
        id: receipt.data.id,
        reason: "Duplicate receipt",
      })
    ).status === 200,
    "Principal can void while retaining the original receipt",
  );
  check(
    (await db.count("payments", { student_id: s1.id })) === 1,
    "Voiding preserves payment history",
  );
  async function record(kind: string, data: any, cookie = principal) {
    const before = new Set(
      (await db.find("records", { kind })).map((r) => r.id),
    );
    const result = await api("/api/school", cookie, {
      action: "record",
      kind,
      data,
    });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    return (await db.find("records", { kind })).find((r) => !before.has(r.id));
  }
  const { verifyCampusWorkflows } = await import("./helpers/campus-workflow");
  await verifyCampusWorkflows({
    api,
    check,
    principal,
    staff,
    bca,
    bengali,
    s1,
    s2,
    s3,
  });
  const { verifyStaffAttendance } =
    await import("./helpers/staff-attendance-workflow");
  await verifyStaffAttendance({
    api,
    check,
    principal,
    staff,
    student: s1.cookie,
    bengali,
  });
  const timetableData = {
    className: bca.classes[0],
    subject: bca.subjects[0],
    teacherId: staff.teacher.id,
    day: "Monday",
    start: "09:00",
    end: "10:00",
    room: "Lab 1",
  };
  await record("timetable", timetableData);
  check(
    (
      await api("/api/school", principal, {
        action: "record",
        kind: "timetable",
        data: { ...timetableData, start: "09:30", end: "10:30" },
      })
    ).status === 400,
    "Overlapping timetable entries are blocked",
  );
  check(
    (
      await api("/api/school", principal, {
        action: "record",
        kind: "timetable",
        data: {
          ...timetableData,
          className: bengali.classes[0],
          subject: bengali.subjects[0],
          start: "11:00",
          end: "12:00",
        },
      })
    ).status === 400,
    "Timetable faculty must belong to the assigned department and subject",
  );
  const exam = await record(
    "exams",
    {
      name: "Test assessment",
      className: bca.classes[0],
      subject: bca.subjects[0],
      date: "2026-10-09",
      maxMarks: 100,
    },
    staff.exam_officer.cookie,
  );
  const mark = await record(
    "marks",
    { studentId: s1.id, examId: exam.id, marks: 80, remark: "Checked" },
    staff.teacher.cookie,
  );
  check(
    (
      await api("/api/school", staff.teacher.cookie, {
        action: "record",
        kind: "marks",
        data: { studentId: s2.id, examId: exam.id, marks: 90 },
      })
    ).status === 403,
    "Faculty cannot enter results for another department",
  );
  check(
    (
      await api("/api/school", principal, {
        action: "record",
        kind: "marks",
        data: { studentId: s1.id, examId: exam.id, marks: 70 },
      })
    ).status === 400,
    "An assessment has only one result per student",
  );
  check(
    (
      await api("/api/school", principal, {
        action: "delete-record",
        kind: "exams",
        id: exam.id,
      })
    ).status === 400,
    "An exam with recorded results cannot be deleted",
  );
  const resultsView = await api("/api/school", s1.cookie);
  check(
    resultsView.data.records.some((r: any) => r.id === mark.id),
    "Student sees their own current-semester exam result",
  );
  const otherResults = await api("/api/school", s3.cookie);
  check(
    !otherResults.data.records.some((r: any) => r.id === mark.id),
    "Same-batch students cannot see each other's marks",
  );
  const scholarship = await record("scholarships", {
    title: "Test scholarship",
    eligibility: "Enrolled students",
    amount: 1000,
    deadline: "2099-12-31",
    status: "Open",
  });
  const requestBody = {
    action: "request",
    type: "Scholarship",
    title: "Application",
    details: "Please consider my application",
    referenceId: scholarship.id,
  };
  check(
    (await api("/api/college", s2.cookie, requestBody)).status === 200,
    "Student can apply to an open scholarship",
  );
  check(
    (await api("/api/college", s2.cookie, requestBody)).status === 400,
    "Duplicate opportunity applications are blocked",
  );
  check(
    (await api("/api/college", s3.cookie)).data.requests.length === 0,
    "Student cannot see another student's service requests",
  );
  const assignment = await record(
    "assignments",
    {
      title: "Test coursework",
      className: bca.classes[0],
      subject: bca.subjects[0],
      dueDate: "2099-12-31",
      maxScore: 100,
      instructions: "Explain arrays",
    },
    staff.teacher.cookie,
  );
  check(
    (
      await api("/api/college", s2.cookie, {
        action: "submit-assignment",
        assignmentId: assignment.id,
        answer: "Wrong batch",
      })
    ).status === 403,
    "Students cannot submit another department's coursework",
  );
  check(
    (
      await api("/api/college", s1.cookie, {
        action: "submit-assignment",
        assignmentId: assignment.id,
        answer: "An array stores indexed values.",
      })
    ).status === 200,
    "Student submits own semester coursework",
  );
  const submission = await db.first("submissions", {
    assignment_id: assignment.id,
  });
  check(
    (
      await api("/api/college", staff.teacher.cookie, {
        action: "grade",
        id: submission.id,
        score: 80,
        feedback: "Good",
      })
    ).status === 200,
    "Assigned teacher grades coursework",
  );
  check(
    (
      await api("/api/college", s1.cookie, {
        action: "submit-assignment",
        assignmentId: assignment.id,
        answer: "Replacement",
      })
    ).status === 409,
    "Graded coursework cannot be overwritten",
  );
  const book = await record("books", {
    title: "Test book",
    author: "Test Author",
    isbn: "TEST-BOOK-1",
    copies: 1,
    shelf: "Shelf 1",
  });
  const account2 = await db.first("users", { student_id: s2.id });
  const loans = await Promise.all(
    [account1.id, account2.id].map((borrowerId) =>
      api("/api/college", staff.librarian.cookie, {
        action: "issue-book",
        bookId: book.id,
        borrowerId,
        dueDate: "2099-12-31",
      }),
    ),
  );
  check(
    loans.filter((r) => r.status === 200).length === 1,
    "Library cannot issue more copies than available",
  );
  const loan = await db.first("book_loans", { book_id: book.id });
  check(
    (
      await api("/api/college", staff.librarian.cookie, {
        action: "return-book",
        id: loan.id,
      })
    ).status === 200,
    "Librarian records returns",
  );
  check(
    (
      await api("/api/school", principal, {
        action: "delete-record",
        kind: "books",
        id: book.id,
      })
    ).status === 400,
    "Books with circulation history cannot be deleted",
  );
  const hostel = await record("hostel", {
    name: "Test hostel",
    building: "Block A",
    capacity: 1,
    status: "Available",
  });
  const places = await Promise.all(
    [s1.id, s2.id].map((studentId) =>
      api("/api/college", staff.clerk.cookie, {
        action: "allocate",
        kind: "hostel",
        resourceId: hostel.id,
        studentId,
        startDate: "2026-10-09",
      }),
    ),
  );
  check(
    places.filter((r) => r.status === 200).length === 1,
    "Campus allocation cannot exceed capacity",
  );
  // Ensure the leaving student owns the active place so release is verified.
  const place = await db.first("allocations", {
    resource_id: hostel.id,
    released_at: null,
  });
  if (place.student_id !== s1.id) {
    await api("/api/college", staff.clerk.cookie, {
      action: "release-allocation",
      id: place.id,
    });
    await api("/api/college", staff.clerk.cookie, {
      action: "allocate",
      kind: "hostel",
      resourceId: hostel.id,
      studentId: s1.id,
      startDate: "2026-10-09",
    });
  }
  const leaving = await api("/api/college", s1.cookie, {
    action: "request",
    type: "College leaving",
    details: "Moving to another college",
    fromDate: "2026-10-09",
  });
  check(
    leaving.status === 200,
    "Student submits their own leaving application",
  );
  check(
    (
      await api("/api/college", s1.cookie, {
        action: "request",
        type: "College leaving",
        details: "Duplicate",
        fromDate: "2026-10-09",
      })
    ).status === 409,
    "Only one active leaving application is allowed",
  );
  check(
    (
      await api("/api/college", principal, {
        action: "review-request",
        id: leaving.data.id,
        currentStatus: "Submitted",
        status: "Fulfilled",
        response: "Remove",
        confirmRemoval: true,
      })
    ).status === 403,
    "Principal cannot remove before Office verification",
  );
  check(
    (
      await api("/api/college", staff.clerk.cookie, {
        action: "review-request",
        id: leaving.data.id,
        currentStatus: "Submitted",
        status: "In review",
        response: "Receipt OFF-001 verified",
      })
    ).status === 200,
    "Office verifies received leaving application",
  );
  check(
    (
      await api("/api/college", staff.clerk.cookie, {
        action: "review-request",
        id: leaving.data.id,
        currentStatus: "In review",
        status: "Fulfilled",
        response: "Remove",
        confirmRemoval: true,
      })
    ).status === 403,
    "Office cannot remove a student",
  );
  check(
    (
      await api("/api/college", principal, {
        action: "review-request",
        id: leaving.data.id,
        currentStatus: "In review",
        status: "Fulfilled",
        response: "Transfer TC-001",
        confirmRemoval: true,
      })
    ).status === 200,
    "Principal completes verified leaving application",
  );
  check(
    (await db.first("students", { id: s1.id })).status === "Left college",
    "Leaving archives enrolment without deleting the student",
  );
  check(
    (await db.count("sessions", { user_id: account1.id })) === 0,
    "Leaving revokes every student session",
  );
  check(
    (await db.count("allocations", {
      student_id: s1.id,
      released_at: null,
    })) === 0,
    "Leaving releases campus allocations",
  );
  check(
    (await api("/api/school", s1.cookie)).status === 401,
    "Removed student's old session no longer works",
  );
  check(
    (await login("student", s1.credentials.loginId, s1.credentials.password))
      .status === 403,
    "Removed student cannot sign in again",
  );
  check(
    (
      await api("/api/accounts", principal, {
        action: "review",
        id: account1.id,
        role: "student",
        status: "approved",
        studentId: s1.id,
      })
    ).status === 403,
    "Account review cannot reactivate a departed student",
  );
  check(
    (
      await api("/api/school", principal, {
        action: "student",
        id: s1.id,
        data: { ...s1.form, status: "Active" },
      })
    ).status === 403,
    "Stale profile edit cannot reactivate a departed student",
  );
  check(
    (await db.count("payments", { student_id: s1.id })) === 1 &&
      !!(await db.first("student_file_data", { id: s1.photoId })),
    "Leaving preserves finance history and uploaded documents",
  );
  check(
    (await api("/api/school", s2.cookie)).status === 200,
    "Another student's portal remains active",
  );
  const withdrawn = await api("/api/college", s2.cookie, {
    action: "request",
    type: "College leaving",
    details: "Considering transfer",
    fromDate: "2026-10-09",
  });
  check(
    (
      await api("/api/college", s2.cookie, {
        action: "withdraw-request",
        id: withdrawn.data.id,
        currentStatus: "Submitted",
      })
    ).status === 200,
    "Student can withdraw an unfinished leaving request",
  );
  check(
    (
      await api("/api/college", principal, {
        action: "review-request",
        id: withdrawn.data.id,
        currentStatus: "In review",
        status: "Fulfilled",
        response: "Stale decision",
        confirmRemoval: true,
      })
    ).status >= 400,
    "A withdrawn or stale application cannot close enrolment",
  );
  check(
    (await db.first("students", { id: s2.id })).status === "Active",
    "Withdrawn leaving request preserves active enrolment",
  );
  check(
    (
      await api("/api/school", principal, {
        action: "promote",
        ids: [s2.id],
        fromClassName: bengali.classes[0],
        className: bengali.classes[1],
      })
    ).status === 200,
    "Principal can transfer a student to the next active semester",
  );
  const promoted = await api("/api/school", s2.cookie);
  check(
    promoted.data.classOptions.length === 1 &&
      promoted.data.classOptions[0] === bengali.classes[1],
    "Student portal follows the new admitted semester after progression",
  );
  const change = await api("/api/auth", staff.accountant.cookie, {
    action: "password",
    currentPassword: staff.accountant.password,
    newPassword: "Changed-Test-Accountant-Secret",
  });
  check(
    change.status === 200 &&
      (await api("/api/school", staff.accountant.cookie)).status === 401,
    "Password changes revoke old sessions",
  );
  for (let n = 0; n < 8; n++)
    await login("principal", "nonexistent@example.test", "Incorrect-Password");
  check(
    (await login("principal", "nonexistent@example.test", "Incorrect-Password"))
      .status === 429,
    "Failed logins are rate limited",
  );
  check(
    (
      await api("/api/accounts", principal, {
        action: "review",
        id: staff.teacher.id,
        role: "teacher",
        status: "suspended",
        note: "Access revoked",
        departmentId: bca.id,
      })
    ).status === 200,
    "Principal suspends staff access",
  );
  check(
    (await api("/api/school", staff.teacher.cookie)).status === 401,
    "Staff suspension revokes their existing session",
  );
  const { verifyHardening } = await import("./helpers/hardening-workflow");
  await verifyHardening(check);
  const { verifyStaffRegistration } =
    await import("./helpers/staff-registration-workflow");
  await verifyStaffRegistration(check);
  const { verifyAdminRecovery } = await import("./helpers/admin-recovery");
  await verifyAdminRecovery(check);
  const { verifyImport } = await import("./helpers/import-workflow");
  await verifyImport(check);
  console.log(
    `\n${checks} ${simulated ? "API logic" : "MongoDB integration"} checks passed.`,
  );
} finally {
  await closeDatabase();
  await replica?.stop();
}
