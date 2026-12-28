import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { counted, CUPS } = await load('lib/count.ts');
const cups = (n) => counted(n, 'ar', CUPS, ['cup', 'cups']);

test('an Arabic noun follows its number, and the rule starts again at each hundred', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 99].map(cups), ['فنجان واحد', 'فنجانان', '3 فناجين', '10 فناجين', '11 فنجاناً', '99 فنجاناً']);
  assert.deepEqual([100, 101, 102, 103, 111, 200, 1200].map(cups), ['100 فنجان', '101 فنجان', '102 فنجان', '103 فناجين', '111 فنجاناً', '200 فنجان', '1,200 فنجان']);
  assert.equal(counted(1, 'en', CUPS, ['cup', 'cups']), '1 cup');
});
