import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
const dom = new JSDOM('<div id="root"></div>', {
  url: "http://localhost",
  pretendToBeVisual: true,
});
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
const { createElement, act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { MyStaffAttendance } =
  await import("../frontend/features/attendance/MyStaffAttendance.tsx");
const { StaffAttendanceReport } =
  await import("../frontend/features/attendance/StaffAttendanceReport.tsx");
const { WorkspaceHero } =
  await import("../frontend/components/dashboard/WorkspaceHero.tsx");
const { navigationFor, rolePages } = await import("../lib/access.ts");
const { attendanceTime, attendanceDuration } =
  await import("../lib/staff-attendance.ts");
const root = createRoot(document.getElementById("root"));
const user = {
  id: "teacher",
  name: "BCA Teacher",
  email: "teacher@example.test",
  role: "teacher",
  departmentId: "bca",
  departmentName: "BCA",
  studentId: null,
  assignedClasses: [],
  assignedSubjects: [],
};
const day = "2026-10-13",
  currentMonth = "2026-10";
const record = {
  id: "self-record",
  date: day,
  checkedInAt: day + "T03:30:00Z",
  checkedOutAt: null,
};
let entries = [],
  calls = [],
  checks = 0,
  key = 0,
  today = day,
  failGet = false,
  failPost = false,
  delayedPost,
  delayedRead,
  holdPost = false,
  holdRead = false;
const reportRows = [
  {
    userId: "t1",
    name: "BCA Teacher",
    role: "teacher",
    departmentId: "bca",
    departmentName: "BCA",
    accountStatus: "approved",
    attendance: record,
  },
  {
    userId: "t2",
    name: "Bengali Teacher",
    role: "teacher",
    departmentId: "ben",
    departmentName: "Bengali",
    accountStatus: "approved",
    attendance: {
      ...record,
      id: "other-record",
      checkedOutAt: day + "T11:30:00Z",
    },
  },
  {
    userId: "c1",
    name: "College Clerk",
    role: "clerk",
    departmentId: "",
    departmentName: "",
    accountStatus: "approved",
    attendance: null,
  },
];
globalThis.fetch = async (url, init = {}) => {
  const body = init.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, body });
  const own = (month) => ({
    today,
    month,
    timeZone: "Asia/Kolkata",
    todayEntry: entries.find((row) => row.date === today) || null,
    entries: entries.filter((row) => row.date.startsWith(month)),
  });
  if (body) {
    if (failPost) {
      failPost = false;
      return Response.json(
        { error: "Attendance could not be saved." },
        { status: 503 },
      );
    }
    const save = () => {
      if (body.action === "check-in") entries = [{ ...record, date: today }];
      else
        entries = entries.map((row) => ({
          ...row,
          checkedOutAt: day + "T11:30:00Z",
        }));
      return Response.json(own(currentMonth));
    };
    if (holdPost) {
      holdPost = false;
      return new Promise((resolve) => {
        delayedPost = () => resolve(save());
      });
    }
    return save();
  }
  if (failGet) {
    failGet = false;
    return Response.json(
      { error: "Session unavailable. Sign in and retry." },
      { status: 401 },
    );
  }
  const params = new URL(url, "http://localhost").searchParams;
  const response = url.startsWith("/api/staff-attendance/report")
    ? {
        today,
        date: params.get("date") || today,
        timeZone: "Asia/Kolkata",
        rows: reportRows,
      }
    : own(params.get("month") || today.slice(0, 7));
  if (holdRead) {
    holdRead = false;
    return new Promise((resolve) => {
      delayedRead = () => resolve(Response.json(response));
    });
  }
  return Response.json(response);
};
const verify = (condition, label) => {
  assert.ok(condition, label);
  checks++;
  console.log("PASS " + label);
};
const render = (Component, extra = {}) =>
  act(async () =>
    root.render(createElement(Component, { user, ...extra, key: ++key })),
  );
const text = () => document.body.textContent;
const button = (label) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent.trim() === label,
  );
