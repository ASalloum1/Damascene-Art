import { formatAmount } from '../../../shared/staffCurrency.mjs';
import { toLatinDigits } from './locale.js';

// Rounds half a cent up on the digits as written: 1.005 is $1.01, not the $1.00 of its binary value.
const toCents = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, useGrouping: false });

/**
 * One money rule for the whole store (owner, 2026-12-23, #179), the same as the staff apps:
 * a whole amount has no cents ($65, $1,310), any other has two ($1,310.50), and a sign stands
 * before the dollar sign. A missing amount gives ''.
 */
export function formatCurrency(value) {
  const text = toLatinDigits(String(value ?? '').trim());
  const amount = Number(text.replace(/^[+−-]/, '').replaceAll(',', ''));
  if (!text || !Number.isFinite(amount)) return '';
  const digits = formatAmount(toCents.format(amount));
  let sign = '';
  if (text.startsWith('+')) sign = '+';
  else if (/^[−-]/.test(text) && digits !== '0') sign = '−';
  return `${sign}$${digits}`;
}

export const formatMoney = formatCurrency;

/** A cart, checkout or confirmation amount always shows: a missing one is $0. */
export function formatPrice(value) {
  return formatCurrency(value) || '$0';
}
