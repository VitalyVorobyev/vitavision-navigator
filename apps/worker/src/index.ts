import { Hono } from "hono";

import { requireAccess } from "./access.ts";
import { dataRoutes } from "./data.ts";
import type { AppEnv, Env } from "./env.ts";
import { GitHubError } from "./github.ts";

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", requireAccess);

app.get("/health", (c) => c.json({ ok: true }));
app.get("/me", (c) => c.json(c.get("identity")));
app.route("/data", dataRoutes);

app.onError((error, c) => {
  console.error(error);
  if (error instanceof GitHubError) return c.json({ error: error.message }, 502);
  return c.json({ error: "internal error" }, 500);
});

export default {
  fetch: app.fetch,
  // Phase 2: the collector writes snapshots/latest.json here.
  async scheduled(_controller: ScheduledController, _env: Env, _ctx: ExecutionContext) {},
} satisfies ExportedHandler<Env>;

export { app };
