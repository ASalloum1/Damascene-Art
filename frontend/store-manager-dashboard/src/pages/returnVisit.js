import { isMoneyAmount } from '../../../shared/moneyAmount.mjs';

export function expiredSaleMessage(t) {
  return t('انتهت مهلة الإرجاع لهذه الفاتورة.', 'The return window for this invoice has closed.');
}

export function expiredOrderMessage(t, endsOn) {
  const day = endsOn.split('-').reverse().join('/');
  return t(
    `انتهت مهلة الإرجاع لهذا الطلب (3 أيام بعد التسليم) يوم ${day}.`,
    `The 3-day return period for this order ended on ${day}.`,
  );
}

export function visitItem(item) {
  const accepted = item.decision === 'accepted_sellable' || item.decision === 'accepted_damaged';
  return {
    product_cart_id: item.product_cart_id,
    unit_ordinal: item.unit_ordinal,
    decision: item.decision,
    refund_amount: accepted ? item.amount ?? item.refund_amount : undefined,
    reason: item.reason,
    note: item.note?.trim() || null,
    fulfills_visit_item_id: accepted ? item.fulfills_visit_item_id : undefined,
    return_request_item_id: item.return_request_item_id,
  };
}

export function refundPreview(visit, changes) {
  const savedReason = visit.items.every(item => item.reason === visit.items[0].reason) ? visit.items[0].reason : '';
  const reason = changes.reason ?? savedReason;
  const accepted = visit.items.filter(item => item.decision.startsWith('accepted'));
  const merchandiseCents = accepted.reduce(
    (sum, item) => sum + Math.round((item.refund_amount ?? item.refundable_amount) * 100), 0,
  );
  const shipping = visit.status !== 'confirmed' && reason !== savedReason
    ? visit.shipping_refund_by_reason[reason] ?? 0
    : visit.shipping_due_amount ?? 0;
  const payout = visit.status === 'confirmed' ? visit.actual_paid : (merchandiseCents + Math.round(shipping * 100)) / 100;
  return { reason, accepted, merchandiseCents, shipping, payout };
}

/** What the customer paid for this very piece. An in-store line calls it its share. */
export const shareOf = (unit) => unit.share ?? unit.refundable_amount;

export function wrongRefund({ value, amount, unit }) {
  return value.choice === 'accept' && !isMoneyAmount(amount, { zero: true, max: shareOf(unit) });
}

/** Whether a chosen piece can go into the refund: a decision, its condition (a rejected piece's too, unless a draft kept only the rejection) and a possible amount. */
export function isDecided(entry) {
  const { condition, decision, kept } = entry.value;
  return Boolean(decision && (condition || (kept && decision === 'rejected'))) && !wrongRefund(entry);
}
