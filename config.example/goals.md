# Goals

Every agent run reads this file. It decides what "most valuable" means. Edit it whenever your priorities shift.

## Weights

A suggestion's value score is the weighted sum of its 0–5 contribution to each goal, scaled to 0–100.

| Goal | Weight | What it means |
|---|---|---|
| ecosystem | 30 | The vitavision stack fits together: shared APIs and conventions across the crates, bindings (Python, WASM, C++), demos on vitavision.dev, consistent docs and cross-links. Work that one repo's users feel in another. |
| adoption | 25 | People find, trust and use the work: releases that actually ship, crates.io/npm/PyPI downloads, stars, dependents, a README that sells, docs and examples, being visible in the CV and Rust communities. |
| professional | 25 | Industrial-grade quality that supports consulting, a job or a product: robustness, accuracy that is measured and documented, benchmarks, showcase demos. |
| learning | 20 | New algorithms and ideas worth exploring, even when they won't ship soon. |

## Principles

- Be pragmatic: a blend, not a single goal. A task that serves two goals beats one that maxes out one.
- Finish before starting: almost-done work (an unreleased version, a stale PR, a red CI) usually beats new work.
- Contributors first: an external issue or PR waiting on me costs goodwill every day it waits.
- Compounding over one-off: prefer changes that make every later change cheaper (CI, shared crates, templates).
- Respect my time: daily items should fit in 15 min – 2 h; bigger things go to the weekly report and the roadmaps.

## Current focus

<!-- Optional. What matters most for the next few weeks, e.g. "ship calibration-rs 1.0" or "vitavision.dev demos". -->

## Don't suggest

<!-- Optional. Things the agents should stop proposing. -->
