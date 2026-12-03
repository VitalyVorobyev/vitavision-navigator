import { expect, test } from "bun:test";

import { attention, type AttentionInput } from "../src/attention.ts";
import { ciStatus } from "../src/collect.ts";

const calm: AttentionInput = {
  tier: "core",
  ci: { status: "success" },
  pulls: { open: 0, external: 0, bots: 0 },
  issues: { open: 0, external: 0, awaitingOwner: 0 },
  release: { tag: "v1.0.0", commitsSince: 2 },
  commits30d: 3,
  staleDeps: 0,
};

test("a calm repo needs nothing", () => {
  expect(attention(calm)).toEqual({ score: 0, reasons: [] });
});

test("red CI, a waiting contributor and an unreleased backlog add up, capped at 100", () => {
  const { score, reasons } = attention({
    ...calm,
    ci: { status: "failure" },
    pulls: { open: 1, external: 1, bots: 0, oldestExternalDays: 9 },
    release: { tag: "v1.0.0", commitsSince: 42 },
  });
  expect(score).toBe(35 + 24 + 15);
  expect(reasons).toEqual(["CI is failing on the default branch", "1 external PR open, oldest 9 d", "42 commits since v1.0.0"]);
  expect(
    attention({
      ...calm,
      ci: { status: "failure" },
      issues: { open: 9, external: 9, awaitingOwner: 9 },
      release: { commitsSince: 50 },
      staleDeps: 5,
      pulls: { open: 9, external: 3, bots: 4, oldestExternalDays: 40 },
    }).score,
  ).toBe(100);
});

test("archive repos only count people waiting", () => {
  const { score } = attention({ ...calm, tier: "archive", ci: { status: "failure" }, issues: { open: 1, external: 1, awaitingOwner: 1 } });
  expect(score).toBe(10);
});

test("ciStatus looks at every workflow on the latest commit", () => {
  const run = (sha: string, name: string, status: string, conclusion: string | null) => ({
    head_sha: sha,
    name,
    status,
    conclusion,
    html_url: `https://x/${name}`,
    updated_at: "2026-12-01T00:00:00Z",
  });
  expect(ciStatus([]).status).toBe("none");
  expect(
    ciStatus([run("b", "CI", "completed", "success"), run("b", "Audit", "completed", "failure"), run("a", "CI", "completed", "failure")]),
  ).toMatchObject({ status: "failure", workflow: "Audit" });
  expect(ciStatus([run("b", "CI", "in_progress", null), run("a", "CI", "completed", "failure")]).status).toBe("running");
  expect(ciStatus([run("b", "CI", "completed", "success"), run("a", "CI", "completed", "failure")]).status).toBe("success");
  const dependabot = { ...run("c", "npm_and_yarn in /frontend", "completed", "failure"), event: "dynamic" };
  expect(ciStatus([dependabot, run("b", "CI", "completed", "success")]).status).toBe("success");
});
