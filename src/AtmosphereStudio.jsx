import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Square, SkipForward, SkipBack, Volume2, VolumeX, ChevronUp, ChevronDown, Plus, Mic, Radio, Trash2, X, Heart, Pencil, Check, Shuffle, Repeat2, ListPlus, Moon } from 'lucide-react';
import { atmosphereProfiles, audioSections, createPlaylist, deletePlaylist, duplicatePlaylist, greetings, movePlaylist as movePlaylistOrder, movePlaylistTrack, moveStewardRecording, upsertStewardRecording, deleteStewardRecording, playlistForSection, renamePlaylist, setPlaylistTrack, updatePlaylistMetadata } from './audioModel';
import { newId } from './Editor';
import { PageTitle, SectionHeading } from './Views';
import { MusicBank, Waveform } from './MusicBank';
import { Laurel } from './ImperialArt';
import { deleteAudioFile, getAudioFile, getAudioFiles, getStorageUser, putAudioFile, readPicture } from './storage';
import { AudioImportFlow } from './AudioImportFlow.jsx';
import { privateAudioSyncEnabled, removePrivateAudio, uploadPrivateAudio } from './privateAudioStorage';
import { AudioSyncPanel } from './AudioSyncPanel';
import { formatAudioTime } from './audioQueue';
import { SaveChangesButton } from './PwaFoundation.jsx';
import { OfflineAudioLibrary } from './OfflineAudioLibrary.jsx';

