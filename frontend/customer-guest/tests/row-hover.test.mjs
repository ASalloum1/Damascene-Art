import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// Owner, 28 Dec 2026: under the pointer a row gets a soft rounded field (`.spot`, styles/base.css). A line is only on words
// that always have one, so no rule brings it with the pointer.
const styles = new URL('../src/styles/', import.meta.url);

test('no line comes with the pointer', () => {
  const lines = [];
  for (const name of readdirSync(styles).filter((file) => file.endsWith('.css'))) {
    const css = readFileSync(new URL(name, styles), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (selector.includes(':hover') && /text-decoration(-line)?:[^;]*underline/.test(body)) lines.push(`${name}: ${selector.trim()}`);
    }
  }
  assert.deepEqual(lines, []);
});
