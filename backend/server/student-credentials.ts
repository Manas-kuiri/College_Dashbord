import { randomInt } from "node:crypto";
import { ApiError } from "./security";

const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** A random 16-character temporary credential; personal details never determine it. */
export function generateStudentPassword(name: string, dob: string): string {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
    Number.isNaN(Date.parse(dob)) ||
    new Date(dob).toISOString().slice(0, 10) !== dob
  )
    throw new ApiError(
      "A valid date of birth is required to create student credentials.",
    );
  void name;
  const initial = String.fromCharCode(65 + randomInt(26));
  const suffix = Array.from(
    { length: 15 },
    () => alphabet[randomInt(alphabet.length)],
  ).join("");
  return initial + suffix;
}
