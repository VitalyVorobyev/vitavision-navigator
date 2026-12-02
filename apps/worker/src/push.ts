/**
 * Web Push: the app subscribes, the Worker keeps subscriptions in KV and sends with VAPID
 * (@pushforge/builder: Web Crypto only, no Node APIs).
 */
import { buildPushHTTPRequest } from "@pushforge/builder";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv, Env } from "./env.ts";

const Subscription = z.object({
  endpoint: z.url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});
type Subscription = z.infer<typeof Subscription>;

export interface Notification {
  title: string;
  body: string;
  /** Opened when the notification is tapped. */
  url: string;
  /** Replaces an earlier notification with the same tag. */
  tag?: string;
}

/** Who the push services may contact about this sender: the public code repo, not a person. */
const CONTACT = "https://github.com/VitalyVorobyev/vitavision-navigator";
const PREFIX = "sub:";

async function keyOf(endpoint: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)));
  return PREFIX + [...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The VAPID public key (uncompressed P-256 point, base64url) from the private JWK's x and y. */
export function vapidPublicKey(privateJwk: string): string {
  const { x, y } = JSON.parse(privateJwk) as { x: string; y: string };
  const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
  const point = new Uint8Array([4, ...bytes(x), ...bytes(y)]);
  return btoa(String.fromCharCode(...point))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Sends to every subscription; drops the ones the push service says are gone. Returns how many were delivered. */
export async function notifyAll(env: Env, note: Notification): Promise<number> {
  if (!env.VAPID_PRIVATE_JWK) return 0;
  const { keys } = await env.PUSH.list({ prefix: PREFIX });
  let sent = 0;
  for (const { name } of keys) {
    const subscription = await env.PUSH.get<Subscription>(name, "json");
    if (!subscription) continue;
    const { endpoint, headers, body } = await buildPushHTTPRequest({
      privateJWK: env.VAPID_PRIVATE_JWK,
      subscription,
      message: { payload: { ...note }, adminContact: CONTACT, options: { ttl: 12 * 3600, urgency: "normal" } },
    });
    const res = await fetch(endpoint, { method: "POST", headers, body });
    if (res.status === 404 || res.status === 410) await env.PUSH.delete(name);
    else if (res.ok) sent++;
    else console.warn(`push to ${new URL(endpoint).host}: ${res.status} ${await res.text()}`);
  }
  return sent;
}

export const pushRoutes = new Hono<AppEnv>();

pushRoutes.get("/key", (c) => {
  if (!c.env.VAPID_PRIVATE_JWK) return c.json({ error: "push is not configured" }, 501);
  return c.json({ publicKey: vapidPublicKey(c.env.VAPID_PRIVATE_JWK) });
});

pushRoutes.post("/subscribe", async (c) => {
  const parsed = Subscription.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid subscription" }, 400);
  await c.env.PUSH.put(await keyOf(parsed.data.endpoint), JSON.stringify(parsed.data));
  return c.json({ ok: true });
});

pushRoutes.post("/unsubscribe", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return c.json({ error: "endpoint required" }, 400);
  await c.env.PUSH.delete(await keyOf(body.endpoint));
  return c.json({ ok: true });
});

pushRoutes.post("/test", async (c) => {
  const sent = await notifyAll(c.env, { title: "Navigator", body: "Notifications work.", url: "/settings", tag: "test" });
  return c.json({ ok: true, sent });
});
