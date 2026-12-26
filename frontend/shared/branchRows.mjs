// What the stores page says about each branch (#404). The branch, its month, its day and its online switch come from four
// answers of the server; here they only stand side by side, and no amount is worked out.

/**
 * @param {Array} stores — `/admin/stores`
 * @param {object|null} sales — the `overview` of this month's report, null when it did not load
 * @param {Array|null} sites — the day of each store as `storeRows` gives it, null when it did not load
 * @param {Array|null} sources — the stores that may sell online, null when they did not load
 * @returns {Array<{ store, month: object|null, sold: boolean|null, day: object|null, source: object|null }>} the best
 *   seller of the month first, as the report lists them, and a disabled branch last. `sold` is null while nobody knows.
 */
export function branchRows({ stores, sales, sites, sources }) {
  const byStore = (rows, idOf) => new Map((rows ?? []).map((row) => [Number(idOf(row)), row]));
  const months = byStore(sales?.sites, (site) => site.store.id);
  const days = byStore(sites, (row) => row.site.store_id);
  const switches = byStore(sources, (source) => source.store_id);
  const rows = stores.map((store) => {
    const month = months.get(Number(store.id)) ?? null;
    return { store, month, sold: sales ? Boolean(month && (month.sales_count || Number(month.refunds_amount))) : null, day: days.get(Number(store.id)) ?? null, source: switches.get(Number(store.id)) ?? null };
  });
  const order = new Map((sales?.sites ?? []).map((site, index) => [Number(site.store.id), index]));
  const rank = ({ store }) => order.get(Number(store.id)) ?? order.size;
  const off = ({ store }) => Number(store.status !== 'active');
  return rows.toSorted((a, b) => off(a) - off(b) || rank(a) - rank(b));
}

/** The numbers of a branch's days off, in the order of the week. Sunday is 0. */
export const daysOff = (visit) => [...(visit?.off ?? [])].map(Number).toSorted((a, b) => a - b);
