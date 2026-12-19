/**
 * The date a «طلباتي» past-order row shows (#297 story 3; owner pick B, 2026-12-19). A delivered
 * order with a saved delivery date shows that date as its delivery date. Every other row keeps its
 * placed date, labelled as the order date so neither reads as the other.
 */
export function pastRowDate(order) {
  if (order?.status === 'completed' && order.delivered_at) return { kind: 'delivered', date: order.delivered_at };
  return { kind: 'placed', date: order?.placed_at ?? order?.created_at };
}
