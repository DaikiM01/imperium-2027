import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { books, archetypes, readingState, toggleBook, normalizeReading } from '../src/library.js';
import { researchBackup, parseResearchBackup, makeSnapshot, snapshotText } from '../src/researchStore.js';
import { workspaceBackup, parseWorkspaceBackup } from '../src/backupFormat.js';

test('reading catalog has twelve distinct local covers and four archetypes', () => {
  assert.equal(books.length, 12);
  assert.equal(new Set(books.map(([id]) => id)).size, 12);
  for (const [id] of books) assert.ok(existsSync(new URL('../public/images/book-' + id + '.jpg', import.meta.url)));
  assert.equal(archetypes.length, 4);
});

test('reading starts blank and completion preserves notes', () => {
  const blank = readingState({}, '48-laws');
  assert.deepEqual(blank, { status: 'unread', progress: null, notes: '' });
  const reading = normalizeReading('reading', '42', 'A note');
  assert.equal(reading.progress, 42);
  const complete = toggleBook(reading);
  assert.deepEqual(complete, { status: 'completed', progress: 100, notes: 'A note' });
  assert.deepEqual(toggleBook(complete), { status: 'unread', progress: null, notes: 'A note' });
  assert.equal(normalizeReading('reading', '', '').progress, null);
});

test('model snapshots retain previous values when the working model changes', () => {
  const records = [
    { id: 'foundation', kind: 'foundation', data: { philosophy: 'Initial' } },
    { id: 'seq', kind: 'sequence', data: { title: 'Example', body: 'Original' } },
  ];
  const snapshot = makeSnapshot(records);
  records[0].data.philosophy = 'Changed';
  records[1].data.body = 'Changed';
  assert.equal(snapshot.foundation.philosophy, 'Initial');
  assert.match(snapshotText(snapshot), /Original/);
  assert.doesNotMatch(snapshotText(snapshot), /Changed/);
});

test('model snapshots retain the account-private method source for comparison', () => {
  const source = { id: 'academy', kind: 'academy', data: { sourceFile: 'private-rules.md', sourceDocument: 'user-owned rules' } };
  const snapshot = makeSnapshot([source]);
  assert.equal(snapshot.privateMethodSource.file, 'private-rules.md');
  assert.match(snapshotText(snapshot), /user-owned rules/);
});

test('research backup rejects invalid and duplicate records', () => {
  const records = [{ id: 'daily-1', kind: 'daily', data: { title: 'Note' } }];
  assert.deepEqual(parseResearchBackup(researchBackup(records)), records);
  assert.throws(() => parseResearchBackup({}));
  assert.throws(() => parseResearchBackup(researchBackup([...records, ...records])));
  assert.throws(() => parseResearchBackup(researchBackup([{ id: 'x', kind: 'unknown', data: {} }])));
});

test('workspace backup round trips local data and research together', () => {
  const workspace = { habits: [], trades: [], journal: [], board: [], milestones: [], goals: {}, history: {}, reviews: {}, reading: {} };
  const records = [{ id: 'seq', kind: 'sequence', data: { body: '$x$' } }];
  const encoded = JSON.parse(JSON.stringify(workspaceBackup(workspace, records)));
  assert.deepEqual(parseWorkspaceBackup(encoded), { workspace, records, audioFiles: [], ownerId: '' });
  assert.throws(() => parseWorkspaceBackup({ ...encoded, workspace: {} }));
  assert.throws(() => parseWorkspaceBackup({ ...encoded, research: {} }));
});
