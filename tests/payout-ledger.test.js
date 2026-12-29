import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addEventTransactions, deleteLedgerRecord, formatLedgerAmount, getPayoutLedgerAnalytics,
  normalizePayoutLedger, persistPayoutLedger, renamePayoutFirm, upsertLedgerRecord,
} from '../src/payoutLedgerModel.js';

test('legacy Planner and Prop Firm payout and fee records migrate once without fabricated entries', () => {
  const planner = { accounts: ['Lucid 1'], payouts: [{ id: 'old-payout', account: 'Lucid 1', amount: 3000, date: '2027-01-10' }] };
  const events = [
    { id: 'event-1', firm: 'Lucid', account: 'Funded A', opened: '2027-01-02', payout: 500, evaluationFee: 100, activationFee: 200 },
    { id: 'event-2', firm: 'Lucid', account: 'Eval B', opened: '2027-01-03', payout: '', evaluationFee: '', activationFee: '' },
  ];
  const initial = normalizePayoutLedger(planner, events);
  assert.equal(initial.payouts.length, 2);
  assert.equal(initial.expenses.length, 2);
  assert.equal(initial.firms.length, 1);
  assert.equal(initial.payouts.find(item => item.id === 'old-payout').firmId, '');
  assert.equal(initial.payouts.filter(item => item.amount === 0).length, 0);
  const saved = persistPayoutLedger(planner, initial);
  const readAgain = normalizePayoutLedger(saved, [...events, { id: 'later', firm: 'Different firm', payout: 900 }]);
  assert.equal(readAgain.payouts.length, 2);
  assert.equal(readAgain.expenses.length, 2);
  assert.equal(readAgain.firms.length, 1);
});

test('multi-firm account ledger calculates received, pending, expenses, net and currency separately', () => {
  let ledger = normalizePayoutLedger({ payoutLedger: { importedLegacy: true, firms: [{ id: 'lucid', name: 'Lucid' }, { id: 'apex', name: 'Apex' }], accounts: [
    { id: 'funded-a', firmId: 'lucid', label: 'Lucid funded A', kind: 'funded' },
    { id: 'eval-b', firmId: 'lucid', label: 'Lucid eval B', kind: 'evaluation' },
  ], payouts: [], expenses: [] } });
  ledger = upsertLedgerRecord(ledger, 'payouts', { id: 'p1', firmId: 'lucid', firmName: 'Lucid', accountId: 'funded-a', accountLabel: 'Lucid funded A', amount: 3000, currency: 'USD', date: '2027-01-10', status: 'received' });
  ledger = upsertLedgerRecord(ledger, 'payouts', { id: 'p2', firmId: 'lucid', firmName: 'Lucid', accountId: 'funded-a', accountLabel: 'Lucid funded A', amount: 1500, currency: 'USD', date: '2027-02-10', status: 'received' });
  ledger = upsertLedgerRecord(ledger, 'payouts', { id: 'p3', firmId: 'apex', firmName: 'Apex', amount: 250, currency: 'EUR', date: '2027-02-11', status: 'pending' });
  ledger = upsertLedgerRecord(ledger, 'expenses', { id: 'e1', firmId: 'lucid', firmName: 'Lucid', accountId: 'eval-b', accountLabel: 'Lucid eval B', amount: 200, currency: 'USD', date: '2027-02-12', category: 'Activation fee' });
  const analytics = getPayoutLedgerAnalytics(ledger, new Date('2027-02-15T12:00:00'));
  const usd = analytics.currencies.find(item => item.currency === 'USD');
  const eur = analytics.currencies.find(item => item.currency === 'EUR');
  assert.equal(usd.totalReceived, 4500);
  assert.equal(usd.net, 4300);
  assert.equal(usd.payoutCount, 2);
  assert.equal(usd.averagePayout, 2250);
  assert.equal(usd.largestPayout, 3000);
  assert.equal(usd.monthReceived, 1500);
  assert.equal(usd.yearReceived, 4500);
  assert.equal(usd.byFirm.find(item => item.name === 'Lucid').accounts.find(item => item.name === 'Lucid funded A').received, 4500);
  assert.equal(eur.totalReceived, 0);
  assert.equal(eur.pending, 250);
  assert.equal(analytics.totalTransactions, 4);
});

