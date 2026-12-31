import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createPersonalBackup, parseWorkspaceBackup, verifyBackupAudioIntegrity } from '../src/backupFormat.js';
import { decryptBackupPayload, encryptBackupPayload, isEncryptedBackup } from '../src/backupEncryption.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const workspace = { habits: [], trades: [], journal: [], board: [], milestones: [], goals: {}, history: {}, reviews: {},
  audio: { tracks: [{ id: 'shared-1', sharedTrackId: 'shared-row-1', sharedStoragePath: 'library/ab/content', sharedContentHash: 'b'.repeat(64), name: 'Shared reference' }] },
  visionImage: 'data:image/png;base64,AA==' };
const records = [{ id: 'research-1', kind: 'observation', data: { note: 'synthetic test record' } }];

test('encrypted personal backup includes structured records, integrity metadata and shared references without shared audio bytes', async () => {
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/mpeg' });
  const payload = await createPersonalBackup(workspace, records, 'account-a', { audioFiles: [{ id: 'voice-1', name: 'Private greeting', blob }] });
  assert.equal(payload.format, 'imperium-workspace');
  assert.equal(payload.version, 2);
  assert.equal(payload.inventory.researchRecords, 1);
  assert.equal(payload.inventory.imagesIncluded, 1);
  assert.equal(payload.inventory.sharedReferences, 1);
  assert.equal(payload.completeness, 'requires-shared-library-backup');
  assert.equal(payload.audioFiles.length, 1);
  const parsed = parseWorkspaceBackup(payload);
  assert.equal(await verifyBackupAudioIntegrity(parsed.audioFiles), true);
  const encrypted = await encryptBackupPayload(payload, 'imperium-test-passphrase-2027');
  assert.equal(isEncryptedBackup(encrypted), true);
  assert.deepEqual(await decryptBackupPayload(encrypted, 'imperium-test-passphrase-2027'), payload);
  await assert.rejects(() => decryptBackupPayload(encrypted, 'wrong-password'), /could not be authenticated/);
});

test('emergency backup is data-only and does not embed local audio', async () => {
  const payload = await createPersonalBackup(workspace, records, 'account-a', {
    emergency: true, audioFiles: [{ id: 'voice-1', blob: new Blob([new Uint8Array([5])], { type: 'audio/mpeg' }) }],
  });
  assert.equal(payload.backupType, 'emergency-data-only');
  assert.equal(payload.audioFiles.length, 0);
  assert.equal(payload.completeness, 'data-only');
  assert.ok(payload.missingAssets.some(item => item.id === 'voice-1'));
  assert.equal(parseWorkspaceBackup(payload).audioFiles.length, 0);
});

test('legacy version 1 workspace backups remain readable', () => {
  const legacy = { format: 'imperium-workspace', version: 1, ownerId: 'account-a', workspace, research: { format: 'imperium-research', version: 1, records }, audioFiles: [] };
  const parsed = parseWorkspaceBackup(legacy);
  assert.equal(parsed.ownerId, 'account-a');
  assert.deepEqual(parsed.records, records);
});

test('encrypted backup authentication and per-file digest checks reject changed bytes', async () => {
  const file = { id: 'voice-2', name: 'Test recording', blob: new Blob([new Uint8Array([6, 7, 8])], { type: 'audio/mpeg' }) };
  const payload = await createPersonalBackup(workspace, [], 'account-a', { audioFiles: [file] });
  const parsed = parseWorkspaceBackup(payload);
  const damaged = { ...parsed.audioFiles[0], blob: new Blob([new Uint8Array([6, 7, 9])], { type: 'audio/mpeg' }) };
  await assert.rejects(() => verifyBackupAudioIntegrity([damaged]), /failed its backup integrity check/);
  const encrypted = await encryptBackupPayload(payload, 'imperium-test-passphrase-2027');
  const corrupted = { ...encrypted, ciphertext: encrypted.ciphertext.slice(0, -4) + 'AAAA' };
  await assert.rejects(() => decryptBackupPayload(corrupted, 'imperium-test-passphrase-2027'), /could not be authenticated/);
});
