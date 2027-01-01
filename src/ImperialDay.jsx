import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Bell, BellRing, BookOpen, CalendarClock, Check, ChevronDown, ChevronUp, Clock3, Moon, Plus, Save, ShieldCheck, Trash2, Trophy, Dumbbell, ChartNoAxesCombined, Wallet, X } from 'lucide-react';
import { dailyHabitSummary } from './habitModel.js';
import { dateRangeForWeek, buildWeeklyDispatch, defaultImperialDayConfig, IMPERIAL_DAY_REPORT_SECTIONS, localDateParts, normalizeDeviceNotificationPreferences, normalizeImperialDayConfig, notificationCapabilityStatus, recordMementoStatus, upsertMementoJournalEntry } from './imperialDayModel.js';

const days = [['monday','Mon',1],['tuesday','Tue',2],['wednesday','Wed',3],['thursday','Thu',4],['friday','Fri',5],['saturday','Sat',6],['sunday','Sun',0]];
const tabs = [
  ['Overview', CalendarClock], ['DISCIPLINA', Activity], ['THE FORGE', Dumbbell], ['MEMENTO', BookOpen],
  ['NOCTURNE', Moon], ['IMPERIAL DISPATCH', ChartNoAxesCombined], ['Notifications', BellRing],
];
const uid = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
const recordArray = value => Array.isArray(value) ? value : [];

function DayChoices({ value, onChange }) {
  const selected = Array.isArray(value) ? value : [];
  return <fieldset className="imperial-days"><legend>Days</legend><div>{days.map(([id,label,num]) => <label key={id} className={selected.includes(num) ? 'selected' : ''}><input type="checkbox" checked={selected.includes(num)} onChange={event => onChange(event.target.checked ? [...selected, num].sort() : selected.filter(day => day !== num))}/><span>{label}</span></label>)}</div></fieldset>;
}

function ConfigToggle({ label, detail, checked, onChange }) {
  return <label className="studio-toggle imperial-day-toggle"><span><strong>{label}</strong>{detail && <small>{detail}</small>}</span><input type="checkbox" checked={Boolean(checked)} onChange={event => onChange(event.target.checked)}/></label>;
}

