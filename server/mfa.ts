import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { database } from "@/db";
import { sha } from "@/lib/passwords";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const mfaRequiredFor = (role: string) =>
  (process.env.REQUIRE_MFA_ROLES ?? "principal,admin,accountant")
    .split(",")
    .map((r) => r.trim())
    .includes(role);
export const authKeyPath = () =>
  resolve(process.env.AUTH_KEY_FILE || ".college-auth-key");
function encryptionKey() {
  let value = process.env.AUTH_ENCRYPTION_KEY;
  if (!value) {
    try {
      value = readFileSync(authKeyPath(), "utf8").trim();
    } catch {
      throw new Error(
        "Authenticator encryption key is unavailable. The server owner must run db:setup or restore the original .college-auth-key file.",
      );
    }
  }
  if (!/^[a-f0-9]{64}$/i.test(value))
    throw new Error(
      "AUTH_ENCRYPTION_KEY must contain 64 hexadecimal characters.",
    );
  return Buffer.from(value, "hex");
}
export function sealMfaSecret(secret: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((v) => v.toString("base64url"))
    .join(".");
}
export function openMfaSecret(sealed: string) {
  const [iv, tag, encrypted] = sealed
    .split(".")
    .map((v) => Buffer.from(v, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8",
  );
}
export function newTotpSecret() {
  let bits = "";
  for (const byte of randomBytes(20)) bits += byte.toString(2).padStart(8, "0");
  return bits
    .match(/.{5}/g)!
    .map((value) => alphabet[parseInt(value, 2)])
    .join("");
}
export function totpCode(secret: string, counter: number, digits = 6) {
  if (!/^[A-Z2-7]+$/.test(secret))
    throw new Error("Invalid authenticator secret.");
  const bits = [...secret]
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(
    (bits.match(/.{8}/g) || []).map((byte) => parseInt(byte, 2)),
  );
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac("sha1", key).update(message).digest();
  const offset = hash[hash.length - 1] & 15;
  return ((hash.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits)
    .toString()
    .padStart(digits, "0");
}
export function validTotpStep(
  secret: string,
  input: unknown,
  lastStep = -1,
  now = Date.now(),
) {
  const code = String(input ?? "").trim();
  if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(now / 30000);
  for (const counter of [step, step - 1, step + 1]) {
    if (
      counter > lastStep &&
      timingSafeEqual(Buffer.from(totpCode(secret, counter)), Buffer.from(code))
    )
      return counter;
  }
  return null;
}
export async function recoveryCodes() {
  const codes = Array.from({ length: 8 }, () =>
    randomBytes(12).toString("hex").toUpperCase().match(/.{6}/g)!.join("-"),
  );
  return {
    codes,
    hashes: await Promise.all(
      codes.map((code) => sha(code.replaceAll("-", ""))),
    ),
  };
}
/** Must be inside a transaction: both recovery codes and TOTP steps are single-use. */
export async function consumeMfaCode(row: any, code: unknown) {
  if (!row.mfa_secret) return true;
  const input = String(code ?? "")
    .trim()
    .toUpperCase()
    .replaceAll("-", "");
  if (/^[A-F0-9]{24}$/.test(input)) {
    const digest = await sha(input),
      hashes: string[] = row.mfa_recovery_hashes || [];
    if (!hashes.includes(digest)) return false;
    await database().update(
      "users",
      { id: row.id },
      { mfa_recovery_hashes: hashes.filter((value) => value !== digest) },
    );
    return true;
  }
  const step = validTotpStep(
    openMfaSecret(row.mfa_secret),
    input,
    row.mfa_last_step ?? -1,
  );
  if (step === null) return false;
  await database().update("users", { id: row.id }, { mfa_last_step: step });
  return true;
}
