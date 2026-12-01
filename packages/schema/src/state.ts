import { z } from "zod";

import { RepoName, Slug, Timestamp, Url } from "./common.ts";

/** One line of `feedback/events.jsonl`: what the owner did with a suggestion. */
export const FeedbackEvent = z.object({
  at: Timestamp,
  itemId: Slug,
  /** Where the item came from, e.g. `daily/2026-12-01` or `weekly/2026-W49`. */
  source: z.string(),
  repo: RepoName.optional(),
  type: z.enum(["done", "dismiss", "snooze", "useful", "not_useful", "acted"]),
  /** For `snooze`: hide until this time. */
  until: Timestamp.optional(),
  /** For `acted`: what was done (issue created, delegated…) and where. */
  action: z.string().optional(),
  url: Url.optional(),
  note: z.string().optional(),
});
export type FeedbackEvent = z.infer<typeof FeedbackEvent>;

export const TaskStatus = z.enum(["approved", "running", "pr_opened", "failed", "cancelled"]);
export type TaskStatus = z.infer<typeof TaskStatus>;

/** `queue/tasks/<id>.json`: code work the owner approved for the executor agent. */
export const QueueTask = z.object({
  schemaVersion: z.literal(1),
  id: Slug,
  createdAt: Timestamp,
  updatedAt: Timestamp,
  status: TaskStatus,
  repo: RepoName,
  title: z.string(),
  instructions: z.string(),
  source: z.object({ itemId: Slug, ref: z.string() }).optional(),
  prUrl: Url.optional(),
  sessionUrl: Url.optional(),
  /** Short, append-only progress notes. */
  log: z.array(z.object({ at: Timestamp, message: z.string() })).default([]),
});
export type QueueTask = z.infer<typeof QueueTask>;
