import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeeklyDispatch, dateRangeForWeek, defaultImperialDayConfig, habitReminderEligible,
  isScheduleDue, isWithinQuietHours, localDateParts, normalizeImperialDayConfig,
  notificationCapabilityStatus, notificationDestination, normalizeDeviceNotificationPreferences, recordMementoStatus, upsertMementoJournalEntry,
} from '../src/imperialDayModel.js';

test('Imperial Day defaults are optional and preserve old and unknown workspace fields', () => {
  const defaults = defaultImperialDayConfig();
  assert.equal(defaults.discipline.enabled, false);
  assert.equal(defaults.forge.enabled, false);
  assert.equal(defaults.memento.enabled, false);
  assert.equal(defaults.nocturne.time, '22:30');
  assert.equal(defaults.dispatch.day, 0);
  const normalized = normalizeImperialDayConfig({ customField: { retained: true }, memento: { days: [], prompts: [] }, dispatch: { sectionOrder: ['forge', 'forge', 'bad'] } });
  assert.deepEqual(normalized.customField, { retained: true });
  assert.equal(normalized.discipline.privacyMode, 'inherit');
  assert.deepEqual(normalized.memento.days, []);
  assert.deepEqual(normalized.memento.prompts, []);
  assert.deepEqual(normalized.dispatch.sectionOrder, ['forge', 'discipline', 'trading', 'finance', 'objectives', 'reflection']);
  assert.equal(normalizeImperialDayConfig({ forge: { privacyMode: 'unexpected' } }).forge.privacyMode, 'inherit');
  assert.equal(normalizeImperialDayConfig({ nocturne: { privacyMode: 'personalized' } }).nocturne.privacyMode, 'personalized');
});

test('quiet hours support same-day, overnight, disabled and invalid windows', () => {
  assert.equal(isWithinQuietHours('23:30', { enabled: true, start: '22:00', end: '07:00' }), true);
  assert.equal(isWithinQuietHours('06:59', { enabled: true, start: '22:00', end: '07:00' }), true);
  assert.equal(isWithinQuietHours('12:00', { enabled: true, start: '22:00', end: '07:00' }), false);
  assert.equal(isWithinQuietHours('23:30', { enabled: false, start: '22:00', end: '07:00' }), false);
  assert.equal(isWithinQuietHours('23:30', { enabled: true, start: 'invalid', end: '07:00' }), true);
});

test('schedule due checks use the configured local weekday and exact local minute', () => {
  const schedule = { enabled: true, days: [1], time: '09:00' };
  assert.equal(isScheduleDue(schedule, new Date('2027-01-04T17:00:00Z'), 'America/Los_Angeles'), true);
  assert.equal(isScheduleDue(schedule, new Date('2027-01-04T16:59:00Z'), 'America/Los_Angeles'), false);
  assert.equal(isScheduleDue({ ...schedule, enabled: false }, new Date('2027-01-04T17:00:00Z'), 'America/Los_Angeles'), false);
});

test('local date parts follow timezone offset changes across daylight saving time', () => {
  assert.deepEqual(localDateParts(new Date('2027-03-14T09:30:00Z'), 'America/Los_Angeles'), {
    dayKey: '2027-03-14', weekday: 0, hour: 1, minute: 30, time: '01:30',
  });
  assert.deepEqual(localDateParts(new Date('2027-03-14T10:30:00Z'), 'America/Los_Angeles'), {
    dayKey: '2027-03-14', weekday: 0, hour: 3, minute: 30, time: '03:30',
  });
});

test('DISCIPLINA reminder eligibility suppresses completed and unscheduled habits', () => {
  const model = { habits: [{ id: 'h1', label: 'Read', status: 'active', trackingType: 'boolean', frequency: 'daily' }], history: { '2027-01-04': [] } };
  const schedule = { id: 'r1', enabled: true, habitId: 'h1', days: [1] };
  assert.equal(habitReminderEligible(schedule, model, '2027-01-04'), true);
  const complete = { ...model, history: { '2027-01-04': ['h1'] } };
  assert.equal(habitReminderEligible(schedule, complete, '2027-01-04'), false);
  assert.equal(habitReminderEligible({ ...schedule, days: [2] }, model, '2027-01-04'), false);
  assert.equal(habitReminderEligible({ ...schedule, habitId: 'deleted' }, model, '2027-01-04'), false);
});

