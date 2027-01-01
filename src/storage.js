import { supabase } from './supabase.js';
import { stageResearchSnapshot, applyResearchSnapshot, sameStoredJson } from './researchRestore.js';
import { resolveWorkspaceMerge } from './workspaceMerge.js';
import { nextWorkspaceOperation } from './offlineQueueModel.js';
import { reconcileWorkspaceOperation, sanitizeWorkspaceSyncDiagnostic } from './workspaceSyncProtocol.js';
import { reconcileResearchOperation } from './researchSyncProtocol.js';
import { withWorkspaceSyncLock } from './workspaceSyncLock.js';

let activeUserId = null;
const syncInFlight = new Map();
const researchSyncInFlight = new Map();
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
    const request = indexedDB.open(`imperium-local-${userId}`, 5);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('workspace')) db.createObjectStore('workspace');
      if (!db.objectStoreNames.contains('research')) db.createObjectStore('research', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('offlineAudio')) db.createObjectStore('offlineAudio', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'operationId' });
      if (!db.objectStoreNames.contains('syncMeta')) db.createObjectStore('syncMeta', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transaction(db, stores, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    try { result = action(tx); } catch (error) { tx.abort(); reject(error); return; }
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Local workspace storage failed.')); };
  });
}
function requestValue(request) { return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
function isNetworkFailure(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const text = `${error?.name || ''} ${error?.message || ''} ${error?.code || ''}`.toLowerCase();
  return /network|failed to fetch|fetch failed|timeout|connection|offline|failed to send/.test(text);
}
async function assertPreviouslyAuthenticatedOwner(userId) {
  if (getStorageUser() !== userId) throw new Error('The signed-in account changed. Offline changes remain under the previous account and were not exposed.');
  if (!supabase?.auth?.getSession) throw new Error('A previously authenticated local session is required for offline access.');
  const { data, error } = await supabase.auth.getSession();
  if (error || data?.session?.user?.id !== userId) throw new Error('Offline access is unavailable because this device has no saved session for the current account. Connect to the internet and sign in again.');
}
function sameJson(a, b) { return sameStoredJson(a, b); }
const newOperationId = () => globalThis.crypto?.randomUUID?.() || `op-${Date.now()}-${Math.random().toString(16).slice(2)}`;

async function localWorkspaceState(userId) {
  if (getStorageUser() !== userId) throw new Error('The signed-in account changed before local workspace access.');
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['workspace', 'outbox', 'syncMeta'], 'readonly');
    const workspaceRequest = tx.objectStore('workspace').get('snapshot');
    const outboxRequest = tx.objectStore('outbox').getAll();
    const metaRequest = tx.objectStore('syncMeta').get('last-confirmed');
    tx.oncomplete = () => { db.close(); resolve({ cached: workspaceRequest.result || null,
      operations: (outboxRequest.result || []).filter(item => item.userId === userId),
      lastConfirmedAt: metaRequest.result?.value || null }); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not read this device’s saved workspace.')); };
  });
}

async function cacheConfirmedWorkspace(userId, snapshot) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['workspace', 'outbox', 'syncMeta'], 'readwrite');
    const workspaceStore = tx.objectStore('workspace');
    const outboxStore = tx.objectStore('outbox');
    const getWorkspace = workspaceStore.get('snapshot');
    const getOperations = outboxStore.getAll();
    let currentReady = false, operationsReady = false, current, allOperations;
    const maybeCache = () => {
      if (!currentReady || !operationsReady) return;
      const operations = (allOperations || []).filter(item => item.userId === userId && item.operationType === 'workspace');
      const cached = current || {};
      if (!operations.length) workspaceStore.put({ userId, workspace: snapshot.workspace, serverWorkspace: snapshot.workspace,
        serverRevision: snapshot.updatedAt, cachedAt: new Date().toISOString(), pending: false }, 'snapshot');
      else if (cached.userId === userId) workspaceStore.put({ ...cached, serverWorkspace: snapshot.workspace,
        observedServerRevision: snapshot.updatedAt }, 'snapshot');
      tx.objectStore('syncMeta').put({ key: 'last-confirmed', value: new Date().toISOString() });
    };
    getWorkspace.onsuccess = () => { current = getWorkspace.result; currentReady = true; maybeCache(); };
    getOperations.onsuccess = () => { allOperations = getOperations.result; operationsReady = true; maybeCache(); };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not cache the confirmed workspace.')); };
  });
}

