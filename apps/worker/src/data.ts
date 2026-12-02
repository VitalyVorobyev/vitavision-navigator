import { Hono } from "hono";
import { parse as parseYaml } from "yaml";

import type { AppEnv } from "./env.ts";
import { GitHub } from "./github.ts";

/** Top-level folders of the data repo the app may read. */
const READABLE = /^(config|snapshots|briefs|roadmaps|feedback|queue|memory)\//;
/** Short: data changes a few times a day, and a fresh read after a write matters more than saved calls. */
const CACHE_SECONDS = 30;

export const dataRoutes = new Hono<AppEnv>();

/** The edge-cache key of a data-repo file; writers delete it so the next read is fresh. */
export const dataCacheKey = (repo: string, path: string) => new Request(`https://navigator.cache/${repo}/${path}`);

/** Lists a data-repo folder: `GET /api/data/briefs/daily/` → `{ entries: [...] }`. */
dataRoutes.get("/list/*", async (c) => {
  const path = c.req.path.replace(/^\/api\/data\/list\//, "").replace(/\/$/, "");
  if (!READABLE.test(`${path}/`)) return c.json({ error: "not readable" }, 403);
  const gh = new GitHub(c.env.GITHUB_TOKEN);
  const entries = await gh.listDir(c.env.DATA_REPO, path, c.env.DATA_BRANCH);
  return c.json({ entries: entries.filter((e) => !e.name.startsWith(".")) });
});

/** Reads a data-repo file. JSON and YAML come back as JSON; Markdown and JSONL as text. */
dataRoutes.get("/file/*", async (c) => {
  const path = c.req.path.replace(/^\/api\/data\/file\//, "");
  if (!READABLE.test(path) || path.includes("..")) return c.json({ error: "not readable" }, 403);

  const cache = caches.default;
  const key = dataCacheKey(c.env.DATA_REPO, path);
  const hit = await cache.match(key);
  if (hit) return hit;

  const gh = new GitHub(c.env.GITHUB_TOKEN);
  const file = await gh.getFile(c.env.DATA_REPO, path, c.env.DATA_BRANCH);
  if (!file) return c.json({ error: "not found" }, 404);

  const headers = { "cache-control": `private, max-age=${CACHE_SECONDS}`, etag: `"${file.sha}"` };
  let res: Response;
  if (path.endsWith(".json")) res = new Response(file.text, { headers: { ...headers, "content-type": "application/json" } });
  else if (path.endsWith(".yaml")) res = Response.json(parseYaml(file.text), { headers });
  else res = new Response(file.text, { headers: { ...headers, "content-type": "text/plain; charset=utf-8" } });

  c.executionCtx.waitUntil(cache.put(key, res.clone()));
  return res;
});
