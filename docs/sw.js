const CACHE_VERSION = 'subhunter-v0.5.0-7ded06806ed1';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './bundle/app.js',
  './bundle/index.css',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

self.addEventListener('install', (event) => {
  // A new worker can otherwise copy the previous homepage from the HTTP cache.
  const requests = APP_SHELL_ASSETS.map((path) =>
    path === './' || path === './index.html'
      ? new Request(new URL(path, self.registration.scope), { cache: 'reload' })
      : path
  );
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(requests))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('subhunter-') && key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  // Never store a deep link, error page or query result over the installed shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_VERSION);
        return (await cache.match('./index.html')) || offline();
      })
    );
    return;
  }

  // Match this app's cache only. A missing asset must never receive HTML.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const hit = await cache.match(request);
    if (hit) return hit;
    try {
      const response = await fetch(request);
      if (response.status === 200 && response.type === 'basic' && !response.redirected && !url.search) {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return offline();
    }
  })());
});

function offline() {
  return new Response('Unavailable offline', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
