import { database } from "@/backend/db";
import { sha } from "@/lib/passwords";

export async function throttleKeys(request: Request, identity: string) {
  return [
    await sha("account|" + identity.toLowerCase()),
    await sha("ip|" + (request.headers.get("x-college-client-ip") || "local")),
  ];
}
export async function isThrottled(keys: string[]) {
  for (const [index, key] of keys.entries()) {
    const row = await database().first("login_attempts", { key });
    if (
      row &&
      row.expires_at > Date.now() &&
      row.count >= (index === 0 ? 8 : 40)
    )
      return true;
  }
  return false;
}
export async function failedAttempt(keys: string[]) {
  for (const key of keys) {
    const row = await database().first("login_attempts", { key }),
      now = Date.now();
    const fresh = !row || row.expires_at <= now;
    await database().upsert(
      "login_attempts",
      { key },
      {
        count: fresh ? 1 : row.count + 1,
        expires_at: fresh ? now + 900000 : row.expires_at,
      },
      { key },
    );
  }
}
export async function clearAccountThrottle(keys: string[]) {
  // A successful login does not clear the aggregate IP failure counter.
  await database().remove("login_attempts", { key: keys[0] });
}
