import { afterEach, describe, expect, spyOn, test } from "bun:test";

import { ensureFreshSnapshot, freshnessCutoff } from "../src/collect.ts";
import { morningCron } from "../src/cron.ts";
import type { Env } from "../src/env.ts";
import { GitHub } from "../src/github.ts";

const env = { DATA_REPO: "o/r", DATA_BRANCH: "main", GITHUB_TOKEN: "t" };
const NOW = new Date("2026-12-03T04:00:00Z");
const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

interface Run {
  status: string;
  created_at: string;
}

/** A fake GitHub with the latest snapshot and the collect workflow's runs. Records every call. */
function fakeGitHub({ generatedAt, runs = [], workflow = true }: { generatedAt?: string; runs?: Run[]; workflow?: boolean }) {
  const calls: string[] = [];
  const fetcher = (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const call = `${init?.method ?? "GET"} ${url.pathname}${url.search}`;
    calls.push(call);
    if (url.pathname === "/repos/o/r/contents/snapshots/latest.json") {
      if (generatedAt === undefined) return Promise.resolve(new Response("{}", { status: 404 }));
      const content = b64(JSON.stringify({ schemaVersion: 1, generatedAt }));
      return Promise.resolve(Response.json({ type: "file", sha: "s", encoding: "base64", content }));
    }
    if (!workflow) return Promise.resolve(new Response("{}", { status: 404 }));
    if (url.pathname === "/repos/o/r/actions/workflows/collect.yml/runs")
      return Promise.resolve(Response.json({ total_count: runs.length, workflow_runs: runs }));
    if (url.pathname === "/repos/o/r/actions/workflows/collect.yml/dispatches") return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(new Response("{}", { status: 404 }));
  };
  return { gh: new GitHub("t", fetcher), calls, dispatched: () => calls.filter((c) => c.startsWith("POST")).length };
}

describe("stale-snapshot fallback", () => {
  test("the cutoff is today 03:00 UTC, or yesterday's before that hour", () => {
    expect(new Date(freshnessCutoff(NOW)).toISOString()).toBe("2026-12-03T03:00:00.000Z");
    expect(new Date(freshnessCutoff(new Date("2026-12-03T02:00:00Z"))).toISOString()).toBe("2026-12-02T03:00:00.000Z");
  });

  test("a snapshot from this morning needs nothing, not even the runs listing", async () => {
    const { gh, calls, dispatched } = fakeGitHub({ generatedAt: "2026-12-03T03:20:00Z" });
    expect(await ensureFreshSnapshot(env, NOW, gh)).toEqual({ action: "fresh", ageHours: 0.7 });
    expect(dispatched()).toBe(0);
    expect(calls).toHaveLength(1);
  });

  test("last evening's snapshot (the 2026-12-03 case, 10.6 h old) is re-collected", async () => {
    const { gh, dispatched } = fakeGitHub({
      generatedAt: "2026-12-02T17:24:30.381Z",
      runs: [{ status: "completed", created_at: "2026-12-02T17:24:17Z" }],
    });
    expect(await ensureFreshSnapshot(env, NOW, gh)).toEqual({ action: "dispatched", ageHours: 10.6 });
    expect(dispatched()).toBe(1);
  });

  test("an older snapshot dispatches collect.yml on the data branch", async () => {
    const { gh, calls, dispatched } = fakeGitHub({
      generatedAt: "2026-12-02T07:00:00Z",
      runs: [{ status: "completed", created_at: "2026-12-02T06:58:00Z" }],
    });
    expect(await ensureFreshSnapshot(env, NOW, gh)).toEqual({ action: "dispatched", ageHours: 21 });
    expect(dispatched()).toBe(1);
    expect(calls).toContain("POST /repos/o/r/actions/workflows/collect.yml/dispatches");
  });

  test("a missing snapshot dispatches too", async () => {
    const { gh, dispatched } = fakeGitHub({});
    expect(await ensureFreshSnapshot(env, NOW, gh)).toEqual({ action: "dispatched", ageHours: null });
    expect(dispatched()).toBe(1);
  });

  test("a queued or running collect run is left alone", async () => {
    for (const status of ["queued", "in_progress", "waiting"]) {
      const { gh, dispatched } = fakeGitHub({
        generatedAt: "2026-12-01T04:00:00Z",
        runs: [{ status, created_at: "2026-12-03T03:59:00Z" }],
      });
      expect((await ensureFreshSnapshot(env, NOW, gh)).action).toBe("running");
      expect(dispatched()).toBe(0);
    }
  });

  test("a run that finished within the hour without a fresh snapshot is not retried every tick", async () => {
    const { gh, dispatched } = fakeGitHub({
      generatedAt: "2026-12-01T04:00:00Z",
      runs: [{ status: "completed", created_at: "2026-12-03T03:20:00Z" }],
    });
    expect((await ensureFreshSnapshot(env, NOW, gh)).action).toBe("recent");
    expect(dispatched()).toBe(0);
  });

  test("no collect workflow: reported, nothing dispatched", async () => {
    const { gh, dispatched } = fakeGitHub({ generatedAt: "2026-12-01T04:00:00Z", workflow: false });
    expect((await ensureFreshSnapshot(env, NOW, gh)).action).toBe("missing-workflow");
    expect(dispatched()).toBe(0);
  });
});

describe("morning cron", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("logs GitHub failures instead of throwing", async () => {
    globalThis.fetch = (() => Promise.resolve(new Response("boom", { status: 500 }))) as unknown as typeof fetch;
    const errors = spyOn(console, "error").mockImplementation(() => {});
    const PUSH = { get: () => Promise.resolve(null) } as unknown as KVNamespace;
    const cronEnv = { ...env, TIMEZONE: "Europe/Berlin", PUSH } as unknown as Env;
    await morningCron(cronEnv, NOW); // must not reject
    const logged = errors.mock.calls.map((c) => String(c[0])).sort();
    expect(logged).toEqual(["brief notification failed:", "snapshot freshness check failed:"]);
    errors.mockRestore();
  });
});
