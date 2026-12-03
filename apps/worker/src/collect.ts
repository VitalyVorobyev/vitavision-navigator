/**
 * The collector runs as the data repo's `collect.yml` workflow. The app's Refresh button dispatches it,
 * and so does the morning cron when the snapshot is stale: GitHub's own schedule trigger is best-effort
 * and may not fire at all, so the Worker makes sure the daily brief starts from a recent snapshot.
 */
import { paths } from "@navigator/schema";

import type { Env } from "./env.ts";
import { GitHub } from "./github.ts";

export const COLLECT_WORKFLOW = "collect.yml";

const HOUR = 3_600_000;

/**
 * A snapshot is fresh when it was collected at or after this hour (UTC) on the current day, the start of
 * the collect.yml schedule (03:17 UTC). An age limit would miss the common case: an evening snapshot is
 * only ~11 h old at 04:00 UTC, yet misses everything merged overnight and in the morning.
 */
export const FRESH_AFTER_HOUR_UTC = 3;

/** The newest cutoff at or before `now`: today at FRESH_AFTER_HOUR_UTC, or yesterday's before that hour. */
export function freshnessCutoff(now: Date, hourUtc = FRESH_AFTER_HOUR_UTC): number {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc);
  return today <= now.getTime() ? today : today - 24 * HOUR;
}
/** After a dispatch, wait this long before trying again, even if the run failed and left the snapshot stale. */
export const REDISPATCH_AFTER_MS = 60 * 60_000;

export const collectRunsUrl = (env: Pick<Env, "DATA_REPO">) => `https://github.com/${env.DATA_REPO}/actions/workflows/${COLLECT_WORKFLOW}`;

/** Dispatches `collect.yml` on the data branch. False when the workflow does not exist. */
export async function dispatchCollect(gh: GitHub, env: Pick<Env, "DATA_REPO" | "DATA_BRANCH">): Promise<boolean> {
  const res = await gh.request(`/repos/${env.DATA_REPO}/actions/workflows/${COLLECT_WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: env.DATA_BRANCH }),
  });
  return res.status !== 404;
}

interface WorkflowRun {
  status: string;
  created_at: string;
}

export interface FreshnessOutcome {
  /** fresh: nothing to do; running: a collect run is active; recent: one started within the hour; missing-workflow: no collect.yml. */
  action: "fresh" | "running" | "recent" | "dispatched" | "missing-workflow";
  /** The snapshot's age in hours, one decimal; null when it is missing or has no readable timestamp. */
  ageHours: number | null;
}

/**
 * Dispatches the collector when `snapshots/latest.json` is missing or predates `freshnessCutoff(now)`, unless a
 * collect run is queued or in progress, or one started within the last hour (a failed run must not
 * be retried every quarter hour). Idempotent across cron ticks: once a run lands, the snapshot is fresh.
 */
export async function ensureFreshSnapshot(
  env: Pick<Env, "DATA_REPO" | "DATA_BRANCH" | "GITHUB_TOKEN">,
  now = new Date(),
  gh = new GitHub(env.GITHUB_TOKEN),
): Promise<FreshnessOutcome> {
  const file = await gh.getFile(env.DATA_REPO, paths.snapshotLatest, env.DATA_BRANCH);
  const generatedAt = file ? Date.parse((JSON.parse(file.text) as { generatedAt?: string }).generatedAt ?? "") : NaN;
  const ageMs = Number.isNaN(generatedAt) ? null : now.getTime() - generatedAt;
  const ageHours = ageMs === null ? null : Math.round((ageMs / HOUR) * 10) / 10;
  if (!Number.isNaN(generatedAt) && generatedAt >= freshnessCutoff(now)) return { action: "fresh", ageHours };

  // Unfiltered and newest first: one call shows both an active run (queued, waiting, in progress) and a recent one.
  const listing = await gh.json<{ workflow_runs: WorkflowRun[] }>(
    `/repos/${env.DATA_REPO}/actions/workflows/${COLLECT_WORKFLOW}/runs?per_page=10`,
  );
  if (!listing) return { action: "missing-workflow", ageHours };
  const runs = listing.workflow_runs;
  if (runs.some((run) => run.status !== "completed")) return { action: "running", ageHours };
  const newest = runs.reduce((max, run) => Math.max(max, Date.parse(run.created_at) || 0), 0);
  if (newest && now.getTime() - newest < REDISPATCH_AFTER_MS) return { action: "recent", ageHours };

  if (!(await dispatchCollect(gh, env))) return { action: "missing-workflow", ageHours };
  return { action: "dispatched", ageHours };
}
