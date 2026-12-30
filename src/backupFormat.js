import { parseResearchBackup, researchBackup } from './researchStore.js';

export function workspaceBackup(workspace, records, audioFiles = [], ownerId = '') {
  return { format: 'imperium-workspace', version: 1, ownerId: ownerId || '', workspace, research: researchBackup(records), audioFiles };
}

export function collectCloudAudioReferences(workspace = {}) {
  const refs = [];
  for (const track of Array.isArray(workspace.audio?.tracks) ? workspace.audio.tracks : []) {
    if (track?.id && track.storagePath && (track.cloudSyncedAt || track.cloudVerifiedAt)) refs.push({ id: String(track.id), path: String(track.storagePath), category: 'audio' });
    if (track?.id && track.sharedTrackId && track.sharedStoragePath) refs.push({ id: String(track.id), path: String(track.sharedStoragePath), category: 'shared-music', sharedTrackId: String(track.sharedTrackId), sha256: String(track.sharedContentHash || '') });
  }
  const voice = workspace.audio?.voice || {};
  for (const profile of ['masculine', 'feminine']) {
    for (const entry of Array.isArray(voice.bank?.[profile]) ? voice.bank[profile] : []) {
      const path = entry?.cloudPath || entry?.previousCloudPath;
      if (entry?.audioId && path) refs.push({ id: String(entry.audioId), path: String(path), category: 'voice' });
    }
    const id = voice.recordings?.[profile], path = voice.cloudRecordings?.[profile];
    if (id && path) refs.push({ id: String(id), path: String(path), category: 'voice' });
  }
  for (const item of Array.isArray(workspace.audio?.privateAudioFiles) ? workspace.audio.privateAudioFiles : []) {
    const id = item?.audioId || item?.id, path = item?.storagePath || item?.cloudPath;
    if (id && path && (item.cloudSyncedAt || item.cloudVerifiedAt)) refs.push({ id: String(id), path: String(path), category: String(item.category || 'custom') });
  }
  const unique = new Map();
  for (const item of refs) unique.set(item.category + ':' + item.id, item);
  return [...unique.values()];
}

export function parseWorkspaceBackup(value) {
  if (!value || value.format !== 'imperium-workspace' || value.version !== 1) {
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
    if (!file || typeof file.id !== 'string' || typeof file.data !== 'string' || typeof file.type !== 'string' || !file.type.startsWith('audio/')) {
      throw new Error('Invalid audio file in backup.');
    }
    const bytes = Uint8Array.from(atob(file.data), c => c.charCodeAt(0));
    return { id: file.id, blob: new Blob([bytes], { type: file.type }) };
  });
  return { workspace: w, records: parseResearchBackup(value.research), audioFiles, ownerId: typeof value.ownerId === 'string' ? value.ownerId : '' };
}

async function encodeAudio(file) {
  const bytes = new Uint8Array(await file.blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { id: file.id, type: file.blob.type, data: btoa(binary) };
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
