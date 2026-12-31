import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { HardDrive, RefreshCw, Save } from 'lucide-react';

const BUILD_VERSION = typeof __IMPERIUM_BUILD_VERSION__ === 'string' ? __IMPERIUM_BUILD_VERSION__ : 'development';
const updateListeners = new Set();
let updateRegistration = null;
let updateRegistrationPromise = null;
const observedRegistrations = new WeakSet();
let updateApproved = false;
let updateState = { available: false, checking: false, applying: false, error: '', version: '', checkedAt: null };
function publishUpdateState(patch) {
  updateState = { ...updateState, ...patch };
  for (const listener of updateListeners) listener();
}
function subscribeUpdateState(listener) { updateListeners.add(listener); return () => updateListeners.delete(listener); }
const getUpdateSnapshot = () => updateState;
export function usePwaUpdateStatus() {
  return useSyncExternalStore(subscribeUpdateState, getUpdateSnapshot, getUpdateSnapshot);
}
export function canApplyPwaUpdate({ activeEdit = false, activeWorkout = false, backupActive = false, pendingOperations = false } = {}) {
  return !activeEdit && !activeWorkout && !backupActive && !pendingOperations;
}
function hasDirtyForm(form) {
  if (!form) return false;
  return [...form.querySelectorAll('input, textarea, select')].some(field => {
    if (field.type === 'file') return Boolean(field.files?.length);
    if (field.type === 'checkbox' || field.type === 'radio') return field.checked !== field.defaultChecked;
    if (field instanceof HTMLSelectElement) return [...field.options].some(option => option.selected !== option.defaultSelected);
    return field.value !== field.defaultValue;
  });
}
function pageHasUnsafeEdits() {
  const activeField = document.activeElement?.matches?.('input:not([type="submit"]):not([type="button"]), textarea, select, [contenteditable="true"]');
  const blockingDialog = [...document.querySelectorAll('.dialog-backdrop .dialog')].some(dialog => !dialog.classList.contains('settings-editor'));
  const dirtyForm = [...document.querySelectorAll('.page-content form, .settings-editor .dialog-form')].some(hasDirtyForm);
  return Boolean(activeField || blockingDialog || dirtyForm);
}
async function readWaitingVersion(worker) {
  if (!worker || typeof MessageChannel === 'undefined') return '';
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(() => { channel.port1.close(); resolve(''); }, 900);
    channel.port1.onmessage = event => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(typeof event.data?.version === 'string' ? event.data.version : '');
    };
    worker.postMessage({ type: 'IMPERIUM_GET_VERSION' }, [channel.port2]);
  });
}
function observeRegistration(registration) {
  updateRegistration = registration;
  if (observedRegistrations.has(registration)) return;
  observedRegistrations.add(registration);
  const check = async () => {
    const available = Boolean(registration.waiting && navigator.serviceWorker.controller);
    const version = available ? await readWaitingVersion(registration.waiting) : '';
    publishUpdateState({ available, version, applying: available ? updateState.applying : false });
  };
  check();
  registration.addEventListener('updatefound', () => {
    publishUpdateState({ checking: true, error: '' });
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed' || installing.state === 'redundant') {
        publishUpdateState({ checking: false });
        check();
      }
    });
  });
}
export function PwaUpdateNotice() {
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined;
    let active = true;
    if (!updateRegistrationPromise) {
      updateRegistrationPromise = navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
        .catch(error => { updateRegistrationPromise = null; throw error; });
    }
    updateRegistrationPromise.then(registration => { if (active) { observeRegistration(registration); registration.update().catch(() => {}); } }).catch(() => {});
    const onController = () => { if (updateApproved) { try { localStorage.setItem('imperium-last-safe-update', new Date().toISOString()); } catch {} window.location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', onController);
    const interval = window.setInterval(() => updateRegistration?.update().catch(() => {}), 6 * 60 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(interval);
      navigator.serviceWorker.removeEventListener('controllerchange', onController);
    };
  }, []);
  return null;
}
export function PwaUpdateSettingsPanel({ activeWorkout = false, backupActive = false, pendingOperations = false }) {
  const state = usePwaUpdateStatus();
  const blocked = activeWorkout || backupActive || pendingOperations;
  const [message, setMessage] = useState('');
  const [lastApplied, setLastApplied] = useState(() => { try { return localStorage.getItem('imperium-last-safe-update') || ''; } catch { return ''; } });
  async function checkForUpdates() {
    if (!('serviceWorker' in navigator)) { setMessage('This browser does not support application update checks.'); return; }
    setMessage('');
    publishUpdateState({ checking: true, error: '' });
    try {
      if (!updateRegistration) {
        updateRegistration = await (updateRegistrationPromise ||= navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }));
        observeRegistration(updateRegistration);
      }
      await updateRegistration.update();
      await new Promise(resolve => window.setTimeout(resolve, 120));
      const available = Boolean(updateRegistration.waiting && navigator.serviceWorker.controller);
      const version = available ? await readWaitingVersion(updateRegistration.waiting) : '';
      publishUpdateState({ checking: false, available, version, checkedAt: Date.now(), error: '' });
      setMessage(available ? 'A verified application update is ready.' : 'No application update is currently available.');
    } catch (error) {
      publishUpdateState({ checking: false, error: error?.message || 'The update check could not finish.' });
    }
  }
  async function applyUpdate() {
    const activeEdit = pageHasUnsafeEdits();
    if (!canApplyPwaUpdate({ activeEdit, activeWorkout, backupActive, pendingOperations })) {
      const reason = activeEdit ? 'Close or finish the active edit first.' : backupActive ? 'Wait until backup generation or restore finishes.' : activeWorkout ? 'Finish or pause the active workout first.' : 'Confirm or resolve pending workspace changes first.';
      publishUpdateState({ error: `The update is paused. ${reason}` });
      return;
    }
    if (!updateRegistration?.waiting) {
      publishUpdateState({ available: false, error: 'The waiting update is no longer available. Check again.' });
      return;
    }
    updateApproved = true;
    publishUpdateState({ applying: true, error: '' });
    updateRegistration.waiting.postMessage({ type: 'IMPERIUM_APPLY_UPDATE' });
  }
  return <section className="pwa-update-settings panel" aria-label="Application updates">
    <div className="pwa-readiness-head"><div><span className="eyebrow">APPLICATION & UPDATES</span><h3>Application updates</h3></div><RefreshCw size={18}/></div>
    <dl><div><dt>Current version</dt><dd>{BUILD_VERSION}</dd></div>
      <div><dt>Update status</dt><dd>{state.applying ? 'Applying after your request' : state.available ? 'Update ready' : state.checking ? 'Checking' : 'Current'}</dd></div>
      {state.available && <div><dt>Available version</dt><dd>{state.version || 'Verified new build'}</dd></div>}
      {state.checkedAt && <div><dt>Last check</dt><dd>{new Date(state.checkedAt).toLocaleString()}</dd></div>}
      <div><dt>Last successful update</dt><dd>{lastApplied ? new Date(lastApplied).toLocaleString() : 'Not recorded on this device'}</dd></div>
    </dl>
    <div className="pwa-readiness-actions">
      <button className="outline-button" type="button" disabled={state.checking || state.applying} onClick={checkForUpdates}><RefreshCw size={14}/>{state.checking ? 'Checking…' : 'Check for updates'}</button>
      {state.available && <button className="gold-button" type="button" disabled={state.applying || blocked} onClick={applyUpdate}><RefreshCw size={14}/>{state.applying ? 'Applying…' : 'Update safely'}</button>}
    </div>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {message && <p className="form-note" role="status">{message}</p>}
    <p className="form-note">Updates are never applied automatically. An update is blocked while a form has unsaved input, a workout or backup is active, or workspace changes are pending. Updates preserve account data and device storage.</p>
  </section>;
}
export function SaveChangesButton({ onSaveChanges, className = '' }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function save() {
    if (busy || typeof onSaveChanges !== 'function') return;
    setBusy(true); setError(''); setMessage('Saving changes…');
    try {
      const result = await onSaveChanges();
      if (result?.status === 'conflict') { setError('A newer cloud version needs review. Your changes remain on this device.'); setMessage(''); }
      else if (result?.status === 'pending') setMessage('Saved on this device — cloud synchronization is pending.');
      else if (result?.status === 'device') setMessage('Saved on this device.');
      else setMessage('All changes saved.');
    } catch (saveError) {
      setMessage('');
      setError(saveError?.message || 'Changes could not be confirmed. Retry is available.');
    } finally { setBusy(false); }
  }
  return <div className={'save-changes-control ' + className}>
    <button type="button" className="gold-button" disabled={busy || !onSaveChanges} onClick={save}><Save size={15}/>{busy ? 'Saving changes…' : 'Save changes'}</button>
    {(message || error) && <span className={error ? 'form-error' : 'form-note'} role={error ? 'alert' : 'status'}>{error || message}</span>}
  </div>;
}

