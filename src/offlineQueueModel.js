export function nextWorkspaceOperation({ userId, cached, existing, value, operationId, now = new Date().toISOString() }) {
  if (!userId || cached?.userId !== userId) throw new Error('The local workspace belongs to a different account.');
  if (!Object.hasOwn(cached, 'workspace')) throw new Error('A verified workspace snapshot is required before queuing a change.');
  if (existing?.userId && existing.userId !== userId) throw new Error('A pending operation belongs to a different account.');
  if (existing?.state === 'conflict') {
    const error = new Error('Resolve the saved workspace conflict before making more offline changes.');
    error.code = 'WORKSPACE_CONFLICT';
    throw error;
  }
  return {
    ...(existing || {}),
    operationId: existing?.operationId || operationId,
    userId,
    recordId: 'workspace',
    operationType: 'workspace',
    baseServerRevision: existing && Object.hasOwn(existing, 'baseServerRevision') ? existing.baseServerRevision : cached.serverRevision ?? null,
    baseWorkspace: existing && Object.hasOwn(existing, 'baseWorkspace') ? existing.baseWorkspace : cached.serverWorkspace ?? cached.workspace,
    value,
    state: 'pending',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    attemptCount: existing?.attemptCount || 0,
    conflict: null,
  };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
export function workspaceOperationAlreadyApplied(operation, remote) {
  return canonical(operation.value) === canonical(remote?.workspace);
}

