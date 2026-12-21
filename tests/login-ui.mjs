import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
let prefersReducedMotion = false;
const listeners = new Set();
dom.window.matchMedia = () => ({
  get matches() {
    return prefersReducedMotion;
  },
  addEventListener: (_, listener) => listeners.add(listener),
  removeEventListener: (_, listener) => listeners.delete(listener),
});
const { createElement, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { Login } = await import("../frontend/features/auth/Login.tsx");
const { roleLabels } = await import("../lib/access.ts");
const root = createRoot(document.getElementById("root"));
let key = 0,
  checks = 0,
  successfulLogins = 0,
  requests = [],
  responseStatus = 200,
  releaseRequest;
let holdRequest = false;
globalThis.fetch = async (url, options) => {
  assert.equal(url, "/api/auth");
  requests.push(JSON.parse(options.body));
  if (holdRequest)
    await new Promise((resolve) => {
      releaseRequest = resolve;
    });
  return Response.json(
    responseStatus === 200
      ? { ok: true }
      : { error: "Check your college-issued credentials." },
    { status: responseStatus },
  );
};
const check = (value, label) => {
  assert.ok(value, label);
  checks++;
  console.log("PASS " + label);
};
const render = async (extra = {}) =>
  act(async () =>
    root.render(
      createElement(Login, {
        key: ++key,
        onLogin: () => {
          successfulLogins++;
        },
        ...extra,
      }),
    ),
  );
const click = async (element) => {
  assert.ok(element);
  await act(async () => element.click());
};
const change = async (id, value) => {
  const element = document.getElementById(id);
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
  await click(
    [
      ...document.querySelectorAll(
        '[aria-label="Quick role selection"] button',
      ),
    ].find((button) => button.textContent.includes("Student")),
  );
  check(
    document.getElementById("login-role").value === "student" &&
      document.getElementById("login-email").type === "text" &&
      document
        .getElementById("student-login-help")
        .textContent.includes("Student Login IDs"),
    "Student shortcut preserves both admission-email and legacy-ID login",
  );
  for (const role of Object.keys(roleLabels)) {
    await change("login-role", role);
    await change(
      "login-email",
      role === "student" ? "RC-STU-EXISTING" : `${role}@example.test`,
    );
    await change("login-password", "Example-Password-2026");
    await submit();
    assert.equal(requests.at(-1).role, role);
    assert.equal(requests.at(-1).password, "Example-Password-2026");
    assert.equal(requests.at(-1).action, "login");
    assert.equal(document.getElementById("login-password").value, "");
  }
  check(
    successfulLogins === 9,
    "All nine roles submit through the existing auth API and clear the password after success",
  );
  await change("login-password", "Visible-Test-Password");
  await click(document.querySelector('[aria-label="Show password"]'));
  check(
    document.getElementById("login-password").type === "text" &&
      document.getElementById("login-password").value ===
        "Visible-Test-Password",
    "Show password preserves the entered value",
  );
  await click(document.querySelector('[aria-label="Hide password"]'));
  check(
    document.getElementById("login-password").type === "password",
    "Hide password restores masking",
  );
  const credentialsBeforePhotoChange = {
    role: document.getElementById("login-role").value,
    email: document.getElementById("login-email").value,
    password: document.getElementById("login-password").value,
    requests: requests.length,
  };
  await click(
    [
      ...document.querySelectorAll(
        '[aria-label="Choose campus photograph"] button',
      ),
    ].find((button) => button.textContent.includes("College entrance")),
  );
  check(
    document
      .querySelector(".rc-login-backdrop img")
      .src.endsWith("raghunathpur-college-entrance.jpg") &&
      document.getElementById("login-role").value ===
        credentialsBeforePhotoChange.role &&
      document.getElementById("login-email").value ===
        credentialsBeforePhotoChange.email &&
      document.getElementById("login-password").value ===
        credentialsBeforePhotoChange.password &&
      requests.length === credentialsBeforePhotoChange.requests,
    "Changing the full-screen campus photo preserves credentials and does not submit the form",
  );
  responseStatus = 401;
  await submit();
  check(
    document
      .querySelector('[role="alert"]')
      .textContent.includes("college-issued credentials") &&
      successfulLogins === 9 &&
      !document.querySelector("fieldset").disabled,
    "An auth failure displays feedback and allows a retry without navigating",
  );
  responseStatus = 200;
  holdRequest = true;
  const before = requests.length;
  await submit();
  await submit();
  check(
    requests.length === before + 1 &&
      document.querySelector("fieldset").disabled &&
      document.querySelector('[type="submit"]').disabled,
    "Pending sign-in locks credentials and prevents duplicate requests",
  );
  holdRequest = false;
  await act(async () => releaseRequest());
  check(
    successfulLogins === 10 && !document.querySelector("fieldset").disabled,
    "Successful pending login calls the authenticated callback once",
  );
  await click(
    document.querySelector('[aria-controls="login-support-details"]'),
  );
  check(
    document
      .getElementById("login-support-details")
      .textContent.includes("college office") &&
      !document.querySelector('input[autocomplete="new-password"]'),
    "Login help explains the college recovery process without exposing registration",
  );
  const plan = [
    ...document.querySelectorAll('[aria-label="Explore your portal"] button'),
  ].find((button) => button.textContent.includes("Plan"));
  await click(plan);
  check(
    plan.getAttribute("aria-pressed") === "true" &&
      document
        .getElementById("campus-highlight")
        .textContent.includes("college holidays"),
    "Campus feature buttons update their accessible detail panel",
  );
  await click(document.querySelector('[aria-label="Pause animations"]'));
  check(
    document.querySelector(".college-login").dataset.motion === "off",
    "Animations can be paused independently of the login form",
  );
  await click(document.querySelector('[aria-label="Enable animations"]'));
  await act(async () => {
    prefersReducedMotion = true;
    listeners.forEach((listener) => listener());
  });
  check(
    document.querySelector(".college-login").dataset.motion === "off" &&
      document.querySelector(
        '[aria-label="Reduced motion enabled by your device"]',
      ).disabled,
    "Device reduced-motion changes override animation preferences",
  );
  await render({ loginEnabled: false });
  check(
    !document.querySelector("form") &&
      document.body.textContent.includes("Principal’s office") &&
      document.querySelector('img[alt="Raghunathpur College emblem"]'),
    "Unconfigured login remains closed while displaying the college identity",
  );
  console.log(
    `\n${checks} login UI regression checks passed in an isolated DOM.`,
  );
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
