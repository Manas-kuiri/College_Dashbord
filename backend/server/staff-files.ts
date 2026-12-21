import { database } from "@/backend/db";
import {
  staffDocumentKinds,
  staffFileIds,
  type StaffRegistrationProfile,
} from "@/lib/staff-registration";
import type { User } from "@/lib/types";
import { ApiError } from "./security";
import {
  requireStaffRegistrar,
  requireStaffSchema,
  staffReadableBy,
} from "./staff-access";
import { detectFileMime } from "./upload-validation";

const fileProjection = { id: 1, kind: 1, filename: 1, mime_type: 1, size: 1 };
export async function unusedStaffFiles(user: User) {
  requireStaffRegistrar(user);
  return database().find(
    "staff_files",
    { uploaded_by: user.id, staff_id: null },
    { projection: fileProjection, sort: { created_at: -1 } },
  );
}
export async function uploadStaffFile(user: User, form: FormData) {
  requireStaffRegistrar(user);
  await requireStaffSchema();
  const kind = String(form.get("kind") || ""),
    file = form.get("file");
  if (
    !Object.hasOwn(staffDocumentKinds, kind) ||
    !file ||
    typeof file === "string"
  )
    throw new ApiError("Choose a staff document category and file.");
  const image = ["photo", "signature"].includes(kind),
    max = (image ? 2 : 5) * 1024 * 1024;
  if (!file.size || file.size > max)
    throw new ApiError(`Use a file up to ${image ? 2 : 5} MB.`, 413);
  const bytes = new Uint8Array(await file.arrayBuffer()),
    type = detectFileMime(bytes);
  if (image && !type.startsWith("image/"))
    throw new ApiError(
      "Staff photos/signatures must be JPEG, PNG or WebP images.",
    );
  const db = database();
  if (
    (await db.count("staff_files", { uploaded_by: user.id, staff_id: null })) >=
    30
  )
    throw new ApiError("Discard your unused staff uploads before adding more.");
  const id = crypto.randomUUID(),
    filename =
      file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 150) ||
      "staff-document";
  const result = { id, kind, filename, mime_type: type, size: file.size };
  await db.insert("staff_file_data", { id, bytes: Buffer.from(bytes) });
  await db.insert("staff_files", {
    ...result,
    staff_id: null,
    uploaded_by: user.id,
    created_at: new Date().toISOString(),
  });
  return result;
}
export async function attachStaffFiles(
  user: User,
  id: string,
  profile: StaffRegistrationProfile,
) {
  const db = database();
  for (const fileId of staffFileIds(profile)) {
    const file = await db.first("staff_files", { id: fileId });
    if (
      !file ||
      (file.staff_id !== id &&
        (file.staff_id != null || file.uploaded_by !== user.id))
    )
      throw new ApiError(
        "A selected staff file belongs to another person or uploader. Choose your own uploads.",
        403,
      );
    const expected =
      fileId === profile.photoId
        ? "photo"
        : fileId === profile.signatureId
          ? "signature"
          : "document";
    if (
      (expected !== "document" && file.kind !== expected) ||
      (expected === "document" && ["photo", "signature"].includes(file.kind))
    )
      throw new ApiError(
        "Choose the correct file category for each attachment.",
      );
    await db.update("staff_files", { id: fileId }, { staff_id: id });
  }
}
export async function staffProfileFiles(
  id: string,
  profile: StaffRegistrationProfile,
) {
  return database().find(
    "staff_files",
    { staff_id: id, id: { $in: staffFileIds(profile) } },
    { projection: fileProjection },
  );
}
export async function readStaffFile(user: User, id: string, download: boolean) {
  const db = database(),
    file = await db.first("staff_files", { id });
  if (!file) throw new ApiError("Staff file not found.", 404);
  if (!file.staff_id) {
    requireStaffRegistrar(user);
    if (file.uploaded_by !== user.id)
      throw new ApiError("This upload is private to its owner.", 403);
  } else {
    if (!(await staffReadableBy(user, file.staff_id)))
      throw new ApiError("This staff file is private.", 403);
    const row = await db.first("staff_profiles", { id: file.staff_id });
    if (!row?.profile || !staffFileIds(row.profile).includes(id))
      throw new ApiError(
        "This file is no longer attached to the current staff profile.",
        404,
      );
  }
  const data = await db.first("staff_file_data", { id });
  if (!data) throw new ApiError("Staff file unavailable.", 404);
  const filename = encodeURIComponent(file.filename).replace(
    /['()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16),
  );
  return new Response(new Uint8Array(data.bytes.buffer), {
    headers: {
      "Content-Type": file.mime_type,
      "Content-Length": String(file.size),
      "Content-Disposition": `${download || file.mime_type === "application/pdf" ? "attachment" : "inline"}; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
export async function discardStaffFile(user: User, id: string) {
  requireStaffRegistrar(user);
  if (
    !(await database().remove("staff_files", {
      id,
      uploaded_by: user.id,
      staff_id: null,
    }))
  )
    throw new ApiError(
      "Only your own unattached staff uploads can be discarded.",
      403,
    );
  await database().remove("staff_file_data", { id });
}
