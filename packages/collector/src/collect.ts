/**
 * Builds a Snapshot: per-repo health from the GitHub REST API, published packages from the registries,
 * and the ecosystem graph from the repos' manifests. REST only: it also runs where GraphQL is blocked.
 */
import type { CiStatus, EcosystemEdge, EcosystemNode, PackageSnapshot, RepoSnapshot, ReposConfig, Snapshot, Tier } from "@navigator/schema";

import { attention } from "./attention.ts";
import type { GitHubClient } from "./http.ts";
import { type Manifest, isManifestPath, parseManifests } from "./manifests.ts";
import type { Lookup } from "./registries.ts";
import { isStale } from "./versions.ts";

/** Per repo: the tree the manifests were read from, and what they said. Saves most calls day to day. */
export type ManifestCache = Record<string, { tree: string; manifests: Manifest[] }>;

interface GhRepo {
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  html_url: string;
  homepage: string | null;
  default_branch: string;
  private: boolean;
  archived: boolean;
  stargazers_count: number;
  forks_count: number;
  pushed_at: string | null;
  open_issues_count: number;
}
interface GhUser {
  login: string;
  type: string;
}
interface GhRun {
  head_sha: string;
  check_suite_id?: number;
  /** `dynamic` for GitHub-run jobs (Dependabot updates, Pages builds): not the repo's own CI. */
  event?: string;
  status: string;
  conclusion: string | null;
  name: string;
  html_url: string;
  updated_at: string;
}
/** A check run: a job of an Actions workflow, or a third-party check such as Cloudflare's Workers Builds. */
export interface GhCheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string | null;
  details_url?: string | null;
  started_at: string | null;
  completed_at: string | null;
  app: { slug: string } | null;
  check_suite: { id: number } | null;
}
interface GhPull {
  user: GhUser | null;
  created_at: string;
}
interface GhIssue {
  number: number;
  user: GhUser | null;
  comments: number;
  pull_request?: unknown;
}

const DAY = 86_400_000;
const MAX_MANIFESTS = 40;
const MAX_COMMENT_FETCHES = 10;

export interface CollectOptions {
  config: ReposConfig;
  gh: GitHubClient;
  lookup: Lookup;
  cache?: ManifestCache;
  now?: Date;
  log?: (line: string) => void;
}

export interface CollectResult {
  snapshot: Snapshot;
  cache: ManifestCache;
}

