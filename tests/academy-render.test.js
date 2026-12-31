import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

let vite, SequenceAcademy, HabitManager, formatHabitCount, ResearchLab, ResearchPreview, AcademyErrorBoundary;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ default: SequenceAcademy } = await vite.ssrLoadModule('/src/SequenceAcademy.jsx'));
  ({ default: HabitManager, formatHabitCount } = await vite.ssrLoadModule('/src/HabitManager.jsx'));
  ({ ResearchLab, ResearchPreview } = await vite.ssrLoadModule('/src/ResearchLab.jsx'));
  ({ AcademyErrorBoundary } = await vite.ssrLoadModule('/src/AcademyErrorBoundary.jsx'));
});
after(async () => { await vite?.close(); });

const academy = {
  title: 'Private Academy fixture', seedVersion: 1,
  priorityPatterns: ['1-1-1', '3-3-3'],
  books: [{ id: 'book-one', title: 'Book I', chapters: [{ id: 'chapter-one', title: 'Nested quarters', subtitle: 'Study fixture', origin: 'My methodology', lessons: [{ id: 'lesson-one', title: 'Parent context', definition: 'A definition stored in the current account.', explanation: 'An explanation with an illustrative chart.', application: 'Use the selected parent context.', examples: ['A bullish example.', 'A bearish example.'], rules: ['Record evidence.'], exceptions: ['None assumed.'], commonMistakes: ['Do not guess.'], related: ['Sequence study'], questions: ['What is the parent?'], diagram: 'nested-quarters' }] }] }],
  rules: [{ id: 'rule-one', name: 'Rule fixture', category: 'Mandatory', status: 'Working rule', text: 'Private record content.' }],
  strategies: [{ id: 'strategy-one', name: 'Private profile', description: 'Account-owned profile.' }],
};

// Synthetic data mirrors the initialized record shape and deliberately mixes
// text and arrays, without containing any private methodology or account data.
function populatedAcademy() {
  let chapterNumber = 0, lessonNumber = 0;
  const books = Array.from({ length: 9 }, (_, bookIndex) => {
    const chapterCount = bookIndex < 7 ? 4 : 3;
    const chapters = Array.from({ length: chapterCount }, () => {
      const currentChapter = ++chapterNumber;
      const lessonCount = currentChapter <= 8 ? 2 : 1;
      const lessons = Array.from({ length: lessonCount }, (_, lessonIndex) => {
        const currentLesson = ++lessonNumber;
        return {
          id: `synthetic-lesson-${currentLesson}`,
          title: `Synthetic lesson ${currentLesson}`,
          origin: lessonIndex % 2 ? { label: 'Synthetic source' } : 'Synthetic source',
          definition: 'A generic test definition.',
          explanation: 'A generic explanation with safe display text.',
          application: lessonIndex % 2 ? ['First step', 'Second step'] : 'First step\nSecond step',
          examples: lessonIndex % 2 ? ['Example one', 'Example two'] : 'Example one\nExample two',
          rules: 'Generic test rule', exceptions: [],
          commonMistakes: [{ label: 'Do not assume' }], related: null,
          questions: ['What was observed?'], tags: lessonIndex % 2 ? ['synthetic'] : 'synthetic',
          diagram: currentLesson === 1 ? [{ type: 'sequence-decoder' }, { type: 'quarter-clock' }] : currentLesson === 2 ? { label: 'generic diagram metadata', values: [1, 2, 3] } : undefined,
          tables: currentLesson === 3 ? [{ headers: ['Field', 'Value'], rows: [['sample', 1], 'plain row'] }] : undefined,
          references: currentLesson === 4 ? ['Synthetic reference', { title: 'Synthetic link', url: 'https://example.test/reference' }] : undefined,
        };
      });
      return { id: `synthetic-chapter-${currentChapter}`, title: `Synthetic chapter ${currentChapter}`, subtitle: 'Fixture chapter', lessons };
    });
    return { id: `synthetic-book-${bookIndex + 1}`, title: `Synthetic book ${bookIndex + 1}`, chapters };
  });
  return { title: 'Synthetic populated Academy', seedVersion: 1, priorityPatterns: ['1-1-1', '3-3-3'], books, completed: [], bookmarks: [], annotations: {}, researchEntries: [], rules: [], strategies: [], trueOpens: [], cycleMappings: {} };
}

test('Academy renders structured private lessons and interactive tools from account data', () => {
  const html = renderToStaticMarkup(React.createElement(SequenceAcademy, { data: academy, onSave: () => {} }));
  assert.match(html, /Private Academy fixture/);
  assert.match(html, /Parent context/);
  assert.match(html, /A bullish example/);
  assert.match(html, /INTERACTIVE ILLUSTRATION/);
  assert.match(html, /Educational chart controls/i);
  assert.doesNotMatch(html, /NaN|Infinity/);
});

test('Academy without an initialized account record shows a secure empty state', () => {
  const html = renderToStaticMarkup(React.createElement(SequenceAcademy, { data: {}, onSave: () => {} }));
  assert.match(html, /Secure account initialization required/);
  assert.match(html, /No methodology is bundled/);
});

