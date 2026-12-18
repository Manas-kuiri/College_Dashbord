import type { User } from "@/lib/types";
import { protectedAccountIds } from "../account-protection";
import {
  ApiError,
  change,
  choice,
  create,
  date,
  db,
  get,
  leaders,
  lead,
  money,
  now,
  number,
  records,
  requireRoles,
  rows,
  staff,
  text,
  type Row,
} from "./common";

const leaveTypes = ["Casual", "Medical", "Earned", "Unpaid"];
async function leaveDays(u: User, from: string, to: string) {
  if (
    to < from ||
    new Date(to).getTime() - new Date(from).getTime() > 366 * 86400000
  )
    throw new ApiError("Choose a leave period of up to one year.");
  const policy = await db.first("work_items", { key: "leave-policy" });
  if (!policy)
    throw new ApiError(
      "The Principal must save the working-week policy before leave is requested.",
    );
  const holidays = new Set<string>(policy.holidays);
  const published = (await records("events")).filter(
    (e) =>
      e.category === "Holiday" &&
      e.status === "Published" &&
      e.audience !== "Students" &&
      (!e.departmentId || e.departmentId === u.departmentId),
  );
  for (const e of published) {
    const start = e.date < from ? from : e.date,
      end = (e.endDate || e.date) > to ? to : e.endDate || e.date;
    for (
      let d = new Date(start + "T00:00:00Z");
      d <= new Date(end + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() + 1)
    )
      holidays.add(d.toISOString().slice(0, 10));
  }
  let days = 0;
  for (
    let d = new Date(from + "T00:00:00Z");
    d <= new Date(to + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1)
  )
    if (
      policy.workingDays.includes(d.getUTCDay()) &&
      !holidays.has(d.toISOString().slice(0, 10))
    )
      days++;
  if (!days)
    throw new ApiError("The selected period contains no working days.");
  return { days, policyVersion: policy.version };
}
const privatePrincipal = (s: Row) =>
  s.role === "principal" ||
  s.principal_protected === true ||
  s.principal_private === true ||
  s.role === "admin";
