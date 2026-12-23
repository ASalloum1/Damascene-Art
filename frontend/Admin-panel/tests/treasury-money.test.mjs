// Treasury amounts and dates read like every other staff page (#179).
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDateTime } from '../src/pages/admin/treasuryMoney.js';

test('the ledger date puts the day first in both languages, with the store clock', () => {
  assert.equal(formatDateTime('2026-12-21T21:05:00Z', false), '22/12/2026 · 12:05 ص');
  assert.equal(formatDateTime('2026-12-22T20:59:00Z', true), '22/12/2026 · 11:59 PM');
  assert.equal(formatDateTime(null, true), '—');
});