const click = async (element) => {
  assert.ok(element);
  await act(async () => element.click());
};
const change = async (selector, value) => {
  const element = document.querySelector(selector);
  assert.ok(element, selector);
  const select = element.tagName === "SELECT";
  Object.getOwnPropertyDescriptor(
    select
      ? dom.window.HTMLSelectElement.prototype
      : dom.window.HTMLInputElement.prototype,
    "value",
  ).set.call(element, value);
  await act(async () =>
    element.dispatchEvent(
      new dom.window.Event(select ? "change" : "input", { bubbles: true }),
    ),
  );
};
const dataRows = () => [...document.querySelectorAll("tbody tr")];
try {
  for (const role of Object.keys(rolePages)) {
    const links = navigationFor(role).flatMap((group) =>
      group.items.map((item) => item[0]),
    );
    verify(
      links.includes("my-staff-attendance") === (role !== "student") &&
        links.includes("staff-attendance-report") === (role === "principal"),
      role + " navigation exposes only permitted staff attendance pages",
    );
  }
  await render(WorkspaceHero, { navigate: () => {} });
  verify(
    !!button("My attendance"),
    "Staff dashboard includes a daily attendance shortcut",
  );
  const beforeGuard = calls.length;
  await render(MyStaffAttendance, { user: { ...user, role: "student" } });
  verify(
    calls.length === beforeGuard && !button("Check in for today"),
    "Direct student rendering does not request staff attendance",
  );
  for (const role of ["student", "teacher", "hod", "clerk", "admin"]) {
    await render(StaffAttendanceReport, { user: { ...user, role } });
    verify(
      calls.length === beforeGuard && text().includes("Principal access only"),
      role + " report guard makes no private request",
    );
  }
  await render(MyStaffAttendance);
  verify(
    text().includes("No attendance recorded this month") &&
      !!button("Check in for today") &&
      !button("Check out for today") &&
      text().includes("students and other staff cannot view it"),
    "Staff can distinguish their own empty register and its privacy rules",
  );
  holdPost = true;
  const postsBefore = calls.filter((call) => call.body).length;
  await act(async () => {
    const control = button("Check in for today");
    control.click();
    control.click();
  });
  verify(
    calls.filter((call) => call.body).length === postsBefore + 1 &&
      button("Recording…")?.disabled,
    "Double-click submits one check-in and disables the action while saving",
  );
  const posted = calls.findLast((call) => call.body).body;
  verify(
    JSON.stringify(Object.keys(posted).sort()) ===
      JSON.stringify(["action", "expectedDate"]) && posted.expectedDate === day,
    "Attendance UI submits the server's date guard without editable identity or timestamps",
  );
  await act(async () => delayedPost());
  verify(
    !!button("Check out for today") &&
      text().includes("Your check-in has been recorded.") &&
      dataRows().length === 1,
    "Successful check-in updates today's state and monthly history",
  );
  verify(
    text().includes(attendanceTime(record.checkedInAt)) &&
      attendanceDuration({ ...record, checkedOutAt: day + "T11:30:00Z" }) ===
        "8h 0m",
    "Attendance time and recorded duration use the college timezone",
  );
  failPost = true;
  await click(button("Check out for today"));
  verify(
    text().includes("Attendance could not be saved.") &&
      !!button("Check out for today"),
    "A failed check-out displays an error and keeps the action retryable",
  );
  await click(button("Check out for today"));
  verify(
    text().includes("Your attendance for today is complete.") &&
      !button("Check out for today") &&
      text().includes("8h 0m"),
    "Check-out completes the daily entry and shows its duration",
  );
  await change('input[aria-label="History month"]', "2025-12");
  verify(
    text().includes("No attendance recorded this month") &&
      text().includes("Your attendance for today is complete.") &&
      calls.at(-1).url.endsWith("?month=2025-12"),
    "Past-month history does not change today's check-in state",
  );
  await click(button("This month"));
  verify(
    dataRows().length === 1,
    "This month returns to the current attendance history",
  );
  failGet = true;
  await click(button("Refresh attendance"));
  verify(
    text().includes("Session unavailable") &&
      dataRows().length === 0 &&
      !!document.querySelector('input[aria-label="History month"]') &&
      button("Export my history")?.disabled,
    "Read failure removes stale private data and exports while keeping recovery controls",
  );
  await click(button("Refresh attendance"));
  verify(
    dataRows().length === 1 && !text().includes("Session unavailable"),
    "Personal history recovers after a failed request",
  );
  today = "2026-10-14";
  await act(async () => window.dispatchEvent(new dom.window.Event("focus")));
  verify(
    !!button("Check in for today") && text().includes("14 Oct 2026"),
    "Returning to the tab refreshes the college date and offers a new daily check-in",
  );
  today = day;
  await render(MyStaffAttendance, {
    user: { ...user, id: "principal", role: "principal", name: "Principal" },
  });
  verify(
    text().includes("Private to you") &&
      !text().includes("Principal can review staff attendance"),
    "Principal's personal page states owner-only privacy",
  );
  await render(StaffAttendanceReport, { user: { ...user, role: "principal" } });
  verify(
    dataRows().length === 3 &&
      text().includes("Not marked") &&
      document
        .querySelector('[aria-label="Summary of filtered staff"]')
        .textContent.includes("Attendance recorded2"),
    "Principal report shows daily recorded and unmarked staff totals",
  );
  await change('select[aria-label="Department / office"]', "ben");
  verify(
    dataRows().length === 1 &&
      dataRows()[0].textContent.includes("Bengali Teacher"),
    "Principal filters attendance by department",
  );
  await change('select[aria-label="Department / office"]', "");
  await change('select[aria-label="Attendance status"]', "unmarked");
  verify(
    dataRows().length === 1 &&
      dataRows()[0].textContent.includes("College Clerk"),
    "Not marked filter lists staff without inventing absences",
  );
  await change('select[aria-label="Attendance status"]', "");
  await change('input[aria-label="Find staff"]', "bca");
  verify(
    dataRows().length === 1 &&
      dataRows()[0].textContent.includes("BCA Teacher"),
    "Report search filters staff by name or department",
  );
  await change('input[aria-label="Find staff"]', "not-a-person");
  verify(
    text().includes("No staff match this view") &&
      button("Export filtered report")?.disabled,
    "An empty report search gives clear feedback and disables download",
  );
  await change('input[aria-label="Find staff"]', "");
  await change('input[aria-label="Report date"]', "2026-10-12");
  verify(
    calls.at(-1).url.endsWith("?date=2026-10-12") &&
      text().includes("Daily register · 12 Oct 2026"),
    "Principal can review a different college date",
  );
  await click(button("Today"));
  verify(
    text().includes("Daily register · 13 Oct 2026"),
    "Today returns the Principal report to the server date",
  );
  // Filter requests can complete out of order. A late old response must not win.
  holdRead = true;
  await change('input[aria-label="Report date"]', "2026-10-11");
  await change('input[aria-label="Report date"]', "2026-10-10");
  await act(async () => delayedRead());
  verify(
    text().includes("Daily register · 10 Oct 2026") &&
      !text().includes("Daily register · 11 Oct 2026"),
    "A delayed report response cannot overwrite a newer date selection",
  );
  let exportBlob;
  const oldCreate = URL.createObjectURL,
    oldRevoke = URL.revokeObjectURL;
  const anchorClick = dom.window.HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (blob) => {
    exportBlob = blob;
    return "blob:attendance-export";
  };
  URL.revokeObjectURL = () => {};
  dom.window.HTMLAnchorElement.prototype.click = () => {};
  try {
    await change('input[aria-label="Find staff"]', "bca");
    await click(button("Export filtered report"));
    const csv = await exportBlob.text();
    verify(
      csv.includes("BCA Teacher") &&
        !csv.includes("Bengali Teacher") &&
        !csv.includes("Principal") &&
        csv.includes("IST"),
      "Downloaded report contains only the filtered, authorized rows with timezone labels",
    );
  } finally {
    URL.createObjectURL = oldCreate;
    URL.revokeObjectURL = oldRevoke;
    dom.window.HTMLAnchorElement.prototype.click = anchorClick;
  }
  failGet = true;
  await click(button("Refresh report"));
  verify(
    text().includes("Session unavailable") &&
      dataRows().length === 0 &&
      !button("Export filtered report"),
    "Failed Principal access clears report rows and removes download access",
  );
  console.log(`\n${checks} staff attendance UI checks passed.`);
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
