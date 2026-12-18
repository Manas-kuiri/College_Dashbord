import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
const { createElement, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { CollectPayment } = await import("../features/school/Payments.tsx");
const { Results, AttendanceView } =
  await import("../features/school/Academics.tsx");
const { Login } = await import("../features/auth/Login.tsx");
const { SchoolApp } = await import("../components/dashboard/SchoolApp.tsx");
const { today } = await import("../lib/utils.ts");
const root = createRoot(document.getElementById("root"));
let checks = 0,
  key = 0;
const check = (condition, label) => {
  assert.ok(condition, label);
  checks++;
  console.log("PASS " + label);
};
const render = (Component, props) =>
  act(async () =>
    root.render(createElement(Component, { ...props, key: ++key })),
  );
const button = (label) => {
  const result = [...document.querySelectorAll("button")].find(
    (element) => element.textContent.trim() === label,
  );
  assert.ok(result, "Missing button: " + label);
  return result;
};
const change = async (element, value) => {
  assert.ok(element);
  const prototype =
    element.tagName === "SELECT"
      ? dom.window.HTMLSelectElement.prototype
      : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  await act(async () =>
    element.dispatchEvent(
      new dom.window.Event(element.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    ),
  );
};
const submitEvent = () =>
  document
    .querySelector("form")
    .dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true }),
    );
const submit = () => act(async () => submitEvent());
const oldBatch = "Bengali · Semester 1",
  currentBatch = "Bengali · Semester 2";
const student = {
  id: "student",
  name: "Student Test",
  class_name: currentBatch,
  roll: "RC-1",
  total_fee: 100000,
  paid: 0,
  status: "Active",
};
const data = {
  students: [student],
  payments: [],
  records: [],
  attendance: [],
  departments: [],
  classOptions: [currentBatch],
};

try {
  let attempts = [],
    release,
    completed = 0;
  const mutate = async (body) => {
    attempts.push(body);
    await new Promise((resolve, reject) => {
      release = { resolve, reject };
    });
  };
  await render(CollectPayment, {
    data,
    studentId: student.id,
    mutate,
    onDone: () => completed++,
  });
  await change(document.getElementById("amount"), "500");
  await act(async () => {
    submitEvent();
    submitEvent();
  });
  check(
    attempts.length === 1 &&
      document.querySelector("fieldset").disabled &&
      button("Cancel").disabled,
    "Payment double-submit sends one request and locks the form until completion",
  );
  const originalKey = attempts[0].requestId;
  await act(async () => release.reject(new Error("Connection interrupted")));
  check(
    !document.querySelector("fieldset").disabled &&
      document.getElementById("amount").value === "500" &&
      document
        .querySelector('[role="alert"]')
        .textContent.includes("Connection interrupted"),
    "A failed payment retains the draft and offers a retry",
  );
  await submit();
  check(
    attempts[1].requestId === originalKey,
    "Retrying the unchanged payment reuses its idempotency key",
  );
  await act(async () => release.reject(new Error("Connection interrupted")));
  await change(document.getElementById("amount"), "400");
  await change(document.getElementById("method"), "UPI");
  check(
    document.getElementById("reference").required,
    "Electronic payments require a transaction reference in the form",
  );
  await change(document.getElementById("reference"), "BANK-UNIQUE-42");
  await submit();
  check(
    attempts[2].requestId !== originalKey &&
      attempts[2].reference === "BANK-UNIQUE-42",
    "Changing the payment creates a new request key and includes its bank reference",
  );
  await act(async () => release.resolve({}));
  check(
    completed === 1,
    "A successful payment closes once after server confirmation",
  );

  const historical = {
    ...data,
    attendance: [
      {
        student_id: student.id,
        date: today(),
        class_name: oldBatch,
        status: "Present",
      },
    ],
    records: [
      {
        id: "exam",
        kind: "exams",
        data: {
          name: "First semester",
          className: oldBatch,
          maxMarks: 100,
          subject: "Bengali",
        },
      },
      {
        id: "mark",
        kind: "marks",
        data: { studentId: student.id, examId: "exam", marks: 90 },
      },
    ],
  };
  await render(Results, { data: historical });
  check(
    document.querySelector("tbody").textContent.includes(oldBatch) &&
      !document.querySelector("tbody").textContent.includes(currentBatch),
    "Results preserve the exam semester after the student is promoted",
  );
  await change(document.querySelector("select"), currentBatch);
  check(
    document.querySelectorAll("tbody tr").length === 0,
    "A current-semester result filter excludes older semester marks",
  );
  await render(AttendanceView, {
    data: historical,
    report: true,
    mutate: async () => {},
  });
  await change(document.querySelector("select"), oldBatch);
  check(
    document.querySelectorAll("tbody tr").length === 1 &&
      document.querySelector("tbody").textContent.includes("100%") &&
      !document.body.textContent.includes("No students to display"),
    "Historical attendance filters show the original semester without a false empty-state message",
  );
  await change(document.querySelector("select"), currentBatch);
  check(
    document.querySelector("tbody tr td:nth-child(6)").textContent === "0",
    "Current-semester attendance does not inherit earlier semester records",
  );

  const user = {
    id: "principal",
    name: "Principal",
    email: "principal@example.test",
    role: "principal",
    assignedClasses: [],
    assignedSubjects: [],
    mfaEnabled: false,
  };
  await render(Login, { onLogin: () => {}, loginEnabled: true });
  check(
    !document.getElementById("login-code") &&
      !document.body.textContent.includes("Authenticator / recovery code"),
    "Login form requests only account credentials",
  );

  for (const flag of ["mustChangePassword"]) {
    let paths = [];
    globalThis.fetch = async (url) => {
      paths.push(url);
      assert.equal(url, "/api/auth");
      return Response.json({ user: { ...user, [flag]: true } });
    };
    await render(SchoolApp, {});
    check(
      paths.length === 1 &&
        paths[0] === "/api/auth" &&
        document.body.textContent.includes("Choose your account password"),
      `${flag} blocks loading college data and displays the required security step`,
    );
    if (flag === "mustChangePassword")
      check(
        document.getElementById("newPassword").minLength === 12 &&
          document.getElementById("currentPassword").minLength === 8,
        "New passwords require 12 characters while existing legacy passwords remain usable for the change",
      );
  }
  console.log(`\n${checks} security, payment and academic UI checks passed.`);
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
