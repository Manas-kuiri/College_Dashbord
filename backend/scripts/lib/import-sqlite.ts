import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { database, transaction } from "../../db";
import { collections, initializeDatabase } from "../../db/schema";

// Frozen v2.4 source schema. New Atlas-only collections must not become required
// tables in old SQLite backups. All destination collections are still checked.
export const legacySQLiteTables = [
  "users",
  "students",
  "payments",
  "records",
  "attendance",
  "departments",
  "account_audit",
  "service_requests",
  "submissions",
  "book_loans",
  "allocations",
  "college_audit",
  "student_files",
] as const;
const tables = legacySQLiteTables;
/** Owner-operated, offline import. Source is read-only; destination must be empty. */
export async function importSQLite(filename: string, manifestFile?: string) {
  const source = new DatabaseSync(resolve(filename), { readOnly: true });
  const snapshot: Record<string, any[]> = {};
  try {
    source.exec("BEGIN");
    const available = new Set(
      source
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all()
        .map((r) => r.name),
    );
    for (const name of tables) {
      if (!available.has(name))
        throw new Error(
          `Missing ${name}. Upgrade the old project through migration 0005 before importing.`,
        );
      snapshot[name] = source.prepare(`SELECT * FROM "${name}"`).all();
    }
    if (source.prepare("PRAGMA foreign_key_check").all().length)
      throw new Error(
        "The source database has broken references. Repair the backup before importing.",
      );
    const columns = source
      .prepare("PRAGMA table_info(users)")
      .all()
      .map((c) => c.name);
    if (!columns.includes("login_id"))
      throw new Error(
        "Upgrade the source database through migration 0005 first.",
      );
    if (!snapshot.college_audit.some((r) => r.id === "college-departments-v1"))
      throw new Error(
        "Open the existing version 2.4 portal once so its college catalogue upgrade completes before taking the backup.",
      );
    source.exec("COMMIT");
  } finally {
    source.close();
  }
  const manifest: Record<string, string> = manifestFile
    ? JSON.parse(await readFile(resolve(manifestFile), "utf8"))
    : {};
  const files: { id: string; bytes: Buffer }[] = [];
  for (const file of snapshot.student_files) {
    if (typeof manifest[file.id] !== "string")
      throw new Error(
        `Supply a private file export mapping for upload ${file.id}. No data was imported.`,
      );
    const bytes = await readFile(
      resolve(dirname(resolve(manifestFile!)), manifest[file.id]),
    );
    if (bytes.length !== file.size || bytes.length > 5 * 1024 * 1024)
      throw new Error(
        `Upload ${file.id} does not match its stored size. No data was imported.`,
      );
    files.push({ id: file.id, bytes });
  }
  await initializeDatabase();
  const db = database();
  await transaction(async () => {
    for (const name of collections)
      if (await db.count(name))
        throw new Error(
          "Destination is not empty. Use a new MONGODB_DB name; existing data will never be replaced by this import.",
        );
    for (const name of tables)
      for (const row of snapshot[name]) await db.insert(name, row);
    for (const file of files) await db.insert("student_file_data", file);
  });
  return Object.fromEntries(
    tables.map((name) => [name, snapshot[name].length]),
  );
}
