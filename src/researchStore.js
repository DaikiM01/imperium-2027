import { supabase } from './supabase.js';
import { getStorageUser, cacheConfirmedResearch, readLocalResearch, persistResearchLocally, synchronizePendingResearch, emitOfflineSyncState } from './storage.js';

function userId() {
  const id = getStorageUser();
  if (!supabase || !id) throw new Error('Sign in to access your private research ledger.');
  return id;
}
export async function readResearch() {
  const owner = userId();
  try {
    await assertResearchOwner(owner);
    const { data, error } = await supabase.from('imperium_research').select('record').eq('user_id', owner).order('created_at', { ascending: true });
    if (error) throw error;
    const records = (data || []).map(row => row.record);
    await cacheConfirmedResearch(records, owner);
    const local = await readLocalResearch(owner);
    await emitOfflineSyncState(owner);
    return local;
  } catch (error) {
    const text = `${error?.name || ''} ${error?.message || ''}`.toLowerCase();
    const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || /network|failed to fetch|fetch failed|timeout|connection|offline/.test(text);
    if (!offline) throw error;
    const records = await readLocalResearch(owner);
    await emitOfflineSyncState(owner);
    return records;
  }
}
export class ResearchConflictError extends Error {
  constructor() {
    super('This research entry changed on another device. Your edit was not saved over the newer version. Reload the research section before editing again.');
    this.name = 'ResearchConflictError';
    this.code = 'RESEARCH_CONFLICT';
  }
}
async function assertResearchOwner(owner) {
  if (getStorageUser() !== owner) throw new Error('The signed-in account changed before this research save completed. The other account was not modified.');
  const { data, error } = await supabase.auth.getUser();
  if (error || data?.user?.id !== owner) throw new Error('The signed-in account changed before this research save completed. Sign in again to continue.');
}
export async function changeResearch({ put = [], remove = [] }) {
  const owner = userId();
  await persistResearchLocally({ put, remove }, owner);
  const result = await synchronizePendingResearch(owner);
  await emitOfflineSyncState(owner);
  return result;
}

export function researchBackup(records) { return { format: 'imperium-research', version: 1, records }; }
export function parseResearchBackup(value) {
  const kinds = ['foundation', 'rules', 'sequence', 'observation', 'daily', 'version', 'academy', '369-case'];
  if (!value || value.format !== 'imperium-research' || value.version !== 1 || !Array.isArray(value.records)) throw new Error('This is not an IMPERIUM research backup.');
  if (!value.records.every(r => r && typeof r.id === 'string' && kinds.includes(r.kind) && r.data && typeof r.data === 'object')) throw new Error('The backup contains an invalid record.');
  if (new Set(value.records.map(r => r.id)).size !== value.records.length) throw new Error('Duplicate record IDs in backup.');
  return value.records;
}
export function makeSnapshot(records) {
  const get = kind => records.find(r => r.kind === kind)?.data || {};
  const academy = get('academy');
  return structuredClone({
    foundation: get('foundation'),
    rules: get('rules'),
    sequences: records.filter(r => r.kind === 'sequence').map(r => ({ id: r.id, ...r.data })),
    privateMethodSource: academy.sourceDocument ? { file: academy.sourceFile || '', text: academy.sourceDocument } : null,
  });
}
export function snapshotText(snapshot = {}) {
  const f = snapshot.foundation || {}, r = snapshot.rules || {};
  const sections = [['Philosophy', f.philosophy], ['Meaning of 369', f.meaning], ['Research', f.observations], ['Entry', r.entry], ['Exit', r.exit], ['Confirmation', r.confirmation], ['Invalidation', r.invalidation], ['Risk management', r.risk], ...(snapshot.sequences || []).map(s => ['Sequence · ' + (s.category || 'Uncategorized') + ' / ' + (s.title || ''), s.body])];
  if (snapshot.privateMethodSource?.text) sections.push(['Private working rules · ' + (snapshot.privateMethodSource.file || 'Account source'), snapshot.privateMethodSource.text]);
  return sections.map(([label, text]) => label + '\n' + (text || '—')).join('\n\n');
}
