/**
 * Owner review of the «طلباتي» past-order row (#297 story 3, #300): `?variant=B` shows a delivered
 * order's delivery date instead of the placed date; anything else is A, today's row. Removed with
 * the unpicked variant once the owner chooses.
 */
export const PAST_ROW_VARIANTS = ['A', 'B'];

export function pastRowVariant(search) {
  const value = new URLSearchParams(search || '').get('variant')?.toUpperCase();
  return PAST_ROW_VARIANTS.includes(value) ? value : 'A';
}

/** The date a past-order row shows: B gives a delivered order its delivery date when one is saved. */
export function pastRowDate(order, variant) {
  const placed = order?.placed_at ?? order?.created_at;
  return variant === 'B' && order?.status === 'completed' && order.delivered_at ? order.delivered_at : placed;
}
