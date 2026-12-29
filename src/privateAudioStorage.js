import { supabase } from './supabase.js';
import { getStorageUser } from './storage.js';

export const PRIVATE_AUDIO_BUCKET = 'imperium-private-audio';
export const MAX_PRIVATE_AUDIO_BYTES = 50 * 1024 * 1024;
const env = import.meta.env || {};
// This remains off until the bucket migration and direct two-account tests pass.
export const privateAudioSyncEnabled = env.VITE_IMPERIUM_PRIVATE_AUDIO_ENABLED === 'true';
const allowedTypes = new Set([
  'audio/aac', 'audio/flac', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav',
  'audio/webm', 'audio/x-flac', 'audio/x-m4a', 'audio/x-wav',
]);
const extensionByType = {
  'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/x-flac': 'flac',
  'audio/x-m4a': 'm4a', 'audio/x-wav': 'wav',
};

export function validatePrivateAudioFile(file) {
  if (!file || !allowedTypes.has(String(file.type || '').toLowerCase())) {
    throw new Error('Choose a supported audio file: MP3, M4A, AAC, WAV, OGG, WebM or FLAC.');
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_PRIVATE_AUDIO_BYTES) {
    throw new Error('Audio files must be between 1 byte and 50 MiB.');
  }
  return true;
}
function requireEnabled() {
  if (!privateAudioSyncEnabled) throw new Error('Private cloud audio is disabled until the Storage migration and two-account tests are complete.');
  if (!supabase) throw new Error('Supabase is not configured for private audio.');
  const userId = getStorageUser();
  if (!userId) throw new Error('Sign in to sync audio to your private account.');
  return userId;
}
async function verifiedUserId() {
  const expected = requireEnabled();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id || data.user.id !== expected) throw new Error('Your account session changed. Sign in again before syncing audio.');
  return expected;
}
function cleanId(id) {
  const value = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  if (!value) throw new Error('The audio item has no valid identifier.');
  return value;
}
function ensureOwnedPath(userId, path) {
  const normalized = String(path || '').replace(/^\/+/, '');
  if (!normalized.startsWith(`${userId}/audio/`) && !normalized.startsWith(`${userId}/voice/`)) {
    throw new Error('That audio file does not belong to the signed-in account.');
  }
  return normalized;
}
export async function uploadPrivateAudio(file, id, category = 'audio') {
  validatePrivateAudioFile(file);
  const userId = await verifiedUserId();
  if (!['audio', 'voice'].includes(category)) throw new Error('Unsupported private audio category.');
  const path = `${userId}/${category}/${cleanId(id)}.${extensionByType[file.type.toLowerCase()]}`;
  const { error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).upload(path, file, {
    upsert: true, contentType: file.type.toLowerCase(), cacheControl: '300',
  });
  if (error) throw new Error(error.message || 'The private audio upload failed.');
  return { path, size: file.size, contentType: file.type.toLowerCase() };
}
export async function signedPrivateAudioUrl(path, expiresIn = 600) {
  const userId = await verifiedUserId();
  const ownedPath = ensureOwnedPath(userId, path);
  const { data, error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).createSignedUrl(ownedPath, expiresIn);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'The private audio link could not be created.');
  return data.signedUrl;
}
export async function removePrivateAudio(path) {
  const userId = await verifiedUserId();
  const ownedPath = ensureOwnedPath(userId, path);
  const { error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).remove([ownedPath]);
  if (error) throw new Error(error.message || 'The private audio file could not be removed.');
}
export async function privateAudioUsage() {
  const userId = await verifiedUserId();
  const entries = [];
  for (const category of ['audio', 'voice']) {
    const { data, error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).list(`${userId}/${category}`, { limit: 1000 });
    if (error) throw new Error(error.message || 'Private audio usage could not be read.');
    entries.push(...(data || []));
  }
  return { files: entries.length, bytes: entries.reduce((total, item) => total + (Number(item.metadata?.size) || 0), 0) };
}
