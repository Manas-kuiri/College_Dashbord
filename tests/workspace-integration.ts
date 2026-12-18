import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { installMemoryMongo } from "./helpers/memory-mongo";
installMemoryMongo();
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/test-double";
process.env.MONGODB_DB =
  "workspace_test_" + crypto.randomUUID().replaceAll("-", "");
process.env.APP_ORIGIN = "http://localhost:5173";
process.env.REQUIRE_MFA_ROLES = "";
process.env.AUTH_ENCRYPTION_KEY = "11".repeat(32);
const { database, transaction, closeDatabase } = await import("../db");
const { initializeDatabase } = await import("../db/schema");
const { ensureCollegeCatalog } = await import("../server/college-catalog");
const { ensureWorkspaceUpgrade } = await import("../server/work/upgrade");
const { dispatchRequest } = await import("../server/api");
const { sha } = await import("../lib/passwords");
const { photoBytes, admissionProfile } =
  await import("./admission-fixtures.mjs");
const { staffProfile } = await import("./staff-fixtures.mjs");
const { workModules } = await import("../lib/workspace");
const watchdog = setTimeout(() => {
  console.error("Workspace test timed out; incomplete results are a failure.");
  process.exit(1);
}, 45000);
const db = database();
let checks = 0;
const check = (value: unknown, label: string) => {
  assert.ok(value, label);
  checks++;
  console.log("PASS " + label);
};
const today = new Date().toLocaleDateString("en-CA", {
  timeZone: "Asia/Kolkata",
});
const future = (days: number) =>
  new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
