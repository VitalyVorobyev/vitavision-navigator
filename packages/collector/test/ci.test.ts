import { describe, expect, test } from "bun:test";

import { type GhCheckRun, ciHeadSha, ciStatus } from "../src/collect.ts";

const AT = "2026-12-02T10:00:00Z";
const run = (name: string, sha: string, suite: number, conclusion: string | null = "success", extra: object = {}) => ({
  head_sha: sha,
  check_suite_id: suite,
  event: "push",
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  html_url: `https://github.com/me/r/actions/runs/${suite}`,
  updated_at: AT,
  ...extra,
});
const check = (name: string, suite: number, conclusion: string | null = "success", slug = "github-actions"): GhCheckRun => ({
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  html_url: `https://github.com/me/r/runs/${suite}-${name}`,
  started_at: AT,
  completed_at: conclusion === null ? null : AT,
  app: { slug },
  check_suite: { id: suite },
});

describe("ciStatus", () => {
  test("a third-party check failure fails the commit even when every workflow passed", () => {
    const runs = [run("CI", "a", 1), run("github_actions in /. - Update #1", "a", 9, "success", { event: "dynamic" })];
    const checks = [
      check("build-frontend", 1),
      check("validate-content", 1),
      check("Dependabot", 9),
      check("Workers Builds: vitavision", 5, "failure", "cloudflare-workers-and-pages"),
    ];
    expect(ciStatus(runs, checks)).toEqual({
      status: "failure",
      workflow: "Workers Builds: vitavision",
      url: "https://github.com/me/r/runs/5-Workers Builds: vitavision",
      at: AT,
      failing: ["Workers Builds: vitavision"],
    });
  });

  test("failing Actions jobs are named workflow / job", () => {
    const ci = ciStatus([run("CI", "a", 1, "failure")], [check("test (ubuntu)", 1, "failure"), check("lint", 1)]);
    expect(ci).toMatchObject({
      status: "failure",
      workflow: "CI",
      url: "https://github.com/me/r/actions/runs/1",
      failing: ["CI / test (ubuntu)"],
    });
  });

  test("only cancelled and skipped checks: cancelled, not a failure", () => {
    const runs = [run("CI", "a", 1, "cancelled")];
    expect(ciStatus(runs, [check("test", 1, "cancelled"), check("deploy", 1, "skipped")]).status).toBe("cancelled");
    expect(ciStatus(runs, null).status).toBe("cancelled");
    expect(ciStatus(runs, [check("deploy", 1, "skipped")]).status).toBe("cancelled");
  });

  test("skipped jobs next to passing ones are a pass", () => {
    expect(ciStatus([run("CI", "a", 1)], [check("test", 1), check("release", 1, "skipped")]).status).toBe("success");
  });

  test("a docs workflow failing does not fail CI, but is listed", () => {
    const runs = [run("Deploy Handbook to GitHub Pages", "a", 2, "failure"), run("CI", "a", 1)];
    const ci = ciStatus(runs, [check("deploy", 2, "failure"), check("test", 1)]);
    expect(ci).toMatchObject({ status: "success", workflow: "CI", failing: ["Deploy Handbook to GitHub Pages / deploy"] });
  });

  test("a tag's release job failing on the head commit is listed, not counted", () => {
    // The release run was triggered by the tag, so the branch's run listing doesn't have its suite.
    const ci = ciStatus([run("CI", "a", 1)], [check("test", 1), check("publish", 7, "failure")]);
    expect(ci).toMatchObject({ status: "success", workflow: "CI", failing: ["publish"] });
  });

  test("with only docs workflows, they decide", () => {
    expect(ciStatus([run("Docs", "a", 2, "failure")], [check("build", 2, "failure")]).status).toBe("failure");
  });

  test("a queued workflow without check runs yet is running", () => {
    expect(ciStatus([run("CI", "a", 1, null)], []).status).toBe("running");
  });

  test("without check runs, the workflow runs decide, as before", () => {
    expect(ciStatus([run("CI", "a", 1, "failure"), run("Audit", "a", 3)], null)).toMatchObject({ status: "failure", workflow: "CI" });
    expect(ciStatus([], null)).toEqual({ status: "none" });
    expect(ciStatus([], [check("Workers Builds: site", 5, "success", "cloudflare-workers-and-pages")]).status).toBe("success");
  });
});

describe("ciHeadSha", () => {
  test("prefers the latest commit a CI-like workflow ran on over a newer docs-only push", () => {
    expect(ciHeadSha([run("Publish Docs", "new", 2), run("CI", "old", 1)])).toBe("old");
    expect(ciHeadSha([run("Security Audit", "new", 3), run("Docs", "old", 2)])).toBe("new");
    expect(ciHeadSha([run("Dependabot", "x", 9, "success", { event: "dynamic" })])).toBeUndefined();
  });
});
