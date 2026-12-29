import test from 'node:test';
import assert from 'node:assert/strict';
import { methodSectionsForChapter, methodTextForChapter, prioritySequencesFromSource } from '../src/methodology.js';

test('private method helpers read priority patterns from runtime source without shipping them in code', () => {
  const source = '# Private notes\n## Priority quarter patterns\n1-2-3, 3-4-2\n## Other section\n4-4-4';
  assert.deepEqual(prioritySequencesFromSource(source), ['1-2-3','3-4-2','4-4-4']);
  assert.deepEqual(methodSectionsForChapter(source, 'priority').map(section => section.title), ['Priority quarter patterns']);
  assert.match(methodTextForChapter(source, 'priority'), /1-2-3/);
});

test('method chapter sections remain empty until private source text is supplied', () => {
  assert.deepEqual(methodSectionsForChapter('', 'foundation'), []);
  assert.deepEqual(prioritySequencesFromSource(''), []);
});
