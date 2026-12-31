import test from 'node:test';
import assert from 'node:assert/strict';
import { nextWorkspaceOperation, workspaceOperationAlreadyApplied } from '../src/offlineQueueModel.js';

test('workspace edits coalesce into one stable pending operation with the original base revision', () => {
  const cached = { userId: 'account-a', workspace: { habits: [{ id: 'h1' }] }, serverWorkspace: { habits: [{ id: 'h1' }] }, serverRevision: 'rev-1' };
  const first = nextWorkspaceOperation({ userId: 'account-a', cached, operationId: 'op-stable', value: { habits: [{ id: 'h1', done: true }] }, now: 't1' });
  const next = nextWorkspaceOperation({ userId: 'account-a', cached: { ...cached, workspace: first.value }, existing: first,
    operationId: 'must-not-replace', value: { habits: [{ id: 'h1', done: true }, { id: 'h2' }] }, now: 't2' });
  assert.equal(next.operationId, 'op-stable');
  assert.equal(next.baseServerRevision, 'rev-1');
  assert.deepEqual(next.baseWorkspace, cached.serverWorkspace);
  assert.equal(next.updatedAt, 't2');
});

test('offline queue refuses account mismatches, missing verified bases, and unresolved conflicts', () => {
  assert.throws(() => nextWorkspaceOperation({ userId: 'account-b', cached: { userId: 'account-a', workspace: {} }, value: {} }), /different account/);
  assert.throws(() => nextWorkspaceOperation({ userId: 'account-a', cached: { userId: 'account-a' }, value: {} }), /verified workspace/);
  assert.throws(() => nextWorkspaceOperation({ userId: 'account-a', cached: { userId: 'account-a', workspace: {} },
    existing: { userId: 'account-a', state: 'conflict' }, value: {} }), error => error.code === 'WORKSPACE_CONFLICT');
});

test('workspace operation retry recognizes an already-applied cloud value independent of object key order', () => {
  assert.equal(workspaceOperationAlreadyApplied({ value: { a: 1, b: { x: true, y: 2 } } }, { workspace: { b: { y: 2, x: true }, a: 1 } }), true);
});

