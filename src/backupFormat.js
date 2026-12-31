import { parseResearchBackup, researchBackup } from './researchStore.js';
import { bytesToBase64 } from './base64.js';

export function workspaceBackup(workspace, records, audioFiles = [], ownerId = '') {
  return { format: 'imperium-workspace', version: 1, ownerId: ownerId || '', workspace, research: researchBackup(records), audioFiles };
}

export function collectCloudAudioReferences(workspace = {}) {
  const refs = [];
  for (const track of Array.isArray(workspace.audio?.tracks) ? workspace.audio.tracks : []) {
    if (track?.id && track.storagePath && (track.cloudSyncedAt || track.cloudVerifiedAt)) refs.push({ id: String(track.id), path: String(track.storagePath), category: 'audio', title: String(track.name || track.id), sha256: String(track.cloudHash || '') });
    if (track?.id && track.sharedTrackId && track.sharedStoragePath) refs.push({ id: String(track.id), path: String(track.sharedStoragePath), category: 'shared-music', sharedTrackId: String(track.sharedTrackId), sha256: String(track.sharedContentHash || ''), title: String(track.name || track.id) });
  }
  const voice = workspace.audio?.voice || {};
  for (const profile of ['masculine', 'feminine']) {
    for (const entry of Array.isArray(voice.bank?.[profile]) ? voice.bank[profile] : []) {
      const path = entry?.cloudPath || entry?.previousCloudPath;
      if (entry?.audioId && path) refs.push({ id: String(entry.audioId), path: String(path), category: 'voice', title: String(entry.name || entry.title || entry.audioId) });
    }
    const id = voice.recordings?.[profile], path = voice.cloudRecordings?.[profile];
    if (id && path) refs.push({ id: String(id), path: String(path), category: 'voice', title: String(voice.bank?.[profile]?.find(item => String(item.audioId) === String(id))?.name || id) });
  }
  for (const item of Array.isArray(workspace.audio?.privateAudioFiles) ? workspace.audio.privateAudioFiles : []) {
    const id = item?.audioId || item?.id, path = item?.storagePath || item?.cloudPath;
    if (id && path && (item.cloudSyncedAt || item.cloudVerifiedAt)) refs.push({ id: String(id), path: String(path), category: String(item.category || 'custom'), title: String(item.name || item.title || id), sha256: String(item.cloudHash || '') });
  }
  const unique = new Map();
  for (const item of refs) unique.set(item.category + ':' + item.id, item);
  return [...unique.values()];
}

export function collectPrivateCloudAudioReferences(workspace = {}) {
  return collectCloudAudioReferences(workspace).filter(reference => reference.category !== 'shared-music');
}

export function collectSharedAudioReferences(workspace = {}) {
  return collectCloudAudioReferences(workspace).filter(reference => reference.category === 'shared-music');
}

async function sha256(blob) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure backup integrity checks are unavailable in this browser.');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('');
}

function countEmbeddedImages(value, seen = new Set()) {
  if (typeof value === 'string') return value.startsWith('data:image/') ? 1 : 0;
  if (!value || typeof value !== 'object' || seen.has(value)) return 0;
  seen.add(value);
  return Array.isArray(value)
    ? value.reduce((sum, item) => sum + countEmbeddedImages(item, seen), 0)
    : Object.values(value).reduce((sum, item) => sum + countEmbeddedImages(item, seen), 0);
}

export async function createPersonalBackup(workspace, records, ownerId, {
  audioFiles = [], missingAssets = [], emergency = false, createdAt = new Date().toISOString(), onProgress = () => {}, includeAudioData = true,
} = {}) {
  if (!ownerId) throw new Error('A signed-in account is required to create a personal backup.');
  // Keep one file's temporary byte array at a time. Promise.all here multiplied
  // peak memory by the number of recordings in large personal libraries.
  const encodedFiles = [];
  if (!emergency) {
    for (const file of audioFiles) {
      if (!file?.blob || typeof file.blob.arrayBuffer !== 'function') {
        throw new Error(`Audio file “${file?.name || file?.id || 'unknown'}” is unavailable for backup.`);
      }
      onProgress({ index: encodedFiles.length + 1, total: audioFiles.length, name: String(file.name || file.id || '') });
      const hash = await sha256(file.blob);
      const encoded = {
        id: String(file.id),
        type: String(file.blob.type || 'application/octet-stream'),
        name: String(file.name || ''),
        size: Number(file.blob.size) || 0,
        sha256: hash,
      };
      if (includeAudioData) encoded.data = bytesToBase64(new Uint8Array(await file.blob.arrayBuffer()));
      encodedFiles.push(encoded);
    }
  }
  const sharedReferences = collectSharedAudioReferences(workspace).map(reference => ({
    id: reference.id, trackId: reference.sharedTrackId, path: reference.path, sha256: reference.sha256,
  }));
  const absent = Array.isArray(missingAssets) ? missingAssets : [];
  const emergencyMissing = emergency ? [...new Map([
    ...absent,
    ...audioFiles.map(file => ({ kind: 'local-audio', id: String(file.id), title: String(file.name || file.id), reason: 'Audio bytes are excluded from emergency data-only backup.' })),
    ...collectPrivateCloudAudioReferences(workspace).map(reference => ({ kind: 'private-audio-reference', id: reference.id,
      title: reference.title || reference.id, reason: 'Audio bytes are excluded from emergency data-only backup.' })),
  ].map(item => [item.kind + ':' + item.id, item])).values()] : [];
  const completeness = emergency ? 'data-only' : absent.length ? 'incomplete' : sharedReferences.length ? 'requires-shared-library-backup' : 'complete';
  return {
    format: 'imperium-workspace', version: 2, backupType: emergency ? 'emergency-data-only' : 'personal',
    createdAt, ownerId, workspace, research: researchBackup(records), audioFiles: emergency ? [] : encodedFiles,
    sharedReferences, missingAssets: emergency ? emergencyMissing : absent,
    inventory: {
      workspaceRecords: Object.keys(workspace || {}).length,
      researchRecords: Array.isArray(records) ? records.length : 0,
      privateAudioFilesIncluded: emergency ? 0 : encodedFiles.length,
      privateAudioBytesIncluded: emergency ? 0 : audioFiles.reduce((sum, file) => sum + (Number(file.blob?.size) || 0), 0),
      imagesIncluded: countEmbeddedImages([workspace, records]),
      sharedReferences: sharedReferences.length,
      missingAssets: emergency ? emergencyMissing.length : absent.length,
    },
    completeness,
  };
}

