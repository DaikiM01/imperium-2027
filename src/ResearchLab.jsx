import React, { useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Plus, Pencil, Download, Upload, FlaskConical, GitCompareArrows } from 'lucide-react';
import { Action, Empty, PageTitle, SectionHeading } from './Views';
import { Editor, Field, TextField, PictureField, newId } from './Editor';
import { dayKey } from './data';
import { changeResearch, researchBackup, parseResearchBackup, makeSnapshot, snapshotText } from './researchStore';

const tabs = ['Foundation', 'Infinite sequence', 'Model rules', 'Backtests', 'Versions', 'Daily notes'];
const ruleFields = [['entry','Entry conditions'], ['exit','Exit conditions'], ['confirmation','Confirmation criteria'],
  ['invalidation','Invalidation conditions'], ['risk','Risk-management rules']];

function MathText({ text, block = false }) {
  const html = katex.renderToString(text, { displayMode: block, throwOnError: false, strict: false, trust: false });
  return <span dangerouslySetInnerHTML={{ __html: html }}/>;
}
function inline(text) {
  return text.split(/(\$[^$\n]+\$)/g).map((part, i) =>
    part.startsWith('$') && part.endsWith('$') && part.length > 2
      ? <MathText key={i} text={part.slice(1, -1)}/> : <React.Fragment key={i}>{part}</React.Fragment>);
}
// Render text, Markdown tables and LaTeX math without interpreting user HTML.
export function ResearchPreview({ text = '' }) {
  const blocks = text.split(/(\$\$[\s\S]*?\$\$)/g);
  return <div className="research-preview">{blocks.map((block, b) => {
    if (block.startsWith('$$') && block.endsWith('$$')) return <MathText key={b} text={block.slice(2, -2)} block/>;
    const lines = block.split('\n'), nodes = [];
    const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/.test(lines[i + 1])) {
        const head = cells(lines[i]); i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|')) { rows.push(cells(lines[i])); i++; }
        i--;
        nodes.push(<div className="table-wrap" key={i}><table><thead><tr>{head.map((c,j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
          <tbody>{rows.map((row,j) => <tr key={j}>{head.map((_,k) => <td key={k}>{inline(row[k] || '')}</td>)}</tr>)}</tbody></table></div>);
      } else if (lines[i].startsWith('# ')) nodes.push(<h3 key={i}>{inline(lines[i].slice(2))}</h3>);
      else if (lines[i].startsWith('- ')) nodes.push(<div className="preview-bullet" key={i}>• {inline(lines[i].slice(2))}</div>);
      else if (lines[i].trim()) nodes.push(<div key={i}>{inline(lines[i])}</div>);
    }
    return <React.Fragment key={b}>{nodes}</React.Fragment>;
  })}</div>;
}
function DocumentForm({ record, fields, onSave }) {
  return <form key={JSON.stringify(record || {})} className="panel document-form" onSubmit={e => {
    e.preventDefault(); onSave(Object.fromEntries(new FormData(e.currentTarget)));
  }}>
    {fields.map(([name, label]) => <TextField key={name} name={name} label={label} value={record?.[name]} rows={4}/>)}
    <button className="gold-button" type="submit">Save changes</button>
  </form>;
}
function SequenceEditor({ item }) {
  const [body, setBody] = useState(item?.body || '');
  const [preview, setPreview] = useState(false);
  return <>
    <Field label="Category" name="category" value={item?.category} placeholder="Your category"/>
    <label>Notes and calculations<textarea name="body" value={body} onChange={e => setBody(e.target.value)} rows={12}/></label>
    <p className="form-note">Use $…$ for inline LaTeX, $$…$$ for display math, and Markdown tables with | columns.</p>
    <button type="button" className="outline-button" onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview notation'}</button>
    {preview && <ResearchPreview text={body}/>}
  </>;
}
function ResearchRecordEditor({ kind, item, trades, onClose, onSave, onDelete }) {
  const data = item?.data || {};
  const label = { sequence: 'Sequence entry', observation: 'Backtest observation', daily: 'Daily trading note', version: 'Model version' }[kind];
  return <Editor title={item ? 'Edit ' + label : 'New ' + label} onClose={onClose} onSave={onSave} onDelete={onDelete}
    initialPicture={data.picture || ''} className="lab-editor">
    {pictureProps => <>
      <Field label="Title" name="title" value={data.title} required/>
      <Field label="Date" name="date" type="date" value={data.date || dayKey()} required/>
      {kind === 'sequence' && <SequenceEditor item={data}/>}
      {kind === 'observation' && <>
        <Field label="Category / setup" name="category" value={data.category}/>
        <TextField label="Historical setup" name="setup" value={data.setup}/>
        <TextField label="Expected outcome" name="expected" value={data.expected}/>
        <TextField label="Actual outcome" name="actual" value={data.actual}/>
        <TextField label="Observations and lessons" name="lessons" value={data.lessons}/>
        <PictureField {...pictureProps}/>
      </>}
      {kind === 'daily' && <>
        <label>Linked trade<select name="tradeId" defaultValue={data.tradeId || ''}><option value="">No linked trade</option>
          {trades.map(t => <option key={t.id} value={t.id}>{t.date} · {t.title}</option>)}</select></label>
        {[['observations','Observations'],['discoveries','Discoveries'],['mistakes','Mistakes'],['lessons','Lessons']].map(([name,title]) =>
          <TextField key={name} name={name} label={title} value={data[name]}/>)}
      </>}
      {kind === 'version' && <TextField label="Why the model changed" name="reason" value={data.reason} required/>}
    </>}
  </Editor>;
}
function downloadBackup(records) {
  const blob = new Blob([JSON.stringify(researchBackup(records), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = 'imperium-research-' + dayKey() + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ResearchLab({ records, setRecords, trades, go, open }) {
  const [tab, setTab] = useState('Foundation');
  const [editor, setEditor] = useState(null);
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('');
  const [left, setLeft] = useState('current');
  const [right, setRight] = useState('current');
  const [pendingImport, setPendingImport] = useState(null);
  const record = kind => records.find(r => r.kind === kind)?.data;
  const versions = records.filter(r => r.kind === 'version').sort((a,b) => b.data.date.localeCompare(a.data.date));
  const snapshot = id => id === 'current' ? makeSnapshot(records) : records.find(r => r.id === id)?.data.snapshot || {};
  async function commit(change) {
    try {
      await changeResearch(change);
      setRecords(prev => {
        const map = new Map(prev.map(r => [r.id, r]));
        (change.remove || []).forEach(id => map.delete(id));
        (change.put || []).forEach(r => map.set(r.id, r));
        return [...map.values()];
      });
      setMessage('Saved locally.');
      return true;
    } catch { setMessage('Could not save research. Check available device storage.'); return false; }
  }
  async function saveDocument(kind, data) {
    await commit({ put: [{ id: kind, kind, data }] });
  }
  async function saveEntry(data, picture) {
    const { kind, item } = editor;
    const id = item?.id || newId();
    const content = { ...data, ...(kind === 'observation' ? { picture } : {}) };
    if (kind === 'version') content.snapshot = item?.data.snapshot || makeSnapshot(records);
    if (await commit({ put: [{ id, kind, data: content }] })) setEditor(null);
  }
  async function importFile(e) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const incoming = parseResearchBackup(JSON.parse(await file.text()));
      const ids = new Set(records.map(r => r.id));
      setPendingImport(incoming.filter(r => !ids.has(r.id)));
      setMessage('');
    } catch (err) { setMessage(err.message || 'Unable to read backup.'); }
  }
  const kind = { 'Infinite sequence': 'sequence', Backtests: 'observation', Versions: 'version', 'Daily notes': 'daily' }[tab];
  const list = records.filter(r => r.kind === kind).sort((a,b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const categories = [...new Set(records.filter(r => r.kind === 'sequence').map(r => r.data.category).filter(Boolean))];
  return <div className="research-lab">
    <PageTitle kicker="TRADING LABORATORY · RESEARCH WORKSPACE" title="INFINITE SEQUENCE — THE 369 MODEL">
      Define your own model, record observations and preserve its evolution.
    </PageTitle>
    <div className="lab-banner"><FlaskConical size={23}/><span>Private research ledger</span><span className="lab-number">3 · 6 · 9</span></div>
    <div className="filter-row lab-tabs">{tabs.map(t => <button key={t} className={tab === t ? 'active-filter' : ''} onClick={() => { setTab(t); setMessage(''); setCategory(''); }}>{t}</button>)}</div>
    {message && <p className="source-note" role="status">{message}</p>}
    <div className="section-enter" key={tab}>
    {tab === 'Foundation' && <><SectionHeading eyebrow="MODEL DEFINITION" title="The 369 foundation"/>
      <DocumentForm record={record('foundation')} onSave={data => saveDocument('foundation', data)} fields={[
        ['philosophy','Model philosophy'], ['meaning','What 369 means in your strategy'], ['observations','Personal observations and research'],
      ]}/></>}
    {tab === 'Model rules' && <><SectionHeading eyebrow="RULEBOOK" title="Model rules"/>
      <DocumentForm record={record('rules')} onSave={data => saveDocument('rules', data)} fields={ruleFields}/></>}
    {kind && <>
      <SectionHeading eyebrow="RESEARCH RECORDS" title={tab} action={<Action onClick={() => setEditor({ kind })}><Plus size={15}/> New record</Action>}/>
      {kind === 'sequence' && <div className="toolbar"><label>Category <select value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label></div>}
      {!list.length && <Empty>No records yet. Add your own {tab.toLowerCase()} when ready.</Empty>}
      <div className="entry-list">{list.filter(r => !category || r.data.category === category).map(r => <article className="entry-card" key={r.id}>
        <div className="tracker-top"><span className="eyebrow">{r.data.date} {r.data.category && '· ' + r.data.category}</span>
          <button className="small-icon" aria-label={'Edit ' + r.data.title} onClick={() => setEditor({ kind, item: r })}><Pencil size={15}/></button></div>
        <h3>{r.data.title}</h3>
        {kind === 'sequence' && <ResearchPreview text={r.data.body}/>}
        {kind === 'observation' && <>{[['setup','Setup'],['expected','Expected'],['actual','Actual'],['lessons','Lessons']].map(([k,label]) =>
          r.data[k] && <p key={k}><strong>{label}: </strong>{r.data[k]}</p>)}
          {r.data.picture && <img className="entry-image" src={r.data.picture} alt="Backtest screenshot"/>}</>}
        {kind === 'daily' && <>{[['observations','Observations'],['discoveries','Discoveries'],['mistakes','Mistakes'],['lessons','Lessons']].map(([k,label]) =>
          r.data[k] && <p key={k}><strong>{label}: </strong>{r.data[k]}</p>)}
          {r.data.tradeId && <button className="text-link" onClick={() => {
            go('Trading zone', 'journal');
            if (trades.some(t => t.id === r.data.tradeId)) open('trade', r.data.tradeId);
          }}>Linked trade: {trades.find(t => t.id === r.data.tradeId)?.title || 'Unavailable'}</button>}</>}
        {kind === 'version' && <p>{r.data.reason}</p>}
      </article>)}</div>
    </>}
    {tab === 'Versions' && <section className="content-section"><SectionHeading eyebrow="CHANGE HISTORY" title="Compare versions" action={<GitCompareArrows size={20}/>}/>
      <p className="source-note">Snapshots preserve the foundation, rules and sequences at the time of saving.</p>
      <div className="compare-grid">{[[left,setLeft,'Version A'],[right,setRight,'Version B']].map(([value,set,label]) =>
        <label className="panel" key={label}>{label}<select value={value} onChange={e => set(e.target.value)}>
          <option value="current">Current working model</option>{versions.map(v => <option key={v.id} value={v.id}>{v.data.date} · {v.data.title}</option>)}</select>
          <pre>{snapshotText(snapshot(value))}</pre></label>)}</div>
      <p className="source-note">{snapshotText(snapshot(left)) === snapshotText(snapshot(right)) ? 'These snapshots have the same content.' : 'The selected snapshots differ.'}</p>
    </section>}
    </div>
    <section className="lab-backup"><div><strong>Research portability</strong><p>Export a local backup to transfer records. Imports add new IDs and keep existing records.</p></div>
      <div className="toolbar"><Action onClick={() => downloadBackup(records)}><Download size={15}/> Export</Action>
        <label className="outline-button import-label"><Upload size={15}/> Import<input type="file" accept=".json,application/json" onChange={importFile}/></label></div>
    </section>
    {pendingImport && <div className="panel"><p>{pendingImport.length} new records ready to import.</p>
      <div className="toolbar"><Action onClick={() => setPendingImport(null)}>Cancel</Action>
        <Action primary onClick={async () => { if (await commit({ put: pendingImport })) setPendingImport(null); }}>Import records</Action></div></div>}
    {editor && <ResearchRecordEditor kind={editor.kind} item={editor.item?.data ? editor.item : null} trades={trades}
      onClose={() => setEditor(null)} onSave={saveEntry}
      onDelete={editor.item && editor.kind !== 'version' ? async () => {
        if (await commit({ remove: [editor.item.id] })) setEditor(null);
      } : null}/>}
  </div>;
}