export async function readLocalWorkspaceSnapshot(expectedUserId) {
  const owner = requireUser(expectedUserId);
  await assertPreviouslyAuthenticatedOwner(owner);
  const state = await localWorkspaceState(owner);
  if (!state.cached || state.cached.userId !== owner || !Object.hasOwn(state.cached, 'workspace')) {
    const error = new Error('This account has no previously verified workspace on this device. Connect once to load it before using offline access.');
    error.code = 'OFFLINE_WORKSPACE_NOT_CACHED';
    throw error;
  }
  if (!state.operations.length && state.cached.workspace === null) {
    const error = new Error('This account has not yet loaded an existing cloud workspace on this device. Connect while online before using offline access.');
    error.code = 'OFFLINE_WORKSPACE_NOT_CACHED';
    throw error;
  }
  return { workspace: state.cached.workspace, updatedAt: state.cached.serverRevision ?? null,
    source: state.operations.length ? 'pending' : 'device', lastConfirmedAt: state.lastConfirmedAt,
    pendingCount: state.operations.length, conflicts: state.operations.filter(item => item.state === 'conflict') };
}

async function persistPendingWorkspace(userId, value) {
  await assertPreviouslyAuthenticatedOwner(userId);
  const db = await database();
  const operationId = newOperationId();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['workspace', 'outbox'], 'readwrite');
    const workspaceStore = tx.objectStore('workspace');
    const outboxStore = tx.objectStore('outbox');
    const cachedRequest = workspaceStore.get('snapshot');
    const operationsRequest = outboxStore.getAll();
    let savedOperation, operationsReady = false, cachedReady = false, allOperations, cached;
    const persist = () => {
      if (!operationsReady || !cachedReady) return;
      const existing = (allOperations || []).find(item => item.userId === userId && item.operationType === 'workspace');
      if (!cached || cached.userId !== userId || !Object.hasOwn(cached, 'workspace')) {
        tx.abort(); reject(new Error('This device has no verified base workspace. Connect and load the account before saving offline changes.')); return;
      }
      try { savedOperation = nextWorkspaceOperation({ userId, cached, existing, value, operationId }); }
      catch (error) { tx.abort(); reject(error); return; }
      outboxStore.put(savedOperation);
      workspaceStore.put({ ...cached, workspace: value, pending: true, cachedAt: new Date().toISOString() }, 'snapshot');
    };
    operationsRequest.onsuccess = () => { allOperations = operationsRequest.result; operationsReady = true; persist(); };
    cachedRequest.onsuccess = () => { cached = cachedRequest.result; cachedReady = true; persist(); };
    tx.oncomplete = () => { db.close(); resolve(savedOperation); };
    tx.onerror = tx.onabort = () => { db.close(); if (tx.error?.name === 'AbortError') return; reject(tx.error || new Error('Could not save pending changes on this device.')); };
  });
}

async function readCloudWorkspaceSnapshot(userId) {
  await verifyStorageSession(userId);
  const { data, error } = await supabase.from('imperium_workspaces').select('workspace,updated_at').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return { workspace: data?.workspace ?? null, updatedAt: data?.updated_at ?? null, source: 'cloud' };
}

async function writeCloudWorkspace(value, userId, expectedUpdatedAt) {
  await verifyStorageSession(userId);
  const previousMs = expectedUpdatedAt ? Date.parse(expectedUpdatedAt) : 0;
  const updatedAt = new Date(Math.max(Date.now(), Number.isFinite(previousMs) ? previousMs + 1 : 0)).toISOString();
  const row = { user_id: userId, workspace: value, updated_at: updatedAt };
  const query = expectedUpdatedAt === null
    ? supabase.from('imperium_workspaces').insert(row)
    : supabase.from('imperium_workspaces').update({ workspace: value, updated_at: updatedAt }).eq('user_id', userId).eq('updated_at', expectedUpdatedAt);
  const { data, error } = await query.select('updated_at').maybeSingle();
  if (error) {
    if (error.code === '23505') {
      const conflict = new WorkspaceConflictError();
      conflict.syncDiagnostic = { reason: 'unique-constraint', code: error.code, status: Number.isInteger(error.status) ? error.status : null };
      throw conflict;
    }
    error.syncDiagnostic = { reason: 'database-error', code: typeof error.code === 'string' ? error.code : null,
      status: Number.isInteger(error.status) ? error.status : null };
    throw error;
  }
  if (!data?.updated_at) {
    const conflict = new WorkspaceConflictError();
    conflict.syncDiagnostic = { reason: 'zero-rows', code: null, status: null };
    throw conflict;
  }
  return { updatedAt: data.updated_at, affectedRows: 1 };
}

function emitWorkspaceSyncDiagnostic(operation, detail) {
  if (typeof window === 'undefined') return;
  try {
    if (new URLSearchParams(window.location.search).get('syncDebug') !== '1') return;
    // Deliberately limited to sync phases, exact revision tokens, row-count
    // outcomes and generic error codes. Never log account IDs or workspace data.
    console.info('IMPERIUM_SYNC_DIAGNOSTIC ' + JSON.stringify(sanitizeWorkspaceSyncDiagnostic(operation, detail)));
  } catch { /* diagnostic output must never affect synchronization */ }
}

