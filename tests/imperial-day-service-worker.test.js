import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadWorker() {
  const source = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
    .replace('__IMPERIUM_CACHE_NAME__', 'imperium-test-cache')
    .replace('__IMPERIUM_BUILD_VERSION__', 'test')
    .replace('__IMPERIUM_APP_ASSETS__', '[]');
  const handlers = new Map(), shown = [], opened = [], messages = [];
  const client = { url: 'https://imperium.test/', focus: async () => {}, postMessage: value => messages.push(value) };
  const self = {
    location: { origin: 'https://imperium.test' },
    addEventListener: (type, callback) => handlers.set(type, callback),
    registration: { showNotification: async (title, options) => shown.push({ title, options }) },
    clients: { matchAll: async () => [], openWindow: async url => opened.push(url) },
    skipWaiting: async () => {},
  };
  vm.runInNewContext(source, { self, URL, Response, caches: { open: async () => ({ addAll: async () => {} }), keys: async () => [], delete: async () => {}, match: async () => null }, fetch: async () => ({}) });
  return { handlers, shown, opened, messages, client };
}

test('service worker uses discreet allowlisted copy and does not surface an unapproved body', async () => {
  const worker = loadWorker();
  let pending;
  worker.handlers.get('push')({ data: { json: () => ({ destination: 'DISCIPLINA', privacy: 'discreet', body: 'private habit title' }) }, waitUntil: promise => { pending = promise; } });
  await pending;
  assert.equal(worker.shown[0].title, 'IMPERIUM · DISCIPLINA');
  assert.equal(worker.shown[0].options.body, 'Your daily commitments await.');
  assert.equal(JSON.stringify(worker.shown[0].options.data), JSON.stringify({ destination: 'DISCIPLINA' }));
});

test('service worker bounds personalized wording and maps invalid click destinations to an internal safe page', async () => {
  const worker = loadWorker();
  let pushPending;
  worker.handlers.get('push')({ data: { json: () => ({ destination: 'MEMENTO', privacy: 'personalized', body: 'Quiet reflection' }) }, waitUntil: promise => { pushPending = promise; } });
  await pushPending;
  assert.equal(worker.shown[0].options.body, 'Quiet reflection');
  let clickPending;
  worker.handlers.get('notificationclick')({ notification: { data: { destination: 'https://evil.test/steal' }, close() {} }, waitUntil: promise => { clickPending = promise; } });
  await clickPending;
  assert.equal(worker.opened.length, 1);
  const target = new URL(worker.opened[0]);
  assert.equal(target.origin, 'https://imperium.test');
  assert.equal(target.searchParams.get('imperiumDestination'), 'IMPERIAL DISPATCH');
});
