import React, { useRef, useState } from 'react';
import {
  ArrowUpRight, Plus, Pencil, Check, Flame, Coins, Landmark, Heart, Activity,
  Brain, BookOpen, Wallet, ChartNoAxesCombined, CalendarDays, Trophy, Image,
  ScrollText, Compass, Quote, Library, FlaskConical, Users, AudioLines, CalendarClock,
  ChevronUp, ChevronDown, Trash2, Dumbbell, Moon, Target, Star, Shield,
} from 'lucide-react';
import { quotes, dayKey, streak, goalProgress, formatMoney, periodKey } from './data';
import { ImperialArt, Laurel, MedicalMark, Ouroboros } from './ImperialArt';
import { RealizedChart } from './RealizedChart';
import HabitManager from './HabitManager';
import { buildPersonalCodeEntry, createDefaultPersonalCode, deletePersonalCode, movePersonalCode, normalizePersonalCode, upsertPersonalCode } from './philosophyModel.js';
import { createDefaultFeaturedReward, normalizeFeaturedReward } from './visionBoardModel.js';
import { formatObjectiveValue, resolveFinancialTracker } from './objectiveModel.js';

export const pillarIcons = {
  finance: Coins, wealth: Landmark, family: Heart, medical: MedicalMark, physical: Activity, mental: Brain,
  coins: Coins, vault: Landmark, heart: Heart, activity: Activity, mind: Brain,
  target: Target, book: BookOpen, star: Star, shield: Shield,
};
export const pillarIconFor = pillar => pillarIcons[pillar?.icon] || pillarIcons[pillar?.id] || Laurel;
export const navGroups = [
  ['Overview', Compass], ['Goal pillars', Laurel], ['Habits', Activity],
  ['The Forge', Dumbbell], ['Trading zone', ChartNoAxesCombined], ['Personal journal', BookOpen], ['Nocturne', Moon],
  ['Reviews', CalendarDays], ['Vision board', Image], ['Achievements', Trophy], ['Philosophy', ScrollText],
  ['The Library', Library], ['The Archetypes', Users], ['The Mind of Tesla', FlaskConical], ['Atmosphere', AudioLines], ['Imperial day', CalendarClock],
];
export function SectionHeading({ eyebrow, title, action }) {
  return <div className="section-heading"><div><div className="eyebrow">{eyebrow}</div><h2>{title}</h2></div>{action}</div>;
}
export function Action({ children, onClick, primary = false }) {
  return <button className={primary ? 'gold-button' : 'outline-button'} onClick={onClick}>{children}</button>;
}
export function PageTitle({ kicker, title, children }) {
  return <div className="page-heading"><div className="eyebrow">{kicker}</div><h1>{title}</h1>{children && <p>{children}</p>}</div>;
}
export function Empty({ children }) {
  return <div className="empty-state">{children}</div>;
}
function GoalValue({ goal }) {
  if (goal.current === null) return <span className="unrecorded">No progress entered</span>;
  return <span>{formatObjectiveValue(goal.current, goal.unit)}</span>;
}
export function Dashboard({ model, go, open }) {
  const today = dayKey();
  const checked = model.history[today] || [];
  const quoteIndex = Math.floor(new Date(today + 'T12:00:00').getTime() / 86400000) % quotes.length;
  const quote = quotes[quoteIndex];
  const recorded = Object.values(model.goals).filter(g => g.current !== null).length;
  const realized = model.trades.filter(t => t.pnl !== null && t.pnl !== '').reduce((sum, t) => sum + Number(t.pnl), 0);
  const financialTrackers = (model.financialTrackers || []).slice(0, 3);
  return <>
    <section className="imperial-hero">
      <div className="hero-content"><div className="eyebrow crimson-label"><span className="red-rule"/> THE IMPERIUM · 2027</div>
        <h1>Build your empire.<br/><em>Master yourself.</em></h1>
        <p>Six pillars. One direction. Make today count.</p>
        <button className="hero-link" onClick={() => go('Goal pillars')}>Explore your pillars <ArrowUpRight size={16}/></button>
      </div>
      <div className="hero-illustration"><ImperialArt/></div>
    </section>
    <div className="dashboard-stats">
      {financialTrackers.map(tracker => { const value = resolveFinancialTracker(model, tracker); return <button key={tracker.id} onClick={() => open('financial', tracker.id)}><Wallet size={19}/><span><small>{tracker.title.toUpperCase()}</small><strong>{formatObjectiveValue(value.current, value.unit)}</strong></span></button>; })}
      <button onClick={() => go('Trading zone', 'journal')}><ChartNoAxesCombined size={19}/><span><small>REALIZED TRADING P/L</small><strong>{model.trades.some(t => t.pnl !== null && t.pnl !== '') ? formatMoney(realized) : 'Not entered'}</strong></span></button>
    </div>
    <section className="content-section">
      <SectionHeading eyebrow="PERSONAL PILLARS" title="Your foundation" action={<Action onClick={() => go('Goal pillars')}>View goals <ArrowUpRight size={14}/></Action>}/>
      <div className="pillar-grid">{(model.pillars || []).map((pillar, i) => {
        const Icon = pillarIconFor(pillar);
        const ids = pillar.goalIds || [];
        const count = ids.filter(id => model.goals[id]?.current !== null && model.goals[id]?.current !== undefined).length;
        return <button className="pillar-card" key={pillar.id} onClick={() => go('Goal pillars', pillar.id)}>
          <div className="pillar-top"><span className="pillar-icon"><Icon size={28}/></span><span className="roman">{['I','II','III','IV','V','VI'][i]}</span></div>
          <h3>{pillar.name}</h3><p>{pillar.description || pillar.motto}</p><div className="pillar-meta">{count} of {ids.length} tracked <ArrowUpRight size={13}/></div>
        </button>;
      })}</div>
    </section>
    <div className="dashboard-lower">
      <section className="panel"><SectionHeading eyebrow="DAILY PRACTICE" title="Today's habits" action={<Action onClick={() => go('Habits')}>All habits</Action>}/>
        <div className="habit-list">{model.habits.slice(0, 4).map(h => <HabitRow key={h.id} habit={h} checked={checked.includes(h.id)} onToggle={() => open('toggle', h.id)}/>)}</div>
        <div className="subtle-line"><Flame size={15}/> {streak(model.history)} day activity streak</div>
      </section>
      <section className="panel philosophy-panel"><div className="eyebrow"><Quote size={14}/> PHILOSOPHY OF THE DAY</div>
        <blockquote>{quote[0]}</blockquote><p>{quote[1]}</p>
        <button className="text-link" onClick={() => go('Philosophy')}>Explore philosophy <ArrowUpRight size={15}/></button>
      </section>
    </div>
    <div className="page-foot">{recorded} goal trackers updated · IMPERIUM / 2027</div>
  </>;
}
export function GoalsView({ model, open, selected, setSelected }) {
  const pillars = Array.isArray(model.pillars) ? model.pillars : [];
  const goals = model.goals || {};
  const visible = selected ? pillars.filter(p => p.id === selected) : pillars;
  const assigned = new Set(pillars.flatMap(p => p.goalIds || []));
  const unassignedOrder = [...(model.unassignedGoalIds || []), ...Object.keys(goals)];
  const unassignedIds = [...new Set(unassignedOrder)].filter(id => goals[id] && !assigned.has(id));
  const goalCard = (id, pillar, index, total) => {
    const goal = goals[id];
    if (!goal) return null;
    const progress = goalProgress(goal);
    return <article className="tracker-card" key={id}>
      <div className="tracker-top"><h3>{goal.title}</h3><div className="objective-card-actions">
        <button type="button" className="small-icon" aria-label={`Move ${goal.title} up`} disabled={index === 0} onClick={() => open('move-goal', { id, pillarId: pillar?.id || '', direction: -1 })}><ChevronUp size={15}/></button>
        <button type="button" className="small-icon" aria-label={`Move ${goal.title} down`} disabled={index >= total - 1} onClick={() => open('move-goal', { id, pillarId: pillar?.id || '', direction: 1 })}><ChevronDown size={15}/></button>
        <button type="button" className="small-icon" aria-label={'Edit ' + goal.title} onClick={() => open('goal', id)}><Pencil size={15}/></button>
      </div></div>
      {goal.description && <p>{goal.description}</p>}<div className="tracker-value"><GoalValue goal={goal}/><span>{progress === null ? '—' : progress + '%'}</span></div>
      <div className="progress-track"><i style={{ width: (progress || 0) + '%' }}/></div>
      <div className="tracker-foot">Target: {goal.target === null ? 'Not set' : formatObjectiveValue(goal.target, goal.unit)} · {goal.deadline || 'No deadline'}</div>
      <Action onClick={() => open('goal', id)}>Edit tracker</Action>
    </article>;
  };
  return <><PageTitle kicker="PERSONAL OBJECTIVES" title="Goal trackers">Set targets, record progress and choose deadlines. Empty fields stay unrecorded.</PageTitle>
    <div className="toolbar objective-toolbar"><Action primary onClick={() => open('goal', null, selected || '')}><Plus size={16}/> Add goal</Action><Action onClick={() => open('pillar')}><Plus size={16}/> Add pillar</Action></div>
    <div className="filter-row objective-filter-row"><button className={!selected ? 'active-filter' : ''} onClick={() => setSelected('')}>All pillars</button>
      {pillars.map(p => <button key={p.id} className={selected === p.id ? 'active-filter' : ''} onClick={() => setSelected(p.id)}>{p.short || p.name}</button>)}</div>
    {visible.map(p => {
      const Icon = pillarIconFor(p);
      const ids = p.goalIds || [];
      const actions = <div className="pillar-edit-actions">
        <button type="button" className="small-icon" aria-label={`Move ${p.name} up`} disabled={pillars.indexOf(p) === 0} onClick={() => open('move-pillar', { id: p.id, direction: -1 })}><ChevronUp size={15}/></button>
        <button type="button" className="small-icon" aria-label={`Move ${p.name} down`} disabled={pillars.indexOf(p) >= pillars.length - 1} onClick={() => open('move-pillar', { id: p.id, direction: 1 })}><ChevronDown size={15}/></button>
        <button type="button" className="small-icon" aria-label={`Edit ${p.name}`} onClick={() => open('pillar', p.id)}><Pencil size={15}/></button>
        <button type="button" className="small-icon danger" aria-label={`Remove ${p.name}`} onClick={() => open('pillar-remove', p.id)}><Trash2 size={15}/></button>
      </div>;
      return <section className="content-section" key={p.id}><SectionHeading eyebrow={p.motto || 'PERSONAL PILLAR'} title={<><Icon size={23}/> {p.name}</>} action={actions}/>
        {p.description && <p className="pillar-description">{p.description}</p>}
        <div className="tracker-grid">{ids.map((id, index) => goalCard(id, p, index, ids.length))}</div>
        {!ids.length && <Empty>No goals in this pillar yet. Add a goal or edit an existing tracker to assign it here.</Empty>}
      </section>;
    })}
    {!selected && unassignedIds.length > 0 && <section className="content-section"><SectionHeading eyebrow="NO PILLAR ASSIGNED" title="Unassigned goals"/>
      <div className="tracker-grid">{unassignedIds.map((id, index) => goalCard(id, null, index, unassignedIds.length))}</div></section>}
    {!pillars.length && <Empty>No personal pillars yet. Create a pillar, or add goals and leave them unassigned.</Empty>}
    {!Object.keys(goals).length && <Empty>No goal trackers yet. Add a goal to begin your personal objectives.</Empty>}
  </>;
}
export function HabitRow({ habit, checked, onToggle, count }) {
  return <button className={'habit ' + (checked ? 'is-done' : '')} aria-pressed={checked} onClick={onToggle}>
    <span className="check-box">{checked && <Check size={14}/>}</span><span className="habit-text"><strong>{habit.label}</strong>{count !== undefined && <small>{count} day streak</small>}</span>
  </button>;
}
export function HabitsView({ model, updateModel }) {
  return <HabitManager model={model} updateModel={updateModel}/>;
}

