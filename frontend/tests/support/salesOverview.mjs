/**
 * The part of a financial report that compares its period with the one before it, for a test that answers the report
 * itself. `net`, `sales` and `refunds` are amounts as the server writes them; there is nothing to compare with.
 */
export function salesOverview({ sales = '0.00', refunds = '0.00', net = sales } = {}) {
  return {
    step: 'hour', sales_amount: sales, refunds_amount: refunds, net_amount: net, sales_count: 0, average_amount: null, refund_percent: null,
    before: null, change: null, points: [],
  };
}
