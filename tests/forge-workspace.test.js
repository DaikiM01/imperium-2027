import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import {
  FORGE_DAYS, copyForgeDay, createForgeWorkspace, finishForgeWorkout, forgePersonalRecord,
  fromKg, lbToKg, movePhysiqueImage, movePlanExercise, normalizeForgeWorkspace, startForgeWorkout,
  removeStrengthTarget, renameStrengthTarget, toKg, updateWorkoutSet, upsertForgeJournal, upsertPhysiqueImage,
  upsertPlanExercise, upsertStrengthTarget,
} from '../src/forgeModel.js';

let vite, Forge, navGroups, NavigationGroups, Nocturne;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ Forge } = await vite.ssrLoadModule('/src/Forge.jsx'));
  ({ navGroups } = await vite.ssrLoadModule('/src/Views.jsx'));
  ({ NavigationGroups } = await vite.ssrLoadModule('/src/Navigation.jsx'));
  ({ Nocturne } = await vite.ssrLoadModule('/src/Nocturne.jsx'));
});
after(async () => { await vite?.close(); });

test('empty Forge workspace is backward-compatible and contains no invented training results', () => {
  const forge = normalizeForgeWorkspace(undefined);
  assert.deepEqual(Object.keys(forge.weeklyPlan), FORGE_DAYS.map(([id]) => id));
  assert.equal(forge.sessions.length, 0);
  assert.equal(forge.strengthTargets.length, 0);
  assert.equal(forge.bodyweight.currentKg, null);
  assert.equal(forge.quote, 'Forge yourself into someone your former self could never imagine.');
});

test('normalization preserves saved and unknown fields, identifiers, actual sessions and account content', () => {
  const prior = { untouchedPrivateField: { preserved: true }, weeklyPlan: { monday: { id: 'day-kept', title: 'Push', exercises: [{ id: 'ex-kept', name: 'Press', setCount: 3 }] } },
    sessions: [{ id: 'session-kept', status: 'completed', date: '2027-01-01', exercises: [{ id: 'session-ex', exerciseId: 'ex-kept', sets: [{ id: 'set-kept', completed: true, actualWeightKg: 72.5, actualReps: 6 }] }] }],
    physiqueImages: [{ id: 'picture-kept', title: 'Vision', picture: 'data:image/jpeg;base64,private' }], journal: [{ id: 'journal-kept', notes: 'saved' }] };
  const normalized = normalizeForgeWorkspace(prior);
  assert.deepEqual(normalized.untouchedPrivateField, { preserved: true });
  assert.equal(normalized.weeklyPlan.monday.id, 'day-kept');
  assert.equal(normalized.weeklyPlan.monday.exercises[0].id, 'ex-kept');
  assert.equal(normalized.sessions[0].id, 'session-kept');
  assert.equal(normalized.sessions[0].exercises[0].sets[0].actualWeightKg, 72.5);
  assert.equal(normalized.physiqueImages[0].picture, 'data:image/jpeg;base64,private');
  assert.equal(normalized.journal[0].notes, 'saved');
});

test('weekly routines can be edited, reordered, copied, duplicated, and snapshots preserve history', () => {
  let forge = createForgeWorkspace();
  forge = upsertPlanExercise(forge, 'monday', { id: 'squat', name: 'Squat', setCount: 2, reps: 5, workingWeightKg: 80 });
  forge = upsertPlanExercise(forge, 'monday', { id: 'press', name: 'Press', setCount: 3, reps: 8 });
  const squat = forge.weeklyPlan.monday.exercises.find(item => item.id === 'squat');
  forge = upsertPlanExercise(forge, 'monday', { ...squat, id: 'squat-copy', name: `${squat.name} · copy` });
  forge = movePlanExercise(forge, 'monday', 'press', -1);
  assert.deepEqual(forge.weeklyPlan.monday.exercises.map(item => item.id), ['press', 'squat', 'squat-copy']);
  forge = copyForgeDay(forge, 'monday', 'friday');
  assert.equal(forge.weeklyPlan.friday.title, '');
  assert.deepEqual(forge.weeklyPlan.friday.exercises.map(item => item.name), ['Press', 'Squat', 'Squat · copy']);
  const started = startForgeWorkout(forge, 'monday', '2027-01-11', 1000, 'training-one');
  const historicalWeight = started.session.exercises.find(item => item.exerciseId === 'squat').plannedWeightKg;
  const edited = upsertPlanExercise(started.forge, 'monday', { ...started.forge.weeklyPlan.monday.exercises.find(item => item.id === 'squat'), workingWeightKg: 100 });
  assert.equal(edited.sessions[0].exercises.find(item => item.exerciseId === 'squat').plannedWeightKg, historicalWeight);
  assert.equal(edited.weeklyPlan.monday.exercises.find(item => item.id === 'squat').workingWeightKg, 100);
});

