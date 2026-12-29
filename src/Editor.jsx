import React, { useState } from 'react';
import { X, Check, Trash2 } from 'lucide-react';
import { readPicture } from './storage';
import { dayKey } from './data';

export function Editor({ title, children, onClose, onSave, onDelete, initialPicture = '', className = '' }) {
  const [picture, setPicture] = useState(initialPicture);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function choosePicture(e) {
    const file = e.target.files[0];
    if (!file) return;
    setBusy(true); setError('');
    try { setPicture(await readPicture(file)); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="dialog-backdrop" onMouseDown={onClose}>
    <section className={'dialog ' + className} role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="dialog-heading"><h2>{title}</h2><button className="small-icon" onClick={onClose} aria-label="Close"><X size={18}/></button></div>
      <form className="dialog-form" onSubmit={e => {
        e.preventDefault();
        if (!busy && !error) onSave(Object.fromEntries(new FormData(e.currentTarget)), picture);
      }}>
        {typeof children === 'function' ? children({ choosePicture, picture, setPicture, clearPicture: () => { setPicture(''); setError(''); } }) : children}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          {onDelete && <button type="button" className="danger-button" onClick={() => confirmDelete ? onDelete() : setConfirmDelete(true)}><Trash2 size={15}/> {confirmDelete ? 'Confirm delete' : 'Delete'}</button>}
          <button type="submit" className="gold-button" disabled={busy}><Check size={16}/> {busy ? 'Processing…' : 'Save'}</button>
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
