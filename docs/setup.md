# Setup

Everything runs on free tiers: a Cloudflare Worker (free plan) behind Cloudflare Access (free up to 50 users), GitHub Actions in the data repo for the collector, and your Claude subscription for the agents.

```
 data repo: .github/workflows/collect.yml (daily, and on Refresh) ─► snapshots/latest.json
 Worker (Cloudflare, behind Access) ─► reads/writes the data repo with one narrow token
 Claude routines (phase 3) ─► briefs, roadmaps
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

The "create issue" action (phase 4) will add a second token with **Issues: write** only.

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

1. Cloudflare dashboard → Zero Trust → Access → Applications → **Add an application → Self-hosted**.
   - Domain: the Worker's hostname from step 3.
   - Policy: **Allow**, Include → Emails → your email. Identity provider: one-time PIN works out of the box. GitHub login is nicer and takes a few minutes to set up under Settings → Authentication.
   - Session duration: **1 month**, so the installed phone app rarely asks you to sign in.
2. Copy the application's **Application Audience (AUD) tag**, and your team domain (`<team>.cloudflareaccess.com`, under Settings → Custom Pages). Put them into `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` in `wrangler.jsonc` and deploy again.
3. Workers → vitavision-navigator → Settings → Domains & Routes: disable the `workers.dev` route if you use a custom domain. Access only guards the hostname it is configured for.

Check: opening the URL in a private window should show the Access login, and `curl -s https://<host>/api/health` should not return `{"ok":true}`.

## 5. Install on your phone

Open the URL in Safari (iOS) or Chrome (Android), sign in, then Share → **Add to Home Screen**. It opens full-screen like an app and keeps the last data for offline reading.

## 6. Claude routines and notifications (phase 3)

The daily and weekly routines, their prompts and Web Push keys are added in phase 3.

## Local development

```bash
bun run dev:data   # serves /api/data from ../vitavision-navigator-data, no token needed
bun run dev        # http://localhost:5173
```

Collect into your local data checkout (needs a token in the environment):

```bash
GITHUB_TOKEN=$(gh auth token) bun packages/collector/src/cli.ts --data ../vitavision-navigator-data
```
