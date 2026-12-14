/* Service worker: lưu sẵn mọi file của bản build, chạy offline hoàn toàn.
   Hai dấu hiệu bên dưới được scripts/pwa-plugin.js thay lúc build (không sửa tay trong dist). */
const CACHE_VERSION = '__CACHE_VERSION__';
const PRECACHE_URLS = __PRECACHE_URLS__;
const CACHE_PREFIX = 'dem-ngay-yeu-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// Đường dẫn tính theo scope của SW nên chạy được ở thư mục con (GitHub Pages) và trong Capacitor.
const scopeUrl = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // cache: 'reload' để không lấy nhầm bản cũ từ HTTP cache của trình duyệt.
      await cache.addAll(
        ['./', ...PRECACHE_URLS].map((p) => new Request(scopeUrl(p), { cache: 'reload' })),
      );
      // Bản mới kích hoạt ngay, người dùng không phải đóng/mở app thêm lần nữa.
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Chỉ xóa cache Cache Storage của app này từ phiên bản cũ; không đụng localStorage/IndexedDB.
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
      // Cache-first. Điều hướng: bỏ query/hash; không thấy thì trả trang gốc (app một trang).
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
