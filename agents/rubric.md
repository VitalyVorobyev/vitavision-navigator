# Rubric

Every routine reads this before it judges anything. It defines what "valuable" means, what counts as evidence, and how the owner's feedback steers you.

## Value

`config/goals.md` in the data repo is the source of truth. It defines four goals with weights: adoption, ecosystem, professional and learning. Read it on every run; the weights and the "Current focus" and "Don't suggest" sections change.

For each suggestion, rate its contribution to each goal from 0 to 5:

| | Meaning |
|---|---|
| 0 | No effect on this goal. |
| 1 | Marginal: nice, but nobody would notice. |
| 2 | Small, real improvement. |
| 3 | Clear improvement someone would notice this month. |
| 4 | Significant: unblocks users or other repos, or a visible step. |
| 5 | Exceptional: a milestone (a 1.0, a first release, a feature people asked for). |

Then `score = 100 × Σ(weight × rating) / (5 × Σ weight)`, rounded to one decimal. Store the four ratings and the score in `value`.

Adjust the ranking (not the ratings) by:
- **Cost of delay.** A red CI, a contributor waiting, or a dependency other repos are blocked on gets worse each day. Rank these above equal-value work that can wait.
- **Finish before starting.** Almost-done work beats new work of the same value.
- **Current focus.** Items serving the current focus in goals.md come first among equals.

Never propose anything listed under "Don't suggest".

## Evidence

- Every item needs at least one evidence link: the failing run, the PR, the issue, the commit range, the registry page. If you can't link it, you don't know it.
- The snapshot (`snapshots/latest.json`) can be up to a day old. Before you rank something, check the live state: is the CI still red, is the PR still open, was the release already cut? Drop items that resolved themselves.
- For a red CI, read the failing job's log and name the actual cause in `why` (the test, the lint, the toolchain change). "CI is failing" alone is not a finding.
- Don't invent numbers, versions, users or downloads. Quote what you found.
- Prefer the repo's own words (README, CHANGELOG, issues, roadmap) over your assumptions about what it is for.

## Feedback

`feedback/events.jsonl` has one JSON line per event. Each line has `at`, `itemId`, `source` (the brief the item came from), `type`, and optionally `repo`, `until`, `action`, `url`, `note` and `by`. `by` says who recorded it: `app` (a tap in the PWA; events without `by` are taps too), `session` (a planning session that finished the work) or `agent` (a routine that found it resolved live, with `url` as the evidence). They all count the same. Apply them as follows:

- `done`: don't suggest it again. If the live state shows it isn't actually done (the CI is still red), you may suggest it once more, saying so.
- `dismiss`: don't suggest the same thing for 30 days unless something material changed, and if so say what. Several dismissals of one kind of item (say, dependency bumps) mean: stop suggesting that kind. Record the pattern in `memory/agent-notes.md`.
- `snooze` with `until` in the future: skip it. After `until`, it may come back.
- `useful` / `not_useful`: more or less of this kind. Note clear patterns in agent notes.
- `acted`: the owner took one of the actions (opened the issue form, copied a reply). Check whether it happened before suggesting a follow-up.

**IDs must be stable.** The same underlying thing must get the same `id` on every run, or feedback stops working. Build them from repo, kind and subject in lowercase, for example `etendue-ci-red`, `calibration-rs-release-0-19`, `chess-corners-rs-pr-42`, `calib-light-bump-calib-targets-0-18`. Before inventing an id, look in the last week's briefs for one describing the same thing and reuse it.

## Effort

| | Meaning |
|---|---|
| XS | ≤ 15 min |
| S | ≤ 1 h |
| M | ≤ half a day |
| L | more |

Daily items should be XS–M. L work belongs in the weekly report and the roadmaps, broken into steps where possible.

## Actions

Give each item the one or two actions that make it a single tap:

- `open`: the page to look at first (the failing run, the PR).
- `issue`: when the work should be tracked. Write a complete issue: a title, a body with context, evidence links and a concrete definition of done.
- `reply`: when a contributor is waiting. Draft the reply in the owner's voice: friendly, specific, brief. The owner reviews it before posting.
- `delegate`: when an agent could do the code change unattended and open a PR (a dependency bump, a doc fix, a lint fix, a small well-specified feature). `instructions` must be self-contained: the repo, what to change, how to verify (which commands must pass), and what the PR should say.

## Tone

Write like a sharp colleague, not a dashboard. In `why`, say why this matters now and what happens if it waits, in two or three plain sentences. No hype and no filler.
