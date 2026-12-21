import { database, transaction, audit } from "@/backend/db";
/** Only the local owner CLI calls this function. There is no public setup route. */
export async function provisionPrincipal(input: {
  name: string;
  email: string;
  passwordHash: string;
}) {
  const name = input.name.trim(),
    email = input.email.trim().toLowerCase();
  if (
    !name ||
    name.length > 100 ||
    email.length > 200 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !/^pbkdf2-sha256\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(
      input.passwordHash,
    )
  )
    throw new Error("Enter valid Principal details.");
  return transaction(async () => {
    const db = database();
    if (await db.first("users", { role: { $in: ["admin", "principal"] } }))
      return false;
    const id = crypto.randomUUID();
    await db.insert("users", {
      id,
      name,
      email,
      password_hash: input.passwordHash,
      role: "principal",
      principal_protected: true,
      status: "approved",
      created_at: new Date().toISOString(),
    });
    await audit("account_audit", id, id, "principal-provisioned");
    return true;
  });
}
