import { database } from "@/backend/db";
import { canRegisterStaff, staffRoles } from "@/lib/staff-registration";
import type { User } from "@/lib/types";
import { ApiError } from "./security";
import { protectedAccountIds } from "./account-protection";

export function requireStaffRegistrar(user: User) {
  if (!canRegisterStaff(user.role))
    throw new ApiError(
      "Only the Principal or College Office can register staff.",
      403,
    );
}
export async function requireStaffSchema() {
  if (
    !(await database().first("system", {
      key: "staff-registration-schema",
      version: 1,
    }))
  )
    throw new ApiError(
      "Run npm run db:setup to finish the staff registration upgrade.",
      503,
    );
}
export async function staffReadableBy(user: User, staffId: string) {
  if (user.role === "student") return false;
  if (user.id === staffId) return true;
  if (
    !canRegisterStaff(user.role) ||
    (await protectedAccountIds()).has(staffId)
  )
    return false;
  const account = await database().first("users", { id: staffId });
  return !!account && staffRoles.includes(account.role);
}
