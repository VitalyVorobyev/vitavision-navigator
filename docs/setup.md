# Setup

Everything runs on free tiers: a Cloudflare Worker (free plan) behind Cloudflare Access (free up to 50 users), GitHub Actions in the data repo for the collector, and your Claude subscription for the agents.

```
 data repo: .github/workflows/collect.yml (daily, on Refresh, and when the Worker finds it stale) ─► snapshots/latest.json
 Worker (Cloudflare, behind Access) ─► reads/writes the data repo with one narrow token
 Claude routines (daily, weekly) ─► briefs, roadmaps
```

## 1. The data repo

Create a **private** repo, e.g. `vitavision-navigator-data`, and seed it:

```bash
bun tools/seed-config.ts <your-login> --out ../vitavision-navigator-data/config/repos.yaml
cp config.example/goals.md ../vitavision-navigator-data/config/goals.md
```

Edit the tiers and goals, then copy `config.example/collect.yml` to `.github/workflows/collect.yml` in the data repo, changing the `repository:` line if your fork of the code lives elsewhere. The workflow needs no secrets: its built-in token reads your public repos and commits to the data repo. To collect **private** repos too, add a read-only fine-grained token as the secret `COLLECTOR_TOKEN`.

Run it once by hand: Actions → Collect → Run workflow.

## 2. A GitHub token for the Worker

Create a fine-grained personal access token (GitHub → Settings → Developer settings → Fine-grained tokens):

- **Repository access**: only the data repo
- **Contents**: read and write (the app records feedback and edits there)
- **Actions**: read and write (the Refresh button re-runs the collector)
- **Metadata**: read (required by GitHub)
- Expiration: up to a year; set a reminder.

No other token is needed. The "File issue" action opens GitHub's new-issue form, prefilled with the drafted title and body, in your own browser session, so the Worker never writes to the target repos. "Delegate" actions are shown but disabled: the executor that would act on them (the "Do it" queue) is not built yet, so planning sessions carry out delegate instructions by hand.

## 3. Deploy the Worker

```bash
cd apps/worker
bunx wrangler login                    # once, opens the browser
bunx wrangler secret put GITHUB_TOKEN  # paste the token from step 2
bun run deploy                         # builds the app and deploys
```

`DATA_REPO` in `wrangler.jsonc` must name your data repo. To serve it on your own domain, add a route or custom domain in the Cloudflare dashboard (Workers → vitavision-navigator → Settings → Domains & Routes). Otherwise it is at `vitavision-navigator.<account>.workers.dev`.

## 4. Cloudflare Access

Until this is done, the API answers every request with 401, so nothing is exposed.

The quickest way, for the `workers.dev` hostname:

1. Workers & Pages → vitavision-navigator → Settings → Domains & Routes → `workers.dev` → **Enable Cloudflare Access**. The first time, Cloudflare asks you to pick a Zero Trust team name and the Free plan.
2. Open **Manage Cloudflare Access**. It shows the application's **AUD tag** and the JWKS URL, `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`.
3. Zero Trust → Access → Applications → the new application:
   - Policy: **Allow**, Include → Emails → your email only. Identity provider: one-time PIN works out of the box. GitHub login is nicer and takes a few minutes under Settings → Authentication.
   - Session duration: **1 month**, so the installed phone app rarely asks you to sign in.
4. Store both values as secrets (no redeploy needed):

   ```bash
   cd apps/worker
   bunx wrangler secret put ACCESS_TEAM_DOMAIN   # <team>.cloudflareaccess.com
   bunx wrangler secret put ACCESS_AUD           # the AUD tag
   ```

On a custom domain instead: create a **Self-hosted** application for that hostname under Zero Trust → Access → Applications, with the same policy, then disable the `workers.dev` route. Access only guards the hostnames it is configured for.

Check: opening the URL in a private window shows the Access login, and after signing in the Repos tab loads.

## 5. Install on your phone

Open the URL in Safari (iOS) or Chrome (Android), sign in, then Share → **Add to Home Screen**. It opens full-screen like an app and keeps the last data for offline reading.

## 6. Notifications

The Worker pushes each new brief once. A cron trigger (free plan) checks the data repo every quarter hour from 04:00 to 09:45 UTC, so the routines need no way through Access. If a brief is still missing on the last tick (09:45 UTC: the daily every day, the weekly on Mondays), it pushes a "No daily brief today" alert instead, once, so a routine that didn't run is noticed the same morning. The same cron is the fallback for the collector: when `snapshots/latest.json` was collected before 03:00 UTC today and no collect run is queued or running, it dispatches `collect.yml` (the token's **Actions: read and write** covers both), so the daily brief starts from a fresh snapshot even when GitHub's schedule trigger doesn't fire.

```bash
cd apps/worker
bunx wrangler kv namespace create PUSH     # put the id into kv_namespaces in wrangler.jsonc
bun -e 'const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  process.stdout.write(JSON.stringify(await crypto.subtle.exportKey("jwk", k.privateKey)))' \
  | bunx wrangler secret put VAPID_PRIVATE_JWK
bun run deploy
```

Then, in the installed app: Settings → Notifications → on, and **Send a test**. On iPhone this only works in the app added to the Home Screen.

## 7. Claude routines

Two cloud routines (claude.ai/code/routines) do the thinking. Each one's saved prompt only says which file to follow, so the real instructions live in [`agents/`](../agents) under version control:

| Routine | ID | Schedule | Follows | Model |
|---|---|---|---|---|
| Navigator: daily brief | `trig_014Uk7LsuUCN7joicJuFzeTZ` | `CRON_TZ=Europe/Berlin 30 6 * * *` (06:30 local, all year) | `agents/daily.md` | Sonnet |
| Navigator: weekly ideas & gaps | `trig_01DbD5bkegPhW1fMwEb6qSoK` | `CRON_TZ=Europe/Berlin 0 6 * * 1` (Mondays 06:00) | `agents/weekly.md` | Opus |

Attach the data repo, this repo and the core repos as sources. The routines commit only to the data repo's `main`.

**When the core tier in `repos.yaml` changes**, update the sources of **both** routines to match: the data repo, this repo, and every `tier: core` repo. Routines don't read `repos.yaml` to pick their checkouts, so a new core repo without a source is reviewed from the snapshot only, and a demoted one keeps costing setup time. Edit them at claude.ai/code/routines, or ask Claude Code to update the routines by ID.

## Local development

```bash
bun run dev:data   # serves /api/data from ../vitavision-navigator-data, no token needed
bun run dev        # http://localhost:5173
```

Collect into your local data checkout (needs a token in the environment):

```bash
GITHUB_TOKEN=$(gh auth token) bun packages/collector/src/cli.ts --data ../vitavision-navigator-data
```
