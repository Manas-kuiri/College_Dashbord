import "dotenv/config";
import { closeDatabase } from "../db";
import { runGatewayJobs } from "../server/work/gateway";
try {
  console.log(await runGatewayJobs());
} catch {
  console.error(
    "College jobs failed. Check database and provider configuration; reconcile ambiguous jobs before retrying.",
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
