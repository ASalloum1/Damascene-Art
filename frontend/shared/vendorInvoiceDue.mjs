// What a vendor invoice still owes, as the money dialogs show it and check a typed amount against it.
// The server checks again when it saves and refuses in the same words (ExpensesVendorsService.php).
// The sentences hold money, so draw them through `isolateMoney`.
import { isMoneyAmount } from './moneyAmount.mjs';
import { formatCurrency } from './staffCurrency.mjs';

/** Whether a typed amount is a real amount and larger than what is still due. */
export function isAboveDue(amount, due) {
  return isMoneyAmount(amount) && !isMoneyAmount(amount, { max: due });
}

/** What the invoice would owe without one of its payments or discounts: a corrected amount is compared with it. */
export function dueWithoutEntry(invoice, entry) {
  const cents = (amount) => Math.round(Number(amount) * 100);
  const counted = cents(invoice.paid_amount) + cents(invoice.discount_amount) - cents(entry.amount);
  return Math.max(0, cents(invoice.total_amount) - counted) / 100;
}

export function stillDueHint(english, due) {
  return english ? `Still due: ${formatCurrency(due)}` : `المتبقي للتاجر: ${formatCurrency(due)}`;
}

/** The hint of a payment correction: the balance on the page already counts the payment being corrected. */
export function dueWithoutPaymentHint(english, due) {
  return english ? `Due without this payment: ${formatCurrency(due)}` : `المتبقي للتاجر من دون هذه الدفعة: ${formatCurrency(due)}`;
}

export function dueWithoutDiscountHint(english, due) {
  return english ? `Due without this discount: ${formatCurrency(due)}` : `المتبقي للتاجر من دون هذا الحسم: ${formatCurrency(due)}`;
}

/** Why a payment above the due needs its note: a tip and a typing mistake look the same in the ledger (ADR 0058). */
export function paymentReasonMessage(english, due) {
  if (Number(due) === 0) {
    return english
      ? 'Nothing is still due on this invoice. Write the reason for the payment.'
      : 'لم يبقَ للتاجر مبلغ مستحق على الفاتورة. اكتب سبب الدفعة.';
  }
  return english
    ? `The amount is above the ${formatCurrency(due)} still due. Write the reason for the extra.`
    : `المبلغ أكبر من المتبقي للتاجر (${formatCurrency(due)}). اكتب سبب الزيادة.`;
}

export function discountAboveDueMessage(english, due) {
  if (Number(due) === 0) {
    return english
      ? 'Nothing is left to discount on this invoice. You can record the reason in a note.'
      : 'لم يبقَ على الفاتورة مبلغ لحسمه. يمكنك تسجيل السبب في ملاحظة.';
  }
  return english
    ? `Only ${formatCurrency(due)} is still due. Enter a discount up to that amount.`
    : `المتبقي للتاجر ${formatCurrency(due)} فقط. أدخل حسماً لا يتجاوزه.`;
}

/**
 * Why a corrected discount is refused. `max` is the larger of `due`, what the invoice owes without the
 * discount, and the discount's present amount: a tip can leave less due, and it may still go down.
 */
export function correctedDiscountMessage(english, due, max) {
  if (Number(max) > Number(due)) {
    return english
      ? `This discount cannot go above its present ${formatCurrency(max)}.`
      : `لا يمكن رفع هذا الحسم فوق قيمته الحالية (${formatCurrency(max)}).`;
  }
  return english
    ? `Only ${formatCurrency(due)} is due without this discount. Enter a discount up to that amount.`
    : `المتبقي للتاجر من دون هذا الحسم ${formatCurrency(due)} فقط. أدخل حسماً لا يتجاوزه.`;
}
