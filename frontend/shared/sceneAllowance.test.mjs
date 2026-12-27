import assert from 'node:assert/strict';
import test from 'node:test';
import { costLines, isSpent, spentText } from './marketingScene/sceneAllowance.mjs';

const RESETS = '2026-12-28T13:26:00.000000Z';
const none = { daily_limit: 60, remaining: 0, resets_at: RESETS };

test('the cost is said with and without the numbers, in both languages', () => {
  assert.deepEqual(costLines({ daily_limit: 60, remaining: 57, resets_at: RESETS }, false), ['كل توليد يكلّف المتجر، حتى إن لم تُستخدم النتيجة.', 'بقي لك 57 من 60 خلال 24 ساعة.']);
  assert.equal(costLines({ daily_limit: 60, remaining: 57, resets_at: RESETS }, true)[1], 'You have 57 of 60 left for 24 hours.');
  // The numbers could not be read: a guess would be worse than none.
  assert.equal(costLines(null, false).length, 1);
  assert.equal(costLines({}, true).length, 1);
});

test('the button is off only while the server would refuse', () => {
  assert.equal(isSpent(none, Date.parse(RESETS) - 1), true);
  assert.equal(isSpent(none, Date.parse(RESETS)), false);
  assert.equal(isSpent({ ...none, remaining: 1 }, 0), false);
  assert.equal(isSpent(null), false);
});

test('a used-up day says when it comes back, by the clock of the store', () => {
  assert.equal(spentText(none, false), 'استعملت حدّك لـ 24 ساعة: 60 مشهداً. يمكنك التوليد من جديد ابتداءً من 28/12/2026 · 04:26 م.');
  assert.equal(spentText({ ...none, daily_limit: 1, resets_at: null }, true), 'You have used your 1 scene for 24 hours.');
});
