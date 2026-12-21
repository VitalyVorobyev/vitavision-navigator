import { z } from "zod";

import { RepoName, Slug, Timestamp, Url } from "./common.ts";

/**
 * Who recorded a feedback event: a tap in the app, a planning session that finished the work, or a
 * routine that found the item resolved live. Absent means a tap in the app (events before 2026-12-21).
 */
export const FeedbackAuthor = z.enum(["app", "session", "agent"]);
export type FeedbackAuthor = z.infer<typeof FeedbackAuthor>;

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
  by: FeedbackAuthor.optional(),
});
export type FeedbackEvent = z.infer<typeof FeedbackEvent>;

/** Appends one event as a JSON line to the log's text, keeping exactly one newline between lines. */
export function appendFeedback(text: string | null | undefined, event: FeedbackEvent): string {
  const base = text ?? "";
  return `${base}${base && !base.endsWith("\n") ? "\n" : ""}${JSON.stringify(event)}\n`;
}

/** What the app sends: the Worker stamps the time and `by: "app"`. */
export const FeedbackInput = FeedbackEvent.omit({ at: true, by: true });
export type FeedbackInput = z.infer<typeof FeedbackInput>;

/** Where an item stands after its feedback events. `open` items show; the rest are set aside. */
export type ItemStatus = { state: "open" } | { state: "done" | "dismissed"; at: string } | { state: "snoozed"; until: string };

/** The latest decisive event per item wins; `useful`, `not_useful` and `acted` only add signal. */
export function itemStatuses(events: readonly FeedbackEvent[], now: Date = new Date()): Map<string, ItemStatus> {
  const out = new Map<string, ItemStatus>();
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    if (e.type === "done") out.set(e.itemId, { state: "done", at: e.at });
    else if (e.type === "dismiss") out.set(e.itemId, { state: "dismissed", at: e.at });
    else if (e.type === "snooze" && e.until)
      out.set(e.itemId, new Date(e.until) > now ? { state: "snoozed", until: e.until } : { state: "open" });
  }
  return out;
}

/** Parses `feedback/events.jsonl`, skipping lines that do not validate. */
export function parseFeedback(text: string): FeedbackEvent[] {
  const events: FeedbackEvent[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = FeedbackEvent.safeParse(JSON.parse(line));
      if (parsed.success) events.push(parsed.data);
    } catch {
      // a broken line must not hide the rest
    }
  }
  return events;
}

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