export async function verifyBackupAudioIntegrity(audioFiles = []) {
  for (const file of audioFiles) {
    if (!file?.sha256) continue; // Version 1 backups predate per-file hashes.
    const actual = await sha256(file.blob);
    if (actual !== String(file.sha256).toLowerCase() || Number(file.size) !== file.blob.size) {
      throw new Error(`Audio file “${file.name || file.id}” failed its backup integrity check.`);
    }
  }
  return true;
}

export function parseWorkspaceBackup(value) {
  if (!value || value.format !== 'imperium-workspace' || ![1, 2].includes(value.version)) {
    throw new Error('Choose an IMPERIUM workspace backup.');
  }
  const w = value.workspace;
  const arrays = ['habits', 'trades', 'journal', 'board', 'milestones'];
  const objects = ['goals', 'history', 'reviews'];
  if (!w || typeof w !== 'object' || !arrays.every(key => Array.isArray(w[key])) ||
    !objects.every(key => w[key] && typeof w[key] === 'object' && !Array.isArray(w[key]))) {
    throw new Error('The workspace backup is incomplete.');
  }
  if (value.audioFiles && !Array.isArray(value.audioFiles)) throw new Error('Invalid audio backup.');
  const audioFiles = (value.audioFiles || []).map(file => {
    if (file && typeof file.id === 'string' && file.blob instanceof Blob && typeof file.type === 'string' && file.type.startsWith('audio/')) {
      if (value.version === 2 && (Number(file.size) !== file.blob.size || !/^[a-f0-9]{64}$/i.test(String(file.sha256 || '')))) {
        throw new Error('The backup audio inventory is damaged or incomplete.');
      }
      return { id: file.id, name: String(file.name || ''), blob: file.blob, ...(value.version === 2 ? { size: Number(file.size), sha256: String(file.sha256).toLowerCase() } : {}) };
    }
    if (!file || typeof file.id !== 'string' || typeof file.data !== 'string' || typeof file.type !== 'string' || !file.type.startsWith('audio/')) {
      throw new Error('Invalid audio file in backup.');
    }
    const bytes = Uint8Array.from(atob(file.data), c => c.charCodeAt(0));
    if (value.version === 2 && (Number(file.size) !== bytes.byteLength || !/^[a-f0-9]{64}$/i.test(String(file.sha256 || '')))) {
      throw new Error('The backup audio inventory is damaged or incomplete.');
    }
    return { id: file.id, name: String(file.name || ''), blob: new Blob([bytes], { type: file.type }), ...(value.version === 2 ? { size: Number(file.size), sha256: String(file.sha256).toLowerCase() } : {}) };
  });
  const parsed = { workspace: w, records: parseResearchBackup(value.research), audioFiles, ownerId: typeof value.ownerId === 'string' ? value.ownerId : '' };
  if (value.version === 1) return parsed;
  if (!parsed.ownerId || !['personal', 'emergency-data-only'].includes(value.backupType)) throw new Error('This personal backup is missing its account or backup type.');
  if (value.sharedReferences && !Array.isArray(value.sharedReferences)) throw new Error('Invalid shared-library references in backup.');
  if (value.missingAssets && !Array.isArray(value.missingAssets)) throw new Error('Invalid missing-asset report in backup.');
  return { ...parsed, createdAt: String(value.createdAt || ''), backupType: value.backupType,
    sharedReferences: value.sharedReferences || [], missingAssets: value.missingAssets || [], inventory: value.inventory || {}, completeness: value.completeness || 'unknown' };
}

export function personalBackupPreview(backup) {
  const workspace = backup?.workspace || {};
  const list = key => Array.isArray(workspace[key]) ? workspace[key].length : 0;
  return {
    createdAt: backup?.createdAt || '',
    type: backup?.backupType || 'legacy',
    trades: list('trades'), habits: list('habits'), journalEntries: list('journal'), boardItems: list('board'),
    researchRecords: Array.isArray(backup?.records) ? backup.records.length : 0,
    privateAudioFiles: Array.isArray(backup?.audioFiles) ? backup.audioFiles.length : 0,
    images: Number(backup?.inventory?.imagesIncluded) || countEmbeddedImages([workspace, backup?.records]),
    sharedReferences: Array.isArray(backup?.sharedReferences) ? backup.sharedReferences.length : 0,
    missingAssets: Array.isArray(backup?.missingAssets) ? backup.missingAssets.length : 0,
    completeness: backup?.completeness || 'legacy backup — media inventory unavailable',
  };
}

async function encodeAudio(file) {
  const bytes = new Uint8Array(await file.blob.arrayBuffer());
  return { id: file.id, type: file.blob.type, data: bytesToBase64(bytes) };
}
export async function downloadWorkspaceBackup(workspace, records, date, files = [], ownerId = '') {
  const audioFiles = await Promise.all(files.map(encodeAudio));
  const blob = new Blob([JSON.stringify(workspaceBackup(workspace, records, audioFiles, ownerId))], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'imperium-workspace-' + date + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
