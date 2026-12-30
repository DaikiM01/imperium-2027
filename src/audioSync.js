const asArray = value => Array.isArray(value) ? value : [];

function cloudPaths(reference) {
  return [...new Set([reference.cloudPath, reference.previousCloudPath].filter(Boolean).map(String))];
}
function safeId(value) { return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100); }
export function matchingPrivateAudioObjects(reference, objects, owner) {
  const id = safeId(reference?.fileId);
  const category = String(reference?.category || '');
  if (!owner || !id || !/^[a-z0-9-]{1,32}$/.test(category)) return [];
  const prefix = `${owner}/${category}/`;
  const pattern = new RegExp(`^${id}-([a-f0-9]{20})\\.(aac|flac|m4a|mp3|ogg|wav|webm)$`, 'i');
  // A replacement may retain a legacy hash beside a new stable audioId. Use a
  // saved hash only when it belongs to the current, explicit cloud path.
  const expectedHash = reference?.cloudPath ? String(reference?.cloudHash || '').slice(0, 20).toLowerCase() : '';
  return asArray(objects).filter(item => {
    const path = String(item?.path || '');
    if (!path.startsWith(prefix) || path.slice(prefix.length).includes('/')) return false;
    const match = pattern.exec(path.slice(prefix.length));
    return Boolean(match && (!expectedHash || match[1].toLowerCase() === expectedHash));
  });
}

function cloudCopyIsCurrent(reference, file, verifiedCloudPaths = null) {
  const paths = reference.cloudPath ? [String(reference.cloudPath)] : [];
  if (!paths.length) return false;
  const verified = verifiedCloudPaths
    ? paths.some(path => verifiedCloudPaths.has(path))
    : Boolean(reference.cloudVerifiedAt || reference.cloudSyncedAt);
  if (!verified) return false;
  const syncedAt = Date.parse(reference.cloudSyncedAt || '');
  const localUpdatedAt = Number(file?.localUpdatedAt || reference.localUpdatedAt || 0);
  return !Number.isFinite(syncedAt) || !localUpdatedAt || localUpdatedAt <= syncedAt;
}

function addReference(refs, reference) {
  if (!reference.fileId) return;
  refs.push(reference);
}

