const SHELL_CACHE = 'fintrack-shell-v2';
const ASSET_CACHE = 'fintrack-assets-v2';
const APP_SHELL_ROUTES = new Set([
  '/',
  '/transactions',
  '/dashboard',
  '/accounts',
  '/monthly-balances',
  '/analytics',
  '/categories',
  '/settings',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.add('/transactions').catch(() => {}))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for immutable hashed Next.js JS/CSS chunks so cached HTML shells always hydrate
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          void cache.put(request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  if (request.mode !== 'navigate') return;
  if (url.search.includes('__clerk')) return;
  if (!APP_SHELL_ROUTES.has(url.pathname)) return;

  event.respondWith(
    caches.open(SHELL_CACHE).then(async (cache) => {
      const cached = await cache.match(url.pathname);
      const networkPromise = fetch(request)
        .then((response) => {
          if (
            response &&
            response.ok &&
            !response.redirected &&
            response.type === 'basic'
          ) {
            void cache.put(url.pathname, response.clone());
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const networkRes = await networkPromise;
      return (
        networkRes ||
        new Response('Offline', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' },
        })
      );
    }),
  );
});
