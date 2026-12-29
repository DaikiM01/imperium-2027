const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const validTypes = new Set(['boolean', 'number', 'duration', 'frequency', 'custom']);
const validFrequencies = new Set(['daily', 'weekly', 'custom']);

export function normalizeHabit(input = {}, fallbackId = '') {
  const id = String(input.id || fallbackId);
  const trackingType = validTypes.has(input.trackingType) ? input.trackingType : 'boolean';
  const weekdays = Array.isArray(input.weekdays) ? [...new Set(input.weekdays.map(Number).filter(day => day >= 0 && day <= 6))] : [];
  return {
    ...input,
    id,
    label: String(input.label || input.name || 'New habit').trim(),
    description: String(input.description || ''),
    icon: String(input.icon || 'check'),
    category: String(input.category || 'Personal development'),
    frequency: validFrequencies.has(input.frequency) ? input.frequency : 'daily',
    weekdays,
    weeklyTarget: Math.max(1, Number(input.weeklyTarget) || 1),
    trackingType,
    target: Number.isFinite(Number(input.target)) && input.target !== '' ? Math.max(0, Number(input.target)) : null,
    unit: String(input.unit || (trackingType === 'duration' ? 'minutes' : 'times')),
    status: ['active', 'paused', 'archived'].includes(input.status) ? input.status : 'active',
    order: Number.isFinite(Number(input.order)) ? Number(input.order) : 0,
  };
}

export function habitIsScheduled(habit, date) {
  if (!dayPattern.test(date)) return false;
  const h = normalizeHabit(habit);
  const weekday = new Date(`${date}T12:00:00`).getDay();
  if (h.weekdays.length) return h.weekdays.includes(weekday);
  return true;
}

export function habitValue(history = {}, habitValues = {}, date, habit) {
  const h = normalizeHabit(habit);
  const value = habitValues?.[date]?.[h.id];
  if (value !== undefined) return value;
  return (history?.[date] || []).includes(h.id) ? (h.trackingType === 'boolean' ? true : h.target ?? 1) : (h.trackingType === 'boolean' ? false : 0);
}

export function habitQualifies(history = {}, habitValues = {}, date, habit) {
  const h = normalizeHabit(habit);
  if (!habitIsScheduled(h, date)) return false;
  const value = habitValue(history, habitValues, date, h);
  if (h.trackingType === 'boolean') return value === true || value === 'true' || (history?.[date] || []).includes(h.id);
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 && (h.target == null || numeric >= h.target);
}

export function dailyHabitSummary(model = {}, date) {
  const habits = (model.habits || []).map(normalizeHabit)
    .filter(habit => habit.status === 'active' && habit.frequency !== 'weekly' && habitIsScheduled(habit, date));
  const completed = habits.filter(habit => habitQualifies(model.history, model.habitValues, date, habit)).length;
  return { habits, completed, total: habits.length, percent: habits.length ? Math.round(completed / habits.length * 100) : null };
}

export function setHabitCompletion(model = {}, habitId, date, value) {
  const habit = (model.habits || []).find(item => item.id === habitId);
  if (!habit || !dayPattern.test(date)) return model;
  const h = normalizeHabit(habit);
  const history = { ...(model.history || {}) };
  const habitValues = { ...(model.habitValues || {}) };
  const dateValues = { ...(habitValues[date] || {}) };
  const checks = new Set(history[date] || []);
  if (h.trackingType === 'boolean') {
    const done = Boolean(value);
    if (done) checks.add(habitId); else checks.delete(habitId);
    dateValues[habitId] = done;
  } else {
    const numeric = value === '' || value == null ? 0 : Number(value);
    if (!Number.isFinite(numeric) || numeric < 0) return model;
    dateValues[habitId] = numeric;
    if (h.target != null && numeric >= h.target) checks.add(habitId); else checks.delete(habitId);
  }
  history[date] = [...checks];
  habitValues[date] = dateValues;
  return { ...model, history, habitValues };
}

export function toggleHabitCompletion(model = {}, habitId, date) {
  const habit = (model.habits || []).find(item => item.id === habitId);
  if (!habit || normalizeHabit(habit).trackingType !== 'boolean') return model;
  return setHabitCompletion(model, habitId, date, !habitQualifies(model.history, model.habitValues, date, habit));
}

export function adjustHabitValue(model = {}, habitId, date, delta, minimum = 1) {
  const habit = (model.habits || []).find(item => item.id === habitId);
  if (!habit || normalizeHabit(habit).trackingType === 'boolean') return model;
  const current = Number(habitValue(model.history, model.habitValues, date, habit)) || 0;
  const amount = Number(delta);
  if (!Number.isFinite(amount)) return model;
  const step = Number.isFinite(Number(minimum)) && Number(minimum) > 0 ? Number(minimum) : 1;
  const rounded = Math.round((current + amount * step) * 1000) / 1000;
  return setHabitCompletion(model, habitId, date, Math.max(0, rounded));
}

