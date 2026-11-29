const PAGES = 'mn-pages-v2';
const ASSETS = 'mn-assets-v1';
const OFFLINE = '/offline.html';
const SLOW_MS = 2000;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(PAGES).then((cache) => cache.add(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    const key = url.pathname + url.search;
    const keep = !url.searchParams.has('q') && !url.searchParams.has('n');
    const network = fetch(req).then((res) => {
      if (keep && res.ok && !res.redirected) {
        const copy = res.clone();
        caches.open(PAGES).then((cache) => cache.put(key, copy));
      }
      return res;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, SLOW_MS, null));
    event.respondWith(
      Promise.race([network, timeout])
        .then(async (res) => res || (keep && (await caches.match(key))) || network)
        .catch(async () => (keep && (await caches.match(key))) || (await caches.match(OFFLINE))),
    );
    event.waitUntil(network.catch(() => {}));
    return;
  }

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(ASSETS).then((cache) => cache.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(fetch(req).catch(() => caches.match(req)));
});
