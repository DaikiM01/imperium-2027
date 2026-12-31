import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

let vite, Editor, TradeEditorFields;
before(async () => {
  vite = await createServer({ root: process.cwd(), configFile: false, plugins: [react()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  ({ Editor } = await vite.ssrLoadModule('/src/Editor.jsx'));
  ({ TradeEditorFields } = await vite.ssrLoadModule('/src/TradeEditorFields.jsx'));
});
after(async () => { await vite?.close(); });

test('trade editor presents every existing field in grouped sections with fixed actions', () => {
  const markup = renderToStaticMarkup(React.createElement(Editor, {
    title: 'Edit trade',
    className: 'trade-editor',
    onClose() {},
    onSave() {},
  }, pictureProps => React.createElement(TradeEditorFields, {
    item: {
      id: 'trade-1', title: 'Synthetic test trade', entryDate: '2027-01-02', strategy: 'Long strategy label '.repeat(6),
      linkedAcademyChapterId: 'chapter-1', linked369ObservationId: 'case-1',
      checklist: { sweep: 'followed' }, beforeNotes: 'Existing notes', picture: '',
    },
    model: { tradingPlanner: { accounts: ['Evaluation account'] }, tradingPerformance: { customTags: ['Opening range'] } },
    research: [{ kind: 'academy', data: {
      books: [{ title: 'A long Academy book title', chapters: [{ id: 'chapter-1', title: 'A long Academy chapter reference'.repeat(2) }] }],
      rules: [{ id: 'rule-1', name: 'Rule one', version: 2 }],
      researchEntries: [{ id: 'research-1', title: 'Research reference' }],
      strategies: [{ id: 'academy-strategy', name: 'Strategy with a long name', version: 3 }],
    } }, { id: 'case-1', kind: '369-case', data: { title: 'Synthetic 369 observation' } }],
    pictureProps: { picture: '', choosePicture() {}, clearPicture() {} },
  })));

  for (const title of [
    'Execution and financial information', 'Strategy and market context', 'Tags and classifications',
    'Execution checklist and rule compliance', 'Infinite Sequence and 369 observations',
    'Academy and research references', 'Trade notes, mistakes and lessons', 'Attachments and screenshots',
  ]) assert.match(markup, new RegExp(title));
  for (const name of [
    'entryDate', 'title', 'account', 'instrument', 'direction', 'entryTime', 'exitDate', 'exitTime', 'netPnl',
    'entryPrice', 'exitPrice', 'quantity', 'plannedStop', 'plannedTarget', 'plannedRisk', 'grossPnl', 'fees', 'realizedR',
    'strategy', 'strategyRuleVersion', 'session', 'setup', 'tags', 'emotion', 'mistakes', 'qualifiedSetup', 'ruleStatus',
    'checklist_sweep', 'checklist_stacking', 'checklist_ssmt', 'checklist_trueOpens', 'checklist_bias', 'checklist_dol',
    'pattern369', 'linked369ObservationId', 'linkedAcademyChapterId', 'linkedAcademyRuleId', 'linkedAcademyResearchId',
    'beforeNotes', 'afterNotes', 'text', 'lessons',
  ]) assert.match(markup, new RegExp(`name="${name}"`), `Expected trade field ${name}`);
  assert.match(markup, /class="dialog-form-content"/);
  assert.match(markup, /class="outline-button dialog-cancel"/);
  assert.match(markup, /type="submit" class="gold-button"/);
  assert.match(markup, /A long Academy chapter reference/);
});

test('trade editor responsive CSS provides a wide desktop modal and single-column mobile form', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../src/extensions.css', import.meta.url), 'utf8');
  assert.match(css, /\.imperium \.dialog\.trade-editor[\s\S]*?width: min\(960px, 100%\)/);
  assert.match(css, /\.trade-form-grid \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 620px\)[\s\S]*?\.trade-form-grid \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});
