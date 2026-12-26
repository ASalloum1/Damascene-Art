import { isMoneyAmount } from '../../../shared/moneyAmount.mjs';

/** A typed amount as a number, or null while it is empty or wrong. */
export function typedAmount(typed) {
  const text = String(typed).trim();
  return isMoneyAmount(text, { zero: true }) ? Number(text) : null;
}

/** What goes back to the customer, below zero when money is missing, or null while no amount is typed. */
export function changeDue(cash, total) {
  const given = typedAmount(cash);
  return given === null ? null : Math.round(given * 100 - total * 100) / 100;
}

/** What a line costs: the agreed price if there is one, otherwise the catalog's. */
export function lineSubtotal(line) {
  return Math.round((typedAmount(line.unitPrice) ?? Number(line.product.price)) * line.quantity * 100) / 100;
}

/** How far the total lies below the catalog's, to two places and never rounded up. Whole cents, or 20% turns into 19.99%. */
function percentBelow(original, total) {
  const [from, to] = [Math.round(original * 100), Math.round(total * 100)];
  const percent = from > to ? Math.floor((from - to) * 10_000 / from) / 100 : 0;
  return percent > 0 ? `${percent}%` : null;
}

/**
 * The sums of an invoice, worked out in cents. A coupon clears the agreed prices (#90), so an agreed total never
 * joins one.
 *
 * @param {{ type: 'percentage'|string, value: number }|null} coupon
 */
export function saleTotals(lines, coupon = null, agreedTotal = '') {
  const subtotal = Math.round(lines.reduce((sum, line) => sum + lineSubtotal(line), 0) * 100) / 100;
  const original = lines.reduce((sum, line) => sum + Number(line.product.price) * line.quantity, 0);
  const cents = Math.round(subtotal * 100);
  const value = Math.round((coupon?.value ?? 0) * 100);
  const total = !coupon ? typedAmount(agreedTotal) ?? subtotal
    : coupon.type === 'percentage' ? Math.round(cents * (10_000 - value) / 10_000) / 100 : Math.max(0, cents - value) / 100;
  return { subtotal, total, catalogTotal: Math.round(original * 100) / 100, discountPercent: percentBelow(original, total) };
}
