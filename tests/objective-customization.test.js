import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignGoalToPillar, createDefaultFinancialTrackers, createDefaultGoals, createDefaultPillars,
  normalizeObjectiveWorkspace, removeFinancialTracker, removeGoal, removePillar, resolveFinancialTracker,
  moveGoal, movePillar, moveUnassignedGoal, upsertFinancialTracker, upsertGoal, upsertPillar,
} from '../src/objectiveModel.js';

function workspace() {
  return normalizeObjectiveWorkspace({ goals: createDefaultGoals(), pillars: createDefaultPillars(),
    financialTrackers: createDefaultFinancialTrackers(), tradingPlanner: { payoutLedger: { payouts: [{ id: 'p1', amount: 250, currency: 'USD' }], expenses: [] } },
    personalCode: { untouched: true } });
}

test('goal additions, edits, assignment and removal retain stable identifiers and unrelated workspace fields', () => {
  const base = workspace();
  const id = 'goal-custom-1';
  let next = upsertGoal(base, id, { title: 'Research hours', unit: 'hours', current: 3, target: 8, deadline: '2027-06-01', pillarId: 'mental' });
  assert.equal(next.goals[id].title, 'Research hours');
  assert.ok(next.pillars.find(p => p.id === 'mental').goalIds.includes(id));
  const renamed = upsertGoal(next, id, { ...next.goals[id], title: 'Focused research', pillarId: 'physical' });
  assert.equal(renamed.goals[id].title, 'Focused research');
  assert.ok(renamed.pillars.find(p => p.id === 'physical').goalIds.includes(id));
  assert.ok(!renamed.pillars.find(p => p.id === 'mental').goalIds.includes(id));
  assert.equal(removeGoal(renamed, id).goals[id], undefined);
  const removedDefault = removeGoal(base, 'savings');
  assert.ok(!removedDefault.financialTrackers.some(tracker => tracker.goalId === 'savings'));
  assert.equal(renamed.personalCode.untouched, true);
});

test('pillar creation, rename, icon editing and reorder preserve identifiers and goal assignments', () => {
  const base = workspace();
  const id = 'pillar-custom-1';
  let next = upsertPillar(base, { id, name: 'Craft', short: 'Craft', icon: 'star', motto: 'Practice.' });
  next = { ...next, pillars: assignGoalToPillar(next.pillars, 'reading', id) };
  const renamed = upsertPillar(next, { ...next.pillars.find(p => p.id === id), name: 'Scholarship', icon: 'book' });
  assert.equal(renamed.pillars.find(p => p.id === id).id, id);
  assert.equal(renamed.pillars.find(p => p.id === id).name, 'Scholarship');
  assert.equal(renamed.pillars.find(p => p.id === id).icon, 'book');
  const moved = movePillar(renamed.pillars, id, -1);
  assert.equal(moved[renamed.pillars.indexOf(renamed.pillars.find(p => p.id === id)) - 1]?.id, id);
  assert.deepEqual(movePillar(moved, id, 1), renamed.pillars);
});

test('removing a pillar either reassigns goals or leaves them unassigned without deleting them', () => {
  const base = workspace();
  const mental = base.pillars.find(p => p.id === 'mental');
  const goal = base.goals.reading;
  const reassigned = removePillar(base, 'mental', 'physical');
  assert.equal(reassigned.goals.reading, goal);
  assert.ok(reassigned.pillars.find(p => p.id === 'physical').goalIds.includes('reading'));
  assert.ok(!reassigned.pillars.some(p => p.id === 'mental'));
  const unassigned = removePillar(base, 'mental', '');
  assert.equal(unassigned.goals.reading, goal);
  assert.ok(!unassigned.pillars.some(p => p.goalIds.includes('reading')));
  assert.ok(mental.goalIds.includes('reading'));
});

test('goal ordering is scoped to one pillar and boundaries are stable', () => {
  const base = workspace();
  const original = base.pillars.find(p => p.id === 'mental').goalIds;
  const moved = moveGoal(base.pillars, 'mental', original[1], -1);
  assert.deepEqual(moved.find(p => p.id === 'mental').goalIds.slice(0, 2), [original[1], original[0]]);
  assert.deepEqual(moved.find(p => p.id === 'physical').goalIds, base.pillars.find(p => p.id === 'physical').goalIds);
  assert.deepEqual(moveGoal(moved, 'mental', original[1], -1), moved);
  const unassigned = upsertGoal(base, 'u1', { title: 'One', pillarId: '' });
  const unassignedTwo = upsertGoal(unassigned, 'u2', { title: 'Two', pillarId: '' });
  assert.deepEqual(moveUnassignedGoal(unassignedTwo.unassignedGoalIds, 'u2', -1), ['u2', 'u1']);
});

test('financial tracker edits are separate from transactions and linked trackers use their goal as one source of truth', () => {
  const base = workspace();
  const ledgerBefore = structuredClone(base.tradingPlanner);
  const linked = upsertFinancialTracker(base, 'telemetry-savings', { title: 'Emergency reserve', unit: 'EUR', current: 1200, target: 5000, deadline: '2027-12-31' });
  assert.deepEqual(linked.tradingPlanner, ledgerBefore);
  assert.equal(linked.goals.savings.current, 1200);
  assert.equal(linked.financialTrackers[0].title, 'Emergency reserve');
  assert.deepEqual(resolveFinancialTracker(linked, linked.financialTrackers[0]).target, 5000);
  const custom = upsertFinancialTracker(linked, 'custom-fund', { title: 'Household buffer', unit: 'CAD', current: 90, target: 250 });
  assert.equal(custom.financialTrackers.at(-1).current, 90);
  assert.deepEqual(custom.tradingPlanner, ledgerBefore);
  const removed = removeFinancialTracker(custom, 'custom-fund');
  assert.ok(!removed.financialTrackers.some(item => item.id === 'custom-fund'));
  const removedLinked = removeFinancialTracker(linked, 'telemetry-savings');
  assert.equal(removedLinked.goals.savings.current, 1200);
  assert.deepEqual(removed.tradingPlanner, ledgerBefore);
});

test('empty pillar and telemetry arrays persist instead of restoring defaults', () => {
  const base = workspace();
  const next = normalizeObjectiveWorkspace({ ...base, goals: {}, pillars: [], financialTrackers: [] });
  assert.deepEqual(next.goals, {});
  assert.deepEqual(next.pillars, []);
  assert.deepEqual(next.financialTrackers, []);
});

test('empty goal state can retain unassigned custom goals without inventing pillars', () => {
  const base = normalizeObjectiveWorkspace({ goals: { personal: { id: 'personal', title: 'My goal', current: null, target: 4, unit: 'books' } }, pillars: [] });
  assert.deepEqual(base.pillars, []);
  assert.equal(base.goals.personal.title, 'My goal');
  assert.equal(base.goals.personal.target, 4);
});
