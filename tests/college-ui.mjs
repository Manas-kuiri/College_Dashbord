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
const { createElement, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { BatchPicker } = await import("../frontend/features/college/BatchPicker.tsx");
const { Promotion } = await import("../frontend/features/school/Students.tsx");
const { navigationFor, canWriteModule } = await import("../lib/access.ts");
const { Login } = await import("../frontend/features/auth/Login.tsx");
const { RecordManager } = await import("../frontend/features/school/RecordManager.tsx");
const { Services } = await import("../frontend/features/college/Services.tsx");
const { Coursework } = await import("../frontend/features/college/Coursework.tsx");
const { Library } = await import("../frontend/features/college/Library.tsx");
const root = createRoot(document.getElementById("root"));
const user = {
  id: "student-user",
  role: "student",
  name: "Test Student",
  studentId: "student",
  assignedClasses: [],
  assignedSubjects: [],
};
const future = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const school = {
  students: [],
  payments: [],
  attendance: [],
  records: [
    {
      id: "scheme",
      kind: "scholarships",
      data: {
        title: "Test scheme",
        eligibility: "All enrolled students in semester one",
        amount: 500,
        deadline: future,
        status: "Open",
      },
    },
    {
      id: "assignment",
      kind: "assignments",
      data: {
        title: "Essay",
        className: "Semester 1",
        subject: "English",
        instructions: "Explain your reasoning",
        dueDate: future,
        maxScore: 20,
      },
    },
    { id: "book", kind: "books", data: { title: "Test title", copies: 1 } },
  ],
};
let state = {
    requests: [],
    submissions: [],
    loans: [],
    allocations: [],
    borrowers: [],
    activity: [],
  },
  calls = [],
  failRefresh = false;
globalThis.fetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : undefined;
  if (!body && failRefresh) {
    failRefresh = false;
    return Response.json(
      { error: "Temporary refresh failure" },
      { status: 503 },
    );
  }
  if (body) {
    calls.push(body);
    if (body.action === "request") {
      state.requests.push({
        id: "new-request-" + calls.length,
        owner_id: user.id,
        owner_role: "student",
        owner_name: user.name,
        title: body.title,
        type: body.type,
        status: "Submitted",
        reviewActions: [],
        created_at: new Date().toISOString(),
      });
    }
    if (body.action === "review-request")
      state.requests[0] = {
        ...state.requests[0],
        status: body.status,
        reviewActions: [],
      };
    if (body.action === "submit-assignment") failRefresh = true;
    return Response.json({ ok: true });
  }
  return Response.json(state);
};
let checks = 0,
  renderKey = 0;
const verify = (condition, message) => {
  assert(condition, message);
  checks++;
  console.log("PASS " + message);
};
const render = async (Component, props) =>
  act(async () =>
    root.render(createElement(Component, { ...props, key: ++renderKey })),
  );
