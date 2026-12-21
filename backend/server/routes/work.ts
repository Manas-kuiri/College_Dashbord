import { currentUser, checkOrigin, ApiError, failure } from "../security";
import { workData, workAction } from "../work";
export async function GET(request: Request) {
  try {
    const u = await currentUser(request);
    if (!u) throw new ApiError("Please sign in.", 401);
    return Response.json(
      await workData(
        u,
        new URL(request.url).searchParams.get("module") || "tasks",
      ),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const u = await currentUser(request);
    if (!u) throw new ApiError("Please sign in.", 401);
    return Response.json(await workAction(u, await request.json()));
  } catch (e) {
    return failure(e);
  }
}
