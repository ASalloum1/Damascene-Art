// #243: the Admin request tools throw Arabic copy (English on an English page), never the server's text.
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

const { ApiError, createTreasuryVarianceAdjustment, describeApiError, fetchCoupons, fetchProfile } = await import('../src/api/adminApi.js');
const { correctionConflict } = await import('../src/pages/admin/treasuryCorrectionsModel.js');
const images = await import('../src/api/productImagesApi.js');
const { fetchSceneThemes, SceneApiError } = await import('../src/api/sceneMarketingApi.js');
const { replyToReview } = await import('../src/api/reviewsApi.js');

function answer(status, body) {
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('adminApi throws its ApiError with the status copy and the server text on serverMessage', async () => {
  const body = { message: 'Unable to retrieve coupons right now.' };
  answer(503, body);
  await assert.rejects(fetchCoupons(), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.message, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
    assert.equal(error.status, 503);
    assert.deepEqual(error.body, body);
    assert.equal(error.serverMessage, body.message);
    return true;
  });

  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(fetchCoupons(), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 0);
    assert.equal(error.message, 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.');
    return true;
  });
});

test('a caller names its own copy, and describeApiError keeps the panel text', async () => {
  answer(409, { message: 'Profile changed.' });
  await assert.rejects(fetchProfile({ errorMessages: { byStatus: { 409: 'تغيّر الملف الشخصي.' } } }), { message: 'تغيّر الملف الشخصي.' });

  answer(403, { message: 'This action is unauthorized.' });
  const forbidden = await fetchCoupons().catch((error) => error);
  assert.equal(describeApiError(forbidden), 'هذا الحساب لا يملك صلاحية لوحة الإدارة');
  assert.equal(describeApiError(forbidden, undefined, 'en'), 'This account has no access to the admin panel.');
  assert.equal(describeApiError(new Error('boom'), undefined, 'en'), 'Something went wrong. Try again.');
});

test('a 409 from the correction routes is still told apart by the server text', async () => {
  answer(409, { message: 'Only the latest cash count can be adjusted.' });
  const error = await createTreasuryVarianceAdjustment({}).catch((failure) => failure);
  assert.equal(correctionConflict(error), 'notLatest');
  answer(409, { message: 'This treasury operation has already been reversed.' });
  assert.equal(correctionConflict(await createTreasuryVarianceAdjustment({}).catch((failure) => failure)), 'alreadyReversed');
});

test('the product images client throws the status copy on both its fetch and upload paths', async () => {
  answer(404, { message: 'Product image not found.' });
  await assert.rejects(images.setPrimary(5, 9), { status: 404, message: 'العنصر المطلوب غير موجود، ربما حُذف للتو.', serverMessage: 'Product image not found.' });

  class Xhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    send() {
      this.status = 503;
      this.responseText = JSON.stringify({ message: 'The product image could not be stored.' });
      queueMicrotask(() => this.onload());
    }
  }
  globalThis.XMLHttpRequest = Xhr;
  await assert.rejects(images.upload(5, [new File(['a'], 'a.png')], { onProgress() {} }), {
    status: 503,
    message: 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.',
    serverMessage: 'The product image could not be stored.',
  });

  globalThis.XMLHttpRequest = class extends Xhr { send() { queueMicrotask(() => this.onerror()); } };
  await assert.rejects(images.upload(5, [new File(['a'], 'a.png')], { onProgress() {} }), {
    status: 0,
    message: 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.',
  });
});

test('the scene and review clients keep their error shape with the status copy', async () => {
  answer(403, { message: 'Forbidden actor.', error_code: 'forbidden_actor' });
  await assert.rejects(fetchSceneThemes(), (error) => {
    assert.ok(error instanceof SceneApiError);
    assert.equal(error.errorCode, 'forbidden_actor');
    assert.equal(error.message, 'لا تملك صلاحية لهذا الإجراء.');
    assert.equal(error.serverMessage, 'Forbidden actor.');
    return true;
  });
  answer(500, { message: 'Mail transport failed.' });
  await assert.rejects(replyToReview('product', 3, { subject: 's', message: 'm' }), { status: 500, message: 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.' });
});
