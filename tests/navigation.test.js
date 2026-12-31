import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

let vite, NavigationGroups, navGroups, railGroupAction;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ NavigationGroups, railGroupAction } = await vite.ssrLoadModule('/src/Navigation.jsx'));
  ({ navGroups } = await vite.ssrLoadModule('/src/Views.jsx'));
});
after(async () => { await vite?.close(); });

test('mobile More navigation exposes goals and expandable sections outside the bottom bar', () => {
  const html = renderToStaticMarkup(React.createElement(NavigationGroups, { items: navGroups, page: 'Home', go: () => {}, mobile: true }));
  for (const label of ['Goal pillars', 'Reviews', 'Vision board', 'Achievements', 'Philosophy']) {
    assert.ok(html.includes(label), `mobile More menu is missing ${label}`);
  }
  assert.ok(html.includes('Inspiration &amp; learning') || html.includes('Inspiration & learning'), 'learning section must remain expandable');
  for (const label of ['The Library', 'The Archetypes', 'The Mind of Tesla', 'Atmosphere']) {
    assert.ok(navGroups.some(([item]) => item === label), `learning section is missing ${label}`);
  }
  for (const label of ['Overview', 'Habits', 'Trading zone', 'Personal journal']) {
    assert.ok(!html.includes(`>${label}</span>`), `${label} should remain in the mobile bottom navigation`);
  }
});

test('Forge and standalone Nocturne are in the requested navigation positions', () => {
  const labels = navGroups.map(([label]) => label);
  assert.deepEqual(labels.slice(0, 7), ['Overview','Goal pillars','Habits','The Forge','Trading zone','Personal journal','Nocturne']);
  assert.equal(labels[7], 'Reviews');
});

test('the desktop moon rail control navigates directly to its single Nocturne destination', () => {
  const action = railGroupAction([navGroups[6]]);
  assert.deepEqual(action, { kind: 'navigate', label: 'Nocturne' });
  assert.deepEqual(railGroupAction([navGroups[7], navGroups[8]]), { kind: 'toggle' });
});
