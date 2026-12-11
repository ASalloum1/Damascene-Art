// PROTOTYPE ONLY (#265). Derives what the sales variants show from the real
// financial report. Totals come from `sales_by_channel` only (#50): refunds reduce
// the online net when online sales are in scope; refunds a branch paid out for online
// orders never reduce its in-store sales (they become its receivable). `null` means
// "out of this role's scope", not zero. Breakdowns by day and site sum rows in cents.
import { dayKey, daysBetween, toCents } from './reportFormat.js';

export const EMPTY_REPORT = {
  period: null,
  sales_by_channel: {
    online: { sales_amount: '0.00', refunds_amount: '0.00', net_amount: '0.00' },
    in_store: { sales_amount: '0.00', refunds_amount: '0.00', net_amount: '0.00' },
  },
  sales: [],
  returns: [],
  settlements: [],
  receivables: [],
  expenses: { expense_total: '0.00', vendor_payment_total: '0.00', items: [] },
};

function channelTotals(totals) {
  return {
    sales: toCents(totals?.sales_amount),
    refunds: toCents(totals?.refunds_amount) ?? 0,
    net: toCents(totals?.net_amount),
  };
}

/** The forced empty state keeps each role's out-of-scope channel as null, as the API does. */
export function emptyReportFor(role) {
  const outOfScope = { sales_amount: null, refunds_amount: '0.00', net_amount: null };
  if (role === 'branch') return { ...EMPTY_REPORT, sales_by_channel: { ...EMPTY_REPORT.sales_by_channel, online: outOfScope } };
  if (role === 'online') return { ...EMPTY_REPORT, sales_by_channel: { ...EMPTY_REPORT.sales_by_channel, in_store: outOfScope } };
  return EMPTY_REPORT;
}

export function deriveSales(report, from, to) {
  const timeZone = report?.period?.timezone;
  const online = channelTotals(report?.sales_by_channel?.online);
  const inStore = channelTotals(report?.sales_by_channel?.in_store);
  const onlineInScope = online.sales !== null;
  const inStoreInScope = inStore.sales !== null;
  // A branch scope: refunds were paid out here for online orders and are owed back.
  const refundsDeduct = onlineInScope;
  const salesCents = (online.sales ?? 0) + (inStore.sales ?? 0);
  const refundCents = online.refunds;
  const netCents = (online.net ?? 0) + (inStore.net ?? 0);

  const sales = (report?.sales ?? []).map((row) => ({ ...row, kind: 'sale', cents: toCents(row.amount) ?? 0, at: row.sold_at }));
  const refunds = (report?.returns ?? []).map((row) => ({ ...row, kind: 'refund', cents: toCents(row.amount) ?? 0, at: row.refunded_at, reference: row.order_number }));

  const days = new Map(daysBetween(from, to).map((key) => [key, { key, sales: 0, refunds: 0, count: 0, rows: [] }]));
  for (const row of [...sales, ...refunds]) {
    const key = dayKey(row.at, timeZone);
    if (!days.has(key)) days.set(key, { key, sales: 0, refunds: 0, count: 0, rows: [] });
    const day = days.get(key);
    if (row.kind === 'sale') {
      day.sales += row.cents;
      day.count += 1;
    } else {
      day.refunds += row.cents;
    }
    day.rows.push(row);
  }
  for (const day of days.values()) {
    day.rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    day.net = day.sales - (refundsDeduct ? day.refunds : 0);
  }

  const sites = new Map();
  const site = (store, channel) => {
    const id = store?.id ?? channel;
    if (!sites.has(id)) sites.set(id, { id, name: store?.name ?? null, channel, sales: 0, refundsPaid: 0, count: 0 });
    return sites.get(id);
  };
  for (const row of sales) {
    const entry = site(row.store, row.channel);
    entry.sales += row.cents;
    entry.count += 1;
  }
  for (const row of refunds) site(row.store, 'in_store').refundsPaid += row.cents;

  return {
    timeZone,
    online,
    inStore,
    onlineInScope,
    inStoreInScope,
    refundsDeduct,
    salesCents,
    refundCents,
    netCents,
    sales,
    refunds,
    saleCount: sales.length,
    days: [...days.values()].sort((a, b) => a.key.localeCompare(b.key)),
    sites: [...sites.values()].sort((a, b) => b.sales - a.sales),
    expenses: report?.expenses ?? EMPTY_REPORT.expenses,
  };
}
