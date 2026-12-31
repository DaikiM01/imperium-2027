import { mergeWorkspaceThreeWay } from './workspaceMerge.js';

function canonical(value) {
  // Supabase stores workspace snapshots as JSONB. Compare the same JSON-safe
  // shape that the database can return: object properties with undefined
  // values are omitted and undefined array entries become null. This avoids
  // treating a successful JSONB write as different merely because the in-memory
  // model includes optional properties such as audio-track peaks: undefined.
  const serialized = JSON.stringify(value);
  const jsonValue = serialized === undefined ? undefined : JSON.parse(serialized);
  const sortJson = item => {
    if (Array.isArray(item)) return `[${item.map(sortJson).join(',')}]`;
    if (item && typeof item === 'object') return `{${Object.keys(item).sort().map(key => `${JSON.stringify(key)}:${sortJson(item[key])}`).join(',')}}`;
    return JSON.stringify(item);
  };
  return jsonValue === undefined ? 'undefined' : sortJson(jsonValue);
}
const equal = (a, b) => canonical(a) === canonical(b);

const diagnosticFieldTypes = {
  phase: 'string', reason: 'string', state: 'string', operationState: 'string',
  disposition: 'string', errorName: 'string', errorCode: 'string-or-null',
  revision: 'string-or-null', baseRevision: 'string-or-null', remoteRevision: 'string-or-null',
  expectedRevision: 'string-or-null', returnedRevision: 'string-or-null',
  attempt: 'number', attempts: 'number', attemptCount: 'number', conflictCount: 'number',
  pendingWorkspaceCount: 'number', affectedRows: 'number-or-null', httpStatus: 'number-or-null',
  hasWorkspace: 'boolean', targetAlreadyPresent: 'boolean', accepted: 'boolean',
  targetMatches: 'boolean', returnedRevisionMatches: 'boolean', offline: 'boolean',
  acknowledged: 'boolean',
};

/** Keep opt-in diagnostics to a strict, non-content field allowlist. */
export function sanitizeWorkspaceSyncDiagnostic(operation, detail = {}) {
  const operationId = typeof operation?.operationId === 'string' ? operation.operationId.slice(0, 8) : '';
  const safe = { operation: operationId };
  for (const [key, kind] of Object.entries(diagnosticFieldTypes)) {
    if (!Object.hasOwn(detail || {}, key)) continue;
    const value = detail[key];
    const valid = kind === 'string' ? typeof value === 'string'
      : kind === 'string-or-null' ? value === null || typeof value === 'string'
        : kind === 'number' ? Number.isFinite(value)
          : kind === 'number-or-null' ? value === null || Number.isFinite(value)
            : typeof value === 'boolean';
    if (valid) safe[key] = value;
  }
  return safe;
}
function offlineError(error) {
  const text = `${error?.name || ''} ${error?.message || ''} ${error?.code || ''}`.toLowerCase();
  return /network|failed to fetch|fetch failed|timeout|connection|offline|failed to send/.test(text);
}

