import { supabase } from './supabase.js';
import { getStorageUser } from './storage.js';
import { validatePrivateAudioFile } from './privateAudioStorage.js';
import { SHARED_MUSIC_BUCKET, SHARED_MUSIC_MAX_BYTES, sharedMusicObjectPath, sharedTrackMetadata } from './sharedMusicModel.js';
import { validateSharedMusicBackup } from './sharedMusicBackupModel.js';
import { blobToBase64 } from './base64.js';

const env = import.meta.env || {};
const configuredKey = String(env.VITE_IMPERIUM_SHARED_MUSIC_LIBRARY_KEY || '');
export const sharedMusicEnabled = env.VITE_IMPERIUM_SHARED_MUSIC_ENABLED === 'true' && configuredKey.length >= 8 && Boolean(supabase);
const inFlight = new Map();
const columns = 'id,library_id,sha256,title,artist,object_path,content_type,byte_size,created_by,created_at,updated_at,archived_at';
const allowedTypes = new Set(['audio/aac','audio/flac','audio/m4a','audio/mp3','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/webm','audio/x-flac','audio/x-m4a','audio/x-wav']);
function contentTypeFor(file) {
  const type = String(file?.type || '').split(';')[0].trim().toLowerCase();
  if (allowedTypes.has(type)) return type;
  const extension = /\.([a-z0-9]+)$/i.exec(String(file?.name || ''))?.[1]?.toLowerCase();
  const byExtension = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };
  return byExtension[extension] || '';
}

function ensureEnabled() {
  if (!sharedMusicEnabled) throw new Error('The shared Music Bank is not enabled for this build.');
  if (!supabase) throw new Error('Supabase is not configured for the shared Music Bank.');
  const userId = getStorageUser();
  if (!userId) throw new Error('Sign in to access the shared Music Bank.');
  return userId;
}
async function resolveLibrary() {
  const expectedUser = ensureEnabled();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || auth?.user?.id !== expectedUser) {
    const error = new Error('Your account session changed. Sign in again before using shared music.');
    error.code = 'MUSIC_ACCOUNT_CHANGED';
    throw error;
  }
  const { data, error } = await supabase.from('imperium_music_libraries')
    .select('id,library_key,display_name').eq('library_key', configuredKey).maybeSingle();
  if (error) throw new Error('The shared Music Bank could not be checked. Confirm the reviewed migration and membership setup.');
  if (!data?.id) {
    const error = new Error('This account is not a member of the configured shared Music Bank.');
    error.code = 'MUSIC_MEMBERSHIP_REQUIRED';
    throw error;
  }
  return { ...data, userId: expectedUser };
}
function currentUserOrThrow(userId) {
  if (getStorageUser() !== userId) {
    const error = new Error('The signed-in account changed. The shared music operation was stopped.');
    error.code = 'MUSIC_ACCOUNT_CHANGED';
    throw error;
  }
}
async function digest(blob) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure audio content verification is unavailable in this browser.');
  const result = await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(result)].map(value => value.toString(16).padStart(2, '0')).join('');
}
async function verifiedDownload(library, path, expectedHash) {
  currentUserOrThrow(library.userId);
  const { data, error } = await supabase.storage.from(SHARED_MUSIC_BUCKET).download(path);
  if (error || !data) throw new Error(error?.message || 'The shared audio object is unavailable.');
  if (await digest(data) !== expectedHash) throw new Error('The shared audio object did not match its saved content fingerprint.');
  return data;
}
async function findByHash(libraryId, sha256) {
  const { data, error } = await supabase.from('imperium_shared_music_tracks').select(columns)
    .eq('library_id', libraryId).eq('sha256', sha256).maybeSingle();
  if (error) throw new Error('The shared Music Bank could not check for an existing copy.');
  return data || null;
}
async function ensureCloudObject(library, path, file, sha256) {
  try {
    const existing = await verifiedDownload(library, path, sha256);
    if (existing.size !== file.size) throw new Error('A shared object at this content path has an unexpected size.');
    return true;
  } catch (readError) {
    if (readError?.message?.includes('did not match') || readError?.message?.includes('unexpected size')) throw readError;
  }
  currentUserOrThrow(library.userId);
  const { error } = await supabase.storage.from(SHARED_MUSIC_BUCKET).upload(path, file, {
    contentType: String(file.type || 'application/octet-stream').toLowerCase(),
    cacheControl: '300',
    upsert: false,
  });
  if (error) {
    // Another authorized member may have uploaded identical bytes concurrently.
    // Only accept that race after downloading and hashing the exact private object.
    const raced = await verifiedDownload(library, path, sha256).catch(() => null);
    if (!raced || raced.size !== file.size) throw new Error(error.message || 'Shared audio upload failed. The local original was kept.');
  }
  const downloaded = await verifiedDownload(library, path, sha256);
  if (downloaded.size !== file.size) throw new Error('The shared upload size did not match the selected audio.');
  return true;
}

