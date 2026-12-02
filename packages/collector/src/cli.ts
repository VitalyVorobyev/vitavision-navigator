#!/usr/bin/env bun
/**
 * Collects a snapshot into a checkout of the data repo.
 *
 *   GITHUB_TOKEN=... bun packages/collector/src/cli.ts --data ../vitavision-navigator-data
 *
 * Writes snapshots/latest.json, snapshots/YYYY/MM-DD.json and snapshots/cache/manifests.json.
 * Committing is the caller's job (the GitHub Actions workflow).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

import { ReposConfig, Snapshot, paths } from "@navigator/schema";
import { parse as parseYaml } from "yaml";

import { type ManifestCache, collect } from "./collect.ts";
import { GitHubClient } from "./http.ts";
import { registryLookup } from "./registries.ts";

const { values } = parseArgs({ args: Bun.argv.slice(2), options: { data: { type: "string" } } });
const data = values.data;
if (!data) throw new Error("usage: bun packages/collector/src/cli.ts --data <data-repo-dir>");

const token = process.env["GITHUB_TOKEN"] ?? "";
if (!token) console.warn("GITHUB_TOKEN is not set: unauthenticated requests are limited to 60 an hour.");

const CACHE = "snapshots/cache/manifests.json";
const read = (p: string) => readFileSync(join(data, p), "utf8");
const write = (p: string, text: string) => {
  mkdirSync(dirname(join(data, p)), { recursive: true });
  writeFileSync(join(data, p), text);
};

const config = ReposConfig.parse(parseYaml(read(paths.reposConfig)));
const cache = existsSync(join(data, CACHE)) ? (JSON.parse(read(CACHE)) as ManifestCache) : {};
const gh = new GitHubClient(token);
const started = Date.now();

const { snapshot, cache: nextCache } = await collect({ config, gh, lookup: registryLookup(), cache, log: (l) => console.log(l) });

// Validate before writing: a malformed snapshot must never reach the app.
const valid = Snapshot.parse(snapshot);
const date = new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone }).format(new Date());
const json = `${JSON.stringify(valid, null, 1)}\n`;
write(paths.snapshotLatest, json);
write(paths.snapshotDated(date), json);
write(CACHE, `${JSON.stringify(nextCache)}\n`);

const needs = valid.repos.filter((r) => r.attention > 0).sort((a, b) => b.attention - a.attention);
console.log(
  [
    `\n${valid.repos.length} repos, ${valid.ecosystem.nodes.length} packages, ${valid.ecosystem.edges.length} cross-repo edges`,
    `${gh.calls} GitHub calls in ${((Date.now() - started) / 1000).toFixed(1)} s, ${valid.errors.length} errors`,
    ...needs.slice(0, 10).map((r) => `  ${String(r.attention).padStart(3)}  ${r.name}: ${r.attentionReasons.join("; ")}`),
    ...valid.errors.map((e) => `  error ${e.repo}: ${e.error}`),
  ].join("\n"),
);
