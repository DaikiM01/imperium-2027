import React, { useEffect, useState } from 'react';
import { Upload, Star, Link2, Trash2, Search, Music2, Play, Plus, ListPlus, SkipForward, Repeat2 } from 'lucide-react';
import { audioSections, assignSectionTrack, isPlayable, playlistForSection, supportedMusicLink } from './audioModel';
import { getAudioFile, putAudioFile, deleteAudioFile } from './storage';
import { privateAudioSyncEnabled, privateAudioUsage, removePrivateAudio, uploadPrivateAudio } from './privateAudioStorage';
import { inspectAudio } from './audioWaveform';
import { MEDIA_ACCEPT } from './audioImport.js';
import { AudioImportFlow } from './AudioImportFlow.jsx';
import { newId } from './Editor';
import { SectionHeading } from './Views';

export function Waveform({ track, progress = 0 }) {
  const peaks = track?.peaks;
  if (!peaks?.length) return <div className="waveform-empty" aria-label="Waveform unavailable"><span/></div>;
  return <svg className="audio-waveform" viewBox="0 0 288 44" role="img" aria-label="Waveform of uploaded audio">
    {peaks.map((peak, i) => {
      const h = Math.max(2, Math.min(40, peak * 40));
      return <rect key={i} x={i * 3} y={(44 - h) / 2} width="2" height={h} rx="1"
        fill={i / peaks.length * 100 <= progress ? '#d8b77a' : '#65553b'}/>;
    })}
  </svg>;
}
function TrackLinks({ track, change }) {
  const [url, setUrl] = useState(''), [error, setError] = useState('');
  function add(e) {
    e.preventDefault();
    const link = supportedMusicLink(url);
    if (!link) { setError('Use a Spotify, Apple Music, YouTube, SoundCloud, Deezer or Bandcamp link.'); return; }
    change(t => ({ ...t, links: [...new Set([...(t.links || []), link])] }));
    setUrl(''); setError('');
  }
  return <div className="track-links">
    {(track.links || []).map(link => <div key={link}><a href={link} target="_blank" rel="noreferrer"><Link2 size={14}/> External music link ↗</a>
      <button className="text-link" onClick={() => change(t => ({ ...t, links: t.links.filter(l => l !== link) }))}>Remove link</button></div>)}
    <form onSubmit={add}><input type="url" aria-label="External music link" placeholder="Paste supported music link" value={url} onChange={e => setUrl(e.target.value)} required/>
      <button className="outline-button">Add link</button></form>
    {error && <p role="status">{error}</p>}
  </div>;
}
function TrackTags({ track, change }) {
  const [text, setText] = useState((track.tags || []).join(', '));
  return <label>Tags · mood or activity<input value={text} placeholder="Add comma-separated tags" onChange={e => {
    const value = e.target.value; setText(value);
    change(t => ({ ...t, tags: value.split(',').map(s => s.trim()).filter(Boolean) }));
  }}/></label>;
}
export function MusicBank({ config, update, player, persistAudio = update }) {
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('all'), [tag, setTag] = useState('');
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [removeId, setRemoveId] = useState('');
  const [newLabel, setNewLabel] = useState(''), [newArtist, setNewArtist] = useState('');
  const [pendingImport, setPendingImport] = useState(null);
  const [syncing, setSyncing] = useState(''), [syncProgress, setSyncProgress] = useState(0), [usage, setUsage] = useState(null);
  const tags = [...new Set(config.tracks.flatMap(t => t.tags || []))].sort();
  useEffect(() => {
    if (!privateAudioSyncEnabled) return;
    let active = true;
    privateAudioUsage().then(value => { if (active) setUsage(value); }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);
  const visible = config.tracks.filter(t => (t.name + ' ' + (t.artist || '') + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(query.toLowerCase()) &&
    (filter === 'all' || filter === 'favorites' && t.favorite || filter === 'playable' && isPlayable(t) || filter === 'catalog' && !isPlayable(t)) &&
    (!tag || t.tags?.includes(tag)));
  const change = (id, fn) => update(c => ({ ...c, tracks: c.tracks.map(t => t.id === id ? fn(t) : t) }));
  async function attach(imported, id, reportStage) {
    if (!imported || busy) return;
    setBusy(true); setMessage('');
    const key = id || newId();
    const priorLocal = id ? await getAudioFile(key).catch(() => null) : null;
    const existing = config.tracks.find(track => track.id === key);
    let localSaved = false;
    try {
      reportStage?.('saving');
      if (player.track === key) player.stop();
      await putAudioFile({ id: key, blob: imported });
      localSaved = true;
      try {
        const details = await inspectAudio(imported);
        if (id) await persistAudio(current => ({ ...current, tracks: current.tracks.map(t => t.id === id ? { ...t, peaks: undefined, duration: undefined, ...details, hasFile: true,
          storagePath: '', previousStoragePath: t.storagePath || t.previousStoragePath || '', cloudSyncedAt: null, syncStatus: 'local-only', syncError: '', localUpdatedAt: Date.now() } : t) }));
        else await persistAudio(current => ({ ...current, tracks: [...current.tracks, { id: key, name: imported.name.replace(/\.[^.]+$/, ''), artist: '',
          hasFile: true, favorite: false, tags: [], links: [], volume: 100, syncStatus: 'local-only', localUpdatedAt: Date.now(), ...details }] }));
      } catch (error) {
        if (priorLocal?.blob) await putAudioFile(priorLocal).catch(() => {});
        else await deleteAudioFile(key).catch(() => {});
        localSaved = false;
        throw error;
      }
      if (privateAudioSyncEnabled) {
        const priorPath = existing?.storagePath || existing?.previousStoragePath || '';
        return await syncToAccount({ id: key, storagePath: priorPath }, reportStage);
      }
      const local = { status: 'local', message: 'Audio is saved on this device. Private Audio Cloud synchronization is currently disabled.' };
      setMessage(local.message); return local;
    } catch (error) {
      if (!localSaved && priorLocal?.blob) await putAudioFile(priorLocal).catch(() => {});
      setMessage(error?.message || 'Could not save this audio file. Your previous track remains available.');
      throw error;
    }
    finally { setBusy(false); }
  }
  async function syncToAccount(track, reportStage) {
    if (!privateAudioSyncEnabled) { const result = { status: 'local', message: 'Cross-device audio sync is disabled. The local file is unchanged.' }; setMessage(result.message); return result; }
    setSyncing(track.id); setMessage('');
    try {
      reportStage?.('syncing');
      const local = await getAudioFile(track.id);
      if (!local?.blob) throw new Error('The local original is unavailable on this device.');
      const uploaded = await uploadPrivateAudio(local.blob, track.id, 'audio', { onProgress: setSyncProgress });
      await persistAudio(current => ({ ...current, tracks: current.tracks.map(item => item.id === track.id ? { ...item,
        storagePath: uploaded.path, cloudSyncedAt: uploaded.syncedAt, cloudSize: uploaded.size, cloudHash: uploaded.sha256,
        previousStoragePath: '', syncStatus: 'cloud-synced', syncError: '' } : item) }));
      if (track.storagePath && track.storagePath !== uploaded.path) await removePrivateAudio(track.storagePath).catch(() => {});
      setMessage('Audio synchronized and verified in this account’s private cloud. The local original remains on this device.');
      privateAudioUsage().then(setUsage).catch(() => {});
      return { status: 'synced', message: 'Cloud upload and playback verification completed.' };
    } catch (error) {
      await Promise.resolve(persistAudio(current => ({ ...current, tracks: current.tracks.map(item => item.id === track.id ? { ...item,
        syncStatus: 'upload-failed', syncError: error.message || 'Private audio sync failed.' } : item) }))).catch(() => {});
      setMessage(error.message || 'Private audio sync failed. The local original remains available.');
      return { status: 'local', message: error.message || 'The local file is saved, but Audio Cloud synchronization failed. Retry from the track controls.' };
    }
    finally { setSyncing(''); }
  }
  async function remove(id) {
    if (removeId !== id) { setRemoveId(id); return; }
    try {
      if (player.track === id) player.stop();
      const track = config.tracks.find(item => item.id === id);
      if (privateAudioSyncEnabled && track?.storagePath) await removePrivateAudio(track.storagePath);
      await deleteAudioFile(id);
      update(c => ({ ...c, tracks: c.tracks.filter(t => t.id !== id),
        playlists: c.playlists.map(p => ({ ...p, trackIds: p.trackIds.filter(t => t !== id) })),
        navigationTrack: c.navigationTrack === id ? '' : c.navigationTrack,
        achievementTrack: c.achievementTrack === id ? '' : c.achievementTrack }));
      setRemoveId(''); setMessage('Track removed.');
    } catch { setMessage('Could not remove the track.'); }
  }
  return <section className="music-bank">
    <SectionHeading eyebrow="PERSONAL MEDIA LIBRARY" title="Music bank"/>
    <p className="source-note">Catalog labels are preserved as supplied. Attach a licensed file to make a record playable. External links open separately.
      {privateAudioSyncEnabled ? usage ? ` New uploads sync automatically. Private account storage: ${usage.files} files · ${(usage.bytes / (1024 * 1024)).toFixed(1)} MiB.` : ' New uploads sync automatically. Checking private account storage…' : ' Cross-device sync is prepared but remains disabled until its Storage policies pass direct account-isolation tests.'}</p>
    <label className="upload-control"><Upload size={16}/> Upload audio or video<input type="file" accept={MEDIA_ACCEPT} disabled={busy}
      onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) setPendingImport({ file, id: '' }); }}/></label>
    {pendingImport && <AudioImportFlow key={`${pendingImport.id || 'new'}:${pendingImport.file.name}:${pendingImport.file.lastModified}:${pendingImport.file.size}`}
      initialFile={pendingImport.file} saveLabel={pendingImport.id ? 'Save replacement' : 'Save track'}
      onSave={(file, controls) => attach(file, pendingImport.id || null, controls.setStage)} onCancel={() => setPendingImport(null)}/>}
    <form className="bank-add" onSubmit={e => {
      e.preventDefault();
      if (!newLabel.trim()) return;
      update(c => ({ ...c, tracks: [...c.tracks, { id: newId(), name: newLabel.trim(), artist: newArtist.trim(), hasFile: false,
        favorite: false, tags: [], links: [], volume: 100 }] }));
      setNewLabel(''); setNewArtist('');
    }}>
      <input aria-label="New song name" placeholder="Song name" value={newLabel} onChange={e => setNewLabel(e.target.value)} required/>
      <input aria-label="Artist" placeholder="Artist (optional)" value={newArtist} onChange={e => setNewArtist(e.target.value)}/>
      <button className="outline-button"><Plus size={15}/> Add record</button>
    </form>
    <div className="bank-filters">
      <label><Search size={15}/><input aria-label="Search music bank" placeholder="Search tracks or tags" value={query} onChange={e => setQuery(e.target.value)}/></label>
      <select aria-label="Filter music bank" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">All tracks</option><option value="favorites">Favorites</option><option value="playable">Playable files</option><option value="catalog">Catalog only</option>
      </select>
      <select aria-label="Filter by tag" value={tag} onChange={e => setTag(e.target.value)}>
        <option value="">All tags</option>{tags.map(t => <option key={t}>{t}</option>)}
      </select>
    </div>
    {message && <p role="status" className="source-note">{message}</p>}
    <div className="bank-list">{visible.map(track => <article className="bank-track" key={track.id}>
      <div className="bank-track-head"><span className="bank-icon"><Music2 size={18}/></span>
        <div><h3>{track.name}</h3><small>{track.artist ? track.artist + ' · ' : ''}{track.syncStatus === 'upload-failed' ? 'Upload failed — Retry' : track.syncStatus === 'local-only' && track.storagePath ? 'Replacement local · previous cloud copy retained' : track.storagePath && (track.cloudSyncedAt || track.cloudVerifiedAt) ? 'Cloud synchronized' : isPlayable(track) ? 'Local only' : 'Catalog · no playable file'}</small></div>
        {isPlayable(track) && <button className="icon-control" aria-label={'Play ' + track.name} onClick={() => player.playTrack(track.id)}><Play size={16}/></button>}
        <button className={'icon-control ' + (track.favorite ? 'is-favorite' : '')} aria-label={'Favorite ' + track.name} aria-pressed={!!track.favorite}
          onClick={() => change(track.id, t => ({ ...t, favorite: !t.favorite }))}><Star size={17}/></button>
      </div>
      {isPlayable(track) && <div className="bank-track-actions" aria-label={`Playback actions for ${track.name}`}>
        <button type="button" className="text-link" onClick={() => player.playNow?.(track.id)}>Play now</button>
        <button type="button" className="text-link" onClick={() => player.playNext?.(track.id)}><SkipForward size={13}/> Play next</button>
        <button type="button" className="text-link" onClick={() => player.addToQueue?.(track.id)}><ListPlus size={13}/> Add to queue</button>
        <button type="button" className="text-link" onClick={() => player.repeatTrack?.(track.id)}><Repeat2 size={13}/> Repeat this song</button>
      </div>}
      <details><summary>Manage track</summary>
        <label>Track name<input value={track.name} onChange={e => { const name = e.target.value; change(track.id, t => ({ ...t, name })); }}/></label>
        <label>Artist<input value={track.artist || ''} onChange={e => { const artist = e.target.value; change(track.id, t => ({ ...t, artist })); }}/></label>
        <TrackTags track={track} change={fn => change(track.id, fn)}/>
        <label className="studio-volume">Track volume<input type="range" min="0" max="100" value={track.volume ?? 100}
          onChange={e => { const volume = Number(e.target.value); change(track.id, t => ({ ...t, volume })); }}/><output>{track.volume ?? 100}%</output></label>
        <button type="button" className="upload-control" disabled={busy} onClick={() => {
          const picker = document.createElement('input');
          picker.type = 'file'; picker.accept = MEDIA_ACCEPT;
          picker.onchange = event => { const file = event.currentTarget.files?.[0]; if (file) setPendingImport({ file, id: track.id }); };
          picker.click();
        }}><Upload size={15}/> {isPlayable(track) ? 'Replace audio file' : 'Attach licensed audio'}</button>
        {isPlayable(track) && <Waveform track={track}/>}
        {(track.hasFile !== false || track.storagePath) && <div className="audio-track-sync">
          <span className={track.syncStatus === 'upload-failed' ? 'needs-attention' : ''}>{syncing === track.id ? `Synchronizing · ${syncProgress}%` : track.syncStatus === 'upload-failed' ? 'Upload needs attention' : track.storagePath && (track.cloudSyncedAt || track.cloudVerifiedAt) && track.syncStatus !== 'local-only' ? 'Cloud synchronized' : privateAudioSyncEnabled && isPlayable(track) ? 'Pending cloud sync' : 'Local only'}</span>
          {track.syncStatus === 'upload-failed' && privateAudioSyncEnabled && <button type="button" className="text-link" disabled={syncing === track.id} onClick={() => syncToAccount(track)}>Retry synchronization</button>}
          {syncing === track.id && <progress aria-label="Audio upload in progress" value={syncProgress} max="100"/>}
        </div>}
        <TrackLinks track={track} change={fn => change(track.id, fn)}/>
        <details><summary>Assign to sections</summary><div className="section-assignments">{audioSections.map(section =>
          <label className="studio-toggle" key={section}>{section}<input type="checkbox"
            checked={!!playlistForSection(config, section)?.trackIds.includes(track.id)}
            onChange={e => { const assigned = e.target.checked; update(c => assignSectionTrack(c, section, track.id, assigned)); }}/></label>)}</div></details>
        <button className="danger-button" onClick={() => remove(track.id)}><Trash2 size={15}/> {removeId === track.id ? 'Confirm removal' : 'Remove track'}</button>
        {removeId === track.id && <button className="outline-button" onClick={() => setRemoveId('')}>Cancel</button>}
      </details>
    </article>)}</div>
    {!visible.length && <p className="source-note">No tracks match these filters.</p>}
  </section>;
}
