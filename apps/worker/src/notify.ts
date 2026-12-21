/**
 * The cron half of notifications. The routines only write files to the data repo; every quarter
 * hour in the morning this checks whether today's brief (and on Mondays the weekly report) has
 * landed, and pushes it once. No credentials for the routines, no Access service token.
 *
 * A routine that doesn't run writes nothing, so on the window's last tick a brief still missing is
 * pushed as an alert instead (once): otherwise a skipped day goes unnoticed until the next run.
 */
import { isoWeek, isoWeekday, localDate, paths, type DailyBrief, type WeeklyReport } from "@navigator/schema";

import type { Env } from "./env.ts";
import { GitHub } from "./github.ts";
import { notifyAll } from "./push.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Minutes after midnight UTC from which the cron (`*\/15 4-9 * * *` in wrangler.jsonc) has one tick left. */
export const LAST_TICK_UTC_MINUTES = 9 * 60 + 40;
const isLastTick = (now: Date) => now.getUTCHours() * 60 + now.getUTCMinutes() >= LAST_TICK_UTC_MINUTES;

/** Pushes "no brief" once per `key`/`value`; true when it did. */
async function alertMissing(env: Env, key: string, value: string, title: string, body: string, url: string): Promise<boolean> {
  if ((await env.PUSH.get(key)) === value) return false;
  await notifyAll(env, { title, body, url, tag: "missing" });
  await env.PUSH.put(key, value);
  return true;
}

export async function checkForNewBriefs(env: Env, now = new Date()): Promise<string[]> {
  const gh = new GitHub(env.GITHUB_TOKEN);
  const today = localDate(env.TIMEZONE, now);
  const done: string[] = [];

  if ((await env.PUSH.get("notified:daily")) !== today) {
    const file = await gh.getFile(env.DATA_REPO, paths.daily(today), env.DATA_BRANCH);
    if (file) {
      const brief = JSON.parse(file.text) as DailyBrief;
      const top = brief.items[0];
      await notifyAll(env, {
        title: `Today: ${plural(brief.items.length, "thing")} worth doing`,
        body: top ? `${top.title} (${top.repo})` : brief.summary,
        url: "/",
        tag: "daily",
      });
      await env.PUSH.put("notified:daily", today);
      done.push(`daily ${today}`);
    } else if (
      isLastTick(now) &&
      (await alertMissing(
        env,
        "alerted:daily",
        today,
        "No daily brief today",
        `${paths.daily(today)} hasn't landed: check the routine's last run.`,
        "/",
      ))
    ) {
      done.push(`missing daily ${today}`);
    }
  }

  const week = isoWeek(today);
  if (isoWeekday(today) <= 2 && (await env.PUSH.get("notified:weekly")) !== week) {
    const file = await gh.getFile(env.DATA_REPO, paths.weekly(week), env.DATA_BRANCH);
    if (file) {
      const report = JSON.parse(file.text) as WeeklyReport;
      await notifyAll(env, { title: `Week ${week.slice(6)}: ideas & gaps`, body: report.summary, url: "/weekly", tag: "weekly" });
      await env.PUSH.put("notified:weekly", week);
      done.push(`weekly ${week}`);
    } else if (
      isoWeekday(today) === 1 &&
      isLastTick(now) &&
      (await alertMissing(
        env,
        "alerted:weekly",
        week,
        `No weekly report for week ${week.slice(6)}`,
        `${paths.weekly(week)} hasn't landed: check the routine's last run.`,
        "/weekly",
      ))
    ) {
      done.push(`missing weekly ${week}`);
    }
  }
  return done;
}
