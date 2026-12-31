import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AuthGate } from './AuthGate.jsx';
import { createRoot } from 'react-dom/client';
import { Menu, Settings, ChevronRight, X, Search, SlidersHorizontal } from 'lucide-react';
import { initialHabits, quotes, dayKey } from './data';
import { createDefaultPersonalCode } from './philosophyModel.js';
import { createDefaultFinancialTrackers, createDefaultGoals, createDefaultPillars, moveGoal, movePillar, moveUnassignedGoal, normalizeObjectiveWorkspace, removeFinancialTracker, removeGoal, removePillar, upsertFinancialTracker, upsertGoal, upsertPillar } from './objectiveModel.js';
import { setHabitCompletion } from './habitModel';
import { legacyData, readWorkspaceSnapshot, writeWorkspace, restoreWorkspace, getStorageUser } from './storage';
import { Laurel } from './ImperialArt';
import {
  navGroups, GoalsView, HabitsView, JournalView, ReviewsView,
  AchievementsView, PhilosophyView,
} from './Views';
import { Editor, Field, TextField, PictureField, nullableNumber, newId } from './Editor';
import { books, readingState, normalizeReading } from './library';
import { DashboardQuote, ArchetypesView, LibraryView, TeslaView } from './Extras';
import { readResearch } from './researchStore';
import { WorkspaceBackup } from './WorkspaceBackup.jsx';
import { defaultAudio, localCalendarDay, normalizeAudio, playlistForSection, selectStewardRecording } from './audioModel';
import { useAtmosphere } from './useAtmosphere';
import { AtmosphereStudio, AudioDock, StewardEntry } from './AtmosphereStudio';
import { NightDisplay, Nocturne } from './Nocturne';
import { AutomaticAudioSync } from './AudioSyncPanel.jsx';
import { listSharedMusicTracks, sharedMusicEnabled, subscribeSharedMusic } from './sharedMusicCloud.js';
import { mergeSharedMusicTracks } from './sharedMusicModel.js';
import { NavigationGroups, CommandRail, CommandBar, useCommandShortcut } from './Navigation';
import { CommandDashboard } from './CommandDashboard';
import { TradingConsole } from './TradingConsole';
import { PerformanceExplorer } from './PerformanceExplorer';
import { TradingPlanner } from './TradingPlanner';
import { TradingJournal } from './TradingJournal';
import { buildTradeRecord } from './tradingAnalytics';
import { AmbientBackground, PersonalHome, PersonalizationView, PersonalInspiration, PersonalEmblem } from './PersonalExperience';
import { VisionBoardPage } from './VisionBoardPage.jsx';
import { Forge } from './Forge.jsx';
import { createForgeWorkspace, normalizeForgeWorkspace } from './forgeModel.js';
import { normalizePersonalization, themes } from './personalization';
import { AUDI_ALTERNATE_IMAGE, createDefaultFeaturedReward, createDefaultInspirations, deleteInspiration, moveBoardItem, normalizeFeaturedReward, normalizeInspirations, upsertInspiration } from './visionBoardModel.js';
import { AcademyErrorBoundary } from './AcademyErrorBoundary.jsx';
import { RecoveryBoundary } from './RecoveryBoundary.jsx';
import './styles.css';
import './layout.css';
import './imperium.css';
import './extensions.css';
import './experience.css';
import './cinematic.css';
import './command-system.css';
import './personalization.css';
import './forge.css';
import './interface-refinement.css';

const ResearchLab = lazy(() => import('./ResearchLab').then(module => ({ default: module.ResearchLab })));

