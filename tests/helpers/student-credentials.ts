import assert from "node:assert/strict";
import { generateStudentPassword } from "../../backend/server/student-credentials";

export function verifyStudentPasswordFormat(
  check: (value: unknown, label: string) => void,
) {
  check(
    /^[A-Z][A-Za-z0-9]{15}$/.test(
      generateStudentPassword(" rahul Sen ", "2006-05-12"),
    ),
    "Admission passwords have sixteen random characters with an initial capital",
  );
  check(
    /^[A-Z][A-Za-z0-9]{15}$/.test(
      generateStudentPassword("Élodie", "2004-02-29"),
    ) &&
      /^[A-Z][A-Za-z0-9]{15}$/.test(
        generateStudentPassword("মানস", "2006-05-07"),
      ),
    "Accented and Bengali names still receive a sixteen-character password beginning with a capital letter",
  );
  const passwords = new Set(
    Array.from({ length: 16 }, () =>
      generateStudentPassword("Rahul", "2006-05-12"),
    ),
  );
  check(
    passwords.size > 1,
    "Identical names and birth dates do not determine the generated password",
  );
  for (const invalid of ["", "12/05/2006", "2006-02-30", "2006-13-01"])
    assert.throws(
      () => generateStudentPassword("Rahul", invalid),
      /valid date of birth/,
    );
  check(true, "Credential generation rejects missing or invalid birth dates");
}
