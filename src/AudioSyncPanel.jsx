import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Cloud, CloudOff, Loader2, RefreshCw } from 'lucide-react';
import { buildAudioSyncPlan } from './audioSync.js';
import { getAudioFiles, getStorageUser } from './storage.js';
import { privateAudioSyncEnabled, privateAudioUsage } from './privateAudioStorage.js';
import { synchronizeLocalAudio } from './audioSyncRunner.js';

const rowKey = row => `${row.kind}:${row.profile || ''}:${row.recordId || row.fileId}`;
const audioConfigKey = config => JSON.stringify([
  (config.tracks || []).map(item => [item.id, item.hasFile, item.localUpdatedAt]),
  ['masculine', 'feminine'].map(profile => (config.voice?.bank?.[profile] || []).map(item => [item.id, item.audioId, item.localUpdatedAt])),
  config.voice?.recordings,
  (config.privateAudioFiles || []).map(item => [item.id, item.audioId, item.category, item.localUpdatedAt]),
]);
const labelForFile = file => file?.name || (file?.id?.startsWith('steward-') ? 'Voice recording' : 'Unlinked audio file');

export function AutomaticAudioSync({ config, persistAudio, ready = true }) {
  const owner = getStorageUser();
  const signature = audioConfigKey(config);
  const attempted = useRef('');
  const persistRef = useRef(persistAudio);
  const configRef = useRef(config);
  persistRef.current = persistAudio;
  configRef.current = config;
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => { attempted.current = ''; setOnline(false); };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  useEffect(() => {
    if (!privateAudioSyncEnabled || !ready || !owner) return;
    if (!online) { attempted.current = ''; return; }
    const key = `${owner}:${signature}`;
    if (attempted.current === key) return;
    attempted.current = key;
    synchronizeLocalAudio({ accountId: owner, getConfig: () => configRef.current, persistAudio: updater => persistRef.current(updater) })
      .then(result => window.dispatchEvent(new CustomEvent('imperium-audio-cloud-verified', { detail: { accountId: owner, paths: [...(result.verifiedCloudPaths || [])] } })))
      .catch(() => { /* The visible Audio Cloud panel reports actionable errors from saved per-file state. */ });
  }, [owner, signature, ready, online]);

  return null;
}

function groupStatus(references, files, statuses) {
  if (!references.length) return 'empty';
  const states = references.map(item => {
    const transient = statuses[rowKey(item)];
    if (transient?.status === 'uploading') return 'uploading';
    if (transient?.status === 'failed' || item.syncStatus === 'upload-failed' || ['original-required', 'previous-cloud-copy', 'cloud-match-ambiguous', 'cloud-check-failed'].includes(item.status)) return 'attention';
    if (item.status === 'cloud-unverified') return 'checking';
    if (item.status === 'cloud-synced') return 'synced';
    if (files.some(file => String(file?.id) === String(item.fileId))) return 'pending';
    return 'attention';
  });
  if (states.includes('attention')) return 'attention';
  if (states.includes('uploading')) return 'uploading';
  if (states.includes('pending')) return 'pending';
  return 'synced';
}

function referencesFor(plan, group) {
  const refs = [...plan.jobs, ...plan.missing];
  if (group === 'music') return refs.filter(item => item.kind === 'track');
  if (group === 'steward') return refs.filter(item => ['voice', 'legacy-voice'].includes(item.kind) && item.profile === 'masculine');
  return refs.filter(item => ['voice', 'legacy-voice'].includes(item.kind) && item.profile === 'feminine');
}

function rowLabel(item) {
  if (item.name) return item.name;
  if (item.kind === 'track') return 'Music track';
  if (item.profile === 'masculine') return 'The Steward recording';
  if (item.profile === 'feminine') return 'The Oracle recording';
  return 'Private audio';
}

