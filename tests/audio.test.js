import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultAudio, normalizeAudio, playlistForSection, nextUnplayedId, greetingFor, greetings, attemptPlayback,
  catalogLabels, isPlayable, playableIds, assignSectionTrack, supportedMusicLink, createPlaylist, renamePlaylist,
  movePlaylist, deletePlaylist, setPlaylistTrack, movePlaylistTrack } from '../src/audioModel.js';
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


test('audio normalization adds requested playlists without replacing account playlists or assignments', () => {
  const custom = { id: 'custom', name: 'Personal set', trackIds: ['owned-track'] };
  const source = { ...defaultAudio(), playlists: [custom], sectionPlaylists: { ...defaultAudio().sectionPlaylists, Atmosphere: 'custom' } };
  const normalized = normalizeAudio(source);
  assert.equal(normalized.playlists.find(p => p.id === 'custom').trackIds[0], 'owned-track');
  assert.ok(['Trading', 'Focus', 'Journaling', 'Meditation', 'Morning Routine', 'Motivation', 'Night']
    .every(name => normalized.playlists.some(p => p.name === name)));
  assert.equal(normalized.sectionPlaylists.Atmosphere, 'custom');
  assert.deepEqual(normalized.tracks.map(t => t.id), source.tracks.map(t => t.id));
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
  assert.equal(deletePlaylist({ playlists: [{ id: 'only' }] }, 'only').playlists.length, 1);
});