test('MEMENTO uses a stable per-day journal identity and updates instead of duplicating', () => {
  const journal = [{ id: 'memento-2027-01-04', kind: 'memento', mementoDay: '2027-01-04', date: '2027-01-04', extra: 'keep', answers: { old: 'first' } }];
  const prompts = [{ id: 'p1', text: 'What went well?' }];
  const updated = upsertMementoJournalEntry(journal, '2027-01-04', { p1: 'Training' }, prompts, 'completed', '2027-01-04T20:00:00Z');
  assert.equal(updated.length, 1);
  assert.equal(updated[0].id, 'memento-2027-01-04');
  assert.equal(updated[0].extra, 'keep');
  assert.match(updated[0].text, /What went well\?\nTraining/);
  assert.equal(upsertMementoJournalEntry(updated, 'bad-date', {}, prompts).length, 1);
});

test('MEMENTO skipped state does not fabricate a journal entry and is idempotent', () => {
  const journal = [];
  let config = recordMementoStatus(defaultImperialDayConfig(), '2027-01-04', 'skipped', '2027-01-04T20:00:00Z');
  config = recordMementoStatus(config, '2027-01-04', 'skipped', '2027-01-04T20:01:00Z');
  assert.equal(journal.length, 0);
  assert.equal(config.memento.history.length, 1);
  assert.equal(config.memento.history[0].status, 'skipped');
});

test('weekly date ranges are Monday through Sunday', () => {
  assert.deepEqual(dateRangeForWeek('2027-01-06'), { startDate: '2027-01-04', endDate: '2027-01-10' });
  assert.equal(buildWeeklyDispatch({}, { startDate: '2027-01-04', endDate: '2027-01-10', syncStatus: 'pending' }).synchronizationWarning.length > 0, true);
  assert.equal(buildWeeklyDispatch({}, { startDate: '2027-01-04', endDate: '2027-01-10', syncStatus: 'saved' }).synchronizationWarning, '');
});

test('weekly report keeps trading P/L, R, payouts and expenses distinct by currency', () => {
  const report = buildWeeklyDispatch({
    name: 'Disposable Monarch',
    trades: [
      { id: 't1', entryDate: '2027-01-05', pnl: 100, realizedR: 2, currency: 'USD', strategy: 'Momentum', tags: ['breakout', 'london'], ruleStatus:'respected', checklist:{sweep:'followed',bias:'followed'} },
      { id: 't2', entryDate: '2027-01-06', pnl: -20, realizedR: -1, currency: 'EUR', tags: 'news, macro', ruleStatus:'broken', checklist:{sweep:'skipped',bias:'unknown'} },
      { id: 'outside', entryDate: '2027-01-11', pnl: 900, realizedR: 9, currency: 'USD' },
    ],
    tradingPlanner: { payoutLedger: { importedLegacy: true, payouts: [{ id: 'p1', date: '2027-01-06', amount: 300, currency: 'USD', status: 'received' }], expenses: [{ id: 'e1', date: '2027-01-07', amount: 50, currency: 'EUR' }, { id: 'e2', date: '2027-01-08', amount: 25, currency: 'USD', category: 'Evaluation purchase' }] } },
    history: { '2027-01-04': ['h1'], '2027-01-05': ['h2'] },
    forge: { weeklyPlan: {}, sessions: [{ id: 'w1', date: '2027-01-08', status: 'completed', exercises: [] }] },
    goals: { g1: { id: 'g1', title: 'Read', current: 2, target: 4, unit: 'books' } },
    journal: [], aurea: { history: [] },
  }, { startDate: '2027-01-04', endDate: '2027-01-10' });
  assert.equal(report.sections.trading.groups.length, 2);
  assert.equal(report.sections.trading.groups.find(item => item.currency === 'USD').recordedPnl, 100);
  assert.deepEqual(report.sections.trading.strategyGroups.map(item=>[item.label,item.currency,item.recordedPnl]), [['Momentum','USD',100],['Unclassified strategy','EUR',-20]]);
  assert.equal(report.sections.trading.tagGroups.length,4);
  assert.deepEqual(report.sections.trading.ruleAdherence, { evaluatedTrades:2, respected:1, broken:1, checklistFollowed:2, checklistSkipped:1, checklistEvaluated:3 });
  assert.equal(report.sections.finance.currencies.find(item => item.currency === 'USD').payouts, 300);
  assert.equal(report.sections.finance.currencies.find(item => item.currency === 'EUR').expenses, 50);
  assert.equal(report.sections.finance.currencies.find(item => item.currency === 'USD').evaluationSpending, 25);
  assert.equal(report.sections.forge.completedWorkouts, 1);
  assert.equal(report.sections.discipline.completedHabitEntries, 2);
  assert.equal(report.sections.objectives.trackedGoals[0].current, 2);
});