test('actual set entries, partial completion and PRs only use completed session results', () => {
  let forge = createForgeWorkspace();
  forge = upsertPlanExercise(forge, 'monday', { id: 'deadlift', name: 'Deadlift', setCount: 2, reps: 3, workingWeightKg: 100 });
  const { forge: started } = startForgeWorkout(forge, 'monday', '2027-01-11', 1000, 'training-two');
  const session = started.sessions[0], exercise = session.exercises[0], set = exercise.sets[0];
  let logged = updateWorkoutSet(started, session.id, exercise.id, set.id, { actualWeightKg: 105, actualReps: 3, completed: true });
  assert.equal(forgePersonalRecord(logged, 'deadlift'), null);
  logged = finishForgeWorkout(logged, session.id, 'partial', 2000);
  assert.equal(forgePersonalRecord(logged, 'deadlift'), null);
  logged = { ...logged, sessions: logged.sessions.map(item => item.id === session.id ? { ...item, status: 'completed' } : item) };
  assert.equal(forgePersonalRecord(logged, 'deadlift').weightKg, 105);
});

test('kilogram and pound views round-trip through one canonical kilogram value', () => {
  const kg = lbToKg(225);
  assert.ok(Math.abs(toKg(fromKg(kg, 'lb'), 'lb') - kg) < 1e-10);
  assert.ok(Math.abs(toKg(100, 'kg') - 100) < 1e-10);
});

test('strength edits preserve an existing tracker identifier when linked from an exercise', () => {
  let forge = createForgeWorkspace();
  forge = upsertStrengthTarget(forge, { id: 'tracker-stable', exerciseId: 'squat-template', name: 'Squat' });
  forge = upsertStrengthTarget(forge, { id: 'squat-template', exerciseId: 'squat-template', name: 'Back squat', currentKg: 85 });
  assert.equal(forge.strengthTargets.length, 1);
  assert.equal(forge.strengthTargets[0].id, 'tracker-stable');
  assert.equal(forge.strengthTargets[0].name, 'Back squat');
  assert.equal(forge.strengthTargets[0].currentKg, 85);
});

test('renaming a strength tracker preserves IDs, routine links, completed sets and personal records', () => {
  let forge = createForgeWorkspace();
  forge = upsertPlanExercise(forge, 'monday', { id: 'exercise-stable', name: 'Back squat', workingWeightKg: 90 });
  forge = upsertStrengthTarget(forge, { id: 'tracker-stable', exerciseId: 'exercise-stable', name: 'Back squat', currentKg: 90, targetKg: 120, incrementKg: 2.5, rangeMinKg: 20, rangeMaxKg: 180, notes: 'Keep form strict' });
  const started = startForgeWorkout(forge, 'monday', '2027-01-12', 1000, 'session-stable');
  const session = started.session, exercise = session.exercises[0], set = exercise.sets[0];
  let complete = updateWorkoutSet(started.forge, session.id, exercise.id, set.id, { actualWeightKg: 95, actualReps: 5, completed: true });
  complete = finishForgeWorkout(complete, session.id, 'completed', 2000);
  const renamed = renameStrengthTarget(complete, 'tracker-stable', 'Barbell squat');
  assert.equal(renamed.strengthTargets[0].id, 'tracker-stable');
  assert.equal(renamed.strengthTargets[0].exerciseId, 'exercise-stable');
  assert.equal(renamed.strengthTargets[0].name, 'Barbell squat');
  assert.deepEqual(
    [renamed.strengthTargets[0].currentKg, renamed.strengthTargets[0].targetKg, renamed.strengthTargets[0].incrementKg, renamed.strengthTargets[0].rangeMinKg, renamed.strengthTargets[0].rangeMaxKg, renamed.strengthTargets[0].notes],
    [90, 120, 2.5, 20, 180, 'Keep form strict'],
  );
  assert.equal(renamed.weeklyPlan.monday.exercises[0].id, 'exercise-stable');
  assert.equal(renamed.weeklyPlan.monday.exercises[0].name, 'Barbell squat');
  assert.equal(renamed.sessions[0].exercises[0].name, 'Back squat');
  assert.equal(renamed.sessions[0].exercises[0].exerciseId, 'exercise-stable');
  assert.deepEqual(renamed.sessions[0].exercises[0].sets[0], complete.sessions[0].exercises[0].sets[0]);
  assert.equal(forgePersonalRecord(renamed, 'exercise-stable').weightKg, 95);
});

