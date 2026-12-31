import { mergeWorkspaceThreeWay } from './workspaceMerge.js';

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const equal = (a, b) => canonical(a) === canonical(b);
function offlineError(error) {
  const text = `${error?.name || ''} ${error?.message || ''} ${error?.code || ''}`.toLowerCase();
  return /network|failed to fetch|fetch failed|timeout|connection|offline|failed to send/.test(text);
}

/** Reconcile one durable workspace operation using a cloud CAS adapter. */
export async function reconcileWorkspaceOperation(operation, { read, write, rebase = async () => true, latest = async () => operation, maxAttempts = 4 }) {
  let current = operation;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let remote;
    try { remote = await read(); }
    catch (error) { if (offlineError(error)) return { status: 'pending', operation: current, error }; throw error; }
    if (equal(remote?.workspace, current.value)) return { status: 'saved', operation: current, remote };
    let target = current.value;
    if ((remote?.updatedAt ?? null) !== (current.baseServerRevision ?? null)) {
      const merged = mergeWorkspaceThreeWay(current.baseWorkspace, current.value, remote?.workspace ?? null);
      if (merged.conflicts.length) return { status: 'conflict', operation: current, remote, merge: merged };
      target = merged.merged;
    }
    const next = { ...current, baseWorkspace: remote?.workspace ?? null, baseServerRevision: remote?.updatedAt ?? null, value: target };
    let persisted;
    try { persisted = await rebase(next, current, remote); }
    catch (error) { if (offlineError(error)) return { status: 'pending', operation: current, error }; throw error; }
    if (!persisted) { current = await latest(); continue; }
    current = next;
    try {
      const result = await write(target, remote?.updatedAt ?? null);
      const verified = await read();
      if (equal(verified?.workspace, target)) return { status: 'saved', operation: current, remote: verified || { ...remote, updatedAt: result.updatedAt } };
      current = { ...current, baseWorkspace: remote?.workspace ?? null, baseServerRevision: remote?.updatedAt ?? null };
    } catch (error) {
      if (offlineError(error)) return { status: 'pending', operation: current, error };
      if (error?.code === 'WORKSPACE_CONFLICT') continue;
      throw error;
    }
  }
  const remote = await read();
  if (equal(remote?.workspace, current.value)) return { status: 'saved', operation: current, remote };
  const merge = mergeWorkspaceThreeWay(current.baseWorkspace, current.value, remote?.workspace ?? null);
  return { status: 'conflict', operation: current, remote, merge };
}

