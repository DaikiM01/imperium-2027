import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowRight, Check, ChevronDown, ChevronUp, Copy, Dumbbell, Flame, Heart, Music2, NotebookPen, Pencil, Play, Plus, RotateCcw, Scale, Search, SkipForward, Square, Target, Timer, Trash2, Trophy, X } from 'lucide-react';
import { dayKey } from './data';
import { newId } from './Editor';
import { readPicture } from './storage';
import { playableIds } from './audioModel';
import { PersonalEmblem } from './PersonalExperience';
import {
  FORGE_DAYS, FORGE_DEFAULT_QUOTE, copyForgeDay, createForgeWorkspace, finishForgeWorkout, forgePersonalRecord,
  fromKg, kgToLb, lbToKg, movePhysiqueImage, movePlanExercise, normalizeForgeWorkspace, removePhysiqueImage,
  removePlanExercise, removeStrengthTarget, renameStrengthTarget, resumeForgeWorkout, startForgeWorkout, toKg, updateForgeDay, updateWorkoutSet,
  upsertForgeJournal, upsertPhysiqueImage, upsertPlanExercise, upsertStrengthTarget,
} from './forgeModel.js';

const localDayId = (date = new Date()) => FORGE_DAYS[(date.getDay() + 6) % 7][0];
const blankWeight = value => value == null ? '' : String(Math.round(Number(value) * 100) / 100);
const weight = (kg, unit = 'kg', digits = 1) => kg == null || !Number.isFinite(Number(kg)) ? '—' : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(fromKg(Number(kg), unit))} ${unit}`;
const localDate = value => {
  if (!value) return 'Date not recorded';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(date.valueOf()) ? 'Date not recorded' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
const inputNumber = value => value === '' || value === undefined || value === null ? null : Number.isFinite(Number(value)) ? Number(value) : null;

function ForgeEmblem() {
  return <svg className="forge-emblem" viewBox="0 0 72 72" role="img" aria-label="The Forge Spartan emblem" fill="none">
    <circle cx="36" cy="36" r="32" stroke="#80683e" strokeWidth=".8"/><circle cx="36" cy="36" r="27" stroke="#55462d" strokeWidth=".6" strokeDasharray="1 4"/>
    <path d="M36 10 55 18v17c0 12-7 20-19 27-12-7-19-15-19-27V18l19-8Z" fill="#c5a059" fillOpacity=".035" stroke="#b99b57" strokeWidth="1.2"/>
    <path d="M28 23c2-6 7-9 12-7 3 1 5 4 5 7l8 7-5 4-1 10-7 2-3 8-3-8-8-3 2-9-5-5 5-2v-4Z" fill="#171611" stroke="#d0b779" strokeWidth="1.1" strokeLinejoin="round"/>
    <path d="m30 33 6 2m9-2-4 3m-5 7 5 1" stroke="#c5a059" strokeWidth="1"/>
  </svg>;
}

function WeightInput({ label, valueKg, unit, onCommit, placeholder = 'Not entered' }) {
  const [draft, setDraft] = useState(() => blankWeight(fromKg(valueKg, unit)));
  useEffect(() => setDraft(blankWeight(fromKg(valueKg, unit))), [valueKg, unit]);
  return <label className="forge-field">{label} · {unit}<input aria-label={`${label} in ${unit}`} type="number" min="0" step="0.1" value={draft} placeholder={placeholder} onChange={event => setDraft(event.target.value)} onBlur={() => onCommit(draft === '' ? null : toKg(draft, unit))}/></label>;
}

function ExerciseEditor({ exercise, unit, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => ({
    id: exercise?.id || '', name: exercise?.name || '', setCount: exercise?.setCount ?? 3, reps: exercise?.reps ?? 8,
    workingWeight: blankWeight(fromKg(exercise?.workingWeightKg, unit)), restSeconds: exercise?.restSeconds ?? '', notes: exercise?.notes || '',
  }));
  const field = (name, value) => setDraft(current => ({ ...current, [name]: value }));
  return <form className="forge-exercise-form" onSubmit={event => {
    event.preventDefault();
    onSave({ id: draft.id || newId(), name: draft.name.trim(), setCount: Number(draft.setCount), reps: Number(draft.reps),
      workingWeightKg: draft.workingWeight === '' ? null : toKg(draft.workingWeight, unit),
      restSeconds: draft.restSeconds === '' ? null : Number(draft.restSeconds), notes: draft.notes });
  }}>
    <label className="forge-field forge-field-wide">Exercise name<input required maxLength="90" value={draft.name} onChange={event => field('name', event.target.value)} placeholder="e.g. Barbell squat"/></label>
    <label className="forge-field">Planned sets<input required type="number" min="1" max="50" value={draft.setCount} onChange={event => field('setCount', event.target.value)}/></label>
    <label className="forge-field">Planned reps<input required type="number" min="1" max="500" value={draft.reps} onChange={event => field('reps', event.target.value)}/></label>
    <label className="forge-field">Planned weight · {unit}<input type="number" min="0" step="0.1" value={draft.workingWeight} onChange={event => field('workingWeight', event.target.value)} placeholder="Optional"/></label>
    <label className="forge-field">Rest · seconds<input type="number" min="1" max="7200" value={draft.restSeconds} onChange={event => field('restSeconds', event.target.value)} placeholder="Optional"/></label>
    <label className="forge-field forge-field-wide">Exercise notes<textarea rows="2" value={draft.notes} onChange={event => field('notes', event.target.value)} placeholder="Optional cues or notes"/></label>
    <div className="forge-form-actions"><button className="gold-button" type="submit"><Check size={15}/>{exercise ? 'Save exercise' : 'Add exercise'}</button><button className="text-link" type="button" onClick={onCancel}>Cancel</button></div>
  </form>;
}

function SetEntry({ set, sessionId, exerciseId, unit, updateModel, startRest }) {
  const [actualWeight, setActualWeight] = useState(blankWeight(fromKg(set.actualWeightKg, unit)));
  const [actualReps, setActualReps] = useState(set.actualReps == null ? '' : String(set.actualReps));
  useEffect(() => { setActualWeight(blankWeight(fromKg(set.actualWeightKg, unit))); setActualReps(set.actualReps == null ? '' : String(set.actualReps)); }, [set.actualWeightKg, set.actualReps, unit]);
  const save = patch => updateModel(current => ({ ...current, forge: updateWorkoutSet(current.forge, sessionId, exerciseId, set.id, patch) }));
  const patchValues = () => ({ actualWeightKg: actualWeight === '' ? null : toKg(actualWeight, unit), actualReps: inputNumber(actualReps) });
  return <div className={'forge-set-row ' + (set.completed ? 'is-complete' : '')}>
    <strong className="forge-set-number">Set {set.number}</strong>
    <label>Actual weight · {unit}<input aria-label={`Set ${set.number} actual weight in ${unit}`} type="number" min="0" step="0.1" value={actualWeight} onChange={event => setActualWeight(event.target.value)} onBlur={() => save(patchValues())}/></label>
    <label>Actual reps<input aria-label={`Set ${set.number} actual repetitions`} type="number" min="0" step="1" value={actualReps} onChange={event => setActualReps(event.target.value)} onBlur={() => save(patchValues())}/></label>
    <button type="button" className={'forge-set-complete ' + (set.completed ? 'done' : '')} aria-pressed={set.completed}
      onClick={() => { save({ ...patchValues(), completed: !set.completed }); if (!set.completed) startRest(); }}>
      {set.completed ? <><Check size={16}/> Set logged</> : <><Check size={16}/> Complete set</>}
    </button>
  </div>;
}

function StrengthCard({ item, forge, unit, updateForge }) {
  const [slider, setSlider] = useState(() => fromKg(item.currentKg, unit) ?? 0);
  const [nameEditing, setNameEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(item.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const record = forgePersonalRecord(forge, item.exerciseId);
  useEffect(() => setSlider(fromKg(item.currentKg, unit) ?? 0), [item.currentKg, unit]);
  useEffect(() => setNameDraft(item.name), [item.name]);
  const save = patch => updateForge(current => upsertStrengthTarget(current, { ...item, ...patch }));
  const increment = Number(item.incrementKg) > 0 ? Number(item.incrementKg) : 2.5;
  const currentInUnit = fromKg(item.currentKg, unit) ?? 0;
  const minInUnit = fromKg(item.rangeMinKg ?? 0, unit) ?? 0;
  const maxInUnit = Math.max(minInUnit + 1, fromKg(item.rangeMaxKg ?? 250, unit) ?? 250);
  const stepInUnit = Math.max(.1, fromKg(increment, unit) ?? increment);
  const progress = item.currentKg != null && item.targetKg > 0 ? Math.min(100, Math.max(0, item.currentKg / item.targetKg * 100)) : null;
  return <article className="forge-strength-card">
    <div className="forge-strength-head"><div><span className="forge-micro-label">STRENGTH ASCENSION</span><h3>{item.name}</h3></div>
      <div className="forge-strength-actions">
        <button type="button" className="forge-quiet-button" aria-label={`Edit ${item.name} strength tracker`} onClick={() => { setNameDraft(item.name); setNameEditing(value => !value); setConfirmDelete(false); }}><Pencil size={15}/></button>
        {confirmDelete ? <><button type="button" className="forge-confirm-remove" onClick={() => updateForge(current => removeStrengthTarget(current, item.id))}>Confirm remove</button><button type="button" className="forge-quiet-button" aria-label={`Cancel removing ${item.name}`} onClick={() => setConfirmDelete(false)}><X size={15}/></button></> :
          <button type="button" className="forge-quiet-button danger" aria-label={`Remove ${item.name} strength tracker`} onClick={() => { setConfirmDelete(true); setNameEditing(false); }}><Trash2 size={15}/></button>}
      </div>
    </div>
    {nameEditing && <form className="forge-strength-name-edit" onSubmit={event => { event.preventDefault(); const nextName = nameDraft.trim(); if (!nextName) return; updateForge(current => renameStrengthTarget(current, item.id, nextName)); setNameEditing(false); }}>
      <label className="forge-field">Exercise name<input autoComplete="off" maxLength="90" value={nameDraft} onChange={event => setNameDraft(event.target.value)}/></label>
      <div><button type="submit" className="forge-save-name" disabled={!nameDraft.trim() || nameDraft.trim() === item.name}>Save name</button><button type="button" className="forge-quiet-button" onClick={() => { setNameDraft(item.name); setNameEditing(false); }}>Cancel</button></div>
    </form>}
    <div className="forge-strength-record">
      {record ? <span className="forge-pr"><Trophy size={14}/> PR · {weight(record.weightKg, unit)} · {localDate(record.date)}</span> : <small className="forge-muted">No completed workout data for a PR.</small>}
      {confirmDelete && <small role="status">Removing this tracker keeps workout plans, sessions, recorded sets and history.</small>}
    </div>
    <div className="forge-strength-inputs">
      <WeightInput label="Current working weight" valueKg={item.currentKg} unit={unit} onCommit={valueKg => save({ currentKg: valueKg })}/>
      <WeightInput label="Target weight" valueKg={item.targetKg} unit={unit} onCommit={valueKg => save({ targetKg: valueKg })}/>
      <label className="forge-field">Target sets<input type="number" min="1" max="50" value={item.targetSets ?? ''} placeholder="Optional" onChange={event => save({ targetSets: inputNumber(event.target.value) })}/></label>
      <label className="forge-field">Target reps<input type="number" min="1" max="500" value={item.targetReps ?? ''} placeholder="Optional" onChange={event => save({ targetReps: inputNumber(event.target.value) })}/></label>
    </div>
    <div className="forge-weight-pair"><span>Current · {weight(item.currentKg, 'kg')} <i>/</i> {weight(item.currentKg, 'lb')}</span><span>Target · {weight(item.targetKg, 'kg')} <i>/</i> {weight(item.targetKg, 'lb')}</span></div>
    {progress !== null && <div className="forge-target-progress" aria-label={`${Math.round(progress)} percent of strength target`}><i style={{ width: `${progress}%` }}/></div>}
    <div className="forge-slider-row"><button className="forge-stepper" type="button" aria-label={`Decrease ${item.name} working weight`} onClick={() => save({ currentKg: Math.max(Number(item.rangeMinKg || 0), currentInUnit === 0 && item.currentKg == null ? 0 : toKg(Math.max(minInUnit, currentInUnit - stepInUnit), unit)) })}>−</button>
      <input aria-label={`${item.name} working weight slider in ${unit}`} type="range" min={minInUnit} max={maxInUnit} step={stepInUnit} value={Math.max(minInUnit, Math.min(maxInUnit, slider))}
        onChange={event => setSlider(Number(event.target.value))} onPointerUp={() => save({ currentKg: toKg(slider, unit) })} onKeyUp={() => save({ currentKg: toKg(slider, unit) })}/>
      <button className="forge-stepper" type="button" aria-label={`Increase ${item.name} working weight`} onClick={() => save({ currentKg: toKg(Math.min(maxInUnit, currentInUnit + stepInUnit), unit) })}>+</button>
    </div>
    <div className="forge-strength-settings">
      <label>Increment · {unit}<input type="number" min="0.1" step="0.1" value={blankWeight(fromKg(increment, unit))} onChange={event => { const next = inputNumber(event.target.value); if (next > 0) save({ incrementKg: toKg(next, unit) }); }}/></label>
      <label>Slider minimum · {unit}<input type="number" min="0" step="0.1" value={blankWeight(fromKg(item.rangeMinKg ?? 0, unit))} onChange={event => save({ rangeMinKg: toKg(event.target.value, unit) })}/></label>
      <label>Slider maximum · {unit}<input type="number" min="1" step="1" value={blankWeight(fromKg(item.rangeMaxKg ?? 250, unit))} onChange={event => save({ rangeMaxKg: toKg(event.target.value, unit) })}/></label>
    </div>
    <label className="forge-field">Training notes<textarea rows="2" value={item.notes || ''} onChange={event => save({ notes: event.target.value })} placeholder="Optional"/></label>
  </article>;
}

function PhotoForm({ photo, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => ({ id: photo?.id || '', title: photo?.title || '', description: photo?.description || '', picture: photo?.picture || '' }));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const choose = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    try { const picture = await readPicture(file); setDraft(current => ({ ...current, picture })); }
    catch (issue) { setError(issue.message || 'This image could not be opened.'); }
    finally { setBusy(false); event.target.value = ''; }
  };
  return <form className="forge-photo-form" onSubmit={event => { event.preventDefault(); onSave(draft); }}>
    <label className="forge-field">Title<input required maxLength="100" value={draft.title} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))}/></label>
    <label className="forge-field">Optional description<textarea rows="2" maxLength="700" value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))}/></label>
    <label className="outline-button forge-file-label">{photo?.picture ? 'Replace private image' : 'Choose private image'}<input type="file" accept="image/*" onChange={choose}/></label>
    {draft.picture && <img className="forge-photo-preview" src={draft.picture} alt="Private physique motivation preview"/>}
    <p className="forge-muted">Images are reduced to the existing private workspace image format and saved in this authenticated account.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="forge-form-actions"><button className="gold-button" disabled={busy || !draft.picture}><Check size={15}/>{busy ? 'Preparing image…' : 'Save image'}</button><button type="button" className="text-link" onClick={onCancel}>Cancel</button></div>
  </form>;
}

function JournalForm({ entry, sessions, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => ({ id: entry?.id || '', date: entry?.date || dayKey(), title: entry?.title || '', sessionId: entry?.sessionId || '',
    wentWell: entry?.wentWell || '', improve: entry?.improve || '', recovery: entry?.recovery || '', lessons: entry?.lessons || '', nextObjectives: entry?.nextObjectives || '', notes: entry?.notes || '' }));
  const field = (name, value) => setDraft(current => ({ ...current, [name]: value }));
  return <form className="forge-journal-form" onSubmit={event => { event.preventDefault(); onSave(draft); }}>
    <div className="forge-form-grid"><label className="forge-field">Date<input type="date" value={draft.date} onChange={event => field('date', event.target.value)}/></label>
      <label className="forge-field">Title · optional<input maxLength="100" value={draft.title} onChange={event => field('title', event.target.value)} placeholder="Session reflection"/></label>
      <label className="forge-field forge-field-wide">Linked workout · optional<select value={draft.sessionId} onChange={event => field('sessionId', event.target.value)}><option value="">No linked workout</option>{sessions.map(session => <option key={session.id} value={session.id}>{session.title || 'Workout'} · {localDate(session.date)}</option>)}</select></label>
      {[['wentWell','What went well?'],['improve','What needs improvement?'],['recovery','Energy and recovery'],['lessons','Lessons from today'],['nextObjectives','Next session’s objectives'],['notes','General notes']].map(([name,label]) => <label className="forge-field forge-field-wide" key={name}>{label}<textarea rows="2" value={draft[name]} onChange={event => field(name, event.target.value)}/></label>)}
    </div>
    <div className="forge-form-actions"><button className="gold-button"><Check size={15}/>Save reflection</button><button type="button" className="text-link" onClick={onCancel}>Cancel</button></div>
  </form>;
}

export function Forge({ model, updateModel = () => {}, personal = {}, player, go = () => {} }) {
  const forge = normalizeForgeWorkspace(model?.forge || createForgeWorkspace());
  const unit = forge.preferredWeightUnit;
  const [tab, setTab] = useState('Campaign');
  const [selectedDay, setSelectedDay] = useState(localDayId);
  const [exerciseDraft, setExerciseDraft] = useState(null);
  const [expandedExercise, setExpandedExercise] = useState('');
  const [copyTarget, setCopyTarget] = useState('');
  const [photoDraft, setPhotoDraft] = useState(null);
  const [photoDeleteId, setPhotoDeleteId] = useState('');
  const [journalDraft, setJournalDraft] = useState(null);
  const [journalDeleteId, setJournalDeleteId] = useState('');
  const [journalSearch, setJournalSearch] = useState('');
  const [expandedSession, setExpandedSession] = useState('');
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [strengthName, setStrengthName] = useState('');
  const [quoteEditing, setQuoteEditing] = useState(false);
  const [quoteDraft, setQuoteDraft] = useState(forge.quote || FORGE_DEFAULT_QUOTE);
  const [bodyCurrent, setBodyCurrent] = useState(blankWeight(fromKg(forge.bodyweight.currentKg, unit)));
  const [bodyTarget, setBodyTarget] = useState(blankWeight(fromKg(forge.bodyweight.targetKg, unit)));
  const [bodyDate, setBodyDate] = useState(dayKey());
  const [restDuration, setRestDuration] = useState(String(forge.restTimer.durationSeconds));
  const [now, setNow] = useState(Date.now());
  const expiredRef = useRef(null);
  const activeSession = forge.sessions.find(session => session.status === 'active');
  const selectedPlan = forge.weeklyPlan[selectedDay];
  const trainingPlaylist = useMemo(() => playableIds(model?.audio || { tracks: [], playlists: [] }, 'vault-forge'), [model?.audio]);
  const updateForge = transform => updateModel(current => ({ ...current, forge: transform(normalizeForgeWorkspace(current.forge)) }));

  useEffect(() => setQuoteDraft(forge.quote || FORGE_DEFAULT_QUOTE), [forge.quote]);
  useEffect(() => {
    setBodyCurrent(blankWeight(fromKg(forge.bodyweight.currentKg, unit)));
    setBodyTarget(blankWeight(fromKg(forge.bodyweight.targetKg, unit)));
  }, [forge.bodyweight.currentKg, forge.bodyweight.targetKg, unit]);
  useEffect(() => setRestDuration(String(forge.restTimer.durationSeconds)), [forge.restTimer.durationSeconds]);
  useEffect(() => {
    if (!forge.restTimer.deadlineMs) return undefined;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [forge.restTimer.deadlineMs]);
  useEffect(() => {
    const deadline = forge.restTimer.deadlineMs;
    if (!deadline || deadline > now || expiredRef.current === deadline) return;
    expiredRef.current = deadline;
    updateForge(current => ({ ...current, restTimer: { ...current.restTimer, deadlineMs: null, pausedRemainingMs: null } }));
    if (forge.restTimer.soundEnabled) player?.effect?.('achievement');
  }, [forge.restTimer.deadlineMs, forge.restTimer.soundEnabled, now]);

  const remainingMs = forge.restTimer.deadlineMs ? Math.max(0, forge.restTimer.deadlineMs - now) : Math.max(0, Number(forge.restTimer.pausedRemainingMs) || 0);
  const timerRunning = Boolean(forge.restTimer.deadlineMs && remainingMs > 0);
  const timerMinutes = Math.floor(remainingMs / 60000), timerSeconds = Math.floor(remainingMs / 1000) % 60;
  const timeLabel = `${timerMinutes}:${String(timerSeconds).padStart(2, '0')}`;
  const today = dayKey();
  const monday = new Date(); monday.setHours(0,0,0,0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const nextMonday = new Date(monday); nextMonday.setDate(monday.getDate() + 7);
  const inThisWeek = date => { if (!date) return false; const parsed = new Date(`${date}T12:00:00`); return parsed >= monday && parsed < nextMonday; };
  const completedThisWeek = forge.sessions.filter(session => session.status === 'completed' && inThisWeek(session.date));
  const plannedWorkoutDays = Object.values(forge.weeklyPlan).filter(day => !day.isRest && (day.title.trim() || day.exercises.length));
  const consistency = plannedWorkoutDays.length ? Math.min(100, Math.round(completedThisWeek.length / plannedWorkoutDays.length * 100)) : null;
  const personalRecords = forge.strengthTargets.map(target => ({ target, record: forgePersonalRecord(forge, target.exerciseId) })).filter(item => item.record);
  const progressRows = forge.sessions.filter(session => session.status === 'completed').flatMap(session => session.exercises.flatMap(exercise => exercise.sets
    .filter(set => set.completed && set.actualWeightKg != null).map(set => ({ name: exercise.name, date: session.date, kg: set.actualWeightKg })))).sort((a,b) => String(b.date).localeCompare(String(a.date))).slice(0,5);

  const startWorkout = dayId => {
    updateForge(current => startForgeWorkout(current, dayId, dayKey(), Date.now()).forge);
    setTab('Session');
  };
  const setTimerDeadline = (deadlineMs, pausedRemainingMs = null) => updateForge(current => ({ ...current, restTimer: { ...current.restTimer, deadlineMs, pausedRemainingMs } }));
  const startRest = seconds => {
    const duration = Math.max(5, Number(seconds) || Number(forge.restTimer.durationSeconds) || 90);
    setTimerDeadline(Date.now() + duration * 1000, null); setNow(Date.now()); expiredRef.current = null;
  };
  const toggleQuote = () => {
    if (quoteEditing) { updateForge(current => ({ ...current, quote: quoteDraft.trim() || FORGE_DEFAULT_QUOTE })); setQuoteEditing(false); }
    else setQuoteEditing(true);
  };
  const savePhoto = entry => { updateForge(current => upsertPhysiqueImage(current, entry)); setPhotoDraft(null); };
  const saveJournal = entry => { updateForge(current => upsertForgeJournal(current, { ...entry, date: entry.date || dayKey() })); setJournalDraft(null); };
  const sortedJournal = [...forge.journal].sort((a,b) => String(b.date).localeCompare(String(a.date)));
  const orderedSessions = [...forge.sessions].sort((a,b) => String(b.startedAt || b.date || '').localeCompare(String(a.startedAt || a.date || '')));
  const visibleSessions = showAllSessions ? orderedSessions : orderedSessions.slice(0, 8);
  const filteredJournal = sortedJournal.filter(entry => [entry.title,entry.wentWell,entry.improve,entry.recovery,entry.lessons,entry.nextObjectives,entry.notes]
    .some(value => String(value || '').toLowerCase().includes(journalSearch.trim().toLowerCase())));

  return <div className={`forge-page ${personal?.theme === 'phoenix' ? 'theme-phoenix' : ''}`}>
    <header className="forge-hero">
      <ForgeEmblem/>
      <div className="forge-hero-copy"><span className="forge-micro-label">IMPERIUM · PHYSICAL ASCENSION</span><h1>THE FORGE</h1>
        <p className="forge-subtitle">Strength · Discipline · Ascension</p><span className="forge-latin">CORPUS · MENS · VOLUNTAS</span>
        <div className="forge-identity"><PersonalEmblem theme={personal?.theme} size={22}/><span>{personal?.theme === 'phoenix' ? 'The Phoenix' : 'The Chosen One'} · {personal?.name || model?.name || 'Monarch'}</span></div>
      </div>
      <span className="forge-ember" aria-hidden="true"/>
    </header>

    <section className="forge-mantra" aria-label="Personal Forge mantra">
      <div><span className="forge-micro-label">THE FORGE · PERSONAL CODE</span>{quoteEditing
        ? <textarea aria-label="Edit Forge motivational quote" rows="2" maxLength="240" value={quoteDraft} onChange={event => setQuoteDraft(event.target.value)}/>
        : <blockquote>{forge.quote || FORGE_DEFAULT_QUOTE}</blockquote>}</div>
      <button type="button" className="forge-quiet-button" onClick={toggleQuote}><Pencil size={14}/>{quoteEditing ? 'Save quote' : 'Edit quote'}</button>
    </section>

    <section className="forge-overview" aria-label="Training overview">
      <article><span className="forge-micro-label">THIS WEEK</span><strong>{completedThisWeek.length}</strong><small>completed workouts</small></article>
      <article><span className="forge-micro-label">CONSISTENCY</span><strong>{consistency == null ? '—' : `${consistency}%`}</strong><small>{consistency == null ? 'Set a weekly campaign' : `${completedThisWeek.length} of ${plannedWorkoutDays.length} planned days`}</small></article>
      <article><span className="forge-micro-label">PERSONAL RECORDS</span><strong>{personalRecords.length}</strong><small>from completed sessions</small></article>
      <article><span className="forge-micro-label">STRENGTH LOG</span><strong>{progressRows.length}</strong><small>recent recorded sets</small></article>
    </section>

    <section className="forge-rest-setup" aria-label="Rest timer settings">
      <div><span className="forge-micro-label">REST TIMER</span><strong>Ready when you are</strong></div>
      <label className="forge-field">Default rest · seconds<input aria-label="Default rest duration in seconds" type="number" min="5" max="7200" step="5" value={restDuration} onChange={event => setRestDuration(event.target.value)} onBlur={() => updateForge(current => ({ ...current, restTimer: { ...current.restTimer, durationSeconds: Math.max(5, Math.min(7200, Number(restDuration) || 90)) } }))}/></label>
      <label className="forge-rest-sound"><input type="checkbox" checked={forge.restTimer.soundEnabled} onChange={event => updateForge(current => ({ ...current, restTimer: { ...current.restTimer, soundEnabled: event.target.checked } }))}/> Optional completion sound</label>
      <button type="button" className="outline-button" onClick={() => startRest(restDuration)}><Timer size={15}/>Start rest</button>
    </section>

    {remainingMs > 0 && <section className={'forge-rest-live ' + (timerRunning ? 'running' : 'paused')} role="timer" aria-live="off">
      <div><Timer size={18}/><span><strong>REST · {timeLabel}</strong><small>{timerRunning ? 'Timer running' : 'Paused · remaining time is saved'}</small></span></div>
      <button type="button" className="forge-quiet-button" onClick={() => timerRunning ? setTimerDeadline(null, remainingMs) : setTimerDeadline(Date.now() + remainingMs, null)}>{timerRunning ? 'Pause' : 'Resume'}</button>
      <button type="button" className="forge-quiet-button" onClick={() => { setTimerDeadline(null, null); setNow(Date.now()); }}><SkipForward size={14}/> Skip</button>
      <button type="button" className="forge-quiet-button" onClick={() => startRest(forge.restTimer.durationSeconds)}><RotateCcw size={14}/> Restart</button>
    </section>}

    {activeSession && <button type="button" className="forge-active-session" onClick={() => setTab('Session')}><span className="forge-session-live"><i/>WORKOUT IN PROGRESS</span><strong>{activeSession.title || 'Untitled workout'}</strong><span>Resume session <ArrowRight size={15}/></span></button>}

    <nav className="forge-tabs" aria-label="Forge sections">{['Campaign','Session','Strength','Ideal Form','Journal'].map(item => <button key={item} type="button" className={tab === item ? 'active' : ''} aria-current={tab === item ? 'page' : undefined} onClick={() => setTab(item)}>{item}</button>)}</nav>

    {tab === 'Campaign' && <section className="forge-section">
      <div className="forge-section-heading"><div><span className="forge-micro-label">THE WEEKLY CAMPAIGN</span><h2>Your training split</h2></div><div className="forge-heading-actions"><label className="forge-unit-switch">Primary unit<select aria-label="Preferred weight unit" value={unit} onChange={event => updateForge(current => ({ ...current, preferredWeightUnit: event.target.value }))}><option value="kg">Kilograms</option><option value="lb">Pounds</option></select></label>
        <button type="button" className="gold-button" disabled={Boolean(activeSession) || selectedPlan?.isRest} onClick={() => startWorkout(selectedDay)}><Play size={15}/>{activeSession ? 'Workout in progress' : 'Start workout'}</button></div></div>
      <div className="forge-week-tabs" role="tablist" aria-label="Days of the training week">{FORGE_DAYS.map(([id,label]) => {
        const day = forge.weeklyPlan[id], isSelected = selectedDay === id;
        return <button type="button" role="tab" aria-selected={isSelected} className={isSelected ? 'selected' : ''} key={id} onClick={() => { setSelectedDay(id); setExerciseDraft(null); }}>
          <span>{label.slice(0,3)}</span><small>{day.isRest ? 'REST' : day.exercises.length ? `${day.exercises.length} EX` : 'OPEN'}</small>
        </button>;
      })}</div>
      {selectedPlan && <article className="forge-day-panel">
        <div className="forge-day-heading"><div><span className="forge-micro-label">{selectedPlan.label.toUpperCase()} · {selectedPlan.isRest ? 'RECOVERY' : 'TRAINING PLAN'}</span>
          <label className="forge-day-title"><span className="sr-only">Workout title</span><input aria-label={`${selectedPlan.label} workout title`} value={selectedPlan.title} maxLength="90" onChange={event => updateForge(current => updateForgeDay(current, selectedDay, { title: event.target.value }))} placeholder={`${selectedPlan.label} training`}/></label></div>
          <label className="forge-rest-toggle"><input type="checkbox" checked={selectedPlan.isRest} onChange={event => updateForge(current => updateForgeDay(current, selectedDay, { isRest: event.target.checked }))}/> Rest / recovery day</label>
        </div>
        <div className="forge-day-tools"><label className="forge-field">Copy this routine to<select value={copyTarget} onChange={event => setCopyTarget(event.target.value)}><option value="">Choose a day</option>{FORGE_DAYS.filter(([id]) => id !== selectedDay).map(([id,label]) => <option value={id} key={id}>{label}</option>)}</select></label>
          <button type="button" className="outline-button" disabled={!copyTarget} onClick={() => {
            const target = forge.weeklyPlan[copyTarget];
            if (target && (target.title || target.isRest || target.exercises.length) && !window.confirm(`Replace ${target.label}'s current routine with this copy?`)) return;
            updateForge(current => copyForgeDay(current, selectedDay, copyTarget)); setCopyTarget('');
          }}><Copy size={14}/>Copy routine</button>
        </div>
        {!selectedPlan.isRest && <>
          <div className="forge-plan-exercises">{selectedPlan.exercises.map((exercise,index) => <article className="forge-plan-exercise" key={exercise.id}>
    <div className="forge-plan-exercise-head"><button type="button" className="forge-exercise-expand" aria-expanded={expandedExercise === exercise.id} onClick={() => setExpandedExercise(expandedExercise === exercise.id ? '' : exercise.id)}>
              <span className="forge-exercise-order">{String(index + 1).padStart(2,'0')}</span><span><strong>{exercise.name}</strong><small>{exercise.setCount} sets × {exercise.reps} reps · Planned {weight(exercise.workingWeightKg, 'kg')} / {weight(exercise.workingWeightKg, 'lb')}</small></span><ChevronDown size={16}/>
            </button><div className="forge-exercise-actions"><button type="button" className="forge-quiet-button" disabled={!index} aria-label={`Move ${exercise.name} up`} onClick={() => updateForge(current => movePlanExercise(current, selectedDay, exercise.id, -1))}><ChevronUp size={16}/></button><button type="button" className="forge-quiet-button" disabled={index === selectedPlan.exercises.length - 1} aria-label={`Move ${exercise.name} down`} onClick={() => updateForge(current => movePlanExercise(current, selectedDay, exercise.id, 1))}><ChevronDown size={16}/></button><button type="button" className="forge-quiet-button" aria-label={`Duplicate ${exercise.name}`} onClick={() => updateForge(current => upsertPlanExercise(current, selectedDay, { ...exercise, id: newId(), name: `${exercise.name} · copy` }))}><Copy size={15}/></button><button type="button" className="forge-quiet-button" aria-label={`Edit ${exercise.name}`} onClick={() => setExerciseDraft(exercise)}><Pencil size={15}/></button><button type="button" className="forge-quiet-button danger" aria-label={`Remove ${exercise.name}`} onClick={() => window.confirm(`Remove ${exercise.name} from this recurring routine? Historical workouts stay unchanged.`) && updateForge(current => removePlanExercise(current, selectedDay, exercise.id))}><Trash2 size={15}/></button></div></div>
            {expandedExercise === exercise.id && <div className="forge-plan-exercise-detail"><p>{exercise.notes || 'No exercise notes added.'}</p><span>Optional rest · {exercise.restSeconds ? `${exercise.restSeconds} seconds` : 'use the rest timer setting'}</span>
              <button type="button" className="forge-quiet-button" onClick={() => updateForge(current => upsertStrengthTarget(current, { id: exercise.id, exerciseId: exercise.id, name: exercise.name }))}><Target size={14}/>{forge.strengthTargets.some(item => item.exerciseId === exercise.id) ? 'Strength tracker ready' : 'Add to Strength Ascension'}</button>
              <button type="button" className="forge-quiet-button" onClick={() => startRest(exercise.restSeconds || forge.restTimer.durationSeconds)}><Timer size={14}/>Start rest timer</button>
            </div>}
          </article>)}</div>
          {exerciseDraft ? <ExerciseEditor key={exerciseDraft.id || 'new'} exercise={exerciseDraft.id ? exerciseDraft : null} unit={unit} onCancel={() => setExerciseDraft(null)} onSave={entry => { updateForge(current => upsertPlanExercise(current, selectedDay, entry)); setExerciseDraft(null); }}/>
            : <button type="button" className="forge-add-exercise" onClick={() => setExerciseDraft({})}><Plus size={16}/>Add exercise</button>}
        </>}
        {selectedPlan.isRest && <p className="forge-rest-day-note"><Heart size={16}/> Recovery is part of the campaign. Your planned exercises are retained if you switch this day back.</p>}
        {!selectedPlan.isRest && !selectedPlan.exercises.length && <p className="forge-empty-note">This day has no exercises yet. Add only the movements you choose.</p>}
      </article>}
    </section>}

    {tab === 'Session' && <section className="forge-section">
      <div className="forge-section-heading"><div><span className="forge-micro-label">LIVE TRAINING · ACTUAL RESULTS</span><h2>{activeSession?.title || 'Workout session'}</h2></div>
        {!activeSession && <button type="button" className="gold-button" disabled={selectedPlan?.isRest} onClick={() => startWorkout(selectedDay)}><Play size={15}/>Start selected day</button>}
      </div>
      {activeSession ? <article className="forge-session-card">
        <div className="forge-session-summary"><span className="forge-session-live"><i/>IN PROGRESS</span><span>{localDate(activeSession.date)}</span><small>Only values entered below are recorded as actual results.</small></div>
        {!activeSession.exercises.length && <p className="forge-empty-note">This workout began without planned exercises. You can save it as a partial session, or add exercises to the recurring routine first.</p>}
        {activeSession.exercises.map(exercise => <section className="forge-session-exercise" key={exercise.id}>
          <div className="forge-session-exercise-heading"><div><span className="forge-micro-label">PLANNED · {exercise.plannedSets} SETS × {exercise.plannedReps} REPS · {weight(exercise.plannedWeightKg,'kg')} / {weight(exercise.plannedWeightKg,'lb')}</span><h3>{exercise.name}</h3></div><button type="button" className="forge-quiet-button" onClick={() => startRest(exercise.restSeconds || forge.restTimer.durationSeconds)}><Timer size={15}/>Rest timer</button></div>
          <div className="forge-set-list">{exercise.sets.map(set => <SetEntry key={set.id} set={set} sessionId={activeSession.id} exerciseId={exercise.id} unit={unit} updateModel={updateModel} startRest={() => startRest(exercise.restSeconds || forge.restTimer.durationSeconds)}/>)}</div>
        </section>)}
        <div className="forge-session-actions"><button type="button" className="gold-button" disabled={!activeSession.exercises.some(exercise => exercise.sets.some(set => set.completed))} onClick={() => updateForge(current => finishForgeWorkout(current, activeSession.id, 'completed'))}><Check size={15}/>Complete workout</button><button type="button" className="outline-button" onClick={() => updateForge(current => finishForgeWorkout(current, activeSession.id, 'partial'))}><SaveIcon/>Save as partial</button></div>
      </article> : <p className="forge-empty-note">No workout is active. Start the selected day to create a separate session snapshot; later plan edits won’t alter its history.</p>}
      <section className="forge-history"><h3>Workout history</h3>{orderedSessions.length ? <>
        {visibleSessions.map(session => <article className="forge-history-session" key={session.id}>
          <div><button type="button" className="forge-history-toggle" aria-expanded={expandedSession === session.id} onClick={() => setExpandedSession(expandedSession === session.id ? '' : session.id)}><strong>{session.title || 'Workout'}</strong><small>{localDate(session.date)} · {session.status}</small></button>
            {session.status === 'partial' && !activeSession && <button type="button" className="forge-quiet-button" onClick={() => { updateForge(current => resumeForgeWorkout(current, session.id)); setTab('Session'); }}>Resume partial</button>}</div>
          {expandedSession === session.id && <div className="forge-history-detail">{session.exercises.length ? session.exercises.map(exercise => {
            const logged = exercise.sets.filter(set => set.completed || set.actualWeightKg != null || set.actualReps != null);
            return <section key={exercise.id}><strong>{exercise.name}</strong>{logged.length ? <ul>{logged.map(set => <li key={set.id}>Set {set.number}{set.actualWeightKg != null ? ` · ${weight(set.actualWeightKg,'kg')} / ${weight(set.actualWeightKg,'lb')}` : ''}{set.actualReps != null ? ` × ${set.actualReps} reps` : ''}{set.completed ? ' · logged' : ' · in progress'}</li>)}</ul> : <p>No actual sets recorded for this exercise.</p>}</section>;
          }) : <p>No exercises were recorded for this session.</p>}</div>}
        </article>)}
        {orderedSessions.length > 8 && <button type="button" className="outline-button" onClick={() => setShowAllSessions(value => !value)}>{showAllSessions ? 'Show recent sessions' : `Show all ${orderedSessions.length} sessions`}</button>}
      </> : <p className="forge-muted">Completed and partial sessions will appear here after you record them.</p>}</section>
    </section>}

    {tab === 'Strength' && <section className="forge-section">
      <div className="forge-section-heading"><div><span className="forge-micro-label">STRENGTH ASCENSION</span><h2>Measured progression</h2><p>Targets are yours to set. Personal records use completed sessions with entered actual weights.</p></div>
        <label className="forge-unit-switch">Primary unit<select aria-label="Preferred weight unit" value={unit} onChange={event => updateForge(current => ({ ...current, preferredWeightUnit: event.target.value }))}><option value="kg">Kilograms</option><option value="lb">Pounds</option></select></label></div>
      <div className="forge-strength-add"><label className="forge-field">Exercise to track<input value={strengthName} onChange={event => setStrengthName(event.target.value)} maxLength="90" placeholder="e.g. Deadlift"/></label><button type="button" className="gold-button" disabled={!strengthName.trim()} onClick={() => {
        const id = newId(); updateForge(current => upsertStrengthTarget(current, { id, exerciseId: id, name: strengthName.trim() })); setStrengthName('');
      }}><Plus size={15}/>Add strength tracker</button></div>
      {forge.strengthTargets.length ? <div className="forge-strength-grid">{forge.strengthTargets.map(item => <StrengthCard key={item.id} item={item} forge={forge} unit={unit} updateForge={updateForge}/>)}</div>
        : <p className="forge-empty-note">No strength trackers yet. Add one here or attach an exercise from your weekly routine. Empty targets stay unrecorded.</p>}
      {progressRows.length > 0 && <section className="forge-history"><h3>Recent recorded progression</h3><div className="forge-progression-list">{progressRows.map((item,index) => <div key={`${item.date}-${item.name}-${index}`}><span>{item.name}</span><strong>{weight(item.kg,'kg')} / {weight(item.kg,'lb')}</strong><small>{localDate(item.date)}</small></div>)}</div></section>}
    </section>}

    {tab === 'Ideal Form' && <section className="forge-section">
      <div className="forge-section-heading"><div><span className="forge-micro-label">THE IDEAL FORM</span><h2>Physique vision</h2><p>Private inspiration and optional bodyweight records. No targets are required.</p></div><button type="button" className="gold-button" onClick={() => setPhotoDraft({})}><Plus size={15}/>Add image</button></div>
      {photoDraft && <PhotoForm photo={photoDraft.id ? photoDraft : null} onCancel={() => setPhotoDraft(null)} onSave={savePhoto}/>}
      {forge.physiqueImages.length ? <div className="forge-photo-grid">{[...forge.physiqueImages].sort((a,b) => a.order - b.order).map((photo,index) => <article className="forge-photo-card" key={photo.id}>
        {photo.picture ? <img src={photo.picture} alt={photo.title || 'Private physique inspiration'}/> : <div className="forge-photo-placeholder"><Dumbbell size={28}/></div>}
        <div className="forge-photo-copy"><h3>{photo.title || 'Untitled inspiration'}</h3>{photo.description && <p>{photo.description}</p>}
          <div className="forge-photo-actions"><button type="button" className="forge-quiet-button" disabled={!index} onClick={() => updateForge(current => movePhysiqueImage(current, photo.id, -1))} aria-label={`Move ${photo.title} earlier`}><ChevronUp size={15}/></button><button type="button" className="forge-quiet-button" disabled={index === forge.physiqueImages.length - 1} onClick={() => updateForge(current => movePhysiqueImage(current, photo.id, 1))} aria-label={`Move ${photo.title} later`}><ChevronDown size={15}/></button><button type="button" className="forge-quiet-button" onClick={() => setPhotoDraft(photo)} aria-label={`Edit ${photo.title}`}><Pencil size={15}/></button><button type="button" className="forge-quiet-button danger" onClick={() => photoDeleteId === photo.id ? (updateForge(current => removePhysiqueImage(current, photo.id)), setPhotoDeleteId('')) : setPhotoDeleteId(photo.id)}>{photoDeleteId === photo.id ? 'Confirm delete' : <Trash2 size={15}/>}</button></div>
        </div>
      </article>)}</div> : !photoDraft && <p className="forge-empty-note">Add a private image only when you’re ready. Your account’s existing image handling keeps it with your authenticated workspace.</p>}
      <section className="forge-bodyweight">
        <div><span className="forge-micro-label">BODYWEIGHT · SEPARATE FROM STRENGTH</span><h3>Optional bodyweight records</h3><p>Store only the measurements you choose to record.</p></div>
        <div className="forge-form-grid"><label className="forge-field">Current bodyweight · {unit}<input type="number" min="0" step="0.1" value={bodyCurrent} placeholder="Optional" onChange={event => setBodyCurrent(event.target.value)}/></label><label className="forge-field">Target bodyweight · {unit}<input type="number" min="0" step="0.1" value={bodyTarget} placeholder="Optional" onChange={event => setBodyTarget(event.target.value)}/></label><label className="forge-field">Measurement date<input type="date" value={bodyDate} onChange={event => setBodyDate(event.target.value)}/></label>
          <button type="button" className="outline-button" onClick={() => updateForge(current => {
            const currentKg = bodyCurrent === '' ? null : toKg(bodyCurrent, unit), targetKg = bodyTarget === '' ? null : toKg(bodyTarget, unit);
            const history = currentKg == null ? current.bodyweight.history : [{ id: newId(), date: bodyDate || dayKey(), weightKg: currentKg }, ...current.bodyweight.history.filter(item => item.date !== (bodyDate || dayKey()))];
            return { ...current, bodyweight: { ...current.bodyweight, currentKg, targetKg, history } };
          })}><Check size={14}/>Save measurement</button>
        </div>
        <div className="forge-weight-pair"><span>Current · {weight(forge.bodyweight.currentKg,'kg')} / {weight(forge.bodyweight.currentKg,'lb')}</span><span>Target · {weight(forge.bodyweight.targetKg,'kg')} / {weight(forge.bodyweight.targetKg,'lb')}</span></div>
        {forge.bodyweight.history.length > 0 && <div className="forge-weight-history">{[...forge.bodyweight.history].sort((a,b) => String(b.date).localeCompare(String(a.date))).map(item => <div key={item.id}><span>{localDate(item.date)}</span><strong>{weight(item.weightKg,'kg')} / {weight(item.weightKg,'lb')}</strong></div>)}</div>}
      </section>
    </section>}

    {tab === 'Journal' && <section className="forge-section">
      <div className="forge-section-heading"><div><span className="forge-micro-label">THE WARRIOR’S JOURNAL</span><h2>Train. Reflect. Return.</h2><p>Separate from your Personal Journal; linked only when you choose.</p></div><button type="button" className="gold-button" onClick={() => setJournalDraft({})}><Plus size={15}/>New reflection</button></div>
      {journalDraft && <JournalForm entry={journalDraft.id ? journalDraft : null} sessions={forge.sessions} onCancel={() => setJournalDraft(null)} onSave={saveJournal}/>}
      <label className="forge-journal-search"><Search size={16}/><input aria-label="Search workout reflections" value={journalSearch} onChange={event => setJournalSearch(event.target.value)} placeholder="Search lessons and notes"/></label>
      <div className="forge-journal-list">{filteredJournal.map(entry => <article className="forge-journal-entry" key={entry.id}>
        <div className="forge-journal-entry-head"><div><span className="forge-micro-label">{localDate(entry.date)}</span><h3>{entry.title || 'Training reflection'}</h3></div><div><button type="button" className="forge-quiet-button" onClick={() => setJournalDraft(entry)} aria-label={`Edit ${entry.title || 'training reflection'}`}><Pencil size={15}/></button><button type="button" className="forge-quiet-button danger" onClick={() => journalDeleteId === entry.id ? (updateForge(current => ({ ...current, journal: current.journal.filter(item => item.id !== entry.id) })), setJournalDeleteId('')) : setJournalDeleteId(entry.id)}>{journalDeleteId === entry.id ? 'Confirm delete' : <Trash2 size={15}/>}</button></div></div>
        {entry.sessionId && <small className="forge-linked-session">Linked workout · {forge.sessions.find(session => session.id === entry.sessionId)?.title || 'Recorded workout'}</small>}
        {[['What went well',entry.wentWell],['Needs improvement',entry.improve],['Energy and recovery',entry.recovery],['Lessons',entry.lessons],['Next session',entry.nextObjectives],['Notes',entry.notes]].filter(([,text]) => text).map(([label,text]) => <p className="forge-journal-copy" key={label}><strong>{label}</strong>{text}</p>)}
      </article>)}{!filteredJournal.length && <p className="forge-empty-note">{journalSearch ? 'No reflections match this search.' : 'No workout reflections saved yet.'}</p>}</div>
    </section>}

    <section className="forge-atmosphere">
      <div><span className="forge-micro-label">FORGE TRAINING ATMOSPHERE</span><h2>Sound for the session</h2><p>{trainingPlaylist.length} playable tracks in your FORGE playlist. Tracks stay in Music Bank and are not duplicated.</p></div>
      <div className="forge-atmosphere-actions"><button type="button" className="outline-button" onClick={() => go('Atmosphere','playlists')}><Music2 size={15}/>Configure playlist</button>
        <button type="button" className="gold-button" disabled={!trainingPlaylist.length || player?.nightActive} onClick={() => player?.play?.('vault-forge', null, true)}><Play size={15}/>{player?.nightActive ? 'Nocturne is active' : 'Play FORGE playlist'}</button></div>
    </section>
    <p className="forge-privacy-note"><Activity size={14}/> Training templates, sessions, notes, images and measurements are stored with this authenticated account. Offline workout support is not enabled in this version.</p>
  </div>;
}

function SaveIcon() { return <Square size={14}/>; }
