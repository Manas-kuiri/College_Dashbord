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
const { DailyProgress } =
  await import("../frontend/features/progress/DailyProgress.tsx");
const { CollegeCalendar } =
  await import("../frontend/features/campus/CollegeCalendar.tsx");
const { CollegeEvents } = await import("../frontend/features/campus/CollegeEvents.tsx");
const { CalendarEntryForm } =
  await import("../frontend/features/campus/CalendarEntryForm.tsx");
const { navigationFor } = await import("../lib/access.ts");
const { today } = await import("../lib/utils.ts");
const root = createRoot(document.getElementById("root"));
const day = today(),
  nextMonth = "2028-02";
const student = {
  id: "student-user",
  studentId: "s1",
  name: "Student One",
  role: "student",
  departmentId: null,
  assignedClasses: [],
  assignedSubjects: [],
};
const hod = {
  ...student,
  id: "hod-user",
  name: "BCA HOD",
  role: "hod",
  studentId: null,
  departmentId: "bca",
  departmentName: "BCA",
  assignedClasses: ["BCA Semester 1"],
  assignedSubjects: ["Computing"],
};
const event = (id, data) => ({
  id,
  kind: "events",
  data: {
    title: id,
    category: "Cultural",
    date: day,
    endDate: day,
    audience: "All",
    details: "Join the college programme.",
    organizer: "College committee",
    venue: "Auditorium",
    ...data,
  },
});
const data = {
  students: [
    {
      id: "s1",
      name: "Student One",
      class_name: "BCA Semester 1",
      roll: "001",
      status: "Active",
    },
    {
      id: "s2",
      name: "Other Student",
      class_name: "BCA Semester 1",
      roll: "002",
      status: "Active",
    },
  ],
  departments: [
    {
      id: "bca",
      name: "BCA",
      type: "Academic",
      active: true,
      classes: ["BCA Semester 1"],
      subjects: ["Computing"],
    },
  ],
  payments: [],
  attendance: [
    {
      id: "a1",
      student_id: "s1",
      date: day,
      status: "Late",
      updated_by_name: "Class teacher",
    },
  ],
  records: [
    {
      id: "p1",
      kind: "daily-progress",
      data: {
        studentId: "s1",
        className: "BCA Semester 1",
        subject: "Computing",
        date: day,
        activity: "Presentation",
        topic: "Database presentation",
        completion: 80,
        status: "On track",
        feedback: "Clear explanation.",
        nextSteps: "Add references.",
        updatedByName: "BCA HOD",
      },
    },
    {
      id: "p2",
      kind: "daily-progress",
      data: {
        studentId: "s2",
        className: "BCA Semester 1",
        date: day,
        topic: "Private classmate feedback",
      },
    },
    event("Annual function", {}),
    event("Cancelled seminar", { category: "Seminar", status: "Cancelled" }),
    event("Past function", { date: "2000-01-01", endDate: "2000-01-01" }),
    event("Department holiday", {
      category: "Holiday",
      date: "2028-02-28",
      endDate: "2028-03-01",
      departmentId: "bca",
    }),
  ],
};
let key = 0,
  checks = 0,
  calls = [],
  failSave = false;
const verify = (condition, label) => {
  assert.ok(condition, label);
  checks++;
  console.log("PASS " + label);
};
const props = {
  user: student,
  data,
  mutate: async (body) => {
    if (failSave) throw new Error("Please try again");
    calls.push(body);
    return { ok: true };
  },
  navigate: () => {},
};
const render = async (Component, extra = {}) =>
  act(async () =>
    root.render(createElement(Component, { ...props, ...extra, key: ++key })),
  );
const button = (text) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent.trim() === text,
  );
const click = async (element) => {
  assert.ok(element, "Expected button exists");
  await act(async () => element.click());
};
const change = async (element, value) => {
  assert.ok(element, "Expected input exists");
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
const submit = async () =>
  act(async () =>
    document
      .querySelector("form")
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      ),
  );
