/**
 * How much a repo needs the owner, 0–100, with the reasons in words. Deterministic and cheap, so
 * the agents can start from it rather than rediscover it; they weigh it against the goals.
 */
import type { RepoSnapshot, Tier } from "@navigator/schema";

export type AttentionInput = Pick<RepoSnapshot, "ci" | "pulls" | "issues" | "release" | "commits30d"> & {
  tier: Tier;
  /** Distinct owner packages this repo pins an outdated version of. */
  staleDeps: number;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function attention(input: AttentionInput): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const add = (points: number, reason: string) => {
    score += points;
    reasons.push(reason);
  };

  // A red default branch first: it blocks everything else. Archive repos don't run CI that matters.
  const deep = input.tier !== "archive";
  if (deep && input.ci.status === "failure") add(35, "CI is failing on the default branch");

  // Other people waiting on the owner count in every tier.
  if (input.pulls.external > 0) {
    const age = input.pulls.oldestExternalDays ?? 0;
    add(15 + Math.min(15, age), `${plural(input.pulls.external, "external PR")} open${age ? `, oldest ${age} d` : ""}`);
  }
  if (input.issues.awaitingOwner > 0)
    add(Math.min(30, 10 * input.issues.awaitingOwner), `${plural(input.issues.awaitingOwner, "issue")} awaiting your reply`);

  if (!deep) return { score: Math.min(100, score), reasons };

  const since = input.release.commitsSince;
  if (since !== undefined && since >= 10) add(since >= 30 ? 15 : 10, `${since} commits since ${input.release.tag ?? "the last release"}`);
  if (!input.release.tag && input.commits30d >= 10) add(10, "active but never released");
  if (input.staleDeps > 0) add(Math.min(15, 5 * input.staleDeps), `pins an old version of ${plural(input.staleDeps, "sibling package")}`);
  if (input.pulls.bots > 0) add(Math.min(10, 3 * input.pulls.bots), `${plural(input.pulls.bots, "bot PR")} (dependency updates)`);

  return { score: Math.min(100, score), reasons };
}