export async function collect({
  config,
  gh,
  lookup,
  cache = {},
  now = new Date(),
  log = () => {},
}: CollectOptions): Promise<CollectResult> {
  const owner = config.owner;
  const fullName = (repo: string) => (repo.includes("/") ? repo : `${owner}/${repo}`);
  const errors: Snapshot["errors"] = [];
  const nextCache: ManifestCache = {};

  // 1. Base metadata: one paginated listing for the owner, then single lookups for anything it missed
  //    (org repos, and private repos the token can see but the public listing omits).
  const base = new Map<string, GhRepo>();
  for (let page = 1; page <= 10; page++) {
    const batch = (await gh.get<GhRepo[]>(`/users/${owner}/repos?type=owner&per_page=100&page=${page}`)) ?? [];
    for (const r of batch) base.set(r.full_name.toLowerCase(), r);
    if (batch.length < 100) break;
  }
  await Promise.all(
    config.repos
      .filter((e) => !base.has(fullName(e.repo).toLowerCase()))
      .map(async (e) => {
        const r = await gh.get<GhRepo>(`/repos/${fullName(e.repo)}`);
        if (r) base.set(r.full_name.toLowerCase(), r);
      }),
  );

  // 2. Per-repo health and manifests.
  const manifestsByRepo = new Map<string, Manifest[]>();
  const partial = await Promise.all(
    config.repos.map(async (entry) => {
      const name = fullName(entry.repo);
      const repo = base.get(name.toLowerCase());
      if (!repo) {
        // Old private repos in the archive tier are expected to be invisible to the workflow's token.
        if (entry.tier !== "archive")
          errors.push({ repo: entry.repo, error: "not visible to the collector's token (private, renamed or deleted?)" });
        return null;
      }
      try {
        const health = await repoHealth(gh, repo, entry.tier, owner, now);
        if (entry.tier !== "archive") {
          const manifests = await repoManifests(gh, repo, cache[name], nextCache, (e) => errors.push({ repo: entry.repo, error: e }));
          manifestsByRepo.set(name, manifests);
        }
        log(`${name}: ok`);
        return { entry, repo, health };
      } catch (error) {
        errors.push({ repo: entry.repo, error: (error as Error).message });
        log(`${name}: ${(error as Error).message}`);
        return null;
      }
    }),
  );

  // 3. Registries: every publishable package the owner's manifests declare, plus explicit config entries.
  const declared = new Map<string, { registry: Manifest["registry"]; name: string; repo: string }>();
  for (const [repo, manifests] of manifestsByRepo)
    for (const m of manifests) if (m.publishable) declared.set(`${m.registry}:${m.name}`, { registry: m.registry, name: m.name, repo });
  for (const entry of config.repos)
    for (const p of entry.packages)
      declared.set(`${p.registry}:${p.name}`, { registry: p.registry, name: p.name, repo: fullName(entry.repo) });

  const published = new Map<string, PackageSnapshot & { repo: string }>();
  await Promise.all(
    [...declared].map(async ([id, d]) => {
      try {
        const pkg = await lookup(d.registry, d.name);
        if (pkg) published.set(id, { ...pkg, repo: d.repo });
      } catch (error) {
        errors.push({ repo: d.repo, error: `${id}: ${(error as Error).message}` });
      }
    }),
  );

  // 4. Ecosystem graph: published packages, plus unpublished dependents (apps) that use one of them
  //    from another repo. Edges only cross repo boundaries; a workspace's internal wiring is its own business.
  const nodes = new Map<string, EcosystemNode>();
  for (const [id, p] of published)
    nodes.set(id, { id, registry: p.registry, name: p.name, repo: p.repo, ...(p.version ? { version: p.version } : {}) });

  const edges = new Map<string, EcosystemEdge>();
  for (const [repo, manifests] of manifestsByRepo) {
    for (const m of manifests) {
      const fromId = `${m.registry}:${m.name}`;
      for (const dep of m.deps) {
        const target = published.get(`${m.registry}:${dep.name}`);
        if (!target || target.repo === repo) continue;
        if (!nodes.has(fromId))
          nodes.set(fromId, { id: fromId, registry: m.registry, name: m.name, repo, ...(m.version ? { version: m.version } : {}) });
        const key = `${fromId}->${m.registry}:${dep.name}`;
        const edge: EcosystemEdge = {
          from: fromId,
          to: `${m.registry}:${dep.name}`,
          requirement: dep.requirement,
          stale: isStale(m.registry, dep.requirement, target.version),
          kind: dep.kind,
        };
        // One edge per pair; a normal dependency outranks a dev or build one.
        const existing = edges.get(key);
        if (!existing || (existing.kind !== "normal" && edge.kind === "normal")) edges.set(key, edge);
      }
    }
  }

  // 5. Assemble, with attention scores that count the distinct sibling packages each repo pins an old
  //    version of (one outdated dependency shared by five workspace crates is one thing to fix).
  //    Dev-dependencies and `publish = false` crates (examples, benches, internal tools) stay in the
  //    graph but don't count: nobody downstream gets the old version through them.
  const unpublishedCrates = new Set<string>();
  for (const manifests of manifestsByRepo.values())
    for (const m of manifests) if (m.registry === "crates" && !m.publishable) unpublishedCrates.add(`${m.registry}:${m.name}`);
  const staleByRepo = new Map<string, Set<string>>();
  for (const e of edges.values()) {
    const repo = nodes.get(e.from)?.repo;
    if (!e.stale || !repo || e.kind === "dev" || unpublishedCrates.has(e.from)) continue;
    const targets = staleByRepo.get(repo) ?? new Set<string>();
    targets.add(e.to);
    staleByRepo.set(repo, targets);
  }

  const repos: RepoSnapshot[] = [];
  for (const item of partial) {
    if (!item) continue;
    const { entry, repo, health } = item;
    const { score, reasons } = attention({ ...health, tier: entry.tier, staleDeps: staleByRepo.get(repo.full_name)?.size ?? 0 });
    repos.push({
      name: repo.name,
      fullName: repo.full_name,
      tier: entry.tier,
      tags: entry.tags,
      ...(entry.group ? { group: entry.group } : {}),
      description: repo.description,
      language: repo.language,
      url: repo.html_url,
      homepage: repo.homepage || null,
      defaultBranch: repo.default_branch,
      visibility: repo.private ? "private" : "public",
      archived: repo.archived,
      stars: repo.stargazers_count,
      forks: repo.forks_count,
      pushedAt: repo.pushed_at,
      ...health,
      packages: [...published.values()].filter((p) => p.repo === repo.full_name).map(({ repo: _repo, ...p }) => p),
      attention: score,
      attentionReasons: reasons,
    });
  }

  return {
    snapshot: {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      owner,
      repos,
      ecosystem: { nodes: [...nodes.values()], edges: [...edges.values()] },
      errors,
    },
    cache: nextCache,
  };
}

