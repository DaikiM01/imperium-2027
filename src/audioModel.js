import { greetingPeriodFromHour } from './timeGreeting.js';

export const atmosphereProfiles = [
  { id: 'awakening', name: 'AWAKENING', description: 'Morning motivation', playlistId: 'awakening' },
  { id: 'trading', name: 'THE TRADING FLOOR', description: 'Electronic focus', playlistId: 'trading' },
  { id: 'inner', name: 'THE INNER MIND', description: 'Personal and trading journals', playlistId: 'personal-journal' },
  { id: 'stillness', name: 'STILLNESS', description: 'Meditation and reflection', playlistId: 'stillness' },
  { id: 'ambience', name: 'IMPERIUM AMBIENCE', description: 'Navigation and vision', playlistId: 'ambience' },
  { id: 'ascension', name: 'ASCENSION', description: 'Achievements and milestones', playlistId: 'ascension' },
];
export const audioSections = [
  'Overview', 'Goal pillars', 'Habits', 'The Forge', 'Trading zone', 'Infinite Sequence',
  'Personal journal', 'Trading journal', 'Reviews', 'Vision board', 'Achievements',
  'Philosophy', 'The Library', 'The Archetypes', 'The Mind of Tesla', 'Atmosphere',
];
const defaultMapping = {
  Overview: 'profile:awakening', 'Goal pillars': 'profile:ambience', Habits: 'profile:awakening', 'The Forge': 'vault-forge',
  'Trading zone': 'profile:trading', 'Infinite Sequence': 'profile:trading',
  'Personal journal': 'personal-journal', 'Trading journal': 'trading-journal',
  Reviews: 'profile:stillness', 'Vision board': 'profile:ambience', Achievements: 'profile:ascension',
  Philosophy: 'profile:stillness', 'The Library': 'profile:stillness', 'The Archetypes': 'profile:ambience',
  'The Mind of Tesla': 'profile:stillness', Atmosphere: 'profile:ambience',
};
export const greetings = {
  hello: 'Hello, Master.',
  welcome: 'Welcome back, Master.',
  morning: 'Good morning, Master.',
  afternoon: 'Good afternoon, Master.',
  evening: 'Good evening, Master.',
  night: 'Good night, Master.',
  objectives: 'Your objectives await.',
  completed: 'All daily objectives completed. Excellent work, Master.',
  review: 'Welcome back, Master. Let us review the day.',
  milestone: 'Another milestone accomplished, Master.',
  weekly: 'Your weekly report is ready, Master.',
};
// Labels are supplied by the user. No recordings or links are inferred.
export const catalogLabels = [
  'Two — Faced Purc', 'Mist — EsDeekid', 'Hier encore — Charles Aznavour',
  '24 songs — xtcash', 'Lovesong — Adele', 'What if — notdavid',
  'Talk to you — ANOTR', 'On 2nite — Silva', 'Patch — Baseline / Club',
  'Moonlight Sonata', 'Floating in Reverie', 'Requiem in D minor',
  'Swan Lake Suite', 'Second Waltz', 'Не виновен//привет милый — Skilluuu',
];
function catalogTracks() {
  return catalogLabels.map((name, i) => ({
    id: 'catalog-' + (i + 1), name, volume: 100, hasFile: false,
    favorite: false, tags: [], links: [],
  }));
}
export const isPlayable = track => Boolean(track && (track.hasFile !== false || track.storagePath || track.cloudPath || track.sharedStoragePath));
export function playableIds(config, playlistId) {
  if (playlistId?.startsWith('single:')) {
    const id = playlistId.slice(7);
    return isPlayable(config.tracks.find(t => t.id === id)) ? [id] : [];
  }
  const ids = config.playlists.find(p => p.id === playlistId)?.trackIds || [];
  return ids.filter(id => isPlayable(config.tracks.find(t => t.id === id)));
}
export function assignSectionTrack(config, section, trackId, assigned) {
  const existing = playlistForSection(config, section);
  const id = 'section:' + section;
  const ids = existing?.trackIds || [];
  const trackIds = assigned ? [...new Set([...ids, trackId])] : ids.filter(t => t !== trackId);
  const list = { id, name: section + ' · Section playlist', trackIds };
  return { ...config, playlists: [...config.playlists.filter(p => p.id !== id), list],
    sectionPlaylists: { ...config.sectionPlaylists, [section]: id } };
}
export function supportedMusicLink(value) {
  try {
    const url = new URL(value);
    const hosts = ['open.spotify.com', 'music.apple.com', 'youtube.com', 'www.youtube.com', 'youtu.be',
      'music.youtube.com', 'soundcloud.com', 'www.soundcloud.com', 'www.deezer.com', 'deezer.com', 'bandcamp.com'];
    return ['https:', 'http:'].includes(url.protocol) && (hosts.includes(url.hostname) || url.hostname.endsWith('.bandcamp.com'))
      ? url.href : null;
  } catch { return null; }
}
export function defaultAudio() {
  return {
    catalogVersion: 1, tracks: catalogTracks(), hiddenSharedTrackIds: [],
    playlists: [
      ...atmosphereProfiles.map(p => ({ id: p.playlistId, name: p.id === 'inner' ? 'Inner Mind · Personal journal' : p.name, trackIds: [] })),
      { id: 'trading-journal', name: 'Inner Mind · Trading journal', trackIds: [] },
      { id: 'vault-trading', name: 'Trading', trackIds: [] },
      { id: 'vault-focus', name: 'Focus', trackIds: [] },
      { id: 'vault-journaling', name: 'Journaling', trackIds: [] },
      { id: 'vault-meditation', name: 'Meditation', trackIds: [] },
      { id: 'vault-morning', name: 'Morning Routine', trackIds: [] },
      { id: 'vault-motivation', name: 'Motivation', trackIds: [] },
      { id: 'vault-night', name: 'Night', trackIds: [] },
      { id: 'vault-forge', name: 'THE FORGE · Training', trackIds: [] },
    ],
    profilePlaylists: Object.fromEntries(atmosphereProfiles.map(p => [p.id, p.playlistId])),
    sectionPlaylists: { ...defaultMapping },
    volume: 60, musicVolume: 100, effectsVolume: 75, muted: false, silent: false,
    autoSwitch: false, shuffle: false, repeat: 'off', crossfade: true,
    navigationEffects: false, achievementEffects: false, navigationTrack: '', achievementTrack: '',
    nocturne: { source: 'playlist', playlistId: 'vault-night', trackIds: [], volume: 24,
      shuffle: false, repeat: 'all', durationMinutes: 60, fadeEnabled: true, fadeSeconds: 30,
      display: 'none', keepAwake: false, allNight: false, sessionActive: false, activeUntil: null,
      lastSessionStatus: '', lastSessionEndedAt: null },
    voice: { enabled: false, volume: 65, rate: .92, greeting: 'welcome', intro: false,
      profile: 'masculine', deviceVoices: { masculine: '', feminine: '' }, frequency: 'session', milestones: false, weekly: false,
      trigger: 'entry', recordings: { masculine: '', feminine: '' }, cloudRecordings: { masculine: '', feminine: '' },
      bank: { masculine: [], feminine: [] }, rotationMode: 'daily', rotationState: {}, fixedRecordingIds: { masculine: '', feminine: '' }, rememberChoice: false, silent: false,
      timeGreetings: { morning: 'morning', afternoon: 'welcome', evening: 'review', night: 'night' } },
  };
}
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function normalizeRecordId(rawId, prefix, index, used) {
  const base = rawId === null || rawId === undefined || String(rawId).trim() === '' ? `${prefix}-${index + 1}` : String(rawId);
  let id = base, suffix = 1;
  while (used.has(id)) id = `${base}-${suffix++}`;
  used.add(id);
  return id;
}
function normalizeAudioTracks(value) {
  if (!Array.isArray(value)) return null;
  const used = new Set();
  return value.map((raw, index) => {
    const track = isRecord(raw) ? raw : { legacyValue: raw };
    const id = normalizeRecordId(track.id, 'legacy-track', index, used);
    const rawVolume = Number(track.volume);
    return {
      ...track,
      id,
      name: typeof track.name === 'string' ? track.name : typeof track.title === 'string' ? track.title : `Untitled track ${index + 1}`,
      artist: typeof track.artist === 'string' ? track.artist : '',
      favorite: Boolean(track.favorite),
      tags: Array.isArray(track.tags) ? track.tags.filter(tag => typeof tag === 'string') : [],
      links: Array.isArray(track.links) ? track.links.filter(link => typeof link === 'string') : [],
      volume: Number.isFinite(rawVolume) ? Math.max(0, Math.min(100, rawVolume)) : 100,
      peaks: Array.isArray(track.peaks) ? track.peaks.filter(peak => Number.isFinite(Number(peak))).map(Number) : undefined,
    };
  });
}
function normalizeAudioPlaylists(value) {
  if (!Array.isArray(value)) return null;
  const used = new Set();
  return value.map((raw, index) => {
    const playlist = isRecord(raw) ? raw : { legacyValue: raw };
    const rawTrackIds = Array.isArray(playlist.trackIds) ? playlist.trackIds
      : Array.isArray(playlist.tracks) ? playlist.tracks
        : typeof playlist.trackIds === 'string' && playlist.trackIds ? [playlist.trackIds] : [];
    const trackIds = rawTrackIds.map(track => isRecord(track) ? track.id : track)
      .filter(trackId => typeof trackId === 'string' || typeof trackId === 'number')
      .map(String);
    return {
      ...playlist,
      id: normalizeRecordId(playlist.id, 'legacy-playlist', index, used),
      name: typeof playlist.name === 'string' ? playlist.name : typeof raw === 'string' ? raw : `Playlist ${index + 1}`,
      trackIds: [...new Set(trackIds)],
    };
  });
}
function normalizeVoiceEntries(value) {
  if (!Array.isArray(value)) return [];
  const used = new Set();
  return value.filter(isRecord).map((raw, index) => {
    const id = normalizeRecordId(raw.id, 'voice-recording', index, used);
    return {
      ...raw,
      id,
      name: String(raw.name || `Recording ${index + 1}`).trim() || `Recording ${index + 1}`,
      transcript: typeof raw.transcript === 'string' ? raw.transcript : '',
      audioId: String(raw.audioId || raw.fileId || ''),
      cloudPath: String(raw.cloudPath || ''),
      favorite: Boolean(raw.favorite),
      enabled: raw.enabled !== false,
      order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : index,
      createdAt: String(raw.createdAt || ''),
      legacy: Boolean(raw.legacy),
    };
  }).sort((a, b) => a.order - b.order);
}