export function saveHabit(model = {}, draft = {}, id = null) {
  const habits = model.habits || [];
  const order = id ? habits.find(item => item.id === id)?.order : habits.length;
  const next = normalizeHabit({ ...(id ? habits.find(item => item.id === id) : {}), ...draft, id: id || draft.id || `habit-${Date.now()}`, order });
  return { ...model, habits: id ? habits.map(item => item.id === id ? next : item) : [...habits, next] };
}

export function setHabitStatus(model = {}, id, status) {
  if (!['active', 'paused', 'archived'].includes(status)) return model;
  return { ...model, habits: (model.habits || []).map(item => item.id === id ? { ...normalizeHabit(item), status } : item) };
}

export function reorderHabit(model = {}, id, offset) {
  const habits = [...(model.habits || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const index = habits.findIndex(item => item.id === id), next = index + Math.sign(offset);
  if (index < 0 || next < 0 || next >= habits.length) return model;
  [habits[index], habits[next]] = [habits[next], habits[index]];
  return { ...model, habits: habits.map((habit, order) => ({ ...habit, order })) };
}

export function deleteHabit(model = {}, id) {
  const history = Object.fromEntries(Object.entries(model.history || {}).map(([date, items]) => [date, (items || []).filter(item => item !== id)]));
  const habitValues = Object.fromEntries(Object.entries(model.habitValues || {}).map(([date, values]) => {
    const next = { ...values }; delete next[id]; return [date, next];
  }));
  return { ...model, habits: (model.habits || []).filter(item => item.id !== id), history, habitValues };
}

export function habitPeriodSummary(model = {}, date, period = 'week') {
  const selected = new Date(`${date}T12:00:00`);
  const start = new Date(selected);
  if (period === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  else if (period === 'month') start.setDate(1);
  const end = period === 'week'
    ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 12)
    : period === 'month'
      ? new Date(start.getFullYear(), start.getMonth() + 1, 0, 12)
      : new Date(selected);
  const days = [];
  for (let cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) days.push([cursor.getFullYear(), String(cursor.getMonth() + 1).padStart(2, '0'), String(cursor.getDate()).padStart(2, '0')].join('-'));
  let completed = 0, scheduled = 0;
  const habits = (model.habits || []).map(normalizeHabit).filter(habit => habit.status === 'active');
  for (const habit of habits) {
    if (period === 'day' && habit.frequency === 'weekly') continue;
    const dueDays = days.filter(key => habitIsScheduled(habit, key));
    if (period !== 'day' && habit.frequency === 'weekly') {
      const target = habit.weeklyTarget || 1;
      const done = dueDays.filter(key => habitQualifies(model.history, model.habitValues, key, habit)).length;
      const periods = period === 'month' ? Math.ceil(days.length / 7) : 1;
      const expected = target * periods;
      scheduled += expected;
      completed += Math.min(expected, done);
    } else {
      scheduled += dueDays.length;
      completed += dueDays.filter(key => habitQualifies(model.history, model.habitValues, key, habit)).length;
    }
  }
  return { completed, scheduled, percent: scheduled ? Math.round(completed / scheduled * 100) : null };
}

export function restoreDeletedHabit(model = {}, deleted = {}) {
  if (!deleted.habit || (model.habits || []).some(item => item.id === deleted.habit.id)) return model;
  const history = { ...(model.history || {}) };
  const habitValues = { ...(model.habitValues || {}) };
  for (const [date, done] of Object.entries(deleted.completed || {})) if (done) history[date] = [...new Set([...(history[date] || []), deleted.habit.id])];
  for (const [date, value] of Object.entries(deleted.values || {})) habitValues[date] = { ...(habitValues[date] || {}), [deleted.habit.id]: value };
  return { ...model, habits: [...(model.habits || []), deleted.habit].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), history, habitValues };
}

export function habitStreak(model = {}, habitId, today) {
  const habit = (model.habits || []).find(item => item.id === habitId);
  if (!habit) return { current: 0, longest: 0 };
  const date = value => new Date(`${value}T12:00:00`);
  const key = value => [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
  const start = date(today), first = new Date(start); first.setFullYear(first.getFullYear() - 4);
  const completedDates = new Set();
  for (let cursor = new Date(first); cursor <= start; cursor.setDate(cursor.getDate() + 1)) {
    const current = key(cursor);
    if (habitQualifies(model.history, model.habitValues, current, habit)) completedDates.add(current);
  }
  let current = 0, longest = 0, run = 0;
  for (let cursor = new Date(first); cursor <= start; cursor.setDate(cursor.getDate() + 1)) {
    if (completedDates.has(key(cursor))) { run++; longest = Math.max(longest, run); } else run = 0;
  }
  let cursor = new Date(start);
  if (!completedDates.has(key(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (completedDates.has(key(cursor))) { current++; cursor.setDate(cursor.getDate() - 1); }
  return { current, longest };
}
