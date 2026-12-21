import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Env } from "../src/env.ts";
import { app } from "../src/index.ts";
import { checkForNewBriefs } from "../src/notify.ts";
import { vapidPublicKey } from "../src/push.ts";

/** Enough of KVNamespace for the Worker: get (text or json), put, delete, list by prefix. */
function fakeKv(): KVNamespace & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (key: string, type?: string) => {
      const v = data.get(key) ?? null;
      return Promise.resolve(v !== null && type === "json" ? JSON.parse(v) : v);
    },
    put: (key: string, value: string) => Promise.resolve(void data.set(key, value)),
    delete: (key: string) => Promise.resolve(void data.delete(key)),
    list: ({ prefix = "" }: { prefix?: string } = {}) =>
      Promise.resolve({ keys: [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  } as unknown as KVNamespace & { data: Map<string, string> };
}

const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const realFetch = globalThis.fetch;
let calls: { url: string; method: string; body: string | undefined }[] = [];
let files: Record<string, string> = {};

beforeEach(() => {
  calls = [];
  files = {};
  (globalThis as { caches?: unknown }).caches = {
    default: { delete: () => Promise.resolve(true), match: () => Promise.resolve(undefined) },
  };
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body as string | undefined });
    const m = url.match(/^https:\/\/api\.github\.com\/repos\/o\/r\/contents\/([^?]+)/);
    if (m) {
      const path = decodeURIComponent(m[1] ?? "");
      if (method === "PUT") {
        files[path] = new TextDecoder().decode(
          Uint8Array.from(atob((JSON.parse(init?.body as string) as { content: string }).content), (c) => c.charCodeAt(0)),
        );
        return Promise.resolve(Response.json({ content: { sha: "new" } }));
      }
      const text = files[path];
      return Promise.resolve(
        text === undefined
          ? new Response("{}", { status: 404 })
          : Response.json({ type: "file", sha: "s", encoding: "base64", content: b64(text) }),
      );
    }
    return Promise.resolve(new Response(null, { status: 201 })); // a push service
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function vapidJwk(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));
}

const brief = {
  schemaVersion: 1,
  kind: "daily",
  date: "2026-12-07",
  generatedAt: "2026-12-07T05:40:00Z",
  summary: "Release day.",
  items: [
    {
      id: "release-calib",
      repo: "calibration-rs",
      title: "Cut calibration-rs 0.19",
      why: "153 commits wait.",
      category: "release",
      effort: "S",
      value: { score: 70, adoption: 4, ecosystem: 4, professional: 3, learning: 1 },
    },
  ],
};

describe("notifier", () => {
  const monday = new Date("2026-12-07T06:00:00Z");
  const subscription = { endpoint: "https://push.example/abc", keys: { p256dh: "", auth: "" } };

  /** An env with one real push subscription (a real subscription needs real browser keys). */
  async function envWithSubscriber(): Promise<Env> {
    const PUSH = fakeKv();
    const env = {
      DATA_REPO: "o/r",
      DATA_BRANCH: "main",
      GITHUB_TOKEN: "t",
      TIMEZONE: "Europe/Berlin",
      PUSH,
      VAPID_PRIVATE_JWK: await vapidJwk(),
    } as unknown as Env;
    const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const raw = new Uint8Array((await crypto.subtle.exportKey("raw", ua.publicKey)) as ArrayBuffer);
    const url64 = (b: Uint8Array) =>
      btoa(String.fromCharCode(...b))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    subscription.keys = { p256dh: url64(raw), auth: url64(crypto.getRandomValues(new Uint8Array(16))) };
    await PUSH.put("sub:1", JSON.stringify(subscription));
    return env;
  }

  test("pushes today's brief once, and nothing before it lands", async () => {
    const env = await envWithSubscriber();

    expect(await checkForNewBriefs(env, monday)).toEqual([]);
    expect(calls.some((c) => c.url.startsWith("https://push.example"))).toBe(false);

    files["briefs/daily/2026-12-07.json"] = JSON.stringify(brief);
    expect(await checkForNewBriefs(env, monday)).toEqual(["daily 2026-12-07"]);
    expect(calls.filter((c) => c.url === subscription.endpoint)).toHaveLength(1);

    calls = [];
    expect(await checkForNewBriefs(env, monday)).toEqual([]);
    expect(calls.filter((c) => c.url === subscription.endpoint)).toHaveLength(0);
  });

  test("on the window's last tick, a missing brief is pushed as an alert, once", async () => {
    const env = await envWithSubscriber();
    const lastTick = new Date("2026-12-07T09:45:00Z"); // a Monday
    const pushes = () => calls.filter((c) => c.url === subscription.endpoint).length;

    expect(await checkForNewBriefs(env, new Date("2026-12-07T09:30:00Z"))).toEqual([]);
    expect(pushes()).toBe(0);

    expect(await checkForNewBriefs(env, lastTick)).toEqual(["missing daily 2026-12-07", "missing weekly 2026-W50"]);
    expect(pushes()).toBe(2);

    calls = [];
    expect(await checkForNewBriefs(env, lastTick)).toEqual([]);
    expect(pushes()).toBe(0);

    // A brief that lands late is still pushed as usual.
    files["briefs/daily/2026-12-07.json"] = JSON.stringify(brief);
    expect(await checkForNewBriefs(env, lastTick)).toEqual(["daily 2026-12-07"]);
  });

  test("no weekly alert after Monday, and none when the brief landed", async () => {
    const env = await envWithSubscriber();
    files["briefs/daily/2026-12-08.json"] = JSON.stringify({ ...brief, date: "2026-12-08" });
    // Tuesday: the daily is there, the weekly is still looked for but only alerted on Monday.
    expect(await checkForNewBriefs(env, new Date("2026-12-08T09:45:00Z"))).toEqual(["daily 2026-12-08"]);
  });

  test("the public key is the uncompressed point of the private JWK", async () => {
    const jwk = await vapidJwk();
    const key = vapidPublicKey(jwk);
    expect(key).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(atob(key.replace(/-/g, "+").replace(/_/g, "/") + "=").charCodeAt(0)).toBe(4);
  });
});

describe("feedback", () => {
  test("appends a stamped event to the log, and rejects bad input", async () => {
    const env = { DATA_REPO: "o/r", DATA_BRANCH: "main", GITHUB_TOKEN: "t", DEV_SKIP_ACCESS: "1" };
    files["feedback/events.jsonl"] = '{"at":"2026-12-01T00:00:00Z","itemId":"a","source":"daily/2026-12-01","type":"done"}';
    const ok = await app.request(
      "/api/feedback",
      { method: "POST", body: JSON.stringify({ itemId: "b", source: "daily/2026-12-02", type: "dismiss" }) },
      env,
    );
    expect(ok.status).toBe(200);
    const lines = (files["feedback/events.jsonl"] ?? "").trimEnd().split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[1] ?? "")).toMatchObject({ itemId: "b", type: "dismiss", by: "app" });

    const bad = await app.request("/api/feedback", { method: "POST", body: JSON.stringify({ itemId: "B B", type: "nope" }) }, env);
    expect(bad.status).toBe(400);
  });
});
