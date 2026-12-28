import assert from 'node:assert/strict';
import test from 'node:test';
import { changeWords } from './changeWords.mjs';

test('a change is written in one way, and in words alone where its percentage says nothing', () => {
  assert.deepEqual([107, -3, 0, 999, 1000, 4758, -1200].map((percent) => changeWords(percent, false).text), ['أعلى 107%', 'أقل 3%', 'مثله', 'أعلى 999%', 'أعلى بكثير', 'أعلى بكثير', 'أقل بكثير']);
  assert.deepEqual([107, -3, 0, 4758].map((percent) => changeWords(percent, true)), [{ way: 'more', text: 'Up 107%' }, { way: 'less', text: 'Down 3%' }, { way: 'same', text: 'Same' }, { way: 'more', text: 'Far above' }]);
  assert.deepEqual([changeWords(null, false), changeWords(undefined, true)], [null, null]);
});
