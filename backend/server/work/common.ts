import { audit, database } from "@/backend/db";
import type { User } from "@/lib/types";
import { ApiError } from "../security";
import { assertActiveBatch, departmentBatchScope } from "../catalog";
import { requireRoles } from "../access";

export type Row = Record<string, any>;
export const db = database();
export const leaders = ["principal", "admin"];
export const academic = [...leaders, "hod", "teacher", "exam_officer"];
export const office = [...leaders, "clerk"];
export const finance = [...office, "accountant"];
export const library = [...leaders, "librarian"];
export const lead = (u: User) => leaders.includes(u.role);
export const now = () => new Date().toISOString();
export const dayIST = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function text(v: unknown, label = "value", max = 200, optional = false) {
  if (typeof v !== "string" || (!optional && !v.trim()) || v.length > max) {
    if (optional && (v === undefined || v === null)) return "";
    throw new ApiError(`Enter a valid ${label} (maximum ${max} characters).`);
  }
  return v.trim();
}
export function date(v: unknown, label = "date") {
  const s = text(v, label, 10);
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    throw new ApiError(`Enter a valid ${label}.`);
  return s;
}
export function number(
  v: unknown,
  label: string,
  min = 0,
  max = 1000000,
  integer = false,
) {
  if (
    (typeof v !== "number" && typeof v !== "string") ||
    String(v).trim() === ""
  )
    throw new ApiError(`Enter ${label}.`);
  const n = Number(v);
  if (
    !Number.isFinite(n) ||
    n < min ||
    n > max ||
    (integer && !Number.isInteger(n))
  )
    throw new ApiError(
      `${label} must be ${integer ? "a whole number " : ""}between ${min} and ${max}.`,
    );
  return n;
}
export const money = (v: unknown, label: string, min = 0) => {
  const s = String(v ?? "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s))
    throw new ApiError(`${label}: use rupees with at most two decimal places.`);
  return Math.round(number(s, label, min, 10000000) * 100);
};
export function choice(v: unknown, choices: string[], label = "option") {
  const s = text(v, label);
  if (!choices.includes(s)) throw new ApiError(`Select a valid ${label}.`);
  return s;
}
export function list(v: unknown, label: string, max = 200): string[] {
  if (!Array.isArray(v) || v.length > max)
    throw new ApiError(`Select valid ${label}.`);
  return [...new Set(v.map((x) => text(x, label)))];
}
export const rows = (kind: string, filter: Row = {}) =>
  db.find<Row>("work_items", { kind, ...filter }, { sort: { createdAt: -1 } });
export async function get(id: unknown, kind?: string): Promise<Row> {
  const r = await db.first("work_items", {
    id: text(id, "record"),
    ...(kind ? { kind } : {}),
  });
  if (!r) throw new ApiError("Record not found.", 404);
  return r;
}
export async function create(
  u: User,
  kind: string,
  values: Row,
  key?: string,
): Promise<Row> {
  if (key && (await db.first("work_items", { key })))
    throw new ApiError("This record already exists. Refresh the list.", 409);
  const id = crypto.randomUUID();
  const r: Row = {
    ...values,
    id,
    kind,
    key: key || id,
    version: 1,
    createdBy: u.id,
    createdAt: now(),
    updatedAt: now(),
  };
  await db.insert("work_items", r);
  await audit("college_audit", u.id, id, `work-${kind}-created`, {
    kind,
    status: r.status,
  });
  return r;
}
export async function change(
  u: User,
  r: Row,
  version: unknown,
  values: Row,
  reason = "",
) {
  if (Number(version) !== r.version)
    throw new ApiError("This record changed. Refresh before saving.", 409);
  const n = await db.update(
    "work_items",
    { id: r.id, version: r.version },
    { ...values, version: r.version + 1, updatedAt: now(), updatedBy: u.id },
  );
  if (!n)
    throw new ApiError("This record changed. Refresh before saving.", 409);
  const sensitive = [
    "payslip",
    "leave",
    "leave-balance",
    "document",
    "case-note",
  ].includes(r.kind);
  await audit("college_audit", u.id, r.id, `work-${r.kind}-updated`, {
    before: { status: r.status, version: r.version },
    after: sensitive
      ? { status: values.status, version: r.version + 1 }
      : values,
    reason: sensitive
      ? "Private workflow record updated; details remain in its authorized workspace."
      : reason,
  });
  return { ...r, ...values, version: r.version + 1 };
}
export async function records(kind: string) {
  return (await db.find("records", { kind })).map((r) => ({
    id: r.id,
    ...JSON.parse(r.data),
  }));
}
export async function batchDepartment(className: string) {
  const ds = await db.find("departments", { type: "Academic", active: 1 });
  const matches = [];
  for (const d of ds)
    if (
      JSON.parse(d.classes).includes(className) &&
      (await departmentBatchScope(d.id, [className])).length
    )
      matches.push(d.id);
  if (matches.length !== 1)
    throw new ApiError(
      "Assign this semester batch to exactly one active department first.",
    );
  return matches[0];
}
export async function scope(
  u: User,
  className: string,
  subject?: string,
  write = false,
) {
  if (write) await assertActiveBatch(className);
  if (
    lead(u) ||
    u.role === "exam_officer" ||
    (!write && ["clerk", "accountant"].includes(u.role))
  )
    return;
  if (u.role === "student" && !write) {
    const s = await db.first("students", { id: u.studentId });
    if (s?.class_name === className) return;
  }
  if (
    ["teacher", "hod"].includes(u.role) &&
    u.assignedClasses.includes(className) &&
    (!subject || u.assignedSubjects.includes(subject)) &&
    (await departmentBatchScope(u.departmentId || "", [className])).length
  )
    return;
  throw new ApiError(
    "This record is outside your department or teaching assignment.",
    403,
  );
}
export async function student(u: User, id: unknown, write = false) {
  const s = await db.first("students", { id: text(id, "student") });
  if (!s || (write && s.status !== "Active"))
    throw new ApiError("Select an active student.", 404);
  if (u.role === "student" && s.id !== u.studentId)
    throw new ApiError("You can access only your own student record.", 403);
  await scope(u, s.class_name, undefined, false);
  return s;
}
export async function staff(id: unknown) {
  const s = await db.first("users", {
    id: text(id, "staff"),
    status: "approved",
    role: { $ne: "student" },
  });
  if (!s) throw new ApiError("Select an approved staff account.");
  return s;
}
export async function visibleAcademic(u: User, r: Row) {
  try {
    await scope(u, r.className, r.subject);
    return true;
  } catch {
    return false;
  }
}
export async function filterAcademic(u: User, data: Row[]) {
  const out: Row[] = [];
  for (const r of data) if (await visibleAcademic(u, r)) out.push(r);
  return out;
}
export function reason(v: unknown) {
  return text(v, "reason", 1500);
}
export function review(u: User, r: Row, allowed: string[]) {
  requireRoles(u, allowed);
  if (r.createdBy === u.id)
    throw new ApiError(
      "A different authorized person must review this submission.",
      403,
    );
}
export { requireRoles, ApiError };
