import { describe, expect, test } from "bun:test";

import { Snapshot, type ReposConfig } from "@navigator/schema";

import { collect } from "../src/collect.ts";
import { GitHubClient } from "../src/http.ts";
import type { Lookup } from "../src/registries.ts";

const NOW = new Date("2026-12-02T06:00:00Z");

const repo = (name: string, extra: object = {}) => ({
  name,
  full_name: `me/${name}`,
  description: `${name} description`,
  language: "Rust",
  html_url: `https://github.com/me/${name}`,
  homepage: "",
  default_branch: "main",
  private: false,
  archived: false,
  stargazers_count: 3,
  forks_count: 0,
  pushed_at: "2026-12-01T10:00:00Z",
  open_issues_count: 0,
  ...extra,
});

/** Routes REST paths to canned responses; anything else is a 404. Records every call. */
function fakeGitHub(routes: Record<string, unknown>) {
  const calls: string[] = [];
  const fetcher = (url: string) => {
    const path = url.replace("https://api.github.com", "");
    calls.push(path);
    const key = Object.keys(routes).find((k) => path.startsWith(k));
    if (key === undefined) return Promise.resolve(new Response("{}", { status: 404 }));
    const body = routes[key];
    return Promise.resolve(typeof body === "string" ? new Response(body) : Response.json(body));
  };
  return { gh: new GitHubClient("t", fetcher), calls };
}

