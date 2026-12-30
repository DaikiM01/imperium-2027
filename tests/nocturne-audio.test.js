import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultAudio, normalizeAudio } from '../src/audioModel.js';
import { formatAudioTime, nightDeadline, nightPlaybackIds, nightQueueState, nextQueueTrack, queueAdd, queueMove, queueRemove, remainingNightTime } from '../src/audioQueue.js';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

let vite, Nocturne, AudioDock;
test.before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ Nocturne } = await vite.ssrLoadModule('/src/Nocturne.jsx'));
  ({ AudioDock } = await vite.ssrLoadModule('/src/AtmosphereStudio.jsx'));
});
test.after(async () => { await vite?.close(); });

test('night preferences normalize with defaults while preserving existing account audio and private references', () => {
  const stored = { ...defaultAudio(), tracks: [{ id: 'owned', name: 'Owned song', hasFile: true, storagePath: 'user-a/owned.mp3' }],
    playlists: [{ id: 'custom-night', name: 'Night', trackIds: ['owned'] }],
    nocturne: { source: 'playlist', playlistId: 'custom-night', volume: 17, allNight: true, sessionActive: false } };
  const normalized = normalizeAudio(stored);
  assert.equal(normalized.tracks[0].storagePath, 'user-a/owned.mp3');
  assert.deepEqual(normalized.playlists.find(item => item.id === 'custom-night').trackIds, ['owned']);
  assert.equal(normalized.nocturne.playlistId, 'custom-night');
  assert.equal(normalized.nocturne.volume, 17);
  assert.equal(normalized.nocturne.allNight, true);
  assert.equal(normalized.nocturne.durationMinutes, 60);
});

test('temporary queue ordering, removal, repeat loop, and empty queue states are deterministic', () => {
  let queue = queueAdd([], 'a');
  queue = queueAdd(queue, 'b');
  queue = queueAdd(queue, 'c', { next: true });
  assert.deepEqual(queue, ['c','a','b']);
  queue = queueMove(queue, 0, 1);
  assert.deepEqual(queue, ['a','c','b']);
  queue = queueRemove(queue, 1);
  assert.deepEqual(queue, ['a','b']);
  assert.deepEqual(nextQueueTrack(queue), { id: 'a', queue: ['b'] });
  assert.deepEqual(nextQueueTrack([], { repeat: 'all', loop: ['a','b'] }), { id: 'a', queue: ['b'] });
  assert.deepEqual(nextQueueTrack([]), { id: null, queue: [] });
});

test('night source resolution only uses selected, favorited, or saved playable tracks', () => {
  const config = normalizeAudio({ ...defaultAudio(), tracks: [
    { id: 'cloud', name: 'Cloud', cloudPath: 'owned/cloud.mp3', favorite: true },
    { id: 'local', name: 'Local', hasFile: true },
    { id: 'catalog', name: 'Catalog', hasFile: false, favorite: true },
  ], playlists: [{ id: 'night-list', name: 'Night', trackIds: ['catalog','local','cloud'] }] });
  assert.deepEqual(nightPlaybackIds(config, { source: 'playlist', playlistId: 'night-list' }), ['local','cloud']);
  assert.deepEqual(nightPlaybackIds(config, { source: 'favorites' }), ['cloud']);
  assert.deepEqual(nightPlaybackIds(config, { source: 'selected', trackIds: ['catalog','cloud'] }), ['cloud']);
});

test('night queue restores the selected source after reload and repeats the full selection only in repeat-all mode', () => {
  assert.deepEqual(nightQueueState(['a','b','c'], 'all'), { pending: ['b','c'], loop: ['a','b','c'] });
  assert.deepEqual(nightQueueState(['a','b'], 'off'), { pending: ['b'], loop: [] });
  assert.deepEqual(nightQueueState(['a'], 'one'), { pending: [], loop: [] });
  assert.deepEqual(nightQueueState([], 'all'), { pending: [], loop: [] });
});

test('night timer uses an absolute deadline and reconciles elapsed sessions after suspension', () => {
  const deadline = nightDeadline(1_000, 15);
  assert.equal(deadline, 901_000);
  assert.equal(remainingNightTime(deadline, 901_001), 0);
  assert.equal(remainingNightTime(deadline, 800_000), 101_000);
  assert.equal(nightDeadline(100, 0), null);
  assert.equal(formatAudioTime(91.9), '1:31');
});

test('Nocturne UI retains imperial language and audio dock stays collapsed when a notice exists', () => {
  const config = normalizeAudio();
  const player = { track: '', playlist: '', playing: false, blocked: false, progress: 0, currentTime: 0, duration: 0,
    queue: [], notice: 'A playback error needs attention.', voicePlaying: false, nightRemaining: null,
    beginNightSession() {}, endNightSession() {}, pause() {}, resume() {}, stop() {}, skip() {}, previous() {},
    setRepeat() {}, toggleShuffle() {}, seek() {}, clearQueue() {}, removeQueued() {}, moveQueued() {} };
  const night = renderToStaticMarkup(React.createElement(Nocturne, { config, update() {}, player, identity: 'The Phoenix' }));
  assert.match(night, /NOCTURNE/);
  assert.match(night, /The Sovereign/);
  assert.match(night, /The Phoenix/);
  assert.match(night, /Begin night session/);
  const dock = renderToStaticMarkup(React.createElement(AudioDock, { config, update() {}, player, section: 'Overview', go() {} }));
  assert.match(dock, /class="audio-dock /);
  assert.doesNotMatch(dock, /class="audio-dock expanded/);
  assert.match(dock, /A playback error needs attention/);
});

