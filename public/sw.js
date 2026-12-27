const PAGES = 'mn-pages-v2';
const ASSETS = 'mn-assets-v3';
const MEDIA = 'mn-media-v1';
const API = 'mn-api-v1';
const OFFLINE = '/offline.html';
const SLOW_MS = 700;
const MANIFEST = '/_next/static/precache.json';
const REFRESH_EVERY_MS = 20 * 60_000;
const MEDIA_PATH = /^\/api\/(audio\/\d+|notes\/\d+\/image|albums\/\d+\/image|entries\/\d+\/image)$/;
const ICONS = ['/icons/icon-192.png', '/icons/icon-512.png'];

let refreshing = null;
let refreshedAt = 0;

function refreshPrecache(force) {
  if (refreshing) return refreshing;
  if (!force && Date.now() - refreshedAt < REFRESH_EVERY_MS) return Promise.resolve();
  refreshing = (async () => {
    try {
      const res = await fetch(MANIFEST, { cache: 'reload' });
      if (!res.ok) return;
      const manifest = await res.json();
      if (!manifest || !Array.isArray(manifest.files)) return;
      const pages = await caches.open(PAGES);
      if (force) {
        const home = await fetch('/', { cache: 'reload', credentials: 'same-origin' }).catch(() => null);
        if (home && home.ok && !home.redirected) await pages.put('/', home);
      }
      const cache = await caches.open(ASSETS);
      const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
      const missing = [...manifest.files, ...ICONS].filter((f) => !have.has(f));
      let failed = 0;
      for (let i = 0; i < missing.length; i += 6) {
        await Promise.all(
          missing.slice(i, i + 6).map((f) =>
            fetch(f)
              .then((r) => (r.ok ? cache.put(f, r) : (failed += 1)))
              .catch(() => {
                failed += 1;
              }),
          ),
        );
      }
      if (failed === 0) {
        const keep = new Set([...manifest.files, ...ICONS]);
        for (const r of await cache.keys()) {
          const path = new URL(r.url).pathname;
          if (path.startsWith('/_next/static/') && !keep.has(path)) await cache.delete(r);
        }
        refreshedAt = Date.now();
      }
    } catch {
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

function sliceRange(res, request) {
  const range = request.headers.get('range');
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (!match || (match[1] === '' && match[2] === '')) return Promise.resolve(res);
  return res.blob().then((blob) => {
    const size = blob.size;
    const start = match[1] === '' ? Math.max(0, size - Number(match[2])) : Number(match[1]);
    const end = match[1] === '' || match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(blob.slice(start, end + 1), {
      status: 206,
      headers: {
        'content-type': res.headers.get('content-type') || blob.type || 'application/octet-stream',
        'content-range': `bytes ${start}-${end}/${size}`,
        'content-length': String(end - start + 1),
        'accept-ranges': 'bytes',
      },
    });
  });
}

async function serveMedia(request) {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(request.url);
  if (hit) return sliceRange(hit, request);
  try {
    const res = await fetch(request);
    if (res.status === 200 && !request.headers.has('range') && /^image\//.test(res.headers.get('content-type') || '')) cache.put(request.url, res.clone());
    return res;
  } catch {
    const old = await cache.match(request.url, { ignoreSearch: true });
    return old ? sliceRange(old, request) : new Response(null, { status: 503 });
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(PAGES).then((cache) => cache.add(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== PAGES && k !== ASSETS && k !== MEDIA && k !== API).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => refreshPrecache(true)),
  );
});

const SHARE_PATH = '/share-target';
const SHARE_DB = 'mn-share';
const SHARE_STORE = 'files';

function openShareDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(SHARE_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SHARE_STORE)) request.result.createObjectStore(SHARE_STORE, { autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function stashShared(files) {
  const db = await openShareDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE, 'readwrite');
      const store = tx.objectStore(SHARE_STORE);
      store.clear();
      for (const file of files) store.add({ name: file.name, type: file.type, blob: file });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function receiveShare(request) {
  const back = (flag) => Response.redirect(new URL(`/?share=${flag}`, self.location.origin).href, 303);
  try {
    const form = await request.formData();
    const files = form.getAll('audio').filter((entry) => typeof entry !== 'string' && entry.size > 0);
    if (files.length === 0) {
      const text = ['url', 'text', 'title'].map((name) => form.get(name)).filter((value) => typeof value === 'string').join(' ');
      const found = text.match(/https?:\/\/[^\s<>"']+/);
      if (found) return Response.redirect(new URL(`/?share=2&link=${encodeURIComponent(found[0])}`, self.location.origin).href, 303);
      return back(0);
    }
    await stashShared(files);
    return back(1);
  } catch {
    return back(0);
  }
}

const pickText = (value, fallback) => (typeof value === 'string' && value ? value : fallback);

function tellWindows(message) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const client of list) client.postMessage(message);
    return list;
  });
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'precache') event.waitUntil(refreshPrecache(true));
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(pickText(data.title, 'Recordatorio'), {
        body: pickText(data.body, ''),
        tag: pickText(data.tag, 'reminder'),
        icon: '/icons/icon-192.png',
        requireInteraction: true,
        data: { url: pickText(data.url, '/') },
      }),
      tellWindows({ type: 'reminders' }),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(pickText(event.notification.data && event.notification.data.url, '/'), self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((client) => new URL(client.url).origin === self.location.origin);
      if (!open) return self.clients.openWindow(target);
      open.postMessage({ type: 'reminders' });
      return open.focus();
    }),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method === 'POST' && new URL(req.url).pathname === SHARE_PATH) {
    event.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (MEDIA_PATH.test(url.pathname)) {
    event.respondWith(serveMedia(req));
    return;
  }
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    const key = url.pathname + url.search;
    const keep = !url.searchParams.has('q') && !url.searchParams.has('n') && !url.searchParams.has('share');
    const network = fetch(req).then((res) => {
      if (keep && res.ok && !res.redirected) {
        const copy = res.clone();
        caches.open(PAGES).then((cache) => cache.put(key, copy));
      }
      return res;
    });
    const exact = () => (keep ? caches.match(key) : Promise.resolve(undefined));
    const nearest = async () => (keep && ((await caches.match(key)) || (await caches.match(url.pathname)))) || undefined;
    event.respondWith(
      exact()
        .then((hit) => {
          if (hit) {
            network.catch(() => {});
            return hit;
          }
          const timeout = new Promise((resolve) => setTimeout(resolve, SLOW_MS, null));
          return Promise.race([network, timeout]).then(async (res) => res || (await nearest()) || network);
        })
        .catch(async () => (await nearest()) || (await caches.match(OFFLINE))),
    );
    event.waitUntil(network.then(() => refreshPrecache(false)).catch(() => {}));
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
