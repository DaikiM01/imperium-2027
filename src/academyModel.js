export const RESEARCH_STATUSES = Object.freeze([
  'New discovery', 'Hypothesis', 'Under investigation', 'Backtesting',
  'Validated working rule', 'Needs refinement', 'Rejected', 'Archived',
]);

const clone = value => structuredClone(value ?? {});
const isoNow = value => value instanceof Date ? value.toISOString() : new Date(value || Date.now()).toISOString();

function chapterMap(books = []) {
  return new Map(books.flatMap(book => (book.chapters || []).map(chapter => [chapter.id, chapter])));
}
function mergeById(seedRecords = [], savedRecords = []) {
  const saved = new Map(savedRecords.map(item => [item.id, item]));
  return [
    ...seedRecords.map(item => ({ ...clone(item), ...(saved.get(item.id) || {}) })),
    ...savedRecords.filter(item => !seedRecords.some(seedItem => seedItem.id === item.id)),
  ];
}

// Seed only adds content that is absent. Existing edits, annotations and user-created
// chapters always win over the local foundation package.
export function initializeAcademyData(existing = {}, seed = {}, sourceDocument = '') {
  const prior = clone(existing);
  const priorBooks = prior.books || [];
  const priorById = new Map(priorBooks.map(book => [book.id, book]));
  const mergedBooks = (seed.books || []).map(seedBook => {
    const savedBook = priorById.get(seedBook.id);
    const savedChapters = chapterMap(savedBook ? [savedBook] : []);
    return {
      ...clone(seedBook),
      ...(savedBook || {}),
      chapters: [
        ...(seedBook.chapters || []).map(seedChapter => ({ ...clone(seedChapter), ...(savedChapters.get(seedChapter.id) || {}) })),
        ...(savedBook?.chapters || []).filter(chapter => !(seedBook.chapters || []).some(item => item.id === chapter.id)),
      ],
    };
  });
  for (const savedBook of priorBooks) {
    if (!(seed.books || []).some(book => book.id === savedBook.id)) mergedBooks.push(savedBook);
  }
  return {
    ...clone(seed),
    ...prior,
    books: mergedBooks,
    rules: mergeById(seed.rules || [], prior.rules || []),
    strategies: mergeById(seed.strategies || [], prior.strategies || []),
    priorityPatterns: prior.priorityPatterns || seed.priorityPatterns || [],
    trueOpens: mergeById(seed.trueOpens || [], prior.trueOpens || []),
    unresolvedResearch: prior.unresolvedResearch || seed.unresolvedResearch || [],
    seedVersion: Math.max(Number(prior.seedVersion) || 0, Number(seed.version) || 1),
    sourceArchive: prior.sourceArchive || sourceDocument || '',
    annotations: prior.annotations || {},
    bookmarks: prior.bookmarks || [],
    completed: prior.completed || [],
    visualPreferences: { quarters: true, levels: true, trueOpens: true, previous: false, invalid: false, annotations: true, ...(prior.visualPreferences || {}) },
    researchEntries: prior.researchEntries || [],
    curriculumVersions: prior.curriculumVersions || [],
    ruleVersions: prior.ruleVersions || [],
  };
}

export function academySeedIsCurrent(existing = {}, seed = {}) {
  if ((Number(existing.seedVersion) || 0) < (Number(seed.version) || 1)) return false;
  const savedBooks = new Map((existing.books || []).map(book => [book.id, new Set((book.chapters || []).map(chapter => chapter.id))]));
  return (seed.books || []).every(book => {
    const ids = savedBooks.get(book.id);
    return ids && (book.chapters || []).every(chapter => ids.has(chapter.id));
  });
}

export function buildAcademySeedRecord(existingRecord, seed, sourceDocument = '') {
  const existingData = existingRecord?.data || {};
  if (academySeedIsCurrent(existingData, seed)) return existingRecord;
  return { id: 'academy', kind: 'academy', data: initializeAcademyData(existingData, seed, sourceDocument) };
}

function snapshot(data) {
  return { books: clone(data.books || []), strategies: clone(data.strategies || []), rules: clone(data.rules || []), priorityPatterns: clone(data.priorityPatterns || []), trueOpens: clone(data.trueOpens || []), cycleMappings: clone(data.cycleMappings || {}), ssmtMappings: clone(data.ssmtMappings || {}), gapMappings: clone(data.gapMappings || {}), tcisdMappings: clone(data.tcisdMappings || {}) };
}

export function saveAcademyChapter(data = {}, bookId, chapterId, patch, reason = 'Chapter edited', now = new Date()) {
  const books = clone(data.books || []);
  const book = books.find(item => item.id === bookId);
  if (!book) throw new Error('The requested Academy book is unavailable.');
  const index = (book.chapters || []).findIndex(item => item.id === chapterId);
  if (index < 0) throw new Error('The requested chapter is unavailable.');
  const versions = [...(data.curriculumVersions || []), { id: `curriculum-${Date.parse(isoNow(now))}-${chapterId}`, createdAt: isoNow(now), reason, snapshot: snapshot(data) }];
  book.chapters[index] = { ...book.chapters[index], ...patch, updatedAt: isoNow(now) };
  return { ...data, books, curriculumVersions: versions };
}

