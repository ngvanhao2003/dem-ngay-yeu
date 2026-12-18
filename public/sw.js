/* Service worker: precaches every file of the build so the app runs fully offline.
   The two markers below are replaced by scripts/pwa-plugin.js at build time (don't edit dist by hand). */
const CACHE_VERSION = '__CACHE_VERSION__';
const PRECACHE_URLS = __PRECACHE_URLS__;
const CACHE_PREFIX = 'dem-ngay-yeu-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// Paths are resolved against the SW scope, so it works in a sub-folder (GitHub Pages) and inside Capacitor.
const scopeUrl = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // cache: 'reload' so a stale copy from the browser's HTTP cache is never picked up.
      await cache.addAll(
        ['./', ...PRECACHE_URLS].map((p) => new Request(scopeUrl(p), { cache: 'reload' })),
      );
      // The new version activates immediately; the user doesn't have to close/reopen the app.
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Only delete this app's old Cache Storage entries; never touch localStorage/IndexedDB.
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE_NAME)
          .map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Cache-first. Navigation: ignore query/hash; if nothing matches, return the root page (single-page app).
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await cache.match(scopeUrl('./'));
        if (shell) return shell;
      }
      try {
        return await fetch(req);
      } catch (err) {
        if (req.mode === 'navigate') {
          const shell = await cache.match(scopeUrl('./'));
          if (shell) return shell;
        }
        throw err;
      }
    })(),
  );
});
