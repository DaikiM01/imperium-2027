import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileResearchOperation } from '../src/researchSyncProtocol.js';

function op(base, target) { return { operationId: 'research-op', userId: 'disposable-a', recordId: 'r1', operationType: 'research',
  baseExists: base !== undefined, baseRecord: base, targetExists: target !== undefined, targetRecord: target, state: 'pending' }; }

test('research sync merges distinct edits to the same stable record', async () => {
  const base = { id: 'r1', title: 'Sequence', note: 'Base', tags: ['369'] };
  let remote = { exists: true, record: { ...base, tags: ['369', 'research'] } };
  const operation = op(base, { ...base, note: 'Device note' });
  const outcome = await reconcileResearchOperation(operation, {
    read: async () => remote,
    apply: async next => { remote = { exists: next.targetExists, record: next.targetRecord }; },
  });
  assert.equal(outcome.status, 'saved');
  assert.deepEqual(remote.record, { ...base, note: 'Device note', tags: ['369', 'research'] });
});

test('research sync presents delete-versus-edit without applying the deletion', async () => {
  const base = { id: 'r1', title: 'Base' };
  const remote = { exists: true, record: { id: 'r1', title: 'Edited in cloud' } };
  let applied = 0;
  const outcome = await reconcileResearchOperation(op(base, undefined), { read: async () => remote, apply: async () => { applied += 1; } });
  assert.equal(outcome.status, 'conflict');
  assert.equal(applied, 0);
  assert.equal(outcome.remote.record.title, 'Edited in cloud');
});

test('research sync recognizes a committed create after its response is lost', async () => {
  const target = { id: 'r1', title: 'Private test observation' };
  let remote = { exists: false };
  let writes = 0;
  const adapter = { read: async () => remote, apply: async next => {
    writes += 1; remote = { exists: next.targetExists, record: next.targetRecord };
    throw new TypeError('network response interrupted');
  } };
  const first = await reconcileResearchOperation(op(undefined, target), adapter);
  assert.equal(first.status, 'pending');
  const retry = await reconcileResearchOperation(first.operation, adapter);
  assert.equal(retry.status, 'saved');
  assert.equal(writes, 1);
});

