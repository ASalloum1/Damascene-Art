import assert from 'node:assert/strict';
import { test } from 'node:test';

// The API module reads the page's address when it loads.
globalThis.window ??= Object.assign(new EventTarget(), { location: { origin: 'http://localhost:5173' } });
globalThis.document ??= Object.assign(new EventTarget(), { cookie: '', documentElement: { lang: 'ar' } });
const { fetchCustomerSupportConversations, supportErrorCopy, SUPPORT_ERRORS } = await import('../src/api/customerSupportApi.js');

const COPY = SUPPORT_ERRORS.conversations;

test('a failed contact request can be worded in both languages, whichever one it failed in', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'SQLSTATE[HY000]' }, { status: 418 }));
  const error = await fetchCustomerSupportConversations().then(() => assert.fail('it must throw'), (thrown) => thrown);
  assert.deepEqual(supportErrorCopy(error, COPY), {
    ar: 'تعذّر تحميل محادثات الدعم.',
    en: 'Could not load your support conversations.',
  });
});

test('a server error and a lost connection are worded in both languages too', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 503 }));
  const error = await fetchCustomerSupportConversations().then(() => assert.fail('it must throw'), (thrown) => thrown);
  for (const failure of [error, new TypeError('Failed to fetch')]) {
    const { ar, en } = supportErrorCopy(failure, COPY);
    assert.match(ar, /[ء-ي]/);
    assert.doesNotMatch(en, /[ء-ي]/);
    assert.ok(en && en !== COPY.fallback.en);
  }
  assert.deepEqual(supportErrorCopy(new Error('x'), COPY), COPY.fallback);
});
