// The owner's 2026-12-11 ruling (ADR 0037): every number the storefront shows uses 0-9.
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCount } from '../src/api/catalogApi.js';
import {
  formatAverage,
  formatDate,
  formatNumber,
  reviewCountLabel,
  starsLabel,
} from '../src/components/reviews/reviewCopy.js';
import { formatMessageStamp, formatShortStamp } from '../src/pages/contact/format.js';
import { AR_LOCALE } from '../src/utils/locale.js';
import { getVisualSearchPageCopy } from '../src/components/visualSearch/visualSearchPageCopy.js';
import { formatCurrency, formatPrice } from '../src/utils/currency.js';

// The owner's 2026-12-23 ruling (#179): one money rule for the whole store.
const PRICES = [formatCurrency, formatPrice];

test('a whole amount has no cents, any other amount has two, and thousands are grouped', () => {
  for (const format of PRICES) {
    assert.equal(format(65), '$65');
    assert.equal(format('65.00'), '$65');
    assert.equal(format(1310), '$1,310');
    assert.equal(format('1310.5'), '$1,310.50');
    assert.equal(format('1,250.00'), '$1,250');
    assert.equal(format('1,250.5'), '$1,250.50');
    assert.equal(format('185.50'), '$185.50');
    assert.equal(format(0), '$0');
    assert.equal(format('٨٥.٥'), '$85.50');
  }
});

test('the sign stands before the dollar sign', () => {
  for (const format of PRICES) {
    assert.equal(format(-10), '−$10');
    assert.equal(format('-1310.5'), '−$1,310.50');
    assert.equal(format('−2.5'), '−$2.50');
    assert.equal(format('+65'), '+$65');
    assert.equal(format('+0.5'), '+$0.50');
    assert.equal(format(-0.001), '$0');
  }
});

test('an amount with more than two decimals rounds half up to the cent', () => {
  for (const format of PRICES) {
    assert.equal(format(1.005), '$1.01');
    assert.equal(format('1,999.995'), '$2,000');
    assert.equal(format(999.999), '$1,000');
    assert.equal(format('12.344'), '$12.34');
  }
});

test('a missing amount shows nothing, and a missing cart or checkout total shows $0', () => {
  for (const nothing of [null, undefined, '', 'abc']) {
    assert.equal(formatCurrency(nothing), '');
    assert.equal(formatPrice(nothing), '$0');
  }
});

test('the visual search shows prices by the same rule in both languages', () => {
  for (const english of [false, true]) {
    const { price } = getVisualSearchPageCopy(english);
    assert.equal(price('185.50'), '$185.50');
    assert.equal(price('-10.00'), '−$10');
    assert.equal(price(1310), '$1,310');
  }
});

const EASTERN_DIGITS = /[٠-٩۰-۹]/;
// Noon UTC keeps the calendar day the same in every time zone from UTC-11 to UTC+11.
const APRIL_3 = '2026-04-03T12:00:00Z';

test('counts use 0-9 with "," grouping', () => {
  assert.equal(formatCount(2), '2');
  assert.equal(formatCount(1234567), '1,234,567');
});

test('review numbers and labels keep their Arabic wording with 0-9', () => {
  assert.equal(formatNumber(false, 1234), '1,234');
  assert.equal(formatAverage(false, 5), '5.0');
  assert.equal(formatAverage(false, 4.25), '4.3');
  assert.equal(reviewCountLabel(false, 7), '7 تقييمات');
  assert.equal(reviewCountLabel(false, 12), '12 تقييماً');
  assert.equal(starsLabel(false, 4.5), '4.5 من 5 نجوم');
  assert.equal(formatDate(false, APRIL_3), '3 أبريل 2026');
});

test('the shared Arabic locale keeps Arabic month names and prints 0-9', () => {
  const date = new Date(APRIL_3);
  assert.equal(date.toLocaleDateString(AR_LOCALE, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }), '3 أبريل 2026');
  assert.equal((1234.5).toLocaleString(AR_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), '1,234.50');
  assert.equal((8).toLocaleString(AR_LOCALE), '8');
  const values = [
    (9876543210).toLocaleString(AR_LOCALE),
    new Intl.DateTimeFormat(AR_LOCALE, { dateStyle: 'full', timeStyle: 'short' }).format(date),
    new Intl.RelativeTimeFormat(AR_LOCALE, { numeric: 'auto' }).format(-3, 'hour'),
  ];
  for (const value of values) assert.doesNotMatch(value, EASTERN_DIGITS, value);
});

test('a support message shows one 12-hour clock in both languages', () => {
  const now = new Date();
  const afternoon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 14, 5).toISOString();
  assert.equal(formatShortStamp(afternoon, true), '2:05 PM');
  assert.equal(formatShortStamp(afternoon, false), '2:05 م');
  assert.match(formatMessageStamp(afternoon, true), /, 2:05 PM$/);
  assert.match(formatMessageStamp(afternoon, false), /، 2:05 م$/);
});
