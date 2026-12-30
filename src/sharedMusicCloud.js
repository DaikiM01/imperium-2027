import { supabase } from './supabase.js';
import { getStorageUser } from './storage.js';
import { validatePrivateAudioFile } from './privateAudioStorage.js';
import { SHARED_MUSIC_BUCKET, SHARED_MUSIC_MAX_BYTES, sharedMusicObjectPath, sharedTrackMetadata } from './sharedMusicModel.js';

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

export async function subscribeSharedMusic(onChange) {
  const library = await resolveLibrary();
  const channel = supabase.channel(`imperium-shared-music:${library.id}:${library.userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'imperium_shared_music_tracks', filter: `library_id=eq.${library.id}` }, event => onChange?.(event))
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

