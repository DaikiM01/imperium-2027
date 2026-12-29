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
export async function changeResearch({ put = [], remove = [] }) {
  const owner = userId();
  if (remove.length) {
    const { error } = await supabase.from('imperium_research').delete().eq('user_id', owner).in('record_id', remove);
    if (error) throw error;
  }
  if (put.length) {
    const { error } = await supabase.from('imperium_research').upsert(put.map(record => ({ user_id: owner, record_id: record.id, record })), { onConflict: 'user_id,record_id' });
    if (error) throw error;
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