export function JournalView({ model, open, updateModel, trading = false }) {
  const list = trading ? model.trades : model.journal;
  return <>{trading ? <div className="trade-record-heading"><div><div className="eyebrow">TRADING RECORD</div><h2>Trading journal</h2>
    <p>Record closed trade results and lessons. Profit and loss are separate from savings and future targets.</p></div>
    <Action primary onClick={() => open('trade')}><Plus size={16}/> New trade</Action></div> :
    <><PageTitle kicker="PERSONAL REFLECTION" title="Personal journal">Keep thoughts, lessons and observations in your local journal.</PageTitle>
    <div className="toolbar"><Action primary onClick={() => open('journal')}><Plus size={16}/> New entry</Action></div></>}
    {trading && <RealizedChart trades={model.trades}/>}
    {!list.length && <Empty>No entries yet. Add your first {trading ? 'trade record' : 'reflection'}.</Empty>}
    <div className="entry-list">{list.map(item => <article className="entry-card" key={item.id}>
      <div className="tracker-top"><div className="eyebrow">{item.kind === 'memento' ? `MEMENTO · ${item.date || ''}` : item.date || 'Previous entry'}</div><div className="journal-trade-actions"><button className="small-icon" aria-label="Edit entry" onClick={() => open(trading ? 'trade' : 'journal', item.id)}><Pencil size={15}/></button>{!trading && <button type="button" className="small-icon danger" aria-label="Delete journal entry" onClick={() => { if (window.confirm(item.kind === 'memento' ? 'Delete this MEMENTO reflection and its ritual history?' : 'Delete this personal journal entry?')) updateModel?.(current => ({ ...current, journal: (current.journal || []).filter(entry => entry.id !== item.id), ...(item.kind === 'memento' ? { imperialDay: { ...(current.imperialDay || {}), memento: { ...(current.imperialDay?.memento || {}), history: (current.imperialDay?.memento?.history || []).filter(record => record.dayKey !== (item.mementoDay || item.date)) } } } : {}) })); }}><Trash2 size={15}/></button>}</div></div>
      {trading && <><h3>{item.title || 'Trade record'}</h3><div className="entry-tags"><span>Realized P/L: {item.pnl === null || item.pnl === '' ? 'Not entered' : formatMoney(Number(item.pnl))}</span><span>Emotion: {item.emotion || 'Not entered'}</span></div></>}
      {item.text && <p>{item.text}</p>}{item.lessons && <p><strong>Lessons:</strong> {item.lessons}</p>}
      {item.picture && <img className="entry-image" src={item.picture} alt="Trade screenshot"/>}
    </article>)}</div></>;
}
export function ReviewsView({ model, open, updateModel }) {
  const [type, setType] = useState('weekly');
  const [date, setDate] = useState(dayKey());
  const key = type + ':' + periodKey(type, date);
  const review = model.reviews[key];
  return <><PageTitle kicker="REFLECT & ADJUST" title="Periodic reviews">Review your actions, lessons and priorities each week or month.</PageTitle>
    <div className="filter-row">{['weekly','monthly'].map(t => <button key={t} className={t === type ? 'active-filter' : ''} onClick={() => setType(t)}>{t === 'weekly' ? 'Weekly' : 'Monthly'}</button>)}</div>
    <div className="toolbar"><label>Period containing <input type="date" value={date} onChange={e => setDate(e.target.value || dayKey())}/></label></div>
    <section className="panel"><SectionHeading eyebrow={type.toUpperCase() + ' REVIEW'} title={periodKey(type, date)} action={<div className="review-actions"><Action onClick={() => open('review', key)}><Pencil size={14}/> {review ? 'Edit' : 'Write'}</Action>{review && <button type="button" className="small-icon danger" aria-label={`Delete ${type} review`} onClick={() => { if (window.confirm(`Delete the ${type} review for ${periodKey(type, date)}?`)) updateModel?.(current => { const reviews = { ...(current.reviews || {}) }; delete reviews[key]; return { ...current, reviews }; }); }}><Trash2 size={15}/></button>}</div>}/>
      {review ? <div className="review-text"><p><strong>Wins</strong><br/>{review.wins || '—'}</p><p><strong>Lessons</strong><br/>{review.lessons || '—'}</p><p><strong>Next priorities</strong><br/>{review.next || '—'}</p></div> : <Empty>No review saved for this period.</Empty>}
    </section></>;
}
export function BoardView({ model, open }) {
  const featured = normalizeFeaturedReward(model?.featuredReward || createDefaultFeaturedReward());
  const board = Array.isArray(model?.board) ? model.board : [];
  return <>
    <section className="reward-feature">
      {featured.picture && <img src={featured.picture} alt={featured.title || 'Featured long-term reward'}/>}
      <div className="reward-feature-copy"><div className="eyebrow">REWARDS · LONG TERM VISION</div><h2>{featured.title}</h2>
        {featured.description && <p>{featured.description}</p>}</div>
      <button type="button" className="small-icon reward-feature-edit" aria-label="Edit featured reward" onClick={() => open('featured-reward')}><Pencil size={15}/></button>
    </section>
    <div className="toolbar"><Action primary onClick={() => open('board')}><Plus size={16}/> Add board item</Action></div>
    <div className="vision-grid">{board.map(item => {
      const note = item.quote ?? item.description ?? item.note;
      return <article className="vision-card" key={item.id}>
        {item.picture ? <img src={item.picture} alt={item.title || 'Vision board image'}/> : <div className="vision-placeholder"><Ouroboros size={54}/></div>}
        <div className="vision-card-body"><div className="tracker-top"><h3>{item.title || 'Intention'}</h3>
          <button type="button" className="small-icon" aria-label={'Edit ' + (item.title || 'board item')} onClick={() => open('board', item.id)}><Pencil size={15}/></button>
        </div>
          {note && <blockquote>{note}</blockquote>}</div>
      </article>;
    })}</div>{!board.length && <Empty>Add a picture or quote to begin your board.</Empty>}
  </>;
}
export function AchievementsView({ model, open }) {
  const completed = Object.entries(model.goals).filter(([,g]) => goalProgress(g) === 100);
  return <><PageTitle kicker="RECOGNITION" title="Achievements">Completed targets appear here automatically. Add personal milestones as they happen.</PageTitle>
    <div className="toolbar"><Action primary onClick={() => open('milestone')}><Plus size={16}/> Add milestone</Action></div>
    <div className="tracker-grid">{completed.map(([id,g]) => <article className="tracker-card" key={id}><Laurel size={32}/><h3>{g.title}</h3><p>Target reached</p></article>)}
      {model.milestones.map(m => <article className="tracker-card" key={m.id}><div className="tracker-top"><Laurel size={32}/><button className="small-icon" onClick={() => open('milestone', m.id)} aria-label="Edit milestone"><Pencil size={15}/></button></div><h3>{m.title}</h3><p>{m.date}</p></article>)}</div>
    {!completed.length && !model.milestones.length && <Empty>Your achievements will appear here when you reach a target or add a milestone.</Empty>}
  </>;
}
function PhilosophyEditor({ entry, onSave, onCancel, className }) {
  const [draft, setDraft] = useState(() => entry || { title: '', quote: '', description: '', author: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const patch = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  return <form className={className} onSubmit={async event => {
    event.preventDefault();
    if (busy || !draft.quote.trim()) return;
    setBusy(true); setError('');
    try { await onSave(draft); }
    catch (saveError) { setError(saveError?.message || 'This code is still pending. Use the workspace retry control and try Save again.'); }
    finally { setBusy(false); }
  }}>
    <div className="eyebrow">{entry ? 'EDIT PERSONAL CODE' : 'NEW PERSONAL CODE'}</div>
    <label>Title (optional)<input maxLength="100" value={draft.title} onChange={event => patch('title', event.target.value)} placeholder="A name for this principle"/></label>
    <label>Principle or quote<textarea required rows="5" maxLength="12000" value={draft.quote} onChange={event => patch('quote', event.target.value)} placeholder="Write your principle or quote"/></label>
    <label>Description (optional)<textarea rows="3" maxLength="5000" value={draft.description} onChange={event => patch('description', event.target.value)} placeholder="What this means to you"/></label>
    <label>Author (optional)<input maxLength="160" value={draft.author} onChange={event => patch('author', event.target.value)} placeholder="Attribution"/></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="philosophy-editor-actions"><button type="button" className="outline-button" onClick={onCancel} disabled={busy}>Cancel</button><button type="submit" className="gold-button" disabled={busy || !draft.quote.trim()}>{busy ? 'Saving…' : <><Check size={14}/> Save code</>}</button></div>
  </form>;
}

export function PhilosophyView({ model, updateModel }) {
  const entries = normalizePersonalCode(model?.personalCode);
  const [editingId, setEditingId] = useState(null);
  const [adding, setAdding] = useState(false);
  const pendingId = useRef(null);
  const saveEntry = async (draft, existingId) => {
    if (!pendingId.current) pendingId.current = existingId || globalThis.crypto?.randomUUID?.() || ('personal-code-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    const id = existingId || pendingId.current;
    const entry = buildPersonalCodeEntry(draft, id);
    if (!entry.quote) throw new Error('Enter a principle or quote before saving.');
    await updateModel(current => ({ ...current, personalCode: upsertPersonalCode(current.personalCode ?? createDefaultPersonalCode(), entry) }));
    pendingId.current = null;
    setAdding(false);
    setEditingId(null);
  };
  const removeEntry = entry => {
    const label = entry.title.trim() || entry.quote.slice(0, 60);
    if (!window.confirm('Delete this personal code entry' + (label ? ' (“' + label + '”)' : '') + '?')) return;
    updateModel(current => ({ ...current, personalCode: deletePersonalCode(current.personalCode ?? createDefaultPersonalCode(), entry.id) }));
    if (editingId === entry.id) setEditingId(null);
  };
  const moveEntry = (entry, direction) => updateModel(current => ({
    ...current,
    personalCode: movePersonalCode(current.personalCode ?? createDefaultPersonalCode(), entry.id, direction),
  }));
  return <><PageTitle kicker="PERSONAL CODE" title="Philosophy">Ideas and inspirations to return to as you build.</PageTitle>
    <div className="toolbar philosophy-toolbar"><span className="eyebrow">YOUR PRINCIPLES</span><button type="button" className="philosophy-add-code" onClick={() => { setEditingId(null); setAdding(true); }}><Plus size={15}/> Add Code</button></div>
    <div className="quote-grid">{entries.map((entry, index) => <article className="quote-card philosophy-entry-card" key={entry.id}>
      {editingId === entry.id ? <PhilosophyEditor className="philosophy-editor-card philosophy-inline-editor" entry={entry} onCancel={() => { pendingId.current = null; setEditingId(null); }} onSave={draft => saveEntry(draft, entry.id)}/> : <>
        <div className="philosophy-card-head"><div className="philosophy-card-label"><span className="eyebrow">CODE {String(index + 1).padStart(2, '0')}</span>{entry.title && <span className="philosophy-entry-title">{entry.title}</span>}</div>
          <div className="philosophy-card-actions">
            <button type="button" className="small-icon" aria-label={'Move ' + (entry.title || 'code ' + (index + 1)) + ' up'} disabled={index === 0} onClick={() => moveEntry(entry, -1)}><ChevronUp size={14}/></button>
            <button type="button" className="small-icon" aria-label={'Move ' + (entry.title || 'code ' + (index + 1)) + ' down'} disabled={index === entries.length - 1} onClick={() => moveEntry(entry, 1)}><ChevronDown size={14}/></button>
            <button type="button" className="small-icon" aria-label={'Edit ' + (entry.title || 'code ' + (index + 1))} onClick={() => { setAdding(false); setEditingId(entry.id); }}><Pencil size={14}/></button>
            <button type="button" className="small-icon danger" aria-label={'Delete ' + (entry.title || 'code ' + (index + 1))} onClick={() => removeEntry(entry)}><Trash2 size={14}/></button>
          </div>
        </div>
        <blockquote>{entry.quote}</blockquote>{entry.description && <p>{entry.description}</p>}{entry.author && <p className="philosophy-author">— {entry.author}</p>}
      </>}
    </article>)}{adding && <PhilosophyEditor className="quote-card philosophy-editor-card" onCancel={() => { pendingId.current = null; setAdding(false); }} onSave={draft => saveEntry(draft)}/>}</div>
    {!entries.length && !adding && <div className="empty-state">Your personal code is empty. Add a principle or quote when you are ready.</div>}
    <section className="panel content-section"><div className="eyebrow">INSPIRATIONS</div><h2>Figures of resolve</h2><p>Daiki Aomine · Kiyotaka Ayanokoji · Alexander the Great · Julius Caesar</p>
      <div className="symbol-row"><span><MedicalMark/> Rod of Asclepius</span><span><Ouroboros/> Ouroboros</span><span><Laurel/> Laurel wreath</span></div>
    </section>
  </>;
}
