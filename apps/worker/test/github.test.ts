import { describe, expect, test } from "bun:test";

import { GitHub } from "../src/github.ts";

const encode = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

/** A fake GitHub contents API over an in-memory file map, with an optional injected conflict. */
function fakeGitHub(files: Map<string, { text: string; sha: number }>, conflicts = 0) {
  let left = conflicts;
  const calls: string[] = [];
  const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const path = decodeURIComponent(url.pathname.replace(/^\/repos\/o\/r\/contents\//, ""));
    calls.push(`${init?.method ?? "GET"} ${path}`);
    const file = files.get(path);
    if ((init?.method ?? "GET") === "GET") {
      if (!file) return Promise.resolve(new Response("{}", { status: 404 }));
      return Promise.resolve(Response.json({ type: "file", sha: String(file.sha), content: encode(file.text), encoding: "base64" }));
    }
    const body = JSON.parse(init?.body as string) as { content: string; sha?: string };
    if (left-- > 0 || (file && body.sha !== String(file.sha))) return Promise.resolve(new Response("conflict", { status: 409 }));
    const next = { text: decode(body.content), sha: (file?.sha ?? 0) + 1 };
    files.set(path, next);
    return Promise.resolve(Response.json({ content: { sha: String(next.sha) } }));
  }) as typeof fetch;
  return { gh: new GitHub("t", fetcher), calls };
}

describe("GitHub", () => {
  test("round-trips UTF-8 text", async () => {
    const files = new Map<string, { text: string; sha: number }>();
    const { gh } = fakeGitHub(files);
    await gh.putFile("o/r", "roadmaps/ringgrid.md", "main", "Größe — ✓ 🚀", "msg", null);
    expect((await gh.getFile("o/r", "roadmaps/ringgrid.md", "main"))?.text).toBe("Größe — ✓ 🚀");
  });

  test("returns null for a missing file", async () => {
    const { gh } = fakeGitHub(new Map());
    expect(await gh.getFile("o/r", "nope.json", "main")).toBeNull();
  });

  test("updateFile retries a conflicting write against the fresh version", async () => {
    const files = new Map([["feedback/events.jsonl", { text: "a\n", sha: 1 }]]);
    const { gh, calls } = fakeGitHub(files, 1);
    await gh.updateFile("o/r", "feedback/events.jsonl", "main", "msg", (cur) => `${cur ?? ""}b\n`);
    expect(files.get("feedback/events.jsonl")?.text).toBe("a\nb\n");
    expect(calls.filter((c) => c.startsWith("PUT"))).toHaveLength(2);
  });
});