export async function getSharedMusicLibrary() {
  return resolveLibrary();
}

export async function listSharedMusicTracks({ includeArchived = true } = {}) {
  const library = await resolveLibrary();
  let query = supabase.from('imperium_shared_music_tracks').select(columns).eq('library_id', library.id).order('title');
  if (!includeArchived) query = query.is('archived_at', null);
  const { data, error } = await query;
  if (error) throw new Error('Shared Music Bank records could not be loaded.');
  return { library, tracks: data || [] };
}

export async function exportSharedMusicBackup() {
  const { library, tracks } = await listSharedMusicTracks({ includeArchived: true });
  const objectFiles = new Map();
  for (const track of tracks) {
    currentUserOrThrow(library.userId);
    const objectPath = String(track.object_path || '');
    if (!objectPath || !track.sha256) throw new Error(`Shared track “${track.title || track.id}” is missing its verified object reference.`);
    if (objectFiles.has(objectPath)) {
      const previous = objectFiles.get(objectPath);
      if (previous.sha256 !== String(track.sha256) || previous.size !== Number(track.byte_size)) {
        throw new Error(`Shared track “${track.title || track.id}” conflicts with another saved reference to the same object.`);
      }
      continue;
    }
    const blob = await verifiedDownload(library, objectPath, track.sha256);
    if (blob.size !== Number(track.byte_size)) throw new Error(`Shared track “${track.title || track.id}” has a size mismatch; no complete library backup was produced.`);
    objectFiles.set(objectPath, {
      id: String(track.id), path: objectPath, type: String(track.content_type || blob.type || 'application/octet-stream'),
      size: blob.size, sha256: String(track.sha256), data: await blobToBase64(blob),
    });
  }
  currentUserOrThrow(library.userId);
  return {
    format: 'imperium-shared-music', version: 1, createdAt: new Date().toISOString(), libraryId: library.id,
    trackCount: tracks.length, objectCount: objectFiles.size,
    tracks: tracks.map(track => ({ id: String(track.id), title: String(track.title || ''), artist: String(track.artist || ''),
      sha256: String(track.sha256), objectPath: String(track.object_path), contentType: String(track.content_type || ''),
      byteSize: Number(track.byte_size) || 0, createdAt: track.created_at || '', updatedAt: track.updated_at || '', archivedAt: track.archived_at || '' })),
    audioFiles: [...objectFiles.values()], complete: true,
  };
}

