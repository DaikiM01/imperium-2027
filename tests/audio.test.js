import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultAudio, normalizeAudio, playlistForSection, nextUnplayedId, greetingFor, greetings, attemptPlayback,
  catalogLabels, isPlayable, playableIds, assignSectionTrack, supportedMusicLink, createPlaylist, renamePlaylist, duplicatePlaylist, updatePlaylistMetadata,
  movePlaylist, deletePlaylist, restoreDeletedPlaylist, setPlaylistTrack, movePlaylistTrack } from '../src/audioModel.js';
import { workspaceBackup, parseWorkspaceBackup } from '../src/backupFormat.js';

test('audio is silent by default and section mappings follow profile selections', () => {
  const config = defaultAudio();
  assert.equal(config.autoSwitch, false);
  assert.equal(config.voice.enabled, false);
  assert.equal(config.navigationEffects, false);
  assert.equal(config.tracks.length, 15);
  assert.deepEqual(config.tracks.map(t => t.name), catalogLabels);
  assert.ok(config.tracks.every(t => !isPlayable(t)));
  config.profilePlaylists.trading = 'stillness';
  assert.equal(playlistForSection(config, 'Infinite Sequence').id, 'stillness');
  assert.equal(playlistForSection(config, 'The Forge').id, 'vault-forge');
  assert.deepEqual(config.playlists.find(item => item.id === 'vault-forge').trackIds, []);
  assert.notEqual(playlistForSection(config, 'Personal journal').id, playlistForSection(config, 'Trading journal').id);
  assert.equal(normalizeAudio({ voice: { enabled: true } }).voice.volume, 65);
});
test('catalog migration preserves existing files without assigning catalog entries', () => {
  const config = normalizeAudio({ tracks: [{ id: 'local', name: 'Local file' }] });
  assert.equal(config.tracks.length, 16);
  assert.ok(isPlayable(config.tracks[0]));
  assert.ok(config.playlists.every(p => p.trackIds.length === 0));
  const once = normalizeAudio(config);
  assert.equal(once.tracks.length, 16);
});
test('section assignments are independent and catalog labels never become playable', () => {
  let config = defaultAudio();
  config = assignSectionTrack(config, 'Overview', 'catalog-1', true);
  config = assignSectionTrack(config, 'Personal journal', 'catalog-1', true);
  assert.ok(playlistForSection(config, 'Overview').trackIds.includes('catalog-1'));
  assert.ok(playlistForSection(config, 'Personal journal').trackIds.includes('catalog-1'));
  assert.deepEqual(playableIds(config, 'section:Overview'), []);
  config = assignSectionTrack(config, 'Overview', 'catalog-1', false);
  assert.ok(playlistForSection(config, 'Personal journal').trackIds.includes('catalog-1'));
});
test('external links are validated separately from playable files', () => {
  assert.equal(supportedMusicLink('https://open.spotify.com/track/example'), 'https://open.spotify.com/track/example');
  assert.equal(supportedMusicLink('https://artist.bandcamp.com/track/example'), 'https://artist.bandcamp.com/track/example');
  assert.equal(supportedMusicLink('https://example.com/audio.mp3'), null);
  assert.equal(supportedMusicLink('javascript:alert(1)'), null);
});

test('greetings respect time preferences and contextual events', () => {
  const voice = { greeting: 'time', timeGreetings: { morning: 'morning', afternoon: 'welcome', evening: 'review' } };
  assert.equal(greetingFor(voice, 'welcome', 8), greetings.morning);
  assert.equal(greetingFor(voice, 'welcome', 15), greetings.welcome);
  assert.equal(greetingFor(voice, 'welcome', 20), greetings.review);
  assert.equal(greetingFor(voice, 'milestone', 8), greetings.milestone);
});

test('playback handles browser restrictions and unsupported formats', async () => {
  let called = false;
  const playing = attemptPlayback({ play() { called = true; return Promise.resolve(); } });
  assert.equal(called, true);
  assert.equal(await playing, 'playing');
  assert.equal(await attemptPlayback({ play: () => Promise.reject({ name: 'NotAllowedError' }) }), 'blocked');
  assert.equal(await attemptPlayback({ play: () => Promise.reject({ name: 'NotSupportedError' }) }), 'error');
});

