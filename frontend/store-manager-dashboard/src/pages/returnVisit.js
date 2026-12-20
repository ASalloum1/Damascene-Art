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
  // Only a saved server preview can price shipping for a new reason.
  if (reason !== savedReason) return { reason, accepted, merchandiseCents, shipping: null, payout: null };
  const shipping = visit.shipping_due_amount ?? 0;
  const payout = visit.status === 'confirmed' ? visit.actual_paid : (merchandiseCents + Math.round(shipping * 100)) / 100;
  return { reason, accepted, merchandiseCents, shipping, payout };
}
