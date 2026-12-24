// The one rule for an amount of money that staff type, and the sentence shown under the field when
// it is broken. The server has the last word; this only answers before the request.
import { formatCurrency } from './staffCurrency.mjs';
import { toLatinDecimal } from './toLatinDigits.mjs';

const PLAIN_AMOUNT = /^(?=\.?\d)(\d*)(?:\.(\d{1,2}))?$/;

function cents(text) {
  const match = PLAIN_AMOUNT.exec(toLatinDecimal(String(text ?? '')).trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

/**
 * Whether the text is a plain amount with up to two decimals inside the limits. Compared in cents.
 *
 * @param {string} text — the field's value
 * @param {{ zero?: boolean, max?: string | number }} [limits] — `zero`: 0 is allowed; `max`: the largest amount
 */
export function isMoneyAmount(text, { zero = false, max } = {}) {
  const value = cents(text);
  if (value === null || (!zero && value === 0)) return false;
  return max === undefined || value <= Math.round(Number(max) * 100);
}

/** The sentence for an amount outside the same limits. It holds money, so draw it through `isolateMoney`. */
export function moneyAmountMessage(english, { zero = false, max } = {}) {
  if (max === undefined) {
    if (zero) return english ? 'Enter an amount of zero or more, with up to two decimal places.' : 'أدخل مبلغاً لا يقل عن صفر، بمنزلتين عشريتين كحد أقصى.';
    return english ? 'Enter a positive amount with up to two decimal places.' : 'أدخل مبلغاً موجباً بمنزلتين عشريتين كحد أقصى.';
  }
  const limit = formatCurrency(max);
  if (zero) return english ? `Enter 0 to ${limit} with up to two decimal places.` : `أدخل مبلغاً من 0 إلى ${limit} بمنزلتين عشريتين كحد أقصى.`;
  return english ? `Enter a positive amount up to ${limit}, with up to two decimal places.` : `أدخل مبلغاً موجباً لا يتجاوز ${limit}، بمنزلتين عشريتين كحد أقصى.`;
}
