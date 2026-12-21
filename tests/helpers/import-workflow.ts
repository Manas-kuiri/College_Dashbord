import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { database, mongo } from "../../backend/db";
import {
  importSQLite,
  legacySQLiteTables,
} from "../../backend/scripts/lib/import-sqlite";

export async function verifyImport(
  check: (condition: unknown, label: string) => void,
) {
  if (!process.env.MONGODB_DB?.startsWith("college_test_"))
    throw new Error("Import fixture must use an isolated test database.");
  const folder = await mkdtemp(join(tmpdir(), "college-import # "));
  const filename = join(folder, "college.sqlite"),
    manifestPath = join(folder, "files.json");
  const db = database();
  const tables = legacySQLiteTables;
  // Frozen columns from the v2.4 migrations: Atlas-only security fields are not
  // SQLite columns and must not leak into this backwards-compatibility fixture.
  const legacyColumns: Record<string, string[]> = JSON.parse(
    await readFile(
      new URL("../fixtures/legacy-sqlite-columns.json", import.meta.url),
      "utf8",
    ),
  );
  const before: Record<string, any[]> = {};
  const source = new DatabaseSync(filename);
  const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
  try {
    for (const table of tables) {
      const rows = await db.find(table);
      before[table] = rows;
      const columns = legacyColumns[table];
      const types = columns.map((key) =>
        typeof rows.find(
          (row) => row[key] !== null && row[key] !== undefined,
        )?.[key] === "number"
          ? "INTEGER"
          : "TEXT",
      );
      source.exec(
        `CREATE TABLE ${quote(table)} (${columns.map((key, i) => quote(key) + " " + types[i]).join(", ")})`,
      );
      const insert = source.prepare(
        `INSERT INTO ${quote(table)} (${columns.map(quote).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
      );
      for (const row of rows)
        insert.run(...columns.map((key) => row[key] ?? null));
    }
  } finally {
    source.close();
  }
  try {
    const manifest: Record<string, string> = {};
    for (const file of before.student_files) {
      const data = await db.first("student_file_data", { id: file.id });
      manifest[file.id] = file.id + ".bin";
      await writeFile(join(folder, manifest[file.id]), data.bytes.buffer);
    }
    await writeFile(manifestPath, JSON.stringify(manifest));
    await assert.rejects(
      importSQLite(filename, manifestPath),
      /Destination is not empty/,
    );
    check(
      (await db.count("students")) === before.students.length,
      "Import refuses to overwrite existing data",
    );
    await (await mongo()).dropDatabase();
    await assert.rejects(importSQLite(filename), /private file export mapping/);
    check(
      (await db.count("users")) === 0,
      "Missing uploads stop migration before records are imported",
    );
    const counts = await importSQLite(filename, manifestPath);
    check(
      counts.users === before.users.length &&
        counts.students === before.students.length,
      "SQLite migration preserves account and student counts",
    );
    check(
      (await db.count("staff_attendance")) === 0,
      "Legacy SQLite import needs no staff attendance table and creates an empty Atlas staff register",
    );
    const oldStudent = before.users.find((u) => u.role === "student");
    const current = await db.first("users", { id: oldStudent.id });
    check(
      current.login_id === oldStudent.login_id &&
        current.password_hash === oldStudent.password_hash,
      "Migration preserves existing login IDs and password hashes",
    );
    check(
      (await db.count("sessions")) === 0,
      "Migration does not import old sessions",
    );
    check(
      (await db.count("student_file_data")) === before.student_files.length,
      "Migration retains every private file with its original owner metadata",
    );
    const rawStudent = await (
      await mongo()
    )
      .collection("students")
      .findOne({ id: before.students[0].id });
    check(
      rawStudent && typeof rawStudent.profile === "object",
      "Legacy profile JSON becomes a native MongoDB object",
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
