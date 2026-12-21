import "dotenv/config";
import express from "express";
import { resolve } from "node:path";
import { createApp } from "./app";
import { closeDatabase, database, mongo } from "@/backend/db";
import { assertNoIncompleteRestore } from "@/backend/db/schema";
import { startCollegeWorker } from "./work/worker";
import { ensureCollegeCatalog } from "./college-catalog";

try {
  await assertNoIncompleteRestore(await mongo());
  if (
    !(await database().first("system", {
      key: "staff-registration-schema",
      version: 1,
    }))
  )
    throw new Error(
      "Run npm run db:setup to finish the staff registration upgrade.",
    );
  if (!(await database().first("system", { key: "college-write-gate" })))
    throw new Error("Run npm run db:setup first.");
  if (
    !(await database().first("system", {
      key: "security-hardening-version",
      version: 1,
    }))
  )
    throw new Error(
      "Run npm run db:setup to finish the security upgrade before starting the portal.",
    );
  if (
    !(await database().first("system", {
      key: "college-workspace-schema",
      version: 1,
    }))
  )
    throw new Error(
      "Run npm run db:setup to finish the college workspace upgrade.",
    );
  await ensureCollegeCatalog();
  const stopWorker = startCollegeWorker();
  const app = createApp();
  const production =
    process.env.NODE_ENV === "production" ||
    import.meta.url.endsWith("/server.mjs");
  let vite: { close(): Promise<void> } | undefined;
  if (production) {
    app.use(express.static(resolve("dist/client"), { index: false }));
    app.get("/{*path}", (_req, res) =>
      res.sendFile(resolve("dist/client/index.html")),
    );
  } else {
    const { createServer } = await import("vite");
    const dev = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    vite = dev;
    app.use(dev.middlewares);
  }
  const port = Number(process.env.PORT || 5173);
  const server = app.listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log(
      `Raghunathpur College: ${process.env.APP_ORIGIN || `http://localhost:${port}`} (${production ? "production" : "development"})`,
    ),
  );
  server.on("error", (error) => {
    console.error("Server could not start:", error.message);
    process.exitCode = 1;
    void closeDatabase();
    void vite?.close();
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => {
      stopWorker();
      server.close(async () => {
        await vite?.close();
        await closeDatabase();
        process.exit(0);
      });
    });
} catch (error) {
  console.error(
    "Startup failed. Check .env and Atlas network access, then run npm run db:setup.",
  );
  if (error instanceof Error)
    console.error(
      error.message.replace(
        /mongodb(?:\+srv)?:\/\/[^\s]+/g,
        "[connection string hidden]",
      ),
    );
  await closeDatabase();
  process.exitCode = 1;
}
