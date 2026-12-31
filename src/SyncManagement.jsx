import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Cloud, RefreshCw } from 'lucide-react';
import { getOfflineSyncStatus, resolvePendingResearchConflict, resolvePendingWorkspaceConflict, synchronizePendingResearch, synchronizePendingWorkspace } from './storage.js';

export function SyncManagement({ userId, onResult }) {
  const [state, setState] = useState(null);
  const [choices, setChoices] = useState({});
  const [researchChoices, setResearchChoices] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function refresh() {
    try { setState(await getOfflineSyncStatus(userId)); setError(''); }
    catch (failure) { setError(failure?.message || 'Synchronization details are unavailable.'); }
  }
  useEffect(() => { refresh(); }, [userId]);
  const operations = state?.conflicts || [];
  const workspaceConflict = operations.find(item => item.operationType === 'workspace');
  const conflicts = workspaceConflict?.conflict?.merge?.conflicts || [];
  const researchConflicts = operations.filter(item => item.operationType === 'research');
  const allChosen = conflicts.length > 0 && conflicts.every(item => choices[item.path] === 'local' || choices[item.path] === 'remote');
  const run = async action => {
    setBusy(true); setError('');
    try {
      const result = await action();
      await onResult?.(result);
      await refresh();
      if (result?.status === 'pending') {
        const message = result.error?.code === 'WORKSPACE_SYNC_CONTENTION'
          ? result.error.message
          : typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'The changes are safe on this device. Cloud synchronization will retry when the connection returns.'
            : 'The changes are safe on this device, but cloud confirmation is still pending. Retry synchronization when the connection is stable.';
        setError(message);
      }
    } catch (failure) { setError(failure?.message || 'Synchronization did not complete. Your saved device copy remains available.'); }
    finally { setBusy(false); }
  };
  const date = value => value ? new Date(value).toLocaleString() : 'Not yet confirmed';
  return <section className="sync-management panel" aria-label="Workspace synchronization management">
    <div className="sync-management-head"><div><span className="eyebrow">INDEPENDENCE · SYNC</span><h3>Device and cloud changes</h3></div><Cloud size={18}/></div>
    <dl className="sync-management-summary">
      <div><dt>Pending operations</dt><dd>{state?.pendingCount ?? '…'}</dd></div>
      <div><dt>Last confirmed cloud sync</dt><dd>{date(state?.lastConfirmedAt)}</dd></div>
      <div><dt>This device</dt><dd>{state?.hasCachedWorkspace ? 'Verified account copy available' : 'No verified copy yet'}</dd></div>
    </dl>
    <div className="sync-management-actions">
      <button className="outline-button" type="button" disabled={busy || (!state?.pendingCount && !operations.length)} onClick={() => run(async () => {
        const workspace = await synchronizePendingWorkspace(userId);
        const research = await synchronizePendingResearch(userId);
        return { ...workspace, status: workspace.status === 'conflict' || research.status === 'conflict' ? 'conflict' : workspace.status === 'pending' || research.status === 'pending' ? 'pending' : 'saved',
          pendingCount: (workspace.pendingCount || 0) + (research.pendingCount || 0), researchChanged: (state?.researchPendingCount || 0) > 0 };
      })}><RefreshCw size={15}/>{busy ? 'Checking…' : 'Retry synchronization'}</button>
      <button className="text-link" type="button" onClick={refresh}>Refresh status</button>
    </div>
    {workspaceConflict && <div className="sync-conflict-review" role="alert">
      {conflicts.length ? <>
        <div className="sync-conflict-title"><AlertTriangle size={17}/><strong>Choose how to resolve each newer change</strong></div>
        <p className="form-note">Both device and cloud copies are retained. Select the version to keep for every conflict before syncing.</p>
        {conflicts.map(item => <label className="sync-conflict-choice" key={item.path}><span>{item.path} <small>{item.kind === 'delete-versus-edit' ? ' · delete versus edit' : item.kind === 'simultaneous-reorder' ? ' · ordering' : ''}</small></span>
          <select value={choices[item.path] || ''} onChange={event => setChoices(current => ({ ...current, [item.path]: event.target.value }))}>
            <option value="">Choose version…</option><option value="local">Keep this device</option><option value="remote">Use cloud version</option>
          </select>
        </label>)}
        <button className="gold-button" type="button" disabled={busy || !allChosen} onClick={() => run(() => resolvePendingWorkspaceConflict(userId, choices))}><Check size={15}/>Resolve and sync</button>
      </> : <>
        <div className="sync-conflict-title"><AlertTriangle size={17}/><strong>Both versions can be combined safely</strong></div>
        <p className="form-note">No field-level conflict needs a choice. Retry to preserve and synchronize the combined changes.</p>
        <button className="gold-button" type="button" disabled={busy} onClick={() => run(async () => {
          const workspace = await synchronizePendingWorkspace(userId);
          const research = await synchronizePendingResearch(userId);
          return { ...workspace, status: workspace.status === 'conflict' || research.status === 'conflict' ? 'conflict' : workspace.status === 'pending' || research.status === 'pending' ? 'pending' : 'saved',
            pendingCount: (workspace.pendingCount || 0) + (research.pendingCount || 0) };
        })}><RefreshCw size={15}/>{busy ? 'Retrying…' : 'Combine changes and retry'}</button>
      </>}
    </div>}
    {researchConflicts.map(item => <div className="sync-conflict-review" role="alert" key={item.operationId}>
      <div className="sync-conflict-title"><AlertTriangle size={17}/><strong>Research changes need a choice</strong></div>
      <p className="form-note">This Academy/research record changed on another device. Both copies remain saved. Choose one copy to continue.</p>
      <label className="sync-conflict-choice"><span>Research record</span><select value={researchChoices[item.operationId] || ''} onChange={event => setResearchChoices(current => ({ ...current, [item.operationId]: event.target.value }))}>
        <option value="">Choose version…</option><option value="local">Keep this device</option><option value="remote">Use cloud version</option>
      </select></label>
      <button className="gold-button" type="button" disabled={busy || !researchChoices[item.operationId]} onClick={() => run(async () => ({ ...await resolvePendingResearchConflict(userId, item.operationId, researchChoices[item.operationId]), researchChanged: true }))}><Check size={15}/>Resolve research change</button>
    </div>)}
    {error && <p className="sync-message" role="status">{error}</p>}
    <p className="form-note">Offline access is available only after this account has loaded a verified copy on this device. Private records stay in this account’s local database and are not put in the public app cache. Device storage is not encrypted by this app; keep the device protected and do not use offline access on a shared profile. Browser and iPhone operating systems may evict local data, so keep encrypted backups.</p>
  </section>;
}

