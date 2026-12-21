import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  HTMLDialogElement: dom.window.HTMLDialogElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
dom.window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
dom.window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
const { createElement: h, act } = await import("react"),
  { createRoot } = await import("react-dom/client");
const { WorkWorkspace } = await import("../frontend/features/work/WorkWorkspace.tsx");
const { parseCSV, registrationRows } =
  await import("../frontend/features/work/BulkImport.tsx");
const { navigationFor } = await import("../lib/access.ts");
const root = createRoot(document.getElementById("root"));
let checks = 0,
  calls = [],
  payload = {},
  failure = "";
const check = (v, label) => {
  assert.ok(v, label);
  checks++;
  console.log("PASS " + label);
};
globalThis.fetch = async (url, init = {}) => {
  if (init.method === "POST") {
    calls.push(JSON.parse(init.body));
    return {
      ok: !failure,
      status: failure ? 400 : 200,
      json: async () => (failure ? { error: failure } : { ok: true }),
    };
  }
  return { ok: true, json: async () => payload };
};
const user = {
  id: "teacher",
  name: "Teacher",
  role: "teacher",
  studentId: null,
  assignedClasses: ["BCA Semester 1"],
  assignedSubjects: ["Programming"],
};
const students = [
  { value: "s1", label: "Student One · RC1 · BCA Semester 1" },
  { value: "s2", label: "Student Two · RC2 · BCA Semester 1" },
];
const lookups = {
  students,
  batches: [{ value: "BCA Semester 1", label: "BCA Semester 1" }],
  subjects: [{ value: "Programming", label: "Programming" }],
  staff: [],
};
async function render(module, person = user, language = "en") {
  await act(async () => {
    root.render(
      h(WorkWorkspace, {
        key: module + person.id + language,
        module,
        user: person,
        language,
      }),
    );
    await new Promise((r) => setTimeout(r, 5));
  });
}
async function click(label) {
  const b = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === label,
  );
  assert.ok(b, `button: ${label}`);
  await act(async () => b.click());
}
async function select(selector, value) {
  const input = document.querySelector(selector);
  assert.ok(input, selector);
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      dom.window.HTMLSelectElement.prototype,
      "value",
    ).set.call(input, value);
    input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
}
const lesson = {
  id: "l1",
  kind: "lesson",
  version: 5,
  status: "Draft",
  className: "BCA Semester 1",
  subject: "Programming",
  date: "2026-10-15",
  roster: [
    { id: "s1", name: "Student One", roll: "RC1" },
    { id: "s2", name: "Student Two", roll: "RC2" },
  ],
  marks: [],
};
try {
  const nav = navigationFor("student").flatMap((g) => g.items.map((i) => i[0]));
  check(
    nav.includes("lesson-attendance") &&
      nav.includes("documents") &&
      nav.includes("online-fees"),
    "Student navigation includes academic and self-service workspaces",
  );
  check(
    !nav.includes("payroll") &&
      !nav.includes("operations") &&
      !nav.includes("data-import"),
    "Student navigation excludes private staff and operations screens",
  );
  payload = { items: [lesson], corrections: [], summary: [], lookups };
  await render("lesson-attendance");
  check(
    document.body.textContent.includes("New class register"),
    "Assigned teacher has class-register action",
  );
  await click("Mark and publish");
  const attendance = [...document.querySelectorAll("dialog select")];
  check(
    attendance.length === 2 && attendance.every((s) => s.value === ""),
    "Attendance form requires an explicit status for every student",
  );
  await select('select[aria-label="Attendance for Student One"]', "Present");
  await select('select[aria-label="Attendance for Student Two"]', "Absent");
  failure = "This record changed. Refresh before saving.";
  await act(async () =>
    document
      .querySelector("dialog form")
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      ),
  );
  check(
    calls.at(-1).version === 5 &&
      calls.at(-1).marks[1].studentId === "s2" &&
      calls.at(-1).marks[1].status === "Absent",
    "Attendance submits the visible roster and optimistic version",
  );
  check(
    document
      .querySelector("dialog [role=alert]")
      ?.textContent.includes("Refresh before saving"),
    "Concurrency error is visible inside the open form",
  );
  failure = "";
  payload = {
    items: [
      {
        ...lesson,
        status: "Published",
        roster: undefined,
        marks: [
          {
            id: "m1",
            name: "Student One",
            studentId: "s1",
            status: "Present",
            version: 1,
          },
        ],
      },
    ],
    summary: [
      {
        name: "Student One",
        subject: "Programming",
        percentage: 100,
        total: 1,
        present: 1,
      },
    ],
    corrections: [],
    lookups: { ...lookups, students: [students[0]] },
  };
  const student = { ...user, id: "student", role: "student", studentId: "s1" };
  await render("lesson-attendance", student);
  check(
    !document.body.textContent.includes("New class register") &&
      !document.body.textContent.includes("Mark and publish"),
    "Student cannot create or publish a class register",
  );
  check(
    !document.body.textContent.includes("Student Two") &&
      document.body.textContent.includes("100"),
    "Student view shows only own supplied attendance and percentage",
  );
  await click("Request correction");
  check(
    document
      .querySelector("dialog")
      ?.textContent.includes("Correct attendance"),
    "Student can request correction of own published entry",
  );
  payload = { items: [], lookups: { ...lookups, students: [students[0]] } };
  await render("documents", student);
  await click("Request a document");
  check(
    !document.querySelector("#work-field-studentId"),
    "Student document form cannot select another student's identity",
  );
  payload = {
    items: [
      {
        id: "d1",
        kind: "document",
        version: 2,
        name: "Student One",
        documentType: "Bonafide certificate",
        status: "Verified",
      },
    ],
    lookups,
  };
  await render("documents", { ...user, id: "clerk", role: "clerk" });
  check(
    !document.body.textContent.includes("Authorize and issue"),
    "Office UI cannot issue a Principal-authorized certificate",
  );
  await render("documents", { ...user, id: "principal", role: "principal" });
  check(
    document.body.textContent.includes("Authorize and issue"),
    "Principal has the verified-document issue action",
  );
  payload = { items: [], lookups };
  await render("lesson-attendance", user, "bn");
  check(
    document.body.textContent.includes("ক্লাস অনুযায়ী উপস্থিতি") &&
      document.body.textContent.includes("নতুন ক্লাস রেজিস্টার"),
    "Bengali workspace title and action labels render",
  );
  payload = {
    items: [
      {
        id: "p1",
        kind: "payslip",
        ownerId: "teacher",
        status: "Approved",
        name: "Teacher",
        period: "2026-10",
        net: 2200000,
      },
    ],
    lookups,
  };
  await render("payroll", user);
  check(
    !document.body.textContent.includes("Prepare salary") &&
      document.querySelector('a[href="/api/document-pdf?id=p1"]'),
    "Employee payslip screen is read-only with authenticated PDF download",
  );
  const cells = parseCSV(
    'name,email,profile.declaration,profile.qualifications\r\n"A, B",ab@example.test,true,"[]"',
  );
  const decoded = registrationRows(cells);
  check(
    decoded[0].name === "A, B" &&
      decoded[0].profile.declaration === true &&
      Array.isArray(decoded[0].profile.qualifications),
    "CSV parser preserves quoted commas and typed registration fields",
  );
  assert.throws(() => registrationRows([["__proto__.polluted"], ["yes"]]));
  check(!{}.polluted, "Import column parser rejects prototype pollution");
  assert.throws(() =>
    registrationRows([
      ["name", "name"],
      ["A", "B"],
    ]),
  );
  checks++;
  console.log("PASS Duplicate spreadsheet headers rejected");
  console.log(`\n${checks} workspace UI checks passed.`);
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
