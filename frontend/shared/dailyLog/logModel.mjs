// The rows of the daily log (#348): which section an entry belongs to, how it is called, and which way it moved.
import { expenseDescription } from '../expenseDescription.mjs';
import { productSummary } from '../productSummary.mjs';
import { timeText } from '../staffDateTime.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';

export const SECTIONS = {
  sales: ['البيع والمرتجعات', 'Sales and returns'],
  expenses: ['المصاريف اليومية', 'Daily expenses'],
  requests: ['الطلبات المخصصة والجملة', 'Custom and wholesale requests'],
  transfers: ['النقل بين المتاجر', 'Store transfers'],
  intake: ['توريد المخزون', 'Stock intake'],
};

export const KINDS = {
  pos_sale: ['بيع حضوري', 'In-store sale'],
  online_sale: ['بيع أونلاين', 'Online sale'],
  pos_return: ['مرتجع حضوري', 'In-store return'],
  online_return: ['مرتجع أونلاين', 'Online return'],
  refused_parcel: ['طرد مرفوض', 'Refused parcel'],
  transfer_in: ['تحويل وارد', 'Transfer in'],
  transfer_out: ['تحويل صادر', 'Transfer out'],
  stock_intake: ['توريد مخزون', 'Stock intake'],
  custom: ['طلب مخصص', 'Custom order'],
  restoration: ['طلب ترميم', 'Restoration request'],
  wholesale: ['طلب جملة', 'Wholesale request'],
  supplies: ['مستلزمات', 'Supplies'],
  transport: ['نقل', 'Transport'],
  staff: ['موظفين', 'Staff'],
  misc: ['متفرقات', 'Other'],
};

/* The two sides that a section is added up by. */
export const SIDES = {
  sales: [['المبيعات', 'Sales'], ['المرتجعات', 'Returns']],
  transfers: [['الوارد', 'Incoming'], ['الصادر', 'Outgoing']],
  requests: [['الطلبات المخصصة', 'Custom orders'], ['طلبات الجملة', 'Wholesale requests']],
};

const SECTION_OF = {
  // A restoration is counted with the custom orders, under its own name (#415).
  expense: 'expenses', custom: 'requests', restoration: 'requests', wholesale: 'requests',
  transfer_in: 'transfers', transfer_out: 'transfers', stock_intake: 'intake',
};
const IN = new Set(['pos_sale', 'online_sale', 'transfer_in', 'stock_intake']);
const OUT = new Set(['pos_return', 'online_return', 'transfer_out', 'expense']);

/** Money that went back to a customer. It is written with its minus, as in the reports; the sum itself stays the server's (#348). */
export const isReturn = (kind) => kind.endsWith('_return');

/** The money of a section or its pieces, or only a number of requests. */
export const measureOf = (section) => ({ sales: 'money', expenses: 'money', requests: 'count' })[section] ?? 'pieces';

export const cents = (amount) => Math.round(Number(amount) * 100);

export function locationName(store, english) {
  const kind = { 'online-store': 'online', 'central-warehouse': 'warehouse' }[store?.system_key];
  return storeDisplayName({ ...store, kind }, english);
}

/** The central warehouse only moves stock, and requests belong to no single place. */
export function sectionsOf(stores, storeId) {
  const warehouse = stores?.some((store) => String(store.id) === storeId && store.system_key === 'central-warehouse');
  return Object.keys(SECTIONS).filter((key) => (
    warehouse ? key === 'transfers' || key === 'intake' : key !== 'requests' || (stores && !storeId)
  ));
}

function rowOf(entry, data, locations, english) {
  const { type } = entry;
  const names = entry.lines?.map((line) => line.name).filter(Boolean) ?? [];
  // A parcel names a product once for each condition. The search still finds every name.
  const items = type === 'refused_parcel' ? [...new Set(names)] : names;
  const description = type === 'expense' ? expenseDescription(entry, english) : entry.description;
  const kind = entry.category || type;
  const place = data.store ? locationName(data.store, english) : locations.get(String(entry.store_id));
  return {
    ...entry,
    description,
    detail: items.join(english ? ', ' : '، ') || entry.product_name || description || '—',
    summary: productSummary(items, english),
    quantity: Math.abs(entry.quantity_delta ?? entry.lines?.reduce((sum, line) => sum + Number(line.quantity), 0) ?? 0),
    kind,
    kindName: KINDS[kind]?.[+english] ?? kind,
    way: IN.has(type) ? 'in' : OUT.has(type) ? 'out' : null,
    second: isReturn(type) || type === 'transfer_out' || type === 'wholesale',
    // A refused parcel has no amount and is no part of a total (#348).
    counted: type !== 'refused_parcel',
    time: timeText(entry.occurred_at, english, data.timezone),
    location: place || (english ? 'Management' : 'الإدارة'),
    otherSite: entry.counterparty ? locationName(entry.counterparty, english) : '',
  };
}

/** The day's rows by section, the newest first. */
export function rowsBySection(data, locations, english) {
  const rows = Object.fromEntries(Object.keys(SECTIONS).map((key) => [key, []]));
  if (!data) return rows;
  // The entries hold the sales and returns, so of the stock's movements only these make rows.
  const stock = data.movements.filter(({ type }) => type in SECTION_OF);
  for (const entry of [...data.entries, ...stock]) {
    rows[SECTION_OF[entry.type] ?? 'sales'].push(rowOf(entry, data, locations, english));
  }
  for (const list of Object.values(rows)) list.sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  return rows;
}

export function searchRows(rows, typed) {
  const term = typed.trim().toLowerCase();
  if (!term) return rows;
  return rows.filter((row) => [row.detail, row.description, row.reference, row.order_number, row.invoice_number, row.kindName, row.otherSite, row.actor]
    .some((value) => value?.toLowerCase().includes(term)));
}

const size = (measure, rows) => rows.reduce((sum, row) => sum + ({ money: cents(row.amount), pieces: row.quantity, count: 1 })[measure], 0);

/** What some rows come to, by side: money in cents, pieces, or a number of requests. */
export function totalsOf(section, rows) {
  const measure = measureOf(section);
  const counted = rows.filter((row) => row.counted);
  if (!SIDES[section]) return [size(measure, counted)];
  return [false, true].map((second) => size(measure, counted.filter((row) => row.second === second)));
}

/** The same for a whole section. Its money is the server's own sum, never one of ours. */
export function sectionTotals(section, rows, totals) {
  if (section === 'sales') return [cents(totals.sales.in), cents(totals.sales.out)];
  if (section === 'expenses') return [cents(totals.expenses.out)];
  return totalsOf(section, rows);
}

/** A section by kind, in one fixed order. */
export function kindTotals(section, rows, totals) {
  const known = Object.keys(KINDS);
  const money = totals[section]?.kinds.map(({ type, amount }) => [type, cents(amount)]);
  const list = money ?? [...new Set(rows.map((row) => row.kind))].map((kind) => [kind, totalsOf(section, rows.filter((row) => row.kind === kind)).reduce((a, b) => a + b, 0)]);
  return list.toSorted(([a], [b]) => known.indexOf(a) - known.indexOf(b));
}

/** An entry in the shape of the till's own sale, for its receipt. */
export function receiptOf(row, storeName) {
  return {
    sale_number: row.reference,
    store: { name: storeName },
    confirmed_at: row.occurred_at,
    items: row.lines.map((line, index) => ({ ...line, product_id: index, product_name: line.name })),
    subtotal: row.subtotal,
    coupon_code: row.coupon_code,
    coupon_discount: row.coupon_discount,
    total: row.amount,
  };
}
