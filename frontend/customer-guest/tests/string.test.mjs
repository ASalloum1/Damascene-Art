import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { rowsOf, stringThrough } = await load('said/string.ts');
const peg = (x, y) => ({ x, y });

test('sheets that stand side by side share a string, also when they hang a little lower', () => {
  const pegs = [peg(960, 63), peg(575, 72), peg(180, 65), peg(960, 721), peg(575, 730)];
  assert.deepEqual(rowsOf(pegs).map((row) => row.length), [3, 2]);
  assert.deepEqual(rowsOf([peg(180, 63), peg(180, 426), peg(180, 773)]).map((row) => row.length), [1, 1, 1], 'on a phone each has its own');
  assert.deepEqual(rowsOf([]), []);
});

test('the string goes from one edge of the screen to the other through every peg, from left to right', () => {
  const points = (path) => [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=Q|$)/g)].map(([, x, y]) => [Number(x), Number(y)]);
  assert.deepEqual(points(stringThrough([peg(960, 63), peg(575, 72), peg(180, 65)], { x: -64, above: 30 }, { x: 1216, above: 44 })), [[-64, 35], [180, 65], [575, 72], [960, 63], [1216, 19]]);
  assert.deepEqual(points(stringThrough([peg(179, 63)], { x: -16, above: 30 }, { x: 374, above: 44 })), [[-16, 33], [179, 63], [374, 19]]);
});
