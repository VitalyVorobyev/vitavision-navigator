/**
 * Validates data-repo files against the navigator schemas. Agents run this before every commit.
 *
 *   bun tools/validate.ts <data-repo-dir> [file ...]
 *
 * With no files, validates every known document in the data repo. Exits non-zero on the first
 * invalid file set, printing each problem as `path: field: message`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";

import { parse as parseYaml } from "yaml";

import { FeedbackEvent, schemaForPath } from "../packages/schema/src/index.ts";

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
let checked = 0;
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
  }
}

console.log(`${checked} file(s) checked, ${problems} invalid`);
process.exit(problems > 0 ? 1 : 0);
