import test from 'node:test';
import assert from 'node:assert/strict';
import {
  academySeedIsCurrent, addAcademyChapter, addAcademyRule, addAcademyStrategy, approveAcademyResearch, buildAcademySeedRecord, deleteAcademyChapter,
  archiveAcademyRule, archiveAcademyStrategy, initializeAcademyData, moveAcademyLesson, removePersonalAcademyLesson, restoreAcademyRuleVersion, restoreAcademyVersion, saveAcademyChapter,
  saveAcademyResearch, saveAcademyRule, saveAcademyStrategy,
} from '../src/academyModel.js';
import { formatInTimeZone, getQuarterPositions, getUpcomingTrueOpens, secondsLabel } from '../src/quarterClock.js';

const fixtureSeed = { version: 1, books: [{ id: 'foundation', title: 'Foundation', chapters: [
  { id: '369', title: '369 Foundation', definition: 'Parent extreme expectation.', explanation: 'A user-defined expectation.' },
] }], rules: [{ id: 'sweep', category: 'Mandatory', text: 'Wait for a sweep.' }], strategies: [{ id: 'ism', name: 'Infinite Sequence Method' }], priorityPatterns: ['3-3-3'] };

test('private Academy initialization is idempotent and preserves annotations and user edits', () => {
  const existing = { annotations: { '369': 'My note' }, bookmarks: ['369'], sourceDocument: 'Existing private source', books: [
    { id: 'foundation', title: 'My foundation', chapters: [{ id: '369', title: 'My edited title', definition: 'Edited by me.' }, { id: 'custom', title: 'My chapter', origin: 'user' }] },
  ] };
  const record = buildAcademySeedRecord({ id: 'academy', kind: 'academy', data: existing }, fixtureSeed, 'Source archive');
  assert.equal(record.id, 'academy');
  assert.equal(record.data.books[0].chapters[0].title, 'My edited title');
  assert.equal(record.data.books[0].chapters[1].id, 'custom');
  assert.equal(record.data.annotations['369'], 'My note');
  assert.equal(record.data.sourceDocument, 'Existing private source');
  assert.equal(record.data.sourceArchive, 'Source archive');
  assert.equal(academySeedIsCurrent(record.data, fixtureSeed), true);
  assert.equal(buildAcademySeedRecord(record, fixtureSeed, 'new archive'), record);
});

test('new chapters are added without replacing prior user-created chapters', () => {
  const data = initializeAcademyData({}, fixtureSeed);
  const next = addAcademyChapter(data, 'foundation', { id: 'own', title: 'Own chapter', definition: 'User content.' }, new Date('2027-01-01T00:00:00Z'));
  assert.equal(next.books[0].chapters.at(-1).origin, 'user');
  assert.equal(next.curriculumVersions.at(-1).reason, 'Chapter added');
});

test('chapter editing versions content and restoration leaves notes untouched', () => {
  const data = { ...initializeAcademyData({}, fixtureSeed), annotations: { '369': 'Private note' } };
  const edited = saveAcademyChapter(data, 'foundation', '369', { explanation: 'Updated lesson.' }, 'Clarified example', new Date('2027-02-01T00:00:00Z'));
  assert.equal(edited.books[0].chapters[0].explanation, 'Updated lesson.');
  const restored = restoreAcademyVersion(edited, edited.curriculumVersions[0].id);
  assert.equal(restored.books[0].chapters[0].explanation, 'A user-defined expectation.');
  assert.equal(restored.annotations['369'], 'Private note');
});

test('research entries get timestamps and validation requires explicit approval', () => {
  const data = {};
  assert.throws(() => saveAcademyResearch(data, { id: 'r1', title: 'Observation', status: 'Validated working rule' }), /explicit approval/);
  const created = saveAcademyResearch(data, { id: 'r1', title: 'Observation', status: 'Hypothesis' }, new Date('2027-01-01T00:00:00Z'));
  const approved = approveAcademyResearch(created, 'r1', new Date('2027-01-02T00:00:00Z'));
  assert.equal(approved.researchEntries[0].status, 'Validated working rule');
  assert.equal(approved.researchEntries[0].createdAt, created.researchEntries[0].createdAt);
  const edited = saveAcademyResearch(approved, { ...approved.researchEntries[0], title: 'Refined observation' }, new Date('2027-01-03T00:00:00Z'));
  assert.equal(edited.researchEntries[0].title, 'Refined observation');
  assert.equal(edited.researchEntries[0].modifiedAt, '2027-01-03T00:00:00.000Z');
});

test('rule versions restore the earlier snapshot without changing other rules', () => {
  const data = { rules: [{ id: 'sweep', text: 'Original', category: 'Mandatory' }, { id: 'bias', text: 'Other' }] };
  const edited = saveAcademyRule(data, 'sweep', { text: 'Updated' }, 'Clarification', new Date('2027-01-01T00:00:00Z'));
  const restored = restoreAcademyRuleVersion(edited, edited.ruleVersions[0].id, new Date('2027-01-02T00:00:00Z'));
  assert.equal(restored.rules[0].text, 'Original');
  assert.equal(restored.rules[1].text, 'Other');
});

test('nested quarter clock uses New York wall time across daylight-saving changes', () => {
  const beforeSpring = getQuarterPositions(new Date('2026-03-08T06:59:00Z'));
  const afterSpring = getQuarterPositions(new Date('2026-03-08T07:00:00Z'));
  assert.deepEqual([beforeSpring.session, beforeSpring.ninetyMinute], ['London', 2]);
  assert.deepEqual([afterSpring.session, afterSpring.ninetyMinute], ['London', 3]);
  const beforeFall = getQuarterPositions(new Date('2026-11-01T05:59:00Z'));
  const afterFall = getQuarterPositions(new Date('2026-11-01T06:00:00Z'));
  assert.equal(beforeFall.session, 'London');
  assert.equal(afterFall.session, 'London');
  assert.equal(beforeFall.daily, afterFall.daily);
  assert.match(beforeFall.daylightTransitionNote, /DST/);
});

