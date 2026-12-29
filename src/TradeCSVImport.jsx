import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { csvTradeFields, mapCsvTrades, parseCsv, suggestedCsvMapping } from './tradeCsv';
import { buildTradeRecord } from './tradingAnalytics';

export default function TradeCSVImport({ existingTrades, onImport, onClose }) {
  const [fileName,setFileName]=useState(''); const [headers,setHeaders]=useState([]); const [rows,setRows]=useState([]);
  const [mapping,setMapping]=useState({}); const [error,setError]=useState(''); const [result,setResult]=useState(null);
  async function readFile(event){const file=event.target.files?.[0];event.target.value='';if(!file)return;setError('');setResult(null);setFileName(file.name);
    try{const parsed=parseCsv(await file.text());if(!parsed.headers.length)throw new Error('The CSV file has no header row.');setHeaders(parsed.headers);setRows(parsed.rows);setMapping(suggestedCsvMapping(parsed.headers));}
    catch(err){setError(err.message||'Could not read this CSV file.');setHeaders([]);setRows([]);}}
  const preview=mapCsvTrades(rows,mapping,existingTrades,buildTradeRecord);
  function commit(){if(!preview.added.length){setError('No new identifiable rows are ready to import.');return;}onImport(preview.added);setResult({added:preview.added.length,duplicates:preview.duplicates.length});}
  return <section className="panel trade-import-panel"><div className="section-heading"><div><span className="eyebrow">TRADE JOURNAL IMPORT</span><h2>Map and review CSV</h2></div><button type="button" className="text-link" onClick={onClose}>Close</button></div>
    <p className="source-note">Choose the source columns for each field. Nothing is saved until you review the mapping and import. Existing matching trades are skipped.</p>
    <label className="trade-csv-file">CSV file<input type="file" accept=".csv,text/csv" onChange={readFile}/></label>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {headers.length>0&&<><p className="source-note">{fileName} · {rows.length} rows detected.</p><div className="trade-csv-map">{csvTradeFields.map(field=><label key={field}>{field}<select value={mapping[field]||''} onChange={e=>setMapping({...mapping,[field]:e.target.value})}><option value="">Do not import</option>{headers.map(header=><option key={header} value={header}>{header}</option>)}</select></label>)}</div>
      <div className="table-wrap trade-csv-preview"><table><thead><tr>{['Date','Instrument','Direction','Net P/L','Strategy'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{preview.added.slice(0,8).map((row,index)=><tr key={index}><td>{row.entryDate||'—'}</td><td>{row.instrument||'—'}</td><td>{row.direction||'—'}</td><td>{row.netPnl==null?'—':row.netPnl}</td><td>{row.strategy||'—'}</td></tr>)}</tbody></table></div>
      <p className="source-note">Ready: {preview.added.length} · duplicates skipped: {preview.duplicates.length} · rows without usable journal fields: {rows.length-preview.added.length-preview.duplicates.length}</p>
      <div className="toolbar"><button type="button" className="gold-button" disabled={!preview.added.length} onClick={commit}><Upload size={15}/> Import reviewed trades</button>{result&&<span role="status">Imported {result.added}; skipped {result.duplicates} duplicates.</span>}</div>
    </>}
  </section>;
}
