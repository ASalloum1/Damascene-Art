import { daysBetween, toCents } from './reportFormat.js';

function channelTotals(totals) {
  return {
    sales: toCents(totals?.sales_amount),
    refunds: toCents(totals?.refunds_amount) ?? 0,
    net: toCents(totals?.net_amount),
  };
}

export function deriveSales(report) {
  const { from, to, timezone: timeZone } = report.period;
  const online = channelTotals(report?.sales_by_channel?.online);
  const inStore = channelTotals(report?.sales_by_channel?.in_store);
  const onlineInScope = online.sales !== null;
  const salesCents = (online.sales ?? 0) + (inStore.sales ?? 0);
  const refundCents = online.refunds + inStore.refunds;
  const netCents = (online.net ?? 0) + (inStore.net ?? 0);

  const sales = (report?.sales ?? []).map((row) => ({ ...row, kind: 'sale', cents: toCents(row.amount) ?? 0, at: row.sold_at }));
  const refunds = (report?.returns ?? []).map((row) => ({ ...row, kind: 'refund', cents: toCents(row.amount) ?? 0, at: row.refunded_at, reference: row.reference ?? row.order_number }));

  const emptyDay = (key) => ({ key, sales: 0, refunds: 0, deducted: 0, owed: 0, count: 0, refundCount: 0, rows: [] });
  const days = new Map(daysBetween(from, to).map((key) => [key, emptyDay(key)]));
  for (const row of [...sales, ...refunds]) {
    const key = row.business_date;
    if (!days.has(key)) days.set(key, emptyDay(key));
    const day = days.get(key);
    if (row.kind === 'sale') {
      day.sales += row.cents;
      day.count += 1;
    } else {
      day.refunds += row.cents;
      if (onlineInScope || row.channel === 'in_store') day.deducted += row.cents;
      else day.owed += row.cents;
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
    if (!sites.has(id)) sites.set(id, { id, name: store?.name ?? null, kind: store?.kind ?? null, sales: 0 });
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
