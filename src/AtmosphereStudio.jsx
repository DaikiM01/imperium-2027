import React, { useEffect, useState } from 'react';
import { Play, Pause, Square, SkipForward, Volume2, VolumeX, ChevronUp, ChevronDown, Plus, Mic, Radio, Trash2, X } from 'lucide-react';
import { atmosphereProfiles, audioSections, createPlaylist, deletePlaylist, greetings, movePlaylist as movePlaylistOrder, movePlaylistTrack, playlistForSection, renamePlaylist, setPlaylistTrack } from './audioModel';
import { newId } from './Editor';
import { PageTitle, SectionHeading } from './Views';
import { MusicBank, Waveform } from './MusicBank';
import { Laurel } from './ImperialArt';
import { getAudioFile, putAudioFile } from './storage';
import { privateAudioSyncEnabled, removePrivateAudio, uploadPrivateAudio } from './privateAudioStorage';

function Toggle({ label, checked, onChange }) {
  return <label className="studio-toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)}/></label>;
}
function Volume({ label, value, onChange }) {
  return <label className="studio-volume"><span>{label}</span><input type="range" min="0" max="100" value={value} onChange={e => onChange(Number(e.target.value))}/><output>{value}%</output></label>;
}
export function AudioDock({ config, update, player, section, go, moreOpen = false }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { if (player.notice) setExpanded(true); }, [player.notice]);
  useEffect(() => { if (moreOpen) setExpanded(false); }, [moreOpen]);
  const previousSection = React.useRef(section);
  useEffect(() => { if (previousSection.current !== section) { previousSection.current = section; setExpanded(false); } }, [section]);
  const list = player.playlist?.startsWith('single:') ? { id: player.playlist, name: 'Single track' } :
    config.playlists.find(p => p.id === player.playlist) || playlistForSection(config, section);
  const track = config.tracks.find(t => t.id === player.track);
  const toggleMute = () => update(c => ({ ...c, muted: !c.muted }));
  return <>{expanded && <button type="button" className="dock-backdrop" aria-label="Close atmosphere player" onClick={() => setExpanded(false)}/>}<aside className={'audio-dock ' + (expanded ? 'expanded' : '')} aria-label="Persistent audio player">
    {expanded && <div className="dock-details">
      <div className="dock-heading"><strong>Atmosphere player</strong><button className="icon-control" onClick={() => setExpanded(false)} aria-label="Collapse player"><X size={16}/></button></div>
      <label>Playlist<select value={list?.id || ''} onChange={e => player.play(e.target.value, null, true)}>
        {!list && <option value="">Select playlist</option>}
        {list?.id.startsWith('single:') && <option value={list.id}>Single track</option>}
        {config.playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <Volume label="Global volume" value={config.volume} onChange={volume => update(c => ({ ...c, volume }))}/>
      <Toggle label="Silent mode" checked={config.silent} onChange={silent => update(c => ({ ...c, silent }))}/>
      <Waveform track={track} progress={player.progress}/>
      <div className="dock-actions">
        <button className="outline-button" onClick={player.stop}><Square size={14}/> Stop</button>
        <button className="outline-button" onClick={() => { setExpanded(false); go('Atmosphere'); }}>Audio studio</button>
      </div>
      {player.notice && <p role="status" className="audio-notice">{player.notice}</p>}
    </div>}
    <div className="dock-bar">
      <button className="dock-title" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-label="Expand audio player">
        <span className={'sound-indicator ' + (player.playing ? 'is-playing' : '')}><i/><i/><i/><i/></span>
        <span><strong>{track?.name || 'Atmosphere'}</strong><small>{player.playing ? list?.name : player.blocked ? 'Playback paused by browser' : 'Audio off'}</small></span>
      </button>
      <button className="icon-control" onClick={() => { if (!player.track) setExpanded(true); (player.playing ? player.pause : player.resume)(); }} aria-label={player.playing ? 'Pause audio' : 'Play audio'}>{player.playing ? <Pause size={17}/> : <Play size={17}/>}</button>
      <button className="icon-control" onClick={toggleMute} aria-label={config.muted ? 'Unmute everything' : 'Mute everything'}>{config.muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button>
      <button className="icon-control dock-skip" onClick={player.skip} disabled={!player.track} aria-label="Skip track"><SkipForward size={17}/></button>
      <button className="icon-control dock-expand" onClick={() => setExpanded(!expanded)} aria-label={expanded ? 'Collapse player' : 'Expand player'}>{expanded ? <ChevronDown size={16}/> : <ChevronUp size={16}/>}</button>
    </div>
  </aside></>;
}
export function AtmosphereStudio({ config, update, player, initialTab = 'Profiles' }) {
  const [tab, setTab] = useState(initialTab);
  const [selected, setSelected] = useState(config.playlists[0]?.id || '');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [voices, setVoices] = useState([]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const refresh = () => setVoices(synth.getVoices());
    refresh(); synth.addEventListener('voiceschanged', refresh);
    return () => synth.removeEventListener('voiceschanged', refresh);
  }, []);
  const list = config.playlists.find(p => p.id === selected);
  const playlistTrackIds = Array.isArray(list?.trackIds) ? list.trackIds : [];
  const patch = values => update(c => ({ ...c, ...values }));
  const voice = values => update(c => ({ ...c, voice: { ...c.voice, ...values } }));
  async function addGreeting(e, profile) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) { setMessage('Choose an audio file.'); return; }
    try {
      const id = 'steward-' + newId();
      await putAudioFile({id, blob:file});
      update(c => ({...c, voice:{...c.voice, recordings:{...c.voice.recordings, [profile]:id}}}));
      setMessage('Original or licensed greeting saved on this device.');
    } catch { setMessage('The recording could not be saved.'); }
  }
  async function syncGreeting(profile) {
    if (!privateAudioSyncEnabled) { setMessage('Cross-device voice sync is disabled until the private Storage migration and direct two-account tests pass. The local recording is unchanged.'); return; }
    const id = config.voice.recordings[profile];
    if (!id) { setMessage('Choose a local original or licensed greeting first.'); return; }
    try {
      const local = await getAudioFile(id);
      if (!local?.blob) throw new Error('The local greeting is unavailable on this device.');
      const uploaded = await uploadPrivateAudio(local.blob, id, 'voice');
      const oldPath = config.voice.cloudRecordings?.[profile];
      voice({ cloudRecordings: { ...config.voice.cloudRecordings, [profile]: uploaded.path } });
      if (oldPath && oldPath !== uploaded.path) await removePrivateAudio(oldPath).catch(() => {});
      setMessage('Greeting synced to this authenticated account. The local original remains on this device.');
    } catch (error) { setMessage(error.message || 'Private greeting sync failed.'); }
  }
  function addPlaylist(e) {
    e.preventDefault();
    if (!name.trim()) return;
    const id = newId();
    update(c => createPlaylist(c, name, id));
    setSelected(id); setName('');
  }
  function movePlaylist(offset) {
    update(c => movePlaylistOrder(c, selected, offset));
  }
  function removePlaylist() {
    if (!list) return;
    if (config.playlists.length <= 1) { setMessage('Keep at least one playlist in your sound bank.'); return; }
    if (!window.confirm(`Delete “${list.name}”? Tracks remain in your music bank.`)) return;
    const fallbackId = config.playlists.find(item => item.id !== selected)?.id || '';
    update(c => deletePlaylist(c, selected));
    setSelected(fallbackId); setMessage('Playlist deleted. Its tracks remain in the music bank.');
  }
  const playlistSelect = (value, onChange) => <select value={value} onChange={e => onChange(e.target.value)}>
    {config.playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>;
  const trackSelect = (value, onChange) => <select value={value} onChange={e => onChange(e.target.value)}>
    <option value="">No sound selected</option>{config.tracks.filter(t => t.hasFile !== false).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>;
  return <>
    <PageTitle kicker="PERSONAL AUDIO SYSTEM" title="ATMOSPHERE">Build a listening environment from audio you own or have permission to use.</PageTitle>
    <div className="filter-row studio-tabs">{['Profiles','Music bank','Playlists','Automation','The Steward'].map(t =>
      <button key={t} className={tab === t ? 'active-filter' : ''} onClick={() => { setTab(t); setMessage(''); }}>{t}</button>)}</div>
    <div className="section-enter" key={tab}>
    {message && <p className="source-note" role="status">{message}</p>}
    {tab === 'Profiles' && <div className="studio-grid">{atmosphereProfiles.map(p => <article className="studio-card" key={p.id}>
      <div className="eyebrow"><Radio size={15}/> ATMOSPHERE PROFILE</div><h2>{p.name}</h2><p>{p.description}</p>
      <label>Profile playlist{playlistSelect(config.profilePlaylists[p.id], id => update(c => ({ ...c, profilePlaylists: { ...c.profilePlaylists, [p.id]: id } })))}</label>
      {p.id === 'inner' && <p className="source-note">Personal and trading journals have separate section playlists in Automation.</p>}
      <button className="outline-button" onClick={() => player.play(config.profilePlaylists[p.id], null, true)}><Play size={15}/> Play profile</button>
    </article>)}</div>}
    {tab === 'Music bank' && <MusicBank config={config} update={update} player={player}/>}
    {tab === 'Playlists' && <section className="studio-card">
      <SectionHeading eyebrow="CURATE AUDIO" title="Playlists"/>
      <form className="studio-inline" onSubmit={addPlaylist}><input aria-label="New playlist name" placeholder="New playlist name" value={name} onChange={e => setName(e.target.value)} required/>
        <button className="outline-button"><Plus size={15}/> Create</button></form>
      <label>Choose playlist{playlistSelect(selected, setSelected)}</label>
      {list && <><label>Playlist name<input value={list.name} onChange={e => update(c => renamePlaylist(c, list.id, e.target.value))}/></label>
        <div className="playlist-order-actions"><button type="button" className="outline-button" disabled={config.playlists.findIndex(p => p.id === selected) === 0} onClick={() => movePlaylist(-1)}><ChevronUp size={15}/> Move playlist up</button>
          <button type="button" className="outline-button" disabled={config.playlists.findIndex(p => p.id === selected) === config.playlists.length - 1} onClick={() => movePlaylist(1)}><ChevronDown size={15}/> Move playlist down</button></div>
        <p className="source-note">Select tracks from your sound bank. Playback follows the order shown.</p>
        {config.tracks.map(t => <Toggle key={t.id} label={t.name} checked={playlistTrackIds.includes(t.id)}
          onChange={checked => update(c => setPlaylistTrack(c, selected, t.id, checked))}/>)}
        <ol className="track-order">{playlistTrackIds.map((id, i) => {
          const track = config.tracks.find(item => item.id === id);
          return <li key={id}><span>{track?.name || `Unavailable track · ${id}`}</span>
            {track ? <><button type="button" className="icon-control" disabled={!i} aria-label={`Move ${track.name} up`} onClick={() => update(c => movePlaylistTrack(c, selected, id, -1))}><ChevronUp size={15}/></button><button type="button" className="icon-control" disabled={i === playlistTrackIds.length - 1} aria-label={`Move ${track.name} down`} onClick={() => update(c => movePlaylistTrack(c, selected, id, 1))}><ChevronDown size={15}/></button></> : <button type="button" className="icon-control" aria-label="Remove unavailable track from playlist" onClick={() => update(c => setPlaylistTrack(c, selected, id, false))}><X size={14}/></button>}
          </li>;
        })}</ol>
        {!playlistTrackIds.length && <p className="empty-state">This playlist is empty. Choose tracks above to build it.</p>}
        <div className="playlist-order-actions"><button type="button" className="outline-button" onClick={() => player.play(list.id, null, true)}><Play size={15}/> Play playlist</button><button type="button" className="danger-button" onClick={removePlaylist}><Trash2 size={15}/> Delete playlist</button></div></>}
    </section>}
    {tab === 'Automation' && <div className="studio-grid">
      <section className="studio-card"><h2>Playback settings</h2>
        {[['volume','Global volume'],['musicVolume','Music volume'],['effectsVolume','Effects volume']].map(([key,label]) =>
          <Volume key={key} label={label} value={config[key]} onChange={value => patch({ [key]: value })}/>)}
        {[['muted','Mute everything'],['autoSwitch','Switch playlists with sections while playing'],['shuffle','Shuffle tracks'],
          ['crossfade','Crossfade tracks'],['silent','Silent mode'],['navigationEffects','Navigation sound effects'],['achievementEffects','Achievement sound effects']].map(([key,label]) =>
          <Toggle key={key} label={label} checked={config[key]} onChange={value => patch({ [key]: value })}/>)}
        <label>Repeat<select value={config.repeat} onChange={e => patch({ repeat: e.target.value })}>
          <option value="off">Off</option><option value="all">Playlist</option><option value="one">Current track</option></select></label>
        <label>Navigation effect{trackSelect(config.navigationTrack, navigationTrack => patch({ navigationTrack }))}</label>
        <label>Achievement effect{trackSelect(config.achievementTrack, achievementTrack => patch({ achievementTrack }))}</label>
        <p className="source-note">Effects use your selected files. Automatic switching only runs after you start playback.</p>
      </section>
      <section className="studio-card"><h2>Section playlists</h2>
        {audioSections.map(section => <label key={section}>{section}<select value={config.sectionPlaylists[section] || ''} onChange={e =>
          update(c => ({ ...c, sectionPlaylists: { ...c.sectionPlaylists, [section]: e.target.value } }))}>
          <optgroup label="Profiles">{atmosphereProfiles.map(p => <option key={p.id} value={'profile:' + p.id}>{p.name}</option>)}</optgroup>
          <optgroup label="Playlists">{config.playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup></select></label>)}
      </section>
    </div>}
    {tab === 'The Steward' && <section className="studio-card steward-card"><div className="eyebrow"><Mic size={15}/> OPTIONAL VOICE</div>
      <h2>The Steward</h2><blockquote>“Welcome back, Master.”</blockquote>
      <p>Upload an original or licensed recording for each style. No natural voice recordings are bundled. Device speech is an optional, device-dependent preview. Audio sync remains gated until Storage ownership tests pass.</p>
      <Toggle label="Enable welcome voice" checked={config.voice.enabled} onChange={enabled => voice({ enabled })}/>
      <label>Voice profile<select value={config.voice.profile} onChange={e => voice({ profile: e.target.value })}>
        <option value="masculine">Masculine · refined</option><option value="feminine">Feminine · warm</option></select></label>
      {['masculine','feminine'].map(profile => <div className="voice-profile-controls" key={profile}>
        <strong>{profile === 'masculine' ? 'Masculine' : 'Feminine'} greeting</strong>
        <small>{config.voice.recordings[profile] ? config.voice.cloudRecordings?.[profile] ? 'Original saved locally and synced privately' : 'Recording saved locally' : config.voice.cloudRecordings?.[profile] ? 'Synced private recording' : 'No recording selected'}</small>
        <label className="outline-button upload-background">Add licensed recording<input type="file" accept="audio/*" onChange={e => addGreeting(e, profile)}/></label>
        <button className="outline-button" disabled={config.muted || config.silent} onClick={() => player.previewVoice(profile)}>Preview {profile}</button>
        {(config.voice.recordings[profile] || config.voice.cloudRecordings?.[profile]) && <button className="outline-button" disabled={!privateAudioSyncEnabled} onClick={() => syncGreeting(profile)}>Sync greeting to account</button>}
        {config.voice.recordings[profile] && <button className="text-link" onClick={() => voice({recordings:{...config.voice.recordings,[profile]:''}})}>Detach local recording</button>}
      </div>)}
      {message && <p role="status">{message}</p>}
      <label>Device preview voice<select value={config.voice.deviceVoices[config.voice.profile]} onChange={e =>
        voice({ deviceVoices: { ...config.voice.deviceVoices, [config.voice.profile]: e.target.value } })}>
        <option value="">No device voice selected</option>
        {config.voice.deviceVoices[config.voice.profile] && !voices.some(v => v.voiceURI === config.voice.deviceVoices[config.voice.profile]) &&
          <option value={config.voice.deviceVoices[config.voice.profile]}>Unavailable on this device</option>}
        {voices.filter(v => /^en(-|$)/i.test(v.lang)).map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}
      </select></label>
      <Volume label="Voice volume" value={config.voice.volume} onChange={volume => voice({ volume })}/>
      <label>Speech speed · {config.voice.rate.toFixed(2)}×<input type="range" min=".7" max="1.3" step=".05" value={config.voice.rate} onChange={e => voice({ rate: Number(e.target.value) })}/></label>
      <label>Greeting frequency<select value={config.voice.frequency} onChange={e => voice({ frequency: e.target.value })}>
        <option value="session">Once per browser session</option><option value="visit">Every visit</option><option value="manual">Manual replay only</option></select></label>
      <label>Greeting trigger<select value={config.voice.trigger} onChange={e => voice({trigger:e.target.value})}>
        <option value="entry">Entering IMPERIUM</option><option value="home">Entering Home</option></select></label>
      <Toggle label="Announce milestones" checked={config.voice.milestones} onChange={milestones => voice({ milestones })}/>
      <Toggle label="Announce weekly reviews" checked={config.voice.weekly} onChange={weekly => voice({ weekly })}/>
      <label>Greeting<select value={config.voice.greeting} onChange={e => voice({ greeting: e.target.value })}>
        {Object.entries(greetings).map(([id,line]) => <option key={id} value={id}>{line}</option>)}
        <option value="time">By time of day</option></select></label>
      {config.voice.greeting === 'time' && ['morning','afternoon','evening','night'].map(period => <label key={period}>{period}
        <select value={config.voice.timeGreetings[period]} onChange={e => voice({ timeGreetings: { ...config.voice.timeGreetings, [period]: e.target.value } })}>
          {Object.entries(greetings).map(([id,line]) => <option key={id} value={id}>{line}</option>)}</select></label>)}
      <Toggle label="Cinematic entrance" checked={config.voice.intro} onChange={intro => voice({ intro })}/>
      <button className="outline-button" disabled={!config.voice.enabled || config.muted || config.silent} onClick={() => player.speak()}><Volume2 size={16}/> Replay voice preview</button>
      {player.notice && <p role="status">{player.notice}</p>}
    </section>}
    </div>
  </>;
}
export function StewardEntry({ config, onEnter, onSkip, reduced, entering }) {
  const [music, setMusic] = useState(false);
  return <div className={'steward-entry ' + (entering ? 'revealing' : '')} role="dialog" aria-modal="true" aria-label="Enter IMPERIUM">
    <div className={'entry-orbit ' + (config.voice.intro && !reduced ? 'animated' : '')}><div className="entry-logo"><Laurel size={64}/><span>IMPERIUM</span></div></div>
    <div className="entry-caption">PERSONAL WORKSPACE · INITIALIZATION</div>
    {config.voice.intro && !reduced && <div className="entry-scan" aria-hidden="true"><i/></div>}
    <p>Enter your workspace to begin.</p>
    <label className="entry-music"><input type="checkbox" checked={music} onChange={e => setMusic(e.target.checked)}/> Start selected atmosphere</label>
    <button className="gold-button" disabled={entering} onClick={() => onEnter(music)}>Enter IMPERIUM</button>
    <button className="text-link" onClick={onSkip}>Skip entrance</button>
  </div>;
}
