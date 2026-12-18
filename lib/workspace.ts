import type { Role } from "./types";
export interface WorkField {
  key: string;
  label: string;
  type?:
    | "text"
    | "date"
    | "number"
    | "textarea"
    | "select"
    | "multi"
    | "time"
    | "month";
  options?: string[];
  lookup?: string;
  optional?: boolean;
  hint?: string;
}
export interface WorkAction {
  name: string;
  label: string;
  roles: Role[];
  fields: WorkField[];
  target?: string;
  statuses?: string[];
}
export interface WorkModule {
  title: string;
  bn: string;
  description: string;
  roles: Role[];
  actions: WorkAction[];
}
const leader: Role[] = ["principal", "admin"],
  office: Role[] = [...leader, "clerk"],
  academic: Role[] = [...leader, "hod", "teacher", "exam_officer"],
  all: Role[] = [...academic, "clerk", "accountant", "librarian", "student"],
  staff = all.filter((r) => r !== "student");
const f = (
  key: string,
  label: string,
  type: WorkField["type"] = "text",
  extra: Partial<WorkField> = {},
): WorkField => ({ key, label, type, ...extra });
const choose = (key: string, label: string, options: string[]) =>
  f(key, label, "select", { options });
const lookup = (key: string, label: string, source: string, optional = false) =>
  f(key, label, "select", { lookup: source, optional });
const note = f("reason", "Reason / review note", "textarea"),
  student = lookup("studentId", "Student", "students"),
  employee = lookup("ownerId", "Staff member", "staff"),
  batch = lookup("className", "Semester batch", "batches"),
  subject = lookup("subject", "Subject", "subjects");
