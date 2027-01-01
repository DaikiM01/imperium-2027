import { dailyHabitSummary, habitIsScheduled, habitQualifies } from './habitModel.js';
import { tradeNetPnl, tradeRealizedR } from './tradingAnalytics.js';
import { normalizePayoutLedger } from './payoutLedgerModel.js';

export const IMPERIAL_DAY_PROMPTS = Object.freeze([
  { id: 'accomplished', text: 'What did I accomplish today?' },
  { id: 'discipline', text: 'Where did I lack discipline?' },
  { id: 'learned', text: 'What did I learn?' },
  { id: 'improve', text: 'What will I improve tomorrow?' },
  { id: 'grateful', text: 'What am I grateful for?' },
  { id: 'code-alignment', text: 'Did my actions align with my personal code?' },
]);

export const IMPERIAL_DAY_REPORT_SECTIONS = Object.freeze([
  'discipline', 'forge', 'trading', 'finance', 'objectives', 'reflection',
]);
export const IMPERIAL_NOTIFICATION_CATEGORIES = Object.freeze(['aurea', 'discipline', 'forge', 'memento', 'nocturne', 'dispatch']);

const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const cleanId = (value, fallback) => String(value || fallback).trim().slice(0, 120);
const validTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
const cleanTime = (value, fallback) => validTime(value) ? value : fallback;
const cleanDays = (value, fallback = null) => {
  if (!Array.isArray(value)) return fallback ? [...fallback] : [];
  const result = [...new Set((Array.isArray(value) ? value : []).map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6))].sort();
  return result;
};
const cleanText = (value, max = 180) => String(value ?? '').slice(0, max);
const cleanTimeZone = value => {
  const candidate = cleanText(value, 80);
  if (!candidate) return '';
  try { new Intl.DateTimeFormat('en-US', { timeZone: candidate }); return candidate; } catch { return ''; }
};
const cleanPrivacyMode = value => ['inherit', 'discreet', 'personalized'].includes(value) ? value : 'inherit';

export function defaultImperialDayConfig() {
  return {
    version: 1,
    timezoneMode: 'device', timezone: '',
    quietHours: { enabled: true, start: '22:00', end: '07:00' },
    privacy: 'discreet',
    discipline: { enabled: false, reminders: [], privacyMode: 'inherit' },
    forge: { enabled: false, reminders: [], privacyMode: 'inherit' },
    memento: {
      enabled: false, time: '20:00', days: [0, 1, 2, 3, 4, 5, 6],
      greeting: 'The day is yours to examine.', introduction: 'Pause. Recognize what was done, then choose what comes next.',
      closing: 'Rest with intention. Tomorrow is another campaign.', animation: 'minimal', typography: 'serif',
      notificationWording: 'Take a moment to reflect on the day.',
      defaultDestination: 'Imperial day',
      voiceMode: 'silent', voiceProfile: 'masculine', showMetrics: { habits: true, workout: true, objectives: true, journal: true, trading: false },
      prompts: [...IMPERIAL_DAY_PROMPTS], history: [], privacyMode: 'inherit',
    },
    nocturne: { enabled: false, time: '22:30', days: [0, 1, 2, 3, 4, 5, 6], wording: 'The Sovereign’s Rest. Recover tonight. Conquer tomorrow.', windDownEnabled: false, windDownMinutes: 30, snoozeMinutes: 10, quietHours: true, privacyMode: 'inherit' },
    dispatch: {
      enabled: false, day: 0, time: '19:00', timezoneMode: 'device', timezone: '', notificationWording: 'Your weekly progress report is ready.',
      sections: { discipline: true, forge: true, trading: true, finance: false, objectives: true, reflection: true },
      sectionOrder: [...IMPERIAL_DAY_REPORT_SECTIONS], hideFinancialByDefault: true, hideTradingByDefault: true,
      heading: 'The Imperial Dispatch', closing: '', reports: [], privacyMode: 'inherit',
    },
  };
}

