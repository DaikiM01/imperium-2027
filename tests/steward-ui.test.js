import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { normalizeAudio } from '../src/audioModel.js';

let vite, AtmosphereStudio, StewardEntry, AudioSyncPanel;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ AtmosphereStudio, StewardEntry } = await vite.ssrLoadModule('/src/AtmosphereStudio.jsx'));
  ({ AudioSyncPanel } = await vite.ssrLoadModule('/src/AudioSyncPanel.jsx'));
});
after(async () => { await vite?.close(); });

test('Steward and Oracle collections render editable empty states and all rotation controls', () => {
  const config = normalizeAudio();
  const html = renderToStaticMarkup(React.createElement(AtmosphereStudio, { config, update() {}, player: { previewVoice() {}, speak() {}, notice: '', voicePlaying: false }, initialTab: 'The Steward' }));
  assert.match(html, /The Steward/);
  assert.match(html, /The Oracle/);
  assert.match(html, /Daily rotation/);
  assert.match(html, /Random on each entrance/);
  assert.match(html, /Fixed favorite recording/);
  assert.match(html, /No recordings in this collection yet/);
  assert.match(html, /Synchronize existing audio library/);
  assert.match(html, /IMPERIUM · AUDIO CLOUD/);
  assert.match(html, /Your sound\. Everywhere\./);
  assert.match(html, /verified private audio copies follow this authenticated account across devices/);
  assert.doesNotMatch(html, /PRIVATE AUDIO · ACCOUNT VAULT|Cross-device synchronization/);
  const populated = normalizeAudio({ voice: { bank: { masculine: [{ id: 'sample-voice', name: 'Sample record', transcript: 'Welcome back.', audioId: 'local-sample', favorite: true }] } } });
  const populatedHtml = renderToStaticMarkup(React.createElement(AtmosphereStudio, { config: populated, update() {}, player: { previewVoice() {}, speak() {}, notice: '', voicePlaying: false }, initialTab: 'The Steward' }));
  assert.match(populatedHtml, /Sample record/);
  assert.match(populatedHtml, /Welcome back\./);
  assert.match(populatedHtml, /aria-label=\"Preview Sample record\"/);
});

test('cinematic entrance exposes both voice collections, silent entry and remember choice', () => {
  const html = renderToStaticMarkup(React.createElement(StewardEntry, { config: normalizeAudio(), onEnter() {}, onSkip() {}, reduced: true, entering: false, theme: 'phoenix' }));
  assert.match(html, /Male · The Steward/);
  assert.match(html, /Female · The Oracle/);
  assert.match(html, /Enter silently/);
  assert.match(html, /Remember my choice/);
});

test('Audio Cloud shows recording names without internal IDs or Storage paths', () => {
  const config = normalizeAudio({
    tracks: [{ id: 'music-internal-12345678', name: 'Night Study', hasFile: true, storagePath: 'account-uuid/audio/internal-12345678.mp3', cloudSyncedAt: '2026-06-01T00:00:00.000Z' }],
  });
  const html = renderToStaticMarkup(React.createElement(AudioSyncPanel, { config }));
  assert.match(html, /IMPERIUM · AUDIO CLOUD/);
  assert.match(html, /Night Study/);
  assert.match(html, /The Steward/);
  assert.match(html, /The Oracle/);
  assert.match(html, /Music Bank/);
  assert.doesNotMatch(html, /music-internal-12345678|account-uuid|internal-12345678\.mp3/);
});
