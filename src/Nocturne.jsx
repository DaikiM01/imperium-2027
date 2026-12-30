import React, { useEffect, useState } from 'react';
import { Moon, Play, Pause, Square, Clock3, Shuffle, Repeat2, Sun, Smartphone, Volume2 } from 'lucide-react';
import { formatAudioTime, nightDeadline, nightPlaybackIds } from './audioQueue';
import { PersonalEmblem } from './PersonalExperience';

function Volume({ value, onChange }) {
  return <label className="nocturne-volume"><span><Volume2 size={15}/> Night volume</span><input type="range" min="0" max="100" value={value} onChange={event => onChange(Number(event.target.value))}/><output>{value}%</output></label>;
}

export function Nocturne({ config, update, player, theme = 'chosen', identity = 'The Chosen One', onOpenPlaylists, standalone = false }) {
  const prefs = config.nocturne || {};
  const tracks = Array.isArray(config.tracks) ? config.tracks : [];
  const playlists = Array.isArray(config.playlists) ? config.playlists : [];
  const nightIds = nightPlaybackIds(config, prefs);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!prefs.sessionActive) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [prefs.sessionActive]);
  const patch = values => update(current => ({ ...current, nocturne: { ...(current.nocturne || {}), ...values } }));
  const active = Boolean(prefs.sessionActive);
  const remaining = player.nightRemaining ?? (prefs.activeUntil ? Math.max(0, prefs.activeUntil - now) : null);
  const commonDurations = [15,30,60,90,120];
  const begin = () => {
    const deadline = prefs.allNight ? null : nightDeadline(Date.now(), prefs.durationMinutes || 60);
    patch({ sessionActive: true, activeUntil: deadline });
    const started = player.beginNightSession();
    if (!started) patch({ sessionActive: false, activeUntil: null });
  };
  return <section className={'nocturne-page ' + (standalone ? 'nocturne-standalone' : '')}>
    <article className="nocturne-hero">
      <div className="nocturne-ring nocturne-ring-one"/><div className="nocturne-ring nocturne-ring-two"/>
      <div className="nocturne-stars" aria-hidden="true">·　　✦　　　　　·　　　✧　　　·</div>
      <div className="nocturne-moon" aria-hidden="true"><Moon size={35} strokeWidth={1}/></div>
      <span className="eyebrow">IMPERIUM · ATMOSPHERE</span>
      <h2>NOCTURNE</h2>
      <p className="nocturne-subtitle">The Sovereign’s Rest</p>
      <blockquote>Even an empire must rest.<br/>Tomorrow, we rise again.</blockquote>
      <div className="nocturne-identity"><PersonalEmblem theme={theme} size={24}/><small>{identity}</small></div>
      {active && <div className="nocturne-live" role="status"><i/> Night session active{remaining !== null ? ` · ${formatAudioTime(Math.ceil(remaining / 1000))} remaining` : ' · All night'}</div>}
      {!active && prefs.lastSessionStatus === 'completed' && <div className="nocturne-live" role="status">Last timed session completed</div>}
    </article>

    <div className="nocturne-grid">
      <section className="nocturne-card">
        <div className="eyebrow"><Moon size={14}/> NIGHT SOUND</div>
        <h3>Choose the atmosphere</h3>
        <label>Source<select value={prefs.source || 'playlist'} onChange={event => patch({ source: event.target.value })}>
          <option value="playlist">Saved playlist</option><option value="selected">Selected songs</option><option value="favorites">Favorites</option>
        </select></label>
        {prefs.source === 'playlist' && <>
          <label>Playlist<select value={prefs.playlistId || 'vault-night'} onChange={event => patch({ playlistId: event.target.value })}>
            {playlists.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <button type="button" className="text-link" onClick={onOpenPlaylists}>Edit playlists, including Night</button>
        </>}
        {prefs.source === 'selected' && <div className="nocturne-track-picks" aria-label="Choose night tracks">
          {tracks.filter(track => track.hasFile !== false || track.storagePath || track.cloudPath).map(track => <label key={track.id} className="nocturne-pick">
            <input type="checkbox" checked={(prefs.trackIds || []).includes(track.id)} onChange={event => {
              const selected = new Set(prefs.trackIds || []);
              if (event.target.checked) selected.add(track.id); else selected.delete(track.id);
              patch({ trackIds: [...selected] });
            }}/><span>{track.name}<small>{track.artist || 'Audio library'}</small></span>
          </label>)}
          {!tracks.some(track => track.hasFile !== false || track.storagePath || track.cloudPath) && <p className="source-note">Attach playable files in Music Bank to choose individual tracks.</p>}
        </div>}
        {prefs.source === 'favorites' && <p className="source-note">Night mode uses your favorited playable tracks without copying the audio files. {nightIds.length} available.</p>}
        <Volume value={prefs.volume ?? 24} onChange={volume => patch({ volume })}/>
        <div className="nocturne-control-row">
          <label className="studio-toggle"><span><Shuffle size={14}/> Shuffle</span><input type="checkbox" checked={!!prefs.shuffle} onChange={event => patch({ shuffle: event.target.checked })}/></label>
          <label>Repeat<select value={prefs.repeat || 'all'} onChange={event => patch({ repeat: event.target.value })}>
            <option value="off">Off</option><option value="one">Current song</option><option value="all">Playlist / queue</option>
          </select></label>
        </div>
      </section>

      <section className="nocturne-card">
        <div className="eyebrow"><Clock3 size={14}/> REST SESSION</div>
        <h3>Set the night</h3>
        <label className="studio-toggle"><span>All-night playback</span><input type="checkbox" checked={!!prefs.allNight} onChange={event => patch({ allNight: event.target.checked })}/></label>
        {!prefs.allNight && <>
          <label>Sleep timer<select value={commonDurations.includes(Number(prefs.durationMinutes)) ? String(prefs.durationMinutes) : 'custom'} onChange={event => patch({ durationMinutes: event.target.value === 'custom' ? (commonDurations.includes(Number(prefs.durationMinutes)) ? 180 : Number(prefs.durationMinutes)) : Number(event.target.value) })}>
            {commonDurations.map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}<option value="custom">Custom duration</option>
          </select></label>
          {!commonDurations.includes(Number(prefs.durationMinutes)) && <label>Custom duration · minutes<input type="number" min="1" max="720" step="1" value={prefs.durationMinutes || 180} onChange={event => patch({ durationMinutes: Math.max(1, Math.min(720, Number(event.target.value) || 1)) })}/></label>}
        </>}
        <label className="studio-toggle"><span>Gradual fade-out</span><input type="checkbox" checked={prefs.fadeEnabled !== false} onChange={event => patch({ fadeEnabled: event.target.checked })}/></label>
        {prefs.fadeEnabled !== false && <label>Fade duration<select value={prefs.fadeSeconds ?? 30} onChange={event => patch({ fadeSeconds: Number(event.target.value) })}>
          {[10,20,30,60,120].map(seconds => <option value={seconds} key={seconds}>{seconds} seconds</option>)}
        </select></label>}
        <label className="studio-toggle"><span><Smartphone size={14}/> Keep screen awake</span><input type="checkbox" checked={!!prefs.keepAwake} onChange={event => { const enabled = event.target.checked; patch({ keepAwake: enabled }); if (enabled && active) player.requestWakeLock?.(); }}/></label>
        <p className="source-note">{player.wakeLockStatus === 'active' ? 'Screen wake lock active.' : player.wakeLockStatus === 'unavailable' ? 'This browser or device could not keep the screen awake.' : 'Screen wake is requested only when the browser supports it.'}</p>
        <p className="source-note">Playback may be paused by the operating system if the browser is suspended. The absolute timer is reconciled when IMPERIUM resumes.</p>
        <div className="nocturne-session-actions">
          {!active ? <button type="button" className="gold-button" onClick={begin}><Play size={15}/> Begin night session</button> : <>
            <button type="button" className="outline-button" onClick={player.playing ? player.pause : player.resume}>{player.playing ? <Pause size={15}/> : <Play size={15}/>} {player.playing ? 'Pause music' : 'Resume music'}</button>
            <button type="button" className="outline-button" onClick={player.endNightSession}><Square size={14}/> End night session</button>
          </>}
        </div>
      </section>

      <section className="nocturne-card nocturne-display-card">
        <div className="eyebrow"><Sun size={14}/> RESTING DISPLAY</div>
        <h3>Choose a resting display</h3>
        <div className="nocturne-display-options" role="group" aria-label="Resting display">
          {[['none','Standard'],['celestial','Celestial'],['blackout','Blackout']].map(([value,label]) => <button type="button" key={value} className={prefs.display === value ? 'selected' : ''} aria-pressed={prefs.display === value} onClick={() => patch({ display: value })}>{label}</button>)}
        </div>
        <p className="source-note">Celestial and Blackout appear only during an active night session. Blackout dims the app; it cannot turn off your display or operating system.</p>
        {active && <div className="nocturne-now-playing"><span className={'sound-indicator ' + (player.playing ? 'is-playing' : '')}><i/><i/><i/><i/></span>
          <span><strong>{config.tracks.find(track => track.id === player.track)?.name || 'No track selected'}</strong><small>{remaining === null ? 'All-night session' : `${formatAudioTime(Math.ceil(remaining / 1000))} remaining`}</small></span></div>}
      </section>
    </div>
  </section>;
}

