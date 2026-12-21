import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

// Exercise the real React forms in an isolated DOM; never contacts school data.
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
const { AccessManager } = await import("../frontend/features/access/AccessManager.tsx");
const root = createRoot(document.getElementById("root"));
const school = { students: [], payments: [], attendance: [], records: [] };
const account = (id, role, status = "pending") => ({
  id,
  name: `${role} ${id}`,
  email: `${id}@example.com`,
  role,
  status,
  departmentId: null,
  assignedClasses: [],
  assignedSubjects: [],
  studentId: null,
  admissionRequest: "",
  phone: "",
  reviewNote: "",
  createdAt: "2026-09-29",
});
let state = {
  accounts: [account("teacher1", "teacher"), account("student1", "student")],
  departments: [],
  subjects: [],
  classes: ["Semester 1", "Semester 2"],
  audit: [],
};
let calls = [],
  failNextGet = false,
  deferredGet,
  delayed;
globalThis.fetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, body });
  if (!body) {
    if (failNextGet) {
      failNextGet = false;
      return Response.json(
        { error: "Connection failed. Retry loading departments." },
        { status: 503 },
      );
    }
    if (deferredGet) {
      deferredGet = false;
      const snapshot = {
        currentUserRole: "principal",
        ...structuredClone(state),
      };
      return new Promise((resolve) => {
        delayed = () => resolve(Response.json(snapshot));
      });
    }
    return Response.json({ currentUserRole: "principal", ...state });
  }
  if (body.action === "record" && body.kind === "subjects") {
    state.subjects.push(body.data.name);
    return Response.json({ ok: true });
  }
  if (body.action === "department") {
    const department = {
      id: body.id || `department${state.departments.length + 1}`,
      name: body.name,
      code: body.code,
      type: body.type,
      active: body.active,
      classes: body.classes,
      subjects: body.subjects,
    };
    state.departments = [
      ...state.departments.filter((d) => d.id !== department.id),
      department,
    ];
    return Response.json({ ok: true, department });
  }
  if (body.action === "review") {
    state.accounts = state.accounts.map((a) =>
      a.id === body.id ? { ...a, ...body, reviewNote: body.note } : a,
    );
    return Response.json({ ok: true });
  }
  throw new Error(`Unexpected test request: ${url}`);
};
let checks = 0;
const verify = (condition, message) => {
  assert(condition, message);
  console.log("PASS " + message);
  checks++;
};
const dialog = () => document.querySelector("dialog");
const button = (label, scope = dialog() || document) => {
  const found = [...scope.querySelectorAll("button")].find(
    (element) => element.textContent.trim() === label,
  );
  assert(found, `Button missing: ${label}`);
  return found;
};
const click = async (element) => {
  assert(!element.disabled, "Cannot click a disabled control");
  await act(async () => element.click());
};
const change = async (element, value) => {
  assert(element, "Input is present");
  const prototype =
    element.tagName === "SELECT"
      ? dom.window.HTMLSelectElement.prototype
      : element.tagName === "TEXTAREA"
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
  await act(async () => {
    element.dispatchEvent(
      new dom.window.Event(element.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
};
const field = (id) => document.getElementById(id);
const checkbox = (legend, name) => {
  const set = [...dialog().querySelectorAll("fieldset")].find(
    (set) => set.querySelector(":scope > legend")?.textContent === legend,
  );
  const label = [...(set?.querySelectorAll("label") || [])].find(
    (label) => label.textContent.trim() === name,
  );
  assert(label, `Checkbox missing: ${legend} / ${name}`);
  return label.querySelector("input");
};
const render = async (view = "accounts") => {
  await act(async () =>
    root.render(
      createElement(AccessManager, {
        data: school,
        view,
        onChanged: async () => {},
      }),
    ),
  );
};
try {
  await render();
  verify(
    document.body.textContent.includes("No departments have been created yet"),
    "Empty department lists explain the missing setup",
  );
  await click(button("Review", document));
  verify(
    dialog().textContent.includes("No active academic departments available"),
    "Teacher review has an actionable empty-department state",
  );
  await change(field("note"), "Keep this review draft");
  await click(button("Add department"));
  await change(field("departmentName"), "Unsaved draft");
  await click(button("Cancel department"));
  verify(
    field("note").value === "Keep this review draft" &&
      dialog().getAttribute("aria-label").includes("teacher1"),
    "Cancelling department creation retains the account review draft",
  );
  await click(button("Add department"));
  await change(field("departmentName"), "Languages");
  await change(field("departmentCode"), "LANG");
  await click(checkbox("Semester batches", "Semester 1"));
  await click(button("Add subject"));
  await change(field("newSubjectName"), "English");
  await change(field("newSubjectCode"), "ENG");
  await click(button("Save subject"));
  verify(
    checkbox("Subjects", "English").checked &&
      field("departmentName").value === "Languages",
    "First-school subject creation refreshes choices without losing the department draft",
  );
  await click(button("Save department"));
  verify(
    field("departmentId").value === "department1" &&
      field("note").value === "Keep this review draft",
    "New department appears and is selected immediately in the original review",
  );
  verify(
    state.accounts[0].status === "pending",
    "Creating a department does not approve the applicant",
  );
  await click(checkbox("Assigned batches", "Semester 1"));
  await click(checkbox("Assigned subjects", "English"));
  await click(button("Save access decision"));
  verify(
    !dialog() &&
      state.accounts[0].departmentId === "department1" &&
      state.accounts[0].assignedSubjects[0] === "English",
    "Account review submits the selected department and teaching scope",
  );
  await change(document.querySelector('[aria-label="Account group"]'), "staff");
  verify(
    document.querySelector("tbody").textContent.includes("teacher1") &&
      !document.querySelector("tbody").textContent.includes("student1"),
    "Staff assignments includes approved staff and excludes students",
  );

  state.departments.push({
    id: "office1",
    name: "Admissions",
    code: "OFF",
    type: "Office",
    active: true,
    classes: [],
    subjects: [],
  });
  state.departments[0].active = false;
  await click(button("Manage", document));
  verify(
    field("departmentId").value === "department1" &&
      field("departmentId").selectedOptions[0].textContent.includes("inactive"),
    "Inactive assigned departments remain visible instead of appearing blank",
  );
  verify(
    [...field("departmentId").options].find((o) => o.value === "office1")
      .disabled,
    "Office departments are explained and disabled for Teachers",
  );
  await click(button("Edit selected department"));
  await click(
    [...dialog().querySelectorAll("label")]
      .find((l) => l.textContent.includes("Department is active"))
      .querySelector("input"),
  );
  await click(button("Save department"));
  verify(
    !field("departmentId").selectedOptions[0].disabled &&
      checkbox("Assigned batches", "Semester 1").checked,
    "Reactivating a department preserves still-valid teacher assignments",
  );

  // An older request must not overwrite a fresher department list.
  deferredGet = true;
  await click(button("Refresh departments"));
  state.departments.push({
    id: "science",
    name: "Science",
    code: "SCI",
    type: "Academic",
    active: true,
    classes: ["Semester 2"],
    subjects: ["English"],
  });
  await act(async () => window.dispatchEvent(new dom.window.Event("focus")));
  await act(async () => delayed());
  verify(
    [...field("departmentId").options].some((o) => o.value === "science"),
    "Focus refresh and request ordering prevent stale department choices",
  );
  failNextGet = true;
  await click(button("Refresh departments"));
  verify(
    dialog().textContent.includes("Connection failed") &&
      field("departmentId").value === "department1",
    "Refresh failures display an error and preserve the assignment draft",
  );
  await click(button("Refresh departments"));
  verify(
    !dialog().textContent.includes("Connection failed"),
    "Department refresh can recover after a request failure",
  );
  await click(button("Cancel"));
  const before = calls.length;
  await render("departments");
  verify(
    calls.length > before &&
      document.body.textContent.includes("Languages") &&
      document.body.textContent.includes("Admissions"),
    "Switching access sections reloads current departments",
  );
  console.log(`\n${checks} UI regression checks passed in an isolated DOM.`);
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
