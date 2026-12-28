import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { failure, standIn } from './support/customer.mjs';

after(close);
const { ApiError, api } = await load('lib/api.ts');
const { errorText, refusedField } = await load('lib/answer.ts');
const { CART_ERRORS } = await load('orders/words.ts');

// #243: a failed customer request shows the page's copy, never the server's English.

const GONE = { ar: 'هذا المنتج لم يعد في سلتك، حدّث الصفحة.', en: 'This product is no longer in your cart. Refresh the page.' };

test('cart failures follow language changes and distinguish missing lines from invalid coupons', () => {
  const missing = new ApiError(404, null, 'Internal error', { message: 'Internal error' });
  assert.equal(errorText(missing, 'en', CART_ERRORS.quantity), GONE.en);
  assert.equal(errorText(missing, 'ar', CART_ERRORS.remove), GONE.ar);
  assert.equal(errorText(missing, 'en', CART_ERRORS.applyCoupon), 'This coupon is invalid or unavailable for your account.');
  assert.equal(errorText(missing, 'ar', CART_ERRORS.applyCoupon), 'الكوبون غير صالح أو غير متاح لحسابك.');
  assert.equal(errorText(new TypeError(), 'en', CART_ERRORS.load), 'Could not reach the server. Check the connection and try again.');
});

test('a failed response is worded by the page and keeps the server text for logs only', async (t) => {
  const said = 'Product cart row not found for your in progress cart.';
  standIn(t, () => Response.json({ message: said }, { status: 404 }));
  const error = await failure(api('/customers/product-carts/plus-one', { method: 'POST', body: { product_cart_id: 4 } }));
  assert.ok(error instanceof ApiError);
  assert.deepEqual([error.status, error.message], [404, said]);
  assert.equal(errorText(error, 'ar', CART_ERRORS.quantity), GONE.ar);
  for (const lang of ['ar', 'en']) assert.ok(!errorText(error, lang).includes(said), 'without words of its own a page shows the general ones');
});

test('English pages get the English copy', async (t) => {
  standIn(t, () => Response.json({ message: 'Validation failed.', errors: { email: ['The email has already been taken.'] } }, { status: 422 }), { lang: 'en' });
  const error = await failure(api('/customers/register', { method: 'POST', body: {}, guest: true }));
  const words = { byField: { email: ['هذا البريد الإلكتروني مسجّل مسبقاً.', 'This email is already registered.'] }, fallback: ['فشل إنشاء الحساب.', 'Could not create the account.'] };
  assert.equal(errorText(error, 'en', words), 'This email is already registered.');
});

test('a request that never reached the server says so; any other error gets the fallback', async (t) => {
  const words = { fallback: ['تعذّر إرسال الطلب.', 'The request was not sent.'] };
  standIn(t, () => { throw new TypeError('Failed to fetch'); });
  assert.equal(errorText(await failure(api('/customers/orders')), 'ar', words), 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.');
  assert.equal(errorText(new Error('Cannot read properties of undefined'), 'ar', words), 'تعذّر إرسال الطلب.');
});

test('a server that fails is worded in the language of the page, without its own message', async (t) => {
  standIn(t, () => Response.json({ message: 'Internal error' }, { status: 500 }));
  assert.equal(errorText(await failure(api('/customers/wish-lists')), 'ar'), 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
});

test('a successful response returns its body', async (t) => {
  standIn(t, () => Response.json({ data: { ok: true } }));
  assert.deepEqual(await api('/customers/orders'), { data: { ok: true } });
});

// #243 round 2: a refused field is marked itself, anything else is said once.
test('refusedField names the first listed field a 422 refused, and nothing otherwise', () => {
  const refused = (status, errors) => new ApiError(status, null, 'Validation failed.', { errors });
  const both = refused(422, { street: ['x'], zip_code: ['y'] });
  assert.equal(refusedField(both, ['zip_code', 'street']), 'street');
  assert.equal(refusedField(both, ['zip_code']), 'zip_code');
  assert.equal(refusedField(both, ['city']), null);
  assert.equal(refusedField(refused(500, { street: ['x'] }), ['street']), null);
  assert.equal(refusedField(new TypeError('Failed to fetch'), ['street']), null);
});