export function NightDisplay({ config, player, theme, name, onExitDisplay }) {
  const prefs = config?.nocturne;
  const [now, setNow] = useState(Date.now());
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!prefs?.sessionActive || !['celestial','blackout'].includes(prefs.display)) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const key = event => { if (event.key === 'Escape') onExitDisplay(); };
    window.addEventListener('keydown', key);
    return () => { window.clearInterval(timer); window.removeEventListener('keydown', key); };
  }, [prefs?.sessionActive, prefs?.display, onExitDisplay]);
  useEffect(() => setRevealed(false), [prefs?.display]);
  if (!prefs?.sessionActive || !['celestial','blackout'].includes(prefs.display)) return null;
  const left = player.nightRemaining ?? (prefs.activeUntil ? Math.max(0, prefs.activeUntil - now) : null);
  const time = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (prefs.display === 'blackout') return <div className={'night-display blackout-display ' + (theme === 'phoenix' ? 'theme-phoenix' : '')}
    aria-label="Blackout resting display" onClick={() => setRevealed(true)}>
    <button type="button" className="blackout-reveal" onClick={event => { event.stopPropagation(); setRevealed(true); }}>Reveal controls</button>
    {revealed && <div className="blackout-controls" onClick={event => event.stopPropagation()}>
      <p>{player.playing ? 'Night music playing' : 'Night session active'}{left === null ? ' · all night' : ` · ${formatAudioTime(Math.ceil(left / 1000))} remaining`}</p>
      <button type="button" className="outline-button" onClick={player.endNightSession}>End night session</button>
      <button type="button" className="text-link" onClick={onExitDisplay}>Exit Blackout · Esc</button>
    </div>}
  </div>;
  return <div className={'night-display celestial-display ' + (theme === 'phoenix' ? 'theme-phoenix' : '')}>
    <div className="celestial-orbit celestial-orbit-a"/><div className="celestial-orbit celestial-orbit-b"/>
    <Moon size={42} strokeWidth={1} aria-hidden="true"/>
    <p className="eyebrow">IMPERIUM · NOCTURNE</p><h2>{name || 'Monarch'}</h2>
    <time>{time}</time>
    <p>{player.playing ? 'Resting atmosphere active' : 'Night session active'}</p>
    {left !== null && <small>{formatAudioTime(Math.ceil(left / 1000))} remaining</small>}
    <button type="button" className="text-link" onClick={onExitDisplay}>Reveal command center · Esc</button>
  </div>;
}

