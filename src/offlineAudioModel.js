export function audioReferencesForTrack(track = {}) {
  const id = String(track.id || track.sharedTrackId || '');
  const path = String(track.sharedStoragePath || track.storagePath || track.cloudPath || '');
  return [...new Set([
    id && `track:${id}`,
    id && `audio:${id}`,
    track.sharedTrackId && `shared:${track.sharedTrackId}`,
    path && `path:${path}`,
  ].filter(Boolean))];
}

export function audioReferencesForVoice(profile, entry = {}) {
  const id = String(entry.audioId || '');
  const path = String(entry.cloudPath || entry.previousCloudPath || '');
  return [...new Set([
    entry.id && `voice:${profile}:${entry.id}`,
    id && `audio:${id}`,
    path && `path:${path}`,
  ].filter(Boolean))];
}

export function findOfflineAudioRecord(records, references = []) {
  const wanted = new Set((references || []).filter(Boolean));
  return (Array.isArray(records) ? records : []).find(record =>
    Array.isArray(record?.references) && record.references.some(reference => wanted.has(reference))
  ) || null;
}

export function makeOfflineBlobRecord({ sha256, blob, references = [], title = '', category = 'music', contentType = '' }, existing = null) {
  if (!/^[a-f0-9]{64}$/i.test(String(sha256 || '')) || !blob || !Number.isFinite(blob.size)) {
    throw new Error('The audio download could not be verified for offline storage.');
  }
  const id = `blob:${sha256.toLowerCase()}`;
  const refs = [...new Set([...(existing?.references || []), ...references].filter(Boolean))];
  return {
    ...(existing || {}), id, blob: existing?.blob || blob, sha256: sha256.toLowerCase(),
    size: Number(existing?.size ?? blob.size), contentType: existing?.contentType || contentType || blob.type || '',
    references: refs, title: existing?.title || title, category: existing?.category || category,
    downloadedAt: existing?.downloadedAt || new Date().toISOString(), source: 'download', verified: true,
  };
}

export function makeLocalAudioReference({ references = [], audioId, title = '', category = 'music', size = 0, contentType = '', sha256 = '' }) {
  if (!audioId || !references.length) throw new Error('The local audio original is not available.');
  return {
    id: `local:${audioId}`, references: [...new Set(references)], source: 'local-original',
    sourceAudioId: String(audioId), title, category, size: Math.max(0, Number(size) || 0),
    contentType, sha256: String(sha256 || '').toLowerCase(), verified: true, downloadedAt: new Date().toISOString(),
  };
}

export function removeOfflineReferences(records, references = []) {
  const remove = new Set((references || []).filter(Boolean));
  return (Array.isArray(records) ? records : []).map(record => ({
    ...record, references: (record.references || []).filter(reference => !remove.has(reference)),
  })).filter(record => record.references.length);
}

export function offlineAudioUsage(records = []) {
  const unique = new Map();
  for (const record of records || []) if (record?.source === 'download' && record.verified && record.blob) unique.set(record.id, record.size || record.blob.size || 0);
  return { files: unique.size, bytes: [...unique.values()].reduce((total, bytes) => total + bytes, 0) };
}

export function sha256ForBlob(blob) {
  if (!blob || typeof blob.arrayBuffer !== 'function' || !globalThis.crypto?.subtle) {
    throw new Error('Secure offline audio verification is unavailable in this browser.');
  }
  return blob.arrayBuffer().then(bytes => globalThis.crypto.subtle.digest('SHA-256', bytes))
    .then(hash => [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join(''));
}
