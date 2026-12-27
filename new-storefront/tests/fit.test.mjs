import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
// Letters of a hundred pixels: every one half as wide, and «ل» stands higher than a line does.
globalThis.document = { createElement: () => ({ getContext: () => ({ measureText: (line) => ({ width: line.length * 50, fontBoundingBoxAscent: 100, fontBoundingBoxDescent: 40, actualBoundingBoxAscent: line.includes('ل') ? 150 : 70, actualBoundingBoxDescent: 20 }) }) }) };
const { largest } = await load('home/fit.ts');

test('a name whose letters rise above their line gets the room over it, inside the same height', () => {
  const tall = largest('ليان', 1000, 280, 1.4), low = largest('سامر', 1000, 280, 1.4);
  assert.deepEqual([low.size, low.above, low.below], [200, 0, 0]);
  assert.ok(Math.abs(tall.above - 0.5) < 1e-9); // 1.5 high, and the line gives 1
  assert.ok(Math.abs(tall.size * (1.4 + tall.above) - 280) < 1e-9);
});
