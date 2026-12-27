import assert from 'node:assert/strict';
import test from 'node:test';
import { focusFirstInvalid } from './focusFirstInvalid.mjs';

/**
 * A form whose first wrong field is marked and enabled from the frame `ready` on, and can take the focus from `shown` on;
 * runs 20 frames. A window that gives its button the focus back at the end of the frame `taken` takes it once.
 */
function run(ready, shown = ready, taken = null) {
  const queue = [];
  let frame = 0;
  let focused = 0;
  globalThis.requestAnimationFrame = (callback) => queue.push(callback);
  globalThis.document = { activeElement: null };
  const field = { focus: () => { if (frame >= shown) { document.activeElement = field; focused += 1; } } };
  const form = { current: { querySelector: () => (frame >= ready ? field : null) } };
  focusFirstInvalid(form);
  for (; frame < 20; frame += 1) {
    queue.splice(0).forEach((callback) => callback());
    if (frame === taken) document.activeElement = null;
  }
  assert.equal(document.activeElement, focused ? field : null);
  return focused;
}

test('the focus waits for a field that is marked a few frames late, and moves once', () => {
  assert.equal(run(0), 1);
  assert.equal(run(4), 1);
  // A question stood over the form when the answer came.
  assert.equal(run(0, 3), 1);
  assert.equal(run(0, 3, 3), 2);
});

test('a form that marks nothing is left alone after a moment', () => {
  assert.equal(run(15), 0);
});
