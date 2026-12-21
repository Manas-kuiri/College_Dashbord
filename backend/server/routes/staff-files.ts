import { transaction } from "@/backend/db";
import { ApiError, checkOrigin, currentUser, failure } from "../security";
import { boundedForm } from "../upload-validation";
import { requireStaffRegistrar } from "../staff-access";
import {
  uploadStaffFile,
  readStaffFile,
  unusedStaffFiles,
  discardStaffFile,
} from "../staff-files";
export async function GET(request: Request) {
  try {
    return await transaction(async () => {
      const user = await currentUser(request);
      if (!user) throw new ApiError("Please sign in.", 401);
      const url = new URL(request.url),
        id = url.searchParams.get("id");
      return id
        ? await readStaffFile(
            user,
            id,
            url.searchParams.get("download") === "1",
          )
        : Response.json(
            { files: await unusedStaffFiles(user) },
            { headers: { "Cache-Control": "no-store" } },
          );
    });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request, "multipart/form-data");
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    requireStaffRegistrar(user);
    return Response.json(
      { file: await uploadStaffFile(user, await boundedForm(request)) },
      { status: 201 },
    );
  } catch (error) {
    return failure(error);
  }
}
export async function DELETE(request: Request) {
  try {
    checkOrigin(request);
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    await discardStaffFile(user, String((await request.json()).id || ""));
    return Response.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
