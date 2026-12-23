// What a vendor invoice still owes, as the money dialogs show it and check a typed amount against it.
// The server checks again when it saves and refuses in the same words (ExpensesVendorsService.php).
// The sentences hold money, so draw them through `isolateMoney`.
import { isMoneyAmount } from './moneyAmount.mjs';
import { formatCurrency } from './staffCurrency.mjs';

/** Whether a typed amount is a real amount and larger than what is still due. */
export function isAboveDue(amount, due) {
  return isMoneyAmount(amount) && !isMoneyAmount(amount, { max: due });
}

/** What the invoice would owe without one of its payments: the balance a corrected amount is compared with. */
export function dueWithoutPayment(invoice, payment) {
  const cents = (amount) => Math.round(Number(amount) * 100);
  const others = cents(invoice.paid_amount) - cents(payment.amount);
  return Math.max(0, cents(invoice.total_amount) - cents(invoice.discount_amount) - others) / 100;
}

export function stillDueHint(english, due) {
  return english ? `Still due: ${formatCurrency(due)}` : `المتبقي للتاجر: ${formatCurrency(due)}`;
}

/** The hint of a payment correction: the balance on the page already counts the payment being corrected. */
export function dueWithoutPaymentHint(english, due) {
  return english ? `Due without this payment: ${formatCurrency(due)}` : `المتبقي للتاجر من دون هذه الدفعة: ${formatCurrency(due)}`;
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