async function finishWorkspaceOperation(userId, operation, confirmed) {
  const db = await database();
  let acknowledgement = { acknowledged: false, disposition: 'missing-operation' };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['workspace', 'outbox', 'syncMeta'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const getOperation = outbox.get(operation.operationId);
    getOperation.onsuccess = () => {
      const current = getOperation.result;
      if (!current || current.userId !== userId) return;
      const store = tx.objectStore('workspace');
      if (sameJson(current.value, operation.value)) {
        acknowledgement = { acknowledged: true, disposition: 'cleared' };
        outbox.delete(operation.operationId);
        store.put({ userId, workspace: confirmed.workspace, serverWorkspace: confirmed.workspace,
          serverRevision: confirmed.updatedAt, pending: false, cachedAt: new Date().toISOString() }, 'snapshot');
        tx.objectStore('syncMeta').put({ key: 'last-confirmed', value: new Date().toISOString() });
      } else {
        acknowledgement = { acknowledged: true, disposition: 'newer-local-edit-retained' };
        outbox.put({ ...current, baseWorkspace: operation.value, baseServerRevision: confirmed.updatedAt,
          state: 'pending', updatedAt: new Date().toISOString() });
        const cachedRequest = store.get('snapshot');
        cachedRequest.onsuccess = () => store.put({ ...(cachedRequest.result || {}), userId,
          workspace: current.value, serverWorkspace: confirmed.workspace, serverRevision: confirmed.updatedAt,
          pending: true, cachedAt: new Date().toISOString() }, 'snapshot');
      }
    };
    tx.oncomplete = () => { db.close(); resolve(acknowledgement); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not confirm local synchronization state.')); };
  });
}

async function rebasePendingWorkspace(userId, operation, remote, value) {
  const db = await database();
  let rebased = null;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['workspace', 'outbox'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const request = outbox.get(operation.operationId);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.userId !== userId || current.state === 'conflict' || !sameJson(current.value, operation.value)) return;
      rebased = { ...current, baseWorkspace: remote.workspace, baseServerRevision: remote.updatedAt,
        value, state: 'pending', updatedAt: new Date().toISOString() };
      outbox.put(rebased);
      const store = tx.objectStore('workspace');
      const cached = store.get('snapshot');
      cached.onsuccess = () => store.put({ ...(cached.result || {}), userId, workspace: value,
        serverWorkspace: remote.workspace, serverRevision: remote.updatedAt, pending: true, cachedAt: new Date().toISOString() }, 'snapshot');
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not rebase the pending workspace safely.')); };
  });
  return rebased;
}

async function markWorkspaceConflict(userId, operation, remote, mergeResult) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['workspace', 'outbox'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const request = outbox.get(operation.operationId);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.userId !== userId) return;
      outbox.put({ ...current, state: 'conflict', conflict: { remoteWorkspace: remote.workspace,
        remoteRevision: remote.updatedAt, merge: mergeResult, detectedAt: new Date().toISOString() } });
      const cached = tx.objectStore('workspace').get('snapshot');
      cached.onsuccess = () => tx.objectStore('workspace').put({ ...(cached.result || {}), userId,
        workspace: current.value, serverWorkspace: remote.workspace, serverRevision: current.baseServerRevision,
        observedServerRevision: remote.updatedAt, pending: true }, 'snapshot');
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not preserve the workspace conflict.')); };
  });
}

async function requeueAutomaticallyMergeableConflict(userId, operation) {
  const merge = operation?.conflict?.merge;
  if (!merge || merge.conflicts?.length || !Object.hasOwn(merge, 'merged')) return null;
  const remoteWorkspace = operation.conflict.remoteWorkspace;
  const remoteRevision = operation.conflict.remoteRevision;
  let requeued = null;
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['workspace', 'outbox'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const request = outbox.get(operation.operationId);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.userId !== userId || current.state !== 'conflict' || current.operationType !== 'workspace') return;
      requeued = { ...current, baseWorkspace: remoteWorkspace, baseServerRevision: remoteRevision,
        value: merge.merged, state: 'pending', conflict: null, updatedAt: new Date().toISOString() };
      outbox.put(requeued);
      tx.objectStore('workspace').put({ userId, workspace: merge.merged, serverWorkspace: remoteWorkspace,
        serverRevision: remoteRevision, pending: true, cachedAt: new Date().toISOString() }, 'snapshot');
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not safely requeue the mergeable workspace changes.')); };
  });
  return requeued;
}

