import { accountEntryData, createAccount } from "@/backend/server/account-entry";
import { accountData, changeAccess } from "@/backend/server/accounts";
import { ApiError, checkOrigin, currentUser, failure } from "@/backend/server/security";
export async function GET(request: Request) {
  try {
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    return Response.json(
      new URL(request.url).searchParams.get("view") === "entry"
        ? await accountEntryData(user)
        : await accountData(user),
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const user = await currentUser(request);
    if (!user) throw new ApiError("Please sign in.", 401);
    const body = (await request.json()) as Record<string, unknown>;
    if (body.action === "create")
      return Response.json(await createAccount(user, body), { status: 201 });
    return Response.json(await changeAccess(user, body));
  } catch (e) {
    return failure(e);
  }
}
