/* ============================================================
   Cofus — service worker (offline shell)

   Paths are relative to this file, so the same worker serves
   https://<user>.github.io/CF/ and a domain root without edits.

   Cache busting: CACHE_VERSION below names both caches, and
   install fetches everything with `cache: "reload"` so a new
   version never inherits stale HTTP-cache entries. Deploying
   only needs the version bumped (python tools/bump-cache.py)
   and the old caches are dropped on activation.
   ============================================================ */

const CACHE_VERSION = "2026-12-01T13-04-18Z";
const SHELL_CACHE = `cofus-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `cofus-runtime-${CACHE_VERSION}`;

/* The app itself. Ambient scenes (assets/ambient/*.webp) are left out on
   purpose: they are ~75 KB each and only needed once a theme uses them, so
   they are cached on first fetch instead. */
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/base.css",
  "./styles/layout.css",
  "./styles/timer.css",
  "./styles/panels.css",
  "./styles/themes.css",
  "./js/main.js",
  "./js/util.js",
  "./js/store.js",
  "./js/timer.js",
  "./js/stats.js",
  "./js/db.js",
  "./js/audio.js",
  "./js/icons.js",
  "./js/quotes.js",
  "./js/themes.js",
  "./js/ui/views.js",
  "./js/ui/panels.js",
  "./js/ui/settings.js",
  "./js/ui/overlays.js",
  "./js/ui/confetti.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        SHELL.map(async (url) => {
          try {
            const response = await fetch(new Request(url, { cache: "reload" }));
            if (response && response.ok) await cache.put(url, response);
          } catch {
            /* a missing file must not fail the whole install */
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("cofus-") && key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  /* Navigations go to the network first: a deploy is visible on the next
     load even before the version is bumped, and the cached shell answers
     when there is no connection. */
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put("./index.html", fresh.clone());
          }
          return fresh;
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          return (
            (await cache.match("./index.html")) ||
            (await cache.match("./")) ||
            new Response("Cofus is offline and its shell is not cached yet.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        }
      })()
    );
    return;
  }

  /* Same-origin files: answer from cache immediately, refresh in the
     background so the next load is current even without a version bump. */
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => null);
        return cached || (await network) || Response.error();
      })()
    );
    return;
  }

  /* Web fonts make the offline copy look like the real thing. */
  if (url.hostname.endsWith("fonts.googleapis.com") || url.hostname.endsWith("fonts.gstatic.com")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response && (response.ok || response.type === "opaque")) {
            cache.put(request, response.clone());
          }
          return response;
        } catch {
          return Response.error();
        }
      })()
    );
  }
});

/* Lets the page drop the caches on demand (used by the offline test). */
self.addEventListener("message", (event) => {
  if (event.data === "cofus:clear-caches") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))));
  }
});
