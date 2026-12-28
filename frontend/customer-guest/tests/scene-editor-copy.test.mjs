import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sceneDownloadName, sceneEditorCopy, describeSceneError } from '../src/pages/SceneEditor/sceneEditorCopy.js';

const ARABIC_INDIC = /[٠-٩۰-۹]/;

test('the download keeps the real image type of the generated scene', () => {
  assert.equal(sceneDownloadName(42, '/storage/scenes/customer-edits/a1.jpg', 'image/jpeg'), 'damascene-scene-42.jpg');
  assert.equal(sceneDownloadName(42, '/storage/scenes/customer-edits/a1.png', ''), 'damascene-scene-42.png');
  assert.equal(sceneDownloadName(7, 'http://127.0.0.1:8000/storage/scenes/customer-edits/b.webp?v=1', ''), 'damascene-scene-7.webp');
  // The blob type wins over a misleading URL.
  assert.equal(sceneDownloadName(7, '/storage/scenes/customer-edits/b.png', 'image/jpeg'), 'damascene-scene-7.jpg');
  assert.equal(sceneDownloadName(null, '/x/no-extension', ''), 'damascene-scene-output.jpg');
});

test('scene errors follow the language and never show server text in English', () => {
  const serverArabic = { status: 503, errorCode: 'scene.unavailable', message_text: 'خدمة توليد المشاهد غير متاحة حالياً.' };
  assert.match(describeSceneError(serverArabic, false), /غير متاحة/);
  assert.match(describeSceneError(serverArabic, true), /unavailable/);
  assert.match(describeSceneError({ status: 429, errorCode: 'rate_limited' }, true), /Too many/);
  assert.equal(describeSceneError({ status: 409, errorCode: 'scene.in_progress' }, false), 'هذا المشهد قيد الرسم الآن. انتظر حتى يكتمل.');
  assert.match(describeSceneError({ status: 409, errorCode: 'scene.in_progress' }, true), /being drawn/);
  assert.match(describeSceneError({ status: 422, errorCode: 'validation', message_text: 'حجم الصورة يتجاوز 10 ميغابايت.' }, true), /photo/);
});

test('every copy string uses 0-9 digits in both languages', () => {
  for (const english of [true, false]) {
    for (const [key, value] of Object.entries(sceneEditorCopy(english))) {
      const text = typeof value === 'function' ? value(5) : value;
      assert.doesNotMatch(String(text), ARABIC_INDIC, `${english ? 'en' : 'ar'}.${key}`);
    }
  }
});
