import test from 'node:test';
import assert from 'node:assert/strict';
import { applyResearchSnapshot, stageResearchSnapshot } from '../src/researchRestore.js';

function memoryResearch(initial = []) {
  const rows = new Map(initial.map(record => [record.id, structuredClone(record)]));
  let failInsertId = '';
  let failUpdateId = '';
  let failDeleteId = '';
  const operations = {
    rows,
    failInsertOnce(id) { failInsertId = id; },
    failUpdate(id) { failUpdateId = id; },
    failDelete(id) { failDeleteId = id; },
    async verifyOwner() {},
    async readAll() { return [...rows].map(([record_id, record]) => ({ record_id, record: structuredClone(record) })); },
    async insert(record) {
      if (failInsertId === record.id) { failInsertId = ''; throw new Error('synthetic interruption'); }
      if (rows.has(record.id)) { const error = new Error('duplicate'); error.code = '23505'; throw error; }
      rows.set(record.id, structuredClone(record));
    },
    async updateIfUnchanged(id, previous, record) {
      if (failUpdateId === id) return false;
      const current = rows.get(id);
      if (JSON.stringify(current) !== JSON.stringify(previous)) return false;
      rows.set(id, structuredClone(record)); return true;
    },
    async removeIfUnchanged(id, previous) {
      if (failDeleteId === id) return false;
      const current = rows.get(id);
      if (JSON.stringify(current) !== JSON.stringify(previous)) return false;
      rows.delete(id); return true;
    },
  };
  return operations;
}

test('interrupted research restore stages only missing IDs and safely resumes the same backup', async () => {
  const live = memoryResearch([
    { id: 'existing', body: 'live version' },
    { id: 'obsolete', body: 'keep until workspace confirms' },
  ]);
  const backup = [
    { id: 'existing', body: 'backup version' },
    { id: 'new-a', body: 'first new record' },
    { id: 'new-b', body: 'second new record' },
  ];
  live.failInsertOnce('new-b');
  await assert.rejects(() => stageResearchSnapshot(backup, live), /synthetic interruption/);
  assert.deepEqual(live.rows.get('existing'), { id: 'existing', body: 'live version' }, 'Existing research is not overwritten before the workspace revision is confirmed.');
  assert.equal(live.rows.has('obsolete'), true, 'Obsolete research is retained until the replacement snapshot is committed.');
  assert.equal(live.rows.has('new-a'), true, 'A completed insert can be kept and reused after retry.');

  const targetIds = await stageResearchSnapshot(backup, live);
  await applyResearchSnapshot(backup, targetIds, live);
  assert.deepEqual([...live.rows.values()].sort((a, b) => a.id.localeCompare(b.id)), backup);
});

test('research restore stops on compare-and-swap conflicts and preserves changed records', async () => {
  const live = memoryResearch([{ id: 'existing', body: 'live version' }, { id: 'obsolete', body: 'untouched' }]);
  const backup = [{ id: 'existing', body: 'backup version' }];
  const targetIds = await stageResearchSnapshot(backup, live);
  live.failUpdate('existing');
  await assert.rejects(() => applyResearchSnapshot(backup, targetIds, live), /changed during restore and was kept/);
  assert.deepEqual(live.rows.get('existing'), { id: 'existing', body: 'live version' });
  assert.equal(live.rows.has('obsolete'), true, 'Cleanup does not run after a conflict.');
});

test('research created on another device during restore is preserved and reported', async () => {
  const live = memoryResearch([{ id: 'older', body: 'before restore' }]);
  const backup = [{ id: 'backup', body: 'selected backup' }];
  const staged = await stageResearchSnapshot(backup, live);
  live.rows.set('concurrent', { id: 'concurrent', body: 'newer device entry' });
  await assert.rejects(() => applyResearchSnapshot(backup, staged, live), /changed before restore verification completed/);
  assert.deepEqual(live.rows.get('concurrent'), { id: 'concurrent', body: 'newer device entry' });
});

test('research restore rejects duplicate stable identifiers before writing', async () => {
  const live = memoryResearch();
  const backup = [{ id: 'same', body: 'a' }, { id: 'same', body: 'b' }];
  await assert.rejects(() => stageResearchSnapshot(backup, live), /duplicate research identifier/);
  assert.equal(live.rows.size, 0);
});
