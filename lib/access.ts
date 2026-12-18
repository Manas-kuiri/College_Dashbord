import { workModules } from "./workspace";
import type { Role } from "./types";
import { adminNavigation, studentNavigation } from "./config";
import { collegeModules, collegeNavigation } from "./college";
export const roleLabels: Record<Role, string> = {
  admin: "Super Administrator",
  principal: "Principal · College Administrator",
  hod: "Head of Department",
  teacher: "Faculty / Teacher",
  clerk: "College Office",
  accountant: "Accounts Officer",
  librarian: "Librarian",
  exam_officer: "Examination Officer",
  student: "Student",
};
export const accountRoles: Role[] = [
  "student",
  "teacher",
  "hod",
  "clerk",
  "accountant",
  "librarian",
  "exam_officer",
  "principal",
];
export const academicRoles: Role[] = ["teacher", "hod"];
export const leadershipRoles: Role[] = ["admin", "principal"];
export const isCollegeAdmin = (role: Role) => leadershipRoles.includes(role);
export const financeRoles: Role[] = [
  "admin",
  "principal",
  "clerk",
  "accountant",
];
const shared = [
  "dashboard",
  "services",
  "events",
  "calendar",
  "books",
  "library",
  "programmes",
  "cohorts",
  "scholarships",
  "placements",
  "profile",
  "password",
  "notices",
];
const academics = [
  "roster",
  "attendance",
  "attendance-report",
  "marks",
  "results",
  "subjects",
  "mapping",
  "schedule",
  "timetable",
  "assignments",
  "coursework",
];
const finance = [
  "fees",
  "payments",
  "expenses",
  "reports",
  "income",
  "staff",
  "salaries",
  "salary-report",
];
export const rolePages: Record<Role, string[]> = {
  admin: [
    ...new Set(
      [...adminNavigation, ...collegeNavigation]
        .flatMap((g) => g.items.map((i) => i[0]))
        .filter((page) => page !== "admission")
        .concat(["accounts", "departments", "profile", "my-staff-attendance"]),
    ),
  ],
  principal: [
    ...new Set(
      [...adminNavigation, ...collegeNavigation]
        .flatMap((g) => g.items.map((i) => i[0]))
        .filter((page) => page !== "admission")
        .concat([
          "accounts",
          "account-entry",
          "departments",
          "profile",
          "my-staff-attendance",
          "staff-attendance-report",
        ]),
    ),
  ],
  teacher: [...shared, ...academics, "daily-progress", "my-staff-attendance"],
  hod: [
    ...shared,
    ...academics,
    "team",
    "exams",
    "daily-progress",
    "my-staff-attendance",
  ],
  clerk: [
    ...shared,
    "account-entry",
    "my-staff-attendance",
    "students",
    "enquiries",
    "admission",
    "archive",
    "fees",
    "payments",
    "collect",
    "reminders",
    "attendance-report",
    "hostel",
    "transport",
    "allocations",
    "inventory",
  ],
  accountant: [...shared, ...finance, "collect", "my-staff-attendance"],
  librarian: [...shared, "my-staff-attendance"],
  exam_officer: [...shared, ...academics, "exams", "my-staff-attendance"],
  student: [
    ...new Set([
      ...studentNavigation.flatMap((g) => g.items.map((i) => i[0])),
      ...shared,
      "timetable",
      "assignments",
      "coursework",
      "allocations",
      "daily-progress",
    ]),
  ],
};
for (const [page, module] of Object.entries(workModules))
  for (const role of module.roles)
    if (!rolePages[role].includes(page)) rolePages[role].push(page);
const original = [
  "enquiries",
  "fees",
  "expenses",
  "subjects",
  "mapping",
  "exams",
  "marks",
  "staff",
  "salaries",
  "notices",
];
export const writeModules: Record<Role, string[]> = {
  admin: [...original, ...Object.keys(collegeModules)],
  principal: [...original, ...Object.keys(collegeModules)],
  teacher: ["marks", "assignments", "daily-progress"],
  hod: [
    "exams",
    "marks",
    "mapping",
    "timetable",
    "assignments",
    "daily-progress",
    "events",
  ],
  clerk: [
    "enquiries",
    "events",
    "scholarships",
    "placements",
    "hostel",
    "transport",
    "inventory",
  ],
  accountant: ["fees", "expenses", "salaries"],
  librarian: ["books"],
  exam_officer: ["subjects", "mapping", "timetable", "exams", "marks"],
  student: [],
};
export function canWriteModule(role: Role, kind: string) {
  return writeModules[role]?.includes(kind) ?? false;
}
export function canDeleteModule(role: Role, kind: string) {
  return (
    isCollegeAdmin(role) ||
    (role === "hod" && ["daily-progress", "events"].includes(kind)) ||
    (["principal", "hod", "exam_officer"].includes(role) &&
      ["exams", "marks", "mapping", "timetable", "assignments"].includes(kind))
  );
}
export function navigationFor(role: Role) {
  const extras = {
    label: "ACCESS & PEOPLE",
    items: isCollegeAdmin(role)
      ? [
          ["accounts", "Accounts & approvals", "ShieldCheck"],
          ["account-entry", "Staff registration", "UserPlus"],
          ["departments", "Departments", "School"],
        ]
      : [
          ["account-entry", "Staff registration", "UserPlus"],
          ["roster", "Student register", "Users"],
          ["team", "Department team", "Contact"],
        ],
  };
  const base = role === "student" ? studentNavigation : adminNavigation;
  const groups = [
    {
      label: "CAMPUS HOME",
      items: [
        ["dashboard", "Dashboard", "LayoutDashboard"],
        ["my-staff-attendance", "My attendance", "CalendarCheck"],
        [
          "staff-attendance-report",
          "Staff attendance report",
          "ChartNoAxesCombined",
        ],
      ],
    },
    {
      label: "COLLEGE WORKSPACE",
      items: Object.entries(workModules).map(([id, m]) => [
        id,
        m.title,
        "Layers",
      ]),
    },
    extras,
    ...collegeNavigation,
    ...base,
    { label: "MY ACCOUNT", items: [["profile", "My profile", "UserRound"]] },
  ];
  const seen = new Set<string>();
  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => {
        if (!rolePages[role].includes(i[0]) || seen.has(i[0])) return false;
        seen.add(i[0]);
        return true;
      }),
    }))
    .filter((g) => g.items.length);
}
export const accessDescriptions: Record<Role, string> = {
  admin:
    "College configuration and administration. Office submits staff registrations; the Principal approves joining.",
  principal:
    "Main college administrator: all departments, admissions, finance, staff assignments and account approvals.",
  hod: "Academic records and leave requests for your department’s assigned batches and subjects.",
  teacher:
    "Attendance, coursework and marks for assigned batches and subjects.",
  clerk:
    "Student admissions, staff registration for Principal approval, fee collection, certificates and campus services.",
  accountant:
    "Fee plans, collections, expenses, payroll and financial reports.",
  librarian: "Library catalogue, issue/return records and available copies.",
  exam_officer:
    "College examination schedules, marks, results and academic timetables.",
  student:
    "Your own fees, attendance, coursework, applications and campus allocations.",
};
