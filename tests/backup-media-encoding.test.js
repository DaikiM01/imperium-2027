import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesToBase64 } from '../src/base64.js';
import { createPersonalBackup, parseWorkspaceBackup, verifyBackupAudioIntegrity } from '../src/backupFormat.js';

test('byte encoding preserves padding and chunk boundaries for media files', () => {
  for (const size of [0, 1, 2, 3, 12 * 1024 - 1, 12 * 1024, 12 * 1024 + 1, 1_000_003]) {
    const bytes = Uint8Array.from({ length: size }, (_, index) => (index * 37) % 256);
    const expected = Buffer.from(bytes).toString('base64');
    assert.equal(bytesToBase64(bytes), expected, `encoded byte count ${size}`);
  }
});

test('personal media export handles multiple large files without concurrent byte-array expansion', async () => {
  const workspace = { habits: [], trades: [], journal: [], board: [], milestones: [], goals: {}, history: {}, reviews: {} };
  const sourceFiles = [
    { id: 'large-audio-a', name: 'Synthetic recording A', blob: new Blob([new Uint8Array(6 * 1024 * 1024).fill(0x31)], { type: 'audio/mpeg' }) },
    { id: 'large-audio-b', name: 'Synthetic recording B', blob: new Blob([new Uint8Array(6 * 1024 * 1024).fill(0xa7)], { type: 'audio/wav' }) },
  ];
  const backup = await createPersonalBackup(workspace, [], 'disposable-account', { audioFiles: sourceFiles });
  assert.equal(backup.audioFiles.length, 2);
  assert.equal(backup.inventory.privateAudioBytesIncluded, 12 * 1024 * 1024);
  const parsed = parseWorkspaceBackup(backup);
  assert.deepEqual(await Promise.all(parsed.audioFiles.map(file => file.blob.arrayBuffer())),
    await Promise.all(sourceFiles.map(file => file.blob.arrayBuffer())));
  assert.equal(await verifyBackupAudioIntegrity(parsed.audioFiles), true);
});
