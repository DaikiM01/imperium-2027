import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileWorkspaceOperation, sanitizeWorkspaceSyncDiagnostic } from '../src/workspaceSyncProtocol.js';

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

test('exhausted CAS retries with non-conflicting changes stay pending instead of becoming an unresolvable conflict', async () => {
  let remote = { workspace: { profile: { title: 'Monarch', theme: 'black' }, note: 'base' }, updatedAt: 'r1' };
  let writes = 0;
  const result = await reconcileWorkspaceOperation(operation(remote.workspace,
    { profile: { title: 'Monarch', theme: 'gold' }, note: 'base' }), {
    read: async () => remote,
    maxAttempts: 1,
    write: async () => {
      writes += 1;
      remote = { workspace: { profile: { title: 'Monarch', theme: 'black' }, note: 'cloud-only change' }, updatedAt: 'r2' };
      const error = new Error('Compare-and-swap conflict'); error.code = 'WORKSPACE_CONFLICT'; throw error;
    },
  });
  assert.equal(writes, 1);
  assert.equal(result.status, 'pending');
  assert.equal(result.error.code, 'WORKSPACE_SYNC_CONTENTION');
  assert.match(result.error.message, /Non-conflicting changes remain queued/);
});

test('sync diagnostics distinguish zero-row CAS responses without capturing workspace payloads', async () => {
  const events = [];
  const base = { preference: 'before' };
  const result = await reconcileWorkspaceOperation(operation(base, { preference: 'after' }), {
    read: async () => ({ workspace: base, updatedAt: 'server-revision-1' }),
    write: async () => {
      const error = new Error('A row-level security policy rejected the conditional update.');
      error.code = 'WORKSPACE_CONFLICT';
      error.syncDiagnostic = { reason: 'zero-rows', code: null, status: null };
      throw error;
    },
    maxAttempts: 1,
    onDiagnostic: event => events.push(event),
  });
  assert.equal(result.status, 'pending');
  assert.equal(events.find(event => event.phase === 'conditional-write-error')?.reason, 'zero-rows');
  assert.equal(events.find(event => event.phase === 'conditional-write-start')?.expectedRevision, 'server-revision-1');
  assert.equal(events.some(event => JSON.stringify(event).includes('preference')), false);
  assert.equal(events.some(event => JSON.stringify(event).includes('after')), false);
});



test('JSONB readback confirms writes when optional undefined fields are omitted', async () => {
  const base = { audio: { tracks: [{ id: 'synthetic-track', name: 'Synthetic', hasFile: false, peaks: [0.25] }] } };
  const target = { audio: { tracks: [{ id: 'synthetic-track', name: 'Synthetic', hasFile: false, peaks: undefined }] } };
  let remote = { workspace: base, updatedAt: 'r1' };
  let writes = 0;
  const result = await reconcileWorkspaceOperation(operation(base, target), {
    read: async () => remote,
    write: async (value, revision) => {
      writes += 1;
      assert.equal(revision, 'r1');
      remote = { workspace: JSON.parse(JSON.stringify(value)), updatedAt: 'r2' };
      return { updatedAt: 'r2', affectedRows: 1 };
    },
  });
  assert.equal(result.status, 'saved');
  assert.equal(writes, 1);
  assert.equal(result.remote.updatedAt, 'r2');
  assert.equal(Object.hasOwn(result.remote.workspace.audio.tracks[0], 'peaks'), false);
});


test('sync diagnostic sanitizer never emits workspace content even when called with the wrong operation shape', () => {
  const privateMarker = 'private-workspace-marker';
  const malformedCallShape = sanitizeWorkspaceSyncDiagnostic('account-id-must-not-log', {
    operationId: 'full-operation-id', value: { privateMarker }, baseWorkspace: { privateMarker },
  });
  assert.deepEqual(malformedCallShape, { operation: '' });
  const safe = sanitizeWorkspaceSyncDiagnostic({ operationId: 'abcdefgh-1234' }, {
    phase: 'local-acknowledgement', acknowledged: true, disposition: 'cleared',
    value: { privateMarker }, userId: 'account-id-must-not-log',
  });
  assert.deepEqual(safe, { operation: 'abcdefgh', phase: 'local-acknowledgement', disposition: 'cleared', acknowledged: true });
  assert.equal(JSON.stringify(safe).includes(privateMarker), false);
});
