import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileWorkspaceOperation } from '../src/workspaceSyncProtocol.js';

function operation(base, local, revision = 'r1') {
  return { operationId: 'stable-op', userId: 'disposable-a', operationType: 'workspace', recordId: 'workspace',
    baseServerRevision: revision, baseWorkspace: base, value: local, state: 'pending' };
}

test('reconnect merges different record changes and confirms the cloud result', async () => {
  let remote = { workspace: { habits: [{ id: 'h1', done: false }], goals: [{ id: 'g1', current: 1 }] }, updatedAt: 'r2' };
  const result = await reconcileWorkspaceOperation(
    operation({ habits: [{ id: 'h1', done: false }], goals: [{ id: 'g1', current: 1 }] },
      { habits: [{ id: 'h1', done: true }], goals: [{ id: 'g1', current: 1 }] }),
    { read: async () => remote, write: async (value, revision) => {
      assert.equal(revision, 'r2'); remote = { workspace: value, updatedAt: 'r3' }; return { updatedAt: 'r3' };
    } },
  );
  assert.equal(result.status, 'saved');
  assert.equal(result.remote.workspace.habits[0].done, true);
  assert.equal(result.remote.workspace.goals[0].current, 1);
});

test('same-field concurrent changes are preserved as a conflict without writing either over the other', async () => {
  const remote = { workspace: { name: 'Cloud' }, updatedAt: 'r2' };
  let writes = 0;
  const result = await reconcileWorkspaceOperation(operation({ name: 'Base' }, { name: 'Device' }),
    { read: async () => remote, write: async () => { writes += 1; } });
  assert.equal(result.status, 'conflict');
  assert.equal(writes, 0);
  assert.equal(result.merge.conflicts[0].kind, 'simultaneous-edit');
});

test('a lost cloud response retries idempotently after confirming the stored result', async () => {
  let remote = { workspace: { name: 'Before' }, updatedAt: 'r1' };
  let writes = 0;
  const cloud = { read: async () => remote, write: async value => {
    writes += 1; remote = { workspace: value, updatedAt: 'r2' };
    throw new TypeError('network response was interrupted');
  } };
  const change = operation(remote.workspace, { name: 'After' });
  const first = await reconcileWorkspaceOperation(change, cloud);
  assert.equal(first.status, 'pending');
  assert.equal(writes, 1);
  const retry = await reconcileWorkspaceOperation(first.operation, cloud);
  assert.equal(retry.status, 'saved');
  assert.equal(writes, 1, 'the retry recognizes the applied value and does not duplicate a write');
});

test('CAS race is retried against a fresh revision and preserves the competing different-field edit', async () => {
  let remote = { workspace: { profile: { title: 'Monarch', theme: 'black' } }, updatedAt: 'r1' };
  let writes = 0;
  const result = await reconcileWorkspaceOperation(operation(remote.workspace,
    { profile: { title: 'Monarch', theme: 'gold' } }), {
    read: async () => remote,
    write: async (value, revision) => {
      writes += 1;
      if (writes === 1) {
        remote = { workspace: { profile: { title: 'Phoenix', theme: 'black' } }, updatedAt: 'r2' };
        const error = new Error('Compare-and-swap conflict'); error.code = 'WORKSPACE_CONFLICT'; throw error;
      }
      assert.equal(revision, 'r2');
      remote = { workspace: value, updatedAt: 'r3' };
      return { updatedAt: 'r3' };
    },
  });
  assert.equal(result.status, 'saved');
  assert.deepEqual(result.remote.workspace, { profile: { title: 'Phoenix', theme: 'gold' } });
  assert.equal(writes, 2);
});

