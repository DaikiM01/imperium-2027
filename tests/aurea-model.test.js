import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aureaDateParts, aureaScheduleState, aureaTimeZone, defaultAureaConfig,
  normalizeAureaConfig, recordAureaHistory, removeAureaHistoryEntry,
  selectAureaDailyCode, selectAureaVoiceProfile,
} from '../src/aureaModel.js';

const codes = [
  { id: 'c1', title: 'First', quote: 'A first principle.', description: 'Meaning one.', author: 'Author One' },
  { id: 'c2', title: 'Second', quote: 'A second principle.', description: '', author: '' },
  { id: 'c3', title: 'Third', quote: 'A third principle.' },
];

test('AUREA settings normalize safely and preserve unknown saved fields', () => {
  const value = normalizeAureaConfig({ enabled: true, customFutureField: { retained: true }, modeDurationMs: 99999, notification: { enabled: true, timezoneMode: 'fixed', timezone: 'Asia/Tokyo' } });
  assert.equal(value.enabled, true);
  assert.equal(value.modeDurationMs, 15000);
  assert.equal(value.customFutureField.retained, true);
  assert.equal(value.notification.timezone, 'Asia/Tokyo');
  assert.equal(value.notification.enabled, true);
});

test('AUREA local day and weekday follow configured IANA timezones across day boundaries', () => {
  const instant = new Date('2027-01-02T04:30:00.000Z');
  assert.equal(aureaDateParts(instant, 'America/Los_Angeles').dayKey, '2027-01-01');
  assert.equal(aureaDateParts(instant, 'America/Los_Angeles').weekday, 5);
  assert.equal(aureaDateParts(instant, 'Asia/Tokyo').dayKey, '2027-01-02');
  assert.equal(aureaTimeZone({ timezoneMode: 'fixed', timezone: 'Asia/Tokyo' }, 'America/Los_Angeles'), 'Asia/Tokyo');
});

test('AUREA schedule uses configured local time, weekday, late cutoff, and disabled state', () => {
  const base = { ...defaultAureaConfig, enabled: true, timezoneMode: 'fixed', timezone: 'America/New_York', morningTime: '08:00', days: [0,1,2,3,4,5,6] };
  assert.equal(aureaScheduleState(base, new Date('2027-03-14T11:59:00Z')).due, false);
  assert.equal(aureaScheduleState(base, new Date('2027-03-14T12:00:00Z')).due, true);
  assert.equal(aureaScheduleState({ ...base, lateBehavior: 'skip', lateCutoff: '10:00' }, new Date('2027-03-14T15:00:00Z')).due, false);
  assert.equal(aureaScheduleState({ ...base, days: [1] }, new Date('2027-03-14T13:00:00Z')).due, false);
  assert.equal(aureaScheduleState({ ...base, enabled: false }, new Date('2027-03-14T13:00:00Z')).due, false);
});

test('DST transition changes local wall time without breaking the ritual day key', () => {
  const before = aureaDateParts(new Date('2027-03-14T06:59:00Z'), 'America/New_York');
  const after = aureaDateParts(new Date('2027-03-14T07:00:00Z'), 'America/New_York');
  assert.equal(before.dayKey, '2027-03-14');
  assert.equal(after.dayKey, '2027-03-14');
  assert.equal(before.minutes, 119);
  assert.equal(after.minutes, 180);
});

test('random daily code is deterministic per account/day and avoids the prior day when possible', () => {
  const config = { ...defaultAureaConfig, rotationMethod: 'random' };
  const today = selectAureaDailyCode(config, codes, 'account-a', '2027-01-05');
  const repeat = selectAureaDailyCode(config, codes, 'account-a', '2027-01-05');
  const tomorrow = selectAureaDailyCode(config, codes, 'account-a', '2027-01-06');
  assert.equal(today.codeId, repeat.codeId);
  assert.notEqual(today.codeId, tomorrow.codeId);
  assert.notEqual(selectAureaDailyCode(config, codes, 'account-b', '2027-01-05').codeId, '');
});

