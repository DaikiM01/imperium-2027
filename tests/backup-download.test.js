import test from 'node:test';
import assert from 'node:assert/strict';
import { createEncryptedBackupFile, decryptBackupFilePayload, decryptBackupPayload, encryptBackupFilePayload, encryptBackupPayload, isChunkedEncryptedBackupFile, requestBackupFileDownload } from '../src/backupEncryption.js';
import { createPersonalBackup, parseWorkspaceBackup, personalBackupPreview, verifyBackupAudioIntegrity } from '../src/backupFormat.js';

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

test('chunked backup rejects missing, modified, duplicated and reordered encrypted chunks', async () => {
  const chunkBytes = 1024 * 1024;
  const workspace = { habits: [], trades: [], journal: [], board: [], milestones: [], goals: {}, history: {}, reviews: {} };
  const sourceFiles = [{ id: 'synthetic-integrity-audio', name: 'Synthetic integrity fixture',
    blob: new Blob([new Uint8Array(chunkBytes * 2).map((_, index) => index % 251)], { type: 'audio/mpeg' }) }];
  const payload = await createPersonalBackup(workspace, [], 'disposable-account', { audioFiles: sourceFiles, includeAudioData: false });
  const encrypted = await encryptBackupFilePayload(payload, 'temporary-integrity-passphrase', sourceFiles);
  const bytes = new Uint8Array(await encrypted.arrayBuffer());
  const magicLength = new TextEncoder().encode('IMPERIUM-ENCRYPTED-BACKUP/2\n').length;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLength = view.getUint32(magicLength, false);
  const headerStart = magicLength + 4;
  const header = JSON.parse(new TextDecoder().decode(bytes.slice(headerStart, headerStart + headerLength)));
  const audioOffset = headerStart + headerLength + header.records[0].size + header.records[0].chunks * 16;
  const cipherChunkLength = chunkBytes + 16;
  const chunkA = bytes.slice(audioOffset, audioOffset + cipherChunkLength);
  const chunkB = bytes.slice(audioOffset + cipherChunkLength, audioOffset + cipherChunkLength * 2);
  assert.equal(chunkA.length, chunkB.length);

  const swapped = bytes.slice(); swapped.set(chunkB, audioOffset); swapped.set(chunkA, audioOffset + cipherChunkLength);
  const duplicated = bytes.slice(); duplicated.set(chunkA, audioOffset + cipherChunkLength);
  const modified = bytes.slice(); modified[audioOffset + 7] ^= 0x40;
  const cases = [
    ['reordered', new Blob([swapped])],
    ['duplicated', new Blob([duplicated])],
    ['modified', new Blob([modified])],
    ['missing', new Blob([bytes.slice(0, -1)])],
  ];
  for (const [label, damaged] of cases) {
    await assert.rejects(() => decryptBackupFilePayload(damaged, 'temporary-integrity-passphrase'), error => {
      assert.match(error.message, /could not be authenticated|truncated or has extra data/);
      return true;
    }, `${label} chunk data must be rejected`);
  }
});

test('emergency data-only backup prepares a downloadable encrypted file and decrypts without audio', async () => {
  const workspace = { habits: [{ id: 'synthetic-habit', label: 'Test only' }], trades: [], journal: [], board: [], milestones: [], goals: {}, history: {}, reviews: {} };
  const payload = await createPersonalBackup(workspace, [{ id: 'synthetic-research', kind: 'observation', data: { note: 'Synthetic recovery verification.' } }], 'disposable-account', {
    emergency: true,
    audioFiles: [{ id: 'synthetic-local-audio', name: 'Synthetic voice', blob: new Blob(['never embedded'], { type: 'audio/mpeg' }) }],
  });
  const encrypted = await encryptBackupPayload(payload, 'temporary-emergency-passphrase');
  const prepared = createEncryptedBackupFile(encrypted, 'synthetic-emergency.enc');
  const downloadedFile = JSON.parse(await prepared.blob.text());
  const decrypted = await decryptBackupPayload(downloadedFile, 'temporary-emergency-passphrase');
  const restored = parseWorkspaceBackup(decrypted);
  const preview = personalBackupPreview(restored);
  assert.equal(prepared.filename, 'synthetic-emergency.enc');
  assert.equal(restored.ownerId, 'disposable-account');
  assert.equal(restored.backupType, 'emergency-data-only');
  assert.equal(restored.audioFiles.length, 0);
  assert.equal(restored.records[0].data.note, 'Synthetic recovery verification.');
  assert.equal(restored.missingAssets.some(item => item.id === 'synthetic-local-audio'), true);
  assert.equal(preview.researchRecords, 1);
  assert.equal(preview.privateAudioFiles, 0);
  assert.equal(preview.missingAssets, 1);
});
