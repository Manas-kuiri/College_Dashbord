import { database, audit as writeAudit } from "@/backend/db";
import { classOptions, departmentBatchScope } from "./catalog";
import { accountRoles, isCollegeAdmin } from "@/lib/access";
import type { Department, User } from "@/lib/types";
import { ApiError, hashPassword } from "./security";
import { protectedAccountIds } from "./account-protection";
import {
  approveStaffRegistration,
  removeStaffAccount,
} from "./staff-registration";
const txt = (value: unknown, max = 200) =>
  String(value ?? "")
    .trim()
    .slice(0, max);
export async function departments(activeOnly = false): Promise<Department[]> {
  const rows = await database().find(
    "departments",
    activeOnly ? { active: 1 } : {},
    { sort: { name: 1 } },
  );
  return rows.map((r) => ({
    ...r,
    classes: JSON.parse(r.classes),
    subjects: JSON.parse(r.subjects),
    active: !!r.active,
  }));
}
export async function accountData(user: User) {
  if (!isCollegeAdmin(user.role))
    throw new ApiError(
      "Only the Principal or Super Administrator can manage access.",
      403,
    );
  const db = database();
  const [rows, auditRows, departmentList, subjectRows] = await Promise.all([
    db.find("users", {}, { sort: { created_at: -1 } }),
    db.find(
      "account_audit",
      {},
      { sort: { created_at: -1, _id: -1 }, limit: 100 },
    ),
    departments(),
    db.find("records", { kind: "subjects" }, { sort: { "data.name": 1 } }),
  ]);
  const names = new Map(rows.map((r) => [r.id, r.name]));
  const protectedIds = await protectedAccountIds();
  const accounts = rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    status: r.status,
    studentId: r.student_id,
    departmentId: r.department_id,
    assignedClasses: r.assigned_classes,
    assignedSubjects: r.assigned_subjects,
    phone: r.phone,
    admissionRequest: r.admission_request,
    reviewNote: r.review_note,
    createdAt: r.created_at,
    reviewedAt: r.reviewed_at,
    protected: protectedIds.has(r.id) || r.id === user.id,
    staffRegistration: r.staff_profile_version === 1,
    removedAt: r.staff_removed_at || null,
  }));
  const audit = auditRows.map((r) => ({
    ...r,
    actor_name: names.get(r.actor_id),
    target_name: names.get(r.target_id),
  }));
  return {
    currentUserId: user.id,
    currentUserRole: user.role,
    accounts: accounts.map((r) => ({
      ...r,
      assignedClasses: JSON.parse(r.assignedClasses),
      assignedSubjects: JSON.parse(r.assignedSubjects),
    })),
    departments: departmentList,
    classes: await classOptions(),
    subjects: [
      ...new Set(subjectRows.map((row) => String(JSON.parse(row.data).name))),
    ],
    audit: audit.map((r) => ({ ...r, details: JSON.parse(r.details) })),
  };
}
export async function changeAccess(user: User, body: Record<string, any>) {
  if (body.action === "remove-staff") return removeStaffAccount(user, body);
  if (!isCollegeAdmin(user.role))
    throw new ApiError(
      "Only the Principal or Super Administrator can manage access.",
      403,
    );
  const db = database(),
    now = new Date().toISOString();
  if (body.action === "department") {
    const id = txt(body.id) || crypto.randomUUID(),
      name = txt(body.name),
      code = txt(body.code, 25).toUpperCase(),
      type = body.type;
    if (!name || !code || !["Academic", "Office"].includes(type))
      throw new ApiError("Enter a department name, code and type.");
    const cls = Array.isArray(body.classes)
        ? [...new Set<string>(body.classes)]
        : [],
      subjects = Array.isArray(body.subjects)
        ? [...new Set<string>(body.subjects)]
        : [];
    const scoped = await departmentBatchScope(id, cls);
    if (type === "Academic" && cls.some((c) => !scoped.includes(c)))
      throw new ApiError(
        "A semester batch can belong to only one department. Select batches from this department’s programmes or unassigned batches.",
      );
    const classes = await classOptions();
    if (cls.some((c) => !classes.includes(c)))
      throw new ApiError("Choose valid semester batches.");
    const known = await db.find<{ data: string }>(
      "records",
      { kind: "subjects" },
      { projection: { data: 1 } },
    );
    const valid = known.map((r) => String(JSON.parse(r.data).name));
    if (subjects.some((s) => !valid.includes(s)))
      throw new ApiError("Choose subjects from your college’s subject list.");
    if (
      await db.first(
        "departments",
        { code: code, id: { $ne: id } },
        { projection: { id: 1 } },
      )
    )
      throw new ApiError("That department code is already in use.");
    if (
      body.id &&
      !(await db.first("departments", { id: id }, { projection: { id: 1 } }))
    )
      throw new ApiError("Department not found.", 404);
    await db.upsert(
      "departments",
      { id },
      {
        name,
        code,
        type,
        classes: type === "Academic" ? cls : [],
        subjects: type === "Academic" ? subjects : [],
        active: body.active === false ? 0 : 1,
      },
      { id, created_at: now },
    );
    const members = await db.find(
      "users",
      { department_id: id },
      { projection: { id: 1 } },
    );
    await db.remove("sessions", { user_id: { $in: members.map((u) => u.id) } });
    await writeAudit(
      "account_audit",
      user.id,
      id,
      body.id ? "department-updated" : "department-created",
      {
        name,
        code,
        type,
        classes: cls,
        subjects,
        active: body.active !== false,
      },
    );
    return {
      ok: true,
      department: {
        id,
        name,
        code,
        type,
        classes: type === "Academic" ? cls : [],
        subjects: type === "Academic" ? subjects : [],
        active: body.active !== false,
      },
    };
  }
  const id = txt(body.id),
    account = await db.first<any>("users", { id: id });
  if (!account) throw new ApiError("Account not found.", 404);
  if (account.staff_removed_at)
    throw new ApiError(
      "This staff account was removed. It cannot be reset or reactivated here.",
      403,
    );
  if ((await protectedAccountIds()).has(id) || id === user.id)
    throw new ApiError(
      "Protected administrator accounts cannot be reset or reassigned through the portal. Use your own account settings or contact the server owner for recovery.",
      403,
    );
  if (body.action === "reset-password") {
    const password = String(body.password || "");
    if (password.length < 12 || password.length > 128)
      throw new ApiError("Use 12–128 characters.");
    await db.update(
      "users",
      { id },
      {
        password_hash: await hashPassword(password),
        must_change_password: true,
        temporary_password_expires_at: Date.now() + 7 * 86400000,
      },
    );
    await db.remove("sessions", { user_id: id });
    await writeAudit("account_audit", user.id, id, "password-reset");
    return { ok: true };
  }
  if (body.action !== "review") throw new ApiError("Unknown access action.");
  const status = body.status,
    role = body.role ?? account.role,
    departmentId = txt(body.departmentId) || null,
    note = txt(body.note, 1000);
  if (
    !["approved", "rejected", "suspended", "pending"].includes(status) ||
    !accountRoles.includes(role)
  )
    throw new ApiError("Choose a valid role and account status.");
  if (["rejected", "suspended"].includes(status) && !note)
    throw new ApiError("Enter a reason for this decision.");
  if ((account.role === "student") !== (role === "student"))
    throw new ApiError(
      "Student and staff accounts cannot be converted into each other.",
    );
  if (role === "principal")
    throw new ApiError(
      "Principal access is managed by the server owner, not through staff account review.",
      403,
    );
  let assignedClasses = Array.isArray(body.assignedClasses)
    ? [...new Set<string>(body.assignedClasses)]
    : [];
  let assignedSubjects = Array.isArray(body.assignedSubjects)
    ? [...new Set<string>(body.assignedSubjects)]
    : [];
  const dept = (await departments()).find((d) => d.id === departmentId);
  if (departmentId && !dept) throw new ApiError("Department not found.");
  if (status === "approved" && ["teacher", "hod"].includes(role)) {
    if (!dept?.active || dept.type !== "Academic")
      throw new ApiError(
        "Assign an active academic department before approval.",
      );
    if (role === "hod") {
      assignedClasses = dept.classes;
      assignedSubjects = dept.subjects;
    }
    if (
      !assignedClasses.length ||
      !assignedSubjects.length ||
      assignedClasses.some((c) => !dept.classes.includes(c)) ||
      assignedSubjects.some((s) => !dept.subjects.includes(s))
    )
      throw new ApiError(
        "Assign batches and subjects within the selected department.",
      );
  }
  if (!["teacher", "hod"].includes(role)) {
    assignedClasses = [];
    assignedSubjects = [];
  }
  let studentId = account.student_id;
  if (role === "student" && status === "approved") {
    studentId = txt(body.studentId) || studentId;
    const student = await db.first<any>(
      "students",
      { id: studentId || "" },
      { projection: { id: 1, email: 1, status: 1 } },
    );
    if (!student || student.email.toLowerCase() !== account.email.toLowerCase())
      throw new ApiError(
        "First create a student admission with this account’s email, then link that student.",
      );
    if (student.status === "Left college")
      throw new ApiError(
        "This student has left the college. Their portal cannot be reactivated from account approvals.",
        403,
      );
    if (
      await db.first(
        "users",
        { student_id: studentId, id: { $ne: id } },
        { projection: { id: 1 } },
      )
    )
      throw new ApiError("That student already has a linked account.");
  }
  const staffSecurity = await approveStaffRegistration(user, account, body);
  await db.update(
    "users",
    { id },
    {
      ...staffSecurity,
      status,
      role,
      department_id: departmentId,
      assigned_classes: assignedClasses,
      assigned_subjects: assignedSubjects,
      student_id: studentId,
      review_note: note,
      reviewed_by: user.id,
      reviewed_at: now,
    },
  );
  await db.remove("sessions", { user_id: id });
  await writeAudit("account_audit", user.id, id, "access-reviewed", {
    before: {
      status: account.status,
      role: account.role,
      departmentId: account.department_id,
      assignedClasses: JSON.parse(account.assigned_classes),
      assignedSubjects: JSON.parse(account.assigned_subjects),
    },
    after: { status, role, departmentId, assignedClasses, assignedSubjects },
    note,
  });
  return { ok: true };
}
