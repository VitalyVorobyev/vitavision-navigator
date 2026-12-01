# Setup

Five things only you can do, because they need your accounts. Each step says which phase needs it.

## 1. The data repo (phase 1)

Create a private repo, e.g. `vitavision-navigator-data`, and seed it:

```bash
bun tools/seed-config.ts <your-login> --out ../vitavision-navigator-data/config/repos.yaml
cp config.example/goals.md ../vitavision-navigator-data/config/goals.md
```

Then edit the tiers and goals. `DATA_REPO` in `apps/worker/wrangler.jsonc` must name this repo.

## 2. A GitHub token for the Worker (phase 1)

Create a fine-grained personal access token (Settings → Developer settings → Fine-grained tokens) with:

- **Repository access**: all repositories, or the tracked ones plus the data repo
- **Contents**: read and write. The Worker writes only to the data repo, but GitHub scopes this permission per token, not per repo.
- **Issues**: read and write (to create issues from suggestions)
- **Pull requests**, **Actions**, **Metadata**: read

Then:

```bash
cd apps/worker
bunx wrangler secret put GITHUB_TOKEN
```

For local development, put it in `apps/worker/.dev.vars` (see `.dev.vars.example`).

## 3. Cloudflare Access (phase 2, before the first deploy)

1. Deploy once: `bun run --cwd apps/worker deploy`.
2. Zero Trust → Access → Applications → **Add a self-hosted application**:
   - Hostname: your custom domain for the navigator, or the `*.workers.dev` hostname.
   - Policy: **Allow**, include your own email only. Use GitHub or one-time PIN as the identity provider.
   - Session duration: 1 month, so the installed phone app rarely asks you to log in.
3. Copy the application's **AUD tag** and your team domain (`<team>.cloudflareaccess.com`) into `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` in `wrangler.jsonc`, then deploy again.
4. Access → Service auth → **Create a service token** named `navigator-routines`. Add a policy to the application: **Service Auth**, include that token. The routines use the token to post notifications.

To check: `curl -I https://<your-host>/api/health` should redirect to the Access login.

## 4. Claude routines (phase 3)

Created with `/schedule` in Claude Code; this guide gains the exact prompts and settings in phase 3.

## 5. Web Push keys (phase 3)

Generated with a script in phase 3.
