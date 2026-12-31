import React, { useEffect, useRef, useState } from 'react';
import { HardDrive, RefreshCw } from 'lucide-react';

const BUILD_VERSION = typeof __IMPERIUM_BUILD_VERSION__ === 'string' ? __IMPERIUM_BUILD_VERSION__ : 'development';

export function PwaUpdateNotice() {
  const [registration, setRegistration] = useState(null);
  const [available, setAvailable] = useState(false);
  const [safe, setSafe] = useState(true);
  const [applying, setApplying] = useState(false);
  const approvedRef = useRef(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined;
    let active = true;
    let interval;
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
      if (!active) return;
      setRegistration(reg);
      const check = () => {
        const waiting = Boolean(reg.waiting && navigator.serviceWorker.controller);
        setAvailable(waiting);
        const activeField = document.activeElement?.matches?.('input:not([type="submit"]), textarea, select, [contenteditable="true"]');
        const busy = document.querySelector('.dialog-backdrop, .page-content form') || activeField ||
          document.querySelector('.workspace-save-status.saving, .workspace-save-status.error, .workspace-save-status.conflict, .workspace-save-status.pending');
        setSafe(!busy);
      };
      check();
      reg.addEventListener('updatefound', check);
      interval = window.setInterval(check, 1200);
      reg.update().catch(() => {});
    }).catch(() => {});
    const onController = () => { if (approvedRef.current) window.location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', onController);
    return () => { active = false; clearInterval(interval); navigator.serviceWorker.removeEventListener('controllerchange', onController); };
  }, []);
  if (!available) return null;
  const apply = () => {
    if (!safe || !registration?.waiting) return;
    setApplying(true);
    approvedRef.current = true;
    registration.waiting.postMessage({ type: 'IMPERIUM_APPLY_UPDATE' });
  };
  return <aside className="pwa-update-notice" role="status"><div><span className="eyebrow">IMPERIUM · UPDATE READY</span><strong>A new IMPERIUM version is available.</strong><small>{safe ? 'It will apply only after you choose to update.' : 'Finish and save the current edit before applying the update.'}</small></div><button className="outline-button" type="button" disabled={!safe || applying} onClick={apply}><RefreshCw size={15}/>{applying ? 'Applying…' : 'Update safely'}</button></aside>;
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