export async function restoreSharedMusicBackup(payload, { confirmSharedChanges = false } = {}) {
  if (!confirmSharedChanges) throw new Error('Confirm that this restore may add or update tracks visible to both shared-library members.');
  const library = await resolveLibrary();
  const { tracks, files } = validateSharedMusicBackup(payload, library.id);
  const restored = [];
  for (const track of tracks) {
    currentUserOrThrow(library.userId);
    const hash = String(track?.sha256 || '').toLowerCase();
    const path = String(track?.objectPath || '');
    const file = files.get(path);
    const byId = await supabase.from('imperium_shared_music_tracks').select(columns).eq('library_id', library.id).eq('id', track.id).maybeSingle();
    if (byId.error) throw new Error('The shared library could not be checked before restoring track metadata.');
    if (byId.data && String(byId.data.sha256).toLowerCase() !== hash) {
      throw new Error(`A different current track already uses the saved identifier for “${track.title}”. No metadata was changed.`);
    }
    const byHash = await findByHash(library.id, hash);
    if (byHash && String(byHash.id) !== String(track.id)) {
      throw new Error(`The same audio already exists under a different shared identifier (“${track.title}”). Review this conflict before restoring.`);
    }
    const bytes = Uint8Array.from(atob(String(file.data || '')), value => value.charCodeAt(0));
    const blob = new Blob([bytes], { type: String(file.type || track.contentType || 'application/octet-stream') });
    if (blob.size !== Number(track.byteSize) || await digest(blob) !== hash) {
      throw new Error(`The audio file for “${track.title}” failed its integrity check.`);
    }
    let existingObject = await supabase.storage.from(SHARED_MUSIC_BUCKET).download(path);
    if (!existingObject.data) {
      const uploaded = await supabase.storage.from(SHARED_MUSIC_BUCKET).upload(path, blob, { contentType: String(track.contentType || blob.type), upsert: false });
      if (uploaded.error) {
        existingObject = await supabase.storage.from(SHARED_MUSIC_BUCKET).download(path);
        if (!existingObject.data) throw new Error(`Could not restore “${track.title}”: ${uploaded.error.message || 'cloud upload failed'}`);
      } else {
        existingObject = await supabase.storage.from(SHARED_MUSIC_BUCKET).download(path);
      }
    }
    if (!existingObject.data || existingObject.data.size !== blob.size || await digest(existingObject.data) !== hash) {
      throw new Error(`The cloud copy for “${track.title}” could not be verified after restore.`);
    }
    currentUserOrThrow(library.userId);
    const values = { title: String(track.title).trim().slice(0, 300), artist: String(track.artist || '').slice(0, 300),
      object_path: path, sha256: hash, content_type: String(track.contentType || blob.type), byte_size: blob.size,
      updated_at: new Date().toISOString(), archived_at: track.archivedAt || null };
    if (byId.data) {
      const { error } = await supabase.from('imperium_shared_music_tracks').update(values).eq('library_id', library.id).eq('id', track.id);
      if (error) throw new Error(`Cloud audio for “${track.title}” was verified, but its metadata could not be restored.`);
    } else {
      const { error } = await supabase.from('imperium_shared_music_tracks').insert({ ...values, id: track.id, library_id: library.id, created_by: library.userId });
      if (error) throw new Error(`Cloud audio for “${track.title}” was verified, but its metadata could not be added: ${error.message}`);
    }
    restored.push(String(track.id));
  }
  return { restoredCount: restored.length, libraryId: library.id };
}

export async function uploadSharedMusic(file, { title, artist = '', existingTrackId = '' } = {}) {
  validatePrivateAudioFile(file);
  if (!Number.isFinite(file.size) || file.size > SHARED_MUSIC_MAX_BYTES) throw new Error('Shared music files must be 50 MiB or smaller.');
  const contentType = contentTypeFor(file);
  if (!contentType) throw new Error('This audio type is not accepted by the shared Music Bank. Save it as MP3, M4A or WAV and retry.');
  const library = await resolveLibrary();
  const sha256 = await digest(file);
  const lockKey = `${library.id}:${sha256}`;
  if (inFlight.has(lockKey)) return { ...(await inFlight.get(lockKey)), reused: true };
  const execute = async () => {
    currentUserOrThrow(library.userId);
    const metadata = sharedTrackMetadata({ name: title || file.name?.replace(/\.[^.]+$/, '') || 'Untitled track', artist });
    if (!metadata.title) throw new Error('Enter a title before sharing this audio.');
    const existingHash = await findByHash(library.id, sha256);
    let target = existingHash;
    if (!target && existingTrackId) {
      const lookup = await supabase.from('imperium_shared_music_tracks').select(columns).eq('library_id', library.id).eq('id', existingTrackId).maybeSingle();
      if (lookup.error) throw new Error('The shared song could not be checked before replacing its audio.');
      if (!lookup.data) throw new Error('The shared song no longer exists. Refresh the Music Bank before replacing it.');
      target = lookup.data;
    }
    const path = target?.object_path || sharedMusicObjectPath(library.id, sha256);
    const cloudFile = file.type === contentType ? file : new File([file], file.name || 'shared-audio', { type: contentType, lastModified: file.lastModified || Date.now() });
    await ensureCloudObject(library, path, cloudFile, sha256);
    currentUserOrThrow(library.userId);
    if (existingHash) {
      // Exact content is reused. Update shared title/artist only when explicitly supplied.
      if (metadata.title !== existingHash.title || metadata.artist !== existingHash.artist) {
        const { data, error } = await supabase.from('imperium_shared_music_tracks').update({
          title: metadata.title, artist: metadata.artist, updated_at: new Date().toISOString(),
        }).eq('library_id', library.id).eq('id', existingHash.id).select(columns).single();
        if (error || !data) throw new Error(error?.message || 'The shared song details could not be saved.');
        return { track: data, library, sha256, reused: true };
      }
      return { track: existingHash, library, sha256, reused: true };
    }
    if (target?.id) {
      const { data, error } = await supabase.from('imperium_shared_music_tracks').update({
        sha256, object_path: path, content_type: contentType, byte_size: file.size,
        title: metadata.title, artist: metadata.artist, updated_at: new Date().toISOString(), archived_at: null,
      }).eq('library_id', library.id).eq('id', target.id).select(columns).maybeSingle();
      if (error) {
        // A row with the same content hash won a concurrent replacement. Preserve it.
        const raced = await findByHash(library.id, sha256);
        if (raced) return { track: raced, library, sha256, reused: true };
        throw new Error(error.message || 'The shared replacement could not be saved.');
      }
      if (!data) throw new Error('The shared replacement was not confirmed by the database.');
      return { track: data, library, sha256, reused: false };
    }
    const { data, error } = await supabase.from('imperium_shared_music_tracks').insert({
      library_id: library.id, sha256, title: metadata.title, artist: metadata.artist, object_path: path,
      content_type: contentType, byte_size: file.size, created_by: library.userId,
    }).select(columns).single();
    if (error) {
      const raced = await findByHash(library.id, sha256);
      if (!raced) throw new Error(error.message || 'The shared track metadata could not be saved.');
      return { track: raced, library, sha256, reused: true };
    }
    return { track: data, library, sha256, reused: false };
  };
  const promise = typeof navigator !== 'undefined' && navigator.locks?.request
    ? navigator.locks.request(`imperium-shared-music:${lockKey}`, execute)
    : execute();
  inFlight.set(lockKey, promise);
  try { return await promise; } finally { if (inFlight.get(lockKey) === promise) inFlight.delete(lockKey); }
}

