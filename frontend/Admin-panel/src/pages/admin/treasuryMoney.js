// Integer-cent money helpers shared by the treasury management page and its correction dialogs.
// Amounts always render with ASCII digits 0-9 in both languages.
import { generateIdempotencyKey } from '../../../../shared/dailyWorkbenchHelpers.mjs';

export function cents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

export function money(value, currency) {
  const valueCents = cents(value);
  const whole = Math.trunc(Math.abs(valueCents) / 100);
  const fraction = String(Math.abs(valueCents) % 100).padStart(2, '0');
  const prefix = valueCents < 0 ? '-' : '';
  return `${prefix}${whole}.${fraction} ${currency}`;
}

export function signedMoneyCents(valueCents, currency) {
  const sign = valueCents > 0 ? '+' : valueCents < 0 ? '-' : '';
  return `${sign}${money(Math.abs(valueCents) / 100, currency)}`;
}

export function decimal(centsValue) {
  const prefix = centsValue < 0 ? '-' : '';
  const absolute = Math.abs(centsValue);
  return `${prefix}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

export function newIdempotencyKey() {
  return generateIdempotencyKey('treasury');
}

export function formatDateTime(value, english) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(english ? 'en-US' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
