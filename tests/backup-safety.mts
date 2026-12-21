import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm, access } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { decryptBackup, encryptBackup } from "../backend/scripts/lib/backup-crypto";
import { validateRestoreTarget } from "../backend/scripts/db-restore";
import { assertNoIncompleteRestore } from "../backend/db/schema";
import type { Db } from "mongodb";

const folder = await mkdtemp(join(tmpdir(), "college-backup-test-"));
let checks = 0;
const check = (condition: unknown, message: string) => {
  assert.ok(condition, message);
  checks++;
  console.log("PASS " + message);
};
try {
  const input = join(folder, "archive.gz"),
    output = join(folder, "backup.rcbackup"),
    recovered = join(folder, "recovered.gz");
  const bytes = randomBytes(262144),
    key = randomBytes(32);
  const manifest = {
    format: 1 as const,
    database: "fixture_college",
    createdAt: new Date().toISOString(),
    collections: { students: 2, users: 3, staff_attendance: 1 },
  };
  await writeFile(input, bytes);
  await encryptBackup(input, output, manifest, key);
  const decoded = await decryptBackup(output, recovered, key);
  check(
    (await readFile(recovered)).equals(bytes) &&
      JSON.stringify(decoded) === JSON.stringify(manifest),
    "Encrypted archive and authenticated manifest round-trip without byte loss",
  );
  await assert.rejects(
    () => encryptBackup(input, output, manifest, key),
    /EEXIST/,
  );
  await assert.rejects(() => decryptBackup(output, recovered, key), /EEXIST/);
  check(
    (await readFile(recovered)).equals(bytes),
    "Backup and decrypt destinations cannot overwrite existing files",
  );
  const failed = join(folder, "failed.gz");
  await assert.rejects(() => decryptBackup(output, failed, randomBytes(32)));
  await assert.rejects(() => access(failed));
  check(
    true,
    "Wrong-key decryption fails and removes partial plaintext output",
  );
  const corrupt = await readFile(output);
  corrupt[corrupt.length - 1] ^= 1;
  const tampered = join(folder, "tampered.rcbackup");
  await writeFile(tampered, corrupt);
  await assert.rejects(() => decryptBackup(tampered, failed, key));
  await assert.rejects(() => access(failed));
  check(
    true,
    "Tampered archive cannot be restored or leave a partial plaintext file",
  );
  const changedHeader = await readFile(output);
  const position = changedHeader.indexOf(Buffer.from("fixture_college"));
  changedHeader[position] = "x".charCodeAt(0);
  await writeFile(tampered, changedHeader);
  await assert.rejects(() => decryptBackup(tampered, failed, key));
  check(
    true,
    "Backup metadata changes fail authentication before database restore",
  );
  for (const name of [
    "live_college",
    "fixture_college",
    "admin",
    "config",
    "local",
    "bad.name",
    "../other",
    "",
  ])
    assert.throws(() =>
      validateRestoreTarget(name, "live_college", "fixture_college"),
    );
  validateRestoreTarget(
    "college_restore_test",
    "live_college",
    "fixture_college",
  );
  check(
    true,
    "Restore rejects live, source, system and malformed database names",
  );
  const partialDb = {
    listCollections: () => ({
      toArray: async () => [{ name: "_restore_in_progress" }],
    }),
  } as unknown as Db;
  await assert.rejects(
    () => assertNoIncompleteRestore(partialDb),
    /incomplete restore/,
  );
  check(true, "Startup refuses a database marked as an incomplete restore");
  console.log(
    `\n${checks} backup safety checks passed. No MongoDB instance was accessed.`,
  );
} finally {
  await rm(folder, { recursive: true, force: true });
}
