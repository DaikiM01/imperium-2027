import { getAudioFiles, getStorageUser } from './storage.js';
import { listPrivateAudioCategory, privateAudioSyncEnabled, uploadPrivateAudio, verifyPrivateAudioPath } from './privateAudioStorage.js';
import { applyAudioCloudVerification, applyAudioSyncFailure, applyAudioSyncResult, buildAudioSyncPlan, matchingPrivateAudioObjects } from './audioSync.js';

const syncRuns = new Map();

function announce(accountId, reference, status, progress = 0, error = '') {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent('imperium-audio-sync-progress', {
    detail: { accountId, kind: reference.kind, profile: reference.profile || '', recordId: reference.recordId || reference.fileId, status, progress, error },
  }));
}

function withBrowserLock(accountId, task) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(`imperium-private-audio-sync:${accountId}`, task);
  }
  return task();
}

async function runOnce(options) {
  const { accountId, persistAudio, confirmedUnlinked = [] } = options;
  const currentUser = options.getCurrentUser || getStorageUser;
  if (accountId !== currentUser()) throw new Error('The signed-in account changed. Sign in again before synchronizing audio.');
  const config = options.getConfig?.() ?? options.config;
  const files = await (options.readFiles || getAudioFiles)();
  if (accountId !== currentUser()) throw new Error('The signed-in account changed. The local originals were kept.');
  const sourcePlan = buildAudioSyncPlan(config, files, confirmedUnlinked);
  const verifiedCloudPaths = new Set();
  const cloudObjects = new Map();
  const ambiguous = [];
  const cloudCheckErrors = [];
  for (const category of new Set(sourcePlan.references.map(reference => reference.category))) {
    if (accountId !== currentUser()) throw new Error('The signed-in account changed. Sign in again before synchronizing audio.');
    try { cloudObjects.set(category, await (options.listCloudCategory || listPrivateAudioCategory)(category)); }
    catch (error) { cloudCheckErrors.push({ category, error: error?.message || 'Private cloud audio could not be checked.' }); }
  }

  const verified = new Map();
  for (const reference of sourcePlan.references) {
    if (accountId !== currentUser()) throw new Error('The signed-in account changed. Sign in again before synchronizing audio.');
    let path = '';
    const objects = cloudObjects.get(reference.category);
    const listedPaths = new Set((objects || []).map(item => String(item?.path || '')));
    for (const candidate of (reference.cloudPath ? [String(reference.cloudPath)] : [])) {
      if (!listedPaths.has(candidate)) continue;
      try {
        await (options.verifyCloudPath || verifyPrivateAudioPath)(candidate);
        path = candidate;
        verifiedCloudPaths.add(candidate);
        break;
      } catch { cloudCheckErrors.push({ category: reference.category, error: 'A listed private cloud file could not be authorized.' }); }
    }
    for (const previous of (reference.previousCloudPath ? [String(reference.previousCloudPath)] : [])) {
      if (!listedPaths.has(previous)) continue;
      try { await (options.verifyCloudPath || verifyPrivateAudioPath)(previous); verifiedCloudPaths.add(previous); }
      catch { cloudCheckErrors.push({ category: reference.category, error: 'A previous private cloud file could not be authorized.' }); }
    }
    if (!path) {
      if (objects) {
        const matches = matchingPrivateAudioObjects(reference, objects, accountId);
        if (matches.length === 1) {
          try {
            await (options.verifyCloudPath || verifyPrivateAudioPath)(matches[0].path);
            path = matches[0].path;
          } catch { cloudCheckErrors.push({ category: reference.category, error: 'A matching private cloud file could not be authorized.' }); }
        } else if (matches.length > 1) ambiguous.push(reference);
      }
    }
    if (path) {
      verifiedCloudPaths.add(path);
      verified.set(reference, path);
    }
  }

  const verifiedAt = new Date().toISOString();
  const needsMetadataWrite = [...verified].some(([reference, path]) => {
    const oldPath = reference.cloudPath || reference.previousCloudPath || '';
    return oldPath !== path || (!reference.cloudSyncedAt && !reference.cloudVerifiedAt);
  });
  if (needsMetadataWrite) {
    if (accountId !== currentUser()) throw new Error('The signed-in account changed before cloud references could be saved.');
    await persistAudio(current => [...verified].reduce((next, [reference, path]) => {
      const oldPath = reference.cloudPath || reference.previousCloudPath || '';
      return oldPath !== path || (!reference.cloudSyncedAt && !reference.cloudVerifiedAt)
        ? applyAudioCloudVerification(next, reference, path, verifiedAt)
        : next;
    }, current));
  }

  const freshConfig = options.getConfig?.() ?? config;
  const plan = buildAudioSyncPlan(freshConfig, files, confirmedUnlinked, verifiedCloudPaths);
  const failedCategories = new Set(cloudCheckErrors.map(item => item.category).filter(Boolean));
  if (failedCategories.size) {
    const held = plan.jobs.filter(item => failedCategories.has(item.category));
    plan.jobs = plan.jobs.filter(item => !failedCategories.has(item.category));
    plan.missing.push(...held.map(item => ({ ...item, status: 'cloud-check-failed' })));
  }
  for (const reference of ambiguous) {
    const file = files.find(item => String(item?.id) === reference.fileId);
    if (!file?.blob) plan.missing = plan.missing.map(item => item.fileId === reference.fileId && item.recordId === reference.recordId ? { ...item, status: 'cloud-match-ambiguous' } : item);
  }
  let completed = 0;
  let failed = 0;
  for (const reference of plan.jobs) {
    if (accountId !== currentUser()) throw new Error('The signed-in account changed. The local originals were kept.');
    const report = (status, progress = 0, error = '') => {
      announce(accountId, reference, status, progress, error);
      options.onProgress?.({ reference, status, progress, error });
    };
    report('uploading', 0);
    try {
      const uploaded = await (options.uploadFile || uploadPrivateAudio)(reference.file.blob, reference.fileId, reference.category, {
        onProgress: progress => report('uploading', progress),
      });
      if (accountId !== currentUser()) throw new Error('The signed-in account changed before the audio record could be saved. Sign in and retry.');
      await persistAudio(current => applyAudioSyncResult(current, reference, uploaded));
      verifiedCloudPaths.add(uploaded.path);
      completed++;
      report('synced', 100);
    } catch (error) {
      if (accountId === currentUser()) {
        await Promise.resolve(persistAudio(current => applyAudioSyncFailure(current, reference, error?.message))).catch(() => {});
      }
      failed++;
      report('failed', 0, error?.message || 'Audio synchronization failed.');
    }
  }
  return { plan, completed, failed, files, verifiedCloudPaths, ambiguous, cloudCheckErrors };
}