test('corrections replace by ID and confirmed deletes do not restore legacy source records', () => {
  const source = { payouts: [{ id: 'old', account: 'Unassigned', amount: 40, date: '2027-01-01' }] };
  let ledger = normalizePayoutLedger(source);
  ledger = upsertLedgerRecord(ledger, 'payouts', { id: 'old', accountLabel: 'Unassigned', amount: 45, currency: 'USD', date: '2027-01-02', status: 'received' });
  assert.equal(ledger.payouts.length, 1);
  assert.equal(ledger.payouts[0].amount, 45);
  ledger = deleteLedgerRecord(ledger, 'payouts', 'old');
  const stored = persistPayoutLedger(source, ledger);
  assert.equal(normalizePayoutLedger(stored).payouts.length, 0);
});

test('adding a Prop Firm event creates independent ledger entries once', () => {
  let ledger = normalizePayoutLedger({ payoutLedger: { importedLegacy: true, firms: [] } });
  const event = { id: 'evt-2', firm: 'Lucid', account: 'Funded', opened: '2027-03-01', payout: '1500', evaluationFee: '100', activationFee: '200' };
  ledger = addEventTransactions(ledger, event);
  ledger = addEventTransactions(ledger, event);
  assert.equal(ledger.payouts.length, 1);
  assert.equal(ledger.expenses.length, 2);
  assert.equal(getPayoutLedgerAnalytics(ledger).currencies[0].net, 1200);
});

test('currency display never combines unlike currency codes', () => {
  assert.match(formatLedgerAmount(1250, 'USD'), /\$|USD/);
  assert.match(formatLedgerAmount(1250, 'EUR'), /€|EUR/);
  assert.match(formatLedgerAmount(12, 'bad'), /BAD/);
});


test('renaming a firm preserves identifiers and every financial value while analytics use the new name', () => {
  const ledger = normalizePayoutLedger({ payoutLedger: { importedLegacy: true, firms: [
    { id: 'firm-lucid-stable', name: 'Lucid', currency: 'USD' }, { id: 'firm-apex-stable', name: 'Apex' },
  ], accounts: [{ id: 'funded-lucid', firmId: 'firm-lucid-stable', label: 'Funded A', kind: 'funded' }], payouts: [
    { id: 'payout-1', firmId: 'firm-lucid-stable', firmName: 'Lucid', accountId: 'funded-lucid', accountLabel: 'Funded A', amount: 3000, currency: 'USD', date: '2027-01-02', status: 'received' },
  ], expenses: [{ id: 'expense-1', firmId: 'firm-lucid-stable', firmName: 'Lucid', accountId: 'funded-lucid', amount: 200, currency: 'USD', date: '2027-01-03', category: 'Activation fee' }] } });
  const before = getPayoutLedgerAnalytics(ledger);
  const renamed = renamePayoutFirm(ledger, 'firm-lucid-stable', 'Lucid Trading');
  const after = getPayoutLedgerAnalytics(renamed);
  assert.equal(renamed.firms[0].id, 'firm-lucid-stable');
  assert.equal(renamed.accounts[0].firmId, 'firm-lucid-stable');
  assert.deepEqual(renamed.payouts.map(({ id, amount, currency, date, status, firmId, firmName }) => ({ id, amount, currency, date, status, firmId, firmName })), [
    { id: 'payout-1', amount: 3000, currency: 'USD', date: '2027-01-02', status: 'received', firmId: 'firm-lucid-stable', firmName: 'Lucid Trading' },
  ]);
  assert.equal(renamed.expenses[0].amount, ledger.expenses[0].amount);
  assert.equal(renamed.expenses[0].date, ledger.expenses[0].date);
  assert.equal(after.currencies[0].totalReceived, before.currencies[0].totalReceived);
  assert.equal(after.currencies[0].totalExpenses, before.currencies[0].totalExpenses);
  assert.equal(after.currencies[0].byFirm.find(firm => firm.id === 'firm-lucid-stable').name, 'Lucid Trading');
  assert.equal(renamePayoutFirm(ledger, 'firm-lucid-stable', 'Apex'), ledger);
});
