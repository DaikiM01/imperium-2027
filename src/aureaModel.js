const modes = ['cinematic', 'minimal', 'instant', 'disabled'];
const codeScopes = ['all', 'selected', 'favorites'];
const rotationMethods = ['random', 'sequential', 'manual', 'fixed'];
const voiceModes = ['ask', 'steward', 'oracle', 'random', 'fixed-recording', 'silent'];
const historyStatuses = ['started', 'revealed', 'completed', 'skipped'];
const daySet = new Set([0, 1, 2, 3, 4, 5, 6]);
const validTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
const uniqStrings = values => [...new Set((Array.isArray(values) ? values : []).filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
const bounded = (value, fallback, min, max) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;

export const defaultAureaConfig = Object.freeze({
  version: 1,
  enabled: false,
  mode: 'cinematic',
  autoLaunchOnOpen: true,
  morningTime: '08:00',
  days: [0, 1, 2, 3, 4, 5, 6],
  timezoneMode: 'device',
  timezone: '',
  lateBehavior: 'first-open',
  lateCutoff: '12:00',
  greetingMode: 'dynamic',
  greetingText: '',
  accountTitle: '',
  introduction: 'A new campaign begins.',
  closing: 'Begin with intention.',
  selectionScope: 'all',
  rotationMethod: 'random',
  eligibleCodeIds: [],
  favoriteCodeIds: [],
  fixedCodeId: '',
  manualCodeId: '',
  showDescription: true,
  showAttribution: true,
  showDateTime: true,
  modeDurationMs: 3500,
  animationIntensity: 'subtle',
  emblemPresentation: 'sequence-and-identity',
  typography: 'serif',
  voiceMode: 'ask',
  voiceProfile: 'masculine',
  fixedRecordingId: '',
  fixedRecordingProfile: 'masculine',
  voiceVolume: 80,
  defaultDestination: 'Overview',
  replayAllowed: true,
  notification: {
    enabled: false,
    time: '08:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    wording: 'Your daily ritual is ready.',
    includeCode: false,
    privacy: 'discreet',
    quietStart: '22:00',
    quietEnd: '07:00',
    timezoneMode: 'ritual',
    timezone: '',
    deviceOnly: false,
  },
  dailySelection: null,
  history: [],
});

function cleanTime(value, fallback) { return validTime(value) ? value : fallback; }
function cleanDays(value) {
  const days = [...new Set((Array.isArray(value) ? value : []).map(Number).filter(day => daySet.has(day)))].sort((a, b) => a - b);
  return days.length ? days : [...defaultAureaConfig.days];
}
function validTimeZone(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try { new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }); return value.trim(); }
  catch { return ''; }
}
function normalizeSnapshot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const quote = String(value.quote || '').trim();
  if (!quote) return null;
  return { ...value, id: String(value.id || ''), title: String(value.title || ''), quote,
    description: String(value.description || ''), author: String(value.author || '') };
}
export function normalizeAureaConfig(value, deviceTimeZone = '') {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const incomingNotification = source.notification && typeof source.notification === 'object' ? source.notification : {};
  const incomingSelection = source.dailySelection && typeof source.dailySelection === 'object' ? source.dailySelection : null;
  const historyByDay = new Map();
  for (const item of Array.isArray(source.history) ? source.history : []) {
    if (!item || typeof item !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.dayKey || '')) || !historyStatuses.includes(item.status)) continue;
    historyByDay.set(String(item.dayKey), { ...item, dayKey: String(item.dayKey), codeId: String(item.codeId || ''),
      snapshot: normalizeSnapshot(item.snapshot), at: String(item.at || '') });
  }
  const selectedMode = modes.includes(source.mode) ? source.mode : defaultAureaConfig.mode;
  const notification = { ...defaultAureaConfig.notification, ...incomingNotification,
    enabled: incomingNotification.enabled === true,
    time: cleanTime(incomingNotification.time, defaultAureaConfig.notification.time),
    days: cleanDays(incomingNotification.days ?? defaultAureaConfig.notification.days),
    wording: String(incomingNotification.wording || defaultAureaConfig.notification.wording).slice(0, 160),
    includeCode: incomingNotification.includeCode === true,
    privacy: incomingNotification.privacy === 'full' ? 'full' : 'discreet',
    quietStart: cleanTime(incomingNotification.quietStart, defaultAureaConfig.notification.quietStart),
    quietEnd: cleanTime(incomingNotification.quietEnd, defaultAureaConfig.notification.quietEnd),
    timezoneMode: ['ritual','device','fixed'].includes(incomingNotification.timezoneMode) ? incomingNotification.timezoneMode : 'ritual',
    timezone: validTimeZone(incomingNotification.timezone) || '',
    deviceOnly: incomingNotification.deviceOnly === true,
  };
  const dailySelection = incomingSelection && /^\d{4}-\d{2}-\d{2}$/.test(String(incomingSelection.dayKey || '')) ? {
    ...incomingSelection,
    dayKey: String(incomingSelection.dayKey),
    codeId: String(incomingSelection.codeId || ''),
    snapshot: normalizeSnapshot(incomingSelection.snapshot),
    method: rotationMethods.includes(incomingSelection.method) ? incomingSelection.method : 'random',
    cycleKey: String(incomingSelection.cycleKey || ''),
    cyclePosition: Number.isInteger(incomingSelection.cyclePosition) ? incomingSelection.cyclePosition : 0,
    selectedAt: String(incomingSelection.selectedAt || ''),
    revealedAt: String(incomingSelection.revealedAt || ''),
    provisional: incomingSelection.provisional === true,
  } : null;
  return {
    ...defaultAureaConfig,
    ...source,
    version: 1,
    enabled: source.enabled === true,
    mode: selectedMode,
    autoLaunchOnOpen: source.autoLaunchOnOpen !== false,
    morningTime: cleanTime(source.morningTime, defaultAureaConfig.morningTime),
    days: cleanDays(source.days ?? defaultAureaConfig.days),
    timezoneMode: source.timezoneMode === 'fixed' ? 'fixed' : 'device',
    timezone: validTimeZone(source.timezone) || validTimeZone(deviceTimeZone) || '',
    lateBehavior: source.lateBehavior === 'skip' ? 'skip' : 'first-open',
    lateCutoff: cleanTime(source.lateCutoff, defaultAureaConfig.lateCutoff),
    greetingMode: source.greetingMode === 'custom' ? 'custom' : 'dynamic',
    greetingText: String(source.greetingText || '').slice(0, 120),
    accountTitle: String(source.accountTitle || '').slice(0, 48),
    introduction: String(source.introduction ?? defaultAureaConfig.introduction).slice(0, 200),
    closing: String(source.closing ?? defaultAureaConfig.closing).slice(0, 160),
    selectionScope: codeScopes.includes(source.selectionScope) ? source.selectionScope : 'all',
    rotationMethod: rotationMethods.includes(source.rotationMethod) ? source.rotationMethod : 'random',
    eligibleCodeIds: uniqStrings(source.eligibleCodeIds),
    favoriteCodeIds: uniqStrings(source.favoriteCodeIds),
    fixedCodeId: String(source.fixedCodeId || ''),
    manualCodeId: String(source.manualCodeId || ''),
    showDescription: source.showDescription !== false,
    showAttribution: source.showAttribution !== false,
    showDateTime: source.showDateTime !== false,
    modeDurationMs: bounded(source.modeDurationMs, 3500, 1000, 15000),
    animationIntensity: ['minimal', 'subtle', 'strong'].includes(source.animationIntensity) ? source.animationIntensity : 'subtle',
    emblemPresentation: ['sequence', 'identity', 'sequence-and-identity'].includes(source.emblemPresentation) ? source.emblemPresentation : 'sequence-and-identity',
    typography: source.typography === 'compact' ? 'compact' : 'serif',
    voiceMode: voiceModes.includes(source.voiceMode) ? source.voiceMode : 'ask',
    voiceProfile: source.voiceProfile === 'feminine' ? 'feminine' : 'masculine',
    fixedRecordingId: String(source.fixedRecordingId || ''),
    fixedRecordingProfile: source.fixedRecordingProfile === 'feminine' ? 'feminine' : 'masculine',
    voiceVolume: bounded(source.voiceVolume, 80, 0, 100),
    defaultDestination: String(source.defaultDestination || 'Overview'),
    replayAllowed: source.replayAllowed !== false,
    notification,
    dailySelection,
    history: [...historyByDay.values()].sort((a, b) => a.dayKey.localeCompare(b.dayKey)).slice(-730),
  };
}

