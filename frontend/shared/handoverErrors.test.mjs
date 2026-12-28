import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { handoverErrors } from './handoverErrors.mjs';

test('every late press that the server refuses has a sentence in both languages', () => {
  const service = readFileSync(new URL('../../backend/app/Services/online/OnlineOrderFulfillmentService.php', import.meta.url), 'utf8');
  const codes = [...service.matchAll(/'(handover\.[a-z_]+)'/g)].map(([, code]) => code).sort();
  assert.ok(codes.length > 0);
  for (const english of [false, true]) assert.deepEqual(Object.keys(handoverErrors(english)).sort(), codes);
});
