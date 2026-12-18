import { isSchoolClass } from "./college-catalog";
import type { Field, Module, SchoolData } from "./types";
import {
  eventCategories,
  progressActivities,
  progressStatuses,
} from "./campus";
export const collegeName = "Raghunathpur College";
const f = (
  key: string,
  label: string,
  type: Field["type"] = "text",
  options?: string[],
  required = true,
): Field => ({ key, label, type, options, required });
const module = (
  title: string,
  singular: string,
  description: string,
  fields: Field[],
  columns: string[],
): Module => ({ title, singular, description, fields, columns });
export const collegeModules: Record<string, Module> = {
  "daily-progress": module(
    "Daily progress",
    "Progress update",
    "Record individual classwork, presentations, practical work and feedback for each student.",
    [
      f("studentId", "Student", "select"),
      f("className", "Semester batch", "select"),
      f("subject", "Subject", "select"),
      f("date", "Date", "date"),
      f("activity", "Activity", "select", progressActivities),
      f("topic", "Topic / task"),
      { ...f("completion", "Completion (%)", "number"), min: 0, max: 100 },
      f("status", "Progress status", "select", progressStatuses),
      f("feedback", "Teacher feedback", "textarea"),
      f("nextSteps", "Next steps", "textarea", undefined, false),
    ],
    [
      "studentId",
      "date",
      "subject",
      "activity",
      "topic",
      "completion",
      "status",
    ],
  ),
  programmes: module(
    "Programmes & courses",
    "Programme",
    "Configure each department’s programmes and semester structure. Starter durations are editable; confirm the curriculum and academic year before admissions.",
    [
      f("name", "Programme name"),
      f("code", "Programme code"),
      f("departmentId", "Department", "select", undefined, false),
      f("level", "Level", "select", [
        "Undergraduate",
        "Postgraduate",
        "Diploma",
        "Certificate",
      ]),
      { ...f("semesters", "Number of semesters", "number"), min: 1, max: 12 },
      f("status", "Status", "select", ["Active", "Inactive"]),
    ],
    ["name", "code", "departmentId", "level", "semesters", "status"],
  ),
  cohorts: module(
    "Semester batches",
    "Batch",
    "Create a distinct batch for each programme, semester and admission year. Batch names remain stable after creation.",
    [
      f("name", "Batch name"),
      f("programmeId", "Programme", "select"),
      { ...f("semester", "Semester", "number"), min: 1, max: 12 },
      f("session", "Academic year"),
      f("section", "Section", "text", undefined, false),
      f("status", "Status", "select", ["Active", "Inactive"]),
    ],
    ["name", "programmeId", "semester", "session", "status"],
  ),
  timetable: module(
    "Class timetable",
    "Timetable entry",
    "Schedule teaching periods. Conflicting batch, room or faculty bookings are blocked.",
    [
      f("className", "Semester batch", "select"),
      f("subject", "Subject", "select"),
      f("teacherId", "Faculty member", "select"),
      f("day", "Day", "select", [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
      ]),
      f("start", "Start time (HH:MM)"),
      f("end", "End time (HH:MM)"),
      f("room", "Room"),
    ],
    ["day", "start", "end", "className", "subject", "teacherId", "room"],
  ),
  assignments: module(
    "Assignments",
    "Assignment",
    "Publish coursework for a batch and subject. Students submit answers in My coursework.",
    [
      f("title", "Title"),
      f("className", "Semester batch", "select"),
      f("subject", "Subject", "select"),
      f("instructions", "Instructions", "textarea"),
      f("dueDate", "Due date", "date"),
      { ...f("maxScore", "Maximum score", "number"), min: 1, max: 1000 },
    ],
    ["title", "className", "subject", "dueDate", "maxScore"],
  ),
  books: module(
    "Library catalogue",
    "Book",
    "Maintain titles and physical copy counts. Loans are managed in Library circulation.",
    [
      f("title", "Title"),
      f("author", "Author"),
      f("isbn", "ISBN / catalogue code"),
      { ...f("copies", "Total copies", "number"), min: 1, max: 10000 },
      f("shelf", "Shelf"),
      f("category", "Category", "text", undefined, false),
    ],
    ["title", "author", "isbn", "copies", "shelf"],
  ),
  scholarships: module(
    "Scholarships",
    "Scholarship",
    "Publish funding opportunities and eligibility. Students apply through Student services.",
    [
      f("title", "Scheme name"),
      f("eligibility", "Eligibility", "textarea"),
      f("amount", "Indicative award (₹)", "number"),
      f("deadline", "Application deadline", "date"),
      f("status", "Status", "select", ["Open", "Closed"]),
    ],
    ["title", "amount", "deadline", "status"],
  ),
  placements: module(
    "Career & placement",
    "Opportunity",
    "Publish internships and recruitment opportunities. Applications are reviewed through Student services.",
    [
      f("title", "Opportunity title"),
      f("company", "Organisation"),
      f("type", "Opportunity type", "select", [
        "Internship",
        "Job",
        "Training",
      ]),
      f("eligibility", "Eligibility", "textarea"),
      f("deadline", "Application deadline", "date"),
      f("status", "Status", "select", ["Open", "Closed"]),
    ],
    ["title", "company", "type", "deadline", "status"],
  ),
  events: module(
    "Events & functions",
    "Event",
    "Record college events, examinations, seminars and holidays.",
    [
      f("title", "Event title"),
      f("category", "Category", "select", eventCategories),
      f("date", "Date", "date"),
      f("endDate", "End date", "date", undefined, false),
      f("startTime", "Start time", "text", undefined, false),
      f("endTime", "End time", "text", undefined, false),
      f("venue", "Venue", "text", undefined, false),
      f("details", "Details", "textarea"),
      f("audience", "Audience", "select", ["All", "Students", "Staff"]),
      f("departmentId", "Department", "select", undefined, false),
      f("organizer", "Organizer", "text", undefined, false),
      f(
        "status",
        "Publication status",
        "select",
        ["Published", "Cancelled"],
        false,
      ),
    ],
    ["title", "category", "date", "venue", "audience"],
  ),
  hostel: module(
    "Hostel rooms",
    "Room",
    "Manage room capacity. Allocate and release places under Campus allocations.",
    [
      f("name", "Room number / name"),
      f("building", "Building"),
      { ...f("capacity", "Capacity", "number"), min: 1, max: 100 },
      f("status", "Status", "select", ["Available", "Unavailable"]),
    ],
    ["name", "building", "capacity", "status"],
  ),
  transport: module(
    "Transport routes",
    "Route",
    "Manage routes and seat capacity. Allocate students under Campus allocations.",
    [
      f("name", "Route name"),
      f("vehicle", "Vehicle registration"),
      f("stops", "Stops", "textarea"),
      { ...f("capacity", "Seats", "number"), min: 1, max: 100 },
      f("status", "Status", "select", ["Available", "Unavailable"]),
    ],
    ["name", "vehicle", "capacity", "status"],
  ),
  inventory: module(
    "Assets & inventory",
    "Asset",
    "Maintain the college’s equipment and asset register.",
    [
      f("name", "Asset name"),
      f("code", "Asset code"),
      f("location", "Location"),
      { ...f("quantity", "Quantity", "number"), min: 0, max: 100000 },
      f("condition", "Condition", "select", ["Good", "Maintenance", "Retired"]),
      f("note", "Notes", "textarea", undefined, false),
    ],
    ["name", "code", "location", "quantity", "condition"],
  ),
};
export const collegeNavigation = [
  {
    label: "COLLEGE ACADEMICS",
    items: [
      ["programmes", "Programmes & courses", "GraduationCap"],
      ["cohorts", "Semester batches", "Layers"],
      ["timetable", "Class timetable", "CalendarDays"],
      ["assignments", "Assignments", "BookOpen"],
      ["coursework", "Coursework & grading", "ClipboardCheck"],
      ["daily-progress", "Daily progress", "TrendingUp"],
    ],
  },
  {
    label: "STUDENT SERVICES",
    items: [
      ["services", "Applications & approvals", "FileCheck"],
      ["scholarships", "Scholarships", "BadgeIndianRupee"],
      ["placements", "Career & placement", "BriefcaseBusiness"],
      ["calendar", "College calendar", "CalendarDays"],
      ["events", "Events & functions", "PartyPopper"],
    ],
  },
  {
    label: "CAMPUS",
    items: [
      ["books", "Library catalogue", "Library"],
      ["library", "Library circulation", "BookMarked"],
      ["hostel", "Hostel rooms", "Building"],
      ["transport", "Transport routes", "Bus"],
      ["allocations", "Campus allocations", "BedDouble"],
      ["inventory", "Assets & inventory", "Package"],
    ],
  },
];
export const requestTypes = [
  "Leave",
  "College leaving",
  "Certificate",
  "Grievance",
  "Scholarship",
  "Placement",
] as const;
export type RequestType = (typeof requestTypes)[number];
export const requestStatuses = [
  "Submitted",
  "In review",
  "Approved",
  "Rejected",
  "Fulfilled",
  "Withdrawn",
] as const;
export function batchOptions(data: SchoolData): string[] {
  return [
    ...new Set([
      ...(data.classOptions || []),
      ...data.records
        .filter((r) => r.kind === "cohorts")
        .map((r) => String(r.data.name)),
      ...data.students.map((s) => s.class_name),
    ]),
  ]
    .filter((name) => !isSchoolClass(name))
    .sort();
}
