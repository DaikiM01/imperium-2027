import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTagDefinition, archiveTagDefinition, normalizeTagDefinitions, readTradeTags,
  renameTagDefinition, updateTagAssignments,
} from '../src/tradingTagModel.js';
import { hasExternalWorkspaceRevision } from '../src/workspaceConflict.js';
import { removePersonalStrategy, renamePersonalStrategy, renameTradeStrategyReferences } from '../src/tradingStrategyModel.js';

test('legacy trading tags normalize to stable definitions without losing unknown settings', () => {
  const settings = normalizeTagDefinitions({ customTags: ['  Opening range  ', 'Opening range'], customField: 'preserved' });
  assert.equal(settings.length, 1);
  assert.equal(settings[0].name, 'Opening range');
  assert.ok(settings[0].id);
  assert.equal(settings[0].category, 'Custom');
});

test('tag names reject empty and case-insensitive duplicate values', () => {
  const initial = { customTags: ['Sweep'] };
  assert.throws(() => addTagDefinition(initial, ' sweep '), /already exists/i);
  assert.throws(() => addTagDefinition(initial, '  '), /tag name/i);
});

test('renaming a tag keeps its definition id and updates historical string and array references', () => {
  const settings = { tagDefinitions: [{ id: 'stable-tag-id', name: 'Sweep', category: 'Setup', archived: false }], customTags: ['Sweep'] };
  const trades = [
    { id: 'one', tags: ['Sweep', 'News'] },
    { id: 'two', tags: 'Sweep, Other' },
    { id: 'three', tags: 'Other' },
  ];
  const result = renameTagDefinition(settings, 'stable-tag-id', 'Liquidity sweep', trades);
  assert.equal(result.settings.tagDefinitions[0].id, 'stable-tag-id');
  assert.equal(result.settings.tagDefinitions[0].name, 'Liquidity sweep');
  assert.deepEqual(result.trades[0].tags, ['Liquidity sweep', 'News']);
  assert.equal(result.trades[1].tags, 'Liquidity sweep, Other');
  assert.equal(result.trades[2], trades[2]);
});

test('tag archive is reversible and leaves trade history untouched', () => {
  const settings = { customTags: ['FOMO'] };
  const archived = archiveTagDefinition(settings, 'FOMO', true);
  assert.deepEqual(archived.customTags, []);
  assert.equal(normalizeTagDefinitions(archived)[0].archived, true);
  const restored = archiveTagDefinition(archived, 'FOMO', false);
  assert.deepEqual(restored.customTags, ['FOMO']);
  assert.equal(readTradeTags('FOMO, setup').join('|'), 'FOMO|setup');
});

test('tag assignments add and unassign only the selected tag and preserve unrelated trade fields', () => {
  const trades = [{ id: 'a', tags: ['Entry'], lessons: 'Keep me' }, { id: 'b', tags: 'Entry, News' }];
  const changed = updateTagAssignments(trades, 'Entry', ['b']);
  assert.deepEqual(changed[0].tags, []);
  assert.equal(changed[0].lessons, 'Keep me');
  assert.equal(changed[1].tags, 'News, Entry');
});

test('personal strategy rename preserves its id and updates only matching trade labels', () => {
  const profiles = [{ id: 'stable-strategy', name: 'Opening range', notes: 'Keep notes' }];
  const renamed = renamePersonalStrategy(profiles, 'Opening range', 'Morning range');
  assert.deepEqual(renamed, [{ id: 'stable-strategy', name: 'Morning range', notes: 'Keep notes' }]);
  const trades = [{ id: 'one', strategy: 'Opening range', pnl: 10 }, { id: 'two', strategy: 'Other' }];
  assert.deepEqual(renameTradeStrategyReferences(trades, 'Opening range', 'Morning range'), [{ id: 'one', strategy: 'Morning range', pnl: 10 }, trades[1]]);
  assert.deepEqual(removePersonalStrategy(renamed, 'Morning range'), []);
  assert.equal(trades.length, 2);
});

test('strategy names cannot be blank or duplicated case-insensitively', () => {
  const profiles = [{ id: 'a', name: 'Sequence' }, { id: 'b', name: 'Momentum' }];
  assert.throws(() => renamePersonalStrategy(profiles, 'Sequence', '   '), /strategy name/i);
  assert.throws(() => renamePersonalStrategy(profiles, 'Sequence', 'momentum'), /already exists/i);
});

test('workspace focus check ignores a same-tab revision completed during the read', async () => {
  let revision = 'r1';
  let waits = 0;
  const changed = await hasExternalWorkspaceRevision({
    ownerId: 'disposable-user',
    waitForWrites: async () => { waits++; if (waits === 2) revision = 'r2'; },
    readLatest: async () => ({ updatedAt: 'r2' }),
    getRevision: () => revision,
  });
  assert.equal(changed, false);
  assert.equal(waits, 2);
});

test('workspace focus check still detects a remote revision and respects inactive pages', async () => {
  const changed = await hasExternalWorkspaceRevision({ ownerId: 'disposable-user', waitForWrites: async () => {}, readLatest: async () => ({ updatedAt: 'r2' }), getRevision: () => 'r1' });
  assert.equal(changed, true);
  const inactive = await hasExternalWorkspaceRevision({ ownerId: 'disposable-user', active: false, waitForWrites: async () => { throw new Error('must not wait'); }, readLatest: async () => ({ updatedAt: 'r2' }), getRevision: () => 'r1' });
  assert.equal(inactive, false);
});