export function AudioSyncPanel({ config, persistAudio = () => Promise.resolve() }) {
  const [files, setFiles] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [statuses, setStatuses] = useState({});
  const [manualBusy, setManualBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [usage, setUsage] = useState(null);
  const [usageError, setUsageError] = useState('');
  const [verifiedCloudPaths, setVerifiedCloudPaths] = useState(null);
  const [ambiguous, setAmbiguous] = useState([]);
  const [cloudCheckErrors, setCloudCheckErrors] = useState([]);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const accountId = getStorageUser();
  const referencesKey = audioConfigKey(config);
  const configRef = useRef(config), persistRef = useRef(persistAudio);
  configRef.current = config; persistRef.current = persistAudio;

  async function refresh() {
    const owner = getStorageUser();
    if (!owner) { setFiles([]); setLoadError('Sign in to inspect this account’s audio.'); return; }
    try {
      const localFiles = await getAudioFiles();
      if (getStorageUser() !== owner) return;
      setFiles(Array.isArray(localFiles) ? localFiles : []);
      setLoadError('');
    } catch (error) { setLoadError(error?.message || 'The local audio library could not be read.'); }
  }

  async function loadUsage() {
    const owner = getStorageUser();
    if (!privateAudioSyncEnabled || !owner) { setUsage(null); return; }
    try {
      const value = await privateAudioUsage();
      if (getStorageUser() !== owner) return;
      setUsage(value); setUsageError('');
    } catch (error) { setUsage(null); setUsageError(error?.message || 'Cloud storage usage is unavailable.'); }
  }

  async function runCloudCheck(confirmedUnlinked = []) {
    if (!privateAudioSyncEnabled || !accountId || !online) return null;
    const result = await synchronizeLocalAudio({
      accountId, getConfig: () => configRef.current, persistAudio: updater => persistRef.current(updater), confirmedUnlinked,
      onProgress: ({ reference, status, progress, error }) => setStatuses(current => ({
        ...current, [rowKey(reference)]: { status, progress, error },
      })),
    });
    if (getStorageUser() === accountId) {
      setVerifiedCloudPaths(result.verifiedCloudPaths || new Set());
      setAmbiguous(result.ambiguous || []);
      setCloudCheckErrors(result.cloudCheckErrors || []);
      window.dispatchEvent(new CustomEvent('imperium-audio-cloud-verified', { detail: { accountId, paths: [...(result.verifiedCloudPaths || [])] } }));
    }
    return result;
  }

  useEffect(() => { setStatuses({}); setSelected(new Set()); refresh(); }, [accountId, referencesKey]);
  useEffect(() => { setUsage(null); setUsageError(''); loadUsage(); }, [accountId]);
  useEffect(() => {
    let active = true;
    setVerifiedCloudPaths(null); setAmbiguous([]); setCloudCheckErrors([]);
    if (!privateAudioSyncEnabled || !accountId || !online) return () => { active = false; };
    runCloudCheck().catch(error => {
      if (active && getStorageUser() === accountId) setCloudCheckErrors([{ category: '', error: error?.message || 'Cloud availability could not be checked.' }]);
    });
    return () => { active = false; };
  }, [accountId, online]);
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);
  useEffect(() => {
    const receive = event => {
      if (event.detail?.accountId !== accountId) return;
      const key = `${event.detail.kind}:${event.detail.profile || ''}:${event.detail.recordId}`;
      setStatuses(current => ({ ...current, [key]: { status: event.detail.status, progress: event.detail.progress, error: event.detail.error } }));
    };
    window.addEventListener('imperium-audio-sync-progress', receive);
    return () => window.removeEventListener('imperium-audio-sync-progress', receive);
  }, [accountId]);

  useEffect(() => {
    const receive = event => {
      if (event.detail?.accountId !== accountId) return;
      setVerifiedCloudPaths(new Set(Array.isArray(event.detail.paths) ? event.detail.paths : []));
    };
    window.addEventListener('imperium-audio-cloud-verified', receive);
    return () => window.removeEventListener('imperium-audio-cloud-verified', receive);
  }, [accountId]);

  const plan = useMemo(() => buildAudioSyncPlan(config, files, [...selected], verifiedCloudPaths), [config, files, selected, verifiedCloudPaths]);
  for (const reference of ambiguous) {
    if (!files.some(file => String(file?.id) === reference.fileId && file?.blob)) {
      plan.missing = plan.missing.map(item => rowKey(item) === rowKey(reference) ? { ...item, status: 'cloud-match-ambiguous' } : item);
    }
  }
  for (const item of [...plan.jobs, ...plan.missing]) {
    if (item.status === 'original-required' && cloudCheckErrors.some(error => !error.category || error.category === item.category)) item.status = 'cloud-check-failed';
  }
  const allReferences = [...plan.jobs, ...plan.missing];
  const groupItems = {
    steward: referencesFor(plan, 'steward'),
    oracle: referencesFor(plan, 'oracle'),
    music: referencesFor(plan, 'music'),
  };
  const groups = [
    ['steward', 'The Steward'], ['oracle', 'The Oracle'], ['music', 'Music Bank'],
  ].map(([key, label]) => ({ key, label, state: verifiedCloudPaths === null && groupItems[key].some(item => item.cloudPath || item.previousCloudPath) ? 'checking' : groupStatus(groupItems[key], files, statuses) }));
  const stateLabel = state => ({ empty: 'Ready', synced: 'Synchronized', pending: 'Pending sync', checking: 'Checking cloud', attention: 'Needs attention', uploading: 'Synchronizing' }[state] || 'Ready');
  const active = Object.values(statuses).filter(value => value?.status === 'uploading');
  const failed = Object.values(statuses).some(value => value?.status === 'failed') || allReferences.some(item => item.status === 'original-required' || item.syncStatus === 'upload-failed');
  const unresolvedOriginals = plan.missing.some(item => item.status === 'original-required');
  const cloudNeedsReview = allReferences.some(item => ['cloud-match-ambiguous', 'cloud-check-failed'].includes(item.status));
  const hasUnlinked = plan.unlinked.length > 0;
  const pending = plan.jobs.length > 0 || hasUnlinked;
  const averageProgress = active.length ? Math.round(active.reduce((sum, item) => sum + (item.progress || 0), 0) / active.length) : 0;
  let overall = 'All audio synchronized';
  if (!privateAudioSyncEnabled) overall = 'Cloud sync unavailable';
  else if (!online) overall = 'Offline — awaiting connection';
  else if (active.length) overall = `Synchronizing audio · ${averageProgress}%`;
  else if (verifiedCloudPaths === null && allReferences.some(item => item.cloudPath || item.previousCloudPath)) overall = 'Checking private cloud audio';
  else if (failed) overall = 'Some files require attention';
  else if (cloudNeedsReview) overall = 'Some files require attention';
  else if (pending) overall = 'Pending synchronization';
  else if (!allReferences.length && !files.length) overall = 'No audio to synchronize';

  async function synchronizeSelected() {
    if (!privateAudioSyncEnabled || manualBusy || !accountId) return;
    setManualBusy(true);
    try {
      const result = await runCloudCheck([...selected]);
      setSelected(new Set());
      if (result?.failed) setUsageError(`${result.failed} item${result.failed === 1 ? '' : 's'} need retry. Local originals were kept.`);
      else if (result?.cloudCheckErrors?.length) setUsageError('Some cloud files could not be verified. Retry when your connection is stable.');
      else setUsageError('');
      await refresh();
      await loadUsage();
    } catch (error) { setLoadError(error?.message || 'Audio synchronization could not start.'); }
    finally { setManualBusy(false); }
  }

  return <section className="audio-sync-panel studio-card" aria-labelledby="audio-sync-title">
    <div className="audio-sync-heading">
      <div><span className="eyebrow">IMPERIUM · AUDIO CLOUD</span><h2 id="audio-sync-title">Your sound. Everywhere.</h2></div>
      <span className={'audio-cloud-overall ' + (failed ? 'attention' : active.length ? 'uploading' : '')} aria-live="polite">
        {active.length ? <Loader2 size={15} className="audio-cloud-spin"/> : failed ? <AlertTriangle size={15}/> : online ? <Cloud size={15}/> : <CloudOff size={15}/>}
        {overall}
      </span>
    </div>
    <div className="audio-cloud-collections" aria-label="Audio collection synchronization status">
      {groups.map(group => <div className={'audio-cloud-collection ' + group.state} key={group.key}>
        <span className="audio-cloud-dot" aria-hidden="true">{group.state === 'synced' ? <Check size={12}/> : group.state === 'uploading' ? <Loader2 size={12}/> : group.state === 'attention' ? <AlertTriangle size={12}/> : <Cloud size={12}/>}</span>
        <span><strong>{group.label}</strong><small>{stateLabel(group.state)}</small></span>
      </div>)}
    </div>
    <details className="audio-sync-manage">
      <summary>Manage synchronization <RefreshCw size={14}/></summary>
      <div className="audio-sync-manage-body">
        <div className="audio-sync-manage-meta"><span>{files.length} local file{files.length === 1 ? '' : 's'}</span>{usage && <span>Cloud · {usage.files} files · {(usage.bytes / (1024 * 1024)).toFixed(1)} MiB</span>}</div>
        {loadError && <p role="alert" className="form-error">{loadError}</p>}
        {usageError && <p role={usageError.includes('need retry') ? 'alert' : 'status'} className={usageError.includes('need retry') ? 'form-error' : 'source-note'}>{usageError}</p>}
        {plan.unlinked.length > 0 && <div className="audio-sync-unlinked"><strong>Files without a matching account record</strong><p>Choose only files you recognize as belonging to this account. Unselected files stay on this device.</p>
          {plan.unlinked.map(file => <label key={file.id}><input type="checkbox" checked={selected.has(String(file.id))} onChange={event => setSelected(current => {
            const next = new Set(current); if (event.target.checked) next.add(String(file.id)); else next.delete(String(file.id)); return next;
          })}/><span>{labelForFile(file)} <small>{((Number(file.blob?.size) || 0) / (1024 * 1024)).toFixed(1)} MiB · confirmation required</small></span></label>)}
        </div>}
        <ul className="audio-sync-jobs">{allReferences.map(item => {
          const transient = statuses[rowKey(item)];
          const status = transient?.status === 'uploading' ? `Synchronizing · ${transient.progress || 0}%` : transient?.status === 'failed' || item.syncStatus === 'upload-failed' ? 'Upload failed — retry' : verifiedCloudPaths === null && (item.cloudPath || item.previousCloudPath) ? 'Checking cloud' : item.status === 'cloud-synced' ? 'Cloud synchronized' : item.status === 'original-required' ? 'Original file required' : item.status === 'previous-cloud-copy' ? 'Previous cloud copy available' : item.status === 'cloud-match-ambiguous' ? 'Cloud match needs confirmation' : item.status === 'cloud-check-failed' ? 'Cloud availability unverified' : item.status === 'cloud-unverified' ? 'Checking cloud' : 'Pending synchronization';
          const error = transient?.error || item.syncError;
          return <li key={rowKey(item)}><span>{rowLabel(item)}<small>{item.kind === 'track' ? 'Music Bank' : item.profile === 'masculine' ? 'The Steward' : item.profile === 'feminine' ? 'The Oracle' : 'Private audio'}</small>{error && <small className="audio-sync-error">{error}</small>}</span><strong className={transient?.status || item.status || ''}>{status}</strong></li>;
        })}</ul>
        {cloudCheckErrors.length > 0 && <p role="status" className="source-note">Cloud availability could not be verified for some categories. Retry before recovering or uploading any original files.</p>}
        {allReferences.some(item => item.status === 'cloud-match-ambiguous') && <p role="status" className="source-note">More than one private cloud file matches a recording. No association was guessed; confirmation is required before linking a copy.</p>}
        {unresolvedOriginals && !cloudNeedsReview && <p className="source-note">No usable cloud copy or local original was found for some recordings. Recover them from the original device or upload them again; nothing was removed.</p>}
        {privateAudioSyncEnabled && <button type="button" className="text-link audio-sync-recovery" onClick={synchronizeSelected} disabled={manualBusy || active.length > 0 || !online || (!files.length && !plan.jobs.length && !cloudCheckErrors.length)}>
          {manualBusy ? 'Synchronizing…' : selected.size ? `Synchronize selected local files · ${selected.size}` : 'Synchronize existing audio library'}
        </button>}
        {!privateAudioSyncEnabled && <p className="source-note">Private audio sync is disabled until Storage ownership verification is complete.</p>}
      </div>
    </details>
  </section>;
}
