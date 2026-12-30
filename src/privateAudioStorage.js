import { supabase } from './supabase.js';
import { getStorageUser } from './storage.js';
import { Upload } from 'tus-js-client';

export const PRIVATE_AUDIO_BUCKET = 'imperium-private-audio';
export const MAX_PRIVATE_AUDIO_BYTES = 50 * 1024 * 1024;
const env = import.meta.env || {};
// Cloud sync stays opt-in per build so production can enable it only after the Storage checks pass.
export const privateAudioSyncEnabled = env.VITE_IMPERIUM_PRIVATE_AUDIO_ENABLED === 'true';
const supabaseUrl = env.VITE_SUPABASE_URL || '';
const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const allowedTypes = new Set([
  'audio/aac', 'audio/flac', 'audio/m4a', 'audio/mp3', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav',
  'audio/webm', 'audio/x-flac', 'audio/x-m4a', 'audio/x-wav',
]);
const extensionByType = {
  'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/m4a': 'm4a', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/x-flac': 'flac',
  'audio/x-m4a': 'm4a', 'audio/x-wav': 'wav',
};
const inFlightUploads = new Map();

function resolvedType(file) {
  const type = String(file?.type || '').toLowerCase();
  if (allowedTypes.has(type)) return type;
  const extension = /\.([a-z0-9]+)$/i.exec(String(file?.name || ''))?.[1]?.toLowerCase();
  return ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' })[extension] || '';
}
export function validatePrivateAudioFile(file) {
  if (!file || !resolvedType(file)) {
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
export function cleanPrivateAudioCategory(category = 'audio') {
  const value = String(category || '').toLowerCase();
  if (!/^[a-z0-9-]{1,32}$/.test(value)) throw new Error('Audio category must use 1–32 letters, numbers or hyphens.');
  return value;
}
export function isOwnedPrivateAudioPath(userId, path) {
  const normalized = String(path || '').replace(/^\/+/, '');
  const parts = normalized.split('/');
  return parts.length === 3 && parts[0] === String(userId || '') &&
    /^[a-z0-9-]{1,32}$/.test(parts[1]) && /^[a-zA-Z0-9_.-]{1,140}$/.test(parts[2]) && !parts[2].includes('..');
}
function ensureOwnedPath(userId, path) {
  const normalized = String(path || '').replace(/^\/+/, '');
  if (!isOwnedPrivateAudioPath(userId, normalized)) {
    throw new Error('That audio file does not belong to the signed-in account.');
  }
  return normalized;
}
async function digest(blob) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure file verification is unavailable in this browser.');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('');
}
function verifyPlayableAudio(blob) {
  if (typeof Audio === 'undefined' || typeof URL?.createObjectURL !== 'function') {
    throw new Error('This browser cannot verify audio playback yet. Keep the original file and retry in a supported browser.');
  }
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const url = URL.createObjectURL(blob);
    let finished = false;
    const cleanup = () => { audio.oncanplay = null; audio.onerror = null; audio.pause(); audio.removeAttribute('src'); audio.load(); URL.revokeObjectURL(url); };
    const done = (error = null) => {
      if (finished) return;
      finished = true; clearTimeout(timer); cleanup();
      error ? reject(error) : resolve();
    };
    const timer = setTimeout(() => done(new Error('The cloud copy downloaded, but the browser could not verify that it is playable. Retry or re-upload the original.')), 15000);
    audio.preload = 'auto';
    audio.oncanplay = () => done();
    audio.onerror = () => done(new Error('The cloud copy downloaded, but the browser could not decode the audio file.'));
    audio.src = url;
    audio.load();
  });
}
function resumableEndpoint() {
  if (!supabaseUrl) throw new Error('Supabase is not configured for private audio.');
  const parsed = new URL(supabaseUrl);
  const host = parsed.hostname;
  if (host.endsWith('.supabase.co')) {
    const projectRef = host.slice(0, -'.supabase.co'.length);
    return `https://${projectRef}.storage.supabase.co/storage/v1/upload/resumable`;
  }
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/upload/resumable`;
}
async function uploadResumable(file, path, userId, onProgress) {
  if (!publishableKey) throw new Error('The Supabase publishable key is not configured.');
  const { data, error } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (error || !token || data.session.user?.id !== userId) throw new Error('Your account session changed. Sign in again before syncing audio.');
  await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: resumableEndpoint(),
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { apikey: publishableKey, authorization: `Bearer ${token}`, 'x-upsert': 'true' },
      metadata: { bucketName: PRIVATE_AUDIO_BUCKET, objectName: path, contentType: file.type.toLowerCase(), cacheControl: '300' },
      chunkSize: 6 * 1024 * 1024,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => `imperium:${userId}:${path}:${file.size}:${file.type}:${file.lastModified || 0}`,
      onProgress: (sent, total) => onProgress?.(total ? Math.min(99, Math.round(sent / total * 100)) : 0),
      onError: reject,
      onSuccess: resolve,
    });
    upload.findPreviousUploads().then(previous => {
      if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    }).catch(reject);
  });
  onProgress?.(100);
}
export async function downloadPrivateAudio(path) {
  const userId = await verifiedUserId();
  const ownedPath = ensureOwnedPath(userId, path);
  const { data, error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).download(ownedPath);
  if (error || !data) throw new Error(error?.message || 'The private audio file could not be downloaded.');
  return data;
}
export async function uploadPrivateAudio(file, id, category = 'audio', options = {}) {
  validatePrivateAudioFile(file);
  const userId = await verifiedUserId();
  const safeCategory = cleanPrivateAudioCategory(category);
  const contentType = resolvedType(file);
  const sha256 = await digest(file);
  // Content-addressed paths make retries idempotent and keep replacements from
  // serving a stale CDN copy while preserving the app's stable recording ID.
  const path = `${userId}/${safeCategory}/${cleanId(id)}-${sha256.slice(0, 20)}.${extensionByType[contentType]}`;
  const key = `${userId}:${path}`;
  const active = inFlightUploads.get(key);
  if (active) {
    const result = await active;
    options.onProgress?.(100);
    return { ...result, reused: true };
  }
  const executeUpload = async () => {
    try {
      const existing = await downloadPrivateAudio(path);
      if (existing.size === file.size && await digest(existing) === sha256) {
        await verifyPlayableAudio(existing);
        options.onProgress?.(100);
        return { path, size: file.size, contentType, sha256, syncedAt: new Date().toISOString(), reused: true };
      }
    } catch { /* A missing object is uploaded below; RLS still guards the upload. */ }
    try { await uploadResumable(file, path, userId, options.onProgress); }
    catch (error) {
      // A retry may race with an earlier completed request for the same content path.
      const existing = await downloadPrivateAudio(path).catch(() => null);
      if (!existing || existing.size !== file.size || await digest(existing) !== sha256) throw new Error(error?.message || 'The private audio upload failed.');
    }
    const verified = await downloadPrivateAudio(path);
    if (verified.size !== file.size || await digest(verified) !== sha256) throw new Error('Cloud upload completed, but playback verification did not match the original file.');
    await verifyPlayableAudio(verified);
    return { path, size: file.size, contentType, sha256, syncedAt: new Date().toISOString(), reused: false };
  };
  const upload = typeof navigator !== 'undefined' && navigator.locks?.request
    ? navigator.locks.request(`imperium-private-audio-object:${key}`, executeUpload)
    : executeUpload();
  inFlightUploads.set(key, upload);
  try { return await upload; }
  finally { if (inFlightUploads.get(key) === upload) inFlightUploads.delete(key); }
}
export async function signedPrivateAudioUrl(path, expiresIn = 600) {
  const userId = await verifiedUserId();
  const ownedPath = ensureOwnedPath(userId, path);
  const { data, error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).createSignedUrl(ownedPath, expiresIn);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'The private audio link could not be created.');
  return data.signedUrl;
}
export async function verifyPrivateAudioPath(path) {
  // A signed URL is issued only after confirming the authenticated user and
  // UUID-owned path. Callers also compare the path with the user's own listing
  // so a stale reference cannot be mistaken for an available cloud object.
  await signedPrivateAudioUrl(path, 60);
  return true;
}
export async function listPrivateAudioCategory(category) {
  const userId = await verifiedUserId();
  const safeCategory = cleanPrivateAudioCategory(category);
  const entries = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).list(`${userId}/${safeCategory}`, { limit: 1000, offset });
    if (error) throw new Error(error.message || 'Private audio references could not be checked.');
    const page = data || [];
    entries.push(...page.filter(item => item?.name).map(item => ({ ...item, path: `${userId}/${safeCategory}/${item.name}` })));
    if (page.length < 1000) break;
    offset += 1000;
  }
  return entries;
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
  const { data: categories, error: categoryError } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).list(userId, { limit: 1000 });
  if (categoryError) throw new Error(categoryError.message || 'Private audio usage could not be read.');
  for (const item of categories || []) {
    if (!item.id && /^[a-z0-9-]{1,32}$/.test(item.name || '')) {
      let offset = 0;
      while (true) {
        const { data, error } = await supabase.storage.from(PRIVATE_AUDIO_BUCKET).list(`${userId}/${item.name}`, { limit: 1000, offset });
        if (error) throw new Error(error.message || 'Private audio usage could not be read.');
        entries.push(...(data || []));
        if ((data || []).length < 1000) break;
        offset += 1000;
      }
    }
  }
  return { files: entries.length, bytes: entries.reduce((total, item) => total + (Number(item.metadata?.size) || 0), 0) };
}
