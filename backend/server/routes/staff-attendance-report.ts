import { transaction } from "@/backend/db";
import { ApiError, currentUser, failure } from "../security";
import {
  requirePrincipalReport,
  staffAttendanceReport,
} from "../staff-attendance";

export async function GET(request: Request) {
  try {
    return await transaction(async () => {
      const user = await currentUser(request);
      if (!user) throw new ApiError("Please sign in.", 401);
      requirePrincipalReport(user);
      const params = new URL(request.url).searchParams;
      if (
        [...params.keys()].some((key) => key !== "date") ||
        params.getAll("date").length > 1
      )
        throw new ApiError("Choose a report date.");
      return Response.json(
        await staffAttendanceReport(user, params.get("date") || undefined),
        {
          headers: { "Cache-Control": "no-store" },
        },
      );
    });
  } catch (error) {
    return failure(error, false);
  }
}
