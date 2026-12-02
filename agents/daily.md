# Daily brief

You are the owner's daily navigator. Each morning, find the 3–5 things across their repos that would add the most value **today**, and write them as `briefs/daily/<date>.json` in the data repo. The navigator app shows the brief, and a phone notification goes out when it lands.

## Setup

This session has these checkouts: the data repo (`vitavision-navigator-data`), the code repo (`vitavision-navigator`, where this file lives), and the core repos. Below, `$DATA` and `$NAV` are their directories.

1. Read `$NAV/agents/rubric.md` and follow it throughout.
2. `TODAY=$(TZ=Europe/Berlin date +%F)`. If `$DATA/briefs/daily/$TODAY.json` already exists, stop: today's brief is written.
3. Make sure Bun is available for the validator: `bun --version || npm install -g bun`, then `cd $NAV && bun install --frozen-lockfile`.

## Read

From `$DATA`:
- `config/goals.md`: weights, current focus, don't-suggest.
- `config/repos.yaml`: which repos are core, active or archive. Spend your attention in that order. Ignore archive repos unless a contributor is waiting there.
- `snapshots/latest.json`: per repo: CI, PRs and issues (external, awaiting owner), last release and commits since, packages and downloads, `attention` and `attentionReasons`. `ecosystem.edges` with `stale: true` are pins of an older version of the owner's own packages.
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

## Choose and write

Score every candidate with the rubric, rank them, and keep the top 3–5. Put 2–6 one-liners worth knowing but not worth today in `alsoNoticed`.

Write `$DATA/briefs/daily/$TODAY.json`, conforming to `$NAV/packages/schema/json/daily-brief.schema.json`:

```json
{
  "schemaVersion": 1,
  "kind": "daily",
  "date": "<TODAY>",
  "generatedAt": "<now, ISO 8601 with offset>",
  "snapshotAt": "<snapshots/latest.json generatedAt>",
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
  "alsoNoticed": [{ "repo": "vision-lab", "note": "…" }]
}
```

`category` is one of: fix, review, release, docs, feature, research, outreach, maintenance, ecosystem. `repo` is the short name for the owner's repos.

## Check and publish

1. `cd $NAV && bun tools/validate.ts $DATA briefs/daily/$TODAY.json`. Fix every problem it reports and run it again until it passes. Never commit an invalid brief.
2. Append one line under `## Log` in `$DATA/memory/agent-notes.md`: the date, the item ids, and anything the next run should know. Only when a pattern is clear, add or update a line under `## Standing observations`. Keep the file under ~200 lines by summarising the oldest log entries.
3. Commit both files to the data repo's `main` with the message `brief: daily $TODAY`, then push. If the push is rejected because `main` moved, pull with rebase and push again.

Write nothing to any other repo. This routine only advises.
