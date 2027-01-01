import { downloadPrivateAudio } from './privateAudioStorage.js';
import { downloadSharedMusic } from './sharedMusicCloud.js';
import { deleteOfflineAudioRecord, getAudioFile, getOfflineAudioRecords, getStorageUser, mergeOfflineAudioRecord, putOfflineAudioRecord } from './storage.js';
import { findOfflineAudioRecord, makeLocalAudioReference, makeOfflineBlobRecord, offlineAudioUsage, sha256ForBlob } from './offlineAudioModel.js';

const inFlight = new Map();

export async function findOfflineAudio(references = []) {
  const records = await getOfflineAudioRecords();
  const record = findOfflineAudioRecord(records, references);
  if (!record?.verified) return null;
  if (record.source === 'local-original') {
    const local = await getAudioFile(record.sourceAudioId).catch(() => null);
    if (!local?.blob || (record.size && local.blob.size !== record.size)) return null;
    if (record.sha256) {
      try { if (await sha256ForBlob(local.blob) !== record.sha256) return null; } catch { return null; }
    }
    return { ...record, blob: local.blob };
  }
  if (!record.blob || record.blob.size !== record.size) return null;
  try {
    if (await sha256ForBlob(record.blob) !== record.sha256) return null;
    return record;
  } catch { return null; }
}

export async function saveOfflineAudio(item, onStage = () => {}) {
  const refs = [...new Set((Array.isArray(item?.references) ? item.references : []).filter(value => typeof value === 'string' && value))];
  const ref = refs[0];
  if (!ref) throw new Error('This audio item is missing a stable identifier.');
  const active = refs.map(key => inFlight.get(key)).find(Boolean);
  if (active) return active;
  const work = (async () => {
    const download = async () => {
    const existingRecords = await getOfflineAudioRecords();
    const existing = findOfflineAudioRecord(existingRecords, refs);
    if (existing?.verified) {
      const valid = await findOfflineAudio(refs);
      if (valid) return { status: 'already-downloaded', record: existing };
    }

    onStage('Checking this device');
    const local = item.audioId ? await getAudioFile(item.audioId).catch(() => null) : null;
    if (local?.blob) {
      onStage('Verifying local original');
      const sha256 = await sha256ForBlob(local.blob);
      const localRecord = makeLocalAudioReference({
        references: refs, audioId: item.audioId, title: item.title,
        category: item.category, size: local.blob.size, contentType: local.blob.type, sha256,
      });
      await putOfflineAudioRecord(localRecord);
      return { status: 'available-from-original', record: localRecord };
    }

    onStage('Downloading from authorized cloud storage');
    let result;
    if (item.sharedStoragePath) result = await downloadSharedMusic(item.sharedStoragePath);
    else if (item.privatePath) {
      const blob = await downloadPrivateAudio(item.privatePath);
      result = { blob, size: blob.size, contentType: blob.type || item.contentType || '' };
    } else throw new Error('This item has no available local original or authorized cloud copy. Reconnect on the device that has the original, or supply the original again.');
    if (!result?.blob || !Number.isFinite(result.blob.size) || result.blob.size <= 0) throw new Error('The audio download returned an empty file.');
    onStage('Verifying audio integrity');
    const sha256 = await sha256ForBlob(result.blob);
    if (result.sha256 && result.sha256.toLowerCase() !== sha256) throw new Error('The downloaded audio did not match its cloud integrity record. No offline copy was saved.');
    try {
      const estimate = await globalThis.navigator?.storage?.estimate?.();
      if (Number.isFinite(estimate?.quota) && Number.isFinite(estimate?.usage) && estimate.quota - estimate.usage < result.blob.size) {
        throw new Error('There is not enough browser storage for this audio file. Free device storage or choose a smaller file, then retry.');
      }
    } catch (error) {
      if (error?.message?.includes('not enough browser storage')) throw error;
      // Storage estimates are optional and can be unavailable in Safari.
    }
    const prior = existingRecords.find(record => record.id === `blob:${sha256}`) || null;
    const record = makeOfflineBlobRecord({
      sha256, blob: result.blob, references: refs, title: item.title,
      category: item.category, contentType: result.contentType,
    }, prior);
    try { await mergeOfflineAudioRecord(record); }
    catch (error) {
      if (error?.name === 'QuotaExceededError' || /quota|storage full/i.test(error?.message || '')) {
        throw new Error('Browser storage is full. No existing audio or workspace data was removed; free device storage and retry.');
      }
      throw error;
    }
    const saved = await findOfflineAudio(refs);
    if (!saved) {
      await deleteOfflineAudioRecord(record.id).catch(() => {});
      throw new Error('The audio was received but its local integrity check did not pass. Retry the download.');
    }
    return { status: 'downloaded', record };
    };
    const locks = globalThis.navigator?.locks;
    if (locks?.request) {
      const account = getStorageUser();
      return locks.request(`imperium:offline-audio:${account}:${ref}`, download);
    }
    return download();
  })();
  for (const key of refs) inFlight.set(key, work);
  try { return await work; }
  finally { for (const key of refs) if (inFlight.get(key) === work) inFlight.delete(key); }
}

export async function removeOfflineAudio(references = []) {
  const wanted = new Set(references.filter(Boolean));
  const records = await getOfflineAudioRecords();
  for (const record of records) {
    if (!(record.references || []).some(reference => wanted.has(reference))) continue;
    const nextRefs = record.references.filter(reference => !wanted.has(reference));
    if (!nextRefs.length) await deleteOfflineAudioRecord(record.id);
    else await putOfflineAudioRecord({ ...record, references: nextRefs });
  }
}

export async function getOfflineAudioStorageUsage() {
  const records = await getOfflineAudioRecords();
  const usage = offlineAudioUsage(records);
  const sizeFor = categories => (records || []).filter(record => record?.source === 'download' && record.verified && record.blob && categories.includes(record.category))
    .reduce((total, record) => total + (Number(record.size) || Number(record.blob?.size) || 0), 0);
  usage.musicBytes = sizeFor(['music', 'shared-music']);
  usage.voiceBytes = sizeFor(['steward', 'oracle']);
  let estimate = null, persistent = null;
  try { estimate = await globalThis.navigator?.storage?.estimate?.() || null; } catch {}
  try {
    const persisted = globalThis.navigator?.storage?.persisted;
    if (persisted) persistent = Boolean(await persisted.call(globalThis.navigator.storage));
  } catch {}
  return { ...usage, estimate, persistent };
}

export async function requestOfflineAudioPersistence() {
  const persist = globalThis.navigator?.storage?.persist;
  if (!persist) return { supported: false, granted: false };
  return { supported: true, granted: Boolean(await persist.call(globalThis.navigator.storage)) };
}
