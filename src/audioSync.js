const asArray = value => Array.isArray(value) ? value : [];

function cloudCopyIsCurrent(reference, file) {
  if (!reference.cloudPath || !reference.cloudSyncedAt) return false;
  const syncedAt = Date.parse(reference.cloudSyncedAt);
  const localUpdatedAt = Number(file?.localUpdatedAt || reference.localUpdatedAt || 0);
  return Number.isFinite(syncedAt) && (!localUpdatedAt || localUpdatedAt <= syncedAt);
}

function addReference(refs, reference) {
  if (!reference.fileId) return;
  refs.push(reference);
}

// Build a per-account migration plan from the currently loaded workspace and
// the currently authenticated user's namespaced IndexedDB audio store.
export function buildAudioSyncPlan(config = {}, localFiles = [], confirmedUnlinked = []) {
  const files = new Map(asArray(localFiles).filter(file => file?.id).map(file => [String(file.id), file]));
  const references = [];
  for (const track of asArray(config.tracks)) {
    if (track?.id && (files.has(String(track.id)) || track.hasFile === true || track.storagePath)) {
      addReference(references, { kind: 'track', fileId: String(track.id), category: 'audio', recordId: String(track.id), name: track.name || 'Music track', cloudPath: track.storagePath || '', cloudSyncedAt: track.cloudSyncedAt || '', localUpdatedAt: track.localUpdatedAt || 0, syncStatus: track.syncStatus || '', syncError: track.syncError || '' });
    }
  }
  const voice = config.voice || {};
  for (const profile of ['masculine', 'feminine']) {
    const entries = asArray(voice.bank?.[profile]);
    for (const entry of entries) {
      if (entry?.audioId) addReference(references, { kind: 'voice', fileId: String(entry.audioId), category: 'voice', profile, recordId: String(entry.id || entry.audioId), name: entry.name || (profile === 'masculine' ? 'The Steward recording' : 'The Oracle recording'), cloudPath: entry.cloudPath || '', previousCloudPath: entry.previousCloudPath || '', cloudSyncedAt: entry.cloudSyncedAt || '', localUpdatedAt: entry.localUpdatedAt || 0, syncStatus: entry.syncStatus || '', syncError: entry.syncError || '' });
    }
    const legacyId = voice.recordings?.[profile];
    if (legacyId && !entries.some(entry => String(entry?.audioId || '') === String(legacyId))) {
      addReference(references, { kind: 'legacy-voice', fileId: String(legacyId), category: 'voice', profile, recordId: String(legacyId), name: profile === 'masculine' ? 'The Steward greeting' : 'The Oracle greeting', cloudPath: voice.cloudRecordings?.[profile] || '', cloudSyncedAt: voice.cloudSyncedAt?.[profile] || '', syncStatus: voice.syncStatus?.[profile] || '', syncError: voice.syncError?.[profile] || '' });
    }
  }
  for (const item of asArray(config.privateAudioFiles)) {
    if (item?.audioId || item?.id) addReference(references, { kind: 'registry', fileId: String(item.audioId || item.id), category: String(item.category || 'custom'), recordId: String(item.id || item.audioId), name: item.name || item.title || 'Private audio', cloudPath: item.storagePath || item.cloudPath || '', cloudSyncedAt: item.cloudSyncedAt || '', localUpdatedAt: item.localUpdatedAt || 0, syncStatus: item.syncStatus || '', syncError: item.syncError || '' });
  }

  const jobs = [];
  const missing = [];
  const referencedIds = new Set();
  for (const reference of references) {
    referencedIds.add(reference.fileId);
    const file = files.get(reference.fileId);
    if (file?.blob && !cloudCopyIsCurrent(reference, file)) jobs.push({ ...reference, file });
    else if (cloudCopyIsCurrent(reference, file)) missing.push({ ...reference, status: 'cloud-synced' });
    else missing.push({ ...reference, status: 'original-required' });
  }
  const unlinked = [...files.values()].filter(file => !referencedIds.has(String(file.id)) && file?.blob);
  const confirmed = new Set(confirmedUnlinked);
  for (const file of unlinked) if (confirmed.has(String(file.id))) {
    jobs.push({ kind: 'registry', fileId: String(file.id), category: 'custom', recordId: String(file.id), name: file.name || 'Unlinked audio file', file, unlinked: true });
  }
  return { jobs, missing, unlinked, referencedIds };
}

