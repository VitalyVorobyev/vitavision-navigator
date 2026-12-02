import { Hono } from "hono";

import { requireAccess } from "./access.ts";
import { dataRoutes } from "./data.ts";
import { feedbackRoutes } from "./feedback.ts";
import { checkForNewBriefs } from "./notify.ts";
import { pushRoutes } from "./push.ts";
import type { AppEnv, Env } from "./env.ts";
import { GitHub, GitHubError } from "./github.ts";

const app = new Hono<AppEnv>().basePath("/api");

app.use("*", requireAccess);

app.get("/health", (c) => c.json({ ok: true }));
app.get("/me", (c) => c.json(c.get("identity")));
app.route("/data", dataRoutes);
app.route("/feedback", feedbackRoutes);
app.route("/push", pushRoutes);

/** Re-runs the collector: dispatches the data repo's `collect.yml` workflow. */
app.post("/refresh", async (c) => {
  const gh = new GitHub(c.env.GITHUB_TOKEN);
  const res = await gh.request(`/repos/${c.env.DATA_REPO}/actions/workflows/collect.yml/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: c.env.DATA_BRANCH }),
  });
  if (res.status === 404) return c.json({ error: "collect.yml not found in the data repo" }, 404);
  return c.json({ ok: true, runsUrl: `https://github.com/${c.env.DATA_REPO}/actions/workflows/collect.yml` });
});

app.onError((error, c) => {
  console.error(error);
  if (error instanceof GitHubError) return c.json({ error: error.message }, 502);
  return c.json({ error: "internal error" }, 500);
});

export default {
  fetch: app.fetch,
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(checkForNewBriefs(env).then((done) => done.length && console.log(`notified: ${done.join(", ")}`)));
  },
} satisfies ExportedHandler<Env>;

export { app };
