import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { dayKey, periodKey } from '../src/data.js';

let vite, JournalView, ReviewsView, TradingJournal;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ JournalView, ReviewsView } = await vite.ssrLoadModule('/src/Views.jsx'));
  ({ TradingJournal } = await vite.ssrLoadModule('/src/TradingJournal.jsx'));
});
after(async () => { await vite?.close(); });

test('personal journal, periodic reviews, and trading journal expose confirmed delete controls', () => {
  const journal = renderToStaticMarkup(React.createElement(JournalView, { model: { journal: [{ id: 'journal-one', date: '2027-04-01', text: 'Temporary reflection' }], trades: [] }, open() {}, updateModel() {} }));
  assert.match(journal, /Delete journal entry/);
  const reviewKey = `weekly:${periodKey('weekly', dayKey())}`;
  const reviews = renderToStaticMarkup(React.createElement(ReviewsView, { model: { reviews: { [reviewKey]: { wins: 'One win', lessons: '', next: 'Next step' } } }, open() {}, updateModel() {} }));
  assert.match(reviews, /Delete weekly review/);
  const trades = renderToStaticMarkup(React.createElement(TradingJournal, { model: { trades: [{ id: 'trade-one', title: 'Temporary trade', entryDate: '2027-04-01', pnl: 1 }] }, open() {}, onImportTrades() {}, onDeleteTrade() {} }));
  assert.match(trades, /Delete Temporary trade/);
});