export function applyAudioSyncResult(config = {}, reference, uploaded) {
  const cloud = {
    storagePath: uploaded.path,
    cloudPath: uploaded.path,
    cloudSyncedAt: uploaded.syncedAt,
    cloudSize: uploaded.size,
    cloudHash: uploaded.sha256,
    syncStatus: 'cloud-synced',
  };
  if (reference.kind === 'track') return {
    ...config,
    tracks: asArray(config.tracks).map(track => String(track?.id) === reference.recordId ? { ...track, ...cloud, storagePath: uploaded.path, previousCloudPath: undefined } : track),
  };
  if (reference.kind === 'voice') {
    const currentVoice = config.voice || {};
    const legacyReference = currentVoice.recordings?.[reference.profile] === reference.fileId;
    return {
      ...config,
      voice: {
        ...currentVoice,
        bank: { ...(currentVoice.bank || {}), [reference.profile]: asArray(currentVoice.bank?.[reference.profile]).map(entry => String(entry?.id) === reference.recordId ? { ...entry, ...cloud, previousCloudPath: undefined } : entry) },
        ...(legacyReference ? { cloudRecordings: { ...(currentVoice.cloudRecordings || {}), [reference.profile]: uploaded.path }, cloudSyncedAt: { ...(currentVoice.cloudSyncedAt || {}), [reference.profile]: uploaded.syncedAt } } : {}),
      },
    };
  }
  if (reference.kind === 'legacy-voice') return {
    ...config,
    voice: { ...config.voice, cloudRecordings: { ...(config.voice?.cloudRecordings || {}), [reference.profile]: uploaded.path }, cloudSyncedAt: { ...(config.voice?.cloudSyncedAt || {}), [reference.profile]: uploaded.syncedAt }, syncStatus: { ...(config.voice?.syncStatus || {}), [reference.profile]: 'cloud-synced' } },
  };
  const current = asArray(config.privateAudioFiles);
  const record = { id: reference.recordId, audioId: reference.fileId, category: reference.category, name: reference.name || 'Private audio', ...cloud, storagePath: uploaded.path };
  const index = current.findIndex(item => String(item?.id || item?.audioId) === reference.recordId && String(item?.category || 'custom') === reference.category);
  return { ...config, privateAudioFiles: index < 0 ? [...current, record] : current.map((item, i) => i === index ? { ...item, ...record } : item) };
}

export function applyAudioSyncFailure(config = {}, reference, message) {
  const status = { syncStatus: 'upload-failed', syncError: String(message || 'Upload failed.') };
  if (reference.kind === 'track') return { ...config, tracks: asArray(config.tracks).map(track => String(track?.id) === reference.recordId ? { ...track, ...status } : track) };
  if (reference.kind === 'voice') return { ...config, voice: { ...config.voice, bank: { ...(config.voice?.bank || {}), [reference.profile]: asArray(config.voice?.bank?.[reference.profile]).map(entry => String(entry?.id) === reference.recordId ? { ...entry, ...status } : entry) } } };
  if (reference.kind === 'legacy-voice') return { ...config, voice: { ...config.voice, syncStatus: { ...(config.voice?.syncStatus || {}), [reference.profile]: 'upload-failed' } } };
  return { ...config, privateAudioFiles: asArray(config.privateAudioFiles).map(item => String(item?.id || item?.audioId) === reference.recordId ? { ...item, ...status } : item) };
}
