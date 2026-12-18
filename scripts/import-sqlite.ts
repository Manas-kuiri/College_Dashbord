import { closeDatabase } from "../db";
import { importSQLite } from "./lib/import-sqlite";
const args = process.argv.slice(2);
if (!args[0] || args[0] === "--help") {
  console.log(
    'Usage: npm run db:import -- "C:\\backup\\college.sqlite" ["C:\\backup\\files.json"]\nStop the old app first. Import a version 2.4 backup into an empty Atlas database.\nThe optional JSON maps every student_files.id to its exported R2 file path. It is required if uploads exist.\nExisting IDs and password hashes are preserved. Sessions are not imported; users sign in again.',
  );
} else {
  try {
    const counts = await importSQLite(args[0], args[1]);
    for (const [name, count] of Object.entries(counts))
      console.log(`${name}: ${count}`);
    console.log(
      "Import complete. Existing passwords and IDs retained. Run npm run db:setup to apply account security, then start the portal. Existing users choose a new password at first sign-in.",
    );
  } catch (error) {
    console.error("Import failed; the source database was not changed.");
    if (error instanceof Error)
      console.error(
        error.message.replace(
          /mongodb(?:\+srv)?:\/\/[^\s]+/g,
          "[connection string hidden]",
        ),
      );
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}
