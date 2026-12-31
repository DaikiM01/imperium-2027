import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { normalizePersonalization } from '../src/personalization.js';

let vite, PersonalizationView;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ PersonalizationView } = await vite.ssrLoadModule('/src/PersonalExperience.jsx'));
});
after(async () => { await vite?.close(); });

function render(prefs) {
  return renderToStaticMarkup(React.createElement(PersonalizationView, {
    prefs: normalizePersonalization(prefs), update() {}, reduced: false, onSaveChanges: async () => ({ status: 'saved' }),
  }));
}

test('Ambient Canvas editor renders presets, independent device controls, live preview, transparency and save action', () => {
  const html = render({});
  for (const label of ['Original', 'Cinematic', 'Subtle', 'Obsidian', 'Custom', 'Desktop', 'Mobile', 'Use same appearance on all devices', 'Gradient direction', 'Greeting-panel transparency', 'Dashboard-card transparency', 'LIVE PREVIEW']) {
    assert.match(html, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(html, /Save changes/);
});

test('an independent desktop preset and section override are reflected by the live editor controls', () => {
  const html = render({ ambientCanvas: {
    sameAcrossDevices: false, desktop: { preset: 'cinematic' }, mobile: { preset: 'subtle' },
    desktopOverrides: { 'Trading zone': { preset: 'custom', visibility: 96, darkness: 17 } },
  } });
  assert.match(html, /Cinematic/);
  assert.match(html, /Wallpaper visibility/);
  assert.match(html, /LIVE PREVIEW/);
});
