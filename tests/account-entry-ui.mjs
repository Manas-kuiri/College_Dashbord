import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { staffProfile } from "./staff-fixtures.mjs";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  FormData: dom.window.FormData,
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
const { AccountEntry } = await import("../frontend/features/access/AccountEntry.tsx");
const { AccessManager } = await import("../frontend/features/access/AccessManager.tsx");
const { MyStaffRegistration } =
  await import("../frontend/features/staff/StaffDetails.tsx");
const { navigationFor } = await import("../lib/access.ts");
const root = createRoot(document.getElementById("root"));
const departments = [
  {
    id: "ben",
    name: "Bengali",
    type: "Academic",
    active: 1,
    classes: ["Bengali Semester 1"],
    subjects: ["Bengali"],
  },
  {
    id: "office",
    name: "College Administration",
    type: "Office",
    active: 1,
    classes: [],
    subjects: [],
  },
];
const roles = [
  "teacher",
  "hod",
  "clerk",
  "accountant",
  "librarian",
  "exam_officer",
];
const file = {
  id: "staff-photo",
  filename: "portrait.png",
  kind: "photo",
  mime_type: "image/png",
  size: 68,
};
let rows = [],
  calls = [],
  failSave = false,
  failDetail = false,
  failRefresh = false,
  deferSave = false,
  finishSave,
  page = "",
  key = 0,
  checks = 0;
const accountData = () => ({
  currentUserRole: "principal",
  currentUserId: "principal",
  accounts: rows.map((row) => ({
    ...row,
    createdAt: row.registeredAt,
    staffRegistration: true,
    assignedClasses: ["Bengali Semester 1"],
    assignedSubjects: ["Bengali"],
  })),
  departments,
  classes: ["Bengali Semester 1"],
  subjects: ["Bengali"],
  audit: [],
});
globalThis.fetch = async (url, init = {}) => {
  if (url === "/api/staff-files") {
    calls.push({ url, upload: true });
    return Response.json({ file }, { status: 201 });
  }
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, body });
  if (body) {
    if (failSave) {
      failSave = false;
      return Response.json(
        { error: "Temporary save failure" },
        { status: 409 },
      );
    }
    if (body.action === "create" || body.action === "resubmit") {
      if (deferSave)
        await new Promise((resolve) => {
          finishSave = resolve;
        });
      const row = {
        ...body,
        id: body.id || `staff-${rows.length + 1}`,
        employeeNumber: "RC-EMP-TEST",
        status: "pending",
        departmentName: "Bengali",
        designation: body.profile.details.designation,
        registeredAt: "2026-10-01",
        joiningDate: "",
        reviewNote: "",
        removedAt: null,
        removalReason: "",
        hasProfile: true,
        canEdit: true,
        canRemove: true,
        files: [file],
        revision: 2,
        submittedByName: "College Office",
      };
      rows = [...rows.filter((old) => old.id !== row.id), row];
      return Response.json(
        {
          ok: true,
          id: row.id,
          employeeNumber: row.employeeNumber,
          message: "Principal approval is required before sign-in.",
        },
        { status: 201 },
      );
    }
    if (body.action === "remove") {
      rows = rows.map((row) =>
        row.id === body.id
          ? {
              ...row,
              removedAt: "2026-10-14",
              status: "suspended",
              canEdit: false,
              canRemove: false,
            }
          : row,
      );
      return Response.json({ ok: true });
    }
    if (body.action === "review") {
      rows = rows.map((row) =>
        row.id === body.id ? { ...row, status: body.status } : row,
      );
      return Response.json({ ok: true });
    }
    throw new Error("Unexpected mutation " + JSON.stringify(body));
  }
  if (url.startsWith("/api/staff?id=")) {
    if (failDetail) {
      failDetail = false;
      return Response.json(
        { error: "Registration unavailable" },
        { status: 503 },
      );
    }
    return Response.json(rows[0]);
  }
  if (url === "/api/accounts") return Response.json(accountData());
  assert.equal(url, "/api/staff");
  if (failRefresh) {
    failRefresh = false;
    return Response.json({ error: "Unavailable" }, { status: 503 });
  }
  return Response.json({ roles, departments, staff: rows, canApprove: true });
};
const verify = (condition, message) => {
  assert(condition, message);
  checks++;
  console.log("PASS " + message);
};
const render = async (role = "principal") =>
  act(async () =>
    root.render(
      createElement(AccountEntry, {
        user: { id: role, name: role, role },
        navigate: (p) => (page = p),
        key: ++key,
      }),
    ),
  );
