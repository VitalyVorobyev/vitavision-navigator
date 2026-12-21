# vitavision-navigator

A private navigator over your GitHub repos, plus Claude agents that run on a schedule and tell you what is worth doing next.

- **Navigator**: health cards for every tracked repo, a dependency map of your own packages, and a living roadmap per repo.
- **Today**: every morning, the 3–5 things that would add the most value, ranked against your own goals. Each one comes with one-tap actions.
- **Weekly**: on Mondays, gaps, ideas and cross-repo synergies for each core repo.
- **Do it** (planned, not built yet): approve a suggestion and an agent opens a PR for it. Today, delegate actions carry ready instructions that a Claude session runs by hand.

It is a phone-first PWA served by a Cloudflare Worker behind Cloudflare Access. A GitHub Actions workflow in the data repo collects repo health daily, and the agents are Claude Code cloud routines. Everything runs on free tiers plus your Claude subscription.

```
 Data repo Action (daily) ─► collector ─► snapshots/latest.json
 Routine "daily" / "weekly" ─► briefs/*.json, roadmaps/*.md ─► push notification
 PWA ─► Worker /api (Access) ─► GitHub REST: read data, record feedback; issues open as prefilled GitHub forms
 Planned: "Do it" ─► queue/tasks/<id>.json ─► routine "executor" ─► PR
```

The code is public. Your data (config, snapshots, briefs, feedback) lives in a separate **private** repo; its layout is described in [docs/data-repo.md](docs/data-repo.md).

## Layout

| Path | What |
|---|---|
| `apps/web` | React 19 + Vite PWA on [`@vitavision/ui`](https://github.com/VitalyVorobyev/lab-ui) |
| `apps/worker` | Hono Worker: static assets and `/api` |
| `packages/collector` | Builds the snapshot: repo health, registries, the ecosystem graph. Runs in the data repo's Action |
| `packages/schema` | Zod schemas for every data-repo document; `json/` holds the generated JSON Schema the agents read |
| `agents/` | The routines' prompts, under version control |
| `tools/` | `seed-config.ts` (first `repos.yaml` from your activity), `validate.ts` (agents run it before every commit) and `feedback.ts` (sessions and routines record feedback) |
| `config.example/` | Starting points for `repos.yaml`, `goals.md` and the data repo's `collect.yml` workflow |

## Develop

```bash
bun install
bun run dev:data      # serves /api/data from ../vitavision-navigator-data on :8787 (no token needed)
bun run dev           # vite on :5173, proxies /api to :8787
bun run check         # lint, format, typecheck, test, build
```

To run the real Worker against GitHub instead of `dev:data`: copy `apps/worker/.dev.vars.example` to `.dev.vars`, add a token, and run `bun run dev:worker`.

Setup and deployment: [docs/setup.md](docs/setup.md).

## License

MIT or Apache-2.0, at your option.