const button = (label, scope = document) => {
  const found = [...scope.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === label,
  );
  assert(found, `Button missing: ${label}`);
  return found;
};
const click = async (b) => act(async () => b.click());
const change = async (id, value) => {
  const element = typeof id === "string" ? document.getElementById(id) : id;
  assert(element, `Input missing: ${id}`);
  const prototype =
    element.tagName === "SELECT"
      ? dom.window.HTMLSelectElement.prototype
      : element.tagName === "TEXTAREA"
        ? dom.window.HTMLTextAreaElement.prototype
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
try {
  await render(Login, {
    loginEnabled: true,
    onLogin: () => {},
  });
  verify(
    document.querySelector("select").options.length === 9,
    "All nine college roles appear in the login form",
  );
  verify(
    !document.body.textContent.includes("Register here") &&
      !document.querySelector('input[autocomplete="new-password"]'),
    "Login exposes no public signup form or account-creation controls",
  );
  await change(document.querySelector("select"), "student");
  const studentLoginField = document.querySelector(
    'input[autocomplete="username"]',
  );
  verify(
    studentLoginField.type === "text" &&
      document.body.textContent.includes("Student email / Gmail") &&
      document
        .getElementById("student-login-help")
        .textContent.includes("Previously issued Student Login IDs also work"),
    "Student login prioritizes admission email and keeps previously issued login IDs usable",
  );
  await render(Login, { loginEnabled: false, onLogin: () => {} });
  verify(
    !document.querySelector("form") &&
      !document.body.textContent.includes("Create Principal account"),
    "Unconfigured colleges have no public first-administrator form",
  );

  await render(RecordManager, {
    kind: "scholarships",
    data: school,
    mutate: async () => {},
    readOnly: true,
    user,
  });
  await click(button("View"));
  verify(
    document
      .querySelector("dialog")
      .textContent.includes("All enrolled students in semester one"),
    "Students can read full scholarship eligibility through the details view",
  );
  verify(
    !document.querySelector("dialog form"),
    "Read-only record details do not expose an editing form",
  );

  await render(Services, { user, school });
  await click(button("New application"));
  await change("requestType", "Certificate");
  await change("requestTitle", "Bonafide certificate");
  await change("requestDetails", "Required for scholarship verification");
  await click(button("Submit application", document.querySelector("dialog")));
  verify(
    calls.at(-1).type === "Certificate" &&
      calls.at(-1).details.includes("scholarship"),
    "Application form submits the selected type and reason",
  );
  verify(
    !document.querySelector("dialog") &&
      document.body.textContent.includes("Bonafide certificate"),
    "Saved applications close the form and refresh the applicant list",
  );
  await render(Services, {
    user: { ...user, id: "principal-user", role: "principal" },
    school,
  });
  state.requests[0].reviewActions = ["Approved", "Rejected"];
  await click(button("Refresh"));
  await click(button("Review"));
  await change("decisionNote", "Approved, reference RC-001");
  await click(button("Save decision"));
  verify(
    calls.at(-1).action === "review-request" &&
      calls.at(-1).status === "Approved" &&
      calls.at(-1).currentStatus === "Submitted",
    "Principal review sends the decision and original status for conflict detection",
  );

  await render(Services, { user, school });
  await click(button("New application"));
  await change("requestType", "College leaving");
  verify(
    document.getElementById("leavingDate") &&
      !document.getElementById("requestTitle") &&
      document.body.textContent.includes("close portal access"),
    "Student leaving form explains Office verification and portal closure",
  );
  await change("requestDetails", "Moving to another college");
  await click(button("Submit application", document.querySelector("dialog")));
  verify(
    calls.at(-1).type === "College leaving" &&
      calls.at(-1).action === "request",
    "Student submits a personal leaving application",
  );

  const leavingSchool = {
    ...school,
    students: [
      {
        id: "student",
        name: "Test Student",
        roll: "RC-001",
        class_name: "Bengali Semester 1",
        status: "Active",
      },
      { id: "archived", name: "Former Student", status: "Left college" },
    ],
  };
  await render(Services, {
    user: { ...user, id: "office", role: "clerk" },
    school: leavingSchool,
  });
  await click(button("Record leaving application"));
  verify(
    document.getElementById("leavingStudent").options.length === 2 &&
      !document.querySelector("dialog").textContent.includes("Former Student"),
    "Office leaving intake offers active students only",
  );
  await change("leavingStudent", "student");
  await change("leavingReference", "OFFICE-001");
  await change("requestDetails", "Signed application received at the Office");
  const receiptConfirmation = document.querySelector(
    'dialog input[type="checkbox"]',
  );
  verify(
    receiptConfirmation.required,
    "Office must confirm receipt and identity before forwarding a paper application",
  );
  await click(receiptConfirmation);
  await click(button("Submit application", document.querySelector("dialog")));
  verify(
    calls.at(-1).action === "office-leaving-request" &&
      calls.at(-1).studentId === "student" &&
      calls.at(-1).confirmReceived === true,
    "Office submits the selected student's received application with its receipt reference",
  );

  state.requests = [
    {
      id: "leaving",
      owner_id: user.id,
      owner_role: "student",
      owner_name: user.name,
      title: "College leaving · Test Student",
      type: "College leaving",
      status: "In review",
      details: "Leaving the college",
      reference_id: "OFFICE-001",
      reviewActions: ["Fulfilled", "Rejected"],
      created_at: new Date().toISOString(),
    },
  ];
  let studentRegisterRefreshes = 0;
  await render(Services, {
    user: { ...user, id: "principal", role: "principal" },
    school: leavingSchool,
    onSchoolChange: async () => {
      studentRegisterRefreshes++;
    },
  });
  await click(button("Review"));
  verify(
    document.getElementById("decision").selectedOptions[0].textContent ===
      "Remove from active enrolment" &&
      document.querySelector("dialog").textContent.includes("OFFICE-001"),
    "Principal sees an explicit student-removal decision and Office receipt",
  );
  await change("decisionNote", "Leaving accepted, EXIT-001");
  const callsBeforeRemoval = calls.length;
  await click(button("Remove student from college"));
  verify(
    calls.length === callsBeforeRemoval,
    "Removal cannot submit without the explicit closure confirmation",
  );
  await click(document.querySelector('dialog input[type="checkbox"]'));
  await click(button("Remove student from college"));
  verify(
    calls.at(-1).confirmRemoval === true &&
      calls.at(-1).status === "Fulfilled" &&
      studentRegisterRefreshes === 1 &&
      !document.querySelector("dialog"),
    "Confirmed Principal removal refreshes both applications and the student register",
  );

  state.requests[0] = {
    ...state.requests[0],
    status: "Submitted",
    reviewActions: ["In review"],
  };
  await render(Services, {
    user: { ...user, id: "office", role: "clerk" },
    school: leavingSchool,
  });
  await click(button("Review"));
  verify(
    !document.querySelector('dialog input[type="checkbox"]') &&
      [...document.getElementById("decision").options].filter(
        (option) => option.value,
      ).length === 1 &&
      document.getElementById("decision").value === "In review",
    "Office review can verify the application without exposing student removal",
  );

  await render(Coursework, { user, school });
  await click(button("Open"));
  await change("answer", "My coursework answer");
  await click(button("Save submission"));
  verify(
    calls.at(-1).action === "submit-assignment" &&
      !document.querySelector("dialog"),
    "Student coursework form submits and closes after a successful save",
  );
  verify(
    document.body.textContent.includes(
      "Your changes were saved, but the list could not refresh",
    ),
    "Refresh failures after a successful save do not invite duplicate submission",
  );

  await render(Library, { user, school });
  verify(
    ![...document.querySelectorAll("button")].some(
      (b) => b.textContent === "Issue book",
    ),
    "Student library view hides circulation controls",
  );
  await render(Library, { user: { ...user, role: "librarian" }, school });
  await click(button("Issue book"));
  verify(
    document
      .querySelector("dialog")
      .textContent.includes("Test title · 1 available"),
    "Librarian issue form shows copy availability",
  );
  const college = {
    ...school,
    classOptions: [
      "UKG",
      "BEN · Semester 1",
      "BEN · Semester 2",
      "BCA · Semester 1",
    ],
    departments: [
      { id: "ben", name: "Bengali", type: "Academic", active: true },
      {
        id: "bca",
        name: "Computer Applications (BCA)",
        type: "Academic",
        active: true,
      },
    ],
    students: [
      {
        id: "test-student",
        name: "Test Student",
        class_name: "BEN · Semester 1",
        status: "Active",
        roll: "TEST",
      },
    ],
    records: [
      {
        id: "p-ben",
        kind: "programmes",
        data: { name: "Bengali UG", departmentId: "ben", status: "Active" },
      },
      {
        id: "p-bca",
        kind: "programmes",
        data: { name: "BCA", departmentId: "bca", status: "Active" },
      },
      {
        id: "ben1",
        kind: "cohorts",
        data: {
          name: "BEN · Semester 1",
          programmeId: "p-ben",
          semester: 1,
          session: "2026",
          status: "Active",
        },
      },
      {
        id: "ben2",
        kind: "cohorts",
        data: {
          name: "BEN · Semester 2",
          programmeId: "p-ben",
          semester: 2,
          session: "2026",
          status: "Active",
        },
      },
      {
        id: "bca1",
        kind: "cohorts",
        data: {
          name: "BCA · Semester 1",
          programmeId: "p-bca",
          semester: 1,
          session: "2026",
          status: "Active",
        },
      },
    ],
  };
  let chosen;
  await render(BatchPicker, {
    data: college,
    name: "batch",
    label: "Admission batch",
    value: "",
    onChange: (v) => (chosen = v),
  });
  verify(
    !document.body.textContent.includes("UKG"),
    "College batch picker excludes school-class options",
  );
  await change(
    document.querySelector('[aria-label="Admission batch department"]'),
    "bca",
  );
  verify(
    [...document.getElementById("batch").options]
      .filter((o) => o.value)
      .every((o) => o.value.startsWith("BCA")),
    "Selecting BCA shows only its department’s semester batches",
  );
  await change("batch", "BCA · Semester 1");
  verify(
    chosen === "BCA · Semester 1",
    "Admission picker sends the selected college batch",
  );
  let transfer;
  await render(Promotion, {
    data: college,
    mutate: async (body) => (transfer = body),
  });
  verify(
    document.getElementById("from").value === "BEN · Semester 1" &&
      !document.body.textContent.includes("UKG"),
    "Semester progression starts from a real student batch without school defaults",
  );
  await change("to", "BEN · Semester 2");
  await click(document.querySelector('input[type="checkbox"]'));
  await act(async () =>
    document
      .querySelector("form")
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      ),
  );
  verify(
    transfer.className === "BEN · Semester 2" &&
      transfer.fromClassName === "BEN · Semester 1" &&
      transfer.ids.includes("test-student"),
    "Progression sends source, destination and explicitly selected students",
  );
  const principalPages = navigationFor("principal").flatMap((g) =>
    g.items.map((i) => i[0]),
  );
  verify(
    ["accounts", "departments", "promotion", "collect", "settings"].every((p) =>
      principalPages.includes(p),
    ) &&
      !principalPages.includes("admission") &&
      navigationFor("clerk").some((g) =>
        g.items.some((i) => i[0] === "admission"),
      ) &&
      canWriteModule("principal", "expenses"),
    "Principal navigation exposes approvals, college setup and finances",
  );
  console.log(
    `\n${checks} college UI regression checks passed in an isolated DOM.`,
  );
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
