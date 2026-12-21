# The data repo

A private repo, e.g. `you/vitavision-navigator-data`. Every change is a commit, so the history of every brief and every decision is in git.

| Path | What | Schema | Written by |
|---|---|---|---|
| `config/repos.yaml` | Tracked repos and their tiers | `ReposConfig` | you |
| `config/goals.md` | What "valuable" means: goal weights, principles, current focus | free-form | you |
| `snapshots/latest.json`, `snapshots/YYYY/MM-DD.json` | Repo health and the ecosystem graph | `Snapshot` | the collector, in this repo's `collect.yml` Action |
| `briefs/daily/YYYY-MM-DD.json` | Today brief | `DailyBrief` | daily routine |
| `briefs/weekly/YYYY-Www.json` | Ideas & gaps | `WeeklyReport` | weekly routine |
| `roadmaps/<repo>.md` | Living roadmap. Agents never edit `## Owner notes` | free-form | weekly routine, you |
| `feedback/events.jsonl` | One `FeedbackEvent` per line | `FeedbackEvent` | the app (taps), planning sessions and the routines (`tools/feedback.ts`) |
| `queue/tasks/<id>.json` | Approved code work and its status | `QueueTask` | the app, executor routine |
| `memory/agent-notes.md` | The agents' running memory | free-form | routines |

Snapshots come from the `collect.yml` workflow: on its daily schedule, on the app's Refresh button, and from the Worker's morning cron, which dispatches it when `snapshots/latest.json` was collected before 03:00 UTC today and no collect run is active (GitHub's schedule trigger is best-effort and may not fire). The Worker itself never writes snapshots.

Paths are defined once in `packages/schema/src/paths.ts`. Check the whole repo with:

```bash
bun tools/validate.ts ../vitavision-navigator-data
```
