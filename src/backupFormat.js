import { parseResearchBackup, researchBackup } from './researchStore.js';

export function workspaceBackup(workspace, records, audioFiles = []) {
  return { format: 'imperium-workspace', version: 1, workspace, research: researchBackup(records), audioFiles };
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
  return { workspace: w, records: parseResearchBackup(value.research), audioFiles };
}

async function encodeAudio(file) {
  const bytes = new Uint8Array(await file.blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { id: file.id, type: file.blob.type, data: btoa(binary) };
}
export async function downloadWorkspaceBackup(workspace, records, date, files = []) {
  const audioFiles = await Promise.all(files.map(encodeAudio));
  const blob = new Blob([JSON.stringify(workspaceBackup(workspace, records, audioFiles))], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'imperium-workspace-' + date + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