test('sequential, fixed, manual, selected, and favorite code pools use stable IDs', () => {
  const sequential = { ...defaultAureaConfig, rotationMethod: 'sequential' };
  assert.notEqual(selectAureaDailyCode(sequential, codes, 'a', '2027-01-01').codeId, selectAureaDailyCode(sequential, codes, 'a', '2027-01-02').codeId);
  assert.equal(selectAureaDailyCode({ ...defaultAureaConfig, rotationMethod: 'fixed', fixedCodeId: 'missing' }, codes, 'a', '2027-01-01').codeId, 'c1');
  assert.equal(selectAureaDailyCode({ ...defaultAureaConfig, rotationMethod: 'manual' }, codes, 'a', '2027-01-01', { codeId: 'c2' }).codeId, 'c2');
  assert.deepEqual(selectAureaDailyCode({ ...defaultAureaConfig, selectionScope: 'selected', eligibleCodeIds: ['c3'] }, codes, 'a', '2027-01-01').snapshot.id, 'c3');
  assert.deepEqual(selectAureaDailyCode({ ...defaultAureaConfig, selectionScope: 'favorites', favoriteCodeIds: ['c2'] }, codes, 'a', '2027-01-01').snapshot.id, 'c2');
});

test('same-day eligible-code changes replace an unrevealed missing code, while a revealed snapshot stays intact', () => {
  const initial = selectAureaDailyCode(defaultAureaConfig, codes, 'account-a', '2027-02-01');
  const config = { ...defaultAureaConfig, dailySelection: initial };
  const remaining = codes.filter(code => code.id !== initial.codeId);
  const replacement = selectAureaDailyCode(config, remaining, 'account-a', '2027-02-01');
  assert.ok(remaining.some(code => code.id === replacement.codeId));
  const revealedConfig = { ...config, dailySelection: { ...initial, revealedAt: '2027-02-01T08:01:00Z' } };
  assert.deepEqual(selectAureaDailyCode(revealedConfig, remaining, 'account-a', '2027-02-01'), revealedConfig.dailySelection);
});

test('empty pool does not freeze a later same-day code and never fabricates text', () => {
  const empty = selectAureaDailyCode(defaultAureaConfig, [], 'a', '2027-01-01');
  const later = selectAureaDailyCode({ ...defaultAureaConfig, dailySelection: empty }, codes, 'a', '2027-01-01');
  assert.equal(empty.snapshot, null);
  assert.ok(codes.some(code => code.id === later.codeId));
});

test('history transitions preserve selected snapshots and removal leaves Personal Code records alone', () => {
  const selection = selectAureaDailyCode(defaultAureaConfig, codes, 'a', '2027-01-01');
  let config = recordAureaHistory({ ...defaultAureaConfig, dailySelection: selection }, { dayKey: '2027-01-01', status: 'started', selection, at: 'start' });
  config = recordAureaHistory(config, { dayKey: '2027-01-01', status: 'revealed', selection, at: 'reveal' });
  config = recordAureaHistory(config, { dayKey: '2027-01-01', status: 'completed', selection, at: 'complete' });
  assert.equal(config.history[0].status, 'completed');
  assert.equal(config.history[0].snapshot.quote, selection.snapshot.quote);
  const removed = removeAureaHistoryEntry(config, '2027-01-01');
  assert.equal(removed.history.length, 0);
  assert.equal(codes.length, 3);
});

test('reopening an already revealed day does not downgrade its saved history status', () => {
  const selection = selectAureaDailyCode(defaultAureaConfig, codes, 'a', '2027-01-01');
  let config = recordAureaHistory({ ...defaultAureaConfig, dailySelection: { ...selection, revealedAt: 'revealed' } }, { dayKey: '2027-01-01', status: 'revealed', selection, at: 'revealed' });
  config = recordAureaHistory(config, { dayKey: '2027-01-01', status: 'started', selection, at: 'reopened' });
  assert.equal(config.history[0].status, 'revealed');
});

test('voice mode selection is account/day stable and respects available private voice profiles', () => {
  const voice = { bank: { masculine: [{ id: 'm1', audioId: 'audio-m' }], feminine: [{ id: 'f1', cloudPath: 'private/f' }] } };
  const config = { ...defaultAureaConfig, voiceMode: 'random' };
  const first = selectAureaVoiceProfile(config, voice, 'account-a', '2027-01-01');
  assert.equal(first, selectAureaVoiceProfile(config, voice, 'account-a', '2027-01-01'));
  assert.ok(['masculine','feminine'].includes(first));
  assert.equal(selectAureaVoiceProfile({ ...config, voiceMode: 'silent' }, voice, 'a', '2027-01-01'), 'silent');
});
