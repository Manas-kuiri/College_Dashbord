import { MongoClient } from "mongodb";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { initializeDatabase } from "../db/schema";
import { decryptBackup } from "./lib/backup-crypto";
import { runDatabaseTool } from "./lib/database-tools";

export function validateRestoreTarget(
  target: string,
  current: string,
  source: string,
) {
  if (
    !/^[a-zA-Z0-9_-]{1,63}$/.test(target) ||
    [current, source, "admin", "config", "local"].includes(target)
  )
    throw new Error(
      "Restore requires a different, new database name. The configured/live and source databases cannot be overwritten.",
    );
}
export async function restoreCollegeBackup(source: string, target: string) {
  const directory = await mkdtemp(join(tmpdir(), "college-restore-"));
  const archive = join(directory, "snapshot.archive.gz");
  let client: MongoClient | undefined;
  try {
    const manifest = await decryptBackup(source, archive);
    validateRestoreTarget(
      target,
      process.env.MONGODB_DB || "raghunathpur_college",
      manifest.database,
    );
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error("Configure MONGODB_URI before restoring.");
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
    await client.connect();
    const db = client.db(target);
    if ((await db.listCollections({}, { nameOnly: true }).toArray()).length)
      throw new Error(
        "The restore target already contains collections. Choose a new database; nothing was overwritten.",
      );
    await db.createCollection("_restore_in_progress");
    try {
      await runDatabaseTool("mongorestore", [
        "--archive=" + archive,
        "--gzip",
        "--nsInclude=" + manifest.database + ".*",
        "--nsFrom=" + manifest.database + ".*",
        "--nsTo=" + target + ".*",
        "--stopOnError",
        "--maintainInsertionOrder",
      ]);
      for (const [collection, count] of Object.entries(manifest.collections))
        if ((await db.collection(collection).countDocuments()) !== count)
          throw new Error(
            "Restored document counts do not match the backup manifest.",
          );
      await initializeDatabase(db);
      await db
        .collection("system")
        .updateOne(
          { key: "security-hardening-version" },
          { $set: { version: 1 } },
          { upsert: true },
        );
      await db.collection("_restore_in_progress").drop();
    } catch (error) {
      throw new Error(
        `Restore to ${target} did not complete. Do not use this partial database; inspect it and retry with another new name. ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
    return {
      database: target,
      collections: Object.keys(manifest.collections).length,
      records: Object.values(manifest.collections).reduce((a, b) => a + b, 0),
    };
  } finally {
    await client?.close();
    await rm(directory, { recursive: true, force: true });
  }
}
async function main() {
  const [file, target, ...extra] = process.argv.slice(2);
  if (!file || !target || extra.length)
    throw new Error(
      "Usage: npm run db:restore -- path-to-backup.rcbackup new_restore_database",
    );
  const result = await restoreCollegeBackup(resolve(file), target);
  console.log(
    `Restore verified: ${result.records} records across ${result.collections} collections in ${result.database}.`,
  );
  console.log(
    "Live configuration was not changed. Preserve the matching .college-backup-key, then verify admissions, receipts, reports and sign-in in an isolated test instance before switching.",
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch((error) => {
    console.error(
      "Restore failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    process.exitCode = 1;
  });
