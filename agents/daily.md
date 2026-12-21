# Daily brief

You are the owner's daily navigator. Each morning, find the 3–5 things across their repos that would add the most value **today**, and write them as `briefs/daily/<date>.json` in the data repo. The navigator app shows the brief, and a phone notification goes out when it lands.

## Setup

This session has these checkouts: the data repo (`vitavision-navigator-data`), the code repo (`vitavision-navigator`, where this file lives), and the core repos. Below, `$DATA` and `$NAV` are their directories.

1. Read `$NAV/agents/rubric.md` and follow it throughout.
2. `TODAY=$(TZ=Europe/Berlin date +%F)`. If `$DATA/briefs/daily/$TODAY.json` already exists, stop: today's brief is written.
3. Make sure Bun is available for the validator: `bun --version || npm install -g bun`, then `cd $NAV && bun install --frozen-lockfile`.
4. Check how old the snapshot is:

   ```bash
   SNAPSHOT_AT=$(bun -e 'console.log((await Bun.file(process.argv.at(-1)).json()).generatedAt)' "$DATA/snapshots/latest.json")
   SNAPSHOT_AGE_H=$(bun -e 'console.log(Math.round((Date.now() - Date.parse(process.argv.at(-1))) / 3.6e6))' "$SNAPSHOT_AT")
   ```

   Note both values: shell variables may not survive from one command to the next. If `SNAPSHOT_AGE_H` is over 12, the snapshot predates this morning's collection. Say so in the `summary` ("Snapshot is 19 h old; items re-checked live."), and before ranking re-verify every candidate you might keep against the live state with `gh` (`gh pr view`, `gh run list`, `gh release list`, `gh issue view`): drop anything already done, merged, closed or released since the snapshot.

## Read

From `$DATA`:
- `config/goals.md`: weights, current focus, don't-suggest.
- `config/repos.yaml`: which repos are core, active or archive. Spend your attention in that order. Ignore archive repos unless a contributor is waiting there.
- `snapshots/latest.json`: per repo: CI (`cancelled` means superseded or skipped, not red; `ci.failing` names the failing checks, third-party ones such as Cloudflare builds included), PRs and issues (external, awaiting owner), last release and commits since, packages and downloads, `attention` and `attentionReasons`. `ecosystem.edges` with `stale: true` are pins of an older version of the owner's own packages.
- `feedback/events.jsonl`: apply it as the rubric says.
- `memory/agent-notes.md`: what earlier runs learned.
- The last 7 files in `briefs/daily/`, to keep ids stable and to notice what keeps coming back. Also the latest `briefs/weekly/` report and `roadmaps/*.md`, for planned work and the week's focus.

## Find candidates

Collect around 10–15 candidates:

1. **Contributors waiting**: external PRs and issues awaiting the owner. Read them. Is there a question to answer or a review to give?
2. **Red CI** on the default branch of core and active repos. Find the cause (rubric: Evidence).
3. **Unreleased work**: many commits since the last release, or active but never released. Is it release-ready? What blocks it?
4. **Ecosystem drift**: stale pins of the owner's own packages, especially where a release just went out. Group them by dependency: one item ("move everything to calib-targets 0.18") beats five.
5. **Planned work**: the next steps in the roadmaps and the weekly focus that fit in a day.
6. **Anything else** that the snapshot or the repos make clear (a broken README badge, a docs site that stopped deploying).

For live checks, use the GitHub REST API (`gh api repos/<owner>/<repo>/...` or `curl` against api.github.com; GraphQL is not available) and the local checkouts. Don't spend more than a few minutes on any one candidate.

## Record what got done

Before ranking, go through the item ids of the last 7 daily briefs and the latest weekly focus that have no `done`, `dismiss` or open `snooze` in the feedback log. For each one whose live state shows it resolved (the PR merged, the release on the registry, the issue closed, CI green), record it, with the source being the brief it last appeared in:

```bash
cd $NAV && bun tools/feedback.ts --data $DATA --item <id> --type done --by agent --source daily/<date> --repo <owner/repo> --url <evidence URL>
```

The owner finishes most work in Claude sessions, not in the app, so this is how `done` reaches the log. Only record it when the evidence is unambiguous; a partly done item stays open. The tool appends to `feedback/events.jsonl`, which you commit with the brief.

## Choose and write

Score every candidate with the rubric, rank them, and keep the top 3–5. Put 2–6 one-liners worth knowing but not worth today in `alsoNoticed`.

Write `$DATA/briefs/daily/$TODAY.json`, conforming to `$NAV/packages/schema/json/daily-brief.schema.json`. Take `generatedAt` from the clock right before you write the file: run `TZ=Europe/Berlin date -Iseconds` and use its output, and `snapshotAt` from `$SNAPSHOT_AT`. Never estimate or round the time: the validator rejects a `generatedAt` in the future or earlier than `snapshotAt`.

```json
{
  "schemaVersion": 1,
  "kind": "daily",
  "date": "<TODAY>",
  "generatedAt": "<output of TZ=Europe/Berlin date -Iseconds>",
  "snapshotAt": "<SNAPSHOT_AT: generatedAt of snapshots/latest.json, verbatim>",
  "summary": "One or two sentences: the shape of the day.",
  "items": [
    {
      "id": "etendue-ci-red",
      "repo": "etendue",
      "title": "Fix etendue's CI: clippy fails on the new let-else lint",
      "why": "…",
      "category": "fix",
      "effort": "S",
      "value": { "score": 61.0, "adoption": 2, "ecosystem": 3, "professional": 4, "learning": 0 },
      "evidence": [{ "label": "Failing run", "url": "https://github.com/…" }],
      "actions": [{ "type": "open", "label": "Open the run", "url": "https://github.com/…" }]
    }
  ],
  "alsoNoticed": [{ "repo": "radsym", "note": "…" }]
}
```

`category` is one of: fix, review, release, docs, feature, research, outreach, maintenance, ecosystem. `repo` is the short name for the owner's repos.

## Check and publish

1. `cd $NAV && bun tools/validate.ts $DATA briefs/daily/$TODAY.json`. Fix every problem it reports and run it again until it passes. Never commit an invalid brief.
2. Append one line under `## Log` in `$DATA/memory/agent-notes.md`: the date, the item ids, and anything the next run should know. Only when a pattern is clear, add or update a line under `## Standing observations`. Keep the file under ~200 lines by summarising the oldest log entries.
3. Commit both files (and `feedback/events.jsonl` if you recorded anything) to the data repo's `main` with the message `brief: daily $TODAY`, then push. If the push is rejected because `main` moved, pull with rebase and push again. A rebase conflict in `feedback/events.jsonl` means the app appended too: keep both sides' lines.

Write nothing to any other repo. This routine only advises.
