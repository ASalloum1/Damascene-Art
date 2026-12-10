import assert from 'node:assert/strict';
import { test } from 'node:test';
import { customerErrorMessage, readCustomerResponse } from '../src/utils/customerApi.js';

// #243: a failed customer request shows the page's copy, never the server's English.

const GONE = { ar: 'هذا المنتج لم يعد في سلتك، حدّث الصفحة.', en: 'This product is no longer in your cart. Refresh the page.' };

test('a failed response throws the page copy and keeps the server text for logs only', async () => {
  const response = Response.json({ message: 'Product cart row not found for your in progress cart.' }, { status: 404 });
  const error = await readCustomerResponse(response, { lang: 'ar', byStatus: { 404: GONE }, fallback: 'تعذّر تغيير الكمية.' })
    .then(() => assert.fail('a 404 must throw'), (thrown) => thrown);

  assert.equal(error.message, GONE.ar);
  assert.equal(error.status, 404);
  assert.equal(error.serverMessage, 'Product cart row not found for your in progress cart.');
  assert.equal(customerErrorMessage(error, { lang: 'ar' }), GONE.ar);
});

test('English pages get the English copy', async () => {
  const response = Response.json({ message: 'Validation failed.', errors: { email: ['The email has already been taken.'] } }, { status: 422 });
  const copy = {
    lang: 'en',
    byField: { email: { ar: 'هذا البريد الإلكتروني مسجّل مسبقاً.', en: 'This email is already registered.' } },
    fallback: { ar: 'فشل إنشاء الحساب.', en: 'Unable to create the account.' },
  };
  const error = await readCustomerResponse(response, copy).catch((thrown) => thrown);

  assert.equal(error.message, 'This email is already registered.');
});

test('a request that never reached the server says so; any other error gets the fallback', () => {
  assert.equal(
    customerErrorMessage(new TypeError('Failed to fetch'), { lang: 'ar', fallback: 'تعذّر إرسال الطلب.' }),
    'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.',
  );
  assert.equal(customerErrorMessage(new Error('Cannot read properties of undefined'), { lang: 'ar', fallback: 'تعذّر إرسال الطلب.' }), 'تعذّر إرسال الطلب.');
});

test('a successful response returns its body', async () => {
  assert.deepEqual(await readCustomerResponse(Response.json({ data: { ok: true } })), { data: { ok: true } });
});
