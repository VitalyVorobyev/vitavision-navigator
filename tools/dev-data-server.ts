/**
 * Serves the Worker's read API (`/api/data/file/*`, `/api/data/list/*`) from a local checkout of the
 * data repo, so the app runs without a GitHub token or `wrangler dev`.
 *
 *   bun tools/dev-data-server.ts ../vitavision-navigator-data [--port 8787]
 *   bun run dev   # vite proxies /api to :8787
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { parseArgs } from "node:util";

import { parse as parseYaml } from "yaml";

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: { port: { type: "string", default: "8787" } },
  allowPositionals: true,
});
const dir = positionals[0];
if (!dir) throw new Error("usage: bun tools/dev-data-server.ts <data-repo-dir> [--port N]");
const root = resolve(dir);

function local(path: string): string | null {
  const full = normalize(join(root, decodeURIComponent(path)));
  return full.startsWith(root) && existsSync(full) ? full : null;
}

Bun.serve({
  port: Number(values.port),
  fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname === "/api/health") return Response.json({ ok: true });
    if (pathname === "/api/me") return Response.json({ subject: "dev@localhost", kind: "user" });

    const list = pathname.match(/^\/api\/data\/list\/(.+?)\/?$/);
    if (list?.[1]) {
      const full = local(list[1]);
      if (!full || !statSync(full).isDirectory()) return Response.json({ entries: [] });
      const entries = readdirSync(full)
        .filter((name) => !name.startsWith("."))
        .map((name) => ({ name, path: `${list[1]}/${name}`, type: statSync(join(full, name)).isDirectory() ? "dir" : "file" }));
      return Response.json({ entries });
    }

    const file = pathname.match(/^\/api\/data\/file\/(.+)$/);
    if (file?.[1]) {
      const full = local(file[1]);
      if (!full || statSync(full).isDirectory()) return Response.json({ error: "not found" }, { status: 404 });
      const text = readFileSync(full, "utf8");
      if (full.endsWith(".yaml")) return Response.json(parseYaml(text));
      if (full.endsWith(".json")) return new Response(text, { headers: { "content-type": "application/json" } });
      return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    return Response.json({ error: "not implemented in the dev data server" }, { status: 501 });
  },
});
console.log(`serving ${root} on http://127.0.0.1:${values.port}/api`);
