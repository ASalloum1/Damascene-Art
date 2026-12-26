import assert from 'node:assert/strict';
import test from 'node:test';
import { countWords } from './countWords.mjs';
import { marketingSceneRedesignCopy } from './marketingScene/marketingSceneModel.mjs';
import { qtyText } from './productRequestLabels.js';

const COUNTS = [0, 1, 2, 3, 10, 11, 99, 100, 101, 102, 103, 110, 111];
const arabic = (kind, options) => COUNTS.map((n) => countWords(kind, n, 'ar', options));

test('Arabic counts use singular, dual, plural and accusative forms, and start again at each hundred', () => {
  assert.deepEqual(arabic('product'), [
    '0 منتج', 'منتج واحد', 'منتجان', '3 منتجات', '10 منتجات', '11 منتجاً', '99 منتجاً',
    '100 منتج', '101 منتج', '102 منتج', '103 منتجات', '110 منتجات', '111 منتجاً',
  ]);
  assert.deepEqual(arabic('piece'), [
    '0 قطعة', 'قطعة واحدة', 'قطعتان', '3 قطع', '10 قطع', '11 قطعة', '99 قطعة',
    '100 قطعة', '101 قطعة', '102 قطعة', '103 قطع', '110 قطع', '111 قطعة',
  ]);
  assert.deepEqual([1, 2, 3, 10, 11].map((n) => countWords('item', n)), ['بند واحد', 'بندان', '3 بنود', '10 بنود', '11 بنداً']);
  assert.deepEqual([1, 2, 3, 28].map((n) => countWords('task', n)), ['عمل واحد', 'عملان', '3 أعمال', '28 عملاً']);
  assert.deepEqual([1, 2, 4, 11].map((n) => countWords('matter', n)), ['أمر واحد', 'أمران', '4 أمور', '11 أمراً']);
  assert.deepEqual([1, 2, 7, 23].map((n) => countWords('hour', n)), ['ساعة واحدة', 'ساعتان', '7 ساعات', '23 ساعة']);
});

test('an adjective agrees with its noun in every form', () => {
  assert.deepEqual([0, 1, 2, 3, 11, 100].map((n) => countWords('openItem', n)),
    ['0 بند مفتوح', 'بند واحد مفتوح', 'بندان مفتوحان', '3 بنود مفتوحة', '11 بنداً مفتوحاً', '100 بند مفتوح']);
  assert.deepEqual([1, 2, 3, 11].map((n) => countWords('unreadMessage', n)),
    ['رسالة واحدة لم تُقرأ', 'رسالتان لم تُقرآ', '3 رسائل لم تُقرأ', '11 رسالة لم تُقرأ']);
  assert.deepEqual([0, 1, 2, 3, 11, 100].map((n) => countWords('reviewToDecide', n)),
    ['0 تقييم ينتظر قراراً', 'تقييم واحد ينتظر قراراً', 'تقييمان ينتظران قراراً', '3 تقييمات تنتظر قراراً', '11 تقييماً ينتظر قراراً', '100 تقييم ينتظر قراراً']);
  assert.deepEqual([1, 2].map((n) => countWords('reviewToDecide', n, 'en')), ['1 review needs a decision', '2 reviews need a decision']);
  for (const [kind, two, few] of [['selectedPiece', 'مختارتان', 'مختارة'], ['rejectedPiece', 'مرفوضتان', 'مرفوضة'], ['promisedPiece', 'موعودتان', 'موعودة']]) {
    assert.deepEqual([1, 2, 3, 11].map((n) => countWords(kind, n)), [`قطعة واحدة ${few}`, `قطعتان ${two}`, `3 قطع ${few}`, `11 قطعة ${few}`]);
  }
});

test('after a preposition or a verbal noun the dual takes its other ending', () => {
  const after = { afterPreposition: true };
  assert.equal(`منذ ${countWords('minute', 2, 'ar', after)}`, 'منذ دقيقتين');
  assert.equal(`تأكيد إرسال ${countWords('piece', 2, 'ar', after)}`, 'تأكيد إرسال قطعتين');
  assert.equal(countWords('openItem', 2, 'ar', after), 'بندين مفتوحين');
  assert.deepEqual([1, 3, 11].map((n) => countWords('second', n, 'ar', after)), ['ثانية واحدة', '3 ثوانٍ', '11 ثانية']);
  assert.equal(countWords('piece', 2, 'en', after), '2 pieces');
});

test('English counts agree in number', () => {
  assert.deepEqual(COUNTS.map((n) => countWords('piece', n, 'en')), [
    '0 pieces', '1 piece', '2 pieces', '3 pieces', '10 pieces', '11 pieces', '99 pieces',
    '100 pieces', '101 pieces', '102 pieces', '103 pieces', '110 pieces', '111 pieces',
  ]);
  assert.equal(countWords('request', 1, 'en'), '1 request');
  assert.equal(countWords('product', 2, 'en'), '2 products');
  assert.equal(countWords('branch', 2, 'en'), '2 branches');
});

test('large counts use the staff number format', () => {
  assert.equal(countWords('piece', 1234), '1,234 قطعة');
  assert.equal(countWords('piece', 1234, 'en'), '1,234 pieces');
});

test('request quantities are counted pieces, never "pcs"', () => {
  assert.deepEqual([null, 1, 2, 3, 11].map((n) => qtyText(n, false)), ['0 قطعة', 'قطعة واحدة', 'قطعتان', '3 قطع', '11 قطعة']);
  assert.equal(qtyText(2, false, { afterPreposition: true }), 'قطعتين');
  assert.deepEqual([1, 4].map((n) => qtyText(n, true)), ['1 piece', '4 pieces']);
});

test('the marketing scene counts photos and seconds in words that agree', () => {
  const ar = marketingSceneRedesignCopy(false);
  const en = marketingSceneRedesignCopy(true);
  assert.deepEqual([1, 2, 3, 11].map(ar.catalogPhotosCount), ['صورة واحدة', 'صورتان', '3 صور', '11 صورة']);
  assert.deepEqual([1, 2].map(en.catalogPhotosCount), ['1 photo', '2 photos']);
  assert.deepEqual([1, 2, 5, 30].map((s) => ar.waitError(s)), [
    'انتظر ثانية واحدة قبل المحاولة من جديد.', 'انتظر ثانيتين قبل المحاولة من جديد.',
    'انتظر 5 ثوانٍ قبل المحاولة من جديد.', 'انتظر 30 ثانية قبل المحاولة من جديد.',
  ]);
  assert.deepEqual([1, 30].map((s) => en.waitError(s)), ['Wait 1 second before trying again.', 'Wait 30 seconds before trying again.']);
});
