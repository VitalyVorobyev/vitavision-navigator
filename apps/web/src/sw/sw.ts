/// <reference lib="webworker" />
/**
 * The navigator's service worker. Built separately into dist/sw.js (see vite.config.ts) with the
 * build's file list and a content hash written in.
 *
 * - App files: precached, served cache-first (they are content-hashed).
 * - Navigations: network-first, so Cloudflare Access can redirect to its login; the cached shell
 *   when offline.
 * - /api/data: network-first, falling back to the last good copy, so the brief and repo health
 *   still open on a train.
 */
declare const self: ServiceWorkerGlobalScope;
declare const __PRECACHE__: string[];
declare const __VERSION__: string;

const SHELL = `navigator-shell-${__VERSION__}`;
const DATA = "navigator-data";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(["/", ...__PRECACHE__]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("navigator-shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request: Request, cacheName: string, fallback?: string): Promise<Response> {
  try {
    const response = await fetch(request);
    // Only keep real answers: not Access redirects, not errors.
    if (response.ok && response.type === "basic") {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = (await caches.match(request)) ?? (fallback ? await caches.match(fallback) : undefined);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL, "/"));
    return;
  }
  if (url.pathname.startsWith("/api/data/")) {
    event.respondWith(networkFirst(request, DATA));
    return;
  }
  if (url.pathname.startsWith("/api/")) return;
  event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
});
