import assert from 'node:assert/strict';
import { test } from 'node:test';

// The API module reads the page's address when it loads.
globalThis.window ??= Object.assign(new EventTarget(), { location: { origin: 'http://localhost:5173' } });
globalThis.document ??= Object.assign(new EventTarget(), { cookie: '', documentElement: { lang: 'ar' } });
const { fetchCustomerSupportConversations, supportErrorCopy } = await import('../src/api/customerSupportApi.js');

const PAGE = { ar: 'نص الصفحة', en: 'The page text' };

test('a failed contact request can be worded in both languages, whichever one it failed in', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'SQLSTATE[HY000]' }, { status: 418 }));
  const error = await fetchCustomerSupportConversations().then(() => assert.fail('it must throw'), (thrown) => thrown);
  assert.deepEqual(supportErrorCopy(error, PAGE), {
    ar: 'تعذّر تحميل محادثات الدعم.',
    en: 'Unable to load your support conversations.',
  });
});

test('a server error and a lost connection are worded in both languages too', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 503 }));
  const error = await fetchCustomerSupportConversations().then(() => assert.fail('it must throw'), (thrown) => thrown);
  for (const failure of [error, new TypeError('Failed to fetch')]) {
    const { ar, en } = supportErrorCopy(failure, PAGE);
    assert.match(ar, /[ء-ي]/);
    assert.doesNotMatch(en, /[ء-ي]/);
    assert.ok(en && en !== PAGE.en);
  }
  assert.deepEqual(supportErrorCopy(new Error('x'), PAGE), PAGE);
});
