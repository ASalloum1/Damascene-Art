import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { failure, standIn } from './support/customer.mjs';

after(close);
const { refusal, support } = await load('contact/support.ts');
const { SUPPORT_ERRORS } = await load('contact/words/errors.ts');
const COPY = SUPPORT_ERRORS.list;

test('a failed contact request can be worded in both languages, whichever one it failed in', async (t) => {
  standIn(t, () => Response.json({ message: 'SQLSTATE[HY000]' }, { status: 418 }));
  assert.deepEqual(refusal(await failure(support.list()), COPY), ['تعذّر تحميل محادثات الدعم.', 'Could not load your support conversations.']);
});

test('a server error and a lost connection are worded in both languages too', async (t) => {
  standIn(t, () => Response.json({}, { status: 503 }));
  for (const error of [await failure(support.list()), new TypeError('Failed to fetch')]) {
    const [ar, en] = refusal(error, COPY);
    assert.match(ar, /[ء-ي]/);
    assert.doesNotMatch(en, /[ء-ي]/);
    assert.ok(en && en !== COPY.fallback[1]);
  }
  assert.deepEqual(refusal(new Error('x'), COPY), COPY.fallback);
});
