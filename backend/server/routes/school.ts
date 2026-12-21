import { ApiError, checkOrigin, currentUser, failure } from "@/backend/server/security";
import { loadSchool, mutateSchool } from "@/backend/server/school";
export async function GET(request: Request) {
  try {
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in to continue.", 401);
    return Response.json(await loadSchool(user), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in to continue.", 401);
    return Response.json(await mutateSchool(user, await request.json()), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
