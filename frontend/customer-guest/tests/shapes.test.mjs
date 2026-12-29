// #402: the frame that a customer puts around a piece on their photo (src/seek/MarkPiece.tsx), as plain numbers: parts of the photo's width, the heights too.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { arrow, frame, frameAt, pullFrame } = await load('parts/shapes.ts');

/** A photo of 400 x 300 pixels on the screen: the thinnest frame is 24 of them, 0.06. */
const sheet = { low: 0.75, px: 1 / 400 };
const near = (got, wanted) => got.forEach((n, i) => assert.ok(Math.abs(n - wanted[i]) < 1e-9, `${got} is not ${wanted}`));
const start = [0.2, 0.3, 0.6, 0.5];

test('a drag draws a frame in any direction, and a press draws none', () => {
  near(frame([0.6, 0.5], [0.2, 0.3], sheet), start);
  near(frame([0.2, 0.3], [2, 2], sheet), [0.2, 0.3, 1, 0.75]);
  assert.equal(frame([0.2, 0.3], [0.21, 0.3], sheet), null);
});

test('a corner takes its two sides along, and the corner across from it stays', () => {
  near(pullFrame(start, 0, 0.1, 0.05, sheet), [0.3, 0.35, 0.6, 0.5]);
  near(pullFrame(start, 1, 0.1, 0.05, sheet), [0.2, 0.35, 0.7, 0.5]);
  near(pullFrame(start, 2, 0.1, 0.05, sheet), [0.2, 0.3, 0.7, 0.55]);
  near(pullFrame(start, 3, 0.1, 0.05, sheet), [0.3, 0.3, 0.6, 0.55]);
});

test('a corner never leaves the photo and never goes past the corner across from it', () => {
  near(pullFrame(start, 0, -1, -1, sheet), [0, 0, 0.6, 0.5]);
  near(pullFrame(start, 2, 1, 1, sheet), [0.2, 0.3, 1, 0.75]);
  near(pullFrame(start, 0, 1, 1, sheet), [0.54, 0.44, 0.6, 0.5]);
  near(pullFrame(start, 2, -1, -1, sheet), [0.2, 0.3, 0.26, 0.36]);
  // A frame that was made from close by is thinner than the thinnest one from here.
  near(pullFrame([0.01, 0.01, 0.03, 0.03], 0, 0.5, 0.5, sheet), [0, 0, 0.03, 0.03]);
  near(pullFrame([0.97, 0.72, 0.99, 0.74], 2, -0.5, -0.5, sheet), [0.97, 0.72, 1, 0.75]);
});

test('the whole frame keeps its size, on the photo and at its edge', () => {
  near(pullFrame(start, 'all', 0.1, -0.1, sheet), [0.3, 0.2, 0.7, 0.4]);
  near(frameAt(start, [0.5, 0.2], sheet), [0.3, 0.1, 0.7, 0.3]);
  near(frameAt(start, [0.99, 0.74], sheet), [0.6, 0.55, 1, 0.75]);
});

test('an arrow key goes 4 pixels of the screen, and 12 while it is held down', () => {
  near(arrow({ key: 'ArrowLeft', repeat: false }, sheet), [-0.01, 0]);
  near(arrow({ key: 'ArrowDown', repeat: true }, sheet), [0, 0.03]);
  assert.equal(arrow({ key: 'Enter', repeat: false }, sheet), null);
});