test('shuffle completes a pass and repeat settings are honored', () => {
  const ids = ['a', 'b', 'c'];
  assert.equal(nextUnplayedId(ids, 'c', ids, { shuffle: true, repeat: 'off' }), null);
  assert.notEqual(nextUnplayedId(ids, 'c', ids, { shuffle: true, repeat: 'all' }), 'c');
  assert.equal(nextUnplayedId(ids, 'b', ['a','b'], { repeat: 'one' }), 'b');
  assert.equal(nextUnplayedId(ids, 'c', ids, { repeat: 'off' }), null);
  assert.equal(nextUnplayedId(ids, 'c', ids, { repeat: 'all' }), 'a');
});

test('workspace restore accepts embedded audio and rejects invalid files', async () => {
  const workspace = { habits: [], trades: [], journal: [], board: [], milestones: [], goals: {}, history: {}, reviews: {}, audio: defaultAudio() };
  const backup = workspaceBackup(workspace, [], [{ id: 'track', type: 'audio/mpeg', data: btoa('example') }]);
  const restored = parseWorkspaceBackup(backup);
  assert.equal(restored.audioFiles[0].blob.type, 'audio/mpeg');
  assert.equal(await restored.audioFiles[0].blob.text(), 'example');
  assert.throws(() => parseWorkspaceBackup({ ...backup, audioFiles: [{ id: 'x', type: 'text/plain', data: '' }] }));
});


test('legacy audio normalization adds playlists once without replacing account playlists or assignments', () => {
  const custom = { id: 'custom', name: 'Personal set', trackIds: ['owned-track'] };
  const { catalogVersion, ...legacy } = defaultAudio();
  const source = { ...legacy, playlists: [custom], sectionPlaylists: { ...defaultAudio().sectionPlaylists, Atmosphere: 'custom' } };
  const normalized = normalizeAudio(source);
  assert.equal(normalized.playlists.find(p => p.id === 'custom').trackIds[0], 'owned-track');
  assert.ok(['Trading', 'Focus', 'Journaling', 'Meditation', 'Morning Routine', 'Motivation', 'Night']
    .every(name => normalized.playlists.some(p => p.name === name)));
  assert.equal(normalized.sectionPlaylists.Atmosphere, 'custom');
  assert.deepEqual(normalized.tracks.map(t => t.id), source.tracks.map(t => t.id));
});

test('deleted built-in playlists stay deleted after refresh and stale older-client snapshots', () => {
  const initial = defaultAudio();
  const removed = deletePlaylist(initial, 'vault-night');
  assert.ok(!removed.playlists.some(playlist => playlist.id === 'vault-night'));
  assert.ok(removed.deletedPlaylistIds.includes('vault-night'));
  const refreshed = normalizeAudio(removed);
  assert.ok(!refreshed.playlists.some(playlist => playlist.id === 'vault-night'));
  // An older version may append its built-in list while preserving unknown fields.
  const staleOlderClientWrite = { ...refreshed, playlists: [...refreshed.playlists, initial.playlists.find(playlist => playlist.id === 'vault-night')] };
  const afterReconnection = normalizeAudio(staleOlderClientWrite);
  assert.ok(!afterReconnection.playlists.some(playlist => playlist.id === 'vault-night'));
  assert.equal(afterReconnection.deletedPlaylistIds.filter(id => id === 'vault-night').length, 1);
});

test('explicit playlist recovery restores only the selected stable ID and preserves unrelated tombstones', () => {
  let config = defaultAudio();
  config = createPlaylist(config, 'Custom archive', 'custom-archive');
  config = deletePlaylist(deletePlaylist(config, 'vault-night'), 'custom-archive');
  const archivedCustom = { id: 'custom-archive', name: 'Custom archive', description: 'Recovered only on request', trackIds: ['track-x'] };
  const restored = restoreDeletedPlaylist(config, archivedCustom);
  assert.ok(restored.playlists.some(playlist => playlist.id === 'custom-archive'));
  assert.ok(restored.deletedPlaylistIds.includes('vault-night'));
  assert.ok(restored.restoredPlaylistIds.includes('custom-archive'));
  const normalized = normalizeAudio(restored);
  assert.ok(normalized.playlists.some(playlist => playlist.id === 'custom-archive'));
  assert.ok(!normalized.deletedPlaylistIds.includes('custom-archive'));
  assert.ok(normalized.deletedPlaylistIds.includes('vault-night'));
  assert.equal(normalized.playlists.filter(playlist => playlist.id === 'custom-archive').length, 1);
});