function normalizeVoiceBank(value, recordings) {
  const source = isRecord(value) ? value : {};
  const bank = { masculine: normalizeVoiceEntries(source.masculine), feminine: normalizeVoiceEntries(source.feminine) };
  // Keep legacy single-recording uploads available in the editable bank without
  // moving or deleting their IndexedDB file.
  for (const profile of ['masculine', 'feminine']) {
    const audioId = String(recordings?.[profile] || '');
    if (audioId && !bank[profile].some(entry => entry.audioId === audioId)) {
      bank[profile].push({ id: `legacy-greeting-${profile}`, name: 'Existing welcome recording', transcript: '', audioId,
        cloudPath: '', favorite: false, enabled: true, order: bank[profile].length, createdAt: '', legacy: true });
    }
  }
  return bank;
}

export function localCalendarDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function upsertStewardRecording(voice = {}, profile, entry) {
  if (!['masculine', 'feminine'].includes(profile) || !isRecord(entry)) return voice;
  const bank = isRecord(voice.bank) ? voice.bank : {};
  const current = normalizeVoiceEntries(bank[profile]);
  const exists = current.some(item => item.id === entry.id);
  const next = exists ? current.map(item => item.id === entry.id ? { ...item, ...entry } : item)
    : [...current, { ...entry, order: current.length }];
  return { ...voice, bank: { ...bank, [profile]: next.map((item, order) => ({ ...item, order })) } };
}

