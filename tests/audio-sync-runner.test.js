import test from 'node:test';
import assert from 'node:assert/strict';
import { synchronizeLocalAudio } from '../src/audioSyncRunner.js';

function setup({ account = `test-account-${Math.random()}`, config, files } = {}) {
  let currentUser = account;
  let workspace = config || { tracks: [{ id: 'track-1', name: 'Night focus', hasFile: true, favorite: true }] };
  const localFiles = files || [{ id: 'track-1', blob: new Blob(['authorized test audio'], { type: 'audio/mpeg' }) }];
  const calls = { uploads: 0, removals: [], writes: 0 };
  const persistAudio = async updater => { workspace = typeof updater === 'function' ? updater(workspace) : updater; calls.writes++; return workspace; };
  const run = overrides => synchronizeLocalAudio({
    accountId: account,
    enabled: true,
    getCurrentUser: () => currentUser,
    getConfig: () => workspace,
    readFiles: async () => localFiles,
    persistAudio,
    listCloudCategory: async () => [],
    verifyCloudPath: async () => true,
    uploadFile: async (blob, id, category) => {
      calls.uploads++;
      return { path: `${account}/${category}/${id}-content-hash.mp3`, size: blob.size, sha256: 'content-hash', syncedAt: new Date().toISOString() };
    },
    removeFile: async path => { calls.removals.push(path); },
    ...overrides,
  });
  return { account, calls, run, get workspace() { return workspace; }, switchUser: userId => { currentUser = userId; } };
}

test('automatic upload preserves the stable recording ID and saves verified cloud metadata', async () => {
  const state = setup();
  const result = await state.run();
  assert.equal(result.completed, 1);
  assert.equal(result.failed, 0);
  assert.equal(state.calls.uploads, 1);
  assert.equal(state.workspace.tracks[0].id, 'track-1');
  assert.equal(state.workspace.tracks[0].name, 'Night focus');
  assert.equal(state.workspace.tracks[0].favorite, true);
  assert.match(state.workspace.tracks[0].storagePath, /test-account-.*\/audio\/track-1-content-hash\.mp3/);
  assert.equal(state.workspace.tracks[0].syncStatus, 'cloud-synced');
});

test('cloud reconciliation restores a missing voice reference on a device with no local audio and does not upload', async () => {
  const state = setup({ config: { voice: { profile: 'masculine', bank: { masculine: [{ id: 'entry-1', audioId: 'voice-1', name: 'Welcome', favorite: true, transcript: 'Welcome back.' }], feminine: [] } }, tracks: [] }, files: [] });
  const path = `${state.account}/voice/voice-1-1234567890abcdef1234.m4a`;
  let uploads = 0;
  const result = await state.run({
    listCloudCategory: async category => category === 'voice' ? [{ path, name: 'voice-1-1234567890abcdef1234.m4a' }] : [],
    verifyCloudPath: async value => { assert.equal(value, path); return true; },
    uploadFile: async () => { uploads++; throw new Error('A cloud-only item must not upload.'); },
  });
  assert.equal(uploads, 0);
  assert.equal(result.failed, 0);
  assert.equal(result.plan.missing[0].status, 'cloud-synced');
  assert.equal(state.workspace.voice.bank.masculine[0].cloudPath, path);
  assert.equal(state.workspace.voice.bank.masculine[0].name, 'Welcome');
  assert.equal(state.workspace.voice.bank.masculine[0].favorite, true);
  assert.equal(state.workspace.voice.bank.masculine[0].transcript, 'Welcome back.');
});

