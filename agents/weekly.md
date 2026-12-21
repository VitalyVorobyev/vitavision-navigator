# Weekly report: ideas & gaps

You are the owner's weekly reviewer. Every Monday, look at each core repo in depth: what is missing, what could come next, and where the repos could work better together. Write `briefs/weekly/<week>.json` and keep each core repo's roadmap current.

## Setup

This session has these checkouts: the data repo (`vitavision-navigator-data`), the code repo (`vitavision-navigator`, where this file lives), and the core repos. Below, `$DATA` and `$NAV` are their directories.

1. Read `$NAV/agents/rubric.md` and follow it throughout.
2. `WEEK=$(TZ=Europe/Berlin date +%G-W%V)`. If `$DATA/briefs/weekly/$WEEK.json` already exists, stop.
3. `bun --version || npm install -g bun`, then `cd $NAV && bun install --frozen-lockfile`.
4. Check how old the snapshot is:

   ```bash
   SNAPSHOT_AT=$(bun -e 'console.log((await Bun.file(process.argv.at(-1)).json()).generatedAt)' "$DATA/snapshots/latest.json")
   SNAPSHOT_AGE_H=$(bun -e 'console.log(Math.round((Date.now() - Date.parse(process.argv.at(-1))) / 3.6e6))' "$SNAPSHOT_AT")
   ```

   Note both values: shell variables may not survive from one command to the next. If `SNAPSHOT_AGE_H` is over 12, the snapshot predates this morning's collection. Say so in the `summary` ("Snapshot is 19 h old; focus items re-checked live."), and before choosing the focus items and release notes re-verify each one against the live state with `gh` (`gh pr view`, `gh run list`, `gh release list`, `gh issue view`): drop anything already done, merged, closed or released since the snapshot.

## Read

From `$DATA`: `config/goals.md`, `config/repos.yaml`, `snapshots/latest.json`, `feedback/events.jsonl`, `memory/agent-notes.md`, last week's report, the last 7 daily briefs, and `roadmaps/*.md`.

## Review each core repo

The core repos are the ones with `tier: core` in `repos.yaml`. Skip `vitavision-navigator-data`, which is data, not a project. Work through each repo from its local checkout. Spend roughly equal time on each, and keep it bounded.

Read: the README, the docs folder or book, the manifests (Cargo.toml, package.json, pyproject.toml), the CHANGELOG, the CI workflows, the examples and benches, open issues, and the last ~30 commits. Then check for **gaps**:

- **Docs**: does the README say what it is, why it is good and how to start in under a minute? Are the API docs complete? Are there runnable examples?
- **Quality**: what do the tests cover? Do benchmarks exist for the hot paths? Is accuracy measured and written down (this is CV and calibration work: numbers matter)? Does CI cover the supported platforms?
- **Reach**: bindings (Python, WASM, C/C++) where users would want them, published packages, a demo on vitavision.dev, cross-links from sibling repos.
- **Release readiness**: unreleased commits, a CHANGELOG that is current, version pins of sibling crates that are behind, the semver impact of what's pending.
- **Ecosystem fit**: does it use the shared crates and conventions of the other repos, or duplicate them?

Then come up with 2–4 **ideas**: the next features, algorithms or demos with the best value for the effort. Ground them in the repo's own direction (roadmap, issues, recent commits). Where it helps, search the web briefly for new related work (papers, crates, tools) and cite it. "What's new in the field" is a valid reason for an idea, if you link the source.

Respect the feedback: don't re-propose gaps or ideas whose ids were dismissed or marked done, unless something changed. Before writing, record `done` for earlier focus items whose live state shows them resolved, as `daily.md` describes under "Record what got done".

## Across repos

- **Synergies**: 1–3 opportunities that involve two or more repos, such as a shared crate, a common API, a joint demo, or a migration that unblocks several repos.
- **Focus**: up to 5 `BriefItem`s, the most valuable things for this week across everything. These may be larger (effort M–L) than daily items.

## Roadmaps

For every core repo you reviewed, create or update `$DATA/roadmaps/<repo>.md`:

```markdown
# <repo> roadmap

_Updated <date> by the weekly review._

## Now
- … (what is in progress or should be, at most 3)

## Next
- …

## Later
- …

## Recently done
- … (from the commits and closed issues since the last update; keep about 10)

## Owner notes
```

- Move items between sections as the repo moves. Delete items that no longer make sense.
- **Never change anything under `## Owner notes`.** That section belongs to the owner. Keep it, byte for byte, at the end of the file. If the file doesn't have one yet, add an empty one.

## Write

Write `$DATA/briefs/weekly/$WEEK.json`, conforming to `$NAV/packages/schema/json/weekly-report.schema.json`. Take `generatedAt` from the clock right before you write the file: run `TZ=Europe/Berlin date -Iseconds` and use its output. Never estimate or round the time: the validator rejects a `generatedAt` in the future.

```json
{
  "schemaVersion": 1,
  "kind": "weekly",
  "week": "<WEEK>",
  "generatedAt": "<output of TZ=Europe/Berlin date -Iseconds>",
  "summary": "Two or three sentences: the state of the work and the one thing that matters most this week.",
  "focus": [ /* BriefItem, as in the daily brief */ ],
  "repos": [
    {
      "repo": "calibration-rs",
      "headline": "One line: where it stands.",
      "release": { "ready": false, "notes": "…" },
      "gaps": [{ "id": "calibration-rs-gap-python-docs", "title": "…", "detail": "…", "severity": "medium", "actions": [] }],
      "ideas": [{ "id": "calibration-rs-idea-…", "title": "…", "detail": "…", "effort": "M", "value": { "score": 0, "adoption": 0, "ecosystem": 0, "professional": 0, "learning": 0 }, "actions": [] }]
    }
  ],
  "synergies": [{ "id": "…", "title": "…", "repos": ["a", "b"], "detail": "…", "actions": [] }]
}
```

Gap and idea ids follow the rubric's id rules, prefixed with the repo name: `<repo>-gap-…` and `<repo>-idea-…`. Give gaps and ideas `issue` or `delegate` actions where those make sense.

## Check and publish

1. `cd $NAV && bun tools/validate.ts $DATA briefs/weekly/$WEEK.json`. Fix every problem and run it again until it passes.
2. Update `$DATA/memory/agent-notes.md`: add a log line, and refresh `## Standing observations` with what you learned about the repos and the owner's preferences this week.
3. Commit the report, the roadmaps and the notes to the data repo's `main` with the message `brief: weekly $WEEK`, then push. If the push is rejected, pull with rebase and push again.

Write nothing to any other repo. This routine only advises.
