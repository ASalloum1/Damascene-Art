import assert from 'node:assert/strict';
import test from 'node:test';
import { isPublicationPending, marketingSceneCopy, sceneErrorMessage } from './marketingSceneCopy.mjs';

const ARABIC_INDIC = /[٠-٩۰-۹]/;
const apiError = (status, body = {}) => Object.assign(new Error(body.message ?? 'failed'), {
  name: 'SceneApiError', status, errorCode: body.error_code ?? null, errors: body.errors ?? null, body,
});

test('a 503 save answer flagged publication_pending is recognised, other failures are not', () => {
  assert.equal(isPublicationPending(apiError(503, { publication_pending: true, error_code: 'scene.publication_pending' })), true);
  assert.equal(isPublicationPending(apiError(503, { error_code: 'scene.unavailable' })), false);
  assert.equal(isPublicationPending(apiError(422, { errors: { images: ['full'] } })), false);
  assert.equal(isPublicationPending(null), false);
});

test('a generation outage has one plain sentence in either language', () => {
  const down = apiError(503, { error_code: 'scene.down' });
  assert.equal(sceneErrorMessage(down, 'generate', true), 'The service is unavailable right now. Please try again later.');
  assert.equal(sceneErrorMessage(down, 'generate', false), 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.');
  // The branch request page uses the generic staff client.
  assert.equal(sceneErrorMessage({ status: 503, body: down.body }, 'generate', false), 'الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.');
});

test('error copy follows the interface language and never shows the server English or Arabic-Indic digits', () => {
  const tooLarge = apiError(422, { error_code: 'scene.image_too_large', message: 'حجم الصورة يتجاوز 10 ميجابايت.' });
  assert.match(sceneErrorMessage(tooLarge, 'generate', true), /10 MB/);
  assert.match(sceneErrorMessage(tooLarge, 'generate', false), /10/);
  assert.equal(sceneErrorMessage(apiError(429, { error_code: 'rate_limited' }), 'generate', true), 'Several scenes were generated within a minute. Wait a minute, then try again.');
  // The same scene pressed in a second tab (#404).
  assert.equal(sceneErrorMessage(apiError(409, { error_code: 'scene.in_progress' }), 'generate', false), 'هذا المشهد قيد الرسم الآن. انتظر حتى يكتمل.');
  assert.doesNotMatch(sceneErrorMessage(apiError(429), 'save', true), /scenes were generated/, 'a save that comes too fast is not about scenes');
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
