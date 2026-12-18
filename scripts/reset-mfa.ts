import { createInterface } from "node:readline/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { audit, closeDatabase, database, transaction } from "../db";

/** Trusted server owner only; not exported through any HTTP route. */
export async function resetAuthenticator(id: string, email: string) {
  return transaction(async () => {
    const db = database();
    const user = await db.first("users", { id, email, status: "approved" });
    if (!user)
      throw new Error(
        "The approved account was not found. Nothing was changed.",
      );
    await db.update(
      "users",
      { id, email },
      {
        mfa_secret: null,
        mfa_pending_secret: null,
        mfa_pending_expires: null,
        mfa_last_step: -1,
        mfa_recovery_hashes: [],
        mfa_enabled_at: null,
      },
    );
    await db.remove("sessions", { user_id: id });
    await audit("account_audit", "owner-cli", id, "owner-authenticator-reset");
  });
}
async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.length > 2)
    throw new Error(
      "Run npm run reset:mfa in the server owner's interactive terminal.",
    );
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    console.log(
      "Verify the account owner's identity before resetting their authenticator. This signs out all sessions and invalidates recovery codes.",
    );
    const email = (await prompt.question("Account email (blank to cancel): "))
      .trim()
      .toLowerCase();
    if (!email) return;
    const user = await database().first("users", { email, status: "approved" });
    if (!user) throw new Error("Approved account not found.");
    console.log(`Account: ${user.name} (${user.role})`);
    if (
      (await prompt.question("Type the same account email again to confirm: "))
        .trim()
        .toLowerCase() !== email
    )
      throw new Error("Confirmation did not match. Nothing changed.");
    await resetAuthenticator(user.id, email);
    console.log(
      "Authenticator reset. The account keeps its existing password and role. Required roles must enroll a new authenticator at the next sign-in.",
    );
  } finally {
    prompt.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main()
    .catch((error) => {
      console.error(
        "Authenticator recovery failed:",
        error instanceof Error
          ? error.name +
              ": " +
              error.message.replace(
                /mongodb(?:\+srv)?:\/\/[^\s]+/g,
                "[connection string hidden]",
              )
          : "Unknown error",
      );
      process.exitCode = 1;
    })
    .finally(closeDatabase);
}
