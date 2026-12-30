import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSharedMusicTracks, sharedMusicObjectPath, sharedTrackMetadata } from '../src/sharedMusicModel.js';
import { buildAudioSyncPlan } from '../src/audioSync.js';
import { isPlayable, playableIds } from '../src/audioModel.js';

test('shared object paths are deterministic by library and complete SHA-256, not title or filename', () => {
  const hash = 'a'.repeat(64);
  const path = '11111111-2222-3333-4444-555555555555/aa/' + hash;
  assert.equal(sharedMusicObjectPath('11111111-2222-3333-4444-555555555555', hash), path);
  assert.equal(sharedMusicObjectPath('11111111-2222-3333-4444-555555555555', hash), path);
  assert.throws(() => sharedMusicObjectPath('not-a-library', hash), /identified safely/);
  assert.throws(() => sharedMusicObjectPath('11111111-2222-3333-4444-555555555555', 'same-title'), /identified safely/);
});

test('shared metadata merges into each account while preserving local IDs and private preferences', () => {
  const remote = { id: 'shared-id', sha256: 'a'.repeat(64), object_path: 'library/aa/' + 'a'.repeat(64), title: 'Shared title', artist: 'Shared artist', content_type: 'audio/mpeg', byte_size: 100, archived_at: null };
  const monarch = [{ id: 'monarch-local', name: 'old', artist: 'old artist', favorite: true, volume: 42, links: ['https://open.spotify.com/x'], sharedContentHash: remote.sha256 }];
  const phoenix = [{ id: 'phoenix-local', name: 'other', favorite: false, volume: 90, cloudHash: remote.sha256 }];
  const nextA = mergeSharedMusicTracks(monarch, [remote]);
  const nextB = mergeSharedMusicTracks(phoenix, [remote]);
  assert.equal(nextA[0].id, 'monarch-local');
  assert.equal(nextA[0].name, remote.title);
  assert.equal(nextA[0].artist, remote.artist);
  assert.equal(nextA[0].favorite, true);
  assert.equal(nextA[0].volume, 42);
  assert.deepEqual(nextA[0].links, ['https://open.spotify.com/x']);
  assert.equal(nextB[0].id, 'phoenix-local');
  assert.equal(nextB[0].favorite, false);
  assert.equal(nextB[0].volume, 90);
  assert.equal(nextA[0].sharedTrackId, remote.id);
  assert.equal(nextA[0].sharedStoragePath, remote.object_path);
});

test('new shared tracks become playable locally without copying per-account controls', () => {
  const remote = { id: 'remote-1', sha256: 'b'.repeat(64), object_path: 'library/bb/' + 'b'.repeat(64), title: 'Shared', artist: '', content_type: 'audio/wav', byte_size: 44, archived_at: null };
  const tracks = mergeSharedMusicTracks([], [remote]);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].id, 'shared-remote-1');
  assert.equal(tracks[0].favorite, false);
  assert.equal(tracks[0].volume, 100);
  assert.equal(isPlayable(tracks[0]), true);
  assert.deepEqual(playableIds({ tracks, playlists: [{ id: 'p', trackIds: [tracks[0].id] }] }, 'p'), [tracks[0].id]);
});

test('shared tracks and pending shared uploads are excluded from private account audio sync', () => {
  const plan = buildAudioSyncPlan({ tracks: [
    { id: 'shared', hasFile: true, sharedTrackId: 'remote' },
    { id: 'pending', hasFile: true, sharedMusicManaged: true, sharedSyncPending: true },
    { id: 'local-private', hasFile: true },
  ], voice: {} }, [
    { id: 'shared', blob: new Blob(['bytes'], { type: 'audio/mpeg' }) },
    { id: 'pending', blob: new Blob(['bytes'], { type: 'audio/mpeg' }) },
    { id: 'local-private', blob: new Blob(['bytes'], { type: 'audio/mpeg' }) },
  ]);
  assert.deepEqual(plan.jobs.map(item => item.fileId), ['local-private']);
  assert.equal(sharedTrackMetadata({ name: ' Title ', artist: ' Artist ' }).title, 'Title');
});

