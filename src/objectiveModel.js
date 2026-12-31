import { initialGoals, pillars as defaultPillars } from './data.js';

const makeId = () => globalThis.crypto?.randomUUID?.() || `objective-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function createDefaultPillars() {
  return defaultPillars.map(({ goals = [], ...pillar }) => ({
    ...pillar,
    description: '',
    goalIds: goals.map(([id]) => id),
  }));
}

export function createDefaultGoals() {
  const goals = structuredClone(initialGoals);
  for (const pillar of defaultPillars) for (const [id, , , , description] of pillar.goals) {
    if (goals[id]) goals[id].description = description || '';
  }
  return goals;
}

export function createDefaultFinancialTrackers() {
  return [
    { id: 'telemetry-savings', title: 'Personal savings', goalId: 'savings', source: 'manual' },
    { id: 'telemetry-debt', title: 'Debt repaid', goalId: 'debt', source: 'manual' },
    { id: 'telemetry-medical', title: 'Medical fund', goalId: 'tuition', source: 'manual' },
  ];
}

function readGoalIds(pillar) {
  if (Array.isArray(pillar?.goalIds)) return pillar.goalIds.map(String);
  if (!Array.isArray(pillar?.goals)) return [];
  return pillar.goals.map(goal => Array.isArray(goal) ? goal[0] : goal?.id).filter(Boolean).map(String);
}

export function normalizeObjectiveWorkspace(workspace = {}) {
  const defaults = createDefaultGoals();
  const sourceGoals = workspace.goals && typeof workspace.goals === 'object' ? workspace.goals : {};
  const goals = Object.fromEntries(Object.entries(sourceGoals).map(([id, goal]) => [id, {
    ...goal,
    ...(goal?.description === undefined && defaults[id]?.description ? { description: defaults[id].description } : {}),
  }]));
  const goalIds = new Set(Object.keys(goals));
  const sourcePillars = Array.isArray(workspace.pillars) ? workspace.pillars : createDefaultPillars();
  const seenPillars = new Set();
  const normalizedPillars = sourcePillars.filter(pillar => pillar && typeof pillar === 'object').map(pillar => {
    const id = String(pillar.id || makeId());
    if (seenPillars.has(id)) return null;
    seenPillars.add(id);
    const seenGoals = new Set();
    const ids = readGoalIds(pillar).filter(goalId => {
      if (!goalIds.has(goalId) || seenGoals.has(goalId)) return false;
      seenGoals.add(goalId);
      return true;
    });
    return { ...pillar, id, name: String(pillar.name || 'Untitled pillar'), short: String(pillar.short || pillar.name || 'Pillar'),
      icon: String(pillar.icon || 'target'), motto: String(pillar.motto || ''), description: String(pillar.description || ''), goalIds: ids };
  }).filter(Boolean);
  const seenGoalAssignments = new Set();
  const pillars = normalizedPillars.map(pillar => ({ ...pillar, goalIds: pillar.goalIds.filter(id => {
    if (seenGoalAssignments.has(id)) return false;
    seenGoalAssignments.add(id);
    return true;
  }) }));
  const financialTrackers = Array.isArray(workspace.financialTrackers)
    ? workspace.financialTrackers.filter(item => item && typeof item === 'object').map(item => ({ ...item, id: String(item.id || makeId()), title: String(item.title || 'Financial tracker') }))
    : createDefaultFinancialTrackers();
  const assigned = new Set(pillars.flatMap(pillar => pillar.goalIds));
  const unassignedGoalIds = [...new Set([...(Array.isArray(workspace.unassignedGoalIds) ? workspace.unassignedGoalIds : []).map(String), ...Object.keys(goals)])]
    .filter(id => goalIds.has(id) && !assigned.has(id));
  return { ...workspace, goals, pillars, financialTrackers, unassignedGoalIds };
}

export function assignGoalToPillar(pillars, goalId, pillarId = '') {
  const id = String(goalId);
  return (Array.isArray(pillars) ? pillars : []).map(pillar => {
    const goalIds = (pillar.goalIds || []).filter(value => value !== id);
    return { ...pillar, goalIds: pillar.id === pillarId ? [...goalIds, id] : goalIds };
  });
}

export function upsertGoal(workspace, goalId, values) {
  const id = String(goalId);
  const existing = workspace.goals?.[id] || {};
  const pillarId = values.pillarId || '';
  const unassignedGoalIds = (workspace.unassignedGoalIds || []).filter(value => value !== id);
  if (!pillarId && !unassignedGoalIds.includes(id)) unassignedGoalIds.push(id);
  return { ...workspace,
    goals: { ...(workspace.goals || {}), [id]: { ...existing, ...values } },
    pillars: assignGoalToPillar(workspace.pillars, id, pillarId),
    unassignedGoalIds,
  };
}

export function upsertPillar(workspace, pillar) {
  const id = String(pillar.id);
  const list = Array.isArray(workspace.pillars) ? workspace.pillars : [];
  const current = list.find(item => item.id === id);
  const next = current ? { ...current, ...pillar, id, goalIds: current.goalIds || [] } : { ...pillar, id, goalIds: [] };
  return { ...workspace, pillars: current ? list.map(item => item.id === id ? next : item) : [...list, next] };
}

export function upsertFinancialTracker(workspace, trackerId, values) {
  const list = Array.isArray(workspace.financialTrackers) ? workspace.financialTrackers : [];
  const existing = list.find(item => item.id === trackerId) || {};
  const tracker = { ...existing, ...values, id: String(trackerId) };
  const financialTrackers = existing.id ? list.map(item => item.id === trackerId ? tracker : item) : [...list, tracker];
  if (!existing.goalId || !workspace.goals?.[existing.goalId]) return { ...workspace, financialTrackers };
  const linked = workspace.goals[existing.goalId];
  return { ...workspace, financialTrackers, goals: { ...workspace.goals,
    [existing.goalId]: { ...linked, current: values.current ?? null, target: values.target ?? null, unit: values.unit, deadline: values.deadline || '' },
  } };
}

export function removeFinancialTracker(workspace, trackerId) {
  return { ...workspace, financialTrackers: (workspace.financialTrackers || []).filter(item => item.id !== trackerId) };
}

export function movePillar(pillars, pillarId, direction) {
  const list = [...(Array.isArray(pillars) ? pillars : [])];
  const from = list.findIndex(pillar => pillar.id === pillarId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= list.length) return pillars;
  [list[from], list[to]] = [list[to], list[from]];
  return list;
}

export function moveGoal(pillars, pillarId, goalId, direction) {
  return (Array.isArray(pillars) ? pillars : []).map(pillar => {
    if (pillar.id !== pillarId) return pillar;
    const goalIds = [...(pillar.goalIds || [])];
    const from = goalIds.indexOf(goalId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= goalIds.length) return pillar;
    [goalIds[from], goalIds[to]] = [goalIds[to], goalIds[from]];
    return { ...pillar, goalIds };
  });
}

export function moveUnassignedGoal(goalIds, goalId, direction) {
  const list = [...(Array.isArray(goalIds) ? goalIds : [])];
  const from = list.indexOf(goalId), to = from + direction;
  if (from < 0 || to < 0 || to >= list.length) return goalIds;
  [list[from], list[to]] = [list[to], list[from]];
  return list;
}

export function removeGoal(workspace, goalId) {
  const goals = { ...(workspace.goals || {}) };
  delete goals[goalId];
  return { ...workspace, goals,
    pillars: (workspace.pillars || []).map(pillar => ({ ...pillar, goalIds: (pillar.goalIds || []).filter(id => id !== goalId) })),
    financialTrackers: (workspace.financialTrackers || []).filter(tracker => tracker.goalId !== goalId),
    unassignedGoalIds: (workspace.unassignedGoalIds || []).filter(id => id !== goalId),
  };
}

export function removePillar(workspace, pillarId, destinationPillarId = '') {
  const source = (workspace.pillars || []).find(pillar => pillar.id === pillarId);
  if (!source) return workspace;
  const destinationExists = destinationPillarId && destinationPillarId !== pillarId && workspace.pillars.some(p => p.id === destinationPillarId);
  const ids = source.goalIds || [];
  const pillars = workspace.pillars.filter(pillar => pillar.id !== pillarId).map(pillar => {
    const current = (pillar.goalIds || []).filter(id => !ids.includes(id));
    return destinationExists && pillar.id === destinationPillarId ? { ...pillar, goalIds: [...current, ...ids] } : { ...pillar, goalIds: current };
  });
  const unassignedGoalIds = (workspace.unassignedGoalIds || []).filter(id => !ids.includes(id));
  if (!destinationExists) unassignedGoalIds.push(...ids.filter(id => !unassignedGoalIds.includes(id)));
  return { ...workspace, pillars, unassignedGoalIds };
}

export function resolveFinancialTracker(workspace, tracker) {
  const linkedGoal = tracker?.goalId ? workspace?.goals?.[tracker.goalId] : null;
  return linkedGoal ? { ...tracker, current: linkedGoal.current, target: linkedGoal.target, unit: linkedGoal.unit, deadline: linkedGoal.deadline } : tracker;
}

export function formatObjectiveValue(value, unit = '') {
  if (value == null || value === '') return 'Not entered';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 'Not entered';
  const label = String(unit || '').trim();
  const currency = label.toUpperCase();
  if (/^[A-Z]{3}$/.test(currency)) {
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount); }
    catch { return `${currency} ${amount.toLocaleString()}`; }
  }
  return `${amount.toLocaleString()}${label ? ` ${label}` : ''}`;
}
