const stableLegacyId = name => `legacy:${encodeURIComponent(String(name).trim().toLowerCase())}`;
const cleanName = value => String(value || '').trim().replace(/\s+/g, ' ');

export function readTradeTags(value) {
  if (Array.isArray(value)) return [...new Set(value.map(cleanName).filter(Boolean))];
  return [...new Set(String(value || '').split(',').map(cleanName).filter(Boolean))];
}

export function normalizeTagDefinitions(settings = {}) {
  const seen = new Set();
  const source = [
    ...(Array.isArray(settings.tagDefinitions) ? settings.tagDefinitions : []),
    ...(Array.isArray(settings.customTags) ? settings.customTags : []),
  ];
  const definitions = [];
  for (const item of source) {
    const name = cleanName(typeof item === 'string' ? item : item?.name);
    const key = name.toLocaleLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    definitions.push({
      ...(typeof item === 'object' && item ? item : {}),
      id: String(typeof item === 'object' && item?.id || stableLegacyId(name)),
      name,
      category: String(typeof item === 'object' && item?.category || 'Custom'),
      archived: !!(typeof item === 'object' && item?.archived),
    });
  }
  return definitions;
}

function withDefinitions(settings, definitions) {
  return {
    ...settings,
    tagDefinitions: definitions,
    // Keep the legacy names array for the trade editor and older workspace readers.
    customTags: definitions.filter(item => !item.archived).map(item => item.name),
  };
}

export function addTagDefinition(settings, value, category = 'Custom', idFactory = () => globalThis.crypto?.randomUUID?.() || `tag-${Date.now().toString(36)}`) {
  const name = cleanName(value);
  if (!name) throw new Error('Enter a tag name.');
  const definitions = normalizeTagDefinitions(settings);
  if (definitions.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('A tag with this name already exists.');
  return withDefinitions(settings, [...definitions, { id: idFactory(), name, category: cleanName(category) || 'Custom', archived: false }]);
}

export function renameTagDefinition(settings, tagId, value, trades = []) {
  const name = cleanName(value);
  if (!name) throw new Error('Enter a tag name.');
  const definitions = normalizeTagDefinitions(settings);
  const current = definitions.find(item => item.id === tagId);
  if (!current) throw new Error('This tag is no longer available. Refresh and try again.');
  if (definitions.some(item => item.id !== tagId && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('A tag with this name already exists.');
  const nextDefinitions = definitions.map(item => item.id === tagId ? { ...item, name } : item);
  return { settings: withDefinitions(settings, nextDefinitions), trades: renameTradeTagReferences(trades, current.name, name) };
}

export function renameTradeTagReferences(trades, oldValue, newValue) {
  const oldName = cleanName(oldValue), name = cleanName(newValue);
  return trades.map(trade => {
    const tags = readTradeTags(trade.tags);
    if (!tags.some(tag => tag.toLocaleLowerCase() === oldName.toLocaleLowerCase())) return trade;
    const renamed = [...new Set(tags.map(tag => tag.toLocaleLowerCase() === oldName.toLocaleLowerCase() ? name : tag))];
    return { ...trade, tags: Array.isArray(trade.tags) ? renamed : renamed.join(', ') };
  });
}

export function archiveTagDefinition(settings, name, archived = true) {
  const clean = cleanName(name);
  if (!clean) return settings;
  const definitions = normalizeTagDefinitions(settings);
  const match = definitions.find(item => item.name.toLocaleLowerCase() === clean.toLocaleLowerCase());
  if (match) return withDefinitions(settings, definitions.map(item => item.id === match.id ? { ...item, archived } : item));
  if (archived) return withDefinitions(settings, [...definitions, { id: stableLegacyId(clean), name: clean, category: 'Custom', archived: true }]);
  return withDefinitions(settings, [...definitions, { id: stableLegacyId(clean), name: clean, category: 'Custom', archived: false }]);
}

export function updateTagAssignments(trades, tagName, selectedTradeIds) {
  const selected = new Set(selectedTradeIds || []);
  const normalized = cleanName(tagName);
  return trades.map(trade => {
    const tags = readTradeTags(trade.tags).filter(value => value.toLocaleLowerCase() !== normalized.toLocaleLowerCase());
    if (selected.has(trade.id)) tags.push(normalized);
    return { ...trade, tags: Array.isArray(trade.tags) ? tags : tags.join(', ') };
  });
}
