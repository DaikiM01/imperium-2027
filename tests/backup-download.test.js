import test from 'node:test';
import assert from 'node:assert/strict';
import { createEncryptedBackupFile, decryptBackupFilePayload, decryptBackupPayload, encryptBackupFilePayload, encryptBackupPayload, isChunkedEncryptedBackupFile, requestBackupFileDownload } from '../src/backupEncryption.js';
import { createPersonalBackup, parseWorkspaceBackup, verifyBackupAudioIntegrity } from '../src/backupFormat.js';

test('backup download builds a non-empty encrypted file and keeps a manual-download payload', async () => {
  const prepared = createEncryptedBackupFile({ format: 'imperium-encrypted-backup', ciphertext: 'ciphertext' }, 'personal.enc');
  assert.equal(prepared.filename, 'personal.enc');
  assert.ok(prepared.size > 0);
  assert.match(await prepared.blob.text(), /ciphertext/);
});

test('backup download uses an attached direct-click link and delays object URL revocation for Safari', () => {
  const prepared = createEncryptedBackupFile({ ciphertext: 'ciphertext' }, 'shared.enc');
  const calls = { created: 0, appended: 0, clicked: 0, removed: 0, revoked: 0, delay: 0 };
  const link = {
    style: {},
    click() { calls.clicked += 1; },
    remove() { calls.removed += 1; },
  };
  const browser = {
    URL: {
      createObjectURL(blob) { assert.equal(blob, prepared.blob); calls.created += 1; return 'blob:prepared-backup'; },
      revokeObjectURL(url) { assert.equal(url, 'blob:prepared-backup'); calls.revoked += 1; },
    },
    document: {
      createElement(name) { assert.equal(name, 'a'); return link; },
      body: { appendChild(value) { assert.equal(value, link); calls.appended += 1; } },
    },
  };
  const scheduled = [];
  assert.equal(requestBackupFileDownload(prepared, browser, (callback, delay) => scheduled.push({ callback, delay })), true);
  assert.equal(link.download, 'shared.enc');
  assert.equal(link.rel, 'noopener');
  assert.deepEqual(calls, { created: 1, appended: 1, clicked: 1, removed: 1, revoked: 0, delay: 0 });
  assert.equal(scheduled.length, 1);
  assert.ok(scheduled[0].delay >= 60_000);
  scheduled[0].callback();
  assert.equal(calls.revoked, 1);
});

test('backup download reports unsupported browsers instead of silently claiming success', () => {
  const prepared = createEncryptedBackupFile({ ciphertext: 'ciphertext' }, 'personal.enc');
  assert.throws(() => requestBackupFileDownload(prepared, { document: {} }, () => {}), /cannot start a backup download/);
  assert.throws(() => createEncryptedBackupFile(undefined), /did not contain downloadable data/);
});

test('AES-GCM export always contains an encoded authentication tag and rejects empty encrypted files clearly', async () => {
  const payload = { format: 'synthetic-backup', records: [{ id: 'test-record', value: 'not user data' }] };
  const encrypted = await encryptBackupPayload(payload, 'temporary-test-passphrase');
  assert.ok(encrypted.ciphertext.length >= 24);
  assert.deepEqual(await decryptBackupPayload(encrypted, 'temporary-test-passphrase'), payload);
  await assert.rejects(
    () => decryptBackupPayload({ ...encrypted, ciphertext: '' }, 'temporary-test-passphrase'),
    /damaged or incomplete: it contains no valid encrypted payload/,
  );
});

test('chunked backup encoding preserves large payloads without a single oversized btoa call', async () => {
  const value = 'x'.repeat(260_000);
  const encrypted = await encryptBackupPayload({ value }, 'temporary-test-passphrase');
  assert.ok(encrypted.ciphertext.length > 260_000);
  assert.deepEqual(await decryptBackupPayload(encrypted, 'temporary-test-passphrase'), { value });
});

test('large personal backup encrypts and restores audio as authenticated binary chunks', async () => {
  const workspace = { habits: [], trades: [], journal: [], board: [], milestones: [], goals: {}, history: {}, reviews: {} };
  const sourceFiles = [
    { id: 'synthetic-large-a', name: 'Synthetic audio A', blob: new Blob([new Uint8Array(5 * 1024 * 1024 + 3).fill(23)], { type: 'audio/mpeg' }) },
    { id: 'synthetic-large-b', name: 'Synthetic audio B', blob: new Blob([new Uint8Array(3 * 1024 * 1024 + 2).fill(231)], { type: 'audio/wav' }) },
  ];
  const payload = await createPersonalBackup(workspace, [], 'disposable-account', { audioFiles: sourceFiles, includeAudioData: false });
  assert.ok(payload.audioFiles.every(file => !Object.hasOwn(file, 'data')));
  const encryptedFile = await encryptBackupFilePayload(payload, 'temporary-test-passphrase', sourceFiles);
  assert.ok(encryptedFile.size > sourceFiles.reduce((sum, item) => sum + item.blob.size, 0));
  assert.equal(await isChunkedEncryptedBackupFile(encryptedFile), true);
  const restoredPayload = await decryptBackupFilePayload(encryptedFile, 'temporary-test-passphrase');
  const restored = parseWorkspaceBackup(restoredPayload);
  assert.equal(restored.audioFiles.length, 2);
  assert.deepEqual(await Promise.all(restored.audioFiles.map(item => item.blob.arrayBuffer())),
    await Promise.all(sourceFiles.map(item => item.blob.arrayBuffer())));
  assert.equal(await verifyBackupAudioIntegrity(restored.audioFiles), true);
  await assert.rejects(() => decryptBackupFilePayload(encryptedFile, 'wrong-temporary-passphrase'), /could not be authenticated/);
});
