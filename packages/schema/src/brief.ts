import { z } from "zod";

import { IsoDate, IsoWeek, RepoName, Slug, Timestamp, Url } from "./common.ts";

/** Something the owner can do with one tap. The Worker carries out everything but `open`. */
export const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("open"), label: z.string(), url: Url }),
  z.object({
    type: z.literal("issue"),
    label: z.string(),
    repo: RepoName,
    title: z.string().min(1),
    body: z.string(),
    labels: z.array(z.string()).default([]),
  }),
  z.object({
    type: z.literal("delegate"),
    label: z.string(),
    repo: RepoName,
    /** Self-contained instructions for the executor agent, which will open a PR. */
    instructions: z.string().min(20),
  }),
  z.object({
    type: z.literal("reply"),
    label: z.string(),
    /** The issue or PR to answer. */
    url: Url,
    body: z.string().min(1),
  }),
]);
export type Action = z.infer<typeof Action>;
export type ActionType = Action["type"];

export const Category = z.enum(["fix", "review", "release", "docs", "feature", "research", "outreach", "maintenance", "ecosystem"]);
export type Category = z.infer<typeof Category>;

export const Effort = z.enum(["XS", "S", "M", "L"]);
export type Effort = z.infer<typeof Effort>;

/** 0–5 contribution to each goal; `score` is the goal-weighted total, 0–100. */
export const Value = z.object({
  score: z.number().min(0).max(100),
  adoption: z.number().min(0).max(5),
  ecosystem: z.number().min(0).max(5),
  professional: z.number().min(0).max(5),
  learning: z.number().min(0).max(5),
});
export type Value = z.infer<typeof Value>;

export const Evidence = z.object({ label: z.string(), url: Url });
export type Evidence = z.infer<typeof Evidence>;

export const BriefItem = z.object({
  /** Stable across days for the same underlying thing, so feedback and repeats can be matched. */
  id: Slug,
  repo: RepoName,
  title: z.string().min(1).max(120),
  /** Why this, why now: the value case in two or three sentences. */
  why: z.string().min(1),
  category: Category,
  effort: Effort,
  value: Value,
  evidence: z.array(Evidence).default([]),
  actions: z.array(Action).default([]),
});
export type BriefItem = z.infer<typeof BriefItem>;

/** `briefs/daily/YYYY-MM-DD.json` */
export const DailyBrief = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal("daily"),
  date: IsoDate,
  generatedAt: Timestamp,
  /** One or two sentences: the shape of the day. */
  summary: z.string().min(1),
  items: z.array(BriefItem).min(1).max(7),
  /** Things noticed but deliberately not ranked today. */
  alsoNoticed: z.array(z.object({ repo: RepoName, note: z.string() })).default([]),
  snapshotAt: Timestamp.optional(),
});
export type DailyBrief = z.infer<typeof DailyBrief>;

export const Severity = z.enum(["low", "medium", "high"]);

export const Gap = z.object({
  id: Slug,
  title: z.string().min(1),
  detail: z.string(),
  severity: Severity,
  actions: z.array(Action).default([]),
});
export type Gap = z.infer<typeof Gap>;

export const Idea = z.object({
  id: Slug,
  title: z.string().min(1),
  detail: z.string(),
  effort: Effort,
  value: Value,
  actions: z.array(Action).default([]),
});
export type Idea = z.infer<typeof Idea>;

export const RepoReview = z.object({
  repo: RepoName,
  /** One line: where the repo stands. */
  headline: z.string(),
  gaps: z.array(Gap).default([]),
  ideas: z.array(Idea).default([]),
  release: z.object({ ready: z.boolean(), notes: z.string() }).optional(),
});
export type RepoReview = z.infer<typeof RepoReview>;

export const Synergy = z.object({
  id: Slug,
  title: z.string(),
  repos: z.array(RepoName).min(2),
  detail: z.string(),
  actions: z.array(Action).default([]),
});
export type Synergy = z.infer<typeof Synergy>;

/** `briefs/weekly/YYYY-Www.json` */
export const WeeklyReport = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal("weekly"),
  week: IsoWeek,
  generatedAt: Timestamp,
  summary: z.string().min(1),
  /** The few things that would matter most this week, across all repos. */
  focus: z.array(BriefItem).max(5).default([]),
  repos: z.array(RepoReview),
  synergies: z.array(Synergy).default([]),
});
export type WeeklyReport = z.infer<typeof WeeklyReport>;

/** Clock skew allowed between the writer's `date` and the checker's clock. */
export const GENERATED_AT_SKEW_MS = 10 * 60_000;

/**
 * Checks that depend on the clock, so they are not part of the schema itself: a brief's `generatedAt`
 * must be the real time it was written (taken from `date`, never made up), so it can be neither in
 * the future nor earlier than the snapshot it was built from. Returns one message per problem.
 */
export function briefTimestampProblems(brief: { generatedAt: string; snapshotAt?: string | undefined }, now = new Date()): string[] {
  const problems: string[] = [];
  const generated = Date.parse(brief.generatedAt);
  if (generated - now.getTime() > GENERATED_AT_SKEW_MS)
    problems.push(`generatedAt: ${brief.generatedAt} is in the future (now ${now.toISOString()}); take it from \`date -Iseconds\``);
  if (brief.snapshotAt && generated < Date.parse(brief.snapshotAt))
    problems.push(`generatedAt: ${brief.generatedAt} is earlier than snapshotAt ${brief.snapshotAt}`);
  return problems;
}
