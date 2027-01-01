import test from 'node:test';
import assert from 'node:assert/strict';
import {
  audioReferencesForTrack, audioReferencesForVoice, findOfflineAudioRecord,
  makeLocalAudioReference, makeOfflineBlobRecord, offlineAudioUsage, removeOfflineReferences,
} from '../src/offlineAudioModel.js';
import {
  normalizePersonalization, normalizeAmbientCanvas, appearanceFor, appearanceChanged,
  personalizedGreeting, normalizeCommandCenter, moveCommandCenterCard, setCommandCenterCardVisible,
} from '../src/personalization.js';

test('offline audio references remain stable and private voice references are profile scoped', () => {
  const track = audioReferencesForTrack({ id: 'track-a', sharedTrackId: 'shared-a', sharedStoragePath: 'library/hash' });
  assert.deepEqual(track, ['track:track-a', 'audio:track-a', 'shared:shared-a', 'path:library/hash']);
  const steward = audioReferencesForVoice('masculine', { id: 'voice-1', audioId: 'file-1', cloudPath: 'account/steward/file-1' });
  const oracle = audioReferencesForVoice('feminine', { id: 'voice-1', audioId: 'file-1', cloudPath: 'account/steward/file-1' });
  assert.ok(steward.includes('voice:masculine:voice-1'));
  assert.ok(oracle.includes('voice:feminine:voice-1'));
  assert.notEqual(steward[0], oracle[0]);
});

test('content-addressed downloads deduplicate exact bytes while keeping distinct versions separate', () => {
  const blob = new Blob(['authorized test audio'], { type: 'audio/mpeg' });
  const hash = 'a'.repeat(64);
  const first = makeOfflineBlobRecord({ sha256: hash, blob, references: ['track:one'], title: 'Original' });
  const second = makeOfflineBlobRecord({ sha256: hash, blob, references: ['track:two'], title: 'Remix' }, first);
  assert.equal(first.id, second.id);
  assert.deepEqual(second.references, ['track:one', 'track:two']);
  const different = makeOfflineBlobRecord({ sha256: 'b'.repeat(64), blob, references: ['track:remix'] });
  assert.notEqual(first.id, different.id);
  assert.equal(findOfflineAudioRecord([second], ['track:two'])?.id, first.id);
});

test('removing a device download reference keeps shared bytes needed by another track', () => {
  const record = makeOfflineBlobRecord({ sha256: 'c'.repeat(64), blob: new Blob(['same']), references: ['track:one', 'track:two'] });
  const result = removeOfflineReferences([record], ['track:one']);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].references, ['track:two']);
  assert.equal(result[0].blob.size, record.blob.size);
  assert.deepEqual(removeOfflineReferences(result, ['track:two']), []);
});

test('downloaded audio usage excludes original local-only recordings', () => {
  const records = [
    { id: 'blob:a', source: 'download', verified: true, blob: new Blob(['1234']), size: 4, category: 'music' },
    { id: 'blob:b', source: 'download', verified: false, blob: new Blob(['ignored']), size: 7, category: 'steward' },
    { id: 'local:original', source: 'local-original', verified: true, size: 300, category: 'oracle' },
  ];
  assert.deepEqual(offlineAudioUsage(records), { files: 1, bytes: 4 });
  const local = makeLocalAudioReference({ references: ['voice:masculine:x'], audioId: 'original-x', size: 300, sha256: 'd'.repeat(64) });
  assert.equal(local.source, 'local-original');
  assert.equal(local.sha256, 'd'.repeat(64));
});

test('Ambient Canvas defaults desktop to Original without allowing legacy mobile settings to darken it', () => {
  const prefs = normalizePersonalization({ wallpaperOpacity: 5, darkness: 80, mobileBackgrounds: { Habits: 'embers' } });
  const desktop = appearanceFor(prefs, 'Home');
  const mobile = appearanceFor(prefs, 'Home', { mobile: true });
  assert.equal(desktop.preset, 'original');
  assert.equal(desktop.visibility, 100);
  assert.equal(desktop.darkness, 45);
  assert.equal(mobile.preset, 'custom');
  assert.equal(mobile.visibility, 5);
  assert.equal(prefs.mobileNav.length, 3);
  assert.equal(prefs.quickRecordActions.length, 7);
});

test('Ambient Canvas applies independent device and section appearance settings', () => {
  const canvas = normalizeAmbientCanvas({ sameAcrossDevices: false,
    desktop: { preset: 'cinematic' }, mobile: { preset: 'subtle' },
    desktopOverrides: { Habits: { preset: 'custom', visibility: 98, gradientStrength: 6 } },
  });
  assert.equal(appearanceFor({ ambientCanvas: canvas }, 'Home').preset, 'cinematic');
  assert.equal(appearanceFor({ ambientCanvas: canvas }, 'Home', { mobile: true }).preset, 'subtle');
  assert.equal(appearanceFor({ ambientCanvas: canvas }, 'Habits').visibility, 98);
  assert.equal(appearanceChanged(canvas.desktop, { preset: 'original' }).visibility, 100);
});

test('Command Center customization preserves unique cards, stable ordering and visibility', () => {
  const initial = normalizeCommandCenter({ cardOrder: ['telemetry', 'telemetry', 'unknown'], hiddenCards: ['focus'] });
  assert.equal(new Set(initial.cardOrder).size, initial.cardOrder.length);
  assert.ok(initial.cardOrder.includes('focus'));
  const moved = moveCommandCenterCard(initial, 0, 1);
  assert.equal(moved.cardOrder[1], initial.cardOrder[0]);
  assert.equal(setCommandCenterCardVisible(moved, 'focus', true).hiddenCards.includes('focus'), false);
  assert.equal(normalizeCommandCenter({ greetingMode: 'custom', greetingText: 'Welcome, {name}' }).greetingText, 'Welcome, {name}');
});

test('personal greeting supports account-specific wording while keeping dynamic local-time default', () => {
  const now = new Date('2027-02-01T14:00:00');
  assert.equal(personalizedGreeting({ name: 'Monarch' }, now), 'Good afternoon, Monarch.');
  assert.equal(personalizedGreeting({ name: 'Phoenix', commandCenter: { greetingMode: 'custom', greetingText: 'Rise, {name}.' } }, now), 'Rise, Phoenix.');
});
