import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';

after(close);
const { counted, CUPS } = await load('lib/count.ts');
const { ADDRESSES_COPY } = await load('account/words/addresses.ts');
const { WISHLIST_COPY } = await load('account/words/wishlist.ts');
const { PHOTO } = await load('find/words/photo.ts');
const { SEARCH } = await load('find/words/search.ts');
const { starsText } = await load('account/reviewFacts.ts');
const cups = (n) => counted(n, 'ar', CUPS, ['cup', 'cups']);

test('an Arabic noun follows its number, and the rule starts again at each hundred', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 99].map(cups), ['فنجان واحد', 'فنجانان', '3 فناجين', '10 فناجين', '11 فنجاناً', '99 فنجاناً']);
  assert.deepEqual([100, 101, 102, 103, 111, 200, 1200].map(cups), ['100 فنجان', '101 فنجان', '102 فنجان', '103 فناجين', '111 فنجاناً', '200 فنجان', '1,200 فنجان']);
  assert.equal(counted(1, 'en', CUPS, ['cup', 'cups']), '1 cup');
});

// The other nouns come from countWords.mjs, whose rule has a test of its own (#179). These counts once said «11 عناوين» and
// «100 منتجاً»: each text has to count its own noun by that rule.
test('the texts that count something name the right thing', () => {
  const numbers = [1, 2, 3, 11, 100, 103];
  for (const [text, ar, en] of [
    [(n, lang) => ADDRESSES_COPY[lang].count(n), ['عنوان واحد', 'عنوانان', '3 عناوين', '11 عنواناً', '100 عنوان', '103 عناوين'], ['1 address', '2 addresses']],
    [(n, lang) => WISHLIST_COPY[lang].count(n), ['منتج واحد محفوظ', 'منتجان محفوظان', '3 منتجات محفوظة', '11 منتجاً محفوظاً', '100 منتج محفوظ', '103 منتجات محفوظة'], ['1 saved product', '2 saved products']],
    [(n, lang) => PHOTO[lang].count(n), ['منتج واحد مشابه', 'منتجان مشابهان', '3 منتجات مشابهة', '11 منتجاً مشابهاً', '100 منتج مشابه', '103 منتجات مشابهة'], ['1 similar product', '2 similar products']],
    [(n, lang) => SEARCH[lang].results(n, 'صدف').split(lang === 'ar' ? ' للبحث' : ' for')[0], ['نتيجة واحدة', 'نتيجتان', '3 نتائج', '11 نتيجة', '100 نتيجة', '103 نتائج'], ['1 result', '2 results']],
  ]) {
    assert.deepEqual(numbers.map((n) => text(n, 'ar')), ar);
    assert.deepEqual([1, 2].map((n) => text(n, 'en')), en);
  }
  assert.deepEqual([1, 2, 5].map((stars) => starsText(stars, 'ar').split('،')[0]), ['نجمة واحدة', 'نجمتان', '5 نجوم']);
});
