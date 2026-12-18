const PAGES = 'mn-pages-v2';
const ASSETS = 'mn-assets-v3';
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
    if (files.length === 0) return back(0);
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

  if (url.pathname.startsWith('/studio/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(ASSETS).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  event.respondWith(fetch(req).catch(() => caches.match(req)));
});
