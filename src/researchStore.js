import { supabase } from './supabase.js';
import { getStorageUser } from './storage.js';

function userId() {
  const id = getStorageUser();
  if (!supabase || !id) throw new Error('Sign in to access your private research ledger.');
  return id;
}
export async function readResearch() {
  const owner = userId();
  const { data, error } = await supabase.from('imperium_research').select('record').eq('user_id', owner).order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map(row => row.record);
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
  await assertResearchOwner(owner);
  const removedIds = remove.map(String);
  const ids = [...new Set([...put.map(record => String(record.id)), ...removedIds])];
  if (put.some(record => removedIds.includes(String(record.id)))) throw new Error('A research entry cannot be edited and deleted in the same save.');
  let current = new Map();
  if (ids.length) {
    const { data, error } = await supabase.from('imperium_research').select('record_id,record').eq('user_id', owner).in('record_id', ids);
    if (error) throw error;
    current = new Map((data || []).map(row => [String(row.record_id), row.record]));
  }
  for (const id of removedIds) {
    await assertResearchOwner(owner);
    const previous = current.get(id);
    if (previous === undefined) continue;
    const { data, error } = await supabase.from('imperium_research').delete().eq('user_id', owner).eq('record_id', id).filter('record', 'eq', JSON.stringify(previous)).select('record_id').maybeSingle();
    if (error) throw error;
    if (!data?.record_id) throw new ResearchConflictError();
  }
  for (const record of put) {
    await assertResearchOwner(owner);
    const id = String(record.id);
    const previous = current.get(id);
    if (previous === undefined) {
      const { error } = await supabase.from('imperium_research').insert({ user_id: owner, record_id: id, record });
      if (error?.code === '23505') throw new ResearchConflictError();
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from('imperium_research').update({ record }).eq('user_id', owner).eq('record_id', id).filter('record', 'eq', JSON.stringify(previous)).select('record_id').maybeSingle();
      if (error) throw error;
      if (!data?.record_id) throw new ResearchConflictError();
    }
  }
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
