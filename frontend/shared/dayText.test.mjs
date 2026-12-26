import assert from 'node:assert/strict';
import test from 'node:test';
import { moveDay, readDay, siteToday } from './ui/dayText.mjs';

test('a typed day is read with the day first, whatever stands between its parts', () => {
  for (const typed of ['26/12/2026', '26-12-2026', '26.12.2026', ' 26 12 2026 ', '٢٦/١٢/٢٠٢٦', '2026-12-26']) {
    assert.equal(readDay(typed), '2026-12-26', typed);
  }
  assert.equal(readDay('5/1/2027'), '2027-01-05');
});

test('half a day, a day that does not exist and the month written first give nothing', () => {
  for (const typed of ['', '26', '26/12', '26/12/20', '31/02/2026', '12/26/2026', '2026-13-01', '2026-02-30', 'اليوم']) {
    assert.equal(readDay(typed), null, typed);
  }
});

test('the next and the last day cross months and years', () => {
  assert.equal(moveDay('2026-12-31', 1), '2027-01-01');
  assert.equal(moveDay('2027-03-01', -1), '2027-02-28');
  assert.match(siteToday(), /^\d{4}-\d{2}-\d{2}$/);
});
