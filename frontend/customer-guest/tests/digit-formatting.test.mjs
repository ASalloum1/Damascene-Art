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
import { AR_LOCALE } from '../src/utils/locale.js';
import { getVisualSearchPageCopy } from '../src/components/visualSearch/visualSearchPageCopy.js';
import { formatCurrency, formatMoney, formatPrice } from '../src/utils/currency.js';

test('checkout keeps ungrouped cents and signed amounts carry their sign through rounding', () => {
  assert.equal(formatPrice(1234.5), '$1234.50');
  assert.equal(formatPrice(-10), '−$10.00');
  assert.equal(formatPrice('+65'), '+$65.00');
  assert.equal(formatMoney('+65', 'ar'), '+$65.00');
});

test('account prices keep grouped cents and the discount sign outside the dollar amount', () => {
  for (const lang of ['ar', 'en']) {
    assert.equal(formatMoney(1234.5, lang), '$1,234.50');
    assert.equal(formatMoney(-10, lang), '−$10.00');
    assert.equal(formatMoney(0, lang), '$0.00');
    assert.equal(formatMoney(null, lang), '');
  }
});

test('storefront prices keep their digits and attach the dollar sign after any sign in both languages', () => {
  for (const english of [false, true]) {
    const { price } = getVisualSearchPageCopy(english);
    assert.equal(price('185.50'), '$185.50');
    assert.equal(price('-10.00'), '−$10.00');
    assert.equal(price('+65'), '+$65');
    assert.equal(price(0), '$0');
  }
});

test('a fractional storefront price shows two decimals, and a whole one stays as the view gives it', () => {
  assert.equal(formatCurrency(85.5), '$85.50');
  assert.equal(formatCurrency('85.5'), '$85.50');
  assert.equal(formatCurrency('1,250.5'), '$1,250.50');
  assert.equal(formatCurrency('-2.5'), '−$2.50');
  assert.equal(formatCurrency('+0.5'), '+$0.50');
  assert.equal(formatCurrency(95), '$95');
  assert.equal(formatCurrency('1,250.00'), '$1,250.00');
  assert.equal(formatCurrency('185.50'), '$185.50');
  assert.equal(formatCurrency('٨٥٫٥'.replace('٫', '.')), '$85.50');
});

test('a price with more than two decimals rounds half up to the cent', () => {
  assert.equal(formatCurrency(1.005), '$1.01');
  assert.equal(formatCurrency('1,999.995'), '$2,000.00');
  assert.equal(formatCurrency(999.999), '$1000.00');
  assert.equal(formatCurrency('12.344'), '$12.34');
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
