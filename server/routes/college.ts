import { collegeData, mutateCollege } from "@/server/college";
import { ApiError, checkOrigin, currentUser, failure } from "@/server/security";
export async function GET(request: Request) {
  try {
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    return Response.json(await collegeData(user), {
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
    if (!user) throw new ApiError("Please sign in.", 401);
    return Response.json(await mutateCollege(user, await request.json()));
  } catch (e) {
    return failure(e);
  }
}
