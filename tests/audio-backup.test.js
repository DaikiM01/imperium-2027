import test from 'node:test';
import assert from 'node:assert/strict';
import { collectCloudAudioReferences, collectPrivateCloudAudioReferences, collectSharedAudioReferences, workspaceBackup } from '../src/backupFormat.js';

test('workspace audio backup inventory includes cloud-only music, voice and future categories without duplicate IDs', () => {
  const workspace = { audio: {
    tracks: [{ id: 'music-1', storagePath: 'owner/audio/music-1-hash.mp3', cloudSyncedAt: 'now' }, { id: 'local-only', storagePath: '', cloudSyncedAt: '' }],
    voice: {
      bank: { masculine: [{ id: 'voice-entry', audioId: 'voice-1', cloudPath: 'owner/voice/voice-1-hash.m4a' }], feminine: [] },
      recordings: { masculine: 'voice-1' }, cloudRecordings: { masculine: 'owner/voice/voice-1-hash.m4a' },
    },
    privateAudioFiles: [{ id: 'effect-1', audioId: 'effect-1', category: 'achievement', storagePath: 'owner/achievement/effect-1-hash.wav', cloudSyncedAt: 'now' }],
  } };
  const refs = collectCloudAudioReferences(workspace);
  assert.deepEqual(refs.map(item => item.id).sort(), ['effect-1', 'music-1', 'voice-1']);
  assert.ok(refs.some(item => item.category === 'achievement'));
  assert.equal(workspaceBackup(workspace, [], [], 'account-uuid').ownerId, 'account-uuid');
});

test('personal backup separates shared Music Cloud references from owner-only audio references', () => {
  const workspace = { audio: { tracks: [
    { id: 'personal-1', storagePath: 'owner/audio/personal.mp3', cloudSyncedAt: 'now', name: 'Private voice' },
    { id: 'shared-1', sharedTrackId: 'catalog-1', sharedStoragePath: 'library/ab/hash', sharedContentHash: 'a'.repeat(64), name: 'Shared song' },
  ] } };
  assert.deepEqual(collectPrivateCloudAudioReferences(workspace).map(item => item.id), ['personal-1']);
  assert.deepEqual(collectSharedAudioReferences(workspace).map(item => item.sharedTrackId), ['catalog-1']);
});

test('audio backup keeps both legacy private and shared cloud references for a consolidated track', () => {
  const refs = collectCloudAudioReferences({ audio: { tracks: [{
    id: 'music-1', storagePath: 'owner/audio/old-copy.mp3', cloudVerifiedAt: 'now',
    sharedTrackId: 'shared-1', sharedStoragePath: 'library/ab/hash', sharedContentHash: 'a'.repeat(64),
  }] } });
  assert.equal(refs.length, 2);
  assert.ok(refs.some(item => item.category === 'audio' && item.path === 'owner/audio/old-copy.mp3'));
  assert.ok(refs.some(item => item.category === 'shared-music' && item.path === 'library/ab/hash' && item.sharedTrackId === 'shared-1'));
});
