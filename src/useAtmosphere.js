import { useCallback, useEffect, useRef, useState } from 'react';
import { getAudioFile, getStorageUser } from './storage';
import { signedPrivateAudioUrl } from './privateAudioStorage';
import { signedSharedMusicUrl } from './sharedMusicCloud';
import { nextTrackId, nextUnplayedId, attemptPlayback, playlistForSection, playableIds } from './audioModel';
import { nextQueueTrack, queueAdd, queueMove, queueRemove, nightPlaybackIds, nightQueueState, remainingNightTime } from './audioQueue';
import { playSteward, stopSteward, prepareSteward } from './stewardVoice';
import { audioReferencesForTrack } from './offlineAudioModel.js';
import { findOfflineAudio } from './offlineAudioLibrary.js';

// One controller lives above the page views, so navigation never remounts playback.
export function useAtmosphere(config, section, ready, updateAudio = () => {}) {
  const updateAudioRef = useRef(updateAudio);
  updateAudioRef.current = updateAudio;
  const latest = useRef({ config, section });
  latest.current = { config, section };
  const engines = useRef(null);
  if (!engines.current) engines.current = [new Audio(), new Audio(), new Audio()];
  const active = useRef(0), urls = useRef(new Map()), generation = useRef(0);
  const frame = useRef(0), opted = useRef(false), playingRef = useRef(false), voiceDucking = useRef(false);
  const played = useRef([]), queueRef = useRef([]), queueLoop = useRef([]), history = useRef([]);
  const nightActive = useRef(false), nightRuntime = useRef(null), wakeLock = useRef(null), completionStarted = useRef(false);
  const manualPinned = useRef(false), playTrackRef = useRef(null);
  const accountRef = useRef(getStorageUser());
  const stateRef = useRef({ track: '', playlist: '' });
  const [playback, setPlayback] = useState({ track: '', playlist: '', playing: false, blocked: false, progress: 0, currentTime: 0, duration: 0, queue: [], nightActive: false, nightRemaining: null, wakeLockStatus: 'off' });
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
    const channelVolume = channel === 'effects' ? c.effectsVolume : nightActive.current ? c.nocturne?.volume ?? 24 : c.musicVolume;
    const duck = channel === 'music' && voiceDucking.current ? .25 : 1;
    return c.muted || c.silent ? 0 : Math.max(0, Math.min(1, c.volume / 100 * channelVolume / 100 * (track?.volume ?? 100) / 100 * duck));
  }, []);
  const cancelFade = useCallback(() => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);
  const urlFor = useCallback(async (id, refresh = false) => {
    const track = (latest.current.config.tracks || []).find(item => item.id === id);
    const cacheKey = `${getStorageUser() || 'signed-out'}:${track?.sharedTrackId ? `shared:${track.sharedTrackId}:${track.sharedStoragePath || ''}` : id}`;
    if (!refresh && urls.current.has(cacheKey)) return urls.current.get(cacheKey);
    let file = null;
    try { file = await getAudioFile(id); } catch {}
    if (file?.blob) {
      const url = URL.createObjectURL(file.blob);
      urls.current.set(cacheKey, url);
      return url;
    }
    // Account-scoped offline downloads are checked before requesting a signed
    // URL, so an authorized local copy remains playable without connectivity.
    const cached = await findOfflineAudio(audioReferencesForTrack(track || { id })).catch(() => null);
    if (cached?.blob) {
      const url = URL.createObjectURL(cached.blob);
      urls.current.set(cacheKey, url);
      return url;
    }
    if (track?.sharedStoragePath) return signedSharedMusicUrl(track.sharedStoragePath);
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
    manualPinned.current = false;
    engines.current.slice(0, 2).forEach(a => { a.removeAttribute('src'); a.load(); });
    queueRef.current = []; queueLoop.current = []; history.current = [];
    update({ queue: [] });
    update({ track: '', playlist: '' });
  }, [pause, update]);
  const play = useCallback(async (playlistId, requested, explicit = false, options = {}) => {
    const c = latest.current.config;
    if (c.silent) { setNotice('Turn off silent mode to play audio.'); return; }
    const ids = Array.isArray(options.ids) ? options.ids : playableIds(c, playlistId);
    const id = requested || ids[0];
    if (!id || !ids.includes(id)) { setNotice('This playlist has no playable files. Attach licensed audio in the music bank.'); return; }
    if (explicit) opted.current = true;
    if (explicit && !options.allowSectionSwitch) manualPinned.current = true;
    if (!opted.current) return;
    const token = ++generation.current;
    setNotice('');
    try {
      const url = await urlFor(id);
      if (token !== generation.current) return;
      const previous = active.current;
      const previousPlaylist = stateRef.current.playlist;
      const previousTrack = stateRef.current.track;
      const old = engines.current[previous];
      const same = stateRef.current.track === id && Boolean(old.getAttribute('src'));
      const nextIndex = same ? previous : 1 - previous;
      const next = engines.current[nextIndex];
      cancelFade();
      if (!same) { next.pause(); next.src = url; }
      const crossfadeEnabled = c.crossfade && !options.disableCrossfade;
      next.volume = !same && playingRef.current && crossfadeEnabled ? 0 : volumeFor(id);
      active.current = nextIndex;
      update({ track: id, playlist: playlistId, blocked: false, progress: 0, currentTime: same ? next.currentTime : 0, duration: Number.isFinite(next.duration) ? next.duration : 0 });
      let result = await attemptPlayback(next);
      // Signed URLs are short-lived. Refresh a cloud URL once when a browser rejects a previously cached URL.
      const currentTrack = c.tracks.find(item => item.id === id);
      if (result === 'error' && (currentTrack?.sharedStoragePath || currentTrack?.storagePath || currentTrack?.cloudPath)) {
        const freshUrl = await urlFor(id, true);
        if (token !== generation.current) return;
        next.pause(); next.src = freshUrl;
        result = await attemptPlayback(next);
      }
      if (result !== 'playing') {
        if (token !== generation.current) return;
        old.pause(); next.pause(); playingRef.current = false;
        update({ playing: false, blocked: result === 'blocked' });
        setNotice(result === 'blocked' ? 'Your browser paused audio. Press Play to continue.' : 'This audio format could not be played.');
        return;
      }
      if (token !== generation.current) { next.pause(); return; }
      const fade = !same && playingRef.current && crossfadeEnabled;
      if (previousPlaylist !== playlistId || !requested) played.current = [];
      if (previousTrack && previousTrack !== id) history.current = [...history.current.slice(-7), previousTrack];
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
    if (!p.track || !a.getAttribute('src')) {
      const c = latest.current.config;
      if (nightActive.current || c.nocturne?.sessionActive) {
        const prefs = c.nocturne || {}, ids = nightPlaybackIds(c, prefs);
        if (!ids.length) { setNotice('Choose playable audio in the Night settings before resuming.'); return; }
        nightRuntime.current = { repeat: ['off','one','all'].includes(prefs.repeat) ? prefs.repeat : 'all', shuffle: !!prefs.shuffle };
        const next = nightQueueState(ids, nightRuntime.current.repeat);
        queueLoop.current = next.loop; setQueue(next.pending);
        return play('single:' + ids[0], ids[0], true, { preserveRuntime: true, disableCrossfade: true });
      }
      return play(p.playlist || playlistForSection(c, latest.current.section)?.id, null, true);
    }
    opted.current = true; manualPinned.current = true;
    a.volume = volumeFor(p.track);
    // Call play directly from the user gesture, including on browsers that require it.
    attemptPlayback(a).then(async initial => {
      let result = initial;
      const currentTrack = latest.current.config.tracks?.find(item => item.id === p.track);
      if (result === 'error' && (currentTrack?.sharedStoragePath || currentTrack?.storagePath || currentTrack?.cloudPath)) {
        try {
          const position = a.currentTime, freshUrl = await urlFor(p.track, true);
          if (stateRef.current.track !== p.track) return;
          a.pause(); a.src = freshUrl;
          a.addEventListener('loadedmetadata', () => { if (Number.isFinite(position) && position < a.duration) a.currentTime = position; }, { once: true });
          result = await attemptPlayback(a);
        } catch { result = 'error'; }
      }
      if (result === 'playing') { playingRef.current = true; update({ playing: true, blocked: false }); setNotice(''); }
      else { update({ playing: false, blocked: result === 'blocked' }); setNotice(result === 'blocked' ? 'Audio was blocked. Press Play to try again.' : 'This audio format could not be played.'); }
    });
  }, [play, update, urlFor, volumeFor]);
  const skip = useCallback(() => {
    const c = latest.current.config, p = stateRef.current;
    const runtime = nightRuntime.current;
    const queued = nextQueueTrack(queueRef.current, { repeat: runtime?.repeat ?? latest.current.config.repeat, loop: queueLoop.current });
    if (queued.id) {
      queueRef.current = queued.queue; update({ queue: queued.queue });
      play('single:' + queued.id, queued.id, true, { preserveRuntime: true }); return;
    }
    const ids = playableIds(c, p.playlist);
    const id = nextTrackId(ids, p.track, { shuffle: runtime?.shuffle ?? c.shuffle, repeat: 'off' });
    if (id) { if (!opted.current) opted.current = true; play(p.playlist, id, true, { preserveRuntime: true }); }
  }, [play, update]);
  const previous = useCallback(() => {
    const engine = engines.current[active.current];
    if (engine.currentTime > 3) { engine.currentTime = 0; update({ currentTime: 0, progress: 0 }); return; }
    const id = history.current.pop();
    if (id) play('single:' + id, id, true, { preserveRuntime: true });
    else { engine.currentTime = 0; update({ currentTime: 0, progress: 0 }); }
  }, [play, update]);
  const setQueue = useCallback(next => { queueRef.current = next; update({ queue: next }); }, [update]);
  const addToQueue = useCallback(id => {
    const c = latest.current.config;
    if (!playableIds(c, 'single:' + id).length) { setNotice('This track has no playable audio file.'); return; }
    const next = queueAdd(queueRef.current, id);
    setQueue(next);
    if ((nightRuntime.current?.repeat ?? c.repeat) === 'all') queueLoop.current = [...next];
  }, [setQueue]);
  const playNext = useCallback(id => {
    const c = latest.current.config;
    if (!playableIds(c, 'single:' + id).length) { setNotice('This track has no playable audio file.'); return; }
    const next = queueAdd(queueRef.current, id, { next: true });
    setQueue(next);
    if ((nightRuntime.current?.repeat ?? c.repeat) === 'all') queueLoop.current = [...next];
  }, [setQueue]);
  const removeQueued = useCallback(index => {
    const removedId = queueRef.current[index], next = queueRemove(queueRef.current, index);
    setQueue(next); queueLoop.current = queueLoop.current.filter(id => id !== removedId);
  }, [setQueue]);
  const moveQueued = useCallback((index, offset) => {
    const next = queueMove(queueRef.current, index, offset); setQueue(next);
    if ((nightRuntime.current?.repeat ?? latest.current.config.repeat) === 'all') queueLoop.current = [...next];
  }, [setQueue]);
  const clearQueue = useCallback(() => { queueLoop.current = []; setQueue([]); }, [setQueue]);
  const setRepeat = useCallback(repeat => {
    const value = ['off','one','all'].includes(repeat) ? repeat : 'off';
    if (value === 'all' && queueRef.current.length) queueLoop.current = [...queueRef.current];
    if (value !== 'all') queueLoop.current = [];
    updateAudioRef.current(current => ({ ...current, repeat: value }));
  }, []);
  const toggleShuffle = useCallback(() => updateAudio(current => ({ ...current, shuffle: !current.shuffle })), [updateAudio]);
  const repeatTrack = useCallback(id => {
    if (nightActive.current) updateAudioRef.current(current => ({ ...current, nocturne: { ...current.nocturne, repeat: 'one' } }));
    else setRepeat('one');
    playTrackRef.current?.(id);
  }, [setRepeat]);
  const seek = useCallback(value => {
    const engine = engines.current[active.current];
    const time = Number(value);
    if (Number.isFinite(time) && Number.isFinite(engine.duration) && engine.duration > 0) {
      engine.currentTime = Math.max(0, Math.min(engine.duration, time));
      update({ currentTime: engine.currentTime, progress: Math.round(engine.currentTime / engine.duration * 100) });
    }
  }, [update]);
  const endNightSession = useCallback((completed = false) => {
    completionStarted.current = true;
    const release = () => {
      try { wakeLock.current?.release?.(); } catch {}
      wakeLock.current = null;
      update({ wakeLockStatus: 'off', nightActive: false, nightRemaining: null });
    };
    const finish = () => { nightActive.current = false; nightRuntime.current = null; stop(); release(); };
    const prefs = latest.current.config.nocturne || {};
    if (completed && prefs.fadeEnabled && Number(prefs.fadeSeconds) > 0 && playingRef.current) {
      const engine = engines.current[active.current], start = performance.now(), duration = Math.min(600, Number(prefs.fadeSeconds)) * 1000, initial = engine.volume;
      const tick = now => {
        const t = Math.min(1, (now - start) / duration);
        engine.volume = initial * (1 - t);
        if (t < 1) frame.current = requestAnimationFrame(tick);
        else { frame.current = 0; finish(); }
      };
      frame.current = requestAnimationFrame(tick);
    } else finish();
    updateAudioRef.current(current => ({ ...current, nocturne: { ...current.nocturne, sessionActive: false, activeUntil: null,
      lastSessionStatus: completed ? 'completed' : 'ended', lastSessionEndedAt: Date.now() } }));
  }, [stop, update]);
  const requestWakeLock = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) { update({ wakeLockStatus: 'unavailable' }); return false; }
    update({ wakeLockStatus: 'requesting' });
    navigator.wakeLock.request('screen').then(lock => {
      wakeLock.current = lock; update({ wakeLockStatus: 'active' });
      lock.addEventListener?.('release', () => { if (wakeLock.current === lock) { wakeLock.current = null; update({ wakeLockStatus: 'off' }); } }, { once: true });
    }).catch(() => update({ wakeLockStatus: 'unavailable' }));
    return true;
  }, [update]);
  const beginNightSession = useCallback(() => {
    const c = latest.current.config, prefs = c.nocturne || {}, ids = nightPlaybackIds(c, prefs);
    if (c.silent) { setNotice('Turn off silent mode before beginning a night session.'); return false; }
    if (!ids.length) { setNotice('Choose playable audio in the Night settings before beginning.'); return false; }
    completionStarted.current = false;
    nightActive.current = true;
    stopSteward(); setVoicePlaying(false);
    engines.current[2].pause(); engines.current[2].removeAttribute('src'); engines.current[2].load();
    nightRuntime.current = { repeat: prefs.repeat || 'all', shuffle: !!prefs.shuffle };
    if (prefs.source === 'selected' || prefs.source === 'favorites') {
      const next = nightQueueState(ids, nightRuntime.current.repeat);
      queueLoop.current = next.loop; setQueue(next.pending);
      play('single:' + ids[0], ids[0], true, { preserveRuntime: true, disableCrossfade: true });
    } else {
      queueLoop.current = []; setQueue([]);
      play(prefs.playlistId || 'vault-night', null, true, { preserveRuntime: true, disableCrossfade: true });
    }
    update({ nightActive: true, wakeLockStatus: prefs.keepAwake ? 'requesting' : 'off' });
    updateAudioRef.current(current => ({ ...current, nocturne: { ...current.nocturne, sessionActive: true, lastSessionStatus: 'active' } }));
    if (prefs.keepAwake) requestWakeLock();
    return true;
  }, [play, setQueue, update, requestWakeLock]);
  const effect = useCallback(async kind => {
    const c = latest.current.config;
    if (nightActive.current || c.nocturne?.sessionActive) return;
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
    if (nightActive.current || c.nocturne?.sessionActive) return false;
    if (!c.voice.enabled || c.voice.silent || c.muted || c.silent) return false;
    if (context === 'milestone' && !c.voice.milestones || context === 'weekly' && !c.voice.weekly) return false;
    setNotice('');
    const engine = engines.current[active.current];
    const trackId = stateRef.current.track;
    const duck = () => { voiceDucking.current = true; setVoicePlaying(true); if (playingRef.current) engine.volume = volumeFor(trackId); };
    const restore = () => { voiceDucking.current = false; setVoicePlaying(false); if (playingRef.current && stateRef.current.track === trackId) engine.volume = volumeFor(trackId); };
    const voice = { ...c.voice, ...(options.profile ? { profile: options.profile } : {}),
      ...(Number.isFinite(Number(options.volume)) ? { volume: Math.max(0, Math.min(100, Number(options.volume))) } : {}) };
    return playSteward(voice, context, c.volume / 100, setNotice, { onStart: duck, onEnd: restore }, { recordingId: options.recordingId });
  }, [volumeFor]);
  const stopVoice = useCallback(() => { stopSteward(); setVoicePlaying(false); }, []);
  const previewVoice = useCallback((profile, recordingId) => {
    const c = latest.current.config;
    if (nightActive.current || c.nocturne?.sessionActive) { setNotice('Voice playback is paused during Nocturne.'); return false; }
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
      const runtime = nightRuntime.current;
      const repeat = runtime?.repeat ?? c.repeat;
      if (repeat === 'one') {
        const a = pair[active.current]; a.currentTime = 0;
        a.play().catch(() => { playingRef.current = false; update({ playing: false, blocked: true }); });
        return;
      }
      const queued = nextQueueTrack(queueRef.current, { repeat, loop: queueLoop.current });
      if (queued.id) {
        queueRef.current = queued.queue; update({ queue: queued.queue });
        if (!queued.queue.length && repeat !== 'all') queueLoop.current = [];
        if (queued.id !== p.track) play('single:' + queued.id, queued.id, false, { preserveRuntime: true });
        return;
      }
      const ids = playableIds(c, p.playlist);
      const settings = { ...c, shuffle: runtime?.shuffle ?? c.shuffle, repeat };
      const id = nextUnplayedId(ids, p.track, played.current, settings);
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
      if (a === pair[active.current]) update({ currentTime: Number.isFinite(a.currentTime) ? a.currentTime : 0,
        duration: Number.isFinite(a.duration) ? a.duration : 0,
        progress: Number.isFinite(a.duration) && a.duration > 0 ? Math.round(a.currentTime / a.duration * 100) : 0 });
    };
    pair[0].addEventListener('timeupdate', progress); pair[1].addEventListener('timeupdate', progress);
    pair[0].addEventListener('durationchange', progress); pair[1].addEventListener('durationchange', progress);
    return () => {
      pair.forEach(a => { a.removeEventListener('ended', ended); a.removeEventListener('timeupdate', progress); a.removeEventListener('durationchange', progress); a.pause(); a.removeAttribute('src'); a.load(); });
      cancelFade(); urls.current.forEach(url => URL.revokeObjectURL(url)); urls.current.clear();
    };
  }, [cancelFade, play, update]);
  useEffect(() => {
    if (config.nocturne?.sessionActive) nightActive.current = true;
    else if (!completionStarted.current) nightActive.current = false;
    const a = engines.current[active.current];
    if (!frame.current && stateRef.current.track) a.volume = volumeFor(stateRef.current.track);
    engines.current.forEach(el => { el.muted = config.muted || config.silent; });
    if (config.silent) pause();
    if (config.muted || config.silent || config.voice.silent || !config.voice.enabled) {
      if (config.muted || config.silent) engines.current.forEach(el => { el.volume = 0; });
      stopSteward();
    }
  }, [config.volume, config.musicVolume, config.nocturne?.volume, config.nocturne?.sessionActive, config.effectsVolume, config.muted, config.silent, config.tracks, config.voice.enabled, config.voice.silent, volumeFor, pause]);
  useEffect(() => {
    if (config.nocturne?.sessionActive) nightActive.current = true;
    if (config.nocturne?.sessionActive && nightRuntime.current) {
      const repeat = ['off','one','all'].includes(config.nocturne.repeat) ? config.nocturne.repeat : 'all';
      nightRuntime.current = { ...nightRuntime.current, shuffle: !!config.nocturne.shuffle, repeat };
      if (repeat === 'all') queueLoop.current = queueRef.current.length ? [...queueRef.current] : nightPlaybackIds(config, config.nocturne);
      else queueLoop.current = [];
    }
    if (!config.nocturne?.keepAwake && wakeLock.current) {
      try { wakeLock.current.release?.(); } catch {}
      wakeLock.current = null; update({ wakeLockStatus: 'off' });
    }
  }, [config.nocturne?.sessionActive, config.nocturne?.shuffle, config.nocturne?.repeat, config.nocturne?.keepAwake, update]);
  const previousSection = useRef(section);
  useEffect(() => {
    if (previousSection.current === section) return;
    previousSection.current = section;
    setNotice('');
    if (!ready) return;
    if (!nightActive.current) effect('navigation');
    const c = latest.current.config;
    if (!nightActive.current && c.autoSwitch && opted.current && playingRef.current && !manualPinned.current) {
      const list = playlistForSection(c, section);
      if (list && playableIds(c, list.id).length && list.id !== stateRef.current.playlist) play(list.id);
    }
  }, [section, ready, effect, play]);
  const playTrack = useCallback(id => { queueRef.current = []; queueLoop.current = []; update({ queue: [] }); return play('single:' + id, id, true); }, [play, update]);
  playTrackRef.current = playTrack;
  useEffect(() => {
    const current = getStorageUser();
    if (current === accountRef.current) return;
    accountRef.current = current;
    pause(); queueRef.current = []; queueLoop.current = []; history.current = []; manualPinned.current = false;
    nightActive.current = false; nightRuntime.current = null;
    try { wakeLock.current?.release?.(); } catch {} wakeLock.current = null;
    urls.current.forEach(url => { if (String(url).startsWith('blob:')) URL.revokeObjectURL(url); }); urls.current.clear();
    update({ track: '', playlist: '', queue: [], nightActive: false, nightRemaining: null, wakeLockStatus: 'off' });
  }, [config, ready, pause, update]);
  useEffect(() => {
    let timer, interval;
    const prefs = config.nocturne || {};
    if (!prefs.sessionActive) { nightActive.current = false; update({ nightActive: false, nightRemaining: null }); return undefined; }
    nightActive.current = true;
    const reconcile = () => {
      const remaining = prefs.activeUntil ? remainingNightTime(prefs.activeUntil, Date.now()) : null;
      update({ nightActive: true, nightRemaining: remaining });
      if (remaining === 0 && !completionStarted.current) endNightSession(true);
    };
    reconcile();
    if (prefs.activeUntil && !completionStarted.current) {
      const delay = Math.max(0, Math.min(2_147_000_000, Number(prefs.activeUntil) - Date.now()));
      timer = window.setTimeout(reconcile, delay);
      interval = window.setInterval(reconcile, 1000);
    }
    document.addEventListener('visibilitychange', reconcile);
    return () => { if (timer) clearTimeout(timer); if (interval) clearInterval(interval); document.removeEventListener('visibilitychange', reconcile); };
  }, [config.nocturne?.sessionActive, config.nocturne?.activeUntil, endNightSession, update]);
  useEffect(() => () => { try { wakeLock.current?.release?.(); } catch {} }, []);
  return { ...playback, notice, setNotice, voicePlaying, play, playTrack, playNow: playTrack, pause, stop, resume, skip, previous,
    seek, addToQueue, playNext, removeQueued, moveQueued, clearQueue, repeatTrack, setRepeat, toggleShuffle,
    beginNightSession, endNightSession: () => endNightSession(false), requestWakeLock, effect, speak, stopVoice, previewVoice };
}