const cookies: Record<string, string> = {};
async function api(
  role: string,
  module: string,
  action?: string,
  body: any = {},
) {
  const r = await dispatchRequest(
    new Request(
      process.env.APP_ORIGIN +
        "/api/work" +
        (action ? "" : "?module=" + module),
      {
        method: action ? "POST" : "GET",
        headers: {
          cookie: cookies[role] || "",
          Origin: process.env.APP_ORIGIN!,
          ...(action ? { "Content-Type": "application/json" } : {}),
        },
        ...(action
          ? { body: JSON.stringify({ ...body, module, action }) }
          : {}),
      },
    ),
  );
  return { status: r.status, data: (await r.json()) as any };
}
async function ok(role: string, module: string, action: string, b: any = {}) {
  const r = await api(role, module, action, b);
  assert.equal(r.status, 200, `${action}: ${JSON.stringify(r.data)}`);
  checks++;
  return r.data;
}
try {
  await initializeDatabase();
  await ensureCollegeCatalog();
  const ds = await db.find("departments", { type: "Academic", active: 1 });
  const d = ds[0],
    other = ds[1],
    batch = JSON.parse(d.classes)[0],
    subject = JSON.parse(d.subjects)[0],
    otherBatch = JSON.parse(other.classes)[0];
  const roles = [
    "principal",
    "admin",
    "hod",
    "teacher",
    "clerk",
    "accountant",
    "librarian",
    "exam_officer",
    "student",
  ];
  await transaction(async () => {
    for (const role of [...roles, "student2", "foreign"]) {
      const realRole = role.startsWith("student")
          ? "student"
          : role === "foreign"
            ? "teacher"
            : role,
        id = role;
      await db.insert("users", {
        id,
        name: role === "student2" ? "Private second student" : role,
        email: role + "@example.test",
        role: realRole,
        status: "approved",
        password_hash: "test-only",
        student_id: realRole === "student" ? id : null,
        department_id:
          role === "foreign"
            ? other.id
            : ["hod", "teacher"].includes(role)
              ? d.id
              : null,
        assigned_classes: JSON.stringify([
          role === "foreign" ? otherBatch : batch,
        ]),
        assigned_subjects: JSON.stringify([
          role === "foreign" ? JSON.parse(other.subjects)[0] : subject,
        ]),
        created_at: new Date().toISOString(),
      });
      const token = "test-" + crypto.randomUUID();
      cookies[role] = "school_session=" + token;
      await db.insert("sessions", {
        token_hash: await sha(token),
        user_id: id,
        expires_at: Date.now() + 86400000,
      });
    }
    for (const [id, name] of [
      ["student", "First student"],
      ["student2", "Private second student"],
    ])
      await db.insert("students", {
        id,
        name,
        class_name: batch,
        roll: "ROLL-" + id,
        email: id + "@example.test",
        phone: "9876543210",
        guardian: "Guardian",
        total_fee: 0,
        status: "Active",
        profile: JSON.stringify({}),
        created_at: new Date().toISOString(),
      });
  });
  await ensureWorkspaceUpgrade();
  await ensureWorkspaceUpgrade();
  check(
    (await db.count("work_items", { kind: "enrollment" })) === 2,
    "Upgrade is idempotent and snapshots only known current enrolment",
  );
  check(
    (await api("anonymous", "tasks")).status === 401,
    "New workspaces require login",
  );
  for (const [module, def] of Object.entries(workModules))
    for (const role of roles) {
      const r = await api(role, module);
      check(
        r.status === (def.roles.includes(role as any) ? 200 : 403),
        `${role} workspace permissions: ${module}`,
      );
    }
  let lesson = await ok("teacher", "lesson-attendance", "create-lesson", {
    className: batch,
    subject,
    date: today,
    start: "09:00",
    end: "10:00",
    lessonType: "Lecture",
  });
  check(
    (
      await api("foreign", "lesson-attendance", "mark-lesson", {
        id: lesson.id,
        version: 1,
        marks: [],
      })
    ).status === 403,
    "Other departments cannot mark a class",
  );
  check(
    (
      await api("teacher", "lesson-attendance", "mark-lesson", {
        id: lesson.id,
        version: 1,
        marks: [{ studentId: "student", status: "Present" }],
      })
    ).status === 400,
    "Partial attendance roster rejected",
  );
  check(
    (await db.count("work_items", { kind: "lesson-mark" })) === 0,
    "Failed attendance commit leaves no partial marks",
  );
  lesson = await ok("teacher", "lesson-attendance", "mark-lesson", {
    id: lesson.id,
    version: 1,
    marks: [
      { studentId: "student", status: "Present" },
      { studentId: "student2", status: "Absent" },
    ],
  });
  let studentData = (await api("student", "lesson-attendance")).data;
  check(
    studentData.items[0].marks.length === 1 &&
      !JSON.stringify(studentData).includes("Private second student"),
    "Student attendance never exposes peers or the class roster",
  );
  check(
    studentData.summary[0].percentage === 100,
    "Attendance percentage uses published own marks",
  );
  const mark = studentData.items[0].marks[0];
  const correction = await ok(
    "student",
    "lesson-attendance",
    "request-attendance-correction",
    { id: mark.id, status: "Late", reason: "Arrival time correction" },
  );
  check(
    (
      await api(
        "student2",
        "lesson-attendance",
        "request-attendance-correction",
        { id: mark.id, status: "Present", reason: "invalid" },
      )
    ).status === 403,
    "Another student's correction is denied",
  );
  await ok("hod", "lesson-attendance", "review-attendance-correction", {
    id: correction.id,
    version: 1,
    status: "Approved",
    reason: "Register checked",
  });
  check(
    (await api("student", "lesson-attendance")).data.items[0].marks[0]
      .status === "Late",
    "Reviewed correction changes the original mark",
  );
  check(
    (
      await api("teacher", "lesson-attendance", "mark-lesson", {
        id: lesson.id,
        version: 2,
        marks: [],
      })
    ).status === 409,
    "Published attendance cannot be silently overwritten",
  );
  check(
    (
      await api("teacher", "lesson-attendance", "create-lesson", {
        className: batch,
        subject,
        date: future(1),
        start: "11:00",
        end: "12:00",
        lessonType: "Lecture",
      })
    ).status === 400,
    "Future attendance rejected",
  );
  const policy = await ok("principal", "examinations", "save-exam-policy", {
    title: "Test approved rules",
    reference: "College policy fixture",
    passPercent: 40,
    attendancePercent: 75,
    bands: "A:80:10\nB:40:6\nF:0:0",
  });
  let exam = await ok("exam_officer", "examinations", "create-assessment", {
    className: batch,
    subject,
    title: "Semester assessment",
    date: future(10),
    deadline: future(5),
    maxScore: 100,
    credits: 4,
    policyId: policy.id,
  });
  let app = await ok("student", "examinations", "apply-exam", { id: exam.id });
  let app2 = await ok("student2", "examinations", "apply-exam", {
    id: exam.id,
  });
  app = await ok("exam_officer", "examinations", "review-exam-application", {
    id: app.id,
    version: 1,
    status: "Approved",
    room: "R1",
    seat: "1",
    reason: "Eligibility checked",
  });
  check(
    (
      await api("exam_officer", "examinations", "review-exam-application", {
        id: app2.id,
        version: 1,
        status: "Approved",
        room: "R1",
        seat: "1",
        reason: "Checked",
      })
    ).status === 409,
    "Duplicate examination seat rejected",
  );
  app2 = await ok("exam_officer", "examinations", "review-exam-application", {
    id: app2.id,
    version: 1,
    status: "Approved",
    room: "R1",
    seat: "2",
    reason: "Attendance exception authorized",
  });
  await ok("teacher", "examinations", "enter-exam-marks", {
    id: exam.id,
    version: 1,
    studentId: "student",
    score: 81,
  });
  await ok("teacher", "examinations", "enter-exam-marks", {
    id: exam.id,
    version: 2,
    studentId: "student2",
    score: 50,
  });
  check(
    (await api("student", "examinations")).data.marks.length === 0,
    "Unpublished examination marks are not visible to students",
  );
  check(
    (
      await api("principal", "examinations", "publish-exam", {
        id: exam.id,
        version: 3,
        reason: "Publish",
      })
    ).status === 409,
    "Unverified marks cannot be published",
  );
  await ok("hod", "examinations", "verify-exam", {
    id: exam.id,
    version: 3,
    reason: "Marks independently checked",
  });
  await ok("principal", "examinations", "publish-exam", {
    id: exam.id,
    version: 4,
    reason: "Authorized publication",
  });
  const results = (await api("student", "examinations")).data;
  check(
    results.marks.length === 1 && results.marks[0].grade === "A",
    "Only own published grade is visible",
  );
  await ok("principal", "examinations", "correct-result", {
    id: results.marks[0].id,
    version: 2,
    score: 79,
    reason: "Approved clerical correction",
  });
  check(
    (await api("student", "examinations")).data.marks[0].correctionHistory
      .length === 1,
    "Published result correction retains original result and reason",
  );
  let document = await ok("student", "documents", "request-document", {
    documentType: "Bonafide certificate",
    purpose: "Scholarship application",
  });
  check(
    (
      await api("principal", "documents", "issue-document", {
        id: document.id,
        version: 1,
        statement: "Confirmed",
        validUntil: future(100),
      })
    ).status === 409,
    "Document issue requires office verification",
  );
  document = await ok("clerk", "documents", "verify-document", {
    id: document.id,
    version: 1,
    status: "Verified",
    reason: "Admission checked",
  });
  document = await ok("principal", "documents", "issue-document", {
    id: document.id,
    version: 2,
    statement: "This student is enrolled in the stated semester.",
    validUntil: future(100),
  });
  const pdf = await dispatchRequest(
    new Request(
      process.env.APP_ORIGIN + "/api/document-pdf?id=" + document.id,
      { headers: { cookie: cookies.student } },
    ),
  );
  check(
    pdf.status === 200 &&
      pdf.headers.get("content-type") === "application/pdf" &&
      (await pdf.text()).startsWith("%PDF"),
    "Authorized student receives a real PDF certificate",
  );
  const stolen = await dispatchRequest(
    new Request(
      process.env.APP_ORIGIN + "/api/document-pdf?id=" + document.id,
      { headers: { cookie: cookies.student2 } },
    ),
  );
  check(
    stolen.status === 403,
    "Another student cannot download the certificate by ID",
  );
  let verify = await dispatchRequest(
    new Request(
      process.env.APP_ORIGIN +
        "/api/document-verify?token=" +
        document.verificationToken,
    ),
  );
  const verificationText = await verify.text();
  check(
    verificationText.includes("Valid document") &&
      !verificationText.includes("First student"),
    "Public QR verification validates status without student identity",
  );
  await ok("principal", "documents", "revoke-document", {
    id: document.id,
    version: 3,
    reason: "Reissued with corrected details",
  });
  verify = await dispatchRequest(
    new Request(
      process.env.APP_ORIGIN +
        "/api/document-verify?token=" +
        document.verificationToken,
    ),
  );
  check(
    (await verify.text()).includes("not currently valid"),
    "Revoked certificate fails public verification",
  );
  await ok("principal", "staff-leave", "save-leave-policy", {
    workingDays: "0,1,2,3,4,5,6",
    holidays: "",
    note: "Test seven-day policy",
  });
  await ok("principal", "staff-leave", "set-leave-balance", {
    ownerId: "teacher",
    year: Number(today.slice(0, 4)),
    leaveType: "Casual",
    allowance: 5,
    reason: "Approved annual entitlement",
  });
  let leave = await ok("teacher", "staff-leave", "request-leave", {
    from: today,
    to: today,
    leaveType: "Casual",
    reason: "Personal leave",
  });
  check(
    (
      await api("teacher", "staff-leave", "request-leave", {
        from: today,
        to: today,
        leaveType: "Casual",
        reason: "Duplicate",
      })
    ).status === 409,
    "Overlapping leave is prevented",
  );
  leave = await ok("hod", "staff-leave", "review-leave", {
    id: leave.id,
    version: 1,
    status: "Approved",
    reason: "Cover arranged",
  });
  check(
    (await api("clerk", "staff-leave")).data.items.length === 0,
    "Office cannot see another employee's leave details",
  );
  const payslip = await ok("accountant", "payroll", "draft-payroll", {
    ownerId: "teacher",
    period: today.slice(0, 7),
    basic: 20000,
    allowances: 2500,
    deductions: 500,
    calculationNote: "Approved salary components",
  });
  check(
    payslip.net === 2200000,
    "Payroll uses integer paise and explicit reviewed components",
  );
  check(
    (await api("teacher", "payroll")).data.items.length === 0,
    "Unapproved payslips are private to payroll reviewers",
  );
  await ok("principal", "payroll", "review-payroll", {
    id: payslip.id,
    version: 1,
    status: "Approved",
    reason: "Checked",
  });
  check(
    (await api("teacher", "payroll")).data.items.length === 1 &&
      (await api("hod", "payroll")).data.items.length === 0,
    "Employees see only their own approved salary",
  );
  const task = await ok("hod", "tasks", "assign-task", {
    ownerId: "teacher",
    title: "Prepare lab plan",
    detail: "Upload the plan in coursework",
    dueDate: future(2),
    priority: "High",
  });
  check(
    (
      await api("foreign", "tasks", "complete-task", {
        id: task.id,
        version: 1,
        reason: "Invalid",
      })
    ).status === 403,
    "Unrelated department cannot complete a staff task",
  );
  await ok("teacher", "tasks", "complete-task", {
    id: task.id,
    version: 1,
    reason: "Plan submitted",
  });
  check(
    (await api("principal", "tasks")).data.items.some(
      (r: any) => r.id === task.id && r.status === "Completed",
    ),
    "Principal action view reflects completed assigned work",
  );
  // Gateway requests in this test never call a payment provider or use real credentials.
  process.env.RAZORPAY_KEY_ID = "rzp_test_fixture";
  process.env.RAZORPAY_KEY_SECRET = "test-key";
  process.env.RAZORPAY_WEBHOOK_SECRET = "webhook-fixture";
  await transaction(() =>
    db.update("students", { id: "student" }, { total_fee: 100000 }),
  );
  const order = await ok("student", "online-fees", "create-payment-order", {
    amount: 1000,
  });
  await transaction(() =>
    db.update(
      "work_items",
      { id: order.id },
      { providerOrderId: "order_fixture", status: "Ready" },
    ),
  );
  const payload = JSON.stringify({
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_fixture",
          method: "upi",
          order_id: "order_fixture",
          status: "captured",
          currency: "INR",
          amount: 100000,
        },
      },
    },
  });
  async function webhook(sig: string, event = "event_fixture") {
    return dispatchRequest(
      new Request(process.env.APP_ORIGIN + "/api/gateway-webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": sig,
          "x-razorpay-event-id": event,
        },
        body: payload,
      }),
    );
  }
  check(
    (await webhook("bad")).status === 401,
    "Forged gateway confirmation rejected",
  );
  check(
    (await db.count("payments")) === 0,
    "Browser order creation does not create a payment receipt",
  );
  const signature = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(payload)
    .digest("hex");
  check(
    (await webhook(signature)).status === 200,
    "Signed matching capture creates a receipt",
  );
  check(
    (await webhook(signature)).status === 200 &&
      (await db.count("payments")) === 1,
    "Duplicate signed webhooks create only one receipt",
  );
  const gateway = (await api("student", "online-fees")).data;
  check(
    gateway.items.length === 1 && gateway.items[0].status === "Captured",
    "Student sees only own provider-confirmed order",
  );
  check(
    (await api("student2", "online-fees")).data.items.length === 0,
    "Other students cannot see gateway orders",
  );
  check(
    (await db.first("payments", { id: gateway.items[0].receiptId })).method ===
      "UPI",
    "Verified UPI payment preserves its provider payment method on the receipt",
  );
  const bookId = "test-book",
    assetId = "test-asset";
  await transaction(async () => {
    for (const [id, kind, data] of [
      [bookId, "books", { title: "Test book", copies: 1 }],
      [assetId, "inventory", { name: "Projector", quantity: 1 }],
    ])
      await db.insert("records", {
        id,
        kind,
        data: JSON.stringify(data),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
  });
  let copy = await ok("librarian", "asset-desk", "add-book-copy", {
    bookId,
    barcode: "LIB-0001",
  });
  await ok("librarian", "asset-desk", "issue-copy", {
    id: copy.id,
    version: 1,
    borrowerId: "student",
    dueDate: future(7),
  });
  check(
    (
      await api("librarian", "asset-desk", "issue-copy", {
        id: copy.id,
        version: 2,
        borrowerId: "student2",
        dueDate: future(7),
      })
    ).status === 409,
    "Barcode copy cannot be double-issued",
  );
  await ok("librarian", "asset-desk", "return-copy", {
    id: copy.id,
    version: 2,
    condition: "Damaged",
    reason: "Binding damaged",
  });
  check(
    (
      await api("librarian", "asset-desk", "issue-copy", {
        id: copy.id,
        version: 3,
        borrowerId: "student2",
        dueDate: future(7),
      })
    ).status === 409,
    "Damaged copy cannot be reissued before repair",
  );
  let asset = await ok("clerk", "asset-desk", "add-asset-unit", {
    assetId,
    code: "AV-001",
    location: "Lab",
  });
  asset = await ok("clerk", "asset-desk", "allocate-asset", {
    id: asset.id,
    version: 1,
    ownerId: "teacher",
    reason: "Lab use",
  });
  check(
    (
      await api("clerk", "asset-desk", "allocate-asset", {
        id: asset.id,
        version: 2,
        ownerId: "hod",
        reason: "Double allocation",
      })
    ).status === 409,
    "Equipment cannot be allocated twice",
  );
  await ok("clerk", "asset-desk", "service-asset", {
    id: asset.id,
    version: 2,
    status: "Maintenance",
    reason: "Scheduled inspection",
    nextService: future(14),
  });
  const invalidImport = await api("clerk", "data-import", "preview-import", {
    type: "students",
    rows: [
      {
        name: "Incomplete",
        email: "new@example.test",
        roll: "N1",
        className: batch,
        totalFee: 0,
        guardian: "Guardian",
        profile: {},
      },
    ],
  });
  check(
    invalidImport.status === 200 && invalidImport.data.errors.length === 1,
    "Bulk import reports row errors without writing incomplete admissions",
  );
  check(
    (
      await api("principal", "data-import", "preview-import", {
        type: "students",
        rows: [{}],
      })
    ).status === 403,
    "Principal cannot bypass Office-only student admission through bulk import",
  );
  check(
    (await api("student", "operations", "export-awards")).status === 403,
    "Institutional export is restricted",
  );
  const exported = await ok("principal", "operations", "export-awards");
  check(
    exported.rows.length === 2 &&
      !JSON.stringify(exported).includes("password"),
    "Institutional staging export contains published academic records only",
  );
  const notice = await ok("principal", "operations", "publish-public-notice", {
    title: "College holiday",
    detail: "College office closed on the stated date.",
    date: today,
    expires: future(7),
  });
  const publicResponse = await dispatchRequest(
    new Request(process.env.APP_ORIGIN + "/api/public-campus"),
  );
  const publicData = await publicResponse.json();
  check(
    publicData.items.length === 1 &&
      !JSON.stringify(publicData).includes("student"),
    "Only explicitly published notices reach the public/offline endpoint",
  );

  check(
    (await api("principal", "operations")).data.notices.some(
      (r: any) => r.id === notice.id,
    ),
    "Principal can review previously published public notices",
  );
  check(
    (
      await api("clerk", "operations", "withdraw-public-notice", {
        id: notice.id,
        version: 1,
        reason: "Not permitted",
      })
    ).status === 403,
    "Office cannot withdraw Principal notices",
  );
  await ok("principal", "operations", "withdraw-public-notice", {
    id: notice.id,
    version: 1,
    reason: "Corrected notice will follow",
  });
  const afterWithdrawal = await dispatchRequest(
    new Request(process.env.APP_ORIGIN + "/api/public-campus"),
  );
  check(
    ((await afterWithdrawal.json()) as any).items.length === 0,
    "Withdrawn notice is removed from future public responses",
  );

  // Full registrations are validated in preview and committed through the existing admission gates.
  async function uploadPhoto(staff = false) {
    const form = new FormData();
    form.set("kind", "photo");
    form.set(
      "file",
      new Blob([photoBytes], { type: "image/png" }),
      "fixture.png",
    );
    const r = await dispatchRequest(
      new Request(
        process.env.APP_ORIGIN +
          (staff ? "/api/staff-files" : "/api/student-files"),
        {
          method: "POST",
          headers: { Origin: process.env.APP_ORIGIN!, cookie: cookies.clerk },
          body: form,
        },
      ),
    );
    assert.ok([200, 201].includes(r.status));
    return ((await r.json()) as any).file.id;
  }
  const photoId = await uploadPhoto();
  const registration = {
    name: "Bulk admitted",
    email: "bulk-admitted@example.test",
    phone: "9876543210",
    guardian: "Guardian",
    roll: "BULK-001",
    className: batch,
    totalFee: 100,
    profile: admissionProfile(photoId),
  };
  const preview = await ok("clerk", "data-import", "preview-import", {
    type: "students",
    rows: [registration],
  });
  check(
    preview.ok && preview.errors.length === 0,
    "Complete bulk admission passes preview without writing student",
  );
  check(
    !(await db.first("users", { email: registration.email })),
    "Import preview does not create an account",
  );
  check(
    (
      await api("clerk", "data-import", "commit-import", {
        id: preview.id,
        version: preview.version,
        type: "students",
        rows: [{ ...registration, name: "Changed" }],
      })
    ).status === 409,
    "Bulk commit rejects rows changed after preview",
  );
  const committed = await ok("clerk", "data-import", "commit-import", {
    id: preview.id,
    version: preview.version,
    type: "students",
    rows: [registration],
  });
  check(
    committed.credentials.length === 1 &&
      committed.credentials[0].password.length === 16,
    "Bulk student admission generates unique temporary credentials",
  );
  const replay = await ok("clerk", "data-import", "commit-import", {
    id: preview.id,
    version: preview.version,
    type: "students",
    rows: [registration],
  });
  check(
    replay.replayed && !replay.credentials,
    "Repeated import cannot duplicate accounts or disclose stored passwords",
  );
  const staffPhoto = await uploadPhoto(true),
    staffRegistration = {
      name: "Bulk faculty",
      email: "bulk-faculty@example.test",
      phone: "9876543210",
      role: "teacher",
      departmentId: d.id,
      profile: staffProfile(staffPhoto),
    };
  const staffPreview = await ok("clerk", "data-import", "preview-import", {
    type: "staff",
    rows: [staffRegistration],
  });
  check(staffPreview.ok, "Complete staff registration passes preview");
  await ok("clerk", "data-import", "commit-import", {
    id: staffPreview.id,
    version: staffPreview.version,
    type: "staff",
    rows: [staffRegistration],
  });
  check(
    (await db.first("users", { email: staffRegistration.email })).status ===
      "pending",
    "Bulk staff registration still requires Principal approval",
  );

  const admitted = await db.first("students", { email: registration.email });
  let identity = await ok("clerk", "documents", "request-document", {
    studentId: admitted.id,
    documentType: "Student ID",
    purpose: "College access",
  });
  identity = await ok("clerk", "documents", "verify-document", {
    id: identity.id,
    version: 1,
    status: "Verified",
    reason: "Photo and admission checked",
  });
  identity = await ok("principal", "documents", "issue-document", {
    id: identity.id,
    version: 2,
    statement: "College identity card. Return to the college office if found.",
    validUntil: future(365),
  });
  const idPDF = await dispatchRequest(
    new Request(
      process.env.APP_ORIGIN + "/api/document-pdf?id=" + identity.id,
      { headers: { cookie: cookies.principal } },
    ),
  );
  const { PDFDocument } = await import("pdf-lib");
  const card = await PDFDocument.load(await idPDF.arrayBuffer());
  check(
    card.getPageCount() === 2 && card.getPage(0).getHeight() === 153,
    "Student ID PDF has a wallet-size front and reverse with private photo and QR",
  );
  const originalTimetable = "timetable-fixture",
    monday = future((1 - new Date(today + "T00:00:00Z").getUTCDay() + 7) % 7);
  await transaction(() =>
    db.insert("records", {
      id: originalTimetable,
      kind: "timetable",
      data: JSON.stringify({
        className: batch,
        subject,
        teacherId: "teacher",
        day: "Monday",
        start: "10:00",
        end: "11:00",
        room: "LAB-A",
      }),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  );
  const substitute = await ok(
    "teacher",
    "substitutions",
    "request-substitution",
    {
      mode: "Replacement",
      date: monday,
      timetableId: originalTimetable,
      teacherId: "hod",
      room: "LAB-B",
      reason: "Faculty cover",
    },
  );
  check(
    (await api("student", "substitutions")).data.items.length === 0,
    "Students cannot see unapproved timetable changes",
  );
  await ok("principal", "substitutions", "review-substitution", {
    id: substitute.id,
    version: 1,
    status: "Approved",
    reason: "Cover approved",
  });
  check(
    (await api("student", "substitutions")).data.items.length === 1,
    "Approved dated timetable changes reach students",
  );
  const collision = await ok(
    "teacher",
    "substitutions",
    "request-substitution",
    {
      mode: "Extra class",
      date: monday,
      className: batch,
      subject,
      teacherId: "teacher",
      room: "LAB-B",
      start: "10:30",
      end: "11:30",
      reason: "Extra tutorial",
    },
  );
  check(
    (
      await api("hod", "substitutions", "review-substitution", {
        id: collision.id,
        version: 1,
        status: "Approved",
        reason: "Check collision",
      })
    ).status === 409,
    "Dated timetable approval rejects effective class and room clashes",
  );
  check(
    (
      await api("foreign", "substitutions", "request-substitution", {
        mode: "Cancelled",
        date: monday,
        timetableId: originalTimetable,
        reason: "Invalid department",
      })
    ).status === 403,
    "Other departments cannot cancel a timetable period",
  );
  const grievanceResponse = await dispatchRequest(
    new Request(process.env.APP_ORIGIN + "/api/college", {
      method: "POST",
      headers: {
        cookie: cookies.student,
        Origin: process.env.APP_ORIGIN!,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        action: "request",
        type: "Grievance",
        title: "Private grievance",
        details: "Sensitive test case",
      }),
    }),
  );
  const grievance = (await grievanceResponse.json()) as any;
  assert.equal(grievanceResponse.status, 200);
  check(
    (
      await api("clerk", "student-support", "manage-case", {
        id: grievance.id,
        version: 0,
        assigneeId: "clerk",
        dueDate: future(4),
        stage: "Under review",
        checklistNote: "Invalid access",
      })
    ).status === 403,
    "Office cannot handle a private grievance",
  );
  await ok("principal", "student-support", "manage-case", {
    id: grievance.id,
    version: 0,
    assigneeId: "principal",
    dueDate: future(4),
    stage: "Under review",
    checklistNote: "Assigned for confidential review",
  });
  check(
    (await api("student", "student-support")).data.notes.length === 1 &&
      (await api("student2", "student-support")).data.notes.length === 0,
    "Case updates remain visible only to the applicant and authorized reviewers",
  );
  const otherPay = await dispatchRequest(
    new Request(process.env.APP_ORIGIN + "/api/document-pdf?id=" + payslip.id, {
      headers: { cookie: cookies.hod },
    }),
  );
  check(
    otherPay.status === 403,
    "Direct payslip download cannot bypass owner restrictions",
  );
  const allCohorts = (await db.find("records", { kind: "cohorts" })).map(
      (r) => ({ id: r.id, ...JSON.parse(r.data) }),
    ),
    current = allCohorts.find((c) => c.name === batch),
    next = allCohorts.find(
      (c) =>
        c.programmeId === current.programmeId &&
        Number(c.semester) === Number(current.semester) + 1 &&
        c.session === current.session,
    );
  const course = await ok("exam_officer", "enrollments", "save-course", {
    className: next.name,
    code: "TEST-CORE",
    title: "Next semester core",
    credits: 4,
    courseType: "Core",
  });
  let renewal = await ok("student", "enrollments", "request-semester", {
    className: next.name,
    courseIds: [],
    note: "Next semester registration",
  });
  check(
    renewal.courseIds.includes(course.id),
    "Core courses are automatically included in semester registration",
  );
  await ok("principal", "enrollments", "review-semester", {
    id: renewal.id,
    version: 1,
    status: "Approved",
    reason: "Progression reviewed",
  });
  const history = (await api("student", "enrollments")).data;
  check(
    history.items.length === 2 &&
      history.items.some(
        (r: any) => r.status === "Previous" && r.className === batch,
      ) &&
      history.items.some((r: any) => r.status === "Current" && r.credits === 4),
    "Semester advancement preserves the original enrollment and snapshots credits",
  );
  check(
    (await api("student", "examinations")).data.marks.length === 1,
    "Own historical examination results remain visible after promotion",
  );
  const afterPromotion = (await api("student", "lesson-attendance")).data;
  check(
    afterPromotion.items[0].marks.length === 1 &&
      !JSON.stringify(afterPromotion).includes("Private second student"),
    "Historical attendance after promotion still contains only own marks",
  );
  const refundBody = JSON.stringify({
    event: "refund.processed",
    payload: {
      refund: {
        entity: {
          id: "rfnd_partial",
          payment_id: "pay_fixture",
          method: "upi",
          status: "processed",
          currency: "INR",
          amount: 10000,
        },
      },
    },
  });
  const refundSig = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
    .update(refundBody)
    .digest("hex");
  const refundResponse = await dispatchRequest(
    new Request(process.env.APP_ORIGIN + "/api/gateway-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": refundSig,
        "x-razorpay-event-id": "refund_event",
      },
      body: refundBody,
    }),
  );
  check(refundResponse.status === 200, "Confirmed partial refund is recorded");
  check(
    (await db.sum("payments", "amount", {
      student_id: "student",
      voided: 0,
    })) === 90000,
    "Refunded money is excluded from the student's net paid balance",
  );
  const selfSchool = await dispatchRequest(
    new Request(process.env.APP_ORIGIN + "/api/school", {
      headers: { cookie: cookies.student },
    }),
  );
  check(
    ((await selfSchool.json()) as any).students[0].paid === 90000,
    "Dashboard balance reflects confirmed partial refund",
  );

  const manualVoid = await dispatchRequest(
    new Request(process.env.APP_ORIGIN + "/api/school", {
      method: "POST",
      headers: {
        cookie: cookies.principal,
        Origin: process.env.APP_ORIGIN!,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        action: "void-payment",
        id: gateway.items[0].receiptId,
        reason: "Attempt manual gateway void",
      }),
    }),
  );
  check(
    manualVoid.status === 403,
    "Online receipt cannot be manually voided without a confirmed refund",
  );
  const { runGatewayJobs } = await import("../server/work/gateway");
  await transaction(async () => {
    await db.update(
      "work_items",
      { kind: "gateway-job", orderId: order.id },
      { status: "Sent" },
    );
    await db.update("students", { id: "student2" }, { total_fee: 25000 });
  });
  const queued = await ok("student2", "online-fees", "create-payment-order", {
    amount: 250,
  });
  const originalFetch = globalThis.fetch;
  let providerCalls = 0;
  try {
    globalThis.fetch = async (url, init) => {
      providerCalls++;
      check(
        String(url) === "https://api.razorpay.com/v1/orders" &&
          init?.method === "POST",
        "Worker sends orders only to the configured provider endpoint",
      );
      return Response.json({ id: "order_worker_fixture" });
    };
    await runGatewayJobs();
    check(
      (await db.first("work_items", { id: queued.id })).status === "Ready" &&
        providerCalls === 1,
      "Worker claims and creates one provider order",
    );
    await runGatewayJobs();
    check(providerCalls === 1, "Completed provider jobs are not posted again");
    await transaction(() =>
      db.update("work_items", { id: queued.id }, { status: "Failed" }),
    );
    const uncertain = await ok(
      "student2",
      "online-fees",
      "create-payment-order",
      { amount: 250 },
    );
    globalThis.fetch = async () => {
      providerCalls++;
      throw new Error("Synthetic network timeout");
    };
    await runGatewayJobs();
    check(
      (await db.first("work_items", { id: uncertain.id })).status ===
        "Needs reconciliation",
      "Ambiguous provider failure is retained for reconciliation",
    );
    const afterFailure = providerCalls;
    await runGatewayJobs();
    check(
      providerCalls === afterFailure,
      "Ambiguous money operations are never automatically replayed",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log(
    `\n${checks} workspace API logic checks passed using a database test double. Real Atlas engine, provider delivery and backup restore are not exercised.`,
  );
} finally {
  clearTimeout(watchdog);
  await closeDatabase();
}
