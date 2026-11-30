const CACHE_NAME = 'conquo-shell-v3';
const APP_SHELL = ['/', '/manifest.json?v=3', '/images/icon-192.png?v=3', '/images/icon-512.png?v=3'];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).catch(() => {})
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// Network-first strategy: ensures fresh auth/API & Vercel deployments, falling back to cache offline
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request).catch(() =>
      caches.match(request).then(cached => cached || caches.match('/'))
    )
  );
});
