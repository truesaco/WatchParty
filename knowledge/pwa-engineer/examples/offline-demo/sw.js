// WatchParty service worker sketch: versioned precache (cache first), network first for match data,
// network only for anything private (auth, owner/admin writes, Agent Console).
const VERSION = 'wp-v1';
const SHELL = ['/', '/app.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting(); // only after the user taps "Reload"
});

const NEVER_CACHE = [/^\/api\/agent/, /^\/api\/admin/, /^\/auth\//];

async function networkFirst(request) {
  try {
    const res = await fetch(request);
    if (res.ok) (await caches.open(VERSION)).put(request, res.clone());
    return res;
  } catch {
    return (await caches.match(request)) || Response.error();
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) (await caches.open(VERSION)).put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (NEVER_CACHE.some((r) => r.test(url.pathname))) return;          // network only
  if (url.pathname.startsWith('/api/matches')) return event.respondWith(networkFirst(event.request));
  event.respondWith(cacheFirst(event.request));
});
