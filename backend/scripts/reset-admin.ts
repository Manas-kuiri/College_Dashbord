import { createInterface } from "node:readline/promises";
import { resolve } from "node:path";
import { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { audit, closeDatabase, database, transaction } from "../db";
import { hashPassword } from "../../lib/passwords";

type Administrator = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "principal";
};
const eligible = { role: { $in: ["admin", "principal"] }, status: "approved" };

// Owner terminal only: never import this module into an HTTP route or React.
export function listAdministrators(): Promise<Administrator[]> {
  return database().find<Administrator>("users", eligible, {
    projection: { id: 1, name: 1, email: 1, role: 1 },
    sort: { email: 1 },
  });
}

export async function resetAdministratorPassword(
  id: string,
  email: string,
  password: string,
): Promise<Administrator> {
  if (
    typeof id !== "string" ||
    !id ||
    typeof email !== "string" ||
    !email ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    throw new Error(
      "Select an existing administrator and use a password with 12–128 characters.",
    );
  const passwordHash = await hashPassword(password);
  return transaction(async () => {
    const db = database();
    const filter = { id, email, ...eligible };
    const account = await db.first<Administrator>("users", filter, {
      projection: { id: 1, name: 1, email: 1, role: 1 },
    });
    if (!account)
      throw new Error(
        "An approved Principal or Super Administrator with those details was not found. No account was changed.",
      );
    if (
      (await db.update("users", filter, {
        password_hash: passwordHash,
        must_change_password: false,
        temporary_password_expires_at: null,
      })) !== 1
    )
      throw new Error("The selected account changed. Run the command again.");
    await db.remove("sessions", { user_id: account.id });
    await audit(
      "account_audit",
      "owner-cli",
      account.id,
      "owner-password-reset",
      {
        source: "local-owner-cli",
      },
    );
    return account;
  });
}

async function main() {
  if (
    !process.stdin.isTTY ||
    !process.stdout.isTTY ||
    process.argv.length > 2
  ) {
    console.error(
      "Run npm run reset:admin in an interactive terminal. Enter passwords only in the hidden prompts, not as command arguments.",
    );
    process.exitCode = 1;
    return;
  }
  let hidden = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!hidden) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const prompt = createInterface({
    input: process.stdin,
    output,
    terminal: true,
  });
  const abort = new AbortController();
  prompt.on("SIGINT", () => abort.abort());
  const question = (label: string) =>
    prompt.question(label, { signal: abort.signal });
  async function secret(label: string) {
    process.stdout.write(label);
    hidden = true;
    try {
      return await question("");
    } finally {
      hidden = false;
      process.stdout.write("\n");
    }
  }
  try {
    console.log("Connecting to the college database configured in .env…");
    const accounts = await listAdministrators();
    if (!accounts.length)
      throw new Error(
        "No approved administrator was found. Check MONGODB_DB and your cluster. setup:principal is only for a database without an administrator.",
      );
    console.table(
      accounts.map((account, index) => ({
        Number: index + 1,
        Name: account.name,
        "Login email": account.email,
        Role: account.role === "admin" ? "Super Administrator" : "Principal",
      })),
    );
    const choice = (
      await question("Account number to reset (blank to cancel): ")
    ).trim();
    if (!choice) {
      console.log("Cancelled. No password changed.");
      return;
    }
    if (!/^[1-9]\d*$/.test(choice) || !accounts[Number(choice) - 1])
      throw new Error("Choose an account number from the displayed list.");
    const account = accounts[Number(choice) - 1];
    const password = await secret("New password (12–128 characters): ");
    const confirm = await secret("Confirm new password: ");
    if (password !== confirm)
      throw new Error("Passwords do not match. No account was changed.");
    abort.signal.throwIfAborted();
    await resetAdministratorPassword(account.id, account.email, password);
    console.log(
      "Password reset successfully. Previous sessions for this account have been signed out.",
    );
    console.log(`Login email: ${account.email}`);
    console.log(
      `Select role: ${account.role === "admin" ? "Super Administrator" : "Principal"}`,
    );
    console.log(
      "Run npm run dev and sign in with your new password. If login was rate-limited, wait up to 15 minutes before trying again.",
    );
  } catch (error) {
    if (abort.signal.aborted) {
      console.error("Reset cancelled.");
      process.exitCode = 130;
    } else {
      console.error(
        "Administrator reset failed:",
        error instanceof Error
          ? error.message.replace(
              /mongodb(?:\+srv)?:\/\/[^\s]+/g,
              "[connection string hidden]",
            )
          : "Unexpected error.",
      );
      process.exitCode = 1;
    }
  } finally {
    prompt.close();
    await closeDatabase();
  }
}

// File URLs also work when Node is launched from a Windows drive path.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await main();