async function performPendingWorkspaceSync(expectedUserId) {
  const userId = requireUser(expectedUserId);
  const state = await localWorkspaceState(userId);
  let operation = state.operations.find(item => item.operationType === 'workspace');
  emitWorkspaceSyncDiagnostic(operation, { phase: 'queue-read', operationState: operation?.state || 'none',
    attemptCount: Number(operation?.attemptCount || 0), baseRevision: operation?.baseServerRevision ?? null,
    pendingWorkspaceCount: state.operations.filter(item => item.operationType === 'workspace' && item.state !== 'conflict').length });
  let workspacePendingCount = state.operations.filter(item => item.operationType === 'workspace' && item.state !== 'conflict').length;
  if (!operation) return { status: 'saved', pendingCount: 0, snapshot: state.cached };
  if (operation.state === 'conflict') {
    if (operation.conflict?.merge?.conflicts?.length) return { status: 'conflict', pendingCount: 0, conflict: operation.conflict };
    operation = await requeueAutomaticallyMergeableConflict(userId, operation);
    if (!operation) return { status: 'conflict', pendingCount: 0, conflict: state.operations.find(item => item.operationType === 'workspace')?.conflict };
    workspacePendingCount = 1;
  }
  const outcome = await reconcileWorkspaceOperation(operation, {
    read: () => readCloudWorkspaceSnapshot(userId),
    write: (value, revision) => writeCloudWorkspace(value, userId, revision),
    rebase: async (next, previous, remote) => Boolean(await rebasePendingWorkspace(userId, previous, remote, next.value)),
    latest: async () => (await localWorkspaceState(userId)).operations.find(item => item.operationId === operation.operationId) || operation,
    onDiagnostic: detail => emitWorkspaceSyncDiagnostic(operation, detail),
  });
  if (outcome.status === 'saved') {
    const acknowledgement = await finishWorkspaceOperation(userId, outcome.operation, outcome.remote);
    emitWorkspaceSyncDiagnostic(outcome.operation, { phase: 'local-acknowledgement', ...acknowledgement });
    return { status: 'saved', pendingCount: 0, snapshot: { ...outcome.remote, source: 'cloud' } };
  }
  if (outcome.status === 'pending') {
    await updatePendingAttempt(userId, outcome.operation.operationId);
    emitWorkspaceSyncDiagnostic(outcome.operation, { phase: 'local-outbox-retained', state: 'pending', reason: outcome.error?.code || 'retryable' });
    return { status: 'pending', pendingCount: workspacePendingCount, error: outcome.error };
  }
  await markWorkspaceConflict(userId, outcome.operation, outcome.remote, outcome.merge);
  emitWorkspaceSyncDiagnostic(outcome.operation, { phase: 'local-conflict-recorded', conflictCount: outcome.merge?.conflicts?.length || 0 });
  return { status: 'conflict', pendingCount: 0, conflict: { remoteWorkspace: outcome.remote.workspace,
    remoteRevision: outcome.remote.updatedAt, merge: outcome.merge } };
}
export function synchronizePendingWorkspace(expectedUserId) {
  const userId = requireUser(expectedUserId);
  const existing = syncInFlight.get(userId);
  if (existing) return existing;
  const promise = withWorkspaceSyncLock(userId, () => performPendingWorkspaceSync(userId))
    .finally(() => { if (syncInFlight.get(userId) === promise) syncInFlight.delete(userId); });
  syncInFlight.set(userId, promise);
  return promise;
}

async function updatePendingAttempt(userId, operationId) {
  const db = await database();
  return transaction(db, ['outbox'], 'readwrite', tx => {
    const store = tx.objectStore('outbox');
    const request = store.get(operationId);
    request.onsuccess = () => { if (request.result?.userId === userId) store.put({ ...request.result, state: 'pending', attemptCount: (request.result.attemptCount || 0) + 1, lastAttemptAt: new Date().toISOString() }); };
  });
}

export async function resolvePendingWorkspaceConflict(expectedUserId, choices) {
  const userId = requireUser(expectedUserId);
  await assertPreviouslyAuthenticatedOwner(userId);
  const state = await localWorkspaceState(userId);
  const operation = state.operations.find(item => item.operationType === 'workspace' && item.state === 'conflict');
  if (!operation?.conflict?.merge) throw new Error('There is no saved workspace conflict to resolve.');
  const value = resolveWorkspaceMerge(operation.conflict.merge, choices);
  const remote = operation.conflict.remoteWorkspace;
  const db = await database();
  await transaction(db, ['workspace', 'outbox'], 'readwrite', tx => {
    tx.objectStore('outbox').put({ ...operation, value, baseWorkspace: remote, baseServerRevision: operation.conflict.remoteRevision,
      state: 'pending', conflict: null, updatedAt: new Date().toISOString() });
    tx.objectStore('workspace').put({ ...(state.cached || {}), userId, workspace: value, serverWorkspace: remote,
      serverRevision: operation.conflict.remoteRevision, pending: true }, 'snapshot');
  });
  return synchronizePendingWorkspace(userId);
}

