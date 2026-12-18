import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Use an owner-only temporary config so credentials never enter process arguments. */
export async function runDatabaseTool(
  tool: "mongodump" | "mongorestore",
  args: string[],
) {
  const uri = process.env.MONGODB_URI;
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri))
    throw new Error("Configure MONGODB_URI in the server environment.");
  const directory = await mkdtemp(join(tmpdir(), "college-db-tool-"));
  const config = join(directory, "connection.yaml");
  try {
    // JSON is a valid YAML document; do not interpolate a URI into YAML or shell text.
    await writeFile(config, JSON.stringify({ uri }), {
      mode: 0o600,
      flag: "wx",
    });
    await new Promise<void>((resolve, reject) => {
      const executable =
        process.env[
          tool === "mongodump" ? "MONGODUMP_PATH" : "MONGORESTORE_PATH"
        ] || tool;
      const child = spawn(executable, ["--config=" + config, ...args], {
        shell: false,
        stdio: ["ignore", "ignore", "pipe"],
      });
      let failure = "";
      child.stderr.on("data", (data) => {
        failure = (failure + String(data)).slice(-8000);
      });
      child.on("error", () =>
        reject(
          new Error(
            `Cannot start ${tool}. Install MongoDB Database Tools and add it to PATH, or configure its full executable path.`,
          ),
        ),
      );
      child.on("close", (code) =>
        code === 0
          ? resolve()
          : reject(
              new Error(
                `${tool} failed (exit ${code}). ${failure.replace(/mongodb(?:\+srv)?:\/\/[^\s"']+/g, "[connection string hidden]").slice(-2000)}`,
              ),
            ),
      );
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