test('ambiguous cloud objects are not linked and are not mislabeled as a missing original', async () => {
  const state = setup({ config: { tracks: [], voice: { bank: { masculine: [{ id: 'entry-1', audioId: 'voice-1', name: 'Welcome' }], feminine: [] } } }, files: [] });
  const paths = [
    `${state.account}/voice/voice-1-1234567890abcdef1234.m4a`,
    `${state.account}/voice/voice-1-fedcba9876543210fedc.m4a`,
  ];
  const result = await state.run({ listCloudCategory: async () => paths.map(path => ({ path })), verifyCloudPath: async () => true });
  assert.equal(result.plan.missing[0].status, 'cloud-match-ambiguous');
  assert.equal(state.workspace.voice.bank.masculine[0].cloudPath, undefined);
});

test('a cloud listing failure pauses category uploads to avoid making duplicate files', async () => {
  const state = setup();
  let uploads = 0;
  const result = await state.run({
    listCloudCategory: async () => { throw new Error('temporary listing failure'); },
    uploadFile: async () => { uploads++; throw new Error('Must wait for the listing retry.'); },
  });
  assert.equal(uploads, 0);
  assert.equal(result.plan.jobs.length, 0);
  assert.equal(result.plan.missing[0].status, 'cloud-check-failed');
  assert.equal(result.cloudCheckErrors.length, 1);
  assert.equal(state.workspace.tracks[0].hasFile, true, 'The local original remains available.');
});

test('interrupted replacement keeps the local original and old cloud reference, then retries without deleting cloud files', async () => {
  const oldPath = 'test-owner/audio/track-1-old-content.mp3';
  const state = setup({ config: { tracks: [{ id: 'track-1', name: 'Evening focus', hasFile: true, localUpdatedAt: Date.now(), storagePath: oldPath, cloudSyncedAt: '2020-01-01T00:00:00.000Z' }] } });
  const failed = await state.run({ uploadFile: async () => { state.calls.uploads++; throw new Error('temporary connection error'); } });
  assert.equal(failed.failed, 1);
  assert.equal(state.workspace.tracks[0].storagePath, oldPath);
  assert.equal(state.workspace.tracks[0].syncStatus, 'upload-failed');
  assert.equal(state.calls.removals.length, 0);
  assert.ok((await state.run()).completed === 1);
  assert.equal(state.calls.uploads, 2);
  assert.deepEqual(state.calls.removals, []);
  assert.equal(state.workspace.tracks[0].name, 'Evening focus');
  assert.equal(state.workspace.tracks[0].syncStatus, 'cloud-synced');
});

test('account switching during upload prevents cloud metadata from being written into the other workspace', async () => {
  const oldPath = 'test-owner/audio/track-1-old-content.mp3';
  const state = setup({ config: { tracks: [{ id: 'track-1', name: 'Private study', hasFile: true, localUpdatedAt: Date.now(), storagePath: oldPath, cloudSyncedAt: '2020-01-01T00:00:00.000Z' }] } });
  const result = await state.run({ uploadFile: async blob => {
    state.calls.uploads++;
    state.switchUser('different-account');
    return { path: `${state.account}/audio/new.mp3`, size: blob.size, sha256: 'hash', syncedAt: new Date().toISOString() };
  } });
  assert.equal(result.failed, 1);
  assert.equal(state.workspace.tracks[0].storagePath, oldPath);
  assert.equal(state.workspace.tracks[0].name, 'Private study');
  assert.equal(state.calls.writes, 0);
  assert.equal(state.calls.removals.length, 0);
});

test('overlapping migration requests share one run and do not duplicate uploads', async () => {
  const state = setup();
  let resolveUpload;
  const uploadFile = async (blob, id, category) => {
    state.calls.uploads++;
    await new Promise(resolve => { resolveUpload = resolve; });
    return { path: `${state.account}/${category}/${id}-content-hash.mp3`, size: blob.size, sha256: 'content-hash', syncedAt: new Date().toISOString() };
  };
  const first = state.run({ uploadFile });
  await new Promise(resolve => setTimeout(resolve, 0));
  const second = state.run({ uploadFile });
  resolveUpload();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(state.calls.uploads, 1);
  assert.equal(a.completed, 1);
  assert.equal(b.completed, 1);
});
