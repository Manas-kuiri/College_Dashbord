// Shared password hashing for the Worker and owner-only provisioning commands.
const encoder = new TextEncoder();
export const hex = (b: ArrayBuffer) =>
  Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
export const sha = async (s: string) =>
  hex(await crypto.subtle.digest("SHA-256", encoder.encode(s)));
const iterations = 600000;
async function derive(password: string, salt: string, rounds: number) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const hash = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode(salt),
      iterations: rounds,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return hex(hash);
}
export async function hashPassword(
  password: string,
  salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer),
) {
  return `pbkdf2-sha256$${iterations}$${salt}$${await derive(password, salt, iterations)}`;
}
export const needsPasswordRehash = (stored: string) =>
  !stored.startsWith(`pbkdf2-sha256$${iterations}$`);
export async function verifyPassword(password: string, stored: string) {
  let salt: string, expected: string, rounds: number;
  if (/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored)) {
    [salt, expected] = stored.split(":");
    rounds = 100000;
  } else {
    const parts = stored.split("$");
    if (
      parts.length !== 4 ||
      parts[0] !== "pbkdf2-sha256" ||
      !/^[a-f0-9]{32}$/.test(parts[2]) ||
      !/^[a-f0-9]{64}$/.test(parts[3])
    )
      return false;
    rounds = Number(parts[1]);
    if (![100000, 600000].includes(rounds)) return false;
    [, , salt, expected] = parts;
  }
  const calculated = await derive(password, salt, rounds);
  let diff = calculated.length ^ expected.length;
  for (let i = 0; i < expected.length; i++)
    diff |= expected.charCodeAt(i) ^ (calculated.charCodeAt(i) || 0);
  return diff === 0;
}
