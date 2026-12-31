import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSharedMusicBackup } from '../src/sharedMusicBackupModel.js';
import { sharedMusicObjectPath } from '../src/sharedMusicModel.js';

const libraryId = '123e4567-e89b-42d3-a456-426614174000';
const hash = 'a'.repeat(64);
const path = sharedMusicObjectPath(libraryId, hash);
const payload = { format: 'imperium-shared-music', version: 1, complete: true, libraryId, trackCount: 1, objectCount: 1,
  tracks: [{ id: '123e4567-e89b-42d3-a456-426614174001', title: 'Synthetic shared track', artist: '', sha256: hash, objectPath: path, contentType: 'audio/mpeg', byteSize: 3, archivedAt: null }],
  audioFiles: [{ path, sha256: hash, type: 'audio/mpeg', size: 3, data: 'AQID' }] };

test('shared backup validation accepts a same-library, unique content-addressed file set', () => {
  const checked = validateSharedMusicBackup(payload, libraryId);
  assert.equal(checked.tracks.length, 1);
  assert.equal(checked.files.get(path).data, 'AQID');
});

test('shared backup validation rejects another library, incomplete inventory and mismatched objects', () => {
  assert.throws(() => validateSharedMusicBackup(payload, '223e4567-e89b-42d3-a456-426614174000'), /authorized library/);
  assert.throws(() => validateSharedMusicBackup({ ...payload, complete: false }, libraryId), /authorized library/);
  assert.throws(() => validateSharedMusicBackup({ ...payload, audioFiles: [{ ...payload.audioFiles[0], size: 4 }] }, libraryId), /missing or inconsistent/);
  assert.throws(() => validateSharedMusicBackup({ ...payload, tracks: [payload.tracks[0], payload.tracks[0]], trackCount: 2 }, libraryId), /duplicate track identifiers/);
});
