/** HTTP plumbing for the collector: a GitHub REST client and a concurrency limiter. */

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** A generic client name: registries ask automated clients to identify themselves. */
export const USER_AGENT = "repo-navigator-collector/0.1";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    message: string,
  ) {
    super(message);
  }
}

/** Runs at most `n` tasks at once. */
export function limiter(n: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= n) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await task();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

export class GitHubClient {
  /** Requests made, for the run summary. */
  calls = 0;
  private readonly run = limiter(4);

  constructor(
    private readonly token: string,
    private readonly fetcher: Fetch = fetch,
  ) {}

  /** GET a REST path; null on 404 (and on 409 "empty repository"). */
  async get<T>(path: string, accept = "application/vnd.github+json"): Promise<T | null> {
    const res = await this.raw(path, accept);
    if (!res) return null;
    return (await res.json()) as T;
  }

  async text(path: string): Promise<string | null> {
    const res = await this.raw(path, "application/vnd.github.raw+json");
    return res ? res.text() : null;
  }

  private raw(path: string, accept: string): Promise<Response | null> {
    return this.run(async () => {
      this.calls++;
      const url = `https://api.github.com${path}`;
      const res = await this.fetcher(url, {
        headers: {
          accept,
          "user-agent": USER_AGENT,
          "x-github-api-version": "2022-11-28",
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        },
      });
      if (res.status === 404 || res.status === 409) return null;
      if (!res.ok) throw new HttpError(res.status, url, `GitHub ${res.status} ${path}: ${(await res.text()).slice(0, 200)}`);
      return res;
    });
  }
}
