export const SHARED_MUSIC_BUCKET = 'imperium-shared-music';
export const SHARED_MUSIC_MAX_BYTES = 50 * 1024 * 1024;

const record = value => value && typeof value === 'object' && !Array.isArray(value);

export function sharedMusicObjectPath(libraryId, sha256) {
  const library = String(libraryId || '');
  const hash = String(sha256 || '').toLowerCase();
  if (!/^[0-9a-f-]{36}$/i.test(library) || !/^[a-f0-9]{64}$/.test(hash)) {
    throw new Error('Shared music content could not be identified safely.');
  }
  return `${library}/${hash.slice(0, 2)}/${hash}`;
}

export function mergeSharedMusicTracks(personalTracks = [], sharedRows = []) {
  const tracks = (Array.isArray(personalTracks) ? personalTracks : []).map(track => record(track) ? { ...track } : track);
  const rows = Array.isArray(sharedRows) ? sharedRows : [];
  const merged = [...tracks];
  for (const row of rows) {
    if (!row?.id || !row?.object_path || !row?.sha256) continue;
    let index = merged.findIndex(track => track &&
      (String(track.sharedTrackId || '') === String(row.id) ||
       ([track.sharedContentHash, track.cloudHash].some(hash => hash && String(hash).toLowerCase() === String(row.sha256).toLowerCase()))));
    let personal;
    if (index >= 0) {
      personal = merged[index];
    } else {
      const id = `shared-${row.id}`;
      const existingIndex = merged.findIndex(track => track && String(track.id) === id);
      if (existingIndex >= 0) {
        index = existingIndex;
        personal = merged[index];
      } else {
        personal = {
          id, favorite: false, tags: [], links: [], volume: 100, hasFile: false,
          sharedTrackId: String(row.id), sharedContentHash: String(row.sha256),
          sharedStoragePath: String(row.object_path), sharedSyncStatus: 'cloud-synced',
        };
        merged.push(personal);
        index = merged.length - 1;
      }
    }
    merged[index] = {
      ...personal,
      name: String(row.title || personal.name || 'Untitled track'),
      artist: String(row.artist || ''),
      sharedTrackId: String(row.id),
      sharedContentHash: String(row.sha256),
      sharedStoragePath: String(row.object_path),
      sharedContentType: String(row.content_type || ''),
      sharedByteSize: Number(row.byte_size) || 0,
      sharedArchivedAt: row.archived_at || '',
      sharedSyncStatus: 'cloud-synced',
    };
  }
  return merged;
}

export function sharedTrackMetadata(track) {
  return {
    title: String(track?.name || '').trim().slice(0, 300),
    artist: String(track?.artist || '').trim().slice(0, 300),
  };
}

