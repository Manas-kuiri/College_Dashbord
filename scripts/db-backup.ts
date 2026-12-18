import { mkdir, mkdtemp, rm, link } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { closeDatabase, database, mongo, transaction } from "../db";
import { backupKey, encryptBackup } from "./lib/backup-crypto";
import { runDatabaseTool } from "./lib/database-tools";

export async function createCollegeBackup(destination: string) {
  backupKey(); // Fail before taking a maintenance lease if the encryption key is missing.
  const db = await mongo(),
    name = db.databaseName;
  if (
    !/^[a-zA-Z0-9_-]{1,63}$/.test(name) ||
    ["admin", "local", "config"].includes(name)
  )
    throw new Error("Select a college database.");
  const repository = database(),
    token = crypto.randomUUID();
  await transaction(async () => {
    const lease = await repository.first("system", {
      key: "backup-maintenance",
    });
    if (lease?.expires_at > Date.now())
      throw new Error("A database backup is already running.");
    await repository.upsert(
      "system",
      { key: "backup-maintenance" },
      { token, expires_at: Date.now() + 120000 },
      { key: "backup-maintenance" },
    );
  });
  let renewalFailed = false;
  const timer = setInterval(() => {
    void transaction(async () => {
      if (
        (await repository.update(
          "system",
          { key: "backup-maintenance", token, expires_at: { $gt: Date.now() } },
          { expires_at: Date.now() + 120000 },
        )) !== 1
      )
        renewalFailed = true;
    }).catch(() => {
      renewalFailed = true;
    });
  }, 20000);
  let directory: string | undefined;
  const partial = destination + "." + token + ".partial";
  try {
    directory = await mkdtemp(join(tmpdir(), "college-backup-"));
    const archive = join(directory, "snapshot.archive.gz");
    const counts: Record<string, number> = {};
    for (const collection of await db
      .listCollections({}, { nameOnly: true })
      .toArray()) {
      if (["system", "sessions", "login_attempts"].includes(collection.name))
        continue;
      counts[collection.name] = await db
        .collection(collection.name)
        .countDocuments();
    }
    await runDatabaseTool("mongodump", [
      "--db=" + name,
      "--archive=" + archive,
      "--gzip",
      "--excludeCollection=system",
      "--excludeCollection=sessions",
      "--excludeCollection=login_attempts",
    ]);
    if (renewalFailed)
      throw new Error(
        "Backup maintenance could not be renewed. The incomplete backup was discarded; retry.",
      );
    const lease = await repository.first("system", {
      key: "backup-maintenance",
      token,
    });
    if (!lease || lease.expires_at <= Date.now())
      throw new Error("Backup maintenance expired. Retry the backup.");
    await encryptBackup(archive, partial, {
      format: 1,
      database: name,
      createdAt: new Date().toISOString(),
      collections: counts,
    });
    // The generated filename is unique; the CLI never overwrites an existing backup.
    if (renewalFailed)
      throw new Error("Backup maintenance renewal failed. Retry the backup.");
    await link(partial, destination);
  } finally {
    clearInterval(timer);
    try {
      await transaction(() =>
        repository.remove("system", { key: "backup-maintenance", token }),
      );
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
      await rm(partial, { force: true });
    }
  }
  return destination;
}
async function main() {
  if (process.argv.length > 3)
    throw new Error("Usage: npm run db:backup -- [backup-directory]");
  const directory = resolve(process.argv[2] || "backups");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = join(
    directory,
    "college-" +
      new Date().toISOString().replaceAll(":", "-") +
      "-" +
      crypto.randomUUID().slice(0, 8) +
      ".rcbackup",
  );
  console.log(
    "Backing up college records. Portal writes are temporarily paused; other database writers must remain stopped.",
  );
  await createCollegeBackup(file);
  console.log("Encrypted backup created: " + file);
  console.log(
    "Preserve the backup key and authenticator key separately. Test a restore into a new database before relying on this backup.",
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main()
    .catch((error) => {
      console.error(
        "Backup failed:",
        error instanceof Error ? error.message : "Unknown error",
      );
      process.exitCode = 1;
    })
    .finally(closeDatabase);
}
