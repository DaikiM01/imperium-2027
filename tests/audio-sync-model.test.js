import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAudioCloudVerification, applyAudioSyncFailure, applyAudioSyncResult, buildAudioSyncPlan, matchingPrivateAudioObjects } from '../src/audioSync.js';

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

test('an empty device recognizes a verified cloud reference without requiring its local original', () => {
  const path = 'account-1/voice/steward-file-1234567890abcdef1234.m4a';
  const config = { voice: { bank: { masculine: [{ id: 'entry-1', audioId: 'steward-file', name: 'Welcome', cloudPath: path }], feminine: [] } } };
  const beforeVerification = buildAudioSyncPlan(config, []);
  assert.equal(beforeVerification.missing[0].status, 'cloud-unverified');
  const checked = buildAudioSyncPlan(config, [], [], new Set([path]));
  assert.equal(checked.missing[0].status, 'cloud-synced');
  assert.equal(checked.jobs.length, 0);
});

test('cloud-only legacy voice records remain in the reconciliation plan without a local audioId', () => {
  const path = 'account-1/voice/legacy-entry-1234567890abcdef1234.wav';
  const plan = buildAudioSyncPlan({ voice: { bank: { masculine: [{ id: 'legacy-entry', name: 'Legacy greeting', cloudPath: path }], feminine: [] } } }, []);
  assert.equal(plan.references.length, 1);
  assert.equal(plan.references[0].fileId, 'legacy-entry');
  assert.equal(plan.missing[0].status, 'cloud-unverified');
});

test('a verified previous cloud version is retained as available but never mistaken for the current replacement', () => {
  const previous = 'account-1/voice/old-audio-1234567890abcdef1234.mp3';
  const config = { voice: { bank: { masculine: [{ id: 'entry-1', audioId: 'new-audio', previousCloudPath: previous, localUpdatedAt: 200 }], feminine: [] } } };
  const remoteOnly = buildAudioSyncPlan(config, [], [], new Set([previous]));
  assert.equal(remoteOnly.missing[0].status, 'previous-cloud-copy');
  const localReplacement = buildAudioSyncPlan(config, [{ id: 'new-audio', localUpdatedAt: 200, blob: new Blob(['new'], { type: 'audio/mpeg' }) }], [], new Set([previous]));
  assert.equal(localReplacement.jobs[0].fileId, 'new-audio');
});

test('cloud reconciliation matches only an exact stable ID, category and account-owned content-addressed object', () => {
  const reference = { fileId: 'steward-file', category: 'voice' };
  const objects = [
    { path: 'account-1/voice/steward-file-1234567890abcdef1234.m4a' },
    { path: 'account-2/voice/steward-file-1234567890abcdef1234.m4a' },
    { path: 'account-1/voice/steward-file-copy-1234567890abcdef1234.m4a' },
    { path: 'account-1/audio/steward-file-1234567890abcdef1234.m4a' },
  ];
  assert.deepEqual(matchingPrivateAudioObjects(reference, objects, 'account-1').map(item => item.path), [objects[0].path]);
  assert.deepEqual(matchingPrivateAudioObjects({ ...reference, cloudPath: 'account-1/voice/steward-file-fedcba9876543210fedc.m4a', cloudHash: 'fedcba9876543210fedcba9876543210' }, objects, 'account-1'), []);
});

test('verified cloud reconciliation preserves metadata and does not overwrite a changed reference', () => {
  const reference = { kind: 'voice', profile: 'masculine', recordId: 'entry-1', fileId: 'audio-1', cloudPath: '' };
  const path = 'account-1/voice/audio-1-1234567890abcdef1234.mp3';
  const config = { voice: { profile: 'masculine', rotationMode: 'daily', bank: { masculine: [{ id: 'entry-1', audioId: 'audio-1', name: 'Welcome', favorite: true, transcript: 'Hello', cloudPath: '' }], feminine: [] } } };
  const updated = applyAudioCloudVerification(config, reference, path, '2027-01-01T00:00:00Z');
  assert.equal(updated.voice.bank.masculine[0].cloudPath, path);
  assert.equal(updated.voice.bank.masculine[0].name, 'Welcome');
  assert.equal(updated.voice.bank.masculine[0].favorite, true);
  assert.equal(updated.voice.bank.masculine[0].transcript, 'Hello');
  assert.equal(updated.voice.rotationMode, 'daily');
  const newer = { ...config, voice: { ...config.voice, bank: { ...config.voice.bank, masculine: [{ ...config.voice.bank.masculine[0], cloudPath: 'account-1/voice/newer.mp3' }] } } };
  assert.equal(applyAudioCloudVerification(newer, reference, path, '2027-01-01T00:00:00Z'), newer);
});
