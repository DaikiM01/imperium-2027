import React, { useMemo, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Plus, Pencil, Download, Upload, FlaskConical, GitCompareArrows } from 'lucide-react';
import { Action, Empty, SectionHeading } from './Views';
import { Editor, Field, TextField, PictureField, newId } from './Editor';
import { dayKey } from './data';
import { changeResearch, researchBackup, parseResearchBackup, makeSnapshot, snapshotText } from './researchStore';
import SequenceEmblem from './SequenceEmblem';
import SequenceAcademy from './SequenceAcademy';
import { AcademyErrorBoundary } from './AcademyErrorBoundary.jsx';
import { summarize369Cases } from './369Research';

const tabs = ['Foundation', 'Academy', 'Infinite sequence', 'Model rules', '369 Research', 'Backtests', 'Versions', 'Daily notes'];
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
  const source = typeof text === 'string' ? text : text == null ? '' : JSON.stringify(text);
  const blocks = source.split(/(\$\$[\s\S]*?\$\$)/g);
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
  const label = { sequence: 'Sequence entry', observation: 'Backtest observation', '369-case': '369 research case', daily: 'Daily trading note', version: 'Model version' }[kind];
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
      {kind === '369-case' && <>
        <Field label="Session" name="session" value={data.session} placeholder="Asia, London, NY AM…"/>
        <Field label="Timeframe" name="timeframe" value={data.timeframe} placeholder="Micro, 90-minute, Daily…"/>
        <Field label="Parent quarter / cycle" name="parentQuarter" value={data.parentQuarter} placeholder="90-minute Q2, Daily Q3…"/>
        <Field label="369 sequence" name="sequence" value={data.sequence} placeholder="Example: Micro Q3 → 90-minute"/>
        <label>Predicted extreme<select name="predictedExtreme" defaultValue={data.predictedExtreme || ''}><option value="">Choose…</option><option value="high">High</option><option value="low">Low</option></select></label>
        <label>Actual extreme<select name="actualExtreme" defaultValue={data.actualExtreme || ''}><option value="">Incomplete / not yet observed</option><option value="high">High</option><option value="low">Low</option><option value="neither">Neither / prediction not met</option></select></label>
        <label>Asset involved<select name="asset" defaultValue={data.asset || ''}><option value="">Choose…</option>{['NQ','ES','YM','RTY'].map(a => <option key={a}>{a}</option>)}</select></label>
        <label>Overarching-quarter liquidity sweep<select name="sweep" defaultValue={data.sweep || 'unknown'}><option value="unknown">Not established / incomplete</option><option value="yes">Confirmed</option><option value="no">Not confirmed</option></select></label>
        <label>SSMT timeframe alignment<select name="ssmtAlignment" defaultValue={data.ssmtAlignment || 'unknown'}><option value="unknown">Not established / incomplete</option><option value="yes">Aligned</option><option value="no">Not aligned</option></select></label>
        <Field label="SSMT timeframe combination" name="ssmtTimeframeCombination" value={data.ssmtTimeframeCombination} placeholder="Enter the observed timeframe combination"/>
        <label>True Open alignment<select name="trueOpenAlignment" defaultValue={data.trueOpenAlignment || 'unknown'}><option value="unknown">Not established / incomplete</option><option value="yes">Aligned</option><option value="split">Split (may qualify with other conditions)</option><option value="no">Opposed</option></select></label>
        <label>Directional bias<select name="bias" defaultValue={data.bias || 'unknown'}><option value="unknown">Not established / incomplete</option><option value="bullish">Bullish</option><option value="bearish">Bearish</option><option value="split">Split</option></select></label>
        <TextField label="Draw on Liquidity and alignment" name="dol" value={data.dol}/>
        <label>Trade outcome<select name="tradeOutcome" defaultValue={data.tradeOutcome || 'open'}><option value="open">No closed trade / not applicable</option><option value="win">Win</option><option value="loss">Loss</option><option value="breakeven">Breakeven</option></select></label>
        <Field label="Realized P/L (USD; optional, closed trades only)" name="realizedPnl" type="number" step="any" value={data.realizedPnl}/>
        <Field label="Realized R-multiple (optional)" name="realizedR" type="number" step="any" value={data.realizedR}/>
        <TextField label="Notes and lessons" name="lessons" value={data.lessons}/>
        <label>Related Trading Journal entry<select name="relatedTradeId" defaultValue={data.relatedTradeId || ''}><option value="">No linked trade</option>{trades.map(trade=><option key={trade.id} value={trade.id}>{trade.date} · {trade.title||trade.instrument||'Trade'}</option>)}</select></label>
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
export function ResearchLab({ records = [], setRecords, trades = [], go, open, initialTab = 'Foundation', initialChapterId = '' }) {
  const [tab, setTab] = useState(initialTab);
  const [editor, setEditor] = useState(null);
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('');
  const [left, setLeft] = useState('current');
  const [right, setRight] = useState('current');
  const [pendingImport, setPendingImport] = useState(null);
  const record = kind => records.find(r => r.kind === kind)?.data;
  const versions = records.filter(r => r?.kind === 'version').sort((a,b) => String(b.data?.date || '').localeCompare(String(a.data?.date || '')));
  const snapshot = id => id === 'current' ? makeSnapshot(records) : records.find(r => r.id === id)?.data?.snapshot || {};
  async function commit(change) {
    try {
      const result = await changeResearch(change);
      setRecords(prev => {
        const map = new Map(prev.map(r => [r.id, r]));
        (change.remove || []).forEach(id => map.delete(id));
        (change.put || []).forEach(r => map.set(r.id, r));
        return [...map.values()];
      });
      setMessage(result?.status === 'pending'
        ? 'Saved on this device — waiting for cloud synchronization.'
        : result?.status === 'conflict'
          ? 'Research conflict detected. Both copies are preserved; review Settings → Device and cloud changes.'
          : 'Research saved and confirmed in your account.');
      return true;
    } catch (err) { setMessage(`Research sync failed: ${err?.message || 'Check your account connection and try again.'}`); return false; }
  }
  async function saveDocument(kind, data) {
    await commit({ put: [{ id: kind, kind, data }] });
  }
  async function saveEntry(data, picture) {
    const { kind, item } = editor;
    const id = item?.id || newId();
    const content = { ...data, ...(['observation','369-case'].includes(kind) ? { picture } : {}) };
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
  const kind = { 'Infinite sequence': 'sequence', '369 Research': '369-case', Backtests: 'observation', Versions: 'version', 'Daily notes': 'daily' }[tab];
  const list = records.filter(r => r.kind === kind).sort((a,b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const categories = [...new Set(records.filter(r => r.kind === 'sequence').map(r => r.data.category).filter(Boolean))];
  const cases = records.filter(r => r.kind === '369-case').map(r => r.data);
  const stats = useMemo(() => summarize369Cases(cases), [records]);
  const accuracyRows = [['Asset',stats.byAsset],['Sequence',stats.bySequence],['Timeframe',stats.byTimeframe],['Session',stats.bySession]]
    .flatMap(([label,values]) => values.map(value => ({label,...value})));
  return <div className="research-lab">
    <SequenceEmblem/>
    <p className="research-lab-intro">A private workspace to define the model, preserve methodology, and measure observations without assuming a result.</p>
    <div className="lab-banner"><FlaskConical size={23}/><span>Private research ledger</span><span className="lab-number">3 · 6 · 9</span></div>
    <div className="filter-row lab-tabs">{tabs.map(t => <button key={t} className={tab === t ? 'active-filter' : ''} onClick={() => { setTab(t); setMessage(''); setCategory(''); }}>{t}</button>)}</div>
    {message && <p className="source-note" role="status">{message}</p>}
    <div className="section-enter" key={tab}>
    {tab === 'Academy' && <><SectionHeading eyebrow="INFINITE SEQUENCE ACADEMY" title="Study the model"/>
      <AcademyErrorBoundary label="The Infinite Sequence Academy"><SequenceAcademy data={record('academy') || {}} initialChapterId={initialChapterId} onSave={data => saveDocument('academy', data)}/></AcademyErrorBoundary></>}
    {tab === 'Foundation' && <><SectionHeading eyebrow="MODEL DEFINITION" title="The 369 foundation"/>
      <DocumentForm record={record('foundation')} onSave={data => saveDocument('foundation', data)} fields={[
        ['philosophy','Model philosophy'], ['meaning','What 369 means in your strategy'], ['observations','Personal observations and research'],
      ]}/></>}
    {tab === 'Model rules' && <><SectionHeading eyebrow="RULEBOOK" title="Model rules"/>
      <DocumentForm record={record('rules')} onSave={data => saveDocument('rules', data)} fields={ruleFields}/></>}
    {tab === '369 Research' && <><SectionHeading eyebrow="OBSERVATION · NOT A PERFORMANCE PROMISE" title="369 research lab" action={<Action onClick={() => setEditor({ kind: '369-case' })}><Plus size={15}/> Log observation</Action>}/>
      <div className="research-stat-grid">
        <article className="panel"><small>EXTREME PREDICTION ACCURACY</small><strong>{stats.extremeAccuracy == null ? '—' : `${(stats.extremeAccuracy * 100).toFixed(1)}%`}</strong><span>{stats.matched} matched / {stats.resolved} resolved</span></article>
        <article className="panel"><small>OBSERVATION SAMPLE</small><strong>{stats.total}</strong><span>{stats.incomplete} incomplete extreme observations</span></article>
        <article className="panel"><small>TRADE WIN RATE</small><strong>{stats.tradeWinRate == null ? '—' : `${(stats.tradeWinRate * 100).toFixed(1)}%`}</strong><span>{stats.tradeWins} wins / {stats.closedTrades} closed win-loss trades</span></article>
        <article className="panel"><small>AVERAGE REALIZED R</small><strong>{stats.averageRealizedR == null ? '—' : `${stats.averageRealizedR.toFixed(2)}R`}</strong><span>{stats.rSample} recorded R-multiples</span></article>
      </div>
      <p className="source-note">Extreme accuracy uses only records with an observed high or low. Trade win rate is separate and uses only closed wins and losses; breakeven and open records are excluded. No historical result is supplied or invented.</p>
      {!!accuracyRows.length && <div className="research-breakdowns panel"><h3>Accuracy by dimension</h3><div className="table-wrap"><table><thead><tr><th>Dimension</th><th>Value</th><th>Matched / resolved</th><th>Accuracy</th></tr></thead><tbody>{accuracyRows.map((row,i) => <tr key={`${row.label}-${row.name}-${i}`}><td>{row.label}</td><td>{row.name}</td><td>{row.matched} / {row.resolved}</td><td>{(row.accuracy * 100).toFixed(1)}%</td></tr>)}</tbody></table></div></div>}
      {!cases.length && <Empty>No observations yet. Record historical cases to build a measured sample.</Empty>}
      <div className="entry-list">{list.map(r => <article className="entry-card" key={r.id}><div className="tracker-top"><span className="eyebrow">{r.data.date} · {r.data.session || 'Session unspecified'} · {r.data.asset || 'Asset unspecified'}</span><button className="small-icon" aria-label={'Edit ' + r.data.title} onClick={() => setEditor({kind, item:r})}><Pencil size={15}/></button></div>
        <h3>{r.data.title}</h3><p><strong>Sequence:</strong> {r.data.sequence || 'Not recorded'} · <strong>Frame:</strong> {r.data.timeframe || 'Not recorded'} · <strong>Parent:</strong> {r.data.parentQuarter || 'Not recorded'}</p>
        <p><strong>Predicted / actual:</strong> {r.data.predictedExtreme || '—'} / {r.data.actualExtreme || 'Incomplete'} · <strong>Extreme result:</strong> {!['high','low'].includes(r.data.predictedExtreme) || !r.data.actualExtreme ? 'Incomplete' : (r.data.actualExtreme === r.data.predictedExtreme ? 'Matched' : 'Not matched')}</p>
        <p><strong>Sweep:</strong> {r.data.sweep || 'Incomplete'} · <strong>SSMT:</strong> {r.data.ssmtAlignment || 'Incomplete'} · <strong>True Opens:</strong> {r.data.trueOpenAlignment || 'Incomplete'} · <strong>Bias:</strong> {r.data.bias || 'Incomplete'}</p>
        <p><strong>Trade:</strong> {r.data.tradeOutcome || 'Open'} · <strong>Realized R:</strong> {r.data.realizedR === '' || r.data.realizedR == null ? '—' : `${r.data.realizedR}R`}</p>
        {r.data.dol && <p><strong>Draw on Liquidity:</strong> {r.data.dol}</p>}{r.data.lessons && <p><strong>Lessons:</strong> {r.data.lessons}</p>}{r.data.picture && <img className="entry-image" src={r.data.picture} alt="369 research screenshot"/>}
      </article>)}</div>
    </>}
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
