import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { audit, database, transaction } from "../../db";
import { authKeyPath, openMfaSecret, sealMfaSecret } from "../../server/mfa";
import { backupKey, backupKeyPath } from "./backup-crypto";

export async function setupSecurity() {
  const db = database();
  const users = await db.find("users");
  const enabled = users.find((user) => user.mfa_secret);
  if (!process.env.AUTH_ENCRYPTION_KEY && !existsSync(authKeyPath())) {
    if (enabled)
      throw new Error(
        "Restore the original .college-auth-key before setup. Existing authenticator secrets must not be encrypted with a new key.",
      );
    writeFileSync(authKeyPath(), randomBytes(32).toString("hex") + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  }
  // Validate the configured key without ever printing it.
  if (enabled) openMfaSecret(enabled.mfa_secret);
  else openMfaSecret(sealMfaSecret("setup-check"));
  if (!process.env.BACKUP_ENCRYPTION_KEY && !existsSync(backupKeyPath()))
    writeFileSync(backupKeyPath(), randomBytes(32).toString("hex") + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  backupKey();
  await transaction(async () => {
    const marker = await db.first("system", {
      key: "security-hardening-version",
      version: 1,
    });
    const privateRows = await db.find("staff_attendance", {
      principal_private: true,
    });
    const formerPrincipals = new Set(privateRows.map((row) => row.user_id));
    for (const user of await db.find("users")) {
      const values: Record<string, unknown> = {};
      if (
        ["principal", "admin"].includes(user.role) ||
        formerPrincipals.has(user.id)
      )
        values.principal_protected = true;
      // One-time migration: existing users choose a personal long password, without expiring their current login credential.
      if (!marker && user.must_change_password === undefined)
        values.must_change_password = true;
      if (Object.keys(values).length)
        await db.update("users", { id: user.id }, values);
    }
    if (!marker) {
      await db.remove("sessions", {});
      await audit(
        "account_audit",
        "owner-cli",
        "security-hardening-version",
        "security-upgrade",
        { version: 1 },
      );
      await db.upsert(
        "system",
        { key: "security-hardening-version" },
        { version: 1 },
        { key: "security-hardening-version" },
      );
    }
  });
}
