// Service worker: makes Lull load with no network. The build copies this file to
// dist/sw.js and fills in VERSION and FILES (see scripts/vite-plugin-sw.mjs).
//
// - Every build gets its own cache, filled completely at install time.
// - Files under assets/ have a content hash in their name: cache first.
// - Everything else (the page, manifests, posts, books): network first, so a new
//   deploy shows up at once; the cache is the fallback when offline.

const VERSION = '__VERSION__';
const FILES = __FILES__;

const PREFIX = 'lull-'; // other apps may share this origin's cache storage
const CACHE = PREFIX + VERSION;
const SCOPE = new URL('./', self.location).href;
const INDEX = SCOPE + 'index.html';
const ASSETS = SCOPE + 'assets/';
const TIMEOUT_MS = 4000; // on a stalled connection, fall back to the cache

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 'reload' skips the HTTP cache, which may still hold the previous deploy.
    await cache.addAll(FILES.map((f) => new Request(new URL(f, SCOPE), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function fromCache(url, isPage) {
  const cache = await caches.open(CACHE);
  const opts = { ignoreSearch: true, ignoreVary: true };
  const hit = await cache.match(url, opts);
  if (hit) return hit;
  // Any other in-app address (e.g. the bare folder URL) gets the app itself.
  return isPage ? cache.match(INDEX, opts) : undefined;
}

async function networkFirst(request) {
  const isPage = request.mode === 'navigate';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // 'no-cache' revalidates with the server instead of trusting the HTTP cache.
    const res = await fetch(request.url, { cache: 'no-cache', signal: ctrl.signal });
    if (res.status >= 500) return (await fromCache(request.url, isPage)) || res;
    // A redirected response can't answer a navigation directly.
    return isPage && res.redirected ? Response.redirect(res.url) : res;
  } catch (err) {
    const hit = await fromCache(request.url, isPage);
    if (hit) return hit;
    return fetch(request); // nothing cached: let a slow network finish
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  if (request.url.startsWith(ASSETS)) {
    e.respondWith(fromCache(request.url, false).then((hit) => hit || fetch(request)));
  } else {
    e.respondWith(networkFirst(request));
  }
});
