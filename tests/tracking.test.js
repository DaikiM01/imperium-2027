import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pillars, initialGoals, dayKey, shiftDay, periodKey, streak, goalProgress,
} from '../src/data.js';

test('six pillars have unique trackers and no invented current values', () => {
  assert.equal(pillars.length, 6);
  const ids = pillars.flatMap(p => p.goals.map(([id]) => id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(Object.values(initialGoals).every(goal => goal.current === null));
  assert.equal(initialGoals.debt.target, 25000);
  assert.equal(initialGoals.tuition.target, 200000);
  assert.equal(initialGoals.savings.target, null);
});

test('progress distinguishes missing values, zero and completed targets', () => {
  assert.equal(goalProgress({ current: null, target: 100 }), null);
  assert.equal(goalProgress({ current: 0, target: 100 }), 0);
  assert.equal(goalProgress({ current: 99.9, target: 100 }), 99);
  assert.equal(goalProgress({ current: 110, target: 100 }), 100);
  assert.equal(goalProgress({ current: 10, target: null }), null);
});

test('review periods and day shifts cross calendar boundaries', () => {
  assert.equal(shiftDay('2027-01-01', -1), '2026-12-31');
  assert.equal(periodKey('weekly', '2027-01-01'), '2026-12-28');
  assert.equal(periodKey('monthly', '2027-01-01'), '2027-01');
});

test('streaks count consecutive days and allow an unfinished today', () => {
  const today = dayKey(), yesterday = shiftDay(today, -1);
  const history = { [today]: ['gym'], [yesterday]: ['gym', 'read'], [shiftDay(today, -2)]: ['read'] };
  assert.equal(streak(history, 'gym'), 2);
  assert.equal(streak(history, 'read'), 2);
  assert.equal(streak(history), 3);
  assert.equal(streak(history, 'missing'), 0);
});
