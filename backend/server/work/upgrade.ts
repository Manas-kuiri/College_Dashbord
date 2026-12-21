import { transaction } from "@/backend/db";
import type { User } from "@/lib/types";
import { db } from "./common";
import { recordEnrollment } from "./enrollment";
export async function ensureWorkspaceUpgrade() {
  await transaction(async () => {
    if (
      await db.first("system", { key: "college-workspace-schema", version: 1 })
    )
      return;
    const actor = {
      id: "workspace-upgrade",
      name: "Workspace upgrade",
      role: "admin",
    } as User;
    for (const s of await db.find("students", { status: "Active" }))
      if (
        !(await db.first("work_items", {
          kind: "enrollment",
          studentId: s.id,
          status: "Current",
        }))
      )
        await recordEnrollment(
          actor,
          s.id,
          s.class_name,
          "Current batch snapshot at v4 upgrade; earlier history unavailable",
        );
    await db.upsert(
      "system",
      { key: "college-workspace-schema" },
      { version: 1 },
      { key: "college-workspace-schema" },
    );
  });
}