export async function getOfflineSyncStatus(expectedUserId) {
  const userId = requireUser(expectedUserId);
  const state = await localWorkspaceState(userId);
  const operations = state.operations;
  return { pendingCount: operations.filter(item => item.state !== 'conflict').length,
    workspacePendingCount: operations.filter(item => item.operationType === 'workspace' && item.state !== 'conflict').length,
    researchPendingCount: operations.filter(item => item.operationType === 'research' && item.state !== 'conflict').length,
    conflicts: operations.filter(item => item.state === 'conflict'), lastConfirmedAt: state.lastConfirmedAt,
    cachedAt: state.cached?.cachedAt || null, hasCachedWorkspace: Boolean(state.cached?.userId === userId && Object.hasOwn(state.cached, 'workspace')) };
}
export async function emitOfflineSyncState(expectedUserId) {
  const userId = requireUser(expectedUserId);
  const state = await getOfflineSyncStatus(userId);
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('imperium:sync-state', { detail: { userId, pendingCount: state.pendingCount, conflictCount: state.conflicts.length } }));
  }
  return state;
}

export async function cacheConfirmedResearch(records, expectedUserId) {
  const userId = requireUser(expectedUserId);
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['research', 'outbox', 'syncMeta'], 'readwrite');
    const researchStore = tx.objectStore('research');
    const outboxStore = tx.objectStore('outbox');
    const getOperations = outboxStore.getAll();
    getOperations.onsuccess = () => {
      const pendingIds = new Set((getOperations.result || []).filter(item => item.userId === userId && item.operationType === 'research').map(item => String(item.recordId)));
      const getLocal = researchStore.getAll();
      getLocal.onsuccess = () => {
        const local = new Map((getLocal.result || []).map(item => [String(item.id), item]));
        researchStore.clear();
        for (const record of records || []) {
          const id = String(record.id);
          if (pendingIds.has(id)) {
            const kept = local.get(id);
            if (kept) researchStore.put(kept);
            continue;
          }
          researchStore.put({ id, record });
        }
        for (const id of pendingIds) {
          if (!records?.some(record => String(record.id) === id)) {
            const kept = local.get(id);
            if (kept) researchStore.put(kept);
          }
        }
        tx.objectStore('syncMeta').put({ key: 'research-cache-initialized', value: new Date().toISOString() });
      };
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not cache the confirmed research records.')); };
  });
}

export async function readLocalResearch(expectedUserId) {
  const userId = requireUser(expectedUserId);
  await assertPreviouslyAuthenticatedOwner(userId);
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['research', 'syncMeta'], 'readonly');
    const rows = tx.objectStore('research').getAll();
    const marker = tx.objectStore('syncMeta').get('research-cache-initialized');
    tx.oncomplete = () => {
      db.close();
      if (!marker.result?.value) { reject(new Error('No verified private research copy is stored on this device. Connect while online before opening Academy research offline.')); return; }
      resolve((rows.result || []).map(item => item.record).filter(Boolean));
    };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not read this device’s private research copy.')); };
  });
}

export async function persistResearchLocally({ put = [], remove = [] }, expectedUserId) {
  const userId = requireUser(expectedUserId);
  await assertPreviouslyAuthenticatedOwner(userId);
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['research', 'outbox', 'syncMeta'], 'readwrite');
    const researchStore = tx.objectStore('research');
    const outboxStore = tx.objectStore('outbox');
    const rowsRequest = researchStore.getAll();
    const operationsRequest = outboxStore.getAll();
    const initialized = tx.objectStore('syncMeta').get('research-cache-initialized');
    let rowsReady = false, opsReady = false, initializedReady = false, rows, operations, readyMarker;
    const persist = () => {
      if (!rowsReady || !opsReady || !initializedReady) return;
      if (!readyMarker?.value) { tx.abort(); reject(new Error('Research changes require an authenticated online load first. No local record was changed.')); return; }
      const byId = new Map((rows || []).map(item => [String(item.id), item.record]));
      const opById = new Map((operations || []).filter(item => item.userId === userId && item.operationType === 'research').map(item => [String(item.recordId), item]));
      const removed = new Set(remove.map(String));
      if (new Set(put.map(record => String(record.id))).size !== put.length) { tx.abort(); reject(new Error('Duplicate research IDs cannot be saved together.')); return; }
      if (put.some(record => removed.has(String(record.id)))) { tx.abort(); reject(new Error('A research record cannot be edited and deleted in the same save.')); return; }
      for (const id of removed) {
        const existing = opById.get(id);
        if (existing?.state === 'conflict') { tx.abort(); reject(new WorkspaceConflictError('Resolve the saved research conflict before changing that record again. Both copies remain on this device.')); return; }
        const current = byId.get(id);
        if (!existing && current === undefined) continue;
        const operation = existing || { operationId: newOperationId(), userId, recordId: id, operationType: 'research',
          baseExists: current !== undefined, baseRecord: current, createdAt: new Date().toISOString(), attemptCount: 0 };
        outboxStore.put({ ...operation, targetExists: false, targetRecord: undefined, state: 'pending', conflict: null, updatedAt: new Date().toISOString() });
        researchStore.delete(id);
      }
      for (const record of put) {
        const id = String(record.id);
        const existing = opById.get(id);
        if (existing?.state === 'conflict') { tx.abort(); reject(new WorkspaceConflictError('Resolve the saved research conflict before changing that record again. Both copies remain on this device.')); return; }
        const current = byId.get(id);
        const operation = existing || { operationId: newOperationId(), userId, recordId: id, operationType: 'research',
          baseExists: current !== undefined, baseRecord: current, createdAt: new Date().toISOString(), attemptCount: 0 };
        outboxStore.put({ ...operation, targetExists: true, targetRecord: record, state: 'pending', conflict: null, updatedAt: new Date().toISOString() });
        researchStore.put({ id, record });
      }
    };
    rowsRequest.onsuccess = () => { rows = rowsRequest.result; rowsReady = true; persist(); };
    operationsRequest.onsuccess = () => { operations = operationsRequest.result; opsReady = true; persist(); };
    initialized.onsuccess = () => { readyMarker = initialized.result; initializedReady = true; persist(); };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not save private research on this device.')); };
  });
}

