const extremes = ['high', 'low'];

export function summarize369Cases(cases = []) {
  const resolved = cases.filter(item => extremes.includes(item.predictedExtreme) && (extremes.includes(item.actualExtreme) || item.actualExtreme === 'neither'));
  const matched = resolved.filter(item => item.actualExtreme === item.predictedExtreme).length;
  const closedTrades = cases.filter(item => ['win', 'loss'].includes(item.tradeOutcome));
  const wins = closedTrades.filter(item => item.tradeOutcome === 'win').length;
  const realizedR = cases.map(item => item.realizedR).filter(value => value !== '' && value != null).map(Number).filter(Number.isFinite);
  const breakdown = field => {
    const values = new Map();
    resolved.filter(item => item[field] != null && String(item[field]).trim()).forEach(item => {
      const group = String(item[field]);
      const state = values.get(group) || { matched: 0, resolved: 0 };
      state.resolved += 1;
      if (item.actualExtreme === item.predictedExtreme) state.matched += 1;
      values.set(group, state);
    });
    return [...values].map(([name, state]) => ({ name, ...state, accuracy: state.matched / state.resolved }));
  };
  return {
    total: cases.length,
    resolved: resolved.length,
    incomplete: cases.length - resolved.length,
    matched,
    extremeAccuracy: resolved.length ? matched / resolved.length : null,
    closedTrades: closedTrades.length,
    tradeWins: wins,
    tradeWinRate: closedTrades.length ? wins / closedTrades.length : null,
    rSample: realizedR.length,
    averageRealizedR: realizedR.length ? realizedR.reduce((sum, value) => sum + value, 0) / realizedR.length : null,
    byAsset: breakdown('asset'),
    bySequence: breakdown('sequence'),
    byTimeframe: breakdown('timeframe'),
    bySession: breakdown('session'),
  };
}
