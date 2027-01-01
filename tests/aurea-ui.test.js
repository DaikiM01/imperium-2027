import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { readFile } from 'node:fs/promises';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { defaultAureaConfig } from '../src/aureaModel.js';

let vite, AureaSettings, AureaRitual;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ AureaSettings, AureaRitual } = await vite.ssrLoadModule('/src/Aurea.jsx'));
});
after(async () => { await vite?.close(); });

test('AUREA settings expose ritual schedule, code eligibility, voice, manual save, and truthful notification preferences', () => {
  const html = renderToStaticMarkup(React.createElement(AureaSettings, {
    value: { ...defaultAureaConfig, enabled: true },
    codes: [{ id: 'code-1', title: 'Resolve', quote: 'A synthetic personal code.', description: 'Saved meaning', author: 'Saved author' }],
    voice: { bank: { masculine: [{ id: 'voice-1', name: 'Sample', audioId: 'audio-1' }] } },
    onChange() {}, onPreview() {}, onSaveChanges() {},
  }));
  for (const text of ['Your morning ritual', 'Morning time', 'Ritual days', 'Selected codes', 'Sequential rotation', 'Show saved author attribution', 'AUREA voice volume', 'Use this device only', 'Delivery is not configured in this build', 'Save changes']) {
    assert.ok(html.includes(text), `AUREA settings should include ${text}`);
  }
  assert.ok(!html.includes('Permission granted'));
});

test('AUREA ritual includes the Sequence emblem, reveal, voice choice, skip, and begin actions', () => {
  const html = renderToStaticMarkup(React.createElement(AureaRitual, {
    config: defaultAureaConfig,
    selection: { dayKey: '2027-01-01', codeId: 'code-1', snapshot: { id: 'code-1', title: 'Resolve', quote: 'A private code.', description: 'Existing meaning', author: 'Existing author' } },
    codes: [{ id: 'code-1', title: 'Resolve', quote: 'A private code.' }], name: 'Monarch', theme: 'chosen',
    onPlayVoice() {}, onStopVoice() {}, onReveal() {}, onComplete() {}, onSkip() {}, onClose() {},
  }));
  for (const text of ['AUREA morning ritual', 'THE AWAKENING', 'The Sequence 369', 'Skip today']) {
    assert.ok(html.includes(text), `AUREA ritual should include ${text}`);
  }
});

test('AUREA layout respects safe areas and reduced-motion preferences', async () => {
  const css = await readFile(new URL('../src/aurea.css', import.meta.url), 'utf8');
  assert.match(css, /env\(safe-area-inset-top\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /100dvh/);
});