function ReminderForm({ kind, item, habits, plan, onCancel, onSave }) {
  const [draft, setDraft] = useState(() => ({
    id: item?.id || uid(`${kind}-reminder`), enabled: item?.enabled !== false, habitId: item?.habitId || habits[0]?.id || '',
    dayId: item?.dayId || Object.keys(plan || {})[0] || 'monday', time: item?.time || '09:00', days: item?.days || [0,1,2,3,4,5,6],
    wording: item?.wording || '', motivation: item?.motivation || '', priority: item?.priority || 'normal', snoozeMinutes: item?.snoozeMinutes || 10,
    beforeMinutes: item?.beforeMinutes || 0, missedReminder: item?.missedReminder === true, skipRestDays: item?.skipRestDays !== false,
  }));
  const patch = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  function submit(event) { event.preventDefault(); if (kind === 'discipline' && !draft.habitId) return; onSave(draft); }
  return <form className="panel imperial-reminder-form" onSubmit={submit}>
    <div className="imperial-subheading"><div><span className="eyebrow">{item ? 'EDIT SCHEDULE' : 'NEW SCHEDULE'}</span><h3>{kind === 'discipline' ? 'Habit reminder' : 'Training reminder'}</h3></div><button type="button" className="small-icon" aria-label="Cancel schedule edit" onClick={onCancel}><X size={16}/></button></div>
    {kind === 'discipline' ? <label>Habit<select value={draft.habitId} onChange={event => patch('habitId', event.target.value)} required>{habits.map(habit => <option key={habit.id} value={habit.id}>{habit.label}</option>)}</select></label> : <label>Existing weekly routine<select value={draft.dayId} onChange={event => patch('dayId', event.target.value)}>{Object.entries(plan || {}).map(([id,day]) => <option key={id} value={id}>{day.label}{day.isRest ? ' · Recovery' : day.title ? ` · ${day.title}` : ''}</option>)}</select></label>}
    <div className="imperial-field-grid"><label>Reminder time<input type="time" value={draft.time} onChange={event => patch('time', event.target.value)}/></label>
      {kind === 'discipline' ? <label>Priority<select value={draft.priority} onChange={event => patch('priority', event.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></label> : <label>Before session · minutes<input type="number" min="0" max="1440" step="5" value={draft.beforeMinutes} onChange={event => patch('beforeMinutes', Number(event.target.value) || 0)}/></label>}
    </div>
    <DayChoices value={draft.days} onChange={value => patch('days', value)}/>
    <label>Notification wording (optional)<input maxLength="180" value={draft.wording} onChange={event => patch('wording', event.target.value)} placeholder={kind === 'discipline' ? 'Your commitment is waiting.' : 'Your training session is approaching.'}/></label>
    <label>Motivational message (optional)<textarea rows="2" maxLength="240" value={draft.motivation} onChange={event => patch('motivation', event.target.value)}/></label>
    {kind === 'discipline' ? <label>Snooze · minutes<input type="number" min="1" max="180" value={draft.snoozeMinutes} onChange={event => patch('snoozeMinutes', Number(event.target.value) || 10)}/></label> : <div className="imperial-inline-checks"><ConfigToggle label="Skip rest days" checked={draft.skipRestDays} onChange={value => patch('skipRestDays', value)}/><ConfigToggle label="Optional missed-session reminder" checked={draft.missedReminder} onChange={value => patch('missedReminder', value)}/></div>}
    <div className="imperial-form-actions"><button type="button" className="outline-button" onClick={onCancel}>Cancel</button><button type="submit" className="gold-button"><Save size={14}/>Save schedule</button></div>
  </form>;
}

function ScheduleList({ kind, reminders, habits, plan, update, onSaveChanges }) {
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState('');
  const labelFor = item => kind === 'discipline' ? habits.find(habit => habit.id === item.habitId)?.label || 'Removed habit' : `${plan?.[item.dayId]?.label || item.dayId} · ${plan?.[item.dayId]?.title || 'Weekly routine'}`;
  const saveItem = item => {
    update(current => {
      const list = [...current[kind].reminders];
      const index = list.findIndex(row => row.id === item.id);
      if (index < 0) list.push({ ...item, order: list.length }); else list[index] = { ...list[index], ...item };
      return { ...current, [kind]: { ...current[kind], reminders: list } };
    });
    setEditing(null);
  };
  const remove = item => {
    if (!window.confirm(`Remove the reminder for “${labelFor(item)}”? This does not change the ${kind === 'discipline' ? 'habit' : 'workout routine'}.`)) return;
    update(current => ({ ...current, [kind]: { ...current[kind], reminders: current[kind].reminders.filter(row => row.id !== item.id).map((row,index) => ({ ...row, order:index })) } }));
  };
  const move = (item, direction) => update(current => {
    const list = [...current[kind].reminders].sort((a,b) => a.order - b.order), index = list.findIndex(row => row.id === item.id), target = index + direction;
    if (index < 0 || target < 0 || target >= list.length) return current;
    [list[index], list[target]] = [list[target], list[index]];
    return { ...current, [kind]: { ...current[kind], reminders: list.map((row, order) => ({ ...row, order })) } };
  });
  return <>
    <div className="imperial-list-heading"><div><span className="eyebrow">YOUR SCHEDULES</span><h3>{kind === 'discipline' ? 'Habit reminders' : 'Training reminders'}</h3></div><button type="button" className="outline-button" onClick={() => setEditing({})}><Plus size={14}/> Add reminder</button></div>
    {editing && <ReminderForm kind={kind} item={editing.id ? editing : null} habits={habits} plan={plan} onCancel={() => setEditing(null)} onSave={saveItem}/>}
    {reminders.length ? <div className="imperial-schedule-list">{[...reminders].sort((a,b)=>a.order-b.order).map((item,index) => <article className="imperial-schedule-card" key={item.id}>
      <span className="imperial-schedule-icon">{kind === 'discipline' ? <Activity size={16}/> : <Dumbbell size={16}/>}</span><div className="imperial-schedule-copy"><strong>{labelFor(item)}</strong><small>{item.time} · {item.days.map(value => days.find(entry => entry[2] === value)?.[1]).filter(Boolean).join(', ')}</small>{item.wording && <small>“{item.wording}”</small>}{kind === 'discipline' && <small>Completion check: {habits.find(habit => habit.id === item.habitId) ? 'eligible only while incomplete' : 'habit needs reassignment'}</small>}</div>
      <span className={'imperial-status-chip ' + (item.enabled ? 'ready' : '')}>{item.enabled ? 'Enabled' : 'Off'}</span>
      <div className="imperial-schedule-actions"><button type="button" className="small-icon" aria-label="Move reminder up" disabled={index === 0} onClick={() => move(item,-1)}><ChevronUp size={14}/></button><button type="button" className="small-icon" aria-label="Move reminder down" disabled={index === reminders.length-1} onClick={() => move(item,1)}><ChevronDown size={14}/></button><button type="button" className="small-icon" aria-label="Edit reminder" onClick={() => setEditing(item)}><CalendarClock size={14}/></button><button type="button" className="small-icon danger" aria-label="Remove reminder" onClick={() => remove(item)}><Trash2 size={14}/></button></div>
      <button type="button" className="imperial-enable-link" onClick={() => update(current => ({ ...current, [kind]: { ...current[kind], reminders: current[kind].reminders.map(row => row.id === item.id ? { ...row, enabled: !row.enabled } : row) } }))}>{item.enabled ? 'Disable' : 'Enable'}</button>
      <button type="button" className="imperial-preview-link" onClick={() => setPreview(preview === item.id ? '' : item.id)}>{preview === item.id ? 'Hide preview' : 'Preview'}</button>
      {preview === item.id && <p className="imperial-notification-preview"><strong>IMPERIUM · {kind === 'discipline' ? 'DISCIPLINA' : 'THE FORGE'}</strong><br/>{item.wording || (kind === 'discipline' ? 'Your commitment is waiting.' : 'Your training session is approaching.')}{item.motivation && <><br/>{item.motivation}</>}</p>}
    </article>)}</div> : <div className="imperial-empty">No reminders are configured. Add a schedule when it is useful.</div>}
    {kind === 'discipline' && <p className="imperial-caveat">The server can suppress a reminder only after it has received a confirmed completion. Offline habit completions remain local until workspace sync succeeds.</p>}
    {kind === 'forge' && <p className="imperial-caveat">The schedule points to your existing weekly routine. Reminders must check confirmed sessions and avoid an active workout before delivery; server delivery is not configured.</p>}
    <SaveChanges onSave={onSaveChanges}/>
  </>;
}

function SaveChanges({ onSave }) {
  const [status,setStatus] = useState('');
  async function save() { setStatus('Saving…'); try { const result = await onSave?.(); setStatus(result?.status === 'pending' ? 'Saved on this device · synchronization pending' : result?.status === 'conflict' ? 'Conflict detected · both versions preserved' : 'Changes saved'); } catch (error) { setStatus(error?.message || 'Save failed. Retry when ready.'); } }
  return <div className="imperial-save-row"><button type="button" className="gold-button" onClick={save}><Save size={14}/>Save changes</button>{status && <span role="status">{status}</span>}</div>;
}

function DisciplinaSection({ model, config, update, onSaveChanges }) {
  const habits = (model.habits || []).filter(habit => habit.status !== 'archived');
  return <section className="imperial-day-section"><div className="imperial-section-intro"><span className="eyebrow">DISCIPLINA · MASTER YOUR ACTIONS</span><h2>Commitments, at the right time.</h2><p>Schedules attach to your existing habits. Opening a reminder never completes a habit.</p></div>
    <ConfigToggle label="Enable DISCIPLINA reminders" detail="Delivery remains off until push infrastructure is configured." checked={config.discipline.enabled} onChange={enabled => update(current => ({ ...current, discipline: { ...current.discipline, enabled } }))}/>
    <ScheduleList kind="discipline" reminders={config.discipline.reminders} habits={habits} plan={model.forge?.weeklyPlan} update={update} onSaveChanges={onSaveChanges}/>
  </section>;
}

function ForgeReminderSection({ model, config, update, onSaveChanges }) {
  return <section className="imperial-day-section"><div className="imperial-section-intro"><span className="eyebrow">THE FORGE · TRAIN WITH INTENT</span><h2>Show up for the session you planned.</h2><p>Schedules refer to the existing Weekly Campaign. Completed and active workout checks belong in the server scheduler.</p></div>
    <ConfigToggle label="Enable workout reminders" detail="No duplicate workout plan is created." checked={config.forge.enabled} onChange={enabled => update(current => ({ ...current, forge: { ...current.forge, enabled } }))}/>
    <ScheduleList kind="forge" reminders={config.forge.reminders} habits={[]} plan={model.forge?.weeklyPlan} update={update} onSaveChanges={onSaveChanges}/>
  </section>;
}

function mementoMetrics(model, date, settings) {
  const summary = dailyHabitSummary(model, date);
  const sessions = (model.forge?.sessions || []).filter(session => session.date === date && session.status === 'completed');
  const goals = Object.values(model.goals || {}).filter(goal => goal?.current != null && goal?.target != null);
  const entries = (model.journal || []).filter(entry => entry.date === date && entry.kind !== 'memento');
  const trades = (model.trades || []).filter(trade => String(trade.entryDate || trade.date || '') === date);
  const all = [
    ['habits', 'Habits', summary.total ? `${summary.completed} of ${summary.total} completed` : 'No scheduled habits today'],
    ['workout', 'Training', sessions.length ? `${sessions.length} completed workout${sessions.length === 1 ? '' : 's'}` : 'No completed workout recorded today'],
    ['objectives', 'Objectives', goals.length ? `${goals.length} trackers have recorded values` : 'No goal progress recorded'],
    ['journal', 'Journal', entries.length ? `${entries.length} other journal entr${entries.length === 1 ? 'y' : 'ies'}` : 'No other journal entries today'],
    ['trading', 'Trading', trades.length ? `${trades.length} trade record${trades.length === 1 ? '' : 's'}` : 'No trade records today'],
  ];
  return all.filter(([key]) => settings[key]);
}

function MementoSection({ model, config, update, onSaveChanges, player, go }) {
  const local = localDateParts(new Date(), config.timezoneMode === 'fixed' ? config.timezone : '');
  const [selectedDate,setSelectedDate] = useState(local.dayKey);
  const [begun,setBegun] = useState(false);
  const [voiceChoiceOpen,setVoiceChoiceOpen] = useState(false);
  const existing = (model.journal || []).find(entry => entry.kind === 'memento' && (entry.mementoDay || entry.date) === selectedDate);
  const [answers,setAnswers] = useState(() => existing?.answers || {});
  const [newPrompt,setNewPrompt] = useState('');
  const entry = (model.journal || []).find(item => item.kind === 'memento' && (item.mementoDay || item.date) === selectedDate);
  const prompts = [...config.memento.prompts].sort((a,b)=>a.order-b.order);
  const visiblePrompts = prompts.filter(prompt => prompt.enabled);
  const historyRows = (() => {
    const rows = new Map();
    for (const item of recordArray(model.journal).filter(row=>row.kind==='memento' && /^\d{4}-\d{2}-\d{2}$/.test(String(row.mementoDay || row.date || '')))) {
      const date = item.mementoDay || item.date;
      rows.set(date, { ...item, date, id: item.id || `memento-${date}` });
    }
    for (const item of config.memento.history) if (/^\d{4}-\d{2}-\d{2}$/.test(String(item.dayKey || '')) && !rows.has(item.dayKey)) {
      rows.set(item.dayKey, { id: item.id || `memento-history-${item.dayKey}`, date: item.dayKey, status: item.status, answers: {} });
    }
    return [...rows.values()].sort((a,b)=>b.date.localeCompare(a.date));
  })();
  const metrics = mementoMetrics(model, selectedDate, config.memento.showMetrics || {});
  function chooseDate(date) { setSelectedDate(date); const found = (model.journal || []).find(item => item.kind === 'memento' && (item.mementoDay || item.date) === date); setAnswers(found?.answers || {}); setBegun(true); }
  async function saveReflection(status = 'completed') {
    const updatedAt = new Date().toISOString();
    await update(current => {
      return { ...current, journal: upsertMementoJournalEntry(current.journal, selectedDate, answers, prompts, status, updatedAt),
        imperialDay: recordMementoStatus(current.imperialDay, selectedDate, status, updatedAt) };
    });
    setBegun(true);
    if (status === 'completed' && config.memento.defaultDestination !== 'Imperial day') go(config.memento.defaultDestination);
  }
  function skipToday() {
    update(current => ({ ...current, imperialDay: recordMementoStatus(current.imperialDay, selectedDate, 'skipped') }));
  }
  function updatePrompt(id, patch) { update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, prompts: normalizeImperialDayConfig(current.imperialDay).memento.prompts.map(item => item.id === id ? { ...item, ...patch } : item) } } })); }
  function movePrompt(prompt, offset) { const index = prompts.findIndex(item => item.id === prompt.id), target = index + offset; if (target < 0 || target >= prompts.length) return; const next = [...prompts]; [next[index], next[target]] = [next[target], next[index]]; update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, prompts: next.map((item, order) => ({ ...item, order })) } } })); }
  const removePrompt = prompt => { if (!window.confirm(`Remove this reflection prompt? Saved answers are preserved in prior entries.`)) return; update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, prompts: normalizeImperialDayConfig(current.imperialDay).memento.prompts.filter(item => item.id !== prompt.id) } } })); };
  function removeReflection(item) { if (!window.confirm(`Remove MEMENTO history for ${item.date}? A saved reflection for this date will also be removed.`)) return; update(current=>{const currentConfig=normalizeImperialDayConfig(current.imperialDay);return{...current,journal:(current.journal||[]).filter(row=>!(row.kind==='memento'&&(row.mementoDay||row.date)===item.date)),imperialDay:{...currentConfig,memento:{...currentConfig.memento,history:currentConfig.memento.history.filter(row=>row.dayKey!==item.date)}}};}); if (item.date===selectedDate) { setAnswers({}); setBegun(false); } }
  function addPrompt(event) { event.preventDefault(); const text = newPrompt.trim(); if (!text) return; update(current => { const currentConfig = normalizeImperialDayConfig(current.imperialDay); return { ...current, imperialDay: { ...currentConfig, memento: { ...currentConfig.memento, prompts: [...currentConfig.memento.prompts, { id: uid('memento-prompt'), text, order: currentConfig.memento.prompts.length, enabled: true }] } } }; }); setNewPrompt(''); }
  const playVoice = profile => { if (profile !== 'silent') player?.speak?.('welcome', { profile: profile || config.memento.voiceProfile, volume: model.audio?.voice?.volume ?? 80 }); };
  const beginReflection = profile => { setVoiceChoiceOpen(false); setBegun(true); playVoice(profile); };
  return <section className="imperial-day-section memento-view"><div className="imperial-section-intro"><span className="eyebrow">MEMENTO · MASTER YOUR REFLECTIONS</span><h2>{config.memento.greeting || 'The day is yours to examine.'}</h2><p>{config.memento.introduction}</p></div>
    <ConfigToggle label="Enable MEMENTO" detail="An optional reflection. It never blocks the rest of IMPERIUM." checked={config.memento.enabled} onChange={enabled => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, enabled } } }))}/>
    <button type="button" className="imperial-preview-link" onClick={()=>{if(!window.confirm('Reset MEMENTO presentation and schedule preferences? Your prompts and saved reflections will remain.'))return;update(current=>{const cfg=normalizeImperialDayConfig(current.imperialDay),defaults=defaultImperialDayConfig().memento;return{...current,imperialDay:{...cfg,memento:{...defaults,prompts:cfg.memento.prompts,history:cfg.memento.history}}};});}}>Reset MEMENTO preferences</button>
    <div className="imperial-memento-control-grid"><label>Evening time<input type="time" value={config.memento.time} onChange={event => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, time: event.target.value } } }))}/></label><label>Voice<select value={config.memento.voiceMode} onChange={event => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, voiceMode: event.target.value } } }))}><option value="silent">Silent</option><option value="steward">The Steward</option><option value="oracle">The Oracle</option><option value="ask">Choose each time</option></select></label>{config.memento.voiceMode==='ask'&&<label>Starting voice<select value={config.memento.voiceProfile} onChange={event=>update(current=>({...current,imperialDay:{...normalizeImperialDayConfig(current.imperialDay),memento:{...normalizeImperialDayConfig(current.imperialDay).memento,voiceProfile:event.target.value}}}))}><option value="masculine">The Steward</option><option value="feminine">The Oracle</option></select></label>}<label>Experience<select value={config.memento.animation} onChange={event => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, animation: event.target.value } } }))}><option value="cinematic">Cinematic</option><option value="minimal">Minimal</option><option value="instant">Instant</option></select></label><label>Default destination<select value={config.memento.defaultDestination} onChange={event=>update(current=>({...current,imperialDay:{...normalizeImperialDayConfig(current.imperialDay),memento:{...normalizeImperialDayConfig(current.imperialDay).memento,defaultDestination:event.target.value}}}))}><option>Imperial day</option><option>Overview</option><option>Habits</option><option>The Forge</option><option>Nocturne</option></select></label><DayChoices value={config.memento.days} onChange={value => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, days: value } } }))}/></div>
    <div className="imperial-memento-words"><label>Greeting<textarea rows="2" maxLength="160" value={config.memento.greeting} onChange={event=>update(current=>({...current,imperialDay:{...normalizeImperialDayConfig(current.imperialDay),memento:{...normalizeImperialDayConfig(current.imperialDay).memento,greeting:event.target.value}}}))}/></label><label>Introduction<textarea rows="2" maxLength="500" value={config.memento.introduction} onChange={event => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, introduction: event.target.value } } }))}/></label><label>Closing wording<textarea rows="2" maxLength="300" value={config.memento.closing} onChange={event => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, closing: event.target.value } } }))}/></label><label>Notification wording<input maxLength="180" value={config.memento.notificationWording} onChange={event=>update(current=>({...current,imperialDay:{...normalizeImperialDayConfig(current.imperialDay),memento:{...normalizeImperialDayConfig(current.imperialDay).memento,notificationWording:event.target.value}}}))}/></label><button type="button" className="outline-button" onClick={()=>go('Personalization')}>Manage MEMENTO wallpaper in Ambient Canvas</button></div>
    <div className="imperial-memento-columns"><section className="panel"><div className="imperial-subheading"><div><span className="eyebrow">TODAY · ACTUAL RECORDS</span><h3>What the day contains</h3></div><span className="imperial-status-chip">{selectedDate}</span></div>{metrics.map(([key,label,value]) => <div className="imperial-metric-row" key={key}><span>{label}</span><strong>{value}</strong></div>)}{!metrics.length && <p className="imperial-empty">Choose which daily metrics to display in the prompts below.</p>}</section>
      <section className="panel imperial-memento-entry"><div className="imperial-subheading"><div><span className="eyebrow">PERSONAL REFLECTION</span><h3>{entry ? 'Continue this reflection' : 'A quiet review'}</h3></div><input aria-label="Reflection date" type="date" value={selectedDate} onChange={event => chooseDate(event.target.value)}/></div>
        {!begun && <><p>{config.memento.introduction}</p>{voiceChoiceOpen ? <div className="imperial-inline-actions" aria-label="Choose a MEMENTO voice"><button type="button" className="outline-button" onClick={()=>beginReflection('masculine')}>The Steward</button><button type="button" className="outline-button" onClick={()=>beginReflection('feminine')}>The Oracle</button><button type="button" className="outline-button" onClick={()=>beginReflection('silent')}>Silent</button><button type="button" className="imperial-preview-link" onClick={()=>setVoiceChoiceOpen(false)}>Cancel</button></div> : <button type="button" className="gold-button" onClick={() => config.memento.voiceMode==='ask' ? setVoiceChoiceOpen(true) : beginReflection(config.memento.voiceMode==='silent'?'silent':config.memento.voiceMode==='oracle'?'feminine':config.memento.voiceMode==='steward'?'masculine':config.memento.voiceProfile)}>{entry ? 'Continue reflection' : 'Begin reflection'}</button>}{!entry&&<button type="button" className="outline-button" onClick={skipToday}>{selectedDate===local.dayKey?'Skip today':'Skip this day'}</button>}</>}
        {begun && <>{visiblePrompts.map(prompt => <label className="imperial-prompt" key={prompt.id}><span>{prompt.text}</span><textarea rows="2" maxLength="3000" value={answers[prompt.id] || ''} onChange={event => setAnswers(current => ({ ...current, [prompt.id]: event.target.value }))}/></label>)}<div className="imperial-form-actions"><button type="button" className="outline-button" onClick={() => setBegun(false)}>Close</button><button type="button" className="gold-button" onClick={() => saveReflection('completed')}><Check size={14}/>{entry ? 'Save reflection' : 'Complete reflection'}</button></div></>}
        {config.memento.closing && begun && <p className="imperial-memento-closing">{config.memento.closing}</p>}
      </section></div>
    <section className="panel imperial-prompt-management"><div className="imperial-subheading"><div><span className="eyebrow">PROMPT LIBRARY</span><h3>Make reflection your own</h3></div></div><div className="imperial-prompt-list">{prompts.map((prompt,index)=><article key={prompt.id}><input aria-label="Edit reflection prompt" value={prompt.text} maxLength="240" onChange={event => updatePrompt(prompt.id,{text:event.target.value})}/><ConfigToggle label="Include" checked={prompt.enabled} onChange={enabled => updatePrompt(prompt.id,{enabled})}/><div><button type="button" className="small-icon" aria-label="Move prompt up" disabled={!index} onClick={() => movePrompt(prompt,-1)}><ChevronUp size={14}/></button><button type="button" className="small-icon" aria-label="Move prompt down" disabled={index===prompts.length-1} onClick={() => movePrompt(prompt,1)}><ChevronDown size={14}/></button><button type="button" className="small-icon danger" aria-label="Remove prompt" onClick={() => removePrompt(prompt)}><Trash2 size={14}/></button></div></article>)}</div><form className="imperial-add-prompt" onSubmit={addPrompt}><input value={newPrompt} onChange={event => setNewPrompt(event.target.value)} placeholder="Add a reflection prompt" maxLength="240"/><button className="outline-button" type="submit"><Plus size={14}/>Add prompt</button></form>
      <div className="imperial-inline-checks">{Object.entries({habits:'Habits',workout:'Workout',objectives:'Objectives',journal:'Journal',trading:'Trading'}).map(([key,label])=><ConfigToggle key={key} label={`Show ${label.toLowerCase()}`} checked={config.memento.showMetrics[key]} onChange={value => update(current => ({ ...current, imperialDay: { ...normalizeImperialDayConfig(current.imperialDay), memento: { ...normalizeImperialDayConfig(current.imperialDay).memento, showMetrics: { ...normalizeImperialDayConfig(current.imperialDay).memento.showMetrics, [key]: value } } } }))}/>)}</div>
      <div className="imperial-history"><strong>Previous reflections and skipped days</strong>{historyRows.length ? historyRows.map(item=><article key={item.id}><button type="button" className="outline-button" onClick={() => chooseDate(item.date)}>{item.date} · {item.status || 'saved'} <span>{Object.values(item.answers || {}).filter(Boolean).length} responses</span></button><button type="button" className="small-icon danger" aria-label={`Remove MEMENTO history for ${item.date}`} onClick={() => removeReflection(item)}><Trash2 size={14}/></button></article>) : <small>No reflection history yet.</small>}</div>
    </section><SaveChanges onSave={onSaveChanges}/>
  </section>;
}

