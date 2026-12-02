/** Latest version and download counts from crates.io, npm and PyPI. */
import type { PackageSnapshot, Registry } from "@navigator/schema";

import { type Fetch, USER_AGENT, limiter } from "./http.ts";

export type Lookup = (registry: Registry, name: string) => Promise<PackageSnapshot | null>;

async function json<T>(fetcher: Fetch, url: string): Promise<T | null> {
  const res = await fetcher(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

/**
 * A lookup over the three registries. crates.io asks crawlers for at most one request per second,
 * so its calls go one at a time with a pause; npm and PyPI take a few in parallel.
 */
export function registryLookup(fetcher: Fetch = fetch, cratesDelayMs = 1000): Lookup {
  const crates = limiter(1);
  const others = limiter(4);

  return async (registry, name) => {
    if (registry === "crates") {
      return crates(async () => {
        const body = await json<{
          crate: { max_stable_version: string | null; max_version: string; downloads: number; recent_downloads: number | null };
        }>(fetcher, `https://crates.io/api/v1/crates/${encodeURIComponent(name)}`);
        await Bun.sleep(cratesDelayMs);
        if (!body) return null;
        const c = body.crate;
        return {
          registry,
          name,
          version: c.max_stable_version ?? c.max_version,
          downloadsTotal: c.downloads,
          ...(c.recent_downloads === null ? {} : { downloadsRecent: c.recent_downloads }),
          url: `https://crates.io/crates/${name}`,
        };
      });
    }

    if (registry === "npm") {
      return others(async () => {
        const latest = await json<{ version: string }>(fetcher, `https://registry.npmjs.org/${name.replace("/", "%2F")}/latest`);
        if (!latest) return null;
        const downloads = await json<{ downloads: number }>(fetcher, `https://api.npmjs.org/downloads/point/last-month/${name}`).catch(
          () => null,
        );
        return {
          registry,
          name,
          version: latest.version,
          ...(downloads ? { downloadsRecent: downloads.downloads } : {}),
          url: `https://www.npmjs.com/package/${name}`,
        };
      });
    }

    return others(async () => {
      const info = await json<{ info: { version: string } }>(fetcher, `https://pypi.org/pypi/${name}/json`);
      if (!info) return null;
      const stats = await json<{ data: { last_month: number } }>(fetcher, `https://pypistats.org/api/packages/${name}/recent`).catch(
        () => null,
      );
      return {
        registry,
        name,
        version: info.info.version,
        ...(stats ? { downloadsRecent: stats.data.last_month } : {}),
        url: `https://pypi.org/project/${name}/`,
      };
    });
  };
}
