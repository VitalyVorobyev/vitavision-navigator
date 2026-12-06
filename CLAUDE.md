# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A private, phone-first PWA for navigating the owner's GitHub repos, plus Claude Code cloud routines that write a daily "Today" brief and a weekly ideas/gaps report. This repo holds only code. All data (config, snapshots, briefs, feedback, queue) lives in a separate **private data repo** (`vitavision-navigator-data`, usually checked out next to this one at `../vitavision-navigator-data`). Its layout is in `docs/data-repo.md`. Setup, deployment and the routine IDs are in `docs/setup.md`.

## Commands

Bun workspace (`bun@1.4.2`; `apps/*`, `packages/*`).

```bash
bun install
bun run check          # what CI runs: lint → format:check → typecheck → test → build
bun run lint           # oxlint, --max-warnings 0
bun run format         # oxfmt (writes); format:check to verify. Markdown is not formatted
bun run typecheck      # every workspace's tsc, plus tools/
bun run test           # every workspace's tests

bun run dev:data       # serves /api/data from ../vitavision-navigator-data on :8787, no token
bun run dev            # vite on :5173, proxies /api to :8787 (override with NAVIGATOR_WORKER)
bun run dev:worker     # real Worker via wrangler dev; needs apps/worker/.dev.vars (see .dev.vars.example)
```

Tests use two runners:

- `packages/schema`, `packages/collector`, `apps/worker`: `bun test`. Single file: `cd packages/collector && bun test test/versions.test.ts`; filter by name with `-t "<pattern>"`.
- `apps/web`: Vitest with happy-dom. Single file: `cd apps/web && bunx vitest run src/lib/graph.test.ts`.

Other tools:

```bash
bun run --cwd packages/schema gen                         # regenerate packages/schema/json/*.schema.json
bun tools/validate.ts ../vitavision-navigator-data [file…] # validate data-repo documents
GITHUB_TOKEN=$(gh auth token) bun packages/collector/src/cli.ts --data ../vitavision-navigator-data
bun tools/seed-config.ts <login> --out <path>/config/repos.yaml
cd apps/worker && bun run deploy                          # builds apps/web, then wrangler deploy
```

## Architecture

```
data repo Action (collect.yml, daily) ─► packages/collector ─► snapshots/latest.json
Claude routines (agents/daily.md, agents/weekly.md) ─► briefs/*.json, roadmaps/*.md
PWA (apps/web) ─► Worker /api (Cloudflare Access) ─► GitHub REST on the data repo
Worker cron ─► re-dispatch collect.yml if the snapshot is stale; Web Push when a new brief lands
```

**`packages/schema` is the contract.** Zod schemas for every data-repo document, imported by the Worker, the web app, the collector and `tools/validate.ts`. `src/paths.ts` is the single definition of where each document lives, and `schemaForPath` maps a path to its schema. `json/` holds JSON Schema generated from the Zod schemas for the agents to read. It is committed and nothing checks it is current, so run `gen` after changing a schema. The agents write documents against it, and `tools/validate.ts` (run by the agents before every commit) checks them against the Zod source.

**`apps/worker`** (Hono on Cloudflare Workers) serves the built web app as static assets and owns `/api/*` (`run_worker_first`). Every API route goes through `requireAccess` (`src/access.ts`), which verifies the Cloudflare Access JWT. Without `ACCESS_TEAM_DOMAIN`/`ACCESS_AUD` it answers 401. `DEV_SKIP_ACCESS=1` bypasses it locally only. All data I/O goes through `src/github.ts` (GitHub Contents API with one fine-grained token):
- Reads (`src/data.ts`) are restricted to the data repo's top-level folders in `READABLE` and are edge-cached for 30 s. Writers must delete the cache key (`dataCacheKey`) after writing so the next read is fresh.
- Writes are commits. Files with several writers (feedback log, queue) use `updateFile`, which reads, modifies and writes, retrying on a 409/422 conflict.
- The Worker never writes snapshots. Refresh and the cron only dispatch the data repo's `collect.yml` workflow.
- The cron in `wrangler.jsonc` (`*/15 4-9 * * *` UTC) runs `src/cron.ts`: snapshot freshness (`collect.ts`) and push notifications (`notify.ts`, with state in the `PUSH` KV namespace).

**`apps/web`**: React 19 + Vite + Tailwind 4 on `@vitavision/ui`, React Router, TanStack Query. `src/lib/api.ts` is the API client. Expired Access sessions show up as redirects, so fetch uses `redirect: "manual"` and turns them into `SignedOutError`. `useDataFile` returns `null` for a 404, because a missing document is normal (no brief yet). The service worker (`src/sw/sw.ts`) has its own tsconfig and is built by a custom plugin in `vite.config.ts` after the main build, with the precache list and content hash injected (`__PRECACHE__`, `__VERSION__`). It only runs in production builds.

**`packages/collector`** builds the `Snapshot`: per-repo health (CI, PRs/issues, releases), registry lookups (crates.io, npm, PyPI), the ecosystem graph of the owner's own packages with stale pins, and attention scores. It runs in the data repo's GitHub Action (`config.example/collect.yml`), not here. The CLI validates before writing; committing is the caller's job.

**`agents/`** holds the routines' real prompts, under version control. The saved routine prompts only point at these files. `rubric.md` defines value scoring (weighted by the data repo's `config/goals.md`), evidence standards and how feedback steers suggestions; `daily.md` and `weekly.md` read it first. If you change a schema the agents write, update the matching agent prompt's example JSON as well.

## Conventions

- TypeScript with `allowImportingTsExtensions`: relative imports use the `.ts`/`.tsx` extension. Shared configs come from `@vitavision/config-ts`, `@vitavision/config-oxlint` and `@vitavision/config-vitest`.
- oxfmt print width is 140. oxlint reports unused disable directives as errors.
- Dependencies are pinned to exact versions.
- Times: the owner's timezone is `Europe/Berlin` (`TIMEZONE` var, `ReposConfig.timezone`), and dated paths use local dates. Date helpers (`localDate`, `isoWeek`) are in `packages/schema/src/time.ts`.