function NocturneReminderSection({ config, update, onSaveChanges, go }) {
  const item = config.nocturne;
  const patch = value => update(current => ({ ...current, nocturne: { ...current.nocturne, ...value } }));
  const today = localDateParts(new Date(), config.timezoneMode === 'fixed' ? config.timezone : '').dayKey;
  const skippedTonight = item.skippedDay === today;
  return <section className="imperial-day-section"><div className="imperial-section-intro"><span className="eyebrow">NOCTURNE · MASTER YOUR RECOVERY</span><h2>The Sovereign’s Rest</h2><p>Even an empire must rest. Tomorrow, we rise again.</p></div>
    <ConfigToggle label="Enable bedtime reminder" detail="Opening it leads to Nocturne; it does not start music or a timer." checked={item.enabled} onChange={enabled => patch({ enabled })}/>
    <div className="imperial-memento-control-grid"><label>Bedtime reminder<input type="time" value={item.time} onChange={event => patch({ time: event.target.value })}/></label><label>Wind-down reminder<input type="number" min="5" max="240" step="5" value={item.windDownMinutes} onChange={event => patch({ windDownMinutes: Number(event.target.value) || 30 })}/></label><label>Snooze · minutes<input type="number" min="1" max="180" value={item.snoozeMinutes} onChange={event => patch({ snoozeMinutes: Number(event.target.value) || 10 })}/></label><label>Wording<input maxLength="180" value={item.wording} onChange={event => patch({ wording: event.target.value })}/></label></div>
    <DayChoices value={item.days} onChange={days => patch({ days })}/><ConfigToggle label="Optional wind-down reminder" checked={item.windDownEnabled} onChange={windDownEnabled => patch({ windDownEnabled })}/><ConfigToggle label="Respect quiet hours" checked={item.quietHours} onChange={quietHours => patch({ quietHours })}/>
    <div className="imperial-inline-actions"><button type="button" className="gold-button" onClick={() => go('Nocturne')}><Moon size={14}/>Open Nocturne</button><button type="button" className="outline-button" onClick={() => patch({ skippedDay: skippedTonight?'':today })}>{skippedTonight?'Undo tonight’s skip':'Skip tonight'}</button><button type="button" className="outline-button" onClick={() => patch({ enabled: false })}>Disable reminders</button><button type="button" className="imperial-preview-link" onClick={()=>{if(!window.confirm('Reset only Nocturne reminder preferences? Your playlists, player settings and sleep timer preferences will remain.'))return;const defaults=defaultImperialDayConfig().nocturne;patch(defaults);}}>Reset reminder preferences</button></div><SaveChanges onSave={onSaveChanges}/>
  </section>;
}

