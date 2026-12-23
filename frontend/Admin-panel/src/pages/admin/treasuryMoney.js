// Integer-cent money helpers shared by the treasury management page and its correction dialogs.
// Amounts always render with ASCII digits 0-9 in both languages.
import { generateIdempotencyKey } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import { formatCurrency } from '../../../../shared/staffCurrency.mjs';

export function cents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

/** The staff money format: $65, $1,234.50, −$384,251.79. Rounded to the cent first, like the sums made with cents(). */
export function money(value) {
  return formatCurrency(cents(value) / 100);
}

export function signedMoneyCents(valueCents) {
  return `${valueCents > 0 ? '+' : ''}${money(valueCents / 100)}`;
}

export function decimal(centsValue) {
  const prefix = centsValue < 0 ? '-' : '';
  const absolute = Math.abs(centsValue);
  return `${prefix}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function newIdempotencyKey() {
  return generateIdempotencyKey('treasury');
}

export { dateTimeText as formatDateTime } from '../../../../shared/staffDateTime.mjs';