export function aureaTimeZone(config = {}, deviceTimeZone = '') {
  const normalized = normalizeAureaConfig(config, deviceTimeZone);
  return normalized.timezoneMode === 'fixed' ? normalized.timezone : validTimeZone(deviceTimeZone) || normalized.timezone || 'UTC';
}
export function aureaDateParts(now = new Date(), timeZone = 'UTC') {
  const date = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  let parts;
  try { parts = new Intl.DateTimeFormat('en-US', { timeZone: validTimeZone(timeZone) || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date); }
  catch { parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date); }
  const get = type => Number(parts.find(part => part.type === type)?.value || 0);
  const year = get('year'), month = get('month'), day = get('day');
  const dayKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { dayKey, minutes: get('hour') * 60 + get('minute'), weekday: new Date(`${dayKey}T12:00:00Z`).getUTCDay() };
}
export function aureaScheduleState(config, now = new Date(), deviceTimeZone = '') {
  const normalized = normalizeAureaConfig(config, deviceTimeZone);
  const timezone = aureaTimeZone(normalized, deviceTimeZone);
  const local = aureaDateParts(now, timezone);
  const [hour, minute] = normalized.morningTime.split(':').map(Number);
  const [cutoffHour, cutoffMinute] = normalized.lateCutoff.split(':').map(Number);
  const scheduled = normalized.enabled && normalized.mode !== 'disabled' && normalized.autoLaunchOnOpen && normalized.days.includes(local.weekday);
  const afterTime = local.minutes >= hour * 60 + minute;
  const pastCutoff = normalized.lateBehavior === 'skip' && local.minutes > cutoffHour * 60 + cutoffMinute;
  const history = normalized.history.find(entry => entry.dayKey === local.dayKey);
  return { ...local, timezone, scheduled, due: scheduled && afterTime && !pastCutoff && !history,
    pastCutoff, history, afterTime };
}
const hashText = value => {
  let hash = 2166136261;
  for (const character of String(value)) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
};
function previousDay(dayKey) {
  const date = new Date(`${dayKey}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
function codePool(config, codes) {
  const normalized = normalizeAureaConfig(config);
  const entries = Array.isArray(codes) ? codes.filter(code => code && typeof code.id === 'string' && String(code.quote || '').trim()) : [];
  if (normalized.selectionScope === 'selected') return entries.filter(code => normalized.eligibleCodeIds.includes(code.id));
  if (normalized.selectionScope === 'favorites') return entries.filter(code => normalized.favoriteCodeIds.includes(code.id));
  return entries;
}
export function eligibleAureaCodes(config, codes) { return codePool(config, codes); }
export function snapshotAureaCode(code) {
  if (!code) return null;
  return { id: String(code.id || ''), title: String(code.title || ''), quote: String(code.quote || '').trim(),
    description: String(code.description || ''), author: String(code.author || '') };
}
export function selectAureaDailyCode(config, codes, accountId, dayKey, options = {}) {
  const normalized = normalizeAureaConfig(config);
  const pool = codePool(normalized, codes);
  const existing = normalized.dailySelection;
  if (existing?.dayKey === dayKey && existing.revealedAt && existing.snapshot) return existing;
  const cycleKey = hashText(pool.map(entry => entry.id).join('|')).toString(16);
  const requestedId = options.codeId || (normalized.rotationMethod === 'fixed' ? normalized.fixedCodeId : normalized.rotationMethod === 'manual' ? normalized.manualCodeId : '');
  if (existing?.dayKey === dayKey && existing.method === normalized.rotationMethod && existing.cycleKey === cycleKey &&
    (!existing.codeId ? pool.length === 0 : pool.some(code => code.id === existing.codeId)) &&
    (!requestedId || existing.codeId === requestedId)) return existing;
  let code = null, position = 0;
  const method = normalized.rotationMethod;
  if (method === 'fixed') code = pool.find(entry => entry.id === normalized.fixedCodeId) || pool[0] || null;
  else if (method === 'manual') code = pool.find(entry => entry.id === (options.codeId || normalized.manualCodeId)) || null;
  else if (pool.length) {
    if (method === 'sequential') {
      position = Math.floor(Date.parse(`${dayKey}T00:00:00Z`) / 86400000) % pool.length;
      code = pool[position];
    } else {
      position = hashText(`${accountId || 'account'}|${dayKey}|${cycleKey}`) % pool.length;
      const priorIndex = hashText(`${accountId || 'account'}|${previousDay(dayKey)}|${cycleKey}`) % pool.length;
      if (pool.length > 1 && position === priorIndex) position = (position + 1) % pool.length;
      code = pool[position];
    }
  }
  if (options.codeId) code = pool.find(entry => entry.id === options.codeId) || null;
  return { dayKey, codeId: code?.id || '', snapshot: snapshotAureaCode(code), method,
    cycleKey, cyclePosition: position,
    selectedAt: new Date().toISOString(), revealedAt: '', provisional: options.provisional === true };
}
export function markAureaRevealed(config, dayKey, selection, at = new Date().toISOString()) {
  const normalized = normalizeAureaConfig(config);
  const current = normalized.dailySelection?.dayKey === dayKey ? normalized.dailySelection : selection;
  return { ...normalized, dailySelection: current ? { ...current, revealedAt: current.revealedAt || at } : null };
}
export function recordAureaHistory(config, { dayKey, status, selection = null, at = new Date().toISOString() } = {}) {
  const normalized = normalizeAureaConfig(config);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dayKey || '')) || !historyStatuses.includes(status)) return normalized;
  const current = normalized.history.find(entry => entry.dayKey === dayKey);
  if (current && ['revealed', 'completed', 'skipped'].includes(current.status) && status === 'started') return normalized;
  const daily = selection || (normalized.dailySelection?.dayKey === dayKey ? normalized.dailySelection : null);
  const next = { dayKey, codeId: daily?.codeId || current?.codeId || '', snapshot: daily?.snapshot || current?.snapshot || null,
    status, at, startedAt: current?.startedAt || at, revealedAt: status === 'revealed' ? current?.revealedAt || at : current?.revealedAt || '' };
  return { ...normalized, history: [...normalized.history.filter(entry => entry.dayKey !== dayKey), next].sort((a, b) => a.dayKey.localeCompare(b.dayKey)).slice(-730) };
}
export function removeAureaHistoryEntry(config, dayKey) {
  const normalized = normalizeAureaConfig(config);
  return { ...normalized, history: normalized.history.filter(entry => entry.dayKey !== dayKey) };
}
export function toggleAureaCodeId(values, id, enabled) {
  const current = uniqStrings(values);
  return enabled ? [...new Set([...current, id])] : current.filter(value => value !== id);
}
export function selectAureaVoiceProfile(config, voice, accountId = '', dayKey = '') {
  const normalized = normalizeAureaConfig(config);
  if (normalized.voiceMode === 'silent') return 'silent';
  if (normalized.voiceMode === 'oracle') return 'feminine';
  if (normalized.voiceMode === 'steward') return 'masculine';
  if (normalized.voiceMode === 'fixed-recording') return normalized.fixedRecordingProfile;
  if (normalized.voiceMode !== 'random') return normalized.voiceProfile;
  const bank = voice?.bank || {};
  const eligible = ['masculine','feminine'].filter(profile =>
    (bank[profile] || []).some(entry => entry?.enabled !== false && (entry.audioId || entry.cloudPath || entry.previousCloudPath)) ||
    Boolean(voice?.recordings?.[profile] || voice?.cloudRecordings?.[profile] || voice?.deviceVoices?.[profile]));
  if (!eligible.length) return normalized.voiceProfile;
  return eligible[hashText(`${accountId || 'account'}|${dayKey}|aurea-voice`) % eligible.length];
}
