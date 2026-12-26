import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AuthGate } from './AuthGate.jsx';
import { createRoot } from 'react-dom/client';
import { Menu, Settings, ChevronRight, X, Search, SlidersHorizontal } from 'lucide-react';
import { initialGoals, initialHabits, quotes, dayKey } from './data';
import { legacyData, readWorkspace, writeWorkspace, restoreWorkspace } from './storage';
import { Laurel } from './ImperialArt';
import {
  navGroups, GoalsView, HabitsView, JournalView, ReviewsView,
  BoardView, AchievementsView, PhilosophyView,
} from './Views';
import { Editor, Field, TextField, PictureField, nullableNumber, newId } from './Editor';
import { books, readingState, normalizeReading } from './library';
import { DashboardQuote, ArchetypesView, LibraryView, TeslaView } from './Extras';
import { readResearch } from './researchStore';
import { WorkspaceBackup } from './WorkspaceBackup.jsx';
import { defaultAudio, normalizeAudio, playlistForSection } from './audioModel';
import { useAtmosphere } from './useAtmosphere';
import { AtmosphereStudio, AudioDock, StewardEntry } from './AtmosphereStudio';
import { NavigationGroups, CommandRail, CommandBar, useCommandShortcut } from './Navigation';
import { CommandDashboard } from './CommandDashboard';
import { TradingConsole } from './TradingConsole';
import { PerformanceLab } from './PerformanceLab';
import { TradingPlanner } from './TradingPlanner';
import { AmbientBackground, PersonalHome, PersonalizationView, PersonalInspiration, PersonalEmblem } from './PersonalExperience';
import { normalizePersonalization } from './personalization';
import './styles.css';
import './layout.css';
import './imperium.css';
import './extensions.css';
import './experience.css';
import './cinematic.css';
import './command-system.css';
import './personalization.css';

const ResearchLab = lazy(() => import('./ResearchLab').then(module => ({ default: module.ResearchLab })));

