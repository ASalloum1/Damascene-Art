import { AR_LOCALE, toLatinDigits } from './locale.js';

const FRACTION_RE = /^([0-9][0-9,]*)\.([0-9]+)$/;

// A fractional amount shows cents ("85.5" is $85.50); a whole one keeps the view's form.
function withCents(amount) {
  const match = FRACTION_RE.exec(amount);
  if (!match || match[2].length === 2) return amount;
  if (match[2].length < 2) return `${match[1]}.${match[2].padEnd(2, '0')}`;
  // Round half up on the digits themselves; Number#toFixed turns 1.005 into 1.00.
  const roundUp = match[2][2] >= '5' ? 1n : 0n;
  const total = (BigInt(match[1].replaceAll(',', '') + match[2].slice(0, 2)) + roundUp).toString().padStart(3, '0');
  const [whole, cents] = [total.slice(0, -2), total.slice(-2)];
  const grouped = match[1].includes(',') ? Number(whole).toLocaleString('en-US') : whole;
  return `${grouped}.${cents}`;
}

// Keep the view's grouping and whole amounts, including trailing zeros in entered budgets.
export function formatCurrency(value) {
  const amount = toLatinDigits(String(value ?? '').trim());
  if (!amount) return '';
  if (amount.startsWith('+')) return '+$' + withCents(amount.slice(1));
  if (amount.startsWith('-') || amount.startsWith('−')) return '−$' + withCents(amount.slice(1));
  return '$' + withCents(amount);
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
