import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArchiveRestore, CalendarDays, Check, ChevronLeft, ChevronRight, Pencil, Play, Plus, Trash2, Pause, ArrowDown, ArrowUp, Undo2, Minus } from 'lucide-react';
import { dayKey } from './data';
import { adjustHabitValue, deleteHabit, habitPeriodSummary, habitQualifies, habitStreak, habitValue, normalizeHabit, reorderHabit, restoreDeletedHabit, saveHabit, setHabitCompletion, setHabitStatus, toggleHabitCompletion } from './habitModel';

export const formatHabitCount = count => count >= 1000
  ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(count)
  : String(count);

const categories = ['Discipline','Fitness','Trading','Medical studies','Reading','Meditation','Nutrition','Sleep','Personal development'];
const weekDays = [['Sun',0],['Mon',1],['Tue',2],['Wed',3],['Thu',4],['Fri',5],['Sat',6]];
const makeId = () => `habit-${globalThis.crypto?.randomUUID?.() || Date.now().toString(36)}`;
const keyForDate = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

function HabitEditor({ habit, onCancel, onSave }) {
  const [draft, setDraft] = useState(() => normalizeHabit(habit || { id: makeId(), label: '', status: 'active' }));
  const patch = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
  return <form className="habit-editor panel" onSubmit={event => { event.preventDefault(); onSave({ ...draft, label: draft.label.trim() }); }}>
    <div className="academy-editor-heading"><div><span className="eyebrow">PERSONAL DISCIPLINE</span><h3>{habit ? 'Edit habit' : 'Create a habit'}</h3></div><button type="button" className="small-icon" aria-label="Close habit editor" onClick={onCancel}>×</button></div>
    <label>Habit name<input required maxLength="80" value={draft.label} onChange={event => patch('label', event.target.value)}/></label>
    <label>Description<input maxLength="180" value={draft.description} onChange={event => patch('description', event.target.value)}/></label>
    <div className="habit-form-grid"><label>Category<select value={draft.category} onChange={event => patch('category', event.target.value)}>{categories.map(item => <option key={item}>{item}</option>)}</select></label><label>Icon label<input maxLength="24" value={draft.icon} onChange={event => patch('icon', event.target.value)} placeholder="e.g. book, moon, barbell"/></label>
      <label>Tracking type<select value={draft.trackingType} onChange={event => patch('trackingType', event.target.value)}><option value="boolean">Completed / not completed</option><option value="number">Numerical target</option><option value="duration">Duration</option><option value="frequency">Frequency count</option><option value="custom">Custom unit</option></select></label>
      <label>Frequency<select value={draft.frequency} onChange={event => patch('frequency', event.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly goal</option><option value="custom">Selected weekdays</option></select></label>
      {draft.trackingType !== 'boolean' && <><label>{draft.trackingType === 'duration' ? 'Target duration' : 'Target amount'}<input type="number" min="0" step="any" value={draft.target ?? ''} onChange={event => patch('target', event.target.value === '' ? null : Number(event.target.value))}/></label><label>Unit<input value={draft.unit} maxLength="24" onChange={event => patch('unit', event.target.value)}/></label></>}
      {draft.frequency === 'weekly' && <label>Weekly target<input type="number" min="1" step="1" value={draft.weeklyTarget} onChange={event => patch('weeklyTarget', Math.max(1, Number(event.target.value) || 1))}/></label>}
    </div>
    <fieldset className="habit-weekday-field"><legend>Specific weekdays (optional)</legend><div>{weekDays.map(([label, value]) => <label key={label}><input type="checkbox" checked={draft.weekdays.includes(value)} onChange={event => patch('weekdays', event.target.checked ? [...draft.weekdays, value].sort() : draft.weekdays.filter(day => day !== value))}/>{label}</label>)}</div><small>When selected, these days define the habit schedule.</small></fieldset>
    <div className="academy-editor-actions"><button type="button" className="outline-button" onClick={onCancel}>Cancel</button><button className="gold-button">Save habit</button></div>
  </form>;
}

function MonthCalendar({ date, model, onSelect, selectedHabit }) {
  const selected = new Date(`${date}T12:00:00`);
  const [month, setMonth] = useState(new Date(selected.getFullYear(), selected.getMonth(), 1, 12));
  useEffect(() => setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1, 12)), [date]);
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = first.getDay();
  const cells = [...Array(offset).fill(null), ...Array.from({ length: dayCount }, (_, index) => index + 1)];
  return <section className="habit-calendar panel"><div className="habit-calendar-head"><strong><CalendarDays size={16}/>{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong><div><button className="small-icon" aria-label="Previous month" onClick={() => setMonth(value => new Date(value.getFullYear(), value.getMonth() - 1, 1, 12))}><ChevronLeft size={16}/></button><button className="small-icon" aria-label="Next month" onClick={() => setMonth(value => new Date(value.getFullYear(), value.getMonth() + 1, 1, 12))}><ChevronRight size={16}/></button></div></div>
    <div className="habit-calendar-grid">{['S','M','T','W','T','F','S'].map((label, index) => <span className="weekday" key={`${label}-${index}`}>{label}</span>)}{cells.map((day, index) => { if (!day) return <span className="blank" key={`blank-${index}`}/>; const key = keyForDate(new Date(month.getFullYear(), month.getMonth(), day, 12)); const done = selectedHabit ? habitQualifies(model.history, model.habitValues, key, selectedHabit) : (model.history?.[key] || []).length > 0; const future = key > dayKey(); return <button type="button" key={day} disabled={future} className={`${date === key ? 'selected' : ''} ${done ? 'done' : ''}`} onClick={() => onSelect(key)} aria-label={`${key}${done ? ', completion recorded' : ''}`}><span>{day}</span>{done && <i/>}</button>; })}</div>
  </section>;
}

function HabitCard({ habit, date, model, onLog, onEdit, onStatus, onMove, onDelete, position, total }) {
  const toggleLock = useRef(false);
  const value = habitValue(model.history, model.habitValues, date, habit);
  const qualifies = habitQualifies(model.history, model.habitValues, date, habit);
  const streak = habitStreak(model, habit.id, dayKey());
  const numeric = habit.trackingType !== 'boolean';
  const targetPercent = habit.target > 0 ? Math.min(100, Math.round((Number(value) || 0) / habit.target * 100)) : 0;
  const toggle = () => {
    if (toggleLock.current) return;
    toggleLock.current = true;
    window.setTimeout(() => { toggleLock.current = false; }, 350);
    onLog('toggle');
  };
  return <article className={`habit-manager-card panel ${qualifies ? 'is-done' : ''}`}>
    {numeric ? <div className="habit-manager-main numeric-main"><span className={`habit-completion-indicator ${qualifies ? 'complete' : ''}`} aria-label={qualifies ? 'Target reached' : `${targetPercent}% of target`}><span>{qualifies ? <Check size={19}/> : `${targetPercent}%`}</span></span><div className="habit-manager-title"><div className="habit-manager-name"><h4>{habit.label}</h4><span>{habit.category}</span></div>{habit.description && <p>{habit.description}</p>}<small>{habit.frequency === 'weekly' ? `${habit.weeklyTarget} per week` : habit.weekdays?.length ? 'Selected weekdays' : 'Daily'} · Target {habit.target ?? 'not set'} {habit.unit}</small></div><div className="habit-manager-streak"><strong>{streak.current}</strong><span>current</span><small>best {streak.longest}</small></div></div> : <button type="button" className="habit-manager-main habit-manager-completion" aria-pressed={qualifies} onClick={toggle}>
      <span className={`habit-completion-indicator ${qualifies ? 'complete' : ''}`} aria-hidden="true">{qualifies ? <Check size={20}/> : <span className="habit-indicator-dot"/>}</span><span className="habit-manager-title"><span className="habit-manager-name"><h4>{habit.label}</h4><span>{habit.category}</span></span>{habit.description && <span className="habit-manager-description">{habit.description}</span>}<small>{habit.frequency === 'weekly' ? `${habit.weeklyTarget} per week` : habit.weekdays?.length ? 'Selected weekdays' : 'Daily'} · {qualifies ? 'Tap to undo' : `Tap to complete for ${date}`}</small></span>
      <span className="habit-manager-streak"><strong>{streak.current}</strong><span>current</span><small>best {streak.longest}</small></span>
    </button>}
    {numeric && <div className="habit-log-row numeric-log-row"><label>{habit.trackingType === 'duration' ? 'Duration' : 'Progress'} · {habit.unit}</label><div className="habit-number-controls"><button type="button" className="small-icon" aria-label={`Decrease ${habit.label} progress`} onClick={() => onLog('step', -1)}><Minus size={16}/></button><input aria-label={`${habit.label} amount for ${date}`} type="number" min="0" step={habit.trackingType === 'duration' ? 5 : 1} value={value || ''} onChange={event => onLog(event.target.value === '' ? 0 : Number(event.target.value))}/><button type="button" className="small-icon" aria-label={`Increase ${habit.label} progress`} onClick={() => onLog('step', 1)}><Plus size={16}/></button><button type="button" className="outline-button habit-reset-button" disabled={!value} onClick={() => onLog(0)}>Reset</button></div><small className="habit-target-status">{qualifies ? 'Target reached · tap Reset to undo' : `${targetPercent}% of target`}</small></div>}
    <div className="habit-card-actions"><button type="button" className="small-icon" aria-label={`Edit ${habit.label}`} onClick={onEdit}><Pencil size={14}/></button><button type="button" className="small-icon" aria-label={`Move ${habit.label} up`} disabled={position === 0} onClick={() => onMove(-1)}><ArrowUp size={14}/></button><button type="button" className="small-icon" aria-label={`Move ${habit.label} down`} disabled={position === total - 1} onClick={() => onMove(1)}><ArrowDown size={14}/></button><button type="button" className="small-icon" aria-label={habit.status === 'paused' ? `Resume ${habit.label}` : `Pause ${habit.label}`} onClick={() => onStatus(habit.status === 'paused' ? 'active' : 'paused')}>{habit.status === 'paused' ? <Play size={14}/> : <Pause size={14}/>}</button><button type="button" className="small-icon" aria-label={`Archive ${habit.label}`} onClick={() => onStatus('archived')}><Archive size={14}/></button><button type="button" className="small-icon danger" aria-label={`Delete ${habit.label}`} onClick={onDelete}><Trash2 size={14}/></button></div>
  </article>;
}

export default function HabitManager({ model, updateModel }) {
  const [date, setDate] = useState(dayKey());
  const [view, setView] = useState('Active');
  const [editing, setEditing] = useState(null);
  const [historyHabit, setHistoryHabit] = useState('');
  const [undoRecord, setUndoRecord] = useState(null);
  const active = useMemo(() => (model.habits || []).map(normalizeHabit).filter(habit => habit.status === 'active').sort((a, b) => a.order - b.order), [model.habits]);
  const paused = (model.habits || []).map(normalizeHabit).filter(habit => habit.status === 'paused');
  const archived = (model.habits || []).map(normalizeHabit).filter(habit => habit.status === 'archived');
  const statusTabs = [['Active', active.length], ['Paused', paused.length], ['Archived', archived.length]];
  const daily = habitPeriodSummary(model, date, 'day'), weekly = habitPeriodSummary(model, date, 'week'), monthly = habitPeriodSummary(model, date, 'month');
  const list = view === 'Paused' ? paused : view === 'Archived' ? archived : active;
  const selectedHistoryHabit = (model.habits || []).find(habit => habit.id === historyHabit) || active[0];
  const historyEntries = selectedHistoryHabit ? Object.keys({ ...(model.history || {}), ...(model.habitValues || {}) }).sort().reverse().filter(key => habitValue(model.history, model.habitValues, key, selectedHistoryHabit) && habitQualifies(model.history, model.habitValues, key, selectedHistoryHabit)).slice(0, 20) : [];
  const log = (habit, value, delta) => updateModel(current => value === 'toggle'
    ? toggleHabitCompletion(current, habit.id, date)
    : value === 'step' ? adjustHabitValue(current, habit.id, date, delta, habit.trackingType === 'duration' ? 5 : 1)
    : setHabitCompletion(current, habit.id, date, value));
  const changeStatus = (habit, status) => updateModel(current => setHabitStatus(current, habit.id, status));
  const remove = habit => {
    if (!window.confirm(`Permanently delete “${habit.label}” and only its saved history? Other habits will remain unchanged.`)) return;
    const completed = Object.fromEntries(Object.entries(model.history || {}).map(([key, values]) => [key, (values || []).includes(habit.id)]).filter(([, value]) => value));
    const values = Object.fromEntries(Object.entries(model.habitValues || {}).map(([key, entries]) => [key, entries?.[habit.id]]).filter(([, value]) => value !== undefined));
    updateModel(current => deleteHabit(current, habit.id)); setUndoRecord({ habit, completed, values });
  };
  const restore = habit => updateModel(current => setHabitStatus(current, habit.id, 'active'));
  return <div className="habit-manager">
    <div className="page-heading"><div className="eyebrow">DAILY PRACTICE</div><h1>Habit ledger</h1><p>Shape the routines you choose. Tracking history stays attached to each habit when you pause or archive it.</p></div>
    <div className="habit-summary-grid">{[['TODAY', daily], ['THIS WEEK', weekly], ['THIS MONTH', monthly]].map(([label, item]) => <article className="panel" key={label}><span className="eyebrow">{label}</span><strong>{item.percent == null ? '—' : `${item.percent}%`}</strong><small>{item.completed} / {item.scheduled} scheduled completions</small></article>)}</div>
    <div className="habit-manager-toolbar"><label>Selected date<input type="date" value={date} max={dayKey()} onChange={event => setDate(event.target.value || dayKey())}/></label><div className="habit-manager-tabs" role="group" aria-label="Habit status filters">{statusTabs.map(([item, count]) => <button type="button" key={item} aria-label={`${item}, ${count} habits`} aria-pressed={view === item} className={view === item ? 'active-filter' : ''} onClick={() => setView(item)}><span className="habit-tab-label">{item}</span><small title={`${count} ${item.toLowerCase()} habits`}>{formatHabitCount(count)}</small></button>)}</div><button type="button" className="gold-button" onClick={() => setEditing('new')}><Plus size={15}/> Add habit</button></div>
    {undoRecord && <div className="habit-undo panel" role="status"><span>“{undoRecord.habit.label}” was deleted.</span><button className="outline-button" onClick={() => { updateModel(current => restoreDeletedHabit(current, undoRecord)); setUndoRecord(null); }}><Undo2 size={14}/> Undo deletion</button></div>}
    {editing && <HabitEditor habit={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onSave={habit => { updateModel(current => saveHabit(current, habit, editing === 'new' ? null : editing.id)); setEditing(null); }}/>}
    <div className="habit-manager-layout"><section className="habit-list-section"><div className="academy-section-title"><div><span className="eyebrow">{view.toUpperCase()} · {date}</span><h2>{view === 'Active' ? `${daily.completed} of ${daily.scheduled} daily habits complete` : `${list.length} ${view.toLowerCase()} habits`}</h2></div></div>
      {list.length ? <div className="habit-manager-list">{list.map((habit, index) => view === 'Archived' ? <article className="habit-manager-card panel" key={habit.id}><div className="habit-manager-main"><div className="habit-emblem">{(habit.icon || '·').slice(0, 2).toUpperCase()}</div><div><h4>{habit.label}</h4><small>{habit.category} · archived history retained</small></div></div><div className="habit-card-actions"><button type="button" className="outline-button" onClick={() => restore(habit)}><ArchiveRestore size={14}/> Restore</button><button type="button" className="small-icon danger" aria-label={`Delete ${habit.label}`} onClick={() => remove(habit)}><Trash2 size={14}/></button></div></article> : <HabitCard key={habit.id} habit={habit} date={date} model={model} position={index} total={list.length} onLog={(value, delta) => log(habit, value, delta)} onEdit={() => setEditing(habit)} onStatus={status => changeStatus(habit, status)} onMove={offset => updateModel(current => reorderHabit(current, habit.id, offset))} onDelete={() => remove(habit)}/>)}</div> : <div className="empty-state">{view === 'Active' ? 'No active habits. Add only the habits you want to track.' : `No ${view.toLowerCase()} habits.`}</div>}
    </section><aside className="habit-history-column"><MonthCalendar date={date} model={model} onSelect={setDate} selectedHabit={selectedHistoryHabit}/><section className="panel habit-history-list"><div className="academy-section-title"><div><span className="eyebrow">INDIVIDUAL HISTORY</span><h3>Recent completions</h3></div></div><label>Habit<select value={selectedHistoryHabit?.id || ''} onChange={event => setHistoryHabit(event.target.value)}>{(model.habits || []).filter(item => item.status !== 'archived').map(habit => <option key={habit.id} value={habit.id}>{habit.label}</option>)}</select></label>{historyEntries.length ? <ul>{historyEntries.map(key => <li key={key}><button type="button" onClick={() => setDate(key)}>{key}</button><span>{typeof habitValue(model.history, model.habitValues, key, selectedHistoryHabit) === 'number' ? `${habitValue(model.history, model.habitValues, key, selectedHistoryHabit)} ${selectedHistoryHabit.unit}` : 'Completed'}</span></li>)}</ul> : <p className="form-note">No completed entries recorded for this habit yet.</p>}</section></aside></div>
  </div>;
}
