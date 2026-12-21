import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { closeDatabase } from "../db";
import { initializeDatabase } from "../db/schema";
import { ensureCollegeCatalog } from "../server/college-catalog";
import { hashPassword } from "../../lib/passwords";
import { provisionPrincipal } from "../server/bootstrap";
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error(
    "Run npm run setup:principal in an interactive terminal. Passwords are entered privately.",
  );
  process.exit(1);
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
async function secret(label: string) {
  process.stdout.write(label);
  hidden = true;
  try {
    return await prompt.question("");
  } finally {
    hidden = false;
    process.stdout.write("\n");
  }
}
try {
  await initializeDatabase();
  await ensureCollegeCatalog();
  const name = await prompt.question("Principal full name: ");
  const email = await prompt.question("Principal login email: ");
  const password = await secret("Password (12–128 characters): ");
  const confirm = await secret("Confirm password: ");
  if (password.length < 12 || password.length > 128 || password !== confirm)
    throw new Error("Use matching passwords with 12–128 characters.");
  const created = await provisionPrincipal({
    name,
    email,
    passwordHash: await hashPassword(password),
  });
  console.log(
    created
      ? "Principal created. Run npm run dev and sign in as Principal using your chosen credentials."
      : "An administrator already exists. Existing accounts and passwords were not changed.",
  );
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message.replace(
          /mongodb(?:\+srv)?:\/\/[^\s]+/g,
          "[connection string hidden]",
        )
      : "Principal setup failed.",
  );
  process.exitCode = 1;
} finally {
  prompt.close();
  await closeDatabase();
}
