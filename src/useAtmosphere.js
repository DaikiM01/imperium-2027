import { useCallback, useEffect, useRef, useState } from 'react';
import { getAudioFile, getStorageUser } from './storage';
import { signedPrivateAudioUrl } from './privateAudioStorage';
import { nextTrackId, nextUnplayedId, attemptPlayback, playlistForSection, playableIds } from './audioModel';
import { playSteward, stopSteward, prepareSteward } from './stewardVoice';

// One controller lives above the page views, so navigation never remounts playback.
export function useAtmosphere(config, section, ready) {
  const latest = useRef({ config, section });
  latest.current = { config, section };
  const engines = useRef(null);
  if (!engines.current) engines.current = [new Audio(), new Audio(), new Audio()];
  const active = useRef(0), urls = useRef(new Map()), generation = useRef(0);
  const frame = useRef(0), opted = useRef(false), playingRef = useRef(false), voiceDucking = useRef(false);
  const played = useRef([]);
  const stateRef = useRef({ track: '', playlist: '' });
  const [playback, setPlayback] = useState({ track: '', playlist: '', playing: false, blocked: false, progress: 0 });
  const [notice, setNotice] = useState('');
  const [voicePlaying, setVoicePlaying] = useState(false);
  const voiceBank = config.voice.bank || {};
  const voiceLocalIds = ['masculine', 'feminine'].flatMap(profile => [config.voice.recordings?.[profile], ...(voiceBank[profile] || []).map(item => item.audioId)].filter(Boolean));
  const voiceCloudPaths = ['masculine', 'feminine'].flatMap(profile => [config.voice.cloudRecordings?.[profile], ...(voiceBank[profile] || []).map(item => item.cloudPath)].filter(Boolean));
  const voiceAssetsKey = JSON.stringify([voiceLocalIds, voiceCloudPaths]);
  useEffect(() => {
    if (!ready) return;
    return prepareSteward(voiceLocalIds, voiceCloudPaths);
  }, [ready, voiceAssetsKey]);
  const update = useCallback(patch => {
    stateRef.current = { ...stateRef.current, ...patch };
    setPlayback(p => ({ ...p, ...patch }));
  }, []);
  const volumeFor = useCallback((id, channel = 'music') => {
    const c = latest.current.config;
    const track = c.tracks.find(t => t.id === id);
    const channelVolume = channel === 'effects' ? c.effectsVolume : c.musicVolume;
    const duck = channel === 'music' && voiceDucking.current ? .25 : 1;
    return c.muted || c.silent ? 0 : Math.max(0, Math.min(1, c.volume / 100 * channelVolume / 100 * (track?.volume ?? 100) / 100 * duck));
  }, []);
  const cancelFade = useCallback(() => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);
  const urlFor = useCallback(async id => {
    const cacheKey = `${getStorageUser() || 'signed-out'}:${id}`;
    if (urls.current.has(cacheKey)) return urls.current.get(cacheKey);
    let file = null;
    try { file = await getAudioFile(id); } catch {}
    if (file?.blob) {
      const url = URL.createObjectURL(file.blob);
      urls.current.set(cacheKey, url);
      return url;
    }
    const track = (latest.current.config.tracks || []).find(item => item.id === id);
    if (track?.storagePath || track?.cloudPath) return signedPrivateAudioUrl(track.storagePath || track.cloudPath);
    throw new Error('Audio file is unavailable on this device.');
  }, []);
  const pause = useCallback(() => {
    generation.current++; opted.current = false; playingRef.current = false; cancelFade();
    engines.current.forEach(a => a.pause());
    stopSteward();
    update({ playing: false, blocked: false });
  }, [cancelFade, update]);
  const stop = useCallback(() => {
    pause();
    engines.current.slice(0, 2).forEach(a => { a.removeAttribute('src'); a.load(); });
    update({ track: '', playlist: '' });
  }, [pause, update]);
  const play = useCallback(async (playlistId, requested, explicit = false) => {
    const c = latest.current.config;
    if (c.silent) { setNotice('Turn off silent mode to play audio.'); return; }
    const ids = playableIds(c, playlistId);
    const id = requested || ids[0];
    if (!id || !ids.includes(id)) { setNotice('This playlist has no playable files. Attach licensed audio in the music bank.'); return; }
    if (explicit) opted.current = true;
    if (!opted.current) return;
    const token = ++generation.current;
    setNotice('');
    try {
      const url = await urlFor(id);
      if (token !== generation.current) return;
      const previous = active.current;
      const previousPlaylist = stateRef.current.playlist;
      const old = engines.current[previous];
      const same = stateRef.current.track === id && Boolean(old.getAttribute('src'));
      const nextIndex = same ? previous : 1 - previous;
      const next = engines.current[nextIndex];
      cancelFade();
      if (!same) { next.pause(); next.src = url; }
      next.volume = !same && playingRef.current && c.crossfade ? 0 : volumeFor(id);
      active.current = nextIndex;
      update({ track: id, playlist: playlistId, blocked: false, progress: 0 });
      const result = await attemptPlayback(next);
      if (result !== 'playing') {
        if (token !== generation.current) return;
        old.pause(); next.pause(); playingRef.current = false;
        update({ playing: false, blocked: result === 'blocked' });
        setNotice(result === 'blocked' ? 'Your browser paused audio. Press Play to continue.' : 'This audio format could not be played.');
        return;
      }
      if (token !== generation.current) { next.pause(); return; }
      const fade = !same && playingRef.current && c.crossfade;
      if (previousPlaylist !== playlistId || !requested) played.current = [];
      if (!played.current.includes(id)) played.current.push(id);
      playingRef.current = true; update({ playing: true, blocked: false });
      if (fade) {
        const start = performance.now(), oldVolume = old.volume;
        const tick = now => {
          const t = Math.min(1, (now - start) / 700);
          next.volume = volumeFor(id) * t;
          old.volume = Math.min(1, oldVolume * (1 - t));
          if (t < 1) frame.current = requestAnimationFrame(tick);
          else { frame.current = 0; old.pause(); old.removeAttribute('src'); old.load(); }
        };
        frame.current = requestAnimationFrame(tick);
      } else if (old !== next) { old.pause(); old.removeAttribute('src'); old.load(); }
    } catch (err) {
      if (token === generation.current) {
        cancelFade(); engines.current.forEach(a => a.pause());
        setNotice(err.message); update({ playing: false }); playingRef.current = false; opted.current = false;
      }
    }
  }, [cancelFade, update, urlFor, volumeFor]);
  const resume = useCallback(() => {
    if (latest.current.config.silent) { setNotice('Turn off silent mode to play audio.'); return; }
    const p = stateRef.current, a = engines.current[active.current];
    if (!p.track || !a.getAttribute('src')) return play(p.playlist || playlistForSection(latest.current.config, latest.current.section)?.id, null, true);
    opted.current = true;
    a.volume = volumeFor(p.track);
    // Call play directly from the user gesture, including on browsers that require it.
    attemptPlayback(a).then(result => {
      if (result === 'playing') { playingRef.current = true; update({ playing: true, blocked: false }); setNotice(''); }
      else { update({ playing: false, blocked: result === 'blocked' }); setNotice(result === 'blocked' ? 'Audio was blocked. Press Play to try again.' : 'This audio format could not be played.'); }
    });
  }, [play, update, volumeFor]);
  const skip = useCallback(() => {
    const c = latest.current.config, p = stateRef.current;
    const ids = playableIds(c, p.playlist);
    const id = nextTrackId(ids, p.track, { shuffle: c.shuffle, repeat: 'off' });
    if (id) { if (!opted.current) opted.current = true; play(p.playlist, id, true); }
  }, [play]);
  const effect = useCallback(async kind => {
    const c = latest.current.config;
    const id = kind === 'achievement' ? c.achievementTrack : c.navigationTrack;
    if (c.muted || c.silent || !(kind === 'achievement' ? c.achievementEffects : c.navigationEffects) || !id) return;
    try {
      const a = engines.current[2];
      const url = await urlFor(id);
      if (latest.current.config.muted || latest.current.config.silent) return;
      a.pause(); a.src = url; a.volume = volumeFor(id, 'effects'); await a.play();
    } catch { /* Effects may be blocked by the browser. */ }
  }, [urlFor, volumeFor]);
  const speak = useCallback((context = 'welcome', options = {}) => {
    const c = latest.current.config;
    if (!c.voice.enabled || c.voice.silent || c.muted || c.silent) return false;
    if (context === 'milestone' && !c.voice.milestones || context === 'weekly' && !c.voice.weekly) return false;
    setNotice('');
    const engine = engines.current[active.current];
    const trackId = stateRef.current.track;
    const duck = () => { voiceDucking.current = true; setVoicePlaying(true); if (playingRef.current) engine.volume = volumeFor(trackId); };
    const restore = () => { voiceDucking.current = false; setVoicePlaying(false); if (playingRef.current && stateRef.current.track === trackId) engine.volume = volumeFor(trackId); };
    const voice = options.profile ? { ...c.voice, profile: options.profile } : c.voice;
    return playSteward(voice, context, c.volume / 100, setNotice, { onStart: duck, onEnd: restore }, { recordingId: options.recordingId });
  }, [volumeFor]);
  const stopVoice = useCallback(() => { stopSteward(); setVoicePlaying(false); }, []);
  const previewVoice = useCallback((profile, recordingId) => {
    const c = latest.current.config;
    if (c.muted || c.silent || c.voice.silent) { setNotice('Unmute voice to preview a recording.'); return false; }
    setNotice('');
    const engine = engines.current[active.current];
    const trackId = stateRef.current.track;
    const duck = () => { voiceDucking.current = true; setVoicePlaying(true); if (playingRef.current) engine.volume = volumeFor(trackId); };
    const restore = () => { voiceDucking.current = false; setVoicePlaying(false); if (playingRef.current && stateRef.current.track === trackId) engine.volume = volumeFor(trackId); };
    return playSteward({...c.voice, profile, greeting:'welcome'}, 'welcome', c.volume / 100, setNotice, { onStart: duck, onEnd: restore }, { recordingId });
  }, [volumeFor]);
  useEffect(() => {
    const pair = engines.current;
    const ended = event => {
      if (!playingRef.current || event.target !== pair[active.current]) return;
      const c = latest.current.config, p = stateRef.current;
      const ids = playableIds(c, p.playlist);
      const id = nextUnplayedId(ids, p.track, played.current, c);
      if (!id) {
        playingRef.current = false; opted.current = false; update({ playing: false }); return;
      }
      if (id) {
        const a = pair[active.current];
        if (id === p.track) { a.currentTime = 0; a.play().catch(() => { playingRef.current = false; update({ playing: false, blocked: true }); }); }
        else { if (played.current.length >= ids.length) played.current = []; play(p.playlist, id); }
      }
    };
    pair[0].addEventListener('ended', ended); pair[1].addEventListener('ended', ended);
    const progress = event => {
      const a = event.target;
      if (a === pair[active.current] && Number.isFinite(a.duration) && a.duration > 0)
        update({ progress: Math.round(a.currentTime / a.duration * 100) });
    };
    pair[0].addEventListener('timeupdate', progress); pair[1].addEventListener('timeupdate', progress);
    return () => {
      pair.forEach(a => { a.removeEventListener('ended', ended); a.removeEventListener('timeupdate', progress); a.pause(); a.removeAttribute('src'); a.load(); });
      cancelFade(); urls.current.forEach(url => URL.revokeObjectURL(url)); urls.current.clear();
    };
  }, [cancelFade, play, update]);
  useEffect(() => {
    const a = engines.current[active.current];
    if (!frame.current && stateRef.current.track) a.volume = volumeFor(stateRef.current.track);
    engines.current.forEach(el => { el.muted = config.muted || config.silent; });
    if (config.silent) pause();
    if (config.muted || config.silent || config.voice.silent || !config.voice.enabled) {
      if (config.muted || config.silent) engines.current.forEach(el => { el.volume = 0; });
      stopSteward();
    }
  }, [config.volume, config.musicVolume, config.effectsVolume, config.muted, config.silent, config.tracks, config.voice.enabled, config.voice.silent, volumeFor, pause]);
  const previousSection = useRef(section);
  useEffect(() => {
    if (previousSection.current === section) return;
    previousSection.current = section;
    setNotice('');
    if (!ready) return;
    effect('navigation');
    const c = latest.current.config;
    if (c.autoSwitch && opted.current && playingRef.current) {
      const list = playlistForSection(c, section);
      if (list && playableIds(c, list.id).length && list.id !== stateRef.current.playlist) play(list.id);
    }
  }, [section, ready, effect, play]);
  const playTrack = useCallback(id => play('single:' + id, id, true), [play]);
  return { ...playback, notice, setNotice, voicePlaying, play, playTrack, pause, stop, resume, skip, effect, speak, stopVoice, previewVoice };
}
