import { database, audit } from "@/backend/db";
import {
  staffRoles,
  type StaffSummary,
  type StaffDetail,
} from "@/lib/staff-registration";
import type { User, Role } from "@/lib/types";
import { ApiError, hashPassword } from "./security";
import { protectedAccountIds } from "./account-protection";
import {
  requireStaffRegistrar,
  requireStaffSchema,
  staffReadableBy,
} from "./staff-access";
import { attachStaffFiles, staffProfileFiles } from "./staff-files";
import {
  staffText,
  staffPhone,
  staffDate,
  validateStaffProfile,
} from "./staff-validation";

export async function validateStaffEntry(body: Record<string, unknown>) {
  const role = body.role as Role;
  if (!staffRoles.includes(role))
    throw new ApiError(
      "Choose an allowed staff role. Students use Office admissions; Principal accounts are owner-managed.",
      403,
    );
  const name = staffText(body.name, "Full name", true, 100),
    email = staffText(body.email, "Login email", true).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ApiError("Enter a valid staff login email.");
  const phone = staffPhone(body.phone, "Mobile number", true),
    departmentId = staffText(body.departmentId, "Department / office", true);
  const department = await database().first("departments", {
    id: departmentId,
    active: 1,
  });
  if (
    !department ||
    (["teacher", "hod"].includes(role) && department.type !== "Academic")
  )
    throw new ApiError(
      "Choose an active department or office appropriate for this role.",
    );
  const password = typeof body.password === "string" ? body.password : "";
  if (
    password.length < 12 ||
    password.length > 128 ||
    password !== body.confirmPassword
  )
    throw new ApiError(
      "Use matching temporary passwords with 12–128 characters.",
    );
  const profile = validateStaffProfile(body.profile, role);
  return { name, email, phone, role, departmentId, password, profile };
}
export async function saveStaffRegistration(
  user: User,
  body: Record<string, unknown>,
) {
  requireStaffRegistrar(user);
  await requireStaffSchema();
  const db = database(),
    existingId = staffText(body.id, "Staff record ID"),
    now = new Date().toISOString();
  let existing: any, record: any;
  if (existingId) {
    existing = await db.first("users", { id: existingId });
    record = await db.first("staff_profiles", { id: existingId });
    if (
      !existing ||
      !record ||
      !staffRoles.includes(existing.role) ||
      (await protectedAccountIds()).has(existingId) ||
      existing.staff_removed_at
    )
      throw new ApiError("This staff registration cannot be edited.", 403);
    if (
      user.role !== "principal" &&
      !["pending", "rejected"].includes(existing.status)
    )
      throw new ApiError(
        "Office may correct pending/rejected registrations only. Approved staff changes require the Principal.",
        403,
      );
    if (body.revision !== record.revision)
      throw new ApiError(
        "This registration changed. Reload it before saving.",
        409,
      );
  }
  const values = await validateStaffEntry(body),
    { name, email, phone, role, departmentId, password, profile } = values;
  if (await db.first("users", { email, id: { $ne: existingId } }))
    throw new ApiError(
      "An account with this email already exists. Review the staff register before submitting again.",
      409,
    );
  const id = existingId || crypto.randomUUID();
  await attachStaffFiles(user, id, profile);
  const account = {
    name,
    email,
    phone,
    role,
    department_id: departmentId,
    status: "pending",
    password_hash: await hashPassword(password),
    must_change_password: true,
    temporary_password_expires_at: null,
    assigned_classes: [],
    assigned_subjects: [],
    review_note: "",
    reviewed_by: null,
    reviewed_at: null,
    staff_profile_version: 1,
  };
  if (existingId) await db.update("users", { id }, account);
  else await db.insert("users", { id, ...account, created_at: now });
  const employeeNumber =
    record?.employee_number ||
    "RC-EMP-" +
      crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
  await db.upsert(
    "staff_profiles",
    { id },
    {
      profile,
      revision: (record?.revision || 0) + 1,
      submitted_at: now,
      updated_by: user.id,
      updated_at: now,
    },
    {
      id,
      employee_number: employeeNumber,
      registered_by: user.id,
      created_at: now,
    },
  );
  await db.remove("sessions", { user_id: id });
  await audit(
    "account_audit",
    user.id,
    id,
    existingId
      ? "staff-registration-resubmitted"
      : "staff-registration-submitted",
    {
      employeeNumber,
      role,
      departmentId,
      status: "pending",
      revision: (record?.revision || 0) + 1,
    },
  );
  return {
    ok: true,
    id,
    employeeNumber,
    status: "pending",
    message:
      "Registration submitted. Principal approval is required before this person can sign in. The temporary password expires seven days after approval.",
  };
}
function summary(
  user: User,
  account: any,
  record: any,
  departmentName: string,
): StaffSummary {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    phone: account.phone || "",
    role: account.role,
    status: account.status,
    employeeNumber: record?.employee_number || "",
    departmentId: account.department_id || null,
    departmentName,
    designation: record?.profile?.details?.designation || "",
    registeredAt: record?.created_at || account.created_at || "",
    joiningDate: record?.joining_date || "",
    reviewNote: account.review_note || "",
    removedAt: account.staff_removed_at || null,
    removalReason: account.staff_removal_reason || "",
    hasProfile: !!record,
    canEdit:
      !!record &&
      !account.staff_removed_at &&
      (user.role === "principal" ||
        (user.role === "clerk" &&
          ["pending", "rejected"].includes(account.status))),
    canRemove:
      user.role === "principal" &&
      user.id !== account.id &&
      !account.staff_removed_at &&
      staffRoles.includes(account.role),
  };
}
export async function staffDirectory(user: User) {
  requireStaffRegistrar(user);
  const db = database();
  const [users, profiles, departments, protectedIds] = await Promise.all([
    db.find(
      "users",
      { role: { $in: staffRoles } },
      { sort: { created_at: -1 } },
    ),
    db.find("staff_profiles"),
    db.find("departments"),
    protectedAccountIds(),
  ]);
  return {
    roles: staffRoles,
    departments: departments
      .filter((row) => row.active)
      .map(({ id, name, type }) => ({ id, name, type })),
    staff: users
      .filter((row) => !protectedIds.has(row.id))
      .map((account) =>
        summary(
          user,
          account,
          profiles.find((row) => row.id === account.id),
          departments.find((row) => row.id === account.department_id)?.name ||
            "Unassigned",
        ),
      ),
    canApprove: user.role === "principal",
  };
}
export async function staffDetail(
  user: User,
  id: string,
): Promise<StaffDetail> {
  if (!(await staffReadableBy(user, id)))
    throw new ApiError("This staff registration is private.", 403);
  const db = database(),
    account = await db.first("users", { id });
  if (!account) throw new ApiError("Staff account not found.", 404);
  const record = await db.first("staff_profiles", { id }),
    dept = await db.first("departments", { id: account.department_id || "" });
  const submitted = record
    ? await db.first(
        "users",
        { id: record.registered_by },
        { projection: { name: 1 } },
      )
    : null;
  const reviewed = account.reviewed_by
    ? await db.first(
        "users",
        { id: account.reviewed_by },
        { projection: { name: 1 } },
      )
    : null;
  return {
    ...summary(user, account, record, dept?.name || "Unassigned"),
    profile: record?.profile || null,
    files: record ? await staffProfileFiles(id, record.profile) : [],
    revision: record?.revision || 0,
    submittedBy: record?.registered_by || "",
    submittedByName: submitted?.name || "",
    reviewedByName: reviewed?.name || "",
    reviewedAt: account.reviewed_at || "",
  };
}
export async function approveStaffRegistration(
  user: User,
  account: any,
  body: Record<string, any>,
) {
  if (!staffRoles.includes(account.role)) return {};
  if (user.role !== "principal")
    throw new ApiError(
      "Only the Principal can approve or change staff access.",
      403,
    );
  if (account.staff_removed_at)
    throw new ApiError(
      "This staff account was removed. Its access cannot be restored through account review.",
      403,
    );
  const db = database(),
    record = await db.first("staff_profiles", { id: account.id });
  if (account.staff_profile_version && !record)
    throw new ApiError(
      "The full staff registration is missing. Complete it before approval.",
      409,
    );
  if (record && body.status === "approved") {
    if (
      body.profileRevision !== record.revision ||
      body.profileVerified !== true
    )
      throw new ApiError(
        "Open the latest registration and confirm its details/documents before approval.",
        409,
      );
    const department = await db.first("departments", {
      id: body.departmentId || "",
      active: 1,
    });
    if (!department)
      throw new ApiError(
        "Choose an active department or office before approving staff joining.",
      );
    validateStaffProfile(record.profile, body.role || account.role);
    const files = await staffProfileFiles(account.id, record.profile);
    if (
      !files.some(
        (file) => file.id === record.profile.photoId && file.kind === "photo",
      )
    )
      throw new ApiError("The registration photograph is missing.", 409);
    const joiningDate = staffDate(
      body.joiningDate || record.joining_date,
      "Confirmed joining date",
      true,
    );
    if (
      joiningDate > new Date().toISOString().slice(0, 10) ||
      joiningDate <= record.profile.details.dob
    )
      throw new ApiError(
        "Confirm the actual joining date, no later than today.",
      );
    await db.update(
      "staff_profiles",
      { id: account.id },
      {
        joining_date: joiningDate,
        approved_by: user.id,
        approved_at: new Date().toISOString(),
      },
    );
  }
  return body.status === "approved" && account.must_change_password
    ? { temporary_password_expires_at: Date.now() + 7 * 86400000 }
    : {};
}
export async function removeStaffAccount(
  user: User,
  body: Record<string, unknown>,
) {
  if (user.role !== "principal")
    throw new ApiError("Only the Principal can remove staff accounts.", 403);
  const db = database(),
    id = staffText(body.id, "Staff account", true),
    account = await db.first("users", { id });
  if (
    !account ||
    !staffRoles.includes(account.role) ||
    user.id === id ||
    (await protectedAccountIds()).has(id)
  )
    throw new ApiError(
      "This account cannot be removed through staff registration.",
      403,
    );
  const reason = staffText(body.reason, "Removal reason", true, 1000);
  if (
    staffText(body.confirmEmail, "Confirmation email", true).toLowerCase() !==
    account.email
  )
    throw new ApiError(
      "Type the staff account's exact email to confirm removal.",
    );
  if (account.staff_removed_at) return { ok: true, replayed: true };
  const now = new Date().toISOString();
  await db.update(
    "users",
    { id },
    {
      status: "suspended",
      staff_removed_at: now,
      staff_removed_by: user.id,
      staff_removal_reason: reason,
    },
  );
  await db.remove("sessions", { user_id: id });
  await audit("account_audit", user.id, id, "staff-account-removed", {
    reason,
    before: { role: account.role, status: account.status },
    after: { role: account.role, status: "removed" },
  });
  return { ok: true };
}
