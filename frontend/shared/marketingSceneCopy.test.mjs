import assert from 'node:assert/strict';
import test from 'node:test';
import { isPublicationPending, marketingSceneCopy, productOptionMeta, sceneErrorMessage } from './marketingSceneCopy.mjs';

const ARABIC_INDIC = /[٠-٩۰-۹]/;
const apiError = (status, body = {}) => Object.assign(new Error(body.message ?? 'failed'), {
  name: 'SceneApiError', status, errorCode: body.error_code ?? null, errors: body.errors ?? null, body,
});

test('the product option shows the category name, whether the API sends an object or a string', () => {
  assert.equal(productOptionMeta({ id: 7, category: { id: 3, name: 'Mirrors' } }), 'Mirrors · #7');
  assert.equal(productOptionMeta({ id: 8, category: 'Boxes' }), 'Boxes · #8');
  assert.equal(productOptionMeta({ id: 9, category: null }), '#9');
  assert.equal(productOptionMeta({ id: 10, category: { id: 4 } }), '#10');
});

test('a 503 save answer flagged publication_pending is recognised, other failures are not', () => {
  assert.equal(isPublicationPending(apiError(503, { publication_pending: true, error_code: 'scene.publication_pending' })), true);
  assert.equal(isPublicationPending(apiError(503, { error_code: 'scene.unavailable' })), false);
  assert.equal(isPublicationPending(apiError(422, { errors: { images: ['full'] } })), false);
  assert.equal(isPublicationPending(null), false);
});

test('error copy follows the interface language and never shows the server English or Arabic-Indic digits', () => {
  const tooLarge = apiError(422, { error_code: 'scene.image_too_large', message: 'حجم الصورة يتجاوز 10 ميجابايت.' });
  assert.match(sceneErrorMessage(tooLarge, 'generate', true), /10 MB/);
  assert.match(sceneErrorMessage(tooLarge, 'generate', false), /10/);
  assert.equal(sceneErrorMessage(apiError(429, { error_code: 'rate_limited' }), 'generate', true), 'Please wait before generating another scene.');
  assert.match(sceneErrorMessage(apiError(503, { error_code: 'scene.unavailable' }), 'generate', false), /غير متاحة/);
  const full = apiError(422, { errors: { images: ['The product gallery already has 5 images.'] } });
  assert.doesNotMatch(sceneErrorMessage(full, 'save', false), /gallery already/);
  assert.match(sceneErrorMessage(full, 'save', true), /5/);
  for (const english of [true, false]) {
    for (const status of [401, 403, 404, 413, 422, 429, 500, 503]) {
      assert.doesNotMatch(sceneErrorMessage(apiError(status), 'generate', english), ARABIC_INDIC);
    }
  }
});

test('every copy string uses 0-9 digits in both languages', () => {
  for (const english of [true, false]) {
    const copy = marketingSceneCopy(english);
    for (const [key, value] of Object.entries(copy)) {
      const text = typeof value === 'function' ? value(12) : value;
      assert.doesNotMatch(String(text), ARABIC_INDIC, `${english ? 'en' : 'ar'}.${key}`);
    }
  }
});
