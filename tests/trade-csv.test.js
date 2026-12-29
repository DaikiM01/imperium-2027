import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, suggestedCsvMapping, mapCsvTrades } from '../src/tradeCsv.js';
import { buildTradeRecord } from '../src/tradingAnalytics.js';

test('CSV parser respects quoted commas and escaped quotes',()=>{
  const result=parseCsv('Date,Symbol,Notes\n2027-01-01,NQ,"open, then close"\n2027-01-02,ES,"said ""wait"""');
  assert.equal(result.rows[0].Notes,'open, then close');assert.equal(result.rows[1].Notes,'said "wait"');
});

test('CSV mapping is reviewed and duplicate imports are skipped',()=>{
  const parsed=parseCsv('Date,Symbol,P&L\n2027-01-01,NQ,20\n2027-01-01,NQ,20');
  const mapping=suggestedCsvMapping(parsed.headers);
  const result=mapCsvTrades(parsed.rows,mapping,[buildTradeRecord({date:'2027-01-01',instrument:'NQ',netPnl:'20'})],buildTradeRecord);
  assert.equal(result.added.length,0);assert.equal(result.duplicates.length,2);
});
