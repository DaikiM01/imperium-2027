export function performancePoints(trades, {from = '', to = '', account = null, metric = 'pnl', balance = null} = {}) {
  const days = new Map();
  for (const trade of trades) {
    const date = trade.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || (from && date < from) || (to && date > to)) continue;
    if (account !== null && (trade.account || '') !== account) continue;
    if (trade.pnl === null || trade.pnl === '' || trade.pnl === undefined || !Number.isFinite(Number(trade.pnl))) continue;
    const row = days.get(date) || {date, pnl:0, count:0};
    row.pnl += Number(trade.pnl); row.count++; days.set(date,row);
  }
  const validBalance = Number.isFinite(Number(balance)) && Number(balance) > 0;
  let cumulative = 0, peak = 0;
  return [...days.values()].sort((a,b) => a.date.localeCompare(b.date)).map(day => {
    cumulative += day.pnl; peak = Math.max(peak, cumulative);
    const drawdown = cumulative - peak;
    return {...day, cumulative, drawdown,
      value: metric === 'return' ? (validBalance ? cumulative / Number(balance) * 100 : null)
        : metric === 'drawdown' ? drawdown : cumulative};
  });
}
