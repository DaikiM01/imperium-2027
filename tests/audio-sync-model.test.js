import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAudioSyncFailure, applyAudioSyncResult, buildAudioSyncPlan } from '../src/audioSync.js';

test('audio migration maps only this workspace references and requires consent for unlinked files', () => {
  const config = {
    tracks: [
      { id: 'track-1', hasFile: true, name: 'Saved track', favorite: true },
      { id: 'catalog-only', hasFile: false, name: 'Catalog record' },
      { id: 'remote-only', hasFile: true, storagePath: 'owner/audio/remote.mp3', cloudSyncedAt: '2026-01-01T00:00:00Z' },
    ],
    voice: { bank: { masculine: [{ id: 'voice-entry', audioId: 'voice-file', name: 'Welcome', transcript: 'Hi' }], feminine: [] }, recordings: {}, cloudRecordings: {} },
  };
  const local = [
    { id: 'track-1', blob: new Blob(['music'], { type: 'audio/mpeg' }) },
    { id: 'voice-file', blob: new Blob(['voice'], { type: 'audio/mp4' }) },
    { id: 'orphan', blob: new Blob(['unmatched'], { type: 'audio/wav' }) },
  ];
  const initial = buildAudioSyncPlan(config, local);
  assert.deepEqual(initial.jobs.map(item => `${item.kind}:${item.fileId}`), ['track:track-1', 'voice:voice-file']);
  assert.equal(initial.unlinked.length, 1);
  assert.equal(initial.missing[0].status, 'cloud-synced');
  const confirmed = buildAudioSyncPlan(config, local, ['orphan']);
  assert.equal(confirmed.jobs.length, 3);
  assert.equal(confirmed.jobs[2].kind, 'registry');
  assert.equal(buildAudioSyncPlan({ tracks: [{ id: 'catalog', hasFile: false }], voice: {} }, []).missing.length, 0);
});

test('automatic migration skips verified cloud copies and queues linked replacements only', () => {
  const config = {
    tracks: [
      { id: 'current', hasFile: true, name: 'Already synced', storagePath: 'owner/audio/current-hash.mp3', cloudSyncedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'replacement', hasFile: true, name: 'New version', storagePath: 'owner/audio/old-hash.mp3', cloudSyncedAt: '2026-01-01T00:00:00.000Z', localUpdatedAt: Date.parse('2026-01-02T00:00:00.000Z') },
    ],
    voice: { bank: { masculine: [{ id: 'voice-current', audioId: 'voice-current-file', name: 'Welcome', cloudPath: 'owner/voice/voice-current-hash.mp3', cloudSyncedAt: '2026-01-01T00:00:00.000Z' }], feminine: [] } },
  };
  const local = [
    { id: 'current', blob: new Blob(['same'], { type: 'audio/mpeg' }) },
    { id: 'replacement', blob: new Blob(['new'], { type: 'audio/mpeg' }) },
    { id: 'voice-current-file', blob: new Blob(['same voice'], { type: 'audio/mpeg' }) },
    { id: 'unlinked', name: 'unmatched.wav', blob: new Blob(['unknown'], { type: 'audio/wav' }) },
  ];
  const plan = buildAudioSyncPlan(config, local);
  assert.deepEqual(plan.jobs.map(item => item.fileId), ['replacement']);
  assert.deepEqual(plan.missing.map(item => item.fileId).sort(), ['current', 'voice-current-file']);
  assert.equal(plan.unlinked[0].id, 'unlinked');
  const confirmed = buildAudioSyncPlan(config, local, ['unlinked']);
  assert.deepEqual(confirmed.jobs.map(item => item.fileId).sort(), ['replacement', 'unlinked']);
});

test('successful migration updates only the referenced metadata and keeps stable IDs and user fields', () => {
  const config = { tracks: [{ id: 't1', name: 'Evening focus', tags: ['focus'], favorite: true, localUpdatedAt: 42 }], voice: { bank: { masculine: [{ id: 'v1', audioId: 'v-file', transcript: 'Welcome back', order: 4 }], feminine: [] }, profile: 'masculine' } };
  const upload = { path: 'user/audio/t1-abcd.mp3', size: 14, sha256: 'abcd', syncedAt: '2026-04-01T00:00:00Z' };
  const updated = applyAudioSyncResult(config, { kind: 'track', fileId: 't1', recordId: 't1' }, upload);
  assert.equal(updated.tracks[0].id, 't1');
  assert.equal(updated.tracks[0].name, 'Evening focus');
  assert.deepEqual(updated.tracks[0].tags, ['focus']);
  assert.equal(updated.tracks[0].storagePath, upload.path);
  assert.equal(updated.tracks[0].cloudHash, 'abcd');
  const voice = applyAudioSyncResult(updated, { kind: 'voice', fileId: 'v-file', recordId: 'v1', profile: 'masculine' }, { ...upload, path: 'user/voice/v-file-abcd.mp3' });
  assert.equal(voice.voice.bank.masculine[0].id, 'v1');
  assert.equal(voice.voice.bank.masculine[0].transcript, 'Welcome back');
  assert.equal(voice.voice.bank.masculine[0].cloudPath, 'user/voice/v-file-abcd.mp3');
  assert.equal(voice.voice.profile, 'masculine');
});

test('failed migration is visible and retains the local file reference and existing data', () => {
  const config = { tracks: [{ id: 't1', name: 'Study', storagePath: 'old/path.mp3', cloudSyncedAt: 'yesterday' }] };
  const next = applyAudioSyncFailure(config, { kind: 'track', recordId: 't1' }, 'connection lost');
  assert.equal(next.tracks[0].syncStatus, 'upload-failed');
  assert.equal(next.tracks[0].syncError, 'connection lost');
  assert.equal(next.tracks[0].storagePath, 'old/path.mp3');
  assert.equal(next.tracks[0].name, 'Study');
});

test('migrating a legacy welcome recording updates its cloud reference without changing rotation metadata', () => {
  const config = { voice: { profile: 'masculine', recordings: { masculine: 'legacy-file' }, cloudRecordings: {}, rotationMode: 'daily', bank: {
    masculine: [{ id: 'legacy-entry', audioId: 'legacy-file', name: 'Original greeting', transcript: 'Welcome back' }], feminine: [],
  } } };
  const plan = buildAudioSyncPlan(config, [{ id: 'legacy-file', blob: new Blob(['greeting'], { type: 'audio/mpeg' }) }]);
  assert.equal(plan.jobs.length, 1);
  const next = applyAudioSyncResult(config, plan.jobs[0], { path: 'owner/voice/legacy-file-hash.mp3', size: 8, sha256: 'hash', syncedAt: 'now' });
  assert.equal(next.voice.cloudRecordings.masculine, 'owner/voice/legacy-file-hash.mp3');
  assert.equal(next.voice.recordings.masculine, 'legacy-file');
  assert.equal(next.voice.rotationMode, 'daily');
  assert.equal(next.voice.bank.masculine[0].transcript, 'Welcome back');
});
