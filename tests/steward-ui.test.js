import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { normalizeAudio } from '../src/audioModel.js';

let vite, AtmosphereStudio, StewardEntry;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ AtmosphereStudio, StewardEntry } = await vite.ssrLoadModule('/src/AtmosphereStudio.jsx'));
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
  assert.match(html, /private audio file sync remains disabled/);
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
