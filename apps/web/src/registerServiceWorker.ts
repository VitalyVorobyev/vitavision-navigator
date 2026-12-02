/** Registers the service worker in production builds; the dev server has none, so hot reload is never stale. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => console.warn("service worker registration failed", error));
  });
}