function normalizeReminder(item, index, kind) {
  if (!isObject(item)) return null;
  return {
    ...item,
    id: cleanId(item.id, `${kind}-reminder-${index + 1}`),
    enabled: item.enabled !== false,
    time: cleanTime(item.time, kind === 'discipline' ? '09:00' : '17:00'),
    days: cleanDays(item.days),
    wording: cleanText(item.wording, 180),
    motivation: cleanText(item.motivation, 240),
    priority: ['low', 'normal', 'high'].includes(item.priority) ? item.priority : 'normal',
    snoozeMinutes: Math.max(1, Math.min(180, Number(item.snoozeMinutes) || 10)),
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : index,
    ...(kind === 'discipline' ? { habitId: cleanId(item.habitId, '') } : {
      dayId: cleanId(item.dayId, 'monday'), beforeMinutes: Math.max(0, Math.min(1440, Number(item.beforeMinutes) || 0)),
      missedReminder: item.missedReminder === true, skipRestDays: item.skipRestDays !== false,
    }),
  };
}

export function normalizeImperialDayConfig(value) {
  const defaults = defaultImperialDayConfig();
  const source = isObject(value) ? value : {};
  const discipline = isObject(source.discipline) ? source.discipline : {};
  const forge = isObject(source.forge) ? source.forge : {};
  const memento = isObject(source.memento) ? source.memento : {};
  const nocturne = isObject(source.nocturne) ? source.nocturne : {};
  const dispatch = isObject(source.dispatch) ? source.dispatch : {};
  const sectionOrder = [...new Set((Array.isArray(dispatch.sectionOrder) ? dispatch.sectionOrder : defaults.dispatch.sectionOrder).filter(key => IMPERIAL_DAY_REPORT_SECTIONS.includes(key)))];
  for (const key of IMPERIAL_DAY_REPORT_SECTIONS) if (!sectionOrder.includes(key)) sectionOrder.push(key);
  const prompts = Array.isArray(memento.prompts) ? memento.prompts.filter(isObject).map((prompt, index) => ({
    ...prompt, id: cleanId(prompt.id, `memento-prompt-${index + 1}`), text: cleanText(prompt.text, 240),
    order: Number.isFinite(Number(prompt.order)) ? Number(prompt.order) : index, enabled: prompt.enabled !== false,
  })).filter(prompt => prompt.text.trim()) : [...defaults.memento.prompts];
  const reports = Array.isArray(dispatch.reports) ? dispatch.reports.filter(isObject).map(report => ({ ...report,
    id: cleanId(report.id, ''), startDate: cleanText(report.startDate, 10), endDate: cleanText(report.endDate, 10),
    generatedAt: cleanText(report.generatedAt, 40), sections: isObject(report.sections) ? report.sections : {},
  })).filter(report => report.id) : [];
  return {
    ...defaults, ...source, version: 1,
    timezoneMode: source.timezoneMode === 'fixed' ? 'fixed' : 'device', timezone: cleanTimeZone(source.timezone),
    privacy: source.privacy === 'personalized' ? 'personalized' : 'discreet',
    quietHours: { ...defaults.quietHours, ...(isObject(source.quietHours) ? source.quietHours : {}),
      enabled: source.quietHours?.enabled !== false,
      start: cleanTime(source.quietHours?.start, defaults.quietHours.start), end: cleanTime(source.quietHours?.end, defaults.quietHours.end) },
    discipline: { ...defaults.discipline, ...discipline, privacyMode: cleanPrivacyMode(discipline.privacyMode),
      reminders: (Array.isArray(discipline.reminders) ? discipline.reminders : []).map((item, index) => normalizeReminder(item, index, 'discipline')).filter(Boolean) },
    forge: { ...defaults.forge, ...forge, privacyMode: cleanPrivacyMode(forge.privacyMode),
      reminders: (Array.isArray(forge.reminders) ? forge.reminders : []).map((item, index) => normalizeReminder(item, index, 'forge')).filter(Boolean) },
    memento: { ...defaults.memento, ...memento,
      enabled: memento.enabled === true, time: cleanTime(memento.time, defaults.memento.time), days: cleanDays(memento.days, defaults.memento.days),
      greeting: cleanText(memento.greeting, 160), introduction: cleanText(memento.introduction, 500), closing: cleanText(memento.closing, 300),
      notificationWording: cleanText(memento.notificationWording || defaults.memento.notificationWording, 180),
      defaultDestination: ['Imperial day','Overview','Habits','The Forge','Nocturne'].includes(memento.defaultDestination) ? memento.defaultDestination : defaults.memento.defaultDestination,
      animation: ['cinematic', 'minimal', 'instant'].includes(memento.animation) ? memento.animation : 'minimal',
      typography: memento.typography === 'sans' ? 'sans' : 'serif',
      voiceMode: ['silent', 'steward', 'oracle', 'ask'].includes(memento.voiceMode) ? memento.voiceMode : 'silent',
      voiceProfile: memento.voiceProfile === 'feminine' ? 'feminine' : 'masculine',
      privacyMode: cleanPrivacyMode(memento.privacyMode),
      showMetrics: { ...defaults.memento.showMetrics, ...(isObject(memento.showMetrics) ? memento.showMetrics : {}) }, prompts,
      history: Array.isArray(memento.history) ? memento.history.filter(isObject) : [] },
    nocturne: { ...defaults.nocturne, ...nocturne, enabled: nocturne.enabled === true,
      time: cleanTime(nocturne.time, defaults.nocturne.time), days: cleanDays(nocturne.days, defaults.nocturne.days), wording: cleanText(nocturne.wording, 180),
      windDownEnabled: nocturne.windDownEnabled === true, windDownMinutes: Math.max(5, Math.min(240, Number(nocturne.windDownMinutes) || 30)),
      snoozeMinutes: Math.max(1, Math.min(180, Number(nocturne.snoozeMinutes) || 10)), quietHours: nocturne.quietHours !== false, privacyMode: cleanPrivacyMode(nocturne.privacyMode) },
    dispatch: { ...defaults.dispatch, ...dispatch, enabled: dispatch.enabled === true,
      day: Number.isInteger(Number(dispatch.day)) && Number(dispatch.day) >= 0 && Number(dispatch.day) <= 6 ? Number(dispatch.day) : 0,
      time: cleanTime(dispatch.time, defaults.dispatch.time), timezoneMode: dispatch.timezoneMode === 'fixed' ? 'fixed' : 'device', timezone: cleanTimeZone(dispatch.timezone),
      notificationWording: cleanText(dispatch.notificationWording || defaults.dispatch.notificationWording, 180),
      sections: { ...defaults.dispatch.sections, ...(isObject(dispatch.sections) ? dispatch.sections : {}) }, sectionOrder,
      hideFinancialByDefault: dispatch.hideFinancialByDefault !== false, hideTradingByDefault: dispatch.hideTradingByDefault !== false,
      heading: cleanText(dispatch.heading || defaults.dispatch.heading, 120), closing: cleanText(dispatch.closing, 300), reports, privacyMode: cleanPrivacyMode(dispatch.privacyMode) },
  };
}

