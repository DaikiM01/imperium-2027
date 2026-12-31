import { supabase } from './supabase.js';

let activeUserId = null;
export function setStorageUser(userId) { activeUserId = userId || null; }
export function getStorageUser() { return activeUserId; }
function requireUser(expectedUserId) {
  if (!supabase || !activeUserId) throw new Error('Sign in to access your private IMPERIUM workspace.');
  if (expectedUserId && activeUserId !== expectedUserId) {
    const error = new Error('The signed-in account changed before this save could finish. The previous account was not modified.');
    error.code = 'WORKSPACE_ACCOUNT_CHANGED';
    throw error;
  }
  if (expectedUserId) return expectedUserId;
  return activeUserId;
}
async function verifyStorageSession(userId) {
  const { data, error } = await supabase.auth.getUser();
  if (error || data?.user?.id !== userId) {
    const changed = new Error('The signed-in account changed before this save could finish. The previous account was not modified.');
    changed.code = 'WORKSPACE_ACCOUNT_CHANGED';
    throw changed;
  }
}

// Device-local audio blobs are namespaced by authenticated user. Personal workspace
// and research records are stored remotely and protected by Supabase RLS.
export function database() {
  const userId = requireUser();
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`imperium-local-${userId}`, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('workspace')) db.createObjectStore('workspace');
      if (!db.objectStoreNames.contains('research')) db.createObjectStore('research', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function audioFileOperation(mode, action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('audio', mode);
    const request = action(tx.objectStore('audio'));
    tx.oncomplete = () => { db.close(); resolve(request?.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Audio storage failed.')); };
  });
}
export const getAudioFile = id => audioFileOperation('readonly', store => store.get(id));
export const getAudioFiles = () => audioFileOperation('readonly', store => store.getAll());
export const putAudioFile = file => audioFileOperation('readwrite', store => store.put(file));
export const deleteAudioFile = id => audioFileOperation('readwrite', store => store.delete(id));

export class WorkspaceConflictError extends Error {
  constructor(message = 'This workspace changed on another device. Your local edits are still here, but were not saved over the newer version.') {
    super(message);
    this.name = 'WorkspaceConflictError';
    this.code = 'WORKSPACE_CONFLICT';
  }
}

export async function readWorkspaceSnapshot(expectedUserId) {
  const userId = requireUser(expectedUserId);
  await verifyStorageSession(userId);
  const { data, error } = await supabase.from('imperium_workspaces').select('workspace,updated_at').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return { workspace: data?.workspace || null, updatedAt: data?.updated_at || null };
}
export async function readWorkspace(expectedUserId) {
  return (await readWorkspaceSnapshot(expectedUserId)).workspace;
}
export async function writeWorkspace(value, { userId: expectedUserId, expectedUpdatedAt } = {}) {
  const userId = requireUser(expectedUserId);
  await verifyStorageSession(userId);
  let expected = expectedUpdatedAt;
  if (expected === undefined) expected = (await readWorkspaceSnapshot(userId)).updatedAt;
  const previousMs = expected ? Date.parse(expected) : 0;
  const updatedAt = new Date(Math.max(Date.now(), Number.isFinite(previousMs) ? previousMs + 1 : 0)).toISOString();
  const row = { user_id: userId, workspace: value, updated_at: updatedAt };
  const query = expected === null
    ? supabase.from('imperium_workspaces').insert(row)
    : supabase.from('imperium_workspaces').update({ workspace: value, updated_at: updatedAt }).eq('user_id', userId).eq('updated_at', expected);
  const { data, error } = await query.select('updated_at').maybeSingle();
  if (error) {
    if (error.code === '23505') throw new WorkspaceConflictError();
    throw error;
  }
  if (!data?.updated_at) throw new WorkspaceConflictError();
  return { updatedAt: data.updated_at };
}
export async function restoreWorkspace(workspace, records, audioFiles = [], { userId: expectedUserId, expectedUpdatedAt } = {}) {
  const userId = requireUser(expectedUserId);
  const revision = await writeWorkspace(workspace, { userId, expectedUpdatedAt });
  await verifyStorageSession(userId);
  const { error: deleteError } = await supabase.from('imperium_research').delete().eq('user_id', userId);
  if (deleteError) throw deleteError;
  if (records.length) {
    await verifyStorageSession(userId);
    const { error } = await supabase.from('imperium_research').insert(records.map(record => ({ user_id: userId, record_id: record.id, record })));
    if (error) throw error;
  }
  const db = await database();
  try { await verifyStorageSession(userId); }
  catch (error) { db.close(); throw error; }
  await new Promise((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    // Merge backup originals by stable ID. An emergency or partial backup must
    // never clear unrelated device-local audio that was not included in it.
    const store = tx.objectStore('audio'); audioFiles.forEach(file => store.put(file));
    tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error || new Error('Audio restore failed.'));
  });
  db.close();
  await verifyStorageSession(userId);
  return revision;
}
export function legacyData() {
  // Shared legacy browser data is intentionally not auto-imported into an account.
  // Its owner cannot be established safely; preserve it for explicit manual recovery.
  return { name: '', journal: [], intentions: [] };
}
export function readPicture(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Choose an image file.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('This image format could not be opened.'));
      image.onload = () => {
        const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
