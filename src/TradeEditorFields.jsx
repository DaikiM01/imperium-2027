import React, { useState } from 'react';
import { Field, PictureField, TextField } from './Editor.jsx';
import { dayKey } from './data.js';

const hasValue = value => value !== undefined && value !== null && value !== '';
function TradeSection({ title, children, expanded = false, optional = true }) {
  const [open, setOpen] = useState(expanded);
  return optional
    ? <details className="trade-form-section" open={open} onToggle={event => {
      const next = event.currentTarget.open;
      if (next !== open) setOpen(next);
    }}>
      <summary>{title}</summary>
      <div className="trade-form-grid">{children}</div>
    </details>
    : <section className="trade-form-section trade-form-section-core">
      <h3>{title}</h3>
      <div className="trade-form-grid">{children}</div>
    </section>;
}

export function TradeEditorFields({ item = {}, model = {}, research = [], pictureProps }) {
  const academy = research.find(record => record.kind === 'academy')?.data || {};
  const strategies = model.tradingPerformance?.strategyProfiles || [];
  const checklist = item.checklist || {};
  const selectedStrategy = item.strategy || '';

  return <div className="trade-editor-sections">
    <TradeSection title="Execution and financial information" optional={false}>
      <Field label="Entry date" name="entryDate" type="date" value={item.entryDate || item.date || dayKey()} required/>
      <Field label="Trade / session" name="title" value={item.title} required maxLength={100}/>
      <Field label="Trading account label (optional)" name="account" value={item.account} maxLength={80} list="trading-account-labels"/>
      <label>Instrument<input name="instrument" defaultValue={item.instrument || ''} placeholder="NQ, ES…" list="trading-instrument-labels"/></label>
      <datalist id="trading-account-labels">{(model.tradingPlanner?.accounts || []).map(account => <option key={account} value={account}/>)}</datalist>
      <datalist id="trading-instrument-labels">{['NQ', 'ES', 'YM', 'RTY'].map(asset => <option key={asset} value={asset}/>)}</datalist>
      <label>Direction<select name="direction" defaultValue={item.direction || ''}><option value="">Not entered</option><option value="long">Long</option><option value="short">Short</option></select></label>
      <Field label="Entry time" name="entryTime" type="time" value={item.entryTime}/>
      <Field label="Exit date" name="exitDate" type="date" value={item.exitDate}/>
      <Field label="Exit time" name="exitTime" type="time" value={item.exitTime}/>
      <Field label="Net realized P/L (USD; closed trade only)" name="netPnl" type="number" step="0.01" value={item.netPnl ?? item.pnl}/>
    </TradeSection>

    <TradeSection title="Strategy and market context" expanded={['entryPrice', 'exitPrice', 'quantity', 'plannedStop', 'plannedTarget', 'plannedRisk', 'grossPnl', 'fees', 'realizedR', 'strategy', 'strategyRuleVersion', 'session', 'setup'].some(key => hasValue(item[key]))}>
      <Field label="Entry price" name="entryPrice" type="number" step="any" value={item.entryPrice}/>
      <Field label="Exit price" name="exitPrice" type="number" step="any" value={item.exitPrice}/>
      <Field label="Quantity / contracts" name="quantity" type="number" min="0" step="any" value={item.quantity}/>
      <Field label="Planned stop" name="plannedStop" type="number" step="any" value={item.plannedStop}/>
      <Field label="Planned target" name="plannedTarget" type="number" step="any" value={item.plannedTarget}/>
      <Field label="Planned risk (USD)" name="plannedRisk" type="number" min="0" step="any" value={item.plannedRisk}/>
      <Field label="Gross P/L (USD)" name="grossPnl" type="number" step="any" value={item.grossPnl}/>
      <Field label="Trading fees (USD)" name="fees" type="number" min="0" step="any" value={item.fees}/>
      <Field label="Realized R-multiple (optional; auto-calculates from net P/L and planned risk when blank)" name="realizedR" type="number" step="any" value={item.realizedR}/>
      <label>Strategy<input name="strategy" defaultValue={selectedStrategy} list="trading-strategy-labels"/></label>
      <datalist id="trading-strategy-labels">{[...strategies, ...(academy.strategies || [])].map(strategy => <option key={strategy.name || strategy} value={strategy.name || strategy}/>)}</datalist>
      <label>Strategy / rule version captured<select name="strategyRuleVersion" defaultValue={item.strategyRuleVersion || ''}><option value="">Not recorded</option>{(academy.strategies || []).filter(strategy => !selectedStrategy || strategy.name === selectedStrategy).map(strategy => <option key={strategy.id || strategy.name} value={`${strategy.id || strategy.name}@${strategy.version || 1}`}>{strategy.name} · v{strategy.version || 1}</option>)}</select></label>
      <label>Session<select name="session" defaultValue={item.session || ''}><option value="">Not entered</option>{['Asia', 'London', 'NY AM', 'NY PM'].map(session => <option key={session}>{session}</option>)}</select></label>
      <Field label="Setup" name="setup" value={item.setup}/>
    </TradeSection>

    <TradeSection title="Tags and classifications" expanded={hasValue(item.tags) || hasValue(item.emotion) || hasValue(item.mistakes)}>
      <label>Tags (comma-separated)<input name="tags" defaultValue={Array.isArray(item.tags) ? item.tags.join(', ') : item.tags || ''} list="trading-custom-tags"/></label>
      <datalist id="trading-custom-tags">{(model.tradingPerformance?.customTags || []).map(tag => <option key={tag} value={tag}/>)}</datalist>
      <label>Emotional state<select name="emotion" defaultValue={item.emotion || ''}>{['', 'Calm', 'Focused', 'Anxious', 'Frustrated', 'Excited', 'Fearful', 'Other'].map(value => <option key={value} value={value}>{value || 'Select state'}</option>)}</select></label>
      <TextField label="Mistakes" name="mistakes" value={item.mistakes}/>
    </TradeSection>

    <TradeSection title="Execution checklist and rule compliance" expanded={hasValue(item.ruleStatus) || hasValue(item.qualifiedSetup) || Object.values(checklist).some(hasValue)}>
      <label>Setup qualified by your checklist?<select name="qualifiedSetup" defaultValue={item.qualifiedSetup ? 'on' : 'off'}><option value="off">Not marked fully qualified</option><option value="on">Fully qualified</option></select></label>
      <label>Daily rule status<select name="ruleStatus" defaultValue={item.ruleStatus || 'unknown'}><option value="unknown">Not evaluated</option><option value="respected">Respected</option><option value="broken">Broken</option></select></label>
      {[['sweep', 'Liquidity sweep'], ['stacking', 'Timeframe stacking'], ['ssmt', 'SSMT'], ['trueOpens', 'True Opens'], ['bias', 'Directional bias'], ['dol', 'Draw on Liquidity']].map(([key, label]) => <label key={key}>{label}<select name={`checklist_${key}`} defaultValue={checklist[key] || 'unknown'}><option value="unknown">Not evaluated</option><option value="followed">Followed</option><option value="skipped">Skipped</option></select></label>)}
    </TradeSection>

    <TradeSection title="Infinite Sequence and 369 observations" expanded={hasValue(item.pattern369) || hasValue(item.linked369ObservationId)}>
      <Field label="369 sequence (optional)" name="pattern369" value={item.pattern369}/>
      <label>Linked 369 research observation<select name="linked369ObservationId" defaultValue={item.linked369ObservationId || ''}><option value="">None</option>{research.filter(record => record.kind === '369-case').map(record => <option key={record.id} value={record.id}>{record.data.title}</option>)}</select></label>
    </TradeSection>

    <TradeSection title="Academy and research references" expanded={['linkedAcademyChapterId', 'linkedAcademyRuleId', 'linkedAcademyResearchId'].some(key => hasValue(item[key]))}>
      <label>Linked Academy concept<select name="linkedAcademyChapterId" defaultValue={item.linkedAcademyChapterId || ''}><option value="">No linked concept</option>{(academy.books || []).flatMap(book => (book.chapters || []).filter(chapter => !chapter.archived).map(chapter => <option key={chapter.id} value={chapter.id}>{book.title} · {chapter.title}</option>))}</select></label>
      <label>Linked Academy rule<select name="linkedAcademyRuleId" defaultValue={item.linkedAcademyRuleId || ''}><option value="">No linked rule</option>{(academy.rules || []).map(rule => <option key={rule.id} value={rule.id}>{rule.name} · v{rule.version || 1}</option>)}</select></label>
      <label>Linked Academy research<select name="linkedAcademyResearchId" defaultValue={item.linkedAcademyResearchId || ''}><option value="">No linked research</option>{(academy.researchEntries || []).map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
    </TradeSection>

    <TradeSection title="Trade notes, mistakes and lessons" expanded={['beforeNotes', 'afterNotes', 'text', 'lessons'].some(key => hasValue(item[key]))}>
      <TextField label="Before-trade notes" name="beforeNotes" value={item.beforeNotes}/>
      <TextField label="After-trade notes" name="afterNotes" value={item.afterNotes}/>
      <TextField label="Trade notes" name="text" value={item.text}/>
      <TextField label="Trade review and lessons" name="lessons" value={item.lessons}/>
    </TradeSection>

    <TradeSection title="Attachments and screenshots" expanded={hasValue(pictureProps?.picture)}>
      <PictureField {...pictureProps}/>
    </TradeSection>
    <p className="form-note trade-disclaimer">Realized results are recorded separately from savings. Future returns are uncertain.</p>
  </div>;
}

export default TradeEditorFields;