type Health = Pick<RepoSnapshot, "ci" | "pulls" | "issues" | "release" | "commits30d">;

async function repoHealth(gh: GitHubClient, repo: GhRepo, tier: Tier, owner: string, now: Date): Promise<Health> {
  const r = repo.full_name;
  const branch = encodeURIComponent(repo.default_branch);
  const isExternal = (u: GhUser | null) => Boolean(u && u.login.toLowerCase() !== owner.toLowerCase() && u.type !== "Bot");
  const isBot = (u: GhUser | null) => u?.type === "Bot";

  // Archived and archive-tier repos: only what other people are waiting on, and only when something is open.
  const deep = tier !== "archive" && !repo.archived;
  const hasOpen = repo.open_issues_count > 0;

  const [runs, pulls, issues, release, commits] = await Promise.all([
    deep ? gh.get<{ workflow_runs: GhRun[] }>(`/repos/${r}/actions/runs?branch=${branch}&per_page=20&exclude_pull_requests=true`) : null,
    hasOpen ? gh.get<GhPull[]>(`/repos/${r}/pulls?state=open&per_page=100`) : [],
    hasOpen ? gh.get<GhIssue[]>(`/repos/${r}/issues?state=open&per_page=100`) : [],
    deep ? latestRelease(gh, repo) : {},
    deep
      ? gh.get<unknown[]>(`/repos/${r}/commits?sha=${branch}&since=${new Date(now.getTime() - 30 * DAY).toISOString()}&per_page=100`)
      : [],
  ]);

  // Check runs of the CI head commit (the branch tip when no workflow ran), for third-party checks too.
  // Optional: a token without the Checks permission falls back to the workflow runs.
  const workflowRuns = runs?.workflow_runs ?? [];
  const checkRuns = deep
    ? await gh
        .get<{ check_runs: GhCheckRun[] }>(
          `/repos/${r}/commits/${encodeURIComponent(ciHeadSha(workflowRuns) ?? repo.default_branch)}/check-runs?per_page=100`,
        )
        .then((res) => (Array.isArray(res?.check_runs) ? res.check_runs : null))
        .catch(() => null)
    : null;

  const externalPulls = (pulls ?? []).filter((p) => isExternal(p.user));
  const oldest = externalPulls.reduce((min, p) => Math.min(min, Date.parse(p.created_at)), Infinity);
  const realIssues = (issues ?? []).filter((i) => !i.pull_request);
  const externalIssues = realIssues.filter((i) => isExternal(i.user));

  // An external issue awaits the owner when nobody answered, or the last word isn't the owner's.
  let awaitingOwner = 0;
  for (const [i, issue] of externalIssues.entries()) {
    if (issue.comments === 0) awaitingOwner++;
    else if (i < MAX_COMMENT_FETCHES) {
      const comments = (await gh.get<{ user: GhUser | null }[]>(`/repos/${r}/issues/${issue.number}/comments?per_page=100`)) ?? [];
      if (comments.at(-1)?.user?.login.toLowerCase() !== owner.toLowerCase()) awaitingOwner++;
    }
  }

  return {
    ci: deep ? ciStatus(workflowRuns, checkRuns) : { status: "unknown" },
    pulls: {
      open: (pulls ?? []).length,
      external: externalPulls.length,
      bots: (pulls ?? []).filter((p) => isBot(p.user)).length,
      ...(externalPulls.length ? { oldestExternalDays: Math.floor((now.getTime() - oldest) / DAY) } : {}),
    },
    issues: { open: realIssues.length, external: externalIssues.length, awaitingOwner },
    release: release ?? {},
    commits30d: (commits ?? []).length,
  };
}

