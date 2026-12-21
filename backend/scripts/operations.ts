import "dotenv/config";
import { mkdir, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { closeDatabase, transaction } from "../db";
import { createCollegeBackup } from "./db-backup";
import { create, dayIST, db } from "../server/work/common";
import type { User } from "../../lib/types";
const actor = {
  id: "operations-job",
  name: "Scheduled operations",
  role: "admin",
} as User;
let title = "Scheduled operations",
  status = "Healthy",
  note = "";
try {
  const command = process.argv[2];
  if (!["check", "backup"].includes(command))
    throw new Error("Use npm run ops:check or npm run ops:backup.");
  if (!process.env.COLLEGE_BACKUP_DIR)
    throw new Error(
      "Set COLLEGE_BACKUP_DIR to a protected backup destination.",
    );
  const directory = resolve(process.env.COLLEGE_BACKUP_DIR);
  if (command === "backup") {
    title = "Encrypted scheduled backup";
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const file = join(
      directory,
      `college-${new Date().toISOString().replace(/[:.]/g, "-")}.rcbackup`,
    );
    await createCollegeBackup(file);
    note =
      "Encrypted archive created. Verify and copy to an independent protected storage destination.";
  } else {
    title = "Backup freshness and worker health";
    if (
      !(await db.first("system", {
        key: "college-workspace-schema",
        version: 1,
      }))
    )
      throw new Error("Workspace upgrade is missing.");
    const files = (await readdir(directory)).filter((f) =>
      f.endsWith(".rcbackup"),
    );
    let latest = 0;
    for (const f of files)
      latest = Math.max(latest, (await stat(join(directory, f))).mtimeMs);
    const maxHours = Number(process.env.BACKUP_MAX_AGE_HOURS || 36);
    if (!Number.isFinite(maxHours) || maxHours < 1 || maxHours > 720)
      throw new Error("BACKUP_MAX_AGE_HOURS must be between 1 and 720.");
    if (!latest || Date.now() - latest > maxHours * 3600000)
      throw new Error(
        "No recent encrypted backup found. Check the scheduled backup task.",
      );
    const stalled = await db.find("work_items", {
      kind: "gateway-job",
      status: { $in: ["Needs reconciliation", "Processing"] },
    });
    if (
      stalled.some(
        (j) =>
          j.status === "Needs reconciliation" ||
          Date.parse(j.startedAt) < Date.now() - 10 * 60000,
      )
    )
      throw new Error("A payment job requires manual provider reconciliation.");
    note = `Latest backup age: ${Math.round((Date.now() - latest) / 360000) / 10} hours. File freshness does not prove restorability; perform a restore drill.`;
  }
} catch (e) {
  status = "Failed";
  note = e instanceof Error ? e.message : "Operations failed.";
  process.exitCode = 1;
}
try {
  await transaction(() =>
    create(actor, "operation-check", { title, status, date: dayIST(), note }),
  );
  console.log(`${status}: ${note}`);
} catch {
  console.error(
    "Operations failed and the database could not store the check result. Inspect the scheduler's error log.",
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
