import { themes } from './personalization.js';

export const FERRARI_FEATURED_IMAGE = '/images/ferrari-kiambu-01.jpg';
export const AUDI_ALTERNATE_IMAGE = '/images/audi-r8.jpg';

export function createDefaultFeaturedReward() {
  return {
    picture: FERRARI_FEATURED_IMAGE,
    title: 'Ferrari Kiambu 01 — One-Off 1/1 Concept',
    description: '',
  };
}

export function normalizeFeaturedReward(value) {
  const fallback = createDefaultFeaturedReward();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  return {
    picture: typeof value.picture === 'string' ? value.picture : fallback.picture,
    title: String(value.title ?? fallback.title),
    description: String(value.description ?? ''),
  };
}

export function createDefaultInspirations(themeDefinitions = themes, legacyImages = {}) {
  return Object.fromEntries(Object.entries(themeDefinitions).map(([theme, definition]) => [theme,
    (definition.figures || []).map(([id, name, source, description]) => ({
      id: String(id), name: String(name), source: String(source || ''), description: String(description || ''),
      picture: String(legacyImages?.[id]?.picture || ''), credit: String(legacyImages?.[id]?.credit || ''),
    })),
  ]));
}

export function normalizeInspirations(value, themeDefinitions = themes, legacyImages = {}) {
  const defaults = createDefaultInspirations(themeDefinitions, legacyImages);
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return Object.fromEntries(Object.keys(defaults).map(theme => {
    if (!Array.isArray(source[theme])) return [theme, defaults[theme]];
    const entries = source[theme].flatMap((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const id = String(item.id || theme + '-recovered-' + (index + 1));
      const name = String(item.name ?? '').trim();
      if (!name) return [];
      return [{
        id,
        name,
        source: String(item.source ?? ''),
        description: String(item.description ?? ''),
        picture: String(item.picture ?? legacyImages?.[id]?.picture ?? ''),
        credit: String(item.credit ?? legacyImages?.[id]?.credit ?? ''),
      }];
    });
    return [theme, entries];
  }));
}

export function upsertInspiration(inspirations, theme, entry) {
  const normalized = normalizeInspirations(inspirations);
  const list = normalized[theme] || [];
  const index = list.findIndex(item => item.id === entry.id);
  return {
    ...normalized,
    [theme]: index < 0 ? [...list, entry] : list.map(item => item.id === entry.id ? entry : item),
  };
}

export function deleteInspiration(inspirations, theme, id) {
  const normalized = normalizeInspirations(inspirations);
  return { ...normalized, [theme]: (normalized[theme] || []).filter(item => item.id !== id) };
}

export function moveInspiration(inspirations, theme, id, direction) {
  const normalized = normalizeInspirations(inspirations);
  const list = [...(normalized[theme] || [])];
  const index = list.findIndex(item => item.id === id);
  const nextIndex = index + Math.sign(direction);
  if (index < 0 || nextIndex < 0 || nextIndex >= list.length) return normalized;
  [list[index], list[nextIndex]] = [list[nextIndex], list[index]];
  return { ...normalized, [theme]: list };
}

export function moveBoardItem(board, id, direction) {
  const list = Array.isArray(board) ? [...board] : [];
  const index = list.findIndex(item => item?.id === id);
  const nextIndex = index + Math.sign(direction);
  if (index < 0 || nextIndex < 0 || nextIndex >= list.length) return list;
  [list[index], list[nextIndex]] = [list[nextIndex], list[index]];
  return list;
}