test('removing a strength tracker only removes the target and keeps sessions and session-derived records', () => {
  let forge = createForgeWorkspace();
  forge = upsertPlanExercise(forge, 'friday', { id: 'deadlift-stable', name: 'Deadlift' });
  forge = upsertStrengthTarget(forge, { id: 'deadlift-tracker', exerciseId: 'deadlift-stable', name: 'Deadlift' });
  const started = startForgeWorkout(forge, 'friday', '2027-01-15', 1000, 'deadlift-session');
  const exercise = started.session.exercises[0], set = exercise.sets[0];
  let complete = updateWorkoutSet(started.forge, started.session.id, exercise.id, set.id, { actualWeightKg: 140, actualReps: 2, completed: true });
  complete = finishForgeWorkout(complete, started.session.id, 'completed', 2000);
  const removed = removeStrengthTarget(complete, 'deadlift-tracker');
  assert.equal(removed.strengthTargets.length, 0);
  assert.equal(removed.weeklyPlan.friday.exercises[0].id, 'deadlift-stable');
  assert.deepEqual(removed.sessions, complete.sessions);
  assert.equal(forgePersonalRecord(removed, 'deadlift-stable').weightKg, 140);
  assert.deepEqual(removeStrengthTarget(removed, 'missing'), removed);
});

test('private vision items and reflections can be reordered and edited without replacing unrelated data', () => {
  let forge = createForgeWorkspace();
  forge = upsertPhysiqueImage(forge, { id: 'one', title: 'One', picture: 'private-one' });
  forge = upsertPhysiqueImage(forge, { id: 'two', title: 'Two', picture: 'private-two' });
  forge = movePhysiqueImage(forge, 'two', -1);
  assert.deepEqual(forge.physiqueImages.map(item => item.id), ['two','one']);
  forge = upsertForgeJournal(forge, { id: 'reflection', date: '2027-01-11', lessons: 'More patience' });
  forge = upsertForgeJournal(forge, { id: 'reflection', date: '2027-01-11', lessons: 'Steady progression' });
  assert.equal(forge.journal.length, 1);
  assert.equal(forge.journal[0].lessons, 'Steady progression');
});

test('Forge and standalone Nocturne render in mobile navigation with empty authenticated data', () => {
  const model = { forge: createForgeWorkspace(), audio: { tracks: [], playlists: [] } };
  const forgeHtml = renderToStaticMarkup(React.createElement(Forge, { model, personal: { theme: 'phoenix' }, player: {} }));
  assert.match(forgeHtml, /THE FORGE/);
  assert.match(forgeHtml, /PHYSICAL ASCENSION/);
  assert.match(forgeHtml, /The Phoenix/);
  assert.match(forgeHtml, /This day has no exercises yet/);
  const navigationHtml = renderToStaticMarkup(React.createElement(NavigationGroups, { items: navGroups, page: 'Home', go() {}, mobile: true }));
  assert.ok(navigationHtml.indexOf('The Forge') < navigationHtml.indexOf('Nocturne'));
  assert.match(navigationHtml, /The Forge/);
  assert.match(navigationHtml, /Nocturne/);
  const config = { nocturne: { sessionActive: false }, tracks: [], playlists: [] };
  const nightHtml = renderToStaticMarkup(React.createElement(Nocturne, { config, update() {}, player: {}, standalone: true, identity: 'The Chosen One' }));
  assert.match(nightHtml, /nocturne-standalone/);
  assert.match(nightHtml, /The Chosen One/);
});