export function deleteStewardRecording(voice = {}, profile, id) {
  if (!['masculine', 'feminine'].includes(profile)) return voice;
  const bank = isRecord(voice.bank) ? voice.bank : {};
  const current = normalizeVoiceEntries(bank[profile]);
  const entry = current.find(item => item.id === id);
  if (!entry) return voice;
  return { ...voice, bank: { ...bank, [profile]: current.filter(item => item.id !== id).map((item, order) => ({ ...item, order })) },
    recordings: entry.audioId && voice.recordings?.[profile] === entry.audioId ? { ...voice.recordings, [profile]: '' } : voice.recordings };
}

export function moveStewardRecording(voice = {}, profile, id, offset) {
  if (!['masculine', 'feminine'].includes(profile) || !Number.isInteger(offset)) return voice;
  const bank = isRecord(voice.bank) ? voice.bank : {};
  const current = normalizeVoiceEntries(bank[profile]);
  const index = current.findIndex(item => item.id === id), target = index + offset;
  if (index < 0 || target < 0 || target >= current.length) return voice;
  [current[index], current[target]] = [current[target], current[index]];
  return { ...voice, bank: { ...bank, [profile]: current.map((item, order) => ({ ...item, order })) } };
}

export function selectStewardRecording(voice = {}, profile = 'masculine', dateKey = localCalendarDay(), randomValue = Math.random()) {
  const bank = isRecord(voice.bank) ? voice.bank : {};
  const records = normalizeVoiceEntries(bank[profile]);
  const eligible = records.filter(item => item.enabled && (item.audioId || item.cloudPath));
  if (!eligible.length) return { recording: null, rotationState: voice.rotationState || {} };
  const mode = ['daily', 'random', 'fixed'].includes(voice.rotationMode) ? voice.rotationMode : 'daily';
  const state = isRecord(voice.rotationState) ? voice.rotationState : {};
  const previous = isRecord(state[profile]) ? state[profile] : {};
  let recording;
  if (mode === 'fixed') {
    const fixedId = isRecord(voice.fixedRecordingIds) ? voice.fixedRecordingIds[profile] : '';
    const favorites = eligible.filter(item => item.favorite);
    recording = favorites.find(item => item.id === fixedId) || favorites[0] || null;
    if (!recording) return { recording: null, rotationState: state };
  } else if (mode === 'daily' && previous.date === dateKey) {
    recording = eligible.find(item => item.id === previous.recordingId) || null;
  }
  if (!recording) {
    let pool = eligible;
    if (eligible.length > 1 && previous.recordingId) {
      const withoutPrevious = eligible.filter(item => item.id !== previous.recordingId);
      if (withoutPrevious.length) pool = withoutPrevious;
    }
    let index;
    if (mode === 'daily') {
      const source = `${profile}:${dateKey}`;
      let hash = 2166136261;
      for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
      index = (hash >>> 0) % pool.length;
    } else {
      const value = Number.isFinite(Number(randomValue)) ? Math.max(0, Math.min(.999999999, Number(randomValue))) : 0;
      index = Math.floor(value * pool.length);
    }
    recording = pool[index] || pool[0];
  }
  const nextState = { ...state, [profile]: { date: dateKey, recordingId: recording.id } };
  return { recording, rotationState: nextState };
}

