export const FORGE_DAYS = [
  ['monday', 'Monday'], ['tuesday', 'Tuesday'], ['wednesday', 'Wednesday'], ['thursday', 'Thursday'],
  ['friday', 'Friday'], ['saturday', 'Saturday'], ['sunday', 'Sunday'],
];

export const FORGE_DEFAULT_QUOTE = 'Forge yourself into someone your former self could never imagine.';
export const KG_PER_LB = 1 / 2.20462262185;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finiteOrNull = value => value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
const positiveInt = (value, fallback, max = 100) => Number.isFinite(Number(value)) ? Math.max(1, Math.min(max, Math.round(Number(value)))) : fallback;
const makeId = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;

export function createForgeWorkspace() {
  return {
    version: 1,
    quote: FORGE_DEFAULT_QUOTE,
    preferredWeightUnit: 'kg',
    weeklyPlan: Object.fromEntries(FORGE_DAYS.map(([id, label]) => [id, { id: `forge-day-${id}`, label, title: '', isRest: false, exercises: [] }])),
    sessions: [],
    strengthTargets: [],
    journal: [],
    physiqueImages: [],
    bodyweight: { currentKg: null, targetKg: null, history: [] },
    restTimer: { durationSeconds: 90, deadlineMs: null, pausedRemainingMs: null, soundEnabled: false },
  };
}

function normalizePlanExercise(value, index) {
  if (!isRecord(value)) return null;
  return {
    ...value,
    id: String(value.id || `forge-exercise-${index + 1}`),
    name: String(value.name || '').trim(),
    order: Number.isFinite(Number(value.order)) ? Number(value.order) : index,
    setCount: positiveInt(value.setCount, 3, 50),
    reps: positiveInt(value.reps, 8, 500),
    workingWeightKg: finiteOrNull(value.workingWeightKg),
    restSeconds: value.restSeconds === '' || value.restSeconds == null ? null : positiveInt(value.restSeconds, 60, 7200),
    notes: String(value.notes || ''),
  };
}

function normalizeSession(value, index) {
  if (!isRecord(value)) return null;
  const exercises = Array.isArray(value.exercises) ? value.exercises.filter(isRecord).map((exercise, exerciseIndex) => ({
    ...exercise,
    id: String(exercise.id || `forge-session-exercise-${index + 1}-${exerciseIndex + 1}`),
    exerciseId: String(exercise.exerciseId || exercise.id || ''),
    name: String(exercise.name || ''),
    sets: Array.isArray(exercise.sets) ? exercise.sets.filter(isRecord).map((set, setIndex) => ({
      ...set,
      id: String(set.id || `forge-set-${index + 1}-${exerciseIndex + 1}-${setIndex + 1}`),
      plannedWeightKg: finiteOrNull(set.plannedWeightKg),
      plannedReps: finiteOrNull(set.plannedReps),
      actualWeightKg: finiteOrNull(set.actualWeightKg),
      actualReps: finiteOrNull(set.actualReps),
      completed: Boolean(set.completed),
    })) : [],
  })) : [];
  return {
    ...value,
    id: String(value.id || `forge-session-${index + 1}`),
    date: String(value.date || ''),
    dayId: String(value.dayId || ''),
    title: String(value.title || ''),
    status: ['active', 'partial', 'completed'].includes(value.status) ? value.status : 'partial',
    exercises,
  };
}

