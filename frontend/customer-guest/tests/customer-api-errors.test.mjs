import assert from 'node:assert/strict';
import { test } from 'node:test';
import { customerErrorMessage, readCustomerResponse, refusedField } from '../src/utils/customerApi.js';
import { createApiError } from '../../shared/apiErrorMessages.mjs';
import { cartErrorMessage } from '../src/utils/cartCopy.js';

// #243: a failed customer request shows the page's copy, never the server's English.

const GONE = { ar: 'هذا المنتج لم يعد في سلتك، حدّث الصفحة.', en: 'This product is no longer in your cart. Refresh the page.' };

test('cart failures follow language changes and distinguish missing lines from invalid coupons', () => {
  const missing = createApiError(404, { message: 'Internal error' }, { lang: 'ar' });
  assert.equal(cartErrorMessage(missing, 'quantity', 'en'), GONE.en);
  assert.equal(cartErrorMessage(missing, 'remove', 'ar'), GONE.ar);
  assert.equal(cartErrorMessage(missing, 'applyCoupon', 'en'), 'This coupon is invalid or unavailable for your account.');
  assert.equal(cartErrorMessage(missing, 'applyCoupon', 'ar'), 'كود الخصم غير صالح أو غير متاح لحسابك.');
  assert.equal(cartErrorMessage(new TypeError(), 'load', 'en'), 'Could not reach the server. Check the connection and try again.');
});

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

// #243 round 2: a refused field goes under that field, anything else to a Toast.
test('refusedField names the first listed field a 422 refused, and nothing otherwise', () => {
  const refused = createApiError(422, { message: 'Validation failed.', errors: { street: ['x'], zip_code: ['y'] } });
  assert.equal(refusedField(refused, ['zip_code', 'street']), 'street');
  assert.equal(refusedField(refused, ['zip_code']), 'zip_code');
  assert.equal(refusedField(refused, ['city']), '');
  assert.equal(refusedField(createApiError(500, { errors: { street: ['x'] } }), ['street']), '');
  assert.equal(refusedField(new TypeError('Failed to fetch'), ['street']), '');
});
