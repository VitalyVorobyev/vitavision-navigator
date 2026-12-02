/**
 * The cron half of notifications. The routines only write files to the data repo; every quarter
 * hour in the morning this checks whether today's brief (and on Mondays the weekly report) has
 * landed, and pushes it once. No credentials for the routines, no Access service token.
 */
import { isoWeek, isoWeekday, localDate, paths, type DailyBrief, type WeeklyReport } from "@navigator/schema";

import type { Env } from "./env.ts";
import { GitHub } from "./github.ts";
import { notifyAll } from "./push.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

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
    }
  }
  return done;
}
