// #243: the store-manager request tools throw Arabic copy (English on an English page), never the server's text.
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

const { ApiError, apiFetch } = await import('../src/api/_client.js');
const images = await import('../src/api/productImagesApi.js');
const { fetchSceneThemes, SceneApiError } = await import('../src/api/sceneMarketingApi.js');

function answer(status, body) {
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('apiFetch throws its ApiError with the status copy and the server text on serverMessage', async () => {
  const body = { message: 'The treasury balance changed.' };
  answer(409, body);
  await assert.rejects(apiFetch('/api/store-manager/treasury/counts', { method: 'POST', body: {} }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.message, 'تغيّرت البيانات منذ فتح الصفحة، حدّثها ثم أعد المحاولة.');
    assert.equal(error.status, 409);
    assert.deepEqual(error.body, body);
    assert.equal(error.serverMessage, body.message);
    return true;
  });

  document.documentElement.lang = 'en';
  try {
    answer(500, { message: 'Server Error' });
    await assert.rejects(apiFetch('/api/store-manager/dashboard'), { message: 'Something went wrong on the server. Try again shortly.' });
  } finally {
    document.documentElement.lang = 'ar';
  }
});

test('a caller names its own copy, a lost connection is status 0, and an abort stays an abort', async () => {
  answer(422, { message: 'The category field is required.', errors: { category: ['The category field is required.'] } });
  await assert.rejects(
    apiFetch('/api/store-manager/expenses', { method: 'POST', body: {}, errorMessages: { byField: { category: 'اختر تصنيف المصروف.' } } }),
    { message: 'اختر تصنيف المصروف.' },
  );

  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(apiFetch('/api/store-manager/dashboard'), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 0);
    assert.equal(error.message, 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.');
    return true;
  });

  const controller = new AbortController();
  globalThis.fetch = async (_url, init) => {
    controller.abort();
    init.signal.throwIfAborted();
  };
  await assert.rejects(apiFetch('/api/store-manager/dashboard', { signal: controller.signal }), { name: 'AbortError' });
});

test('the product images client throws the status copy on both its fetch and upload paths', async () => {
  answer(422, { message: 'Reorder must include every product image exactly once.', errors: { order: ['Reorder must include every product image exactly once.'] } });
  await assert.rejects(images.reorder(5, [1, 2]), {
    status: 422,
    message: 'بعض الحقول غير صالحة، راجعها ثم أعد المحاولة.',
    serverMessage: 'Reorder must include every product image exactly once.',
  });

  class Xhr {
    upload = {};
    open() {}
    setRequestHeader() {}
    getResponseHeader() { return 'application/json'; }
    send() {
      this.status = 413;
      this.responseText = JSON.stringify({ message: 'Payload Too Large' });
      queueMicrotask(() => this.onload());
    }
  }
  globalThis.XMLHttpRequest = Xhr;
  await assert.rejects(images.upload(5, [new File(['a'], 'a.png')], { onProgress() {} }), {
    status: 413,
    message: 'الملف أكبر من الحجم المسموح.',
    serverMessage: 'Payload Too Large',
  });

  globalThis.XMLHttpRequest = class extends Xhr { send() { queueMicrotask(() => this.onerror()); } };
  await assert.rejects(images.upload(5, [new File(['a'], 'a.png')], { onProgress() {} }), {
    status: 0,
    message: 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.',
  });
});

test('the scene client keeps its error shape with the status copy', async () => {
  answer(429, { message: 'Too Many Attempts.', error_code: 'rate_limited' });
  await assert.rejects(fetchSceneThemes(), (error) => {
    assert.ok(error instanceof SceneApiError);
    assert.equal(error.errorCode, 'rate_limited');
    assert.equal(error.message, 'محاولات كثيرة متتالية، انتظر قليلاً ثم أعد المحاولة.');
    return true;
  });
});