async function canSeeLeave(u: User, r: Row) {
  if (r.ownerId === u.id) return true;
  const owner = await db.first("users", { id: r.ownerId });
  if (
    !owner ||
    privatePrincipal(owner) ||
    (await protectedAccountIds()).has(owner.id)
  )
    return false;
  return (
    u.role === "principal" ||
    (u.role === "hod" &&
      owner.role === "teacher" &&
      owner.department_id === u.departmentId)
  );
}
export async function leaveData(u: User) {
  requireRoles(u, [
    ...leaders,
    "hod",
    "teacher",
    "clerk",
    "accountant",
    "librarian",
    "exam_officer",
  ]);
  const items = [];
  for (const r of await rows("leave"))
    if (await canSeeLeave(u, r)) items.push(r);
  const balances = await rows(
    "leave-balance",
    u.role === "principal" ? {} : { ownerId: u.id },
  );
  return {
    items,
    balances: balances.filter((b) => b.ownerId === u.id || !b.principalPrivate),
    policy: await db.first("work_items", { key: "leave-policy" }),
  };
}
export async function leaveAction(u: User, action: string, b: Row) {
  if (action === "save-leave-policy") {
    requireRoles(u, ["principal"]);
    const workingDays = String(b.workingDays || "")
      .split(",")
      .map((s) =>
        number(s.trim(), "weekday (0=Sunday, 6=Saturday)", 0, 6, true),
      );
    if (!workingDays.length || new Set(workingDays).size !== workingDays.length)
      throw new ApiError("List each working weekday once.");
    const holidays = String(b.holidays || "")
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((s) => date(s, "holiday"));
    const values = {
      workingDays,
      holidays,
      note: text(b.note, "policy reference", 1000),
      status: "Active",
    };
    const old = await db.first("work_items", { key: "leave-policy" });
    return old
      ? change(u, old, b.version, values)
      : create(u, "leave-policy", values, "leave-policy");
  }
  if (action === "set-leave-balance") {
    requireRoles(u, ["principal"]);
    const s = await staff(b.ownerId);
    if (privatePrincipal(s) && s.id !== u.id)
      throw new ApiError("Principal records are private.", 403);
    const year = number(b.year, "year", 2020, 2099, true),
      leaveType = choice(b.leaveType, leaveTypes),
      key = `leave-balance:${s.id}:${year}:${leaveType}`;
    const allowance = number(b.allowance, "annual allowance", 0, 366, true);
    const used = (
      await rows("leave", {
        ownerId: s.id,
        year,
        leaveType,
        status: { $in: ["Pending", "Approved"] },
      })
    ).reduce((n, r) => n + r.days, 0);
    if (allowance < used)
      throw new ApiError(
        "Allowance cannot be below approved and pending leave days.",
      );
    const values = {
      ownerId: s.id,
      name: s.name,
      year,
      leaveType,
      allowance,
      principalPrivate: privatePrincipal(s),
      status: "Active",
      reason: text(b.reason, "reason", 1000),
    };
    const old = await db.first("work_items", { key });
    return old
      ? change(u, old, b.version, values)
      : create(u, "leave-balance", values, key);
  }
  if (action === "request-leave") {
    if (u.role === "student")
      throw new ApiError("Use Student services for student leave.", 403);
    if (u.role === "principal" || u.role === "admin")
      throw new ApiError(
        "This approval workflow is for college employees reporting to the Principal.",
      );
    const from = date(b.from),
      to = date(b.to),
      year = Number(from.slice(0, 4)),
      leaveType = choice(b.leaveType, leaveTypes);
    if (to.slice(0, 4) !== from.slice(0, 4))
      throw new ApiError("Split leave at the calendar year boundary.");
    const { days, policyVersion } = await leaveDays(u, from, to);
    const current = await rows("leave", {
      ownerId: u.id,
      status: { $in: ["Pending", "Approved"] },
    });
    if (current.some((r) => r.from <= to && r.to >= from))
      throw new ApiError("This period overlaps existing leave.", 409);
    const balance = await db.first("work_items", {
      key: `leave-balance:${u.id}:${year}:${leaveType}`,
    });
    const used = current
      .filter((r) => r.year === year && r.leaveType === leaveType)
      .reduce((n, r) => n + r.days, 0);
    if (leaveType !== "Unpaid" && (!balance || balance.allowance - used < days))
      throw new ApiError("Insufficient leave balance. Contact the Principal.");
    return create(u, "leave", {
      ownerId: u.id,
      name: u.name,
      departmentId: u.departmentId,
      from,
      to,
      year,
      days,
      policyVersion,
      leaveType,
      reason: text(b.reason, "reason", 1500),
      status: "Pending",
    });
  }
  if (action === "review-leave" || action === "cancel-leave") {
    const r = await get(b.id, "leave");
    if (action === "cancel-leave") {
      if (r.ownerId !== u.id || r.status !== "Pending")
        throw new ApiError(
          "Only your own pending leave can be cancelled.",
          403,
        );
      return change(
        u,
        r,
        b.version,
        { status: "Cancelled" },
        text(b.reason, "reason", 1000),
      );
    }
    if (
      !(await canSeeLeave(u, r)) ||
      r.ownerId === u.id ||
      !["principal", "hod"].includes(u.role)
    )
      throw new ApiError("You cannot review this leave.", 403);
    if (r.status !== "Pending")
      throw new ApiError("Leave is already reviewed.", 409);
    return change(u, r, b.version, {
      status: choice(b.status, ["Approved", "Rejected"]),
      reviewedBy: u.id,
      response: text(b.reason, "review note", 1500),
    });
  }
  throw new ApiError("Unknown leave action.");
}
export async function payrollData(u: User) {
  if (u.role === "student")
    throw new ApiError("Staff payroll is private.", 403);
  const items = await rows(
    "payslip",
    ["principal", "accountant"].includes(u.role)
      ? {}
      : { ownerId: u.id, status: "Approved" },
  );
  const protectedIds = await protectedAccountIds();
  return {
    items: items.filter(
      (r) =>
        r.ownerId === u.id ||
        ((u.role === "principal" || u.role === "accountant") &&
          !r.principalPrivate &&
          !protectedIds.has(r.ownerId)),
    ),
  };
}
export async function payrollAction(u: User, action: string, b: Row) {
  if (action === "draft-payroll") {
    requireRoles(u, ["accountant", "principal"]);
    const s = await staff(b.ownerId);
    if (privatePrincipal(s) || (await protectedAccountIds()).has(s.id))
      throw new ApiError(
        "Principal payroll is outside this staff payroll workflow.",
        403,
      );
    const period = text(b.period, "salary month", 7);
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period))
      throw new ApiError("Use YYYY-MM for the salary month.");
    const basic = money(b.basic, "basic pay"),
      allowances = money(b.allowances, "allowances"),
      deductions = money(b.deductions, "deductions"),
      net = basic + allowances - deductions;
    if (net < 0) throw new ApiError("Deductions exceed gross pay.");
    const values = {
      ownerId: s.id,
      name: s.name,
      departmentId: s.department_id,
      period,
      basic,
      allowances,
      deductions,
      net,
      status: "Draft",
      calculationNote: text(
        b.calculationNote,
        "calculation and deduction notes",
        2000,
      ),
      principalPrivate: false,
    };
    const old = await db.first("work_items", {
      key: `payslip:${s.id}:${period}`,
    });
    if (old) {
      if (old.status !== "Draft" && old.status !== "Rejected")
        throw new ApiError(
          "Approved payroll cannot be overwritten. Record a separately reviewed adjustment next month.",
          409,
        );
      return change(u, old, b.version, values);
    }
    return create(u, "payslip", values, `payslip:${s.id}:${period}`);
  }
  if (action === "review-payroll") {
    requireRoles(u, ["principal"]);
    const r = await get(b.id, "payslip");
    if (r.createdBy === u.id || r.ownerId === u.id)
      throw new ApiError(
        "Payroll must be prepared by Accounts and reviewed by the Principal.",
        403,
      );
    if (r.status !== "Draft")
      throw new ApiError("Only draft payroll can be reviewed.", 409);
    return change(u, r, b.version, {
      status: choice(b.status, ["Approved", "Rejected"]),
      reviewedBy: u.id,
      reviewedAt: now(),
      response: text(b.reason, "review note", 1500),
    });
  }
  throw new ApiError("Unknown payroll action.");
}