test('initialized account record envelope renders all nine books and mixed lesson fields', () => {
  const data = populatedAcademy();
  const records = [{ id: 'academy', kind: 'academy', data }];
  const html = renderToStaticMarkup(React.createElement(ResearchLab, { records, setRecords: () => {}, trades: [], go: () => {}, open: () => {}, initialTab: 'Academy' }));
  assert.match(html, /Synthetic populated Academy/);
  for (let index = 1; index <= 9; index++) assert.match(html, new RegExp(`Synthetic book ${index}`));
  assert.match(html, /Synthetic lesson 1/);
  assert.match(html, /Example one/);
  assert.match(html, /First step/);
  assert.match(html, /Three nested quarter positions/);
  assert.match(html, /Quarter clock/);
  assert.doesNotMatch(html, /value\.map is not a function|Objects are not valid as a React child/);
});

test('interactive tools render directly from a populated Academy account record', () => {
  const html = renderToStaticMarkup(React.createElement(SequenceAcademy, { data: populatedAcademy(), initialSection: 'Interactive tools', onSave: () => {} }));
  assert.match(html, /Interactive quarter sequence decoder/);
  assert.match(html, /Quarterly Theory clock/);
  assert.match(html, /Q3-Q3-Q3|3-3-3/);
});

test('Academy rule and strategy managers expose archival for account-created records only', () => {
  const data = { ...populatedAcademy(), rules: [{ id: 'personal-rule', name: 'Personal risk rule', origin: 'user', text: 'Keep risk stable.' }, { id: 'protected-rule', name: 'System rule', origin: 'system', text: 'Protected.' }], strategies: [{ id: 'personal-model', name: 'Personal model', origin: 'Authenticated account', description: 'Private.' }] };
  const html = renderToStaticMarkup(React.createElement(SequenceAcademy, { data, initialSection: 'Rules & strategies', onSave: () => {} }));
  assert.match(html, /Archive/);
  assert.match(html, /Personal risk rule/);
  assert.match(html, /System rule/);
  assert.match(html, /Personal model/);
  assert.match(html, /Rule manager/);
});

test('all 34 chapters and 42 lessons render when selected from a populated Academy', () => {
  const data = populatedAcademy();
  const chapters = data.books.flatMap(book => book.chapters);
  assert.equal(data.books.length, 9);
  assert.equal(chapters.length, 34);
  assert.equal(chapters.reduce((count, chapter) => count + chapter.lessons.length, 0), 42);
  for (const chapter of chapters) {
    const html = renderToStaticMarkup(React.createElement(SequenceAcademy, { data, initialChapterId: chapter.id, onSave: () => {} }));
    assert.match(html, new RegExp(chapter.title));
    for (const lesson of chapter.lessons) assert.match(html, new RegExp(lesson.title));
  }
});

test('Academy boundary provides an isolated fallback while preserving saved content', () => {
  const boundary = new AcademyErrorBoundary({ label: 'Synthetic lesson', children: null });
  boundary.state = { error: new TypeError('synthetic render fault') };
  const html = renderToStaticMarkup(boundary.render());
  assert.match(html, /PRIVATE CONTENT PRESERVED/);
  assert.match(html, /saved content has not been changed/i);
});

test('research preview tolerates non-string notes and invalid math without crashing', () => {
  const structured = renderToStaticMarkup(React.createElement(ResearchPreview, { text: { observation: 'synthetic note' } }));
  const invalidMath = renderToStaticMarkup(React.createElement(ResearchPreview, { text: 'A malformed expression: $\\notARealCommand$' }));
  assert.match(structured, /synthetic note/);
  assert.match(invalidMath, /notARealCommand/);
});

test('Habit manager renders without existing habits and does not invent completion data', () => {
  const html = renderToStaticMarkup(React.createElement(HabitManager, { model: { habits: [], history: {} }, updateModel: () => {} }));
  assert.match(html, /No active habits/);
  assert.match(html, /No habits yet|—/);
  assert.doesNotMatch(html, /100%/);
});

test('habit cards expose a large binary completion target and keep numeric progress separate', () => {
  const html = renderToStaticMarkup(React.createElement(HabitManager, { model: { habits: [
    { id: 'walk', label: 'Walk', trackingType: 'boolean', status: 'active' },
    { id: 'read', label: 'Read pages', trackingType: 'number', target: 20, unit: 'pages', status: 'active' },
  ], history: {}, habitValues: {} }, updateModel: () => {} }));
  assert.match(html, /habit-manager-completion/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /Decrease Read pages progress/);
  assert.match(html, /Increase Read pages progress/);
  assert.match(html, /Reset/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});

test('habit status counts stay compact and readable at large account sizes', () => {
  assert.equal(formatHabitCount(0), '0');
  assert.equal(formatHabitCount(999), '999');
  assert.equal(formatHabitCount(1000), '1K');
  assert.equal(formatHabitCount(1250), '1.3K');
  assert.equal(formatHabitCount(1250000), '1.3M');
});
