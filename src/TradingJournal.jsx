import React, { useMemo, useState } from 'react';
import { Copy, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { Action, Empty, SectionHeading } from './Views';
import { formatMoney } from './data';
import { RealizedChart } from './RealizedChart';
import { filterTrades, tradeNetPnl, tradeRealizedR } from './tradingAnalytics';
import TradeCSVImport from './TradeCSVImport';

export function TradingJournal({ model, open, onImportTrades, onDeleteTrade, research = [], academy = {}, onOpenAcademyChapter = () => {} }) {
  const [showImport,setShowImport]=useState(false);
  const [filters,setFilters]=useState({account:'',instrument:'',session:'',from:'',to:'',strategy:''});
  const records=useMemo(()=>filterTrades(model.trades,filters).reverse(),[model.trades,filters]);
  const unique=key=>[...new Set(model.trades.map(trade=>trade[key]).filter(Boolean))].sort();
  return <div className="trading-journal"><div className="trade-record-heading"><div><div className="eyebrow">TRADING RECORD · JOURNAL SOURCE OF TRUTH</div><h2>Trading journal</h2>
    <p>One editable record supplies the explorer, behavioral analysis and research links. Missing historical fields remain blank.</p></div>
    <div className="toolbar"><Action onClick={()=>setShowImport(value=>!value)}><Upload size={15}/> Import CSV</Action><Action primary onClick={()=>open('trade')}><Plus size={16}/> New trade</Action></div></div>
    {showImport&&<TradeCSVImport existingTrades={model.trades} onClose={()=>setShowImport(false)} onImport={onImportTrades}/>}
    <div className="journal-filters"><label>Account<select value={filters.account} onChange={e=>setFilters({...filters,account:e.target.value})}><option value="">All accounts</option>{unique('account').map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Instrument<select value={filters.instrument} onChange={e=>setFilters({...filters,instrument:e.target.value})}><option value="">All instruments</option>{unique('instrument').map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Session<select value={filters.session} onChange={e=>setFilters({...filters,session:e.target.value})}><option value="">All sessions</option>{unique('session').map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Strategy<select value={filters.strategy} onChange={e=>setFilters({...filters,strategy:e.target.value})}><option value="">All strategies</option>{unique('strategy').map(value=><option key={value}>{value}</option>)}</select></label>
      <label>From<input type="date" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/></label><label>To<input type="date" value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/></label></div>
    <RealizedChart trades={records}/>
    {!records.length?<Empty>{model.trades.length?'No trade matches these filters.':'No trades yet. Add a trade or import a reviewed CSV.'}</Empty>:<div className="entry-list">{records.map(item=>{
      const pnl=tradeNetPnl(item),r=tradeRealizedR(item);return <article className="entry-card journal-trade-card" key={item.id}>
        <div className="tracker-top"><span className="eyebrow">{item.entryDate||item.date||'Date not entered'}{item.entryTime&&` · ${item.entryTime}`}{item.session&&` · ${item.session}`}</span><div className="journal-trade-actions"><button className="small-icon" aria-label={'Duplicate '+(item.title||'trade')} onClick={()=>open('trade',{clone:{...item,id:undefined,title:(item.title||'Trade')+' copy'}})}><Copy size={14}/></button><button className="small-icon" aria-label={'Edit '+(item.title||'trade')} onClick={()=>open('trade',item.id)}><Pencil size={15}/></button><button type="button" className="small-icon danger" aria-label={'Delete '+(item.title||'trade')} onClick={()=>{if(window.confirm(`Delete “${item.title||item.instrument||'Trade record'}” from the Trading Journal? Linked research will remain unchanged.`))onDeleteTrade?.(item.id);}}><Trash2 size={15}/></button></div></div>
        <h3>{item.title||item.instrument||'Trade record'}</h3><div className="entry-tags">{item.account&&<span>{item.account}</span>}{item.instrument&&<span>{item.instrument}</span>}{item.direction&&<span>{item.direction}</span>}{item.strategy&&<span>{item.strategy}</span>}{item.strategyRuleVersion&&<span>Rules {item.strategyRuleVersion}</span>}{pnl!=null&&<span className={pnl<0?'trade-negative':'trade-positive'}>Net P/L {formatMoney(pnl)}</span>}{r!=null&&<span>R {r.toFixed(2)}</span>}</div>
        <div className="journal-trade-details">{[['Entry',item.entryPrice,item.entryDate,item.entryTime],['Exit',item.exitPrice,item.exitDate,item.exitTime]].map(([label,price,date,time])=><span key={label}><small>{label}</small>{price??'—'} · {date||'—'} {time||''}</span>)}{item.quantity!=null&&<span><small>Quantity</small>{item.quantity}</span>}{item.fees!=null&&<span><small>Fees</small>{formatMoney(Number(item.fees))}</span>}</div>
        {item.text&&<p>{item.text}</p>}{item.beforeNotes&&<p><strong>Before:</strong> {item.beforeNotes}</p>}{item.afterNotes&&<p><strong>After:</strong> {item.afterNotes}</p>}{item.lessons&&<p><strong>Review:</strong> {item.lessons}</p>}{item.emotion&&<p><strong>Emotional state:</strong> {item.emotion}</p>}{item.mistakes&&<p><strong>Mistakes:</strong> {item.mistakes}</p>}
        {item.linked369ObservationId&&<p className="source-note">Linked 369 research: {research.find(record=>record.id===item.linked369ObservationId)?.data?.title||'Research record unavailable'}</p>}{item.linkedAcademyChapterId&&<button className="text-link journal-academy-link" onClick={()=>onOpenAcademyChapter(item.linkedAcademyChapterId)}>Open Academy concept: {academy.books?.flatMap(book=>book.chapters||[]).find(chapter=>chapter.id===item.linkedAcademyChapterId)?.title||'Linked concept'}</button>}{item.linkedAcademyRuleId&&<p className="source-note">Academy rule: {academy.rules?.find(rule=>rule.id===item.linkedAcademyRuleId)?.name||'Linked rule'}{item.strategyRuleVersion&&` · ${item.strategyRuleVersion}`}</p>}{item.linkedAcademyResearchId&&<p className="source-note">Academy research: {academy.researchEntries?.find(entry=>entry.id===item.linkedAcademyResearchId)?.title||'Linked research'}</p>}{item.picture&&<img className="entry-image" src={item.picture} alt="Trade screenshot"/>}
      </article>;})}</div>}
  </div>;
}
