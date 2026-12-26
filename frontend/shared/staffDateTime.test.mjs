import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dateTimeText, dayHeadingText, fullDateText, listDayText, shortDayText, shortDayTimeText, siteParts, timeText,
  weekdayText,
} from './staffDateTime.mjs';

// The store's day in Damascus (UTC+3): five past midnight is still the day before in UTC.
const FIVE_PAST_MIDNIGHT = '2026-12-21T21:05:00Z';
const NOON = '2026-12-22T09:00:00Z';
const LAST_MINUTE = '2026-12-22T20:59:00Z';

test('the clock has 12 hours, with ص/م in Arabic and AM/PM in English', () => {
  assert.deepEqual([FIVE_PAST_MIDNIGHT, NOON, LAST_MINUTE].map((at) => timeText(at, false)), ['12:05 ص', '12:00 م', '11:59 م']);
  assert.deepEqual([FIVE_PAST_MIDNIGHT, NOON, LAST_MINUTE].map((at) => timeText(at, true)), ['12:05 AM', '12:00 PM', '11:59 PM']);
});

test('a bare clock time from the server reads the same way', () => {
  assert.deepEqual(['00:05', '09:07', '12:00', '23:59'].map((at) => timeText(at, false)), ['12:05 ص', '09:07 ص', '12:00 م', '11:59 م']);
  assert.equal(timeText('23:59', true), '11:59 PM');
});

test('dates put the day before the month in both languages, in the store time zone', () => {
  assert.equal(fullDateText(FIVE_PAST_MIDNIGHT), '22/12/2026');
  assert.equal(fullDateText(LAST_MINUTE), '22/12/2026');
  assert.equal(dateTimeText(FIVE_PAST_MIDNIGHT, false), '22/12/2026 · 12:05 ص');
  assert.equal(dateTimeText(LAST_MINUTE, true), '22/12/2026 · 11:59 PM');
  assert.equal(shortDayText(FIVE_PAST_MIDNIGHT, false), '22 كانون الأول');
  assert.equal(shortDayText(FIVE_PAST_MIDNIGHT, true), '22 Dec');
  assert.equal(shortDayTimeText(NOON, false), '22 كانون الأول · 12:00 م');
  assert.equal(shortDayTimeText(NOON, true), '22 Dec · 12:00 PM');
  assert.equal(dayHeadingText(NOON, false), 'الثلاثاء، 22 كانون الأول');
  assert.equal(dayHeadingText(NOON, true), 'Tue 22 Dec');
});

test('a day in a long list names its year only when that is not this one', () => {
  const thisYear = siteParts(new Date()).year;
  assert.equal(listDayText(`${thisYear}-06-05`, true), '5 Jun');
  assert.equal(listDayText('2020-06-05', true), '5 Jun 2020');
  assert.equal(listDayText('2020-06-05', false), '5 حزيران 2020');
  assert.equal(listDayText('2020-12-31T22:30:00Z', true), '1 Jan 2021');
});

test('a time zone sent by the server wins over the default', () => {
  assert.equal(dateTimeText(FIVE_PAST_MIDNIGHT, true, 'UTC'), '21/12/2026 · 09:05 PM');
  assert.equal(shortDayText(FIVE_PAST_MIDNIGHT, true, 'UTC'), '21 Dec');
});

test('a calendar day stays that day in every time zone', () => {
  for (const zone of [undefined, 'America/New_York', 'Pacific/Auckland']) {
    assert.equal(fullDateText('2026-12-22', zone), '22/12/2026');
    assert.equal(shortDayText('2026-12-22', true, zone), '22 Dec');
    assert.equal(dayHeadingText('2026-12-22', true, zone), 'Tue 22 Dec');
    assert.deepEqual([false, true].map((english) => weekdayText('2026-12-22', english, zone)), ['الثلاثاء', 'Tuesday']);
  }
});

test('a missing or broken value shows a dash', () => {
  for (const value of [null, undefined, '', 'not a date']) {
    assert.equal(siteParts(value), null);
    for (const shape of [timeText, fullDateText, dateTimeText, shortDayText, shortDayTimeText, listDayText, dayHeadingText]) assert.equal(shape(value, true), '—');
  }
});

test('parts for sorting, grouping and inputs keep the 24-hour clock', () => {
  assert.deepEqual(siteParts(FIVE_PAST_MIDNIGHT), { year: '2026', month: '12', day: '22', hour: '00', minute: '05' });
  assert.equal(siteParts(LAST_MINUTE).hour, '23');
});
