import test from 'node:test';
import assert from 'node:assert/strict';
import { withWorkspaceSyncLock } from '../src/workspaceSyncLock.js';

function fakeLocks() {
  const tails = new Map();
  return { request(name, options, task) {
    assert.equal(options.mode, 'exclusive');
    const previous = tails.get(name) || Promise.resolve();
    let release;
    const held = new Promise(resolve => { release = resolve; });
    tails.set(name, held);
    return previous.then(task).finally(release);
  } };
}

test('same-account tabs serialize workspace sync while separate accounts use separate locks', async () => {
  const locks = fakeLocks();
  const active = new Map();
  const maximum = new Map();
  const run = userId => withWorkspaceSyncLock(userId, async () => {
    const count = (active.get(userId) || 0) + 1;
    active.set(userId, count);
    maximum.set(userId, Math.max(maximum.get(userId) || 0, count));
    await new Promise(resolve => setTimeout(resolve, 5));
    active.set(userId, active.get(userId) - 1);
    return userId;
  }, locks);
  const results = await Promise.all([run('account-a'), run('account-a'), run('account-b')]);
  assert.deepEqual(results.sort(), ['account-a', 'account-a', 'account-b']);
  assert.equal(maximum.get('account-a'), 1);
  assert.equal(maximum.get('account-b'), 1);
});

test('workspace sync proceeds with existing compare-and-swap protection when Web Locks are unavailable', async () => {
  let calls = 0;
  const result = await withWorkspaceSyncLock('account-a', async () => { calls += 1; return 'completed'; }, null);
  assert.equal(result, 'completed');
  assert.equal(calls, 1);
});
