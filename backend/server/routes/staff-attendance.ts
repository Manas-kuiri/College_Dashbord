import { transaction } from "@/backend/db";
import { ApiError, checkOrigin, currentUser, failure } from "../security";
import {
  markOwnAttendance,
  ownAttendance,
  requireStaff,
} from "../staff-attendance";

export async function GET(request: Request) {
  try {
    return await transaction(async () => {
      const user = await currentUser(request);
      if (!user) throw new ApiError("Please sign in.", 401);
      requireStaff(user);
      const params = new URL(request.url).searchParams;
      if (
        [...params.keys()].some((key) => key !== "month") ||
        params.getAll("month").length > 1
      )
        throw new ApiError("Only your own attendance month can be selected.");
      return Response.json(
        await ownAttendance(user, params.get("month") || undefined),
        {
          headers: { "Cache-Control": "no-store" },
        },
      );
    });
  } catch (error) {
    return failure(error, false);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    if (new URL(request.url).search)
      throw new ApiError(
        "Attendance submissions do not accept query parameters.",
      );
    return Response.json(await markOwnAttendance(user, await request.json()), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
