import assert from 'node:assert/strict';
import test from 'node:test';
import { presetOf } from './reports/reportFormat.js';

test('a dated dashboard link waits for the site calendar before selecting a preset', () => {
  const date = '2026-12-16';
  assert.equal(presetOf(date, date, undefined), null);
  assert.equal(presetOf(date, date, date), 'today');
  assert.equal(presetOf(date, date, '2026-12-17'), 'custom');
});
