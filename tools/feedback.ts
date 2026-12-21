/**
 * Records one feedback event from a planning session or a routine, the same way a tap in the app does.
 * The real work happens in Claude sessions, not in the PWA, so this is how "done" reaches the rubric.
 *
 *   bun tools/feedback.ts --data <data-repo-dir> --item <id> --type done --by session \
 *     --source weekly/2026-W52 [--repo <owner/name>] [--url <evidence>] [--note <text>] [--until <iso>] [--action <what>]
 *
 * It validates the event against the schema and appends one line to `feedback/events.jsonl`.
 * Committing is the caller's job, as with every other data-repo write.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

import { appendFeedback, FeedbackEvent, paths } from "../packages/schema/src/index.ts";

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    data: { type: "string" },
    item: { type: "string" },
    type: { type: "string" },
    by: { type: "string", default: "session" },
    source: { type: "string" },
    repo: { type: "string" },
    url: { type: "string" },
    note: { type: "string" },
    until: { type: "string" },
    action: { type: "string" },
  },
  strict: true,
});

if (!values.data || !values.item || !values.type || !values.source) {
  console.error(
    "usage: bun tools/feedback.ts --data <dir> --item <id> --type done|acted|dismiss|snooze|useful|not_useful --source <daily/YYYY-MM-DD|weekly/YYYY-Www> [--by session|agent] [--repo r] [--url u] [--note n] [--until iso] [--action a]",
  );
  process.exit(2);
}

const parsed = FeedbackEvent.safeParse({
  at: new Date().toISOString(),
  itemId: values.item,
  source: values.source,
  repo: values.repo,
  type: values.type,
  until: values.until,
  action: values.action,
  url: values.url,
  note: values.note,
  by: values.by,
});
if (!parsed.success) {
  for (const issue of parsed.error.issues) console.error(`${issue.path.join(".") || "(event)"}: ${issue.message}`);
  process.exit(1);
}
if (parsed.data.type === "snooze" && !parsed.data.until) {
  console.error("snooze needs --until");
  process.exit(1);
}

const file = join(values.data, paths.feedback);
mkdirSync(dirname(file), { recursive: true });
const current = existsSync(file) ? readFileSync(file, "utf8") : "";
writeFileSync(file, appendFeedback(current, parsed.data));
console.log(JSON.stringify(parsed.data));