export function normalizeForgeWorkspace(value) {
  const base = createForgeWorkspace();
  const source = isRecord(value) ? value : {};
  const sourcePlan = isRecord(source.weeklyPlan) ? source.weeklyPlan : {};
  const weeklyPlan = Object.fromEntries(FORGE_DAYS.map(([id, label]) => {
    const day = isRecord(sourcePlan[id]) ? sourcePlan[id] : {};
    const exercises = Array.isArray(day.exercises) ? day.exercises.map(normalizePlanExercise).filter(Boolean) : [];
    return [id, { ...base.weeklyPlan[id], ...day, id: String(day.id || base.weeklyPlan[id].id), label,
      title: String(day.title || ''), isRest: Boolean(day.isRest), exercises }];
  }));
  const inputBodyweight = isRecord(source.bodyweight) ? source.bodyweight : {};
  const inputTimer = isRecord(source.restTimer) ? source.restTimer : {};
  return {
    ...base,
    ...source,
    version: 1,
    quote: typeof source.quote === 'string' ? source.quote : base.quote,
    preferredWeightUnit: source.preferredWeightUnit === 'lb' ? 'lb' : 'kg',
    weeklyPlan,
    sessions: Array.isArray(source.sessions) ? source.sessions.map(normalizeSession).filter(Boolean) : [],
    strengthTargets: Array.isArray(source.strengthTargets) ? source.strengthTargets.filter(isRecord).map((item, index) => ({
      ...item,
      id: String(item.id || `forge-strength-${index + 1}`),
      exerciseId: String(item.exerciseId || item.id || ''),
      name: String(item.name || '').trim(),
      currentKg: finiteOrNull(item.currentKg),
      targetKg: finiteOrNull(item.targetKg),
      targetSets: item.targetSets == null || item.targetSets === '' ? null : positiveInt(item.targetSets, 3, 50),
      targetReps: item.targetReps == null || item.targetReps === '' ? null : positiveInt(item.targetReps, 8, 500),
      incrementKg: finiteOrNull(item.incrementKg) ?? 2.5,
      rangeMinKg: finiteOrNull(item.rangeMinKg) ?? 0,
      rangeMaxKg: finiteOrNull(item.rangeMaxKg) ?? 250,
      notes: String(item.notes || ''),
    })) : [],
    journal: Array.isArray(source.journal) ? source.journal.filter(isRecord).map((entry, index) => ({
      ...entry,
      id: String(entry.id || `forge-journal-${index + 1}`),
      date: String(entry.date || ''),
      sessionId: String(entry.sessionId || ''),
      wentWell: String(entry.wentWell || ''),
      improve: String(entry.improve || ''),
      recovery: String(entry.recovery || ''),
      lessons: String(entry.lessons || ''),
      nextObjectives: String(entry.nextObjectives || ''),
      notes: String(entry.notes || ''),
    })) : [],
    physiqueImages: Array.isArray(source.physiqueImages) ? source.physiqueImages.filter(isRecord).map((item, index) => ({
      ...item,
      id: String(item.id || `forge-image-${index + 1}`),
      title: String(item.title || ''),
      description: String(item.description || ''),
      picture: typeof item.picture === 'string' ? item.picture : '',
      order: Number.isFinite(Number(item.order)) ? Number(item.order) : index,
    })) : [],
    bodyweight: {
      ...inputBodyweight,
      currentKg: finiteOrNull(inputBodyweight.currentKg),
      targetKg: finiteOrNull(inputBodyweight.targetKg),
      history: Array.isArray(inputBodyweight.history) ? inputBodyweight.history.filter(isRecord).map(item => ({
        ...item, id: String(item.id || makeId('forge-weight')), date: String(item.date || ''), weightKg: finiteOrNull(item.weightKg),
      })).filter(item => item.weightKg !== null) : [],
    },
    restTimer: {
      ...base.restTimer,
      ...inputTimer,
      durationSeconds: Number.isFinite(Number(inputTimer.durationSeconds)) ? Math.max(5, Math.min(7200, Math.round(Number(inputTimer.durationSeconds)))) : base.restTimer.durationSeconds,
      deadlineMs: finiteOrNull(inputTimer.deadlineMs),
      pausedRemainingMs: finiteOrNull(inputTimer.pausedRemainingMs),
      soundEnabled: Boolean(inputTimer.soundEnabled),
    },
  };
}

export function updateForgeDay(value, dayId, patch) {
  const forge = normalizeForgeWorkspace(value);
  if (!forge.weeklyPlan[dayId] || !isRecord(patch)) return forge;
  return { ...forge, weeklyPlan: { ...forge.weeklyPlan, [dayId]: { ...forge.weeklyPlan[dayId], ...patch, id: forge.weeklyPlan[dayId].id, label: forge.weeklyPlan[dayId].label } } };
}

export function upsertPlanExercise(value, dayId, exercise) {
  const forge = normalizeForgeWorkspace(value), day = forge.weeklyPlan[dayId];
  if (!day || !isRecord(exercise) || !String(exercise.name || '').trim()) return forge;
  const id = String(exercise.id || makeId('forge-exercise'));
  const entry = normalizePlanExercise({ ...exercise, id, order: day.exercises.findIndex(item => item.id === id) < 0 ? day.exercises.length : undefined }, day.exercises.length);
  const exists = day.exercises.some(item => item.id === id);
  const exercises = exists ? day.exercises.map(item => item.id === id ? { ...item, ...entry } : item) : [...day.exercises, entry];
  return updateForgeDay(forge, dayId, { exercises: exercises.map((item, index) => ({ ...item, order: index })) });
}

export function removePlanExercise(value, dayId, exerciseId) {
  const forge = normalizeForgeWorkspace(value), day = forge.weeklyPlan[dayId];
  if (!day) return forge;
  return updateForgeDay(forge, dayId, { exercises: day.exercises.filter(item => item.id !== exerciseId).map((item, index) => ({ ...item, order: index })) });
}

