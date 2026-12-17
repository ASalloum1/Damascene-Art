import { AR_LOCALE, toLatinDigits } from './locale.js';

// Keep the view's precision and grouping, including trailing zeros in entered budgets.
export function formatCurrency(value) {
  const amount = toLatinDigits(String(value ?? '').trim());
  if (!amount) return '';
  if (amount.startsWith('+')) return '+$' + amount.slice(1);
  if (amount.startsWith('-') || amount.startsWith('−')) return '−$' + amount.slice(1);
  return '$' + amount;
}

function signedAmount(value, digits) {
  const sign = Number(value) < 0 ? '-' : String(value).trimStart().startsWith('+') ? '+' : '';
  return formatCurrency(sign + digits);
}

export function formatMoney(value, lang) {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return '';
  const amount = Math.abs(n).toLocaleString(lang === 'en' ? 'en-US' : AR_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return signedAmount(value, amount);
}

// Checkout, cart and confirmation use ungrouped, fixed cents.
export function formatPrice(value) {
  return signedAmount(value, Math.abs(Number(value) || 0).toFixed(2));
}