export async function updateSharedMusicMetadata(trackId, { title, artist = '' } = {}) {
  const library = await resolveLibrary();
  const metadata = sharedTrackMetadata({ name: title, artist });
  if (!metadata.title) throw new Error('Enter a song title before saving.');
  currentUserOrThrow(library.userId);
  const { data, error } = await supabase.from('imperium_shared_music_tracks').update({
    title: metadata.title, artist: metadata.artist, updated_at: new Date().toISOString(),
  }).eq('library_id', library.id).eq('id', trackId).select(columns).maybeSingle();
  if (error || !data) throw new Error(error?.message || 'Shared song details could not be saved.');
  return data;
}

export async function archiveSharedMusicTrack(trackId, archived = true) {
  const library = await resolveLibrary();
  currentUserOrThrow(library.userId);
  const { data, error } = await supabase.from('imperium_shared_music_tracks').update({
    archived_at: archived ? new Date().toISOString() : null, updated_at: new Date().toISOString(),
  }).eq('library_id', library.id).eq('id', trackId).select(columns).maybeSingle();
  if (error || !data) throw new Error(error?.message || 'The shared song could not be updated.');
  return data;
}

export async function signedSharedMusicUrl(path, expiresIn = 600) {
  const library = await resolveLibrary();
  const normalized = String(path || '').replace(/^\/+/, '');
  if (normalized.split('/').length !== 3 || normalized.split('/')[0] !== library.id) {
    throw new Error('That shared music file is outside the authorized library.');
  }
  const { data, error } = await supabase.storage.from(SHARED_MUSIC_BUCKET).createSignedUrl(normalized, expiresIn);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'An authorized shared music link could not be created.');
  return data.signedUrl;
}

// Download through the existing membership-checked library resolver. A path is
// accepted only when it belongs to a currently active row in this member's library.
export async function downloadSharedMusic(path) {
  const { library, tracks } = await listSharedMusicTracks({ includeArchived: false });
  const normalized = String(path || '').replace(/^\/+/, '');
  if (normalized.split('/').length !== 3 || normalized.split('/')[0] !== library.id) {
    throw new Error('That shared song is outside the authorized library.');
  }
  const track = tracks.find(item => item.object_path === normalized && !item.archived_at);
  if (!track) throw new Error('That shared song is unavailable or archived. Reconnect and refresh the Music Bank.');
  const blob = await verifiedDownload(library, normalized, track.sha256);
  if (Number(track.byte_size) > 0 && blob.size !== Number(track.byte_size)) {
    throw new Error('The shared song size did not match its verified library record.');
  }
  return { blob, sha256: track.sha256, contentType: track.content_type || blob.type || 'application/octet-stream', size: blob.size };
}

export async function subscribeSharedMusic(onChange) {
  const library = await resolveLibrary();
  const channel = supabase.channel(`imperium-shared-music:${library.id}:${library.userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'imperium_shared_music_tracks', filter: `library_id=eq.${library.id}` }, event => onChange?.(event))
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