export function movePlanExercise(value, dayId, exerciseId, offset) {
  const forge = normalizeForgeWorkspace(value), day = forge.weeklyPlan[dayId];
  if (!day || !Number.isInteger(offset)) return forge;
  const exercises = [...day.exercises], index = exercises.findIndex(item => item.id === exerciseId), target = index + offset;
  if (index < 0 || target < 0 || target >= exercises.length) return forge;
  [exercises[index], exercises[target]] = [exercises[target], exercises[index]];
  return updateForgeDay(forge, dayId, { exercises: exercises.map((item, order) => ({ ...item, order })) });
}

export function copyForgeDay(value, fromDayId, toDayId) {
  const forge = normalizeForgeWorkspace(value), from = forge.weeklyPlan[fromDayId], to = forge.weeklyPlan[toDayId];
  if (!from || !to || fromDayId === toDayId) return forge;
  return updateForgeDay(forge, toDayId, { title: from.title, isRest: from.isRest,
    exercises: from.exercises.map((item, order) => ({ ...item, order })) });
}

export function startForgeWorkout(value, dayId, date, now = Date.now(), id = makeId('forge-session')) {
  const forge = normalizeForgeWorkspace(value);
  const existing = forge.sessions.find(item => item.status === 'active');
  if (existing) return { forge, session: existing };
  const day = forge.weeklyPlan[dayId];
  if (!day) return { forge, session: null };
  const session = {
    id: String(id), dayId, templateId: day.id, date: String(date || ''), title: day.title || day.label,
    status: 'active', startedAt: new Date(now).toISOString(), completedAt: null,
    exercises: day.exercises.map(exercise => ({
      id: makeId('forge-session-exercise'), exerciseId: exercise.id, name: exercise.name,
      plannedSets: exercise.setCount, plannedReps: exercise.reps, plannedWeightKg: exercise.workingWeightKg,
      restSeconds: exercise.restSeconds, notes: exercise.notes,
      sets: Array.from({ length: exercise.setCount }, (_, index) => ({
        id: makeId('forge-set'), number: index + 1, plannedWeightKg: exercise.workingWeightKg,
        plannedReps: exercise.reps, actualWeightKg: null, actualReps: null, completed: false,
      })),
    })),
  };
  return { forge: { ...forge, sessions: [session, ...forge.sessions] }, session };
}

export function resumeForgeWorkout(value, sessionId) {
  const forge = normalizeForgeWorkspace(value);
  if (forge.sessions.some(session => session.status === 'active')) return forge;
  return { ...forge, sessions: forge.sessions.map(session => session.id === sessionId && session.status === 'partial'
    ? { ...session, status: 'active', completedAt: null } : session) };
}

export function updateWorkoutSet(value, sessionId, exerciseId, setId, patch) {
  const forge = normalizeForgeWorkspace(value);
  return { ...forge, sessions: forge.sessions.map(session => session.id !== sessionId ? session : {
    ...session,
    exercises: session.exercises.map(exercise => exercise.id !== exerciseId ? exercise : {
      ...exercise,
      sets: exercise.sets.map(set => set.id !== setId ? set : {
        ...set,
        ...(Object.hasOwn(patch || {}, 'actualWeightKg') ? { actualWeightKg: finiteOrNull(patch.actualWeightKg) } : {}),
        ...(Object.hasOwn(patch || {}, 'actualReps') ? { actualReps: finiteOrNull(patch.actualReps) } : {}),
        ...(Object.hasOwn(patch || {}, 'completed') ? { completed: Boolean(patch.completed) } : {}),
      }),
    }),
  }) };
}

export function finishForgeWorkout(value, sessionId, status, now = Date.now()) {
  const forge = normalizeForgeWorkspace(value), finalStatus = status === 'completed' ? 'completed' : 'partial';
  return { ...forge, sessions: forge.sessions.map(session => session.id === sessionId && session.status === 'active'
    ? { ...session, status: finalStatus, completedAt: new Date(now).toISOString() } : session) };
}

export function upsertStrengthTarget(value, entry) {
  const forge = normalizeForgeWorkspace(value);
  if (!isRecord(entry) || !String(entry.name || '').trim()) return forge;
  const requestedId = String(entry.id || entry.exerciseId || makeId('forge-strength'));
  const current = forge.strengthTargets.find(item => item.id === requestedId || item.exerciseId === entry.exerciseId);
  const id = current?.id || requestedId;
  const target = normalizeForgeWorkspace({ strengthTargets: [{ ...(current || {}), ...entry, id, exerciseId: String(entry.exerciseId || current?.exerciseId || id) }] }).strengthTargets[0];
  return { ...forge, strengthTargets: current ? forge.strengthTargets.map(item => item === current ? target : item) : [...forge.strengthTargets, target] };
}

