import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize369Cases } from '../src/369Research.js';

test('369 extreme accuracy excludes incomplete records and stays separate from trade wins', () => {
  const stats = summarize369Cases([
    { predictedExtreme: 'high', actualExtreme: 'high', asset: 'NQ', sequence: '3-3-3', timeframe: 'Micro', session: 'Asia', tradeOutcome: 'loss', realizedR: '-1' },
    { predictedExtreme: 'low', actualExtreme: 'high', asset: 'ES', sequence: '3-3-3', timeframe: '90-minute', session: 'NY AM', tradeOutcome: 'win', realizedR: '2' },
    { predictedExtreme: 'low', actualExtreme: '', asset: 'NQ', sequence: '4-4-4', timeframe: 'Micro', session: 'Asia', tradeOutcome: 'open', realizedR: '' },
    { predictedExtreme: '', actualExtreme: 'high', asset: 'YM', tradeOutcome: 'breakeven', realizedR: '' },
  ]);
  assert.equal(stats.total, 4);
  assert.equal(stats.resolved, 2);
  assert.equal(stats.incomplete, 2);
  assert.equal(stats.extremeAccuracy, 0.5);
  assert.equal(stats.tradeWinRate, 0.5);
  assert.equal(stats.averageRealizedR, 0.5);
  assert.equal(stats.byAsset.find(item => item.name === 'NQ').accuracy, 1);
});

test('369 statistics show no fabricated rates for an empty or incomplete sample', () => {
  assert.equal(summarize369Cases([]).extremeAccuracy, null);
  assert.equal(summarize369Cases([{ predictedExtreme: 'high', actualExtreme: '' }]).extremeAccuracy, null);
});
