const MISSING = Symbol('missing');

function clone(value) {
  if (value === MISSING) return MISSING;
  if (typeof structuredClone === 'function') return structuredClone(value);
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
function canonical(value) {
  if (value === MISSING) return 'missing';
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
function same(a, b) { return canonical(a) === canonical(b); }
function pack(value) { return value === MISSING ? { exists: false } : { exists: true, value: clone(value) }; }
function unpack(value) { return value?.exists === false ? MISSING : clone(value?.value); }
function pathLabel(tokens) {
  return tokens.map(token => token.type === 'id' ? `record ${token.value}` : token.type === 'order' ? 'order' : token.value)
    .filter(Boolean).join(' › ') || 'workspace';
}
function isRecordArray(value) {
  return Array.isArray(value) && value.every(item => item && typeof item === 'object' && !Array.isArray(item) && typeof item.id === 'string') &&
    new Set(value.map(item => item.id)).size === value.length;
}
function conflict(base, local, remote, tokens, conflicts, kind = 'simultaneous-edit') {
  conflicts.push({ path: pathLabel(tokens), tokens: clone(tokens), kind, base: pack(base), local: pack(local), remote: pack(remote) });
  return clone(local);
}

function mergeArray(base, local, remote, tokens, conflicts) {
  const baseMap = new Map(base.map(item => [item.id, item]));
  const localMap = new Map(local.map(item => [item.id, item]));
  const remoteMap = new Map(remote.map(item => [item.id, item]));
  const ids = [...new Set([...base.map(item => item.id), ...remote.map(item => item.id), ...local.map(item => item.id)])];
  const merged = new Map();
  for (const id of ids) {
    const item = mergeValue(baseMap.has(id) ? baseMap.get(id) : MISSING,
      localMap.has(id) ? localMap.get(id) : MISSING,
      remoteMap.has(id) ? remoteMap.get(id) : MISSING,
      [...tokens, { type: 'id', value: id }], conflicts);
    if (item !== MISSING) merged.set(id, item);
  }
  const baseOrder = base.map(item => item.id);
  const localBaseOrder = local.map(item => item.id).filter(id => baseMap.has(id));
  const remoteBaseOrder = remote.map(item => item.id).filter(id => baseMap.has(id));
  let primaryOrder;
  if (same(localBaseOrder, baseOrder)) primaryOrder = remoteBaseOrder;
  else if (same(remoteBaseOrder, baseOrder) || same(localBaseOrder, remoteBaseOrder)) primaryOrder = localBaseOrder;
  else {
    primaryOrder = localBaseOrder;
    const orderToken = [...tokens, { type: 'order' }];
    conflicts.push({ path: pathLabel(orderToken), tokens: clone(orderToken), kind: 'simultaneous-reorder',
      base: pack(baseOrder), local: pack(localBaseOrder), remote: pack(remoteBaseOrder) });
  }
  const resultIds = [...primaryOrder.filter(id => merged.has(id))];
  for (const item of remote) if (merged.has(item.id) && !resultIds.includes(item.id)) resultIds.push(item.id);
  for (const item of local) if (merged.has(item.id) && !resultIds.includes(item.id)) resultIds.push(item.id);
  for (const id of ids) if (merged.has(id) && !resultIds.includes(id)) resultIds.push(id);
  return resultIds.map(id => merged.get(id));
}

function mergeValue(base, local, remote, tokens, conflicts) {
  if (same(local, remote)) return clone(local);
  if (same(local, base)) return clone(remote);
  if (same(remote, base)) return clone(local);
  if (base === MISSING || local === MISSING || remote === MISSING) return conflict(base, local, remote, tokens, conflicts, base !== MISSING && (local === MISSING || remote === MISSING) ? 'delete-versus-edit' : 'simultaneous-create');
  if (Array.isArray(base) && isRecordArray(base) && isRecordArray(local) && isRecordArray(remote)) {
    return mergeArray(base, local, remote, tokens, conflicts);
  }
  const allObjects = [base, local, remote].every(value => value && typeof value === 'object' && !Array.isArray(value));
  if (allObjects) {
    const result = {};
    for (const key of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])) {
      const child = mergeValue(Object.hasOwn(base, key) ? base[key] : MISSING,
        Object.hasOwn(local, key) ? local[key] : MISSING,
        Object.hasOwn(remote, key) ? remote[key] : MISSING,
        [...tokens, { type: 'key', value: key }], conflicts);
      if (child !== MISSING) result[key] = child;
    }
    return result;
  }
  return conflict(base, local, remote, tokens, conflicts);
}

export function mergeWorkspaceThreeWay(base, local, remote) {
  const conflicts = [];
  const merged = mergeValue(base ?? MISSING, local ?? MISSING, remote ?? MISSING, [], conflicts);
  return { merged: merged === MISSING ? null : merged, conflicts };
}

function applyAt(root, tokens, packedValue) {
  const value = unpack(packedValue);
  if (!tokens.length) return value === MISSING ? null : value;
  const [head, ...tail] = tokens;
  if (head.type === 'key') {
    const next = clone(root);
    if (!next || typeof next !== 'object' || Array.isArray(next)) return root;
    if (!tail.length && value === MISSING) delete next[head.value];
    else next[head.value] = applyAt(next[head.value], tail, packedValue);
    return next;
  }
  if (head.type === 'id') {
    const next = [...(Array.isArray(root) ? root : [])];
    const index = next.findIndex(item => String(item?.id) === head.value);
    if (!tail.length) {
      if (value === MISSING) { if (index >= 0) next.splice(index, 1); }
      else if (index >= 0) next[index] = value;
      else next.push(value);
    } else if (index >= 0) next[index] = applyAt(next[index], tail, packedValue);
    return next;
  }
  if (head.type === 'order') {
    const current = Array.isArray(root) ? root : [];
    const ordered = Array.isArray(value) ? value : [];
    const ids = [...ordered.filter(id => current.some(item => String(item?.id) === id)),
      ...current.map(item => String(item?.id)).filter(id => !ordered.includes(id))];
    const byId = new Map(current.map(item => [String(item?.id), item]));
    return ids.map(id => byId.get(id)).filter(Boolean);
  }
  return root;
}

export function resolveWorkspaceMerge(mergeResult, choices = {}) {
  return (mergeResult?.conflicts || []).reduce((workspace, item) => {
    const choice = choices[item.path] === 'remote' ? item.remote : item.local;
    return applyAt(workspace, item.tokens, choice);
  }, clone(mergeResult?.merged));
}
