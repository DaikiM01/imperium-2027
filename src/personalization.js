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
export const backgroundSections = ['Home','Overview','Trading zone','Trading journal','Infinite Sequence','Personal journal','Goal pillars','Habits','Vision board','Reviews','Achievements','Philosophy','The Library','The Archetypes','The Mind of Tesla','Atmosphere'];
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
export function backgroundFor(p, page) {
  const id = p.backgrounds[page] || (p.theme === 'phoenix' ? 'embers' : 'celestial');
  return [...builtInBackgrounds, ...p.gallery].find(b => b.id === id) || builtInBackgrounds[0];
}