/** Workflow names that are the repo's CI proper, and ones that only publish docs; the rest rank between. */
const PRIMARY_CI = /\b(ci|tests?|builds?|checks?)\b/i;
const DOCS_CI = /\b(pages|docs?|book|handbook|site|mdbook)\b/i;
const rank = (name: string) => (PRIMARY_CI.test(name) ? 0 : DOCS_CI.test(name) ? 2 : 1);

const FAILED = new Set(["failure", "timed_out", "startup_failure"]);
const MAX_FAILING = 10;

/**
 * The commit whose checks speak for the default branch: the latest one with a run of a CI-like workflow
 * (`ci`, `test`, `build`), else the latest with any workflow run. Docs-only pushes often skip CI.
 */
export function ciHeadSha(allRuns: GhRun[]): string | undefined {
  const runs = allRuns.filter((run) => run.event !== "dynamic");
  return (runs.find((run) => rank(run.name) === 0) ?? runs[0])?.head_sha;
}

interface Signal {
  name: string;
  /** For ranking: the workflow's name for Actions jobs, the check's own name for third-party checks. */
  group: string;
  status: string;
  conclusion: string | null;
  url: string | null;
  at: string | null;
  /**
   * Counts towards the status: every third-party check, and Actions jobs of the branch's own workflow runs.
   * Actions jobs from runs the branch listing doesn't have (a tag's release build on the same commit)
   * are only listed when they fail.
   */
  counts: boolean;
}

/**
 * The default branch's CI from its head commit (see `ciHeadSha`): the check runs on it when known, so that
 * third-party checks count too, else its workflow runs. Actions jobs of runs outside the branch (a tag's
 * release build) and docs or Pages workflows don't decide, unless nothing else ran; failures among them
 * are still listed in `failing`. A failure fails it; cancelled with nothing failed is "cancelled", not a
 * failure. Skipped and neutral checks are ignored.
 */