const field = (id) => {
  const found = document.getElementById(id);
  assert(found, `Field missing: ${id}`);
  return found;
};
const button = (label) => {
  const b = [...document.querySelectorAll("button")].find(
    (b) =>
      b.textContent.trim() === label || b.getAttribute("aria-label") === label,
  );
  assert(b, `Button missing: ${label}`);
  return b;
};
const click = async (element) => act(async () => element.click());
const change = async (id, value) => {
  const el = field(id),
    prototype =
      el.tagName === "SELECT"
        ? dom.window.HTMLSelectElement.prototype
        : el.tagName === "TEXTAREA"
          ? dom.window.HTMLTextAreaElement.prototype
          : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(el, value);
  await act(async () =>
    el.dispatchEvent(
      new dom.window.Event(el.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    ),
  );
};
const submit = async () =>
  act(async () =>
    document
      .querySelector("form")
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      ),
  );
try {
  await render();
  await click(button("Accounts & approvals"));
  verify(page === "accounts", "Principal can navigate to approval management");
  await click(button("Register staff"));
  verify(
    ![...field("entryRole").options].some((o) =>
      ["admin", "principal", "student"].includes(o.value),
    ),
    "Registration restricts selectable roles to college staff",
  );
  verify(
    field("entryDepartment").required &&
      ![...field("entryDepartment").options].some((o) => o.value === "office"),
    "Teaching roles require an academic department",
  );
  verify(
    field("dob").required &&
      field("presentAddress-line1").required &&
      field("qualification-0-university").required &&
      !field("bankAccount").required,
    "Registration requires identity, address and qualifications while payroll details are optional",
  );
  await change("entryRole", "clerk");
  verify(
    !!field("computerSkills") &&
      !document.getElementById("specialization") &&
      field("entryDepartment").required &&
      [...field("entryDepartment").options].some((o) => o.value === "office"),
    "Office roles show professional skills and require a department or office",
  );
  await change("entryRole", "teacher");
  await submit();
  verify(
    document.body.textContent.includes("Upload the staff photograph"),
    "Staff form blocks submission without a photo",
  );
  const same = [...document.querySelectorAll("input[type=checkbox]")].find(
    (el) => el.closest("label").textContent.includes("Same as present"),
  );
  await click(same);
  await change("permanentAddress-line1", "Permanent home draft");
  await click(same);
  await click(same);
  verify(
    field("permanentAddress-line1").value === "Permanent home draft",
    "Same-address switching preserves the separate permanent address draft",
  );
  await click(same);
  await click(button("Add qualification"));
  verify(
    !!field("qualification-1-level"),
    "Registration supports multiple qualifications",
  );
  await click(button("Remove qualification 2"));
  await click(button("Add employment"));
  await change("experience-0-employer", "Previous employer");
  const current = [...document.querySelectorAll("input[type=checkbox]")].find(
    (el) => el.closest("label").textContent.includes("Currently employed"),
  );
  await click(current);
  verify(
    !document.getElementById("experience-0-to"),
    "Current employment does not require a past end date",
  );
  await click(button("Remove employment 1"));
  const profile = staffProfile(file.id);
  for (const [id, value] of Object.entries({
    entryName: "New Teacher",
    entryEmail: "teacher@example.test",
    entryPhone: "9876543210",
    entryDepartment: "ben",
    ...profile.details,
  }))
    if (document.getElementById(id)) await change(id, value);
  for (const [key, value] of Object.entries(profile.presentAddress))
    await change(`presentAddress-${key}`, value);
  for (const [key, value] of Object.entries(profile.qualifications[0]))
    await change(`qualification-0-${key}`, value);
  const photo = document.querySelector('input[aria-label="Staff photograph"]');
  Object.defineProperty(photo, "files", {
    value: [
      new dom.window.File(["test image"], "portrait.png", {
        type: "image/png",
      }),
    ],
    configurable: true,
  });
  await act(async () =>
    photo.dispatchEvent(new dom.window.Event("change", { bubbles: true })),
  );
  verify(
    document
      .querySelector('img[alt="Staff photograph preview"]')
      .src.includes("/api/staff-files?id=staff-photo"),
    "Staff photo is uploaded through the private staff endpoint",
  );
  await click(button("Generate password"));
  verify(
    field("entryPassword").value.length === 16 &&
      field("entryPassword").value === field("entryConfirmPassword").value,
    "Registrar can generate matching random temporary credentials",
  );
  await click(button("Hide password"));
  await click(field("staffDeclaration"));
  failSave = true;
  await submit();
  verify(
    field("entryName").value === "New Teacher" &&
      field("bankAccount").value === "123456789012" &&
      document.body.textContent.includes("Temporary save failure"),
    "Failed staff submission preserves complete form and upload references",
  );
  deferSave = true;
  const before = calls.filter((c) => c.body?.action === "create").length;
  await submit();
  await submit();
  verify(
    calls.filter((c) => c.body?.action === "create").length === before + 1,
    "Repeated submit cannot issue a second registration while saving",
  );
  failRefresh = true;
  await act(async () => finishSave());
  deferSave = false;
  const sent = calls.findLast((c) => c.body?.action === "create").body;
  verify(
    sent.profile.photoId === file.id &&
      sent.profile.qualifications.length === 1 &&
      !Object.hasOwn(sent, "status") &&
      !Object.hasOwn(sent, "assignedClasses"),
    "Full form is sent without granting approval or teaching permissions",
  );
  verify(
    !document.querySelector("form") &&
      document.body.textContent.includes("Registration saved. Refresh"),
    "Successful save closes the credential form even if refreshing fails",
  );
  await render("clerk");
  verify(
    document.body.textContent.includes("New Teacher") &&
      !document.body.textContent.includes("Remove account") &&
      !document.body.textContent.includes("Accounts & approvals"),
    "Office sees registrations without approval or removal controls",
  );
  await click(button("View registration"));
  verify(
    document.body.textContent.includes("123456789012") &&
      !!document.querySelector('a[href*="/api/staff-files?"]'),
    "Authorized review displays full submitted details and private document links",
  );
  await click(button("Close dialog"));
  await click(button("Correct & resubmit"));
  verify(
    field("entryName").value === "New Teacher" &&
      field("entryPassword").value === "",
    "Correction preloads registration without exposing its previous password",
  );
  await click(button("Cancel"));
  await render("principal");
  await click(button("Remove account"));
  verify(
    button("Confirm removal").disabled,
    "Principal removal requires explicit confirmation fields",
  );
  await change("staffRemovalReason", "Contract ended");
  await change("staffConfirmEmail", "wrong@example.test");
  verify(
    button("Confirm removal").disabled,
    "Mismatched confirmation email prevents removal",
  );
  await change("staffConfirmEmail", "teacher@example.test");
  failSave = true;
  await submit();
  verify(
    field("staffRemovalReason").value === "Contract ended" &&
      document.body.textContent.includes("Temporary save failure"),
    "Removal failure preserves the Principal's confirmation draft",
  );
  await click(button("Cancel"));
  await act(async () =>
    root.render(
      createElement(AccessManager, {
        key: ++key,
        view: "accounts",
        data: { students: [], records: [] },
        onChanged: async () => {},
      }),
    ),
  );
  failDetail = true;
  await click(button("Review"));
  verify(
    document.body.textContent.includes("Registration unavailable") &&
      button("Save access decision").disabled,
    "A missing full registration blocks Principal approval",
  );
  await click(button("Reload registration"));
  verify(
    document.body.textContent.includes("Test University") &&
      button("Save access decision").disabled,
    "Approval presents the full qualification record before verification",
  );
  const verified = [...document.querySelectorAll("input[type=checkbox]")].find(
    (el) =>
      el.closest("label").textContent.includes("reviewed this registration"),
  );
  await click(verified);
  verify(
    !button("Save access decision").disabled && field("joiningDate").required,
    "Principal must verify documents and confirm joining date",
  );
  await submit();
  const review = calls.findLast((c) => c.body?.action === "review").body;
  verify(
    review.profileRevision === 2 &&
      review.profileVerified === true &&
      !!review.joiningDate,
    "Approval includes the reviewed revision and joining confirmation",
  );
  await render("principal");
  await click(button("Remove account"));
  await change("staffRemovalReason", "Contract ended");
  await change("staffConfirmEmail", "teacher@example.test");
  await submit();
  verify(
    document.body.textContent.includes("Removed") &&
      !document.body.textContent.includes("Remove account"),
    "Removed account is shown in retained history without further removal controls",
  );
  await act(async () =>
    root.render(createElement(MyStaffRegistration, { key: ++key })),
  );
  verify(
    calls.at(-1).url === "/api/staff?id=me" &&
      document.body.textContent.includes("New Teacher"),
    "Staff profile loads only the current user's private registration",
  );
  verify(
    ["principal", "clerk"].every((role) =>
      navigationFor(role).some((g) =>
        g.items.some((i) => i[0] === "account-entry"),
      ),
    ) &&
      [
        "admin",
        "student",
        "teacher",
        "hod",
        "accountant",
        "librarian",
        "exam_officer",
      ].every(
        (role) =>
          !navigationFor(role).some((g) =>
            g.items.some((i) => i[0] === "account-entry"),
          ),
      ),
    "Staff registration navigation is restricted to Principal and College Office",
  );
  await render("teacher");
  verify(
    !document.body.textContent.includes("Register staff") &&
      document.body.textContent.includes("available to the College Office"),
    "Directly rendering the staff register denies unauthorized roles",
  );
  console.log(
    `\n${checks} staff registration UI checks passed in an isolated DOM.`,
  );
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
