// The owner's 2026-12-11 ruling (ADR 0037): the shared review moderation board shows 0-9 in Arabic too.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatDateTime,
  localDigits,
  moderationCopy,
  spanText,
  timeAgo,
} from '../shared/reviewModeration/reviewModerationModel.js';

const EASTERN_DIGITS = /[٠-٩۰-۹]/;
const HOUR = 3_600_000;
const NOW = Date.parse('2026-04-03T12:00:00Z');

test('Arabic durations and relative times keep their wording with 0-9', () => {
  assert.equal(spanText(5 * HOUR, false), '5 ساعات');
  assert.equal(spanText(12 * HOUR, false), '12 ساعة');
  assert.equal(spanText(4 * 24 * HOUR, false), '4 أيام');
  assert.equal(spanText(14 * 24 * HOUR, false), '14 يوماً');
  assert.equal(timeAgo(new Date(NOW - 3 * HOUR).toISOString(), false, NOW), 'قبل 3 ساعات');
  assert.equal(timeAgo(new Date(NOW - 5 * 24 * HOUR).toISOString(), false, NOW), 'قبل 5 أيام');
});

test('Arabic counts, ratings and dates print 0-9', () => {
  assert.equal(localDigits(12, false), '12');
  assert.equal(localDigits('4.5', false), '4.5');
  assert.equal(moderationCopy(false).rating(4), 'تقييم 4 من 5');
  const stamp = formatDateTime('2026-04-03T12:00:00Z', false);
  assert.match(stamp, /نيسان/);
  assert.doesNotMatch(stamp, EASTERN_DIGITS, stamp);
});