// Build a per-account migration plan from the currently loaded workspace and
// the currently authenticated user's namespaced IndexedDB audio store.
export function buildAudioSyncPlan(config = {}, localFiles = [], confirmedUnlinked = [], verifiedCloudPaths = null) {
  const files = new Map(asArray(localFiles).filter(file => file?.id).map(file => [String(file.id), file]));
  const references = [];
  for (const track of asArray(config.tracks)) {
    // Shared Music Bank objects are owned by the shared library, not by this
    // account's private audio bucket. Never queue them for private re-upload.
    if (track?.sharedTrackId || track?.sharedSyncPending || track?.sharedMusicManaged) continue;
    if (track?.id && (files.has(String(track.id)) || track.hasFile === true || track.storagePath || track.cloudPath)) {
      addReference(references, { kind: 'track', fileId: String(track.id), category: 'audio', recordId: String(track.id), name: track.name || 'Music track', cloudPath: track.storagePath || track.cloudPath || '', previousCloudPath: track.previousCloudPath || '', cloudSyncedAt: track.cloudSyncedAt || '', cloudVerifiedAt: track.cloudVerifiedAt || '', cloudHash: track.cloudHash || '', localUpdatedAt: track.localUpdatedAt || 0, syncStatus: track.syncStatus || '', syncError: track.syncError || '' });
    }
  }
  const voice = config.voice || {};
  for (const profile of ['masculine', 'feminine']) {
    const entries = asArray(voice.bank?.[profile]);
    for (const entry of entries) {
      if (entry?.audioId || entry?.cloudPath || entry?.previousCloudPath) {
        const isLegacySelected = String(voice.recordings?.[profile] || '') === String(entry.audioId);
        const audioId = String(entry.audioId || entry.id || '');
        addReference(references, { kind: 'voice', fileId: audioId, category: 'voice', profile, recordId: String(entry.id || audioId), name: entry.name || (profile === 'masculine' ? 'The Steward recording' : 'The Oracle recording'), cloudPath: entry.cloudPath || (isLegacySelected ? voice.cloudRecordings?.[profile] : '') || '', previousCloudPath: entry.previousCloudPath || '', cloudSyncedAt: entry.cloudSyncedAt || (isLegacySelected ? voice.cloudSyncedAt?.[profile] : '') || '', cloudVerifiedAt: entry.cloudVerifiedAt || (isLegacySelected ? voice.cloudVerifiedAt?.[profile] : '') || '', cloudHash: entry.cloudHash || '', localUpdatedAt: entry.localUpdatedAt || 0, syncStatus: entry.syncStatus || '', syncError: entry.syncError || '' });
      }
    }
    const legacyId = voice.recordings?.[profile];
    if (legacyId && !entries.some(entry => String(entry?.audioId || '') === String(legacyId))) {
      addReference(references, { kind: 'legacy-voice', fileId: String(legacyId), category: 'voice', profile, recordId: String(legacyId), name: profile === 'masculine' ? 'The Steward greeting' : 'The Oracle greeting', cloudPath: voice.cloudRecordings?.[profile] || '', cloudSyncedAt: voice.cloudSyncedAt?.[profile] || '', cloudVerifiedAt: voice.cloudVerifiedAt?.[profile] || '', syncStatus: voice.syncStatus?.[profile] || '', syncError: voice.syncError?.[profile] || '' });
    }
  }
  for (const item of asArray(config.privateAudioFiles)) {
    if (item?.audioId || item?.id) addReference(references, { kind: 'registry', fileId: String(item.audioId || item.id), category: String(item.category || 'custom'), recordId: String(item.id || item.audioId), name: item.name || item.title || 'Private audio', cloudPath: item.storagePath || item.cloudPath || '', previousCloudPath: item.previousCloudPath || '', cloudSyncedAt: item.cloudSyncedAt || '', cloudVerifiedAt: item.cloudVerifiedAt || '', cloudHash: item.cloudHash || '', localUpdatedAt: item.localUpdatedAt || 0, syncStatus: item.syncStatus || '', syncError: item.syncError || '' });
  }

  const jobs = [];
  const missing = [];
  const referencedIds = new Set();
  for (const reference of references) {
    referencedIds.add(reference.fileId);
    const file = files.get(reference.fileId);
    const isCloudCurrent = cloudCopyIsCurrent(reference, file, verifiedCloudPaths);
    if (file?.blob && !isCloudCurrent) jobs.push({ ...reference, file });
    else if (isCloudCurrent) missing.push({ ...reference, status: 'cloud-synced' });
    else if (!file?.blob && reference.previousCloudPath && verifiedCloudPaths?.has(String(reference.previousCloudPath))) missing.push({ ...reference, status: 'previous-cloud-copy' });
    else if (verifiedCloudPaths === null && cloudPaths(reference).length) missing.push({ ...reference, status: 'cloud-unverified' });
    else missing.push({ ...reference, status: file?.blob ? 'pending-sync' : 'original-required' });
  }
  const unlinked = [...files.values()].filter(file => !referencedIds.has(String(file.id)) && file?.blob);
  const confirmed = new Set(confirmedUnlinked);
  for (const file of unlinked) if (confirmed.has(String(file.id))) {
    jobs.push({ kind: 'registry', fileId: String(file.id), category: 'custom', recordId: String(file.id), name: file.name || 'Unlinked audio file', file, unlinked: true });
  }
  return { jobs, missing, unlinked, referencedIds, references };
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

// Apply a cloud reference only while the original stable record and its audio
// identifier still match. The updater is intended to run against the latest
// account workspace so concurrent edits cannot be overwritten.
export function applyAudioCloudVerification(config = {}, reference, path, verifiedAt) {
  const currentPathMatches = existing => !existing || existing === reference.cloudPath || existing === reference.previousCloudPath || existing === path;
  if (reference.kind === 'track') {
    const current = asArray(config.tracks).find(track => String(track?.id) === reference.recordId);
    if (!current || String(current.id) !== reference.fileId || !currentPathMatches(current.storagePath)) return config;
    return { ...config, tracks: asArray(config.tracks).map(track => String(track?.id) === reference.recordId ? { ...track, storagePath: path, cloudVerifiedAt: verifiedAt, syncStatus: 'cloud-synced', syncError: '' } : track) };
  }
  if (reference.kind === 'voice') {
    const bank = asArray(config.voice?.bank?.[reference.profile]);
    const current = bank.find(entry => String(entry?.id) === reference.recordId);
    if (!current || String(current.audioId || current.id || '') !== reference.fileId || !currentPathMatches(current.cloudPath)) return config;
    const legacyReference = String(config.voice?.recordings?.[reference.profile] || '') === reference.fileId;
    return { ...config, voice: { ...config.voice, bank: { ...(config.voice?.bank || {}), [reference.profile]: bank.map(entry => String(entry?.id) === reference.recordId ? { ...entry, cloudPath: path, cloudVerifiedAt: verifiedAt, syncStatus: 'cloud-synced', syncError: '' } : entry) }, ...(legacyReference ? { cloudRecordings: { ...(config.voice?.cloudRecordings || {}), [reference.profile]: path }, cloudVerifiedAt: { ...(config.voice?.cloudVerifiedAt || {}), [reference.profile]: verifiedAt } } : {}) } };
  }
  if (reference.kind === 'legacy-voice') {
    const currentPath = config.voice?.cloudRecordings?.[reference.profile];
    if (String(config.voice?.recordings?.[reference.profile] || '') !== reference.fileId || !currentPathMatches(currentPath)) return config;
    return { ...config, voice: { ...config.voice, cloudRecordings: { ...(config.voice?.cloudRecordings || {}), [reference.profile]: path }, cloudVerifiedAt: { ...(config.voice?.cloudVerifiedAt || {}), [reference.profile]: verifiedAt }, syncStatus: { ...(config.voice?.syncStatus || {}), [reference.profile]: 'cloud-synced' } } };
  }
  const records = asArray(config.privateAudioFiles);
  const current = records.find(item => String(item?.id || item?.audioId) === reference.recordId && String(item?.category || 'custom') === reference.category);
  const currentAudioId = String(current?.audioId || current?.id || '');
  if (!current || currentAudioId !== reference.fileId || !currentPathMatches(current.storagePath || current.cloudPath)) return config;
  return { ...config, privateAudioFiles: records.map(item => String(item?.id || item?.audioId) === reference.recordId && String(item?.category || 'custom') === reference.category ? { ...item, storagePath: path, cloudPath: path, cloudVerifiedAt: verifiedAt, syncStatus: 'cloud-synced', syncError: '' } : item) };
}