export function localDateParts(value = new Date(), timeZone = '') {
  const date = value instanceof Date ? value : new Date(value);
  const formatter = new Intl.DateTimeFormat('en-CA', { ...(timeZone ? { timeZone } : {}), year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { dayKey: `${parts.year}-${parts.month}-${parts.day}`, weekday, hour: Number(parts.hour), minute: Number(parts.minute), time: `${parts.hour}:${parts.minute}` };
}

export function isWithinQuietHours(time, quiet = {}) {
  if (quiet.enabled === false || !validTime(time)) return false;
  const toMinutes = value => Number(String(value).slice(0, 2)) * 60 + Number(String(value).slice(3));
  const current = toMinutes(time), start = toMinutes(cleanTime(quiet.start, '22:00')), end = toMinutes(cleanTime(quiet.end, '07:00'));
  return start === end ? true : start < end ? current >= start && current < end : current >= start || current < end;
}

export function isScheduleDue(schedule, now = new Date(), timeZone = '') {
  if (!schedule || schedule.enabled === false) return false;
  const local = localDateParts(now, timeZone);
  const days = Array.isArray(schedule.days) ? schedule.days : [];
  return days.includes(local.weekday) && local.time === schedule.time;
}

export function habitReminderEligible(schedule, model, dayKey) {
  if (!schedule || schedule.enabled === false || !schedule.habitId) return false;
  const habit = (model?.habits || []).find(item => item.id === schedule.habitId);
  if (!habit) return false;
  const weekday = new Date(`${dayKey}T12:00:00`).getDay();
  if (!Array.isArray(schedule.days) || !schedule.days.includes(weekday) || !habitIsScheduled(habit, dayKey)) return false;
  return !habitQualifies(model?.history, model?.habitValues, dayKey, habit);
}

export function dateRangeForWeek(dayKey) {
  const date = new Date(`${dayKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return { startDate: '', endDate: '' };
  const day = date.getUTCDay();
  const monday = new Date(date); monday.setUTCDate(date.getUTCDate() - ((day + 6) % 7));
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  return { startDate: monday.toISOString().slice(0, 10), endDate: sunday.toISOString().slice(0, 10) };
}

export function recordMementoStatus(configValue, dayKey, status, updatedAt = new Date().toISOString()) {
  const config = normalizeImperialDayConfig(configValue);
  const allowed = new Set(['completed', 'skipped', 'started']);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dayKey || '')) || !allowed.has(status)) return config;
  const history = [...config.memento.history.filter(item => item.dayKey !== dayKey),
    { id: `memento-history-${dayKey}`, dayKey, status, updatedAt }];
  return { ...config, memento: { ...config.memento, history } };
}

export function upsertMementoJournalEntry(journalValue, dayKey, answers = {}, prompts = [], status = 'completed', updatedAt = new Date().toISOString()) {
  const journal = Array.isArray(journalValue) ? journalValue : [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dayKey || ''))) return journal;
  const existing = journal.find(entry => entry?.kind === 'memento' && (entry.mementoDay || entry.date) === dayKey);
  const text = [...(Array.isArray(prompts) ? prompts : [])].filter(prompt => String(answers?.[prompt.id] || '').trim())
    .map(prompt => `${prompt.text}\n${String(answers[prompt.id]).trim()}`).join('\n\n');
  const record = { ...(existing || {}), id: existing?.id || `memento-${dayKey}`, kind: 'memento', mementoDay: dayKey,
    date: dayKey, title: existing?.title || `MEMENTO · ${dayKey}`, answers: { ...answers }, text, status, updatedAt };
  return existing ? journal.map(entry => entry.id === existing.id ? record : entry) : [record, ...journal];
}

export function buildWeeklyDispatch(model = {}, { startDate, endDate, accountName = '', generatedAt = new Date().toISOString(), sections = {}, syncStatus = 'unknown', research = [] } = {}) {
  const inRange = value => typeof value === 'string' && value >= startDate && value <= endDate;
  const history = isObject(model.history) ? model.history : {};
  const dates = Object.keys(history).filter(key => inRange(key) && Array.isArray(history[key]) && history[key].length > 0).sort();
  const completedHabitEntries = dates.reduce((sum, key) => sum + (Array.isArray(history[key]) ? history[key].length : 0), 0);
  const weekDays = [];
  const cursor = new Date(`${startDate}T12:00:00Z`);
  const endCursor = new Date(`${endDate}T12:00:00Z`);
  if (!Number.isNaN(cursor.getTime()) && !Number.isNaN(endCursor.getTime())) {
    while (cursor <= endCursor && weekDays.length < 8) { weekDays.push(cursor.toISOString().slice(0,10)); cursor.setUTCDate(cursor.getUTCDate() + 1); }
  }
  const habitSummary = weekDays.reduce((sum,date) => { const daily = dailyHabitSummary(model, date); return { scheduled:sum.scheduled+daily.total, completed:sum.completed+daily.completed }; }, { scheduled:0, completed:0 });
  const completedSessions = (model.forge?.sessions || []).filter(session => session.status === 'completed' && inRange(session.date));
  const plannedDays = Object.values(model.forge?.weeklyPlan || {}).filter(day => !day.isRest && (String(day.title || '').trim() || day.exercises?.length));
  const strengthByExercise = new Map();
  for (const session of (model.forge?.sessions || []).filter(item => item.status === 'completed')) {
    for (const exercise of session.exercises || []) for (const set of exercise.sets || []) {
      if (!set.completed || set.actualWeightKg == null || !Number.isFinite(Number(set.actualWeightKg))) continue;
      const id = String(exercise.exerciseId || exercise.id || exercise.name || '');
      if (!id) continue;
      const values = strengthByExercise.get(id) || { id, name: String(exercise.name || 'Exercise'), history: [] };
      values.history.push({ date: session.date, weightKg: Number(set.actualWeightKg) });
      strengthByExercise.set(id, values);
    }
  }
  const strengthProgression = [], strengthPersonalRecords = [];
  for (const exercise of strengthByExercise.values()) {
    const inWeek = exercise.history.filter(item => inRange(item.date)).sort((a,b)=>a.date.localeCompare(b.date));
    if (!inWeek.length) continue;
    const before = exercise.history.filter(item => item.date < startDate);
    const first = inWeek[0], last = inWeek.at(-1), bestKg = Math.max(...inWeek.map(item=>item.weightKg));
    strengthProgression.push({ id:exercise.id, name:exercise.name, firstKg:first.weightKg, lastKg:last.weightKg, changeKg:last.weightKg-first.weightKg, bestKg });
    if (before.length && bestKg > Math.max(...before.map(item=>item.weightKg))) strengthPersonalRecords.push({ id:exercise.id, name:exercise.name, weightKg:bestKg });
  }
  const bodyweight = (model.forge?.bodyweight?.history || []).filter(item=>inRange(item.date)&&item.weightKg != null&&Number.isFinite(Number(item.weightKg))).sort((a,b)=>a.date.localeCompare(b.date));
  const trades = (model.trades || []).filter(trade => inRange(String(trade.entryDate || trade.date || '')));
  const tradeCurrencies = new Map();
  const tradeDimensions = { strategies: new Map(), tags: new Map() };
  const ruleAdherence = { evaluatedTrades: 0, respected: 0, broken: 0, checklistFollowed: 0, checklistSkipped: 0, checklistEvaluated: 0 };
  for (const trade of trades) {
    const pnl = tradeNetPnl(trade), r = tradeRealizedR(trade);
    const currency = String(trade.currency || 'Unspecified unit').toUpperCase();
    const item = tradeCurrencies.get(currency) || { currency, tradeCount: 0, wins: 0, recordedPnl: 0, pnlCount: 0, realizedR: 0, rCount: 0 };
    item.tradeCount += 1;
    if (pnl != null) { item.pnlCount += 1; item.recordedPnl += pnl; if (pnl > 0) item.wins += 1; }
    if (r != null) { item.rCount += 1; item.realizedR += r; }
    tradeCurrencies.set(currency, item);
    if (trade.ruleStatus === 'respected' || trade.ruleStatus === 'broken') {
      ruleAdherence.evaluatedTrades += 1;
      ruleAdherence[trade.ruleStatus] += 1;
    }
    const checklist = isObject(trade.checklist) ? Object.values(trade.checklist) : [];
    for (const status of checklist) if (status === 'followed' || status === 'skipped') {
      ruleAdherence.checklistEvaluated += 1;
      ruleAdherence[status === 'followed' ? 'checklistFollowed' : 'checklistSkipped'] += 1;
    }
    const tagNames = Array.isArray(trade.tags) ? trade.tags : String(trade.tags || '').split(',');
    for (const [dimension, labels] of [
      ['strategies', [String(trade.strategy || '').trim() || 'Unclassified strategy']],
      ['tags', [...new Set(tagNames.map(value => String(value || '').trim()).filter(Boolean))]],
    ]) for (const label of labels) {
      const key = `${currency}\u0000${label}`;
      const grouped = tradeDimensions[dimension].get(key) || { label, currency, tradeCount: 0, recordedPnl: 0, pnlCount: 0, realizedR: 0, rCount: 0 };
      grouped.tradeCount += 1;
      if (pnl != null) { grouped.recordedPnl += pnl; grouped.pnlCount += 1; }
      if (r != null) { grouped.realizedR += r; grouped.rCount += 1; }
      tradeDimensions[dimension].set(key, grouped);
    }
  }
  const legacyEvents = model.tradingPerformance?.propEvents || [];
  const ledger = normalizePayoutLedger(model.tradingPlanner || {}, legacyEvents);
  const payouts = ledger.payouts.filter(item => inRange(item.date) && item.status === 'received');
  const expenses = ledger.expenses.filter(item => inRange(item.date));
  const currencyBuckets = new Map();
  for (const item of [...payouts.map(x => ({ ...x, kind: 'payout' })), ...expenses.map(x => ({ ...x, kind: 'expense' }))]) {
    const currency = String(item.currency || 'Unspecified').toUpperCase();
    const bucket = currencyBuckets.get(currency) || { currency, payouts: 0, expenses: 0, evaluationSpending: 0 };
    bucket[item.kind === 'payout' ? 'payouts' : 'expenses'] += Number(item.amount) || 0;
    if (item.kind === 'expense' && String(item.category || '').toLowerCase().includes('evaluation')) bucket.evaluationSpending += Number(item.amount) || 0;
    currencyBuckets.set(currency, bucket);
  }
  const trackedGoals = Object.values(model.goals || {}).filter(goal => goal && goal.current != null && goal.target != null);
  const reflections = (model.journal || []).filter(entry => entry.kind === 'memento' && inRange(entry.date));
  const weeklyReview = model.reviews?.[`weekly:${startDate}`];
  const academyData = Array.isArray(research) ? research.find(item => item?.kind === 'academy')?.data : null;
  const academyBooks = Array.isArray(academyData?.books) ? academyData.books : [];
  const academyChapters = academyBooks.flatMap(book => Array.isArray(book?.chapters) ? book.chapters.filter(chapter => !chapter?.archived) : []);
  const academyReviewed = new Set(Array.isArray(academyData?.completed) ? academyData.completed : []);
  const academyResearchEntries = (Array.isArray(academyData?.researchEntries) ? academyData.researchEntries : []).filter(item => inRange(String(item?.createdAt || item?.date || '').slice(0,10))).length;
  return {
    id: `dispatch-${startDate}-${endDate}-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`,
    accountName: cleanText(accountName, 80), startDate, endDate, generatedAt,
    synchronization: ['saved','pending','device','saving','conflict','error'].includes(syncStatus) ? syncStatus : 'unknown',
    synchronizationWarning: ['pending','device','saving','conflict','error'].includes(syncStatus) ? 'Some records in this report may not yet be confirmed in cloud storage.' : '',
    sections: { ...sections,
      discipline: { completedHabitEntries, activeDays: dates.length, availableDays: 7, scheduledCommitments:habitSummary.scheduled,
        completedCommitments:habitSummary.completed, remainingCommitments:Math.max(0,habitSummary.scheduled-habitSummary.completed),
        note: dates.length || habitSummary.scheduled ? '' : 'No habit completion records or scheduled habits in this period.' },
      forge: { completedWorkouts: completedSessions.length, plannedWorkoutDays: plannedDays.length,
        strengthEntries: completedSessions.reduce((sum, session) => sum + (session.exercises || []).reduce((exerciseSum, exercise) => exerciseSum + (exercise.sets || []).filter(set => set.completed && set.actualWeightKg != null).length, 0), 0),
        strengthProgression, personalRecords:strengthPersonalRecords,
        bodyweightProgression:bodyweight.length ? { firstKg:Number(bodyweight[0].weightKg), lastKg:Number(bodyweight.at(-1).weightKg), entries:bodyweight.length } : null,
        note: completedSessions.length ? '' : 'No completed workouts were recorded in this period.' },
      trading: { groups: [...tradeCurrencies.values()].map(item => ({ ...item, winRate: item.pnlCount ? item.wins / item.pnlCount : null })),
        strategyGroups: [...tradeDimensions.strategies.values()], tagGroups: [...tradeDimensions.tags.values()], ruleAdherence,
        note: trades.length ? '' : 'No trades were recorded in this period.' },
      finance: { currencies: [...currencyBuckets.values()], payoutCount: payouts.length, expenseCount: expenses.length,
        note: payouts.length || expenses.length ? '' : 'No dated payouts or expenses were recorded in this period.' },
      objectives: { trackedGoals: trackedGoals.map(goal => ({ id: goal.id, title: goal.title, current: goal.current, target: goal.target, unit: goal.unit })),
        completedMilestones: (model.milestones || []).filter(item => inRange(String(item.date || item.completedAt || ''))).length,
        readingItems: Object.values(model.reading || {}).filter(item => isObject(item) && (item.status && item.status !== 'unread' || item.progress != null || String(item.notes || '').trim())).length,
        visionBoardItems: Array.isArray(model.board) ? model.board.length : 0,
        academy: academyData ? { reviewedChapters: academyChapters.filter(chapter => academyReviewed.has(chapter.id)).length, activeChapters: academyChapters.length, researchEntries: academyResearchEntries } : null,
        nextWeekPriorities:String(weeklyReview?.next || '').trim(), note: trackedGoals.length ? '' : 'No goal progress values are recorded.' },
      reflection: { mementoCount: reflections.length,
        aureaCodes: (model.aurea?.history || []).filter(item => inRange(item.dayKey) && item.status === 'revealed').map(item => item.snapshot?.title || item.snapshot?.quote || '').filter(Boolean),
        note: reflections.length ? '' : 'No MEMENTO reflections were saved in this period.' },
    },
  };
}

export function notificationCapabilityStatus(environment = globalThis) {
  const notification = environment.Notification;
  const supported = typeof notification !== 'undefined';
  const serviceWorker = Boolean(environment.navigator?.serviceWorker);
  const pushManager = Boolean(environment.PushManager || environment.window?.PushManager);
  return {
    supported,
    permission: supported ? notification.permission : 'unsupported',
    serviceWorker,
    pushManager,
    deliveryConfigured: false,
    summary: !supported ? 'Browser notifications are not supported here.' : !serviceWorker || !pushManager
      ? 'This browser does not expose the complete Web Push capability.'
      : 'Browser support is available; server delivery is not configured.',
  };
}

export function normalizeDeviceNotificationPreferences(value) {
  const source = isObject(value) ? value : {};
  return Object.fromEntries(IMPERIAL_NOTIFICATION_CATEGORIES.map(category => [category, source[category] === true]));
}

export function notificationDestination(value) {
  const allowed = new Set(['AUREA', 'DISCIPLINA', 'Habits', 'The Forge', 'MEMENTO', 'NOCTURNE', 'IMPERIAL DISPATCH', 'Imperial day', 'Nocturne', 'Personal journal', 'Overview']);
  return allowed.has(value) ? value : 'Imperial day';
}
