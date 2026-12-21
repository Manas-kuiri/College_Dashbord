import { database } from "@/backend/db";
import { ApiError } from "./security";
import { isSchoolClass } from "@/lib/college-catalog";

/** A batch has one department owner. Ambiguous legacy assignments fail closed
 * until the Principal assigns that batch to a single department. */
export async function departmentBatchScope(
  departmentId: string,
  requested: string[],
) {
  if (!departmentId || !requested.length) return [];
  const db = database();
  const [cohortRows, programmeRows, departmentRows] = await Promise.all([
    db.find("records", { kind: "cohorts" }),
    db.find("records", { kind: "programmes" }),
    db.find("departments", { type: "Academic", id: { $ne: departmentId } }),
  ]);
  const programmes = new Map(
    programmeRows.map((r) => [r.id, JSON.parse(r.data)]),
  );
  const cohorts = cohortRows.map((r) => {
    const d = JSON.parse(r.data);
    return { name: d.name, owner: programmes.get(d.programmeId)?.departmentId };
  });
  const departments = departmentRows;
  const usedElsewhere = new Set(
    departments.flatMap((d) => JSON.parse(d.classes)),
  );
  return requested.filter(
    (name) =>
      !isSchoolClass(name) &&
      !usedElsewhere.has(name) &&
      !cohorts.some(
        (c) => c.name === name && c.owner && c.owner !== departmentId,
      ),
  );
}
export async function assertActiveBatch(name: string) {
  if (!(await classOptions()).includes(name))
    throw new ApiError("Create or select an existing semester batch.");
  const batch = await database().first<{ data: string }>(
    "records",
    { kind: "cohorts", "data.name": name },
    { projection: { data: 1 } },
  );
  // Unowned college batches remain usable when explicitly configured.
  if (!batch) return;
  const data = JSON.parse(batch.data);
  const programme = await recordById(data.programmeId, "programmes");
  const department = programme.departmentId
    ? await database().first<{ active: number; type: string }>(
        "departments",
        { id: programme.departmentId },
        { projection: { active: 1, type: 1 } },
      )
    : null;
  if (
    data.status !== "Active" ||
    programme.status !== "Active" ||
    (programme.departmentId &&
      (!department?.active || department.type !== "Academic"))
  )
    throw new ApiError(
      "Choose an active semester batch in an active programme.",
    );
}
export async function classOptions(): Promise<string[]> {
  const db = database();
  const [batches, students, departments] = await Promise.all([
    db.find("records", { kind: "cohorts" }),
    db.find("students", {}, { projection: { class_name: 1 } }),
    db.find("departments", {}, { projection: { classes: 1 } }),
  ]);
  return [
    ...new Set([
      ...batches.map((r) => JSON.parse(r.data).name),
      ...students.map((r) => r.class_name),
      ...departments.flatMap((r) => JSON.parse(r.classes)),
    ]),
  ]
    .filter((name) => name && !isSchoolClass(name))
    .sort();
}
export async function recordById(id: unknown, kind: string) {
  const row = await database().first<{ id: string; data: string }>(
    "records",
    { id: String(id || ""), kind: kind },
    { projection: { id: 1, data: 1 } },
  );
  if (!row) throw new ApiError(`Select an existing ${kind} record.`);
  return { id: row.id, ...JSON.parse(row.data) };
}
