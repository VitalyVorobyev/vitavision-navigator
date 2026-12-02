import { type FeedbackEvent, FeedbackInput, paths } from "@navigator/schema";
import { Hono } from "hono";

import { dataCacheKey } from "./data.ts";
import type { AppEnv } from "./env.ts";
import { GitHub } from "./github.ts";

export const feedbackRoutes = new Hono<AppEnv>();

/**
 * Appends one event to `feedback/events.jsonl`: one commit per tap, so the log is also the history.
 * The agents read it to stop repeating what was dismissed and to learn what was useful.
 */
feedbackRoutes.post("/", async (c) => {
  const parsed = FeedbackInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid feedback", issues: parsed.error.issues }, 400);
  const event: FeedbackEvent = { at: new Date().toISOString(), ...parsed.data };

  const gh = new GitHub(c.env.GITHUB_TOKEN);
  await gh.updateFile(c.env.DATA_REPO, paths.feedback, c.env.DATA_BRANCH, `feedback: ${event.type} ${event.itemId}`, (current) => {
    const base = current ?? "";
    return `${base}${base && !base.endsWith("\n") ? "\n" : ""}${JSON.stringify(event)}\n`;
  });
  await caches.default.delete(dataCacheKey(c.env.DATA_REPO, paths.feedback));
  return c.json({ ok: true, event });
});
