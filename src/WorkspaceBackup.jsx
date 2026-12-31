import React, { useState } from 'react';
import { Download, Upload, X, Cloud, ShieldCheck } from 'lucide-react';
import { collectPrivateCloudAudioReferences, collectSharedAudioReferences, createPersonalBackup, parseWorkspaceBackup, personalBackupPreview, verifyBackupAudioIntegrity } from './backupFormat.js';
import { dayKey } from './data';
import { getAudioFiles, getStorageUser, readWorkspaceSnapshot } from './storage';
import { downloadPrivateAudio, privateAudioSyncEnabled } from './privateAudioStorage.js';
import { decryptBackupPayload, downloadEncryptedBackup, encryptBackupPayload, isEncryptedBackup } from './backupEncryption.js';
import { exportSharedMusicBackup, restoreSharedMusicBackup, sharedMusicEnabled } from './sharedMusicCloud.js';

export function WorkspaceBackup({ model, records, onClose, onRestore }) {
  const [pending, setPending] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupPassword, setBackupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [encryptedSource, setEncryptedSource] = useState(null);
  const [sharedPending, setSharedPending] = useState(null);
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [currentUpdatedAt, setCurrentUpdatedAt] = useState('');
  const [summary, setSummary] = useState('');
  const [missingDetails, setMissingDetails] = useState([]);
  const passwordReady = backupPassword.length >= 12 && backupPassword === confirmPassword;
  async function choose(e) {
    const file = e.target.files[0];
    e.target.value = '';
    setPending(null); setSharedPending(null); setEncryptedSource(null); setReplaceConfirmed(false); setMessage(''); setSummary('');
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (isEncryptedBackup(json)) { setEncryptedSource(json); setMessage('Enter the backup password to verify and preview this file.'); return; }
      if (json?.format === 'imperium-shared-music') { setSharedPending(json); setMessage('Shared Music Cloud backup selected. Review it before restoring.'); return; }
      const parsed = parseWorkspaceBackup(json);
      if (parsed.ownerId !== getStorageUser()) throw new Error(parsed.ownerId ? 'This backup belongs to another IMPERIUM account.' : 'This older backup has no account identity. It cannot be restored automatically.');
      await verifyBackupAudioIntegrity(parsed.audioFiles);
      setPending(parsed);
      setCurrentUpdatedAt((await readWorkspaceSnapshot(parsed.ownerId)).updatedAt || '');
    }
    catch (err) { setMessage(err.message || 'Could not read backup.'); }
  }
  async function unlockBackup() {
    setBusy(true); setMessage('');
    try {
      const payload = await decryptBackupPayload(encryptedSource, backupPassword);
      if (payload?.format === 'imperium-shared-music') {
        setSharedPending(payload); setEncryptedSource(null); setBackupPassword('');
        setMessage('Encrypted shared-library backup verified. Review its contents and confirm the shared restore.');
        return;
      }
      const parsed = parseWorkspaceBackup(payload);
      if (parsed.ownerId !== getStorageUser()) throw new Error('This backup belongs to a different IMPERIUM account. Sign into the matching account before restoring it.');
      await verifyBackupAudioIntegrity(parsed.audioFiles);
      setPending(parsed); setEncryptedSource(null); setReplaceConfirmed(false);
      setCurrentUpdatedAt((await readWorkspaceSnapshot(parsed.ownerId)).updatedAt || '');
      setBackupPassword('');
    } catch (error) { setMessage(error.message || 'Could not unlock this backup.'); }
    finally { setBusy(false); }
  }
  async function restore() {
    setBusy(true); setMessage('');
    try {
      const currentOwner = getStorageUser();
      if (!pending?.ownerId || pending.ownerId !== currentOwner) throw new Error('This backup does not belong to the currently signed-in account.');
      if (!replaceConfirmed) throw new Error('Review the restore preview and confirm replacement before continuing.');
      await onRestore(pending); onClose();
    }
    catch (error) { setMessage(error.message || 'Restore failed. Your existing workspace has been kept.'); }
    finally { setBusy(false); }
  }
  async function download() {
    setBusy(true); setMessage('');
    try {
      if (!passwordReady) throw new Error('Enter the same backup password twice. Use at least 12 characters.');
      const localFiles = await getAudioFiles();
      const localIds = new Set(localFiles.map(file => String(file.id)));
      const cloudRefs = collectPrivateCloudAudioReferences(model).filter(reference => !localIds.has(reference.id));
      const sharedIds = new Set(collectSharedAudioReferences(model).map(reference => reference.id));
      const privateIds = new Set(collectPrivateCloudAudioReferences(model).map(reference => reference.id));
      const mergedFiles = localFiles.filter(file => !sharedIds.has(String(file.id)) || privateIds.has(String(file.id)));
      const missingAssets = [];
      for (const [index, reference] of cloudRefs.entries()) {
        setSummary(`Verifying private audio ${index + 1} of ${cloudRefs.length}…`);
        if (!privateAudioSyncEnabled) {
          missingAssets.push({ kind: 'private-audio', id: reference.id, title: reference.title, reason: 'Private audio cloud access is disabled in this build.' });
          continue;
        }
        try {
          const blob = await downloadPrivateAudio(reference.path);
          if (reference.sha256) {
            const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(value => value.toString(16).padStart(2, '0')).join('');
            if (hash !== reference.sha256.toLowerCase()) throw new Error('Cloud audio integrity check failed.');
          }
          mergedFiles.push({ id: reference.id, name: reference.title, blob });
        } catch (error) {
          missingAssets.push({ kind: 'private-audio', id: reference.id, title: reference.title, reason: error.message || 'The cloud copy could not be verified.' });
        }
      }
      const payload = await createPersonalBackup(model, records, getStorageUser(), { audioFiles: mergedFiles, missingAssets });
      const encrypted = await encryptBackupPayload(payload, backupPassword);
      const size = downloadEncryptedBackup(encrypted, `imperium-personal-backup-${dayKey()}.json.enc`);
      setSummary(`Encrypted personal backup created · ${payload.inventory.researchRecords} research records · ${payload.inventory.privateAudioFilesIncluded} private audio files · ${payload.inventory.imagesIncluded} embedded images · ${payload.inventory.sharedReferences} shared references · ${payload.inventory.missingAssets} missing assets · ${(size / 1024 / 1024).toFixed(2)} MiB · ${payload.completeness}.`);
      setMissingDetails(payload.missingAssets);
      setBackupPassword(''); setConfirmPassword('');
    }
    catch (error) { setMessage(error?.message || 'Could not prepare the workspace backup.'); }
    finally { setBusy(false); }
  }
  async function downloadEmergency() {
    setBusy(true); setMessage(''); setSummary('');
    try {
      if (!passwordReady) throw new Error('Enter the same backup password twice. Use at least 12 characters.');
      let localFiles = [], localReadFailure = false;
      try { localFiles = await getAudioFiles(); } catch { localReadFailure = true; }
      const refs = collectPrivateCloudAudioReferences(model);
      const missingAssets = [
        ...(localReadFailure ? [{ kind: 'local-audio-inventory', id: 'unavailable', title: 'Local audio inventory', reason: 'This browser could not inspect its local audio store.' }] : []),
        ...localFiles.map(file => ({ kind: 'local-audio', id: String(file.id), title: String(file.name || file.id), reason: 'Excluded from emergency data-only backup.' })),
        ...refs.map(reference => ({ kind: 'private-audio-reference', id: reference.id, title: reference.title, reason: 'Audio bytes are excluded from emergency data-only backup.' })),
      ];
      const payload = await createPersonalBackup(model, records, getStorageUser(), { emergency: true, missingAssets });
      const size = downloadEncryptedBackup(await encryptBackupPayload(payload, backupPassword), `imperium-emergency-data-${dayKey()}.json.enc`);
      setSummary(`Encrypted emergency data-only backup created · ${payload.inventory.workspaceRecords} workspace sections · ${payload.inventory.researchRecords} research records · ${payload.inventory.imagesIncluded} embedded images · ${payload.inventory.missingAssets} media items excluded · ${(size / 1024 / 1024).toFixed(2)} MiB. This is not a complete media backup.`);
      setBackupPassword(''); setConfirmPassword('');
    } catch (error) { setMessage(error.message || 'Emergency backup could not be created.'); }
    finally { setBusy(false); }
  }
  async function downloadShared() {
    setBusy(true); setMessage(''); setSummary('');
    try {
      if (!passwordReady) throw new Error('Enter the same backup password twice. Use at least 12 characters.');
      if (!sharedMusicEnabled) throw new Error('Shared Music Cloud is not enabled for this build. No audio was exported.');
      const payload = await exportSharedMusicBackup();
      const size = downloadEncryptedBackup(await encryptBackupPayload(payload, backupPassword), `imperium-shared-music-${dayKey()}.json.enc`);
      setSummary(`Encrypted shared-library backup verified · ${payload.trackCount} tracks · ${payload.objectCount} unique cloud files · ${(size / 1024 / 1024).toFixed(2)} MiB. Personal playlists and private voice recordings are excluded.`);
      setBackupPassword(''); setConfirmPassword('');
    } catch (error) { setMessage(error.message || 'Shared Music Cloud backup could not be verified.'); }
    finally { setBusy(false); }
  }
  async function restoreShared() {
    setBusy(true); setMessage('');
    try {
      const result = await restoreSharedMusicBackup(sharedPending, { confirmSharedChanges: true });
      setSummary(`Shared Music Cloud restore verified · ${result.restoredCount} tracks. Existing cloud objects were not deleted.`);
      setSharedPending(null);
    } catch (error) { setMessage(error.message || 'Shared Music Cloud restore failed.'); }
    finally { setBusy(false); }
  }
  return <div className="dialog-backdrop" onMouseDown={() => !busy && onClose()}>
    <section className="dialog" role="dialog" aria-modal="true" aria-label="Workspace backup" onMouseDown={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'Escape' && !busy) onClose(); }}>
      <div className="dialog-heading"><h2>Workspace backup</h2><button className="small-icon" onClick={onClose} disabled={busy} aria-label="Close"><X size={18}/></button></div>
      <div className="backup-content">
        <p>Personal and shared-library backups are separate. Personal exports include workspace and research records, embedded images, available private audio and stable shared-track references. Shared Music Cloud exports include only the authorized shared library and its verified audio objects.</p>
        <p className="form-note">Backups are encrypted in this browser with a password you choose. IMPERIUM never stores it. Losing it makes that backup unrecoverable. Store the exported file somewhere outside this device.</p>
        <div className="backup-password-grid">
          <label>Backup password<input type="password" autoComplete="new-password" value={backupPassword} minLength="12" onChange={event => setBackupPassword(event.target.value)} placeholder="At least 12 characters" disabled={busy}/></label>
          <label>Confirm password<input type="password" autoComplete="new-password" value={confirmPassword} minLength="12" onChange={event => setConfirmPassword(event.target.value)} disabled={busy}/></label>
        </div>
        <div className="backup-actions">
          <button className="outline-button" onClick={download} disabled={busy || !passwordReady}><ShieldCheck size={16}/> Encrypted personal backup</button>
          <button className="outline-button" onClick={downloadEmergency} disabled={busy || !passwordReady}><Download size={16}/> Emergency data-only backup</button>
          <button className="outline-button" onClick={downloadShared} disabled={busy || !sharedMusicEnabled || !passwordReady}><Cloud size={16}/> Encrypted Shared Music Cloud backup</button>
        </div>
        <label className="outline-button import-label"><Upload size={16}/> Choose encrypted or legacy backup<input type="file" accept=".enc,.json,application/json" onChange={choose} disabled={busy}/></label>
        {encryptedSource && <div className="backup-preview panel"><p>This file is encrypted. Enter its password to authenticate and inspect its contents before restoring.</p><button className="outline-button" onClick={unlockBackup} disabled={busy || !backupPassword}>{busy ? 'Verifying…' : 'Unlock backup preview'}</button></div>}
        {pending && (() => {
          const preview = personalBackupPreview(pending);
          const older = pending.createdAt && currentUpdatedAt && Date.parse(pending.createdAt) < Date.parse(currentUpdatedAt);
          return <div className="backup-preview panel"><div className="backup-preview-title"><ShieldCheck size={17}/><strong>Personal restore preview</strong></div>
            <p>{preview.type === 'emergency-data-only' ? 'Emergency data-only backup. Media bytes are intentionally not included.' : preview.completeness}</p>
            <dl><div><dt>Backup date</dt><dd>{preview.createdAt ? new Date(preview.createdAt).toLocaleString() : 'Legacy format — timestamp unavailable'}</dd></div><div><dt>Trades · habits · journal · board</dt><dd>{preview.trades} · {preview.habits} · {preview.journalEntries} · {preview.boardItems}</dd></div><div><dt>Research · private audio · images</dt><dd>{preview.researchRecords} · {preview.privateAudioFiles} · {preview.images}</dd></div><div><dt>Shared references · missing assets</dt><dd>{preview.sharedReferences} · {preview.missingAssets}</dd></div></dl>
            {older && <p className="form-error">This backup predates the current cloud workspace revision. Replacing the current workspace can remove newer records. Download a fresh backup first.</p>}
            {preview.missingAssets > 0 && <p className="form-note">Some media is absent. It will remain listed as unavailable; the restore will not claim a complete media recovery.</p>}
            <label className="backup-confirm"><input type="checkbox" checked={replaceConfirmed} onChange={event => setReplaceConfirmed(event.target.checked)}/> I confirmed this account, reviewed the inventory and understand that restoring replaces its workspace and research.</label>
            <div className="toolbar"><button className="outline-button" onClick={() => { setPending(null); setReplaceConfirmed(false); }} disabled={busy}>Cancel restore</button><button className="danger-button" onClick={restore} disabled={busy || !replaceConfirmed}>{busy ? 'Restoring…' : 'Restore this account'}</button></div>
          </div>;
        })()}
        {sharedPending && <div className="backup-preview panel"><div className="backup-preview-title"><Cloud size={17}/><strong>Shared Music Cloud restore preview</strong></div><p>{sharedPending.trackCount} track records · {sharedPending.objectCount} unique audio objects · library membership is checked again before restore.</p><p className="form-note">This operation can add or update songs visible to both authorized members. It does not delete cloud objects. Conflicting IDs or content hashes stop the restore for review.</p><label className="backup-confirm"><input type="checkbox" checked={replaceConfirmed} onChange={event => setReplaceConfirmed(event.target.checked)}/> I understand this restore changes the shared library for both members.</label><div className="toolbar"><button className="outline-button" onClick={() => { setSharedPending(null); setReplaceConfirmed(false); }} disabled={busy}>Cancel</button><button className="danger-button" onClick={restoreShared} disabled={busy || !replaceConfirmed}>{busy ? 'Verifying…' : 'Restore shared library'}</button></div></div>}
        {message && <p role="alert" className="form-error">{message}</p>}
        {summary && <p className="backup-summary" role="status">{summary}</p>}
        {missingDetails.length > 0 && <details className="backup-missing-details"><summary>Review items that need attention</summary>{missingDetails.map((item, index) => <p key={`${item.kind}:${item.id}:${index}`}>{item.title || 'Untitled media'} · {item.reason}</p>)}</details>}
      </div>
    </section>
  </div>;
}
