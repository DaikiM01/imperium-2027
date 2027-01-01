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

// Shared push receiver. Subscriptions and server scheduling are deliberately not
// activated by the client until an owner-approved backend is configured.
const PUSH_DESTINATIONS = new Set(['AUREA', 'DISCIPLINA', 'THE FORGE', 'MEMENTO', 'NOCTURNE', 'IMPERIAL DISPATCH']);
const PUSH_DEFAULTS = {
  AUREA: ['IMPERIUM · AUREA', 'Your daily ritual is ready.'],
  DISCIPLINA: ['IMPERIUM · DISCIPLINA', 'Your daily commitments await.'],
  'THE FORGE': ['IMPERIUM · THE FORGE', 'Your planned training session is approaching.'],
  MEMENTO: ['IMPERIUM · MEMENTO', 'Take a moment to reflect on the day.'],
  NOCTURNE: ['IMPERIUM · NOCTURNE', 'The Sovereign’s Rest. Recover tonight. Conquer tomorrow.'],
  'IMPERIAL DISPATCH': ['IMPERIUM · DISPATCH', 'Your weekly progress report is ready.'],
};
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload = {};
    try { payload = event.data?.json?.() || {}; } catch { payload = {}; }
    const destination = PUSH_DESTINATIONS.has(payload.destination) ? payload.destination : 'IMPERIAL DISPATCH';
    const [defaultTitle, defaultBody] = PUSH_DEFAULTS[destination];
    const title = defaultTitle;
    const body = payload.privacy === 'personalized' && typeof payload.body === 'string'
      ? payload.body.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 180) || defaultBody
      : defaultBody;
    const tag = typeof payload.deliveryId === 'string' ? payload.deliveryId.slice(0, 120) : `imperium-${destination.toLowerCase().replace(/\s+/g, '-')}`;
    await self.registration.showNotification(title, {
      body,
      tag,
      renotify: false,
      data: { destination },
      icon: '/imperium-icon.svg',
      badge: '/imperium-icon.svg',
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const requested = event.notification?.data?.destination;
  const destination = PUSH_DESTINATIONS.has(requested) ? requested : 'IMPERIAL DISPATCH';
  const url = new URL('/', self.location.origin);
  url.searchParams.set('imperiumDestination', destination);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      await client.focus();
      client.postMessage({ type: 'IMPERIUM_NOTIFICATION_OPEN', destination });
      return;
    }
    await self.clients.openWindow(url.href);
  })());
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