const a = (
  name: string,
  label: string,
  roles: Role[],
  fields: WorkField[],
  target?: string,
  statuses?: string[],
): WorkAction => ({ name, label, roles, fields, target, statuses });
const decision = choose("status", "Decision", ["Approved", "Rejected"]);
export const workModules: Record<string, WorkModule> = {
  tasks: {
    title: "My tasks & notifications",
    bn: "আমার কাজ ও বিজ্ঞপ্তি",
    description:
      "Act on pending work, deadlines and updates. Reading a notification does not complete its underlying task.",
    roles: all,
    actions: [
      a(
        "assign-task",
        "Assign a task",
        [...leader, "hod"],
        [
          employee,
          f("title", "Title"),
          f("detail", "Instructions", "textarea"),
          f("dueDate", "Due date", "date"),
          choose("priority", "Priority", ["Normal", "High"]),
        ],
      ),
      a("complete-task", "Complete task", staff, [note], "assigned-task", [
        "Open",
      ]),
    ],
  },
  "lesson-attendance": {
    title: "Class-period attendance",
    bn: "ক্লাস অনুযায়ী উপস্থিতি",
    description:
      "Publish a complete subject and period register. Late counts as attended; excused periods are excluded from the percentage. Published entries need a reviewed correction.",
    roles: [...academic, "student"],
    actions: [
      a("create-lesson", "New class register", academic, [
        batch,
        subject,
        f("date", "Class date", "date"),
        f("start", "Start time", "time"),
        f("end", "End time", "time"),
        choose("lessonType", "Class type", [
          "Lecture",
          "Practical",
          "Tutorial",
        ]),
      ]),
      a("mark-lesson", "Mark and publish", academic, [], "lesson", ["Draft"]),
      a(
        "cancel-lesson",
        "Cancel session",
        [...leader, "hod"],
        [note],
        "lesson",
        ["Draft", "Published"],
      ),
      a(
        "request-attendance-correction",
        "Request correction",
        [...academic, "student"],
        [
          choose("status", "Correct attendance", [
            "Present",
            "Absent",
            "Late",
            "Excused",
          ]),
          note,
        ],
        "lesson-mark",
      ),
      a(
        "review-attendance-correction",
        "Review correction",
        [...leader, "hod"],
        [decision, note],
        "attendance-correction",
        ["Pending"],
      ),
    ],
  },
  enrollments: {
    title: "Semester registration & history",
    bn: "সেমেস্টার নিবন্ধন ও ইতিহাস",
    description:
      "Configure courses, choose electives and review next-semester registrations. Existing records start with a current snapshot; historical semesters are never fabricated.",
    roles: [...academic, "student", "clerk"],
    actions: [
      a(
        "save-course",
        "Add course",
        [...leader, "hod", "exam_officer"],
        [
          batch,
          f("code", "Course code"),
          f("title", "Course title"),
          f("credits", "Credits", "number"),
          choose("courseType", "Course type", [
            "Core",
            "Elective",
            "Practical",
          ]),
        ],
      ),
      a(
        "request-semester",
        "Register for next semester",
        [...office, "student"],
        [
          student,
          batch,
          f("courseIds", "Selected courses / electives", "multi", {
            lookup: "courses",
            optional: true,
          }),
          f("note", "Additional details", "textarea", { optional: true }),
        ],
      ),
      a(
        "review-semester",
        "Review registration",
        leader,
        [decision, note],
        "semester-request",
        ["Pending"],
      ),
    ],
  },
  examinations: {
    title: "Examination office",
    bn: "পরীক্ষা পরিচালনা",
    description:
      "Use approved college rules for eligibility, seating, marking, independent verification and publication. These results are separate from legacy marks.",
    roles: [...academic, "student", "clerk"],
    actions: [
      a("save-exam-policy", "Add approved policy", leader, [
        f("title", "Policy title"),
        f("reference", "Approved regulation / reference"),
        f("passPercent", "Pass percentage", "number"),
        f("attendancePercent", "Minimum attendance percentage", "number"),
        f(
          "bands",
          "Grade:minimum percentage:points, one per line",
          "textarea",
          {
            hint: "Enter your approved grading table, ending with a zero-percent threshold. No university rules are assumed.",
          },
        ),
      ]),
      a(
        "create-assessment",
        "Schedule examination",
        [...leader, "hod", "exam_officer"],
        [
          batch,
          subject,
          f("title", "Examination title"),
          f("date", "Exam date", "date"),
          f("deadline", "Application deadline", "date"),
          f("maxScore", "Maximum marks", "number"),
          f("credits", "Credits", "number"),
          lookup("policyId", "Approved policy", "policies"),
        ],
      ),
      a(
        "apply-exam",
        "Apply for exam",
        [...office, "student", "exam_officer"],
        [student],
        "assessment",
        ["Applications open"],
      ),
      a(
        "review-exam-application",
        "Eligibility & seating",
        [...leader, "exam_officer"],
        [
          decision,
          f("room", "Room", "text", { optional: true }),
          f("seat", "Seat number", "text", { optional: true }),
          note,
        ],
        "exam-application",
        ["Pending"],
      ),
      a(
        "enter-exam-marks",
        "Enter candidate marks",
        academic,
        [student, f("score", "Marks", "number")],
        "assessment",
        ["Applications open", "Marking"],
      ),
      a(
        "verify-exam",
        "Verify marks",
        [...leader, "hod", "exam_officer"],
        [note],
        "assessment",
        ["Marking"],
      ),
      a("publish-exam", "Publish results", leader, [note], "assessment", [
        "Verified",
      ]),
      a(
        "correct-result",
        "Correct published result",
        ["principal"],
        [f("score", "Corrected marks", "number"), note],
        "exam-mark",
        ["Published"],
      ),
    ],
  },
  documents: {
    title: "Certificates & student ID",
    bn: "সনদ ও পরিচয়পত্র",
    description:
      "Request a document, verify it in the office and issue it with Principal authorization. PDFs include a QR code that checks status without revealing a student's identity.",
    roles: [...office, "student"],
    actions: [
      a(
        "request-document",
        "Request a document",
        [...office, "student"],
        [
          student,
          choose("documentType", "Document", [
            "Student ID",
            "Bonafide certificate",
            "Enrollment certificate",
            "Course completion certificate",
          ]),
          f("purpose", "Purpose", "textarea"),
        ],
      ),
      a(
        "verify-document",
        "Office verification",
        office,
        [choose("status", "Decision", ["Verified", "Rejected"]), note],
        "document",
        ["Pending"],
      ),
      a(
        "issue-document",
        "Authorize and issue",
        ["principal"],
        [
          f("statement", "Approved document wording", "textarea"),
          f("validUntil", "Valid until", "date"),
        ],
        "document",
        ["Verified"],
      ),
      a(
        "revoke-document",
        "Revoke document",
        ["principal"],
        [note],
        "document",
        ["Issued"],
      ),
    ],
  },
  "staff-leave": {
    title: "Staff leave & balances",
    bn: "কর্মীদের ছুটি",
    description:
      "Working days and holidays follow the Principal's saved leave policy. Pending leave reserves the balance; overlapping requests are blocked.",
    roles: staff,
    actions: [
      a(
        "save-leave-policy",
        "Set working-week policy",
        ["principal"],
        [
          f("workingDays", "Working weekdays (0 Sunday – 6 Saturday)", "text", {
            hint: "For example: 1,2,3,4,5,6. Save the actual approved college policy.",
          }),
          f("holidays", "Holiday dates, YYYY-MM-DD, one per line", "textarea", {
            optional: true,
          }),
          f("note", "Policy approval reference"),
        ],
      ),
      a(
        "set-leave-balance",
        "Set annual allowance",
        ["principal"],
        [
          employee,
          f("year", "Year", "number"),
          choose("leaveType", "Leave type", [
            "Casual",
            "Medical",
            "Earned",
            "Unpaid",
          ]),
          f("allowance", "Allowed days", "number"),
          note,
        ],
      ),
      a(
        "request-leave",
        "Apply for leave",
        staff.filter((r) => !leader.includes(r)),
        [
          choose("leaveType", "Leave type", [
            "Casual",
            "Medical",
            "Earned",
            "Unpaid",
          ]),
          f("from", "From", "date"),
          f("to", "To", "date"),
          note,
        ],
      ),
      a(
        "review-leave",
        "Review leave",
        ["principal", "hod"],
        [decision, note],
        "leave",
        ["Pending"],
      ),
      a("cancel-leave", "Withdraw request", staff, [note], "leave", [
        "Pending",
      ]),
    ],
  },
  payroll: {
    title: "Payroll & payslips",
    bn: "বেতন ও পে-স্লিপ",
    description:
      "Accounts prepares salary calculations and the Principal reviews them. Approved employees can download only their own payslip. Bank transfer and statutory deductions require Accounts verification.",
    roles: staff,
    actions: [
      a(
        "draft-payroll",
        "Prepare salary",
        ["accountant", "principal"],
        [
          employee,
          f("period", "Salary month", "month"),
          f("basic", "Basic pay (INR)", "number"),
          f("allowances", "Allowances (INR)", "number"),
          f("deductions", "Deductions (INR)", "number"),
          f(
            "calculationNote",
            "Calculation / deduction explanation",
            "textarea",
          ),
        ],
      ),
      a(
        "review-payroll",
        "Review salary",
        ["principal"],
        [decision, note],
        "payslip",
        ["Draft"],
      ),
    ],
  },
  substitutions: {
    title: "Timetable changes & workload",
    bn: "রুটিন পরিবর্তন ও কাজের হিসাব",
    description:
      "Request replacements, extra classes or cancellations for a date. Approval checks teacher, room and class conflicts. Workload totals describe the regular weekly timetable.",
    roles: [...academic, "student"],
    actions: [
      a("request-substitution", "Request timetable change", academic, [
        choose("mode", "Change", ["Replacement", "Extra class", "Cancelled"]),
        f("date", "Date", "date"),
        lookup(
          "timetableId",
          "Original period (replacement / cancellation)",
          "timetable",
          true,
        ),
        batch,
        subject,
        lookup("teacherId", "Replacement teacher", "faculty", true),
        f("start", "Start time", "time", { optional: true }),
        f("end", "End time", "time", { optional: true }),
        f("room", "Room", "text", { optional: true }),
        note,
      ]),
      a(
        "review-substitution",
        "Review timetable change",
        [...leader, "hod", "exam_officer"],
        [decision, note],
        "substitution",
        ["Pending"],
      ),
    ],
  },
  "asset-desk": {
    title: "Library copies & equipment",
    bn: "লাইব্রেরি ও সরঞ্জাম",
    description:
      "Register physical units with unique barcodes, issue and return books, and track equipment handover, damage and maintenance.",
    roles: [...office, "librarian"],
    actions: [
      a(
        "add-book-copy",
        "Register book barcode",
        [...leader, "librarian"],
        [
          lookup("bookId", "Book title", "books"),
          f("barcode", "Accession / barcode"),
        ],
      ),
      a(
        "issue-copy",
        "Issue copy",
        [...leader, "librarian"],
        [
          lookup("borrowerId", "Borrower", "borrowers"),
          f("dueDate", "Return due", "date"),
        ],
        "book-copy",
        ["Available"],
      ),
      a(
        "return-copy",
        "Return / report loss",
        [...leader, "librarian"],
        [choose("condition", "Condition", ["Good", "Damaged", "Lost"]), note],
        "book-copy",
      ),
      a(
        "repair-copy",
        "Record repair / recovery",
        [...leader, "librarian"],
        [note],
        "book-copy",
        ["Maintenance", "Lost"],
      ),
      a("add-asset-unit", "Register equipment unit", office, [
        lookup("assetId", "Inventory item", "inventory"),
        f("code", "Unique unit code"),
        f("location", "Location"),
      ]),
      a(
        "allocate-asset",
        "Hand over equipment",
        office,
        [employee, note],
        "asset-unit",
        ["Available"],
      ),
      a(
        "service-asset",
        "Return / maintenance",
        office,
        [
          choose("status", "Unit status", [
            "Available",
            "Maintenance",
            "Retired",
          ]),
          f("nextService", "Next service date", "date", { optional: true }),
          note,
        ],
        "asset-unit",
      ),
    ],
  },
  "student-support": {
    title: "Scholarships, placements & cases",
    bn: "বৃত্তি, চাকরি ও অভিযোগ",
    description:
      "Use Student services to submit an application. Here you can attach document links and track verification, interviews, assigned handlers and resolution dates. Grievances remain restricted.",
    roles: all,
    actions: [
      a("save-checklist", "Set opportunity checklist", office, [
        choose("type", "Opportunity type", ["scholarships", "placements"]),
        lookup("referenceId", "Opportunity", "opportunities"),
        f("requirements", "Required documents, one per line", "textarea"),
      ]),
      a(
        "case-evidence",
        "Add document evidence",
        all,
        [
          f("title", "Document title"),
          f("url", "Private HTTPS document link"),
          f("note", "Note", "textarea", { optional: true }),
        ],
        "support-request",
      ),
      a(
        "manage-case",
        "Update case tracking",
        office,
        [
          lookup("assigneeId", "Case handler", "caseHandlers"),
          f("dueDate", "Resolution due", "date"),
          choose("stage", "Stage", [
            "Document check",
            "Under review",
            "Interview scheduled",
            "Selected",
            "Not selected",
            "Resolved",
          ]),
          f("checklistNote", "Document verification / outcome", "textarea"),
          f("interviewAt", "Interview date", "date", { optional: true }),
        ],
        "support-request",
      ),
    ],
  },
  "online-fees": {
    title: "Online fees & settlements",
    bn: "অনলাইন ফি ও হিসাব",
    description:
      "A receipt is created only after a signed provider payment confirmation. Full refunds and settlement checks are tracked separately. Gateway credentials and the job worker must be configured.",
    roles: [...office, "accountant", "student"],
    actions: [
      a(
        "create-payment-order",
        "Start online payment",
        [...office, "accountant", "student"],
        [student, f("amount", "Amount (INR)", "number")],
      ),
      a(
        "request-refund",
        "Request full refund",
        ["principal"],
        [note],
        "gateway-order",
        ["Captured", "Captured - review required"],
      ),
      a(
        "record-settlement",
        "Reconcile bank credit",
        ["principal", "accountant"],
        [
          f("net", "Net bank credit (INR)", "number"),
          f("fees", "Gateway fees (INR)", "number"),
          f("adjustment", "Other deductions (INR)", "number"),
          f("date", "Settlement date", "date"),
          f("reference", "Bank reference"),
          note,
        ],
        "gateway-order",
        ["Captured"],
      ),
    ],
  },
  "data-import": {
    title: "Bulk registration",
    bn: "একসঙ্গে নিবন্ধন",
    description:
      "Upload a CSV or Excel sheet, check every row, then commit the reviewed batch. Photos and required documents must already be uploaded by you. Staff always remain pending Principal approval.",
    roles: ["principal", "clerk"],
    actions: [],
  },
  insights: {
    title: "College action dashboard",
    bn: "কলেজের কাজের সারাংশ",
    description:
      "Department-scoped pending work, class attendance and examination progress. Export only the records visible to your role.",
    roles: [...leader, "hod"],
    actions: [],
  },
  operations: {
    title: "Operations & institutional exports",
    bn: "সিস্টেম পরিচালনা",
    description:
      "Review job failures, backup checks and restore-drill evidence. Institutional award exports are a preparation step for DigiLocker/NAD onboarding, not live publication.",
    roles: ["principal", "admin"],
    actions: [
      a(
        "publish-public-notice",
        "Publish public offline notice",
        ["principal"],
        [
          f("title", "Public notice title"),
          f("detail", "Public notice text (no personal data)", "textarea"),
          f("date", "Publication date", "date"),
          f("expires", "Expires", "date"),
        ],
      ),
      a(
        "withdraw-public-notice",
        "Withdraw public notice",
        ["principal"],
        [note],
        "public-notice",
        ["Published"],
      ),
      a(
        "record-restore-drill",
        "Record verified restore drill",
        ["principal", "admin"],
        [
          f("date", "Drill date", "date"),
          f("reference", "Isolated restore / test report reference"),
          note,
        ],
      ),
    ],
  },
};
export const workPages = Object.keys(workModules);
