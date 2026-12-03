import { ensureFreshSnapshot } from "./collect.ts";
import type { Env } from "./env.ts";
import { checkForNewBriefs } from "./notify.ts";

/**
 * The morning cron: re-collect a stale snapshot before the daily brief runs, and push briefs once they
 * land. The two are independent; each logs its own failure, and nothing is thrown out of the handler.
 */
export async function morningCron(env: Env, now = new Date()): Promise<void> {
  await Promise.all([
    ensureFreshSnapshot(env, now)
      .then((r) => {
        if (r.action !== "fresh") console.log(`snapshot ${r.ageHours ?? "?"} h old: ${r.action}`);
      })
      .catch((error: unknown) => console.error("snapshot freshness check failed:", error)),
    checkForNewBriefs(env, now)
      .then((done) => {
        if (done.length) console.log(`notified: ${done.join(", ")}`);
      })
      .catch((error: unknown) => console.error("brief notification failed:", error)),
  ]);
}
