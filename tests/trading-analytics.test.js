import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRuleSandbox, behaviorAfterLoss, buildTradeRecord, drawdownEpisodes, filterTrades, simulateResampling, summarizeTrades } from '../src/tradingAnalytics.js';

test('journal normalization respects legacy P/L and net equals gross minus fees', () => {
  const old = buildTradeRecord({ date:'2027-01-01', pnl:'12.5' }, { id:'legacy' });
  assert.equal(old.netPnl,12.5); assert.equal(old.pnl,12.5); assert.equal(old.entryDate,'2027-01-01');
  const current=buildTradeRecord({date:'2027-01-02',grossPnl:'25',fees:'2',plannedRisk:'10'});
  assert.equal(current.netPnl,23); assert.equal(current.realizedR,2.3);
});

test('filtered journal metrics use only selected trades and report sample sizes', () => {
  const records=[{date:'2027-01-01',account:'A',session:'NY AM',pnl:20},{date:'2027-01-02',account:'B',session:'Asia',pnl:-10}];
  const filtered=filterTrades(records,{account:'A'}); const stats=summarizeTrades(filtered);
  assert.equal(stats.trades,1); assert.equal(stats.net,20); assert.equal(stats.winRate,1);
});

test('rule sandbox processes prior filtered closes only and does not use a future result', () => {
  const records=[
    {date:'2027-01-01',entryDate:'2027-01-01',entryTime:'09:00',exitDate:'2027-01-01',exitTime:'09:05',pnl:-100},
    {date:'2027-01-01',entryDate:'2027-01-01',entryTime:'09:06',exitDate:'2027-01-01',exitTime:'09:10',pnl:200},
    {date:'2027-01-01',entryDate:'2027-01-01',entryTime:'09:11',exitDate:'2027-01-01',exitTime:'09:12',pnl:50},
  ];
  const result=applyRuleSandbox(records,{cooldownMinutes:5});
  assert.equal(result.included.length,2); assert.equal(result.excluded[0].id,undefined); assert.equal(result.excluded[0].excludedBecause[0],'loss cooldown');
});

test('rule sandbox applies daily stops in the selected R-multiple metric', () => {
  const records=[
    {entryDate:'2027-01-02',entryTime:'09:00',exitDate:'2027-01-02',exitTime:'09:05',netPnl:-20,realizedR:-2},
    {entryDate:'2027-01-02',entryTime:'09:07',exitDate:'2027-01-02',exitTime:'09:12',netPnl:90,realizedR:3},
  ];
  const result=applyRuleSandbox(records,{stopDailyLoss:1},'r');
  assert.equal(result.included.length,1);
  assert.equal(result.excluded.length,1);
  assert.equal(result.actual.net,1);
  assert.equal(result.filtered.net,-2);
});

test('empty selected session and pattern filters exclude every trade instead of silently disabling the rule', () => {
  const rows=[{entryDate:'2027-02-01',entryTime:'09:00',exitDate:'2027-02-01',exitTime:'09:05',session:'NY AM',pattern369:'1-1-1',pnl:10}];
  assert.equal(applyRuleSandbox(rows,{restrictSessions:true,sessions:[]}).included.length,0);
  assert.equal(applyRuleSandbox(rows,{onlyPatterns:true,patterns:[]}).included.length,0);
});

test('behavior after loss requires the loss to close before the next entry', () => {
  const result=behaviorAfterLoss([
    {date:'2027-01-01',entryDate:'2027-01-01',entryTime:'09:00',exitDate:'2027-01-01',exitTime:'09:10',pnl:-1},
    {date:'2027-01-01',entryDate:'2027-01-01',entryTime:'09:12',exitDate:'2027-01-01',exitTime:'09:20',pnl:2},
  ]);
  assert.equal(result[0].trades.length,1);
});

test('behavior and chronological rule replay do not guess missing trade times', () => {
  const records=[
    {entryDate:'2027-01-03',entryTime:'09:00',exitDate:'2027-01-03',pnl:-10},
    {entryDate:'2027-01-03',exitDate:'2027-01-03',exitTime:'10:00',pnl:5},
  ];
  assert.equal(behaviorAfterLoss(records)[0].trades.length,0);
  const replay=applyRuleSandbox(records,{maxTradesPerDay:1});
  assert.equal(replay.included.length,1);
  assert.equal(replay.excluded.length,1);
  assert.match(replay.excluded[0].excludedBecause[0],/entry time missing/);
});

test('resampling is reproducible, transparent and withholds estimates below sample threshold', () => {
  const rows=Array.from({length:20},(_,index)=>({pnl:index%2?2:-1}));
  const first=simulateResampling(rows,{paths:20,horizon:5,seed:7,target:3,floor:-3});
  const second=simulateResampling(rows,{paths:20,horizon:5,seed:7,target:3,floor:-3});
  assert.deepEqual(first.paths,second.paths); assert.equal(first.sampleSize,20);
  assert.equal(simulateResampling(rows.slice(0,19)).sufficient,false);
  const noLimits=simulateResampling(rows,{paths:20,horizon:3,seed:9});
  assert.equal(noLimits.passProbability,0); assert.equal(noLimits.floorProbability,0); assert.equal(noLimits.unresolvedProbability,1);
});

test('drawdown-limit simulation starts from recorded drawdown and uses no arbitrary default boundary', () => {
  const rows=Array.from({length:20},()=>({pnl:-10}));
  const result=simulateResampling(rows,{paths:25,horizon:5,drawdownLimit:50,startingDrawdown:20,seed:4});
  assert.equal(result.floorProbability,1);
  assert.equal(result.paths[0].steps,3);
  assert.equal(result.paths[0].maxDrawdown,50);
});

test('drawdown episodes report an unrecovered active episode', () => {
  const rows=[{date:'2027-01-01',pnl:100},{date:'2027-01-02',pnl:-40},{date:'2027-01-03',pnl:-30}];
  const episodes=drawdownEpisodes(rows);
  assert.equal(episodes.length,1); assert.equal(episodes[0].amount,70); assert.equal(episodes[0].current,true);
});
