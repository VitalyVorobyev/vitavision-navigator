import type { z } from "zod";

import { DailyBrief, WeeklyReport } from "./brief.ts";
import { ReposConfig } from "./config.ts";
import { Snapshot } from "./snapshot.ts";
import { QueueTask } from "./state.ts";

/** Where each document lives in the data repo. One place, shared by the Worker, the web app and the agents. */
export const paths = {
  reposConfig: "config/repos.yaml",
  goals: "config/goals.md",
  snapshotLatest: "snapshots/latest.json",
  snapshotDated: (date: string) => `snapshots/${date.slice(0, 4)}/${date.slice(5)}.json`,
  daily: (date: string) => `briefs/daily/${date}.json`,
  dailyDir: "briefs/daily",
  weekly: (week: string) => `briefs/weekly/${week}.json`,
  weeklyDir: "briefs/weekly",
  roadmap: (repo: string) => `roadmaps/${repo}.md`,
  feedback: "feedback/events.jsonl",
  task: (id: string) => `queue/tasks/${id}.json`,
  tasksDir: "queue/tasks",
  agentNotes: "memory/agent-notes.md",
} as const;

/** Which schema validates a data-repo file, by path. `undefined` for free-form files (Markdown). */
export function schemaForPath(path: string): z.ZodType | undefined {
  if (path === paths.reposConfig) return ReposConfig;
  if (/^snapshots\/(latest|\d{4}\/\d{2}-\d{2})\.json$/.test(path)) return Snapshot;
  if (/^briefs\/daily\/\d{4}-\d{2}-\d{2}\.json$/.test(path)) return DailyBrief;
  if (/^briefs\/weekly\/\d{4}-W\d{2}\.json$/.test(path)) return WeeklyReport;
  if (/^queue\/tasks\/[^/]+\.json$/.test(path)) return QueueTask;
  return undefined;
}
