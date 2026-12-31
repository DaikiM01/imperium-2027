const CACHE_PREFIX = 'imperium-shell-';
const CACHE_NAME = '__IMPERIUM_CACHE_NAME__';
const BUILD_VERSION = '__IMPERIUM_BUILD_VERSION__';
const APP_ASSETS = __IMPERIUM_APP_ASSETS__;
const ASSET_SET = new Set(APP_ASSETS.map(path => new URL(path, self.location.origin).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try { await cache.addAll(APP_ASSETS); }
    catch (error) { await caches.delete(CACHE_NAME); throw error; }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'IMPERIUM_APPLY_UPDATE') self.skipWaiting();
  if (event.data?.type === 'IMPERIUM_GET_VERSION') event.ports?.[0]?.postMessage({ version: BUILD_VERSION });
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(request); }
      catch { return (await caches.match('/index.html')) || Response.error(); }
    })());
    return;
  }
  if (!ASSET_SET.has(url.href)) return;
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    return fetch(request);
  })());
});
