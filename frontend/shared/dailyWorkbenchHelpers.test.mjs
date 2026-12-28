import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeCashCountStatus,
  formatBusinessDate,
  formatMoney,
  formatNum,
  formatSignedMoney,
  resolveEffectiveTheme,
  sortMovementsChronologically,
  toCents,
} from './dailyWorkbenchHelpers.mjs';

test('formats Western 0-9 numerals in both Arabic and English without Arabic-Indic digits', () => {
  assert.equal(formatMoney('1420.00', 'ar'), '$1,420');
  assert.equal(formatMoney('1420.50', 'en'), '$1,420.50');
  assert.equal(formatMoney('1420.5', 'ar'), '$1,420.50');
  assert.equal(formatMoney('-0.10', 'en'), '−$0.10');
  assert.equal(formatMoney('1420.05', 'ar'), '$1,420.05');
  assert.equal(formatSignedMoney('-10.00', 'ar'), '−$10');
  assert.equal(formatSignedMoney('25', 'en'), '+$25');
  assert.equal(formatNum(1050), '1,050');
  assert.equal(formatBusinessDate('2026-11-26'), '26/11/2026');
  assert.equal(toCents('225.25'), 22525);
  assert.equal(toCents('-10.05'), -1005);
});

test('sorts cash movements oldest-to-newest with deterministic id tie-breaker', () => {
  const sorted = sortMovementsChronologically([
    { id: 12, posted_at: '2026-11-26T12:00:00+03:00' },
    { id: 5, posted_at: '2026-11-26T10:00:00+03:00' },
    { id: 4, posted_at: '2026-11-26T10:00:00+03:00' },
  ]);
  assert.deepEqual(sorted.map((item) => item.id), [4, 5, 12]);
});

test('describes dynamic cash count states cleanly (none, matched, mismatch, stale)', () => {
  const none = describeCashCountStatus({ cash_count_status: { state: 'none' }, latest_count: null }, 'en');
  assert.equal(none.state, 'none');
  assert.equal(none.hasAlert, false);

  const moved = {
    treasury: { calculated_balance: '285.00' },
    latest_count: { actual_amount: '300.00', counted_at: '2026-11-26T13:10:00+03:00' },
    cash_count_status: { state: 'stale', current_diff: '15.00', variance_at_count: '0.00', change_since_count: '-15.00', has_alert: false },
  };
  const stale = describeCashCountStatus(moved, 'ar');
  assert.equal(stale.state, 'stale');
  assert.equal(stale.tone, 'calm', 'nothing is wrong, so it is not a warning');
  assert.equal(stale.pill, 'مطابق وقت العدّ · بعده −$15', 'money that went out is a minus');
  assert.equal(describeCashCountStatus(moved, 'en').pill, 'Matched when counted · −$15 since');

  const short = describeCashCountStatus({
    treasury: { calculated_balance: '330.00' },
    latest_count: { actual_amount: '300.00', counted_at: '2026-11-26T13:10:00+03:00' },
    cash_count_status: { state: 'stale', current_diff: '-30.00', variance_at_count: '-10.00', change_since_count: '20.00', has_alert: true },
  }, 'ar');
  assert.deepEqual([short.pill, short.tone, short.hasAlert], ['فرق −$10', 'danger', true], 'a later sale does not cover what was missing');
  assert.equal(short.detail, 'عُدّ $300 الساعة 01:10 م بفرق −$10 · الرصيد الآن $330 (+$20)');
});

test('the time of a cash count is the store clock, with ص/م or AM/PM', () => {
  const site = (state) => ({
    treasury: { calculated_balance: '300.00' },
    latest_count: { actual_amount: '300.00', counted_at: '2026-11-26T20:10:00Z' },
    cash_count_status: { state, current_diff: '0.00', variance_at_count: '0.00', change_since_count: '0.00', has_alert: false },
  });
  assert.equal(describeCashCountStatus(site('matched'), 'ar').detail, '$300 (مطابق · 11:10 م)');
  assert.equal(describeCashCountStatus(site('matched'), 'en').detail, '$300 (Matched at 11:10 PM)');
  assert.match(describeCashCountStatus(site('stale'), 'ar').detail, /^عُدّ \$300 الساعة 11:10 م · /);
  assert.match(describeCashCountStatus(site('stale'), 'en').detail, /^Counted \$300 at 11:10 PM · /);
});

test('a zero amount never carries a minus sign', () => {
  assert.equal(formatMoney(-0), '$0');
  assert.equal(formatMoney('-0.001'), '$0');
  assert.equal(formatMoney('-0.01'), '−$0.01');
});

test('shows the cash still counted after a withdrawal that consumed the count', () => {
  const mismatch = describeCashCountStatus({
    treasury: { calculated_balance: '215.00' },
    latest_count: { actual_amount: '230.00', counted_at: '2026-11-26T13:10:00+03:00' },
    cash_count_status: { state: 'mismatch', current_diff: '5.00', counted_balance: '220.00', has_alert: true },
  }, 'en');
  assert.equal(mismatch.detail, '$220 (+$5 vs calculated $215)');
});

test('resolves theme honoring explicit preference or system dark mode', () => {
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
});
