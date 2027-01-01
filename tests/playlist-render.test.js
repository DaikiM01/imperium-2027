import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  assert.match(html, /Unavailable track/);
  assert.doesNotMatch(html, /deleted-track/);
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


test('playlist editor separates playlist selection, track metadata, preview and editing actions', () => {
  const longTitle = 'Midnight Study Session — Extended Remastered Version with a Long Subtitle';
  const config = normalizeAudio({ ...defaultAudio(), catalogVersion: 1,
    tracks: [{ id: 'long-track', name: longTitle, artist: 'Artist Name with a Longer Attribution', duration: 187, hasFile: true }],
    playlists: [{ id: 'edited-list', name: 'Night Focus', description: 'Low distraction selections', trackIds: ['long-track'] }] });
  const html = renderPlaylist(config);
  assert.match(html, /playlist-overview-tile/);
  assert.match(html, /playlist-current-row/);
  assert.match(html, /playlist-available-track/);
  assert.match(html, /playlist-row-preview/);
  assert.match(html, /playlist-selection-button/);
  assert.match(html, /playlist-row-menu/);
  assert.match(html, /Artist Name with a Longer Attribution/);
  assert.match(html, /<strong title=\"Midnight Study Session — Extended Remastered Version with a Long Subtitle\">Midnight Study Session — Extended Remastered Version with a Long Subtitle<\/strong><small>Artist Name with a Longer Attribution/);
  assert.doesNotMatch(html, /Now previewing/);
  assert.match(html, /Edit playlist/);
  assert.match(html, /Replace cover|Upload cover/);
  assert.match(html, /Duplicate/);
  assert.match(html, /Delete playlist/);
  assert.match(html, /1 track/);
  assert.match(html, /3:07 total/);
});

test('playlist and Atmosphere Profile controls define explicit dark, responsive styling', () => {
  const css = readFileSync(new URL('../src/experience.css', import.meta.url), 'utf8');
  assert.match(css, /\.imperium \.playlist-overview-tile[\s\S]*?background:#0c0b09/);
  assert.match(css, /\.playlist-available-track/);
  assert.match(css, /\.playlist-row-menu-content/);
  assert.match(css, /\.atmosphere-profile-editor/);
  assert.match(css, /@media \(max-width:620px\)[\s\S]*?playlist-detail-header/);
});


test('playlist collection handles a large list and both custom-cover and placeholder cards', () => {
  const playlists = Array.from({ length: 42 }, (_, index) => ({
    id: `playlist-${index}`, name: `Collection ${index}`, trackIds: [],
    ...(index === 1 ? { cover: 'data:image/png;base64,AA==' } : {}),
  }));
  const html = renderPlaylist(normalizeAudio({ ...defaultAudio(), playlists }));
  assert.match(html, /src="data:image\/png;base64,AA=="/);
  assert.match(html, /IMPERIUM<br\/>AUDIO/);
  assert.match(html, /Collection 41/);
  assert.match(html, /<strong title=\"Hier encore — Charles Aznavour\">Hier encore<\/strong><small>Charles Aznavour/);
  const css = readFileSync(new URL('../src/experience.css', import.meta.url), 'utf8');
  assert.match(css, /playlist-overview-grid[\s\S]*?max-height:228px; overflow:auto/);
});
