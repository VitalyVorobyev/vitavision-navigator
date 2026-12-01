export interface Env {
  ASSETS: Fetcher;
  /** `owner/name` of the private data repo. */
  DATA_REPO: string;
  DATA_BRANCH: string;
  /** Fine-grained PAT: read on tracked repos, contents write on the data repo, issues write on tracked repos. */
  GITHUB_TOKEN: string;
  /** e.g. `vitaly.cloudflareaccess.com`. */
  ACCESS_TEAM_DOMAIN: string;
  /** The Access application's audience tag. */
  ACCESS_AUD: string;
  /** Local development only: skip the Access check. */
  DEV_SKIP_ACCESS?: string;
}

export interface Identity {
  /** The signed-in person's email, or the service token's client id for routines. */
  subject: string;
  kind: "user" | "service";
}

export type AppEnv = { Bindings: Env; Variables: { identity: Identity } };
