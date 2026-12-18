import type { User } from "@/lib/types";
import { createHash } from "node:crypto";
import { validateAdmission } from "../admissions";
import { assertActiveBatch } from "../catalog";
import {
  saveStaffRegistration,
  validateStaffEntry,
} from "../staff-registration";
import { mutateSchool } from "../school";
import { generateStudentPassword } from "../student-credentials";
import { profileFileIds } from "@/lib/admissions";
import {
  ApiError,
  change,
  create,
  db,
  get,
  now,
  number,
  requireRoles,
  rows,
  text,
  type Row,
} from "./common";

const digest = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
function validateRows(b: Row) {
  if (
    !["students", "staff"].includes(b.type) ||
    !Array.isArray(b.rows) ||
    !b.rows.length ||
    b.rows.length > 20
  )
    throw new ApiError("Import 1–20 students or staff per batch.");
  if (Buffer.byteLength(JSON.stringify(b.rows)) > 220000)
    throw new ApiError("Import batch exceeds 220 KB. Use a smaller batch.");
}
async function preview(u: User, b: Row) {
  validateRows(b);
  requireRoles(u, b.type === "students" ? ["clerk"] : ["principal", "clerk"]);
  const errors: Row[] = [],
    emails = new Set<string>(),
    rolls = new Set<string>(),
    photos = new Set<string>();
  for (const [i, r] of b.rows.entries())
    try {
      if (!r || typeof r !== "object" || Array.isArray(r) || r.id)
        throw new ApiError("Imports only create new registrations.");
      const email = text(r.email, "email").toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new ApiError("Enter a valid email.");
      if (emails.has(email) || (await db.first("users", { email })))
        throw new ApiError("Duplicate email.");
      emails.add(email);
      text(r.name, "full name", 100);
      if (b.type === "students") {
        const roll = text(r.roll, "admission number");
        if (rolls.has(roll) || (await db.first("students", { roll })))
          throw new ApiError("Duplicate admission number.");
        rolls.add(roll);
        await assertActiveBatch(text(r.className, "semester batch"));
        text(r.guardian, "guardian name");
        number(r.totalFee, "total fee", 0, 10000000);
        const profile = await validateAdmission(
          r.profile,
          undefined,
          u,
          "",
          true,
          r.phone,
        );
        for (const id of profileFileIds(profile!)) {
          if (photos.has(id))
            throw new ApiError(
              "Each student needs separate uploaded documents.",
            );
          photos.add(id);
        }
      } else {
        const password = generateStudentPassword(
          r.name,
          r.profile?.details?.dob || "",
        );
        const values = await validateStaffEntry({
          ...r,
          password,
          confirmPassword: password,
        });
        for (const id of [
          values.profile.photoId,
          ...values.profile.documentIds,
          values.profile.signatureId,
        ].filter(Boolean)) {
          if (photos.has(id))
            throw new ApiError(
              "Each employee needs separate uploaded documents.",
            );
          photos.add(id);
          const f = await db.first("staff_files", {
            id,
            uploaded_by: u.id,
            staff_id: null,
          });
          if (!f)
            throw new ApiError(
              "Upload this staff member's photo / documents under your own login first.",
            );
        }
      }
    } catch (e) {
      errors.push({
        row: i + 2,
        error: e instanceof ApiError ? e.message : "Invalid registration row.",
      });
    }
  return errors;
}
export async function importAction(u: User, action: string, b: Row) {
  if (action === "preview-import") {
    const errors = await preview(u, b);
    if (errors.length) return { ok: false, errors };
    const job = await create(u, "import-job", {
      ownerId: u.id,
      type: b.type,
      rowCount: b.rows.length,
      digest: digest({ type: b.type, rows: b.rows }),
      status: "Ready",
      expiresAt: Date.now() + 30 * 60000,
    });
    return {
      ok: true,
      id: job.id,
      version: job.version,
      rowCount: b.rows.length,
      errors: [],
    };
  }
  if (action === "commit-import") {
    const j = await get(b.id, "import-job");
    if (j.ownerId !== u.id)
      throw new ApiError("This preview belongs to another registrar.", 403);
    if (j.status === "Completed")
      return {
        ok: true,
        replayed: true,
        created: j.created,
        message:
          "This batch was already saved. Temporary passwords are shown only once; use the authorized password reset if necessary.",
      };
    if (
      j.status !== "Ready" ||
      j.expiresAt < Date.now() ||
      j.digest !== digest({ type: b.type, rows: b.rows })
    )
      throw new ApiError(
        "The preview expired or the rows changed. Preview again.",
        409,
      );
    const errors = await preview(u, b);
    if (errors.length)
      throw new ApiError(
        errors.map((e) => `Row ${e.row}: ${e.error}`).join(" "),
      );
    const credentials: Row[] = [],
      created: Row[] = [];
    for (const r of b.rows) {
      if (b.type === "students") {
        const result: any = await mutateSchool(u, {
          action: "student",
          data: r,
        });
        credentials.push(result.credentials);
        created.push({ email: r.email, name: r.name });
      } else {
        const password = generateStudentPassword(
          r.name,
          r.profile?.details?.dob || "",
        );
        const result: any = await saveStaffRegistration(u, {
          ...r,
          password,
          confirmPassword: password,
        });
        credentials.push({
          loginId: r.email,
          password,
          studentName: r.name,
          status: "pending",
        });
        created.push({ id: result.id, email: r.email, name: r.name });
      }
    }
    await change(u, j, b.version, {
      status: "Completed",
      created,
      completedAt: now(),
    });
    return { ok: true, credentials, created };
  }
  throw new ApiError("Unknown import action.");
}
export async function importData(u: User) {
  requireRoles(u, ["principal", "clerk"]);
  return {
    items: (await rows("import-job", { ownerId: u.id })).map(
      ({ digest, ...r }) => r,
    ),
  };
}