async function remoteResearchRecord(userId, recordId) {
  await verifyStorageSession(userId);
  const { data, error } = await supabase.from('imperium_research').select('record').eq('user_id', userId).eq('record_id', recordId).maybeSingle();
  if (error) throw error;
  return data?.record === undefined ? { exists: false } : { exists: true, record: data.record };
}
async function applyResearchOperation(operation, userId, remote) {
  await verifyStorageSession(userId);
  if (operation.targetExists) {
    if (!operation.baseExists) {
      const { error } = await supabase.from('imperium_research').insert({ user_id: userId, record_id: operation.recordId, record: operation.targetRecord });
      if (error?.code === '23505') throw new WorkspaceConflictError('This research ID was created on another device. Both versions remain available for review.');
      if (error) throw error;
      return;
    }
    const { data, error } = await supabase.from('imperium_research').update({ record: operation.targetRecord })
      .eq('user_id', userId).eq('record_id', operation.recordId).filter('record', 'eq', JSON.stringify(remote.record)).select('record_id').maybeSingle();
    if (error) throw error;
    if (!data?.record_id) throw new WorkspaceConflictError();
    return;
  }
  if (!operation.baseExists) return;
  const { data, error } = await supabase.from('imperium_research').delete().eq('user_id', userId).eq('record_id', operation.recordId)
    .filter('record', 'eq', JSON.stringify(remote.record)).select('record_id').maybeSingle();
  if (error) throw error;
  if (!data?.record_id) throw new WorkspaceConflictError();
}
async function updateResearchOperation(userId, operation, values) {
  const db = await database();
  return transaction(db, ['outbox'], 'readwrite', tx => {
    const store = tx.objectStore('outbox');
    const request = store.get(operation.operationId);
    request.onsuccess = () => { if (request.result?.userId === userId) store.put({ ...request.result, ...values }); };
  });
}
async function finishResearchOperation(userId, operation, syncedRecord) {
  const db = await database();
  return transaction(db, ['research', 'outbox', 'syncMeta'], 'readwrite', tx => {
    const outbox = tx.objectStore('outbox');
    const request = outbox.get(operation.operationId);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.userId !== userId) return;
      const research = tx.objectStore('research');
      if (current.targetExists === operation.targetExists && sameJson(current.targetRecord, operation.targetRecord)) {
        outbox.delete(operation.operationId);
        if (syncedRecord === undefined) research.delete(String(operation.recordId));
        else research.put({ id: String(operation.recordId), record: syncedRecord });
        tx.objectStore('syncMeta').put({ key: 'last-confirmed', value: new Date().toISOString() });
      } else {
        outbox.put({ ...current, baseExists: operation.targetExists, baseRecord: operation.targetExists ? operation.targetRecord : undefined,
          state: 'pending', conflict: null, updatedAt: new Date().toISOString() });
      }
    };
  });
}
async function rebaseResearchOperation(userId, previous, next) {
  const db = await database();
  let saved = false;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['research', 'outbox'], 'readwrite');
    const outbox = tx.objectStore('outbox');
    const request = outbox.get(previous.operationId);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || current.userId !== userId || current.state === 'conflict' || current.targetExists !== previous.targetExists || !sameJson(current.targetRecord, previous.targetRecord)) return;
      outbox.put({ ...current, baseExists: next.baseExists, baseRecord: next.baseRecord,
        targetExists: next.targetExists, targetRecord: next.targetRecord, state: 'pending', conflict: null, updatedAt: new Date().toISOString() });
      const store = tx.objectStore('research');
      if (next.targetExists) store.put({ id: String(next.recordId), record: next.targetRecord });
      else store.delete(String(next.recordId));
      saved = true;
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not rebase research safely.')); };
  });
  return saved;
}
async function markResearchConflict(userId, operation, remoteExists, remoteRecord, merge) {
  await updateResearchOperation(userId, operation, { state: 'conflict', conflict: { remoteExists, remoteRecord, merge, detectedAt: new Date().toISOString() } });
}

