import { dayKey, daysBetween, toCents } from './reportFormat.js';

function channelTotals(totals) {
  return {
    sales: toCents(totals?.sales_amount),
    refunds: toCents(totals?.refunds_amount) ?? 0,
    net: toCents(totals?.net_amount),
  };
}

export function deriveSales(report, from, to) {
  const timeZone = report?.period?.timezone;
  const online = channelTotals(report?.sales_by_channel?.online);
  const inStore = channelTotals(report?.sales_by_channel?.in_store);
  const onlineInScope = online.sales !== null;
  // A branch scope: refunds were paid out here for online orders and are owed back.
  const refundsDeduct = onlineInScope;
  const salesCents = (online.sales ?? 0) + (inStore.sales ?? 0);
  const refundCents = online.refunds;
  const netCents = (online.net ?? 0) + (inStore.net ?? 0);

  const sales = (report?.sales ?? []).map((row) => ({ ...row, kind: 'sale', cents: toCents(row.amount) ?? 0, at: row.sold_at }));
  const refunds = (report?.returns ?? []).map((row) => ({ ...row, kind: 'refund', cents: toCents(row.amount) ?? 0, at: row.refunded_at, reference: row.order_number }));

  const days = new Map(daysBetween(from, to).map((key) => [key, { key, sales: 0, refunds: 0, count: 0, refundCount: 0, rows: [] }]));
  for (const row of [...sales, ...refunds]) {
    const key = dayKey(row.at, timeZone);
    if (!days.has(key)) days.set(key, { key, sales: 0, refunds: 0, count: 0, refundCount: 0, rows: [] });
    const day = days.get(key);
    if (row.kind === 'sale') {
      day.sales += row.cents;
      day.count += 1;
    } else {
      day.refunds += row.cents;
      day.refundCount += 1;
    }
    day.rows.push(row);
  }
  for (const day of days.values()) {
    day.rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }

  const sites = new Map();
  const site = (store, channel) => {
    const id = store?.id ?? channel;
    if (!sites.has(id)) sites.set(id, { id, name: store?.name ?? null, sales: 0 });
    return sites.get(id);
  };
  for (const row of sales) {
    const entry = site(row.store, row.channel);
    entry.sales += row.cents;
  }
  for (const row of refunds) site(row.store, 'in_store');

  return {
    timeZone,
    online,
    inStore,
    onlineInScope,
    topProducts: report.top_products,
    refundsDeduct,
    salesCents,
    refundCents,
    netCents,
    sales,
    refunds,
    saleCount: sales.length,
    days: [...days.values()].sort((a, b) => a.key.localeCompare(b.key)),
    sites: [...sites.values()].sort((a, b) => b.sales - a.sales),
    expenses: report.expenses,
  };
}
