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

test('interrupted replacement keeps the local original and old cloud reference, then retries cleanly', async () => {
  const oldPath = 'test-owner/audio/track-1-old-content.mp3';
  const state = setup({ config: { tracks: [{ id: 'track-1', name: 'Evening focus', hasFile: true, localUpdatedAt: Date.now(), storagePath: oldPath, cloudSyncedAt: '2020-01-01T00:00:00.000Z' }] } });
  const failed = await state.run({ uploadFile: async () => { state.calls.uploads++; throw new Error('temporary connection error'); } });
  assert.equal(failed.failed, 1);
  assert.equal(state.workspace.tracks[0].storagePath, oldPath);
  assert.equal(state.workspace.tracks[0].syncStatus, 'upload-failed');
  assert.equal(state.calls.removals.length, 0);
  assert.ok((await state.run()).completed === 1);
  assert.equal(state.calls.uploads, 2);
  assert.deepEqual(state.calls.removals, [oldPath]);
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
