// Message, review, special request and order times follow the store's clock, not the browser's, and
// read day first with a 12-hour clock in both languages (ADR 0037).
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDateTime, moderationCopy } from './reviewModeration/reviewModerationModel.js';
import { formatDate } from './specialRequests/requestsModel.js';
import { toIsoDay } from './staff-orders/labels.js';
import { formatSupportTime } from './supportInbox/supportInboxText.js';

// A browser far from the store: 21:30 UTC is still the 22nd here and already the 23rd in Damascus.
process.env.TZ = 'America/New_York';
const LATE_EVENING = '2026-12-22T21:30:00Z';
const THIS_YEAR = `${new Date().getFullYear()}-06-05T20:20:00Z`;

test('a support conversation shows its time in the store', () => {
  assert.equal(formatSupportTime(LATE_EVENING, true), '23 Dec · 12:30 AM');
  assert.equal(formatSupportTime(LATE_EVENING, false), '23 كانون الأول · 12:30 ص');
  assert.equal(formatSupportTime(null, true), '');
});

test('a review shows its time in the store', () => {
  assert.equal(formatDateTime(LATE_EVENING, true), '23 Dec · 12:30 AM');
  assert.equal(formatDateTime(LATE_EVENING, false), '23 كانون الأول · 12:30 ص');
  assert.equal(formatDateTime(null, false), '');
});

test('a special request shows its time after the day', () => {
  assert.equal(formatDate(THIS_YEAR, true, true), '5 Jun · 11:20 PM');
  assert.equal(formatDate(THIS_YEAR, false, true), '5 حزيران · 11:20 م');
  assert.equal(formatDate('2020-06-05', true), '5 Jun 2020');
});

test('the order day filter uses the store\'s day', () => {
  assert.equal(toIsoDay(LATE_EVENING), '2026-12-23');
  assert.equal(toIsoDay('2026-12-22'), '2026-12-22');
  assert.equal(toIsoDay(''), '');
});

test('the hint on an automatic publication reads right for any number of days', () => {
  assert.equal(moderationCopy(false).autoPublishedHint(4), 'لم يُتخذ قرار خلال 4 أيام فنُشر تلقائياً');
  assert.equal(moderationCopy(false).autoPublishedHint(2), 'لم يُتخذ قرار خلال يومين فنُشر تلقائياً');
  assert.equal(moderationCopy(false).autoPublishedHint(14), 'لم يُتخذ قرار خلال 14 يوماً فنُشر تلقائياً');
  assert.equal(moderationCopy(true).autoPublishedHint(1), 'No decision within 1 day, so it was published automatically');
});
