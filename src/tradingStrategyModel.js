const nameOf = value => typeof value === 'string' ? value : String(value?.name || '');

export function renamePersonalStrategy(profiles = [], oldName, nextName) {
  const clean = String(nextName || '').trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('Enter a strategy name.');
  if (profiles.some(item => nameOf(item).toLocaleLowerCase() === clean.toLocaleLowerCase() && nameOf(item) !== oldName)) {
    throw new Error('A personal strategy with that name already exists.');
  }
  if (!profiles.some(item => nameOf(item) === oldName)) throw new Error('This personal strategy is no longer available. Refresh and try again.');
  return profiles.map(item => {
    if (nameOf(item) !== oldName) return item;
    if (typeof item === 'string') return { id: `strategy:${encodeURIComponent(oldName.toLocaleLowerCase())}`, name: clean, notes: '' };
    return { ...item, name: clean };
  });
}

export function removePersonalStrategy(profiles = [], name) {
  return profiles.filter(item => nameOf(item) !== name);
}

export function renameTradeStrategyReferences(trades = [], oldName, nextName) {
  return trades.map(trade => trade.strategy === oldName ? { ...trade, strategy: nextName } : trade);
}
