import { isPlayable, playableIds } from './audioModel.js';

export function formatAudioTime(seconds) {
  const safe = Number.isFinite(Number(seconds)) ? Math.max(0, Math.floor(Number(seconds))) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export function queueAdd(queue, id, { next = false } = {}) {
  const current = Array.isArray(queue) ? queue.filter(value => typeof value === 'string') : [];
  if (typeof id !== 'string' || !id || current.includes(id)) return current;
  return next ? [id, ...current] : [...current, id];
}

export function queueRemove(queue, index) {
  if (!Array.isArray(queue) || !Number.isInteger(index) || index < 0 || index >= queue.length) return Array.isArray(queue) ? queue : [];
  return queue.filter((_, i) => i !== index);
}

export function queueMove(queue, index, offset) {
  if (!Array.isArray(queue) || !Number.isInteger(index) || !Number.isInteger(offset)) return Array.isArray(queue) ? queue : [];
  const target = index + offset;
  if (index < 0 || target < 0 || index >= queue.length || target >= queue.length) return queue;
  const next = [...queue];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function nightPlaybackIds(config, preferences = {}) {
  const source = preferences.source;
  if (source === 'favorites') return (config?.tracks || []).filter(track => track.favorite && isPlayable(track)).map(track => track.id);
  if (source === 'selected') {
    const selected = new Set(Array.isArray(preferences.trackIds) ? preferences.trackIds : []);
    return (config?.tracks || []).filter(track => selected.has(track.id) && isPlayable(track)).map(track => track.id);
  }
  return playableIds(config, preferences.playlistId || 'vault-night');
}

export function nightQueueState(ids, repeat = 'all') {
  const playable = Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && id) : [];
  return { pending: playable.slice(1), loop: repeat === 'all' ? playable : [] };
}

export function nightDeadline(now, minutes) {
  const start = Number(now), duration = Number(minutes);
  if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) return null;
  return start + Math.round(duration * 60_000);
}

export function remainingNightTime(deadline, now = Date.now()) {
  const end = Number(deadline);
  return Number.isFinite(end) && end > 0 ? Math.max(0, end - Number(now || 0)) : null;
}

export function nextQueueTrack(queue, { repeat = 'off', loop = [] } = {}) {
  if (Array.isArray(queue) && queue.length) return { id: queue[0], queue: queue.slice(1) };
  if (repeat === 'all' && Array.isArray(loop) && loop.length) return { id: loop[0], queue: loop.slice(1) };
  return { id: null, queue: Array.isArray(queue) ? queue : [] };
}

