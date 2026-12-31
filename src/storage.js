import { supabase } from './supabase.js';
import { stageResearchSnapshot, applyResearchSnapshot, sameStoredJson } from './researchRestore.js';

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

export class WorkspaceRestoreError extends Error {
  constructor(stage, cause) {
    const stageLabels = {
      preflight: 'checking the current account and workspace revision',
      'prepare-research': 'staging Academy and research records',
      workspace: 'saving the workspace snapshot',
      'remove-obsolete-research': 'removing records absent from the selected backup',
      'restore-local-audio': 'restoring device-local audio',
      verify: 'verifying the completed restore',
    };
    const effects = {
      preflight: 'No restore writes were started.',
      'prepare-research': 'The workspace was not replaced; some new backup research IDs may have been added, while existing research was left unchanged.',
      workspace: 'Some new research IDs may have been staged; obsolete research was not removed.',
      'remove-obsolete-research': 'The workspace snapshot was saved; research reconciliation may be partial.',
      'restore-local-audio': 'The workspace and research were saved; local audio restoration may be incomplete.',
      verify: 'Restore writes may have completed, but final verification did not confirm the result.',
    };
    super(`Restore stopped while ${stageLabels[stage] || 'saving restored data'}. ${effects[stage] || 'Do not assume the restore completed.'} ${cause?.message || 'Review the current account state before continuing.'} The selected backup is still available. Retry the same backup only after reviewing any newer-data conflict.`);
    this.name = 'WorkspaceRestoreError';
    this.code = 'WORKSPACE_RESTORE_PARTIAL';
    this.stage = stage;
    this.retryable = true;
    this.cause = cause;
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
export async function restoreWorkspace(workspace, records, audioFiles = [], { userId: expectedUserId, expectedUpdatedAt, onProgress = () => {} } = {}) {
  const userId = requireUser(expectedUserId);
  let stage = 'preflight';
  const progress = value => { try { onProgress(value); } catch {} };
  try {
    progress('Checking the current account and workspace version…');
    await verifyStorageSession(userId);
    const before = await readWorkspaceSnapshot(userId);
    const workspaceAlreadyRestored = sameStoredJson(before.workspace, workspace);
    if (!workspaceAlreadyRestored && expectedUpdatedAt !== undefined && before.updatedAt !== expectedUpdatedAt) {
      throw new WorkspaceConflictError('A newer workspace revision exists. No research or workspace data was changed; refresh and review the current account before restoring.');
    }

    // Stage records before the workspace write, and do not remove anything yet.
    // This makes a partial network failure additive and safe to retry.
    stage = 'prepare-research';
    progress('Staging missing research records…');
    const researchOps = {
      verifyOwner: () => verifyStorageSession(userId),
      readAll: async () => {
        const { data, error } = await supabase.from('imperium_research').select('record_id,record').eq('user_id', userId);
        if (error) throw error;
        return data || [];
      },
      insert: async record => {
        const { error } = await supabase.from('imperium_research').insert({ user_id: userId, record_id: record.id, record });
        if (error) throw error;
      },
      updateIfUnchanged: async (id, previous, record) => {
        const { data, error } = await supabase.from('imperium_research').update({ record })
          .eq('user_id', userId).eq('record_id', id).filter('record', 'eq', JSON.stringify(previous)).select('record_id').maybeSingle();
        if (error) throw error;
        return Boolean(data?.record_id);
      },
      removeIfUnchanged: async (id, previous) => {
        const { data, error } = await supabase.from('imperium_research').delete()
          .eq('user_id', userId).eq('record_id', id).filter('record', 'eq', JSON.stringify(previous)).select('record_id').maybeSingle();
        if (error) throw error;
        return Boolean(data?.record_id);
      },
    };
    const targetIds = await stageResearchSnapshot(records, researchOps);

    stage = 'workspace';
    progress('Saving the workspace snapshot…');
    await verifyStorageSession(userId);
    const current = await readWorkspaceSnapshot(userId);
    // A previous attempt may have saved the exact target before another step
    // failed. Recognize that state so retry can resume without overwriting a
    // newer, different workspace.
    const revision = sameStoredJson(current.workspace, workspace)
      ? { updatedAt: current.updatedAt }
      : await writeWorkspace(workspace, { userId, expectedUpdatedAt });

    stage = 'remove-obsolete-research';
    progress('Reconciling Academy and research records…');
    await applyResearchSnapshot(records, targetIds, researchOps);

    stage = 'restore-local-audio';
    progress('Merging local audio originals…');
    const db = await database();
    try {
      await verifyStorageSession(userId);
      await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', 'readwrite');
        // Merge by stable ID. A data-only or partial backup never clears audio
        // that was not included. IndexedDB commits the batch atomically.
        const store = tx.objectStore('audio'); audioFiles.forEach(file => store.put(file));
        tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error || new Error('Audio restore failed.'));
      });
    } finally { db.close(); }

    stage = 'verify';
    progress('Verifying the restored workspace…');
    await verifyStorageSession(userId);
    const verified = await readWorkspaceSnapshot(userId);
    if (!sameStoredJson(verified.workspace, workspace) || verified.updatedAt !== revision.updatedAt) {
      throw new WorkspaceConflictError('The workspace changed while restore was finishing. The newer version was kept. Review it before retrying.');
    }
    progress('Restore verified.');
    return revision;
  } catch (error) {
    if (error instanceof WorkspaceRestoreError) throw error;
    throw new WorkspaceRestoreError(stage, error);
  }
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