try {
  await render(DailyProgress);
  verify(
    document.body.textContent.includes("Database presentation") &&
      document.body.textContent.includes("80% complete") &&
      document.body.textContent.includes("Clear explanation."),
    "Student sees daily activity, completion and feedback",
  );
  verify(
    !document.body.textContent.includes("Private classmate feedback") &&
      !document.body.textContent.includes("Other Student"),
    "Student UI limits daily progress to the signed-in student",
  );
  verify(
    !button("Add progress") &&
      !button("Edit progress") &&
      !button("Mark attendance"),
    "Student progress is read-only",
  );
  verify(
    document
      .querySelector('[aria-label="Monthly attendance summary"]')
      .textContent.includes("100%"),
    "Late counts toward monthly attendance rate",
  );
  verify(
    document.body.textContent.includes("Class teacher") &&
      document.body.textContent.includes("Add references."),
    "Attendance updater and next steps are shown",
  );
  await change(document.querySelector('input[type="date"]'), "2026-01-01");
  verify(
    document
      .querySelector(".progress-attendance")
      .textContent.includes("Not marked") &&
      !document
        .querySelector(".progress-attendance")
        .textContent.includes("Absent"),
    "An unmarked day is never labelled absent",
  );
  verify(
    document
      .querySelector('[aria-label="Monthly attendance summary"]')
      .textContent.includes("—"),
    "No recorded attendance shows no percentage instead of zero percent",
  );
  await render(DailyProgress, { user: hod });
  await click(button("Add progress"));
  verify(
    document.getElementById("subject").options.length === 2 &&
      document.querySelector('dialog input[type="date"]').max === day,
    "Faculty progress form offers assigned subjects and blocks future dates",
  );
  await change(document.getElementById("topic"), "Practical assessment");
  await change(document.getElementById("feedback"), "Complete the exercises.");
  await change(document.getElementById("status"), "Completed");
  verify(
    document.getElementById("completion").value === "100",
    "Completed status fills full task completion",
  );
  failSave = true;
  await submit();
  verify(
    document.querySelector('[role="alert"]').textContent ===
      "Please try again" &&
      document.getElementById("topic").value === "Practical assessment",
    "A failed progress save preserves the form and displays its error",
  );
  failSave = false;
  await submit();
  verify(
    calls.at(-1).kind === "daily-progress" &&
      calls.at(-1).data.studentId === "s1" &&
      !document.querySelector("dialog"),
    "Faculty saves an update for the selected student",
  );
  await click(button("Edit progress"));
  verify(
    [...document.querySelectorAll("dialog input[readonly]")].length === 3,
    "Progress edit preserves date, subject and activity identity",
  );

  await render(CollegeCalendar);
  verify(
    document.querySelectorAll("[data-calendar-day]").length === 42 &&
      !!document.querySelector('[aria-current="date"]'),
    "Calendar renders six full weeks and highlights today",
  );
  verify(
    !button("Add entry") && !button("Add holiday") && !button("Edit entry"),
    "Student calendar exposes no publishing controls",
  );
  await change(
    document.querySelector('[aria-label="Calendar month"]'),
    nextMonth,
  );
  verify(
    document.body.textContent.includes("February 2028") &&
      !!document.querySelector('[data-calendar-day="2028-02-29"]'),
    "Month picker supports leap-year February",
  );
  await click(document.querySelector('[data-calendar-day="2028-02-29"]'));
  verify(
    document
      .querySelector(".campus-agenda")
      .textContent.includes("Department holiday") &&
      document.querySelector(".campus-agenda").textContent.includes("BCA"),
    "Selected leap day shows a spanning department holiday",
  );
  await click(document.querySelector('[aria-label="Next month"]'));
  verify(
    document.querySelector('[aria-label="Calendar month"]').value === "2028-03",
    "Next month navigation updates the calendar",
  );
  await click(button("Today"));
  verify(
    document.querySelector('[aria-label="Calendar month"]').value ===
      day.slice(0, 7) &&
      document.querySelector('[aria-pressed="true"]').dataset.calendarDay ===
        day,
    "Today returns both the month and selected date",
  );
  verify(
    !document
      .querySelector(".campus-agenda")
      .textContent.includes("Cancelled seminar"),
    "Cancelled entries are hidden from the calendar by default",
  );
  await click(document.querySelector('input[type="checkbox"]'));
  verify(
    document
      .querySelector(".campus-agenda")
      .textContent.includes("Cancelled seminar"),
    "Calendar can display cancelled entries with their status",
  );
  await render(CollegeCalendar, { user: hod });
  await click(button("Add holiday"));
  verify(
    document.querySelector('[aria-label="Visibility scope"]').disabled &&
      document.querySelector('[aria-label="Visibility scope"]').value === "bca",
    "HOD holiday form fixes visibility to the HOD's department",
  );
  verify(
    document.getElementById("category").value === "Holiday" &&
      !document.querySelector('dialog input[type="time"]'),
    "Holiday creation starts with an all-day holiday",
  );
  await change(document.getElementById("title"), "Department closure");
  await change(
    document.getElementById("details"),
    "Department closed for maintenance.",
  );
  await submit();
  verify(
    calls.at(-1).kind === "events" &&
      calls.at(-1).data.departmentId === "bca" &&
      calls.at(-1).data.category === "Holiday",
    "HOD holiday submission carries the department scope",
  );
  await render(CalendarEntryForm, {
    user: { ...hod, role: "clerk" },
    day,
    onClose: () => {},
  });
  verify(
    ![...document.getElementById("category").options].some(
      (option) => option.value === "Holiday",
    ),
    "Office publishing form does not offer holidays",
  );

  await render(CollegeEvents);
  verify(
    document
      .querySelector(".campus-event-grid")
      .textContent.includes("Annual function") &&
      document
        .querySelector(".campus-event-grid")
        .textContent.includes("College committee") &&
      document
        .querySelector(".campus-event-grid")
        .textContent.includes("Auditorium"),
    "Student events show function, organizer and venue",
  );
  verify(
    !document
      .querySelector(".campus-event-grid")
      .textContent.includes("Department holiday") &&
      !document
        .querySelector(".campus-event-grid")
        .textContent.includes("Past function"),
    "Upcoming events exclude holidays and finished functions",
  );
  await change(document.querySelector("select"), "Past");
  verify(
    document
      .querySelector(".campus-event-grid")
      .textContent.includes("Past function"),
    "Students can browse past functions",
  );
  await change(document.querySelector("select"), "Cancelled");
  verify(
    document
      .querySelector(".campus-event.cancelled")
      .textContent.includes("Cancelled seminar"),
    "Cancelled functions remain identifiable in their own view",
  );
  await change(document.querySelector('input[type="search"]'), "Missing event");
  verify(
    document.body.textContent.includes("No matching events"),
    "Event search has a clear empty result state",
  );
  for (const role of [
    "admin",
    "principal",
    "teacher",
    "hod",
    "clerk",
    "accountant",
    "librarian",
    "exam_officer",
    "student",
  ]) {
    const pages = navigationFor(role).flatMap((group) =>
      group.items.map((item) => item[0]),
    );
    assert.ok(
      pages.includes("calendar") && pages.includes("events"),
      role + " navigation exposes calendar and events",
    );
  }
  verify(
    true,
    "All nine role dashboards include calendar and events navigation",
  );
  console.log(
    `\n${checks} campus UI regression checks passed in an isolated DOM.`,
  );
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
