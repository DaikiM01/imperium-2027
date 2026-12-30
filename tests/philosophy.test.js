import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { quotes } from '../src/data.js';
import {
  buildPersonalCodeEntry, createDefaultPersonalCode, deletePersonalCode,
  movePersonalCode, normalizePersonalCode, upsertPersonalCode,
} from '../src/philosophyModel.js';

let vite, PhilosophyView;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ PhilosophyView } = await vite.ssrLoadModule('/src/Views.jsx'));
});
after(async () => { await vite?.close(); });

test('Personal Code keeps every current philosophy entry in its original order', () => {
  const entries = createDefaultPersonalCode();
  assert.equal(entries.length, quotes.length);
  assert.deepEqual(entries.map(entry => [entry.quote, entry.description]), quotes);
  assert.deepEqual(normalizePersonalCode(undefined), entries);
  assert.deepEqual(normalizePersonalCode([]), []);
});

test('Personal Code supports create, edit, reorder, and delete without losing other entries', () => {
  const first = createDefaultPersonalCode();
  const longQuote = ('A principle with a long and deliberate text. ').repeat(80);
  const created = buildPersonalCodeEntry({
    title: 'Patience',
    quote: longQuote,
    description: 'A personal note that can also be edited.',
    author: 'Personal',
  }, 'custom-1');
  let entries = upsertPersonalCode(first, created);
  assert.equal(entries.length, first.length + 1);
  assert.equal(entries.at(-1).quote, longQuote.trim());
  entries = upsertPersonalCode(entries, { ...created, title: 'Patience under pressure' });
  assert.equal(entries.length, first.length + 1);
  assert.equal(entries.at(-1).title, 'Patience under pressure');
  entries = movePersonalCode(entries, 'custom-1', -1);
  assert.equal(entries.at(-2).id, 'custom-1');
  entries = deletePersonalCode(entries, 'custom-1');
  assert.equal(entries.length, first.length);
  assert.deepEqual(entries.map(entry => entry.id), first.map(entry => entry.id));
});

test('Personal Code accepts older tuple entries and safely ignores malformed entries', () => {
  const entries = normalizePersonalCode([['Keep the record.', 'Review it often.'], null, { id: 'custom', principle: 'Stay curious.' }]);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].quote, 'Keep the record.');
  assert.equal(entries[1].quote, 'Stay curious.');
});

test('Philosophy view renders existing cards and discreet editing controls', () => {
  const html = renderToStaticMarkup(React.createElement(PhilosophyView, {
    model: { personalCode: createDefaultPersonalCode() }, updateModel: () => {},
  }));
  assert.match(html, /PERSONAL CODE/);
  assert.match(html, /Add Code/);
  assert.match(html, /Cogito, ergo sum/);
  assert.match(html, /Figures of resolve/);
  assert.match(html, /aria-label="Edit code 1"/);
  assert.match(html, /aria-label="Move code 1 down"/);
});

test('Personal Code form waits for confirmed persistence and keeps failed saves retryable', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../src/Views.jsx', import.meta.url), 'utf8');
  assert.match(source, /try\s*\{\s*await onSave\(draft\)/);
  assert.match(source, /catch \(saveError\) \{ setError/);
  assert.match(source, /await updateModel\(current =>/);
  assert.match(source, /pendingId\.current/);
});
