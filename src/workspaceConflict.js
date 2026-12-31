/**
 * Checks for another device's workspace revision without racing this tab's own
 * queued compare-and-swap write. Existing conflict protection remains strict.
 */
export async function hasExternalWorkspaceRevision({ ownerId, active = true, waitForWrites, readLatest, getRevision }) {
  if (!active || !ownerId) return false;
  await waitForWrites();
  if (!active) return false;
  const beforeReadRevision = getRevision();
  let latest = await readLatest(ownerId);
  await waitForWrites();
  if (!active) return false;
  const currentRevision = getRevision();
  // If one of this tab's writes completed while the read was in flight, read
  // again against the updated CAS revision before calling it an external edit.
  if (beforeReadRevision !== currentRevision) latest = await readLatest(ownerId);
  const revision = getRevision();
  return !!(latest?.updatedAt && revision && latest.updatedAt !== revision);
}
