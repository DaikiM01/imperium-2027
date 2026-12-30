import React, { useEffect, useState } from 'react';
import { Upload, Star, Link2, Trash2, Search, Music2, Play, Plus, ListPlus, SkipForward, Repeat2, Cloud, Archive, Eye, EyeOff } from 'lucide-react';
import { audioSections, assignSectionTrack, isPlayable, playlistForSection, supportedMusicLink } from './audioModel';
import { getAudioFile, putAudioFile, deleteAudioFile } from './storage';
import { downloadPrivateAudio, privateAudioSyncEnabled, privateAudioUsage, removePrivateAudio, uploadPrivateAudio } from './privateAudioStorage';
import { archiveSharedMusicTrack, listSharedMusicTracks, sharedMusicEnabled, updateSharedMusicMetadata, uploadSharedMusic } from './sharedMusicCloud';
import { mergeSharedMusicTracks } from './sharedMusicModel';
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
function namedSharedFile(blob, title) {
  const mime = String(blob?.type || '').split(';')[0].trim().toLowerCase();
  const extension = { 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/m4a': 'm4a', 'audio/mp4': 'm4a', 'audio/mp3': 'mp3', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/x-flac': 'flac', 'audio/x-m4a': 'm4a', 'audio/x-wav': 'wav' }[mime];
  if (!extension) throw new Error('The saved audio has no reliable audio type. Recover the original file and import it again.');
  if (typeof File === 'undefined') throw new Error('This browser cannot prepare a shareable audio file. Export the recording locally and retry.');
  const cleanTitle = String(title || 'shared-audio').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120);
  return new File([blob], `${cleanTitle}.${extension}`, { type: mime, lastModified: Date.now() });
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
  const [sharedRows, setSharedRows] = useState([]), [sharedState, setSharedState] = useState(sharedMusicEnabled ? 'checking' : 'disabled');
  const [sharedMessage, setSharedMessage] = useState(''), [sharedBusy, setSharedBusy] = useState(''), [showHidden, setShowHidden] = useState(false), [showArchived, setShowArchived] = useState(false);
  const tags = [...new Set(config.tracks.flatMap(t => t.tags || []))].sort();
  useEffect(() => {
    if (!privateAudioSyncEnabled) return;
    let active = true;
    privateAudioUsage().then(value => { if (active) setUsage(value); }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!sharedMusicEnabled) return undefined;
    let active = true;
    listSharedMusicTracks({ includeArchived: true }).then(result => {
      if (!active) return;
      setSharedRows(result.tracks);
      setSharedState('ready');
    }).catch(error => {
      if (!active) return;
      setSharedState(error?.code === 'MUSIC_MEMBERSHIP_REQUIRED' ? 'not-member' : 'error');
      setSharedMessage(error?.code === 'MUSIC_MEMBERSHIP_REQUIRED'
        ? 'This account is not a member of the configured shared Music Bank. Personal audio remains available.'
        : error?.message || 'Shared Music Bank is temporarily unavailable.');
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    setSharedRows(config.tracks.filter(track => track?.sharedTrackId).map(track => ({ id: track.sharedTrackId, archived_at: track.sharedArchivedAt || null })));
  }, [config.tracks]);
  const hiddenIds = new Set(Array.isArray(config.hiddenSharedTrackIds) ? config.hiddenSharedTrackIds.map(String) : []);
  const visible = config.tracks.filter(t => (!t.sharedTrackId || showHidden || !hiddenIds.has(String(t.sharedTrackId))) &&
    (!t.sharedArchivedAt || showArchived) &&
    (t.name + ' ' + (t.artist || '') + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(query.toLowerCase()) &&
    (filter === 'all' || filter === 'favorites' && t.favorite || filter === 'playable' && isPlayable(t) || filter === 'catalog' && !isPlayable(t)) &&
    (!tag || t.tags?.includes(tag)));
  const change = (id, fn) => update(c => ({ ...c, tracks: c.tracks.map(t => t.id === id ? fn(t) : t) }));
  async function refreshShared() {
    const result = await listSharedMusicTracks({ includeArchived: true });
    setSharedRows(result.tracks); setSharedState('ready');
    await persistAudio(current => ({ ...current, tracks: mergeSharedMusicTracks(current.tracks, result.tracks) }));
    return result;
  }
  async function shareTrack(track) {
    if (!sharedMusicEnabled || !track || sharedBusy) return false;
    setSharedBusy(track.id); setSharedMessage('');
    try {
      await persistAudio(current => ({ ...current, tracks: current.tracks.map(item => item.id === track.id ? {
        ...item, sharedMusicManaged: true, sharedSyncPending: true, sharedSyncStatus: 'uploading',
      } : item) }));
      let local = await getAudioFile(track.id).catch(() => null);
      let blob = local?.blob || null;
      if (!blob) {
        let lastReadError = null;
        for (const path of [...new Set([track.storagePath, track.previousStoragePath].filter(Boolean))]) {
          try { blob = await downloadPrivateAudio(path); break; }
          catch (error) { lastReadError = error; }
        }
        if (!blob && lastReadError) throw lastReadError;
      }
      if (!blob) throw new Error('The original audio file is unavailable on this device and no authorized private cloud copy could be read. Recover it from its original device, then retry.');
      const named = namedSharedFile(blob, track.name);
      const result = await uploadSharedMusic(named, { title: track.name, artist: track.artist, existingTrackId: track.sharedTrackId || '' });
      await persistAudio(current => ({ ...current, tracks: current.tracks.map(item => item.id === track.id ? {
        ...item, sharedTrackId: result.track.id, sharedStoragePath: result.track.object_path,
        sharedContentHash: result.track.sha256, sharedContentType: result.track.content_type,
        sharedByteSize: Number(result.track.byte_size) || 0, sharedArchivedAt: result.track.archived_at || '',
        sharedMusicManaged: true, sharedSyncPending: false, sharedSyncStatus: 'cloud-synced',
      } : item) }));
      await refreshShared();
      setSharedMessage(result.reused ? 'This exact audio already exists in the shared library. The existing cloud copy is now linked.' : 'Audio is verified in the shared Music Bank. Both authorized accounts can play it.');
      return true;
    } catch (error) {
      await Promise.resolve(persistAudio(current => ({ ...current, tracks: current.tracks.map(item => item.id === track.id ? {
        ...item, sharedMusicManaged: true, sharedSyncPending: false, sharedSyncStatus: 'upload-failed', sharedSyncError: error.message || 'Shared upload failed.',
      } : item) }))).catch(() => {});
      setSharedMessage(error.message || 'Shared audio upload failed. The local and private originals were kept. Retry is available.');
      return false;
    } finally { setSharedBusy(''); }
  }
  async function syncSharedMetadata(track) {
    if (!track.sharedTrackId) return;
    setSharedBusy(track.id); setSharedMessage('');
    try {
      await updateSharedMusicMetadata(track.sharedTrackId, { title: track.name, artist: track.artist });
      await refreshShared();
      setSharedMessage('Shared title and artist saved for both accounts.');
    } catch (error) { setSharedMessage(error.message || 'Shared title and artist could not be saved. Retry.'); }
    finally { setSharedBusy(''); }
  }
  async function archiveTrack(track, archived) {
    if (!track.sharedTrackId || sharedBusy) return;
    const confirmed = window.confirm(archived
      ? `Archive “${track.name}” from the shared Music Bank? This hides it from both accounts, but keeps audio and playlist references. You can restore it later.`
      : `Restore “${track.name}” to the shared Music Bank for both accounts?`);
    if (!confirmed) return;
    setSharedBusy(track.id); setSharedMessage('');
    try { await archiveSharedMusicTrack(track.sharedTrackId, archived); await refreshShared(); setSharedMessage(archived ? 'Song archived for both accounts. Existing playlists still retain their reference.' : 'Song restored to the shared Music Bank.'); }
    catch (error) { setSharedMessage(error.message || 'The shared song could not be updated. Retry.'); }
    finally { setSharedBusy(''); }
  }
  async function hideTrack(track, hidden) {
    const id = String(track.sharedTrackId || '');
    if (!id) return;
    try {
      await persistAudio(current => {
        const values = new Set((current.hiddenSharedTrackIds || []).map(String));
        if (hidden) values.add(id); else values.delete(id);
        return { ...current, hiddenSharedTrackIds: [...values] };
      });
      setSharedMessage(hidden ? 'Song hidden from this account. Other members and saved playlists are unchanged.' : 'Song shown in this account’s Music Bank.');
    } catch (error) { setSharedMessage(error.message || 'This preference could not be saved. The song remains available.'); }
  }
  async function shareAllExisting() {
    if (sharedBusy || sharedState !== 'ready') return;
    const candidates = config.tracks.filter(track => !track.sharedTrackId && !track.sharedMusicManaged && isPlayable(track));
    if (!candidates.length) { setSharedMessage('There are no unshared playable tracks in this Music Bank.'); return; }
    if (!window.confirm(`Share ${candidates.length} existing playable track${candidates.length === 1 ? '' : 's'} with both authorized accounts? Existing originals and private cloud copies will be kept.`)) return;
    let complete = 0, failed = 0;
    for (const track of candidates) {
      if (await shareTrack(track)) complete++; else failed++;
    }
    setSharedMessage(failed ? `${complete} tracks shared. ${failed} need attention; originals were kept.` : `${complete} tracks shared and verified. Existing originals were kept.`);
  }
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
          storagePath: '', previousStoragePath: t.storagePath || t.previousStoragePath || '', cloudSyncedAt: null, syncStatus: 'local-only', syncError: '', localUpdatedAt: Date.now(),
          ...(sharedMusicEnabled ? { sharedMusicManaged: true, sharedSyncPending: true, sharedSyncStatus: 'uploading' } : {}) } : t) }));
        else await persistAudio(current => ({ ...current, tracks: [...current.tracks, { id: key, name: imported.name.replace(/\.[^.]+$/, ''), artist: '',
          hasFile: true, favorite: false, tags: [], links: [], volume: 100, syncStatus: 'local-only', localUpdatedAt: Date.now(),
          ...(sharedMusicEnabled ? { sharedMusicManaged: true, sharedSyncPending: true, sharedSyncStatus: 'uploading' } : {}), ...details }] }));
      } catch (error) {
        if (priorLocal?.blob) await putAudioFile(priorLocal).catch(() => {});
        else await deleteAudioFile(key).catch(() => {});
        localSaved = false;
        throw error;
      }
      if (sharedMusicEnabled) {
        reportStage?.('syncing');
        setSharedMessage('Synchronizing the selected Music Bank audio to the authorized shared library…');
        const track = { id: key, name: existing?.name || imported.name.replace(/\.[^.]+$/, ''), artist: existing?.artist || '', sharedTrackId: existing?.sharedTrackId || '' };
        const result = await uploadSharedMusic(imported, { title: track.name, artist: track.artist, existingTrackId: track.sharedTrackId });
        await persistAudio(current => ({ ...current, tracks: current.tracks.map(item => item.id === key ? {
          ...item, sharedTrackId: result.track.id, sharedStoragePath: result.track.object_path, sharedContentHash: result.track.sha256,
          sharedContentType: result.track.content_type, sharedByteSize: Number(result.track.byte_size) || 0, sharedArchivedAt: result.track.archived_at || '',
          sharedMusicManaged: true, sharedSyncPending: false, sharedSyncStatus: 'cloud-synced', sharedSyncError: '',
        } : item) }));
        await refreshShared();
        reportStage?.('synced');
        setSharedMessage('Audio is verified in the shared Music Bank. Both authorized accounts can play it.');
        return { status: 'synced', message: 'Shared audio upload and verification completed.' };
      }
      if (privateAudioSyncEnabled) {
        const priorPath = existing?.storagePath || existing?.previousStoragePath || '';
        return await syncToAccount({ id: key, storagePath: priorPath }, reportStage);
      }
      const local = { status: 'local', message: 'Audio is saved on this device. Private Audio Cloud synchronization is currently disabled.' };
      setMessage(local.message); return local;
    } catch (error) {
      if (localSaved && sharedMusicEnabled) {
        await Promise.resolve(persistAudio(current => ({ ...current, tracks: current.tracks.map(item => item.id === key ? {
          ...item, sharedMusicManaged: true, sharedSyncPending: false, sharedSyncStatus: 'upload-failed', sharedSyncError: error.message || 'Shared upload failed.',
        } : item) }))).catch(() => {});
      }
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
      if (track?.sharedTrackId) {
        await hideTrack(track, true);
        setRemoveId(''); setMessage('Song hidden from this account’s Music Bank. Shared audio and playlist references were kept.'); return;
      }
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
    <section className="shared-music-cloud" aria-label="Shared Music Cloud">
      <div className="shared-music-cloud-head"><span className="shared-music-cloud-mark"><Cloud size={17}/></span><div><small>IMPERIUM · SHARED MUSIC CLOUD</small><strong>Your sound. Shared by invitation.</strong></div>
        <span className={'shared-music-cloud-state state-' + sharedState}>{sharedState === 'ready' ? 'Member library connected' : sharedState === 'checking' ? 'Checking access…' : sharedState === 'disabled' ? 'Setup pending' : sharedState === 'not-member' ? 'Personal library' : 'Unavailable'}</span></div>
      <p>{sharedState === 'ready' ? `${new Set(sharedRows.filter(row => !row.archived_at).map(row => row.id)).size} songs shared with the explicitly authorized library members. Playlists, favorites, volume and section assignments stay private to this account.` : sharedState === 'disabled' ? 'Shared access remains off until the reviewed private-library migration, membership setup and direct two-account tests are complete.' : sharedMessage || 'Only accounts explicitly added to the shared library can view its music.'}</p>
      {sharedState === 'ready' && <div className="shared-music-cloud-actions">
        <button type="button" className="text-link" disabled={!!sharedBusy} onClick={shareAllExisting}><Upload size={14}/> Share existing playable music</button>
        <button type="button" className="text-link" onClick={() => setShowHidden(value => !value)}>{showHidden ? <EyeOff size={14}/> : <Eye size={14}/>} {showHidden ? 'Hide personal hidden songs' : 'Show personal hidden songs'}</button>
        {sharedRows.some(row => row.archived_at) && <button type="button" className="text-link" onClick={() => setShowArchived(value => !value)}>{showArchived ? 'Hide shared archive' : 'Show shared archive'}</button>}
      </div>}
      {sharedBusy && <p className="shared-music-cloud-progress" role="status">Sharing or updating a song… The local original is being kept.</p>}
      {sharedMessage && <p className="shared-music-cloud-message" role="status">{sharedMessage}</p>}
    </section>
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
        <div><h3>{track.name}</h3><small>{track.artist ? track.artist + ' · ' : ''}{track.sharedTrackId ? track.sharedArchivedAt ? 'Shared · archived for both accounts' : 'Shared Music Cloud · available to members' : track.sharedSyncStatus === 'upload-failed' ? 'Shared upload needs attention' : track.syncStatus === 'upload-failed' ? 'Upload failed — Retry' : track.syncStatus === 'local-only' && track.storagePath ? 'Replacement local · previous cloud copy retained' : track.storagePath && (track.cloudSyncedAt || track.cloudVerifiedAt) ? 'Cloud synchronized' : isPlayable(track) ? 'Local only' : 'Catalog · no playable file'}</small></div>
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
        {track.sharedTrackId && !track.sharedArchivedAt && <button type="button" className="text-link shared-metadata-save" disabled={sharedBusy === track.id} onClick={() => syncSharedMetadata(track)}><Cloud size={14}/> Save title and artist to both accounts</button>}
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
        {track.sharedTrackId && <div className="audio-track-sync"><span className={track.sharedSyncStatus === 'upload-failed' ? 'needs-attention' : ''}>{sharedBusy === track.id ? 'Synchronizing shared audio…' : track.sharedSyncStatus === 'upload-failed' ? 'Shared upload needs attention' : track.sharedArchivedAt ? 'Shared song archived' : 'Shared cloud copy verified'}</span>
          {track.sharedSyncStatus === 'upload-failed' && <button type="button" className="text-link" disabled={!!sharedBusy} onClick={() => shareTrack(track)}>Retry shared upload</button>}
        </div>}
        {!track.sharedTrackId && track.sharedMusicManaged && track.sharedSyncStatus === 'upload-failed' && <div className="audio-track-sync"><span className="needs-attention">Shared upload needs attention</span><button type="button" className="text-link" disabled={!!sharedBusy} onClick={() => shareTrack(track)}>Retry shared upload</button></div>}
        {!track.sharedTrackId && !track.sharedMusicManaged && sharedState === 'ready' && isPlayable(track) && <button type="button" className="text-link shared-track-action" disabled={!!sharedBusy} onClick={() => shareTrack(track)}><Cloud size={14}/> Share with both accounts</button>}
        {(track.hasFile !== false || track.storagePath) && !track.sharedTrackId && <div className="audio-track-sync">
          <span className={track.syncStatus === 'upload-failed' ? 'needs-attention' : ''}>{syncing === track.id ? `Synchronizing · ${syncProgress}%` : track.syncStatus === 'upload-failed' ? 'Upload needs attention' : track.storagePath && (track.cloudSyncedAt || track.cloudVerifiedAt) && track.syncStatus !== 'local-only' ? 'Cloud synchronized' : privateAudioSyncEnabled && isPlayable(track) ? 'Pending cloud sync' : 'Local only'}</span>
          {track.syncStatus === 'upload-failed' && privateAudioSyncEnabled && <button type="button" className="text-link" disabled={syncing === track.id} onClick={() => syncToAccount(track)}>Retry synchronization</button>}
          {syncing === track.id && <progress aria-label="Audio upload in progress" value={syncProgress} max="100"/>}
        </div>}
        <TrackLinks track={track} change={fn => change(track.id, fn)}/>
        <details><summary>Assign to sections</summary><div className="section-assignments">{audioSections.map(section =>
          <label className="studio-toggle" key={section}>{section}<input type="checkbox"
            checked={!!playlistForSection(config, section)?.trackIds.includes(track.id)}
            onChange={e => { const assigned = e.target.checked; update(c => assignSectionTrack(c, section, track.id, assigned)); }}/></label>)}</div></details>
        {track.sharedTrackId ? <div className="shared-track-governance">
          <button type="button" className="text-link" disabled={!!sharedBusy} onClick={() => hideTrack(track, !hiddenIds.has(String(track.sharedTrackId)))}>{hiddenIds.has(String(track.sharedTrackId)) ? <Eye size={14}/> : <EyeOff size={14}/>} {hiddenIds.has(String(track.sharedTrackId)) ? 'Show in my Music Bank' : 'Hide from my Music Bank'}</button>
          <button type="button" className="text-link" disabled={!!sharedBusy} onClick={() => archiveTrack(track, !track.sharedArchivedAt)}><Archive size={14}/> {track.sharedArchivedAt ? 'Restore for both accounts' : 'Archive for both accounts'}</button>
        </div> : <><button className="danger-button" onClick={() => remove(track.id)}><Trash2 size={15}/> {removeId === track.id ? 'Confirm removal' : 'Remove track'}</button>
          {removeId === track.id && <button className="outline-button" onClick={() => setRemoveId('')}>Cancel</button>}</>}
      </details>
    </article>)}</div>
    {!visible.length && <p className="source-note">No tracks match these filters.</p>}
  </section>;
}
