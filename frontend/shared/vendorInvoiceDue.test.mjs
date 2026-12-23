import assert from 'node:assert/strict';
import test from 'node:test';
import { correctedDiscountMessage, discountAboveDueMessage, dueWithoutDiscountHint, dueWithoutEntry, dueWithoutPaymentHint, isAboveDue, paymentReasonMessage, stillDueHint } from './vendorInvoiceDue.mjs';

test('an amount is above the due from one cent more, and only when it is an amount', () => {
  assert.equal(isAboveDue('100.50', 100.5), false);
  assert.equal(isAboveDue('100.51', 100.5), true);
  assert.equal(isAboveDue('0.01', 0), true);
  // An empty or malformed field has its own message.
  for (const text of ['', '0', '-5', '1.234', undefined]) assert.equal(isAboveDue(text, 0), false, String(text));
});

test('a corrected entry is compared with what the invoice owes without it', () => {
  const invoice = { total_amount: 1000, discount_amount: 100.1, paid_amount: 500.3 };
  assert.equal(dueWithoutEntry(invoice, { amount: 300.2 }), 699.8);
  assert.equal(dueWithoutEntry(invoice, { amount: 100.1 }), 499.7);
  // Paid above its total by another payment: nothing is due, never less than nothing.
  assert.equal(dueWithoutEntry({ ...invoice, paid_amount: 1200 }, { amount: 50 }), 0);
});

// ExpensesVendorsSystemTest.php expects the same sentences from the server.
test('the refused discount says what is still due, or that nothing is', () => {
  assert.equal(discountAboveDueMessage(false, 100.5), 'المتبقي للتاجر $100.50 فقط. أدخل حسماً لا يتجاوزه.');
  assert.equal(discountAboveDueMessage(true, 100.5), 'Only $100.50 is still due. Enter a discount up to that amount.');
  assert.equal(discountAboveDueMessage(false, 0), 'لم يبقَ على الفاتورة مبلغ لحسمه. يمكنك تسجيل السبب في ملاحظة.');
  assert.equal(discountAboveDueMessage(true, 0), 'Nothing is left to discount on this invoice. You can record the reason in a note.');
});

test('a payment above the due says why it needs a reason', () => {
  assert.equal(paymentReasonMessage(false, 100.5), 'المبلغ أكبر من المتبقي للتاجر ($100.50). اكتب سبب الزيادة.');
  assert.equal(paymentReasonMessage(true, 100.5), 'The amount is above the $100.50 still due. Write the reason for the extra.');
  assert.equal(paymentReasonMessage(false, 0), 'لم يبقَ للتاجر مبلغ مستحق على الفاتورة. اكتب سبب الدفعة.');
  assert.equal(paymentReasonMessage(true, 0), 'Nothing is still due on this invoice. Write the reason for the payment.');
});

test('the refused correction of a discount says how far it may go', () => {
  assert.equal(correctedDiscountMessage(false, 200.5, 200.5), 'المتبقي للتاجر من دون هذا الحسم $200.50 فقط. أدخل حسماً لا يتجاوزه.');
  assert.equal(correctedDiscountMessage(true, 200.5, 200.5), 'Only $200.50 is due without this discount. Enter a discount up to that amount.');
  assert.equal(correctedDiscountMessage(false, 0, 200.5), 'لا يمكن رفع هذا الحسم فوق قيمته الحالية ($200.50).');
  assert.equal(correctedDiscountMessage(true, 0, 200.5), 'This discount cannot go above its present $200.50.');
});

test('the hint beside the field names the balance', () => {
  assert.equal(stillDueHint(false, 0), 'المتبقي للتاجر: $0');
  assert.equal(stillDueHint(true, 1000000), 'Still due: $1,000,000');
  assert.equal(dueWithoutPaymentHint(false, 700.5), 'المتبقي للتاجر من دون هذه الدفعة: $700.50');
  assert.equal(dueWithoutDiscountHint(false, 700.5), 'المتبقي للتاجر من دون هذا الحسم: $700.50');
});
