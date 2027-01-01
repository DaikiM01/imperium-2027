import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Clock3, Moon, Play, RotateCcw, SkipForward, Volume2, X } from 'lucide-react';
import { displayGreeting } from './timeGreeting.js';
import { aureaDateParts, aureaTimeZone, defaultAureaConfig, eligibleAureaCodes, normalizeAureaConfig } from './aureaModel.js';
import { SaveChangesButton } from './PwaFoundation.jsx';
import { Laurel } from './ImperialArt';

const destinations = ['Overview', 'Home', 'Habits', 'The Forge', 'Trading zone', 'Personal journal', 'Philosophy'];
const weekDays = [[1,'Monday'],[2,'Tuesday'],[3,'Wednesday'],[4,'Thursday'],[5,'Friday'],[6,'Saturday'],[0,'Sunday']];
const fillTokens = (value, fields) => String(value || '').replaceAll('{name}', fields.name).replaceAll('{greeting}', fields.greeting);
function timeZoneValid(value) { try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(); return true; } catch { return false; } }
function AureaEmblem({ theme = 'chosen', size = 32 }) {
  if (theme !== 'phoenix') return <Laurel size={size}/>;
  return <svg width={size} height={size} viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M40 70Q30 52 20 41L5 10Q27 19 37 42Q32 25 17 17 M40 70Q50 52 60 41L75 10Q53 19 43 42Q48 25 63 17 M40 70Q30 47 40 30Q50 47 40 70Z M40 30l-5-7 5-11 5 11-5 7 M13 24l17 22 M67 24L50 46 M24 48l10 12 M56 48L46 60"/></svg>;
}

