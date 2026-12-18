import { initializeDatabase } from "../db/schema";
import { closeDatabase } from "../db";
import { ensureCollegeCatalog } from "../server/college-catalog";
import { ensureStaffOffices } from "../server/staff-offices";
import { setupSecurity } from "./lib/security-setup";
import { ensureWorkspaceUpgrade } from "../server/work/upgrade";
try {
  await initializeDatabase();
  await ensureCollegeCatalog();
  await ensureStaffOffices();
  await setupSecurity();
  await ensureWorkspaceUpgrade();
  console.log(
    "MongoDB ready: staff registration, private documents, college departments and offices configured.\nKeep .college-auth-key private and preserve it during upgrades and recovery.\nNew college only: npm run setup:principal\nExisting college: npm run dev",
  );
} catch (error) {
  console.error(
    "Database setup failed. Check .env, your Atlas database user, network IP access list and cluster availability.",
  );
  if (error instanceof Error)
    console.error(
      error.name,
      error.message.replace(
        /mongodb(?:\+srv)?:\/\/[^\s]+/g,
        "[connection string hidden]",
      ),
    );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