export function addAcademyChapter(data = {}, bookId, chapter, now = new Date()) {
  const books = clone(data.books || []);
  const book = books.find(item => item.id === bookId);
  if (!book) throw new Error('The requested Academy book is unavailable.');
  if ((book.chapters || []).some(item => item.id === chapter.id)) throw new Error('That chapter ID already exists.');
  const versions = [...(data.curriculumVersions || []), { id: `curriculum-${Date.parse(isoNow(now))}-${chapter.id}`, createdAt: isoNow(now), reason: 'Chapter added', snapshot: snapshot(data) }];
  book.chapters = [...(book.chapters || []), { ...chapter, origin: 'user', createdAt: isoNow(now), updatedAt: isoNow(now) }];
  return { ...data, books, curriculumVersions: versions };
}

export function moveAcademyChapter(data = {}, bookId, chapterId, offset) {
  const books = clone(data.books || []);
  const book = books.find(item => item.id === bookId);
  if (!book) return data;
  const chapters = [...(book.chapters || [])];
  const index = chapters.findIndex(chapter => chapter.id === chapterId);
  const next = index + Math.sign(offset);
  if (index < 0 || next < 0 || next >= chapters.length) return data;
  [chapters[index], chapters[next]] = [chapters[next], chapters[index]];
  book.chapters = chapters;
  return { ...data, books };
}

export function archiveAcademyChapter(data = {}, bookId, chapterId, archived = true) {
  return {
    ...data,
    books: (data.books || []).map(book => book.id !== bookId ? book : {
      ...book, chapters: (book.chapters || []).map(chapter => chapter.id !== chapterId ? chapter : { ...chapter, archived }),
    }),
  };
}

export function moveAcademyLesson(chapter = {}, lessonId, offset) {
  const lessons = clone(chapter.lessons || []);
  const index = lessons.findIndex(lesson => lesson?.id === lessonId);
  const next = index + Math.sign(offset);
  if (index < 0 || next < 0 || next >= lessons.length) return chapter;
  [lessons[index], lessons[next]] = [lessons[next], lessons[index]];
  return { ...chapter, lessons };
}

export function removePersonalAcademyLesson(chapter = {}, lessonId) {
  const lesson = (chapter.lessons || []).find(item => item?.id === lessonId);
  if (!lesson) return chapter;
  if (!/user|personal/i.test(String(lesson.origin || ''))) throw new Error('Protected Academy lessons cannot be removed from the account copy.');
  return { ...chapter, lessons: (chapter.lessons || []).filter(item => item?.id !== lessonId) };
}

export function restoreAcademyVersion(data = {}, versionId) {
  const entry = (data.curriculumVersions || []).find(version => version.id === versionId);
  if (!entry?.snapshot) throw new Error('The selected Academy version is unavailable.');
  return { ...data, ...clone(entry.snapshot), annotations: data.annotations || {}, bookmarks: data.bookmarks || [], completed: data.completed || [], researchEntries: data.researchEntries || [], curriculumVersions: data.curriculumVersions || [], ruleVersions: data.ruleVersions || [] };
}

export function deleteAcademyChapter(data = {}, bookId, chapterId, now = new Date()) {
  const book = (data.books || []).find(item => item.id === bookId);
  const chapter = book?.chapters?.find(item => item.id === chapterId);
  if (!book || !chapter) return data;
  const curriculumVersions = [...(data.curriculumVersions || []), { id: `curriculum-${Date.parse(isoNow(now))}-${chapterId}`, createdAt: isoNow(now), reason: 'Chapter deleted', snapshot: snapshot(data) }];
  return { ...data, books: data.books.map(item => item.id !== bookId ? item : { ...item, chapters: item.chapters.filter(entry => entry.id !== chapterId) }), curriculumVersions };
}

export function addAcademyRule(data = {}, rule, now = new Date()) {
  const rules = data.rules || [];
  if (!rule?.id || rules.some(item => item.id === rule.id)) throw new Error('A unique rule ID is required.');
  return { ...data, rules: [...rules, { ...clone(rule), origin: rule.origin || 'user', version: Number(rule.version) || 1, createdAt: isoNow(now), updatedAt: isoNow(now) }] };
}

export function addAcademyStrategy(data = {}, strategy, now = new Date()) {
  const strategies = data.strategies || [];
  if (!strategy?.id || strategies.some(item => item.id === strategy.id)) throw new Error('A unique strategy ID is required.');
  return { ...data, strategies: [...strategies, { ...clone(strategy), origin: strategy.origin || 'Authenticated account', version: Number(strategy.version) || 1, createdAt: isoNow(now), updatedAt: isoNow(now) }] };
}