export async function synchronizeLocalAudio(options = {}) {
  const currentUser = options.getCurrentUser || getStorageUser;
  const accountId = options.accountId || currentUser();
  if (!(options.enabled ?? privateAudioSyncEnabled)) throw new Error('Private audio synchronization is disabled.');
  if (!accountId || accountId !== currentUser()) throw new Error('The signed-in account changed. Sign in again before synchronizing audio.');
  if (typeof options.persistAudio !== 'function') throw new Error('The authenticated audio workspace is not ready to save synchronization details.');

  let signature = '';
  try { signature = JSON.stringify([options.getConfig?.() ?? options.config ?? {}, [...(options.confirmedUnlinked || [])].map(String).sort()]); } catch {}
  const active = syncRuns.get(accountId);
  if (active) {
    if (active.signature === signature) return active.promise;
    active.pending = true;
    active.latest = {
      ...active.latest,
      ...options,
      accountId,
      confirmedUnlinked: [...new Set([...(active.latest?.confirmedUnlinked || []), ...(options.confirmedUnlinked || [])])],
    };
    return active.promise;
  }

  const state = { pending: false, latest: options, signature, promise: null };
  state.promise = Promise.resolve().then(async () => {
    let current = options;
    let error;
    const total = { completed: 0, failed: 0, plan: null, files: [], verifiedCloudPaths: new Set(), ambiguous: [], cloudCheckErrors: [] };
    do {
      state.pending = false;
      try {
        const result = await withBrowserLock(accountId, () => runOnce({ ...current, accountId }));
        total.completed += result.completed;
        total.failed += result.failed;
        total.plan = result.plan; total.files = result.files; total.verifiedCloudPaths = result.verifiedCloudPaths;
        total.ambiguous = result.ambiguous; total.cloudCheckErrors = result.cloudCheckErrors;
      } catch (caught) { error ||= caught; }
      if (state.pending) {
        current = state.latest; state.latest = null;
        try { state.signature = JSON.stringify([current.getConfig?.() ?? current.config ?? {}, [...(current.confirmedUnlinked || [])].map(String).sort()]); } catch { state.signature = ''; }
      }
    } while (state.pending);
    if (error) throw error;
    return total;
  }).finally(() => { if (syncRuns.get(accountId) === state) syncRuns.delete(accountId); });
  syncRuns.set(accountId, state);
  return state.promise;
}
