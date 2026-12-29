import { quotes } from './data.js';

export function createDefaultPersonalCode() {
  return quotes.map(([quote, description], index) => ({
    id: 'core-code-' + String(index + 1).padStart(2, '0'),
    title: '',
    quote: String(quote),
    description: String(description || ''),
    author: '',
  }));
}

export function normalizePersonalCode(value) {
  if (!Array.isArray(value)) return createDefaultPersonalCode();
  return value.flatMap((item, index) => {
    if (Array.isArray(item)) {
      const quote = String(item[0] ?? '');
      if (!quote.trim()) return [];
      return [{
        id: 'legacy-code-' + String(index + 1).padStart(2, '0'),
        title: '',
        quote,
        description: String(item[1] ?? ''),
        author: '',
      }];
    }
    if (!item || typeof item !== 'object') return [];
    const quote = String(item.quote ?? item.principle ?? '');
    if (!quote.trim()) return [];
    return [{
      id: String(item.id || 'recovered-code-' + String(index + 1).padStart(2, '0')),
      title: String(item.title ?? ''),
      quote,
      description: String(item.description ?? ''),
      author: String(item.author ?? ''),
    }];
  });
}

export function buildPersonalCodeEntry(value, id) {
  return {
    id,
    title: String(value.title ?? '').trim(),
    quote: String(value.quote ?? '').trim(),
    description: String(value.description ?? '').trim(),
    author: String(value.author ?? '').trim(),
  };
}

export function upsertPersonalCode(entries, entry) {
  const normalized = normalizePersonalCode(entries);
  const index = normalized.findIndex(item => item.id === entry.id);
  if (index < 0) return [...normalized, entry];
  return normalized.map(item => item.id === entry.id ? entry : item);
}

export function deletePersonalCode(entries, id) {
  return normalizePersonalCode(entries).filter(item => item.id !== id);
}

export function movePersonalCode(entries, id, direction) {
  const normalized = normalizePersonalCode(entries);
  const index = normalized.findIndex(item => item.id === id);
  const nextIndex = index + Math.sign(direction);
  if (index < 0 || nextIndex < 0 || nextIndex >= normalized.length) return normalized;
  const reordered = [...normalized];
  [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
  return reordered;
}
