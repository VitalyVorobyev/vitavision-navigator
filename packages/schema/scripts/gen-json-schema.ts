/**
 * Writes JSON Schema for each document the agents produce or read into `json/`.
 * Agents validate with `bun tools/validate.ts`; these files let them see the shape without reading Zod.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { DailyBrief, FeedbackEvent, QueueTask, ReposConfig, Snapshot, WeeklyReport } from "../src/index.ts";

const out = join(import.meta.dir, "..", "json");
mkdirSync(out, { recursive: true });

const docs = {
  "daily-brief": DailyBrief,
  "weekly-report": WeeklyReport,
  snapshot: Snapshot,
  "queue-task": QueueTask,
  "feedback-event": FeedbackEvent,
  "repos-config": ReposConfig,
};

for (const [name, schema] of Object.entries(docs)) {
  // "input": what a writer must provide; fields with defaults are optional.
  const json = z.toJSONSchema(schema, { io: "input", target: "draft-2020-12" });
  writeFileSync(join(out, `${name}.schema.json`), `${JSON.stringify(json, null, 2)}\n`);
  console.log(`json/${name}.schema.json`);
}
