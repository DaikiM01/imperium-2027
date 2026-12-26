import React, { useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { downloadWorkspaceBackup, parseWorkspaceBackup } from './backupFormat.js';
import { dayKey } from './data';
import { getAudioFiles } from './storage';

export function WorkspaceBackup({ model, records, onClose, onRestore }) {
  const [pending, setPending] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function choose(e) {
    const file = e.target.files[0];
    e.target.value = '';
    setPending(null); setMessage('');
    if (!file) return;
    try { setPending(parseWorkspaceBackup(JSON.parse(await file.text()))); }
    catch (err) { setMessage(err.message || 'Could not read backup.'); }
  }
  async function restore() {
    setBusy(true); setMessage('');
    try { await onRestore(pending); onClose(); }
    catch { setMessage('Restore failed. Your existing workspace has been kept.'); }
    finally { setBusy(false); }
  }
  async function download() {
    setBusy(true); setMessage('');
    try { await downloadWorkspaceBackup(model, records, dayKey(), await getAudioFiles()); }
    catch { setMessage('Could not prepare the workspace backup.'); }
    finally { setBusy(false); }
  }
  return <div className="dialog-backdrop" onMouseDown={() => !busy && onClose()}>
    <section className="dialog" role="dialog" aria-modal="true" aria-label="Workspace backup" onMouseDown={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'Escape' && !busy) onClose(); }}>
      <div className="dialog-heading"><h2>Workspace backup</h2><button className="small-icon" onClick={onClose} disabled={busy} aria-label="Close"><X size={18}/></button></div>
      <div className="backup-content">
        <p>Download your workspace, including journals, pictures, research and audio files. Transfer the file yourself to restore it on another device.</p>
        <p className="form-note">Backups contain your private entries. Store and transfer them with care. Changes do not sync automatically.</p>
        <button className="outline-button" onClick={download} disabled={busy}><Download size={16}/> Download backup</button>
        <label className="outline-button import-label"><Upload size={16}/> Choose backup to restore<input type="file" accept=".json,application/json" onChange={choose} disabled={busy}/></label>
        {pending && <div className="panel"><p>Restoring replaces this device’s workspace and research. Download a backup of the current workspace first if you want to keep it.</p>
          <div className="toolbar"><button className="outline-button" onClick={() => setPending(null)} disabled={busy}>Cancel</button>
            <button className="danger-button" onClick={restore} disabled={busy}>{busy ? 'Restoring…' : 'Replace local workspace'}</button></div></div>}
        {message && <p role="alert" className="form-error">{message}</p>}
      </div>
    </section>
  </div>;
}