test('France clock display uses IANA zone data and next True Opens are time sorted', () => {
  const winter = formatInTimeZone(new Date('2027-01-15T12:00:00Z'), 'Europe/Paris');
  const summer = formatInTimeZone(new Date('2027-07-15T12:00:00Z'), 'Europe/Paris');
  assert.notEqual(winter, summer);
  const opens = getUpcomingTrueOpens(new Date('2027-01-15T12:00:00Z'), 'Europe/Paris');
  assert.ok(opens.length > 0);
  assert.ok(opens.every((item, index) => index === 0 || item.instant >= opens[index - 1].instant));
  assert.equal(secondsLabel(3661), '1h 01m');
});


test('rules and strategies can be added and edited with reversible version records', () => {
  let data = initializeAcademyData({}, fixtureSeed);
  data = addAcademyRule(data, { id: 'personal-rule', name: 'Personal rule', category: 'Discretionary', text: 'Record evidence.' }, new Date('2027-03-01T00:00:00Z'));
  data = addAcademyStrategy(data, { id: 'custom-strategy', name: 'Custom model', description: 'Private profile.' }, new Date('2027-03-01T00:00:00Z'));
  data = saveAcademyStrategy(data, 'custom-strategy', { description: 'Revised profile.' }, 'Refined entry notes', new Date('2027-03-02T00:00:00Z'));
  assert.equal(data.rules.at(-1).id, 'personal-rule');
  assert.equal(data.strategies.at(-1).version, 2);
  assert.equal(data.strategyVersions.at(-1).snapshot.description, 'Private profile.');
});

test('personal Academy rules and strategies can be archived and restored with version snapshots', () => {
  let data = initializeAcademyData({}, fixtureSeed);
  data = addAcademyRule(data, { id: 'personal-rule', name: 'My rule', category: 'Execution', text: 'Keep risk fixed.' }, new Date('2027-04-01T00:00:00Z'));
  data = addAcademyStrategy(data, { id: 'personal-strategy', name: 'My model', origin: 'Authenticated account', description: 'Private.' }, new Date('2027-04-01T00:00:00Z'));
  data = archiveAcademyRule(data, 'personal-rule', true, new Date('2027-04-02T00:00:00Z'));
  data = archiveAcademyStrategy(data, 'personal-strategy', true, new Date('2027-04-02T00:00:00Z'));
  assert.equal(data.rules.find(rule => rule.id === 'personal-rule').archived, true);
  assert.equal(data.strategies.find(strategy => strategy.id === 'personal-strategy').archived, true);
  assert.match(data.ruleVersions.at(-1).reason, /archived/i);
  assert.match(data.strategyVersions.at(-1).reason, /archived/i);
  data = archiveAcademyRule(data, 'personal-rule', false, new Date('2027-04-03T00:00:00Z'));
  data = archiveAcademyStrategy(data, 'personal-strategy', false, new Date('2027-04-03T00:00:00Z'));
  assert.equal(data.rules.find(rule => rule.id === 'personal-rule').archived, false);
  assert.equal(data.strategies.find(strategy => strategy.id === 'personal-strategy').archived, false);
  assert.throws(() => archiveAcademyRule(data, 'sweep', true), /protected/i);
  assert.throws(() => archiveAcademyStrategy(data, 'ism', true), /protected/i);
});

test('personal Academy lessons can be reordered or removed without changing other lesson identifiers', () => {
  const chapter = { id: 'chapter', lessons: [{ id: 'system', origin: 'Seed' }, { id: 'mine', origin: 'Personal addition' }, { id: 'another', origin: 'user' }] };
  const moved = moveAcademyLesson(chapter, 'another', -1);
  assert.deepEqual(moved.lessons.map(lesson => lesson.id), ['system', 'another', 'mine']);
  const removed = removePersonalAcademyLesson(moved, 'mine');
  assert.deepEqual(removed.lessons.map(lesson => lesson.id), ['system', 'another']);
  assert.throws(() => removePersonalAcademyLesson(chapter, 'system'), /protected/i);
  assert.deepEqual(chapter.lessons.map(lesson => lesson.id), ['system', 'mine', 'another']);
});

test('deleting a user chapter creates a reversible curriculum snapshot', () => {
  let data = initializeAcademyData({}, fixtureSeed);
  data = addAcademyChapter(data, 'foundation', { id: 'own', title: 'Own chapter' }, new Date('2027-03-01T00:00:00Z'));
  const removed = deleteAcademyChapter(data, 'foundation', 'own', new Date('2027-03-02T00:00:00Z'));
  assert.equal(removed.books[0].chapters.some(chapter => chapter.id === 'own'), false);
  assert.equal(removed.curriculumVersions.at(-1).reason, 'Chapter deleted');
  const restored = restoreAcademyVersion(removed, removed.curriculumVersions.at(-1).id);
  assert.equal(restored.books[0].chapters.some(chapter => chapter.id === 'own'), true);
});

test('True Open resolver handles the repeated New York fall-back wall time', () => {
  const beforeRepeatedOpen = new Date('2026-11-01T05:00:00Z');
  const opens = getUpcomingTrueOpens(beforeRepeatedOpen).filter(item => item.label === 'London session');
  assert.equal(opens.length, 2);
  assert.equal(opens[0].instant.toISOString(), '2026-11-01T05:30:00.000Z');
  assert.equal(opens[1].instant.toISOString(), '2026-11-01T06:30:00.000Z');
});