function Toggle({ label, checked, onChange }) {
  return <label className="studio-toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)}/></label>;
}
function Volume({ label, value, onChange }) {
  return <label className="studio-volume"><span>{label}</span><input type="range" min="0" max="100" value={value} onChange={e => onChange(Number(e.target.value))}/><output>{value}%</output></label>;
}
function displayTrackMetadata(track) {
  const name = String(track?.name || 'Untitled track');
  const artist = String(track?.artist || '').trim();
  if (artist) return { title: name, artist };
  const separator = ' — ';
  const split = name.lastIndexOf(separator);
  if (split > 0) {
    const candidate = name.slice(split + separator.length).trim();
    if (candidate && !/(?:artist|recording|version).*?(?:confirm|choose)|(?:confirm|choose).*?(?:artist|recording|version)/i.test(candidate)) {
      return { title: name.slice(0, split).trim(), artist: candidate };
    }
  }
  return { title: name, artist: 'Artist not entered' };
}
export function AudioDock({ config, update, player, section, go, moreOpen = false }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { if (moreOpen) setExpanded(false); }, [moreOpen]);
  useEffect(() => {
    if (!expanded) return undefined;
    const close = event => { if (event.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [expanded]);
  const previousSection = React.useRef(section);
  useEffect(() => { if (previousSection.current !== section) { previousSection.current = section; setExpanded(false); } }, [section]);
  const list = player.playlist?.startsWith('single:') ? { id: player.playlist, name: 'Single track' } :
    config.playlists.find(p => p.id === player.playlist) || playlistForSection(config, section);
  const track = config.tracks.find(t => t.id === player.track);
  const toggleMute = () => update(c => ({ ...c, muted: !c.muted }));
  return <>{expanded && <button type="button" className="dock-backdrop" aria-label="Close atmosphere player" onClick={event => { event.stopPropagation(); setExpanded(false); }}/>}<aside className={'audio-dock ' + (expanded ? 'expanded' : '')} aria-label="Persistent audio player" onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    {expanded && <div className="dock-details">
      <div className="dock-heading"><strong>Sound command</strong><button className="icon-control" onClick={() => setExpanded(false)} aria-label="Collapse player"><X size={16}/></button></div>
      <div className="dock-current"><span className="eyebrow">NOW PLAYING</span><strong>{track?.name || 'No track selected'}</strong><small>{track?.artist || (player.playing ? list?.name : 'Choose audio from Atmosphere')}</small></div>
      <label className="dock-progress" aria-label="Playback position"><input type="range" min="0" max={Math.max(1, player.duration || 0)} step=".1" value={Math.min(player.currentTime || 0, player.duration || 0)} disabled={!player.duration} onChange={event => player.seek?.(Number(event.target.value))}/><span>{formatAudioTime(player.currentTime)} / {formatAudioTime(player.duration)}</span></label>
      <div className="dock-transport">
        <button className="icon-control" onClick={player.previous} disabled={!player.track} aria-label="Previous track"><SkipBack size={16}/></button>
        <button className="icon-control dock-play" onClick={player.playing ? player.pause : player.resume} aria-label={player.playing ? 'Pause audio' : 'Play audio'}>{player.playing ? <Pause size={17}/> : <Play size={17}/>}</button>
        <button className="icon-control" onClick={player.skip} disabled={!player.track} aria-label="Next track"><SkipForward size={16}/></button>
        <button className={'icon-control ' + ((player.nightActive ? config.nocturne?.shuffle : config.shuffle) ? 'active' : '')} onClick={() => player.nightActive ? update(c => ({ ...c, nocturne: { ...c.nocturne, shuffle: !c.nocturne?.shuffle } })) : player.toggleShuffle?.()} aria-pressed={!!(player.nightActive ? config.nocturne?.shuffle : config.shuffle)} aria-label={(player.nightActive ? config.nocturne?.shuffle : config.shuffle) ? 'Turn shuffle off' : 'Turn shuffle on'}><Shuffle size={15}/></button>
        <label className="dock-repeat"><Repeat2 size={14}/><select aria-label="Repeat mode" value={player.nightActive ? (config.nocturne?.repeat || 'all') : (config.repeat || 'off')} onChange={event => player.nightActive ? update(c => ({ ...c, nocturne: { ...c.nocturne, repeat: event.target.value } })) : player.setRepeat?.(event.target.value)}><option value="off">Repeat off</option><option value="one">Repeat current song</option><option value="all">Repeat playlist or queue</option></select></label>
      </div>
      <label>Playlist<select value={list?.id || ''} onChange={e => player.play(e.target.value, null, true)}>
        {!list && <option value="">Select playlist</option>}
        {list?.id.startsWith('single:') && <option value={list.id}>Single track</option>}
        {config.playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <Volume label="Global volume" value={config.volume} onChange={volume => update(c => ({ ...c, volume }))}/>
      <Volume label={player.nightActive ? 'Night volume' : 'Music volume'} value={player.nightActive ? (config.nocturne?.volume ?? 24) : (config.musicVolume ?? 100)} onChange={volume => update(c => player.nightActive ? ({ ...c, nocturne: { ...c.nocturne, volume } }) : ({ ...c, musicVolume: volume }))}/>
      <Toggle label="Silent mode" checked={config.silent} onChange={silent => update(c => ({ ...c, silent }))}/>
      <div className="dock-visual"><Waveform track={track} progress={player.progress}/><span className={player.playing ? 'sound-indicator is-playing' : 'sound-indicator'} aria-label={player.playing ? 'Audio playing' : 'Audio paused'}><i/><i/><i/><i/></span></div>
      <section className="dock-queue" aria-label="Temporary playback queue"><div className="dock-queue-heading"><strong>Up next · temporary queue</strong><button className="text-link" type="button" disabled={!player.queue?.length} onClick={player.clearQueue}>Clear queue</button></div>
        {!player.queue?.length ? <small>Queue is empty. Saved playlists are unchanged.</small> : <ol>{player.queue.map((id, index) => {
          const queued = config.tracks.find(item => item.id === id);
          return <li key={`${id}-${index}`}><span>{queued?.name || 'Unavailable audio'}</span><div><button className="icon-control" disabled={!index} aria-label={`Move ${queued?.name || 'track'} up`} onClick={() => player.moveQueued(index, -1)}><ChevronUp size={14}/></button><button className="icon-control" disabled={index === player.queue.length - 1} aria-label={`Move ${queued?.name || 'track'} down`} onClick={() => player.moveQueued(index, 1)}><ChevronDown size={14}/></button><button className="icon-control" aria-label={`Remove ${queued?.name || 'track'} from queue`} onClick={() => player.removeQueued(index)}><X size={14}/></button></div></li>;
        })}</ol>}</section>
      <div className="dock-actions">
        {player.voicePlaying && <button className="outline-button" onClick={player.stopVoice}><Square size={14}/> Stop greeting</button>}
        <button className="outline-button" onClick={player.stop}><Square size={14}/> Stop audio</button>
        <button className="outline-button" onClick={() => { setExpanded(false); go('Atmosphere'); }}>Audio studio</button>
      </div>
      {player.notice && <p role="status" className="audio-notice">{player.notice}</p>}
    </div>}
    <div className="dock-bar">
      <button className="dock-title" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-label={expanded ? 'Collapse audio player' : 'Open audio command'}>
        <span className={'sound-indicator ' + (player.playing ? 'is-playing' : '')}><i/><i/><i/><i/></span>
        <span><strong>{track?.name || 'Atmosphere'}</strong><small>{player.playing ? list?.name : player.blocked ? 'Playback paused by browser' : player.notice || 'Audio off'}</small></span>
      </button>
      <button className="icon-control" onClick={player.playing ? player.pause : player.resume} aria-label={player.playing ? 'Pause audio' : 'Play audio'}>{player.playing ? <Pause size={17}/> : <Play size={17}/>}</button>
      <button className="icon-control" onClick={toggleMute} aria-label={config.muted ? 'Unmute everything' : 'Mute everything'}>{config.muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button>
      <button className="icon-control dock-skip" onClick={player.skip} disabled={!player.track} aria-label="Skip track"><SkipForward size={17}/></button>
      <button className="icon-control dock-expand" onClick={() => setExpanded(value => !value)} aria-label={expanded ? 'Collapse player' : 'Expand player'}>{expanded ? <ChevronDown size={16}/> : <ChevronUp size={16}/>}</button>
    </div>
  </aside></>;
}
function VoiceCollection({ profile, voice, update, persistAudio, player, muted = false, sharedFileIds = [] }) {
  const [draft, setDraft] = useState(null);
  const [replacementId, setReplacementId] = useState('');
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [syncingEntryId, setSyncingEntryId] = useState('');
  const entries = (Array.isArray(voice.bank?.[profile]) ? voice.bank[profile] : []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const [localAudioIds, setLocalAudioIds] = useState(() => new Set());
  const localAudioKey = JSON.stringify([getStorageUser(), entries.map(item => [item.audioId, item.localUpdatedAt])]);
  useEffect(() => {
    let active = true;
    getAudioFiles().then(files => {
      if (active) setLocalAudioIds(new Set((Array.isArray(files) ? files : []).map(file => String(file?.id || '')).filter(Boolean)));
    }).catch(() => { if (active) setLocalAudioIds(new Set()); });
    return () => { active = false; };
  }, [localAudioKey]);
  const collectionName = profile === 'masculine' ? 'The Steward' : 'The Oracle';
  const collectionTone = profile === 'masculine' ? 'Authority, ambition, discipline, determination and confidence.' : 'Warmth, encouragement, reassurance and motivation.';
  const patchVoice = transform => update(c => ({ ...c, voice: transform(c.voice) }));
  const saveVoice = transform => persistAudio
    ? persistAudio(current => ({ ...current, voice: transform(current.voice) }))
    : Promise.resolve(patchVoice(transform));
  async function saveNew(imported, reportStage) {
    if (!draft?.name?.trim()) throw new Error('Give this recording a name before saving.');
    if (busy) throw new Error('Another recording is still being saved. Wait for it to finish.');
    setBusy(true); setMessage('');
    const audioId = 'steward-' + newId();
    try {
      reportStage?.('saving');
      await putAudioFile({ id: audioId, blob: imported });
      const entry = { id: audioId, name: draft.name.trim(), transcript: draft.transcript.trim(), audioId, cloudPath: '', favorite: false, enabled: true, syncStatus: 'local-only', localUpdatedAt: Date.now(), order: entries.length, createdAt: new Date().toISOString() };
      await saveVoice(current => upsertStewardRecording(current, profile, entry));
      if (privateAudioSyncEnabled) return await sync(entry, reportStage);
      const local = { status: 'local', message: 'Recording saved locally. Private Audio Cloud synchronization is currently disabled.' };
      setMessage(local.message); return local;
    } catch (error) {
      await deleteAudioFile(audioId).catch(() => {});
      setMessage(error?.message || 'The recording could not be saved on this device.');
      throw error;
    }
    finally { setBusy(false); }
  }
  function saveMetadata(event) {
    event.preventDefault();
    if (!editing?.name?.trim()) { setMessage('Give this recording a name.'); return; }
    patchVoice(current => upsertStewardRecording(current, profile, { id: editing.id, name: editing.name.trim(), transcript: editing.transcript.trim() }));
    setEditing(null); setMessage('Recording details saved.');
  }
  async function replaceAudio(entry, imported, reportStage) {
    if (!imported || busy) return;
    setBusy(true); setMessage('');
    const oldAudioId = entry.audioId;
    const audioId = 'steward-' + newId();
    try {
      reportStage?.('saving');
      await putAudioFile({ id: audioId, blob: imported });
      const replacement = { ...entry, audioId, cloudPath: '', cloudSyncedAt: '', syncStatus: 'local-only', localUpdatedAt: Date.now(), previousCloudPath: entry.cloudPath || entry.previousCloudPath || '' };
      await saveVoice(current => {
        const updated = upsertStewardRecording(current, profile, replacement);
        return current.recordings?.[profile] === oldAudioId ? { ...updated, recordings: { ...updated.recordings, [profile]: audioId } } : updated;
      });
      if (privateAudioSyncEnabled) return await sync(replacement, reportStage);
      const local = { status: 'local', message: `Audio replaced for “${entry.name}” locally. The prior recording remains retained; cloud sync is disabled.` };
      setMessage(local.message); return local;
    } catch (error) {
      await deleteAudioFile(audioId).catch(() => {});
      setMessage(error?.message || 'The replacement recording could not be saved. The previous recording remains available.');
      throw error;
    }
    finally { setBusy(false); }
  }
  async function remove(entry) {
    if (!window.confirm(`Delete “${entry.name}” from ${collectionName}? This removes the bank entry and its local audio file.`)) return;
    patchVoice(current => deleteStewardRecording(current, profile, entry.id));
    const sharedByBank = ['masculine', 'feminine'].some(key => key !== profile && (voice.bank?.[key] || []).some(item => item.audioId === entry.audioId));
    const sharedByMusic = sharedFileIds.includes(entry.audioId);
    if (entry.audioId && !sharedByBank && !sharedByMusic) await deleteAudioFile(entry.audioId).catch(() => {});
    if (privateAudioSyncEnabled) for (const path of [entry.cloudPath, entry.previousCloudPath].filter(Boolean)) await removePrivateAudio(path).catch(() => {});
    setMessage('Recording removed. Other account data and music files were left alone.');
  }
  async function sync(entry, reportStage) {
    if (!privateAudioSyncEnabled) { const result = { status: 'local', message: 'Cross-device voice sync is disabled. The local recording is unchanged.' }; setMessage(result.message); return result; }
    if (!entry.audioId) { const result = { status: 'local', message: 'This recording has no local file to sync.' }; setMessage(result.message); return result; }
    setBusy(true); setSyncingEntryId(entry.id); setUploadProgress(0);
    try {
      reportStage?.('syncing');
      const local = await getAudioFile(entry.audioId);
      if (!local?.blob) throw new Error('The local recording is unavailable.');
      const oldPath = entry.cloudPath || entry.previousCloudPath;
      const uploaded = await uploadPrivateAudio(local.blob, entry.audioId, 'voice', { onProgress: setUploadProgress });
      await saveVoice(current => {
        const updated = upsertStewardRecording(current, profile, { id: entry.id, cloudPath: uploaded.path, cloudSyncedAt: uploaded.syncedAt,
          cloudSize: uploaded.size, cloudHash: uploaded.sha256, syncStatus: 'cloud-synced', syncError: '', previousCloudPath: '' });
        return current.recordings?.[profile] === entry.audioId
          ? { ...updated, cloudRecordings: { ...updated.cloudRecordings, [profile]: uploaded.path }, cloudSyncedAt: { ...updated.cloudSyncedAt, [profile]: uploaded.syncedAt } }
          : updated;
      });
      if (oldPath && oldPath !== uploaded.path) await removePrivateAudio(oldPath).catch(() => {});
      setMessage('Recording synchronized and verified in this account’s private cloud. The local original remains available.');
      return { status: 'synced', message: 'Cloud upload and playback verification completed.' };
    } catch (error) {
      await saveVoice(current => upsertStewardRecording(current, profile, { id: entry.id, syncStatus: 'upload-failed', syncError: error.message || 'Private voice sync failed.' })).catch(() => {});
      setMessage(error.message || 'Private voice sync failed. The local original remains available.');
      return { status: 'local', message: error.message || 'The local recording is saved, but Audio Cloud synchronization failed. Retry from the recording controls.' };
    } finally { setBusy(false); setSyncingEntryId(''); }
  }
  const eligibleFavorites = entries.filter(entry => entry.favorite && entry.enabled);
  return <section className="voice-collection" aria-label={`${collectionName} recording collection`}>
    <header className="voice-collection-heading"><div><span className="eyebrow">{profile === 'masculine' ? 'MALE COLLECTION' : 'FEMALE COLLECTION'}</span><h3>{collectionName}</h3><p>{collectionTone}</p></div><span className="voice-count">{entries.length} recording{entries.length === 1 ? '' : 's'}</span></header>
    <div className="voice-collection-controls"><label>Fixed favorite<select value={voice.fixedRecordingIds?.[profile] || ''} onChange={event => patchVoice(current => ({ ...current, fixedRecordingIds: { ...current.fixedRecordingIds, [profile]: event.target.value } }))}><option value="">Choose a favorite</option>{eligibleFavorites.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <button type="button" className="outline-button" onClick={() => { setDraft({ name: '', transcript: '' }); setMessage(''); }}><Plus size={14}/> Add recording</button></div>
    {draft && <div className="voice-recording-form"><label>Recording name<input autoFocus required maxLength="100" value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))}/></label><label>Optional transcript<textarea rows="2" maxLength="2000" value={draft.transcript} onChange={event => setDraft(current => ({ ...current, transcript: event.target.value }))}/></label>
      <AudioImportFlow saveLabel="Save recording" onSave={saveNew} onCancel={() => setDraft(null)}/></div>}
    <div className="voice-recording-list">{entries.map((entry, index) => <article className={'voice-recording-card ' + (!entry.enabled ? 'disabled' : '')} key={entry.id}>
      {editing?.id === entry.id ? <form className="voice-recording-edit" onSubmit={saveMetadata}><label>Name<input required maxLength="100" value={editing.name} onChange={event => setEditing(current => ({ ...current, name: event.target.value }))}/></label><label>Transcript<textarea rows="2" maxLength="2000" value={editing.transcript} onChange={event => setEditing(current => ({ ...current, transcript: event.target.value }))}/></label><button className="gold-button" type="submit">Save details</button><button type="button" className="text-link" onClick={() => setEditing(null)}>Cancel</button></form> : <>
        <div className="voice-recording-main"><span className="voice-recording-mark"><Mic size={15}/></span><div><strong>{entry.name}</strong>{entry.transcript && <small>{entry.transcript}</small>}<small>{entry.syncStatus === 'upload-failed' ? 'Upload failed — Retry' : entry.cloudPath && (entry.cloudSyncedAt || entry.cloudVerifiedAt || entry.syncStatus === 'cloud-synced') ? 'Cloud synchronized' : entry.cloudPath ? 'Checking private cloud' : entry.audioId && localAudioIds.has(entry.audioId) ? 'Local only' : entry.audioId ? 'Original file required' : 'Original file required'}{entry.legacy ? ' · retained existing upload' : ''}</small></div></div>
        <div className="voice-recording-actions"><button type="button" className="icon-control" aria-label={`Preview ${entry.name}`} disabled={!entry.enabled || (!entry.cloudPath && !localAudioIds.has(entry.audioId)) || muted} onClick={() => player.previewVoice(profile, entry.id)}><Play size={15}/></button><button type="button" className={'icon-control ' + (entry.favorite ? 'favorite' : '')} aria-label={`${entry.favorite ? 'Remove' : 'Add'} ${entry.name} ${entry.favorite ? 'from' : 'to'} favorites`} aria-pressed={entry.favorite} onClick={() => patchVoice(current => upsertStewardRecording(current, profile, { id: entry.id, favorite: !entry.favorite }))}><Heart size={15}/></button><button type="button" className="icon-control" aria-label={`${entry.enabled ? 'Disable' : 'Enable'} ${entry.name}`} aria-pressed={entry.enabled} onClick={() => patchVoice(current => upsertStewardRecording(current, profile, { id: entry.id, enabled: !entry.enabled }))}><span>{entry.enabled ? 'On' : 'Off'}</span></button><button type="button" className="icon-control" aria-label={`Edit ${entry.name}`} onClick={() => setEditing({ id: entry.id, name: entry.name, transcript: entry.transcript || '' })}><Pencil size={14}/></button><button type="button" className="icon-control voice-replace" title={`Replace audio for ${entry.name}`} disabled={busy} onClick={() => setReplacementId(replacementId === entry.id ? '' : entry.id)}>Replace</button><button type="button" className="icon-control" disabled={index === 0} aria-label={`Move ${entry.name} up`} onClick={() => patchVoice(current => moveStewardRecording(current, profile, entry.id, -1))}><ChevronUp size={14}/></button><button type="button" className="icon-control" disabled={index === entries.length - 1} aria-label={`Move ${entry.name} down`} onClick={() => patchVoice(current => moveStewardRecording(current, profile, entry.id, 1))}><ChevronDown size={14}/></button><button type="button" className="icon-control danger" aria-label={`Delete ${entry.name}`} onClick={() => remove(entry)}><Trash2 size={14}/></button>{entry.audioId && <span className="text-link voice-sync">{syncingEntryId === entry.id ? `Synchronizing · ${uploadProgress}%` : entry.syncStatus === 'upload-failed' ? <button type="button" className="text-link" disabled={busy || !privateAudioSyncEnabled} onClick={() => sync(entry)}>Upload failed — Retry</button> : entry.cloudPath && (entry.cloudSyncedAt || entry.cloudVerifiedAt || entry.syncStatus === 'cloud-synced') ? 'Cloud synchronized' : localAudioIds.has(entry.audioId) ? privateAudioSyncEnabled ? 'Pending cloud sync' : 'Local only' : entry.cloudPath ? 'Checking private cloud' : 'Original file required'}</span>}{syncingEntryId === entry.id && <progress className="voice-upload-progress" aria-label="Voice upload progress" value={uploadProgress} max="100"/>}</div>
        {replacementId === entry.id && <AudioImportFlow className="voice-replacement-import" saveLabel="Replace recording" onSave={(file, controls) => replaceAudio(entry, file, controls.setStage)} onCancel={() => setReplacementId('')}/>}
      </>}
    </article>)}</div>
    {!entries.length && <p className="empty-state">No recordings in this collection yet. Add a recording you own or are licensed to use.</p>}
    {message && <p className="voice-bank-message" role="status">{message}</p>}
  </section>;
}

export function AtmosphereStudio({ config, update, persistAudio, player, personal = {}, onOpenNocturne, onSaveChanges, initialTab = 'Profiles' }) {
  const [tab, setTab] = useState(initialTab);
  const [selected, setSelected] = useState(config.playlists[0]?.id || '');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [playlistSearch, setPlaylistSearch] = useState('');
  const [previewingTrack, setPreviewingTrack] = useState('');
  const previousPlayback = useRef(null);
  const playlistNameInputRef = useRef(null);
  const [profileEditing, setProfileEditing] = useState('');
  const [profileDraft, setProfileDraft] = useState(null);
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
  const playlistTracks = playlistTrackIds.map(id => config.tracks.find(track => track.id === id)).filter(Boolean);
  const hasCompletePlaylistDuration = playlistTrackIds.length > 0 && playlistTracks.length === playlistTrackIds.length && playlistTracks.every(track => Number.isFinite(Number(track.duration)) && Number(track.duration) > 0);
  const playlistDuration = hasCompletePlaylistDuration ? playlistTracks.reduce((sum, track) => sum + Number(track.duration), 0) : null;
  const patch = values => update(c => ({ ...c, ...values }));
  const voice = values => update(c => ({ ...c, voice: typeof values === 'function' ? values(c.voice) : { ...c.voice, ...values } }));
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
    if (!window.confirm(`Delete “${list.name}”? Tracks remain in your music bank.`)) return;
    const fallbackId = config.playlists.find(item => item.id !== selected)?.id || '';
    update(c => deletePlaylist(c, selected));
    setSelected(fallbackId); setMessage('Playlist deleted. Its tracks remain in the music bank.');
  }
  async function choosePlaylistCover(event) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || !list) return;
    try { const cover = await readPicture(file); update(c => updatePlaylistMetadata(c, selected, { cover })); setMessage('Playlist cover saved to this account.'); }
    catch (error) { setMessage(error?.message || 'The playlist cover could not be read.'); }
  }
  async function previewPlaylistTrack(track) {
    if (player.nightActive) { setMessage('Track previews are paused during a Nocturne session.'); return; }
    if (track.hasFile === false) { setMessage('This catalog entry has no uploaded audio to preview.'); return; }
    if (!previousPlayback.current) previousPlayback.current = { track: player.track, playlist: player.playlist, currentTime: player.currentTime, playing: player.playing };
    setPreviewingTrack(track.id); setMessage('');
    await player.play('single:' + track.id, track.id, true, { disableCrossfade: true });
  }
  async function returnFromPlaylistPreview() {
    const previous = previousPlayback.current;
    previousPlayback.current = null; setPreviewingTrack('');
    if (!previous?.track) { player.pause(); return; }
    await player.play(previous.playlist || 'single:' + previous.track, previous.track, true, { disableCrossfade: true });
    if (previous.currentTime > 0) window.setTimeout(() => player.seek?.(previous.currentTime), 0);
    if (!previous.playing) player.pause();
  }
  async function saveProfileCover(event) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try { const cover = await readPicture(file); setProfileDraft(current => ({ ...current, cover })); }
    catch (error) { setMessage(error?.message || 'The profile image could not be read.'); }
  }
  const playlistSelect = (value, onChange) => <select value={value} onChange={e => onChange(e.target.value)}>
    {!config.playlists.length && <option value="">No playlists yet</option>}
    {config.playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>;
  const trackSelect = (value, onChange) => <select value={value} onChange={e => onChange(e.target.value)}>
    <option value="">No sound selected</option>{config.tracks.filter(t => t.hasFile !== false).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>;
  return <>
    <PageTitle kicker="PERSONAL AUDIO SYSTEM" title="ATMOSPHERE">Build a listening environment from audio you own or have permission to use.</PageTitle>
    <AudioSyncPanel config={config} update={update} persistAudio={persistAudio}/>
    {onOpenNocturne && <button type="button" className="nocturne-shortcut" onClick={onOpenNocturne}><Moon size={15}/><span><strong>NOCTURNE</strong><small>The Sovereign’s Rest</small></span><ArrowRightIcon/></button>}
    <div className="filter-row studio-tabs">{['Profiles','Music bank','Playlists','Offline Library','Automation','The Steward'].map(t =>
      <button key={t} className={tab === t ? 'active-filter' : ''} onClick={() => { setTab(t); setMessage(''); }}>{t}</button>)}</div>
    <div className="section-enter" key={tab}>
    {message && <p className="source-note" role="status">{message}</p>}
    {tab === 'Profiles' && <div className="studio-grid">{atmosphereProfiles.map(p => {
      const profile = { ...p, ...(config.profileOverrides?.[p.id] || {}) };
      return <article className="studio-card atmosphere-profile-card" key={p.id}>
        <div className="eyebrow"><Radio size={15}/> ATMOSPHERE PROFILE</div>
        {profile.cover && <img className="atmosphere-profile-cover" src={profile.cover} alt={profile.name + ' profile artwork'}/>}
        <h2>{profile.name}</h2><p>{profile.description}</p>
        <label>Profile playlist{playlistSelect(config.profilePlaylists[p.id], id => update(c => ({ ...c, profilePlaylists: { ...c.profilePlaylists, [p.id]: id } })))}</label>
        {p.id === 'inner' && <p className="source-note">Personal and trading journals have separate section playlists in Automation.</p>}
        <div className="playlist-order-actions"><button type="button" className="outline-button" onClick={() => player.play(config.profilePlaylists[p.id], null, true)}><Play size={15}/> Play profile</button>
          <button type="button" className="outline-button" onClick={() => { setProfileEditing(p.id); setProfileDraft({ name: profile.name, description: profile.description, cover: profile.cover || '' }); }}>Edit profile</button></div>
        {profileEditing === p.id && profileDraft && <div className="atmosphere-profile-editor">
          <label>Profile name<input value={profileDraft.name} maxLength={100} onChange={event => setProfileDraft(current => ({ ...current, name: event.target.value }))}/></label>
          <label>Profile description<textarea rows="3" maxLength={1200} value={profileDraft.description} onChange={event => setProfileDraft(current => ({ ...current, description: event.target.value }))}/></label>
          <label className="outline-button profile-cover-upload">{profileDraft.cover ? 'Replace profile image' : 'Upload profile image'}<input type="file" accept="image/*" onChange={saveProfileCover}/></label>
          {profileDraft.cover && <button type="button" className="text-link" onClick={() => setProfileDraft(current => ({ ...current, cover: '' }))}>Remove profile image</button>}
          <div className="playlist-order-actions"><button type="button" className="gold-button" disabled={!profileDraft.name.trim()} onClick={() => { update(c => ({ ...c, profileOverrides: { ...(c.profileOverrides || {}), [p.id]: { name: profileDraft.name.trim(), description: profileDraft.description, cover: profileDraft.cover } } })); setProfileEditing(''); setProfileDraft(null); }}>Save profile</button>
            <button type="button" className="outline-button" onClick={() => { setProfileEditing(''); setProfileDraft(null); }}>Cancel</button></div>
        </div>}
      </article>;
    })}</div>}
    {tab === 'Music bank' && <MusicBank config={config} update={update} persistAudio={persistAudio} player={player}/>}
    {tab === 'Playlists' && <section className="studio-card playlist-studio">
      <SectionHeading eyebrow="CURATE AUDIO" title="Playlists"/>
      <form className="studio-inline playlist-create-form" onSubmit={addPlaylist}><input aria-label="New playlist name" placeholder="New playlist name" value={name} onChange={e => setName(e.target.value)} required/>
        <button type="submit" className="outline-button"><Plus size={15}/> Create playlist</button></form>
      {!!config.playlists.length && <section className="playlist-library-picker" aria-label="Your playlists">
        <div className="playlist-picker-title"><div><span className="eyebrow">YOUR COLLECTION</span><strong>Choose a playlist</strong></div><label className="playlist-collection-search"><span className="sr-only">Search playlists</span><input type="search" value={playlistSearch} onChange={event => setPlaylistSearch(event.target.value)} placeholder="Filter playlists"/></label></div>
        <div className="playlist-overview-grid">{config.playlists.filter(playlist => !playlistSearch.trim() || playlist.name.toLowerCase().includes(playlistSearch.trim().toLowerCase())).map(playlist => <button type="button" key={playlist.id} className={'playlist-overview-tile ' + (selected === playlist.id ? 'selected' : '')} aria-pressed={selected === playlist.id} onClick={() => setSelected(playlist.id)}>
          <span className="playlist-tile-art">{playlist.cover ? <img src={playlist.cover} alt=""/> : <span aria-hidden="true">IMPERIUM</span>}</span><span className="playlist-tile-copy"><strong title={playlist.name}>{playlist.name}</strong><small>{playlist.trackIds?.length || 0} tracks</small></span>
        </button>)}</div>
      </section>}
      {list && <section className="playlist-detail-panel" aria-label={`Edit ${list.name}`}>
        <header className="playlist-detail-header">
          <div className="playlist-detail-cover">{list.cover ? <img src={list.cover} alt={list.name + ' cover'}/> : <span aria-hidden="true">IMPERIUM<br/>AUDIO</span>}</div>
          <div className="playlist-detail-copy"><span className="eyebrow">PLAYLIST EDITOR</span>
            <label>Playlist name<input ref={playlistNameInputRef} maxLength="120" value={list.name} onChange={e => update(c => renamePlaylist(c, list.id, e.target.value))}/></label>
            <label>Description<textarea rows="2" maxLength="1200" value={list.description || ''} placeholder="Add a note about this playlist" onChange={e => update(c => updatePlaylistMetadata(c, list.id, { description: e.target.value }))}/></label>
            <div className="playlist-detail-stats"><span>{playlistTrackIds.length} track{playlistTrackIds.length === 1 ? '' : 's'}</span>{playlistDuration !== null && <span>{formatAudioTime(playlistDuration)} total</span>}</div>
          </div>
        </header>
        <div className="playlist-detail-actions">
          <button type="button" className="gold-button" disabled={!playlistTrackIds.length} onClick={() => { previousPlayback.current = null; setPreviewingTrack(''); player.play(list.id, null, true); }}><Play size={15}/> Play playlist</button>
          <button type="button" className="outline-button" onClick={() => playlistNameInputRef.current?.focus()}><Pencil size={14}/> Edit playlist</button>
          <label className="outline-button playlist-cover-upload">{list.cover ? 'Replace cover' : 'Upload cover'}<input type="file" accept="image/*" onChange={choosePlaylistCover}/></label>
          {list.cover && <button type="button" className="text-link" onClick={() => update(c => updatePlaylistMetadata(c, list.id, { cover: '' }))}>Remove cover</button>}
          <button type="button" className="outline-button" disabled={config.playlists.findIndex(p => p.id === selected) === 0} aria-label="Move playlist up" onClick={() => movePlaylist(-1)}><ChevronUp size={15}/> Reorder up</button>
          <button type="button" className="outline-button" disabled={config.playlists.findIndex(p => p.id === selected) === config.playlists.length - 1} aria-label="Move playlist down" onClick={() => movePlaylist(1)}><ChevronDown size={15}/> Reorder down</button>
          <button type="button" className="outline-button" onClick={() => { const id = newId(); update(c => duplicatePlaylist(c, selected, id)); setSelected(id); setMessage('Playlist copied. Shared and private audio files were not duplicated.'); }}><Plus size={15}/> Duplicate</button>
          <button type="button" className="danger-button" onClick={removePlaylist}><Trash2 size={15}/> Delete playlist</button>
        </div>
        <section className="playlist-current-section" aria-label="Songs in this playlist"><div className="playlist-section-heading"><div><span className="eyebrow">PLAYBACK ORDER</span><h3>In this playlist</h3></div><span>{playlistTrackIds.length} selected</span></div>
          {previousPlayback.current && <button type="button" className="text-link" onClick={returnFromPlaylistPreview}>Return to previous playback</button>}
          {!playlistTrackIds.length ? <p className="playlist-empty-state">This playlist is empty. Add songs from the Music Bank below.</p> : <ol className="playlist-current-list">{playlistTrackIds.map((id, i) => {
            const track = config.tracks.find(item => item.id === id);
            const isPreviewing = previewingTrack === id;
            const metadata = track ? displayTrackMetadata(track) : null;
            return <li key={id} className={'playlist-current-row ' + (isPreviewing ? 'is-previewing ' : '') + (!track ? 'is-unavailable' : '')}>
              {track ? <><button type="button" className="icon-control playlist-row-preview" disabled={track.hasFile === false} aria-label={isPreviewing && player.playing ? `Pause preview of ${track.name}` : `Preview ${track.name}`} onClick={() => isPreviewing && player.playing ? player.pause() : previewPlaylistTrack(track)}>{isPreviewing && player.playing ? <Pause size={15}/> : <Play size={15}/>}</button>
                <span className="playlist-row-copy"><strong title={track.name}>{metadata.title}</strong><small>{metadata.artist}{isPreviewing && <em> · Now previewing</em>}</small></span>
                <span className="playlist-row-duration">{Number.isFinite(Number(track.duration)) && Number(track.duration) > 0 ? formatAudioTime(Number(track.duration)) : '—'}</span>
                <div className="playlist-row-actions"><details className="playlist-row-menu"><summary aria-label={`More actions for ${track.name}`} title="More track actions">•••</summary><div className="playlist-row-menu-content"><button type="button" onClick={() => { previousPlayback.current = null; setPreviewingTrack(''); player.playNow?.(id); }}><Play size={14}/> Play now</button><button type="button" onClick={() => player.playNext?.(id)}><SkipForward size={14}/> Play next</button><button type="button" onClick={() => player.addToQueue?.(id)}><ListPlus size={14}/> Add to queue</button><button type="button" onClick={() => player.repeatTrack?.(id)}><Repeat2 size={14}/> Repeat this song</button></div></details><button type="button" className="icon-control" aria-label={`Move ${track.name} up`} disabled={!i} onClick={() => update(c => movePlaylistTrack(c, selected, id, -1))}><ChevronUp size={15}/></button><button type="button" className="icon-control" aria-label={`Move ${track.name} down`} disabled={i === playlistTrackIds.length - 1} onClick={() => update(c => movePlaylistTrack(c, selected, id, 1))}><ChevronDown size={15}/></button><button type="button" className="icon-control playlist-row-remove" aria-label={`Remove ${track.name} from playlist`} onClick={() => update(c => setPlaylistTrack(c, selected, id, false))}><X size={15}/></button></div>
              </> : <><span className="playlist-row-copy"><strong>Unavailable track</strong><small>The song is no longer present in this Music Bank.</small></span><button type="button" className="icon-control playlist-row-remove" aria-label="Remove unavailable track from playlist" onClick={() => update(c => setPlaylistTrack(c, selected, id, false))}><X size={15}/></button></>}
            </li>;
          })}</ol>}
        </section>
        <section className="playlist-library-section" aria-label="Available Music Bank songs"><div className="playlist-section-heading"><div><span className="eyebrow">MUSIC BANK</span><h3>Available songs</h3></div><span>{config.tracks.length} tracks</span></div>
          <label className="playlist-search">Search by title or artist<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search Music Bank"/></label>
          <div className="playlist-available-tracks">{config.tracks.filter(track => !search.trim() || [track.name,track.artist].join(' ').toLowerCase().includes(search.trim().toLowerCase())).map(track => {
            const isSelected = playlistTrackIds.includes(track.id);
            const isPreviewing = previewingTrack === track.id;
            const metadata = displayTrackMetadata(track);
            return <article key={track.id} className={'playlist-available-track ' + (isSelected ? 'is-selected' : '') + (isPreviewing ? ' is-previewing' : '')}>
              <button type="button" className="icon-control playlist-row-preview" disabled={track.hasFile === false} aria-label={isPreviewing && player.playing ? `Pause preview of ${track.name}` : `Preview ${track.name}`} onClick={() => isPreviewing && player.playing ? player.pause() : previewPlaylistTrack(track)}>{isPreviewing && player.playing ? <Pause size={15}/> : <Play size={15}/>}</button>
              <span className="playlist-row-copy"><strong title={track.name}>{metadata.title}</strong><small>{metadata.artist}{isPreviewing && <em> · Now previewing</em>}</small></span>
              <span className="playlist-row-duration" aria-label={Number(track.duration) > 0 ? 'Track duration' : 'Duration unavailable'}>{Number.isFinite(Number(track.duration)) && Number(track.duration) > 0 ? formatAudioTime(Number(track.duration)) : '—'}</span>
              <button type="button" className={'playlist-selection-button ' + (isSelected ? 'selected' : '')} aria-pressed={isSelected} onClick={() => update(c => setPlaylistTrack(c, selected, track.id, !isSelected))}>{isSelected ? <><Check size={14}/> Added</> : <><Plus size={14}/> Add</>}</button>
            </article>;
          })}{!config.tracks.length && <p className="playlist-empty-state">Your Music Bank is empty. Add audio in Music Bank to build a playlist.</p>}</div>
        </section>
      </section>}
    </section>}
    {tab === 'Offline Library' && <OfflineAudioLibrary config={config}/>}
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
    {tab === 'The Steward' && <section className="studio-card steward-card"><div className="eyebrow"><Mic size={15}/> OPTIONAL RECORDED VOICE BANK</div>
      <h2>The Steward · The Oracle</h2><blockquote>“Welcome back, Master.”</blockquote>
      <p>Use original recordings you provide. Existing welcome recordings stay available in their collection. Voice preferences and verified private audio copies follow this authenticated account across devices.</p>
      <Toggle label="Enable welcome voice" checked={config.voice.enabled} onChange={enabled => voice({ enabled })}/>
      <Toggle label="Silent voice mode" checked={config.voice.silent} onChange={silent => voice({ silent })}/>
      <label>Voice collection<select value={config.voice.profile} onChange={e => voice({ profile: e.target.value })}>
        <option value="masculine">Male · The Steward</option><option value="feminine">Female · The Oracle</option></select></label>
      <label>Greeting rotation<select value={config.voice.rotationMode} onChange={e => voice({ rotationMode: e.target.value })}>
        <option value="daily">Daily rotation · device-local date</option><option value="random">Random on each entrance</option><option value="fixed">Fixed favorite recording</option></select></label>
      {['masculine','feminine'].map(profile => <VoiceCollection key={profile} profile={profile} voice={config.voice} update={update} persistAudio={persistAudio} player={player}/>) }
      <label>Device speech preview<select value={config.voice.deviceVoices[config.voice.profile]} onChange={e =>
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
      <Toggle label="Remember voice collection choice" checked={config.voice.rememberChoice} onChange={rememberChoice => voice({ rememberChoice })}/>
      <Toggle label="Cinematic entrance" checked={config.voice.intro} onChange={intro => voice({ intro })}/>
      <Toggle label="Announce milestones" checked={config.voice.milestones} onChange={milestones => voice({ milestones })}/>
      <Toggle label="Announce weekly reviews" checked={config.voice.weekly} onChange={weekly => voice({ weekly })}/>
      <label>Greeting<select value={config.voice.greeting} onChange={e => voice({ greeting: e.target.value })}>
        {Object.entries(greetings).map(([id,line]) => <option key={id} value={id}>{line}</option>)}
        <option value="time">By time of day</option></select></label>
      {config.voice.greeting === 'time' && ['morning','afternoon','evening','night'].map(period => <label key={period}>{period}
        <select value={config.voice.timeGreetings[period]} onChange={e => voice({ timeGreetings: { ...config.voice.timeGreetings, [period]: e.target.value } })}>
          {Object.entries(greetings).map(([id,line]) => <option key={id} value={id}>{line}</option>)}</select></label>)}
      <button className="outline-button" disabled={!config.voice.enabled || config.voice.silent || config.muted || config.silent} onClick={() => player.previewVoice(config.voice.profile)}><Volume2 size={16}/> Replay selected voice</button>
      {player.notice && <p role="status">{player.notice}</p>}
    </section>}
    </div>
    {onSaveChanges && <SaveChangesButton onSaveChanges={onSaveChanges}/> }
  </>;
}

function ArrowRightIcon() { return <ChevronDown size={14} className="nocturne-shortcut-arrow"/>; }
export function StewardEntry({ config, onEnter, onSkip, reduced, entering, theme = 'chosen', emblem = null, voicePlaying = false, onStopVoice }) {
  const [music, setMusic] = useState(false);
  const [profile, setProfile] = useState(config.voice.profile);
  const [remember, setRemember] = useState(Boolean(config.voice.rememberChoice));
  const enter = silent => onEnter(music, { profile, remember, silent });
  return <div className={'steward-entry ' + (entering ? 'revealing' : '')} role="dialog" aria-modal="true" aria-label="Enter IMPERIUM">
    <div className={'entry-orbit ' + (config.voice.intro && !reduced ? 'animated' : '')}><div className="entry-logo">{emblem || <Laurel size={64}/>}<span>IMPERIUM</span></div></div>
    <div className="entry-caption">PERSONAL WORKSPACE · INITIALIZATION</div>
    {config.voice.intro && !reduced && <div className="entry-scan" aria-hidden="true"><i/></div>}
    <p>Select a voice collection, then enter when ready.</p>
    <div className="entry-voice-options" role="group" aria-label="Steward voice selection">
      <button type="button" className={profile === 'masculine' ? 'selected' : ''} aria-pressed={profile === 'masculine'} onClick={() => setProfile('masculine')}><Mic size={16}/><span>Male · The Steward</span></button>
      <button type="button" className={profile === 'feminine' ? 'selected' : ''} aria-pressed={profile === 'feminine'} onClick={() => setProfile('feminine')}><Mic size={16}/><span>Female · The Oracle</span></button>
    </div>
    <label className="entry-music"><input type="checkbox" checked={music} onChange={e => setMusic(e.target.checked)}/> Start selected atmosphere</label>
    <label className="entry-music"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/> Remember my choice</label>
    <div className="entry-actions"><button className="gold-button" disabled={entering} onClick={() => enter(false)}>Enter IMPERIUM</button><button className="outline-button" disabled={entering} onClick={() => enter(true)}>Enter silently</button></div>
    {voicePlaying && <button type="button" className="text-link" onClick={onStopVoice}>Stop greeting</button>}
    <button className="text-link" onClick={onSkip}>Skip entrance</button>
  </div>;
}
