import { database, transaction } from "@/backend/db";
/** Add missing office choices without replacing local names, settings or inactive offices. */
export async function ensureStaffOffices() {
  await transaction(async () => {
    const db = database(),
      marker = "staff-offices-v1";
    if (await db.first("college_audit", { id: marker })) return;
    const existing = await db.find("departments"),
      now = new Date().toISOString();
    for (const [slug, name, short] of [
      ["administration", "College Administration", "ADM"],
      ["accounts", "Accounts Office", "ACC"],
      ["examinations", "Examination Office", "EXAM"],
    ]) {
      if (
        existing.some(
          (row) =>
            row.id === `college-office-${slug}` ||
            (row.type === "Office" &&
              (row.code?.toUpperCase() === short ||
                row.name.toLowerCase() === name.toLowerCase())),
        )
      )
        continue;
      let code = short;
      while (existing.some((row) => row.code?.toUpperCase() === code))
        code = "RC-" + code;
      const row = {
        id: `college-office-${slug}`,
        name,
        code,
        type: "Office",
        classes: [],
        subjects: [],
        active: 1,
        created_at: now,
      };
      await db.insert("departments", row);
      existing.push(row);
    }
    await db.insert("college_audit", {
      id: marker,
      actor_id: "system",
      target_id: marker,
      action: "staff-offices-initialized",
      details: {},
      created_at: now,
    });
  });
}