const routes = {
  "/users/me/repos": [repo("lib"), repo("app", { open_issues_count: 2 }), repo("old", { open_issues_count: 0 })],
  // lib: green CI, released, one crate published
  "/repos/me/lib/actions/runs": {
    workflow_runs: [
      {
        head_sha: "x",
        check_suite_id: 1,
        name: "CI",
        status: "completed",
        conclusion: "success",
        html_url: "https://x",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ],
  },
  "/repos/me/lib/commits/x/check-runs": {
    check_runs: [
      { name: "test", status: "completed", conclusion: "success", html_url: null, app: { slug: "github-actions" }, check_suite: { id: 1 } },
      {
        name: "Workers Builds: lib",
        status: "completed",
        conclusion: "success",
        html_url: null,
        app: { slug: "cf" },
        check_suite: { id: 2 },
      },
    ],
  },
  // A newer prerelease wins over the last stable release; drafts never count.
  "/repos/me/lib/releases": [
    { tag_name: "v0.7.0", published_at: null, html_url: "https://github.com/me/lib/releases/v0.7.0", draft: true, prerelease: false },
    {
      tag_name: "v0.6.0-rc.1",
      published_at: "2026-11-20T00:00:00Z",
      html_url: "https://github.com/me/lib/releases/v0.6.0-rc.1",
      draft: false,
      prerelease: true,
    },
    {
      tag_name: "v0.5.0",
      published_at: "2026-11-01T00:00:00Z",
      html_url: "https://github.com/me/lib/releases/v0.5.0",
      draft: false,
      prerelease: false,
    },
  ],
  "/repos/me/lib/compare/": { ahead_by: 12 },
  "/repos/me/app/releases": [
    { tag_name: "v0.1.0", published_at: null, html_url: "https://github.com/me/app/releases/v0.1.0", draft: false, prerelease: false },
  ],
  "/repos/me/lib/commits": new Array(5).fill({}),
  "/repos/me/lib/git/trees/": {
    sha: "tree-lib",
    truncated: false,
    tree: [
      { path: "Cargo.toml", type: "blob" },
      { path: "examples/x/Cargo.toml", type: "blob" },
    ],
  },
  "/repos/me/lib/contents/Cargo.toml": `[package]\nname = "lib-core"\nversion = "0.5.0"\n`,
  // app: red CI, an external PR and an unanswered external issue, depends on lib-core 0.3
  "/repos/me/app/actions/runs": {
    workflow_runs: [
      { head_sha: "y", name: "CI", status: "completed", conclusion: "failure", html_url: "https://y", updated_at: "2026-12-01T00:00:00Z" },
    ],
  },
  "/repos/me/app/pulls": [{ user: { login: "alice", type: "User" }, created_at: "2026-11-25T06:00:00Z" }],
  "/repos/me/app/issues/7/comments": [{ user: { login: "bob", type: "User" } }],
  "/repos/me/app/issues": [
    { number: 7, user: { login: "bob", type: "User" }, comments: 1 },
    { number: 8, user: { login: "alice", type: "User" }, comments: 0, pull_request: {} },
  ],
  "/repos/me/app/commits": [],
  "/repos/me/app/git/trees/": { sha: "tree-app", truncated: false, tree: [{ path: "Cargo.toml", type: "blob" }] },
  "/repos/me/app/contents/Cargo.toml": `[package]\nname = "app"\nversion = "0.1.0"\n[dependencies]\nlib-core = "0.3"\n`,
};

const lookup: Lookup = (registry, name) =>
  Promise.resolve(
    name === "lib-core" ? { registry, name, version: "0.5.0", downloadsTotal: 1200, url: "https://crates.io/crates/lib-core" } : null,
  );

const config: ReposConfig = {
  owner: "me",
  timezone: "Europe/Berlin",
  orgs: [],
  repos: [
    { repo: "lib", tier: "core", tags: ["rust"], packages: [] },
    { repo: "app", tier: "active", tags: [], packages: [] },
    { repo: "old", tier: "archive", tags: [], packages: [] },
    { repo: "gone", tier: "active", tags: [], packages: [] },
    { repo: "private-old", tier: "archive", tags: [], packages: [] },
  ],
};

describe("collect", () => {
  test("builds a valid snapshot with health, packages and a stale cross-repo edge", async () => {
    const { gh } = fakeGitHub(routes);
    const { snapshot, cache } = await collect({ config, gh, lookup, now: NOW });

    expect(Snapshot.safeParse(snapshot).success).toBe(true);
    const lib = snapshot.repos.find((r) => r.name === "lib")!;
    const app = snapshot.repos.find((r) => r.name === "app")!;

    expect(lib.release).toMatchObject({ tag: "v0.6.0-rc.1", prerelease: true, commitsSince: 12 });
    expect(lib.packages).toEqual([
      { registry: "crates", name: "lib-core", version: "0.5.0", downloadsTotal: 1200, url: "https://crates.io/crates/lib-core" },
    ]);
    expect(lib.attentionReasons).toEqual(["12 commits since v0.6.0-rc.1"]);
    expect(lib.ci).toEqual({ status: "success", workflow: "CI", url: "https://x", at: "2026-12-01T00:00:00Z" });

    expect(app.ci.status).toBe("failure");
    expect(app.pulls).toEqual({ open: 1, external: 1, bots: 0, oldestExternalDays: 7 });
    expect(app.issues).toEqual({ open: 1, external: 1, awaitingOwner: 1 });
    expect(app.attentionReasons).toContain("pins an old version of 1 sibling package");

    expect(snapshot.ecosystem.nodes.map((n) => n.id).sort()).toEqual(["crates:app", "crates:lib-core"]);
    expect(snapshot.ecosystem.edges).toEqual([
      { from: "crates:app", to: "crates:lib-core", requirement: "0.3", stale: true, kind: "normal" },
    ]);

    expect(snapshot.errors).toEqual([{ repo: "gone", error: "not visible to the collector's token (private, renamed or deleted?)" }]);
    expect(Object.keys(cache).sort()).toEqual(["me/app", "me/lib"]);
  });

  test("asks for the check runs of the CI head commit", async () => {
    const { gh, calls } = fakeGitHub(routes);
    await collect({ config, gh, lookup, now: NOW });
    expect(calls).toContain("/repos/me/lib/commits/x/check-runs?per_page=100");
  });

  test("archive repos with nothing open cost no calls beyond the listing", async () => {
    const { gh, calls } = fakeGitHub(routes);
    await collect({ config, gh, lookup, now: NOW });
    expect(calls.filter((c) => c.startsWith("/repos/me/old"))).toEqual([]);
  });

  test("an unchanged tree reuses cached manifests", async () => {
    const first = fakeGitHub(routes);
    const { cache } = await collect({ config, gh: first.gh, lookup, now: NOW });
    const second = fakeGitHub(routes);
    await collect({ config, gh: second.gh, lookup, now: NOW, cache });
    expect(second.calls.filter((c) => c.includes("/contents/"))).toEqual([]);
  });
});

test("a failing compare call drops the count, not the repo", async () => {
  // app has a release but no compare route: the fake answers 404, so use a fetcher that 500s instead.
  const fetcher = (url: string) => {
    if (url.includes("/compare/")) return Promise.resolve(new Response("diff unavailable", { status: 500 }));
    const path = url.replace("https://api.github.com", "");
    const key = Object.keys(routes).find((k) => path.startsWith(k));
    const body = key === undefined ? undefined : routes[key as keyof typeof routes];
    if (body === undefined) return Promise.resolve(new Response("{}", { status: 404 }));
    return Promise.resolve(typeof body === "string" ? new Response(body) : Response.json(body));
  };
  const { snapshot } = await collect({ config, gh: new GitHubClient("t", fetcher), lookup, now: NOW });
  const lib = snapshot.repos.find((r) => r.name === "lib");
  expect(lib?.release).toMatchObject({ tag: "v0.6.0-rc.1", prerelease: true });
  expect(lib?.release.commitsSince).toBeUndefined();
  expect(snapshot.errors.map((e) => e.repo)).toEqual(["gone"]);
});

test("stale counts skip dev-dependencies and publish = false crates, which stay in the graph", async () => {
  const manifests = {
    "Cargo.toml": `[workspace]\nmembers = ["crates/*"]\n`,
    // Published, but only its tests use the old lib-core.
    "crates/tool/Cargo.toml": `[package]\nname = "tool"\nversion = "0.2.0"\n[dev-dependencies]\nlib-core = "0.3"\n`,
    // Never published: its pins reach nobody.
    "crates/bench/Cargo.toml": `[package]\nname = "bench"\nversion = "0.1.0"\npublish = false\n[dependencies]\nlib-core = "0.3"\n`,
  };
  const { gh } = fakeGitHub({
    ...routes,
    "/repos/me/app/git/trees/": {
      sha: "tree-app-2",
      truncated: false,
      tree: Object.keys(manifests).map((path) => ({ path, type: "blob" })),
    },
    ...Object.fromEntries(Object.entries(manifests).map(([path, text]) => [`/repos/me/app/contents/${path}`, text])),
  });
  const { snapshot } = await collect({ config, gh, lookup, now: NOW });
  const app = snapshot.repos.find((r) => r.name === "app")!;
  expect(app.attentionReasons.some((r) => r.includes("sibling package"))).toBe(false);
  expect(
    snapshot.ecosystem.edges
      .filter((e) => e.stale)
      .map((e) => `${e.from} ${e.kind}`)
      .sort(),
  ).toEqual(["crates:bench normal", "crates:tool dev"]);
});
