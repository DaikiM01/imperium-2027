export const atmosphereProfiles = [
  { id: 'awakening', name: 'AWAKENING', description: 'Morning motivation', playlistId: 'awakening' },
  { id: 'trading', name: 'THE TRADING FLOOR', description: 'Electronic focus', playlistId: 'trading' },
  { id: 'inner', name: 'THE INNER MIND', description: 'Personal and trading journals', playlistId: 'personal-journal' },
  { id: 'stillness', name: 'STILLNESS', description: 'Meditation and reflection', playlistId: 'stillness' },
  { id: 'ambience', name: 'IMPERIUM AMBIENCE', description: 'Navigation and vision', playlistId: 'ambience' },
  { id: 'ascension', name: 'ASCENSION', description: 'Achievements and milestones', playlistId: 'ascension' },
];
export const audioSections = [
  'Overview', 'Goal pillars', 'Habits', 'Trading zone', 'Infinite Sequence',
  'Personal journal', 'Trading journal', 'Reviews', 'Vision board', 'Achievements',
  'Philosophy', 'The Library', 'The Archetypes', 'The Mind of Tesla', 'Atmosphere',
];
const defaultMapping = {
  Overview: 'profile:awakening', 'Goal pillars': 'profile:ambience', Habits: 'profile:awakening',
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
export const isPlayable = track => Boolean(track && (track.hasFile !== false || track.storagePath && track.cloudSyncedAt));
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
    catalogVersion: 1, tracks: catalogTracks(),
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
    ],
    profilePlaylists: Object.fromEntries(atmosphereProfiles.map(p => [p.id, p.playlistId])),
    sectionPlaylists: { ...defaultMapping },
    volume: 60, musicVolume: 100, effectsVolume: 75, muted: false, silent: false,
    autoSwitch: false, shuffle: false, repeat: 'off', crossfade: true,
    navigationEffects: false, achievementEffects: false, navigationTrack: '', achievementTrack: '',
    voice: { enabled: false, volume: 65, rate: .92, greeting: 'welcome', intro: false,
      profile: 'masculine', deviceVoices: { masculine: '', feminine: '' }, frequency: 'session', milestones: false, weekly: false,
      trigger: 'entry', recordings: { masculine: '', feminine: '' }, cloudRecordings: { masculine: '', feminine: '' },
      timeGreetings: { morning: 'morning', afternoon: 'welcome', evening: 'review' } },
  };
}
export function normalizeAudio(value) {
  const base = defaultAudio();
  const tracks = value?.tracks || [];
  const migrated = value && !value.catalogVersion
    ? [...tracks, ...base.tracks.filter(t => !tracks.some(old => old.id === t.id))] : value ? tracks : base.tracks;
  return { ...base, ...value, voice: { ...base.voice, ...value?.voice,
    deviceVoices: { ...base.voice.deviceVoices, ...value?.voice?.deviceVoices },
    recordings: { ...base.voice.recordings, ...value?.voice?.recordings },
    cloudRecordings: { ...base.voice.cloudRecordings, ...value?.voice?.cloudRecordings },
    timeGreetings: { ...base.voice.timeGreetings, ...value?.voice?.timeGreetings } },
    catalogVersion: 1, tracks: migrated,
    playlists: value?.playlists ? [...value.playlists, ...base.playlists.filter(p => !value.playlists.some(existing => existing.id === p.id))] : base.playlists,
    profilePlaylists: { ...base.profilePlaylists, ...value?.profilePlaylists },
    sectionPlaylists: { ...base.sectionPlaylists, ...value?.sectionPlaylists } };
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
    const period = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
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
