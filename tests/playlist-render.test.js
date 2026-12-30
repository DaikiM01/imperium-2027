import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { defaultAudio, normalizeAudio } from '../src/audioModel.js';

let vite, AtmosphereStudio;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ AtmosphereStudio } = await vite.ssrLoadModule('/src/AtmosphereStudio.jsx'));
});
after(async () => { await vite?.close(); });

function renderPlaylist(config) {
  return renderToStaticMarkup(React.createElement(AtmosphereStudio, {
    config, update: () => {}, initialTab: 'Playlists',
    player: { track: '', playlist: '', playing: false, blocked: false, progress: 0, notice: '', play() {}, stop() {}, pause() {}, resume() {}, skip() {} },
  }));
}

test('legacy playlist without trackIds renders as an empty playlist', () => {
  const legacy = normalizeAudio({ ...defaultAudio(), playlists: [{ id: 'legacy', name: 'Legacy playlist' }] });
  const html = renderPlaylist(legacy);
  assert.match(html, /Legacy playlist/);
  assert.match(html, /This playlist is empty/);
});

test('populated playlists render known tracks and safely label deleted tracks', () => {
  const config = normalizeAudio({ ...defaultAudio(), catalogVersion: 1,
    tracks: [{ id: 'owned-track', name: 'Authorized fixture', hasFile: false }],
    playlists: [{ id: 'fixture-playlist', name: 'Fixture playlist', trackIds: ['owned-track', 'deleted-track'] }] });
  const html = renderPlaylist(config);
  assert.match(html, /Authorized fixture/);
  assert.match(html, /Unavailable track · deleted-track/);
});

test('invalid playlist collections and track ID fields normalize without losing valid names', () => {
  const malformed = normalizeAudio({ ...defaultAudio(), tracks: [{ id: 'legacy-track', title: 'Legacy title', tags: {}, links: null }],
    playlists: [{ id: 'legacy', name: 'Legacy list', trackIds: null }] });
  assert.equal(malformed.playlists.find(item => item.id === 'legacy').trackIds.length, 0);
  assert.equal(malformed.tracks.find(item => item.id === 'legacy-track').name, 'Legacy title');
  assert.deepEqual(malformed.tracks.find(item => item.id === 'legacy-track').tags, []);
  assert.doesNotThrow(() => renderPlaylist(malformed));
});

test('Atmosphere keeps a discreet Nocturne shortcut without rendering the full night workspace twice', () => {
  const html = renderToStaticMarkup(React.createElement(AtmosphereStudio, {
    config: defaultAudio(), update() {}, persistAudio: async () => {}, initialTab: 'Profiles',
    onOpenNocturne() {}, personal: { theme: 'phoenix' }, player: { track: '', playlist: '', playing: false, notice: '' },
  }));
  assert.match(html, /class="nocturne-shortcut"/);
  assert.match(html, /The Sovereign/);
  assert.doesNotMatch(html, /class="nocturne-page/);
  assert.doesNotMatch(html, />Nocturne<\/button>/);
});
