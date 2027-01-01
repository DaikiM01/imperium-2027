import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Cloud, Download, HardDrive, LoaderCircle, RefreshCw, Search, Trash2 } from 'lucide-react';
import { audioReferencesForTrack, audioReferencesForVoice } from './offlineAudioModel.js';
import { findOfflineAudio, getOfflineAudioStorageUsage, removeOfflineAudio, requestOfflineAudioPersistence, saveOfflineAudio } from './offlineAudioLibrary.js';
import { getAudioFile } from './storage.js';
import { listSharedMusicTracks } from './sharedMusicCloud.js';
import { playlistForSection } from './audioModel.js';

const readableSize = bytes => Number.isFinite(bytes) && bytes > 0
  ? bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MiB` : `${Math.ceil(bytes / 1024)} KiB`
  : 'Size unavailable';

function audioItems(config) {
  const tracks = (config?.tracks || []).map(track => ({
    key: `track:${track.id}`, kind: 'music', title: track.name || 'Untitled track', artist: track.artist || '',
    audioId: track.hasFile === false ? '' : track.id, privatePath: track.storagePath || track.cloudPath || '',
    sharedStoragePath: track.sharedStoragePath || '', sharedContentHash: track.sharedContentHash || '',
    contentType: track.sharedContentType || '', size: Number(track.sharedByteSize) || 0, category: track.sharedStoragePath ? 'shared-music' : 'music',
    references: audioReferencesForTrack(track), trackId: track.id, favorite: Boolean(track.favorite),
  }));
  const voices = ['masculine', 'feminine'].flatMap(profile => (config?.voice?.bank?.[profile] || []).map(entry => ({
    key: `voice:${profile}:${entry.id}`, kind: profile === 'masculine' ? 'steward' : 'oracle',
    title: entry.name || 'Voice recording', artist: profile === 'masculine' ? 'The Steward' : 'The Oracle',
    audioId: entry.audioId || '', privatePath: entry.cloudPath || entry.previousCloudPath || '',
    sharedStoragePath: '', contentType: '', size: 0, category: profile === 'masculine' ? 'steward' : 'oracle', references: audioReferencesForVoice(profile, entry),
    voiceProfile: profile, favorite: Boolean(entry.favorite),
  })));
  return [...tracks, ...voices].filter(item => item.references.length);
}

export function OfflineAudioLibrary({ config }) {
  const items = useMemo(() => audioItems(config), [config.tracks, config.voice?.bank]);
  const [status, setStatus] = useState({});
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [usage, setUsage] = useState({ files: 0, bytes: 0, estimate: null, persistent: false });
  const [storageRequest, setStorageRequest] = useState('');

  const refresh = useCallback(async () => {
    const next = {};
    for (const item of items) {
      const cached = await findOfflineAudio(item.references).catch(() => null);
      if (cached) next[item.key] = { state: cached.source === 'local-original' ? 'local-original' : 'downloaded', record: cached };
      else if (item.audioId && (await getAudioFile(item.audioId).catch(() => null))?.blob) next[item.key] = { state: 'local-original' };
      else next[item.key] = { state: item.privatePath || item.sharedStoragePath ? 'cloud-only' : 'original-required' };
    }
    setStatus(next);
    setUsage(await getOfflineAudioStorageUsage().catch(() => ({ files: 0, bytes: 0, estimate: null, persistent: false })));
  }, [items]);
  useEffect(() => { let active = true; refresh().then(() => { if (!active) return; }); return () => { active = false; }; }, [refresh]);

  async function downloadItems(queue, label = 'audio') {
    const unique = [...new Map(queue.filter(item => item?.references?.length).map(item => [item.references[0], item])).values()];
    if (!unique.length || busy) return;
    setBusy(true); setMessage('');
    let completed = 0, failed = 0;
    try {
      for (const item of unique) {
        setProgress(`Preparing ${completed + failed + 1} of ${unique.length} · ${item.title}`);
        setStatus(current => ({ ...current, [item.key]: { state: 'downloading', stage: 'Starting download' } }));
        try {
          const result = await saveOfflineAudio(item, stage => setStatus(current => ({ ...current, [item.key]: { state: 'downloading', stage } })));
          const state = result.status === 'available-from-original' ? 'local-original' : 'downloaded';
          setStatus(current => ({ ...current, [item.key]: { state, record: result.record } }));
          setSelected(keys => keys.filter(key => key !== item.key));
          completed++;
        } catch (error) {
          setStatus(current => ({ ...current, [item.key]: { state: 'failed', error: error?.message || 'Download failed.' } }));
          failed++;
        }
      }
      setMessage(failed ? `${completed} ${label} available offline; ${failed} need attention. Retry individual failed items below.` : `${completed} ${label} verified on this device.`);
    } finally {
      setProgress(''); setBusy(false); await refresh();
    }
  }

  async function downloadSharedLibrary() {
    if (busy) return;
    setBusy(true); setMessage(''); setProgress('Checking shared library membership');
    try {
      const { tracks } = await listSharedMusicTracks({ includeArchived: false });
      const queue = tracks.map(track => {
        const item = {
          key: `shared:${track.id}`, kind: 'music', title: track.title || 'Untitled track', artist: track.artist || '',
          sharedTrackId: track.id, sharedStoragePath: track.object_path, sharedContentHash: track.sha256,
          contentType: track.content_type || '', size: Number(track.byte_size) || 0, category: 'shared-music',
        };
        item.references = audioReferencesForTrack({ id: `shared-${track.id}`, sharedTrackId: track.id, sharedStoragePath: track.object_path });
        return item;
      });
      setBusy(false);
      await downloadItems(queue, 'shared tracks');
    } catch (error) { setMessage(error?.message || 'The authorized Shared Music Bank could not be listed.'); }
    finally { setProgress(''); setBusy(false); await refresh(); }
  }

  async function removeItem(item) {
    await removeOfflineAudio(item.references);
    setMessage(`Removed the device copy for “${item.title}”. Cloud audio, playlists, and any original local recording remain unchanged.`);
    await refresh();
  }

  async function requestPersistent() {
    setStorageRequest('');
    try {
      const result = await requestOfflineAudioPersistence();
      setStorageRequest(!result.supported ? 'This browser does not offer persistent-storage requests.' : result.granted ? 'The browser granted persistent storage.' : 'The browser declined persistent storage. It may still evict device files.');
      await refresh();
    } catch { setStorageRequest('The browser could not check persistent storage.'); }
  }

  const music = items.filter(item => item.kind === 'music' && (!search.trim() || `${item.title} ${item.artist}`.toLowerCase().includes(search.trim().toLowerCase())));
  const voices = items.filter(item => item.kind !== 'music');
  const forgePlaylist = playlistForSection({ ...config, playlists: config.playlists || [], sectionPlaylists: config.sectionPlaylists || {}, profilePlaylists: config.profilePlaylists || {} }, 'The Forge');
  const forgeTracks = music.filter(item => forgePlaylist?.trackIds?.includes(item.trackId));
  const nightSource = config.nocturne?.source || 'playlist';
  const nightTrackIds = nightSource === 'favorites' ? music.filter(item => item.favorite).map(item => item.trackId)
    : nightSource === 'selected' ? config.nocturne?.trackIds || []
      : config.playlists?.find(playlist => playlist.id === (config.nocturne?.playlistId || 'vault-night'))?.trackIds || [];
  const nightTracks = music.filter(item => nightTrackIds.includes(item.trackId));
  const getState = item => status[item.key]?.state || 'checking';
  const listRow = item => {
    const current = status[item.key] || { state: 'checking' };
    const stateLabel = current.state === 'downloaded' ? `Available offline · ${readableSize(current.record?.size || item.size)}`
      : current.state === 'local-original' ? 'Original already on this device'
        : current.state === 'cloud-only' ? 'Cloud only · download for offline use'
          : current.state === 'downloading' ? current.stage || 'Downloading'
            : current.state === 'failed' ? 'Download failed · retry available'
              : current.state === 'checking' ? 'Checking device' : 'Original file required';
    return <article className={`offline-audio-row ${item.kind} ${current.state}`} key={item.key}>
      <label className="offline-audio-select"><input type="checkbox" checked={selected.includes(item.key)} disabled={busy || ['downloaded','local-original'].includes(current.state)} onChange={event => setSelected(keys => event.target.checked ? [...new Set([...keys, item.key])] : keys.filter(key => key !== item.key))}/><span className="sr-only">Select {item.title} for offline download</span></label>
      <span className="offline-audio-icon">{current.state === 'downloaded' || current.state === 'local-original' ? <Check size={16}/> : <Cloud size={16}/>}</span>
      <span className="offline-audio-copy"><strong title={item.title}>{item.title}</strong><small>{item.artist || (item.kind === 'steward' ? 'The Steward' : item.kind === 'oracle' ? 'The Oracle' : 'Music Bank')}</small><em>{stateLabel}</em>{current.state === 'failed' && <span className="offline-audio-error">{current.error}</span>}</span>
      <span className="offline-audio-size">{item.size ? readableSize(item.size) : current.record?.size ? readableSize(current.record.size) : ''}</span>
      {current.state === 'downloaded'
        ? <button type="button" className="icon-control" aria-label={`Remove downloaded copy of ${item.title}`} title="Remove this downloaded copy only" onClick={() => removeItem(item)}><Trash2 size={15}/></button>
        : current.state === 'local-original' ? <span className="offline-audio-original-kept" title="The original local recording is preserved">Original kept</span>
        : <button type="button" className="outline-button offline-download-button" disabled={busy || current.state === 'checking' || current.state === 'original-required'} onClick={() => downloadItems([item], 'item')}><Download size={14}/>{current.state === 'failed' ? 'Retry' : 'Download'}</button>}
    </article>;
  };

  return <section className="studio-card offline-audio-library">
    <div className="offline-audio-heading"><div><span className="eyebrow">RESONANCE · THIS DEVICE</span><h2>Offline Music Library</h2></div><HardDrive size={20}/></div>
    <p className="source-note">Choose what to keep on this device. Cloud audio stays in its existing private or member-only storage; removing a device copy never removes the source file or a saved playlist.</p>
    <div className="offline-audio-summary"><span><strong>{usage.files}</strong> downloaded files</span><span><strong>{readableSize(usage.musicBytes || 0)}</strong> music stored here</span><span><strong>{readableSize(usage.voiceBytes || 0)}</strong> voices stored here</span><span><strong>{usage.persistent === null ? 'Unavailable' : usage.persistent ? 'Granted' : 'Not granted'}</strong> persistent storage</span></div>
    {usage.estimate && <p className="offline-storage-estimate">Browser storage estimate: {readableSize(usage.estimate.usage || 0)} used of {readableSize(usage.estimate.quota || 0)}. This estimate includes other site data.</p>}
    <div className="offline-audio-actions"><button type="button" className="outline-button" onClick={requestPersistent}>Request persistent storage</button>
      <button type="button" className="outline-button" disabled={busy} onClick={() => refresh()}><RefreshCw size={14}/> Refresh status</button>
      <button type="button" className="outline-button" disabled={busy} onClick={downloadSharedLibrary}><Download size={14}/> Download authorized Shared Music Bank</button>
      <button type="button" className="gold-button" disabled={busy || !selected.length} onClick={() => downloadItems(items.filter(item => selected.includes(item.key)), 'selected audio')}>Download selected · {selected.length}</button>
    </div>
    {storageRequest && <p className="form-note" role="status">{storageRequest}</p>}
    {progress && <p className="offline-audio-progress" role="status"><LoaderCircle size={15}/>{progress}</p>}
    {message && <p className="form-note" role="status">{message}</p>}
    <section className="offline-audio-group"><div className="offline-audio-group-heading"><div><span className="eyebrow">MUSIC BANK</span><h3>Songs and playlists</h3></div>
      <div className="offline-audio-group-actions"><button type="button" className="outline-button" disabled={busy || !music.length} onClick={() => downloadItems(music, 'Music Bank tracks')}>Download Music Bank</button>
        <button type="button" className="outline-button" disabled={busy || !music.some(item => item.favorite)} onClick={() => downloadItems(music.filter(item => item.favorite), 'favorite tracks')}>Download favorites</button></div></div>
      <label className="offline-audio-search"><Search size={15}/><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search titles and artists"/></label>
      {config.playlists?.map(playlist => {
        const tracks = items.filter(item => item.kind === 'music' && playlist.trackIds?.includes(item.trackId));
        return <div className="offline-playlist-download" key={playlist.id}><span><strong>{playlist.name}</strong><small>{tracks.length} available catalog tracks</small></span><button type="button" className="outline-button" disabled={busy || !tracks.length} onClick={() => downloadItems(tracks, 'playlist tracks')}><Download size={14}/> Download playlist</button>
          <button type="button" className="text-link" disabled={busy || !tracks.length} onClick={() => removeOfflineAudio(tracks.flatMap(item => item.references)).then(() => { setMessage(`Removed device copies for playlist “${playlist.name}”.`); refresh(); })}>Remove playlist downloads</button></div>;
      })}
      <div className="offline-playlist-download"><span><strong>THE FORGE · Training</strong><small>{forgeTracks.length} tracks in the current Forge assignment</small></span><button type="button" className="outline-button" disabled={busy || !forgeTracks.length} onClick={() => downloadItems(forgeTracks, 'Forge tracks')}><Download size={14}/> Download Forge playlist</button></div>
      <div className="offline-playlist-download"><span><strong>NOCTURNE · Night selection</strong><small>{nightTracks.length} tracks in the current Nocturne source</small></span><button type="button" className="outline-button" disabled={busy || !nightTracks.length} onClick={() => downloadItems(nightTracks, 'Nocturne tracks')}><Download size={14}/> Download Nocturne selection</button></div>
      <div className="offline-audio-list">{music.map(listRow)}{!music.length && <p className="empty-state">No matching Music Bank tracks.</p>}</div>
    </section>
    <section className="offline-audio-group"><div className="offline-audio-group-heading"><div><span className="eyebrow">PRIVATE VOICE BANKS</span><h3>The Steward and The Oracle</h3></div></div>
      <div className="offline-audio-group-actions"><button type="button" className="outline-button" disabled={busy || !voices.some(item => item.favorite)} onClick={() => downloadItems(voices.filter(item => item.favorite), 'favorite voice recordings')}>Download favorite recordings</button>
        <button type="button" className="outline-button" disabled={busy || !voices.length} onClick={() => downloadItems(voices, 'private voice recordings')}>Download complete Voice Bank</button></div>
      <div className="offline-audio-list">{voices.map(listRow)}{!voices.length && <p className="empty-state">No Steward or Oracle recordings are configured for this account.</p>}</div>
    </section>
  </section>;
}
