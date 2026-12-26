import React, { useState } from 'react';
import { Upload, Star, Link2, Trash2, Search, Music2, Play, Plus } from 'lucide-react';
import { audioSections, assignSectionTrack, isPlayable, playlistForSection, supportedMusicLink } from './audioModel';
import { putAudioFile, deleteAudioFile } from './storage';
import { inspectAudio } from './audioWaveform';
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
export function MusicBank({ config, update, player }) {
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('all'), [tag, setTag] = useState('');
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [removeId, setRemoveId] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const tags = [...new Set(config.tracks.flatMap(t => t.tags || []))].sort();
  const visible = config.tracks.filter(t => (t.name + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(query.toLowerCase()) &&
    (filter === 'all' || filter === 'favorites' && t.favorite || filter === 'playable' && isPlayable(t) || filter === 'catalog' && !isPlayable(t)) &&
    (!tag || t.tags?.includes(tag)));
  const change = (id, fn) => update(c => ({ ...c, tracks: c.tracks.map(t => t.id === id ? fn(t) : t) }));
  async function attach(file, id) {
    if (!file) return;
    if (!file.type.startsWith('audio/')) { setMessage('Choose an audio file.'); return; }
    setBusy(true); setMessage('');
    try {
      const key = id || newId();
      if (player.track === key) player.stop();
      await putAudioFile({ id: key, blob: file });
      const details = await inspectAudio(file);
      if (id) change(id, t => ({ ...t, peaks: undefined, duration: undefined, ...details, hasFile: true }));
      else update(c => ({ ...c, tracks: [...c.tracks, { id: key, name: file.name.replace(/\.[^.]+$/, ''),
        hasFile: true, favorite: false, tags: [], links: [], volume: 100, ...details }] }));
      setMessage('Licensed audio saved on this device.');
    } catch { setMessage('Could not save this audio file.'); }
    finally { setBusy(false); }
  }
  async function remove(id) {
    if (removeId !== id) { setRemoveId(id); return; }
    try {
      if (player.track === id) player.stop();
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
    <p className="source-note">Catalog labels are preserved as supplied. Attach a licensed file to make a record playable. External links open separately.</p>
    <label className="upload-control"><Upload size={16}/> Upload audio<input type="file" accept="audio/*" disabled={busy}
      onChange={e => { const file = e.target.files[0]; e.target.value = ''; attach(file); }}/></label>
    <form className="bank-add" onSubmit={e => {
      e.preventDefault();
      if (!newLabel.trim()) return;
      update(c => ({ ...c, tracks: [...c.tracks, { id: newId(), name: newLabel.trim(), hasFile: false,
        favorite: false, tags: [], links: [], volume: 100 }] }));
      setNewLabel('');
    }}>
      <input aria-label="New catalog label" placeholder="New catalog label" value={newLabel} onChange={e => setNewLabel(e.target.value)} required/>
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
        <div><h3>{track.name}</h3><small>{isPlayable(track) ? 'Local audio file' : 'Catalog · no playable file'}</small></div>
        {isPlayable(track) && <button className="icon-control" aria-label={'Play ' + track.name} onClick={() => player.playTrack(track.id)}><Play size={16}/></button>}
        <button className={'icon-control ' + (track.favorite ? 'is-favorite' : '')} aria-label={'Favorite ' + track.name} aria-pressed={!!track.favorite}
          onClick={() => change(track.id, t => ({ ...t, favorite: !t.favorite }))}><Star size={17}/></button>
      </div>
      <details><summary>Manage track</summary>
        <label>Track label<input value={track.name} onChange={e => { const name = e.target.value; change(track.id, t => ({ ...t, name })); }}/></label>
        <TrackTags track={track} change={fn => change(track.id, fn)}/>
        <label className="studio-volume">Track volume<input type="range" min="0" max="100" value={track.volume ?? 100}
          onChange={e => { const volume = Number(e.target.value); change(track.id, t => ({ ...t, volume })); }}/><output>{track.volume ?? 100}%</output></label>
        <label className="upload-control"><Upload size={15}/> {isPlayable(track) ? 'Replace audio file' : 'Attach licensed audio'}
          <input type="file" accept="audio/*" disabled={busy} onChange={e => { const file = e.target.files[0]; e.target.value = ''; attach(file, track.id); }}/></label>
        {isPlayable(track) && <Waveform track={track}/>}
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
