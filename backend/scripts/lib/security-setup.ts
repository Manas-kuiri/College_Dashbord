import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { audit, database, transaction } from "../../db";
import { backupKey, backupKeyPath } from "./backup-crypto";

export async function setupSecurity() {
  const db = database();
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
      const values: Record<string, unknown> = {
        // Retire legacy authenticator data without retaining secrets or codes.
        mfa_secret: null,
        mfa_pending_secret: null,
        mfa_pending_expires: null,
        mfa_last_step: -1,
        mfa_recovery_hashes: [],
        mfa_enabled_at: null,
      };
      const hadAuthenticator =
        !!user.mfa_secret ||
        !!user.mfa_pending_secret ||
        !!user.mfa_enabled_at ||
        (user.mfa_recovery_hashes?.length ?? 0) > 0;
      if (hadAuthenticator)
        await audit(
          "account_audit",
          "owner-cli",
          user.id,
          "authenticator-disabled",
        );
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
