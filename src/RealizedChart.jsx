import React, { useId, useState } from 'react';
import { formatMoney } from './data';

export function realizedSeries(trades) {
  let total = 0;
  return trades.filter(t => t.pnl !== null && t.pnl !== '' && t.pnl !== undefined && Number.isFinite(Number(t.pnl)))
    .slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    .map(t => ({ date: t.date, value: total += Number(t.pnl) }));
}

const compactMoney = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(n);
export function RealizedChart({ trades }) {
  const series = realizedSeries(trades);
  const [selected, setSelected] = useState(null);
  const gradient = useId().replace(/:/g, '');
  const values = [0, ...series.map(p => p.value)];
  const low = Math.min(...values), high = Math.max(...values);
  const span = high - low || 1;
  const left = 72, right = 736, top = 14, bottom = 174;
  const x = i => left + i / Math.max(1, values.length - 1) * (right - left);
  const y = n => bottom - (n - low) / span * (bottom - top);
  const ticks = Array.from({length: 5}, (_, i) => low + span * i / 4);
  const line = values.map((v,i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ');
  const index = selected === null ? series.length : Math.min(selected, series.length);
  const active = index > 0 ? series[index - 1] : null;
  function inspect(e) {
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix) return;
    const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()).x;
    setSelected(Math.max(0, Math.min(series.length, Math.round((pos - left) / (right - left) * series.length))));
  }
  return <section className="panel realized-chart">
    <div className="chart-heading"><div><div className="eyebrow">PERFORMANCE / REALIZED</div><h2>Realized P/L</h2></div>
      <strong>{series.length ? formatMoney(values.at(-1)) : '—'}</strong></div>
    <div className="chart-plot">
      <svg viewBox="0 0 760 202" role="img" aria-label={series.length ? 'Cumulative realized profit and loss across ' + series.length + ' recorded trades' : 'No realized trade results recorded'}
        onPointerMove={series.length ? inspect : undefined} onPointerLeave={() => setSelected(null)}>
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#c5a059" stopOpacity=".27"/><stop offset="1" stopColor="#c5a059" stopOpacity=".02"/></linearGradient></defs>
        {Array.from({length: 12}, (_,i) => <line key={'v'+i} x1={left + i*(right-left)/11} x2={left + i*(right-left)/11} y1={top} y2={bottom} className="plot-grid"/>)}
        {ticks.map((n,i) => {
          const py = bottom - i / 4 * (bottom-top);
          return <g key={i}><line x1={left} x2={right} y1={py} y2={py} className="plot-grid"/>
            {series.length > 0 && <text x={left-9} y={py+4} textAnchor="end" className="plot-label">{compactMoney(n)}</text>}</g>;
        })}
        {series.length > 0 && <>
          <line x1={left} x2={right} y1={y(0)} y2={y(0)} className="plot-zero"/>
          <path d={line + ' L' + right + ' ' + y(0) + ' L' + left + ' ' + y(0) + ' Z'} fill={'url(#'+gradient+')'}/>
          <path className="chart-line" d={line} pathLength="1" stroke="#d5b578" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
          <line x1={x(index)} x2={x(index)} y1={top} y2={bottom} className="plot-cursor"/>
          <circle cx={x(index)} cy={y(values[index])} r="4" fill="#e2c68c"/>
          <text x={left} y="195" className="plot-label">{series[0].date || 'First trade'}</text>
          <text x={right} y="195" textAnchor="end" className="plot-label">{series.at(-1).date || 'Latest trade'}</text>
        </>}
      </svg>
      {!series.length && <div className="plot-empty">No realized results recorded</div>}
    </div>
    {series.length > 0 && <div className="plot-inspect">
      <input type="range" min="0" max={series.length} value={index} aria-label="Inspect trade result" onChange={e => setSelected(Number(e.target.value))}/>
      <small>{active ? (active.date || 'Trade') + ' · ' + formatMoney(active.value) : 'Starting point · $0'}</small>
    </div>}
    <small>Running total from {series.length} recorded closed trade{series.length === 1 ? '' : 's'} · USD</small>
  </section>;
}
