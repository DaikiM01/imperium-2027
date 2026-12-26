import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePersonalization, backgroundFor, personalQuotes, themes } from '../src/personalization.js';
import { performancePoints } from '../src/performance.js';

test('personalization defaults and custom quotes survive normalization', () => {
  const p = normalizePersonalization({theme:'phoenix',quoteIds:['x'],customQuotes:[{id:'x',text:'My maxim',credit:'Me'}]});
  assert.equal(p.theme,'phoenix');
  assert.equal(personalQuotes(p).selected[0].text,'My maxim');
  assert.equal(backgroundFor(p,'Home').id,'embers');
  assert.equal(normalizePersonalization({theme:'unknown'}).theme,'chosen');
  assert.equal(themes.chosen.figures.length,9);
});
test('daily performance uses recorded results, filters and peak drawdown', () => {
  const trades = [
    {date:'2027-01-01',account:'A',pnl:100},
    {date:'2027-01-02',account:'A',pnl:-40},
    {date:'2027-01-02',account:'A',pnl:10},
    {date:'2027-01-03',account:'B',pnl:999},
    {date:'2027-01-04',account:'A',pnl:null}
  ];
  const points = performancePoints(trades,{account:'A',metric:'drawdown'});
  assert.deepEqual(points.map(p=>p.value),[0,-30]);
  const returns = performancePoints(trades,{account:'A',metric:'return',balance:1000}).map(p=>p.value);
  assert.ok(Math.abs(returns[0]-10) < 1e-9 && Math.abs(returns[1]-7) < 1e-9);
  assert.equal(performancePoints(trades,{account:'A',metric:'return'})[0].value,null);
  assert.equal(performancePoints(trades,{from:'2027-01-03',to:'2027-01-03'}).length,1);
});