export function normalizeAudio(value) {
  const base = defaultAudio();
  const source = isRecord(value) ? value : {};
  const storedTracks = normalizeAudioTracks(source.tracks);
  const tracks = storedTracks === null ? base.tracks : source.catalogVersion ? storedTracks
    : [...storedTracks, ...base.tracks.filter(track => !storedTracks.some(old => old.id === track.id))];
  const storedPlaylists = normalizeAudioPlaylists(source.playlists);
  const hasVersionedPlaylistList = storedPlaylists !== null && Number(source.catalogVersion) >= 1;
  const deletedPlaylistIds = new Set(Array.isArray(source.deletedPlaylistIds) ? source.deletedPlaylistIds.filter(id => typeof id === 'string') : []);
  const requestedRestoreIds = new Set(Array.isArray(source.restoredPlaylistIds) ? source.restoredPlaylistIds.filter(id => typeof id === 'string' && id) : []);
  // Catalog v1 persisted the full built-in playlist list. An omitted built-in
  // ID from that version therefore means it was intentionally removed.
  if (hasVersionedPlaylistList) {
    const storedIds = new Set(storedPlaylists.map(playlist => playlist.id));
    for (const playlist of base.playlists) if (!storedIds.has(playlist.id)) deletedPlaylistIds.add(playlist.id);
    // Only a deliberate restore request paired with that same playlist record
    // can clear one tombstone. Other deleted defaults and custom playlists stay
    // deleted, even when normalizing old snapshots.
    for (const id of requestedRestoreIds) if (storedIds.has(id) && deletedPlaylistIds.has(id)) deletedPlaylistIds.delete(id);
  }
  const restoredPlaylistIds = storedPlaylists === null ? [] : [...requestedRestoreIds]
    .filter(id => storedPlaylists.some(playlist => playlist.id === id));
  const playlists = (storedPlaylists === null ? base.playlists : hasVersionedPlaylistList ? storedPlaylists
    : [...storedPlaylists, ...base.playlists.filter(playlist => !storedPlaylists.some(existing => existing.id === playlist.id))])
    .filter(playlist => !deletedPlaylistIds.has(playlist.id));
  const inputVoice = isRecord(source.voice) ? source.voice : {};
  const inputDeviceVoices = isRecord(inputVoice.deviceVoices) ? inputVoice.deviceVoices : {};
  const inputRecordings = isRecord(inputVoice.recordings) ? inputVoice.recordings : {};
  const inputCloudRecordings = isRecord(inputVoice.cloudRecordings) ? inputVoice.cloudRecordings : {};
  const inputTimeGreetings = isRecord(inputVoice.timeGreetings) ? inputVoice.timeGreetings : {};
  const inputRotationState = isRecord(inputVoice.rotationState) ? inputVoice.rotationState : {};
  const inputFixedRecordingIds = isRecord(inputVoice.fixedRecordingIds) ? inputVoice.fixedRecordingIds : {};
  const inputBank = isRecord(inputVoice.bank) ? inputVoice.bank : {};
  const profilePlaylists = isRecord(source.profilePlaylists) ? source.profilePlaylists : {};
  const sectionPlaylists = isRecord(source.sectionPlaylists) ? source.sectionPlaylists : {};
  const inputNocturne = isRecord(source.nocturne) ? source.nocturne : {};
  const nocturneMinutes = Number(inputNocturne.durationMinutes);
  const nocturneFadeSeconds = Number(inputNocturne.fadeSeconds);
  return { ...base, ...source, voice: { ...base.voice, ...inputVoice,
    deviceVoices: { ...base.voice.deviceVoices, ...inputDeviceVoices },
    recordings: { ...base.voice.recordings, ...inputRecordings },
    cloudRecordings: { ...base.voice.cloudRecordings, ...inputCloudRecordings },
    bank: normalizeVoiceBank(inputBank, { ...base.voice.recordings, ...inputRecordings }),
    rotationState: { ...base.voice.rotationState, ...inputRotationState },
    fixedRecordingIds: { ...base.voice.fixedRecordingIds, ...inputFixedRecordingIds },
    timeGreetings: { ...base.voice.timeGreetings, ...inputTimeGreetings } },
    catalogVersion: 2, tracks, playlists, deletedPlaylistIds: [...deletedPlaylistIds],
    restoredPlaylistIds: restoredPlaylistIds.length ? restoredPlaylistIds : undefined,
    profilePlaylists: { ...base.profilePlaylists, ...profilePlaylists },
    sectionPlaylists: { ...base.sectionPlaylists, ...sectionPlaylists },
    nocturne: { ...base.nocturne, ...inputNocturne,
      source: ['playlist','selected','favorites'].includes(inputNocturne.source) ? inputNocturne.source : base.nocturne.source,
      playlistId: typeof inputNocturne.playlistId === 'string' ? inputNocturne.playlistId : base.nocturne.playlistId,
      trackIds: Array.isArray(inputNocturne.trackIds) ? [...new Set(inputNocturne.trackIds.filter(id => typeof id === 'string'))] : [],
      volume: Number.isFinite(Number(inputNocturne.volume)) ? Math.max(0, Math.min(100, Number(inputNocturne.volume))) : base.nocturne.volume,
      shuffle: Boolean(inputNocturne.shuffle),
      repeat: ['off','one','all'].includes(inputNocturne.repeat) ? inputNocturne.repeat : base.nocturne.repeat,
      durationMinutes: Number.isFinite(nocturneMinutes) ? Math.max(1, Math.min(720, nocturneMinutes)) : base.nocturne.durationMinutes,
      fadeEnabled: inputNocturne.fadeEnabled !== false,
      fadeSeconds: Number.isFinite(nocturneFadeSeconds) ? Math.max(0, Math.min(600, nocturneFadeSeconds)) : base.nocturne.fadeSeconds,
      display: ['none','celestial','blackout'].includes(inputNocturne.display) ? inputNocturne.display : base.nocturne.display,
      keepAwake: Boolean(inputNocturne.keepAwake),
      allNight: Boolean(inputNocturne.allNight),
      sessionActive: Boolean(inputNocturne.sessionActive),
      activeUntil: Number.isFinite(Number(inputNocturne.activeUntil)) && Number(inputNocturne.activeUntil) > 0 ? Number(inputNocturne.activeUntil) : null,
      lastSessionStatus: ['completed','ended','active'].includes(inputNocturne.lastSessionStatus) ? inputNocturne.lastSessionStatus : '',
      lastSessionEndedAt: Number.isFinite(Number(inputNocturne.lastSessionEndedAt)) && Number(inputNocturne.lastSessionEndedAt) > 0 ? Number(inputNocturne.lastSessionEndedAt) : null } };
}
export function createPlaylist(config, name, id) {
  const playlists = Array.isArray(config?.playlists) ? config.playlists : [];
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || !id || playlists.some(playlist => playlist.id === id) || (config?.deletedPlaylistIds || []).includes(id)) return config;
  return { ...config, playlists: [...playlists, { id, name: cleanName, trackIds: [] }] };
}
export function renamePlaylist(config, id, name) {
  const playlists = Array.isArray(config?.playlists) ? config.playlists : [];
  if (!playlists.some(playlist => playlist.id === id)) return config;
  return { ...config, playlists: playlists.map(playlist => playlist.id === id ? { ...playlist, name: String(name ?? '') } : playlist) };
}
export function updatePlaylistMetadata(config, id, patch = {}) {
  const playlists = Array.isArray(config?.playlists) ? config.playlists : [];
  const current = playlists.find(playlist => playlist.id === id);
  if (!current || !isRecord(patch)) return config;
  const next = { ...current };
  if (Object.hasOwn(patch, 'name')) {
    const name = typeof patch.name === 'string' ? patch.name.trim() : '';
    if (!name) return config;
    next.name = name.slice(0, 120);
  }
  if (Object.hasOwn(patch, 'description')) next.description = typeof patch.description === 'string' ? patch.description.slice(0, 1200) : '';
  if (Object.hasOwn(patch, 'cover')) next.cover = typeof patch.cover === 'string' ? patch.cover : '';
  return { ...config, playlists: playlists.map(playlist => playlist.id === id ? next : playlist) };
}
export function duplicatePlaylist(config, id, newId) {
  const playlists = Array.isArray(config?.playlists) ? config.playlists : [];
  const source = playlists.find(playlist => playlist.id === id);
  if (!source || !newId || playlists.some(playlist => playlist.id === newId) || (config.deletedPlaylistIds || []).includes(newId)) return config;
  return { ...config, playlists: [...playlists, { ...source, id: newId, name: `${source.name} · copy`, trackIds: [...(source.trackIds || [])] }] };
}
export function movePlaylist(config, id, offset) {
  const playlists = Array.isArray(config?.playlists) ? [...config.playlists] : [];
  const index = playlists.findIndex(playlist => playlist.id === id), target = index + offset;
  if (!Number.isInteger(offset) || index < 0 || target < 0 || target >= playlists.length) return config;
  [playlists[index], playlists[target]] = [playlists[target], playlists[index]];
  return { ...config, playlists };
}
export function deletePlaylist(config, id) {
  const playlists = Array.isArray(config?.playlists) ? config.playlists : [];
  if (!playlists.some(playlist => playlist.id === id)) return config;
  const remaining = playlists.filter(playlist => playlist.id !== id), fallback = remaining[0]?.id || '';
  const profilePlaylists = Object.fromEntries(Object.entries(isRecord(config.profilePlaylists) ? config.profilePlaylists : {})
    .map(([profile, playlistId]) => [profile, playlistId === id ? fallback : playlistId]));
  const sectionPlaylists = Object.fromEntries(Object.entries(isRecord(config.sectionPlaylists) ? config.sectionPlaylists : {})
    .map(([section, playlistId]) => [section, playlistId === id ? (fallback || 'profile:ambience') : playlistId]));
  return { ...config, playlists: remaining, profilePlaylists, sectionPlaylists,
    deletedPlaylistIds: [...new Set([...(Array.isArray(config.deletedPlaylistIds) ? config.deletedPlaylistIds.filter(value => typeof value === 'string') : []), id])] };
}
export function restoreDeletedPlaylist(config, playlist) {
  if (!isRecord(playlist) || typeof playlist.id !== 'string' || !playlist.id.trim()) return config;
  const normalized = normalizeAudio(config);
  const id = playlist.id.trim();
  if (!normalized.deletedPlaylistIds.includes(id) || normalized.playlists.some(item => item.id === id)) return config;
  const restored = normalizeAudioPlaylists([playlist])?.[0];
  if (!restored || restored.id !== id) return config;
  return { ...normalized, playlists: [...normalized.playlists, restored],
    restoredPlaylistIds: [...new Set([...(normalized.restoredPlaylistIds || []), id])] };
}
export function setPlaylistTrack(config, playlistId, trackId, included) {
  const playlists = Array.isArray(config?.playlists) ? config.playlists : [];
  if (!playlists.some(playlist => playlist.id === playlistId)) return config;
  return { ...config, playlists: playlists.map(playlist => {
    if (playlist.id !== playlistId) return playlist;
    const trackIds = Array.isArray(playlist.trackIds) ? playlist.trackIds : [];
    return { ...playlist, trackIds: included ? [...new Set([...trackIds, trackId])] : trackIds.filter(id => id !== trackId) };
  }) };
}
export function movePlaylistTrack(config, playlistId, trackId, offset) {
  const playlists = Array.isArray(config?.playlists) ? config.playlists : [];
  let moved = false;
  const next = playlists.map(playlist => {
    if (playlist.id !== playlistId || !Array.isArray(playlist.trackIds)) return playlist;
    const trackIds = [...playlist.trackIds], index = trackIds.indexOf(trackId), target = index + offset;
    if (!Number.isInteger(offset) || index < 0 || target < 0 || target >= trackIds.length) return playlist;
    [trackIds[index], trackIds[target]] = [trackIds[target], trackIds[index]];
    moved = true;
    return { ...playlist, trackIds };
  });
  return moved ? { ...config, playlists: next } : config;
}
export function playlistForSection(config, section) {
  const selection = config.sectionPlaylists[section] || 'profile:ambience';
  const id = selection.startsWith('profile:') ? config.profilePlaylists[selection.slice(8)] : selection;
  return config.playlists.find(p => p.id === id);
}
export function nextTrackId(ids, current, { shuffle = false, repeat = 'off' } = {}, random = Math.random) {
  if (!ids.length) return null;
  if (repeat === 'one' && ids.includes(current)) return current;
  if (shuffle && ids.length > 1) {
    const candidates = ids.filter(id => id !== current);
    return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
  }
  const index = ids.indexOf(current);
  return ids[(index + 1) % ids.length];
}
export function greetingFor(config, context = 'welcome', hour = new Date().getHours()) {
  if (context === 'milestone' || context === 'weekly') return greetings[context];
  if (config.greeting === 'time') {
    const period = greetingPeriodFromHour(hour);
    return greetings[config.timeGreetings?.[period]] || greetings.welcome;
  }
  return greetings[config.greeting] || greetings.welcome;
}
// Calling play before awaiting preserves the browser's user-activation gesture.
export async function attemptPlayback(media) {
  try { await media.play(); return 'playing'; }
  catch (error) { return error?.name === 'NotAllowedError' ? 'blocked' : 'error'; }
}
export function nextUnplayedId(ids, current, played, config = {}) {
  if (config.repeat === 'one' && ids.includes(current)) return current;
  if (!config.shuffle) {
    if (ids.at(-1) === current && config.repeat !== 'all') return null;
    return nextTrackId(ids, current);
  }
  let candidates = ids.filter(id => !played.includes(id));
  if (!candidates.length && config.repeat === 'all') candidates = ids.filter(id => id !== current);
  if (!candidates.length) return config.repeat === 'all' ? current : null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}