function initialWorkspace() {
  const old = legacyData();
  return {
    version: 1, name: old.name, goals: createDefaultGoals(), pillars: createDefaultPillars(),
    financialTrackers: createDefaultFinancialTrackers(), unassignedGoalIds: [], personalCode: createDefaultPersonalCode(),
    habits: initialHabits, history: {}, trades: [], reviews: {}, milestones: [],
    reading: {}, archetypeImages: {}, inspirations: createDefaultInspirations(themes), featuredReward: createDefaultFeaturedReward(), forge: createForgeWorkspace(),
    teslaNotes: [], audio: defaultAudio(), appearance: { reducedEffects: false },
    journal: old.journal.map((item, i) => ({ ...item, id: 'legacy-journal-' + i })),
    board: [
      ...quotes.slice(0, 3).map(([quote], i) => ({ id: 'quote-' + i, title: 'Personal code', quote, picture: '' })),
      ...old.intentions.map((text, i) => ({ id: 'legacy-board-' + i, title: 'Intention', quote: String(text), picture: '' })),
    ],
  };
}
function TradingZone({ model, open, go, initialTab, research, setResearch, researchStatus, onSection, updateTrading, onImportTrades, academyChapterJump, onOpenAcademyChapter }) {
  const [tab, setTab] = useState(initialTab === 'lab' || initialTab === 'academy' ? 'lab' : 'journal');
  const academy = research.find(record => record.kind === 'academy')?.data || {};
  return <>
    <TradingConsole trades={model.trades}/>
    <div className="filter-row zone-tabs">
      <button className={tab === 'journal' ? 'active-filter' : ''} onClick={() => { setTab('journal'); onSection('Trading journal'); }}>Trading journal</button>
      <button className={tab === 'lab' ? 'active-filter' : ''} onClick={() => { setTab('lab'); onSection('Infinite Sequence'); }}>369 research laboratory</button>
      <button className={tab === 'performance' ? 'active-filter' : ''} onClick={() => { setTab('performance'); onSection('Trading zone'); }}>Performance explorer</button>
      <button className={tab === 'planner' ? 'active-filter' : ''} onClick={() => { setTab('planner'); onSection('Trading zone'); }}>Planner & accounts</button>
    </div>
    {tab === 'performance' ? <PerformanceExplorer trades={model.trades} settings={model.tradingPerformance} update={fn => updateTrading('tradingPerformance',fn)} updatePlanner={fn => updateTrading('tradingPlanner',fn)} go={go} open={open} planner={model.tradingPlanner} research={research} academyStrategies={academy.strategies || []} onImportTrades={onImportTrades}/> :
      tab === 'planner' ? <TradingPlanner value={model.tradingPlanner} update={fn => updateTrading('tradingPlanner',fn)} legacyEvents={model.tradingPerformance?.propEvents} updateLegacyEvents={fn => updateTrading('tradingPerformance', current => ({ ...current, propEvents: fn(current.propEvents || []) }))}/> :
      tab === 'journal' ? <TradingJournal model={model} open={open} onImportTrades={onImportTrades} research={research} academy={academy} onOpenAcademyChapter={onOpenAcademyChapter}/> :
      researchStatus === 'ready' ? <AcademyErrorBoundary label="The research workspace" fallback={() => <section className="academy-render-error panel" role="alert"><span className="eyebrow">RESEARCH WORKSPACE</span><strong>The research workspace could not be opened.</strong><p>Your saved Academy content and research have not been changed.</p><button type="button" className="outline-button" onClick={() => { setTab('journal'); onSection('Trading journal'); }}>Return to the trading journal</button></section>}><Suspense fallback={<p className="empty-state">Opening research ledger…</p>}>
        <ResearchLab records={research} setRecords={setResearch} trades={model.trades} go={go} open={open} initialTab={initialTab === 'academy' ? 'Academy' : 'Foundation'} initialChapterId={academyChapterJump}/>
      </Suspense></AcademyErrorBoundary> :
      <p className="empty-state">{researchStatus === 'error' ? 'Research storage could not be opened. Your saved data has not been changed.' : 'Opening research ledger…'}</p>}
  </>;
}
function SharedMusicCatalogSync({ ready, userId, audio, persistAudio }) {
  const audioRef = useRef(audio), persistRef = useRef(persistAudio);
  audioRef.current = audio; persistRef.current = persistAudio;
  useEffect(() => {
    if (!ready || !userId || !sharedMusicEnabled) return undefined;
    let active = true, unsubscribe = null, debounce;
    const refresh = async () => {
      const { tracks } = await listSharedMusicTracks({ includeArchived: true });
      if (!active) return;
      const nextTracks = mergeSharedMusicTracks(audioRef.current.tracks, tracks);
      if (JSON.stringify(nextTracks) !== JSON.stringify(audioRef.current.tracks)) {
        await persistRef.current(current => ({ ...current, tracks: mergeSharedMusicTracks(current.tracks, tracks) }));
      }
    };
    const refreshSafely = () => refresh().catch(() => {});
    refreshSafely();
    subscribeSharedMusic(() => {
      clearTimeout(debounce);
      debounce = setTimeout(refreshSafely, 160);
    }).then(stop => { if (active) unsubscribe = stop; else stop(); }).catch(() => {});
    const onResume = () => refreshSafely();
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    const poll = setInterval(onResume, 60000);
    return () => {
      active = false; clearTimeout(debounce); clearInterval(poll); unsubscribe?.();
      window.removeEventListener('focus', onResume); document.removeEventListener('visibilitychange', onResume);
    };
  }, [ready, userId]);
  return null;
}
function App({ onSignOut, userId }) {
  const [model, setModel] = useState(initialWorkspace);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [saveStatus, setSaveStatus] = useState('loading');
  const [saveError, setSaveError] = useState('');
  const [page, setPage] = useState(() => window.matchMedia('(max-width: 700px)').matches ? 'Overview' : 'Home');
  const [selected, setSelected] = useState('');
  const [editor, setEditor] = useState(null);
  const [more, setMore] = useState(false);
  const [research, setResearch] = useState([]);
  const [researchStatus, setResearchStatus] = useState('loading');
  const [backupOpen, setBackupOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [entering, setEntering] = useState(false);
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [zoneSection, setZoneSection] = useState('Trading journal');
  const [academyChapterJump, setAcademyChapterJump] = useState('');
  const writes = useRef(Promise.resolve());
  const ownerIdRef = useRef(userId || getStorageUser());
  const revisionRef = useRef(null);
  const saveGeneration = useRef(0);
  const lastQueuedModel = useRef(null);
  const lastQueuedPromise = useRef(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const section = page === 'Trading zone' ? zoneSection : page;
  const greetingSessionKey = 'imperium-voice-played:' + (getStorageUser() || 'authenticated');
  const player = useAtmosphere(model.audio, section, ready, updateAudio);
  const reduced = systemReduced || !!model.appearance?.reducedEffects;
  const personal = normalizePersonalization(model.personalization);
  const updatePersonal = fn => setModel(m => ({...m, personalization:fn(normalizePersonalization(m.personalization))}));
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setSystemReduced(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useCommandShortcut(setCommandOpen);
  function updateAudio(updater) {
    setModel(m => ({ ...m, audio: typeof updater === 'function' ? updater(m.audio) : updater }));
  }
  function enqueueWorkspaceSave(snapshot, force = false) {
    if (!force && lastQueuedModel.current === snapshot && lastQueuedPromise.current) return lastQueuedPromise.current;
    const generation = ++saveGeneration.current;
    setSaveStatus('saving');
    setSaveError('');
    const write = writes.current.catch(() => {}).then(async () => {
      const ownerId = ownerIdRef.current;
      if (!ownerId || getStorageUser() !== ownerId) {
        const error = new Error('The signed-in account changed before this save could finish. The previous account was not modified.');
        error.code = 'WORKSPACE_ACCOUNT_CHANGED';
        throw error;
      }
      const result = await writeWorkspace(snapshot, { userId: ownerId, expectedUpdatedAt: revisionRef.current });
      revisionRef.current = result.updatedAt;
      return result;
    });
    writes.current = write;
    lastQueuedModel.current = snapshot;
    lastQueuedPromise.current = write;
    write.then(() => {
      if (generation === saveGeneration.current && modelRef.current === snapshot) {
        setSaveStatus('saved');
        setSaveError('');
      }
    }).catch(error => {
      if (generation !== saveGeneration.current) return;
      setSaveStatus(error?.code === 'WORKSPACE_CONFLICT' || error?.code === 'WORKSPACE_ACCOUNT_CHANGED' ? 'conflict' : 'error');
      setSaveError(error?.message || 'Your changes could not be saved. They remain in this page until you retry or export them.');
    });
    return write;
  }
  async function persistAudio(updater) {
    if (!ready) throw new Error('Wait for the authenticated workspace to finish loading before syncing audio.');
    const current = modelRef.current;
    const nextAudio = typeof updater === 'function' ? updater(current.audio) : updater;
    const nextModel = { ...current, audio: nextAudio };
    modelRef.current = nextModel;
    setModel(nextModel);
    await enqueueWorkspaceSave(nextModel);
    return nextAudio;
  }

  useEffect(() => {
    let active = true;
    readWorkspaceSnapshot(ownerIdRef.current).then(snapshot => {
      if (!active) return;
      if (getStorageUser() !== ownerIdRef.current) return;
      revisionRef.current = snapshot.updatedAt;
      const saved = snapshot.workspace;
      if (saved) setModel({ ...normalizeObjectiveWorkspace({ ...initialWorkspace(), ...saved }),
        featuredReward: normalizeFeaturedReward(saved.featuredReward),
        inspirations: normalizeInspirations(saved.inspirations, themes, saved.archetypeImages),
        audio: normalizeAudio(saved.audio || (saved.atmosphere ? { volume: saved.atmosphere.volume, muted: saved.atmosphere.muted } : undefined)),
        forge: normalizeForgeWorkspace(saved.forge) });
      const voice = normalizeAudio(saved?.audio).voice;
      let greeted = false;
      try { greeted = sessionStorage.getItem(greetingSessionKey) === 'yes'; } catch {}
      const hasBankVoice = ['masculine', 'feminine'].some(profile => (voice.bank?.[profile] || []).some(item => item.enabled !== false && (item.audioId || item.cloudPath)));
      const hasVoice = Object.values(voice.recordings).some(Boolean) || Object.values(voice.deviceVoices).some(Boolean) || hasBankVoice;
      if (voice.intro || voice.enabled && hasVoice && voice.frequency !== 'manual' && (voice.frequency === 'visit' || !greeted)) setEntryOpen(true);
      setSaveStatus('saved');
      setReady(true);
    }).catch(error => { if (active) { setStorageError(error?.message || 'Your authenticated workspace could not be loaded. Changes have not been saved.'); setSaveStatus('error'); } });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    readResearch().then(records => {
      if (active) { setResearch(records); setResearchStatus('ready'); }
    }).catch(() => { if (active) setResearchStatus('error'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!ready) return;
    enqueueWorkspaceSave(model).catch(() => {});
  }, [model, ready]);

  useEffect(() => {
    if (!ready) return undefined;
    let active = true;
    const checkForRemoteChange = async () => {
      if (!active || document.visibilityState === 'hidden' || !ownerIdRef.current) return;
      try {
        const latest = await readWorkspaceSnapshot(ownerIdRef.current);
        if (active && latest.updatedAt && revisionRef.current && latest.updatedAt !== revisionRef.current) {
          setSaveStatus('conflict');
          setSaveError('A newer workspace version was saved on another device. Your current page is unchanged and has not overwritten it. Export this page’s unsaved copy before refreshing.');
        }
      } catch { /* the next save still uses the database compare-and-swap guard */ }
    };
    window.addEventListener('focus', checkForRemoteChange);
    document.addEventListener('visibilitychange', checkForRemoteChange);
    return () => { active = false; window.removeEventListener('focus', checkForRemoteChange); document.removeEventListener('visibilitychange', checkForRemoteChange); };
  }, [ready]);

  function go(next, pillar = '') {
    if (next === 'Trading zone') setZoneSection(pillar === 'lab' ? 'Infinite Sequence' : pillar === 'academy' ? 'Academy' : 'Trading journal');
    setPage(next); setSelected(pillar); setMore(false); window.scrollTo({ top: 0 });
  }
  function open(type, id, scope) {
    if (type === 'move-goal') {
      updateWorkspace(current => id.pillarId
        ? ({ ...current, pillars: moveGoal(current.pillars, id.pillarId, id.id, id.direction) })
        : ({ ...current, unassignedGoalIds: moveUnassignedGoal(current.unassignedGoalIds, id.id, id.direction) }));
      return;
    }
    if (type === 'move-pillar') {
      updateWorkspace(current => ({ ...current, pillars: movePillar(current.pillars, id.id, id.direction) }));
      return;
    }
    if (type === 'toggle') {
      const habitId = typeof id === 'object' ? id.id : id;
      const date = typeof id === 'object' ? id.date : dayKey();
      setModel(m => {
        const habit = (m.habits || []).find(item => item.id === habitId);
        const done = habit ? !((m.history?.[date] || []).includes(habitId)) : false;
        const value = habit?.trackingType && habit.trackingType !== 'boolean' ? (done ? (Number(habit.target) || 1) : 0) : done;
        return setHabitCompletion(m, habitId, date, value);
      });
      return;
    }
    if (type === 'trade' && id && typeof id === 'object' && id.clone) { setEditor({ type, id: null, draftId: newId(), draft: id.clone }); return; }
    if (type === 'pillar-remove') { setEditor({ type, id, scope, draft: { destinationPillarId: '' } }); return; }
    let draft;
    if (type === 'goal') draft = { title: '', unit: 'USD', target: null, current: null, deadline: '', pillarId: scope || '' };
    if (type === 'pillar') draft = { name: '', short: '', icon: 'coins', motto: '', description: '', goalIds: [] };
    if (type === 'financial') draft = { title: '', unit: 'USD', current: null, target: null, deadline: '', source: 'manual' };
    setEditor({ type, id, scope, ...(!id ? { draftId: newId(), ...(draft ? { draft } : {}) } : {}) });
  }
  async function save(data, picture) {
    const { type, id } = editor;
    const recordId = id || editor.draftId || newId();
    const current = modelRef.current;
    const upsert = (list, item) => id ? list.map(x => x.id === id ? item : x) : [item, ...list];
    let next = current;
    if (type === 'goal') {
      const goalId = id || recordId;
      next = upsertGoal(current, goalId, { title: data.title.trim(), unit: data.unit.trim(),
        target: nullableNumber(data.target), current: nullableNumber(data.current), deadline: data.deadline || '',
        pillarId: data.pillarId || '' });
    } else if (type === 'pillar') {
      const existing = (current.pillars || []).find(pillar => pillar.id === id) || {};
      const name = String(data.name || '').trim();
      const pillar = { ...existing, id: recordId, name, short: String(data.short || '').trim() || name,
        icon: String(data.icon || existing.icon || 'coins'), motto: String(data.motto || '').trim(),
        description: String(data.description || '').trim() };
      next = upsertPillar(current, pillar);
    } else if (type === 'pillar-remove') {
      const destination = data.destinationPillarId === 'unassigned' ? '' : data.destinationPillarId;
      next = removePillar(current, id, destination);
    } else if (type === 'financial') {
      const existing = (current.financialTrackers || []).find(tracker => tracker.id === id) || {};
      const tracker = { ...existing, id: recordId, title: String(data.title || '').trim(), unit: String(data.unit || '').trim(),
        source: 'manual', deadline: data.deadline || '' };
      next = upsertFinancialTracker(current, recordId, { ...tracker, current: nullableNumber(data.current), target: nullableNumber(data.target) });
    }
    else if (type === 'settings') next = { ...current, name: data.name.trim(),
      appearance: { ...current.appearance, reducedEffects: data.reducedEffects === 'on' },
      audio: { ...current.audio, voice: { ...current.audio.voice, intro: data.intro === 'on' } } };
    else if (type === 'book') next = { ...current, reading: { ...current.reading, [id]: normalizeReading(data.status, data.progress, data.notes) } };
    else if (type === 'archetype') next = { ...current, archetypeImages: { ...current.archetypeImages, [id]: { picture, credit: data.credit || '' } } };
    else if (type === 'featured-reward') next = { ...current, featuredReward: {
      title: String(data.title || '').trim(), description: String(data.description || '').trim(), picture: picture || '',
    } };
    else if (type === 'inspiration') {
      const theme = editor.scope === 'phoenix' ? 'phoenix' : 'chosen';
      const entry = { id: recordId, name: String(data.name || '').trim(), source: String(data.source || '').trim(),
        description: String(data.description || '').trim(), picture: picture || '', credit: String(data.credit || '').trim() };
      const inspirations = upsertInspiration(current.inspirations, theme, entry);
      next = { ...current, inspirations, archetypeImages: { ...(current.archetypeImages || {}), [entry.id]: { picture: entry.picture, credit: entry.credit } } };
    } else if (type === 'habit') next = { ...current, habits: [...current.habits, { id: recordId, label: data.label.trim() }] };
    else if (type === 'review') next = { ...current, reviews: { ...current.reviews, [id]: { wins: data.wins, lessons: data.lessons, next: data.next } } };
    else {
      const item = { ...data, id: recordId, ...(type === 'trade' || type === 'board' ? { picture } : {}) };
      if (type === 'trade') {
        const existing = id ? current.trades.find(trade => trade.id === id) : {};
        next = { ...current, trades: upsert(current.trades, buildTradeRecord(data, existing || {}, recordId, picture)) };
      } else if (type === 'journal') next = { ...current, journal: upsert(current.journal, item) };
      else if (type === 'board') next = { ...current, board: upsert(current.board, item) };
      else if (type === 'milestone') next = { ...current, milestones: upsert(current.milestones, item) };
      else if (type === 'tesla-note') next = { ...current, teslaNotes: upsert(current.teslaNotes, item) };
    }
    await updateWorkspace(next);
    if (type === 'pillar-remove' && selected === id) setSelected('');
    if (type === 'milestone' && !id) { player.effect('achievement'); player.speak('milestone'); }
    if (type === 'review' && id?.startsWith('weekly:')) player.speak('weekly');
    setEditor(null);
  }
  async function remove() {
    const current = modelRef.current;
    let next = current;
    if (editor.type === 'inspiration') {
      const theme = editor.scope === 'phoenix' ? 'phoenix' : 'chosen';
      next = { ...current, inspirations: deleteInspiration(current.inspirations, theme, editor.id) };
    } else if (editor.type === 'goal') next = removeGoal(current, editor.id);
    else if (editor.type === 'financial') next = removeFinancialTracker(current, editor.id);
    else {
      const key = { trade: 'trades', journal: 'journal', board: 'board', milestone: 'milestones', 'tesla-note': 'teslaNotes' }[editor.type];
      if (key) next = { ...current, [key]: current[key].filter(x => x.id !== editor.id) };
    }
    await updateWorkspace(next);
    setEditor(null);
  }
  async function restoreBackup({ workspace, records, audioFiles }) {
    await writes.current.catch(() => {});
    player.stop();
    const restored = { ...normalizeObjectiveWorkspace({ ...initialWorkspace(), ...workspace }), featuredReward: normalizeFeaturedReward(workspace.featuredReward),
      inspirations: normalizeInspirations(workspace.inspirations, themes, workspace.archetypeImages), audio: normalizeAudio(workspace.audio),
      forge: normalizeForgeWorkspace(workspace.forge) };
    const result = await restoreWorkspace(restored, records, audioFiles, { userId: ownerIdRef.current, expectedUpdatedAt: revisionRef.current });
    revisionRef.current = result.updatedAt;
    setModel(restored);
    setResearch(records);
    setResearchStatus('ready');
  }
  function updateWorkspace(change) {
    const current = modelRef.current;
    const next = typeof change === 'function' ? change(current) : change;
    if (!next || next === current) return Promise.resolve();
    modelRef.current = next;
    setModel(next);
    return enqueueWorkspaceSave(next);
  }
  function retryWorkspaceSave() {
    if (saveStatus === 'conflict') { setBackupOpen(true); return; }
    enqueueWorkspaceSave(modelRef.current, true).catch(() => {});
  }
  function finishEntry(activate, music = false, selection = {}) {
    if (activate) {
      const profile = selection.profile === 'feminine' ? 'feminine' : selection.profile === 'masculine' ? 'masculine' : model.audio.voice.profile;
      const voice = { ...model.audio.voice, profile };
      let greeted = false;
      try { greeted = sessionStorage.getItem(greetingSessionKey) === 'yes'; } catch {}
      if (!selection.silent && !voice.silent && voice.frequency !== 'manual' && (voice.frequency === 'visit' || !greeted)) {
        const selected = selectStewardRecording(voice, profile, localCalendarDay());
        if (selection.remember || selected.recording) updateAudio(current => ({ ...current, voice: {
          ...current.voice,
          ...(selection.remember ? { profile } : {}),
          ...(selected.recording ? { rotationState: selected.rotationState } : {}),
        } }));
        const hasBankEntries = (voice.bank?.[profile] || []).length > 0;
        const fixedWithoutFavorite = voice.rotationMode === 'fixed' && hasBankEntries && !selected.recording;
        if (fixedWithoutFavorite) player.setNotice('Fixed mode needs an enabled favorite recording in the selected collection.');
        const played = fixedWithoutFavorite ? false : selected.recording
          ? player.speak('welcome', { profile, recordingId: selected.recording.id })
          : player.speak('welcome', { profile });
        if (played) { try { sessionStorage.setItem(greetingSessionKey, 'yes'); } catch {} }
      } else if (selection.remember) updateAudio(current => ({ ...current, voice: { ...current.voice, profile } }));
      const list = playlistForSection(model.audio, 'Overview');
      if (music && !selection.silent && list) player.play(list.id, null, true, { allowSectionSwitch: true });
    }
    try { sessionStorage.setItem('imperium-entered', 'yes'); } catch {}
    if (!activate || reduced || !model.audio.voice.intro) { setEntryOpen(false); return; }
    setEntering(true);
    window.setTimeout(() => { setEntryOpen(false); setEntering(false); }, 650);
  }
  const { type, id } = editor || {};
  const item = editor?.draft ? editor.draft
    : type === 'goal' ? model.goals[id]
    : type === 'pillar' ? (model.pillars || []).find(pillar => pillar.id === id)
    : type === 'financial' ? (model.financialTrackers || []).find(tracker => tracker.id === id)
    : type === 'review' ? model.reviews[id]
    : type === 'trade' ? model.trades.find(x => x.id === id)
    : type === 'journal' ? model.journal.find(x => x.id === id)
    : type === 'board' ? model.board.find(x => x.id === id)
    : type === 'milestone' ? model.milestones.find(x => x.id === id)
    : type === 'book' ? readingState(model, id)
    : type === 'archetype' ? model.archetypeImages[id]
    : type === 'featured-reward' ? model.featuredReward
    : type === 'inspiration' ? normalizeInspirations(model.inspirations, themes, model.archetypeImages)[editor.scope === 'phoenix' ? 'phoenix' : 'chosen'].find(entry => entry.id === id)
    : type === 'tesla-note' ? model.teslaNotes.find(x => x.id === id) : null;
  const titles = { goal: id ? 'Edit goal tracker' : 'Add goal tracker', pillar: id ? 'Edit personal pillar' : 'Add personal pillar',
    'pillar-remove': 'Remove personal pillar', financial: id ? 'Edit financial tracker' : 'Add financial tracker',
    settings: 'Your space', habit: 'Add habit', trade: id ? 'Edit trade' : 'New trade',
    journal: id ? 'Edit reflection' : 'New reflection', board: id ? 'Edit board item' : 'New board item',
    review: 'Write review', milestone: id ? 'Edit milestone' : 'New milestone',
    book: 'Reading progress', archetype: 'Portrait and credit', 'featured-reward': 'Featured reward',
    inspiration: id ? 'Edit personal inspiration' : 'Add personal inspiration', 'tesla-note': id ? 'Edit Tesla note' : 'New Tesla note' };
  const boardPosition = type === 'board' && id ? model.board.findIndex(entry => entry.id === id) : -1;
  const content = { model, go, open, updateModel: updateWorkspace };
  return <div className={'app-shell imperium theme-' + personal.theme + ' ' + (reduced || !personal.effects ? 'reduced-effects' : 'cinematic-ui')}>
    <AutomaticAudioSync config={model.audio} persistAudio={persistAudio} ready={ready}/>
    <SharedMusicCatalogSync ready={ready} userId={ownerIdRef.current} audio={model.audio} persistAudio={persistAudio}/>
    <AmbientBackground prefs={personal} page={page === 'Trading zone' && ['Infinite Sequence','Trading journal'].includes(zoneSection) ? zoneSection : page} reduced={reduced}/>
    <CommandRail items={navGroups} page={page} go={go} open={open} name={model.name} theme={personal.theme}/>
    <main className="main">
      <header className="persistent-header">
      <DashboardQuote/>
      <div className="topbar"><button className="system-brand" onClick={() => go('Home')}><PersonalEmblem theme={personal.theme} size={25}/><span>IMPERIUM</span><small>PERSONAL OS</small></button>
        <div className="system-location"><ChevronRight size={13}/><span>{page === 'Trading zone' && zoneSection === 'Infinite Sequence' ? 'Infinite Sequence' : page}</span></div>
        <button className="command-trigger" aria-label="Open command bar" onClick={() => setCommandOpen(true)}><Search size={16}/><span>Command bar</span><kbd>⌘ K</kbd></button>
        <div className="today"><span className="live-dot"/> {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()}</div>
        <button className="small-icon" aria-label="Personalization" onClick={() => go('Personalization')}><SlidersHorizontal size={18}/></button>
        <button className="small-icon" aria-label="Workspace settings" onClick={() => open('settings')}><Settings size={18}/></button>
      </div>
      {ready && saveStatus !== 'loading' && <div className={'workspace-save-status ' + saveStatus} aria-live="polite">
        <span className="workspace-save-dot" aria-hidden="true"/>
        <span>{saveStatus === 'saving' ? 'Saving…' : saveStatus === 'saved' ? 'All changes saved' : saveStatus === 'conflict' ? 'Newer changes detected — this page has not overwritten them' : navigator.onLine === false ? 'Connection interrupted — changes pending' : 'Unable to save — changes pending'}</span>
        {saveStatus === 'error' && <button type="button" onClick={retryWorkspaceSave}>Retry</button>}
        {saveStatus === 'conflict' && <button type="button" onClick={() => setBackupOpen(true)}>Export this copy</button>}
        {saveError && <span className="workspace-save-detail">{saveError}</span>}
      </div>}
      </header>
      {ready && <RecoveryBoundary label="Atmosphere player" navigationLabel="Open Atmosphere" onNavigate={() => go('Atmosphere')}><AudioDock config={model.audio} update={updateAudio} player={player} section={section} go={go} moreOpen={more}/></RecoveryBoundary>}
      {storageError && <div className="storage-warning" role="alert">{storageError}</div>}
      {!ready && !storageError ? <p className="empty-state loading-workspace">Opening your workspace…</p> : <RecoveryBoundary key={page} label={page === 'Atmosphere' ? 'Atmosphere and playlists' : page} onNavigate={() => { setMore(false); go('Overview'); }}><div className="page-content page-enter">
        {page === 'Home' && <PersonalHome prefs={personal} model={model} go={go}/>}
        {page === 'Personalization' && <PersonalizationView prefs={personal} update={updatePersonal} reduced={reduced}/>}
        {page === 'Overview' && <CommandDashboard {...content} personal={personal}/>}
        {page === 'Goal pillars' && <GoalsView {...content} selected={selected} setSelected={setSelected}/>}
        {page === 'Habits' && <HabitsView {...content}/>}
        {page === 'The Forge' && <Forge {...content} personal={personal} player={player}/>}
        {page === 'Trading zone' && <TradingZone key={selected} {...content} initialTab={selected} academyChapterJump={academyChapterJump} onOpenAcademyChapter={chapterId => { setAcademyChapterJump(chapterId); go('Trading zone', 'academy'); }} research={research} setResearch={setResearch} researchStatus={researchStatus} onSection={setZoneSection}
          onImportTrades={trades => setModel(m => ({...m,trades:[...trades,...m.trades]}))}
          updateTrading={(key, fn) => setModel(m => ({...m, [key]:fn(m[key] || {})}))}/>}
        {page === 'Personal journal' && <JournalView {...content}/>}
        {page === 'Reviews' && <ReviewsView {...content}/>}
        {page === 'Vision board' && <VisionBoardPage {...content} personal={personal}/>}
        {page === 'Achievements' && <AchievementsView {...content}/>}
        {page === 'Philosophy' && <PhilosophyView {...content}/ >}
        {page === 'The Library' && <LibraryView {...content} updateBook={(id, value) => setModel(m => ({ ...m, reading: { ...m.reading, [id]: value } }))}/>}
        {page === 'The Archetypes' && <ArchetypesView {...content} inspiration={<PersonalInspiration prefs={personal} model={model} open={open} updateModel={content.updateModel}/>}/>}
        {page === 'The Mind of Tesla' && <TeslaView {...content}/>}
        {page === 'Nocturne' && <Nocturne config={model.audio} update={updateAudio} player={player} theme={personal.theme}
          identity={personal.theme === 'phoenix' ? 'The Phoenix' : 'The Chosen One'} standalone onOpenPlaylists={() => go('Atmosphere','playlists')}/>}
        {page === 'Atmosphere' && <AtmosphereStudio key={selected} initialTab={selected === 'steward' ? 'The Steward' : selected === 'playlists' ? 'Playlists' : 'Profiles'} config={model.audio} update={updateAudio} persistAudio={persistAudio} player={player} personal={personal}
          onOpenNocturne={() => go('Nocturne')}/>}
        {page === 'Overview' && <div className="quick-links">{navGroups.slice(9).map(([label, Icon]) =>
          <button key={label} onClick={() => go(label)}><Icon size={18}/>{label}<ChevronRight size={15}/></button>)}
          <button onClick={() => go('Trading zone', 'lab')}><span>369</span>Research laboratory<ChevronRight size={15}/></button></div>}
      </div></RecoveryBoundary>}
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {[
        ['Overview', navGroups[0][1], 'Home'],
        [navGroups[2][0], navGroups[2][1], 'Habits'],
        [navGroups[4][0], navGroups[4][1], 'Trading'],
        [navGroups[5][0], navGroups[5][1], 'Journal'],
      ].map(([target, Icon, label]) => <button key={label} className={page === target ? 'selected' : ''} onClick={() => go(target)}>
        <Icon size={19}/><span>{label}</span></button>)}
      <button className={more || !['Home', 'Overview', 'Habits', 'Trading zone', 'Personal journal'].includes(page) ? 'selected' : ''} onClick={() => setMore(!more)} aria-expanded={more}><Menu size={19}/><span>More</span></button>
    </nav>
    {more && <div className="more-sheet"><div className="dialog-heading"><h2>Workspace</h2><button className="small-icon" onClick={() => setMore(false)} aria-label="Close menu"><X size={18}/></button></div>
      <button className="nav-item" onClick={() => go('Overview')}>Dashboard</button>
      <button className="nav-item" onClick={() => go('Personalization')}>Personalization</button>
      <NavigationGroups items={navGroups} page={page} go={go} mobile/></div>}
    {commandOpen && <CommandBar items={navGroups} go={go} onClose={() => setCommandOpen(false)}/>}
    {entryOpen && <StewardEntry config={model.audio} theme={personal.theme} emblem={<PersonalEmblem theme={personal.theme} size={64}/>} reduced={reduced} entering={entering} voicePlaying={player.voicePlaying} onStopVoice={player.stopVoice}
      onEnter={(music, selection) => finishEntry(true, music, selection)} onSkip={() => finishEntry(false)}/>}
    <NightDisplay config={model.audio} player={player} theme={personal.theme} name={model.name}
      onExitDisplay={() => updateAudio(current => ({ ...current, nocturne: { ...current.nocturne, display: 'none' } }))}/>
    {editor && <Editor key={type + ':' + (id || 'new')} title={titles[type]} onClose={() => setEditor(null)} onSave={save}
      onDelete={id && ['trade','journal','board','milestone','tesla-note','inspiration','goal','financial'].includes(type) ? remove : null} initialPicture={item?.picture || ''}>
      {pictureProps => <>
      {type === 'goal' && <>
          <Field label="Goal name" name="title" value={item.title} required maxLength={100}/>
          <Field label="Unit (USD, days, sessions…)" name="unit" value={item.unit} required maxLength={24}/>
          <Field label="Target" name="target" value={item.target} type="number" min="0.01" step="any"/>
          <Field label="Current progress" name="current" value={item.current} type="number" min="0" step="any"/>
          <Field label="Deadline" name="deadline" value={item.deadline} type="date"/>
          <label>Personal pillar<select name="pillarId" defaultValue={item.pillarId || (id ? (model.pillars || []).find(p => p.goalIds?.includes(id))?.id || '' : '')}><option value="">Unassigned</option>{(model.pillars || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <p className="form-note">Leave unknown amounts blank. Goal values are personal trackers and do not change financial transactions.</p>
        </>}
        {type === 'pillar' && <>
          <Field label="Pillar name" name="name" value={item.name} required maxLength={80}/>
          <Field label="Short label" name="short" value={item.short} maxLength={24}/>
          <label>Icon<select name="icon" defaultValue={item.icon || 'coins'}>{[['coins','Coins'],['vault','Vault'],['heart','Heart'],['medical','Medical'],['activity','Activity'],['mind','Mind'],['target','Target'],['book','Book'],['star','Star'],['shield','Shield']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <Field label="Motto" name="motto" value={item.motto} maxLength={140}/>
          <TextField label="Description" name="description" value={item.description} maxLength={600}/>
        </>}
        {type === 'pillar-remove' && <>
          <p className="form-note">Goals in this pillar will stay in your workspace. Choose another pillar or keep them unassigned.</p>
          <label>Move this pillar’s goals to<select name="destinationPillarId" defaultValue="unassigned"><option value="unassigned">Keep unassigned</option>{(model.pillars || []).filter(p => p.id !== id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <p className="form-note">Saving this choice confirms removal of the pillar.</p>
        </>}
        {type === 'financial' && <>
          <Field label="Tracker name" name="title" value={item.title} required maxLength={100}/>
          <Field label="Currency or unit (USD, CAD, EUR, units…)" name="unit" value={item.unit || (item.goalId ? model.goals[item.goalId]?.unit : '')} required maxLength={24}/>
          <Field label="Target amount" name="target" value={item.target ?? (item.goalId ? model.goals[item.goalId]?.target : '')} type="number" min="0" step="any"/>
          <Field label="Current amount" name="current" value={item.current ?? (item.goalId ? model.goals[item.goalId]?.current : '')} type="number" step="any"/>
          <Field label="Deadline" name="deadline" value={item.deadline || (item.goalId ? model.goals[item.goalId]?.deadline : '')} type="date"/>
          {item.goalId && <p className="form-note">This tracker is linked to its goal. Editing amounts updates that goal only, never a transaction.</p>}
        </>}
        {type === 'settings' && <>
          <Field label="Display name" name="name" value={model.name} maxLength={40}/>
          <label className="studio-toggle">Reduced visual effects<input type="checkbox" name="reducedEffects" defaultChecked={!!model.appearance?.reducedEffects}/></label>
          <label className="studio-toggle">Cinematic entrance<input type="checkbox" name="intro" defaultChecked={!!model.audio.voice.intro}/></label>
          <button type="button" className="outline-button" onClick={() => { setEditor(null); go('Atmosphere', 'steward'); }}>Welcome voice settings</button>
          <button type="button" className="account-signout" onClick={async () => { try {
            if (['saving','error','conflict'].includes(saveStatus)) {
              if (!window.confirm('Some workspace changes are not confirmed as saved. Cancel to export them first, or choose OK to sign out anyway.')) return;
            } else await writes.current;
            await onSignOut?.();
          } catch (err) { setStorageError(err?.message || 'Sign out failed.'); } }}>Sign out</button>
          <button type="button" className="outline-button" disabled={!ready || researchStatus !== 'ready'} onClick={() => {
            setEditor(null); setBackupOpen(true);
          }}>Workspace backup and restore</button>
        </>}
        {type === 'habit' && <Field label="Habit name" name="label" required maxLength={80}/>}
        {type === 'journal' && <>
          <Field label="Date" name="date" type="date" value={item?.date?.match(/^\d{4}-\d{2}-\d{2}$/) ? item.date : dayKey()} required/>
          <TextField label="Reflection" name="text" value={item?.text} required/>
        </>}
        {type === 'trade' && <>
          <Field label="Entry date" name="entryDate" type="date" value={item?.entryDate || item?.date || dayKey()} required/>
          <Field label="Trade / session" name="title" value={item?.title} required maxLength={100}/>
          <Field label="Trading account label (optional)" name="account" value={item?.account} maxLength={80} list="trading-account-labels"/>
          <label>Instrument<input name="instrument" defaultValue={item?.instrument || ''} placeholder="NQ, ES…" list="trading-instrument-labels"/></label>
          <datalist id="trading-account-labels">{(model.tradingPlanner?.accounts || []).map(a => <option key={a} value={a}/>)}</datalist>
          <datalist id="trading-instrument-labels">{['NQ','ES','YM','RTY'].map(a => <option key={a} value={a}/>)}</datalist>
          <label>Direction<select name="direction" defaultValue={item?.direction || ''}><option value="">Not entered</option><option value="long">Long</option><option value="short">Short</option></select></label>
          <Field label="Entry time" name="entryTime" type="time" value={item?.entryTime}/>
          <Field label="Exit date" name="exitDate" type="date" value={item?.exitDate}/><Field label="Exit time" name="exitTime" type="time" value={item?.exitTime}/>
          <Field label="Net realized P/L (USD; closed trade only)" name="netPnl" type="number" step="0.01" value={item?.netPnl ?? item?.pnl}/>
          <details className="trade-advanced"><summary>Advanced trade details</summary>
            <Field label="Entry price" name="entryPrice" type="number" step="any" value={item?.entryPrice}/><Field label="Exit price" name="exitPrice" type="number" step="any" value={item?.exitPrice}/>
            <Field label="Quantity / contracts" name="quantity" type="number" min="0" step="any" value={item?.quantity}/><Field label="Planned stop" name="plannedStop" type="number" step="any" value={item?.plannedStop}/><Field label="Planned target" name="plannedTarget" type="number" step="any" value={item?.plannedTarget}/>
            <Field label="Planned risk (USD)" name="plannedRisk" type="number" min="0" step="any" value={item?.plannedRisk}/><Field label="Gross P/L (USD)" name="grossPnl" type="number" step="any" value={item?.grossPnl}/><Field label="Trading fees (USD)" name="fees" type="number" min="0" step="any" value={item?.fees}/><Field label="Realized R-multiple (optional; auto-calculates from net P/L and planned risk when blank)" name="realizedR" type="number" step="any" value={item?.realizedR}/>
            <label>Strategy<input name="strategy" defaultValue={item?.strategy || ''} list="trading-strategy-labels"/></label><datalist id="trading-strategy-labels">{[...(model.tradingPerformance?.strategyProfiles || []), ...(research.find(record=>record.kind==='academy')?.data?.strategies || [])].map(strategy=><option key={strategy.name||strategy} value={strategy.name||strategy}/>)}</datalist>
            <label>Strategy / rule version captured<select name="strategyRuleVersion" defaultValue={item?.strategyRuleVersion || ''}><option value="">Not recorded</option>{(research.find(record=>record.kind==='academy')?.data?.strategies || []).filter(strategy=>!item?.strategy || strategy.name===item.strategy).map(strategy=><option key={strategy.id||strategy.name} value={`${strategy.id||strategy.name}@${strategy.version||1}`}>{strategy.name} · v{strategy.version||1}</option>)}</select></label>
            <label>Linked Academy concept<select name="linkedAcademyChapterId" defaultValue={item?.linkedAcademyChapterId || ''}><option value="">No linked concept</option>{(research.find(record=>record.kind==='academy')?.data?.books || []).flatMap(book=>(book.chapters||[]).filter(chapter=>!chapter.archived).map(chapter=><option key={chapter.id} value={chapter.id}>{book.title} · {chapter.title}</option>))}</select></label>
            <label>Linked Academy rule<select name="linkedAcademyRuleId" defaultValue={item?.linkedAcademyRuleId || ''}><option value="">No linked rule</option>{(research.find(record=>record.kind==='academy')?.data?.rules || []).map(rule=><option key={rule.id} value={rule.id}>{rule.name} · v{rule.version||1}</option>)}</select></label>
            <label>Linked Academy research<select name="linkedAcademyResearchId" defaultValue={item?.linkedAcademyResearchId || ''}><option value="">No linked research</option>{(research.find(record=>record.kind==='academy')?.data?.researchEntries || []).map(entry=><option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
            <label>Session<select name="session" defaultValue={item?.session || ''}><option value="">Not entered</option>{['Asia','London','NY AM','NY PM'].map(session=><option key={session}>{session}</option>)}</select></label>
            <Field label="Setup" name="setup" value={item?.setup}/><label>Tags (comma-separated)<input name="tags" defaultValue={Array.isArray(item?.tags)?item.tags.join(', '):item?.tags||''} list="trading-custom-tags"/></label><datalist id="trading-custom-tags">{(model.tradingPerformance?.customTags||[]).map(tag=><option key={tag} value={tag}/>)}</datalist>
            <Field label="369 sequence (optional)" name="pattern369" value={item?.pattern369}/><label>Linked 369 research observation<select name="linked369ObservationId" defaultValue={item?.linked369ObservationId || ''}><option value="">None</option>{research.filter(record=>record.kind==='369-case').map(record=><option key={record.id} value={record.id}>{record.data.title}</option>)}</select></label>
            <label>Setup qualified by your checklist?<select name="qualifiedSetup" defaultValue={item?.qualifiedSetup?'on':'off'}><option value="off">Not marked fully qualified</option><option value="on">Fully qualified</option></select></label>
            <label>Daily rule status<select name="ruleStatus" defaultValue={item?.ruleStatus || 'unknown'}><option value="unknown">Not evaluated</option><option value="respected">Respected</option><option value="broken">Broken</option></select></label>
            {[['sweep','Liquidity sweep'],['stacking','Timeframe stacking'],['ssmt','SSMT'],['trueOpens','True Opens'],['bias','Directional bias'],['dol','Draw on Liquidity']].map(([key,label])=><label key={key}>{label}<select name={'checklist_'+key} defaultValue={item?.checklist?.[key] || 'unknown'}><option value="unknown">Not evaluated</option><option value="followed">Followed</option><option value="skipped">Skipped</option></select></label>)}
          </details>
          <label>Emotional state<select name="emotion" defaultValue={item?.emotion || ''}>
            {['','Calm','Focused','Anxious','Frustrated','Excited','Fearful','Other'].map(v => <option key={v} value={v}>{v || 'Select state'}</option>)}
          </select></label>
          <TextField label="Before-trade notes" name="beforeNotes" value={item?.beforeNotes}/><TextField label="After-trade notes" name="afterNotes" value={item?.afterNotes}/><TextField label="Trade notes" name="text" value={item?.text}/>
          <TextField label="Mistakes" name="mistakes" value={item?.mistakes}/><TextField label="Trade review and lessons" name="lessons" value={item?.lessons}/>
          <PictureField {...pictureProps}/>
          <p className="form-note">Realized results are recorded separately from savings. Future returns are uncertain.</p>
        </>}
        {type === 'board' && <>
          <Field label="Title" name="title" value={item?.title} required maxLength={240}/>
          <TextField label="Optional note, description or quote" name="quote" value={item?.quote ?? item?.description ?? item?.note} maxLength={6000}/>
          <PictureField {...pictureProps}/>
          {id && <div className="vision-order-controls"><span className="eyebrow">CARD ORDER</span>
            <button type="button" className="outline-button" disabled={boardPosition <= 0} onClick={() => setModel(current => ({ ...current, board: moveBoardItem(current.board, id, -1) }))}>Move earlier</button>
            <button type="button" className="outline-button" disabled={boardPosition < 0 || boardPosition >= model.board.length - 1} onClick={() => setModel(current => ({ ...current, board: moveBoardItem(current.board, id, 1) }))}>Move later</button>
          </div>}
        </>}
        {type === 'featured-reward' && <>
          <Field label="Title" name="title" value={item?.title} required maxLength={180}/>
          <TextField label="Optional description" name="description" value={item?.description} maxLength={3000}/>
          <PictureField {...pictureProps}/>
          <div className="reward-image-presets"><span className="eyebrow">SAVED IMAGE OPTIONS</span>
            <button type="button" className="outline-button" onClick={() => pictureProps.setPicture('/images/ferrari-kiambu-01.jpg')}>Use Ferrari concept image</button>
            <button type="button" className="outline-button" onClick={() => pictureProps.setPicture(AUDI_ALTERNATE_IMAGE)}>Use Black Audi R8 image</button>
          </div>
          <p className="form-note">You can also upload a picture you have permission to use. Your selection is saved with this account.</p>
        </>}
        {type === 'inspiration' && <>
          <Field label="Name" name="name" value={item?.name} required maxLength={160}/>
          <Field label="Source or role" name="source" value={item?.source} maxLength={240}/>
          <TextField label="Description" name="description" value={item?.description} maxLength={4000}/>
          <PictureField {...pictureProps}/>
          <Field label="Image credit / source (optional)" name="credit" value={item?.credit} maxLength={500}/>
        </>}
        {type === 'review' && <>
          <TextField label="Wins" name="wins" value={item?.wins}/>
          <TextField label="Lessons" name="lessons" value={item?.lessons}/>
          <TextField label="Next priorities" name="next" value={item?.next} required/>
        </>}
        {type === 'milestone' && <>
          <Field label="Milestone" name="title" value={item?.title} required maxLength={100}/>
          <Field label="Date" name="date" type="date" value={item?.date || dayKey()} required/>
        </>}
        {type === 'book' && <>
          <p className="form-note">{books.find(([key]) => key === id)?.[1]}</p>
          <label>Reading status<select name="status" defaultValue={item.status}>
            <option value="unread">Unread</option><option value="reading">Currently reading</option><option value="completed">Completed</option>
          </select></label>
          <Field label="Progress (%)" name="progress" type="number" min="0" max="100" step="1" value={item.progress}/>
          <TextField label="Optional notes" name="notes" value={item.notes}/>
        </>}
        {type === 'archetype' && <>
          <p className="form-note">Use a portrait you have permission to display. Credit its source.</p>
          <PictureField {...pictureProps}/>
          <Field label="Image credit / source" name="credit" value={item?.credit} required={Boolean(pictureProps.picture)}/>
        </>}
        {type === 'tesla-note' && <>
          <Field label="Title" name="title" value={item?.title} required/>
          <Field label="Date" name="date" type="date" value={item?.date || dayKey()} required/>
          <label>Type<select name="kind" defaultValue={item?.kind || 'Idea'}><option>Idea</option><option>Question</option><option>Personal note</option></select></label>
          <TextField label="Note" name="text" value={item?.text} required/>
        </>}
      </>}
    </Editor>}
    {backupOpen && <WorkspaceBackup model={model} records={research} onClose={() => setBackupOpen(false)} onRestore={restoreBackup}/>}
  </div>;
}
createRoot(document.getElementById('root')).render(<RecoveryBoundary label="IMPERIUM workspace" navigationLabel="Reload workspace" onNavigate={() => window.location.assign(window.location.pathname)}><AuthGate><App/></AuthGate></RecoveryBoundary>);
