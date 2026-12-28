import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { returnFocus } from './focusWasLost.js';

const body = { matches: () => false };
const pressed = { matches: () => false };
let frames;
const nextFrame = () => frames.splice(0).forEach((run) => run());

beforeEach(() => {
  frames = [];
  globalThis.requestAnimationFrame = (run) => frames.push(run);
  globalThis.document = { body, activeElement: pressed };
});

function control() {
  const it = { matches: () => false, focused: 0, focus() { this.focused += 1; document.activeElement = this; } };
  return it;
}

test('the focus is given back when React draws the answer some frames later', () => {
  const row = control();
  returnFocus(() => row);
  nextFrame();
  nextFrame();
  assert.equal(row.focused, 0, 'the pressed button is still there and keeps the focus');
  document.activeElement = body;
  nextFrame();
  assert.equal(row.focused, 1);
  assert.equal(frames.length, 0);
});

test('what is not drawn yet is looked for again, and the search ends', () => {
  const row = control();
  let drawn = null;
  document.activeElement = body;
  returnFocus(() => drawn);
  nextFrame();
  drawn = row;
  nextFrame();
  assert.equal(row.focused, 1);

  document.activeElement = body;
  returnFocus(() => null);
  for (let i = 0; i < 20; i += 1) nextFrame();
  assert.equal(frames.length, 0);
});

test('whoever moved the focus to another control keeps it', () => {
  const row = control();
  returnFocus(() => row);
  document.activeElement = control();
  for (let i = 0; i < 20; i += 1) nextFrame();
  assert.equal(row.focused, 0);
});
