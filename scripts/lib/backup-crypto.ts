import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import { open, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { pipeline } from "node:stream/promises";

const magic = Buffer.from("RCBKP001");
export const backupKeyPath = () =>
  resolve(process.env.BACKUP_KEY_FILE || ".college-backup-key");
export function backupKey() {
  const value = (
    process.env.BACKUP_ENCRYPTION_KEY || readFileSync(backupKeyPath(), "utf8")
  ).trim();
  if (!/^[a-f0-9]{64}$/i.test(value))
    throw new Error("Backup encryption key must be 64 hexadecimal characters.");
  return Buffer.from(value, "hex");
}
export interface BackupManifest {
  format: 1;
  database: string;
  createdAt: string;
  collections: Record<string, number>;
}
export function validateBackupManifest(
  value: any,
): asserts value is BackupManifest {
  if (
    value?.format !== 1 ||
    !/^[a-zA-Z0-9_-]{1,63}$/.test(value.database) ||
    ["admin", "config", "local"].includes(value.database) ||
    !value.collections ||
    Array.isArray(value.collections) ||
    Object.entries(value.collections).some(
      ([name, count]) =>
        !/^[a-z_]+$/.test(name) ||
        typeof count !== "number" ||
        !Number.isSafeInteger(count) ||
        count < 0,
    )
  )
    throw new Error("Invalid college backup manifest.");
}
export async function encryptBackup(
  archive: string,
  destination: string,
  manifest: BackupManifest,
  key = backupKey(),
) {
  validateBackupManifest(manifest);
  const metadata = Buffer.from(JSON.stringify(manifest));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(metadata.length);
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(metadata);
  const tagOffset = magic.length + length.length + metadata.length + iv.length;
  const prefix = Buffer.concat([magic, length, metadata, iv, Buffer.alloc(16)]);
  const file = await open(destination, "wx", 0o600);
  try {
    await file.write(prefix, 0, prefix.length, 0);
    await file.close();
    await pipeline(
      createReadStream(archive),
      cipher,
      createWriteStream(destination, { flags: "r+", start: prefix.length }),
    );
    const output = await open(destination, "r+");
    try {
      const tag = cipher.getAuthTag();
      await output.write(tag, 0, tag.length, tagOffset);
      await output.sync();
    } finally {
      await output.close();
    }
  } catch (error) {
    await file.close().catch(() => {});
    await rm(destination, { force: true });
    throw error;
  }
}
/** Authentication finishes before any database connection or restore is attempted. */
export async function decryptBackup(
  source: string,
  archive: string,
  key = backupKey(),
): Promise<BackupManifest> {
  const input = await open(source, "r");
  let metadata: Buffer, iv: Buffer, tag: Buffer, offset: number;
  try {
    const head = Buffer.alloc(12);
    if (
      (await input.read(head, 0, 12, 0)).bytesRead !== 12 ||
      !head.subarray(0, 8).equals(magic)
    )
      throw new Error("Not a supported college backup.");
    const size = head.readUInt32BE(8);
    if (size < 2 || size > 65536)
      throw new Error("Invalid backup header size.");
    const remainder = Buffer.alloc(size + 28);
    if (
      (await input.read(remainder, 0, remainder.length, 12)).bytesRead !==
      remainder.length
    )
      throw new Error("Incomplete backup header.");
    metadata = remainder.subarray(0, size);
    iv = remainder.subarray(size, size + 12);
    tag = remainder.subarray(size + 12);
    offset = 12 + remainder.length;
  } finally {
    await input.close();
  }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(metadata);
  decipher.setAuthTag(tag);
  // Reserve the path exclusively before opening the stream, so cleanup never deletes a pre-existing file.
  const reservation = await open(archive, "wx", 0o600);
  await reservation.close();
  try {
    await pipeline(
      createReadStream(source, { start: offset }),
      decipher,
      createWriteStream(archive, { flags: "r+" }),
    );
    const manifest = JSON.parse(metadata.toString("utf8"));
    validateBackupManifest(manifest);
    return manifest;
  } catch (error) {
    await rm(archive, { force: true });
    throw error;
  }
}
