const sectionTitles = {
  foundation: ['369 foundation and execution', 'core entry framework'],
  'foundation-execution': ['core entry framework'],
  priority: ['priority quarter patterns'],
  cycles: ['timeframes named for later expansion', 'details to define before the related modules can gate alerts'],
  ssmt: ['core entry framework', 'current prototype status'],
  opens: ['core entry framework', 'bias and qt mmxm notes'],
  liquidity: ['369 foundation and execution', 'core entry framework'],
  mmxm: ['bias and qt mmxm notes', 'details to define before the related modules can gate alerts'],
  execution: ['core entry framework', 'bias and qt mmxm notes'],
  management: ['future trade-management idea but not an entry rule', 'current prototype status'],
  research: ['current prototype status', 'details to define before the related modules can gate alerts', 'feedback and visual preferences'],
};

export function prioritySequencesFromSource(source = '') {
  const matches = source.match(/\b[1-4]-[1-4]-[1-4]\b/g) || [];
  return [...new Set(matches)];
}

export function methodSectionsForChapter(source = '', chapterId = '') {
  if (!source) return [];
  const wanted = sectionTitles[chapterId] || [];
  if (!wanted.length) return [];
  const sections = [];
  const heading = /^(#{1,3})\s+(.+)\s*$/gm;
  const matches = [...source.matchAll(heading)];
  matches.forEach((match, index) => {
    const title = match[2].trim();
    if (!wanted.includes(title.toLowerCase())) return;
    const start = match.index + match[0].length;
    const end = matches[index + 1]?.index ?? source.length;
    sections.push({ title, content: source.slice(start, end).trim() });
  });
  return sections;
}

export function methodTextForChapter(source = '', chapterId = '') {
  return methodSectionsForChapter(source, chapterId).map(section => `${section.title}\n${section.content}`).join('\n');
}
