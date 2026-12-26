import { supabase } from './supabase.js';

let activeUserId = null;
export function setStorageUser(userId) { activeUserId = userId || null; }
export function getStorageUser() { return activeUserId; }
function requireUser() {
  if (!supabase || !activeUserId) throw new Error('Sign in to access your private IMPERIUM workspace.');
  return activeUserId;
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

export async function readWorkspace() {
  const userId = requireUser();
  const { data, error } = await supabase.from('imperium_workspaces').select('workspace').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.workspace || null;
}
export async function writeWorkspace(value) {
  const userId = requireUser();
  const { error } = await supabase.from('imperium_workspaces').upsert({ user_id: userId, workspace: value, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
}
export async function restoreWorkspace(workspace, records, audioFiles = []) {
  const userId = requireUser();
  const { error: workspaceError } = await supabase.from('imperium_workspaces').upsert({ user_id: userId, workspace, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (workspaceError) throw workspaceError;
  const { error: deleteError } = await supabase.from('imperium_research').delete().eq('user_id', userId);
  if (deleteError) throw deleteError;
  if (records.length) {
    const { error } = await supabase.from('imperium_research').insert(records.map(record => ({ user_id: userId, record_id: record.id, record })));
    if (error) throw error;
  }
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    const store = tx.objectStore('audio'); store.clear(); audioFiles.forEach(file => store.put(file));
    tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error || new Error('Audio restore failed.'));
  });
  db.close();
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
