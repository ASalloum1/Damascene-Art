// #243: the staff messaging requests throw the page's own copy, never the server's English text.
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.window = { location: { origin: 'http://localhost:5173' }, addEventListener() {} };
globalThis.document = {
  cookie: 'XSRF-STAFF=token',
  visibilityState: 'visible',
  documentElement: { lang: 'ar' },
  addEventListener() {},
  getElementById() { return null; },
};
globalThis.localStorage = { setItem() {} };

const api = await import('./internalMessagingApi.mjs');

function answer(status, body) {
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('a failed request names what failed in Arabic and keeps the server text for logs', async () => {
  const body = { message: 'Unable to retrieve fulfillment messages right now.' };
  answer(503, body);
  await assert.rejects(api.fetchFulfillmentMessages(), (error) => {
    assert.equal(error.message, 'تعذّر تحميل رسائل التجهيز.');
    assert.equal(error.status, 503);
    assert.deepEqual(error.payload, body);
    assert.equal(error.serverMessage, body.message);
    return true;
  });
  answer(500, { message: 'Unable to send support reply right now.' });
  await assert.rejects(api.sendSupportMessage(7, { body: 'hello' }), { message: 'تعذّر إرسال الرد.' });
});

test('statuses the server explains get their own copy', async () => {
  answer(409, { message: 'This conversation is already claimed by another support manager.' });
  await assert.rejects(api.claimSupportConversation(4), { message: 'لا يمكن استلام المحادثة: إما أنها مغلقة أو استلمها مدير آخر.' });
  answer(409, { message: 'Reopen the conversation before sending a reply.' });
  await assert.rejects(api.sendSupportMessage(4, { body: 'hi' }), { message: 'لا يمكن الرد الآن: المحادثة مغلقة أو استلمها مدير آخر. حدّثها ثم أعد المحاولة.' });
  answer(422, { message: 'The image field must be an image.', errors: { image: ['The image field must be an image.'] } });
  await assert.rejects(api.sendInternalMessage(3, { body: 'x' }), { message: 'الصورة غير مقبولة: الصيغ المسموحة هي JPEG وPNG وWebP بحجم لا يتجاوز 5 MB.' });
  answer(422, { message: 'A message must contain text or an image.' });
  await assert.rejects(api.sendFulfillmentMessage(9, ' '), { message: 'اكتب نص الرسالة قبل الإرسال.' });
  answer(403, { message: 'You do not have access to this conversation.' });
  await assert.rejects(api.fetchInternalConversation(3), { message: 'لا تملك صلاحية لهذا الإجراء.' });
});

// Owner decision 16.20: the admin is «مدير المتاجر» here as everywhere else in the staff apps.
test('the claim messages name the admin role «مدير المتاجر»', async () => {
  answer(403, { message: 'Only the claim owner or Admin can release this conversation.' });
  await assert.rejects(api.releaseSupportConversation(2), { message: 'فقط المدير الذي استلم المحادثة أو مدير المتاجر يمكنه إلغاء استلامها.' });
  answer(409, { message: 'Only the claim owner or Admin can close this conversation.' });
  await assert.rejects(api.updateSupportConversationStatus(2, 'closed'), { message: 'فقط المدير الذي استلم المحادثة أو مدير المتاجر يمكنه إغلاقها.' });
});

test('an English page gets the English copy', async () => {
  document.documentElement.lang = 'en';
  try {
    answer(503, { message: 'Unable to retrieve internal conversations right now.' });
    await assert.rejects(api.fetchInternalConversations(), { message: 'Failed to load conversations.' });
    answer(409, { message: 'Only the claim owner or Admin can close this conversation.' });
    await assert.rejects(api.updateSupportConversationStatus(2, 'closed'), { message: 'Only the manager who claimed the conversation or the Stores Manager can close it.' });
    answer(403, { message: 'Only the claim owner or Admin can release this conversation.' });
    await assert.rejects(api.releaseSupportConversation(2), { message: 'Only the manager who claimed the conversation or the Stores Manager can release it.' });
  } finally {
    document.documentElement.lang = 'ar';
  }
});

test('a request that never reaches the server is a connection failure, and an abort stays an abort', async () => {
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(api.fetchSupportConversations(), (error) => {
    assert.equal(error.status, 0);
    assert.equal(error.message, 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.');
    return true;
  });

  const controller = new AbortController();
  globalThis.fetch = async (_url, init) => {
    controller.abort();
    init.signal.throwIfAborted();
  };
  await assert.rejects(api.fetchInternalContacts({ signal: controller.signal }), { name: 'AbortError' });
});

test('a live channel that the server is too busy to allow is asked for again, and another refusal is not', async (t) => {
  // No pause between two tries.
  t.mock.method(globalThis, 'setTimeout', (() => { const real = globalThis.setTimeout; return (run) => real(run, 0); })());
  const ask = (statuses) => {
    const asked = [];
    globalThis.fetch = async (_url, init) => {
      const status = statuses[asked.length];
      asked.push(JSON.parse(init.body));
      const body = status === 200 ? { auth: 'key:signature' } : { message: 'Session storage is busy.' };
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    };
    return new Promise((resolve) => {
      api.createStaffEchoAuthorizer()({ name: 'private-staff.1' }).authorize('12.34', (error, data) => resolve({ asked, error: error?.message, data }));
    });
  };
  const request = { socket_id: '12.34', channel_name: 'private-staff.1' };
  assert.deepEqual(await ask([503, 200]), { asked: [request, request], error: undefined, data: { auth: 'key:signature' } });
  assert.equal((await ask([503, 503, 503])).error, 'Session storage is busy.');
  assert.equal((await ask([403, 200])).asked.length, 1);
});