async function performPendingResearchSync(expectedUserId) {
  const userId = requireUser(expectedUserId);
  const state = await localWorkspaceState(userId);
  const operations = state.operations.filter(item => item.operationType === 'research');
  let pendingCount = operations.length;
  let synchronizedCount = 0;
  for (const operation of operations) {
    if (operation.state === 'conflict') continue;
    try {
      const outcome = await reconcileResearchOperation(operation, {
        read: recordId => remoteResearchRecord(userId, recordId),
        apply: (next, remote) => applyResearchOperation(next, userId, remote),
        rebase: (next, previous) => rebaseResearchOperation(userId, previous, next),
        latest: async () => (await localWorkspaceState(userId)).operations.find(item => item.operationId === operation.operationId) || operation,
      });
      if (outcome.status === 'saved') {
        await finishResearchOperation(userId, outcome.operation, outcome.remote.exists ? outcome.remote.record : undefined);
        pendingCount -= 1;
        synchronizedCount += 1;
      } else if (outcome.status === 'conflict') {
        await markResearchConflict(userId, outcome.operation, outcome.remote.exists, outcome.remote.record, outcome.merge);
      } else if (outcome.error) {
        await updateResearchOperation(userId, outcome.operation, { state: 'pending', attemptCount: (outcome.operation.attemptCount || 0) + 1, lastAttemptAt: new Date().toISOString() });
        return { status: 'pending', pendingCount, synchronizedCount, error: outcome.error };
      }
    } catch (error) {
      if (isNetworkFailure(error)) {
        await updateResearchOperation(userId, operation, { state: 'pending', attemptCount: (operation.attemptCount || 0) + 1, lastAttemptAt: new Date().toISOString() });
        return { status: 'pending', pendingCount, synchronizedCount, error };
      }
      throw error;
    }
  }
  const latest = await localWorkspaceState(userId);
  const conflicts = latest.operations.filter(item => item.operationType === 'research' && item.state === 'conflict');
  return { status: conflicts.length ? 'conflict' : pendingCount ? 'pending' : 'saved', pendingCount: latest.operations.filter(item => item.state !== 'conflict').length, synchronizedCount, conflicts };
}
export function synchronizePendingResearch(expectedUserId) {
  const userId = requireUser(expectedUserId);
  const existing = researchSyncInFlight.get(userId);
  if (existing) return existing;
  const promise = performPendingResearchSync(userId).finally(() => { if (researchSyncInFlight.get(userId) === promise) researchSyncInFlight.delete(userId); });
  researchSyncInFlight.set(userId, promise);
  return promise;
}

