import React, { useState } from 'react';
import { X, Check, Trash2 } from 'lucide-react';
import { readPicture } from './storage';
import { dayKey } from './data';

export function Editor({ title, children, onClose, onSave, onDelete, initialPicture = '', className = '', saveLabel = 'Save' }) {
  const [picture, setPicture] = useState(initialPicture);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function save(event) {
    event.preventDefault();
    if (busy || saving) return;
    setSaving(true);
    setError('');
    try { await onSave(Object.fromEntries(new FormData(event.currentTarget)), picture); }
    catch (saveError) { setError(saveError?.message || 'Your changes could not be confirmed as saved. Retry or export the pending workspace copy.'); }
    finally { setSaving(false); }
  }
  async function remove() {
    if (!confirmDelete) { setConfirmDelete(true); return; }
    if (saving) return;
    setSaving(true); setError('');
    try { await onDelete(); }
    catch (saveError) { setError(saveError?.message || 'Deletion could not be confirmed. Retry or export the pending workspace copy.'); }
    finally { setSaving(false); }
  }
  async function choosePicture(e) {
    const file = e.target.files[0];
    if (!file) return;
    setBusy(true); setError('');
    try { setPicture(await readPicture(file)); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const tradeEditor = className.split(/\s+/).includes('trade-editor');
  return <div className={'dialog-backdrop ' + (tradeEditor ? 'trade-editor-backdrop' : '')} onMouseDown={() => { if (!saving && !busy) onClose(); }}>
    <section className={'dialog ' + className} role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'Escape' && !saving && !busy) onClose(); }}>
      <div className="dialog-heading"><h2>{title}</h2><button type="button" className="small-icon" onClick={onClose} aria-label="Close" disabled={saving || busy}><X size={18}/></button></div>
      <form className={'dialog-form ' + (tradeEditor ? 'trade-dialog-form' : '')} onSubmit={save} onInvalidCapture={event => {
        if (!tradeEditor) return;
        const target = event.target;
        const section = target.closest?.('details.trade-form-section');
        if (section) section.open = true;
        requestAnimationFrame(() => target.scrollIntoView?.({ block: 'center' }));
      }}>
        <div className="dialog-form-content">
          {typeof children === 'function' ? children({ choosePicture, picture, setPicture, clearPicture: () => { setPicture(''); setError(''); } }) : children}
        </div>
        {error && <p className="form-error dialog-save-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          {onDelete && <button type="button" className="danger-button" onClick={remove} disabled={busy || saving}><Trash2 size={15}/> {confirmDelete ? 'Confirm delete' : 'Delete'}</button>}
          <button type="button" className="outline-button dialog-cancel" onClick={onClose} disabled={busy || saving}>Cancel</button>
          <button type="submit" className="gold-button" disabled={busy || saving}><Check size={16}/> {saving ? 'Saving…' : busy ? 'Processing…' : saveLabel}</button>
        </div>
      </form>
    </section>
  </div>;
}
export function Field({ label, name, value = '', type = 'text', ...props }) {
  return <label>{label}<input name={name} type={type} defaultValue={value ?? ''} {...props}/></label>;
}
export function TextField({ label, name, value = '', ...props }) {
  return <label>{label}<textarea name={name} defaultValue={value ?? ''} {...props}/></label>;
}
export function PictureField({ choosePicture, picture, clearPicture }) {
  return <div className="picture-field">
    <label>Picture or screenshot<input type="file" accept="image/*" onChange={choosePicture}/></label>
    {picture && <><img src={picture} alt="Selected preview"/><button className="text-link" type="button" onClick={clearPicture}>Remove picture</button></>}
  </div>;
}
export function nullableNumber(value) {
  return value === '' || value === undefined ? null : Number(value);
}
export const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
export const todayDefault = dayKey;
