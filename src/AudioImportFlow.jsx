import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, LoaderCircle, RotateCcw, Upload, X } from 'lucide-react';
import { analyzeAudioImport, MEDIA_ACCEPT, prepareAudioImport } from './audioImport.js';

const labels = {
  selected: 'File selected', analyzing: 'Analyzing media', extracting: 'Extracting audio', preparing: 'Preparing audio',
  'extract-ready': 'Ready to extract audio',
  ready: 'Ready for preview', saving: 'Saving', syncing: 'Synchronizing with Audio Cloud',
  synced: 'Successfully synchronized', local: 'Saved locally · cloud sync needs attention',
};

export function AudioImportFlow({ initialFile = null, onSave, onCancel, saveLabel = 'Save audio', children = null, className = '' }) {
  const [file, setFile] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [prepared, setPrepared] = useState(null);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [done, setDone] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!prepared) { setPreviewUrl(''); return undefined; }
    const url = URL.createObjectURL(prepared);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [prepared]);

  useEffect(() => {
    if (initialFile) void select(initialFile);
    // The flow is keyed by its target so an initial source is only processed once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function select(nextFile) {
    if (!nextFile || busy) return;
    setBusy(true); setFile(nextFile); setAnalysis(null); setPrepared(null); setPreviewError(false); setDone(false); setError(''); setStage('selected');
    try {
      const result = await analyzeAudioImport(nextFile, { onStage: setStage });
      setAnalysis(result);
      if (result.needsExtraction) {
        setStage('extract-ready');
        return;
      }
      const ready = await prepareAudioImport(nextFile, { analysis: result, onStage: setStage });
      setPrepared(ready); setStage('ready');
    } catch (caught) { setError(caught?.message || 'The selected file could not be analyzed.'); setStage('error'); }
    finally { setBusy(false); }
  }

  async function extract(browserFallback = false) {
    if (!file || !analysis || busy || done) return;
    setBusy(true); setError(''); setPreviewError(false);
    try {
      const ready = await prepareAudioImport(file, { analysis, browserFallback, onStage: setStage });
      setPrepared(ready); setStage('ready');
    } catch (caught) { setError(caught?.message || 'Audio extraction failed. The selected original is still available for retry.'); setStage('error'); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!prepared || busy || done || previewError) return;
    setBusy(true); setError(''); setStage('saving');
    try {
      const result = await onSave?.(prepared, { setStage });
      if (result?.status === 'synced') { setStage('synced'); setDone(true); }
      else if (result?.status === 'local') { setStage('local'); setDone(true); setError(result.message || 'The audio was saved locally. Audio Cloud synchronization needs attention.'); }
      else { setStage('local'); setDone(true); }
    } catch (caught) { setStage('ready'); setError(caught?.message || 'The audio could not be saved. Your selected file is ready to retry.'); }
    finally { setBusy(false); }
  }

  function choose(event) {
    const nextFile = event.currentTarget.files?.[0] || null;
    event.currentTarget.value = '';
    if (nextFile) void select(nextFile);
  }

  function drop(event) {
    event.preventDefault();
    if (busy) return;
    const nextFile = event.dataTransfer?.files?.[0];
    if (nextFile) void select(nextFile);
    else { setError('Drop one audio or video file to begin.'); setStage('error'); }
  }

  return <section className={'audio-import-flow ' + className} aria-label="Audio import" onDragOver={event => event.preventDefault()} onDrop={drop}>
    {children}
    <label className="audio-import-picker">
      <Upload size={15}/><span>{file ? 'Choose a different file' : 'Choose audio or video'}</span>
      <input type="file" accept={MEDIA_ACCEPT} disabled={busy} onChange={choose}/>
    </label>
    <div className={'audio-import-status ' + (error ? 'has-error' : '')} role="status" aria-live="polite">
      {busy ? <LoaderCircle size={14} className="audio-import-spinner"/> : error ? <AlertTriangle size={14}/> : stage === 'synced' ? <Check size={14}/> : <span className="audio-import-dot"/>}
      <span>{labels[stage] || 'Select a file to begin'}</span>
      {file && <small title={file.name}>{file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MiB</small>}
    </div>
    {analysis?.needsExtraction && !prepared && !busy && <div className="audio-import-actions">
      <button type="button" className="gold-button" onClick={() => extract(false)}>Extract audio</button>
      {error && <button type="button" className="outline-button" onClick={() => extract(true)}>Use browser extraction</button>}
    </div>}
    {error && <p className="audio-import-error" role="alert">{error}</p>}
    {prepared && <div className="audio-import-preview">
      <div><span className="eyebrow">PREVIEW · {prepared.type || 'audio'}</span><strong>{prepared.name}</strong></div>
      <audio controls preload="metadata" src={previewUrl} onError={() => setPreviewError(true)} onCanPlay={() => setPreviewError(false)} />
      {previewError && <p className="audio-import-error" role="alert">This browser cannot preview the prepared audio. Export it as M4A, MP3 or WAV, then retry.</p>}
      {!done && <button type="button" className="gold-button" onClick={save} disabled={busy || previewError}>{busy ? 'Please wait…' : saveLabel}</button>}
      {done && <button type="button" className="outline-button" onClick={onCancel}><X size={14}/> Done</button>}
    </div>}
    {analysis?.needsExtraction && !prepared && !busy && <button type="button" className="text-link audio-import-retry" onClick={() => void select(file)}><RotateCcw size={13}/> Retry analysis</button>}
    {!prepared && !analysis?.needsExtraction && error && file && !busy && <button type="button" className="text-link audio-import-retry" onClick={() => void select(file)}><RotateCcw size={13}/> Retry this file</button>}
    {!done && onCancel && <button type="button" className="text-link audio-import-cancel" onClick={onCancel} disabled={busy}>Cancel</button>}
  </section>;
}

export { labels as audioImportStageLabels };
