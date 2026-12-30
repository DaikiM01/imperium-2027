import { getAudioFiles, getStorageUser } from './storage.js';
import { privateAudioSyncEnabled, removePrivateAudio, uploadPrivateAudio } from './privateAudioStorage.js';
import { applyAudioSyncFailure, applyAudioSyncResult, buildAudioSyncPlan } from './audioSync.js';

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
  const plan = buildAudioSyncPlan(config, files, confirmedUnlinked);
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
      const previousPath = reference.cloudPath || reference.previousCloudPath;
      if (previousPath && previousPath !== uploaded.path) await (options.removeFile || removePrivateAudio)(previousPath).catch(() => {});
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
  return { plan, completed, failed, files };
}

export async function synchronizeLocalAudio(options = {}) {
  const currentUser = options.getCurrentUser || getStorageUser;
  const accountId = options.accountId || currentUser();
  if (!(options.enabled ?? privateAudioSyncEnabled)) throw new Error('Private audio synchronization is disabled.');
  if (!accountId || accountId !== currentUser()) throw new Error('The signed-in account changed. Sign in again before synchronizing audio.');
  if (typeof options.persistAudio !== 'function') throw new Error('The authenticated audio workspace is not ready to save synchronization details.');

  const active = syncRuns.get(accountId);
  if (active) {
    active.pending = true;
    active.latest = {
      ...active.latest,
      ...options,
      accountId,
      confirmedUnlinked: [...new Set([...(active.latest?.confirmedUnlinked || []), ...(options.confirmedUnlinked || [])])],
    };
    return active.promise;
  }

  const state = { pending: false, latest: options, promise: null };
  state.promise = Promise.resolve().then(async () => {
    let current = options;
    let error;
    const total = { completed: 0, failed: 0 };
    do {
      state.pending = false;
      try {
        const result = await withBrowserLock(accountId, () => runOnce({ ...current, accountId }));
        total.completed += result.completed;
        total.failed += result.failed;
      } catch (caught) { error ||= caught; }
      if (state.pending) { current = state.latest; state.latest = null; }
    } while (state.pending);
    if (error) throw error;
    return total;
  }).finally(() => { if (syncRuns.get(accountId) === state) syncRuns.delete(accountId); });
  syncRuns.set(accountId, state);
  return state.promise;
}
