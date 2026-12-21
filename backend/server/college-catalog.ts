import { database, transaction } from "@/backend/db";
import { collegeDepartments } from "@/lib/college-catalog";
const version = "college-departments-v1";
const canonical = (s: string) =>
  s.toLowerCase().replace(/department\s*(of)?|dept\.?\s*(of)?|[^a-z0-9]/g, "");
/** Idempotent reference catalogue, never demonstration students or passwords. */
export async function ensureCollegeCatalog() {
  const db = database();
  if (await db.first("college_audit", { id: version })) return;
  await transaction(async () => {
    if (await db.first("college_audit", { id: version })) return;
    const records = (await db.find("records")).map((r) => ({
      ...r,
      data: JSON.parse(r.data),
    }));
    const departments = (await db.find("departments")).map((d) => ({
      ...d,
      classes: JSON.parse(d.classes),
      subjects: JSON.parse(d.subjects),
    }));
    const now = new Date().toISOString();
    const year = new Date().getUTCFullYear();
    const session =
      records.find((r) => r.kind === "settings")?.data.session ||
      `${year}–${String(year + 1).slice(-2)}`;
    const names = new Set(
      records.filter((r) => r.kind === "cohorts").map((r) => r.data.name),
    );
    const codes = new Set(departments.map((d) => d.code.toUpperCase()));
    async function addRecord(
      id: string,
      kind: string,
      data: Record<string, unknown>,
    ) {
      if (!(await db.first("records", { id })))
        await db.insert("records", {
          id,
          kind,
          data,
          created_at: now,
          updated_at: now,
        });
    }
    for (const entry of collegeDepartments) {
      const aliases =
        entry.code === "BCA"
          ? ["bca", "computerapplications"]
          : entry.code === "ENV"
            ? ["envs", "environmentalstudies", "environmentalscience"]
            : [];
      const old = departments.find(
        (d) =>
          d.type === "Academic" &&
          [canonical(entry.name), ...aliases].includes(canonical(d.name)),
      );
      const id = old?.id || `college-department-${entry.code.toLowerCase()}`;
      let code = old?.code || entry.code;
      if (!old) {
        while (codes.has(code.toUpperCase())) code = "RC-" + code;
        codes.add(code.toUpperCase());
      }
      const programmeId = `college-programme-${entry.code.toLowerCase()}`;
      const semesters = entry.code === "BCA" ? 6 : 8;
      let programmeCode = `RC-${entry.code}-UG`;
      while (
        records.some(
          (r) =>
            r.kind === "programmes" &&
            canonical(r.data.code || "") === canonical(programmeCode),
        )
      )
        programmeCode += "-NEW";
      await addRecord(programmeId, "programmes", {
        name:
          entry.code === "BCA"
            ? "BCA · Computer Applications"
            : `${entry.name} · Undergraduate`,
        code: programmeCode,
        departmentId: id,
        level: "Undergraduate",
        semesters,
        status: "Active",
      });
      const batches: string[] = [];
      for (let semester = 1; semester <= semesters; semester++) {
        let name = `${entry.code} · Semester ${semester} · ${session}`;
        while (names.has(name)) name += " · College";
        names.add(name);
        batches.push(name);
        await addRecord(`${programmeId}-sem-${semester}`, "cohorts", {
          name,
          programmeId,
          semester,
          session,
          section: "A",
          status: "Active",
        });
      }
      const subjectName =
        entry.code === "BCA" ? "Computer Applications" : entry.name;
      const subject = records.find(
        (r) =>
          r.kind === "subjects" &&
          canonical(r.data.name) === canonical(subjectName),
      );
      if (!subject)
        await addRecord(
          `college-subject-${entry.code.toLowerCase()}`,
          "subjects",
          { name: subjectName, code: entry.code },
        );
      const values = {
        name: old?.name || entry.name,
        code,
        type: "Academic",
        classes: [...new Set([...(old?.classes || []), ...batches])],
        subjects: [
          ...new Set([
            ...(old?.subjects || []),
            subject?.data.name || subjectName,
          ]),
        ],
        active: old?.active ?? 1,
      };
      await db.upsert("departments", { id }, values, { id, created_at: now });
    }
    if (!departments.some((d) => /library/i.test(d.name))) {
      let code = "LIB";
      while (codes.has(code)) code = "RC-" + code;
      await db.insert("departments", {
        id: "college-central-library",
        name: "Central Library",
        code,
        type: "Office",
        classes: [],
        subjects: [],
        active: 1,
        created_at: now,
      });
    }
    await addRecord("school-settings", "settings", {
      name: "Raghunathpur College",
      session,
      phone: "",
      address: "",
    });
    await db.insert("college_audit", {
      id: version,
      actor_id: "system",
      target_id: version,
      action: "college-catalog-initialized",
      details: { departmentCount: collegeDepartments.length },
      created_at: now,
    });
  });
}
