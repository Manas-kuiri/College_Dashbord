import { currentUser, ApiError, failure } from "../security";
import { privatePDF, verifyDocument } from "../work/pdf";
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    if (url.pathname === "/api/document-verify")
      return await verifyDocument(url.searchParams.get("token") || "");
    const u = await currentUser(request);
    if (!u) throw new ApiError("Please sign in.", 401);
    return await privatePDF(u, url.searchParams.get("id") || "");
  } catch (e) {
    return failure(e);
  }
}