export function renameStrengthTarget(value, trackerId, name) {
  const forge = normalizeForgeWorkspace(value);
  const nextName = String(name || '').trim();
  const target = forge.strengthTargets.find(item => item.id === trackerId);
  if (!target || !nextName) return forge;
  const exerciseId = target.exerciseId;
  return {
    ...forge,
    strengthTargets: forge.strengthTargets.map(item => item.id === trackerId ? { ...item, name: nextName } : item),
    // Keep the same template exercise ID so future routines retain their association.
    // Completed sessions are immutable snapshots and their historical names stay intact.
    weeklyPlan: Object.fromEntries(Object.entries(forge.weeklyPlan).map(([dayId, day]) => [dayId, {
      ...day,
      exercises: day.exercises.map(exercise => exercise.id === exerciseId ? { ...exercise, name: nextName } : exercise),
    }])),
  };
}

export function removeStrengthTarget(value, trackerId) {
  const forge = normalizeForgeWorkspace(value);
  if (!forge.strengthTargets.some(item => item.id === trackerId)) return forge;
  // Tracker removal only removes the editable target. Workout templates, completed
  // sessions, recorded sets, and session-derived personal records remain untouched.
  return { ...forge, strengthTargets: forge.strengthTargets.filter(item => item.id !== trackerId) };
}

export function kgToLb(value) { return Number.isFinite(Number(value)) ? Number(value) / KG_PER_LB : null; }
export function lbToKg(value) { return Number.isFinite(Number(value)) ? Number(value) * KG_PER_LB : null; }
export function toKg(value, unit = 'kg') { return unit === 'lb' ? lbToKg(value) : finiteOrNull(value); }
export function fromKg(value, unit = 'kg') { return value == null ? null : unit === 'lb' ? kgToLb(value) : Number(value); }

export function forgePersonalRecord(value, exerciseId) {
  const forge = normalizeForgeWorkspace(value);
  const weights = forge.sessions.filter(session => session.status === 'completed').flatMap(session => session.exercises
    .filter(exercise => exercise.exerciseId === exerciseId).flatMap(exercise => exercise.sets
      .filter(set => set.completed && set.actualWeightKg !== null).map(set => ({ weightKg: set.actualWeightKg, date: session.date, sessionId: session.id }))));
  return weights.length ? weights.reduce((best, item) => item.weightKg > best.weightKg ? item : best) : null;
}

export function upsertForgeJournal(value, entry) {
  const forge = normalizeForgeWorkspace(value);
  if (!isRecord(entry)) return forge;
  const id = String(entry.id || makeId('forge-journal'));
  const record = { ...entry, id, date: String(entry.date || ''), title: String(entry.title || '').trim(),
    sessionId: String(entry.sessionId || ''), wentWell: String(entry.wentWell || ''), improve: String(entry.improve || ''),
    recovery: String(entry.recovery || ''), lessons: String(entry.lessons || ''), nextObjectives: String(entry.nextObjectives || ''), notes: String(entry.notes || '') };
  return { ...forge, journal: forge.journal.some(item => item.id === id) ? forge.journal.map(item => item.id === id ? record : item) : [record, ...forge.journal] };
}

export function deleteForgeJournal(value, id) {
  const forge = normalizeForgeWorkspace(value);
  return { ...forge, journal: forge.journal.filter(entry => entry.id !== id) };
}

export function upsertPhysiqueImage(value, entry) {
  const forge = normalizeForgeWorkspace(value);
  if (!isRecord(entry)) return forge;
  const id = String(entry.id || makeId('forge-image'));
  const current = forge.physiqueImages.find(item => item.id === id);
  const record = { ...(current || {}), ...entry, id, title: String(entry.title || '').trim(), description: String(entry.description || ''),
    picture: typeof entry.picture === 'string' ? entry.picture : current?.picture || '', order: current?.order ?? forge.physiqueImages.length };
  return { ...forge, physiqueImages: current ? forge.physiqueImages.map(item => item.id === id ? record : item) : [...forge.physiqueImages, record] };
}

export function removePhysiqueImage(value, id) {
  const forge = normalizeForgeWorkspace(value);
  return { ...forge, physiqueImages: forge.physiqueImages.filter(item => item.id !== id).map((item, order) => ({ ...item, order })) };
}

export function movePhysiqueImage(value, id, offset) {
  const forge = normalizeForgeWorkspace(value), images = [...forge.physiqueImages], index = images.findIndex(item => item.id === id), target = index + offset;
  if (!Number.isInteger(offset) || index < 0 || target < 0 || target >= images.length) return forge;
  [images[index], images[target]] = [images[target], images[index]];
  return { ...forge, physiqueImages: images.map((item, order) => ({ ...item, order })) };
}
