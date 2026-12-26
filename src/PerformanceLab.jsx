import React, { useMemo, useRef, useState } from 'react';
import { Box, RotateCcw } from 'lucide-react';
import { performancePoints } from './performance';
import { formatMoney } from './data';

export function PerformanceLab({trades, settings = {}, update}) {
  const [mode, setMode] = useState('2D');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [account, setAccount] = useState(null);
  const [metric, setMetric] = useState('pnl');
  const [camera, setCamera] = useState({angle:35, zoom:1});
  const [selected, setSelected] = useState(0);
  const drag = useRef(null);
  const accounts = [...new Set(trades.map(t => t.account || ''))].sort();
  const balanceKey = JSON.stringify([account, from]);
  const balance = account !== null && from ? settings.balances?.[balanceKey] : null;
  const points = useMemo(() => performancePoints(trades,{from,to,account,metric,balance}), [trades,from,to,account,metric,balance]);
  const valid = metric !== 'return' || Number(balance) > 0;
  const max = Math.max(1, ...points.map(p => Math.abs(p.value || 0)));
  const active = points[Math.min(selected, points.length - 1)];
  const fmt = n => n == null ? '—' : metric === 'return' ? n.toFixed(2) + '%' : formatMoney(n);
  const project = (x,y,z) => {
    const a = camera.angle * Math.PI / 180;
    const rx = x*Math.cos(a) - z*Math.sin(a), rz = x*Math.sin(a) + z*Math.cos(a);
    return [350 + rx*camera.zoom, 155 + (rz*.4-y)*camera.zoom];
  };
  const path = arr => arr.map(([x,y],i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  const xy = points.map((p,i) => [points.length < 2 ? 0 : -220+i*440/(points.length-1), (p.value || 0)/max*90]);
  function down(e) { if (mode !== '3D') return; drag.current = {x:e.clientX, angle:camera.angle}; e.currentTarget.setPointerCapture(e.pointerId); }
  function move(e) { if (drag.current) setCamera(c => ({...c, angle:drag.current.angle+(e.clientX-drag.current.x)*.45})); }
  const poly = arr => path(arr) + ' Z';
  return <section className="panel performance-lab">
    <div className="chart-heading"><div><div className="eyebrow">PERFORMANCE WORKSPACE</div><h2>Performance explorer</h2></div>
      <div className="filter-row">{['2D','3D'].map(m => <button key={m} className={mode === m ? 'active-filter' : ''} onClick={() => setMode(m)}>{m}</button>)}</div></div>
    <div className="performance-filters">
      <label>From<input type="date" value={from} onChange={e => setFrom(e.target.value)}/></label>
      <label>To<input type="date" value={to} onChange={e => setTo(e.target.value)}/></label>
      <label>Account<select value={account === null ? '' : JSON.stringify(account)} onChange={e => {setAccount(e.target.value === '' ? null : JSON.parse(e.target.value));setSelected(0);}}>
        <option value="">All accounts</option>{accounts.map(a => <option key={a} value={JSON.stringify(a)}>{a || 'Unassigned'}</option>)}</select></label>
      <label>Measure<select value={metric} onChange={e => setMetric(e.target.value)}>
        <option value="pnl">Cumulative P/L</option><option value="return">Return %</option><option value="drawdown">Drawdown</option></select></label>
    </div>
    {metric === 'return' && <div className="performance-note">
      {account === null || !from ? 'Select one account and a start date, then enter its opening balance for that date.' :
        <label>Opening balance for selected start date (USD)<input type="number" min="0.01" step="any" value={settings.balances?.[balanceKey] ?? ''} onChange={e => update(s => ({...s, balances:{...s.balances, [balanceKey]:e.target.value}}))}/></label>}
      <small>Return uses realized P/L divided by the entered opening balance. Deposits and withdrawals are not modeled.</small></div>}
    <div className={'performance-plot ' + (mode === '3D' ? 'rotatable' : '')}>
      {points.length && valid ? <svg viewBox="0 0 700 290" role="img" aria-label={mode + ' performance visualization of recorded daily results'}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => {drag.current = null;}} onPointerCancel={() => {drag.current = null;}}>
        {mode === '3D' ? <>
          {Array.from({length:9},(_,i) => <path key={'x'+i} d={path([project(-220+i*55,0,-65),project(-220+i*55,0,65)])} className="plot-grid"/>)}
          {Array.from({length:5},(_,i) => <path key={'z'+i} d={path([project(-220,0,-65+i*32.5),project(220,0,-65+i*32.5)])} className="plot-grid"/>)}
          {xy.map(([x,y],i) => {
            const w = Math.min(13, 130 / Math.max(1,xy.length));
            const a=project(x-w,0,-12), b=project(x+w,0,-12), c=project(x+w,y,-12), d=project(x-w,y,-12);
            const e=project(x+w,y,12), f=project(x-w,y,12), g=project(x+w,0,12);
            return <g key={points[i].date} onClick={() => setSelected(i)}>
              <path d={poly([a,b,c,d])} fill={y < 0 ? '#802838' : '#96733a'} stroke={selected===i ? '#ffe0a0' : '#bf9957'}/>
              <path d={poly([b,g,e,c])} fill={y < 0 ? '#521420' : '#5b421d'} stroke="#8d6d38"/>
              <path d={poly([d,c,e,f])} fill="#c5a059" stroke="#d5b47b"/></g>;
          })}
        </> : <>
          {[65,110,155,200,245].map(y => <line key={y} x1="35" x2="665" y1={y} y2={y} className="plot-grid"/>)}
          <path d={path(xy.map(([x,y]) => [350+x*1.4,155-y]))} fill="none" stroke="#d6b573" strokeWidth="3"/>
          {xy.map(([x,y],i) => <circle key={i} cx={350+x*1.4} cy={155-y} r={selected===i?5:3} fill="#d6b573" onClick={() => setSelected(i)}/>)}
        </>}
      </svg> : <p>{points.length ? 'Enter an opening balance to view return.' : 'No recorded results in this selection.'}</p>}
    </div>
    {mode === '3D' && <div className="performance-filters"><label>Rotation<input type="range" min="-80" max="80" value={Math.max(-80,Math.min(80,camera.angle))} onChange={e => setCamera(c => ({...c,angle:+e.target.value}))}/></label>
      <label>Zoom<input type="range" min=".6" max="1.3" step=".05" value={camera.zoom} onChange={e => setCamera(c => ({...c,zoom:+e.target.value}))}/></label>
      <button className="outline-button" onClick={() => setCamera({angle:35,zoom:1})}><RotateCcw size={15}/> Reset view</button></div>}
    {!!points.length && valid && <div className="plot-inspect"><Box size={15}/><input type="range" min="0" max={points.length-1} value={Math.min(selected,points.length-1)} aria-label="Inspect trading day" onChange={e => setSelected(+e.target.value)}/>
      <small>{active?.date} · {fmt(active?.value)}</small></div>}
    <small>Daily realized results · {mode === '3D' ? 'Drag horizontally to rotate' : 'Select a point or use the day slider'}. Drawdown measures decline from the realized P/L peak in the selected period.</small>
  </section>;
}
