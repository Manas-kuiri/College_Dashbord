import { runGatewayJobs } from "./gateway";
/** Enable only on the chosen background worker instance; jobs are claimed transactionally. */
export function startCollegeWorker() {
  if (process.env.COLLEGE_WORKER_ENABLED !== "1") return () => {};
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runGatewayJobs();
    } catch {
      console.error(
        "College job worker failed. Check Atlas availability and Operations.",
      );
    } finally {
      running = false;
    }
  };
  const interval = setInterval(() => void tick(), 15000);
  interval.unref();
  void tick();
  return () => clearInterval(interval);
}
