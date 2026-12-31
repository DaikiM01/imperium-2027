export const themes = {
  chosen: {
    name: 'The Chosen One', symbol: 'imperial', subtitle: 'Self-overcoming · Discipline · Destiny',
    description: 'Create your own path through intelligence, independence and disciplined effort.',
    figures: [
      ['aomine','Daiki Aomine','Kuroko no Basket','Individual excellence and independence.'],
      ['ayanokoji','Kiyotaka Ayanokoji','Classroom of the Elite','Strategic thinking and emotional control.'],
      ['escanor','Escanor','The Seven Deadly Sins','Confidence, pride and presence.'],
      ['alexander','Alexander the Great','Historical figure','Ambition and the resolve to lead.'],
      ['caesar','Julius Caesar','Historical figure','Decisiveness and leadership.'],
      ['chrollo','Chrollo Lucilfer','Hunter × Hunter','Intellect, composure and strategic adaptability.'],
      ['icarus','Icarus','Greek mythology','Freedom and ambition, tempered by the danger of excess.'],
      ['anakin','Anakin Skywalker','Star Wars','Determination, internal conflict and transformation.'],
      ['nietzsche','Friedrich Nietzsche','Philosopher','Self-overcoming and the discipline of becoming.'],
    ],
    quotes: [{text:'Be ready to burn yourself in your own flame. How could you rise anew if you have not first become ashes?', credit:'Nietzsche-inspired paraphrase'}],
  },
  phoenix: {
    name: 'The Phoenix', symbol: 'phoenix', subtitle: 'Rebirth · Resilience · Evolution',
    description: 'Transform adversity into renewed purpose through curiosity and resilience.',
    figures: [
      ['gojo','Satoru Gojo','Jujutsu Kaisen','Excellence, confidence and individuality.'],
      ['griffith','Griffith','Berserk','Vision, charisma and ambition. Reflect on the ethical limits of pursuit.'],
      ['dexter','Dexter Morgan','Dexter','Observation, precision and composure as fictional analytical qualities.'],
      ['phoenix','The Phoenix','Mythology','Rebirth and continuous evolution.'],
    ],
    quotes: [{text:'Rise with purpose after adversity.', credit:'IMPERIUM theme maxim'}],
  },
};
export const backgroundSections = ['Home','Overview','Habits','The Forge','Trading zone','Infinite Sequence','Academy','Personal journal','Vision board','Reviews','Achievements','Philosophy','The Library','The Archetypes','The Mind of Tesla','Nocturne','Atmosphere'];
export const mobileNavigationChoices = ['Habits','The Forge','Trading zone','Personal journal','Goal pillars','Infinite Sequence','Academy','Reviews','Vision board','Philosophy','The Library','The Archetypes','The Mind of Tesla','Nocturne','Atmosphere'];
export const defaultMobileNavigation = ['Habits','The Forge','Trading zone'];
export const quickRecordChoices = [
  ['trade','Record trade'], ['habit','Log habit'], ['workout','Start or continue workout'],
  ['journal','Write journal'], ['payout','Add payout'], ['expense','Add expense'], ['goal','Update goal'],
];
export const defaultQuickRecordActions = quickRecordChoices.map(([id]) => id);
function orderedUnique(values, allowed, fallback, min = 1, max = allowed.length) {
  const result = [];
  for (const value of Array.isArray(values) ? values : []) if (allowed.includes(value) && !result.includes(value) && result.length < max) result.push(value);
  for (const value of fallback) if (result.length < min && !result.includes(value)) result.push(value);
  return result;
}
export function normalizeMobileNavigation(value) {
  return orderedUnique(value, mobileNavigationChoices, defaultMobileNavigation, 3, 3);
}
export function setMobileNavigationDestination(value, index, destination) {
  const current = normalizeMobileNavigation(value);
  if (!Number.isInteger(index) || index < 0 || index >= 3 || !mobileNavigationChoices.includes(destination)) return current;
  const next = [...current], other = next.indexOf(destination);
  if (other >= 0) [next[index], next[other]] = [next[other], next[index]];
  else next[index] = destination;
  return next;
}
export function moveMobileNavigation(value, index, direction) {
  const current = normalizeMobileNavigation(value), target = index + direction;
  if (!Number.isInteger(index) || target < 0 || target >= current.length) return current;
  const next = [...current]; [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export function normalizeQuickRecordActions(value) {
  const minimum = Array.isArray(value) ? 1 : defaultQuickRecordActions.length;
  return orderedUnique(value, defaultQuickRecordActions, defaultQuickRecordActions, minimum, defaultQuickRecordActions.length);
}
export function toggleQuickRecordAction(value, action, enabled) {
  if (!defaultQuickRecordActions.includes(action)) return normalizeQuickRecordActions(value);
  const current = normalizeQuickRecordActions(value);
  if (enabled) return orderedUnique([...current, action], defaultQuickRecordActions, defaultQuickRecordActions);
  if (current.length <= 1) return current;
  return current.filter(item => item !== action);
}
export function moveQuickRecordAction(value, index, direction) {
  const current = normalizeQuickRecordActions(value), target = index + direction;
  if (!Number.isInteger(index) || target < 0 || target >= current.length) return current;
  const next = [...current]; [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export const sharedQuotes = [
  {text:'Cogito, ergo sum.', credit:'René Descartes'},
  {text:'Veni, vidi, vici.', credit:'Julius Caesar, as reported by ancient sources'},
  {text:'Audentes fortuna iuvat.', credit:'Traditional Latin maxim'},
  {text:'Aut inveniam aut faciam.', credit:'Traditional Latin maxim'},
  {text:'Three things cannot be long hidden: the sun, the moon, and the truth.', credit:'Shared IMPERIUM maxim'},
];
export const builtInBackgrounds = [
  {id:'celestial', name:'Celestial geometry', image:'/backgrounds/celestial.svg'},
  {id:'embers', name:'Phoenix embers', image:'/backgrounds/embers.svg'},
  {id:'nocturne', name:'Obsidian architecture', image:'/backgrounds/nocturne.svg'},
];
export function normalizePersonalization(value) {
  const p = value || {};
  return { theme: themes[p.theme] ? p.theme : 'chosen', name:p.name || '', quoteIds:Array.isArray(p.quoteIds) ? p.quoteIds.slice(0,2) : ['theme'],
    themeQuoteIds:p.themeQuoteIds || {}, eyes:p.eyes || null,
    customQuotes:Array.isArray(p.customQuotes) ? p.customQuotes : [], gallery:Array.isArray(p.gallery) ? p.gallery : [], backgrounds:p.backgrounds || {},
    timeFormat:p.timeFormat === '12h' ? '12h' : '24h',
    mobileNav:normalizeMobileNavigation(p.mobileNav),
    quickRecordActions:normalizeQuickRecordActions(p.quickRecordActions),
    mobileBackgrounds:p.mobileBackgrounds && typeof p.mobileBackgrounds === 'object' ? p.mobileBackgrounds : {},
    wallpaperOpacity:Number.isFinite(Number(p.wallpaperOpacity)) ? Math.max(0,Math.min(100,Number(p.wallpaperOpacity))) : 25,
    wallpaperFade:Number.isFinite(Number(p.wallpaperFade)) ? Math.max(0,Math.min(100,Number(p.wallpaperFade))) : 65,
    wallpaperFit:['cover','contain'].includes(p.wallpaperFit) ? p.wallpaperFit : 'cover',
    focalX:Number.isFinite(Number(p.focalX)) ? Math.max(0,Math.min(100,Number(p.focalX))) : 50,
    focalY:Number.isFinite(Number(p.focalY)) ? Math.max(0,Math.min(100,Number(p.focalY))) : 50,
    adaptiveIntensity:p.adaptiveIntensity !== false,
    effects:p.effects !== false, motion:p.motion ?? 35, brightness:p.brightness ?? 75,
    darkness:p.darkness ?? 45, blur:p.blur ?? 0, overlay:p.overlay ?? 35 };
}
export function deviceTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Device local time'; }
  catch { return 'Device local time'; }
}
export function formatLocalTime(date, format = '24h', timeZone, locale) {
  const options = { hour: '2-digit', minute: '2-digit' };
  if (format === '12h') options.hour12 = true;
  else options.hourCycle = 'h23';
  if (timeZone) options.timeZone = timeZone;
  return new Intl.DateTimeFormat(locale, options).format(date);
}
export function removeUploadedBackground(value, id) {
  const prefs = normalizePersonalization(value);
  if (builtInBackgrounds.some(background => background.id === id) || !prefs.gallery.some(background => background.id === id)) return prefs;
  const backgrounds = Object.fromEntries(Object.entries(prefs.backgrounds).filter(([, backgroundId]) => backgroundId !== id));
  return {
    ...prefs,
    gallery: prefs.gallery.filter(background => background.id !== id),
    backgrounds,
    eyes: prefs.eyes?.imageId === id ? null : prefs.eyes,
  };
}
export function personalQuotes(p) {
  const choices = [{id:'theme', ...themes[p.theme].quotes[0]}, ...sharedQuotes.map((q,i) => ({id:'shared-'+i,...q})), ...(p.customQuotes || [])];
  return {choices, selected:p.quoteIds.map(id => choices.find(q => q.id === id)).filter(Boolean)};
}
export function backgroundFor(p, page, { mobile = false } = {}) {
  const assigned = mobile ? p.mobileBackgrounds?.[page] || p.backgrounds[page] : p.backgrounds[page];
  const id = assigned || (p.theme === 'phoenix' ? 'embers' : 'celestial');
  return [...builtInBackgrounds, ...p.gallery].find(b => b.id === id) || builtInBackgrounds[0];
}
