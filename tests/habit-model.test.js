import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustHabitValue, dailyHabitSummary, deleteHabit, habitPeriodSummary, habitQualifies, habitStreak, normalizeHabit, reorderHabit, restoreDeletedHabit, saveHabit, setHabitCompletion, setHabitStatus, toggleHabitCompletion } from '../src/habitModel.js';

const base = { habits: [normalizeHabit({ id: 'gym', label: 'Gym' }), normalizeHabit({ id: 'read', label: 'Read' })], history: { '2027-01-01': ['read'] } };

test('habit creation and editing preserve identity and existing completion history', () => {
  const created = saveHabit(base, { label: 'Study', category: 'Medical studies', trackingType: 'duration', target: 40, unit: 'minutes' });
  const item = created.habits.at(-1);
  assert.equal(item.trackingType, 'duration');
  const edited = saveHabit(created, { ...item, label: 'Deep study', target: 60 }, item.id);
  assert.equal(edited.habits.at(-1).label, 'Deep study');
  assert.deepEqual(edited.history, base.history);
});

test('numeric habit logs count only when the configured target is reached', () => {
  let model = saveHabit(base, { id: 'water', label: 'Water', trackingType: 'number', target: 8, unit: 'cups' });
  model = setHabitCompletion(model, 'water', '2027-01-02', 6);
  assert.equal(habitQualifies(model.history, model.habitValues, '2027-01-02', model.habits.at(-1)), false);
  model = setHabitCompletion(model, 'water', '2027-01-02', 8);
  assert.equal(habitQualifies(model.history, model.habitValues, '2027-01-02', model.habits.at(-1)), true);
});

test('habit pause, archive, restore and reorder are isolated to the selected habit', () => {
  let model = setHabitStatus(base, 'gym', 'paused');
  assert.equal(model.habits[0].status, 'paused');
  model = setHabitStatus(model, 'gym', 'archived');
  assert.equal(model.habits[0].status, 'archived');
  model = setHabitStatus(model, 'gym', 'active');
  model = reorderHabit(model, 'read', -1);
  assert.equal(model.habits[0].id, 'read');
  assert.deepEqual(model.history, base.history);
});

test('deleting one habit removes only its own values and undo restores those values', () => {
  const model = { ...base, habits: base.habits, history: { '2027-01-01': ['gym', 'read'] }, habitValues: { '2027-01-01': { gym: true, read: true } } };
  const deleted = deleteHabit(model, 'gym');
  assert.deepEqual(deleted.history['2027-01-01'], ['read']);
  assert.equal(deleted.habitValues['2027-01-01'].read, true);
  const undone = restoreDeletedHabit(deleted, { habit: model.habits[0], completed: { '2027-01-01': true }, values: { '2027-01-01': true } });
  assert.ok(undone.habits.some(item => item.id === 'gym'));
  assert.deepEqual(undone.history['2027-01-01'], ['read', 'gym']);
});

test('daily, weekly and monthly completion summaries have honest empty states', () => {
  const model = { habits: [{ id: 'walk', label: 'Walk', status: 'active', frequency: 'daily' }, { id: 'class', label: 'Class', status: 'active', frequency: 'weekly', weeklyTarget: 2 }], history: { '2027-01-04': ['walk', 'class'], '2027-01-05': ['class'] } };
  assert.equal(habitPeriodSummary(model, '2027-01-04', 'day').percent, 100);
  assert.equal(habitPeriodSummary(model, '2027-01-04', 'week').percent, 33);
  assert.equal(habitPeriodSummary({ habits: [] }, '2027-01-04', 'month').percent, null);
});

test('streaks expose current and longest histories without changing unrelated records', () => {
  const model = { habits: [{ id: 'read', label: 'Read' }], history: { '2027-01-01': ['read'], '2027-01-02': ['read'], '2027-01-03': ['read'] } };
  assert.deepEqual(habitStreak(model, 'read', '2027-01-03'), { current: 3, longest: 3 });
  assert.equal(model.history['2027-01-03'][0], 'read');
});


test('daily command center summary only counts scheduled active habits and supports numeric progress', () => {
  const model = {
    habits: [
      { id: 'done', label: 'Walk', trackingType: 'boolean', frequency: 'daily' },
      { id: 'minutes', label: 'Read', trackingType: 'duration', target: 20, unit: 'minutes', frequency: 'daily' },
      { id: 'paused', label: 'Paused', status: 'paused', frequency: 'daily' },
      { id: 'monday', label: 'Weekly review', frequency: 'custom', weekdays: [1] },
    ], history: { '2026-06-02': ['done'] }, habitValues: { '2026-06-02': { minutes: 12 } },
  };
  const summary = dailyHabitSummary(model, '2026-06-02');
  assert.deepEqual(summary.habits.map(h => h.id), ['done', 'minutes']);
  assert.equal(summary.completed, 1);
  assert.equal(summary.total, 2);
  assert.equal(summary.percent, 50);
  assert.deepEqual(dailyHabitSummary({ habits: [] }, '2026-06-02'), { habits: [], completed: 0, total: 0, percent: null });
});

test('binary habit completion can be toggled through the shared model and reversed', () => {
  const habit = normalizeHabit({ id: 'focus', label: 'Focus', trackingType: 'boolean' });
  const base = { habits: [habit], history: {}, habitValues: {} };
  const completed = toggleHabitCompletion(base, 'focus', '2027-01-08');
  assert.equal(habitQualifies(completed.history, completed.habitValues, '2027-01-08', habit), true);
  const undone = toggleHabitCompletion(completed, 'focus', '2027-01-08');
  assert.equal(habitQualifies(undone.history, undone.habitValues, '2027-01-08', habit), false);
});

test('numeric habit controls adjust progress without toggling and only qualify at target', () => {
  const habit = normalizeHabit({ id: 'pages', label: 'Reading', trackingType: 'number', target: 20, unit: 'pages' });
  const base = { habits: [habit], history: {}, habitValues: {} };
  const started = adjustHabitValue(base, 'pages', '2027-01-08', 1, 5);
  assert.equal(started.habitValues['2027-01-08'].pages, 5);
  assert.equal(habitQualifies(started.history, started.habitValues, '2027-01-08', habit), false);
  const reached = adjustHabitValue(started, 'pages', '2027-01-08', 3, 5);
  assert.equal(reached.habitValues['2027-01-08'].pages, 20);
  assert.equal(habitQualifies(reached.history, reached.habitValues, '2027-01-08', habit), true);
  const undone = setHabitCompletion(reached, 'pages', '2027-01-08', 0);
  assert.equal(habitQualifies(undone.history, undone.habitValues, '2027-01-08', habit), false);
  assert.equal(toggleHabitCompletion(undone, 'pages', '2027-01-08'), undone);
});
