import { database } from "@/backend/db";

/** Never allow portal administrators to take over current or former Principals.
 * The historical flag survives a role change performed by the server owner.
 */
export async function protectedAccountIds(): Promise<Set<string>> {
  const db = database();
  const users = await db.find(
    "users",
    {
      $or: [
        { role: { $in: ["admin", "principal"] } },
        { principal_protected: true },
      ],
    },
    { projection: { id: 1 } },
  );
  const privateRecords = await db.find(
    "staff_attendance",
    { principal_private: true },
    {
      projection: { user_id: 1 },
    },
  );
  return new Set([
    ...users.map((u) => u.id),
    ...privateRecords.map((r) => r.user_id),
  ]);
}
