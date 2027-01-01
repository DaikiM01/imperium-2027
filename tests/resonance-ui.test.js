import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

let vite, OfflineAudioLibrary, ImperialWallpaperGallery, makeImperialWallpaperSvg;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ OfflineAudioLibrary } = await vite.ssrLoadModule('/src/OfflineAudioLibrary.jsx'));
  ({ ImperialWallpaperGallery, makeImperialWallpaperSvg } = await vite.ssrLoadModule('/src/ImperialWallpaperGallery.jsx'));
});
after(async () => { await vite?.close(); });

test('offline audio library exposes explicit track, playlist, shared-bank and private voice controls', () => {
  const html = renderToStaticMarkup(React.createElement(OfflineAudioLibrary, { config: {
    tracks: [{ id: 'track-1', name: 'Authorized fixture', artist: 'Test artist', hasFile: false, sharedStoragePath: 'library/audio' }],
    playlists: [{ id: 'playlist-1', name: 'Forge training', trackIds: ['track-1'] }],
    sectionPlaylists: { 'The Forge': 'playlist-1' }, nocturne: { source: 'selected', trackIds: ['track-1'] },
    voice: { bank: { masculine: [{ id: 'steward-1', name: 'Steward sample', cloudPath: 'account/steward/audio' }], feminine: [{ id: 'oracle-1', name: 'Oracle sample', cloudPath: 'account/oracle/audio' }] } },
  } }));
  for (const label of ['Offline Music Library', 'Download authorized Shared Music Bank', 'Download selected', 'Download favorites', 'Forge training', 'Download Forge playlist', 'NOCTURNE · Night selection', 'Download Nocturne selection', 'The Steward and The Oracle', 'Steward sample', 'Oracle sample']) {
    assert.ok(html.includes(label), `expected offline library to include ${label}`);
  }
});

test('Imperial wallpaper gallery offers high-resolution lock and home variants with local customization', () => {
  const html = renderToStaticMarkup(React.createElement(ImperialWallpaperGallery, { gallery: [{ id: 'private-1', name: 'Private photograph', image: 'data:image/png;base64,AAA' }] }));
  for (const label of ['The Sequence 369', 'Monarch · Wolf', 'Phoenix', 'Lock Screen', 'Home Screen', 'Make a personalized wallpaper', 'Private photograph']) {
    assert.ok(html.includes(label), `expected gallery to include ${label}`);
  }
  const lock = makeImperialWallpaperSvg('sequence', 'lock');
  const home = makeImperialWallpaperSvg('phoenix', 'home');
  const custom = makeImperialWallpaperSvg('custom', 'lock', { image: 'data:image/png;base64,AAA', code: '<My code>' });
  assert.match(lock, /width="1179" height="2556"/);
  assert.match(home, /THE PHOENIX/);
  assert.match(custom, /&lt;My code&gt;/);
  assert.match(custom, /data:image\/png;base64,AAA/);
});
