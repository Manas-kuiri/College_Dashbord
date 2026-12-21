import { detectFileMime } from "./upload-validation";
export { boundedForm } from "./upload-validation";
import { database } from "@/backend/db";
import { ApiError } from "./security";
import {
  documentKinds,
  profileFileIds,
  type AdmissionProfile,
  type StudentFile,
} from "@/lib/admissions";
import type { User } from "@/lib/types";

export async function uploadStudentFile(user: User, form: FormData) {
  if (!["admin", "principal", "clerk"].includes(user.role))
    throw new ApiError(
      "Only the college office can upload admission files.",
      403,
    );
  const kind = String(form.get("kind") || ""),
    file = form.get("file");
  if (
    !Object.prototype.hasOwnProperty.call(documentKinds, kind) ||
    !file ||
    typeof file === "string"
  )
    throw new ApiError("Choose a document category and a file.");
  const image = ["photo", "signature"].includes(kind),
    maximum = (image ? 2 : 5) * 1024 * 1024;
  if (!file.size || file.size > maximum)
    throw new ApiError(`Use a file up to ${image ? 2 : 5} MB.`, 413);
  const bytes = new Uint8Array(await file.arrayBuffer()),
    type = detectFileMime(bytes);
  if (image && !type.startsWith("image/"))
    throw new ApiError(
      "The photograph or signature must be a JPEG, PNG or WebP image.",
    );
  const staged = {
    n: await database().count("student_files", {
      uploaded_by: user.id,
      student_id: null,
    }),
  };
  if ((staged?.n || 0) >= 30)
    throw new ApiError(
      "You have unused uploads. Discard them in the admission form before adding more.",
    );
  const id = crypto.randomUUID(),
    objectKey = "admissions/" + id;
  const filename =
    file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 150) ||
    "student-document";
  // Each upload is at most 5 MB, below MongoDB's 16 MB document limit.
  // File bytes and metadata commit together and are never served publicly.
  await database().insert("student_file_data", {
    id,
    bytes: Buffer.from(bytes),
  });
  await database().insert("student_files", {
    id,
    uploaded_by: user.id,
    kind,
    filename,
    mime_type: type,
    size: file.size,
    object_key: objectKey,
    created_at: new Date().toISOString(),
  });
  return {
    id,
    kind,
    filename,
    mime_type: type,
    size: file.size,
  } satisfies StudentFile;
}
export async function readStudentFile(
  user: User,
  id: string,
  download: boolean,
) {
  const file = await database().first<any>("student_files", { id: id });
  if (!file) throw new ApiError("File not found.", 404);
  if (!file.student_id) {
    if (
      file.uploaded_by !== user.id ||
      !["admin", "principal", "clerk"].includes(user.role)
    )
      throw new ApiError("This file is unavailable.", 403);
  } else {
    if (
      !["admin", "principal", "clerk"].includes(user.role) &&
      !(user.role === "student" && user.studentId === file.student_id)
    )
      throw new ApiError("This student file is private.", 403);
    const student = await database().first<{ profile: string }>(
      "students",
      { id: file.student_id },
      { projection: { profile: 1 } },
    );
    if (
      !student ||
      !profileFileIds(JSON.parse(student.profile) as AdmissionProfile).includes(
        id,
      )
    )
      throw new ApiError("File no longer attached to this student.", 404);
  }
  const object = await database().first("student_file_data", { id });
  if (!object)
    throw new ApiError(
      "File unavailable. Ask the college office to upload it again.",
      404,
    );
  const filename = encodeURIComponent(file.filename).replace(
    /['()*]/g,
    (c: string) => "%" + c.charCodeAt(0).toString(16),
  );
  return new Response(new Uint8Array(object.bytes.buffer), {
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
export async function discardStudentFile(user: User, id: string) {
  const count = await database().remove("student_files", {
    id,
    uploaded_by: user.id,
    student_id: null,
  });
  if (!count)
    throw new ApiError(
      "Only your own unattached uploads can be discarded.",
      403,
    );
  await database().remove("student_file_data", { id });
}
