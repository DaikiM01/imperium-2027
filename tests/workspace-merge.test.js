import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeWorkspaceThreeWay, resolveWorkspaceMerge } from '../src/workspaceMerge.js';

test('three-way merge preserves simultaneous changes to different workspace fields', () => {
  const base = { name: 'Monarch', habits: [{ id: 'h1', title: 'Read', target: 10 }], custom: { unknown: true } };
  const local = { ...base, habits: [{ id: 'h1', title: 'Read', target: 12 }] };
  const remote = { ...base, name: 'The Monarch' };
  const result = mergeWorkspaceThreeWay(base, local, remote);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.merged, { name: 'The Monarch', habits: [{ id: 'h1', title: 'Read', target: 12 }], custom: { unknown: true } });
});

test('same-record edits to different fields merge while a delete-versus-edit is retained as a conflict', () => {
  const base = { habits: [{ id: 'h1', title: 'Read', target: 10 }, { id: 'h2', title: 'Walk' }] };
  const local = { habits: [{ id: 'h1', title: 'Read', target: 15 }, { id: 'h2', title: 'Walk longer' }] };
  const remote = { habits: [{ id: 'h1', title: 'Read more', target: 10 }] };
  const result = mergeWorkspaceThreeWay(base, local, remote);
  assert.equal(result.merged.habits.find(item => item.id === 'h1').title, 'Read more');
  assert.equal(result.merged.habits.find(item => item.id === 'h1').target, 15);
  assert.ok(result.conflicts.some(item => item.kind === 'delete-versus-edit' && item.path.includes('h2')));
  const keepCloud = resolveWorkspaceMerge(result, { [result.conflicts[0].path]: 'remote' });
  assert.equal(keepCloud.habits.some(item => item.id === 'h2'), false);
});

test('simultaneous edits to the same value require an explicit choice', () => {
  const result = mergeWorkspaceThreeWay({ title: 'Base' }, { title: 'Device' }, { title: 'Cloud' });
  assert.equal(result.conflicts.length, 1);
  assert.equal(resolveWorkspaceMerge(result, { [result.conflicts[0].path]: 'remote' }).title, 'Cloud');
  assert.equal(resolveWorkspaceMerge(result, { [result.conflicts[0].path]: 'local' }).title, 'Device');
});

test('simultaneous reorder is reported instead of silently selecting a device order', () => {
  const base = { records: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
  const local = { records: [{ id: 'b' }, { id: 'a' }, { id: 'c' }] };
  const remote = { records: [{ id: 'a' }, { id: 'c' }, { id: 'b' }] };
  const result = mergeWorkspaceThreeWay(base, local, remote);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].kind, 'simultaneous-reorder');
});

