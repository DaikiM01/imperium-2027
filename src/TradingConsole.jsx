import React from 'react';
import { Activity, BarChart3, Crosshair, TrendingUp } from 'lucide-react';
import { formatMoney } from './data';

export function TradingConsole({ trades }) {
  const results = trades.filter(t => t.pnl !== null && t.pnl !== undefined && t.pnl !== '' && Number.isFinite(Number(t.pnl))).map(t => Number(t.pnl));
  const total = results.reduce((sum, n) => sum + n, 0);
  const wins = results.filter(n => n > 0).length;
  const stats = [
    ['Recorded results', results.length || '—', BarChart3],
    ['Realized P/L', results.length ? formatMoney(total) : '—', TrendingUp],
    ['Winning results', results.length ? Math.round(wins / results.length * 100) + '%' : '—', Activity],
  ];
  return <section className="trading-console">
    <div className="console-intro"><div><div className="system-kicker"><span/> MARKET WORKSPACE <b>/</b> 03</div>
      <h1>Trading zone</h1><p>Review recorded outcomes and develop your research model.</p></div>
      <div className="console-radar" aria-hidden="true"><Crosshair size={27}/><i/></div></div>
    <div className="console-stats">{stats.map(([label, value, Icon]) => <div key={label}><Icon size={17}/><span><small>{label}</small><strong>{value}</strong></span></div>)}</div>
  </section>;
}