export function PwaReadinessPanel() {
  const [details, setDetails] = useState({ usage: null, quota: null, persistent: null, cache: null, installed: false });
  const [message, setMessage] = useState('');
  async function refresh() {
    const storage = navigator.storage;
    let usage = null, quota = null, persistent = null, cache = null;
    if (storage?.estimate) {
      try { const result = await storage.estimate(); usage = Number.isFinite(result.usage) ? result.usage : null; quota = Number.isFinite(result.quota) ? result.quota : null; } catch {}
    }
    if (storage?.persisted) { try { persistent = await storage.persisted(); } catch {} }
    if ('caches' in window) {
      try {
        const names = (await caches.keys()).filter(name => name.startsWith('imperium-shell-'));
        let bytes = 0;
        for (const name of names) for (const request of await (await caches.open(name)).keys()) {
          const response = await (await caches.open(name)).match(request);
          if (response) bytes += (await response.clone().arrayBuffer()).byteLength;
        }
        cache = names.length ? { ready: true, bytes } : { ready: false, bytes: 0 };
      } catch { cache = null; }
    }
    setDetails({ usage, quota, persistent, cache, installed: Boolean(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone) });
  }
  useEffect(() => { refresh(); }, []);
  const mb = value => value == null ? 'Unavailable' : `${(value / 1024 / 1024).toFixed(1)} MiB`;
  const requestPersistent = async () => {
    if (!navigator.storage?.persist) { setMessage('This browser does not provide a persistent-storage request.'); return; }
    try { const granted = await navigator.storage.persist(); setDetails(current => ({ ...current, persistent: granted })); setMessage(granted ? 'Persistent storage was granted by the browser.' : 'The browser did not grant persistent storage. It may still remove cached application files.'); }
    catch { setMessage('The browser could not check persistent storage.'); }
  };
  return <section className="pwa-readiness panel" aria-label="Device storage and application readiness"><div className="pwa-readiness-head"><div><span className="eyebrow">DEVICE READINESS</span><h3>Application and storage</h3></div><HardDrive size={18}/></div>
    <dl><div><dt>Installed display</dt><dd>{details.installed ? 'Standalone app' : 'Browser'}</dd></div><div><dt>Application version</dt><dd>{BUILD_VERSION}</dd></div><div><dt>App shell cache</dt><dd>{details.cache == null ? 'Unavailable' : details.cache.ready ? `Ready · ${mb(details.cache.bytes)}` : 'Not cached'}</dd></div><div><dt>Origin storage used</dt><dd>{mb(details.usage)}</dd></div><div><dt>Estimated quota</dt><dd>{mb(details.quota)}</dd></div><div><dt>Persistent storage</dt><dd>{details.persistent == null ? 'Unavailable' : details.persistent ? 'Granted' : 'Not granted'}</dd></div><div><dt>Last confirmed cloud sync</dt><dd>Unavailable here</dd></div><div><dt>Last successful backup</dt><dd>Not recorded on this device</dd></div></dl>
    <div className="pwa-readiness-actions"><button className="outline-button" type="button" onClick={requestPersistent}>Request persistent storage</button><button className="text-link" type="button" onClick={refresh}>Refresh measurements</button></div>
    {message && <p role="status" className="form-note">{message}</p>}<p className="form-note">Storage estimates are browser-provided and can change. Persistent storage reduces eviction risk but does not guarantee that the operating system will retain private device data. IMPERIUM keeps an account-scoped offline workspace copy after a successful online load; check Settings for pending synchronization and conflicts. Background sync is not guaranteed while the app is closed.</p>
    <p className="form-note">To install on iPhone: open IMPERIUM in Safari, tap Share, then Add to Home Screen. Each account signs in normally; the app uses the same website and Supabase workspace.</p>
  </section>;
}
