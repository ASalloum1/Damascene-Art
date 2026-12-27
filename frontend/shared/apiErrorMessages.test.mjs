import assert from 'node:assert/strict';
import test from 'node:test';
import { apiErrorMessage, createApiError, serverMessageOf } from './apiErrorMessages.mjs';

const ARABIC = /[؀-ۿ]/;

test('every status gets Arabic copy, never the server text', () => {
  for (const status of [0, 400, 401, 403, 404, 409, 413, 419, 422, 429, 500, 503]) {
    const body = { message: 'Coupon not found for your account.', errors: { code: ['Validation failed.'] } };
    const text = apiErrorMessage({ status, body });
    assert.match(text, ARABIC, `status ${status}`);
    assert.ok(!text.includes('Coupon not found'), `status ${status} leaked the server text`);
    assert.ok(!text.includes('Validation failed'), `status ${status} leaked a field message`);
  }
});

test('international refusals and returns direct both languages to the team', () => {
  const failure = { status: 422, body: { errors: { international_order: ['Contact the team.'] } } };
  assert.match(apiErrorMessage(failure, { lang: 'ar' }), /خارج سوريا.*الفريق/);
  assert.match(apiErrorMessage(failure, { lang: 'en' }), /outside Syria.*contact the team/);
});

test('an admin hears why the users page refuses their own account', () => {
  const failure = { status: 409, body: { code: 'own_account', message: 'You cannot disable your own account.' } };
  assert.match(apiErrorMessage(failure, { lang: 'ar' }), /حسابك.*الملف الشخصي/);
  assert.match(apiErrorMessage(failure, { lang: 'en' }), /your own account.*Profile/);
});

test('English copy when asked for English', () => {
  assert.equal(apiErrorMessage({ status: 404 }, { lang: 'en' }), 'The requested item was not found. It may have just been deleted.');
  assert.doesNotMatch(apiErrorMessage({ status: 500 }, { lang: 'en' }), ARABIC);
});

test('a caller message wins: code, then a 422 field, then the status, then the fallback', () => {
  const body = { code: 'coupon_expired', errors: { email: ['taken'], password: ['short'] } };
  const overrides = {
    byCode: { coupon_expired: 'انتهت صلاحية الكوبون.' },
    byField: { password: 'كلمة المرور قصيرة.', email: 'البريد مسجّل مسبقاً.' },
    byStatus: { 422: 'راجع الحقول.' },
    fallback: 'تعذّر الإرسال.',
  };
  assert.equal(apiErrorMessage({ status: 422, body }, overrides), 'انتهت صلاحية الكوبون.');
  // The first field the server listed that the caller knows.
  assert.equal(apiErrorMessage({ status: 422, body: { errors: body.errors } }, overrides), 'البريد مسجّل مسبقاً.');
  assert.equal(apiErrorMessage({ status: 422, body: { errors: { other: ['x'] } } }, overrides), 'راجع الحقول.');
  // A status the caller did not name keeps the generic copy; one without generic copy takes the fallback.
  assert.equal(apiErrorMessage({ status: 404, body }, { fallback: 'تعذّر الإرسال.' }), apiErrorMessage({ status: 404 }));
  assert.equal(apiErrorMessage({ status: 400 }, { fallback: 'تعذّر الإرسال.' }), 'تعذّر الإرسال.');
});

test('the server code may arrive as code or error_code', () => {
  const byCode = { rate_limited: 'انتظر قليلاً.' };
  assert.equal(apiErrorMessage({ status: 429, body: { error_code: 'rate_limited' } }, { byCode }), 'انتظر قليلاً.');
  assert.equal(apiErrorMessage({ status: 403, body: { code: 'rate_limited' } }, { byCode }), 'انتظر قليلاً.');
});

test('a field pattern matches indexed fields such as images.2', () => {
  const byField = { 'images.*': 'رُفضت إحدى الصور.' };
  assert.equal(apiErrorMessage({ status: 422, body: { errors: { 'images.2': ['bad'] } } }, { byField }), 'رُفضت إحدى الصور.');
  assert.notEqual(apiErrorMessage({ status: 422, body: { errors: { images: ['bad'] } } }, { byField }), 'رُفضت إحدى الصور.');
});

test('a * stands for one numeric segment anywhere in a field pattern', () => {
  const byField = { 'items.*.unit_ordinal': 'اختر وحدة صالحة.' };
  assert.equal(apiErrorMessage({ status: 422, body: { errors: { 'items.0.unit_ordinal': ['bad'] } } }, { byField }), 'اختر وحدة صالحة.');
  assert.equal(apiErrorMessage({ status: 422, body: { errors: { 'items.12.unit_ordinal': ['bad'] } } }, { byField }), 'اختر وحدة صالحة.');
  for (const field of ['items.unit_ordinal', 'items.x.unit_ordinal', 'items.0.unit_ordinal.extra', 'items.0.reason']) {
    assert.notEqual(apiErrorMessage({ status: 422, body: { errors: { [field]: ['bad'] } } }, { byField }), 'اختر وحدة صالحة.', field);
  }
});

test('byStatus 5xx names every server error at once; an exact status still wins', () => {
  const byStatus = { '5xx': 'تعذّر الإرسال، أعد المحاولة بعد قليل.', 503: 'الخدمة متوقفة مؤقتاً.' };
  for (const status of [500, 502, 504]) assert.equal(apiErrorMessage({ status }, { byStatus }), byStatus['5xx'], `status ${status}`);
  assert.equal(apiErrorMessage({ status: 503 }, { byStatus }), 'الخدمة متوقفة مؤقتاً.');
  assert.equal(apiErrorMessage({ status: 404 }, { byStatus }), apiErrorMessage({ status: 404 }));
});

test('a 5xx without a caller message gets the server-error copy', () => {
  assert.equal(apiErrorMessage({ status: 502 }), apiErrorMessage({ status: 500 }));
  assert.notEqual(apiErrorMessage({ status: 500 }), apiErrorMessage({ status: 400 }));
});

test('the language defaults to the page language', () => {
  const previous = globalThis.document;
  globalThis.document = { documentElement: { lang: 'en' } };
  try {
    assert.doesNotMatch(apiErrorMessage({ status: 404 }), ARABIC);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
  assert.match(apiErrorMessage({ status: 404 }), ARABIC);
});

test('createApiError keeps the server text for logs only', () => {
  const body = { message: 'Validation failed.', errors: { email: ['The email has already been taken.'] } };
  const error = createApiError(422, body, { byField: { email: 'هذا البريد مسجّل مسبقاً.' } });
  assert.ok(error instanceof Error);
  assert.equal(error.message, 'هذا البريد مسجّل مسبقاً.');
  assert.equal(error.status, 422);
  assert.equal(error.body, body);
  assert.equal(error.payload, body);
  assert.equal(error.serverMessage, 'Validation failed.');
  assert.equal(serverMessageOf(error), 'Validation failed.');
  assert.equal(serverMessageOf({ body: { message: 'Gone.' } }), 'Gone.');
  assert.equal(serverMessageOf(null), '');
});
