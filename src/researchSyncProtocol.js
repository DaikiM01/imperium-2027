import { mergeWorkspaceThreeWay } from './workspaceMerge.js';

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const equal = (a, b) => canonical(a) === canonical(b);
function networkError(error) {
  const text = `${error?.name || ''} ${error?.message || ''}`.toLowerCase();
  return /network|failed to fetch|fetch failed|timeout|connection|offline/.test(text);
}
function stateEqual(left, right) {
  return left.exists === right.exists && (!left.exists || equal(left.record, right.record));
}

/** Reconcile one stable-ID research mutation with conditional cloud operations. */
export async function reconcileResearchOperation(operation, { read, apply, rebase = async () => true, latest = async () => operation, maxAttempts = 3 }) {
  let current = operation;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let remote;
    try { remote = await read(current.recordId); }
    catch (error) { if (networkError(error)) return { status: 'pending', operation: current, error }; throw error; }
    const target = { exists: current.targetExists, record: current.targetRecord };
    const base = { exists: current.baseExists, record: current.baseRecord };
    if (stateEqual(remote, target)) return { status: 'saved', operation: current, remote };
    let nextTarget = target;
    if (!stateEqual(remote, base)) {
      if (base.exists && target.exists && remote.exists) {
        const merged = mergeWorkspaceThreeWay(base.record, target.record, remote.record);
        if (merged.conflicts.length) return { status: 'conflict', operation: current, remote, merge: merged };
        nextTarget = { exists: true, record: merged.merged };
      } else {
        return { status: 'conflict', operation: current, remote, merge: null };
      }
    }
    const next = { ...current, baseExists: remote.exists, baseRecord: remote.exists ? remote.record : undefined,
      targetExists: nextTarget.exists, targetRecord: nextTarget.exists ? nextTarget.record : undefined };
    let persisted;
    try { persisted = await rebase(next, current, remote); }
    catch (error) { if (networkError(error)) return { status: 'pending', operation: current, error }; throw error; }
    if (!persisted) { current = await latest(); continue; }
    current = next;
    try {
      await apply(current, remote);
      const verified = await read(current.recordId);
      if (stateEqual(verified, { exists: current.targetExists, record: current.targetRecord })) {
        return { status: 'saved', operation: current, remote: verified };
      }
    } catch (error) {
      if (networkError(error)) return { status: 'pending', operation: current, error };
      if (error?.code !== 'WORKSPACE_CONFLICT' && error?.code !== 'RESEARCH_CONFLICT') throw error;
    }
  }
  const remote = await read(current.recordId);
  const base = { exists: current.baseExists, record: current.baseRecord };
  const target = { exists: current.targetExists, record: current.targetRecord };
  if (stateEqual(remote, target)) return { status: 'saved', operation: current, remote };
  if (stateEqual(remote, base)) return { status: 'pending', operation: current };
  if (base.exists && target.exists && remote.exists) {
    const merge = mergeWorkspaceThreeWay(base.record, target.record, remote.record);
    return merge.conflicts.length ? { status: 'conflict', operation: current, remote, merge } : { status: 'pending', operation: current };
  }
  return { status: 'conflict', operation: current, remote, merge: null };
}