const sectionLabels = { discipline:'DISCIPLINA', forge:'THE FORGE', trading:'TRADING', finance:'FINANCIAL TELEMETRY', objectives:'PERSONAL OBJECTIVES', reflection:'PHILOSOPHY & REFLECTION' };
function ReportSection({ section, report }) {
  const data = report.sections[section];
  if (!data) return null;
  const kgAndLb = value => `${Number(value).toFixed(1)} kg / ${(Number(value) * 2.2046226218).toFixed(1)} lb`;
  const rows = section === 'discipline' ? [['Completed habit entries',data.completedHabitEntries],['Scheduled commitments',data.scheduledCommitments],['Completed commitments',data.completedCommitments],['Remaining commitments',data.remainingCommitments],['Days with recorded activity',`${data.activeDays} / ${data.availableDays}`]]
    : section === 'forge' ? [['Completed workouts',data.completedWorkouts],['Planned workout days',data.plannedWorkoutDays],['Recorded weighted sets',data.strengthEntries]]
    : section === 'trading' ? [...data.groups.flatMap(item => [[`${item.currency} trades`,item.tradeCount],[`${item.currency} win rate`,item.winRate == null ? 'Not enough result data' : `${(item.winRate*100).toFixed(1)}%`],[`${item.currency} recorded P/L`,item.pnlCount ? item.recordedPnl.toFixed(2) : 'Not recorded'],[`${item.currency} performance in R`,item.rCount ? item.realizedR.toFixed(2) : 'Not recorded']]), ['Rule adherence',data.ruleAdherence.evaluatedTrades ? `${data.ruleAdherence.respected} respected · ${data.ruleAdherence.broken} broken` : 'Not recorded'], ['Checklist',data.ruleAdherence.checklistEvaluated ? `${data.ruleAdherence.checklistFollowed} followed · ${data.ruleAdherence.checklistSkipped} skipped` : 'Not recorded']]
    : section === 'finance' ? data.currencies.flatMap(item => [[`${item.currency} payouts received`,item.payouts.toFixed(2)],[`${item.currency} expenses`,item.expenses.toFixed(2)],[`${item.currency} evaluation spending`,item.evaluationSpending.toFixed(2)]])
    : section === 'objectives' ? [['Goals with recorded values',data.trackedGoals.length],['Completed milestones',data.completedMilestones],['Reading records',data.readingItems],['Vision Board items',data.visionBoardItems],...(data.academy?[['Academy chapters reviewed',`${data.academy.reviewedChapters} / ${data.academy.activeChapters}`],['Academy research entries',data.academy.researchEntries]]:[])]
    : [['MEMENTO reflections',data.mementoCount],['AUREA personal codes revealed',data.aureaCodes.length]];
  return <article className="imperial-report-section"><div><span className="eyebrow">{sectionLabels[section]}</span>{data.note && <small>{data.note}</small>}</div><dl>{rows.map(([label,value],index)=><div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{section==='discipline' && data.scheduledCommitments>0 && <div className="imperial-report-progress"><span>Recorded commitment completion · {Math.round(data.completedCommitments/data.scheduledCommitments*100)}%</span><progress max={data.scheduledCommitments} value={Math.min(data.scheduledCommitments,data.completedCommitments)}/></div>}{section==='forge' && <div className="imperial-report-detail-list">{data.strengthProgression?.map(item=><small key={item.id}>{item.name}: {kgAndLb(item.firstKg)} → {kgAndLb(item.lastKg)} · change {item.changeKg >= 0 ? '+' : ''}{item.changeKg.toFixed(1)} kg</small>)}{data.personalRecords?.map(item=><small key={`pr-${item.id}`}><strong>Recorded personal best:</strong> {item.name} · {kgAndLb(item.weightKg)}</small>)}{data.bodyweightProgression && <small>Bodyweight entries: {data.bodyweightProgression.entries} · {kgAndLb(data.bodyweightProgression.firstKg)} → {kgAndLb(data.bodyweightProgression.lastKg)}</small>}{!data.strengthProgression?.length && !data.bodyweightProgression && <small>No completed strength or bodyweight progression was recorded in this period.</small>}</div>}{section==='trading' && <div className="imperial-report-detail-list">{[['Strategy',data.strategyGroups],['Tag',data.tagGroups]].map(([title,items])=><section key={title}><strong>{title} breakdown</strong>{items?.length?items.map((item,index)=><small key={`${item.currency}-${item.label}-${index}`}>{item.label} · {item.currency} · {item.tradeCount} trades{item.pnlCount ? ` · recorded P/L ${item.recordedPnl.toFixed(2)}` : ' · P/L not recorded'}{item.rCount ? ` · ${item.realizedR.toFixed(2)} R` : ''}</small>):<small>No {title.toLowerCase()} classification was recorded.</small>}</section>)}</div>}{section==='objectives' && data.trackedGoals.map(goal=>{const numeric=Number(goal.current),target=Number(goal.target),progress=Number.isFinite(numeric)&&Number.isFinite(target)&&target>0;return <div className="imperial-report-goal" key={goal.id}><small>{goal.title}: {goal.current} / {goal.target} {goal.unit}</small>{progress&&<progress max={target} value={Math.max(0,Math.min(target,numeric))}/>}</div>})}{section==='objectives'&&data.nextWeekPriorities&&<p className="imperial-report-priorities"><strong>Next week’s priorities</strong><br/>{data.nextWeekPriorities}</p>}{section==='reflection' && data.aureaCodes.map((code,index)=><blockquote key={index}>{code}</blockquote>)}</article>;
}

function DispatchSection({ model, research, config, update, onSaveChanges, syncStatus }) {
  const [report,setReport] = useState(null);
  const [revealed,setRevealed] = useState({});
  const today = localDateParts(new Date(), config.dispatch.timezoneMode === 'fixed' ? config.dispatch.timezone : '').dayKey;
  const [range,setRange] = useState(() => dateRangeForWeek(today));
  const order = config.dispatch.sectionOrder;
  const generate = () => {
    const built = buildWeeklyDispatch(model, { ...range, accountName: model.name, sections: config.dispatch.sections, syncStatus, research });
    setReport(built);
    update(current => { const nextConfig = normalizeImperialDayConfig(current.imperialDay); return { ...current, imperialDay: { ...nextConfig, dispatch: { ...nextConfig.dispatch, reports: [built, ...nextConfig.dispatch.reports] } } }; });
  };
  const moveSection = (section, offset) => { const index=order.indexOf(section), target=index+offset; if(target<0||target>=order.length)return; const next=[...order]; [next[index],next[target]]=[next[target],next[index]]; update(current=>{const cfg=normalizeImperialDayConfig(current.imperialDay); return { ...current, imperialDay:{...cfg,dispatch:{...cfg.dispatch,sectionOrder:next}}};}); };
  const setDispatch = change => update(current=>{const cfg=normalizeImperialDayConfig(current.imperialDay);return{...current,imperialDay:{...cfg,dispatch:{...cfg.dispatch,...change}}};});
  return <section className="imperial-day-section"><div className="imperial-section-intro"><span className="eyebrow">THE IMPERIAL DISPATCH · MASTER YOUR PROGRESS</span><h2>{config.dispatch.heading}</h2><p>Deterministic summaries from your saved records. Missing information remains missing; payout income and trading P/L are reported separately.</p></div>
    <ConfigToggle label="Enable weekly report schedule" detail="A report can be generated now; automatic delivery is not operational." checked={config.dispatch.enabled} onChange={enabled => setDispatch({ enabled })}/>
    <div className="imperial-memento-control-grid"><label>Delivery day<select value={config.dispatch.day} onChange={event => setDispatch({ day:Number(event.target.value) })}>{days.map(([key,label,value])=><option key={key} value={value}>{label}</option>)}</select></label><label>Delivery time<input type="time" value={config.dispatch.time} onChange={event => setDispatch({ time:event.target.value })}/></label><label>Report heading<input maxLength="120" value={config.dispatch.heading} onChange={event => setDispatch({ heading:event.target.value })}/></label><label>Notification wording<input maxLength="180" value={config.dispatch.notificationWording || ''} onChange={event => setDispatch({ notificationWording:event.target.value })} placeholder="Your weekly report is ready."/></label><label>Closing maxim<input maxLength="300" value={config.dispatch.closing} onChange={event => setDispatch({ closing:event.target.value })}/></label><label>Schedule timezone<select value={config.dispatch.timezoneMode} onChange={event=>setDispatch({timezoneMode:event.target.value})}><option value="device">Device local time</option><option value="fixed">Fixed IANA timezone</option></select></label>{config.dispatch.timezoneMode==='fixed'&&<label>Fixed timezone<input value={config.dispatch.timezone} onChange={event=>setDispatch({timezone:event.target.value})} placeholder="America/Los_Angeles"/></label>}</div>
    <div className="imperial-report-options"><span className="eyebrow">INCLUDED SECTIONS · REORDERABLE</span>{order.map((section,index)=><article key={section}><ConfigToggle label={sectionLabels[section]} checked={config.dispatch.sections[section]} onChange={value=>setDispatch({sections:{...config.dispatch.sections,[section]:value}})}/><div><button type="button" className="small-icon" aria-label="Move report section up" disabled={!index} onClick={()=>moveSection(section,-1)}><ChevronUp size={14}/></button><button type="button" className="small-icon" aria-label="Move report section down" disabled={index===order.length-1} onClick={()=>moveSection(section,1)}><ChevronDown size={14}/></button></div></article>)}</div>
    <button type="button" className="imperial-preview-link" onClick={()=>{if(!window.confirm('Reset report scheduling and presentation preferences? Saved report snapshots will remain.'))return;const defaults=defaultImperialDayConfig().dispatch;setDispatch({...defaults,reports:config.dispatch.reports});}}>Reset report preferences</button>
    <ConfigToggle label="Hide financial information by default" checked={config.dispatch.hideFinancialByDefault} onChange={hideFinancialByDefault=>setDispatch({hideFinancialByDefault})}/><ConfigToggle label="Hide trading information by default" checked={config.dispatch.hideTradingByDefault} onChange={hideTradingByDefault=>setDispatch({hideTradingByDefault})}/>
    <div className="imperial-report-generate"><label>Week from<input type="date" value={range.startDate} onChange={event=>setRange(current=>({...current,startDate:event.target.value}))}/></label><label>Through<input type="date" value={range.endDate} onChange={event=>setRange(current=>({...current,endDate:event.target.value}))}/></label><button type="button" className="gold-button" onClick={generate}><ChartNoAxesCombined size={14}/>Generate report</button></div>
    {report && <section className="panel imperial-dispatch-preview"><div className="imperial-subheading"><div><span className="eyebrow">{report.accountName || 'PERSONAL'} · {report.startDate} — {report.endDate}</span><h3>{config.dispatch.heading}</h3></div><span className="imperial-status-chip">Saved snapshot</span></div>{report.synchronizationWarning&&<p className="imperial-caveat">{report.synchronizationWarning}</p>}<div className="imperial-dispatch-highlights"><article><span className="eyebrow">RECORDED VICTORIES</span>{report.sections.discipline.completedCommitments>0&&<small>{report.sections.discipline.completedCommitments} commitments completed</small>}{report.sections.forge.completedWorkouts>0&&<small>{report.sections.forge.completedWorkouts} workouts completed</small>}{report.sections.reflection.mementoCount>0&&<small>{report.sections.reflection.mementoCount} reflections completed</small>}{report.sections.reflection.aureaCodes.length>0&&<small>{report.sections.reflection.aureaCodes.length} personal codes revealed</small>}{!report.sections.discipline.completedCommitments&&!report.sections.forge.completedWorkouts&&!report.sections.reflection.mementoCount&&!report.sections.reflection.aureaCodes.length&&<small>No completed actions were recorded for this period.</small>}</article><article><span className="eyebrow">REQUIRES ATTENTION</span>{report.sections.discipline.remainingCommitments>0&&<small>{report.sections.discipline.remainingCommitments} scheduled commitments remain incomplete</small>}{report.sections.forge.plannedWorkoutDays>report.sections.forge.completedWorkouts&&<small>{report.sections.forge.plannedWorkoutDays-report.sections.forge.completedWorkouts} planned workout day(s) without a completed session recorded</small>}{!report.sections.discipline.remainingCommitments&&report.sections.forge.plannedWorkoutDays<=report.sections.forge.completedWorkouts&&<small>No scheduled items are marked incomplete in the available records.</small>}</article></div>{order.filter(section=>config.dispatch.sections[section]).map(section=>{
      const hidden = section==='finance'&&config.dispatch.hideFinancialByDefault || section==='trading'&&config.dispatch.hideTradingByDefault;
      return hidden&&!revealed[section] ? <div className="imperial-sensitive-report" key={section}><span>{sectionLabels[section]} is hidden by your report preference.</span><button type="button" className="outline-button" onClick={()=>setRevealed(current=>({...current,[section]:true}))}>Reveal for this view</button></div> : <ReportSection key={section} section={section} report={report}/>;
    })}{config.dispatch.closing&&<p>{config.dispatch.closing}</p>}</section>}
    <section className="panel imperial-report-history"><div className="eyebrow">PREVIOUS REPORTS</div>{config.dispatch.reports.length ? config.dispatch.reports.map(item=><article key={item.id}><button type="button" className="outline-button" onClick={()=>setReport(item)}>{item.startDate} — {item.endDate} · {item.accountName || 'Report'}</button><button type="button" className="small-icon danger" aria-label="Remove saved report" onClick={()=>{if(window.confirm('Remove this saved report snapshot? Original workspace records will remain unchanged.'))setDispatch({reports:config.dispatch.reports.filter(reportItem=>reportItem.id!==item.id)});}}><Trash2 size={14}/></button></article>) : <p className="imperial-empty">No saved reports yet.</p>}</section><SaveChanges onSave={onSaveChanges}/>
  </section>;
}

export function NotificationCommandPanel({ config, aurea, update, updateAurea, onSaveChanges, userId, onNavigate, onSelectSection }) {
  const [status,setStatus] = useState(() => notificationCapabilityStatus());
  const [preview,setPreview] = useState('');
  const [lastLocalTest,setLastLocalTest] = useState('');
  const devicePreferenceKey = userId ? `imperium-notification-device:${userId}` : '';
  const [devicePreferences,setDevicePreferences] = useState(() => {
    try { return normalizeDeviceNotificationPreferences(JSON.parse(devicePreferenceKey ? localStorage.getItem(devicePreferenceKey) || '{}' : '{}')); } catch { return normalizeDeviceNotificationPreferences({}); }
  });
  useEffect(() => {
    try { setDevicePreferences(normalizeDeviceNotificationPreferences(JSON.parse(devicePreferenceKey ? localStorage.getItem(devicePreferenceKey) || '{}' : '{}'))); }
    catch { setDevicePreferences(normalizeDeviceNotificationPreferences({})); }
  }, [devicePreferenceKey]);
  const refreshed = () => setStatus(notificationCapabilityStatus());
  async function requestPermission() {
    if (!globalThis.Notification?.requestPermission) return;
    try { await globalThis.Notification.requestPermission(); } catch {}
    refreshed();
  }
  const patchAureaNotification = change => updateAurea(current=>({...current,notification:{...current.notification,...change}}));
  const patch = change => {
    update(current=>({...current,...change}));
    if (change.privacy) patchAureaNotification({ privacy: change.privacy === 'personalized' ? 'full' : 'discreet' });
    if (change.quietHours) patchAureaNotification({ quietStart: change.quietHours.start, quietEnd: change.quietHours.end });
  };
  function setDevicePreference(category, enabled) {
    const next = normalizeDeviceNotificationPreferences({ ...devicePreferences, [category]: enabled });
    setDevicePreferences(next);
    try { if (devicePreferenceKey) localStorage.setItem(devicePreferenceKey, JSON.stringify(next)); } catch {}
  }
  async function testLocalNotification() {
    if (!globalThis.Notification || Notification.permission !== 'granted') return;
    try {
      const registration = await navigator.serviceWorker?.ready;
      if (registration?.showNotification) await registration.showNotification('IMPERIUM · Notification check', { body:'This confirms a local device notification only. Push delivery is not configured.', tag:'imperium-local-notification-check', renotify:false, icon:'/imperium-icon.svg' });
      else new Notification('IMPERIUM · Notification check', { body:'This confirms a local device notification only. Push delivery is not configured.' });
      setLastLocalTest(new Date().toLocaleString());
    } catch { setLastLocalTest('Local notification could not be displayed.'); }
  }
  const rows = [
    { key:'aurea', name:'AUREA', section:'Personalization', detail:aurea.notification.enabled ? `Enabled · ${aurea.notification.time} · ${aurea.notification.days.map(value=>days.find(entry=>entry[2]===value)?.[1]).filter(Boolean).join(', ')}` : 'Disabled', wording:aurea.notification.wording || 'Your daily ritual is ready.', privacyMode:aurea.notification.privacy==='full'?'personalized':'discreet', action:()=>patchAureaNotification({enabled:!aurea.notification.enabled}) },
    { key:'discipline', name:'DISCIPLINA', section:'DISCIPLINA', detail:config.discipline.enabled ? `${config.discipline.reminders.filter(item=>item.enabled).length} active schedules` : 'Disabled', wording:'Your commitments are waiting.', privacyMode:config.discipline.privacyMode, action:()=>patch({discipline:{...config.discipline,enabled:!config.discipline.enabled}}) },
    { key:'forge', name:'THE FORGE', section:'THE FORGE', detail:config.forge.enabled ? `${config.forge.reminders.filter(item=>item.enabled).length} active schedules` : 'Disabled', wording:'Your planned training session is approaching.', privacyMode:config.forge.privacyMode, action:()=>patch({forge:{...config.forge,enabled:!config.forge.enabled}}) },
    { key:'memento', name:'MEMENTO', section:'MEMENTO', detail:config.memento.enabled ? `Enabled · ${config.memento.time}` : 'Disabled', wording:config.memento.notificationWording, privacyMode:config.memento.privacyMode, action:()=>patch({memento:{...config.memento,enabled:!config.memento.enabled}}) },
    { key:'nocturne', name:'NOCTURNE', section:'NOCTURNE', detail:config.nocturne.enabled ? `Enabled · ${config.nocturne.time}` : 'Disabled', wording:config.nocturne.wording, privacyMode:config.nocturne.privacyMode, action:()=>patch({nocturne:{...config.nocturne,enabled:!config.nocturne.enabled}}) },
    { key:'dispatch', name:'IMPERIAL DISPATCH', section:'IMPERIAL DISPATCH', detail:config.dispatch.enabled ? `Enabled · ${config.dispatch.time}` : 'Disabled', wording:config.dispatch.notificationWording, privacyMode:config.dispatch.privacyMode, action:()=>patch({dispatch:{...config.dispatch,enabled:!config.dispatch.enabled}}) },
  ];
  const updatePrivacy = (row, privacyMode) => row.key==='aurea'
    ? patchAureaNotification({ privacy: privacyMode==='personalized'?'full':'discreet' })
    : patch({ [row.key]: { ...config[row.key], privacyMode } });
  const manageSchedule = row => {
    if (row.key==='aurea') {
      onNavigate?.('Personalization');
      setTimeout(()=>document.getElementById('aurea-settings')?.scrollIntoView({behavior:'smooth',block:'start'}),180);
    } else onSelectSection?.(row.section);
  };
  return <section className="imperial-day-section"><div className="imperial-section-intro"><span className="eyebrow">UNIFIED NOTIFICATION COMMAND</span><h2>One place for every reminder.</h2><p>Preferences are saved per account. OS permission and server delivery are separate states.</p></div>
    <div className="imperial-notification-status"><article><ShieldCheck size={18}/><span><strong>Browser support</strong><small>{status.supported && status.serviceWorker && status.pushManager ? 'Web Push APIs available' : status.summary}</small></span></article><article><Bell size={18}/><span><strong>Permission</strong><small>{status.permission}</small></span></article><article><CalendarClock size={18}/><span><strong>Device subscription</strong><small>Not registered · no VAPID configuration</small></span></article><article><X size={18}/><span><strong>Delivery infrastructure</strong><small>Not configured · no scheduled push jobs are active</small></span></article><article><Clock3 size={18}/><span><strong>Last local notification test</strong><small>{lastLocalTest || 'No local test performed'}</small></span></article></div>
    <div className="imperial-inline-actions"><button type="button" className="outline-button" onClick={requestPermission} disabled={!status.supported || status.permission!=='default'}>{status.permission==='denied'?'Permission blocked in browser settings':'Request browser permission'}</button><button type="button" className="outline-button" onClick={testLocalNotification} disabled={!status.supported || status.permission!=='granted'}>Test local notification</button><button type="button" className="outline-button" onClick={refreshed}>Refresh status</button></div>
    <p className="imperial-caveat">Permission is requested only after this button is pressed. Granting it does not subscribe this device or make reminders operational. iPhone Web Push requires an installed Home Screen web app on a supported iOS version.</p>
    <div className="imperial-notification-list">{rows.map(row=><article key={row.key}><span className="imperial-notification-brand"><BellRing size={15}/>{row.name}</span><span>{row.detail}</span><div className="imperial-notification-actions"><button type="button" className="outline-button" onClick={row.action}>{row.detail.toLowerCase().startsWith('disabled')?'Enable':'Disable'}</button><label className="imperial-device-preference"><input type="checkbox" checked={devicePreferences[row.key]===true} onChange={event=>setDevicePreference(row.key,event.target.checked)}/><span>On this device · local preference</span></label><label className="imperial-notification-privacy">Privacy<select value={row.privacyMode} onChange={event=>updatePrivacy(row,event.target.value)}>{row.key!=='aurea'&&<option value="inherit">Use overall setting</option>}<option value="discreet">Discreet</option><option value="personalized">Personalized</option></select></label><button type="button" className="imperial-preview-link" onClick={()=>manageSchedule(row)}>Manage</button><button type="button" className="imperial-preview-link" onClick={()=>setPreview(preview===row.key?'':row.key)}>Preview</button></div>{preview===row.key&&<p className="imperial-notification-preview"><strong>IMPERIUM · {row.name}</strong><br/>{config.privacy==='discreet'||row.privacyMode==='discreet'||(row.key==='aurea'&&row.privacyMode!=='personalized')?'Your daily ritual is ready.':row.wording}</p>}</article>)}</div>
    <section className="panel imperial-quiet-hours"><div className="imperial-subheading"><div><span className="eyebrow">PRIVACY & DELIVERY PREFERENCES</span><h3>Keep reminders considerate</h3></div></div><label>Lock-screen wording<select value={config.privacy} onChange={event=>patch({privacy:event.target.value})}><option value="discreet">Discreet · generic wording</option><option value="personalized">Personalized · user-approved wording</option></select></label><label>Schedule timezone<select value={config.timezoneMode} onChange={event=>patch({timezoneMode:event.target.value})}><option value="device">Use each device’s local timezone</option><option value="fixed">Use a fixed IANA timezone</option></select></label>{config.timezoneMode==='fixed'&&<label>Fixed timezone<input value={config.timezone} onChange={event=>patch({timezone:event.target.value})} placeholder="America/Los_Angeles"/></label>}<ConfigToggle label="Quiet hours" checked={config.quietHours.enabled} onChange={enabled=>patch({quietHours:{...config.quietHours,enabled}})}/><div className="imperial-field-grid"><label>Quiet from<input type="time" value={config.quietHours.start} onChange={event=>patch({quietHours:{...config.quietHours,start:event.target.value}})}/></label><label>Quiet until<input type="time" value={config.quietHours.end} onChange={event=>patch({quietHours:{...config.quietHours,end:event.target.value}})}/></label></div><button type="button" className="imperial-preview-link" onClick={()=>{if(!window.confirm('Reset only shared privacy and quiet-hour preferences? Category schedules remain unchanged.'))return;patch({privacy:'discreet',quietHours:defaultImperialDayConfig().quietHours});}}>Reset privacy preferences</button>
      <p>Financial amounts, trading performance, journal text, research, credentials and private audio URLs are never suitable for push payloads. Quiet-hour checks and duplicate prevention require the server scheduler.</p></section>
    <SaveChanges onSave={onSaveChanges}/>
  </section>;
}

export function ImperialDay({ model, research = [], updateModel, go, onSaveChanges, player, initialTab = '', onTabChange, userId, saveStatus = 'unknown' }) {
  const config = normalizeImperialDayConfig(model.imperialDay || defaultImperialDayConfig());
  const [tab,setTab] = useState(tabs.some(([name])=>name===initialTab)?initialTab:'Overview');
  useEffect(() => { if (tabs.some(([name])=>name===initialTab)) setTab(initialTab); }, [initialTab]);
  const changeTab = name => { setTab(name); onTabChange?.(name); };
  const update = change => updateModel(current => ({ ...current, imperialDay: normalizeImperialDayConfig(typeof change === 'function' ? change(normalizeImperialDayConfig(current.imperialDay)) : { ...normalizeImperialDayConfig(current.imperialDay), ...change }) }));
  const today = localDateParts(new Date(), config.timezoneMode === 'fixed' ? config.timezone : '').dayKey;
  const summary = dailyHabitSummary(model,today);
  const activeForge = (model.forge?.sessions || []).some(session=>session.status==='active');
  const local = localDateParts(new Date());
  const dashboard = useMemo(()=>[
    {label:'Habit commitments',value:summary.total?`${summary.completed} / ${summary.total}`:'No scheduled habits',icon:Activity},
    {label:'Training',value:activeForge?'Workout in progress':`${(model.forge?.sessions||[]).filter(item=>item.date===today&&item.status==='completed').length} completed today`,icon:Dumbbell},
    {label:'Reflection',value:(model.journal||[]).some(item=>item.kind==='memento'&&item.mementoDay===today)?'Saved today':'Optional',icon:BookOpen},
    {label:'Weekly report',value:config.dispatch.enabled?'Scheduled preference saved':'Manual report available',icon:ChartNoAxesCombined},
  ],[summary.completed,summary.total,activeForge,model.forge?.sessions,model.journal,today,config.dispatch.enabled]);
  const updateAurea = change => updateModel(current => ({ ...current, aurea: typeof change === 'function' ? change(current.aurea) : { ...current.aurea, ...change } }));
  return <><div className="page-heading imperial-day-title"><div className="eyebrow">IMPERIUM MMXXVII · THE IMPERIAL DAY</div><h1>Master your actions. Master your rest.</h1><p>Daily discipline, reflection and recovery, built from your existing account records.</p></div>
    <nav className="imperial-day-tabs" aria-label="Imperial Day sections">{tabs.map(([name,Icon])=><button type="button" key={name} className={tab===name?'active':''} onClick={()=>changeTab(name)}><Icon size={15}/>{name}</button>)}</nav>
    {tab==='Overview'&&<section className="imperial-day-section"><div className="imperial-day-hero"><span className="eyebrow">{model.name || 'YOUR EMPIRE'} · {local.dayKey}</span><h2>The Imperial Day</h2><p>Every reminder is a prompt. Your action remains your own.</p><div className="imperial-day-hero-actions"><button type="button" className="gold-button" onClick={()=>changeTab('MEMENTO')}><BookOpen size={15}/>Begin MEMENTO</button><button type="button" className="outline-button" onClick={()=>changeTab('IMPERIAL DISPATCH')}><ChartNoAxesCombined size={15}/>Review the week</button></div></div><div className="imperial-day-summary-grid">{dashboard.map(({label,value,icon:Icon})=><article key={label}><Icon size={18}/><span><small>{label}</small><strong>{value}</strong></span></article>)}</div><div className="imperial-day-shortcuts">{['DISCIPLINA','THE FORGE','NOCTURNE','Notifications'].map(name=><button type="button" className="outline-button" key={name} onClick={()=>changeTab(name)}>{name}</button>)}</div><p className="imperial-caveat">Push notifications are not configured. These schedules are account preferences; the app does not claim a reminder was delivered.</p></section>}
    {tab==='DISCIPLINA'&&<DisciplinaSection model={model} config={config} update={update} onSaveChanges={onSaveChanges}/>}
    {tab==='THE FORGE'&&<ForgeReminderSection model={model} config={config} update={update} onSaveChanges={onSaveChanges}/>}
    {tab==='MEMENTO'&&<MementoSection model={model} config={config} update={update} onSaveChanges={onSaveChanges} player={player} go={go}/>}
    {tab==='NOCTURNE'&&<NocturneReminderSection config={config} update={update} onSaveChanges={onSaveChanges} go={go}/>}
    {tab==='IMPERIAL DISPATCH'&&<DispatchSection model={model} research={research} config={config} update={update} onSaveChanges={onSaveChanges} syncStatus={saveStatus}/>}
    {tab==='Notifications'&&<NotificationCommandPanel config={config} aurea={model.aurea} update={update} updateAurea={updateAurea} onSaveChanges={onSaveChanges} userId={userId} onNavigate={go} onSelectSection={changeTab}/>}
  </>;
}
