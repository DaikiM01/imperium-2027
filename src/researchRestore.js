function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sameStoredJson(left, right) {
  return canonicalJson(left) === canonicalJson(right);
}

export class ResearchRestoreConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ResearchRestoreConflictError';
    this.code = 'WORKSPACE_CONFLICT';
  }
}

/**
 * Pre-stage only missing records. Existing research is left untouched until the
 * workspace revision has been confirmed, so a stale restore cannot overwrite it.
 */
export async function stageResearchSnapshot(records, { readAll, insert, verifyOwner }) {
  if (!Array.isArray(records)) throw new Error('The backup research inventory is invalid.');
  const target = new Map();
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || target.has(record.id)) throw new Error('The backup contains a missing or duplicate research identifier.');
    target.set(record.id, record);
  }

  await verifyOwner();
  const rows = await readAll();
  const existing = new Set((rows || []).map(row => String(row.record_id)));
  const initialIds = new Set(existing);
  for (const record of records) {
    await verifyOwner();
    const id = String(record.id);
    if (existing.has(id)) continue;
    try {
      await insert(record);
    } catch (error) {
      if (error?.code !== '23505') throw error;
      const raced = (await readAll()).some(row => String(row.record_id) === id);
      if (!raced) throw error;
    }
    existing.add(id);
  }

  return { targetIds: new Set(target.keys()), initialIds };
}

export async function applyResearchSnapshot(records, stageResult, { readAll, insert, updateIfUnchanged, removeIfUnchanged, verifyOwner }) {
  const target = new Map((records || []).map(record => [String(record.id), record]));
  const targetIds = stageResult?.targetIds;
  const initialIds = stageResult?.initialIds;
  if (!(targetIds instanceof Set) || !(initialIds instanceof Set) || targetIds.size !== target.size || [...target.keys()].some(id => !targetIds.has(id))) {
    throw new Error('The backup research inventory changed during restore.');
  }
  await verifyOwner();
  let rows = await readAll();
  let existing = new Map((rows || []).map(row => [String(row.record_id), row.record]));
  for (const record of records || []) {
    await verifyOwner();
    const id = String(record.id);
    if (!existing.has(id)) {
      try {
        await insert(record);
        existing.set(id, record);
      } catch (error) {
        if (error?.code !== '23505') throw error;
        rows = await readAll();
        const raced = (rows || []).find(row => String(row.record_id) === id);
        if (!raced) throw error;
        if (!sameStoredJson(raced.record, record)) {
          const updated = await updateIfUnchanged(id, raced.record, record);
          if (!updated) throw new ResearchRestoreConflictError(`Research record “${id}” changed during restore and was kept. Review the conflict before retrying.`);
        }
        existing.set(id, record);
      }
      continue;
    }
    const previous = existing.get(id);
    if (sameStoredJson(previous, record)) continue;
    const updated = await updateIfUnchanged(id, previous, record);
    if (!updated) throw new ResearchRestoreConflictError(`Research record “${id}” changed during restore and was kept. Review the conflict before retrying.`);
    existing.set(id, record);
  }

  // Delete only rows that exist in the fresh list and whose contents still
  // match that list. Newer/unknown rows are never silently removed.
  await verifyOwner();
  rows = await readAll();
  for (const row of rows || []) {
    const id = String(row.record_id);
    if (target.has(id) || !initialIds.has(id)) continue;
    await verifyOwner();
    const removed = await removeIfUnchanged(id, row.record);
    if (!removed) throw new ResearchRestoreConflictError(`Research record “${id}” changed during restore and was kept. Review the conflict before retrying.`);
  }

  await verifyOwner();
  rows = await readAll();
  const final = new Map((rows || []).map(row => [String(row.record_id), row.record]));
  if (final.size !== target.size || [...target].some(([id, record]) => !final.has(id) || !sameStoredJson(final.get(id), record))) {
    throw new ResearchRestoreConflictError('Research changed before restore verification completed. Newer entries were kept; review the conflict before retrying.');
  }
  return true;
}

export async function restoreResearchSnapshot(records, operations) {
  const stageResult = await stageResearchSnapshot(records, operations);
  await applyResearchSnapshot(records, stageResult, operations);
  return stageResult.targetIds;
}