export function AureaSettings({ value, codes = [], personalName = '', theme = 'chosen', voice = {}, reduced = false, onChange, onPreview, onReplayHistory, onRemoveHistory, onSaveChanges }) {
  const config = normalizeAureaConfig(value);
  const [timeZoneDraft, setTimeZoneDraft] = useState(config.timezone);
  const [notificationTimeZoneDraft, setNotificationTimeZoneDraft] = useState(config.notification.timezone);
  useEffect(() => { setTimeZoneDraft(config.timezone); }, [config.timezone]);
  useEffect(() => { setNotificationTimeZoneDraft(config.notification.timezone); }, [config.notification.timezone]);
  const entries = useMemo(() => Array.isArray(codes) ? codes : [], [codes]);
  const available = eligibleAureaCodes(config, entries);
  const voiceEntries = ['masculine','feminine'].flatMap(profile => (voice?.bank?.[profile] || []).filter(entry => entry.enabled !== false && (entry.audioId || entry.cloudPath || entry.previousCloudPath))
    .map(entry => ({ profile, id: entry.id, label: `${profile === 'masculine' ? 'The Steward' : 'The Oracle'} · ${entry.name || 'Recording'}` })));
  const patch = change => onChange?.(current => ({ ...normalizeAureaConfig(current), ...change }));
  const patchNotification = change => onChange?.(current => { const normalized = normalizeAureaConfig(current); return { ...normalized, notification: { ...normalized.notification, ...change } }; });
  const setDay = (day, enabled) => patch({ days: enabled ? [...new Set([...config.days, day])].sort((a,b) => a-b) : config.days.length > 1 ? config.days.filter(value => value !== day) : config.days });
  const setNotificationDay = (day, enabled) => patchNotification({ days: enabled ? [...new Set([...config.notification.days, day])].sort((a,b) => a-b) : config.notification.days.length > 1 ? config.notification.days.filter(value => value !== day) : config.notification.days });
  const updateIds = (field, id, enabled) => patch({ [field]: enabled ? [...new Set([...config[field], id])] : config[field].filter(value => value !== id) });
  return <section className="panel aurea-settings" id="aurea-settings" aria-labelledby="aurea-settings-title">
    <div className="aurea-settings-heading"><div><span className="eyebrow">AUREA · THE AWAKENING</span><h2 id="aurea-settings-title">Your morning ritual</h2><p>Use the Personal Code entries already saved in this account.</p></div><AureaEmblem theme={theme} size={36}/></div>
    <label className="studio-toggle aurea-enable"><span><strong>Enable AUREA</strong><small>Optional in-app ritual. It never runs when IMPERIUM is closed.</small></span><input type="checkbox" checked={config.enabled} onChange={event => patch({ enabled: event.target.checked })}/></label>
    <div className="aurea-setting-grid">
      <label className="personal-field">Experience mode<select value={config.mode} onChange={event => patch({ mode: event.target.value })}><option value="cinematic">Cinematic</option><option value="minimal">Minimal</option><option value="instant">Instant</option><option value="disabled">Disabled</option></select></label>
      <label className="personal-field">Morning time<input type="time" value={config.morningTime} onChange={event => patch({ morningTime: event.target.value })}/></label>
      <label className="personal-field">Late opening<select value={config.lateBehavior} onChange={event => patch({ lateBehavior: event.target.value })}><option value="first-open">Show on first opening after the scheduled time</option><option value="skip">Skip after cutoff</option></select></label>
      {config.lateBehavior === 'skip' && <label className="personal-field">Latest opening time<input type="time" value={config.lateCutoff} onChange={event => patch({ lateCutoff: event.target.value })}/></label>}
      <label className="personal-field">Timezone<select value={config.timezoneMode} onChange={event => patch({ timezoneMode: event.target.value })}><option value="device">Follow device · {Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'}</option><option value="fixed">Use a fixed IANA timezone</option></select></label>
      {config.timezoneMode === 'fixed' && <label className="personal-field">Fixed timezone<input value={timeZoneDraft} onChange={event => setTimeZoneDraft(event.target.value)} onBlur={() => { if (timeZoneValid(timeZoneDraft)) patch({ timezone: timeZoneDraft }); }} placeholder="America/New_York"/><small>{timeZoneValid(timeZoneDraft) ? 'Valid IANA timezone' : 'Enter a valid IANA timezone, for example America/New_York.'}</small></label>}
    </div>
    <fieldset className="aurea-days"><legend>Ritual days</legend>{weekDays.map(([day,label]) => <label key={day}><input type="checkbox" checked={config.days.includes(day)} onChange={event => setDay(day,event.target.checked)}/><span>{label.slice(0,3)}</span></label>)}</fieldset>
    <label className="studio-toggle"><span>Launch automatically on the first eligible opening</span><input type="checkbox" checked={config.autoLaunchOnOpen} onChange={event => patch({ autoLaunchOnOpen: event.target.checked })}/></label>

    <div className="aurea-settings-subsection"><span className="eyebrow">THE DAILY CODE</span><div className="aurea-setting-grid">
      <label className="personal-field">Code pool<select value={config.selectionScope} onChange={event => patch({ selectionScope: event.target.value })}><option value="all">All Personal Code entries</option><option value="selected">Selected codes</option><option value="favorites">Favorite codes</option></select></label>
      <label className="personal-field">Selection method<select value={config.rotationMethod} onChange={event => patch({ rotationMethod: event.target.value })}><option value="random">Random · avoid yesterday where possible</option><option value="sequential">Sequential rotation</option><option value="manual">Manual selection</option><option value="fixed">Fixed personal code</option></select></label>
      {['manual','fixed'].includes(config.rotationMethod) && <label className="personal-field">{config.rotationMethod === 'fixed' ? 'Fixed code' : 'Manual default'}<select value={config.rotationMethod === 'fixed' ? config.fixedCodeId : config.manualCodeId} onChange={event => patch(config.rotationMethod === 'fixed' ? { fixedCodeId: event.target.value } : { manualCodeId: event.target.value })}><option value="">Choose a Personal Code</option>{available.map(entry => <option key={entry.id} value={entry.id}>{entry.title ? `${entry.title} · ` : ''}{entry.quote}</option>)}</select></label>}
    </div>
    {config.selectionScope !== 'all' && <div className="aurea-code-management"><p>{config.selectionScope === 'selected' ? 'Choose which existing codes are eligible.' : 'Choose which existing codes count as AUREA favorites.'} No code entry is edited or duplicated here.</p>
      {entries.length ? entries.map(entry => <article className="aurea-code-choice" key={entry.id}><label><input type="checkbox" checked={(config.selectionScope === 'selected' ? config.eligibleCodeIds : config.favoriteCodeIds).includes(entry.id)} onChange={event => updateIds(config.selectionScope === 'selected' ? 'eligibleCodeIds' : 'favoriteCodeIds', entry.id, event.target.checked)}/><span><strong>{entry.title || entry.quote}</strong>{entry.title && <small>{entry.quote}</small>}</span></label></article>) : <p className="aurea-empty">Create a code in Personal Code first.</p>}
    </div>}
    <div className="aurea-display-options"><label className="quote-choice"><input type="checkbox" checked={config.showDescription} onChange={event => patch({ showDescription: event.target.checked })}/><span>Show the saved description or meaning</span></label><label className="quote-choice"><input type="checkbox" checked={config.showAttribution} onChange={event => patch({ showAttribution: event.target.checked })}/><span>Show saved author attribution</span></label><label className="quote-choice"><input type="checkbox" checked={config.showDateTime} onChange={event => patch({ showDateTime: event.target.checked })}/><span>Show date and time</span></label><label className="quote-choice"><input type="checkbox" checked={config.replayAllowed} onChange={event => patch({ replayAllowed: event.target.checked })}/><span>Allow replaying today’s ritual</span></label></div>
    {config.selectionScope !== 'all' && available.length === 0 && <p className="aurea-empty">There are no eligible codes in this pool. AUREA will use a neutral greeting until you choose one.</p>}
    <p className="form-note">The current Personal Code collection has no category field, so selection is managed by all, selected, or favorite entries.</p></div>

    <div className="aurea-settings-subsection"><span className="eyebrow">GREETING & PRESENTATION</span><div className="aurea-setting-grid">
      <label className="personal-field">Greeting<select value={config.greetingMode} onChange={event => patch({ greetingMode: event.target.value })}><option value="dynamic">Time-based local greeting</option><option value="custom">Custom wording</option></select></label>
      {config.greetingMode === 'custom' && <label className="personal-field">Greeting wording<input value={config.greetingText} maxLength={120} onChange={event => patch({ greetingText: event.target.value })} placeholder="Good morning, {name}."/></label>}
      <label className="personal-field">Account title override<input value={config.accountTitle} maxLength={48} onChange={event => patch({ accountTitle: event.target.value })} placeholder={personalName || 'Monarch or Phoenix'}/></label>
      <label className="personal-field">Introductory wording<input value={config.introduction} maxLength={200} onChange={event => patch({ introduction: event.target.value })}/></label>
      <label className="personal-field">Closing wording<input value={config.closing} maxLength={160} onChange={event => patch({ closing: event.target.value })}/></label>
      <label className="personal-field">Animation duration<input type="range" min="1000" max="7000" step="250" value={config.modeDurationMs} onChange={event => patch({ modeDurationMs: Number(event.target.value) })}/><small>{(config.modeDurationMs / 1000).toFixed(2)} seconds</small></label>
      <label className="personal-field">Animation intensity<select value={config.animationIntensity} onChange={event => patch({ animationIntensity: event.target.value })}><option value="minimal">Minimal</option><option value="subtle">Subtle</option><option value="strong">Strong</option></select></label>
      <label className="personal-field">Emblem presentation<select value={config.emblemPresentation} onChange={event => patch({ emblemPresentation: event.target.value })}><option value="sequence-and-identity">Sequence and account emblem</option><option value="sequence">Sequence 369</option><option value="identity">Account emblem</option></select></label>
      <label className="personal-field">Typography<select value={config.typography} onChange={event => patch({ typography: event.target.value })}><option value="serif">Imperial serif</option><option value="compact">Compact</option></select></label>
      <label className="personal-field">Begin my day opens<select value={config.defaultDestination} onChange={event => patch({ defaultDestination: event.target.value })}>{destinations.map(destination => <option key={destination} value={destination}>{destination === 'Overview' ? 'Command Center' : destination}</option>)}</select></label>
    </div></div>

    <div className="aurea-settings-subsection"><span className="eyebrow">STEWARD & ORACLE</span><div className="aurea-setting-grid">
      <label className="personal-field">Voice behavior<select value={config.voiceMode} onChange={event => patch({ voiceMode: event.target.value })}><option value="ask">Ask each morning</option><option value="steward">Always The Steward</option><option value="oracle">Always The Oracle</option><option value="random">Random eligible voice</option><option value="fixed-recording">Fixed recording</option><option value="silent">Silent</option></select></label>
      {config.voiceMode === 'ask' && <label className="personal-field">Preferred starting voice<select value={config.voiceProfile} onChange={event => patch({ voiceProfile: event.target.value })}><option value="masculine">The Steward</option><option value="feminine">The Oracle</option></select></label>}
      {config.voiceMode === 'fixed-recording' && <label className="personal-field">Fixed recording<select value={`${config.fixedRecordingProfile}:${config.fixedRecordingId}`} onChange={event => { const [profile,id] = event.target.value.split(':'); patch({ fixedRecordingProfile: profile, fixedRecordingId: id }); }}><option value="masculine:">Choose a recording</option>{voiceEntries.map(entry => <option key={`${entry.profile}:${entry.id}`} value={`${entry.profile}:${entry.id}`}>{entry.label}</option>)}</select></label>}
      <label className="personal-field">AUREA voice volume<input type="range" min="0" max="100" value={config.voiceVolume} onChange={event => patch({ voiceVolume: Number(event.target.value) })}/><small>{config.voiceVolume}% · separate from music volume</small></label>
    </div><p className="form-note">Voice playback uses the existing private Voice Banks and shared audio player. It starts only after an intentional tap.</p></div>

    <div className="aurea-settings-subsection aurea-notification-settings"><span className="eyebrow">MORNING NOTIFICATION · PREFERENCE ONLY</span><p>Delivery is not configured in this build. Saving these preferences does not schedule or send a notification.</p>
      <label className="studio-toggle"><span>Enable the intended daily notification</span><input type="checkbox" checked={config.notification.enabled} onChange={event => patchNotification({ enabled: event.target.checked })}/></label>
      <div className="aurea-setting-grid"><label className="personal-field">Notification time<input type="time" value={config.notification.time} onChange={event => patchNotification({ time: event.target.value })}/></label>
        <label className="personal-field">Notification wording<input value={config.notification.wording} maxLength={160} onChange={event => patchNotification({ wording: event.target.value })}/></label>
        <label className="personal-field">Privacy<select value={config.notification.privacy} onChange={event => patchNotification({ privacy: event.target.value })}><option value="discreet">Discreet · no code in alert</option><option value="full">Show saved code text</option></select></label>
        <label className="personal-field">Notification timezone<select value={config.notification.timezoneMode} onChange={event => patchNotification({ timezoneMode: event.target.value })}><option value="ritual">Follow AUREA timezone</option><option value="device">Follow this device</option><option value="fixed">Use a fixed IANA timezone</option></select></label>
        {config.notification.timezoneMode === 'fixed' && <label className="personal-field">Fixed notification timezone<input value={notificationTimeZoneDraft} onChange={event => setNotificationTimeZoneDraft(event.target.value)} onBlur={() => { if (timeZoneValid(notificationTimeZoneDraft)) patchNotification({ timezone: notificationTimeZoneDraft }); }} placeholder="America/New_York"/><small>{timeZoneValid(notificationTimeZoneDraft) ? 'Valid IANA timezone' : 'Enter a valid IANA timezone.'}</small></label>}
      </div>
      <label className="studio-toggle"><span>Use this device only<small>Preference for future notification registration; delivery is not active.</small></span><input type="checkbox" checked={config.notification.deviceOnly} onChange={event => patchNotification({ deviceOnly: event.target.checked })}/></label>
      <label className="quote-choice"><input type="checkbox" checked={config.notification.includeCode} onChange={event => patchNotification({ includeCode: event.target.checked })}/><span>Include today’s personal code when privacy is set to Full</span></label>
      <fieldset className="aurea-days"><legend>Notification days</legend>{weekDays.map(([day,label]) => <label key={day}><input type="checkbox" checked={config.notification.days.includes(day)} onChange={event => setNotificationDay(day,event.target.checked)}/><span>{label.slice(0,3)}</span></label>)}</fieldset>
      <div className="aurea-setting-grid"><label className="personal-field">Quiet hours begin<input type="time" value={config.notification.quietStart} onChange={event => patchNotification({ quietStart: event.target.value })}/></label><label className="personal-field">Quiet hours end<input type="time" value={config.notification.quietEnd} onChange={event => patchNotification({ quietEnd: event.target.value })}/></label></div>
      <p className="form-note">No notification permission is requested automatically. A future opt-in flow will request permission from a direct action.</p>
    </div>

    <div className="aurea-settings-subsection"><div className="aurea-history-heading"><span className="eyebrow">RITUAL HISTORY</span><button type="button" className="outline-button" onClick={() => onPreview?.({ preview: true })}><Play size={14}/> Preview AUREA</button></div>
      {!config.history.length ? <p className="aurea-empty">Previous revelations will appear here.</p> : <div className="aurea-history-list">{[...config.history].reverse().map(entry => <article className="aurea-history-row" key={entry.dayKey}><span><strong>{entry.dayKey}</strong><small>{entry.snapshot?.quote || 'The selected code has since been removed'} · {entry.status}</small></span><button type="button" className="small-icon" disabled={!config.replayAllowed} aria-label={`Replay AUREA for ${entry.dayKey}`} onClick={() => onReplayHistory?.(entry)}><RotateCcw size={15}/></button><button type="button" className="small-icon" aria-label={`Remove AUREA history for ${entry.dayKey}`} onClick={() => { if (window.confirm(`Remove AUREA history for ${entry.dayKey}? The Personal Code entry will remain unchanged.`)) onRemoveHistory?.(entry.dayKey); }}><X size={15}/></button></article>)}</div>}
    </div>
    <div className="aurea-settings-actions"><button type="button" className="text-link" onClick={() => { if (window.confirm('Reset AUREA preferences only? Ritual history, Personal Code, recordings, wallpapers and other records will remain unchanged.')) onChange?.(current => { const previous = normalizeAureaConfig(current); return { ...defaultAureaConfig, history: previous.history, dailySelection: previous.dailySelection }; }); }}>Reset AUREA preferences</button>{onSaveChanges && <SaveChangesButton onSaveChanges={onSaveChanges}/>}</div>
  </section>;
}

function Sequence369({ intensity = 'subtle', animated = true, theme = 'chosen', emblemPresentation = 'sequence-and-identity', emblem }) {
  return <div className={`aurea-sequence aurea-intensity-${intensity} ${animated ? 'is-animated' : ''}`} aria-label="Sequence 369 emblem">
    {emblemPresentation !== 'identity' && <svg className="aurea-sequence-svg" viewBox="0 0 240 240" role="img" aria-label="The Sequence 369"><circle className="aurea-ring aurea-ring-outer" cx="120" cy="120" r="104"/><circle className="aurea-ring aurea-ring-dotted" cx="120" cy="120" r="85"/><path className="aurea-triangle" d="M120 45 50 166h140Z"/><circle className="aurea-node" cx="120" cy="45" r="13"/><circle className="aurea-node" cx="50" cy="166" r="13"/><circle className="aurea-node" cx="190" cy="166" r="13"/><text x="120" y="50">3</text><text x="50" y="171">6</text><text x="190" y="171">9</text><path className="aurea-imperial-i" d="M103 95h34v7h-12v38h12v7h-34v-7h12v-38h-12Z"/></svg>}
    {emblemPresentation !== 'sequence' && <span className="aurea-account-emblem">{emblem || <AureaEmblem theme={theme} size={32}/>}</span>}
  </div>;
}

export function AureaRitual({ config: value, selection, codes = [], name = 'Monarch', theme = 'chosen', defaultVoiceProfile = '', reduced = false, replay = false, playerNotice = '', voicePlaying = false, onPlayVoice, onStopVoice, onChooseCode, onReveal, onComplete, onSkip, onClose }) {
  const config = normalizeAureaConfig(value);
  const timezone = aureaTimeZone(config, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [stage, setStage] = useState(config.mode === 'instant' || config.mode === 'disabled' ? 2 : 0);
  const [voice, setVoice] = useState(config.voiceMode === 'silent' ? 'silent' : config.voiceMode === 'oracle' ? 'feminine' : config.voiceMode === 'steward' ? 'masculine' : config.voiceMode === 'fixed-recording' ? config.fixedRecordingProfile : defaultVoiceProfile || config.voiceProfile);
  const [codeChoice, setCodeChoice] = useState(selection?.codeId || config.manualCodeId || '');
  const [revealed, setRevealed] = useState(Boolean(selection?.revealedAt));
  const [message, setMessage] = useState('');
  const context = aureaDateParts(new Date(), timezone);
  const accountTitle = config.accountTitle || name || (theme === 'phoenix' ? 'Phoenix' : 'Monarch');
  const greeting = displayGreeting(new Date(), accountTitle, timezone);
  const greetingText = config.greetingMode === 'custom' && config.greetingText.trim()
    ? fillTokens(config.greetingText, { name: accountTitle, greeting }) : greeting;
  const currentSelection = selection?.codeId === codeChoice ? selection : null;
  const code = currentSelection?.snapshot || codes.find(item => item.id === codeChoice) || selection?.snapshot || null;
  const eligible = eligibleAureaCodes(config, codes);
  const showChoice = config.rotationMethod === 'manual' && !revealed;
  useEffect(() => {
    if (stage !== 0) return undefined;
    const duration = reduced || config.mode === 'minimal' ? 1200 : config.modeDurationMs;
    const timeout = window.setTimeout(() => setStage(1), duration);
    return () => window.clearTimeout(timeout);
  }, [stage, reduced, config.mode, config.modeDurationMs]);
  useEffect(() => {
    const escape = event => { if (event.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);
  const reveal = () => {
    let selected = selection;
    if (config.rotationMethod === 'manual' && codeChoice) selected = onChooseCode?.(codeChoice) || selected;
    onReveal?.(selected || selection);
    setRevealed(true); setStage(2);
  };
  const play = () => {
    if (voice === 'silent') { setMessage('Silent entry is selected.'); return; }
    const selectedProfile = voice;
    if (config.voiceMode === 'fixed-recording' && selectedProfile === config.fixedRecordingProfile && !config.fixedRecordingId) {
      setMessage('Choose a fixed recording in AUREA settings, or select the other voice for this ritual.'); return;
    }
    const recordingId = config.voiceMode === 'fixed-recording' && selectedProfile === config.fixedRecordingProfile ? config.fixedRecordingId : '';
    const started = onPlayVoice?.(selectedProfile, recordingId, config.voiceVolume);
    setMessage(started ? `Playing ${selectedProfile === 'masculine' ? 'The Steward' : 'The Oracle'}.` : 'Voice playback is unavailable. You can continue silently.');
  };
  return <div className={`aurea-overlay aurea-type-${config.typography} ${reduced ? 'aurea-reduced' : ''}`} role="dialog" aria-modal="true" aria-label="AUREA morning ritual">
    <div className="aurea-ritual-frame">
      <header className="aurea-ritual-header"><span className="aurea-brand-mark">IMPERIUM <small>MMXXVII</small></span><span className="aurea-header-day">{context.dayKey}</span><button type="button" className="aurea-close" aria-label="Skip AUREA today" onClick={onSkip}><X size={18}/></button></header>
      <div className="aurea-stage-meter" aria-label={`Stage ${stage + 1} of 5`}>{[0,1,2,3,4].map(index => <i key={index} className={index <= stage ? 'active' : ''}/>)}</div>
      {stage === 0 && <section className="aurea-stage aurea-awakening"><Sequence369 intensity={config.animationIntensity} theme={theme} emblemPresentation={config.emblemPresentation}/><span className="eyebrow">STAGE I · THE AWAKENING</span><h1>A new campaign begins.</h1><p className="aurea-muted">{reduced ? 'A quiet moment before the day.' : 'Return to the center. Choose your direction.'}</p><button type="button" className="aurea-continue" onClick={() => setStage(1)}>Continue <ChevronRight size={16}/></button></section>}
      {stage === 1 && <section className="aurea-stage aurea-greeting-stage"><span className="eyebrow">STAGE II · THE GREETING</span><h1>{greetingText}</h1>{config.introduction && <p>{fillTokens(config.introduction, { name: accountTitle, greeting })}</p>}{config.showDateTime && <div className="aurea-date-line"><Clock3 size={15}/>{new Date().toLocaleDateString(undefined, { weekday:'long', month:'long', day:'numeric', year:'numeric', timeZone:timezone })} · {timezone}</div>}{showChoice && <label className="personal-field aurea-manual-code">Choose today’s Personal Code<select value={codeChoice} onChange={event => setCodeChoice(event.target.value)}><option value="">Choose a code</option>{eligible.map(entry => <option key={entry.id} value={entry.id}>{entry.title ? `${entry.title} · ` : ''}{entry.quote}</option>)}</select></label>}<button type="button" className="aurea-continue" onClick={reveal}>Reveal today’s code <ChevronRight size={16}/></button></section>}
      {stage === 2 && <section className="aurea-stage aurea-revelation-stage"><span className="eyebrow">STAGE III · THE REVELATION</span>{showChoice && <label className="personal-field aurea-manual-code">Choose today’s Personal Code<select value={codeChoice} onChange={event => setCodeChoice(event.target.value)}><option value="">Choose a code</option>{eligible.map(entry => <option key={entry.id} value={entry.id}>{entry.title ? `${entry.title} · ` : ''}{entry.quote}</option>)}</select></label>}
        <div className={`aurea-code-reveal ${revealed ? 'revealed' : ''}`}>
          {revealed && code ? <><small>{code.title || 'PERSONAL CODE'}</small><blockquote>{code.quote}</blockquote>{config.showDescription && code.description && <p>{code.description}</p>}{config.showAttribution && code.author && <cite>— {code.author}</cite>}</>
            : <><small>YOUR PERSONAL CODE</small><div className="aurea-veil">{code ? 'A principle chosen for today.' : 'A quiet beginning. Your Personal Code can be added at any time.'}</div></>}
        </div>
        {!revealed && <button type="button" className="aurea-continue" onClick={reveal}>Reveal today’s code <ChevronRight size={16}/></button>}
        {revealed && <button type="button" className="aurea-continue" onClick={() => setStage(3)}>Continue <ChevronRight size={16}/></button>}
      </section>}
      {stage === 3 && <section className="aurea-stage aurea-voice-stage"><span className="eyebrow">STAGE IV · VOICE SELECTION</span><h1>Choose how you enter.</h1><div className="aurea-voice-choices" role="group" aria-label="AUREA voice selection">
          <button type="button" className={voice === 'masculine' ? 'selected' : ''} aria-pressed={voice === 'masculine'} onClick={() => { setVoice('masculine'); setMessage(''); }}><AureaEmblem theme="chosen" size={22}/><span>The Steward<small>Male voice</small></span></button>
          <button type="button" className={voice === 'feminine' ? 'selected' : ''} aria-pressed={voice === 'feminine'} onClick={() => { setVoice('feminine'); setMessage(''); }}><AureaEmblem theme="phoenix" size={22}/><span>The Oracle<small>Female voice</small></span></button>
          <button type="button" className={voice === 'silent' ? 'selected' : ''} aria-pressed={voice === 'silent'} onClick={() => { setVoice('silent'); setMessage('Silent entry is selected.'); }}><Moon size={19}/><span>Silent<small>Begin in stillness</small></span></button>
        </div><div className="aurea-voice-actions"><button type="button" className="outline-button" disabled={voicePlaying || voice === 'silent'} onClick={play}><Volume2 size={15}/> Play greeting</button>{voicePlaying && <button type="button" className="text-link" onClick={onStopVoice}>Stop voice</button>}</div>{(message || playerNotice) && <p className="aurea-player-notice" role="status">{playerNotice || message}</p>}<button type="button" className="aurea-continue" onClick={() => setStage(4)}>Continue <ChevronRight size={16}/></button></section>}
      {stage === 4 && <section className="aurea-stage aurea-begin-stage"><Sequence369 intensity="minimal" animated={!reduced} theme={theme} emblemPresentation="identity" emblem={<AureaEmblem theme={theme} size={34}/>} /><span className="eyebrow">STAGE V · THE CAMPAIGN</span><h1>{fillTokens(config.closing, { name: accountTitle, greeting }) || 'Begin with intention.'}</h1><p>Your day is yours to shape.</p><button type="button" className="aurea-begin" onClick={() => onComplete?.(config.defaultDestination)}><Check size={17}/> Begin my day <ArrowRight size={17}/></button></section>}
      <footer className="aurea-ritual-footer"><button type="button" className="text-link" onClick={onSkip}><SkipForward size={14}/> Skip today</button>{replay && <span>Replay · {selection?.dayKey}</span>}<button type="button" className="text-link" onClick={() => setStage(Math.min(4, stage + 1))} disabled={stage >= 4}>Continue</button></footer>
    </div>
  </div>;
}
