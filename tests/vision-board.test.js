import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { themes } from '../src/personalization.js';
import {
  AUDI_ALTERNATE_IMAGE, FERRARI_FEATURED_IMAGE, createDefaultFeaturedReward, createDefaultInspirations,
  deleteInspiration, moveBoardItem, moveInspiration, normalizeFeaturedReward, normalizeInspirations, upsertInspiration,
} from '../src/visionBoardModel.js';

let vite, VisionBoardPage;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ VisionBoardPage } = await vite.ssrLoadModule('/src/VisionBoardPage.jsx'));
});
after(async () => { await vite?.close(); });

test('featured reward defaults to the supplied Ferrari and keeps the Audi as a selectable alternative', () => {
  const featured = createDefaultFeaturedReward();
  assert.equal(featured.picture, FERRARI_FEATURED_IMAGE);
  assert.equal(featured.title, 'Ferrari Kiambu 01 — One-Off 1/1 Concept');
  assert.equal(normalizeFeaturedReward({ picture: AUDI_ALTERNATE_IMAGE, title: 'Audi', description: 'Saved option' }).picture, AUDI_ALTERNATE_IMAGE);
  assert.equal(normalizeFeaturedReward(null).picture, FERRARI_FEATURED_IMAGE);
});

test('theme inspiration defaults preserve current characters and account image records', () => {
  const legacyImages = { aomine: { picture: 'data:image/jpeg;base64,fixture', credit: 'Account portrait' } };
  const defaults = createDefaultInspirations(themes, legacyImages);
  assert.equal(defaults.chosen.length, themes.chosen.figures.length);
  assert.equal(defaults.phoenix.length, themes.phoenix.figures.length);
  assert.equal(defaults.chosen.find(item => item.id === 'aomine').description, themes.chosen.figures.find(([id]) => id === 'aomine')[3]);
  assert.equal(defaults.chosen.find(item => item.id === 'aomine').picture, legacyImages.aomine.picture);
  assert.deepEqual(normalizeInspirations({ chosen: [] }, themes).chosen, []);
});

test('inspirations support add, edit, picture replacement, reorder and delete per theme', () => {
  let state = createDefaultInspirations(themes);
  const chosenStart = state.chosen.length;
  const created = { id: 'private-new', name: 'A Private Example', source: 'Personal', description: 'Long description '.repeat(80), picture: 'fixture-picture', credit: 'Supplied by user' };
  state = upsertInspiration(state, 'chosen', created);
  assert.equal(state.chosen.length, chosenStart + 1);
  assert.equal(state.phoenix.length, themes.phoenix.figures.length);
  state = upsertInspiration(state, 'chosen', { ...created, name: 'A Revised Example', picture: 'replacement-picture' });
  assert.equal(state.chosen.filter(item => item.id === created.id).length, 1);
  assert.equal(state.chosen.at(-1).picture, 'replacement-picture');
  state = moveInspiration(state, 'chosen', created.id, -1);
  assert.equal(state.chosen.at(-2).id, created.id);
  state = deleteInspiration(state, 'chosen', created.id);
  assert.equal(state.chosen.length, chosenStart);
  assert.equal(state.chosen.some(item => item.id === created.id), false);
});

test('board ordering is reversible and leaves records untouched at the boundaries', () => {
  const source = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(moveBoardItem(source, 'c', -1).map(item => item.id), ['a', 'c', 'b']);
  assert.deepEqual(moveBoardItem(source, 'a', -1).map(item => item.id), ['a', 'b', 'c']);
  assert.deepEqual(source.map(item => item.id), ['a', 'b', 'c']);
});

test('Vision Board renders feature, editable card grid, Philosophy, then account inspirations', () => {
  const html = renderToStaticMarkup(React.createElement(VisionBoardPage, {
    model: {
      featuredReward: createDefaultFeaturedReward(),
      board: [{ id: 'gt3', title: '911 GT3 RS', picture: '/images/gt3-fixture.jpg', quote: 'Optional note' },
        { id: 'text-only', title: 'Text-only code', quote: 'A long principle can wrap naturally.', picture: '' }],
      personalCode: [], inspirations: createDefaultInspirations(themes), archetypeImages: {},
    },
    personal: { theme: 'chosen' }, open: () => {}, updateModel: () => {},
  }));
  const order = ['REWARDS · LONG TERM VISION', 'Add board item', '911 GT3 RS', 'PERSONAL CODE', 'THE CHOSEN ONE / ARCHETYPES'];
  const positions = order.map(text => html.indexOf(text));
  assert.ok(positions.every(position => position >= 0), 'all requested sections and reference card should render');
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'the requested section order should be retained');
  assert.match(html, /Ferrari Kiambu 01 — One-Off 1\/1 Concept/);
  assert.match(html, /Edit featured reward/);
  assert.match(html, /Edit 911 GT3 RS/);
  assert.match(html, /Add inspiration/);
  assert.match(html, /Edit inspiration/);
});
