import { describe, expect, test } from "bun:test";

import { app } from "../src/index.ts";

const env = {
  DATA_REPO: "o/r",
  DATA_BRANCH: "main",
  GITHUB_TOKEN: "t",
  ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com",
  ACCESS_AUD: "aud",
};

describe("Access gate", () => {
  test("rejects a request without an Access token", async () => {
    const res = await app.request("/api/health", {}, env);
    expect(res.status).toBe(401);
  });

  test("rejects a forged token", async () => {
    const res = await app.request("/api/health", { headers: { "cf-access-jwt-assertion": "a.b.c" } }, env);
    expect(res.status).toBe(401);
  });

  test("dev mode lets local requests through", async () => {
    const res = await app.request("/api/me", {}, { ...env, DEV_SKIP_ACCESS: "1" });
    expect(await res.json()).toEqual({ subject: "dev@localhost", kind: "user" });
  });
});

describe("refresh", () => {
  test("dispatches the collect workflow on the data repo", async () => {
    const calls: { url: string; body: string }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: input instanceof Request ? input.url : input.toString(), body: init?.body as string });
      return Promise.resolve(new Response(null, { status: 204 }));
    }) as typeof fetch;
    try {
      const res = await app.request("/api/refresh", { method: "POST" }, { ...env, DEV_SKIP_ACCESS: "1" });
      expect(res.status).toBe(200);
      expect(calls).toEqual([{ url: "https://api.github.com/repos/o/r/actions/workflows/collect.yml/dispatches", body: '{"ref":"main"}' }]);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
