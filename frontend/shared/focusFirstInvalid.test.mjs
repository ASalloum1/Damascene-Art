import assert from 'node:assert/strict';
import test from 'node:test';
import { focusFirstInvalid } from './focusFirstInvalid.mjs';

/** A form whose first wrong field is marked and enabled from the frame `ready` on; runs 20 frames. */
function run(ready) {
  const queue = [];
  let frame = 0;
  let focused = 0;
  globalThis.requestAnimationFrame = (callback) => queue.push(callback);
  const field = { focus: () => { focused += 1; } };
  const form = { current: { querySelector: () => (frame >= ready ? field : null) } };
  focusFirstInvalid(form);
  for (; frame < 20; frame += 1) queue.splice(0).forEach((callback) => callback());
  return focused;
}

test('the focus waits for a field that is marked a few frames late, and moves once', () => {
  assert.equal(run(0), 1);
  assert.equal(run(4), 1);
});

test('a form that marks nothing is left alone after a moment', () => {
  assert.equal(run(15), 0);
});