/** Reconcile one durable workspace operation using a cloud CAS adapter. */
export async function reconcileWorkspaceOperation(operation, { read, write, rebase = async () => true, latest = async () => operation, maxAttempts = 4, onDiagnostic = () => {} }) {
  const diagnostic = detail => { try { onDiagnostic(detail); } catch { /* Diagnostics must never affect a save. */ } };
  let current = operation;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let remote;
    try {
      remote = await read();
      diagnostic({ phase: 'read', attempt: attempt + 1, revision: remote?.updatedAt ?? null,
        hasWorkspace: remote?.workspace != null, targetAlreadyPresent: equal(remote?.workspace, current.value) });
    } catch (error) {
      diagnostic({ phase: 'read-error', attempt: attempt + 1, errorName: error?.name || 'Error', errorCode: error?.code || null, offline: offlineError(error) });
      if (offlineError(error)) return { status: 'pending', operation: current, error };
      throw error;
    }
    if (equal(remote?.workspace, current.value)) return { status: 'saved', operation: current, remote };
    let target = current.value;
    if ((remote?.updatedAt ?? null) !== (current.baseServerRevision ?? null)) {
      const merged = mergeWorkspaceThreeWay(current.baseWorkspace, current.value, remote?.workspace ?? null);
      diagnostic({ phase: 'merge', attempt: attempt + 1, baseRevision: current.baseServerRevision ?? null,
        remoteRevision: remote?.updatedAt ?? null, conflictCount: merged.conflicts.length });
      if (merged.conflicts.length) return { status: 'conflict', operation: current, remote, merge: merged };
      target = merged.merged;
    }
    const next = { ...current, baseWorkspace: remote?.workspace ?? null, baseServerRevision: remote?.updatedAt ?? null, value: target };
    let persisted;
    try {
      persisted = await rebase(next, current, remote);
      diagnostic({ phase: 'local-rebase', attempt: attempt + 1, accepted: Boolean(persisted), revision: remote?.updatedAt ?? null });
    } catch (error) {
      diagnostic({ phase: 'local-rebase-error', attempt: attempt + 1, errorName: error?.name || 'Error', errorCode: error?.code || null, offline: offlineError(error) });
      if (offlineError(error)) return { status: 'pending', operation: current, error };
      throw error;
    }
    if (!persisted) { current = await latest(); continue; }
    current = next;
    try {
      diagnostic({ phase: 'conditional-write-start', attempt: attempt + 1, expectedRevision: remote?.updatedAt ?? null });
      const result = await write(target, remote?.updatedAt ?? null);
      diagnostic({ phase: 'conditional-write-confirmed', attempt: attempt + 1, affectedRows: result?.affectedRows ?? null, returnedRevision: result?.updatedAt ?? null });
      const verified = await read();
      const targetMatches = equal(verified?.workspace, target);
      diagnostic({ phase: 'readback', attempt: attempt + 1, revision: verified?.updatedAt ?? null,
        targetMatches, returnedRevisionMatches: verified?.updatedAt === result?.updatedAt });
      if (targetMatches) return { status: 'saved', operation: current, remote: verified || { ...remote, updatedAt: result.updatedAt } };
      current = { ...current, baseWorkspace: remote?.workspace ?? null, baseServerRevision: remote?.updatedAt ?? null };
    } catch (error) {
      diagnostic({ phase: 'conditional-write-error', attempt: attempt + 1, reason: error?.syncDiagnostic?.reason || (error?.code === 'WORKSPACE_CONFLICT' ? 'zero-rows-or-unique-conflict' : 'request-error'),
        errorName: error?.name || 'Error', errorCode: error?.syncDiagnostic?.code ?? error?.code ?? null,
        httpStatus: error?.syncDiagnostic?.status ?? null, offline: offlineError(error) });
      if (offlineError(error)) return { status: 'pending', operation: current, error };
      if (error?.code === 'WORKSPACE_CONFLICT') continue;
      throw error;
    }
  }
  const remote = await read();
  if (equal(remote?.workspace, current.value)) return { status: 'saved', operation: current, remote };
  const merge = mergeWorkspaceThreeWay(current.baseWorkspace, current.value, remote?.workspace ?? null);
  diagnostic({ phase: 'retry-budget-exhausted', attempts: maxAttempts, revision: remote?.updatedAt ?? null,
    conflictCount: merge.conflicts.length, targetAlreadyPresent: equal(remote?.workspace, current.value) });
  if (merge.conflicts.length) return { status: 'conflict', operation: current, remote, merge };
  // Repeated compare-and-swap races can exhaust the retry budget even when
  // three-way merging finds no competing field edits. Keep that operation
  // retryable; presenting it as a conflict would leave the user with no choice
  // to make and could strand a safely mergeable change in the outbox.
  const error = new Error('The workspace changed repeatedly while saving. Non-conflicting changes remain queued for a safe retry.');
  error.code = 'WORKSPACE_SYNC_CONTENTION';
  return { status: 'pending', operation: current, remote, merge, error };
}

