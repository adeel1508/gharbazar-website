/* Zango service worker — PWA install support (Dec 2026).
   - Cache-first for same-origin static assets (CSS, JS, images,
     icons and the manifest file).
   - Network-first for navigations, so fresh content still loads; if the
     network fails, fall back to the cached homepage.
   - Network-only for everything else (Firestore, Cloudflare Worker,
     Cloudinary, Google Fonts, any API) — those are NEVER cached.
   - skipWaiting + clients.claim so updates reach users promptly.
   - Old caches are deleted on activate. Bump CACHE_NAME on every SW change
     so a broken or stale cache can never trap users. */
var CACHE_NAME = 'zango-v4';

var STATIC_ASSETS = [
  'index.html',
  'css/style.css?v=11',
  'js/app.js?v=13',
  'js/site.js?v=5',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-512-maskable.png',
  'icons/apple-touch-icon.png',
  'images/logo-zango.png',
  'favicon.ico'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // Per-file catch: one missing file must not fail the whole install.
      return Promise.all(STATIC_ASSETS.map(function (url) {
        return cache.add(url).catch(function () { /* ignore */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME) return caches.delete(key);
        return undefined;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // Cross-origin (Firestore, Worker, Cloudinary, Fonts, any API) and
  // non-GET: network-only, never cached. No respondWith = default fetch.
  if (url.origin !== self.location.origin) return;

  // Navigations: network-first, offline fallback to the cached homepage.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(function () {
        return caches.match('index.html');
      })
    );
    return;
  }

  // Same-origin static assets: cache-first, populate cache on miss.
  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      });
    })
  );
});