export function saveAcademyStrategy(data = {}, strategyId, patch, reason = 'Strategy edited', now = new Date()) {
  const strategies = data.strategies || [];
  const current = strategies.find(item => item.id === strategyId || item.name === strategyId);
  if (!current) throw new Error('The requested strategy is unavailable.');
  const ruleVersions = [...(data.strategyVersions || []), { id: `strategy-${Date.parse(isoNow(now))}-${strategyId}`, strategyId: current.id || current.name, createdAt: isoNow(now), reason, snapshot: clone(current) }];
  return { ...data, strategies: strategies.map(item => item === current ? { ...item, ...patch, version: (Number(item.version) || 0) + 1, updatedAt: isoNow(now) } : item), strategyVersions: ruleVersions };
}

export function saveAcademyResearch(data = {}, entry, now = new Date()) {
  const existing = (data.researchEntries || []).find(item => item.id === entry.id);
  if (entry.status === 'Validated working rule' && !entry.approvedAt && !existing?.approvedAt) {
    throw new Error('A validated working rule requires explicit approval.');
  }
  const createdAt = existing?.createdAt || entry.createdAt || isoNow(now);
  const next = { ...entry, createdAt, modifiedAt: isoNow(now) };
  return { ...data, researchEntries: existing
    ? data.researchEntries.map(item => item.id === entry.id ? next : item)
    : [...(data.researchEntries || []), next] };
}

export function approveAcademyResearch(data = {}, entryId, now = new Date()) {
  return { ...data, researchEntries: (data.researchEntries || []).map(entry => entry.id === entryId
    ? { ...entry, status: 'Validated working rule', approvedAt: isoNow(now), modifiedAt: isoNow(now) } : entry) };
}

export function saveAcademyRule(data = {}, ruleId, patch, reason = 'Rule edited', now = new Date()) {
  const rules = data.rules || [];
  const current = rules.find(rule => rule.id === ruleId);
  if (!current) throw new Error('The requested rule is unavailable.');
  const ruleVersions = [...(data.ruleVersions || []), { id: `rule-${Date.parse(isoNow(now))}-${ruleId}`, ruleId, createdAt: isoNow(now), reason, snapshot: clone(current) }];
  return { ...data, rules: rules.map(rule => rule.id === ruleId ? { ...rule, ...patch, updatedAt: isoNow(now) } : rule), ruleVersions };
}

function isAccountCreated(item) {
  const origin = String(item?.origin || '');
  return /user|personal/i.test(origin) || /authenticated account/i.test(origin);
}

export function archiveAcademyRule(data = {}, ruleId, archived = true, now = new Date()) {
  const current = (data.rules || []).find(rule => rule.id === ruleId);
  if (!current) throw new Error('The requested rule is unavailable.');
  if (!isAccountCreated(current)) throw new Error('Protected Academy rules cannot be archived.');
  if (!!current.archived === !!archived) return data;
  const ruleVersions = [...(data.ruleVersions || []), { id: `rule-${Date.parse(isoNow(now))}-${ruleId}`, ruleId, createdAt: isoNow(now), reason: archived ? 'User archived rule' : 'User restored rule', snapshot: clone(current) }];
  return { ...data, rules: (data.rules || []).map(rule => rule.id === ruleId ? { ...rule, archived: !!archived, updatedAt: isoNow(now) } : rule), ruleVersions };
}

export function archiveAcademyStrategy(data = {}, strategyId, archived = true, now = new Date()) {
  const current = (data.strategies || []).find(strategy => strategy.id === strategyId || strategy.name === strategyId);
  if (!current) throw new Error('The requested strategy is unavailable.');
  if (!isAccountCreated(current)) throw new Error('Protected Academy strategies cannot be archived.');
  if (!!current.archived === !!archived) return data;
  const strategyVersions = [...(data.strategyVersions || []), { id: `strategy-${Date.parse(isoNow(now))}-${current.id || current.name}`, strategyId: current.id || current.name, createdAt: isoNow(now), reason: archived ? 'User archived strategy' : 'User restored strategy', snapshot: clone(current) }];
  return { ...data, strategies: (data.strategies || []).map(strategy => strategy === current ? { ...strategy, archived: !!archived, updatedAt: isoNow(now) } : strategy), strategyVersions };
}

export function restoreAcademyRuleVersion(data = {}, versionId, now = new Date()) {
  const entry = (data.ruleVersions || []).find(version => version.id === versionId);
  if (!entry?.snapshot) throw new Error('The selected rule version is unavailable.');
  return { ...data, rules: (data.rules || []).map(rule => rule.id === entry.ruleId ? { ...entry.snapshot, updatedAt: isoNow(now) } : rule) };
}
