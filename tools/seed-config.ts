/**
 * Seeds `config/repos.yaml` from the owner's GitHub activity. Run once, then edit by hand or in the app.
 *
 *   bun tools/seed-config.ts <owner> [--core N] [--out path]
 *
 * Tiers: the N most active non-fork repos pushed in the last 60 days are `core`, every other non-fork,
 * non-archived repo pushed in the last 180 days is `active`, and the rest are `archive`. Forks are left out.
 * Token: $GITHUB_TOKEN, or `gh auth token`.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { stringify } from "yaml";

import { ReposConfig, type RepoEntry } from "../packages/schema/src/index.ts";

interface GhRepo {
  name: string;
  fork: boolean;
  archived: boolean;
  private: boolean;
  pushed_at: string | null;
  stargazers_count: number;
  language: string | null;
  topics?: string[];
  description: string | null;
}

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: { core: { type: "string", default: "10" }, out: { type: "string" } },
  allowPositionals: true,
});
const owner = positionals[0];
if (!owner) throw new Error("usage: bun tools/seed-config.ts <owner> [--core N] [--out path]");
const coreCount = Number(values.core);

const token = process.env["GITHUB_TOKEN"] ?? Bun.spawnSync(["gh", "auth", "token"]).stdout.toString().trim();

async function listRepos(): Promise<GhRepo[]> {
  const repos: GhRepo[] = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/user/repos?affiliation=owner&per_page=100&page=${page}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "vitavision-navigator" },
    });
    if (!res.ok) throw new Error(`GitHub ${res.status}: ${await res.text()}`);
    const batch = (await res.json()) as GhRepo[];
    repos.push(...batch);
    if (batch.length < 100) return repos;
  }
}

const DAY = 86_400_000;
const now = Date.now();
const ageDays = (r: GhRepo) => (r.pushed_at ? (now - Date.parse(r.pushed_at)) / DAY : Infinity);
/** Recency dominates; stars break ties among recently active repos. */
const activity = (r: GhRepo) => Math.max(0, 60 - ageDays(r)) + 3 * Math.log2(1 + r.stargazers_count);

const all = (await listRepos()).filter((r) => !r.fork);
const ranked = all.filter((r) => !r.archived && ageDays(r) <= 60).sort((a, b) => activity(b) - activity(a));
const core = new Set(ranked.slice(0, coreCount).map((r) => r.name));

const entries: RepoEntry[] = all
  .map((r): RepoEntry => {
    const tier = core.has(r.name) ? "core" : !r.archived && ageDays(r) <= 180 ? "active" : "archive";
    const tags = [...new Set([r.language?.toLowerCase(), ...(r.topics ?? [])].filter((t): t is string => Boolean(t)))];
    return { repo: r.name, tier, tags, packages: [], ...(r.description ? { note: r.description } : {}) };
  })
  .sort(
    (a, b) => ["core", "active", "archive"].indexOf(a.tier) - ["core", "active", "archive"].indexOf(b.tier) || a.repo.localeCompare(b.repo),
  );

const config = ReposConfig.parse({ owner, timezone: "Europe/Berlin", repos: entries });
const header = [
  "# Repos the navigator tracks. Seeded by tools/seed-config.ts; edit freely.",
  "# tier: core (deep daily attention) | active (weekly) | archive (browse only)",
  "# note: one line in your own words; every agent run reads it.",
  "# packages: published packages, when the collector can't find them from root manifests.",
  "",
].join("\n");
const yaml = header + stringify(config, { lineWidth: 120 });

if (values.out) {
  writeFileSync(values.out, yaml);
  const counts = Object.groupBy(entries, (e) => e.tier);
  console.log(
    `wrote ${values.out}: ${counts.core?.length ?? 0} core, ${counts.active?.length ?? 0} active, ${counts.archive?.length ?? 0} archive`,
  );
} else {
  process.stdout.write(yaml);
}
