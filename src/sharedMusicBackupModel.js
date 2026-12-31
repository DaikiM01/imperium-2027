import { sharedMusicObjectPath } from './sharedMusicModel.js';

const contentTypes = new Set(['audio/aac','audio/flac','audio/m4a','audio/mp3','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/webm','audio/x-flac','audio/x-m4a','audio/x-wav']);

export function validateSharedMusicBackup(payload, libraryId) {
  if (!payload || payload.format !== 'imperium-shared-music' || payload.version !== 1 || payload.complete !== true || payload.libraryId !== libraryId ||
      !Array.isArray(payload.tracks) || !Array.isArray(payload.audioFiles) || Number(payload.trackCount) !== payload.tracks.length || Number(payload.objectCount) !== payload.audioFiles.length) {
    throw new Error('This shared Music Cloud backup does not match the currently authorized library.');
  }
  if (new Set(payload.tracks.map(track => String(track?.id || ''))).size !== payload.tracks.length) throw new Error('The shared backup contains duplicate track identifiers.');
  const files = new Map(payload.audioFiles.map(file => [String(file?.path || ''), file]));
  if (files.size !== payload.audioFiles.length) throw new Error('The shared backup contains duplicate or missing audio object paths.');
  for (const track of payload.tracks) {
    const hash = String(track?.sha256 || '').toLowerCase();
    const path = String(track?.objectPath || '');
    const contentType = String(track?.contentType || '').toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(hash) || path !== sharedMusicObjectPath(libraryId, hash) ||
        !/^[0-9a-f-]{36}$/i.test(String(track?.id || '')) || !String(track.title || '').trim() || !contentTypes.has(contentType) ||
        !Number.isFinite(Number(track.byteSize)) || Number(track.byteSize) < 1 || Number(track.byteSize) > 50 * 1024 * 1024) {
      throw new Error('The shared backup contains a track with an invalid identity, file type or storage reference.');
    }
    const file = files.get(path);
    if (!file || String(file.sha256 || '').toLowerCase() !== hash || Number(file.size) !== Number(track.byteSize) ||
        String(file.type || '').toLowerCase() !== contentType || typeof file.data !== 'string') {
      throw new Error(`The audio file for “${track.title}” is missing or inconsistent in the shared backup.`);
    }
  }
  if (payload.tracks.some(track => !files.has(String(track.objectPath)))) throw new Error('The shared backup references an unlisted audio object.');
  return { tracks: payload.tracks, files };
}
