import { audit, database, transaction } from "../../db";
import { backupKey } from "./backup-crypto";

export async function setupSecurity() {
  const db = database();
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