export async function resolvePendingResearchConflict(expectedUserId, operationId, choice) {
  const userId = requireUser(expectedUserId);
  await assertPreviouslyAuthenticatedOwner(userId);
  const state = await localWorkspaceState(userId);
  const operation = state.operations.find(item => item.operationId === operationId && item.operationType === 'research' && item.state === 'conflict');
  if (!operation) throw new Error('That research conflict is no longer pending.');
  let targetExists, targetRecord;
  if (choice === 'remote') { targetExists = operation.conflict.remoteExists; targetRecord = operation.conflict.remoteRecord; }
  else if (choice === 'local') { targetExists = operation.targetExists; targetRecord = operation.targetRecord; }
  else throw new Error('Choose whether to keep the device or cloud version.');
  const db = await database();
  await transaction(db, ['research', 'outbox'], 'readwrite', tx => {
    tx.objectStore('outbox').put({ ...operation, baseExists: operation.conflict.remoteExists, baseRecord: operation.conflict.remoteRecord,
      targetExists, targetRecord, state: 'pending', conflict: null, updatedAt: new Date().toISOString() });
    if (targetExists) tx.objectStore('research').put({ id: String(operation.recordId), record: targetRecord });
    else tx.objectStore('research').delete(String(operation.recordId));
  });
  return synchronizePendingResearch(userId);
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

// RESONANCE downloads live in a separate store within the existing account-scoped
// database. Removing a download can therefore never remove its local original.
export async function getOfflineAudioRecords() {
  const db = await database();
  return transaction(db, ['offlineAudio'], 'readonly', tx => requestValue(tx.objectStore('offlineAudio').getAll()));
}
export async function getOfflineAudioRecord(id) {
  const db = await database();
  return transaction(db, ['offlineAudio'], 'readonly', tx => requestValue(tx.objectStore('offlineAudio').get(String(id))));
}
export async function putOfflineAudioRecord(record) {
  if (!record || typeof record.id !== 'string' || !record.id) throw new Error('Offline audio record is missing its stable identifier.');
  const db = await database();
  return transaction(db, ['offlineAudio'], 'readwrite', tx => requestValue(tx.objectStore('offlineAudio').put(record)));
}
export async function mergeOfflineAudioRecord(record) {
  if (!record || typeof record.id !== 'string' || !record.id) throw new Error('Offline audio record is missing its stable identifier.');
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['offlineAudio'], 'readwrite');
    const store = tx.objectStore('offlineAudio');
    const request = store.get(record.id);
    request.onsuccess = () => {
      const current = request.result || null;
      const merged = current ? { ...current, ...record,
        references: [...new Set([...(current.references || []), ...(record.references || [])])],
        blob: current.blob && current.sha256 === record.sha256 ? current.blob : record.blob,
      } : record;
      store.put(merged);
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not preserve the downloaded audio record.')); };
  });
}
export async function deleteOfflineAudioRecord(id) {
  const db = await database();
  return transaction(db, ['offlineAudio'], 'readwrite', tx => requestValue(tx.objectStore('offlineAudio').delete(String(id))));
}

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
  try {
    const snapshot = await readCloudWorkspaceSnapshot(userId);
    let cacheError = null, local = null;
    try { await cacheConfirmedWorkspace(userId, snapshot); local = await localWorkspaceState(userId); }
    catch (error) { cacheError = error; }
    const pending = local?.operations.find(item => item.operationType === 'workspace');
    if (pending) return { workspace: pending.value, updatedAt: pending.baseServerRevision ?? null, source: 'pending',
      pendingCount: local.operations.length, lastConfirmedAt: local.lastConfirmedAt, conflict: pending.conflict || null };
    return { ...snapshot, lastConfirmedAt: local?.lastConfirmedAt || null, localCacheError: cacheError?.message || '' };
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    return readLocalWorkspaceSnapshot(userId);
  }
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

/** Persist first on this authenticated device, then attempt a guarded cloud sync. */
export async function saveWorkspaceDurably(value, { userId: expectedUserId, expectedUpdatedAt } = {}) {
  const userId = requireUser(expectedUserId);
  let operation;
  try { operation = await persistPendingWorkspace(userId, value); }
  catch (localError) {
    if (localError?.code === 'WORKSPACE_CONFLICT' || localError?.code === 'WORKSPACE_ACCOUNT_CHANGED') throw localError;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw localError;
    const remote = await readCloudWorkspaceSnapshot(userId);
    if (expectedUpdatedAt !== undefined && remote.updatedAt !== expectedUpdatedAt) throw new WorkspaceConflictError('The cloud workspace changed while local device storage was unavailable. This save was not applied. Reload before continuing.');
    const written = await writeCloudWorkspace(value, userId, remote.updatedAt);
    const verified = await readCloudWorkspaceSnapshot(userId);
    if (!sameJson(verified.workspace, value) || verified.updatedAt !== written.updatedAt) throw new WorkspaceConflictError('The online save could not be verified. Keep this page open and retry.');
    try { await cacheConfirmedWorkspace(userId, verified); } catch {}
    return { status: 'saved', pendingCount: 0, snapshot: verified, localCacheWarning: 'This device could not store an offline copy. Cloud save was confirmed; offline access remains unavailable here.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'pending', operationId: operation.operationId, pendingCount: (await localWorkspaceState(userId)).operations.length };
  }
  try {
    const workspaceResult = await synchronizePendingWorkspace(userId);
    const researchResult = await synchronizePendingResearch(userId);
    return { ...workspaceResult, status: workspaceResult.status === 'conflict' || researchResult.status === 'conflict' ? 'conflict' : workspaceResult.status === 'pending' || researchResult.status === 'pending' ? 'pending' : 'saved',
      pendingCount: researchResult.pendingCount + (workspaceResult.pendingCount || 0), researchConflicts: researchResult.conflicts || [] };
  }
  catch (error) {
    if (!isNetworkFailure(error)) throw error;
    await updatePendingAttempt(userId, operation.operationId);
    return { status: 'pending', operationId: operation.operationId, pendingCount: (await localWorkspaceState(userId)).operations.length, error };
  }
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
