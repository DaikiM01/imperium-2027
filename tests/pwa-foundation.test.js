import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
const serviceWorker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const buildScript = await readFile(new URL('../scripts/finalize-pwa-build.mjs', import.meta.url), 'utf8');
const pwaClient = await readFile(new URL('../src/PwaFoundation.jsx', import.meta.url), 'utf8');

test('PWA manifest has stable standalone identity and valid app icon files', async () => {
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.name, 'IMPERIUM · 2027');
  assert.equal(manifest.theme_color, '#050505');
  for (const icon of manifest.icons) {
    assert.equal((await stat(new URL(`../public${icon.src}`, import.meta.url))).isFile(), true);
  }
  assert.equal((await stat(new URL('../public/icons/imperium-180.png', import.meta.url))).isFile(), true);
});

test('service worker only caches the generated same-origin application-shell allowlist', () => {
  assert.match(serviceWorker, /ASSET_SET\.has\(url\.href\)/);
  assert.match(serviceWorker, /url\.origin !== self\.location\.origin/);
  assert.match(serviceWorker, /request\.method !== 'GET'/);
  assert.match(serviceWorker, /IMPERIUM_APPLY_UPDATE/);
  assert.match(serviceWorker, /caches\.delete\(CACHE_NAME\)/);
  assert.doesNotMatch(serviceWorker, /supabase|authorization|signedUrl|imperium-private-audio/i);
  assert.match(buildScript, /manifest\.json/);
  assert.match(buildScript, /walk\(root\)/);
  assert.match(buildScript, /replace\('__IMPERIUM_APP_ASSETS__'/);
});

test('service worker does not activate an update until explicitly instructed', () => {
  assert.doesNotMatch(serviceWorker, /self\.skipWaiting\(\);\s*\}\)\(\)/);
  assert.match(serviceWorker, /if \(event\.data\?\.type === 'IMPERIUM_APPLY_UPDATE'\) self\.skipWaiting\(\)/);
});

test('application updates stay in Settings, require explicit install, and preserve safe-update checks', () => {
  assert.match(pwaClient, /return null;/);
  assert.doesNotMatch(pwaClient, /<aside className="pwa-update-notice"/);
  assert.match(pwaClient, /PwaUpdateSettingsPanel/);
  assert.match(pwaClient, /document\.activeElement\?\.matches/);
  assert.match(pwaClient, /settings-editor \.dialog-form/);
  assert.match(pwaClient, /activeWorkout/);
  assert.match(pwaClient, /pendingOperations/);
  assert.match(pwaClient, /postMessage\(\{ type: 'IMPERIUM_APPLY_UPDATE' \}\)/);
  assert.match(serviceWorker, /IMPERIUM_GET_VERSION/);
  assert.match(buildScript, /replace\('__IMPERIUM_BUILD_VERSION__'/);
});

test('unchanged source builds use a stable application version rather than timestamp churn', async () => {
  const vite = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.match(vite, /process\.env\.IMPERIUM_BUILD_VERSION \|\| packageJson\.version/);
  assert.doesNotMatch(vite, /new Date\(\)\.toISOString\(\)/);
});
