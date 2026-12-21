import { database } from "@/backend/db";
import { ApiError, checkOrigin, currentUser, failure } from "@/backend/server/security";
import {
  boundedForm,
  uploadStudentFile,
  readStudentFile,
  discardStudentFile,
} from "@/backend/server/student-files";
export async function GET(request: Request) {
  try {
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    const url = new URL(request.url),
      id = url.searchParams.get("id");
    if (id)
      return await readStudentFile(
        user,
        id,
        url.searchParams.get("download") === "1",
      );
    if (!["admin", "principal", "clerk"].includes(user.role))
      throw new ApiError(
        "Only the college office can manage unused uploads.",
        403,
      );
    const files = {
      results: await database().find(
        "student_files",
        { uploaded_by: user.id, student_id: null },
        {
          projection: { id: 1, kind: 1, filename: 1, mime_type: 1, size: 1 },
          sort: { created_at: -1 },
        },
      ),
    };
    return Response.json(
      { files: files.results },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request, "multipart/form-data");
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    if (!["admin", "principal", "clerk"].includes(user.role))
      throw new ApiError(
        "Only the college office can upload admission files.",
        403,
      );
    return Response.json(
      { file: await uploadStudentFile(user, await boundedForm(request)) },
      { status: 201 },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(request: Request) {
  try {
    checkOrigin(request);
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    if (!["admin", "principal", "clerk"].includes(user.role))
      throw new ApiError("Only the college office can manage uploads.", 403);
    const body = (await request.json()) as { id?: string };
    await discardStudentFile(user, String(body.id || ""));
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
