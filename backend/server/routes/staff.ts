import { transaction } from "@/backend/db";
import { ApiError, checkOrigin, currentUser, failure } from "../security";
import {
  staffDirectory,
  staffDetail,
  saveStaffRegistration,
  removeStaffAccount,
} from "../staff-registration";

export async function GET(request: Request) {
  try {
    return await transaction(async () => {
      const user = await currentUser(request);
      if (!user) throw new ApiError("Please sign in.", 401);
      const id = new URL(request.url).searchParams.get("id");
      return Response.json(
        id
          ? await staffDetail(user, id === "me" ? user.id : id)
          : await staffDirectory(user),
        { headers: { "Cache-Control": "no-store" } },
      );
    });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    const body = await request.json();
    if (
      (body.action === "create" && body.id) ||
      (body.action === "resubmit" && !body.id)
    )
      throw new ApiError(
        "Choose create for a new registration or resubmit with its record ID.",
      );
    if (body.action === "create" || body.action === "resubmit")
      return Response.json(await saveStaffRegistration(user, body), {
        status: body.action === "create" ? 201 : 200,
      });
    if (body.action === "remove")
      return Response.json(await removeStaffAccount(user, body));
    throw new ApiError("Unknown staff action.");
  } catch (error) {
    return failure(error);
  }
}
