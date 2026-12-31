/** Serialize workspace sync attempts from tabs sharing this browser origin.
 * Server-side compare-and-swap remains the authority across devices.
 */
export function withWorkspaceSyncLock(userId, task, lockManager = globalThis.navigator?.locks) {
  if (!userId) return Promise.reject(new Error('A signed-in account is required to synchronize its workspace.'));
  if (typeof lockManager?.request !== 'function') return Promise.resolve().then(task);
  return lockManager.request(`imperium-workspace-sync:${userId}`, { mode: 'exclusive' }, task);
}
