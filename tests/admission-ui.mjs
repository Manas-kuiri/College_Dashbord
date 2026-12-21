import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { admissionProfile } from "./admission-fixtures.mjs";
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
const { createElement, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { StudentRegistration } =
  await import("../frontend/features/admissions/StudentRegistration.tsx");
const { StudentDetails } =
  await import("../frontend/features/admissions/StudentDetails.tsx");
const root = createRoot(document.getElementById("root"));
const school = {
  students: [],
  records: [],
  payments: [],
  attendance: [],
  classOptions: ["Semester 1"],
};
let calls = [],
  saved,
  failSave = false,
  done = false;
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url, init });
  return Response.json(
    init.method === "POST"
      ? {
          file: {
            id: "uploaded-photo",
            kind: "photo",
            filename: "portrait.png",
            mime_type: "image/png",
            size: 68,
          },
        }
      : { files: [] },
    { status: init.method === "POST" ? 201 : 200 },
  );
};
const credentials = {
  loginId: "student.draft@gmail.com",
  password: "SjP4q6W8a9R3t2Lm",
  studentName: "Student Draft",
  admissionNumber: "RC-NEW",
  status: "approved",
};
const props = {
  data: school,
  canManageAccess: false,
  onDone: () => {
    done = true;
  },
  mutate: async (body) => {
    saved = body;
    if (failSave) throw new Error("Temporary save failure");
    return { credentials };
  },
};
let checks = 0,
  key = 0;
const verify = (condition, message) => {
  assert(condition, message);
  checks++;
  console.log("PASS " + message);
};
const render = async (Component, p) =>
  act(async () => root.render(createElement(Component, { ...p, key: ++key })));
const field = (id) => document.getElementById(id);
const button = (label) => {
  const b = [...document.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === label,
  );
  assert(b, `Missing button ${label}`);
  return b;
};
const click = async (element) => act(async () => element.click());
const change = async (id, value) => {
  const e = field(id);
  assert(e, `Missing field ${id}`);
  const prototype =
    e.tagName === "SELECT"
      ? dom.window.HTMLSelectElement.prototype
      : e.tagName === "TEXTAREA"
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(e, value);
  await act(async () =>
    e.dispatchEvent(
      new dom.window.Event(e.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    ),
  );
};
const submit = () =>
  act(async () =>
    document
      .querySelector("form")
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      ),
  );
try {
  await render(StudentRegistration, props);
  verify(
    field("email").required &&
      field("email").type === "email" &&
      field("email").closest("label").textContent.includes("login ID") &&
      document.body.textContent.includes("16-character temporary password"),
    "Admission requires a student email as the login ID and explains the generated password",
  );
  verify(
    field("dob").required &&
      field("presentAddress_line1").required &&
      field("qualification_0_board").required,
    "New registration marks personal, address and academic essentials as required",
  );
  verify(
    !field("category").required &&
      !field("medicalNotes").required &&
      !field("fatherName").required,
    "Supporting and sensitive details remain optional",
  );
  await submit();
  verify(
    !saved &&
      document.body.textContent.includes("Upload the student photograph"),
    "Registration form blocks a new admission without a photograph",
  );
  const same = [...document.querySelectorAll("input[type=checkbox]")].find(
    (i) => i.closest("label").textContent.includes("Permanent address"),
  );
  await click(same);
  await change("permanentAddress_line1", "Permanent home");
  await click(same);
  await click(same);
  verify(
    field("permanentAddress_line1").value === "Permanent home",
    "Switching same-address on and off preserves the separately entered address",
  );
  await change("guardian", "Guardian Person");
  await change("phone", "9876543211");
  await change("guardianRelation", "Mother");
  await click(button("Use guardian as emergency contact"));
  verify(
    field("emergencyName").value === "Guardian Person" &&
      field("emergencyPhone").value === "9876543211",
    "Guardian details can populate emergency contact fields",
  );
  await click(button("Add qualification"));
  verify(
    Boolean(field("qualification_1_institution")),
    "Office can add multiple completed qualifications",
  );
  await click(button("Remove qualification"));
  const photo = document.querySelector(
    'input[aria-label="Student photograph"]',
  );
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
    calls.at(-1).url === "/api/student-files" &&
      document
        .querySelector('img[alt="Student photograph preview"]')
        .getAttribute("src")
        .includes("uploaded-photo"),
    "Photograph selection uploads the file and shows a private preview",
  );
  failSave = true;
  await change("name", "Student Draft");
  await submit();
  verify(
    saved.data.profile.photoId === "uploaded-photo" &&
      field("name").value === "Student Draft" &&
      !done &&
      document.body.textContent.includes("Temporary save failure"),
    "Save failures retain the complete registration draft and uploaded photo reference",
  );
  failSave = false;
  await submit();
  verify(
    !done &&
      document.body.textContent.includes(credentials.loginId) &&
      !document.querySelector("form"),
    "Successful Office admission displays the student's email login ID before leaving the form",
  );
  verify(
    !Object.hasOwn(saved.data, "password") &&
      !document.body.textContent.includes(credentials.password),
    "Office does not choose student passwords and the generated password starts hidden",
  );
  await click(button("Show password"));
  verify(
    document.body.textContent.includes(credentials.password) &&
      document.body.textContent.includes("Active — ready to sign in"),
    "Office can reveal the one-time password with immediate access status",
  );
  let slip;
  URL.createObjectURL = (blob) => {
    slip = blob;
    return "blob:test-slip";
  };
  URL.revokeObjectURL = () => {};
  dom.window.HTMLAnchorElement.prototype.click = function () {
    assert.equal(this.download, credentials.admissionNumber + "-login.txt");
  };
  await click(button("Download login slip"));
  verify(
    (await slip.text()).includes(credentials.password) &&
      (await slip.text()).includes(
        "Student Login ID (email): " + credentials.loginId,
      ) &&
      (await slip.text()).includes("first sign-in") &&
      (await slip.text()).includes("http://localhost"),
    "Downloadable login slip contains the individual credentials and portal address",
  );
  await click(button("Done"));
  verify(
    done,
    "Office leaves the successful admission after handing over the login slip",
  );

  const student = {
    id: "legacy",
    name: "Existing Student",
    class_name: "Semester 1",
    roll: "RC-001",
    guardian: "Guardian",
    phone: "",
    email: "existing@example.com",
    total_fee: 50000,
    paid: 0,
    status: "Active",
    profile: {},
  };
  await render(StudentRegistration, { ...props, student });
  verify(
    !field("email") &&
      !field("className") &&
      !field("totalFee") &&
      !field("status"),
    "Clerk profile editing keeps administrator-only account and fee fields hidden",
  );
  verify(
    !field("dob").required &&
      document.body.textContent.includes("completed gradually"),
    "Legacy student records can be enriched without requiring all new fields at once",
  );
  await render(StudentDetails, {
    student: { ...student, profile: admissionProfile("photo-id"), files: [] },
  });
  verify(
    document.body.textContent.includes("12 College Road") &&
      document.body.textContent.includes("Example Test School") &&
      document.querySelector('img[alt="Existing Student photograph"]'),
    "Student profile displays saved photograph, addresses and previous qualifications",
  );
  console.log(
    `\n${checks} student admission UI checks passed in an isolated DOM.`,
  );
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