export function ciStatus(allRuns: GhRun[], checkRuns?: GhCheckRun[] | null): Health["ci"] {
  const sha = ciHeadSha(allRuns);
  const runs = allRuns.filter((run) => run.event !== "dynamic" && run.head_sha === sha);
  // Dependabot updates and Pages builds report check runs of their own on the same commit.
  const dynamicSuites = new Set(allRuns.filter((run) => run.event === "dynamic").map((run) => run.check_suite_id));
  const runBySuite = new Map(runs.map((run) => [run.check_suite_id, run]));

  const signals: Signal[] = [];
  const suitesWithChecks = new Set<number>();
  for (const check of checkRuns ?? []) {
    const suite = check.check_suite?.id;
    if (suite !== undefined && dynamicSuites.has(suite)) continue;
    if (suite !== undefined) suitesWithChecks.add(suite);
    const run = suite === undefined ? undefined : runBySuite.get(suite);
    signals.push({
      name: run ? `${run.name} / ${check.name}` : check.name,
      group: run?.name ?? check.name,
      status: check.status,
      conclusion: check.conclusion,
      url: run?.html_url ?? check.html_url ?? check.details_url ?? null,
      at: check.completed_at ?? check.started_at ?? run?.updated_at ?? null,
      counts: Boolean(run) || check.app?.slug !== "github-actions",
    });
  }
  // Runs with no check runs (yet): queued ones, or all of them when the check runs are unknown.
  for (const run of runs)
    if (run.check_suite_id === undefined || !suitesWithChecks.has(run.check_suite_id))
      signals.push({
        name: run.name,
        group: run.name,
        status: run.status,
        conclusion: run.conclusion,
        url: run.html_url,
        at: run.updated_at,
        counts: true,
      });

  // Every failing check on the commit, docs ones included: a site that stopped deploying is worth knowing.
  const failing = [...new Set(signals.filter((x) => FAILED.has(x.conclusion ?? "")).map((x) => x.name))].slice(0, MAX_FAILING);
  const counting = signals.filter((x) => x.counts);
  if (counting.length === 0) return { status: "none", ...(failing.length ? { failing } : {}) };
  const notDocs = counting.filter((x) => rank(x.group) < 2);
  const counted = notDocs.length ? notDocs : counting;

  const failed = counted.filter((x) => FAILED.has(x.conclusion ?? ""));
  const running = counted.find((x) => x.status !== "completed" || x.conclusion === "action_required");
  const cancelled = counted.find((x) => x.conclusion === "cancelled");
  const passed = counted.filter((x) => x.conclusion === "success").sort((a, b) => rank(a.group) - rank(b.group))[0];
  const status: CiStatus = failed.length ? "failure" : running ? "running" : cancelled || !passed ? "cancelled" : "success";

  const shown = failed[0] ?? running ?? cancelled ?? passed ?? counted[0]!;
  return {
    status,
    workflow: shown.group,
    ...(shown.url ? { url: shown.url } : {}),
    ...(shown.at ? { at: shown.at } : {}),
    ...(failing.length ? { failing } : {}),
  };
}

async function latestRelease(gh: GitHubClient, repo: GhRepo): Promise<Health["release"]> {
  const r = repo.full_name;
  // Not /releases/latest: it skips prereleases, and an rc series is exactly when "commits since" matters.
  const releases = await gh.get<{ tag_name: string; published_at: string | null; html_url: string; draft: boolean; prerelease: boolean }[]>(
    `/repos/${r}/releases?per_page=10`,
  );
  const release = (releases ?? [])
    .filter((rel) => !rel.draft)
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""))[0];
  let tag = release?.tag_name;
  if (!tag) tag = (await gh.get<{ name: string }[]>(`/repos/${r}/tags?per_page=1`))?.[0]?.name;
  if (!tag) return {};
  // The compare endpoint renders a diff server-side and fails under load; the count is nice to have.
  const compare = await gh
    .get<{ ahead_by: number }>(`/repos/${r}/compare/${encodeURIComponent(tag)}...${encodeURIComponent(repo.default_branch)}?per_page=1`)
    .catch(() => null);
  return {
    tag,
    ...(release?.published_at ? { at: release.published_at } : {}),
    ...(release ? { url: release.html_url } : {}),
    ...(release?.prerelease ? { prerelease: true } : {}),
    ...(compare ? { commitsSince: compare.ahead_by } : {}),
  };
}

async function repoManifests(
  gh: GitHubClient,
  repo: GhRepo,
  cached: ManifestCache[string] | undefined,
  nextCache: ManifestCache,
  onError: (e: string) => void,
): Promise<Manifest[]> {
  const r = repo.full_name;
  const tree = await gh.get<{ sha: string; tree: { path: string; type: string }[]; truncated: boolean }>(
    `/repos/${r}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`,
  );
  if (!tree) return [];
  if (cached?.tree === tree.sha) {
    nextCache[r] = cached;
    return cached.manifests;
  }
  const paths = tree.tree
    .filter((t) => t.type === "blob" && isManifestPath(t.path))
    .map((t) => t.path)
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
    .slice(0, MAX_MANIFESTS);
  const files = new Map<string, string>();
  await Promise.all(
    paths.map(async (path) => {
      const text = await gh.text(
        `/repos/${r}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(repo.default_branch)}`,
      );
      if (text !== null) files.set(path, text);
    }),
  );
  const { manifests, errors } = parseManifests(files);
  for (const e of errors) onError(e);
  nextCache[r] = { tree: tree.sha, manifests };
  return manifests;
}