test('weekly dispatch reports recorded strength progression and bodyweight without inventing missing values', () => {
  const report = buildWeeklyDispatch({
    forge: {
      weeklyPlan: {},
      sessions: [
        { id: 'prior', date: '2026-12-30', status: 'completed', exercises: [{ exerciseId: 'squat', name: 'Squat', sets: [{ completed: true, actualWeightKg: 40 }] }] },
        { id: 'week-1', date: '2027-01-05', status: 'completed', exercises: [{ exerciseId: 'squat', name: 'Squat', sets: [{ completed: true, actualWeightKg: 45 }, { completed: true, actualWeightKg: null }] }] },
        { id: 'week-2', date: '2027-01-08', status: 'completed', exercises: [{ exerciseId: 'squat', name: 'Squat', sets: [{ completed: true, actualWeightKg: 50 }] }] },
      ],
      bodyweight: { history: [{ date: '2027-01-04', weightKg: null }, { date: '2027-01-06', weightKg: 82 }, { date: '2027-01-09', weightKg: 81.5 }] },
    },
  }, { startDate: '2027-01-04', endDate: '2027-01-10' });
  assert.equal(report.sections.forge.strengthEntries, 2);
  assert.deepEqual(report.sections.forge.strengthProgression, [{ id: 'squat', name: 'Squat', firstKg: 45, lastKg: 50, changeKg: 5, bestKg: 50 }]);
  assert.deepEqual(report.sections.forge.personalRecords, [{ id: 'squat', name: 'Squat', weightKg: 50 }]);
  assert.deepEqual(report.sections.forge.bodyweightProgression, { firstKg: 82, lastKg: 81.5, entries: 2 });
  const noHistory = buildWeeklyDispatch({ forge: { sessions: [{ id: 'w', date: '2027-01-05', status: 'completed', exercises: [{ id: 'x', name: 'Exercise', sets: [{ completed: true, actualWeightKg: null }] }] }] } }, { startDate: '2027-01-04', endDate: '2027-01-10' });
  assert.deepEqual(noHistory.sections.forge.strengthProgression, []);
  assert.deepEqual(noHistory.sections.forge.personalRecords, []);
  assert.equal(noHistory.sections.forge.bodyweightProgression, null);
});

test('weekly objectives include only recorded Vision Board and private Academy data', () => {
  const report = buildWeeklyDispatch({ board:[{id:'v1'},{id:'v2'}], history:{'2027-01-04':[]}}, {
    startDate:'2027-01-04', endDate:'2027-01-10',
    research:[{kind:'academy',data:{books:[{chapters:[{id:'c1'},{id:'c2',archived:true}]}],completed:['c1'],researchEntries:[{id:'r1',createdAt:'2027-01-06T12:00:00Z'},{id:'older',createdAt:'2026-12-30T12:00:00Z'}]}}],
  });
  assert.equal(report.sections.objectives.visionBoardItems,2);
  assert.deepEqual(report.sections.objectives.academy,{reviewedChapters:1,activeChapters:1,researchEntries:1});
  assert.equal(report.sections.discipline.activeDays,0);
});

test('notification status never claims delivery is configured and deep links are allowlisted', () => {
  const status = notificationCapabilityStatus({ Notification: { permission: 'granted' }, navigator: { serviceWorker: {} }, PushManager: {} });
  assert.equal(status.permission, 'granted');
  assert.equal(status.deliveryConfigured, false);
  assert.equal(notificationDestination('NOCTURNE'), 'NOCTURNE');
  assert.equal(notificationDestination('https://evil.example'), 'Imperial day');
  assert.deepEqual(normalizeDeviceNotificationPreferences({ aurea: true, forge: true, stolen: true }), {
    aurea: true, discipline: false, forge: true, memento: false, nocturne: false, dispatch: false,
  });
});
