/**
 * Validates data-repo files against the navigator schemas. Agents run this before every commit.
 *
 *   bun tools/validate.ts <data-repo-dir> [file ...]
 *
 * With no files, validates every known document in the data repo. Exits non-zero on the first
 * invalid file set, printing each problem as `path: field: message`.
 *
 * Briefs also get clock checks: `generatedAt` must not be in the future, nor earlier than `snapshotAt`.
 * They are errors for the files named on the command line (an agent checking what it just wrote) and
 * warnings in a whole-repo run, so one bad brief never blocks the collector's own validation step.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";

import { parse as parseYaml } from "yaml";

import { FeedbackEvent, briefTimestampProblems, schemaForPath } from "../packages/schema/src/index.ts";

const [root, ...files] = Bun.argv.slice(2);
if (!root) throw new Error("usage: bun tools/validate.ts <data-repo-dir> [file ...]");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name.startsWith(".")) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

// Paths relative to the data repo root. Explicit files may be given relative to it or absolute.
const targets = files.length > 0 ? files.map((f) => (isAbsolute(f) ? relative(root, f) : f)) : walk(root).map((abs) => relative(root, abs));

let problems = 0;
let warnings = 0;
let checked = 0;
const now = new Date();
for (const path of targets) {
  const text = readFileSync(join(root, path), "utf8");
  if (path === "feedback/events.jsonl") {
    text
      .split("\n")
      .filter((line) => line.trim())
      .forEach((line, i) => {
        const result = FeedbackEvent.safeParse(JSON.parse(line));
        if (!result.success) {
          problems++;
          for (const issue of result.error.issues) console.error(`${path}:${i + 1}: ${issue.path.join(".")}: ${issue.message}`);
        }
      });
    checked++;
    continue;
  }
  const schema = schemaForPath(path);
  if (!schema) continue;
  let data: unknown;
  try {
    data = path.endsWith(".yaml") ? parseYaml(text) : JSON.parse(text);
  } catch (error) {
    problems++;
    console.error(`${path}: not parseable: ${(error as Error).message}`);
    continue;
  }
  const result = schema.safeParse(data);
  checked++;
  if (!result.success) {
    problems++;
    for (const issue of result.error.issues) console.error(`${path}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    continue;
  }
  if (path.startsWith("briefs/")) {
    const clock = briefTimestampProblems(result.data as { generatedAt: string; snapshotAt?: string }, now);
    if (clock.length === 0) continue;
    if (files.length > 0) problems++;
    else warnings++;
    for (const message of clock) console.error(`${path}: ${files.length > 0 ? "" : "warning: "}${message}`);
  }
}

console.log(`${checked} file(s) checked, ${problems} invalid${warnings ? `, ${warnings} with warnings` : ""}`);
process.exit(problems > 0 ? 1 : 0);