function initialWorkspace() {
  const old = legacyData();
  return {
    version: 1, name: old.name, goals: structuredClone(initialGoals),
    habits: initialHabits, history: {}, trades: [], reviews: {}, milestones: [],
    reading: {}, archetypeImages: {}, teslaNotes: [], audio: defaultAudio(), appearance: { reducedEffects: false },
    journal: old.journal.map((item, i) => ({ ...item, id: 'legacy-journal-' + i })),
    board: [
      ...quotes.slice(0, 3).map(([quote], i) => ({ id: 'quote-' + i, title: 'Personal code', quote, picture: '' })),
      ...old.intentions.map((text, i) => ({ id: 'legacy-board-' + i, title: 'Intention', quote: String(text), picture: '' })),
    ],
  };
}
function TradingZone({ model, open, go, initialTab, research, setResearch, researchStatus, onSection, updateTrading }) {
  const [tab, setTab] = useState(initialTab === 'lab' ? 'lab' : 'journal');
  return <>
    <TradingConsole trades={model.trades}/>
    <div className="filter-row zone-tabs">
      <button className={tab === 'journal' ? 'active-filter' : ''} onClick={() => { setTab('journal'); onSection('Trading journal'); }}>Trading journal</button>
      <button className={tab === 'lab' ? 'active-filter' : ''} onClick={() => { setTab('lab'); onSection('Infinite Sequence'); }}>369 research laboratory</button>
      <button className={tab === 'performance' ? 'active-filter' : ''} onClick={() => { setTab('performance'); onSection('Trading zone'); }}>Performance explorer</button>
      <button className={tab === 'planner' ? 'active-filter' : ''} onClick={() => { setTab('planner'); onSection('Trading zone'); }}>Planner & accounts</button>
    </div>
    {tab === 'performance' ? <PerformanceLab trades={model.trades} settings={model.tradingPerformance} update={fn => updateTrading('tradingPerformance',fn)}/> :
      tab === 'planner' ? <TradingPlanner value={model.tradingPlanner} update={fn => updateTrading('tradingPlanner',fn)}/> :
      tab === 'journal' ? <JournalView model={model} open={open} trading/> :
      researchStatus === 'ready' ? <Suspense fallback={<p className="empty-state">Opening research ledger…</p>}>
        <ResearchLab records={research} setRecords={setResearch} trades={model.trades} go={go} open={open}/>
      </Suspense> :
      <p className="empty-state">{researchStatus === 'error' ? 'Research storage could not be opened. Your saved data has not been changed.' : 'Opening research ledger…'}</p>}
  </>;
}
function App() {
  const [model, setModel] = useState(initialWorkspace);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [page, setPage] = useState('Home');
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
  const writes = useRef(Promise.resolve());
  const section = page === 'Trading zone' ? zoneSection : page;
  const player = useAtmosphere(model.audio, section, ready);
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

  useEffect(() => {
    let active = true;
    readWorkspace().then(saved => {
      if (!active) return;
      if (saved) setModel({ ...initialWorkspace(), ...saved,
        audio: normalizeAudio(saved.audio || (saved.atmosphere ? { volume: saved.atmosphere.volume, muted: saved.atmosphere.muted } : undefined)) });
      const voice = normalizeAudio(saved?.audio).voice;
      let greeted = false;
      try { greeted = sessionStorage.getItem('imperium-voice-played') === 'yes'; } catch {}
      const hasVoice = voice.recordings[voice.profile] || voice.deviceVoices[voice.profile];
      if (voice.intro || voice.enabled && hasVoice && voice.frequency !== 'manual' && (voice.frequency === 'visit' || !greeted)) setEntryOpen(true);
      setReady(true);
    }).catch(() => { if (active) setStorageError('Local storage could not be opened. Changes will not be saved.'); });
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
    writes.current = writes.current.catch(() => {}).then(() => writeWorkspace(model))
      .then(() => setStorageError(''))
      .catch(() => setStorageError('Could not save locally. Check available device storage before closing this page.'));
  }, [model, ready]);

  function go(next, pillar = '') {
    const voice = model.audio.voice;
    let greeted = false;
    try { greeted = sessionStorage.getItem('imperium-voice-played') === 'yes'; } catch {}
    if (next === 'Home' && page !== 'Home' && voice.trigger === 'home' && voice.frequency !== 'manual' &&
        (voice.frequency === 'visit' || !greeted) && player.speak()) {
      try { sessionStorage.setItem('imperium-voice-played', 'yes'); } catch {}
    }
    if (next === 'Trading zone') setZoneSection(pillar === 'lab' ? 'Infinite Sequence' : 'Trading journal');
    setPage(next); setSelected(pillar); setMore(false); window.scrollTo({ top: 0 });
  }
  function open(type, id) {
    if (type === 'toggle') {
      const habitId = typeof id === 'object' ? id.id : id;
      const date = typeof id === 'object' ? id.date : dayKey();
      setModel(m => {
        const checks = m.history[date] || [];
        return { ...m, history: { ...m.history, [date]: checks.includes(habitId) ? checks.filter(x => x !== habitId) : [...checks, habitId] } };
      });
      return;
    }
    setEditor({ type, id });
  }
  function save(data, picture) {
    const { type, id } = editor;
    if (type === 'milestone' && !id) { player.effect('achievement'); player.speak('milestone'); }
    if (type === 'review' && id?.startsWith('weekly:')) player.speak('weekly');
    setModel(m => {
      const upsert = (list, item) => id ? list.map(x => x.id === id ? item : x) : [item, ...list];
      if (type === 'goal') return { ...m, goals: { ...m.goals, [id]: {
        title: data.title.trim(), unit: data.unit.trim(), target: nullableNumber(data.target),
        current: nullableNumber(data.current), deadline: data.deadline,
      } } };
      if (type === 'settings') return { ...m, name: data.name.trim(),
        appearance: { ...m.appearance, reducedEffects: data.reducedEffects === 'on' },
        audio: { ...m.audio, voice: { ...m.audio.voice, intro: data.intro === 'on' } } };
      if (type === 'book') return { ...m, reading: { ...m.reading, [id]: normalizeReading(data.status, data.progress, data.notes) } };
      if (type === 'archetype') return { ...m, archetypeImages: { ...m.archetypeImages, [id]: { picture, credit: data.credit || '' } } };
      if (type === 'habit') return { ...m, habits: [...m.habits, { id: newId(), label: data.label.trim() }] };
      if (type === 'review') return { ...m, reviews: { ...m.reviews, [id]: { wins: data.wins, lessons: data.lessons, next: data.next } } };
      const item = { ...data, id: id || newId(), ...(type === 'trade' || type === 'board' ? { picture } : {}) };
      if (type === 'trade') { item.pnl = nullableNumber(data.pnl); return { ...m, trades: upsert(m.trades, item) }; }
      if (type === 'journal') return { ...m, journal: upsert(m.journal, item) };
      if (type === 'board') return { ...m, board: upsert(m.board, item) };
      if (type === 'milestone') return { ...m, milestones: upsert(m.milestones, item) };
      if (type === 'tesla-note') return { ...m, teslaNotes: upsert(m.teslaNotes, item) };
      return m;
    });
    setEditor(null);
  }
  function remove() {
    const key = { trade: 'trades', journal: 'journal', board: 'board', milestone: 'milestones', 'tesla-note': 'teslaNotes' }[editor.type];
    if (key) setModel(m => ({ ...m, [key]: m[key].filter(x => x.id !== editor.id) }));
    setEditor(null);
  }
  async function restoreBackup({ workspace, records, audioFiles }) {
    await writes.current.catch(() => {});
    player.stop();
    const restored = { ...initialWorkspace(), ...workspace, audio: normalizeAudio(workspace.audio) };
    await restoreWorkspace(restored, records, audioFiles);
    setModel(restored);
    setResearch(records);
    setResearchStatus('ready');
  }
  function finishEntry(activate, music = false) {
    if (activate) {
      const voice = model.audio.voice;
      let greeted = false;
      try { greeted = sessionStorage.getItem('imperium-voice-played') === 'yes'; } catch {}
      if (voice.frequency !== 'manual' && (voice.frequency === 'visit' || !greeted) && player.speak()) {
        try { sessionStorage.setItem('imperium-voice-played', 'yes'); } catch {}
      }
      const list = playlistForSection(model.audio, 'Overview');
      if (music && list) player.play(list.id, null, true);
    }
    try { sessionStorage.setItem('imperium-entered', 'yes'); } catch {}
    if (!activate || reduced || !model.audio.voice.intro) { setEntryOpen(false); return; }
    setEntering(true);
    window.setTimeout(() => { setEntryOpen(false); setEntering(false); }, 650);
  }
  const { type, id } = editor || {};
  const item = type === 'goal' ? model.goals[id]
    : type === 'review' ? model.reviews[id]
    : type === 'trade' ? model.trades.find(x => x.id === id)
    : type === 'journal' ? model.journal.find(x => x.id === id)
    : type === 'board' ? model.board.find(x => x.id === id)
    : type === 'milestone' ? model.milestones.find(x => x.id === id)
    : type === 'book' ? readingState(model, id)
    : type === 'archetype' ? model.archetypeImages[id]
    : type === 'tesla-note' ? model.teslaNotes.find(x => x.id === id) : null;
  const titles = { goal: 'Edit goal tracker', settings: 'Your space', habit: 'Add habit', trade: id ? 'Edit trade' : 'New trade',
    journal: id ? 'Edit reflection' : 'New reflection', board: id ? 'Edit board item' : 'New board item',
    review: 'Write review', milestone: id ? 'Edit milestone' : 'New milestone',
    book: 'Reading progress', archetype: 'Portrait and credit', 'tesla-note': id ? 'Edit Tesla note' : 'New Tesla note' };
  const content = { model, go, open };
  return <div className={'app-shell imperium theme-' + personal.theme + ' ' + (reduced || !personal.effects ? 'reduced-effects' : 'cinematic-ui')}>
    <AmbientBackground prefs={personal} page={page === 'Trading zone' && ['Infinite Sequence','Trading journal'].includes(zoneSection) ? zoneSection : page} reduced={reduced}/>
    <CommandRail items={navGroups} page={page} go={go} open={open} name={model.name} theme={personal.theme}/>
    <main className="main">
      <DashboardQuote/>
      <div className="workspace-notice" role="note">
        <strong>Private account workspace</strong>
        <span>Your workspace syncs to your authenticated account. Keep sensitive information out until your Supabase RLS migration has been applied and tested.</span>
      </div>
      <header className="topbar"><button className="system-brand" onClick={() => go('Home')}><PersonalEmblem theme={personal.theme} size={25}/><span>IMPERIUM</span><small>PERSONAL OS</small></button>
        <div className="system-location"><ChevronRight size={13}/><span>{page === 'Trading zone' && zoneSection === 'Infinite Sequence' ? 'Infinite Sequence' : page}</span></div>
        <button className="command-trigger" aria-label="Open command bar" onClick={() => setCommandOpen(true)}><Search size={16}/><span>Command bar</span><kbd>⌘ K</kbd></button>
        <div className="today"><span className="live-dot"/> {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()}</div>
        <button className="small-icon" aria-label="Personalization" onClick={() => go('Personalization')}><SlidersHorizontal size={18}/></button>
        <button className="small-icon" aria-label="Workspace settings" onClick={() => open('settings')}><Settings size={18}/></button>
      </header>
      {storageError && <div className="storage-warning" role="alert">{storageError}</div>}
      {!ready && !storageError ? <p className="empty-state loading-workspace">Opening your workspace…</p> : <div className="page-content page-enter" key={page}>
        {page === 'Home' && <PersonalHome prefs={personal} model={model} go={go}/>}
        {page === 'Personalization' && <PersonalizationView prefs={personal} update={updatePersonal} reduced={reduced}/>}
        {page === 'Overview' && <CommandDashboard {...content} personal={personal}/>}
        {page === 'Goal pillars' && <GoalsView {...content} selected={selected} setSelected={setSelected}/>}
        {page === 'Habits' && <HabitsView {...content}/>}
        {page === 'Trading zone' && <TradingZone key={selected} {...content} initialTab={selected} research={research} setResearch={setResearch} researchStatus={researchStatus} onSection={setZoneSection}
          updateTrading={(key, fn) => setModel(m => ({...m, [key]:fn(m[key] || {})}))}/>}
        {page === 'Personal journal' && <JournalView {...content}/>}
        {page === 'Reviews' && <ReviewsView {...content}/>}
        {page === 'Vision board' && <BoardView {...content} inspiration={<PersonalInspiration prefs={personal} model={model} open={open}/>}/>}
        {page === 'Achievements' && <AchievementsView {...content}/>}
        {page === 'Philosophy' && <PhilosophyView/>}
        {page === 'The Library' && <LibraryView {...content} updateBook={(id, value) => setModel(m => ({ ...m, reading: { ...m.reading, [id]: value } }))}/>}
        {page === 'The Archetypes' && <ArchetypesView {...content} inspiration={<PersonalInspiration prefs={personal} model={model} open={open}/>}/>}
        {page === 'The Mind of Tesla' && <TeslaView {...content}/>}
        {page === 'Atmosphere' && <AtmosphereStudio key={selected} initialTab={selected === 'steward' ? 'The Steward' : 'Profiles'} config={model.audio} update={updateAudio} player={player}/>}
        {page === 'Overview' && <div className="quick-links">{navGroups.slice(9).map(([label, Icon]) =>
          <button key={label} onClick={() => go(label)}><Icon size={18}/>{label}<ChevronRight size={15}/></button>)}
          <button onClick={() => go('Trading zone', 'lab')}><span>369</span>Research laboratory<ChevronRight size={15}/></button></div>}
      </div>}
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {[[ 'Home', navGroups[0][1] ], navGroups[1], navGroups[2], navGroups[3], navGroups[4]].map(([label, Icon]) => <button key={label} className={page === label ? 'selected' : ''} onClick={() => go(label)}>
        <Icon size={19}/><span>{{ Home: 'Home', 'Goal pillars': 'Goals', Habits: 'Habits', 'Trading zone': 'Trade', 'Personal journal': 'Journal' }[label]}</span></button>)}
      <button className={more || !['Home', ...navGroups.slice(1, 5).map(([label]) => label)].includes(page) ? 'selected' : ''} onClick={() => setMore(!more)} aria-expanded={more}><Menu size={19}/><span>More</span></button>
    </nav>
    {more && <div className="more-sheet"><div className="dialog-heading"><h2>Workspace</h2><button className="small-icon" onClick={() => setMore(false)} aria-label="Close menu"><X size={18}/></button></div>
      <button className="nav-item" onClick={() => go('Overview')}>Dashboard</button>
      <button className="nav-item" onClick={() => go('Personalization')}>Personalization</button>
      <NavigationGroups items={navGroups} page={page} go={go} mobile/></div>}
    {ready && <AudioDock config={model.audio} update={updateAudio} player={player} section={section} go={go}/>}
    {commandOpen && <CommandBar items={navGroups} go={go} onClose={() => setCommandOpen(false)}/>}
    {entryOpen && <StewardEntry config={model.audio} reduced={reduced} entering={entering}
      onEnter={music => finishEntry(true, music)} onSkip={() => finishEntry(false)}/>}
    {editor && <Editor key={type + ':' + (id || 'new')} title={titles[type]} onClose={() => setEditor(null)} onSave={save}
      onDelete={id && ['trade','journal','board','milestone','tesla-note'].includes(type) ? remove : null} initialPicture={item?.picture || ''}>
      {pictureProps => <>
        {type === 'goal' && <>
          <Field label="Goal name" name="title" value={item.title} required maxLength={100}/>
          <Field label="Unit (USD, days, sessions…)" name="unit" value={item.unit} required maxLength={24}/>
          <Field label="Target" name="target" value={item.target} type="number" min="0.01" step="any"/>
          <Field label="Current progress" name="current" value={item.current} type="number" min="0" step="any"/>
          <Field label="Deadline" name="deadline" value={item.deadline} type="date"/>
          <p className="form-note">Leave unknown amounts blank. Debt progress means amount repaid; funding means amount saved for school.</p>
        </>}
        {type === 'settings' && <>
          <Field label="Display name" name="name" value={model.name} maxLength={40}/>
          <label className="studio-toggle">Reduced visual effects<input type="checkbox" name="reducedEffects" defaultChecked={!!model.appearance?.reducedEffects}/></label>
          <label className="studio-toggle">Cinematic entrance<input type="checkbox" name="intro" defaultChecked={!!model.audio.voice.intro}/></label>
          <button type="button" className="outline-button" onClick={() => { setEditor(null); go('Atmosphere', 'steward'); }}>Welcome voice settings</button>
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
          <Field label="Date" name="date" type="date" value={item?.date || dayKey()} required/>
          <Field label="Trade / session" name="title" value={item?.title} required maxLength={100}/>
          <Field label="Trading account label (optional)" name="account" value={item?.account} maxLength={80} list="trading-account-labels"/>
          <datalist id="trading-account-labels">{(model.tradingPlanner?.accounts || []).map(a => <option key={a} value={a}/>)}</datalist>
          <Field label="Realized profit / loss (USD, closed trades only)" name="pnl" type="number" step="0.01" value={item?.pnl}/>
          <label>Emotional state<select name="emotion" defaultValue={item?.emotion || ''}>
            {['','Calm','Focused','Anxious','Frustrated','Excited','Fearful','Other'].map(v => <option key={v} value={v}>{v || 'Select state'}</option>)}
          </select></label>
          <TextField label="Trade notes" name="text" value={item?.text}/>
          <TextField label="Lessons" name="lessons" value={item?.lessons}/>
          <PictureField {...pictureProps}/>
          <p className="form-note">Realized results are recorded separately from savings. Future returns are uncertain.</p>
        </>}
        {type === 'board' && <>
          <Field label="Title" name="title" value={item?.title} required maxLength={100}/>
          <TextField label="Quote or intention" name="quote" value={item?.quote} maxLength={350}/>
          <PictureField {...pictureProps}/>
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
createRoot(document.getElementById('root')).render(<AuthGate><App/></AuthGate>);
