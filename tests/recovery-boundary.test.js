import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

let vite, RecoveryBoundary;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ RecoveryBoundary } = await vite.ssrLoadModule('/src/RecoveryBoundary.jsx'));
});
after(async () => { await vite?.close(); });

test('a failed section displays a styled retry and safe-navigation panel with technical detail', () => {
  const boundary = new RecoveryBoundary({ label: 'Atmosphere and playlists', onNavigate: () => {}, children: null });
  boundary.state = { error: new TypeError("Cannot read properties of undefined (reading 'includes')"), attempt: 0 };
  const html = renderToStaticMarkup(boundary.render());
  assert.match(html, /SECTION INTERRUPTED/);
  assert.match(html, /Retry section/);
  assert.match(html, /Go to Command Center/);
  assert.match(html, /reading &#x27;includes&#x27;|reading &#39;includes&#39;/);
  assert.match(html, /saved information has not been changed/i);
});