test('playlist recovery requires a matching tombstone and never duplicates an active playlist', () => {
  const config = defaultAudio();
  assert.equal(restoreDeletedPlaylist(config, { id: 'vault-night', name: 'Night' }), config);
  const deleted = deletePlaylist(config, 'vault-night');
  const active = { ...deleted, playlists: [...deleted.playlists, { id: 'vault-night', name: 'Reappeared', trackIds: [] }] };
  const recovered = restoreDeletedPlaylist(active, { id: 'vault-night', name: 'Night', trackIds: [] });
  assert.equal(recovered.playlists.filter(playlist => playlist.id === 'vault-night').length, 1);
  assert.ok(recovered.restoredPlaylistIds.includes('vault-night'));
});

test('playlist creation, rename, reorder, track management and deletion preserve assignments safely', () => {
  let config = defaultAudio();
  config = createPlaylist(config, '  Research  ', 'research');
  assert.equal(config.playlists.at(-1).name, 'Research');
  config = renamePlaylist(config, 'research', 'Research 2');
  config = movePlaylist(config, 'research', -1);
  assert.equal(config.playlists.at(-2).id, 'research');
  config = setPlaylistTrack(config, 'research', 'track-a', true);
  config = setPlaylistTrack(config, 'research', 'track-b', true);
  config = setPlaylistTrack(config, 'research', 'track-a', true);
  config = movePlaylistTrack(config, 'research', 'track-b', -1);
  assert.deepEqual(config.playlists.find(item => item.id === 'research').trackIds, ['track-b', 'track-a']);
  config = { ...config, profilePlaylists: { ...config.profilePlaylists, ambience: 'research' },
    sectionPlaylists: { ...config.sectionPlaylists, Atmosphere: 'research' } };
  const removed = deletePlaylist(config, 'research');
  assert.equal(removed.playlists.some(item => item.id === 'research'), false);
  assert.equal(removed.profilePlaylists.ambience, removed.playlists[0].id);
  assert.equal(removed.sectionPlaylists.Atmosphere, removed.playlists[0].id);
  const onlyPlaylistDeleted = deletePlaylist({ playlists: [{ id: 'only' }] }, 'only');
  assert.equal(onlyPlaylistDeleted.playlists.length, 0);
  assert.deepEqual(onlyPlaylistDeleted.deletedPlaylistIds, ['only']);
});

test('playlist metadata and duplication preserve stable IDs, track references, and independent ordering', () => {
  let config = defaultAudio();
  config = createPlaylist(config, 'Focus edit', 'focus-edit');
  config = setPlaylistTrack(config, 'focus-edit', 'track-one', true);
  config = updatePlaylistMetadata(config, 'focus-edit', { description: 'Deep focus', cover: 'data:image/jpeg;base64,cover' });
  assert.equal(config.playlists.find(item => item.id === 'focus-edit').description, 'Deep focus');
  assert.equal(config.playlists.find(item => item.id === 'focus-edit').cover, 'data:image/jpeg;base64,cover');
  const copied = duplicatePlaylist(config, 'focus-edit', 'focus-copy');
  assert.equal(copied.playlists.find(item => item.id === 'focus-copy').trackIds[0], 'track-one');
  assert.equal(copied.playlists.find(item => item.id === 'focus-copy').name, 'Focus edit · copy');
  const changedCopy = movePlaylistTrack(copied, 'focus-copy', 'track-one', 1);
  assert.deepEqual(changedCopy.playlists.find(item => item.id === 'focus-edit').trackIds, ['track-one']);
  assert.equal(updatePlaylistMetadata(config, 'missing', { name: 'Nope' }), config);
});
